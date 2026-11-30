'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { execFileSync } = require('node:child_process');
const { sha256 } = require('../lib/windows-helper.cjs');
const { installation, verifiedHelper, sourceFiles } = require('./batch.cjs');
const release = require('./release.json');

function build(folder, compiler = 'go') {
  if (/[\\/]/.test(compiler)) compiler = path.resolve(compiler);
  // Normalize checkout paths and CRLF so a clean Windows checkout produces the pinned binary.
  for (const name of sourceFiles()) {
    const source = fs.readFileSync(path.join(__dirname, name), 'utf8');
    fs.writeFileSync(path.join(folder, name), source.replace(/\r\n/g, '\n'), { flag: 'wx' });
  }
  const options = {
    cwd: folder, windowsHide: true, encoding: 'utf8',
    env: { ...process.env, GOENV: 'off', GOTOOLCHAIN: 'local', GOWORK: 'off', GOPROXY: 'off', GOFLAGS: '',
      GOOS: 'windows', GOARCH: 'amd64', GOAMD64: 'v1', CGO_ENABLED: '0', GOEXPERIMENT: '' },
  };
  if (execFileSync(compiler, ['env', 'GOVERSION'], options).trim() !== release.goVersion) {
    throw new Error('필요한 Go 버전은 ' + release.goVersion + '입니다.');
  }
  const candidate = path.join(folder, 'tmp-scan.exe');
  execFileSync(compiler, ['build', '-trimpath', '-buildvcs=false', '-ldflags=-buildid=', '-o', candidate, '.'], options);
  return candidate;
}

function install(args) {
  if (args.length && !(args.length === 2 && ['--from', '--go'].includes(args[0]) && args[1])) {
    throw new Error('사용법: node tools/tmp-scan-go/install.cjs [--from <exe> | --go <go.exe>]');
  }
  const { file, digest } = installation();
  let existing;
  try { existing = verifiedHelper(); } catch { /* Check the source before installing. */ }
  const { verifyInstalled } = require('./verify-installed.cjs');
  if (existing) {
    verifyInstalled();
    return existing;
  }
  const buildFolder = args[0] === '--from' ? null : fs.mkdtempSync(path.join(os.tmpdir(), 'synk-tmp-scan-build-'));
  const staging = file + '.' + randomUUID() + '.stage.exe';
  try {
    const candidate = buildFolder ? build(buildFolder, args[1] || 'go') : path.resolve(args[1]);
    const bytes = fs.readFileSync(candidate);
    if (sha256(bytes) !== digest) throw new Error('실행 파일이 현재 배포 해시와 다릅니다.');
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(staging, bytes, { flag: 'wx' });
    verifyInstalled(staging);
    try { fs.renameSync(staging, file); } catch (error) {
      // Windows may deny the rename while another installer has already installed and opened the same verified build.
      try { verifiedHelper(); } catch { throw error; }
    }
    return verifiedHelper();
  } finally {
    fs.rmSync(staging, { force: true });
    if (buildFolder) fs.rmSync(buildFolder, { recursive: true, force: true });
  }
}

if (require.main === module) {
  try {
    console.log(install(process.argv.slice(2)));
  }
  catch (error) { console.error(error.message); process.exitCode = 1; }
}
module.exports = { build, install };
