// The report after a check-up (or after any run): the sections to work on, in words, with Listen, Loop and Save as practice
// list; what was remembered last time; and the colours in the lyrics sheet.
import { bookmarks, practiceLists, saveBookmarks, savePracticeLists, setCurrentList } from '../bookmarks.js';
import { S, $ } from '../state.js';
import { curSongName } from './open-song.js';
import { readJSON, saveJSON } from '../prefs.js';
import { FB } from '../target.js';
import { gradeOf, judge } from '../judge.js';
import { esc, fmtT } from '../lib/format.js';
import { newSugId } from '../inbox.js';
import { setStatus } from './messages.js';
import { seek, stop } from './player.js';
import { loopStart, updateLoopUI } from './loop.js';
import { CHOIR, ofThisSong, reviewTake } from './takes.js';
import { songSections } from './sheet.js';
import { recordingsOf } from './sessions.js';
import { foldButton, numbersHome } from './run-numbers.js';

// ----- earlier check-ups of this song (the last 6): [{ at, a, b, solid, total, full, ph: [{ t, e, s: score }] }] -----
const HISTORY = 'pc-checkups';
const songKey = () => S.curUid || (S.cur && S.cur.libId != null ? 'id' + S.cur.libId : '');
const allHistory = () => readJSON(HISTORY, {});
const history = () => allHistory()[songKey()] || [];
function remember(run) {
  const key = songKey();
  if (!key) return;
  saveJSON(HISTORY, { ...allHistory(), [key]: [...history(), run].slice(-6) }, 'this check-up’s result');
}

// ----- the report -----
const short = (t, max) => '“' + esc(t.length > max ? t.slice(0, max - 2) + '…' : t) + '”';
const span = (x) => fmtT(x.a) + '–' + fmtT(x.b);
const button = (name, i, label) => `<button type="button" data-ck-${name}="${i}">${label}</button>`;

// a, b: the stretch that was sung; full: a check-up, not just any run
export function checkReport(a, b, full) {
  const box = $('#anaBox'),
    parts = judge(a, b, songSections()),
    heard = parts.filter((x) => x.cover >= 0.15);
  numbersHome(); // before the old report goes, the numbers may be inside it
  box.hidden = false;
  $('#result').hidden = false;
  if (!heard.length || (heard.length < 2 && heard[0].b - heard[0].a < 8)) {
    box.innerHTML =
      '<p class="small">Too little singing to judge. Sing along with the microphone on (at least a few lines), then try again.</p>';
    return;
  }
  const solid = FB().solid,
    weak = heard
      .filter((x) => x.score < solid)
      .sort((x, y) => x.score - y.score)
      .slice(0, 3);
  const run = {
    at: Date.now(),
    a,
    b,
    solid: heard.filter((x) => x.score >= solid).length,
    total: heard.length,
    full: !!full,
    ph: heard.map((x) => ({ t: +x.a.toFixed(2), e: +x.b.toFixed(2), s: +x.score.toFixed(2) })),
  };
  const prev = history().findLast((r) => r.a < b && r.b > a);
  // was this section weak last time?
  const weakBefore = (x) => {
    const was = prev && prev.ph.find((p) => Math.abs(p.t - x.a) < 0.3);
    return !!was && was.s < solid;
  };
  const better = heard.filter((x) => x.score >= solid && weakBefore(x)).slice(0, 3);
  $('#resultText').hidden = true; // the words first; the numbers on request
  $('#result h2').textContent = 'Check-up'; // the only report here since 3.2.31 (Last run went into the recordings)
  box.innerHTML =
    headHtml(run, prev, parts.length - heard.length) +
    (better.length
      ? `<p class="small ana-prog">✓ Better than last time: ${better.map((x) => short(x.text, 28)).join(', ')}.</p>`
      : '') +
    (weak.length
      ? `<p class="small">Work on ${weak.length > 1 ? 'these ' + weak.length : 'this one'}:</p>` +
        weak.map((x, i) => weakHtml(x, i, weakBefore(x))).join('') +
        '<div class="row"><button type="button" class="primary" id="ckSave">Save as practice list</button><span class="small">Bookmarks for these sections, ready in Practise bookmarks.</span></div>' +
        '<p class="small">Loop a section and practise it: this report stays here (quick practice runs don’t replace it) until you close it or do a new check-up.</p><p class="small ana-prog" id="ckPractice" hidden></p>'
      : '<div class="ana-item good"><b>✓ Every section was solid</b><span class="small">Try it without the guide voice (Voice off), or a little faster.</span></div>') +
    '<button type="button" class="link-btn" id="ckNums" aria-expanded="false">Show the numbers</button><div id="ckNumsBox"></div>';
  wireReport(box, weak);
  S.ckKeep = true; // the report stays while you practise, with the recordings it refers to
  S.ckTakes = S.takes.flatMap(recordingsOf);
  remember(run);
  setTimeout(() => $('#result').scrollIntoView({ behavior: 'smooth', block: 'start' }), 100);
}
const percent = (run) => Math.round((100 * run.solid) / Math.max(1, run.total));
function headHtml(run, prev, unheard) {
  const now = percent(run),
    many = (n) => (n > 1 ? 's' : ''),
    mood = now >= 85 ? 'Great run' : now >= 65 ? 'Good run' : now >= 45 ? 'Getting there' : 'A tough one';
  return (
    `<div class="ck-head"><div class="ck-top"><b>${mood}: ${run.solid} of ${run.total} section${many(run.total)} solid.</b><button type="button" class="link-btn" id="ckClose">Close</button></div>` +
    (unheard
      ? `<span class="small">${unheard} section${many(unheard)} not heard (not sung, or too quiet) ${unheard > 1 ? 'are' : 'is'} left out.</span>`
      : '') +
    (prev
      ? `<span class="small ana-prog">Last check-up (${new Date(prev.at).toLocaleDateString()}): ${percent(prev)}% → now ${now}%${now > percent(prev) ? ' ✓' : ''}</span>`
      : '') +
    '</div>'
  );
}
function weakHtml(x, i, before) {
  const why = x.why.length ? x.why.join('; ').replace(/^./, (c) => c.toUpperCase()) + '.' : 'A little unsure overall.';
  return (
    `<div class="ana-item ck-item tl-${gradeOf(x.score)}"><b>${i + 1}. ${esc(x.text)} <span class="small">${span(x)}</span></b><span>${esc(why)}</span>` +
    (x.hard ? `<span class="small">Hardest line: ${short(x.hard.text, 34)} (${fmtT(x.hard.a)})</span>` : '') +
    (before ? '<span class="small">Also weak last time.</span>' : '') +
    '<div class="row">' +
    button('l', i, '▶ Listen') +
    button('o', i, 'Loop it') +
    (x.hard ? button('h', i, 'Loop the hardest line') : '') +
    '</div></div>'
  );
}
function wireReport(box, weak) {
  const each = (name, run) =>
    box
      .querySelectorAll(`[data-ck-${name}]`)
      .forEach((b) => b.addEventListener('click', () => run(weak[+b.getAttribute('data-ck-' + name)])));
  each('l', listen);
  each('o', (x) => loopPart(x, x.text + ' (' + span(x) + ')'));
  each('h', (x) => loopPart(x.hard, span(x.hard)));
  const save = box.querySelector('#ckSave');
  if (save) save.addEventListener('click', () => savePractice(weak, save));
  box.querySelector('#ckClose').addEventListener('click', () => {
    S.ckKeep = false;
    S.ckTakes = null; // recordings are big
    $('#result').hidden = true;
    setStatus('Report closed.');
  });
  const numbers = $('#resultText');
  foldButton(
    box.querySelector('#ckNums'),
    () => !numbers.hidden,
    () => {
      box.querySelector('#ckNumsBox').append(numbers);
      const [link, nums] = ['#rNumsBtn', '#rNums'].map((s) => numbers.querySelector(s));
      if (link) link.hidden = true;
      if (nums) nums.hidden = false;
      numbers.hidden = !numbers.hidden;
    },
  );
}
function loopPart(x, name) {
  if (S.playing) stop();
  S.loop.a = x.a;
  S.loop.b = Math.min(S.dur, x.b);
  S.loop.on = true;
  $('#loopOn').checked = true;
  S.passes = [];
  S.tPasses = [];
  S.ghost = [];
  updateLoopUI();
  seek(loopStart());
  setStatus('Looping ' + name + '. Press Play.');
  window.scrollTo({ top: 0, behavior: 'smooth' });
}
// your recording of a section, with the part's voice and the backing. First the check-up's own recording, not a later loop
function listen(x) {
  const covers = (k) => ofThisSong(k) && k.song0 <= x.a + 0.2 && k.song1 >= x.a + 0.5,
    k = (S.ckTakes || []).findLast(covers) || S.takes.flatMap(recordingsOf).findLast(covers);
  if (!k) {
    setStatus('No recording of this phrase: sing it in Practise with the microphone on to listen back.', true);
    return;
  }
  reviewTake(k, CHOIR, Math.max(0, (x.a - k.song0) / k.rate - 0.6), Math.min(k.song1, x.b + 0.4));
}
function savePractice(weak, btn) {
  if (!S.cur || S.cur.libId == null) return;
  const song = curSongName(),
    day = new Date().toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
  const marks = weak.map((x) => ({
    id: newSugId(),
    uid: S.curUid || '',
    libId: S.cur.libId,
    song,
    name: x.text + ' ' + fmtT(x.a),
    a: +x.a.toFixed(2),
    b: +Math.min(S.dur, x.b).toFixed(2),
    rate: 1,
    created: Date.now(),
  }));
  const list = {
    id: newSugId(),
    name: 'Check-up ' + day + ' · ' + song,
    def: 3, // repeats
    gap: 2, // seconds between two bookmarks
    items: marks.map(({ id }) => ({ id, rep: null })),
  };
  saveBookmarks([...bookmarks(), ...marks]);
  savePracticeLists([...practiceLists(), list]);
  setCurrentList(list.id);
  btn.disabled = true;
  btn.textContent = '✓ Saved';
  setStatus(
    'Saved ' +
      marks.length +
      ' bookmarks and the practice list “' +
      list.name +
      '”. Open it from the bookmark ribbon: ▶ Practise bookmarks.',
  );
}
// practising under an open report: just the loop passes, as a small line
export function checkPracticeLine() {
  const el = $('#ckPractice');
  if (!el || !S.passes.length) return;
  el.textContent = 'Practice loops (on pitch): ' + S.passes.slice(-6).join('% · ') + '%';
  el.hidden = false;
}

// the lyrics sheet: each line of your part coloured by the last check-up (green solid, yellow nearly, red to work on)
export function sheetColours() {
  const last = history().pop();
  document.querySelectorAll('#sheetTable td.tap').forEach((td) => {
    td.classList.remove('tl-good', 'tl-ok', 'tl-weak');
    const a = +td.dataset.a,
      b = Math.max(+td.dataset.b, a + 0.5);
    const hits = last ? last.ph.filter((x) => x.t < b - 0.05 && (x.e != null ? x.e : x.t + 0.5) > a + 0.05) : [];
    if (hits.length) td.classList.add('tl-' + gradeOf(Math.min(...hits.map((x) => x.s))));
  });
}
