'use strict';
// 앱을 끝낼 때 아이디어 띵킹의 저장을 기다리는지. 정리는 종료 차례(src/quit-sequence.cjs)가 첫 will-quit에서 한 번 돌린다.
// main.cjs의 will-quit 앞부분과 정리 목록의 아이디어 줄을 떼어, 실제 종료 차례 모듈과 함께 돌린다.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const {EventEmitter} = require('node:events');
const {createQuitSequence} = require('../src/quit-sequence.cjs');

const main = fs.readFileSync(require.resolve('../src/main.cjs'), 'utf8');
const start = main.indexOf("app.on('will-quit',event=>{");
const handoff = main.indexOf('  if(platformUpdate?.needsInstallHandoff())', start);
assert.ok(start >= 0 && handoff > start);
const handler = main.slice(start, handoff) + '  finishQuit();\n});';
const ideaLine = main.split(/\r?\n/).find(line => line.trim().startsWith("step('idea',0,ideaOffice,"));
const stepLine = main.split(/\r?\n/).find(line => line.trim().startsWith('const step=(key,stage,service,run)=>'));
assert.ok(ideaLine && stepLine);

function quitting(ideaOffice, options = {}) {
  const app = new EventEmitter(), finished = Promise.withResolvers(), warnings = [];
  const count = {prevented: 0, quits: 0};
  app.quit = () => { count.quits++; app.emit('will-quit', {preventDefault() { count.prevented++; }}); };
  const ctx = {app, ideaClosing: null, ideaOffice, finishQuit: finished.resolve};
  vm.runInNewContext(`${stepLine}\nfunction quitSteps(){return [${ideaLine.trim().replace(/,$/, '')}];}`, ctx);
  ctx.quitSequence = createQuitSequence({quit: () => app.quit(), steps: () => ctx.quitSteps(), log: (...args) => warnings.push(args.join(' ')), ...options});
  vm.runInNewContext(handler, ctx);
  return {app, ctx, count, warnings, finished: finished.promise};
}

for (const saveFails of [false, true]) {
  test(`앱 종료는 진행 중인 저장을 한 번 기다리고 종료 절차로 돌아간다 (저장 오류 ${saveFails})`, async () => {
    const saved = Promise.withResolvers();
    let closes = 0;
    const run = quitting({close() { closes++; return saved.promise; }});
    run.app.quit();
    run.app.quit();
    await Promise.resolve();
    assert.equal(run.count.prevented, 2);
    assert.equal(closes, 1);
    assert.ok(run.ctx.ideaClosing);
    assert.equal(run.ctx.ideaOffice, null, '끝나지 않은 종료 뒤에는 새로 만든다');
    if (saveFails) saved.reject(new Error('simulated storage error'));
    else saved.resolve();
    await run.finished;
    assert.equal(run.count.quits, 3);
    assert.equal(run.count.prevented, 2);
    assert.equal(run.ctx.ideaClosing, null);
    assert.equal(run.warnings.length, Number(saveFails));
  });
}

test('끝나지 않는 아이디어 정리는 제품 상한(1초)에서 놓고 종료 절차로 돌아간다', async () => {
  const timers = [];
  let cleared = 0;
  // A preparation stuck in a permission or model lookup never settles.
  const run = quitting({close: () => new Promise(() => {})}, {
    setTimer(fire, ms) { timers.push({fire, ms}); return timers.length; },
    clearTimer() { cleared++; },
  });
  run.app.quit();
  await Promise.resolve();
  assert.equal(timers.length, 1);
  assert.equal(timers[0].ms, 1000);
  timers[0].fire();
  await run.finished;
  assert.equal(run.count.quits, 2);
  assert.equal(cleared, 0, '울린 타이머는 다시 지우지 않는다');
  assert.equal(run.warnings.length, 1);
  assert.match(run.warnings[0], /^idea .*시간이 지나/);
});
