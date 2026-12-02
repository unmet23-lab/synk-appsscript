import test from 'node:test';
import assert from 'node:assert/strict';
import { GenieCloudAdapter, guestEventId, prepareGuestVisit, trustedGenieApiBase } from '../public/cloud-adapter.mjs';
import { createGenieServer } from '../server.mjs';

function sample(id, type = 'context.stated') {
  return { id, type, seq: 1, payload: type === 'memory.retracted' ? { targetLayer: 'context', canonicalKey: 'task:11111111' } : { topic: '비공개 과제' } };
}
function guestStore(events) {
  const raw = new Map();
  let rev = 1;
  return {
    store: { getItem: k => raw.get(k), setItem: (k, v) => raw.set(k, v), removeItem: k => raw.delete(k) },
    load: () => ({ events, rev }), reset: () => { events = []; rev++; return { ok: true }; },
  };
}
function fixture() {
  let owner = 'owner-one', rev = 0, reset = 0, events = [], offline = false;
  const log = [];
  const config = { apiBase: 'https://example.invalid/functions/v1/synk-genie', apikey: 'publishable-test',
    getSession: () => ({ owner, accessToken: owner + '-synthetic' }) };
  const fetcher = async (url, options) => {
    const path = url.split('/').at(-1).split('?')[0];
    const body = options.body === undefined ? null : JSON.parse(options.body);
    log.push({ path, options, body });
    if (offline) throw new TypeError('network offline');
    const reply = () => ({ owner, server_rev: rev, reset_rev: reset, events: structuredClone(events), full: true });
    if (body && ['push', 'import', 'reset'].includes(path)) {
      if (body.base_rev !== rev) return Response.json({ error: 'REVISION_CONFLICT' }, { status: 409 });
      if (path === 'import' && reset) return Response.json({ error: 'GUEST_RESET_CONFLICT' }, { status: 409 });
      if (path === 'reset') { events = []; reset = rev + 1; }
      else for (const e of body.events) {
        if (!events.some(old => old.id === e.id)) events.push({ ...e, seq: events.length + 1 });
        if (e.type === 'memory.retracted') events = events.map(old => old.type === 'context.stated'
          ? { ...old, redacted: true, payload: { topic: '' } } : old);
      }
      rev++;
    }
    if (path === 'backup') return Response.json({ owner, format: 'synk-genie-ledger', events });
    return Response.json(reply());
  };
  return { config, log, fetcher, setOwner: x => { owner = x; }, offline: x => { offline = x; },
    create: (options = {}) => new GenieCloudAdapter(config, { fetcher, locks: { request: (_name, run) => run() }, ...options }) };
}
function append(adapter, e) {
  const { events, settings, rev } = adapter.load();
  return adapter.save({ events: [...events, e], settings }, rev);
}

test('같은 판의 빈 증분 조회는 기존 원장을 다시 정리하지 않고 오프라인 표시를 복구한다', async () => {
  const f = fixture();
  const event = sample('existing');
  const initial = {owner:'owner-one', server_rev:7, reset_rev:0, full:true, events:[event]};
  let offline = false;
  const a = f.create({fetcher: async url => {
    if (url.endsWith('/ledger')) return Response.json(initial);
    assert.ok(url.endsWith('/pull?after_rev=7'));
    if (offline) throw new TypeError('offline');
    return Response.json({...initial, full:false, events:[]});
  }});
  await a.connect();
  const before = a.load();
  a.publish = () => assert.fail('idle pull rebuilt an unchanged ledger');
  offline = true;
  await assert.rejects(a.sync());
  assert.equal(a.status, 'offline');
  offline = false;
  await a.sync();
  assert.deepEqual(a.load(), before);
  assert.equal(a.status, 'ready');
});

test('게스트 사건은 ID를 보존하여 한 번 이관하고 계정 원장은 게스트 저장소에 쓰지 않는다', async () => {
  const f = fixture(), a = f.create(), guest = guestStore([sample('guest-one')]);
  assert.deepEqual(await a.connect({ guest }), { imported: true });
  assert.deepEqual(guest.load().events, []);
  assert.equal(a.load().events[0].id, 'guest-one');
  await f.create().connect({ guest });
  assert.deepEqual(f.log.map(r => r.path), ['ledger', 'import', 'ledger']);
  const send = f.log[1];
  assert.equal(send.body.base_rev, 0);
  assert.equal(send.options.credentials, 'omit');
  assert.equal(send.options.headers['X-Genie-Owner'], 'owner-one');
  assert.equal(send.options.redirect, 'error');
});

test('다른 계정으로 전환하면 이관이 중단된 게스트 자료를 보낼 수 없다', async () => {
  const f = fixture(), guest = guestStore([sample('interrupted')]);
  const a = f.create({ fetcher: async (url, opts) => {
    if (url.endsWith('/import')) throw new TypeError('network offline');
    return f.fetcher(url, opts);
  } });
  await assert.rejects(a.connect({ guest }));
  f.setOwner('owner-two');
  const b = f.create();
  assert.deepEqual(await b.connect({ guest }), { imported: false });
  assert.equal(b.status, 'guest_busy');
  assert.equal(guest.load().events.length, 1);
  assert.equal(f.log.filter(r => r.path === 'import').length, 0);
});

test('같은 초기화 세대에서 다른 기기 쓰기가 이관 직전 먼저 끝나도 둘 다 보존한다', async () => {
  const f = fixture(), guest = guestStore([sample('guest-event')]);
  let first = true;
  const pc = f.create();
  await pc.connect();
  const phone = f.create({ fetcher: async (url, opts) => {
    if (first && url.endsWith('/import')) {
      first = false;
      append(pc, sample('pc-event'));
      await pc.sync();
    }
    return f.fetcher(url, opts);
  } });
  assert.equal((await phone.connect({ guest })).imported, true);
  assert.deepEqual(phone.load().events.map(e => e.id), ['pc-event', 'guest-event']);
  assert.deepEqual(f.log.filter(r => r.path === 'import').map(r => r.body.base_rev), [0, 1]);
});

test('구형 메모의 과제를 확인할 수 없으면 원본을 보관하고 같은 이관을 반복하지 않는다', async () => {
  const f = fixture(), guest = guestStore([sample('guest-event')]);
  let imports = 0;
  const client = f.create({fetcher: async (url, options) => {
    if (!url.endsWith('/import')) return f.fetcher(url, options);
    imports++;
    return Response.json({error:'GUEST_CONTEXT_REQUIRED'}, {status:409});
  }});
  assert.deepEqual(await client.connect({guest}), {imported:false});
  assert.equal(client.status, 'guest_context_required');
  assert.equal(imports, 1);
  assert.equal(guest.load().events.length, 1);
});

test('오프라인 기기의 옛 쓰기는 다른 기기 전체 초기화 뒤 새 판으로 재전송하지 않는다', async () => {
  const f = fixture(), phone = f.create(), pc = f.create();
  await pc.connect({ guest: guestStore([sample('old')]) });
  await phone.connect();
  f.offline(true);
  append(phone, sample('pending-private'));
  await assert.rejects(phone.sync());
  f.offline(false);
  await pc.resetRemote();
  await phone.sync();
  assert.deepEqual(phone.load().events, []);
  const attempts = f.log.filter(r => r.path === 'push');
  assert.ok(attempts.length > 0);
  assert.ok(attempts.every(r => r.body.base_rev === 1));
  assert.equal(phone.resetRev, 2);
});

test('동시 쓰기 충돌에서 양의 사건은 버리고 같은 세대의 미확인 철회만 보낸다', async () => {
  const f = fixture(), phone = f.create(), pc = f.create();
  await phone.connect({ guest: guestStore([sample('original')]) });
  await pc.connect();
  append(pc, sample('pc-first'));
  await pc.sync();
  append(phone, sample('phone-stale'));
  append(phone, sample('tomb', 'memory.retracted'));
  await phone.sync();
  assert.equal(phone.load().events.some(e => e.id === 'phone-stale'), false);
  assert.equal(phone.load().events.find(e => e.id === 'original').redacted, true);
  assert.deepEqual(f.log.filter(r => r.path === 'push').at(-1).body.events.map(e => e.id), ['tomb']);
});

test('요청 도중 바뀐 계정 응답은 폐기하고 이전 계정 토큰을 재사용하지 않는다', async () => {
  const f = fixture();
  const a = f.create({ fetcher: async (url, opts) => {
    const answer = await f.fetcher(url, opts);
    if (url.endsWith('/backup')) f.setOwner('owner-two');
    return answer;
  } });
  await a.connect();
  await assert.rejects(a.backup(), { code: 'SESSION_CHANGED' });
  await assert.rejects(a.request('ledger'), { code: 'SESSION_CHANGED' });
  assert.ok(f.log.every(r => r.options.headers.Authorization === 'Bearer owner-one-synthetic'));
});

test('변경된 기존 사건을 증분으로 받으면 파기본이 메모리 사본을 대체한다', async () => {
  const f = fixture();
  const a = f.create({ fetcher: async (url, opts) => {
    if (url.includes('/pull?')) return Response.json({ owner: 'owner-one', server_rev: 2, reset_rev: 0, full: false,
      events: [{ ...sample('old'), payload: { topic: '' }, redacted: true }] });
    return f.fetcher(url, opts);
  } });
  await a.connect({ guest: guestStore([sample('old')]) });
  await a.sync();
  assert.equal(a.load().events[0].redacted, true);
  assert.equal(JSON.stringify(a.load()).includes('비공개 과제'), false);
});

test('원격 API 주소는 HTTPS 또는 루프백이어야 하고 로컬 페이지 CSP는 구성한 원점만 연다', async () => {
  for (const url of ['http://example.invalid', 'https://user@example.invalid', 'https://example.invalid/?key=x']) {
    assert.throws(() => trustedGenieApiBase(url));
  }
  const app = createGenieServer({ port: 0, mode: 'demo', env: { GENIE_CLOUD_API_BASE: 'https://example.invalid/functions/v1/synk-genie' } });
  const { url } = await app.listen(0);
  try {
    assert.match((await fetch(url)).headers.get('content-security-policy'), /connect-src 'self' https:\/\/example\.invalid;/);
  } finally { await app.close(); }
});

test('서버 방문 표는 빈 게스트 원장에서 생성한 사건에만 붙는다', async () => {
  const f = fixture(), guest = guestStore([]), prefix = '0'.repeat(32);
  const config = { ...f.config, getSession: () => null };
  const options = { locks: { request: (_name, run) => run() }, fetcher: async (url, opts) => {
    assert.ok(url.endsWith('/guest-start'));
    assert.equal(opts.headers.Authorization, undefined);
    return Response.json({ guest_id: prefix, guest_ticket: 'test-ticket' });
  } };
  await prepareGuestVisit(config, guest, options);
  assert.equal(guestEventId('new', guest), prefix + '.new');
  guest.load = () => ({ events: [sample(prefix + '.new')], rev: 2 });
  await f.create().connect({ guest });
  assert.equal(f.log.find(r => r.path === 'import').body.guest_ticket, 'test-ticket');
  const legacy = guestStore([sample('old')]);
  await prepareGuestVisit(config, legacy, options);
  assert.equal(guestEventId('new', legacy), 'new');
  await f.create().connect({ guest: legacy });
  assert.equal(f.log.at(-1).body.guest_ticket, undefined);
});

test('표를 기다리는 동안 다른 탭에서 만들어진 사건에는 그 표를 붙이지 않는다', async () => {
  const f = fixture(), guest = guestStore([]);
  const config = { ...f.config, getSession: () => null };
  await prepareGuestVisit(config, guest, { locks: { request: (_name, run) => run() }, fetcher: async () => {
    guest.load = () => ({ events: [sample('existing')], rev: 2 });
    return Response.json({ guest_id: '0'.repeat(32), guest_ticket: 'test-ticket' });
  } });
  assert.equal(guestEventId('new', guest), 'new');
});
