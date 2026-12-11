import type { Difficulty, Mode, PlayMode } from '../core/types';
import { emptyStats, type StatsBook } from './stats';
import type { Locale } from '../i18n';

export type ThemeChoice = 'light' | 'dark' | 'system';

export interface Settings {
  theme: ThemeChoice;
  lang: Locale;
  showConflicts: boolean;
  clearNotes: boolean;
  mistakeLimit: boolean;
  regionColors: boolean;
}

export interface SaveGame {
  version: 1;
  mode: Mode;
  playMode: PlayMode;
  difficulty: Difficulty;
  achieved: Difficulty;
  seed: string;
  daily: boolean;
  regionIds: number[];
  givens: number[];
  solution: number[];
  values: number[];
  notes: number[];
  selected: number;
  notesMode: boolean;
  mistakes: number;
  hintsUsed: number;
  elapsedMs: number;
  status: 'playing' | 'paused' | 'won' | 'lost';
  counted: boolean;
  winRecorded: boolean;
  lossRecorded: boolean;
}

const SETTINGS_KEY = 'sudowhat.settings.v1';
const STATS_KEY = 'sudowhat.stats.v1';
const SAVE_KEY = 'sudowhat.save.v1';

export const defaultSettings = (): Settings => ({
  theme: 'system',
  lang: 'pt-BR',
  showConflicts: true,
  clearNotes: true,
  mistakeLimit: false,
  regionColors: false,
});

function readJson<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function writeJson(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* armazenamento cheio ou bloqueado */
  }
}

export function loadSettings(): Settings {
  const saved = readJson<Partial<Settings>>(SETTINGS_KEY);
  return { ...defaultSettings(), ...saved };
}

export function saveSettings(settings: Settings): void {
  writeJson(SETTINGS_KEY, settings);
}

export function loadStats(): StatsBook {
  const saved = readJson<StatsBook>(STATS_KEY);
  const book = emptyStats();
  if (!saved) return book;
  for (const mode of Object.keys(book) as PlayMode[]) {
    for (const difficulty of Object.keys(book[mode]) as Difficulty[]) {
      const row = saved[mode]?.[difficulty];
      if (!row) continue;
      book[mode][difficulty] = {
        played: row.played ?? 0,
        won: row.won ?? 0,
        bestMs: row.bestMs ?? null,
        streak: row.streak ?? 0,
        pending: row.pending ?? false,
      };
    }
  }
  return book;
}

export function saveStats(book: StatsBook): void {
  writeJson(STATS_KEY, book);
}

export function loadSave(): SaveGame | null {
  const saved = readJson<SaveGame>(SAVE_KEY);
  if (!saved || saved.version !== 1) return null;
  if (!Array.isArray(saved.givens) || saved.givens.length !== 81) return null;
  if (!Array.isArray(saved.solution) || saved.solution.length !== 81) return null;
  if (!Array.isArray(saved.values) || saved.values.length !== 81) return null;
  if (!Array.isArray(saved.regionIds) || saved.regionIds.length !== 81) return null;
  return saved;
}

export function saveGame(save: SaveGame): void {
  writeJson(SAVE_KEY, save);
}
