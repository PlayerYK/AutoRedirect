#!/usr/bin/env node

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const DIST_DIR = path.join(__dirname, 'dist');
const SRC_DIR = path.join(__dirname, 'src');
const MANIFEST_PATH = path.join(SRC_DIR, 'manifest.json');
const PACKAGE_PATH = path.join(__dirname, 'package.json');
const LOCK_PATH = path.join(__dirname, 'package-lock.json');

const EXCLUDE_PATTERNS = ['.DS_Store', '__MACOSX', '.swp', '~'];

// ── helpers ──

function getVersion() {
  try {
    return JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8')).version;
  } catch (error) {
    console.error('❌ 无法读取 src/manifest.json:', error.message);
    process.exit(1);
  }
}

/**
 * 以 manifest.json 为准，同步 npm 项目和锁文件中的根版本号。
 * @param {'major'|'minor'|'patch'} [part='patch']
 * @returns {string} 新版本号
 */
function bumpVersion(part) {
  part = part || 'patch';
  const manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8'));
  const pkg = JSON.parse(fs.readFileSync(PACKAGE_PATH, 'utf8'));
  const lock = fs.existsSync(LOCK_PATH) ? JSON.parse(fs.readFileSync(LOCK_PATH, 'utf8')) : null;

  const old = manifest.version;
  const segs = old.split('.').map(Number);

  switch (part) {
    case 'major': segs[0]++; segs[1] = 0; segs[2] = 0; break;
    case 'minor': segs[1]++; segs[2] = 0; break;
    default:      segs[2]++; break;
  }

  const next = segs.join('.');
  manifest.version = next;
  pkg.version = next;

  fs.writeFileSync(MANIFEST_PATH, JSON.stringify(manifest, null, 2) + '\n', 'utf8');
  fs.writeFileSync(PACKAGE_PATH, JSON.stringify(pkg, null, 2) + '\n', 'utf8');
  if (lock) {
    lock.version = next;
    if (lock.packages?.['']) lock.packages[''].version = next;
    fs.writeFileSync(LOCK_PATH, JSON.stringify(lock, null, 2) + '\n', 'utf8');
  }

  console.log(`🔖 版本号 ${old} → ${next}  (${part})`);
  return next;
}

function shouldExclude(name) {
  return EXCLUDE_PATTERNS.some(p => name.includes(p));
}

/** 递归复制目录，跳过排除文件 */
function copyDir(src, dest) {
  let count = 0;
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    if (shouldExclude(entry.name)) continue;
    const s = path.join(src, entry.name);
    const d = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      count += copyDir(s, d);
    } else {
      fs.copyFileSync(s, d);
      count++;
    }
  }
  return count;
}

// ── commands ──

/**
 * build：bump 版本 → 清空 dist → 复制 src 到 dist/
 * 输出目录固定为 dist/，不带版本号子目录，方便直接加载调试。
 */
function build(options = {}) {
  const version = bumpVersion(options.bumpPart);
  console.log(`🔨 Build v${version}`);

  fs.rmSync(DIST_DIR, { recursive: true, force: true });
  const count = copyDir(SRC_DIR, DIST_DIR);
  console.log(`✅ 已输出 ${count} 个文件到 dist/`);
  return version;
}

/**
 * package：bump 版本 → 清空 dist → 复制 src 到 dist/ → 打带版本号的 zip
 */
function pack(options) {
  // 先确认工具可用，避免缺少 zip 时升版并清空已有产物。
  try {
    execFileSync('zip', ['-v'], { stdio: 'ignore' });
  } catch {
    console.error('❌ 系统未安装 zip 命令');
    process.exit(1);
  }

  const version = build(options);
  const zipName = `AutoRedirect-${version}.zip`;
  const zipPath = path.join(DIST_DIR, zipName);
  console.log(`📦 打包 ${zipName}...`);
  execFileSync('zip', ['-r', zipName, '.', '-x', 'AutoRedirect-*.zip'], { cwd: DIST_DIR, stdio: 'inherit' });

  if (!fs.existsSync(zipPath)) {
    console.error('❌ 打包失败');
    process.exit(1);
  }

  const size = (fs.statSync(zipPath).size / 1024).toFixed(1);
  console.log(`✅ ${zipName}  (${size} KB)`);
  console.log(`📍 ${zipPath}`);
}

// ── CLI ──

function main() {
  const args = process.argv.slice(2);
  const cmd = args.find(a => !a.startsWith('-')) || '';

  if (args.includes('--help') || args.includes('-h')) {
    console.log(`
AutoRedirect 构建工具

命令:
  node build.js              递增版本号，清空 dist/ 并复制 src/ 到 dist/
  node build.js package      完成上述构建并生成 dist/AutoRedirect-<version>.zip

选项:
  --patch     递增补丁版本 x.y.Z（默认）
  --minor     递增次版本 x.Y.0
  --major     递增主版本 X.0.0

npm scripts:
  npm run build              等同 node build.js
  npm run package            等同 node build.js package
  npm run pack               等同 npm run package
`);
    return;
  }

  console.log('🚀 AutoRedirect 构建工具');
  console.log('================================');

  const options = {};
  if (args.includes('--major')) options.bumpPart = 'major';
  else if (args.includes('--minor')) options.bumpPart = 'minor';

  if (cmd === 'package' || cmd === 'pack') {
    pack(options);
  } else {
    build(options);
  }
}

if (require.main === module) {
  main();
}

module.exports = { getVersion, bumpVersion, build, pack };
