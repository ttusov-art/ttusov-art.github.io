// The full-screen piano ("Bigger keys"): an overview strip to zoom and move the keys, the keys themselves, the sustain
// pedal and chord mode. The loop pedal and interval practice have their own files; this one opens and closes all three.
import { readText, save } from '../prefs.js';
import { S, $ } from '../state.js';
import { keyVol, voiceOff, voiceOn } from '../sound.js';
import { chordOf, keyName, scaleSpelling } from '../lib/music.js';
import { LP, initLoop, loopNoteOff, loopNoteOn, loopStop } from './piano-loop.js';
import { stop } from './player.js';
import { INT, initIntervals, intOpen, intStop } from './piano-intervals.js';

const PNO_LO = 36,
  PNO_W = [0, 2, 4, 5, 7, 9, 11],
  PNO_NW = 36; // C2 to D7: 37 white keys, numbered 0–36
const PN = { view: 15, w0: 14, chord: false, pedal: false, fingers: new Map(), sus: [] };
const pnoWhiteOf = (m) => Math.floor((m - PNO_LO) / 12) * 7 + PNO_W.indexOf((((m - PNO_LO) % 12) + 12) % 12);
function pnoKey() {
  return S.kvKey || S.mkey || { tonic: 0, mode: 'major' };
}
function pnoVoiceMid() {
  const v = S.tM ? [...S.tM].filter((x) => !isNaN(x)) : [];
  if (v.length > 20) {
    v.sort((a, b) => a - b);
    return v[Math.floor(v.length / 2)];
  }
  return (S.view.lo + S.view.hi) / 2;
}
export async function pnoOpen() {
  const el = $('#pnoView');
  el.hidden = false;
  document.body.classList.add('modal-open');
  PN.view = Math.max(5, Math.min(PNO_NW, +readText('pc-pno-view') || 15));
  const mid = pnoVoiceMid();
  PN.w0 = Math.max(
    0,
    Math.min(
      PNO_NW + 1 - PN.view,
      pnoWhiteOf(Math.round(mid) - (PNO_W.includes(((Math.round(mid) % 12) + 12) % 12) ? 0 : 1)) + 0.5 - PN.view / 2,
    ),
  ); // the voice range in the middle
  try {
    if (el.requestFullscreen && !document.fullscreenElement) await el.requestFullscreen({ navigationUI: 'hide' });
  } catch (e) {} // not possible on this device: the piano works in the window
  try {
    if (screen.orientation && screen.orientation.lock) await screen.orientation.lock('landscape');
  } catch (e) {} // not possible on this device
  setTimeout(() => {
    $('#pnoTurn').hidden = !(innerHeight > innerWidth && !PN.turnOk);
  }, 400);
  pnoRender();
  pnoInfo();
}
// Practise → ⋯ → Intervals (3.12.7): the piano with interval practice open. Closing the panel then closes both: you never asked for the piano
function pnoIntervals() {
  stop(); // you are to hear the two notes, not the song
  S.kvKey = null; // the song's own key, not one looked at in the key window
  PN.forInts = true;
  INT.q = null; // begin with Start, not with a question left open last time
  void pnoOpen();
  intOpen(true);
  const go = $('#intGo');
  if (go) go.focus({ preventScroll: true });
}
function pnoClose() {
  if (PN.forInts) intOpen(false);
  PN.forInts = false;
  pnoAllOff();
  pnoSetPedal(false);
  loopStop(true);
  intStop();
  $('#pnoView').hidden = true;
  if ($('#keyView').hidden && $('#dlgView').hidden) document.body.classList.remove('modal-open');
  try {
    if (screen.orientation && screen.orientation.unlock) screen.orientation.unlock();
  } catch (e) {} // was not locked
  try {
    if (document.fullscreenElement) document.exitFullscreen();
  } catch (e) {} // was not full screen
}
function pnoInfo() {
  const k = pnoKey();
  $('#pnoName').textContent = keyName(k);
  $('#pnoInfo').textContent =
    (PN.chord ? 'Chord mode: each key plays its chord in ' + keyName(k) + '. ' : '') +
    (LP.len ? 'Loop ' + LP.len.toFixed(1) + ' s' + (LP.muted ? ' (paused)' : '') + '. ' : '') +
    (PN.chord || LP.len ? '' : 'Tap keys to play; drag the strip above to move, − + to zoom.');
}
// keys: drawn at the current zoom; moving them is only a shift
function pnoRender() {
  const box = $('#pnoKeys'),
    W = box.clientWidth || 600,
    H = box.clientHeight || 200,
    ww = W / PN.view,
    bw = ww * 0.6,
    bh = H * 0.62,
    k = pnoKey(),
    sp = scaleSpelling(k),
    svg = [];
  PN.ww = ww;
  svg.push('<svg width="' + (PNO_NW * ww + ww) + '" height="' + H + '" id="pnoSvg">');
  const lab = (pc, x, y, cls) =>
    sp[pc] != null ? '<text x="' + x + '" y="' + y + '" class="' + cls + '">' + sp[pc] + '</text>' : '';
  for (let i = 0; i <= PNO_NW; i++) {
    const pc = PNO_W[i % 7],
      m = PNO_LO + Math.floor(i / 7) * 12 + pc,
      inK = sp[pc] != null,
      home = pc === k.tonic,
      x = i * ww;
    svg.push(
      '<rect data-m="' +
        m +
        '" x="' +
        (x + 1) +
        '" y="0" width="' +
        (ww - 2) +
        '" height="' +
        (H - 1) +
        '" rx="5" class="kv-w' +
        (home ? ' home' : inK ? ' in' : '') +
        '"/>' +
        lab(pc, x + ww / 2, H - (pc === 0 ? 24 : 10), 'kv-tw' + (home ? ' home' : '')) +
        (pc === 0
          ? '<text x="' + (x + ww / 2) + '" y="' + (H - 8) + '" class="oc">C' + (Math.floor(m / 12) - 1) + '</text>'
          : ''),
    );
  }
  for (let i = 0; i < PNO_NW; i++) {
    const wp = PNO_W[i % 7];
    if (wp === 4 || wp === 11) continue;
    const pc = wp + 1,
      m = PNO_LO + Math.floor(i / 7) * 12 + pc,
      inK = sp[pc] != null,
      home = pc === k.tonic,
      x = (i + 1) * ww - bw / 2;
    svg.push(
      '<rect data-m="' +
        m +
        '" x="' +
        x +
        '" y="0" width="' +
        bw +
        '" height="' +
        bh +
        '" rx="4" class="kv-b' +
        (home ? ' home' : inK ? ' in' : '') +
        '"/>' +
        (ww > 34 ? lab(pc, x + bw / 2, bh - 10, 'kv-tb' + (home ? ' home' : '')) : ''),
    );
  }
  svg.push('</svg>');
  box.querySelectorAll('svg').forEach((x) => x.remove());
  box.insertAdjacentHTML('beforeend', svg.join(''));
  pnoPlace();
  pnoMarks();
}
function pnoPlace() {
  PN.w0 = Math.max(0, Math.min(PNO_NW + 1 - PN.view, PN.w0));
  const sv = $('#pnoSvg');
  if (sv) sv.style.transform = 'translateX(' + -PN.w0 * PN.ww + 'px)';
  pnoMini();
  $('#pnoDn').disabled = PN.w0 <= 0.01;
  $('#pnoUp').disabled = PN.w0 >= PNO_NW + 1 - PN.view - 0.01;
}
function pnoMini() {
  const el = $('#pnoMini'),
    W = el.clientWidth || 300,
    H = 26,
    w = W / (PNO_NW + 1),
    o = [];
  for (let i = 0; i <= PNO_NW; i++)
    o.push('<rect class="mw" x="' + i * w + '" y="0" width="' + w + '" height="' + H + '"/>');
  for (let i = 0; i < PNO_NW; i++) {
    const wp = PNO_W[i % 7];
    if (wp === 4 || wp === 11) continue;
    o.push(
      '<rect class="mb" x="' + ((i + 1) * w - w * 0.3) + '" y="0" width="' + w * 0.6 + '" height="' + H * 0.6 + '"/>',
    );
  }
  o.push('<rect class="mv" x="' + PN.w0 * w + '" y="1" width="' + PN.view * w + '" height="' + (H - 2) + '" rx="3"/>');
  el.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
  el.innerHTML = o.join('');
}
function pnoZoom(d) {
  const c = PN.w0 + PN.view / 2;
  PN.view = Math.max(5, Math.min(PNO_NW + 1, PN.view + d));
  PN.w0 = c - PN.view / 2;
  save('pc-pno-view', String(PN.view), 'the size of the piano');
  pnoRender();
}
function pnoMarks() {
  const on = new Set();
  PN.fingers.forEach((f) => f.ms.forEach((m) => on.add(m)));
  (LP.sounding || new Set()).forEach((m) => on.add(m));
  $('#pnoKeys')
    .querySelectorAll('rect[data-m]')
    .forEach((r) => {
      const m = +r.dataset.m;
      r.classList.toggle('on', on.has(m));
      r.classList.toggle('cue', !!(INT.cue && INT.cue.has(m)));
    });
}
// playing: every finger its own note (or chord); sliding moves it; the sustain pedal keeps released notes ringing
function pnoOn(m) {
  pnoSusCut(m);
  const v = voiceOn(m, S.keySound, S.limiter, keyVol());
  v.rec = loopNoteOn(m);
  return v;
}
function pnoEnd(v) {
  voiceOff(v);
  loopNoteOff(v.rec);
}
function pnoRelease(v) {
  if (PN.pedal) {
    PN.sus.push(v);
    if (PN.sus.length > 36) pnoEnd(PN.sus.shift());
  } else pnoEnd(v);
}
function pnoSusCut(m) {
  PN.sus = PN.sus.filter((v) => {
    if (v.m === m) {
      voiceOff(v, true);
      loopNoteOff(v.rec);
      return false;
    }
    return true;
  });
}
function pnoSetPedal(on) {
  PN.pedal = on;
  const b = $('#pnoPedal');
  b.classList.toggle('on', on);
  b.setAttribute('aria-pressed', String(on));
  if (!on) {
    PN.sus.forEach(pnoEnd);
    PN.sus = [];
  }
}
function pnoAllOff() {
  PN.fingers.forEach((f) =>
    f.vs.forEach((v) => {
      voiceOff(v, true);
      loopNoteOff(v.rec);
    }),
  );
  PN.fingers.clear();
  PN.sus.forEach((v) => {
    voiceOff(v, true);
    loopNoteOff(v.rec);
  });
  PN.sus = [];
  pnoMarks();
}
function pnoTap(e) {
  const r0 = e.target.closest && e.target.closest('rect[data-m]');
  if (!r0) return;
  e.preventDefault();
  const id = e.pointerId,
    f = { m: null, ms: [], vs: [] };
  PN.fingers.set(id, f);
  const sound = (m) => {
    if (m === f.m) return;
    f.vs.forEach(pnoRelease);
    f.m = m;
    f.ms = PN.chord ? chordOf(m, pnoKey()) : [m];
    f.vs = f.ms.filter((x) => x >= 21 && x <= 108).map(pnoOn);
    pnoMarks();
  };
  sound(+r0.dataset.m);
  const move = (ev) => {
    if (ev.pointerId !== id) return;
    const el = document.elementFromPoint(ev.clientX, ev.clientY),
      r = el && el.closest && el.closest('#pnoKeys rect[data-m]');
    if (r) sound(+r.dataset.m);
  };
  const up = (ev) => {
    if (ev.pointerId !== id) return;
    f.vs.forEach(pnoRelease);
    PN.fingers.delete(id);
    pnoMarks();
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', up);
    window.removeEventListener('pointercancel', up);
  };
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', up);
  window.addEventListener('pointercancel', up);
}

// Back and Esc close the top layer: first the interval panel, then the piano. Says whether there was something to close.
export function pianoBack() {
  if ($('#pnoView').hidden) return false;
  if (!$('#pnoInt').hidden && !PN.forInts) intOpen(false);
  else pnoClose();
  return true;
}

// called once at the start: connects the buttons
export function initPiano() {
  initLoop({ marks: pnoMarks, info: pnoInfo });
  initIntervals({ marks: pnoMarks, render: pnoRender, key: pnoKey, voiceMid: pnoVoiceMid, back: pianoBack });
  $('#pracInts').addEventListener('click', pnoIntervals);
  $('#pnoKeys').addEventListener('pointerdown', pnoTap);
  $('#pnoKeys').addEventListener(
    'touchstart',
    (e) => {
      if (e.cancelable && !e.target.closest('.pno-int,.pno-hint')) e.preventDefault();
    },
    { passive: false },
  );
  $('#pnoClose').addEventListener('click', pnoClose);
  $('#pnoTurnOk').addEventListener('click', () => {
    PN.turnOk = true;
    $('#pnoTurn').hidden = true;
  });
  $('#pnoZoomOut').addEventListener('click', () => pnoZoom(-2));
  $('#pnoZoomIn').addEventListener('click', () => pnoZoom(2));
  $('#pnoDn').addEventListener('click', () => {
    PN.w0 -= 7;
    pnoPlace();
  });
  $('#pnoUp').addEventListener('click', () => {
    PN.w0 += 7;
    pnoPlace();
  });
  $('#pnoChord').addEventListener('click', () => {
    PN.chord = !PN.chord;
    $('#pnoChord').classList.toggle('on', PN.chord);
    $('#pnoChord').setAttribute('aria-pressed', String(PN.chord));
    pnoInfo();
  });
  {
    const pb = $('#pnoPedal');
    let down = 0,
      was = false; // quick tap: latch on/off; held down: pedal while held
    pb.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      pb.setPointerCapture(e.pointerId);
      down = performance.now();
      was = PN.pedal;
      if (!was) pnoSetPedal(true);
    });
    const up = () => {
      if (!down) return;
      const quick = performance.now() - down < 300;
      down = 0;
      if (quick) {
        if (was) pnoSetPedal(false);
      } else pnoSetPedal(false);
    };
    pb.addEventListener('pointerup', up);
    pb.addEventListener('pointercancel', up);
  }
  // drag the overview strip to move the keys (tap: jump there)
  {
    const mini = $('#pnoMini');
    let drag = null;
    const at = (e) => {
      const r = mini.getBoundingClientRect();
      return ((e.clientX - r.left) / r.width) * (PNO_NW + 1);
    };
    mini.addEventListener('pointerdown', (e) => {
      mini.setPointerCapture(e.pointerId);
      const x = at(e);
      drag = { off: x >= PN.w0 && x <= PN.w0 + PN.view ? x - PN.w0 : PN.view / 2 };
      PN.w0 = x - drag.off;
      pnoPlace();
    });
    mini.addEventListener('pointermove', (e) => {
      if (!drag) return;
      PN.w0 = at(e) - drag.off;
      pnoPlace();
    });
    ['pointerup', 'pointercancel'].forEach((ev) =>
      mini.addEventListener(ev, () => {
        drag = null;
      }),
    );
  }
  addEventListener('resize', () => {
    if (!$('#pnoView').hidden) {
      pnoRender();
      $('#pnoTurn').hidden = !(innerHeight > innerWidth && !PN.turnOk);
    }
  });
  document.addEventListener(
    'keydown',
    (e) => {
      if (e.key === 'Escape' && !$('#pnoView').hidden) {
        e.stopPropagation();
        pianoBack();
      }
    },
    true,
  );
  document.addEventListener('fullscreenchange', () => {
    if (!document.fullscreenElement && !$('#pnoView').hidden)
      setTimeout(() => {
        if (!$('#pnoView').hidden) pnoRender();
      }, 200);
  });
}
