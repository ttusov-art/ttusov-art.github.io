// Settings → Appearance: dark, light, or the same as the device. js/theme.js puts it on the page.
import { $ } from '../state.js';
import { forget, save } from '../prefs.js';

export function initAppearance() {
  const list = $('#themeSel'),
    theme = window.pcTheme;
  if (!theme) return; // just after an update an old page can still be there, without js/theme.js
  list.value = theme.get();
  list.addEventListener('change', () => {
    theme.set(list.value);
    if (list.value === 'auto') forget('pc-theme');
    else save('pc-theme', list.value, 'dark or light');
  });
}
