'use strict';

const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');
const {execFileSync} = require('node:child_process');

const key = process.platform + '-' + process.arch;
const win = process.platform === 'win32';
const exe = 'synk-company-dr' + (win ? '.exe' : '');
const home = process.env.SYNK_COMPANY_DR_HOME || (win ? path.join(process.env.LOCALAPPDATA, 'SYNK', 'company-dr')
  : process.getuid() === 0 ? '/opt/synk/company-dr' : path.join(os.homedir(), '.local/share/synk/company-dr'));
const file = path.join(__dirname, 'pins.json');
const sha = bytes => crypto.createHash('sha256').update(bytes).digest('hex');

function publish(dest, bytes, mode) {
  const tmp = dest + '.' + crypto.randomUUID();
  fs.writeFileSync(tmp, bytes, {flag:'wx', mode});
  try {
    fs.chmodSync(tmp, mode);
    fs.renameSync(tmp, dest);
  } finally {
    fs.rmSync(tmp, {force:true});
  }
}

function sourceHash() {
  const hash = crypto.createHash('sha256');
  const sources = fs.readdirSync(path.join(__dirname, 'src'), {recursive:true})
    .filter(name => name.endsWith('.rs')).map(name => 'src/' + name.split(path.sep).join('/')).sort();
  for (const name of ['Cargo.toml', 'Cargo.lock', ...sources]) {
    const text = fs.readFileSync(path.join(__dirname, name), 'utf8');
    hash.update(Buffer.from(text.replace(/\r\n/g, '\n'), 'utf8'));
  }
  return hash.digest('hex');
}

function cargoRemap(cargoHome = process.env.CARGO_HOME) {
  return '--remap-path-prefix=' + path.resolve(cargoHome || path.join(os.homedir(), '.cargo')) + '=/cargo';
}

function install(update) {
  const sourceSha256 = sourceHash();
  const target = path.resolve(process.env.CARGO_TARGET_DIR || path.join(os.tmpdir(), 'synk-cargo-target-w7b'));
  const flags = ['--remap-path-prefix=' + __dirname + '=/company-dr', cargoRemap()];
  const args = ['build', '--locked', '--release'];
  let out = target;
  if (win) flags.push('-Clink-arg=/Brepro');
  if (process.platform === 'linux') {
    const host = execFileSync('rustc', ['-vV'], {encoding:'utf8'}).match(/^host: (\S+)$/m)[1];
    args.push('--target', host);
    flags.push('-Ctarget-feature=+crt-static');
    out = path.join(target, host);
  }
  execFileSync('cargo', args, {cwd:__dirname, stdio:'inherit', windowsHide:true,
    env:{...process.env, CARGO_TARGET_DIR:target, CARGO_ENCODED_RUSTFLAGS:flags.join('\x1f')}});
  const bytes = fs.readFileSync(path.join(out, 'release', exe));
  const digest = sha(bytes);
  const pins = update && !fs.existsSync(file) ? {version:1, targets:{}} : JSON.parse(fs.readFileSync(file, 'utf8'));
  if (pins.version !== 1) throw Error('COMPANY_DR_PIN_VERSION');
  if (sourceSha256 !== sourceHash()) throw Error('COMPANY_DR_SOURCE_CHANGED');
  if (update) pins.targets[key] = {sha256:digest, bytes:bytes.length, sourceSha256};
  const expected = pins.targets[key];
  if (expected?.sourceSha256 !== sourceSha256 || expected.sha256 !== digest || expected.bytes !== bytes.length) throw Error('COMPANY_DR_PIN_MISMATCH');

  const dir = path.join(home, digest);
  fs.mkdirSync(dir, {recursive:true, mode:0o755});
  for (const folder of [home, dir]) {
    const info = fs.lstatSync(folder);
    if (!info.isDirectory() || (!win && (info.uid !== process.getuid() || (info.mode & 0o022)))) {
      throw Error('COMPANY_DR_INSTALL_DIRECTORY');
    }
  }
  // The DB-owner process needs traverse permission even with root's 077 umask.
  if (home === '/opt/synk/company-dr') {
    fs.chmodSync(home, 0o755);
    fs.chmodSync(dir, 0o755);
  }
  const installed = path.join(dir, exe);
  if (!fs.existsSync(installed)) publish(installed, bytes, 0o755);
  if (!fs.lstatSync(installed).isFile() || sha(fs.readFileSync(installed)) !== digest) {
    throw Error('COMPANY_DR_INSTALLED_HASH_MISMATCH');
  }
  const data = JSON.stringify(pins, null, 2) + '\n';
  if (update) publish(file, data, 0o644);
  // Recovery scripts can be shipped alone, and scan.cjs sends Python via stdin.
  publish(path.join(home, 'bridge.py'), fs.readFileSync(path.join(__dirname, 'bridge.py')), 0o644);
  publish(path.join(home, 'pins.json'), data, 0o644);
  return {target:key, binary:installed, sha256:digest, bytes:bytes.length, sourceSha256};
}

if (require.main === module) {
  const args = process.argv.slice(2);
  if (args.length > 1 || (args.length && args[0] !== '--update-pins')) throw Error('USAGE');
  console.log(JSON.stringify(install(args.length === 1)));
}
module.exports = {home, key, exe, cargoRemap, sourceHash};
