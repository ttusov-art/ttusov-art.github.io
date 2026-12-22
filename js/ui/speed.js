// Slower or faster with the same pitch: making the sound, the speed slider on the graph and the tempo menu.
import { closeJumpMenu } from './jump-menu.js';
import { play, stop } from './player.js';
import { setStatus } from './messages.js';
import { loopActive, loopStart } from './loop.js';
import { paintTempo } from './beat-editor.js';
import { S, $ } from '../state.js';
import { wsola, wsolaHQ } from '../lib/stretch.js';
// ===== tempo (WSOLA time-stretch, keeps pitch) =====
// one preparation at a time: asking again for the same speed (Play, Space, a bookmark) waits for the one already running
// a loop of up to 20 s is slowed on its own with the best version (quick, it is short); anything else uses the whole song, quick version
const HQ_MAX = 20;
export function hqRange() {
  if (!loopActive()) return null;
  const a = loopStart(),
    b = S.loop.b;
  if (b - a > HQ_MAX) return null;
  return { s0: Math.max(0, a - 0.3), s1: Math.min(S.dur, b + 0.6) };
}
export function hqOk(R) {
  const h = S.stretchHQ;
  return !!(h && R && h.rate === S.rate && h.s0 <= R.s0 + 0.01 && h.s1 >= R.s1 - 0.01);
}
export function tempoReady(whole) {
  if (S.rate === 1) return true;
  const R = whole ? null : hqRange();
  return R ? hqOk(R) : !!(S.stretch && S.stretch.rate === S.rate);
}
export function prepareTempo(o) {
  const whole = !!(o && o.whole);
  if (tempoReady(whole)) return Promise.resolve(true);
  const R = whole ? null : hqRange(),
    key = S.rate + (R ? ':' + R.s0.toFixed(2) + '-' + R.s1.toFixed(2) : ':whole');
  if (S.prepP && S.prepP.key === key) return S.prepP.p;
  const r = S.rate,
    p = (R ? prepareHQ(R) : prepareTempo0()).finally(() => {
      if (S.prepP && S.prepP.p === p) S.prepP = null;
    });
  S.prepP = { rate: r, key, p };
  return p;
}
function sliceBuf(b, s0, s1) {
  if (!b) return null;
  const i0 = Math.max(0, Math.floor(s0 * b.sampleRate)),
    i1 = Math.min(b.length, Math.ceil(s1 * b.sampleRate));
  if (i1 - i0 < 64) return null;
  const o = new AudioBuffer({ numberOfChannels: b.numberOfChannels, length: i1 - i0, sampleRate: b.sampleRate });
  for (let c = 0; c < b.numberOfChannels; c++) o.copyToChannel(b.getChannelData(c).subarray(i0, i1), c);
  return o;
}
async function prepareHQ(R) {
  if (!S.guideBuf && !S.backBuf) return false;
  const r = S.rate;
  try {
    tempoLoading(r, 0);
    const [guide, back] = await wsolaHQ(
      [sliceBuf(S.guideBuf, R.s0, R.s1), sliceBuf(S.backBuf, R.s0, R.s1)],
      r,
      S.ctx.sampleRate,
      (p) => {
        if (S.rate === r) tempoLoading(r, p);
      },
    );
    if (S.rate !== r) return false;
    S.stretchHQ = { rate: r, s0: R.s0, s1: R.s1, guide, back };
    setStatus('Loop at ' + Math.round(r * 100) + '% ready, in the best quality. The pitch stays the same.');
    return true;
  } catch (err) {
    setStatus('Could not slow the loop down on this device: ' + ((err && err.message) || 'out of memory') + '.', true);
    return false;
  } finally {
    if (!S.prepP || S.prepP.rate === r || S.rate === 1) tempoLoading(null);
  }
}
// the notice on the pitch graph while the slower (or faster) sound is made; playback waits for it, so it never stutters
function tempoLoading(r, frac) {
  const ov = $('#laneLoading');
  if (r == null) {
    if (ov.dataset.tempo) {
      delete ov.dataset.tempo;
      ov.hidden = true;
    }
    return;
  }
  if (!ov.hidden && !ov.dataset.tempo) return; // a song is loading: that notice stays
  ov.dataset.tempo = '1';
  ov.hidden = false;
  ov.textContent = 'Preparing ' + Math.round(r * 100) + '% speed… ' + Math.round((frac || 0) * 100) + '%';
}
async function prepareTempo0() {
  if (!S.guideBuf && !S.backBuf) return false;
  const r = S.rate,
    sel = $('#tempo');
  sel.disabled = true;
  $('#play').disabled = true;
  S.stretch = null;
  try {
    tempoLoading(r, 0);
    const [guide, back] = await wsola([S.guideBuf, S.backBuf], r, S.ctx.sampleRate, (p) => {
      setStatus('Preparing ' + Math.round(r * 100) + '% speed… ' + Math.round(p * 100) + '%');
      if (S.rate === r) tempoLoading(r, p);
    });
    if (S.rate !== r) return false;
    S.stretch = { rate: r, guide, back };
    setStatus(
      'Tempo ' +
        (S.beat && S.beat.bpm > 0
          ? Math.round(S.beat.bpm * r) + ' BPM (' + Math.round(r * 100) + '% of the song)'
          : Math.round(r * 100) + '%') +
        ' ready. The pitch stays the same.',
    );
    return true;
  } catch (err) {
    setStatus('Could not change the tempo on this device: ' + ((err && err.message) || 'out of memory') + '.', true);
    S.rate = 1;
    sel.value = '1';
    return false;
  } finally {
    sel.disabled = false;
    $('#play').disabled = false;
    if (!S.prepP || S.prepP.rate === r || S.rate === 1) tempoLoading(null);
  }
}
// speed: a quick slider beside the speed button on the graph, 50–100 %, applied when you let go (the slowed sound takes a moment to prepare)
export function spdPaint() {
  const b = document.getElementById('spdBtn');
  if (!b) return;
  const r = S.rate || 1,
    pc = Math.round(r * 100);
  const v = $('#spdV');
  v.hidden = pc === 100;
  v.textContent = pc + '%';
  b.classList.toggle('slow', pc !== 100);
  if (!S.spdDrag) {
    $('#spdRange').value = String(Math.min(100, Math.max(50, pc)));
    spdLabel(Math.min(100, pc));
  }
}
function spdLabel(pc) {
  const bpm = S.beat && S.beat.bpm > 0 ? S.beat.bpm : null;
  $('#spdLbl').textContent = pc + '%' + (pc === 100 ? ' · original' : '');
  $('#spdBpm').textContent = bpm ? Math.round((bpm * pc) / 100) + ' BPM' : '';
}
function spdApply(pc) {
  const r = (Math.round(pc / 5) * 5) / 100,
    sel = $('#tempo');
  if (Math.abs(r - (S.rate || 1)) < 0.001) return;
  if (![...sel.options].some((o) => +o.value === r)) {
    const o = document.createElement('option');
    o.value = String(r);
    sel.appendChild(o);
  }
  sel.value = String(r);
  sel.dispatchEvent(new Event('change'));
}
export function spdOpen(on) {
  const p = $('#spdPop');
  if (on == null) on = p.hidden;
  p.hidden = !on;
  $('#spdBtn').setAttribute('aria-expanded', String(on));
  if (on) {
    closeJumpMenu();
    spdPaint();
  }
}
// the speed you chose stays when you open bookmarks or move through a practice list (also into another song)
export async function keepRate(r) {
  if (r === S.rate && tempoReady()) return;
  $('#tempo').value = String(r);
  S.rate = r;
  S.ghost = [];
  if (r === 1) {
    S.stretch = null;
    S.stretchHQ = null;
  } else if (!(await prepareTempo())) {
    S.rate = 1;
    $('#tempo').value = '1';
  }
  paintTempo();
}

// called once at the start
export function initSpeed() {
  // while the list is open the song's own tempo is marked "· original"; the closed button stays short
  {
    const sel = $('#tempo'),
      lab = (long) =>
        [...sel.options].forEach((o) => {
          if (o.dataset.s) o.textContent = long ? o.dataset.l : o.dataset.s;
        });
    sel.addEventListener('pointerdown', () => lab(true));
    sel.addEventListener('keydown', () => lab(true));
    sel.addEventListener('blur', () => lab(false));
    sel.addEventListener('change', () => lab(false));
  }
  let resume = false; // it was playing before the speed changed: play on when the new sound is ready, also after a second change
  $('#tempo').addEventListener('change', async (e) => {
    setTimeout(paintTempo, 0);
    if (S.playing) {
      resume = true;
      stop();
    }
    S.rate = +e.target.value;
    S.ghost = [];
    if (S.rate === 1) {
      S.stretch = null;
      S.stretchHQ = null;
      setStatus('Original tempo' + (S.beat && S.beat.bpm > 0 ? ' (' + Math.round(S.beat.bpm) + ' BPM)' : '') + '.');
      if (resume) play();
      resume = false;
      return;
    }
    const ok = await prepareTempo();
    if (ok && resume) play();
    if (ok || S.rate === 1) resume = false; // rate 1: it failed, or another song was opened
  });
  {
    let tmr = null;
    const rg = $('#spdRange');
    rg.addEventListener('input', () => {
      S.spdDrag = true;
      spdLabel(+rg.value);
      clearTimeout(tmr);
    });
    rg.addEventListener('change', () => {
      clearTimeout(tmr);
      tmr = setTimeout(() => {
        S.spdDrag = false;
        spdApply(+rg.value);
      }, 250);
    }); // arrow keys: wait for the last step
    $('#spdBtn').addEventListener('click', (e) => {
      e.stopPropagation();
      spdOpen();
    });
    $('#spdPop').addEventListener('click', (e) => e.stopPropagation());
    $('#spdReset').addEventListener('click', () => {
      clearTimeout(tmr);
      S.spdDrag = false;
      rg.value = '100';
      spdLabel(100);
      spdApply(100);
    });
    // any touch or click outside the slider closes it (also Play, the graph and the other buttons, which may not pass the click on)
    document.addEventListener(
      'pointerdown',
      (e) => {
        if (!$('#spdPop').hidden && !e.target.closest('#spdPop,#spdBtn')) spdOpen(false);
      },
      true,
    );
    document.addEventListener('keydown', (e) => {
      if ($('#spdPop').hidden) return;
      if (e.key === 'Escape') {
        spdOpen(false);
        $('#spdBtn').focus();
      } else if (e.key === ' ') spdOpen(false);
    });
  } // Space (play / pause) closes it too
  document.addEventListener('keydown', (e) => {
    if (
      (e.key === 's' || e.key === 'S') &&
      !e.ctrlKey &&
      !e.metaKey &&
      !e.altKey &&
      !/INPUT|TEXTAREA|SELECT/.test((document.activeElement || {}).tagName || '') &&
      $('#dlgView').hidden &&
      !S.editMode && // the speed button is in every tab since 3.2.28
      !S.study // but not while a take is open (3.2.34)
    ) {
      e.preventDefault();
      spdOpen();
      if (!$('#spdPop').hidden) $('#spdRange').focus();
    }
  });
}
