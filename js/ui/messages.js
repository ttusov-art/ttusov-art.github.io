// Telling the singer something: the status line, the dialog (title, content, buttons) and the waiting circle.
import { $ } from '../state.js';
import { onSaveFailed } from '../prefs.js';

// the status line shows one line; a tap shows the whole message (3.2.2). A warning is always shown whole (CSS).
export const setStatus = (t, warn) => {
  const el = $('#status');
  el.textContent = t;
  el.classList.toggle('warn', !!warn);
  foldStatus(false); // a new message starts as one line again
};
function foldStatus(open) {
  const el = $('#status');
  el.classList.toggle('open', open);
  el.setAttribute('aria-expanded', String(open));
  el.title = open ? 'Show one line' : 'Show the whole message';
}
export function dlg({ title, html, buttons, onOpen }) {
  return new Promise((res) => {
    const v = $('#dlgView'),
      body = $('#dlgBody'),
      row = $('#dlgBtns');
    $('#dlgTitle').textContent = title;
    body.innerHTML = html || '';
    row.innerHTML = '';
    const done = (val) => {
      if (v.hidden) return;
      v.hidden = true;
      res({ value: val, body });
    };
    v._done = done;
    (buttons || []).forEach((b) => {
      const e = document.createElement('button');
      e.type = 'button';
      e.textContent = b.label;
      if (b.primary) e.className = 'primary';
      e.addEventListener('click', () => done(b.value));
      row.appendChild(e);
    });
    v.hidden = false;
    if (onOpen) onOpen(body, done);
    else {
      const f = row.querySelector('button.primary') || row.querySelector('button');
      if (f) f.focus({ preventScroll: true });
    }
  });
}
// a loading circle over the app while something waits for the internet; ends with a short ✓ when it worked
export function busyShow(text) {
  $('#busyIcon').className = 'busy-spin';
  $('#busyIcon').textContent = '';
  $('#busyText').textContent = text;
  $('#busyView').hidden = false;
}
export async function busyHide(okText) {
  if (okText) {
    $('#busyIcon').className = 'busy-ok';
    $('#busyIcon').textContent = '✓';
    $('#busyText').textContent = okText;
    await new Promise((r) => setTimeout(r, 1100));
  }
  $('#busyView').hidden = true;
}
// called once at the start: a tap beside the dialog or Esc closes it
export function initMessages() {
  const st = $('#status');
  st.addEventListener('click', () => foldStatus(!st.classList.contains('open')));
  st.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    e.preventDefault();
    e.stopPropagation(); // Space must not also start the song
    foldStatus(!st.classList.contains('open'));
  });
  onSaveFailed((what) => setStatus('Couldn’t save ' + what + ' on this device. Free some storage, then try again.', true));
  $('#dlgView').addEventListener('click', (e) => {
    if (e.target.id === 'dlgView' && $('#dlgView')._done) $('#dlgView')._done(null);
  });
  document.addEventListener(
    'keydown',
    (e) => {
      if (e.key === 'Escape' && !$('#dlgView').hidden) {
        e.stopPropagation();
        $('#dlgView')._done(null);
      }
    },
    true,
  );
}
