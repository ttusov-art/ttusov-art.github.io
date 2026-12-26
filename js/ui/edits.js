// What the note and the lyric editor share: undo and redo, saving after an edit, and keeping or cancelling the edits when
// an editor closes.
import { newOnsets } from '../timing.js';
import { S, $, app } from '../state.js';
import { curSongName } from './open-song.js';
import { paintSetup } from './setup-guide.js';
import { draw } from './graph.js';
import { toF32, diffCount, sentRec, newDiff, diffText } from '../lib/diff.js';
import { esc } from '../lib/format.js';
import { libUpdate } from '../storage.js';
import { liveOf, suggestCurrent, paintSuggest } from './suggest.js';
import { unpubMark } from './unpublished.js';
import { reviewBlocks } from './review.js';
import { setStatus, dlg, busyShow, busyHide } from './messages.js';
import { updateSelInfo, computeViewKeep } from './note-editor.js';
import { gateLabel } from './line-tools.js';
import { renderLyrics, lyrPendingCheck, stopTap } from './lyric-editor.js';
import { repHide, repCheckNotes } from './repeats.js';

S.editMode = false;
S.sel = null;
S.undo = [];
export function undoPush(x) {
  S.undo.push(x);
  if (S.undo.length > 30) S.undo.shift();
  S.redo = [];
  paintRedo();
} // a new edit: nothing to redo any more
export function pushUndo() {
  undoPush(Float32Array.from(S.tM));
}
S.redo = [];
export function paintRedo() {
  const b = document.getElementById('edRedo');
  if (b) b.disabled = !S.redo.length;
}
// apply one undo/redo step and give back the step that reverses it
function swapStep(u, word) {
  if (u && u.lyrAll) {
    const back = { lyrAll: S.lyrics.map((l) => ({ t: l.t, text: l.text })) };
    S.lyrics = u.lyrAll;
    lyrChanged();
    $('#lyrText').value = S.lyrics.map((l) => l.text).join('\n');
    updateSelInfo();
    setStatus('Lyric change ' + word + '.');
    return back;
  }
  if (u && u.lyr != null) {
    const back = { lyr: u.lyr, t: S.lyrics[u.lyr] ? S.lyrics[u.lyr].t : null };
    if (S.lyrics[u.lyr]) S.lyrics[u.lyr].t = u.t;
    lyrChanged();
    updateSelInfo();
    setStatus('Lyric move ' + word + '.');
    return back;
  }
  const back = Float32Array.from(S.tM);
  S.tM = u;
  targetEdited(word === 'undone' ? 'Undone.' : 'Redone.');
  return back;
}
export function edRedo() {
  if (!S.redo.length) return;
  const u = S.redo.pop();
  const back = swapStep(u, 'redone');
  S.undo.push(back);
  if (S.undo.length > 30) S.undo.shift();
  paintRedo();
  updateSelInfo();
  S.repSeen = back;
  repHide();
}
// Saving waits a moment, so a row of quick edits is written once. What to save is copied at the time of the edit, together
// with its song: by the time it is written, another song may be open.
let waiting = null; // { id, patch, timer }
let writing = Promise.resolve();
export function saveSoon(id, patch) {
  if (waiting && waiting.id !== id) flushEdits();
  if (waiting) clearTimeout(waiting.timer);
  waiting = { id, patch: { ...(waiting && waiting.patch), ...patch }, timer: setTimeout(flushEdits, 500) };
}
// write what is waiting now; ready when it is stored (also an earlier write that is still running)
export function flushEdits() {
  if (waiting) {
    const { id, patch, timer } = waiting;
    waiting = null;
    clearTimeout(timer);
    writing = libUpdate(id, patch).catch(() => {
      if (!S.wiping)
        setStatus('Couldn’t save your last edit on this device. Free some storage, then change something again.', true);
    });
  }
  return writing;
}
// the open song as it stands after a review. When there is no room it asks, so nobody leaves with "Saved" in mind while the
// inbox already counts the suggestion as accepted (3.16.4). busyText: the waiting circle that is showing, if any
export const NOT_KEPT =
  'Not saved: the changes are only on the screen until you close this song or the app.';
export async function saveReviewed(busyText) {
  for (;;) {
    try {
      await libUpdate(S.cur.libId, {
        contour: Float32Array.from(S.tM),
        contourOrig: Float32Array.from(S.tMorig),
        lyrics: S.lyrics.map((l) => ({ t: l.t, text: l.text })),
      });
      return true;
    } catch (e) {
      if (busyText) await busyHide(null);
      const r = await dlg({
        title: 'The changes could not be saved',
        html: '<p class="kv-sub">This device may have no room left. The changes are only on the screen now. Keep the app open, free some storage on the phone, then try again.</p>',
        buttons: [
          { label: 'Try again', value: 'again', primary: true },
          { label: 'Go on without saving', value: null },
        ],
      });
      if (!r.value) return false;
      if (busyText) busyShow(busyText);
    }
  }
}
// the undo steps of lyric lines go by line number: they end when lines are added or taken away (the text has its own Undo)
export function dropLyricSteps() {
  const notes = (u) => u instanceof Float32Array;
  S.undo = S.undo.filter(notes);
  S.redo = S.redo.filter(notes);
  if (S.tap) {
    S.tap.hist = [];
    $('#lyrUndo').disabled = true;
  }
  paintRedo();
  updateSelInfo();
}
// called once at the start: leaving the app writes at once
export function initEdits() {
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) flushEdits();
  });
  window.addEventListener('pagehide', flushEdits);
}
export function targetEdited(msg) {
  S.ovwImg = null;
  S.stripTok = (S.stripTok || 0) + 1;
  if (S.sel) S.selEdited = true;
  paintSuggest();
  if (S.editMode && !S.sug && !S.gating && !S.repApplying) {
    clearTimeout(S.repT);
    S.repT = setTimeout(repCheckNotes, 500);
  }
  if (!S.gating && S.gateBase) {
    S.gateBase = null;
    const gi = $('#gateIn');
    if (gi) {
      gi.value = '100';
      $('#gateV').textContent = gateLabel(100);
    }
  } // another edit: the slider starts again from the line as it is now
  newOnsets();
  computeViewKeep();
  updateSelInfo();
  draw();
  paintSetup();
  if (msg) setStatus(msg);
  if (S.cur.libId != null && !S.sug) {
    unpubMark(S.curPart, curSongName());
    saveSoon(S.cur.libId, { contour: Float32Array.from(S.tM), contourOrig: Float32Array.from(S.tMorig) });
  }
}
export function edUndo() {
  if (!S.undo.length) return;
  const u = S.undo.pop();
  const back = swapStep(u, 'undone');
  S.redo.push(back);
  paintRedo();
  updateSelInfo();
  S.repSeen = S.undo[S.undo.length - 1];
  repHide();
}
export function saveLyrics() {
  if (S.cur.libId == null || S.sug) return;
  unpubMark(S.curPart, curSongName()); // while reviewing a suggestion, nothing is saved until Finish is confirmed
  saveSoon(S.cur.libId, { lyrics: S.lyrics.map((l) => ({ t: l.t, text: l.text })) });
}
export function lyrChanged() {
  renderLyrics(false);
  saveLyrics();
  draw();
  paintSuggest();
  lyrPendingCheck(false);
  paintSetup();
}
// leaving the editor with edits not sent yet (members' songs from a share link): suggest them, cancel them, or keep editing
// before leaving the editor or lyric timing: edits not sent yet are suggested or cancelled first; false = keep working
// the moderator's own songs: what the song looked like when the editor (or timing) was opened
export function edSnapTake() {
  if (!S.edSnap && S.tM && S.cur && S.cur.libId != null && !S.curBase)
    S.edSnap = { tM: Float32Array.from(S.tM), lyrics: S.lyrics.map((l) => ({ t: l.t, text: l.text })) };
}
function edSnapChanged() {
  const sn = S.edSnap;
  if (!sn || !S.tM) return false;
  if (sn.tM.length !== S.tM.length) return true;
  for (let i = 0; i < sn.tM.length; i++) {
    const a = sn.tM[i],
      b = S.tM[i];
    if (!((isNaN(a) && isNaN(b)) || a === b)) return true;
  }
  return JSON.stringify(sn.lyrics) !== JSON.stringify(S.lyrics.map((l) => ({ t: l.t, text: l.text })));
}
async function confirmOwn(what) {
  if (!edSnapChanged()) return true;
  const r = await dlg({
    title: 'Keep your edits?',
    html:
      '<p class="kv-sub">You changed this song since you opened the editor. Keep the changes, or cancel them and go back to how the song was, before ' +
      what +
      '.</p>',
    buttons: [
      { label: 'Keep my edits', value: 'keep', primary: true },
      { label: 'Cancel my edits', value: 'cancel' },
      { label: 'Keep working', value: null },
    ],
  });
  if (r.value === 'keep') return true;
  if (r.value === 'cancel') {
    const sn = S.edSnap;
    undoPush({ lyrAll: S.lyrics.map((l) => ({ t: l.t, text: l.text })) });
    pushUndo();
    S.tM = Float32Array.from(sn.tM);
    S.lyrics = sn.lyrics.map((l) => ({ t: l.t, text: l.text }));
    $('#lyrText').value = S.lyrics.map((l) => l.text).join('\n');
    lyrChanged();
    targetEdited('Your edits were cancelled: the song is back as it was when you opened the editor.');
    return true;
  }
  return false;
}
async function confirmPending(what) {
  if (!S.curBase) return await confirmOwn(what);
  const cb = S.curBase,
    d = cb && S.tM ? newDiff(cb, liveOf()) : null;
  if (d && diffCount(d)) {
    const r = await dlg({
      title: 'Your edits are not sent yet',
      html:
        '<p class="kv-sub">You made ' +
        esc(diffText(d)) +
        ' in this song. Send them to the moderator, or cancel them, before ' +
        what +
        '.</p>',
      buttons: [
        { label: 'Suggest my edits', value: 'send', primary: true },
        { label: 'Cancel my edits', value: 'cancel' },
        { label: 'Keep working', value: null },
      ],
    });
    if (r.value === 'send') {
      await suggestCurrent(true);
      const d2 = newDiff(S.curBase, liveOf());
      if (diffCount(d2)) return false;
    } // not sent (no inbox?): keep working
    else if (r.value === 'cancel') {
      S.undo.push({ lyrAll: S.lyrics.map((l) => ({ t: l.t, text: l.text })) });
      pushUndo();
      const sb = sentRec(cb).base,
        base = toF32(sb.contour),
        out = Float32Array.from(S.tM);
      for (let i = 0; i < out.length && i < base.length; i++) out[i] = base[i];
      S.tM = out;
      S.lyrics = (sb.lyrics || []).map((l) => ({ t: l.t, text: l.text }));
      S.needTiming = false;
      $('#lyrCheckNote').hidden = true;
      $('#lyrText').value = S.lyrics.map((l) => l.text).join('\n');
      lyrChanged();
      targetEdited('Your edits were cancelled: the song is back as the moderator shared it.');
    } else return false;
  }
  return true;
}
// before something else takes over (another song, a playthrough): closes an open editor, after asking about the edits.
// false = keep working, so the caller stops
export async function leaveEditor(what) {
  if (S.editMode || S.tap) await closeEditor(true, what);
  return !S.editMode && !S.tap;
}
export async function closeEditor(fromPencil, what) {
  if (reviewBlocks()) return; // Finish or Cancel ends a review, not the editor
  if (!(await confirmPending(what || (S.tap && !S.editMode ? 'stopping the lyric timing' : 'closing the editor'))))
    return;
  S.edSnap = null;
  if (S.editMode) app.setEditMode(false);
  if (S.tap) stopTap();
  if (fromPencil) app.setEdFold(false);
}
