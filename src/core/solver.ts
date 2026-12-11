import { ALL_MASK, digitBits, onlyDigit, popcount } from './bits';
import type { Rng } from './rng';
import type { Compiled } from './types';

export interface CountResult {
  count: number;
  capped: boolean;
}

interface Board {
  cand: Uint16Array;
  assign(cell: number, digit: number): boolean;
}

function createBoard(compiled: Compiled): Board {
  const cand = new Uint16Array(81);
  cand.fill(ALL_MASK);
  const peers = compiled.peers;
  const groups = compiled.groups;
  const cellGroups = compiled.cellGroups;
  let depth = 0;

  function eliminate(cell: number, digit: number): boolean {
    if (depth > 6000) return false;
    depth++;
    try {
      const bit = 1 << digit;
      const current = cand[cell]!;
      if ((current & bit) === 0) return true;
      cand[cell] = current & ~bit;
      const leftMask = cand[cell]!;
      const left = popcount(leftMask);
      if (left === 0) return false;
      if (left === 1) {
        const forced = onlyDigit(leftMask);
        const ps = peers[cell]!;
        for (let i = 0; i < ps.length; i++) {
          if (!eliminate(ps[i]!, forced)) return false;
        }
      }
      const gidx = cellGroups[cell]!;
      for (let gi = 0; gi < gidx.length; gi++) {
        const cells = groups[gidx[gi]!]!.cells;
        let n = 0;
        let spot = -1;
        for (let k = 0; k < cells.length; k++) {
          const c = cells[k]!;
          if (cand[c]! & bit) {
            n++;
            spot = c;
            if (n > 1) break;
          }
        }
        if (n === 0) return false;
        if (n === 1 && popcount(cand[spot]!) !== 1) {
          if (!assign(spot, digit)) return false;
        }
      }
      return true;
    } finally {
      depth--;
    }
  }

  function assign(cell: number, digit: number): boolean {
    const bit = 1 << digit;
    if ((cand[cell]! & bit) === 0) return false;
    for (let d = 1; d <= 9; d++) {
      if (d !== digit && (cand[cell]! & (1 << d))) {
        if (!eliminate(cell, d)) return false;
      }
    }
    return true;
  }

  return { cand, assign };
}

function search(
  board: Board,
  limit: number,
  maxNodes: number,
  rng: Rng | null,
  preserve: boolean,
): { count: number; capped: boolean } {
  let count = 0;
  let nodes = 0;
  let capped = false;

  function step(): void {
    if (count >= limit || capped) return;
    if (++nodes > maxNodes) {
      capped = true;
      return;
    }
    const cand = board.cand;
    let best = -1;
    let bestN = 10;
    for (let i = 0; i < 81; i++) {
      const n = popcount(cand[i]!);
      if (n === 0) return;
      if (n > 1 && n < bestN) {
        best = i;
        bestN = n;
        if (n === 2) break;
      }
    }
    if (best === -1) {
      count++;
      return;
    }
    const digits = digitBits(cand[best]!);
    if (rng) {
      for (let i = digits.length - 1; i > 0; i--) {
        const j = Math.floor(rng() * (i + 1));
        const tmp = digits[i]!;
        digits[i] = digits[j]!;
        digits[j] = tmp;
      }
    }
    for (const digit of digits) {
      const snapshot = cand.slice();
      if (board.assign(best, digit)) step();
      if (preserve && count >= limit && !capped) return;
      cand.set(snapshot);
      if (count >= limit || capped) return;
    }
  }

  step();
  return { count, capped };
}

export function countSolutions(
  clues: ArrayLike<number>,
  compiled: Compiled,
  limit = 2,
  maxNodes = 80_000,
): CountResult {
  const board = createBoard(compiled);
  for (let i = 0; i < 81; i++) {
    const value = clues[i] ?? 0;
    if (value === 0) continue;
    if (value < 1 || value > 9) return { count: 0, capped: false };
    if (!board.assign(i, value)) return { count: 0, capped: false };
  }
  return search(board, limit, maxNodes, null, false);
}

/** Preenche uma grade vazia com backtracking MRV e ordem aleatória de dígitos. */
export function fillGrid(compiled: Compiled, rng: Rng, maxNodes = 12_000): Uint8Array | null {
  const board = createBoard(compiled);
  const found = search(board, 1, maxNodes, rng, true);
  if (found.capped || found.count !== 1) return null;
  const out = new Uint8Array(81);
  for (let i = 0; i < 81; i++) {
    if (popcount(board.cand[i]!) !== 1) return null;
    out[i] = onlyDigit(board.cand[i]!);
  }
  return out;
}

export function isValidAssignment(values: ArrayLike<number>, compiled: Compiled): boolean {
  for (let i = 0; i < 81; i++) {
    const value = values[i] ?? 0;
    if (value < 1 || value > 9) return false;
  }
  for (const group of compiled.groups) {
    let seen = 0;
    for (const cell of group.cells) {
      const bit = 1 << (values[cell] ?? 0);
      if (seen & bit) return false;
      seen |= bit;
    }
    if (seen !== ALL_MASK) return false;
  }
  for (const [a, b] of compiled.exclusions) {
    if ((values[a] ?? 0) === (values[b] ?? 0)) return false;
  }
  return true;
}

export function conflictCells(values: ArrayLike<number>, compiled: Compiled): boolean[] {
  const bad = new Array<boolean>(81).fill(false);
  for (const group of compiled.groups) {
    const where: number[][] = [[], [], [], [], [], [], [], [], [], []];
    for (const cell of group.cells) {
      const value = values[cell] ?? 0;
      if (value) where[value]!.push(cell);
    }
    for (let digit = 1; digit <= 9; digit++) {
      const list = where[digit]!;
      if (list.length > 1) {
        for (const cell of list) bad[cell] = true;
      }
    }
  }
  for (const [a, b] of compiled.exclusions) {
    const left = values[a] ?? 0;
    if (left !== 0 && left === (values[b] ?? 0)) {
      bad[a] = true;
      bad[b] = true;
    }
  }
  return bad;
}
