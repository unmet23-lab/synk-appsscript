import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Store } from './store.mjs';
import { createSolioCredits } from './solio-credits.mjs';
import { createSolioScenes, SOLIO_SCENES_PATH, SOLIO_SCENE_LIMITS } from './solio-scenes.mjs';

// 장면 만들기(2단계 설계 9장). 만드는 쪽은 가짜로 하고, 크레딧은 실제 지갑과 실제 저장소로 센다
const ALICE = '11111111-1111-4111-8111-111111111111', BOB = '22222222-2222-4222-8222-222222222222';
const AT = Date.parse('2026-12-17T03:00:00Z'), MIN = 60000, DAY = 86400000;
const ASK = ['aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', 'dddddddd-dddd-4ddd-8ddd-dddddddddddd'];
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01]);
const photo = (bytes = JPEG) => bytes.toString('base64');
const scene = (ask, more = {}) => ({ op: 'make', ask, motion: 'push-in', type: 'image/jpeg', photo: photo(), ...more });

// 본문 흉내: 읽을 때마다 chunks를 차례로 준다(없으면 바로 끝난다). 읽기를 열 때마다 처음부터 준다
const stream = (...chunks) => ({ cancel: async () => {}, getReader: () => {
  const left = [...chunks];
  return { read: async () => (left.length ? { value: left.shift(), done: false } : { value: undefined, done: true }), cancel: async () => {} };
} });
const BYTE = () => stream(new Uint8Array([0]));

// 만드는 쪽 흉내: 맡긴 일의 상태는 jobs에서 바꾸고, 거둘 파일은 file로 바꾼다
function maker() {
  const jobs = new Map(), sent = [];
  const p = { company: '시험 영상 회사', hosts: ['example.test'], sent, jobs, fail: false, file: null,
    async submit(q) { sent.push(q); if (p.fail) throw Error('down'); const id = 'job-' + sent.length; jobs.set(id, 'working'); return { id }; },
    async check(id) { return jobs.get(id) ?? 'failed'; },
    async collect(id) { return p.file ?? { url: `https://files.example.test/${id}.mp4`, type: 'video/mp4', size: 2048 }; } };
  return p;
}

function setup(t, { producer = maker(), give = 100, limits = {} } = {}) {
  const directory = mkdtempSync(join(tmpdir(), 'synk-solio-scenes-'));
  const store = new Store(directory);
  t.after(() => { store.close(); rmSync(directory, { recursive: true, force: true }); });
  const clock = { t: AT };
  const credits = createSolioCredits({ store, now: () => clock.t, mode: 'TEST' });
  if (give) store.transaction(() => credits.give(ALICE, { id: 'pack-1', kind: 'bought', n: give, until: AT + 365 * DAY, pay: 'pay-1' }));
  // 파일 서버 흉내: 기본은 영상의 첫 바이트를 돌려준다. net.answer를 바꿔 다른 답을 준다(오류를 돌려주면 닿지 못한 것, body가 없으면 본문 없음)
  const net = { calls: [], answer: () => ({ status: 206, headers: { 'content-type': 'video/mp4', 'content-range': 'bytes 0-0/2048' }, body: BYTE() }) };
  const fetchImpl = async (url, init) => {
    net.calls.push({ url, range: init.headers.range, redirect: init.redirect });
    const a = await net.answer(url);
    if (a instanceof Error) throw a;
    return { status: a.status, headers: new Headers(a.headers || {}), body: a.body ?? null };
  };
  const logs = [];
  const make = (user = ALICE, use = producer, wallet = credits) => createSolioScenes({ store, credits: wallet, producer: use, now: () => clock.t, limits, fetchImpl,
    log: event => logs.push(event), identity: async () => user, body: async req => req.payload,
    send: (res, status, value) => { res.status = status; res.value = value; res.writableEnded = true; }, clientAddress: () => '127.0.0.1' });
  const handler = make();
  const call = async (payload, use = handler) => {
    const req = { method: 'POST', headers: { 'content-type': 'application/json' }, payload };
    const res = Object.assign(new EventEmitter(), { headersSent: false, writableEnded: false });
    assert.equal(await use(req, res, new URL('https://workspace.synk.im' + SOLIO_SCENES_PATH)), true);
    return { status: res.status, ...res.value };
  };
  const wallet = () => { const v = credits.view(ALICE); return { left: v.left, held: v.held }; };
  return { store, clock, credits, producer, handler, make, call, wallet, net, logs };
}

test('만드는 쪽이 없으면 길이 닫혀 있어 앱에 단추가 보이지 않는다', async t => {
  const s = setup(t, { producer: null });
  const status = await s.call({ op: 'status' });
  assert.deepEqual([status.status, status.ready, 'to' in status, status.price], [200, false, false, 30]);
  const made = await s.call(scene(ASK[0]));
  assert.deepEqual([made.status, made.error.code], [503, 'SCENES_CLOSED']);
  assert.deepEqual(s.wallet(), { left: 100, held: 0 });
});

test('사진과 움직임을 받으면 30크레딧을 잡고 맡기며, 같은 요청 번호는 다시 맡기지 않는다', async t => {
  const s = setup(t);
  const status = await s.call({ op: 'status' });
  assert.deepEqual([status.ready, status.to, status.price, status.maxBytes], [true, '시험 영상 회사', 30, SOLIO_SCENE_LIMITS.photoBytes]);
  assert.ok(status.motions.includes('push-in'));
  const made = await s.call(scene(ASK[0]));
  assert.deepEqual([made.status, made.state, made.charged, made.free], [200, 'working', false, false]);
  assert.deepEqual(s.wallet(), { left: 70, held: 30 });
  assert.equal(s.producer.sent.length, 1);
  assert.deepEqual([s.producer.sent[0].photo.equals(JPEG), s.producer.sent[0].motion, s.producer.sent[0].type], [true, 'push-in', 'image/jpeg']);
  const again = await s.call(scene(ASK[0].toUpperCase(), { motion: 'orbit' }));
  assert.deepEqual([again.state, s.producer.sent.length], ['working', 1], '같은 요청 번호는 새로 맡기지 않고 그 일의 상태를 돌려준다');
  assert.deepEqual(s.wallet(), { left: 70, held: 30 });
  // 사진은 맡긴 뒤 서버에 남기지 않는다
  assert.ok(!JSON.stringify(s.store.all('solioScenes')).includes(photo()));
});

test('다 된 파일이 열리면 쓴 것으로 바꾸고, 사흘이 지나면 받을 수 없다', async t => {
  const s = setup(t);
  await s.call(scene(ASK[0]));
  await s.handler.tick();
  assert.equal((await s.call({ op: 'look', ask: ASK[0] })).state, 'working');
  s.producer.jobs.set('job-1', 'done');
  s.clock.t += 2 * MIN;
  await s.handler.tick();
  const done = await s.call({ op: 'look', ask: ASK[0] });
  assert.deepEqual([done.state, done.charged, done.url, done.until], ['done', true, 'https://files.example.test/job-1.mp4', new Date(s.clock.t + 3 * DAY).toISOString()]);
  assert.deepEqual(s.wallet(), { left: 70, held: 0 });
  assert.deepEqual(s.store.all('solioScenesLive'), []);
  s.clock.t += 3 * DAY;
  const old = await s.call({ op: 'look', ask: ASK[0] });
  assert.deepEqual([old.state, 'url' in old], ['expired', false]);
});

test('실패하거나 맡기지 못하거나 다 된 파일이 열리지 않으면 돌려준다', async t => {
  const s = setup(t);
  await s.call(scene(ASK[0]));
  s.producer.jobs.set('job-1', 'failed');
  await s.handler.tick();
  assert.deepEqual([(await s.call({ op: 'look', ask: ASK[0] })).state, s.wallet()], ['failed', { left: 100, held: 0 }]);
  s.producer.fail = true;
  const unsent = await s.call(scene(ASK[1]));
  assert.deepEqual([unsent.state, unsent.charged, s.wallet()], ['failed', false, { left: 100, held: 0 }], '맡긴 답을 받지 못했으면 바로 돌려준다');
  s.producer.fail = false;
  await s.call(scene(ASK[2]));
  s.producer.jobs.set('job-3', 'done');
  s.producer.file = { url: 'http://files.example.test/x.mp4', type: 'video/mp4', size: 1 };
  await s.handler.tick();
  assert.deepEqual([(await s.call({ op: 'look', ask: ASK[2] })).state, s.wallet()], ['failed', { left: 100, held: 0 }]);
  // 열 수 없는 파일은 요청 번호마다 따로 맡긴다. 맡길 때 30개를 잡고, 거둔 파일이 열리지 않으면 돌려준다. 주소부터 틀린 파일은 열어 보지도 않는다
  const bad = [{ url: 'https://files.example.test/x.html', type: 'text/html', size: 9 }, { url: 'https://files.example.test/x.mp4', type: 'video/mp4', size: 0 },
    { url: 'https://files.example.test/' + 'x'.repeat(2048), type: 'video/mp4', size: 9 }, null, { url: 'https:///', type: 'video/mp4', size: 1 },
    { url: 'https:///x.mp4', type: 'video/mp4', size: 1 }, { url: 'https://10.0.0.8/x.mp4', type: 'video/mp4', size: 1 }, { url: 'https://[::1]/x.mp4', type: 'video/mp4', size: 1 },
    { url: 'https://localhost/x.mp4', type: 'video/mp4', size: 1 }, { url: 'https://user:pw@files.example.test/x.mp4', type: 'video/mp4', size: 1 }];
  const calls = s.net.calls.length;
  for (const [i, file] of bad.entries()) {
    const ask = `eeeeeeee-eeee-4eee-8eee-${String(i).padStart(12, '0')}`;
    await s.call(scene(ask));
    assert.deepEqual(s.wallet(), { left: 70, held: 30 }, '맡길 때 30개를 잡는다');
    s.producer.jobs.set('job-' + s.producer.sent.length, 'done');
    s.producer.collect = async () => file;
    await s.handler.tick();
    assert.deepEqual([(await s.call({ op: 'look', ask })).state, s.wallet()], ['failed', { left: 100, held: 0 }], JSON.stringify(file)?.slice(0, 60));
  }
  assert.equal(s.net.calls.length, calls);
});

test('15분이 지나면 먼저 돌려주고, 늦게 다 된 장면은 값 없이 주며 한 시간 뒤에는 그만 본다', async t => {
  const s = setup(t);
  await s.call(scene(ASK[0]));
  await s.call(scene(ASK[1]));
  s.clock.t += 15 * MIN;
  await s.handler.tick();
  const slow = await s.call({ op: 'look', ask: ASK[0] });
  assert.deepEqual([slow.state, slow.free, s.wallet()], ['working', true, { left: 100, held: 0 }]);
  s.producer.jobs.set('job-1', 'done');
  await s.handler.tick();
  const late = await s.call({ op: 'look', ask: ASK[0] });
  assert.deepEqual([late.state, late.charged, late.free, s.wallet()], ['done', false, true, { left: 100, held: 0 }]);
  s.clock.t += 60 * MIN;
  await s.handler.tick();
  assert.deepEqual([(await s.call({ op: 'look', ask: ASK[1] })).state, s.store.all('solioScenesLive').length, s.wallet()], ['failed', 0, { left: 100, held: 0 }]);
});

test('맡기는 도중 멈춘 줄과 줄이 없는 장면 잡기는 기한이 지나면 돌려준다', async t => {
  const s = setup(t);
  const ask = ASK[0], key = `${ALICE}:${ask}`;
  s.store.transaction(() => {
    assert.equal(s.credits.hold(ALICE, { id: 'scene:' + ask, what: 'scene', n: 30, until: AT + 75 * MIN }).ok, true);
    s.store.put('solioScenes', key, { v: 1, user: ALICE, ask, motion: 'orbit', hold: 'scene:' + ask, state: 'holding', job: '', at: AT, charged: false, free: false, url: '', keep: 0 });
    s.store.put('solioScenesLive', key, { user: ALICE, ask, at: AT });
    assert.equal(s.credits.hold(ALICE, { id: 'scene:' + ASK[1], what: 'scene', n: 30, until: AT + MIN }).ok, true);
  });
  assert.deepEqual(s.wallet(), { left: 40, held: 60 });
  s.clock.t += 2 * MIN;
  await s.handler.tick();
  assert.deepEqual(s.wallet(), { left: 70, held: 30 }, '줄이 없는 잡기는 기한이 지나면 돌려준다');
  s.clock.t += SOLIO_SCENE_LIMITS.lostMs;
  await s.handler.tick();
  assert.deepEqual([(await s.call({ op: 'look', ask })).state, s.wallet()], ['failed', { left: 100, held: 0 }]);
});

test('크레딧이 모자라거나 입력이 틀리면 맡기지 않고, 남의 장면은 볼 수 없다', async t => {
  const s = setup(t, { give: 20 });
  const short = await s.call(scene(ASK[0]));
  assert.deepEqual([short.status, short.error.code, s.producer.sent.length], [402, 'CREDITS_SHORT', 0]);
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]);
  for (const bad of [scene(ASK[1], { motion: 'fly' }), scene(ASK[1], { type: 'image/gif' }), scene(ASK[1], { type: 'image/png' }),
    scene(ASK[1], { photo: 'not base64!' }), scene(ASK[1], { photo: '' }), scene('not-a-uuid'), { ...scene(ASK[1]), prompt: '바다로 가 줘' },
    { op: 'make', ask: ASK[1], motion: 'push-in', type: 'image/jpeg' }, { op: 'look' }, { op: 'status', extra: 1 }]) {
    assert.equal((await s.call(bad)).status, 400, JSON.stringify(bad).slice(0, 80));
  }
  assert.equal((await s.call(scene(ASK[1], { type: 'image/png', photo: photo(png) }))).error.code, 'CREDITS_SHORT', '꼴이 맞는 PNG는 받는다');
  const big = Buffer.concat([JPEG, Buffer.alloc(SOLIO_SCENE_LIMITS.photoBytes)]);
  assert.deepEqual([(await s.call(scene(ASK[1], { photo: photo(big) }))).status, s.producer.sent.length], [413, 0]);
  assert.equal((await s.call({ op: 'look', ask: ASK[2] })).status, 404);
  s.store.transaction(() => s.credits.give(ALICE, { id: 'pack-2', kind: 'bought', n: 100, until: AT + 365 * DAY, pay: 'pay-2' }));
  assert.equal((await s.call(scene(ASK[3]))).state, 'working');
  assert.equal((await s.call({ op: 'look', ask: ASK[3] }, s.make(BOB))).status, 404, '다른 계정은 같은 요청 번호로 보지 못한다');
});

test('다 된 파일을 거두지 못하면 다음 차례에 다시 거두고, 거두면 그때 쓴 것으로 바꾼다', async t => {
  const s = setup(t);
  await s.call(scene(ASK[0]));
  s.producer.jobs.set('job-1', 'done');
  const collect = s.producer.collect;
  s.producer.collect = async () => { throw Error('잠깐 답하지 않음'); };
  await s.handler.tick();
  assert.deepEqual([(await s.call({ op: 'look', ask: ASK[0] })).state, s.wallet()], ['working', { left: 70, held: 30 }]);
  s.producer.collect = collect;
  await s.handler.tick();
  const done = await s.call({ op: 'look', ask: ASK[0] });
  assert.deepEqual([done.state, done.charged, s.wallet()], ['done', true, { left: 70, held: 0 }]);
});

test('판매 설정이 바뀌어 다른 MODE에서 잡은 몫이면 쓴 것으로 셀 수 없어 돌려주고 장면은 값 없이 준다', async t => {
  const s = setup(t);
  await s.call(scene(ASK[0]));
  s.producer.jobs.set('job-1', 'done');
  const live = createSolioCredits({ store: s.store, now: () => s.clock.t, mode: 'LIVE' });
  await s.make(ALICE, s.producer, live).tick();
  const done = await s.call({ op: 'look', ask: ASK[0] });
  assert.deepEqual([done.state, done.charged, s.wallet()], ['done', false, { left: 100, held: 0 }]);
});

test('끝난 일 줄은 30일 뒤 지우고, 도는 일 줄은 남긴다', async t => {
  const s = setup(t);
  await s.call(scene(ASK[0]));
  s.producer.jobs.set('job-1', 'done');
  await s.handler.tick();
  assert.equal((await s.call({ op: 'look', ask: ASK[0] })).state, 'done');
  s.clock.t += 30 * DAY;
  await s.call(scene(ASK[1]));
  await s.handler.tick();
  assert.deepEqual([(await s.call({ op: 'look', ask: ASK[0] })).status, (await s.call({ op: 'look', ask: ASK[1] })).state], [404, 'working']);
  // 지운 줄의 요청 번호를 다시 쓰면 지갑에 남은 기록 때문에 새로 잡을 수 없으니, 맡기지 않고 크레딧도 건드리지 않는다
  const sent = s.producer.sent.length, before = s.wallet();
  const again = await s.call(scene(ASK[0]));
  assert.deepEqual([again.status, again.error?.code, s.producer.sent.length, s.wallet()], [409, 'ASK_USED', sent, before]);
});

test('만드는 쪽 연결이 빠져 길이 닫혀도 도는 장면은 15분에 돌려주고 75분에 끝낸다', async t => {
  const s = setup(t);
  await s.call(scene(ASK[0]));
  assert.deepEqual(s.wallet(), { left: 70, held: 30 });
  const shut = s.make(ALICE, null);
  assert.equal(shut.open(), false);
  assert.equal((await s.call(scene(ASK[1]), shut)).status, 503);
  await shut.tick();
  assert.deepEqual(s.wallet(), { left: 70, held: 30 }, '15분 전에는 기다린다');
  s.clock.t += SOLIO_SCENE_LIMITS.giveUpMs;
  await shut.tick();
  const back = await s.call({ op: 'look', ask: ASK[0] }, shut);
  assert.deepEqual([back.state, back.free, s.wallet()], ['working', true, { left: 100, held: 0 }]);
  s.clock.t += SOLIO_SCENE_LIMITS.lateMs;
  await shut.tick();
  assert.deepEqual([(await s.call({ op: 'look', ask: ASK[0] }, shut)).state, s.wallet()], ['failed', { left: 100, held: 0 }]);
});

test('다 된 파일은 첫 바이트를 실제로 받아 본 뒤에야 쓴 것으로 바꾸고, 열리지 않으면 돌려주며 파일 서버가 잠깐 답하지 않으면 다음 차례에 다시 본다', async t => {
  const s = setup(t, { give: 300 });
  const cases = [{ status: 404 }, { status: 200, headers: { 'content-type': 'text/html', 'content-length': '9' }, body: BYTE() },
    { status: 206, headers: { 'content-type': 'video/mp4', 'content-range': 'bytes 0-0/0' }, body: BYTE() }, { status: 302, headers: { location: 'https://10.0.0.8/x.mp4' } },
    { status: 206, headers: { 'content-type': 'video/mp4', 'content-range': 'bytes 0-0/2048' } },
    { status: 206, headers: { 'content-type': 'video/mp4', 'content-range': 'bytes 0-0/2048' }, body: stream() },
    { status: 200, headers: { 'content-type': 'video/mp4', 'content-length': '2048' }, body: stream() }];
  for (const [i, answer] of cases.entries()) {
    const ask = `ffffffff-ffff-4fff-8fff-${String(i).padStart(12, '0')}`;
    await s.call(scene(ask));
    s.producer.jobs.set('job-' + s.producer.sent.length, 'done');
    s.net.answer = () => answer;
    await s.handler.tick();
    assert.deepEqual([(await s.call({ op: 'look', ask })).state, s.wallet()], ['failed', { left: 300, held: 0 }], JSON.stringify(answer));
  }
  // 닿지 못하거나 503이면 다음 차례에 다시 본다. 옮겨 가라는 답은 받을 주소면 따라간다
  const ask = 'ffffffff-ffff-4fff-8fff-0000000000ff';
  await s.call(scene(ask));
  const job = 'job-' + s.producer.sent.length;
  s.producer.jobs.set(job, 'done');
  for (const answer of [new Error('ECONNRESET'), { status: 503 }]) {
    s.net.answer = () => answer;
    await s.handler.tick();
    assert.deepEqual([(await s.call({ op: 'look', ask })).state, s.wallet()], ['working', { left: 270, held: 30 }], String(answer.status ?? answer.message));
  }
  s.net.calls.length = 0;
  s.net.answer = url => (url.startsWith('https://cdn.example.test/') ? { status: 200, headers: { 'content-type': 'video/mp4', 'content-length': '2048' }, body: BYTE() }
    : { status: 307, headers: { location: 'https://cdn.example.test/x.mp4' } });
  await s.handler.tick();
  const done = await s.call({ op: 'look', ask });
  assert.deepEqual([done.state, done.charged, done.url, s.wallet()], ['done', true, `https://files.example.test/${job}.mp4`, { left: 270, held: 0 }]);
  assert.deepEqual(s.net.calls.map(c => [c.url, c.range, c.redirect]), [[`https://files.example.test/${job}.mp4`, 'bytes=0-0', 'manual'], ['https://cdn.example.test/x.mp4', 'bytes=0-0', 'manual']]);
});

test('15분이 되기 직전에 보기 시작해 15분이 지나서 다 된 장면은 쓴 것으로 바꾸지 않고 돌려준 뒤 값 없이 준다', async t => {
  const s = setup(t);
  await s.call(scene(ASK[0]));
  s.clock.t += SOLIO_SCENE_LIMITS.giveUpMs - 1000;
  s.producer.jobs.set('job-1', 'done');
  const check = s.producer.check;
  s.producer.check = async id => { s.clock.t += 2000; return check(id); };
  await s.handler.tick();
  const done = await s.call({ op: 'look', ask: ASK[0] });
  assert.deepEqual([done.state, done.charged, done.free, s.wallet()], ['done', false, true, { left: 100, held: 0 }]);
});

test('75분이 지난 일은 다 되어 있어도 끝난 일이라 주지 않는다(보는 사이 75분이 지나도 같다)', async t => {
  const s = setup(t);
  const { giveUpMs, lateMs } = SOLIO_SCENE_LIMITS;
  await s.call(scene(ASK[0]));
  s.producer.jobs.set('job-1', 'done');
  s.clock.t += giveUpMs + lateMs;
  await s.handler.tick();
  const end = await s.call({ op: 'look', ask: ASK[0] });
  assert.deepEqual([end.state, 'url' in end, s.wallet()], ['failed', false, { left: 100, held: 0 }]);
  await s.call(scene(ASK[1]));
  s.producer.jobs.set('job-2', 'done');
  s.clock.t += giveUpMs + lateMs - 1000;
  const check = s.producer.check;
  s.producer.check = async id => { s.clock.t += 2000; return check(id); };
  await s.handler.tick();
  assert.deepEqual([(await s.call({ op: 'look', ask: ASK[1] })).state, s.wallet()], ['failed', { left: 100, held: 0 }]);
});

test('15분은 만드는 쪽이 맡기기를 받아들인 때부터 잰다', async t => {
  const s = setup(t);
  const submit = s.producer.submit;
  s.producer.submit = async q => { s.clock.t += 50000; return submit(q); };
  await s.call(scene(ASK[0]));
  // 맡긴 때부터는 15분이 지났고 받아들인 때부터는 아직이다
  s.clock.t += SOLIO_SCENE_LIMITS.giveUpMs - 1000;
  await s.handler.tick();
  assert.deepEqual([(await s.call({ op: 'look', ask: ASK[0] })).free, s.wallet()], [false, { left: 70, held: 30 }]);
  s.clock.t += 1000;
  await s.handler.tick();
  assert.deepEqual([(await s.call({ op: 'look', ask: ASK[0] })).free, s.wallet()], [true, { left: 100, held: 0 }]);
});

test('돌려주기는 만드는 쪽을 보기 전에 모두 하고, 맡긴 일은 여섯씩 함께 본다', async t => {
  const s = setup(t, { give: 600 });
  for (let i = 0; i < 12; i++) await s.call(scene(`abababab-abab-4bab-8bab-${String(i).padStart(12, '0')}`));
  assert.deepEqual(s.wallet(), { left: 240, held: 360 });
  let busy = 0, most = 0;
  const seen = [];
  s.producer.check = async () => {
    seen.push(s.wallet().held);
    busy += 1; most = Math.max(most, busy);
    await new Promise(done => setTimeout(done, 5));
    busy -= 1;
    return 'working';
  };
  s.clock.t += SOLIO_SCENE_LIMITS.giveUpMs;
  await s.handler.tick();
  assert.deepEqual(s.wallet(), { left: 600, held: 0 });
  assert.deepEqual([seen.length, seen.every(held => held === 0), most], [12, true, 6]);
});

test('끝내지 못한 줄 없는 잡기는 10분 동안 건너뛰어 뒤의 잡기를 막지 않고, 10분 뒤 다시 끝내 본다', async t => {
  const s = setup(t, { limits: { strayBatch: 2 } });
  const ids = ASK.slice(0, 3).map(ask => 'scene:' + ask);
  s.store.transaction(() => ids.forEach((id, i) => assert.equal(s.credits.hold(ALICE, { id, what: 'scene', n: 30, until: AT + (i + 1) * MIN }).ok, true)));
  let down = true;
  const broken = { ...s.credits, settle: (user, q) => (down && q.id !== ids[2] ? { ok: false, code: 'BUSY' } : s.credits.settle(user, q)) };
  const h = s.make(ALICE, s.producer, broken);
  s.clock.t += 4 * MIN;
  await h.tick();
  assert.deepEqual(s.wallet(), { left: 10, held: 90 }, '앞의 둘이 실패한다');
  await h.tick();
  assert.deepEqual(s.wallet(), { left: 40, held: 60 }, '실패한 둘을 건너뛰고 셋째를 돌려준다');
  down = false;
  s.clock.t += 10 * MIN;
  await h.tick();
  assert.deepEqual(s.wallet(), { left: 100, held: 0 });
});

test('회사 이름이 없는 만드는 쪽으로는 길을 열지 않는다', async t => {
  const s = setup(t);
  for (const company of [undefined, '', '   ', 'x'.repeat(81), 7]) assert.throws(() => s.make(ALICE, { ...maker(), company }), TypeError, String(company));
  assert.equal((await s.call({ op: 'status' }, s.make(ALICE, { ...maker(), company: ' 시험 영상 회사 ' }))).to, '시험 영상 회사');
});

test('만드는 쪽이 돌려준 오류 글은 운영 기록에 남기지 않는다', async t => {
  const s = setup(t);
  s.producer.submit = async q => { throw Error(q.photo.toString('base64')); };
  const made = await s.call(scene(ASK[0]));
  assert.deepEqual([made.state, s.wallet()], ['failed', { left: 100, held: 0 }]);
  assert.deepEqual(s.logs, [{ event: 'solio-scene-submit-failed', reason: 'error' }]);
  assert.ok(!JSON.stringify(s.logs).includes(photo()));
});

test('장부를 읽지 못해도 차례는 실패를 던지지 않고 기록만 남긴 채 다음 단계로 간다', async t => {
  const s = setup(t);
  await s.call(scene(ASK[0]));
  s.store.all = kind => { if (kind === 'solioScenesLive') throw Error('database is locked'); return Object.getPrototypeOf(s.store).all.call(s.store, kind); };
  const broken = { ...s.credits, overdue: () => { throw Error('database is locked'); } };
  try {
    await s.make(ALICE, s.producer, broken).tick();
  } finally {
    delete s.store.all;
  }
  assert.deepEqual(s.logs.map(x => [x.event, x.stage, x.reason]), [['solio-scene-tick-failed', 'live', 'error'], ['solio-scene-tick-failed', 'stray', 'error']]);
});

test('요청 번호나 종류가 글자가 아니면(배열 따위) 400으로 받지 않는다', async t => {
  const s = setup(t);
  for (const bad of [scene([ASK[0]]), scene(ASK[0], { type: ['image/jpeg'] }), scene(ASK[0], { motion: ['push-in'] }), { op: 'look', ask: [ASK[0]] }]) {
    assert.equal((await s.call(bad)).status, 400, JSON.stringify(bad).slice(0, 80));
  }
  assert.deepEqual([s.producer.sent.length, s.wallet()], [0, { left: 100, held: 0 }]);
});

test('만드는 쪽이 밝힌 호스트가 아닌 주소의 파일은 열어 보지 않고 돌려주며, 다른 호스트로 옮겨 가라는 답도 따라가지 않는다', async t => {
  const s = setup(t, { give: 300 });
  const asks = ['f0f0f0f0-f0f0-4f0f-8f0f-000000000001', 'f0f0f0f0-f0f0-4f0f-8f0f-000000000002', 'f0f0f0f0-f0f0-4f0f-8f0f-000000000003'];
  for (const [ask, url] of [[asks[0], 'https://elsewhere.test/x.mp4'], [asks[1], 'https://notexample.test/x.mp4']]) {
    await s.call(scene(ask));
    s.producer.jobs.set('job-' + s.producer.sent.length, 'done');
    s.producer.collect = async () => ({ url, type: 'video/mp4', size: 9 });
    await s.handler.tick();
    assert.deepEqual([(await s.call({ op: 'look', ask })).state, s.wallet()], ['failed', { left: 300, held: 0 }], url);
  }
  assert.equal(s.net.calls.length, 0);
  await s.call(scene(asks[2]));
  s.producer.jobs.set('job-' + s.producer.sent.length, 'done');
  s.producer.collect = async () => ({ url: 'https://files.example.test/y.mp4', type: 'video/mp4', size: 9 });
  s.net.answer = () => ({ status: 302, headers: { location: 'https://elsewhere.test/y.mp4' } });
  await s.handler.tick();
  assert.deepEqual([(await s.call({ op: 'look', ask: asks[2] })).state, s.wallet(), s.net.calls.map(c => c.url)],
    ['failed', { left: 300, held: 0 }, ['https://files.example.test/y.mp4']]);
});

test('파일을 내주는 호스트를 밝히지 않은 만드는 쪽으로는 길을 열지 않는다', t => {
  const s = setup(t);
  for (const hosts of [undefined, [], 'example.test', [7], [''], ['10.0.0.8'], ['localhost'], ['[::1]'], ['files.local'], ['example.test/x'],
    ['example.test:443'], ['EXAMPLE.test'], Array(11).fill('example.test')]) {
    assert.throws(() => s.make(ALICE, { ...maker(), hosts }), TypeError, JSON.stringify(hosts));
  }
  assert.equal(typeof s.make(ALICE, { ...maker(), hosts: ['example.test', 'cdn.example.net'] }), 'function');
});

test('206은 전체 크기를 몰라도, 200은 크기를 적지 않아도 본문의 첫 조각을 받으면 열리는 파일이고, 빈 조각만 이어지거나 본문이 늦으면 다음 차례에 다시 본다', async t => {
  const s = setup(t, { give: 300, limits: { askMs: 50 } });
  const empty = new Uint8Array(0);
  const cases = [
    [{ status: 206, headers: { 'content-type': 'video/mp4', 'content-range': 'bytes 0-0/*' }, body: BYTE() }, 'done'],
    [{ status: 200, headers: { 'content-type': 'video/mp4' }, body: stream(empty, new Uint8Array([0])) }, 'done'],
    [{ status: 200, headers: { 'content-type': 'video/mp4' }, body: stream() }, 'failed'],
    [{ status: 206, headers: { 'content-type': 'video/mp4', 'content-range': 'bytes 0-0/2048' }, body: stream(...Array(8).fill(empty)) }, 'working'],
    [{ status: 206, headers: { 'content-type': 'video/mp4', 'content-range': 'bytes 0-0/2048' },
      body: { cancel: async () => {}, getReader: () => ({ read: () => new Promise(() => {}), cancel: async () => {} }) } }, 'working'],
  ];
  for (const [i, [answer, state]] of cases.entries()) {
    const ask = `f1f1f1f1-f1f1-4f1f-8f1f-${String(i).padStart(12, '0')}`;
    await s.call(scene(ask));
    s.producer.jobs.set('job-' + s.producer.sent.length, 'done');
    s.net.answer = () => answer;
    await s.handler.tick();
    assert.equal((await s.call({ op: 'look', ask })).state, state, JSON.stringify(answer.headers));
  }
  assert.deepEqual(s.wallet(), { left: 180, held: 60 });
});

test('맡긴 일을 보는 묶음이 오래 걸려도 다음 차례의 기한 보기는 기다리지 않는다', async t => {
  const s = setup(t);
  await s.call(scene(ASK[0]));
  let release;
  const gate = new Promise(done => { release = done; });
  s.producer.check = async () => { await gate; return 'working'; };
  const first = s.handler.tick();
  s.clock.t += SOLIO_SCENE_LIMITS.giveUpMs;
  const second = s.handler.tick();
  assert.equal(second, first, '도는 묶음이 있으면 새 묶음을 띄우지 않는다');
  assert.deepEqual([(await s.call({ op: 'look', ask: ASK[0] })).free, s.wallet()], [true, { left: 100, held: 0 }]);
  release();
  await first;
});

test('15분과 75분은 받아들인 때부터 그대로 재고 일이 끝나는 때는 크레딧 잡기의 기한보다 이르며, 3분이 지나서야 받은 맡긴 답은 잃은 것으로 보고 돌려준다', async t => {
  const s = setup(t);
  const { lostMs, giveUpMs, lateMs } = SOLIO_SCENE_LIMITS;
  const submit = s.producer.submit;
  s.producer.submit = async q => { s.clock.t += 61000; return submit(q); };
  await s.call(scene(ASK[0]));
  assert.deepEqual(s.credits.holdsOf(ALICE, 'scene').map(h => h.until), [AT + lostMs + giveUpMs + lateMs]);
  const accepted = AT + 61000;
  s.clock.t = accepted + giveUpMs - 1;
  await s.handler.tick();
  assert.deepEqual([(await s.call({ op: 'look', ask: ASK[0] })).free, s.wallet()], [false, { left: 70, held: 30 }]);
  s.clock.t += 1;
  await s.handler.tick();
  assert.deepEqual([(await s.call({ op: 'look', ask: ASK[0] })).free, s.wallet()], [true, { left: 100, held: 0 }]);
  s.clock.t = accepted + giveUpMs + lateMs - 1;
  await s.handler.tick();
  assert.equal((await s.call({ op: 'look', ask: ASK[0] })).state, 'working');
  s.clock.t += 1;
  await s.handler.tick();
  assert.equal((await s.call({ op: 'look', ask: ASK[0] })).state, 'failed');
  // 맡긴 답이 3분이 지나서야 오면(서버가 멈췄던 때) 기한 보기처럼 잃은 것으로 보고 돌려준다
  s.producer.submit = async q => { s.clock.t += lostMs; return submit(q); };
  const made = await s.call(scene(ASK[1]));
  assert.deepEqual([made.state, s.wallet()], ['failed', { left: 100, held: 0 }]);
});

test('만드는 쪽을 부르는 수는 늦어서 기다리기를 그만둔 부르기까지 세어 여섯을 넘지 않고, 늦은 부르기가 끝나면 다음 차례에 다시 부른다', async t => {
  const s = setup(t, { give: 600, limits: { askMs: 20 } });
  for (let i = 0; i < 12; i++) await s.call(scene(`acacacac-acac-4cac-8cac-${String(i).padStart(12, '0')}`));
  let busy = 0, most = 0, calls = 0, slow = true;
  s.producer.check = async () => {
    calls += 1; busy += 1; most = Math.max(most, busy);
    if (slow) await new Promise(done => setTimeout(done, 120));
    busy -= 1;
    return 'working';
  };
  await s.handler.tick();
  assert.deepEqual([calls, most], [6, 6], '여섯이 늦어 기다리기를 그만두어도 새로 부르지 않는다');
  await s.handler.tick();
  assert.equal(calls, 6, '늦은 부르기가 아직 끝나지 않았으면 다음 차례에도 부르지 않는다');
  await new Promise(done => setTimeout(done, 200));
  slow = false;
  await s.handler.tick();
  assert.deepEqual([calls, most], [18, 6]);
});

test('기한이 지났는데 살아 있는 줄(돌려주기가 실패하고 있는 줄)의 잡기는 기한 보기에 맡기고 10분 동안 건너뛰어, 뒤의 줄 없는 잡기를 막지 않는다', async t => {
  const s = setup(t, { give: 200, limits: { strayBatch: 2 } });
  const { lostMs, giveUpMs, lateMs } = SOLIO_SCENE_LIMITS;
  await s.call(scene(ASK[0]));
  await s.call(scene(ASK[1]));
  const stray = 'scene:' + ASK[2], live = ['scene:' + ASK[0], 'scene:' + ASK[1]];
  s.store.transaction(() => assert.equal(s.credits.hold(ALICE, { id: stray, what: 'scene', n: 30, until: AT + lostMs + giveUpMs + lateMs + MIN }).ok, true));
  let down = true;
  const broken = { ...s.credits, settle: (user, q) => (down && live.includes(q.id) ? { ok: false, code: 'BUSY' } : s.credits.settle(user, q)) };
  const h = s.make(ALICE, s.producer, broken);
  s.clock.t = AT + lostMs + giveUpMs + lateMs + 2 * MIN;
  await h.tick();
  assert.deepEqual(s.wallet(), { left: 110, held: 90 }, '살아 있는 두 줄은 돌려주기가 실패한다');
  await h.tick();
  assert.deepEqual(s.wallet(), { left: 140, held: 60 }, '살아 있는 두 줄의 잡기를 건너뛰고 줄 없는 잡기를 돌려준다');
  down = false;
  await h.tick();
  assert.deepEqual([(await s.call({ op: 'look', ask: ASK[0] })).state, s.wallet()], ['failed', { left: 200, held: 0 }]);
});
