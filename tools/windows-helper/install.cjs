'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { execFileSync } = require('node:child_process');
const { installation, verifiedHelper, sha256 } = require('../lib/windows-helper.cjs');

const target = 'x86_64-pc-windows-msvc';

function build() {
  const cargoHome = process.env.CARGO_HOME || path.join(os.homedir(), '.cargo');
  const paths = [path.dirname(__dirname), cargoHome];
  const flags = paths.map((folder, i) => '--remap-path-prefix=' + folder + '=/synk/' + ['src', 'cargo'][i]);
  flags.push('-Clink-arg=/Brepro');
  const targetDir = path.resolve(require('../lib/cargo-artifact.cjs').cargoBuildEnv().CARGO_TARGET_DIR);
  execFileSync('cargo', ['build', '--release', '--locked', '--target', target, '--target-dir', targetDir], {
    cwd: __dirname, stdio: 'inherit', windowsHide: true,
    env: { ...process.env, CARGO_ENCODED_RUSTFLAGS: flags.join('\x1f') },
  });
  return path.join(targetDir, target, 'release', 'synk-windows-helper.exe');
}

function install(args) {
  if (args.length && !(args.length === 2 && args[0] === '--from')) {
    throw new Error('사용법: node tools/windows-helper/install.cjs [--from <검증할 exe>]');
  }
  const { file, digest } = installation();
  try { return verifiedHelper(); } catch { /* Missing or damaged copy. */ }
  const candidate = args.length ? path.resolve(args[1]) : build();
  const bytes = fs.readFileSync(candidate);
  if (sha256(bytes) !== digest) throw new Error('빌드가 현재 배포 해시와 다릅니다. 같은 판의 실행 파일을 --from으로 지정하세요.');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const staging = file + '.' + randomUUID() + '.tmp';
  try {
    fs.writeFileSync(staging, bytes, { flag: 'wx' });
    try { fs.renameSync(staging, file); } catch (error) {
      // Another installer can finish first while a caller already has the EXE open.
      try { verifiedHelper(); } catch { throw error; }
    }
    return verifiedHelper();
  } finally {
    fs.rmSync(staging, { force: true });
  }
}

if (require.main === module) {
  try { console.log(install(process.argv.slice(2))); }
  catch (error) { console.error(error.message); process.exitCode = 1; }
}

module.exports = { build, install };
