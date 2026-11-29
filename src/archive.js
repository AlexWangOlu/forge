'use strict';
const path = require('path');
const fs = require('fs');
const { spawn } = require('child_process');

/** Inside an asar, binaries must be read from the unpacked mirror. */
function unpacked(p) {
  return p.includes('app.asar') ? p.replace(/app\.asar([\\/])/, 'app.asar.unpacked$1') : p;
}

const CANDIDATES = [
  unpacked(path.join(__dirname, '..', 'bin', '7z.exe')),
  'C:\\Program Files\\7-Zip\\7z.exe',
  'C:\\Program Files (x86)\\7-Zip\\7z.exe',
];

let cached;

function find7z() {
  if (cached !== undefined) return cached;
  for (const p of CANDIDATES) {
    try {
      if (fs.existsSync(p)) { cached = p; return p; }
    } catch (_) {}
  }
  const envPath = process.env.PATH || '';
  for (const dir of envPath.split(path.delimiter)) {
    const p = path.join(dir, '7z.exe');
    try { if (fs.existsSync(p)) { cached = p; return p; } } catch (_) {}
  }
  cached = null;
  return null;
}

function run(args, onLog) {
  return new Promise((resolve, reject) => {
    const bin = find7z();
    if (!bin) {
      reject(new Error('未找到 7-Zip。请安装 7-Zip，或把 7z.exe 放到程序目录的 bin 文件夹'));
      return;
    }
    const child = spawn(bin, args, { windowsHide: true });
    let out = '';
    const push = (s) => {
      out += s.toString();
      if (onLog) onLog(s.toString().trim());
    };
    child.stdout.on('data', push);
    child.stderr.on('data', push);
    child.on('error', reject);
    child.on('close', (code) => {
      if (code === 0) resolve(out);
      else reject(new Error(`7-Zip 退出码 ${code}：${out.split('\n').slice(-3).join(' ').trim()}`));
    });
  });
}

async function extract(archive, destDir, onLog) {
  fs.mkdirSync(destDir, { recursive: true });
  await run(['x', archive, '-o' + destDir, '-y', '-bso0', '-bsp0'], onLog);
  return destDir;
}

async function zip(srcDir, outFile, onLog) {
  fs.mkdirSync(path.dirname(outFile), { recursive: true });
  try { fs.rmSync(outFile, { force: true }); } catch (_) {}
  await run(['a', '-tzip', '-mx=1', outFile, path.join(srcDir, '*'), '-bso0', '-bsp0'], onLog);
  return outFile;
}

module.exports = { find7z, extract, zip };
