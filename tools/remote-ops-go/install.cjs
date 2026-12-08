#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createHash, randomUUID } = require('node:crypto');
const { execFileSync } = require('node:child_process');
const { performance } = require('node:perf_hooks');

const REPO = path.resolve(__dirname, '..', '..');
const BINARY_NAME = process.platform === 'win32' ? 'synk-remote-ops.exe' : 'synk-remote-ops';
const SCHEMA = 'synk-remote-ops-go/v1';

const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');

function sourceFiles() {
  return [
    'go.mod',
    ...fs.readdirSync(__dirname)
      .filter((name) => name.endsWith('.go') && !name.endsWith('_test.go'))
      .sort(),
  ];
}

function sourceDigest() {
  const hash = createHash('sha256');
  for (const name of sourceFiles()) {
    hash.update(name + '\0');
    hash.update(fs.readFileSync(path.join(__dirname, name), 'utf8').replace(/\r\n/g, '\n'));
    hash.update('\0');
  }
  return hash.digest('hex');
}

function defaultInstallDir() {
  if (process.env.SYNK_REMOTE_OPS_GO_DIR) {
    return path.resolve(process.env.SYNK_REMOTE_OPS_GO_DIR);
  }
  if (process.platform === 'win32') {
    const local = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
    return path.join(local, 'SYNK', 'remote-ops-go');
  }
  return path.join(os.homedir(), '.local', 'share', 'synk', 'remote-ops-go');
}

function findGo(explicit) {
  if (explicit) {
    return /[\\/]/.test(explicit) ? path.resolve(explicit) : explicit;
  }
  const portable = path.join(REPO, '.tmp', 'go-toolchain', 'go', 'bin', process.platform === 'win32' ? 'go.exe' : 'go');
  if (fs.existsSync(portable)) return portable;
  return 'go';
}

function stageSources(folder) {
  for (const name of sourceFiles()) {
    const source = fs.readFileSync(path.join(__dirname, name), 'utf8').replace(/\r\n/g, '\n');
    fs.writeFileSync(path.join(folder, name), source, { flag: 'wx' });
  }
}

function makeBuildEnv(goos, goarch) {
  return {
    ...process.env,
    GOENV: 'off',
    GOTOOLCHAIN: 'local',
    GOWORK: 'off',
    GOPROXY: 'off',
    GOFLAGS: '',
    CGO_ENABLED: '0',
    GOEXPERIMENT: '',
    GOOS: goos,
    GOARCH: goarch,
    ...(goarch === 'amd64' ? { GOAMD64: 'v1' } : {}),
  };
}

function buildTarget({ compiler, goos, goarch, outFile, workDir }) {
  const options = {
    cwd: workDir,
    windowsHide: true,
    encoding: 'utf8',
    env: makeBuildEnv(goos, goarch),
  };
  const goVersion = execFileSync(compiler, ['env', 'GOVERSION'], options).trim();
  fs.mkdirSync(path.dirname(outFile), { recursive: true });
  const t0 = performance.now();
  execFileSync(
    compiler,
    ['build', '-trimpath', '-buildvcs=false', '-ldflags=-s -w -buildid=', '-o', outFile, '.'],
    options,
  );
  const buildMs = Math.round((performance.now() - t0) * 100) / 100;
  const bytes = fs.readFileSync(outFile);
  return {
    os: goos,
    arch: goarch,
    outFile,
    goVersion,
    bytes: bytes.length,
    sha256: sha256(bytes),
    buildMs,
  };
}

function verifyHostBinary(exePath, expectedOs = process.platform === 'win32' ? 'windows' : process.platform, expectedArch = process.arch === 'x64' ? 'amd64' : process.arch === 'arm64' ? 'arm64' : process.arch) {
  const out = execFileSync(exePath, ['version'], {
    encoding: 'utf8',
    windowsHide: true,
    timeout: 15_000,
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  const parsed = JSON.parse(out);
  if (!parsed || parsed.ok !== true || parsed.os !== expectedOs || parsed.arch !== expectedArch) {
    throw new Error(`${expectedOs}/${expectedArch} 바이너리 version 자가 점검에 실패했습니다.`);
  }
  return parsed;
}

function verifyWindowsBinary(exePath) {
  return verifyHostBinary(exePath, 'windows', 'amd64');
}

function verifyLinuxElf(binPath) {
  const fd = fs.openSync(binPath, 'r');
  try {
    const hdr = Buffer.alloc(20);
    const n = fs.readSync(fd, hdr, 0, hdr.length, 0);
    // ELF magic (7f 45 4c 46), 64-bit class (02), little-endian (01), x86-64 machine (3e 00 at offset 18)
    if (n < 20 || hdr[0] !== 0x7f || hdr[1] !== 0x45 || hdr[2] !== 0x4c || hdr[3] !== 0x46 || hdr[4] !== 2 || hdr[18] !== 0x3e) {
      throw new Error('Linux amd64 ELF 헤더 검증에 실패했습니다.');
    }
  } finally {
    fs.closeSync(fd);
  }
}

function atomicWriteJson(filePath, obj) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const tmp = `${filePath}.${process.pid}.${randomUUID()}.tmp`;
  try {
    fs.writeFileSync(tmp, JSON.stringify(obj, null, 2) + '\n', { flag: 'wx' });
    fs.renameSync(tmp, filePath);
  } finally {
    fs.rmSync(tmp, { force: true });
  }
}

function parseArgs(argv) {
  const opts = { go: null, installDir: null, skipLinux: false, linuxOut: null, json: false };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--go' && argv[i + 1]) { opts.go = argv[++i]; continue; }
    if (a === '--install-dir' && argv[i + 1]) { opts.installDir = path.resolve(argv[++i]); continue; }
    if (a === '--linux-out' && argv[i + 1]) { opts.linuxOut = path.resolve(argv[++i]); continue; }
    if (a === '--skip-linux') { opts.skipLinux = true; continue; }
    if (a === '--json') { opts.json = true; continue; }
    throw new Error('사용법: node tools/remote-ops-go/install.cjs [--go <go.exe>] [--install-dir <dir>] [--linux-out <file>] [--skip-linux] [--json]');
  }
  return opts;
}

function install(opts = {}) {
  const compiler = findGo(opts.go);
  const installDir = opts.installDir || defaultInstallDir();
  const targetExe = path.join(installDir, BINARY_NAME);
  const metaFile = path.join(installDir, 'installed.json');
  const srcSha = sourceDigest();
  const hostOs = process.platform === 'win32' ? 'windows' : process.platform;
  const hostArch = process.arch === 'x64' ? 'amd64' : process.arch === 'arm64' ? 'arm64' : process.arch;
  if (hostOs !== 'windows' && opts.skipLinux) {
    throw new Error('Linux 호스트 설치에서는 --skip-linux를 사용할 수 없습니다.');
  }

  const buildFolder = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-remote-ops-build-'));
  const staging = `${targetExe}.${process.pid}.${randomUUID()}.stage${hostOs === 'windows' ? '.exe' : ''}`;
  try {
    stageSources(buildFolder);

    const winOut = path.join(buildFolder, 'synk-remote-ops.exe');
    const winBuild = buildTarget({ compiler, goos: 'windows', goarch: 'amd64', outFile: winOut, workDir: buildFolder });
    if (hostOs === 'windows') {
      verifyWindowsBinary(winOut);
    }

    let linuxBuild = null;
    let hostBuild = winBuild;
    let hostOut = winOut;
    if (!opts.skipLinux) {
      const linuxOut = opts.linuxOut || (
        hostOs === 'linux'
          ? path.join(buildFolder, 'synk-remote-ops-linux-amd64')
          : path.join(REPO, '.tmp', 'remote-ops-go-linux', 'synk-remote-ops-linux-amd64')
      );
      const res = buildTarget({ compiler, goos: 'linux', goarch: 'amd64', outFile: linuxOut, workDir: buildFolder });
      verifyLinuxElf(linuxOut);
      linuxBuild = {
        os: res.os,
        arch: res.arch,
        path: linuxOut,
        bytes: res.bytes,
        sha256: res.sha256,
        buildMs: res.buildMs,
      };
      if (hostOs === 'linux' && hostArch === 'amd64') {
        hostBuild = res;
        hostOut = linuxOut;
      }
    }
    if (hostOs !== 'windows' && !(hostOs === 'linux' && hostArch === 'amd64')) {
      hostOut = path.join(buildFolder, `synk-remote-ops-${hostOs}-${hostArch}`);
      hostBuild = buildTarget({ compiler, goos: hostOs, goarch: hostArch, outFile: hostOut, workDir: buildFolder });
    }

    fs.mkdirSync(installDir, { recursive: true });
    fs.writeFileSync(staging, fs.readFileSync(hostOut), { flag: 'wx', mode: 0o755 });
    if (hostOs !== 'windows') {
      fs.chmodSync(staging, 0o755);
    }
    verifyHostBinary(staging, hostOs, hostArch);
    fs.renameSync(staging, targetExe);

    const meta = {
      schema: SCHEMA,
      binary: targetExe,
      goVersion: hostBuild.goVersion,
      sourceSha256: srcSha,
      exeSha256: hostBuild.sha256,
      exeBytes: hostBuild.bytes,
      windowsBuildMs: winBuild.buildMs,
      linuxBuild,
      installedAt: new Date().toISOString(),
    };
    atomicWriteJson(metaFile, meta);
    return meta;
  } finally {
    fs.rmSync(staging, { force: true });
    fs.rmSync(buildFolder, { recursive: true, force: true });
  }
}

if (require.main === module) {
  try {
    const opts = parseArgs(process.argv.slice(2));
    const meta = install(opts);
    if (opts.json) {
      console.log(JSON.stringify(meta, null, 2));
    } else {
      console.log(`설치 완료: ${meta.binary}`);
      console.log(`Go: ${meta.goVersion} · Windows amd64 ${(meta.exeBytes / (1024 * 1024)).toFixed(2)} MiB (${meta.windowsBuildMs}ms) · sha256=${meta.exeSha256.slice(0, 16)}...`);
      if (meta.linuxBuild) {
        console.log(`Linux amd64 검증: ${meta.linuxBuild.path} · ${(meta.linuxBuild.bytes / (1024 * 1024)).toFixed(2)} MiB (${meta.linuxBuild.buildMs}ms) · sha256=${meta.linuxBuild.sha256.slice(0, 16)}...`);
      }
    }
  } catch (error) {
    console.error(error.message || String(error));
    process.exitCode = 1;
  }
}

module.exports = {
  SCHEMA,
  BINARY_NAME,
  sha256,
  sourceFiles,
  sourceDigest,
  defaultInstallDir,
  findGo,
  buildTarget,
  verifyHostBinary,
  verifyWindowsBinary,
  verifyLinuxElf,
  install,
};
