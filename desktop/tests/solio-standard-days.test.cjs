'use strict';
/* 솔리오 표준을 며칠씩 흘려본다. 한 번 누르는 시험으로는 보이지 않는 것(첫날의 첫 점검, 되살아난 문제, 꺼 둔 사이, 다녀온 카페)을 본다.
   앱의 뼈대와 시계와 카드는 진짜이고 사이트의 답과 시각만 흉내다(fixtures/std-app.cjs) */
const test = require('node:test'), assert = require('node:assert/strict');
const {A, B, MIN, HOUR, DAY, home, sweep, until, wait, put} = require('./standard/세상.cjs');
const {guard, SHOP, OK, DOWN, userOf, appOf, started} = require('./fixtures/std-app.cjs');
test.after(() => { guard.resetForTest(); sweep(); });

const BLOG = 'https://blog.example.com/', ENDED = {status: 'error', reason: 'SSL_EXPIRED', http: null, certUntil: null}, GONE = {status: 'error', reason: 'DNS', http: null, certUntil: null};
const item = f => f.items[0], says = f => [f.state, f.left, f.missed, f.passed, item(f)?.state ?? null];
/* 앱의 시계는 1분마다 오지만 여기서는 30분마다로 흘린다. 사이를 재는 시험만 더 잘게 준다 */
async function flow(app, ms, step = 30 * MIN) { for (const end = app.t + ms; app.t < end;) { app.t += step; await app.round(); await app.std().idle(); } return app.look(); }
/* 앱을 껐다가 그만큼 뒤에 다시 켠다. 저장된 것만 남는다 */
async function off(app, ms) { app.registry.drop('std'); app.t += ms; await app.round('open'); await app.std().idle(); return app.look(); }
/* 주소 하나를 적고 첫 점검까지 본 앱 */
async function open(more) { const app = await started(more); await app.hours(); await app.add(); await until(() => app.probes.includes(SHOP)); await app.std().idle(); return app; }

test('첫날: 화면이 봇의 시각을 처음 넘겨 적는 자리에서 첫 점검이 돈다. 옛 판에서 적어 두신 주소도 그렇다', async () => {
  const fresh = await started(); await fresh.add(); await until(() => fresh.probes.length); assert.equal((await fresh.look()).items.length, 1, '적으시면 바로 한 번');
  const userData = home('old'), app = appOf({userData});
  put(app.file(null, 'SolioSiteProbe'), {version: 1, seedRemoved: false, items: [{id: 'u' + '1'.repeat(16), url: SHOP, label: '내 가게', addedAt: 1}]});
  await app.sign(app.state); assert.deepEqual([(await app.look()).state, (await app.look()).rest], ['first', true], '시각이 적히기 전');
  await app.round('open'); await app.std().idle(); assert.equal(app.probes.length, 0);
  await app.hours(); await until(() => app.probes.length); await app.std().idle();
  const f = await app.look(); assert.deepEqual([f.state, f.rest, item(f).say.title], ['done', false, '내 가게가 잘 열립니다']);
});

test('사흘: 멈춘 사이트를 부르고, 살아나면 15분 안에 저절로 내리고, 카페 와이파이에서는 사이트 탓을 하지 않는다', async () => {
  const app = await open(); let f = await flow(app, 20 * HOUR); assert.deepEqual(says(f), ['done', 0, 0, 0, 'fine']);
  app.sites[SHOP] = DOWN; f = await flow(app, DAY); assert.deepEqual(says(f), ['ready', 1, 0, 0, 'ready'], '하루 안에 알아챈다'); assert.match(item(f).say.title, /열리지 않습니다/);
  delete app.sites[SHOP]; f = await flow(app, 15 * MIN, MIN); assert.deepEqual(says(f), ['done', 0, 0, 0, 'fine'], '살아난 뒤 15분');
  app.net = 'portal'; f = await off(app, 9 * HOUR); assert.deepEqual([f.why.key, f.left, item(f).state], ['OFFLINE', 0, 'fine'], '로그인 화면만 뜨는 와이파이'); assert.equal(f.why.turn, 'wait');
  app.net = true; f = await flow(app, HOUR); assert.deepEqual([f.why, ...says(f)], [null, 'done', 0, 0, 0, 'fine'], '돌아오면 누르지 않으셔도 이어진다');
});

test('넘기신 알림: 같은 문제면 며칠이 지나도 조용하고, 풀렸다가 다시 생기거나 다른 문제가 되면 다시 선다', async () => {
  const app = await open(); app.sites[SHOP] = DOWN; let f = await flow(app, DAY); const seen = item(f).mark;
  f = await app.call('answer', {id: 'site-watch', what: 'skip', seen}); assert.deepEqual(says(f), ['done', 0, 0, 1, 'skip']);
  f = await flow(app, 3 * DAY); assert.deepEqual(says(f), ['done', 0, 0, 1, 'skip'], '사흘 동안 같은 문제');
  app.sites[SHOP] = ENDED; f = await flow(app, DAY); assert.deepEqual(says(f), ['ready', 1, 0, 0, 'ready'], '급한 정도가 같아도 다른 문제다'); assert.match(item(f).say.title, /위험 경고/);
  await app.call('answer', {id: 'site-watch', what: 'skip', seen: item(f).mark});
  delete app.sites[SHOP]; f = await flow(app, DAY); assert.deepEqual(says(f), ['done', 0, 0, 0, 'fine'], '풀렸다');
  app.sites[SHOP] = ENDED; f = await flow(app, DAY); assert.deepEqual(says(f), ['ready', 1, 0, 0, 'ready'], '다시 생겼다');
});

test('넘기신 뒤 두 주를 꺼 두셨다면 급한 것은 다시 부른다. 그사이 풀렸다 다시 생겼는지 알 수 없다', async () => {
  const app = await open(); app.sites[SHOP] = DOWN; const f = await flow(app, DAY); await app.call('answer', {id: 'site-watch', what: 'skip', seen: item(f).mark});
  assert.deepEqual(says(await off(app, 3 * DAY)), ['done', 0, 0, 1, 'skip'], '사흘 꺼 둔 것은 그대로');
  assert.deepEqual(says(await off(app, 14 * DAY)), ['ready', 1, 0, 0, 'ready']);
});

test('방에서 주소를 고치시면 잠깐 뒤 그 줄이 내려가고, 남은 것은 그대로다. 되돌리면 되돌아온다', async () => {
  const app = await open(); app.sites[SHOP] = GONE; await app.add(BLOG, '블로그'); await until(() => app.probes.includes(BLOG)); await app.std().idle();
  let f = await app.look(); assert.deepEqual([f.left, f.items.length], [1, 2]);
  const bad = f.items.find(i => i.call), was = app.probes.length;
  assert.equal((await app.edit('site-watch', 'remove', {id: bad.key})).ok, true); f = await app.look(); assert.deepEqual([f.left, f.items.length], [0, 1], '지우시면 그 자리에서');
  await until(() => app.probes.length > was); await app.std().idle(); await wait(30); assert.equal((await app.look()).left, 0);
  f = await app.look(); assert.equal((await app.call('undo', {id: 'site-watch', seen: f.rev})).ok, true);
  await until(async () => (await app.look()).left === 1).catch(() => {}); await wait(60); await app.std().idle(); f = await app.look(); assert.deepEqual([f.left, f.items.length], [1, 2], '되돌리시면 다시 본다');
});

test('쉬게 하신 동안에는 부르지 않고, 다시 켜시면 그 자리에서 밀린 것을 본다', async () => {
  const app = await open(); await app.hours(false); await wait(30); await app.std().idle(); app.sites[SHOP] = DOWN; app.probes.length = 0;
  let f = await flow(app, 2 * DAY); assert.deepEqual([app.probes.length, f.rest, f.left], [0, true, 0]);
  await app.hours(true); await until(() => app.probes.length); await app.std().idle(); f = await app.look(); assert.deepEqual([f.rest, f.left], [false, 1]);
});

test('두 사람이 번갈아 쓰는 PC: 저마다의 주소와 넘김이 섞이지 않는다', async () => {
  const app = await open(); app.sites[SHOP] = DOWN; let f = await flow(app, DAY); await app.call('answer', {id: 'site-watch', what: 'skip', seen: item(f).mark});
  await app.sign(userOf(null, 2)); await app.sign(userOf(B, 3)); assert.deepEqual([(await app.look()).items.length, (await app.look()).mine.items.length], [0, 0]);
  await app.hours(); await app.add(SHOP, '우리 카페'); await until(async () => (await app.look()).items.length); await wait(40); await app.std().idle();
  assert.deepEqual(says(await app.look()), ['ready', 1, 0, 0, 'ready'], '앞사람이 넘긴 것은 이 사람의 것이 아니다');
  await app.sign(userOf(null, 4)); await app.sign(userOf(A, 5)); f = await app.look(); assert.deepEqual([...says(f), f.mine.items[0].label], ['done', 0, 0, 1, 'skip', '내 가게']);
});
