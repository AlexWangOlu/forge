'use strict';
const fs = require('fs');
const path = require('path');
const os = require('os');
const rpf = require('./rpf');
const meta = require('./meta');
const archive = require('./archive');
const els = require('./els');
const clothing = require('./clothing');
const msg = require('./messages');

const MODEL_EXT = new Set(['.yft', '.ytd', '.yld', '.ydr', '.ybn', '.ycd']);
const META_TYPES = {
  'vehicles.meta': 'VEHICLE_METADATA_FILE',
  'carvariations.meta': 'VEHICLE_VARIATION_FILE',
  'carcols.meta': 'CARCOLS_FILE',
  'handling.meta': 'HANDLING_FILE',
  'vehiclelayouts.meta': 'VEHICLE_LAYOUTS_FILE',
};
const ARCHIVE_EXT = new Set(['.7z', '.zip', '.rar']);

/** Thrown when the user hits Cancel. The caller turns this into
 *  { cancelled: true } rather than an error, and the partial output is
 *  removed so nothing half-written ends up in the server's resources/. */
class Cancelled extends Error {
  constructor() {
    super('cancelled');
    this.name = 'Cancelled';
    this.cancelled = true;
  }
}

/** Check between files: a long pack is thousands of small writes, and this
 *  is cheap enough to call per file. */
function checkpoint(token) {
  if (token && token.cancelled) throw new Cancelled();
}

/** Awaited between stages so the IPC cancel message gets a chance to land
 *  before the next chunk of synchronous work starts. */
function yieldToLoop(token) {
  if (!token) return Promise.resolve();
  return new Promise((resolve) => setImmediate(resolve)).then(() => checkpoint(token));
}

/** Vehicle / clothing dispatch. Both modes read the same input; only the
 *  output layout differs, so a pack that turns out to be clothing is still
 *  handled when the user picked the vehicle tab (and vice versa). */
function isClothingPath(p) {
  return clothing.looksLikeClothing(p) || clothing.isSpClothingMeta(p);
}

function pickMode(files, forced) {
  if (forced === 'vehicle' || forced === 'clothing') return forced;
  let veh = 0;
  let cloth = 0;
  for (const f of files) {
    const v = f.vpath;
    if (/\.(yft|yld|ybn|ycd)$/i.test(v)) veh += 3;
    if (/\.(ydd|ydr)$/i.test(v)) cloth += 3;
    if (/\.(ytd)$/i.test(v)) { veh += 1; cloth += 1; }
    if (/(^|\/)vehicles\.meta$/i.test(v)) veh += 10;
    if (/(^|\/)carcols\.meta$/i.test(v) || /(^|\/)handling\.meta$/i.test(v)) veh += 4;
  }
  return cloth > veh ? 'clothing' : 'vehicle';
}

function walkDir(dir, out = [], depth = 0) {
  if (depth > 8) return out;
  let names = [];
  try { names = fs.readdirSync(dir, { withFileTypes: true }); } catch (_) { return out; }
  for (const d of names) {
    const p = path.join(dir, d.name);
    if (d.isDirectory()) walkDir(p, out, depth + 1);
    else if (/\.rpf$/i.test(d.name)) out.push(p);
  }
  return out;
}

const LOOSE_MAX_FILE = 256 * 1024 * 1024;
const LOOSE_MAX_TOTAL = 4 * 1024 * 1024 * 1024;

/** Read loose clothing files from a folder (or a single garment file). */
function collectLooseFiles(root, single) {
  const out = [];
  let total = 0;
  const push = (abs) => {
    const rel = single ? path.basename(abs) : path.relative(root, abs).split(path.sep).join('/');
    // Both the streamed files and the .meta/.ini we only want to report on.
    if (!isClothingFile(rel) && !isClothingMetaFile(rel)) return;
    let st;
    try { st = fs.statSync(abs); } catch (_) { return; }
    if (!st.isFile() || st.size > LOOSE_MAX_FILE) return;
    if (total + st.size > LOOSE_MAX_TOTAL) return;
    total += st.size;
    out.push({ vpath: rel, data: fs.readFileSync(abs) });
  };
  if (single) {
    push(single);
    return out;
  }
  const walk = (dir, depth) => {
    if (depth > 8) return;
    let names = [];
    try { names = fs.readdirSync(dir, { withFileTypes: true }); } catch (_) { return; }
    for (const d of names) {
      const p = path.join(dir, d.name);
      if (d.isDirectory()) { walk(p, depth + 1); continue; }
      if (!d.isFile()) continue;
      if (isClothingFile(d.name) || isClothingMetaFile(d.name)) push(p);
    }
  };
  walk(root, 0);
  return out;
}

function isClothingFile(name) {
  return clothing.isClothingFileName(name);
}

function isClothingMetaFile(name) {
  // .meta / .ini are listed so the scan can report what got dropped; the
  // readers themselves never ship one.
  return /\.(meta|ini)$/i.test(name);
}

/**
 * Write a clothing / EUP resource. Same shape as the vehicle writer — the
 * caller already has the files, this only decides what is streamed, what is
 * dropped, and what the admin is told afterwards.
 */
async function writeClothing({ files, job, opts, input, lang, t, log, stage, notes, warnings, emit, t0, token }) {
  stage(t('stage.clothing'), 30);
  const scan = clothing.scan(files);
  const all = [...scan.drawables, ...scan.textures];
  const spMeta = [...new Set([
    ...(scan.spMeta || []).filter((rel) => clothing.isSpClothingMeta(rel)),
    ...files
      .filter((f) => !isClothingFile(f.vpath) && isClothingMetaFile(f.vpath) && clothing.isSpClothingMeta(f.vpath))
      .map((f) => f.vpath),
    ...scan.dropped.filter((d) => d.ext === '.ymt' || d.ext === '.ymap').map((d) => d.rel),
  ])];

  // .ymt / .ymap describe a collection; a server only needs them when the pack
  // owns an add-on collection. SP shop meta and outfit presets always go.
  const shipped = new Map();
  for (const s of all) {
    if ((s.ext === '.ymt' || s.ext === '.ymap') && clothing.isSpClothingMeta(s.rel)) continue;
    const key = s.name.toLowerCase();
    if (shipped.has(key)) {
      notes.push(t('note.clothDup', { name: s.name }));
      continue;
    }
    shipped.set(key, s);
  }

  if (!shipped.size) throw new Error(t('err.noClothing'));

  const resourceName = clothing.sanitize(job.name || opts.name || clothingNameOf(input, scan));
  const outRoot = path.join(opts.outDir, resourceName);
  stage(t('stage.write'), 62);
  fs.rmSync(outRoot, { recursive: true, force: true });
  const streamDir = path.join(outRoot, 'stream');
  fs.mkdirSync(streamDir, { recursive: true });

  let bytes = 0;
  for (const s of shipped.values()) {
    if (token && token.cancelled) {
      try { fs.rmSync(outRoot, { recursive: true, force: true }); } catch (_) {}
      throw new Cancelled();
    }
    fs.writeFileSync(path.join(streamDir, s.name), s.data);
    bytes += s.size;
  }
  fs.writeFileSync(path.join(outRoot, 'fxmanifest.lua'), clothing.buildManifest(resourceName));

  for (const ov of scan.oversized) {
    notes.push(t('note.clothOversized', { name: ov.name, size: clothing.humanSize(ov.size) }));
    log(t('log.clothOversized', { name: ov.name, size: clothing.humanSize(ov.size) }), 'warn');
  }
  if (spMeta.length) {
    log(t('log.clothSpDropped', { n: spMeta.length }), 'dim');
  }
  const unknownBig = scan.unknownExt.filter(([ext]) => ext !== '.meta' && ext !== '.xml');
  if (unknownBig.length) {
    log(t('log.clothUnknown', { list: unknownBig.slice(0, 6).map(([e, n]) => `${e}×${n}`).join(' ') }), 'dim');
  }

  const drawableCount = [...shipped.values()].filter((s) => s.ext === '.ydd' || s.ext === '.ydr').length;
  const textureCount = [...shipped.values()].filter((s) => s.ext === '.ytd').length;

  const summary = {
    resourceName,
    outRoot,
    lang,
    mode: 'clothing',
    els: null,
    clothing: {
      drawables: drawableCount,
      textures: textureCount,
      components: scan.components,
      collections: scan.collections,
      oversized: scan.oversized.map((o) => o.name),
      droppedMeta: spMeta.length,
    },
    units: [],
    notes,
    warnings,
    stats: {
      models: drawableCount + textureCount,
      metas: 0,
      modelSize: fmtSize(bytes <= 0 ? 0 : bytes),
      bytes,
      drawables: drawableCount,
      textures: textureCount,
    },
  };
  fs.writeFileSync(path.join(outRoot, 'README.md'), buildClothingReadme(summary, t));

  if (opts.makeZip) {
    stage(t('stage.zip'), 88);
    try {
      const zipPath = path.join(opts.outDir, resourceName + '.zip');
      await archive.zip(outRoot, zipPath, (l) => log(l, 'dim'));
      summary.zipPath = zipPath;
      log(t('log.zipDone', { name: path.basename(zipPath) }), 'ok');
    } catch (err) {
      warnings.push(t('err.zip', { e: err.message }));
    }
  }

  stage(t('stage.done'), 100);
  summary.elapsed = ((Date.now() - t0) / 1000).toFixed(1);
  for (const w of warnings) log(w, 'warn');
  emit({ type: 'done', summary });
  return summary;
}

function clothingNameOf(input, scan) {
  const base = path.basename(input, path.extname(input));
  // The collection name is the useful half (mp_m_eup), not the full ped prefix.
  const own = scan.collections.find((c) => c.name);
  if (own) {
    const short = own.name.replace(/^(mp_[mf]_)?(freemode_01_)?/, '');
    if (short && short.length >= 3) return `${short}_cloth`;
  }
  return `${base}_cloth`;
}

function buildClothingReadme(s, t) {
  const L = [];
  L.push(`# ${s.resourceName}`);
  L.push('');
  L.push(t('cr.by'));
  L.push('');
  L.push(`## ${t('cr.install')}`);
  L.push('');
  L.push(t('readme.step1'));
  L.push(t('readme.step2'));
  L.push('');
  L.push('   ```cfg');
  L.push(`   ensure ${s.resourceName}`);
  L.push('   ```');
  L.push('');
  L.push(`## ${t('cr.contents')}`);
  L.push('');
  L.push(`- ${t('cr.drawables', { n: s.clothing.drawables })}`);
  L.push(`- ${t('cr.textures', { n: s.clothing.textures })}`);
  if (s.clothing.collections.length) {
    L.push('');
    L.push(`| ${t('cr.collection')} | ${t('cr.gender')} | ${t('cr.files')} |`);
    L.push('| --- | --- | --- |');
    for (const c of s.clothing.collections) L.push(`| \`${c.name}\` | ${c.gender} | ${c.count} |`);
  }
  if (s.clothing.components.length) {
    L.push('');
    L.push(`| ${t('cr.slot')} | ${t('cr.gender')} | ${t('cr.count')} |`);
    L.push('| --- | --- | --- |');
    for (const c of s.clothing.components) {
      L.push(`| ${c.n} ${c.name} | ${c.gender} | ${c.count} |`);
    }
  }
  L.push('');
  if (s.notes.length) {
    L.push(`## ${t('readme.notes')}`);
    L.push('');
    for (const n of s.notes) L.push(`- ${n}`);
    L.push('');
  }
  L.push(`## ${t('cr.caveats')}`);
  L.push('');
  L.push(`- ${t('cr.caveat1')}`);
  L.push(`- ${t('cr.caveat2')}`);
  L.push(`- ${t('cr.caveat3')}`);
  L.push('');
  return L.join('\n');
}

function sanitize(name) {
  return String(name || '')
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .replace(/_{2,}/g, '_') || 'forge_pack';
}

function suggestName(units, inputPath) {
  if (!units.length) return sanitize(path.basename(inputPath, path.extname(inputPath)));
  if (units.length === 1) return sanitize(units[0].name);
  let p = units[0].name;
  for (const u of units) {
    while (p && !u.name.toLowerCase().startsWith(p.toLowerCase())) p = p.slice(0, -1);
    if (!p) break;
  }
  p = p.replace(/[_\-\s]+$/, '');
  if (p.length >= 4) return sanitize(p) + '_pack';
  return sanitize(path.basename(inputPath, path.extname(inputPath)));
}

function classify(vpath) {
  const base = path.posix.basename(vpath).toLowerCase();
  const ext = path.posix.extname(base);
  if (MODEL_EXT.has(ext)) return 'model';
  // Legacy packs keep metas under common/data/ (sometimes nested several levels),
  // Enhanced packs under data/ — match by extension and classify by basename.
  if (ext === '.meta') return 'meta';
  return 'other';
}

/** Enhanced (Gen9 / E&E) resources cannot be streamed by FiveM, which runs
 *  the Legacy (Gen8) engine. Rockstar ships both under these folder names. */
function generationOf(p) {
  const s = String(p).toLowerCase().replace(/\\/g, '/');
  if (/(^|\/)(enhanced|gen9|expanded|e&e)(\/|$)/.test(s)) return 'gen9';
  if (/(^|\/)(legacy|gen8)(\/|$)/.test(s)) return 'gen8';
  return 'unknown';
}

/** Read a whole RPF into a virtual file list. */
function loadUnit(rpfPath, warnings) {
  const buf = fs.readFileSync(rpfPath);
  const base = path.basename(rpfPath).toLowerCase();
  const name = base === 'dlc.rpf'
    ? path.basename(path.dirname(rpfPath))
    : path.basename(rpfPath, path.extname(rpfPath));
  const files = [];
  const info = rpf.walk(
    buf,
    (vpath, data) => files.push({ vpath, data }),
    (m) => warnings.push(`${name}: ${m}`),
  );
  return { name, rpfPath, info, files };
}

function buildManifest(resourceName, metas, isEls) {
  const lines = [];
  lines.push("fx_version 'cerulean'");
  lines.push("game 'gta5'");
  lines.push('');
  lines.push(`description '${resourceName} — converted from a GTA V add-on pack with Forge'`);
  lines.push("version '1.0.0'");
  lines.push('');
  if (isEls) {
    // ELS-FiveM (and MISS-ELS / MIX-ELS) look this flag up; without it some
    // forks keep driving the model through native sirens.
    lines.push("is_els 'true'");
    lines.push('');
  }
  if (metas.length) {
    lines.push('files {');
    for (const m of metas) lines.push(`    '${m.file}',`);
    lines.push('}');
    lines.push('');
    for (const m of metas) lines.push(`data_file '${m.type}' '${m.file}'`);
  }
  lines.push('');
  return lines.join('\n');
}

/** Turn a VCF file name into the model it should be registered for. */
function modelFromVcf(fileName) {
  return path.basename(fileName, path.extname(fileName)).toLowerCase();
}

/** The one page a server admin needs for an ELS car: where the VCF goes, what
 *  to paste, and why nothing else in the resource was touched. */
function buildElsInstall(elsUnits, t, names) {
  const L = [];
  L.push(`# ${t('elsdoc.title')}`);
  L.push('');
  L.push(t('elsdoc.intro'));
  L.push('');
  L.push(`## ${t('elsdoc.step1')}`);
  L.push('');
  L.push('| model | vcf | lights |');
  L.push('| --- | --- | --- |');
  for (const u of elsUnits) {
    L.push(`| \`${u.els.model}\` | \`els/${u.els.fileName}\` | ${u.els.summary} |`);
  }
  L.push('');
  L.push(`## ${t('elsdoc.step2')}`);
  L.push('');
  L.push('```lua');
  L.push(`-- ${t('elsdoc.step2note')}`);
  L.push('vcf_files = {');
  for (const n of names) L.push(`    "${n}",`);
  L.push('}');
  L.push('```');
  L.push('');
  L.push(`## ${t('elsdoc.step3')}`);
  L.push('');
  L.push(t('elsdoc.step3text'));
  L.push('');
  L.push(`## ${t('elsdoc.why')}`);
  L.push('');
  L.push(`- ${t('elsdoc.why1')}`);
  L.push(`- ${t('elsdoc.why2')}`);
  L.push(`- ${t('elsdoc.why3')}`);
  L.push('');
  return L.join('\n');
}

function buildReadme(s, t) {
  const L = [];
  L.push(`# ${s.resourceName}`);
  L.push('');
  L.push(t('readme.by'));
  L.push('');
  L.push(`## ${t('readme.install')}`);
  L.push('');
  L.push(t('readme.step1'));
  L.push(t('readme.step2'));
  L.push('');
  L.push('   ```cfg');
  L.push(`   ensure ${s.resourceName}`);
  L.push('   ```');
  L.push('');
  L.push(`## ${t('readme.vehicles')}`);
  L.push('');
  L.push(`| ${t('readme.name')} | ${t('readme.source')} | ${t('readme.audio')} | ${t('readme.layout')} |`);
  L.push('| --- | --- | --- | --- |');
  for (const u of s.units) {
    for (const v of u.vehicles) {
      L.push(`| \`${v.modelName}\` | ${u.name} | ${v.audioNameHash || '—'} | ${v.layout || '—'} |`);
    }
  }
  L.push('');
  L.push(`## ${t('readme.contents')}`);
  L.push('');
  L.push(`- ${t('readme.models', { n: s.stats.models, size: s.stats.modelSize })}`);
  L.push(`- ${t('readme.metas', { n: s.stats.metas })}`);
  L.push(`- ${t('readme.dropped')}`);
  L.push('');
  if (s.notes.length) {
    L.push(`## ${t('readme.notes')}`);
    L.push('');
    for (const n of s.notes) L.push(`- ${n}`);
    L.push('');
  }
  L.push(`## ${t('readme.caveats')}`);
  L.push('');
  L.push(`- ${t('readme.caveat1')}`);
  L.push(`- ${t('readme.caveat2')}`);
  L.push('');
  return L.join('\n');
}

function fmtSize(n) {
  if (n > 1024 * 1024) return (n / 1024 / 1024).toFixed(1) + ' MB';
  if (n > 1024) return (n / 1024).toFixed(0) + ' KB';
  return n + ' B';
}

/**
 * @param {{inputPath:string,name?:string}} job
 * @param {{outDir:string,enableModKits?:boolean,makeZip?:boolean,lang?:string}} opts
 * @param {(e:object)=>void} emit
 */
async function convert(job, opts, emit = () => {}) {
  const token = opts.token || null;
  const lang = opts.lang === 'en' ? 'en' : 'zh';
  const t = (k, v) => msg.t(lang, k, v);

  const warnings = [];
  const notes = [];
  let tmpDir = null;
  const log = (text, level = 'info') => emit({ type: 'log', msg: text, level });
  const stage = (text, pct) => emit({ type: 'progress', msg: text, pct });
  const t0 = Date.now();

  try {
    const input = job.inputPath;
    if (!input || !fs.existsSync(input)) throw new Error(t('err.noInput', { p: input }));
    const st = fs.statSync(input);
    const ext = path.extname(input).toLowerCase();

    let scanRoot = input;
    stage(t('stage.read'), 4);
    if (st.isFile() && ARCHIVE_EXT.has(ext)) {
      tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'forge-'));
      log(t('log.extract', { name: path.basename(input) }));
      await archive.extract(input, tmpDir, (l) => {
        if (l && !/^7-Zip|^Scanning|^Extracting/i.test(l)) log(l, 'dim');
      });
      scanRoot = tmpDir;
      stage(t('stage.extracted'), 18);
    }

    // Let the event loop run before the synchronous parse/write phase starts:
    // a Cancel that arrived during extraction would otherwise only be seen
    // after the whole pack had been converted.
    await yieldToLoop(token);

    let rpfFiles = [];
    if (st.isFile() && ext === '.rpf') rpfFiles = [input];
    else if (st.isDirectory()) rpfFiles = walkDir(input);
    else rpfFiles = walkDir(scanRoot);

    // ---- clothing / EUP ----
    // Clothing lives in plain folders, never inside an RPF, so decide before
    // the vehicle pipeline touches anything: a folder or archive with
    // drawables and no rpf is clothing; a loose .ydd/.ydr/.ytd is one garment.
    const looseClothing = st.isFile() && isClothingPath(input) && ext !== '.rpf';
    if (!rpfFiles.length || looseClothing) {
      const files = collectLooseFiles(scanRoot, st.isFile() ? input : null);
      const hasCloth = clothing.scan(files).drawables.length > 0;
      const mode = job.mode === 'clothing' || job.mode === 'vehicle'
        ? job.mode
        : (hasCloth ? 'clothing' : 'vehicle');
      if (mode === 'clothing') {
        if (!hasCloth) throw new Error(t('err.noClothing'));
        return await writeClothing({ files, job, opts, input, lang, t, log, stage, notes, warnings, emit, t0, token });
      }
      if (hasCloth) throw new Error(t('err.clothingMode'));
      throw new Error(t('err.noRpf'));
    }

    // Let the event loop run once before the parse starts: the extract step is
    // synchronous, and without this a Cancel that arrives during it would only
    // be seen after the whole pack had been parsed.
    await yieldToLoop(token);
    const dlcs = rpfFiles.filter((p) => /(^|[\\/])dlc\.rpf$/i.test(p));
    let targets = dlcs.length ? dlcs : rpfFiles;

    const gens = new Map(targets.map((p) => [p, generationOf(p)]));
    const hasGen8 = [...gens.values()].includes('gen8');
    const gen9 = targets.filter((p) => gens.get(p) === 'gen9');
    if (hasGen8 && gen9.length) {
      targets = targets.filter((p) => gens.get(p) !== 'gen9');
      notes.push(t('note.gen9mixed'));
      log(t('log.gen9skip', { n: gen9.length }), 'warn');
    } else if (!hasGen8 && gen9.length) {
      notes.push(t('note.gen9only'));
      log(t('log.gen9only'), 'warn');
    }
    log(t('log.found', { n: rpfFiles.length, m: targets.length }), 'ok');

    // ---- load units ----
    const units = [];
    for (let i = 0; i < targets.length; i++) {
      checkpoint(token);
      stage(t('stage.parse', { name: path.basename(path.dirname(targets[i])) }), 22 + Math.round((i / targets.length) * 20));
      const u = loadUnit(targets[i], warnings);
      const models = [];
      const metas = [];
      for (const f of u.files) {
        const kind = classify(f.vpath);
        if (kind === 'model') models.push({ name: path.posix.basename(f.vpath), vpath: f.vpath, data: f.data });
        else if (kind === 'meta') metas.push({ base: path.posix.basename(f.vpath).toLowerCase(), vpath: f.vpath, data: f.data });
      }
      u.models = models;
      u.metas = metas;
      u.vehicles = [];
      // ---- ELS ----
      // A VCF can sit anywhere in the pack (`els/*.xml`, `vcf/*.xml`, or next to
      // the rpf). Keep the text so we can report what it drives and put it back
      // under els/ with the name ELS expects (the spawn name).
      u.vcf = [];
      u.xmlExtras = [];
      for (const f of u.files) {
        const base = path.posix.basename(f.vpath).toLowerCase();
        const isXml = /\.xml$/i.test(base);
        if (!isXml) continue;
        if (/(^|\/)(launcher|setup2|content|dlctext|vehicles|carcols|carvariations|handling|vehiclelayouts|pedpersonality|outfits|shop|preset)/i.test(base)) continue;
        const text = f.data.toString('utf8');
        const parsed = els.parse(text);
        if (!parsed.ok) continue;
        u.vcf.push({ name: base, vpath: f.vpath, data: f.data, parsed });
      }
      for (const v of u.vcf) {
        if (v.parsed.extras.length || Object.keys(v.parsed.groups).length) u.xmlExtras.push(v);
      }
      // Some packs ship an ELS resource folder too — never ship it inside a car.
      u.elsResource = u.files.some((f) => /(^|\/)ELS-FiveM(\/|$)/i.test(f.vpath));
      const vm = metas.find((m) => m.base === 'vehicles.meta');
      if (vm) {
        const parsed = meta.read(vm.data);
        u.vehicles = meta.vehicles(parsed.text);
      }
      u.empty = !models.length && !metas.length;
      if (u.empty) {
        notes.push(t('note.emptyUnit', { unit: u.name }));
        log(t('log.emptyUnit', { unit: u.name }), 'warn');
        continue;
      }
      const dup = units.filter((x) => x.name.toLowerCase() === u.name.toLowerCase()).length;
      if (dup) {
        const parent = path.basename(path.dirname(path.dirname(u.rpfPath))).toLowerCase();
        u.name = sanitize(`${u.name}_${parent || 'alt'}`);
        notes.push(t('note.renamed', { name: u.name }));
      }
      units.push(u);
      log(t('log.unit', { unit: u.name, models: models.length, metas: metas.length, veh: u.vehicles.length }), 'ok');
    }
    if (!units.length) throw new Error(t('err.nothing'));

    // ---- conflict scan ----
    stage(t('stage.conflicts'), 46);
    const kitIds = new Map();
    let nextKit = 1;
    for (const u of units) {
      const cc = u.metas.find((m) => m.base === 'carcols.meta');
      if (!cc) { u.carcols = null; continue; }
      const parsed = meta.read(cc.data);
      u.carcols = { ...meta.carcols(parsed.text), text: parsed.text, hadBom: parsed.hadBom, dirty: false };
      for (const k of u.carcols.kits) nextKit = Math.max(nextKit, k.id + 1);
    }
    for (const u of units) {
      if (!u.carcols) continue;
      for (const k of u.carcols.kits) {
        if (!kitIds.has(k.id)) { kitIds.set(k.id, u); continue; }
        const owner = kitIds.get(k.id);
        if (owner === u) continue;
        const newId = nextKit++;
        const res = meta.renumberKit(u.carcols.text, k.id, newId);
        if (res.newName) {
          u.carcols.text = res.text;
          u.carcols.dirty = true;
          // keep carvariations pointing at the right kit if it referenced the old one
          const cv = u.metas.find((m) => m.base === 'carvariations.meta');
          if (cv) {
            const c = meta.read(cv.data);
            if (c.text.includes(`<Item>${res.oldName}</Item>`)) {
              cv.data = meta.write(c.text.split(`<Item>${res.oldName}</Item>`).join(`<Item>${res.newName}</Item>`), c.hadBom);
            }
          }
          notes.push(t('note.kitConflict', { unit: u.name, from: k.id, to: newId }));
          log(t('log.kitConflict', { id: k.id, unit: u.name, next: newId }), 'warn');
          k.id = newId;
          k.name = res.newName;
        }
      }
    }

    const modelNames = new Map();
    for (const u of units) {
      for (const v of u.vehicles) {
        if (modelNames.has(v.modelName)) {
          notes.push(t('note.modelDup', { model: v.modelName, a: modelNames.get(v.modelName), b: u.name }));
        } else modelNames.set(v.modelName, u.name);
      }
      if (!u.vehicles.length) notes.push(t('note.noVehicles', { unit: u.name }));
    }

    // ---- optional: enable bundled mod kits ----
    if (opts.enableModKits) {
      for (const u of units) {
        const kit = u.carcols && u.carcols.kits[0];
        if (!kit) continue;
        const cv = u.metas.find((m) => m.base === 'carvariations.meta');
        if (!cv) continue;
        const c = meta.read(cv.data);
        if (!c.text.includes('0_default_modkit')) continue;
        cv.data = meta.write(meta.setKitRef(c.text, kit.name), c.hadBom);
        notes.push(t('note.kitsEnabled', { unit: u.name, kit: kit.name }));
      }
    }

    // ---- ELS ----
    // A VCF means the author built this car for ELS: its light heads are extras
    // and the script owns every pattern. Two things must be true for it to work
    // on a server without being touched afterwards:
    //   * the VCF has to reach the ELS resource under the spawn name;
    //   * the model must not also answer to native sirens, or the extras and the
    //     carcols pattern fight and the lights flicker / stay lit.
    // We never rewrite carcols or invent a siren setting here.
    const elsUnits = units.filter((u) => u.xmlExtras.length > 0);
    const isEls = elsUnits.length > 0;
    if (isEls) {
      const claimed = new Set();
      for (const u of elsUnits) {
        const vcf = u.xmlExtras[0];
        const model = u.vehicles[0] ? u.vehicles[0].modelName : modelFromVcf(vcf.name);
        u.els = {
          model,
          sourceName: vcf.name,
          fileName: `${sanitize(model)}.xml`,
          data: vcf.data,
          colors: vcf.parsed.colors,
          extras: vcf.parsed.extras.length,
          summary: els.describe(vcf.parsed),
        };
        if (u.xmlExtras.length > 1) {
          notes.push(t('note.elsMultiVcf', { unit: u.name, n: u.xmlExtras.length, pick: vcf.name }));
        }
        if (modelFromVcf(vcf.name) !== sanitize(model)) {
          notes.push(t('note.elsRenamedVcf', { from: vcf.name, to: u.els.fileName, model }));
        }
        // Spawn name and VCF name have to agree, otherwise ELS never finds it.
        for (const v of u.vehicles) claimed.add(v.modelName.toLowerCase());
        // Native siren settings on an ELS car are the classic "doubled lights".
        const cv = u.metas.find((m) => m.base === 'carvariations.meta');
        if (cv) {
          const c = meta.read(cv.data);
          const zeroed = meta.zeroSiren(c.text, u.vehicles.map((v) => v.modelName));
          if (zeroed.changed) {
            cv.data = meta.write(zeroed.text, c.hadBom);
            notes.push(t('note.elsSirenOff', { unit: u.name, n: zeroed.count }));
          }
        }
        // The extras are switched by the script; a stray mod kit would light
        // the whole lightbar at once on spawn.
        const cc = u.metas.find((m) => m.base === 'carcols.meta');
        if (cc) {
          const sirenBlocks = (cc.data.toString('utf8').match(/<Sirens>/g) || []).length;
          if (sirenBlocks) notes.push(t('note.elsCarcolsSirens', { unit: u.name, n: sirenBlocks }));
        }
        log(t('log.elsFound', { unit: u.name, model, lights: u.els.summary }), 'ok');
      }
      if (elsUnits.some((u) => u.elsResource)) {
        notes.push(t('note.elsBundled'));
      }
      log(t('log.elsOn', { n: elsUnits.length }), 'ok');
    }

    // ---- write resource ----
    checkpoint(token);
    stage(t('stage.write'), 58);
    const resourceName = sanitize(job.name || opts.name || suggestName(units, input));
    const outRoot = path.join(opts.outDir, resourceName);
    fs.rmSync(outRoot, { recursive: true, force: true });
    const streamDir = path.join(outRoot, 'stream');
    const dataDir = path.join(outRoot, 'data');
    fs.mkdirSync(streamDir, { recursive: true });
    fs.mkdirSync(dataDir, { recursive: true });

    const multi = units.length > 1;
    const manifestMetas = [];
    const seenModel = new Map();
    let modelBytes = 0;
    let modelCount = 0;

    // ELS files go next to the resource, never into stream/ or data/.
    const elsOut = isEls ? path.join(outRoot, 'els') : null;
    if (elsOut) fs.mkdirSync(elsOut, { recursive: true });

    for (const u of units) {
      for (const m of u.models) {
        if (token && token.cancelled) {
          try { fs.rmSync(outRoot, { recursive: true, force: true }); } catch (_) {}
          throw new Cancelled();
        }
        const key = m.name.toLowerCase();
        if (seenModel.has(key)) {
          notes.push(t('note.modelFileDup', { a: seenModel.get(key), b: `${u.name}/${m.name}` }));
          continue;
        }
        seenModel.set(key, `${u.name}/${m.name}`);
        fs.writeFileSync(path.join(streamDir, m.name), m.data);
        modelBytes += m.data.length;
        modelCount++;
      }
      for (const m of u.metas) {
        const type = META_TYPES[m.base];
        if (!type) {
          log(t('log.skipMeta', { name: m.base }), 'dim');
          continue;
        }
        // A stock copy of the base layout table would override every base
        // vehicle's layout on load — only custom (small) layout files are safe.
        if (m.base === 'vehiclelayouts.meta') {
          const layoutCount = (m.data.toString('utf8').match(/<Name>/g) || []).length;
          if (layoutCount > 200) {
            notes.push(t('note.layoutSkip', { unit: u.name, n: layoutCount }));
            log(t('log.skipLayout', { n: layoutCount }), 'dim');
            continue;
          }
        }
        const fileName = multi ? `${u.name}_${m.base}` : m.base;
        let data = m.data;
        if (u.carcols && u.carcols.dirty && m.base === 'carcols.meta') {
          data = meta.write(u.carcols.text, u.carcols.hadBom);
        }
        fs.writeFileSync(path.join(dataDir, fileName), data);
        manifestMetas.push({ file: `data/${fileName}`, type });
      }
      if (u.els && elsOut) {
        fs.writeFileSync(path.join(elsOut, u.els.fileName), u.els.data);
      }
    }

    fs.writeFileSync(path.join(outRoot, 'fxmanifest.lua'), buildManifest(resourceName, manifestMetas, isEls));

    if (isEls) {
      const names = elsUnits.map((u) => u.els.fileName);
      fs.writeFileSync(path.join(elsOut, 'vcf.lua'), els.vcfLuaSnippet(names));
      fs.writeFileSync(path.join(elsOut, 'INSTALL.md'), buildElsInstall(elsUnits, t, names));
    }

    const summary = {
      resourceName,
      outRoot,
      lang,
      mode: 'vehicle',
      els: isEls
        ? {
            files: elsUnits.map((u) => ({ model: u.els.model, file: `els/${u.els.fileName}`, lights: u.els.summary })),
            vcfLua: 'els/vcf.lua',
            install: 'els/INSTALL.md',
          }
        : null,
      units: units.map((u) => ({
        name: u.name,
        vehicles: u.vehicles,
        models: u.models.length,
        metas: u.metas.length,
        els: u.els ? { model: u.els.model, file: `els/${u.els.fileName}`, lights: u.els.summary } : null,
      })),
      notes,
      warnings,
      stats: {
        models: modelCount,
        metas: manifestMetas.length,
        modelSize: fmtSize(modelBytes),
        bytes: modelBytes,
      },
    };
    fs.writeFileSync(path.join(outRoot, 'README.md'), buildReadme(summary, t));

    // ---- zip ----
    if (opts.makeZip) {
      stage(t('stage.zip'), 88);
      try {
        const zipPath = path.join(opts.outDir, resourceName + '.zip');
        await archive.zip(outRoot, zipPath, (l) => log(l, 'dim'));
        summary.zipPath = zipPath;
        log(t('log.zipDone', { name: path.basename(zipPath) }), 'ok');
      } catch (err) {
        warnings.push(t('err.zip', { e: err.message }));
      }
    }

    stage(t('stage.done'), 100);
    summary.elapsed = ((Date.now() - t0) / 1000).toFixed(1);
    for (const w of warnings) log(w, 'warn');
    emit({ type: 'done', summary });
    return summary;
  } catch (err) {
    // A cancel is not a failure: the caller reports it as such, and the
    // half-written resource is removed so it never reaches resources/.
    if (err && err.cancelled) {
      emit({ type: 'cancelled' });
      throw err;
    }
    emit({ type: 'error', error: err.message });
    throw err;
  } finally {
    if (tmpDir) {
      try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch (_) {}
    }
  }
}

module.exports = { convert, suggestName, sanitize, fmtSize };
