'use strict';
// Windows MSVC release build, shared by both legacy build.ps1 entry points.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {createHash, randomUUID} = require('node:crypto');
const {execFileSync} = require('node:child_process');

const cwd = path.resolve(__dirname, '..');
const native = path.join(cwd, 'src', 'native');
const target = 'x86_64-pc-windows-msvc';
const out = path.resolve(process.env.CARGO_TARGET_DIR || path.join(os.tmpdir(), 'synk-cargo-target-w8a'));
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const check = process.argv.includes('--verify');
const options = {cwd, windowsHide: true};
const toolchain = execFileSync('rustc', ['-vV'], {...options, encoding: 'utf8'}).split(/\r?\n/);
if (process.platform !== 'win32' || process.arch !== 'x64' ||
    !toolchain.includes('release: 1.99.1') || !toolchain.includes('host: ' + target)) {
  throw Error('Build with Windows x64 Node and Rust 1.99.1 MSVC.');
}
const flags = ['-C', 'target-feature=+crt-static', '-C', 'link-arg=/Brepro',
  '-C', 'link-arg=/PDBALTPATH:%_PDB%', '--remap-path-prefix=' + cwd + '=desktop',
  '--remap-path-prefix=' + out + '=target'];
flags.push('--remap-path-prefix=' + (process.env.CARGO_HOME || path.join(os.homedir(), '.cargo')) + '=cargo');
execFileSync('cargo', ['build', '--workspace', '--release', '--locked', '--target', target], {
  ...options, stdio: 'inherit', env: {...process.env, CARGO_TARGET_DIR: out, CARGO_ENCODED_RUSTFLAGS: flags.join('\x1f')},
});

const artifacts = ['pc-audit', 'tray-memory'].map(name => {
  const dll = path.join(out, target, 'release', 'synk_' + name.replace('-', '_') + '.dll');
  const bytes = fs.readFileSync(dll);
  const base = path.join(native, name + '-win-x64');
  return {base, bytes, hash: digest(bytes)};
});
function verify() {
  for (const {base, hash} of artifacts) {
    if (digest(fs.readFileSync(base + '.node')) !== hash ||
        fs.readFileSync(base + '.sha256', 'utf8').trim() !== hash) {
      throw Error('Native release checksum mismatch for ' + path.basename(base));
    }
  }
  // Load in a short-lived process. Windows keeps loaded DLLs mapped until exit.
  execFileSync(process.execPath, ['-e', [
    "const assert = require('node:assert/strict');",
    "const pc = require('./src/pc-audit-native.cjs').verifyAndLoadNative();",
    "assert.equal(typeof pc.runAsync,'function');",
    "assert.equal(JSON.parse(pc.run(JSON.stringify({cmd:'cancel',cancelId:'build'}))).ok,true);",
    "const tray = require('./src/platform-tray-memory.cjs').loadNative();",
    "assert.equal(tray('cancel'),0);assert.equal(typeof tray.cardLocalFile,'function');",
  ].join('\n')], {...options, stdio: 'inherit', env: {...process.env, SYNK_DESKTOP_NATIVE: 'require', SYNK_PC_AUDIT_NATIVE: '1'}});
}

// Each rename is atomic on the destination volume. Publish pins last so
// readers fail closed during replacement. Restore prior bytes on any failure.
function publish() {
  const transaction = path.join(native, '.native-build.lock');
  const fd = fs.openSync(transaction, 'wx');
  const stage = '.' + randomUUID() + '.tmp';
  const changes = [];
  const placed = [];
  try {
    for (const ext of ['.node', '.sha256']) {
      for (const {base, bytes, hash} of artifacts) {
        const file = base + ext;
        const next = ext === '.node' ? bytes : Buffer.from(hash + '\n');
        const previous = fs.existsSync(file) ? fs.readFileSync(file) : null;
        if (previous?.equals(next)) continue;
        const temp = file + stage;
        changes.push({file, temp, previous});
        fs.writeFileSync(temp, next, {flag: 'wx', flush: true});
        if (!fs.readFileSync(temp).equals(next)) throw Error('Bad staged native release');
      }
    }
    for (const change of changes) {
      fs.renameSync(change.temp, change.file);
      placed.push(change);
    }
    verify();
  } catch (error) {
    for (const {file, temp, previous} of placed.reverse()) {
      if (previous) {
        fs.writeFileSync(temp, previous, {flag: 'wx', flush: true});
        fs.renameSync(temp, file);
      } else fs.unlinkSync(file);
    }
    throw error;
  } finally {
    fs.closeSync(fd);
    fs.unlinkSync(transaction);
    for (const {temp} of changes) fs.rmSync(temp, {force: true});
  }
}
if (check) verify();
else publish();
for (const {base, hash} of artifacts) console.log(path.basename(base) + '.node', hash);
