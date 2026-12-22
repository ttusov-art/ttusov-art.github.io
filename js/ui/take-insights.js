// What a recording says about your singing, under the open take in Your recordings (3.2.31; one clear summary since
// 3.2.35, Tõnis's wish). Two lines, each with its number and plain words:
//   Pitch   34%  on pitch · mostly flat, about 25 cents · hardest note B3 (flat)
//   Timing  14%  of note starts on time · mostly early, about 120 ms
// then the delay tip when that is the cause, and, when the take covers more than one section, each section with a word
// (solid / nearly / needs work) and ▶ Listen. All of it comes from the take's own pitch line (k.pts) and note starts
// (k.tim), so it follows the take when Delay compensation changes. The colours always come with a number or a word.
import { FB, centsDiff, tgNear } from '../target.js';
import { esc, fmtT } from '../lib/format.js';
import { noteName, median } from '../lib/pitch.js';
import { judge } from '../judge.js';
import { songSections } from './sheet.js';
import { delayAdvice } from './run-numbers.js';

export const MIN_GRADED = 30; // less than this is too little to say anything
const mean = (list) => list.reduce((a, b) => a + b, 0) / list.length;
const plural = (n, word) => n + ' ' + word + (n === 1 ? '' : 's');
// a share 0..1 as a word: the same limits as the check-up's sections
export function gradeOf(share) {
  const solid = FB().solid;
  return share >= solid ? 'good' : share >= solid - 0.2 ? 'ok' : 'weak';
}
export const WORD = { good: 'solid', ok: 'nearly', weak: 'needs work' };

// the graded moments: { t, m: your note, d: cents off the target, note: the target note, good }
export function graded(pts) {
  const out = [];
  for (const p of pts) {
    if (!p.c || isNaN(p.m)) continue;
    const tg = tgNear(p.t, p.m);
    if (isNaN(tg)) continue;
    out.push({ t: p.t, m: p.m, d: centsDiff(p.m, tg), note: Math.round(tg), good: p.c === 'good' });
  }
  return out;
}
// { n, hit } for the take's row in the list: the same moments as the summary
export function takeStat(k) {
  const g = graded(k.pts);
  return { n: g.length, hit: g.filter((x) => x.good).length };
}

// pitch in one line. Sharp and flat by turns cancel out in an average, so a direction is said only when it is clear
export function pitchLine(g) {
  const share = g.filter((x) => x.good).length / g.length,
    d = g.map((x) => x.d).filter((v) => Math.abs(v) < 400),
    avg = d.length ? mean(d) : 0,
    words = [];
  if (Math.abs(avg) >= Math.max(20, FB().good * 0.4))
    words.push('mostly ' + (avg < 0 ? 'flat' : 'sharp') + ', about ' + Math.round(Math.abs(avg)) + ' cents');
  else if (share < FB().solid) words.push('sharp and flat by turns');
  else words.push('steady');
  // the note that is furthest off, if one clearly is
  const byNote = new Map();
  for (const x of g) {
    if (Math.abs(x.d) >= 400) continue;
    if (!byNote.has(x.note)) byNote.set(x.note, []);
    byNote.get(x.note).push(x.d);
  }
  let worst = null;
  for (const [note, list] of byNote) {
    if (list.length < 8) continue;
    const m = mean(list);
    if (Math.abs(m) >= 35 && (!worst || Math.abs(m) > Math.abs(worst.m))) worst = { note, m };
  }
  if (worst && share < FB().solid) words.push('hardest note ' + noteName(worst.note) + (worst.m < 0 ? ' (flat)' : ' (sharp)'));
  return { share, grade: gradeOf(share), text: 'on pitch · ' + words.join(' · ') };
}
// timing in one line: how many note starts were on time, and which way the others were off
export function timingLine(tim) {
  if (tim.length < 3) return null;
  const offs = tim.filter((x) => x.off !== null).map((x) => x.off),
    missed = tim.length - offs.length,
    share = offs.filter((v) => Math.abs(v) <= FB().tg).length / tim.length,
    typical = offs.length ? median(offs) : 0,
    words = [];
  if (offs.length && Math.abs(typical) >= Math.max(0.04, FB().tg * 0.5))
    words.push('mostly ' + (typical > 0 ? 'late' : 'early') + ', about ' + Math.round(Math.abs(typical) * 1000) + ' ms');
  else if (share < FB().solid) words.push('early and late by turns');
  else words.push('steady');
  if (missed) words.push(plural(missed, 'note') + ' not heard');
  return { share, grade: gradeOf(share), text: 'of note starts on time · ' + words.join(' · ') };
}
export const summaryRow = (label, line) =>
  `<div class="ins-row g-${line.grade}"><span class="ins-k">${label}</span><b>${Math.round(line.share * 100)}%</b><span class="ins-t">${esc(line.text)}</span></div>`;

// the block under the open take; listen(x) plays part x ({ a, b }) of the take
export function insightsBox(k, { listen }) {
  const box = document.createElement('div'),
    g = graded(k.pts);
  box.className = 'take-ins';
  if (g.length < MIN_GRADED) {
    box.innerHTML = '<span class="small">Too little singing in this take to say more. Sing along with the microphone on.</span>';
    return box;
  }
  const tim = k.tim || [],
    pitch = pitchLine(g),
    timing = timingLine(tim);
  box.innerHTML = '<div class="ins-rows">' + summaryRow('Pitch', pitch) + (timing ? summaryRow('Timing', timing) : '') + '</div>' + delayAdvice(tim, k.rate);
  // the sections, in song order: only when there is more than one (one alone is the summary above)
  const parts = judge(Math.max(0, k.song0), k.song1, songSections(), { pts: k.pts, tim }).filter((x) => x.cover >= 0.15);
  if (parts.length > 1) {
    const list = document.createElement('div');
    list.className = 'ins-secs';
    list.innerHTML =
      '<span class="small">By section</span>' +
      parts
        .map((x, i) => {
          const gr = gradeOf(x.score);
          return `<div class="ins-sec g-${gr}"><span class="ins-name">${esc(x.text)} <span class="small">${fmtT(x.a)}–${fmtT(x.b)}</span></span><span class="ins-word">${WORD[gr]}</span><button type="button" data-ins-l="${i}" aria-label="Listen to ${esc(x.text)}">▶ Listen</button></div>`;
        })
        .join('');
    list.querySelectorAll('[data-ins-l]').forEach((b) => b.addEventListener('click', () => listen(parts[+b.dataset.insL])));
    box.appendChild(list);
  }
  return box;
}
