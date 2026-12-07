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
  collapsed: {},
  runTimer: null,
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

/* ---------------- dot field loader ----------------
   Two focal points drift across an 8×8 field; each dot swells and takes the
   accent colour by distance. Written against the same idea as LeiBox's
   ai-generating loader, but sized for a 56px strip and bound to the real job
   state instead of pretending to be a progress percentage. */
const Dots = {
  el: null,
  dots: [],
  raf: null,
  t0: 0,
  running: false,
  build(el) {
    if (this.el === el && this.dots.length) return;
    this.el = el;
    el.innerHTML = '';
    this.dots = [];
    const COLS = 8;
    const ROWS = 8;
    for (let i = 0; i < COLS * ROWS; i++) {
      const d = document.createElement('i');
      el.appendChild(d);
      this.dots.push({
        el: d,
        x: (i % COLS) - (COLS - 1) / 2,
        y: Math.floor(i / COLS) - (ROWS - 1) / 2,
      });
    }
  },
  step(now) {
    if (!this.running) return;
    if (!this.t0) this.t0 = now;
    const time = (now - this.t0) * 0.0011;
    const focus = [
      { x: Math.sin(time * 0.9) * 2.6, y: Math.cos(time * 1.3) * 2.4, w: 1 },
      { x: Math.sin(-time * 1.2 + 1.7) * 2.2, y: Math.cos(time * 0.8 + 0.6) * 2.6, w: (Math.sin(time * 0.7) + 1) / 2 },
    ];
    for (const dot of this.dots) {
      let intensity = 0;
      for (const f of focus) {
        const dx = f.x - dot.x;
        const dy = f.y - dot.y;
        const dist = Math.hypot(dx, dy);
        if (dist < 3.2) intensity += Math.pow(1 - dist / 3.2, 1.5) * f.w;
      }
      intensity = Math.min(1, intensity);
      const scale = 1 + intensity * 1.5;
      dot.el.style.transform = `scale(${scale.toFixed(3)})`;
      dot.el.style.opacity = String(0.35 + intensity * 0.65);
      dot.el.style.background = intensity > 0.45 ? 'var(--accent)' : 'var(--faint)';
      dot.el.style.boxShadow = intensity > 0.6 ? '0 0 8px 0 var(--accent)' : 'none';
    }
    this.raf = requestAnimationFrame((t) => this.step(t));
  },
  start(el) {
    this.build(el);
    if (this.running) return;
    if (document.documentElement.dataset.motion === 'off') {
      // With motion off the field still marks the state, just without drifting.
      for (const d of this.dots) {
        d.el.style.transform = 'scale(1)';
        d.el.style.opacity = '0.5';
        d.el.style.background = 'var(--faint)';
      }
      return;
    }
    this.running = true;
    this.t0 = 0;
    this.raf = requestAnimationFrame((t) => this.step(t));
  },
  stop() {
    this.running = false;
    if (this.raf) cancelAnimationFrame(this.raf);
    this.raf = null;
    this.t0 = 0;
  },
};

/* ---------------- sliding segment pill ----------------
   Buttons carry no background of their own; one absolutely positioned pill
   glides to the active option. Re-measured on language/theme changes because
   the labels change width. */
function movePill(seg) {
  if (!seg) return;
  const pill = seg.querySelector('.seg-pill');
  if (!pill) return;
  const on = seg.querySelector('button.is-on');
  if (!on) { pill.style.opacity = '0'; return; }
  const pad = parseFloat(getComputedStyle(seg).paddingLeft) || 0;
  // Measure the label box, not the button's slot: a label wrapped to two
  // lines would make the pill too tall for the track.
  const track = seg.clientHeight - pad * 2;
  pill.style.opacity = '1';
  pill.style.width = `${on.offsetWidth}px`;
  pill.style.height = `${track}px`;
  pill.style.transform = `translateX(${on.offsetLeft - pad}px)`;
}

function syncPills() {
  for (const seg of $$('.seg')) movePill(seg);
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
  movePill($('#cfg-lang'));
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
  movePill($('#mode-seg'));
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
  if (j.status === 'done') return j.elapsed ? `${T('status.done')} · ${j.elapsed}s` : T('status.done');
  if (j.status === 'error') return T('status.error');
  return '';
}

/* ---------- resource name validation ----------
   The name becomes a folder and an `ensure` line, so it has to be a plain
   identifier. Empty means "auto-name", which is always valid. */
const NAME_RE = /^[a-z0-9][a-z0-9_-]*$/;

function nameIsValid(name) {
  const v = String(name || '').trim();
  if (!v) return true;
  if (v.length > 64) return false;
  if (/[A-Z]/.test(v)) return false;
  return NAME_RE.test(v);
}

function nameProblem(name) {
  const v = String(name || '').trim();
  if (!v) return null;
  if (v.length > 64) return T('name.tooLong');
  if (/[A-Z]/.test(v)) return T('name.uppercase');
  if (!NAME_RE.test(v)) return T('name.chars');
  if (RESERVED.has(v)) return T('name.reserved');
  return null;
}

const RESERVED = new Set(['stream', 'data', 'els', 'fxmanifest', 'con', 'prn', 'aux', 'nul']);

const GRIP_SVG = '<svg viewBox="0 0 10 14" aria-hidden="true"><circle cx="3" cy="3" r="1.1"/><circle cx="7" cy="3" r="1.1"/><circle cx="3" cy="7" r="1.1"/><circle cx="7" cy="7" r="1.1"/><circle cx="3" cy="11" r="1.1"/><circle cx="7" cy="11" r="1.1"/></svg>';

function renderQueue() {
  const wrap = $('#queue');
  const list = $('#q-list');
  wrap.hidden = S.jobs.length === 0;
  const pending = S.jobs.filter((j) => j.status === 'ready' || j.status === 'error').length;
  $('#q-count').textContent = S.jobs.length ? T('queue.count', { n: S.jobs.length }) : '';
  const clear = $('#btn-clear-queue');
  clear.hidden = S.jobs.length === 0;
  clear.disabled = S.running || pending === 0;
  clear.textContent = T('queue.clear');
  list.innerHTML = '';

  for (const j of S.jobs) {
    const row = document.createElement('div');
    row.className = 'q-row';
    row.dataset.s = j.status;
    row.dataset.id = j.id;
    row.draggable = !S.running;
    const problem = nameProblem(j.name);
    row.innerHTML = `
      <button class="q-grip" tabindex="-1" aria-hidden="true" title="${escapeHtml(T('queue.drag'))}">${GRIP_SVG}</button>
      <span class="q-dot"></span>
      <div class="q-main">
        <div class="q-name" title="${escapeHtml(j.path)}">${escapeHtml(j.label)}<span class="q-mode">${escapeHtml(T('mode.tag.' + (j.mode || S.mode)))}</span></div>
        <div class="q-meta">${escapeHtml(j.status === 'running' ? j.stage || T('status.running') : j.error || j.path)}</div>
      </div>
      <div class="q-edit">
        <input class="q-name-input" placeholder="${escapeHtml(T('queue.placeholder'))}" value="${escapeHtml(j.name)}" spellcheck="false" aria-label="${escapeHtml(T('queue.placeholder'))}" data-valid="${problem ? 'false' : 'true'}" />
        <div class="q-invalid" ${problem ? '' : 'hidden'}>${escapeHtml(problem || '')}</div>
      </div>
      <div class="q-right">
        <span class="q-status">${escapeHtml(statusText(j))}</span>
        <button class="q-x" title="${escapeHtml(T('btn.remove'))}" aria-label="${escapeHtml(T('btn.remove'))}">✕</button>
      </div>`;
    row.querySelector('.q-x').addEventListener('click', (e) => {
      e.stopPropagation();
      removeJob(j.id);
    });
    const input = row.querySelector('.q-name-input');
    input.addEventListener('input', () => {
      j.name = input.value.trim();
      const p = nameProblem(j.name);
      input.dataset.valid = p ? 'false' : 'true';
      const hint = row.querySelector('.q-invalid');
      hint.textContent = p || '';
      hint.hidden = !p;
      updateRunButton();
    });
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !$('#btn-run').disabled) startRun();
    });
    wireRowDrag(row, j);
    list.appendChild(row);
  }
}

/* ---------- queue reordering ----------
   Native HTML5 drag with the grip as the affordance, but the whole row is
   draggable so a quick grab anywhere works too. Order is pure UI state: the
   converter takes jobs in list order. */
let dragId = null;

function wireRowDrag(row, job) {
  row.addEventListener('dragstart', (e) => {
    if (S.running || job.status === 'running') { e.preventDefault(); return; }
    dragId = job.id;
    row.classList.add('is-dragging');
    try { e.dataTransfer.setData('text/plain', String(job.id)); } catch (_) {}
    if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move';
  });
  row.addEventListener('dragend', () => {
    dragId = null;
    row.classList.remove('is-dragging');
    for (const el of $$('.q-row')) el.classList.remove('is-drop-target');
  });
  row.addEventListener('dragover', (e) => {
    if (dragId === null || dragId === job.id) return;
    e.preventDefault();
    row.classList.add('is-drop-target');
  });
  row.addEventListener('dragleave', () => row.classList.remove('is-drop-target'));
  row.addEventListener('drop', (e) => {
    e.preventDefault();
    row.classList.remove('is-drop-target');
    if (dragId === null || dragId === job.id) return;
    const from = S.jobs.findIndex((x) => x.id === dragId);
    const to = S.jobs.findIndex((x) => x.id === job.id);
    if (from < 0 || to < 0) return;
    const [moved] = S.jobs.splice(from, 1);
    S.jobs.splice(to, 0, moved);
    dragId = null;
    renderQueue();
  });
}

function clearQueue() {
  if (S.running) return;
  // Finished and failed jobs stay until the user asks for them to go; this
  // removes everything that has not produced a resource.
  S.jobs = S.jobs.filter((j) => j.status === 'done');
  renderQueue();
  updateRunButton();
}

function updateRunButton() {
  const btn = $('#btn-run');
  if (!btn) return;
  const pending = S.jobs.filter((j) => j.status === 'ready' || j.status === 'error');
  // Disabled for two different reasons, and the reason matters: "nothing to
  // do" vs "fix a name first".
  const bad = pending.some((j) => !nameIsValid(j.name));
  btn.disabled = S.running || pending.length === 0 || bad;
  btn.querySelector('span').textContent = S.running ? T('btn.running') : T('btn.run');
  btn.title = bad ? T('toast.badName') : '';
}

/* ---------------- run ---------------- */
function runUi(show, job) {
  const wrap = $('#running');
  wrap.hidden = !show;
  document.body.classList.toggle('is-running', !!show);
  $('#btn-cancel').disabled = !show;
  if (!show) {
    Dots.stop();
    return;
  }
  $('#run-stage').textContent = (job && job.stage) || T('status.running');
  $('#run-file').textContent = job ? job.label : '';
  $('#run-pct').textContent = '0%';
  $('#run-time').textContent = '0.0s';
  $('#run-bar').style.width = '0%';
  Dots.start($('#dotgrid'));
  // The strip sits at the end of a scrolling view: bring it into view instead
  // of hoping the queue is short enough.
  if (typeof wrap.scrollIntoView === 'function') {
    wrap.scrollIntoView({ block: 'nearest', behavior: document.documentElement.dataset.motion === 'off' ? 'auto' : 'smooth' });
  }
}

function tickRun(job, startedAt) {
  if (!S.running) return;
  const el = (Date.now() - startedAt) / 1000;
  $('#run-time').textContent = `${el.toFixed(1)}s`;
  S.runTimer = setTimeout(() => tickRun(job, startedAt), 100);
}

async function startRun() {
  if (S.running) return;
  // A job with an invalid resource name can't be converted: the folder would
  // be unusable. Block the run rather than silently sanitising it.
  const pending = S.jobs.filter((j) => j.status === 'ready' || j.status === 'error');
  const bad = pending.find((j) => !nameIsValid(j.name));
  if (bad) {
    setView('home');
    toast(T('toast.badName'));
    const input = document.querySelector(`.q-row[data-id="${bad.id}"] .q-name-input`);
    if (input) input.focus();
    return;
  }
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
    job.startedAt = Date.now();
    renderQueue();
    runUi(true, job);
    tickRun(job, job.startedAt);

    const res = await window.api.run({
      inputPath: job.path,
      name: job.name || undefined,
      mode: job.mode,
      lang: S.lang,
      enableModKits: $('#opt-kits').checked,
      makeZip: $('#opt-zip').checked,
    });
    clearTimeout(S.runTimer);

    if (res.ok) {
      job.status = 'done';
      job.pct = 100;
      job.stage = T('status.done');
      job.summary = res.summary;
      job.elapsed = res.summary.elapsed;
      S.results.push(res.summary);
    } else if (res.cancelled) {
      job.status = 'ready';
      job.stage = '';
      job.error = null;
      job.pct = 0;
    } else {
      job.status = 'error';
      job.error = res.error;
      job.stage = '';
    }
    renderQueue();
  }

  S.running = false;
  S.runningId = null;
  S.runTimer = null;
  runUi(false);
  setRail(100);
  updateRunButton();

  const last = S.results[S.results.length - 1];
  if (last) showResult(last);
  setTimeout(() => { if (!S.running) setRail(null); }, 700);
}

async function cancelRun() {
  if (!S.running) return;
  $('#btn-cancel').disabled = true;
  $('#run-stage').textContent = T('status.cancelling');
  Dots.stop();
  await window.api.cancel();
}

function setRail(pct) {
  const rail = $('.rail');
  const bar = $('#rail');
  rail.classList.toggle('idle', pct === null);
  rail.classList.toggle('busy', pct !== null && pct > 0 && pct < 100);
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

  // "Copy all" is the one thing people do right after a conversion: paste the
  // spawn names into a garage or job config.
  const models = (sum.units || []).flatMap((u) => u.vehicles.map((v) => v.modelName));
  const copyAll = $('#btn-copy-models');
  copyAll.hidden = models.length === 0;
  copyAll.textContent = T('btn.copyAll');
  copyAll.onclick = async () => {
    await window.api.copy(models.join('\n'));
    toast(T('toast.copied', { x: T('toast.allModels', { n: models.length }) }));
  };

  for (const [btn, target, key] of [
    ['#btn-els-toggle', '#res-els-wrap', 'els'],
    ['#btn-cloth-toggle', '#res-cloth-wrap', 'cloth'],
  ]) {
    const b = $(btn);
    const wrap = $(target);
    if (wrap.hidden) { b.hidden = true; continue; }
    b.hidden = false;
    const collapsed = !!S.collapsed[key];
    wrap.classList.toggle('is-collapsed', collapsed);
    b.textContent = collapsed ? T('btn.expand') : T('btn.collapse');
    b.onclick = () => {
      S.collapsed[key] = !S.collapsed[key];
      wrap.classList.toggle('is-collapsed', !!S.collapsed[key]);
      b.textContent = S.collapsed[key] ? T('btn.expand') : T('btn.collapse');
    };
  }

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
  movePill($('#cfg-theme'));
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
  // Pills need a layout pass before they can measure their buttons.
  requestAnimationFrame(syncPills);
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

  $('#btn-cancel').onclick = cancelRun;
  $('#btn-clear-queue').onclick = clearQueue;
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
      $('#run-stage').textContent = ev.msg;
      $('#run-pct').textContent = `${Math.round(job.pct)}%`;
      $('#run-bar').style.width = `${job.pct}%`;
      const meta = document.querySelector(`.q-row[data-id="${job.id}"] .q-meta`);
      if (meta) meta.textContent = ev.msg;
      const st = document.querySelector(`.q-row[data-id="${job.id}"] .q-status`);
      if (st) st.textContent = ev.msg;
    } else if (ev.type === 'log') {
      // Warnings are counted while the job runs so the strip can flag them
      // before the pack finishes; the full list still lands on the result page.
      if (ev.level === 'warn') S.liveWarnings = (S.liveWarnings || 0) + 1;
    }
  });

  // Re-measure segmented pills whenever the window or a label changes width.
  window.addEventListener('resize', syncPills);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(syncPills);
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
  runUi,
  applyTheme,
  applyMotion,
  clearJobs: () => { S.jobs = []; renderQueue(); updateRunButton(); },
  // programmatic reorder, used by the smoke harness to exercise the same
  // path the drag handlers take
  reorder: (fromId, toId) => {
    const from = S.jobs.findIndex((x) => x.id === fromId);
    const to = S.jobs.findIndex((x) => x.id === toId);
    if (from < 0 || to < 0 || from === to) return false;
    const [m] = S.jobs.splice(from, 1);
    S.jobs.splice(to, 0, m);
    renderQueue();
    return true;
  },
  onboarding: { start: startOnboarding, next: obNext, prev: obPrev, finish: finishOnboarding, index: () => obIndex },
  viewIds: ['home', 'result'],
};
