import { nextHint } from '../core/logic';
import { conflictCells } from '../core/solver';
import type { Compiled, Difficulty, GroupKind, Mode, PlayMode, Puzzle, Technique } from '../core/types';
import { compile } from '../core/variants';
import type { SaveGame } from './storage';
import { UndoStack } from './undo';

export type Status = 'playing' | 'paused' | 'won' | 'lost';

export interface HintView {
  cell: number;
  digit: number;
  level: 1 | 2;
  technique: Technique;
  groupKind: GroupKind;
  groupId: number;
}

export interface GameFlags {
  showConflicts: boolean;
  clearNotes: boolean;
  mistakeLimit: boolean;
}

interface Snap {
  values: Uint8Array;
  notes: Uint16Array;
  mistakes: number;
  hintsUsed: number;
  status: Status;
  elapsed: number;
  running: boolean;
  hint: HintView | null;
  message: 'none' | 'contradiction' | null;
}

export interface GameView {
  mode: Mode;
  playMode: PlayMode;
  difficulty: Difficulty;
  achieved: Difficulty;
  seed: string;
  daily: boolean;
  regionIds: number[];
  givens: number[];
  values: number[];
  notes: number[];
  selected: number;
  notesMode: boolean;
  mistakes: number;
  hintsUsed: number;
  hint: HintView | null;
  message: 'none' | 'contradiction' | null;
  status: Status;
  canUndo: boolean;
  canRedo: boolean;
  conflicts: boolean[];
  errors: boolean[];
  showConflicts: boolean;
  mistakeLimit: boolean;
  doneMask: number;
  counted: boolean;
  winRecorded: boolean;
  lossRecorded: boolean;
}

function firstEmpty(values: number[]): number {
  for (let i = 0; i < 81; i++) if (!values[i]) return i;
  return 0;
}

export class Game {
  private mode: Mode = 'classic';
  private playMode: PlayMode = 'classic';
  private difficulty: Difficulty = 'medium';
  private achieved: Difficulty = 'medium';
  private seed = '';
  private daily = false;
  private regionIds: number[] = [];
  private givens: number[] = Array(81).fill(0);
  private solution: number[] = Array(81).fill(0);
  private values: number[] = Array(81).fill(0);
  private notes: number[] = Array(81).fill(0);
  private selected = 0;
  private notesMode = false;
  private mistakes = 0;
  private hintsUsed = 0;
  private hint: HintView | null = null;
  private message: 'none' | 'contradiction' | null = null;
  private status: Status = 'playing';
  private baseElapsed = 0;
  private runningSince: number | null = null;
  private compiled: Compiled | null = null;
  private showConflicts = true;
  private clearNotes = true;
  private mistakeLimit = false;
  private counted = false;
  private winRecorded = false;
  private lossRecorded = false;
  private live = false;
  private history = new UndoStack<Snap>();
  private listeners = new Set<() => void>();
  onStart: (() => void) | null = null;

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  setFlags(flags: GameFlags): void {
    this.showConflicts = flags.showConflicts;
    this.clearNotes = flags.clearNotes;
    this.mistakeLimit = flags.mistakeLimit;
    if (!this.mistakeLimit && this.status === 'lost') {
      this.status = 'playing';
      this.runningSince = Date.now();
    }
    this.refreshStatus();
    this.emit();
  }

  load(puzzle: Puzzle, daily: boolean): void {
    this.history.clear();
    this.mode = puzzle.mode;
    this.playMode = puzzle.playMode;
    this.difficulty = puzzle.difficulty;
    this.achieved = puzzle.achieved;
    this.seed = puzzle.seed;
    this.daily = daily;
    this.regionIds = puzzle.regionIds.slice();
    this.givens = puzzle.givens.slice();
    this.solution = puzzle.solution.slice();
    this.values = puzzle.givens.slice();
    this.notes = Array(81).fill(0);
    this.selected = firstEmpty(this.values);
    this.notesMode = false;
    this.mistakes = 0;
    this.hintsUsed = 0;
    this.hint = null;
    this.message = null;
    this.status = 'playing';
    this.baseElapsed = 0;
    this.runningSince = Date.now();
    this.compiled = compile(puzzle.playMode, puzzle.regionIds);
    this.live = true;
    this.counted = false;
    this.winRecorded = false;
    this.lossRecorded = false;
    this.emit();
  }

  restore(save: SaveGame): void {
    this.history.clear();
    this.mode = save.mode;
    this.playMode = save.playMode;
    this.difficulty = save.difficulty;
    this.achieved = save.achieved;
    this.seed = save.seed;
    this.daily = save.daily;
    this.regionIds = save.regionIds.slice();
    this.givens = save.givens.slice();
    this.solution = save.solution.slice();
    this.values = save.values.slice();
    this.notes = save.notes.length === 81 ? save.notes.slice() : Array(81).fill(0);
    this.selected = save.selected >= 0 && save.selected < 81 ? save.selected : 0;
    this.notesMode = save.notesMode;
    this.mistakes = save.mistakes;
    this.hintsUsed = save.hintsUsed;
    this.hint = null;
    this.message = null;
    this.status = save.status;
    this.baseElapsed = save.elapsedMs;
    this.runningSince = save.status === 'playing' ? Date.now() : null;
    this.compiled = compile(save.playMode, save.regionIds);
    this.live = true;
    this.counted = save.counted;
    this.winRecorded = save.winRecorded;
    this.lossRecorded = save.lossRecorded;
    this.emit();
  }

  exportSave(): SaveGame {
    return {
      version: 1,
      mode: this.mode,
      playMode: this.playMode,
      difficulty: this.difficulty,
      achieved: this.achieved,
      seed: this.seed,
      daily: this.daily,
      regionIds: this.regionIds.slice(),
      givens: this.givens.slice(),
      solution: this.solution.slice(),
      values: this.values.slice(),
      notes: this.notes.slice(),
      selected: this.selected,
      notesMode: this.notesMode,
      mistakes: this.mistakes,
      hintsUsed: this.hintsUsed,
      elapsedMs: this.elapsed(),
      status: this.status,
      counted: this.counted,
      winRecorded: this.winRecorded,
      lossRecorded: this.lossRecorded,
    };
  }

  elapsed(): number {
    if (this.runningSince === null) return this.baseElapsed;
    return this.baseElapsed + (Date.now() - this.runningSince);
  }

  isPristine(): boolean {
    for (let i = 0; i < 81; i++) if (this.values[i] !== this.givens[i]) return false;
    return this.hintsUsed === 0;
  }

  select(cell: number): void {
    if (cell < 0 || cell > 80 || this.status === 'paused') return;
    this.selected = cell;
    this.emit();
  }

  move(dRow: number, dCol: number): void {
    if (this.status === 'paused') return;
    const row = Math.floor(this.selected / 9) + dRow;
    const col = (this.selected % 9) + dCol;
    if (row < 0 || row > 8 || col < 0 || col > 8) return;
    this.selected = row * 9 + col;
    this.emit();
  }

  toggleNotes(): void {
    if (!this.canEdit()) return;
    this.notesMode = !this.notesMode;
    this.emit();
  }

  inputDigit(digit: number): void {
    if (!this.canEdit() || digit < 1 || digit > 9) return;
    const cell = this.selected;
    if (this.givens[cell]) return;
    if (this.notesMode) {
      if (this.values[cell]) return;
      const bit = 1 << digit;
      const next = this.notes[cell]! ^ bit;
      if (next === this.notes[cell]) return;
      this.markStarted();
      this.push();
      this.notes[cell] = next;
      this.hint = null;
      this.message = null;
      this.emit();
      return;
    }
    if (this.values[cell] === digit) return;
    this.markStarted();
    this.push();
    this.values[cell] = digit;
    this.notes[cell] = 0;
    if (this.clearNotes) this.stripNotes(cell, digit);
    if (digit !== this.solution[cell]) this.mistakes += 1;
    this.hint = null;
    this.message = null;
    this.refreshStatus();
    this.emit();
  }

  erase(): void {
    if (!this.canEdit()) return;
    const cell = this.selected;
    if (this.givens[cell]) return;
    if (!this.values[cell] && !this.notes[cell]) return;
    this.markStarted();
    this.push();
    this.values[cell] = 0;
    this.notes[cell] = 0;
    this.hint = null;
    this.message = null;
    this.refreshStatus();
    this.emit();
  }

  undo(): void {
    const snap = this.history.undo(this.capture());
    if (!snap) return;
    this.apply(snap);
    this.emit();
  }

  redo(): void {
    const snap = this.history.redo(this.capture());
    if (!snap) return;
    this.apply(snap);
    this.emit();
  }

  requestHint(): void {
    if (!this.canEdit() || !this.compiled) return;
    if (this.hint) {
      if (this.hint.level === 1) {
        this.hint = { ...this.hint, level: 2 };
        this.emit();
        return;
      }
      this.commitHint();
      this.emit();
      return;
    }
    const step = nextHint(this.values, this.compiled);
    if (step === 'contradiction' || step === null) {
      this.message = step === 'contradiction' ? 'contradiction' : 'none';
      this.emit();
      return;
    }
    if (step.digit !== this.solution[step.cell]) {
      this.message = 'contradiction';
      this.emit();
      return;
    }
    this.markStarted();
    this.hintsUsed += 1;
    this.message = null;
    this.hint = {
      cell: step.cell,
      digit: step.digit,
      level: 1,
      technique: step.technique,
      groupKind: step.groupKind,
      groupId: step.groupId,
    };
    this.emit();
  }

  pause(): void {
    if (this.status !== 'playing') return;
    this.baseElapsed = this.elapsed();
    this.runningSince = null;
    this.status = 'paused';
    this.emit();
  }

  resume(): void {
    if (this.status !== 'paused') return;
    this.runningSince = Date.now();
    this.status = 'playing';
    this.emit();
  }

  markWinRecorded(): void {
    this.winRecorded = true;
  }

  markLossRecorded(): void {
    this.lossRecorded = true;
  }

  view(): GameView {
    const conflicts =
      this.showConflicts && this.compiled ? conflictCells(this.values, this.compiled) : Array(81).fill(false);
    const errors = Array<boolean>(81).fill(false);
    if (this.mistakeLimit) {
      for (let i = 0; i < 81; i++) {
        const value = this.values[i] ?? 0;
        if (value && !this.givens[i] && value !== this.solution[i]) errors[i] = true;
      }
    }
    const correct = new Array<number>(10).fill(0);
    for (let i = 0; i < 81; i++) {
      const digit = this.solution[i] ?? 0;
      if (digit && this.values[i] === digit) correct[digit]! += 1;
    }
    let doneMask = 0;
    for (let digit = 1; digit <= 9; digit++) if (correct[digit] === 9) doneMask |= 1 << digit;
    return {
      mode: this.mode,
      playMode: this.playMode,
      difficulty: this.difficulty,
      achieved: this.achieved,
      seed: this.seed,
      daily: this.daily,
      regionIds: this.regionIds.slice(),
      givens: this.givens.slice(),
      values: this.values.slice(),
      notes: this.notes.slice(),
      selected: this.selected,
      notesMode: this.notesMode,
      mistakes: this.mistakes,
      hintsUsed: this.hintsUsed,
      hint: this.hint ? { ...this.hint } : null,
      message: this.message,
      status: this.status,
      canUndo: this.history.canUndo,
      canRedo: this.history.canRedo,
      conflicts,
      errors,
      showConflicts: this.showConflicts,
      mistakeLimit: this.mistakeLimit,
      doneMask,
      counted: this.counted,
      winRecorded: this.winRecorded,
      lossRecorded: this.lossRecorded,
    };
  }

  private canEdit(): boolean {
    return this.status === 'playing';
  }

  private markStarted(): void {
    if (this.counted) return;
    this.counted = true;
    this.onStart?.();
  }

  private stripNotes(cell: number, digit: number): void {
    if (!this.compiled) return;
    const keep = ~(1 << digit);
    for (const peer of this.compiled.peers[cell]!) {
      this.notes[peer] = this.notes[peer]! & keep;
    }
  }

  private commitHint(): void {
    if (!this.hint) return;
    const { cell, digit } = this.hint;
    this.push();
    this.values[cell] = digit;
    this.notes[cell] = 0;
    if (this.clearNotes) this.stripNotes(cell, digit);
    this.hint = null;
    this.refreshStatus();
  }

  private refreshStatus(): void {
    if (!this.live) return;
    if (this.matches()) {
      this.stopTimer();
      this.status = 'won';
      return;
    }
    if (this.mistakeLimit && this.mistakes >= 3) {
      this.stopTimer();
      this.status = 'lost';
      return;
    }
    if (this.status === 'won' || this.status === 'lost') {
      this.status = 'playing';
      this.runningSince = Date.now();
    }
  }

  private matches(): boolean {
    for (let i = 0; i < 81; i++) if (this.values[i] !== this.solution[i]) return false;
    return true;
  }

  private stopTimer(): void {
    if (this.runningSince === null) return;
    this.baseElapsed += Date.now() - this.runningSince;
    this.runningSince = null;
  }

  private capture(): Snap {
    return {
      values: Uint8Array.from(this.values),
      notes: Uint16Array.from(this.notes),
      mistakes: this.mistakes,
      hintsUsed: this.hintsUsed,
      status: this.status,
      elapsed: this.elapsed(),
      running: this.runningSince !== null,
      hint: this.hint ? { ...this.hint } : null,
      message: this.message,
    };
  }

  private apply(snap: Snap): void {
    this.values = Array.from(snap.values);
    this.notes = Array.from(snap.notes);
    this.mistakes = snap.mistakes;
    this.hintsUsed = snap.hintsUsed;
    this.status = snap.status;
    this.hint = snap.hint ? { ...snap.hint } : null;
    this.message = snap.message;
    this.baseElapsed = snap.elapsed;
    this.runningSince = snap.running && snap.status === 'playing' ? Date.now() : null;
  }

  private push(): void {
    this.history.push(this.capture());
  }

  private emit(): void {
    for (const listener of this.listeners) listener();
  }
}

export function formatTime(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}
