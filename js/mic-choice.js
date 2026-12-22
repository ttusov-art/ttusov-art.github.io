// Which microphone to sing into: not a Bluetooth headset's (that switches the headset into phone-call mode).
// Shared by Part Coach (js/mic.js) and Keys (keys/js/mic.js).

// the phone's or laptop's own microphone, when the open one is (or may be) a Bluetooth headset's; else null
export async function phoneMicFor(stream) {
  try {
    const tr = stream.getAudioTracks()[0],
      st = tr.getSettings(),
      devs = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'audioinput' && d.deviceId);
    const cur = devs.find((d) => d.deviceId === st.deviceId),
      curLabel = (cur && cur.label) || tr.label || '';
    const generic =
      !cur || st.deviceId === 'default' || st.deviceId === 'communications' || /^default$/i.test(curLabel);
    if (!(isBtMic(curLabel) || (generic && devs.some((d) => isBtMic(d.label))))) return null;
    const cand = devs.filter(
      (d) => d.label && !isBtMic(d.label) && d.deviceId !== 'default' && d.deviceId !== 'communications',
    );
    return (
      cand.find((d) => /speakerphone|built-?in|internal|iphone|ipad|phone|mikrofon|microphone array/i.test(d.label)) ||
      cand[0] ||
      null
    );
  } catch (e) {
    return null;
  }
}
export function isBtMic(label) {
  if (/earpiece|speakerphone|built-?in/i.test(label || '')) return false;
  return /bluetooth|headset|hands-?free|airpods|buds|\bbt\b|jabra|bose|sony wh|sony wf|soundcore|beats/i.test(
    label || '',
  );
}
