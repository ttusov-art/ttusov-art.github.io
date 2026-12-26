// Settings → My things: takes bookmarks, settings and links to another phone or browser in a small file (the songs come from
// the part link). It never says "saved" or "loaded" when something was left behind: the old phone may be emptied next (3.16.2).
import { S, $ } from '../state.js';
import { bookmarks } from '../bookmarks.js';
import { sugUrl } from '../inbox.js';
import { hasUnsent } from '../lib/diff.js';
import { esc } from '../lib/format.js';
import { save, saveJSON } from '../prefs.js';
import { libGet, libListLight } from '../storage.js';
import { dlg, setStatus } from './messages.js';
import { liveOf, postSuggestion } from './suggest.js';

const APP = 'part-coach-personal';
// belongs to this device only, or points at this phone's song numbers
const SKIP = /^pc-(libmeta2|lastpos|last|hello|mic|delay|pdelay|iosnote|installtip|errlog)$/;
const travels = (key) => key.startsWith('pc-') && !SKIP.test(key);
const say = (text) => ($('#meText').textContent = text);
const count = (n, word) => n + ' ' + word + (n === 1 ? '' : 's');
const live = (song) => (S.cur && S.cur.libId === song.id ? liveOf() : null);

// songs of the choir that you edited and did not send yet
async function unsentSongs() {
  const out = [];
  if (!sugUrl()) return out;
  for (const x of (await libListLight()).filter((s) => s.base)) {
    const song = await libGet(x.id);
    if (song && hasUnsent(song, live(song))) out.push(song);
  }
  return out;
}
// sends each one; failed: the songs that did not go, why: the last reason, waiting: how many go out once there is internet
async function send(songs) {
  const failed = [];
  let why = '',
    waiting = 0;
  for (const song of songs) {
    try {
      if ((await postSuggestion(song, live(song))) === 'queued') waiting++;
    } catch (e) {
      failed.push(song);
      why = (e && e.message) || 'unknown error';
    }
  }
  return { failed, why, waiting };
}
// true: go on and save the file; false: cancelled. Edits are not in the file, so they are sent first, or left behind knowingly
async function edits() {
  let songs = await unsentSongs(),
    why = '',
    waiting = 0;
  while (songs.length) {
    const names = esc(songs.map((x) => x.name).join(', '));
    const r = await dlg({
      title: why ? 'Not sent' : 'Edits not sent yet',
      html: why
        ? `<p class="kv-sub">Your edits in ${names} could not be sent (${esc(why)}). They are only on this phone and not in the file, so keep this phone until they are sent.</p>`
        : `<p class="kv-sub">You edited ${names} but have not sent it as a suggestion. Edits are not in the file and the songs download fresh in the new place, so send them first.</p>`,
      buttons: [
        { label: why ? 'Try again' : 'Send them, then save', value: 'send', primary: true },
        { label: 'Save without them', value: 'skip' },
        { label: 'Cancel', value: null },
      ],
    });
    if (!r.value) return false;
    if (r.value === 'skip') break;
    say('Sending your edits…');
    const res = await send(songs);
    waiting += res.waiting;
    songs = res.failed;
    why = res.why;
  }
  if (waiting)
    setStatus(
      count(waiting, 'suggestion') + ' could not go out yet: no internet. They wait, and go out by themselves from here or from the new place.',
    );
  return true;
}
export async function saveMyThings() {
  try {
    if (!(await edits())) {
      say('Nothing saved.');
      return;
    }
  } catch (e) {
    say('Nothing saved: ' + ((e && e.message) || 'unknown error') + '. Close Part Coach, open it again and try once more.');
    return;
  }
  const ls = {};
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (travels(key)) ls[key] = localStorage.getItem(key);
  }
  const blob = new Blob([JSON.stringify({ app: APP, version: 1, created: Date.now(), ls }, null, 1)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'Part Coach - my things.json';
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    URL.revokeObjectURL(a.href);
    a.remove();
  }, 3000);
  const key = ls['pc-sugkey'] ? 'review' : ls['pc-appkey'] ? 'approver' : '';
  say(
    'Saved “Part Coach - my things.json” to your downloads.' +
      (key ? ` It contains your ${key} key, so keep it private.` : '') +
      ' In the new place: open your part link first, then Load my things.',
  );
}

// the bookmarks in the file; an unreadable list counts as none
function bookmarksIn(ls) {
  try {
    const list = JSON.parse(ls['pc-bookmarks'] || '[]');
    return Array.isArray(list) ? list.filter((b) => b && b.id) : [];
  } catch (e) {
    return [];
  }
}
// bookmarks are added, everything else replaced. Returns in words what did not fit on this device
function putBack(ls, marks) {
  const left = [];
  const have = bookmarks(),
    ids = new Set(have.map((b) => b.id)),
    add = marks.filter((b) => !ids.has(b.id));
  if (add.length && !saveJSON('pc-bookmarks', have.concat(add), 'the bookmarks')) left.push(count(add.length, 'bookmark'));
  let missed = 0;
  for (const key of Object.keys(ls)) {
    if (!travels(key) || key === 'pc-bookmarks') continue;
    if (!save(key, ls[key], 'your settings')) missed++;
  }
  if (missed) left.push(count(missed, 'setting'));
  return left;
}
export async function loadMyThings(file) {
  let j;
  try {
    j = JSON.parse(await file.text());
  } catch (e) {
    say('That is not a Part Coach file.');
    return;
  }
  if (!j || j.app !== APP || !j.ls) {
    say('That is not a “my things” file from Part Coach.');
    return;
  }
  const marks = bookmarksIn(j.ls);
  const r = await dlg({
    title: 'Load your things?',
    html: `<p class="kv-sub">From ${new Date(j.created).toLocaleDateString()}: ${count(marks.length, 'bookmark')}, your settings, analysis history and song links. Settings on this phone are replaced; bookmarks are added. The app reloads afterwards.</p>`,
    buttons: [
      { label: 'Load', value: 'go', primary: true },
      { label: 'Cancel', value: null },
    ],
  });
  if (r.value !== 'go') return;
  const left = putBack(j.ls, marks);
  if (left.length) {
    const what = left.join(' and ');
    say('Not everything was loaded: there was no room for ' + what + '. Keep your old phone and the file for now.');
    await dlg({
      title: 'Not everything was loaded',
      html: `<p class="kv-sub">There was no room on this device for ${what}. Keep your old phone and the file for now. Free some storage in the browser, then load the file again: nothing is added twice.</p>`,
      buttons: [{ label: 'Reload the app', value: null, primary: true }],
    });
  } else say('Loaded. Reloading…');
  setTimeout(() => location.reload(), 700);
}
export function initMyThings() {
  $('#meSave').addEventListener('click', saveMyThings);
  $('#meLoad').addEventListener('change', async (e) => {
    const file = e.target.files && e.target.files[0];
    if (file) await loadMyThings(file);
    e.target.value = '';
  });
}
