'use strict';

const fs = require('node:fs');
const path = require('node:path');

function cargoBuildEnv(env = process.env) {
  const target = env.CARGO_TARGET_DIR || path.resolve(__dirname, '..', '..', '.tmp', 'cortex-cargo-target');
  return { ...env, CARGO_TARGET_DIR: target };
}

function releasePath(crate, file) {
  const candidates = [
    path.resolve(cargoBuildEnv().CARGO_TARGET_DIR),
    path.resolve(crate, '..', 'target'), path.resolve(crate, 'target'),
  ].filter(Boolean).map(dir => path.join(dir, process.env.CARGO_BUILD_TARGET || '', 'release', file));
  return candidates.find(p => fs.existsSync(p)) || candidates[0];
}

function cargoExecutable(stdout, name) {
  const paths = new Set();
  for (const line of stdout.split(/\r?\n/)) {
    if (!line.trim()) continue;
    const message = JSON.parse(line);
    if (message.reason === 'compiler-artifact' && message.target?.name === name && message.executable) {
      paths.add(message.executable);
    }
  }
  if (paths.size !== 1) throw new Error('Cargo 실행 파일을 하나로 확인하지 못했습니다. ' + name);
  return [...paths][0];
}

module.exports = { releasePath, cargoExecutable, cargoBuildEnv };
