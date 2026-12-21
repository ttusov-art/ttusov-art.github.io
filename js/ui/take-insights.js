// What a recording says about your singing (3.2.31, Tõnis's wish: replaces the Last run panel). Shown under the open take
// in Your recordings: one summary line, the delay tip, "Which sections to work on?" for this take, and the numbers.
// Everything is worked out from the take's own pitch line (k.pts) and note starts (k.tim), so it also follows the
// take's timing when Delay compensation changes (takes.js, followDelay). takes.js draws the row and passes in how to listen to a part and how to loop it.
import { FB, centsDiff, tgNear } from '../target.js';
import { esc, fmtT } from '../lib/format.js';
import { judge, gradeOf } from '../judge.js';
import { songSections } from './sheet.js';
import { delayAdvice, foldButton, pitchNumbers, timingNumbers } from './last-run.js';

const MIN_GRADED = 30; // as after a run: less than this is too little to say anything

// { n, hit, sum } of the take's graded moments, like S.stat during a run
export function takeStat(k) {
  const s = { n: 0, hit: 0, sum: 0 };
  for (const p of k.pts) {
    if (!p.c || isNaN(p.m)) continue;
    const tg = tgNear(p.t, p.m);
    if (isNaN(tg)) continue;
    s.n++;
    s.sum += centsDiff(p.m, tg);
    if (p.c === 'good') s.hit++;
  }
  return s;
}
// { n, good, list } of its note starts, like S.timStat
export function takeTiming(k) {
  const list = k.tim || [];
  return { n: list.length, good: list.filter((x) => x.off !== null && Math.abs(x.off) <= FB().tg).length, list };
}
// the line in one glance: on pitch · sharp or flat · on time
function summary(st, tm) {
  const parts = [Math.round((100 * st.hit) / st.n) + '% on pitch'],
    avg = Math.round(st.sum / st.n);
  parts.push(Math.abs(avg) < 10 ? 'right on the target on average' : Math.abs(avg) + ' cents ' + (avg > 0 ? 'sharp' : 'flat') + ' on average');
  if (tm.n >= 3) parts.push(Math.round((100 * tm.good) / tm.n) + '% of note starts on time');
  return parts.join(' · ');
}

// the block under the open take; listen(x) plays part x of the take, loop(x) loops it in the song
export function insightsBox(k, { listen, loop }) {
  const box = document.createElement('div'),
    st = takeStat(k),
    tm = takeTiming(k);
  box.className = 'take-ins';
  if (st.n < MIN_GRADED) {
    box.innerHTML = '<span class="small">Too little singing in this take to say more. Sing along with the microphone on.</span>';
    return box;
  }
  box.innerHTML =
    `<span class="ins-sum">${summary(st, tm)}</span>` +
    delayAdvice(tm.list, k.rate) +
    '<button type="button" class="primary ins-secs">Which sections to work on?</button><div class="ins-list" hidden></div>' +
    '<button type="button" class="link-btn ins-nums-btn" aria-expanded="false">Show the numbers</button>' +
    `<div class="ins-nums small" hidden>${pitchNumbers(st)}${timingNumbers(tm)}</div>`;
  const list = box.querySelector('.ins-list'),
    nums = box.querySelector('.ins-nums'),
    secsBtn = box.querySelector('.ins-secs');
  const showSections = () => {
    sections(k, list, listen, loop);
    list.hidden = false;
    secsBtn.hidden = true;
    k.showSecs = true; // kept when the list is drawn again (Delay compensation changed, playing)
  };
  secsBtn.addEventListener('click', showSections);
  if (k.showSecs) showSections();
  foldButton(
    box.querySelector('.ins-nums-btn'),
    () => !nums.hidden,
    () => {
      nums.hidden = !nums.hidden;
      k.showNums = !nums.hidden;
    },
  );
  if (k.showNums) box.querySelector('.ins-nums-btn').click();
  return box;
}

// the weakest sections of this take, in words, with Listen and Loop it
function sections(k, list, listen, loop) {
  const a = Math.max(0, k.song0),
    heard = judge(a, k.song1, songSections(), { pts: k.pts, tim: k.tim || [] }).filter((x) => x.cover >= 0.15);
  if (!heard.length) {
    list.innerHTML = '<span class="small">Too little singing to judge the sections. Sing at least a few lines.</span>';
    return;
  }
  const solid = FB().solid,
    weak = heard
      .filter((x) => x.score < solid)
      .sort((x, y) => x.score - y.score)
      .slice(0, 3);
  if (!weak.length) {
    list.innerHTML =
      '<div class="ana-item good"><b>✓ Every section was solid</b><span class="small">Try it without the guide voice (Voice off), or a little faster.</span></div>';
    return;
  }
  list.innerHTML =
    `<span class="small">${heard.length - weak.length} of ${heard.length} solid. Work on ${weak.length > 1 ? 'these ' + weak.length : 'this one'}:</span>` +
    weak
      .map((x, i) => {
        const why = x.why.length ? x.why.join('; ').replace(/^./, (c) => c.toUpperCase()) + '.' : 'A little unsure overall.';
        return (
          `<div class="ana-item ck-item tl-${gradeOf(x.score)}"><b>${i + 1}. ${esc(x.text)} <span class="small">${fmtT(x.a)}–${fmtT(x.b)}</span></b><span>${esc(why)}</span>` +
          `<div class="row"><button type="button" data-ins-l="${i}">▶ Listen</button><button type="button" data-ins-o="${i}">Loop it</button></div></div>`
        );
      })
      .join('');
  list.querySelectorAll('[data-ins-l]').forEach((b) => b.addEventListener('click', () => listen(weak[+b.dataset.insL])));
  list.querySelectorAll('[data-ins-o]').forEach((b) => b.addEventListener('click', () => loop(weak[+b.dataset.insO])));
}
