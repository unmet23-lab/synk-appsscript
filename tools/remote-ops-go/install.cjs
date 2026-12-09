#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createHash, randomUUID } = require('node:crypto');
const { execFileSync, spawnSync } = require('node:child_process');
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
  const opts = { go: null, installDir: null, skipLinux: false, linuxOut: null, json: false, remoteWorker: false };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--go' && argv[i + 1]) { opts.go = argv[++i]; continue; }
    if (a === '--install-dir' && argv[i + 1]) { opts.installDir = path.resolve(argv[++i]); continue; }
    if (a === '--linux-out' && argv[i + 1]) { opts.linuxOut = path.resolve(argv[++i]); continue; }
    if (a === '--skip-linux') { opts.skipLinux = true; continue; }
    if (a === '--json') { opts.json = true; continue; }
    if (a === '--remote-worker') { opts.remoteWorker = true; continue; }
    throw new Error('사용법: node tools/remote-ops-go/install.cjs [--go <go.exe>] [--install-dir <dir>] [--linux-out <file>] [--skip-linux] [--remote-worker] [--json]');
  }
  if (opts.skipLinux && opts.remoteWorker) {
    throw new Error('--remote-worker는 Linux amd64 빌드를 synk-worker-1에 설치하므로 --skip-linux와 함께 쓸 수 없습니다.');
  }
  return opts;
}

// synk-worker-1(리눅스) 설치 자리 — runner 홈 아래. 버전 디렉터리(releases/<tag>)에 바이너리와 installed.json을 완성한 뒤
// flock 안에서 심볼릭 링크 포인터(current) 하나만 POSIX 단일 rename(2)(mv -Tf)으로 원자 교체한다(GA4 · r4 GA4).
const REMOTE_DIR = '$HOME/.local/share/synk/remote-ops-go';
const REMOTE_RELEASES = `${REMOTE_DIR}/releases`;
const REMOTE_CURRENT = `${REMOTE_DIR}/current`;
const REMOTE_BIN = `${REMOTE_CURRENT}/synk-remote-ops`;
const REMOTE_META = `${REMOTE_CURRENT}/installed.json`;

function sshFailText(r) {
  if (!r) return '응답 없음';
  if (r.error) return r.error.message || String(r.error);
  const err = String(r.stderr || '').trim().split(/\r?\n/).slice(-3).join(' ').slice(0, 300);
  return `종료 ${r.status ?? r.signal ?? '?'}${err ? ` · ${err}` : ''}`;
}

/**
 * Linux amd64 빌드(meta.linuxBuild.path)를 켜져 있는 synk-worker-1에 설치한다(명시적 opt-in: --remote-worker).
 * 1단계: releases/<tag>/synk-remote-ops에 올려 원격에서 `version`을 돌려 linux/amd64 · ok인지 본다.
 * 2단계: 통과하면 같은 버전 디렉터리에 installed.json을 쓰고 flock 안에서 current 심볼릭 링크만 mv -Tf 단일 rename(2)으로 교체한다.
 *        어느 단계든 실패하면 flock 안에서 미승격 자기 스테이징만 지우고 던진다(이미 승격된 current는 보호). 서버를 켜지 않는다.
 */
async function installRemoteWorker({ meta, 일꾼서버, spawnSyncImpl = spawnSync, env = process.env } = {}) {
  const binPath = meta?.linuxBuild?.path;
  if (!binPath) {
    throw new Error('--remote-worker에 쓸 Linux amd64 빌드가 없습니다(--skip-linux와 함께 쓸 수 없습니다).');
  }
  const bytes = fs.readFileSync(binPath);
  const exeSha256 = sha256(bytes);
  if (meta.linuxBuild.sha256 && meta.linuxBuild.sha256 !== exeSha256) {
    throw new Error('Linux amd64 빌드 파일의 sha256이 빌드 기록과 다릅니다 — 설치하지 않습니다.');
  }
  const 서버 = 일꾼서버 || require('../일꾼서버.js');
  const 주소 = await 서버.주소얻기({ 켜기: false, 최대기다림초: 10 });
  if (!주소) {
    throw new Error('synk-worker-1이 꺼져 있거나 SSH로 닿지 않아 원격 설치를 하지 못했습니다(서버를 켠 뒤 다시 실행하세요: node tools/일꾼서버.js --켜기).');
  }
  const base = 서버.ssh인자(주소);
  const stageTag = `${process.pid}.${randomUUID().replace(/-/g, '').slice(0, 8)}`;
  const remoteReleaseRel = `releases/${stageTag}`;
  const remoteReleaseDir = `${REMOTE_RELEASES}/${stageTag}`;
  const remoteBinStage = `${remoteReleaseDir}/synk-remote-ops`;
  const remoteMetaStage = `${remoteReleaseDir}/installed.json`;
  const remoteLinkStage = `${REMOTE_DIR}/current.${stageTag}.link`;
  const remoteLock = `${REMOTE_DIR}/.install.lock`;
  const run = (command, input, timeout = 120_000) => spawnSyncImpl('ssh', [...base, command], {
    input,
    encoding: 'utf8',
    timeout,
    windowsHide: true,
    maxBuffer: 4 * 1024 * 1024,
    env,
  });
  // cleanup도 flock 배타 잠금 안에서 실행해 진행 중인 swap과 경합하지 않으며, 이미 current로 승격된 버전은 절대 지우지 않는다(r4 GA4).
  const cleanup = () => {
    try {
      run(
        `mkdir -p "${REMOTE_DIR}" && (flock -x 9 && { rm -f "${remoteLinkStage}"; cur="$(readlink "${REMOTE_CURRENT}" 2>/dev/null || true)"; if [ "$cur" != "${remoteReleaseRel}" ]; then rm -rf -- "${remoteReleaseDir}"; fi; }) 9>>"${remoteLock}"`,
        '',
        30_000,
      );
    } catch { /* 정리 실패는 원래 오류를 가리지 않는다 */ }
  };

  const stage = run(`mkdir -p "${remoteReleaseDir}" && cat > "${remoteBinStage}" && chmod 755 "${remoteBinStage}" && "${remoteBinStage}" version`, bytes);
  let parsed = null;
  try {
    if (!stage || stage.error || stage.status !== 0) throw new Error(sshFailText(stage));
    const lines = String(stage.stdout || '').trim().split(/\r?\n/).filter(Boolean);
    parsed = JSON.parse(lines[lines.length - 1] || '');
  } catch (error) {
    cleanup();
    throw new Error(`synk-worker-1에 올린 바이너리를 확인하지 못했습니다: ${error.message || error}`);
  }
  if (!parsed || parsed.ok !== true || parsed.os !== 'linux' || parsed.arch !== 'amd64') {
    cleanup();
    throw new Error('synk-worker-1에서 linux/amd64 version 자가 점검에 실패했습니다 — 기존 설치는 그대로 둡니다.');
  }

  const remoteMeta = {
    schema: SCHEMA,
    sourceSha256: meta.sourceSha256 || null,
    exeSha256,
    goVersion: meta.goVersion || null,
    os: 'linux',
    arch: 'amd64',
    installedAt: new Date().toISOString(),
  };
  // 버전 디렉터리 releases/<tag>에 바이너리와 installed.json을 모두 완성한 뒤,
  // flock 배타 잠금 안에서 심볼릭 링크 포인터(current) 하나만 단일 POSIX rename(2)(mv -Tf)으로 원자 교체한다(GA4 · r4 GA4).
  // 교체 성공 뒤에는 동시 스테이징 중인 다른 releases/*를 건드리지 않고, 방금 밀려난 직전 활성 버전(prev)과 구 평면 파일만 정리한다.
  const swapCmd = `mkdir -p "${REMOTE_DIR}" && (flock -x 9 && prev="$(readlink "${REMOTE_CURRENT}" 2>/dev/null || true)" && cat > "${remoteMetaStage}" && ln -sfn "${remoteReleaseRel}" "${remoteLinkStage}" && mv -Tf "${remoteLinkStage}" "${REMOTE_CURRENT}" && { case "$prev" in *..*|*/*/*) ;; releases/[0-9]*.[0-9a-f]*) if [ "$prev" != "${remoteReleaseRel}" ]; then rm -rf -- "${REMOTE_DIR}/$prev"; fi ;; esac; rm -f "${REMOTE_DIR}/synk-remote-ops" "${REMOTE_DIR}/installed.json"; true; }) 9>>"${remoteLock}"`;
  const swap = run(
    swapCmd,
    JSON.stringify(remoteMeta, null, 2) + '\n',
    60_000,
  );
  if (!swap || swap.error || swap.status !== 0) {
    cleanup();
    throw new Error(`synk-worker-1 설치 교체에 실패했습니다: ${sshFailText(swap)}`);
  }
  return { ok: true, binary: REMOTE_BIN, ...remoteMeta, version: parsed };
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
    if (hostOs !== 'windows') {
      // r5 GA3: 비-Windows 일반 설치도 원격 설치(--remote-worker)와 동일한 releases/<tag> + current 심볼릭 링크 포인터로 원자 활성화한다.
      const releaseTag = `${process.pid}.${randomUUID().replace(/-/g, '').slice(0, 8)}`;
      const releaseRel = path.posix.join('releases', releaseTag);
      const releaseDir = path.join(installDir, 'releases', releaseTag);
      const releaseBin = path.join(releaseDir, BINARY_NAME);
      const releaseMeta = path.join(releaseDir, 'installed.json');
      const linkStage = path.join(installDir, `current.${releaseTag}.link`);
      const currentLink = path.join(installDir, 'current');
      let swapped = false;
      try {
        fs.mkdirSync(releaseDir, { recursive: true });
        fs.writeFileSync(releaseBin, fs.readFileSync(hostOut), { flag: 'wx', mode: 0o755 });
        fs.chmodSync(releaseBin, 0o755);
        verifyHostBinary(releaseBin, hostOs, hostArch);
        const meta = {
          schema: SCHEMA,
          binary: path.join(currentLink, BINARY_NAME),
          goVersion: hostBuild.goVersion,
          sourceSha256: srcSha,
          exeSha256: hostBuild.sha256,
          exeBytes: hostBuild.bytes,
          windowsBuildMs: winBuild.buildMs,
          linuxBuild,
          installedAt: new Date().toISOString(),
        };
        atomicWriteJson(releaseMeta, meta);
        let prevRel = null;
        try { prevRel = fs.readlinkSync(currentLink); } catch { prevRel = null; }
        fs.symlinkSync(releaseRel, linkStage);
        fs.renameSync(linkStage, currentLink);
        swapped = true;
        if (prevRel && /^releases\/[0-9]+\.[0-9a-f]+$/.test(prevRel) && prevRel !== releaseRel) {
          fs.rmSync(path.join(installDir, prevRel), { recursive: true, force: true });
        }
        // r6 GA4: 명시한 --linux-out 출력 경로가 구 평면 파일 위치와 겹치면 삭제 대상에서 제외한다.
        const keepLinuxOut = linuxBuild && linuxBuild.path ? path.resolve(linuxBuild.path) : null;
        if (!keepLinuxOut || path.resolve(targetExe) !== keepLinuxOut) fs.rmSync(targetExe, { force: true });
        if (!keepLinuxOut || path.resolve(metaFile) !== keepLinuxOut) fs.rmSync(metaFile, { force: true });
        return meta;
      } finally {
        fs.rmSync(linkStage, { force: true });
        if (!swapped) fs.rmSync(releaseDir, { recursive: true, force: true });
      }
    }

    fs.writeFileSync(staging, fs.readFileSync(hostOut), { flag: 'wx', mode: 0o755 });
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

async function mainRemoteWorker(opts) {
  try {
    // 리눅스 호스트의 기본 Linux 빌드 자리는 install()이 끝나며 지우는 임시 폴더다 — 원격에 올릴 수 있게 저장소 .tmp에 남긴다.
    const meta = install({
      ...opts,
      linuxOut: opts.linuxOut || path.join(REPO, '.tmp', 'remote-ops-go-linux', 'synk-remote-ops-linux-amd64'),
    });
    const remoteWorker = await installRemoteWorker({ meta });
    if (opts.json) {
      console.log(JSON.stringify({ ...meta, remoteWorker }, null, 2));
    } else {
      console.log(`설치 완료: ${meta.binary}`);
      console.log(`synk-worker-1 설치 완료: ${remoteWorker.binary} · sha256=${remoteWorker.exeSha256.slice(0, 16)}...`);
    }
  } catch (error) {
    console.error(error.message || String(error));
    process.exitCode = 1;
  }
}

if (require.main === module) {
  let remoteOpts = null;
  try {
    const opts = parseArgs(process.argv.slice(2));
    if (opts.remoteWorker) remoteOpts = opts;
  } catch { /* 아래 기존 흐름이 같은 오류를 그대로 낸다 */ }
  if (remoteOpts) mainRemoteWorker(remoteOpts);
  else try {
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
  parseArgs,
  installRemoteWorker,
  REMOTE_DIR,
};
