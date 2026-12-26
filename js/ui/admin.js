// Admin: unlocking as moderator or approver (in Settings) and locking again, the shield button and the Admin screen, a moderator phone switching
// over to a member's, and the tips members see (the tip after a song). Moved out of index.html in 3.1.15.
import { forget, save } from '../prefs.js';
import { S, $ } from '../state.js';
import { sugKey, appKey, sugUrl, sugGet, sugList, devTag } from '../inbox.js';
import { ownerParts, shareLinks } from '../choices.js';
import { getShared, setShared, slugOf } from '../share.js';
import { setStatus, dlg } from './messages.js';
import { closeScreen, openScreen } from './modes.js';
import { paintReq, paintReqAdmin, reqFetch } from './approver-request.js';
import { sugFetchInbox } from './moderator-inbox.js';
import { apFetch } from './approver.js';
import { paintSugBtn } from './review.js';
import { paintUnpub } from './unpublished.js';
import { checkShared } from './updates.js';
import { refreshCurBase } from './suggest.js';
import { curSongName } from './open-song.js';
import { usageFetch } from './usage.js';

function memberTips() {
  return !sugKey() && !!sugUrl();
}
export function paintMemberTips() {
  const on = memberTips();
  document.querySelectorAll('.member-tip').forEach((e) => (e.hidden = !on));
  if (!on) $('#endTip').hidden = true;
}
function endTipOff() {
  try {
    return localStorage.getItem('pc-endtip-off') === '1' || sugList().length > 0;
  } catch (e) {
    return false;
  }
}
// a song played to the end: a quiet moment for the tip (once per opened song; never after a first suggestion or Don't show again)
export function endTipMaybe() {
  if (!memberTips() || (S.cur && S.cur.warmup) || endTipOff() || S.endTipShown === (curSongName() || '?')) return;
  S.endTipShown = curSongName() || '?';
  $('#endTip').hidden = false;
  const t = $('#tabEditor');
  t.classList.add('next-step');
  clearTimeout(t._tip);
  t._tip = setTimeout(() => t.classList.remove('next-step'), 8000);
}
export function endTipHide() {
  $('#endTip').hidden = true;
  const t = $('#tabEditor');
  clearTimeout(t._tip);
  t.classList.remove('next-step');
}
export function paintAdmin() {
  const ok = !!sugKey(),
    ap = !ok && !!appKey();
  paintReq();
  if (!ok) {
    S.reqs = [];
    paintReqAdmin();
  }
  $('#adminLock').hidden = ok || ap;
  $('#apBox').hidden = !ap;
  if (ap) $('#apParts').textContent = S.parts.join(', ');
  $('#adminTools').hidden = !ok;
  // the shield at the top says at a glance that this device has admin rights (3.4.0); Settings then needs no Admin part
  $('#adminBtn').hidden = !ok;
  if (!ok && !$('#adminScreen').hidden) closeScreen();
  $('#lockUrlRow').hidden = !!sugUrl();
  paintAdminTools();
  paintMemberTips();
  const own = ok ? [] : ownerParts().filter((x) => S.parts.includes(x));
  $('#ownerBox').hidden = !own.length;
  if (own.length) $('#ownerParts').textContent = own.join(', ');
  $('#leadPanel').hidden = ok;
}
// moderator tools that live next to what they work on: lyrics tools in the Lyrics editor, pitch line / beat tools under the editor buttons
export function paintAdminTools() {
  const ok = !!sugKey();
  $('#lyrTools').hidden = !ok;
  $('#pitchTools').hidden = !ok || $('#edFold').hidden;
}
const NO_ROOM = 'The key is right, but this device has no room to keep it. Free some storage, then try again.';
async function unlockAdmin() {
  const key = $('#sugKeyIn').value,
    lu = $('#lockUrl').value.trim(),
    t = $('#lockText');
  if (lu) {
    save('pc-sugurl', lu, 'the address of the inbox');
    $('#sugUrlIn').value = lu;
  }
  const url = sugUrl();
  if (!url) {
    t.textContent = 'Paste the inbox address first.';
    return;
  }
  if (!key) {
    t.textContent = 'Type your review key.';
    return;
  }
  t.textContent = 'Checking…';
  try {
    await sugGet(url, { action: 'list', key });
    if (!save('pc-sugkey', key, 'the review key')) {
      t.textContent = NO_ROOM;
      return;
    }
    $('#sugKeyIn').value = '';
    t.textContent = '';
    paintAdmin();
    openScreen('admin'); // what you unlocked it for
    sugFetchInbox(false);
    reqFetch();
    usageFetch();
    setStatus('Admin unlocked on this device.');
  } catch (e) {
    if (!/wrong review key/.test(e.message || '')) {
      t.textContent = 'Could not check the key: ' + e.message + '.';
      return;
    }
    try {
      await sugGet(url, { action: 'alist', key, parts: S.parts.join(','), dev: devTag() });
      if (!save('pc-appkey', key, 'the approver key')) {
        t.textContent = NO_ROOM;
        return;
      }
      $('#sugKeyIn').value = '';
      t.textContent = '';
      paintAdmin();
      apFetch(true);
      setStatus('Approving is unlocked on this phone. Suggestions to check appear as To approve next to Play.');
    } catch (e2) {
      t.textContent = /wrong approver key/.test(e2.message || '')
        ? 'That key is not right.'
        : 'Could not check the key: ' + e2.message + '.';
    }
  }
}
// a locked moderator phone that should now work like a member's: forget which parts were "yours", so edits become suggestions again
export async function ownerRelease() {
  const r = await dlg({
    title: 'Use this phone like a member?',
    html: '<p class="kv-sub">The songs stay on this phone. From now on they are treated like a member\'s copy: Update brings the moderator\'s new versions, and your edits can be sent as suggestions. To work as the moderator again, unlock admin with the review key.</p>',
    buttons: [
      { label: 'Switch over', value: 'go', primary: true },
      { label: 'Cancel', value: null },
    ],
  });
  if (r.value !== 'go') return;
  const parts = ownerParts(),
    L = shareLinks();
  forget('pc-owner-parts');
  forget('pc-unpub');
  parts.forEach((p) => {
    if (L[p] && !getShared().some((x) => x.part === p)) setShared(L[p], p, slugOf(p));
  }); // follow each part's own share link for updates
  paintAdmin();
  paintUnpub();
  setStatus("This phone now works like a member's. Checking the shared versions…");
  try {
    await checkShared(false);
  } catch (e) {} // checked again later by itself
  await refreshCurBase(); // remembers the shared version of each song, so edits can be compared and suggested
  setStatus("Done: this phone works like a member's. Edits you make (or made) can be sent with Suggest my edits.");
}

// the panel's buttons (called once from the page's script)
export function initAdmin() {
  $('#adminUnlock').addEventListener('click', unlockAdmin);
  $('#sugKeyIn').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      unlockAdmin();
    }
  });
  $('#apCheck').addEventListener('click', () => apFetch(true));
  $('#apLock').addEventListener('click', () => {
    forget('pc-appkey');
    S.apInbox = [];
    paintSugBtn();
    paintAdmin();
    setStatus('Approving is locked on this phone.');
  });
  $('#ownerRelease').addEventListener('click', ownerRelease);
  $('#adminLockBtn').addEventListener('click', () => {
    forget('pc-sugkey');
    S.inbox = [];
    paintSugBtn();
    paintAdmin();
    setStatus('Admin locked on this device.');
  });
  $('#endTipOff').addEventListener('click', () => {
    save('pc-endtip-off', '1', 'that you do not want this tip');
    endTipHide();
  });
}
