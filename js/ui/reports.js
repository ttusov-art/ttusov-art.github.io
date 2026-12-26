// "Something sounds off here": a member marks a spot without knowing what is wrong; an approver or the moderator
// listens and fixes it.
import { saveJSON } from '../prefs.js';
import { S, $, app, partOf } from '../state.js';
import { curSongName, openLibSong } from './open-song.js';
import { stop, updateTime } from './player.js';
import { loopActive, updateLoopUI } from './loop.js';
import { draw, setWin } from './graph.js';
import { curT } from '../beat.js';
import { isOwnerPart } from '../choices.js';
import { esc, fmtT1 } from '../lib/format.js';
import { libGet, libMeta } from '../storage.js';
import { newSugId, sugUrl, sugKey, appKey, devTag, sugPost } from '../inbox.js';
import { setStatus, dlg, busyShow, busyHide } from './messages.js';
import { paintSugBtn } from './review.js';

export const REP_KIND = { notes: 'Notes', lyrics: 'Lyrics', timing: 'Timing', '': 'Not sure' };
export function repSent() {
  try {
    return JSON.parse(localStorage.getItem('pc-reports') || '[]');
  } catch (e) {
    return [];
  }
}
export function canReport() {
  return !!sugUrl() && !!S.cur && S.cur.libId != null && !!S.curUid && !isOwnerPart(S.curPart || S.part);
}
export function repSpot() {
  if (loopActive()) return { a: Math.round(S.loop.a * 10) / 10, b: Math.round(S.loop.b * 10) / 10 };
  const t = curT();
  return { a: Math.max(0, Math.round((t - 4) * 10) / 10), b: Math.min(S.dur, Math.round((t + 2) * 10) / 10) };
}
export async function reportSpot() {
  if (!canReport()) {
    setStatus(
      !sugUrl()
        ? 'Reports are not set up for your choir yet. Ask the moderator.'
        : "Open a song from your choir's library first.",
      true,
    );
    return;
  }
  if (S.playing) stop();
  const sp = repSpot(),
    name = curSongName();
  const r = await dlg({
    title: 'Something sounds off here',
    html:
      '<p class="kv-sub">' +
      esc(name) +
      ', ' +
      fmtT1(sp.a) +
      '–' +
      fmtT1(sp.b) +
      (loopActive() ? ' (your loop)' : ' (around the playhead)') +
      '. You don\'t need to know what is wrong: an approver or the moderator listens and fixes it.</p><p class="kv-sub">What seems off? (optional)</p><div class="row rep-kinds">' +
      Object.entries(REP_KIND)
        .map(
          ([k, l]) =>
            '<button type="button" class="rep-kind' +
            (k === '' ? ' on' : '') +
            '" data-k="' +
            k +
            '">' +
            l +
            '</button>',
        )
        .join('') +
      '</div><label class="kv-sub rep-note-lab" for="repNote">Your comment (optional)</label><textarea id="repNote" class="rep-note" rows="2" maxlength="300" placeholder="e.g. the high note at the end sounds too low"></textarea>',
    buttons: [
      { label: 'Send', value: 'send', primary: true },
      { label: 'Cancel', value: null },
    ],
    onOpen: (b) => {
      b.querySelectorAll('.rep-kind').forEach((x) =>
        x.addEventListener('click', () => {
          b.querySelectorAll('.rep-kind').forEach((y) => y.classList.toggle('on', y === x));
        }),
      );
    },
  });
  if (r.value !== 'send') return;
  const kb = r.body.querySelector('.rep-kind.on'),
    kind = kb ? kb.dataset.k : '',
    note = (r.body.querySelector('#repNote').value || '').trim().slice(0, 300);
  const rec = await libGet(S.cur.libId),
    id = newSugId();
  busyShow('Sending…');
  try {
    await sugPost(sugUrl(), {
      action: 'report',
      id,
      part: partOf(rec),
      songUid: rec.uid,
      songName: rec.name,
      a: sp.a,
      b: sp.b,
      kind,
      note,
      dev: devTag(),
    });
    const l = repSent();
    l.unshift({ id, uid: rec.uid, at: Date.now() });
    saveJSON('pc-reports', l.slice(0, 100), 'the list of your reports');
    await busyHide('Sent. Thank you!');
    setStatus('Thank you! Someone will listen to ' + fmtT1(sp.a) + '–' + fmtT1(sp.b) + ' in ' + rec.name + '.');
  } catch (e) {
    await busyHide(null);
    setStatus('Could not send: ' + e.message + '.', true);
  }
}
// open a reported spot: the song, a loop around it, the editor ready
export async function openReport(rp, fix) {
  const lib = await libMeta(),
    x = lib.find((s) => s.uid === rp.songUid);
  if (!x) {
    setStatus(rp.songName + ' is not on this phone.', true);
    return false;
  }
  if (S.playing) stop();
  if (!(S.cur && S.cur.libId === x.id) && !(await openLibSong(x.id))) return false;
  S.loop.a = Math.max(0, rp.a - 0.5);
  S.loop.b = Math.min(S.dur, rp.b + 0.5);
  S.loop.on = true;
  $('#loopOn').checked = true;
  S.passes = [];
  S.tPasses = [];
  S.ghost = [];
  updateLoopUI();
  S.pos = S.loop.a;
  setWin(Math.max(4, Math.min(12, rp.b - rp.a + 3)), false);
  updateTime();
  app.setEdFold(true);
  draw();
  window.scrollTo({ top: 0, behavior: 'smooth' });
  if (fix) S.fixReport = { id: rp.id, uid: rp.songUid };
  return true;
}
export async function repHandle(rp, status) {
  try {
    await sugPost(sugUrl(), { action: 'rhandle', key: sugKey() || appKey(), id: rp.id, status, dev: devTag() });
    S.reports = (S.reports || []).filter((x) => x.id !== rp.id);
    S.apReports = (S.apReports || []).filter((x) => x.id !== rp.id);
    paintSugBtn();
    return true;
  } catch (e) {
    if (/already handled|not found/.test(e.message || '')) {
      S.apReports = (S.apReports || []).filter((x) => x.id !== rp.id);
      paintSugBtn();
      setStatus('Someone else already took care of this report.');
      return true;
    }
    setStatus('Could not update the report: ' + e.message + '.', true);
    return false;
  }
}
export function repLine(rp) {
  return (
    '<b>⚑ ' +
    esc(rp.songName) +
    '</b> <span class="small">' +
    esc(rp.part) +
    '</span><br><span class="small">' +
    fmtT1(rp.a) +
    '–' +
    fmtT1(rp.b) +
    ' · ' +
    REP_KIND[rp.kind || ''] +
    ' · ' +
    new Date(rp.received).toLocaleDateString() +
    (rp.status === 'forwarded' ? ' · passed on by an approver' : '') +
    '</span>' +
    (rp.note ? '<br><span class="small rep-note-show">“' + esc(rp.note) + '”</span>' : '')
  );
}
