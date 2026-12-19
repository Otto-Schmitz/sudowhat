import { describe, expect, it } from 'vitest';
import { classifyDifficulty, generatePuzzle } from '../src/core/generator';
import { analyze } from '../src/core/logic';
import { countSolutions, isValidAssignment } from '../src/core/solver';
import { DIFFICULTIES, PLAY_MODES, type Puzzle } from '../src/core/types';
import { classicRegionGrid, compile, jigsawProblems } from '../src/core/variants';

function expectUnique(puzzle: Puzzle) {
  const compiled = compile(puzzle.playMode, puzzle.regionIds);
  expect(puzzle.givens).toHaveLength(81);
  expect(puzzle.solution).toHaveLength(81);
  expect(isValidAssignment(puzzle.solution, compiled)).toBe(true);
  for (let i = 0; i < 81; i++) {
    if (puzzle.givens[i]) expect(puzzle.givens[i]).toBe(puzzle.solution[i]);
  }
  if (puzzle.playMode === 'jigsaw') expect(jigsawProblems(puzzle.regionIds)).toBeNull();
  const counted = countSolutions(puzzle.givens, compiled, 2, 100_000);
  expect(counted.capped).toBe(false);
  expect(counted.count).toBe(1);
  return compiled;
}

describe('gerador', () => {
  it('cada modo produz 20 puzzles de solução única', () => {
    for (const mode of PLAY_MODES) {
      for (let n = 0; n < 20; n++) {
        expectUnique(generatePuzzle({ mode, difficulty: 'easy', seed: `${mode}-unico-${n}`, maxAttempts: 1 }));
      }
    }
  });

  it('mapa aleatório não usa as regiões clássicas', () => {
    const classic = classicRegionGrid().join(',');
    for (let n = 0; n < 24; n++) {
      const puzzle = generatePuzzle({ mode: 'jigsaw', difficulty: 'expert', seed: `jigsaw-mapa-${n}` });
      expect(puzzle.regionIds.join(',')).not.toBe(classic);
      expect(jigsawProblems(puzzle.regionIds)).toBeNull();
    }
  });

  it.each(PLAY_MODES)('%s respeita o nível escolhido, inclusive na reserva', (mode) => {
    for (const difficulty of DIFFICULTIES) {
      // No clássico, a seed 0 devolvia Médio ao selecionar Expert.
      for (const maxAttempts of [undefined, 0]) {
        const puzzle = generatePuzzle({ mode, difficulty, seed: '0', maxAttempts });
        const compiled = expectUnique(puzzle);
        const result = analyze(puzzle.givens, compiled);
        expect(result.contradiction).toBe(false);
        expect(classifyDifficulty(result.level, puzzle.givens.filter(Boolean).length, mode)).toBe(difficulty);
        expect(puzzle.difficulty).toBe(difficulty);
        expect(puzzle.achieved).toBe(difficulty);
      }
    }
  });

  it('a mesma seed reproduz o mesmo puzzle', () => {
    for (const mode of [...PLAY_MODES, 'surprise' as const]) {
      const first = generatePuzzle({ mode, difficulty: 'medium', seed: `igual-${mode}` });
      const second = generatePuzzle({ mode, difficulty: 'medium', seed: `igual-${mode}` });
      expect(second.givens).toEqual(first.givens);
      expect(second.solution).toEqual(first.solution);
      expect(second.regionIds).toEqual(first.regionIds);
      expect(second.playMode).toBe(first.playMode);
      expect(second.difficulty).toBe(first.difficulty);
    }
  });

  it('dificuldade fácil só precisa de singles', () => {
    for (const mode of PLAY_MODES) {
      const puzzle = generatePuzzle({ mode, difficulty: 'easy', seed: `facil-${mode}` });
      const compiled = compile(puzzle.playMode, puzzle.regionIds);
      const graded = analyze(puzzle.givens, compiled);
      expect(graded.contradiction).toBe(false);
      expect(graded.solved).toBe(true);
      expect(graded.level).toBe(0);
    }
  });

  it('gera um puzzle de cada modo em menos de 2s em média', () => {
    const difficulties = ['easy', 'medium'] as const;
    let total = 0;
    let n = 0;
    for (const mode of PLAY_MODES) {
      for (const difficulty of difficulties) {
        const start = performance.now();
        generatePuzzle({ mode, difficulty, seed: `tempo-${mode}-${difficulty}` });
        total += performance.now() - start;
        n++;
      }
    }
    expect(total / n).toBeLessThan(2000);
  });
});
