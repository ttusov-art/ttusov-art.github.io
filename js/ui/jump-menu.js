// The menu behind the bookmark ribbon: report a wrong spot, bookmark, practise, this song's bookmarks, and the sections to jump to.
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
import { choosePractice, practiseThisSong } from './practice-lists.js';

let unfolded = false; // the sections; folded again each time the menu closes

const isOpen = () => !$('#secMenu').hidden;
export function openJumpMenu() {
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
    if (prac && here.length) entry('▶ Practise this song’s bookmarks', here.length, 'pm-bm-add', practiseThisSong);
    m.append(...here.map((bm) => bookmarkRow(bm, bm.name, closeJumpMenu, openJumpMenu)));
    if (!here.length)
      note(
        'pm-empty',
        'No bookmarks in this song yet. Loop a passage (and pick a tempo and zoom), then tap Bookmark this loop.',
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
  $('#secBtn').setAttribute('aria-expanded', 'true');
  // scroll the menu only, never the page
  const cur = m.querySelector('.cur');
  if (cur) m.scrollTop = Math.max(0, cur.offsetTop - m.clientHeight / 2 + cur.offsetHeight / 2);
}
export function closeJumpMenu() {
  unfolded = false;
  $('#secMenu').hidden = true;
  $('#secBtn').setAttribute('aria-expanded', 'false');
}
export function initJumpMenu() {
  $('#secBtn').addEventListener('click', (e) => {
    e.stopPropagation();
    if (isOpen()) closeJumpMenu();
    else openJumpMenu();
  });
  // a touch anywhere else closes it; pointerdown with capture, because the graph keeps its touches to itself (no click comes from there; 3.2.39)
  document.addEventListener(
    'pointerdown',
    (e) => {
      if (isOpen() && !e.target.closest('#secMenu, #secBtn')) closeJumpMenu();
    },
    true,
  );
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || !isOpen()) return;
    closeJumpMenu();
    $('#secBtn').focus();
  });
}
