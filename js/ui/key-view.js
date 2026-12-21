// The key of the song: the Key button, finding the key, and the window with two octaves of piano.
import { S, $ } from '../state.js';
import { curSongName } from './open-song.js';
import { SCALE_STEPS, keyName, keyShort, relKey, scaleSpelling } from '../lib/music.js';
import { audioChroma, lineChroma, keyScores, combineChroma } from '../lib/key.js';
import { libUpdate } from '../storage.js';
import { voiceOn, voiceOff, keyVol } from '../sound.js';
import { setStatus } from './messages.js';
import { unpubMark } from './unpublished.js';
import { pnoOpen } from './piano.js';

S.mkey = null;
S.mkeyTok = 0;
export function renderKeyBtn(msg) {
  const rk = $('#rKey');
  if (rk) {
    rk.textContent = S.mkey ? keyShort(S.mkey) : msg === 'finding…' ? '…' : '–';
    $('#rKeyBox').title = S.mkey
      ? 'Key: ' + keyName(S.mkey) + '. Press to see its notes on a piano.'
      : 'The key of the song';
    $('#pracKeyV').textContent = S.mkey ? keyName(S.mkey) : rk.textContent; // the ⋯ menu in Practise
  }
  const b = $('#edKey');
  if (!b) return;
  b.textContent = 'Key: ' + (msg || (S.mkey ? keyName(S.mkey) : '–'));
  b.disabled = !S.mkey && !msg;
}
export async function scheduleKeyDetect(force) {
  if (S.mkey && !force) {
    renderKeyBtn();
    return;
  }
  if (!S.tM && !S.backBuf) return;
  const tok = ++S.mkeyTok;
  renderKeyBtn('finding…');
  try {
    let back = null;
    if (S.backBuf) {
      const src = S.backBuf,
        oc = new OfflineAudioContext(1, Math.ceil(src.duration * 11025), 11025),
        s = oc.createBufferSource();
      s.buffer = src;
      s.connect(oc.destination);
      s.start();
      back = await audioChroma((await oc.startRendering()).getChannelData(0), 11025);
    }
    if (tok !== S.mkeyTok) return;
    const best = keyScores(combineChroma(back, lineChroma(S.tM)))[0];
    if (!best || best.r < 0.3) {
      S.mkey = null;
      renderKeyBtn('?');
      return;
    }
    S.mkey = { tonic: best.tonic, mode: best.mode, auto: true, from: back ? 'the backing and your part' : 'your part' };
    saveKey();
    renderKeyBtn();
    if (!$('#keyView').hidden) renderKeyView();
  } catch (e) {
    if (tok === S.mkeyTok) renderKeyBtn('?');
  }
}
function saveKey() {
  if (!S.cur || S.cur.libId == null) return;
  const k = S.mkey ? { ...S.mkey } : null;
  libUpdate(S.cur.libId, { musicKey: k }, { quiet: !!(k && k.auto) }).catch(() => {}); // a found key is not an edit: no update for members
}
// ----- key view: two octaves with the notes of the key named, the home note marked -----
S.kvKey = null;
export function openKeyView() {
  if (!S.mkey) return;
  S.kvKey = { tonic: S.mkey.tonic, mode: S.mkey.mode };
  $('#keyView').hidden = false;
  renderKeyView();
  $('#kvClose').focus({ preventScroll: true });
}
export function closeKeyView() {
  S.kvFingers.forEach((f) => {
    if (f.v) voiceOff(f.v, true);
  });
  S.kvFingers.clear();
  kvSetPedal(false);
  $('#keyView').hidden = true;
  kvStop();
}
function renderKeyView() {
  const k = S.kvKey || S.mkey;
  if (!k) return;
  const sp = scaleSpelling(k),
    r = relKey(k),
    same = S.mkey && S.mkey.tonic === k.tonic && S.mkey.mode === k.mode;
  $('#kvName').textContent = keyName(k);
  $('#kvRel').textContent =
    'Same notes as ' + keyName(r) + '. Scale: ' + SCALE_STEPS[k.mode].map((st) => sp[(k.tonic + st) % 12]).join(' ');
  $('#kvFrom').textContent = same
    ? S.mkey.auto
      ? 'Found from ' + (S.mkey.from || 'the song') + '. Pick another key below if it sounds wrong.'
      : 'Set by you for this song.'
    : 'This song: ' + (S.mkey ? keyName(S.mkey) : '–') + '. Showing ' + keyName(k) + ' to compare.';
  $('#kvSel').value = k.tonic + ':' + k.mode;
  $('#kvUse').hidden = same;
  $('#kvAuto').hidden = !(same && S.mkey && !S.mkey.auto);
  // piano: C to C over two octaves (15 white keys)
  const W = 15,
    ww = 40,
    wh = 150,
    bw = 24,
    bh = 92,
    svg = [];
  const white = [0, 2, 4, 5, 7, 9, 11];
  svg.push(
    '<svg viewBox="0 0 ' +
      (W * ww + 2) +
      ' ' +
      (wh + 2) +
      '" role="img" aria-label="Piano keys of ' +
      keyName(k) +
      '" class="kv-svg">',
  );
  const lab = (pc, x, y, cls) =>
    sp[pc] != null ? '<text x="' + x + '" y="' + y + '" class="' + cls + '">' + sp[pc] + '</text>' : '';
  for (let i = 0; i < W; i++) {
    const oct = Math.floor(i / 7),
      pc = white[i % 7],
      m = 60 + oct * 12 + pc,
      inK = sp[pc] != null,
      home = pc === k.tonic,
      x = 1 + i * ww;
    svg.push(
      '<rect data-m="' +
        m +
        '" x="' +
        x +
        '" y="1" width="' +
        ww +
        '" height="' +
        wh +
        '" rx="4" class="kv-w' +
        (home ? ' home' : inK ? ' in' : '') +
        '"/>' +
        lab(pc, x + ww / 2, wh - 14, 'kv-tw' + (home ? ' home' : '')),
    );
  }
  for (let i = 0; i < W - 1; i++) {
    const oct = Math.floor(i / 7),
      wp = white[i % 7];
    if (wp === 4 || wp === 11) continue;
    const pc = wp + 1,
      m = 60 + oct * 12 + pc,
      inK = sp[pc] != null,
      home = pc === k.tonic,
      x = 1 + (i + 1) * ww - bw / 2;
    svg.push(
      '<rect data-m="' +
        m +
        '" x="' +
        x +
        '" y="1" width="' +
        bw +
        '" height="' +
        bh +
        '" rx="3" class="kv-b' +
        (home ? ' home' : inK ? ' in' : '') +
        '"/>' +
        lab(pc, x + bw / 2, bh - 12, 'kv-tb' + (home ? ' home' : '')),
    );
  }
  svg.push('</svg>');
  $('#kvPiano').innerHTML = svg.join('');
}
// play the scale up and down in the middle of the voice range (the piano sound chosen for the keys); tapping a key plays it
S.kvVoices = [];
S.kvTimer = null;
S.kvPlaying = false;
const kvShift = () => 12 * Math.round(((S.view.lo + S.view.hi) / 2 - 72) / 12); // the drawn C4–C6 moved to the voice range
function kvStop() {
  clearTimeout(S.kvTimer);
  S.kvPlaying = false;
  S.kvVoices.forEach((v) => voiceOff(v, true));
  S.kvVoices = [];
  $('#kvPlay').textContent = '▶ Play the scale';
  kvMark(null);
}
function kvPlayScale() {
  if (S.kvPlaying) {
    kvStop();
    return;
  }
  const k = S.kvKey || S.mkey;
  if (!k) return;
  const d0 = 60 + k.tonic,
    up = SCALE_STEPS[k.mode].map((s) => d0 + s).concat([d0 + 12]),
    seq = up.concat(up.slice(0, -1).reverse());
  let i = 0;
  S.kvPlaying = true;
  $('#kvPlay').textContent = '■ Stop';
  const next = () => {
    S.kvVoices.forEach((v) => voiceOff(v));
    S.kvVoices = [];
    if (i >= seq.length) {
      kvStop();
      return;
    }
    S.kvVoices.push(voiceOn(seq[i] + kvShift(), S.keySound, S.limiter, keyVol()));
    kvMark(seq[i]);
    i++;
    S.kvTimer = setTimeout(next, i === up.length ? 700 : 420);
  };
  next();
}
function kvMark(m) {
  $('#kvPiano')
    .querySelectorAll('rect.on')
    .forEach((r) => r.classList.remove('on'));
  if (m == null) return;
  const r = $('#kvPiano').querySelector('rect[data-m="' + m + '"]');
  if (r) r.classList.add('on');
}
// tap a key to hear it; slide the finger (or mouse) over the keys and the sound follows from key to key
// every finger plays its own key (chords: press several keys at once); sliding a finger moves its own note from key to key
S.kvFingers = new Map();
S.kvSus = [];
S.kvPedal = false;
// sustain pedal: with the pedal down a released key keeps ringing (the piano's own decay) until the pedal comes up;
// playing the same key again restarts it. Tap the Pedal button to latch it, or hold it while you play.
function kvRelease(v, m, slide) {
  if (S.kvPedal) {
    S.kvSus.push({ v, m });
    if (S.kvSus.length > 24) voiceOff(S.kvSus.shift().v);
  } else voiceOff(v, slide);
}
function kvSusCut(m) {
  S.kvSus = S.kvSus.filter((x) => {
    if (x.m === m) {
      voiceOff(x.v, true);
      return false;
    }
    return true;
  });
}
function kvSetPedal(on) {
  S.kvPedal = on;
  const b = $('#kvPedal');
  b.classList.toggle('on', on);
  b.setAttribute('aria-pressed', String(on));
  if (!on) {
    S.kvSus.forEach((x) => voiceOff(x.v));
    S.kvSus = [];
  }
}
function kvMarks() {
  const on = new Set([...S.kvFingers.values()].map((f) => f.m));
  $('#kvPiano')
    .querySelectorAll('rect[data-m]')
    .forEach((r) => r.classList.toggle('on', on.has(+r.dataset.m)));
}
function kvTap(e) {
  const r0 = e.target.closest('rect[data-m]');
  if (!r0) return;
  e.preventDefault();
  if (S.kvPlaying) kvStop();
  const id = e.pointerId,
    f = { m: null, v: null };
  S.kvFingers.set(id, f);
  const sound = (m) => {
    if (m === f.m) return;
    if (f.v) kvRelease(f.v, f.m, true);
    kvSusCut(m);
    f.v = voiceOn(m + kvShift(), S.keySound, S.limiter, keyVol());
    f.m = m;
    kvMarks();
  };
  sound(+r0.dataset.m);
  const move = (ev) => {
    if (ev.pointerId !== id) return;
    const el = document.elementFromPoint(ev.clientX, ev.clientY),
      r = el && el.closest && el.closest('#kvPiano rect[data-m]');
    if (r) sound(+r.dataset.m);
  };
  const up = (ev) => {
    if (ev.pointerId !== id) return;
    if (f.v) kvRelease(f.v, f.m);
    S.kvFingers.delete(id);
    kvMarks();
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', up);
    window.removeEventListener('pointercancel', up);
  };
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', up);
  window.addEventListener('pointercancel', up);
}
// called once at the start
export function initKeyView() {
  $('#rKeyBox').addEventListener('click', openKeyView);
  $('#pracKey').addEventListener('click', openKeyView); // Practise: in the ⋯ menu (3.2.26)
  $('#rKeyBox').addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      e.stopPropagation();
      openKeyView();
    }
  });
  $('#kvClose').addEventListener('click', closeKeyView);
  $('#keyView').addEventListener('click', (e) => {
    if (e.target.id === 'keyView') closeKeyView();
  });
  document.addEventListener(
    'keydown',
    (e) => {
      if (e.key === 'Escape' && !$('#keyView').hidden && $('#pnoView').hidden) {
        e.stopPropagation();
        closeKeyView();
      }
    },
    true,
  );
  {
    const sel = $('#kvSel');
    for (const mode of ['major', 'minor'])
      for (let t = 0; t < 12; t++) {
        const o = document.createElement('option');
        o.value = t + ':' + mode;
        o.textContent = keyName({ tonic: t, mode });
        sel.appendChild(o);
      }
  }
  $('#kvSel').addEventListener('change', (e) => {
    const [t, mode] = e.target.value.split(':');
    S.kvKey = { tonic: +t, mode };
    kvStop();
    renderKeyView();
  });
  $('#kvUse').addEventListener('click', () => {
    S.mkey = { ...S.kvKey, auto: false };
    S.mkeyTok++; // a search still running must not replace your choice
    saveKey();
    if (S.cur.libId != null) unpubMark(S.curPart, curSongName(), 'key');
    renderKeyBtn();
    renderKeyView();
    setStatus('Key set to ' + keyName(S.mkey) + ' for this song.');
  });
  $('#kvAuto').addEventListener('click', () => {
    S.mkey = null;
    const shown = S.kvKey; // the list's key now; picking another one makes a new object
    scheduleKeyDetect(true).then(() => {
      // a key picked in the list while the search ran stays picked (3.2.20: the found key replaced it)
      if (S.mkey && S.kvKey === shown) S.kvKey = { tonic: S.mkey.tonic, mode: S.mkey.mode };
      renderKeyView();
    });
  });
  $('#kvPlay').addEventListener('click', kvPlayScale);
  $('#kvPiano').addEventListener('pointerdown', kvTap);
  {
    const pb = $('#kvPedal');
    let down = 0,
      was = false; // quick tap: latch on/off; held down: pedal while held
    pb.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      pb.setPointerCapture(e.pointerId);
      down = performance.now();
      was = S.kvPedal;
      if (!was) kvSetPedal(true);
    });
    const end = () => {
      if (!down) return;
      const held = performance.now() - down > 350;
      down = 0;
      if (was) kvSetPedal(false);
      else if (held) kvSetPedal(false);
    };
    pb.addEventListener('pointerup', end);
    pb.addEventListener('pointercancel', end);
    pb.addEventListener('contextmenu', (e) => e.preventDefault());
    pb.addEventListener(
      'touchstart',
      (e) => {
        if (e.cancelable) e.preventDefault();
      },
      { passive: false },
    ); // no text selection, menu or buzz on a long press
    pb.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        kvSetPedal(!S.kvPedal);
      }
    });
  }
  $('#kvBig').addEventListener('click', () => pnoOpen());
  $('#kvPiano').addEventListener(
    'touchstart',
    (e) => {
      if (e.cancelable) e.preventDefault();
    },
    { passive: false },
  );
}
