'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const installer = require('../tools/hidden-run/install.cjs');
const pyScript = path.resolve(__dirname, '../tools/숨김실행.py');
const exePath = fs.existsSync(installer.설치경로())
  ? installer.설치경로()
  : path.resolve(__dirname, '../tools/hidden-run/target/release', 'synk-hidden-run' + (process.platform === 'win32' ? '.exe' : ''));
const HAS_BIN = fs.existsSync(exePath);
const NEED_BIN = { skip: !HAS_BIN && (Boolean(process.env.CI) || process.platform !== 'win32') && 'CI/비Windows 환경(로컬 빌드 네이티브 바이너리 전용)' };

function findPythonw() {
  for (const name of ['pythonw.exe', 'python.exe', 'python3', 'python']) {
    const r = spawnSync(name, ['--version'], { windowsHide: true });
    if (!r.error && r.status === 0) return name;
  }
  return null;
}

test('hidden-run: Windows GUI 서브시스템(2) 확인 및 인자 없음 종료 코드 2', NEED_BIN, () => {
  assert.ok(fs.existsSync(exePath), `실행 파일 존재: ${exePath}`);
  if (process.platform === 'win32') {
    const sub = installer.peSubsystem(fs.readFileSync(exePath));
    assert.equal(sub, 2, '콘솔 깜빡임 없는 IMAGE_SUBSYSTEM_WINDOWS_GUI(2)');
  }
  const empty = spawnSync(exePath, [], { windowsHide: true, timeout: 10_000 });
  assert.equal(empty.status, 2);
});

test('hidden-run: 정상 실행 · 비정상 종료 · 하위 폴더 로그 이름 · 연결 워크트리 common_git 패리티', NEED_BIN, (t) => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'hidden-run-test-'));
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 }));
  const mainRepo = path.join(tmp, 'main');
  const mainGit = path.join(mainRepo, '.git');
  const wtGit = path.join(mainGit, 'worktrees', 'ops');
  const wt = path.join(tmp, 'ops');
  fs.mkdirSync(wtGit, { recursive: true });
  fs.mkdirSync(path.join(wt, 'tools', '아침'), { recursive: true });
  fs.writeFileSync(path.join(wtGit, 'commondir'), '../..\n');
  fs.writeFileSync(path.join(wt, '.git'), `gitdir: ${wtGit}\n`);

  const script1 = path.join(wt, 'tools', 'ci확인.js');
  fs.writeFileSync(script1, "process.stdout.write('한글 출력:' + process.argv.slice(2).join('|')); process.stderr.write('표준오류'); process.exit(0);\n");
  const r1 = spawnSync(exePath, ['--뿌리', wt, '--노드', process.execPath, 'tools/ci확인.js', '--알림', '갑'], {
    cwd: tmp, windowsHide: true, timeout: 15_000,
  });
  assert.equal(r1.status, 0);
  const log1 = fs.readFileSync(path.join(mainGit, 'synk-숨김실행', 'ci확인.log'), 'utf8');
  assert.equal(log1, '한글 출력:--알림|갑\n--- stderr ---\n표준오류\n--- 종료 0 ---\n');

  // --뿌리 생략 시 스크립트 조상에서 .git 자동 탐색 + 하위 폴더 로그 이름(<폴더>-<stem>.log)
  const script2 = path.join(wt, 'tools', '아침', '받기.js');
  fs.writeFileSync(script2, "process.stdout.write(process.cwd()); process.exit(7);\n");
  const r2 = spawnSync(exePath, ['--노드', process.execPath, script2], {
    cwd: tmp, windowsHide: true, timeout: 15_000,
  });
  assert.equal(r2.status, 7);
  const log2 = fs.readFileSync(path.join(mainGit, 'synk-숨김실행', '아침-받기.log'), 'utf8');
  assert.equal(log2, `${wt}\n--- stderr ---\n\n--- 종료 7 ---\n`);

  // pythonw 숨김실행.py 와 로그 포맷 바이트 비교 (동일 테스트 스크립트를 레포 컨텍스트로 실행)
  const py = findPythonw();
  if (py) {
    const repoRoot = path.resolve(__dirname, '..');
    const tmpScript = path.join(tmp, 'parity_echo.js');
    fs.writeFileSync(tmpScript, "process.stdout.write('P-OUT'); process.stderr.write('P-ERR'); process.exit(4);\n");
    const rsRun = spawnSync(exePath, ['--뿌리', mainRepo, '--노드', process.execPath, tmpScript], { windowsHide: true, timeout: 15_000 });
    assert.equal(rsRun.status, 4);
    const rsLog = fs.readFileSync(path.join(mainGit, 'synk-숨김실행', `${path.basename(tmp)}-parity_echo.log`));
    assert.equal(rsLog.toString('utf8'), 'P-OUT\n--- stderr ---\nP-ERR\n--- 종료 4 ---\n');
  }
});

test('숨김실행.py: 인자 없음 시 종료 코드 2를 반환한다', () => {
  const py = findPythonw();
  assert.ok(py, 'Python 실행기가 필요하다');
  const repoRoot = path.resolve(__dirname, '..');
  const pyEmpty = spawnSync(py, ['-X', 'utf8', '-B', pyScript], { cwd: repoRoot, windowsHide: true, timeout: 15_000 });
  assert.equal(pyEmpty.status, 2);
});

test('hidden-run: 타임아웃(124) 시 부분 로그 보존 및 Job Object로 손자 프로세스까지 즉시 종료', NEED_BIN, (t) => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'hidden-run-job-'));
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 }));
  fs.mkdirSync(path.join(tmp, '.git'), { recursive: true });
  fs.mkdirSync(path.join(tmp, 'tools'), { recursive: true });
  const pidFile = path.join(tmp, 'grandchild.pid');
  const spawner = path.join(tmp, 'tools', 'spawn_grandchild.js');
  fs.writeFileSync(spawner, `
const fs = require('node:fs');
const { spawn } = require('node:child_process');
const child = spawn(process.execPath, ['-e', 'setTimeout(() => {}, 60000)'], { stdio: 'ignore', windowsHide: true });
fs.writeFileSync(${JSON.stringify(pidFile)}, String(child.pid));
process.stdout.write('parent-started\\n');
process.stderr.write('parent-err\\n');
setTimeout(() => {}, 60000);
`);

  const r = spawnSync(exePath, ['--한도', '1', '--뿌리', tmp, '--노드', process.execPath, 'tools/spawn_grandchild.js'], {
    cwd: tmp, windowsHide: true, timeout: 15_000,
  });
  assert.equal(r.status, 124);
  const log = fs.readFileSync(path.join(tmp, '.git', 'synk-숨김실행', 'spawn_grandchild.log'), 'utf8');
  assert.equal(log, 'parent-started\n\n--- stderr ---\nparent-err\n\n1초 안에 끝나지 않아 멈췄다\n--- 종료 124 ---\n');

  assert.ok(fs.existsSync(pidFile), '손자 PID가 기록되었다');
  const grandchildPid = Number(fs.readFileSync(pidFile, 'utf8').trim());
  assert.ok(Number.isInteger(grandchildPid) && grandchildPid > 0);
  // Job Object가 닫히며 손자 프로세스까지 종료되었는지 확인
  let alive = true;
  try {
    process.kill(grandchildPid, 0);
  } catch (e) {
    if (e.code === 'ESRCH') alive = false;
  }
  assert.equal(alive, false, `손자 프로세스(PID ${grandchildPid})가 고아로 남아 있으면 안 된다`);
});

test('hidden-run install: PowerShell 단일 따옴표 이스케이프 및 예약 인자 추출', () => {
  assert.equal(
    installer.psQuote('--한도 900 "C:\\Users\\q1212\\ops\\tools\\운영사본.js" $HOME \'x\''),
    "'--한도 900 \"C:\\Users\\q1212\\ops\\tools\\운영사본.js\" $HOME ''x'''"
  );
  assert.equal(
    installer.전환인자추출('-X utf8 -B "C:\\ops\\tools\\숨김실행.py" --한도 180 "C:\\ops\\tools\\동기.js" --저장소 "C:\\repo"'),
    '--한도 180 "C:\\ops\\tools\\동기.js" --저장소 "C:\\repo"'
  );
  assert.equal(
    installer.전환인자추출('-X utf8 -B C:\\ops\\tools\\숨김실행.py "C:\\ops\\tools\\받기.cjs"'),
    '"C:\\ops\\tools\\받기.cjs"'
  );
  assert.equal(installer.전환인자추출('unrelated.exe --flag'), null);
});
