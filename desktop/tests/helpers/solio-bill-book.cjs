'use strict';
// 증빙 끊기 갈래(solio-bill)의 시험에 쓰는 지어낸 장부(2026-12-24). 사람과 가게, 금액은 모두 만든 값이다. 사업자번호는 없는 세무서 번호(999)로 시작하고 검증 숫자만 맞춘다.
const assert = require('node:assert/strict');
const D = require('../../src/solio-tax-domain.cjs');
const {readTable} = require('../../src/solio-tax-read.cjs');
const P = require('../../src/solio-bill.cjs');
const H = require('./solio-tax-files.cjs');
const {place} = require('./solio-tax-place.cjs');

const SEATS = [1, 3, 7, 1, 3, 7, 1, 3, 5], ms = day => Date.parse(day + 'T00:00:00Z'), noon = day => { const [y, m, d] = day.split('-').map(Number); return new Date(y, m - 1, d, 12); };
/* 가운데 두 자리(n의 앞 두 자리)가 90이면 면세사업자, 81이면 법인의 번호다 */
const noOf = n => { const s = '999' + String(n).padStart(6, '0'), t = SEATS.reduce((a, w, i) => a + w * Number(s[i]), 0) + Math.floor(Number(s[8]) * 5 / 10); return s + (10 - t % 10) % 10; };
const dash = no => no.replace(/^(\d{3})(\d{2})(\d{5})$/, '$1-$2-$3');
const OWNER = {no: noOf(450000), name: '만든 사진관', boss: '김가상'};
const who = (id, n, name, boss) => ({id, no: noOf(n), name, boss, mail: '', made: n});
const MOON = who('moon', 1, '(주)달빛상사', '홍길동'), STAR = who('star', 2, '별빛기획(주)', '성춘향'), SILVER = who('silver', 3, '은빛스튜디오', '이몽룡'), WHOS = [MOON, STAR, SILVER];

/* 적어 두신 세금계산서 한 장. g는 부가세를 더한 값이다 */
const bill = (id, w, date, g, more = {}) => ({id, who: w.id, date, item: '제품 촬영', supply: g - Math.round(g / 11), vat: Math.round(g / 11), added: true, claim: '02', due: '', made: ms(date), on: date, ...more});
/* 그날 끊었다고 하신 것. 거래처는 WHOS에 있는 곳이고, claim은 끊으실 때의 영수나 청구다 */
const sent = (day, x, claim = x.claim) => ({...x, sent: {on: day, at: ms(day), no: WHOS.find(w => w.id === x.who).no, claim}});
/* 홈택스 매출 세금계산서 한 줄과 그 목록. 상대의 대표자 이름은 비워 둔다. 이름이 있어야 하는 시험은 읽은 줄(raw)의 boss에 적는다 */
const io = (w, date, g, item = '제품 촬영', ap = '') => { const v = Math.round(g / 11); return [date, ap || `${date}-${w.id}-${g}`, w.no, w.name, g - v, v, item]; };
const invoices = (...rows) => H.invoices('io', rows, {me: dash(OWNER.no)}).map(r => r.map(v => (v === '이가상' ? '' : v)));
/* 그 기간의 거래가 모두 든 통장 자료. 잔액을 이어 적고, 첫날과 끝날에 이자를 넣어 그날까지 온 자료로 만든다 */
function bank(from, to, list = [], {no = '111-222-333444', start = 1000000, blind = false} = {}) {
  let left = start;
  const rows = [[from, '예금이자', 1], ...list, [to, '예금이자', 1]].map((r, i) => [...r, i]).sort((x, y) => (x[0] < y[0] ? -1 : x[0] > y[0] ? 1 : x[3] - y[3]));
  const t = H.bank(rows.map(([d, name, g], i) => { left += g; return [`${d} 09:${String(i % 60).padStart(2, '0')}`, name, g < 0 ? -g : 0, g > 0 ? g : 0, left]; }), {no});
  // blind: 잔액 칸이 없는 자료
  return blind ? t.map((r, i) => (i < 2 ? r : r.filter((_, c) => c !== 5))) : t;
}
/* 장부를 셈까지만 세운다. 표 하나가 파일 하나다. put: 파일마다 넣은 날(없으면 오늘), kept: 파일마다 그 파일이 만들어진 날(장부가 남겨 줄 때), say: 장부의 물음에 드리는 답(e => 답이나 빈 값), cats: 거래마다 바꿔 고르신 분류 */
function book(tables, {today = '2026-12-24', things = {}, set = {}, kinds = 'normal', owner = OWNER, shop = {}, money, put = [], kept = [], say, cats = {}} = {}) {
  const read = [], files = [];
  tables.forEach((t, i) => {
    const r = readTable([t], {file: 'f' + i});
    if (!r.ok) throw Error(JSON.stringify(r));
    read.push(...r.rows); files.push({id: 'f' + i, name: `자료${i}.xls`, kinds: r.kinds, from: r.from, to: r.to, at: ms(put[i] || today), ...(kept[i] ? {saved: ms(kept[i])} : {})});
  });
  // 두 파일에 겹친 줄은 장부(solio-tax-book.cjs의 stackOf)가 하나로 센다. 적힌 것이 같으면 먼저 넣으신 파일의 줄이 남는다
  const met = new Set(), all = read.splice(0).filter(r => !met.has(r.id) && met.add(r.id)); read.push(...all);
  // 접점(solio-tax-part.cjs의 join)이 갈래의 줄에 하는 것과 같다
  const raws = [...read, ...P.lines(things, read).map(r => ({time: '', ...r, id: 'bill:' + r.id, part: 'bill'}))];
  let choices = new Map(Object.entries(cats).map(([id, cat]) => [id, {cat}])), b = D.open({raws, kinds, me: owner, choices});
  for (let n = 0; say && n < 5; n++) {
    const es = b.entries.filter(e => e.open && say(e));
    if (!es.length) break;
    choices = new Map(choices);
    for (const e of es) choices.set(e.id, {...choices.get(e.id), [D.fieldOf(e)]: {v: say(e), ask: e.ask, to: e.twin}});
    b = D.open({raws, kinds, me: owner, choices});
  }
  return {today, entries: b.entries, book: b, kinds, kind: D.kindAt(kinds, today), known: true, data: {raws, read, files, prefs: {owner}}, shop, things, set, parts: {}, ...(money ? {money} : {})};
}

/* 진짜 장부에 이 갈래를 붙여 임시 폴더에 띄운다. 자료는 내려받은 것처럼 놓고, 동작은 화면처럼 부른다. things와 set은 이미 적어 두신 것이고, 우리 가게(owner)도 적어 두신 것으로 둔다 */
async function desk(t, tables = [], {things = {}, set = {}, today = '2026-12-24', owner = OWNER, kind} = {}) {
  const s = {b: null}, first = {...(owner || {}), ...set};
  s.part = {...P, takes: {...P.takes, seed: {}}, snap: (b, kit, a) => { s.b = b; return P.snap(b, kit, a); },
    acts: kit => ({...P.acts(kit), seed: a => ({undo: kit.many(a, w => { for (const [k, l] of Object.entries(things)) for (const v of l) w.put(k, v.id, v); for (const [k, v] of Object.entries(first)) w.set(k, v); })})})};
  const x = s.x = place(t, {at: noon(today), parts: [s.part]}), ok = r => { assert.equal(r?.ok, true, JSON.stringify(r)); assert.deepEqual(r.snap?.broken || [], []); return r; };
  let n = 0;
  Object.assign(s, {
    raw: (what, v = {}) => x.act('bill.' + what, v),
    act: async (what, v) => ok(await s.raw(what, v)),
    undo: async r => ok(await x.act('undo', {token: r.undo})),
    /* 부르고, 되돌리면 앞과 꼭 같은지 본 뒤, 다시 부른다 */
    twice: async (what, v) => { const was = await s.dump(), r = await s.act(what, v); assert.ok(r.undo, what + '은 되돌릴 수 있어야 한다'); assert.notDeepEqual(await s.dump(), was, what); await s.undo(r); assert.deepEqual(await s.dump(), was, what + ' 되돌리기'); return s.act(what, v); },
    /* 거절된 까닭 */
    no: async (what, v, re, why) => { const r = await s.raw(what, v); assert.equal(r?.ok, false, why || JSON.stringify(v)); assert.match(r.message, re, why); assert.doesNotMatch(r.message, /[·—]|undefined|NaN/); return r; },
    view: async () => { const v = await x.tax.snapshot(); assert.equal(v.ok, true); assert.deepEqual(v.broken, []); return v; },
    snap: async () => (await s.view()).parts.bill,
    dump: async () => { await s.view(); return JSON.parse(JSON.stringify({things: s.b.things, set: s.b.set})); },
    list: async kind => (await s.dump()).things[kind] || [],
    rows: async () => (await x.tax.ledger({})).rows,
    /* 자료를 놓는다 */
    give: async (...list) => { if (list.length) { const r = ok(await x.act('drop', {paths: list.map(v => x.put(`자료${++n}.csv`, H.csv(v)))})); assert.ok(r.read.every(f => f.ok), JSON.stringify(r.read)); } },
    /* 장부가 여쭙는 것에 답한다. say: 거래 → 답이나 빈 값 */
    say: async fn => { for (let i = 0; i < 8; i++) { const e = (await s.rows()).find(r => r.open && fn(r)); if (!e) return; ok(await x.act('pick', {id: e.id, group: e.group, ans: fn(e)})); } throw Error('물음이 끝나지 않는다'); },
    move: day => { x.at = noon(day); },
  });
  await s.act('seed');
  if (kind) ok(await x.act('kind', {kind}));
  await s.give(...tables);
  return s;
}

module.exports = {D, H, P, ms, noOf, dash, OWNER, MOON, STAR, SILVER, WHOS, who, bill, sent, io, invoices, bank, book, desk};
