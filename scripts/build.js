'use strict';
/** Portable Windows build: node scripts/build.js → dist/Forge-<version>-win64 */
const path = require('path');
const fs = require('fs');
const { execSync } = require('child_process');
const packager = require('@electron/packager');

const root = path.join(__dirname, '..');
const version = require(path.join(root, 'package.json')).version;

async function main() {
  try {
    execSync('taskkill /F /IM Forge.exe', { stdio: 'ignore' });
  } catch (_) {}

  // Package into a throwaway staging dir, then move the fresh output into
  // dist/ — renaming a newly created directory does not trip file locks.
  const stage = path.join(root, '.pack-' + Date.now());
  const paths = await packager({
    dir: root,
    name: 'Forge',
    executableName: 'Forge',
    platform: 'win32',
    arch: 'x64',
    out: stage,
    overwrite: true,
    prune: true,
    asar: { unpackDir: 'bin' },
    icon: path.join(root, 'assets', 'icon.ico'),
    appVersion: version,
    ignore: [
      /^\/shots/,
      /^\/release/,
      /^\/dist/,
      /^\/\.pack/,
      /^\/\.old-/,
      /^\/installer/,
      /^\/scripts\/mkicon\.py$/,
      /^\/assets\/icon\.ico$/,
    ],
  });

  const dist = path.join(root, 'dist');
  fs.mkdirSync(dist, { recursive: true });
  const target = path.join(dist, `Forge-${version}-win64`);
  fs.renameSync(paths[0], target);

  const guide = path.join(root, 'assets', 'usage.txt');
  if (fs.existsSync(guide)) fs.copyFileSync(guide, path.join(target, '使用说明.txt'));

  const exe = path.join(target, 'Forge.exe');
  const size = (fs.statSync(exe).size / 1024 / 1024).toFixed(1);
  console.log(`\nbuilt: ${target}`);
  console.log(`exe: ${exe} (${size} MB)`);
  console.log(`staging left at: ${stage}`);
}

main().catch((e) => {
  console.error('build failed:', e);
  process.exit(1);
});
