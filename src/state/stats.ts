import { DIFFICULTIES, PLAY_MODES, type Difficulty, type PlayMode } from '../core/types';

export interface BucketStats {
  played: number;
  won: number;
  bestMs: number | null;
  streak: number;
  /** Partida em andamento que ainda não teve vitória nem derrota. */
  pending: boolean;
}

export type StatsBook = Record<PlayMode, Record<Difficulty, BucketStats>>;

function emptyBucket(): BucketStats {
  return { played: 0, won: 0, bestMs: null, streak: 0, pending: false };
}

export function emptyStats(): StatsBook {
  const book = {} as StatsBook;
  for (const mode of PLAY_MODES) {
    book[mode] = {} as StatsBook[PlayMode];
    for (const difficulty of DIFFICULTIES) book[mode][difficulty] = emptyBucket();
  }
  return book;
}

export function noteStart(book: StatsBook, mode: PlayMode, difficulty: Difficulty): void {
  const row = book[mode][difficulty];
  if (row.pending) row.streak = 0;
  row.played += 1;
  row.pending = true;
}

export function noteWin(book: StatsBook, mode: PlayMode, difficulty: Difficulty, elapsedMs: number): void {
  const row = book[mode][difficulty];
  row.won += 1;
  row.streak += 1;
  row.pending = false;
  if (row.bestMs === null || elapsedMs < row.bestMs) row.bestMs = elapsedMs;
}

export function noteLoss(book: StatsBook, mode: PlayMode, difficulty: Difficulty): void {
  const row = book[mode][difficulty];
  row.streak = 0;
  row.pending = false;
}

export function noteAbandon(book: StatsBook, mode: PlayMode, difficulty: Difficulty): void {
  const row = book[mode][difficulty];
  if (!row.pending) return;
  row.streak = 0;
  row.pending = false;
}
