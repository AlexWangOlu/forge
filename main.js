'use strict';
const { app, BrowserWindow, ipcMain, dialog, shell, clipboard } = require('electron');
const path = require('path');
const fs = require('fs');
const { convert } = require('./src/convert');

const IS_SMOKE = process.argv.includes('--smoke');
const SHOT_ARG = process.argv.find((a) => a.startsWith('--shot='));
const SHOT = SHOT_ARG ? SHOT_ARG.slice(7) : null;
const LANG_ARG = process.argv.find((a) => a.startsWith('--lang='));
const SHOT_LANG = LANG_ARG ? LANG_ARG.slice(7) : null;
const THEME_ARG = process.argv.find((a) => a.startsWith('--theme='));
const SHOT_THEME = THEME_ARG ? THEME_ARG.slice(8) : null;
const E2E_ARG = process.argv.find((a) => a.startsWith('--e2e='));
const E2E_INPUT = E2E_ARG ? E2E_ARG.slice(6) : null;

let win = null;
let logFile = null;
// Cancel is cooperative: the engine checks this between files and stages, so
// a half-written resource is removed instead of being left behind.
let currentJob = null;

function writeLog(...parts) {
  try {
    if (!logFile) logFile = path.join(app.getPath('userData'), 'forge.log');
    fs.appendFileSync(logFile, `[${new Date().toISOString()}] ${parts.join(' ')}\n`);
  } catch (_) {}
}

function fatal(title, err) {
  writeLog('FATAL', title, err && (err.stack || err.message || err));
  if (IS_SMOKE) { console.error('FATAL', title, err); app.exit(1); return; }
  if (!app.isReady()) {
    // showErrorBox needs a live app; before ready just log and go.
    console.error('FATAL', title, err && (err.message || err));
    return;
  }
  try {
    dialog.showErrorBox(title, `${err && (err.message || err)}\n\n日志：${logFile || '(不可写)'}`);
  } catch (_) {}
}

process.on('uncaughtException', (e) => fatal('未捕获异常', e));
process.on('unhandledRejection', (e) => fatal('未处理的 Promise 拒绝', e));

// ---------- config ----------
function configPath() {
  return path.join(app.getPath('userData'), 'config.json');
}
const DEFAULTS = {
  outDir: '',
  theme: 'dark',
  lang: 'zh',
  mode: 'vehicle',
  onboarded: false,
  enableModKits: false,
  makeZip: true,
};
function readConfig() {
  try {
    const c = JSON.parse(fs.readFileSync(configPath(), 'utf8'));
    return { ...DEFAULTS, ...c };
  } catch (_) {
    const outDir = path.join(app.getPath('documents'), 'Forge 输出');
    return { ...DEFAULTS, outDir };
  }
}
function saveConfig(patch) {
  const next = { ...readConfig(), ...patch };
  try {
    fs.mkdirSync(path.dirname(configPath()), { recursive: true });
    fs.writeFileSync(configPath(), JSON.stringify(next, null, 2));
  } catch (e) { writeLog('config write failed', e.message); }
  return next;
}

// ---------- window ----------
function createWindow() {
  win = new BrowserWindow({
    width: 1120,
    height: 764,
    minWidth: 940,
    minHeight: 620,
    show: false,
    frame: false,
    backgroundColor: '#000000',
    title: 'Forge',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      spellcheck: false,
    },
  });

  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));

  win.once('ready-to-show', () => {
    if (!IS_SMOKE) win.show();
  });
  // safety: never leave a live process with no window
  setTimeout(() => {
    try { if (win && !win.isDestroyed() && !win.isVisible() && !IS_SMOKE) win.show(); } catch (_) {}
  }, 8000);

  win.webContents.on('did-fail-load', (_e, code, desc) => {
    fatal('页面加载失败', new Error(`${desc} (${code})`));
  });
  win.webContents.on('render-process-gone', (_e, d) => {
    fatal('渲染进程崩溃', new Error(d.reason || 'unknown'));
  });
  win.webContents.on('console-message', (_e, level, message) => {
    if (level >= 2) writeLog('console', message);
  });

  win.on('closed', () => { win = null; });
}

ipcMain.handle('app:info', () => {
  const pkg = require('./package.json');
  const repo = typeof pkg.repository === 'string' ? pkg.repository : (pkg.repository && pkg.repository.url) || '';
  return {
    version: app.getVersion(),
    repo,
    author: (pkg.author && pkg.author.name) || pkg.author || 'oulu',
    license: pkg.license || 'MIT',
    smoke: IS_SMOKE,
  };
});

ipcMain.handle('config:get', () => readConfig());
ipcMain.handle('config:set', (_e, patch) => saveConfig(patch));

ipcMain.handle('dialog:pickFiles', async () => {
  const res = await dialog.showOpenDialog(win, {
    title: '选择车包',
    properties: ['openFile', 'multiSelections'],
    filters: [
      { name: '车包', extensions: ['7z', 'zip', 'rar', 'rpf'] },
      { name: '全部文件', extensions: ['*'] },
    ],
  });
  return res.canceled ? [] : res.filePaths;
});

ipcMain.handle('dialog:pickFolder', async () => {
  const res = await dialog.showOpenDialog(win, {
    title: '选择包含 dlc.rpf 的文件夹',
    properties: ['openDirectory'],
  });
  return res.canceled ? [] : res.filePaths;
});

ipcMain.handle('dialog:pickOutput', async () => {
  const res = await dialog.showOpenDialog(win, {
    title: '选择输出目录',
    properties: ['openDirectory', 'createDirectory'],
  });
  return res.canceled ? null : res.filePaths[0];
});

ipcMain.handle('shell:open', async (_e, p) => {
  if (!p) return false;
  const r = await shell.openPath(p);
  return r === '';
});

ipcMain.handle('shell:external', async (_e, url) => {
  const u = String(url || '');
  if (!/^https?:\/\//i.test(u)) return false;
  await shell.openExternal(u);
  return true;
});

ipcMain.handle('shell:reveal', (_e, p) => {
  if (p) shell.showItemInFolder(p);
});

ipcMain.handle('clipboard:write', (_e, text) => {
  clipboard.writeText(String(text || ''));
  return true;
});

ipcMain.handle('convert:run', async (e, payload) => {
  const cfg = readConfig();
  const outDir = payload.outDir || cfg.outDir;
  fs.mkdirSync(outDir, { recursive: true });
  const token = { cancelled: false };
  currentJob = token;
  const send = (ev) => {
    if (win && !win.isDestroyed()) win.webContents.send('job:event', ev);
  };
  try {
    const summary = await convert(
      { inputPath: payload.inputPath, name: payload.name, mode: payload.mode },
      {
        outDir,
        enableModKits: payload.enableModKits ?? cfg.enableModKits,
        makeZip: payload.makeZip ?? cfg.makeZip,
        lang: payload.lang || cfg.lang || 'zh',
        token,
      },
      send,
    );
    return { ok: true, summary };
  } catch (err) {
    if (token.cancelled) return { ok: false, cancelled: true };
    return { ok: false, error: err.message };
  } finally {
    if (currentJob === token) currentJob = null;
  }
});

ipcMain.handle('convert:cancel', () => {
  if (currentJob) currentJob.cancelled = true;
  return true;
});

ipcMain.handle('window:minimize', () => win && win.minimize());
ipcMain.handle('window:maximize', () => {
  if (!win) return false;
  if (win.isMaximized()) win.unmaximize();
  else win.maximize();
  return win.isMaximized();
});
ipcMain.handle('window:close', () => win && win.close());

// ---------- smoke ----------
async function runSmoke() {
  const problems = [];
  const shots = [];
  win.webContents.on('console-message', (_e, level, message) => {
    if (level >= 2) problems.push('console: ' + message);
  });
  try {
    // the window is already loaded by the time we get here — just let the
    // renderer finish its async boot (config read via ipc) before driving it
    await new Promise((r) => setTimeout(r, 900));
    const driver = fs.readFileSync(path.join(__dirname, 'scripts', 'renderer-smoke.js'), 'utf8');
    await win.webContents.executeJavaScript(`${driver}\n;0`);

    const deadline = Date.now() + 30000;
    let result = null;
    while (Date.now() < deadline) {
      result = await win.webContents.executeJavaScript('window.__smokeResult || null');
      if (result) break;
      await new Promise((r) => setTimeout(r, 250));
    }
    if (!result) problems.push('驱动脚本超时未返回');
    else {
      if (result.error) problems.push('driver: ' + result.error);
      (result.problems || []).forEach((p) => problems.push(p));
      if (SHOT) {
        if (SHOT_LANG) {
          await win.webContents.executeJavaScript(`window.__dbg.applyLang(${JSON.stringify(SHOT_LANG)}, false);0`);
        }
        if (SHOT_THEME) {
          await win.webContents.executeJavaScript(`document.documentElement.dataset.theme=${JSON.stringify(SHOT_THEME)};0`);
        }
        win.show();
        await new Promise((r) => setTimeout(r, 450));
        const views = [...(result.views || []), 'onboarding'];
        for (const view of views) {
          if (view === 'onboarding') {
            await win.webContents.executeJavaScript('window.__dbg.onboarding.start();0');
          } else {
            await win.webContents.executeJavaScript(`window.__dbg.onboarding.finish();window.__dbg.setView(${JSON.stringify(view)});0`);
          }
          await new Promise((r) => setTimeout(r, 380));
          const img = await win.webContents.capturePage();
          const file = path.join(__dirname, 'shots', `${SHOT}-${view}.png`);
          fs.mkdirSync(path.dirname(file), { recursive: true });
          fs.writeFileSync(file, img.toPNG());
          shots.push(file);
        }
      }
    }
    console.log(JSON.stringify({ problems, shots, result }, null, 2));
  } catch (err) {
    problems.push('smoke: ' + err.message);
    console.log(JSON.stringify({ problems, shots }, null, 2));
  }
  app.exit(problems.length ? 1 : 0);
}

async function runE2E(input) {
  const os = require('os');
  const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'forge-e2e-'));
  try {
    const r = await win.webContents.executeJavaScript(
      `window.api.run(${JSON.stringify({ inputPath: input, outDir, makeZip: false, enableModKits: false })})`,
    );
    if (r && r.ok) {
      const s = r.summary;
      console.log(JSON.stringify({
        ok: true,
        resource: s.resourceName,
        units: s.units.map((u) => ({ name: u.name, vehicles: u.vehicles.map((v) => v.modelName) })),
        models: s.stats.models,
        metas: s.stats.metas,
        notes: s.notes,
        outRoot: s.outRoot,
        files: fs.readdirSync(path.join(s.outRoot, 'stream')).length,
      }, null, 2));
      app.exit(0);
    } else {
      console.log(JSON.stringify({ ok: false, error: r && r.error }));
      app.exit(1);
    }
  } catch (err) {
    console.log(JSON.stringify({ ok: false, error: err.message }));
    app.exit(1);
  }
}

app.setAppUserModelId('com.forge.converter');

app.whenReady().then(() => {
  if (!IS_SMOKE) {
    const got = app.requestSingleInstanceLock();
    if (!got) { app.quit(); return; }
    app.on('second-instance', () => { if (win) { win.show(); win.focus(); } });
  }
  createWindow();
  if (E2E_INPUT) {
    win.webContents.once('did-finish-load', () => setTimeout(() => runE2E(E2E_INPUT), 900));
  }
  if (IS_SMOKE) {
    win.webContents.once('did-finish-load', () => setTimeout(runSmoke, 400));
    setTimeout(() => { console.log('{"problems":["watchdog timeout"]}'); app.exit(1); }, 45000);
  }
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
