import { randomSeed } from '../core/rng';
import { DIFFICULTIES, PLAY_MODES, type Difficulty, type Mode } from '../core/types';
import { getLocale, LOCALES, setLocale, t, type Locale, type MessageKey } from '../i18n';
import { dailyChallenge, readLaunch, writeLaunch, type Launch } from '../state/launch';
import { formatTime, Game, type GameView } from '../state/game';
import {
  loadSave,
  loadSettings,
  loadStats,
  saveGame,
  saveSettings,
  saveStats,
  type ThemeChoice,
} from '../state/storage';
import { noteAbandon, noteLoss, noteStart, noteWin } from '../state/stats';
import { createBoard, focusCell, paintBoard } from './board';
import { generateAsync } from './generate-client';

const MODES: Mode[] = [...PLAY_MODES, 'surprise'];

function modeKey(mode: string): MessageKey {
  return `mode.${mode}` as MessageKey;
}

function diffKey(difficulty: string): MessageKey {
  return `diff.${difficulty}` as MessageKey;
}

export function mountApp(root: HTMLElement): void {
  root.classList.add('app');
  let settings = loadSettings();
  let stats = loadStats();
  const game = new Game();
  let busy = false;
  let token = 0;
  let sessionLive = false;
  let winOpen = false;
  let lossOpen = false;
  let toastTimer = 0;

  setLocale(settings.lang);
  applyTheme(settings.theme);

  const kicker = el('p', 'kicker');
  const title = el('h1');
  const subtitle = el('p', 'subtitle');
  const pauseBtn = button('icon-btn');
  pauseBtn.innerHTML = ICON_PAUSE;
  const timer = el('p', 'timer');
  timer.setAttribute('role', 'timer');
  const menuBtn = button('icon-btn');
  menuBtn.innerHTML = ICON_MENU;
  const brand = el('div', 'brand');
  const logo = document.createElement('span');
  logo.className = 'logo';
  logo.innerHTML =
    '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="2" y="2" width="20" height="20" rx="3" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M9 2v20M15 2v20M2 9h20M2 15h20" stroke="currentColor" stroke-width="1.2"/></svg>';
  const titles = el('div');
  titles.append(kicker, title, subtitle);
  brand.append(logo, titles);
  const topActions = el('div', 'top-actions');
  topActions.append(pauseBtn, timer, menuBtn);
  const top = el('header', 'top');
  top.append(brand, topActions);

  const boardWrap = el('div', 'board-wrap');
  const scroller = el('div', 'board-scroll');
  const { root: board, cells } = createBoard((index) => {
    if (!busy) game.select(index);
  });
  scroller.append(board);
  const pauseCover = el('div', 'cover');
  pauseCover.hidden = true;
  const pauseTitle = el('h2');
  const pauseBody = el('p');
  const resumeBtn = button('solid');
  pauseCover.append(pauseTitle, pauseBody, resumeBtn);
  const loadCover = el('div', 'cover');
  loadCover.hidden = true;
  const spinner = el('div', 'spinner');
  const loadText = el('p');
  loadCover.append(spinner, loadText);
  boardWrap.append(scroller, pauseCover, loadCover);

  const hintLine = el('p', 'hint-line');
  hintLine.setAttribute('aria-live', 'polite');
  const mistakes = el('span');
  const hints = el('span');
  const meta = el('div', 'meta');
  meta.append(mistakes, hints);

  const digitButtons: HTMLButtonElement[] = [];
  const digits = el('div', 'digits');
  for (let digit = 1; digit <= 9; digit++) {
    const key = button('digit');
    const face = el('span', 'face');
    face.textContent = String(digit);
    const mark = el('span', 'check');
    mark.hidden = true;
    mark.setAttribute('aria-hidden', 'true');
    mark.innerHTML =
      '<svg viewBox="0 0 24 24"><path d="M5 12.5 9.2 17 19 7" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>';
    key.append(face, mark);
    const value = digit;
    key.addEventListener('click', () => {
      if (busy) return;
      game.inputDigit(value);
    });
    digits.append(key);
    digitButtons.push(key);
  }
  const notesBtn = toolButton(ICON_NOTES);
  const eraseBtn = toolButton(ICON_ERASE);
  const undoBtn = toolButton(ICON_UNDO);
  const redoBtn = toolButton(ICON_REDO);
  const hintBtn = toolButton(ICON_HINT);
  const notesFlag = el('span', 'tool-flag');
  notesFlag.setAttribute('aria-hidden', 'true');
  notesBtn.append(notesFlag);
  notesBtn.addEventListener('click', () => !busy && game.toggleNotes());
  eraseBtn.addEventListener('click', () => !busy && game.erase());
  undoBtn.addEventListener('click', () => !busy && game.undo());
  redoBtn.addEventListener('click', () => !busy && game.redo());
  hintBtn.addEventListener('click', () => !busy && game.requestHint());
  const tools = el('div', 'tools');
  tools.append(undoBtn, redoBtn, eraseBtn, notesBtn, hintBtn);
  const sideHead = el('div', 'side-head');
  const sideStats = el('div', 'side-stats');
  const sideClock = el('div', 'side-clock');
  sideHead.append(sideStats, sideClock);
  const newPlayBtn = button('solid new-play');
  newPlayBtn.addEventListener('click', () => {
    if (!busy) openNewGame();
  });
  const keypad = el('div', 'keypad');
  keypad.append(sideHead, tools, digits, newPlayBtn);

  const toast = el('p', 'toast');
  toast.setAttribute('role', 'status');

  root.replaceChildren(top, boardWrap, hintLine, meta, keypad, toast);

  const menuDialog = dialog();
  menuDialog.classList.add('sheet');
  const menuHead = el('div', 'menu-head');
  const menuTitle = el('h2');
  menuTitle.id = 'menu-title';
  menuDialog.setAttribute('aria-labelledby', 'menu-title');
  const menuClose = button('icon-x');
  menuClose.innerHTML = ICON_CLOSE;
  menuHead.append(menuTitle, menuClose);
  const menuList = el('div', 'menu-list');
  const newBtn = menuItem(ICON_PLUS);
  const mapBtn = menuItem(ICON_MAP);
  const dailyBtn = menuItem(ICON_CAL);
  const shareBtn = menuItem(ICON_SHARE);
  const statsBtn = menuItem(ICON_STATS);
  const helpBtn = menuItem(ICON_HELP);
  const settingsBtn = menuItem(ICON_GEAR);
  menuList.append(
    newBtn.button,
    mapBtn.button,
    dailyBtn.button,
    shareBtn.button,
    statsBtn.button,
    helpBtn.button,
    settingsBtn.button,
  );
  menuDialog.querySelector('.dialog-body')!.append(menuHead, menuList);

  const newDialog = dialog();
  const newTitle = el('h2');
  newTitle.id = 'new-title';
  newDialog.setAttribute('aria-labelledby', 'new-title');
  const newForm = document.createElement('form');
  newForm.className = 'stack';
  const modeField = el('label', 'field');
  const modeLabel = el('span');
  const modeSelect = document.createElement('select');
  modeSelect.name = 'mode';
  for (const mode of MODES) {
    const option = document.createElement('option');
    option.value = mode;
    modeSelect.append(option);
  }
  modeField.append(modeLabel, modeSelect);
  modeSelect.addEventListener('change', paintDiff);
  const diffLabel = el('span');
  const diffField = el('div', 'field');
  const segment = el('div', 'segment');
  segment.setAttribute('role', 'radiogroup');
  const diffButtons: HTMLButtonElement[] = [];
  let chosenDiff: Difficulty = 'medium';
  for (const difficulty of DIFFICULTIES) {
    const key = button('');
    key.type = 'button';
    key.setAttribute('role', 'radio');
    key.dataset.diff = difficulty;
    key.addEventListener('click', () => {
      chosenDiff = difficulty;
      paintDiff();
    });
    segment.append(key);
    diffButtons.push(key);
  }
  diffField.append(diffLabel, segment);
  const startBtn = button('solid');
  startBtn.type = 'submit';
  newForm.append(modeField, diffField, startBtn);
  newDialog.querySelector('.dialog-body')!.append(newTitle, newForm);

  const settingsDialog = dialog();
  const settingsTitle = el('h2');
  settingsTitle.id = 'settings-title';
  settingsDialog.setAttribute('aria-labelledby', 'settings-title');
  const themeField = el('label', 'field');
  const themeLabel = el('span');
  const themeSelect = document.createElement('select');
  for (const theme of ['system', 'light', 'dark'] as ThemeChoice[]) {
    const option = document.createElement('option');
    option.value = theme;
    themeSelect.append(option);
  }
  themeField.append(themeLabel, themeSelect);
  const langField = el('label', 'field');
  const langLabel = el('span');
  const langSelect = document.createElement('select');
  for (const locale of LOCALES) {
    const option = document.createElement('option');
    option.value = locale;
    langSelect.append(option);
  }
  langField.append(langLabel, langSelect);
  const conflictCheck = check();
  const clearCheck = check();
  const limitCheck = check();
  const colorCheck = check();
  const settingsClose = button('solid');
  settingsDialog
    .querySelector('.dialog-body')!
    .append(settingsTitle, themeField, langField, conflictCheck.label, clearCheck.label, limitCheck.label, colorCheck.label, settingsClose);

  const statsDialog = dialog();
  const statsTitle = el('h2');
  statsTitle.id = 'stats-title';
  statsDialog.setAttribute('aria-labelledby', 'stats-title');
  const statsWrap = el('div', 'stats-wrap');
  const statsTable = document.createElement('table');
  statsWrap.append(statsTable);
  const statsClose = button('solid');
  statsDialog.querySelector('.dialog-body')!.append(statsTitle, statsWrap, statsClose);

  const helpDialog = dialog();
  const helpTitle = el('h2');
  helpTitle.id = 'help-title';
  helpDialog.setAttribute('aria-labelledby', 'help-title');
  const helpBody = el('p', 'help');
  const helpClose = button('solid');
  helpDialog.querySelector('.dialog-body')!.append(helpTitle, helpBody, helpClose);

  const winDialog = dialog();
  const winTitle = el('h2');
  winTitle.id = 'win-title';
  winDialog.setAttribute('aria-labelledby', 'win-title');
  const winTime = el('p');
  const winHints = el('p');
  const winMistakes = el('p');
  const winAgain = button('solid');
  const winDaily = button('ghost');
  const winClose = button('ghost');
  const winActions = el('div', 'actions');
  winActions.append(winAgain, winDaily, winClose);
  winDialog.querySelector('.dialog-body')!.append(winTitle, winTime, winHints, winMistakes, winActions);

  const loseDialog = dialog();
  const loseTitle = el('h2');
  loseTitle.id = 'lose-title';
  loseDialog.setAttribute('aria-labelledby', 'lose-title');
  const loseBody = el('p');
  const loseUndo = button('solid');
  const loseNew = button('ghost');
  const loseActions = el('div', 'actions');
  loseActions.append(loseUndo, loseNew);
  loseDialog.querySelector('.dialog-body')!.append(loseTitle, loseBody, loseActions);

  const confirmDialog = dialog();
  const confirmTitle = el('h2');
  confirmTitle.id = 'confirm-title';
  confirmDialog.setAttribute('aria-labelledby', 'confirm-title');
  const confirmBody = el('p');
  const confirmYes = button('solid');
  const confirmNo = button('ghost');
  const confirmActions = el('div', 'actions');
  confirmActions.append(confirmYes, confirmNo);
  confirmDialog.querySelector('.dialog-body')!.append(confirmTitle, confirmBody, confirmActions);
  let confirmAction: (() => void) | null = null;

  document.body.append(menuDialog, newDialog, settingsDialog, statsDialog, helpDialog, winDialog, loseDialog, confirmDialog);

  function paintDiff(): void {
    diffField.hidden = modeSelect.value === 'surprise';
    for (const key of diffButtons) {
      const on = key.dataset.diff === chosenDiff;
      key.setAttribute('aria-checked', on ? 'true' : 'false');
      key.textContent = t(diffKey(key.dataset.diff ?? 'easy'));
    }
    segment.setAttribute('aria-label', t('new.diff'));
  }

  function paintChrome(): void {
    kicker.textContent = t('app.kicker');
    title.textContent = t('app.title');
    document.title = t('app.title');
    menuBtn.setAttribute('aria-label', t('action.menu'));
    menuBtn.setAttribute('aria-haspopup', 'dialog');
    menuTitle.textContent = t('menu.title');
    newBtn.label.textContent = t('action.new');
    mapBtn.label.textContent = t('action.newMap');
    dailyBtn.label.textContent = t('action.daily');
    shareBtn.label.textContent = t('action.share');
    statsBtn.label.textContent = t('action.stats');
    helpBtn.label.textContent = t('action.help');
    settingsBtn.label.textContent = t('action.settings');
    menuClose.setAttribute('aria-label', t('action.close'));
    newTitle.textContent = t('new.title');
    modeLabel.textContent = t('new.mode');
    diffLabel.textContent = t('new.diff');
    startBtn.textContent = t('action.start');
    for (const option of modeSelect.options) option.textContent = t(modeKey(option.value));
    paintDiff();
    settingsTitle.textContent = t('settings.title');
    themeLabel.textContent = t('settings.theme');
    for (const option of themeSelect.options) option.textContent = t(`theme.${option.value}` as MessageKey);
    langLabel.textContent = t('settings.lang');
    for (const option of langSelect.options) option.textContent = t(modeLang(option.value));
    conflictCheck.span.textContent = t('settings.conflicts');
    clearCheck.span.textContent = t('settings.clearNotes');
    limitCheck.span.textContent = t('settings.limit');
    colorCheck.span.textContent = t('settings.colors');
    settingsClose.textContent = t('action.close');
    statsTitle.textContent = t('stats.title');
    statsClose.textContent = t('action.close');
    helpTitle.textContent = t('help.title');
    helpBody.textContent = t('help.body');
    helpClose.textContent = t('action.close');
    winTitle.textContent = t('win.title');
    winAgain.textContent = t('win.again');
    winDaily.textContent = t('action.daily');
    winClose.textContent = t('action.close');
    loseTitle.textContent = t('lose.title');
    loseBody.textContent = t('lose.body');
    loseUndo.textContent = t('action.undo');
    loseNew.textContent = t('action.new');
    confirmTitle.textContent = t('confirm.title');
    confirmBody.textContent = t('confirm.body');
    confirmYes.textContent = t('confirm.yes');
    confirmNo.textContent = t('confirm.no');
    pauseBtn.setAttribute('aria-label', t('action.pause'));
    pauseTitle.textContent = t('paused.title');
    pauseBody.textContent = t('paused.body');
    resumeBtn.textContent = t('action.resume');
    loadText.textContent = t('loading');
    paintTool(notesBtn, t('action.notes'));
    paintTool(eraseBtn, t('action.erase'));
    paintTool(undoBtn, t('action.undo'));
    paintTool(redoBtn, t('action.redo'));
    paintTool(hintBtn, t('action.hint'));
    newPlayBtn.textContent = t('action.new');
    digits.setAttribute('aria-label', t('board.label'));
    for (let digit = 1; digit <= 9; digit++) {
      digitButtons[digit - 1]!.setAttribute('aria-label', t('digit', { n: digit }));
    }
  }

  function render(view: GameView): void {
    const modeName =
      view.mode === 'surprise'
        ? `${t('mode.surprise')} · ${t(modeKey(view.playMode))}`
        : t(modeKey(view.playMode));
    const daily = view.daily ? ` · ${t('daily.tag')}` : '';
    subtitle.textContent = `${modeName} · ${t(diffKey(view.achieved))}${daily}`;
    const clock = formatTime(game.elapsed());
    timer.textContent = clock;
    timer.setAttribute('aria-label', t('timer', { time: clock }));
    const paused = view.status === 'paused';
    pauseBtn.innerHTML = paused ? ICON_PLAY : ICON_PAUSE;
    pauseBtn.setAttribute('aria-label', t(paused ? 'action.resume' : 'action.pause'));
    pauseBtn.setAttribute('aria-pressed', paused ? 'true' : 'false');
    pauseBtn.disabled = view.status === 'won' || view.status === 'lost' || busy;
    pauseCover.hidden = !paused;
    board.setAttribute('aria-hidden', paused || busy ? 'true' : 'false');
    if (paused || busy) scroller.setAttribute('inert', '');
    else scroller.removeAttribute('inert');
    const locked = busy || view.status !== 'playing';
    notesBtn.disabled = locked;
    eraseBtn.disabled = locked;
    hintBtn.disabled = locked;
    mistakes.textContent = t(view.mistakeLimit ? 'mistakes.limit' : 'mistakes.count', { n: view.mistakes });
    hints.textContent = t('hints.count', { n: view.hintsUsed });
    hintLine.textContent = hintMessage(view);
    notesBtn.setAttribute('aria-pressed', view.notesMode ? 'true' : 'false');
    notesFlag.textContent = view.notesMode ? 'ON' : 'OFF';
    undoBtn.disabled = !view.canUndo || busy;
    redoBtn.disabled = !view.canRedo || busy;
    const noteMask = view.notesMode ? (view.notes[view.selected] ?? 0) : 0;
    for (let digit = 1; digit <= 9; digit++) {
      const key = digitButtons[digit - 1]!;
      const done = (view.doneMask & (1 << digit)) !== 0;
      key.classList.toggle('complete', done);
      key.classList.toggle('on', view.notesMode && (noteMask & (1 << digit)) !== 0);
      const mark = key.querySelector('.check');
      if (mark instanceof HTMLElement) mark.hidden = !done;
      key.setAttribute('aria-label', t(done ? 'digit.done' : 'digit', { n: digit }));
      key.disabled = busy;
    }
    paintBoard(board, cells, view, settings.regionColors);
    if (view.status === 'playing' || view.status === 'paused') sessionLive = true;
    if (view.status !== 'won') winOpen = false;
    if (view.status !== 'lost') lossOpen = false;
    if (sessionLive && view.status === 'won' && !winOpen) {
      winTime.textContent = t('win.time', { time: clock });
      winHints.textContent = t('win.hints', { n: view.hintsUsed });
      winMistakes.textContent = t('win.mistakes', { n: view.mistakes });
      winOpen = true;
      winDialog.showModal();
    }
    if (sessionLive && view.status === 'lost' && !lossOpen) {
      lossOpen = true;
      loseDialog.showModal();
    }
  }

  function syncFlags(): void {
    game.setFlags({
      showConflicts: settings.showConflicts,
      clearNotes: settings.clearNotes,
      mistakeLimit: settings.mistakeLimit,
    });
    saveSettings(settings);
  }

  function showToast(text: string): void {
    toast.textContent = text;
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => {
      toast.textContent = '';
    }, 2200);
  }

  function ask(action: () => void, view: GameView): void {
    const dirty = view.counted && view.status !== 'won' && view.status !== 'lost' && !game.isPristine();
    if (!dirty) {
      action();
      return;
    }
    confirmAction = action;
    confirmDialog.showModal();
  }

  function begin(next: Launch): void {
    const view = game.view();
    if (view.counted && view.status !== 'won' && view.status !== 'lost') {
      noteAbandon(stats, view.playMode, view.achieved);
      saveStats(stats);
    }
    const my = ++token;
    busy = true;
    loadCover.hidden = false;
    boardWrap.setAttribute('aria-busy', 'true');
    scroller.setAttribute('inert', '');
    void generateAsync({ mode: next.mode, difficulty: next.difficulty, seed: next.seed }).then((puzzle) => {
      if (my !== token) return;
      sessionLive = false;
      winOpen = false;
      lossOpen = false;
      busy = false;
      game.load(puzzle, next.daily);
      writeLaunch({
        mode: puzzle.mode,
        difficulty: puzzle.difficulty,
        seed: puzzle.seed,
        daily: next.daily,
      });
      loadCover.hidden = true;
      boardWrap.setAttribute('aria-busy', 'false');
    });
  }

  function requestLaunch(next: Launch): void {
    ask(() => begin(next), game.view());
  }

  game.onStart = () => {
    const view = game.view();
    noteStart(stats, view.playMode, view.achieved);
    saveStats(stats);
  };

  game.subscribe(() => {
    const view = game.view();
    if (!view.seed) return;
    if (view.status === 'won' && !view.winRecorded) {
      noteWin(stats, view.playMode, view.achieved, game.elapsed());
      game.markWinRecorded();
      saveStats(stats);
    }
    if (view.status === 'lost' && !view.lossRecorded) {
      noteLoss(stats, view.playMode, view.achieved);
      game.markLossRecorded();
      saveStats(stats);
    }
    render(view);
    saveGame(game.exportSave());
  });

  pauseBtn.addEventListener('click', () => {
    if (busy) return;
    if (game.view().status === 'paused') game.resume();
    else game.pause();
  });
  resumeBtn.addEventListener('click', () => game.resume());
  menuBtn.addEventListener('click', () => {
    if (!busy && game.view().status === 'playing') game.pause();
    menuDialog.showModal();
  });
  menuClose.addEventListener('click', () => menuDialog.close());
  menuDialog.addEventListener('click', (event) => {
    const box = menuDialog.querySelector('.dialog-body');
    if (box && !box.contains(event.target as Node)) menuDialog.close();
  });
  function openNewGame(): void {
    const view = game.view();
    modeSelect.value = view.mode;
    chosenDiff = view.difficulty;
    paintDiff();
    newDialog.showModal();
  }
  const desktopLayout = window.matchMedia('(min-width: 1025px)');
  function placePlayChrome(): void {
    if (desktopLayout.matches) {
      sideStats.append(mistakes, hints);
      sideClock.append(timer, pauseBtn);
    } else {
      topActions.prepend(pauseBtn, timer);
      meta.append(mistakes, hints);
    }
  }
  desktopLayout.addEventListener('change', placePlayChrome);
  placePlayChrome();
  newBtn.button.addEventListener('click', () => {
    menuDialog.close();
    openNewGame();
  });
  mapBtn.button.addEventListener('click', () => {
    menuDialog.close();
    const view = game.view();
    requestLaunch({
      mode: view.playMode || 'classic',
      difficulty: view.difficulty || 'medium',
      seed: randomSeed(),
      daily: false,
    });
  });
  dailyBtn.button.addEventListener('click', () => {
    menuDialog.close();
    requestLaunch(dailyChallenge());
  });
  shareBtn.button.addEventListener('click', () => {
    menuDialog.close();
    void share();
  });
  statsBtn.button.addEventListener('click', () => {
    menuDialog.close();
    fillStats();
    statsDialog.showModal();
  });
  helpBtn.button.addEventListener('click', () => {
    menuDialog.close();
    helpDialog.showModal();
  });
  settingsBtn.button.addEventListener('click', () => {
    menuDialog.close();
    themeSelect.value = settings.theme;
    langSelect.value = settings.lang;
    conflictCheck.input.checked = settings.showConflicts;
    clearCheck.input.checked = settings.clearNotes;
    limitCheck.input.checked = settings.mistakeLimit;
    colorCheck.input.checked = settings.regionColors;
    settingsDialog.showModal();
  });
  newForm.addEventListener('submit', (event) => {
    event.preventDefault();
    const mode = modeSelect.value as Mode;
    newDialog.close();
    requestLaunch({ mode, difficulty: chosenDiff, seed: randomSeed(), daily: false });
  });
  themeSelect.addEventListener('change', () => {
    settings = { ...settings, theme: themeSelect.value as ThemeChoice };
    applyTheme(settings.theme);
    saveSettings(settings);
  });
  langSelect.addEventListener('change', () => {
    const lang = langSelect.value as Locale;
    settings = { ...settings, lang };
    setLocale(lang);
    saveSettings(settings);
    paintChrome();
    const view = game.view();
    if (view.seed) render(view);
    if (statsDialog.open) fillStats();
  });
  conflictCheck.input.addEventListener('change', () => {
    settings = { ...settings, showConflicts: conflictCheck.input.checked };
    syncFlags();
  });
  clearCheck.input.addEventListener('change', () => {
    settings = { ...settings, clearNotes: clearCheck.input.checked };
    syncFlags();
  });
  limitCheck.input.addEventListener('change', () => {
    settings = { ...settings, mistakeLimit: limitCheck.input.checked };
    syncFlags();
  });
  colorCheck.input.addEventListener('change', () => {
    settings = { ...settings, regionColors: colorCheck.input.checked };
    saveSettings(settings);
    const view = game.view();
    if (view.seed) render(view);
  });
  settingsClose.addEventListener('click', () => settingsDialog.close());
  statsClose.addEventListener('click', () => statsDialog.close());
  helpClose.addEventListener('click', () => helpDialog.close());
  winClose.addEventListener('click', () => winDialog.close());
  winAgain.addEventListener('click', () => {
    winDialog.close();
    const view = game.view();
    begin({
      mode: view.playMode,
      difficulty: view.difficulty,
      seed: randomSeed(),
      daily: false,
    });
  });
  winDaily.addEventListener('click', () => {
    winDialog.close();
    begin(dailyChallenge());
  });
  loseUndo.addEventListener('click', () => {
    loseDialog.close();
    game.undo();
  });
  loseNew.addEventListener('click', () => {
    loseDialog.close();
    openNewGame();
  });
  confirmYes.addEventListener('click', () => {
    const action = confirmAction;
    confirmAction = null;
    confirmDialog.close();
    action?.();
  });
  confirmNo.addEventListener('click', () => {
    confirmAction = null;
    confirmDialog.close();
  });

  window.addEventListener('keydown', (event) => {
    if (busy) return;
    const target = event.target;
    if (target instanceof HTMLElement) {
      const tag = target.tagName;
      if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
    }
    if (document.querySelector('dialog[open]')) return;
    const key = event.key;
    if (key === 'ArrowUp' || key === 'ArrowDown' || key === 'ArrowLeft' || key === 'ArrowRight') {
      event.preventDefault();
      if (key === 'ArrowUp') game.move(-1, 0);
      if (key === 'ArrowDown') game.move(1, 0);
      if (key === 'ArrowLeft') game.move(0, -1);
      if (key === 'ArrowRight') game.move(0, 1);
      focusCell(cells, game.view().selected);
      return;
    }
    if (/^[1-9]$/.test(key)) {
      event.preventDefault();
      game.inputDigit(Number(key));
      return;
    }
    if (key === 'Backspace' || key === 'Delete') {
      event.preventDefault();
      game.erase();
      return;
    }
    if (key === 'n' || key === 'N') {
      event.preventDefault();
      game.toggleNotes();
      return;
    }
    if (key === 'h' || key === 'H') {
      event.preventDefault();
      game.requestHint();
      return;
    }
    if ((event.ctrlKey || event.metaKey) && key.toLowerCase() === 'z') {
      event.preventDefault();
      if (event.shiftKey) game.redo();
      else game.undo();
      return;
    }
    if ((event.ctrlKey || event.metaKey) && key.toLowerCase() === 'y') {
      event.preventDefault();
      game.redo();
    }
  });

  window.setInterval(() => {
    if (!game.view().seed || game.view().status !== 'playing') return;
    const clock = formatTime(game.elapsed());
    timer.textContent = clock;
    timer.setAttribute('aria-label', t('timer', { time: clock }));
  }, 250);

  document.addEventListener('visibilitychange', () => {
    const view = game.view();
    if (document.hidden && view.status === 'playing') game.pause();
  });

  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
    if (settings.theme === 'system') applyTheme('system');
  });

  function fillStats(): void {
    statsTable.replaceChildren();
    const head = document.createElement('tr');
    for (const key of ['new.mode', 'new.diff', 'stats.played', 'stats.won', 'stats.best', 'stats.streak'] as const) {
      const th = document.createElement('th');
      th.textContent = t(key);
      th.scope = 'col';
      head.append(th);
    }
    const thead = document.createElement('thead');
    thead.append(head);
    const body = document.createElement('tbody');
    for (const mode of PLAY_MODES) {
      for (const difficulty of DIFFICULTIES) {
        const row = stats[mode][difficulty];
        const tr = document.createElement('tr');
        const values = [
          t(modeKey(mode)),
          t(diffKey(difficulty)),
          String(row.played),
          String(row.won),
          row.bestMs === null ? t('stats.none') : formatTime(row.bestMs),
          String(row.streak),
        ];
        for (const text of values) {
          const td = document.createElement('td');
          td.textContent = text;
          tr.append(td);
        }
        body.append(tr);
      }
    }
    statsTable.append(thead, body);
  }

  async function share(): Promise<void> {
    const url = location.href;
    try {
      await navigator.clipboard.writeText(url);
      showToast(t('copied'));
    } catch {
      window.prompt(t('action.share'), url);
    }
  }

  paintChrome();
  themeSelect.value = settings.theme;
  langSelect.value = getLocale();
  game.setFlags({
    showConflicts: settings.showConflicts,
    clearNotes: settings.clearNotes,
    mistakeLimit: settings.mistakeLimit,
  });

  const url = readLaunch(location.search);
  const save = loadSave();
  if (url && save && save.seed === url.seed && save.mode === url.mode && save.difficulty === url.difficulty) {
    game.restore(save);
    writeLaunch(url);
  } else if (url) {
    begin(url);
  } else if (save) {
    game.restore(save);
    writeLaunch({ mode: save.mode, difficulty: save.difficulty, seed: save.seed, daily: save.daily });
  } else {
    begin({ mode: 'classic', difficulty: 'medium', seed: randomSeed(), daily: false });
  }
}

function hintMessage(view: GameView): string {
  if (view.message === 'none') return t('hint.none');
  if (view.message === 'contradiction') return t('hint.contradiction');
  if (view.hint?.level === 2) {
    const group = t(`group.${view.hint.groupKind}` as MessageKey, { id: view.hint.groupId });
    return t(`hint.${view.hint.technique}` as MessageKey, { digit: view.hint.digit, group });
  }
  return '';
}

function applyTheme(theme: ThemeChoice): void {
  document.documentElement.dataset.theme = theme;
  const dark =
    theme === 'dark' ||
    (theme === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#10151f' : '#f4f7fb');
}

function modeLang(locale: string): MessageKey {
  return `lang.${locale}` as MessageKey;
}

function glyph(markup: string): string {
  return `<svg viewBox="0 0 24 24" aria-hidden="true">${markup}</svg>`;
}

const ICON_PAUSE = glyph('<path d="M8 5v14M16 5v14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>');
const ICON_PLAY = glyph('<path d="M8 5.5v13l11-6.5L8 5.5z" fill="currentColor"/>');
const ICON_MENU = glyph('<path d="M5 7h14M5 12h14M5 17h14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>');
const ICON_CLOSE = glyph('<path d="M7 7l10 10M17 7 7 17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>');
const ICON_PLUS = glyph('<path d="M12 6v12M6 12h12" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>');
const ICON_MAP = glyph('<path d="M8 4 4 6v14l4-2 8 2 4-2V4l-4 2-8-2zM8 4v14M16 6v14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"/>');
const ICON_CAL = glyph('<path d="M7 4v3M17 4v3M5 9h14M6 6h12a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>');
const ICON_SHARE = glyph('<path d="M8 12.5 16 8M8 12.5 16 17M7 13.5a2.2 2.2 0 1 1 0-4.4 2.2 2.2 0 0 1 0 4.4zM17 9.2a2.2 2.2 0 1 1 0-4.4 2.2 2.2 0 0 1 0 4.4zM17 19.2a2.2 2.2 0 1 1 0-4.4 2.2 2.2 0 0 1 0 4.4z" fill="none" stroke="currentColor" stroke-width="1.8"/>');
const ICON_STATS = glyph('<path d="M5 19V10M12 19V5M19 19v-7" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>');
const ICON_HELP = glyph('<circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.2 2.4c-.7.3-1.2.8-1.2 1.6V14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/><path d="M12 17h.01" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/>');
const ICON_GEAR = glyph('<circle cx="12" cy="12" r="3" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M12 3.5v2.2M12 18.3v2.2M3.5 12h2.2M18.3 12h2.2M5.8 5.8l1.6 1.6M16.6 16.6l1.6 1.6M18.2 5.8l-1.6 1.6M7.4 16.6l-1.6 1.6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>');

const ICON_UNDO = glyph('<path d="M9 8H5V4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/><path d="M5.2 8.2A7 7 0 1 1 6 16.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>');
const ICON_REDO = glyph('<path d="M15 8h4V4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/><path d="M18.8 8.2A7 7 0 1 0 18 16.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>');
const ICON_ERASE = glyph('<path d="M4.8 14.2 13 6a2 2 0 0 1 2.8 0l2.2 2.2a2 2 0 0 1 0 2.8L12 17H7.5L4.8 14.2z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M8 17h12" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>');
const ICON_NOTES = glyph('<path d="M5 19h4L19 9l-4-4L5 15v4z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M13.5 6.5 17.5 10.5" fill="none" stroke="currentColor" stroke-width="1.8"/>');
const ICON_HINT = glyph('<path d="M9 18h6M10 21h4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/><path d="M12 3a6 6 0 0 1 3.6 10.8c-.7.5-1.1 1.2-1.1 2.2h-5c0-1-.4-1.7-1.1-2.2A6 6 0 0 1 12 3z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>');

function toolButton(icon: string): HTMLButtonElement {
  const node = button('tool');
  node.innerHTML = icon;
  const label = el('span', 'tool-label');
  node.append(label);
  return node;
}

function paintTool(node: HTMLButtonElement, label: string): void {
  node.setAttribute('aria-label', label);
  const text = node.querySelector('.tool-label');
  if (text) text.textContent = label;
}

function menuItem(icon: string): { button: HTMLButtonElement; label: HTMLSpanElement } {
  const node = button('menu-item');
  const mark = el('span', 'menu-glyph');
  mark.innerHTML = icon;
  const label = el('span', 'menu-label');
  const chevron = el('span', 'menu-chev');
  chevron.setAttribute('aria-hidden', 'true');
  node.append(mark, label, chevron);
  return { button: node, label };
}

function el(tag: string, className?: string): HTMLElement {
  const node = document.createElement(tag);
  if (className) node.className = className;
  return node;
}

function button(className: string): HTMLButtonElement {
  const node = document.createElement('button');
  node.type = 'button';
  if (className) node.className = className;
  return node;
}

function dialog(): HTMLDialogElement {
  const node = document.createElement('dialog');
  const body = document.createElement('div');
  body.className = 'dialog-body';
  node.append(body);
  return node;
}

function check(): { label: HTMLLabelElement; input: HTMLInputElement; span: HTMLSpanElement } {
  const label = document.createElement('label');
  label.className = 'check';
  const input = document.createElement('input');
  input.type = 'checkbox';
  const span = document.createElement('span');
  label.append(input, span);
  return { label, input, span };
}
