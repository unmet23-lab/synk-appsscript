// 7일 AI 숙제 익명 핵심 행동: 측정 목록과 송신 꼴이 같은지, 브라우저당 한 번(썼는지와 구간은 묶음마다 처음 하나)만 나가는지,
// synk.im 밖이나 허락하지 않은 브라우저에서는 보내지 않는지 본다(장 261214-ACADEMY-seven-day-ai-homework 「세는 길」).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { HOMEWORK_ACTIONS, HOMEWORK_PAGE, LATER_KEY, SENT_KEY, VISIT_ASSET, makeOnce, tryHomeworkAction } from '../experiences/synk-home-v2/public/shift/ai-homework/core-action.mjs';
import 행동목록 from '../tools/사이트방문/핵심행동목록.json' with { type: 'json' };

const read = (rel) => fs.readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');
const FORM = { action: 'https://forms.example/f', record: 'entry.1' };
const deps = (over = {}, extra = {}) => {
  const seen = { sent: [], loads: 0 };
  return {
    seen,
    opts: {
      load: async () => { seen.loads += 1; return { FORM, counting: () => true, pageOf: () => HOMEWORK_PAGE, ...over }; },
      fetch: async (url, o) => { seen.sent.push({ url, o }); },
      win: {}, doc: {}, href: 'https://synk.im/shift/ai-homework/?s=2026-12-17', ...extra,
    },
  };
};
const tick = () => new Promise((r) => { setTimeout(r, 0); });
const memory = () => { const m = new Map(); return { m, getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };

test('쪽, 행동 이름 일곱, 방문 자산이 사이트 측정 도구와 화면 태그와 같다', () => {
  assert.deepEqual(행동목록[HOMEWORK_PAGE], [...HOMEWORK_ACTIONS]);
  assert.equal(HOMEWORK_ACTIONS.length, 7);
  assert.ok(read('tools/사이트방문/행동송신.mjs').includes(`import("${VISIT_ASSET}")`));
  assert.ok(read('experiences/synk-home-v2/public/shift/ai-homework/index.html').includes(`<script type="module" src="${VISIT_ASSET}"></script>`));
});

test('행동 하나는 판, 쪽, 행동 세 칸만 담아 보내고, 세지 않는 자리에서는 보내지 않는다', async () => {
  const d = deps();
  assert.equal(await tryHomeworkAction('ai_homework_calendar', d.opts), 'sent');
  const { url, o } = d.seen.sent[0];
  assert.equal(url, FORM.action);
  assert.equal(o.method, 'POST'); assert.equal(o.credentials, 'omit'); assert.equal(o.referrerPolicy, 'no-referrer'); assert.equal(o.mode, 'no-cors'); assert.equal(o.keepalive, true);
  assert.deepEqual([...o.body.keys()], [FORM.record]);
  assert.deepEqual(JSON.parse(o.body.get(FORM.record)), { 판: 'action-v1', 쪽: '/shift/ai-homework/', 행동: 'ai_homework_calendar' });
  for (const [why, name, over, extra, want] of [
    ['모르는 행동', 'ai_homework_other', {}, {}, 'skip'],
    ['방문 집계를 허락하지 않음', 'ai_homework_day7', { counting: () => false }, {}, 'skip'],
    ['다른 쪽', 'ai_homework_day7', { pageOf: () => '/shift/' }, {}, 'skip'],
    ['미리 그리기', 'ai_homework_day7', {}, { doc: { prerendering: true } }, 'prerender'],
    ['자산을 못 부름', 'ai_homework_day7', {}, { load: async () => { throw new Error('offline'); } }, 'retry'],
    ['보내기 실패', 'ai_homework_day7', {}, { fetch: async () => { throw new Error('offline'); } }, 'retry'],
  ]) {
    const x = deps(over, extra);
    assert.equal(await tryHomeworkAction(name, x.opts), want, why);
    assert.equal(x.seen.sent.length, 0, why);
  }
});

test('synk.im 밖에서는 방문 셈 자산을 부르지도 보내지도 않는다', async () => {
  for (const href of ['http://127.0.0.1:5379/shift/ai-homework/', 'http://localhost/shift/ai-homework/', 'https://synk.im.example.com/shift/ai-homework/', 'https://notsynk.im/shift/ai-homework/', 'not a url', undefined]) {
    const x = deps({}, { href });
    assert.equal(await tryHomeworkAction('ai_homework_day7', x.opts), 'skip', String(href));
    assert.equal(x.seen.loads, 0, String(href));
  }
});

test('브라우저당 한 번: 같은 이름은 다시 나가지 않고, 썼는지와 구간은 묶음마다 처음 고른 하나만', async () => {
  const sent = [];
  const store = memory();
  const send = async (a) => { sent.push(a); return 'sent'; };
  let once = makeOnce({ send, store });
  assert.equal(once('ai_homework_calendar'), true);
  assert.equal(once('ai_homework_calendar'), false);
  assert.equal(once('ai_homework_day7'), true);
  assert.equal(once('ai_homework_applied'), true);
  assert.equal(once('ai_homework_not_yet'), false, '같은 묶음');
  assert.equal(once('ai_homework_saved_under30'), true);
  assert.equal(once('ai_homework_saved_30plus'), false, '같은 묶음');
  assert.equal(once('ai_homework_nope'), false);
  await tick();
  assert.deepEqual(sent, ['ai_homework_calendar', 'ai_homework_day7', 'ai_homework_applied', 'ai_homework_saved_under30']);
  // 다시 열어도(새 손잡이) 적어 둔 이름은 보내지 않는다
  once = makeOnce({ send, store });
  assert.equal(once('ai_homework_day7'), false);
  assert.equal(once('ai_homework_not_yet'), false);
  assert.deepEqual(JSON.parse(store.getItem(SENT_KEY)).sort(), ['ai_homework_applied', 'ai_homework_calendar', 'ai_homework_day7', 'ai_homework_saved_under30']);
});

test('알림 탭 둘이 한꺼번에 열려도 한 번만 보낸다', async () => {
  // 한 탭이 표시를 적는 바로 그때 다른 탭이 끼어든다. 탭 사이 잠금은 한 번에 하나씩 들인다
  let line = Promise.resolve();
  const locks = { request: (name, fn) => (line = line.then(fn)) };
  const store = memory();
  const sent = [];
  const send = async (a) => { sent.push(a); return 'sent'; };
  const [a, b] = [makeOnce({ send, store, locks }), makeOnce({ send, store, locks })];
  const write = store.setItem;
  store.setItem = (k, v) => { store.setItem = write; b('ai_homework_day7'); write.call(store, k, v); };
  a('ai_homework_day7');
  await tick(); await tick();
  assert.deepEqual(sent, ['ai_homework_day7']);
  // 잠금이 없는 브라우저에서도 보낸다
  makeOnce({ send, store: memory(), locks: null })('ai_homework_day7');
  assert.equal(sent.length, 2);
});

test('저장이 막혔거나 보내다 던져도 화면 쪽으로 던지지 않는다', async () => {
  const shut = { getItem() { throw new Error('x'); }, setItem() { throw new Error('x'); }, removeItem() { throw new Error('x'); } };
  const sent = [];
  const once = makeOnce({ send: async (a) => { sent.push(a); return 'sent'; }, store: shut });
  assert.equal(once('ai_homework_day7'), true);
  assert.equal(once('ai_homework_day7'), false, '쪽을 연 동안은 한 번');
  assert.equal(makeOnce({ send: () => { throw new Error('x'); }, store: memory() })('ai_homework_day7'), true);
  assert.equal(makeOnce({ send: async () => { throw new Error('x'); }, store: null })('ai_homework_day7'), true);
  assert.equal(makeOnce({ store: shut }).later(), false);
  await tick();
  assert.deepEqual(sent, ['ai_homework_day7']);
});

test('브라우저가 미리 그렸다 버린 쪽은 세지 않고, 손님이 정말 열었을 때 한 번 보낸다', async () => {
  const store = memory();
  const { opts, seen } = deps();
  const open = async (prerendering) => {
    const doc = { prerendering };
    const once = makeOnce({ send: (a) => tryHomeworkAction(a, { ...opts, doc }), store });
    once('ai_homework_day7');
    await tick(); await tick();
    return { doc, once };
  };
  const page = await open(true);
  assert.equal(seen.sent.length, 0);
  assert.equal(store.getItem(SENT_KEY), null);
  // 미리 그려 둔 그 쪽을 그대로 연다
  page.doc.prerendering = false;
  assert.equal(page.once('ai_homework_day7'), true);
  await tick(); await tick();
  await open(false);
  assert.equal(seen.sent.length, 1);
});

test('끊겨서 못 보낸 행동은 적어 두었다가 다음에 열 때 한 번 더 보낸다', async () => {
  const store = memory();
  const offline = deps({}, { load: async () => { throw new TypeError('Failed to fetch'); } });
  makeOnce({ send: (a) => tryHomeworkAction(a, offline.opts), store })('ai_homework_day7');
  await tick(); await tick();
  assert.deepEqual(JSON.parse(store.getItem(LATER_KEY)), ['ai_homework_day7']);
  const online = deps();
  const once = makeOnce({ send: (a) => tryHomeworkAction(a, online.opts), store });
  assert.equal(once('ai_homework_day7'), false, '이미 보낸 것으로 적혀 있다');
  assert.equal(once.later(), true);
  await tick(); await tick();
  assert.equal(online.seen.sent.length, 1);
  assert.equal(store.getItem(LATER_KEY), null);
  assert.equal(once.later(), false);
});
