// Reading and writing zip files (share files, backups, Nail the Pitch sessions). No page access.

async function inflateRaw(u8) {
  const ds = new DecompressionStream('deflate-raw');
  const out = new Response(new Blob([u8]).stream().pipeThrough(ds));
  return new Uint8Array(await out.arrayBuffer());
}
export async function readZip(ab) {
  const u8 = new Uint8Array(ab),
    dv = new DataView(ab);
  let e = -1;
  for (let i = u8.length - 22; i >= Math.max(0, u8.length - 66000); i--) {
    if (dv.getUint32(i, true) === 0x06054b50) {
      e = i;
      break;
    }
  }
  if (e < 0) throw new Error('not a zip file');
  const count = dv.getUint16(e + 10, true);
  let p = dv.getUint32(e + 16, true);
  const files = {};
  for (let k = 0; k < count; k++) {
    if (dv.getUint32(p, true) !== 0x02014b50) throw new Error('damaged zip');
    const method = dv.getUint16(p + 10, true),
      csize = dv.getUint32(p + 20, true);
    const nlen = dv.getUint16(p + 28, true),
      xlen = dv.getUint16(p + 30, true),
      clen = dv.getUint16(p + 32, true),
      off = dv.getUint32(p + 42, true);
    const name = new TextDecoder().decode(u8.subarray(p + 46, p + 46 + nlen));
    const lnl = dv.getUint16(off + 26, true),
      lxl = dv.getUint16(off + 28, true),
      ds = off + 30 + lnl + lxl;
    const data = u8.subarray(ds, ds + csize);
    files[name] = method === 0 ? data.slice() : await inflateRaw(data);
    p += 46 + nlen + xlen + clen;
  }
  return files;
}

const CRC_T = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
async function crc32Blob(b) {
  let c = 0xffffffff;
  const step = 4 << 20;
  for (let o = 0; o < b.size; o += step) {
    const u = new Uint8Array(await b.slice(o, o + step).arrayBuffer());
    for (let i = 0; i < u.length; i++) c = CRC_T[(c ^ u[i]) & 255] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}
// minimal ZIP writer (stored, no compression; audio does not compress)
export async function zipBlob(entries, onProg) {
  const enc = new TextEncoder(),
    parts = [],
    central = [];
  let off = 0;
  const d = new Date(),
    dosT = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1),
    dosD = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
  for (let i = 0; i < entries.length; i++) {
    const e = entries[i],
      name = enc.encode(e.name),
      blob = e.data instanceof Blob ? e.data : new Blob([e.data]),
      crc = await crc32Blob(blob),
      size = blob.size;
    const lh = new DataView(new ArrayBuffer(30));
    lh.setUint32(0, 0x04034b50, true);
    lh.setUint16(4, 20, true);
    lh.setUint16(6, 0x0800, true);
    lh.setUint16(8, 0, true);
    lh.setUint16(10, dosT, true);
    lh.setUint16(12, dosD, true);
    lh.setUint32(14, crc, true);
    lh.setUint32(18, size, true);
    lh.setUint32(22, size, true);
    lh.setUint16(26, name.length, true);
    lh.setUint16(28, 0, true);
    parts.push(lh.buffer, name, blob);
    const ch = new DataView(new ArrayBuffer(46));
    ch.setUint32(0, 0x02014b50, true);
    ch.setUint16(4, 20, true);
    ch.setUint16(6, 20, true);
    ch.setUint16(8, 0x0800, true);
    ch.setUint16(10, 0, true);
    ch.setUint16(12, dosT, true);
    ch.setUint16(14, dosD, true);
    ch.setUint32(16, crc, true);
    ch.setUint32(20, size, true);
    ch.setUint32(24, size, true);
    ch.setUint16(28, name.length, true);
    ch.setUint32(42, off, true);
    central.push(ch.buffer, name);
    off += 30 + name.length + size;
    if (off > 0xfffffff0) throw new Error('the library is larger than 4 GB, too big for one backup file');
    onProg && onProg((i + 1) / entries.length);
  }
  const cdSize = central.reduce((a, p) => a + (p.byteLength || p.length), 0),
    eo = new DataView(new ArrayBuffer(22));
  eo.setUint32(0, 0x06054b50, true);
  eo.setUint16(8, entries.length, true);
  eo.setUint16(10, entries.length, true);
  eo.setUint32(12, cdSize, true);
  eo.setUint32(16, off, true);
  return new Blob([...parts, ...central, eo.buffer], { type: 'application/zip' });
}
// ZIP reader that slices the file instead of loading it whole
export async function openZip(file) {
  const tailStart = Math.max(0, file.size - 66000),
    tail = new DataView(await file.slice(tailStart).arrayBuffer());
  let e = -1;
  for (let i = tail.byteLength - 22; i >= 0; i--) {
    if (tail.getUint32(i, true) === 0x06054b50) {
      e = i;
      break;
    }
  }
  if (e < 0) throw new Error('this is not a Part Coach backup file');
  const count = tail.getUint16(e + 10, true),
    cdSize = tail.getUint32(e + 12, true),
    cdOff = tail.getUint32(e + 16, true);
  const cd = new DataView(await file.slice(cdOff, cdOff + cdSize).arrayBuffer()),
    dec = new TextDecoder(),
    map = {};
  let p = 0;
  for (let k = 0; k < count; k++) {
    const method = cd.getUint16(p + 10, true),
      csize = cd.getUint32(p + 20, true),
      nl = cd.getUint16(p + 28, true),
      xl = cd.getUint16(p + 30, true),
      cl = cd.getUint16(p + 32, true),
      lo = cd.getUint32(p + 42, true);
    const name = dec.decode(new Uint8Array(cd.buffer, cd.byteOffset + p + 46, nl));
    map[name] = { method, csize, lo, nl, xl };
    p += 46 + nl + xl + cl;
  }
  return {
    names: Object.keys(map),
    size(name) {
      const en = map[name];
      return en ? en.csize : 0;
    },
    async get(name) {
      const en = map[name];
      if (!en) return null;
      if (file.prefetch) await file.prefetch(en.lo, en.lo + 30 + en.nl + en.xl + en.csize + 512);
      const lh = new DataView(await file.slice(en.lo, en.lo + 30).arrayBuffer());
      const ds = en.lo + 30 + lh.getUint16(26, true) + lh.getUint16(28, true);
      const b = file.slice(ds, ds + en.csize);
      return en.method === 0 ? b : new Blob([await inflateRaw(new Uint8Array(await b.arrayBuffer()))]);
    },
  };
}
