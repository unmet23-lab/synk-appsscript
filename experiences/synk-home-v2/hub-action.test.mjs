// node --test experiences/synk-home-v2/hub-action.test.mjs
// Artist, Contents 허브 네 쪽의 핵심 행동 송신(public/assets/v13/hub-action.js) 시험.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';

const HERE = import.meta.dirname;
const PUBLIC = path.join(HERE, 'public');
const FILE = path.join(PUBLIC, 'assets/v13/hub-action.js');
// 저장소 기본 모듈 형식과 상관없이 브라우저처럼 ES 모듈로 읽는다
const load = (tag = '') => import(`data:text/javascript;charset=utf-8,${encodeURIComponent(fs.readFileSync(FILE, 'utf8') + tag)}`);
const H = await load();
const PAGES = ['/entertainment/artist/', '/en/entertainment/artist/', '/entertainment/contents/', '/en/entertainment/contents/'];
const htmlOf = (page) => fs.readFileSync(path.join(PUBLIC, page, 'index.html'), 'utf8');

/** 방문 측정 모듈 흉내와 보낸 요청 기록 */
function kit(page, { counted = true, prerendering = false, search = '' } = {}) {
  const sent = [];
  const win = { location: new URL(`https://synk.im${page}${search}`) };
  return {
    sent,
    deps: {
      win, doc: { prerendering },
      load: async () => ({ FORM: { action: 'https://example.invalid/form', record: 'entry.test' }, counting: () => counted, pageOf: (href) => new URL(href).pathname }),
      send: async (url, init) => { sent.push({ url, init }); },
    },
  };
}

test('쪽과 행동 네 쌍이 핵심행동목록.json과 같고, 다른 쪽은 null이다', () => {
  const list = createRequire(import.meta.url)('../../tools/사이트방문/핵심행동목록.json');
  assert.deepEqual(Object.keys(H.HUB_ACTIONS), PAGES);
  for (const p of PAGES) {
    assert.deepEqual(list[p], [H.actionForPage(p)]);
    assert.deepEqual(H.buildHubActionPayload(p), { 판: 'action-v1', 쪽: p, 행동: H.HUB_ACTIONS[p] });
  }
  for (const p of ['/', '/entertainment/', '__proto__', 'constructor', null, undefined, '/entertainment/artist/?x=1']) {
    assert.equal(H.actionForPage(p), null, String(p));
    assert.equal(H.buildHubActionPayload(p), null, String(p));
  }
});

test('네 쪽 모두 모듈을 한 번 싣고 .hub-links 링크가 있으며, 다른 쪽은 싣지 않는다', () => {
  for (const p of PAGES) {
    const html = htmlOf(p);
    const head = html.slice(0, html.indexOf('</head>'));
    assert.equal(head.split('<script type="module" src="/assets/v13/hub-action.js"></script>').length, 2, p);
    assert.equal(html.split('hub-action.js').length, 2, p);
    assert.match(html, /class="hub-links"><a href="/, p);
  }
  assert.ok(!htmlOf('/en/entertainment/marketing/').includes('hub-action.js'));
});

test('송신: 세 칸만 익명 설정으로 보내고, 세지 않는 조건이면 보내지 않으며, 실패해도 조용하다', async () => {
  for (const p of PAGES) {
    const { sent, deps } = kit(p, { search: '?utm_source=ig&email=a@b.co' });
    assert.equal(await H.sendHubAction(deps), true);
    assert.equal(sent.length, 1);
    const { url, init } = sent[0];
    assert.equal(url, 'https://example.invalid/form');
    assert.deepEqual([init.method, init.mode, init.keepalive, init.credentials, init.referrerPolicy], ['POST', 'no-cors', true, 'omit', 'no-referrer']);
    assert.deepEqual([...init.body.keys()], ['entry.test']);
    assert.deepEqual(JSON.parse(init.body.get('entry.test')), { 판: 'action-v1', 쪽: p, 행동: H.HUB_ACTIONS[p] });
  }
  for (const [page, opt] of [[PAGES[0], { counted: false }], [PAGES[0], { prerendering: true }], ['/en/', {}]]) {
    const { sent, deps } = kit(page, opt);
    assert.equal(await H.sendHubAction(deps), false);
    assert.equal(sent.length, 0);
  }
  const { deps } = kit(PAGES[0]);
  assert.equal(await H.sendHubAction({ ...deps, load: async () => { throw new Error('offline'); } }), false);
  assert.equal(await H.sendHubAction({ ...deps, send: async () => { throw new Error('offline'); } }), false);
});

test('누름: .hub-links 안의 링크(안쪽 그림 글자 포함)만 세고 이동을 막지 않는다', async (t) => {
  const { JSDOM } = await import('jsdom').catch(() => ({}));
  const link = (inHub) => ({ closest: (s) => (s === 'a[href]' ? { closest: (c) => (c === '.hub-links' && inHub ? {} : null) } : null) });
  assert.equal(H.isHubLink(link(true)), true);
  assert.equal(H.isHubLink(link(false)), false);
  assert.equal(H.isHubLink({ closest: () => null }), false);
  assert.equal(H.isHubLink(null), false);
  if (JSDOM) {
    const doc = new JSDOM(htmlOf(PAGES[1])).window.document;
    assert.equal(H.isHubLink(doc.querySelector('.hub-links a i') || doc.querySelector('.hub-links a')), true);
    assert.equal(H.isHubLink(doc.querySelector('a.next b')), false);
  }
  // 브라우저에서는 문서에 누름(click)과 가운데 버튼(auxclick) 듣기만 건다
  const old = Object.getOwnPropertyDescriptor(globalThis, 'document');
  const heard = [];
  Object.defineProperty(globalThis, 'document', { configurable: true, value: { prerendering: true, addEventListener: (type, fn) => heard.push([type, fn]) } });
  t.after(() => { if (old) Object.defineProperty(globalThis, 'document', old); else delete globalThis.document; });
  await load('\n// browser');
  assert.deepEqual(heard.map(([type]) => type), ['click', 'auxclick']);
  let prevented = false;
  heard[0][1]({ target: link(true), preventDefault: () => { prevented = true; } });
  assert.equal(prevented, false);
});

test('가운데 버튼 새 탭 열기(auxclick 1)는 한 번 보내고, 오른쪽 버튼(2)과 허브 밖 링크는 보내지 않는다', async (t) => {
  const { sent, deps } = kit(PAGES[1]);
  const heard = {};
  const fakes = {
    document: { prerendering: false, addEventListener: (type, fn) => { heard[type] = fn; } },
    window: deps.win, fetch: deps.send, __visitCount: await deps.load(),
  };
  const old = Object.keys(fakes).map((k) => [k, Object.getOwnPropertyDescriptor(globalThis, k)]);
  for (const [k, value] of Object.entries(fakes)) Object.defineProperty(globalThis, k, { configurable: true, writable: true, value });
  t.after(() => old.forEach(([k, d]) => { if (d) Object.defineProperty(globalThis, k, d); else delete globalThis[k]; }));
  // 방문 측정 모듈 자리만 흉내로 바꿔 듣기부터 송신까지 그대로 돌린다
  const src = fs.readFileSync(FILE, 'utf8').replace("import('/assets/v10/visit-count.js?v=37cff7e301e4')", 'Promise.resolve(globalThis.__visitCount)');
  await import(`data:text/javascript;charset=utf-8,${encodeURIComponent(src)}`);
  const link = (inHub) => ({ closest: (s) => (s === 'a[href]' ? { closest: () => (inHub ? {} : null) } : null) });
  const settle = () => new Promise((done) => { setTimeout(done, 5); });
  heard.auxclick({ button: 2, target: link(true) });
  heard.auxclick({ button: 1, target: link(false) });
  await settle();
  assert.equal(sent.length, 0);
  heard.auxclick({ button: 1, target: link(true) });
  await settle();
  assert.equal(sent.length, 1);
  assert.deepEqual(JSON.parse(sent[0].init.body.get('entry.test')), { 판: 'action-v1', 쪽: PAGES[1], 행동: H.HUB_ACTIONS[PAGES[1]] });
});

test('파일 위생: 가운뎃점, 줄표, AI 도구 이름, HTML 삽입이 없고 방문 측정 모듈의 공개 판을 그대로 쓴다', () => {
  const src = fs.readFileSync(FILE, 'utf8');
  assert.ok(!/[·—–]/.test(src));
  assert.ok(!/claude|gpt|gemini|seedance|suno|elevenlabs|openai|anthropic|midjourney|happywan/i.test(src));
  assert.ok(!/innerHTML|insertAdjacentHTML|outerHTML|document\.write|preventDefault/.test(src));
  assert.equal(src.split("import('/assets/v10/visit-count.js?v=37cff7e301e4')").length, 2);
  assert.ok(fs.readFileSync(path.join(HERE, '../../tools/사이트방문/행동송신.mjs'), 'utf8').includes('/assets/v10/visit-count.js?v=37cff7e301e4'));
  assert.ok(pathToFileURL(FILE).href.endsWith('/assets/v13/hub-action.js'));
});
