'use strict';

// [P1-4] The BYOK merge touched the same IPC table as the billing assistant. A merge that
// kept the branch's line would silently drop the member session check in importMail.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const main = fs.readFileSync(path.join(__dirname, '../src/main.cjs'), 'utf8');

// Returns the handler expression registered for one IPC channel, e.g. `session=>...`.
function handlerSource(channel) {
  const start = main.indexOf(`'${channel}':`);
  assert.ok(start >= 0, channel + ' is registered');
  assert.equal(main.indexOf(`'${channel}':`, start + 1), -1, channel + ' is registered once');
  const line = main.slice(start + channel.length + 3, main.indexOf('\n', start)).trim();
  return line.endsWith(',') ? line.slice(0, -1) : line;
}

function handler(channel, scope) {
  const names = Object.keys(scope);
  return new Function(...names, 'return (' + handlerSource(channel) + ');')(...names.map(name => scope[name]));
}

test('[P1-4] 결제 비서 IPC는 병합 뒤에도 회원 세션과 표시한 회원을 메인으로 넘긴다', () => {
  const calls = [];
  const billingRoomCall = (...args) => { calls.push(args); return 'ok'; };
  const session = '00000000-0000-4000-8000-000000000001';
  handler('synk:billing-assistant-import', {billingRoomCall})(session);
  handler('synk:billing-assistant-import', {billingRoomCall})();
  handler('synk:billing-assistant-snapshot', {billingRoomCall})('synthetic-user-01');
  handler('synk:billing-assistant-snapshot', {billingRoomCall})();
  handler('synk:billing-assistant-watch', {billingRoomCall})(session, 'yes');
  handler('synk:billing-assistant-changes', {billingRoomCall})({session, revision: 2});
  assert.deepEqual(calls, [
    ['importMail', session], ['importMail', null],
    ['snapshot', 'synthetic-user-01'], ['snapshot', null],
    ['watchChanges', session, false], ['checkChanges', {session, revision: 2}],
  ]);
});

test('[P1-4] 결제 비서는 백그라운드 판독을 켠 채 만들고, BYOK 명령은 그 아래에 따로 붙는다', () => {
  const create = main.slice(main.indexOf('billingAssistant=createDesktopBilling('));
  assert.match(create.slice(0, create.indexOf(');')), /backgroundReads:true/);
  const importAt = main.indexOf("'synk:billing-assistant-import':");
  const byokAt = main.indexOf("'synk:subscriptions-byok':");
  assert.ok(importAt > 0 && byokAt > importAt, 'the BYOK channel follows the billing channels');
  const calls = [];
  const solioByok = () => ({call: (...args) => { calls.push(args); return {ok: true}; }});
  assert.deepEqual(handler('synk:subscriptions-byok', {solioByok})('state', {provider: 'openai'}), {ok: true});
  assert.deepEqual(calls, [['state', {provider: 'openai'}]]);
  assert.deepEqual(handler('synk:subscriptions-byok', {solioByok: () => null})('state', {}), {ok: false, code: 'unavailable'});
});
