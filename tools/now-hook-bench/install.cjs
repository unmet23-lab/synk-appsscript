#!/usr/bin/env node
'use strict';
/**
 * 지금 상태 훅 Rust 판을 빌드해 %LOCALAPPDATA%\SYNK\now-hook\synk-now-hook.exe에 설치하고,
 * --훅전환 시 ~/.claude/settings.json의 지금상태.js 항목을 직접 호출로 원자 교체한다.
 *
 *   node tools/now-hook-bench/install.cjs [--build]           cargo build --release --locked 후 설치(기본)
 *   node tools/now-hook-bench/install.cjs --from <exe>        이미 빌드한 실행 파일을 설치
 *   node tools/now-hook-bench/install.cjs --경로              설치 경로만 출력
 *   node tools/now-hook-bench/install.cjs --훅전환 [--설정 <경로>] [--실행파일 <경로>]
 *                                                             settings.json의 지금상태.js 훅을 백업 후 원자 교체
 */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync, execFileSync } = require('node:child_process');

const NAME = process.platform === 'win32' ? 'synk-now-hook.exe' : 'synk-now-hook';
const TARGET = 'synk-now-hook-bench';

function 설치폴더() {
  const base = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
  return path.join(base, 'SYNK', 'now-hook');
}

function 설치경로() {
  return path.join(설치폴더(), NAME);
}

function 기본운영사본() {
  const base = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
  const ops = path.join(base, 'synk', 'ops', 'SYNK-appsscript');
  if (fs.existsSync(path.join(ops, 'tools', '지금상태.js')) && fs.existsSync(path.join(ops, '.git'))) {
    return ops;
  }
  return path.resolve(__dirname, '..', '..');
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
    throw Error(`synk-now-hook-bench 실행 파일이 둘 이상 빌드됐습니다(단일 대상만 허용): ${[...found].join(', ')}`);
  }
  return found.size === 1 ? [...found][0] : null;
}

function build(env = process.env, cwd = process.cwd()) {
  const r = spawnSync('cargo', ['build', '--release', '--locked', '--message-format=json', '--manifest-path', path.join(__dirname, 'Cargo.toml')], {
    cwd, env, stdio: ['ignore', 'pipe', 'inherit'], encoding: 'utf8', maxBuffer: 1 << 28, windowsHide: true, timeout: 600_000,
  });
  if (r.error) throw r.error;
  if (r.status !== 0) throw Error(`cargo build 실패(끝 코드 ${r.status}${r.signal ? `, 신호 ${r.signal}` : ''})`);
  const exe = 산출물경로(r.stdout);
  if (!exe) throw Error('cargo 출력에서 synk-now-hook-bench 실행 파일 경로를 찾지 못했습니다.');
  return path.resolve(cwd, exe);
}

function atomicWriteFile(dest, data) {
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  const staging = `${dest}.${crypto.randomUUID()}.tmp`;
  try {
    fs.writeFileSync(staging, data, { flag: 'wx' });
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
  // 1차: 빈 stdin --hook-mode -> 끝 코드 0, 출력 없음
  const emptyRun = spawnSync(file, ['--hook-mode'], { input: '', encoding: 'utf8', timeout: 10_000, windowsHide: true });
  if (emptyRun.error) throw Error(`시험 실행 실패: ${emptyRun.error.message}`);
  if (emptyRun.status !== 0 || emptyRun.stdout !== '') {
    throw Error(`빈 입력 시험 결과가 다릅니다(끝 코드 ${emptyRun.status}, 출력 ${JSON.stringify(String(emptyRun.stdout || '').slice(0, 80))}).`);
  }
  // 2차: 임시 Git 저장소에서 --hook-mode로 실제 문맥 주입 + 10분 억제 확인
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'now-hook-install-smoke-'));
  try {
    const repo = path.join(tmp, 'SYNK-appsscript');
    const stateDir = path.join(tmp, 'state');
    const transcript = path.join(tmp, 'session.jsonl');
    fs.mkdirSync(path.join(repo, 'docs', '_ops'), { recursive: true });
    fs.mkdirSync(path.join(repo, 'tools'), { recursive: true });
    const gitEnv = {
      ...process.env,
      GIT_CONFIG_GLOBAL: path.join(tmp, 'empty-gitconfig'),
      GIT_CONFIG_NOSYSTEM: '1',
      GIT_AUTHOR_NAME: 'Smoke',
      GIT_AUTHOR_EMAIL: 'smoke@example.invalid',
      GIT_COMMITTER_NAME: 'Smoke',
      GIT_COMMITTER_EMAIL: 'smoke@example.invalid',
    };
    const git = (args, date) => execFileSync('git', ['-C', repo, ...args], {
      env: { ...gitEnv, GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date },
      encoding: 'utf8',
      windowsHide: true,
    });
    fs.writeFileSync(path.join(repo, 'tools', 'smoke.js'), '1\n');
    fs.writeFileSync(path.join(repo, 'docs', '_ops', '결정.md'), '| 날짜 | 성격 | 결정 | 근거 |\n|---|---|---|---|\n');
    fs.writeFileSync(path.join(repo, 'docs', '_ops', '트랙.md'), '# 트랙\n');
    git(['init', '-q', '-b', 'master'], '2026-12-01T00:00:00Z');
    git(['add', '-A'], '2026-12-01T00:00:00Z');
    git(['commit', '-q', '-m', 'init'], '2026-12-01T00:00:00Z');
    fs.writeFileSync(path.join(repo, 'tools', 'smoke.js'), '2\n');
    fs.writeFileSync(path.join(repo, 'docs', '_ops', '트랙.md'), '# 트랙\n- **스모크 작업:** `tools/smoke.js` 남은 일: 확인\n');
    git(['add', '-A'], '2026-12-02T00:00:00Z');
    git(['commit', '-q', '-m', 'update'], '2026-12-02T00:00:00Z');
    fs.writeFileSync(transcript, [
      JSON.stringify({ type: 'user', timestamp: '2026-12-01T01:00:00.000Z', message: { content: '시작' } }),
      JSON.stringify({ type: 'assistant', timestamp: '2026-12-01T01:00:01.000Z', cwd: repo, message: { content: [{ type: 'tool_use', name: 'Edit', input: { file_path: 'tools/smoke.js' } }] } }),
    ].join('\n') + '\n');

    const hookEnv = {
      ...process.env,
      SYNK_지금상태뿌리: repo,
      SYNK_지금상태폴더: stateDir,
      SYNK_지금상태_받은때검사: '0',
      SYNK_지금상태_간격분: '10',
    };
    const startInput = JSON.stringify({
      cwd: repo,
      session_id: 'smoke-session',
      transcript_path: transcript,
      hook_event_name: 'SessionStart',
      source: 'compact',
    });
    const r1 = spawnSync(file, ['--hook-mode', '--now', '2026-12-02T10:00:00.000Z'], {
      input: startInput, env: hookEnv, encoding: 'utf8', timeout: 10_000, windowsHide: true,
    });
    if (r1.error || r1.status !== 0) {
      throw Error(`--hook-mode 스모크 실패(끝 코드 ${r1.status}): ${r1.error?.message || r1.stderr}`);
    }
    let parsed;
    try { parsed = JSON.parse(r1.stdout); } catch { parsed = null; }
    const ctx = parsed?.hookSpecificOutput?.additionalContext || '';
    if (parsed?.hookSpecificOutput?.hookEventName !== 'SessionStart' || !ctx.includes('〔지금 상태〕') || !ctx.includes('스모크 작업')) {
      throw Error(`--hook-mode 문맥 출력이 기대와 다릅니다: ${JSON.stringify(String(r1.stdout || '').slice(0, 160))}`);
    }
    // 2분 뒤 일반 질문 -> 10분 억제로 빈 출력
    const promptInput = JSON.stringify({
      cwd: repo,
      session_id: 'smoke-session',
      transcript_path: transcript,
      hook_event_name: 'UserPromptSubmit',
      prompt: '이어서 진행해',
    });
    const r2 = spawnSync(file, ['--hook-mode', '--now', '2026-12-02T10:02:00.000Z'], {
      input: promptInput, env: hookEnv, encoding: 'utf8', timeout: 10_000, windowsHide: true,
    });
    if (r2.error || r2.status !== 0 || r2.stdout !== '') {
      throw Error(`--hook-mode 10분 억제 시험 실패(끝 코드 ${r2.status}, 출력 ${JSON.stringify(r2.stdout)})`);
    }
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

function fallback저장(destDir, options = {}) {
  const repo = path.resolve(options.repo || 기본운영사본());
  const script = path.resolve(options.script || path.join(repo, 'tools', '지금상태.js'));
  const node = path.resolve(options.node || process.execPath);
  const configPath = path.join(destDir, 'fallback.json');
  const payload = JSON.stringify({ node, script, repo }, null, 2) + '\n';
  atomicWriteFile(configPath, payload);
  return { configPath, node, script, repo };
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
  let changed = false;
  try {
    fs.writeFileSync(staging, bytes, { flag: 'wx' });
    if (sha256(fs.readFileSync(staging)) !== digest) throw Error('임시 파일 SHA-256이 원본과 다릅니다.');
    실행검증(staging, candidate);
    if (fs.existsSync(file) && sha256(fs.readFileSync(file)) === digest) {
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
        if (fs.existsSync(file) && sha256(fs.readFileSync(file)) === digest) changed = false;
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

function 지금상태훅인가(hookObj) {
  if (!hookObj || typeof hookObj !== 'object' || hookObj.type !== 'command') return false;
  const cmd = String(hookObj.command || '').toLowerCase();
  const args = Array.isArray(hookObj.args) ? hookObj.args.map((a) => String(a || '').toLowerCase()) : [];
  const check = (s) => s.includes('지금상태.js') || s.includes('synk-now-hook');
  return check(cmd) || args.some(check);
}

function 타임스탬프() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
}

/**
 * ~/.claude/settings.json의 SessionStart 및 UserPromptSubmit에서 지금상태.js(또는 기존 synk-now-hook)를
 * 부르는 항목만 백업 후 원자 교체한다. 다른 훅과 설정은 1바이트도 손상하지 않는다.
 */
function 훅전환(options = {}) {
  const settingsPath = path.resolve(options.설정 || path.join(os.homedir(), '.claude', 'settings.json'));
  const exePath = path.resolve(options.실행파일 || 설치경로());
  if (!fs.existsSync(exePath)) throw Error(`설치된 실행 파일이 없습니다: ${exePath}`);
  if (!fs.existsSync(settingsPath)) throw Error(`설정 파일이 없습니다: ${settingsPath}`);

  const raw = fs.readFileSync(settingsPath, 'utf8');
  const original = JSON.parse(raw.replace(/^\uFEFF/, ''));
  if (!original || typeof original !== 'object' || Array.isArray(original)) {
    throw Error('settings.json 최상위가 JSON 객체가 아닙니다.');
  }
  const updated = JSON.parse(JSON.stringify(original));
  const exeSlash = exePath.replace(/\\/g, '/');
  const newCommand = `"${exeSlash}" --hook-mode`;

  const touched = [];
  for (const eventName of ['SessionStart', 'UserPromptSubmit']) {
    const list = updated.hooks && Array.isArray(updated.hooks[eventName]) ? updated.hooks[eventName] : [];
    for (let i = 0; i < list.length; i++) {
      const group = list[i];
      const hooks = group && Array.isArray(group.hooks) ? group.hooks : [];
      for (let j = 0; j < hooks.length; j++) {
        const h = hooks[j];
        if (!지금상태훅인가(h)) continue;
        const already = h.command === newCommand && !('args' in h);
        const before = { command: h.command, args: h.args };
        h.command = newCommand;
        delete h.args;
        touched.push({ event: eventName, groupIndex: i, hookIndex: j, already, before, after: { command: h.command } });
      }
    }
  }
  if (touched.length === 0) {
    throw Error('SessionStart 또는 UserPromptSubmit에서 지금상태.js 훅 항목을 찾지 못했습니다.');
  }
  if (touched.every((t) => t.already)) {
    return { settingsPath, exePath, command: newCommand, 바뀜: false, backupPath: null, touched };
  }

  // 다른 영역이 전혀 바뀌지 않았는지 구조 검증
  const stripTargets = (cfg) => {
    const clone = JSON.parse(JSON.stringify(cfg));
    for (const eventName of ['SessionStart', 'UserPromptSubmit']) {
      const list = clone.hooks && Array.isArray(clone.hooks[eventName]) ? clone.hooks[eventName] : [];
      for (const group of list) {
        if (!group || !Array.isArray(group.hooks)) continue;
        group.hooks = group.hooks.map((h) => (지금상태훅인가(h) ? { __TARGET__: true, timeout: h.timeout } : h));
      }
    }
    return JSON.stringify(clone);
  };
  if (stripTargets(original) !== stripTargets(updated)) {
    throw Error('안전 검사 실패: 지금상태 훅 외의 다른 설정 항목이 변경되었습니다.');
  }

  const backupPath = `${settingsPath}.bak-${타임스탬프()}-now-hook`;
  fs.writeFileSync(backupPath, raw, { flag: 'wx' });

  const eol = raw.includes('\r\n') ? '\r\n' : '\n';
  const trailingNewline = raw.endsWith('\n') ? eol : '';
  const nextText = JSON.stringify(updated, null, 2).replace(/\n/g, eol) + trailingNewline;
  // 직렬화 검증
  const reparsed = JSON.parse(nextText);
  if (stripTargets(original) !== stripTargets(reparsed)) {
    throw Error('재파싱 안전 검사 실패: 대상 외 설정이 달라졌습니다.');
  }
  atomicWriteFile(settingsPath, nextText);
  // 디스크 재읽기 검증
  const diskCheck = JSON.parse(fs.readFileSync(settingsPath, 'utf8'));
  if (stripTargets(original) !== stripTargets(diskCheck)) {
    throw Error('디스크 검증 실패: 기록된 settings.json을 복구하세요: ' + backupPath);
  }
  return { settingsPath, exePath, command: newCommand, 바뀜: true, backupPath, touched };
}

function optValue(args, flag) {
  const i = args.indexOf(flag);
  if (i < 0) return undefined;
  if (!args[i + 1]) throw Error(`${flag} 뒤에 값이 필요합니다.`);
  return args[i + 1];
}

if (require.main === module) {
  const args = process.argv.slice(2);
  try {
    if (args.includes('--경로')) {
      console.log(설치경로());
    } else if (args.includes('--훅전환')) {
      const needInstall = args.includes('--build') || args.includes('--from') || !fs.existsSync(optValue(args, '--실행파일') || 설치경로());
      const installed = needInstall ? install(args) : null;
      const switched = 훅전환({
        설정: optValue(args, '--설정'),
        실행파일: optValue(args, '--실행파일') || installed?.file,
      });
      console.log(JSON.stringify({ installed, switched }, null, 2));
    } else {
      console.log(JSON.stringify(install(args.filter((a) => a !== '--build')), null, 2));
    }
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}

module.exports = { build, install, 훅전환, 설치경로, 설치폴더, 산출물경로, 실행검증, fallback저장, 지금상태훅인가 };
