// 증빙 끊기 갈래의 화면(2026-12-24): 「오늘」의 줄 셋, 장부의 판, 장부 자리에서 적는 칸, 누르신 뒤의 말. 장면 넷은 진짜 장부(본체)와 조정기, 장부의 화면을 함께 띄워 누르고, 줄이 설 수 있는 여러 꼴은 셈까지만 세워 본다. 자료는 모두 지어낸 값이다
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { part, askText, splitOf } from '../renderer/solio-bill.mjs';
import { createFront, validatePage } from '../renderer/solio-tax-part.mjs';
import { onlyOnce } from '../renderer/solio-tax-once.mjs';
import { createTaxCtl } from '../renderer/solio-tax-ctl.mjs';
import { createTaxBookView } from '../renderer/solio-tax-book-view.mjs';
import { buildTodayList, validateItem } from '../renderer/solio-today-list.mjs';
import { createTodayListView } from '../renderer/solio-today-list-view.mjs';
import { createMiniWindow } from './fixtures/mini-dom.mjs';
import { snap } from './helpers/solio-tax-snap.mjs';
const require = createRequire(import.meta.url);
const { takesOf } = require('../src/solio-tax-part.cjs'), F = require('../src/solio-bill-find.cjs');
const { H, P, noOf, dash, OWNER, MOON, STAR, SILVER, WHOS, who, bill, sent, io, invoices, bank, book, desk } = require('./helpers/solio-bill-book.cjs');

const TAKES = takesOf([P]), ODD = /[·—]|undefined|NaN|null|\[object/, room = (fields = {}) => ({ fields, mem: {}, given: {}, failed: {} }), biz = e => (e.ask === 'in' ? 'biz' : '');
/* 셈까지만 세운 장부의 판. 줄은 앱과 같은 접점(createFront)으로 뽑는다 */
const face = (tables, more = {}, over = {}) => { const b = book(tables, more); return { ...snap(), today: b.today, talk: true, ...over, parts: { bill: P.snap(b) } }; };
const front = createFront([part]), rowsOf = (s, u = room()) => { const l = front.rows(s, u); assert.deepEqual([...front.faults()], []); return l; }, find = (s, name, u) => rowsOf(s, u).find(r => r.id.startsWith('ops:tax-bill-' + name));
const textOf = r => JSON.stringify([r.title, r.line, r.detail.lead, r.detail.note, r.detail.blocks, r.detail.acts.map(a => a.label)]), press = (r, id) => { const a = r?.detail.acts.find(b => b.id === id); assert.ok(a, `${r?.id}에 ${id} 단추가 없다: ${r?.detail.acts.map(b => b.id)}`); return a.run.tax; }, goOf = r => r.detail.acts.find(a => a.go)?.label || '';
/* 장부의 판과 그 안의 목록. 서지 않으면 null이다 */
const pageOf = (s, u = room()) => { const l = front.pages(s, u); assert.deepEqual([...front.faults()], []); assert.ok(l.length <= 1); return l[0]?.view || null; }, listIn = (v, title) => v.blocks.find(b => b.t === 'list' && b.title === title), rowsIn = (v, title) => (listIn(v, title)?.rows || []).map(r => [r.k, r.name, r.line, r.text].filter(Boolean)), runOf = (v, id) => v.acts.find(a => a.id === id).run.tax, inside = v => v.acts.filter(a => a.block);
/* 누르는 것마다 본체가 받는 꼴이거나, 열리는 칸이거나, 화면이 하는 일이다. done과 opened에는 지나간 동작과 칸을 모은다 */
function works(s, a, name, done, opened) {
  const { do: what, ui, ...v } = a.run.tax;
  if (ui === 'book') { opened.add(v.form); const f = front.form(front.of(v.form), s, { v: null, id: v.id || '' }); assert.ok(f?.fields.length, `${name}: ${v.form} 칸이 열려야 한다`); } else if (ui) assert.ok(ui === 'go' ? rowsOf(s).some(r => r.id === v.row) : part.ui[ui.replace(/^bill\./, '')], `${name}: ${ui} ${v.row || ''}`);
  else if (!['hometax', 'files'].includes(what)) { done.add(what.slice(5)); const takes = TAKES[what]; assert.ok(takes, what); assert.ok(Object.keys(v).every(k => k in takes) && Object.entries(takes).every(([k, take]) => (v[k] === undefined ? take.may : take.ok(v[k]))), `${name}: ${what} ${JSON.stringify(v)}`); }
}
/* 적는 칸. fill은 처음 채워진 값에 적으신 것을 얹고, 고르신 것에 맞춰 칸을 다시 지은 뒤 저장을 누른 것처럼 읽는다 */
const formOf = (s, name, id = '', v = null) => front.form(front.of('bill.' + name), s, { v, id }), keysOf = f => f.fields.map(q => q.key), valOf = (f, k) => f.fields.find(q => q.key === k)?.value, valuesOf = f => Object.fromEntries(f.fields.map(q => [q.key, q.options ? q.value ?? q.options[0][0] : q.value || '']));
const fill = (s, name, more = {}, id = '') => { let v = valuesOf(formOf(s, name, id)); for (let i = 0; i < 3; i++) v = { ...valuesOf(formOf(s, name, id, { ...v, ...more })), ...Object.fromEntries(Object.entries(v).filter(([k]) => keysOf(formOf(s, name, id, { ...v, ...more })).includes(k))), ...more }; const keys = keysOf(formOf(s, name, id, v)); for (const k of Object.keys(more)) assert.ok(keys.includes(k), `${name} 칸에 없는 것: ${k}`); return front.take(front.of('bill.' + name), v, s, id); };

const PRESS = 'button, a[href], [role="button"], [role="link"], [role="tab"], [role="menuitem"], [role="checkbox"], [role="switch"], [role="option"], input[type="button"], input[type="submit"], input[type="checkbox"], input[type="radio"], summary';
const visibleIn = (n, host) => { for (let y = n; y && y !== host; y = y.parentNode) if (y.hidden) return false; return !host.hidden; }, labelOf = n => (n.getAttribute('aria-label') || n.querySelector('[data-cl]')?.textContent || n.textContent || '').replace(/\s+/g, ' ').trim();
/* 진짜 장부에 조정기와 장부의 화면을 붙인다 */
async function open(t, tables, more) {
  const d = await desk(t, tables, more), { window, document } = createMiniWindow({ width: 1440, height: 940 }), host = document.createElement('section'), copied = [], sentTo = [], went = []; document.body.append(host);
  let view = null, ctl = null; const draw = () => { const v = ctl?.bookScene(); if (view && v) view.render(v); };
  ctl = createTaxCtl({ account: () => 'member-a', now: () => 1e12, render: () => draw(), copy: v => copied.push(v), openBook: () => true, openDay: r => { went.push(r); return true; }, setTimer: () => 0, clearTimer() {}, parts: [part],
    api: { snapshot: () => d.x.tax.snapshot(), ledger: v => d.x.tax.ledger(v), act: v => { sentTo.push(v); return d.x.tax.act(v); }, drop: files => d.x.tax.act({ do: 'drop', paths: files.map(f => f.path) }), onChanged: () => () => {} } });
  t.after(() => ctl.dispose()); view = createTaxBookView(host, m => ctl.book(m), document, { reduced: () => true }); ctl.start();
  const until = async (fn, what = '') => { for (let i = 0; i < 600; i++) { if (fn()) return; await new Promise(r => setTimeout(r, 4)); } assert.fail('기다려도 되지 않았다: ' + (typeof what === 'function' ? what() : what || fn)); }, ready = () => until(() => ctl.bookScene()?.state === 'ready' && ctl.bookScene().rows, '장부가 선다');
  await ready(); draw();
  const o = { d, ctl, host, copied, sentTo, went, until, scene: () => ctl.bookScene(), $: q => host.querySelector(q), row: name => { const l = ctl.todayRows(); assert.deepEqual([...ctl.faults()], []); return l.find(r => r.id.startsWith('ops:tax-bill-' + name)); },
    /* 날이 바뀌거나 자료가 온 뒤 장부를 다시 읽는다 */
    later: async (day, ...give) => { if (day) d.move(day); await d.give(...give); await ctl.read(); await ready(); draw(); },
    click: label => { const l = [...host.querySelectorAll('button, a[href], [role="button"]')].filter(n => labelOf(n) === label && !n.disabled && visibleIn(n, host)); assert.equal(l.length, 1, `「${label}」 단추는 하나다`); l[0].click(); },
    /* 장부의 판을 열고, 그 목록의 그 이름 줄에 선 단추를 누른다 */
    panel: () => { ctl.book({ act: 'view', key: 'bill' }); assert.equal(ctl.bookScene().page?.label, '세금계산서'); },
    push: (title, name, label) => { const sec = [...host.querySelectorAll('.tb-p section')].find(n => n.textContent.startsWith(title)), li = [...(sec?.querySelectorAll('li') || [])].find(n => n.querySelector('b')?.textContent === name), b = [...(li?.querySelectorAll('button') || [])].find(n => labelOf(n) === label); assert.ok(b && !b.disabled, `${title}의 「${name}」 줄에 「${label}」 단추`); b.click(); },
    /* 판의 단추로 적는 칸을 연다. 판의 단추는 부탁의 답을 받은 뒤에 연다 */
    fields: async (label, title, name) => { if (title) o.push(title, name, label); else o.click(label); await until(() => ctl.bookScene().form, `「${label}」로 칸이 열린다`); draw(); },
    type: (k, v) => { const n = host.querySelector(`.tb-d [data-k="${k}"]`); assert.ok(n, k + ' 칸'); n.value = v; n.dispatchEvent(new window.Event(n.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true })); },
    save: label => { const b = host.querySelector('.tb-form button[type="submit"]'); assert.equal(b?.textContent, label); host.querySelector('.tb-form').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true })); },
    act: async tax => { const r = await ctl.act(tax); assert.equal(r?.ok, true, JSON.stringify(r)); for (const v of [r.say, r.note]) if (v) assert.doesNotMatch(v, ODD); return r; } };
  return o;
}

/* 줄이 설 수 있는 모든 꼴 */
const A = bill('1', MOON, '2026-12-03', 550000), B = bill('2', STAR, '2026-12-10', 1100000), three = { who: WHOS, bill: [A, B, bill('3', SILVER, '2026-12-21', 330000)] }, FILE = { madeAt: 1, names: ['세금계산서_2026-12_3건.xlsx'], shop: F.hash(F.shopOf(book([]))), marks: Object.fromEntries(F.find(book([], { things: three })).able.map(w => [w.id, w.mark])) };
const old = [bank('2026-10-01', '2026-12-24', [['2026-10-02', '박모씨', 150000], ['2026-10-05', '최모씨', 60000], ['2026-10-07', '최모씨', 60000], ['2026-12-15', '이영희', 150000], ['2026-12-23', '정모씨', 60000], ['2026-12-24', '정모씨', 60000]])];
const CASES = [
  ['이번 달에 적은 것', [], { things: three }], ['기한이 다가온 것', [], { things: three, today: '2027-01-08' }], ['엑셀을 만들어 둔 것', [], { things: three, today: '2027-01-08', set: { file: FILE } }], ['엑셀을 만든 뒤에 하나를 따로 끊은 것', [], { things: { ...three, bill: [sent('2027-01-08', A), ...three.bill.slice(1)] }, today: '2027-01-08', set: { file: FILE } }], ['엑셀을 만든 뒤에 고친 것', [], { things: { ...three, bill: [{ ...A, item: '행사 촬영' }, B] }, today: '2027-01-08', set: { file: FILE } }],
  ['빈칸과 긴 글이 있는 것', [], { today: '2027-01-08', owner: { no: '', name: '', boss: '' }, things: { who: [{ ...MOON, boss: '' }, { ...STAR, name: '가'.repeat(36) }, { ...SILVER, no: '1112223334' }], bill: [A, { ...B, item: '' }, bill('3', SILVER, '2026-12-21', 330000)] } }], ['우리 가게를 거래처로 적은 것', [], { things: { who: [{ ...MOON, no: OWNER.no }], bill: [A] } }], ['거래처가 지워진 것', [], { things: { bill: [A] } }],
  ['홈택스에 이미 있는 것', [invoices(io(MOON, '2026-12-03', 550000, '촬영', 'x1'))], { things: { who: WHOS, bill: [{ ...A, seen: [book([invoices(io(MOON, '2026-12-03', 550000, '촬영', 'x1'))]).data.read[0].id] }] } }],
  ['기한이 지난 것', [], { things: three, today: '2027-01-13' }], ['신고 기한도 지난 것', [], { things: three, today: '2027-01-28' }], ['법인', [], { things: three, today: '2027-01-05', shop: { corp: true } }], ['전자로만 끊는 개인', [H.cardSales([['2025-03-02', '11:00', '만든카드', '1', 99000000]])], { things: three }],
  ['면세사업자', [], { kinds: 'free', today: '2027-01-08', things: three }], ['면세사업자, 기한이 지난 것', [], { kinds: 'free', today: '2027-01-13', things: three }], ['면세 법인', [], { kinds: 'free', today: '2027-01-13', things: three, shop: { corp: true } }], ['면세에서 과세로 바뀐 것', [], { kinds: [{ from: '', kind: 'free' }, { from: '2026-12-08', kind: 'normal' }], today: '2027-01-08', things: three }],
  ['간이과세자, 지난 매출을 모름', [], { kinds: 'simple', things: three }], ['간이과세자, 끊을 수 없음', [], { kinds: 'simple', things: three, set: { simple: { 2025: 'no' } } }], ['간이과세자, 끊을 수 있음', [], { kinds: 'simple', things: three, set: { simple: { 2025: 'yes' } } }],
  ['홈택스 자료에 없는 것', [invoices(io(MOON, '2026-12-05', 550000), io(SILVER, '2026-12-28', 110000))], { today: '2027-01-05', things: { ...three, bill: [sent('2026-12-24', A), sent('2026-12-24', B)] } }], ['홈택스 자료가 그 앞까지인 것', [invoices(io(SILVER, '2026-12-05', 110000))], { today: '2027-01-05', things: { ...three, bill: [sent('2026-12-24', B)] } }], ['회사 입금', [bank('2026-11-01', '2026-12-23', [['2026-11-08', '별빛기획(주)', 550000], ['2026-12-22', '새빛기획(주)', 330000]])], { today: '2027-01-08' }], ['회사 입금 하나', [bank('2026-11-01', '2026-12-23', [['2026-12-22', '새빛기획(주)', 330000]]), invoices(io(STAR, '2026-10-05', 110000), io(STAR, '2026-12-27', 110000))], { today: '2027-01-08' }], ['세금계산서보다 더 보낸 돈', [bank('2026-11-01', '2026-12-23', [['2026-12-15', '달빛상사', 2000000]])], { today: '2027-01-08', things: { who: WHOS, bill: [sent('2026-12-24', A)] } }],
  ['현금영수증, 급한 것과 지난 것', old, { say: biz }], ['현금영수증, 업종을 모름', old, { owner: { ...OWNER, name: '달빛' } }], ['현금영수증, 지난 것만', old, { say: biz, today: '2027-02-10', set: { must: 'yes' } }], ['현금영수증 자료가 있음', [...old, H.cashes([['2026-12-20 10:00:00', 30000, 'c1', '승인거래']])], {}],
  ['못 받은 돈', [invoices(io(MOON, '2026-09-05', 550000), io(MOON, '2026-10-05', 330000), io({ ...MOON, name: '새해오름홀딩스' }, '2026-10-10', -110000), io(STAR, '2026-10-20', 220000), io(SILVER, '2026-10-21', 330000), io(who('w', 9, '새벽상점(주)', '가'), '2026-10-22', 440000)), bank('2026-09-01', '2026-12-22', [['2026-11-02', '별빛기획', 100000]])], { say: biz }],
];

test('줄마다 계약을 지키고, 그린 단추가 장면의 단추와 꼭 같으며, 글에는 가운뎃점과 줄표가 없다', () => {
  const { document } = createMiniWindow({ width: 1440, height: 940 }), host = document.createElement('section'), seen = new Set(), blocks = new Set(), done = new Set(), opened = new Set(); document.body.append(host);
  const view = createTodayListView(host, () => {}, document, { reduced: () => true });
  for (const [name, tables, more] of CASES) {
    const s = face(tables, more), rows = rowsOf(s); assert.ok(rows.length, name);
    for (const r of rows) {
      assert.deepEqual(validateItem(r), [], `${name} ${r.id}`); assert.doesNotMatch(textOf(r), ODD, `${name} ${r.id}`); seen.add(r.id.replace(/^(ops:tax-bill-due).*/, '$1')); for (const b of r.detail.blocks) blocks.add(b.t);
      for (const a of r.detail.acts) works(s, a, name, done, opened);
      const scene = buildTodayList({ check: null, queue: null, ops: null, collect: null, setup: null, plan: rows, now: Date.parse(s.today + 'T10:00:00+09:00'), ui: { sel: r.id, week: true } }); view.render(scene);
      const drawn = [...host.querySelectorAll(PRESS)].filter(n => visibleIn(n, host)).map(n => `${n.getAttribute('data-c')}|${labelOf(n)}`).sort(), want = scene.controls.map(c => `${c.id}|${c.label}`).sort(); assert.equal(drawn.join('\n'), want.join('\n'), `${name} ${r.id}`); assert.ok(scene.controls.filter(c => c.go).length <= 1); assert.doesNotMatch(host.textContent, ODD, `${name} ${r.id}`);
    }
  }
  assert.deepEqual([...seen].sort(), ['ops:tax-bill-cash', 'ops:tax-bill-due', 'ops:tax-bill-list']); assert.deepEqual([...blocks].sort(), ['alerts', 'choice', 'fields', 'picks', 'say', 'sheet', 'table']);
  // 위의 꼴들이 줄에서 누를 수 있는 동작과 여는 칸을 모두 지나갔다. 거래처와 우리 가게, 기준은 칸에서 적으신다
  assert.deepEqual([...done].sort(), ['cash', 'drop', 'file', 'miss', 'old', 'paid', 'pass', 'rule', 'same', 'sent']); assert.deepEqual([...opened].sort(), ['bill.bill', 'bill.me', 'bill.who']);
});

test('홈택스 자료에 없다고 여쭐 때는 아는 것을 함께 말한다: 날짜만 다른 같은 금액, 그 날짜보다 앞에서 끝나는 자료', () => {
  const why = (...l) => find(face([invoices(...l)], { today: '2027-01-05', things: { ...three, bill: [sent('2026-12-24', B)] } }), 'list').detail.blocks.find(b => b.t === 'picks').rows.map(r => r.gain);
  assert.deepEqual(why(io(STAR, '2026-12-12', 1100000)), ['홈택스에는 같은 금액이 12월 12일 날짜로 있습니다.']); assert.deepEqual(why(io(SILVER, '2026-12-05', 110000)), ['넣으신 홈택스 자료에는 12월 5일 것까지 들어 있습니다.']); assert.deepEqual(why(io(SILVER, '2026-12-28', 110000)), ['']);
});

test('본체가 이 갈래의 값을 주지 못했어도 멈추지 않는다: 줄은 서지 않고 적는 칸은 열린다', () => {
  for (const parts of [{}, undefined]) { const s = { ...snap(), ...(parts ? { parts } : {}) }; assert.deepEqual([rowsOf(s), pageOf(s), part.shop(s)], [[], null, []]); for (const { kind, label } of front.tools()) { const f = front.form(front.of(kind), s, { v: null, id: '' }); assert.ok(f?.title && f.go && f.fields.length, label); assert.doesNotMatch(JSON.stringify(f), ODD); } assert.deepEqual([...front.faults()], []); }
  assert.deepEqual(front.tools().map(x => x.label), ['세금계산서 적기'], '「적기」에는 새로 적는 일만 선다'); assert.deepEqual(Object.keys(part.say).sort(), Object.keys(P.takes).sort(), '동작마다 누르신 뒤의 말이 있다'); for (const k of part.pass) assert.ok(k in P.takes, k); assert.equal(part.key, P.key);
});

test('물음이 한꺼번에 많이 쌓여도 한 줄의 단추 수를 넘기지 않고, 채우실 것부터 보인다', () => {
  const many = Array.from({ length: 40 }, (_, i) => who('w' + i, 100 + i, `만든상사${i}(주)`, i > 30 ? '' : '홍길동')), on = { on: '2026-11-06', at: Date.parse('2026-11-06') }, bills = many.map((w, i) => bill('b' + i, w, '2026-12-05', 110000 + i * 1100)), gone = many.slice(0, 9).map((w, i) => bill('g' + i, w, '2026-11-05', 220000 + i * 1100, { sent: { ...on, no: w.no } }));
  const s = face([invoices(io(MOON, '2026-11-20', 1100), io(MOON, '2026-12-28', 1100)), bank('2026-11-01', '2027-01-04', Array.from({ length: 9 }, (_, i) => ['2026-12-1' + i, `다른회사${i}(주)`, 50000 + i]))], { today: '2027-01-05', things: { who: many, bill: [...bills, ...gone] } }), r = find(s, 'list'), p = s.parts.bill;
  assert.deepEqual([p.wait.length, p.miss.length, p.firms.length], [40, 9, 9]); assert.deepEqual(validateItem(r), []); assert.ok(r.detail.acts.length > 40); assert.match(textOf(r), /여기 보이는 \d+건 말고 \d+건이 더 있습니다/); assert.match(textOf(r), /9건 가운데 6건을 먼저 보입니다/); assert.match(r.detail.blocks.find(b => b.t === 'picks').rows[0].title, /만든상사3[1-9]/);
});

test('하나뿐인 일의 단추는 아래에 한 번만 선다: 끊을 것이 하나일 때의 「끊었어요」, 회사 입금이 하나일 때의 「세금계산서 적기」', () => {
  const labels = (r, block) => r.detail.acts.filter(a => !!a.block === block).map(a => a.label), lines = r => r.detail.blocks.filter(b => b.t === 'picks').flatMap(b => b.rows.map(q => [q.a, q.b].filter(Boolean).map(id => r.detail.acts.find(a => a.id === id).label))), both = r => [lines(r), labels(r, false)], FIX = '고치기', DONE = '끊었어요', MORE = '하나 더 적기';
  for (const [name, tables, more] of CASES) for (const r of rowsOf(face(tables, more))) assert.deepEqual(labels(r, false).filter(v => labels(r, true).includes(v)), [], `${name} ${r.id}`);
  const at = (list, more = {}) => ({ today: '2027-01-08', things: { who: WHOS, bill: list }, ...more }), of = (...v) => both(find(face([], at(...v)), 'list')), file = { ...FILE, marks: Object.fromEntries(Object.entries(FILE.marks).slice(0, 1)) };
  // 그 한 장은 엑셀을 만들기 전에도, 만든 뒤에도, 빈칸이 있거나 면세사업자여도 큰 단추로 끊었다고 하신다
  assert.deepEqual(of([A]), [[[FIX]], ['엑셀 만들고 홈택스 열기', DONE, MORE]]); assert.deepEqual(of([A], { set: { file } }), [[[FIX]], [DONE, '폴더와 홈택스 다시 열기', MORE]]); assert.deepEqual(of([{ ...A, item: '' }]), [[[FIX]], ['빈칸 채우기', DONE, MORE]]); assert.deepEqual(of([A], { kinds: 'free' }), [[[FIX]], ['홈택스 열기', DONE, MORE]]);
  // 둘부터는 줄마다 따로 끊으실 수 있다. 엑셀에 담기는 것과 옮겨 적으시는 것이 하나씩이어도 같다
  assert.deepEqual(of([A, B]), [[[FIX, DONE], [FIX, DONE]], ['엑셀 만들고 홈택스 열기', '모두 끊었어요', MORE]]); assert.deepEqual(of([A, B], { kinds: [{ from: '', kind: 'free' }, { from: '2026-12-08', kind: 'normal' }] }), [[[FIX, DONE], [FIX, DONE]], ['엑셀 만들고 홈택스 열기', '엑셀에 든 1건 끊었어요', MORE]]);
  // 회사 입금 하나는 큰 단추로 적으신다. 끊을 것이 먼저 있으면 그 입금의 줄에 선다
  const paid = [bank('2026-11-01', '2026-12-23', [['2026-12-22', '새빛기획(주)', 330000]])]; assert.deepEqual(both(find(face(paid, at([])), 'list')), [[['넘기기']], ['세금계산서 적기']]); assert.deepEqual(both(find(face(paid, at([A])), 'list')), [[[FIX], ['세금계산서 적기', '넘기기']], ['엑셀 만들고 홈택스 열기', DONE, MORE]]);
  // 끊을 수 없는 것은 세지 않는다. 확인하실 것이 먼저 있으면 큰 단추는 그 일이라, 입금 하나도 제 줄에서 적으신다
  const mixed = face([], at([bill('1', MOON, '2027-06-20', 550000), bill('2', STAR, '2027-07-03', 1100000)], { today: '2027-07-08', kinds: 'simple', set: { simple: { 2025: 'no', 2026: 'yes' } } })); assert.deepEqual(both(find(mixed, 'list')), [[[FIX, '지우기'], [FIX]], ['엑셀 만들고 홈택스 열기', DONE, MORE]]);
  const gone = face([...paid, invoices(io(STAR, '2026-10-05', 110000), io(STAR, '2026-12-27', 110000))], at([sent('2026-12-24', A)])); assert.deepEqual(both(find(gone, 'list')), [[['끊은 것이 맞아요', '아직 안 끊었어요'], ['세금계산서 적기', '넘기기']], ['홈택스에서 확인하기']]);
});

test('장면 하나: 거래처는 한 번만 적고 세 곳을 적어 두면, 기한 전에 줄이 서고 엑셀을 만들어 끊고 확인까지 간다', async t => {
  const o = await open(t, [], { today: '2026-12-10' }), keys = () => [...o.host.querySelectorAll('.tb-d [data-k]')].map(n => n.dataset.k), saved = () => o.until(() => !o.scene().form, () => '적히지 않았다. ' + o.scene().form.fail); assert.equal(o.row('list'), undefined);
  // 장부의 「적기」에서 첫 거래처와 함께 적으신다
  o.click('적기'); assert.deepEqual([...o.host.querySelectorAll('.tb-menu button')].map(n => n.textContent), ['거래 적기', '프리랜서 보수 적기', '세금계산서 적기']); assert.deepEqual(o.scene().views, [], '적으신 것이 없으면 판도 없다'); o.click('세금계산서 적기'); assert.deepEqual(keys(), ['no', 'name', 'boss', 'mail', 'date', 'item', 'g', 'added', 'claim', 'due']); assert.match(o.$('.tb-d').textContent, /처음 한 번만/);
  for (const [k, v] of [['no', dash(MOON.no)], ['name', MOON.name], ['boss', MOON.boss], ['item', '제품 촬영'], ['g', '550,000']]) o.type(k, v); assert.equal(o.$('.tb-d .calc').textContent, '공급가액 500,000원, 세액 50,000원, 모두 550,000원입니다.'); o.type('added', 'out'); assert.equal(o.$('.tb-d .calc').textContent, '공급가액 550,000원, 세액 55,000원, 모두 605,000원입니다.'); o.type('added', 'in');
  o.save('오늘 목록에 올리기'); await saved(); assert.deepEqual(o.scene().toast, { text: '오늘 목록에 올렸습니다.', undo: true });
  // 첫 장을 적으시면 판이 서고, 두 번째부터는 그 판에서 거래처를 고르고 금액만 적으신다. 거래처가 하나면 골라 둔 채로 연다
  assert.deepEqual([o.scene().views.map(v => [v.label, v.on]), o.scene().page.head], [[['거래', false], ['세금계산서', true]], '세금계산서 1건을 1월 11일까지 끊어 주세요']); await o.fields('세금계산서 적기'); assert.deepEqual(keys(), ['who', 'date', 'item', 'g', 'added', 'claim', 'due']); o.type('g', '330,000원'); o.save('오늘 목록에 올리기'); await saved(); assert.equal((await o.d.list('bill'))[1].item, '제품 촬영', '품목은 지난번 것을 쓴다');
  await o.fields('거래처 적기'); o.type('no', STAR.no.slice(0, 9) + (Number(STAR.no[9]) + 1) % 10); o.type('name', STAR.name); o.type('boss', STAR.boss); o.save('적어 두기'); await o.until(() => o.scene().form?.fail); assert.match(o.$('.tb-d .fail').textContent, /사업자번호가 맞지 않습니다/, '까닭은 칸 아래에 선다'); o.type('no', STAR.no); o.save('적어 두기'); await saved();
  await o.fields('세금계산서 적기'); o.type('g', '1,100,000'); o.type('item', '행사 촬영'); o.save('오늘 목록에 올리기'); await o.until(() => o.scene().form?.fail); assert.match(o.$('.tb-d .fail').textContent, /거래처를 골라/, '둘이 되면 고르시게 한다'); o.type('who', (await o.d.list('who'))[1].id); assert.equal(o.$('.tb-d [data-k="g"]').value, '1,100,000', '적던 글은 남는다'); o.save('오늘 목록에 올리기'); await saved();
  // 적으신 날에는 바로 보이고, 이번 달 것은 아직 급하지 않다. 기한 사흘 전부터 급해진다
  assert.deepEqual([o.row('list').band, o.row('list').title], ['now', '세금계산서 3건 끊기']); await o.later('2026-12-24'); assert.equal(o.row('list').band, 'week'); await o.later('2027-01-08'); const r = o.row('list'); assert.deepEqual([r.band, r.rank, r.title, r.line, goOf(r)], ['now', 37, '세금계산서 3건 끊기', '1월 11일까지입니다. 홈택스에 올릴 엑셀을 만들어 드립니다.', '엑셀 만들고 홈택스 열기']);
  const made = await o.act(press(r, 'file')); assert.equal(made.say, '엑셀에 3건을 담았습니다.'); assert.match(made.note, /「세금계산서_2026-12_3건\.xlsx」가 든 폴더를 열었습니다\. 홈택스에 로그인하시고 일괄발급에 올려/); assert.ok(made.undo); assert.deepEqual([o.d.x.shown.length, o.d.x.urls], [1, [P.BULK]]);
  const ready = o.row('list'); assert.equal(goOf(ready), '모두 끊었어요'); assert.match(ready.detail.lead, /「세금계산서_2026-12_3건\.xlsx」 파일을 홈택스에 올려/); assert.equal(ready.detail.blocks.find(b => b.t === 'sheet').rows.length, 3); const done = await o.act(press(ready, 'sent')); assert.match(done.say, /3건을 끊은 것으로 적었습니다/); assert.equal(o.row('list'), undefined);
  // 끊으신 것은 장부의 매출로 서고, 그 줄에서 아직 안 끊었다고 바꾸실 수 있다
  await o.act(done.undo); assert.ok(o.row('list')); await o.act(press(o.row('list'), 'sent')); await o.until(() => o.scene().rows.length === 3); assert.equal(o.scene().page.head, '지금 끊을 세금계산서가 없습니다'); o.ctl.book({ act: 'view', key: '' }); o.ctl.book({ act: 'sel', id: o.scene().rows.find(x => x.name === STAR.name).id }); o.ctl.bookScene(); assert.match(o.$('.tb-d').textContent, /끊었다고 하신 것입니다\. 홈택스 매출 자료가 오면/); o.click('아직 안 끊었어요'); await o.until(() => o.scene().rows.length === 2); assert.equal(o.row('list').title, '세금계산서 1건 끊기'); assert.equal(o.scene().toast.text, '끊을 목록에 다시 올렸습니다.'); o.click('되돌리기'); await o.until(() => o.scene().rows.length === 3); assert.equal(o.row('list'), undefined);
  // 홈택스 자료가 오면 저절로 확인되고, 장부에는 그 자료의 줄이 대신 선다
  await o.later('2027-01-20', invoices(io(MOON, '2026-12-10', 550000), io(MOON, '2026-12-10', 330000), io(STAR, '2026-12-10', 1100000))); assert.equal(o.row('list'), undefined); const rows = await o.d.rows(); assert.deepEqual([rows.length, rows.some(x => x.raws.some(q => q.part))], [3, false]);
});

test('장면 둘: 손님 이름으로 들어온 15만 원의 현금영수증 기한을 알리고, 답하시면 내린다', async t => {
  const o = await open(t, [bank('2026-10-01', '2026-12-24', [['2026-12-21', '이영희', 150000], ['2026-12-23', '박모씨', 200000]])], { owner: { ...OWNER, name: '달빛' } }), r = o.row('cash'); assert.deepEqual([r.band, r.rank, r.title, r.line, goOf(r)], ['now', 183, '현금영수증 2건 끊기', '가장 급한 것은 12월 26일까지입니다.', '홈택스 열기']);
  assert.match(textOf(r), /10만 원부터.*5일 안에/); assert.match(textOf(r), /010-000-1234/); assert.match(textOf(r), /나라가 정한 업종이신가요/); assert.match(textOf(r), /12월 21일에 받으셨습니다\. 12월 26일까지 끊으시면 됩니다/); assert.match((await o.act(press(r, 'number'))).note, /복사했습니다/); assert.deepEqual(o.copied, ['010-000-1234']);
  const done = await o.act(press(r, 'c0.a')); assert.equal(done.say, '현금영수증을 끊은 것으로 적었습니다.'); assert.equal(o.row('cash').title, '현금영수증 1건 끊기'); assert.equal((await o.act(press(o.row('cash'), 'c0.b'))).say, '매출이 아닌 돈으로 적었습니다.'); assert.equal(o.row('cash'), undefined); await o.act(done.undo); assert.equal(o.row('cash').title, '현금영수증 1건 끊기', '하나만 되돌리신다');
  // 닷새가 지났으면 열흘 안에 끊으실 때 줄어드는 가산세를 말하고, 업종이 아니라고 하시면 내린다. 장부에서 다시 켜신다
  await o.later('2026-12-28'); const w = o.row('cash'); assert.equal(w.rank, 36); assert.match(textOf(w), /5일이 지났습니다\. 12월 31일까지 끊으시면 가산세가 10%로 줄어듭니다/); assert.match((await o.act(press(w, 'must.b'))).say, /장부의 「세금계산서」에서 다시 켜실/); assert.equal(o.row('cash'), undefined);
  o.panel(); assert.match(o.$('.tb-p').textContent, /현금영수증을 꼭 끊는 업종손님이 달라고 하실 때만.*아닙니다바꾸기/); await o.fields('바꾸기'); o.type('must', 'yes'); o.save('바꾸기'); await o.until(() => !o.scene().form); assert.equal(o.scene().toast.text, '꼭 끊어야 하는 업종으로 적었습니다.'); assert.doesNotMatch(textOf(o.row('cash')), /업종이신가요|맞으신가요/, '답하신 것은 다시 여쭙지 않는다');
});

test('장면 셋: 한 달이 지난 세금계산서의 돈이 없으면 정중하게 여쭙는 글을 준비한다', async t => {
  const o = await open(t, [invoices(io(MOON, '2026-10-05', 550000)), bank('2026-10-01', '2026-12-22', [['2026-10-20', '달빛상사', 275000]])]), r = o.row('due'), box = r.detail.blocks.find(b => b.t === 'fields').fields[0]; assert.equal(r.title, '(주)달빛상사에서 못 받은 275,000원 여쭙기'); assert.equal(r.line, '10월 5일 자 세금계산서에서 275,000원만 들어왔습니다. 12월 21일까지의 자료로 보았습니다.');
  // 가게 돈의 「지금 받을 돈」과 나란히 서도 왜 섰는지 둘째 줄만 보고 아신다
  const line = async (...days) => (await open(t, [invoices(...days.map((d, i) => io(STAR, d, 110000 * (i + 1)))), bank('2026-10-01', '2026-12-22', [['2026-12-20', '이영희', 5000]])])).row('due').line; assert.equal(await line('2026-10-20'), '10월 20일 자 세금계산서의 입금이 통장에 없습니다. 12월 21일까지의 자료로 보았습니다.'); assert.match(await line('2026-10-20', '2026-11-05'), /^끊으신 세금계산서 2장의 입금이 통장에 없습니다\./);
  assert.match(r.detail.note, /10월 1일부터의 통장 자료로 보았습니다/);
  assert.equal(box.value, '안녕하세요, 만든 사진관입니다.\n10월 5일 자로 끊어 드린 세금계산서 550,000원 가운데 275,000원은 잘 받았습니다. 남은 275,000원은 언제쯤 보내 주실 수 있는지 여쭙니다.\n이미 보내셨으면 보내신 날을 알려 주세요. 제가 다시 살펴보겠습니다. 아직이시면 편하신 날을 알려 주시면 됩니다.\n감사합니다.');
  // 고쳐 쓰신 글을 그대로 복사한다. 카카오톡이 없는 PC에서는 복사만 한다
  o.ctl.field(box.key, '고쳐 쓴 글'); const mine = o.row('due'); assert.equal(mine.detail.acts[0].label, '글 복사'); assert.equal((await o.act(press(mine, 'copy'))).copied, true); assert.deepEqual(o.copied, ['고쳐 쓴 글']); o.ctl.field(box.key, ' '); assert.equal(o.row('due').detail.acts[0].disabled, true);
  const later = await o.act(press(r, 'later')); assert.match(later.say, /일주일 뒤에/); assert.equal(later.pass, true); assert.equal(o.row('due'), undefined); await o.act(later.undo); const got = await o.act(press(o.row('due'), 'got')); assert.deepEqual([got.say, got.pass, o.row('due')], ['받으신 것으로 적었습니다.', undefined, undefined]);
  // 카카오톡이 있으면 글을 복사하고 앞으로 꺼낸다
  const calls = [], talk = await part.ui.talk({}, { text: '글' }, null, { talk: v => { calls.push(v); return { ok: true, copied: true }; } }); assert.deepEqual([calls, talk.ok], [['글'], true]); assert.equal(find(face([invoices(io(MOON, '2026-10-05', 550000)), bank('2026-10-01', '2026-12-22')]), 'due').detail.acts[0].label, '복사하고 카카오톡 열기');
});

test('여쭙는 글: 여러 장, 많은 장, 깎아 드린 돈이 있을 때도 금액이 맞는다', () => {
  const one = (date, g, more = {}) => ({ id: date, date, g, left: g, due: date, said: false, word: '세금계산서', parts: [], ...more }), say = (list, left = list.reduce((n, b) => n + b.left, 0), shop = '만든 사진관') => askText({ name: '가', left, list }, shop).split('\n')[1];
  assert.equal(say([one('2026-10-05', 550000)]), '10월 5일 자로 끊어 드린 세금계산서 550,000원이 아직 통장에 보이지 않아 여쭙니다.'); assert.equal(say([one('2026-09-05', 550000), one('2026-10-05', 220000)]), '9월 5일, 10월 5일 자로 끊어 드린 세금계산서 2장, 모두 770,000원이 아직 통장에 보이지 않아 여쭙니다.');
  assert.equal(say(['07', '08', '09', '10'].map(m => one(`2026-${m}-05`, 100000))), '7월 5일부터 10월 5일까지 끊어 드린 세금계산서 4장, 모두 400,000원이 아직 통장에 보이지 않아 여쭙니다.'); assert.equal(say([one('2026-10-05', 550000, { left: 450000 })]), '10월 5일 자로 끊어 드린 세금계산서에서 남은 450,000원이 아직 통장에 보이지 않아 여쭙니다.', '취소하거나 깎아 드린 돈이 있으면 남은 금액만 말한다');
  assert.match(askText({ name: '가', left: 1, list: [one('2026-10-05', 1)] }, ''), /^안녕하세요\.\n/); assert.match(askText({ name: '가', left: 1, list: [one('2026-10-05', 1)] }, '', '2027-03-02'), /\n2026년 10월 5일 자로 끊어 드린 /);
});

const LOAN = [bank('2026-11-01', '2026-12-23', [['2026-11-08', '별빛기획(주)', 550000], ['2026-11-22', '새빛기획(주)', 330000]])];
test('세금계산서 적기: 고치기, 지우기, 회사 입금에서 열기', () => {
  const s = face(LOAN, { things: { who: WHOS, bill: [bill('1', MOON, '2026-12-03', 550000, { due: '2026-12-30', item: '행사 촬영' })] } }), edit = formOf(s, 'bill', '1'); assert.deepEqual(['job', 'who', 'date', 'item', 'g', 'added', 'claim', 'due'].map(k => valOf(edit, k)), ['save', 'moon', '2026-12-03', '행사 촬영', '550,000', 'in', '02', '2026-12-30']); assert.match(edit.title, /고치기/); assert.equal(formOf(s, 'bill', '없는 것'), null, '여신 사이에 지우셨으면 칸이 열리지 않는다');
  assert.deepEqual(fill(s, 'bill', { g: '660,000' }, '1').input, { do: 'bill.put', id: '1', who: 'moon', date: '2026-12-03', item: '행사 촬영', g: 660000, added: true, claim: '02', due: '2026-12-30' }); assert.equal(fill(s, 'bill', { claim: '01' }, '1').input.due, undefined, '받으셨으면 받기로 한 날은 묻지 않는다'); assert.match(formOf(s, 'bill', '1', { job: 'drop' }).title, /지우기/); assert.deepEqual(fill(s, 'bill', { job: 'drop' }, '1').input, { do: 'bill.drop', id: '1' });
  // 부가세를 더해 받으신 것은 공급가액으로 다시 보인다
  assert.deepEqual(['g', 'added'].map(k => valOf(formOf(face([], { things: { who: WHOS, bill: [bill('1', MOON, '2026-12-03', 550000, { added: false })] } }), 'bill', '1'), k)), ['500,000', 'out']);
  const only = face(LOAN), top = find(only, 'list'); assert.deepEqual([goOf(top), press(top, 'first').id], ['맨 위의 것부터 적기', 'from:' + only.parts.bill.firms[0].id], '큰 단추는 맨 위의 입금을 채워서 연다');
  const [a, b] = s.parts.bill.firms, known = formOf(s, 'bill', 'from:' + a.id), fresh = formOf(s, 'bill', 'from:' + b.id); assert.deepEqual(['who', 'date', 'g', 'claim'].map(k => valOf(known, k)), ['star', '2026-11-08', '550,000', '01']); assert.match(known.lead, /11월 8일에 「별빛기획\(주\)」에서 들어온 돈/); assert.ok(keysOf(fresh).includes('no')); assert.equal(valOf(fresh, 'name'), '새빛기획(주)', '모르는 곳이면 상호를 채워 새로 적게 한다');
  assert.deepEqual(fill(s, 'bill', { no: noOf(9), boss: '심청', item: '행사 촬영' }, 'from:' + b.id).input, { do: 'bill.put', from: b.id, no: noOf(9), name: '새빛기획(주)', boss: '심청', mail: '', date: '2026-11-22', item: '행사 촬영', g: 330000, added: true, claim: '01' });
  const cut = { ...s, parts: { bill: { ...s.parts.bill, firms: [{ ...a, who: '', no: noOf(77) }] } } }, far = formOf(cut, 'bill', 'from:' + a.id); assert.deepEqual([valOf(far, 'who'), far.fields[0].options[0]], ['no:' + noOf(77), ['no:' + noOf(77), '별빛기획(주)']], '목록이 길어 빠진 거래처도 고른 채로 연다');
  // 거래처를 적으셨다가 되돌리셨으면 그 세금계산서에서 다시 고르시게 한다
  const lost = face([], { things: { who: [STAR], bill: [A] } }), row = find(lost, 'list'); assert.match(textOf(row), /12월 3일 자 550,000원의 거래처가 지워졌습니다/); assert.deepEqual([press(row, 'fill').form, press(row, 'fill').id], ['bill.bill', '1']); assert.deepEqual([valOf(formOf(lost, 'bill', '1'), 'who'), formOf(lost, 'bill', '1').fields[1].options.map(q => q[1])], ['', ['고르기', '별빛기획(주)', '새 거래처']]); assert.match(fill(lost, 'bill', {}, '1').fail, /거래처를 골라/);
  // 비어 있는 것과 틀린 것을 달리 말한다
  const blank = find(face([], { things: { who: [{ ...MOON, boss: '' }], bill: [A] } }), 'list'); assert.deepEqual([goOf(row), goOf(blank)], ['바로잡기', '빈칸 채우기']); assert.match(row.line, /먼저 바로잡으실 곳이 1군데 있습니다/); assert.match(blank.line, /빈칸 1개를 먼저 채워 주세요/); assert.doesNotMatch(textOf(row), /빈칸/);
  // 새 거래처를 고르시면 거래처 칸이 더해지고, 되돌리시면 빠진다
  const many = face([], { things: { who: WHOS } }); assert.equal(valOf(formOf(many, 'bill'), 'who'), ''); assert.deepEqual(formOf(many, 'bill').fields[0].options.map(q => q[1]), ['고르기', '(주)달빛상사', '별빛기획(주)', '은빛스튜디오', '새 거래처']); assert.deepEqual(keysOf(formOf(many, 'bill', '', { who: 'new' })).slice(0, 5), ['who', 'no', 'name', 'boss', 'mail']); assert.ok(!keysOf(formOf(many, 'bill', '', { who: 'moon' })).includes('no'));
  for (const [more, re] of [[{}, /거래처를 골라/], [{ who: 'moon' }, /금액을 숫자로/], [{ who: 'moon', g: '1000', date: '' }, /날을 골라/]]) assert.match(fill(many, 'bill', more).fail, re);
});

test('적는 칸은 과세 유형에 맞게 열린다: 면세사업자, 간이과세자, 우리 가게, 거래처, 기준 바꾸기', () => {
  const free = face([], { kinds: 'free', things: { who: WHOS } }); assert.equal(formOf(free, 'bill').title, '계산서 적기'); assert.ok(!keysOf(formOf(free, 'bill')).includes('added')); assert.equal(formOf(free, 'bill').tell({ g: '1000' }), '');
  // 끊을 수 없는 기간이면 까닭을 말하고 그 답을 바꾸시게 한다
  const none = face([], { kinds: 'simple', set: { simple: { 2025: 'no' } } }), barred = formOf(none, 'bill'); assert.deepEqual([keysOf(barred), barred.go, valOf(barred, 'simple')], [['simple'], '바꾸기', 'no']); assert.match(barred.lead, /지금은 세금계산서를 끊을 수 없습니다/); assert.deepEqual(fill(none, 'bill', { simple: 'yes' }).input, { do: 'bill.rule', base: '2025', on: true }); assert.match(fill(none, 'bill').fail, /그만두기/);
  const s = face([], { things: { who: WHOS } }), w = formOf(s, 'who', 'moon'); assert.deepEqual(w.fields.map(q => q.value), [dash(MOON.no), '(주)달빛상사', '홍길동', '']); assert.doesNotMatch(w.lead, /그대로 둡니다/, '비우시면 비운 대로 적힌다'); assert.equal(fill(face([], { things: { who: [{ ...MOON, mail: 'moon@example.com' }] } }), 'who', { mail: '' }, 'moon').input.mail, '', '지우신 메일은 빈 채로 넘긴다'); assert.deepEqual(fill(s, 'who', { boss: '새대표' }, 'moon').input, { do: 'bill.who', id: 'moon', no: dash(MOON.no), name: '(주)달빛상사', boss: '새대표', mail: '' });
  assert.deepEqual(fill(s, 'who', { no: noOf(9), name: '새벽상점' }).input, { do: 'bill.who', no: noOf(9), name: '새벽상점', boss: '', mail: '' }); assert.equal(formOf(s, 'who', '없는 곳'), null);
  assert.deepEqual(keysOf(formOf(s, 'me')), ['name', 'boss'], '홈택스에서 안 번호는 묻지 않는다'); const bare = face([], { owner: { no: '', name: '', boss: '' } }); assert.deepEqual(keysOf(formOf(bare, 'me')), ['no', 'name', 'boss']); assert.deepEqual([formOf(bare, 'me').title, formOf(s, 'me').title], ['우리 가게 적기', '우리 가게 고치기']); assert.deepEqual(fill(bare, 'me', { no: OWNER.no, name: '만든 사진관', boss: '김가상' }).input, { do: 'bill.me', no: OWNER.no, name: '만든 사진관', boss: '김가상' });
  // 답하신 것은 그대로 골라져 있고, 아직이면 솔리오가 스스로 보고 있다고 말한다
  const said = face([], { kinds: 'simple', set: { must: 'no', simple: { 2025: 'no' } } }); assert.deepEqual(valuesOf(formOf(said, 'rule')), { must: 'no' }); assert.deepEqual(fill(said, 'rule', { must: 'yes' }).input, { do: 'bill.rule', must: 'yes' });
  // 간이과세자의 매출은 누르신 줄의 해만 여쭌다. 아직 답하지 않으셨으면 고르셔야 적힌다
  assert.deepEqual(valuesOf(formOf(said, 'rule', '2025')), { simple: 'no' }); assert.deepEqual(['yes', 'no'].map(simple => fill(said, 'rule', { simple }, '2025').input), [{ do: 'bill.rule', base: '2025', on: true }, { do: 'bill.rule', base: '2025', on: false }]); assert.equal(formOf(said, 'rule', '2023'), null); assert.match(fill(face([], { kinds: 'simple' }), 'rule', {}, '2025').fail, /바꾸실 답을 골라/);
  assert.deepEqual([keysOf(formOf(s, 'rule')), valOf(formOf(s, 'rule'), 'must'), formOf(s, 'rule').fields[0].options[0]], [['must'], '', ['', '아직 답하지 않았습니다']]); assert.match(fill(s, 'rule').fail, /바꾸실 답을 골라/); assert.deepEqual(fill(s, 'rule', { must: 'no' }).input, { do: 'bill.rule', must: 'no' });
  for (const [on, name, id] of [[s, 'bill', ''], [face(LOAN, { things: { who: WHOS, bill: [A] } }), 'bill', '1'], [face(LOAN), 'bill', 'from:' + face(LOAN).parts.bill.firms[0].id], [s, 'who', ''], [s, 'who', 'moon'], [free, 'bill', ''], [none, 'bill', ''], [bare, 'me', ''], [said, 'rule', ''], [said, 'rule', '2025']]) {
    const f = formOf(on, name, id); assert.doesNotMatch(JSON.stringify(f), ODD, name); assert.equal(new Set(keysOf(f)).size, f.fields.length); assert.ok(f.title && f.go && f.lead); assert.deepEqual([...front.faults()], []);
    for (const q of f.fields) assert.ok(q.label && (q.options ? q.options.length && q.options.every(o => o.length === 2 && typeof o[0] === 'string' && o[1]) && q.options.some(o => o[0] === q.value) : q.date ? /^\d{4}-\d\d-\d\d$/.test(q.max) : q.max > 0 && q.hint), `${name} ${q.key}`);
  }
});

test('종이로 끊으시면 안 되는 곳에는 과세와 면세를 가리지 않고 말하고, 작은 가게의 예외는 개인에게만 말한다', () => {
  const of = more => { const r = find(face(more.tables || [], { today: '2027-01-13', things: three, ...more }), 'list'); return [r.detail.note, r.detail.blocks[0].text]; }, paper = /종이로 끊으시면 가산세가 붙습니다/, small = /4,800만 원에 못 미치거나 올해 문을 여셨으면 붙지 않습니다/;
  const corp = of({ kinds: 'free', shop: { corp: true } }); assert.match(corp[0], /^법인은 종이로/); assert.doesNotMatch(corp[1], small); const one = of({ kinds: 'free' }); assert.doesNotMatch(one[0], paper); assert.match(one[1], small);
  const big = of({ kinds: 'free', tables: [H.cardSales([['2025-03-02', '11:00', '만든카드', '1', 99000000]])] }); assert.match(big[0], /^2025년 매출이 8,000만 원 이상이라 종이로/); assert.match(of({ shop: { corp: true } })[0], paper); assert.doesNotMatch(of({})[1], small);
});

test('금액은 쉼표와 원만 떼고 읽고, 미리 보이는 공급가액과 세액은 본체의 셈과 같다', () => {
  const s = face([], { things: { who: WHOS } }), g = v => { const r = fill(s, 'bill', { who: 'moon', g: v }); return r.input ? r.input.g : 0; }; assert.deepEqual(['550,000', ' 550000원 ', '₩1,000', '55만원', '1.5', '-3000', '', '123456789012'].map(g), [550000, 550000, 1000, 0, 0, 0, 0, 0]);
  for (const n of [1, 9, 10, 11, 99999, 123456, 150000, 550000, 9999999999]) for (const added of [true, false]) for (const free of [true, false]) assert.deepEqual(splitOf(n, { added, free }), F.split(n, { added, free }), `${n} ${added} ${free}`);
});

test('누르신 뒤의 말은 하신 일에 맞고, 이어서 하실 일은 단추 아래에 남긴다', () => {
  const say = (what, p, r = {}) => front.say(front.of('bill.' + what), p, r), file = r => say('file', {}, { file: '세금계산서_2026-12_3건.xlsx', files: 1, n: 3, again: false, opened: true, web: true, ...r }), all = [];
  assert.match(file({ opened: false, web: false }).note, /폴더는 열지 못했습니다\. 「세금계산서_2026-12_3건\.xlsx」는 장부의 내보내기 폴더에 있습니다\. 브라우저는 열지 못했습니다\. 주소창에 hometax/); assert.match(file({ files: 2, n: 60 }).note, /부터 파일 2개가 든 폴더/); assert.equal(file({ files: 2, n: 60 }).say, '엑셀에 60건을 담았습니다.'); assert.equal(file({ again: true }).say, undefined, '새로 만들지 않았으면 만들었다고 하지 않는다');
  assert.match(say('put', {}, { again: true, twin: true }).say, /두 번 적으신 것은 아닌지/); assert.match(say('put', {}, { twin: true }).say, /홈택스 자료에 같은 것이/); assert.equal(say('put', { id: '1' }).say, '고쳐 적었습니다.'); assert.equal(say('cash', { ans: 'own' }, { told: true }).say, '매출이 아닌 돈으로 적었습니다.', '장부에도 답했으면 다시 부탁하지 않는다');
  for (const [what, p, r] of [['who', { id: 'a' }], ['who', {}], ['put', {}], ['drop', {}], ['file', {}, { file: '가.xlsx', files: 1, n: 1 }], ['sent', {}, { n: 1 }], ['miss', { ok: true }], ['miss', { ok: false }], ['same', {}], ['cash', { ans: 'done' }], ['cash', { ans: 'own' }], ['pass', {}], ['old', {}], ...['got', 'later', 'stop'].map(what => ['paid', { what }]), ['me', {}], ['rule', { must: 'yes' }], ['rule', { must: 'no' }], ['rule', { base: '2025', on: true }], ['rule', { base: '2025', on: false }], ['rule', { must: 'yes', base: '2025', on: true }]]) { const v = say(what, p, r); assert.ok(v.say || v.note, what); assert.doesNotMatch(JSON.stringify(v), ODD, what); all.push([what, v.pass === true]); }
  assert.deepEqual(all.filter(v => v[1]).map(v => v[0]), ['drop', 'pass', 'old', 'paid', 'paid'], '넘기거나 거두신 것은 끝낸 일로 기뻐하지 않는다'); assert.deepEqual([...front.faults()], []);
});

test('장부에서 끊었다고 하신 거래를 고르시면, 홈택스 자료에 없는 것은 없다고 말한다', () => {
  const s = face([invoices(io(MOON, '2026-12-05', 550000), io(SILVER, '2026-12-28', 110000))], { today: '2027-01-05', things: { who: WHOS, bill: [sent('2026-12-24', A), sent('2027-01-05', B)] } }), told = ref => front.told({ part: 'bill', ref, raws: [] }, s)[0]; assert.match(told('1').text, /홈택스 자료에는 없습니다\. 장부에는 매출로 세어 두었습니다/); assert.match(told('2').text, /홈택스 매출 자료가 오면/); assert.deepEqual(told('1').acts.map(a => a.run.tax), [{ do: 'bill.miss', id: '1', ok: false }]); assert.doesNotMatch(told('1').text + told('2').text, ODD);
  assert.deepEqual(front.told({ part: 'bill', ref: '1', raws: [] }, snap()), []);
});

/* ── 장부의 판 ── */
const [WAIT, DUE, SENT, WHO, RULE] = ['끊을 세금계산서', '못 받은 돈', '홈택스 자료에 아직 없는 세금계산서', '거래처', '기준'], caseOf = name => face(...CASES.find(c => c[0] === name).slice(1));
test('판은 지금 하실 일 하나를 첫 글로 말하고, 단추마다 할 일이 있으며, 노란 단추는 적기 하나다', () => {
  const done = new Set(), opened = new Set(), HEAD = {
    '엑셀을 만든 뒤에 하나를 따로 끊은 것': '세금계산서 2건을 1월 11일까지 끊어 주세요', '엑셀을 만든 뒤에 고친 것': '세금계산서 2건을 1월 11일까지 끊어 주세요', '우리 가게를 거래처로 적은 것': '세금계산서 1건을 1월 11일까지 끊어 주세요', '거래처가 지워진 것': '세금계산서 1건을 1월 11일까지 끊어 주세요', '홈택스에 이미 있는 것': '세금계산서 1건을 1월 11일까지 끊어 주세요',
    '기한이 지난 것': '세금계산서 3건의 기한이 지났습니다', '신고 기한도 지난 것': '세금계산서 3건의 기한이 지났습니다', '면세사업자': '계산서 3건을 1월 11일까지 끊어 주세요', '면세사업자, 기한이 지난 것': '계산서 3건의 기한이 지났습니다', '면세 법인': '계산서 3건의 기한이 지났습니다', '간이과세자, 끊을 수 없음': '끊을 수 없는 세금계산서가 3건 있습니다',
    '홈택스 자료에 없는 것': '홈택스 자료에 없는 세금계산서가 2건 있습니다', '홈택스 자료가 그 앞까지인 것': '홈택스 자료에 없는 세금계산서가 1건 있습니다', '회사 입금': '세금계산서가 없는 회사 입금이 2건 있습니다', '회사 입금 하나': '세금계산서가 없는 회사 입금이 1건 있습니다', '세금계산서보다 더 보낸 돈': '세금계산서가 없는 회사 입금이 1건 있습니다',
    // 세금계산서를 적으신 적도 기준을 답하신 적도 없으면 판이 서지 않는다
    '현금영수증, 급한 것과 지난 것': '', '현금영수증, 업종을 모름': '', '현금영수증, 지난 것만': '지금 끊을 세금계산서가 없습니다', '현금영수증 자료가 있음': '', '못 받은 돈': '아직 못 받은 돈이 1,660,000원 있습니다' };
  for (const name of Object.keys(HEAD)) assert.ok(CASES.some(c => c[0] === name), name);
  for (const [name, tables, more] of CASES) {
    const s = face(tables, more), v = pageOf(s), { can, asks } = s.parts.bill; assert.equal(v?.head || '', HEAD[name] ?? '세금계산서 3건을 1월 11일까지 끊어 주세요', name); if (!v) continue;
    assert.deepEqual(validatePage(v), [], name); assert.equal(v.label, '세금계산서'); assert.doesNotMatch(JSON.stringify([v.head, v.lead, v.blocks, v.note, v.acts.map(a => a.label)]), ODD, name); for (const a of v.acts) works(s, a, name, done, opened);
    assert.deepEqual(v.acts.filter(a => a.go).map(a => a.label), can === 'none' ? [] : [can === 'free' ? '계산서 적기' : '세금계산서 적기'], name); assert.equal(/먼저 답해 주세요/.test(v.lead), !!asks, name);
  }
  assert.deepEqual([...done].sort(), ['drop', 'miss', 'paid', 'same']); assert.deepEqual([...opened].sort(), ['bill.bill', 'bill.me', 'bill.rule', 'bill.who']);
  // 오늘까지이면 그렇게 말하고, 몇 건만 지났으면 나눠 말한다. 기한이 지난 것은 가산세까지 말한다
  const of = (today, ...bills) => { const v = pageOf(face([], { today, things: { who: WHOS, bill: bills } })); return [v.head, v.lead]; }; assert.deepEqual(of('2027-01-11', A), ['세금계산서 1건을 오늘까지 끊어 주세요', '']); assert.deepEqual(of('2027-01-13', A, bill('9', STAR, '2027-01-04', 110000)), ['세금계산서 2건 가운데 1건은 기한이 지났습니다', '1월 25일까지 끊으시면 가산세가 공급가액의 1%이고, 그 뒤에는 2%입니다.']);
  // 다 끊으셨고 받을 돈도 없으면 하실 일이 없다고 말한다. 거래처가 없으면 처음 한 번을 말한다
  const calm = more => { const v = pageOf(face([], more)); return [v.head, v.lead]; }; assert.deepEqual(calm({ things: { who: WHOS } }), ['지금 끊을 세금계산서가 없습니다', '새로 하신 일이 있으면 거래처를 고르고 금액만 적어 주세요.']); assert.match(calm({ set: { must: 'no' } })[1], /처음 한 번만/); assert.equal(pageOf(face([])), null);
});

test('판의 목록: 끊을 것에는 기한과 채우실 것이, 홈택스에 없는 것에는 아는 까닭이, 거래처에는 번호와 대표자가 선다', () => {
  const s = face([], { today: '2027-01-05', things: { ...three, bill: [A, bill('4', SILVER, '2027-01-04', 220000)] } }), v = pageOf(s); assert.equal(listIn(v, WAIT).side, '2건, 770,000원'); assert.deepEqual(rowsIn(v, WAIT), [['12월 3일', '(주)달빛상사', '제품 촬영. 1월 11일까지 끊으시면 됩니다.', '550,000원'], ['1월 4일', '은빛스튜디오', '제품 촬영. 2월 10일까지 끊으시면 됩니다.', '220,000원']]);
  assert.deepEqual(listIn(v, WAIT).rows.map(r => runOf(v, r.acts[0])), [{ ui: 'book', form: 'bill.bill', id: '1' }, { ui: 'book', form: 'bill.bill', id: '4' }], '줄마다 그 세금계산서를 고친다'); assert.deepEqual(rowsIn(v, WHO).find(r => r[0] === MOON.name), [MOON.name, `${dash(MOON.no)}, 홍길동`]); assert.equal(listIn(v, WHO).side, '3곳');
  const today = v.blocks.find(b => b.t === 'alerts').rows; assert.deepEqual([today.length, runOf(v, today[0].act)], [1, { ui: 'go', row: 'ops:tax-bill-list' }], '엑셀을 만들고 끊는 일은 오늘의 그 줄로 간다');
  // 비었거나 잘못 적힌 것은 그 줄에 까닭이 서고 위로 올라온다
  const odd = pageOf(caseOf('빈칸과 긴 글이 있는 것')); assert.equal(odd.lead, '5군데를 먼저 바로잡아 주세요. 아래에 점으로 표시해 두었습니다.'); assert.deepEqual(listIn(odd, WAIT).rows.map(r => [r.k, !!r.alert]), [['12월 10일', true], ['12월 3일', false], ['12월 21일', false]], '거래처의 빈칸은 거래처 줄에 점이 서니 세금계산서의 차례를 바꾸지 않는다'); assert.equal(listIn(odd, WAIT).rows[0].line, '품목이 비어 있습니다. 홈택스에 꼭 적어야 하는 칸입니다.');
  assert.deepEqual(rowsIn(odd, WHO).map(r => r[1]).sort(), ['대표자 이름이 비어 있습니다. 홈택스에 꼭 적어야 하는 칸입니다.', '사업자번호가 맞지 않습니다.', '상호가 깁니다. 홈택스에는 한글 35자까지 적을 수 있습니다.']); assert.deepEqual([listIn(odd, RULE).rows.at(-1).line, odd.acts.find(a => a.id === 'me').label], ['사업자번호와 상호, 대표자 이름을 적어 주세요.', '적기']);
  const blank = pageOf(face([], { today: '2027-01-08', things: { who: [STAR, { ...MOON, boss: '' }], bill: [A, B] } })); assert.match(blank.lead, /^빈칸 1개를 먼저 채워 주세요/); assert.deepEqual(listIn(blank, WHO).rows.map(r => [r.name, !!r.alert]), [[MOON.name, true], [STAR.name, false]]); assert.match(pageOf(caseOf('거래처가 지워진 것')).blocks.find(b => b.t === 'list').rows[0].line, /거래처가 지워졌습니다\. 다시 골라 주세요/);
  // 이미 끊으신 것 같은 것, 기한이 지난 것, 끊을 수 없는 것
  assert.match(rowsIn(pageOf(caseOf('홈택스에 이미 있는 것')), WAIT)[0][2], /12월 3일 날짜로 끊으신 같은 금액이 홈택스 자료에 있습니다/); assert.match(rowsIn(pageOf(caseOf('기한이 지난 것')), WAIT)[0][2], /기한인 1월 11일이 지났습니다/); const none = pageOf(caseOf('간이과세자, 끊을 수 없음')); assert.equal(listIn(none, WAIT), undefined); const [bar] = listIn(none, '적어 두신 세금계산서').rows; assert.match(bar.line, /세금계산서를 끊을 수 없는 날짜입니다/); assert.deepEqual(bar.acts.map(id => none.acts.find(a => a.id === id).label), ['고치기', '지우기']); assert.deepEqual(runOf(none, bar.acts[1]), { do: 'bill.drop', id: '1' });
  // 회사 입금이 첫 글이면 합계만 말하고, 다른 일이 먼저면 몇 건인지까지 말한다
  const told = v => v.blocks.find(b => b.t === 'alerts').rows.map(r => r.text), FIRM = [bank('2026-11-01', '2026-12-23', [['2026-12-22', '새빛기획(주)', 330000]]), invoices(io(STAR, '2026-10-05', 110000), io(STAR, '2026-12-27', 110000))]; assert.deepEqual(told(pageOf(caseOf('회사 입금'))), ['모두 880,000원입니다. 하나씩 적거나 넘기시는 일은 「오늘」에서 이어집니다.']); assert.deepEqual(told(pageOf(caseOf('면세사업자'))), ['홈택스에 옮겨 적으실 값을 「오늘」에 모아 두었습니다.']); const both = pageOf(face(FIRM, { today: '2027-01-08', things: three })); assert.deepEqual([told(both).length, told(both)[1], both.blocks[0].rows[1].act], [2, '회사에서 들어온 돈 가운데 세금계산서를 찾지 못한 것도 1건, 330,000원 있습니다.', undefined]);
  // 끊었다고 하셨는데 홈택스 자료에 없는 것은 아는 것을 함께 말하고, 아직 자료가 오지 않은 것은 그대로 둔다
  const miss = pageOf(caseOf('홈택스 자료에 없는 것')), l = listIn(miss, SENT).rows; assert.deepEqual(l.map(r => [r.k, r.line, r.alert, ...r.acts.map(id => miss.acts.find(a => a.id === id).label)]), [['12월 3일', '홈택스에는 같은 금액이 12월 5일 날짜로 있습니다.', true, '그것이 맞아요', '안 끊었어요'], ['12월 10일', '넣으신 홈택스 자료에 없습니다.', true, '끊은 것이 맞아요', '안 끊었어요']]);
  assert.match(rowsIn(pageOf(caseOf('홈택스 자료가 그 앞까지인 것')), SENT)[0][2], /자료는 12월 5일 것까지입니다/); const wait = pageOf(face([invoices(io(SILVER, '2026-12-28', 110000))], { today: '2027-01-05', things: { who: WHOS, bill: [sent('2026-12-24', { ...B, sure: '2026-12-31' }), sent('2027-01-05', A)] } }));
  assert.deepEqual(listIn(wait, SENT).rows.map(r => [r.k, r.line, !!r.alert, r.acts.length]), [['12월 10일', '자료에는 없어도 끊은 것이 맞다고 하셨습니다.', false, 1], ['12월 3일', '1월 5일에 끊었다고 하셨습니다.', false, 1]]); const pick = v => v.acts.some(a => a.label === '파일 고르기'), only = face([], { things: { who: WHOS, bill: [sent('2026-12-24', A)] } }); assert.equal(only.parts.bill.blind.n, 0); assert.deepEqual([pick(wait), pick(pageOf(only)), pick(v)], [true, true, false]);
  // 열 달이 넘은 날짜는 해를 붙여야 올해의 그날로 읽히지 않는다
  const old = pageOf(face([], { today: '2027-01-05', things: { who: WHOS, bill: [sent('2026-01-20', bill('7', MOON, '2026-01-10', 550000)), sent('2026-12-24', B)] } })); assert.deepEqual(rowsIn(old, SENT).map(r => [r[0], r[2]]), [['12월 10일', '12월 24일에 끊었다고 하셨습니다.'], ['2026년 1월 10일', '2026년 1월 20일에 끊었다고 하셨습니다.']]);
  const [late] = rowsIn(pageOf(face([], { today: '2027-01-05', things: { who: WHOS, bill: [bill('7', MOON, '2026-01-10', 550000)] } })), WAIT); assert.deepEqual([late[0], late[2]], ['2026년 1월 10일', '제품 촬영. 기한인 2026년 2월 10일이 지났습니다.']);
  // 「오늘」의 줄도 같다. 1월에 끊으시는 지난달의 것에는 해를 붙이지 않는다
  for (const [today, why] of [['2027-01-05', '12월 17일 제품 촬영'], ['2027-05-20', '2026년 12월 17일 제품 촬영']]) assert.equal(find(face([], { today, things: { who: WHOS, bill: [bill('7', MOON, '2026-12-17', 550000)] } }), 'list').detail.blocks.find(b => b.t === 'picks').rows[0].why, why);
});

test('판의 못 받은 돈: 「오늘」에는 셋까지 서지만 여기서는 모두 보이고, 미루신 것까지 더한 합이 「가게 돈」의 글과 같다', () => {
  const five = ['한빛문구(주)', '가온기획', '물결스튜디오', '새벽상점(주)', '다온식품'].map((name, i) => who('d' + i, 50 + i, name, '가' + '나다라마바'[i])), t = [invoices(...five.map((w, i) => io(w, `2026-10-0${i + 5}`, 110000 * (i + 1)))), bank('2026-10-01', '2026-12-22', [['2026-10-20', '다온식품', 50000]])], dues = s => onlyOnce({ rows: rowsOf(s) }).rows.filter(r => r.id.startsWith('ops:tax-bill-due-')), sums = s => [listIn(pageOf(s), DUE).side, part.shop(s)];
  const s = face(t), v = pageOf(s); assert.equal(dues(s).length, 3); assert.match(dues(s)[2].detail.note, /그 밖에 2곳은 장부의 「세금계산서」에 모아 두었습니다/); assert.doesNotMatch(dues(s)[1].detail.note, /그 밖에/); assert.deepEqual(rowsIn(v, DUE).map(r => [r[0], r[2]]), five.map((w, i) => [w.name, ['110,000원', '220,000원', '330,000원', '440,000원', '500,000원'][i]]));
  assert.deepEqual(sums(s), ['세금계산서 5건, 1,600,000원', [{ k: 'owed', text: '세금계산서 5건 1,600,000원' }]]); assert.equal(v.head, '아직 못 받은 돈이 1,600,000원 있습니다'); assert.match(JSON.stringify(v.blocks), /12월 21일까지의 통장 자료로 보았습니다/); assert.equal(rowsIn(v, DUE)[4][1], '10월 9일에 끊으셨고 한 달이 지났습니다. 50,000원은 들어왔습니다.');
  // 미루신 것은 흐리게 남고 언제 다시 알리는지 말한다. 그만 알리신 것은 어디에도 세지 않는다
  const [o] = s.parts.bill.owed, skip = more => face(t, { things: { skip: o.list.map(x => ({ id: x.id, at: '2026-12-24', parts: [], ...more })) } }), later = skip({ state: 'later', until: '2026-12-31' }), stop = skip({ state: 'stop' }); assert.deepEqual([dues(later).length, dues(later)[0].id === dues(s)[0].id], [3, false], '「오늘」에서는 쉰다'); assert.deepEqual(sums(later), sums(s)); assert.deepEqual(listIn(pageOf(later), DUE).rows.map(r => [r.name, !!r.dim]).slice(-2), [['다온식품', false], ['한빛문구(주)', true]]); assert.match(rowsIn(pageOf(later), DUE).at(-1)[1], /12월 31일에 다시 알려 드립니다/);
  assert.deepEqual(sums(stop), ['세금계산서 4건, 1,490,000원', [{ k: 'owed', text: '세금계산서 4건 1,490,000원' }]]); assert.equal(pageOf(stop).acts.filter(a => a.label === '받았어요').length, 4);
  // 여러 장과 받기로 한 날
  const many = pageOf(face([bank('2026-10-01', '2026-12-22')], { things: { who: WHOS, bill: [sent('2026-10-31', bill('1', MOON, '2026-10-05', 110000, { due: '2026-11-10' })), sent('2026-10-31', bill('2', MOON, '2026-10-20', 220000, { due: '2026-12-01' })), sent('2026-10-31', bill('3', STAR, '2026-10-07', 330000, { due: '2026-11-20' })), sent('2026-10-31', bill('4', SILVER, '2026-10-08', 10000)), sent('2026-10-31', bill('5', SILVER, '2026-10-08', 20000))] } }));
  assert.deepEqual(rowsIn(many, DUE).map(r => r[1]), ['10월 8일에 2장을 끊으셨고 모두 한 달이 지났습니다.', '10월 5일부터 10월 20일까지 2장을 끊으셨고 11월 10일부터 받기로 하셨습니다.', '10월 7일에 끊으셨고 11월 20일에 받기로 하셨습니다.']);
  // 한 거래처의 것을 하나만 미루셨으면 두 줄로 서고, 줄마다 제 것만 받으신 것으로 적는다
  const half = pageOf(face([bank('2026-10-01', '2026-12-22')], { things: { who: WHOS, bill: [sent('2026-10-31', bill('1', MOON, '2026-10-05', 110000)), sent('2026-10-31', bill('2', MOON, '2026-10-20', 220000))], skip: [{ id: 'bill:1', state: 'later', at: '2026-12-20', until: '2026-12-27', parts: [] }] } })), pair = listIn(half, DUE).rows; assert.deepEqual(validatePage(half), []); assert.deepEqual(pair.map(r => [r.name, r.text, !!r.dim]), [[MOON.name, '220,000원', false], [MOON.name, '110,000원', true]]); assert.equal(new Set(pair.map(r => runOf(half, r.acts[0]).mark)).size, 2);
  // 아직 때가 안 된 것과 통장 자료가 모자란 것은 못 받았다고 하지 않고 따로 말한다
  const rest = pageOf(face([invoices(io(MOON, '2026-10-05', 550000), io(STAR, '2026-11-05', 330000), io(SILVER, '2026-12-10', 110000)), bank('2026-10-01', '2026-11-20')])); assert.equal(rest.head, '아직 못 받은 돈이 550,000원 있습니다'); assert.deepEqual(rest.blocks.find(b => b.t === 'table').rows, [['아직 받을 때가 안 된 돈', '1건, 110,000원'], ['통장 자료가 모자라 받았는지 모르는 돈', '1건, 330,000원']]); assert.ok(rest.acts.some(a => a.label === '파일 고르기'));
  const free = face([bank('2026-10-01', '2026-12-22')], { kinds: 'free', things: { who: WHOS, bill: [sent('2026-10-31', { ...bill('1', MOON, '2026-10-05', 110000), supply: 110000, vat: 0 })] } }); assert.deepEqual(sums(free), ['계산서 1건, 110,000원', [{ k: 'owed', text: '계산서 1건 110,000원' }]]); assert.deepEqual(part.shop(face([])), []);
});

test('목록이 길어도 조각 안의 단추는 예순 개를 넘지 않고, 넘겨 보면 빠지는 것이 없다', async () => {
  const many = Array.from({ length: 31 }, (_, i) => who('w' + i, 100 + i, `만든상사${i}(주)`, '홍길동')), day = i => String(i + 1).padStart(2, '0'), gone = (x, w) => ({ ...x, sent: { on: '2026-10-31', at: Date.parse('2026-10-31'), no: w.no, claim: '02' } });
  const s = face([bank('2026-10-01', '2027-01-04')], { today: '2027-01-05', things: { who: many, bill: [...many.slice(0, 24).map((w, i) => bill('a' + i, w, `2026-12-${day(i)}`, 110000 + i)), ...many.slice(0, 26).map((w, i) => gone(bill('b' + i, w, `2026-10-${day(i)}`, 220000 + i), w))] } }), u = room(), next = (v, what) => v.acts.find(a => a.id === `${what}-next`);
  for (const [what, title, n, unit] of [['wait', WAIT, 24, '건'], ['due', DUE, 26, '곳'], ['sent', SENT, 26, '건'], ['who', WHO, 31, '곳']]) {
    const seen = [], at = [];
    for (let i = 0; i < 9; i++) { const v = pageOf(s, u), rows = listIn(v, title).rows; assert.deepEqual(validatePage(v), []); assert.ok(inside(v).length <= 60, `${inside(v).length}개`); seen.push(...rows.slice(0, -1).map(r => r.k + r.name)); at.push(rows.at(-1).name); if (next(v, what).disabled) break; assert.equal((await part.ui.turn({ ui: front.uiOf(part, u) }, next(v, what).run.tax)).ok, true); }
    assert.deepEqual([seen.length, new Set(seen).size], [n, n], title); assert.match(at[0], new RegExp(`^${n}${unit} 가운데 1번째부터 \\d+번째까지$`)); assert.match(at.at(-1), new RegExp(`부터 ${n}번째까지$`)); assert.ok(at.length > 1);
  }
  // 뒤쪽을 보시던 목록이 짧아지면 남은 쪽을 보인다. 짧은 목록에는 넘기는 단추가 없다
  assert.deepEqual(u.mem.bill.at, { wait: 1, due: 2, sent: 2, who: 2 }); const few = pageOf(face([], { today: '2027-01-05', things: three }), u); assert.equal(listIn(few, WAIT).rows.length, 3); assert.equal(next(few, 'wait'), undefined);
  // 줄마다 단추가 둘인 때도 넘지 않는다: 홈택스 자료에 없다고 여쭙는 것, 끊을 수 없는 것
  const gone30 = many.slice(0, 30).map((w, i) => gone(bill('b' + i, w, `2026-10-${day(i)}`, 220000 + i), w)), twice = pageOf(face([invoices(io(SILVER, '2026-09-30', 1100), io(SILVER, '2026-12-28', 1100))], { today: '2027-01-05', things: { who: many, bill: gone30 } })), bars = pageOf(face([], { today: '2027-01-05', kinds: 'simple', set: { simple: { 2025: 'no' } }, things: { who: many, bill: many.slice(0, 30).map((w, i) => bill('a' + i, w, `2026-12-${day(i)}`, 110000 + i)) } }));
  for (const [v, title, all] of [[twice, SENT, '30건'], [bars, '적어 두신 세금계산서', '30건, 3,300,435원']]) { assert.deepEqual(validatePage(v), []); assert.equal(listIn(v, title).side, all); assert.ok(inside(v).length > 50 && inside(v).length <= 60, `${inside(v).length}개`); assert.equal(listIn(v, title).rows[0].acts.length, 2); }
  // 단추가 남으면 스무 줄까지 보인다
  assert.equal(listIn(pageOf(face([], { things: { who: many } })), WHO).rows.length, 21);
});

test('판의 기준: 지금 답과 그 답으로 달라지는 것을 말하고, 답하지 않으셨으면 어떻게 보고 있는지 말한다', () => {
  const of = more => rowsIn(pageOf(face([], { things: { who: WHOS }, ...more })), RULE), shop = ['세금계산서에 적힐 우리 가게', `만든 사진관, ${dash(OWNER.no)}, 김가상`], SMALL = '2025년 매출 4,800만 원 이상';
  assert.deepEqual(of({}), [['현금영수증을 꼭 끊는 업종', '사진과 영상 촬영 업종으로 보고 기한을 알려 드리고 있습니다.', '답하지 않음'], shop]); assert.equal(of({ owner: { ...OWNER, name: '달빛' } })[0][1], '꼭 끊는 업종으로 보고 기한을 알려 드리고 있습니다.');
  assert.deepEqual(of({ set: { must: 'yes' } })[0].slice(1), ['10만 원부터는 받은 날부터 5일 안에 끊으시도록 알려 드립니다.', '맞습니다']); assert.deepEqual(of({ set: { must: 'no' } })[0].slice(1), ['손님이 달라고 하실 때만 끊으시면 되어 기한을 알리지 않습니다.', '아닙니다']);
  const simple = (told, more = {}) => of({ kinds: 'simple', ...(told ? { set: { simple: { 2025: told } } } : {}), ...more })[1]; assert.deepEqual(simple('yes'), [SMALL, '세금계산서를 끊으실 수 있습니다.', '맞습니다']); assert.deepEqual(simple('no'), [SMALL, '세금계산서 대신 현금영수증을 끊으시면 됩니다.', '아닙니다']); assert.deepEqual(simple(''), [SMALL, '이보다 적으셨으면 세금계산서를 끊을 수 없습니다.', '답하지 않음']);
  assert.deepEqual(of({ kinds: 'free' }).at(-1), ['계산서에 적힐 우리 가게', shop[1]]); assert.deepEqual(of({ owner: { no: '', name: '', boss: '' } }).at(-1), [shop[0], '아직 적지 않으셨습니다.']);
  // 끊으실 것이 있는데 먼저 답하거나 적으셔야 하는 줄에만 점이 선다
  const dots = more => listIn(pageOf(face([], { today: '2027-01-08', things: { who: WHOS, bill: [A] }, ...more })), RULE).rows.map(r => !!r.alert); assert.deepEqual([dots({}), dots({ kinds: 'simple' }), dots({ kinds: 'simple', set: { simple: { 2025: 'yes' } } }), dots({ owner: { no: '', name: '', boss: '' } })], [[false, false], [false, true, false], [false, false, false], [false, true]]);
});

test('간이과세자의 지난 매출: 일하신 날마다 갈리는 해가 달라, 답해 달라는 해마다 기준에 줄이 서고 그 줄에서 답하신다', () => {
  // 한 해의 7월부터 다음 해 6월까지의 일은 그 앞 해의 매출로 가른다. 6월의 일은 재작년, 12월의 일은 지난해의 매출이다
  const J = bill('j', MOON, '2026-06-20', 550000), D = bill('d', STAR, '2026-12-10', 1100000), may = [bank('2026-05-01', '2027-01-04', [['2026-05-12', '새빛기획(주)', 330000]])], turn = (a, b, day) => [{ from: '', kind: a }, { from: day, kind: b }];
  const yearRows = v => listIn(v, RULE).rows.filter(r => /년 매출/.test(r.name)), marks = v => yearRows(v).map(r => r.name.slice(0, 4) + (r.alert ? ' 여쭘' : '')), of = (tables, more) => face(tables, { today: '2026-12-24', kinds: 'simple', ...more, things: { who: WHOS, bill: more.bills || [] } });
  for (const [name, tables, more, want] of [
    ['12월의 일', [], { today: '2027-01-05', bills: [D] }, ['2025 여쭘']], ['12월의 일과 5월에 들어온 회사의 돈', may, { today: '2027-01-05', bills: [D] }, ['2025 여쭘', '2024 여쭘']], ['5월에 들어온 회사의 돈만', may, { today: '2027-01-05' }, ['2025', '2024 여쭘']], ['늦게 적은 6월의 일', [], { bills: [J] }, ['2025', '2024 여쭘']], ['6월의 일과 12월의 일', [], { bills: [J, D] }, ['2025 여쭘', '2024 여쭘']],
    ['7월 초에 끊는 6월의 일', [], { today: '2026-07-05', bills: [J] }, ['2025', '2024 여쭘']], ['지난해는 이미 답하셨다', [], { today: '2026-07-05', bills: [J], set: { simple: { 2025: 'yes' } } }, ['2025', '2024 여쭘']], ['7월에 일반과세자가 되셨다', [], { today: '2026-07-05', kinds: turn('simple', 'normal', '2026-07-01'), bills: [J] }, ['2024 여쭘']],
    ['끊을 기한이 모두 지난 돈으로는 여쭙지 않는다', [bank('2025-03-01', '2026-12-23', [['2025-03-12', '새빛기획(주)', 330000]])], {}, ['2025']] ]) {
    const simple = { ...more.set?.simple }, at = () => of(tables, { ...more, set: { simple } }); let s = at(); assert.deepEqual(marks(pageOf(s)), want, name);
    // 점이 선 줄의 「바꾸기」로 답하시면 그 줄의 점이 내려가고, 모두 답하시면 더 여쭙지 않는다
    for (let left = want.filter(m => /여쭘/.test(m)).length; left; left--) {
      const v = pageOf(s), row = yearRows(v).find(r => r.alert), { ui, form, id } = runOf(v, row.acts[0]), got = fill(s, form.slice(5), { simple: 'yes' }, id).input; assert.match(v.lead, new RegExp(`${s.parts.bill.asks}년 매출이 4,800만 원 이상일 때만 .* 먼저 답해 주세요`), name);
      assert.deepEqual([ui, row.name.slice(0, 4), got], ['book', id, { do: 'bill.rule', base: id, on: true }], name); simple[id] = 'yes'; s = at(); assert.equal(marks(pageOf(s)).filter(m => /여쭘/.test(m)).length, left - 1, name);
    }
    assert.equal(s.parts.bill.asks, '', name); assert.doesNotMatch(pageOf(s).lead, /먼저 답해/, name);
  }
  assert.equal(of(may, { today: '2027-01-05', bills: [D] }).parts.bill.asks, '2025', '적어 두신 세금계산서의 해를 먼저 여쭌다');
  // 답하신 해는 그 답에 걸린 것이 있으면 늦은 뒤에도 보이고, 일반과세자가 되신 뒤의 일에는 걸리지 않는다
  assert.deepEqual(marks(pageOf(of([], { today: '2027-02-10', bills: [J], set: { simple: { 2024: 'no' } } }))), ['2025', '2024']); assert.deepEqual(marks(pageOf(of([], { today: '2027-03-10', kinds: turn('simple', 'normal', '2027-01-01'), bills: [bill('m', MOON, '2027-03-05', 330000)], set: { simple: { 2025: 'yes' } } }))), []);
  // 언제의 일에 쓰는 답인지는 해가 여럿이거나 오늘의 해가 아닐 때만 말한다
  const lines = s => yearRows(pageOf(s)).map(r => r.line), both = of([], { bills: [J, D], set: { simple: { 2024: 'no', 2025: 'yes' } } });
  assert.deepEqual(lines(both), ['2026년 7월부터 2027년 6월까지 간이과세자로 하신 일에 씁니다. 세금계산서를 끊으실 수 있습니다.', '2025년 7월부터 2026년 6월까지 간이과세자로 하신 일에 씁니다. 세금계산서 대신 현금영수증을 끊으시면 됩니다.']); assert.match(formOf(both, 'rule', '2024').lead, /^2025년 7월부터 2026년 6월까지 간이과세자로 하신 일에 세금계산서를 끊으실 수 있는지가 이 답으로 정해집니다/);
  assert.deepEqual(lines(of([invoices(io(STAR, '2026-08-03', 110000))], { bills: [D] })), ['장부에 있는 자료로 보아 세금계산서를 끊으실 수 있습니다.'], '이미 끊어 보신 기간'); const NOT = '이보다 적으셨으면 세금계산서를 끊을 수 없습니다.', JUNE = '2025년 7월부터 2026년 6월까지 간이과세자로 하신 일에 씁니다. ';
  assert.deepEqual(lines(of([], { today: '2026-07-05', kinds: turn('simple', 'normal', '2026-07-01'), bills: [J] })), [JUNE + NOT], '이제 일반과세자다'); assert.equal(lines(of([], { today: '2026-07-05', bills: [J], set: { simple: { 2025: 'yes' } } }))[1], JUNE + NOT, '지난해의 답으로 재작년까지 된다고 하지 않는다');
  assert.deepEqual(marks(pageOf(face([], { kinds: 'simple', set: { simple: { 2025: 'no' } } }))), ['2025'], '거래처도 없이 그 답만 하셨어도 바꾸실 판이 있다');
  // 못 끊는다고 답하시면 그 돈은 더 말하지 않지만, 끊을 수 있는 동안은 그 답을 바꾸실 줄이 남는다
  const no = today => of(may, { today, set: { simple: { 2024: 'no', 2025: 'no' } } }); assert.deepEqual([no('2027-01-25').parts.bill.firms, marks(pageOf(no('2027-01-25'))), marks(pageOf(no('2027-01-26')))], [[], ['2025', '2024'], ['2025']]);
  assert.equal(pageOf(of([], { bills: [J, D], set: { simple: { 2024: 'no', 2025: 'no' } } })).lead, '2024년과 2025년 매출이 4,800만 원보다 적다고 하셔서 2건은 세금계산서를 끊을 수 없습니다. 지우시고 손님께는 현금영수증을 끊어 주세요.');
  // 기한이 지났어도 먼저 답하실 것을 함께 말한다
  const late = pageOf(of([], { bills: [J] })); assert.equal(late.head, '세금계산서 1건의 기한이 지났습니다'); assert.match(late.lead, /^1월 25일까지 끊으시면 가산세가 .* 간이과세자는 2024년 매출이 4,800만 원 이상일 때만 /);
  // 7월에 간이과세자가 되셨어도 6월의 일은 7월 10일까지 끊는다. 그동안은 지난달의 마지막 날부터 놓아 드린다
  const july = today => of([], { today, kinds: turn('normal', 'simple', '2026-07-01'), set: { simple: { 2025: 'no' } } }), dateOf = s => valOf(formOf(s, 'bill'), 'date'), goes = s => pageOf(s).acts.filter(a => a.go).map(a => a.label);
  assert.deepEqual([dateOf(july('2026-07-10')), goes(july('2026-07-10'))], ['2026-06-30', ['세금계산서 적기']]); assert.deepEqual([keysOf(formOf(july('2026-07-11'), 'bill')), goes(july('2026-07-11'))], [['simple'], []]); assert.equal(dateOf(of([], { today: '2027-01-05', bills: [D] })), '2027-01-05');
});

test('장면 넷: 「세금계산서」 판 한자리에서 끊을 것과 못 받은 돈, 거래처와 기준을 보고 고친다', async t => {
  const more = Array.from({ length: 20 }, (_, i) => who('x' + i, 200 + i, `만든상사${i}(주)`, '가')), o = await open(t, [invoices(io(MOON, '2026-10-05', 550000), io(SILVER, '2026-11-28', 110000)), bank('2026-10-01', '2027-01-04')], { today: '2027-01-05', things: { who: [...WHOS, ...more], bill: [A, sent('2026-12-24', B)] } }), $$ = q => [...o.host.querySelectorAll(q)], head = () => o.scene().page?.head, saved = () => o.until(() => !o.scene().form && o.scene().page, () => '적히지 않았다. ' + o.scene().form?.fail), rows = title => ($$('.tb-p section').find(n => n.textContent.startsWith(title))?.querySelectorAll('li') || []).length;
  o.panel(); assert.deepEqual($$('.tb-v button').map(n => n.textContent), ['거래', '세금계산서']); assert.equal(o.$('.tb-p .d-h').textContent, '세금계산서 1건을 1월 11일까지 끊어 주세요');
  const same = () => { const drawn = $$('.tb-p button').map(n => `${JSON.parse(n.dataset.b).id}|${labelOf(n)}`).sort(); assert.equal(drawn.join('\n'), o.scene().page.acts.map(a => `${a.id}|${a.label}`).sort().join('\n'), '그린 단추가 판의 단추와 꼭 같다'); assert.doesNotMatch(o.$('.tb-p').textContent, ODD); }; same(); assert.deepEqual(o.scene().page.acts.filter(a => a.go).map(a => a.label), ['세금계산서 적기']);
  // 못 받은 돈을 받으셨다고 하시면 그 줄이 내려가고, 되돌리실 수 있다
  assert.equal(rows(DUE), 2); o.push(DUE, MOON.name, '받았어요'); await o.until(() => rows(DUE) === 1); assert.deepEqual(o.scene().toast, { text: '받으신 것으로 적었습니다.', undo: true }); o.click('되돌리기'); await o.until(() => rows(DUE) === 2);
  // 끊었다고 하신 것을 아직이라고 하시면 끊을 것으로 돌아온다
  assert.equal(rows(SENT), 1); o.push(SENT, STAR.name, '안 끊었어요'); await o.until(() => head() === '세금계산서 2건을 1월 11일까지 끊어 주세요'); assert.deepEqual([rows(WAIT), rows(SENT)], [2, 0]); same();
  // 그 줄의 세금계산서와 거래처를 고친다. 저장하시면 판으로 돌아온다
  await o.fields('고치기', WAIT, MOON.name); assert.equal(o.$('.tb-d [data-k="g"]').value, '550,000'); o.type('g', '660,000'); o.save('고쳐 적기'); await saved(); assert.match(o.$('.tb-p').textContent, /\(주\)달빛상사제품 촬영\. 1월 11일까지 끊으시면 됩니다\.660,000원/);
  await o.fields('고치기', WHO, STAR.name); assert.equal(o.$('.tb-d [data-k="no"]').value, dash(STAR.no)); o.type('boss', '새대표'); o.save('고쳐 적기'); await saved(); assert.match(o.$('.tb-p').textContent, new RegExp(`${dash(STAR.no)}, 새대표`)); assert.equal((await o.d.list('who')).find(w => w.id === 'star').boss, '새대표');
  await o.fields('거래처 적기'); assert.equal(o.$('.tb-d [data-k="no"]').value, ''); for (const [k, v] of [['no', dash(noOf(300))], ['name', '새벽상점'], ['boss', '심청']]) o.type(k, v); o.save('적어 두기'); await saved(); assert.match(listIn(o.scene().page, WHO)?.side || JSON.stringify(o.scene().page.blocks), /24곳/);
  await o.fields('바꾸기', RULE, '현금영수증을 꼭 끊는 업종'); o.type('must', 'no'); o.save('바꾸기'); await saved(); assert.match(o.$('.tb-p').textContent, /기한을 알리지 않습니다\.아닙니다/); await o.fields('고치기', RULE, '세금계산서에 적힐 우리 가게'); assert.equal(o.$('.tb-d [data-k="boss"]').value, '김가상'); o.ctl.book({ act: 'back' });
  // 긴 목록은 넘겨 본다
  const line = () => $$('.tb-p li b').map(n => n.textContent).find(x => /^24곳 가운데/.test(x)); assert.equal(line(), '24곳 가운데 1번째부터 20번째까지'); o.push(WHO, line(), '다음'); await o.until(() => line() === '24곳 가운데 21번째부터 24번째까지'); same(); o.push(WHO, line(), '이전'); await o.until(() => /1번째부터 20/.test(line()));
  // 엑셀을 만들고 끊는 일은 오늘의 그 줄에서 이어진다. 그 줄로 가는 이음(openDay)은 조정기가 맡는다
  o.click('오늘에서 끊기'); await o.until(() => o.scene().page.acts.every(a => !a.busy)); assert.ok(o.went.every(r => r === o.row('list').id)); assert.equal(o.scene().page.fail, false);
});

test('장면 다섯: 간이과세자는 판의 기준에서 여쭌 해의 매출을 답하고, 그 물음이 내려간다', async t => {
  const o = await open(t, [], { kind: 'simple', things: { who: WHOS, bill: [bill('j', MOON, '2026-06-20', 550000)] } }), lead = () => o.scene().page?.lead || ''; o.panel(); assert.match(lead(), /2024년 매출이 4,800만 원 이상일 때만 .* 먼저 답해 주세요/);
  await o.fields('바꾸기', RULE, '2024년 매출 4,800만 원 이상'); assert.deepEqual([...o.host.querySelectorAll('.tb-d [data-k]')].map(n => n.dataset.k), ['simple']); o.type('simple', 'yes'); o.save('바꾸기');
  await o.until(() => !o.scene().form && o.scene().page && !/먼저 답해/.test(lead()), () => '적히지 않았다. ' + o.scene().form?.fail); assert.deepEqual((await o.d.dump()).set.simple, { 2024: 'yes' }); assert.equal(o.scene().toast.text, '세금계산서를 끊으실 수 있는 것으로 적었습니다.');
});

test('우리 가게에서 모자란 칸만 말하고, 홈택스 파일에서 읽은 번호가 맞지 않으면 번호도 여쭙는다', () => {
  const of = (owner, set = {}) => face([], { today: '2027-01-08', owner: { ...OWNER, ...owner }, set, things: { who: WHOS, bill: [A] } }), ask = s => find(s, 'list').detail.blocks.find(b => b.t === 'alerts')?.rows.map(r => r.text), rule = s => { const v = pageOf(s), r = listIn(v, RULE).rows.at(-1); return [r.line, v.acts.find(a => a.id === r.acts[0]).label]; }, form = s => { const f = formOf(s, 'me'); return [f.title, ...f.fields.map(q => [q.key, q.value])]; }, OFF = '1234567890', HEAD = '세금계산서에 적힐 우리 가게의 ', ONCE = ' 알려 주세요. 한 번만 적으시면 됩니다.';
  const off = of({ no: OFF }); assert.deepEqual([ask(off), rule(off)], [[`${HEAD}사업자번호를${ONCE}`], ['사업자번호를 적어 주세요.', '적기']]); assert.deepEqual(form(off), ['우리 가게 적기', ['no', ''], ['name', '만든 사진관'], ['boss', '김가상']]);
  const said = of({ no: OFF }, { no: OWNER.no }), whole = `만든 사진관, ${dash(OWNER.no)}, 김가상`; assert.deepEqual([ask(said), rule(said)], [undefined, [whole, '고치기']]); assert.deepEqual(form(said), ['우리 가게 고치기', ['no', dash(OWNER.no)], ['name', '만든 사진관'], ['boss', '김가상']], '적으신 번호는 고치실 수 있다'); assert.deepEqual(form(of({})), ['우리 가게 고치기', ['name', '만든 사진관'], ['boss', '김가상']]);
  assert.deepEqual([{ no: '', name: '', boss: '' }, { name: '', boss: '' }, { boss: '' }, { name: '가'.repeat(36) }].map(v => ask(of(v))[0]), [`${HEAD}사업자번호와 상호, 대표자 이름을${ONCE} 상호는 한글 35자, 대표자 이름은 15자까지입니다.`, `${HEAD}상호와 대표자 이름을${ONCE} 상호는 한글 35자, 대표자 이름은 15자까지입니다.`, `${HEAD}대표자 이름을${ONCE} 대표자 이름은 한글 15자까지입니다.`, `${HEAD}상호를${ONCE} 상호는 한글 35자까지입니다.`]);
});

test('장면 여섯: 홈택스 파일의 우리 번호가 맞지 않아도, 번호를 적으시면 엑셀을 만들어 끊는 데까지 간다', async t => {
  const o = await open(t, [H.invoices('io', [io(STAR, '2026-12-17', 110000)], { me: '123-45-67890' })], { owner: null, today: '2027-01-08', things: { who: WHOS, bill: [A] } }); assert.equal(goOf(o.row('list')), '빈칸 채우기'); assert.equal(press(o.row('list'), 'fill').form, 'bill.me');
  o.panel(); await o.fields('적기', RULE, '세금계산서에 적힐 우리 가게'); assert.equal(o.$('.tb-d [data-k="name"]').value, '만든 사진관'); o.type('no', dash(OWNER.no)); o.save('적어 두기'); await o.until(() => !o.scene().form, () => o.scene().form.fail); assert.equal(goOf(o.row('list')), '엑셀 만들고 홈택스 열기');
  const made = await o.act(press(o.row('list'), 'file')); assert.equal(made.say, '엑셀에 1건을 담았습니다.'); assert.equal(goOf(o.row('list')), '끊었어요'); assert.match((await o.act(press(o.row('list'), 'sent'))).say, /^1건을 끊은 것으로 적었습니다/); assert.equal(o.row('list'), undefined);
});
