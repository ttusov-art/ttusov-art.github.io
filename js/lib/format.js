// Times and sizes as text. No page access.

export const fmtT = (t) => {
  t = Math.max(0, t);
  const m = Math.floor(t / 60),
    s = Math.floor(t - m * 60);
  return m + ':' + (s < 10 ? '0' : '') + s;
};
export const fmtT1 = (t) => {
  const m = Math.floor(t / 60),
    s = t - m * 60;
  return m + ':' + (s < 10 ? '0' : '') + s.toFixed(1);
};
export const fmtMB = (b) =>
  b >= 1e9 ? (b / 1e9).toFixed(1) + ' GB' : Math.max(0.1, b / 1e6).toFixed(b < 1e7 ? 1 : 0) + ' MB';
export const fmtLeft = (s) => (s < 60 ? Math.max(1, Math.round(s)) + ' s' : Math.round(s / 60) + ' min');
export const fmtDur = (s) =>
  s < 60
    ? Math.max(1, Math.round(s)) + ' s'
    : s < 3600
      ? Math.round(s / 60) + ' min'
      : Math.floor(s / 3600) + ' h ' + Math.round((s % 3600) / 60) + ' min';
// text that goes into the page as HTML: everything people typed passes through here
export const esc = (s) =>
  String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
export const pct = (v) => Math.round(v * 100) + '%';
