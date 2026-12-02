import test from 'node:test';
import assert from 'node:assert/strict';
import { LocalStorageAdapter, editGuestLedger, guestClaim } from '../public/local-ledger.mjs';
import { GenieCloudAdapter, prepareGuestVisit } from '../public/cloud-adapter.mjs';
import { STORAGE_KEY, guardLegacyRestore, legacyMarker, legacyImportMarker } from '../public/legacy-restore-guard.mjs';
import { LEDGER_FORMAT, SCHEMA_VERSION } from '../../../packages/genie/src/index.mjs';

function setup() {
  const items = new Map();
  const store = {getItem: k => items.get(k) ?? null, setItem: (k, v) => items.set(k, v), removeItem: k => items.delete(k)};
  const a = new LocalStorageAdapter('ledger', store), b = new LocalStorageAdapter('ledger', store);
  let previous = Promise.resolve();
  const locks = {request(name, callback) {
    assert.equal(name, guestClaim);
    const turn = previous.then(callback);
    previous = turn.catch(() => {});
    return turn;
  }};
  const save = (tab, rev, events, options) => editGuestLedger(tab, locks, rev,
    () => tab.save({events, settings: {}}, rev, options), options);
  return {store, a, b, locks, save};
}
const entry = (id, text) => ({id, type: 'context.stated', payload: {topic: text}});

test('부팅 전 정리는 구판이 이관 표식 위에 쓴 원문만 지우고, 처음 옮길 기록과 초기화 요청은 보존한다', () => {
  const {store} = setup();
  const record = {format:LEDGER_FORMAT, schemaVersion:SCHEMA_VERSION, rev:2 ** 53,
    events:[entry('saved','합성')], settings:{}};
  for (const untouched of [{...record,rev:3}, {...record,schemaVersion:0}]) {
    const raw = JSON.stringify(untouched);
    store.setItem(STORAGE_KEY,raw);
    guardLegacyRestore(store);
    assert.equal(store.getItem(STORAGE_KEY),raw);
    assert.equal(store.getItem(guestClaim),null);
  }
  const pending = JSON.stringify({owner:'synthetic',guest_rev:2});
  store.setItem(guestClaim,pending);
  store.setItem(STORAGE_KEY,JSON.stringify(record));
  guardLegacyRestore(store);
  assert.equal(store.getItem(STORAGE_KEY),legacyMarker);
  assert.equal(store.getItem(guestClaim),pending);
  store.removeItem(guestClaim);
  guardLegacyRestore(store);
  assert.equal(store.getItem(guestClaim),legacyImportMarker);
  const reset = JSON.stringify({...record,events:[]});
  store.setItem(STORAGE_KEY,reset);
  store.setItem(guestClaim,JSON.stringify({owner:'synthetic',guest_rev:record.rev}));
  guardLegacyRestore(store);
  assert.equal(store.getItem(STORAGE_KEY),reset);
  assert.equal(store.getItem(guestClaim),legacyImportMarker);
});

test('이관 표시가 남은 옛 키는 읽기 전용 모드에서도 체험 기록이 되지 않는다', () => {
  const {store} = setup();
  const row = entry('restored','구판의 합성 입력');
  store.setItem(STORAGE_KEY,JSON.stringify({events:[row],rev:1,settings:{}}));
  const guest = new LocalStorageAdapter(STORAGE_KEY,store);
  assert.deepEqual(guest.load().events,[row]);
  store.setItem(guestClaim,legacyImportMarker);
  assert.deepEqual(guest.load().events,[]);
  assert.ok(store.getItem(STORAGE_KEY).includes(row.payload.topic));
});
function deferred() {
  let resolve;
  const promise = new Promise(done => { resolve = done; });
  return {promise, resolve};
}

test('두 탭이 함께 저장하면 먼저 들어온 한 판만 반영하고 잠금 없는 쓰기는 거절한다', async () => {
  const {a, b, save} = setup();
  assert.equal(a.save({events: [], settings: {}}, 0).ok, false);
  const results = await Promise.all([save(a, 0, [entry('a','첫 과제')]), save(b, 0, [entry('b','다른 과제')])]);
  assert.deepEqual(results.map(r => r.ok), [true, false]);
  assert.deepEqual(b.load().events, [entry('a','첫 과제')]);
});

test('철회와 초기화 이후 오프라인 판의 일반 저장·강제 복원·강제 초기화를 거절한다', async () => {
  const {a, b, save, locks, store} = setup();
  const raw = [entry('id', '합성 민감 원문')];
  await save(a, 0, raw);
  await save(a, 1, [{id: 'id', redacted: true, payload: {}}, {id: 't', type:'memory.retracted'}]);
  assert.equal(a.load().privacyRev, 2);
  assert.equal((await save(b, 1, raw, {force:true})).conflict, true);
  assert.equal((await editGuestLedger(b, locks, 1, () => b.reset(1), {force:true})).conflict, true);
  await editGuestLedger(a, locks, 2, () => a.reset(2));
  assert.equal((await save(b, 2, raw)).conflict, true);
  assert.equal(a.load().resetRev, 3);
  assert.ok(!store.getItem('ledger').includes('합성 민감 원문'));
});

test('기존 저장 형식은 읽고 깨진 원장의 명시적 복구도 다른 탭 최근 판을 덮지 않는다', async () => {
  const {a, b, save, store} = setup();
  store.setItem('ledger', JSON.stringify({events:[], settings:{includeTask:true}}));
  assert.equal(a.load().rev, 0);
  store.setItem('ledger', '{');
  assert.equal((await save(a, 0, [])).conflict, true);
  assert.equal((await save(a, 0, [], {force:true})).value.ok, true);
  assert.equal((await save(b, 0, [], {force:true})).conflict, true);
});

test('이관 요청 대기 중 다른 탭은 락을 즉시 얻어 예약을 확인하고 옛 판·초기화는 원장을 바꾸지 않는다', async () => {
  const {a, b, save, locks} = setup();
  const initial = [entry('guest','게스트')];
  await save(a, 0, initial);
  const started = deferred(), response = deferred();
  const owner = 'test-owner', header = {owner, server_rev:0, reset_rev:0, full:true, events:[]};
  const config = {apiBase:'http://127.0.0.1/genie', getSession: () => ({owner,accessToken:'synthetic'})};
  const cloud = new GenieCloudAdapter(config, {locks, fetcher: async url => {
    if (url.endsWith('/ledger')) return Response.json(header);
    started.resolve();
    await response.promise;
    return Response.json({...header, server_rev:1, events:initial});
  }});
  const transfer = cloud.connect({guest:a});
  await started.promise;
  assert.equal((await save(b, 1, [entry('late','늦은 과제')])).claimed, true);
  assert.equal((await editGuestLedger(b, locks, 1, () => b.reset(1), {force:true})).claimed, true);
  response.resolve();
  assert.equal((await transfer).imported, true);
  assert.equal((await save(b, 1, initial)).conflict, true);
  assert.deepEqual(b.load().events, []);
  cloud.dispose();
});

test('게스트 시작표의 HTTP 응답을 기다리는 동안 로컬 저장이 먼저 끝날 수 있다', async () => {
  const {a, save, locks, store} = setup();
  const response = deferred();
  const visit = prepareGuestVisit({apiBase:'http://127.0.0.1/genie',getSession:()=>null}, a, {
    locks, fetcher: () => response.promise,
  });
  assert.equal((await save(a, 0, [entry('early','오프라인')])).value.ok, true);
  response.resolve(Response.json({guest_id:'f'.repeat(32),guest_ticket:'synthetic'}));
  await visit;
  assert.equal(store.getItem('synk-genie:guest-visit:v1'), null);
});

test('서버가 확정 거절한 게스트 기록은 원래 계정에 묶이고 명시적으로 지울 수 있다', async () => {
  const {a, b, save, locks} = setup();
  await save(a, 0, [entry('guest','이관 대상')]);
  let owner = 'account-a', attempts = 0;
  const config = {apiBase:'http://127.0.0.1/genie', getSession: () => ({owner,accessToken:'synthetic'})};
  const create = () => new GenieCloudAdapter(config, {locks, fetcher: async url => {
    if (url.endsWith('/ledger')) return Response.json({owner,server_rev:1,reset_rev:0,full:true,events:[]});
    attempts++;
    return Response.json({error:'GUEST_CONTEXT_REQUIRED'}, {status:409});
  }});
  const first = create();
  assert.equal((await first.connect({guest:a})).imported, false);
  assert.equal(first.status, 'guest_context_required');
  await create().connect({guest:a});
  owner = 'account-b';
  const other = create();
  await other.connect({guest:b});
  assert.equal(other.status, 'guest_busy');
  assert.equal(attempts, 1);
  assert.equal((await save(b, 1, [entry('b','늦은 저장')])).claimed, true);
  assert.equal((await editGuestLedger(b, locks, 1, () => b.reset(1), {force:true,discard:true})).value.ok, true);
  assert.deepEqual(a.load().events, []);
  assert.equal(a.store.getItem(guestClaim), null);
  assert.equal((await save(a, 1, [entry('restore','재등장')])).conflict, true);
});

test('이관 전송 결과가 모호하면 계정 전환이나 강제 초기화로 예약을 풀 수 없다', async () => {
  const {a, save, locks} = setup();
  await save(a, 0, [entry('guest','확인 중')]);
  const owner = 'account-a';
  const cloud = new GenieCloudAdapter({apiBase:'http://127.0.0.1/genie',getSession:()=>({owner,accessToken:'synthetic'})},
    {locks, fetcher: async url => {
      if (url.endsWith('/ledger')) return Response.json({owner,server_rev:0,reset_rev:0,full:true,events:[]});
      throw new TypeError('offline');
    }});
  await assert.rejects(cloud.connect({guest:a}));
  assert.equal((await editGuestLedger(a, locks, 1, () => a.reset(1), {force:true,discard:true})).claimed, true);
  assert.equal(a.load().events.length, 1);
});

test('용량 및 서명 거절은 계정을 열고 로컬 기록의 명시 파기를 허용한다. 상태와 코드가 맞지 않으면 예약을 유지한다', async () => {
  for (const [status,body,known] of [
    [413,{error:'LEDGER_TOO_LARGE'},'guest_too_large'], [400,{error:'INVALID_GUEST_TICKET'},'guest_rejected'],
    [413,{error:'INVALID_GUEST_TICKET'},null], [500,{error:'LEDGER_TOO_LARGE'},null],
    [409,{error:'UNKNOWN'},null], [400,'invalid JSON',null],
  ]) {
    const {a, b, save, locks} = setup();
    await save(a, 0, [entry('guest','거절 시험')]);
    let owner = 'a', imports = 0;
    const connect = async () => {
      const cloud = new GenieCloudAdapter({apiBase:'http://127.0.0.1/genie',getSession:()=>({owner,accessToken:'synthetic'})}, {
        locks, fetcher: async url => {
          if (url.endsWith('/ledger')) return Response.json({owner,server_rev:0,reset_rev:0,full:true,events:[]});
          imports++;
          return typeof body === 'string' ? new Response(body,{status}) : Response.json(body,{status});
        },
      });
      await cloud.connect({guest:a});
      return cloud;
    };
    if (known) {
      const cloud = await connect();
      assert.equal(cloud.ready, true);
      assert.equal(cloud.status, known);
      assert.equal((await connect()).status, known);
    } else await assert.rejects(connect());
    owner = 'b';
    assert.equal((await connect()).status, 'guest_busy');
    assert.equal(imports, 1);
    const reset = await editGuestLedger(b, locks, 1, () => b.reset(1), {force:true,discard:true});
    assert.equal(reset.ok, Boolean(known));
    assert.equal(b.load().events.length, known ? 0 : 1);
  }
});

test('앞선 사건을 기다리는 409는 한 번만 시도하고 다음 연결에서 원래 계정이 이관한다', async () => {
  const {a, save, locks} = setup();
  await save(a,0,[entry('guest','앞선 사건을 기다리는 기록')]);
  let ready = false, attempts = 0, owner = 'a';
  const connect = async () => {
    const ledger = {owner,server_rev:1,reset_rev:0,full:true,events:[]};
    const cloud = new GenieCloudAdapter({apiBase:'http://127.0.0.1/genie',getSession:()=>({owner,accessToken:'synthetic'})},
      {locks,fetcher:async url => {
        if (url.endsWith('/ledger')) return Response.json(ledger);
        attempts++;
        if (!ready) return Response.json({error:'GENIE_REFERENCE_PENDING'}, {status:409});
        return Response.json({...ledger,server_rev:2,events:a.load().events});
      }});
    await cloud.connect({guest:a});
    return cloud.status;
  };
  assert.equal(await connect(), 'guest_reference_pending');
  owner = 'b';
  assert.equal(await connect(), 'guest_busy');
  assert.equal(attempts, 1);
  ready = true;
  owner = 'a';
  assert.equal(await connect(), 'ready');
  assert.equal(attempts, 2);
  assert.deepEqual(a.load().events, []);
});
