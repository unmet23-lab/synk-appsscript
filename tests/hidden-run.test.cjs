'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const installer = require('../tools/hidden-run/install.cjs');
const pyScript = path.resolve(__dirname, '../tools/숨김실행.py');
const { releasePath } = require('../tools/lib/cargo-artifact.cjs');
const builtExe = releasePath(path.resolve(__dirname, '../tools/hidden-run'), 'synk-hidden-run' + (process.platform === 'win32' ? '.exe' : ''));
const exePath = fs.existsSync(builtExe) ? builtExe : installer.설치경로();
const HAS_BIN = fs.existsSync(exePath);
const NEED_BIN = { skip: !HAS_BIN && (Boolean(process.env.CI) || process.platform !== 'win32') && 'CI/비Windows 환경(로컬 빌드 네이티브 바이너리 전용)' };

function isPidAlive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return e.code !== 'ESRCH';
  }
}

function cleanupPidFileAndDir(pidFile, tmpDir) {
  if (pidFile && fs.existsSync(pidFile)) {
    const pid = Number(fs.readFileSync(pidFile, 'utf8').trim());
    if (Number.isInteger(pid) && pid > 0) {
      try { process.kill(pid); } catch {}
    }
  }
  fs.rmSync(tmpDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
}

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

test('hidden-run: 타임아웃(124) 시 부분 로그 보존 및 Job Object로 detached 손자 프로세스까지 즉시 종료', NEED_BIN, (t) => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'hidden-run-job-'));
  const pidFile = path.join(tmp, 'grandchild.pid');
  t.after(() => cleanupPidFileAndDir(pidFile, tmp));
  fs.mkdirSync(path.join(tmp, '.git'), { recursive: true });
  fs.mkdirSync(path.join(tmp, 'tools'), { recursive: true });
  const spawner = path.join(tmp, 'tools', 'spawn_grandchild.js');
  // detached: true + stdio: 'ignore' + unref()로 Node 내부 Job에서 분리해 런처 Job Object의 종료를 검증한다.
  fs.writeFileSync(spawner, `
const fs = require('node:fs');
const { spawn } = require('node:child_process');
const child = spawn(process.execPath, ['-e', 'setTimeout(() => {}, 60000)'], {
  detached: true,
  stdio: 'ignore',
  windowsHide: true,
});
fs.writeFileSync(${JSON.stringify(pidFile)}, String(child.pid));
child.unref();
process.stdout.write('parent-started\\n');
process.stderr.write('parent-err\\n');
setTimeout(() => {}, 60000);
`);

  const r = spawnSync(exePath, ['--한도', '2', '--뿌리', tmp, '--노드', process.execPath, 'tools/spawn_grandchild.js'], {
    cwd: tmp, windowsHide: true, timeout: 15_000,
  });
  assert.equal(r.error, undefined, `타임아웃 종료 시 파이프 누수가 없어야 한다: ${r.error?.message}`);
  assert.equal(r.status, 124);
  const log = fs.readFileSync(path.join(tmp, '.git', 'synk-숨김실행', 'spawn_grandchild.log'), 'utf8');
  assert.equal(log, 'parent-started\n\n--- stderr ---\nparent-err\n\n2초 안에 끝나지 않아 멈췄다\n--- 종료 124 ---\n');

  assert.ok(fs.existsSync(pidFile), '분리 손자 PID가 기록되었다');
  const grandchildPid = Number(fs.readFileSync(pidFile, 'utf8').trim());
  assert.ok(Number.isInteger(grandchildPid) && grandchildPid > 0);
  assert.equal(isPidAlive(grandchildPid), false, `타임아웃 시 detached 손자 프로세스(PID ${grandchildPid})가 고아로 남아 있으면 안 된다`);
});

function writeDetachedSpawner(tmp, pidFile, exitCode) {
  fs.mkdirSync(path.join(tmp, '.git'), { recursive: true });
  fs.mkdirSync(path.join(tmp, 'tools'), { recursive: true });
  const spawner = path.join(tmp, 'tools', 'spawn_detached.js');
  fs.writeFileSync(spawner, `
const fs = require('node:fs');
const { spawn } = require('node:child_process');
const child = spawn(process.execPath, ['-e', 'setTimeout(() => {}, 30000)'], {
  detached: true,
  stdio: 'ignore',
  windowsHide: true,
});
fs.writeFileSync(${JSON.stringify(pidFile)}, String(child.pid));
child.unref();
process.stdout.write('detached-exit-${exitCode}\\n');
process.exit(${exitCode});
`);
}

test('hidden-run: 기본(항상) 정상 종료(exit 0)에서도 detached: true 손자 프로세스가 Job Object로 종료된다', NEED_BIN, (t) => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'hidden-run-default-kill-'));
  const pidFile = path.join(tmp, 'detached.pid');
  t.after(() => cleanupPidFileAndDir(pidFile, tmp));
  writeDetachedSpawner(tmp, pidFile, 0);

  const r = spawnSync(exePath, ['--한도', '10', '--뿌리', tmp, '--노드', process.execPath, 'tools/spawn_detached.js'], {
    cwd: tmp, windowsHide: true, timeout: 15_000,
  });
  assert.equal(r.error, undefined);
  assert.equal(r.status, 0);
  const log = fs.readFileSync(path.join(tmp, '.git', 'synk-숨김실행', 'spawn_detached.log'), 'utf8');
  assert.equal(log, 'detached-exit-0\n\n--- stderr ---\n\n--- 종료 0 ---\n');
  assert.ok(fs.existsSync(pidFile), '분리 손자 PID가 기록되었다');
  const grandchildPid = Number(fs.readFileSync(pidFile, 'utf8').trim());
  assert.ok(Number.isInteger(grandchildPid) && grandchildPid > 0);
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 150);
  assert.equal(isPidAlive(grandchildPid), false, `정상 종료 시 detached 손자(PID ${grandchildPid})도 Job Object로 종료되어야 한다`);
});

test('hidden-run: 반복 가능한 --환경 KEY=VALUE 전달(빈 값 엄격 검증) 및 잘못된 --환경 종료 코드 2', NEED_BIN, (t) => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'hidden-run-env-'));
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  fs.mkdirSync(path.join(tmp, '.git'), { recursive: true });
  fs.mkdirSync(path.join(tmp, 'tools'), { recursive: true });
  const script = path.join(tmp, 'tools', 'env_check.js');
  fs.writeFileSync(
    script,
    "process.stdout.write(JSON.stringify({ py: process.env.SYNK_PYTHON, eq: process.env.SYNK_EQ, hasEmpty: 'SYNK_EMPTY' in process.env, empty: process.env.SYNK_EMPTY, args: process.argv.slice(2) }));\n"
  );

  const ok = spawnSync(
    exePath,
    [
      '--환경', 'SYNK_PYTHON=C:\\Python314\\python.exe',
      '--환경', 'SYNK_EQ=a=b=c',
      '--환경', 'SYNK_EMPTY=',
      '--뿌리', tmp,
      '--노드', process.execPath,
      'tools/env_check.js',
      '--환경', 'passthrough',
    ],
    { cwd: tmp, windowsHide: true, timeout: 15_000 }
  );
  assert.equal(ok.status, 0);
  const log = fs.readFileSync(path.join(tmp, '.git', 'synk-숨김실행', 'env_check.log'), 'utf8');
  const [stdoutPart, rest] = log.split('\n--- stderr ---\n');
  assert.equal(rest, '\n--- 종료 0 ---\n');
  const parsed = JSON.parse(stdoutPart);
  assert.equal(parsed.py, 'C:\\Python314\\python.exe');
  assert.equal(parsed.eq, 'a=b=c');
  assert.equal(parsed.hasEmpty, true);
  assert.equal(parsed.empty, '');
  assert.deepEqual(parsed.args, ['--환경', 'passthrough']);

  for (const badArgs of [
    ['--환경'],
    ['--환경', 'NO_EQUALS', 'tools/env_check.js'],
    ['--환경', '=empty_key', 'tools/env_check.js'],
    ['--환경', '=', 'tools/env_check.js'],
  ]) {
    const r = spawnSync(exePath, badArgs, { cwd: tmp, windowsHide: true, timeout: 10_000 });
    assert.equal(r.status, 2, `잘못된 --환경 인자는 종료 코드 2여야 한다: ${JSON.stringify(badArgs)}`);
  }
});

test('hidden-run install: PowerShell 단일 따옴표 이스케이프 및 예약 인자 추출(분리 자식 2종 제외)', () => {
  assert.equal(
    installer.psQuote('--한도 900 "C:\\Users\\q1212\\ops\\tools\\운영사본.js" $HOME \'x\''),
    "'--한도 900 \"C:\\Users\\q1212\\ops\\tools\\운영사본.js\" $HOME ''x'''"
  );
  assert.equal(
    installer.전환인자추출('-X utf8 -B "C:\\ops\\tools\\숨김실행.py" --한도 180 "C:\\ops\\tools\\동기.js" --저장소 "C:\\repo"'),
    '--한도 180 "C:\\ops\\tools\\동기.js" --저장소 "C:\\repo"'
  );
  assert.equal(
    installer.전환인자추출('-X utf8 -B "C:\\ops\\tools\\숨김실행.py" --한도 840 "C:\\ops\\tools\\아침점검.js"'),
    '--한도 840 "C:\\ops\\tools\\아침점검.js"'
  );
  assert.equal(
    installer.전환인자추출('-X utf8 -B "C:\\ops\\tools\\숨김실행.py" --한도 540 "C:\\ops\\tools\\서버자동화\\받기.cjs"'),
    '--한도 540 "C:\\ops\\tools\\서버자동화\\받기.cjs"'
  );
  assert.equal(
    installer.전환인자추출('-X utf8 -B C:\\ops\\tools\\숨김실행.py "C:\\ops\\tools\\받기.cjs"'),
    '"C:\\ops\\tools\\받기.cjs"'
  );
  // detached: true 장기 도우미를 띄우는 3개 스크립트는 전환 제외(null)
  assert.equal(
    installer.전환인자추출('-X utf8 -B "C:\\ops\\tools\\숨김실행.py" --한도 540 "C:\\ops\\tools\\자동화서버\\받기.cjs"'),
    null
  );
  assert.equal(
    installer.전환인자추출('-X utf8 -B "C:\\ops\\tools\\숨김실행.py" "C:\\ops\\tools\\티스토리세션유지.js"'),
    null
  );
  assert.equal(
    installer.전환인자추출('-X utf8 -B C:\\ops\\tools\\숨김실행.py --한도 240 tools/티스토리세션유지.js --옵션'),
    null
  );
  assert.equal(
    installer.전환인자추출('-X utf8 -B "C:\\ops\\tools\\숨김실행.py" --한도 900 "C:\\ops\\tools\\운영사본.js" 갱신 --실행'),
    null
  );
  assert.equal(installer.전환인자추출('unrelated.exe --flag'), null);
});

test('hidden-run install: 설치 경로 비고 유효 *.old.exe만 있을 때 잘못된 후보로 실패해도 선제 복원 유지', NEED_BIN, (t) => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'hidden-run-restore-'));
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  const targetFile = path.join(tmp, 'install-dir', 'synk-hidden-run.exe');
  fs.mkdirSync(path.dirname(targetFile), { recursive: true });
  const validBytes = fs.readFileSync(exePath);
  const oldBackup = `${targetFile}.prev-backup.old.exe`;
  fs.writeFileSync(oldBackup, validBytes);
  // 헤더만 남은 잘린 326바이트 최신 구본은 실행 검증에서 거절되고 아래 유효 구본이 복원되어야 한다(r3 GA3)
  const truncatedOld = `${targetFile}.zzz-truncated.old.exe`;
  fs.writeFileSync(truncatedOld, validBytes.subarray(0, 326));
  const futureTime = new Date(Date.now() + 60_000);
  fs.utimesSync(truncatedOld, futureTime, futureTime);

  const fakeCandidate = path.join(tmp, 'fake-candidate.exe');
  fs.writeFileSync(fakeCandidate, 'NOT_A_VALID_PE_BINARY');

  // 시간 의존 타임아웃 스모크와 분리된 결정적 검증기(실제 유효 바이트만 통과)
  const deterministicVerify = (file) => {
    const b = fs.readFileSync(file);
    if (Buffer.compare(b, validBytes) !== 0) throw Error('검증 실패: 유효 실행 파일이 아닙니다');
  };

  assert.equal(fs.existsSync(targetFile), false, '초기에는 라이브 경로가 비어 있다');
  assert.throws(
    () => installer.install(['--from', fakeCandidate], { targetFile, verifyFn: deterministicVerify }),
    /검증 실패/,
    '잘못된 후보는 검증에서 거절되어야 한다'
  );
  assert.equal(fs.existsSync(targetFile), true, '실패하더라도 잘린 구본을 건너뛰고 유효한 .old.exe가 선제 복원돼 있어야 한다');
  assert.equal(Buffer.compare(fs.readFileSync(targetFile), validBytes), 0, '복원된 파일 내용이 기존 유효 구본과 일치해야 한다');

  // 라이브 경로가 존재하는 상태에서 또 다른 구본이 남아 있을 때: 실패 시 삭제 금지, 성공 후에만 정리
  const extraOld = `${targetFile}.extra.old.exe`;
  fs.writeFileSync(extraOld, validBytes);
  assert.throws(() => installer.install(['--from', fakeCandidate], { targetFile, verifyFn: deterministicVerify }), /검증 실패/);
  assert.equal(fs.existsSync(extraOld), true, '실패 시에는 남은 .old.exe를 지우지 않는다');
  const ok = installer.install(['--from', exePath], { targetFile, verifyFn: deterministicVerify });
  assert.equal(ok.file, targetFile);
  assert.equal(fs.existsSync(extraOld), false, '최종 검증 성공 후에만 만료 .old.exe를 정리한다');
  assert.equal(fs.existsSync(truncatedOld), false, '성공 후 잘린 만료 .old.exe도 정리한다');

  // --from으로 직접 지정한 유효 .old.exe가 복원된 경우에도 원본 링크가 유지되어 ENOENT 없이 정상 완료(r3 GA2 · r4 GA2)
  const targetFile2 = path.join(tmp, 'install-dir-2', 'synk-hidden-run.exe');
  fs.mkdirSync(path.dirname(targetFile2), { recursive: true });
  const directOld = `${targetFile2}.direct.old.exe`;
  fs.writeFileSync(directOld, validBytes);
  const ok2 = installer.install(['--from', directOld], { targetFile: targetFile2, verifyFn: deterministicVerify });
  assert.equal(ok2.file, targetFile2);
  assert.equal(ok2.복원원본, directOld);
  assert.equal(Buffer.compare(fs.readFileSync(targetFile2), validBytes), 0);
  assert.equal(fs.existsSync(directOld), false, '성공 반환 뒤 direct .old.exe도 정리된다');

  // 검증 도중 다른 프로세스가 targetFile을 먼저 배치한 경합 시 구본이 새 런처를 덮어쓰지 않아야 한다(r4 GA1)
  const targetFile3 = path.join(tmp, 'install-dir-3', 'synk-hidden-run.exe');
  fs.mkdirSync(path.dirname(targetFile3), { recursive: true });
  const raceOld = `${targetFile3}.race.old.exe`;
  fs.writeFileSync(raceOld, validBytes);
  const concurrentNewBytes = Buffer.from('CONCURRENT_NEW_LAUNCHER_SENTINEL');
  let raced = false;
  const racingVerify = (file) => {
    if (!raced && file === raceOld) {
      raced = true;
      fs.writeFileSync(targetFile3, concurrentNewBytes);
    }
    deterministicVerify(file);
  };
  assert.throws(
    () => installer.install(['--from', fakeCandidate], { targetFile: targetFile3, verifyFn: racingVerify }),
    /검증 실패/
  );
  assert.equal(
    Buffer.compare(fs.readFileSync(targetFile3), concurrentNewBytes),
    0,
    '검증 도중 배치된 새 런처를 구본이 덮어쓰면 안 된다'
  );
});

test('hidden-run install: 기본 실행검증으로 실제 런처 설치가 끝까지 통과한다', {
  skip: (process.platform !== 'win32' || !HAS_BIN) && 'Windows 로컬 빌드 바이너리 전용 설치 검증',
}, (t) => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'hidden-run-default-install-'));
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  const targetFile = path.join(tmp, 'install-dir', 'synk-hidden-run.exe');
  const res = installer.install(['--from', exePath], { targetFile });
  assert.equal(res.file, targetFile);
  assert.equal(res.바뀜, true);
  assert.equal(Buffer.compare(fs.readFileSync(targetFile), fs.readFileSync(exePath)), 0);
});
