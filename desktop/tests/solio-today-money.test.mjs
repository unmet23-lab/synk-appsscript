// 솔리오 「오늘」의 돈 줄(renderer/solio-today-money.mjs, solio-today-list.mjs의 fromMoney와 joinStates, 조정기의 되돌리기).
// docs/디자인/솔리오_돈줄_20261216/README.md. 본체의 요약은 실제 매출 장부(src/revenue-desktop.cjs)로 짓는다. 자료는 모두 합성이다.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { readMoney, moneyOf, balanceCards } from '../renderer/solio-today-money.mjs';
import { fromMoney, fromOps, joinStates, validateItem, buildTodayModel, ITEM_ID } from '../renderer/solio-today-list.mjs';
import { createTodayListCtl, LIST_LEDGER_KEY } from '../renderer/solio-today-list-ctl.mjs';

const require = createRequire(import.meta.url);
const { createRevenue } = require('../src/revenue-desktop.cjs');
const tick = () => new Promise(r => setImmediate(r));
const due = (more = {}) => ({ ref: 'K01', dept: '촬영', currency: 'KRW', amount: '300000', due: '2026-12-13', late: true, days: 3, deal: null, ...more });
const money = (more = {}) => ({ ok: true, today: '2026-12-16', broken: false, due: [], dueMore: 0, receipts: null, ahead: null, close: null, vat: null, ...more });
const receipt = (more = {}) => ({ token: 't1', service: 'OpenAI', date: '2026-12-09', refund: false, amount: '31000', currency: 'KRW', rule: true, ...more });
const acts = item => item.detail.acts.map(a => `${a.id}:${a.kind}${a.go ? ':go' : ''}`);
const FULL = money({
  due: [due(), due({ ref: '웨딩 01', days: -4, due: '2026-12-20', late: false })],
  receipts: { month: '2026-12', count: 8, first: receipt(), next: Array.from({ length: 5 }, (_, i) => receipt({ token: 'n' + i, service: 'Notion' })) },
  ahead: { month: '2027-01', currency: 'KRW', incoming: '350000', outgoing: '750000', change: '-400000', reason: '', receivables: 2, fixed: 2, plans: 0, fixedItems: [{ label: '작업실 월세', day: 5, amount: '700000', currency: 'KRW' }] },
  close: { month: '2026-11', before: '2026-10', currency: 'KRW', now: { sales: '4100000', net: '3900000', spend: '2140000', cashLeft: '1760000' }, prior: {}, delta: { sales: '-600000', net: '0', spend: '20000', cashLeft: '-620000' }, unsorted: 2, conflicts: 0 },
  vat: { key: '2026H2', from: '2026-07', to: '2026-12', deadline: '2027-01-25', sales: '24600000', spend: '8120000', salesCount: 24, receiptCount: 61, personal: 9, unsorted: 3, conflicts: 0, foreign: 0 },
});

test('돈은 쉼표와 원으로, 다른 통화는 이름을 앞에 두고 읽는다', () => {
  assert.deepEqual([moneyOf('300000'), moneyOf('-1234567'), moneyOf('12.50', 'USD'), moneyOf('999')], ['300,000원', '-1,234,567원', 'USD 12.50', '999원']);
});

test('돈 줄은 모두 목록의 계약을 지키고, 열쇠는 ops:money-로 시작하며, 고정 글에 가운뎃점과 줄표가 없다', () => {
  const { rows } = fromMoney(FULL, { shop: '망원동 사진관' });
  assert.equal(rows.length, 6);
  for (const r of rows) {
    assert.deepEqual(validateItem(r), [], r.id);
    assert.match(r.id, /^ops:money-/); assert.match(r.id, ITEM_ID);
    assert.equal(r.detail.acts.filter(a => a.go).length, 1, r.id + ' 노란 단추는 하나다');
    assert.doesNotMatch(JSON.stringify([r.title, r.line, r.meta, r.detail]), /[·—–]/, r.id);
  }
  assert.equal(new Set(rows.map(r => r.id)).size, rows.length);
  assert.doesNotMatch(fs.readFileSync(new URL('../renderer/solio-today-money.mjs', import.meta.url), 'utf8').replace(/^\s*(?:\/\/|\/\*).*$/gm, ''), /[·—–]/);
});

test('기한이 지난 잔금은 오늘, 곧 올 잔금은 이번 주에 서고, 안내문은 가게 이름으로 시작한다', () => {
  const [late, soon] = fromMoney(FULL, { shop: '망원동 사진관' }).rows;
  assert.deepEqual([late.band, late.title, late.line], ['now', 'K01 잔금 300,000원 받기', '입금 기한이 3일 지났습니다.']);
  assert.deepEqual([soon.band, soon.line], ['week', '입금 기한이 12월 20일입니다.']);
  assert.deepEqual(acts(late), ['copy:copy:go', 'sent:mark', 'received:do', 'book:open']);
  assert.match(late.detail.draft.text, /^안녕하세요, 망원동 사진관입니다\. 남은 잔금 300,000원의 입금 기한이 12월 13일이었습니다\./);
  assert.doesNotMatch(late.detail.draft.text, /K01/, '손님께 가는 글에 우리 건번호를 넣지 않는다');
  assert.equal(late.detail.acts[2].run.ops.money.amount, '300000');
  assert.match(fromMoney(money({ due: [due()] })).rows[0].detail.draft.text, /^안녕하세요\. 남은 잔금/);
  // 안내를 보낸 뒤 일주일이 더 지나면 다시 선다
  const fp = days => fromMoney(money({ due: [due({ days })] })).rows[0].fp;
  assert.equal(fp(3), fp(6)); assert.notEqual(fp(3), fp(8));
  assert.notEqual(fromMoney(money({ due: [due({ amount: '200000' })] })).rows[0].fp, fp(3));
});

test('견적과 이어졌는데 여기서 적을 수 없는 잔금은 받았어요 대신 적을 곳을 말한다', () => {
  const [row] = fromMoney(money({ due: [due({ deal: { token: 'x', canReceive: false } })] })).rows;
  assert.deepEqual(acts(row), ['copy:copy:go', 'sent:mark', 'book:open']);
  assert.match(row.detail.note, /견적에서 수금까지/);
});

const CARD = (more = {}) => ({ id: 'sales-balance-park', kind: 'balance', title: '박지훈님 잔금 안내', blocked: false, choices: [], canExport: true, label: '자료 저장',
  detail: '건번호 K01\n확정 견적 2판 (2026-12-06)\n확정 합계 600,000원\n환불과 취소를 뺀 입금액 300,000원 (1건 대조)\n잔금 300,000원', draft: '박지훈님, 안녕하세요. 남은 금액 300,000원을 확인해 주세요.', ...more });
const listed = (m, cards) => { const { items } = fromOps({ cards }); return fromMoney(m, { cards, items }); };

test('같은 건을 가게 업무가 이미 세웠으면 한 줄로 합치고 그 줄에 기한과 받았어요를 더한다', () => {
  const r = listed(money({ due: [due()] }), [CARD()]);
  assert.deepEqual(r.rows, []);
  assert.equal(r.items.length, 1);
  assert.deepEqual(acts(r.items[0]), ['copy:copy:go', 'sent:mark', 'received:do', 'panel:open']);
  assert.deepEqual(r.items[0].detail.table.at(-1), ['입금 기한', '12월 13일']);
  assert.deepEqual(validateItem(r.items[0]), []);
  // 금액이 다르면 적지 않고 다르다고 말한다
  const other = listed(money({ due: [due({ amount: '250000' })] }), [CARD()]);
  assert.deepEqual(acts(other.items[0]), ['copy:copy:go', 'sent:mark', 'panel:open']);
  assert.match(other.items[0].detail.note, /매출 관리에는 받을 돈이 250,000원으로 적혀 있습니다/);
  assert.equal(listed(money({ due: [due({ ref: 'K02' })] }), [CARD()]).rows.length, 1, '다른 건은 따로 선다');
});

test('부가세 자료: 겹쳐 보이는 영수증이 있으면 쓴 돈을 지어내지 않고, 다른 통화는 보낼 글에도 적는다', () => {
  const vat = { key: '2026H2', from: '2026-07', to: '2026-12', deadline: '2027-01-25', sales: '1000000', spend: null, salesCount: 2, receiptCount: 3, personal: 0, unsorted: 1, conflicts: 2, foreign: 4 };
  const [row] = fromMoney(money({ today: '2027-01-04', vat })).rows;
  assert.deepEqual(row.detail.table.find(r => r[0] === '가게에 쓴 돈'), ['가게에 쓴 돈', '계산하지 못함']);
  assert.match(row.detail.note, /겹쳐 보이는 영수증 2건을 정해야/);
  assert.match(row.detail.draft.text, /다른 통화로 적은 4건은/);
  assert.deepEqual(acts(row), ['book:open:go', 'pack:do', 'sent:mark', 'simple:do']);
  assert.deepEqual(validateItem(row), []);
});

test('가게 업무에 다 받은 것으로 나오는 건은 재촉하는 글을 짓지 않고 받은 돈부터 적게 한다', () => {
  const paid = CARD({ title: '박지훈님 정산 확인', blocked: true, draft: '', detail: '건번호 K01\n확정 견적 2판\n확정 합계 600,000원\n환불과 취소를 뺀 입금액 600,000원 (1건 대조)\n잔금 0원' });
  const { rows } = listed(money({ due: [due()] }), [paid]);
  assert.equal(rows[0].detail.draft, null);
  assert.deepEqual(acts(rows[0]), ['received:do:go', 'book:open']);
  assert.deepEqual([...balanceCards([paid, null, { kind: 'lead' }]).keys()], ['K01']);
});

test('영수증은 한 장씩 보이고, 다음에 나올 것을 알리며, 규칙을 둘 수 있을 때만 늘 가게 일이 선다', () => {
  const row = fromMoney(FULL).rows.find(r => r.id.startsWith('ops:money-receipts'));
  assert.equal(row.title, '영수증 8건, 가게 일인지 정하기');
  assert.deepEqual(acts(row), ['biz:do:go', 'own:do', 'always:do', 'book:open']);
  assert.deepEqual(row.detail.table, [['결제한 곳', 'OpenAI'], ['날짜', '12월 9일'], ['금액', '31,000원']]);
  assert.match(row.detail.preview.text, /그 밖에 2건$/);
  const last = fromMoney(money({ receipts: { month: '2026-12', count: 1, first: receipt({ rule: false, service: '' }), next: [] } })).rows[0];
  assert.deepEqual(acts(last), ['biz:do:go', 'own:do', 'book:open']);
  assert.equal(last.detail.preview, null);
  assert.equal(last.detail.table[0][1], '결제처 모름');
});

test('다음 달 챙길 돈은 나갈 돈이 더 많을 때만, 지난달 정리와 부가세는 본체가 준 때에만 선다', () => {
  const ahead = change => fromMoney(money({ ahead: { ...FULL.ahead, change } })).rows.length;
  assert.deepEqual([ahead('-400000'), ahead('0'), ahead('90000'), ahead(null)], [1, 0, 0, 0]);
  const rows = fromMoney(FULL, { shop: '망원동 사진관' }).rows;
  const a = rows.find(r => r.id.includes('ahead')), c = rows.find(r => r.id.includes('close')), v = rows.find(r => r.id.includes('vat'));
  assert.deepEqual([a.band, a.title, a.line], ['week', '1월에 챙겨 둘 돈 확인하기', '나갈 돈이 받기로 한 돈보다 400,000원 많습니다.']);
  assert.deepEqual(a.detail.facts, ['매달 5일 작업실 월세 700,000원']);
  assert.deepEqual([c.title, c.line], ['11월 정리 확인하기', '10월보다 620,000원 덜 남았습니다.']);
  assert.deepEqual(c.detail.table[1], ['받은 돈', '3,900,000원'], '같으면 견준 말을 붙이지 않는다');
  assert.match(c.detail.note, /정하지 않은 영수증 2건/);
  assert.deepEqual(acts(v), ['pack:do:go', 'copy:copy', 'sent:mark', 'simple:do']);
  assert.match(v.detail.note, /정하지 않은 영수증 3건은 파일에/);
  assert.equal(v.meta, '2027년 1월 25일까지');
  assert.match(v.detail.draft.text, /매출은 24건 24,600,000원이고, 가게에 쓴 결제 영수증은 58건입니다\. 개인으로 쓴 결제 9건은 뺐습니다\. 확인이 필요한 영수증 3건은 표에 적어 두었습니다\./);
});

test('겹쳐 보이는 영수증이 남아 남은 돈을 모르면 0원이라고 하지 않는다', () => {
  const [row] = fromMoney(money({ close: { ...FULL.close, now: { ...FULL.close.now, spend: null, cashLeft: null }, delta: null, conflicts: 2 } })).rows;
  assert.equal(row.line, '매출은 4,100,000원입니다.');
  assert.deepEqual(row.detail.table.at(-1), ['남은 돈', '계산하지 못함']);
  assert.deepEqual(acts(row), ['book:open:go', 'seen:mark']);
});

test('빈 장부와 읽지 못한 장부는 줄을 세우지 않는다', () => {
  for (const m of [null, undefined, { ok: false, code: 'UNAVAILABLE' }, { ok: true, today: '2026-12-16', empty: true }]) assert.deepEqual(readMoney(m).rows, []);
  assert.deepEqual([joinStates('none', 'none'), joinStates('ready', 'none'), joinStates('ready', 'loading'), joinStates('failed', 'none'), joinStates('failed', 'ready'), joinStates('ready', 'failed'), joinStates('none', 'partial'), joinStates('ready', 'ready')],
    ['none', 'ready', 'loading', 'failed', 'partial', 'partial', 'partial', 'ready']);
});

test('가게 업무를 쓰지 않아도 매출 장부만으로 돈 줄이 서고, 하나를 못 읽으면 읽은 줄은 그대로 선다', () => {
  const NOW = Date.parse('2026-12-16T09:00:00+09:00');
  const ids = ops => { const s = buildTodayModel({ ops, now: NOW }).scene; return [...s.bands.now.rows, ...s.bands.week.rows].map(r => r.id); };
  assert.deepEqual(ids({ data: null, money: money({ due: [due()] }), state: 'ready' }), ['ops:money-due-K01']);
  assert.deepEqual(ids({ data: null, money: money({ due: [due()] }), state: 'partial' }), ['ops:money-due-K01']);
  assert.deepEqual(ids({ data: null, money: money({ due: [due()] }), state: 'failed' }), []);
  const canon = one => ({ canon: { canon: { identity: { oneLiner: one } } } });
  const draft = one => buildTodayModel({ ops: { money: money({ due: [due()] }), state: 'ready' }, setup: canon(one), now: NOW }).scene.detail.draft.text;
  assert.match(draft('망원동 1인 사진관'), /^안녕하세요, 망원동 1인 사진관입니다\./);
  assert.match(draft('동네 사람들의 가족사진을 찍습니다.'), /^안녕하세요\. 남은 잔금/);
});

/* 실제 매출 장부를 본체로 두고, 화면이 부탁하는 꼴 그대로 처음부터 끝까지 누른다(본체 연결은 orb-face의 moneyListAct와 같은 셈) */
function desk(t) {
  const userData = fs.mkdtempSync(path.join(os.tmpdir(), 'money-ui-'));
  t.after(() => fs.rmSync(userData, { recursive: true, force: true }));
  const h = { now: Date.parse('2026-12-16T09:00:00+09:00'), snap: null, finished: 0, timers: [], saved: new Map() };
  const api = createRevenue({ userData, clock: () => new Date(h.now), getAuthState: () => ({ signedIn: true, sessionGeneration: 1, account: { synk_user_id: 'a1' } }), openPath: async () => '', readQuotes: async () => null });
  h.call = (action, input = {}) => api.request(action, 'a1', input, () => true);
  h.ctl = createTodayListCtl({ now: () => h.now, store: { get: k => h.saved.get(k) ?? null, set: (k, v) => { h.saved.set(k, v); return true; } }, account: () => 'a1', setTimer: fn => h.timers.push(fn), clearTimer: () => {}, render: () => h.draw(),
    run: { finished: () => { h.finished += 1; }, ops: async (o, still) => {
      const { row: _row, say, ...input } = o.money, r = await h.call('today', input);
      if (!still()) return { stale: true };
      if (r.ok !== true) return { ok: false, note: r.message };
      h.snap = r;
      return { ok: true, say: say || '', undo: r.undo ? { money: r.undo } : null, gone: input.do === 'sort' && r.receipts?.month !== input.month };
    } } });
  h.draw = () => { h.scene = h.ctl.scene({ ops: { data: null, money: h.snap, state: 'ready' }, now: h.now }); return h.scene; };
  h.rows = () => [...h.scene.bands.now.rows, ...h.scene.bands.week.rows].map(r => r.id);
  h.marks = () => Object.keys(JSON.parse(h.saved.get(LIST_LEDGER_KEY + 'a1') || '{"v":1,"rows":{}}').rows).sort();
  h.press = async id => { assert.equal(h.ctl.handle({ act: 'c', id }), true, id); for (let i = 0; i < 6; i++) await tick(); };
  return h;
}
test('받았어요를 누르면 장부에 적히고 줄이 빠지며, 되돌리기를 누르면 장부에서도 지워지고 그 줄로 돌아온다', async t => {
  const h = desk(t);
  assert.ok((await h.call('add', { entry: { id: 'S01', ref: 'K01', type: '매출', amount: '300000', date: '2026-12-01', due: '2026-12-13', dept: '촬영', currency: 'KRW' } })).ok);
  h.snap = await h.call('today'); h.draw();
  assert.deepEqual(h.rows(), ['ops:money-due-K01']);
  await h.press('act:ops:money-due-K01:received');
  assert.deepEqual([h.rows(), h.scene.toast, h.finished], [[], { text: '300,000원을 오늘 받은 돈으로 적었습니다.', undo: true }, 1]);
  assert.equal((await h.call('snapshot')).entries.filter(e => e.type === '입금').length, 1);
  await h.press('undo');
  assert.deepEqual([h.rows(), h.scene.sel, h.scene.toast], [['ops:money-due-K01'], 'ops:money-due-K01', null]);
  assert.deepEqual((await h.call('today')).due[0].amount, '300000');
});

test('그사이 장부가 바뀌었으면 적지 않고 까닭을 그 줄에 말한다', async t => {
  const h = desk(t), add = (id, type, amount) => h.call('add', { entry: { id, ref: 'K01', type, amount, date: '2026-12-01', dept: '촬영', currency: 'KRW', ...(type === '매출' ? { due: '2026-12-13' } : {}) } });
  await add('S01', '매출', '300000');
  h.snap = await h.call('today'); h.draw();
  await add('P01', '입금', '100000');
  await h.press('act:ops:money-due-K01:received');
  assert.equal(h.scene.detail.fail, true);
  assert.match(h.scene.detail.note, /장부가 그 사이 바뀌었습니다/);
  assert.equal((await h.call('snapshot')).entries.filter(e => e.type === '입금').length, 1);
});

test('가게 업무 카드와 합쳐진 줄에서 받았어요를 누르면 장부에 적고 그 줄도 접으며, 되돌리면 둘 다 돌아온다', async t => {
  const h = desk(t);
  assert.ok((await h.call('add', { entry: { id: 'S01', ref: 'K01', type: '매출', amount: '300000', date: '2026-12-01', due: '2026-12-13', dept: '촬영', currency: 'KRW' } })).ok);
  h.snap = await h.call('today');
  h.draw = () => { h.scene = h.ctl.scene({ ops: { data: { cards: [CARD()] }, money: h.snap, state: 'ready' }, now: h.now }); return h.scene; };
  h.draw();
  const [id] = h.rows();
  assert.equal(h.rows().length, 1);
  assert.doesNotMatch(id, /money/);
  await h.press(`act:${id}:received`);
  assert.deepEqual([h.rows(), h.scene.toast?.undo], [[], true]);
  assert.equal((await h.call('snapshot')).entries.filter(e => e.type === '입금').length, 1);
  await h.press('undo');
  assert.deepEqual([h.rows(), h.scene.sel], [[id], id]);
  assert.equal((await h.call('snapshot')).entries.filter(e => e.type === '입금').length, 0);
  assert.deepEqual(h.marks(), [], '되돌리면 끝낸 표시도 남기지 않는다');
});

test('잔금이 다섯 건이면 오래된 셋부터 서고, 셋을 보내면 나머지가 올라와 다 끝났다고 하지 않는다', async t => {
  const h = desk(t);
  for (const [n, day] of [[1, '13'], [2, '12'], [3, '03'], [4, '02'], [5, '01']]) await h.call('add', { entry: { id: 'S0' + n, ref: 'K0' + n, type: '매출', amount: '100000', date: '2026-11-30', due: '2026-12-' + day, dept: '촬영', currency: 'KRW' } });
  h.snap = await h.call('today'); h.draw();
  const id = n => 'ops:money-due-K0' + n;
  assert.deepEqual(h.rows(), [id(5), id(4), id(3)]);
  assert.match(h.ctl.scene({ ops: { data: null, money: h.snap, state: 'ready' }, now: h.now }).detail.facts?.join('') || '', /^$/);
  await h.press('row:' + id(3));
  assert.match(h.scene.detail.facts.join(''), /다른 잔금이 2건 더 있습니다/);
  for (const n of [5, 4, 3]) { await h.press('row:' + id(n)); await h.press(`act:${id(n)}:sent`); }
  assert.deepEqual(h.rows(), [id(2), id(1)]);
  assert.deepEqual(h.marks(), [id(3), id(4), id(5)], '보낸 셋만 끝낸 표시로 남아 앱을 다시 켜도 서지 않는다');
});

test('입금 기록을 모르거나 더 받은 것으로 나오는 가게 업무 카드도 같은 건이라 두 줄로 서지 않는다', () => {
  const unknown = CARD({ detail: '건번호 K01\n확정 견적 2판 (2026-12-06)\n확정 합계 600,000원\n이 건의 입금 기록을 확인하지 못했습니다.', draft: '', choices: [{ id: 'noPayment', label: '입금이 없었음을 확인' }] });
  const r = listed(money({ due: [due()] }), [unknown]);
  assert.deepEqual([r.rows.length, r.items.length], [0, 1]);
  assert.ok(acts(r.items[0]).includes('received:do'));
  assert.match(r.items[0].detail.note, /받을 돈이 300,000원으로/);
  // 더 받은 것으로 나오면 재촉하지 않는다
  const over = CARD({ detail: '건번호 K01\n환불과 취소를 뺀 입금액 700,000원 (2건 대조)\n초과 입금 100,000원 확인 필요', draft: '', blocked: true });
  const o = listed(money({ due: [due()] }), [over]);
  for (const it of [...o.rows, ...o.items]) { assert.equal(it.detail.draft, null); assert.ok(!acts(it).some(a => a.startsWith('copy'))); }
  assert.equal(o.rows.length + o.items.length, 1);
});

test('합친 줄도 안내를 보낸 뒤 한 주가 더 지나면 지문이 바뀌어 다시 선다', () => {
  const fp = days => listed(money({ due: [due({ days })] }), [CARD()]).items[0].fp, base = fromOps({ cards: [CARD()] }).items[0].fp;
  assert.equal(fp(3), base); assert.equal(fp(6), base);
  assert.notEqual(fp(7), base); assert.equal(fp(7), fp(13)); assert.notEqual(fp(14), fp(7));
});

test('합친 줄에서 보냈다고 한 뒤에는, 입금을 적거나 장부를 읽지 못해도 같은 카드가 재촉 글과 함께 다시 서지 않는다', async () => {
  const { ledgerMark, buildTodayModel } = await import('../renderer/solio-today-list.mjs');
  const days = n => money({ due: [due({ days: n })] }), id = fromOps({ cards: [CARD()] }).items[0].id;
  const has = (m, ledger) => buildTodayModel({ ops: { data: { cards: [CARD()] }, money: m, state: 'ready' }, ledger, now: Date.parse('2026-12-16T09:00:00+09:00') }).scene.bands.now.rows.some(r => r.id === id);
  const fp = listed(days(8), [CARD()]).items[0].fp, sent = ledgerMark({ v: 1, rows: {} }, id, fp, 'sent', Date.parse('2026-12-16T09:00:00+09:00'));
  assert.equal(has(days(8), undefined), true);
  assert.equal(has(days(8), sent), false);
  assert.equal(has(money(), sent), false, '입금을 적어 합칠 잔금이 없어졌다');
  assert.equal(has(null, sent), false, '장부를 읽지 못했다');
  assert.equal(has(days(14), sent), true, '한 주가 더 지났다');
});

test('부가세 줄은 과세 유형에 맞춰 기간을 말하고, 확인할 거래가 있으면 보낼 글에 매출 합계를 쓰지 않는다', () => {
  const at = more => fromMoney(money({ today: '2027-01-04', vat: { ...FULL.vat, ...more } })).rows[0];
  const normal = at({}), simple = at({ key: '2026Y', kind: 'simple', from: '2026-01' });
  assert.equal(normal.id, simple.id); assert.notEqual(normal.fp, simple.fp);
  assert.ok(acts(normal).includes('simple:do')); assert.ok(acts(simple).includes('normal:do'));
  assert.match(normal.detail.facts.join(''), /간이과세자는 보통 1월에/);
  assert.match(simple.detail.draft.text, /2026년 한 해 부가세/);
  const july = fromMoney(money({ today: '2027-07-05', vat: { key: '2027H1', kind: 'simple', deadline: '2027-07-26', rest: true } })).rows[0];
  assert.deepEqual([july.band, acts(july)], ['week', ['seen:mark:go', 'normal:do', 'book:open']]);
  assert.deepEqual(validateItem(july), []);
  const held = at({ doubts: 1, sales: null });
  assert.equal(held.detail.table[1][1], '계산하지 못함 (24건)');
  assert.doesNotMatch(held.detail.draft.text, /24,600,000/);
  assert.equal(held.detail.acts.length <= 4, true);
  assert.equal(held.detail.acts.find(a => a.go === true).id, 'book');
});

test('거래가 겹쳐 적힌 잔금은 재촉 글과 받았어요 없이 매출 관리로 보내고, 합친 줄에도 받았어요를 더하지 않는다', () => {
  const [row] = fromMoney(money({ due: [due({ doubt: 'twin' })] })).rows;
  assert.deepEqual([row.title, row.detail.draft, acts(row)], ['K01 잔금 확인하기', null, ['book:open:go']]);
  assert.match(row.detail.note, /겹쳐 적혀 있어 받을 돈이 다를 수/);
  const { items } = listed(money({ due: [due({ doubt: 'twin' })] }), [CARD()]);
  assert.equal(items[0].detail.draft, null);
  assert.equal(acts(items[0])[0], 'book:open:go');
  assert.deepEqual([items[0].title, items[0].detail.head, items[0].line, items[0].meta], ['박지훈님 잔금 확인하기', '박지훈님 잔금 확인하기', '같은 날 같은 금액의 거래가 겹쳐 적혀 있습니다.', '']);
  assert.ok(!acts(items[0]).some(a => /^(received|copy|sent)/.test(a)));
  assert.deepEqual(validateItem(items[0]), []);
  assert.match(fromMoney(money({ due: [due({ doubt: 'reopened' })] })).rows[0].line, /깎아 준 것인지/);
});

test('돌려준 돈을 정하지 않은 잔금은 장부에 남은 돈 전부를 보이고, 여기서 적을 수 없는 건은 가게 업무에 다 받았다고 나와도 장부에 적으라고 하지 않는다', () => {
  const [row] = fromMoney(money({ due: [due({ doubt: 'reopened', amount: '200000', left: '300000' })] })).rows;
  assert.deepEqual(row.detail.table[0], ['장부에 남은 돈', '300,000원']);
  const paid = CARD({ title: '박지훈님 정산 확인', blocked: true, draft: '', detail: '건번호 K01\n확정 합계 600,000원\n환불과 취소를 뺀 입금액 600,000원 (1건 대조)\n잔금 0원' });
  for (const d of [due({ doubt: 'reopened', left: '300000' }), due({ doubt: 'twin' }), due({ twice: true }), due({ deal: { token: 'x', canReceive: false } })]) {
    const [r] = listed(money({ due: [d] }), [paid]).rows;
    assert.ok(!acts(r).some(a => a.startsWith('received')), JSON.stringify(d));
    assert.doesNotMatch(r.detail.lead, /장부에도 적어/, JSON.stringify(d));
    assert.ok(r.detail.note, JSON.stringify(d));
  }
  assert.match(listed(money({ due: [due()] }), [paid]).rows[0].detail.lead, /받은 것이 맞으면 장부에도 적어 주세요/);
});

test('다른 통화의 돈 뒤 조사는 끝 숫자를 읽는 소리에 맞춘다', () => {
  const say = (amount, currency) => fromMoney(money({ due: [due({ amount, currency })] })).rows[0].detail.acts.find(a => a.id === 'received').run.ops.money.say;
  assert.deepEqual([say('300000', 'KRW'), say('9.99', 'USD'), say('20.01', 'USD'), say('15', 'USD'), say('13', 'USD')],
    ['300,000원을 오늘 받은 돈으로 적었습니다.', 'USD 9.99를 오늘 받은 돈으로 적었습니다.', 'USD 20.01을 오늘 받은 돈으로 적었습니다.', 'USD 15를 오늘 받은 돈으로 적었습니다.', 'USD 13을 오늘 받은 돈으로 적었습니다.']);
  const note = amount => listed(money({ due: [due({ amount, currency: 'USD' })] }), [CARD({ detail: '건번호 K01\n이 건의 입금 기록을 확인하지 못했습니다.', draft: '' })]).items[0].detail.note;
  assert.match(note('20.01'), /USD 20\.01로 적혀/); assert.match(note('9.99'), /USD 9\.99로 적혀/); assert.match(note('30'), /USD 30으로 적혀/);
});

test('부가세 보낼 글은 가게 일로 정한 영수증만 가게 영수증으로 세고, 정하지 않은 것은 확인할 것으로만 센다', () => {
  const [row] = fromMoney(money({ today: '2027-01-04', vat: { ...FULL.vat, receiptCount: 1, unsorted: 1, personal: 1 } })).rows;
  assert.match(row.detail.draft.text, /가게에 쓴 결제 영수증은 0건입니다\. 개인으로 쓴 결제 1건은 뺐습니다\. 확인이 필요한 영수증 1건은 표에 적어 두었습니다\./);
});

test('읽지 못한 매출 파일이 있으면 그 줄 하나만 서서 무엇을 고칠지 말한다', () => {
  const { rows } = fromMoney(money({ ...FULL, unread: ['입금.csv 2행 금액을 확인해 주세요.'], unreadCount: 1 }));
  assert.deepEqual([rows.length, rows[0].id, rows[0].title], [1, 'ops:money-files-in', '읽지 못한 매출 파일 1개 확인하기']);
  assert.deepEqual(rows[0].detail.facts, ['입금.csv 2행 금액을 확인해 주세요.']);
  // 만든 파일의 이름이 함께 온 답은 읽지 못한 파일이 아니다
  assert.ok(fromMoney(money({ ...FULL, files: ['가.csv', '나.csv'], opened: true })).rows.length > 1);
  assert.deepEqual(validateItem(rows[0]), []);
});

test('장부에 다 받은 것으로 적힌 건은 가게 업무의 잔금 안내를 내리고, 금액이 다르거나 변경 견적이 함께 들었으면 쪽글로 알린다', () => {
  assert.deepEqual(listed(money({ paid: [{ ref: 'K01', amount: '600000' }] }), [CARD()]).items, []);
  const other = listed(money({ paid: [{ ref: 'K01', amount: '300000' }] }), [CARD()]).items[0];
  assert.match(other.detail.note, /300,000원을 다 받은 것으로 적혀 있습니다/);
  assert.equal(acts(other)[0], 'copy:copy:go');
  assert.deepEqual(validateItem(other), []);
  assert.equal(listed(money({ paid: [{ ref: 'K01', amount: '600000' }] }), [CARD({ title: '박지훈님 변경 견적 및 잔금 안내' })]).items.length, 1);
  assert.equal(listed(money({ paid: [{ ref: 'K99', amount: '600000' }] }), [CARD()]).items.length, 1);
});

test('장부에 매출을 적지 않고 결제 영수증만 모으는 회원: 보낼 글이 매출이 0원이라고 읽히지 않고, 지난달 정리는 쓴 돈만 말한다', () => {
  const at = more => fromMoney(money({ today: '2027-01-04', vat: { ...FULL.vat, sales: '0', salesCount: 0, receiptCount: 5, unsorted: 0, personal: 0, ...more } })).rows[0];
  const vat = at({});
  assert.doesNotMatch(vat.detail.draft.text, /0건|0원/);
  assert.match(vat.detail.draft.text, /이 기간 장부에 적은 매출은 없고, 가게에 쓴 결제 영수증은 5건입니다/);
  // 다른 통화 매출이 있거나, 환불로 합이 0이 아니거나, 확인할 거래가 있어 합을 모르면 전의 문장이다
  // 다른 통화 영수증만 있으면 매출이 없는 쪽이고, 그 영수증은 금액을 가리키지 않는 말로 적는다
  const usdOnly = at({ foreign: 2, foreignBooked: 0 });
  assert.match(usdOnly.detail.draft.text, /이 기간 장부에 적은 매출은 없고/);
  assert.match(usdOnly.detail.draft.text, /다른 통화로 결제한 영수증 2건은 표에만 적었습니다/);
  assert.doesNotMatch(usdOnly.detail.draft.text, /0건|0원|이 금액/);
  for (const more of [{ foreign: 2 }, { foreign: 2, foreignBooked: 1 }, { sales: '-300000' }, { sales: null, doubts: 1 }]) {
    const row = at(more);
    assert.doesNotMatch(row.detail.draft.text, /장부에 적은 매출은 없고/, JSON.stringify(more));
    assert.notEqual(row.detail.table[1][1], '장부에 적은 매출 없음', JSON.stringify(more));
  }
  assert.deepEqual(vat.detail.table[1], ['매출', '장부에 적은 매출 없음']);
  assert.deepEqual(validateItem(vat), []);
  const spendOnly = { ...FULL.close, booked: 0, now: { sales: '0', net: '0', spend: '320000', cashLeft: '-320000' }, delta: { sales: '0', net: '0', spend: '20000', cashLeft: '-20000' } };
  const close = fromMoney(money({ close: spendOnly })).rows[0];
  assert.equal(close.line, '가게에 쓴 돈은 320,000원입니다.');
  assert.doesNotMatch(JSON.stringify(close.detail), /남은 돈|-320,000/);
  assert.deepEqual(close.detail.table, [['가게에 쓴 돈', '320,000원 (10월보다 20,000원 많음)']]);
  assert.deepEqual(validateItem(close), []);
  // 적었다가 다 환불한 달, 확인할 거래가 있는 달, 장부 거래 수를 모르는 앞 판은 전처럼 넷을 다 보인다
  for (const more of [{ booked: 3 }, { doubts: 1 }, { booked: undefined }, { now: { ...spendOnly.now, spend: null } }]) assert.equal(fromMoney(money({ close: { ...spendOnly, ...more } })).rows[0].detail.table.length, 4, JSON.stringify(more));
  assert.equal(fromMoney(money({ close: FULL.close })).rows.find(r => r.id.startsWith('ops:money-close')).detail.table.length, 4);
});
