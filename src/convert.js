'use strict';
const fs = require('fs');
const path = require('path');
const os = require('os');
const rpf = require('./rpf');
const meta = require('./meta');
const archive = require('./archive');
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

function buildManifest(resourceName, metas) {
  const lines = [];
  lines.push("fx_version 'cerulean'");
  lines.push("game 'gta5'");
  lines.push('');
  lines.push(`description '${resourceName} — converted from a GTA V add-on pack with Forge'`);
  lines.push("version '1.0.0'");
  lines.push('');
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

    let rpfFiles = [];
    if (st.isFile() && ext === '.rpf') rpfFiles = [input];
    else if (st.isDirectory()) rpfFiles = walkDir(input);
    else rpfFiles = walkDir(scanRoot);
    if (!rpfFiles.length) throw new Error(t('err.noRpf'));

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
      stage(t('stage.parse', { name: path.basename(path.dirname(targets[i])) }), 22 + Math.round((i / targets.length) * 20));
      const u = loadUnit(targets[i], warnings);
      const models = [];
      const metas = [];
      for (const f of u.files) {
        const kind = classify(f.vpath);
        if (kind === 'model') models.push({ name: path.posix.basename(f.vpath), data: f.data });
        else if (kind === 'meta') metas.push({ base: path.posix.basename(f.vpath).toLowerCase(), data: f.data });
      }
      u.models = models;
      u.metas = metas;
      u.vehicles = [];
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

    // ---- write resource ----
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

    for (const u of units) {
      for (const m of u.models) {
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
    }

    fs.writeFileSync(path.join(outRoot, 'fxmanifest.lua'), buildManifest(resourceName, manifestMetas));

    const summary = {
      resourceName,
      outRoot,
      lang,
      units: units.map((u) => ({
        name: u.name,
        vehicles: u.vehicles,
        models: u.models.length,
        metas: u.metas.length,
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
    emit({ type: 'error', error: err.message });
    throw err;
  } finally {
    if (tmpDir) {
      try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch (_) {}
    }
  }
}

module.exports = { convert, suggestName, sanitize, fmtSize };
