// Made-up songs for the shared phone checks (tests/phone.config.json): two parts, lyrics, bookmarks.
async () => {
  const n = 6000, tune = [48, 52, 55, 48, 50, 52, 53, 55, 57, 59, 60, 48];
  for (const [name, part] of [['A Morning Song with a rather long title', 'Tenor'], ['Evening', 'Tenor'], ['Evening', 'Alto 1']]) {
    const c = new Float32Array(n).fill(NaN);
    for (let i = 100; i < 5900; i++) c[i] = tune[Math.floor(i / 50) % 12];
    await libPut({ name, part, created: 1000 + name.length, dur: 60, sr: 24000, hop: 0.01, t0: 0,
      pcm: new Int16Array(1440000).map((_, i) => 3000 * Math.sin(i / 20)).buffer, contour: c.buffer,
      lyrics: [{ t: 1, text: 'la la la, a line of words that is long enough to wrap' }, { t: 14, text: 'lu lu' }], backs: [] });
  }
  const song = (await libMeta()).find((x) => x.name.startsWith('A Morning'));
  localStorage.setItem('pc-bookmarks', JSON.stringify([['Verse 1', 1, 12], ['A bookmark with a rather long name', 14, 30]]
    .map(([label, a, b], i) => ({ id: 'b' + i, libId: song.id, name: label, part: song.part, a, b }))));
  localStorage.setItem('pc-owner-parts', '["Tenor","Alto 1"]');
}
