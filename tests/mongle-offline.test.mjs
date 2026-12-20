// 미리 서울: 연결이 끊겨도 다시 열기(sw.js, lib/offline.mjs, week-days.mjs assetsOf)
// 장 261207-ACADEMY-mongle-first-three-weeks 완료 조건 1 「연결을 끊은 채 브라우저를 완전히 닫았다 다시 열어도 엔진이 서고,
// 아침 길에 돌아온 지난 Day의 문항이 자료와 소리를 갖춰 나온다」. 실제 브라우저 확인은 끊고 다시 열기 걷기가 맡고, 여기서는 규칙을 고정한다
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { BUILT, PICS, assetsOf, assetsUpTo, moreOf, recallWords, scenesOf, smallPicsOf, stepsOf } from '../experiences/mongle-app/week-days.mjs';
import { fileOf } from '../experiences/mongle-app/sound.mjs';
import { keepLoadLog, loadedUrls, offlineOn, readyOffline, startOffline, warmUrls } from '../experiences/mongle-app/lib/offline.mjs';

const APP = new URL('../experiences/mongle-app/', import.meta.url);
const SW = fs.readFileSync(new URL('sw.js', APP), 'utf8');
// CI의 얕은 체크아웃은 그림과 소리를 내려받지 않는다. 파일을 열지 않고 저장소의 목록(아직 올리지 않은 새 파일까지)으로 있는지만 본다
const listed = (() => {
  const dir = fileURLToPath(APP);
  const r = spawnSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', '--', 'assets'], { cwd: dir, encoding: 'utf8' });
  if (r.status === 0 && r.stdout.trim()) return new Set(r.stdout.trim().split('\n').map((x) => x.trim()));
  const out = new Set(), walk = (rel) => { for (const e of fs.readdirSync(path.join(dir, rel), { withFileTypes: true })) { const p = `${rel}/${e.name}`; if (e.isDirectory()) walk(p); else out.add(p); } };
  walk('assets');
  return out;
})();

test('날마다 미리 넣어 둘 소리와 그림은 모두 실제 파일이고, 날이 갈수록 쌓이기만 한다', () => {
  for (const lang of ['mn', 'en']) {
    let before = new Set();
    for (let day = 1; day <= BUILT; day += 1) {
      const own = assetsOf(day, lang), upTo = assetsUpTo(day, lang);
      assert.ok(own.length > 0, `${lang} Day ${day}`);
      for (const u of own) assert.match(u, /^assets\/(voice|img)\/[^?#]+\.(mp3|wav|webp)$/, u);
      for (const u of before) assert.ok(upTo.includes(u), `${lang} Day ${day}가 앞 Day의 ${u}를 뺐다`);
      before = new Set(upTo);
    }
    for (const u of assetsUpTo(BUILT, lang)) assert.ok(listed.has(u), `${lang} ${u}`);
    assert.deepEqual(assetsUpTo(BUILT + 5, lang), assetsUpTo(BUILT, lang));
    assert.deepEqual(assetsUpTo(0, lang), []);
  }
  // Day 2 아침 길이 다시 꺼내는 장면 그림과 거리 날의 대사 소리가 든다
  assert.ok(assetsOf(2, 'mn').some((u) => u.startsWith('assets/img/')));
  assert.ok(assetsOf(9, 'en').some((u) => u.startsWith('assets/voice/s/')));
});

test('하루를 시작할 때 부르는 사진에는 자료에 이름이 없는 장면과 대화 중간에 바뀌는 장면까지 든다', () => {
  for (let day = 1; day <= BUILT; day += 1) for (const step of [...stepsOf(day, 'mn'), ...moreOf(day)]) {
    const [kind, d] = step, names = scenesOf(step), own = new Set(assetsOf(day, 'mn'));
    if (d?.pic) assert.ok(names.includes(d.pic), `Day ${day} ${kind}`);
    for (const [k, name] of [['chat', 'chat'], ['night', 'windows'], ['ending', 'board'], ['called', 'phone'], ['street', 'street']]) if (kind === k && !d?.pic) assert.ok(names.includes(name), `Day ${day} ${kind}의 ${name}`);
    for (const t of d?.turns ?? []) for (const name of [t.pic, t.open]) if (name) assert.ok(names.includes(name), `Day ${day} 바뀌는 장면 ${name}`);
    for (const x of names) assert.ok(own.has(`assets/img/${PICS[x].src}.webp`), `Day ${day} ${kind} 사진 ${x}`);
  }
  assert.ok(scenesOf(stepsOf(22, 'mn').find(([, d]) => d.turns?.some((t) => t.pic))).includes('counter22b'));
  const small = smallPicsOf(22, 'mn');
  for (const f of ['ob-cupnoodle', 'ob-umbrella', 'f-bito', 'ob-mghop']) assert.ok(small.includes(`assets/img/${f}.webp`), f);
  assert.ok(small.every((u) => /\/(ob|f)-/.test(u)));
});

test('아직 걷지 않은 Day를 끊긴 채 걸어도 소리와 그림이 갖춰지게, 걸음의 코드가 부르는 것까지 미리 받는다', () => {
  const voice = (key) => `assets/voice/${fileOf(key)}`, pic = (src) => `assets/img/${src}.webp`;
  // Day 2의 간판 「서울」: 새 낱자의 소리, 붙여 읽는 글자, 자판으로 치는 동안 서는 글자. 사다리에서 다른 글쇠로 지은 글자와 돌려 보기의 장면
  const two = assetsUpTo(2, 'mn');
  for (const key of ['스', '어', '서', '우', '알', '울', '서울', '뭄']) assert.ok(two.includes(voice(key)), `Day 2 소리 ${key}`);
  // 친구의 말은 낱말마다 읽고, 이름과 얼굴도 나온다
  for (const key of ['한글', '알아요', '유주']) assert.ok(assetsUpTo(7, 'en').includes(voice(key)), `Day 7 소리 ${key}`);
  assert.ok(assetsUpTo(7, 'en').includes(pic('f-yuzu')));
  for (const src of ['tissue', 'w-puff']) assert.ok(assetsUpTo(5, 'mn').includes(pic(src)), `Day 5 그림 ${src}`);
  // 거리 날의 아침 길은 어제까지의 말과 첫 주 낱말 전부에서 고르고, 나의 말로 들려준다
  for (const lang of ['mn', 'en']) for (const day of [8, 9, 15, 21, 22, 28, 30, 35, 38, 42]) {
    const have = new Set(assetsUpTo(day, lang)), { met, known } = recallWords(day, lang);
    assert.ok(known.length > 80 && (day === 8) === !met.length, `${lang} Day ${day} 아침 길 후보 ${met.length} ${known.length}`);
    for (const w of [...met, ...known]) assert.ok(have.has(voice(`hana:${w}`)), `${lang} Day ${day} 아침 길 ${w}`);
    for (const src of ['c-windows', 'ob-mgside', 'ob-mghop', 'ob-mgtilt', 'ob-mgsleep']) assert.ok(have.has(pic(src)), `${lang} Day ${day} 그림 ${src}`);
  }
  // 걸음 밖의 화면: 튜터 얼굴, 하루 끝의 내일 간판, 골목 읽기의 간판, 집의 거리 사진
  for (const src of ['f-yuzu', 'f-noya', 'w-street', 'w-sign1', 'w-sign2']) assert.ok(assetsUpTo(1, 'mn').includes(pic(src)), `Day 1 그림 ${src}`);
  for (const src of ['w-sign3', 'w-sign6', 'w-sign7']) assert.ok(assetsUpTo(2, 'mn').includes(pic(src)), `Day 2 그림 ${src}`);
  for (const [day, src] of [[8, 'c-street2'], [15, 'c-street3'], [22, 'c-street4']]) assert.ok(assetsUpTo(day, 'en').includes(pic(src)), `Day ${day} 그림 ${src}`);
  for (const src of ['c-street6', 'c-window36a', 'c-window36b']) assert.ok(assetsUpTo(36, 'en').includes(pic(src)), `Day 36 그림 ${src}`);
  // 문 두드리는 소리는 두드리는 날에만, 문을 여는 친구의 얼굴과 함께
  assert.ok(!assetsUpTo(39, 'mn').includes('assets/voice/knock.wav')); assert.ok(assetsOf(40, 'mn').includes('assets/voice/knock.wav') && assetsOf(42, 'mn').includes('assets/voice/knock.wav'));
  for (const src of ['f-solio', 'f-yuzu', 'f-bito', 'f-noya']) assert.ok(assetsOf(40, 'mn').includes(pic(src)), `Day 40 그림 ${src}`);
  // 조각으로 지어 시켜야 보이는 물건(빵 두 잔, 케이크 두 잔)
  for (const [day, src] of [[10, 'ob-breadcup'], [13, 'ob-cakecup']]) assert.ok(assetsUpTo(day, 'en').includes(pic(src)), `Day ${day} 그림 ${src}`);
  // 걸음의 코드가 이름을 박아 부르는 장면과 그림
  const all = new Set(assetsUpTo(BUILT, 'mn'));
  for (const f of ['week.mjs', 'week-steps.mjs', 'street-steps.mjs']) {
    const code = fs.readFileSync(new URL(f, APP), 'utf8');
    for (const [, name] of code.matchAll(/scene\('([a-zA-Z0-9]+)'/g)) assert.ok(all.has(pic(PICS[name].src)), `${f}의 장면 ${name}`);
    for (const [, src] of code.matchAll(/'assets\/img\/([a-z0-9-]+)\.webp'/g)) assert.ok(all.has(pic(src)), `${f}의 그림 ${src}`);
  }
  // 밤 정리와 하루 끝의 짧은 말
  for (const [day, w] of [[15, '반가워요'], [18, '취미'], [19, '스물']]) assert.ok(assetsUpTo(day, 'mn').includes(voice(`hana:${w}`)), `Day ${day} ${w}`);
  // 아침 길 걸음도 같은 목록에서 고른다
  assert.match(fs.readFileSync(new URL('street-steps.mjs', APP), 'utf8'), /const \{ met, known \} = recallWords\(ctx\.day, lang\(\)\);/);
});

test('처음 연 날 받은 주소는 이 쪽과 엔진 것만 고르고, 워커 파일과 다른 출처는 뺀다', () => {
  const scope = 'https://synk.im/korean/mongle/';
  const got = loadedUrls([
    { name: 'https://synk.im/korean/mongle/week.mjs' }, { name: 'https://synk.im/korean/mongle/week.mjs' },
    { name: 'https://synk.im/korean/mongle/assets/img/w-board.webp#x' }, { name: 'https://synk.im/atlas/loader.js' },
    { name: 'https://synk.im/korean/mongle/sw.js' }, { name: 'https://synk.im/assets/v10/visit-count.js?v=1' },
    { name: 'https://synk.im/korean/' }, { name: 'https://fonts.example/x.woff2' }, { name: 'not a url' }, {},
  ], scope);
  assert.deepEqual(got, ['https://synk.im/korean/mongle/week.mjs', 'https://synk.im/korean/mongle/assets/img/w-board.webp', 'https://synk.im/atlas/loader.js']);
  assert.deepEqual(loadedUrls(undefined, scope), []);
  assert.deepEqual(loadedUrls([{ name: 'https://synk.im/a' }], 'bad scope'), []);
});

test('워커는 synk.im(https)에서만 부르고, 개발 서버와 검수 서버는 ?sw를 붙였을 때만 부른다', () => {
  assert.equal(offlineOn({ protocol: 'https:', hostname: 'synk.im', search: '' }), true);
  assert.equal(offlineOn({ protocol: 'https:', hostname: 'www.synk.im', search: '' }), true);
  for (const hostname of ['localhost', '127.0.0.1', 'review.example.com', 'synk.im.example.com', 'notsynk.im', undefined]) {
    assert.equal(offlineOn({ protocol: 'https:', hostname, search: '' }), false, String(hostname));
  }
  assert.equal(offlineOn({ protocol: 'https:', hostname: 'localhost', search: '?sw' }), true);
  assert.equal(offlineOn({ protocol: 'http:', hostname: 'synk.im', search: '' }), false);
  assert.equal(offlineOn({ protocol: 'http:', hostname: 'localhost', search: '?day=2&sw' }), true);
  assert.equal(offlineOn(undefined), false);
  let size = 0;
  keepLoadLog({ setResourceTimingBufferSize: (n) => { size = n; } });
  assert.ok(size >= 1000);
  keepLoadLog({ setResourceTimingBufferSize: () => { throw new Error('x'); } });
  keepLoadLog(undefined);
});

// 워커를 흉내 내는 navigator
const navOf = ({ controlled = true, saveData = false, fail = false } = {}) => {
  const posted = [], regs = [], listeners = {};
  const sw = {
    controller: controlled ? { postMessage: (m) => posted.push(m) } : null,
    register: async (file, opts) => { regs.push([file, opts]); if (fail) throw new Error('no'); return { scope: 'https://synk.im/korean/mongle/' }; },
    addEventListener: (name, fn) => { listeners[name] = fn; },
  };
  return { nav: { serviceWorker: sw, connection: { saveData } }, posted, regs, listeners, sw };
};
const perf = { getEntriesByType: () => [{ name: 'https://synk.im/korean/mongle/week.mjs' }, { name: 'https://synk.im/atlas/loader.js' }] };
const loc = { protocol: 'https:', hostname: 'synk.im', search: '' };

test('워커를 부르면 그동안 받은 주소와 다음 Day까지의 주소를 넣어 두라고 알리고, 데이터 절약 중이면 받은 것만 알린다', async () => {
  const a = navOf();
  assert.ok(await startOffline({ nav: a.nav, perf, loc, more: () => ['assets/voice/a.mp3'] }));
  assert.deepEqual(a.regs, [['sw.js', { scope: './', updateViaCache: 'none' }]]);
  assert.deepEqual(a.posted, [{ type: 'warm', urls: ['https://synk.im/korean/mongle/week.mjs', 'https://synk.im/atlas/loader.js', 'assets/voice/a.mp3'] }]);

  const b = navOf({ saveData: true });
  await startOffline({ nav: b.nav, perf, loc, more: () => ['assets/voice/a.mp3'] });
  assert.deepEqual(b.posted[0].urls, ['https://synk.im/korean/mongle/week.mjs', 'https://synk.im/atlas/loader.js']);

  // 처음 연 날: 워커가 쪽을 맡는 순간에 알린다
  const c = navOf({ controlled: false });
  await startOffline({ nav: c.nav, perf, loc, more: () => { throw new Error('x'); }, Observer: null });
  assert.equal(c.posted.length, 0);
  c.sw.controller = { postMessage: (m) => c.posted.push(m) };
  c.listeners.controllerchange();
  assert.equal(c.posted.length, 1);

  assert.equal(await startOffline({ nav: navOf({ fail: true }).nav, perf, loc }), null);
  const d = navOf();
  assert.equal(await startOffline({ nav: d.nav, perf, loc: { protocol: 'http:', hostname: 'localhost', search: '' } }), null);
  assert.equal(d.regs.length, 0, '개발 서버에서는 부르지 않는다');
  assert.equal(await startOffline({ nav: {}, perf, loc }), null);

  const e = navOf(), f = navOf({ saveData: true });
  warmUrls(['assets/img/x.webp'], e.nav); warmUrls(['assets/img/x.webp'], f.nav); warmUrls(['x'], {});
  assert.deepEqual(e.posted, [{ type: 'warm', urls: ['assets/img/x.webp'] }]);
  assert.equal(f.posted.length, 0);
});

test('처음 연 날: 워커가 맡은 뒤에야 끝난 요청도 끝나는 대로 모아 알리고, 맡은 뒤에 출발한 요청은 알리지 않는다', async () => {
  let watch = null, observed = null;
  class Seen { constructor(fn) { watch = fn; } observe(o) { observed = o; } }
  const waits = [], list = (entries) => ({ getEntries: () => entries });
  const c = navOf({ controlled: false });
  const clock = { now: () => 500, getEntriesByType: () => [{ name: 'https://synk.im/korean/mongle/week.mjs', startTime: 10 }] };
  await startOffline({ nav: c.nav, perf: clock, loc, Observer: Seen, wait: (f) => { waits.push(f); return 1; } });
  assert.deepEqual(observed, { type: 'resource' });
  // 맡기 전에 끝난 것은 맡는 순간의 기록과 함께 한 번에 알린다
  watch(list([{ name: 'https://synk.im/korean/mongle/week.mjs', startTime: 10 }]));
  assert.equal(c.posted.length, 0);
  assert.equal(waits.length, 0);
  c.sw.controller = { postMessage: (m) => c.posted.push(m) };
  c.listeners.controllerchange();
  assert.deepEqual(c.posted, [{ type: 'warm', urls: ['https://synk.im/korean/mongle/week.mjs'] }]);
  // 맡은 뒤(500)에 끝났어도 맡기 전에 출발한 엔진 파일, 대사 목록, 효과음은 모아서 한 번 알린다. 맡은 뒤 출발한 것과 다른 출처는 뺀다
  watch(list([{ name: 'https://synk.im/atlas/engine.wasm', startTime: 120 }, { name: 'https://synk.im/korean/mongle/tutor/lines.json', startTime: 300 }, { name: 'https://synk.im/korean/mongle/assets/voice/x.mp3', startTime: 800 }, { name: 'https://fonts.example/a.woff2', startTime: 50 }]));
  watch(list([{ name: 'https://synk.im/korean/mongle/assets/voice/mii.mp3', startTime: 200 }]));
  assert.equal(waits.length, 1, '모아서 한 번만 기다린다');
  waits[0]();
  assert.deepEqual(c.posted[1], { type: 'warm', urls: ['https://synk.im/atlas/engine.wasm', 'https://synk.im/korean/mongle/tutor/lines.json', 'https://synk.im/korean/mongle/assets/voice/mii.mp3'] });
  assert.equal(c.posted.length, 2);
  // 이미 맡은 쪽(다시 연 날)은 늦게 끝난 요청을 보지 않는다. 보는 기능이 거절해도 워커는 선다
  let made = 0;
  class Count { constructor() { made += 1; } observe() {} }
  await startOffline({ nav: navOf().nav, perf, loc, Observer: Count });
  assert.equal(made, 0);
  class Broken { observe() { throw new Error('no'); } }
  assert.ok(await startOffline({ nav: navOf({ controlled: false }).nav, perf, loc, Observer: Broken }));
  // 엔진까지 열리면 옮기라고 알린다. 워커가 없으면 조용히 넘어간다
  const r = navOf();
  readyOffline(r.nav); readyOffline({}); readyOffline(undefined);
  assert.deepEqual(r.posted, [{ type: 'ready' }]);
});

/* ── sw.js를 흉내 낸 워커 자리에서 돌린다 ── */
function cacheStore({ broken = null } = {}) {
  const all = new Map();
  const keyOf = (r) => (typeof r === 'string' ? r : r.url);
  const open = (name) => {
    if (broken === 'open') throw new Error('칸을 못 연다');
    if (!all.has(name)) all.set(name, new Map());
    const m = all.get(name);
    return {
      match: async (r, o = {}) => {
        const k = keyOf(r);
        if (m.has(k)) return m.get(k).clone();
        if (o.ignoreSearch) { const bare = k.split('?')[0]; for (const [kk, v] of m) if (kk.split('?')[0] === bare) return v.clone(); }
        return undefined;
      },
      put: async (r, res) => { if (broken === 'put') throw new Error('QuotaExceededError'); m.set(keyOf(r), new Response(await res.arrayBuffer(), { status: res.status, headers: res.headers })); },
      add: async (r) => { const res = await globalThis.__swFetch(r); m.set(keyOf(r), res); },
      keys: async () => [...m.keys()],
      delete: async (r) => m.delete(keyOf(r)),
    };
  };
  return { all, api: { open: async (n) => open(n), keys: async () => [...all.keys()], delete: async (n) => all.delete(n), match: async () => undefined } };
}
function loadWorker({ online = true, broken = null } = {}) {
  const handlers = {}, store = cacheStore({ broken }), hits = [];
  const net = { online, tag: 'body' };
  const fetchFn = async (r) => {
    const url = typeof r === 'string' ? r : r.url;
    hits.push(url);
    if (!net.online) throw new TypeError('offline');
    if (url.endsWith('/missing.mp3')) return new Response('no', { status: 404 });
    return new Response(`${net.tag}:${url}`, { status: 200 });
  };
  globalThis.__swFetch = fetchFn;
  const self = {
    location: new URL('https://synk.im/korean/mongle/sw.js'),
    registration: { scope: 'https://synk.im/korean/mongle/' },
    addEventListener: (name, fn) => { handlers[name] = fn; },
    skipWaiting: async () => {}, clients: { claim: async () => {} },
  };
  vm.runInNewContext(SW, { self, caches: store.api, fetch: fetchFn, URL, Request, Response, Promise, setTimeout, Array, Set, Object, String });
  // Response 몸이 Node의 것이 되도록 같은 자리의 Request를 쓴다
  // 쪽을 여는 요청은 새로 열릴 쪽의 이름(resultingClientId)을, 그 밖의 요청은 부른 쪽의 이름(clientId)을 단다
  const fire = async (url, { method = 'GET', mode = 'cors', headers = {}, clientId = '' } = {}) => {
    const request = new Request(url, { method, headers });
    Object.defineProperty(request, 'mode', { value: mode });
    let answer = null; const waits = [];
    const nav = mode === 'navigate';
    handlers.fetch({ request, clientId: nav ? '' : clientId, resultingClientId: nav ? clientId : '', respondWith: (p) => { answer = p; }, waitUntil: (p) => waits.push(p) });
    const res = answer ? await answer : null;
    await Promise.all(waits);
    return res;
  };
  // 쪽이 엔진까지 다 열었다고 알린다. 옮긴 수, 옮기지 않았으면 null
  const ready = async (id) => {
    const replies = [], waits = [];
    handlers.message({ data: { type: 'ready' }, source: { id, postMessage: (m) => replies.push(m) }, waitUntil: (p) => waits.push(p) });
    await Promise.all(waits);
    return replies.length ? replies[0].moved : null;
  };
  return { handlers, store, hits, net, fire, ready };
}
const text = async (res) => (res ? res.text() : null);
const keysOf = async (w, name) => (await (await w.store.api.open(name)).keys());

test('워커: 쪽 코드와 엔진은 연결되면 새로 받아 다음 판에 모으고 끊기면 넣어 둔 것을 내며, 맡지 않을 요청은 건드리지 않는다', async () => {
  const w = loadWorker();
  assert.equal(await text(await w.fire('https://synk.im/korean/mongle/week.mjs')), 'body:https://synk.im/korean/mongle/week.mjs');
  assert.equal(await text(await w.fire('https://synk.im/atlas/0.1/atlas.mjs')), 'body:https://synk.im/atlas/0.1/atlas.mjs');
  assert.equal(await text(await w.fire('https://synk.im/korean/mongle/?day=2', { mode: 'navigate' })), 'body:https://synk.im/korean/mongle/?day=2');
  // 유입 표시가 붙은 주소마다 첫 화면이 따로 쌓이지 않는다(물음 부분을 뗀 열쇠 하나)
  assert.equal(await text(await w.fire('https://synk.im/korean/mongle/?from=ig&fbclid=1', { mode: 'navigate' })), 'body:https://synk.im/korean/mongle/?from=ig&fbclid=1');
  assert.deepEqual(await keysOf(w, 'miri-next-1'), ['https://synk.im/korean/mongle/week.mjs', 'https://synk.im/atlas/0.1/atlas.mjs', 'https://synk.im/korean/mongle/']);
  w.net.online = false;
  assert.equal(await text(await w.fire('https://synk.im/korean/mongle/week.mjs')), 'body:https://synk.im/korean/mongle/week.mjs');
  assert.equal(await text(await w.fire('https://synk.im/atlas/0.1/atlas.mjs')), 'body:https://synk.im/atlas/0.1/atlas.mjs');
  // 주소의 물음 부분이 달라도 마지막으로 받은 첫 화면을 낸다
  assert.equal(await text(await w.fire('https://synk.im/korean/mongle/?sw', { mode: 'navigate' })), 'body:https://synk.im/korean/mongle/?from=ig&fbclid=1');
  await assert.rejects(w.fire('https://synk.im/korean/mongle/never.mjs'));
  // 맡지 않는 요청: 서버로 보내는 것, 다른 출처, 범위 밖의 방문 셈 자산, 워커 파일, 일부 받기
  for (const [url, o] of [['https://synk.im/korean/mongle/x', { method: 'POST' }], ['https://docs.google.com/forms/x', {}], ['https://synk.im/assets/v10/visit-count.js?v=1', {}], ['https://synk.im/korean/mongle/sw.js', {}], ['https://synk.im/korean/mongle/assets/voice/a.mp3', { headers: { range: 'bytes=0-' } }]]) {
    assert.equal(await w.fire(url, o), null, url);
  }
  assert.deepEqual((await w.store.api.keys()).sort(), ['miri-engine-1', 'miri-next-1', 'miri-shell-1']);
});

test('워커: 엔진까지 다 열린 쪽만 이번에 받은 것을 지금 판으로 옮기고, 받다가 끊긴 판은 옮기지 않아 두 판이 섞이지 않는다', async () => {
  const w = loadWorker();
  const A = 'https://synk.im/korean/mongle/week.mjs', B = 'https://synk.im/korean/mongle/week-days.mjs', E = 'https://synk.im/atlas/0.1/atlas.mjs', HOME = 'https://synk.im/korean/mongle/';
  // 첫 판을 연결된 채 다 열었다
  w.net.tag = 'v1';
  for (const u of [A, B, E]) await w.fire(u, { clientId: 'p1' });
  await w.fire(`${HOME}?from=ig`, { mode: 'navigate', clientId: 'p1' });
  assert.equal(await w.ready('p1'), 4);
  assert.deepEqual(await keysOf(w, 'miri-next-1'), []);
  assert.deepEqual(await keysOf(w, 'miri-shell-1'), [A, B, HOME]);
  assert.deepEqual(await keysOf(w, 'miri-engine-1'), [E]);
  // 새 판이 올라간 날: week.mjs만 새로 받고 끊겨 week-days.mjs는 앞 판을 냈다. 이 쪽은 다 열렸다고 알려도 옮기지 않는다
  w.net.tag = 'v2';
  assert.equal(await text(await w.fire(A, { clientId: 'p2' })), `v2:${A}`);
  w.net.online = false;
  assert.equal(await text(await w.fire(B, { clientId: 'p2' })), `v1:${B}`);
  assert.equal(await w.ready('p2'), null, '받다가 끊긴 쪽');
  // 다음에 끊긴 채 열면 마지막으로 다 열린 판(v1)이 통째로 나온다. 넣어 둔 것만 쓴 쪽도 옮기지 않는다
  for (const u of [A, B, E]) assert.equal(await text(await w.fire(u, { clientId: 'p3' })), `v1:${u}`);
  assert.equal(await text(await w.fire(HOME, { mode: 'navigate', clientId: 'p3' })), `v1:${HOME}?from=ig`);
  assert.equal(await w.ready('p3'), null);
  // 워커가 그사이 다시 서서 이번에 새로 받았는지 모르는 쪽도 옮기지 않는다
  assert.equal(await w.ready('p-unknown'), null);
  // 다시 연결되어 새 판을 다 열면 그때 새 판이 지금 판이 된다
  w.net.online = true;
  for (const u of [A, B, E]) await w.fire(u, { clientId: 'p4' });
  assert.equal(await w.ready('p4'), 3);
  w.net.online = false;
  for (const u of [A, B, E]) assert.equal(await text(await w.fire(u, { clientId: 'p5' })), `v2:${u}`);
  // 처음 연 날 워커가 서기 전에 받은 것을 미리 받기로 넣을 때도, 이미 다음 판에 있는 것은 다시 받지 않는다
  w.net.online = true;
  await w.fire('https://synk.im/korean/mongle/ink.mjs', { clientId: 'p6' });
  w.hits.length = 0;
  const waits = [];
  w.handlers.message({ data: { type: 'warm', urls: ['ink.mjs', 'glyphs.mjs'] }, source: {}, waitUntil: (p) => waits.push(p) });
  await Promise.all(waits);
  assert.deepEqual(w.hits, ['https://synk.im/korean/mongle/glyphs.mjs']);
});

test('워커: 칸에 넣지 못해도(저장 공간 부족) 받은 응답은 그대로 내고, 칸을 못 열어도 연결로 받는다', async () => {
  for (const broken of ['put', 'open']) {
    const w = loadWorker({ broken });
    const img = 'https://synk.im/korean/mongle/assets/img/art-dog.webp';
    assert.equal(await text(await w.fire(img)), `body:${img}`, broken);
    assert.equal(await text(await w.fire('https://synk.im/korean/mongle/week.mjs', { clientId: 'p' })), 'body:https://synk.im/korean/mongle/week.mjs', broken);
    assert.equal(await text(await w.fire('https://synk.im/korean/mongle/?x', { mode: 'navigate', clientId: 'p' })), 'body:https://synk.im/korean/mongle/?x', broken);
    assert.equal(await w.ready('p'), 0, broken);
    w.net.online = false;
    await assert.rejects(w.fire(img), broken);
  }
});

test('워커: 그림과 소리는 넣어 둔 것을 바로 내고 뒤에서 바꿔 두며, 미리 받기는 아직 없는 것만 받는다', async () => {
  const w = loadWorker();
  const img = 'https://synk.im/korean/mongle/assets/img/art-dog.webp';
  assert.equal(await text(await w.fire(img)), `body:${img}`);
  w.net.online = false;
  assert.equal(await text(await w.fire(img)), `body:${img}`, '끊겨도 넣어 둔 그림');
  w.net.online = true;
  const replies = [], waits = [];
  const warm = (urls) => w.handlers.message({ data: { type: 'warm', urls }, source: { postMessage: (m) => replies.push(m) }, waitUntil: (p) => waits.push(p) });
  w.hits.length = 0;
  warm(['assets/img/art-dog.webp', 'assets/voice/a.mp3', 'assets/voice/a.mp3#x', '../other/x.js', 'https://elsewhere.example/a.mp3', 'assets/voice/missing.mp3', 'https://synk.im/atlas/loader.js', 'sw.js', 'http://[bad']);
  await Promise.all(waits);
  // 워커 자리(다른 실행 영역)에서 만든 값이라 모양만 견준다
  assert.deepEqual(JSON.parse(JSON.stringify(replies)), [{ type: 'warmed', asked: 4, kept: 2 }]);
  assert.ok(!w.hits.includes(img), '이미 있는 그림은 다시 받지 않는다');
  assert.ok(w.hits.includes('https://synk.im/korean/mongle/assets/voice/missing.mp3'));
  const kept = await (await w.store.api.open('miri-assets-1')).keys();
  assert.ok(kept.includes('https://synk.im/korean/mongle/assets/voice/a.mp3') && !kept.some((k) => k.endsWith('missing.mp3')));
  w.handlers.message({ data: { type: 'other' }, waitUntil: () => assert.fail('모르는 말에는 답하지 않는다') });
});

test('워커: 처음 설 때 첫 화면을 다음 판 칸에 넣어 두고, 끊기면 그것을 낸다', async () => {
  const w = loadWorker();
  const waits = [];
  w.handlers.install({ waitUntil: (p) => waits.push(p) });
  await Promise.all(waits);
  assert.deepEqual(await keysOf(w, 'miri-next-1'), ['https://synk.im/korean/mongle/']);
  assert.deepEqual(await keysOf(w, 'miri-shell-1'), []);
  w.net.online = false;
  assert.equal(await text(await w.fire('https://synk.im/korean/mongle/?from=ig', { mode: 'navigate', clientId: 'p' })), 'body:https://synk.im/korean/mongle/');
});

test('워커: 새 판이 서면 옛 판의 미리 서울 칸만 지운다', async () => {
  const w = loadWorker();
  for (const n of ['miri-shell-0', 'miri-assets-0', 'miri-next-0', 'miri-shell-1', 'miri-next-1', 'other-app']) await w.store.api.open(n);
  const waits = [];
  w.handlers.activate({ waitUntil: (p) => waits.push(p) });
  await Promise.all(waits);
  assert.deepEqual((await w.store.api.keys()).sort(), ['miri-next-1', 'miri-shell-1', 'other-app']);
});

test('워커: 글자 모양 표는 코드와 짝이라 화면 코드와 같은 길로 받고, 그림은 넣어 둔 것을 먼저 낸다', async () => {
  const w = loadWorker();
  const G = 'https://synk.im/korean/mongle/assets/glyph/paths.json', P = 'https://synk.im/korean/mongle/assets/img/w-sign1.webp';
  w.net.tag = 'v1';
  await w.fire(G, { clientId: 'p1' });
  await w.fire(P, { clientId: 'p1' });
  assert.deepEqual(await keysOf(w, 'miri-next-1'), [G]);
  assert.deepEqual(await keysOf(w, 'miri-assets-1'), [P]);
  assert.equal(await w.ready('p1'), 1);
  assert.deepEqual(await keysOf(w, 'miri-shell-1'), [G]);
  // 새 판이 올라간 날: 연결되어 있으면 표는 새것을 바로 내 새 코드와 옛 표가 섞이지 않고, 그림은 넣어 둔 것을 먼저 낸다
  w.net.tag = 'v2';
  assert.equal(await text(await w.fire(G, { clientId: 'p2' })), `v2:${G}`);
  assert.equal(await text(await w.fire(P, { clientId: 'p2' })), `v1:${P}`);
  // 끊긴 채 열면 마지막으로 다 열린 판의 표가 나온다
  w.net.online = false;
  assert.equal(await text(await w.fire(G, { clientId: 'p3' })), `v1:${G}`);
});

test('워커: 새 엔진 판을 지금 판으로 옮기면 옛 판의 엔진 파일을 지우고, 판이 없는 loader.js는 남긴다', async () => {
  const w = loadWorker();
  const L = 'https://synk.im/atlas/loader.js', E1 = 'https://synk.im/atlas/0.1/atlas.mjs', E1b = 'https://synk.im/atlas/0.1/units.json';
  const E2 = 'https://synk.im/atlas/0.2/atlas.mjs', A = 'https://synk.im/korean/mongle/week.mjs';
  for (const u of [L, E1, E1b, A]) await w.fire(u, { clientId: 'p1' });
  assert.equal(await w.ready('p1'), 4);
  assert.deepEqual((await keysOf(w, 'miri-engine-1')).sort(), [E1, E1b, L].sort());
  // 엔진 판이 바뀐 날: loader.js와 새 판을 받아 다 열었다
  for (const u of [L, E2, A]) await w.fire(u, { clientId: 'p2' });
  assert.equal(await w.ready('p2'), 3);
  assert.deepEqual((await keysOf(w, 'miri-engine-1')).sort(), [E2, L].sort());
  // 화면 코드만 새로 받아 옮긴 날은 엔진 칸을 건드리지 않는다
  await w.fire(A, { clientId: 'p3' });
  assert.equal(await w.ready('p3'), 1);
  assert.deepEqual((await keysOf(w, 'miri-engine-1')).sort(), [E2, L].sort());
});
test('워커: 다 열었다고 알려 옮긴 쪽이 그 뒤에 받은 화면 코드와 표는 바로 지금 판에 넣어, 끊긴 채 열어도 옛 표와 섞이지 않는다', async () => {
  const w = loadWorker();
  const A = 'https://synk.im/korean/mongle/week.mjs', P = 'https://synk.im/korean/mongle/assets/glyph/paths-all.json', L = 'https://synk.im/korean/mongle/tutor/lines.json';
  // 첫 판: 코드를 받아 다 열었다고 알린 뒤에 글자 모양 표 전체를 받았다
  w.net.tag = 'v1';
  await w.fire(A, { clientId: 'p1' });
  assert.equal(await w.ready('p1'), 1);
  await w.fire(P, { clientId: 'p1' });
  assert.deepEqual(await keysOf(w, 'miri-next-1'), [], '옮긴 쪽이 받은 것은 다음 판 칸에 남지 않는다');
  // 새 판이 올라간 날: 코드를 받아 옮긴 뒤에 받은 새 표가 지금 판의 옛 표를 바꾼다
  w.net.tag = 'v2';
  await w.fire(A, { clientId: 'p2' });
  assert.equal(await w.ready('p2'), 1);
  await w.fire(P, { clientId: 'p2' });
  await w.fire(L, { clientId: 'p2' });
  w.net.online = false;
  for (const u of [A, P, L]) assert.equal(await text(await w.fire(u, { clientId: 'p3' })), `v2:${u}`);
  // 옮기지 않은 쪽(다 열기 전이거나 워커가 그사이 다시 서서 모르는 쪽)이 받은 것은 여전히 다음 판 칸에 모인다
  w.net.online = true; w.net.tag = 'v3';
  await w.fire(P, { clientId: 'p4' });
  assert.deepEqual(await keysOf(w, 'miri-next-1'), [P]);
  w.net.online = false;
  assert.equal(await text(await w.fire(P, { clientId: 'p5' })), `v2:${P}`);
  // 쪽은 엔진과, 첫 화면 뒤에 받는 튜터 줄과 글자 모양 표 전체까지 받은 뒤에 다 열었다고 알린다
  const week = fs.readFileSync(new URL('week.mjs', APP), 'utf8');
  assert.match(week, /const opened = coaching;/);
  assert.match(week, /const lines = fetch\('tutor\/lines\.json'\)/);
  assert.match(week, /const later = new Promise[^\n]*return loadAllPaths\(\); \}\);/);
  assert.match(week, /Promise\.all\(\[opened, lines, later\]\)\.then\(\(\) => \{ if \(coach\) readyOffline\(\); \}\);/);
  assert.doesNotMatch(week, /coaching\.then\(\(\) => \{ if \(coach\) readyOffline\(\); \}\);/);
});
