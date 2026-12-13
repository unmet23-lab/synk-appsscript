#!/usr/bin/env node
'use strict';
/**
 * synk-media-gate.exe 릴리스 빌드 & %LOCALAPPDATA%\SYNK\media-gate-rs\ 원자 설치기.
 *
 * 사용:
 *   node tools/media-gate-rs/install.cjs [--no-build]
 */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const { cargoExecutable, releasePath, cargoBuildEnv } = require('../lib/cargo-artifact.cjs');
const CRATE_DIR = __dirname;
const REPO_ROOT = path.resolve(CRATE_DIR, '..', '..');
const BIN_NAME = process.platform === 'win32' ? 'synk-media-gate.exe' : 'synk-media-gate';

function defaultInstallDir() {
  if (process.env.SYNK_MEDIA_GATE_DIR) return path.resolve(process.env.SYNK_MEDIA_GATE_DIR);
  if (process.platform === 'win32') {
    const base = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
    return path.join(base, 'SYNK', 'media-gate-rs');
  }
  const xdg = process.env.XDG_DATA_HOME || path.join(os.homedir(), '.local', 'share');
  return path.join(xdg, 'synk', 'media-gate-rs');
}

function defaultInstallPath() {
  return path.join(defaultInstallDir(), BIN_NAME);
}

function buildEnv() {
  const localCargoBin = path.join(REPO_ROOT, '.tmp', 'text-compare-rust-toolchain', 'cargo', 'bin');
  const env = cargoBuildEnv();
  if (fs.existsSync(localCargoBin)) {
    const sep = process.platform === 'win32' ? ';' : ':';
    env.PATH = `${localCargoBin}${sep}${env.PATH || ''}`;
  }
  return env;
}

function install(opts = {}) {
  const skipBuild = Boolean(opts.noBuild);
  let built = releasePath(CRATE_DIR, BIN_NAME);
  if (!skipBuild || !fs.existsSync(built)) {
    const r = spawnSync('cargo', ['build', '--release', '--locked', '--message-format=json', '--manifest-path', path.join(CRATE_DIR, 'Cargo.toml')], {
      env: buildEnv(),
      encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'], maxBuffer: 32 * 1024 * 1024,
      windowsHide: true,
    });
    if (r.error) throw new Error(`cargo 실행 실패: ${r.error.message}`);
    if (r.status !== 0) throw new Error(`cargo build --release 실패 (종료 ${r.status})`);
    built = cargoExecutable(r.stdout, 'synk-media-gate');
  }
  if (!fs.existsSync(built)) throw new Error(`빌드 산출물이 없다: ${built}`);

  const destDir = opts.destDir ? path.resolve(opts.destDir) : defaultInstallDir();
  fs.mkdirSync(destDir, { recursive: true });
  const dest = path.join(destDir, BIN_NAME);
  const tmp = path.join(destDir, `${BIN_NAME}.tmp-${process.pid}-${Date.now()}`);
  try {
    fs.copyFileSync(built, tmp);
    if (process.platform !== 'win32') fs.chmodSync(tmp, 0o755);
    fs.renameSync(tmp, dest);
  } finally {
    if (fs.existsSync(tmp)) {
      try { fs.unlinkSync(tmp); } catch { /* 무해 */ }
    }
  }

  const check = spawnSync(dest, ['--simd-info'], { encoding: 'utf8', windowsHide: true });
  if (check.status !== 0) {
    throw new Error(`설치 확인 실패(--simd-info 종료 ${check.status}): ${String(check.stderr || '').trim()}`);
  }
  const info = JSON.parse(String(check.stdout || '{}').trim());
  for (const cmd of ['prepublish-single-pass', 'post-receive-check', 'stream-sha256']) {
    if (!info.extensions?.includes(cmd)) throw Error('설치한 실행 파일에 ' + cmd + ' 명령이 없습니다.');
  }
  return { dest, sizeBytes: fs.statSync(dest).size, info };
}

if (require.main === module) {
  const noBuild = process.argv.includes('--no-build');
  try {
    const res = install({ noBuild });
    console.log(`설치 완료: ${res.dest} (${(res.sizeBytes / 1024).toFixed(1)} KiB, SIMD=${res.info.simd})`);
  } catch (e) {
    console.error(`설치 실패: ${e.message}`);
    process.exitCode = 1;
  }
}

module.exports = { install, defaultInstallDir, defaultInstallPath, BIN_NAME };
