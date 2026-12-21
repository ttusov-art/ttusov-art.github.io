// The check-up: choose what to sing, sing it through once, and get the report (checkup-report.js).
// S.check = the one that is running: { a, b, label, full, rec: was REC on before }
import { stopPractice } from './practice.js';
import { S, $ } from '../state.js';
import { esc, fmtT } from '../lib/format.js';
import { startMic } from '../mic.js';
import { dlg, setStatus } from './messages.js';
import { play, stop, updateTime } from './player.js';
import { updateLoopUI } from './loop.js';
import { leaveEditor } from './edits.js';
import { songSections } from './sheet.js';
import { checkReport } from './checkup-report.js';
import { bookmarksHere, endOf } from '../bookmarks.js';
import { checkupChoices, lineLabel, lineStretch, timedLines } from '../lib/checkup-parts.js';

async function chooseCheckup() {
  if (!S.cur || S.cur.libId == null || !S.tT) {
    setStatus('Open a song from your library first.', true);
    return;
  }
  const secs = songSections().filter((x) => x.sec),
    parts = secs.map((x, i) => ({ a: x.t, b: i + 1 < secs.length ? secs[i + 1].t : S.dur, label: x.label }));
  let chosen = wholeSong(parts);
  const r = await dlg({
    title: 'Check-up',
    html:
      '<p class="kv-sub">Sing it through once, like in rehearsal. Afterwards you get the sections to work on, in words, ready to loop or save as a practice list. The microphone and REC are switched on for the run.</p>' +
      (parts.length
        ? '<div class="ck-secs-top"><b>What to sing</b><button type="button" class="link-btn" id="ckAll">Whole song</button></div><div class="ck-secs" id="ckSecs"></div><p class="small" id="ckSum"></p>'
        : '<label class="ck-lbl" for="ckWhat"><b>What to sing</b></label><select id="ckWhat" class="sel"></select>' +
          '<div class="ck-lines" id="ckLines" hidden><label for="ckFrom">From</label><select id="ckFrom" class="sel"></select>' +
          '<label for="ckTo">To</label><select id="ckTo" class="sel"></select></div><p class="small" id="ckSum"></p>'),
    buttons: [
      { label: '▶ Start', value: 'go', primary: true },
      { label: 'Cancel', value: null },
    ],
    onOpen: () => {
      const take = (c) => {
        chosen = c;
      };
      if (parts.length) sectionPicker(parts, take);
      else stretchPicker(take);
    },
  });
  if (r.value === 'go') checkupStart(chosen.a, chosen.b, chosen.label, chosen.full);
}
const wholeSong = () => ({ a: 0, b: S.dur, label: 'Whole song', full: true });
// A song without sections (3.2.26): one pick list with the whole song, your loop and your bookmarks, and
// "Lyric lines…", which shows a From and a To list of the timed lyric lines
function stretchPicker(onChange) {
  const choices = checkupChoices({
      dur: S.dur,
      loop: S.loop.a != null ? { a: S.loop.a, b: S.loop.b } : null,
      marks: bookmarksHere().map((m) => ({ name: m.name, a: m.a, b: endOf(m) })),
    }),
    lines = timedLines(S.lyrics),
    what = $('#ckWhat'),
    from = $('#ckFrom'),
    to = $('#ckTo');
  const option = (value, text) => {
    const o = document.createElement('option');
    o.value = value;
    o.textContent = text;
    return o;
  };
  what.append(...choices.map((c) => option(c.key, c.full ? c.label + ' (' + fmtT(c.b) + ')' : c.label + ' · ' + fmtT(c.a) + '–' + fmtT(c.b))));
  if (lines.length >= 2) {
    what.append(option('lines', 'Lyric lines…'));
    from.append(...lines.map((l, i) => option(i, lineLabel(l, i))));
    to.append(...lines.map((l, i) => option(i, lineLabel(l, i))));
  }
  // a loop you just set is most likely what you want to check
  what.value = choices.some((c) => c.key === 'loop') ? 'loop' : 'all';
  const paint = () => {
    const isLines = what.value === 'lines';
    $('#ckLines').hidden = !isLines;
    const c = isLines ? lineStretch(lines, +from.value, +to.value, S.dur) : choices.find((x) => x.key === what.value);
    $('#ckSum').textContent = (c.full ? 'The whole song' : c.label) + `: ${fmtT(c.a)}–${fmtT(c.b)}.`;
    onChange(c);
  };
  what.addEventListener('change', paint);
  // the last line never comes before the first: moving one moves the other along (no error needed)
  from.addEventListener('change', () => {
    if (+to.value < +from.value) to.value = from.value;
    paint();
  });
  to.addEventListener('change', () => {
    if (+to.value < +from.value) from.value = to.value;
    paint();
  });
  paint();
}
// The sections as buttons. Tap to choose; tapping another one takes in everything in between, so the choice is always one stretch
function sectionPicker(parts, onChange) {
  const last = parts.length - 1;
  let lo = 0,
    hi = last;
  const tap = (i) => {
    const all = lo === 0 && hi === last;
    if (all && last > 0)
      lo = hi = i; // from the whole song: start a new choice
    else if (i < lo) lo = i;
    else if (i > hi) hi = i;
    else if (lo === hi)
      [lo, hi] = [0, last]; // the only one: back to the whole song
    else if (i === lo) lo++;
    else if (i === hi) hi--;
    else lo = hi = i;
    paint();
  };
  const paint = () => {
    const n = hi - lo + 1,
      from = parts[lo],
      to = parts[hi],
      choice =
        n === parts.length
          ? wholeSong()
          : { a: from.a, b: to.b, label: n === 1 ? from.label : from.label + ' → ' + to.label, full: false };
    $('#ckSecs').replaceChildren(
      ...parts.map((p, i) => {
        const b = document.createElement('button'),
          on = i >= lo && i <= hi;
        b.type = 'button';
        b.className = 'ck-sec' + (on ? ' on' : '');
        b.setAttribute('aria-pressed', String(on));
        b.innerHTML = `<span>${esc(p.label)}</span><span class="small">${fmtT(p.a)}</span>`;
        b.addEventListener('click', () => tap(i));
        return b;
      }),
    );
    $('#ckSum').textContent =
      (choice.full ? 'The whole song' : n + ' section' + (n > 1 ? 's' : '')) +
      `: ${fmtT(choice.a)}–${fmtT(choice.b)}. Tap a section to choose it; tap another to take in everything in between.`;
    onChange(choice);
  };
  $('#ckAll').addEventListener('click', () => {
    [lo, hi] = [0, last];
    paint();
  });
  paint();
}
export async function checkupStart(a, b, label, full) {
  if (S.playing) stop();
  checkupEnd();
  if (!(await leaveEditor('the check-up'))) return;
  stopPractice(true);
  const song = S.guideBuf; // every opened song has its own
  if (!S.mic) {
    $('#micOn').checked = true;
    $('#micOn').dispatchEvent(new Event('change'));
    const ok = await startMic(); // waits for the same start
    if (S.guideBuf !== song || S.playing) return; // you went on with something else meanwhile
    if (!ok) {
      setStatus('The check-up needs the microphone: allow it and try again.', true);
      return;
    }
  }
  S.ckKeep = false;
  S.check = { a, b, label, full, rec: $('#recOn').checked };
  $('#recOn').checked = true;
  // a whole run, no loop
  S.loop.a = S.loop.b = null;
  S.loop.on = false;
  $('#loopOn').checked = false;
  S.passes = [];
  S.tPasses = [];
  S.ghost = [];
  // nothing of an earlier run counts
  S.pts = [];
  S.stat = { n: 0, hit: 0, sum: 0 };
  S.timStat = { n: 0, good: 0, list: [] };
  updateLoopUI();
  $('#anaBox').hidden = true;
  $('#checkInfo').innerHTML =
    `<b>Check-up</b>: ${esc(label)} · sing it through, it ends by itself at ${fmtT(b)}. Pause and Play work as usual.`;
  $('#checkBar').hidden = false;
  S.pos = Math.max(0, a - 1.5);
  updateTime();
  play();
}
// ends it without a report; gives the check-up that was running (null = none)
export function checkupEnd() {
  const c = S.check;
  if (!c) return null;
  S.check = null;
  $('#checkBar').hidden = true;
  $('#recOn').checked = c.rec;
  return c;
}
// the chosen stretch is sung, or Finish now
export function checkupFinish() {
  const c = checkupEnd();
  if (!c) return;
  setStatus('Check-up done: here are the sections to work on.');
  const song = S.guideBuf,
    end = Math.min(c.b, Math.max(c.a + 1, S.pos));
  // the recording needs a moment
  setTimeout(() => {
    if (S.guideBuf === song && !S.check) checkReport(c.a, end, c.full);
  }, 600);
}
export function initCheckup() {
  $('#checkBtn').addEventListener('click', chooseCheckup);
  $('#checkFinish').addEventListener('click', () => {
    if (S.playing) stop();
    checkupFinish();
  });
  $('#checkCancel').addEventListener('click', () => {
    if (S.playing) stop();
    checkupEnd();
    setStatus('Check-up cancelled.');
  });
}
