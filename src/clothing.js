'use strict';
/**
 * Clothing / EUP support.
 *
 * A single-player EUP (or any outfit) pack is a pile of .ydd / .ytd files with
 * SP-only metadata, usually under an `eup` folder or inside a dlc.rpf. A FiveM
 * clothing resource needs none of that metadata — it needs the drawables and
 * textures streamed for the freemode peds, plus an fxmanifest. That is the whole
 * conversion, and it's why this path never has to invent a .ymt.
 *
 * Rules that actually bite:
 *   - .ymt / shop meta from single player must NOT be shipped: they describe the
 *     SP ped's collection, and on a server they either do nothing or fight with
 *     the pack that already owns that collection (`mp_m_freemode_01_*.ymt`).
 *   - a single texture over 16 MiB is skipped by the client, silently. The file
 *     itself may be bigger; the *texture* may not.
 *   - files have to keep their names: the names bind them to slots and to the
 *     .ymt collection, so a rename is a broken garment.
 */

const path = require('path');

const CLOTH_EXT = new Set(['.ydd', '.ytd', '.ydr', '.ymt', '.ymap']);
const STREAM_EXT = new Set(['.ydd', '.ytd', '.ydr']);
const DROP_EXT = new Set(['.yft']);
const META_EXT = new Set(['.meta', '.xml', '.ini', '.txt', '.json', '.lua', '.md', '.dat']);

/** Component codes used by freemode clothing file names. */
const COMPONENT = {
  berd: { n: 1, name: 'mask' },
  hair: { n: 2, name: 'hair' },
  uppr: { n: 3, name: 'arms' },
  lowr: { n: 4, name: 'legs' },
  hand: { n: 5, name: 'bags' },
  feet: { n: 6, name: 'shoes' },
  teef: { n: 7, name: 'accessories' },
  accs: { n: 8, name: 'undershirt' },
  task: { n: 9, name: 'armour' },
  decl: { n: 10, name: 'decals' },
  jbib: { n: 11, name: 'tops' },
};

const PROP_PREFIX = ['p_head', 'p_eyes', 'p_ears', 'p_mouth', 'p_lwrist', 'p_rwrist', 'p_hand'];

const TEXTURE_LIMIT = 16 * 1024 * 1024;

/** "mp_m_freemode_01_mp_m_eup_^jbib_000_u.ydd" → parts. */
function analyseName(base) {
  const lower = base.toLowerCase();
  const ext = path.extname(lower);
  const stem = base.slice(0, base.length - ext.length);
  const out = { ext, stem, clean: stem, owner: null, collection: null, code: null, prop: null };

  let s = stem;
  // SP EUP tags the resource suffix with a caret: _mp_m_xxx_^jbib_000_a
  s = s.replace(/_?\^+/, '_');
  out.clean = s;

  const own = /^((?:mp_[mf]|player_[a-z]+|csb_[a-z0-9_]+|ig_[a-z0-9_]+)_[a-z0-9_]*?)_([a-z]{3,5})_(\d{3})(?:_([a-z]))?(?:_([a-z0-9]+))?$/i.exec(s);
  if (own) {
    out.owner = own[1].toLowerCase();
    out.code = own[2].toLowerCase();
    out.drawable = Number(own[3]);
    out.variant = own[4] ? own[4].toLowerCase() : null;
  } else {
    // prop/diff/decl have three letters, the component codes have four
    const loose = /_([a-z]{3,5})_(\d{3})(?:_([a-z]))?(?:_([a-z0-9]+))?$/i.exec(s);
    if (loose) {
      out.code = loose[1].toLowerCase();
      out.drawable = Number(loose[2]);
      out.variant = loose[3] ? loose[3].toLowerCase() : null;
    }
    // collision / hats: prop_mp_hat_m_002 etc.
    const prop = /prop_([a-z]+)_([mf])_\d+/i.exec(s);
    if (prop) out.prop = `p_${prop[1].toLowerCase()}`;
  }
  if (out.code && !out.prop && !COMPONENT[out.code]) {
    // p_head / p_eyes / diff are props and texture-only codes, not components
    if (out.code.startsWith('p') || out.code === 'diff' || out.code === 'var') out.prop = out.code;
  }

  if (out.code && PROP_PREFIX.includes(`p_${out.code}`)) out.prop = out.code;
  else if (out.code && out.code.startsWith('p')) out.prop = out.code;

  const coll = /(mp_[mf]_[a-z0-9_]+?)(?:_(?:berd|hair|uppr|lowr|hand|feet|teef|accs|task|decl|jbib|p_[a-z]+)_\d{3})/i.exec(s);
  if (coll) out.collection = coll[1].toLowerCase();

  return out;
}

function genderOf(rel) {
  const s = String(rel).toLowerCase();
  if (/mp_m_freemode|mp_m_|(^|[\\/])male([\\/]|$)|(^|[\\/])m([\\/]|$)/.test(s)) return 'male';
  if (/mp_f_freemode|mp_f_|(^|[\\/])female([\\/]|$)|(^|[\\/])f([\\/]|$)/.test(s)) return 'female';
  return null;
}

function looksLikeClothing(vpath) {
  const ext = path.posix.extname(vpath).toLowerCase();
  return CLOTH_EXT.has(ext);
}

/** Single-player EUP ships shop_ped_apparel / pedalternatevariations copies,
 *  which a server must not stream. A drawable index (`pedName.diff_...`) is
 *  the shop side of the same feature and goes with them. */
function isSpClothingMeta(rel) {  const s = String(rel).toLowerCase().replace(/\\/g, '/');
  if (!/\.(meta|xml|ini)$/.test(s)) return false;
  return /(shop_ped_apparel|pedalternatevariations|ped_alternate|contentunlocks|dlctext|presetoutfits|outfit)/.test(s);
}

/**
 * Classify every virtual file of a pack.
 * @param {{vpath:string,data:Buffer}[]} files
 */
function scan(files) {
  const drawables = [];
  const textures = [];
  const dropped = [];
  const unknownExt = new Map();
  const spMeta = [];
  const oversized = [];
  const owners = new Map();
  const collections = new Map();
  const components = new Map();

  for (const f of files) {
    const rel = f.vpath.replace(/\\/g, '/');
    const base = path.posix.basename(rel);
    const ext = path.posix.extname(base).toLowerCase();
    if (!CLOTH_EXT.has(ext)) {
      if (META_EXT.has(ext)) spMeta.push(rel);
      else unknownExt.set(ext || '(none)', (unknownExt.get(ext || '(none)') || 0) + 1);
      continue;
    }
    const info = analyseName(base);
    const item = {
      rel,
      name: base,
      dir: path.posix.dirname(rel),
      data: f.data,
      size: f.data.length,
      ...info,
    };
    if (STREAM_EXT.has(ext)) {
      if (item.size > TEXTURE_LIMIT && ext === '.ytd') oversized.push(item);
      if (ext === '.ydd' || ext === '.ydr') drawables.push(item);
      else textures.push(item);
      if (item.owner) {
        const g = genderOf(rel) || (item.owner.startsWith('mp_f_') ? 'female' : 'male');
        const key = `${g}:${item.owner}`;
        const prev = collections.get(key) || { gender: g, name: item.owner, count: 0 };
        prev.count++;
        collections.set(key, prev);
      }
      if (item.code && COMPONENT[item.code]) {
        const c = COMPONENT[item.code];
        const g = genderOf(rel) || 'male';
        const key = `${g}:${c.n}`;
        const prev = components.get(key) || { gender: g, n: c.n, name: c.name, count: 0, drawables: new Set() };
        prev.count++;
        if (ext === '.ydd' && item.drawable != null) prev.drawables.add(item.drawable);
        components.set(key, prev);
      }
    } else if (DROP_EXT.has(ext)) {
      dropped.push(item);
    } else {
      // .ymt / .ymap: normalised names only; the SP copies are not shipped
      dropped.push(item);
    }
  }

  return {
    drawables,
    textures,
    dropped,
    spMeta,
    oversized,
    owners: [...owners.entries()].sort((a, b) => b[1] - a[1]),
    collections: [...collections.values()].sort((a, b) => b.count - a.count),
    components: [...components.values()]
      .map((c) => ({ gender: c.gender, n: c.n, name: c.name, count: c.count, drawables: [...c.drawables].sort((x, y) => x - y) }))
      .sort((a, b) => (a.gender === b.gender ? a.n - b.n : a.gender.localeCompare(b.gender))),
    unknownExt: [...unknownExt.entries()].sort((a, b) => b[1] - a[1]),
    images: [],
  };
}

function sanitize(name) {
  let s = String(name || '')
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .replace(/_{2,}/g, '_');
  // Resource folder names get `ensure`d, so only safe characters and no
  // trailing/leading separators.
  s = s.replace(/^[-_]+|[-_]+$/g, '');
  if (!s) return 'forge_clothing';
  return s;
}

function humanSize(n) {
  if (n > 1024 * 1024) return (n / 1024 / 1024).toFixed(1) + ' MB';
  if (n > 1024) return (n / 1024).toFixed(0) + ' KB';
  return n + ' B';
}

function buildManifest(resourceName) {
  return [
    "fx_version 'cerulean'",
    "game 'gta5'",
    '',
    `description '${resourceName} — clothing converted with Forge'`,
    "version '1.0.0'",
    '',
    "-- Drawables and textures are streamed from stream/; add-on collections keep",
    '-- the .ymt that ships with them, so no data_file is needed here.',
    '',
  ].join('\n');
}

/** True for names the clothing pipeline wants to read off disk. */
function isClothingFileName(name) {
  return CLOTH_EXT.has(path.extname(String(name)).toLowerCase());
}

module.exports = {
  scan,
  analyseName,
  genderOf,
  buildManifest,
  isSpClothingMeta,
  isClothingFileName,
  sanitize,
  humanSize,
  looksLikeClothing,
  COMPONENT,
  TEXTURE_LIMIT,
};
