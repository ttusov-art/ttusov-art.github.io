// A member's side of suggestions: "Suggest my edits", what became of them, and going back to the shared version.
// Members' songs from a share link keep their shared version in rec.base = {updated, contour, lyrics}.
// A suggestion = the member's changes against that base: changed stretches of the pitch line and changed lyric times.
import { S, $, partOf } from '../state.js';
import { renderLib } from './library.js';
import { memberBase } from '../choices.js';
import { esc } from '../lib/format.js';
import {
  toF32,
  unrle,
  lyricDiff,
  songDiff,
  sentRec,
  newDiff,
  diffCount,
  hashOf,
  untimedEdits,
  diffText,
} from '../lib/diff.js';
import { libChange, libGet, libListLight } from '../storage.js';
import {
  newSugId,
  sugUrl,
  appKey,
  devTag,
  sugList,
  sugListSave,
  sugListUpdate,
  sugQueue,
  sugQueueSave,
  sugPost,
  sugGet,
  flushSugQueue,
} from '../inbox.js';
import { setStatus, dlg, busyShow, busyHide } from './messages.js';
import { repHandle } from './reports.js';
import { undoPush, pushUndo, targetEdited, lyrChanged } from './edits.js';
import { renderLyrics } from './lyric-editor.js';

export function liveOf() {
  return S.tM
    ? { contour: Float32Array.from(S.tM), tt: S.tT, lyrics: S.lyrics.map((l) => ({ t: l.t, text: l.text })) }
    : null;
}
// an update arrived for this song: suggestions the moderator had already accepted are now in it
// accepted after an update already arrived: if that update came after the suggestion and the song now matches it, it is already in
async function checkAlreadyPublished(l) {
  const recs = await libListLight();
  for (const x of l) {
    if (x.pub || !(x.status === 'accepted' || x.status === 'partly')) continue;
    const lr = recs.find((y) => y.uid === x.uid);
    if (!lr || !lr.base) continue;
    const r = await libGet(lr.id);
    if (!r || !r.base) continue;
    if (r.base.updated > x.at && (x.status === 'partly' || !diffCount(songDiff(r, null)))) x.pub = true;
  }
}
export function markPublished(uid) {
  const l = sugList();
  let ch = false;
  l.forEach((x) => {
    if (x.uid === uid && (x.status === 'accepted' || x.status === 'partly') && !x.pub) {
      x.pub = true;
      ch = true;
    }
  });
  if (ch) sugListSave(l);
}

// send one song's edits (queued when offline); returns 'sent', 'queued' or a reason it was not sent
export async function postSuggestion(rec, live) {
  // anonymous: no name, no note
  const d = newDiff(rec, live);
  if (!diffCount(d)) return 'none';
  const url = sugUrl();
  if (!url) return 'nourl';
  const body = {
    action: 'suggest',
    id: newSugId(),
    dev: devTag(),
    part: partOf(rec),
    songUid: rec.uid || '',
    songName: rec.name,
    baseUpdated: rec.base.updated,
    notes: d.notes,
    lyrics: d.lyrics,
  };
  let status = 'sent';
  try {
    await sugPost(url, body);
  } catch (e) {
    if (/too big|bad|empty|unknown/.test(e.message || '')) throw e;
    const q = sugQueue();
    q.push({ url, body });
    // not kept: then it must not count as sent, or the edit would be lost (3.16.2)
    if (!sugQueueSave(q)) throw new Error('no connection, and no room on this device to keep it until there is one');
    status = 'queued';
  }
  const snap = {
    contour: Float32Array.from(live ? live.contour : toF32(rec.contour)),
    lyrics: (live ? live.lyrics : rec.lyrics || []).map((l) => ({ t: l.t, text: l.text })),
  };
  await libChange(rec.id, (s) => {
    s.sent = snap;
    s.sentHash = hashOf(d);
  });
  rec.sent = snap;
  rec.sentHash = hashOf(d);
  if (S.curBase && S.curBase.id === rec.id) {
    S.curBase.sent = snap;
    S.curBase.sentHash = hashOf(d);
  }
  const l = sugList();
  l.unshift({
    id: body.id,
    uid: rec.uid,
    song: rec.name,
    at: Date.now(),
    status,
    sent: { notes: d.notes.map((n) => ({ i0: n.i0, i1: n.i1, m: n.m })), lh: hashOf(d.lyrics), nl: d.lyrics.length },
  });
  sugListSave(l);
  return status;
}
export async function suggestCurrent(confirmed) {
  if (!S.cur || S.cur.libId == null || S.sugSending || S.sug) return;
  {
    const cb = S.curBase,
      u = cb && S.tM ? untimedEdits(newDiff(cb, liveOf())) : 0;
    if (u) {
      setStatus(
        u +
          ' lyric line' +
          (u > 1 ? 's have' : ' has') +
          ' no time yet. Time ' +
          (u > 1 ? 'them' : 'it') +
          ' first (Tap to time), then suggest your edits.',
        true,
      );
      return;
    }
  }
  if (S.needTiming) {
    setStatus(
      'Lines were added or removed: check their timing first (Time lyrics, or the editor buttons), then suggest your edits.',
      true,
    );
    return;
  }
  if (confirmed !== true) {
    // a mistaken tap should not send anything: ask first
    const cb = S.curBase,
      d = cb && S.tM ? newDiff(cb, liveOf()) : null;
    if (!d || !diffCount(d)) {
      setStatus('There are no new edits to suggest in this song.');
      return;
    }
    const r = await dlg({
      title: 'Send your edits?',
      html:
        '<p class="kv-sub">You made ' +
        esc(diffText(d)) +
        ' in ' +
        esc(cb.name || 'this song') +
        ". Are you happy with these changes? Once sent, a suggestion goes to the moderator and can't be taken back.</p>",
      buttons: [
        { label: 'Send to the moderator', value: 'send', primary: true },
        { label: 'Not yet', value: null },
      ],
    });
    if (r.value !== 'send') return;
  }
  // respond on the tap: Google takes a second or two to answer
  ['#edSuggest', '#lyrSuggest'].forEach((x) => ($(x).hidden = true));
  ['#sugState', '#lyrSugState'].forEach((x) => ($(x).textContent = 'Sending…'));
  S.sugSending = true;
  busyShow('Sending your edits to the moderator…');
  let res = null;
  try {
    res = await suggestNow();
  } finally {
    S.sugSending = false;
    paintSuggest();
    renderLib();
    await busyHide(
      res === 'sent' ? 'Sent. Thank you!' : res === 'queued' ? 'Saved: it goes out when you are online.' : null,
    );
  }
}
async function suggestNow() {
  const rec = await libGet(S.cur.libId);
  if (!rec || !rec.base) {
    setStatus("Only songs from your choir's share link can be suggested.", true);
    return;
  }
  const live = liveOf(),
    d = newDiff(rec, live);
  if (!diffCount(d)) {
    setStatus('There are no new edits to suggest in this song.');
    return;
  }
  if (!sugUrl()) {
    setStatus('Suggestions are not set up for your choir yet. Ask the moderator.', true);
    return;
  }
  try {
    const st = await postSuggestion(rec, live);
    if (S.fixReport && S.fixReport.uid === rec.uid && appKey()) {
      const fr = S.fixReport;
      S.fixReport = null;
      repHandle({ id: fr.id }, 'fixed');
    }
    setStatus(
      st === 'queued'
        ? 'No connection right now: your suggestion is saved and goes out automatically when you are online.'
        : 'Thank you! Your edits (' + diffText(d) + ') were sent to the moderator.',
    );
    return st;
  } catch (e) {
    setStatus('Could not send the suggestion: ' + e.message + '.', true);
    return null;
  }
}
export async function pollSugStatus() {
  const url = sugUrl();
  if (!url) return;
  await flushSugQueue();
  const open = sugList().filter((s) => s.status === 'sent' || s.status === 'checked');
  if (!open.length) {
    paintSuggest();
    return;
  }
  try {
    const j = await sugGet(url, { action: 'status', ids: open.map((s) => s.id).join(',') });
    let ch = false;
    const declined = [];
    open.forEach((s) => {
      const st = j.status[s.id];
      if (st && st !== 'new' && st !== s.status) {
        s.status = st;
        ch = true;
        if (st === 'rejected') declined.push(s);
      }
    });
    if (ch) {
      await checkAlreadyPublished(open);
      for (const s of declined) await undoDeclined(s); // before it counts as handled: when it fails, the next check does it again
      sugListUpdate(open);
      renderLib();
    }
  } catch (e) {} // no internet, or the songs could not be read: asked again at the next check
  paintSuggest();
}
// the moderator did not use a suggestion: put the member's copy back to the shared version where it still holds what was sent (newer edits stay)
async function undoDeclined(entry) {
  const sent = entry.sent;
  if (!sent) return;
  const lr = (await libListLight()).find((x) => x.uid === entry.uid);
  if (!lr || !lr.base) return;
  const rec = await libGet(lr.id);
  if (!rec || !rec.base) return;
  const open = S.cur && S.cur.libId === rec.id && S.tM,
    cur = open ? Float32Array.from(S.tM) : Float32Array.from(toF32(rec.contour)),
    base = toF32(rec.base.contour);
  let changed = 0;
  for (const n of sent.notes || []) {
    const v = unrle(n.m);
    for (let k = 0; k < v.length; k++) {
      const i = n.i0 + k;
      if (i >= cur.length) break;
      const a = cur[i],
        b = v[k];
      if ((isNaN(a) && isNaN(b)) || Math.abs(a - b) < 0.005) {
        cur[i] = base[i];
        changed++;
      }
    }
  }
  let lyr = open
    ? S.lyrics.map((l) => ({ t: l.t, text: l.text }))
    : (rec.lyrics || []).map((l) => ({ t: l.t, text: l.text }));
  if (sent.nl && hashOf(lyricDiff(rec.base.lyrics || [], lyr)) === sent.lh) {
    lyr = (rec.base.lyrics || []).map((l) => ({ t: l.t, text: l.text }));
    changed++;
  } // lyrics still exactly as sent
  if (!changed) return;
  if (rec.sent) {
    const sc = Float32Array.from(toF32(rec.sent.contour));
    for (const n of sent.notes || []) {
      const v = unrle(n.m);
      for (let k = 0; k < v.length; k++) {
        const i = n.i0 + k;
        if (i >= sc.length) break;
        const a = sc[i],
          b = v[k];
        if ((isNaN(a) && isNaN(b)) || Math.abs(a - b) < 0.005) sc[i] = base[i];
      }
    }
    rec.sent = {
      contour: sc,
      lyrics:
        sent.nl && hashOf(lyricDiff(rec.base.lyrics || [], rec.sent.lyrics)) === sent.lh
          ? (rec.base.lyrics || []).map((l) => ({ t: l.t, text: l.text }))
          : rec.sent.lyrics,
    };
  }
  rec.contour = cur;
  rec.lyrics = lyr;
  const left = songDiff(rec, null);
  if (!diffCount(left)) {
    delete rec.sentHash;
    delete rec.sent;
  }
  await libChange(rec.id, (s) => {
    s.contour = rec.contour;
    s.lyrics = rec.lyrics;
    if (rec.sent) s.sent = rec.sent;
    else delete s.sent;
    if (rec.sentHash) s.sentHash = rec.sentHash;
    else delete s.sentHash;
  });
  if (open) {
    S.tM = cur;
    S.lyrics = lyr;
    $('#lyrText').value = lyr.map((l) => l.text).join('\n');
    renderLyrics(false);
    targetEdited();
    await refreshCurBase();
  }
  setStatus(
    'The moderator did not use your suggestion for ' + rec.name + ', so your copy is back to the shared version.',
  );
}
const SUG_WORD = {
  sent: 'Suggestion sent',
  checked: 'Suggestion checked by an approver, waiting for the moderator',
  queued: 'Suggestion waiting for a connection',
  accepted: '✓ Suggestion accepted',
  partly: '✓ Suggestion partly used',
  rejected: 'Suggestion not used',
};
export function sugStateFor(uid) {
  const s = sugList().find((x) => x.uid === uid);
  if (!s) return '';
  if (s.status === 'accepted' || s.status === 'partly')
    return (
      (s.status === 'accepted' ? '✓ Suggestion accepted' : '✓ Suggestion partly used') +
      (s.pub ? ' and published' : ', comes with the next update')
    );
  return SUG_WORD[s.status] || '';
}
// editor: "Suggest my edits (n)" for songs from a share link with unsent changes
S.curBase = null;
export async function refreshCurBase(rec) {
  S.curBase = null;
  if (S.cur && S.cur.libId != null) {
    const r = rec && rec.id === S.cur.libId ? rec : await libGet(S.cur.libId);
    if (r && memberBase(r, partOf(r)))
      S.curBase = {
        id: r.id,
        uid: r.uid,
        base: r.base,
        sent: r.sent || null,
        sentHash: r.sentHash,
        hop: r.hop,
        t0: r.t0,
        tt: r.tt,
        name: r.name,
      };
  }
  paintSuggest();
}
let paintSugTimer = null;
export function paintSuggest() {
  clearTimeout(paintSugTimer);
  paintSugTimer = setTimeout(() => {
    const b = $('#edSuggest'),
      st = $('#sugState');
    if (!b) return;
    if (S.sugSending) return; // keep "Sending…" until the inbox answers
    const cb = S.curBase,
      both = (fn) =>
        [
          [b, st],
          [$('#lyrSuggest'), $('#lyrSugState')],
        ].forEach(([bb, ss]) => fn(bb, ss));
    // during a review the changes on the screen are someone else's
    if (!cb || !S.tM || S.sug) {
      both((bb, ss) => {
        bb.hidden = true;
        ss.textContent = '';
      });
      $('#lyrDiscard').hidden = true;
      $('#edLyrDiscard').hidden = true;
      $('#edDiscard').hidden = true;
      return;
    }
    const d = newDiff(cb, liveOf()),
      n = diffCount(d),
      unsent = n > 0;
    const untimed = untimedEdits(d),
      block = !!S.needTiming || untimed > 0,
      why = untimed
        ? untimed +
          ' lyric line' +
          (untimed > 1 ? 's have' : ' has') +
          ' no time yet: time ' +
          (untimed > 1 ? 'them' : 'it') +
          ' first'
        : 'Lines were added or removed: time them first (Time lyrics, or the editor buttons)';
    both((bb, ss) => {
      bb.hidden = !unsent;
      bb.textContent = 'Suggest my edits (' + n + ')';
      bb.disabled = block;
      bb.title = block ? why : 'Send your edits of this song to the moderator';
      ss.textContent = unsent ? (block ? why + '.' : '') : sugStateFor(cb.uid);
    });
    $('#lyrDiscard').hidden = !(unsent && d.lyrics.length);
    $('#edLyrDiscard').hidden = !(unsent && d.lyrics.length);
    $('#edDiscard').hidden = !(unsent && d.notes.length);
  }, 150);
} // once sent, nothing to cancel until new edits
// an update is about to replace songs that have edits not sent yet: ask
export async function askUnsent(recs) {
  const names = recs.map((r) => r.name);
  const r = await dlg({
    title: 'You have edits not sent yet',
    html:
      '<p class="kv-sub">The update replaces ' +
      esc(names.join(', ')) +
      '. Your edits there have not been sent to the moderator yet.</p>',
    buttons: [
      { label: 'Send them, then update', value: 'send', primary: true },
      { label: 'Discard my edits', value: 'discard' },
      { label: 'Later', value: 'later' },
    ],
  });
  return r.value || 'later';
}
// back to the lyrics as shared (text and timing); asks for a second tap; Undo in the editor brings your version back
function discardLyrics(e) {
  const b = e.currentTarget,
    cb = S.curBase;
  if (!cb) return;
  if (!b.dataset.armed) {
    b.dataset.armed = '1';
    const lbl = b.id === 'edLyrDiscard' ? 'Cancel lyric edits' : 'Cancel my edits';
    b.textContent = 'Tap again to cancel your lyric edits';
    b.classList.add('danger');
    setTimeout(() => {
      if (b.isConnected) {
        delete b.dataset.armed;
        b.textContent = lbl;
        b.classList.remove('danger');
      }
    }, 4000);
    return;
  }
  delete b.dataset.armed;
  b.textContent = b.id === 'edLyrDiscard' ? 'Cancel lyric edits' : 'Cancel my edits';
  b.classList.remove('danger');
  undoPush({ lyrAll: S.lyrics.map((l) => ({ t: l.t, text: l.text })) });
  S.lyrics = (sentRec(cb).base.lyrics || []).map((l) => ({ t: l.t, text: l.text }));
  S.needTiming = false;
  $('#lyrCheckNote').hidden = true;
  $('#lyrText').value = S.lyrics.map((l) => l.text).join('\n');
  lyrChanged();
  setStatus('Your lyric edits were removed: the lyrics are back as the moderator shared them.');
}

export function initSuggest() {
  $('#edSuggest').addEventListener('click', () => suggestCurrent(false));
  $('#lyrSuggest').addEventListener('click', () => suggestCurrent(false));
  // pitch editor: back to the pitch line as shared (notes only; lyrics have their own Cancel in the Lyrics editor); Undo brings your version back
  $('#edDiscard').addEventListener('click', (e) => {
    const b = e.currentTarget,
      cb = S.curBase;
    if (!cb || !S.tM) return;
    if (!b.dataset.armed) {
      b.dataset.armed = '1';
      b.textContent = 'Tap again to cancel your note edits';
      b.classList.add('danger');
      setTimeout(() => {
        if (b.isConnected) {
          delete b.dataset.armed;
          b.textContent = 'Cancel note edits';
          b.classList.remove('danger');
        }
      }, 4000);
      return;
    }
    delete b.dataset.armed;
    b.textContent = 'Cancel note edits';
    b.classList.remove('danger');
    const base = toF32(sentRec(cb).base.contour);
    pushUndo();
    const out = Float32Array.from(S.tM);
    for (let i = 0; i < out.length && i < base.length; i++) out[i] = base[i];
    S.tM = out;
    S.sel = null;
    targetEdited(
      'Your note edits were removed: the pitch line is back as the moderator shared it. Undo brings your version back.',
    );
  });
  $('#lyrDiscard').addEventListener('click', discardLyrics);
  $('#edLyrDiscard').addEventListener('click', discardLyrics);
}
