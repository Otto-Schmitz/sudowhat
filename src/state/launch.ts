import { DIFFICULTIES, PLAY_MODES, type Difficulty, type Mode, type PlayMode } from '../core/types';

export interface Launch {
  mode: Mode;
  difficulty: Difficulty;
  seed: string;
  daily: boolean;
}

function isMode(value: string | null): value is Mode {
  return value === 'surprise' || (PLAY_MODES as readonly string[]).includes(value ?? '');
}

function isDifficulty(value: string | null): value is Difficulty {
  return (DIFFICULTIES as readonly string[]).includes(value ?? '');
}

/** Desafio do dia no calendário local. A semente carrega a data, então o link reproduz a mesma partida. */
export function dailyChallenge(date = new Date()): Launch {
  const year = date.getFullYear();
  const month = date.getMonth() + 1;
  const day = date.getDate();
  const seed = `daily-${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  const start = Date.UTC(year, 0, 1);
  const today = Date.UTC(year, month - 1, day);
  const dayOfYear = Math.floor((today - start) / 86_400_000);
  const mode: PlayMode = PLAY_MODES[dayOfYear % PLAY_MODES.length]!;
  const difficulty = DIFFICULTIES[dayOfYear % DIFFICULTIES.length]!;
  return { mode, difficulty, seed, daily: true };
}

export function readLaunch(search = ''): Launch | null {
  const params = new URLSearchParams(search);
  if (params.get('daily') === '1' && !params.get('seed')) return dailyChallenge();
  const mode = params.get('mode');
  const seed = params.get('seed');
  if (!seed || !isMode(mode)) return null;
  const requested = params.get('diff');
  const difficulty = isDifficulty(requested) ? requested : 'medium';
  return { mode, difficulty, seed, daily: params.get('daily') === '1' };
}

export function writeLaunch(launch: Launch): void {
  const params = new URLSearchParams();
  params.set('mode', launch.mode);
  params.set('diff', launch.difficulty);
  params.set('seed', launch.seed);
  if (launch.daily) params.set('daily', '1');
  const next = `?${params.toString()}`;
  if (location.search === next) return;
  history.replaceState(null, '', next);
}
