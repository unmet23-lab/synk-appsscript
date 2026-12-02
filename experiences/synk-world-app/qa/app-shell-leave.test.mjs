// 셸의 떠날 때 처리(app-shell.mjs flushReminders · pagehide): 알림 비우기가 던져도 같은 pagehide의 정리(life.close · releaseSheet · account.stop)가
// 돈다(5-3 ② m 검수 Fable F3). 셸은 node에서 못 올리므로 진짜 문장을 떼어 돈다(qa/world-push.test.mjs shellHandlers와 같은 틀). 변형 시험
// (qa/position-mutants.mjs의 leaveAppShell)은 깬 셸 사본을 SYNK_APP_SHELL_SOURCE로 넘긴다.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { sourceStatements } from '../../../tests/lib/source-statements.cjs';

const shellSource = fs.readFileSync(process.env.SYNK_APP_SHELL_SOURCE ?? new URL('../app-shell.mjs', import.meta.url), 'utf8');
const shellStatements = sourceStatements(shellSource);

function leave({ worldPush = null, flushPending }) {
  const handlers = {};
  const done = [];
  const window = {
    addEventListener: (type, fn) => {
      handlers[type] = fn;
    },
  };
  const life = { reminders: { flushPending }, close: () => done.push('life.close') };
  const body = [shellStatements.declaration('flushReminders'), shellStatements.call('window.addEventListener', { 0: 'pagehide' }, { calls: 'flushReminders' })].join('\n');
  new Function('worldPush', 'life', 'window', 'writing', 'speaking', 'releaseSheet', 'account', 'authBoundary', body)(
    worldPush,
    life,
    window,
    null,
    null,
    () => done.push('releaseSheet'),
    { stop: () => done.push('account.stop') },
    0,
  );
  return { pagehide: handlers.pagehide, done };
}

test('떠날 때 — worldPush가 꺼진 갈래에서 알림 비우기가 던져도 pagehide의 정리가 돈다(m 검수 Fable F3)', () => {
  const shell = leave({
    flushPending: () => {
      throw Error('flush failed');
    },
  });
  assert.equal(typeof shell.pagehide, 'function', 'pagehide 처리기를 걸었다');
  assert.doesNotThrow(() => shell.pagehide());
  assert.deepEqual(shell.done, ['life.close', 'releaseSheet', 'account.stop'], '정리가 모두 돈다');
});

test('떠날 때 — 알림 비우기는 지금처럼 한 번 돈다(worldPush가 없으면 바로, 있으면 그 flush 안에서)', () => {
  let flushed = 0;
  const bare = leave({ flushPending: () => (flushed += 1) });
  bare.pagehide();
  assert.equal(flushed, 1, 'worldPush가 꺼진 갈래');
  const pushes = [];
  const withPush = leave({ worldPush: { flush: pending => (pushes.push('flush'), pending()) }, flushPending: () => (flushed += 1) });
  withPush.pagehide();
  assert.deepEqual([pushes, flushed], [['flush'], 2], 'worldPush의 flush 안에서 한 번');
});
