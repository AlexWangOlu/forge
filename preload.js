'use strict';
const { contextBridge, ipcRenderer, webUtils } = require('electron');

let dropHandler = null;

function pathsFrom(fileList) {
  const out = [];
  for (const f of fileList || []) {
    try {
      const p = webUtils.getPathForFile(f);
      if (p) out.push(p);
    } catch (_) {}
  }
  return out;
}

// Handle drops here: with contextIsolation the renderer cannot resolve a
// File to a real path on its own (File.path was removed in Electron 32+).
window.addEventListener(
  'drop',
  (e) => {
    e.preventDefault();
    e.stopPropagation();
    const paths = pathsFrom(e.dataTransfer && e.dataTransfer.files);
    if (paths.length && dropHandler) dropHandler(paths);
  },
  true,
);

window.addEventListener('dragover', (e) => {
  e.preventDefault();
  e.stopPropagation();
}, true);

contextBridge.exposeInMainWorld('api', {
  onDropped: (cb) => { dropHandler = typeof cb === 'function' ? cb : null; },
  hasWebUtils: () => typeof webUtils !== 'undefined' && typeof webUtils.getPathForFile === 'function',

  pickFiles: () => ipcRenderer.invoke('dialog:pickFiles'),
  pickFolder: () => ipcRenderer.invoke('dialog:pickFolder'),
  pickOutput: () => ipcRenderer.invoke('dialog:pickOutput'),

  getConfig: () => ipcRenderer.invoke('config:get'),
  setConfig: (patch) => ipcRenderer.invoke('config:set', patch),

  run: (payload) => ipcRenderer.invoke('convert:run', payload),
  cancel: () => ipcRenderer.invoke('convert:cancel'),
  onJobEvent: (cb) => {
    ipcRenderer.on('job:event', (_e, ev) => cb(ev));
  },

  open: (p) => ipcRenderer.invoke('shell:open', p),
  external: (url) => ipcRenderer.invoke('shell:external', url),
  reveal: (p) => ipcRenderer.invoke('shell:reveal', p),
  copy: (t) => ipcRenderer.invoke('clipboard:write', t),

  info: () => ipcRenderer.invoke('app:info'),

  winMin: () => ipcRenderer.invoke('window:minimize'),
  winMax: () => ipcRenderer.invoke('window:maximize'),
  winClose: () => ipcRenderer.invoke('window:close'),
});
