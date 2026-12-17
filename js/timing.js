// Being on time: the note starts of the target line, and how early or late you sang them. No page access.
import { S } from './state.js';
import { FB, centsDiff } from './target.js';
import { findOnsets } from './lib/onsets.js';

// the target line changed: its note starts are found again, and no result fits them any more
export function newOnsets() {
  S.onsets = findOnsets(S.tT, S.tM);
  S.tim = { next: 0, res: new Map() };
}
// the first point of your pitch line at or after t
function firstPoint(t) {
  let a = 0,
    b = S.pts.length;
  while (a < b) {
    const c = (a + b) >> 1;
    if (S.pts[c].t < t) a = c + 1;
    else b = c;
  }
  return a;
}
// when you reached the note: { off: seconds late (null = missed), g: grade }, or null if you sang nothing there
function judgeOnset(o) {
  const near = Math.max(75, FB().good);
  let since = null, // on the note since
    tried = false;
  for (let i = firstPoint(o.t - 0.3); i < S.pts.length && S.pts[i].t <= o.t + 0.8; i++) {
    const p = S.pts[i];
    if (isNaN(p.m)) {
      since = null;
      continue;
    }
    tried = true;
    if (p.t > o.t + 0.5) continue;
    if (Math.abs(centsDiff(p.m, o.m)) > near) since = null;
    else {
      if (since === null) since = p.t;
      if (p.t - since >= 0.05) {
        const off = since - o.t,
          a = Math.abs(off);
        return { off, g: a <= FB().tg ? 'good' : a <= FB().tn ? 'near' : 'off' };
      }
    }
  }
  return tried ? { off: null, g: 'off' } : null;
}
// while you sing: judges every note start that lies far enough behind. inLoop(t): does it count for the loop too?
export function scoreOnsets(tSung, inLoop) {
  while (S.tim.next < S.onsets.length && S.onsets[S.tim.next].t + 0.55 < tSung) {
    const k = S.tim.next++,
      o = S.onsets[k],
      r = judgeOnset(o);
    if (!r) continue;
    S.tim.res.set(k, r);
    S.timStat.n++;
    S.timStat.list.push({ t: o.t, off: r.off });
    if (r.g === 'good') S.timStat.good++;
    if (inLoop(o.t)) {
      S.timPass.n++;
      if (r.g === 'good') S.timPass.good++;
    }
  }
}
