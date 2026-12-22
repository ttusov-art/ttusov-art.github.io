// Dark or light (3.12.0): Settings → Appearance, or the same as the device.
// A plain script in the page's head, before the styles: the first picture has the right colours already, without a flash.
// It writes the answer on the page as <html data-theme="dark">; the styles only look at that, never at the device themselves.
(function () {
  'use strict';
  const KEY = 'pc-theme', // 'light' or 'dark'; nothing stored = the same as the device
    device = matchMedia('(prefers-color-scheme: dark)'),
    BAR = { light: '#f5f7f8', dark: '#0e1419' }; // the phone's status bar: --bg of each

  function chosen() {
    try {
      const v = localStorage.getItem(KEY);
      return v === 'light' || v === 'dark' ? v : 'auto';
    } catch (e) {
      return 'auto'; // storage switched off: follow the device
    }
  }
  function paint(choice) {
    const theme = choice === 'auto' ? (device.matches ? 'dark' : 'light') : choice;
    if (document.documentElement.dataset.theme === theme) return;
    document.documentElement.dataset.theme = theme;
    for (const m of document.querySelectorAll('meta[name="theme-color"]')) m.content = BAR[theme];
    window.dispatchEvent(new Event('themechange')); // the graph is a drawing: it paints itself again
  }
  let choice = chosen();
  paint(choice);
  device.addEventListener('change', () => paint(choice));
  // for js/ui/appearance.js, which has the setting and saves it
  window.pcTheme = {
    get: () => choice,
    set: (v) => {
      choice = v;
      paint(v);
    },
  };
})();
