// The check-up's judgement: cuts what you sang into sections, scores each one on pitch and timing, and says why in words.
// No page access.
import { S } from './state.js';
import { FB, centsDiff, idxAt, targetAt } from './target.js';
import { noteName } from './lib/pitch.js';
import { fmtT } from './lib/format.js';

const mean = (list) => (list.length ? list.reduce((a, b) => a + b, 0) / list.length : 0);

// ----- what is judged -----

// a phrase = one timed lyric line, or, without lyrics, a stretch of the tune between rests: { a, b, text }
function phrases(a, b) {
  const lines = S.lyrics.filter((l) => l.t != null).sort((x, y) => x.t - y.t);
  if (!lines.length) return stretches(a, b);
  return lines
    .map((l, i) => ({ a: l.t, b: Math.min(i + 1 < lines.length ? lines[i + 1].t : S.dur, b), text: l.text }))
    .filter((p) => p.a >= a - 0.2 && p.a < b && sungTime(p.a, p.b) >= 0.8);
}
const lineStep = () => S.tT[1] - S.tT[0] || 0.01;
// how many seconds of tune there are between a and b
function sungTime(a, b) {
  let n = 0;
  for (let i = idxAt(a); i < S.tT.length && S.tT[i] < b; i++) if (!isNaN(S.tM[i])) n++;
  return n * lineStep();
}
// between rests of 0.4 s or more, at least 3 s long
function stretches(a, b) {
  const T = S.tT,
    out = [];
  let start = null,
    rest = 0;
  const add = (end) => out.push({ a: start, b: end, text: 'From ' + fmtT(start) });
  for (let i = idxAt(a); i < T.length && T[i] < b; i++) {
    if (!isNaN(S.tM[i])) {
      if (start == null) start = T[i];
      rest = 0;
    } else if (start != null) {
      rest += lineStep();
      if (rest >= 0.4 && T[i] - start >= 3) {
        add(T[i]);
        start = null;
      }
    }
  }
  if (start != null && b - start >= 1) add(b);
  return out;
}
// The song's sections (Verse, Chorus… from the lyrics sheet) are steadier to judge than single lines, and a wider focus.
// A song without sections is cut into groups of lines of about 15 s or more.
function units(a, b, sections) {
  const lines = phrases(a, b),
    secs = sections.filter((x) => x.sec);
  if (!lines.length) return [];
  return secs.length ? bySection(a, b, secs, lines) : byLength(lines);
}
function bySection(a, b, secs, lines) {
  const out = [];
  secs.forEach((x, i) => {
    const from = Math.max(a, x.t),
      to = Math.min(b, i + 1 < secs.length ? secs[i + 1].t : S.dur),
      own = lines.filter((l) => l.a >= from - 0.2 && l.a < to - 0.2);
    if (to - from >= 1 && own.length) out.push({ a: own[0].a, b: to, text: x.label, lines: own });
  });
  // lines before the first section label
  const first = Math.min(out.length ? out[0].a : b, secs[0].t),
    before = lines.filter((l) => l.a < first - 0.2);
  if (before.length) out.unshift({ a: before[0].a, b: first, text: 'Start', lines: before });
  return out;
}
function byLength(lines) {
  const out = [];
  let cur = null;
  for (const l of lines) {
    if (!cur || cur.b - cur.a >= 15) {
      cur = { a: l.a, b: l.b, text: 'From ' + fmtT(l.a), lines: [l] };
      out.push(cur);
    } else {
      cur.b = l.b;
      cur.lines.push(l);
    }
  }
  if (out.length > 1 && cur.b - cur.a < 6) {
    // no short leftover at the end
    const before = out[out.length - 2];
    before.b = cur.b;
    before.lines.push(...cur.lines);
    out.pop();
  }
  return out;
}
// the target notes between a and b (a note = the line from one note start to the next)
function notes(a, b) {
  const T = S.tT,
    M = S.tM,
    starts = S.onsets.filter((o) => o.t >= a - 0.02 && o.t < b),
    out = [];
  starts.forEach((o, k) => {
    const i = idxAt(o.t),
      lim = k + 1 < starts.length ? idxAt(starts[k + 1].t) : T.length;
    let j = i;
    while (j + 1 < lim && !isNaN(M[j + 1]) && T[j + 1] <= b) j++;
    const v = Array.from(M.slice(i, j + 1))
      .filter((x) => !isNaN(x))
      .sort((x, y) => x - y);
    if (v.length >= 8) out.push({ t0: T[i], t1: T[j], m: v[v.length >> 1] });
  });
  return out;
}

// ----- the score, 0 to 1 -----

// sections: from songSections(). Gives each judged part with its score, the reasons (why) and its hardest line.
// src: what was sung: the latest run (S.pts, S.timStat), or a recording's own (since 3.2.31: { pts, tim } of a take)
export function judge(a, b, sections, src = { pts: S.pts, tim: S.timStat.list }) {
  if (!S.tT) return [];
  return units(a, b, sections).map((u) => {
    const x = score(u, src),
      lines = u.lines.length > 1 ? u.lines.map((l) => score(l, src)).filter((l) => l.cover >= 0.15) : [],
      hard = lines.length ? lines.reduce((m, l) => (l.score < m.score ? l : m)) : null;
    x.hard = hard && hard.score < FB().solid && hard.score < x.score - 0.05 ? hard : null;
    return x;
  });
}
export const gradeOf = (score) => (score >= FB().solid ? 'good' : score >= FB().solid - 0.2 ? 'ok' : 'weak');

function score(part, src) {
  const inPart = (x) => x.t >= part.a && x.t < part.b,
    there = src.pts.filter((p) => inPart(p) && !isNaN(targetAt(p.t))),
    sung = there.filter((p) => !isNaN(p.m));
  const cover = there.length ? sung.length / there.length : 0, // how much of the tune you sang
    good = sung.length ? sung.filter((p) => p.c === 'good').length / sung.length : 0; // and how much of that was graded good
  // a passage sung several times (a loop, a jump back) counts as you sang it last, like the pitch line
  const latest = new Map(src.tim.filter(inPart).map((x) => [x.t, x.off])),
    offs = [...latest.values()].filter((off) => off != null),
    late = mean(offs),
    badTiming = offs.length ? offs.filter((x) => Math.abs(x) > FB().tg * 1.5).length / offs.length : 0;
  const score = cover < 0.3 ? cover * 0.5 : 0.75 * good * Math.min(1, cover / 0.7) + 0.25 * (1 - badTiming);
  const why = [];
  if (cover < 0.5) why.push(cover < 0.15 ? 'you were silent here' : 'you lost the line here (much of it not heard)');
  else if (good < FB().solid - 0.05) why.push(...pitchWords(part, sung));
  if (offs.length >= 2 && badTiming >= 0.4)
    why.push('came in ' + (late > 0 ? 'late' : 'early') + ' (about ' + Math.round(Math.abs(late) * 1000) + ' ms)');
  return { ...part, score, cover, why };
}
// what was wrong with the pitch, and the note it shows most on
function pitchWords(part, sung) {
  const cents = mean(sung.map((p) => centsDiff(p.m, targetAt(p.t))).filter((d) => Math.abs(d) < 400)),
    why = [];
  if (Math.abs(cents) >= Math.max(25, FB().good * 0.5)) {
    const about = ' (about ' + Math.round(Math.abs(cents)) + ' cents ';
    why.push(cents < 0 ? 'a bit flat' + about + 'low)' : 'a bit sharp' + about + 'high)');
  } else why.push('some notes wandered off the pitch');
  const all = notes(part.a, part.b);
  let worst = null;
  for (const n of all) {
    const d = sung.filter((p) => p.t >= n.t0 && p.t <= n.t1).map((p) => centsDiff(p.m, n.m));
    if (d.length >= 5 && (!worst || Math.abs(mean(d)) > Math.abs(worst.d))) worst = { d: mean(d), m: n.m };
  }
  if (worst && Math.abs(worst.d) >= 35) {
    const highest = all.every((n) => n.m <= worst.m + 0.01);
    why.push(
      'most on the ' +
        (highest ? 'high note ' : '') +
        noteName(Math.round(worst.m)) +
        (worst.d < 0 ? ' (flat)' : ' (sharp)'),
    );
  }
  return why;
}
