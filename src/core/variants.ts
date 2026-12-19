import { shuffle, type Rng } from './rng';
import type { Compiled, Group, PlayMode } from './types';

const NEIGHBORS: number[][] = Array.from({ length: 81 }, (_, i) => {
  const r = Math.floor(i / 9);
  const c = i % 9;
  const out: number[] = [];
  if (r > 0) out.push(i - 9);
  if (r < 8) out.push(i + 9);
  if (c > 0) out.push(i - 1);
  if (c < 8) out.push(i + 1);
  return out;
});

const KNIGHT: ReadonlyArray<readonly [number, number]> = [
  [-2, -1],
  [-2, 1],
  [-1, -2],
  [-1, 2],
  [1, -2],
  [1, 2],
  [2, -1],
  [2, 1],
];

const ANTI_KNIGHT: Array<[number, number]> = (() => {
  const pairs: Array<[number, number]> = [];
  for (let r = 0; r < 9; r++) {
    for (let c = 0; c < 9; c++) {
      const i = r * 9 + c;
      for (const [dr, dc] of KNIGHT) {
        const rr = r + dr;
        const cc = c + dc;
        if (rr < 0 || rr > 8 || cc < 0 || cc > 8) continue;
        const j = rr * 9 + cc;
        if (i < j) pairs.push([i, j]);
      }
    }
  }
  return pairs;
})();

export function classicRegionGrid(): number[] {
  const ids = new Array<number>(81);
  for (let r = 0; r < 9; r++) {
    for (let c = 0; c < 9; c++) {
      ids[r * 9 + c] = Math.floor(r / 3) * 3 + Math.floor(c / 3);
    }
  }
  return ids;
}

export function neighborsOf(cell: number): readonly number[] {
  return NEIGHBORS[cell]!;
}

function isConnected(cells: number[]): boolean {
  if (cells.length === 0) return false;
  const set = new Set(cells);
  const stack = [cells[0]!];
  const seen = new Set<number>([cells[0]!]);
  while (stack.length) {
    const cur = stack.pop()!;
    for (const n of NEIGHBORS[cur]!) {
      if (set.has(n) && !seen.has(n)) {
        seen.add(n);
        stack.push(n);
      }
    }
  }
  return seen.size === cells.length;
}

function sameRegions(a: ArrayLike<number>, b: ArrayLike<number>): boolean {
  for (let i = 0; i < 81; i++) if (a[i] !== b[i]) return false;
  return true;
}

/** `null` quando o mapa é válido. */
export function jigsawProblems(regionIds: ArrayLike<number>): string | null {
  if (regionIds.length < 81) return 'size';
  const sizes = new Array<number>(9).fill(0);
  for (let i = 0; i < 81; i++) {
    const id = regionIds[i] ?? -1;
    if (id < 0 || id > 8) return 'id';
    sizes[id]!++;
  }
  for (let r = 0; r < 9; r++) {
    if (sizes[r] !== 9) return 'size';
  }
  for (let r = 0; r < 9; r++) {
    const cells: number[] = [];
    for (let i = 0; i < 81; i++) if (regionIds[i] === r) cells.push(i);
    if (!isConnected(cells)) return 'conn';
  }
  return null;
}

function regionConnected(owner: Int8Array, reg: number, ignore: number): boolean {
  let start = -1;
  let count = 0;
  for (let i = 0; i < 81; i++) {
    if (owner[i] === reg && i !== ignore) {
      count++;
      if (start < 0) start = i;
    }
  }
  if (count === 0) return false;
  const seen = new Uint8Array(81);
  const stack = [start];
  seen[start] = 1;
  let got = 1;
  while (stack.length) {
    const cur = stack.pop()!;
    for (const n of NEIGHBORS[cur]!) {
      if (n === ignore || seen[n] || owner[n] !== reg) continue;
      seen[n] = 1;
      got++;
      stack.push(n);
    }
  }
  return got === count;
}

/** Expande a menor região que ainda tem um vizinho livre. */
function growSmallest(owner: Int8Array, size: Int8Array, rng: Rng): boolean {
  let minSize = 10;
  const open: number[] = [];
  for (let reg = 0; reg < 9; reg++) {
    if (size[reg]! >= 9) continue;
    let can = false;
    for (let i = 0; i < 81 && !can; i++) {
      if (owner[i] !== reg) continue;
      for (const n of NEIGHBORS[i]!) {
        if (owner[n] === -1) can = true;
      }
    }
    if (!can) continue;
    open.push(reg);
    if (size[reg]! < minSize) minSize = size[reg]!;
  }
  const pool = open.filter((reg) => size[reg] === minSize);
  if (pool.length === 0) return false;
  const reg = pool[Math.floor(rng() * pool.length)]!;
  const options: number[] = [];
  const seen = new Uint8Array(81);
  for (let i = 0; i < 81; i++) {
    if (owner[i] !== reg) continue;
    for (const n of NEIGHBORS[i]!) {
      if (owner[n] === -1 && !seen[n]) {
        seen[n] = 1;
        options.push(n);
      }
    }
  }
  if (options.length === 0) return false;
  const cell = options[Math.floor(rng() * options.length)]!;
  owner[cell] = reg;
  size[reg] = (size[reg]! + 1) as number;
  return true;
}

/**
 * Quando o crescimento fecha uma região cedo demais, cede uma célula da borda
 * para uma região menor e absorve a célula órfã. Os dois lados continuam conexos.
 */
function repair(owner: Int8Array, size: Int8Array, rng: Rng): boolean {
  const unassigned: number[] = [];
  for (let i = 0; i < 81; i++) if (owner[i]! < 0) unassigned.push(i);
  if (unassigned.length === 0) return false;
  const cell = unassigned[Math.floor(rng() * unassigned.length)]!;

  const direct: number[] = [];
  for (const n of NEIGHBORS[cell]!) {
    const reg = owner[n]!;
    if (reg >= 0 && size[reg]! < 9 && !direct.includes(reg)) direct.push(reg);
  }
  if (direct.length > 0) {
    const reg = direct[Math.floor(rng() * direct.length)]!;
    owner[cell] = reg;
    size[reg] = (size[reg]! + 1) as number;
    return true;
  }

  const moves: Array<{ donor: number; target: number; reg: number }> = [];
  const seenReg = new Uint8Array(9);
  for (const n of NEIGHBORS[cell]!) {
    const reg = owner[n]!;
    if (reg < 0 || seenReg[reg] || size[reg]! < 9) continue;
    seenReg[reg] = 1;
    for (let donor = 0; donor < 81; donor++) {
      if (owner[donor] !== reg) continue;
      let touches = false;
      for (const near of NEIGHBORS[cell]!) {
        if (near !== donor && owner[near] === reg) touches = true;
      }
      if (!touches || !regionConnected(owner, reg, donor)) continue;
      for (const nb of NEIGHBORS[donor]!) {
        const other = owner[nb]!;
        if (other >= 0 && other !== reg && size[other]! < 9) {
          moves.push({ donor, target: other, reg });
        }
      }
    }
  }
  if (moves.length === 0) return false;
  const move = moves[Math.floor(rng() * moves.length)]!;
  owner[move.donor] = move.target;
  size[move.target] = (size[move.target]! + 1) as number;
  size[move.reg] = (size[move.reg]! - 1) as number;
  owner[cell] = move.reg;
  size[move.reg] = (size[move.reg]! + 1) as number;
  return true;
}

function growOnce(rng: Rng): number[] | null {
  const owner = new Int8Array(81).fill(-1);
  const size = new Int8Array(9);
  const used = new Uint8Array(81);
  for (let s = 0; s < 9; s++) {
    let seed = Math.floor(rng() * 81);
    let guard = 0;
    while (used[seed] && guard++ < 100) seed = Math.floor(rng() * 81);
    if (used[seed]) return null;
    used[seed] = 1;
    owner[seed] = s;
    size[s] = 1;
  }

  for (let placed = 9; placed < 81; ) {
    if (growSmallest(owner, size, rng) || repair(owner, size, rng)) {
      placed++;
      continue;
    }
    return null;
  }
  const ids = Array.from(owner);
  return jigsawProblems(ids) === null ? ids : null;
}

function randomSpanningTree(rng: Rng): number[][] {
  const adj: number[][] = Array.from({ length: 81 }, () => []);
  const seen = new Uint8Array(81);
  const start = Math.floor(rng() * 81);
  const stack = [start];
  seen[start] = 1;
  while (stack.length) {
    const cur = stack[stack.length - 1]!;
    const options: number[] = [];
    for (const n of NEIGHBORS[cur]!) if (!seen[n]) options.push(n);
    if (options.length === 0) {
      stack.pop();
      continue;
    }
    const next = options[Math.floor(rng() * options.length)]!;
    seen[next] = 1;
    adj[cur]!.push(next);
    adj[next]!.push(cur);
    stack.push(next);
  }
  return adj;
}

function remainingLeaves(adj: number[][], alive: Uint8Array): number[] {
  const leaves: number[] = [];
  for (let i = 0; i < 81; i++) {
    if (!alive[i]) continue;
    let deg = 0;
    for (const n of adj[i]!) if (alive[n]) deg++;
    if (deg <= 1) leaves.push(i);
  }
  return leaves;
}

function growPendant(leaf: number, adj: number[][], alive: Uint8Array, rng: Rng): number[] | null {
  const cells = [leaf];
  const inSet = new Uint8Array(81);
  inSet[leaf] = 1;
  while (cells.length < 9) {
    const frontier: number[] = [];
    const seen = new Uint8Array(81);
    for (const cell of cells) {
      for (const n of adj[cell]!) {
        if (!alive[n] || inSet[n] || seen[n]) continue;
        seen[n] = 1;
        frontier.push(n);
      }
    }
    if (frontier.length === 0) return null;
    const next = frontier[Math.floor(rng() * frontier.length)]!;
    inSet[next] = 1;
    cells.push(next);
  }
  return cells;
}

function remainderConnected(adj: number[][], alive: Uint8Array, removing: number[]): boolean {
  const gone = new Uint8Array(81);
  for (const cell of removing) gone[cell] = 1;
  let start = -1;
  let count = 0;
  for (let i = 0; i < 81; i++) {
    if (!alive[i] || gone[i]) continue;
    count++;
    if (start < 0) start = i;
  }
  if (count === 0) return true;
  const seen = new Uint8Array(81);
  const stack = [start];
  seen[start] = 1;
  let got = 1;
  while (stack.length) {
    const cur = stack.pop()!;
    for (const n of adj[cur]!) {
      if (!alive[n] || gone[n] || seen[n]) continue;
      seen[n] = 1;
      got++;
      stack.push(n);
    }
  }
  return got === count;
}

function carveTree(rng: Rng): number[] | null {
  const adj = randomSpanningTree(rng);
  const alive = new Uint8Array(81).fill(1);
  const owner = new Int8Array(81).fill(-1);

  for (let reg = 0; reg < 8; reg++) {
    const leaves = shuffle(remainingLeaves(adj, alive), rng);
    let carved: number[] | null = null;
    for (const leaf of leaves) {
      const cells = growPendant(leaf, adj, alive, rng);
      if (!cells || !remainderConnected(adj, alive, cells)) continue;
      carved = cells;
      break;
    }
    if (!carved) return null;
    for (const cell of carved) {
      owner[cell] = reg;
      alive[cell] = 0;
    }
  }
  for (let i = 0; i < 81; i++) if (alive[i]) owner[i] = 8;
  const ids = Array.from(owner);
  return jigsawProblems(ids) === null ? ids : null;
}

function snakePath(rng: Rng): number[] {
  const path: number[] = [];
  const flipH = rng() < 0.5;
  const flipV = rng() < 0.5;
  const transpose = rng() < 0.5;
  for (let r = 0; r < 9; r++) {
    for (let c = 0; c < 9; c++) {
      let rr = r;
      let cc = r % 2 === 0 ? c : 8 - c;
      if (flipH) cc = 8 - cc;
      if (flipV) rr = 8 - rr;
      if (transpose) {
        const swap = rr;
        rr = cc;
        cc = swap;
      }
      path.push(rr * 9 + cc);
    }
  }
  return path;
}

function reversePrefix(path: number[], end: number): void {
  for (let i = 0, j = end; i < j; i++, j--) {
    const tmp = path[i]!;
    path[i] = path[j]!;
    path[j] = tmp;
  }
}

function reverseSuffix(path: number[], start: number): void {
  for (let i = start, j = path.length - 1; i < j; i++, j--) {
    const tmp = path[i]!;
    path[i] = path[j]!;
    path[j] = tmp;
  }
}

/** Caminho hamiltoniano aleatório, cortado em 9 trechos conexos de 9 células. */
function pathRegions(rng: Rng): number[] {
  const path = snakePath(rng);
  for (let step = 0; step < 600; step++) {
    const fromStart = rng() < 0.5;
    const end = fromStart ? path[0]! : path[path.length - 1]!;
    const options = NEIGHBORS[end]!;
    const next = options[Math.floor(rng() * options.length)]!;
    const idx = path.indexOf(next);
    if (idx < 0) continue;
    if (fromStart) {
      if (idx > 1) reversePrefix(path, idx - 1);
    } else if (idx < path.length - 2) {
      reverseSuffix(path, idx + 1);
    }
  }
  const ids = new Array<number>(81);
  for (let i = 0; i < 81; i++) ids[path[i]!] = Math.floor(i / 9);
  return ids;
}

/**
 * Nove regiões conexas de 9 células. O caminho principal cresce a partir de
 * 9 sementes, sempre pela região menor, e reequilibra a borda se empacar.
 * Se isso falhar, corta uma árvore geradora aleatória em blocos de 9.
 * Se ainda falhar, corta um caminho hamiltoniano aleatório. O mapa nunca fica igual ao clássico.
 */
export function generateJigsawRegions(rng: Rng): number[] {
  const classic = classicRegionGrid();
  for (let attempt = 0; attempt < 40; attempt++) {
    const grown = growOnce(rng);
    if (grown && !sameRegions(grown, classic)) return grown;
  }
  for (let attempt = 0; attempt < 30; attempt++) {
    const carved = carveTree(rng);
    if (carved && !sameRegions(carved, classic)) return carved;
  }
  for (let attempt = 0; attempt < 40; attempt++) {
    const ids = pathRegions(rng);
    if (jigsawProblems(ids) === null && !sameRegions(ids, classic)) return ids;
  }
  throw new Error('Não foi possível gerar o mapa aleatório');
}

export function compile(mode: PlayMode, regionIds: ArrayLike<number>): Compiled {
  const groups: Group[] = [];
  for (let r = 0; r < 9; r++) {
    const cells: number[] = [];
    for (let c = 0; c < 9; c++) cells.push(r * 9 + c);
    groups.push({ kind: 'row', id: r + 1, cells });
  }
  for (let c = 0; c < 9; c++) {
    const cells: number[] = [];
    for (let r = 0; r < 9; r++) cells.push(r * 9 + c);
    groups.push({ kind: 'col', id: c + 1, cells });
  }
  for (let reg = 0; reg < 9; reg++) {
    const cells: number[] = [];
    for (let i = 0; i < 81; i++) if (regionIds[i] === reg) cells.push(i);
    if (cells.length !== 9) {
      throw new Error(`Região ${reg} tem ${cells.length} células`);
    }
    groups.push({ kind: 'region', id: reg + 1, cells });
  }
  if (mode === 'diagonal') {
    groups.push({
      kind: 'diag',
      id: 1,
      cells: [0, 10, 20, 30, 40, 50, 60, 70, 80],
    });
    groups.push({
      kind: 'diag',
      id: 2,
      cells: [8, 16, 24, 32, 40, 48, 56, 64, 72],
    });
  }
  if (mode === 'windoku') {
    const origins: Array<[number, number]> = [
      [1, 1],
      [1, 5],
      [5, 1],
      [5, 5],
    ];
    for (let w = 0; w < origins.length; w++) {
      const [r0, c0] = origins[w]!;
      const cells: number[] = [];
      for (let r = r0; r < r0 + 3; r++) {
        for (let c = c0; c < c0 + 3; c++) cells.push(r * 9 + c);
      }
      groups.push({ kind: 'window', id: w + 1, cells });
    }
  }

  const exclusions = mode === 'antiknight' ? ANTI_KNIGHT : [];
  const peerSets = Array.from({ length: 81 }, () => new Set<number>());
  for (const g of groups) {
    for (const a of g.cells) {
      for (const b of g.cells) {
        if (a !== b) peerSets[a]!.add(b);
      }
    }
  }
  const exclusionPeers: number[][] = Array.from({ length: 81 }, () => []);
  for (const [a, b] of exclusions) {
    peerSets[a]!.add(b);
    peerSets[b]!.add(a);
    exclusionPeers[a]!.push(b);
    exclusionPeers[b]!.push(a);
  }

  const peers = peerSets.map((set) => [...set]);
  const cellGroups: number[][] = Array.from({ length: 81 }, () => []);
  const inGroup = groups.map(() => new Uint8Array(81));
  groups.forEach((g, gi) => {
    for (const c of g.cells) {
      cellGroups[c]!.push(gi);
      inGroup[gi]![c] = 1;
    }
  });
  const overlaps = groups.map(() => groups.map(() => false));
  for (let a = 0; a < groups.length; a++) {
    for (let b = 0; b < groups.length; b++) {
      if (a === b) continue;
      for (const c of groups[a]!.cells) {
        if (inGroup[b]![c]) {
          overlaps[a]![b] = true;
          break;
        }
      }
    }
  }

  return {
    mode,
    groups,
    peers,
    exclusionPeers,
    exclusions,
    regionIds: Uint8Array.from(regionIds),
    cellGroups,
    inGroup,
    overlaps,
  };
}
