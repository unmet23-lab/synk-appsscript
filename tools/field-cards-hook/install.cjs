#!/usr/bin/env node
'use strict';
/**
 * 현장 카드 훅 Rust 판을 빌드해 %LOCALAPPDATA%\SYNK\field-cards-hook\synk-field-cards-hook.exe에 설치한다.
 *
 *   node tools/field-cards-hook/install.cjs [--build]        cargo build --release --locked 후 설치(기본)
 *   node tools/field-cards-hook/install.cjs --from <exe>     이미 빌드한 실행 파일을 설치
 *   node tools/field-cards-hook/install.cjs --경로           설치 경로만 출력
 *
 * 빌드 경로는 cargo --message-format=json이 보고한 실제 산출물을 쓴다(Cargo 설정과 환경을 Cargo가 직접 푼다).
 * 같은 폴더의 임시 파일에 쓰고 SHA-256을 대조한 뒤, 빈 파일, MZ 헤더가 없는 파일, 시험 실행(빈 stdin과
 * SYNK_FIELD_CARDS=off에서 끝 코드 0, 출력 없음, 그리고 임시 원장의 ffmpeg 카드가 실제로 나옴)을 통과하지 못한 파일은 거절한다. 통과한 것만 rename으로
 * 바꿔 끼운다(실행 중인 훅이 반쯤 쓴 파일을 보지 않게).
 * Claude Code 설정(~/.claude/settings.json)은 건드리지 않는다. 훅 등록 방법은 같은 폴더 README.md의 「등록」 절을 본다.
 */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');

const NAME = 'synk-field-cards-hook.exe';
const TARGET = 'synk-field-cards-hook';

/**
 * --exe 없이 돌릴 때 검사할 기본 산출물(parity · bench · install이 같이 쓴다). 경로를 추측하지 않고 build()가
 * Cargo에게 직접 받은 실행 파일 경로를 그대로 쓴다. 그래서 CARGO_TARGET_DIR, CARGO_BUILD_TARGET_DIR, CARGO_BUILD_TARGET,
 * .cargo/config.toml의 build.target-dir · build.target 어떤 조합이든 세 도구가 같은 파일을 본다(이미 빌드돼 있으면 곧 끝난다).
 */
function 기본산출물(env = process.env, cwd = process.cwd()) {
  return build(env, cwd);
}

function 설치경로() {
  const base = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
  return path.join(base, 'SYNK', 'field-cards-hook', NAME);
}

const sha256 = (buf) => crypto.createHash('sha256').update(buf).digest('hex');

/** cargo JSON 메시지에서 훅 실행 파일의 실제 산출물 경로(compiler-artifact의 executable)를 찾는다. */
function 산출물경로(stdout) {
  const found = new Set();
  for (const line of String(stdout).split(/\r?\n/)) {
    if (!line.startsWith('{')) continue;
    let m;
    try { m = JSON.parse(line); } catch { continue; }
    if (m && m.reason === 'compiler-artifact' && m.target && m.target.name === TARGET && m.executable) found.add(m.executable);
  }
  if (found.size > 1) {
    throw Error(`synk-field-cards-hook 실행 파일이 둘 이상 빌드됐습니다(단일 대상만 허용): ${[...found].join(', ')}`);
  }
  return found.size === 1 ? [...found][0] : null;
}

/**
 * cargo build --release --locked를 호출한 곳의 cwd · env 그대로 돌리고, Cargo가 compiler-artifact로 보고한 실행 파일 경로를 돌려준다.
 * 상대 CARGO_TARGET_DIR과 .cargo/config.toml은 Cargo가 그 cwd 기준으로 직접 푼다.
 */
function build(env = process.env, cwd = process.cwd()) {
  const r = spawnSync('cargo', ['build', '--release', '--locked', '--message-format=json', '--manifest-path', path.join(__dirname, 'Cargo.toml')], {
    cwd, env, stdio: ['ignore', 'pipe', 'inherit'], encoding: 'utf8', maxBuffer: 1 << 28, windowsHide: true, timeout: 300_000,
  });
  if (r.error) throw r.error;
  if (r.status !== 0) throw Error(`cargo build 실패(끝 코드 ${r.status}${r.signal ? `, 신호 ${r.signal}` : ''})`);
  const exe = 산출물경로(r.stdout);
  if (!exe) throw Error('cargo 출력에서 synk-field-cards-hook 실행 파일 경로를 찾지 못했습니다.');
  return path.resolve(cwd, exe);
}

/** 바꿔 끼우기 전 검사. 통과하지 못하면 예외를 던진다. */
function 실행검증(file, 이름 = file) {
  const bytes = fs.readFileSync(file);
  if (bytes.length === 0) throw Error(`빈 파일은 설치하지 않습니다: ${이름}`);
  if (process.platform === 'win32' && !(bytes[0] === 0x4d && bytes[1] === 0x5a)) throw Error(`Windows 실행 파일(MZ)이 아닙니다: ${이름}`);
  // Windows 환경 변수는 대소문자를 가리지 않으므로(synk_field_cards 등) 이름을 대문자로 맞춰 모두 지운 뒤 필요한 값만 넣는다.
  const env = { ...process.env };
  for (const k of Object.keys(env)) if (k.toUpperCase().startsWith('SYNK_FIELD_CARDS')) delete env[k];
  env.SYNK_FIELD_CARDS = 'off';
  const r = spawnSync(file, [], { input: '', env, encoding: 'utf8', timeout: 10_000, windowsHide: true });
  if (r.error) throw Error(`시험 실행 실패: ${r.error.message}`);
  if (r.status !== 0 || r.stdout !== '') {
    throw Error(`시험 실행 결과가 다릅니다(끝 코드 ${r.status}, 출력 ${JSON.stringify(String(r.stdout || '').slice(0, 80))}).`);
  }
  // 2차: 임시 원장 하나와 빈 상태 폴더로 실제 매칭 입력을 넣어 카드가 나오는지 본다(아무것도 안 하는 EXE를 거른다).
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'fch-install-smoke-'));
  try {
    const ledgerDir = path.join(tmp, 'root', 'docs', '현장카드');
    const stateDir = path.join(tmp, 'state');
    fs.mkdirSync(ledgerDir, { recursive: true });
    fs.mkdirSync(stateDir, { recursive: true });
    fs.writeFileSync(path.join(ledgerDir, '테스트.json'), JSON.stringify({
      기본유통일: 30, 활성스택: { smoke: 'smoke' },
      카드: [{
        id: 'SMOKE-1', 상태: '활성', 중요도: '보통', 단계: ['편집'], 도구: ['ffmpeg'], 스택: 'smoke',
        확인일: '2026-12-01', 제목: '설치 시험 카드', 행동: '설치 시험 행동',
      }],
    }));
    const smokeEnv = { ...process.env };
    for (const k of Object.keys(smokeEnv)) if (k.toUpperCase().startsWith('SYNK_FIELD_CARDS')) delete smokeEnv[k];
    Object.assign(smokeEnv, { SYNK_FIELD_CARDS_ROOT: path.join(tmp, 'root'), SYNK_FIELD_CARDS_STATE: stateDir, SYNK_FIELD_CARDS_TODAY: '2026-12-04' });
    const input = JSON.stringify({ tool_name: 'Bash', tool_input: { command: 'ffmpeg -i a.mp4 b.mp4' }, session_id: 'install-smoke' });
    const s = spawnSync(file, [], { input, env: smokeEnv, cwd: tmp, encoding: 'utf8', timeout: 10_000, windowsHide: true });
    if (s.error) throw Error(`카드 시험 실행 실패: ${s.error.message}`);
    let ctx = '';
    try {
      const o = JSON.parse(s.stdout);
      if (o && o.hookSpecificOutput && o.hookSpecificOutput.hookEventName === 'PreToolUse') ctx = String(o.hookSpecificOutput.additionalContext || '');
    } catch { /* 아래에서 거절 */ }
    const ids = [...ctx.matchAll(/^- \[([^\]]+)\]/gm)].map((m) => m[1]);
    if (s.status !== 0 || !ctx.includes('〔현장 지식 카드〕') || !(ids.length === 1 && ids[0] === 'SMOKE-1')) {
      throw Error(`카드 시험 실행에서 현장 카드가 나오지 않습니다(끝 코드 ${s.status}, 출력 ${JSON.stringify(String(s.stdout || '').slice(0, 80))}): ${이름}`);
    }
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

const 잠김 = (e) => ['EBUSY', 'EPERM', 'EACCES'].includes(e.code);

/** 끝나지 않고 멈춘 옛 훅이 붙들고 있으면 덮어쓰지는 못해도 이름은 바꿀 수 있다. 옆으로 치우고 새것을 놓는다. */
function 치우고놓기(staging, file) {
  const old = `${file}.${crypto.randomUUID()}.old.exe`;
  fs.renameSync(file, old);
  try { fs.renameSync(staging, file); } catch (e) { fs.renameSync(old, file); throw e; }
}

/** 전에 치워 둔 옛 파일을 지운다. 아직 도는 것은 다음 설치가 지운다. */
function 옛것지우기(dir) {
  for (const f of fs.readdirSync(dir).filter((f) => f.endsWith('.old.exe'))) {
    try { fs.rmSync(path.join(dir, f)); } catch (e) { if (!잠김(e)) throw e; }
  }
}

function install(args = []) {
  const fromAt = args.indexOf('--from');
  if (fromAt >= 0 && !args[fromAt + 1]) throw Error('--from 뒤에 실행 파일 경로가 필요합니다.');
  const candidate = fromAt >= 0 ? path.resolve(args[fromAt + 1]) : build();
  const bytes = fs.readFileSync(candidate);
  const digest = sha256(bytes);
  const file = 설치경로();
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const staging = `${file}.${crypto.randomUUID()}.tmp.exe`;
  const done = (바뀜) => ({ file, 원본: candidate, sha256: digest, 바뀜 });
  try {
    fs.writeFileSync(staging, bytes, { flag: 'wx' });
    if (sha256(fs.readFileSync(staging)) !== digest) throw Error('임시 파일 SHA-256이 원본과 다릅니다.');
    실행검증(staging, candidate);
    if (fs.existsSync(file) && sha256(fs.readFileSync(file)) === digest) return done(false);
    let last;
    for (let i = 0; i < 5; i++) {
      try { fs.renameSync(staging, file); last = null; break; } catch (e) {
        last = e;
        // 훅이 실행 중이면 EBUSY/EPERM이 날 수 있다. 잠깐 기다렸다 다시 한다.
        if (!잠김(e)) break;
        Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50 * (i + 1));
      }
    }
    if (last) {
      if (!fs.existsSync(file)) throw last;
      if (sha256(fs.readFileSync(file)) === digest) return done(false);
      if (!잠김(last)) throw last;
      치우고놓기(staging, file);
    }
    if (sha256(fs.readFileSync(file)) !== digest) throw Error('설치한 파일 SHA-256이 원본과 다릅니다.');
    return done(true);
  } finally {
    fs.rmSync(staging, { force: true });
    옛것지우기(path.dirname(file));
  }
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

module.exports = { build, install, 설치경로, 산출물경로, 실행검증, 기본산출물 };
