// One entry in Your recordings for a whole practice session (3.2.47, Tõnis's wish): a bookmark playthrough, bookmarks in a
// row, or a loop that goes round. All repeats count in the numbers; the sound is kept of each bookmark's last repeat only.
// Such an entry stands in S.takes between the other takes: { no, kind: 'Practice' or 'Loop', parts } (see js/lib/session.js).
// Recording itself, and playing: takes.js.
import { S } from '../state.js';
import { FB, busyAt, centsDiff, grade, tgNear } from '../target.js';
import { esc, fmtT } from '../lib/format.js';
import { repeats, replacesLast, shares, together } from '../lib/session.js';
import { loopActive } from './loop.js';
import { MIN_GRADED, WORD, gradeOf, pitchLine, summaryRow, timingLine } from './take-insights.js';
import { delayAdvice } from './run-numbers.js';

const many = (n, word) => n + ' ' + word + (n === 1 ? '' : 's');
const percent = (share) => Math.round(share * 100) + '%';

// ----- which session a run belongs to -----
let loopRun = null; // the loop that is going round since Play
// asked when a recording starts; again: the loop comes round. null = an ordinary take
export function sessionNow(again) {
  if (!again) loopRun = null;
  if (S.check) return null; // a check-up has its own report
  const P = S.prac,
    { a, b } = S.loop;
  if (P) {
    const { bm } = P.items[P.i];
    P.sung = P.sung || { kind: 'Practice' }; // pausing does not end the session
    return { run: P.sung, id: bm.id, name: '★ ' + bm.name, a, b };
  }
  if (!loopActive()) return null;
  const id = a + '-' + b;
  if (!loopRun || loopRun.id !== id) loopRun = { kind: 'Loop', id };
  return { run: loopRun, id, name: 'Loop', a, b };
}
// did this recording go through the whole passage? (in song time as it played, so without the delay)
export function sungWhole(k) {
  const late = k.delay * k.rate;
  return k.song0 + late <= k.session.a + 0.2 && k.song1 + late >= k.session.b - 0.2;
}

// ----- a repeat is finished: take = its recording, rep = its numbers -----
// A loop sung once is an ordinary take; from its second round on, that take becomes the session. Gives what is new in S.takes
export function addRepeat({ run, id, name, a, b }, take, rep, longEnough) {
  if (run.kind === 'Loop' && !run.entry && !run.first) {
    run.first = { take, rep };
    if (longEnough) {
      take.no = ++S.takeNo;
      S.takes.push(take);
    }
    return take;
  }
  if (!run.entry) {
    const first = run.first,
      at = first ? S.takes.indexOf(first.take) : -1;
    run.entry = { no: at >= 0 ? first.take.no : ++S.takeNo, kind: run.kind, parts: [] };
    if (at >= 0) S.takes[at] = run.entry;
    else S.takes.push(run.entry);
    if (first) put(run.entry, { id, name, a, b }, first.take, first.rep);
  }
  put(run.entry, { id, name, a, b }, take, rep);
  return run.entry;
}
function put(entry, { id, name, a, b }, take, rep) {
  let part = entry.parts.find((p) => p.id === id);
  if (!part) {
    part = { id, name, song: take.song, part: take.part, reps: [], last: null };
    entry.parts.push(part);
  }
  part.a = a; // the loop may have been moved meanwhile
  part.b = b;
  const looking = part.last && part.last === S.study; // open on the graph right now: it stays
  if (!looking && replacesLast(part, rep)) {
    take.name = name + ', last repeat';
    part.last = take;
  }
  part.reps.push(rep);
}

// ----- takes and sessions alike -----
export const recordingsOf = (k) => (k.parts ? k.parts.map((p) => p.last).filter(Boolean) : [k]);
// Delay compensation changed: your voice moves, and is graded again when its song is open
export function moveRepeat(rep, delay, here) {
  const shift = (rep.delay - delay) * rep.rate;
  if (Math.abs(shift) < 1e-6) return;
  rep.delay = delay;
  for (const x of rep.g) {
    x.t += shift;
    if (!here) continue;
    const target = tgNear(x.t, x.m);
    x.d = isNaN(target) ? NaN : centsDiff(x.m, target);
    x.note = Math.round(target);
    x.good = !isNaN(target) && grade(x.d, busyAt(x.t) ? FB().busy : 1) === 'good';
  }
  for (const x of rep.tim) if (x.off != null) x.off += shift;
}

// ----- on the screen -----
// the line in the list: how much you practised, and how it went in all
export function sessionFacts(k) {
  const n = k.parts.reduce((sum, p) => sum + repeats(p), 0),
    { g } = together(k.parts),
    facts = [k.kind === 'Loop' ? fmtT(k.parts[0].a) + '–' + fmtT(k.parts[0].b) : many(k.parts.length, 'bookmark'), many(n, 'repeat')];
  if (g.length >= MIN_GRADED) facts.push(percent(g.filter((x) => x.good).length / g.length) + ' on pitch');
  return facts.join(' · ');
}
// under the open session: all of it in two lines, then each bookmark from its first to its last repeat.
// listen(part) plays its last repeat; isHere(part): its song is open
export function sessionBox(k, { listen, isHere }) {
  const box = document.createElement('div'),
    { g, tim } = together(k.parts);
  box.className = 'take-ins';
  if (g.length < MIN_GRADED) {
    box.innerHTML = '<span class="small">Too little singing in this session to say more. Sing along with the microphone on.</span>';
    return box;
  }
  const timing = timingLine(tim),
    list = document.createElement('div');
  box.innerHTML =
    '<div class="ins-rows">' +
    summaryRow('Pitch', pitchLine(g)) +
    (timing ? summaryRow('Timing', timing) : '') +
    '</div>' +
    delayAdvice(tim, k.parts.at(-1).reps.at(-1).rate);
  list.className = 'ins-secs';
  list.innerHTML = `<span class="small">${k.kind === 'Loop' ? 'Your loop' : 'By bookmark'}, on pitch from the first to the last repeat</span>`;
  list.append(...k.parts.map((p) => partRow(p, isHere(p), listen)));
  box.append(list);
  return box;
}
function partRow(p, here, listen) {
  const row = document.createElement('div'),
    s = shares(p),
    last = s.at(-1),
    gr = s.length ? gradeOf(last) : '',
    went = s.length > 1 ? percent(s[0]) + ' → ' + percent(last) : s.length ? percent(last) : 'not sung';
  row.className = 'ins-sec' + (gr ? ' g-' + gr : '');
  row.innerHTML =
    `<span class="ins-name">${esc(p.name)} <span class="small">${fmtT(p.a)}–${fmtT(p.b)} · ${many(repeats(p), 'repeat')}${here ? '' : ' · of “' + esc(p.song) + '”: open that song to listen'}</span>` +
    `<span class="ins-went">${went}</span></span><span class="ins-word">${gr ? WORD[gr] : ''}</span>`;
  if (!here || !p.last) return row;
  const b = document.createElement('button');
  b.type = 'button';
  b.textContent = '▶ Listen';
  b.title = 'Your last repeat: on the graph, and to listen to';
  b.setAttribute('aria-label', 'Listen to the last repeat of ' + p.name);
  b.addEventListener('click', () => listen(p));
  row.append(b);
  return row;
}
