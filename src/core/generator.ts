import { analyze } from './logic';
import { hashSeed, mulberry32, range, shuffle, type Rng } from './rng';
import { countSolutions, fillGrid, isValidAssignment } from './solver';
import type { Compiled, Difficulty, GenerateOptions, PlayMode, Puzzle } from './types';
import { DIFFICULTIES, PLAY_MODES } from './types';
import { classicRegionGrid, compile, generateJigsawRegions } from './variants';

/**
 * Alvo de pistas. Se a grade ainda estiver fácil demais, continue removendo.
 * Mapas irregulares e modos com grupos extras pedem faixas diferentes:
 * o extra restringe o preenchimento, mas a unicidade ao cavar pede mais pistas
 * no jigsaw e menos quando há diagonais, janelas ou anti-cavalo.
 */
const TARGET_CLUES: Record<PlayMode, Record<Difficulty, number>> = {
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

/** Cada uma dessas sementes produz os quatro níveis em uma tentativa. */
const RESERVE_SEED: Record<PlayMode, number> = {
  classic: 187,
  jigsaw: 0,
  diagonal: 1,
  windoku: 8,
  antiknight: 1,
};

const MAX_LEVEL: Record<Difficulty, number> = {
  easy: 0,
  medium: 1,
  hard: 2,
  expert: 2,
};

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

/** Se a remoção pulou direto para Expert, tente devolver outra pista. */
function restoreForHard(
  grid: Uint8Array,
  solution: Uint8Array,
  compiled: Compiled,
  partial: Uint8Array,
  removed: number,
): boolean {
  for (let i = 0; i < grid.length; i++) {
    if (i === removed || partial[i]) continue;
    grid[i] = solution[i]!;
    const result = analyze(grid, compiled);
    if (result.solved && result.level === MAX_LEVEL.hard && sameSolution(result.values, solution)) return true;
    grid[i] = 0;
  }
  return false;
}

function dig(
  solution: Uint8Array,
  compiled: Compiled,
  difficulty: Difficulty,
  rng: Rng,
): Uint8Array | null {
  const grid = solution.slice();
  const target = TARGET_CLUES[compiled.mode][difficulty];
  let clues = grid.length;
  let match: Uint8Array | null = null;
  for (const cell of shuffle(range(81), rng)) {
    grid[cell] = 0;
    const result = analyze(grid, compiled);
    if (result.solved && result.level <= MAX_LEVEL[difficulty] && sameSolution(result.values, solution)) {
      clues--;
      if (classifyDifficulty(result.level, clues, compiled.mode) === difficulty) {
        if (clues <= target) return grid;
        match = grid.slice();
      }
      continue;
    }
    if (!result.solved && !result.contradiction && (difficulty === 'expert' || difficulty === 'hard')) {
      const counted = countSolutions(grid, compiled, 2, 1500);
      if (!counted.capped && counted.count === 1) {
        if (difficulty === 'expert' || restoreForHard(grid, solution, compiled, result.values, cell)) return grid;
      }
    }
    grid[cell] = solution[cell]!;
  }
  return match;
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

/** Mesma seed + modo + dificuldade percorre a mesma sequência de tentativas. */
export function generatePuzzle(options: GenerateOptions): Puzzle {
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

  // Trios e X-Wing são especialmente raros no clássico.
  const maxAttempts = options.maxAttempts ?? (playMode === 'classic' && difficulty === 'hard' ? 40 : 8);
  for (let attempt = 0; attempt <= maxAttempts; attempt++) {
    const reserve = attempt === maxAttempts;
    const source = reserve ? mulberry32(RESERVE_SEED[playMode]) : rng;
    const map = makeSolved(playMode, source);
    if (!map) continue;
    const givens = dig(map.solution, map.compiled, difficulty, source);
    if (!givens) continue;
    if (reserve) {
      // Renomear os dígitos preserva a unicidade, mas pode mudar a ordem das técnicas.
      const digits = [0, ...shuffle(range(9).map((i) => i + 1), rng)];
      const renamed = givens.map((n) => digits[n]!);
      const result = analyze(renamed, map.compiled);
      const grade = classifyDifficulty(result.level, renamed.filter(Boolean).length, playMode);
      if (!result.contradiction && grade === difficulty) {
        givens.set(renamed);
        map.solution = map.solution.map((n) => digits[n]!);
      }
    }
    return {
      mode: options.mode,
      playMode,
      difficulty,
      achieved: difficulty,
      seed: options.seed,
      givens: Array.from(givens),
      solution: Array.from(map.solution),
      regionIds: map.regionIds,
    };
  }
  throw new Error('Não foi possível gerar o puzzle');
}
