// The Update button: looks for new songs and changes behind the remembered links and fetches them.
import { S, $, app, partOf } from '../state.js';
import { libMeta } from '../storage.js';
import { getShared, setShared } from '../share.js';
import { setStatus } from './messages.js';
import { reviewBlocks } from './review.js';
import { isOwnerPart } from '../choices.js';
import { sharedChanges, changesTxt, addFromLink, fetchLinks } from './share-links.js';

S.lastCheck = 0;
function paintUpd() {
  const r = S.updReady || [],
    b = $('#updBtn');
  b.hidden = !r.length;
  if (!r.length) return;
  $('#updLbl').textContent =
    r.length > 1 ? 'Update ' + r.length + ' parts' : 'Update' + (r[0].sh.part ? ' ' + r[0].sh.part : '');
  b.title =
    'New songs or changes are waiting: ' +
    r.map((x) => (x.sh.part ? x.sh.part + ': ' : '') + (x.c ? changesTxt(x.c) : 'download it whole')).join('; ');
}
// when updates newly appear, bring the Update button into view (not while playing, editing, typing or reading the lyrics sheet)
function showUpdBtn(force) {
  const b = $('#updBtn'),
    ae = document.activeElement;
  if (
    !force &&
    (S.playing || S.editMode || S.tap || document.body.classList.contains('wizard') || !$('#sheetView').hidden || (ae && /INPUT|TEXTAREA|SELECT/.test(ae.tagName)))
  )
    return;
  const r = b.getBoundingClientRect();
  if (r.top < 8 || r.bottom > innerHeight - 8) b.scrollIntoView({ block: 'center', behavior: 'smooth' });
}
async function runUpdates() {
  if (reviewBlocks()) return; // an update can replace the song under review
  const list = (S.updReady || []).slice();
  if (!list.length) return;
  $('#updBtn').disabled = true;
  $('#linkBox').hidden = true;
  setStatus('Updating…');
  const waiting = []; // postponed or failed: the button stays for these
  try {
    for (const r of list) {
      if (!(await addFromLink({ url: r.sh.url, slug: r.sh.slug, part: r.sh.part }))) waiting.push(r);
    }
  } finally {
    $('#updBtn').disabled = false;
    S.updReady = waiting;
    paintUpd();
  }
}
export async function checkShared(manual) {
  if (!manual) await app.bgIdle();
  const lib0 = await libMeta().catch(() => []), // the check itself says when the songs cannot be read
    hasPart = (p) => (lib0 || []).some((x) => partOf(x) === p);
  const list = getShared().filter((x) => !(x.part && isOwnerPart(x.part) && hasPart(x.part))); // your own parts are not updated from Dropbox, unless this phone has none of their songs yet
  if (!list.length) {
    S.updReady = [];
    paintUpd();
    if (manual)
      setStatus(
        'Your own parts are not updated from Dropbox: use Restore in Admin if you want the shared version back.',
      );
    return;
  }
  S.lastCheck = Date.now();
  if (manual) setStatus('Checking for updates…');
  let unknown = null,
    failed = null;
  const lj = list.some((x) => x.slug) ? await fetchLinks() : null;
  for (const sh of list)
    if (sh.slug && lj && lj[sh.slug] && lj[sh.slug].url && lj[sh.slug].url !== sh.url) {
      sh.url = lj[sh.slug].url;
      setShared(sh.url, sh.part, sh.slug);
    }
  const res = await Promise.all(
    list.map((sh) =>
      sharedChanges(sh.url, !manual).then(
        (c) => ({ sh, c }),
        (e) => ({ sh, e }),
      ),
    ),
  );
  const ready = res.filter((r) => r.c && (r.c.added || r.c.updated || r.c.reordered || r.c.old));
  for (const r of res) {
    if (r.e) failed = failed || { sh: r.sh, e: r.e };
    else if (r.c == null) unknown = unknown || r.sh;
  }
  const wasShown = !$('#updBtn').hidden;
  S.updReady = ready;
  paintUpd();
  if (ready.length && (manual || !wasShown)) showUpdBtn(manual);
  if (ready.length) {
    const r = ready[0],
      txt = 'Updates are ready' + (r.sh.part ? ' for ' + r.sh.part : '') + ': ' + changesTxt(r.c) + '.';
    setStatus(txt + ' Tap Update next to Play.');
    return;
  }
  if (!manual) return;
  if (unknown) {
    S.updReady = [{ sh: unknown, c: null }];
    paintUpd();
    showUpdBtn(true);
    setStatus(
      'Could not check ' +
        (unknown.part || 'a shared link') +
        ' without downloading everything. Tap Update next to Play to download it whole.',
    );
  } else if (failed)
    setStatus('Could not check ' + (failed.sh.part || 'a shared link') + ': ' + failed.e.message + '.', true);
  else setStatus(list.length > 1 ? 'All shared parts are up to date.' : 'Everything is up to date.');
}

export function initUpdates() {
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && getShared().length && Date.now() - S.lastCheck > 5 * 60e3)
      app.bgRun('shared', () => checkShared(false));
  });
  setInterval(() => {
    if (!document.hidden && getShared().length && Date.now() - S.lastCheck > 15 * 60e3)
      app.bgRun('shared', () => checkShared(false));
  }, 60e3);
  $('#updBtn').addEventListener('click', runUpdates);
}
