// The usage count: once a day this phone sends its random tag and the date to the inbox (members only, after a yes; can
// be switched off). The moderator sees phones per day for the last 30 days. Moved out of index.html in 3.1.15.
import { readText, save } from '../prefs.js';
import { $ } from '../state.js';
import { sugKey, sugUrl, sugGet, sugPost, devTag } from '../inbox.js';
import { setStatus } from './messages.js';

export function usageOn() {
  try {
    return localStorage.getItem('pc-usage') === '1';
  } catch (e) {
    return false;
  }
} // only after a yes
function dayStr(d) {
  d = d || new Date();
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}
export async function usageHello() {
  const url = sugUrl();
  if (!url || sugKey() || !usageOn()) return;
  const day = dayStr();
  if (readText('pc-hello') === day) return;
  try {
    await sugPost(url, { action: 'hello', dev: devTag(), day });
    localStorage.setItem('pc-hello', day);
  } catch (e) {} // no internet: sent at the next start
}
export function usageNote() {
  if (!sugUrl() || sugKey()) return;
  try {
    if (localStorage.getItem('pc-usage') != null) return;
  } catch (e) {
    return;
  } // asked until answered
  setTimeout(() => {
    $('#useNote').hidden = false;
  }, 3000);
}
export async function usageFetch() {
  const url = sugUrl(),
    key = sugKey(),
    box = $('#useAdmin');
  if (!url || !key) {
    box.hidden = true;
    return;
  }
  let j;
  try {
    j = await sugGet(url, { action: 'usage', key, today: dayStr() });
  } catch (e) {
    box.hidden = true;
    return;
  } // an older inbox script: nothing to show
  box.hidden = false;
  const today = new Date(),
    list = [];
  for (let k = 29; k >= 0; k--) {
    const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() - k);
    list.push(j.days[dayStr(d)] || 0);
  }
  const mx = Math.max(1, ...list),
    ph = (n) => n + ' phone' + (n === 1 ? '' : 's');
  $('#useText').textContent =
    (j.phonesAll
      ? ph(list[29]) +
        ' today · ' +
        ph(j.phones7) +
        ' in the last 7 days · ' +
        ph(j.phones30) +
        ' in the last 30 days · ' +
        ph(j.phonesAll) +
        ' in all.'
      : 'No phones counted yet.') +
    ' Your own phone is not counted. A phone is counted once a day when the app is opened.';
  $('#useBars').innerHTML = list
    .map(
      (n, i) =>
        '<i' +
        (n ? '' : ' class="z"') +
        ' style="height:' +
        Math.max(4, Math.round((n / mx) * 100)) +
        '%" title="' +
        n +
        '"></i>',
    )
    .join('');
}
function useAnswer(yes) {
  $('#useNote').hidden = true;
  if (!save('pc-usage', yes ? '1' : '0', 'your answer')) return; // nothing is counted without a kept yes; asked again
  $('#usageOn').checked = yes;
  setStatus(yes ? 'Thank you! This phone is counted once a day.' : 'OK, this phone is not counted.');
  if (yes) usageHello();
}

// the switch in the settings and the question for members (called once from the page's script)
export function initUsage() {
  $('#usageOn').checked = usageOn();
  $('#usageOn').addEventListener('change', (e) => {
    if (!save('pc-usage', e.target.checked ? '1' : '0', 'this setting')) {
      e.target.checked = usageOn();
      return;
    }
    $('#useNote').hidden = true;
    setStatus(e.target.checked ? 'This phone is counted once a day. Thank you!' : 'This phone is not counted.');
    if (e.target.checked) usageHello();
  });
  $('#useNoteOk').addEventListener('click', () => useAnswer(true));
  $('#useNoteNo').addEventListener('click', () => useAnswer(false));
}
