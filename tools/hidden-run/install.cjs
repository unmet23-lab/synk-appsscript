#!/usr/bin/env node
'use strict';
/**
 * 숨김실행 Rust 판(synk-hidden-run.exe)을 빌드·검증해 %LOCALAPPDATA%\SYNK\hidden-run\synk-hidden-run.exe에 설치한다.
 *
 *   node tools/hidden-run/install.cjs [--build]         cargo build --release --locked 후 설치(기본)
 *   node tools/hidden-run/install.cjs --from <exe>      이미 빌드한 실행 파일을 설치
 *   node tools/hidden-run/install.cjs --경로            설치 경로만 출력
 *   node tools/hidden-run/install.cjs --예약전환        Windows 작업 스케줄러의 숨김실행.py 항목 미리보기(dry-run)
 *   node tools/hidden-run/install.cjs --예약전환 --실행 실제 예약 작업 액션 전환(명시 시에만 실행)
 */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');

const NAME = process.platform === 'win32' ? 'synk-hidden-run.exe' : 'synk-hidden-run';
const TARGET = 'synk-hidden-run';

function 설치경로() {
  const base = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
  return path.join(base, 'SYNK', 'hidden-run', NAME);
}

const sha256 = (buf) => crypto.createHash('sha256').update(buf).digest('hex');

function peSubsystem(buf) {
  if (buf.length < 0x40 || buf[0] !== 0x4d || buf[1] !== 0x5a) return null;
  const peOffset = buf.readUInt32LE(0x3c);
  if (peOffset + 24 + 70 > buf.length) return null;
  if (buf.toString('ascii', peOffset, peOffset + 4) !== 'PE\0\0') return null;
  const optOffset = peOffset + 24;
  return buf.readUInt16LE(optOffset + 68);
}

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
    throw Error(`synk-hidden-run 실행 파일이 둘 이상 빌드됐습니다: ${[...found].join(', ')}`);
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
  if (!exe) throw Error('cargo 출력에서 synk-hidden-run 실행 파일 경로를 찾지 못했습니다.');
  return path.resolve(cwd, exe);
}

function 실행검증(file, 이름 = file) {
  const bytes = fs.readFileSync(file);
  if (bytes.length === 0) throw Error(`빈 파일은 설치하지 않습니다: ${이름}`);
  if (process.platform === 'win32') {
    if (!(bytes[0] === 0x4d && bytes[1] === 0x5a)) throw Error(`Windows 실행 파일(MZ)이 아닙니다: ${이름}`);
    const sub = peSubsystem(bytes);
    if (sub !== 2) throw Error(`Windows GUI 서브시스템(2)이 아닙니다(실제=${sub}): ${이름}`);
  }
  // 1차: 인자 없음 -> 종료 코드 2
  const empty = spawnSync(file, [], { windowsHide: true, timeout: 10_000 });
  if (empty.error) throw Error(`시험 실행 실패: ${empty.error.message}`);
  if (empty.status !== 2) throw Error(`인자 없음 종료 코드가 2가 아닙니다: ${empty.status}`);

  // 2차: 정상 실행 + 워크트리 로그 경로 + 타임아웃(124) 검증
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'hidden-run-install-smoke-'));
  try {
    const mainGit = path.join(tmp, 'main', '.git');
    const wtGit = path.join(mainGit, 'worktrees', 'ops');
    const wt = path.join(tmp, 'ops');
    fs.mkdirSync(wtGit, { recursive: true });
    fs.mkdirSync(path.join(wt, 'tools', 'sub'), { recursive: true });
    fs.writeFileSync(path.join(wtGit, 'commondir'), '../..\n');
    fs.writeFileSync(path.join(wt, '.git'), `gitdir: ${wtGit}\n`);

    const okScript = path.join(wt, 'tools', 'sub', 'smoke.js');
    fs.writeFileSync(okScript, "process.stdout.write('ok:' + process.argv.slice(2).join(',')); process.stderr.write('warn'); process.exit(5);\n");
    const r1 = spawnSync(file, ['--뿌리', wt, '--노드', process.execPath, 'tools/sub/smoke.js', 'a', 'b'], {
      cwd: tmp, windowsHide: true, timeout: 10_000,
    });
    if (r1.error || r1.status !== 5) throw Error(`정상 실행 시험 실패(종료 ${r1.status}): ${r1.error?.message || ''}`);
    const log1 = fs.readFileSync(path.join(mainGit, 'synk-숨김실행', 'sub-smoke.log'), 'utf8');
    if (log1 !== 'ok:a,b\n--- stderr ---\nwarn\n--- 종료 5 ---\n') {
      throw Error(`로그 형식이 다릅니다: ${JSON.stringify(log1)}`);
    }

    const slowScript = path.join(wt, 'tools', 'hang.js');
    fs.writeFileSync(slowScript, "process.stdout.write('before-timeout'); setTimeout(() => {}, 20000);\n");
    const r2 = spawnSync(file, ['--한도', '2', '--뿌리', wt, '--노드', process.execPath, 'tools/hang.js'], {
      cwd: tmp, windowsHide: true, timeout: 10_000,
    });
    if (r2.error || r2.status !== 124) throw Error(`타임아웃 시험 실패(종료 ${r2.status}): ${r2.error?.message || ''}`);
    const log2 = fs.readFileSync(path.join(mainGit, 'synk-숨김실행', 'hang.log'), 'utf8');
    if (log2 !== 'before-timeout\n--- stderr ---\n\n2초 안에 끝나지 않아 멈췄다\n--- 종료 124 ---\n') {
      throw Error(`타임아웃 로그가 다릅니다: ${JSON.stringify(log2)}`);
    }
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

function 유효한실행파일인가(file, verifyFn = 실행검증) {
  let bytes;
  try { bytes = fs.readFileSync(file); } catch { return false; }
  if (bytes.length === 0) return false;
  if (process.platform === 'win32') {
    if (!(bytes[0] === 0x4d && bytes[1] === 0x5a)) return false;
    if (peSubsystem(bytes) !== 2) return false;
  }
  try {
    verifyFn(file, file);
    return true;
  } catch {
    return false;
  }
}

function 구본목록(file) {
  const dir = path.dirname(file);
  const prefix = `${path.basename(file)}.`;
  let names = [];
  try { names = fs.readdirSync(dir); } catch { return []; }
  return names
    .filter((name) => name.startsWith(prefix) && name.endsWith('.old.exe'))
    .map((name) => {
      const full = path.join(dir, name);
      let mtimeMs = 0;
      try { mtimeMs = fs.statSync(full).mtimeMs; } catch { /* 무시 */ }
      return { name, full, mtimeMs };
    })
    .sort((a, b) => b.mtimeMs - a.mtimeMs || b.name.localeCompare(a.name));
}

/**
 * 라이브 설치 경로(file)가 비어 있고 같은 폴더에 유효한 *.old.exe가 남아 있으면
 * 후보 검증·교체 전에 가장 최신의 유효 구본(실행 검증 통과)을 라이브 경로로 원자적 복원한다.
 * fs.linkSync는 대상 경로가 검증 도중 이미 채워졌으면 EEXIST로 실패해 기존 파일을 덮어쓰지 않는다.
 * 원본 *.old.exe는 유지해 --from이 구본을 직접 가리켜도 안전하게 읽을 수 있고, 성공 반환 시 만료구본정리가 정리한다.
 */
function 누락구본복원(file, verifyFn = 실행검증) {
  if (fs.existsSync(file)) return null;
  for (const item of 구본목록(file)) {
    if (!유효한실행파일인가(item.full, verifyFn)) continue;
    try {
      fs.linkSync(item.full, file);
      return item.full;
    } catch (e) {
      if (e && e.code === 'EEXIST') return null;
      /* 그 밖의 하드 링크 실패 시 다음 후보 시도(부분 복사 파일 노출 금지) */
    }
  }
  return null;
}

/** file이 정상 존재하고 최종 SHA-256까지 검증된 성공 반환 직전에만 남은 만료 *.old.exe를 조용히 정리한다. */
function 만료구본정리(file) {
  if (!fs.existsSync(file)) return;
  for (const item of 구본목록(file)) {
    try { fs.unlinkSync(item.full); } catch { /* 실행 중이면 다음 설치 때 정리 */ }
  }
}

function install(args = [], options = {}) {
  const fromAt = args.indexOf('--from');
  if (fromAt >= 0 && !args[fromAt + 1]) throw Error('--from 뒤에 실행 파일 경로가 필요합니다.');
  const verifyFn = typeof options.verifyFn === 'function' ? options.verifyFn : 실행검증;
  const file = path.resolve(options.targetFile || 설치경로());
  fs.mkdirSync(path.dirname(file), { recursive: true });
  // --from이 구본을 가리킬 때 복원 직후 동시 설치의 구본 정리로 ENOENT가 나지 않도록 먼저 바이트를 확보한다.
  const explicitCandidate = fromAt >= 0 ? path.resolve(args[fromAt + 1]) : null;
  const preReadBytes = explicitCandidate ? (() => { try { return fs.readFileSync(explicitCandidate); } catch { return null; } })() : null;
  // 후보 검증 전에 라이브 경로가 비어 있고 *.old.exe가 남아 있으면 덮어쓰기 없이 원자적으로 먼저 복원한다.
  const restoredFrom = 누락구본복원(file, verifyFn);
  const candidate = explicitCandidate || build();
  const bytes = preReadBytes ?? fs.readFileSync(candidate);
  const digest = sha256(bytes);
  const staging = `${file}.${crypto.randomUUID()}.tmp.exe`;
  const done = (바뀜) => {
    만료구본정리(file);
    return restoredFrom ? { file, 원본: candidate, sha256: digest, 바뀜, 복원원본: restoredFrom } : { file, 원본: candidate, sha256: digest, 바뀜 };
  };
  try {
    fs.writeFileSync(staging, bytes, { flag: 'wx' });
    if (sha256(fs.readFileSync(staging)) !== digest) throw Error('임시 파일 SHA-256이 원본과 다릅니다.');
    verifyFn(staging, candidate);
    if (fs.existsSync(file) && sha256(fs.readFileSync(file)) === digest) return done(false);
    let last;
    for (let i = 0; i < 5; i++) {
      try { fs.renameSync(staging, file); last = null; break; } catch (e) {
        last = e;
        if (!['EBUSY', 'EPERM', 'EACCES'].includes(e.code)) break;
        Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50 * (i + 1));
      }
    }
    if (last) {
      if (fs.existsSync(file) && sha256(fs.readFileSync(file)) === digest) return done(false);
      throw last;
    }
    if (sha256(fs.readFileSync(file)) !== digest) throw Error('설치한 파일 SHA-256이 원본과 다릅니다.');
    return done(true);
  } finally {
    fs.rmSync(staging, { force: true });
  }
}

/**
 * Windows 작업 스케줄러의 숨김실행.py 호출 항목을 점검(dry-run)하거나 명시 시(--실행) 전환한다.
 */
function runPowerShellUtf8(script) {
  const wrapped = `[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)\n$OutputEncoding = [System.Text.UTF8Encoding]::new($false)\n${script}`;
  const encoded = Buffer.from(wrapped, 'utf16le').toString('base64');
  return spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-EncodedCommand', encoded], {
    encoding: 'utf8', windowsHide: true, timeout: 30_000, maxBuffer: 16 * 1024 * 1024,
  });
}

const psQuote = (s) => `'${String(s).replace(/'/g, "''")}'`;

// detached: true 장기 도우미 프로세스를 띄우는 예약(자동화서버 받기·티스토리 세션 유지·운영 사본 갱신)은
// Job Object KILL_ON_JOB_CLOSE로 도우미가 함께 종료되지 않도록 기존 숨김실행.py를 유지한다.
const 분리자식유지스크립트 = /(?:(?:^|[\\/])tools[\\/]|^)(?:자동화서버[\\/]받기\.cjs|티스토리세션유지\.js|운영사본\.js)$/i;
const 분리자식유지제외사유 = '분리 자식 프로세스 유지 필요(숨김실행.py 유지)';

function 인자토큰나누기(rawArgs) {
  const tokens = [];
  const re = /"([^"]*)"|'([^']*)'|(\S+)/g;
  let m;
  while ((m = re.exec(String(rawArgs || ''))) !== null) {
    tokens.push(m[1] ?? m[2] ?? m[3]);
  }
  return tokens;
}

function 분리자식유지대상인가(nextArgs) {
  return 인자토큰나누기(nextArgs).some((tok) => 분리자식유지스크립트.test(tok));
}

function 원시전환인자추출(args) {
  const m = /숨김실행\.py["']?\s+(.*)$/.exec(String(args || ''));
  return m ? m[1].trim() : null;
}

function 전환인자추출(args) {
  const nextArgs = 원시전환인자추출(args);
  if (!nextArgs || 분리자식유지대상인가(nextArgs)) return null;
  return nextArgs;
}

function 안전파일명(task) {
  return String(task).replace(/^[\\]+/, '').replace(/[\\/:*?"<>|]+/g, '__') || 'task';
}

function 기본백업폴더() {
  const base = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
  const now = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
  return path.join(base, 'synk', 'ops', '예약백업', `before-hidden-run-${stamp}`);
}

function 예약전환({ 실행 = false, exe = 설치경로(), 백업폴더 = null } = {}) {
  if (process.platform !== 'win32') throw Error('--예약전환은 Windows에서만 지원합니다.');
  if (!fs.existsSync(exe)) throw Error(`설치된 실행 파일이 없습니다: ${exe}`);
  const psInspect = `
$ErrorActionPreference = 'Stop'
$tasks = @(Get-ScheduledTask | Where-Object {
  @($_.Actions | Where-Object { $_.Arguments -like '*숨김실행.py*' }).Count -gt 0
})
$out = foreach ($t in $tasks) {
  for ($idx = 0; $idx -lt $t.Actions.Count; $idx++) {
    $a = $t.Actions[$idx]
    if ($a.Arguments -like '*숨김실행.py*') {
      [PSCustomObject]@{
        TaskPath = $t.TaskPath
        TaskName = $t.TaskName
        ActionIndex = $idx
        ActionsCount = $t.Actions.Count
        Execute = $a.Execute
        Arguments = $a.Arguments
        WorkingDirectory = $a.WorkingDirectory
      }
    }
  }
}
@($out) | ConvertTo-Json -Depth 4
`;
  const r = runPowerShellUtf8(psInspect);
  if (r.error || r.status !== 0) {
    throw Error(`예약 작업 조회 실패: ${r.error?.message || r.stderr}`);
  }
  const parsed = r.stdout.trim() ? JSON.parse(r.stdout) : [];
  const items = Array.isArray(parsed) ? parsed : [parsed];
  const plans = items.map((item) => {
    const rawNextArgs = 원시전환인자추출(item.Arguments);
    const keepPy = Boolean(rawNextArgs && 분리자식유지대상인가(rawNextArgs));
    const nextArgs = keepPy ? null : rawNextArgs;
    const plan = {
      task: `${item.TaskPath}${item.TaskName}`,
      taskPath: item.TaskPath,
      taskName: item.TaskName,
      actionIndex: item.ActionIndex,
      actionsCount: item.ActionsCount,
      before: { execute: item.Execute, arguments: item.Arguments, workingDirectory: item.WorkingDirectory },
      after: nextArgs ? { execute: exe, arguments: nextArgs, workingDirectory: item.WorkingDirectory } : null,
    };
    if (keepPy) plan.사유 = 분리자식유지제외사유;
    return plan;
  });
  if (!실행) {
    return { 모드: 'dry-run', 대상수: plans.length, 전환가능수: plans.filter((p) => p.after).length, 안내: '실제 변경은 --예약전환 --실행 을 명시해야 수행합니다.', plans };
  }
  const targets = plans.filter((p) => p.after);
  if (targets.length === 0) {
    return { 모드: 'applied', 전환수: 0, 백업폴더: null, applied: [] };
  }
  const backupDir = 백업폴더 ? path.resolve(백업폴더) : 기본백업폴더();
  fs.mkdirSync(backupDir, { recursive: true });
  const uniqueTasks = [...new Map(targets.map((p) => [p.task, p])).values()];
  const backupLines = ['$ErrorActionPreference = \'Stop\''];
  const backupFiles = [];
  for (const t of uniqueTasks) {
    const outXml = path.join(backupDir, `${안전파일명(t.task)}.xml`);
    backupFiles.push(outXml);
    backupLines.push(
      `$xml = Export-ScheduledTask -TaskPath ${psQuote(t.taskPath)} -TaskName ${psQuote(t.taskName)}`,
      `[System.IO.File]::WriteAllText(${psQuote(outXml)}, $xml, [System.Text.UTF8Encoding]::new($false))`
    );
  }
  const b = runPowerShellUtf8(backupLines.join('\n'));
  if (b.error || b.status !== 0) {
    throw Error(`예약 XML 백업 실패(전환 중단): ${b.error?.message || b.stderr}`);
  }
  for (const f of backupFiles) {
    if (!fs.existsSync(f) || fs.statSync(f).size === 0) {
      throw Error(`예약 XML 백업 파일이 비어 있어 전환을 중단합니다: ${f}`);
    }
  }
  const applied = [];
  const byTask = new Map();
  for (const plan of targets) {
    if (!byTask.has(plan.task)) byTask.set(plan.task, []);
    byTask.get(plan.task).push(plan);
  }
  for (const [taskKey, taskPlans] of byTask.entries()) {
    const { taskPath, taskName } = taskPlans[0];
    const replaceCases = taskPlans.map((p) => {
      const wdArg = p.after.workingDirectory ? ` -WorkingDirectory ${psQuote(p.after.workingDirectory)}` : '';
      return `  if ($idx -eq ${p.actionIndex}) { $nextActions += (New-ScheduledTaskAction -Execute ${psQuote(p.after.execute)} -Argument ${psQuote(p.after.arguments)}${wdArg}); continue }`;
    }).join('\n');
    const psApply = `
$ErrorActionPreference = 'Stop'
$t = Get-ScheduledTask -TaskPath ${psQuote(taskPath)} -TaskName ${psQuote(taskName)}
$nextActions = @()
for ($idx = 0; $idx -lt $t.Actions.Count; $idx++) {
${replaceCases}
  $nextActions += $t.Actions[$idx]
}
Set-ScheduledTask -TaskPath ${psQuote(taskPath)} -TaskName ${psQuote(taskName)} -Action $nextActions | Out-Null
`;
    const u = runPowerShellUtf8(psApply);
    if (u.error || u.status !== 0) throw Error(`예약 전환 실패(${taskKey}): ${u.error?.message || u.stderr}`);
    applied.push(taskKey);
  }
  return { 모드: 'applied', 전환수: applied.length, 백업폴더: backupDir, applied };
}

if (require.main === module) {
  const args = process.argv.slice(2);
  try {
    if (args.includes('--경로')) {
      console.log(설치경로());
    } else if (args.includes('--예약전환')) {
      const backupIdx = args.indexOf('--백업폴더');
      const 백업폴더 = backupIdx >= 0 ? args[backupIdx + 1] : null;
      console.log(JSON.stringify(예약전환({ 실행: args.includes('--실행'), 백업폴더 }), null, 2));
    } else {
      console.log(JSON.stringify(install(args.filter((a) => a !== '--build')), null, 2));
    }
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}

module.exports = { build, install, 예약전환, 설치경로, 산출물경로, 실행검증, peSubsystem, psQuote, 전환인자추출, 분리자식유지대상인가, 누락구본복원, 만료구본정리 };
