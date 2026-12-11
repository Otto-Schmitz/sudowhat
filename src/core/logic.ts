import { ALL_MASK, onlyDigit, popcount } from './bits';
import type { Compiled, Group, HintStep, Technique } from './types';

export interface Analysis {
  solved: boolean;
  contradiction: boolean;
  /** 0 singles, 1 pares/interseções, 2 trios/X-Wing, 3 não resolvido. */
  level: number;
  values: Uint8Array;
  first: HintStep | null;
}

const LEVEL: Record<Technique, number> = {
  'naked-single': 0,
  'hidden-single': 0,
  'naked-pair': 1,
  'hidden-pair': 1,
  intersection: 1,
  'naked-triple': 2,
  'hidden-triple': 2,
  'x-wing': 2,
};

interface Elim {
  cell: number;
  digit: number;
}

interface FoundElim {
  technique: Technique;
  elims: Elim[];
  group: Group;
}

function basicCandidates(clues: ArrayLike<number>, compiled: Compiled): Uint16Array | null {
  const cand = new Uint16Array(81);
  cand.fill(ALL_MASK);
  const values = new Uint8Array(81);
  for (let i = 0; i < 81; i++) {
    const value = clues[i] ?? 0;
    if (value < 0 || value > 9) return null;
    values[i] = value;
    if (value) cand[i] = 1 << value;
  }
  for (let i = 0; i < 81; i++) {
    const value = values[i]!;
    if (!value) continue;
    const bit = 1 << value;
    for (const peer of compiled.peers[i]!) {
      if (values[peer] === value) return null;
      if (!values[peer]) {
        cand[peer] = cand[peer]! & ~bit;
        if (cand[peer] === 0) return null;
      }
    }
  }
  return cand;
}

function allFilled(values: Uint8Array): boolean {
  for (let i = 0; i < 81; i++) if (!values[i]) return false;
  return true;
}

function logicPlace(
  values: Uint8Array,
  cand: Uint16Array,
  cell: number,
  digit: number,
  peers: number[][],
): boolean {
  const bit = 1 << digit;
  if ((cand[cell]! & bit) === 0) return false;
  if (values[cell] && values[cell] !== digit) return false;
  values[cell] = digit;
  cand[cell] = bit;
  for (const peer of peers[cell]!) {
    if ((cand[peer]! & bit) === 0) continue;
    if (values[peer] === digit) return false;
    cand[peer] = cand[peer]! & ~bit;
    if (cand[peer] === 0) return false;
  }
  return true;
}

function applyElims(cand: Uint16Array, values: Uint8Array, elims: Elim[]): boolean {
  for (const elim of elims) {
    if (values[elim.cell]) return false;
    const bit = 1 << elim.digit;
    if ((cand[elim.cell]! & bit) === 0) continue;
    cand[elim.cell] = cand[elim.cell]! & ~bit;
    if (cand[elim.cell] === 0) return false;
  }
  return true;
}

function findNakedSingle(cand: Uint16Array, values: Uint8Array): { cell: number; digit: number } | null {
  for (let i = 0; i < 81; i++) {
    if (values[i]) continue;
    if (popcount(cand[i]!) === 1) return { cell: i, digit: onlyDigit(cand[i]!) };
  }
  return null;
}

function findHiddenSingle(
  cand: Uint16Array,
  values: Uint8Array,
  compiled: Compiled,
): { cell: number; digit: number; group: Group } | null {
  for (const group of compiled.groups) {
    for (let digit = 1; digit <= 9; digit++) {
      const bit = 1 << digit;
      let spot = -1;
      let n = 0;
      for (const cell of group.cells) {
        if (values[cell] === digit) {
          n = 99;
          break;
        }
        if (!values[cell] && (cand[cell]! & bit)) {
          n++;
          spot = cell;
          if (n > 1) break;
        }
      }
      if (n === 1 && spot >= 0 && !values[spot] && popcount(cand[spot]!) > 1) {
        return { cell: spot, digit, group };
      }
    }
  }
  return null;
}

function pairs<T>(arr: T[]): Array<[T, T]> {
  const out: Array<[T, T]> = [];
  for (let i = 0; i < arr.length; i++) {
    for (let j = i + 1; j < arr.length; j++) out.push([arr[i]!, arr[j]!]);
  }
  return out;
}

function triples<T>(arr: T[]): Array<[T, T, T]> {
  const out: Array<[T, T, T]> = [];
  for (let i = 0; i < arr.length; i++) {
    for (let j = i + 1; j < arr.length; j++) {
      for (let k = j + 1; k < arr.length; k++) out.push([arr[i]!, arr[j]!, arr[k]!]);
    }
  }
  return out;
}

function findNakedSet(
  cand: Uint16Array,
  values: Uint8Array,
  compiled: Compiled,
  size: 2 | 3,
): FoundElim | null {
  const technique: Technique = size === 2 ? 'naked-pair' : 'naked-triple';
  for (const group of compiled.groups) {
    const open: number[] = [];
    for (const cell of group.cells) {
      if (values[cell]) continue;
      const n = popcount(cand[cell]!);
      if (n >= 2 && n <= size) open.push(cell);
    }
    if (open.length < size) continue;
    const combos = size === 2 ? pairs(open) : triples(open);
    for (const combo of combos) {
      let union = 0;
      for (const cell of combo) union |= cand[cell]!;
      if (popcount(union) !== size) continue;
      const skip = new Set<number>(combo);
      const elims: Elim[] = [];
      for (const cell of group.cells) {
        if (skip.has(cell) || values[cell]) continue;
        const overlap = cand[cell]! & union;
        if (!overlap) continue;
        for (let digit = 1; digit <= 9; digit++) {
          if (overlap & (1 << digit)) elims.push({ cell, digit });
        }
      }
      if (elims.length) return { technique, elims, group };
    }
  }
  return null;
}

function findHiddenSet(
  cand: Uint16Array,
  values: Uint8Array,
  compiled: Compiled,
  size: 2 | 3,
): FoundElim | null {
  const technique: Technique = size === 2 ? 'hidden-pair' : 'hidden-triple';
  for (const group of compiled.groups) {
    const positions: number[][] = [];
    for (let digit = 1; digit <= 9; digit++) {
      const bit = 1 << digit;
      const pos: number[] = [];
      for (const cell of group.cells) {
        if (!values[cell] && (cand[cell]! & bit)) pos.push(cell);
      }
      positions[digit] = pos;
    }
    const digits: number[] = [];
    for (let digit = 1; digit <= 9; digit++) {
      const n = positions[digit]!.length;
      if (n >= 2 && n <= size) digits.push(digit);
    }
    if (digits.length < size) continue;
    const combos = size === 2 ? pairs(digits) : triples(digits);
    for (const combo of combos) {
      const cells = new Set<number>();
      for (const digit of combo) {
        for (const cell of positions[digit]!) cells.add(cell);
      }
      if (cells.size !== size) continue;
      let keep = 0;
      for (const digit of combo) keep |= 1 << digit;
      const elims: Elim[] = [];
      for (const cell of cells) {
        const extra = cand[cell]! & ~keep;
        if (!extra) continue;
        for (let digit = 1; digit <= 9; digit++) {
          if (extra & (1 << digit)) elims.push({ cell, digit });
        }
      }
      if (elims.length) return { technique, elims, group };
    }
  }
  return null;
}

function findIntersection(cand: Uint16Array, values: Uint8Array, compiled: Compiled): FoundElim | null {
  const groups = compiled.groups;
  for (let a = 0; a < groups.length; a++) {
    for (let b = 0; b < groups.length; b++) {
      if (a === b || !compiled.overlaps[a]![b]) continue;
      const groupA = groups[a]!;
      const groupB = groups[b]!;
      for (let digit = 1; digit <= 9; digit++) {
        const bit = 1 << digit;
        let any = false;
        let allInB = true;
        for (const cell of groupA.cells) {
          if (values[cell] === digit || (!values[cell] && (cand[cell]! & bit))) {
            any = true;
            if (!compiled.inGroup[b]![cell]) {
              allInB = false;
              break;
            }
          }
        }
        if (!any || !allInB) continue;
        const elims: Elim[] = [];
        for (const cell of groupB.cells) {
          if (compiled.inGroup[a]![cell] || values[cell]) continue;
          if (cand[cell]! & bit) elims.push({ cell, digit });
        }
        if (elims.length) return { technique: 'intersection', elims, group: groupA };
      }
    }
  }
  return null;
}

function lineLocs(cand: Uint16Array, values: Uint8Array, digit: number, byRow: boolean): Array<number[] | null> {
  const bit = 1 << digit;
  const locs: Array<number[] | null> = [];
  for (let base = 0; base < 9; base++) {
    const xs: number[] = [];
    let blocked = false;
    for (let cross = 0; cross < 9; cross++) {
      const cell = byRow ? base * 9 + cross : cross * 9 + base;
      if (values[cell] === digit) {
        blocked = true;
        break;
      }
      if (!values[cell] && (cand[cell]! & bit)) xs.push(cross);
    }
    locs.push(blocked ? null : xs);
  }
  return locs;
}

function findXWing(cand: Uint16Array, values: Uint8Array, compiled: Compiled): FoundElim | null {
  for (const byRow of [true, false]) {
    for (let digit = 1; digit <= 9; digit++) {
      const locs = lineLocs(cand, values, digit, byRow);
      for (let a = 0; a < 9; a++) {
        const left = locs[a];
        if (!left || left.length !== 2) continue;
        for (let b = a + 1; b < 9; b++) {
          const right = locs[b];
          if (!right || right.length !== 2) continue;
          if (left[0] !== right[0] || left[1] !== right[1]) continue;
          const elims: Elim[] = [];
          for (let other = 0; other < 9; other++) {
            if (other === a || other === b) continue;
            for (const cross of left) {
              const cell = byRow ? other * 9 + cross : cross * 9 + other;
              if (!values[cell] && (cand[cell]! & (1 << digit))) elims.push({ cell, digit });
            }
          }
          if (elims.length) {
            const group = compiled.groups[byRow ? a : 9 + a]!;
            return { technique: 'x-wing', elims, group };
          }
        }
      }
    }
  }
  return null;
}

function contradicted(values: Uint8Array): Analysis {
  return { solved: false, contradiction: true, level: 3, values, first: null };
}

/**
 * Solver lógico. Aplica sempre a técnica mais simples disponível e registra
 * o nível máximo necessário para completar a grade.
 */
export function analyze(clues: ArrayLike<number>, compiled: Compiled): Analysis {
  const cand = basicCandidates(clues, compiled);
  const values = new Uint8Array(81);
  for (let i = 0; i < 81; i++) values[i] = clues[i] ?? 0;
  if (!cand) return contradicted(values);

  let level = 0;
  let first: HintStep | null = null;
  let pending: { technique: Technique; group: Group } | null = null;

  const note = (technique: Technique, cell: number, digit: number, group: Group) => {
    const stepLevel = LEVEL[technique];
    if (stepLevel > level) level = stepLevel;
    if (!first) {
      first = {
        technique,
        level: stepLevel,
        cell,
        digit,
        groupKind: group.kind,
        groupId: group.id,
      };
    }
  };

  for (let guard = 0; guard < 400; guard++) {
    if (allFilled(values)) {
      return { solved: true, contradiction: false, level, values, first };
    }

    const naked = findNakedSingle(cand, values);
    if (naked) {
      const group = pending?.group ?? compiled.groups[Math.floor(naked.cell / 9)]!;
      const technique = pending?.technique ?? 'naked-single';
      if (!logicPlace(values, cand, naked.cell, naked.digit, compiled.peers)) return contradicted(values);
      note(technique, naked.cell, naked.digit, group);
      pending = null;
      continue;
    }

    const hidden = findHiddenSingle(cand, values, compiled);
    if (hidden) {
      const group = pending?.group ?? hidden.group;
      const technique = pending?.technique ?? 'hidden-single';
      if (!logicPlace(values, cand, hidden.cell, hidden.digit, compiled.peers)) return contradicted(values);
      note(technique, hidden.cell, hidden.digit, group);
      pending = null;
      continue;
    }

    const harder =
      findNakedSet(cand, values, compiled, 2) ??
      findHiddenSet(cand, values, compiled, 2) ??
      findIntersection(cand, values, compiled) ??
      findNakedSet(cand, values, compiled, 3) ??
      findHiddenSet(cand, values, compiled, 3) ??
      findXWing(cand, values, compiled);

    if (!harder) break;
    if (!applyElims(cand, values, harder.elims)) return contradicted(values);
    pending = { technique: harder.technique, group: harder.group };
    const stepLevel = LEVEL[harder.technique];
    if (stepLevel > level) level = stepLevel;
  }

  if (allFilled(values)) {
    return { solved: true, contradiction: false, level, values, first };
  }
  return { solved: false, contradiction: false, level: 3, values, first };
}

export function nextHint(clues: ArrayLike<number>, compiled: Compiled): HintStep | 'contradiction' | null {
  const result = analyze(clues, compiled);
  if (result.contradiction) return 'contradiction';
  return result.first;
}
