// The result under the player after you stop: the way to the sections to work on, delay advice, and the numbers on request.
import { S, $ } from '../state.js';
import { FB } from '../target.js';
import { median } from '../lib/pitch.js';
import { fmtT } from '../lib/format.js';
import { loopActive } from './loop.js';
import { checkReport } from './checkup-report.js';

const average = (list) => list.reduce((a, b) => a + b, 0) / list.length;

// the numbers go back to their usual place: "Show the numbers" in a check-up report moves them into it
export function numbersHome() {
  const numbers = $('#resultText'),
    title = $('#result h2');
  if (numbers.previousElementSibling !== title) title.after(numbers);
  return numbers;
}
// a link that opens and closes something right under it
export function foldButton(button, isOpen, toggle) {
  button.addEventListener('click', () => {
    toggle();
    button.textContent = isOpen() ? 'Hide the numbers' : 'Show the numbers';
    button.setAttribute('aria-expanded', String(isOpen()));
  });
}
// the stretch you sang: the loop, or from where you pressed Play to where you stopped
function lastStretch() {
  if (loopActive()) return [S.loop.a, S.loop.b];
  const from = S.runFrom || 0,
    to = S.runTo != null ? S.runTo : S.pos;
  return [Math.min(from, to), Math.max(from, to)];
}
export function showResult() {
  const box = numbersHome();
  box.hidden = false;
  $('#result h2').textContent = 'Last run';
  if (S.stat.n < 30) {
    $('#result').hidden = true;
    return;
  }
  box.innerHTML =
    '<div class="row ana-row"><button id="anaBtn" type="button" class="primary">Which sections to work on?</button><span class="small">Your weakest sections in this run, in words, ready to loop or save.</span></div>' +
    delayAdvice() +
    '<button type="button" class="link-btn" id="rNumsBtn" aria-expanded="false">Show the numbers</button><div id="rNums" hidden>' +
    [pitchNumbers() + timingNumbers(), loopNumbers()].filter(Boolean).join('<br>') +
    '</div>';
  const nums = $('#rNums');
  foldButton(
    $('#rNumsBtn'),
    () => !nums.hidden,
    () => {
      nums.hidden = !nums.hidden;
    },
  );
  $('#anaBtn').addEventListener('click', () => checkReport(...lastStretch(), false));
  $('#anaBox').hidden = true;
  $('#result').hidden = false;
}
function pitchNumbers() {
  const { n, hit, sum } = S.stat,
    avg = Math.round(sum / n);
  const trend =
    Math.abs(avg) < 10
      ? 'Your average was right on the target.'
      : 'On average you were ' + Math.abs(avg) + (avg > 0 ? ' cents sharp (too high).' : ' cents flat (too low).');
  return `<b>${Math.round((100 * hit) / n)}%</b> of the compared time was within ${FB().good} cents of the target. ${trend} <span class="small">(${Math.round(n / 60)} s of singing compared${S.ignoreOct ? ', octave ignored' : ''})</span>`;
}
const loopNumbers = () => (S.passes.length ? 'Loop passes (pitch): ' + S.passes.join('% · ') + '%.' : '');
function timingNumbers() {
  const { n, good, list } = S.timStat;
  if (n < 3) return '';
  const hits = list.filter((x) => x.off !== null),
    avg = hits.length ? Math.round(1000 * average(hits.map((x) => x.off))) : 0;
  const trend =
    Math.abs(avg) <= 25
      ? 'On average you came in right on time.'
      : 'On average you came in ' + Math.abs(avg) + (avg > 0 ? ' ms late.' : ' ms early.');
  const size = (x) => (x.off === null ? 9 : Math.abs(x.off)), // a missed note is the worst
    worst = list
      .filter((x) => size(x) > 0.2)
      .sort((a, b) => size(b) - size(a))
      .slice(0, 3);
  const words = (x) =>
    x.off === null ? 'missed' : Math.round(size(x) * 1000) + (x.off > 0 ? ' ms late' : ' ms early');
  const check = worst.length ? ' Check: ' + worst.map((x) => fmtT(x.t) + ' (' + words(x) + ')').join(', ') + '.' : '';
  return `<br><b>${Math.round((100 * good) / n)}%</b> of ${n} note starts were on time (within ${Math.round(FB().tg * 1000)} ms). ${trend}${check}`;
}
// late (or early) by a similar amount almost everywhere: that is the delay setting, not your singing.
// The button itself is handled in delays.js
function delayAdvice() {
  const offs = S.timStat.list.filter((x) => x.off !== null).map((x) => x.off);
  if (offs.length < 8) return '';
  const typical = offs.sort((a, b) => a - b)[offs.length >> 1],
    spread = median(offs.map((v) => Math.abs(v - typical))),
    ms = Math.round((typical / S.rate) * 100) * 10;
  if (Math.abs(ms) < 60 || spread > 0.15) return '';
  const late = ms > 0;
  return `<div class="delay-fix"><span class="small">Your note starts were ${late ? 'late' : 'early'} by a similar amount almost everywhere, which usually means the delay setting is off rather than your singing.</span> <button type="button" class="fix-delay" data-ms="${ms}">${late ? 'Add' : 'Remove'} ${Math.abs(ms)} ms ${late ? 'to' : 'from'} Delay compensation</button></div>`;
}
