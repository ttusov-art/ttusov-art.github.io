// The three tabs (Listen, Practise, Editor) and the two full screens (Songs, Settings).
// A tab only decides which controls are shown: each control has data-tab="listen practise" (or none = every tab),
// and one CSS rule in index.html hides the rest. Switching never touches the song, the loop or the speed
// (docs/PLAN-tabs.md, rules 1 to 4). What a tab does: leaving Editor closes an open editor, and opening Practise with
// the microphone off asks to turn it on (3.2.41, Tõnis's wish: Practise without it is not useful).
import { S, $, app } from '../state.js';
import { readText, save } from '../prefs.js';
import { leaveEditor } from './edits.js';
import { closeJumpMenu } from './jump-menu.js';
import { closePracMenu } from './practise-menu.js';
import { spdOpen } from './speed.js';
import { closeTake } from './takes.js';
import { setPlayLbl } from './player.js';
import { dlg } from './messages.js';

export const MODES = ['listen', 'practise', 'editor'];
const KEY = 'pc-mode';
const SCREENS = ['songs', 'settings'];

// a switch that waits for "Your edits are not sent yet" must not start a second one
let switching = false;

function paint(mode, remember = true) {
  S.mode = mode;
  document.body.dataset.mode = mode;
  for (const b of document.querySelectorAll('#tabBar [data-go]')) {
    if (b.dataset.go === mode) b.setAttribute('aria-current', 'page');
    else b.removeAttribute('aria-current');
  }
  closeJumpMenu(); // an open bookmark menu closes (its Practise entries depend on the tab)
  closePracMenu(); // Warm-up and Check-up belong to Practise
  if (mode !== 'practise') closeTake(); // an open take belongs to Practise's recordings
  setPlayLbl(); // Play records only in Practise
  spdOpen(false); // an open speed slider closes (the speed itself stays)
  app.setEdFold(mode === 'editor'); // shows or hides the editor's rows
  if (remember) save(KEY, mode, 'the tab you were in');
}

// change tab; false when the Editor would not close (a review is open, or you chose Keep working): then the tab stays
export async function setMode(mode) {
  if (!MODES.includes(mode) || switching) return false;
  if (mode === S.mode) return true;
  switching = true;
  try {
    if (S.mode === 'editor' && !(await leaveEditor('leaving the Editor tab'))) return false;
    if (mode === 'practise' && !(await micForPractise())) return false;
    paint(mode);
    return true;
  } finally {
    switching = false;
  }
}

// Practise is for recording and analysing your singing (3.2.41): with the microphone off, ask to turn it on first.
// Stay (also Esc or Back) keeps the tab you were in. Turn on works like the mic button: it remembers the choice and starts listening.
const TAB_NAME = { listen: 'Listen', editor: 'Editor' };
async function micForPractise() {
  const mic = $('#micOn');
  if (mic.checked) return true;
  const { value } = await dlg({
    title: 'Turn on the microphone?',
    html: '<p>Practise records your singing and shows how close you were. That needs the microphone. Without it, Listen is the better tab.</p>',
    buttons: [
      { label: 'Turn on microphone', value: 'on', primary: true },
      { label: 'Stay in ' + (TAB_NAME[S.mode] || 'Listen'), value: null },
    ],
  });
  if (value !== 'on') return false;
  mic.checked = true;
  mic.dispatchEvent(new Event('change')); // saves the choice and starts the microphone; if the phone says no, it turns off again and says why
  return true;
}

// the app itself needs the editor's buttons (a review, the set-up guide, a "sounds off" mark): nothing is open that must close first.
// Called through setEdFold(true), which also closes Songs or Settings
export function enterEditor() {
  if (S.mode !== 'editor') paint('editor');
}
// the same, also from Songs or Settings: the screen closes so the editor can be seen
export function showEditor() {
  closeScreen();
  enterEditor();
}

// the button that leads to a control that is out of sight: its tab, or Songs / Settings
export function wayTo(el) {
  const box = el.closest('.screen');
  if (box) return box.hidden ? $('#' + box.dataset.opener) : null;
  const tabbed = el.closest('[data-tab]');
  if (!tabbed || tabbed.dataset.tab.split(' ').includes(S.mode)) return null;
  return document.querySelector('#tabBar [data-go="' + tabbed.dataset.tab.split(' ')[0] + '"]');
}

// ----- Songs and Settings -----
const box = (name) => $('#' + name + 'Screen');

function openName() {
  return SCREENS.find((n) => !box(n).hidden) || null;
}

// the page behind a screen cannot be reached with Tab or a screen reader
function freezeBehind(on) {
  $('.wrap').inert = on;
  $('#dock').inert = on;
}

function hide(name) {
  box(name).hidden = true;
  freezeBehind(false);
  $('#' + name + 'Btn').setAttribute('aria-expanded', 'false');
}

export function openScreen(name) {
  const open = openName();
  if (open === name) return;
  if (open) hide(open);
  box(name).hidden = false;
  freezeBehind(true);
  $('#' + name + 'Btn').setAttribute('aria-expanded', 'true');
  box(name).scrollTop = 0;
  $('#' + name + 'Title').focus({ preventScroll: true });
}

// true when a screen was open (Back and Esc then have done their job)
export function closeScreen() {
  const open = openName();
  if (!open) return false;
  hide(open);
  $('#' + open + 'Btn').focus({ preventScroll: true });
  return true;
}

// something above the page that has its own Esc and keys
const ABOVE = '.key-view:not([hidden]), .sheet-view:not([hidden]), .pno:not([hidden]), .busy-view:not([hidden])';
const MENUS = ['guideMenu', 'secMenu', 'spdPop', 'sndPop'];

// a field that opens the phone's keyboard; a checkbox (the mic button), a slider or a file button does not (3.2.1)
const NO_KEYBOARD = ['checkbox', 'radio', 'range', 'file', 'button', 'submit', 'reset', 'color', 'image', 'hidden'];

function typingIn(el) {
  if (!el) return false;
  if (el.tagName === 'INPUT') return !NO_KEYBOARD.includes(el.type);
  return el.tagName === 'TEXTAREA' || el.isContentEditable;
}

// keys 1 to 3 are left alone while a pick list has the focus too (arrow keys and letters choose in it)
function keysBusy(el) {
  return typingIn(el) || (!!el && el.tagName === 'SELECT');
}

export function initModes() {
  const saved = readText(KEY);
  // the app never opens in Practise with the microphone off: no question before you have done anything (3.2.41)
  const micOff = readText('pc-mic-on') === '0';
  paint(MODES.includes(saved) && !(saved === 'practise' && micOff) ? saved : 'listen', false);
  for (const b of document.querySelectorAll('#tabBar [data-go]')) b.addEventListener('click', () => setMode(b.dataset.go));
  for (const name of SCREENS) {
    $('#' + name + 'Btn').addEventListener('click', () => (openName() === name ? closeScreen() : openScreen(name)));
    $('#' + name + 'Close').addEventListener('click', closeScreen);
  }
  document.addEventListener(
    'keydown',
    (e) => {
      const dialog = !$('#dlgView').hidden || !!document.querySelector(ABOVE);
      if (e.key === 'Escape') {
        // a dialog, the piano, the sheet and the open menus close first (they have their own Esc)
        if (e.cancelBubble || dialog || MENUS.some((id) => !$('#' + id).hidden)) return;
        if (closeScreen()) e.preventDefault();
        return;
      }
      const i = ['1', '2', '3'].indexOf(e.key);
      const plain = !(e.ctrlKey || e.metaKey || e.altKey || e.shiftKey);
      if (i < 0 || !plain || keysBusy(document.activeElement) || dialog || openName()) return;
      e.preventDefault();
      setMode(MODES[i]);
    },
    true,
  );
  // the page keeps room for the dock (play row and tabs), whatever its height: two rows of buttons, the safe area, a bigger text size
  const dock = $('#dock');
  const room = () => document.documentElement.style.setProperty('--dock-h', (dock.hidden || !dock.offsetHeight ? 0 : dock.offsetHeight) + 'px');
  new ResizeObserver(room).observe(dock);
  room();
  // on a touch screen the dock steps aside while the keyboard is open (mobile.md section 1)
  const typing = () => {
    document.body.classList.toggle('typing', matchMedia('(pointer:coarse)').matches && typingIn(document.activeElement));
    room();
  };
  document.addEventListener('focusin', typing);
  document.addEventListener('focusout', () => setTimeout(typing, 0));
}
