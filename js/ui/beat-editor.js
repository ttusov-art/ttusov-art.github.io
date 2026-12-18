// The Beats row under the editor: finding the beat, Tap tempo, BPM, beat 1 and tempo sections; and the tempo menu.
import { S, $ } from '../state.js';
import { curSongName } from './open-song.js';
import { paintSetup } from './setup-guide.js';
import { spdPaint } from './speed.js';
import { play } from './player.js';
import { songTime } from '../time.js';
import { draw } from './graph.js';
import { fmtT, fmtT1 } from '../lib/format.js';
import { detectBeatGrid } from '../lib/beats.js';
import { beatSegs, segAt, curT, gridAt, beatsPerBar } from '../beat.js';
import { setStatus } from './messages.js';
import { saveSoon } from './edits.js';
import { unpubMark } from './unpublished.js';
import { renderLyrics } from './lyric-editor.js';

function saveBeat() {
  if (S.cur.libId == null) return;
  const beat = S.beat ? { ...S.beat, changes: (S.beat.changes || []).map((c) => ({ ...c })) } : null;
  if (beat && !beat.changes.length) delete beat.changes;
  saveSoon(S.cur.libId, { beat });
}
function tempoSummary() {
  const a = beatSegs();
  if (a.length < 2) return '';
  return a.map((s, i) => (i ? 'from ' + fmtT(s.t0) + ' ' : '') + Math.round(s.ref.bpm * 10) / 10 + ' BPM').join(', ');
}
S.segShown = -1;
S.ncShown = -1;
// the tempo picker in beats per minute (from the song's beat grid); without a beat grid it shows percent
const TEMPO_RATES = [0.5, 0.55, 0.6, 0.65, 0.7, 0.75, 0.8, 0.85, 0.9, 0.95, 1, 1.05, 1.1, 1.15, 1.2];
export function paintTempo() {
  const sel = $('#tempo');
  if (!sel) return;
  spdPaint();
  const bpm = S.beat && S.beat.bpm > 0 ? S.beat.bpm : null,
    cur = S.rate || 1,
    key = (bpm || 0) + '|' + cur;
  if (sel._key === key) return;
  sel._key = key;
  const rates = TEMPO_RATES.includes(cur) ? TEMPO_RATES : TEMPO_RATES.concat([cur]).sort((a, b) => a - b);
  sel.innerHTML = rates
    .map(
      (r) =>
        '<option value="' +
        r +
        '"' +
        (r === cur ? ' selected' : '') +
        ' data-s="' +
        (bpm ? Math.round(bpm * r) + ' BPM' : 'Tempo ' + Math.round(r * 100) + '%') +
        '" data-l="' +
        (bpm
          ? Math.round(bpm * r) + ' BPM' + (r === 1 ? ' · original' : '')
          : Math.round(r * 100) + '%' + (r === 1 ? ' · original' : '')) +
        '">' +
        (bpm ? Math.round(bpm * r) + ' BPM' : 'Tempo ' + Math.round(r * 100) + '%') +
        '</option>',
    )
    .join('');
  sel.title = bpm
    ? 'Tempo: the song is ' + Math.round(bpm) + ' BPM; pick a slower or faster tempo (the pitch stays the same)'
    : 'Tempo: slower or faster (the pitch stays the same)';
}
export function renderBeatInfo(msg) {
  setTimeout(paintTempo, 0);
  if (document.getElementById('lyrList')) renderLyrics(false);
  const inp = $('#bpmIn'),
    has = !!S.beat,
    s = has ? segAt(curT()) : null;
  S.segShown = s ? s.i : -1;
  ['bShiftL', 'bShiftR', 'bHalf', 'bDouble', 'bOne', 'bBpb', 'bTempo'].forEach((id) => ($('#' + id).disabled = !has));
  $('#bBpb').value = String(beatsPerBar());
  const nc = has ? nearChange(curT()) : null;
  S.ncShown = nc ? nc.i : -1;
  $('#bTempoMove').hidden = $('#bTempoDel').hidden = !nc;
  if (has && document.activeElement !== inp) inp.value = s.ref.bpm.toFixed(1);
  if (!has) inp.value = '';
  const sum = tempoSummary();
  $('#beatInfo').textContent =
    msg ||
    (has
      ? sum
        ? sum +
          (S.beat.auto ? ' (found from the ' + (S.beat.from || 'backing') + ')' : '') +
          '. The tempo box shows the section at the playhead.'
        : S.beat.auto
          ? 'found from the ' + (S.beat.from || 'backing')
          : 'adjusted by you'
      : 'no beat grid yet');
}
export function beatSegCheck() {
  if (S.beat && S.beat.changes && S.beat.changes.length) {
    const t = curT(),
      n = nearChange(t);
    if (segAt(t).i !== S.segShown || (n ? n.i : -1) !== S.ncShown) renderBeatInfo();
  } else if (S.ncShown >= 0) renderBeatInfo();
}
export async function scheduleBeatDetect(force) {
  if (S.beat && !force) {
    renderBeatInfo();
    draw();
    return;
  }
  const src = S.backBuf || S.guideBuf;
  if (!src) {
    renderBeatInfo();
    return;
  }
  const tok = ++S.beatTok;
  renderBeatInfo('finding the beat…');
  try {
    const len = Math.ceil(src.duration * 11025),
      oc = new OfflineAudioContext(1, len, 11025);
    const s = oc.createBufferSource();
    s.buffer = src;
    s.connect(oc.destination);
    s.start();
    const x = (await oc.startRendering()).getChannelData(0);
    const r = await detectBeatGrid(x, 11025, (p) => {
      if (tok === S.beatTok) renderBeatInfo('finding the beat… ' + Math.round(p * 100) + '%');
    });
    if (tok !== S.beatTok) return;
    if (!r) {
      S.beat = null;
      renderBeatInfo('song too short to find a beat');
      return;
    }
    S.beat = {
      bpm: Math.round(r.bpm * 100) / 100,
      offset: r.offset,
      auto: true,
      from: S.backBuf ? 'backing' : 'guide voice',
    };
    if (r.changes && r.changes.length) {
      S.beat.changes = r.changes.map((c) => ({ t: c.t, bpm: Math.round(c.bpm * 100) / 100, bar: null }));
      setStatus(
        'The tempo changes in this song: ' +
          tempoSummary() +
          '. Check the start of each new tempo (the marked line) and move it with “Move tempo change here” if needed.',
      );
    }
    saveBeat();
    renderBeatInfo();
    draw();
  } catch (e) {
    if (tok === S.beatTok) renderBeatInfo('could not find a beat');
  }
}
// tap tempo: tap along with the beat while the song plays; the grid of the tempo section you tap in follows the taps (least-squares fit)
S.tapT = null;
export function tapTempo() {
  if (S.review) return;
  if (!S.playing) {
    play();
    S.tapT = { times: [], last: 0 };
    setStatus('Tap along with the beat (at least 4 taps). Start on beat 1 if you can.');
    return;
  }
  const now = performance.now(),
    t = songTime() - ((S.ctx && S.ctx.outputLatency) || 0) * S.rate;
  if (!S.tapT || now - S.tapT.last > 2500) S.tapT = { times: [], last: 0 };
  S.tapT.times.push(t);
  S.tapT.last = now;
  const T = S.tapT.times,
    n = T.length;
  $('#bTap').textContent = 'Tap (' + n + ')';
  clearTimeout(S.tapT.timer);
  S.tapT.timer = setTimeout(() => {
    $('#bTap').textContent = 'Tap tempo';
  }, 2600);
  if (n < 4) {
    setStatus('Keep tapping… ' + n + ' of at least 4.');
    return;
  }
  // fit t = a + i·P over the taps (drop the first tap if it is far off the rest)
  let xs = T.map((_, i) => i),
    ys = T.slice();
  const fit = (xs, ys) => {
    const m = xs.length,
      mx = xs.reduce((a, b) => a + b) / m,
      my = ys.reduce((a, b) => a + b) / m;
    let sxy = 0,
      sxx = 0;
    for (let i = 0; i < m; i++) {
      sxy += (xs[i] - mx) * (ys[i] - my);
      sxx += (xs[i] - mx) ** 2;
    }
    const P = sxy / sxx;
    return { P, a: my - P * mx };
  };
  let f = fit(xs, ys);
  if (n >= 5 && Math.abs(ys[0] - f.a) > f.P * 0.25) {
    xs = xs.slice(1);
    ys = ys.slice(1);
    f = fit(xs, ys);
  }
  const bpm = 60 / f.P;
  if (!(bpm >= 30 && bpm <= 240)) {
    setStatus('That tempo is out of range; tap again on every beat.', true);
    return;
  }
  const first = f.a,
    off = ((first % f.P) + f.P) % f.P,
    firstTap = S.tapT.times.length === 4;
  if (!S.beat) {
    S.beat = { bpm, offset: off, auto: false, bar: first };
  } else {
    const s = segAt(T[0]);
    if (s.i === 0) {
      S.beat.bpm = bpm;
      S.beat.offset = off;
      if (firstTap || S.beat.bar == null) S.beat.bar = first;
    } else {
      const c = s.ref,
        k = Math.round((c.t - first) / f.P);
      let nt = first + k * f.P;
      const lo = s.i > 1 ? beatSegs()[s.i - 1].t0 + 1 : 1,
        hi = s.t1 - 1;
      if (nt < lo) nt += f.P * Math.ceil((lo - nt) / f.P);
      if (nt < hi) c.t = nt;
      c.bpm = bpm;
      if (firstTap || c.bar == null) c.bar = first;
    }
  }
  beatEdited();
  setStatus(
    'Tap tempo: ' +
      bpm.toFixed(1) +
      ' BPM from ' +
      n +
      ' taps. Keep tapping to refine it. Your first tap counts as beat 1 (change it with Beat 1 here).',
  );
}
export function markBeatOne() {
  if (!S.beat) {
    setStatus('This song has no beat grid yet: Detect it or use Tap tempo first.', true);
    return;
  }
  const t = curT(),
    s = segAt(t),
    k = Math.round((t - s.off) / s.P);
  s.ref.bar = s.off + k * s.P;
  S.beat.bpb = beatsPerBar();
  beatEdited();
  beatOneConfirm(s.ref.bar);
  setStatus(
    'Beat 1 set at ' +
      fmtT1(s.ref.bar) +
      '. Bars of ' +
      beatsPerBar() +
      ' beats run from here' +
      (S.beat.changes && S.beat.changes.length ? ' through this tempo section.' : ' through the song.'),
  );
}
function beatEdited() {
  if (!S.beat) return;
  S.beat.auto = false;
  S.beatTok++; // a search still running must not replace what you set
  saveBeat();
  if (S.cur.libId != null) unpubMark(S.curPart, curSongName(), 'tempo and beats');
  renderBeatInfo();
  draw();
  paintSetup();
}
function setBpm(bpm) {
  if (!S.beat || !(bpm >= 30 && bpm <= 240)) return;
  const now = curT(),
    s = segAt(now);
  if (s.i > 0) {
    s.ref.bpm = bpm;
    beatEdited();
    return;
  } // a later section keeps its first beat where it is
  const P = s.P,
    k = Math.round((now - S.beat.offset) / P),
    anchor = S.beat.offset + k * P,
    P2 = 60 / bpm; // keep the beat nearest the playhead in place
  S.beat.bpm = bpm;
  S.beat.offset = ((anchor % P2) + P2) % P2;
  beatEdited();
}
function shiftGrid(d) {
  if (!S.beat) return;
  const s = segAt(curT());
  if (s.i === 0) {
    const P = s.P;
    S.beat.offset = (((S.beat.offset + d) % P) + P) % P;
    if (S.beat.bar != null) S.beat.bar += d; // beat 1 moves along
  } else {
    const a = beatSegs(),
      lo = a[s.i - 1].t0 + 1,
      nt = s.ref.t + d;
    if (nt > lo && nt < s.t1 - 1) {
      s.ref.t = nt;
      if (s.ref.bar != null) s.ref.bar += d;
    }
  }
  beatEdited();
}
// tempo changes: start a new tempo at the playhead (on the nearest beat), move a section's start, or remove it
function addTempoChange() {
  if (!S.beat) {
    setStatus('Find the beat first (Detect or Tap tempo).', true);
    return;
  }
  const t = gridAt(curT(), 1),
    s = segAt(t),
    a = beatSegs();
  if (t < 2 || t > S.dur - 2 || a.some((x) => x.i > 0 && Math.abs(x.t0 - t) < 2)) {
    setStatus(
      'Put the playhead where the new tempo starts (not right at the start, the end or another tempo change).',
      true,
    );
    return;
  }
  (S.beat.changes = S.beat.changes || []).push({ t, bpm: Math.round(s.ref.bpm * 100) / 100, bar: null });
  S.beat.changes.sort((x, y) => x.t - y.t);
  beatEdited();
  setStatus(
    'New tempo from ' +
      fmtT1(t) +
      '. Now set it: play from here and use Tap tempo, or type the BPM. The grid before ' +
      fmtT1(t) +
      ' stays as it is.',
  );
}
function nearChange(t) {
  let b = null;
  for (const s of beatSegs())
    if (s.i && Math.abs(s.t0 - t) < 60 && (!b || Math.abs(s.t0 - t) < Math.abs(b.t0 - t))) b = s;
  return b;
} // the tempo change nearest the playhead (within a minute)
function moveTempoChange() {
  if (!S.beat) return;
  const now = curT(),
    s = nearChange(now);
  if (!s) return;
  const a = beatSegs();
  let nt = s.ref.t + Math.round((now - s.ref.t) / s.P) * s.P;
  const lo = a[s.i - 1].t0 + 2,
    hi = s.t1 - 2;
  if (nt <= lo || nt >= hi) {
    setStatus('That is too close to another tempo change.', true);
    return;
  }
  if (s.ref.bar != null) s.ref.bar += nt - s.ref.t;
  s.ref.t = nt;
  beatEdited();
  setStatus(Math.round(s.ref.bpm) + ' BPM now starts at ' + fmtT1(nt) + '.');
}
function removeTempoChange() {
  if (!S.beat) return;
  const s = nearChange(curT());
  if (!s) return;
  S.beat.changes = S.beat.changes.filter((c) => c !== s.ref);
  beatEdited();
  setStatus('Tempo change removed. The tempo before it now runs on.');
}
// a visible "done" on the Beat 1 buttons (the one in the beat row and the one in the set-up guide)
function beatOneConfirm(t) {
  const txt = '✓ Beat 1 set at ' + fmtT1(t);
  S.beatOneMsg = txt;
  document.querySelectorAll('#bOne,[data-beat1]').forEach((b) => {
    const old = b.dataset.lbl || b.textContent;
    b.dataset.lbl = old;
    b.textContent = txt;
    b.classList.add('confirmed');
    clearTimeout(b._t);
    b._t = setTimeout(() => {
      b.textContent = b.dataset.lbl;
      b.classList.remove('confirmed');
    }, 2500);
  });
  try {
    navigator.vibrate && navigator.vibrate(30);
  } catch (e) {}
}
// called once at the start
export function initBeatEditor() {
  $('#bpmIn').addEventListener('change', (e) => {
    const v = +e.target.value;
    if (!S.beat && v >= 30 && v <= 240) {
      S.beat = { bpm: v, offset: 0, auto: false };
      beatEdited();
    } else setBpm(v);
  });
  $('#bShiftL').addEventListener('click', () => shiftGrid(-0.02));
  $('#bShiftR').addEventListener('click', () => shiftGrid(0.02));
  $('#bTempo').addEventListener('click', addTempoChange);
  $('#bTempoMove').addEventListener('click', moveTempoChange);
  $('#bTempoDel').addEventListener('click', removeTempoChange);
  $('#bOne').addEventListener('click', markBeatOne);
  $('#bTap').addEventListener('pointerdown', (e) => {
    e.preventDefault();
    tapTempo();
  });
  $('#bTap').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      e.stopPropagation();
      tapTempo();
    }
  });
  $('#bTap').addEventListener(
    'touchstart',
    (e) => {
      if (e.cancelable) e.preventDefault();
    },
    { passive: false },
  );
  $('#bBpb').addEventListener('change', (e) => {
    if (!S.beat) return;
    S.beat.bpb = +e.target.value;
    beatEdited();
    setStatus('Bars of ' + S.beat.bpb + ' beats.');
  });
  $('#bHalf').addEventListener('click', () => {
    if (S.beat) setBpm(segAt(curT()).ref.bpm / 2);
  });
  $('#bDouble').addEventListener('click', () => {
    if (S.beat) setBpm(segAt(curT()).ref.bpm * 2);
  });
  $('#bDetect').addEventListener('click', () => {
    S.beat = null;
    scheduleBeatDetect(true);
  });
}
