// The repeat button (song, part, shuffle) and the next and previous song.
import { prepareTempo } from './speed.js';
import { play, stop } from './player.js';
import { setStatus } from './messages.js';
import { mediaOff } from './media.js';
import { isWholeLoop, loopWholeSong, updateLoopUI } from './loop.js';
import { draw } from './graph.js';
import { libMeta, sortSongs } from '../storage.js';
import { S, $, partOf } from '../state.js';
import { openLibSong } from './open-song.js';
// playback mode, cycled by the repeat button: off → repeat song → play part → repeat part → shuffle part
const PMODES = ['off', 'song', 'part', 'partloop', 'shuffle'];
const PM_INFO = {
  off: ['Repeat: off. Tap to repeat this song', ''],
  song: [
    'Repeat this song',
    '<text x="12" y="15.2" font-size="8.5" font-weight="700" text-anchor="middle" fill="currentColor" stroke="none">1</text>',
  ],
  part: ['Play the part: the next song starts when this one ends', ''],
  partloop: [
    'Repeat the whole part',
    '<text x="12" y="14.8" font-size="6.5" font-weight="700" text-anchor="middle" fill="currentColor" stroke="none">all</text>',
  ],
  shuffle: ['Shuffle the part', ''],
};
const PM_REPEAT =
  '<path d="M17 2l3 3-3 3"/><path d="M4 11V9a4 4 0 0 1 4-4h12"/><path d="M7 22l-3-3 3-3"/><path d="M20 13v2a4 4 0 0 1-4 4H4"/>';
const PM_ICON = {
  off: PM_REPEAT,
  song: PM_REPEAT,
  partloop: PM_REPEAT,
  part: '<path d="M4 6h11M4 11h11M4 16h7"/><path d="M15 14l6 3.5-6 3.5z" fill="currentColor"/>',
  shuffle:
    '<path d="M16 3h5v5"/><path d="M4 20L21 3"/><path d="M21 16v5h-5"/><path d="M15 15l6 6"/><path d="M4 4l5 5"/>',
};
export function paintSongLoop() {
  const b = document.getElementById('songLoop');
  if (!b) return;
  if (S.pmode == null) {
    S.pmode = 'off';
    try {
      const v = localStorage.getItem('pc-pmode');
      if (PMODES.includes(v)) S.pmode = v;
    } catch (e) {}
  }
  if (S.pmode === 'song' && !isWholeLoop() && !S.songOpening) {
    S.pmode = 'off';
    try {
      localStorage.setItem('pc-pmode', 'off');
    } catch (e) {}
  }
  const m = S.pmode,
    on = m !== 'off';
  b.setAttribute('aria-pressed', String(on));
  b.classList.toggle('guide-on', on);
  b.title = PM_INFO[m][0];
  b.setAttribute('aria-label', PM_INFO[m][0]);
  b.innerHTML =
    '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    PM_ICON[m] +
    PM_INFO[m][1] +
    '</svg>';
}
function setPMode(m) {
  const was = S.pmode;
  S.pmode = m;
  try {
    localStorage.setItem('pc-pmode', m);
  } catch (e) {}
  if (m === 'song') loopWholeSong();
  else if (was === 'song' && isWholeLoop()) {
    S.loop.a = S.loop.b = null;
    S.loop.on = false;
    $('#loopOn').checked = false;
    S.passes = [];
    S.tPasses = [];
    S.ghost = [];
    updateLoopUI();
    draw();
  }
  if (m === 'shuffle') S.shuf = null;
  paintSongLoop();
  const part = S.curPart || S.part;
  setStatus(
    {
      off: 'The song plays once.',
      song: 'This song repeats.',
      part: 'Playing through ' + part + ': the next song in the list starts when this one ends.',
      partloop: 'Repeating all songs of ' + part + '.',
      shuffle: 'Shuffling the songs of ' + part + '.',
    }[m],
  );
}
async function playPrevSong() {
  return playNextSong(true, -1);
}
export async function playNextSong(manual, dir) {
  dir = dir || 1;
  const part = S.curPart || S.part,
    list = sortSongs((await libMeta()).filter((x) => partOf(x) === part));
  if (!list.length) return;
  const curId = S.cur && S.cur.libId != null ? S.cur.libId : null,
    cur = list.findIndex((x) => x.id === curId);
  let next;
  if (S.pmode === 'shuffle' && dir > 0) {
    S.shuf = (S.shuf || []).filter((id) => list.some((x) => x.id === id)); // not from another part, not deleted since
    if (!S.shuf.length) {
      const ids = list.map((x) => x.id).filter((id) => id !== curId);
      for (let i = ids.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [ids[i], ids[j]] = [ids[j], ids[i]];
      }
      S.shuf = ids.length ? ids : [list[0].id];
    }
    next = S.shuf.shift();
  } else {
    let k = cur + dir;
    if (k < 0) k = list.length - 1;
    if (k >= list.length) {
      if (S.pmode === 'partloop' || manual) k = 0;
      else {
        setStatus('That was the last song of ' + part + '.');
        return;
      }
    }
    next = list[k].id;
  }
  const was = !manual || S.playing;
  if (was) S.keepMedia = true;
  if (manual) stop();
  if (manual && list.length === 1 && next === curId) {
    S.keepMedia = false;
    setStatus(list[0].name + ' is the only song in ' + part + '.');
    if (was) play();
    return;
  }
  const rate = S.rate;
  if (was) S.keepMedia = true; // keep the lock-screen controls (and the page awake) while the next song opens
  try {
    if (!(await openLibSong(next, true))) {
      S.keepMedia = false;
      if (was) mediaOff(); // refused: the lock screen shows that it is paused
      return;
    }
    if (rate !== 1) {
      S.rate = rate;
      $('#tempo').value = String(rate);
      await prepareTempo();
    }
  } finally {
    S.keepMedia = false;
  }
  const k = list.findIndex((x) => x.id === next);
  if (was) await play();
  else mediaOff();
  setStatus(
    (was ? 'Now playing: ' : 'Next song: ') +
      list[k].name +
      ' (' +
      (k + 1) +
      ' of ' +
      list.length +
      ' in ' +
      part +
      ').',
  );
}

// called once at the start
export function initPlaylist() {
  $('#nextSong').addEventListener('click', () => playNextSong(true));
  $('#prevSong').addEventListener('click', playPrevSong);
  $('#songLoop').addEventListener('click', () => {
    const m = S.pmode === 'song' && !isWholeLoop() ? 'off' : S.pmode;
    setPMode(PMODES[(PMODES.indexOf(m) + 1) % PMODES.length]);
  });
  paintSongLoop();
}
