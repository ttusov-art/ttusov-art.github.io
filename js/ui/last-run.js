// NOT USED since 3.2.36: replaced by run-numbers.js. Kept only so phones on an older version can still fetch their
// file list; delete once every phone runs 3.2.36 or newer (TODO, Ideas).
// After a run: the numbers that the check-up report shows on request ("Show the numbers"), and a hint when Practise ran without the microphone (nothing recorded).
// The Last run panel is gone (3.2.31): a run is looked at as a recording, under the open take (js/ui/take-insights.js),
// which uses the same words for its numbers and the delay tip (pitchNumbers, timingNumbers, delayAdvice).
import { S, $ } from '../state.js';
import { FB } from '../target.js';
import { median } from '../lib/pitch.js';
import { fmtT } from '../lib/format.js';
import { setStatus } from './messages.js';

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
export function showResult() {
  if (S.mode === 'practise' && !S.mic && !S.study && !S.check)
    setStatus('Turn on the microphone (on the graph) to record your run and look at it afterwards.');
  const box = numbersHome();
  box.hidden = false;
  $('#result').hidden = true; // only a check-up report shows the panel (checkup-report.js)
  if (S.stat.n < 30) {
    box.innerHTML = '';
    return;
  }
  box.innerHTML =
    delayAdvice(S.timStat.list, S.rate) +
    '<button type="button" class="link-btn" id="rNumsBtn" aria-expanded="false">Show the numbers</button><div id="rNums" hidden>' +
    [pitchNumbers(S.stat) + timingNumbers(S.timStat), loopNumbers()].filter(Boolean).join('<br>') +
    '</div>';
  const nums = $('#rNums');
  foldButton(
    $('#rNumsBtn'),
    () => !nums.hidden,
    () => {
      nums.hidden = !nums.hidden;
    },
  );
}
// stat: { n, hit, sum } of the graded moments (S.stat, or a recording's own)
export function pitchNumbers({ n, hit, sum }) {
  const
    avg = Math.round(sum / n);
  const trend =
    Math.abs(avg) < 10
      ? 'Your average was right on the target.'
      : 'On average you were ' + Math.abs(avg) + (avg > 0 ? ' cents sharp (too high).' : ' cents flat (too low).');
  if (!n) return '';
  return `<b>${Math.round((100 * hit) / n)}%</b> of the compared time was within ${FB().good} cents of the target. ${trend} <span class="small">(${Math.round(n / 60)} s of singing compared${S.ignoreOct ? ', octave ignored' : ''})</span>`;
}
const loopNumbers = () => (S.passes.length ? 'Loop passes (pitch): ' + S.passes.join('% · ') + '%.' : '');
// tim: { n, good, list } of the note starts (S.timStat, or a recording's own)
export function timingNumbers({ n, good, list }) {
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
export function delayAdvice(list, rate) {
  const offs = list.filter((x) => x.off !== null).map((x) => x.off);
  if (offs.length < 8) return '';
  const typical = offs.sort((a, b) => a - b)[offs.length >> 1],
    spread = median(offs.map((v) => Math.abs(v - typical))),
    ms = Math.round((typical / rate) * 100) * 10;
  if (Math.abs(ms) < 60 || spread > 0.15) return '';
  const late = ms > 0;
  return `<div class="delay-fix"><span class="small">Your note starts were ${late ? 'late' : 'early'} by a similar amount almost everywhere, which usually means the delay setting is off rather than your singing.</span> <button type="button" class="fix-delay" data-ms="${ms}">${late ? 'Add' : 'Remove'} ${Math.abs(ms)} ms ${late ? 'to' : 'from'} Delay compensation</button></div>`;
}
