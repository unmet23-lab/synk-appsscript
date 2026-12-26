// 가게 장부의 화면: 오늘 목록의 줄, 장부 자리, 내 가게의 두 구역(2026-12-19). 본체는 실제 창구(solio-tax-desktop.cjs)를 임시 폴더에 띄워 잇는다. 자료는 모두 지어낸 값이다
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { createOrbFaceController } from '../renderer/orb-face.mjs';
import { createTodayListView } from '../renderer/solio-today-list-view.mjs';
import { buildTodayList, validateItem } from '../renderer/solio-today-list.mjs';
import { createTaxBookView, buildBook, vatCell } from '../renderer/solio-tax-book-view.mjs';
import { createTaxCtl } from '../renderer/solio-tax-ctl.mjs';
import { createTodayListCtl } from '../renderer/solio-today-list-ctl.mjs';
import { taxRows, asksRow, wageOf, wageHint, about, amountOf, toward, bornOptions, dueSay, dueShort, dayIn, monthIn } from '../renderer/solio-tax-today.mjs';
import { createMiniWindow, MiniKeyboardEvent, MiniMouseEvent } from './fixtures/mini-dom.mjs';
import { snap, half, ask } from './helpers/solio-tax-snap.mjs';
const require = createRequire(import.meta.url);
const { createSolioTax } = require('../src/solio-tax-desktop.cjs');
const F = require('./helpers/solio-tax-files.cjs');

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const ui = (more = {}) => ({ fields: {}, order: [], map: {}, result: null, way: 'a', cells: [], opened: false, ...more });
const read = files => ui({ result: { at: 1, files } });
const pay = { id: 'p1', name: '김보조', work: '보조 촬영비', pay: 300000, a: 9000, b: 900, send: 290100, due: { tax: '2027-01-11', paper: '2027-01-31' } };
const file = half({ key: '2026H2', form: [['과세 세금계산서 발급분', 1000000, 100000], ['신용카드와 현금영수증 발행분', 2000000, 200000], ['그 밖의 경감, 공제세액', null, 46800]] });
const DOUBT = { id: 'd1', name: '모음.csv', off: false, months: [{ kind: 'card', month: '2026-08', g: 110000 }, { kind: 'biz', month: '2026-08', g: 5000 }] };
const LACK = more => ({ late: null, torn: [], thin: [], bills: [], until: '', empty: [], before: [], wait: '', sure: true, ...more });
/* 줄이 설 수 있는 모든 꼴. 달마다, 유형마다, 묻는 것이 있고 없고 */
const CASES = [
  ['처음', snap({ on: false, need: 'first', showVat: false, now: half({ asks: [], open: 0 }) }), ui()],
  ['달마다', snap({ need: 'month', watch: true }), ui()],
  ['읽는 중', snap({ reading: { step: 1, of: 3, done: [{ ok: true, kind: 'bank', n: 21 }] } }), ui()],
  ['처음 보는 표', snap({ unknown: [{ id: 'u1', name: '내역.csv', head: ['일자', '적요', ''], sample: [['2026-12-01', '가나', '1000'], ['2026-12-02', '', '2000']] }] }), ui({ map: { u1: { kind: 'biz', date: '0' } } })],
  ['읽은 금액 확인', snap({ doubts: [DOUBT, { ...DOUBT, id: 'd2', off: true }] }), ui()],
  ['금액이 다르다고 하신 파일', snap({ doubts: [DOUBT], unknown: [{ id: 'd1', name: '모음.csv', again: true, at: { kind: 'card', date: 0, total: 1 }, head: ['일자', '금액'], sample: [['2026-12-01', '1000']] }] }), ui()],
  ['신고할 때 남은 확인', snap({ today: '2027-01-12', filing: file, cover: true, doubts: [DOUBT] }), ui()],
  ['읽은 결과와 확인할 파일', snap({ doubts: [DOUBT] }), read([{ ok: true, kind: 'card', n: 2, added: 2, name: '모음.csv', months: DOUBT.months }])],
  ['다 읽음', snap(), read([{ ok: true, kind: 'bank', n: 21, added: 21, name: '통장.xls' }, { ok: false, code: 'LOCKED', name: '잠김.xls' }])],
  ['읽지 못한 줄이 있는 파일', snap(), read([{ ok: true, kind: 'bank', n: 21, added: 21, skipped: 3, name: '통장.xls' }, { ok: false, code: 'SIDE', name: '금액한칸.xls' }])],
  ['이미 넣은 파일', snap({ now: half({ asks: [] }) }), read([{ ok: true, kind: 'bank', n: 21, code: 'SAME', name: '통장.xls' }])],
  ['이미 넣은 파일과 모르는 거래', snap(), read([{ ok: true, kind: 'bank', n: 21, code: 'SAME', name: '통장.xls' }])],
  ['보관하지 못한 원본과 처음 보는 표', snap({ unknown: [{ id: 'u1', name: '내역.csv', head: ['일자', '금액'], sample: [] }] }), read([{ ok: true, kind: 'bank', n: 21, added: 21, kept: false, more: true, name: '통장.xls' }])],
  ['못 읽음', snap({ on: false, showVat: false, pair: null, now: half({ asks: [] }) }), read([{ ok: false, code: 'UNREAD', say: '저장 공간을 확인해 주세요.', name: '가.xls' }])],
  ['간이과세자', snap({ kind: { type: 'simple', known: true, rate: 0, corp: false, no: '', name: '' }, now: half({ key: '2026Y' }) }), ui()],
  ['유형을 모름', snap({ kind: { type: 'normal', known: false, rate: 0, corp: false, no: '', name: '' } }), ui()],
  ['면세', snap({ kind: { type: 'free', known: true, rate: 0, corp: false, no: '', name: '' }, showVat: false }), ui()],
  ['보낼 보수', snap({ pays: [pay, { ...pay, id: 'p2', work: '' }] }), ui({ fields: { 'tax:pay:p2': '' } })],
  ['신고 맡기기', snap({ today: '2027-01-12', filing: file, cover: true }), ui()],
  ['간이과세자의 7월 신고', snap({ today: '2026-07-12', filing: { ...file, key: '2026H1', part: true, vat: { ...file.vat, kind: 'simple' } }, cover: true }), ui()],
  ['신고할 때 카드 자료를 기다리는 중', snap({ today: '2027-01-06', filing: { ...file, gaps: LACK({ late: { kinds: ['card', 'bank'], day: '2026-12-19', all: true }, wait: '2027-01-15' }) }, cover: true }), ui()],
  ['신고할 때 빠진 자료', snap({ today: '2027-01-20', filing: { ...file, gaps: LACK({ late: { kinds: ['io'], day: '2026-12-03', all: false }, torn: [{ months: ['2026-09'], kinds: ['card', 'bank'] }], thin: [{ months: ['2026-08', '2026-10'], kinds: ['bank'] }, { months: ['2026-12'], kinds: ['card', 'biz'] }], empty: ['2026-11'] }) }, cover: true }), ui({ way: 'b' })],
  ['세금계산서를 일찍 받은 신고', snap({ today: '2027-01-20', filing: { ...file, gaps: LACK({ bills: [{ months: ['2026-09'], kinds: ['io', 'ii'] }, { months: ['2026-12'], kinds: ['ii'] }], sure: false }) }, cover: true }), ui({ way: 'b' })],
  ['첫 자료보다 앞이 빈 신고', snap({ today: '2027-01-20', filing: { ...file, gaps: LACK({ before: ['2026-07', '2026-08'], sure: false }) }, cover: true }), ui()],
  ['달 가운데까지 받은 지난달', snap({ today: '2026-12-19', need: 'rest', since: { kinds: ['card', 'bank'], day: '2026-11-17', all: false } }), ui()],
  ['직접 신고', snap({ today: '2027-01-25', filing: file, cover: true }), ui({ way: 'b', cells: [1], opened: true })],
  ['한 해 장부', snap({ today: '2027-02-03', year: { year: '2026', filled: [7, 8, 9, 10, 11, 12] } }), ui()],
];
const PRESS = 'button, a[href], [role="button"], [role="link"], [role="tab"], [role="menuitem"], [role="checkbox"], [role="switch"], [role="option"], input[type="button"], input[type="submit"], input[type="checkbox"], input[type="radio"], summary';
const visibleIn = (n, host) => { for (let x = n; x && x !== host; x = x.parentNode) if (x.hidden) return false; return !host.hidden; };
const labelOf = n => (n.getAttribute('aria-label') || n.querySelector('[data-cl]')?.textContent || n.textContent || '').replace(/\s+/g, ' ').trim();
function stage(make, ready = () => {}) {
  const { window, document } = createMiniWindow({ width: 1440, height: 940 }), host = document.createElement('section'), sent = [];
  document.body.append(host); ready(window);
  return { window, document, host, sent, view: make(host, m => sent.push(m), document, { reduced: () => true }) };
}
const listOf = (plan, more = {}) => buildTodayList({ check: null, queue: null, ops: null, collect: null, setup: null, plan, now: Date.parse('2026-12-19T10:00:00+09:00'), ...more });

test('줄마다 계약을 지키고, 그린 단추가 장면의 단추와 꼭 같으며, 글에는 가운뎃점과 줄표가 없다', () => {
  const one = stage(createTodayListView);
  let kinds = new Set();
  for (const [name, s, u] of CASES) {
    const rows = taxRows(s, u);
    assert.ok(rows.length, name);
    for (const r of rows) {
      assert.deepEqual(validateItem(r), [], `${name} ${r.id}`);
      for (const b of r.detail.blocks) kinds.add(b.t);
      const scene = listOf(rows, { ui: { sel: r.id, week: true } });
      assert.equal(scene.detail?.id ?? scene.sel, r.id, `${name} ${r.id}`);
      one.view.render(scene);
      const drawn = [...one.host.querySelectorAll(PRESS)].filter(n => visibleIn(n, one.host)).map(n => `${n.getAttribute('data-c')}|${labelOf(n)}`).sort(), want = scene.controls.map(c => `${c.id}|${c.label}`).sort();
      // 같은 단추를 두 번 그린 것도 잡는다
      assert.equal(drawn.join('\n'), want.join('\n'), `${name} ${r.id}`);
      assert.ok(scene.controls.filter(c => c.go).length <= 1);
      assert.doesNotMatch(one.host.textContent, /[·—]|undefined|NaN|\[object/, `${name} ${r.id}`);
    }
  }
  assert.deepEqual(['drop', 'sums', 'merge', 'toggle', 'big', 'picks', 'bars', 'alerts', 'choice', 'fields', 'table', 'files', 'cells', 'months', 'sheet', 'say'].filter(k => !kinds.has(k)), [], '조각마다 한 번은 그려 봤다');
});

test('셈: 프리랜서의 세금은 저마다 원 단위를 버리고, 보내는 돈과 뗀 돈을 더하면 약속한 금액이다', () => {
  assert.deepEqual(wageOf(300000, 3), { a: 9000, b: 900, all: 9900, send: 290100, rate: 3 }); assert.deepEqual(wageOf(300000, 2), { a: 6000, b: 600, all: 6600, send: 293400, rate: 2 }, '2027년부터 보내는 돈');
  const row = rate => JSON.stringify(taxRows(snap({ wageMonths: [{ month: '2026-12', rate, due: '2027-01-11' }], pays: [pay] }), ui()).find(r => /보내기$/.test(r.title))); assert.match(row(2), /2\.2%.*소득세 2%.*지방소득세 0\.2%/); assert.match(row(3), /3\.3%.*소득세 3%.*지방소득세 0\.3%/); assert.doesNotMatch(row(2), /3\.3%/);
  // 해가 바뀐 뒤에 지난해 보낸 것을 적으시면 보내신 날의 세율과 기한을 쓴다. 앞날은 고를 수 없다
  const later = snap({ today: '2027-01-03', wageMonths: [{ month: '2027-01', rate: 2, due: '2027-02-10' }, { month: '2026-12', rate: 3, due: '2027-01-11' }, { month: '2026-11', rate: 3, due: '2026-12-10' }], pays: [pay] }), sent = d => JSON.stringify(taxRows(later, ui({ fields: d ? { ['tax:sent:' + pay.id]: d } : {} })).find(r => /보내기$/.test(r.title)));
  assert.match(sent(), /소득세 2%.*2월 10일까지/); assert.match(sent('2026-12-31'), /소득세 3%.*1월 11일까지/); const days = taxRows(later, ui()).find(r => /보내기$/.test(r.title)).detail.blocks[0].fields[1].options.map(o => o.value); assert.deepEqual([days[0], days.at(-1).slice(0, 7), days.every(d => d <= '2027-01-03')], ['2027-01-03', '2026-11', true]);
  // 앞날을 적어 보내도 오늘로 본다. 해가 바뀌면 세율이 달라지는 자리에서 본다
  assert.match(JSON.stringify(taxRows(snap({ today: '2026-12-30', wageMonths: [{ month: '2026-12', rate: 3, due: '2027-01-11' }, { month: '2027-01', rate: 2, due: '2027-02-10' }], pays: [pay] }), ui({ fields: { ['tax:sent:' + pay.id]: '2027-01-02' } })).find(r => /보내기$/.test(r.title))), /소득세 3%.*1월 11일까지/);
  for (const n of [1000, 33333, 123457, 999999]) { const w = wageOf(n, 3); assert.equal(w.send + w.a + w.b, n); assert.equal(w.a % 10, 0); assert.equal(w.b % 10, 0); }
  const now = snap().now, told = held => JSON.stringify(taxRows(snap({ now: { ...now, vat: { ...now.vat, ...(held ? { held } : {}) } } }), ui()).find(r => r.id.includes('tax-vat'))); assert.match(told(3000000), /2025년 매출이 10억 원을 넘은 가게는.*3,000,000원을 덜 내십니다/); assert.doesNotMatch(told(0), /10억/);
  assert.equal(about(1922000), '약 192만 원'); assert.equal(about(9900), '9,900원');
});

const row = (id, more = {}) => ({ id, date: '2026-12-01', name: '가상손님', io: 'in', cat: '매출', g: 110000, vat: 10000, ded: false, own: false, open: false, hold: false, why: '', note: '', net: 100000, raws: [{ kind: 'card', line: 3, file: '카드.csv', cash: false, date: '2026-12-01', g: 110000, name: '가상손님' }], many: 0, ...more });
const book = (rows, more = {}) => ({ ok: true, year: '2026', years: ['2026'], today: '2026-12-19', wageRate: 3, kind: 'normal', months: [{ m: '2026-11', sales: 100000, spend: 20000, left: 80000 }, { m: '2026-12', sales: 300000, spend: 50000, left: 250000 }], asks: { car: { why: '어떤 차인가요', a: ['sedan', '승용차'], b: ['van', '경차나 화물차'] } }, cats: { in: ['매출', '지원금'], out: ['재료', '임대료'] }, more: 0, rows: rows.map(r => (r.ask ? { say: r.group, ...r } : r)), ...more });
const bui = (more = {}) => ({ filter: 'all', q: '', month: '', year: '', sel: '', sheet: false, narrow: false, form: null, busy: '', toast: null, ...more });
const ROWS = [row('a', { date: '2026-11-03', name: '박가상' }), row('b', { io: 'out', name: '만든주유소', cat: '차량', g: 55000, vat: 5000, open: true, ask: 'car', group: 'car', pick: '', raws: [{ kind: 'biz', line: 2, file: '카드.csv', cash: false, date: '2026-12-01', g: 55000, name: '만든주유소' }] }),
  row('c', { io: 'out', name: '내 점심', cat: '식비', own: true, g: 9000, vat: 0 }), row('d', { io: 'move', name: '내 계좌', cat: '옮긴 돈', why: '내 계좌끼리', g: 500000, vat: 0 })];

test('장부의 장면: 거름, 달, 찾기, 고른 거래의 설명과 아래 줄의 합', () => {
  const s = buildBook({ data: book(ROWS), snap: snap(), ui: bui() });
  assert.deepEqual(s.rows.map(r => r.id), ['d', 'c', 'b', 'a']); assert.equal(s.sel, 'd');
  assert.equal(s.filters.find(f => f.key === 'ask').n, 1);
  assert.equal(s.foot.left, '거래 4건, 들어온 돈 110,000원, 나간 돈 55,000원', '개인 돈과 옮긴 돈은 합에 넣지 않는다');
  assert.equal(s.foot.right.n, 1922000);
  assert.deepEqual(buildBook({ data: book(ROWS), snap: snap(), ui: bui({ filter: 'ask' }) }).rows.map(r => r.id), ['b']);
  assert.deepEqual(buildBook({ data: book(ROWS), snap: snap(), ui: bui({ month: '2026-11' }) }).rows.map(r => r.id), ['a']);
  assert.deepEqual(buildBook({ data: book(ROWS), snap: snap(), ui: bui({ q: '55,000' }) }).rows.map(r => r.id), ['b'], '금액으로도 찾는다');
  assert.match(buildBook({ data: book(ROWS), snap: snap(), ui: bui({ q: '없는 이름' }) }).none, /없는 이름/);
  const b = buildBook({ data: book(ROWS), snap: snap(), ui: bui({ sel: 'b' }) }).detail;
  assert.equal(b.ask.pick, ''); assert.match(b.vat, /정하시기 전까지는/); assert.equal(b.own, null);
  assert.deepEqual(vatCell(ROWS[1], false), ['정하기 전', false]); assert.deepEqual(vatCell(ROWS[0], false), ['10,000', true]); assert.deepEqual(vatCell(ROWS[0], true), ['', false]);
});

test('세금계산서로 이미 적은 지출의 대금은 왜 세지 않았는지, 얼마를 뺐는지 말한다', () => {
  const rows = [row('m', { io: 'move', name: '만든개발', cat: '월세', why: '계산서로 이미 적은 지출', g: 1100000, vat: 0 }), row('c', { io: 'out', name: '3월 월세', cat: '월세', why: '영수증 없음', g: 110000, cut: 1100000, vat: 0 })], from = (sel, more) => buildBook({ data: book(rows.map(r => ({ ...r, ...more }))), snap: snap(), ui: bui({ sel }) }).detail.from;
  assert.equal(from('m'), '세금계산서로 이미 적은 지출의 대금이라 두 번 세지 않았습니다.'); assert.equal(from('c'), '통장에서 나간 1,210,000원 가운데 1,100,000원은 세금계산서로 이미 적은 지출의 대금입니다. 남은 110,000원만 셌습니다.');
  assert.match(from('c', { open: true }), /남은 110,000원만 따로 여쭙니다\.$/, '정하시기 전에는 쓴 돈에 들지 않는다');
});
test('어느 계산서의 대금으로 보았는지 말하고, 따로 쓴 돈이라고 바로잡으실 단추를 둔다', () => {
  const due = { date: '2026-03-20', to: '2026-03-20', name: '만든개발', g: 1100000, n: 1 }, rows = [
    row('m', { io: 'move', name: '만든개발', cat: '월세', why: '계산서로 이미 적은 지출', g: 700000, vat: 0, dues: due }), row('n', { io: 'move', name: '사무실 월세', cat: '월세', why: '계산서로 이미 적은 지출', g: 2200000, vat: 0, dues: { ...due, to: '2026-04-20', n: 2, many: true } }),
    row('c', { io: 'out', name: '3월 월세', cat: '월세', why: '영수증 없음', g: 110000, cut: 1100000, vat: 0, dues: due }), row('a', { io: 'out', name: '만든개발', cat: '월세', why: '영수증 없음', g: 700000, vat: 0, apart: true }), row('d', { io: 'out', own: true, name: '만든개발 보증금', cat: '개인', why: '돌려받을 보증금', g: 11000000, vat: 0 })], of = sel => buildBook({ data: book(rows), snap: snap(), ui: bui({ sel }) }).detail;
  assert.deepEqual(['m', 'n', 'c', 'd'].map(k => of(k).from), ['3월 20일에 끊은 만든개발의 세금계산서 1,100,000원의 대금으로 보아 두 번 세지 않았습니다.', '3월 20일부터 4월 20일까지 끊은 만든개발 등의 세금계산서 2장의 대금으로 보아 두 번 세지 않았습니다.',
    '통장에서 나간 1,210,000원 가운데 1,100,000원은 3월 20일에 끊은 만든개발의 세금계산서 1,100,000원의 대금으로 보았습니다. 남은 110,000원만 셌습니다.', '나중에 돌려받으실 보증금이라 쓴 돈으로 세지 않았습니다.']);
  assert.deepEqual(['m', 'c', 'a', 'd'].map(k => of(k).due?.pick), ['due', 'due', 'apart', undefined]);
  const st = stage(createTaxBookView), draw = sel => st.view.render({ ...buildBook({ data: book(rows), snap: snap(), ui: bui({ sel }) }), account: 'm' }), two = () => [...st.host.querySelectorAll('.tb-d .two')].find(n => n.getAttribute('aria-label') === '어떤 돈인가요');
  draw('m'); assert.deepEqual([...two().querySelectorAll('button')].map(n => [n.textContent, n.getAttribute('aria-pressed')]), [['계산서 대금', 'true'], ['따로 쓴 돈', 'false']]); two().querySelectorAll('button')[1].click(); assert.deepEqual(st.sent.at(-1), { act: 'apart', id: 'm', value: 'apart' });
  draw('a'); two().querySelectorAll('button')[0].click(); assert.deepEqual(st.sent.at(-1), { act: 'apart', id: 'a', value: 'due' }); draw('d'); assert.equal(two(), undefined);
  // 오른쪽 클릭에도 같은 일이 있다
  draw('m'); const at = [...st.host.querySelectorAll('.tr')].find(n => /700,000/.test(n.textContent) && n.getAttribute('aria-selected') === 'true'); at.dispatchEvent(new MiniMouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 60, clientY: 90 }));
  assert.deepEqual([...st.host.querySelectorAll('.tb-menu button')].map(n => n.textContent), ['따로 쓴 돈으로 세기', '같은 이름만 모아 보기']);
});
test('취소한 거래는 빼기를 두 번 붙이지 않고, 부가세가 어떻게 되었는지 말한다', () => {
  const back = { g: -110000, vat: -10000 }, rows = [row('s', back), row('c', { ...back, io: 'out', cat: '재료', ded: true }), row('m', { ...back, io: 'move', cat: '재료', why: '취소한 결제' }), row('n', { io: 'out', cat: '재료', ded: true })];
  const of = (sel, kind) => { const d = buildBook({ data: book(rows, kind ? { kind } : {}), snap: snap(), ui: bui({ sel }) }).detail; return [d.amount, d.vat]; };
  assert.deepEqual(of('s'), ['−110,000', '취소한 매출이라 낼 부가세에서 10,000원을 뺐습니다.']); assert.deepEqual(of('c'), ['110,000', '취소한 지출이라 앞서 뺀 부가세 10,000원을 낼 부가세에 도로 더했습니다.']); assert.deepEqual(of('n'), ['−110,000', '낼 부가세에서 10,000원을 뺐습니다.']);
  assert.match(of('c', 'simple')[1], /앞서 뺀 0\.5%를/); assert.match(of('s', 'simple')[1], /계산할 금액에서 뺐습니다/); assert.deepEqual(vatCell(rows[1], false), ['−10,000', true]);
  const m = buildBook({ data: book(rows), snap: snap(), ui: bui({ sel: 'm' }) }).detail; assert.match(m.from, /취소한 것이라 세지 않았습니다/); assert.equal(m.own, null); assert.doesNotMatch(JSON.stringify([...rows.map(r => of(r.id)), m]), /-\d|−−|−-/);
});

test('장부에 넣지 못한 줄은 몇 줄인지 말하고, 답은 물어본 기간과 고른 거래를 함께 보낸다', () => {
  const [files] = taxRows(...CASES.find(c => c[0] === '읽지 못한 줄이 있는 파일').slice(1)), text = JSON.stringify(files.detail);
  assert.match(text, /넣지 않은 줄/); assert.match(text, /3줄/); assert.match(text, /입금과 출금이 나뉜/);
  assert.doesNotMatch(JSON.stringify(taxRows(...CASES.find(c => c[0] === '다 읽음').slice(1))[0].detail), /넣지 않은 줄/);
  const asks = taxRows(snap(), ui()).find(r => r.id === 'ops:tax-asks'), runs = JSON.stringify(asks).match(/"do":"pick"[^}]*/g) || [];
  assert.ok(runs.length > 0); for (const r of runs) assert.match(r, /"key":"2026H2"/);
  const st = stage(createTaxBookView), dup = { ask: 'dup', group: 'd:박손님>만든회사', pick: '', open: true };
  const rows = [row('old', { ...dup, date: '2026-03-02', n: 1 }), row('x', { ...dup, n: 2 }), row('y', { ...dup, date: '2026-12-02', n: 2 }), row('z', { ...dup, open: false, pick: 'other', n: 1, only: true }), row('m', { io: 'move', cat: '카드 매출', why: '건별로 이미 적은 매출', vat: 0, g: 70000 })];
  const data = book(rows, { asks: { [dup.group]: { type: 'dup', why: '같은 금액의 세금계산서가 있습니다.', a: ['other', '따로 판 것'], b: ['same', '같은 매출'] } } });
  const of = sel => buildBook({ data, snap: snap(), ui: bui({ sel }) });
  assert.equal(of('x').detail.ask.n, 2, '함께 정할 건수는 장부가 센 대로 보인다'); assert.equal(of('old').detail.ask.n, 1);
  st.view.render({ ...of('x'), account: 'm' }); assert.match(st.host.textContent, /같은 거래 2건을 함께 정합니다/); st.view.render({ ...of('z'), account: 'm' }); assert.match(st.host.textContent, /이 거래만 바꿉니다/);
  assert.equal(of('x').detail.own.pick, 'shop', '금액만 같은 입금은 개인 돈으로도 뺄 수 있다');
  assert.equal(of('m').detail.amount, '70,000'); assert.match(of('m').detail.from, /한쪽만/);
  st.view.render({ ...of('x'), account: 'm' });
  [...st.host.querySelectorAll('button')].find(n => n.textContent === '같은 매출').click();
  assert.deepEqual(st.sent.at(-1), { act: 'pick', group: dup.group, id: 'x', value: 'same' });
  st.view.dispose();
});

test('장부의 뷰: 만 줄이어도 보이는 줄만 그리고, 방향키와 찾기와 오른쪽 클릭이 그 줄에 닿는다', () => {
  const st = stage(createTaxBookView), many = Array.from({ length: 9000 }, (_, i) => row('r' + i, { name: '손님 ' + i, date: `2026-${String(1 + Math.floor(i / 800)).padStart(2, '0')}-05` }));
  const draw = (more = {}) => st.view.render({ ...buildBook({ data: book(many), snap: snap(), ui: bui(more) }), account: 'm' });
  draw();
  const list = st.host.querySelector('.tb-rows');
  assert.ok(st.host.querySelectorAll('.tr').length < 60, '보이는 줄만 선다');
  assert.equal(st.host.querySelector('.tr').getAttribute('aria-setsize'), '9000');
  list.focus();
  list.dispatchEvent(new MiniKeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }));
  assert.deepEqual(st.sent.at(-1), { act: 'sel', id: 'r8998' });
  st.document.dispatchEvent(new MiniKeyboardEvent('keydown', { key: '/', bubbles: true, cancelable: true }));
  assert.equal(st.document.activeElement, st.host.querySelector('.tb-q input'));
  // 오른쪽 클릭: 그 줄을 고르고 할 수 있는 일을 연다. 「/」를 누르면 열린 것부터 닫고 찾기로 간다
  const menu = st.host.querySelector('.tb-menu'), third = st.host.querySelectorAll('.tr')[2], right = () => { const e = new MiniMouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 60, clientY: 90 }); third.dispatchEvent(e); return e; };
  assert.equal(right().defaultPrevented, true); assert.deepEqual(st.sent.at(-1), { act: 'sel', id: 'r8997' }); assert.equal(menu.hidden, false); assert.deepEqual([...menu.querySelectorAll('button')].map(n => n.textContent), ['개인 돈으로 빼기', '같은 이름만 모아 보기']);
  menu.querySelector('button').click(); assert.deepEqual(st.sent.at(-1), { act: 'own', id: 'r8997', value: 'own' }); assert.equal(menu.hidden, true);
  const slash = () => { const e = new MiniKeyboardEvent('keydown', { key: '/', bubbles: true, cancelable: true }); list.focus(); st.document.dispatchEvent(e); return e.defaultPrevented; };
  right(); assert.equal(slash(), true); assert.equal(menu.hidden, true, '열린 것이 찾기 칸의 글쇠를 가로채지 않는다'); assert.equal(st.document.activeElement, st.host.querySelector('.tb-q input'));
  draw({ form: { kind: 'pay', fail: '' } });
  assert.equal(st.host.querySelectorAll('.tb-form [data-k]').length, 4);
  assert.equal(st.host.querySelectorAll('.btn.go').length, 1, '노란 단추는 하나다');
  assert.doesNotMatch(st.host.textContent, /[·—]|undefined|NaN/);
  st.view.clear();
  assert.equal(st.host.querySelectorAll('.tr').length, 0, '계정이 바뀌면 앞 거래를 지운다');
  st.view.dispose();
});

/* ── 실제 창구에 이은 화면 본체 ── */
const A = '20000000-0000-4000-8000-000000000002', B = '20000000-0000-4000-8000-000000000003';
/* 시계는 2026-12-19에 멈춰 둔다. 해가 바뀌면 원천징수 세율과 신고할 기간이 달라져, 실제 날짜로 재면 어느 날부터 시험이 깨진다 */
async function boot(t, { money, look = 'list' } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'solio-tax-face-')), x = { dir, user: A, at: new Date(2026, 11, 19, 15), picked: [], opened: [], urls: [], copied: [], talk: 0, changed: [] };
  const tax = createSolioTax({ userData: path.join(dir, 'ud'), getAuthState: () => ({ signedIn: true, account: { synk_user_id: x.user }, sessionGeneration: x.user }), clock: () => x.at, chooseFiles: async () => x.picked, openPath: async d => { x.opened.push(d); return ''; }, showFile: async () => {}, openExternal: async u => { x.urls.push(u); },
    copy: s => x.copied.push(s), downloads: () => dir, talkReady: () => true, openTalk: async () => { x.talk++; }, onChanged: () => { for (const f of x.changed) f(); } });
  const solioTax = { snapshot: () => tax.snapshot(), ledger: i => tax.ledger(i), act: i => tax.act(i), drop: files => tax.act({ do: 'drop', paths: files.map(f => f.path) }), onChanged: f => { x.changed.push(f); return () => { x.changed = x.changed.filter(y => y !== f); }; } };
  // 오늘은 한 장씩으로 열린다. 줄과 자세히를 보는 시험은 「목록」으로 바꿔 둔 사람의 화면이다
  const scenes = [], m = new Map([A, B].map(u => ['synk.solio.today.look.' + u, look])), wait = async (n = 12) => { for (let i = 0; i < n; i++) { await new Promise(r => setImmediate(r)); if (i % 3 === 2) await new Promise(r => setTimeout(r, 2)); } };
  const view = { root: { dataset: {} }, render: s => { scenes.push(s); }, copyText: async text => { x.copied.push(text); return true; }, intro: async () => {}, hurryIntro() {}, move: async () => {}, dive: async () => {}, arrive: async () => {},
    getInviteValue: () => '', setInviteValue() {}, isHidden: () => false, prefersReducedMotion: () => true, emitState() {}, dispose() {} };
  const face = createOrbFaceController({ view,
    options: { initialState: { status: 'restoring' }, onEnter: () => ({ ok: true, action: 'purpose', purposeMode: 'existing' }), onContinuePersonal: () => ({ ok: true, action: 'purpose', purposeMode: 'existing' }), onOpenSpace: destination => ({ ok: true, destination }), solioTax, ...money },
    env: { now: () => x.at.getTime(), storage: { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) }, setTimeout: (fn, ms) => setTimeout(fn, ms >= 5000 ? 5000 : 0), clearTimeout: id => clearTimeout(id), setInterval: () => 0, clearInterval: () => {} } });
  // 화면과 창구를 먼저 닫고 나서 폴더를 지운다. 열린 채로 지우면 윈도우에서는 지워지지 않는다
  t.after(async () => { face.dispose(); await tax.close(); fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 }); });
  await wait(20); face.setState({ status: 'signed-in', accountKey: A, generation: 1 }); await wait(40);
  const last = () => scenes.at(-1), today = () => last().room?.today, bands = () => { const s = today(); return s ? [...s.bands.setup.rows, ...s.bands.now.rows, ...s.bands.week.rows] : []; };
  const until = async (ok, what) => { for (let i = 0; i < 200; i++) { if (ok()) return; await wait(3); } assert.fail('오지 않음: ' + what); };
  const press = async (id, a) => { if (today().sel !== id) face.handle('today-list', { act: 'c', id: 'row:' + id }); assert.equal(face.handle('today-list', { act: 'c', id: `act:${id}:${a}` }), true, `${id} ${a}`); await wait(8); };
  const put = (name, rows) => { const f = path.join(dir, name); fs.writeFileSync(f, '\uFEFF' + F.csv(rows)); return f; };
  return { x, tax, face, last, today, rows: () => bands().map(r => r.id), bands, until, press, put, wait, settle: () => wait(20) };
}
const year = 2026, Y = n => `${year}-${n}`;

test('파일을 고르면 읽은 결과로 이어지고, 정하기와 장부와 되돌리기가 한 줄로 돈다', async t => {
  const h = await boot(t);
  await h.until(() => h.rows().includes('ops:tax-files'), '파일 줄');
  assert.equal(h.bands().find(r => r.id === 'ops:tax-files').title, '홈택스와 통장 파일 넣기');
  const M = '12';
  h.x.picked = [h.put('거래내역조회.csv', F.bank([[Y(M + '-01 09:00'), '가상상사', 0, 1100000, 1800000]])), h.put('사업용카드.csv', F.bizCards([[Y(M + '-01'), '만든주유소', '222-22-22222', 110000, 10000]]))];
  await h.press('ops:tax-files', 'files');
  await h.until(() => /확인하기/.test(h.bands().find(r => r.id === 'ops:tax-files')?.title || ''), '읽은 결과');
  assert.equal(h.today().sel, 'ops:tax-files', '읽은 뒤에도 그 줄에 머문다');
  await h.press('ops:tax-files', 'asks');
  await h.until(() => h.today().sel === 'ops:tax-asks', '정하기로 옮겨 감');
  const d = h.today().detail, car = d.blocks.find(b => b.t === 'picks').rows.find(r => /주유소/.test(r.title)), was = d.blocks.find(b => b.t === 'big').n;
  assert.ok(car, JSON.stringify(d.blocks.find(b => b.t === 'picks').rows.map(r => r.title)));
  await h.press('ops:tax-asks', car.b);
  await h.until(() => h.today().detail.blocks.find(b => b.t === 'big').n === was - 10000, '부가세가 바로 바뀜');
  // 장부로 간다
  await h.press('ops:tax-asks', 'book');
  await h.until(() => h.last().room.prog === 'ledger' && h.last().room.ledger?.rows, '장부 자리');
  const room = h.last().room;
  assert.deepEqual(room.subnav, { ...room.subnav, back: { key: 'oneclick', label: '오늘' } });
  assert.equal(room.ledger.rows.length, 2); assert.equal(room.ledger.foot.right.n, was - 10000, '장부의 바닥글도 줄어든 부가세다');
  // 개인 돈으로 빼고 되돌린다
  const inn = room.ledger.rows.find(r => r.io === 'in');
  assert.equal(h.face.handle('ledger', { act: 'sel', id: inn.id }), true);
  assert.deepEqual([h.last().room.ledger.detail.id, h.last().room.ledger.detail.ask.a[1]], [inn.id, '가게 매출'], '통장 입금은 가게 매출인지 개인 돈인지 여쭙는다');
  h.face.handle('ledger', { act: 'pick', group: inn.group, id: inn.id, mark: h.last().room.ledger.detail.ask.mark, value: h.last().room.ledger.detail.ask.b[0] }); await h.until(() => h.last().room.ledger.rows.find(r => r.id === inn.id)?.own, '개인으로'); h.face.handle('ledger', { act: 'pick', group: inn.group, id: inn.id, mark: h.last().room.ledger.detail.ask.mark, value: h.last().room.ledger.detail.ask.a[0] }); await h.until(() => h.last().room.ledger.rows.find(r => r.id === inn.id)?.own === false, '가게로');
  // 적기: 틀리면 칸에 말하고, 맞으면 그 줄을 고른다
  h.face.handle('ledger', { act: 'form', kind: 'add' });
  h.face.handle('ledger', { act: 'save', kind: 'add', values: { io: 'in', date: Y(M + '-01'), name: '', g: '50,000' } });
  await h.until(() => h.last().room.ledger.form?.fail, '빠진 칸을 말함');
  h.face.handle('ledger', { act: 'save', kind: 'add', values: { io: 'in', date: Y(M + '-01'), name: '현금 손님', g: '50,000' } });
  await h.until(() => !h.last().room.ledger.form && h.last().room.ledger.rows.length === 3, '장부에 적힘');
  assert.equal(h.last().room.ledger.detail.name, '현금 손님');
  const cash = h.last().room.ledger.sel, owned = () => h.last().room.ledger.rows.find(r => r.id === cash)?.own; h.face.handle('ledger', { act: 'own', id: cash, value: 'own' }); await h.until(() => owned() === true, '개인 돈으로'); h.face.handle('ledger', { act: 'undo' }); await h.until(() => owned() === false, '되돌림');
  // 「‹ 오늘」로 돌아간다
  assert.equal(h.face.handle('subnav', 'oneclick'), true); await h.wait(6);
  assert.equal(h.last().room.prog, 'oneclick'); assert.equal(h.last().room.ledger, null);
});

test('보수는 내 가게의 장부에서 적고, 오늘 목록에서 금액을 고치고 카카오톡을 열고 보냈다고 적는다', async t => {
  const h = await boot(t);
  assert.equal(h.face.handle('subnav', 'setup'), true); await h.settle();
  await h.until(() => h.last().room.shop?.secs.some(s => s.key === 'money'), '가게 돈 구역');
  assert.deepEqual(h.last().room.shop.secs.filter(s => ['money', 'biz'].includes(s.key)).map(s => s.title), ['가게 돈', '사업자']);
  assert.equal(h.face.handle('shop', 'room:ledger'), true); await h.settle();
  assert.equal(h.last().room.prog, 'ledger'); assert.equal(h.last().room.subnav.back.key, 'setup');
  h.face.handle('ledger', { act: 'form', kind: 'pay' });
  h.face.handle('ledger', { act: 'save', kind: 'pay', values: { name: '김보조', work: '보조 촬영비', pay: '300,000' } });
  await h.until(() => h.last().room.ledger.toast, '올렸다는 알림');
  // 돌아가면 눌렀던 단추에 초점이 선다
  assert.equal(h.face.handle('subnav', 'setup'), true); await h.wait(4);
  assert.equal(h.last().focus, 'shop-arg:room:ledger');
  h.face.handle('subnav', 'oneclick'); await h.settle();
  const id = h.rows().find(r => r.startsWith('ops:tax-pay-')), key = id.slice('ops:tax-pay-'.length);
  h.face.handle('today-list', { act: 'c', id: 'row:' + id });
  assert.equal(h.face.handle('today-list', { act: 'field', key: 'tax:pay:' + key, value: '400,000' }), true); await h.wait(4);
  assert.deepEqual(h.today().detail.blocks.find(b => b.t === 'table').rows.map(r => r[1]), ['12,000원', '1,200원', '386,800원']);
  await h.press(id, 'copy'); await h.until(() => h.x.talk === 1, '카카오톡');
  assert.match(h.x.copied.at(-1), /386,800원을 보내 드립니다/);
  await h.press(id, 'sent');
  await h.until(() => !h.rows().includes(id), '보낸 줄이 내려감');
  h.face.handle('today-list', { act: 'c', id: 'undo' });
  await h.until(() => h.rows().includes(id), '되돌리면 다시 선다');
});

test('창에 놓은 파일도 같은 길로 읽고, 계정이 바뀌면 앞 계정의 장부가 화면에 남지 않는다', async t => {
  const h = await boot(t), M = '12';
  await h.until(() => h.rows().includes('ops:tax-files'), '파일 줄');
  const f = h.put('거래내역조회.csv', F.bank([[Y(M + '-01 09:00'), '앞계정손님', 0, 1100000, 1800000]]));
  assert.equal(h.face.handle('today-list', { act: 'drop', files: [{ name: '거래내역조회.csv', path: f }] }), true);
  await h.until(() => /확인하기/.test(h.bands().find(r => r.id === 'ops:tax-files')?.title || ''), '놓은 파일을 읽음');
  h.face.handle('oneclick-run', { kind: 'room', key: 'ledger' });
  await h.until(() => h.last().room.ledger?.rows?.length === 1, '장부');
  h.x.user = B;
  h.face.setState({ status: 'signed-in', accountKey: B, generation: 2 }); await h.settle();
  assert.doesNotMatch(JSON.stringify(h.last().room), /앞계정손님/);
  h.face.handle('oneclick-run', { kind: 'room', key: 'ledger' }); await h.settle();
  assert.doesNotMatch(JSON.stringify(h.last().room), /앞계정손님/);
});

test('한 장씩 볼 때 장부의 줄은 유주의 카드로 서고, 이어서 할 줄이 다음 카드로 나오며, 넘긴 것은 끝낸 일로 세지 않는다', async t => {
  const h = await boot(t, { look: 'deck' }), M = '12', deck = () => h.last().room?.deck, hit = async a => { const id = deck().card.id; assert.equal(h.face.handle('today-list', { act: 'c', id: `act:${id}:${a}` }), true, `${id} ${a}`); await h.wait(8); };
  await h.until(() => h.rows().includes('ops:tax-files') && deck()?.phase === 'hello', '인사');
  h.x.picked = [h.put('거래내역조회.csv', F.bank([[Y(M + '-01 09:00'), '가상상사', 0, 5500000, 5800000]]))];
  h.face.handle('today-list', { act: 'deck', do: 'start' }); for (let i = 0; i < 9 && deck().card?.id !== 'ops:tax-files'; i++) h.face.handle('today-list', { act: 'deck', do: 'next' });
  assert.equal(deck().card.id, 'ops:tax-files'); assert.equal(deck().card.bot, 'money');
  assert.deepEqual(h.today().detail.acts.filter(a => /넘기기/.test(a.label)).map(a => a.label), ['이번 달은 넘기기', '오늘은 넘기기']);
  assert.equal(new Set(h.today().detail.acts.map(a => a.id)).size, h.today().detail.acts.length, '두 넘기기의 이름이 겹치지 않는다');
  await hit('files'); await h.until(() => /장부가 채워졌습니다/.test(h.today().detail?.head || ''), '읽은 결과'); assert.equal(deck().card.id, 'ops:tax-files');
  await hit('asks'); assert.equal(deck().phase, 'card'); assert.equal(deck().card.id, 'ops:tax-asks', '이어서 할 줄이 다음 카드다');
  // 다른 카드를 보다가 파일을 놓으면 그 파일을 읽은 카드가 나온다
  const more = h.put('매출모음.csv', F.cardSales([[Y(M + '-03'), '10:00:00', '만든카드', '1', 11000]]));
  h.face.handle('today-list', { act: 'drop', files: [{ path: more }] }); await h.wait(8); await h.until(() => deck().card?.id === 'ops:tax-files' && /장부가 채워졌습니다/.test(h.today().detail?.head || ''), '놓은 파일의 카드');
});
/* 처음 켠 가게: 가게 정보도 장부도 비어 있고, 받은 문의를 읽을 본체는 서 있다. 앱에서는 장부의 줄이 가게 정보보다 먼저 온다(late가 풀려야 가게 정보가 온다) */
const blankShop = late => ({ solioCanon: { snapshot: async () => (await late, { ok: true, canon: { identity: {}, essence: {}, audience: {}, taste: {} }, readiness: { percent: 0 }, bizplanAvailable: false }) }, productBridges: { solioOps: { snapshot: async () => ({ ok: true, data: { revision: 'r1', source: '가게 자료', orders: 0, recipes: [], cards: [] } }), run: async () => ({ ok: false }) } } });
test('처음 켠 날에는 장부가 첫 파일을 기다려도 받은 문의 하나부터 권하고, 파일 카드는 그 뒤에 선다(2026-12-26)', async t => {
  const late = Promise.withResolvers(), h = await boot(t, { look: 'deck', money: blankShop(late.promise) }), deck = () => h.last().room?.deck, press = (act, id) => h.face.handle('today-list', { act: 'deck', do: act, ...(id ? { id } : {}) });
  await h.until(() => h.rows().includes('ops:tax-files'), '장부의 줄'); assert.equal(deck().phase, 'loading');
  late.resolve(); await h.until(() => h.rows().includes('setup:canon') && deck().phase === 'hello', '인사');
  assert.deepEqual([deck().head.l1, deck().hello.go], ['반갑습니다.', '첫 문의 넣어 보기']);
  press('start'); await h.wait(8);
  assert.equal(deck().phase, 'ask');
  h.face.handle('today-list', { act: 'ask', do: 'later' }); await h.wait(8);
  const seen = new Set(); for (let i = 0; i < 6 && deck().card; i++) { seen.add(deck().card.id); press('next'); await h.wait(4); }
  assert.ok(seen.has('ops:tax-files') && seen.has('setup:canon'), [...seen].join(', '));
});
test('파일을 이번 달은 넘기면 기뻐하지 않고 오늘 끝낸 일에도 적지 않는다', async t => {
  const h = await boot(t, { look: 'deck' }), deck = () => h.last().room?.deck; await h.until(() => h.rows().includes('ops:tax-files') && deck()?.phase === 'hello', '인사');
  h.face.handle('today-list', { act: 'deck', do: 'start' }); for (let i = 0; i < 9 && deck().card?.id !== 'ops:tax-files'; i++) h.face.handle('today-list', { act: 'deck', do: 'next' });
  h.face.handle('today-list', { act: 'c', id: 'act:ops:tax-files:off' }); await h.until(() => !h.rows().includes('ops:tax-files'), '넘긴 줄이 내려감');
  assert.notEqual(deck().phase, 'cheer'); assert.notEqual(deck().phase, 'night', '넘긴 것은 해낸 일이 아니다'); assert.match(h.today().toast?.text || '', /이번 달은 묻지 않습니다/);
});
test('나중에 정하기로 넘긴 거래도 「정하러 가기」를 누르면 다시 서고, 저절로 읽은 결과는 확인했다고 하실 때까지 남는다', async t => {
  const h = await boot(t), M = '12'; await h.until(() => h.rows().includes('ops:tax-files'), '파일 줄');
  h.x.picked = [h.put('거래내역조회.csv', F.bank([[Y(M + '-01 09:00'), '가상상사', 0, 5500000, 5800000]]))]; await h.press('ops:tax-files', 'files'); await h.until(() => h.rows().includes('ops:tax-asks'), '정할 줄');
  await h.press('ops:tax-asks', 'later'); await h.until(() => !h.rows().includes('ops:tax-asks'), '넘긴 줄이 내려감');
  await h.press('ops:tax-vat', 'asks'); await h.until(() => h.rows().includes('ops:tax-asks') && h.today().sel === 'ops:tax-asks', '넘긴 줄이 다시 섬'); assert.equal(h.today().detail.head, '모르는 거래 정하기');
  if (h.rows().includes('ops:tax-files')) await h.press('ops:tax-files', 'seen'); await h.until(() => !h.rows().includes('ops:tax-files'), '읽은 결과가 내려감');
  await h.tax.act({ do: 'drop', paths: [h.put('내 카드.csv', F.bizCards([[Y(M + '-01'), '만든상회', '222-22-22229', 500, 50]]))] }); await h.tax.act({ do: 'watch', on: true }); const real = h.x.at; h.x.at = new Date(real.getTime() + 120000); const f = h.put('사업용카드 사용내역.csv', F.bizCards([[Y(M + '-01'), '만든택배', '222-22-22222', 110000, 10000]])), w = new Date(real.getTime() + 60000); fs.utimesSync(f, w, w);
  assert.equal(await h.tax.tick(), 1); await h.until(() => h.rows().includes('ops:tax-files'), '저절로 읽은 결과'); const row = h.bands().find(r => r.id === 'ops:tax-files'); assert.equal(row.title, '알아서 읽은 파일 1개 확인하기');
  await h.press('ops:tax-files', 'seen'); await h.until(() => !h.rows().includes('ops:tax-files'), '확인하면 내려감'); assert.equal((await h.tax.snapshot()).last, null); h.x.at = real;
});
test('막대에서 연 장부는 그 신고 기간의 거래만 보이고, 기간을 누르면 한 해로 돌아간다', () => {
  const rows = [row('r1', { name: '상반기', date: '2026-03-02' }), row('r2', { name: '하반기', date: '2026-09-02' })], on = more => buildBook({ data: book(rows), snap: snap(), ui: bui(more) });
  const s = on({ from: '2026-07-01', to: '2026-12-31' }); assert.deepEqual(s.rows.map(r => r.name), ['하반기']); assert.equal(s.months.half.label, '7월부터 12월'); assert.equal(s.months.all.on, false); assert.equal(on({ from: '2026-01-01', to: '2026-12-31' }).months.half, null); assert.equal(on({}).rows.length, 2);
  const v = taxRows(snap({ showVat: true, now: half({ from: '2026-07-01', to: '2026-12-31' }) }), ui()).find(r => r.id === 'ops:tax-vat'); const books = v.detail.acts.filter(a => a.run?.tax?.ui === 'book'); assert.deepEqual(books.map(a => a.id), ['book', 'bar.in', 'bar.ded', 'bar.slip', 'bar.tax'], '장부로 가는 단추'); for (const a of books) assert.deepEqual([a.run.tax.from, a.run.tax.to], ['2026-07-01', '2026-12-31'], a.id);
});
test('금액 칸은 다른 글자가 섞이면 짐작하지 않고, 분류를 옮긴 말은 받침에 맞춘다', () => {
  for (const [v, n] of [['300,000', 300000], [' 50 000원', 50000], ['900', 900], ['30만', 0], ['1.5', 0], ['-300', 0], ['', 0], ['99999999999', 0]]) assert.equal(amountOf(v), n, v);
  assert.deepEqual(['식비', '사무용품', '차량', '재료'].map(toward), ['로', '으로', '으로', '로']); assert.equal(toward('배달'), '로');
});
test('본체 다리가 없으면 줄도 장부도 구역도 서지 않고, 다른 자리는 그대로 돈다', async t => {
  const h = await boot(t, { money: { solioTax: undefined } });
  assert.equal(h.rows().some(r => r.startsWith('ops:tax-')), false);
  assert.equal(h.face.handle('oneclick-run', { kind: 'room', key: 'ledger' }) === true, false);
  h.face.handle('subnav', 'setup'); await h.settle();
  assert.equal(h.last().room.shop.secs.some(s => ['money', 'biz'].includes(s.key)), false);
  assert.equal(h.last().room.ledgerOn, false);
});
test('다음 표로 넘어가면 칸의 이름도 그 표의 것으로 바뀌고, 열두 가지를 다 고르면 남은 거래를 이어서 보여 준다', () => {
  const st = stage(createTodayListView), u = (id, head) => ({ id, name: id + '.csv', head, sample: [['2026-12-01', '1000']] });
  const draw = (s, x = ui()) => { const r = taxRows(s, x)[0]; st.view.render(listOf([r], { ui: { sel: r.id, week: true } })); return r; };
  draw(snap({ unknown: [u('u1', ['일자', '금액']), u('u2', ['받은 날', '낸 돈'])] })); assert.match(st.host.querySelector('select[data-field="tax:map:date"]').textContent, /일자/);
  draw(snap({ unknown: [u('u2', ['받은 날', '낸 돈'])] })); const now = st.host.querySelector('select[data-field="tax:map:date"]').textContent; assert.match(now, /받은 날/); assert.doesNotMatch(now, /일자/);
  const ask = i => ({ ...half().asks[0], key: 'k' + i, title: '가게 ' + i, open: i >= 12, pick: i >= 12 ? '' : half().asks[0].a[0] }), go = n => asksRow(snap({ now: half({ asks: Array.from({ length: n }, (_, i) => ask(i)) }) }), ui()).detail.acts.find(a => a.id === 'asked');
  assert.deepEqual([go(15).label, go(15).ends === true, go(12).label, go(12).ends], ['다음 거래 보기', false, '다 골랐어요', true]);
});
test('장부의 초점: 처음 열 때는 거래 목록으로, 칸을 닫으면 연 자리로 돌아가고, 좁은 창에서 같은 거래를 다시 열면 그 안으로 들어간다', () => {
  const st = stage(createTaxBookView), rows = [row('r1', { name: '가' }), row('r2', { name: '나' })], list = () => st.host.querySelector('.tb-rows'), on = () => st.document.activeElement;
  const draw = (more = {}, data = book(rows)) => st.view.render({ ...buildBook({ data, snap: snap(), ui: bui(more), state: 'ready' }), account: 'm' });
  draw({}, null); st.view.title().focus(); assert.equal(on()?.id, 'orb-ledger-h', '읽는 동안에도 제목에 설 수 있다'); draw(); assert.equal(on(), list());
  const open = [...st.host.querySelectorAll('[data-b]')].find(n => /"kind":"add"/.test(n.dataset.b)); open.focus(); draw({ form: { kind: 'add', fail: '' } }); assert.ok(st.host.querySelector('.tb-form').contains(on())); draw(); assert.equal(JSON.parse(on().dataset.b).kind, 'add');
  st.window.resizeTo?.(390, 844); Object.defineProperty(st.host.querySelector('.tb'), 'clientWidth', { value: 390, configurable: true }); st.view.dispose();
  const s2 = stage(createTaxBookView); s2.window.innerWidth = 390; const draw2 = more => s2.view.render({ ...buildBook({ data: book(rows), snap: snap(), ui: bui({ narrow: true, ...more }) }), account: 'm' }), side = () => s2.host.querySelector('.tb-d');
  draw2(); s2.host.querySelector('.tb-rows').focus(); draw2({ sel: 'r1', sheet: true }); assert.ok(side().contains(s2.document.activeElement)); draw2({ sel: 'r1', sheet: false }); assert.equal(side().hidden, true); assert.equal(s2.document.activeElement, s2.host.querySelector('.tb-rows'));
  draw2({ sel: 'r1', sheet: true }); assert.ok(side().contains(s2.document.activeElement), '방금 닫은 거래도 다시 열린다'); s2.view.dispose();
});
test('다른 해의 거래를 적으면 그 해의 장부로 옮겨 보여 주고, 내 가게에서 고친 세무사님 주소를 옛 글이 덮지 않는다', async t => {
  const h = await boot(t); h.x.at = new Date(year, 0, 12, 9); await h.until(() => h.rows().includes('ops:tax-files'), '파일 줄');
  h.x.picked = [h.put('계산서.csv', F.invoices('io', [[`${year - 1}-11-03`, 'a-1', '222-33-44444', '가나상사', 1000000, 100000]]))];
  await h.press('ops:tax-files', 'files'); await h.until(() => h.rows().includes('ops:tax-file'), '신고 줄');
  h.face.handle('oneclick-run', { kind: 'room', key: 'ledger' }); await h.until(() => h.last().room.ledger?.rows, '장부');
  for (const y of [year, year - 1, year]) { h.face.handle('ledger', { act: 'form', kind: 'add' }); h.face.handle('ledger', { act: 'save', kind: 'add', values: { io: 'in', date: `${y}-01-05`, name: y + '년 손님', g: '10,000' } }); await h.until(() => h.last().room.ledger.year === String(y) && h.last().room.ledger.detail?.name === y + '년 손님', y + '년 장부'); }
  h.face.handle('subnav', 'oneclick'); await h.settle(); h.face.handle('today-list', { act: 'c', id: 'row:ops:tax-file' });
  const field = (k, value) => h.face.handle('today-list', { act: 'field', key: 'tax:mail:' + k, value }); field('to', 'old@example.com'); await h.press('ops:tax-file', 'pack'); await h.until(() => h.x.urls.length === 1, '첫 메일');
  h.face.handle('subnav', 'setup'); await h.settle(); h.face.handle('shop', 'tax:open'); await h.settle(); const shop = () => h.last().room.shop.secs.find(s => s.key === 'biz');
  h.face.handle('shop', { arg: 'tax:save', values: { name: '', to: 'new@example.com', kind: 'normal', rate: '' } }); await h.until(() => /new@example\.com/.test(JSON.stringify(shop().rows)), '새 주소');
  h.face.handle('subnav', 'oneclick'); await h.settle(); await h.press('ops:tax-file', 'pack'); await h.until(() => h.x.urls.length === 2, '둘째 메일'); assert.match(h.x.urls[1], /^mailto:new@example\.com/);
});
test('좁은 창: 로그인 전에 잰 폭도 이어져 자세히와 적는 칸이 열리고, 열린 동안 뒤에 가려진 것은 초점을 받지 않는다', async t => {
  const h = await boot(t), M = '12'; await h.until(() => h.rows().includes('ops:tax-files'), '파일 줄');
  h.x.picked = [h.put('거래내역조회.csv', F.bank([[Y(M + '-01 09:00'), '가상상사', 0, 5500000, 5800000]]))]; await h.press('ops:tax-files', 'files');
  h.x.user = B; h.face.setState({ status: 'signed-out', accountKey: '', generation: 2 }); await h.settle();
  h.face.handle('ledger', { act: 'size', narrow: true });
  h.x.user = A; h.face.setState({ status: 'signed-in', accountKey: A, generation: 3 }); await h.settle();
  h.face.handle('oneclick-run', { kind: 'room', key: 'ledger' }); await h.until(() => h.last().room.ledger?.rows?.length === 1, '장부'); const led = () => h.last().room.ledger;
  assert.equal(led().narrow, true); assert.equal(led().sheet, false);
  h.face.handle('ledger', { act: 'sel', id: led().rows[0].id, open: true }); assert.equal(led().sheet, true, '좁은 창에서 줄을 누르면 자세히가 열린다');
  h.face.handle('ledger', { act: 'size', narrow: false }); assert.equal(led().sheet, false); h.face.handle('ledger', { act: 'sel', id: led().rows[0].id, open: true });
  h.face.handle('ledger', { act: 'size', narrow: true }); assert.equal(led().sheet, false, '넓은 창에서 고른 줄이 좁아졌다고 화면을 덮지 않는다');
  const st = stage(createTaxBookView); st.window.innerWidth = 390; const draw = more => st.view.render({ ...buildBook({ data: book([row('r1')]), snap: snap(), ui: bui(more) }), account: 'm' }), shut = () => ['.tb-top', '.tb-m', '.tb-l', '.tb-foot'].map(k => st.host.querySelector(k).hasAttribute('inert'));
  draw({}); await h.wait(3); assert.deepEqual(st.sent, [{ act: 'size', narrow: true }], '조정기가 모르는 폭을 알린다');
  draw({ narrow: true, sel: 'r1', sheet: true }); assert.deepEqual(shut(), [true, true, true, true]);
  st.document.dispatchEvent(new MiniKeyboardEvent('keydown', { key: '/', bubbles: true, cancelable: true })); assert.notEqual(st.document.activeElement, st.host.querySelector('.tb-q input'), '가려진 찾기 칸으로 가지 않는다');
  draw({ narrow: true, sel: 'r1' }); assert.deepEqual(shut(), [false, false, false, false]); st.view.dispose();
});
test('장부 보기는 앞에서 걸러 둔 것을 남기지 않고, 빠진 달 줄은 그 해의 장부를 연다', async t => {
  const h = await boot(t); h.x.at = new Date(year, 1, 3, 9); await h.until(() => h.rows().includes('ops:tax-files'), '파일 줄');
  h.x.picked = [h.put('계산서.csv', F.invoices('io', [[`${year - 1}-08-03`, 'a-1', '222-33-44444', '가나상사', 1000000, 100000], [`${year}-01-07`, 'a-2', '222-33-44444', '다라상사', 2000000, 200000]]))];
  await h.press('ops:tax-files', 'files'); await h.until(() => h.today().bands.week.n > 0, '이번 주 안에 할 일'); h.face.handle('today-list', { act: 'c', id: 'week' }); await h.until(() => h.rows().includes('ops:tax-year'), '빠진 달 줄'); const led = () => h.last().room.ledger;
  await h.press('ops:tax-year', 'book'); await h.until(() => led()?.year === String(year - 1) && led().rows?.length === 1, '지난해 장부'); assert.equal(led().rows[0].name, '가나상사');
  h.face.handle('ledger', { act: 'q', value: '없는 이름' }); h.face.handle('ledger', { act: 'filter', key: 'own' }); assert.equal(led().rows.length, 0); h.face.handle('subnav', 'oneclick'); await h.settle();
  await h.press('ops:tax-files', 'book'); await h.until(() => led()?.year === String(year) && led().rows?.length === 1, '올해 장부'); assert.deepEqual([led().rows[0].name, led().q, led().filters.find(f => f.on).key], ['다라상사', '', 'all']);
});
test('장부의 일은 끝날 때까지 한 번만 하고, 신고했다고 적으면 그때 쓴 글은 다음 신고에 남지 않는다', async () => {
  const calls = [], hold = [], snapNow = snap({ today: '2027-01-12', filing: file, cover: true }), api = { snapshot: async () => snapNow, ledger: async () => book(ROWS), onChanged: () => () => {}, act: input => { calls.push(input); return new Promise(r => hold.push(() => r({ ok: true, snap: snapNow, file: '장부.xlsx', opened: true, name: '가.xls' }))); } };
  const ctl = createTaxCtl({ api, account: () => 'a', setTimer: () => 0, clearTimer() {}, openBook: () => true }), tick = () => new Promise(r => setImmediate(r)); ctl.start(); await tick(); ctl.bookScene(); await tick();
  for (const m of [{ act: 'export' }, { act: 'export' }, { act: 'dropFile', id: 'f1' }, { act: 'dropFile', id: 'f1' }, { act: 'dropFile', id: 'f2' }, { act: 'pick', group: 'car', id: 'b', value: 'van' }, { act: 'pick', group: 'car', id: 'b', value: 'van' }]) ctl.book(m);
  for (let i = 0; i < 2; i++) ctl.book({ act: 'save', kind: 'add', values: { io: 'in', date: '2026-12-01', name: '현금', g: '1,000' } });
  assert.deepEqual(calls.map(c => c.do + (c.id || '')), ['export', 'dropFilef1', 'dropFilef2', 'pickb', 'add']); assert.equal(ctl.bookScene().busy, 'add');
  for (const go of hold.splice(0)) go(); await tick(); await tick(); assert.equal(ctl.bookScene().busy, ''); ctl.book({ act: 'export' }); assert.equal(calls.at(-1).do, 'export', '끝난 뒤에는 다시 할 수 있다'); for (const go of hold.splice(0)) go(); await tick();
  const text = () => ctl.todayRows().find(r => r.id === 'ops:tax-file').detail.blocks.flatMap(b => b.fields || []).find(f => f.key === 'tax:mail:text').value, plain = text();
  ctl.field('tax:mail:text', '제가 고친 글입니다.'); assert.equal(text(), '제가 고친 글입니다.'); const p = ctl.act({ do: 'filed', key: '2026H2', way: 'a' }); for (const go of hold.splice(0)) go(); await p; assert.equal(text(), plain); ctl.dispose();
});
test('매출 관리에서 무엇이 바뀌면 장부도 바로 다시 읽는다. 바뀐 것이 없거나 처음 받은 것이면 읽지 않는다', async () => {
  let n = 0, user = 'a'; const ctl = createTaxCtl({ api: { snapshot: async () => { n++; return snap(); }, act: async () => ({ ok: true }) }, account: () => user, setTimer: () => 0, clearTimer() {} }), tick = () => new Promise(r => setImmediate(r)), at = async money => { ctl.today({ money }); await tick(); return n; }, due = (...l) => ({ ok: true, due: l.map(ref => ({ ref, currency: 'KRW', amount: '1000' })) });
  ctl.start(); await tick(); const first = due('가'); assert.deepEqual([await at(null), await at(first), await at(first), await at(due('가')), await at(null), await at(due('가', '나')), await at(due('가', '나')), await at(due('나'))], [1, 1, 1, 1, 1, 2, 2, 3]);
  // 기한이 멀어 아직 줄이 없는 건과, 나갈 돈이나 과세 유형의 표가 바뀐 것도 바뀐 것이다
  const far = { ...due('나'), owing: [{ ref: '먼 일', amount: '1000' }] }; assert.deepEqual([await at(far), await at(far), await at({ ...far, mark: 'a' })], [4, 4, 5]);
  // 다른 계정의 것과는 견주지 않는다
  user = 'b'; await ctl.read(); assert.deepEqual([await at(due('다')), await at(due('라'))], [6, 7]); ctl.dispose();
});
test('이미 고른 과세 유형과 업종에는 비우는 칸이 없고, 간이과세자의 거래에는 빼 주는 0.5%를 적는다', async () => {
  const opts = async kind => { const ctl = createTaxCtl({ api: { snapshot: async () => snap({ kind: { corp: false, trade: false, runs: 1, no: '', name: '', ...kind } }), act: async () => ({ ok: true }) }, account: () => 'a', setTimer: () => 0, clearTimer() {} }); await ctl.read(); ctl.shopAct('tax:open'); const f = ctl.shopSections().find(s => s.key === 'biz').form.fields, of = k => f.find(x => x.key === k).options.map(o => o.value).includes(''); return [of('kind'), of('rate')]; };
  assert.deepEqual(await opts({ type: 'simple', known: true, rate: 15 }), [false, false]); assert.deepEqual(await opts({ type: 'normal', known: false, rate: 0 }), [true, true]);
  const buy = { ...ROWS[1], open: false, ded: true, g: 110000, vat: 10000 }; assert.deepEqual([vatCell(buy, false), vatCell(buy, false, true), vatCell(ROWS[0], false, true), vatCell(ROWS[1], false, true)], [['10,000', true], ['550', true], ['', false], ['정하기 전', false]]);
});
test('신고할 기간의 물음은 다 골랐고 지금 기간의 물음이 남았으면 그 수를 말하고, 조각의 단추는 조각으로 짓는 줄에만 있다', () => {
  const s = snap({ today: '2027-01-12', filing: { ...file, asks: [] }, cover: true }), n = s.now.asks.filter(q => q.open).length, files = taxRows(s, read([{ ok: true, kind: 'bank', n: 21, added: 21, name: '통장.xls' }])).find(r => r.id === 'ops:tax-files');
  assert.ok(n > 0); assert.equal(files.detail.acts.find(a => a.id === 'asks')?.label, `모르는 거래 ${n}가지 정하기`);
  const bad = structuredClone(files); bad.detail = { kind: 'text', k: '', kn: '', head: '가', lead: '', acts: [{ id: 'a', label: '가', kind: 'do', run: {}, block: true }] }; assert.ok(validateItem(bad).includes('조각의 동작'));
  const asks = structuredClone(asksRow(s, ui())), inner = asks.detail.acts.find(a => a.block); assert.deepEqual(validateItem(asks), []); inner.consent = { text: '동의' }; assert.ok(validateItem(asks).includes('조각의 동작'), '조각의 단추는 동의 글을 펼치지 않는다');
});
test('파일을 뺀 알림은 1분 동안 되돌릴 수 있고, 그 사이에 다른 알림이 서도 그 뒤에 다시 선다', async () => {
  let at = 1e6, timers = []; const snapNow = snap(), calls = [], api = { snapshot: async () => snapNow, ledger: async () => book(ROWS), onChanged: () => () => {}, act: async input => { calls.push(input); return { ok: true, snap: snapNow, name: '남의것.xls', ...(input.do === 'dropFile' ? { undo: 'u1' } : {}) }; } };
  const ctl = createTaxCtl({ api, account: () => 'a', now: () => at, setTimer: (f, ms) => { const x = { f, at: at + ms }; timers.push(x); return x; }, clearTimer: x => { timers = timers.filter(y => y !== x); }, openBook: () => true });
  const tick = async () => { for (let i = 0; i < 4; i++) await new Promise(r => setImmediate(r)); }, pass = ms => { at += ms; for (const x of timers.filter(y => y.at <= at)) { timers = timers.filter(y => y !== x); x.f(); } }, say = () => ctl.bookScene().toast?.text || '';
  ctl.start(); await tick(); ctl.bookScene(); await tick(); ctl.book({ act: 'dropFile', id: 'f1' }); await tick(); assert.match(say(), /남의것\.xls/); pass(30000); assert.match(say(), /남의것\.xls/, '보통 알림보다 오래 둔다');
  ctl.book({ act: 'cat', id: ROWS[0].id, value: '광고' }); await tick(); assert.match(say(), /광고/); pass(8000); assert.match(say(), /남의것\.xls/); assert.equal(ctl.bookScene().toast.undo, true); ctl.book({ act: 'undo' }); await tick(); assert.equal(JSON.stringify(calls.at(-1)).includes('u1'), true); pass(8000); assert.equal(say(), '', '되돌린 알림은 다시 서지 않는다');
  ctl.book({ act: 'dropFile', id: 'f2' }); await tick(); pass(61000); assert.equal(say(), ''); ctl.dispose();
});
test('적다가 다른 거래를 보러 가셨던 글은 다시 여실 때 남아 있고, 그만두시거나 다른 것을 적으실 때는 비어 있다', async () => {
  const snapNow = snap(), ctl = createTaxCtl({ api: { snapshot: async () => snapNow, ledger: async () => book(ROWS), act: async () => ({ ok: true, snap: snapNow }) }, account: () => 'a', setTimer: () => 0, clearTimer() {}, openBook: () => true }), tick = () => new Promise(r => setImmediate(r));
  ctl.start(); await tick(); ctl.bookScene(); await tick(); const name = () => ctl.bookScene().form?.fields.find(f => f.key === 'name').value || '';
  ctl.book({ act: 'form', kind: 'pay' }); ctl.book({ act: 'sel', id: ROWS[0].id, draft: { name: '김보조', pay: '300,000' } }); assert.equal(ctl.bookScene().form, null); ctl.book({ act: 'form', kind: 'add' }); assert.equal(name(), ''); ctl.book({ act: 'form', kind: 'pay' }); assert.equal(name(), '김보조');
  ctl.book({ act: 'close' }); ctl.book({ act: 'form', kind: 'pay' }); assert.equal(name(), ''); ctl.dispose();
});
test('적던 글은 거래를 누를 때 함께 나가고, 보수 금액 아래의 계산은 창 폭이 바뀌어도 남는다', () => {
  let sized; const st = stage(createTaxBookView, w => { w.ResizeObserver = class { constructor(f) { sized = f; } observe() {} disconnect() {} }; }), draw = (more = {}) => st.view.render({ ...buildBook({ data: book([row('r1', { name: '가' }), row('r2', { name: '나' })]), snap: snap(), ui: bui(more) }), account: 'm' }), side = () => st.host.querySelector('.tb-d');
  draw({ form: { kind: 'pay', fail: '' } }); const pay = [...side().querySelectorAll('[data-k]')].find(n => n.dataset.k === 'pay'); pay.value = '300,000'; st.window.innerWidth = 390; sized(); draw({ form: { kind: 'pay', fail: '' }, narrow: true, sheet: true });
  assert.equal([...side().querySelectorAll('[data-k]')].find(n => n.dataset.k === 'pay').value, '300,000'); assert.match(side().querySelector('.calc').textContent, /9,900원을 떼고 290,100원을/);
  const tr = st.host.querySelector('.tr'); tr.dispatchEvent(new st.window.Event('click', { bubbles: true, cancelable: true })); assert.equal(st.sent.at(-1).act, 'sel'); assert.equal(st.sent.at(-1).draft.pay, '300,000'); st.view.dispose();
});
test('겹친 파일에 적힌 날짜나 금액이 장부와 다르면 그 파일의 값을 보인다', () => {
  const raws = [{ kind: 'biz', file: '1.csv', fid: 'a', line: 2, date: '2026-09-03', g: 55000 }, { kind: 'biz', file: '2.csv', fid: 'b', line: 2, date: '2026-09-04', g: 50000, twin: true }, { kind: 'biz', file: '3.csv', fid: 'c', line: 2, date: '2026-09-03', g: 55000, twin: true }];
  const d = buildBook({ data: book([row('r1', { name: '가', io: 'out', g: 55000, date: '2026-09-03', raws })]), snap: snap(), ui: bui({ sel: 'r1' }) }).detail.raws.map(r => r.text); assert.match(d[1], /이 파일에는 9월 4일 50,000원으로 적혀 있습니다/); assert.match(d[2], /같은 거래/);
});
test('문을 연 달은 짐작 때문에 세금이 더 나왔을 때만 여쭙고, 고르시면 바로 보낸다. 고르신 달은 내 가게에서 고친다', async () => {
  const now = snap().now, vat = more => taxRows(snap({ now: { ...now, vat: { ...now.vat, ...more } } }), ui()).find(r => r.id === 'ops:tax-vat').detail.blocks, pick = blocks => blocks.flatMap(b => b.fields || []).find(f => f.key === 'tax:born');
  assert.equal(pick(vat({})), undefined); const f = pick(vat({ early: true, when: '2026-03' })); assert.deepEqual(f.options.map(o => o.label), ['고르기', '2026년 1월', '2026년 2월', '2026년 3월', '2025년이나 그 전']);
  assert.match(JSON.stringify(vat({ early: true, when: '2026-03' })), /3월에 처음 파셔서/); const gap = vat({ held: 143000, when: '2025-07' }); assert.match(JSON.stringify(gap), /2025년 7월보다 앞의 매출이 없어.*그달에 문을 여셨으면 143,000원을 덜 내십니다/); assert.deepEqual([1, 8].map(i => pick(gap).options.at(i).value).concat(pick(gap).options.length), ['2025-01', '2024', 9]); assert.match(JSON.stringify(vat({ held: 143000 })), /2025년 자료가 모자라/); assert.deepEqual(bornOptions(2026, '2027-01', '2024-05').map(o => o.value).filter((v, i, l) => i < 3 || i > l.length - 3), ['', '2024-05', '2026-01', '2027-01', '2025']);
  const tick = () => new Promise(r => setImmediate(r)), sent = [], ctl = createTaxCtl({ api: { snapshot: async () => snap({ kind: { type: 'normal', known: true, corp: false, trade: false, born: '2026-03', runs: 1, rate: 0, no: '', name: '' } }), act: async x => { sent.push(x); return { ok: true }; } }, account: () => 'a', setTimer: () => 0, clearTimer() {} }); await ctl.read();
  ctl.field('tax:born', '2026-02'); await tick(); assert.deepEqual(sent.map(x => [x.do, x.month]), [['born', '2026-02']]); const biz = () => ctl.shopSections().find(x => x.key === 'biz'); assert.equal(biz().rows.find(r => r.k === 'born').text, '2026년 3월');
  ctl.shopAct('tax:open'); assert.equal(biz().form.fields.find(x => x.key === 'born').value, '2026-03'); ctl.shopAct('tax:save', { kind: 'normal', trade: 'shop', born: '2025', name: '', to: '' }); await tick(); await tick(); assert.deepEqual(sent.filter(x => x.do === 'born').at(-1).month, '2025'); ctl.dispose();
});
/* 2026-12-23에 새로 지킨 것 */
test('사업자에게만 파는 간이과세자에게는 문을 연 달을 여쭙는 까닭을 그대로 말하고, 미리 낸 부가세가 있으면 더 돌려받으실 수 있다고 알린다', () => {
  const now = snap().now, vat = more => taxRows(snap({ now: { ...now, vat: { ...now.vat, ...more } } }), ui()).find(r => r.id === 'ops:tax-vat').detail.blocks;
  const fresh = JSON.stringify(vat({ held: 143000, fresh: true, when: '2026-03' })); assert.match(fresh, /사업자에게만 파는 간이과세자는 문을 여신 지 얼마 되지 않았거나 한 해 매출이 4,800만 원에 못 미칠 때만.*3월에 문을 여셨으면 143,000원까지 덜 내실 수 있습니다/); assert.doesNotMatch(fresh, /10억/);
  assert.match(JSON.stringify(vat({ held: 143000, fresh: true })), /상반기 카드 매출 공제는 2024년 매출이 4,800만 원에 못 미쳤을 때만 있습니다/);
  assert.match(JSON.stringify(vat({ early: true, when: '2026-03', prepaid: 600000 })), /낼 부가세가 없거나 미리 내신 부가세를 더 돌려받으실 수도 있습니다/); assert.match(JSON.stringify(vat({ early: true, when: '2026-03', prepaid: 0 })), /낼 부가세가 없을 수도 있습니다/);
});
test('지난 신고 기한은 지났다고 말하고, 낼 금액이 바뀌면 넘긴 줄이 다시 선다', () => {
  const at = (today, due = file.vat.due) => taxRows(snap({ today, filing: { ...file, vat: { ...file.vat, due } }, cover: true }), ui()).find(r => r.id === 'ops:tax-file'), big = r => r.detail.blocks[0].lines[0];
  const late = at('2027-01-28'); assert.deepEqual([late.title, late.line, late.meta, big(late)], ['부가세 신고 기한이 지났습니다', '이미 신고하셨으면 「신고했어요」를 눌러 주세요.', '기한 지남', '1월 25일 기한이 지났습니다']); assert.notEqual(late.fp, at('2027-01-25').fp, '기한 전에 넘기셨어도 지나면 다시 선다'); assert.doesNotMatch(JSON.stringify(late), /오늘 1월 25일|오늘까지/);
  assert.deepEqual([at('2027-01-25').meta, at('2027-01-24').meta], ['오늘까지', '1일 남음']); assert.notEqual(at('2027-01-12').fp, at('2027-01-12', 1).fp);
});
test('신고할 기간에 빠진 자료가 있으면 금액보다 그것을 먼저 말하고 「파일 넣기」가 다음에 누를 단추가 된다', () => {
  const on = (g, u = {}, today = '2027-01-20', kind = {}) => { const s = snap({ today, filing: { ...file, gaps: g && LACK(g) }, cover: true }); s.kind = { ...s.kind, ...kind }; const r = taxRows(s, ui(u)).find(v => v.id === 'ops:tax-file'); assert.deepEqual(validateItem(r), []); return r; };
  const told = r => (r.detail.blocks.find(b => b.t === 'alerts')?.rows || []).map(v => v.text), go = r => r.detail.acts.filter(a => a.go).map(a => a.label), own = r => r.detail.acts.filter(a => !a.block).map(a => a.label), all = { kinds: ['io', 'card', 'bank'], day: '2026-12-19', all: true };
  let r = on(null); assert.match(r.line, /^1월 25일까지 [\d,]+원을 내면 됩니다\.$/); assert.deepEqual(go(r), ['파일 만들고 메일 쓰기']); assert.match(told(r)[0], /^아직 정하지 않은 거래/);
  r = on({ late: all }); assert.equal(r.line, '빠진 자료를 넣으시면 낼 금액이 정해집니다.'); assert.deepEqual([go(r), own(r), told(r)[0]], [['파일 넣기'], ['파일 넣기', '파일 만들고 메일 쓰기', '보냈어요', '장부 보기'], '넣어 주신 자료는 12월 19일에 받으신 것까지라 그 뒤의 거래가 장부에 없습니다. 12월 31일까지로 다시 받아 넣어 주세요. 겹치는 거래는 한 번만 셉니다.']);
  // 직접 신고하시는 분이 홈택스를 이미 여셨으면 다음은 「신고했어요」다
  assert.deepEqual([go(on({ late: all }, { way: 'b' })), go(on({ late: all }, { way: 'b', opened: true })), own(on({ late: all }, { way: 'b' }))], [['파일 넣기'], ['신고했어요'], ['파일 넣기', '홈택스 열기', '신고했어요', '장부 보기']]);
  // 카드 자료가 올라오기 전이면 받으셔도 없으니, 올라올 날을 말하고 그날까지 내려 두시게 한다. 그날이 오면 지문이 바뀌어 내려 두신 줄이 다시 선다
  const w = on({ late: all, wait: '2027-01-15' }, {}, '2027-01-06'); assert.equal(w.line, '12월 카드 자료는 1월 15일쯤 올라옵니다.'); assert.deepEqual([go(w), own(w), w.detail.blocks.find(b => b.t === 'alerts').rows[0].act], [['1월 15일에 다시 보기'], ['1월 15일에 다시 보기', '파일 만들고 메일 쓰기', '보냈어요', '장부 보기'], 'files']); assert.deepEqual([w.detail.acts[0].run, w.detail.acts[0].kind, go(on({ late: all, wait: '2027-01-15' }, { way: 'b', opened: true }, '2027-01-06'))], [{ ledger: 'skip' }, 'skip', ['신고했어요']]); assert.match(told(w)[0], /장부에 없습니다\. 12월 카드 자료는 1월 15일쯤 홈택스에 올라옵니다\. 그 뒤에 한 번에 받아 넣으시면 됩니다\./); assert.equal(new Set([w.fp, r.fp, on(null).fp]).size, 3);
  assert.deepEqual(told(on({ late: { kinds: ['card'], day: '2026-12-19', all: false }, thin: [{ months: ['2026-08', '2026-10'], kinds: ['bank'] }], torn: [{ months: ['2026-07', '2026-08', '2026-09'], kinds: ['cash', 'biz', 'bank'] }], empty: ['2026-11'] })).slice(0, 4), [
    '카드 매출은 12월 19일에 받으신 것까지라 그 뒤의 거래가 장부에 없습니다. 12월 31일까지로 다시 받아 넣어 주세요. 겹치는 거래는 한 번만 셉니다.', '8월과 10월 통장 거래내역이 장부에 없습니다. 그달의 파일을 받아 넣어 주세요.',
    '7월부터 9월까지 현금영수증 매출, 사업용 카드로 쓴 돈과 통장 거래내역은 달이 다 가기 전에 받으신 것뿐이라 남은 날의 거래가 장부에 없습니다. 그달을 말일까지로 다시 받아 넣어 주세요.', '11월 거래가 장부에 없습니다. 그때도 장사하셨으면 그달의 파일을 넣어 주세요.']);
  assert.equal(told(on({ thin: [{ months: ['2026-12'], kinds: ['card'] }], wait: '2027-01-15' }, {}, '2027-01-06'))[0], '12월 카드 매출이 장부에 없습니다. 12월 카드 자료는 1월 15일쯤 홈택스에 올라옵니다. 그 뒤에 한 번에 받아 넣으시면 됩니다.');
  // 세금계산서는 다음 달 10일까지 더 끊는다. 일찍 받으신 것에는 뒤늦게 온 것이 없을 수 있어 알리기만 하고, 다음에 누를 단추는 그대로 둔다
  const early = (bills, until, today) => { const r = on({ bills, until, sure: false }, {}, today); assert.deepEqual(go(r), ['파일 만들고 메일 쓰기']); return told(r)[0]; }, dec = [{ months: ['2026-12'], kinds: ['ii'] }];
  assert.deepEqual([early(dec, '2027-01-11', '2027-01-06'), early(dec, ''), early([{ months: ['2026-10', '2026-11', '2026-12'], kinds: ['io', 'ii'] }], '')], ['12월 매입 세금계산서는 1월 11일까지 더 발급될 수 있습니다. 그 뒤에 다시 받아 넣어 주세요. 겹치는 거래는 한 번만 셉니다.', '12월 매입 세금계산서는 다음 달 10일이 지나기 전에 받으신 것이라 그 뒤에 발급된 것이 빠졌을 수 있습니다. 그달의 것을 다시 받아 넣어 주세요. 겹치는 거래는 한 번만 셉니다.',
    '10월부터 12월까지 매출 세금계산서와 매입 세금계산서는 다음 달 10일이 지나기 전에 받으신 것이라 그 뒤에 발급된 것이 빠졌을 수 있습니다. 그달의 것을 다시 받아 넣어 주세요. 겹치는 거래는 한 번만 셉니다.']);
  // 문을 열기 전일 수 있는 달만 비었으면 하시던 대로 두고, 개업한 달을 고르시게 한다. 이미 아는 가게에는 여쭙지 않는다
  const born = r => r.detail.blocks.find(b => b.id === 'born')?.fields[0], b = on({ before: ['2026-07', '2026-08'], sure: false }); assert.deepEqual([go(b), told(b)[0], born(b).options.map(o => o.value).slice(-3)], [['파일 만들고 메일 쓰기'], '9월보다 앞의 거래는 장부에 없습니다. 그 전에도 장사하셨으면 그때의 파일을 넣어 주세요.', ['2026-08', '2026-09', '2025']]); assert.match(b.line, /내면 됩니다/); assert.equal(born(on({ before: ['2026-07'], sure: false }, {}, '2027-01-20', { born: '2025' })), undefined);
  // 세무사님께 드리는 글도 같은 것을 말한다
  const mail = g => on(g).detail.blocks.find(b => b.id === 'text').fields[0].value; assert.match(mail({ late: all }), /원입니다\. 자료는 12월 19일에 받은 것까지라 그 뒤의 거래는 들어 있지 않습니다\. 아직 정하지 못한/); assert.match(mail({ thin: [{ months: ['2026-12'], kinds: ['card'] }] }), /12월 카드 매출은 아직 들어 있지 않습니다\./); assert.doesNotMatch(mail(null), /들어 있지/);
});
test('지난달 자료가 달 가운데까지면 무엇이 언제까지인지 말하고 그달을 처음부터 다시 받으시게 한다', () => {
  const r = (since, today = '2026-12-19') => taxRows(snap({ today, need: 'rest', since }), ui()).find(v => v.id === 'ops:tax-files'), a = r({ kinds: ['card', 'bank'], day: '2026-11-17', all: true }); assert.deepEqual([a.title, a.line], ['11월 홈택스와 통장 파일 넣기', '11월 17일 뒤의 거래가 아직 장부에 없습니다.']); assert.match(a.detail.lead, /^11월을 1일부터 말일까지로 다시 받아 .* 겹쳐도 한 번만 셉니다\.$/);
  assert.deepEqual([r({ kinds: ['card'], day: '2026-11-17', all: false }).line, r({ kinds: ['io', 'ii'], day: '2026-12-03', all: false }, '2027-01-16').line], ['11월 17일 뒤의 카드 매출이 아직 장부에 없습니다.', '12월 3일 뒤의 매출 세금계산서와 매입 세금계산서가 아직 장부에 없습니다.']);
});
test('기한이 지난 신고는 오늘 내면 붙는 가산세와 덜어 주는 기간을 말하고, 맡기시든 직접 하시든 「신고했어요」로 적는다', () => {
  const on = (more, u, days = 3, due = file.vat.due) => { const h = { ...file, vat: { ...file.vat, due }, late: { days, months: days > 31 ? 2 : 1, fine: due ? 11550 : 0 }, ...more }; return taxRows(snap({ today: '2027-01-28', filing: h, cover: true }), ui(u)).find(r => r.id === 'ops:tax-file'); }, alert = r => r.detail.blocks.find(b => b.t === 'alerts').rows[0].text, own = r => r.detail.acts.filter(a => !a.block).map(a => a.label);
  const r = on(); assert.deepEqual(validateItem(r), []); assert.deepEqual(r.detail.blocks[0].lines, ['1월 25일 기한이 지났습니다', '오늘 신고하고 내시면 가산세가 약 11,600원 더 붙습니다']); assert.deepEqual([own(r), own(on({}, { way: 'b' }))], [['파일 만들고 메일 쓰기', '신고했어요', '장부 보기'], ['홈택스 열기', '신고했어요', '장부 보기']]);
  assert.deepEqual([3, 20, 40].map(d => alert(on({}, {}, d)).split(' 홈택스')[0]), ['늦은 신고 가산세는 기한 뒤 일주일 안에 신고하시면 4분의 3을, 한 달 안이면 절반을 덜어 줍니다.', '늦은 신고 가산세는 기한 뒤 한 달 안에 신고하시면 절반을 덜어 줍니다.', '늦은 신고 가산세는 기한 뒤 석 달 안에 신고하시면 30%를 덜어 줍니다.']);
  const none = on({}, {}, 3, 0); assert.deepEqual([alert(none), none.detail.blocks[0].lines.length], ['홈택스에서는 「기한후신고」로 신고합니다.', 1]); assert.match(none.detail.lead, /낼 부가세가 없어도 신고는 하셔야 합니다/); assert.match(on({ part: true, key: '2026H1' }).detail.lead, /^간이과세자도 상반기에 세금계산서를 발급하셨으면/);
  // 기한이 지난 기간의 부가세는 낼 달로 부르지 않는다
  const asks = taxRows(snap({ today: '2027-01-28', filing: { ...file, late: { days: 3, months: 1, fine: 1 } }, cover: true }), ui()).find(r => r.id === 'ops:tax-asks'); assert.match(asks.detail.lead, /고르실 때마다 하반기 부가세가 바로 바뀝니다/); assert.equal(asks.detail.blocks[0].label, '하반기 부가세 예상');
});
test('뒤에 남은 물음 수는 정하지 않은 것만 세고, 문을 연 달은 앞 해의 달까지 1월에도 다 고를 수 있다', async () => {
  const q = i => ({ ...half().asks[0], key: 'k' + i, title: '가게 ' + i, open: false, pick: half().asks[0].a[0] }), r = asksRow(snap({ now: half({ asks: Array.from({ length: 15 }, (_, i) => q(i)) }) }), ui());
  assert.equal(r.detail.acts.find(a => a.id === 'asked').label, '다 골랐어요'); assert.doesNotMatch(JSON.stringify(r.detail.blocks), /더 나옵니다/);
  const ctl = createTaxCtl({ api: { snapshot: async () => snap({ today: '2027-01-12', filing: file, cover: true, kind: { type: 'normal', known: true, corp: false, trade: false, born: '', runs: 1, rate: 0, no: '', name: '' } }), act: async () => ({ ok: true }) }, account: () => 'a', setTimer: () => 0, clearTimer() {} }); await ctl.read(); ctl.shopAct('tax:open');
  const all = ctl.shopSections().find(x => x.key === 'biz').form.fields.find(x => x.key === 'born').options.map(o => o.value); assert.deepEqual([all[1], all.includes('2025-10'), all.at(-2), all.at(-1), all.length], ['2025-01', true, '2027-01', '2024', 27]); ctl.dispose();
});
test('다른 해의 장부를 읽지 못하면 앞 해의 표를 그 해의 것처럼 두지 않고, 다시 읽으면 그 해가 선다', async () => {
  let down = false; const ctl = createTaxCtl({ api: { snapshot: async () => snap(), ledger: async (x = {}) => { if (down) throw new Error('못 읽음'); return book(ROWS, { year: x.year || '2026', years: ['2026', '2025'] }); }, act: async () => ({ ok: true }) }, account: () => 'a', setTimer: () => 0, clearTimer() {}, openBook: () => true }), tick = async () => { for (let i = 0; i < 4; i++) await new Promise(r => setImmediate(r)); };
  ctl.start(); await tick(); ctl.bookScene(); await tick(); assert.equal(ctl.bookScene().year, '2026'); down = true; ctl.book({ act: 'year', year: '2025' }); assert.equal(ctl.bookScene().state, 'ready', '읽는 동안에는 보시던 표를 둔다'); await tick(); assert.equal(ctl.bookScene().state, 'failed');
  down = false; ctl.book({ act: 'retry' }); ctl.bookScene(); await tick(); assert.deepEqual([ctl.bookScene().state, ctl.bookScene().year], ['ready', '2025']); ctl.dispose();
});
test('Esc는 맨 위에 열린 것부터 닫고 찾던 말은 마지막에 지우며, 날짜와 세금의 조사가 맞다', () => {
  const esc = (more, q, width = 1440) => { const st = stage(createTaxBookView); st.window.innerWidth = width; st.view.render({ ...buildBook({ data: book([row('r1', { name: '가상손님' })]), snap: snap(), ui: bui({ q, ...more }) }), account: 'm' }); const box = st.host.querySelector('.tb-q input'); box.value = q; st.host.querySelector('.tb-rows').dispatchEvent(new MiniKeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })); st.view.dispose(); return [st.sent.at(-1)?.act, box.value]; };
  assert.deepEqual([esc({ form: { kind: 'add', fail: '' } }, '가상'), esc({ narrow: true, sel: 'r1', sheet: true }, '가상', 390), esc({}, '가상')], [['close', '가상'], ['back', '가상'], ['q', '']]);
  const raws = [{ kind: 'biz', file: '1.csv', fid: 'a', line: 2, date: '2026-09-03', g: 55000 }, { kind: 'biz', file: '2.csv', fid: 'b', line: 2, date: '2026-09-04', g: 55000, twin: true }], text = more => JSON.stringify(buildBook({ data: book([row('r1', { io: 'out', g: 55000, date: '2026-09-03', raws, ...more })]), snap: snap(), ui: bui({ sel: 'r1' }) }).detail);
  assert.match(text({}), /이 파일에는 9월 4일로 적혀 있습니다/); assert.match(text({ pay: true, got: 53000, why: '' }), /세금을 떼고 53,000원/); assert.match(text({ pay: true, got: 53185, why: '3.3%' }), /세금 3\.3%를 떼고 53,185원/);
});
test('장부는 연 자리로 돌아간다. 사무실에서 연 방과 장부를 오가도 사무실이고, 오늘에서 다시 연 장부는 내 가게의 옛 단추로 초점을 옮기지 않는다', async t => {
  const h = await boot(t); await h.until(() => h.rows().includes('ops:tax-files'), '파일 줄'); const go = key => h.face.handle('oneclick-run', { kind: 'room', key }), back = () => h.last().room.subnav?.back?.key;
  h.face.handle('subnav', 'more'); await h.settle(); go('subs'); await h.settle(); assert.deepEqual([h.last().room.prog, back()], ['subs', 'more']);
  go('ledger'); await h.settle(); assert.deepEqual([h.last().room.prog, back()], ['ledger', 'more']); go('subs'); await h.settle(); assert.deepEqual([h.last().room.prog, back()], ['subs', 'more']);
  h.face.handle('subnav', 'setup'); await h.settle(); h.face.handle('shop', 'room:ledger'); await h.settle(); assert.deepEqual([h.last().room.prog, back()], ['ledger', 'setup']);
  h.face.handle('subnav', 'oneclick'); await h.settle(); go('ledger'); await h.settle(); assert.equal(back(), 'oneclick'); h.face.handle('subnav', 'setup'); await h.settle(); assert.equal(h.last().focus, 'shop');
});
test('넣은 파일마다 달마다 얼마로 읽었는지 보이고, 처음 보는 모양이면 그 금액이 맞는지 한 번 여쭌다', () => {
  const m = (kind, month, g) => ({ kind, month, g }), long = Array.from({ length: 14 }, (_, i) => m('bank', `2026-${String(i % 12 + 1).padStart(2, '0')}`, 1000 * (i + 1)));
  const [got] = taxRows(snap(), read([{ ok: true, kind: 'card', n: 5, added: 5, name: '두 해.csv', months: [m('card', '2025-12', 11000), m('card', '2026-01', 22000), m('biz', '2026-01', 5000)] }, { ok: true, kind: 'bank', n: 3, added: 3, name: '통장.csv', months: long }, { ok: true, kind: 'bank', n: 1, added: 1, name: '나간 돈만.csv', months: [] }])), rows = got.detail.blocks.find(b => b.t === 'files' && b.title === '달마다 읽은 금액').rows.map(r => r.text);
  assert.equal(rows[0], '카드 매출 2025년 12월 11,000원, 2026년 1월 22,000원. 사업용 카드로 쓴 돈 2026년 1월 5,000원'); assert.match(rows[1], /^통장에 들어온 돈 1월 1,000원, .*12월 12,000원, 그 밖에 2달$/); assert.equal(rows[2], '통장 거래내역 1줄');
  const doubt = { id: 'f1', name: '모음.csv', off: false, months: [m('card', '2026-08', 110000), m('biz', '2026-08', 5000)] }, of = d => taxRows(snap({ doubts: d }), ui()).find(r => r.id === 'ops:tax-files');
  const ask1 = of([doubt]); assert.deepEqual([ask1.title, ask1.line, ask1.detail.acts.map(a => a.label)], ['읽은 금액이 맞는지 확인하기', '모음.csv', ['네, 맞습니다', '금액이 다릅니다']]); assert.deepEqual(ask1.detail.blocks.find(b => b.t === 'table').rows, [['8월 카드 매출', '110,000원'], ['8월 사업용 카드로 쓴 돈', '5,000원']]);
  assert.match(JSON.stringify(ask1.detail), /매출은 모두 세었습니다\. 지출에 든 부가세는 아직 빼지 않았습니다/); assert.match(JSON.stringify(ask1.detail), /같은 모양의 파일은 다음부터 여쭙지 않습니다/);
  const off = of([{ ...doubt, off: true, months: Array.from({ length: 26 }, (_, i) => m('card', `${2024 + Math.floor(i / 12)}-${String(i % 12 + 1).padStart(2, '0')}`, 100)) }, doubt]); assert.match(off.detail.lead, /파일에 적힌 합계로 맞춰 보지 못했습니다/); assert.equal(off.meta, '파일 2개'); assert.deepEqual(off.detail.blocks.find(b => b.t === 'table').rows.at(-1), ['그 밖에 2달', '200원']); assert.doesNotMatch(JSON.stringify(off.detail), /다음부터 여쭙지 않습니다/);
  // 낼 부가세와 신고하기 줄은 아직 확인하지 않으신 파일이 있다고 말하고, 확인하러 갈 자리를 준다
  for (const [s, id] of [[snap({ doubts: [doubt] }), 'ops:tax-vat'], [snap({ today: '2027-01-12', filing: file, cover: true, doubts: [doubt] }), 'ops:tax-file-2026H2']]) { const r = taxRows(s, ui()).find(x => x.id.startsWith(id.slice(0, 11)) && JSON.stringify(x).includes('확인하러 가기')); assert.ok(r, id); assert.match(JSON.stringify(r.detail), /읽은 금액을 아직 확인하지 않으신 파일 1개도 세금이 더 나오는 쪽으로 세었습니다/); }
});
test('처음 보는 모양의 파일은 오늘 목록에서 확인받고, 다르다고 하시면 같은 줄에서 칸을 다시 고른다', async t => {
  const h = await boot(t), odd = F.csv([['단말기 매출 모음'], ['매출일', '카드종류', '승인번호', '결제금액', '실제금액'], ['2026-12-03', '신한카드', '1', '11000', '110000'], ['2026-12-04', '신한카드', '2', '22000', '220000']]); await h.until(() => h.rows().includes('ops:tax-files'), '파일 줄');
  const f = path.join(h.x.dir, '모음.csv'); fs.writeFileSync(f, '\uFEFF' + odd); h.x.picked = [f]; const row = () => h.bands().find(r => r.id === 'ops:tax-files')?.title, outG = async () => (await h.tax.snapshot()).now.vat.outG;
  await h.press('ops:tax-files', 'files'); await h.until(() => h.today().detail?.blocks.some(b => b.title === '달마다 읽은 금액'), '읽은 결과'); assert.match(JSON.stringify(h.today().detail.blocks), /12월 33,000원/);
  await h.press('ops:tax-files', 'seen'); await h.until(() => row() === '읽은 금액이 맞는지 확인하기', '확인할 줄'); assert.equal(await outG(), 33000);
  await h.press('ops:tax-files', 'wrong'); await h.until(() => row() === '금액이 든 칸 다시 고르기', '다시 고를 줄'); assert.match(JSON.stringify(h.today()), /장부에서 이 파일 빼기/);
  const u = (await h.tax.snapshot()).unknown[0], key = u.at.total === undefined ? 'inn' : 'total', field = () => h.today().detail.blocks.find(b => b.t === 'fields').fields.find(x => x.key === 'tax:map:' + key); assert.equal(field().value, String(u.head.indexOf('결제금액')), '지금 읽은 칸이 골라져 있다');
  assert.equal(h.face.handle('today-list', { act: 'field', key: 'tax:map:' + key, value: String(u.head.indexOf('실제금액')) }), true); await h.wait(4);
  await h.press('ops:tax-files', 'map'); await h.until(() => row() !== '금액이 든 칸 다시 고르기', '새 칸으로 읽음'); assert.equal(await outG(), 330000);
});
test('읽은 금액을 여쭐 때 산 것과 판 것을 바로 말하고, 합계만 어긋난 파일을 처음 보는 모양이라고 하지 않는다', () => {
  const m = (kind, g = 110000) => ({ kind, month: '2026-11', g }), f = (months, off = false) => ({ id: 'f1', name: '받은 파일.xlsx', off, months }), say = x => JSON.stringify(taxRows(snap({ doubts: [x] }), ui()).find(r => /읽은 금액/.test(r.title)).detail);
  for (const kind of ['biz', 'ii', 'mail']) { assert.match(say(f([m(kind)])), /지출에 든 부가세는 아직 빼지 않았습니다/, kind); assert.doesNotMatch(say(f([m(kind)])), /매출은 모두 세었습니다/, kind); }
  for (const kind of ['io', 'card', 'cash', 'bank']) { assert.match(say(f([m(kind)])), /매출은 모두 세었습니다/, kind); assert.doesNotMatch(say(f([m(kind)])), /지출에 든/, kind); }
  assert.match(say(f([m('card'), m('ii')])), /매출은 모두 세었습니다\. 지출에 든/);
  const read = doubts => JSON.stringify(taxRows(snap({ doubts }), ui({ result: { at: 1, files: [{ name: '받은 파일.xlsx', ok: true, code: '', kind: 'card', n: 3, months: [m('card')] }] } }))[0].detail);
  assert.match(read([f([m('card')])]), /처음 보는 모양의 파일이 있습니다/); assert.doesNotMatch(read([f([m('card')], true)]), /처음 보는 모양/); assert.match(read([f([m('card')], true)]), /합계와 맞춰 보지 못한 파일/);
});
test('지난 날에 보낸 보수를 적으시면 낼 기한이 지났거나 며칠 안 남은 것을 그대로 말한다', () => {
  assert.match(dueSay('2027-01-11', '2026-12-19'), /1월 11일까지 내시면 됩니다\. 일주일 전에/); assert.match(dueSay('2027-01-11', '2027-01-04'), /1월 11일까지.*함께 올려 둡니다/); assert.doesNotMatch(dueSay('2027-01-11', '2027-01-04'), /일주일/);
  const late = dueSay('2026-12-10', '2026-12-19'); assert.match(late, /기한은 지났습니다/); assert.doesNotMatch(late, /일주일|내시면 됩니다/);
  const note = d => taxRows(snap({ today: '2026-12-19', wageMonths: [{ month: '2026-12', rate: 3, due: '2027-01-11' }, { month: '2026-11', rate: 3, due: '2026-12-10' }], pays: [pay] }), ui({ fields: d ? { ['tax:sent:' + pay.id]: d } : {} })).find(r => /보내기$/.test(r.title)).detail.note;
  assert.match(note(), /1월 10일이 쉬는 날이라 뗀 세금은 1월 11일까지/); assert.match(note('2026-11-25'), /12월 10일 기한은 지났습니다/);
  // 좁은 창의 알림은 두 줄이다. 「장부에 적었습니다.」 뒤에 한 문장만 선다
  for (const [due, want] of [['2027-01-11', '뗀 세금은 1월 11일까지 내시면 됩니다.'], ['2026-12-10', '뗀 세금은 기한이 지나 오늘 내시는 편이 낫습니다.']]) assert.equal(dueShort(due, '2026-12-19'), want);
});
test('빼 줄 부가세가 없으면 막대에 빼기 없이 0이라고 적는다', () => {
  const now = snap().now, rows = taxRows(snap({ showVat: true, now: { ...now, vat: { ...now.vat, inn: 0, innN: 0 } } }), ui()).find(r => r.id === 'ops:tax-vat').detail.blocks.find(b => b.t === 'bars').rows;
  assert.equal(rows.find(r => r.act === 'bar.ded').text, '0'); assert.doesNotMatch(JSON.stringify(rows), /"-0"/);
});
test('겹친 파일의 날짜나 금액이 다르면 다르다고 말하고, 화면에 적힌 대로 빼기를 붙여 찾아도 나온다', () => {
  const two = g => row('t', { io: 'out', g: 50000, raws: [{ kind: 'biz', line: 2, file: 'ㄱ.csv', date: '2026-12-01', g: 50000, name: '만든상회' }, { kind: 'biz', line: 5, file: 'ㄴ.csv', date: '2026-12-01', g, name: '만든상회', twin: true }] }), from = g => buildBook({ data: book([two(g)]), snap: snap(), ui: bui({ sel: 't' }) }).detail.from;
  assert.match(from(50000), /날짜와 금액이 맞아/); assert.doesNotMatch(from(50500), /날짜와 금액이 맞아/); assert.match(from(50500), /한 번만 셌습니다.*조금 다릅니다/);
  for (const q of ['−50,000', '-50,000', '50,000원', '50000']) assert.deepEqual(buildBook({ data: book([two(50000), row('z', { g: 7000 })]), snap: snap(), ui: bui({ q }) }).rows.map(r => r.id), ['t'], q);
});
test('적으신 거래가 목록에 들어오면 그 줄이 보이게 옮기고, 고르지 않으셨으면 보시던 자리를 그대로 둔다', () => {
  const st = stage(createTaxBookView), many = Array.from({ length: 300 }, (_, i) => row('r' + i, { name: '손님 ' + i, date: `2026-${String(1 + Math.floor(i / 30)).padStart(2, '0')}-05` })), list = () => st.host.querySelector('.tb-rows');
  const draw = (rows, more = {}) => st.view.render({ ...buildBook({ data: book(rows), snap: snap(), ui: bui(more) }), account: 'm' });
  draw(many); assert.equal(list().scrollTop, 0);
  // 장부가 다시 읽히기 전에 고른 것부터 정해진다
  const more = [...many.slice(0, 60), row('new', { name: '적은 거래', date: '2026-02-05' }), ...many.slice(60)];
  draw(many, { sel: 'new' }); assert.equal(list().scrollTop, 0); draw(more, { sel: 'new' }); assert.ok(list().scrollTop > 2000, '적은 줄로 옮겨 간다'); assert.ok([...st.host.querySelectorAll('.tr')].some(n => /적은 거래/.test(n.textContent)));
  // 같은 거래를 고른 채로 다시 그려도 손수 옮기신 자리는 그대로다
  list().scrollTop = 500; draw(more, { sel: 'new' }); assert.equal(list().scrollTop, 500); draw([...more, row('top', { date: '2026-12-31' })]); assert.equal(list().scrollTop, 500, '고르지 않으셨으면 새 거래가 와도 보시던 자리다');
  st.view.dispose();
});
test('장부를 여는 중이거나 못 열었을 때는 「/」가 가려진 찾기 칸으로 가지 않는다', () => {
  const st = stage(createTaxBookView); st.view.render({ ...buildBook({ data: null, ui: bui(), state: 'failed' }), account: 'm' });
  const e = new MiniKeyboardEvent('keydown', { key: '/', bubbles: true, cancelable: true }); st.document.dispatchEvent(e); assert.equal(e.defaultPrevented, false); st.view.dispose();
});
test('한 번 못 읽은 장부도 거래를 바꾸거나 그 해를 다시 누르면 다시 읽는다', async () => {
  const asked = [], did = []; let bad = false; const api = { snapshot: async () => ({ ok: true, ...snap() }), ledger: async i => { asked.push(i.year || ''); return bad ? { ok: false } : { ...book(ROWS), year: i.year || '2026', years: ['2025', '2026'] }; }, act: async i => { did.push(i); return { ok: true, snap: snap() }; }, drop: async () => ({ ok: false }), onChanged: () => () => {} };
  const settle = async () => { for (let i = 0; i < 12; i++) await new Promise(r => setImmediate(r)); }, ctl = createTaxCtl({ api, account: () => 'm', now: () => 1e12, render: () => {}, openBook: () => true, setTimer: () => 0, clearTimer: () => {} });
  const see = async () => { ctl.bookScene(); await settle(); return ctl.bookScene(); };
  ctl.start(); await settle(); await see(); await see(); bad = true; ctl.book({ act: 'year', year: '2025' }); await see(); assert.equal((await see()).state, 'failed');
  const n = asked.length; await see(); assert.equal(asked.length, n, '못 읽은 채로 혼자 거푸 읽지 않는다');
  bad = false; ctl.book({ act: 'year', year: '2025' }); await see(); assert.ok(asked.length > n, '그 해를 다시 누르면 읽는다'); assert.equal((await see()).year, '2025');
  bad = true; ctl.book({ act: 'year', year: '2026' }); await see(); await see(); bad = false; const k = asked.length; ctl.book({ act: 'own', id: 'a', value: 'own' }); await settle(); await see(); assert.ok(asked.length > k, '거래를 바꾸면 다시 읽는다');
  // 계산서 대금인지 따로 쓴 돈인지 바로잡으신 것도 같은 길로 간다
  for (const [value, on, say] of [['apart', true, '따로 쓴 돈으로 바꿨습니다.'], ['due', false, '계산서 대금으로 되돌렸습니다.']]) { const m = asked.length; ctl.book({ act: 'apart', id: 'a', value }); await settle(); assert.deepEqual(did.at(-1), { do: 'apart', id: 'a', on }); assert.equal((await see()).toast.text, say); assert.ok(asked.length > m, value); }
  ctl.dispose?.();
});
test('칸을 바꾸셔도 옆으로 밀어 두신 표는 그 자리에 있다', () => {
  const st = stage(createTodayListView), u = { id: 'u1', name: '표.csv', head: ['일자', '금액', '비고'], sample: [['2026-12-01', '1000', '긴 글']] }, draw = x => { const r = taxRows(snap({ unknown: [u] }), x)[0]; st.view.render(listOf([r], { ui: { sel: r.id, week: true } })); };
  draw(ui()); st.host.querySelector('.w-sheet').scrollLeft = 120; draw(ui({ map: { u1: { date: '0' } } })); assert.equal(st.host.querySelector('.w-sheet').scrollLeft, 120); st.view.dispose?.();
});
test('파일을 읽는 중에 또 놓으신 파일은 받지 않았다고 말한다', async () => {
  const settle = async () => { for (let i = 0; i < 12; i++) await new Promise(r => setImmediate(r)); }, got = []; let done; const now = { ok: true, ...snap() };
  const ctl = createTaxCtl({ api: { snapshot: async () => now, ledger: async () => book(ROWS), act: async () => ({ ok: true, snap: now }), drop: files => { got.push(files.length); return new Promise(r => { done = r; }); }, onChanged: () => () => {} }, account: () => 'm', now: () => 1e12, render: () => {}, openBook: () => true, setTimer: () => 0, clearTimer: () => {} });
  ctl.start(); await settle(); assert.equal(ctl.drop([{ name: '가.csv' }]), 'ops:tax-files'); assert.match(ctl.drop([{ name: '나.csv' }]).say, /읽고 있습니다.*다시 놓아 주세요/); assert.deepEqual(got, [1]);
  done({ ok: true, snap: now, read: [] }); await settle(); assert.equal(ctl.drop([{ name: '나.csv' }]), 'ops:tax-files'); ctl.dispose?.();
  // 오늘 목록은 그 말을 알림으로 보이고, 줄을 옮기지 않는다
  let say = { say: '파일을 읽고 있습니다.' }; const list = createTodayListCtl({ now: () => 1e12, setTimer: () => 0, clearTimer: () => {}, render: () => {}, account: () => 'm', store: { get: () => null, set: () => true }, run: { drop: () => say } }), msg = { act: 'drop', files: [{ name: '나.csv' }] };
  list.scene(); assert.equal(list.handle(msg), true); assert.equal(list.scene().toast?.text, say.say); say = null; assert.equal(list.handle(msg), false); list.dispose();
});
test('지난 날은 다른 해로 읽힐 만큼 오래되었을 때만 해까지 말한다', () => {
  const day = (d, today) => dayIn(d, today);
  assert.deepEqual([day('2026-12-17', '2027-01-05'), day('2026-11-10', '2027-01-20'), day('2026-11-10', '2027-05-20'), day('2027-01-10', '2026-12-19'), day('2027-02-10', '2027-11-20'), day('2027-01-10', '2027-12-20')],
    ['12월 17일', '11월 10일', '2026년 11월 10일', '1월 10일', '2월 10일', '2027년 1월 10일']);
  assert.deepEqual([monthIn('2026-12', '2027-01-05'), monthIn('2026-10', '2027-01-20'), monthIn('2026-10', '2027-05-20'), monthIn('2027-03', '2027-11-20')], ['12월', '10월', '2026년 10월', '3월']);
});
test('좁은 장부의 아래 줄은 금액부터 보이고, 금액이 없을 때만 건수를 적는다', () => {
  const left = rows => buildBook({ data: book(rows), snap: snap(), ui: bui({ narrow: true }) }).foot.left;
  assert.equal(left(ROWS), '들어온 돈 110,000원, 나간 돈 55,000원'); assert.equal(left(ROWS.slice(3)), '거래 1건');
});
test('보수를 적으실 때 일의 종류를 미리 골라 두고, 바꾸시면 바꾸신 대로 센다', () => {
  assert.deepEqual(['보험 모집 수당', '음료 배달', '방문판매', '물리치료', '보험설계사 시험문제 검수', '음료 신제품 촬영', '의사 인터뷰 정리', '보조 촬영비', ''].map(wageHint), ['keep', 'keep', 'keep', 'care', '', '', '', '', '']);
  const st = stage(createTaxBookView), draw = v => st.view.render({ ...buildBook({ data: { ...book([]), wageRate: 2 }, snap: snap(), ui: bui({ form: { kind: 'pay', fail: '', v } }) }), account: 'm' }), at = k => [...st.host.querySelectorAll('.tb-form [data-k]')].find(n => n.dataset.k === k), type = (k, v) => { const n = at(k); n.value = v; n.dispatchEvent(new st.window.Event(k === 'sort' ? 'change' : 'input', { bubbles: true })); }, calc = () => st.host.querySelector('.calc').textContent;
  draw(null); type('pay', '1,000,000'); assert.match(calc(), /22,000원을 떼고/); type('work', '보험 모집 수당'); assert.equal(at('sort').value, 'keep'); assert.match(calc(), /33,000원을 떼고/); type('work', '보조 촬영비'); assert.equal(at('sort').value, 'plain'); assert.match(calc(), /22,000원을 떼고/);
  type('sort', 'keep'); assert.match(calc(), /33,000원을 떼고/); type('work', '보조 촬영비 둘째 날'); assert.equal(at('sort').value, 'keep', '직접 고르신 것은 글을 고쳐도 그대로다');
  type('pay', '30,000'); assert.match(calc(), /990원을 떼고/); type('sort', 'care'); assert.match(calc(), /30,000원을 그대로 보냅니다/); type('pay', '1,000,000'); assert.match(calc(), /33,000원을 떼고/); st.view.dispose();
});
test('의료보건 일의 작은 보수는 세금 없이 그대로 보낸다고 말한다', () => {
  const row = keep => taxRows(snap({ wageMonths: [{ month: '2026-12', rate: 3, due: '2027-01-11' }], pays: [{ ...pay, pay: 30000, keep }] }), ui()).find(r => /보내기$/.test(r.title)), care = row('care'), all = JSON.stringify(care);
  assert.match(care.line, /30,000원을 세금 없이 그대로 보냅니다/); assert.doesNotMatch(all, /뗀 (?:돈|세금)|3\.3%/); assert.match(JSON.stringify(row(true)), /990원을 떼고/);
});
test('일의 종류는 고르신 대로 본체에 건넨다', async () => {
  const calls = [], snapNow = snap(), ctl = createTaxCtl({ api: { snapshot: async () => snapNow, ledger: async () => book(ROWS), act: async v => { calls.push(v); return { ok: true, snap: snapNow }; } }, account: () => 'a', setTimer: () => 0, clearTimer() {}, openBook: () => true }), tick = () => new Promise(r => setImmediate(r)), save = async sort => { ctl.book({ act: 'form', kind: 'pay' }); ctl.book({ act: 'save', kind: 'pay', values: { name: '김보조', work: '보험 모집', sort, pay: '300,000' } }); for (let i = 0; i < 4; i++) await tick(); return calls.findLast(x => x.do === 'payNew'); };
  ctl.start(); await tick(); ctl.bookScene(); await tick(); assert.deepEqual([(await save('keep')).keep, (await save('plain')).keep, (await save('care')).keep], [true, false, 'care']); ctl.dispose();
});
test('적는 칸을 여시면 앞의 일을 마쳤다는 알림은 내려가고, 되돌리기가 든 알림은 남는다', async () => {
  let at = 0, timers = []; const snapNow = snap(), ctl = createTaxCtl({ api: { snapshot: async () => snapNow, ledger: async () => book(ROWS), act: async v => ({ ok: true, snap: snapNow, ...(v.do === 'undo' ? {} : { undo: 'u1' }) }) }, account: () => 'a', now: () => at, setTimer: (f, ms) => { const x = { f, at: at + ms }; timers.push(x); return x; }, clearTimer: x => { timers = timers.filter(y => y !== x); }, openBook: () => true });
  const tick = async () => { for (let i = 0; i < 4; i++) await new Promise(r => setImmediate(r)); }, say = () => ctl.bookScene().toast?.text || ''; ctl.start(); await tick(); ctl.bookScene(); await tick();
  ctl.book({ act: 'cat', id: ROWS[0].id, value: '광고' }); await tick(); assert.match(say(), /광고/); ctl.book({ act: 'form', kind: 'pay' }); assert.match(say(), /광고/, '되돌리실 수 있는 알림은 둔다'); ctl.book({ act: 'close' });
  ctl.book({ act: 'undo' }); await tick(); assert.equal(say(), '되돌렸습니다.'); ctl.book({ act: 'form', kind: 'pay' }); assert.equal(say(), ''); assert.equal(timers.length, 0);
  // 오래 두는 알림 위에 선 알림이었으면 그 아래의 것이 다시 선다
  ctl.book({ act: 'close' }); ctl.book({ act: 'dropFile', id: 'f1' }); await tick(); const kept = say(); assert.ok(kept); ctl.book({ act: 'cat', id: ROWS[0].id, value: '광고' }); await tick(); ctl.book({ act: 'undo' }); await tick(); assert.equal(say(), '되돌렸습니다.'); ctl.book({ act: 'form', kind: 'pay' }); assert.equal(say(), kept); ctl.dispose();
});
test('직접 고르신 일의 종류는 창 폭이 바뀌거나 다른 거래를 보고 오셔도 그대로다', () => {
  let sized; const st = stage(createTaxBookView, w => { w.ResizeObserver = class { constructor(f) { sized = f; } observe() {} disconnect() {} }; }), draw = v => st.view.render({ ...buildBook({ data: { ...book([]), wageRate: 2 }, snap: snap(), ui: bui({ form: { kind: 'pay', fail: '', v } }) }), account: 'm' }), all = () => [...st.host.querySelectorAll('.tb-form [data-k]')], at = k => all().find(n => n.dataset.k === k), type = (k, v) => { const n = at(k); n.value = v; n.dispatchEvent(new st.window.Event(k === 'sort' ? 'change' : 'input', { bubbles: true })); };
  draw(null); type('work', '보조 촬영비'); type('sort', 'keep'); const was = at('sort'); st.window.innerWidth = 700; sized(); assert.ok(at('sort') === was, '적으시던 칸은 그대로 둔다'); type('work', '보조 촬영비 둘째 날'); assert.equal(at('sort').value, 'keep');
  // 다른 거래를 누르시면 고르신 표시도 함께 건넨다. 짐작과 같은 것을 고르셨어도 고르신 것이다
  st.view.dispose();
  const s2 = stage(createTaxBookView), go = v => s2.view.render({ ...buildBook({ data: { ...book([]), wageRate: 2 }, snap: snap(), ui: bui({ form: { kind: 'pay', fail: '', v } }) }), account: 'm' }), box = k => [...s2.host.querySelectorAll('.tb-form [data-k]')].find(n => n.dataset.k === k);
  go({ name: '', work: '음료 신제품 촬영', sort: 'plain', mine: true, pay: '' }); const w = box('work'); w.value = '음료 배달'; w.dispatchEvent(new s2.window.Event('input', { bubbles: true })); assert.equal(box('sort').value, 'plain'); s2.view.dispose();
});
test('여쭐 표가 둘 이상이면 몇 번째 표에서 읽은 금액인지 적는다', () => {
  const m = (tab, g) => ({ kind: 'card', month: '2026-11', g, ...(tab ? { tab } : {}) }), say = months => JSON.stringify(taxRows(snap({ doubts: [{ id: 'f1', name: '받은 파일.xlsx', off: true, months }] }), ui()).find(r => /읽은 금액/.test(r.title)).detail);
  const two = say([m(1, 110000), m(2, 220000)]); assert.match(two, /1번째 표 11월/); assert.match(two, /2번째 표 11월/); assert.doesNotMatch(say([m(0, 110000)]), /번째 표/);
});
