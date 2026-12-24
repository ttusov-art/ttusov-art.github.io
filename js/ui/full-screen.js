// Full screen, for a phone held sideways (3.16.0, Tõnis's wish): the button under mute hides the browser's address bar and the
// phone's own bars, so the notes get their room. fall-view.js calls paintFull() whenever the layout turns.
import { $ } from '../state.js';
import { setStatus } from './messages.js';

const isFull = () => !!document.fullscreenElement;

// The button is there only sideways, and only where the browser can do it (an iPhone cannot). Turned upright there is no button
// to leave with, so full screen ends by itself; a browser only starts it again after a new tap.
export function paintFull(sideways) {
  $('#fullBtn').hidden = !sideways || !document.fullscreenEnabled;
  if (!sideways && isFull()) document.exitFullscreen().catch(() => {}); // fails only when it has just ended by itself
}

async function toggleFull() {
  try {
    if (isFull()) await document.exitFullscreen();
    else await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
  } catch (e) {
    setStatus('Full screen did not start. Tap the button once more, or add Part Coach to your home screen.', true);
  }
}

// from the browser's own event: the phone's Back button ends full screen too
function paintIcon() {
  const b = $('#fullBtn');
  b.classList.toggle('is-full', isFull());
  b.title = isFull() ? 'Leave full screen' : 'Full screen';
  b.setAttribute('aria-label', b.title);
}

export function initFullScreen() {
  $('#fullBtn').addEventListener('click', toggleFull);
  document.addEventListener('fullscreenchange', paintIcon);
}
