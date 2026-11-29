'use strict';
/** Build a minimal but spec-correct RPF7 archive — used by the self test. */
const zlib = require('zlib');

function build(files) {
  const count = files.length + 1;
  const parts = [];
  const offs = [];
  let off = 0;
  for (const f of files) {
    offs.push(off);
    const b = Buffer.from(f.name + '\0', 'utf8');
    parts.push(b);
    off += b.length;
  }
  const heap = Buffer.concat(parts);
  const headLen = 16 + count * 16;
  const dataStart = Math.ceil((headLen + heap.length) / 512) * 512;

  const chunks = [];
  const entries = [];
  let cursor = dataStart;
  for (let i = 0; i < files.length; i++) {
    const f = files[i];
    const raw = Buffer.isBuffer(f.data) ? f.data : Buffer.from(f.data, 'utf8');
    let payload = raw;
    let size = 0;
    if (f.compress) {
      payload = zlib.deflateRawSync(raw);
      size = payload.length;
      if (size > 0xffffff) throw new Error('compressed size overflow');
    }
    const units = cursor / 512;
    if (units >= 0x800000) throw new Error('offset overflow for a binary entry');
    entries.push({ nameOff: offs[i], size, units, usize: raw.length });
    chunks.push({ at: cursor, buf: payload });
    cursor += Math.ceil(Math.max(payload.length, 1) / 512) * 512;
  }

  const out = Buffer.alloc(Math.max(cursor, 512));
  out.writeUInt32LE(0x52504637, 0);
  out.writeUInt32LE(count, 4);
  out.writeUInt32LE(heap.length, 8);
  out.writeUInt32LE(0x4e45504f, 12);

  out.writeUInt32LE(0, 16);
  out.writeUInt32LE(0x7fffff00, 20);
  out.writeUInt32LE(1, 24);
  out.writeUInt32LE(files.length, 28);

  for (let i = 0; i < files.length; i++) {
    const e = entries[i];
    const o = 16 + (i + 1) * 16;
    out.writeUInt16LE(e.nameOff, o);
    out[o + 2] = e.size & 0xff;
    out[o + 3] = (e.size >> 8) & 0xff;
    out[o + 4] = (e.size >> 16) & 0xff;
    out[o + 5] = e.units & 0xff;
    out[o + 6] = (e.units >> 8) & 0xff;
    out[o + 7] = (e.units >> 16) & 0xff;
    out.writeUInt32LE(e.usize, o + 8);
    out.writeUInt32LE(0, o + 12);
  }

  heap.copy(out, headLen);
  for (const c of chunks) c.buf.copy(out, c.at);
  return out;
}

module.exports = { build };
