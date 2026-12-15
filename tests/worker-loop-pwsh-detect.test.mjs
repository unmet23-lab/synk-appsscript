// Win32 브리지의 PowerShell 7 탐지(tools/worker-loop/win32-wal-legacy.cjs의 createPowerShellFinder)를 가짜 spawnSync로 흉내 낸다.
// 12-16 바쁜 PC에서 탐지가 20초 한도를 한 번 넘기자 그 결과를 프로세스가 끝날 때까지 「없음」으로 기억해
// JS 쪽 WAL 시험 8건이 연달아 깨졌다(현장노트 시험_화면확인 win-only-tests-1216). 실제 pwsh를 부르지 않아 어느 OS에서나 돈다.
import test from 'node:test';
import assert from 'node:assert/strict';
import wal from '../tools/worker-loop/win32-wal-legacy.cjs';

const DETECT_ARGS = ['-NoProfile', '-NonInteractive', '-Command', '$PSVersionTable.PSVersion.Major'];
const spawnError = (code) => Object.assign(new Error(`spawnSync pwsh ${code}`), { code });
// 이 PC의 Node 26이 실제로 돌려준 모양: 시간 초과는 ETIMEDOUT과 SIGTERM, 없는 실행 파일은 ENOENT와 status null이다.
const reply = {
  printed: (stdout) => ({ status: 0, signal: null, stdout, stderr: '' }),
  found: (major) => reply.printed(`${major}\r\n`),
  timeout: () => ({ status: null, signal: 'SIGTERM', stdout: '', stderr: '', error: spawnError('ETIMEDOUT') }),
  missing: () => ({ status: null, signal: null, stdout: null, stderr: null, error: spawnError('ENOENT') }),
};
// 판 번호 7을 찍었더라도 종료 코드가 0이 아니거나, 신호로 끝났거나, spawn 오류가 붙으면 믿지 않고 다음 호출에서 다시 찾는다.
// 마지막 줄은 자식은 7을 찍고 끝났는데 손자 프로세스가 출력 파이프를 붙든 채 한도를 넘긴 경우로, 이 PC의 Node 26이 실제로 이렇게 돌려줬다.
const UNSETTLED = [
  [{ status: 1, signal: null, stdout: '', stderr: 'Out of memory.' }, /\(status 1\).*Out of memory/],
  [{ status: 1, signal: null, stdout: '7\r\n', stderr: '' }, /\(status 1\)/],
  [{ status: null, signal: 'SIGKILL', stdout: '7\r\n', stderr: '' }, /\(signal SIGKILL\)/],
  [{ status: null, signal: null, stdout: null, stderr: null, error: spawnError('EACCES') }, /\(EACCES\)/],
  [{ status: 0, signal: null, stdout: '7\r\n', stderr: '', error: spawnError('ETIMEDOUT') }, /\(ETIMEDOUT\)/],
];
// 정상 종료했지만 판 번호 하나가 아닌 출력. 숫자로만 바꿔 7과 견주면 빈 문자열과 글자는 「7 미만」으로 굳고, 7.4는 판 번호로 잘못 받는다.
const GARBLED = ['', 'unknown', '7.4', 'WARNING: 프로필을 읽지 못했다\r\n7'];

function finder(...replies) {
  const calls = [];
  const find = wal.createPowerShellFinder((exe, args, options) => {
    calls.push({ exe, args, timeout: options.timeout });
    assert.ok(replies.length, '기억했어야 할 탐지를 다시 불렀다');
    return replies.shift();
  });
  return { find, calls };
}

test('PowerShell 7 탐지가 시간 초과로 끝나면 기억하지 않고 다음 호출에서 다시 찾는다', () => {
  const { find, calls } = finder(reply.timeout(), reply.timeout(), reply.found(7));
  assert.throws(find, /PowerShell 7 탐지가 끝나지 않았다\(ETIMEDOUT\)/);
  assert.throws(find, /\(ETIMEDOUT\)/);
  assert.deepEqual(find(), { exe: 'pwsh', major: '7' });
  assert.equal(calls.length, 3);
  // GA2·CA1: 다시 찾을 때도 pwsh만 부르고 5.1(powershell.exe)로 내려가지 않으며, 한도는 그대로 20초다.
  for (const call of calls) assert.deepEqual(call, { exe: 'pwsh', args: DETECT_ARGS, timeout: 20000 });
});

test('비정상 종료, 신호 종료, spawn 오류, 알아볼 수 없는 출력도 일시적 실패로 보고 다음 호출에서 다시 찾는다', () => {
  for (const [first, why] of UNSETTLED) {
    const { find, calls } = finder(first, reply.found(7));
    assert.throws(find, why, JSON.stringify(first));
    assert.deepEqual(find(), { exe: 'pwsh', major: '7' }, JSON.stringify(first));
    assert.equal(calls.length, 2, JSON.stringify(first));
  }
  for (const stdout of GARBLED) {
    const { find, calls } = finder(reply.printed(stdout), reply.found(7));
    assert.throws(find, /PowerShell 7 탐지가 끝나지 않았다\(status 0\)/, JSON.stringify(stdout));
    assert.deepEqual(find(), { exe: 'pwsh', major: '7' }, JSON.stringify(stdout));
    assert.equal(calls.length, 2, JSON.stringify(stdout));
  }
});

test('pwsh가 정말 없거나 7 미만이면 「없음」을 기억해 다시 찾지 않고 바로 false를 낸다', () => {
  for (const first of [reply.missing(), reply.found(6)]) {
    const { find, calls } = finder(first);
    assert.equal(find(), false);
    assert.equal(find(), false);
    assert.equal(find(), false);
    assert.equal(calls.length, 1);
  }
});

test('찾은 pwsh는 그대로 기억해 다음 호출부터 탐지 없이 같은 셸을 쓴다', () => {
  const { find, calls } = finder(reply.found(7));
  const shell = find();
  assert.deepEqual(shell, { exe: 'pwsh', major: '7' });
  assert.equal(find(), shell);
  assert.equal(find(), shell);
  assert.equal(calls.length, 1);
});
