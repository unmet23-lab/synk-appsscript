'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const {EventEmitter} = require('node:events');

test('the office bridge sends only a topic and exposes no caller-selected account, path or model', async () => {
  const calls = [];
  let office;
  const electron = {
    contextBridge: {exposeInMainWorld(name, bridge) { if (name === 'synkDesktop') office = bridge.office; }},
    ipcRenderer: Object.assign(new EventEmitter(), {invoke(...args) { calls.push(args); return Promise.resolve({ok:true}); }}),
  };
  vm.runInNewContext(fs.readFileSync(require.resolve('../src/preload.cjs'), 'utf8'), {
    require(name) { assert.equal(name, 'electron'); return electron; },
  });
  // 창이 뜨며 첫 계정 열쇠를 한 번 받는다
  assert.deepEqual(calls.splice(0), [['synk:auth-key']]);
  const extra = {memberId:'other', sessionId:'different-session'};
  await office.ideaSnapshot(extra);
  await office.ideaStart('  첫 방문 환영 방법  ', extra);
  await office.ideaCancel(extra);
  await office.ideaResume(extra);
  for (const invalid of ['', ' ', 'a'.repeat(8193), extra, null]) {
    assert.equal((await office.ideaStart(invalid)).code, 'VALUE');
  }
  assert.deepEqual(calls, [
    ['synk:office-idea-snapshot'], ['synk:office-idea-start','첫 방문 환영 방법'],
    ['synk:office-idea-cancel'], ['synk:office-idea-resume'],
  ]);
});
