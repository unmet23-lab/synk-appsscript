// 관리자 화면 「솔리오」 칸(public/admin-solio.js) 시험. 실제 화면 파일을 vm 안에서 돌린다(브라우저 대신 최소한의 가짜 전역).
// 보내는 값의 키가 서버 계약(/api/admin/solio-orders, /api/admin/solio-money)과 정확히 같은지, 처리됐는지 모르는 답은 다시 보내지 않는지,
// 다시 로그인할 때 글을 저장하지 않는지를 본다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import vm from 'node:vm';
import { webcrypto } from 'node:crypto';
import { Store } from './store.mjs';
import { createSolioOrders, SOLIO_ORDERS_PATH } from './solio-orders.mjs';
import { createSolioCredits } from './solio-credits.mjs';
import { atHour } from './solio-plan-math.mjs';

const here = new URL('./', import.meta.url);
const plain = value => JSON.parse(JSON.stringify(value));
const tick = () => new Promise(resolve => setTimeout(resolve, 5));
const USER = '0f1e2d3c-4b5a-4978-8a9b-0c1d2e3f4a5b';
const ADMIN_SYNK = '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d';
const NOW = Date.UTC(2026, 11, 19, 3, 0, 0);
const PAY_A = 'sc-' + 'a1'.repeat(16) + '-1';
const PAY_B = 'so-' + 'b2'.repeat(16) + '-2-1';
const ISSUE_A = 'c3'.repeat(16);
const RID = /^[A-Za-z0-9_-]{8,64}$/;
let serial = 0;
const orderId = () => (++serial).toString(16).padStart(32, '0');
const brief = { name: '달빛 베이커리', line: '동네 빵집', field: '베이커리', goods: '소금빵', guests: '직장인', where: '인스타그램', mood: '따뜻하게', avoid: '과한 필터' };
const lot = (pay, n, extra = {}) => ({ pay, n, frozen: false, closed: false, ...extra });

function order(state, extra = {}) {
  const row = { id: orderId(), mode: 'test', user: USER, kind: 'photo', state, rev: 4, brief: { ...brief }, asked: NOW - 86400000, quote: null, hold: null, made: null, trouble: null, fixUsed: 0, check: null, end: null, refunds: [], lots: null, flags: [], stale: null, notes: [] };
  if (state !== 'asked') row.quote = { n: 1000, days: 3, gets: '제품을 든 사진 5장', fixes: 2, say: '', at: NOW - 3600000, until: NOW + 6 * 86400000, round: 1 };
  if (['held', 'made', 'trouble', 'check'].includes(state)) { row.hold = { n: 1000, list: 1000, d: 0, won: 100000, due: NOW + 3 * 86400000, dueDay: '2026-12-22', at: NOW - 1800000 }; row.lots = [lot(PAY_A, 1000)]; }
  if (['made', 'trouble', 'check'].includes(state)) row.made = { link: 'https://drive.google.com/file/d/abc/view', say: '', at: NOW - 600000, auto: NOW + 7 * 86400000, round: 1 };
  if (state === 'trouble') row.trouble = { why: 'fix', at: NOW - 60000, round: 1 };
  if (state === 'check') { row.check = { at: NOW - 60000, how: 'owner', seenAt: NOW - 30000 }; row.flags = ['check']; }
  // 끝난 줄의 lots는 서버가 정산 기록에서 되찾은 쓴 몫의 결제다(돌려준 것을 적을 결제 후보)
  if (state === 'done') { row.end = { how: 'owner', used: 1000, back: 0, gone: 0, frozen: 0, fee: 10000, say: '', at: NOW - 60000 }; row.lots = [lot(PAY_A, 1000)]; }
  if (state === 'stopped') row.end = { how: 'decline', used: 0, back: 0, gone: 0, frozen: 0, fee: 0, say: '', at: NOW - 60000 };
  return { ...row, ...extra };
}
const issue = (why, extra = {}) => ({ id: ISSUE_A, mode: 'test', user: 'acct-1234567', pay: PAY_A, why, won: 290000, at: NOW - 2 * 86400000, seenAt: NOW - 3600000, ...extra });
const failure = (status, code, message = '') => Object.assign(new Error(message || code || '실패'), status ? { status } : {}, code ? { code } : {});

async function loadScreen({ rows = [], issues = [], refunds = {}, reply = null, user = { id: 'company-admin' }, synkUserId = ADMIN_SYNK, status = { reauthNeeded: false }, hub = { section: 'solio' } } = {}) {
  const source = await readFile(new URL('public/admin-solio.js', here), 'utf8');
  const storage = new Map(), modals = [], notes = [], calls = [], assigned = [], listeners = {}, winListeners = {};
  let closed = 0;
  const sessionStorage = { getItem: key => storage.has(key) ? storage.get(key) : null, setItem: (key, value) => storage.set(key, String(value)), removeItem: key => storage.delete(key) };
  const escape = value => String(value).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  const context = {
    console, URL, crypto: webcrypto,
    state: { user, synkUserId, tab: 'admin' }, sessionStorage, escape,
    adminCanUse: () => true, adminFormatDateTime: value => `시각:${value}`, adminInt: value => Number(value).toLocaleString('en-US'),
    document: { addEventListener(type, fn) { (listeners[type] ||= []).push(fn); }, querySelector: () => null, querySelectorAll: () => [], getElementById: () => null, activeElement: null, body: null },
    window: { addEventListener(type, fn) { (winListeners[type] ||= []).push(fn); }, innerWidth: 1440, innerHeight: 900 },
    navigator: { clipboard: { writeText: async () => {} } },
    modal: (title, subtitle, body) => modals.push({ title, subtitle, body }),
    closeModal() { closed++; },
    notify: text => notes.push(text),
    hubPaint() {},
    api: async (path, body, method) => {
      calls.push({ path, body: plain(body), method });
      if (reply) { const answer = await reply(path, body, rows); if (answer !== undefined) return answer; }
      if (path === '/api/admin/solio-orders') {
        if (body.op === 'list' && !body.user) return { ok: true, mode: 'test', rows: structuredClone(rows), refunds: { ...refunds } };
        if (body.op === 'list') return { ok: true, mode: 'test', rows: structuredClone(rows.filter(row => row.user === body.user)), refunds: {} };
        const found = rows.find(row => row.id === body.id);
        if (!found) throw failure(404, 'NOT_FOUND');
        if (body.op === 'get') return { ok: true, row: structuredClone(found) };
        return { ok: true, row: { ...structuredClone(found), rev: found.rev + 1 } };
      }
      if (path === '/api/admin/solio-money') {
        if (body.op === 'list') return { ok: true, mode: 'test', issues: structuredClone(issues) };
        return body.op === 'unfreeze' ? { ok: true, n: 1500, less: body.less } : { ok: true };
      }
      throw new Error('모르는 길 ' + path);
    },
    fetch: async path => ({ ok: true, json: async () => path === '/api/synk-id/status' ? status : { authorizationUrl: 'https://id.synk.test/authorize?x=1' } }),
    location: { assign: href => assigned.push(href) }
  };
  if (hub) context.adminHub = { ...hub };
  vm.createContext(context);
  vm.runInContext(source + '\n;globalThis.__screen={get solio(){return adminSolio;},kinds:SOLIO_KINDS,limits:SOLIO_LIMITS,hosts:SOLIO_HOSTS,payId:SOLIO_PAY_ID};', context);
  return { context, storage, modals, notes, calls, assigned, listeners, winListeners, rows, get closed() { return closed; }, get solio() { return context.__screen.solio; }, screen: context.__screen };
}
const lastBody = s => s.calls.at(-1)?.body;
// 성공한 쓰기 뒤에는 목록을 다시 읽으니, 마지막 호출이 아니라 그 동작의 마지막 호출을 본다
const sent = (s, op) => s.calls.filter(call => call.body.op === op).at(-1);
const keys = body => Object.keys(body || {}).sort();

test('screen: the list keeps open work in front with counts, and the tab counts only the work that waits on SYNK', async () => {
  const rows = ['asked', 'quoted', 'held', 'made', 'trouble', 'check', 'done', 'stopped'].map(state => order(state, { mode: 'LIVE' }));
  const s = await loadScreen({ rows, issues: [issue('UNKNOWN')] });
  await s.context.adminSolioLoad();
  assert.equal(s.solio.orders.data.ids.length, 8);
  // 문제, 결제 확인, 새 의뢰, 만드는 중이 앞에 서고 사장님 차례(견적 보냄, 확인 기다림)는 뒤로
  assert.deepEqual(plain(s.context.solioVisibleRows().map(row => row.state)), ['trouble', 'check', 'asked', 'held', 'quoted', 'made']);
  // 새 의뢰, 만드는 중, 문제, 결제 확인 필요 넷과 결제 확인 한 줄. 견적 보냄과 확인 기다림은 사장님 차례라 세지 않는다.
  assert.equal(s.context.solioTodoCount(), 5);
  assert.match(s.context.adminSolioTabLabel(), /손댈 일 5개/);
  const markup = s.context.adminSolioPanelMarkup();
  assert.match(markup, /data-solio-filter="asked"[^>]*>새 의뢰<span class="solio-count">1</);
  assert.match(markup, /data-state="ready"/);
  s.solio.filter = 'ended';
  assert.deepEqual(plain(s.context.solioVisibleRows().map(row => row.state)), ['done', 'stopped']);
  // 어긋남과 받을 날 지남이 맨 앞, 같은 차례는 먼저 온 의뢰부터, 끝난 일은 최근 것부터
  const late = order('held', { flags: ['late'] }), broken = order('made', { flags: ['broken'], lots: null }), early = order('asked', { asked: NOW - 9 * 86400000 }), soon = order('held', { flags: ['soon'] });
  const recent = order('done', { end: { how: 'owner', used: 1000, back: 0, gone: 0, frozen: 0, fee: 100, say: '', at: NOW } });
  const sorted = await loadScreen({ rows: [order('asked'), soon, early, late, recent, order('done'), broken] });
  await sorted.context.adminSolioLoad();
  assert.deepEqual(plain(sorted.context.solioVisibleRows().map(row => row.id)), [broken.id, late.id, soon.id, early.id, sorted.rows[0].id]);
  sorted.solio.filter = 'ended';
  assert.equal(sorted.context.solioVisibleRows()[0].id, recent.id);
  // 결제 확인 판은 오래된 줄부터
  const m = await loadScreen({ issues: [issue('UNKNOWN', { id: 'd4'.repeat(16), at: NOW }), issue('CONFIG', { at: NOW - 9e6 })] });
  await m.context.adminSolioLoad();
  assert.deepEqual(plain(m.solio.money.data.map(row => row.why)), ['CONFIG', 'UNKNOWN']);
});

test('screen: each state offers only the moves the design table allows', async () => {
  const s = await loadScreen();
  const acts = row => [...s.context.solioActions(row)].sort();
  assert.deepEqual(acts(order('asked')), ['decline', 'note', 'quote']);
  assert.deepEqual(acts(order('quoted')), ['decline', 'note', 'quote']);
  assert.deepEqual(acts(order('held')), ['cancel', 'made', 'note']);
  assert.deepEqual(acts(order('made')), ['cancel', 'made', 'note']);
  assert.deepEqual(acts(order('trouble')), ['cancel', 'made', 'note', 'settle']);
  assert.deepEqual(acts(order('check')), ['cancel', 'note', 'settle']);
  assert.deepEqual(acts(order('check', { flags: ['check', 'closed'] })), ['cancel', 'note'], 'a closed payment can only end by cancelling');
  assert.deepEqual(acts(order('held', { flags: ['broken'], lots: null })), ['force', 'note'], 'a row without a wallet hold only closes by force');
  assert.deepEqual(acts(order('held', { flags: ['mode'] })), ['cancel', 'note'], 'another sale setting only takes the full refund');
  assert.deepEqual(acts(order('asked', { flags: ['mode'] })), ['note']);
  assert.deepEqual(acts(order('done')), ['note', 'refund']);
  assert.deepEqual(acts(order('stopped', { end: { how: 'cancel', used: 400, back: 600, gone: 0, frozen: 0, fee: 4000, say: '', at: NOW }, lots: [lot(PAY_A, 400)] })), ['note', 'refund']);
  assert.deepEqual(acts(order('done', { lots: null })), ['note'], 'no refund record without the payment that paid for the work');
  assert.deepEqual(plain(s.context.solioRefundPays(order('done', { lots: [lot(PAY_A, 600), lot(PAY_B, 400), lot(null, 1)] }))), [PAY_A, PAY_B]);
  assert.deepEqual(plain(s.context.solioRefundPays(order('trouble'))), [], 'an open row has no refund candidates');
  assert.deepEqual(acts(order('stopped')), ['note']);
  const money = row => [...s.context.solioIssueActions(row)].sort();
  assert.deepEqual(money(issue('OUTSIDE', { seen: 100000, round: 0 })), ['close', 'done', 'unfreeze']);
  assert.deepEqual(money(issue('OUTSIDE')), ['done'], 'no unfreeze without the seen amount and round');
  assert.deepEqual(money(issue('REFUND')), ['done', 'refunded']);
  assert.deepEqual(money(issue('MISMATCH')), ['done', 'missing']);
  assert.deepEqual(money(issue('CONFIG', { pay: undefined })), ['done']);
});

test('screen: every write sends exactly the keys the server reads', async () => {
  const asked = order('asked'), held = order('held'), trouble = order('trouble'), done = order('done'), broken = order('held', { flags: ['broken'], lots: null });
  const s = await loadScreen({ rows: [asked, held, trouble, done, broken] });
  await s.context.adminSolioLoad();
  const send = async (op, row, values) => {
    s.context.solioOpen(op, row.id);
    const p = s.solio.pending;
    assert.ok(p, `${op} opens a window`);
    assert.match(p.rid, RID);
    assert.equal(p.rev, s.context.solioRow(row.id).rev, 'the window carries the freshest rev it has');
    await s.context.solioSend(p, values);
    const call = sent(s, op), body = call?.body;
    assert.equal(call?.path, '/api/admin/solio-orders');
    assert.equal(body.op, op); assert.equal(body.id, row.id); assert.equal(body.rev, p.rev); assert.equal(body.rid, p.rid);
    return body;
  };
  let body = await send('quote', asked, { n: '2900', days: '10', fixes: '2', gets: '15초 세로 영상 한 편', say: '', memo: '' });
  assert.deepEqual(keys(body), ['days', 'fixes', 'gets', 'id', 'n', 'op', 'rev', 'rid', 'say']);
  assert.equal(body.n, 2900); assert.equal(body.days, 10); assert.equal(body.fixes, 2); assert.equal(body.say, '');
  body = await send('quote', asked, { n: '1000', days: '3', fixes: '0', gets: '사진 5장', say: '로고 파일을 보내 주세요', memo: '첫 손님' });
  assert.deepEqual(keys(body), ['days', 'fixes', 'gets', 'id', 'memo', 'n', 'op', 'rev', 'rid', 'say']);
  body = await send('decline', asked, { say: '', memo: '' });
  assert.deepEqual(keys(body), ['id', 'op', 'rev', 'rid', 'say']);
  body = await send('made', held, { link: ' https://drive.google.com/file/d/x/view ', say: '확인해 주세요', memo: '' });
  assert.deepEqual(keys(body), ['id', 'link', 'op', 'rev', 'rid', 'say']); assert.equal(body.link, 'https://drive.google.com/file/d/x/view');
  body = await send('settle', trouble, { memo: '' });
  assert.deepEqual(keys(body), ['id', 'op', 'rev', 'rid']);
  body = await send('cancel', held, { whole: true, memo: '' });
  assert.deepEqual(keys(body), ['back', 'id', 'op', 'rev', 'rid']); assert.equal(body.back, 1000);
  body = await send('note', held, { memo: '전화로 확인했어요\n내일 다시 연락' });
  assert.deepEqual(keys(body), ['id', 'memo', 'op', 'rev', 'rid']); assert.equal(body.memo, '전화로 확인했어요\n내일 다시 연락', 'a memo keeps its line breaks');
  body = await send('refund', done, { pay: PAY_A, won: '5000', memo: '' });
  assert.deepEqual(keys(body), ['id', 'op', 'pay', 'rev', 'rid', 'won']); assert.equal(body.won, 5000);
  body = await send('force', broken, { memo: '지갑 잡기가 없어 닫음' });
  assert.deepEqual(keys(body), ['id', 'memo', 'op', 'rev', 'rid']);
  assert.equal(s.closed, 9, 'every success closes its window');
  // 결제 확인
  const outside = issue('OUTSIDE', { seen: 100000, round: 0 });
  const m = await loadScreen({ issues: [outside] });
  await m.context.adminSolioLoad();
  const pay = async (op, row, values) => {
    m.solio.money.data = [row];
    m.context.solioOpenMoney(op, row.id);
    assert.ok(m.solio.pending, `${op} opens a window`);
    await m.context.solioSend(m.solio.pending, values);
    const call = sent(m, op);
    assert.equal(call?.path, '/api/admin/solio-money');
    return call.body;
  };
  body = await pay('unfreeze', outside, { less: '1000', note: '' });
  assert.deepEqual(body, { op: 'unfreeze', pay: PAY_A, less: 1000, seen: 100000, round: 0, note: '' });
  body = await pay('close', outside, { ack: true, note: '모두 돌려줌' });
  assert.deepEqual(body, { op: 'close', pay: PAY_A, seen: 100000, round: 0, note: '모두 돌려줌' });
  body = await pay('refunded', issue('REFUND'), { note: '' });
  assert.deepEqual(body, { op: 'refunded', pay: PAY_A, note: '' });
  body = await pay('missing', issue('UNKNOWN'), { note: '' });
  assert.deepEqual(body, { op: 'missing', pay: PAY_A, note: '' });
  body = await pay('done', issue('CONFIG'), { note: '' });
  assert.deepEqual(body, { op: 'done', id: ISSUE_A, note: '' });
  assert.match(m.notes.at(-1), /이 줄의 처리를 끝냈어요/);
});

test('screen: the quote checks its numbers and one-line text before sending', async () => {
  const asked = order('asked');
  const s = await loadScreen({ rows: [asked] });
  await s.context.adminSolioLoad();
  s.context.solioOpen('quote', asked.id);
  const p = s.solio.pending;
  assert.equal(p.values.n, 1000, 'a photo order starts from the photo price');
  const before = s.calls.length;
  for (const values of [{ n: '999' }, { n: '30001' }, { n: '1500.5' }, { days: '0' }, { days: '91' }, { fixes: '6' }, { gets: '' }, { gets: '\u200b\ufeff' }, { say: 'x'.repeat(301) }, { say: '종\u0007소리' }]) {
    await s.context.solioSend(p, { ...p.values, n: '1000', days: '3', fixes: '2', gets: '사진', say: '', ...values });
    assert.ok(p.error, JSON.stringify(values));
  }
  assert.equal(s.calls.length, before, 'nothing went out');
  assert.equal(p.busy, false);
  // 붙여 넣은 탭과 줄 나눔은 띄어쓰기로, 사장님 앱이 받지 않는 보이지 않는 글자는 지워서 보낸다
  await s.context.solioSend(p, { ...p.values, n: '1000', days: '3', fixes: '2', gets: '제품을\u200b 든 사진\t5장', say: '로고를\n보내 주세요\u202e', memo: '' });
  assert.deepEqual([sent(s, 'quote').body.gets, sent(s, 'quote').body.say], ['제품을 든 사진 5장', '로고를 보내 주세요']);
});

test('screen: a result link must be https on the exact hosts the server accepts', async () => {
  const held = order('held');
  const s = await loadScreen({ rows: [held] });
  await s.context.adminSolioLoad();
  s.context.solioOpen('made', held.id);
  const p = s.solio.pending, before = s.calls.length;
  for (const link of ['http://drive.google.com/x', 'https://drive.google.com.evil.test/x', 'https://user:pw@drive.google.com/x', 'https://evil.test/x', 'javascript:alert(1)', 'https://drive.google.com:8443/x', 'https://sub.synk.im/x', 'https://drive.google.com/a\u200bb', 'https://drive.google.com/x\u0001', '']) {
    await s.context.solioSend(p, { link, say: '', memo: '' });
    assert.ok(p.error, link);
  }
  assert.equal(s.calls.length, before);
  const summary = s.context.solioSummaryMarkup(p, { link: 'https://workspace.synk.im/d/abc?x=1' });
  assert.match(summary, /<strong>workspace\.synk\.im<\/strong>/);
  assert.match(summary, /\/d\/abc\?x=1/);
  await s.context.solioSend(p, { link: 'https://docs.google.com/document/d/1', say: '', memo: '' });
  assert.equal(sent(s, 'made').body.link, 'https://docs.google.com/document/d/1');
  // 그린 자세히에서 정해 둔 곳이 아닌 주소는 누를 수 없다
  assert.ok(!s.context.solioLinkMarkup('javascript:alert(1)').includes('href='));
  assert.ok(s.context.solioLinkMarkup('https://drive.google.com/file/d/1').includes('href="https://drive.google.com/file/d/1"'));
});

test('screen: the cancel window spells out what goes back and what cannot because the payment closed', async () => {
  const closedRow = order('check', { flags: ['check', 'closed'], hold: { n: 2900, list: 2900, d: 0, won: 290000, due: NOW, dueDay: '2026-12-19', at: NOW }, lots: [lot(PAY_A, 1000, { closed: true }), lot(PAY_B, 1900)] });
  const trouble = order('trouble', { hold: { n: 2900, list: 2900, d: 0, won: 290000, due: NOW, dueDay: '2026-12-19', at: NOW }, lots: [lot(PAY_B, 2900)] });
  const s = await loadScreen({ rows: [closedRow, trouble] });
  await s.context.adminSolioLoad();
  s.context.solioOpen('cancel', closedRow.id);
  let body = s.modals.at(-1).body;
  // 실제로 돌아가는 1,900크레딧만 돌려준다고 적고, 2,900을 모두 돌려준다는 말은 하지 않는다
  assert.match(body, /잡은 <strong>2,900크레딧<\/strong> 가운데 <strong>1,900크레딧<\/strong>을 돌려주고/);
  assert.match(body, /결제가 닫힌 <strong>1,000크레딧<\/strong>은 돌아가지 않아요/);
  assert.match(body, /돌려줄 수 있는 만큼 모두 돌려주기 \(1,900크레딧\)/);
  assert.ok(!/모두 돌려주고 일을 닫아요/.test(body));
  assert.ok(!body.includes('value="0"'), 'no partial refund when a payment closed');
  assert.match(body, /일부 돌려주기는 사장님이 문제를 알린 일에서만/);
  assert.match(s.context.solioDetailMarkup(closedRow), /결제가 닫혀 취소로만 끝낼 수 있어요/);
  s.solio.pending = null;
  s.context.solioOpen('cancel', trouble.id);
  const p = s.solio.pending;
  assert.match(s.modals.at(-1).body, /일부만 돌려주기/);
  // 「모두 돌려주기」가 골라진 동안에는 돌려줄 수 칸을 적을 수 없다(고르지 않고 적은 수가 무시되지 않게)
  assert.match(s.modals.at(-1).body, /<input type="number" name="back"[^>]*disabled>/);
  await s.context.solioSend(p, { whole: false, back: '2900', memo: '' });
  assert.match(p.error, /1부터 2,899까지/);
  await s.context.solioSend(p, { whole: false, back: '400', memo: '' });
  body = sent(s, 'cancel').body;
  assert.equal(body.back, 400);
});

test('screen: an unknown result locks the window and only offers a reload; a temporary failure may be sent again with the same rid', async () => {
  const asked = order('asked');
  let mode = 'network';
  const s = await loadScreen({ rows: [asked], reply: (path, body) => {
    if (body.op !== 'quote') return undefined;
    if (mode === 'network') throw new TypeError('Failed to fetch');
    if (mode === '502') throw failure(502, '', 'Bad Gateway');
    if (mode === '503') throw failure(503, 'TEMPORARY_UNAVAILABLE', '잠시 뒤 다시');
    return undefined;
  } });
  await s.context.adminSolioLoad();
  const values = { n: '1000', days: '3', fixes: '2', gets: '사진', say: '', memo: '' };
  s.context.solioOpen('quote', asked.id);
  let p = s.solio.pending;
  await s.context.solioSend(p, values);
  assert.equal(p.uncertain, true);
  let body = s.modals.at(-1).body;
  assert.match(body, /data-solio-action="refresh-close"/);
  assert.ok(!body.includes('data-solio-submit'), 'no send button while the result is unknown');
  const count = s.calls.length;
  await s.context.solioSend(p, values);
  assert.equal(s.calls.length, count, 'the same window never sends again');
  // 답을 모른 뒤에는 목록을 새로 읽은 다음에야 그 줄의 창을 다시 보낼 수 있게 연다
  mode = '502'; await tick(); s.solio.pending = null; s.context.solioOpen('quote', asked.id); p = s.solio.pending;
  assert.equal(p.uncertain, false, 'the reload after the unknown answer has finished');
  await s.context.solioSend(p, values);
  assert.equal(p.uncertain, true, 'a 5xx without our code is unknown too');
  mode = '503'; await tick(); s.solio.pending = null; s.context.solioOpen('quote', asked.id); p = s.solio.pending;
  await s.context.solioSend(p, values);
  assert.equal(p.uncertain, false); assert.equal(p.stale, false);
  assert.match(p.error, /아무것도 바뀌지 않았으니/);
  const rid = sent(s, 'quote').body.rid;
  const quotes = s.calls.filter(call => call.body.op === 'quote').length;
  mode = 'ok';
  await s.context.solioSend(p, values);
  assert.equal(s.calls.filter(call => call.body.op === 'quote').length, quotes + 1);
  assert.equal(sent(s, 'quote').body.rid, rid, 'the retry carries the same rid');
  assert.equal(s.solio.pending, null);
});

test('screen: CHANGED reads that one order again and stops the old window', async () => {
  const held = order('held');
  const s = await loadScreen({ rows: [held], reply: (path, body, rows) => {
    if (body.op === 'made') throw failure(409, 'CHANGED');
    if (body.op === 'get') return { ok: true, row: { ...structuredClone(rows[0]), rev: 9, state: 'made' } };
    return undefined;
  } });
  await s.context.adminSolioLoad();
  s.context.solioOpen('made', held.id);
  const p = s.solio.pending;
  const closed = s.closed;
  await s.context.solioSend(p, { link: 'https://drive.google.com/x', say: '', memo: '' });
  await tick();
  assert.equal(p.stale, true);
  assert.equal(s.context.solioRow(held.id).rev, 9, 'the fresh row replaced the old one');
  // 다시 읽는 동안 창은 잠기고, 읽은 뒤 옛 창을 닫고 알린다
  assert.match(s.modals.at(-1).body, /지금 상태를 다시 읽고 있어요/);
  assert.match(s.modals.at(-1).body, /<fieldset class="grants-fields" disabled>/);
  assert.equal(s.solio.pending, null);
  assert.equal(s.closed, closed + 1);
  assert.match(s.notes.at(-1), /그사이 이 주문이 바뀌었어요/);
  assert.equal(s.solio.sel, held.id);
  const count = s.calls.length;
  await s.context.solioSend(p, { link: 'https://drive.google.com/x', say: '', memo: '' });
  assert.equal(s.calls.length, count);
  // 늦게 온 옛 목록은 새 줄을 덮지 않는다
  s.context.solioPut({ ...held, rev: 4 });
  assert.equal(s.context.solioRow(held.id).rev, 9);
});

test('screen: going to SYNK ID again saves only the board, move and number, and the window comes back after login', async () => {
  const held = order('held');
  const s = await loadScreen({ rows: [held], reply: (path, body) => body.op === 'note' ? (() => { throw failure(409, 'REAUTH_REQUIRED'); })() : undefined });
  await s.context.adminSolioLoad();
  s.context.solioOpen('note', held.id);
  const p = s.solio.pending;
  await s.context.solioSend(p, { memo: '전화번호 010-1234-5678 사장님' });
  assert.equal(p.code, 'REAUTH_REQUIRED');
  assert.match(s.modals.at(-1).body, /data-solio-action="reauth"/);
  await s.context.solioReauth(null);
  assert.deepEqual(s.assigned, ['https://id.synk.test/authorize?x=1']);
  const raw = s.storage.get('synk.admin.solio.pending');
  assert.ok(raw);
  assert.ok(!raw.includes('010-1234-5678') && !raw.includes(brief.name), 'no typed or customer text is saved');
  assert.deepEqual(Object.keys(JSON.parse(raw)).sort(), ['board', 'op', 'savedAt', 'synkUserId', 'target', 'userId', 'version']);
  // 돌아오면(새 페이지) 목록을 읽은 뒤 같은 줄로 창을 연다. 처음 띄울 때(회사 사용자 없음)의 초기화는 저장본을 지우지 않는다.
  const back = await loadScreen({ rows: [held], user: null, hub: { section: 'overview' } });
  back.storage.set('synk.admin.solio.pending', raw);
  back.context.resetAdminSolio();
  assert.ok(back.storage.has('synk.admin.solio.pending'));
  back.context.state.user = { id: 'company-admin' };
  assert.equal(back.context.adminSolioEnter(), true);
  assert.equal(back.storage.has('synk.admin.solio.pending'), false, 'read once, then gone');
  assert.equal(back.context.adminHub.section, 'solio');
  await tick();
  assert.equal(back.solio.pending.op, 'note'); assert.equal(back.solio.pending.id, held.id);
  assert.equal(back.solio.pending.values.memo, '', 'the typed memo is not restored');
  // 로그아웃(회사 사용자가 있는 동안의 초기화)은 남은 저장본을 바로 지운다
  back.storage.set('synk.admin.solio.pending', raw);
  back.context.resetAdminSolio();
  assert.equal(back.storage.has('synk.admin.solio.pending'), false);
  // 다른 계정의 저장본은 열지 않는다
  const other = await loadScreen({ rows: [held], user: { id: 'someone-else' } });
  other.storage.set('synk.admin.solio.pending', raw);
  assert.equal(other.context.adminSolioEnter(), false);
  assert.equal(other.storage.has('synk.admin.solio.pending'), false);
  // 그사이 상태가 바뀌어 그 일을 할 수 없으면 창 대신 알린다
  const savedMade = JSON.stringify({ ...JSON.parse(raw), op: 'made' });
  const moved = await loadScreen({ rows: [{ ...held, state: 'done', end: { how: 'owner', used: 1000, back: 0, gone: 0, frozen: 0, fee: 100, say: '', at: NOW } }] });
  moved.storage.set('synk.admin.solio.pending', savedMade);
  assert.equal(moved.context.adminSolioEnter(), true);
  await tick();
  assert.equal(moved.solio.pending, null);
  assert.match(moved.notes.at(-1), /상태가 바뀌었어요/);
});

test('screen: opening a window checks the 15-minute login first', async () => {
  const held = order('held');
  const s = await loadScreen({ rows: [held], status: { reauthNeeded: true } });
  await s.context.adminSolioLoad();
  s.context.solioOpen('cancel', held.id);
  await tick();
  assert.equal(s.solio.pending.code, 'REAUTH_REQUIRED');
  assert.match(s.modals.at(-1).body, /<fieldset class="grants-fields" disabled>/);
});

test('screen: the unfreeze window fills the credits to take off only on the first round', async () => {
  const first = issue('OUTSIDE', { seen: 290000, round: 0 });
  const s = await loadScreen({ issues: [first], refunds: { [PAY_A]: 90000 } });
  await s.context.adminSolioLoad();
  s.context.solioOpenMoney('unfreeze', first.id);
  assert.equal(s.solio.pending.values.less, 2000, '(290,000 - 90,000) / 100');
  assert.match(s.modals.at(-1).body, /90,000원/);
  s.solio.pending = null;
  s.solio.money.data = [{ ...first, round: 1 }];
  s.context.solioOpenMoney('unfreeze', first.id);
  assert.equal(s.solio.pending.values.less, '', 'later rounds are decided by hand');
  // 맡기기 목록을 못 읽었으면 돌려준 원을 몰라 채우지 않는다
  const blind = await loadScreen({ issues: [first], reply: (path, body) => path === '/api/admin/solio-orders' ? (() => { throw failure(500, ''); })() : undefined });
  await blind.context.adminSolioLoad();
  blind.context.solioOpenMoney('unfreeze', first.id);
  assert.equal(blind.solio.pending.values.less, '');
  // 닫기는 모두 돌려준 것을 확인해야 보낸다
  s.solio.pending = null;
  s.context.solioOpenMoney('close', first.id);
  const count = s.calls.length;
  await s.context.solioSend(s.solio.pending, { ack: false, note: '' });
  assert.equal(s.calls.length, count);
  assert.match(s.solio.pending.error, /모두 돌려준 것을 확인/);
});

test('screen: finding asks the server only for whole numbers and filters loaded rows for names and short numbers', async () => {
  const mine = order('held', { id: 'a1b2c3d4'.padEnd(32, '0') }), theirs = order('asked', { user: 'ffffffff-ffff-4fff-8fff-ffffffffffff' });
  const s = await loadScreen({ rows: [mine, theirs] });
  await s.context.adminSolioLoad();
  await s.context.solioRunFind(USER.toUpperCase());
  assert.deepEqual(lastBody(s), { op: 'list', user: USER });
  assert.deepEqual(plain(s.solio.found.ids), [mine.id]);
  assert.equal(s.solio.sel, mine.id);
  await s.context.solioRunFind(` ${theirs.id} `);
  assert.deepEqual(lastBody(s), { op: 'get', id: theirs.id });
  assert.deepEqual(plain(s.solio.found.ids), [theirs.id]);
  const count = s.calls.length;
  // 가게 이름, 계정 번호 앞자리, 목록의 짧은 번호는 불러온 줄 안에서 거르고 서버에 묻지 않는다
  await s.context.solioRunFind('달빛');
  assert.equal(s.calls.length, count);
  assert.equal(s.solio.found.kind, 'part');
  assert.deepEqual(plain(s.solio.found.ids).sort(), [mine.id, theirs.id].sort());
  await s.context.solioRunFind('FFFFFFFF');
  assert.equal(s.calls.length, count);
  assert.deepEqual(plain(s.solio.found.ids), [theirs.id]);
  assert.equal(s.solio.sel, theirs.id);
  await s.context.solioRunFind(s.context.solioShort(mine.id));
  assert.equal(s.calls.length, count);
  assert.deepEqual(plain(s.solio.found.ids), [mine.id]);
  await s.context.solioRunFind('없는 가게');
  assert.equal(s.calls.length, count);
  assert.match(s.solio.found.error, /불러온 줄에서 찾지 못했어요/);
  assert.equal(s.solio.sel, null, 'no match leaves no order open beside the empty list');
  assert.match(s.context.solioOrdersListMarkup(), /지난 줄까지 찾아요/);
  await s.context.solioRunFind('달');
  assert.equal(s.calls.length, count);
  assert.match(s.solio.found.error, /두 글자 이상/);
  // 시험의 주문 번호는 일련번호라, 시험 순서와 상관없이 만들어지지 않는 번호로 찾는다
  await s.context.solioRunFind(theirs.id);
  assert.equal(s.solio.sel, theirs.id);
  await s.context.solioRunFind('e'.repeat(32));
  assert.match(s.solio.found.error, /그 번호의 주문이 없어요/);
  assert.equal(s.solio.sel, null, 'a miss does not leave the earlier order open beside it');
  assert.match(s.context.solioOrdersListMarkup(), /모든 줄 보기/);
});

test('screen: a closed confirm window forgets itself, and a written one survives a stray backdrop click', async () => {
  const row = order('asked');
  const s = await loadScreen({ rows: [row] });
  await s.context.adminSolioLoad();
  // 공용 창이 닫히면(닫기 단추, Esc, 바탕) 확인 창 상태를 지운다
  s.context.solioOpen('quote', row.id);
  assert.ok(s.solio.pending);
  s.context.adminSolioModalClosed();
  assert.equal(s.solio.pending, null);
  // 보내는 중인 상태는 지우지 않는다
  s.context.solioOpen('quote', row.id);
  s.solio.pending.busy = true;
  s.context.adminSolioModalClosed();
  assert.ok(s.solio.pending);
  s.solio.pending.busy = false;
  // 글을 고친 확인 창은 바탕 누르기, 닫기 단추, Esc 모두 바로 닫히지 않고 버릴지 묻는다
  const actions = { innerHTML: '', querySelector: () => null };
  s.context.document.querySelector = selector => selector === '#overlay .solio-confirm' ? {} : selector === '#overlay .solio-confirm [data-solio-actions]' ? actions : null;
  const guard = s.winListeners.click[0];
  const event = target => {
    const e = { type: target === 'key' ? 'keydown' : 'click', key: 'Escape', target: target === 'key' ? null : target, stopped: false };
    e.preventDefault = () => {}; e.stopPropagation = () => {}; e.stopImmediatePropagation = () => { e.stopped = true; };
    return e;
  };
  const backdrop = { classList: { contains: name => name === 'modal-backdrop' }, closest: () => null };
  const closeButton = { classList: { contains: () => false }, closest: selector => selector === '[data-action="close-modal"]' ? {} : null };
  let e = event(backdrop); guard(e); assert.equal(e.stopped, false);
  s.solio.pending.dirty = true;
  e = event(backdrop); guard(e); assert.equal(e.stopped, true); assert.equal(s.solio.pending.asking, true);
  s.context.solioAskDone(false);
  e = event(closeButton); guard(e); assert.equal(e.stopped, true); assert.equal(s.solio.pending.asking, true);
  s.context.solioAskDone(false);
  e = event('key'); s.winListeners.keydown[0](e); assert.equal(e.stopped, true); assert.equal(s.solio.pending.asking, true);
  s.context.solioAskDone(false);
  // 보내는 중에는 닫기 단추와 Esc도 막는다
  s.solio.pending.busy = true;
  e = event(closeButton); guard(e); assert.equal(e.stopped, true);
  e = event('key'); s.winListeners.keydown[0](e); assert.equal(e.stopped, true);
});

test('screen: the right-click menu offers the account moves only for a real account, with tidy separators', async () => {
  const held = order('held'), gone = order('held', { user: 'h:' + 'e'.repeat(64), flags: ['gone'] });
  const s = await loadScreen({ rows: [held, gone], issues: [issue('CONFIG', { pay: null })] });
  await s.context.adminSolioLoad();
  const items = id => plain(s.context.solioMenuItems({ kind: 'order', id }));
  assert.deepEqual(items(held.id).map(item => item && item[0]), ['copy-id', 'copy-user', null, 'member', 'find-user', null, 'op:made', 'op:cancel', 'op:note']);
  assert.deepEqual(items(gone.id).map(item => item && item[0]), ['copy-id', null, 'op:made', 'op:cancel', 'op:note']);
  assert.deepEqual(plain(s.context.solioMenuItems({ kind: 'issue', id: ISSUE_A })).map(item => item && item[0]), ['money:done']);
});

test('screen: a SYNK login refusal turns the board into the login notice, and customer text is escaped', async () => {
  const s = await loadScreen({ reply: (path, body) => body.op === 'list' ? (() => { throw failure(403, 'SYNK_LOGIN_REQUIRED'); })() : undefined });
  await s.context.adminSolioLoad();
  assert.equal(s.solio.forbidden, true);
  assert.match(s.context.adminSolioPanelMarkup(), /data-state="forbidden"/);
  assert.equal(s.context.solioTodoCount(), 0);
  const evil = order('trouble', { brief: { ...brief, name: '<img src=x onerror=alert(1)>', avoid: '"><script>x</script>' }, notes: [{ act: 'note', at: NOW, text: '<b>메모</b>' }], made: { link: 'https://drive.google.com/x"onmouseover="alert(1)', say: '<i>말</i>', at: NOW, auto: NOW, round: 1 } });
  const t = await loadScreen({ rows: [evil] });
  await t.context.adminSolioLoad();
  t.solio.sel = evil.id;
  const markup = t.context.adminSolioPanelMarkup();
  assert.ok(!markup.includes('<img src=x') && !markup.includes('<script>') && !markup.includes('<b>메모') && !markup.includes('<i>말'));
  assert.ok(markup.includes('&lt;img src=x onerror=alert(1)&gt;'));
  assert.ok(!markup.includes('"onmouseover="'), 'a quote inside the link never breaks out of the attribute');
});

test('the screen numbers and rules match the server', async () => {
  const s = await loadScreen();
  const billing = await readFile(new URL('solio-billing.mjs', here), 'utf8');
  const payId = billing.match(/const PAY_ID = \/(.+)\/;/);
  assert.ok(payId, 'solio-billing.mjs keeps PAY_ID');
  assert.equal(s.screen.payId.source, payId[1]);
  const { SOLIO_ORDERS } = await import(new URL('solio-plans.mjs', here));
  assert.ok(SOLIO_ORDERS, 'solio-plans.mjs exports SOLIO_ORDERS');
  for (const kind of Object.keys(SOLIO_ORDERS.kinds)) {
    const server = SOLIO_ORDERS.kinds[kind], screen = s.screen.kinds[kind];
    assert.ok(screen, kind);
    assert.deepEqual([screen.n, screen.days, screen.fixes, screen.gets], [server.n, server.days, server.fixes, server.gets], kind);
  }
  assert.deepEqual(Object.keys(plain(s.screen.kinds)).sort(), Object.keys(SOLIO_ORDERS.kinds).sort());
  const L = s.screen.limits;
  assert.deepEqual([L.min, L.max, L.daysMax, L.fixesMax, L.text, L.memo, L.autoDays, L.quoteDays], [SOLIO_ORDERS.min, SOLIO_ORDERS.max, SOLIO_ORDERS.daysMax, SOLIO_ORDERS.fixesMax, SOLIO_ORDERS.text, SOLIO_ORDERS.memo, SOLIO_ORDERS.autoDays, SOLIO_ORDERS.quoteDays]);
  assert.deepEqual(plain(s.screen.hosts), [...SOLIO_ORDERS.hosts]);
});

test('the screen files are linked from the page in order and served by the company server', async () => {
  const html = await readFile(new URL('public/index.html', here), 'utf8');
  assert.ok(html.includes('<link rel="stylesheet" href="/admin-solio.css">'));
  assert.ok(html.includes('<script src="/admin-solio.js"></script>'));
  assert.ok(html.indexOf('/admin-solio.js') > html.indexOf('/admin-community.js') && html.indexOf('/admin-solio.js') < html.indexOf('/app.js'));
  const server = await readFile(new URL('server.mjs', here), 'utf8');
  assert.ok(server.includes("'/admin-solio.js':['public/admin-solio.js','text/javascript; charset=utf-8']"), 'server.mjs serves /admin-solio.js');
  assert.ok(server.includes("'/admin-solio.css':['public/admin-solio.css','text/css; charset=utf-8']"), 'server.mjs serves /admin-solio.css');
  const hub = await readFile(new URL('public/admin-hub.js', here), 'utf8');
  assert.match(hub, /\['solio', '솔리오'\]/);
  assert.match(hub, /adminSolioMount\(panel\)/);
  const workspace = await readFile(new URL('public/admin-workspace.js', here), 'utf8');
  assert.match(workspace, /resetAdminSolio\(\)/);
  assert.match(workspace, /adminSolioEnter\(\)/);
});

// 계약 시험: 화면을 가짜 답이 아니라 실제 주문 모듈(solio-orders.mjs)과 지갑에 물린다. 관리 길은 server.mjs처럼 admin()의 답을
// 404, 400, 503, 409로 나눠 돌려주고, 사장님 동작은 손님 입구(handler)로 보낸다. 할인은 이 시험에서 쓰지 않는다.
const DAY = 86400000;
function contract(t) {
  const dir = mkdtempSync(join(tmpdir(), 'solio-admin-contract-')), store = new Store(dir);
  t.after(() => { store.close(); rmSync(dir, { recursive: true, force: true }); });
  const clock = { at: atHour('2027-01-31', 12) }, now = () => clock.at;
  const credits = createSolioCredits({ store, now, mode: 'TEST' });
  const orders = createSolioOrders({ store, credits, now,
    billing: { sellable: () => true, discountLeft: () => 0, useDiscount: () => null, undoDiscount: () => {} },
    identity: async req => req.user, body: async req => req.input, clientAddress: req => req.user,
    send: (res, http, data) => Object.assign(res, { http, data }) });
  let seq = 0;
  const owner = async input => {
    const res = {}, req = { method: 'POST', headers: { 'content-type': 'application/json' }, input: { ...input, rid: 'owner-request-' + (++seq) }, user: USER };
    assert.equal(await orders(req, res, new URL(SOLIO_ORDERS_PATH, 'https://company.example.test')), true);
    assert.equal(res.http, 200, JSON.stringify(res.data?.error));
    return res.data.order;
  };
  const mine = id => orders.status(USER).orders.find(row => row.id === id);
  const server = id => orders.admin({ op: 'get', id }, 'contract-check').row;
  const reply = async (path, body) => {
    if (path === '/api/admin/solio-money') return body.op === 'list' ? { ok: true, issues: [] } : { ok: true };
    const result = orders.admin(plain(body), 'company-admin');
    if (result.ok) return result;
    throw failure({ NOT_FOUND: 404, INVALID_INPUT: 400, TEMPORARY_UNAVAILABLE: 503 }[result.code] || 409, result.code);
  };
  return { store, credits, orders, owner, mine, server, reply, clock };
}

test('contract: the screen drives the real orders module from a new request to a refund record', async t => {
  const c = contract(t);
  assert.deepEqual(c.credits.give(USER, { id: PAY_A, kind: 'bought', n: 5000, until: c.clock.at + 365 * DAY, pay: PAY_A }), { ok: true, again: false });
  const s = await loadScreen({ reply: c.reply });
  const drive = async (op, id, values) => {
    s.solio.pending = null;
    s.context.solioOpen(op, id);
    const p = s.solio.pending;
    assert.ok(p, `${op} opens for a ${c.server(id).state} row`);
    await s.context.solioSend(p, values);
    await tick();
    return p;
  };
  const take = async id => { const v = c.mine(id); return c.owner({ op: 'take', id, rev: v.rev, n: v.offer.n, due: v.offer.due }); };

  // 새 의뢰가 목록에 서고(요청서는 풀려서 온다), 화면의 견적이 서버를 견적 보냄으로 바꾼다
  const first = await c.owner({ op: 'ask', kind: 'photo', brief });
  await s.context.adminSolioLoad();
  assert.deepEqual(plain(s.context.solioVisibleRows().map(row => [row.id, row.state])), [[first.id, 'asked']]);
  assert.equal(s.context.solioRow(first.id).brief.name, brief.name);
  // 붙여 넣다 섞인 탭과 보이지 않는 글자는 화면이 걸러 보내고, 서버는 사장님 앱이 받는 글만 둔다
  let p = await drive('quote', first.id, { n: '1000', days: '3', fixes: '2', gets: '제품을 든\u200b 사진 5장', say: '로고 파일을\t보내 주세요', memo: '첫 손님' });
  assert.equal(p.error, '');
  assert.equal(c.server(first.id).state, 'quoted');
  assert.deepEqual([c.mine(first.id).quote.gets, c.mine(first.id).quote.say], ['제품을 든 사진 5장', '로고 파일을 보내 주세요']);
  assert.equal(c.server(first.id).notes[0].text, '첫 손님');

  // 사장님이 맡기면 잡은 결제가 보이고, 화면이 결과물을 넘긴다
  assert.equal((await take(first.id)).state, 'held');
  await s.context.adminSolioLoad();
  assert.deepEqual(plain(s.context.solioRow(first.id).lots), [{ pay: PAY_A, n: 1000, frozen: false, closed: false }]);
  assert.deepEqual([...s.context.solioActions(s.context.solioRow(first.id))].sort(), ['cancel', 'made', 'note']);
  p = await drive('made', first.id, { link: 'https://drive.google.com/file/d/x/view', say: '확인해 주세요', memo: '' });
  assert.equal(p.error, '');
  assert.equal(c.server(first.id).state, 'made');

  // 수정을 청하면 일부 돌려주기가 열리고, 다시 넘긴 뒤 사장님 확인으로 끝난다
  let v = c.mine(first.id);
  await c.owner({ op: 'trouble', id: first.id, rev: v.rev, why: 'fix' });
  await s.context.adminSolioLoad();
  assert.equal(s.context.solioCanPart(s.context.solioRow(first.id)).ok, true);
  p = await drive('made', first.id, { link: 'https://docs.google.com/document/d/y/edit', say: '', memo: '' });
  assert.equal(p.error, '');
  assert.equal(c.server(first.id).made.round, 2);
  v = c.mine(first.id);
  assert.equal((await c.owner({ op: 'confirm', id: first.id, rev: v.rev })).state, 'done');

  // 끝난 줄은 쓴 몫의 결제로 돌려준 것을 적고, 수수료는 원 단위다
  await s.context.adminSolioLoad();
  const done = s.context.solioRow(first.id);
  assert.equal(done.end.fee, 10000);
  assert.deepEqual(plain(s.context.solioRefundPays(done)), [PAY_A]);
  p = await drive('refund', first.id, { pay: PAY_A, won: '30000', memo: '' });
  assert.equal(p.error, '');
  assert.deepEqual(plain(c.server(first.id).refunds.map(r => [r.pay, r.won])), [[PAY_A, 30000]]);
  await s.context.adminSolioLoad();
  assert.equal(s.solio.orders.data.refunds[PAY_A], 30000, 'the money board reads what was already given back');

  // 견적 전에 사장님이 거두면 화면의 옛 줄은 서버 답으로 잠기고, 그 줄을 다시 읽는다
  const second = await c.owner({ op: 'ask', kind: 's15', brief });
  await s.context.adminSolioLoad();
  v = c.mine(second.id);
  await c.owner({ op: 'withdraw', id: second.id, rev: v.rev });
  p = await drive('quote', second.id, { n: '2900', days: '10', fixes: '2', gets: '15초 세로 영상 한 편', say: '', memo: '' });
  assert.deepEqual([p.code, p.stale], ['STOPPED', true]);
  await tick();
  assert.equal(s.context.solioRow(second.id).state, 'stopped');

  // 만드는 중에 모두 돌려주는 취소는 지갑을 돌려 놓는다
  const third = await c.owner({ op: 'ask', kind: 'photo', brief });
  await s.context.adminSolioLoad();
  await drive('quote', third.id, { n: '1500', days: '5', fixes: '1', gets: '사진 5장', say: '', memo: '' });
  await take(third.id);
  assert.deepEqual([c.credits.view(USER).left, c.credits.view(USER).held], [2500, 1500]);
  await s.context.adminSolioLoad();
  p = await drive('cancel', third.id, { whole: true, memo: '사장님 요청으로 취소' });
  assert.equal(p.error, '');
  assert.deepEqual([c.server(third.id).state, c.server(third.id).end.how, c.server(third.id).end.back], ['stopped', 'cancel', 1500]);
  assert.deepEqual([c.credits.view(USER).left, c.credits.view(USER).held], [4000, 0]);

  // 지갑 잡기를 잃은 줄은 어긋남으로 맨 앞에 서고, 화면은 메모를 남겨 닫기만 한다
  const fourth = await c.owner({ op: 'ask', kind: 'photo', brief });
  await s.context.adminSolioLoad();
  await drive('quote', fourth.id, { n: '1000', days: '3', fixes: '0', gets: '사진 5장', say: '', memo: '' });
  await take(fourth.id);
  const wallet = c.store.get('solioCredits', USER);
  wallet.holds = wallet.holds.filter(hold => hold.id !== 'o:' + fourth.id);
  c.store.put('solioCredits', USER, wallet);
  await s.context.adminSolioLoad();
  const broken = s.context.solioRow(fourth.id);
  assert.ok(broken.flags.includes('broken'));
  assert.deepEqual([...s.context.solioActions(broken)].sort(), ['force', 'note']);
  assert.equal(s.context.solioVisibleRows()[0].id, fourth.id);
  p = await drive('force', fourth.id, { memo: '지갑 잡기가 없어 닫음' });
  assert.equal(p.error, '');
  assert.equal(c.server(fourth.id).end.how, 'force');
});

test('contract: every result link the screen lets through, the server takes too', async t => {
  const c = contract(t);
  const asked = await c.owner({ op: 'ask', kind: 'photo', brief });
  const s = await loadScreen();
  const common = ['https://drive.google.com/file/d/abc/view', 'https://docs.google.com/document/d/x/edit?usp=sharing', 'https://workspace.synk.im/s/abc',
    'https://synk.im/x#frag', 'https://drive.google.com', 'https://DRIVE.google.com/x', 'https://drive.google.com:443/x', ' https://drive.google.com/x '];
  const odd = ['https://drive.google.com:8443/x', 'https://drive.google.com.evil.test/x', 'https://evil.test/drive.google.com', 'http://drive.google.com/x',
    'HTTPS://drive.google.com/x', 'https://user@drive.google.com/x', 'https://@drive.google.com/x', 'https://user:pw@drive.google.com/x', 'https://drive.google.com\\x',
    'https://drive.google.com/a b', 'https://drive.google.com/x\ty', 'https:///drive.google.com/x', 'javascript:alert(1)', 'https://sub.drive.google.com/x',
    'https://drive.google.com/' + 'x'.repeat(2040), 'https://drive.google.com/a\u200bb', 'https://docs.google.com/d\u202e', 'https://drive.google.com/x\u0001'];
  let n = 0;
  for (const link of [...common, ...odd]) {
    // 관리 동작을 받을 수 없는 새 의뢰에 보내, 주소가 규칙에 맞으면 STATE, 아니면 INVALID_INPUT이 온다(줄은 바뀌지 않는다)
    const result = c.orders.admin({ op: 'made', id: asked.id, rev: asked.rev, rid: 'link-check-' + (++n), link: link.trim(), say: '' }, 'company-admin');
    const serverTakes = result.code === 'STATE', screenTakes = s.context.solioLinkProblem(link) === '';
    assert.ok(result.code === 'STATE' || result.code === 'INVALID_INPUT', `${JSON.stringify(link)} ${result.code}`);
    if (screenTakes) assert.ok(serverTakes, `the screen lets through ${JSON.stringify(link)} but the server refuses it`);
    if (common.includes(link)) assert.ok(screenTakes && serverTakes, `${JSON.stringify(link)} is an everyday link`);
  }
  assert.equal(c.server(asked.id).state, 'asked');
  assert.equal(c.server(asked.id).rev, asked.rev);
});

// 검수(solio-hand-admin-1219)에서 고친 동작들
test('review fixes: closing windows say what they close, history names stay put, and wallet words are plain', async () => {
  const held = order('held');
  const s = await loadScreen({ rows: [held], issues: [issue('OUTSIDE', { seen: 290000, round: 0 }), issue('UNKNOWN', { id: 'd4'.repeat(16) })] });
  await s.context.adminSolioLoad();
  // 창을 그냥 닫는 「닫기」와 보내는 단추가 같은 이름이 아니다
  s.context.solioOpenMoney('close', ISSUE_A);
  let body = s.modals.at(-1).body;
  assert.match(body, />얼린 크레딧 닫기<\/button>/);
  assert.equal((body.match(/>닫기<\/button>/g) || []).length, 1, 'only the plain close is called 닫기');
  s.solio.pending = null;
  // 기록 없음 닫기는 다시 조회하기 전에 돈이 나가지 않았다고 단정하지 않는다
  s.context.solioOpenMoney('missing', 'd4'.repeat(16));
  body = s.modals.at(-1).body;
  assert.ok(!body.includes('돈은 나가지 않았어요'));
  assert.match(body, /기록이 있으면 닫지 않고 알려 드려요/);
  s.solio.pending = null;
  // 관리 메모의 동작 이름은 지금 상태와 상관없이 한 가지다(일부만 돌려준 취소도 「취소」)
  const notes = s.context.solioNotesMarkup({ notes: [{ act: 'cancel', at: NOW, text: '300만 돌려줌' }, { act: 'zzz', at: NOW, text: 'x' }] });
  assert.match(notes, /<strong>취소<\/strong>/);
  assert.ok(!notes.includes('모두 돌려주고'));
  assert.match(notes, /<strong>메모<\/strong>/);
  // 지갑 낱말은 「잡아 둔 크레딧」으로 쓴다
  const lost = s.context.solioDetailMarkup(order('held', { lots: null }));
  assert.match(lost, /잡아 둔 크레딧을 찾지 못했어요/);
  assert.ok(!lost.includes('잡기'));
});

test('review fixes: an aborted or unknown write locks that row until the list is read again', async () => {
  const asked = order('asked');
  let gate = null;
  const s = await loadScreen({ rows: [asked], reply: (path, body) => {
    if (body.op === 'quote') { const err = new Error('요청이 중단됨'); err.name = 'AbortError'; throw err; }
    if (body.op === 'list' && gate) return gate.then(() => undefined);
    return undefined;
  } });
  await s.context.adminSolioLoad();
  s.context.solioOpen('quote', asked.id);
  const p = s.solio.pending;
  let release; gate = new Promise(resolve => { release = resolve; });
  await s.context.solioSend(p, { n: '1000', days: '3', fixes: '2', gets: '제품 사진', say: '', memo: '' });
  assert.equal(p.uncertain, true, 'an aborted write may still have landed');
  assert.match(s.modals.at(-1).body, /data-solio-action="refresh-close"/);
  // 창을 닫고 아직 새로 읽지 않은 목록에서 같은 줄을 다시 열어도 잠긴 창으로 열린다
  s.solio.pending = null;
  s.context.solioOpen('quote', asked.id);
  assert.equal(s.solio.pending.uncertain, true);
  assert.ok(!s.modals.at(-1).body.includes('data-solio-submit'));
  // 목록을 새로 읽고 나면 지금 상태로 다시 열 수 있다
  gate = null; release(); await tick(); await tick();
  s.solio.pending = null;
  s.context.solioOpen('quote', asked.id);
  assert.equal(s.solio.pending.uncertain, false);
});

test('review fixes: going to SYNK ID again stays put when that window was closed while waiting', async () => {
  const held = order('held'), other = order('asked');
  const s = await loadScreen({ rows: [held, other], reply: (path, body) => body.op === 'note' ? (() => { throw failure(409, 'REAUTH_REQUIRED'); })() : undefined });
  await s.context.adminSolioLoad();
  s.context.solioOpen('note', held.id);
  await s.context.solioSend(s.solio.pending, { memo: '메모' });
  assert.equal(s.solio.pending.code, 'REAUTH_REQUIRED');
  let answer; const waiting = new Promise(resolve => { answer = resolve; });
  s.context.fetch = async path => path === '/api/synk-id/start' ? waiting : { ok: true, json: async () => ({ reauthNeeded: false }) };
  const going = s.context.solioReauth(null);
  // 기다리는 사이 창을 닫고 다른 주문의 창을 연다
  s.solio.pending = null;
  s.context.solioOpen('quote', other.id);
  answer({ ok: true, json: async () => ({ authorizationUrl: 'https://id.synk.test/authorize?x=1' }) });
  await going;
  assert.deepEqual(s.assigned, [], 'it does not leave the window that is open now');
  assert.equal(s.storage.has('synk.admin.solio.pending'), false, 'the closed window is not restored later');
  assert.equal(s.solio.pending.id, other.id);
  // 연결이 끊긴 채 누르면 창은 그대로 두고 우리말로 알린다. 다음에 저절로 열릴 저장본도 남기지 않는다
  s.context.fetch = async () => { throw new TypeError('Failed to fetch'); };
  await s.context.solioReauth(null);
  assert.equal(s.solio.pending.error, '서버에 닿지 못했어요. 연결을 확인한 뒤 다시 해 주세요.');
  assert.deepEqual([s.assigned.length, s.storage.has('synk.admin.solio.pending'), s.solio.pending.id], [0, false, other.id]);
});

test('review fixes: after login, a money board that could not be read does not say the row was handled', async () => {
  const first = issue('OUTSIDE', { seen: 290000, round: 0 });
  let fail = true;
  const s = await loadScreen({ issues: [first], user: null, hub: { section: 'overview' },
    reply: (path, body) => path === '/api/admin/solio-money' && body.op === 'list' && fail ? (() => { throw failure(500, ''); })() : undefined });
  s.storage.set('synk.admin.solio.pending', JSON.stringify({ version: 1, userId: 'company-admin', synkUserId: ADMIN_SYNK, savedAt: Date.now(), board: 'money', op: 'unfreeze', target: first.id }));
  s.context.state.user = { id: 'company-admin' };
  assert.equal(s.context.adminSolioEnter(), true);
  await tick(); await tick();
  assert.equal(s.solio.pending, null);
  assert.ok(!s.notes.some(text => /이미 처리됐어요/.test(text)), 'it does not claim the row was handled');
  assert.match(s.notes.at(-1), /결제 확인 목록을 읽지 못해/);
  // 다시 읽어 성공하면 그 창을 연다
  fail = false;
  await s.context.adminSolioLoad();
  await tick();
  assert.equal(s.solio.pending?.op, 'unfreeze');
  assert.equal(s.solio.pending?.id, first.id);
});

test('review fixes: the unfreeze window waits for the refund total that is being read again', async () => {
  const first = issue('OUTSIDE', { seen: 1000000, round: 0 });
  const done = order('done');
  const refunds = {};
  let gate = null;
  const s = await loadScreen({ rows: [done], issues: [first], refunds,
    reply: (path, body) => path === '/api/admin/solio-orders' && body.op === 'list' && gate ? gate.then(() => undefined) : undefined });
  await s.context.adminSolioLoad();
  s.context.solioOpen('refund', done.id);
  let release; gate = new Promise(resolve => { release = resolve; });
  await s.context.solioSend(s.solio.pending, { pay: PAY_A, won: '10000', memo: '' });
  // 다시 읽기 전에도 그 결제의 돌려준 원 합을 늘려 둔다
  assert.equal(s.solio.orders.data.refunds[PAY_A], 10000);
  // 맡기기 목록을 다시 읽는 동안 연 풀기 창은 뺄 크레딧을 비워 두고, 다 읽으면 새 합으로 채운다
  s.context.solioOpenMoney('unfreeze', first.id);
  const p = s.solio.pending;
  assert.equal(p.values.less, '');
  assert.match(s.modals.at(-1).body, /맡기기 목록을 다시 읽는 중이에요/);
  refunds[PAY_A] = 10000; gate = null; release(); await tick(); await tick();
  assert.equal(s.solio.pending, p);
  assert.equal(p.values.less, 9900, '(1,000,000 - 10,000) / 100');
  assert.match(s.modals.at(-1).body, /10,000원/);
});

test('review fixes: refunds pick one of that order\'s payments, links pasted with a mark read clean, and the focus keeps the very button', async () => {
  const done = order('done', { lots: [lot(PAY_A, 600), lot(PAY_B, 400)] }), held = order('held');
  const s = await loadScreen({ rows: [done, held] });
  await s.context.adminSolioLoad();
  s.context.solioOpen('refund', done.id);
  const p = s.solio.pending;
  assert.match(s.modals.at(-1).body, /<select name="pay" required/);
  assert.match(s.modals.at(-1).body, /결제를 골라 주세요/);
  const count = s.calls.length;
  await s.context.solioSend(p, { pay: 'sc-' + 'f0'.repeat(16) + '-1', won: '100', memo: '' });
  assert.equal(s.calls.length, count, 'another order\'s payment is not sent');
  assert.match(p.error, /이 일에 잡았던 결제/);
  // 더 적을 원이 남지 않은 주문에는 돌려준 것 적기가 없다
  const full = order('done', { refunds: [{ pay: PAY_A, won: 100000, at: NOW }] });
  assert.ok(!s.context.solioActions(full).includes('refund'));
  s.solio.pending = null;
  // 붙여 넣을 때 앞에 섞인 글자(U+FEFF)가 있어도 요약이 멈추지 않고, 보내는 주소는 걷은 주소다
  const mark = String.fromCharCode(0xfeff);
  s.context.solioOpen('made', held.id);
  const made = s.solio.pending;
  assert.match(s.context.solioSummaryMarkup(made, { link: mark + 'https://drive.google.com/a' }), /<strong>drive\.google\.com<\/strong>/);
  await s.context.solioSend(made, { link: mark + 'https://drive.google.com/a', say: '', memo: '' });
  assert.equal(sent(s, 'made').body.link, 'https://drive.google.com/a');
  // 「이 결제로 잡은 일」처럼 같은 동작의 단추가 여럿이면 초점 기억에 그 번호까지 남긴다
  s.context.document.activeElement = { dataset: { solioAction: 'go-order', id: done.id }, closest: sel => sel === '[data-solio-detail]' ? {} : null, matches: () => false };
  assert.deepEqual(plain(s.context.solioFocusKeep({ contains: () => true })), { detail: true, pick: `[data-solio-action="go-order"][data-id="${done.id}"]` });
});

test('review fixes: a window with typed words asks before it closes', async () => {
  const held = order('held');
  const s = await loadScreen({ rows: [held] });
  await s.context.adminSolioLoad();
  const actions = { innerHTML: '', querySelector: () => null };
  s.context.document.querySelector = sel => sel === '#overlay .solio-confirm' ? {} : sel === '#overlay .solio-confirm [data-solio-actions]' ? actions : null;
  const event = (type, extra = {}) => ({ type, target: { classList: { contains: () => false }, closest: () => null }, stopped: 0, preventDefault() { this.stopped++; }, stopImmediatePropagation() {}, stopPropagation() {}, ...extra });
  s.context.solioOpen('note', held.id);
  const p = s.solio.pending;
  // 글을 고치지 않았으면 묻지 않는다
  let e = event('keydown', { key: 'Escape' });
  s.context.solioGuardClose(e);
  assert.equal(e.stopped, 0);
  p.dirty = true;
  e = event('keydown', { key: 'Escape' });
  s.context.solioGuardClose(e);
  assert.equal(e.stopped, 1);
  assert.equal(p.asking, true);
  assert.match(actions.innerHTML, /적던 글을 버리고 닫을까요/);
  // 묻는 동안 Esc는 「계속 쓰기」
  s.context.solioGuardClose(event('keydown', { key: 'Escape' }));
  assert.equal(p.asking, false);
  assert.match(actions.innerHTML, /data-solio-submit/);
  // 닫기 단추도 묻고, 「버리고 닫기」로만 닫힌다
  e = event('click', { target: { classList: { contains: () => false }, closest: sel => sel === '[data-action="close-modal"]' ? {} : null } });
  s.context.solioGuardClose(e);
  assert.equal(e.stopped, 1);
  assert.equal(p.asking, true);
  const closed = s.closed;
  s.context.solioAskDone(true);
  assert.equal(s.closed, closed + 1);
  assert.equal(p.dirty, false);
  // 묻는 동안에는 보내지 않는다
  p.asking = true;
  const count = s.calls.length;
  await s.context.solioSubmit({ elements: null, querySelector: () => null });
  assert.equal(s.calls.length, count);
});

test('review fixes: the sale setting reads in plain words and the quote fields name what SYNK hands over', async () => {
  const asked = order('asked');
  const s = await loadScreen({ rows: [asked] });
  await s.context.adminSolioLoad();
  // 서버의 판매 설정 값(TEST, LIVE)은 우리말 이름으로 보인다
  s.solio.orders.data.mode = 'TEST';
  assert.equal(s.context.solioModeText(), '판매 설정 시험 결제');
  s.solio.orders.data.mode = 'LIVE';
  assert.equal(s.context.solioModeText(), '판매 설정 실제 결제');
  s.solio.orders.data.mode = null;
  assert.equal(s.context.solioModeText(), '판매 설정 없음');
  assert.match(s.context.solioDetailMarkup(order('held', { mode: 'TEST' })), /<dt>판매 설정<\/dt><dd>시험 결제<\/dd>/);
  // 견적 창은 목록의 「받을 날」(날짜)과 다른 이름으로 기간을 받고, 넘길 것을 한 이름으로 부른다
  s.context.solioOpen('quote', asked.id);
  const body = s.modals.at(-1).body;
  assert.match(body, /<span>기간 <small>맡긴 날부터 며칠<\/small><\/span>/);
  assert.match(body, /<span>넘길 것 <small>사장님 앱에는 「받으실 것」으로 보여요<\/small><\/span>/);
  assert.match(body, /<small>넘길 것처럼 사장님 앱에 보여요<\/small>/);
  assert.ok(!body.includes('받을 날') && !body.includes('받을 자료'));
  await s.context.solioSend(s.solio.pending, { n: '1000', days: '0', fixes: '2', gets: '사진', say: '', memo: '' });
  assert.match(s.solio.pending.error, /^기간은 1일부터/);
});

test('review fixes: refunds stay within what each payment paid for, the same sum as the server', async () => {
  const done = order('done', { lots: [lot(PAY_A, 600), lot(PAY_B, 400)], refunds: [{ pay: PAY_B, won: 40000, at: NOW }] });
  const s = await loadScreen({ rows: [done] });
  await s.context.adminSolioLoad();
  assert.equal(s.context.solioRefundRoom(done), 60000);
  assert.equal(s.context.solioRefundRoom(done, PAY_A), 60000);
  assert.equal(s.context.solioRefundRoom(done, PAY_B), 0);
  assert.deepEqual(plain(s.context.solioRefundPays(done)), [PAY_A], 'a payment with nothing left is not offered');
  s.context.solioOpen('refund', done.id);
  const body = s.modals.at(-1).body;
  assert.match(body, /\(60,000원까지\)<\/option>/);
  assert.ok(!body.includes(PAY_B));
  const p = s.solio.pending, count = s.calls.length;
  await s.context.solioSend(p, { pay: PAY_A, won: '60001', memo: '' });
  assert.equal(s.calls.length, count);
  assert.match(p.error, /이 결제로 더 적을 수 있는 원은 60,000원까지예요/);
});

test('review fixes: the running summary stays empty until the numbers are ones the server takes', async () => {
  const asked = order('asked'), trouble = order('trouble'), done = order('done');
  const outside = issue('OUTSIDE', { seen: 290000, round: 1 });
  const s = await loadScreen({ rows: [asked, trouble, done], issues: [outside] });
  await s.context.adminSolioLoad();
  const text = (op, id, values, money = false) => {
    s.solio.pending = null;
    if (money) s.context.solioOpenMoney(op, id); else s.context.solioOpen(op, id);
    const p = s.solio.pending;
    return s.context.solioSummaryMarkup(p, { ...p.values, ...values });
  };
  // 빈칸은 0이 아니다
  assert.equal(text('cancel', trouble.id, { whole: false, back: '' }), '');
  assert.equal(text('refund', done.id, { won: '' }), '');
  assert.equal(text('unfreeze', outside.id, {}, true), '', 'a second unfreeze starts with an empty number');
  assert.equal(text('quote', asked.id, { fixes: '' }), '');
  // 서버가 받지 않는 수로는 그렇게 된다고 적지 않는다
  assert.equal(text('cancel', trouble.id, { whole: false, back: '1000' }), '');
  assert.equal(text('refund', done.id, { won: '100001' }), '');
  assert.equal(text('quote', asked.id, { n: '999' }), '');
  // 받는 수면 적는다(0을 빼는 풀기는 받는 수다)
  assert.match(text('cancel', trouble.id, { whole: false, back: '400' }), /400크레딧.*600크레딧/);
  assert.match(text('refund', done.id, { won: '100000' }), /100,000원/);
  assert.match(text('unfreeze', outside.id, { less: '0' }, true), /0크레딧/);
  assert.match(text('quote', asked.id, {}), /1,000크레딧/);
});

test('review fixes: a find with several rows shows the list first, and reading it again leaves the open row alone', async () => {
  const a = order('held'), b = order('asked', { brief: { ...brief, name: '달빛 책방' } }), c = order('asked', { user: 'ffffffff-ffff-4fff-8fff-ffffffffffff', brief: { ...brief, name: '바람 서점' } });
  const s = await loadScreen({ rows: [a, b, c] });
  await s.context.adminSolioLoad();
  // 고른 줄이 없으면 여럿을 찾아도 첫 줄을 저절로 열지 않는다
  await s.context.solioRunFind('달빛');
  assert.equal(s.solio.found.ids.length, 2);
  assert.equal(s.solio.sel, null);
  await s.context.solioRunFind(USER);
  assert.equal(s.solio.found.ids.length, 2);
  assert.equal(s.solio.sel, null);
  // 넓은 창에서는 보던 줄이 찾은 줄 안에 있으면 그대로 둔다
  s.context.solioSelect(a.id);
  await s.context.solioRunFind(USER);
  assert.equal(s.solio.sel, a.id);
  // 좁은 창(목록이 자세히에 가린 동안)에서는 찾은 목록부터 보이고 초점도 목록으로 간다
  const focused = [];
  const list = { offsetParent: null }, first = { focus: () => focused.push('row') };
  s.context.document.querySelector = selector => /data-solio-list\]/.test(selector) ? list : /data-solio-row\]\[tabindex/.test(selector) ? first : null;
  await s.context.solioRunFind(USER);
  assert.equal(s.solio.sel, null);
  assert.deepEqual(focused, ['row']);
  // 그 목록에서 연 줄은 목록을 다시 읽어도(쓰기 뒤, 창으로 돌아왔을 때) 닫지 않는다
  s.context.solioSelect(b.id);
  await s.context.adminSolioLoad();
  assert.equal(s.solio.sel, b.id);
  assert.deepEqual(focused, ['row']);
  // 하나만 찾으면 그 줄을 연다
  await s.context.solioRunFind('바람');
  assert.equal(s.solio.sel, c.id);
});

test('review fixes: crossing from one board to the other always lands on something that takes focus', async () => {
  const open = order('held', { lots: [lot(PAY_A, 1000)] }), done = order('done'), other = order('asked', { brief: { ...brief, name: '바람 서점' } });
  const s = await loadScreen({ rows: [open, done, other], issues: [issue('OUTSIDE', { seen: 290000, round: 0 })] });
  await s.context.adminSolioLoad();
  const asked = [];
  s.context.document.querySelector = selector => { asked.push(selector); return null; };
  s.context.solioGoPay(PAY_A);
  assert.equal(s.solio.issue, ISSUE_A);
  assert.match(asked.at(-1), /data-solio-detail\] h3/);
  s.context.solioGoPay(PAY_B);
  assert.equal(s.solio.issue, null);
  assert.match(asked.at(-1), /clear-pay/, 'with no open row the way back takes the focus');
  // 앞서 찾은 줄에 없는 주문으로 건너가면 찾기를 풀고 그 주문이 보이는 목록을 세운다
  await s.context.solioRunFind('바람');
  s.context.solioGoOrder(done.id);
  assert.equal(s.solio.view, 'orders');
  assert.equal(s.solio.found, null);
  assert.equal(s.solio.q, '');
  assert.equal(s.solio.filter, 'ended');
  assert.ok(s.context.solioVisibleRows().some(row => row.id === done.id));
  assert.equal(s.solio.sel, done.id);
});

test('review fixes: after login an ended order comes back with a list that shows it', async () => {
  const done = order('done'), old = order('done'), open = order('asked');
  const back = async target => {
    const s = await loadScreen({ rows: [done, open, old], user: null, hub: { section: 'overview' },
      // 오래전에 끝난 일은 목록에 없고 하나씩만 읽힌다
      reply: (path, body) => path === '/api/admin/solio-orders' && body.op === 'list' ? { ok: true, mode: 'test', rows: structuredClone([done, open]), refunds: {} } : undefined });
    s.storage.set('synk.admin.solio.pending', JSON.stringify({ version: 1, userId: 'company-admin', synkUserId: ADMIN_SYNK, savedAt: Date.now(), board: 'orders', op: 'refund', target }));
    s.context.state.user = { id: 'company-admin' };
    assert.equal(s.context.adminSolioEnter(), true);
    await tick(); await tick(); await tick();
    assert.equal(s.solio.pending?.op, 'refund');
    assert.equal(s.solio.pending?.id, target);
    assert.equal(s.solio.sel, target);
    assert.ok(s.context.solioVisibleRows().some(row => row.id === target), 'the row stands in the list behind the window');
    return s;
  };
  const near = await back(done.id);
  assert.equal(near.solio.filter, 'ended');
  assert.equal(near.solio.found, null);
  const far = await back(old.id);
  assert.deepEqual(plain(far.solio.found.ids), [old.id]);
});

test('review fixes: a shortened payment number shows its tail, and the last resort button says what it does', async () => {
  const pay = 'sc-' + '34'.repeat(16) + '-1';
  const s = await loadScreen({ rows: [order('held', { lots: [lot(pay, 1000)] })], issues: [issue('OUTSIDE', { pay, seen: 290000, round: 0 })] });
  await s.context.adminSolioLoad();
  assert.equal(s.context.solioPayShort(pay), 'sc-34343434…3434-1');
  assert.equal(s.context.solioPayShort(''), '');
  const list = s.context.solioMoneyListMarkup();
  assert.match(list, /sc-34343434…3434-1/);
  assert.ok(list.includes(`title="${pay}"`), 'the whole number is one hover away');
  assert.match(s.context.solioLotsMarkup(s.context.solioRow(s.rows[0].id)), /sc-34343434…3434-1/);
  const detail = s.context.solioIssueMarkup(s.context.solioIssue(ISSUE_A));
  assert.match(detail, />처리 끝내기</);
  assert.match(detail, /얼린 크레딧이 없는 결제의 줄은 「처리 끝내기」로 닫아요/);
  assert.doesNotMatch(await readFile(new URL('public/admin-solio.js', here), 'utf8'), /「처리함」/);
});

test('final review: a payment line of another sale setting offers no move, only its numbers to copy', async () => {
  const s = await loadScreen({ issues: [issue('OUTSIDE', { mode: 'live', seen: 290000, round: 0 })] });
  await s.context.adminSolioLoad();
  const other = s.context.solioIssue(ISSUE_A);
  assert.deepEqual(plain(s.context.solioIssueActions(other)), []);
  const detail = s.context.solioIssueMarkup(other);
  assert.match(detail, /그 설정으로 띄운 서버에서 처리해요/);
  assert.doesNotMatch(detail, /data-solio-money|aria-label="할 일"/);
  assert.match(detail, /data-solio-action="copy"/);
  s.context.solioOpenMoney('unfreeze', ISSUE_A);
  assert.equal(s.modals.length, 0);
  // 맡기기 목록을 읽지 못한 동안에도 같다. 지금 판매 설정의 줄은 그때도 처리할 수 있다
  const blind = await loadScreen({ issues: [issue('OUTSIDE', { mode: 'live', seen: 290000, round: 0 }), issue('CONFIG', { id: 'd4'.repeat(16) })],
    reply: path => { if (path === '/api/admin/solio-orders') throw failure(500, ''); } });
  await blind.context.adminSolioLoad();
  assert.equal(blind.solio.orders.data, null);
  assert.deepEqual(plain(blind.context.solioIssueActions(blind.context.solioIssue(ISSUE_A))), []);
  assert.deepEqual(plain(blind.context.solioIssueActions(blind.context.solioIssue('d4'.repeat(16)))), ['done']);
  assert.equal(s.calls.some(call => call.body.op === 'unfreeze'), false);
});

test('final review: rows found by a number stay while they are read again, and a lost answer does not clear them', async () => {
  const a = order('held'), b = order('asked');
  let mode = 'ok', release = null;
  const s = await loadScreen({ rows: [a, b], reply: async (path, body) => {
    if (body.op !== 'list' || !body.user) return undefined;
    if (mode === 'wait') await new Promise(resolve => { release = resolve; });
    if (mode === 'lost') throw new TypeError('Failed to fetch');
    if (mode === 'gone') throw failure(404, 'NOT_FOUND');
    return undefined;
  } });
  await s.context.adminSolioLoad();
  mode = 'lost';
  await s.context.solioRunFind(USER);
  assert.deepEqual(plain(s.solio.found.ids), []);
  assert.match(s.context.solioOrdersListMarkup(), /잠시 뒤 「찾기」를 다시 누르거나/, 'a lost answer does not blame the number');
  mode = 'ok';
  await s.context.solioRunFind(USER);
  s.context.solioSelect(a.id);
  mode = 'wait';
  const again = s.context.adminSolioLoad();
  await tick();
  assert.equal(s.solio.found.busy, true);
  assert.match(s.context.solioOrdersListMarkup(), new RegExp('data-solio-row="' + a.id));
  assert.doesNotMatch(s.context.solioFiltersMarkup(), /찾는 중이에요/);
  release();
  await again;
  mode = 'lost';
  await s.context.adminSolioLoad();
  assert.deepEqual([s.solio.found.ids.length, s.solio.sel], [2, a.id]);
  assert.match(s.context.solioFiltersMarkup(), /서버에 닿지 못했어요/);
  assert.doesNotMatch(s.context.solioFiltersMarkup(), /Failed to fetch/);
  assert.match(s.context.solioOrdersListMarkup(), new RegExp('data-solio-row="' + b.id));
  mode = 'gone';
  await s.context.adminSolioLoad();
  assert.deepEqual([s.solio.found.ids.length, s.solio.sel], [0, null]);
  assert.match(s.context.solioOrdersListMarkup(), /번호를 고쳐 다시 찾거나/);
});

test('final review: coming back to the window reads again only while this board is the one on screen', async () => {
  const s = await loadScreen({ rows: [order('asked')] });
  await s.context.adminSolioLoad();
  const before = s.calls.length, focus = () => s.winListeners.focus.forEach(fn => fn());
  s.solio.orders.at = s.solio.money.at = Date.now() - 2 * 60000;
  s.context.state.tab = 'messenger';
  focus();
  await tick();
  assert.equal(s.calls.length, before, 'another tab of the workspace is on screen');
  s.context.state.tab = 'admin';
  focus();
  await tick();
  assert.equal(s.calls.length, before + 2);
});

test('final review: the refresh of a refused board asks once more, and the login notice has none', async () => {
  let refuse = true;
  const s = await loadScreen({ rows: [order('asked')], reply: () => { if (refuse) throw failure(403, 'FORBIDDEN', '관리자만 볼 수 있어요.'); } });
  await s.context.adminSolioLoad();
  assert.equal(s.solio.forbidden, true);
  const markup = s.context.adminSolioPanelMarkup();
  assert.match(markup, /관리자만 볼 수 있어요/);
  assert.match(markup, /data-solio-action="refresh"/);
  await s.context.adminSolioRefresh();
  assert.equal(s.solio.forbidden, true, 'still refused, so the notice stands again');
  refuse = false;
  await s.context.adminSolioRefresh();
  assert.equal(s.solio.forbidden, false);
  assert.equal(s.solio.orders.data.ids.length, 1);
  s.context.state.synkUserId = '';
  assert.doesNotMatch(s.context.adminSolioPanelMarkup(), /data-solio-action="refresh"/);
});

test('final review: the menu key does not stack the browser menu on ours', async () => {
  const s = await loadScreen({ rows: [order('asked')] });
  const inside = {}, fire = target => { let stopped = false; s.listeners.contextmenu.forEach(fn => fn({ target, preventDefault() { stopped = true; } })); return stopped; };
  assert.equal(fire({ closest: () => null }), false, 'the rest of the page keeps its own menu');
  s.solio.menu = { hidden: false, contains: node => node === inside };
  assert.equal(fire(inside), true);
  assert.equal(fire({ closest: () => null }), false);
});

test('시험 의뢰는 상태별 목록과 검색에 남고 처리할 업무와 열린 일 합계에서는 빠진다', async () => {
  const rows = [order('asked', { mode: 'TEST' }), order('trouble', { mode: 'TEST' }), order('asked', { mode: 'LIVE' })];
  const s = await loadScreen({ rows, issues: [issue('UNKNOWN')] });
  await s.context.adminSolioLoad();
  assert.equal(s.context.solioTodoCount(), 2);
  assert.equal(s.context.solioVisibleRows().length, 3);
  assert.match(s.context.solioViewsMarkup(), /맡기기<span class="solio-count">1</);
  assert.match(s.context.solioFiltersMarkup(), /새 의뢰<span class="solio-count">1<.span>\s*\(시험 1\)/);
  assert.match(s.context.solioRowMarkup(rows[0], true), /시험 의뢰/);
  await s.context.solioRunFind(rows[0].id);
  assert.equal(s.solio.sel, rows[0].id);
});

test('대표 알림에서 찾은 주문만 열고 늦게 온 답과 잘못된 번호를 버린다', async () => {
  const a = order('asked'), b = order('trouble');
  const first = 'abcde000-0000-4000-8000-000000000001', second = first.slice(0, -1) + '2';
  let release;
  const s = await loadScreen({ hub: { section: 'overview' }, reply: async (path, body) => {
    if (body.notice === first) await new Promise(resolve => { release = resolve; });
    if (body.notice) return { ok: true, row: body.notice === first ? a : b };
  } });
  assert.equal(s.context.adminSolioOpenNotice(first + '&next=x'), false);
  assert.equal(s.context.adminSolioOpenNotice(first), true);
  assert.equal(s.context.adminSolioOpenNotice(second), true);
  await tick();
  release();
  await tick();
  assert.equal(s.solio.sel, b.id);
  assert.equal(s.context.adminHub.section, 'solio');
  assert.deepEqual(s.calls.map(c => c.body), [{ op: 'get', notice: first }, { op: 'get', notice: second }]);
  s.solio.pending = { op: 'note' };
  assert.equal(s.context.adminSolioOpenNotice(first), false);
  assert.match(s.notes.at(-1), /진행 중인 작업/);
  s.solio.pending = null;
  s.context.state.synkUserId = '';
  assert.equal(s.context.adminSolioOpenNotice(first), false);
  assert.match(s.notes.at(-1), /SYNK ID/);
});

test('메신저 안팎에서 대표 알림을 열고 연결할 수 없는 이전 알림은 목록으로 돌아간다', async () => {
  const notice = 'abcde000-0000-4000-8000-000000000001';
  const href = '/?tab=admin#solioNotice=' + notice;
  const item = { kind: 'admin_grant', id: 'owner-alert:' + notice, href, readAt: NOW };
  const source = await readFile(new URL('../../../../../tools/company-messenger/public/app.js', here), 'utf8');
  const calls = [], window = {};
  const frame = vm.createContext({ window, moduleBase: '/messenger', moduleVisible: true,
    state: { user: { id: 'owner' }, drawer: 'personal', personalTab: 'notifications' },
    location: { assign: url => calls.push(url) }, parentMessage: (type, data) => calls.push([type, data?.solioNotice]) });
  vm.runInContext(source.slice(source.indexOf('function solioNoticeId('), source.indexOf('function showDeadlineDigest(')), frame);
  await frame.openPersonalNotification(item);
  assert.deepEqual(calls.pop(), ['messenger:admin-open', notice]);
  window.parent = window;
  await frame.openPersonalNotification(item);
  assert.equal(calls.pop(), href);
  for (const wrong of ['https://example.test/' + href, href + '&extra', href.slice(0, -1) + '2']) {
    assert.equal(frame.solioNoticeId({ ...item, href: wrong }), '');
  }
  const row = order('asked'), other = order('asked');
  const s = await loadScreen({ rows: [other, row], hub: { section: 'overview' }, reply: (path, body) => {
    if (body.notice === notice) return { ok: true, row };
  } });
  s.context.location = { hash: '#solioNotice=' + notice, pathname: '/', search: '?tab=admin' };
  s.context.history = { replaceState: (_, title, url) => calls.push(url) };
  assert.equal(s.context.adminSolioEnter(), true);
  await tick();
  assert.equal(s.solio.sel, row.id);
  assert.equal(calls.pop(), '/?tab=admin');
  const workspace = await readFile(new URL('public/workspace.js', here), 'utf8');
  const begin = workspace.indexOf("if(type==='messenger:admin-open')");
  const end = workspace.indexOf("if(type==='messenger:social-open')", begin);
  Object.assign(s.context, { render() {}, isAdmin: () => true, selectWorkspaceView: tab => calls.push(tab), workspaceScrollTop() {} });
  vm.runInContext("(function(type,event){" + workspace.slice(begin, end) + "})", s.context)('messenger:admin-open', { data: { solioNotice: notice.slice(0, -1) + '2' } });
  await tick();
  assert.equal(calls.pop(), 'admin');
  assert.equal(s.solio.sel, null);
  assert.equal(s.solio.found, null);
  assert.equal(s.context.solioVisibleRows().length, 2);
  assert.match(s.notes.at(-1), /맡기기 목록/);
});
