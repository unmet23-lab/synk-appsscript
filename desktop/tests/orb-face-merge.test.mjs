// 솔리오 통합 합류 틀 0단계의 얼굴 쪽 시험(솔리오_통합합류_마스터설계 5-2절, 5-5절, 5-6절, 2-5절). 자료와 제품은 모두 시험용 가짜다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { createOrbFaceController } from '../renderer/orb-face.mjs';
import { normalizeDesktopPortalAuth } from '../renderer/portal-host.mjs';
import { accountRoom } from '../renderer/solio-rooms.mjs';
import { createOrbRooms } from '../renderer/orb-rooms.mjs';
import { CUSTOM_MENU_KEYS, CUSTOM_MENU_MAX, normalizeCustomMenu } from '../renderer/solio-custom-menu.mjs';
import { fakeStd, stdFace, stdItem } from './fixtures/std-fake.mjs';
const require = createRequire(import.meta.url);

const ACCOUNT = '20000000-0000-4000-8000-000000000002', OTHER = '60000000-0000-4000-8000-000000000006';
const K = (generation, member) => ({ generation, member });
const tick = () => new Promise(r => setImmediate(r));
async function settle(n = 12) { for (let i = 0; i < n; i++) { await tick(); if (i % 3 === 2) await new Promise(r => setTimeout(r, 2)); } }

/* ── 얼굴 틀 ── */
function fakeView() {
  const view = {
    root: { dataset: {} }, scenes: [], log: [],
    render(scene) { view.scenes.push(scene); },
    intro: () => Promise.resolve(), hurryIntro() {}, move: () => Promise.resolve(), dive: () => Promise.resolve(), arrive: () => Promise.resolve(),
    getInviteValue: () => '', setInviteValue() {}, isHidden: () => false, prefersReducedMotion: () => false, emitState() {}, dispose() {},
    openChief() { view.log.push('chief'); return true; }, closeChief() { view.log.push('chief-close'); },
    last: () => view.scenes.at(-1),
  };
  for (const k of ['Feedback', 'Export', 'Motif', 'Books', 'Pick', 'Shortform']) view['close' + k] = () => {};
  return view;
}
function products() {
  const log = [], made = {}, calls = [];
  const make = (key, slot) => ({ key, slot, able: s => !!s.accountKey, keywords: [], mount: ctx => { log.push('open ' + key); made[key] = ctx; return { unmount: () => log.push('close ' + key) }; } });
  const bridge = key => ({ bind: authKey => ({ go: async v => { calls.push([key, authKey, v]); return { ok: true }; } }) });
  return { log, made, calls, options: {
    productRooms: { products: [make('proof', 'talk'), make('think', 'overlay')], menu: ['proof', 'think'].map(k => ({ product: k, key: k, label: 'Solio ' + k, desc: '설명', keywords: [] })), log: () => {} },
    productBridges: { proof: bridge('proof'), think: bridge('think') },
  } };
}
async function enter(t, options = {}, state = {}) {
  const view = fakeView(), m = new Map();
  const face = createOrbFaceController({ view, options: {
    initialState: { status: 'restoring' }, onEnter: () => ({ ok: true, action: 'purpose', purposeMode: 'existing' }), onContinuePersonal: () => ({ ok: true, action: 'purpose', purposeMode: 'existing' }),
    onOpenSpace: dest => ({ ok: true, destination: dest }), ...options,
  }, env: { storage: { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) }, setTimeout: fn => setTimeout(fn, 0), clearTimeout: id => clearTimeout(id), setInterval: () => 0, clearInterval: () => {} } });
  t.after(() => face.dispose());
  await settle();
  face.setState({ status: 'signed-in', accountKey: ACCOUNT, generation: 1, ...state });
  await settle(24);
  return { face, view, room: () => view.last().room, run: (kind, key) => face.handle('oneclick-run', { kind, key }) };
}
const chiefApi = { snapshot: async () => ({ ok: true }) };

/* ── 닫는 사슬 ── */
test('같은 열쇠의 확인 중에는 열어 둔 창이 남고, 열쇠가 바뀌면 닫힌다', async t => {
  const h = await enter(t, { solioChief: chiefApi }, { authKey: K(1, ACCOUNT) });
  h.run('room', 'chief');
  assert.deepEqual(h.view.log, ['chief']);
  h.face.setState({ status: 'restoring', accountKey: ACCOUNT, generation: 1, authKey: K(1, ACCOUNT) });
  await settle();
  assert.deepEqual(h.view.log, ['chief'], '토큰을 다시 확인하는 동안 쓰던 창을 닫지 않는다');
  h.face.setState({ status: 'signed-in', accountKey: ACCOUNT, generation: 2, authKey: K(2, ACCOUNT) });
  await settle();
  assert.deepEqual(h.view.log, ['chief', 'chief-close'], '같은 회원이어도 새로 로그인한 열쇠면 닫는다');
});

test('열쇠 없이 읽은 답이 로그아웃을 먼저 알려도 창을 닫는다', async t => {
  const h = await enter(t, { solioChief: chiefApi }, { authKey: K(1, ACCOUNT) });
  h.run('room', 'chief');
  h.face.setState({ status: 'signed-out', generation: 2 });
  await settle();
  assert.deepEqual(h.view.log, ['chief', 'chief-close']);
});

test('창을 연 뒤에 들은 첫 열쇠가 다른 회원의 것이면 그 창의 열쇠로 삼지 않고 닫는다', async t => {
  let answer;
  const h = await enter(t, { solioChief: chiefApi, authKeyRead: () => new Promise(r => { answer = r; }) });
  h.run('room', 'chief');
  assert.deepEqual(h.view.log, ['chief']);
  answer({ authKey: K(2, OTHER) });
  await settle();
  assert.deepEqual(h.view.log, ['chief', 'chief-close']);
  const same = await enter(t, { solioChief: chiefApi, authKeyRead: () => new Promise(r => { answer = r; }) });
  same.run('room', 'chief');
  answer({ authKey: K(1, ACCOUNT) });
  await settle();
  assert.deepEqual(same.view.log, ['chief'], '같은 회원의 첫 열쇠는 그 창이 받는다');
});

test('정착한 회원이 없는 열쇠가 오면 창을 닫고 새로 열지 않는다', async t => {
  const h = await enter(t, { solioChief: chiefApi }, { authKey: K(1, ACCOUNT) });
  h.run('room', 'chief');
  h.face.setState({ status: 'signed-in', accountKey: ACCOUNT, generation: 1, authKey: K(2, null) });
  await settle();
  assert.deepEqual(h.view.log, ['chief', 'chief-close']);
  h.run('room', 'chief');
  assert.deepEqual(h.view.log, ['chief', 'chief-close']);
});

test('열쇠를 알려 주지 않는 옛 본체에서는 예전처럼 계정 이름으로 닫는다', async t => {
  const h = await enter(t, { solioChief: chiefApi });
  h.run('room', 'chief');
  h.face.setState({ status: 'signed-in', accountKey: OTHER, generation: 2 });
  await settle();
  assert.deepEqual(h.view.log, ['chief', 'chief-close']);
});

/* ── 명세로 붙은 제품 ── */
test('제품은 정착한 열쇠로만 열리고, 대화 자리와 오버레이 자리는 서로를 막지 않는다', async t => {
  const p = products(), h = await enter(t, { ...p.options, solioChief: chiefApi });
  h.run('product', 'proof');
  assert.deepEqual(p.log, [], '열쇠를 모르면 제품을 열지 않는다');
  h.face.setState({ authKey: K(1, ACCOUNT) });
  assert.deepEqual(h.room().productItems.map(i => i.product), ['proof', 'think']);
  h.run('product', 'proof'); h.run('product', 'think'); h.run('room', 'chief');
  assert.deepEqual([p.log, h.view.log], [['open proof', 'open think'], []], '대화 자리가 차 있으면 치프는 열리지 않는다');
  p.made.proof.onClose();
  assert.deepEqual(p.log, ['open proof', 'open think', 'close proof']);
  h.run('room', 'chief');
  assert.deepEqual(h.view.log, ['chief']);
});

test('계정이 바뀌면 두 자리의 제품이 모두 닫히고, 닫힌 방의 호출은 본체로 가지 않는다', async t => {
  const p = products(), h = await enter(t, p.options, { authKey: K(1, ACCOUNT) });
  h.run('product', 'proof'); h.run('product', 'think');
  await p.made.proof.api.go(1);
  h.face.setState({ status: 'signed-in', accountKey: OTHER, generation: 2, authKey: K(2, OTHER) });
  await settle();
  assert.deepEqual(p.log.slice(2).sort(), ['close proof', 'close think']);
  assert.equal((await p.made.proof.api.go(2)).code, 'ROOM_CLOSED');
  assert.deepEqual(p.calls, [['proof', K(1, ACCOUNT), 1]]);
});

test('꺼진 제품은 열린 방이 닫히고 목록에서 빠지며, 눌러도 다른 창이 대신 열리지 않는다', async t => {
  const p = products(), h = await enter(t, p.options, { authKey: K(1, ACCOUNT) });
  h.run('product', 'proof');
  h.face.setState({ authKey: K(1, ACCOUNT), disabledProducts: ['proof'] });
  assert.deepEqual(p.log, ['open proof', 'close proof']);
  assert.deepEqual(h.room().productItems.map(i => i.product), ['think']);
  h.run('product', 'proof');
  assert.deepEqual(p.log, ['open proof', 'close proof']);
});

test('첫 열쇠를 읽어 두고, 그사이 계정 알림이 먼저 왔으면 늦은 답은 버린다', async t => {
  const p = products(), first = await enter(t, { ...p.options, authKeyRead: async () => ({ authKey: K(1, ACCOUNT), disabledProducts: ['think'] }) });
  assert.deepEqual(first.room().productItems.map(i => i.product), ['proof']);
  let answer;
  const q = products(), late = await enter(t, { ...q.options, authKeyRead: () => new Promise(r => { answer = r; }) }, { authKey: K(2, ACCOUNT) });
  answer({ authKey: K(1, null), disabledProducts: ['proof', 'think'] });
  await settle();
  assert.equal(late.room().productItems.length, 2);
});

/* ── 현황 ── */
const visits = { snapshot: async () => ({ ok: true, available: false }) }, std = fakeStd();
const at = (m, d, h, mi) => new Date(2026, m - 1, d, h, mi).toISOString(), UP = 'a'.repeat(40), KEPT = 'b'.repeat(40);
const RSI_SUMMARY = () => ({
  version: 1, readAt: new Date().toISOString(), status: 'ok', paused: false, off: false, offAt: null, pauseInfo: null, running: false,
  latest: {
    day: '2026-12-02', from: 'daily', at: new Date(Date.now() - 3600e3).toISOString(), 원격미확인: false,
    지침: { 비만문서: [], 낡은곳: { 상태: '측정됨', 물러남수: 4, 사라짐수: 1, 계획표수: 0 }, 만료수: 0, 누적수: 0, 깨진길수: 0, 중복수: 0, 사람차례수: 0 },
    완성도: { 상태: '측정됨', 평균첫판통과율: 81, 전체넘김: 2, 막기뒤넘김: 0, 올릴차례: [] },
    고르심: { 상태: '측정됨', 전체적중률: 70, 기다림수: 2 },
    수집: { 상태: '측정됨', 켜진수: 3, 문제수: 0, 문제: [] },
    속도: { 관문대조: { 상태: '측정됨', 전체편수: 10, 못넘음3배이상: 0, 자리상위: [] }, 검수반복: { 상태: '측정됨', 사슬2회이상: 1, 목록: [] }, 크레딧작업: { 상태: '측정됨', 실패수: 0, 실패목록: [] } },
    자동고침: [], 재설계: [],
  },
  snapshotProblem: null, trend: [],
  runs: [
    { id: '202612012340-abcdef', 종류: 'doc-diet', 상태: '올림', 시작: at(12, 1, 23, 40), 커밋: UP, 경로들: ['docs/현장노트/배포_공개.md'], 무엇: '배포 노트 정리', 제안들: [] },
    { id: '202611250340-abcdee', 종류: 'doc-diet', 상태: '유지', 시작: at(11, 25, 3, 40), 커밋: KEPT, 경로들: ['docs/현장노트/AI_CLI.md'], 무엇: '', 제안들: [] },
  ],
  lessons: [], proposals: [], decisions: {},
});
const rsiHealth = { snapshot: async () => ({ ok: true, available: true, summary: RSI_SUMMARY() }) };
test('사무실에는 현황 한 칸만 서고, 예전 열쇠와 새 열쇠가 모두 그 안의 칸을 연다', async t => {
  const h = await enter(t, { siteVisits: visits, std, rsiHealth });
  h.face.handle('seg', 'office');
  const keys = () => h.room().officeSubnav.items.map(i => i.key);
  assert.deepEqual(keys(), ['office-oneclick', 'todo', 'bizplan', 'status']);
  assert.deepEqual(h.room().officeSubnav.items.at(-1).cells, ['visits', 'rsi']);
  h.face.handle('subnav', 'status');
  assert.deepEqual([h.room().prog, h.room().officeSubnav.on, h.room().status.on, h.room().status.cells.map(c => [c.key, c.label])], ['visits', 'status', 'visits', [['visits', '방문자와 사이트'], ['rsi', '시스템 건강']]]);
  assert.equal(h.face.handle('status-cell', 'rsi'), true);
  assert.deepEqual([h.room().prog, h.room().status.on], ['rsi', 'rsi']);
  assert.equal(h.face.handle('status-cell', 'todo'), false, '세 칸 말고는 받지 않는다');
  h.face.handle('subnav', 'bizplan');
  assert.equal(h.room().status, null);
  h.face.handle('subnav', 'status');
  assert.equal(h.room().prog, 'rsi', '마지막으로 본 칸이 다시 선다');
  h.face.handle('subnav', 'visits');
  assert.equal(h.room().prog, 'visits', '예전 열쇠도 그대로 열린다');
});

test('현황의 방문자와 사이트 칸은 방문자 숫자와 내 사이트 가운데 더 나쁜 쪽을 말한다', async t => {
  const numbers = days => ({ snapshot: async () => ({ ok: true, available: true, summary: { 만든때: new Date(Date.now() - days * 864e5).toISOString() } }) });
  const fine = { items: [stdItem({ state: 'fine', call: 0, needs: false })] }, bad = { items: [stdItem()], left: 1 };
  for (const [days, mine, word] of [[0, fine, '괜찮음'], [0, bad, '확인 필요'], [9, fine, '오래됨']]) {
    const h = await enter(t, { siteVisits: numbers(days), std: fakeStd([stdFace({ at: Date.now() - 60e3, next: Date.now() + 3600e3, ...mine })]), rsiHealth });
    h.face.handle('room-go', 'visits'); await settle();
    assert.equal(h.room().status.cells.find(c => c.key === 'visits').word, word, JSON.stringify([days, word]));
  }
});

test('커스텀 목록이 서지 않는 1단계에는 커스텀 길이 현황을 열지 않고, 오늘에서 연 현황의 칸은 켜진 칸과 함께 옮겨 간다', async t => {
  const h = await enter(t, { siteVisits: visits, std, rsiHealth });
  // 12-13 메뉴 정리 1단계(docs/SHIFT/솔리오_메뉴정리_구현설계_20261213.md 3-6절): 커스텀 탭과 목록이 서지 않는다.
  // 옛 길은 오늘에 머물고 목록을 고치지 않는다(자세한 것은 solio-custom-menu.test.mjs). 현황은 오늘의 줄이 여는 자세히다
  h.face.handle('seg', 'custom');
  assert.equal(h.face.handle('custom-menu', { act: 'toggle', key: 'visits' }), false);
  assert.equal(h.face.handle('custom-menu', { act: 'open', key: 'visits' }), false);
  assert.equal(h.room().prog, 'oneclick');
  assert.equal(h.face.handle('room-go', 'visits'), true);
  const lit = () => [h.room().prog, h.room().status?.on ?? null];
  assert.deepEqual(lit(), ['visits', 'visits']);
  h.face.handle('status-cell', 'rsi');
  assert.deepEqual(lit(), ['rsi', 'rsi']);
  h.face.handle('status-cell', 'visits');
  assert.deepEqual(lit(), ['visits', 'visits']);
});

/* ── 계정 알림의 열쇠 ── */
test('계정 알림의 열쇠와 꺼진 제품은 화면 상태에 실리고, 없으면 칸을 만들지 않는다', () => {
  const on = normalizeDesktopPortalAuth({ status: 'signed-in', signedIn: true, account: { synk_user_id: ACCOUNT }, authKey: K(4, ACCOUNT), disabledProducts: ['think'] });
  assert.deepEqual([on.authKey, on.disabledProducts], [K(4, ACCOUNT), ['think']]);
  const off = normalizeDesktopPortalAuth({ status: 'signed-in', signedIn: true, account: { synk_user_id: ACCOUNT } });
  assert.deepEqual([Object.hasOwn(off, 'authKey'), Object.hasOwn(off, 'disabledProducts')], [false, false]);
});

/* ── G2: 커스텀 키 ── */
test('G2: 기존 36개 키로 저장한 선택이 본체와 화면에서 같은 차례로 읽힌다', () => {
  // 합류 전에 본체와 화면이 저마다 들고 있던 목록의 사본이다. 카탈로그가 늘어도 이 36개의 뜻과 차례는 남아야 한다
  const before = ['oneclick', 'pc', 'backup', 'subs', 'workflows', 'office-oneclick', 'todo', 'office', 'bizplan', 'health', 'visits', 'rsi', 'chief', 'shortform', 'design-studio', 'design-canon', 'design-brand', 'design-refs', 'design-pack', 'design-mcp',
    'contests', 'competitors', 'market-demand', 'idea', 'branding', 'homepage', 'auto-reply', 'harness-clean', 'oss', 'motif', 'export', 'books', 'community', 'calm', 'settings', 'account'];
  const { normalise } = require('../src/solio-user-prefs.cjs');
  for (const saved of [before, [...before].reverse(), ['rsi', 'todo', 'health', 'account', 'visits'], []]) {
    assert.deepEqual([...normalise({ customMenu: saved }).customMenu], saved, '본체');
    assert.deepEqual([...normalizeCustomMenu(saved)], saved, '화면');
  }
  assert.deepEqual([...require('../src/solio-custom-menu-keys.generated.cjs').CUSTOM_MENU_KEYS], [...CUSTOM_MENU_KEYS]);
  assert.equal(require('../src/solio-custom-menu-keys.generated.cjs').CUSTOM_MENU_MAX, CUSTOM_MENU_MAX);
});

/* ── 이 PC의 자료 ── */
test('내 계정에 이 PC의 자료 줄이 서고, 계정 서버가 답하지 않아도 남는다', () => {
  const st = { notes: new Map(), busy: null }, has = r => r.rows.some(x => x.key === 'pcdata');
  assert.equal(has(accountRoom({ error: '닿지 못했습니다.' }, st, 0, { dataWipe: true })), true);
  assert.equal(has(accountRoom({ error: '닿지 못했습니다.' }, st, 0, {})), false, '지우기 다리가 없는 본체에서는 줄이 없다');
  const row = accountRoom({ error: 'x' }, st, 0, { dataWipe: true }).rows[0];
  assert.deepEqual(row.more.filter(m => m[0] === 'row').map(m => m[4]), [['개인 칸 자료 지우기', 'wipe-compartment', 'personal', ''], ['회사 칸 자료 지우기', 'wipe-compartment', 'company', ''], ['이 PC의 자료 모두 지우기', 'wipe-member', '', '']]);
});

test('얼굴은 받은 지우기 다리를 내 계정 방까지 넘기고, 누르면 본체를 부른다', async t => {
  const calls = [], account = { request: async () => ({ ok: false }), identity: async () => ({ ok: false }) };
  const dataWipe = { member: async () => { calls.push('member'); return { ok: false, code: 'CANCELLED' }; }, compartment: async id => { calls.push(id); return { ok: false, code: 'CANCELLED' }; } };
  const rowOf = h => h.view.last().rooms?.account?.rows.find(r => r.key === 'pcdata') || null;
  const h = await enter(t, { rooms: { account, dataWipe } });
  h.run('aside', 'account'); await settle();
  assert.ok(rowOf(h), '내 계정에 줄이 선다');
  await h.face.handle('room', { room: 'account', key: 'pcdata', act: 'wipe-compartment', arg: 'company', fields: {} }); await settle();
  assert.deepEqual(calls, ['company']);
  const old = await enter(t, { rooms: { account } });
  old.run('aside', 'account'); await settle();
  assert.equal(rowOf(old), null);
});

test('지우기는 한 번에 하나만 부르고, 취소는 말없이 넘기고, 실패는 알린다', async () => {
  const calls = [];
  let release;
  const answers = [new Promise(r => { release = r; }), Promise.resolve({ ok: false, code: 'CANCELLED' }), Promise.resolve({ ok: false, code: 'WIPE_INCOMPLETE' }), { then: (_ok, no) => no(Error('다리가 던짐')) }, Promise.resolve({ ok: false, code: 'NOT_AVAILABLE' })];
  const dataWipe = { member: () => { calls.push(['member']); return answers.shift(); }, compartment: id => { calls.push(['compartment', id]); return answers.shift(); } };
  const rooms = createOrbRooms({ account: { request: async () => ({ ok: false }), identity: async () => ({ ok: false }) }, dataWipe, setTimer: () => 0, clearTimer() {}, setTick: () => 0, clearTick() {} });
  rooms.open('account'); await settle();
  const press = (act, arg = '') => rooms.handle({ room: 'account', key: 'pcdata', act, arg, fields: {} });
  const note = () => rooms.scene({ aside: 'account', name: '', accountKey: ACCOUNT }).account.rows.find(r => r.key === 'pcdata').more.at(-1)[1];
  const one = press('wipe-member'); await settle();
  await press('wipe-compartment', 'personal');
  assert.deepEqual(calls, [['member']]);
  release({ ok: true }); await one;
  assert.equal(note(), '지웠습니다.');
  await press('wipe-compartment', 'company');
  assert.deepEqual([calls.at(-1), note()], [['compartment', 'company'], '']);
  await press('wipe-member');
  assert.equal(note(), '지우지 못한 자료가 있습니다. 잠시 뒤 다시 눌러 주세요.');
  for (let i = 0; i < 2; i++) { await press('wipe-member'); assert.equal(note(), '지우지 못했습니다. 잠시 뒤 다시 눌러 주세요.', '시작도 못 한 지우기를 일부만 지운 것처럼 말하지 않는다'); }
});
