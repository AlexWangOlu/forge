'use strict';

const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => Array.from(document.querySelectorAll(sel));

const S = {
  view: 'home',
  lang: 'zh',
  mode: 'vehicle',
  jobs: [],
  cfg: { outDir: '', theme: 'dark', motion: true, lang: 'zh', enableModKits: false, makeZip: true, onboarded: false },
  running: false,
  runningId: null,
  results: [],
  lastSummary: null,
  info: { version: '', repo: '' },
};

let T = window.ForgeI18n.make('zh');
let seq = 1;
let obIndex = 0;

/* ---------------- utils ---------------- */
function fmtSize(n) {
  if (!n && n !== 0) return '';
  if (n > 1024 * 1024) return (n / 1024 / 1024).toFixed(1) + ' MB';
  if (n > 1024) return (n / 1024).toFixed(0) + ' KB';
  return n + ' B';
}

function baseName(p) {
  const parts = String(p).split(/[\\/]/).filter(Boolean);
  return parts[parts.length - 1] || p;
}

function escapeHtml(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function toast(msg) {
  const el = $('#toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => el.classList.remove('show'), 1900);
}

/* ---------------- view ---------------- */
function setView(view) {
  S.view = view;
  for (const el of $$('.view')) el.hidden = el.dataset.view !== view;
  const active = $(`.view[data-view="${view}"]`);
  if (active) {
    active.style.animation = 'none';
    void active.offsetWidth;
    active.style.animation = '';
    active.scrollTop = 0;
  }
}

/* ---------------- language ---------------- */
function applyLang(lang, persist = true) {
  S.lang = lang === 'en' ? 'en' : 'zh';
  T = window.ForgeI18n.make(S.lang);
  document.documentElement.lang = S.lang === 'zh' ? 'zh-CN' : 'en';
  window.ForgeI18n.apply(document, T);
  for (const b of $$('#cfg-lang button')) b.classList.toggle('is-on', b.dataset.lang === S.lang);
  applyMode(S.mode);
  if (S.jobs.length) renderQueue();
  if (S.lastSummary) showResult(S.lastSummary);
  if (!$('#onboard').hidden) renderOb();
  updateRunButton();
  if (persist) window.api.setConfig({ lang: S.lang });
}

/* ---------------- mode (vehicle / clothing) ---------------- */
function applyMode(mode, persist = false) {
  S.mode = mode === 'clothing' ? 'clothing' : 'vehicle';
  for (const b of $$('#mode-seg button')) {
    const on = b.dataset.mode === S.mode;
    b.classList.toggle('is-on', on);
    b.setAttribute('aria-selected', on ? 'true' : 'false');
  }
  // Per-mode copy: the drop target has to promise the right thing, and the
  // mod-kit switch only means something for vehicles.
  $('#drop-title').textContent = T(`drop.title.${S.mode}`);
  $('#drop-hint').textContent = T(`drop.hint.${S.mode}`);
  $('#drop-sub').textContent = T(`drop.sub.${S.mode}`);
  $('#lede').innerHTML = T(`hero.lede.${S.mode}`);
  $('#opt-kits-wrap').hidden = S.mode !== 'vehicle';
  if (persist) window.api.setConfig({ mode: S.mode });
}

/* ---------------- onboarding ---------------- */
const OB_ART = {
  1: `<svg viewBox="0 0 340 150">
        <rect x="62" y="26" width="216" height="86" rx="14" stroke-dasharray="5 7" />
        <path class="accent" d="M170 44v30m0 0l-10-10m10 10l10-10" />
        <text x="170" y="134" text-anchor="middle">.7z / .zip / dlc.rpf</text>
      </svg>`,
  2: `<svg viewBox="0 0 340 150">
        <rect x="16" y="60" width="92" height="28" rx="7" />
        <text x="62" y="78" text-anchor="middle">dlc.rpf</text>
        <path class="accent" d="M108 74h26M134 74V42h30M134 74v32h30" />
        <rect x="164" y="28" width="112" height="28" rx="7" />
        <text x="220" y="46" text-anchor="middle">stream/*.yft</text>
        <rect x="164" y="92" width="112" height="28" rx="7" />
        <text x="220" y="110" text-anchor="middle">data/*.meta</text>
      </svg>`,
  3: `<svg viewBox="0 0 340 150">
        <rect x="44" y="34" width="252" height="82" rx="12" />
        <text x="62" y="62" class="accent">ensure my_pack</text>
        <path d="M62 74h150" opacity="0.35" />
        <text x="62" y="94">resources/[vehicles]/</text>
      </svg>`,
  4: `<svg viewBox="0 0 340 150">
        <rect x="52" y="40" width="52" height="28" rx="14" />
        <circle class="accent" cx="90" cy="54" r="9" />
        <text x="126" y="58">mod kit</text>
        <rect x="52" y="84" width="52" height="28" rx="14" />
        <circle cx="66" cy="98" r="9" opacity="0.45" />
        <text x="126" y="102">zip</text>
      </svg>`,
};

function obSteps() {
  return [1, 2, 3, 4].map((n) => ({
    kicker: T(`ob.${n}.kicker`),
    title: T(`ob.${n}.title`),
    desc: T(`ob.${n}.desc`),
    art: OB_ART[n],
  }));
}

function renderOb() {
  const steps = obSteps();
  const i = Math.min(obIndex, steps.length - 1);
  const step = steps[i];

  $('#ob-dots').innerHTML = steps.map((_, k) => `<span class="dot${k === i ? ' is-on' : ''}"></span>`).join('');
  $('#ob-art').innerHTML = step.art;
  $('#ob-kicker').textContent = step.kicker;
  $('#ob-title').textContent = step.title;
  $('#ob-desc').textContent = step.desc;
  $('#ob-count').textContent = T('ob.counter', { i: i + 1, n: steps.length });
  $('#ob-prev').disabled = i === 0;
  $('#ob-next-label').textContent = i === steps.length - 1 ? T('ob.start') : T('ob.next');

  const body = $('#ob-body');
  body.classList.remove('is-swapping');
  void body.offsetWidth;
  body.classList.add('is-swapping');
}

function startOnboarding() {
  obIndex = 0;
  $('#onboard').hidden = false;
  renderOb();
  setTimeout(() => $('#ob-next').focus(), 60);
}

function finishOnboarding() {
  $('#onboard').hidden = true;
  S.cfg.onboarded = true;
  window.api.setConfig({ onboarded: true });
}

function obNext() {
  const total = obSteps().length;
  if (obIndex >= total - 1) return finishOnboarding();
  obIndex++;
  renderOb();
}

function obPrev() {
  if (obIndex === 0) return;
  obIndex--;
  renderOb();
}

/* ---------------- queue ---------------- */
function addPaths(paths) {
  const known = new Set(S.jobs.map((j) => j.path.toLowerCase()));
  let added = 0;
  for (const p of paths || []) {
    if (!p || known.has(String(p).toLowerCase())) continue;
    known.add(String(p).toLowerCase());
    S.jobs.push({
      id: seq++,
      path: p,
      label: baseName(p),
      name: '',
      mode: S.mode,
      status: 'ready',
      stage: '',
      pct: 0,
      summary: null,
      error: null,
    });
    added++;
  }
  if (added) {
    setView('home');
    renderQueue();
    toast(T('toast.added', { n: added }));
  }
  updateRunButton();
}

function removeJob(id) {
  if (S.running) return;
  S.jobs = S.jobs.filter((j) => j.id !== id);
  renderQueue();
  updateRunButton();
}

function statusText(j) {
  if (j.status === 'ready') return T('status.ready');
  if (j.status === 'running') return j.stage || T('status.running');
  if (j.status === 'done') return T('status.done');
  if (j.status === 'error') return T('status.error');
  return '';
}

function renderQueue() {
  const wrap = $('#queue');
  const list = $('#q-list');
  wrap.hidden = S.jobs.length === 0;
  $('#q-count').textContent = S.jobs.length ? T('queue.count', { n: S.jobs.length }) : '';
  list.innerHTML = '';

  for (const j of S.jobs) {
    const row = document.createElement('div');
    row.className = 'q-row';
    row.dataset.s = j.status;
    row.dataset.id = j.id;
    row.innerHTML = `
      <span class="q-dot"></span>
      <div class="q-main">
        <div class="q-name" title="${escapeHtml(j.path)}">${escapeHtml(j.label)}<span class="q-mode">${escapeHtml(T('mode.tag.' + (j.mode || S.mode)))}</span></div>
        <div class="q-meta">${escapeHtml(j.status === 'running' ? j.stage || T('status.running') : j.error || j.path)}</div>
      </div>
      <input class="q-name-input" placeholder="${escapeHtml(T('queue.placeholder'))}" value="${escapeHtml(j.name)}" spellcheck="false" />
      <div class="q-right">
        <span class="q-status">${escapeHtml(statusText(j))}</span>
        <button class="q-x" title="remove">✕</button>
      </div>`;
    row.querySelector('.q-x').addEventListener('click', (e) => {
      e.stopPropagation();
      removeJob(j.id);
    });
    const input = row.querySelector('.q-name-input');
    input.addEventListener('input', () => { j.name = input.value.trim(); });
    list.appendChild(row);
  }
}

function updateRunButton() {
  const btn = $('#btn-run');
  if (!btn) return;
  const pending = S.jobs.filter((j) => j.status === 'ready' || j.status === 'error');
  btn.disabled = S.running || pending.length === 0;
  btn.querySelector('span').textContent = S.running ? T('btn.running') : T('btn.run');
}

/* ---------------- run ---------------- */
async function startRun() {
  if (S.running) return;
  const pending = S.jobs.filter((j) => j.status === 'ready' || j.status === 'error');
  if (!pending.length) return;

  S.running = true;
  updateRunButton();
  setRail(2);

  for (const job of pending) {
    if (!S.jobs.includes(job)) continue;
    S.runningId = job.id;
    job.status = 'running';
    job.stage = T('status.running');
    job.pct = 0;
    job.error = null;
    renderQueue();

    const res = await window.api.run({
      inputPath: job.path,
      name: job.name || undefined,
      mode: job.mode,
      outDir: S.cfg.outDir,
      lang: S.lang,
      enableModKits: $('#opt-kits').checked,
      makeZip: $('#opt-zip').checked,
    });

    if (res.ok) {
      job.status = 'done';
      job.pct = 100;
      job.stage = T('status.done');
      job.summary = res.summary;
      S.results.push(res.summary);
    } else {
      job.status = 'error';
      job.error = res.error;
      job.stage = '';
    }
    renderQueue();
  }

  S.running = false;
  S.runningId = null;
  setRail(100);
  updateRunButton();

  const last = S.results[S.results.length - 1];
  if (last) showResult(last);
  setTimeout(() => { if (!S.running) setRail(null); }, 700);
}

function setRail(pct) {
  const rail = $('.rail');
  const bar = $('#rail');
  rail.classList.toggle('idle', pct === null);
  bar.style.width = pct === null ? '0%' : Math.max(0, Math.min(100, pct)) + '%';
}

/* ---------------- result ---------------- */
function showResult(sum) {
  if (!sum) return;
  S.lastSummary = sum;
  setView('result');

  const isClothing = sum.mode === 'clothing';
  $('#res-name').textContent = sum.resourceName;
  $('#res-sub').textContent = isClothing
    ? T('result.subCloth', {
        s: sum.elapsed,
        d: sum.clothing.drawables,
        t: sum.clothing.textures,
        size: sum.stats.modelSize,
      })
    : T('result.sub', { s: sum.elapsed, u: sum.units.length, size: sum.stats.modelSize });

  const vehCount = (sum.units || []).reduce((a, u) => a + u.vehicles.length, 0);
  const stats = isClothing
    ? [
        [T('stat.drawables'), sum.clothing.drawables],
        [T('stat.textures'), sum.clothing.textures],
        [T('stat.sets'), sum.clothing.collections.length],
      ]
    : [
        [T('stat.models'), sum.stats.models],
        [T('stat.metas'), sum.stats.metas],
        [T('stat.vehicles'), vehCount],
      ];
  $('#res-stats').innerHTML = stats
    .map(([k, v]) => `<div class="stat"><b>${v}</b><span>${escapeHtml(k)}</span></div>`)
    .join('');

  renderEls(sum);
  renderClothing(sum);
  renderVehicles(sum, vehCount);

  const ensure = `ensure ${sum.resourceName}`;
  $('#res-ensure').textContent = ensure;
  $('#btn-copy-ensure').onclick = async () => {
    await window.api.copy(ensure);
    toast(T('toast.ensure'));
  };

  const notes = [...(sum.notes || []), ...(sum.warnings || [])];
  $('#res-notes-wrap').hidden = notes.length === 0;
  $('#res-notes').innerHTML = notes.map((n) => `<li>${escapeHtml(n)}</li>`).join('');

  const zip = $('#btn-zip-open');
  zip.hidden = !sum.zipPath;
  zip.onclick = () => window.api.reveal(sum.zipPath);
  $('#btn-open').onclick = () => window.api.open(sum.outRoot);
}

/* ELS block: what the car expects, and what the admin still has to copy. */
function renderEls(sum) {
  const wrap = $('#res-els-wrap');
  const els = sum && sum.els;
  wrap.hidden = !els;
  if (!els) return;
  $('#res-els-note').textContent = T('result.elsCount', { n: els.files.length });
  $('#res-els').innerHTML = els.files
    .map(
      (f) => `
      <li class="els-row">
        <span class="els-model">${escapeHtml(f.model)}</span>
        <span class="els-lights">${escapeHtml(f.lights)}</span>
        <button class="veh-copy" data-vcf="${escapeHtml(f.file)}">${escapeHtml(T('btn.copyName'))}</button>
      </li>`,
    )
    .join('');
  for (const b of $('#res-els').querySelectorAll('.veh-copy')) {
    b.addEventListener('click', async () => {
      await window.api.copy(b.dataset.vcf);
      toast(T('toast.copied', { x: b.dataset.vcf }));
    });
  }
}

function renderClothing(sum) {
  const wrap = $('#res-cloth-wrap');
  const c = sum && sum.clothing;
  wrap.hidden = !c;
  if (!c) return;
  $('#res-cloth-note').textContent = c.droppedMeta
    ? T('result.clothDropped', { n: c.droppedMeta })
    : '';
  const rows = [];
  for (const comp of c.components || []) {
    // The UI dictionary knows the slot name in the current language; the
    // converter's English name is the fallback for anything unmapped.
    const keyed = T('slot.' + comp.n);
    const name = keyed === 'slot.' + comp.n ? comp.name : keyed;
    rows.push(
      `<div class="cloth-row"><span class="cloth-slot">${comp.n}</span><span class="cloth-name">${escapeHtml(name)}</span><span class="cloth-tag">${escapeHtml(comp.gender)}</span><b>${comp.count}</b></div>`,
    );
  }
  if (!rows.length) rows.push(`<div class="cloth-row"><span class="cloth-tag">${escapeHtml(T('veh.empty'))}</span></div>`);
  $('#res-cloth').innerHTML = rows.join('');
}

function renderVehicles(sum, vehCount) {
  const wrap = $('#res-vehicles-wrap');
  const has = (sum.units || []).length > 0;
  wrap.hidden = !has;
  if (!has) return;
  const rows = [];
  for (const u of sum.units) {
    if (!u.vehicles.length) {
      rows.push(`<div class="veh-row"><span class="veh-model" style="color:var(--faint)">${escapeHtml(u.name)}</span><span class="veh-tag">${escapeHtml(T('veh.noMeta'))}</span><span></span></div>`);
      continue;
    }
    for (const v of u.vehicles) {
      const extras = [];
      if (v.audioNameHash) extras.push(v.audioNameHash);
      if (u.els && u.els.model === v.modelName) extras.push('ELS');
      rows.push(`
        <div class="veh-row">
          <span class="veh-model">${escapeHtml(v.modelName)}</span>
          <span class="veh-tag">${escapeHtml(u.name)}${extras.length ? ' · ' + escapeHtml(extras.join(' · ')) : ''}</span>
          <button class="veh-copy" data-model="${escapeHtml(v.modelName)}">${escapeHtml(T('btn.copy'))}</button>
        </div>`);
    }
  }
  const list = $('#res-vehicles');
  list.innerHTML = rows.join('') || `<div class="veh-row"><span class="veh-tag">${escapeHtml(T('veh.empty'))}</span></div>`;
  for (const b of list.querySelectorAll('.veh-copy')) {
    b.addEventListener('click', async () => {
      await window.api.copy(b.dataset.model);
      toast(T('toast.copied', { x: b.dataset.model }));
    });
  }
  $('#res-veh-count').textContent = T('result.count', { n: vehCount });
}

/* ---------------- settings ---------------- */
function applyTheme(theme) {
  S.cfg.theme = theme;
  document.documentElement.dataset.theme = theme;
  for (const b of $$('#cfg-theme button')) b.classList.toggle('is-on', b.dataset.theme === theme);
}

function applyMotion(on) {
  S.cfg.motion = on;
  document.documentElement.dataset.motion = on ? 'on' : 'off';
  $('#cfg-motion').checked = on;
}

function openSheet() {
  $('#scrim').hidden = false;
  $('#sheet').hidden = false;
  $('#cfg-out').value = S.cfg.outDir || '';
}
function closeSheet() {
  $('#scrim').hidden = true;
  $('#sheet').hidden = true;
}

async function pickOutput() {
  const p = await window.api.pickOutput();
  if (p) {
    S.cfg.outDir = p;
    $('#cfg-out').value = p;
    $('#out-label').textContent = p;
    await window.api.setConfig({ outDir: p });
  }
}

/* ---------------- wiring ---------------- */
function wire() {
  $('#btn-min').onclick = () => window.api.winMin();
  $('#btn-max').onclick = () => window.api.winMax();
  $('#btn-close').onclick = () => window.api.winClose();

  const drop = $('#drop');
  const title = $('#drop-title');
  const sub = $('#drop-sub');
  const resetDrop = () => {
    title.textContent = T(`drop.title.${S.mode}`);
    sub.textContent = T(`drop.sub.${S.mode}`);
  };

  drop.addEventListener('click', async () => {
    const files = await window.api.pickFiles();
    if (files.length) addPaths(files);
  });
  drop.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); drop.click(); }
  });

  let depth = 0;
  window.addEventListener('dragenter', (e) => {
    e.preventDefault();
    depth++;
    drop.classList.add('is-over');
    title.textContent = T('drop.release');
    sub.textContent = T('drop.releaseSub');
  });
  window.addEventListener('dragleave', (e) => {
    e.preventDefault();
    depth = Math.max(0, depth - 1);
    if (!depth) { drop.classList.remove('is-over'); resetDrop(); }
  });
  window.addEventListener('dragover', (e) => e.preventDefault());
  window.addEventListener('drop', (e) => {
    e.preventDefault();
    depth = 0;
    drop.classList.remove('is-over');
    resetDrop();
  });

  window.api.onDropped((paths) => addPaths(paths));

  $('#btn-pick').onclick = async () => {
    const files = await window.api.pickFiles();
    if (files.length) addPaths(files);
  };

  $('#btn-run').onclick = startRun;
  $('#btn-again').onclick = () => setView('home');
  $('#btn-back').onclick = () => setView('home');

  $('#btn-settings').onclick = openSheet;
  $('#btn-sheet-close').onclick = closeSheet;
  $('#scrim').onclick = closeSheet;
  $('#cfg-out-pick').onclick = pickOutput;
  $('#out-path').onclick = pickOutput;
  $('#btn-guide').onclick = () => { closeSheet(); startOnboarding(); };

  for (const b of $$('#cfg-lang button')) b.onclick = () => applyLang(b.dataset.lang);
  for (const b of $$('#cfg-theme button')) {
    b.onclick = async () => {
      applyTheme(b.dataset.theme);
      await window.api.setConfig({ theme: b.dataset.theme });
    };
  }
  $('#cfg-motion').onchange = async (e) => {
    applyMotion(e.target.checked);
    await window.api.setConfig({ motion: e.target.checked });
  };

  $('#opt-kits').onchange = (e) => window.api.setConfig({ enableModKits: e.target.checked });
  $('#opt-zip').onchange = (e) => window.api.setConfig({ makeZip: e.target.checked });

  for (const b of $$('#mode-seg button')) {
    b.onclick = () => applyMode(b.dataset.mode, true);
  }

  $('#btn-github').onclick = () => { if (S.info.repo) window.api.external(S.info.repo); };
  $('#btn-copyinfo').onclick = async () => {
    await window.api.copy(`Forge ${S.info.version} · RPF7 engine · ${S.info.repo || ''}`.trim());
    toast(T('toast.copied', { x: 'Forge ' + S.info.version }));
  };

  $('#ob-next').onclick = obNext;
  $('#ob-prev').onclick = obPrev;
  $('#ob-skip').onclick = finishOnboarding;

  document.addEventListener('keydown', (e) => {
    if (!$('#onboard').hidden) {
      if (e.key === 'Escape') finishOnboarding();
      if (e.key === 'ArrowRight') obNext();
      if (e.key === 'ArrowLeft') obPrev();
      return;
    }
    if (e.key === 'Escape') closeSheet();
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'o') {
      e.preventDefault();
      $('#btn-pick').click();
    }
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault();
      if (!$('#btn-run').disabled) startRun();
    }
  });

  window.api.onJobEvent((ev) => {
    const job = S.jobs.find((j) => j.id === S.runningId);
    if (!job) return;
    if (ev.type === 'progress') {
      job.stage = ev.msg;
      job.pct = ev.pct || 0;
      setRail(job.pct);
      const meta = document.querySelector(`.q-row[data-id="${job.id}"] .q-meta`);
      if (meta) meta.textContent = ev.msg;
      const st = document.querySelector(`.q-row[data-id="${job.id}"] .q-status`);
      if (st) st.textContent = ev.msg;
    }
  });
}

/* ---------------- boot ---------------- */
async function init() {
  wire();
  const [cfg, info] = await Promise.all([window.api.getConfig(), window.api.info()]);
  S.cfg = { ...S.cfg, ...cfg };
  S.info = { version: info.version, repo: info.repo || '' };

  $('#ver').textContent = info.version;
  $('#about-ver').textContent = 'v' + info.version;
  $('#btn-github').disabled = !info.repo;

  applyTheme(S.cfg.theme || 'dark');
  applyMotion(S.cfg.motion !== false);
  $('#opt-kits').checked = !!S.cfg.enableModKits;
  $('#opt-zip').checked = S.cfg.makeZip !== false;
  $('#out-label').textContent = S.cfg.outDir || T('out.label');
  $('#out-label').title = S.cfg.outDir || '';

  applyLang(S.cfg.lang || 'zh', false);
  applyMode(S.cfg.mode || 'vehicle');
  setRail(null);
  setView('home');
  renderQueue();

  if (!S.cfg.onboarded) setTimeout(startOnboarding, 520);
}

document.addEventListener('DOMContentLoaded', init);

/* debug hooks for the smoke harness */
window.__dbg = {
  S,
  setView,
  addPaths,
  showResult,
  renderQueue,
  applyLang,
  applyMode,
  onboarding: { start: startOnboarding, next: obNext, prev: obPrev, finish: finishOnboarding, index: () => obIndex },
  viewIds: ['home', 'result'],
};
