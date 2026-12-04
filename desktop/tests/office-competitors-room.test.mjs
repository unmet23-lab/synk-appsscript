// 마케팅부 「경쟁사 조사관」 작업 화면의 줄 자료와 방(office-competitors-model.mjs · office-competitors-room.mjs). DOM 없이 본다.
// 렌더러 모델의 위쪽 절반은 본체 문구(desktop/src/office-competitors-model.mjs)를 옮긴 것이라 두 판이 같은 글을 내는지도 본다.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as R from '../renderer/office-competitors-model.mjs';
import * as M from '../src/office-competitors-model.mjs';
import { createCompetitorsRoom } from '../renderer/office-competitors-room.mjs';
import { officeRoom } from '../renderer/office-room.mjs';

const REF = '20261203T010000Z-7c1d2e3f-4a5b-4c6d-8e9f-0a1b2c3d0001';
const LIST = { v: 1, weekly: { on: true, day: 1, hour: 9, since: 0 }, own: { name: '우리 가게', pages: [{ id: 'op1', url: 'https://our.example/item', kind: 'product', label: '상품' }] },
  rivals: [{ id: 'r1', name: '꽃집A', pages: [{ id: 'p1', url: 'https://a.example/item', kind: 'product', label: '장미 한 다발' }] },
    { id: 'r2', name: '꽃집B', pages: [{ id: 'p2', url: 'https://b.example/notice', kind: 'posts', label: '공지' }] }] };
const READ = { readAt: '2026-12-03T01:00:00.000Z', counted: true,
  changes: [{ owner: 'r1', page: 'p1', field: 'price', was: 32000, now: 28000, quote: '장미 한 다발 28,000원', baseline: 'x' },
    { owner: 'r2', page: 'p2', field: 'posts', count: 2, items: [{ title: '연말 할인' }, { title: '배송 안내' }] }],
  pages: [{ owner: 'r1', page: 'p1', status: 'ok', baseline: true, fields: { price: { value: 28000 } }, finalUrl: 'https://a.example/item' },
    { owner: 'r2', page: 'p2', status: 'blocked' }, { owner: 'own', page: 'op1', status: 'ok', baseline: true, fields: { price: { value: 30000 } } }] };
const SNAP = (patch = {}) => ({ ok: true, feature: 'competitors', departmentId: 'dmkt', progress: null, list: LIST, state: { v: 1, unseen: ['x'], pages: {} }, read: READ, reads: [REF],
  pausedManual: null, weeklyRemaining: 50, provider: 'claude', departmentName: '마케팅부', task: null, ...patch });

function harness(answers = {}) {
  const calls = [];
  let snap = SNAP();
  const api = {
    featureSnapshot: (f, d) => { calls.push(['snap', f, d]); return Promise.resolve(snap); },
    featureAction: (f, d, action, args) => { calls.push([action, args]); const a = answers[action]; return Promise.resolve(typeof a === 'function' ? a(args) : a ?? { ok: true }); },
  };
  let n = 0;
  const room = createCompetitorsRoom({ api, changed: () => { n += 1; }, makeId: () => '11111111-2222-4333-8444-555555555555', setTimer: () => 0, clearTimer: () => {} });
  return { room, calls, set: s => { snap = s; }, redraws: () => n };
}
const flush = () => new Promise(r => setTimeout(r, 0));

test('렌더러 모델은 본체 문구와 같은 글을 낸다', () => {
  for (const c of READ.changes) {
    assert.equal(R.changeSentence(c, LIST, true), M.changeSentence(c, LIST, true));
    assert.equal(R.changeSentence(c, LIST, false), M.changeSentence(c, LIST, false));
  }
  for (const s of ['blocked', 'login', 'robots', 'timeout', 'no_answer']) assert.equal(R.statusText(s), M.statusText(s));
  assert.deepEqual(R.headline(SNAP()), M.headline(SNAP()));
  assert.deepEqual(R.line(SNAP()), M.line(SNAP()));
  const src = fs.readFileSync(new URL('../src/office-competitors-model.mjs', import.meta.url), 'utf8').split('\n').slice(1).join('\n');
  assert.ok(fs.readFileSync(new URL('../renderer/office-competitors-model.mjs', import.meta.url), 'utf8').includes(src), '렌더러 판은 본체 문구를 그대로 품는다');
});

test('바뀐 것 목록: 지난 값 · 지금 값 · 우리 가게 기준 · 근거 문구 · 원문 주소', () => {
  const items = R.cmpChangeItems(SNAP());
  assert.equal(items.length, 2);
  assert.deepEqual({ shop: items[0].shop, was: items[0].was, now: items[0].now, down: items[0].down, own: items[0].own, quote: items[0].quote, url: items[0].url, kind: items[0].kind },
    { shop: '꽃집A', was: '32,000원', now: '28,000원', down: true, own: '3만 원', quote: '장미 한 다발 28,000원', url: 'https://a.example/item', kind: '값' });
  assert.deepEqual(items[1].posts, ['연말 할인', '배송 안내']);
  assert.equal(items[1].was, '');
  const shops = R.cmpShopItems(SNAP());
  assert.deepEqual(shops.map(s => s.name), ['우리 가게', '꽃집A', '꽃집B']);
  assert.equal(shops[2].pages[0].status, '이 사이트가 자동 읽기를 막았습니다');
  assert.equal(shops[1].pages[0].status, '지금 28,000원');
});

test('첫 화면 할 일: 보지 않은 바뀜이 있을 때만, 깨졌을 때는 목록 확인', () => {
  const [card] = R.competitorsTodoItems(SNAP(), Date.parse('2026-12-03T02:00:00Z'));
  assert.equal(card.key, 'competitors:dmkt:read:' + REF);
  assert.equal(card.src, 'competitors');
  assert.equal(card.say, '경쟁 가게에서 바뀐 것이 둘 있습니다.');
  assert.deepEqual(card.acts[0].run, { prog: 'office', office: { act: 'feature-open', key: 'd:dmkt', arg: 'competitors' } });
  assert.deepEqual(R.competitorsTodoItems(SNAP({ state: { unseen: [] } })), []);
  assert.equal(R.competitorsTodoItems({ ok: true, departmentId: 'dmkt', broken: true })[0].key, 'competitors:dmkt:broken');
  assert.deepEqual(R.competitorsTodoItems({ ok: false }), []);
});

test('부서 줄: 마케팅부와 한 번 쓴 부서에 「경쟁사」 기능 줄이 선다', () => {
  const snap = used => ({ ok: true, available: true, state: { sessions: [] }, assignments: {}, settings: {}, roots: {}, pc: null,
    departments: [{ id: 'dmkt', name: '마케팅부', folder: 'C:\\m' }, { id: 'dsal', name: '영업부', folder: 'C:\\s' }], tasking: { tasks: [], ...(used ? { used } : {}) } });
  const names = (v, id) => v.rows.find(r => r.key === 'd:' + id).more.filter(m => m[6] === 'feature').map(m => [m[1], m[4]]);
  assert.deepEqual(names(officeRoom(snap(null), {}, Date.now()), 'dmkt'), [['경쟁사', 'competitors'], ['브랜딩', 'branding'], ['홈페이지 제작', 'homepage'], ['자동 답장', 'autoreply']]);
  assert.deepEqual(names(officeRoom(snap(null), {}, Date.now()), 'dsal'), [['자동 답장', 'autoreply']]);
  assert.deepEqual(names(officeRoom(snap(['competitors/dsal']), {}, Date.now()), 'dsal'), [['경쟁사', 'competitors'], ['자동 답장', 'autoreply']]);
});

test('방: 열면 판을 읽고, 바뀐 것 화면은 숫자 비교 상세와 봤음 한 번을 보낸다. J K로 옮긴다', async () => {
  const h = harness();
  h.room.open('dmkt');
  await flush();
  const sc = h.room.scene(null, { deptName: '마케팅부' });
  assert.equal(sc.stage, 'changed');
  assert.equal(sc.tab, 'changed');
  assert.deepEqual(sc.counts, { changed: 2, all: 3 });
  assert.equal(sc.detail.change.now, '28,000원');
  assert.equal(sc.items[0].current, true);
  assert.equal(h.calls.filter(c => c[0] === 'seen').length, 1);
  h.room.scene(null, { deptName: '마케팅부' });
  assert.equal(h.calls.filter(c => c[0] === 'seen').length, 1, '같은 결과는 한 번만');
  await h.room.handle({ act: 'cmp-next' });
  assert.equal(h.room.scene(null, {}).detail.change.shop, '꽃집B');
  await h.room.handle({ act: 'cmp-prev' });
  assert.equal(h.room.scene(null, {}).detail.change.shop, '꽃집A');
  await h.room.handle({ act: 'cmp-tab', arg: 'all' });
  assert.equal(h.room.scene(null, {}).detail.shop.name, '우리 가게');
});

test('방: 지금 읽기는 업무 번호를 붙여 read를, 설정은 주소 넣기 · 빼기 · 주기를 preload 꼴 그대로 보낸다', async () => {
  const h = harness();
  h.room.open('dmkt'); await flush();
  await h.room.handle({ act: 'cmp-read' });
  assert.deepEqual(h.calls.find(c => c[0] === 'read'), ['read', { requestId: '11111111-2222-4333-8444-555555555555' }]);
  await h.room.handle({ act: 'cmp-settings' });
  const set = h.room.scene(null, {}).settings;
  assert.equal(set.cycle, 'weekly');
  assert.deepEqual(set.owners.map(o => o[1]), ['new', 'own', 'r1', 'r2']);
  await h.room.handle({ act: 'cmp-add', fields: { 'cmp-url': 'ftp://x', 'cmp-owner': 'new' } });
  assert.equal(h.calls.some(c => c[0] === 'page-add'), false, 'http(s)가 아니면 보내지 않는다');
  await h.room.handle({ act: 'cmp-add', fields: { 'cmp-url': 'https://c.example/item', 'cmp-owner': 'new', 'cmp-name': '꽃집C' } });
  assert.deepEqual(h.calls.find(c => c[0] === 'page-add'), ['page-add', { url: 'https://c.example/item', name: '꽃집C' }]);
  await h.room.handle({ act: 'cmp-add', fields: { 'cmp-url': 'https://our.example/ship', 'cmp-owner': 'own', 'cmp-name': '무시' } });
  assert.deepEqual(h.calls.filter(c => c[0] === 'page-add')[1], ['page-add', { url: 'https://our.example/ship', owner: 'own' }]);
  await h.room.handle({ act: 'cmp-page-remove', arg: 'r1|p1' });
  assert.deepEqual(h.calls.find(c => c[0] === 'page-remove'), ['page-remove', { owner: 'r1', page: 'p1' }]);
  await h.room.handle({ act: 'cmp-owner-remove', arg: 'own' });
  assert.equal(h.calls.some(c => c[0] === 'owner-remove'), false, '우리 가게는 뺄 수 없다');
  await h.room.handle({ act: 'cmp-weekly-off' });
  assert.deepEqual(h.calls.find(c => c[0] === 'weekly'), ['weekly', { on: false, day: 1, hour: 9 }]);
  await h.room.handle({ act: 'cmp-cycle', arg: 'custom' });
  await h.room.handle({ act: 'cmp-day', arg: '5' });
  await h.room.handle({ act: 'cmp-weekly-save', fields: { 'cmp-hour': '18' } });
  assert.deepEqual(h.calls.filter(c => c[0] === 'weekly')[1], ['weekly', { on: true, day: 5, hour: 18 }]);
});

test('방: 사업계획서에서 경쟁사 주소를 먼저 보고(plan-draft), 확인하면 넣는다(plan-fill)', async () => {
  const TOKEN = 'a'.repeat(64);
  const h = harness({ 'plan-draft': { ok: true, rows: [{ name: '꽃집C', url: 'https://c.example', comparison: '가격이 낮음' }], adds: [{ url: 'https://c.example', name: '꽃집C' }], draftToken: TOKEN },
    'plan-fill': { ok: true, added: 1 } });
  h.room.open('dmkt'); await flush();
  await h.room.handle({ act: 'cmp-settings' });
  await h.room.handle({ act: 'cmp-plan-draft' });
  assert.deepEqual(h.calls.find(c => c[0] === 'plan-draft'), ['plan-draft', {}]);
  assert.equal(h.room.scene(null, {}).settings.plan.rows[0].name, '꽃집C');
  await h.room.handle({ act: 'cmp-plan-fill' });
  assert.deepEqual(h.calls.find(c => c[0] === 'plan-fill'), ['plan-fill', { confirm: true, draftToken: TOKEN }], '본 초안의 지문을 함께 보낸다');
  const sc = h.room.scene(null, {});
  assert.equal(sc.settings.plan, null);
  assert.equal(sc.live, '한 곳을 목록에 넣었습니다.');
  const none = harness({ 'plan-draft': { ok: false, code: 'NO_PLAN' } });
  none.room.open('dmkt'); await flush();
  await none.room.handle({ act: 'cmp-settings' });
  await none.room.handle({ act: 'cmp-plan-draft' });
  assert.equal(none.room.scene(null, {}).live, R.CMP_CODE_SAY.NO_PLAN);
});

test('방: 「마케팅부에 대응 맡기기」는 초안을 받아 고칠 수 있게 펼치고, 최종 확인 뒤 response-submit을 보낸다', async () => {
  const h = harness({ 'response-draft': { ok: true, text: '꽃집A의 장미 값이 내렸습니다. 대응 셋을 적어 주세요.' }, 'response-submit': { ok: true, id: 't1' } });
  h.room.open('dmkt'); await flush();
  await h.room.handle({ act: 'cmp-respond', arg: R.cmpChangeItems(SNAP())[0].key });
  assert.deepEqual(h.calls.find(c => c[0] === 'response-draft'), ['response-draft', { ref: REF, index: 0 }]);
  assert.equal(h.room.scene(null, {}).detail.draft.text, '꽃집A의 장미 값이 내렸습니다. 대응 셋을 적어 주세요.');
  await h.room.handle({ act: 'cmp-respond-send', fields: { 'cmp-draft': '  고친 글  ' } });
  assert.deepEqual(h.calls.find(c => c[0] === 'response-submit'), ['response-submit', { text: '고친 글', confirm: true }]);
  assert.equal(h.room.scene(null, {}).detail.draft, null);
});

test('방: 첫 화면(주소 없음)은 설정이 열린 채이고, 깨진 목록 · 읽기 실패 화면이 선다. 닫으면 늦은 답을 버린다', async () => {
  const h = harness();
  h.set(SNAP({ list: { ...LIST, rivals: [], own: { name: '우리 가게', pages: [] } }, read: null, reads: [], state: { unseen: [] } }));
  h.room.open('dmkt'); await flush();
  const start = h.room.scene(null, {});
  assert.equal(start.stage, 'start');
  assert.equal(start.settingsOpen, true);
  assert.equal(start.canRead, false);
  h.set({ ok: true, departmentId: 'dmkt', broken: true });
  await h.room.reload();
  assert.equal(h.room.scene(null, {}).stage, 'broken');
  const bad = harness(); bad.set({ ok: false, code: 'NOT_ALLOWED' });
  bad.room.open('dmkt'); await flush();
  assert.equal(bad.room.scene(null, {}).stage, 'error');
  let release;
  const slow = createCompetitorsRoom({ api: { featureSnapshot: () => new Promise(r => { release = r; }) }, setTimer: () => 0, clearTimer: () => {} });
  slow.open('dmkt'); slow.close(); release(SNAP()); await flush();
  assert.equal(slow.departmentId, null);
});

test('P1-3: 초안이 바뀌었으면(DRAFT_STALE) 넣지 않고 새 초안을 다시 불러와 알린다', async () => {
  let n = 0;
  const h = harness({ 'plan-draft': () => ({ ok: true, rows: [{ name: '꽃집C', url: 'https://c.example' }], adds: [{ url: 'https://c.example', name: '꽃집C' }], draftToken: String(++n).repeat(64) }),
    'plan-fill': { ok: false, code: 'DRAFT_STALE' } });
  h.room.open('dmkt'); await flush();
  await h.room.handle({ act: 'cmp-settings' });
  await h.room.handle({ act: 'cmp-plan-draft' });
  await h.room.handle({ act: 'cmp-plan-fill' });
  assert.equal(h.calls.filter(c => c[0] === 'plan-draft').length, 2, '새 초안을 다시 불러온다');
  const sc = h.room.scene(null, {});
  assert.equal(sc.live, R.CMP_CODE_SAY.DRAFT_STALE);
  assert.ok(sc.settings.plan, '새 초안을 다시 보여 준다');
  await h.room.handle({ act: 'cmp-plan-fill' });
  assert.equal(h.calls.filter(c => c[0] === 'plan-fill')[1][1].draftToken, '2'.repeat(64), '새로 본 초안의 지문으로 보낸다');
});

test('B2-P1-4: 목록이 깨진 화면에서도 「가게와 주기 설정」을 누르면 설정이 열린다', async () => {
  const h = harness();
  h.set({ ok: true, departmentId: 'dmkt', broken: true });
  h.room.open('dmkt'); await flush();
  assert.equal(h.room.scene(null, {}).stage, 'broken');
  assert.equal(h.room.scene(null, {}).settingsOpen, false);
  await h.room.handle({ act: 'cmp-settings' });
  const sc = h.room.scene(null, {});
  assert.equal(sc.stage, 'broken');
  assert.equal(sc.settingsOpen, true);
  assert.ok(sc.settings && Array.isArray(sc.settings.owners), '설정 패널 자료가 선다');
});

test('B2-P1-5: 앞 방의 늦은 답이나 실패한 읽기는 새 방의 설정을 닫지 못한다', async () => {
  let release;
  const calls = [];
  const api = { featureSnapshot: () => Promise.resolve(SNAP()), featureAction: (f, d, action) => { calls.push(action); return action === 'read' ? new Promise(r => { release = r; }) : Promise.resolve({ ok: true }); } };
  const room = createCompetitorsRoom({ api, makeId: () => '11111111-2222-4333-8444-555555555555', setTimer: () => 0, clearTimer: () => {} });
  room.open('dmkt'); await flush();
  const pending = room.handle({ act: 'cmp-read' });
  room.close(); room.open('dmkt'); await flush();
  await room.handle({ act: 'cmp-settings' });
  release(null); await pending; await flush();
  assert.equal(room.scene(null, {}).settingsOpen, true, '앞 방의 빈 답이 새 방의 설정을 닫지 않는다');
  const failed = harness({ read: { ok: false, code: 'BUSY' } });
  failed.room.open('dmkt'); await flush();
  await failed.room.handle({ act: 'cmp-settings' });
  await failed.room.handle({ act: 'cmp-read' });
  assert.equal(failed.room.scene(null, {}).settingsOpen, true, '실패하면 설정을 그대로 둔다');
});

test('B2-P1-6: 바뀐 항목의 열쇠는 차례가 아니라 항목에서 나오고, 새 읽기가 오면 앞 초안을 비운다', async () => {
  const keys = R.cmpChangeItems(SNAP()).map(i => i.key);
  const swapped = R.cmpChangeItems(SNAP({ read: { ...READ, changes: [READ.changes[1], READ.changes[0]] } })).map(i => i.key);
  assert.deepEqual([...swapped].reverse(), keys, '차례가 바뀌어도 같은 항목은 같은 열쇠');
  assert.ok(keys.every(k => !/^c\d+$/.test(k)));
  const h = harness({ 'response-draft': { ok: true, text: '초안' } });
  h.room.open('dmkt'); await flush();
  await h.room.handle({ act: 'cmp-respond', arg: keys[0] });
  assert.equal(h.room.scene(null, {}).detail.draft.text, '초안');
  h.set(SNAP({ read: { ...READ, readAt: '2026-12-10T01:00:00.000Z' } }));
  await h.room.reload();
  const sc = h.room.scene(null, {});
  assert.equal(sc.detail.draft, null, '새 읽기에서는 앞 읽기의 초안을 보이지 않는다');
  assert.notEqual(sc.detail.change.key, keys[0]);
});

test('B2-P2-4: 첫 읽기 요약은 읽지 못한 가게를 따로 센다', () => {
  const first = SNAP({ read: { readAt: READ.readAt, counted: true, changes: [],
    pages: [{ owner: 'r1', page: 'p1', status: 'ok', fields: { price: { value: 1000 } } }, { owner: 'r2', page: 'p2', status: 'blocked' }] }, list: { ...LIST, own: { name: '우리 가게', pages: [] } } });
  assert.equal(R.competitorsStage(first), 'first');
  assert.equal(R.cmpHeadline(first)[0], '2곳 중 1곳의 지금 값을 적어 두었고 1곳은 확인하지 못했습니다.');
  const all = SNAP({ read: { ...first.read, pages: [first.read.pages[0], { owner: 'r2', page: 'p2', status: 'ok' }] }, list: first.list });
  assert.deepEqual(R.cmpHeadline(all), R.headline(all), '모두 읽었으면 본체 문구 그대로');
});

test('B2-P2-5: 한도로 멈춘 읽기도 모은 바뀐 것을 보이면 봤음을 보낸다', async () => {
  const h = harness();
  h.set(SNAP({ read: { ...READ, reason: 'LIMIT' } }));
  h.room.open('dmkt'); await flush();
  const sc = h.room.scene(null, {});
  assert.equal(sc.stage, 'providerStopped');
  assert.ok(sc.items.length > 0);
  assert.equal(h.calls.filter(c => c[0] === 'seen').length, 1);
});

test('화면 문구: 가운뎃점과 줄표를 쓰지 않는다', async () => {
  const h = harness();
  h.room.open('dmkt'); await flush();
  const texts = [];
  const walk = v => { if (typeof v === 'string') texts.push(v); else if (v && typeof v === 'object') Object.values(v).forEach(walk); };
  for (const tab of ['changed', 'all']) { await h.room.handle({ act: 'cmp-tab', arg: tab }); walk(h.room.scene(null, {}).say); walk(h.room.scene(null, {}).items); }
  await h.room.handle({ act: 'cmp-settings' }); walk(h.room.scene(null, {}).settings);
  assert.deepEqual(texts.filter(t => /[·—]/.test(t)), []);
  const view = fs.readFileSync(new URL('../renderer/office-competitors-view.mjs', import.meta.url), 'utf8').split('\n').filter(l => !/^\s*(\/\*|\*|\/\/)/.test(l));
  assert.deepEqual(view.filter(l => /'[^']*[·—][^']*'/.test(l)), [], '그리기의 글에도 없다');
  const css = fs.readFileSync(new URL('../renderer/office-competitors.css', import.meta.url), 'utf8');
  assert.match(css, /\.cmp \.oss-grid\{min-height:0;align-items:start/);
  assert.match(css, /\.cmp \.oss-track button\[aria-pressed="true"\]\{background:rgba\(243,241,236,\.16\)/);
});

test('R2B2-P1-3: 다른 항목으로 옮겨 그 초안을 열었으면 늦게 온 앞 항목의 초안 답이 덮거나 닫지 않는다', async () => {
  const keys = R.cmpChangeItems(SNAP()).map(i => i.key);
  const waits = [];
  const h = harness({ 'response-draft': args => new Promise(r => waits.push([args.index, r])) });
  h.room.open('dmkt'); await flush();
  const a = h.room.handle({ act: 'cmp-respond', arg: keys[0] });
  await flush();
  await h.room.handle({ act: 'cmp-pick', arg: keys[1] });
  const fieldSeq = h.room.scene(null, {}).fieldSeq;
  // A의 답이 오지만 손님은 이미 B로 옮겼다
  waits[0][1]({ ok: true, text: 'A 초안' }); await a; await flush();
  assert.equal(h.room.scene(null, {}).detail.draft, null, 'A의 초안은 B 자리에서 펼쳐지지 않는다');
  assert.equal(h.room.scene(null, {}).fieldSeq, fieldSeq, 'A의 늦은 답이 B 자리에서 적던 글을 비우지 않는다');
  await h.room.handle({ act: 'cmp-pick', arg: keys[0] });
  assert.equal(h.room.scene(null, {}).detail.draft, null, 'A로 돌아가도 버린 답이 몰래 펼쳐지지 않는다');
  await h.room.handle({ act: 'cmp-pick', arg: keys[1] });
  const b = h.room.handle({ act: 'cmp-respond', arg: keys[1] });
  await flush();
  waits[1][1]({ ok: true, text: 'B 초안' }); await b; await flush();
  let sc = h.room.scene(null, {});
  assert.deepEqual([sc.detail.change.key, sc.detail.draft?.text], [keys[1], 'B 초안']);
  // 늦게 끝난 앞 맡기기는 지금 연 초안을 닫지 않는다
  const send = h.room.handle({ act: 'cmp-respond-send', fields: { 'cmp-draft': 'B 고친 글' } });
  await send;
  sc = h.room.scene(null, {});
  assert.equal(sc.detail.draft, null, '맡긴 초안은 닫힌다');
});

test('R2B2-P1-4: 봤음은 「바뀐 것」 탭을 보고 있을 때만 보내고, 그 탭으로 옮길 때 보낸다', async () => {
  const h = harness();
  h.room.open('dmkt');
  await h.room.handle({ act: 'cmp-tab', arg: 'all' });
  await flush();
  h.room.scene(null, {});
  assert.equal(h.calls.filter(c => c[0] === 'seen').length, 0, '전체 가게 탭에 머물면 미확인으로 둔다');
  await h.room.handle({ act: 'cmp-tab', arg: 'changed' });
  h.room.scene(null, {});
  assert.equal(h.calls.filter(c => c[0] === 'seen').length, 1, '바뀐 것 탭으로 옮기면 보낸다');
});

test('R2B2-P1-5: 자동 확인이 꺼진 채로 요일과 시각을 저장하면 꺼진 채로 둔다', async () => {
  const h = harness();
  h.set(SNAP({ list: { ...LIST, weekly: { on: false, day: 1, hour: 9, since: 0 } } }));
  h.room.open('dmkt'); await flush();
  await h.room.handle({ act: 'cmp-settings' });
  await h.room.handle({ act: 'cmp-cycle', arg: 'custom' });
  await h.room.handle({ act: 'cmp-day', arg: '3' });
  await h.room.handle({ act: 'cmp-weekly-save', fields: { 'cmp-hour': '7' } });
  assert.deepEqual(h.calls.find(c => c[0] === 'weekly'), ['weekly', { on: false, day: 3, hour: 7 }]);
  assert.match(h.room.scene(null, {}).live, /자동 확인은 꺼져 있습니다/);
});

test('J와 K 안내는 왼쪽 목록 머리에 붙는다', async () => {
  const { createMiniWindow } = await import('./fixtures/mini-dom.mjs');
  const { createCompetitorsView } = await import('../renderer/office-competitors-view.mjs');
  const { document } = createMiniWindow(), host = document.createElement('div');
  document.body.append(host);
  const h = harness();
  h.room.open('dmkt'); await flush();
  const view = createCompetitorsView(host, () => {}, document);
  view.render(h.room.scene(null, { deptName: '마케팅부' }));
  const hint = host.querySelector('.oss-list .cmp-keys');
  assert.ok(hint, '목록 안 첫 줄');
  assert.equal(hint.parentNode.firstChild, hint);
  assert.equal(host.querySelector('.oss-bar .oss-hint'), null, '탭 줄 오른쪽 끝에는 두지 않는다');
});
