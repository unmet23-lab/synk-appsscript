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

test('로그인 키로 보이는 주소: 저장 거절 문구와 읽지 않은 페이지 문구', () => {
  assert.equal(R.cmpCodeSay('SECRET_DETECTED'), '비밀번호나 로그인 키로 보이는 주소나 글자가 있어 저장하지 않았습니다. 그 부분을 지운 뒤 다시 해 주세요.');
  const pages = READ.pages.map(p => p.page === 'p2' ? { owner: 'r2', page: 'p2', status: 'error', reason: 'SECRET_DETECTED' } : p);
  const shops = R.cmpShopItems(SNAP({ read: { ...READ, pages } }));
  assert.equal(shops[2].pages[0].status, '비밀번호나 로그인 키로 보이는 글자가 있어 읽지 않았습니다');
  assert.equal(shops[2].pages[0].ok, false);
  assert.equal(shops[1].pages[0].status, '지금 28,000원');
});

test('첫 화면 할 일: 보지 않은 바뀜이 있을 때만, 깨졌을 때는 목록 확인', () => {
  const [card] = R.competitorsTodoItems(SNAP(), Date.parse('2026-12-03T02:00:00Z'));
  assert.equal(card.key, 'competitors:dmkt:read:' + REF);
  assert.equal(card.src, 'competitors');
  assert.equal(card.say, '경쟁 가게에서 바뀐 것이 둘 있습니다.');
  assert.deepEqual([card.todo, card.todoLine], ['경쟁 가게에서 바뀐 것 확인하기', '지난번에 읽은 뒤로 바뀐 것이 둘 있습니다. 대응은 마케팅부에 맡길 수 있습니다.']);
  assert.deepEqual(card.acts[0].run, { prog: 'office', office: { act: 'feature-open', key: 'd:dmkt', arg: 'competitors' } });
  assert.deepEqual(R.competitorsTodoItems(SNAP({ state: { unseen: [] } })), []);
  assert.equal(R.competitorsTodoItems({ ok: true, departmentId: 'dmkt', broken: true })[0].key, 'competitors:dmkt:broken');
  assert.deepEqual(R.competitorsTodoItems({ ok: false }), []);
});

test('부서 줄: 마케팅부와 한 번 쓴 부서에 「경쟁사」 기능 줄이 선다', () => {
  const snap = used => ({ ok: true, available: true, state: { sessions: [] }, assignments: {}, settings: {}, roots: {}, pc: null,
    departments: [{ id: 'dmkt', name: '마케팅부', folder: 'C:\\m' }, { id: 'dsal', name: '영업부', folder: 'C:\\s' }], tasking: { tasks: [], ...(used ? { used } : {}) } });
  const names = (v, id) => v.rows.find(r => r.key === 'd:' + id).more.filter(m => m[6] === 'feature' && !['auto-reply', 'branding'].includes(m[4])).map(m => [m[1], m[4]]);
  assert.deepEqual(names(officeRoom(snap(null), {}, Date.now()), 'dmkt'), [['경쟁사', 'competitors']]);
  assert.deepEqual(names(officeRoom(snap(null), {}, Date.now()), 'dsal'), []);
  assert.deepEqual(names(officeRoom(snap(['competitors/dsal']), {}, Date.now()), 'dsal'), [['경쟁사', 'competitors']]);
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

/* ── 12-04 조사 깊이와 자동 확인 주기 ── */
async function cmpView(h) {
  const { createMiniWindow } = await import('./fixtures/mini-dom.mjs');
  const { createCompetitorsView } = await import('../renderer/office-competitors-view.mjs');
  const { document } = createMiniWindow(), host = document.createElement('div');
  document.body.append(host);
  const view = createCompetitorsView(host, p => h.room.handle(p), document);
  return { host, draw: () => view.render(h.room.scene(null, { deptName: '마케팅부' })) };
}
const SCHED = (schedule, patch = {}) => SNAP({ level: 2, schedule: { on: true, intervalDays: 3, hour: 9, since: 0, ...schedule }, ...patch });

test('깊이: 한 번 누르면 바로 바뀌어 보이고 level을 보낸다. 실패하면 되돌린다', async () => {
  const h = harness({ level: () => { h.set(SCHED({}, { level: 3 })); return { ok: true }; } });
  h.set(SCHED({})); h.room.open('dmkt'); await flush();
  const v = await cmpView(h); v.draw();
  assert.deepEqual([...v.host.querySelectorAll('[data-fx-act="cmp-level"]')].map(b => [b.textContent, b.getAttribute('aria-pressed')]), [['1단계 빠른 확인', 'false'], ['2단계 표준 비교', 'true'], ['3단계 심층 분석', 'false']]);
  const p = h.room.handle({ act: 'cmp-level', arg: '3' });
  assert.equal(h.room.scene(null, {}).level, 3);
  await p;
  assert.deepEqual(h.calls.find(c => c[0] === 'level'), ['level', { level: 3 }]);
  assert.match(h.room.scene(null, {}).levelDesc, /가장 깊은 모델.*AI 한도를 가장 넉넉히 씁니다\.$/);
  assert.equal(h.room.scene(null, {}).live, '3단계 심층 분석으로 바꿨습니다.');
  const bad = harness({ level: { ok: false, code: 'STORAGE' } });
  bad.set(SCHED({})); bad.room.open('dmkt'); await flush();
  await bad.room.handle({ act: 'cmp-level', arg: '1' });
  assert.equal(bad.room.scene(null, {}).level, 2);
  await bad.room.handle({ act: 'cmp-level', arg: '9' });
  assert.equal(bad.calls.filter(c => c[0] === 'level').length, 1);
});

test('깊이: 이름과 설명이 본체와 같다', async () => {
  const { createRequire } = await import('node:module');
  const { LEVELS } = createRequire(import.meta.url)('../src/office-feature-competitors.cjs');
  assert.deepEqual(R.CMP_LEVELS.map(({ level, name, description }) => ({ level, name, description })), LEVELS.map(l => ({ ...l })));
});

test('주기: 3일마다 · 매일 · 매주(요일) · 직접 입력을 schedule로 저장한다', async () => {
  const h = harness();
  h.set(SCHED({ intervalDays: 7 })); h.room.open('dmkt'); await flush();
  await h.room.handle({ act: 'cmp-settings' });
  const v = await cmpView(h); v.draw();
  assert.deepEqual([...v.host.querySelectorAll('[data-fx-act="cmp-cycle"]')].map(b => b.textContent), ['3일마다 (추천)', '매일', '매주', '직접 입력']);
  assert.equal(v.host.querySelectorAll('[data-fx-act="cmp-day"]').length, 7, '매주에서만 요일을 고른다');
  const last = () => h.calls.filter(c => c[0] === 'schedule').at(-1)?.[1];
  await h.room.handle({ act: 'cmp-cycle', arg: 'three' }); v.draw();
  assert.equal(v.host.querySelectorAll('[data-fx-act="cmp-day"]').length, 0);
  await h.room.handle({ act: 'cmp-schedule-save', fields: { 'cmp-hour': '8' } });
  assert.deepEqual(last(), { on: true, intervalDays: 3, hour: 8 });
  assert.equal(h.room.scene(null, {}).live, '3일마다 08:00에 읽습니다.');
  await h.room.handle({ act: 'cmp-cycle', arg: 'daily' });
  await h.room.handle({ act: 'cmp-schedule-save', fields: { 'cmp-hour': '0' } });
  assert.deepEqual(last(), { on: true, intervalDays: 1, hour: 0 });
  await h.room.handle({ act: 'cmp-cycle', arg: 'weekly' });
  await h.room.handle({ act: 'cmp-day', arg: '5' });
  await h.room.handle({ act: 'cmp-schedule-save', fields: { 'cmp-hour': '18' } });
  assert.deepEqual(last(), { on: true, intervalDays: 7, hour: 18, day: 5 });
  await h.room.handle({ act: 'cmp-cycle', arg: 'custom' }); v.draw();
  assert.ok(v.host.querySelector('[data-fx-f="cmp-days"]'));
  const n = h.calls.filter(c => c[0] === 'schedule').length;
  for (const bad of ['0', '31', '', '2.5']) await h.room.handle({ act: 'cmp-schedule-save', fields: { 'cmp-days': bad, 'cmp-hour': '9' } });
  assert.equal(h.calls.filter(c => c[0] === 'schedule').length, n, '1에서 30일만 보낸다');
  await h.room.handle({ act: 'cmp-schedule-save', fields: { 'cmp-days': '10', 'cmp-hour': '9' } });
  assert.deepEqual(last(), { on: true, intervalDays: 10, hour: 9 });
});

test('주기: 켜고 끄기는 간격을 지키고, 꺼진 채 저장하면 꺼진 채다', async () => {
  const h = harness();
  h.set(SCHED({ intervalDays: 10, hour: 7 })); h.room.open('dmkt'); await flush();
  await h.room.handle({ act: 'cmp-settings' });
  assert.deepEqual([h.room.scene(null, {}).settings.cycle, h.room.scene(null, {}).settings.interval], ['custom', '10']);
  await h.room.handle({ act: 'cmp-schedule-off' });
  assert.deepEqual(h.calls.find(c => c[0] === 'schedule'), ['schedule', { on: false, intervalDays: 10, hour: 7 }]);
  h.set(SCHED({ on: false })); await h.room.reload();
  await h.room.handle({ act: 'cmp-schedule-save', fields: { 'cmp-hour': '6' } });
  assert.deepEqual(h.calls.filter(c => c[0] === 'schedule').at(-1)[1], { on: false, intervalDays: 3, hour: 6 });
  assert.match(h.room.scene(null, {}).live, /자동 확인은 꺼져 있습니다/);
});

test('주기: 매주가 아니면 제목도 지금 주기로 말하고, 새 화면 글에 가운뎃점과 줄표가 없다', async () => {
  const same = { ...READ, changes: [] };
  assert.equal(R.cmpHeadline(SCHED({}, { read: same }))[1], '자동 확인은 3일마다 09:00입니다.');
  assert.equal(R.cmpHeadline(SCHED({ on: false, intervalDays: 1 }, { read: same }))[1], '자동 확인은 꺼져 있습니다.');
  assert.deepEqual(R.cmpHeadline(SCHED({ intervalDays: 7 }, { read: same })), R.headline(SCHED({}, { read: same })));
  const h = harness();
  h.set(SCHED({})); h.room.open('dmkt'); await flush();
  await h.room.handle({ act: 'cmp-settings' });
  const v = await cmpView(h);
  for (const c of ['three', 'daily', 'weekly', 'custom']) { await h.room.handle({ act: 'cmp-cycle', arg: c }); v.draw(); for (const bad of ['·', '—', '토큰', 'JSON']) assert.ok(!v.host.textContent.includes(bad), bad); }
});

/* ── REM-U1 회귀 ── */
test('REM-U1 P1-2: 적다 만 주기가 있어도 끄기는 저장해 둔 주기 그대로 바로 보낸다', async () => {
  const h = harness();
  h.set(SCHED({ intervalDays: 7, hour: 9 })); h.room.open('dmkt'); await flush();
  await h.room.handle({ act: 'cmp-settings' });
  await h.room.handle({ act: 'cmp-cycle', arg: 'custom' });
  await h.room.handle({ act: 'cmp-schedule-off', fields: { 'cmp-days': '', 'cmp-hour': '' } });
  assert.deepEqual(h.calls.filter(c => c[0] === 'schedule').map(c => c[1]), [{ on: false, intervalDays: 7, hour: 9, day: 1 }]);
  assert.equal(h.room.scene(null, {}).settings.cycle, 'custom', '고르던 값은 남는다');
  await h.room.handle({ act: 'cmp-schedule-on', fields: { 'cmp-days': '' } });
  assert.equal(h.calls.filter(c => c[0] === 'schedule').length, 1, '켤 때는 올바른 날 수가 있어야 한다');
});

test('REM-U1 P1-3: 저장 답을 기다리는 사이 새로 고른 주기, 요일, 시각은 지우지 않는다', async () => {
  let give;
  const h = harness({ schedule: () => new Promise(r => { give = r; }) });
  h.set(SCHED({ intervalDays: 7, hour: 9 })); h.room.open('dmkt'); await flush();
  await h.room.handle({ act: 'cmp-settings' });
  await h.room.handle({ act: 'cmp-cycle', arg: 'three', fields: { 'cmp-hour': '8' } });
  const p = h.room.handle({ act: 'cmp-schedule-save', fields: { 'cmp-hour': '8' } });
  await h.room.handle({ act: 'cmp-cycle', arg: 'weekly', fields: { 'cmp-hour': '20' } });
  await h.room.handle({ act: 'cmp-day', arg: '5', fields: { 'cmp-hour': '20' } });
  h.set(SCHED({ intervalDays: 3, hour: 8 }));
  give({ ok: true }); await p;
  const s = h.room.scene(null, {}).settings;
  assert.deepEqual([s.cycle, s.weekly.day, s.weekly.hour], ['weekly', 5, 20]);
  const q = h.room.handle({ act: 'cmp-schedule-save', fields: { 'cmp-hour': '20' } });
  h.set(SCHED({ intervalDays: 10, hour: 20 })); give({ ok: true }); await q;
  assert.equal(h.room.scene(null, {}).settings.cycle, 'custom', '그사이 바꾸지 않았으면 저장된 값으로 정리한다');
});

test('미학 02: 조사 깊이 설명이 「구독」 대신 AI 한도로 말한다', () => {
  assert.deepEqual(R.CMP_LEVELS.map(l => l.use), ['AI 한도를 가장 아껴 씁니다.', 'AI 한도를 균형 있게 씁니다.', 'AI 한도를 가장 넉넉히 씁니다.']);
  assert.ok(R.cmpLevels(SNAP()).every(l => !l.desc.includes('구독')));
});

/* ── REM-R2 회귀 ── */
test('REM-R2-U1 P1-1: 켜짐은 켜기만, 꺼짐은 끄기만 보내고, 이미 그 상태면 보내지 않는다', async () => {
  for (const on of [true, false]) {
    const h = harness();
    h.set(SCHED({ on })); h.room.open('dmkt'); await flush();
    await h.room.handle({ act: 'cmp-settings' });
    const v = await cmpView(h); v.draw();
    const b = [...v.host.querySelectorAll('[data-fx-act="cmp-schedule-set"]')], sent = () => h.calls.filter(c => c[0] === 'schedule').map(c => c[1].on);
    assert.deepEqual(b.map(x => [x.textContent, x.dataset.fxArg]), [['켜짐', 'on'], ['꺼짐', 'off']]);
    b[on ? 0 : 1].click(); await flush();
    assert.deepEqual(sent(), []);
    b[on ? 1 : 0].click(); await flush();
    assert.deepEqual(sent(), [!on]);
  }
});

/* ── REM-R3-UI ── */
test('REM-R3-UI P0-1: 거절은 조회 차례와 유예보다 먼저 보고 곧바로 비운다', async () => {
  for (const code of ['AUTH_CHANGED', 'NOT_ALLOWED', 'FORBIDDEN', 'SIGN_IN_REQUIRED']) {
    const h = harness(); h.room.open('dmkt'); await flush();
    h.set({ ok: false, code }); await h.room.reload();
    const sc = h.room.scene(null, {});
    assert.deepEqual([sc.stage, sc.items, sc.detail], ['error', undefined, undefined], code);
    const a = harness({ read: { ok: false, code }, 'response-draft': { ok: true, text: '대응 초안' } }); a.room.open('dmkt'); await flush();
    const key = a.room.scene(null, {}).items[0].key;
    await a.room.handle({ act: 'cmp-respond', arg: key });
    assert.equal(a.room.scene(null, {}).detail.draft.text, '대응 초안');
    await a.room.handle({ act: 'cmp-read' });
    assert.deepEqual([a.room.scene(null, {}).stage, a.room.busy()], ['error', null], code);
  }
  // 뒤에 떠난 조회가 있어도 먼저 온 거절로 비우고, 늦게 온 앞 계정의 판이 되살리지 않는다
  const gives = []; let hold = false;
  const room = createCompetitorsRoom({ api: { featureSnapshot: () => (hold ? new Promise(r => gives.push(r)) : Promise.resolve(SNAP())), featureAction: async () => ({ ok: true }) }, setTimer: () => 0, clearTimer: () => {} });
  room.open('dmkt'); await flush(); hold = true;
  const all = [room.reload(), room.reload()];
  gives[0]({ ok: false, code: 'AUTH_CHANGED' }); await flush();
  assert.equal(room.scene(null, {}).stage, 'error');
  gives[1](SNAP()); await Promise.all(all);
  assert.equal(room.scene(null, {}).stage, 'error');
});

test('REM-R3-UI P1-3: 주기를 저장한 뒤 다시 읽지 못해도 끄기가 옛 시각을 보내지 않는다', async () => {
  let snap;
  const h = harness({ schedule: () => { h.set(snap); return { ok: true }; } });
  h.set(SCHED({ hour: 9 })); h.room.open('dmkt'); await flush();
  await h.room.handle({ act: 'cmp-settings' });
  snap = { ok: false };
  await h.room.handle({ act: 'cmp-schedule-save', fields: { 'cmp-hour': '11' } });
  assert.equal(h.room.scene(null, {}).settings.weekly.hour, 11);
  await h.room.handle({ act: 'cmp-schedule-off' });
  assert.deepEqual(h.calls.filter(c => c[0] === 'schedule').map(c => [c[1].on, c[1].hour]), [[true, 11], [false, 11]]);
  assert.equal(h.room.scene(null, {}).settings.weekly.on, false);
  // 다시 읽으면 본체의 값을 따른다
  h.set(SCHED({ hour: 7 })); await h.room.reload();
  assert.deepEqual([h.room.scene(null, {}).settings.weekly.hour, h.room.scene(null, {}).settings.weekly.on], [7, true]);
});

test('REM-R3-UI P1-4: 봤음을 적지 못했으면 다음 조회에서 다시 보낸다', async () => {
  for (const bad of [{ ok: false, code: 'STORAGE' }, () => Promise.reject(new Error('x'))]) {
    let answer = bad;
    const h = harness({ seen: () => (typeof answer === 'function' ? answer() : answer) }), seen = () => h.calls.filter(c => c[0] === 'seen').length;
    h.room.open('dmkt'); await flush();
    h.room.scene(null, {}); await flush();
    assert.equal(seen(), 1);
    answer = { ok: true };
    await h.room.reload(); h.room.scene(null, {}); await flush();
    h.room.scene(null, {}); await flush();
    assert.equal(seen(), 2);
  }
  const h = harness({ seen: { ok: false, code: 'AUTH_CHANGED' } });
  h.room.open('dmkt'); await flush(); h.room.scene(null, {}); await flush();
  assert.equal(h.room.scene(null, {}).stage, 'error');
});

/* ── 12-16 원문 열기: 화면은 번호만 보내고, 본체가 등록한 가게 사이트인지 보고 기본 브라우저로 연다 ── */
test('원문 열기: 바뀐 것과 가게 페이지는 번호만 보내 본체가 연다. 앱 창이 열지 않는 바깥 링크(a)는 두지 않는다', async () => {
  const h = harness({ open: args => (args.owner === 'r2' ? { ok: false, code: 'OFF_SOURCE' } : { ok: true }) });
  h.room.open('dmkt'); await flush();
  const v = await cmpView(h); v.draw();
  assert.equal(v.host.querySelectorAll('a').length, 0, '바깥 링크가 없다');
  const first = v.host.querySelector('[data-fx-act="cmp-open"]');
  assert.ok(first, '바뀐 것 상세에 원문 열기 단추가 선다');
  await h.room.handle({ act: 'cmp-open', arg: first.getAttribute('data-fx-arg') });
  assert.deepEqual(h.calls.filter(c => c[0] === 'open'), [['open', { ref: REF, index: 0 }]], '읽기 번호와 차례만 간다');
  assert.equal(h.room.scene(null, {}).live, '원문을 브라우저에서 열었습니다.');
  await h.room.handle({ act: 'cmp-tab', arg: 'all' }); v.draw();
  assert.deepEqual([...v.host.querySelectorAll('[data-fx-act="cmp-open-page"]')].map(b => b.getAttribute('data-fx-arg')), ['own|op1'], '가게 페이지는 가게와 페이지 번호만');
  await h.room.handle({ act: 'cmp-open-page', arg: 'r2|p2' });
  assert.deepEqual(h.calls.filter(c => c[0] === 'open').at(-1), ['open', { owner: 'r2', page: 'p2' }]);
  assert.equal(h.room.scene(null, {}).live, R.cmpCodeSay('OFF_SOURCE'));
  // 꼴이 아닌 값과 없는 항목은 보내지 않는다
  await h.room.handle({ act: 'cmp-open-page', arg: '../x|p1' });
  await h.room.handle({ act: 'cmp-open', arg: 'nope' });
  assert.equal(h.calls.filter(c => c[0] === 'open').length, 2);
  for (const code of ['OFF_SOURCE', 'OPEN_FAILED']) assert.doesNotMatch(R.cmpCodeSay(code), /[·—]/);
});

test('원문 열기: 단추는 본체가 열 주소가 이름 있는 https 주소일 때만 선다. 마지막 주소가 다른 사이트면 등록한 주소를 연다', () => {
  const list = { ...LIST, rivals: [{ id: 'r1', name: '꽃집A', pages: [{ id: 'p1', url: 'http://a.example/item', kind: 'product', label: '장미' }] },
    { id: 'r2', name: '꽃집B', pages: [{ id: 'p2', url: 'https://1.2.3.4/notice', kind: 'posts', label: '공지' }] }] };
  const read = { ...READ, pages: [{ owner: 'r1', page: 'p1', status: 'ok', finalUrl: 'https://www.a.example/item' }, { owner: 'r2', page: 'p2', status: 'ok', finalUrl: 'https://1.2.3.4/notice' }] };
  assert.deepEqual(R.cmpChangeItems(SNAP({ list, read })).map(i => i.canOpen), [true, false], 'http로 넣었어도 같은 사이트의 https 마지막 주소는 연다. IP 주소는 열지 않는다');
  assert.deepEqual(R.cmpShopItems(SNAP({ list, read })).flatMap(s => s.pages.map(p => p.canOpen)), [true, false, false], 'http 페이지와 IP 주소에는 단추가 없다');
  const plain = { ...LIST, rivals: [{ id: 'r1', name: '꽃집A', pages: [{ id: 'p1', url: 'http://a.example/item', kind: 'product', label: '장미' }] }] };
  const moved = { ...READ, pages: [{ owner: 'r1', page: 'p1', status: 'ok', finalUrl: 'https://elsewhere.example/item' }] };
  assert.equal(R.cmpChangeItems(SNAP({ list: plain, read: moved }))[0].canOpen, false, '다른 사이트로 넘어간 http 페이지는 열 주소가 http라 단추가 없다');
  assert.equal(R.cmpChangeItems(SNAP({ read: moved }))[0].canOpen, true, 'https로 넣은 페이지는 넘어갔어도 등록한 주소를 연다');
  const gone = { ...LIST, rivals: [] };
  assert.ok(R.cmpChangeItems(SNAP({ list: gone })).every(i => !i.canOpen), '목록에서 뺀 페이지는 열지 않는다');
});

test('원문 열기(카본 A2): 포트가 든 주소에는 단추를 세우지 않고, 마지막 주소에 포트가 붙었으면 등록한 주소를 연다', () => {
  const list = { ...LIST, rivals: [{ id: 'r1', name: '꽃집A', pages: [{ id: 'p1', url: 'https://a.example/item', kind: 'product', label: '장미' }] },
    { id: 'r2', name: '꽃집B', pages: [{ id: 'p2', url: 'https://b.example:80/notice', kind: 'posts', label: '공지' }] }] };
  const read = { ...READ, pages: [{ owner: 'r1', page: 'p1', status: 'ok', finalUrl: 'https://a.example:8443/item' }, { owner: 'r2', page: 'p2', status: 'ok', finalUrl: 'https://b.example:80/notice' }] };
  assert.deepEqual(R.cmpChangeItems(SNAP({ list, read })).map(i => i.canOpen), [true, false], '마지막 주소에 포트가 붙었으면 등록한 https 주소를 열고, 등록한 주소에 포트가 있으면 단추가 없다');
  assert.deepEqual(R.cmpShopItems(SNAP({ list, read })).flatMap(s => s.pages.map(p => p.canOpen)), [true, true, false], '포트가 든 가게 페이지에는 단추가 없다');
  assert.equal(R.cmpCodeSay('OFF_SOURCE'), '이 페이지는 열지 않았습니다. 앱에서는 https로 시작하는 일반 웹 주소만 브라우저로 엽니다.');
});

test('원문 열기(Opus 대체 검수 F1, Fable 다시 검수 FA1): 여는 동안 화면을 잠그지 않아 누른 단추에 초점이 남고, 결과는 누른 자리 바로 아래에 보인다. 여는 중에 누른 다른 원문은 보내지 않고 그 자리에 기다려 달라고 알린다', async () => {
  const { createMiniWindow } = await import('./fixtures/mini-dom.mjs');
  const { createCompetitorsView } = await import('../renderer/office-competitors-view.mjs');
  const { document } = createMiniWindow(), host = document.createElement('div');
  document.body.append(host);
  const calls = [], waits = [];
  let view = null, room = null, mid = null;
  const scene = () => room.scene(null, { deptName: '마케팅부' });
  const api = { featureSnapshot: () => Promise.resolve(SNAP()), featureAction: (f, d, action, args) => {
    calls.push([action, args]);
    if (action !== 'open') return Promise.resolve({ ok: true });
    const b = document.activeElement;
    mid = { busy: scene().busy, focus: b?.getAttribute?.('data-fx-act') || null, off: !!b?.disabled };
    return new Promise(r => waits.push(r));
  } };
  room = createCompetitorsRoom({ api, changed: () => view?.render(scene()), makeId: () => '11111111-2222-4333-8444-555555555555', setTimer: () => 0, clearTimer: () => {} });
  view = createCompetitorsView(host, p => room.handle(p), document);
  room.open('dmkt'); await flush();
  const b = host.querySelector('[data-fx-act="cmp-open"]');
  b.focus(); b.click(); await flush();
  assert.deepEqual(mid, { busy: null, focus: 'cmp-open', off: false }, '여는 동안 장면이 잠기지 않아 단추와 초점이 그대로다');
  b.click(); await flush();
  assert.equal(calls.filter(c => c[0] === 'open').length, 1, '거듭 누르면 앞의 답을 기다린다');
  assert.equal(scene().live, '');
  waits.shift()({ ok: false, code: 'OPEN_FAILED' }); await flush(); await flush();
  const near = host.querySelector('[data-fx-live="near"]');
  assert.ok(near && !near.hidden);
  assert.equal(near.textContent, R.cmpCodeSay('OPEN_FAILED'));
  assert.equal(near.previousElementSibling, host.querySelector('.cmp-quote'), '인용과 원문 열기 바로 아래다');
  assert.equal([...host.querySelectorAll('[data-fx-live]')].filter(p => !p.hidden).length, 1);
  assert.equal(document.activeElement, host.querySelector('[data-fx-act="cmp-open"]'), '답이 온 뒤에도 누른 단추에 초점이 남는다');
  // 가게 페이지의 원문은 그 페이지 목록 바로 아래에 결과를 보인다
  await room.handle({ act: 'cmp-tab', arg: 'all' }); await flush();
  const page = host.querySelector('[data-fx-act="cmp-open-page"]');
  page.focus(); page.click(); await flush();
  assert.equal(mid.focus, 'cmp-open-page');
  // 여는 중에 다른 가게의 원문을 누르면 보내지 않고 그 가게 페이지 목록 아래에 기다려 달라는 글을 둔다.
  // 여는 중인 원문을 거듭 누른 것은 글을 바꾸지 않는다(Fable 다시 검수 FA1)
  const { LINK_WAIT_SAY } = await import('../renderer/source-link-model.mjs');
  const pageBtn = a => `[data-fx-act="cmp-open-page"][data-fx-arg="${a}"]`;
  const firstArg = page.getAttribute('data-fx-arg'), firstOwner = firstArg.split('|')[0];
  // 「전체 가게」는 고른 가게 하나의 페이지 목록을 보인다. 여는 중에 다른 가게로 옮겨 그 원문을 누른다
  const otherOwner = ['own', 'r1', 'r2'].find(o => o !== firstOwner);
  await room.handle({ act: 'cmp-pick', arg: 's:' + otherOwner }); await flush();
  const secondArg = host.querySelector('[data-fx-act="cmp-open-page"]')?.getAttribute('data-fx-arg') || '';
  assert.equal(secondArg.split('|')[0], otherOwner, '다른 가게의 원문 단추가 있다');
  const P1 = pageBtn(firstArg), P2 = pageBtn(secondArg);
  host.querySelector(P2).focus(); host.querySelector(P2).click(); await flush();
  assert.equal(calls.filter(c => c[0] === 'open').length, 2, '다른 원문은 앞의 답 전에는 보내지 않는다');
  const hold = host.querySelector('[data-fx-live="near"]');
  assert.equal(hold?.textContent, LINK_WAIT_SAY);
  assert.equal(hold.previousElementSibling, host.querySelector(P2).closest('.cmp-pages'), '누른 가게의 페이지 목록 바로 아래다');
  assert.equal(document.activeElement, host.querySelector(P2));
  // 앞의 가게로 돌아와 여는 중인 원문을 거듭 누른 것은 글을 바꾸지 않는다
  await room.handle({ act: 'cmp-pick', arg: 's:' + firstOwner }); await flush();
  host.querySelector(P1).focus(); host.querySelector(P1).click(); await flush();
  assert.equal(calls.filter(c => c[0] === 'open').length, 2);
  assert.equal(scene().live, LINK_WAIT_SAY, '여는 중인 원문을 거듭 누른 것은 글을 바꾸지 않는다');
  waits.shift()({ ok: true }); await flush(); await flush();
  const near2 = host.querySelector('[data-fx-live="near"]');
  assert.equal(near2?.textContent, '원문을 브라우저에서 열었습니다.');
  assert.equal(near2.previousElementSibling, host.querySelector(P1).closest('.cmp-pages'), '앞서 누른 가게의 목록 아래다');
  assert.equal([...host.querySelectorAll('[data-fx-live]')].filter(p => !p.hidden).length, 1);
  assert.equal(document.activeElement, host.querySelector(P1));
  // 답이 온 뒤에 다른 가게로 옮겨 다시 누르면 그 원문을 연다
  await room.handle({ act: 'cmp-pick', arg: 's:' + otherOwner }); await flush();
  host.querySelector(P2).focus(); host.querySelector(P2).click(); await flush();
  const [owner, pg] = secondArg.split('|');
  assert.deepEqual(calls.filter(c => c[0] === 'open').at(-1), ['open', { owner, page: pg }]);
  waits.shift()({ ok: true }); await flush(); await flush();
  assert.equal(host.querySelector('[data-fx-live="near"]').previousElementSibling, host.querySelector(P2).closest('.cmp-pages'));
});

test('일을 시키는 단추(공용 틀 초점 지킴, 12-17): 「지금 읽기」와 「이 때로 저장」은 일하는 동안 잠기고, 그동안 초점은 제목에 맡기되 보던 자리를 굴리지 않으며, 일이 끝나면 누른 단추로 돌아온다', async t => {
  const { createMiniWindow } = await import('./fixtures/mini-dom.mjs');
  const { createCompetitorsView } = await import('../renderer/office-competitors-view.mjs');
  const { document } = createMiniWindow(), host = document.createElement('div');
  document.body.append(host);
  // 초점 자리는 짧은 이름으로 견준다(제목, 단추의 동작 이름, 칸 이름)
  const name = n => (n?.dataset?.fxHead != null ? '제목' : n?.dataset?.fxAct || n?.dataset?.fxF || n?.localName);
  // 시험 DOM은 화면을 굴리지 않는다. 화면 코드가 굴리지 말라(preventScroll) 하지 않고 준 초점을 적는다
  const proto = Object.getPrototypeOf(host), focus = proto.focus, rolled = [];
  proto.focus = function (opts) { if (opts?.preventScroll !== true) rolled.push(name(this)); return focus.call(this, opts); };
  t.after(() => { proto.focus = focus; });
  const waits = [];
  let view = null, room = null;
  const scene = () => room.scene(null, { deptName: '마케팅부' });
  const api = { featureSnapshot: () => Promise.resolve(SNAP()), featureAction: (f, d, action) => (['read', 'schedule'].includes(action) ? new Promise(r => waits.push(r)) : Promise.resolve({ ok: true })) };
  room = createCompetitorsRoom({ api, changed: () => view?.render(scene()), makeId: () => '11111111-2222-4333-8444-555555555555', setTimer: () => 0, clearTimer: () => {} });
  view = createCompetitorsView(host, p => room.handle(p), document);
  room.open('dmkt'); await flush();
  const q = s => host.querySelector(s), at = () => name(document.activeElement), READ = '[data-fx-act="cmp-read"]', SAVE = '[data-fx-act="cmp-schedule-save"]';
  // 위 줄의 「지금 읽기」
  q(READ).focus(); rolled.length = 0; q(READ).click(); await flush();
  assert.equal(waits.length, 1, '읽기를 맡겼다');
  assert.equal(q(READ).disabled, true, '맡기는 동안 단추가 잠긴다');
  assert.equal(at(), '제목', '잠긴 동안 초점은 화면 밖으로 빠지지 않고 제목에 맡긴다');
  waits.shift()({ ok: true }); await flush(); await flush();
  assert.equal(q(READ).disabled, false);
  assert.equal(at(), 'cmp-read', '맡긴 뒤 누른 단추로 돌아온다');
  // 설정 맨 아래의 「이 때로 저장」
  q('[data-fx-act="cmp-settings"]').click(); await flush();
  q(SAVE).focus(); rolled.length = 0; q(SAVE).click(); await flush();
  assert.equal(waits.length, 1, '주기 저장을 보냈다');
  assert.equal(q(SAVE).disabled, true);
  assert.equal(at(), '제목');
  waits.shift()({ ok: true }); await flush(); await flush();
  assert.equal(at(), 'cmp-schedule-save', '저장이 끝나면 누른 단추로 돌아온다');
  assert.deepEqual(rolled, [], '맡기고 돌려놓는 동안 한 번도 보던 자리를 굴리지 않는다');
});
