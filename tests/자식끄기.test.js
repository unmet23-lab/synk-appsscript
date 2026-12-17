'use strict';
// tests/lib/자식끄기.js: 시험 본문이 깨진 길에서도 그 시험이 띄운 자식을 끄고 끝난 것을 보는 도우미(2026-12-17).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { spawn } = require('node:child_process');
const { 자식끄기 } = require('./lib/자식끄기.js');

test('자식끄기: 살아 있는 자식은 SIGKILL로 끄고 끝난 것을 본 뒤 true · 이미 끝난 자식에는 kill을 부르지 않는다', async () => {
  const 자식 = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
  try {
    await new Promise((resolve, reject) => { 자식.once('spawn', resolve); 자식.once('error', reject); });
    assert.equal(await 자식끄기(자식), true);
    assert.equal(자식.signalCode, 'SIGKILL');
    let 불림 = 0;
    자식.kill = () => { 불림 += 1; return true; };
    assert.equal(await 자식끄기(자식), true);
    assert.equal(불림, 0);
  } finally {
    if (자식.exitCode === null && 자식.signalCode === null) process.kill(자식.pid, 'SIGKILL');
  }
});

/** ChildProcess 흉내: 놓은 것(관, IPC 통로, 참조)을 차례로 적는다. */
function 가짜자식(kill) {
  const c = new EventEmitter();
  Object.assign(c, { exitCode: null, signalCode: null, connected: true, 놓음: [], kill: () => kill(c) });
  c.stdio = [0, 1, 2].map((i) => ({ destroy: () => c.놓음.push(`관${i}`) })).concat([null]);
  c.disconnect = () => { c.놓음.push('통로'); c.connected = false; };
  c.unref = () => c.놓음.push('참조');
  return c;
}

test('자식끄기: 한도 안에 끝나지 않으면 관과 IPC 통로, 참조를 놓고 false · kill이 던져도 끝남을 기다린다', async () => {
  const 안끝남 = 가짜자식(() => true);
  const 시작 = Date.now();
  assert.equal(await 자식끄기(안끝남, { 한도ms: 100 }), false);
  assert.ok(Date.now() - 시작 < 5000);
  assert.deepEqual(안끝남.놓음, ['관0', '관1', '관2', '통로', '참조']);

  const 던짐 = 가짜자식((c) => {
    setTimeout(() => { c.signalCode = 'SIGKILL'; c.emit('exit', null, 'SIGKILL'); }, 20);
    throw new Error('kill ESRCH');
  });
  assert.equal(await 자식끄기(던짐, { 한도ms: 5000 }), true);
  assert.deepEqual(던짐.놓음, [], '끝났으면 관과 참조를 건드리지 않는다');
});
