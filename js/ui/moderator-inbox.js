// The moderator's inbox: suggestions and reports from the choir, and "Apply all approved".
import { forget } from '../prefs.js';
import { S, $ } from '../state.js';
import { renderLib } from './library.js';

import { curSongName, openLibSong } from './open-song.js';
import { stop } from './player.js';
import { esc, fmtT1 } from '../lib/format.js';
import { diffText } from '../lib/diff.js';
import { sugChanges, decOf, decCount } from '../lib/changes.js';
import { libMeta } from '../storage.js';
import { sugUrl, sugKey, sugPost, sugGet } from '../inbox.js';
import { setStatus, dlg, busyShow, busyHide } from './messages.js';
import { startReview, sugConflict, sugAccept, sugRestore, reviewDone, paintSugBtn, reviewBlocks } from './review.js';
import { unpubMark } from './unpublished.js';
import { REP_KIND, openReport, repHandle, repLine } from './reports.js';
import { stopTap } from './lyric-editor.js';
import { leaveEditor, saveReviewed } from './edits.js';
import { paintAdmin } from './admin.js';

S.inbox = [];
export async function sugFetchInbox(manual) {
  const url = sugUrl(),
    key = sugKey(),
    t = $('#sugText');
  if (!url || !key) {
    S.inbox = [];
    paintSugBtn();
    if (manual) t.textContent = !url ? 'Paste the inbox address first.' : 'Unlock Admin with your review key first.';
    return;
  }
  if (manual) t.textContent = 'Checking the inbox…';
  try {
    const j = await sugGet(url, { action: 'list', key });
    S.inbox = (j.list || []).sort((a, b) => a.received - b.received);
    S.reports = (j.reports || []).sort((a, b) => a.received - b.received);
    S.approversOn = !!j.approvers;
    paintSugBtn();
    if (S.reports.length && !manual)
      setTimeout(() => {
        if (!S.inbox.some((x) => x.status === 'approved'))
          setStatus(
            S.reports.length +
              ' spot' +
              (S.reports.length > 1 ? 's' : '') +
              ' marked as “sounds off” by members. Tap Suggestions next to Play.',
          );
      }, 0);
    {
      const a = S.inbox.filter((x) => x.status === 'approved').length;
      if (a && !manual)
        setStatus(
          a +
            ' suggestion' +
            (a > 1 ? 's were' : ' was') +
            ' checked by an approver. Tap Suggestions next to Play, then Apply all approved.',
        );
    }
    if (manual) {
      t.textContent = S.inbox.length
        ? S.inbox.length + ' suggestion' + (S.inbox.length > 1 ? 's' : '') + ' waiting. Tap Suggestions next to Play.'
        : 'The inbox works. No suggestions waiting.';
      if (S.inbox.length) setTimeout(() => $('#sugBtn').scrollIntoView({ block: 'center', behavior: 'smooth' }), 400);
    }
  } catch (e) {
    if (/wrong review key/.test(e.message || '')) {
      forget('pc-sugkey');
      S.inbox = [];
      paintSugBtn();
      paintAdmin();
    }
    if (manual) t.textContent = 'Could not read the inbox: ' + e.message + '.';
  }
}
export async function openInbox() {
  const lib = await libMeta(),
    byU = {};
  lib.forEach((s) => {
    if (s.uid) byU[s.uid] = s;
  });
  const blockedBy = (it) => S.inbox.find((o) => o !== it && o.songUid === it.songUid && o.received < it.received); // an older suggestion for the same song comes first
  const items = S.inbox
    .map((it) => {
      const has = !!byU[it.songUid],
        d = new Date(it.received),
        older = blockedBy(it);
      return (
        '<div class="dlg-item"><div><b>' +
        esc(it.songName) +
        '</b> <span class="small">' +
        esc(it.part) +
        '</span><br><span class="small">' +
        d.toLocaleDateString() +
        ' · ' +
        esc(diffText({ notes: it.notes, lyrics: it.lyrics })) +
        '</span>' +
        (it.status === 'approved' && it.decisions
          ? '<br><span class="small ap-note">✓ Checked by an approver: ' +
            decCount(it).acc +
            ' of ' +
            decCount(it).all +
            ' changes approved</span>'
          : '') +
        (has ? '' : '<br><span class="small">This song is not on this device.</span>') +
        (older
          ? '<br><span class="small">Waiting: review the older suggestion for this song first (from ' +
            new Date(older.received).toLocaleDateString() +
            ').</span>'
          : '') +
        '</div><div class="row"><button type="button" class="primary" data-rev="' +
        esc(it.id) +
        '"' +
        (has && !older ? '' : ' disabled') +
        '>Review</button><button type="button" data-rej="' +
        esc(it.id) +
        '"' +
        (older ? ' disabled' : '') +
        '>Decline</button></div></div>'
      );
    })
    .join('');
  const ap = S.inbox.filter((x) => x.status === 'approved' && x.decisions),
    apAcc = ap.reduce((a, x) => a + decCount(x).acc, 0),
    apAll = ap.reduce((a, x) => a + decCount(x).all, 0);
  const apHtml = ap.length
    ? '<div class="ap-block"><b>' +
      ap.length +
      ' suggestion' +
      (ap.length > 1 ? 's' : '') +
      ' checked by approvers</b><span class="small">' +
      apAcc +
      ' of ' +
      apAll +
      ' changes approved. Apply all puts the approved changes into the songs on this device; then make the share file as usual.</span><div class="row"><button type="button" class="primary next-step" data-apall="1">Apply all approved</button></div></div>'
    : '';
  const reps = (S.reports || [])
    .map(
      (rp) =>
        '<div class="dlg-item"><div>' +
        repLine(rp) +
        (byU[rp.songUid] ? '' : '<br><span class="small">This song is not on this device.</span>') +
        '</div><div class="row"><button type="button" class="primary" data-lis="' +
        esc(rp.id) +
        '"' +
        (byU[rp.songUid] ? '' : ' disabled') +
        '>Listen</button><button type="button" data-done="' +
        esc(rp.id) +
        '">Done</button></div></div>',
    )
    .join('');
  const repHtml = reps
    ? '<div class="rep-block"><b>⚑ Something sounds off (' +
      S.reports.length +
      ')</b><span class="small">Spots members marked without knowing what is wrong. Listen opens the spot as a loop with the editor ready; fix it there, then tap Done.</span>' +
      reps +
      '</div>'
    : '';
  const r = await dlg({
    title: 'Suggestions from the choir',
    html:
      repHtml +
      apHtml +
      ((items
        ? '<p class="kv-sub">Oldest first. Suggestions for the same song are reviewed in the order they came in.</p>' +
          items
        : '') || '<p class="kv-sub">No suggestions waiting.</p>'),
    buttons: [{ label: 'Close', value: null }],
    onOpen: (b, done) => {
      b.querySelectorAll('[data-rev]').forEach((x) => x.addEventListener('click', () => done('rev:' + x.dataset.rev)));
      b.querySelectorAll('[data-rej]').forEach((x) => x.addEventListener('click', () => done('rej:' + x.dataset.rej)));
      const aa = b.querySelector('[data-apall]');
      if (aa) aa.addEventListener('click', () => done('apall'));
      b.querySelectorAll('[data-lis]').forEach((x) => x.addEventListener('click', () => done('lis:' + x.dataset.lis)));
      b.querySelectorAll('[data-done]').forEach((x) =>
        x.addEventListener('click', () => done('don:' + x.dataset.done)),
      );
    },
  });
  if (r.value === 'apall') {
    applyApproved();
    return;
  }
  {
    const v = r.value || '',
      rp = (S.reports || []).find((x) => x.id === v.slice(4));
    if (rp && v.startsWith('lis:')) {
      if (await openReport(rp, false))
        setStatus(
          '⚑ Reported spot: ' +
            rp.songName +
            ' ' +
            fmtT1(rp.a) +
            '–' +
            fmtT1(rp.b) +
            ' (' +
            REP_KIND[rp.kind || ''] +
            '). Fix it in the editor, then mark it Done in Suggestions.',
        );
      return;
    }
    if (rp && v.startsWith('don:')) {
      if (await repHandle(rp, 'closed')) {
        setStatus('Report closed.');
        if (S.inbox.length || S.reports.length) setTimeout(openInbox, 200);
      }
      return;
    }
  }
  const v = r.value || '';
  const id = v.slice(4),
    it = S.inbox.find((x) => x.id === id);
  if (!it || blockedBy(it)) return;
  if (v.startsWith('rej:')) {
    await sugSetStatus(it, 'rejected');
    setStatus('Suggestion for ' + it.songName + ' declined.');
    openInbox();
  } else startReview(it, byU[it.songUid].id);
}
export async function sugSetStatus(it, status) {
  try {
    await sugPost(sugUrl(), { action: 'review', key: sugKey(), id: it.id, status });
    S.inbox = S.inbox.filter((x) => x !== it);
    paintSugBtn();
    return true;
  } catch (e) {
    setStatus('Could not update the inbox: ' + e.message + '.', true);
    return false;
  }
}
// moderator: put every approved suggestion into its song (oldest first); anything that no longer fits is left for a normal review
export async function applyApproved() {
  if (reviewBlocks() || !(await leaveEditor('changing songs'))) return;
  const lib = await libMeta(),
    byU = {};
  lib.forEach((x) => {
    if (x.uid) byU[x.uid] = x;
  });
  const items = S.inbox.filter((x) => x.status === 'approved' && x.decisions).sort((a, b) => a.received - b.received);
  if (!items.length) return;
  const rows = items
    .map((it) => {
      const c = decCount(it);
      return (
        '<div class="dlg-item"><span><b>' +
        esc(it.songName) +
        '</b> <span class="small">' +
        esc(it.part) +
        ' · ' +
        new Date(it.received).toLocaleDateString() +
        '</span></span><b>' +
        c.acc +
        ' of ' +
        c.all +
        ' approved</b></div>'
      );
    })
    .join('');
  const r = await dlg({
    title: 'Apply all approved?',
    html:
      '<p class="kv-sub">The approved changes go into these songs on this device; declined ones are left out. If a song changed since in a way a change no longer fits, that suggestion is left for you to review.</p><div style="max-height:45vh;overflow:auto;margin-top:8px">' +
      rows +
      '</div>',
    buttons: [
      { label: 'Apply all', value: 'ok', primary: true },
      { label: 'Not now', value: null },
    ],
  });
  if (r.value !== 'ok') return;
  if (S.playing) stop();
  if (S.tap) stopTap();
  if (S.sug) return;
  busyShow('Putting the approved changes into the songs…');
  const prev = S.cur && S.cur.libId != null ? S.cur.libId : null,
    done = [],
    left = [],
    stuck = new Set();
  try {
    for (const it of items) {
      const why = !byU[it.songUid]
        ? 'the song is not on this device'
        : stuck.has(it.songUid)
          ? 'an earlier suggestion for this song needs your review first'
          : S.inbox.some((o) => o !== it && o.songUid === it.songUid && o.received < it.received)
            ? 'an earlier suggestion for this song needs your review first'
            : null;
      if (why) {
        left.push([it, why]);
        stuck.add(it.songUid);
        continue;
      }
      const ch = sugChanges(it),
        acc = ch.filter((c) => decOf(it, c) === 'acc');
      if (!acc.length) {
        if (await sugSetStatus(it, 'rejected')) done.push([it, 0]);
        else {
          left.push([it, 'the inbox could not be updated']);
          stuck.add(it.songUid);
        }
        continue;
      } // all declined: nothing to put in
      if (!(S.cur && S.cur.libId === byU[it.songUid].id) && !(await openLibSong(byU[it.songUid].id, true))) {
        left.push([it, 'the song could not be opened']);
        stuck.add(it.songUid);
        continue;
      }
      const s = {
        it,
        changes: ch,
        k: 0,
        hist: [],
        mode: 'apply',
        snap: {
          tM: Float32Array.from(S.tM),
          lyrics: S.lyrics.map((l) => ({ t: l.t, text: l.text })),
          undo: S.undo.length,
        },
      };
      S.sug = s;
      let bad = false;
      for (const c of acc) {
        if (sugConflict(c)) {
          bad = true;
          break;
        }
        sugAccept(c);
        if (c.state !== 'acc') {
          bad = true;
          break;
        }
      }
      if (bad) {
        sugRestore(s);
        left.push([it, 'the song changed since, so a change no longer fits']);
        stuck.add(it.songUid);
        continue;
      }
      S.sug = null;
      $('#sugBar').hidden = true;
      const status = acc.length === 0 ? 'rejected' : acc.length === ch.length ? 'accepted' : 'partly';
      if (!(await sugSetStatus(it, status))) {
        sugRestore(s);
        left.push([it, 'the inbox could not be updated']);
        stuck.add(it.songUid);
        continue;
      }
      if (acc.length) {
        unpubMark(
          S.curPart,
          curSongName(),
          'approved suggestion from ' +
            new Date(it.received).toLocaleDateString() +
            ' (' +
            acc.length +
            ' of ' +
            ch.length +
            ' changes)',
        );
        if (!(await saveReviewed('Putting in the approved suggestions…'))) {
          left.push([it, 'it counts as accepted, but the changes could not be saved on this device']);
          stuck.add(it.songUid);
          continue;
        }
      }
      done.push([it, acc.length]);
    }
    if (prev != null && !(S.cur && S.cur.libId === prev)) await openLibSong(prev, true);
  } finally {
    S.sug = null;
    $('#sugBar').hidden = true;
    paintSugBtn();
    renderLib();
    if (done.length) reviewDone();
  }
  await busyHide(done.length ? 'Done' : null);
  const used = done.filter((d) => d[1] > 0),
    names = [...new Set(used.map((d) => d[0].songName))];
  setStatus(
    (done.length
      ? done.length +
        ' approved suggestion' +
        (done.length > 1 ? 's' : '') +
        ' handled' +
        (names.length
          ? ': changes put into ' + names.join(', ') + '. Make the share file so the choir gets them.'
          : ' (all changes were declined).')
      : 'Nothing could be applied.') +
      (left.length
        ? ' Left for your review: ' + left.map(([it, w]) => it.songName + ' (' + w + ')').join('; ') + '.'
        : ''),
    !done.length && left.length > 0,
  );
}
