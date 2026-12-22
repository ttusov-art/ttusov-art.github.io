// A practice session: many repeats, one entry in Your recordings (3.2.47). Pure sums, no page.
// part (a bookmark, or the loop): { id, name, song, part, a, b, reps, last: the recording that is kept }
// repeat: { g: graded moments [{ t, m: your note, d: cents off, note, good }], tim: note starts [{ t, off }], full: sung to its end, rate, delay }

const SUNG = 10; // fewer graded moments: you did not really sing in that repeat

// a repeat that was cut short does not replace a whole one
export const replacesLast = (part, rep) => !part.last || rep.full || !part.reps.some((r) => r.full);

const heard = (rep) => rep.g.filter((x) => !isNaN(x.d));
// how much was on pitch in each repeat, 0..1: whole repeats you sang in; when there is none, whatever you sang
export function shares(part) {
  const sung = part.reps.filter((r) => heard(r).length >= SUNG),
    whole = sung.filter((r) => r.full);
  return (whole.length ? whole : sung).map((r) => {
    const g = heard(r);
    return g.filter((x) => x.good).length / g.length;
  });
}
// how many times you went through it (stopping half way in the only one counts as one)
export const repeats = (part) => part.reps.filter((r) => r.full).length || Math.min(1, part.reps.length);
// everything you sang in the session together
export function together(parts) {
  const reps = parts.flatMap((p) => p.reps);
  return { g: reps.flatMap(heard), tim: reps.flatMap((r) => r.tim) };
}
