// The ✕: the way out when Keys fills the whole screen and the browser's or phone's own buttons are hidden.
// Opened from the home screen it closes Keys; in a browser tab it ends full screen.
import * as loop from '../loop.js';

const wide = matchMedia('(display-mode: fullscreen)');
// started from the home screen: the whole screen from the first moment, without the Full screen button
const isApp = wide.matches && !document.fullscreenElement;

let say = () => {};
let asked = -Infinity;   // when the "tap again" question was shown

export function initExit(status) {
  say = status;
  document.querySelectorAll('.exit').forEach(b => {
    b.addEventListener('click', leave);
    b.title = isApp ? 'Close Keys' : 'Exit full screen (Esc)';
    b.setAttribute('aria-label', isApp ? 'Close Keys' : 'Exit full screen');
  });
  document.addEventListener('fullscreenchange', paint);
  paint();
}

function paint() {
  document.body.classList.toggle('can-exit', isApp || !!document.fullscreenElement);
}

async function leave() {
  if (!isApp) {
    if (document.fullscreenElement) await document.exitFullscreen();
    return;
  }
  // a loop is not saved anywhere, so closing asks once
  if (loop.LP.ev.length && performance.now() - asked > 4000) {
    asked = performance.now();
    say('Your loop is not saved. Tap ✕ again to close Keys.', 4000);
    return;
  }
  window.close();
  // still here: this phone or browser does not let an app close itself
  setTimeout(() => say('This device doesn’t let Keys close itself. Swipe up from the bottom edge to leave.', 6000), 600);
}
