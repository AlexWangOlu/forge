'use strict';
/**
 * RPF7 (GTA V RAGE Package Format) reader.
 * Handles OPEN / NONE archives, binary + resource entries, raw deflate,
 * and nested .rpf containers. No external deps.
 */
const zlib = require('zlib');

const MAGIC = 0x52504637; // '7FPR' in file bytes
const DIR_IDENT = 0x7fffff00;

const ENC = new Map([
  [0x4e45504f, 'OPEN'],
  [0x00000000, 'NONE'],
  [0x0ffffff9, 'AES'],
  [0x0fefffff, 'NG'],
]);

function isRpf(buf) {
  return buf && buf.length >= 16 && buf.readUInt32LE(0) === MAGIC;
}

/** Resolve a name from the heap; walks back to the previous NUL so a
 *  one-byte heap-base skew still yields the real name. */
function cstr(heap, pos) {
  if (pos < 0 || pos >= heap.length) return null;
  let s = pos;
  while (s > 0 && heap[s - 1] !== 0) s--;
  let e = s;
  while (e < heap.length && heap[e] !== 0) e++;
  const out = heap.toString('utf8', s, e);
  return out.length ? out : null;
}

function parse(buf) {
  if (!isRpf(buf)) throw new Error('Not an RPF7 archive');
  const count = buf.readUInt32LE(4);
  const namesField = buf.readUInt32LE(8);
  const encRaw = buf.readUInt32LE(12);
  const enc = ENC.get(encRaw) || ('0x' + encRaw.toString(16));

  if (enc === 'AES' || enc === 'NG') {
    throw new Error(`Encrypted RPF (${enc}) — a key is required`);
  }
  if (count < 1 || count > 500000) throw new Error('RPF entry count out of range: ' + count);

  const tocEnd = 16 + count * 16;
  if (tocEnd > buf.length) throw new Error('RPF table of contents exceeds file size');

  const namesLen = namesField & 0x0fffffff;
  const shift = (namesField >>> 28) & 0x7;
  const heap = buf.subarray(tocEnd, Math.min(tocEnd + namesLen, buf.length));

  const entries = new Array(count);
  for (let i = 0; i < count; i++) {
    const o = 16 + i * 16;
    const nameOff = buf.readUInt16LE(o) << shift;
    const name = cstr(heap, nameOff) || '';
    const x = buf.readUInt32LE(o + 4);
    const e = { name, kind: 'file' };
    if (x === DIR_IDENT) {
      e.kind = 'dir';
      e.index = buf.readUInt32LE(o + 8);
      e.count = buf.readUInt32LE(o + 12);
    } else if ((x & 0x80000000) === 0) {
      e.size = buf[o + 2] | (buf[o + 3] << 8) | (buf[o + 4] << 16);
      e.off = (buf[o + 5] | (buf[o + 6] << 8) | (buf[o + 7] << 16)) * 512;
      e.usize = buf.readUInt32LE(o + 8);
      e.enc = buf.readUInt32LE(o + 12);
    } else {
      e.kind = 'res';
      e.size = buf[o + 2] | (buf[o + 3] << 8) | (buf[o + 4] << 16);
      // bit 23 of the 24-bit offset field doubles as the entry-type tag
      e.off = ((buf[o + 5] | (buf[o + 6] << 8) | (buf[o + 7] << 16)) & 0x7fffff) * 512;
      e.sysf = buf.readUInt32LE(o + 8);
      e.gfx = buf.readUInt32LE(o + 12);
    }
    entries[i] = e;
  }

  const paths = new Map();
  const stack = [[0, '']];
  const seen = new Set();
  while (stack.length) {
    const [i, prefix] = stack.pop();
    if (seen.has(i)) continue;
    seen.add(i);
    const e = entries[i];
    const from = e.index || 0;
    const to = Math.min(from + (e.count || 0), entries.length);
    for (let j = from; j < to; j++) {
      const c = entries[j];
      if (!c.name) continue;
      const p = prefix ? `${prefix}/${c.name}` : c.name;
      if (paths.has(j)) continue;
      paths.set(j, p);
      if (c.kind === 'dir') stack.push([j, p]);
    }
  }

  return { count, enc, entries, paths, headerCount: count };
}

function readEntry(buf, e) {
  if (e.kind === 'file') {
    if (e.enc !== 0) throw new Error(`${e.name}: per-entry encryption (${e.enc}) unsupported`);
    if (e.size === 0) {
      const end = Math.min(e.off + e.usize, buf.length);
      return buf.subarray(e.off, end);
    }
    const end = Math.min(e.off + e.size, buf.length);
    const raw = buf.subarray(e.off, end);
    const out = zlib.inflateRawSync(raw);
    if (e.usize && out.length !== e.usize) {
      throw new Error(`${e.name}: inflated size mismatch (${out.length} != ${e.usize})`);
    }
    return out;
  }
  let size = e.size;
  if (size === 0xffffff) {
    const b = buf.subarray(e.off, e.off + 16);
    if (b.length < 16) throw new Error(`${e.name}: data offset out of range`);
    size = b[7] | (b[14] << 8) | (b[5] << 16) | (b[2] << 24);
  }
  const end = Math.min(e.off + size, buf.length);
  return buf.subarray(e.off, end);
}

/**
 * Walk an RPF recursively.
 * onFile(virtualPath, buffer, entry) — virtualPath keeps nested container
 * names, e.g. "x64/vehicles.rpf/25silvercust.yft".
 */
function walk(buf, onFile, onWarn = () => {}, prefix = '') {
  const rpf = parse(buf);
  let emptyRoot = !rpf.entries[0] || !rpf.entries[0].count;
  let emitted = 0;

  for (let i = 1; i < rpf.count; i++) {
    const e = rpf.entries[i];
    if (e.kind === 'dir') continue;
    const rel = rpf.paths.get(i);
    if (!rel) continue;
    const vpath = prefix ? `${prefix}/${rel}` : rel;
    let data;
    try {
      data = readEntry(buf, e);
    } catch (err) {
      onWarn(`${rel}：${err.message}`);
      continue;
    }
    emitted++;
    if (isRpf(data)) {
      try {
        walk(data, onFile, onWarn, vpath);
      } catch (err) {
        onWarn(`${rel}（嵌套 RPF）：${err.message}`);
      }
    } else {
      onFile(vpath, data, e);
    }
  }
  if (!emitted && emptyRoot) onWarn(`${prefix || 'RPF'}：目录为空（可能是占位包）`);
  return { count: rpf.count, enc: rpf.enc, emitted };
}

module.exports = { isRpf, parse, readEntry, walk, MAGIC };
