import { t } from '../i18n';
import type { GameView } from '../state/game';

export interface BoardCell {
  index: number;
  button: HTMLButtonElement;
  value: HTMLSpanElement;
  notesBox: HTMLSpanElement;
  notes: HTMLElement[];
  tick: HTMLSpanElement;
}

const WINDOWS: Array<[number, number]> = [
  [1, 1],
  [1, 5],
  [5, 1],
  [5, 5],
];

function windowEdges(index: number): { n: boolean; e: boolean; s: boolean; w: boolean } {
  const row = Math.floor(index / 9);
  const col = index % 9;
  for (const [r0, c0] of WINDOWS) {
    if (row < r0 || row >= r0 + 3 || col < c0 || col >= c0 + 3) continue;
    return { n: row === r0, e: col === c0 + 2, s: row === r0 + 2, w: col === c0 };
  }
  return { n: false, e: false, s: false, w: false };
}

function onDiagonal(index: number): boolean {
  if (index % 10 === 0) return true;
  return index % 8 === 0 && index > 0 && index < 80;
}

function noteList(mask: number): string {
  const digits: string[] = [];
  for (let digit = 1; digit <= 9; digit++) if (mask & (1 << digit)) digits.push(String(digit));
  return digits.join(' ');
}

function cellLabel(view: GameView, index: number): string {
  const row = Math.floor(index / 9) + 1;
  const col = (index % 9) + 1;
  const value = view.values[index] ?? 0;
  if (view.givens[index]) return t('cell.given', { row, col, value });
  if (value) return t('cell.value', { row, col, value });
  const notes = noteList(view.notes[index] ?? 0);
  if (notes) return t('cell.notes', { row, col, notes });
  return t('cell.empty', { row, col });
}

export function createBoard(onSelect: (index: number) => void): {
  root: HTMLDivElement;
  cells: BoardCell[];
} {
  const root = document.createElement('div');
  root.className = 'board';
  root.setAttribute('role', 'grid');
  const cells: BoardCell[] = [];

  for (let row = 0; row < 9; row++) {
    const line = document.createElement('div');
    line.className = 'row';
    line.setAttribute('role', 'row');
    for (let col = 0; col < 9; col++) {
      const index = row * 9 + col;
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'cell';
      button.setAttribute('role', 'gridcell');
      const value = document.createElement('span');
      value.className = 'value';
      const notes = document.createElement('span');
      notes.className = 'notes';
      const noteCells: HTMLElement[] = [];
      for (let digit = 1; digit <= 9; digit++) {
        const mark = document.createElement('i');
        mark.textContent = String(digit);
        notes.append(mark);
        noteCells.push(mark);
      }
      const tick = document.createElement('span');
      tick.className = 'tick';
      tick.hidden = true;
      button.append(value, notes, tick);
      button.addEventListener('click', () => onSelect(index));
      line.append(button);
      cells.push({ index, button, value, notesBox: notes, notes: noteCells, tick });
    }
    root.append(line);
  }
  return { root, cells };
}

export function paintBoard(board: HTMLDivElement, cells: BoardCell[], view: GameView, colors: boolean): void {
  board.classList.toggle('colors', colors);
  board.setAttribute('aria-label', t('board.label'));
  const selected = view.selected;
  const selectedValue = view.values[selected] ?? 0;
  const selectedRow = Math.floor(selected / 9);
  const selectedCol = selected % 9;
  const selectedRegion = view.regionIds[selected];

  for (const cell of cells) {
    const index = cell.index;
    const value = view.values[index] ?? 0;
    const given = (view.givens[index] ?? 0) !== 0;
    const row = Math.floor(index / 9);
    const col = index % 9;
    const east = col < 8 && view.regionIds[index] !== view.regionIds[index + 1];
    const south = row < 8 && view.regionIds[index] !== view.regionIds[index + 9];
    const peer =
      index !== selected &&
      (row === selectedRow || col === selectedCol || view.regionIds[index] === selectedRegion);
    const same = selectedValue !== 0 && value === selectedValue;

    cell.button.className = 'cell';
    if (given) cell.button.classList.add('given');
    else if (value) cell.button.classList.add('entered');
    if (index === selected) cell.button.classList.add('selected');
    if (peer) cell.button.classList.add('peer');
    if (same) cell.button.classList.add('same');
    if (view.conflicts[index]) cell.button.classList.add('conflict');
    if (view.errors[index]) cell.button.classList.add('error');
    if (view.hint?.cell === index) cell.button.classList.add('hint');
    if (east) cell.button.classList.add('be');
    if (south) cell.button.classList.add('bs');
    if (view.playMode === 'diagonal' && onDiagonal(index)) cell.button.classList.add('diag');

    cell.button.dataset.region = String(view.regionIds[index] ?? 0);
    cell.button.tabIndex = index === selected ? 0 : -1;
    cell.button.setAttribute('aria-selected', index === selected ? 'true' : 'false');
    cell.button.setAttribute('aria-label', cellLabel(view, index));

    cell.tick.hidden = view.playMode !== 'diagonal' || !onDiagonal(index);
    if (value) {
      cell.value.hidden = false;
      cell.value.textContent = String(value);
      cell.notesBox.hidden = true;
    } else {
      cell.value.hidden = true;
      cell.value.textContent = '';
      cell.notesBox.hidden = false;
      const mask = view.notes[index] ?? 0;
      for (let digit = 1; digit <= 9; digit++) {
        cell.notes[digit - 1]!.classList.toggle('off', (mask & (1 << digit)) === 0);
      }
    }

    const shadows: string[] = [];
    if (view.playMode === 'windoku') {
      const edges = windowEdges(index);
      if (edges.n) shadows.push('inset 0 2px 0 var(--accent)');
      if (edges.s) shadows.push('inset 0 -2px 0 var(--accent)');
      if (edges.w) shadows.push('inset 2px 0 0 var(--accent)');
      if (edges.e) shadows.push('inset -2px 0 0 var(--accent)');
    }
    if (view.hint?.cell === index) shadows.push('inset 0 0 0 2px var(--accent)');
    cell.button.style.boxShadow = shadows.join(', ');
  }
}

export function focusCell(cells: BoardCell[], index: number): void {
  cells[index]?.button.focus();
}
