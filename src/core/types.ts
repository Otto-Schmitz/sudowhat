export type PlayMode = 'classic' | 'jigsaw' | 'diagonal' | 'windoku' | 'antiknight';

export type Mode = PlayMode | 'surprise';

export type Difficulty = 'easy' | 'medium' | 'hard' | 'expert';

export type GroupKind = 'row' | 'col' | 'region' | 'diag' | 'window';

export type Technique =
  | 'naked-single'
  | 'hidden-single'
  | 'naked-pair'
  | 'hidden-pair'
  | 'intersection'
  | 'naked-triple'
  | 'hidden-triple'
  | 'x-wing';

export interface Group {
  kind: GroupKind;
  /** Índice 1-based para exibição. */
  id: number;
  cells: number[];
}

export interface Compiled {
  mode: PlayMode;
  groups: Group[];
  peers: number[][];
  exclusionPeers: number[][];
  exclusions: Array<[number, number]>;
  regionIds: Uint8Array;
  cellGroups: number[][];
  inGroup: Uint8Array[];
  overlaps: boolean[][];
}

export interface Puzzle {
  mode: Mode;
  playMode: PlayMode;
  difficulty: Difficulty;
  achieved: Difficulty;
  seed: string;
  givens: number[];
  solution: number[];
  regionIds: number[];
}

export interface GenerateOptions {
  mode: Mode;
  difficulty: Difficulty;
  seed: string;
  /** Tentativas com a semente da partida antes de usar a reserva do mesmo nível. */
  maxAttempts?: number;
}

export interface HintStep {
  technique: Technique;
  level: number;
  cell: number;
  digit: number;
  groupKind: GroupKind;
  groupId: number;
}

export const PLAY_MODES: PlayMode[] = ['classic', 'jigsaw', 'diagonal', 'windoku', 'antiknight'];

export const DIFFICULTIES: Difficulty[] = ['easy', 'medium', 'hard', 'expert'];
