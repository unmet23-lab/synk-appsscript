// 미리 서울 익명 핵심 행동(mongle_day1_complete): 측정 목록과 송신 꼴이 같은지, synk.im에서 Day 1을 처음 닫을 때만 한 번 나가는지 본다
// (장 261207-ACADEMY-mongle-first-three-weeks 완료 조건 6 「Day 1을 처음 닫을 때 한 번 나가고, 허락하지 않은 브라우저에서는 0건」)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { LATER_KEY, MONGLE_ACTIONS, MONGLE_PAGE, VISIT_ASSET, sendFirstDayOne, sendLater, sendMongleAction, tryMongleAction } from '../experiences/mongle-app/lib/core-action.mjs';
import * as C from '../experiences/mongle-app/lib/course.mjs';
import 행동목록 from '../tools/사이트방문/핵심행동목록.json' with { type: 'json' };

const read = (rel) => fs.readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');
const FORM = { action: 'https://forms.example/f', record: 'entry.1' };
// 보낸 것과 자산을 부른 횟수를 센다
const deps = (over = {}, extra = {}) => {
  const seen = { sent: [], loads: 0 };
  return {
    seen,
    opts: {
      load: async () => { seen.loads += 1; return { FORM, counting: () => true, pageOf: () => MONGLE_PAGE, ...over }; },
      fetch: async (url, o) => { seen.sent.push({ url, o }); },
      win: {}, doc: {}, href: 'https://synk.im/korean/mongle/', ...extra,
    },
  };
};
const tick = () => new Promise((r) => { setTimeout(r, 0); });
// 기기 저장소를 흉내 낸다
const memory = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };

test('쪽, 행동 이름, 방문 자산이 사이트 측정 도구와 같다', () => {
  assert.deepEqual(행동목록[MONGLE_PAGE], [...MONGLE_ACTIONS]);
  assert.ok(read('tools/사이트방문/행동송신.mjs').includes(`import("${VISIT_ASSET}")`));
});

test('행동 하나는 목록의 세 칸만 담아 보내고, 모르는 행동과 세지 않는 자리에서는 보내지 않는다', async () => {
  const d = deps();
  assert.equal(await sendMongleAction('mongle_day1_complete', d.opts), true);
  assert.equal(d.seen.sent.length, 1);
  const { url, o } = d.seen.sent[0];
  assert.equal(url, FORM.action);
  assert.equal(o.credentials, 'omit'); assert.equal(o.referrerPolicy, 'no-referrer'); assert.equal(o.mode, 'no-cors'); assert.equal(o.keepalive, true);
  assert.deepEqual([...o.body.keys()], [FORM.record]);
  assert.deepEqual(JSON.parse(o.body.get(FORM.record)), { 판: 'action-v1', 쪽: '/korean/mongle/', 행동: 'mongle_day1_complete' });
  for (const [why, name, over, extra] of [
    ['모르는 행동', 'mongle_other', {}, {}],
    ['방문 집계를 허락하지 않음', 'mongle_day1_complete', { counting: () => false }, {}],
    ['다른 쪽', 'mongle_day1_complete', { pageOf: () => '/korean/' }, {}],
    ['미리 그리기', 'mongle_day1_complete', {}, { doc: { prerendering: true } }],
    ['자산을 못 부름', 'mongle_day1_complete', {}, { load: async () => { throw new Error('offline'); } }],
    ['보내기 실패', 'mongle_day1_complete', {}, { fetch: async () => { throw new Error('offline'); } }],
  ]) {
    const x = deps(over, extra);
    assert.equal(await sendMongleAction(name, x.opts), false, why);
    assert.equal(x.seen.sent.length, 0, why);
  }
});

test('synk.im 밖에서는 이 코드가 방문 셈 자산을 부르지도 보내지도 않는다', async () => {
  for (const href of ['http://localhost:5441/', 'http://127.0.0.1:5419/?day=1', 'https://synk.im.example.com/korean/mongle/', 'https://notsynk.im/korean/mongle/', 'not a url', undefined]) {
    const x = deps({}, { href });
    assert.equal(await sendMongleAction('mongle_day1_complete', x.opts), false, String(href));
    assert.equal(x.seen.loads, 0, String(href));
    assert.equal(x.seen.sent.length, 0, String(href));
  }
  const sub = deps({}, { href: 'https://www.synk.im/korean/mongle/' });
  assert.equal(await sendMongleAction('mongle_day1_complete', sub.opts), true);
});

test('Day 1을 처음 닫을 때만 한 번 보내고, 다시 걸은 날과 다른 Day는 보내지 않는다', async () => {
  const 보냄 = [], send = async (name) => { 보냄.push(name); return 'sent'; }, store = memory();
  // 진도로 「처음」을 가린다: 닫기 전에 아직 마치지 않았으면 처음이다
  let state = C.fresh();
  const first = !C.isDone(state, 1);
  state = C.finish(state, 1, Date.parse('2026-12-16T03:00:00Z'));
  assert.equal(sendFirstDayOne(1, first, { send, store }), true);
  await tick();
  assert.deepEqual(보냄, ['mongle_day1_complete']);
  assert.equal(sendFirstDayOne(1, !C.isDone(state, 1), { send, store }), false, '이미 마친 Day 1');
  assert.equal(sendFirstDayOne(2, true, { send, store }), false, 'Day 2');
  assert.equal(sendFirstDayOne(1, undefined, { send, store }), false);
  await tick();
  assert.deepEqual(보냄, ['mongle_day1_complete']);
  assert.equal(store.getItem(LATER_KEY), null, '보냈으면 적어 두지 않는다');
  // 보내다 실패해도(던지거나 거절), 저장이 막힌 브라우저여도 화면 쪽으로 던지지 않는다
  const shut = { getItem() { throw new Error('x'); }, setItem() { throw new Error('x'); }, removeItem() { throw new Error('x'); } };
  assert.equal(sendFirstDayOne(1, true, { send: () => { throw new Error('x'); }, store: memory() }), true);
  assert.equal(sendFirstDayOne(1, true, { send: async () => { throw new Error('x'); }, store: shut }), true);
  assert.equal(sendLater({ send, store: shut }), false);
  await tick();
});

test('끊긴 채 Day 1을 처음 마치면 적어 두었다가, 다음에 열 때 그때의 허락을 보고 한 번만 보낸다', async () => {
  const store = memory();
  // 끊겨서 방문 셈 자산을 부르지 못했다
  const offline = deps({}, { load: async () => { throw new TypeError('Failed to fetch'); } });
  assert.equal(sendFirstDayOne(1, true, { send: (a) => tryMongleAction(a, offline.opts), store }), true);
  await tick();
  assert.equal(store.getItem(LATER_KEY), 'mongle_day1_complete');
  // 다시 열었는데 보내다 또 끊기면 그대로 둔다
  const cut = deps({}, { fetch: async () => { throw new TypeError('Failed to fetch'); } });
  assert.equal(sendLater({ send: (a) => tryMongleAction(a, cut.opts), store }), true);
  await tick();
  assert.equal(store.getItem(LATER_KEY), 'mongle_day1_complete');
  // 연결되었고 허락한 브라우저면 한 번 보내고 지운다. 그 뒤로는 자산도 부르지 않는다
  const online = deps();
  assert.equal(sendLater({ send: (a) => tryMongleAction(a, online.opts), store }), true);
  await tick();
  assert.equal(online.seen.sent.length, 1);
  assert.equal(store.getItem(LATER_KEY), null);
  assert.equal(sendLater({ send: (a) => tryMongleAction(a, online.opts), store }), false);
  await tick();
  assert.equal(online.seen.loads, 1);
  // 그사이 허락을 거두었으면 보내지 않고 지운다
  const s2 = memory();
  s2.setItem(LATER_KEY, 'mongle_day1_complete');
  const denied = deps({ counting: () => false });
  assert.equal(sendLater({ send: (a) => tryMongleAction(a, denied.opts), store: s2 }), true);
  await tick();
  assert.equal(denied.seen.sent.length, 0);
  assert.equal(s2.getItem(LATER_KEY), null);
  // 세 갈래: 보냄, 세지 않는 자리, 연결이 없어 다시 보낼 것
  assert.equal(await tryMongleAction('mongle_day1_complete', deps().opts), 'sent');
  for (const [why, over, extra] of [['허락 없음', { counting: () => false }, {}], ['다른 쪽', { pageOf: () => '/korean/' }, {}], ['미리 그리기', {}, { doc: { prerendering: true } }], ['synk.im 밖', {}, { href: 'http://localhost:5441/' }], ['자산의 세기 판정이 던짐', { counting: () => { throw new Error('x'); } }, {}]]) {
    assert.equal(await tryMongleAction('mongle_day1_complete', deps(over, extra).opts), 'skip', why);
  }
  assert.equal(await tryMongleAction('mongle_other', deps().opts), 'skip');
  assert.equal(await tryMongleAction('mongle_day1_complete', offline.opts), 'retry');
  assert.equal(await tryMongleAction('mongle_day1_complete', cut.opts), 'retry');
});

test('앱은 하루를 닫는 자리에서 처음인지 가려 부르고, 첫 화면만 표준 태그로 방문을 센다', () => {
  const week = read('experiences/mongle-app/week.mjs');
  assert.match(week, /const first = !C\.isDone\(state, day\); state = C\.finish\(state, day, now\(\)\); save\(\); sendFirstDayOne\(day, first, \{ store: storage \}\);/);
  // 쪽을 열 때 끊긴 채 마쳐 못 보낸 것을 한 번 더 보낸다
  assert.match(week.slice(week.indexOf('async function boot()')), /sendLater\(\{ store: storage \}\);/);
  // 첫 화면은 표준 태그 하나로 방문 셈 자산을 부른다. 행동을 보낼 때 부르는 주소와 같아 자산은 한 번만 선다
  const home = read('experiences/mongle-app/index.html');
  assert.equal(home.split(`<script type="module" src="${VISIT_ASSET}"></script>`).length, 2);
  assert.equal(home.match(/visit-count\.js/g).length, 1);
  assert.doesNotMatch(home, /synk-visit-scope/);
  // 옛 판과 옮김 쪽은 세지 않는다
  for (const page of ['old.html', 'week.html']) {
    const html = read(`experiences/mongle-app/${page}`);
    assert.match(html, /<meta name="synk-visit-scope" content="excluded">/, page);
    assert.doesNotMatch(html, /visit-count\.js/, page);
  }
  // 개발 서버는 같은 자리에 아무것도 세지 않는 대역을 낸다(걷기 시험에 없는 파일 요청이 생기지 않는다)
  assert.match(read('experiences/mongle-app/server.mjs'), /if \(name === '\/assets\/v10\/visit-count\.js'\) \{ res\.writeHead\(200/);
});

test('공개 관문은 미리 서울 첫 화면을 측정 목록에 올려야 통과시키고, 옛 판과 옮김 쪽은 제외 표시로 넘긴다', () => {
  const { checkCandidate } = createRequire(import.meta.url)('../tools/lib/사이트방문범위.js');
  const scope = (measured, excluded = []) => JSON.stringify({ version: 1, measured, excluded, retiredMeasured: [] });
  const base = {
    'site-visit-scope.json': scope(['/']),
    'sitemap.xml': '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>https://synk.im/</loc></url></urlset>',
    'assets/v10/visit-count.js': 'module source',
    'index.html': '<script type="module" src="/assets/v10/visit-count.js"></script>',
  };
  const app = Object.fromEntries(['index.html', 'old.html', 'week.html'].map((f) => [`korean/mongle/${f}`, read(`experiences/mongle-app/${f}`)]));
  const check = (changes) => {
    const now = { ...base, ...changes };
    return checkCandidate({
      changed: new Map(Object.entries(changes).map(([file, value]) => [file, { 전: base[file] ?? null, 후: value }])),
      read: (file) => now[file] ?? null,
      previous: (file) => base[file] ?? null,
    }).map((e) => e.이유);
  };
  // 측정 목록에 올리지 않고 실으면 첫 화면만 막힌다
  const missing = check(app);
  assert.equal(missing.length, 1, missing.join('\n'));
  assert.match(missing[0], /^korean\/mongle\/index\.html — 방문 태그를 쓰는 공개 주소에 측정 또는 제외를 정해 주세요/);
  // 측정 목록에 올리면 통과하고, 제외로 올리면 태그와 분류가 달라 막힌다
  assert.deepEqual(check({ ...app, 'site-visit-scope.json': scope(['/', MONGLE_PAGE]) }), []);
  assert.match(check({ ...app, 'site-visit-scope.json': scope(['/'], [MONGLE_PAGE]) }).join('\n'), /\/korean\/mongle\/의 방문 측정 태그와 measured\/excluded 분류가 다릅니다/);
});
