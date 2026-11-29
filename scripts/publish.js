'use strict';
/**
 * One-shot publisher: creates the GitHub repo if needed, pushes the source,
 * then creates a release and uploads the built artifacts.
 *
 *   GITHUB_TOKEN=ghp_xxx node scripts/publish.js
 *   ... --repo=forge --tag=v1.1.0 --notes=docs/release-notes-1.1.0.md
 *
 * The token only needs the `repo` scope. It is never written to .git/config.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execFileSync } = require('child_process');

const root = path.join(__dirname, '..');
const pkg = require(path.join(root, 'package.json'));

const args = process.argv.slice(2);
const arg = (name, def) => {
  const hit = args.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : def;
};

const TOKEN = process.env.GITHUB_TOKEN || process.env.GH_TOKEN || arg('token', '');
const REPO = arg('repo', 'forge');
const TAG = arg('tag', 'v' + pkg.version);
const NOTES = path.join(root, arg('notes', `docs/release-notes-${pkg.version}.md`));
const PRIVATE = args.includes('--private');
const DRY = args.includes('--dry');

if (!TOKEN) {
  console.error('缺少 GitHub token。先建一个：https://github.com/settings/tokens（勾 repo）\n');
  console.error('  GITHUB_TOKEN=ghp_xxx node scripts/publish.js');
  process.exit(2);
}

const H = {
  Authorization: `Bearer ${TOKEN}`,
  Accept: 'application/vnd.github+json',
  'User-Agent': 'forge-publish',
};

async function api(pathname, opts = {}) {
  const res = await fetch(`https://api.github.com${pathname}`, {
    ...opts,
    headers: { ...H, ...(opts.headers || {}) },
  });
  const text = await res.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch (_) {}
  if (!res.ok) {
    const err = new Error(`${res.status} ${pathname}: ${(json && json.message) || text.slice(0, 200)}`);
    err.status = res.status;
    throw err;
  }
  return json;
}

const redact = (v) => String(v == null ? '' : v).split(TOKEN).join('***');

function git(argv, opts = {}) {
  try {
    return execFileSync('git', argv, { cwd: root, encoding: 'utf8', stdio: opts.stdio || 'pipe' }).trim();
  } catch (e) {
    const detail = [e.stderr, e.stdout].filter(Boolean).join('\n');
    throw new Error(redact(`${e.message}${detail ? '\n' + detail : ''}`));
  }
}

function sha256(file) {
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
}

async function main() {
  console.log(`Forge ${pkg.version} → github.com/${REPO}`);

  const me = await api('/user');
  const owner = me.login;
  console.log(`  登录身份：${owner}`);

  // ---- repo ----
  let repoInfo = null;
  try {
    repoInfo = await api(`/repos/${owner}/${REPO}`);
    console.log(`  仓库已存在：${repoInfo.html_url}`);
  } catch (e) {
    if (e.status !== 404) throw e;
    if (DRY) {
      console.log('  [dry] 会创建仓库');
    } else {
      repoInfo = await api('/user/repos', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: REPO,
          description: 'Turn GTA V vehicle packs into ready-to-stream FiveM resources.',
          homepage: '',
          private: PRIVATE,
          has_issues: true,
          has_wiki: false,
        }),
      });
      console.log(`  已创建仓库：${repoInfo.html_url}`);
    }
  }

  // ---- push ----
  const branch = 'main';
  if (!fs.existsSync(path.join(root, '.git'))) git(['init', '-q', '-b', branch]);
  try { git(['config', 'user.name', 'oulu']); } catch (_) {}
  try { git(['config', 'user.email', 'oulu@users.noreply.github.com']); } catch (_) {}

  git(['add', '-A']);
  try {
    git(['commit', '-q', '-m', `chore: release ${TAG}`]);
  } catch (e) {
    console.log('  （没有新改动可提交）');
  }

  const url = `https://x-access-token:${TOKEN}@github.com/${owner}/${REPO}.git`;
  try { git(['remote', 'remove', 'origin']); } catch (_) {}
  git(['remote', 'add', 'origin', `https://github.com/${owner}/${REPO}.git`]);
  if (DRY) {
    console.log(`  [dry] 会推送到 ${owner}/${REPO}#${branch}`);
  } else {
    git(['push', '-q', url, `HEAD:refs/heads/${branch}`]);
    git(['push', '-q', url, '--tags']);
    console.log('  源码已推送');
  }

  // ---- release ----
  const body = fs.existsSync(NOTES) ? fs.readFileSync(NOTES, 'utf8') : `Forge ${TAG}`;
  let release = null;
  try {
    release = await api(`/repos/${owner}/${REPO}/releases/tags/${TAG}`);
    console.log(`  Release ${TAG} 已存在，复用`);
  } catch (e) {
    if (e.status !== 404) throw e;
    if (DRY) {
      console.log(`  [dry] 会创建 release ${TAG}`);
    } else {
      release = await api(`/repos/${owner}/${REPO}/releases`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tag_name: TAG,
          target_commitish: branch,
          name: `Forge ${TAG}`,
          body,
          draft: false,
          prerelease: false,
        }),
      });
      console.log(`  Release 已创建：${release.html_url}`);
    }
  }

  // ---- assets ----
  const dist = path.join(root, 'dist');
  const assets = fs.existsSync(dist)
    ? fs.readdirSync(dist).filter((f) => /\.exe$/i.test(f)).map((f) => path.join(dist, f))
    : [];
  if (!assets.length) console.log('  dist/ 下没有 .exe，跳过上传');

  for (const file of assets) {
    const name = path.basename(file);
    const size = (fs.statSync(file).size / 1024 / 1024).toFixed(1);
    console.log(`  ${name}  ${size} MB  sha256=${sha256(file).slice(0, 16)}…`);
    if (DRY || !release) continue;
    const existing = (release.assets || []).find((a) => a.name === name);
    if (existing) {
      console.log('    已存在，跳过');
      continue;
    }
    const blob = await fs.openAsBlob(file);
    await api(`https://uploads.github.com/repos/${owner}/${REPO}/releases/${release.id}/assets?name=${encodeURIComponent(name)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/octet-stream', 'Content-Length': String(blob.size) },
      body: blob,
    });
    console.log('    已上传');
  }

  console.log(`\n完成：https://github.com/${owner}/${REPO}/releases`);
}

main().catch((e) => {
  console.error('\n发布失败：' + redact(e.message));
  process.exit(1);
});
