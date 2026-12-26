// Becoming an approver: a member asks, the moderator says yes, the member's app receives the key.
import { forget, save, saveJSON } from '../prefs.js';
import { S, $ } from '../state.js';
import { esc } from '../lib/format.js';
import { newSugId, sugUrl, sugKey, appKey, devTag, sugPost, sugGet } from '../inbox.js';
import { setStatus, dlg, busyShow, busyHide } from './messages.js';
import { apFetch } from './approver.js';
import { paintAdmin } from './admin.js';

function reqGet() {
  try {
    return JSON.parse(localStorage.getItem('pc-apreq') || 'null');
  } catch (e) {
    return null;
  }
}
function reqSave(r) {
  if (r) saveJSON('pc-apreq', r, 'your request');
  else forget('pc-apreq');
}
export function paintReq() {
  const box = $('#reqBox');
  if (!box) return;
  const show = !sugKey() && !appKey() && !!sugUrl();
  box.hidden = !show;
  if (!show) return;
  const r = reqGet(),
    f = $('#reqForm'),
    t = $('#reqText');
  if (r && r.status === 'new') {
    f.hidden = true;
    t.textContent =
      'Request sent on ' +
      new Date(r.at).toLocaleDateString() +
      ' as ' +
      r.name +
      ' (' +
      r.part +
      '). Waiting for the moderator: approving unlocks here by itself when they say yes.';
    return;
  }
  f.hidden = false;
  t.textContent =
    r && r.status === 'declined' ? 'The moderator said no to your last request. You can ask again later.' : '';
  const sel = $('#reqPart'),
    want = (r && r.part) || S.part;
  sel.innerHTML = '';
  S.parts.forEach((p) => {
    const o = document.createElement('option');
    o.value = o.textContent = p;
    if (p === want) o.selected = true;
    sel.appendChild(o);
  });
  if (r && r.name && !$('#reqName').value) $('#reqName').value = r.name;
}
export async function reqSend() {
  const name = $('#reqName').value.trim(),
    part = $('#reqPart').value,
    t = $('#reqText');
  if (!name) {
    t.textContent = 'Type your name first, so the moderator knows who is asking.';
    $('#reqName').focus();
    return;
  }
  const id = newSugId();
  busyShow('Sending your request…');
  try {
    await sugPost(sugUrl(), { action: 'request', id, name, part, dev: devTag() });
    reqSave({ id, name, part, at: Date.now(), status: 'new' });
    paintReq();
    await busyHide('Sent');
    setStatus('Thank you! Your request went to the moderator.');
  } catch (e) {
    await busyHide(null);
    t.textContent = /approvers off/.test(e.message || '')
      ? 'Approving is not switched on for your choir yet. Tell the moderator you would like to help.'
      : 'Could not send the request: ' + e.message + '.';
  }
}
export async function reqPoll() {
  const r = reqGet(),
    url = sugUrl();
  if (!r || r.status !== 'new' || !url || appKey()) return;
  try {
    const j = await sugGet(url, { action: 'rstatus', id: r.id });
    if (j.status === 'granted' && j.key) {
      if (!save('pc-appkey', j.key, 'your approver key')) return; // the request stays, so the key is asked for again
      reqSave(null);
      paintAdmin();
      apFetch(false);
      dlg({
        title: 'You are now an approver',
        html:
          '<p class="kv-sub">The moderator said yes: you can now check suggestions for ' +
          esc(r.part) +
          '. When there is something to check, a To approve button appears next to Play. Thank you for helping!</p>',
        buttons: [{ label: 'OK', value: null, primary: true }],
      });
    } else if (j.status === 'declined') {
      r.status = 'declined';
      reqSave(r);
      paintReq();
    }
  } catch (e) {} // no internet: asked again at the next check
}
// moderator: open requests
S.reqs = [];
export async function reqFetch() {
  const url = sugUrl(),
    key = sugKey();
  if (!url || !key) {
    S.reqs = [];
    paintReqAdmin();
    return;
  }
  try {
    const before = new Set(S.reqs.map((x) => x.id)),
      j = await sugGet(url, { action: 'rlist', key });
    S.reqs = (j.list || []).sort((a, b) => a.received - b.received);
    paintReqAdmin();
    const fresh = S.reqs.filter((x) => !before.has(x.id));
    if (fresh.length)
      setStatus(
        (fresh.length > 1 ? fresh.length + ' members ask' : fresh[0].name + ' (' + fresh[0].part + ') asks') +
          ' to become an approver. See Approver requests in Admin.',
      );
  } catch (e) {} // no internet: asked again at the next check
}
export function paintReqAdmin() {
  const box = $('#reqAdmin'),
    n = S.reqs.length,
    dot = $('#reqDot');
  box.hidden = !n;
  dot.hidden = !n;
  dot.textContent = n + ' approver request' + (n > 1 ? 's' : '');
  const L = $('#reqList');
  L.innerHTML = '';
  S.reqs.forEach((r) => {
    const d = document.createElement('div');
    d.className = 'req-item';
    d.innerHTML =
      '<span><b></b> <span class="small"></span></span><div class="row"><button type="button" class="primary">Approve</button><button type="button">Decline</button></div>';
    d.querySelector('b').textContent = r.name;
    d.querySelector('.small').textContent = r.part + ' · ' + new Date(r.received).toLocaleDateString();
    const [ok, no] = d.querySelectorAll('button');
    ok.addEventListener('click', () => reqDecide(r, 'granted'));
    no.addEventListener('click', () => reqDecide(r, 'declined'));
    L.appendChild(d);
  });
}
async function reqDecide(r, status) {
  busyShow(status === 'granted' ? 'Giving ' + r.name + ' the approver key…' : 'Declining…');
  try {
    await sugPost(sugUrl(), { action: 'rdecide', key: sugKey(), id: r.id, status });
    S.reqs = S.reqs.filter((x) => x !== r);
    paintReqAdmin();
    await busyHide('Done');
    setStatus(
      status === 'granted'
        ? r.name + ' is now an approver for ' + r.part + ': their app unlocks approving the next time it opens.'
        : 'Request from ' + r.name + ' declined.',
    );
  } catch (e) {
    await busyHide(null);
    setStatus('Could not answer the request: ' + e.message + '.', true);
  }
}
