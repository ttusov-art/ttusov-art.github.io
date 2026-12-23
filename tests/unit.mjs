// Unit tests for js/lib/ (no browser needed):  node tests/unit.mjs
import assert from 'node:assert/strict';
import { deflateRawSync } from 'node:zlib';
import { contourOf, f2m, m2f, median, noteName, widenRange, yinTrack } from '../js/lib/pitch.js';
import { detectBeatGrid } from '../js/lib/beats.js';
import { fft } from '../js/lib/fft.js';
import { audioChroma, combineChroma, keyScores, lineChroma } from '../js/lib/key.js';
import { barPos, beatSegs, beatsIn, gridAt, lineAt, lineEvery, segAt, stepGrid } from '../js/beat.js';
import { oldSongs } from '../js/choices.js';
import { S } from '../js/state.js';
import { centsDiff, grade, idxAt, targetAt, tgNear } from '../js/target.js';
import { songTime, visTime } from '../js/time.js';
import { alignLines, diffCount, diffText, hasUnsent, lineDiff, lyricDiff, songDiff, unrle } from '../js/lib/diff.js';
import { directUrl, slugOf } from '../js/share.js';
import { chordOf, keyName, keyShort, relKey, scaleSpelling } from '../js/lib/music.js';
import { decCount, decOf, ownWhat, sugChanges, sugWhat } from '../js/lib/changes.js';
import { openZip, readZip, zipBlob } from '../js/lib/zip.js';
import { esc, fmtDur, fmtLeft, fmtMB, fmtT, fmtT1 } from '../js/lib/format.js';
import { newerVersion } from '../js/lib/version.js';
import { phraseEnd, practiceTime } from '../js/bookmarks.js';
import { typeOfPart, VOICE_TYPES, WARMUPS, warmupPlan } from '../js/lib/warmup.js';
import { forget, onSaveFailed, readJSON, readText, save, saveJSON } from '../js/prefs.js';
import { newOnsets, scoreOnsets } from '../js/timing.js';
import { gradeOf, judge } from '../js/judge.js';
import { clapDelay, findClaps } from '../js/lib/claps.js';
import { repeats, replacesLast, shares, together } from '../js/lib/session.js';
import { wavBytes } from '../js/lib/wav.js';
import { partAt, partStarts, splitToFit } from '../js/lib/lyric-parts.js';
import { checkupChoices, lineLabel, lineStretch, timedLines } from '../js/lib/checkup-parts.js';
import { bestColumn, cleanCell, fitRows, isSung, linesInCell, sectionsOf, sectionType, sheetColumns, sheetMap } from '../js/lib/lyric-sheet.js';

let count = 0;
async function test(name, run) {
  await run();
  count++;
  console.log('  ok   ' + name);
}

await test('version numbers are compared as numbers', () => {
  assert.ok(newerVersion('3.0.1', '3.0.0'));
  assert.ok(newerVersion('3.10.0', '3.9.9'));
  assert.ok(newerVersion('4.0.0', '3.9.9'));
  assert.ok(!newerVersion('3.0.0', '3.0.0'));
  assert.ok(!newerVersion('3.0.0', '3.0.1'));
  assert.ok(!newerVersion('2026-12-17 a', '3.0.0'));
});

await test('times and sizes as text', () => {
  assert.equal(fmtT(61.9), '1:01');
  assert.equal(fmtT(-3), '0:00');
  assert.equal(fmtT1(61.25), '1:01.3');
  assert.equal(fmtT1(59.96), '1:00.0');
  assert.equal(fmtT1(9.96), '0:10.0');
  assert.equal(fmtT1(0), '0:00.0');
  assert.equal(fmtT1(125.04), '2:05.0');
  assert.equal(fmtMB(12e6), '12 MB');
  assert.equal(fmtMB(2.4e9), '2.4 GB');
  assert.equal(fmtLeft(90), '2 min');
  assert.equal(fmtDur(3700), '1 h 2 min');
});

await test('keys: names and spelling', () => {
  const fSharp = { tonic: 6, mode: 'major' };
  assert.equal(keyName(fSharp), 'F♯ major');
  assert.equal(keyShort({ tonic: 6, mode: 'minor' }), 'F♯m');
  assert.deepEqual(relKey({ tonic: 0, mode: 'major' }), { tonic: 9, mode: 'minor' });
  assert.deepEqual(relKey({ tonic: 9, mode: 'minor' }), { tonic: 0, mode: 'major' });
  assert.equal(scaleSpelling(fSharp)[5], 'E♯'); // not F
  assert.equal(scaleSpelling({ tonic: 5, mode: 'major' })[10], 'B♭');
  for (const mode of ['major', 'minor'])
    for (let tonic = 0; tonic < 12; tonic++) {
      const letters = Object.values(scaleSpelling({ tonic, mode })).map((x) => x[0]);
      assert.equal(new Set(letters).size, 7, keyName({ tonic, mode })); // every letter once
    }
});

await test('the key is found from the notes and from sound', async () => {
  const tune = [0, 4, 7, 0, 2, 4, 5, 7, 9, 11, 12, 0];
  for (let up = 0; up < 12; up++) {
    const best = keyScores(combineChroma(null, lineChroma(tune.map((x) => 48 + up + x))))[0];
    assert.deepEqual([best.tonic, best.mode], [up, 'major']);
  }
  const sr = 11025; // an A minor chord with the E and A again above
  const x = Float32Array.from({ length: sr * 2 }, (_, i) =>
    [57, 60, 64, 69].reduce((sum, m) => sum + 0.2 * Math.sin((2 * Math.PI * m2f(m) * i) / sr), 0),
  );
  const best = keyScores(combineChroma(await audioChroma(x, sr), lineChroma([])))[0];
  assert.deepEqual([best.tonic, best.mode], [9, 'minor']);
});

await test('zoomed out, the beat lines thin out to bars (3.2.22)', () => {
  assert.equal(lineEvery(20, 4), 1); // room: every beat
  assert.equal(lineEvery(13, 4), 4); // tight: bars only
  assert.equal(lineEvery(5, 4), 8); // bars too close: every 2nd bar
  assert.equal(lineEvery(2, 3), 12); // 3/4 time, very far out: every 4th bar
  S.beat = { bpm: 120, offset: 0.1, bar: 0.6, bpb: 4 };
  S.dur = 10;
  const shown = [];
  beatsIn(0, 5, 1, (t, k, s) => lineAt(k, s, 4) && shown.push(+t.toFixed(2)));
  assert.deepEqual(shown, [0.6, 2.6, 4.6]); // only beat 1 of each bar
});

await test('the beat grid: sections, nearest line, bars', () => {
  S.beat = { bpm: 120, offset: 0.1, bar: 0.6, bpb: 3, changes: [{ t: 3.3, bpm: 60, bar: null }] };
  S.dur = 10;
  assert.deepEqual([segAt(3.2).i, segAt(3.3).i, beatSegs().length], [0, 1, 2]);
  assert.ok(Math.abs(gridAt(1.3, 1) - 1.1) < 1e-9);
  assert.ok(Math.abs(gridAt(1.3, 2) - 1.35) < 1e-9);
  const beats = [];
  beatsIn(0, 5, 1, (t, k, s) => beats.push([+t.toFixed(2), barPos(k, s)]));
  assert.deepEqual(beats, [
    [0.1, 2],
    [0.6, 0],
    [1.1, 1],
    [1.6, 2],
    [2.1, 0],
    [2.6, 1],
    [3.1, 2],
    [3.3, 0],
    [4.3, 1],
  ]);
  assert.ok(Math.abs(stepGrid(3.3, 1, true) - 4.3) < 1e-9);
  S.beat = null;
  assert.equal(stepGrid(2.1, 1), 2.25);
});

await test('the target note, and how close a voice is to it', () => {
  S.tT = Float32Array.from({ length: 200 }, (_, i) => i / 100);
  S.tM = S.tT.map((t) => (t < 0.5 ? NaN : t < 1 ? 60 : 62));
  S.onsets = [];
  assert.ok(Number.isNaN(targetAt(0.2)));
  assert.deepEqual([targetAt(0.7), targetAt(1.5), idxAt(1.5)], [60, 62, 150]);
  assert.ok(Number.isNaN(targetAt(5)));
  assert.equal(tgNear(0.97, 62.1), 62); // a little early is not a wrong note
  assert.equal(tgNear(0.7, 62.1), 60);
  assert.equal(S.fbLevel, 'gentle'); // the default since 3.2.38 (nothing saved on this device)
  assert.deepEqual(
    [70, -140, 160].map((c) => grade(c)),
    ['good', 'near', 'off'],
  );
  S.fbLevel = 'normal';
  assert.deepEqual(
    [40, -80, 140].map((c) => grade(c)),
    ['good', 'near', 'off'],
  );
  assert.equal(grade(70, 1.5), 'good');
  assert.equal(centsDiff(72.5, 60), 1250);
  S.ignoreOct = true;
  assert.equal(centsDiff(72.5, 60), 50);
  S.ignoreOct = false;
});

await test('the time of the song, and of the picture', () => {
  Object.assign(S, { pos: 7, pos0: 2, startAt: 10, rate: 0.5, pdelay: 0.2, ctx: { currentTime: 14 } });
  assert.deepEqual([songTime(), visTime()], [7, 7]);
  S.playing = true;
  assert.deepEqual([songTime(), visTime()], [4, 3.9]);
  S.playing = false;
});

await test('chord mode: the triad of the key on each note', () => {
  const c = { tonic: 0, mode: 'major' };
  assert.deepEqual(chordOf(60, c), [60, 64, 67]); // C E G
  assert.deepEqual(chordOf(62, c), [62, 65, 69]); // D F A
  assert.deepEqual(chordOf(71, c), [71, 74, 77]); // B D F
  assert.deepEqual(chordOf(61, c), [61, 65, 68]); // outside the key: major
});

await test('the changes of a suggestion: order, words and decisions', () => {
  const it = {
    notes: [{ i0: 250, i1: 349, t0: 2.5, t1: 3.49, old: [], m: [] }],
    lyrics: [
      { k: 'del', oldText: 'gone', old: 5 },
      { text: 'old style', old: 1, t: 1.5 }, // no kind: how the first versions sent a new time
      { k: 'add', text: 'new', t: null, after: null },
    ],
    decisions: { notes: ['acc'], lyrics: ['rej', 'acc'] },
  };
  const ch = sugChanges(it);
  assert.deepEqual(ch.map(sugWhat), [
    'Lyric “old style”: 0:01.0 → 0:01.5',
    'Notes 0:02.5–0:03.5',
    'Remove lyric line: “gone”',
    'New lyric line: “new” at the start',
  ]);
  assert.deepEqual(
    ch.map((c) => decOf(it, c)),
    ['acc', 'acc', 'rej', 'rej'],
  );
  assert.deepEqual(decCount(it), { acc: 2, all: 4 });
  assert.equal(ownWhat(ch[2]), 'You added the lyric line “gone” at 0:05.0');
});

await test('text for the page: nothing typed becomes HTML', () => {
  assert.equal(esc('<b title="x">&'), '&lt;b title=&quot;x&quot;&gt;&amp;');
  assert.equal(esc(null), '');
});

await test('notes and frequencies', () => {
  assert.equal(noteName(60), 'C4');
  assert.equal(noteName(70), 'B♭4');
  // more rows on both sides; enough already: as it was; at the ends of the piano it moves instead
  assert.deepEqual(widenRange(46, 62, 39), { lo: 35, hi: 73 });
  assert.deepEqual(widenRange(40, 80, 39), { lo: 40, hi: 80 });
  assert.deepEqual(widenRange(24, 38, 40), { lo: 21, hi: 60 });
  assert.deepEqual(widenRange(90, 106, 40), { lo: 69, hi: 108 });
  assert.equal(f2m(440), 69);
  assert.ok(Math.abs(m2f(57) - 220) < 1e-9);
  assert.equal(median([3, 1, 2]), 2);
  assert.equal(median([1, 2, 3, 10]), 2.5);
});

await test('the Fourier transform finds a frequency and can be undone', () => {
  const n = 64;
  const wave = Float64Array.from({ length: n }, (_, i) => Math.cos((2 * Math.PI * 5 * i) / n));
  const re = wave.slice();
  const im = new Float64Array(n);
  fft(re, im);
  assert.ok(Math.abs(re[5] - n / 2) < 1e-9 && Math.abs(re[6]) < 1e-9);
  fft(re, im, true);
  wave.forEach((v, i) => assert.ok(Math.abs(re[i] - v) < 1e-12));
});

await test('the pitch tracker hears the right notes, and silence as no note', async () => {
  const sr = 11025;
  const notes = [50, 57, null, 62]; // D3, A3, silence, D4: one second each
  const x = new Float32Array(sr * notes.length);
  for (let i = 0; i < x.length; i++) {
    const note = notes[Math.floor(i / sr)];
    if (note !== null) x[i] = 0.4 * Math.sin((2 * Math.PI * m2f(note) * i) / sr);
  }
  const track = await yinTrack(x, sr, 70, 700);
  const line = contourOf(track);
  notes.forEach((note, second) => {
    const heard = line[Math.round((second + 0.5 - track.t0) / track.hop)];
    if (note === null) assert.ok(Number.isNaN(heard));
    else assert.ok(Math.abs(heard - note) < 0.2, `${heard} instead of ${note}`);
  });
});

await test('the beat finder finds the tempo and a tempo change', async () => {
  const sr = 11025;
  const x = new Float32Array(sr * 100);
  for (let i = 0; i < x.length; i++) {
    const t = i / sr;
    const beat = t < 48 ? t % 0.6 : (t - 48) % (60 / 130); // 100 BPM, then 130 BPM
    x[i] = 0.8 * Math.exp(-beat * 60) * Math.sin(2 * Math.PI * 90 * beat);
  }
  const grid = await detectBeatGrid(x, sr);
  assert.ok(Math.abs(grid.bpm - 100) < 0.3, String(grid.bpm));
  assert.equal(grid.changes.length, 1);
  assert.ok(
    Math.abs(grid.changes[0].bpm - 130) < 0.4 && Math.abs(grid.changes[0].t - 48) < 4,
    JSON.stringify(grid.changes),
  );
});

await test('changed notes are found, and putting them in gives the new line', () => {
  const base = Float32Array.from({ length: 200 }, (_, i) => (i < 20 ? NaN : 60));
  const now = base.slice();
  now.fill(62, 50, 70); // a wrong note
  now.fill(NaN, 150, 160); // a rest
  const times = base.map((_, i) => i * 0.01);
  const changes = lineDiff(base, now, times);
  assert.deepEqual(
    changes.map((c) => [c.i0, c.i1]),
    [
      [50, 69],
      [150, 159],
    ],
  );
  const again = base.slice();
  changes.forEach((c) => again.set(unrle(c.m), c.i0));
  assert.deepEqual(again, now);
  assert.deepEqual(lineDiff(base, base, times), []);
});

await test('changed lyrics: new time, new words, added and removed lines', () => {
  const base = [
    { t: 1, text: 'a' },
    { t: 2, text: 'b' },
    { t: 3, text: 'c' },
    { t: 4, text: 'd' },
  ];
  const now = [
    { t: 1.5, text: 'a' },
    { t: 2, text: 'B' },
    { t: 3, text: 'c' },
    { t: 4, text: 'd' },
    { t: 5, text: 'e' },
  ];
  assert.deepEqual(
    lyricDiff(base, now).map((c) => c.k),
    ['time', 'text', 'add'],
  );
  assert.deepEqual(
    lyricDiff(base, base.slice(1)).map((c) => [c.k, c.oldText]),
    [['del', 'a']],
  );
  assert.deepEqual(
    alignLines(['x', 'y'], ['x', 'y']).map((o) => o.op),
    ['same', 'same'],
  );
});

await test('only edits made after the last suggestion count as new', () => {
  const line = (v) => new Float32Array(100).fill(v);
  const song = { hop: 0.01, t0: 0, contour: line(61), lyrics: [], base: { contour: line(60), lyrics: [] } };
  assert.equal(diffCount(songDiff(song)), 1);
  assert.equal(diffText(songDiff(song)), '1 change to the notes');
  assert.ok(hasUnsent(song));
  assert.ok(!hasUnsent({ ...song, sent: { contour: line(61), lyrics: [] } }));
});

await test('share links', () => {
  assert.equal(
    directUrl('https://www.dropbox.com/scl/fi/x/T.zip?rlkey=1&dl=0'),
    'https://dl.dropboxusercontent.com/scl/fi/x/T.zip?rlkey=1&dl=1',
  );
  assert.throws(() => directUrl('https://drive.google.com/file/d/1'), /Google Drive/);
  assert.throws(() => directUrl('https://www.dropbox.com/scl/fo/x'), /folder/);
  assert.throws(() => directUrl('hello'), /does not look like a link/);
  assert.equal(slugOf('Alto 1'), 'alto-1');
  assert.equal(slugOf('Männer – Baß'), 'manner-ba');
});

await test('a zip file written by the app can be read back both ways', async () => {
  const data = new Uint8Array(5000).map((_, i) => i * 7);
  const zip = await zipBlob([
    { name: 'songs/é ß.bin', data },
    { name: 'empty.txt', data: new Uint8Array(0) },
  ]);
  const whole = await readZip(await zip.arrayBuffer());
  assert.deepEqual(whole['songs/é ß.bin'], data);
  assert.equal(whole['empty.txt'].length, 0);
  const sliced = await openZip(zip);
  assert.deepEqual(sliced.names, ['songs/é ß.bin', 'empty.txt']);
  assert.equal(sliced.size('songs/é ß.bin'), 5000);
  assert.deepEqual(new Uint8Array(await (await sliced.get('songs/é ß.bin')).arrayBuffer()), data);
  assert.equal(await sliced.get('not there'), null);
});

await test('compressed zip files can be read too', async () => {
  // the app's own zip with its one stored file swapped for compressed data
  const text = new TextEncoder().encode('la '.repeat(400));
  const packed = new Uint8Array(deflateRawSync(text));
  const bytes = new Uint8Array(await (await zipBlob([{ name: 'a.txt', data: packed }])).arrayBuffer());
  const view = new DataView(bytes.buffer);
  const central = view.getUint32(bytes.length - 22 + 16, true);
  view.setUint16(8, 8, true); // method 8 = deflate, in both headers
  view.setUint16(central + 10, 8, true);
  assert.deepEqual((await readZip(bytes.buffer))['a.txt'], text);
  const entry = await (await openZip(new Blob([bytes]))).get('a.txt');
  assert.deepEqual(new Uint8Array(await entry.arrayBuffer()), text);
});

await test('files that are not zips are refused', async () => {
  await assert.rejects(readZip(new ArrayBuffer(100)), /not a zip file/);
  await assert.rejects(openZip(new Blob(['x'.repeat(100)])), /not a Part Coach backup/);
});

await test('lyrics sheet: the column of a part', () => {
  const cols = ['Soprano 1', 'Soprano 2', 'A1', 'A2', 'Tenors', 'Bass'];
  assert.equal(bestColumn(cols, 'Alto 2'), 3);
  assert.equal(bestColumn(cols, 'Soprano 1'), 0);
  assert.equal(bestColumn(cols, 'Tenor'), 4);
  assert.equal(bestColumn(['Men', 'Women'], 'Choir'), 0); // no voice in any name: the first one
  assert.equal(bestColumn(['Alto 1', 'Alto 2'], 'Tenor'), -1);
});

await test('lyrics sheet: which cell is sung when', () => {
  const sheet = {
    cols: ['S', 'T'],
    rows: [
      { label: 'Intro', cells: ['x', '(hum)'] },
      { label: 'Verse 1', cells: ['x', 'Over the hill ——'] },
      { label: null, cells: ['x', 'we sing, we sing'] },
      { label: 'Chorus', cells: ['x', 'something else'] },
    ],
  };
  const lyrics = [
    { text: 'Over the hill', t: 2 },
    { text: 'We sing', t: 6 },
    { text: 'we sing!', t: 8 },
  ];
  assert.equal(cleanCell('Over the hill ——'), 'Over the hill');
  assert.ok(!isSung('(hum)') && !isSung('12.') && !isSung(''));
  assert.deepEqual(sheetColumns(sheet)[1].lines, ['Over the hill', 'we sing, we sing', 'something else']);
  const { mine, spans } = sheetMap(sheet, lyrics, 'Bass'); // no bass column: the one with your text
  assert.equal(mine, 1);
  assert.deepEqual([spans[0], spans[1], spans[3]], [null, { a: 2, b: 6 }, null]);
  assert.deepEqual(linesInCell(lyrics, spans[2]).map((x) => [x.text, x.a]), [['We sing', 6], ['we sing!', 8]]);
  assert.deepEqual(sectionsOf(sheet, lyrics, 'Tenor'), [{ label: 'Verse 1', t: 2, sec: true }]);
  assert.deepEqual(sectionsOf(null, lyrics, 'Tenor').map((x) => x.sec), [false, false, false]);
  assert.deepEqual(['Pre-chorus', 'Refrain', 'Strophe 2', 'Outro', 'Solo'].map(sectionType), ['pre', 'chorus', 'verse', 'intro', null]);
});

await test('lyrics sheet: chopped rows are joined, and a rebuild starts from the PDF again', () => {
  const rows = [
    { label: 'Verse', cells: ['Over', 'ah'] },
    { label: null, cells: ['the hill', 'ah'] },
    { label: null, cells: ['we sing', null] },
  ];
  const lyrics = [{ text: 'Over the hill', t: null }, { text: 'We sing', t: null }];
  const joined = [{ label: 'Verse', cells: ['Over the hill', 'ah ah'] }, { label: null, cells: ['we sing', null] }];
  assert.deepEqual(fitRows({ cols: ['T', 'B'], rows }, lyrics, 'Tenor'), joined);
  assert.deepEqual(fitRows({ cols: ['T', 'B'], rows: joined, rows0: rows }, lyrics, 'Tenor'), joined);
});

await test('claps: found in the sound, and how late they were', () => {
  const sr = 16000,
    times = Array.from({ length: 15 }, (_, k) => 50.5 + k * 0.75);
  const record = (claps) => {
    const x = new Float32Array(sr * 13);
    for (const t of claps) for (let i = 0; i < 200; i++) x[Math.round((t - 50) * sr) + i] = (i % 2 ? 0.5 : -0.5) * Math.exp(-i / 40);
    return findClaps([{ t: 50, d: x }], sr);
  };
  const late = clapDelay(record(times.map((t) => t + 0.3)), times);
  assert.ok(late.ok && late.n === 15 && Math.abs(late.ms - 300) <= 4, JSON.stringify(late));
  const slow = clapDelay(record(times.map((t) => t + 0.9)), times); // more than one beat late
  assert.ok(slow.ok && Math.abs(slow.ms - 900) <= 4, JSON.stringify(slow));
  assert.equal(clapDelay(record([]), times).msg, 'The microphone heard almost nothing.');
  assert.match(clapDelay(record(times.slice(0, 4)), times).msg, /Only 4 claps/);
  const twice = times.flatMap((t) => [t + 0.3, t + 0.3 + 0.375]);
  assert.match(clapDelay(record(twice), times).msg, /Many claps were off the beat|of the 15 claps/);
});

await test('a recording as a WAV file', () => {
  const v = new DataView(wavBytes(new Float32Array([0, 0.5, -1, 2]), 8000, 0.5));
  assert.equal(v.byteLength, 52);
  assert.equal(v.getUint32(24, true), 8000);
  assert.deepEqual([0, 1, 2, 3].map((i) => v.getInt16(44 + i * 2, true)), [0, 8191, -16384, 32767]);
});

// a tune: [start, end, note] in seconds, the rest is silence
function tune(...parts) {
  S.tT = Float32Array.from({ length: 3000 }, (_, i) => i / 100);
  S.tM = new Float32Array(3000).fill(NaN);
  for (const [a, b, m] of parts) S.tM.fill(m, a * 100, b * 100);
  newOnsets();
}
// sings the tune: cents off and seconds late
function sing(cents, late) {
  S.timStat = { n: 0, good: 0, list: [] };
  S.timPass = { n: 0, good: 0 };
  S.pts = Array.from({ length: 1800 }, (_, i) => {
    const t = i / 60,
      m = S.tM[Math.round((t - late) * 100)] + cents / 100;
    return { t, m, c: isNaN(m) ? null : Math.abs(cents) <= 50 ? 'good' : 'near' };
  });
  scoreOnsets(30, () => false);
}

await test('note starts: entries, changes, the same note again; no glides or very short notes', () => {
  tune([1, 2, 60], [2, 3, 64], [3.06, 4, 64], [6, 6.05, 55], [8, 9, 55]);
  assert.deepEqual(S.onsets.map((o) => [Math.round(o.t * 100) / 100, o.m, o.kind]), [[1, 60, 'entry'], [2, 64, 'change'], [3.06, 64, 'entry'], [8, 55, 'entry']]);
});

await test('how late the note starts were', () => {
  tune([1, 2, 60], [2, 3, 64], [5, 6, 57]);
  sing(0, 0.2);
  assert.deepEqual(S.timStat.list.map((x) => Math.round(x.off * 10) / 10), [0.2, 0.2, 0.2]);
  assert.equal(S.timStat.good, 0);
});

await test('check-up: sections, scores and reasons', () => {
  tune(...Array.from({ length: 28 }, (_, i) => [i + 1, i + 2, 60 + (i % 5)]));
  S.dur = 30;
  S.lyrics = [1, 8, 15, 22].map((t, i) => ({ t, text: 'line ' + i }));
  const secs = [{ sec: true, t: 8, label: 'Verse' }, { sec: true, t: 22, label: 'Chorus' }];
  sing(0, 0);
  assert.deepEqual(judge(0, 30, secs).map((x) => [x.text, x.a, x.b, gradeOf(x.score)]), [['Start', 1, 8, 'good'], ['Verse', 8, 22, 'good'], ['Chorus', 22, 30, 'good']]);
  assert.deepEqual(judge(0, 30, []).map((x) => x.a), [1, 22]); // no sections: groups of about 15 s
  sing(-80, 0);
  const [flat] = judge(0, 30, []);
  assert.equal(gradeOf(flat.score), 'weak');
  assert.match(flat.why[0], /^a bit flat \(about 80 cents low\)/);
  S.lyrics = [];
});

await test('bookmarks: where a phrase ends, and how long practising takes', () => {
  const lines = [1, 6, 7, 30].map((t) => ({ t, text: '' }));
  assert.equal(phraseEnd(1, lines, 60), 6); // the next line
  assert.equal(phraseEnd(5.9, lines, 60), 30); // shorter than 3 s: one line more
  assert.equal(phraseEnd(26, lines, 60), 41); // just before the last line
  assert.equal(phraseEnd(30, lines, 40), 40); // not past the end of the song
  assert.equal(phraseEnd(5, [], 60), 20); // no lyrics: 15 s
  S.rate = 0.5;
  const bm = (uid, a, b) => ({ bm: { uid, a, b }, rep: 2 });
  assert.equal(practiceTime([bm('x', 0, 5), bm('x', 5, 10), bm('y', 0, 5)], 2), 60 + 4 + 3); // passages, pauses, one other song
  S.rate = 1;
});

await test('device storage: reads, saves, and says when a save fails', () => {
  const box = new Map();
  let full = false;
  globalThis.localStorage = {
    getItem: (k) => (box.has(k) ? box.get(k) : null),
    setItem: (k, v) => {
      if (full) throw new Error('QuotaExceededError');
      box.set(k, String(v));
    },
    removeItem: (k) => box.delete(k),
  };
  const told = [];
  onSaveFailed((what) => told.push(what));
  assert.deepEqual(readJSON('pc-x', []), []);
  assert.equal(readText('pc-x'), null);
  assert.ok(saveJSON('pc-x', [1, 2], 'the list'));
  assert.equal(box.get('pc-x'), '[1,2]'); // the same text as before prefs.js
  assert.deepEqual(readJSON('pc-x', []), [1, 2]);
  assert.deepEqual(readJSON('pc-x', {}), {}); // wrong shape
  box.set('pc-y', '{broken');
  assert.deepEqual(readJSON('pc-y', {}), {});
  assert.ok(save('pc-d', '140', 'the delay'));
  assert.equal(readText('pc-d'), '140');
  full = true;
  assert.equal(save('pc-d', '200', 'the delay'), false);
  assert.equal(readText('pc-d'), '140');
  assert.deepEqual(told, ['the delay']);
  forget('pc-d');
  assert.equal(readText('pc-d'), null);
  globalThis.localStorage = { getItem: () => { throw new Error('denied'); } };
  assert.equal(readText('pc-d'), null);
  assert.deepEqual(readJSON('pc-d', []), []);
  delete globalThis.localStorage;
  onSaveFailed(() => {});
});

await test('warm-ups: four fixed ones that fit every voice type', () => {
  assert.deepEqual(WARMUPS.map((w) => w.id), ['whole', 'lower', 'passaggio', 'higher']);
  for (const v of VOICE_TYPES) {
    const [whole, lower, pass, higher] = WARMUPS.map((w) => warmupPlan(w.id, v));
    for (const p of [whole, lower, pass, higher]) {
      assert.ok(p.secs > 240 && p.secs < 330, v.id + ' ' + p.secs); // about 5 minutes
      assert.ok(p.lo >= v.low && p.hi <= v.high, v.id + ' ' + p.lo + ' ' + p.hi); // never outside the voice type
      assert.ok(p.lines.every((l) => p.P[l.at].chord != null)); // every repeat starts with its chord
    }
    // every repeat has its example, and you then sing exactly those notes
    const shown = lower.P.flatMap((x, i) => (x.demo ? [[x.demo, lower.P.slice(i + 4, i + 4 + x.demo.length)]] : []));
    assert.equal(shown.length, lower.lines.length / 2);
    for (const [demo, sung] of shown) assert.deepEqual(demo, sung);
    assert.equal(lower.lo, v.low);
    assert.equal(higher.hi, v.high);
    // the passaggio warm-up goes through the zone from both sides
    assert.ok(pass.lo < v.turn[0] && pass.hi > v.turn[1]);
  }
  assert.deepEqual(warmupPlan('lower', VOICE_TYPES[4]), warmupPlan('lower', VOICE_TYPES[4])); // the same every time
  const of = (part, range) => typeOfPart(part, range).id;
  assert.deepEqual(['Soprano 1', 'Mezzo-soprano', 'Alto 2', 'Tenor', 'Bariton', 'Bass'].map((p) => of(p, 'low')), ['soprano', 'mezzo', 'alto', 'tenor', 'baritone', 'bass']);
  assert.deepEqual([of('Men', 'low'), of('Kids', 'high'), of('', 'low')], ['baritone', 'mezzo', 'baritone']);
});

await test('lyrics bar: a long line in parts that fit, and when each part starts', () => {
  const fits = (n) => (t) => t.length <= n; // "fits" here: at most n letters
  assert.deepEqual(splitToFit('Oh oh lonely water', fits(30)), ['Oh oh lonely water']);
  assert.deepEqual(splitToFit("Won't you let us go down to the river", fits(22)), ["Won't you let us go", 'down to the river']);
  const three = splitToFit('one two three four five six seven eight nine', fits(16));
  assert.equal(three.length, 3);
  assert.ok(three.every((p) => p.length <= 16));
  assert.equal(three.join(' '), 'one two three four five six seven eight nine'); // no word lost or moved
  assert.deepEqual(splitToFit('Supercalifragilistic word', fits(10)), ['Supercalifragilistic', 'word']); // a long word stays whole
  assert.deepEqual(splitToFit('  ', fits(10)), ['']);
  // 2 parts of 2 words over 8 notes: the second part starts at the 5th note
  const notes = [10, 10.5, 11, 11.5, 12, 12.5, 13, 13.5, 20];
  const starts = partStarts(['a b', 'c d'], 10, 14, notes);
  assert.deepEqual(starts, [10, 12]);
  assert.equal(partAt(starts, 11.9), 0);
  assert.equal(partAt(starts, 12), 1);
  assert.equal(partAt(starts, 30), 1);
  // too few notes: the time is shared by the words
  assert.deepEqual(partStarts(['a b c', 'd'], 0, 8, [0]), [0, 6]);
});

await test('check-up parts for a song without sections (3.2.26)', () => {
  const lines = timedLines([{ t: 12, text: 'Second line' }, { t: null, text: 'untimed' }, { t: 2, text: 'First line' }, { t: 30, text: '  ' }, { t: 40, text: 'Last one' }]);
  assert.deepEqual(lines.map((l) => l.t), [2, 12, 40]); // in order; untimed and empty lines left out
  const c = checkupChoices({ dur: 60, loop: { a: 20, b: 10 }, marks: [{ name: 'Bridge', a: 45, b: 75 }, { name: 'Tiny', a: 5, b: 6 }, { name: 'Intro', a: 0, b: 8 }] });
  assert.deepEqual(c.map((x) => [x.label, x.a, x.b]), [['Whole song', 0, 60], ['Your loop', 10, 20], ['Intro', 0, 8], ['Bridge', 45, 60]]);
  assert.equal(new Set(c.map((x) => x.key)).size, c.length); // every choice has its own key
  assert.equal(c[0].full, true);
  assert.deepEqual(checkupChoices({ dur: 60, loop: null, marks: [] }).map((x) => x.key), ['all']);
  assert.deepEqual(checkupChoices({ dur: 60, loop: { a: 10, b: 11 }, marks: [] }).map((x) => x.key), ['all']); // too short
  const s = lineStretch(lines, 1, 0, 60);
  assert.deepEqual([s.a, s.b, s.label, s.full], [2, 40, 'Lines 1–2', false]); // either order; ends where the next line starts
  assert.deepEqual([lineStretch(lines, 2, 2, 60).b, lineStretch(lines, 2, 2, 60).label], [60, '“Last one”']); // the last line: to the end
  assert.equal(lineLabel({ t: 75, text: 'A very long lyric line that goes on and on and on' }, 4), '5. 1:15 A very long lyric line that…');
});

await test('a practice session: repeats, the share of each, and which recording stays (3.2.47)', () => {
  const rep = (good, all, full = true) => ({ g: Array.from({ length: all }, (_, i) => ({ d: 0, good: i < good })), tim: [{ t: 1, off: 0 }], full });
  const part = { reps: [rep(5, 20), rep(3, 4), rep(15, 20), rep(1, 20, false)], last: {} };
  assert.deepEqual(shares(part), [0.25, 0.75]); // hardly sung and cut short: left out
  assert.equal(repeats(part), 3);
  assert.equal(together([part, part]).g.length, 128);
  assert.equal(together([part]).tim.length, 4);
  assert.equal(replacesLast(part, rep(1, 1, false)), false); // a cut-short repeat does not replace a whole one
  assert.equal(replacesLast(part, rep(1, 1)), true);
  const stopped = { reps: [rep(5, 20, false)], last: {} };
  assert.deepEqual([shares(stopped), repeats(stopped), replacesLast(stopped, rep(1, 1, false))], [[0.25], 1, true]);
  const lost = rep(20, 20);
  lost.g[0].d = NaN; // moved off the melody by another delay
  assert.equal(together([{ reps: [lost] }]).g.length, 19);
  assert.deepEqual([shares({ reps: [] }), repeats({ reps: [] })], [[], 0]);
});

await test('old songs: from this link, no longer in its share file (3.3.0)', () => {
  const song = (uid, part, base) => ({ uid, part, base });
  const mine = [song('a', 'Tenor', {}), song('b', 'Tenor', {}), song('c', 'Tenor', null), song('d', 'Alto 1', {}), song(undefined, 'Tenor', {})];
  const old = (man) => oldSongs(man, mine).map((x) => x.uid);
  assert.deepEqual(old({ part: 'Tenor', songs: [{ uid: 'a' }] }), ['b']); // not my own song (c), not another part (d)
  assert.deepEqual(old({ part: 'Tenor', songs: [] }), []); // an empty file never asks to remove everything
  assert.deepEqual(old({ part: null, songs: [{ uid: 'z' }] }), []); // a whole-library backup
});

await test('the whole note at one place of the line (3.14.0)', async () => {
  const { noteAround } = await import('../js/lib/onsets.js');
  const N = NaN,
    line = (...runs) => runs.flatMap(([m, n]) => Array(n).fill(m)),
    at = (M, i) => noteAround(M.map((_, k) => k * 0.01), Float32Array.from(M), i);
  const M = line([60, 20], [62, 30], [62, 0], [N, 5], [62, 10], [59, 3], [64, 20]);
  assert.deepEqual(at(M, 25), { i0: 20, i1: 49 }); // from its neighbour to the cut
  assert.deepEqual(at(M, 20), { i0: 20, i1: 49 }); // on its first point
  assert.deepEqual(at(M, 58), { i0: 55, i1: 64 }); // the same note struck again is a note of its own
  assert.deepEqual(at(M, 66), { i0: 65, i1: 67 }); // a very short one too: an edited line is exact
  assert.equal(at(M, 52), null); // a rest
  assert.equal(at(M, -1), null);
  // as it was sung: it wavers, and slips an octave for 40 ms
  const sung = [...line([57.2, 30]), ...Array.from({ length: 40 }, (_, i) => 60.1 + 0.4 * Math.sin(i)), ...line([72.3, 4]), ...Array.from({ length: 30 }, (_, i) => 59.9 + 0.3 * Math.sin(i)), ...line([64.8, 30])];
  assert.deepEqual(at(sung, 50), { i0: 30, i1: 103 });
  assert.deepEqual(at(sung, 71), { i0: 30, i1: 103 }); // also from inside the slip
});

console.log(`\nAll ${count} unit tests passed.`);
