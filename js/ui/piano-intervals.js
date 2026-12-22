// Interval practice in the piano: "Guess" (two notes are played, you tap the interval) and "Sing" (one note is played,
// you sing the other).
import { S, $ } from '../state.js';
import { FB } from '../target.js';
import { ensureCtx, keyVol, voiceOff, voiceOn } from '../sound.js';
import { micPitch, startMic, stopMic } from '../mic.js';
import { median, noteName } from '../lib/pitch.js';
import { scaleSpelling } from '../lib/music.js';

// from the piano, handed over by initIntervals: marks (repaint the keys), render (draw them again at their new height), the key, the middle of the voice and Back
let marks, render, key, voiceMid, back;

const INTS = [
  [1, 'minor 2nd', 'm2'],
  [2, 'major 2nd', 'M2'],
  [3, 'minor 3rd', 'm3'],
  [4, 'major 3rd', 'M3'],
  [5, 'perfect 4th', 'P4'],
  [6, 'tritone', 'TT'],
  [7, 'perfect 5th', 'P5'],
  [8, 'minor 6th', 'm6'],
  [9, 'major 6th', 'M6'],
  [10, 'minor 7th', 'm7'],
  [11, 'major 7th', 'M7'],
  [12, 'octave', 'P8'],
];
export const INT = {
  mode: 'guess',
  set: 'basic',
  dir: 'up',
  q: null,
  score: 0,
  n: 0,
  miss: [],
  cue: null,
  raf: 0,
  micOwn: false,
  voices: [],
};
function intPool() {
  return INT.set === 'basic'
    ? INTS.filter((x) => [2, 4, 5, 7, 12].includes(x[0]))
    : INT.set === 'more'
      ? INTS.filter((x) => [2, 3, 4, 5, 7, 9, 12].includes(x[0]))
      : INTS;
}
function intRange() {
  const mid = voiceMid();
  return [Math.round(mid - 7), Math.round(mid + 7)];
}
function intNew(fromMiss) {
  const pool = intPool();
  let it = fromMiss && INT.miss.length ? INT.miss.shift() : pool[Math.floor(Math.random() * pool.length)];
  const dn = INT.dir === 'down' || (INT.dir === 'both' && Math.random() < 0.5),
    [lo, hi] = intRange();
  let r = lo + Math.floor(Math.random() * (hi - lo + 1));
  const t = r + (dn ? -it[0] : it[0]);
  INT.q = { it, root: r, target: t, dn, answered: false };
}
function intPlay(both) {
  const q = INT.q;
  if (!q) return;
  INT.voices.forEach((v) => voiceOff(v, true));
  INT.voices = [];
  const c = ensureCtx(),
    t = c.currentTime + 0.05;
  const a = voiceOn(q.root, S.keySound, S.limiter, keyVol(), t);
  voiceOff(a, false, t + 0.9);
  INT.voices.push(a);
  if (both) {
    const b = voiceOn(q.target, S.keySound, S.limiter, keyVol(), t + 0.95);
    voiceOff(b, false, t + 2);
    INT.voices.push(b);
  }
}
export function intStop() {
  cancelAnimationFrame(INT.raf);
  INT.raf = 0;
  INT.voices.forEach((v) => voiceOff(v, true));
  INT.voices = [];
  INT.cue = null;
  if (INT.micOwn) {
    stopMic();
    INT.micOwn = false;
  }
}
export function intOpen(on) {
  const el = $('#pnoInt');
  if (on == null) on = el.hidden;
  el.hidden = !on;
  $('#pnoInts').classList.toggle('on', on);
  $('#pnoInts').setAttribute('aria-pressed', String(on));
  if (!on) {
    intStop();
    render();
    return;
  }
  intRender();
  render();
}
function intRender() {
  const el = $('#pnoInt'),
    q = INT.q,
    nm = (x) => x[1].replace(/^./, (c) => c.toUpperCase());
  const opts = (v, list) =>
    list.map(([k, l]) => '<option value="' + k + '"' + (v === k ? ' selected' : '') + '>' + l + '</option>').join('');
  let h =
    '<div class="tabs"><button type="button" data-im="guess" class="' +
    (INT.mode === 'guess' ? 'sel' : '') +
    '">Guess</button><button type="button" data-im="sing" class="' +
    (INT.mode === 'sing' ? 'sel' : '') +
    '">Sing</button>' +
    '<select id="intSet" class="sel" aria-label="Which intervals">' +
    opts(INT.set, [
      ['basic', '5 intervals'],
      ['more', '7 intervals'],
      ['all', 'All 12'],
    ]) +
    '</select>' +
    '<select id="intDir" class="sel" aria-label="Direction">' +
    opts(INT.dir, [
      ['up', 'Upwards'],
      ['down', 'Downwards'],
      ['both', 'Both ways'],
    ]) +
    '</select>' +
    '<span class="small" style="flex:1">' +
    (INT.n ? INT.score + ' of ' + INT.n + ' right' : '') +
    '</span><button type="button" id="intClose" aria-label="Close interval practice">✕</button></div>';
  if (INT.mode === 'guess') {
    if (!q)
      h +=
        '<div class="row"><span>Two notes are played: tap which interval it was.</span><button type="button" class="primary" id="intGo">Start</button></div>';
    else {
      h +=
        '<div class="row"><span class="q">' +
        (q.answered
          ? q.ok
            ? '✓ ' + nm(q.it)
            : 'It was a ' + q.it[1] + (q.dn ? ', down' : ', up')
          : 'Which interval?') +
        '</span><button type="button" id="intAgain">↻ Hear again</button>' +
        (q.answered ? '<button type="button" class="primary" id="intNext">Next</button>' : '') +
        '</div>';
      h +=
        '<div class="ans">' +
        intPool()
          .map((x) => {
            const cls = q.answered ? (x === q.it ? 'ok' : q.pick === x ? 'bad' : '') : '';
            return '<button type="button" data-ia="' + x[0] + '" class="' + cls + '">' + nm(x) + '</button>';
          })
          .join('') +
        '</div>';
      if (INT.miss.length && q.answered)
        h +=
          '<div class="row"><span class="small">To practise again: ' +
          [...new Set(INT.miss.map((x) => x[2]))].join(', ') +
          '</span><button type="button" id="intMiss">Practise the misses</button></div>';
    }
  } else {
    if (!q)
      h +=
        '<div class="row"><span>One note is played, then you sing the interval. Uses the microphone.</span><button type="button" class="primary" id="intGo">Start</button></div>';
    else {
      const sp = scaleSpelling(key()),
        name = (m) => (sp[((m % 12) + 12) % 12] || noteName(m).replace(/\d+$/, '')) + (Math.floor(m / 12) - 1);
      h +=
        '<div class="row"><span class="q">' +
        (q.done ? '✓ Well sung: ' : q.gave ? 'This is it: ' : 'Sing a ') +
        q.it[1] +
        ' ' +
        (q.dn ? 'down' : 'up') +
        (q.done || q.gave ? ' (' + name(q.target) + ')' : '') +
        '</span><button type="button" id="intAgain">↻ First note</button><button type="button" id="intShow">Hear the answer</button><button type="button" class="' +
        (q.done || q.gave ? 'primary' : '') +
        '" id="intNext">Next</button></div>' +
        '<div class="pno-meter" aria-hidden="true"><div class="zone" id="intZone"></div><div class="mid"></div><div class="nd" id="intNd" style="left:50%;opacity:.25"></div><div class="hold" id="intHold"></div></div><span class="small" id="intSay">Start from ' +
        name(q.root) +
        '. Sing and hold the note: the dot goes to the middle when you are on it.</span>';
    }
  }
  el.innerHTML = h;
  el.querySelectorAll('[data-im]').forEach((b) =>
    b.addEventListener('click', () => {
      intStop();
      INT.mode = b.dataset.im;
      INT.q = null;
      INT.score = 0;
      INT.n = 0;
      INT.miss = [];
      intRender();
      marks();
    }),
  );
  el.querySelector('#intSet').addEventListener('change', (e) => {
    INT.set = e.target.value;
    INT.q = null;
    intStop();
    intRender();
  });
  el.querySelector('#intDir').addEventListener('change', (e) => {
    INT.dir = e.target.value;
    INT.q = null;
    intStop();
    intRender();
  });
  el.querySelector('#intClose').addEventListener('click', () => back());
  const go = el.querySelector('#intGo');
  if (go) go.addEventListener('click', () => intAsk());
  const nx = el.querySelector('#intNext');
  if (nx) nx.addEventListener('click', () => intAsk());
  const ms = el.querySelector('#intMiss');
  if (ms) ms.addEventListener('click', () => intAsk(true));
  const ag = el.querySelector('#intAgain');
  if (ag) ag.addEventListener('click', () => intPlay(INT.mode === 'guess'));
  const sh = el.querySelector('#intShow');
  if (sh)
    sh.addEventListener('click', () => {
      INT.q.gave = true;
      intPlay(true);
      INT.cue = new Set([INT.q.root, INT.q.target]);
      marks();
      intRender();
    });
  el.querySelectorAll('[data-ia]').forEach((b) => b.addEventListener('click', () => intAnswer(+b.dataset.ia)));
}
const closed = () => $('#pnoView').hidden || $('#pnoInt').hidden;
async function intAsk(fromMiss) {
  intStop();
  intNew(fromMiss);
  marks();
  intRender();
  if (INT.mode === 'guess') {
    intPlay(true);
    return;
  }
  if (!S.mic) {
    const ok = await startMic();
    if (ok && closed()) {
      stopMic(); // the piano was closed while the browser asked for the microphone
      return;
    }
    if (!ok) {
      $('#intSay').textContent = 'The microphone could not be opened.';
      return;
    }
    INT.micOwn = true;
  }
  intPlay(false);
  intListen();
}
function intAnswer(n) {
  const q = INT.q;
  if (!q || q.answered) return;
  q.answered = true;
  q.pick = INTS.find((x) => x[0] === n);
  q.ok = n === q.it[0];
  INT.n++;
  if (q.ok) INT.score++;
  else INT.miss.push(q.it);
  INT.cue = new Set([q.root, q.target]);
  marks();
  intRender();
  if (q.ok)
    setTimeout(() => {
      if (INT.q === q && !closed()) intAsk();
    }, 1300);
}
// singing: the dot shows how far you are from the note (±2 semitones across the bar); hold it in the green zone for 0.7 s
function intListen() {
  const q = INT.q,
    t0 = performance.now() + 900;
  let held = 0,
    last = performance.now();
  const hist = [],
    tol = Math.max(35, FB().good);
  const z = $('#intZone');
  if (z) {
    const w = (tol / 200) * 50;
    z.style.left = 50 - w + '%';
    z.style.width = 2 * w + '%';
  }
  const tick = () => {
    if (INT.q !== q || q.done || q.gave) {
      return;
    }
    INT.raf = requestAnimationFrame(tick);
    const now = performance.now(),
      dt = (now - last) / 1000;
    last = now;
    if (now < t0) return;
    let m = S.mic ? micPitch(q.target) : NaN;
    hist.push(m);
    if (hist.length > 5) hist.shift();
    const ok = hist.filter((x) => !isNaN(x));
    m = ok.length >= 3 ? median(ok) : NaN;
    const nd = $('#intNd'),
      hd = $('#intHold'),
      say = $('#intSay');
    if (!nd) return;
    if (isNaN(m)) {
      nd.style.opacity = '.25';
      held = Math.max(0, held - dt);
    } else {
      const c = (m - q.target) * 100;
      let cw = c;
      while (cw > 600) cw -= 1200;
      while (cw < -600) cw += 1200; // the right note in another octave counts too
      const on = Math.abs(cw) <= tol,
        cd = on ? cw : c;
      nd.style.opacity = '1';
      nd.style.left = Math.max(2, Math.min(98, 50 + cd / 4)) + '%';
      held = on ? held + dt : Math.max(0, held - dt * 2);
      say.textContent = on
        ? 'Yes, hold it…'
        : (c < 0 ? 'Higher' : 'Lower') +
          (Math.abs(c) > 150 ? ' (about ' + Math.round(Math.abs(c) / 100) + ' semitones)' : ', a little');
    }
    hd.style.width = Math.min(100, (held / 0.7) * 100) + '%';
    if (held >= 0.7) {
      q.done = true;
      INT.n++;
      INT.score++;
      INT.cue = new Set([q.root, q.target]);
      marks();
      intRender();
    } else if (now - t0 > 12000) {
      q.gave = true;
      INT.n++;
      INT.miss.push(q.it);
      intPlay(true);
      INT.cue = new Set([q.root, q.target]);
      marks();
      intRender();
    }
  };
  INT.raf = requestAnimationFrame(tick);
}

export function initIntervals(piano) {
  ({ marks, render, key, voiceMid, back } = piano);
  $('#pnoInts').addEventListener('click', () => intOpen());
}
