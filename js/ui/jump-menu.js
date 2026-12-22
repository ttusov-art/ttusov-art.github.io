// The menu behind the bookmark ribbon: report a wrong spot, bookmark, practise, this song's bookmarks (open one, or play several in a row), and the sections to jump to.
import { S, $ } from '../state.js';
import { bookmarksHere, bookmarksOfPart } from '../bookmarks.js';
import { esc, fmtT } from '../lib/format.js';
import { curT } from '../beat.js';
import { songTime } from '../time.js';
import { metaNow } from '../storage.js';
import { setStatus } from './messages.js';
import { seek } from './player.js';
import { loopActive } from './loop.js';
import { songSections } from './sheet.js';
import { canReport, repSpot, reportSpot } from './reports.js';
import { addBookmark, bookmarkRow } from './bookmarks.js';
import { choosePractice, playInARow, practiseThisSong } from './practice-lists.js';

let unfolded = false; // the sections; folded again each time the menu closes
let picked = null; // choosing several bookmarks to play: their ids in the order you tapped them; null = not choosing

// two buttons open the one menu: in the play row, and in the lyrics sheet (3.2.50). The menu moves to the button that asked
let opener = '#secBtn';
const isOpen = () => !$('#secMenu').hidden;
function openJumpMenu() {
  if (picked) {
    paintPicking();
    return;
  }
  const m = $('#secMenu'),
    saved = S.cur && S.cur.libId != null, // only songs in the library can have bookmarks
    sections = songSections();
  m.replaceChildren();
  // stay: the menu stays open (folding)
  const entry = (name, meta, cls, run, stay) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.setAttribute('role', 'menuitem');
    b.className = cls;
    b.innerHTML = `<span class="pm-name">${esc(name)}</span><span class="pm-meta">${esc(meta)}</span>`;
    b.addEventListener('click', (e) => {
      if (stay) e.stopPropagation();
      else closeJumpMenu();
      run();
    });
    m.append(b);
  };
  const note = (cls, text = '') => {
    const d = document.createElement('div');
    d.className = cls;
    d.textContent = text;
    m.append(d);
  };
  if (canReport()) {
    const spot = repSpot();
    entry('⚑ Something sounds off here…', fmtT(spot.a) + '–' + fmtT(spot.b), 'pm-rep', reportSpot);
  }
  if (saved) {
    if (loopActive()) entry('☆ Bookmark this loop', fmtT(S.loop.a) + '–' + fmtT(S.loop.b), 'pm-bm-add', addBookmark);
    else entry('☆ Bookmark from here', fmtT(curT()), 'pm-bm-add', addBookmark);
    // practising bookmarks belongs to the Practise tab; Listen keeps saving and opening them (3.2.22)
    const prac = S.mode !== 'listen';
    if (prac && bookmarksOfPart(metaNow() || []).length) entry('▶ Practise bookmarks…', S.part, 'pm-bm-add', choosePractice);
    const here = bookmarksHere();
    if (prac && here.length) entry('▶ Practise this song’s bookmarks…', here.length, 'pm-bm-add', practiseThisSong);
    m.append(...here.map((bm) => bookmarkRow(bm, bm.name, closeJumpMenu, openJumpMenu)));
    if (here.length > 1)
      entry('▶ Play several in a row…', '', 'pm-bm-add', () => {
        picked = [];
        openJumpMenu();
      }, true);
    if (!here.length)
      note(
        'pm-empty',
        'No bookmarks in this song yet. Loop a passage, then tap Bookmark this loop.',
      );
    if (sections.length) {
      note('pm-sep');
      const fold = (on) => {
        unfolded = on;
        openJumpMenu();
      };
      if (unfolded) entry('▾ Hide the sections', '', 'pm-secs', () => fold(false), true);
      else entry('▸ Sections of the song', sections.length, 'pm-secs', () => fold(true), true);
    }
  }
  if (!sections.length)
    note('pm-empty', 'No sections yet. Add and time lyrics (or import the lyrics PDF) to jump to them here.');
  if (unfolded || !saved) {
    const now = sections.findLastIndex((x) => x.t <= songTime() + 0.05);
    sections.forEach((x, i) =>
      entry(x.label, fmtT(x.t), i === now ? 'cur' : '', () => {
        seek(Math.max(0, x.t - (x.sec ? 0.6 : 0.3)));
        setStatus('Jumped to ' + x.label + '.');
      }),
    );
  }
  m.style.left = 'auto';
  m.style.right = '0px';
  m.hidden = false;
  $(opener).setAttribute('aria-expanded', 'true');
  // scroll the menu only, never the page
  const cur = m.querySelector('.cur');
  if (cur) m.scrollTop = Math.max(0, cur.offsetTop - m.clientHeight / 2 + cur.offsetHeight / 2);
}
// choosing several bookmarks: a tap gives one the next number, another tap takes it out; ▶ Play stays in sight below
function paintPicking() {
  const m = $('#secMenu'),
    here = bookmarksHere(),
    place = m.scrollTop,
    focused = [...m.querySelectorAll('button')].indexOf(document.activeElement);
  const button = (cls, html, run) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.setAttribute('role', 'menuitem');
    b.className = cls;
    b.innerHTML = html;
    b.addEventListener('click', (e) => {
      e.stopPropagation();
      run();
    });
    return b;
  };
  const head = document.createElement('div');
  head.className = 'pm-empty';
  head.textContent = 'Tap bookmarks in the order you want to hear them.';
  const rows = here.map((bm) => {
    const n = picked.indexOf(bm.id) + 1;
    const b = button(
      'pm-pick' + (n ? ' on' : ''),
      `<span class="pm-no">${n || ''}</span><span class="pm-name">${esc(bm.name)}</span><span class="pm-meta">${esc(fmtT(bm.a))}</span>`,
      () => {
        picked = n ? picked.filter((id) => id !== bm.id) : [...picked, bm.id];
        paintPicking();
      },
    );
    b.setAttribute('role', 'menuitemcheckbox');
    b.setAttribute('aria-checked', String(!!n));
    return b;
  });
  const foot = document.createElement('div'),
    go = button('primary', picked.length ? `▶ Play ${picked.length} in a row` : '▶ Play', () => {
      const chosen = picked.map((id) => here.find((bm) => bm.id === id)).filter(Boolean);
      closeJumpMenu();
      playInARow(chosen);
    }),
    back = button('', 'Cancel', () => {
      picked = null;
      openJumpMenu();
    });
  foot.className = 'pm-foot';
  go.disabled = !picked.length;
  go.title = picked.length ? 'Round and round until you press Stop' : 'Tap a bookmark first';
  foot.append(go, back);
  m.replaceChildren(head, ...rows, foot);
  m.scrollTop = place;
  // painted again: the keyboard stays where it was
  if (focused >= 0) m.querySelectorAll('button')[focused]?.focus({ preventScroll: true });
}
export function closeJumpMenu() {
  picked = null;
  unfolded = false;
  $('#secMenu').hidden = true;
  $(opener).setAttribute('aria-expanded', 'false');
}
export function initJumpMenu() {
  for (const id of ['#secBtn', '#sheetBm'])
    $(id).addEventListener('click', (e) => {
      e.stopPropagation();
      if (isOpen()) {
        closeJumpMenu();
        return;
      }
      opener = id;
      $(id).after($('#secMenu'));
      openJumpMenu();
    });
  // a touch anywhere else closes it; pointerdown with capture, because the graph keeps its touches to itself (no click comes from there; 3.2.39)
  document.addEventListener(
    'pointerdown',
    (e) => {
      if (isOpen() && !e.target.closest('#secMenu, #secBtn, #sheetBm')) closeJumpMenu();
    },
    true,
  );
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || !isOpen()) return;
    e.stopImmediatePropagation(); // the lyrics sheet behind it stays open
    closeJumpMenu();
    $(opener).focus();
  });
}
