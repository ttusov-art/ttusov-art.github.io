// Version numbers (MAJOR.MINOR.PATCH). No page access.

// is version a newer than b? Compared number by number, so 3.10.0 is newer than 3.9.0
export function newerVersion(a, b) {
  const x = String(a).split('.').map(Number),
    y = String(b).split('.').map(Number);
  if ([...x, ...y].some(Number.isNaN)) return false; // not a version like 3.0.0
  for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0);
  return false;
}
