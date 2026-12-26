// Songs through a link: the link box, what is new in a shared file, adding its songs, left-out songs, and the links the
// moderator sends to the choir.
import { save, saveJSON } from '../prefs.js';
import { S, $, app, partOf } from '../state.js';
import { fmtT, fmtMB } from '../lib/format.js';
import { toF32 } from '../lib/diff.js';
import { openZip } from '../lib/zip.js';
import { libGet, libListLight, libMeta, libUpdate, sortSongs } from '../storage.js';
import { sugUrl, sugKey } from '../inbox.js';
import { directUrl, fetchBlob, remoteFile, getShared, setShared, shareUrlFor, slugOf, shortUrlFor } from '../share.js';
import { setStatus } from './messages.js';

// the next step after adding songs, in the messages (and taken out again where it no longer fits)
const OPEN_HINT = ' Tap a song to open it.';
import { refreshCurBase } from './suggest.js';
import { paintReq } from './approver-request.js';
import { isOwnerPart, skipGet, isSkipped, skipDeleted, wantsBacksBack, memberBase, oldSongs, shareLinks } from '../choices.js';
import { neededBytes, restoreLibrary } from './share-file.js';
import { checkShared } from './updates.js';
import { paintMemberTips } from './admin.js';

export function showLinkBox(url, shared) {
  if (!shared) S.pendingSlug = null;
  $('#linkGo').hidden = false;
  $('#linkBox').hidden = false;
  $('#linkIn').hidden = false;
  $('#linkIn').value = url || '';
  $('#linkText').textContent = '';
  $('#linkGo').disabled = false;
  $('#linkIntro').textContent =
    shared === 'update' || shared === 'check'
      ? 'Songs shared with you through a link. Only new songs and changes are downloaded.'
      : shared
        ? 'Someone shared a song library with you. Tap Add songs to download it into your library on this device.'
        : 'Paste the Dropbox link to a Part Coach backup. Its songs are added to your library.';
  $('#linkGo').textContent = shared === 'update' || shared === 'check' ? 'Update' : 'Add these songs';
  $('#linkBox').scrollIntoView({ block: 'center', behavior: 'smooth' });
  if (!url && !shared) $('#linkIn').focus({ preventScroll: true });
}
export const mbTxt = (n) => (n / 1048576).toFixed(1) + ' MB';
// how many songs in the shared file are new or newer than the ones here; null if it can't be checked cheaply
export async function sharedChanges(url, bg) {
  const rf = await remoteFile(directUrl(url));
  if (!rf) return null;
  const z = await openZip(rf),
    mb = await z.get('part-coach-backup.json');
  if (!mb) throw new Error('this is not a Part Coach backup file');
  if (bg) await app.bgIdle(); // background check: wait for a pause before reading the library
  const man = JSON.parse(await mb.text()),
    local = await libListLight(),
    byUid = {};
  local.forEach((x) => {
    if (x.uid) byUid[x.uid] = x;
  });
  let added = 0,
    updated = 0;
  for (const m of man.songs) {
    const c = byUid[m.uid];
    if (!c) {
      if (!skipDeleted(m, man) && !isSkipped(m.uid)) added++;
    } else if (
      wantsBacksBack(c, m) ||
      (memberBase(c, man.part) ? c.base.updated : c.updated || c.created) < (m.updated || m.created)
    )
      updated++;
  }
  let reordered = false;
  if (Array.isArray(man.order) && man.part) {
    const mine = sortSongs(local.filter((x) => partOf(x) === man.part))
        .map((x) => x.uid)
        .filter((u) => man.order.includes(u)),
      theirs = man.order.filter((u) => mine.includes(u));
    reordered = mine.join() !== theirs.join();
  }
  if (man.part && !isOwnerPart(man.part)) await rememberBases(z, man, byUid);
  return {
    added,
    updated,
    reordered,
    old: oldSongs(man, local).length,
    total: man.songs.length,
    part: man.part || null,
    bytes: neededBytes(z, man, byUid),
  };
}
// songs shared before suggestions existed: remember their shared version now, so members' edits can be suggested
async function rememberBases(z, man, byUid) {
  let n = 0;
  for (const m of man.songs) {
    let cur = byUid[m.uid];
    const mv = m.updated || m.created;
    if (!cur || cur.base || (cur.updated || cur.created) < mv) continue; // newer on the share: the update itself sets it
    if (cur.light) {
      cur = await libGet(cur.id);
      if (!cur) continue;
    }
    const same = (cur.updated || cur.created) === mv;
    let c0 = same ? toF32(cur.contour) : null;
    if (!c0 && m.files.contour) {
      try {
        c0 = new Float32Array(await (await z.get(m.files.contour)).arrayBuffer());
      } catch (e) {
        continue;
      }
    }
    if (!c0) continue;
    const base = {
      updated: mv,
      contour: Float32Array.from(c0),
      lyrics: (same ? cur.lyrics || [] : m.lyrics || []).map((l) => ({ t: l.t, text: l.text })),
    };
    await libUpdate(cur.id, { base }, { quiet: true });
    n++;
  }
  if (n && S.cur && S.cur.libId != null) refreshCurBase();
}
export function changesTxt(c) {
  const p = [];
  if (c.added) p.push(c.added + ' new song' + (c.added > 1 ? 's' : ''));
  if (c.updated) p.push(c.updated + ' changed song' + (c.updated > 1 ? 's' : ''));
  if (c.old) p.push(c.old + ' old song' + (c.old > 1 ? 's' : '') + ' no longer shared');
  if (c.reordered) p.push('a new song order');
  return (
    p.join(' and ') +
    (c.bytes != null
      ? ' (' + (c.bytes < 1048576 ? 'under 1 MB' : 'about ' + Math.round(c.bytes / 1048576) + ' MB') + ')'
      : '')
  );
}
// upd = {url, slug, part} when run from the Update button: progress goes to the message line, no link box
export async function addFromLink(upd) {
  if (upd && typeof upd.url !== 'string') upd = null;
  $('#linkGo').classList.remove('next-step'); // a click event is not an update
  const out = upd ? $('#status') : $('#linkText'),
    btn = $('#linkGo');
  let url;
  const raw = upd ? upd.url : $('#linkIn').value.trim();
  try {
    url = directUrl(raw);
  } catch (e) {
    out.textContent = e.message[0].toUpperCase() + e.message.slice(1) + '.';
    return;
  }
  if (!upd) btn.disabled = true;
  out.textContent = upd ? 'Updating' + (upd.part ? ' ' + upd.part : '') + '…' : 'Checking the shared library…';
  try {
    let ok = false;
    const rf = await remoteFile(url);
    if (rf) {
      ok = await restoreLibrary(rf, out, true);
      if (ok) out.textContent += ' Downloaded ' + mbTxt(rf.stats.bytes) + '.';
    } else {
      const blob = await fetchBlob(
        url,
        (got, total) => {
          out.textContent = 'Downloading… ' + mbTxt(got) + (total ? ' of ' + mbTxt(total) : '');
        },
        app.okToDownload,
      );
      if (!blob) {
        out.textContent = 'Download cancelled. Tap again when you are on Wi-Fi, or to download anyway.';
        return;
      }
      ok = await restoreLibrary(new File([blob], 'shared library.zip'), out);
    }
    if (ok) {
      setShared(
        raw,
        typeof ok === 'string' ? ok : (upd && upd.part) || null,
        upd ? upd.slug || null : S.pendingSlug || null,
      );
      if (!upd) {
        S.pendingSlug = null;
        app.installTip();
        setStatus(
          'Shared songs are in your library' +
            (typeof ok === 'string' ? ', in the part ' + ok : '') +
            '.' + OPEN_HINT,
        );
        chooseSongHint();
        setTimeout(() => {
          if (!(S.updReady && S.updReady.length)) checkShared(false);
        }, 800);
      }
    }
    if (ok && upd)
      out.textContent = out.textContent
        .replace(OPEN_HINT, '')
        .replace(/^Done: /, 'Update finished' + (upd.part ? ' for ' + upd.part : '') + ': ');
    return ok;
  } catch (e) {
    out.textContent = (upd ? 'Could not update' : 'Could not add the songs') + ': ' + e.message + '.';
    return false;
  } finally {
    if (!upd) btn.disabled = false;
  }
}
// first songs downloaded: opening one is the next step, so the first song pulses until a song is opened
function chooseSongHint() {
  $('#linkGo').hidden = true;
  $('#linkIn').hidden = true;
  $('#linkText').textContent = $('#linkText').textContent.replace(OPEN_HINT, '');
  $('#linkIntro').textContent =
    '✓ The songs are on this phone.' + (S.cur && S.cur.libId != null ? '' : ' Now tap a song above to open it.');
  if (S.cur && S.cur.libId != null) return;
  // the song list is drawn again after the download: wait for it
  setTimeout(() => {
    const b = $('#songList .song-open');
    if (!b || (S.cur && S.cur.libId != null)) return;
    b.classList.add('next-step', 'pick-hint');
    b.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }, 300);
}
export function chooseSongHintOff() {
  for (const b of document.querySelectorAll('.pick-hint')) b.classList.remove('next-step', 'pick-hint');
}
export function paintSkipList() {
  const box = $('#skipList');
  if (!box) return;
  const sk = skipGet(),
    mine = Object.entries(sk).filter(([u, x]) => x.part === S.part);
  box.hidden = !mine.length;
  if (!mine.length) {
    box.innerHTML = '';
    return;
  }
  box.innerHTML = '<b class="small skip-head">Not on this phone (' + mine.length + ')</b>';
  mine.forEach(([u, x]) => {
    const d = document.createElement('div');
    d.className = 'skip-row';
    d.innerHTML =
      '<span><span class="skip-name"></span><span class="small"></span></span><button type="button">Download</button>';
    d.querySelector('.skip-name').textContent = x.name;
    d.querySelector('.small').textContent = ' ' + fmtT(x.dur || 0) + (x.size ? ' · ' + fmtMB(x.size) : '');
    d.querySelector('button').addEventListener('click', (e) => fetchSkipped(u, e.target));
    box.appendChild(d);
  });
}
async function fetchSkipped(uid, btn) {
  const it = skipGet()[uid];
  if (!it) return;
  const sh = getShared().find((x) => x.part === it.part) || getShared()[0];
  if (!sh) {
    setStatus(
      'The share link for ' + it.part + ' is not on this phone any more. Open the link from your moderator again.',
      true,
    );
    return;
  }
  let url;
  try {
    url = directUrl(sh.url);
  } catch (e) {
    setStatus(e.message, true);
    return;
  }
  if (btn) btn.disabled = true;
  const out = $('#status');
  out.textContent = 'Downloading ' + it.name + '…';
  try {
    const rf = await remoteFile(url),
      only = new Set([uid]);
    if (rf) await restoreLibrary(rf, out, true, false, { only });
    else {
      const blob = await fetchBlob(
        url,
        (got, total) => {
          out.textContent = 'Downloading… ' + mbTxt(got) + (total ? ' of ' + mbTxt(total) : '');
        },
        app.okToDownload,
      );
      if (blob) await restoreLibrary(new File([blob], 'shared library.zip'), out, false, false, { only });
    }
  } catch (e) {
    out.textContent = 'Could not download ' + it.name + ': ' + ((e && e.message) || 'unknown error') + '.';
  } finally {
    if (btn) btn.disabled = false;
    paintSkipList();
  }
}
export async function fetchLinks() {
  try {
    const r = await fetch('links.json', { cache: 'no-store' });
    if (!r.ok) return null;
    const j = await r.json();
    if (j && typeof j._suggest === 'string' && /^https:\/\//.test(j._suggest) && !sugKey()) {
      save('pc-sugurl', j._suggest.trim(), 'the address of the inbox');
      paintMemberTips();
      paintReq();
    }
    return j && typeof j === 'object' ? j : null;
  } catch (e) {
    return null;
  }
}
function makeLinksJson() {
  const L = shareLinks(),
    out = {};
  Object.keys(L).forEach((part) => {
    if (L[part]) out[slugOf(part)] = { part, url: L[part] };
  });
  if (sugUrl()) out._suggest = sugUrl();
  const t = $('#shareText');
  if (!Object.keys(out).length) {
    t.textContent = 'Paste the Dropbox link of at least one part and tap Share link first.';
    return;
  }
  const blob = new Blob([JSON.stringify(out, null, 2) + '\n'], { type: 'application/json' }),
    a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'links.json';
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    URL.revokeObjectURL(a.href);
    a.remove();
  }, 3000);
  t.textContent =
    'Saved links.json with ' +
    Object.keys(out)
      .map((k) => out[k].part)
      .join(', ') +
    '. Upload it to your GitHub repo next to index.html; the short links work a minute or two later.';
}
async function shareLibrary() {
  const out = $('#shareText'),
    raw = $('#shareIn').value.trim();
  try {
    directUrl(raw);
  } catch (e) {
    out.textContent = e.message[0].toUpperCase() + e.message.slice(1) + '.';
    return;
  }
  {
    const L = shareLinks();
    L[S.part] = raw;
    saveJSON('pc-sharelinks', L, 'the share link');
  }
  const lj = await fetchLinks(),
    ent = lj && lj[slugOf(S.part)],
    short = !!(ent && ent.url && ent.url.trim() === raw);
  const url = short ? shortUrlFor(S.part) : shareUrlFor(raw),
    text = '🎵 ' + S.part + ' practice songs for Part Coach — tap to open:';
  out.innerHTML = '';
  const note = short
    ? ''
    : ent
      ? ' (links.json on your site has an older Dropbox link for ' +
        S.part +
        ', so this is the long link. Make links.json again and upload it.)'
      : ' (This is the long link. For a short one, tap Make links.json and upload it to GitHub.)';
  if (navigator.share) {
    try {
      await navigator.share({ title: 'Part Coach – ' + S.part, text, url });
      out.textContent = 'Shared.' + note;
      return;
    } catch (e) {
      if (e && e.name === 'AbortError') return;
    }
  }
  let copied = false;
  try {
    await navigator.clipboard.writeText(text + ' ' + url);
    copied = true;
  } catch (e) {} // the link is shown to copy by hand
  out.textContent =
    (copied ? 'Copied, ready to paste in your choir chat: ' : 'Copy this and send it to your choir: ') + text + ' ';
  const sp = document.createElement('span');
  sp.className = 'share-url';
  sp.textContent = url;
  out.appendChild(sp);
  if (note) out.appendChild(document.createTextNode(note));
}
// opened from a shared link: tell the person whether they already have these songs
async function openSharedLink(url, slug, partName) {
  showLinkBox(url, true);
  S.pendingSlug = slug || null;
  $('#linkIntro').textContent =
    (partName ? partName + ': songs' : 'Songs') + ' shared with you. Checking what you already have…';
  $('#linkText').textContent = '';
  let c = null,
    err = null;
  for (let i = 0; i < 2 && !c; i++) {
    try {
      c = await sharedChanges(url);
      err = c ? null : 'partial download not available';
    } catch (e) {
      err = (e && e.message) || 'unknown error';
    }
    if (!c && i === 0) await new Promise((r) => setTimeout(r, 1200));
  }
  if (!c) {
    // quick check failed: still tell people who already have songs of this part that this is an update
    const mine = partName ? (await libMeta()).filter((x) => x.part === partName).length : 0;
    if (mine) {
      $('#linkIntro').textContent =
        'You already have ' +
        mine +
        ' song' +
        (mine > 1 ? 's' : '') +
        ' in ' +
        partName +
        '. Tap Update to get any new songs and changes.';
      $('#linkGo').textContent = 'Update';
      setShared(url, partName, slug || null);
    } else
      $('#linkIntro').textContent =
        (partName ? partName + ': songs shared with you.' : 'A song library was shared with you.') +
        ' Tap Add songs to download them into your library on this device.';
    $('#linkText').textContent = '(The quick check did not work: ' + err + '.)';
    setStatus(
      (mine ? 'Updates for ' : 'Someone shared ') +
        (partName || 'songs') +
        (mine ? ' may be ready.' : ' with you.') +
        ' See the Song section below.',
    );
    linkGoHint();
    return;
  }
  const name = partName || c.part || 'these songs',
    have = c.total - c.added;
  if (!have) {
    $('#linkIntro').textContent =
      name +
      ': ' +
      c.total +
      ' song' +
      (c.total > 1 ? 's' : '') +
      ' shared with you. Tap Add songs to download them into your library on this device.';
    setStatus('Someone shared ' + name + ' with you. See the Song section below.');
    linkGoHint();
    return;
  }
  if (!c.added && !c.updated) {
    setShared(url, c.part || partName || null, slug || null);
    S.pendingSlug = null;
    $('#linkBox').hidden = false;
    $('#linkIntro').textContent =
      '✓ You already have all ' +
      c.total +
      ' song' +
      (c.total > 1 ? 's' : '') +
      ' of ' +
      name +
      ', and they are up to date. New songs and changes will show up as an Update button next to Play.';
    $('#linkGo').hidden = true;
    $('#linkText').textContent = '';
    setStatus('You already have everything from this link.');
    return;
  }
  $('#linkIntro').textContent =
    'You already have ' +
    have +
    ' of the ' +
    c.total +
    ' songs of ' +
    name +
    '. Updates are ready: ' +
    changesTxt(c) +
    '.';
  $('#linkGo').textContent = 'Update';
  setStatus('Updates are ready for ' + name + '. Tap Update in the Song section.');
  linkGoHint();
}
// opened from a share link: Add songs (or Update) is the next step, so it pulses and comes into view
function linkGoHint() {
  const b = $('#linkGo');
  if (b.hidden) return;
  b.classList.add('next-step');
  afterStart(() => b.scrollIntoView({ block: 'center', behavior: 'smooth' }));
}
// when the loading screen is gone: before that nobody sees it, and opening the first song writes its own status text
function afterStart(run) {
  if (!$('#bootView')) {
    setTimeout(run, 200);
    return;
  }
  const t = setInterval(() => {
    if ($('#bootView')) return;
    clearInterval(t);
    run();
  }, 200);
}

// called once at the start, when the library is known: buttons, and the link the app was opened with
export function initLinks() {
  // keep the progress / result text under the link box on screen as it changes (phones: it used to sit just below the screen edge)
  new MutationObserver(() => {
    const el = document.getElementById('linkText');
    if (!el || document.getElementById('linkBox').hidden || !el.textContent) return;
    const r = el.getBoundingClientRect();
    if (r.bottom > innerHeight - 24 || r.top < 0) el.scrollIntoView({ block: 'end', behavior: 'smooth' });
  }).observe(document.getElementById('linkText'), { childList: true, characterData: true, subtree: true });
  $('#linkGo').addEventListener('click', () => addFromLink());
  $('#linksMake').addEventListener('click', makeLinksJson);
  $('#linkIn').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') addFromLink();
  });
  $('#linkCancel').addEventListener('click', () => {
    $('#linkBox').hidden = true;
  });
  $('#shareGo').addEventListener('click', shareLibrary);
  try {
    const q = location.search.slice(1),
      short = /^[a-z0-9-]+$/i.test(q) ? q.toLowerCase() : new URLSearchParams(location.search).get('p');
    if (short && getShared().some((x) => x.slug === slugOf(short))) {
      /* already added: the regular update check covers it */
    } else if (short) {
      fetchLinks().then((lj) => {
        const ent = lj && lj[slugOf(short)];
        if (!ent) {
          const why = lj
            ? 'This short link (' + short + ') is not set up yet. Ask the person who sent it for a new link.'
            : 'The link could not be checked: no connection. Open it again when you are online.';
          afterStart(() => setStatus(why, true));
          return;
        }
        if (ent.part && isOwnerPart(ent.part)) {
          // the moderator's own part: shared from here. On a new phone or browser (no songs of it yet) it is downloaded like for a member
          libMeta().then((m) => {
            if (!m.some((x) => partOf(x) === ent.part)) openSharedLink(ent.url, slugOf(short), ent.part);
            else
              setStatus(
                ent.part +
                  ' is your own part, shared from this phone, so the link does not replace it. To bring back the shared version, use Admin → Restore.',
              );
          });
          return;
        }
        openSharedLink(ent.url, slugOf(short), ent.part);
      });
    }
    const sharedLib = short ? null : new URLSearchParams(location.search).get('lib');
    if (sharedLib) {
      history.replaceState(null, '', location.pathname + location.hash);
      setTimeout(() => openSharedLink(sharedLib, null, null), 100);
    }
    // other remembered links are checked too (the opened one is handled by openSharedLink)
    if (getShared().length) BOOT.push(checkShared(false).catch(() => {})); // checked again later by itself
  } catch (e) {} // a page address that cannot be read is no share link
}
