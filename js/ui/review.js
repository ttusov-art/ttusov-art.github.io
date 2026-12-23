// Reviewing changes one by one: the bar under the graph and the violet notes on it. Used for a member's suggestion
// (moderator), for approving (mode "approve") and for "your own edits" (mode "own"). S.sug is the open review.
// While it is open nothing is saved; Finish saves, Cancel puts the song back as it was.
import { newOnsets } from '../timing.js';
import { S, $, app } from '../state.js';
import { curSongName, openLibSong } from './open-song.js';
import { stop, play, seek, updateTime } from './player.js';
import { idxAt } from '../target.js';
import { draw } from './graph.js';
import { lane, words } from './lane-box.js';
import { esc } from '../lib/format.js';
import { sugChanges, sugT, sugWhat, ownWhat } from '../lib/changes.js';
import { libUpdate } from '../storage.js';
import { sugKey, appKey } from '../inbox.js';
import { setStatus, dlg, busyShow, busyHide } from './messages.js';
import { paintSuggest } from './suggest.js';
import { unpubMark } from './unpublished.js';
import { undoPush, pushUndo, targetEdited, lyrChanged } from './edits.js';
import { updateSelInfo } from './note-editor.js';
import { renderLyrics, stopTap } from './lyric-editor.js';

// what happens at the end of a review, handed over by initReview: own() and approve() finish those two modes,
// status(it, status) tells the inbox, next() opens the inbox again
let ends;
S.sug = null;
// nothing may replace the song while it is reviewed: decisions would end up in the wrong song. Says so and returns true.
export function reviewBlocks() {
  if (!S.sug) return false;
  setStatus('You are reviewing changes. Tap Finish or Cancel under the graph to leave the review.', true);
  return true;
}
// the button next to Play: how much is waiting
export function paintSugBtn() {
  const b = $('#sugBtn');
  if (sugKey()) {
    const rn = (S.reports || []).length,
      n = S.inbox.length + rn,
      a = S.inbox.filter((x) => x.status === 'approved').length;
    b.hidden = !n;
    b.textContent =
      'Suggestions (' + S.inbox.length + (a ? ' · ' + a + ' approved' : '') + (rn ? ' · ' + rn + ' ⚑' : '') + ')';
    b.classList.toggle('next-step', a > 0);
  } else if (appKey()) {
    const n = S.apInbox.length + (S.apReports || []).length;
    b.hidden = !n;
    b.textContent = 'To approve (' + n + ')';
    b.classList.remove('next-step');
  } else {
    b.hidden = true;
    b.classList.remove('next-step');
  }
}
export async function startReview(it, libId, mode) {
  const ok = await openLibSong(libId);
  if (!ok) return;
  const ch = sugChanges(it);
  S.sug = {
    it,
    changes: ch,
    k: 0,
    hist: [],
    mode,
    snap: { tM: Float32Array.from(S.tM), lyrics: S.lyrics.map((l) => ({ t: l.t, text: l.text })), undo: S.undo.length },
  };
  if (!S.editMode) app.setEditMode(true);
  $('#sugBar').hidden = false;
  sugGo(0);
}
function sugStart(c) {
  if (c.type === 'notes') {
    const j = S.tT.length && Math.abs((S.tT[c.i0] || 0) - c.t0) < 0.05 ? c.i0 : idxAt(c.t0);
    return j;
  }
  return -1;
}
export function sugConflict(c) {
  if (c.type === 'notes') {
    const j = sugStart(c);
    for (let k = 0; k < c.olds.length; k++) {
      const a = S.tM[j + k],
        b = c.olds[k];
      if (!((isNaN(a) && isNaN(b)) || Math.abs(a - b) < 0.005)) return true;
    }
    return false;
  }
  if (c.k === 'add') return S.lyrics.some((l) => l.text === c.text);
  const L = sugLyric(c);
  if (!L) return true;
  return c.k === 'time' && L.t !== c.old;
}
// the line a change is about, as it is in your lyrics now (same text; nearest time or position)
function findLyr(text, t, hint) {
  let best = null,
    bd = 1e9;
  S.lyrics.forEach((l, i) => {
    if (l.text !== text) return;
    const d = t != null && l.t != null ? Math.abs(l.t - t) : Math.abs(i - (hint || 0)) * 10 + 100;
    if (d < bd) {
      bd = d;
      best = l;
    }
  });
  return best;
}
function sugLyric(c) {
  return c.k === 'time' ? findLyr(c.text, c.old, c.bi) : c.k === 'add' ? null : findLyr(c.oldText, c.old, c.bi);
}
export function sugGo(k) {
  const s = S.sug;
  if (!s) return;
  s.k = Math.max(0, Math.min(s.changes.length - 1, k));
  const c = s.changes[s.k],
    t = sugT(c, null);
  if (S.playing) stop();
  if (t != null) {
    S.pos = Math.max(0, t - S.win * 0.15);
    updateTime();
  }
  renderSugBar();
  draw();
}
function renderSugBar() {
  const s = S.sug;
  if (!s) return;
  const c = s.changes[s.k],
    done = s.changes.filter((x) => x.state).length;
  const what = sugWhat(c);
  const st = c.state === 'acc' ? ' · accepted' : c.state === 'rej' ? ' · declined' : '',
    warn =
      !c.state && sugConflict(c)
        ? c.type === 'lyric' && c.k !== 'time'
          ? c.k === 'add'
            ? ' · this line is already in your lyrics'
            : " · this line has changed in your lyrics since; it can't be found"
          : ' · you changed this part since; accepting replaces your version'
        : '';
  if (s.mode === 'own') {
    const st2 = c.state === 'acc' ? ' · put back' : c.state === 'rej' ? ' · kept' : '';
    $('#sgInfo').textContent =
      'Your edits since the share file of ' +
      new Date(s.pubAt).toLocaleDateString() +
      (s.fromDl ? ' (the uploaded one)' : '') +
      ' · change ' +
      (s.k + 1) +
      ' of ' +
      s.changes.length +
      ': ' +
      ownWhat(c) +
      st2 +
      ' · violet = the published version';
    $('#sgAcc').textContent = 'Put back';
    $('#sgRej').textContent = 'Keep';
    $('#sgAll').textContent = 'Put all the rest back';
  } else {
    $('#sgRej').textContent = 'Decline';
    $('#sgInfo').textContent =
      (s.mode === 'approve' ? 'Approving: suggestion from ' : 'Suggestion from ') +
      new Date(s.it.received).toLocaleDateString() +
      ' · change ' +
      (s.k + 1) +
      ' of ' +
      s.changes.length +
      ': ' +
      what +
      st +
      warn +
      ' · ' +
      done +
      ' decided';
    const apm = s.mode === 'approve';
    $('#sgAcc').textContent = apm ? 'Approve' : 'Accept';
    $('#sgAll').textContent = apm ? 'Approve all the rest' : 'Accept all the rest';
  }
  $('#sgPrev').disabled = s.k === 0;
  $('#sgNext').disabled = s.k === s.changes.length - 1;
  $('#sgAcc').disabled = $('#sgRej').disabled = !!c.state;
  $('#sgUndo').disabled = !s.hist.length;
  const all = s.changes.every((x) => x.state),
    fb = $('#sgDone');
  fb.classList.toggle('primary', all);
  fb.classList.toggle('next-step', all);
  $('#sgAll').disabled = all;
} // everything decided: Finish is the next step
export function sugAccept(c) {
  if (c.type === 'notes') {
    const j = sugStart(c);
    pushUndo();
    for (let k = 0; k < c.vals.length && j + k < S.tM.length; k++) S.tM[j + k] = c.vals[k];
    c.state = 'acc';
    targetEdited();
  } else {
    const snap = S.lyrics.map((l) => ({ t: l.t, text: l.text }));
    if (c.k === 'add') {
      let at = 0;
      if (c.after != null) {
        const A = findLyr(c.after, null, c.i - 1);
        at = A
          ? S.lyrics.indexOf(A) + 1
          : c.t != null
            ? S.lyrics.filter((l) => l.t != null && l.t < c.t).length
            : S.lyrics.length;
      }
      S.lyrics.splice(at, 0, { text: c.text, t: c.t == null ? null : c.t });
    } else {
      const L = sugLyric(c);
      if (!L) {
        setStatus('That lyric line is not in your lyrics any more, so this change was skipped.', true);
        c.state = 'rej';
        return;
      }
      if (c.k === 'del') S.lyrics.splice(S.lyrics.indexOf(L), 1);
      else {
        if (c.k === 'text') L.text = c.text;
        if (c.t !== undefined && (c.k === 'time' || c.t !== c.old)) L.t = c.t;
      }
    }
    undoPush({ lyrAll: snap });
    c.state = 'acc';
    lyrChanged();
    $('#lyrText').value = S.lyrics.map((l) => l.text).join('\n');
  }
}
function sugNextOpen() {
  const s = S.sug,
    i = s.changes.findIndex((x, i) => i > s.k && !x.state),
    j = i >= 0 ? i : s.changes.findIndex((x) => !x.state);
  if (j >= 0) sugGo(j);
  else {
    renderSugBar();
    draw();
  }
}
async function sugFinish() {
  const s = S.sug;
  if (!s) return;
  if (S.playing) stop();
  if (s.mode === 'approve') return ends.approve();
  if (s.mode === 'own') return ends.own();
  const acc = s.changes.filter((c) => c.state === 'acc').length,
    rej = s.changes.filter((c) => c.state === 'rej').length,
    open = s.changes.length - acc - rej;
  const lab = (c) =>
    c.state === 'acc'
      ? '<b style="color:var(--accent)">Accepted</b>'
      : c.state === 'rej'
        ? '<b>Declined</b>'
        : '<b style="color:var(--muted)">Not decided (counts as declined)</b>';
  const list = s.changes
    .map((c) => '<div class="dlg-item"><span>' + esc(sugWhat(c)) + '</span>' + lab(c) + '</div>')
    .join('');
  const r = await dlg({
    title: 'Review summary',
    html:
      '<p class="kv-sub">' +
      acc +
      ' accepted, ' +
      rej +
      ' declined' +
      (open ? ', ' + open + ' not decided' : '') +
      '. Confirm to save the accepted changes in this song on this device' +
      (acc ? ' (make the share file afterwards so the choir gets them)' : '') +
      '.</p><div style="max-height:45vh;overflow:auto;margin-top:8px">' +
      list +
      '</div>',
    buttons: [
      { label: 'Confirm and save', value: 'ok', primary: true },
      { label: 'Keep reviewing', value: null },
    ],
  });
  if (r.value !== 'ok') return;
  const status = acc === 0 ? 'rejected' : acc === s.changes.length ? 'accepted' : 'partly';
  busyShow(acc ? 'Saving the accepted changes…' : 'Saving your review…');
  const okSet = await ends.status(s.it, status);
  if (!okSet) await busyHide(null);
  if (okSet) {
    S.sug = null;
    $('#sugBar').hidden = true;
    reviewDone();
    if (acc && S.cur.libId != null) {
      unpubMark(
        S.curPart,
        curSongName(),
        'accepted suggestion from ' +
          new Date(s.it.received).toLocaleDateString() +
          ' (' +
          acc +
          ' of ' +
          s.changes.length +
          ': ' +
          s.changes
            .filter((c) => c.state === 'acc')
            .map(sugWhat)
            .slice(0, 3)
            .join(', ') +
          (acc > 3 ? ', …' : '') +
          ')',
      );
      await libUpdate(S.cur.libId, {
        contour: Float32Array.from(S.tM),
        contourOrig: Float32Array.from(S.tMorig),
        lyrics: S.lyrics.map((l) => ({ t: l.t, text: l.text })),
      }).catch(() => {});
    }
    draw();
    setStatus(
      acc
        ? 'Saved: ' +
            acc +
            ' of ' +
            s.changes.length +
            ' suggested changes accepted. Make the share file again so everyone gets them.'
        : 'Done: the suggestion was declined.',
    );
    await busyHide(acc ? 'Saved' : 'Done');
    if (S.inbox.length) setTimeout(ends.next, 300);
  }
}
async function sugCancel() {
  const s = S.sug;
  if (!s) return;
  if (S.playing) stop();
  if (s.mode === 'own' && !s.changes.some((c) => c.state === 'acc')) {
    sugRestore(s);
    reviewDone();
    setStatus('Closed. Nothing was changed.');
    return;
  }
  const acc = s.changes.filter((c) => c.state === 'acc').length;
  const r = await dlg({
    title: s.mode === 'own' ? 'Close without saving?' : 'Cancel this review?',
    html:
      s.mode === 'own'
        ? '<p class="kv-sub">The ' +
          acc +
          ' change' +
          (acc > 1 ? 's' : '') +
          ' you put back ' +
          (acc > 1 ? 'are' : 'is') +
          ' undone again; your edits stay as they were.</p>'
        : '<p class="kv-sub">' +
          (acc
            ? 'The ' +
              acc +
              ' change' +
              (acc > 1 ? 's' : '') +
              ' you accepted ' +
              (acc > 1 ? 'are' : 'is') +
              ' taken back and nothing is saved. '
            : 'Nothing is saved. ') +
          'The suggestion stays in the inbox, so you can review it later.</p>',
    buttons: [
      { label: s.mode === 'own' ? 'Close' : 'Cancel review', value: 'c' },
      { label: s.mode === 'own' ? 'Keep looking' : 'Keep reviewing', value: null, primary: true },
    ],
  });
  if (r.value !== 'c') return;
  if (s.mode === 'own') {
    sugRestore(s);
    reviewDone();
    setStatus('Closed. Your edits stay as they were.');
    return;
  }
  sugRestore(s);
  setStatus(
    s.mode === 'approve'
      ? 'Cancelled. Nothing was sent; the suggestion is still waiting.'
      : 'Review cancelled. Nothing was changed; the suggestion stays in the inbox.',
  );
}
// back to the song as it was before the review (nothing saved)
export function sugRestore(s) {
  S.tM = Float32Array.from(s.snap.tM);
  S.lyrics = s.snap.lyrics.map((l) => ({ t: l.t, text: l.text }));
  S.undo.length = Math.min(S.undo.length, s.snap.undo);
  S.sug = null;
  $('#sugBar').hidden = true;
  S.ovwImg = null;
  S.stripTok = (S.stripTok || 0) + 1;
  newOnsets();
  $('#lyrText').value = S.lyrics.map((l) => l.text).join('\n');
  renderLyrics(true);
  S.lyrBarKey = null;
  updateSelInfo();
  paintSuggest();
  draw();
}
// lane overlay: the suggested notes in violet, lyric times as violet marks
export function drawSug(g, xOf, yOf, w, h, col) {
  const s = S.sug;
  if (!s) return;
  const SC = '#8b5cf6';
  s.changes.forEach((c, k) => {
    if (c.state) return;
    const cur = k === s.k;
    if (c.type === 'notes') {
      const xa = Math.max(lane.label, xOf(c.t0)),
        xb = Math.min(w, xOf(c.t1));
      if (xb < lane.label || xa > w) return;
      g.fillStyle = SC;
      g.globalAlpha = cur ? 0.15 : 0.06;
      g.fillRect(xa, 0, Math.max(2, xb - xa), h);
      g.globalAlpha = 1;
      const j0 = sugStart(c);
      g.strokeStyle = SC;
      g.lineWidth = cur ? 4 : 3;
      g.lineCap = 'round';
      g.beginPath();
      let pen = false;
      for (let k2 = 0; k2 < c.vals.length; k2++) {
        const v = c.vals[k2],
          t = S.tT[j0 + k2];
        if (isNaN(v) || t == null) {
          pen = false;
          continue;
        }
        const x = xOf(t),
          y = yOf(v);
        if (x < lane.label) {
          pen = false;
          continue;
        }
        if (!pen) {
          g.moveTo(x, y);
          pen = true;
        } else g.lineTo(x, y);
      }
      g.stroke();
      g.lineCap = 'butt';
    } else {
      const t = c.k === 'del' ? c.old : c.t != null ? c.t : c.old;
      if (t == null) return;
      const x = xOf(t);
      if (x < lane.label || x > w) return;
      g.globalAlpha = cur ? 1 : 0.55;
      g.fillStyle = SC;
      g.fillRect(Math.round(x) - 1, h - 46, 3, 46);
      const lab =
        c.k === 'text'
          ? '✎ ' + c.text
          : c.k === 'add'
            ? '+ ' + c.text
            : c.k === 'del'
              ? '− ' + c.oldText
              : '↦ ' + c.text;
      g.font = '600 12px ' + col('--font-body');
      g.textAlign = 'left';
      g.textBaseline = 'bottom';
      words(g, lab, x + 5, h - (lane.falls ? 6 : 30)); // when the notes fall: at the left edge, just above its line
      g.globalAlpha = 1;
    }
  });
}
// every Accept / Decline (and Accept all the rest) can be taken back: the song and the decisions as they were before it
function sugMark() {
  const s = S.sug;
  s.hist.push({
    k: s.k,
    tM: Float32Array.from(S.tM),
    lyrics: S.lyrics.map((l) => ({ t: l.t, text: l.text })),
    states: s.changes.map((c) => c.state),
    undo: S.undo.length,
  });
}
function sugUndo() {
  const s = S.sug;
  if (!s || !s.hist.length) return;
  const h = s.hist.pop();
  if (S.playing) stop();
  const lyrDiff = JSON.stringify(h.lyrics) !== JSON.stringify(S.lyrics.map((l) => ({ t: l.t, text: l.text })));
  S.tM = h.tM;
  S.lyrics = h.lyrics;
  s.changes.forEach((c, i) => {
    c.state = h.states[i];
  });
  S.undo.length = Math.min(S.undo.length, h.undo);
  S.ovwImg = null;
  S.stripTok = (S.stripTok || 0) + 1;
  newOnsets();
  if (lyrDiff) {
    $('#lyrText').value = S.lyrics.map((l) => l.text).join('\n');
    renderLyrics(true);
    S.lyrBarKey = null;
  }
  updateSelInfo();
  sugGo(h.k);
  setStatus('Decision taken back.');
}
// a review is saved: the decided song is the new starting point. The editor closes, and neither Undo nor "Cancel my edits"
// can take the accepted changes back afterwards (that would share a song that no longer matches the "accepted" status)
export function reviewDone() {
  S.edSnap = null;
  if (Array.isArray(S.undo)) S.undo.length = 0;
  if (Array.isArray(S.redo)) S.redo.length = 0;
  try {
    $('#edRedo').disabled = true;
  } catch (e) {}
  if (S.tap) stopTap();
  if (S.editMode) app.setEditMode(false);
  app.setEdFold(false);
  S.sel = null;
  updateSelInfo();
  draw();
}
export function initReview(end) {
  ends = end;
  $('#sgPrev').addEventListener('click', () => sugGo(S.sug.k - 1));
  $('#sgNext').addEventListener('click', () => sugGo(S.sug.k + 1));
  $('#sgListen').addEventListener('click', () => {
    const c = S.sug.changes[S.sug.k],
      t = sugT(c, S.pos);
    seek(Math.max(0, t - 1.5));
    if (!S.playing) play();
  });
  $('#sgAcc').addEventListener('click', () => {
    sugMark();
    sugAccept(S.sug.changes[S.sug.k]);
    sugNextOpen();
  });
  $('#sgRej').addEventListener('click', () => {
    sugMark();
    S.sug.changes[S.sug.k].state = 'rej';
    sugNextOpen();
  });
  $('#sgUndo').addEventListener('click', sugUndo);
  $('#sgAll').addEventListener('click', () => {
    if (!S.sug.changes.some((c) => !c.state)) return;
    sugMark();
    S.sug.changes.forEach((c) => {
      if (!c.state) sugAccept(c);
    });
    renderSugBar();
    draw();
  });
  $('#sgDone').addEventListener('click', sugFinish);
  $('#sgStop').addEventListener('click', sugCancel);
}
