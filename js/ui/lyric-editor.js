// The lyric lines: the list, using typed text, placing lines by themselves, Tap to time, and the lyric bar.
import { renderSheetBtns } from './sheet.js';
import { S, $, app } from '../state.js';
import { paintSetup, setupActive, setupSave } from './setup-guide.js';
import { stop, play, seek } from './player.js';
import { updateLoopUI } from './loop.js';
import { idxAt } from '../target.js';
import { songTime } from '../time.js';
import { beatP, beatsPerBar, curT, gridAt, segAt, snapDiv, snapStep } from '../beat.js';
import { alignLines } from '../lib/diff.js';
import { fmtT1 } from '../lib/format.js';
import { splitToFit, partStarts, partAt } from '../lib/lyric-parts.js';
import { isOwnerPart } from '../choices.js';
import { ensureCtx } from '../sound.js';
import { paintSuggest } from './suggest.js';
import { setStatus } from './messages.js';
import { undoPush, lyrChanged, edSnapTake, dropLyricSteps } from './edits.js';
import { updateSelInfo } from './note-editor.js';

export function lyricIndexAt(t) {
  let k = -1;
  for (let i = 0; i < S.lyrics.length; i++) {
    const L = S.lyrics[i];
    if (L.t != null && L.t <= t) k = i;
  }
  return k;
}
export function nextTimedAfter(i) {
  for (let j = i + 1; j < S.lyrics.length; j++) if (S.lyrics[j].t != null) return j;
  return -1;
}
export function renderLyrics(fillText) {
  const has = S.lyrics.length > 0;
  if (fillText) $('#lyrText').value = S.lyrics.map((l) => l.text).join('\n');
  if (fillText) lyrPendingCheck(false);
  const list = $('#lyrList');
  list.hidden = !has;
  list.innerHTML = '';
  S.lyrics.forEach((L, i) => {
    const row = document.createElement('div');
    row.className = 'lyr-row';
    row.dataset.i = i;
    row.innerHTML = `<span class="lyr-t">${L.t == null ? '—' : fmtT1(L.t)}</span><span class="lyr-x"></span>`;
    row.querySelector('.lyr-x').textContent = L.text;
    row.querySelector('.lyr-x').addEventListener('click', () => tapPick(i));
    row.querySelector('.lyr-t').addEventListener('click', () => tapPick(i));
    const mk = (label, title, fn) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = label;
      b.title = title;
      b.setAttribute('aria-label', title);
      b.addEventListener('click', fn);
      row.appendChild(b);
    };
    mk('−', lyrSnapping() ? 'Move line one grid step earlier' : 'Move line 0.2 s earlier', () => nudgeLine(i, -1));
    mk('+', lyrSnapping() ? 'Move line one grid step later' : 'Move line 0.2 s later', () => nudgeLine(i, 1));
    mk('▶', 'Play from just before this line', () => {
      if (S.lyrics[i].t != null) seek(Math.max(0, S.lyrics[i].t - 1.5));
      if (!S.playing && !S.review) play();
    });
    list.appendChild(row);
  });
  $('#lyrAuto').disabled = !has;
  $('#lyrTap').disabled = !has;
  $('#edTimeBtn').disabled = !has;
  $('#edTimeBtn').title = has
    ? 'Tap the start of each lyric line while the song plays'
    : 'Add lyrics first, in the Lyrics editor below';
  $('#lyrClear').disabled = !has;
  renderSheetBtns();
  S.lyrBarKey = null;
  updateLyricBar(songTime());
}
export function lyrSnapping() {
  return !!S.beat;
} // lyric lines always snap to the beat grid
function lyrStep() {
  return lyrSnapping() ? snapStep() || beatP() / 2 : 0.2;
}
export function lyrT(t) {
  if (lyrSnapping()) {
    const d = snapDiv();
    t = gridAt(t, d);
    if (t < 0) t += beatP(t) / d;
  }
  return Math.max(0, Math.round(t * 100) / 100);
}
function nudgeLine(i, dir) {
  timingTried();
  const L = S.lyrics[i];
  if (L.t == null) return;
  L.t = lyrT(L.t + dir * lyrStep());
  lyrChanged();
}
export function snapAllLines() {
  if (!lyrSnapping()) return;
  S.lyrics.forEach((L) => {
    if (L.t != null) L.t = lyrT(L.t);
  });
  lyrChanged();
  setStatus('All timed lines moved to the nearest beat or half beat.');
}
// editor: the first timed lyric after the playhead moves to the playhead (handy when it sits far off screen)
const LYR_LAG = 0.25; // fixed allowance for hearing the line and clicking (plus the audio delay from Settings): always the same, so it is predictable
try {
  localStorage.removeItem('pc-lyrlag');
} catch (e) {}
export function lyricToPlayhead() {
  if (!S.lyrics || !S.lyrics.length) {
    setStatus('This song has no lyrics yet.', true);
    return;
  }
  // while playing, you hear the line, aim and click: allow a fixed ¼ s for that
  const playing = S.playing && !S.review,
    now = playing ? songTime() - ((S.pdelay || 0) + LYR_LAG) * S.rate : curT(),
    i = S.lyrics.findIndex((l) => l.t != null && l.t > now + 0.02);
  if (i < 0) {
    setStatus('There is no timed lyric after the playhead.', true);
    return;
  }
  const prev = S.lyrics
    .slice(0, i)
    .filter((l) => l.t != null)
    .pop();
  let t = lyrT(now);
  if (prev && t <= prev.t) t = Math.round((prev.t + 0.05) * 100) / 100;
  const L = S.lyrics[i],
    old = L.t;
  L.t = t;
  undoPush({ lyr: i, t: old });
  updateSelInfo();
  lyrChanged();
  setStatus('“' + L.text + '” moved from ' + fmtT1(old) + ' to ' + fmtT1(t) + '. Undo brings it back.');
}
export function lyrTextDiffers() {
  const a = $('#lyrText')
      .value.split(/\r?\n/)
      .map((x) => x.trim())
      .filter(Boolean)
      .join('\n'),
    b = S.lyrics.map((l) => l.text).join('\n');
  return a !== b;
}
export function lyrPendingCheck(show) {
  const d = lyrTextDiffers(),
    el = $('#lyrPending'),
    u = $('#lyrTextUndo');
  u.hidden = !(d || (S.lyrTextHist && S.lyrTextHist.length));
  u.textContent = d ? '↶ Undo text changes' : '↶ Undo last change';
  u.title = d
    ? 'Put the text back to the lines in use'
    : 'Bring back the lines as they were before you last tapped Use these lines';
  $('#lyrApply').classList.toggle('primary', d); // teal only when there is something to use (3.2.55)
  if (!d) {
    el.hidden = true;
    return;
  }
  if (show) el.hidden = false;
}
// afresh: another column of the PDF, so the times of the old lines mean nothing (Undo still brings them back)
export function applyLyricText(afresh = false) {
  const lines = $('#lyrText')
    .value.split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean);
  const before = S.lyrics,
    old = afresh ? before.map((l) => ({ t: null, text: l.text })) : before,
    hadTimes = old.some((l) => l.t != null);
  if (afresh || lines.join('\n') !== old.map((l) => l.text).join('\n')) {
    (S.lyrTextHist = S.lyrTextHist || []).push(before.map((l) => ({ t: l.t, text: l.text })));
    if (S.lyrTextHist.length > 20) S.lyrTextHist.shift();
    dropLyricSteps();
  }
  const ops = alignLines(
      old.map((l) => l.text),
      lines,
    ),
    added = ops.filter((o) => o.op === 'add').length,
    removed = ops.filter((o) => o.op === 'del').length;
  const cn = $('#lyrCheckNote');
  if (hadTimes && (added || removed)) {
    cn.innerHTML =
      (added ? added + ' line' + (added > 1 ? 's' : '') + ' added' : '') +
      (added && removed ? ' and ' : '') +
      (removed ? removed + ' line' + (removed > 1 ? 's' : '') + ' removed' : '') +
      '. <b>Check the timing</b> (Tap to time, or drag the labels on the graph) before you ' +
      (isOwnerPart(S.curPart || S.part) ? 'share the song.' : 'suggest your edits.');
    cn.hidden = false;
    S.needTiming = true;
    paintSuggest();
  } else cn.hidden = true;
  S.lyrics = lines.map((text) => ({ text, t: null }));
  for (const o of ops) if (o.op === 'same' || o.op === 'chg') S.lyrics[o.j].t = old[o.i].t; // unchanged and reworded lines keep their timing
  if (S.lyrics.length && !hadTimes && S.lyrics.every((l) => l.t == null) && S.tT) {
    autoPlace(true);
    return;
  }
  lyrChanged();
  setStatus(S.lyrics.length ? S.lyrics.length + ' lyric lines ready.' : 'Lyrics removed.');
}
// sung phrases from the target pitch line
function phrasesOf() {
  const T = S.tT,
    M = S.tM,
    segs = [];
  if (!T) return segs;
  let s = null,
    last = null;
  for (let i = 0; i < T.length; i++) {
    if (isNaN(M[i])) continue;
    const t = T[i];
    if (s === null) s = t;
    else if (t - last > 0.25) {
      segs.push([s, last]);
      s = t;
    }
    last = t;
  }
  if (s !== null) segs.push([s, last]);
  return segs.filter((g) => g[1] - g[0] >= 0.2);
}
export function autoPlace(silent) {
  const N = S.lyrics.length;
  if (!N) return;
  const segs = phrasesOf();
  if (!segs.length) {
    setStatus('No sung phrases found to place the lines on.', true);
    return;
  }
  let starts;
  if (segs.length >= N) {
    // dynamic programming: group consecutive phrases into N lines, preferring long pauses between lines
    // and line durations proportional to the amount of text in each line
    const P = segs.length,
      span = segs[P - 1][1] - segs[0][0];
    const lens = S.lyrics.map((l) => Math.max(4, l.text.replace(/\s+/g, ' ').length)),
      tot = lens.reduce((a, b) => a + b, 0);
    const exp = lens.map((n) => (span * n) / tot),
      gapB = (k) => (k > 0 ? Math.min(3, segs[k][0] - segs[k - 1][1]) : 0);
    const NEG = -1e18,
      best = [...Array(N + 1)].map(() => new Float64Array(P + 1).fill(NEG)),
      from = [...Array(N + 1)].map(() => new Int32Array(P + 1));
    best[0][0] = 0;
    for (let i = 1; i <= N; i++) {
      for (let b = i; b <= P - (N - i); b++) {
        // line i covers phrases a..b-1
        for (let a = i - 1; a < b; a++) {
          if (best[i - 1][a] === NEG) continue;
          const d = Math.max(0.3, segs[b - 1][1] - segs[a][0]),
            r = Math.log(d / exp[i - 1]);
          const sc = best[i - 1][a] - r * r + (a > 0 ? 1.5 * gapB(a) : 0);
          if (sc > best[i][b]) {
            best[i][b] = sc;
            from[i][b] = a;
          }
        }
      }
    }
    const firsts = [];
    let b = P;
    for (let i = N; i >= 1; i--) {
      const a = from[i][b];
      firsts.unshift(a);
      b = a;
    }
    starts = firsts.map((a) => segs[a][0]);
  } else {
    const pieces = segs.map((g) => [g[0], g[1]]);
    while (pieces.length < N) {
      let bi = 0;
      pieces.forEach((p, i) => {
        if (p[1] - p[0] > pieces[bi][1] - pieces[bi][0]) bi = i;
      });
      const p = pieces[bi],
        mid = (p[0] + p[1]) / 2;
      pieces.splice(bi, 1, [p[0], mid], [mid, p[1]]);
    }
    starts = pieces.map((p) => p[0]);
  }
  S.lyrics.forEach((L, i) => {
    L.t = lyrSnapping() ? lyrT(starts[i]) : Math.max(0, Math.round((starts[i] - 0.05) * 100) / 100);
  });
  lyrChanged();
  setStatus(
    (silent ? 'Lines placed automatically on the sung phrases. ' : '') +
      'Play the song to check them, then fix any line with Tap to time or the − / + buttons.',
  );
}
// tap-to-time
export function startTap() {
  if (setupActive() && !S.setup.tapped) {
    S.setup.tapped = true;
    setupSave();
  }
  setTimeout(paintSetup, 0);
  edSnapTake();
  if (lyrTextDiffers()) {
    applyLyricText();
    setStatus('Your text changes are now used.');
  } // typed lines are used before timing
  $('#lyrCheckNote').hidden = true;
  timingTried();
  if (!S.lyrics.length) return;
  let i = S.lyrics.findIndex((l) => l.t == null);
  if (i < 0) i = 0;
  const prev = i > 0 ? S.lyrics[i - 1].t : null,
    from = prev != null ? Math.max(0, prev - 1) : Math.max(0, (S.lyrics[i].t != null ? S.lyrics[i].t : 0) - 4);
  S.loop.on = false;
  $('#loopOn').checked = false;
  updateLoopUI();
  app.setEdFold(true); // show the editor row, so Stop timing is in view
  S.tap = { i, hist: [] };
  S.lyrListI = null;
  $('#edLyrBox').hidden = false;
  $('#lyrBar').classList.add('tap');
  $('#lyrUndo').hidden = false;
  $('#lyrUndo').disabled = true;
  $('#lyrSkip').hidden = false;
  $('#lyrSkip').disabled = false;
  $('#lyrTapBtns').hidden = false;
  $('#lyrPlace').disabled = false;
  tapBtns();
  $('#lyrBar').hidden = false;
  $('#lyrTap').textContent = 'Stop timing';
  $('#edTimeBtn').textContent = 'Stop timing';
  $('#edTimeBtn').setAttribute('aria-pressed', 'true');
  S.lyrBarKey = null;
  updateLyricBar(from);
  app.edLaneClass();
  setStatus(
    'Tap the pitch graph to play when you are ready, then tap Place here (or press Space) at the start of each line. You can also pause, drag the playhead to the exact spot and tap Place here. Drag a line’s label on the graph to nudge it. Undo takes back the last placement or nudge (not Back or Skip).',
  );
  if (S.playing) stop();
  seek(from); // stay paused: the singer gets ready and presses play
  try {
    const c = ensureCtx();
    if (c.state !== 'running') c.resume();
  } catch (e) {} // wake the audio now, so the first play starts without a delay
  requestAnimationFrame(() => {
    const y = $('#lyrBar').getBoundingClientRect().top + window.scrollY - 6;
    window.scrollTo({ top: Math.max(0, y), behavior: 'smooth' });
  });
}
export function stopTap() {
  if (!S.tap) return;
  S.tap = null;
  S.stripTok = (S.stripTok || 0) + 1;
  app.edLaneClass();
  setTimeout(paintSetup, 0);
  $('#edLyrBox').hidden = true;
  $('#lyrUndo').hidden = true;
  $('#lyrSkip').hidden = true;
  $('#lyrTapBtns').hidden = true;
  $('#lyrBar').classList.remove('tap');
  $('#lyrTap').textContent = 'Tap to time';
  $('#edTimeBtn').textContent = 'Time lyrics';
  $('#edTimeBtn').setAttribute('aria-pressed', 'false');
  S.lyrBarKey = null;
  updateLyricBar(songTime());
}
export function tapNow() {
  if (!S.tap || S.review || S.tap.i >= S.lyrics.length) return;
  // playing: allow for reaction time; paused: the playhead was placed by hand, use it as it is
  const t = S.playing ? lyrT(songTime() - ((S.pdelay || 0) + 0.12) * S.rate) : lyrT(S.pos);
  const i = S.tap.i,
    rec = { i, t: S.lyrics[i].t, cleared: [] };
  S.lyrics[i].t = t;
  S.tap.i++;
  for (let j = S.tap.i; j < S.lyrics.length; j++) {
    if (S.lyrics[j].t != null && S.lyrics[j].t < t) {
      rec.cleared.push([j, S.lyrics[j].t]);
      S.lyrics[j].t = null;
    }
  }
  S.tap.hist.push(rec);
  $('#lyrUndo').disabled = false;
  $('#lyrSkip').disabled = S.tap.i >= S.lyrics.length;
  tapBtns();
  if (S.tap.i >= S.lyrics.length)
    setStatus('All lines timed. Tap Undo to redo the last one, or Stop timing when you are happy.');
  else if (!S.playing)
    setStatus('Line ' + (i + 1) + ' set at ' + fmtT1(t) + '. Move the playhead to the next line and tap Place here.');
  S.lyrBarKey = null;
  lyrChanged();
}
export function tapSkip() {
  if (!S.tap || S.tap.i >= S.lyrics.length) return;
  const i = S.tap.i;
  S.tap.i++; // moving between lines is not an edit, so Undo ignores it
  const nx = S.lyrics[S.tap.i];
  if (!nx) setStatus('All lines done. Tap Back to go back, or Stop timing when you are happy.');
  else {
    setStatus(
      'Skipped “' +
        S.lyrics[i].text +
        '”' +
        (S.lyrics[i].t != null ? ' (kept at ' + fmtT1(S.lyrics[i].t) + ')' : '') +
        '. Next: ' +
        nx.text,
    );
    if (nx.t != null) seek(S.playing ? Math.max(0, nx.t - 2) : nx.t);
  } // jump to the next line (playing: with a short run-up, like Back)
  $('#lyrSkip').disabled = S.tap.i >= S.lyrics.length;
  tapBtns();
  S.lyrBarKey = null;
  lyrChanged();
}
// lyric timing: when you move the playhead by hand, the active line becomes the next one after the playhead
// (lines placed at or before it count as passed), so Place here, Skip and Back work from where you are
export function tapFollow() {
  if (!S.tap || S.playing) return;
  const pos = S.pos + 0.001;
  let j = -1;
  S.lyrics.forEach((l, k) => {
    if (l.t != null && l.t <= pos) j = k;
  });
  const i = Math.min(S.lyrics.length, j + 1);
  if (i === S.tap.i) return;
  S.tap.i = i;
  $('#lyrSkip').disabled = i >= S.lyrics.length;
  tapBtns();
  S.lyrBarKey = null;
  updateLyricBar(S.pos);
}
// lines you added (or whose time you cleared) that have no start time: edits can't be suggested until every one is timed
export function timingTried() {
  if (S.needTiming) {
    S.needTiming = false;
    $('#lyrCheckNote').hidden = true;
    paintSuggest();
  }
}
// while timing: tap a line in the table to make it the one Place here times (the playhead stays where it is)
function tapPick(i) {
  if (!S.tap || i < 0 || i >= S.lyrics.length) return;
  S.tap.i = i;
  $('#lyrSkip').disabled = false;
  tapBtns();
  S.lyrBarKey = null;
  updateLyricBar(songTime());
  setStatus('Next to place: “' + S.lyrics[i].text + '”. Tap Place here at its start.');
}
function tapBtns() {
  if (!S.tap) return;
  $('#lyrBack').disabled = S.tap.i <= 0;
  $('#lyrPlace').disabled = S.tap.i >= S.lyrics.length;
}
// Back: step to the previous line and keep every time as it is (the mirror of Skip); tap Place here to re-time it
export function tapBack() {
  if (!S.tap || S.tap.i <= 0) return;
  const from = S.tap.i,
    p = from - 1,
    L = S.lyrics[p];
  S.tap.i = p; // not an edit: Undo ignores it
  if (L.t != null) seek(S.playing ? Math.max(0, L.t - 2) : L.t); // playing: a short run-up so you can place it again
  setStatus(
    'Back to “' +
      L.text +
      '”' +
      (L.t != null ? ' (kept at ' + fmtT1(L.t) + ')' : '') +
      '. Place here to re-time it, or Skip to keep it.',
  );
  $('#lyrSkip').disabled = S.tap.i >= S.lyrics.length;
  tapBtns();
  S.lyrBarKey = null;
  lyrChanged();
}
export function tapUndo() {
  if (!S.tap || !S.tap.hist.length) return;
  const rec = S.tap.hist.pop();
  S.lyrics[rec.i].t = rec.t;
  rec.cleared.forEach(([j, t]) => {
    S.lyrics[j].t = t;
  });
  S.tap.i = rec.moved ? rec.back : rec.i;
  $('#lyrSkip').disabled = S.tap.i >= S.lyrics.length;
  tapBtns();
  $('#lyrUndo').disabled = !S.tap.hist.length;
  setStatus(rec.moved ? 'Move undone.' : 'Undone. Place here again for: ' + S.lyrics[rec.i].text);
  S.lyrBarKey = null;
  lyrChanged();
}
function fitTapLine() {
  const el = $('#lyrNow');
  el.style.fontSize = '';
  if (!S.tap && !S.editMode) return;
  let fs = parseFloat(getComputedStyle(el).fontSize);
  while (el.scrollWidth > el.clientWidth + 1 && fs > 14) {
    fs -= 1;
    el.style.fontSize = fs + 'px';
  }
}
window.addEventListener('resize', () => {
  if (S.tap || S.editMode) fitTapLine();
  barBox = null; // the bar's width and font change with the screen: measure again
  S.lyrBarKey = null;
});

// ----- a long lyric line in parts, so the bar keeps one line (3.2.3) -----
let barBox = null; // the bar's font and width, measured once (reading them every frame would slow drawing down)
let measure = null; // a canvas that measures text without touching the page
const PARTS = new Map();
function partsOf(text) {
  const el = $('#lyrNow');
  if (!barBox) {
    if (!el.clientWidth) return [text || '']; // the bar is hidden: nothing to measure yet
    barBox = { w: el.clientWidth - 2, font: getComputedStyle(el).font };
  }
  const key = barBox.font + '|' + barBox.w + '|' + text;
  let parts = PARTS.get(key);
  if (!parts) {
    measure = measure || document.createElement('canvas').getContext('2d');
    measure.font = barBox.font;
    parts = splitToFit(text, (t) => measure.measureText(t).width <= barBox.w);
    if (PARTS.size > 500) PARTS.clear();
    PARTS.set(key, parts);
  }
  return parts;
}
// when each part of line i starts, worked out once per line (and again when the notes change)
let partsMemo = { key: '' };
function startsOf(i, cur, nxt, j, parts) {
  const key = i + '|' + cur.t + '|' + (nxt ? nxt.t : '') + '|' + parts.join('/');
  if (partsMemo.key !== key || partsMemo.onsets !== S.onsets) {
    let end = nxt ? lineGap(cur, nxt, j) : cur.t + 8; // the end of the phrase: where its singing stops
    if (!(end > cur.t)) end = nxt ? nxt.t : cur.t + 8;
    const notes = (S.onsets || []).map((o) => o.t);
    partsMemo = { key, onsets: S.onsets, starts: partStarts(parts, cur.t, end, notes) };
  }
  return partsMemo.starts;
}
// where the singing before a lyric line stops (end of the pitch line of the phrase before it), cached per line
function lineGap(cur, nxt, j) {
  const c = S.lyrGap || (S.lyrGap = {}),
    k = j + '@' + nxt.t + '@' + (cur ? cur.t : '-');
  if (c.tM !== S.tM || c.n !== S.lyrics.length) {
    for (const x in c) delete c[x];
    c.tM = S.tM;
    c.n = S.lyrics.length;
  }
  if (c[k] == null) {
    let from = cur && cur.t != null ? cur.t : 0;
    const T = S.tT,
      M = S.tM;
    if (T && M && T.length) {
      let i = idxAt(Math.max(0, nxt.t - 0.15));
      while (i > 0 && T[i] >= nxt.t - 0.15) i--;
      while (i > 0 && isNaN(M[i]) && T[i] > from) i--;
      if (T[i] > from && !isNaN(M[i])) from = T[i];
    }
    c[k] = from;
  }
  return c[k];
}
// a long rest before a line: more than 2 bars without singing (4 s when the song has no beat grid)
function lyrLongRest(cur, nxt, j) {
  const rest = nxt.t - lineGap(cur, nxt, j);
  if (!S.beat) return rest > 4;
  const bar = segAt(nxt.t).P * beatsPerBar();
  return rest > 2 * bar + 0.05;
}
export function updateLyricBar(now) {
  const bar = $('#lyrBar'),
    show = S.lyrShow && S.lyrics.length > 0;
  if (!show && !S.tap) {
    bar.hidden = true;
    return;
  }
  bar.hidden = false;
  let key,
    nowTxt,
    nextTxt,
    waiting = false;
  if (S.tap) {
    const L = S.lyrics[S.tap.i];
    key = 'tap' + S.tap.i + (S.playing ? 'p' : 's');
    nowTxt = L ? L.text : 'End of the lyrics';
    nextTxt = L && S.lyrics[S.tap.i + 1] ? S.lyrics[S.tap.i + 1].text : '';
    var prevTxt = S.lyrics[S.tap.i - 1] ? S.lyrics[S.tap.i - 1].text : '';
    key += '|' + prevTxt + '|' + nowTxt + '|' + nextTxt;
  } else {
    const i = lyricIndexAt(now + 0.05),
      j = nextTimedAfter(i);
    const cur = i >= 0 ? S.lyrics[i] : null,
      nxt = j >= 0 ? S.lyrics[j] : null;
    const secs = nxt ? Math.max(0, Math.ceil(nxt.t - now)) : 0,
      startsIn = 'starts in ' + secs + ' s';
    if (cur && nxt == null && now - cur.t > 8) {
      key = 'end';
      nowTxt = '';
      nextTxt = '';
    } else if (!cur) {
      key = 'pre' + j + '-' + secs;
      nowTxt = nxt ? partsOf(nxt.text)[0] : '';
      nextTxt = nxt && nxt.t - now < 60 ? startsIn : '';
      waiting = true;
    } else if (
      !cur.listen && // a warm-up's example has no notes to sing: its line stays until it is your turn (3.7.0)
      nxt &&
      nxt.t > now &&
      now > lineGap(cur, nxt, j) + 0.05 &&
      nxt.t - lineGap(cur, nxt, j) > Math.max(0.8, S.beat ? beatP(nxt.t) : 0)
    ) {
      // the phrase is sung (its pitch line ended): the line goes, the coming line waits
      const long = lyrLongRest(cur, nxt, j);
      key = 'w' + j + (long ? '-' + secs : '');
      const parts = partsOf(nxt.text);
      nowTxt = parts[0];
      nextTxt = long ? startsIn : parts[1] || '';
      waiting = true;
    } // a long rest: "starts in … s", as before the first line
    else {
      // a line too long for the bar comes in parts; the next part (or the next line) waits below it
      const parts = partsOf(cur.text);
      const k = parts.length > 1 ? partAt(startsOf(i, cur, nxt, j, parts), now) : 0;
      key = 'l' + i + '-' + j + '-' + k + '/' + parts.length;
      nowTxt = parts[k];
      nextTxt = k + 1 < parts.length ? parts[k + 1] : nxt ? partsOf(nxt.text)[0] : '';
    }
  }
  if (key === S.lyrBarKey) return;
  S.lyrBarKey = key;
  const pv = $('#lyrPrev');
  pv.hidden = !S.tap;
  pv.textContent = S.tap ? prevTxt : '';
  $('#lyrNow').textContent = nowTxt;
  $('#lyrNext').textContent = nextTxt;
  fitTapLine();
  $('#lyrNow').classList.toggle('waiting', waiting);
  const li = S.tap ? S.tap.i : lyricIndexAt(now + 0.05);
  document.querySelectorAll('.lyr-row').forEach((r) => r.classList.toggle('cur', +r.dataset.i === li));
  if (S.tap && S.lyrListI !== li) {
    S.lyrListI = li;
    lyrListFollow();
  }
}
// while timing, the timing table scrolls with the active line: it sits second from the top (the line before it stays in view)
function lyrListFollow() {
  const list = $('#lyrList');
  if (!list || list.hidden) return;
  const r = list.querySelector('.lyr-row.cur');
  if (!r) {
    if (S.tap && S.tap.i >= S.lyrics.length) list.scrollTo({ top: list.scrollHeight, behavior: 'smooth' });
    return;
  }
  const prev = r.previousElementSibling;
  list.scrollTo({ top: prev ? prev.offsetTop : 0, behavior: 'smooth' });
}
