// Approvers: trusted members decide on other members' suggestions for their part; the moderator applies them with one tap.
import { S, $ } from '../state.js';
import { esc, fmtT1 } from '../lib/format.js';
import { diffText } from '../lib/diff.js';
import { sugWhat } from '../lib/changes.js';
import { libMeta } from '../storage.js';
import { sugUrl, appKey, devTag, sugList, sugPost, sugGet } from '../inbox.js';
import { setStatus, dlg, busyShow, busyHide } from './messages.js';
import { startReview, sugRestore, paintSugBtn } from './review.js';
import { repSent, openReport, repHandle, repLine } from './reports.js';
import { paintAdmin } from './admin.js';

S.apInbox = [];
export async function apFetch(manual) {
  const url = sugUrl(),
    key = appKey(),
    t = $('#apText');
  if (!url || !key) {
    S.apInbox = [];
    paintSugBtn();
    return;
  }
  if (manual && t) t.textContent = 'Checking…';
  try {
    const own = new Set(sugList().map((x) => x.id)),
      j = await sugGet(url, { action: 'alist', key, parts: S.parts.join(','), dev: devTag() });
    S.apInbox = (j.list || []).filter((x) => !own.has(x.id)).sort((a, b) => a.received - b.received);
    {
      const mine = new Set(repSent().map((x) => x.id));
      S.apReports = (j.reports || []).filter((x) => !mine.has(x.id)).sort((a, b) => a.received - b.received);
    }
    paintSugBtn();
    {
      const n = S.apInbox.length + (S.apReports || []).length;
      if (t)
        t.textContent = n
          ? n + ' thing' + (n > 1 ? 's' : '') + ' to check. Tap To approve next to Play.'
          : 'Nothing to check right now.';
    }
  } catch (e) {
    if (/wrong approver key/.test(e.message || '')) {
      try {
        localStorage.removeItem('pc-appkey');
      } catch (x) {}
      S.apInbox = [];
      paintSugBtn();
      paintAdmin();
      setStatus('The approver key was changed by the moderator, so approving is locked on this phone.', true);
    } else if (manual && t) t.textContent = 'Could not check: ' + e.message + '.';
  }
}
export async function openApInbox() {
  const lib = await libMeta(),
    byU = {};
  lib.forEach((x) => {
    if (x.uid) byU[x.uid] = x;
  });
  const blockedBy = (it) => S.apInbox.find((o) => o !== it && o.songUid === it.songUid && o.received < it.received);
  const items = S.apInbox
    .map((it) => {
      const has = !!byU[it.songUid],
        older = blockedBy(it);
      return (
        '<div class="dlg-item"><div><b>' +
        esc(it.songName) +
        '</b> <span class="small">' +
        esc(it.part) +
        '</span><br><span class="small">' +
        new Date(it.received).toLocaleDateString() +
        ' · ' +
        esc(diffText({ notes: it.notes, lyrics: it.lyrics })) +
        '</span>' +
        (has ? '' : '<br><span class="small">This song is not on this phone.</span>') +
        (older ? '<br><span class="small">Waiting: check the older suggestion for this song first.</span>' : '') +
        '</div><div class="row"><button type="button" class="primary" data-rev="' +
        esc(it.id) +
        '"' +
        (has && !older ? '' : ' disabled') +
        '>Check</button><button type="button" data-rej="' +
        esc(it.id) +
        '"' +
        (older ? ' disabled' : '') +
        '>Decline all</button></div></div>'
      );
    })
    .join('');
  const reps = (S.apReports || [])
    .map(
      (rp) =>
        '<div class="dlg-item"><div>' +
        repLine(rp) +
        (byU[rp.songUid] ? '' : '<br><span class="small">This song is not on this phone.</span>') +
        '</div><div class="row"><button type="button" class="primary" data-fix="' +
        esc(rp.id) +
        '"' +
        (byU[rp.songUid] ? '' : ' disabled') +
        '>Listen &amp; fix</button><button type="button" data-fwd="' +
        esc(rp.id) +
        '">Send to moderator</button></div></div>',
    )
    .join('');
  const r = await dlg({
    title: 'Suggestions to approve',
    html:
      (reps
        ? '<p class="kv-sub"><b>Something sounds off:</b> members marked these spots. Listen and fix it (sent as your suggestion), or pass it on to the moderator.</p>' +
          reps
        : '') +
      (items
        ? '<p class="kv-sub">Listen to each change and approve or decline it. Your decisions go to the moderator, who puts the approved changes into the songs. Your own suggestions are never shown here.</p>' +
          items
        : '') +
      (!reps && !items ? '<p class="kv-sub">Nothing to check right now.</p>' : ''),
    buttons: [{ label: 'Close', value: null }],
    onOpen: (b, done) => {
      b.querySelectorAll('[data-rev]').forEach((x) => x.addEventListener('click', () => done('rev:' + x.dataset.rev)));
      b.querySelectorAll('[data-rej]').forEach((x) => x.addEventListener('click', () => done('rej:' + x.dataset.rej)));
      b.querySelectorAll('[data-fix]').forEach((x) => x.addEventListener('click', () => done('fix:' + x.dataset.fix)));
      b.querySelectorAll('[data-fwd]').forEach((x) => x.addEventListener('click', () => done('fwd:' + x.dataset.fwd)));
    },
  });
  {
    const v = r.value || '',
      rp = (S.apReports || []).find((x) => x.id === v.slice(4));
    if (rp && v.startsWith('fwd:')) {
      busyShow('Passing it on…');
      const ok = await repHandle(rp, 'forwarded');
      await busyHide(ok ? 'Sent' : null);
      if (ok) {
        setStatus('Passed on to the moderator: ' + rp.songName + ' ' + fmtT1(rp.a) + '.');
        if (S.apInbox.length || (S.apReports || []).length) setTimeout(openApInbox, 300);
      }
      return;
    }
    if (rp && v.startsWith('fix:')) {
      if (await openReport(rp, true))
        setStatus(
          "Listen to the loop. Found it? Fix it in the editor (Edit target line, Time lyrics or the Lyrics editor) and tap Suggest my edits: the report closes when you send. Can't find it? Use Send to moderator in To approve.",
        );
      return;
    }
  }
  const v = r.value || '',
    it = S.apInbox.find((x) => x.id === v.slice(4));
  if (!it || blockedBy(it)) return;
  if (v.startsWith('rej:')) {
    busyShow('Sending your decision…');
    const ok = await apSend(it, { notes: it.notes.map(() => 'rej'), lyrics: it.lyrics.map(() => 'rej') });
    await busyHide(ok ? 'Sent' : null);
    if (ok) {
      setStatus('Declined: ' + it.songName + '. The moderator gets your decision.');
      if (S.apInbox.length) setTimeout(openApInbox, 300);
    }
  } else startReview(it, byU[it.songUid].id, 'approve');
}
export async function apSend(it, decisions) {
  try {
    await sugPost(sugUrl(), { action: 'approve', key: appKey(), id: it.id, dev: devTag(), decisions });
    S.apInbox = S.apInbox.filter((x) => x !== it);
    paintSugBtn();
    return true;
  } catch (e) {
    const m = e.message || '';
    if (/already decided|not found/.test(m)) {
      S.apInbox = S.apInbox.filter((x) => x !== it);
      paintSugBtn();
      setStatus('Someone else already decided on this suggestion.');
      return 'gone';
    }
    setStatus(
      /own suggestion/.test(m)
        ? "This suggestion came from this phone, so you can't approve it."
        : 'Could not send your decision: ' + m + '.',
      true,
    );
    if (/own suggestion/.test(m)) {
      S.apInbox = S.apInbox.filter((x) => x !== it);
      paintSugBtn();
    }
    return false;
  }
}
export async function apFinish() {
  const s = S.sug;
  if (!s) return;
  const acc = s.changes.filter((c) => c.state === 'acc').length,
    rej = s.changes.length - acc;
  const lab = (c) =>
    c.state === 'acc'
      ? '<b style="color:var(--accent)">Approved</b>'
      : c.state === 'rej'
        ? '<b>Declined</b>'
        : '<b style="color:var(--muted)">Not decided (counts as declined)</b>';
  const list = s.changes
    .map((c) => '<div class="dlg-item"><span>' + esc(sugWhat(c)) + '</span>' + lab(c) + '</div>')
    .join('');
  const r = await dlg({
    title: 'Send your decisions?',
    html:
      '<p class="kv-sub">' +
      acc +
      ' approved, ' +
      rej +
      ' declined. The moderator gets your decisions and puts the approved changes into the song. Your own copy of the song stays as it is until the next update.</p><div style="max-height:45vh;overflow:auto;margin-top:8px">' +
      list +
      '</div>',
    buttons: [
      { label: 'Send to the moderator', value: 'ok', primary: true },
      { label: 'Keep checking', value: null },
    ],
  });
  if (r.value !== 'ok') return;
  const decisions = { notes: s.it.notes.map(() => 'rej'), lyrics: s.it.lyrics.map(() => 'rej') };
  s.changes.forEach((c) => {
    if (c.state === 'acc') decisions[c.src[0]][c.src[1]] = 'acc';
  });
  busyShow('Sending your decisions…');
  const ok = await apSend(s.it, decisions);
  if (!ok) {
    await busyHide(null);
    return;
  }
  sugRestore(s);
  await busyHide(ok === true ? 'Sent. Thank you!' : null);
  if (ok === true)
    setStatus('Sent: ' + acc + ' of ' + s.changes.length + ' changes approved. The moderator puts them into the song.');
  if (S.apInbox.length) setTimeout(openApInbox, 300);
}
