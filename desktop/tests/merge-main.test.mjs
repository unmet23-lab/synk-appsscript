// main.cjs가 합류 틀에 어떻게 이어져 있는지(솔리오 통합 합류 설계 5-2절, 6-4절 0단계 줄). 실제 줄을 떼어 실제 버스와 쓰기 확인 위에서 돌린다.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {createRequire} from 'node:module';
const require = createRequire(import.meta.url);
const {createLifecycle} = require('../src/lifecycle.cjs');
const {handWiredScope} = require('../src/hand-wired-scopes.cjs');
const guard = require('../src/write-guard.cjs');
const main = fs.readFileSync(new URL('../src/main.cjs', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const table = JSON.parse(fs.readFileSync(new URL('./hand-wired-auth.json', import.meta.url), 'utf8'));
const block = start => { const a = main.indexOf(start); assert.ok(a >= 0, start); const line = main.slice(a, main.indexOf('\n', a)); return line.endsWith('{') ? main.slice(a, main.indexOf('\n}', a) + 2) : line; };
const calls = text => [...text.matchAll(/(?:^|[;{]|void )\s*([\w$]+(?:\?\.[\w$]+)*)\(/g)].map(m => m[1]);

test('버스 5번의 손 배선 함수가 표와 같고, 같은 열쇠의 빈 계정에서는 모든 상태용 둘만 부른다', () => {
  const body = block('function applyHandWiredAuth(').split('\n');
  const guarded = /^ {2}if\(accountData\)\{(.*)\}$/.exec(body[1]);
  assert.ok(guarded);
  assert.deepEqual(calls(guarded[1]), table.accountData);
  assert.deepEqual(calls(body[2]), table.always);
  assert.equal(body.length, 4);
});

test('auth 상태는 publishAuthState 한 곳으로 들어와 버스에만 들어간다', () => {
  assert.match(main, /^function publishAuthState\(state\)\{writeGuard\.outside\(\(\)=>lifecycle\.publish\(state\)\);\}$/m);
  assert.equal(main.split('lifecycle.publish(').length, 2);
  assert.equal(main.split('applyHandWiredAuth').length, 3, '정의와 버스에 넘기는 한 곳');
});

test('메인 창으로 바로 보내는 자리는 하나뿐이고 나머지는 까닭을 적은 예외다', () => {
  const found = main.split('\n').filter(line => /(?:webContents|\bcontents)\.send\(/.test(line));
  assert.equal(found.length, Object.keys(table.directSend).length, found.join('\n'));
  for (const name of Object.keys(table.directSend)) assert.equal(found.filter(line => line.includes(name)).length, 1, name);
});

function bench() {
  let state = {signedIn: true, sessionGeneration: 1, account: {synk_user_id: 'A'}}, accepting = true;
  const lifecycle = createLifecycle({readAuth: () => state, readRenewing: () => null, deliver() {}, log() {}});
  const ctx = {runtime: {clientId: 'platform'}, smoke: false, quitSequence: {accepting: () => accepting}, lifecycle, writeGuard: guard, handWiredScope, accountStatus: () => state,
    trackSolioServiceResult: (_kind, _owner, result) => result, solioErrorOwnerKey: () => '', Promise, Set};
  vm.runInNewContext([block('function handRefusal('), block('async function handWiredCall('), block('const SELF_WIPE='), block('const wipeBlocked='), block('function solioHostCall(make,work){'), 'globalThis.blocked=wipeBlocked;'].join('\n'), ctx);
  const go = next => { state = next; lifecycle.publish(next); };
  go(state);
  return {ctx, lifecycle, go, quit: () => { accepting = false; }, setRaw: next => { state = next; },
    call: (channel, work, args = []) => ctx.handWiredCall(channel, args, () => ctx.solioHostCall(() => ({}), work))};
}
const B = {signedIn: true, sessionGeneration: 2, account: {synk_user_id: 'B'}};

test('전환 순간 옛 화면이 보낸 손 배선 호출은 AUTH_CHANGED이고, 확인을 보낸 뒤에는 지나간다', async () => {
  const b = bench();
  assert.equal((await b.call('synk:solio-canon-snapshot', () => ({ok: true}))).code, 'AUTH_CHANGED', '아직 열쇠를 확인하지 않은 창');
  b.lifecycle.ack(b.lifecycle.announced());
  assert.equal((await b.call('synk:solio-canon-snapshot', () => ({ok: true}))).ok, true);
  b.go(B);
  assert.equal((await b.call('synk:solio-canon-snapshot', () => ({ok: true}))).code, 'AUTH_CHANGED');
  b.lifecycle.ack({generation: 2, member: 'B'});
  assert.equal((await b.call('synk:solio-canon-snapshot', () => ({ok: true}))).ok, true);
  // auth는 바뀌었는데 버스가 아직 그 상태를 돌지 않은 사이
  b.setRaw({...B, sessionGeneration: 3});
  assert.equal((await b.call('synk:solio-canon-snapshot', () => ({ok: true}))).code, 'AUTH_CHANGED');
});

test('두 감싸개를 지나지 않는 회원 채널도 같은 열쇠 대조를 받아, 앞 화면의 저장이 새 계정에 적히지 않는다', async () => {
  const b = bench(), wrote = [];
  const direct = (channel, work = async () => { wrote.push([channel, b.lifecycle.live().member]); return {ok: true}; }) => b.ctx.handWiredCall(channel, [{}], work);
  b.lifecycle.ack(b.lifecycle.announced());
  b.go(B);
  for (const channel of ['synk:draft-recovery-save', 'synk:solio-bizplan-save', 'synk:care-notifications-save', 'synk:billing-assistant-save', 'synk:chatgpt-connect', 'synk:open-estimate', 'synk:site-visits-snapshot', 'synk:rsi-health-decide', 'synk:solio-feedback-send', 'synk:solio-books-order']) assert.equal((await direct(channel)).code, 'AUTH_CHANGED', channel);
  assert.deepEqual(wrote, []);
  assert.equal((await direct('synk:auth-status')).ok, true, '회원 자료가 아닌 채널은 그대로 지나간다');
  b.lifecycle.ack({generation: 2, member: 'B'});
  assert.equal((await direct('synk:draft-recovery-save')).ok, true);
  const late = await direct('synk:draft-recovery-save', async () => { b.go({...B, sessionGeneration: 3, account: {synk_user_id: 'C'}}); return {ok: true, secret: 'B의 글'}; });
  assert.deepEqual({...late}, {ok: false, code: 'AUTH_CHANGED'});
});

test('RAM을 비우지 못해 막은 제품은 이미 돌던 일의 쓰기도 막힌다', () => {
  assert.match(main, /blockedProduct:product=>wipeBlocked\.has\(product\)\|\|registry\.isDisabled\(product\)/);
});

test('solioHostCall은 일을 마친 뒤 열쇠를 다시 본다', async () => {
  const b = bench();
  b.lifecycle.ack(b.lifecycle.announced());
  const result = await b.call('synk:solio-canon-snapshot', async () => { b.go(B); return {ok: true, secret: 'A의 자료'}; });
  assert.deepEqual({...result}, {ok: false, code: 'AUTH_CHANGED'});
});

test('지우는 중이거나 일하는 사이 지운 범위의 손 배선 호출은 DATA_DELETING이고, 다른 칸의 호출은 지나간다', async t => {
  t.after(() => guard.resetForTest());
  const b = bench();
  b.lifecycle.ack(b.lifecycle.announced());
  const held = guard.beginWipe({member: 'A', compartment: 'personal'});
  assert.equal((await b.call('synk:solio-chief-snapshot', () => ({ok: true}), [{compartment: 'personal'}])).code, 'DATA_DELETING');
  assert.equal((await b.call('synk:solio-chief-snapshot', () => ({ok: true}), [{compartment: 'company'}])).ok, true);
  assert.equal((await b.call('synk:solio-chief-snapshot', () => ({ok: true}), [{}])).code, 'DATA_DELETING', '칸을 알 수 없는 호출은 모든 칸으로 본다');
  held.unlock();
  const late = await b.call('synk:solio-chief-snapshot', async () => { guard.beginWipe({member: 'A', compartment: 'personal'}).unlock(); return {ok: true}; }, [{compartment: 'personal'}]);
  assert.equal(late.code, 'DATA_DELETING');
  const own = await b.call('synk:solio-chief-wipe', async () => { guard.beginWipe({member: 'A', compartment: 'personal', product: 'chief'}).unlock(); return {ok: true}; }, [{compartment: 'personal'}]);
  assert.equal(own.ok, true, '자기 지우기는 자기 삭제를 실패로 보지 않는다');
});

test('RAM을 비우지 못한 제품과, 종료 정리를 시작한 앱은 새 손 배선 호출을 받지 않는다', async () => {
  const b = bench();
  b.lifecycle.ack(b.lifecycle.announced());
  b.ctx.blocked.add('canon');
  assert.equal((await b.call('synk:solio-canon-snapshot', () => ({ok: true}))).code, 'NOT_AVAILABLE');
  assert.equal((await b.call('synk:solio-prefs-snapshot', () => ({ok: true}))).ok, true);
  b.quit();
  assert.equal((await b.call('synk:solio-prefs-snapshot', () => ({ok: true}))).code, 'NOT_AVAILABLE');
});

test('치프와 숏폼의 진행 알림은 시작할 때의 열쇠를 달고, 계정이 바뀌면 버려진다', () => {
  for (const channel of ['synk:solio-chief-progress', 'synk:solio-shortform-progress']) assert.ok(main.includes(`sendDesktop('${channel}',p,writeGuard.current()?.key??null)`), channel);
  const sent = []; let state = {signedIn: true, sessionGeneration: 1, account: {synk_user_id: 'A'}};
  const lifecycle = createLifecycle({readAuth: () => state, readRenewing: () => null, deliver: channel => sent.push(channel), log() {}});
  lifecycle.publish(state);
  const key = lifecycle.live();
  lifecycle.send('synk:solio-shortform-progress', {}, key);
  state = {...state, sessionGeneration: 2}; lifecycle.publish(state); // 같은 회원의 다시 로그인
  lifecycle.send('synk:solio-shortform-progress', {}, key);
  assert.deepEqual(sent, ['synk:auth-changed', 'synk:solio-shortform-progress', 'synk:auth-changed']);
});
