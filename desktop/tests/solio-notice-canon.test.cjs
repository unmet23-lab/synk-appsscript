'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const {createSolioCanon} = require('../src/solio-canon.cjs');
const vm = require('node:vm');

function setup(t) {
  const userData = fs.mkdtempSync(path.join(os.tmpdir(), 'solio-notice-'));
  t.after(() => fs.rmSync(userData, {recursive: true, force: true}));
  const state = {signedIn: true, account: {synk_user_id: 'notice-member-test'}, sessionGeneration: 1};
  const events = [];
  const start = () => createSolioCanon({userData, getAuthState: () => state, onChanged: () => events.push('changed')});
  return {start, service: start(), state, events};
}
const plan = {identity: {industry: '교육'}, essence: {products: '수업'}};
const notice = '업태: 교육\r\n제품： 교재\r\n\r\n제출서류: 소개서\n소재지 확인';
const args = ({sessionStamp, canon}, text = notice) => ({text, expectedVersion: canon.version, sessionStamp});
const failure = code => ({ok: false, code});

// 본체의 허용 목록과 실제 처리기를 함께 읽는다. Electron 창 대신 회원별 서비스를 주입한다.
function host(service, state) {
  const main = fs.readFileSync(path.join(__dirname, '../src/main.cjs'), 'utf8');
  const lines = main.split(/\r?\n/);
  const source = ['const SOLIO_CANON_ACTIONS=', 'const SOLIO_CANON_MUTATING=', 'const solioActInput=', 'function solioHostCall(']
    .map(prefix => lines.find(line => line.startsWith(prefix))).join('\n');
  const handler = lines.find(line => line.trimStart().startsWith("'synk:solio-canon-act':"));
  const key = {};
  return vm.runInNewContext(source + '\n({' + handler + "})['synk:solio-canon-act']", {
    solioCanon: () => service, accountStatus: () => state, runtime: {clientId: 'platform'}, smoke: false,
    handRefusal: () => null, lifecycle: {live: () => key, sameKey: Object.is},
    writeGuard: {outside: make => make()}, solioErrorOwnerKey: () => key, trackSolioServiceResult: (_, __, response) => response,
  });
}

test('설치판 정본 IPC 허용 목록에서 실제 대조 함수로 이어지고 회원이 없으면 거절한다', async t => {
  const {service, state} = setup(t);
  const act = host(service, state);
  const request = args(await save(service));
  const result = await act('compareNotice', request);
  assert.equal(result.comparisons[0].status, 'sameText');
  assert.equal(result.preparation[2].kind, 'documents');
  assert.equal((await act('accountChanged', request)).code, 'VALUE');
  state.signedIn = false;
  assert.equal((await act('compareNotice', request)).code, 'SIGN_IN_REQUIRED');
});
async function save(service, canon = plan) {
  const {expectedVersion, sessionStamp} = await service.snapshot();
  const saved = await service.save({canon, expectedVersion, sessionStamp});
  assert.equal(saved.ok, true);
  return service.snapshot();
}

test('회원이 저장한 두 칸만 다시 읽고 대조한다. 이력과 내용, 변경 알림을 건드리지 않는다', async t => {
  const {start, service, events} = setup(t);
  const before = await service.snapshot();
  assert.deepEqual(await service.compareNotice(args(before)), failure('NO_PLAN'));
  const saved = await save(service);
  const n = events.length;
  const {sessionStamp, expectedVersion} = saved;
  assert.deepEqual(await service.compareNotice(args(saved)), {ok: true, sessionStamp, expectedVersion,
    comparisons: [{line: 1, field: 'industry', status: 'sameText'}, {line: 2, field: 'products', status: 'differentText'}],
    preparation: [{line: 1, kind: 'condition'}, {line: 2, kind: 'condition'}, {line: 4, kind: 'documents'}, {line: 5, kind: 'source'}],
    requiresReview: true});
  assert.equal(events.length, n);
  const next = start();
  const reopened = await next.snapshot();
  assert.deepEqual(reopened.canon, saved.canon);
  assert.deepEqual(reopened.history, saved.history);
  const result = await next.compareNotice(args(reopened, '상품: 수업'));
  assert.equal(result.comparisons[0].status, 'sameText');
  assert.deepEqual(result.preparation.at(-1), {line: null, kind: 'documents'});
});

test('다른 인스턴스가 저장한 뒤에는 옛 판으로 복사하거나 대조할 수 없다', async t => {
  const {start, service} = setup(t);
  const saved = await save(service);
  const updated = await save(start(), {identity: {industry: '유통'}});
  assert.deepEqual(await service.compareNotice(args(saved)), failure('VERSION_CONFLICT'));
  const result = await service.compareNotice(args(updated));
  assert.equal(result.comparisons[0].status, 'differentText');
});

test('기존 회차 표식, 로그인 변경 중 도착한 응답, 다른 회원과 로그아웃을 구분한다', async t => {
  const {service, state} = setup(t);
  const request = args(await save(service));
  const pending = service.compareNotice(request);
  state.sessionGeneration++;
  assert.deepEqual(await pending, failure('AUTH_CHANGED'));
  assert.deepEqual(await service.compareNotice(request), failure('AUTH_CHANGED'));
  state.account = {synk_user_id: 'notice-other-test'};
  assert.deepEqual(await service.compareNotice(request), failure('AUTH_CHANGED'));
  assert.deepEqual(await service.compareNotice(args(await service.snapshot())), failure('NO_PLAN'));
  state.signedIn = false;
  assert.deepEqual(await service.compareNotice(request), failure('SIGN_IN_REQUIRED'));
});

test('본체도 추가 필드와 잘못된 입력을 거절하며 실패 시 원문과 정본을 돌려주지 않는다', async t => {
  const {service} = setup(t);
  const request = args(await save(service));
  for (const input of [null, {}, [], {...request, userData: 'here'}, {...request, account: {}}, {...request, canon: plan},
    {...request, expectedVersion: -1}, {...request, expectedVersion: '1'}, ...['', ' ', 0, null, 'x'.repeat(20001),
      '\r'.repeat(300) + 'x', 'x\u0000'].map(text => ({...request, text}))]) {
    assert.deepEqual(await service.compareNotice(input), failure('VALUE'));
  }
  assert.deepEqual(await service.compareNotice({...request, sessionStamp: ''}), failure('AUTH_CHANGED'));
  assert.equal((await service.compareNotice({...request, text: 'x'.repeat(20000)})).ok, true);
});
