// Lock screen and headset buttons, and keeping the phone playing while the screen is off.
import { save } from '../prefs.js';
import { prepareTempo } from './speed.js';
import { play, seek, stop } from './player.js';
import { setStatus } from './messages.js';
import { libMeta, sortSongs } from '../storage.js';
import { S, $, partOf } from '../state.js';
import { openLibSong } from './open-song.js';
import { curT } from '../beat.js';
// silent media element + media session: lock-screen controls and keeps Android treating the page as playing media.
// Chrome on Android shows the media controls only for media of 5 seconds or longer, so the silent loop is 20 s long
// (8-bit, 4 kHz: about 80 kB; a tiny dither so it is never "digital silence", far below hearing).
function silentWavUrl() {
  const sr = 4000,
    n = sr * 20,
    b = new ArrayBuffer(44 + n),
    v = new DataView(b),
    w = (o, s) => {
      for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i));
    };
  w(0, 'RIFF');
  v.setUint32(4, 36 + n, true);
  w(8, 'WAVE');
  w(12, 'fmt ');
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, sr, true);
  v.setUint32(28, sr, true);
  v.setUint16(32, 1, true);
  v.setUint16(34, 8, true);
  w(36, 'data');
  v.setUint32(40, n, true);
  for (let i = 0; i < n; i++) v.setUint8(44 + i, 128 + ((i * 7919) % 997 === 0 ? 1 : 0));
  return URL.createObjectURL(new Blob([b], { type: 'audio/wav' }));
}
export function hsResume() {
  try {
    return localStorage.getItem('pc-hsresume') !== '0';
  } catch (e) {
    return true;
  }
}
function mediaPos() {
  try {
    if ('mediaSession' in navigator && navigator.mediaSession.setPositionState && S.dur > 0)
      navigator.mediaSession.setPositionState({
        duration: S.dur,
        playbackRate: S.rate || 1,
        position: Math.max(0, Math.min(S.dur, curT())),
      });
  } catch (e) {} // lock screen only: the song plays anyway
}
export function mediaOn() {
  try {
    if (!S.keep) {
      S.keep = new Audio(silentWavUrl());
      S.keep.loop = true;
      S.keep.setAttribute('playsinline', '');
    }
    clearTimeout(S.keepOffT);
    if (S.keep.paused) {
      const p = S.keep.play();
      if (p && p.catch) p.catch(() => {}); // refused before the first touch: tried again with the next Play
    }
    if ('mediaSession' in navigator) {
      mediaMeta();
      navigator.mediaSession.playbackState = 'playing';
      mediaPos();
      if (!S.msHandlers) {
        S.msHandlers = true;
        const H = (a, f) => {
          try {
            navigator.mediaSession.setActionHandler(a, f);
          } catch (e) {} // this phone does not know this button
        };
        H('play', () => {
          if (!S.playing && !S.review) play();
          else if (S.playing) stop();
        }); // some headsets send play for every press
        H('pause', () => {
          if (S.playing || S.review) stop();
          else play();
        });
        H('stop', () => stop());
        H('nexttrack', () => mediaSkip(1));
        H('previoustrack', () => mediaSkip(-1));
        H('seekbackward', (d) => {
          seek(curT() - ((d && d.seekOffset) || 5));
          mediaPos();
        });
        H('seekforward', (d) => {
          seek(curT() + ((d && d.seekOffset) || 5));
          mediaPos();
        });
        H('seekto', (d) => {
          if (d && d.seekTime != null) {
            seek(d.seekTime);
            mediaPos();
          }
        });
      }
    }
  } catch (e) {} // lock screen only
}
function mediaMeta(title, paused) {
  try {
    if (!('mediaSession' in navigator)) return;
    const pic = paused ? 'icon-paused' : 'icon'; // long names scroll away, the picture stays (and some phones take the colour from it)
    navigator.mediaSession.metadata = new MediaMetadata({
      title: (paused ? 'Paused · ' : '') + (title || $('#songName').textContent), // first: small players show only this line
      artist: 'Part Coach' + (S.curPart || S.part ? ' · ' + (S.curPart || S.part) : ''),
      artwork: [
        { src: pic + '-192.png', sizes: '192x192', type: 'image/png' },
        { src: pic + '-512.png', sizes: '512x512', type: 'image/png' },
      ],
    });
  } catch (e) {} // lock screen only
}
// lock screen ⏮ ⏭: the title changes at once; quick taps add up (⏭⏭ = two songs on); the song opens once the taps stop.
// Meanwhile the silent media keeps playing, so the phone keeps the controls and does not put the page to sleep.
S.skip = null;
async function mediaSkip(dir) {
  const part = S.curPart || S.part,
    list = sortSongs((await libMeta()).filter((x) => partOf(x) === part));
  if (!list.length) return;
  const sk =
    S.skip ||
    (S.skip = {
      pos: Math.max(
        0,
        list.findIndex((x) => S.cur && x.id === S.cur.libId),
      ),
      was: S.playing,
    });
  if (S.playing) {
    sk.was = true;
    stop();
  }
  sk.pos = (((sk.pos + dir) % list.length) + list.length) % list.length;
  sk.id = list[sk.pos].id;
  sk.list = list;
  mediaMeta(list[sk.pos].name + ' – loading…');
  try {
    navigator.mediaSession.playbackState = sk.was ? 'playing' : 'paused';
  } catch (e) {} // lock screen only
  setStatus('Next: ' + list[sk.pos].name + ' (' + (sk.pos + 1) + ' of ' + list.length + ' in ' + part + ')…');
  clearTimeout(sk.t);
  sk.t = setTimeout(mediaSkipRun, 500);
}
async function mediaSkipRun() {
  const sk = S.skip;
  if (!sk) return;
  if (sk.busy) {
    clearTimeout(sk.t);
    sk.t = setTimeout(mediaSkipRun, 300);
    return;
  }
  const id = sk.id;
  sk.busy = true;
  const rate = S.rate;
  try {
    if (!(S.cur && S.cur.libId === id)) {
      if (!(await openLibSong(id, true))) {
        if (sk.id !== id) {
          sk.t = setTimeout(mediaSkipRun, 0);
          return;
        } // another tap came meanwhile: that song is tried next
        S.skip = null; // refused (a review or an editor is open) or broken: the controls show that it is paused
        mediaOff();
        return;
      }
      if (rate !== 1) {
        S.rate = rate;
        $('#tempo').value = String(rate);
        await prepareTempo();
      }
    }
  } finally {
    sk.busy = false;
  }
  if (sk.id !== id) {
    sk.t = setTimeout(mediaSkipRun, 0);
    return;
  } // another tap came while this one was opening
  S.skip = null;
  const k = sk.list.findIndex((x) => x.id === id);
  if (sk.was) await play();
  else {
    mediaMeta();
    mediaOff();
  }
  setStatus(
    (sk.was ? 'Now playing: ' : 'Next song: ') + sk.list[k].name + ' (' + (k + 1) + ' of ' + sk.list.length + ').',
  );
}
export function mediaOff() {
  if (S.skip || S.keepMedia) {
    mediaMeta();
    return;
  } // switching songs: keep the controls
  // paused. Chrome on Android sends the headset button only to a page whose sound is running, and shows the lock-screen
  // symbol by the same rule: with "Headset button can resume" on, the silent track keeps running (up to 10 minutes),
  // otherwise it stops and the lock screen shows Play.
  try {
    if ('mediaSession' in navigator) {
      navigator.mediaSession.playbackState = 'paused';
      mediaMeta(null, true); // in words, because the symbol may stay on Pause
      mediaPos();
    }
    clearTimeout(S.keepOffT);
    if (S.keep) {
      if (hsResume())
        S.keepOffT = setTimeout(() => {
          try {
            if (!S.playing && !S.review && S.keep) S.keep.pause();
          } catch (e) {} // tried again with the next pause
        }, 10 * 60e3);
      else S.keep.pause();
    }
  } catch (e) {} // lock screen only
}

// ===== the screen stays on while a song plays =====
let lock = null, // what the browser gave; it takes it back by itself when the app is hidden
  wantOn = false;
export async function screenOn() {
  wantOn = true;
  if ((lock && !lock.released) || !navigator.wakeLock || document.hidden) return;
  try {
    const got = await navigator.wakeLock.request('screen');
    if (!wantOn || (lock && !lock.released))
      got.release(); // paused again before the answer came
    else lock = got;
  } catch (e) {} // the screen may switch off; asked again with the next Play
}
export function screenOff() {
  wantOn = false;
  if (lock && !lock.released) lock.release();
  lock = null;
}

// called once at the start
export function initMedia() {
  $('#hsResume').checked = hsResume();
  $('#hsResume').addEventListener('change', (e) => {
    save('pc-hsresume', e.target.checked ? '1' : '0', 'the headset setting');
    if (!S.playing && !S.review) {
      if (e.target.checked) mediaOff();
      else {
        clearTimeout(S.keepOffT);
        try {
          S.keep && S.keep.pause();
        } catch (x) {} // was not playing
      }
    }
  });
}
