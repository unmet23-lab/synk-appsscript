#!/usr/bin/env node
'use strict';
/**
 * 기록찾기 Rust 판(synk-record-search.exe)을 빌드·패리티 검증 후 %LOCALAPPDATA%\SYNK\record-search\synk-record-search.exe에 설치한다.
 *
 *   node tools/record-search/install.cjs [--build]       cargo build --release --locked 후 설치(기본)
 *   node tools/record-search/install.cjs --from <exe>    이미 빌드한 실행 파일을 설치
 *   node tools/record-search/install.cjs --경로          설치 경로만 출력
 */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');

const 실행이름 = () => (process.platform === 'win32' ? 'synk-record-search.exe' : 'synk-record-search');
const TARGET = 'synk-record-search';

// Windows는 %LOCALAPPDATA%\SYNK\record-search, Linux · macOS는 ($XDG_DATA_HOME 또는 ~/.local/share)/synk/record-search
// (tools/기록찾기.js rust실행파일()과 같은 자리).
function 설치폴더() {
  if (process.platform === 'win32') {
    const base = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
    return path.join(base, 'SYNK', 'record-search');
  }
  // XDG 명세: 상대 경로 XDG_DATA_HOME은 무시한다
  const xdg = process.env.XDG_DATA_HOME && path.isAbsolute(process.env.XDG_DATA_HOME)
    ? process.env.XDG_DATA_HOME
    : path.join(os.homedir(), '.local', 'share');
  return path.join(xdg, 'synk', 'record-search');
}

function 설치경로() {
  return path.join(설치폴더(), 실행이름());
}

const sha256 = (buf) => crypto.createHash('sha256').update(buf).digest('hex');

function 산출물경로(stdout) {
  const found = new Set();
  for (const line of String(stdout).split(/\r?\n/)) {
    if (!line.startsWith('{')) continue;
    let m;
    try { m = JSON.parse(line); } catch { continue; }
    if (m && m.reason === 'compiler-artifact' && m.target && m.target.name === TARGET && m.executable) {
      found.add(m.executable);
    }
  }
  if (found.size > 1) {
    throw Error(`synk-record-search 실행 파일이 둘 이상 빌드됐습니다: ${[...found].join(', ')}`);
  }
  return found.size === 1 ? [...found][0] : null;
}

function build(env = process.env, cwd = process.cwd()) {
  const r = spawnSync('cargo', ['build', '--release', '--locked', '--message-format=json', '--manifest-path', path.join(__dirname, 'Cargo.toml')], {
    cwd, env, stdio: ['ignore', 'pipe', 'inherit'], encoding: 'utf8', maxBuffer: 1 << 28, windowsHide: true, timeout: 300_000,
  });
  if (r.error) throw r.error;
  if (r.status !== 0) throw Error(`cargo build 실패(끝 코드 ${r.status}${r.signal ? `, 신호 ${r.signal}` : ''})`);
  const exe = 산출물경로(r.stdout);
  if (!exe) throw Error('cargo 출력에서 synk-record-search 실행 파일 경로를 찾지 못했습니다.');
  return path.resolve(cwd, exe);
}

// mode를 주면 POSIX에서 rename 전에 그 권한을 준다(실행 파일은 0o755 — 「Permission denied」로 Node 폴백에 빠지지 않게).
// mode가 없으면(설정 파일 fallback.json) chmod하지 않고 프로세스 umask를 따른다.
function atomicWriteFile(dest, data, { mode } = {}) {
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  const staging = `${dest}.${crypto.randomUUID()}.tmp`;
  try {
    fs.writeFileSync(staging, data, { flag: 'wx' });
    if (process.platform !== 'win32' && mode != null) fs.chmodSync(staging, mode);
    let last;
    for (let i = 0; i < 5; i++) {
      try { fs.renameSync(staging, dest); last = null; break; } catch (e) {
        last = e;
        if (!['EBUSY', 'EPERM', 'EACCES'].includes(e.code)) break;
        Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50 * (i + 1));
      }
    }
    if (last) throw last;
  } finally {
    fs.rmSync(staging, { force: true });
  }
}

function 실행검증(file, 이름 = file) {
  const bytes = fs.readFileSync(file);
  if (bytes.length === 0) throw Error(`빈 파일은 설치하지 않습니다: ${이름}`);
  if (process.platform === 'win32' && !(bytes[0] === 0x4d && bytes[1] === 0x5a)) {
    throw Error(`Windows 실행 파일(MZ)이 아닙니다: ${이름}`);
  }
  const repoRoot = path.resolve(__dirname, '..', '..');
  const nodeScript = path.join(repoRoot, 'tools', '기록찾기.js');
  const env = { ...process.env, SYNK_기록뿌리: repoRoot, SYNK_RECORD_SEARCH_ENGINE: 'node' };
  const cases = [
    ['솔리오'],
    ['--곳', '결정,트랙', '솔리오', '--json'],
    ['--또는', '솔리오', '오리진', '--곳', '현장'],
    ['--줄', 'docs/_ops/결정.md:1'],
    ['--메모점검'],
    ['--없는플래그'],
  ];
  for (const args of cases) {
    const js = spawnSync(process.execPath, [nodeScript, ...args], { env, encoding: 'utf8', windowsHide: true, timeout: 30_000, maxBuffer: 32 * 1024 * 1024 });
    const rs = spawnSync(file, args, { env, encoding: 'utf8', windowsHide: true, timeout: 30_000, maxBuffer: 32 * 1024 * 1024 });
    if (rs.error) throw Error(`실행 실패(${args.join(' ')}): ${rs.error.message}`);
    if (rs.status !== js.status) {
      throw Error(`종료 코드 불일치(${args.join(' ')}): Rust=${rs.status}, Node=${js.status}`);
    }
    if (rs.stdout !== js.stdout) {
      throw Error(`표준출력 불일치(${args.join(' ')}): Rust ${rs.stdout.length}자 vs Node ${js.stdout.length}자`);
    }
    if (rs.stderr !== js.stderr) {
      throw Error(`표준오류 불일치(${args.join(' ')}): Rust=${JSON.stringify(rs.stderr)} vs Node=${JSON.stringify(js.stderr)}`);
    }
  }
}

function fallback저장(destDir) {
  const repo = path.resolve(__dirname, '..', '..');
  const script = path.join(repo, 'tools', '기록찾기.js');
  const node = path.resolve(process.execPath);
  const configPath = path.join(destDir, 'fallback.json');
  atomicWriteFile(configPath, JSON.stringify({ node, script, repo }, null, 2) + '\n');
  return { configPath, node, script, repo };
}

// POSIX에서 권한이 특수 비트까지 정확히 0o0755인 일반 파일인지(실행 비트가 빠진 0o644도, 그룹 · 남 쓰기가 열린 0o777도, setuid · setgid · sticky가 붙은 0o4755 · 0o2755 · 0o1755도 아니다).
// lstat으로 보니 0o755 대상을 가리키는 심볼릭 링크도 일반 파일이 아니라 건너뛰지 않고 실제 0o755 바이너리로 갈아 끼운다. Windows는 늘 참.
const 권한맞음 = (p) => {
  if (process.platform === 'win32') return true;
  const st = fs.lstatSync(p);
  return st.isFile() && (st.mode & 0o7777) === 0o755;
};

// opts.실행검증은 시험에서 실제 실행 대신 넣는 자리다.
function install(args = [], { 실행검증: 검증 = 실행검증 } = {}) {
  const fromAt = args.indexOf('--from');
  if (fromAt >= 0 && !args[fromAt + 1]) throw Error('--from 뒤에 실행 파일 경로가 필요합니다.');
  const candidate = fromAt >= 0 ? path.resolve(args[fromAt + 1]) : build();
  const bytes = fs.readFileSync(candidate);
  const digest = sha256(bytes);
  const file = 설치경로();
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const staging = `${file}.${crypto.randomUUID()}.tmp.exe`;
  let changed = false;
  try {
    fs.writeFileSync(staging, bytes, { flag: 'wx' });
    if (process.platform !== 'win32') fs.chmodSync(staging, 0o755);
    if (sha256(fs.readFileSync(staging)) !== digest) throw Error('임시 파일 SHA-256이 원본과 다릅니다.');
    검증(staging, candidate);
    // 같은 내용이어도 권한이 0o755가 아니면(0o644 · 0o777 등) 0o755 임시 파일로 갈아 끼워 바로잡는다
    if (fs.existsSync(file) && sha256(fs.readFileSync(file)) === digest && 권한맞음(file)) {
      changed = false;
    } else {
      let last;
      for (let i = 0; i < 5; i++) {
        try { fs.renameSync(staging, file); last = null; break; } catch (e) {
          last = e;
          if (!['EBUSY', 'EPERM', 'EACCES'].includes(e.code)) break;
          Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50 * (i + 1));
        }
      }
      if (last) {
        if (fs.existsSync(file) && sha256(fs.readFileSync(file)) === digest && 권한맞음(file)) changed = false;
        else throw last;
      } else {
        if (sha256(fs.readFileSync(file)) !== digest) throw Error('설치한 파일 SHA-256이 원본과 다릅니다.');
        changed = true;
      }
    }
  } finally {
    fs.rmSync(staging, { force: true });
  }
  const fallback = fallback저장(path.dirname(file));
  return { file, 원본: candidate, sha256: digest, 바뀜: changed, fallback };
}

if (require.main === module) {
  const args = process.argv.slice(2);
  try {
    if (args.includes('--경로')) console.log(설치경로());
    else console.log(JSON.stringify(install(args.filter((a) => a !== '--build')), null, 2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}

module.exports = { build, install, 설치경로, 설치폴더, 산출물경로, 실행검증, fallback저장, atomicWriteFile };
