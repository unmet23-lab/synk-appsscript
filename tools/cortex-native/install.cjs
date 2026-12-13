#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { execFileSync, spawnSync } = require('node:child_process');
const { randomUUID } = require('node:crypto');
const { cargoExecutable, cargoBuildEnv } = require('../lib/cargo-artifact.cjs');
const { assertNoSymlinkChain, readJsonSafeSync, sha256Hex, sha256FileSync, writeFileAtomicSync, writeJsonAtomicSync } = require('../lib/cortex-common.cjs');
const { defaultNativeBinDir, hashedBinaryName, platformKey, pruneOldNativeBinaries, verifyPinnedBinary } = require('../lib/cortex-native-bridge.cjs');

const manifest = path.resolve(__dirname, '..', 'Cargo.toml');
const indexDigest = path.join(__dirname, 'solio-index.sha256');
const pinsPath = path.join(__dirname, 'pins.json');
const options = { encoding: 'utf8', windowsHide: true, maxBuffer: 64 * 1024 * 1024 };

function build() {
  const env = cargoBuildEnv();
  if (process.platform === 'win32') {
    const home = env.CARGO_HOME || path.join(os.homedir(), '.cargo');
    env.CARGO_ENCODED_RUSTFLAGS = [
      '--remap-path-prefix=' + path.dirname(manifest) + '=/synk/src',
      '--remap-path-prefix=' + home + '=/synk/cargo',
      '-Clink-arg=/Brepro',
    ].join('\x1f');
  }
  const stdout = execFileSync('cargo', [
    'build', '--release', '--locked', '-p', 'cortex-cli', '--manifest-path', manifest, '--message-format=json',
  ], { ...options, env, stdio: ['ignore', 'pipe', 'inherit'] });
  return cargoExecutable(stdout, 'synk-cortex');
}

// Seal extraction data separately from the binary. The CLI accepts the local
// sidecar only if its full SHA-256 matches the value baked into that build.
function prepareIndex(candidate, update) {
  const request = {
    requestId: randomUUID(), workspaceRoot: path.resolve(__dirname, '..', '..'),
    cmd: 'solio-index', timeoutMs: 60_000, payload: {},
  };
  const reply = JSON.parse(execFileSync(candidate, [request.cmd, '--stdio-json'], {
    ...options, input: JSON.stringify(request) + '\n', timeout: request.timeoutMs,
  }));
  if (reply.requestId !== request.requestId || !reply.ok || !reply.result?.rows) throw Error('CORTEX_INDEX_INVALID');
  const rows = Buffer.from(reply.result.rows);
  const digest = sha256Hex(rows);
  if (fs.readFileSync(indexDigest, 'utf8').trim() !== digest) {
    if (!update) return { candidate };
    writeFileAtomicSync(indexDigest, digest + '\n', { rootDir: __dirname, mode: 0o644 });
    candidate = build();
  }
  return { candidate, rows };
}

function installIndex(file, rows) {
  const refs = file.replace(/\.exe$/, '') + '.refs';
  const rootDir = path.dirname(file);
  assertNoSymlinkChain(rootDir, refs);
  const digest = fs.readFileSync(indexDigest, 'utf8').trim();
  if (fs.existsSync(refs) && sha256FileSync(refs) === digest) return;
  if (!rows) return;
  writeFileAtomicSync(refs, rows, { rootDir });
  if (sha256FileSync(refs) !== digest) throw Error('CORTEX_INDEX_HASH_MISMATCH');
}

function smoke(file) {
  const version = execFileSync(file, ['--version'], { ...options, timeout: 10_000 }).trim();
  if (!/^synk-cortex \d+\.\d+\.\d+$/.test(version)) throw Error('CORTEX_VERSION_INVALID');
  const request = {
    requestId: randomUUID(), workspaceRoot: __dirname, cmd: 'solio-isolation',
    timeoutMs: 10_000, payload: { skipSource: true, bundlePaths: [pinsPath] },
  };
  const frame = JSON.parse(execFileSync(file, [request.cmd, '--stdio-json'], {
    ...options, input: JSON.stringify(request) + '\n', timeout: request.timeoutMs,
  }));
  if (frame.requestId !== request.requestId || frame.meta?.engine !== 'rust' || frame.meta.protocolVersion !== 1 ||
      !frame.ok || frame.exitCode !== 0 || !frame.result?.ok || frame.result.scannedBundleEntries !== 1) {
    throw Error('CORTEX_SMOKE_FAILED');
  }
  // Exercise the installed parse index as well as the protocol ping. A dirty
  // checkout may have real violations, which must be reported as exit 2.
  const root = path.resolve(__dirname, '..', '..');
  if (fs.existsSync(path.join(root, '.git'))) {
    const scan = { ...request, requestId: randomUUID(), workspaceRoot: root, timeoutMs: 60_000, payload: {} };
    const child = spawnSync(file, [scan.cmd, '--stdio-json'], {
      ...options, input: JSON.stringify(scan) + '\n', timeout: scan.timeoutMs,
    });
    if (child.error) throw child.error;
    const report = JSON.parse(child.stdout);
    if (report.requestId !== scan.requestId || report.meta?.engine !== 'rust' || report.meta.protocolVersion !== 1 ||
        !Array.isArray(report.result?.violations) || report.ok !== !report.result.violations.length ||
        child.status !== (report.ok ? 0 : 2) || child.status !== report.exitCode ||
        report.result.code !== child.status || !(report.result.scannedSourceFiles > 0)) {
      throw Error('CORTEX_SOURCE_SMOKE_FAILED');
    }
  }
  return version;
}

function prune(binDir) {
  const activeHashes = [];
  try {
    const output = execFileSync('git', ['worktree', 'list', '--porcelain', '-z'], { ...options, cwd: __dirname });
    for (const field of output.split('\0')) {
      if (!field.startsWith('worktree ')) continue;
      const name = path.join(field.slice(9), 'tools', 'cortex-native', 'pins.json');
      if (!fs.lstatSync(name, { throwIfNoEntry: false })) continue;
      for (const pin of Object.values(readJsonSafeSync(name).binaries)) {
        if (pin !== null) {
          if (!/^[a-f0-9]{64}$/i.test(pin.sha256)) throw Error('PIN_INVALID');
          activeHashes.push(pin.sha256);
        }
      }
    }
  } catch {
    // If a worktree cannot be inspected, keep all installed versions.
    return pruneOldNativeBinaries({ binDir, keepLatest: Number.MAX_SAFE_INTEGER });
  }
  return pruneOldNativeBinaries({ binDir, activeHashes });
}

function install(args = []) {
  const update = args.length === 1 && args[0] === '--update-pins';
  if (args.length && !update) throw Error('node tools/cortex-native/install.cjs [--update-pins]');
  const key = platformKey();
  const pins = readJsonSafeSync(pinsPath);
  if (pins.schema !== 'synk-cortex-native-pins/v1' || pins.protocolVersion !== 1 || !Object.hasOwn(pins.binaries, key)) {
    throw Error('CORTEX_UNSUPPORTED_PLATFORM_OR_PINS');
  }
  const binDir = path.resolve(defaultNativeBinDir());
  if (!update) {
    const existing = verifyPinnedBinary({ binDir });
    if (existing.available) {
      const refs = existing.binPath.replace(/\.exe$/, '') + '.refs';
      assertNoSymlinkChain(binDir, refs);
      if (!fs.existsSync(refs) || sha256FileSync(refs) !== fs.readFileSync(indexDigest, 'utf8').trim()) {
        installIndex(existing.binPath, prepareIndex(existing.binPath, false).rows);
      }
      return { file: existing.binPath, version: smoke(existing.binPath), prune: prune(binDir) };
    }
  }
  const { candidate, rows } = prepareIndex(build(), update);
  const bytes = fs.readFileSync(candidate);
  const pin = { sha256: sha256Hex(bytes), size: bytes.length };
  if (!update && (pins.binaries[key]?.sha256 !== pin.sha256 || pins.binaries[key]?.size !== pin.size)) {
    throw Error('CORTEX_BUILD_NOT_PINNED');
  }
  const file = path.join(binDir, hashedBinaryName(pin.sha256));
  assertNoSymlinkChain(binDir, file);
  fs.mkdirSync(binDir, { recursive: true });
  if (!fs.existsSync(file) || sha256FileSync(file) !== pin.sha256) {
    writeFileAtomicSync(file, bytes, { rootDir: binDir, mode: 0o755 });
  }
  if (fs.statSync(file).size !== pin.size || sha256FileSync(file) !== pin.sha256) throw Error('CORTEX_INSTALL_HASH_MISMATCH');
  installIndex(file, rows);
  const version = smoke(file);
  if (update) {
    pins.binaries[key] = pin;
    writeJsonAtomicSync(pinsPath, pins, { rootDir: __dirname, mode: 0o644 });
  }
  const verified = verifyPinnedBinary({ binDir });
  if (!verified.available || verified.sha256 !== pin.sha256) throw Error('CORTEX_PIN_VERIFICATION_FAILED');
  return { file, version, ...pin, prune: prune(binDir) };
}

if (require.main === module) {
  try { console.log(JSON.stringify(install(process.argv.slice(2)))); }
  catch (error) { console.error(error.message); process.exitCode = 1; }
}
module.exports = { build, install };
