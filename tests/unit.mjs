// Unit tests for js/lib/ (no browser needed):  node tests/unit.mjs
import assert from 'node:assert/strict';
import { deflateRawSync } from 'node:zlib';
import { contourOf, f2m, m2f, median, noteName, yinTrack } from '../js/lib/pitch.js';
import { detectBeatGrid } from '../js/lib/beats.js';
import { fft } from '../js/lib/fft.js';
import { openZip, readZip, zipBlob } from '../js/lib/zip.js';
import { fmtDur, fmtLeft, fmtMB, fmtT, fmtT1 } from '../js/lib/format.js';
import { newerVersion } from '../js/lib/version.js';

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
  assert.equal(fmtMB(12e6), '12 MB');
  assert.equal(fmtMB(2.4e9), '2.4 GB');
  assert.equal(fmtLeft(90), '2 min');
  assert.equal(fmtDur(3700), '1 h 2 min');
});

await test('notes and frequencies', () => {
  assert.equal(noteName(60), 'C4');
  assert.equal(noteName(70), 'B♭4');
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
  assert.ok(Math.abs(grid.changes[0].bpm - 130) < 0.4 && Math.abs(grid.changes[0].t - 48) < 4, JSON.stringify(grid.changes));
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

console.log(`\nAll ${count} unit tests passed.`);
