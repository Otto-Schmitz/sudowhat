import { describe, expect, it } from 'vitest';
import { generatePuzzle } from '../src/core/generator';
import { dailyChallenge, readLaunch } from '../src/state/launch';
import { Game } from '../src/state/game';
import { noteStart, noteWin, emptyStats } from '../src/state/stats';

describe('partida', () => {
  const puzzle = generatePuzzle({ mode: 'classic', difficulty: 'easy', seed: 'partida', maxAttempts: 1 });

  it('desfaz notas, erros e lances', () => {
    const game = new Game();
    game.setFlags({ showConflicts: true, clearNotes: true, mistakeLimit: true });
    game.load(puzzle, false);
    const cell = game.view().values.findIndex((value) => value === 0);
    expect(cell).toBeGreaterThanOrEqual(0);
    game.select(cell);
    game.toggleNotes();
    game.inputDigit(4);
    expect(game.view().notes[cell]! & (1 << 4)).toBeGreaterThan(0);
    game.undo();
    expect(game.view().notes[cell]).toBe(0);

    game.toggleNotes();
    const wrong = puzzle.solution[cell] === 1 ? 2 : 1;
    game.inputDigit(wrong);
    expect(game.view().mistakes).toBe(1);
    expect(game.view().errors[cell]).toBe(true);
    game.undo();
    expect(game.view().mistakes).toBe(0);
    expect(game.view().values[cell]).toBe(0);
    game.redo();
    expect(game.view().values[cell]).toBe(wrong);
  });

  it('marca o botão quando os nove acertos de um número estão na grade', () => {
    const game = new Game();
    game.load(puzzle, false);
    const digit = puzzle.solution.find((value) => {
      const placed = puzzle.solution.filter((item) => item === value).length;
      const given = puzzle.givens.filter((item, index) => item !== 0 && puzzle.solution[index] === value).length;
      return placed === 9 && given < 9;
    });
    expect(digit).toBeGreaterThan(0);
    expect(game.view().doneMask & (1 << digit!)).toBe(0);
    for (let i = 0; i < 81; i++) {
      if (puzzle.solution[i] !== digit || puzzle.givens[i]) continue;
      game.select(i);
      game.inputDigit(digit!);
    }
    expect(game.view().doneMask & (1 << digit!)).toBeGreaterThan(0);
    const pending = puzzle.solution.findIndex((value, index) => value !== digit && puzzle.givens[index] === 0);
    expect(pending).toBeGreaterThanOrEqual(0);
    expect(game.view().doneMask & (1 << puzzle.solution[pending]!)).toBe(0);
  });

  it('completa a grade e oferece dica em três passos', () => {
    const game = new Game();
    game.setFlags({ showConflicts: true, clearNotes: true, mistakeLimit: false });
    game.load(puzzle, false);
    game.requestHint();
    const hint = game.view().hint;
    expect(hint?.level).toBe(1);
    expect(hint?.digit).toBe(puzzle.solution[hint!.cell]);
    game.requestHint();
    expect(game.view().hint?.level).toBe(2);
    game.requestHint();
    expect(game.view().values[hint!.cell]).toBe(hint!.digit);
    expect(game.view().hintsUsed).toBe(1);

    for (let i = 0; i < 81; i++) {
      if (game.view().values[i]) continue;
      game.select(i);
      game.inputDigit(puzzle.solution[i]!);
    }
    expect(game.view().status).toBe('won');
  });
});

describe('lançamento', () => {
  it('lê a URL e fixa o desafio do dia', () => {
    expect(readLaunch('?mode=jigsaw&diff=hard&seed=abc123')).toEqual({
      mode: 'jigsaw',
      difficulty: 'hard',
      seed: 'abc123',
      daily: false,
    });
    const day = dailyChallenge(new Date(2026, 11, 11));
    expect(day.seed).toBe('daily-2026-12-11');
    expect(dailyChallenge(new Date(2026, 11, 11))).toEqual(day);
  });

  it('conta vitória e sequência', () => {
    const book = emptyStats();
    noteStart(book, 'classic', 'easy');
    noteWin(book, 'classic', 'easy', 12_000);
    expect(book.classic.easy.played).toBe(1);
    expect(book.classic.easy.won).toBe(1);
    expect(book.classic.easy.streak).toBe(1);
    expect(book.classic.easy.bestMs).toBe(12_000);
  });
});
