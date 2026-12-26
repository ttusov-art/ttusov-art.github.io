// A short buzz of the phone for a real event (a hold that worked, a beat that was tapped). Nothing on devices without it.
export function buzz(ms) {
  try {
    navigator.vibrate && navigator.vibrate(ms);
  } catch (e) {} // only an extra: some browsers refuse it before the first touch
}
