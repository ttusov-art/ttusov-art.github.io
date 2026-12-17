// A recording as a WAV file (one channel, 16 bit). No page access.

export function wavBytes(samples, sampleRate, gain = 1) {
  const size = samples.length * 2,
    v = new DataView(new ArrayBuffer(44 + size));
  const text = (at, s) => [...s].forEach((c, i) => v.setUint8(at + i, c.charCodeAt(0)));
  text(0, 'RIFF');
  v.setUint32(4, 36 + size, true);
  text(8, 'WAVEfmt ');
  v.setUint32(16, 16, true); // length of the format part
  v.setUint16(20, 1, true); // plain samples, not compressed
  v.setUint16(22, 1, true); // one channel
  v.setUint32(24, sampleRate, true);
  v.setUint32(28, sampleRate * 2, true); // bytes per second
  v.setUint16(32, 2, true); // bytes per sample
  v.setUint16(34, 16, true); // bits per sample
  text(36, 'data');
  v.setUint32(40, size, true);
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i] * gain));
    v.setInt16(44 + i * 2, s < 0 ? s * 32768 : s * 32767, true);
  }
  return v.buffer;
}
