import { analyze } from './logic';
import { hashSeed, mulberry32, range, shuffle, type Rng } from './rng';
import { countSolutions, fillGrid, isValidAssignment } from './solver';
import type { Compiled, Difficulty, GenerateOptions, PlayMode, Puzzle } from './types';
import { DIFFICULTIES, PLAY_MODES } from './types';
import { classicRegionGrid, compile, generateJigsawRegions } from './variants';

/**
 * Piso de pistas. Abaixo disso a escavação para.
 * Mapas irregulares e modos com grupos extras pedem faixas diferentes:
 * o extra restringe o preenchimento, mas a unicidade ao cavar pede mais pistas
 * no jigsaw e menos quando há diagonais, janelas ou anti-cavalo.
 */
const FLOOR: Record<PlayMode, Record<Difficulty, number>> = {
  classic: { easy: 40, medium: 32, hard: 28, expert: 23 },
  jigsaw: { easy: 46, medium: 38, hard: 33, expert: 29 },
  diagonal: { easy: 36, medium: 30, hard: 26, expert: 22 },
  windoku: { easy: 32, medium: 27, hard: 23, expert: 19 },
  antiknight: { easy: 30, medium: 25, hard: 22, expert: 18 },
};

/** Poucas pistas sobem a classificação para expert mesmo se a lógica fecha. */
const EXPERT_CLUES: Record<PlayMode, number> = {
  classic: 23,
  jigsaw: 28,
  diagonal: 21,
  windoku: 18,
  antiknight: 17,
};

const MAX_LEVEL: Record<Difficulty, number> = {
  easy: 0,
  medium: 1,
  hard: 2,
  expert: 2,
};

function rank(difficulty: Difficulty): number {
  return DIFFICULTIES.indexOf(difficulty);
}

function clueCount(grid: ArrayLike<number>): number {
  let n = 0;
  for (let i = 0; i < 81; i++) if ((grid[i] ?? 0) !== 0) n++;
  return n;
}

function sameSolution(values: ArrayLike<number>, solution: Uint8Array): boolean {
  for (let i = 0; i < 81; i++) if ((values[i] ?? 0) !== solution[i]) return false;
  return true;
}

export function classifyDifficulty(level: number, clues: number, mode: PlayMode): Difficulty {
  if (level >= 3) return 'expert';
  if (level <= 0 && clues <= EXPERT_CLUES[mode]) return 'expert';
  if (level >= 2) return 'hard';
  if (level >= 1) return 'medium';
  return 'easy';
}

function removalKeepsBand(
  grid: Uint8Array,
  compiled: Compiled,
  solution: Uint8Array,
  maxLevel: number,
): boolean {
  const result = analyze(grid, compiled);
  if (result.contradiction || !result.solved) return false;
  if (result.level > maxLevel) return false;
  return sameSolution(result.values, solution);
}

function dig(
  solution: Uint8Array,
  compiled: Compiled,
  difficulty: Difficulty,
  mode: PlayMode,
  rng: Rng,
): Uint8Array {
  const grid = solution.slice();
  const order = shuffle(range(81), rng);
  const floor = FLOOR[mode][difficulty];
  const maxLevel = MAX_LEVEL[difficulty];

  for (const cell of order) {
    if (clueCount(grid) <= floor) break;
    const saved = grid[cell]!;
    grid[cell] = 0;
    if (!removalKeepsBand(grid, compiled, solution, maxLevel)) grid[cell] = saved;
  }

  if (difficulty === 'expert') {
    let counts = 0;
    for (const cell of order) {
      if (grid[cell] === 0) continue;
      if (clueCount(grid) <= floor) break;
      const saved = grid[cell]!;
      grid[cell] = 0;
      const result = analyze(grid, compiled);
      if (result.solved && result.level <= 2 && sameSolution(result.values, solution)) continue;
      if (!result.solved && !result.contradiction && counts < 8) {
        counts++;
        const counted = countSolutions(grid, compiled, 2, 1500);
        if (!counted.capped && counted.count === 1) continue;
      }
      grid[cell] = saved;
    }
  }

  return grid;
}

function makeSolved(
  mode: PlayMode,
  rng: Rng,
): { solution: Uint8Array; compiled: Compiled; regionIds: number[] } | null {
  const tries = mode === 'jigsaw' ? 12 : 3;
  for (let t = 0; t < tries; t++) {
    const regionIds = mode === 'jigsaw' ? generateJigsawRegions(rng) : classicRegionGrid();
    const compiled = compile(mode, regionIds);
    const solution = fillGrid(compiled, rng, mode === 'jigsaw' ? 8_000 : 20_000);
    if (solution && isValidAssignment(solution, compiled)) {
      return { solution, compiled, regionIds };
    }
  }
  return null;
}

interface Built {
  givens: Uint8Array;
  solution: Uint8Array;
  regionIds: number[];
  achieved: Difficulty;
}

function buildOne(mode: PlayMode, difficulty: Difficulty, rng: Rng): Built | null {
  const map = makeSolved(mode, rng);
  if (!map) return null;
  const givens = dig(map.solution, map.compiled, difficulty, mode, rng);
  const analysis = analyze(givens, map.compiled);
  if (analysis.contradiction) return null;

  let achieved: Difficulty;
  if (!analysis.solved) {
    const counted = countSolutions(givens, map.compiled, 2, 20_000);
    if (counted.capped || counted.count !== 1) return null;
    achieved = 'expert';
  } else if (!sameSolution(analysis.values, map.solution)) {
    return null;
  } else {
    achieved = classifyDifficulty(analysis.level, clueCount(givens), mode);
  }

  return {
    givens,
    solution: map.solution,
    regionIds: map.regionIds,
    achieved,
  };
}

/**
 * Mesma seed + modo + dificuldade percorre a mesma sequência de tentativas.
 * O relógio não entra na escolha: há um teto fixo de tentativas, calibrado
 * para ficar perto de 1,5 s. A primeira tentativa com a dificuldade exata
 * vence; senão fica a mais próxima.
 */
export function generatePuzzle(options: GenerateOptions): Puzzle {
  const maxAttempts = options.maxAttempts ?? 3;
  let difficulty = options.difficulty;
  const seedKey =
    options.mode === 'surprise'
      ? `surprise|${options.seed}`
      : `${options.mode}|${difficulty}|${options.seed}`;
  const rng = mulberry32(hashSeed(seedKey));

  let playMode: PlayMode;
  if (options.mode === 'surprise') {
    playMode = PLAY_MODES[Math.floor(rng() * PLAY_MODES.length)]!;
    difficulty = DIFFICULTIES[Math.floor(rng() * DIFFICULTIES.length)]!;
  } else {
    playMode = options.mode;
  }

  let best: (Built & { dist: number }) | null = null;
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const built = buildOne(playMode, difficulty, rng);
    if (!built) continue;
    const dist = Math.abs(rank(built.achieved) - rank(difficulty));
    if (!best || dist < best.dist) best = { ...built, dist };
    if (dist === 0) break;
  }
  if (!best) throw new Error('Não foi possível gerar o puzzle');

  return {
    mode: options.mode,
    playMode,
    difficulty,
    achieved: best.achieved,
    seed: options.seed,
    givens: Array.from(best.givens),
    solution: Array.from(best.solution),
    regionIds: best.regionIds,
  };
}
