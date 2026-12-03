'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const {EventEmitter} = require('node:events');

const main = fs.readFileSync(require.resolve('../src/main.cjs'), 'utf8');
const start = main.indexOf("app.on('will-quit',event=>{");
const handoff = main.indexOf('  if(platformUpdate?.needsInstallHandoff())', start);
assert.ok(start >= 0 && handoff > start);
const handler = main.slice(start, handoff) + '  finishQuit();\n});';

for (const saveFails of [false, true]) {
  test(`앱 종료는 진행 중인 저장을 한 번 기다리고 종료 절차로 돌아간다 (저장 오류 ${saveFails})`, async () => {
    const app = new EventEmitter();
    const saved = Promise.withResolvers();
    const finished = Promise.withResolvers();
    let closes = 0, prevented = 0, warnings = 0, quitCalls = 0;
    app.quit = () => {
      quitCalls++;
      app.emit('will-quit', {preventDefault() { prevented++; }});
    };
    const ctx = {
      app, ideaClosing: null, setImmediate, setTimeout, clearTimeout,
      ideaOffice: {close() { closes++; return saved.promise; }},
      console: {warn() { warnings++; }}, finishQuit: finished.resolve,
    };
    vm.runInNewContext(handler, ctx);
    app.quit();
    app.quit();
    await Promise.resolve();
    assert.equal(prevented, 2);
    assert.equal(closes, 1);
    assert.ok(ctx.ideaClosing);
    if (saveFails) saved.reject(new Error('simulated storage error'));
    else saved.resolve();
    await finished.promise;
    assert.equal(quitCalls, 3);
    assert.equal(prevented, 2);
    assert.equal(ctx.ideaClosing, null);
    assert.equal(warnings, Number(saveFails));
  });
}

test('끝나지 않는 아이디어 정리는 5초 상한에서 놓고 종료 절차로 돌아간다', async () => {
  const app = new EventEmitter();
  const finished = Promise.withResolvers();
  const timers = [];
  let cleared = 0, quitCalls = 0;
  const warnings = [];
  app.quit = () => {
    quitCalls++;
    app.emit('will-quit', {preventDefault() {}});
  };
  const ctx = {
    app, ideaClosing: null, setImmediate,
    setTimeout(fire, ms) { timers.push({fire, ms}); return timers.length; },
    clearTimeout() { cleared++; },
    // A preparation stuck in a permission or model lookup never settles.
    ideaOffice: {close: () => new Promise(() => {})},
    console: {warn(message) { warnings.push(message); }}, finishQuit: finished.resolve,
  };
  vm.runInNewContext(handler, ctx);
  app.quit();
  await Promise.resolve();
  assert.deepEqual(timers.map(t => t.ms), [5000]);
  assert.ok(ctx.ideaClosing);
  timers[0].fire();
  await finished.promise;
  assert.equal(quitCalls, 2);
  assert.equal(ctx.ideaClosing, null);
  assert.equal(cleared, 1);
  assert.equal(warnings.length, 1);
  assert.match(warnings[0], /5초/);
});
