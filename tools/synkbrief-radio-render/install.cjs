#!/usr/bin/env node
'use strict';
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { cargoBuildEnv, releasePath, cargoExecutable } = require('../lib/cargo-artifact.cjs');

const name = 'synk-radio-render';
const BIN_NAME = name + (process.platform === 'win32' ? '.exe' : '');
function defaultInstallDir() {
  if (process.env.SYNK_RADIO_RENDER_DIR) return path.resolve(process.env.SYNK_RADIO_RENDER_DIR);
  return process.platform === 'win32'
    ? path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'), 'SYNK', 'synkbrief-radio-render')
    : path.join(process.env.XDG_DATA_HOME || path.join(os.homedir(), '.local', 'share'), 'synk', 'synkbrief-radio-render');
}
const defaultInstallPath = () => path.join(defaultInstallDir(), BIN_NAME);
function install({ noBuild, destDir = defaultInstallDir() } = {}) {
  let built = releasePath(__dirname, BIN_NAME);
  if (!noBuild || !fs.existsSync(built)) {
    const result = spawnSync('cargo', ['build', '--release', '--locked', '--message-format=json', '--manifest-path', path.join(__dirname, 'Cargo.toml')], {
      env: cargoBuildEnv(), stdio: ['ignore', 'pipe', 'inherit'], encoding: 'utf8', windowsHide: true, maxBuffer: 32 << 20,
    });
    if (result.error || result.status) throw result.error || Error('cargo build 실패');
    built = cargoExecutable(result.stdout, name);
  }
  fs.mkdirSync(destDir, { recursive: true });
  const dest = path.join(destDir, BIN_NAME);
  const tmp = dest + '.' + process.pid + '.tmp' + path.extname(dest);
  try {
    fs.copyFileSync(built, tmp);
    if (process.platform !== 'win32') fs.chmodSync(tmp, 0o755);
    const check = spawnSync(tmp, ['--dsp-info'], { encoding: 'utf8', windowsHide: true });
    if (check.status !== 0 || JSON.parse(check.stdout).engine !== 'rust') throw check.error || Error('DSP 확인 실패');
    fs.renameSync(tmp, dest);
    return { dest, sizeBytes: fs.statSync(dest).size };
  } finally { fs.rmSync(tmp, { force: true }); }
}
if (require.main === module) console.log('설치 완료', install({ noBuild: process.argv.includes('--no-build') }).dest);
module.exports = { install, defaultInstallDir, defaultInstallPath, BIN_NAME };
