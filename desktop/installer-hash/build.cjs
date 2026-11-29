'use strict';
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');

// Run from this crate so Cargo and rustc use the same selected toolchain.
const crate = __dirname;
const output = path.resolve(crate, '../src/native');
const manifest = path.join(crate, 'Cargo.toml');
const write = process.argv[2] === '--write';
if (process.argv.length !== 3 || (!write && process.argv[2] !== '--check')) {
  throw Error('Use --check or --write');
}
const run = (tool, args, options) => execFileSync(tool, args, { cwd: crate, encoding: 'utf8', ...options });
const sysroot = run(process.env.RUSTC || 'rustc', ['--print', 'sysroot']).trim();
const compiler = fs.realpathSync(path.join(sysroot, 'bin', process.platform === 'win32' ? 'rustc.exe' : 'rustc'));
if (!run(compiler, ['--version']).startsWith('rustc 1.99.1 ')) throw Error('Build with rustc 1.99.1');
const cargoEnv = { ...process.env, RUSTC: compiler, RUSTC_WRAPPER: '', RUSTC_WORKSPACE_WRAPPER: '' };
const metadata = JSON.parse(run('cargo', ['metadata', '--locked', '--format-version=1', '--manifest-path', manifest], { env: cargoEnv }));
const runtimeNotice = fs.readFileSync(path.join(crate, 'rust-runtime-LICENSE.txt'), 'utf8').replace(/\r\n/g, '\n').trimEnd();
const dependencyNotices = metadata.packages.filter(p => p.source).sort((a, b) => a.name.localeCompare(b.name, 'en')).map(p => {
  const dir = path.dirname(p.manifest_path);
  const license = fs.existsSync(path.join(dir, 'LICENSE-MIT')) ? 'LICENSE-MIT' : 'LICENSE';
  const body = fs.readFileSync(path.join(dir, license), 'utf8').replace(/\r\n/g, '\n').trimEnd();
  return p.name + ' ' + p.version + '\n\n' + body;
});
const notices = [runtimeNotice, ...dependencyNotices].join('\n\n') + '\n';

function publish(name, bytes) {
  const file = path.join(output, name);
  if (write) fs.writeFileSync(file, bytes);
  else {
    const existing = name.endsWith('.txt')
      ? Buffer.from(fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n')) : fs.readFileSync(file);
    if (!existing.equals(bytes)) throw Error('Build differs from ' + file);
  }
}

const tempRoot = fs.realpathSync(os.tmpdir());
const target = fs.mkdtempSync(path.join(tempRoot, 'solio-installer-hash-build-'));
try {
  run('cargo', ['build', '--locked', '--release', '--manifest-path', manifest, '--target-dir', target,
    '--target', 'wasm32-unknown-unknown'], { stdio: 'inherit', env: cargoEnv });
  const wasm = fs.readFileSync(path.join(target, 'wasm32-unknown-unknown/release/solio_install_blake2b.wasm'));
  publish('solio-install-blake2b.wasm', wasm);
  publish('solio-install-blake2b-LICENSE.txt', Buffer.from(notices));
  console.log(crypto.createHash('sha256').update(wasm).digest('hex'), wasm.length + ' bytes');
} finally {
  const canonical = fs.realpathSync(target);
  if (canonical === target && path.dirname(canonical) === tempRoot) fs.rmSync(canonical, { recursive: true, force: true });
}
