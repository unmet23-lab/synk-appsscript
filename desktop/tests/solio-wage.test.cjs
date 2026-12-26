'use strict';
// 솔리오 급여의 저장과 동작(2026-12-24): 사람 적기, 달마다 고치기, 보냈어요, 낼 것, 통장과 맞추기, 명세서 파일. 이름과 금액은 모두 지어낸 값이고, 기대값은 손으로 계산했다.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const W = require('../src/solio-wage.cjs'), {part} = W, C = require('../src/solio-wage-calc.cjs');
const {place} = require('./helpers/solio-tax-place.cjs');

/* 급여를 붙일 자리는 둘이다. seat는 진짜 장부에 붙이고, mock은 통장 줄(raws)을 파일 없이 바로 쥐여 주는 작은 흉내다 */
const frozen = v => { if (v && typeof v === 'object' && !Object.isFrozen(v)) { Object.freeze(v); Object.values(v).forEach(frozen); } return v; };
function mock(at) {
  const things = new Map(), undo = new Map(), hold = {}, x = {urls: [], shown: [], files: [], raws: frozen([]), day: at}; let set = {}, b = null, n = 0;
  const book = () => (b ||= frozen({today: x.day, things: Object.fromEntries([...things].filter(([, m]) => m.size).map(([k, m]) => [k, [...m.values()].map(v => structuredClone(v))])), set: {...set}, data: {read: x.raws, raws: x.raws, prefs: {owner: {name: '초롱카페'}}}, parts: {}}));
  const step = list => { const back = list.map(([kind, id, v]) => { if (kind === null) { const was = set[id]; set = {...set, [id]: v}; if (v === undefined) delete set[id]; return [null, id, was]; } if (!things.has(kind)) things.set(kind, new Map()); const m = things.get(kind), was = m.get(id); if (v === undefined) m.delete(id); else m.set(id, structuredClone({...v, id})); return [kind, id, was]; }).reverse(); b = null; const token = 'u' + ++n; undo.set(token, back); return token; };
  const kit = {today: () => x.day, bad: m => Object.assign(Error(m), {bad: true}), same: () => true, hold: () => hold, book, many: (a, work) => { const l = []; work({put: (k, id, v) => l.push([k, id, v]), set: (k, v) => l.push([null, k, v])}); return step(l); }, put: (a, k, id, v) => step([[k, id, v]]), set: (a, k, v) => step([[null, k, v]]),
    save: (a, name, data) => { x.files.push([name, data]); return path.join('내보내기', name); }, show: async f => { x.shown.push(f); return true; }, browse: async u => { x.urls.push(u); return true; }};
  const acts = part.acts(kit);
  return Object.assign(x, {things: kind => book().things[kind] || [], act: async (what, v = {}) => { try { return {ok: true, ...await acts[what]('a', v)}; } catch (e) { if (!e.bad) throw e; return {ok: false, message: e.message}; } }, undo: async r => { assert.ok(undo.has(r.undo), '되돌릴 것이 있다'); step(undo.get(r.undo)); }, wage: async () => JSON.parse(JSON.stringify(part.snap(book(), kit, 'a'))), spends: () => part.spends(book().things, x.raws, book().set), to: d => { x.day = d; b = null; }});
}
function seat(t, at = '2026-12-08') {
  const day = d => new Date(+d.slice(0, 4), d.slice(5, 7) - 1, +d.slice(8), 10), o = place(t, {at: day(at), parts: [part]});
  return Object.assign(o, {files: o.shown, act: ((act) => (what, v = {}) => act('wage.' + what, v))(o.act), undo: async r => { assert.ok(r.undo, '되돌릴 것이 있다'); const back = await o.tax.act({do: 'undo', token: r.undo}); assert.equal(back.ok, true, back.message); },
    wage: async () => { const s = await o.tax.snapshot(); assert.deepEqual(s.broken, [], String(o.tax.faults().get('wage.snap')?.stack || '')); return s.parts.wage; }, to: d => { o.at = day(d); }});
}
const good = async (x, what, v) => { const r = await x.act(what, v); assert.equal(r.ok, true, `${what}: ${r.message}`); return r; };
const deny = async (x, what, v, why) => { const r = await x.act(what, v); assert.equal(r.ok, false, `${what} ${JSON.stringify(v)}`); assert.match(r.message, why); };

const MONTHLY = {name: '김가상', kind: 'month', pay: 2500000, days: '월화수목금', mins: '8시간', payday: 10, lag: true, start: '2024-03-04', age: ''};
const HOURLY = {name: '박알바', kind: 'hour', pay: 10320, days: '토일', mins: '7시간', payday: 10, lag: true, start: '2026-08-01', age: ''};
const one = l => { assert.equal(l.length, 1); return l[0]; }, at = (l, month) => l.find(q => q.month === month);
/* 적힌 그대로를 쥐여 주고 본 화면의 값. made: 솔리오에 적으신 날 */
const snapOf = (today, things, raws = []) => JSON.parse(JSON.stringify(part.snap(frozen({today, things: structuredClone(things), set: {}, data: {read: raws, raws, prefs: {}}, parts: {}}), {hold: () => ({})}, 'a'))), staffOf = (id, made, more = {}) => [{id, name: id, kind: 'month', payday: 10, lag: 1, start: '2024-03-04', end: '', from: '2026-11', made, terms: [{on: '2026-11', kind: 'month', pay: 2500000, meal: 0, days: '12345', mins: 480, base: 0, family: 0, kids: 0, age: ''}], ...more}];

test('월급 직원: 한 번 적으면 월급날에 맞춰 보낼 금액이 서고, 보낸 뒤에는 그때의 계산이 남는다', async t => {
  const x = seat(t), r = await good(x, 'staff', MONTHLY);
  assert.deepEqual([r.name, r.fresh, r.next, r.late, r.low], ['김가상', true, '2026-12-10', undefined, null]);
  let w = await x.wage(), p = one(w.pays); assert.deepEqual([p.month, p.day, p.left, p.run, p.kind], ['2026-11', '2026-12-10', 0, undefined, 'month']); assert.equal(p.slip.send, 2217920); assert.equal(p.id, r.id + '.2026-11');
  assert.deepEqual([w.staff[0].from, w.staff[0].next, w.staff[0].hours, w.staff[0].week, w.staff[0].sent], ['2026-11', '2026-12-10', '8시간', '월화수목금', 0]);
  await deny(x, 'staff', {...MONTHLY, pay: 1}, /같은 이름/);
  // 아직 오지 않은 날에 보냈다고 적지 않는다. 원천세는 보낸 달의 다음 달 10일인데 2027년 1월 10일이 일요일이다
  await deny(x, 'sent', {id: p.id, date: '2026-12-10'}, /아직 오지 않은 날/); assert.equal((await x.wage()).pays.length, 1);
  const sent = await good(x, 'sent', {id: p.id, date: '2026-12-08'}); assert.deepEqual([sent.sent, sent.cut, sent.tax, sent.name], ['2026-12-08', 282080, 39160, '김가상']);
  w = await x.wage(); assert.deepEqual(w.pays, []); assert.deepEqual(w.withheld, [{month: '2026-12', work: '2026-11', code: 'A01', pay: 2500000, a: 35600, b: 3560, n: 1, due: '2027-01-11'}]);
  assert.deepEqual(w.slips, [{id: p.id, name: '김가상', month: '2026-11', sent: '2026-12-08', g: 2500000, cut: 282080, send: 2217920, daily: false, bank: false}]); await deny(x, 'sent', {id: p.id, date: '2026-12-08'}, /이미 보냈다고/);
  // 월급을 올려도 보낸 급여는 그대로다. 아직 안 보낸 첫 달부터 새것이다
  const id = r.id, up = await good(x, 'staff', {...MONTHLY, id, pay: 2600000}); assert.equal(up.fresh, false); assert.equal((await x.wage()).slips[0].send, 2217920);
  x.to('2027-01-05'); w = await x.wage(); assert.equal(one(w.pays).slip.g, 2600000); assert.equal(w.pays[0].month, '2026-12');
  // 되돌리면 앞의 금액이고, 보낸 것을 되돌리면 다시 선다
  await x.undo(up); assert.equal(one((await x.wage()).pays).slip.g, 2500000); await x.undo(sent); w = await x.wage(); assert.deepEqual([w.pays[0].month, w.pays[0].left, w.pays[0].run], ['2026-11', 1, undefined]); assert.deepEqual(w.slips, []);
});
test('시급 알바: 일한 시간을 적는 대로 다시 세고, 글을 복사하면 적으신 것이 남는다', async t => {
  const x = seat(t), {id: who} = await good(x, 'staff', {...HOURLY, days: '월~금', mins: '4시간'}), id = who + '.2026-11';
  // 11월의 평일은 21일이다. 84시간과 주휴 4시간 × 5번
  let p = one((await x.wage()).pays); assert.deepEqual(p.slip.lines.map(l => [l.k, l.n]), [['base', 866880], ['juhyu', 206400]]); assert.deepEqual([p.usual.work, p.texts.work, p.short], ['84시간', '', false]);
  await good(x, 'draft', {id, k: 'work', v: '80'}); await good(x, 'draft', {id, k: 'miss', v: '1'}); p = one((await x.wage()).pays);
  assert.deepEqual(p.slip.lines.map(l => l.n), [825600, 165120]); assert.deepEqual([p.texts.work, p.texts.miss], ['80', '1']);
  // 알아듣지 못한 글은 셈에 쓰지 않고 까닭을 말한다. 그대로는 보낼 수 없다
  await good(x, 'draft', {id, k: 'work', v: '여든 시간'}); p = one((await x.wage()).pays); assert.match(p.wrong, /56시간/); assert.equal(p.texts.work, '여든 시간'); await deny(x, 'sent', {id, date: '2026-12-08'}, /56시간/);
  // 보냈다고 적지 못한 때에는 적으시던 것을 장부에 남기지 않는다
  await good(x, 'draft', {id, k: 'work', v: '80'}); await deny(x, 'sent', {id, date: '2026-12-09'}, /아직 오지 않은 날/); x.again(); assert.deepEqual(one((await x.wage()).pays).texts.work, '');
  await good(x, 'draft', {id, k: 'work', v: '80시간 30분'}); await good(x, 'keep', {id}); p = one((await x.wage()).pays); assert.equal(p.texts.work, '80시간 30분'); assert.equal(p.slip.work, 4830);
  // 지우신 칸은 약속대로 센다
  await good(x, 'draft', {id, k: 'work', v: ''}); await good(x, 'draft', {id, k: 'miss', v: ''}); p = one((await x.wage()).pays); assert.equal(p.slip.work, 5040); assert.equal(p.slip.weeks, 5);
  await good(x, 'draft', {id, k: 'more', v: '50,000'}); const r = await good(x, 'sent', {id, date: '2026-12-08'}), s = one((await x.wage()).slips); assert.equal(s.g, 866880 + 206400 + 50000);
  // 다시 적기: 적으신 시간은 남는다
  const back = await good(x, 'back', {id}); p = one((await x.wage()).pays); assert.equal(p.texts.more, '50,000'); await x.undo(back); assert.deepEqual((await x.wage()).pays, []); assert.ok(r.undo);
});
test('직원 수와 석 달은 필요한 때만 한 번 여쭙고, 떼는 보험은 직접 고칠 수 있다', async t => {
  const x = seat(t), {id: who} = await good(x, 'staff', {...HOURLY, start: '2026-11-01'}), id = who + '.2026-11';
  // 한 주 14시간은 한 달 60시간을 조금 넘어, 국민연금과 건강보험에 드신 분인지부터 여쭙는다. 정하시기 전에는 뗀다
  let p = one((await x.wage()).pays); assert.deepEqual([p.asks, p.cover, p.week], [['enrolled', 'long'], {np: true, hi: true, ei: true}, 840]); const yes = await good(x, 'enrolled', {id: who, on: true}); p = one((await x.wage()).pays); assert.deepEqual([p.asks, p.cover.np], [['long'], true]); await x.undo(yes);
  await good(x, 'enrolled', {id: who, on: false}); p = one((await x.wage()).pays); assert.deepEqual(p.asks, ['long']); assert.deepEqual(p.cover, {np: false, hi: false, ei: true});
  const long = await good(x, 'long', {id: who, on: false}); p = one((await x.wage()).pays); assert.deepEqual([p.asks, p.slip.cuts.ei, p.slip.why.ei], [[], 0, 'three']); await x.undo(long); assert.deepEqual(one((await x.wage()).pays).asks, ['long']);
  await good(x, 'long', {id: who, on: true}); await good(x, 'draft', {id, k: 'night', v: '3시간'}); p = one((await x.wage()).pays); assert.deepEqual(p.asks, ['crew']); assert.ok(p.slip.lines.some(l => l.k === 'night'));
  await good(x, 'crew', {on: false}); p = one((await x.wage()).pays); assert.deepEqual(p.asks, []); assert.ok(!p.slip.lines.some(l => l.k === 'night'), '네 명까지인 가게는 야간 가산이 없다'); assert.equal((await x.wage()).crew, false);
  await good(x, 'cover', {id: who, k: 'np', on: true}); p = one((await x.wage()).pays); assert.equal(p.cover.np, true); assert.ok(p.slip.cuts.np > 0); await good(x, 'cover', {id: who, k: 'ei', on: false}); assert.equal(one((await x.wage()).pays).slip.why.ei, 'told');
});
test('석 달보다 짧은 시급: 세금을 하루 일당으로 세었으면 가족 수를 적으시라고 하지 않는다', async () => {
  // 수요일마다 하루 20만 원씩 네 번이면 하루 일당으로 1,350원의 네 배다. 월급의 표로 센 달에만 가족 수가 세금을 바꾼다
  const see = async (pay, days) => { const x = mock('2026-12-30'); await good(x, 'staff', {...HOURLY, pay, days, mins: '8시간', start: '2026-12-02', end: '2026-12-23'}); const p = one((await x.wage()).pays); return [p.brief, p.slip.cuts.a, p.alone]; };
  assert.deepEqual(await see(25000, '수'), [true, 5400, false]); const [brief, a, alone] = await see(25000, '월~토'); assert.deepEqual([brief, a > 5400, alone], [true, true, true]);
});
test('밀린 달은 가장 앞의 것부터 하나씩 서고, 월급은 한 번에 적을 수 있다', async t => {
  const x = seat(t, '2026-12-19'), {id, next, late} = await good(x, 'staff', {...MONTHLY, from: '2026-08'}); assert.deepEqual([next, late], ['2026-09-10', true]);
  let w = await x.wage(), p = one(w.pays); assert.deepEqual([p.month, p.left, p.run], ['2026-08', 3, {n: 4, to: '2026-11'}]);
  const all = await good(x, 'sentAll', {id, to: '2026-11'}); assert.equal(all.n, 4); w = await x.wage(); assert.deepEqual(w.slips.map(s => [s.month, s.sent]), [['2026-11', '2026-12-10'], ['2026-10', '2026-11-10'], ['2026-09', '2026-10-10'], ['2026-08', '2026-09-10']]); assert.deepEqual(w.pays, []);
  await x.undo(all); assert.equal(one((await x.wage()).pays).run.n, 4); await good(x, 'sent', {id: id + '.2026-08', date: '2026-09-10'}); assert.equal(one((await x.wage()).pays).month, '2026-09');
  // 금액이 달라지는 달부터는 따로 보셔야 한다. 보신 달까지가 아니거나 더 드릴 돈을 적으신 달이 끼면 적지 않는다
  const up = await good(x, 'staff', {...MONTHLY, id, pay: 2600000, on: '2026-11'}); assert.deepEqual(one((await x.wage()).pays).run, {n: 2, to: '2026-10'}); for (const to of ['2026-11', '2026-09', '2026-08', '2026-12']) await deny(x, 'sentAll', {id, to}, /다시 열어/); assert.equal((await good(x, 'sentAll', {id, to: '2026-10'})).n, 2); p = one((await x.wage()).pays); assert.deepEqual([p.month, p.slip.g, p.run], ['2026-11', 2600000, undefined]); assert.ok(up.undo);
  // 시급은 달마다 시간이 다르니 한 번에 적지 않는다
  const h = await good(x, 'staff', {...HOURLY, from: '2026-09'}); await deny(x, 'sentAll', {id: h.id, to: '2026-10'}, /다시 열어/); assert.equal((await x.wage()).pays.find(q => q.who === h.id).run, undefined);
  // 일하지 않은 달은 넘긴다. 보험료도 세지 않는다
  const off = await good(x, 'off', {id: h.id + '.2026-09'}); w = await x.wage(); assert.equal(w.pays.find(q => q.who === h.id).month, '2026-10'); assert.deepEqual(w.skips, [{id: h.id + '.2026-09', name: '박알바', month: '2026-09'}]);
  // 넘긴 달은 「다시 적기」를 누르시기 전에는 보냈다고 적히지도, 명세서가 만들어지지도 않는다
  for (const what of ['sent', 'file']) await deny(x, what, {id: h.id + '.2026-09', date: '2026-12-19'}, /「다시 적기」를 먼저/); await deny(x, 'keep', {id: h.id + '.2026-09'}, /「다시 적기」를 먼저/); assert.equal((await x.wage()).skips.length, 1); await x.undo(off); assert.equal((await x.wage()).pays.find(q => q.who === h.id).month, '2026-09');
  await good(x, 'off', {id: h.id + '.2026-09'}); await good(x, 'back', {id: h.id + '.2026-09'}); assert.equal((await x.wage()).pays.find(q => q.who === h.id).month, '2026-09');
  // 적으신 시간은 넘기셔도 남아, 되돌리시거나 「다시 적기」를 누르시면 그대로 돌아온다
  await good(x, 'draft', {id: h.id + '.2026-09', k: 'work', v: '7'}); await good(x, 'off', {id: h.id + '.2026-09'}); await good(x, 'back', {id: h.id + '.2026-09'}); p = (await x.wage()).pays.find(q => q.who === h.id); assert.deepEqual([p.month, p.slip.work, p.texts.work], ['2026-09', 420, '7시간']);
  await good(x, 'draft', {id: h.id + '.2026-09', k: 'work', v: '0'}); const skip = await good(x, 'off', {id: h.id + '.2026-09'}); await x.undo(skip); p = (await x.wage()).pays.find(q => q.who === h.id); assert.deepEqual([p.month, p.slip.work, p.texts.work], ['2026-09', 0, '0시간']);
  // 알아듣지 못할 글을 적어 두신 채로도 넘기실 수 있다
  await good(x, 'draft', {id: h.id + '.2026-09', k: 'work', v: '여든'}); await good(x, 'off', {id: h.id + '.2026-09'}); assert.equal((await x.wage()).pays.find(q => q.who === h.id).month, '2026-10');
});
test('여러 달을 한 번에 보냈다고 적었다가 되돌려도, 달라진 것으로 적어 두신 글은 남는다', async t => {
  const x = seat(t, '2026-12-19'), {id} = await good(x, 'staff', {...MONTHLY, from: '2026-08'}), first = id + '.2026-08'; await good(x, 'draft', {id: first, k: 'amt', v: '2500000'}); assert.equal(one((await x.wage()).pays).run.n, 4);
  const all = await good(x, 'sentAll', {id, to: '2026-11'}); assert.deepEqual((await x.wage()).pays, []); await x.undo(all); const p = one((await x.wage()).pays); assert.deepEqual([p.month, p.run.n, p.texts.amt], ['2026-08', 4, '2,500,000']);
});
test('여쭐 것이 있거나 최저임금에 모자란 달은 한 번에 적지 않는다', async t => {
  const x = seat(t, '2026-12-19'), {id} = await good(x, 'staff', {...MONTHLY, from: '2026-08'}), see = async () => { const p = one((await x.wage()).pays); return [p.run?.to, p.asks]; }; assert.deepEqual(await see(), ['2026-11', []]);
  await good(x, 'draft', {id: id + '.2026-08', k: 'over', v: '2시간'}); assert.deepEqual(await see(), [undefined, ['crew']]); await deny(x, 'sentAll', {id, to: '2026-11'}, /다시 열어/); await good(x, 'draft', {id: id + '.2026-08', k: 'over', v: ''}); assert.deepEqual(await see(), ['2026-11', []]);
  await good(x, 'staff', {...MONTHLY, id, pay: 2100000}); assert.deepEqual(await see(), [undefined, []]); assert.equal(one((await x.wage()).pays).low.need, 2156880);
});
test('여러 분의 월급을 한 번에 적고 되돌린다. 보신 금액과 하나라도 다르면 아무것도 적지 않는다', async t => {
  const x = seat(t), ids = []; for (const name of ['김가상', '이가명', '박가정']) ids.push((await good(x, 'staff', {...MONTHLY, name})).id);
  const left = async () => (await x.wage()).pays.length, list = ids.map(id => ({id: id + '.2026-11', date: '2026-12-08', send: 2217920})); await deny(x, 'sentEach', {list: list.map((v, i) => (i < 2 ? v : {...v, send: 2217910}))}, /다시 열어/); await deny(x, 'sentEach', {list: list.map((v, i) => (i < 2 ? v : {...v, date: '2026-12-10'}))}, /아직 오지 않은 날/); assert.equal(await left(), 3);
  const all = await good(x, 'sentEach', {list}); assert.equal(all.n, 3); assert.deepEqual([await left(), (await x.wage()).slips.map(p => [p.month, p.sent, p.send])], [0, Array(3).fill(['2026-11', '2026-12-08', 2217920])]); await deny(x, 'sentEach', {list}, /이미 보냈다고/); await x.undo(all); assert.deepEqual([await left(), (await x.wage()).slips], [3, []]);
  // 그 사이에 한 분께 더 드릴 돈을 적으셨으면 앞의 금액으로는 적지 않는다. 새 금액을 보고 적으시면 그대로 적히고, 되돌리고 앱을 다시 켜셔도 적으신 글은 남는다
  const first = async () => (await x.wage()).pays.find(p => p.id === list[0].id); await good(x, 'draft', {id: list[0].id, k: 'more', v: '10,000'}); await deny(x, 'sentEach', {list}, /다시 열어/); const {send} = (await first()).slip; assert.ok(send > 2217920 && send < 2227920, String(send)); const again = await good(x, 'sentEach', {list: [{...list[0], send}, ...list.slice(1)]}); assert.equal(await left(), 0); await x.undo(again); x.again(); assert.deepEqual([(await first()).texts.more, (await first()).slip.send], ['10,000', send]);
  // 하루 일당은 보내는 날에 따라 뗄 돈이 달라질 수 있어 한 분씩 적으신다
  const day = await good(x, 'daily', {name: '이일용', pay: 150000, n: 1, last: '2026-12-07'}), {slip} = (await x.wage()).pays.find(p => p.id === day.id); await deny(x, 'sentEach', {list: [{id: day.id, date: '2026-12-08', send: slip.send}]}, /다시 열어/); assert.equal(await left(), 4);
});
test('앞으로 보낼 급여: 오늘이 든 달에서 석 달 뒤의 말일까지의 것과, 월급날이 지났는데 보냈다고 적지 않으신 것', async () => {
  const x = mock('2026-12-25'), a = await good(x, 'staff', {...MONTHLY, from: '2026-11'}), see = async (...rows) => { x.raws = frozen(rows); x.to(x.day); return (await x.wage()).ahead.map(q => [q.month, q.day, q.g]); };
  // 2027년 1월 몫부터 국민연금 125,000 + 건강보험 89,870 + 장기요양 12,490 + 고용보험 25,000 = 252,360원과 세금 39,160원을 뗀다
  const NOV = ['2026-11', '2026-12-10', 2217920], DEC = ['2026-12', '2027-01-10', 2217920], [JAN, FEB, MAR] = [['2027-01', '2027-02-10'], ['2027-02', '2027-03-10'], ['2027-03', '2027-04-10']].map(q => [...q, 2208480]); assert.deepEqual(await see(), [NOV, DEC, JAN, FEB]); assert.deepEqual((await x.wage()).ahead[0], {who: a.id, name: '김가상', month: '2026-11', day: '2026-12-10', g: 2217920}); assert.deepEqual(snapOf('2026-12-25', {}).ahead, []);
  // 통장에서 이미 나간 것은 뺀다. 두 달이 밀렸고 둘 다 나갔으면 둘 다 뺀다
  const went = [bank('b1', '2026-12-10', '김가상', 2217920), bank('b2', '2027-01-08', '김가상', 2217920)]; assert.deepEqual(await see(went[0]), [DEC, JAN, FEB]); x.to('2027-01-20'); assert.deepEqual([await see(...went), await see(went[1]), await see()], [[JAN, FEB, MAR], [NOV, JAN, FEB, MAR], [NOV, DEC, JAN, FEB, MAR]]);
  // 밀린 두 달 치를 한 번에 보내셨어도 둘 다 뺀다. 하나도 안 적으셨을 때에도, 앞달을 적으신 뒤에도 두 달 치가 나갔다고 말한다
  const both = async () => [await see(bank('b1', '2027-01-08', '급여', 4435840)), one((await x.wage()).pays).saw], n2 = [[JAN, FEB, MAR], {date: '2027-01-08', g: 4435840, n: 2}]; assert.deepEqual(await both(), n2); const nov = await good(x, 'sent', {id: a.id + '.2026-11', date: '2027-01-08'}); assert.deepEqual(await both(), n2); await x.undo(nov); x.to('2026-12-25');
  // 보냈다고 적으신 것, 넘기신 달, 그만두신 뒤의 달도 뺀다. 그만두신 분의 마지막 급여는 14일 안이다
  await good(x, 'sent', {id: a.id + '.2026-11', date: '2026-12-10'}); assert.deepEqual(await see(), [DEC, JAN, FEB]); const off = await good(x, 'off', {id: a.id + '.2026-12'}); assert.deepEqual(await see(), [JAN, FEB]); await x.undo(off); const end = await good(x, 'staff', {...MONTHLY, id: a.id, end: '2027-01-15'}); assert.deepEqual((await see()).map(q => q.slice(0, 2)), [['2026-12', '2027-01-10'], ['2027-01', '2027-01-29']]); await x.undo(end);
  // 시급은 아직 적지 않으셨으면 약속한 시간대로, 적으시는 동안이면 적으신 시간대로 센다. 일하지 않아 보낼 돈이 없는 달과 하루 일당은 넣지 않는다
  const h = await good(x, 'staff', {...HOURLY, days: '월~금', mins: '4시간', from: '2026-12'}), hours = async v => { await good(x, 'draft', {id: h.id + '.2026-12', k: 'work', v}); return (await x.wage()).ahead.filter(q => q.who === h.id).map(q => q.month); }; await good(x, 'daily', {name: '이일용', pay: 150000, n: 1, last: '2026-12-24'}); assert.deepEqual([await hours('0시간'), await hours('')], [['2027-01', '2027-02'], ['2026-12', '2027-01', '2027-02']]);
  // 그날이 와서 보내실 때의 금액과 꼭 같다
  const plan = (await x.wage()).ahead; assert.deepEqual(plan.map(q => q.day), ['2027-01-10', '2027-01-10', '2027-02-10', '2027-02-10', '2027-03-10', '2027-03-10']); for (const q of plan) { x.to(q.day); const p = (await x.wage()).pays.find(p => p.id === `${q.who}.${q.month}`); assert.equal(p.slip.send, q.g, JSON.stringify(q)); await good(x, 'sent', {id: p.id, date: q.day}); }
});
test('2000년보다 먼저 들어오신 분도 적으실 수 있고, 급여는 다른 분과 똑같이 선다', async t => {
  const x = seat(t), {id} = await good(x, 'staff', {...MONTHLY, start: '1998-03-02'}), w = await x.wage(), y = seat(t); await good(y, 'staff', MONTHLY); const p = one(w.pays), q = one((await y.wage()).pays);
  assert.equal(w.staff[0].start, '1998-03-02'); assert.deepEqual([p.month, p.day, p.slip.g, p.slip.send], [q.month, q.day, q.slip.g, q.slip.send]); assert.deepEqual([w.years, w.ahead.length], [[], (await y.wage()).ahead.length]);
  await deny(x, 'staff', {...MONTHLY, id, start: '1969-12-31'}, /다시/); await deny(x, 'staff', {...MONTHLY, id, start: '1998-02-30'}, /다시/);
});
test('그만두신 분: 마지막 급여는 14일 안에 서고, 그 뒤로는 서지 않는다', async t => {
  const x = seat(t), {id} = await good(x, 'staff', MONTHLY); await good(x, 'sent', {id: id + '.2026-11', date: '2026-12-08'});
  const r = await good(x, 'staff', {...MONTHLY, id, end: '2026-12-15'}); assert.equal(r.next, ''); x.to('2026-12-23');
  const p = one((await x.wage()).pays); assert.deepEqual([p.month, p.day, p.quit, p.settle, p.slip.to], ['2026-12', '2026-12-29', '2026-12-15', true, '2026-12-15']); assert.equal(p.slip.g, 1209678, '2,500,000원 × 15일 ÷ 31일을 올린 값');
  await good(x, 'sent', {id: p.id, date: '2026-12-23'}); x.to('2027-03-01'); const w = await x.wage(); assert.deepEqual(w.pays, []); assert.equal(w.staff[0].next, '');
  await deny(x, 'staff', {...MONTHLY, id, end: '2023-01-01'}, /들어온 날보다/); await deny(x, 'staff', {...MONTHLY, id, end: '2026-13-01'}, /다시 골라/);
  // 이미 보낸 달보다 앞으로 당기면 그달 보험료가 갈 곳이 없다
  await deny(x, 'staff', {...MONTHLY, id, end: '2026-11-30'}, /12월 급여를 이미 보내셨습니다/); await good(x, 'staff', {...MONTHLY, id, end: '2026-12-31'});
  // 밀린 앞달 급여도 그만두신 날부터 14일 안이다. 그만두시기 전에도 그렇게 선다
  const y = seat(t, '2026-12-14'), late = await good(y, 'staff', {...MONTHLY, payday: 31, from: '2026-11'}); assert.deepEqual((await y.wage()).pays, [], '12월 31일이 월급날이라 아직이다'); await good(y, 'staff', {...MONTHLY, payday: 31, id: late.id, end: '2026-12-16'}); y.to('2026-12-24'); const q = one((await y.wage()).pays); assert.deepEqual([q.month, q.day, q.quit, q.settle, q.left], ['2026-11', '2026-12-30', '2026-12-16', false, 1]);
  // 그만두셨다가 다시 오신 분은 같은 이름으로 한 번 더 적으실 수 있다. 다니신 때가 겹치면 막는다
  const r2 = seat(t), first = await good(r2, 'staff', {...MONTHLY, end: '2026-11-15'}); await deny(r2, 'staff', {...MONTHLY, start: '2026-11-15'}, /같은 이름/); await good(r2, 'staff', {...MONTHLY, start: '2026-11-16'}); assert.equal((await r2.wage()).staff.length, 2); await deny(r2, 'staff', {...MONTHLY, id: first.id}, /같은 이름/);
  // 정산할 세금은 그해에 일한 몫에서 뗀 것이다. 12월 몫을 1월에 보내고 1월 5일에 그만두시면 1월 몫 403,226원에는 세금이 없어 2027년에 정산할 것이 없다. 1월 31일까지 다니셨으면 있다
  const k = seat(t, '2027-01-08'), {id: her} = await good(k, 'staff', {...MONTHLY, from: '2026-12'}); await good(k, 'sent', {id: her + '.2026-12', date: '2027-01-08'}); const settled = async end => { await good(k, 'staff', {...MONTHLY, id: her, end}); k.to('2027-02-08'); const p = one((await k.wage()).pays); return [p.month, p.slip.cuts.a > 0, p.settle]; }; assert.deepEqual([await settled('2027-01-05'), await settled('2027-01-31')], [['2027-01', false, false], ['2027-01', true, true]]);
  // 이미 그만두신 분을 적으시면 그만두신 달부터 선다. 그 달의 최저임금으로 본다
  const z = seat(t, '2027-02-20'), old = await good(z, 'staff', {...MONTHLY, pay: 2200000, end: '2026-10-15'}), only = one((await z.wage()).pays); assert.deepEqual([old.low, old.next, only.month, only.day], [null, '', '2026-10', '2026-10-29']);
});
test('적으신 것이 모자라거나 어긋나면 무엇을 고칠지 말하고 적지 않는다', async t => {
  const x = seat(t);
  for (const [v, why] of [[{name: '  '}, /이름을/], [{pay: 0}, /월급을 숫자로/], [{kind: 'hour', pay: 0}, /시급을 숫자로/], [{meal: 2500000}, /식대는 월급 안에/], [{days: '가'}, /「월수금」/], [{mins: '팔'}, /「8시간」/], [{mins: '30시간'}, /「8시간」/], [{payday: 40}, /월급날/], [{family: 0}, /1부터/], [{family: 2, kids: 2}, /자녀 수가/]]) await deny(x, 'staff', {...MONTHLY, ...v}, why);
  for (const [v, why] of [[{pay: 0}, /일당을/], [{n: 0}, /1부터 31까지/], [{last: '2026-12-09'}, /아직 오지 않은/], [{last: '2026-06-30'}, /2026년 7월부터/], [{mins: '팔'}, /「8시간」/], [{name: ''}, /이름을/]]) await deny(x, 'daily', {name: '이일용', pay: 150000, n: 1, last: '2026-12-07', ...v}, why);
  assert.deepEqual((await x.wage()).staff, []); await deny(x, 'sent', {id: 's없음.2026-11', date: '2026-12-08'}, /다시 열어/); await deny(x, 'remove', {id: 's없음'}, /다시 열어/); await deny(x, 'insured', {month: '2026-11'}, /다시 열어/); await deny(x, 'insuredAll', {to: '2026-11'}, /다시 열어/); await deny(x, 'filed', {id: '없음'}, /다시 열어/); await deny(x, 'filedAll', {list: ['없음']}, /다시 열어/); await deny(x, 'filedAll', {list: []}, /다시 열어/); await deny(x, 'sentEach', {list: [{id: 's없음.2026-11', date: '2026-12-08', send: 1}]}, /다시 열어/); await deny(x, 'sentEach', {list: []}, /다시 열어/); await deny(x, 'rise', {month: '2027-01'}, /다시 열어/);
  // 하루 일당으로 적으신 분에게는 월급과 시급의 동작이 닿지 않는다
  const y = seat(t); await good(y, 'daily', {name: '이일용', pay: 150000, n: 1, last: '2026-12-07'}); const {who} = one((await y.wage()).pays); for (const [what, v] of [['staff', {...MONTHLY, id: who}], ['raise', {id: who, month: '2026-12', pay: 1}], ['sentAll', {id: who, to: '2026-12'}], ['off', {id: who + '.2026-12'}], ['sent', {id: who + '.2026-12', date: '2026-12-08'}]]) await deny(y, what, v, /다시 열어/);
  // 일한 달보다 한참 앞의 날에 보냈다고 적을 수 없고, 드릴 돈이 없으면 보낼 수 없다
  const {id} = await good(x, 'staff', HOURLY); await deny(x, 'sent', {id: id + '.2026-11', date: '2026-10-20'}, /빠릅니다/); await good(x, 'draft', {id: id + '.2026-11', k: 'work', v: '0'}); await deny(x, 'sent', {id: id + '.2026-11', date: '2026-12-08'}, /드릴 돈이 없습니다/);
  // 한 칸에 두 금액을 적으시면 이어 붙이지 않고 다시 적어 달라고 한다
  await good(x, 'draft', {id: id + '.2026-11', k: 'work', v: ''}); await good(x, 'draft', {id: id + '.2026-11', k: 'more', v: '10,000원 5,000원'}); assert.match(one((await x.wage()).pays).wrong, /더 드릴 돈을 숫자로/); await deny(x, 'sent', {id: id + '.2026-11', date: '2026-12-08'}, /더 드릴 돈을 숫자로/); await good(x, 'draft', {id: id + '.2026-11', k: 'more', v: '5만 원'}); assert.equal(one((await x.wage()).pays).slip.g, 9 * 7 * 10320 + 50000);
});
test('하루 일당: 15만 원과 20만 원, 같은 분을 또 적을 때, 석 달이 지난 분', async t => {
  const x = seat(t), a = await good(x, 'daily', {name: '이일용', pay: 150000, n: 1, last: '2026-12-07', mins: '8시간'}); assert.equal(a.low, null);
  let p = one((await x.wage()).pays); assert.deepEqual([p.kind, p.slip.send, p.slip.cuts.a, p.n, p.many, p.slip.regular], ['day', 148650, 0, 1, 1, undefined]);
  await good(x, 'daily', {id: a.id, name: '이일용', pay: 200000, n: 2, first: '2026-12-05', last: '2026-12-06', mins: '8시간'}); p = one((await x.wage()).pays); assert.deepEqual([p.slip.g, p.slip.cuts.ei, p.slip.cuts.a, p.slip.cuts.b, p.slip.send], [400000, 3600, 2700, 270, 393430]);
  await good(x, 'sent', {id: a.id, date: '2026-12-08'}); // 같은 날 일한 것을 두 번 적지 않는다. 3일부터 8일까지 가운데 5일과 6일은 이미 적으셨으니 나흘까지다
  for (const n of [6, 5]) await deny(x, 'daily', {name: '이일용', pay: 70000, n, first: '2026-12-03', last: '2026-12-08'}, /이일용님이 같은 날 일하신 것을 이미/); const b = await good(x, 'daily', {name: '이일용', pay: 70000, n: 4, first: '2026-12-03', last: '2026-12-08'}); assert.deepEqual(b.low, {min: 10320, now: 8750, need: 82560}, '시간을 비우시면 앞에 적으신 여덟 시간으로 본다');
  let w = await x.wage(); assert.equal(w.staff.length, 1, '같은 이름은 한 사람이다'); assert.equal(one(w.pays).many, 6); await deny(x, 'daily', {id: a.id, name: '이일용', pay: 1, n: 1, last: '2026-12-01'}, /다시 열어/); await deny(x, 'drop', {id: a.id}, /다시 열어/);
  assert.deepEqual(w.withheld.map(q => [q.code, q.work, q.pay, q.a, q.b, q.n]), [['A03', '2026-12', 400000, 2700, 270, 1]]);
  const drop = await good(x, 'drop', {id: b.id}); assert.deepEqual((await x.wage()).pays, []); assert.equal((await x.wage()).staff.length, 1); await x.undo(drop); assert.equal((await x.wage()).pays.length, 1);
  // 처음 오신 12월 3일부터 석 달을 채우는 날은 3월 2일이다. 빈 날이 한 달을 채우면 새로 오신 것으로 본다. 2월 5일부터 3월 6일까지는 한 달이 넘으니, 2월 20일에 오신 것까지 적으셔야 이어진다
  x.to('2027-03-08'); const more = async last => { await good(x, 'daily', {name: '이일용', pay: 150000, n: 1, last}); return !!(await x.wage()).pays.find(q => q.day === last).slip.regular; }; assert.equal(await more('2027-03-07'), false); const march = async () => !!(await x.wage()).pays.find(q => q.day === '2027-03-07').slip.regular; for (const last of ['2027-01-05', '2027-02-04']) assert.equal(await more(last), false); assert.equal(await march(), false); assert.equal(await more('2027-02-20'), false); assert.equal(await march(), true);
  // 처음 적으신 것을 지우면 사람도 남지 않는다
  const c = await good(x, 'daily', {name: '정하루', pay: 100000, n: 1, last: '2027-03-07'}); await good(x, 'drop', {id: c.id}); w = await x.wage(); assert.ok(!w.staff.some(q => q.name === '정하루'));
});
test('하루 일당: 같은 날 보내시는 것끼리 더해 세금을 보고, 고르신 날에 보이던 금액이 그대로 적힌다', async t => {
  // 18만 원의 하루치 세금은 810원이라 하나만 보내면 떼지 않는다. 앞의 것과 같은 날 보내면 1,620원이라 지방소득세 160원까지 이번에 뗀다. 고용보험은 1,620원씩이다
  const x = seat(t, '2026-12-20'), day = async last => (await good(x, 'daily', {name: '이일용', pay: 180000, n: 1, last})).id, a = await day('2026-12-05'), see = async () => { const p = one((await x.wage()).pays); return [p.on, p.slip.cuts.a, p.slip.cuts.b, p.slip.send, p.slip.joint]; };
  await good(x, 'sent', {id: a, date: '2026-12-08'}); const b = await day('2026-12-07'); assert.deepEqual(await see(), ['2026-12-20', 0, 0, 178380, undefined]);
  await deny(x, 'draft', {id: b, k: 'date', v: '2026-12-21'}, /아직 오지 않은 날/); await good(x, 'draft', {id: b, k: 'date', v: '2026-12-08'}); const seen = ['2026-12-08', 1620, 160, 176600, true]; assert.deepEqual(await see(), seen); await x.undo(await good(x, 'sent', {id: b, date: '2026-12-08'})); assert.deepEqual(await see(), seen, '되돌리셔도 고르신 날이 그대로다'); await good(x, 'sent', {id: b, date: '2026-12-08'}); assert.deepEqual((await x.wage()).slips.map(s => [s.id === b, s.send]).sort(), [[false, 178380], [true, 176600]]);
  // 9일에 일하실 몫까지 8일에 미리 보내셨어도 함께 보낸 것이다. 사흘의 2,430원과 240원에서 앞에서 뗀 것을 뺀다
  const c0 = await day('2026-12-09'); await good(x, 'draft', {id: c0, k: 'date', v: '2026-12-08'}); assert.deepEqual(await see(), ['2026-12-08', 810, 80, 177490, true]); await good(x, 'sent', {id: c0, date: '2026-12-08'}); assert.equal((await x.wage()).slips.find(s => s.id === c0).send, 177490);
  // 통장에서 이미 나간 날이 있으면 고르시기 전에도 그날로 센다
  const y = mock('2026-12-20'), v = {name: '이일용', pay: 180000, n: 1}, c = await good(y, 'daily', {...v, last: '2026-12-05'}); await good(y, 'sent', {id: c.id, date: '2026-12-08'}); await good(y, 'daily', {...v, last: '2026-12-07'}); y.raws = frozen([bank('b1', '2026-12-08', '이일용', 178380), bank('b2', '2026-12-08', '이일용', 176600)]); y.to('2026-12-20'); const p = one((await y.wage()).pays); assert.deepEqual([p.on, p.slip.send, p.saw], ['2026-12-08', 176600, {date: '2026-12-08', g: 176600}]);
});
test('하루 일당: 이틀 이상이면 처음 일한 날도 받아, 날짜와 날수가 맞는지 본다', async t => {
  const x = seat(t, '2026-12-10'), v = {name: '이일용', pay: 150000, mins: '8시간'}; for (const [more, why] of [[{n: 8, last: '2026-12-09'}, /처음 일한 날도/], [{n: 8, first: '2026-12-03', last: '2026-12-09'}, /까지가 7일입니다/], [{n: 2, first: '2026-12-10', last: '2026-12-09'}, /보다 늦습니다/], [{n: 1, first: '2026-12-08', last: '2026-12-09'}, /같아야 합니다/], [{n: 3, first: '2026-11-30', last: '2026-12-02'}, /달마다 나눠/]]) await deny(x, 'daily', {...v, ...more}, why);
  // 12월 1일부터 9일까지 여드레. 1일부터 오셨으니 한 달 넘게 오시는지 여쭙고 120만 원의 국민연금과 건강보험을 뗀다
  const {id} = await good(x, 'daily', {...v, n: 8, first: '2026-12-01', last: '2026-12-09'}), p = one((await x.wage()).pays); assert.deepEqual([p.slip.from, p.slip.to, p.asks, p.slip.cuts.np, p.slip.cuts.hi], ['2026-12-01', '2026-12-09', ['long'], 57000, 43140]);
  const [sheet] = W.paySheet({name: '이일용', shop: '', sent: '2026-12-10', slip: p.slip}); assert.deepEqual(sheet.rows.slice(2, 4), [['일한 기간', '2026-12-01부터 2026-12-09까지 8일', null], ['보내는 날', '2026-12-10', null]]); await good(x, 'daily', {...v, id, n: 1, last: '2026-12-09'}); assert.equal(W.paySheet({name: '이일용', shop: '', sent: '2026-12-10', slip: one((await x.wage()).pays).slip})[0].rows[2][1], '2026-12-09 하루');
});
test('하루 일당의 나이: 새로 적으실 때 비우시면 앞에 적으신 것을 잇고, 고치실 때는 고르신 것이다', async t => {
  const x = seat(t, '2026-12-09'), v = {name: '이일용', pay: 150000, mins: '8시간'}, {id} = await good(x, 'daily', {...v, n: 8, first: '2026-12-01', last: '2026-12-08', age: 'old'}), see = async () => { const w = await x.wage(), p = w.pays.find(q => q.id === id); return [w.staff[0].age, p.cover, p.slip.cuts.np]; };
  assert.deepEqual(await see(), ['old', {np: false, hi: true, ei: true}, 0]); const b = await good(x, 'daily', {...v, n: 1, last: '2026-12-09'}); assert.equal((await see())[0], 'old'); await good(x, 'daily', {...v, id: b.id, n: 1, last: '2026-12-09'}); assert.equal((await see())[0], 'old', '나이를 안 보내면 그대로다'); await good(x, 'daily', {...v, id: b.id, n: 1, last: '2026-12-09', age: 'late'}); assert.deepEqual((await see()).slice(0, 2), ['late', {np: false, hi: true, ei: false}]); await good(x, 'drop', {id: b.id}); await good(x, 'daily', {...v, id, n: 8, first: '2026-12-01', last: '2026-12-08', age: ''}); assert.deepEqual(await see(), ['', {np: true, hi: true, ei: true}, 57000]);
});
test('그달의 일당을 더해 뗀 보험료: 앞의 것부터 보내고, 뒤의 것부터 거둔다', async t => {
  const x = seat(t), v = {name: '이일용', pay: 150000, mins: '8시간', n: 4}, a = await good(x, 'daily', {...v, first: '2026-12-01', last: '2026-12-04'}), b = await good(x, 'daily', {...v, first: '2026-12-05', last: '2026-12-08'}), see = async () => (await x.wage()).pays.map(p => [p.id === a.id ? 'a' : 'b', p.wait, p.slip.cuts.np]);
  assert.deepEqual(await see(), [['a', undefined, 0], ['b', '2026-12-04', 57000]]); for (const what of ['sent', 'file']) await deny(x, what, {id: b.id, date: '2026-12-08'}, /12월 4일까지 일하신 일당을 먼저/);
  await good(x, 'sent', {id: a.id, date: '2026-12-08'}); assert.deepEqual(await see(), [['b', undefined, 57000]]); await good(x, 'sent', {id: b.id, date: '2026-12-08'}); await deny(x, 'back', {id: a.id}, /12월 8일까지 일하신 일당에/); await good(x, 'back', {id: b.id}); await good(x, 'back', {id: a.id}); assert.equal((await see()).length, 2);
});
test('석 달을 이어 오신 분의 일당은 월급처럼 세금을 떼고, 간이세액으로 신고한다', async t => {
  const x = seat(t, '2026-11-02'), day = (first, last) => good(x, 'daily', {name: '이일용', pay: 150000, n: 20, mins: '8시간', first, last}); for (const [first, last] of [['2026-07-01', '2026-07-31'], ['2026-08-03', '2026-08-31'], ['2026-09-01', '2026-09-29'], ['2026-10-01', '2026-10-30']]) await day(first, last);
  for (let p; (p = (await x.wage()).pays[0]);) await good(x, 'sent', {id: p.id, date: '2026-11-02'});
  // 7월 1일부터 석 달을 채우는 날은 9월 30일이라, 9월 몫부터 간이세액(A01)이다. 300만 원에서 74,350원을 뗀다. 7월과 8월 몫은 일당 지급명세서에, 9월과 10월 몫은 간이지급명세서에 든다
  const w = await x.wage(); assert.deepEqual(w.withheld.map(q => [q.work, q.code, q.a]), [['2026-07', 'A03', 0], ['2026-08', 'A03', 0], ['2026-09', 'A01', 74350], ['2026-10', 'A01', 74350]]); assert.deepEqual(w.papers.filter(p => !p.work).map(p => [p.key, p.sum]), [['day:2026-11', 6000000], ['staff:2026-12', 6000000]]); assert.deepEqual(w.papers.filter(p => p.work).map(p => p.key), ['work:2026-07', 'work:2026-08']);
});
test('새해에 최저임금이 오르면 한 달 앞부터 모자란 분을 모아 한 번에 맞춘다', async t => {
  const x = seat(t, '2026-11-20'); await good(x, 'crew', {on: false}); const h = await good(x, 'staff', HOURLY), m = await good(x, 'staff', {...MONTHLY, pay: 2200000}); await good(x, 'staff', {...MONTHLY, name: '최넉넉'});
  assert.equal((await x.wage()).rise, null, '한 달보다 앞이면 아직 말하지 않는다'); x.to('2026-12-08'); let w = await x.wage();
  assert.deepEqual([w.min, w.rise.month, w.rise.hour, w.rise.list.map(p => [p.name, p.now, p.need])], [[{from: '2026-01-01', hour: 10320}, {from: '2027-01-01', hour: 10700}], '2027-01', 10700, [['박알바', 10320, 10700], ['김가상', 2200000, 2236300]]]);
  const r = await good(x, 'rise', {month: '2027-01'}); assert.equal(r.n, 2); assert.equal((await x.wage()).rise, null); await x.undo(r); assert.equal((await x.wage()).rise.list.length, 2); await good(x, 'rise', {month: '2027-01'});
  // 12월에 일한 몫까지는 지금 금액이고, 1월 몫부터 새 금액이다
  x.to('2027-01-08'); w = await x.wage(); assert.equal(w.pays.find(p => p.who === h.id).pay, 10320); x.to('2027-02-08'); for (const q of (await x.wage()).pays.filter(p => p.month < '2027-01')) await good(x, 'sent', {id: q.id, date: '2027-01-08'});
  for (const q of (await x.wage()).pays.filter(p => p.month < '2027-01')) await good(x, 'sent', {id: q.id, date: '2027-01-08'}); w = await x.wage(); assert.deepEqual(w.pays.map(p => [p.month, p.pay]).sort(), [['2027-01', 10700], ['2027-01', 2236300], ['2027-01', 2500000]]); assert.deepEqual(w.pays.map(p => p.low), [null, null, null]);
  // 지금 모자란 분은 그 줄에서 바로 고친다
  const y = seat(t), z = await good(y, 'staff', {...HOURLY, pay: 10000}); assert.equal(z.low.need, 10320); const p = one((await y.wage()).pays); assert.deepEqual(p.low, {min: 10320, now: 10000, need: 10320}); await good(y, 'raise', {id: z.id, month: p.month, pay: 10320}); assert.equal(one((await y.wage()).pays).low, null); assert.equal(m.fresh, true);
  // 이번 달 급여를 이미 보내신 분이 모자라면, 고칠 수 없는 이번 달 대신 새해의 것을 알린다
  const v = seat(t); await good(v, 'crew', {on: false}); const k = await good(v, 'staff', {...HOURLY, pay: 10000, lag: false, from: '2026-12'}), told = async () => { const {rise} = await v.wage(); return [rise.month, rise.list.map(q => [q.now, q.need])]; }; assert.deepEqual(await told(), ['2026-12', [[10000, 10320]]]); await good(v, 'sent', {id: k.id + '.2026-12', date: '2026-12-08'}); assert.deepEqual(await told(), ['2027-01', [[10000, 10700]]]);
  // 직원 수를 모르고 한 주 40시간을 넘기는 분은 다섯 명 이상인 가게의 금액으로 맞춘다. 한 주 48시간이면 한 달 261시간이고, 네 명까지면 243시간이다
  const u = seat(t); await good(u, 'staff', {...MONTHLY, days: '월~토', pay: 243 * 10320}); assert.deepEqual((await u.wage()).rise.list.map(p => [p.need, p.sized]), [[261 * 10700, true]]); await good(u, 'crew', {on: false}); assert.deepEqual((await u.wage()).rise.list.map(p => [p.need, p.sized]), [[243 * 10700, undefined]]);
});
test('고치신 칸만 바뀐다: 새해 시급을 정해 둔 뒤에 시간을 고쳐도 새해 시급은 그대로다', async t => {
  const x = seat(t); await good(x, 'crew', {on: false}); const {id} = await good(x, 'staff', {...HOURLY, days: '월~금', mins: '4시간'}); await good(x, 'rise', {month: '2027-01'}); let p = (await x.wage()).staff[0]; assert.deepEqual([p.pay, p.soon, p.hours], [10320, {on: '2027-01', pay: 10700}, '4시간'], '지금 시급이 보이고, 정해 둔 시급은 따로 말한다');
  const at = async (day, sent) => { x.to(day); const q = one((await x.wage()).pays); if (sent) await good(x, 'sent', {id: q.id, date: sent}); return [q.month, q.pay, q.usual.work]; };
  await good(x, 'staff', {...HOURLY, id, days: '월~금', mins: '5시간'}); p = (await x.wage()).staff[0]; assert.deepEqual([p.pay, p.soon, p.hours], [10320, {on: '2027-01', pay: 10700}, '5시간']);
  // 평일이 11월에 스물하루, 12월에 스물사흘, 2027년 1월에 스물하루다
  assert.deepEqual([await at('2026-12-08', '2026-12-08'), await at('2027-01-08', '2027-01-08'), await at('2027-02-08')], [['2026-11', 10320, '105시간'], ['2026-12', 10320, '115시간'], ['2027-01', 10700, '105시간']]);
  // 시급을 올리시면 정해 둔 것보다 적어지지 않고, 드리는 방법을 바꾸시면 뒤에 정해 둔 것은 없어진다
  const y = seat(t), h = await good(y, 'staff', HOURLY); await good(y, 'rise', {month: '2027-01'}); await good(y, 'staff', {...HOURLY, id: h.id, pay: 10500}); p = (await y.wage()).staff[0]; assert.deepEqual([p.pay, p.soon], [10500, {on: '2027-01', pay: 10700}]); await good(y, 'staff', {...HOURLY, id: h.id, pay: 11000}); p = (await y.wage()).staff[0]; assert.deepEqual([p.pay, p.soon], [11000, undefined]);
  await good(y, 'staff', {...MONTHLY, name: '박알바', id: h.id}); p = (await y.wage()).staff[0]; assert.deepEqual([p.kind, p.pay, p.soon], ['month', 2500000, undefined]); await good(y, 'staff', {...MONTHLY, name: '박알바', id: h.id, pay: 2700000, on: '2027-02'}); p = (await y.wage()).staff[0]; assert.deepEqual([p.pay, p.soon], [2500000, {on: '2027-02', pay: 2700000}]);
  // 새해에 들어오실 분은 새해의 최저임금으로 본다
  assert.deepEqual((await good(y, 'staff', {...HOURLY, name: '정새해', start: '2027-01-04'})).low, {min: 10700, now: 10320, need: 10700});
});
test('뒤의 달에 정해 두신 것은 앞달을 고쳐도 그대로다', async t => {
  const see = async x => { const p = (await x.wage()).staff[0]; return [p.kind, p.pay, p.soon]; }, hour = {...HOURLY, name: '김가상', pay: 12000, days: '월~금', mins: '8시간', start: MONTHLY.start};
  // 1월부터 시급 12,000원으로 바꾸기로 하신 뒤에 지금 월급을 260만 원으로 고치셔도, 시급이 260만 원이 되지 않는다
  const x = seat(t), {id} = await good(x, 'staff', MONTHLY); await good(x, 'staff', {...hour, id, on: '2027-01'}); assert.deepEqual(await see(x), ['month', 2500000, {on: '2027-01', pay: 12000, kind: 'hour'}]); await good(x, 'staff', {...MONTHLY, id, pay: 2600000}); assert.deepEqual(await see(x), ['month', 2600000, {on: '2027-01', pay: 12000, kind: 'hour'}]);
  // 2월부터 줄이기로 하신 월급도 그대로다. 그대로 두고 쓸 달만 2월로 고르시면 정해 둔 것을 거둔다
  const y = seat(t), b = await good(y, 'staff', MONTHLY); await good(y, 'staff', {...MONTHLY, id: b.id, pay: 2300000, on: '2027-02'}); await good(y, 'staff', {...MONTHLY, id: b.id, pay: 2600000}); assert.deepEqual(await see(y), ['month', 2600000, {on: '2027-02', pay: 2300000}]); await good(y, 'staff', {...MONTHLY, id: b.id, pay: 2600000, name: '김가산'}); assert.deepEqual(await see(y), ['month', 2600000, {on: '2027-02', pay: 2300000}]); await good(y, 'staff', {...MONTHLY, id: b.id, pay: 2600000, on: '2027-02'}); assert.deepEqual(await see(y), ['month', 2600000, undefined]);
  // 시급으로 바꾸기로 하신 1월부터 월급 270만 원이라고 적으시면, 시급이 270만 원이 되지 않고 월급으로 바뀐다
  await good(x, 'staff', {...MONTHLY, id, pay: 2700000, on: '2027-01'}); assert.deepEqual(await see(x), ['month', 2600000, {on: '2027-01', pay: 2700000}]);
  // 한 주 40시간의 최저임금으로 맞춰 둔 월급은 시간을 줄이시면 남지 않는다. 한 주 20시간이면 한 달 104시간이라 1,112,800원부터다
  const z = seat(t); await good(z, 'crew', {on: false}); const c = await good(z, 'staff', {...MONTHLY, pay: 2200000}); await good(z, 'rise', {month: '2027-01'}); assert.deepEqual(await see(z), ['month', 2200000, {on: '2027-01', pay: 2236300}]); await good(z, 'staff', {...MONTHLY, id: c.id, pay: 1200000, mins: '4시간'}); assert.deepEqual([await see(z), (await z.wage()).rise], [['month', 1200000, undefined], null]);
  // 맞춰 두신 1월부터 시간만 줄이셔도 그렇다. 하루 6시간이면 한 달 156시간이라 220만 원으로 넉넉하다. 그런데 2,236,300원이 보이는 1월에 고치셨으면 보이던 금액이 그대로다
  const u = seat(t); await good(u, 'crew', {on: false}); const e = await good(u, 'staff', {...MONTHLY, pay: 2200000}); await good(u, 'rise', {month: '2027-01'}); const cut = await good(u, 'staff', {...MONTHLY, id: e.id, pay: 2200000, mins: '6시간', on: '2027-01'}); assert.deepEqual([await see(u), (await u.wage()).rise], [['month', 2200000, undefined], null]); await u.undo(cut);
  await good(u, 'sent', {id: e.id + '.2026-11', date: '2026-12-08'}); u.to('2027-01-08'); await good(u, 'sent', {id: e.id + '.2026-12', date: '2027-01-08'}); assert.deepEqual(await see(u), ['month', 2236300, undefined]); await good(u, 'staff', {...MONTHLY, id: e.id, pay: 2236300, mins: '6시간'}); const now = (await u.wage()).staff[0]; assert.deepEqual([now.pay, now.hours], [2236300, '6시간']);
  // 셈에 쓰는 줄을 그대로 본다: 첫 줄에는 모든 칸이, 뒤에는 달라진 칸만 있다
  const T = [{on: '2026-11', kind: 'month', pay: 25, meal: 0, days: '12345', mins: 480, base: 0}]; assert.deepEqual(W.reterm(T, {on: '2027-01', pay: 30}, ['pay']), [T[0], {on: '2027-01', pay: 30}]); assert.deepEqual(W.reterm([T[0], {on: '2027-01', least: 28}], {on: '2027-01', pay: 27}, ['pay']), [T[0], {on: '2027-01', pay: 27}]); assert.deepEqual(W.reterm([T[0], {on: '2027-01', least: 28}], {on: '2027-01', kind: 'month', mins: 360}, ['mins']), [T[0], {on: '2027-01', mins: 360}]); assert.deepEqual(W.reterm([T[0], {on: '2027-03', pay: 30}], {on: '2026-09', pay: 20}, ['pay']), [{...T[0], on: '2026-09', pay: 20}, {on: '2027-03', pay: 30}]); assert.deepEqual(W.atLeast([T[0], {on: '2027-01', mins: 240}], '2027-01', 28), [T[0], {on: '2027-01', mins: 240, least: 28}]);
  // 드리는 방법을 바꿔도 뒤의 달부터 쓰기로 하신 가족 수는 남고, 앞의 방법으로 정해 두신 금액은 없어진다
  const hourly = {kind: 'hour', pay: 12, meal: 0, days: '12345', mins: 480, base: 0, family: 0, kids: 0, age: ''}; assert.deepEqual(W.reterm([T[0], {on: '2027-02', pay: 30, family: 3}, {on: '2027-03', pay: 31}], {on: '2026-12', ...hourly}, ['kind']), [T[0], {on: '2026-12', ...hourly}, {on: '2027-02', family: 3}]);
  // 월급의 시간을 고치시면 맞춰 둔 금액은 시급으로 바뀌는 달 앞까지만 거둔다
  assert.deepEqual(W.reterm([T[0], {on: '2027-01', least: 28}, {on: '2027-03', ...hourly}, {on: '2028-01', least: 13}], {on: '2026-12', kind: 'month', mins: 240}, ['mins']), [T[0], {on: '2026-12', mins: 240}, {on: '2027-03', ...hourly}, {on: '2028-01', least: 13}]);
});
test('가족 수와 나이도 고르신 달부터 바뀌고, 지우시면 모르는 것으로 돌아간다', async t => {
  const R = require('../src/solio-wage-rates.cjs'), x = seat(t), {id} = await good(x, 'staff', MONTHLY), pay = async day => { x.to(day); const p = one((await x.wage()).pays); return [p.month, p.slip.cuts.a, p.alone]; }, next = async day => { const p = one((await x.wage()).pays); await good(x, 'sent', {id: p.id, date: day}); };
  assert.deepEqual(await pay('2026-12-08'), ['2026-11', 35600, true]); await good(x, 'staff', {...MONTHLY, id, family: 3, kids: 1, on: '2026-12'}); assert.deepEqual(await pay('2026-12-08'), ['2026-11', 35600, true], '11월 몫은 그대로다'); await next('2026-12-08'); assert.deepEqual(await pay('2027-01-08'), ['2026-12', R.monthTax(2500000, 3, 1), false]);
  assert.deepEqual([(await x.wage()).staff[0].family, (await x.wage()).staff[0].kids], [3, 1]); await good(x, 'staff', {...MONTHLY, id}); assert.deepEqual(await pay('2027-01-08'), ['2026-12', 35600, true]); await deny(x, 'staff', {...MONTHLY, id, kids: 1}, /자녀 수가/);
  // 뒤의 달부터 쓰기로 하신 가족 수나 월급과 어긋나게는 고치지 않고, 어느 달을 먼저 고칠지 말한다
  const y = seat(t), her = await good(y, 'staff', {...MONTHLY, family: 3, kids: 1}), fix = {...MONTHLY, id: her.id, family: 3, kids: 1}; await good(y, 'staff', {...fix, family: 2, on: '2027-02'}); await deny(y, 'staff', {...fix, kids: 2}, /^2월부터 적어 두신 가족 수 2명보다 자녀 수가 많아집니다\. 2월 급여부터 쓸 가족 수를 먼저/); await good(y, 'staff', {...fix, pay: 2300000, on: '2027-01'}); await deny(y, 'staff', {...fix, meal: 2400000}, /^1월부터 적어 두신 월급보다 식대가 많아집니다/);
  // 60세가 되시는 달부터 국민연금을 떼지 않는다
  await good(x, 'staff', {...MONTHLY, id, age: 'old', on: '2027-01'}); assert.equal(one((await x.wage()).pays).slip.cuts.np, 118750); await next('2027-01-08'); x.to('2027-02-08'); assert.equal(one((await x.wage()).pays).slip.cuts.np, 0);
});
test('앞달에 빠진 날이 있으면 두 달에 걸친 주에 빠지셨는지 여쭙고, 정하시기 전에는 다 나오신 것으로 센다', async t => {
  // 10월 26일 월요일부터 11월 1일 일요일까지의 주휴는 11월에 든다. 11월의 일요일은 다섯 번이다
  const x = seat(t), {id: who} = await good(x, 'staff', {...HOURLY, days: '월~금', mins: '4시간', from: '2026-10'}), oct = who + '.2026-10', nov = who + '.2026-11', see = async () => { const p = one((await x.wage()).pays); return [p.month, p.asks, p.slip.weeks, p.slip.edge?.told]; }; await good(x, 'crew', {on: false});
  const sent = await good(x, 'sent', {id: oct, date: '2026-11-10'}); assert.deepEqual(await see(), ['2026-11', [], 5, undefined]); await x.undo(sent); await good(x, 'draft', {id: oct, k: 'work', v: '80'}); await good(x, 'sent', {id: oct, date: '2026-11-10'}); assert.deepEqual(await see(), ['2026-11', ['edge'], 5, '']); const p = one((await x.wage()).pays); assert.deepEqual([p.slip.edge.from, p.slip.edge.to], ['2026-10-26', '2026-11-01']);
  // 있었다고 하시면 그 주의 주휴 4시간이 빠진다. 적으시던 시간은 남는다
  await good(x, 'draft', {id: nov, k: 'more', v: '1만'}); const cut = await good(x, 'edge', {id: nov, on: true}); assert.deepEqual([await see(), one((await x.wage()).pays).texts.more], [['2026-11', [], 4, 'cut'], '10,000']); await x.undo(cut); assert.deepEqual(await see(), ['2026-11', ['edge'], 5, '']); await good(x, 'edge', {id: nov, on: false}); assert.deepEqual(await see(), ['2026-11', [], 5, 'full']);
  // 앞달을 넘기셨으면 여쭙지 않고 뺀다
  await good(x, 'back', {id: oct}); await good(x, 'off', {id: oct}); assert.deepEqual(await see(), ['2026-11', [], 4, undefined]); await deny(x, 'edge', {id: oct, on: true}, /다시 열어/);
});
test('밤이나 쉬는 날의 시간이 일한 시간보다 길면 어느 칸인지 말하고 보내지 않는다', async t => {
  const x = seat(t), {id: who} = await good(x, 'staff', HOURLY), id = who + '.2026-11'; await good(x, 'draft', {id, k: 'work', v: '7'}); await good(x, 'draft', {id, k: 'night', v: '8'}); assert.match(one((await x.wage()).pays).wrong, /^밤에 일한 시간이 일한 시간을/); for (const what of ['sent', 'file']) await deny(x, what, {id, date: '2026-12-08'}, /^밤에 일한 시간이/);
  await deny(x, 'keep', {id}, /^밤에 일한 시간이/); await good(x, 'draft', {id, k: 'work', v: '8'}); assert.equal(one((await x.wage()).pays).wrong, '');
  // 더 일한 시간과 쉬는 날의 시간은 겹치지 않으니, 둘을 더해 일한 시간보다 길어도 잘못 적으신 것이다
  for (const [k, v] of [['over', '5'], ['holi', '4']]) await good(x, 'draft', {id, k, v}); assert.match(one((await x.wage()).pays).wrong, /^더 일한 시간과 쉬는 날에 일한 시간을 더하면/); await deny(x, 'sent', {id, date: '2026-12-08'}, /^더 일한 시간과 쉬는 날에/); await good(x, 'draft', {id, k: 'over', v: '4'}); assert.equal(one((await x.wage()).pays).wrong, ''); await good(x, 'sent', {id, date: '2026-12-08'});
});
test('뗄 돈이 드릴 돈보다 많아 보낼 돈이 없는 급여도 적고, 통장에서는 찾지 않는다', async t => {
  // 한 시간만 일하고 빠진 날이 있던 주가 다섯이다. 드릴 돈은 한 시간의 10,320원과, 10월에 다 나오신 마지막 주의 주휴 네 시간 41,280원이다. 신고한 보수의 보험료는 그대로 나온다
  const x = seat(t), {id: who} = await good(x, 'staff', {...HOURLY, days: '월~금', mins: '4시간'}), id = who + '.2026-11'; await good(x, 'draft', {id, k: 'work', v: '1'}); await good(x, 'draft', {id, k: 'miss', v: '5'}); const {slip} = one((await x.wage()).pays); assert.deepEqual([slip.g, slip.send, slip.lack], [51600, 0, 51110 + 38690 + 5080 + 460 - 51600]);
  assert.equal(W.paySheet({name: '박알바', shop: '', sent: '2026-12-10', slip})[0].rows.at(-1).slice(0, 2).join(), '따로 받을 돈,43740'); assert.equal((await good(x, 'sent', {id, date: '2026-12-08'})).none, true); const [row] = part.spends({month: [{id, who, name: '박알바', m: '2026-11', sent: '2026-12-08', slip}]}, [bank('b1', '2026-12-08', '박알바', 10000)]); assert.deepEqual([row.g, 'got' in row, row.say], [51600, false, '51,600원에서 떼는 세금과 보험료가 95,340원이라 보낸 돈이 없는 급여입니다.']); assert.equal(one((await x.wage()).slips).bank, false);
});
test('이름을 고치면 보낸 급여와 지급명세서에도 고친 이름이 서고, 하루 일당은 사람을 남기지 않는다', async t => {
  const x = seat(t), {id} = await good(x, 'staff', MONTHLY); await good(x, 'sent', {id: id + '.2026-11', date: '2026-12-08'}); await good(x, 'staff', {...MONTHLY, id, name: '김가산'}); let w = await x.wage(); assert.deepEqual([w.papers[0].rows[0].name, w.slips[0].name], ['김가산', '김가산']);
  const a = await good(x, 'daily', {name: '이일용', pay: 150000, n: 1, last: '2026-12-07', mins: '8시간'}); await good(x, 'daily', {id: a.id, name: '이일영', pay: 150000, n: 1, last: '2026-12-07', mins: '8시간'}); w = await x.wage(); assert.deepEqual(w.staff.map(p => p.name), ['김가산', '이일영']);
  const b = await good(x, 'daily', {name: '정하루', pay: 150000, n: 1, last: '2026-12-07'}); await deny(x, 'daily', {id: b.id, name: '이일영', pay: 150000, n: 1, last: '2026-12-07'}, /이일영님이 같은 날/); await good(x, 'daily', {id: b.id, name: '이일영', pay: 150000, n: 1, last: '2026-12-08'}); w = await x.wage(); assert.deepEqual(w.staff.map(p => p.name), ['김가산', '이일영']); assert.equal(new Set(w.pays.map(p => p.who)).size, 1);
  await deny(x, 'daily', {name: '정하루', pay: 150000, n: 9, first: '2026-11-30', last: '2026-12-08'}, /달마다 나눠/);
  // 고용보험을 떼지 않는 분(65세를 넘겨 처음 오신 분)은 그 줄에서 끈다
  assert.deepEqual(w.pays[0].cover, {ei: true}); await good(x, 'cover', {id: w.pays[0].who, k: 'ei', on: false}); w = await x.wage(); assert.deepEqual([w.pays[0].cover, w.pays[0].slip.cuts.ei, w.pays[0].slip.send], [{ei: false}, 0, 150000]);
});
test('직원 수에 따라 최저임금에 모자랄 수 있으면 모자라다고 하기 전에 몇 명인지부터 여쭌다', async t => {
  // 한 주 48시간: 네 명까지면 243시간, 다섯 명부터는 넘는 여덟 시간을 1.5배로 쳐 261시간이다
  const x = seat(t); await good(x, 'staff', {...MONTHLY, days: '월~토', pay: 243 * 10320}); let p = one((await x.wage()).pays); assert.deepEqual([p.low, p.asks], [null, ['crew']]);
  await good(x, 'crew', {on: true}); p = one((await x.wage()).pays); assert.equal(p.low.need, 261 * 10320); await good(x, 'crew', {on: false}); assert.equal(one((await x.wage()).pays).low, null);
  // 하루 9시간의 일당 92,880원도 그렇다. 다섯 명부터는 98,040원이다
  const y = seat(t), r = await good(y, 'daily', {name: '이일용', pay: 92880, n: 1, last: '2026-12-07', mins: '9시간'}); p = one((await y.wage()).pays); assert.deepEqual([r.low, p.low, p.asks, p.maybe], [null, null, ['crew'], true]); await good(y, 'crew', {on: true}); p = one((await y.wage()).pays); assert.deepEqual([p.low.need, p.asks, p.maybe], [98040, [], undefined]);
});
test('하루 일당의 시간은 그날의 것이다: 다른 날의 시간이 최저임금을 가리지 않는다', async t => {
  const x = seat(t), day = (last, mins, more) => good(x, 'daily', {name: '이일용', pay: 60000, n: 1, last, mins, ...more}), lows = async () => (await x.wage()).pays.map(p => [p.day, p.mins, p.low?.need ?? 0]);
  const a = await day('2026-12-05', '8시간'); assert.equal(a.low.need, 82560); const b = await day('2026-12-06', '4시간'); assert.equal(b.low, null); assert.deepEqual(await lows(), [['2026-12-05', 480, 82560], ['2026-12-06', 240, 0]]);
  // 앞의 것을 고치셔도 다음에 쓸 시간은 마지막에 적으신 것이다. 시간을 지우시면 견주지 않는다
  await day('2026-12-05', '6시간', {id: a.id}); await good(x, 'daily', {id: a.id, name: '이일용', pay: 60000, n: 1, last: '2026-12-05'}); await day('2026-12-07', ''); assert.deepEqual(await lows(), [['2026-12-05', 360, 61920], ['2026-12-06', 240, 0], ['2026-12-07', 240, 0]]); await day('2026-12-05', '', {id: a.id}); assert.deepEqual((await lows())[0], ['2026-12-05', 0, 0]);
});
test('여드레를 채운 일당: 한 달 넘게 오시는 분인지 여쭙고, 정하시기 전에는 국민연금과 건강보험도 뗀다', async t => {
  const x = seat(t), {id} = await good(x, 'daily', {name: '이일용', pay: 150000, n: 8, first: '2026-12-01', last: '2026-12-08', mins: '8시간'}); let p = one((await x.wage()).pays);
  assert.deepEqual([p.asks, p.cover, p.many, p.slip.send], [['long'], {np: true, hi: true, ei: true}, 8, 1083400]); const no = await good(x, 'long', {id, on: false}); p = one((await x.wage()).pays); assert.deepEqual([p.asks, p.cover, p.slip.send], [[], {np: false, hi: false, ei: true}, 1189200]);
  await x.undo(no); assert.deepEqual(one((await x.wage()).pays).asks, ['long']); await good(x, 'long', {id, on: true}); p = one((await x.wage()).pays); assert.deepEqual([p.asks, p.slip.send], [[], 1083400]);
  // 그 일당을 고치셔도 답은 남는다
  await good(x, 'daily', {id, name: '이일용', pay: 160000, n: 8, first: '2026-12-01', last: '2026-12-08', mins: '8시간'}); assert.deepEqual(one((await x.wage()).pays).asks, []); await good(x, 'daily', {id, name: '이일용', pay: 150000, n: 8, first: '2026-12-01', last: '2026-12-08', mins: '8시간'});
  // 잘못 고르셨으면 그 줄에서 보험마다 켜고 끄신다
  const y = seat(t), b = await good(y, 'daily', {name: '이일용', pay: 150000, n: 8, first: '2026-12-01', last: '2026-12-08'}), her = one((await y.wage()).pays).who, cover = async () => one((await y.wage()).pays).cover; await good(y, 'long', {id: b.id, on: false}); await good(y, 'cover', {id: her, k: 'np', on: true}); assert.deepEqual(await cover(), {np: true, hi: false, ei: true}); await good(y, 'cover', {id: her, k: 'np', on: false}); assert.deepEqual(await cover(), {np: false, hi: false, ei: true});
  // 보내면 그달 4대보험료에 든다. 직원 57,000 + 43,140 + 5,660 + 10,800원, 사장님 몫에는 0.25%와 산재 0.95%가 더 든다
  await good(x, 'sent', {id, date: '2026-12-08'}); const i = at((await x.wage()).insured, '2026-12'); assert.deepEqual([i.staff, i.shop, i.rows], [116600, 131000, [['np', 57000, 57000], ['hi', 48800, 48800], ['ei', 10800, 13800], ['wc', 0, 11400]]]);
  // 같은 달에 하루를 더 오시면 늘어난 몫만 뗀다. 135만 원 × 4.75% = 64,125원, 3.595% = 48,532원
  x.to('2026-12-09'); await good(x, 'daily', {name: '이일용', pay: 150000, n: 1, last: '2026-12-09'}); p = one((await x.wage()).pays); assert.deepEqual([p.many, p.late, p.slip.cuts.np, p.slip.cuts.hi], [9, undefined, 7120, 5390]);
  // 보내신 일당의 답은 바꾸지 않는다. 한 달 넘게 비었다가 다시 여드레를 오시면 그때 다시 여쭙는다
  await deny(x, 'long', {id, on: false}, /다시 열어/); await good(x, 'sent', {id: p.id, date: '2026-12-09'}); x.to('2027-03-08'); await good(x, 'daily', {name: '이일용', pay: 150000, n: 8, first: '2027-03-01', last: '2027-03-08'}); assert.deepEqual(one((await x.wage()).pays).asks, ['long']);
});

test('낼 것: 4대보험료와 간이지급명세서가 저마다의 날에 서고, 냈다고 적으면 내려간다', async t => {
  const x = seat(t, '2026-12-01'), {id} = await good(x, 'staff', MONTHLY); x.to('2026-12-08'); let w = await x.wage(), i = at(w.insured, '2026-11');
  // 직원 몫 118,750 + 89,870 + 11,800 + 22,500, 사장님 몫 118,750 + 89,870 + 11,800 + 28,750 + 23,750
  assert.deepEqual([i.staff, i.shop, i.pension, i.due, i.now, i.guess, i.paid], [242920, 272920, 237500, '2026-12-10', true, true, null]); assert.deepEqual(i.rows, [['np', 118750, 118750], ['hi', 101670, 101670], ['ei', 22500, 28750], ['wc', 0, 23750]]);
  const paid = await good(x, 'insured', {month: '2026-11'}); i = at((await x.wage()).insured, '2026-11'); assert.deepEqual([i.paid, i.now], [{at: '2026-12-08'}, false]); await x.undo(paid); assert.equal(at((await x.wage()).insured, '2026-11').now, true);
  await good(x, 'sent', {id: id + '.2026-11', date: '2026-12-08'}); w = await x.wage(); assert.deepEqual(w.months.filter(m => m.month > '2026-10').map(m => [m.month, m.n, m.pay, m.a, m.b, m.ins, m.done]), [['2026-11', 0, 0, 0, 0, 515840, {ins: false}], ['2026-12', 1, 2500000, 35600, 3560, 515840, {ins: false}]]);
  // 하반기 간이지급명세서는 2027년 1월 31일이 일요일이라 2월 1일까지고, 1월 10일부터 알린다. 12월에 일한 몫은 1월에 보내도 여기에 든다
  assert.deepEqual(w.papers.map(p => [p.key, p.due, p.now]), [['staff:2026-12', '2027-02-01', false]]); x.to('2027-01-08'); await good(x, 'sent', {id: id + '.2026-12', date: '2027-01-08'}); x.to('2027-01-20'); w = await x.wage();
  const doc = one(w.papers); assert.deepEqual([doc.now, doc.sum, doc.from, doc.to, doc.rows], [true, 5000000, '2026-07', '2026-12', [{name: '김가상', paid: '2026-12', from: '2026-11', to: '2026-12', days: 0, last: '', pay: 5000000, a: 71200, b: 7120}]]);
  await good(x, 'filed', {id: doc.key}); assert.deepEqual([(await x.wage()).papers[0].done, (await x.wage()).papers[0].now], [true, false]);
  // 내신 뒤에 이름을 고치면 합이 그대로여도 다시 알린다. 고쳐 내신 뒤에는 내려간다
  const name = await good(x, 'staff', {...MONTHLY, id, name: '김가산'}), doc2 = one((await x.wage()).papers); assert.deepEqual([doc2.done, doc2.again, doc2.now, doc2.sum], [false, true, true, 5000000]); await good(x, 'filed', {id: doc.key}); assert.equal((await x.wage()).papers[0].done, true); await x.undo(name);
  // 원천세는 보낸 달로 센다. 12월분을 1월 8일에 보냈으니 2월 10일까지다. 보험료는 일한 달의 요율로 1월 11일까지다
  assert.deepEqual(w.withheld.map(q => [q.month, q.work, q.a, q.due]), [['2026-12', '2026-11', 35600, '2027-01-11'], ['2027-01', '2026-12', 35600, '2027-02-10']]); assert.deepEqual(['2026-11', '2026-12'].map(m => at(w.insured, m)).map(q => [q.month, q.staff, q.shop, q.due]), [['2026-11', 242920, 272920, '2026-12-10'], ['2026-12', 242920, 272920, '2027-01-11']]);
  const jan = at(w.insured, '2027-01'); assert.deepEqual([jan.staff, jan.shop, jan.plan, jan.due], [252360, 282360, true, '2027-02-10']);
});
test('뗀 세금: 급여를 보낸 달마다 더한 금액을 주고, 뒤에 적으신 급여를 더하며, 모두 거두시면 없다', async t => {
  const x = seat(t), {id} = await good(x, 'staff', MONTHLY), see = async () => (await x.wage()).taxes, dec = {month: '2026-12', due: '2027-01-11', n: 1, pay: 2500000, a: 35600, b: 3560};
  // 11월 몫을 12월 8일에 보냈다. 2027년 1월 10일이 일요일이라 11일까지다
  await good(x, 'sent', {id: id + '.2026-11', date: '2026-12-08'}); assert.deepEqual(await see(), [dec]);
  // 12월에 드린 일당 20만 원(소득세 1,350원, 지방소득세 130원)을 뒤늦게 적으시면 더한다
  x.to('2027-01-04'); const day = await good(x, 'daily', {name: '이일용', pay: 200000, n: 1, last: '2026-12-30'}); await good(x, 'sent', {id: day.id, date: '2026-12-30'}); assert.deepEqual(await see(), [{...dec, n: 2, pay: 2700000, a: 36950, b: 3690}]);
  await good(x, 'back', {id: day.id}); await good(x, 'drop', {id: day.id}); assert.deepEqual(await see(), [dec]); await good(x, 'back', {id: id + '.2026-11'}); await good(x, 'off', {id: id + '.2026-11'}); assert.deepEqual(await see(), []);
});
test('뗀 세금: 뗄 것이 없어도 신고할 달은 있고, 적으시기 전에 기한이 지난 달은 없으며, 예전에 냈다고 적으신 표시는 그대로 넘긴다', async t => {
  const x = seat(t), {id} = await good(x, 'daily', {name: '이일용', pay: 150000, n: 1, last: '2026-12-07'}); await good(x, 'sent', {id, date: '2026-12-08'}); const w = await x.wage(); assert.deepEqual(w.taxes, [{month: '2026-12', due: '2027-01-11', n: 1, pay: 150000, a: 0, b: 0}]); assert.deepEqual([w.taxed, w.months.map(m => [m.month, m.n, m.done])], [{}, [['2026-12', 1, {ins: false}]]]);
  const y = seat(t, '2026-12-19'), old = await good(y, 'staff', {...MONTHLY, from: '2026-08'}); await good(y, 'sentAll', {id: old.id, to: '2026-11'}); assert.deepEqual((await y.wage()).taxes.map(q => q.month), ['2026-12']);
  // 냈는지는 한 해 세금 갈래가 안다. 여기서는 예전 표시(tax)를 읽어 주기만 하고, 새로 적는 동작은 없다
  const tax = [{id: '2026-12', at: '2027-01-05', a: 35600, b: 3560}]; assert.deepEqual(snapOf('2027-01-08', {tax}).taxed, {'2026-12': {a: 35600, b: 3560, at: '2027-01-05'}}); assert.equal(Object.hasOwn(part.takes, 'taxed'), false);
});
test('뗀 세금: 기한이 지난 뒤에 적으신 분의 것은 따로 표를 붙여 넘긴다', () => {
  // 12월에 보낸 급여의 세금은 2027년 1월 11일까지다. 먼저 적으신 분의 것이 있는 달에, 1월 20일에 적으신 분의 12월 급여를 더 적으셨다
  const slip = C.slip(C.personAt(one(staffOf('s1', '2026-12-08')), '2026-11'), '2026-11', {}, {crew: false}), sent = (who, m, day) => ({id: `${who}.${m}`, who, name: who, m, sent: day, slip: {...slip, month: m}}), see = things => { const w = snapOf('2027-01-25', things); return [w.withheld.map(q => [q.month, q.work, q.a, q.n, !!q.late, !!q.before]), w.taxes.map(q => [q.month, q.n, q.a]), w.months.filter(m => m.pay).map(m => [m.month, m.n, m.a])]; };
  const staff = [...staffOf('s1', '2026-12-08'), ...staffOf('s2', '2027-01-20')], month = [sent('s1', '2026-11', '2026-12-10'), sent('s2', '2026-11', '2026-12-10')], L = [['2026-12', '2026-11', 35600, 1, false, false], ['2026-12', '2026-11', 35600, 1, true, false]];
  assert.deepEqual(see({staff, month}), [L, [['2026-12', 2, 71200]], [['2026-12', 2, 71200]]]); assert.deepEqual(see({staff: staff.toReversed(), month: month.toReversed()}), see({staff, month}), '적은 차례와 상관없다');
  // 기한 앞에 적으셨으면 처음부터 함께 셀 것이다
  assert.deepEqual(see({staff: [...staffOf('s1', '2026-12-08'), ...staffOf('s2', '2027-01-11')], month})[0], [['2026-12', '2026-11', 71200, 2, false, false]]);
  // 먼저 적으신 분의 것이 없는 달은 이미 내신 달로 본다. 예전에 냈다고 적으신 표시가 있으면 그 신고를 고치실 달이라 늦은 것으로 남는다
  const late = {staff: [staff[1]], month: [month[1]]}; assert.deepEqual(see(late), [[['2026-12', '2026-11', 35600, 1, false, true]], [], [['2026-12', 1, 35600]]]); assert.deepEqual(see({...late, tax: [{id: '2026-12', at: '2027-01-05', a: 35600, b: 3560}]})[0], [['2026-12', '2026-11', 35600, 1, true, false]]);
});
test('뗀 세금: 해를 넘긴 급여, 2월의 연말정산, 그만두신 달에는 표가 있다', async t => {
  const marks = async x => (await x.wage()).taxes.map(({month, wait, yearly, quits}) => [month, !!wait, !!yearly, !!quits]), start = async more => { const x = seat(t, '2026-12-08'), {id} = await good(x, 'staff', {...MONTHLY, ...more}); return [x, m => good(x, 'sent', {id: id + '.' + m, date: x.day}), d => { x.to(d); x.day = d; }]; };
  // 11월 몫을 해가 바뀌도록 안 보내셨으면 12월 31일에 드린 것이라 1월에 낸다
  let [x, send, to] = await start({}); to('2027-01-05'); assert.deepEqual(await marks(x), [['2026-12', true, false, false]]);
  // 지난해부터 다니신 분께 2월에 드리는 급여에는 연말정산이 있다. 올해 들어오신 분과 1월에 그만두신 분은 없다
  await send('2026-11'); to('2027-01-08'); await send('2026-12'); to('2027-02-08'); await send('2027-01'); assert.deepEqual((await marks(x)).at(-1), ['2027-02', false, true, false]);
  [x, send, to] = await start({start: '2027-01-04', from: '2027-01'}); to('2027-02-08'); await send('2027-01'); assert.deepEqual(await marks(x), [['2027-02', false, false, false]]);
  [x, send, to] = await start({from: '2027-01', end: '2027-01-29'}); to('2027-02-08'); await send('2027-01'); assert.deepEqual(await marks(x), [['2027-02', false, false, true]]);
});
test('반년 치 간이지급명세서는 사람과 드린 달마다 한 줄이고, 사람 수는 따로 센다', async t => {
  // 9월 몫은 10월에, 10월 몫은 11월에 드렸다
  const x = seat(t, '2026-12-19'), {id} = await good(x, 'staff', {...MONTHLY, from: '2026-09'}); await good(x, 'sentAll', {id, to: '2026-11'}); const doc = one((await x.wage()).papers); assert.deepEqual([doc.n, doc.sum, doc.rows.map(r => [r.paid, r.from, r.to, r.pay])], [1, 7500000, [['2026-10', '2026-09', '2026-09', 2500000], ['2026-11', '2026-10', '2026-10', 2500000], ['2026-12', '2026-11', '2026-11', 2500000]]]);
});
test('기한이 지난 지급명세서 여러 장을 한 번에 냈다고 적고 되돌린다', async t => {
  // 2026년 하반기분은 2027년 2월 1일까지고, 2027년에 드린 것은 다음 달 말일까지다. 3월에 드린 것은 4월 20일부터 알린다
  const x = seat(t), {id} = await good(x, 'staff', MONTHLY), see = async () => (await x.wage()).papers.map(p => [p.key, p.due, p.done, p.now]); for (const [m, d] of [['2026-11', '2026-12-08'], ['2026-12', '2027-01-08'], ['2027-01', '2027-02-10'], ['2027-02', '2027-03-10']]) { x.to(d); await good(x, 'sent', {id: id + '.' + m, date: d}); }
  x.to('2027-04-05'); const all = (done, now) => [['staff:2026-12', '2027-02-01', done, now], ['staff:2027-02', '2027-03-31', done, now], ['staff:2027-03', '2027-04-30', false, false]], list = ['staff:2026-12', 'staff:2027-02']; assert.deepEqual(await see(), all(false, true)); await deny(x, 'filedAll', {list: [...list, 'staff:2026-06']}, /다시 열어/); assert.deepEqual(await see(), all(false, true));
  const r = await good(x, 'filedAll', {list}); assert.equal(r.n, 2); assert.deepEqual(await see(), all(true, false)); await x.undo(r); assert.deepEqual(await see(), all(false, true));
});
test('해를 넘겨 아직 안 보낸 급여는 그해 12월 명세서에 들고, 원천세는 정해진 날이 지나면 낼 것이 된다', async t => {
  const x = seat(t, '2026-12-01'), {id} = await good(x, 'staff', MONTHLY), see = async day => { x.to(day); const w = await x.wage(); return [w.papers.map(p => [p.key, p.sum, p.wait, p.now]), w.withheld.map(q => [q.month, q.work, q.a, q.wait]), w.months.filter(m => m.pay).map(m => [m.month, m.n])]; };
  // 11월과 12월 몫을 하나도 안 보내셨다. 해가 바뀌면 11월 몫은 12월 31일에 드린 것이라 1월 11일까지 원천세를 내고, 12월 몫은 2월 말일이 지나야 드린 것이 된다
  assert.deepEqual(await see('2026-12-31'), [[], [], []]); assert.deepEqual(await see('2027-01-20'), [[['staff:2026-12', 5000000, 2, true]], [['2026-12', '2026-11', 35600, true]], [['2026-12', 1]]]); assert.deepEqual((await see('2027-03-01'))[1], [['2026-12', '2026-11', 35600, true], ['2027-02', '2026-12', 35600, true]]);
  // 늦게 보내셔도 세는 달과 금액이 같아 두 번 세지 않는다
  for (const m of ['2026-11', '2026-12']) await good(x, 'sent', {id: id + '.' + m, date: '2027-03-01'}); assert.deepEqual(await see('2027-03-02'), [[['staff:2026-12', 5000000, undefined, true]], [['2026-12', '2026-11', 35600, undefined], ['2027-02', '2026-12', 35600, undefined]], [['2026-12', 1], ['2027-02', 1]]]);
});
test('명세서를 낸 뒤에 그 급여를 모두 거두면, 냈다고 적으신 것을 고치시라고 빈 표로 세운다', async t => {
  const x = seat(t), {id} = await good(x, 'staff', MONTHLY); await good(x, 'sent', {id: id + '.2026-11', date: '2026-12-08'}); await good(x, 'filed', {id: 'staff:2026-12'}); assert.equal(one((await x.wage()).papers).done, true); await good(x, 'back', {id: id + '.2026-11'});
  const p = one((await x.wage()).papers); assert.deepEqual([p.key, p.due, p.from, p.to, p.rows, p.sum, p.gone, p.again, p.now], ['staff:2026-12', '2027-02-01', '2026-07', '2026-12', [], 0, true, true, true]); await good(x, 'filed', {id: p.key}); assert.deepEqual((await x.wage()).papers, []);
});
test('아직 모르는 요율과 상한으로 센 보험료에는 표가 있다', async t => {
  const x = seat(t, '2026-12-08'); await good(x, 'staff', {...MONTHLY, pay: 7000000}); x.to('2027-07-20'); const w = await x.wage(), of = m => { const i = at(w.insured, m); return [i.plan, i.caps]; }; assert.deepEqual(['2026-12', '2027-01', '2027-06', '2027-07'].map(of), [[undefined, undefined], [true, undefined], [true, undefined], [true, ['np']]]);
});
test('솔리오에 직원을 적기 전에 기한이 지난 것은 낼 것으로 세우지 않는다', async t => {
  const x = seat(t, '2026-12-19'), {id} = await good(x, 'staff', {...MONTHLY, from: '2026-08'}); await good(x, 'sentAll', {id, to: '2026-11'}); const w = await x.wage();
  // 급여는 8월부터 적으셨어도 7월에도 다니셨으니 7월 보험료도 나온다
  assert.deepEqual(w.insured.map(q => [q.month, q.now, !!q.before]), [['2026-07', false, true], ['2026-08', false, true], ['2026-09', false, true], ['2026-10', false, true], ['2026-11', false, true], ['2026-12', false, false]]);
  assert.deepEqual(w.withheld.map(q => [q.month, !!q.before]), [['2026-09', true], ['2026-10', true], ['2026-11', true], ['2026-12', false]]); assert.deepEqual([w.taxes.map(q => q.month), w.months.map(m => [m.month, m.done.ins])], [['2026-12'], [['2026-07', true], ['2026-08', true], ['2026-09', true], ['2026-10', true], ['2026-11', true], ['2026-12', false]]]);
});
test('낼 것은 사람마다 솔리오에 적으신 날부터 본다: 이미 끝난 달은 뒤에 적으신 분이 다시 부르지 않고, 아직 남은 달에는 함께 든다', async t => {
  const x = seat(t, '2026-07-20'), a = await good(x, 'staff', MONTHLY), aug = async () => { const i = at((await x.wage()).insured, '2026-08'); return [i.staff, i.shop, i.now, !!i.before]; }; x.to('2026-10-05'); const was = [242920, 272920, true, false]; assert.deepEqual(await aug(), was);
  // 10월 5일에 적으신 분의 8월 몫은 9월 10일에 기한이 지났다. 그런데 8월 고지서를 아직 냈다고 적지 않으셨으니, 고지서처럼 두 분의 몫을 더한다. 그분의 몫은 104,160원과 116,540원이다. 9월 몫은 10월 12일까지라 두 분을 더한다
  const b = await good(x, 'staff', {...HOURLY, name: '최시급', days: '월~금', mins: '4시간'}), sep = async () => { const i = at((await x.wage()).insured, '2026-09'); return i.staff + i.shop; }; assert.deepEqual(await aug(), [347080, 389460, true, false]); assert.ok(await sep() > 515840); const gone = await good(x, 'remove', {id: b.id}); assert.deepEqual([await aug(), await sep()], [was, 515840]);
  // 8월 것을 냈다고 적으신 뒤에 그분을 적으시면 다시 부르지 않는다. 두 분의 몫을 냈다고 적으셨으면 그대로 낸 것이다
  const alone = await good(x, 'insured', {month: '2026-08'}); await x.undo(gone); assert.equal((await aug())[2], false); await x.undo(alone); assert.equal((await aug())[2], true); for (const day of ['2026-10-05', '2026-10-06']) { x.to(day); const both = await good(x, 'insured', {month: '2026-08'}), paid = async () => { const i = at((await x.wage()).insured, '2026-08'); return [i.now, i.was, i.paid?.at]; }; assert.deepEqual(await paid(), [false, undefined, day]); const late = await good(x, 'staff', {...HOURLY, name: '정늦게', days: '월~금', mins: '8시간'}); assert.deepEqual(await paid(), [false, undefined, day], '내신 뒤에 또 적으신 분의 지난 몫은 그 고지서에 없었다'); await x.undo(late); await x.undo(both); } x.to('2026-10-05');
  // 먼저 적으신 분을 지우면 그분의 몫만 없어지고, 뒤에 적으신 분은 그대로 이미 내신 것이다
  await good(x, 'remove', {id: a.id}); assert.deepEqual((await aug()).slice(2), [false, true]); assert.ok(await sep() > 0 && at((await x.wage()).insured, '2026-09').now);
  // 뒤에 적으신 분의 지난 급여는 기한이 지난 달의 뗀 세금을 불러내지 않고, 아직 낼 달에는 더한다
  const y = seat(t, '2026-12-08'), c = await good(y, 'staff', MONTHLY); await good(y, 'sent', {id: c.id + '.2026-11', date: '2026-12-08'}); y.to('2026-12-19'); const d = await good(y, 'staff', {...MONTHLY, name: '이가명', from: '2026-09'}); await good(y, 'sentAll', {id: d.id, to: '2026-11'}); const w = await y.wage();
  assert.deepEqual(w.withheld.map(q => [q.month, q.a, q.n, !!q.before]), [['2026-10', 35600, 1, true], ['2026-11', 35600, 1, true], ['2026-12', 71200, 2, false]]); assert.deepEqual(w.taxes.map(q => [q.month, q.n, q.a]), [['2026-12', 2, 71200]]);
  // 기한이 지난 뒤에 적으신 분도, 그달 명세서가 아직 남아 있으면 그 장에 함께 든다. 끝난 장이면 따로 두고 다시 부르지 않는다
  for (const done of [false, true]) {
    const z = seat(t, '2026-12-08'), e = await good(z, 'staff', MONTHLY); await good(z, 'sent', {id: e.id + '.2026-11', date: '2026-12-08'}); if (done) await good(z, 'filed', {id: 'staff:2026-12'});
    z.to('2027-02-10'); await good(z, 'off', {id: e.id + '.2026-12'}); const f = await good(z, 'staff', {...MONTHLY, name: '이가명', from: '2026-11'}); await good(z, 'sent', {id: f.id + '.2026-11', date: '2026-12-10'}); await good(z, 'off', {id: f.id + '.2026-12'}); const see = async () => (await z.wage()).papers.map(p => [p.key, p.rows.map(r => r.name).join(), p.done, !!p.before]);
    assert.deepEqual(await see(), done ? [['staff:2026-12', '김가상', true, false], ['staff:2026-12', '이가명', false, true]] : [['staff:2026-12', '김가상,이가명', false, false]], String(done));
    // 함께 냈다고 적으시면 끝난다. 끝난 장에서 먼저 적으신 분의 급여를 거두시면 남은 분만으로 고쳐 내야 한다
    if (!done) { await good(z, 'filed', {id: 'staff:2026-12'}); assert.deepEqual(await see(), [['staff:2026-12', '김가상,이가명', true, false]]);
      // 그 뒤에 또 적으신 분의 것은 따로 서고, 함께 내신 장은 다시 부르지 않는다
      z.to('2027-02-20'); const g = await good(z, 'staff', {...MONTHLY, name: '박가정', from: '2026-11'}); await good(z, 'sent', {id: g.id + '.2026-11', date: '2026-12-10'}); await good(z, 'off', {id: g.id + '.2026-12'}); assert.deepEqual(await see(), [['staff:2026-12', '김가상,이가명', true, false], ['staff:2026-12', '박가정', false, true]]); }
    else { await good(z, 'back', {id: e.id + '.2026-11'}); await good(z, 'off', {id: e.id + '.2026-11'}); const p = one((await z.wage()).papers); assert.deepEqual([p.rows.map(r => r.name), p.again, p.gone, p.now], [['이가명'], true, undefined, true]); }
  }
});
test('보험료를 냈다고 적은 뒤에 급여가 늘면 다시 알리고, 고지서와 조금 다른 만큼은 그대로 둔다', async t => {
  const x = seat(t, '2026-12-01'); await good(x, 'staff', MONTHLY); x.to('2026-12-08'); await good(x, 'insured', {month: '2026-11'}); const nov = async () => { const i = at((await x.wage()).insured, '2026-11'); return [i.staff + i.shop, i.paid?.at ?? null, i.now, i.was]; }; assert.deepEqual(await nov(), [515840, '2026-12-08', false, undefined]);
  // 하루 일당 한 번(고용보험과 산재 4,490원)은 5% 안이다. 한 분을 더 적으시면 두 배가 된다
  const d = await good(x, 'daily', {name: '이일용', pay: 150000, n: 1, last: '2026-11-30'}); await good(x, 'sent', {id: d.id, date: '2026-12-08'}); assert.deepEqual(await nov(), [520330, '2026-12-08', false, undefined]);
  const more = await good(x, 'staff', {...MONTHLY, name: '이가명'}); assert.deepEqual(await nov(), [1036170, null, true, 515840]); const again = await good(x, 'insured', {month: '2026-11'}); assert.deepEqual(await nov(), [1036170, '2026-12-08', false, undefined]); await x.undo(again); assert.equal((await nov())[2], true); assert.ok(more.undo);
});
test('기한이 지난 보험료: 넣어 주신 통장 자료에 나간 것이 보이지 않는 달을 알리고, 모두 한 번에 냈다고 적는다', async () => {
  const x = mock('2026-08-01'); await good(x, 'staff', {...MONTHLY, from: '2026-07'}); const DUE = [['2026-07', '2026-08-10'], ['2026-08', '2026-09-10'], ['2026-09', '2026-10-12'], ['2026-10', '2026-11-10'], ['2026-11', '2026-12-10']], all = (...on) => DUE.map(([m, due]) => [m, due, on.includes(m)]), shop = (...days) => days.map(d => bank('s' + d, d, '가짜상회', 33000)), see = async (...rows) => { x.raws = frozen(rows); x.to('2026-12-08'); return (await x.wage()).insured.filter(q => q.now).map(q => [q.month, q.due, !!q.unseen]); };
  // 통장 자료가 없으면 보이지 않는다고 말하지 않는다. 기한의 앞 열흘과 뒤 열흘에 모두 통장 줄이 있어야 그때의 통장을 본 것이다: 9월 몫은 뒤의 줄이 하루 늦고, 10월 몫은 국민연금이 나갔고, 11월 몫은 기한 전이다
  assert.deepEqual(await see(), all()); assert.deepEqual(await see(...shop('2026-08-01', '2026-08-20', '2026-09-10', '2026-09-11', '2026-10-12', '2026-10-23', '2026-11-02', '2026-11-18', '2026-12-01', '2026-12-08'), bank('np', '2026-11-10', '국민연금', 237500)), all('2026-07', '2026-08'));
  // 보신 달까지가 지금 밀린 달 모두일 때만 적는다. 이번에 낼 달은 그대로 남는다
  for (const to of ['2026-09', '2026-11']) await deny(x, 'insuredAll', {to}, /다시 열어/); const paid = await good(x, 'insuredAll', {to: '2026-10'}); assert.equal(paid.n, 4); assert.deepEqual(await see(), all().slice(-1)); assert.deepEqual((await x.wage()).insured.filter(q => q.paid).map(q => [q.month, q.paid]), DUE.slice(0, 4).map(([m]) => [m, {at: '2026-12-08'}])); await x.undo(paid); assert.deepEqual(await see(), all());
  // 기한 당일은 아직 밀린 달이 아니고, 이튿날부터 밀린 달이다
  x.to('2026-12-10'); await deny(x, 'insuredAll', {to: '2026-11'}, /다시 열어/); x.to('2026-12-11'); assert.equal((await good(x, 'insuredAll', {to: '2026-11'})).n, 5);
});
test('통장의 보험료가 한 분의 몫뿐이면, 급여를 아직 안 적으신 분이 있는 달은 낸 것으로 보지 않는다', async () => {
  const x = mock('2026-12-01'), a = await good(x, 'staff', MONTHLY); await good(x, 'staff', {...MONTHLY, name: '이가명'}); const see = async (...rows) => { x.raws = frozen(rows); x.to('2026-12-11'); const i = at((await x.wage()).insured, '2026-11'); return [i.staff + i.shop, i.guess, i.paid, i.now]; };
  await good(x, 'sent', {id: a.id + '.2026-11', date: '2026-12-01'}); assert.deepEqual(await see(bank('b1', '2026-12-10', '사회보험료', 515840)), [1031680, true, null, true]); assert.deepEqual(await see(bank('b1', '2026-12-10', '사회보험료', 1031680)), [1031680, true, {at: '2026-12-10', bank: true}, false]);
  // 「건강보험」이라고만 적힌 한 줄이 꼭 네 가지만큼이면 다 내신 것이고, 그보다 훨씬 많으면 사장님 본인의 건강보험까지일 수 있어 아직 남은 것으로 둔다
  assert.deepEqual([await see(bank('b1', '2026-12-10', '건강보험', 1031680)), await see(bank('b1', '2026-12-10', '건강보험', 1231680))].map(l => l[2]), [{at: '2026-12-10', bank: true}, null]);
});
test('기한이 지난 뒤에 적으신 분이 있던 달: 모두 더한 금액이나 먼저 적으신 분의 금액이 통장에서 나갔으면 내신 것이고, 건강보험만 나갔으면 아니다', async () => {
  // 12월 10일이 기한인 11월 보험료다. 먼저 적으신 분은 515,840원, 12월 12일에 적으신 월급 500만 원인 분은 485,860 + 545,860원이다. 두 분의 건강보험만 더하면 203,340 + 406,720원으로, 먼저 적으신 분의 네 가지보다 많다
  const x = mock('2026-12-08'); await good(x, 'staff', MONTHLY); x.to('2026-12-12'); await good(x, 'staff', {...MONTHLY, name: '이가명', pay: 5000000}); const see = async (...rows) => { x.raws = frozen(rows); x.to('2026-12-12'); const i = at((await x.wage()).insured, '2026-11'); return [i.staff + i.shop, i.paid, i.now]; }, all = 515840 + 485860 + 545860, out = {at: '2026-12-10', bank: true};
  assert.deepEqual(await see(), [all, null, true]); for (const g of [all, 515840]) assert.deepEqual(await see(bank('b1', '2026-12-10', '사회보험료', g)), [all, out, false], String(g)); assert.deepEqual(await see(bank('b1', '2026-12-10', '건강보험', 610060)), [all, null, true]);
});
test('이번 달 월급날이 지나고 적은 분도 다니신 달의 보험료에는 든다', async t => {
  // 5일이 월급날이라 급여는 12월분부터 서지만, 10일에 낼 11월 보험료는 이분의 몫까지 나온다. 주 19시간 30분과 주휴 3시간 54분을 4.345주로 세면 한 달 1,049,323원이다
  const x = seat(t), {id} = await good(x, 'staff', {...HOURLY, name: '최시급', days: '월수금', mins: '6시간 30분', payday: 5, start: '2026-08-03'}); let w = await x.wage(), i = at(w.insured, '2026-11'); assert.deepEqual([w.pays, w.staff[0].from, w.staff[0].next], [[], '2026-12', '2027-01-05']);
  assert.deepEqual([i.now, i.guess, i.rows.slice(0, 2)], [true, true, [['np', 49820, 49820], ['hi', 42670, 42670]]]); assert.equal(at(w.insured, '2026-07'), undefined, '들어오시기 전의 달은 없다'); assert.deepEqual(at(w.insured, '2026-08').rows.slice(0, 2), [['np', 0, 0], ['hi', 0, 0]], '8월 3일에 들어와 8월 국민연금과 건강보험은 없다');
  // 냈다고 적으면 그 금액 그대로 남고, 급여를 보냈다고 적지 않은 달이어도 사장님 몫만 비용이다
  await good(x, 'insured', {month: '2026-11'}); w = await x.wage(); assert.deepEqual([at(w.insured, '2026-11').now, at(w.months, '2026-11').done.ins], [false, true]); assert.ok(id);
});
test('늦게 적으신 하루 일당의 세금과 신고도 알린다: 급여를 적기 시작하시기 전에 기한이 지난 것만 이미 내신 것으로 본다', async t => {
  // 12월 8일부터 솔리오에 급여를 적으셨다. 12월 30일의 일당 20만 원을 1월 20일에야 적으시면, 1월 11일이 기한이던 세금 1,350원과 1월 15일이 기한이던 확인신고가 남아 있다. 11월 몫은 확인신고가 12월 15일까지라 남아 있고, 10월 몫은 11월 16일에 지났다
  const x = seat(t, '2026-12-08'); await good(x, 'staff', MONTHLY); x.to('2027-01-20'); for (const [last, date] of [['2026-12-30', '2026-12-30'], ['2026-11-20', '2026-11-20'], ['2026-10-20', '2026-10-20']]) { const {id} = await good(x, 'daily', {name: '이일용', pay: 200000, n: 1, last}); await good(x, 'sent', {id, date}); }
  const w = await x.wage(); assert.deepEqual(w.withheld.filter(q => q.code === 'A03').map(q => [q.month, q.a, !!q.before]), [['2026-10', 1350, true], ['2026-11', 1350, false], ['2026-12', 1350, false]]); assert.deepEqual(w.papers.filter(p => p.work).map(p => [p.key, p.now, !!p.before]), [['work:2026-10', false, true], ['work:2026-11', true, false], ['work:2026-12', true, false]]);
});
test('급여를 적기 시작하신 날은, 그때 적으신 직원을 지우셔도 남는다', async t => {
  const x = seat(t, '2026-12-08'), {id: her} = await good(x, 'staff', MONTHLY); await good(x, 'remove', {id: her}); x.to('2027-01-20'); const {id} = await good(x, 'daily', {name: '이일용', pay: 200000, n: 1, last: '2026-12-30'}); await good(x, 'sent', {id, date: '2026-12-30'});
  assert.deepEqual((await x.wage()).withheld.map(q => [q.month, q.a, !!q.before]), [['2026-12', 1350, false]]);
  // 1월 20일에 처음 적으셨으면 1월 11일이 기한이던 세금은 이미 내신 것으로 본다
  const y = seat(t, '2027-01-20'), d = await good(y, 'daily', {name: '이일용', pay: 200000, n: 1, last: '2026-12-30'}); await good(y, 'sent', {id: d.id, date: '2026-12-30'}); assert.deepEqual((await y.wage()).withheld.map(q => [q.month, q.a, !!q.before]), [['2026-12', 1350, true]]);
});
test('하루 일당: 근로내용 확인신고서는 다음 달 8일부터, 지급명세서는 16일부터 서고, 한 사람이 여러 번 와도 한 줄이다', async t => {
  const x = seat(t, '2026-12-08'), a = await good(x, 'daily', {name: '이일용', pay: 200000, n: 2, first: '2026-12-05', last: '2026-12-06'}); await good(x, 'sent', {id: a.id, date: '2026-12-08'}); x.to('2026-12-20'); const b = await good(x, 'daily', {name: '이일용', pay: 150000, n: 1, last: '2026-12-19'}); await good(x, 'sent', {id: b.id, date: '2026-12-20'});
  const see = async day => { if (day) x.to(day); return (await x.wage()).papers.map(p => [p.key, p.due, p.now, p.done]); }, row = {name: '이일용', from: '2026-12', to: '2026-12', days: 3, last: '2026-12-19', pay: 550000, a: 2700, b: 270};
  // 2027년 1월 15일은 금요일이고 31일은 일요일이다
  assert.deepEqual(await see(), [['work:2026-12', '2027-01-15', false, false], ['day:2026-12', '2027-02-01', false, false]]); assert.deepEqual((await see('2027-01-08')).map(p => p[2]), [true, false]); assert.deepEqual((await x.wage()).papers.map(p => p.rows), [[{...row, paid: ''}], [{...row, paid: '2026-12'}]]); assert.deepEqual((await see('2027-01-16')).map(p => p[2]), [true, true]);
  // 확인신고서의 국세청 칸까지 적어 내셨으면 지급명세서도 낸 것이다. 근로내용만 내셨으면 지급명세서는 남는다
  const both = await good(x, 'filed', {id: 'work:2026-12', tax: true}); assert.deepEqual((await see()).map(p => p.slice(2)), [[false, true], [false, true]]); await x.undo(both); const only = await good(x, 'filed', {id: 'work:2026-12'}); assert.deepEqual((await see()).map(p => p.slice(2)), [[false, true], [true, false]]); await x.undo(only);
  // 냈다고 적은 뒤에 더 적으시면 금액이 달라져 둘 다 다시 선다. 아직 안 보내신 일당도 확인신고서에는 든다
  await good(x, 'filed', {id: 'work:2026-12', tax: true}); const c = await good(x, 'daily', {name: '정하루', pay: 100000, n: 1, last: '2026-12-30'}); assert.deepEqual((await x.wage()).papers.map(p => [p.now, p.again, p.sum, p.n, p.wait]), [[true, true, 650000, 2, undefined], [true, undefined, 650000, 2, 1]]); await good(x, 'sent', {id: c.id, date: '2027-01-16'}); assert.deepEqual((await x.wage()).papers.map(p => [p.sum, p.wait]), [[650000, undefined], [650000, undefined]]);
});
test('냈다고 적으신 표는 일당 하나를 지웠다 되돌려도 그대로다', async t => {
  // 진짜 장부는 지웠다 되돌린 것을 맨 뒤에 둔다. 차례만 달라진 것을 내용이 바뀌었다고 하지 않는다
  const x = seat(t, '2027-01-08'), ids = []; for (const [name, last] of [['나하루', '2026-12-05'], ['가하루', '2026-12-12']]) ids.push((await good(x, 'daily', {name, pay: 100000, n: 1, last})).id);
  const see = async () => { const p = (await x.wage()).papers.find(q => q.work); return [p.rows.map(r => r.name), p.done, p.again, p.now]; }; assert.deepEqual(await see(), [['가하루', '나하루'], false, undefined, true]); await good(x, 'filed', {id: 'work:2026-12'}); assert.deepEqual(await see(), [['가하루', '나하루'], true, undefined, false]);
  const cut = await good(x, 'drop', {id: ids[0]}); assert.deepEqual(await see(), [['가하루'], false, true, true]); await x.undo(cut); assert.deepEqual(await see(), [['가하루', '나하루'], true, undefined, false]);
});
test('근로내용만 내셨다고 적으신 확인신고서는 일한 날과 일당이 그대로면 다시 부르지 않고, 국세청 칸까지 내셨으면 세금이 달라질 때 부른다', async t => {
  // 12월에 두 번 도와주신 분. 180,000원은 하루 810원이라 따로 보내시면 떼지 않고, 두 번을 같은 날 보내시면 1,620원을 뗀다. 230,000원은 날에 상관없이 뗀다
  const see = async x => { const p = (await x.wage()).papers.find(q => q.key === 'work:2026-12'); return [p.done, !!p.again, p.now]; }, DONE = [true, false, false], AGAIN = [false, true, true];
  const filed = async (pay, {first, tax} = {}) => { const x = mock('2026-12-20'), ids = [], job = last => ({name: '한일용', pay, n: 1, last, mins: '8시간'}); for (const last of ['2026-12-12', '2026-12-19']) ids.push((await good(x, 'daily', job(last))).id); x.to('2027-01-08'); if (first) await good(x, 'sent', {id: ids[0], date: '2027-01-08'}); await good(x, 'filed', {id: 'work:2026-12', ...(tax ? {tax} : {})}); assert.deepEqual(await see(x), DONE); return {x, ids, job}; };
  for (const pay of [180000, 230000]) {
    // 하루가 지나도, 두 일당을 다른 날 보내셔도 낸 채로 있다. 일당을 고치시면 그때 다시 부른다
    const a = await filed(pay, {first: true}); a.x.to('2027-01-09'); assert.deepEqual(await see(a.x), DONE); const b = await filed(pay); await good(b.x, 'sent', {id: b.ids[0], date: '2027-01-08'}); b.x.to('2027-01-11'); assert.deepEqual(await see(b.x), DONE); await good(b.x, 'sent', {id: b.ids[1], date: '2027-01-11'}); assert.deepEqual(await see(b.x), DONE);
    await good(b.x, 'back', {id: b.ids[1]}); await good(b.x, 'daily', {...b.job('2026-12-19'), id: b.ids[1], pay: pay + 10000}); assert.deepEqual(await see(b.x), AGAIN);
  }
  // 안 보내신 일당의 세금은 날마다 다시 세니, 국세청 칸까지 내셨어도 모두 보내신 뒤에 견준다
  const d = await filed(180000, {first: true, tax: true}); d.x.to('2027-01-09'); assert.deepEqual(await see(d.x), DONE); await good(d.x, 'sent', {id: d.ids[1], date: '2027-01-09'}); assert.deepEqual(await see(d.x), AGAIN); const c = await filed(180000, {tax: true}); for (const [i, d] of ['2027-01-08', '2027-01-11'].entries()) { c.x.to(d); await good(c.x, 'sent', {id: c.ids[i], date: d}); } assert.deepEqual(await see(c.x), AGAIN);
});
test('일한 지 한 해가 가까우면 퇴직금이 생긴다고 한 번 알린다', async t => {
  const x = seat(t), a = await good(x, 'staff', {...MONTHLY, start: '2026-01-02'}); await good(x, 'staff', {...HOURLY, start: '2026-01-02'}); assert.deepEqual((await x.wage()).years, [{id: a.id, name: '김가상', day: '2027-01-02'}], '한 주 15시간이 안 되면 퇴직금이 없다');
  const b = await good(x, 'staff', {...MONTHLY, name: '이가명', start: '2026-01-02'}), who = async () => (await x.wage()).years.map(p => p.id), all = [a.id, b.id]; assert.deepEqual(await who(), all); await deny(x, 'known', {list: []}, /다시 열어/);
  await good(x, 'known', {list: ['year.' + a.id]}); assert.deepEqual(await who(), [b.id]); const r = await good(x, 'known', {list: all.map(id => 'year.' + id)}); assert.deepEqual(await who(), []); await x.undo(r); assert.deepEqual(await who(), [b.id]);
});
test('보내신 급여가 있는 분은 지우지 않고, 잘못 적은 분은 지운다', async t => {
  const x = seat(t), a = await good(x, 'staff', MONTHLY), gone = await good(x, 'remove', {id: a.id}); assert.deepEqual((await x.wage()).staff, []); await x.undo(gone); await good(x, 'sent', {id: a.id + '.2026-11', date: '2026-12-08'}); await deny(x, 'remove', {id: a.id}, /그만둔 날을/); assert.equal((await x.wage()).staff.length, 1);
});
test('급여명세서 엑셀: 적을 것을 빠뜨리지 않고, 합이 맞는다', async t => {
  const x = seat(t), {id} = await good(x, 'staff', {...HOURLY, name: '박/알바', days: '월~금', mins: '4시간'}), r = await good(x, 'file', {id: id + '.2026-11', date: '2026-12-10'}); assert.equal(r.file, '급여명세서_2026-11_박알바.xlsx'); assert.equal(x.shown.length, 1); assert.equal((await x.wage()).pays.length, 1, '파일을 만들어도 보낸 것은 아니다');
  const slip = one((await x.wage()).pays).slip, [sheet] = W.paySheet({name: '박알바', shop: '초롱카페', sent: '2026-12-10', slip}), text = sheet.rows.map(l => l.filter(v => v !== null).join(' ')); assert.ok(sheet.rows.every(l => l.length === 3));
  assert.deepEqual(text.filter(Boolean), ['급여명세서 2026년 11월 초롱카페', '이름 박알바', '일한 기간 2026-11-01부터 2026-11-30까지', '월급날 2026-12-10', '드리는 돈 금액 계산한 법', '기본급 866880 84시간 × 10,320원', '주휴수당 206400 4시간 × 5번 × 10,320원', '더한 금액 1073280', '떼는 돈 금액', '국민연금 51110', '건강보험 38690', '장기요양보험 5080', '고용보험 9650', '소득세 1180', '지방소득세 110', '뗀 금액 105820', '보내 드리는 돈 967460']);
  // 월급날과 다른 날에 보내시면 두 날을 모두 적고, 그만두신 분처럼 정해 둔 월급날이 없으면 보내는 날만 적는다. 굵은 줄은 자리를 따라 옮는다
  const [other] = W.paySheet({name: '박알바', shop: '', sent: '2026-12-08', slip}), [left] = W.paySheet({name: '박알바', shop: '', sent: '2026-12-08', slip: {...slip, payday: '', lack: 5}}); assert.deepEqual([other.rows.slice(3, 5), left.rows.slice(3, 5)], [[['월급날', '2026-12-10', null], ['보내는 날', '2026-12-08', null]], [['보내는 날', '2026-12-08', null], [null, null, null]]]);
  for (const l of [sheet, other, left]) assert.deepEqual(l.bold.map(i => l.rows[i][0]), ['드리는 돈', '더한 금액', '떼는 돈', '뗀 금액', '보내 드리는 돈']);
  assert.equal((await good(x, 'levy')).opened, true); assert.deepEqual(x.urls, ['https://si4n.nhis.or.kr/']);
});

/* ── 통장과 맞추기 ── */
const bank = (id, date, name, g, more = {}) => ({id, kind: 'bank', dir: 'out', date, time: '', name, memo: '', g, ...more});
const SLIP = {month: '2026-11', g: 2500000, taxed: 2500000, cut: 282080, send: 2217920, cuts: {np: 118750, hi: 89870, lc: 11800, ei: 22500, a: 35600, b: 3560}, shop: {np: 118750, hi: 89870, lc: 11800, ei: 28750, wc: 23750}};
const SENT = {month: [{id: 's1.2026-11', who: 's1', name: '김가상', m: '2026-11', sent: '2026-12-10', slip: SLIP}]};
const spent = (raws, more = {}) => part.spends({...SENT, ...more}, raws);
test('보낸 급여는 떼기 전 금액이 비용이고, 통장에서 나간 이체와 한 건이다', () => {
  assert.deepEqual(one(spent([])), {id: 's1.2026-11', date: '2026-12-10', name: '김가상 11월 급여', g: 2500000, cat: '급여', why: '인건비', got: 2217920, who: '김가상', account: '급료', proof: '원천징수', say: '2,500,000원에서 세금과 보험료 282,080원을 떼고 보낸 급여입니다.'});
  // 이름이 없거나 「12월급여」라고만 적힌 줄, 끝자리를 맞춰 보낸 이체도 그 급여다
  const got = rows => { const r = spent(rows)[0]; return [r.got, r.who]; };
  assert.deepEqual(got([bank('b1', '2026-12-10', '12월급여', 2217920)]), [2217920, '12월급여']); assert.deepEqual(got([bank('b1', '2026-12-11', '김가상', 2218000)]), [2218000, '김가상']); assert.deepEqual(got([bank('b1', '2026-12-10', '김가상', 2300000), bank('b2', '2026-12-10', '김가상', 2217920)]), [2217920, '김가상']);
  // 이름도 「급여」도 없는 남의 이체, 한참 다른 금액, 스무 날보다 먼 날은 그 급여가 아니다
  assert.deepEqual(got([bank('b1', '2026-12-10', '한빛상사', 2217920)]), [2217920, '김가상']); assert.deepEqual(got([bank('b1', '2026-12-10', '김가상', 500000)]), [2217920, '김가상']); assert.deepEqual(got([bank('b1', '2026-12-31', '김가상', 2218000)]), [2217920, '김가상']);
  // 이름을 고치셔도 보내실 때의 이름으로 적힌 줄을 찾는다
  assert.deepEqual(part.spends({staff: [{id: 's1', name: '김가산', kind: 'month', made: '2026-11-01'}], ...SENT}, [bank('b1', '2026-12-10', '김가상', 2218000)]).map(r => [r.name, r.got, r.who]), [['김가산 11월 급여', 2218000, '김가상']]);
  // 같은 금액을 받는 두 분이 한 줄을 나눠 갖지 않는다
  const two = part.spends({month: [SENT.month[0], {...SENT.month[0], id: 's2.2026-11', who: 's2', name: '이가명'}]}, [bank('b1', '2026-12-10', '급여', 2217920), bank('b2', '2026-12-10', '급여', 2217930)]); assert.deepEqual(two.map(r => r.got).sort(), [2217920, 2217930]);
  // 다른 분의 금액과 꼭 같은 줄을, 비슷하다고 먼저 가져가지 않는다
  const exact = part.spends({month: [SENT.month[0], {...SENT.month[0], id: 's2.2026-11', who: 's2', name: '이가명', slip: {...SLIP, send: 2218000}}]}, [bank('b1', '2026-12-10', '급여', 2218000)]); assert.deepEqual(exact.map(r => [r.got, r.who]), [[2217920, '김가상'], [2218000, '급여']]);
  // 만 원 단위로 맞춰 보내신 두 분의 급여는 줄마다 금액이 더 가까운 분의 것이다. 직원으로 적으신 다른 분의 이름이 적힌 줄은 금액이 꼭 같아도 이분의 것이 아니다
  const round = part.spends({month: [SENT.month[0], {...SENT.month[0], id: 's2.2026-11', who: 's2', name: '이가명', slip: {...SLIP, send: 2262000}}]}, [bank('b1', '2026-12-10', '급여', 2260000), bank('b2', '2026-12-10', '급여', 2220000)]); assert.deepEqual(round.map(r => r.got), [2220000, 2260000]);
  assert.equal(spent([bank('b1', '2026-12-10', '이가명 급여', 2217920)], {staff: staffOf('이가명', '2026-12-01')})[0].who, '김가상');
  // 3%는 보낼 돈에서 잰다. 2,217,920원의 3%는 66,537.6원이다
  assert.deepEqual([2151382, 2151383, 2284457, 2284458].map(g => one(spent([bank('b1', '2026-12-11', '급여', g)])).date), ['10', '11', '11', '10'].map(d => '2026-12-' + d));
  // 한 분께 천 원 위로 올려 보내신 금액이 다른 분의 떼기 전 금액과 꼭 같으면, 날이 가까운 분의 것이다
  const cross = [['2026-12-05', 1950000, 1735500, '2026-12-19'], ['2026-12-25', 2190000, 1949100, '2026-12-28']].map(([payday, g, send, sent], i) => ({...SENT.month[0], id: `s${i}.2026-11`, who: 's' + i, name: ['김가상', '이가명'][i], sent, slip: {...SLIP, payday, g, send, cut: g - send}})); assert.deepEqual(part.spends({month: cross}, [bank('b1', '2026-12-07', '월급', 1736000), bank('b2', '2026-12-25', '월급', 1950000)]).map(r => [r.name.slice(0, 3), r.got]), [['김가상', 1736000], ['이가명', 1950000]]);
  // 다른 분을 「주말알바」나 「직원1」이라고 적으셨어도, 「알바비」나 「직원급여」라고만 찍힌 줄이 모두 그분의 것은 아니다
  for (const [name, word] of [['주말알바', '알바'], ['알바1', '알바비'], ['직원1', '직원급여']]) assert.equal(spent([bank('b1', '2026-12-10', word, 2217920)], {staff: staffOf(name, '2026-12-01')})[0].who, word);
  // 그렇게 적으신 분(보낼 돈 2,226,580원)도 「직원급여」의 주인은 아니어서 금액이 꼭 맞는 이가명님의 줄을 먼저 갖지 않는다. 적으신 그대로 찍혔으면 그분의 줄이다
  const nick = (name, word) => one(snapOf('2026-12-15', {staff: [...staffOf(name, '2026-12-01', {terms: [{...staffOf(name)[0].terms[0], pay: 2510000}]}), ...staffOf('이가명', '2026-12-01')]}, [bank('b1', '2026-12-10', word, 2217920)]).pays.filter(p => p.saw)).name;
  assert.deepEqual([['직원1', '직원급여'], ['알바2', '주말알바비'], ['주말알바', '알바'], ['알바', '알바'], ['직원1', '직원1 급여'], ['주말알바', '주말 알바비'], ['김가상 알바', '김가상'], ['알바생 김가상', '김가상 급여'], ['김가상', '급여']].map(v => nick(...v)), ['이가명', '이가명', '이가명', '이가명', '직원1', '주말알바', '김가상 알바', '알바생 김가상', '이가명']);
});
test('늦게 보내셨거나 한참 뒤에 적으신 급여도 통장의 그 이체와 한 건이고, 통장의 날로 적는다', () => {
  const on = (sent, date, name = '김가상', g = 2218000) => { const [r] = part.spends({month: [{...SENT.month[0], sent, slip: {...SLIP, payday: '2026-12-10'}}]}, [bank('b1', date, name, g)]); return [r.date, r.got]; };
  // 월급날에 나간 것을 보름 뒤에 적으셨다. 월급날에 보냈다고 적으셨는데 통장에서는 일찍이나 늦게 나갔다
  assert.deepEqual(on('2026-12-25', '2026-12-10'), ['2026-12-10', 2218000]); for (const d of ['2026-12-03', '2026-12-18', '2026-12-30']) assert.deepEqual(on('2026-12-10', d), [d, 2218000]);
  // 이레보다 앞이나 스무 날보다 뒤에 나간 것, 다음 달 월급날에 나간 것은 이 급여가 아니다
  for (const d of ['2026-12-02', '2026-12-31', '2027-01-08']) assert.deepEqual(on('2026-12-10', d), ['2026-12-10', 2217920]);
  // 월급날보다 한참 늦게 보냈다고 적으셨으면 적으신 날부터 이레 뒤까지 본다
  assert.deepEqual([on('2026-12-28', '2027-01-04'), on('2026-12-28', '2027-01-05')], [['2027-01-04', 2218000], ['2026-12-28', 2217920]]);
  // 이름 없이 「급여」라고만 적힌 줄은 만 원 단위로 맞춰 보내셨어도 그 급여다. 3%를 넘게 다르면 아니다. 아무것도 적히지 않은 줄은 이레 안에 그대로 나간 것만 본다
  assert.deepEqual([['2026-12-18', '급여', 2217920], ['2026-12-18', '급여', 2220000], ['2026-12-30', '급여', 2220000], ['2026-12-31', '급여', 2220000], ['2026-12-18', '급여', 2290000], ['2026-12-17', '', 2217920], ['2026-12-17', '', 2218000], ['2026-12-18', '', 2217920]].map(([d, name, g]) => on('2026-12-10', d, name, g)[0]), ['2026-12-18', '2026-12-18', '2026-12-30', '2026-12-10', '2026-12-10', '2026-12-17', '2026-12-10', '2026-12-10']);
  // 며칠 사이에 같은 분께 비슷한 금액이 또 나갔으면, 날이 멀어도 금액이 꼭 같은 줄이 급여다. 떼기 전 금액과 꼭 같은 줄보다도 먼저고, 떼기 전 금액과 꼭 같은 줄은 비슷한 줄보다 먼저다
  const two = (day, g, on = 2217920) => spent([bank('b0', '2026-12-10', '김가상', g), bank('b1', '2026-12-' + day, '김가상', on)].sort((p, q) => p.date.localeCompare(q.date))).map(r => [r.date, r.got]); assert.deepEqual([two('12', 2230000), two('07', 2230000), two('24', 2230000), two('16', 2500000), two('12', 2230000, 2500000)], [['12', 2217920], ['07', 2217920], ['24', 2217920], ['16', 2217920], ['12', 2500000]].map(([d, g]) => [['2026-12-' + d, g]]));
  // 꼭 같은 금액의 줄이 둘이면, 날이 이틀 멀어도 이름이 적힌 것이 그분의 것이다. 「급여」라고만 적힌 줄은 아직 안 적으신 분의 것일 수 있다
  assert.equal(one(spent([bank('b0', '2026-12-10', '급여', 2217920), bank('b1', '2026-12-12', '김가상', 2217920)])).date, '2026-12-12');
  // 「급여」라고 적힌 줄이 남으면 장부가 여쭙지 않고 비용으로 한 번 더 센다. 그래서 금액이 조금 달라도 글이 없는 줄보다 먼저다
  assert.equal(one(spent([bank('b0', '2026-12-10', '모바일이체', 2217920), bank('b1', '2026-12-10', '급여', 2220000)])).got, 2220000);
  // 떼지 않고 보내신 금액도 그 급여다. 이름이 적혔든 「급여」라고만 적혔든 끝자리를 맞춰 3%까지 다르든 같다. 이름도 「급여」라는 말도 없는 줄이면 장부가 무엇인지 여쭙는다
  const whole = (name, g = 2500000) => one(spent([bank('b1', '2026-12-10', name, g)])); assert.deepEqual([['김가상'], ['급여'], ['김가상', 2510000], ['급여', 2510000], ['급여', 2425000], ['급여', 2424000], ['모바일이체']].map(v => whole(...v).got), [2500000, 2500000, 2510000, 2510000, 2425000, 2217920, 2217920]); assert.equal(whole('김가상').say, '2,500,000원에서 세금과 보험료 282,080원을 떼고 보내는 급여인데, 통장에서는 떼지 않은 2,500,000원이 나갔습니다.');
});
/* 하루 일당을 적고 통장 줄을 넣은 가게. days: 일한 날. 다른 분이면 [날, 이름]이다. paid: 장부에 선 [날, 비용, 통장에서 나간 돈], saw: 아직 안 적은 일당마다 통장에서 찾은 줄 */
const tell = async (pay, days, raws) => { const x = mock('2026-12-31'), ids = [], paid = () => x.spends().filter(r => r.cat === '급여').map(r => [r.date, r.g, r.got]).sort((p, q) => (p[0] < q[0] ? -1 : p[0] > q[0] ? 1 : 0)); for (const [last, name = '한일용'] of days.map(d => [].concat(d))) ids.push((await good(x, 'daily', {name, pay, n: 1, last, mins: '8시간'})).id); x.raws = frozen(raws); x.to('2026-12-31'); return {x, ids, paid, saw: async () => (await x.wage()).pays.map(p => p.saw)}; };
test('일당을 그때그때 보내셨으면 날짜 차례로 짝을 맞추고, 며칠 치를 한 번에 보내셨으면 한 줄로 본다', async t => {
  // 하루 120,000원에서 고용보험 1,080원을 뗀 118,920원씩이다. 월말에 몰아 적으셔도 줄마다 제 일당과 한 건이다. 하루는 끝자리를 맞춰 보내셨는데, 다른 날의 꼭 같은 금액을 가져가면 그 줄이 남는다
  const days = ['2026-12-01', '2026-12-06', '2026-12-11', '2026-12-16', '2026-12-21'], sums = [118920, 119000, 118920, 118920, 118920], a = await tell(120000, days, days.map((d, i) => bank('b' + i, d, '한일용', sums[i])));
  assert.deepEqual(await a.saw(), days.map((date, i) => ({date, g: sums[i]}))); for (const id of a.ids) await good(a.x, 'sent', {id, date: '2026-12-31'}); assert.deepEqual(a.paid(), days.map((d, i) => [d, 120000, sums[i]]));
  // 하루 180,000원 세 번을 한 번에 보내시면 소득세 2,430원과 지방소득세 240원, 고용보험 4,860원을 뗀 532,470원이 나간다. 하나씩 적으시는 동안에도 나머지가 그 돈에 들어 있다고 말한다
  const b = await tell(180000, ['2026-12-05', '2026-12-12', '2026-12-19'], [bank('b1', '2026-12-20', '한일용', 532470)]), n3 = {date: '2026-12-20', g: 532470, n: 3}; assert.deepEqual(await b.saw(), [n3, n3, n3]);
  await good(b.x, 'sent', {id: b.ids[0], date: '2026-12-20'}); assert.deepEqual(await b.saw(), [n3, n3]); for (const id of b.ids.slice(1)) await good(b.x, 'sent', {id, date: '2026-12-20'});
  assert.deepEqual(b.paid(), [['2026-12-20', 180000, 532470], ['2026-12-20', 180000, undefined], ['2026-12-20', 180000, undefined]], '비용은 540,000원이고 통장의 줄은 첫 일당과 한 건이다'); assert.match(b.x.spends()[1].say, / 통장에서는 급여 3건을 더한 532,470원이 한 번에 나갔습니다\.$/);
  const c = await tell(180000, ['2026-12-05', '2026-12-12', '2026-12-19'], [bank('b1', '2026-12-30', '일당', 532470)]); for (const id of c.ids) await good(c.x, 'sent', {id, date: '2026-12-31'}); assert.deepEqual(c.paid(), [['2026-12-30', 180000, 532470], ['2026-12-30', 180000, undefined], ['2026-12-30', 180000, undefined]], '이름 없이 「일당」이라고만 적혔어도, 같은 날 보냈다고 적으신 것을 모두 더한 금액이면 같다');
  // 일하신 지 한 달 반이 넘어 나간 줄은 그 일당의 것이 아니다. 몇 달 치 일당을 더하면 남의 월급과 우연히 맞는다. 그분의 이름이 적혔으면 더 모아 드린 것이다
  const n2 = {date: '2026-12-28', g: 355000, n: 2}; for (const [first, word, n] of [['2026-11-13', '월급', n2], ['2026-11-12', '월급'], ['2026-11-12', '한일용', n2]]) assert.deepEqual(await (await tell(180000, [first, '2026-12-20'], [bank('b1', '2026-12-28', word, 355000)])).saw(), [n, n], first + word);
  // 하루를 현금으로 드리셨으면 통장의 줄은 그날에 가까운 일당의 것이다
  assert.deepEqual(await (await tell(120000, ['2026-12-01', '2026-12-11'], [bank('b1', '2026-12-11', '한일용', 118920)])).saw(), [null, {date: '2026-12-11', g: 118920}].map(v => v || undefined));
  // 둘 다 같은 날 보냈다고 적으셨어도 같다. 1일의 일당은 적으신 12일로, 11일의 일당은 통장의 13일로 선다
  for (const name of ['일당', '한일용']) { const d = await tell(120000, ['2026-12-01', '2026-12-11'], [bank('b1', '2026-12-13', name, 118920)]); for (const id of d.ids) await good(d.x, 'sent', {id, date: '2026-12-12'}); assert.deepEqual(d.x.spends().map(r => [r.date, d.ids.indexOf(r.id)]).sort(), [['2026-12-12', 0], ['2026-12-13', 1]], name); }
  // 줄은 하나인데 하루는 이미 보냈다고 적으셨다. 날이 하루 멀어도 적으신 것의 줄이고, 안 보내신 일당을 나갔다고 하지 않는다
  for (const name of ['일당', '한일용']) { const g = await tell(120000, ['2026-12-01', '2026-12-11'], [bank('b1', '2026-12-11', name, 118920)]); await good(g.x, 'sent', {id: g.ids[0], date: '2026-12-12'}); assert.deepEqual([await g.saw(), g.paid()], [[undefined], [['2026-12-11', 120000, 118920]]], name); }
  // 같은 날 따로 보내신 두 일당은 통장에 어느 것이 먼저 적혔든 제 줄을 찾는다. 하루 150,000원에서는 고용보험 1,350원을 뗀다
  const pair = mock('2026-12-10'); for (const [last, pay] of [['08', 120000], ['09', 150000]]) await good(pair, 'daily', {name: '한일용', pay, n: 1, last: '2026-12-' + last, mins: '8시간'}); for (const name of ['한일용 일당', '일당']) for (const l of [[118920, 148650], [148650, 118920]]) { pair.raws = frozen(l.map((g, i) => bank('b' + i, '2026-12-10', name, g))); pair.to('2026-12-10'); assert.deepEqual((await pair.wage()).pays.map(p => p.saw?.g), [118920, 148650], name); }
  // 같은 날 같은 금액의 줄이 하나는 「일당」, 하나는 「한일용 일당」이다. 장부는 드린 차례대로 짝을 지으니, 이름이 적힌 줄의 것부터 드려야 「일당」 줄이 남지 않는다
  for (const names of [['일당', '한일용 일당'], ['한일용 일당', '일당']]) { const o = await tell(120000, ['2026-12-08', '2026-12-09'], names.map((name, i) => bank('b' + i, '2026-12-10', name, 118920))); for (const id of o.ids) await good(o.x, 'sent', {id, date: '2026-12-10'}); assert.deepEqual(o.x.spends().map(r => r.who), ['한일용', '일당'], names[0]); }
  // 메모를 적으신 날과 아닌 날이 섞였다. 이름이 적힌 줄을 먼저 맞추면 앞의 일당을 가져가 「일당」 줄이 남는다
  const both = await tell(120000, ['2026-12-13', '2026-12-23'], [bank('b1', '2026-12-13', '일당', 120000), bank('b2', '2026-12-26', '한일용', 120000)]); both.x.to('2027-01-10'); for (const [i, date] of ['2026-12-25', '2027-01-07'].entries()) await good(both.x, 'sent', {id: both.ids[i], date}); assert.deepEqual(both.paid(), [['2026-12-13', 120000, 120000], ['2026-12-26', 120000, 120000]]);
  // 이틀 치 둘과 하루 치 하나를 보내셨다. 앞의 줄이 뒤의 일당을 가져가면 마지막 줄에 맞출 것이 없다
  const late = await tell(150000, ['02', '09', '16', '23', '25'].map(d => '2026-12-' + d), [['12', 297300], ['24', 297300], ['28', 148650]].map(([d, g], i) => bank('b' + i, '2026-12-' + d, '한일용', g))); late.x.to('2027-01-10'); for (const [i, date] of ['2026-12-18', '2026-12-18', '2026-12-24', '2026-12-24', '2027-01-09'].entries()) await good(late.x, 'sent', {id: late.ids[i], date}); assert.deepEqual(late.paid().map(r => r[2]).filter(Boolean), [297300, 297300, 148650]);
  // 5일 치는 12월 25일까지 나간 줄만 본다. 1일 치를 연말에 적으셨다고 5일 치까지 월말의 줄을 갖지 않는다
  const e = await tell(120000, ['2026-12-01', '2026-12-05'], [bank('b1', '2026-12-28', '한일용', 118920), bank('b2', '2026-12-30', '한일용', 118920)]); await good(e.x, 'sent', {id: e.ids[0], date: '2026-12-31'}); await good(e.x, 'sent', {id: e.ids[1], date: '2026-12-05'}); assert.deepEqual(e.paid().map(r => r[0]), ['2026-12-05', '2026-12-30']);
  // 일하시기 전에 나간 「일당」은 다른 날의 것이다. 그 이름으로 나갔으면 미리 드린 것이다
  for (const [name, date] of [['일당', '2026-12-08'], ['한일용', '2026-12-03']]) { const f = await tell(120000, ['2026-12-08'], [bank('b1', '2026-12-03', name, 118920)]); await good(f.x, 'sent', {id: f.ids[0], date: '2026-12-08'}); assert.deepEqual(f.paid(), [[date, 120000, 118920]], name); }
});
test('통장에 이름 대신 「일당」이나 「알바비」라고만 찍혀도, 몰아 적으신 일당마다 제 줄을 찾는다', async t => {
  const dec = (...l) => l.map(d => '2026-12-' + String(d).padStart(2, '0')), book = async (pay, days, rows, date = '2026-12-31') => { const o = await tell(pay, days, rows.map(([d, name, g], i) => bank('b' + i, d, name, g))); for (const id of o.ids) await good(o.x, 'sent', {id, date}); return o.paid(); };
  // 하루 118,920원씩 그날그날 보내고 월말에 몰아 적으셨다. 제 줄을 못 찾은 일당이 있으면, 통장의 그 줄이 장부에 비용으로 한 번 더 선다
  for (const [name, days, date] of [['일당', dec(1, 6, 11, 16, 21)], ['급여', dec(2, 9, 16, 23)], ['인건비', dec(5, 8, 11, 14, 17, 20)], ['주급', dec(3, 9, 15, 21), '2026-12-28']]) assert.deepEqual(await book(120000, days, days.map(d => [d, name, 118920]), date), days.map(d => [d, 120000, 118920]), name);
  // 첫 주에 하루, 다음 주에 사흘 일하신 분께 주마다 보내셨다. 소득세는 함께 보내는 것을 더해 1천 원이 넘을 때만 떼니 하루는 178,380원이고 사흘은 532,470원이다. 모두 함께 보낸 것으로 적으셨어도 묶음마다 세금을 다시 세어 찾는다. 천 원 위로 올려 보내셨거나 떼지 않고 보내셨어도 같다
  for (const [day, three] of [[178380, 532470], [179000, 533000], [180000, 540000]]) assert.deepEqual(await book(180000, dec(1, 8, 9, 10), [[dec(4)[0], '알바비', day], [dec(11)[0], '알바비', three]]), [[dec(4)[0], 180000, day], [dec(11)[0], 180000, three], [dec(11)[0], 180000, undefined], [dec(11)[0], 180000, undefined]]);
  // 한 분은 일하신 날마다, 한 분은 사흘 치를 한 번에 보내셨다. 큰 줄이 날이 먼 분의 일당과 맞으면 작은 줄들이 남는다
  const [a, b] = [dec(4, 8), dec(5, 9)], g2 = await book(120000, [...a, ...b.map(d => [d, '정하루'])], [[a[0], '일당', 119000], [b[1], '일당', 238000]], '2026-12-21'); assert.deepEqual(g2, [['2026-12-04', 120000, 119000], ['2026-12-09', 120000, 238000], ['2026-12-09', 120000, undefined], ['2026-12-21', 120000, 118920]]);
  // 그날그날, 며칠 치씩, 두 분 것이 섞여 나가고 적으신 날이 제각각이어도 줄마다 제 일당을 찾는다. [하루 일당, [[이름, 일한 날, 적으신 날], …], [[통장의 날, 금액], …]]
  const H = '한일용', J = '정하루', SHOPS = [
    // 큰 줄부터 본다. 작은 줄이 먼저 한일용의 하루를 가져가면 이틀 치 큰 줄이 남는다
    [120000, [[H, 1, 15], [H, 13, 15], [J, 14, 27]], [[13, 237850], [15, 118920]]], [180000, [[H, 6, 8], [H, 7, 14], [H, 8, 14]], [[6, 179000], [8, 355000]]],
    // 새로 찾은 것이 있으면 한 번 더 본다
    [120000, [[H, 4, 4], [H, 7, 9], [J, 3, 26], [J, 11, 26], [J, 14, 23]], [[7, 118920], [14, 237840], [17, 118920]]],
    // 두 분의 하루씩을 더하면 한 분의 이틀 치와 금액이 같다. 이체 한 번은 한 분의 계좌로 간 것이다
    [120000, [[H, 5, 8], [H, 8, 11], [H, 11, 11], [J, 8, 8]], [[8, 118920], [8, 118920], [11, 237840]]],
    // 뗄 세금은 묶음마다 다시 센다
    [180000, [[H, 5, 7], [H, 7, 13]], [[5, 179000]]], [180000, [[H, 1, 8], [H, 2, 8], [H, 9, 15], [J, 4, 22], [J, 8, 22], [J, 10, 22]], [[2, 355000], [9, 179000], [10, 533000]]],
    // 일하시기 전에 나간 돈과, 적으신 지 이레가 넘어 나간 돈은 그 일당이 아니다
    [180000, [[H, 2, 5], [H, 5, 5], [J, 5, 12], [J, 9, 12], [J, 11, 22], [J, 13, 22]], [[5, 355000], [12, 355000], [16, 355000]]], [120000, [[H, 1, 1], [H, 13, 16], [J, 2, 25], [J, 10, 25]], [[1, 118920], [13, 237840]]],
    // 사흘 치 532,470원을 만 원 단위로 맞춰 보내셨다. 같은 날 나간 두 줄은 누구의 것인지 바뀌어도 남는 줄이 없다
    [180000, [[H, 2, 15], [H, 9, 15], [H, 12, 15], [J, 3, 3]], [[15, 530000]]], [180000, [[H, 13, 16], [J, 10, 14], [J, 12, 14], [J, 14, 14]], [[14, 180000], [14, 530000]]],
    // 4일에 나간 이틀 치 금액은 솔리오에 안 적으신 분의 것이다. 그 줄을 비워 두어야 뒤의 두 줄이 제 일당을 찾는다
    [120000, [[H, 3, 6], [H, 4, 6]], [[4, 237840], [5, 118920], [6, 118920]], 2],
    // 하루 치를 드린 뒤에 이틀 치를 드리셨다. 이틀 치 줄이 앞의 하루를 가져가면 하루 치 줄이 남는다
    [80000, [[H, 1, 7], [H, 5, 14], [H, 6, 14]], [[3, 79280], [8, 158560]]], [80000, [[H, 2, 4], [H, 4, 5], [H, 7, 10], [H, 8, 12], [H, 10, 14], [H, 11, 14]], [[2, 79280], [4, 79280], [7, 79280], [8, 79280], [12, 158560]]], [120000, [[J, 6, 31], [J, 7, 31], [H, 6, 31], [H, 9, 31], [J, 13, 31], [J, 21, 31]], [[6, 118920], [8, 118920], [9, 237840], [22, 237840]]],
  ];
  for (const [i, [pay, work, rows, n = rows.length]] of SHOPS.entries()) { const o = await tell(pay, work.map(([name, d]) => [dec(d)[0], name]), rows.map(([d, g], k) => bank('b' + k, dec(d)[0], '일당', g))); for (const k of [...work.keys()].sort((p, q) => work[p][2] - work[q][2])) await good(o.x, 'sent', {id: o.ids[k], date: dec(work[k][2])[0]}); assert.equal(o.x.spends().filter(r => r.got && r.who === '일당').length, n, `${i + 1}번째 가게에 남는 줄이 있다`); }
  // 하루 일당이 같은 두세 분이 저마다 그날그날, 주마다, 한 달 치를 한 번에 받으셨고, 월말에 몰아 적으셨다. 하루 치 줄은 누구의 것으로도 보이고, 며칠 치 줄은 그 묶음이 그대로 남아 있어야 맞는다. [하루 일당, 하루에 나가는 돈, 한 분마다 [일한 날들, [받으신 날, 며칠 치], …]]. 받으신 날이 없으면 그날그날이다
  const ALIKE = [
    [150000, 148650, [[3, 6, 9, 11]], [[1, 6, 7, 9], [6, 2], [13, 2]], [[1, 2, 4, 6, 11], [15, 5]]], [120000, 118920, [[1, 5, 10], [6, 2], [13, 1]], [[2, 6, 11, 12]], [[1, 2, 7, 8, 9, 11, 12, 13, 14], [15, 9]]],
    [150000, 148650, [[1, 9, 10, 11, 12, 14, 15, 16, 19, 20, 24, 26, 28]], [[1, 2, 4, 6, 7, 17, 18, 21, 27], [29, 9]]], [120000, 118920, [[1, 3, 5, 6, 7, 9, 11, 12, 13, 15, 16, 19, 21, 22, 23, 25, 26], [6, 4], [13, 5], [20, 3], [27, 5]], [[6, 7, 8, 12, 13, 17, 20, 26, 28], [29, 9]]],
    [150000, 148650, [[2, 4, 6, 9, 12, 13, 14, 15, 16, 22, 28], [29, 11]], [[1, 2, 4, 9, 12, 16, 18, 19, 20, 23, 24, 25], [6, 3], [13, 2], [20, 4], [27, 3]]], [150000, 148650, [[1, 3, 5, 11, 15, 16, 18, 20, 21, 24, 25, 26], [29, 12]], [[1, 2, 3, 4, 5, 6, 8, 9, 11, 12, 16, 20, 24, 26, 27], [6, 6], [13, 4], [20, 2], [27, 3]]],
    [150000, 148650, [[3, 5, 8, 9, 14], [6, 2], [13, 2], [20, 1]], [[3, 4, 5, 6, 7, 13]], [[2, 3, 5, 7, 9, 10, 11, 12], [15, 8]]], [150000, 148650, [[3, 4, 5, 8, 10, 13]], [[1, 2, 6, 7, 8, 13, 15, 17, 18, 19, 21], [6, 3], [13, 3], [20, 4], [27, 1]], [[1, 5, 10, 13, 14, 16, 18, 19, 21], [22, 9]]],
    [150000, 148650, [[1, 2, 5, 11, 12, 13, 16, 17, 18, 20, 21, 22, 24], [6, 3], [13, 3], [20, 4], [27, 3]], [[1, 2, 3, 6, 11, 12, 14, 27], [29, 8]]], [150000, 148650, [[1, 2, 3, 4, 7, 11, 13, 14, 16, 18, 20]], [[1, 2, 5, 8, 9, 16, 20], [22, 7]], [[1, 4, 5, 7, 10, 14, 15, 16, 20], [6, 3], [13, 2], [20, 4]]],
    // 떼지 않고 보내셨다. 떼기 전 금액과 꼭 같은 줄은 비슷하기만 한 줄보다 먼저다
    [150000, 150000, [[1, 6, 11, 13, 14]], [[1, 5, 6, 7, 8, 12, 13, 14], [15, 8]], [[2, 3, 4, 9, 11, 13], [6, 3], [13, 3]]], [200000, 200000, [[2, 3, 5, 9, 14]], [[4, 8, 12, 13, 17, 18, 20], [22, 7]], [[5, 6, 8, 11, 14, 15, 18], [6, 2], [13, 2], [20, 3]]],
    [120000, 120000, [[3, 6, 10, 12, 15, 19, 20], [22, 7]], [[1, 5, 6, 7, 8, 9, 11, 12, 15, 17, 20, 21]], [[1, 4, 8, 10, 12, 13, 14, 16, 18, 19], [6, 2], [13, 4], [20, 4]]],
  ];
  for (const [i, [pay, g, ...crew]] of ALIKE.entries()) { const rows = crew.flatMap(([days, ...paid]) => (paid.length ? paid : days.map(d => [d, 1]))).map(([d, n], k) => bank('b' + k, dec(d)[0], '일당', g * n)), o = await tell(pay, crew.flatMap(([days], k) => dec(...days).map(d => [d, [H, J, '최모형'][k]])), rows); for (const id of o.ids) await good(o.x, 'sent', {id, date: '2026-12-31'}); assert.equal(o.x.spends().filter(r => r.got && r.who === '일당').length, rows.length, `일당이 같은 ${i + 1}번째 가게에 남는 줄이 있다`); }
  // 같은 날 함께 일하신 두 분 가운데 한 분만 그날그날 받으셨다. 다른 분의 것으로 보면 2일 일당이 남은 채 뒤의 것을 먼저 드린 것이 된다. 직원을 적으신 차례가 바뀌어도 같다
  for (const names of [[H, J], [J, H]]) {
    const days = {[H]: dec(1, 3, 5, 8), [J]: dec(1, 2, 3, 5, 8)}, staff = names.map((name, k) => ({id: 's' + k, name, kind: 'day', mins: 480, made: '2026-12-01'})), day = names.flatMap((name, k) => days[name].map(last => ({id: `d${k}${last}`, who: 's' + k, name, last, n: 1, pay: 120000, mins: 480})));
    assert.deepEqual(snapOf('2026-12-09', {staff, day}, days[H].map((d, i) => bank('b' + i, d, '일당', 118920))).pays.filter(p => p.saw).map(p => [p.name, p.saw.date]), days[H].map(d => [H, d]), names[0]);
  }
  // 같은 날 같은 일당을 받으실 두 분에게 줄이 하나뿐이면 누구의 것인지 통장 글로 가를 수 없다. 앱이 붙인 열쇠가 어떻게 나왔든 늘 같은 분의 것으로 본다
  const lone = ids => snapOf('2026-12-05', {staff: [H, J].map((name, k) => ({id: 's' + k, name, kind: 'day', mins: 480, made: '2026-12-01'})), day: [H, J].map((name, k) => ({id: ids[k], who: 's' + k, name, last: '2026-12-03', n: 1, pay: 120000, mins: 480}))}, [bank('b1', '2026-12-03', '일당', 118920)]).pays.filter(p => p.saw).map(p => p.name); assert.deepEqual(lone(['d1', 'd2']), lone(['d2', 'd1'])); assert.equal(lone(['d1', 'd2']).length, 1);
  // 그날그날 드리고 그날로 적으신 일당마다 꼭 맞는 「일당」 줄이 있다. 며칠 뒤에 나간 다른 이체가 이틀 치와 같은 금액이어도 그 일당들을 가져가지 않는다. 가져가면 이틀 치 「일당」 줄이 남아 비용이 두 번이다
  const four4 = dec(1, 2, 3, 4), apart = await tell(180000, four4, [...four4.map((d, i) => bank('b' + i, d, '일당', 178380)), bank('z', '2026-12-05', '모바일이체', 355000)]); for (const [i, id] of apart.ids.entries()) await good(apart.x, 'sent', {id, date: four4[i]}); assert.deepEqual(apart.paid(), four4.map(d => [d, 180000, 178380]));
  // 한 달에 여드레 넘게 오신 분이라 솔리오는 국민연금과 건강보험까지 떼고 세는데, 가게에서는 고용보험만 떼고 드리셨다. 떼기 전 금액에 가까운 줄도 그 일당이다
  const often = dec(1, 2, 3, 4, 7, 8, 9, 10, 11, 14); assert.deepEqual(await book(120000, often, often.map(d => [d, '일당', 118920])), often.map(d => [d, 120000, 118920]));
  // 한 분은 일하신 날마다, 한 분은 한 달 치를 한 번에 떼지 않고 드렸다. 하나씩 적으시는 내내, 남은 일당은 제 줄로 나갔다고 말한다. 날의 거리를 그대로 더하면 누구의 하루로 보든 합이 같아져 짝이 흔들린다
  for (const [a, b, order] of [[[6, 9, 10, 13, 24], [4, 7, 13, 20], 'h24 h06 j07 j04 h13 h09 j20 h10 j13'], [[7, 10, 21, 22, 25], [4, 10, 17, 24], 'h25 j24 h07 h10 j17 j04 h21 h22 j10'], [[5, 7, 13, 17, 21], [2, 5, 11, 16, 23], 'j11 h17 j02 j16 j05 h05 h13 h21 j23 h07']]) {
    const end = '2026-12-28', all = [...a.map(d => ['h', dec(d)[0], '한일용']), ...b.map(d => ['j', dec(d)[0], '정하루'])], o = await tell(120000, all.map(([, d, name]) => [d, name]), [...a.map((d, i) => bank('a' + i, dec(d)[0], '알바비', 120000)), bank('z', end, '알바비', 120000 * b.length)]), idOf = new Map(all.map(([k, d], i) => [k + d.slice(8), o.ids[i]])), dayOf = new Map(all.map(([k, d], i) => [o.ids[i], k === 'h' ? d : end]));
    for (const k of order.split(' ')) { const id = idOf.get(k); await good(o.x, 'sent', {id, date: dayOf.get(id)}); const {pays} = await o.x.wage(); assert.deepEqual(pays.map(p => p.saw?.date), pays.map(p => dayOf.get(p.id)), k + '까지 적으신 뒤'); }
  }
  // 사이의 하루는 일당이 달라 따로 보내셨다. 그 하루가 제 줄을 찾은 뒤에야 앞뒤의 이틀이 이어진다. 하루 150,000원에서는 고용보험 1,350원을 뗀다
  const mid = mock('2026-12-31'); for (const [last, pay] of [['01', 120000], ['02', 150000], ['03', 120000]]) { const {id} = await good(mid, 'daily', {name: H, pay, n: 1, last: '2026-12-' + last, mins: '8시간'}); await good(mid, 'sent', {id, date: '2026-12-05'}); } mid.raws = frozen([bank('b1', '2026-12-03', '일당', 237840), bank('b2', '2026-12-05', '일당', 148650)]); mid.to('2026-12-31'); assert.deepEqual(mid.spends().filter(r => r.who === '일당').map(r => r.got).filter(Boolean).sort(), [148650, 237840]);
  // 받는 분 이름을 안 주는 은행이면 「모바일이체」라고만 찍힌다. 장부가 무엇인지 여쭙는 줄이라 금액이 꼭 같은 것만 본다. 하루씩 보내신 178,380원을 몰아 적으시면 함께 보낸 것으로 세어 177,490원이지만, 그 하루의 세금을 다시 세어 찾는다
  const blank = dec(20, 23, 26); assert.deepEqual(await book(180000, blank, blank.map(d => [d, '모바일이체', 178380])), blank.map(d => [d, 180000, 178380])); assert.deepEqual(await book(180000, blank, blank.map(d => [d, '모바일이체', 179000])), Array(3).fill(['2026-12-31', 180000, 177490]));
  // 메모에 다른 말을 적으셨으면 금액이 꼭 같아도 급여가 아니다. 메모에 「일당」이라고 적으셨거나 은행 이름만 찍혔으면 급여다
  assert.deepEqual(await Promise.all(['재료비', '3월 회비', '국민은행 재료비', '', '일당', '국민은행', '타행 IB'].map(async memo => (await (await tell(120000, blank.slice(0, 1), [bank('b1', blank[0], '모바일이체', 118920, {memo})])).saw())[0]?.g)), [...Array(3).fill(undefined), ...Array(4).fill(118920)]);
  // 하루 125,500원의 고용보험을 가게에서는 날마다 따로 세어 1,120원씩 떼고 124,380원을 보내셨다. 솔리오는 그달에 뗀 것을 이어 세어 사흘에 3,380원이니 이틀은 124,370원이다. 끝자리가 조금 다른 것은 꼭 맞는 것으로 본다
  const tail = await tell(125500, blank, blank.map((d, i) => bank('b' + i, d, '모바일이체', 124380))); for (const [i, id] of tail.ids.entries()) await good(tail.x, 'sent', {id, date: blank[i]}); assert.deepEqual(tail.x.spends().filter(r => r.cat === '급여').map(r => r.got), [124380, 124380, 124380]);
  // 5일에 일하신 분과 9일에 일하신 분의 줄이 9일과 13일에 하나씩 있다. 그날로 보내신 줄이 있는 쪽이 맞다. 날의 거리를 그대로 더하면 어느 쪽이든 여드레로 같아진다
  const cross = await tell(120000, [['2026-12-05', H], ['2026-12-09', J]], dec(9, 13).map((d, i) => bank('b' + i, d, '일당', 118920))); assert.deepEqual((await cross.saw()).map(v => v.date), ['2026-12-13', '2026-12-09']);
  // 아직 안 적으신 일당에도 통장에서 나갔다고 말한다. 어제 나간 나흘 치 709,960원에 오늘 일하신 것은 들어 있지 않다
  const now = await tell(180000, dec(2, 3, 5, 6, 7), [bank('b1', '2026-12-06', '알바비', 709960)]), four = {date: '2026-12-06', g: 709960, n: 4}; now.x.to('2026-12-07'); assert.deepEqual(await now.saw(), [four, four, four, four, undefined]);
  // 12월 4일에 드렸다고 적으신 나흘 치다. 보름 뒤에 같은 금액으로 나간 「알바비」는 다른 돈이고, 그 이름이 적혔으면 늦게 보내신 것이다
  const late = async name => [...new Set((await book(180000, dec(1, 2, 3, 4), [['2026-12-20', name, 709960]], '2026-12-04')).map(r => r[0]))]; assert.deepEqual([await late('알바비'), await late('한일용')], [['2026-12-04'], ['2026-12-20']]);
});
test('여러 분의 급여를 한꺼번에 보내셨으면 모두 더한 금액의 줄 하나와 맞춘다', async t => {
  const x = mock('2026-12-01'); for (const name of ['김가상', '이가명']) await good(x, 'staff', {...MONTHLY, name}); const see = async raws => { x.raws = frozen(raws); x.to('2026-12-08'); return (await x.wage()).pays; }, saw = {date: '2026-12-07', g: 4435840, n: 2};
  assert.deepEqual((await see([bank('b1', '2026-12-07', '한빛상사', 4435840)])).map(p => p.saw), [undefined, undefined]); assert.deepEqual((await see([bank('b1', '2026-12-07', '대량이체', 4435840)])).map(p => p.saw), [saw, saw]); const [p, q] = await see([bank('b1', '2026-12-07', '급여이체', 4435840)]); assert.deepEqual([p.saw, q.saw], [saw, saw]);
  // 저마다 만 원 단위로 맞춰 보내셨거나 세무사가 준 금액으로 보내셔서 조금 다른 것도 그 줄이다. 3%를 넘게 다르면 아니다
  for (const [g, n] of [[4440000, 2], [4423500, 2], [4560000, 2], [4570000], [4302765, 2], [4302764]]) assert.deepEqual((await see([bank('b1', '2026-12-07', '급여', g)])).map(p => p.saw), Array(2).fill(n && {...saw, g}), String(g)); await see([bank('b1', '2026-12-07', '급여이체', 4435840)]);
  // 한 분을 먼저 적으셔도 나머지 한 분이 그 돈에 들어 있다. 두 분의 보낸 날이 달라도 월급날이 같으면 함께 보고, 월급날이 달라도 같은 날 보내셨으면 함께 본다
  await good(x, 'sent', {id: p.id, date: '2026-12-07'}); assert.deepEqual((await x.wage()).pays.map(p => p.saw), [saw]); await good(x, 'sent', {id: q.id, date: '2026-12-08'}); assert.deepEqual(x.spends().map(r => [r.date, r.g, r.got, r.who]), [['2026-12-07', 2500000, 4435840, '급여이체'], ['2026-12-07', 2500000, undefined, '급여이체']]);
  // 월급날에 그날의 일당까지 한 번에 보내셨다. 2,217,920 + 118,920 = 2,336,840원. 아직 하나도 안 적으셨어도, 하나씩 적으시는 동안에도 두 급여가 그 줄에 들어 있다
  for (const word of ['급여', '모바일이체']) for (const first of [0, 1]) { const z = mock('2026-12-10'), ids = [(await good(z, 'staff', MONTHLY)).id + '.2026-11', (await good(z, 'daily', {name: '한일용', pay: 120000, n: 1, last: '2026-12-10', mins: '8시간'})).id], all = {date: '2026-12-10', g: 2336840, n: 2}, look = async () => (await z.wage()).pays.map(p => p.saw); z.raws = frozen([bank('b1', '2026-12-10', word, 2336840)]); z.to('2026-12-10'); assert.deepEqual(await look(), [all, all]); await good(z, 'sent', {id: ids[first], date: '2026-12-10'}); assert.deepEqual(await look(), [all]); await good(z, 'sent', {id: ids[1 - first], date: '2026-12-10'}); assert.deepEqual(z.spends().map(r => r.got).filter(Boolean), [2336840]); }
  // 이름이 적힌 줄은 그분이 든 것만이다. 3,000,000원을 받는 박가정님의 줄은 김가상님과 이가명님을 더한 금액과 같아도 두 분의 것이 아니다
  const three = [['김가상'], ['이가명'], ['박가정', {terms: [{...staffOf('박가정')[0].terms[0], pay: 3000000}]}]].flatMap(([id, more]) => staffOf(id, '2026-12-01', more)); assert.deepEqual([['박가정 급여', three], ['급여이체', three], ['김가상 외 1명', three], ['김가상 외 1명', three.slice(0, 2)]].map(([word, staff]) => snapOf('2026-12-15', {staff}, [bank('b1', '2026-12-10', word, 4435840)]).pays.filter(p => p.saw).map(p => p.name)), [[], ['김가상', '이가명'], ['김가상', '이가명'], ['김가상', '이가명']]);
  // 사이에 현금으로 드린 분이 있어도 그 두 분을 찾는다. 보낸 날을 다르게 적으셨으면 월급날로, 월급날이 다르면 보낸 날로 묶어 본다. 저마다 만 원 위로 올려 보내셨어도 같다
  const y = mock('2026-12-11'), both = []; for (const name of ['김가상', '이가명']) both.push((await good(y, 'staff', {...MONTHLY, name})).id + '.2026-11'); const {id: cash} = await good(y, 'daily', {name: '한일용', pay: 180000, n: 1, last: '2026-12-10', mins: '8시간'}); for (const [id, date] of [[both[0], '2026-12-10'], [cash, '2026-12-11'], [both[1], '2026-12-11']]) await good(y, 'sent', {id, date});
  const apart = g => part.spends({month: [['2026-12-10', '2026-12-11'], ['2026-12-12', '2026-12-12'], ['2026-12-15', '2026-12-11']].map(([payday, sent], i) => ({...SENT.month[0], id: `s${i}.2026-11`, who: 's' + i, name: ['김가상', '이가명', '박가정'][i], sent, slip: {...SLIP, payday}}))}, [bank('b1', '2026-12-11', '급여이체', g)]), gots = l => l.map(r => [r.name.slice(0, 3), r.got]).sort();
  for (const g of [4435840, 4440000]) { y.raws = frozen([bank('b1', '2026-12-10', '급여이체', g)]); assert.deepEqual(gots(y.spends()), [['김가상', g], ['이가명', undefined], ['한일용', 178380]]); assert.deepEqual(gots(apart(g)), [['김가상', g], ['박가정', undefined], ['이가명', 2217920]]); }
  // 한 분씩 따로 보내셨다. [떼기 전, 보낼 돈, 보낸 날, 통장에서 나간 돈]. 두 분을 더한 2,284,950원이 남은 한 분의 줄과 3% 안이거나, 한 분께 나간 돈이 다른 분의 떼기 전 월급과 같아도 줄마다 제 급여다
  const singly = (...l) => gots(part.spends({month: l.map(([g, send, day], i) => ({...SENT.month[0], id: `s${i}.2026-11`, who: 's' + i, name: ['김가상', '이가명', '박가정'][i], sent: '2026-12-' + day, slip: {...SLIP, g, taxed: g, cut: g - send, send}}))}, l.map(([, , day, out], i) => bank('b' + i, '2026-12-' + day, '급여', out)).sort((p, q) => p.date.localeCompare(q.date))));
  assert.deepEqual(singly([2500000, 2217920, 11, 2220000], [2200000, 1957680, 10, 1960000], [330240, 327270, 10, 330000]), [['김가상', 2220000], ['박가정', 330000], ['이가명', 1960000]]); assert.deepEqual(singly([2600000, 2303700, 10, 2300000], [2300000, 2044440, 10, 2040000]), [['김가상', 2300000], ['이가명', 2040000]]);
  // 줄이 하나뿐이면 꼭 맞는 쪽이 먼저다. 2,500,000원은 김가상님의 떼기 전 월급이고, 이가명님께 보낼 돈 2,480,000원과도 3% 안이다. 둘 다 꼭 맞지 않으면 보낼 돈에 가까운 분의 것이다
  const single = g => singly([2500000, 2217920, 10, g], [2810000, 2480000, 10, 0]); assert.deepEqual([single(2500000), single(2495000)], [[['김가상', 2500000], ['이가명', 2480000]], [['김가상', 2217920], ['이가명', 2495000]]]); assert.deepEqual(singly([2508000, 2225000, 10, 2220000], [2500000, 2217920, 10, 0]), [['김가상', 2225000], ['이가명', 2220000]], '2,080원 다른 분이 5,000원 다른 분보다 먼저다');
  // 세 분 가운데 두 분은 한꺼번에, 한 분은 따로 보내셨다. 한 분께는 아직 안 보내셨어도 금액이 두 분을 더한 것과 꼭 같으면 그 두 분이다. 조금 다르면 누가 빠졌는지 알 수 없어 그대로 둔다
  const trio = mock('2026-12-01'), saws = async raws => { trio.raws = frozen(raws); trio.to('2026-12-08'); return (await trio.wage()).pays.map(p => p.saw?.n || (p.saw ? 1 : 0)).sort(); }; for (const name of ['김가상', '이가명', '박가정']) await good(trio, 'staff', {...MONTHLY, name});
  const mass = g => bank('b1', '2026-12-07', '급여이체', g), own = bank('b2', '2026-12-07', '급여', 2217920); assert.deepEqual([await saws([mass(4435840), own]), await saws([mass(4440000), own]), await saws([mass(4435840)]), await saws([mass(4440000)])], [[1, 2, 2], [1, 2, 2], [0, 2, 2], [0, 0, 0]]);
  // 하루 일당만 받는 두 분의 것을 더하면 다른 한 분의 이틀 치와 같다. 이체 한 번은 한 분의 계좌로 간 것이다. 두 분은 일한 다음 날마다, 한 분은 이틀 치를 10일에 받으셨다
  const mix = mock('2026-12-10'), put = async (name, last) => good(mix, 'sent', {id: (await good(mix, 'daily', {name, pay: 120000, n: 1, last, mins: '8시간'})).id, date: '2026-12-10'}), {id: a1} = await good(mix, 'staff', MONTHLY); await good(mix, 'sent', {id: a1 + '.2026-11', date: '2026-12-10'}); for (const [name, last] of [['한일용', '2026-12-06'], ['정하루', '2026-12-07'], ['최모형', '2026-12-07'], ['최모형', '2026-12-08']]) await put(name, last);
  mix.raws = frozen([['07', '일당', 118920], ['08', '일당', 118920], ['10', '급여', 2217920], ['10', '일당', 237840]].map(([d, name, g], i) => bank('b' + i, '2026-12-' + d, name, g))); mix.to('2026-12-10'); assert.deepEqual(gots(mix.spends()), [['김가상', 2217920], ['정하루', 118920], ['최모형', undefined], ['최모형', 237840], ['한일용', 118920]]);
  // 월급은 계좌로, 일당은 현금으로 드리는 가게다. 하루 170,000원을 열네 번 적으셨고 그 돈은 월급과 비슷하지만, 통장의 「급여」는 꼭 맞는 월급이다. 천 원이나 만 원 위로 올려 보내셨어도, 아직 「보냈어요」를 안 누르셨어도 같다. [하루 일당, 며칠, 통장의 급여]
  for (const [pay, n, g] of [[170000, 14, 2217920], [180000, 14, 2217920], [200000, 14, 2217920], [180000, 14, 2220000], [180000, 12, 2218000]]) { const cash = mock('2026-12-10'), {id} = await good(cash, 'staff', MONTHLY), days = [...['26', '27', '28', '29', '30'].map(d => '2026-11-' + d), ...['01', '02', '03', '04', '05', '06', '07', '08', '09'].map(d => '2026-12-' + d)].slice(-n); for (const last of days) await good(cash, 'sent', {id: (await good(cash, 'daily', {name: '정하루', pay, n: 1, last, mins: '8시간'})).id, date: '2026-12-10'}); cash.raws = frozen([bank('b1', '2026-12-10', '급여', g)]); cash.to('2026-12-11'); const w = await cash.wage(); assert.deepEqual([one(w.pays).id, one(w.pays).saw], [id + '.2026-11', {date: '2026-12-10', g}], [pay, n, g].join()); }
});
test('통장에서 나간 4대보험료는 직원 몫을 빼고 사장님 몫만 비용으로 센다', () => {
  // 한 번에 낸 515,840원 가운데 직원 몫 242,920원은 이미 급여에 들어 있다
  const [, all] = spent([bank('b1', '2026-12-10', '4대보험통합', 515840)]); assert.deepEqual([all.id, all.g, all.got, all.who, all.cat, all.why, all.name], ['ins.2026-11.nphieiwc', 272920, 515840, '4대보험통합', '보험', '면세', '11월 4대보험료 사장님 몫']);
  // 보험마다 따로 나간 줄. 건강보험에는 장기요양이 함께 든다
  const each = spent([bank('b1', '2026-12-10', '국민연금', 237500), bank('b2', '2026-12-10', '건강보험', 203340), bank('b3', '2026-12-10', '고용산재보험', 75000)]).slice(1); assert.deepEqual(each.map(r => [r.g, r.got]), [[118750, 237500], [101670, 203340], [52500, 75000]]); assert.equal(each.reduce((n, r) => n + r.g, 0), 272920);
  // 사장님 본인의 보험료가 함께 나갔을 때: 본인 국민연금은 비용이 아니고 본인 건강보험은 비용이다
  const own = spent([bank('b1', '2026-12-10', '국민연금', 337500), bank('b2', '2026-12-10', '건강보험', 303340)]).slice(1); assert.deepEqual(own.map(r => r.g), [118750, 201670]); assert.match(own[0].say, /본인의 보험료로 보이는 100,000원/);
  // 지원을 받아 적게 나갔을 때는 두 몫의 크기대로 나눈다
  assert.deepEqual(spent([bank('b1', '2026-12-10', '국민연금', 47500)]).slice(1).map(r => r.g), [23750]);
  // 나눠 내셨으면 뒤의 줄로 남은 몫을 채운다. 더하면 사장님 몫 272,920원 그대로다
  const parts = spent([bank('b1', '2026-12-10', '사회보험료', 257920), bank('b2', '2026-12-15', '사회보험료', 257920)]).slice(1); assert.deepEqual(parts.map(r => [r.id, r.g, r.got]), [['ins.2026-11.nphieiwc', 136460, 257920], ['ins.2026-11.nphieiwc.2', 136460, 257920]]);
  const three = spent([bank('b1', '2026-12-10', '국민연금', 100000), bank('b2', '2026-12-12', '국민연금', 137500), bank('b3', '2026-12-14', '국민연금', 237500)]).slice(1); assert.deepEqual(three.map(r => r.g), [50000, 68750], '다 채운 뒤의 줄은 직원의 보험료가 아니다');
  // 네 가지를 더한 것보다 훨씬 많이 나간 「건강보험」 한 줄에는 사장님 본인의 건강보험이 들어 있을 수 있다. 직원의 사장님 몫만 비용으로 둔다
  const lump = spent([bank('b1', '2026-12-10', '건강보험', 603340)]).slice(1); assert.deepEqual(lump.map(r => [r.id, r.g]), [['ins.2026-11.nphieiwc', 272920]]); assert.match(lump[0].say, /본인의 보험료로 보이는 87,500원/);
  // 다른 달의 보험료와 다른 이름의 출금은 건드리지 않는다
  assert.equal(spent([bank('b1', '2027-01-11', '국민연금', 237500), bank('b2', '2026-12-10', '한빛화재', 100000)]).length, 2, '늦게 낸 11월분으로 본다'); assert.equal(spent([bank('b1', '2026-10-12', '국민연금', 237500)]).length, 1);
});
test('급여를 아직 보냈다고 적지 않으신 분의 보험료는 직원 몫까지 비용으로 두고, 사장님 본인의 것이나 앞달의 것으로 보지 않는다', () => {
  const who = (id, name) => ({id, name, kind: 'month', payday: 10, lag: 1, start: '2024-03-04', end: '', from: '2026-10', made: '2026-11-01', terms: [{on: '2026-10', kind: 'month', pay: 2500000, meal: 0, days: '12345', mins: 480, base: 0, family: 0, kids: 0, age: ''}]}), staff = [who('s1', '김가상'), who('s2', '이가명')], row = (id, name, m, sent) => ({id: `${id}.${m}`, who: id, name, m, sent, slip: {...SLIP, month: m}}), nov = row('s1', '김가상', '2026-11', '2026-12-10'), all = bank('b1', '2026-12-10', '사회보험료', 1031680), fees = (month, raws) => part.spends({staff, month}, raws).filter(r => r.cat === '보험').map(r => [r.id, r.g, r.got]);
  // 두 분의 1,031,680원 가운데 보낸 분은 사장님 몫 272,920원만, 아직 안 보낸 분은 515,840원 모두다. 마저 보내시면 545,840원이다
  assert.deepEqual(fees([nov], [all]), [['ins.2026-11.nphieiwc', 788760, 1031680]]); const some = part.spends({staff, month: [nov]}, [all]).at(-1); assert.equal(some.name, '11월 4대보험료'); assert.match(some.say, /직원 몫은 급여에 이미 들어 있어 뺐습니다. 아직 보냈다고 적지 않으신 급여의 보험료는 그대로 비용에 넣었습니다.$/); assert.deepEqual(fees([nov, row('s2', '이가명', '2026-11', '2026-12-10')], [all]), [['ins.2026-11.nphieiwc', 545840, 1031680]]); assert.deepEqual(fees([nov, {...row('s2', '이가명', '2026-11'), sent: undefined, off: '2026-12-10'}], [all]), [['ins.2026-11.nphieiwc', 272920, 1031680]], '일하지 않은 달로 넘기신 분의 몫은 없다');
  // 사장님 본인의 국민연금까지 함께 나갔으면 그 나머지만 본인의 것이다
  assert.deepEqual(fees([nov], [bank('b1', '2026-12-10', '국민연금', 575000)]), [['ins.2026-11.np', 118750 + 237500, 575000]]);
  // 두 분의 몫을 냈다고 적으셨어도 같다. 통장에 없으면 적으신 금액에서 보낸 분의 직원 몫 242,920원만 빼고, 사장님 본인의 국민연금 100,000원이 함께 나갔으면 그것만 더 뺀다. 나머지 세 가지는 305,010 + 80,000 + 47,500원이다
  const ins = [{id: '2026-11', at: '2026-12-10', rows: [['np', 237500, 237500], ['hi', 203340, 203340], ['ei', 45000, 57500], ['wc', 0, 47500]]}], paid = (...raws) => part.spends({staff, month: [nov], ins}, raws).filter(r => r.cat === '보험');
  assert.deepEqual(paid().map(r => [r.id, r.name, r.g, r.say]), [['ins.2026-11', '11월 4대보험료', 788760, '솔리오가 계산한 금액이라 고지서와 조금 다를 수 있습니다. 직원 몫은 급여에 이미 들어 있어 뺐습니다. 아직 보냈다고 적지 않으신 급여의 보험료는 그대로 비용에 넣었습니다.']]); assert.deepEqual(paid(all).map(r => [r.id, r.g]), [['ins.2026-11.nphieiwc', 788760]]);
  const own = paid(bank('b1', '2026-12-10', '국민연금', 575000)); assert.deepEqual(own.map(r => [r.id, r.g]), [['ins.2026-11.np', 356250], ['ins.2026-11', 432510]]); assert.match(own[0].say, /본인의 보험료로 보이는 100,000원/);
  // 11월 급여를 한 분도 안 적으셨으면 통장 줄 그대로 두고, 아직 못 찾은 10월 보험료로 보지 않는다. 적으시면 그때 11월의 것이 된다
  const oct = ['s1', 's2'].map(id => row(id, id === 's1' ? '김가상' : '이가명', '2026-10', '2026-11-10')); assert.deepEqual([fees(oct, [all]), fees([...oct, nov], [all])], [[], [['ins.2026-11.nphieiwc', 788760, 1031680]]]);
  // 솔리오가 요율을 모르는 앞의 달은 건드리지 않는다
  assert.deepEqual(fees([nov], [bank('b1', '2026-05-11', '국민연금', 100000)]), []);
});
test('급여를 아직 안 보내신 분의 보험료는 직원 수를 적으신 대로 세어, 화면의 고지서와 비용이 1원도 어긋나지 않는다', async () => {
  // 2026년 12월 25일은 금요일이다. 일하신 시간을 적으신 달이면, 다섯 명부터는 그 시간에 쉬신 날의 급여를 더하므로 보험료가 달라진다
  const bills = []; for (const on of [true, false, undefined]) {
    const x = mock('2027-01-08'); if (on !== undefined) await good(x, 'crew', {on}); const a = await good(x, 'staff', {...MONTHLY, from: '2026-12'}); const b = await good(x, 'staff', {...HOURLY, days: '수목금', mins: '8시간', from: '2026-12'}), id = b.id + '.2026-12'; await good(x, 'draft', {id, k: 'work', v: '60시간'}); await good(x, 'keep', {id}); await good(x, 'sent', {id: a.id + '.2026-12', date: '2027-01-08'});
    const bill = at((await x.wage()).insured, '2026-12'), g = bill.staff + bill.shop, {cuts} = x.things('month').find(r => r.sent).slip; bills.push(g); x.raws = frozen([bank('b1', '2027-01-11', '4대보험', g)]); x.to('2027-01-12');
    const [fee, ...more] = x.spends().filter(r => r.cat === '보험'); assert.deepEqual([fee.g, fee.got, more.length], [g - cuts.np - cuts.hi - cuts.lc - cuts.ei, g, 0], String(on)); assert.doesNotMatch(fee.say, /본인의 보험료/);
    // 그분의 지원금은 다음 달 고지서에서 빠진다. 이것도 적으신 시간과 직원 수로 센다. 크게 세면 고지서가 작아 보여, 남는 돈이 비용이 아닌 사장님 본인의 국민연금으로 빠진다
    await good(x, 'staff', {...HOURLY, days: '수목금', mins: '8시간', from: '2026-12', id: b.id, aided: '2026-12'}); x.to('2027-02-05'); await good(x, 'sent', {id: a.id + '.2027-01', date: '2027-02-05'}); const jan = at((await x.wage()).insured, '2027-01'), more1 = jan.staff + jan.shop, held = x.things('month').find(r => r.m === '2027-01').slip.cuts; assert.ok(jan.less > 0); x.raws = frozen([...x.raws, bank('b2', '2027-02-10', '4대보험', more1)]); x.to('2027-02-12');
    const next = x.spends().find(r => r.id.startsWith('ins.2027-01')); assert.deepEqual([next.g, next.got], [more1 - held.np - held.hi - held.lc - held.ei, more1], String(on)); assert.doesNotMatch(next.say, /본인의 보험료/);
  }
  assert.ok(bills[0] > bills[1] && bills[2] === bills[0], bills.join());
});
test('통장의 보험 이름을 알아보고, 공단이 같아도 보험마다 따로 맞춘다', () => {
  const all = 'np,hi,ei,wc'; for (const [text, ks] of [['국민연금', 'np'], ['국민연금공단', 'np'], ['국민건강보험공단 국민연금', 'np'], ['국민건강보험', 'hi'], ['국민건강보험공단', 'hi'], ['건강보험료 장기요양', 'hi'], ['건보공단', 'hi'], ['건강보험공단 고용보험', 'ei'], ['근로복지공단 고용보험', 'ei'], ['근로복지공단 산재보험', 'wc'], ['근로복지공단', 'ei,wc'], ['고용산재보험료', 'ei,wc'], ['국민연금 건강보험', 'np,hi'], ['4대보험통합', all], ['사회보험료', all], ['통합징수 국민연금', all], ['가상생명 건강보험', ''], ['한빛화재 산재', ''], ['한빛상사', '']]) assert.equal((W.levyOf(text) || []).join(), ks, text);
  // 고용보험 51,250원과 산재보험 23,750원이 같은 공단에서 따로 나가도 사장님 몫은 28,750원과 23,750원이다
  assert.deepEqual(spent([bank('b1', '2026-12-10', '근로복지공단 고용보험', 51250), bank('b2', '2026-12-10', '근로복지공단 산재보험', 23750)]).slice(1).map(r => [r.id, r.g, r.got]), [['ins.2026-11.ei', 28750, 51250], ['ins.2026-11.wc', 23750, 23750]]);
  // 급여로 쓴 줄을 보험료로 다시 쓰지 않는다
  const l = spent([bank('b1', '2026-12-10', '급여 4대보험', 2217920)]); assert.deepEqual(l.map(r => [r.g, r.got]), [[2500000, 2217920]]);
});
test('냈다고만 적은 달은 계산한 사장님 몫을 적고, 통장에서 찾은 보험과 두 번 세지 않는다', () => {
  const ins = [{id: '2026-11', at: '2026-12-10', rows: [['np', 118750, 118750], ['hi', 101670, 101670], ['ei', 22500, 28750], ['wc', 0, 23750]]}], sum = l => l.slice(1).reduce((n, r) => n + r.g, 0);
  assert.equal(sum(spent([], {ins})), 272920); const some = spent([bank('b1', '2026-12-10', '국민연금', 237500)], {ins}); assert.equal(sum(some), 272920); assert.deepEqual(some.slice(1).map(r => [r.id, r.g, r.got]), [['ins.2026-11.np', 118750, 237500], ['ins.2026-11', 154170, undefined]]);
  assert.equal(sum(spent([bank('b1', '2026-12-10', '4대보험통합', 515840)], {ins})), 272920);
  // 급여를 아직 안 적으신 달도 냈다고 적은 금액으로 통장과 맞춘다. 직원 몫을 뺄 급여가 장부에 없으니 515,840원 모두가 비용이고, 급여를 적으시면 직원 몫이 빠진다
  const only = part.spends({ins}, [bank('b1', '2026-12-10', '4대보험통합', 515840)]); assert.deepEqual(only.map(r => r.g), [515840]); assert.deepEqual(part.spends({ins}, []).map(r => [r.g, r.say]), [[515840, '솔리오가 계산한 금액이라 고지서와 조금 다를 수 있습니다.']]);
  // 냈다고 적으신 뒤에 한 분의 급여를 더 적으셨으면 두 분의 몫으로 맞춘다. 두 분의 보험료 1,031,680원 가운데 사장님 몫은 545,840원이다
  const two = part.spends({ins, month: [SENT.month[0], {...SENT.month[0], id: 's2.2026-11', who: 's2', name: '이가명'}]}, [bank('b1', '2026-12-10', '4대보험통합', 1031680)]); assert.deepEqual(two.slice(2).map(r => r.g), [545840]);
});
test('늦게 내신 보험료는 밀린 달의 것으로 보고, 다음 달 기한은 그대로 알린다', async t => {
  const rent = ['2026-10-05', '2026-10-15', '2026-11-04', '2026-11-16', '2026-12-04', '2026-12-16'].map((d, i) => bank('r' + i, d, '임대료', 700000)), four = (id, d) => bank(id, d, '4대사회보험료', 515840), at2 = async (raws, day, said, more) => { const x = mock('2026-10-20'); await good(x, 'staff', {...MONTHLY, from: '2026-10'}); if (more) await good(x, 'staff', {...MONTHLY, name: '이가명', ...more}); if (said) { x.to(said); await good(x, 'insured', {month: '2026-11'}); } x.raws = frozen([...raws].sort((p, q) => (p.date < q.date ? -1 : 1))); x.to(day); return Object.fromEntries((await x.wage()).insured.filter(v => !v.before).map(v => [v.month.slice(5), v.paid ? (v.paid.bank ? v.paid.at : '적음') : (v.now ? '알림' : '') + (v.unseen ? ' 안 보임' : '')])); };
  // 12월 10일까지인 11월분을 그날부터 월말까지 언제 내셔도 11월분이고, 1월 11일까지인 12월분은 때가 되면 선다
  for (const d of ['2026-12-10', '2026-12-19', '2026-12-20', '2026-12-28']) assert.deepEqual(await at2([...rent, four('a', '2026-11-10'), four('b', d)], '2027-01-05'), {'10': '2026-11-10', '11': d, '12': '알림', '01': ''}, d);
  // 밀린 달과 이번 달을 함께 내셨으면 둘 다 낸 것이고, 그달 안에 일찍 내시는 가게는 늘 그달분이다
  assert.deepEqual(await at2([...rent, four('a', '2026-11-10'), four('b', '2026-12-28'), four('c', '2026-12-28')], '2027-01-05'), {'10': '2026-11-10', '11': '2026-12-28', '12': '2026-12-28', '01': ''}); assert.deepEqual(await at2([...rent, four('a', '2026-10-27'), four('b', '2026-11-25'), four('c', '2026-12-28')], '2027-01-05'), {'10': '2026-10-27', '11': '2026-11-25', '12': '2026-12-28', '01': ''});
  // 10월분이 통장에 없어도 제날에 나간 것은 11월분이다. 12월에 한 분이 더 오셔서 12월분이 1,031,680원이면, 그 금액이 나간 것은 밀린 11월분이 아니라 12월분이다
  assert.deepEqual(await at2([...rent, four('b', '2026-12-10')], '2027-01-05'), {'10': '알림 안 보임', '11': '2026-12-10', '12': '알림', '01': ''}); assert.deepEqual(await at2([...rent, four('a', '2026-11-10'), {...four('b', '2026-12-28'), g: 1031680}], '2027-01-05', '', {start: '2026-12-01', from: '2026-12'}), {'10': '2026-11-10', '11': '알림', '12': '2026-12-28', '01': ''});
  // 11월분을 카드로 내고 일찍 적어 두셨으면, 월말에 나간 것은 12월분을 미리 내신 것이다
  assert.deepEqual(await at2([...rent, four('a', '2026-11-10'), four('b', '2026-12-28')], '2027-01-05', '2026-12-08'), {'10': '2026-11-10', '11': '적음', '12': '2026-12-28', '01': ''});
  // 11월분은 아직 안 내고 12월분만 1월 25일에 내신 뒤 냈다고 적으셨다. 그 줄은 밀린 11월분이 아니라 12월분이다. 한 번 낸 돈이 두 달의 비용이 되지 않는다
  const rows = [['np', 118750, 118750], ['hi', 101670, 101670], ['ei', 22500, 28750], ['wc', 0, 23750]], two = {month: [SENT.month[0], {...SENT.month[0], id: 's1.2026-12', m: '2026-12', sent: '2027-01-08', slip: {...SLIP, month: '2026-12'}}]}, fees = (raws, ...ins) => part.spends({...two, ins}, frozen(raws)).filter(r => r.cat === '보험').map(r => [r.id.slice(4, 11), r.g, r.got]), said = at => ({id: '2026-12', at, rows}), open = [...rent, ...['2027-01-04', '2027-01-18'].map((d, i) => bank('s' + i, d, '임대료', 700000))];
  assert.deepEqual(fees([...open, four('b', '2027-01-25')], said('2027-01-25')), [['2026-12', 272920, 515840]]); assert.deepEqual(fees([...open, four('b', '2027-01-25')]), [['2026-11', 272920, 515840]], '적지 않으셨으면 밀린 11월분부터다');
  // 11월분을 12월 28일에 늦게 내신 분이 12월분을 제때 내고 적으셨다. 그 돈이 아직 통장 자료에 없어도 11월분이 다시 밀리지 않는다
  assert.deepEqual(fees([...open, four('b', '2026-12-28')], said('2027-01-08')), [['2026-11', 272920, 515840], ['2026-12', 272920, undefined]]);
  // 기한 무렵의 통장 자료가 없으면 그달을 안 내셨다고 볼 수 없어 그달분으로 본다. 그 무렵에 냈다고 적으셨으면 그때 나간 것이다
  const late = [bank('r9', '2026-12-16', '임대료', 700000), four('b', '2026-12-22')]; assert.equal((await at2(late, '2027-01-05'))['12'], '2026-12-22'); assert.deepEqual(await at2(late, '2027-01-05', '2026-12-22'), {'10': '알림', '11': '적음', '12': '알림', '01': ''});
});
test('냈다고 적으신 보험료: 기한 뒤에 적으시면 기한에 내신 비용이고, 직원을 지우시면 그분의 몫이 빠진다', async t => {
  const rows = [['np', 118750, 118750], ['hi', 101670, 101670], ['ei', 22500, 28750], ['wc', 0, 23750]]; assert.deepEqual(['2026-12-08', '2026-12-15', '2027-02-03'].map(d => one(part.spends({ins: [{id: '2026-11', at: d, rows}]}, [])).date), ['2026-12-08', '2026-12-10', '2026-12-10'], '해를 넘겨 적으셔도 그해의 비용이다');
  const x = mock('2026-10-20'), a = await good(x, 'staff', {...MONTHLY, from: '2026-10'}), b = await good(x, 'staff', {...MONTHLY, name: '이가명', from: '2026-10'}), fees = () => x.spends().map(r => [r.id, r.g]).sort((p, q) => (p[0] < q[0] ? -1 : 1)), each = g => [['ins.2026-10', g], ['ins.2026-11', g]]; x.to('2026-12-15'); await good(x, 'insuredAll', {to: '2026-11'}); assert.deepEqual(fees(), each(1031680));
  const first = await good(x, 'remove', {id: a.id}); assert.deepEqual(fees(), each(515840)); const last = await good(x, 'remove', {id: b.id}); assert.deepEqual([fees(), (await x.wage()).insured], [[], []]); await x.undo(last); assert.deepEqual(fees(), each(515840)); await x.undo(first); assert.deepEqual(fees(), each(1031680));
  // 하루 일당도 같다. 보내지 않은 것으로 고치고 지우시면, 그달에 남는 분이 없으니 냈다고 적으신 것도 거둔다
  const y = mock('2026-12-08'), day = await good(y, 'daily', {name: '한일용', pay: 120000, n: 1, last: '2026-12-07', mins: '8시간'}); await good(y, 'sent', {id: day.id, date: '2026-12-08'}); y.to('2027-01-08'); await good(y, 'insured', {month: '2026-12'}); await good(y, 'back', {id: day.id}); assert.equal(y.spends().length, 1); const gone = await good(y, 'drop', {id: day.id}); assert.deepEqual(y.spends(), []); await y.undo(gone); assert.equal(y.spends().length, 1);
  // 빠지는 것은 냈다고 적으실 때 그 금액에 들어 있던 몫이다. 그 뒤에 월급을 고치셨거나 처음부터 들어 있지 않던 분이어도, 남은 분의 515,840원은 그대로이고 다시 알리지 않는다
  const B = {...MONTHLY, name: '이가명', pay: 2300000}, gone2 = async (later, work) => { const x = mock('2026-12-01'); await good(x, 'staff', MONTHLY); let id = later ? '' : (await good(x, 'staff', B)).id; x.to('2026-12-08'); await good(x, 'insured', {month: '2026-11'}); id ||= (await good(x, 'staff', B)).id; for (const [what, v] of work(id)) await good(x, what, v); await good(x, 'remove', {id}); const q = at((await x.wage()).insured, '2026-11'); return [x.spends().map(r => r.g), q.paid.at, !!q.now]; };
  for (const [name, later, work] of [['그대로', false, () => []], ['냈다고 적으신 뒤에 적은 분', true, () => []], ['월급을 올린 분', false, id => [['staff', {...B, id, pay: 3000000}]]], ['시간을 줄인 분', false, id => [['staff', {...B, id, mins: '4시간', pay: 1300000}]]], ['그달을 넘긴 분', false, id => [['off', {id: id + '.2026-11'}]]]]) assert.deepEqual(await gone2(later, work), [[515840], '2026-12-08', false], name);
  // 지우지 않고 그달에 안 계신 것으로 고치셔도 같다. 한 분도 남지 않은 달의 보험료는 장부에 없다
  const left = async (two, work) => { const x = mock('2026-10-20'), {id} = await good(x, 'staff', {...MONTHLY, from: '2026-10'}); if (two) await good(x, 'staff', {...MONTHLY, name: '이가명', from: '2026-10'}); x.to('2026-12-15'); await good(x, 'insuredAll', {to: '2026-11'}); for (const [what, v] of work(id)) await good(x, what, v); return Object.fromEntries(x.spends().map(r => [r.id.slice(4), r.g])); }, off = (...l) => id => l.map(m => ['off', {id: id + '.' + m}]), fix = more => id => [['staff', {...MONTHLY, id, ...more}]];
  // 보내지 않은 것으로 고친 뒤 일한 날을 다른 달로 고치신 일당도 그달에는 없다. 하루 150,000원의 보험료는 고용보험 1,350 + 1,720원과 산재보험 1,420원, 모두 4,490원이다
  const z = mock('2026-12-08'); await good(z, 'staff', MONTHLY); const j = {name: '한일용', pay: 150000, n: 1, last: '2026-11-20', mins: '8시간'}, {id: moved} = await good(z, 'daily', j); await good(z, 'sent', {id: moved, date: '2026-12-08'}); await good(z, 'insured', {month: '2026-11'}); await good(z, 'back', {id: moved}); const nov = () => z.spends().filter(r => r.id === 'ins.2026-11').map(r => r.g); assert.deepEqual(nov(), [520330]); const shift = await good(z, 'daily', {...j, id: moved, last: '2026-12-05'}); assert.deepEqual(nov(), [515840]); await z.undo(shift); assert.deepEqual(nov(), [520330]);
  assert.deepEqual([await left(false, off('2026-10', '2026-11')), await left(false, fix({start: '2026-12-01'})), await left(false, fix({end: '2026-10-31'}))], [{}, {}, {'2026-10': 515840}]); assert.deepEqual([await left(true, off('2026-11')), await left(true, fix({start: '2026-12-01'}))], [{'2026-10': 1031680, '2026-11': 515840}, {'2026-10': 515840, '2026-11': 515840}]);
});
test('직원을 적지 않으셨는데 통장에서 급여가 나갔으면 한 번 여쭌다', async t => {
  const x = mock('2026-12-08'); x.raws = frozen([bank('b1', '2026-12-05', '12월급여', 900000), bank('b2', '2026-12-06', '알바몬', 100000), bank('b3', '2026-08-01', '급여', 700000)]); x.to('2026-12-08'); assert.deepEqual((await x.wage()).hint, {n: 1, name: '12월급여', date: '2026-12-05', g: 900000}); await good(x, 'staff', MONTHLY); assert.equal((await x.wage()).hint, undefined);
});
test('통장에서 급여로 보이는 이체가 나갔으면 보냈는지 여쭙고, 보험료가 다 나갔으면 낸 것으로 본다', async t => {
  const x = mock('2026-12-01'); await good(x, 'staff', MONTHLY); x.raws = frozen([bank('b1', '2026-12-10', '김가상', 2217920), bank('b2', '2026-12-10', '사회보험료', 515840)]); x.to('2026-12-11');
  let w = await x.wage(), p = one(w.pays); assert.deepEqual(p.saw, {date: '2026-12-10', g: 2217920}); assert.deepEqual(at(w.insured, '2026-11').paid, {at: '2026-12-10', bank: true}, '급여를 보냈다고 적으시기 전에도 약속한 금액의 보험료가 다 나갔으면 낸 것이다'); await good(x, 'sent', {id: p.id, date: '2026-12-10'}); w = await x.wage(); assert.equal(w.slips[0].bank, true); assert.deepEqual(at(w.insured, '2026-11').paid, {at: '2026-12-10', bank: true});
  // 반만 나갔으면 아직 낼 것이 남았고, 나머지가 나가면 낸 것이다
  x.raws = frozen([bank('b2', '2026-12-09', '사회보험료', 257920)]); x.to('2026-12-11'); assert.equal(at((await x.wage()).insured, '2026-11').now, true); x.raws = frozen([bank('b2', '2026-12-09', '사회보험료', 257920), bank('b3', '2026-12-10', '사회보험료', 257920)]); x.to('2026-12-12'); assert.deepEqual(at((await x.wage()).insured, '2026-11').paid, {at: '2026-12-10', bank: true});
});
test('통장의 급여 한 줄을 두 분에게 이미 나간 돈이라고 하지 않고, 이미 나간 분은 다음 월급날을 말한다', async t => {
  const x = mock('2026-12-01'); await good(x, 'staff', MONTHLY); await good(x, 'staff', {...MONTHLY, name: '이가명'}); x.raws = frozen([bank('b1', '2026-12-10', '급여', 2217920)]); x.to('2026-12-11'); assert.equal((await x.wage()).pays.filter(p => p.saw).length, 1);
  // 한 분께만 보내고 적으셨다. 통장의 그 줄은 적으신 급여의 것이고, 아직 안 보내신 분의 급여를 나갔다고 하지 않는다. 누구를 먼저 적으셨든 같고, 5일 치를 6일에 드리고 6일에 또 오신 하루 일당도 같다
  const seen = s => [s.slips.map(v => v.bank), s.pays.map(p => p.saw)]; for (const [a, b] of [['s1', 's2'], ['s2', 's1']]) for (const word of ['급여', '모바일이체']) assert.deepEqual(seen(snapOf('2026-12-11', {staff: [...staffOf(a, '2026-12-01', {name: '김가상'}), ...staffOf(b, '2026-12-01', {name: '이가명'})], month: [{...SENT.month[0], id: a + '.2026-11', who: a}]}, [bank('b1', '2026-12-10', word, 2217920)])), [[true], [undefined]], `${a} ${word}`);
  for (const word of ['한일용', '일당', '모바일이체']) { const y = mock('2026-12-06'), work = last => good(y, 'daily', {name: '한일용', pay: 120000, n: 1, last, mins: '8시간'}), {id} = await work('2026-12-05'); await good(y, 'sent', {id, date: '2026-12-06'}); y.to('2026-12-07'); await work('2026-12-06'); y.raws = frozen([bank('b1', '2026-12-06', word, 118920)]); y.to('2026-12-07'); assert.deepEqual(seen(await y.wage()), [[true], [undefined]], word); }
  // 적으신 분은 이가명님(2,226,580원)이고, 통장의 줄은 아직 안 적으신 김가상님의 2,217,920원과 꼭 같다. 한쪽에서만 그 줄로 나갔다고 말한다
  const rich = staffOf('이가명', '2026-12-01', {terms: [{...staffOf('이가명')[0].terms[0], pay: 2510000}]}), told = g => { const s = snapOf('2026-12-15', {staff: [...staffOf('김가상', '2026-12-01'), ...rich], month: [{id: '이가명.2026-11', who: '이가명', name: '이가명', m: '2026-11', sent: '2026-12-10', slip: C.slip(C.personAt(rich[0], '2026-11'), '2026-11')}]}, [bank('b1', '2026-12-10', '급여', g)]); return [s.slips.filter(v => v.bank), s.pays.filter(p => p.saw)].map(l => l.map(v => v.name)); };
  assert.deepEqual([told(2217920), told(2226580)], [[[], ['김가상']], [['이가명'], []]]);
  // 김가상님의 급여는 나갔고 「보냈어요」만 안 누르셨다. 밀린 분은 이가명님뿐이다
  x.raws = frozen([bank('b1', '2026-12-10', '김가상', 2217920)]); x.to('2026-12-14'); const w = await x.wage(); assert.deepEqual([w.pays.map(p => [p.name, p.saw?.date]), w.staff.map(p => [p.name, p.next, p.open]), w.ahead.filter(p => p.month === '2026-11').map(p => p.name)], [[['김가상', '2026-12-10'], ['이가명', undefined]], [['김가상', '2027-01-10', '2026-11'], ['이가명', '2026-12-10', '2026-11']], ['이가명']]);
});

test('받는 칸과 동작의 이름이 같고, 적은 것은 이 갈래의 것만이다', () => {
  assert.equal(part.key, 'wage'); assert.deepEqual(Object.keys(part), ['key', 'takes', 'acts', 'spends', 'snap']); assert.deepEqual(Object.keys(part.takes).sort(), Object.keys(part.acts({bad: Error})).sort());
  // 주민등록번호와 생년월일은 받는 칸이 없다
  assert.deepEqual(Object.keys(part.takes.staff).sort(), ['age', 'aided', 'base', 'days', 'end', 'family', 'from', 'id', 'kids', 'kind', 'lag', 'meal', 'mins', 'name', 'on', 'pay', 'payday', 'start']);
});
test('진짜 장부에서: 급여 이체와 보험료를 두 번 세지 않고, 되돌리기와 다시 켜기를 견딘다', async t => {
  const F = require('./helpers/solio-tax-files.cjs'), x = seat(t, '2026-12-01'), {id} = await good(x, 'staff', MONTHLY), rows = async () => (await x.tax.ledger({})).rows, sum = async () => (await rows()).filter(r => r.io === 'out').reduce((n, r) => n + r.g, 0);
  x.to('2026-12-11'); await x.tax.act({do: 'drop', paths: [x.put('통장.csv', F.csv(F.bank([['2026-12-10 09:00', '김가상', 2217920, 0, 9000000], ['2026-12-10 10:00', '사회보험료', 515840, 0, 8000000], ['2026-12-10 11:00', '한빛상사', 330000, 0, 7000000]])))]});
  assert.deepEqual((await x.wage()).pays[0].saw, {date: '2026-12-10', g: 2217920}); const sent = await good(x, 'sent', {id: id + '.2026-11', date: '2026-12-10'}), list = await rows();
  assert.equal(list.length, 3); assert.deepEqual(list.map(r => [r.part || '', r.cat, r.g, r.got ?? 0]).sort(), [['wage', '급여', 2500000, 2217920], ['wage', '보험', 272920, 515840], [list.find(r => !r.part).part || '', list.find(r => !r.part).cat, 330000, list.find(r => !r.part).got ?? 0]].sort()); assert.equal(await sum(), 2500000 + 272920 + 330000);
  x.again(); assert.equal(await sum(), 3102920); assert.deepEqual(at((await x.wage()).insured, '2026-11').paid, {at: '2026-12-10', bank: true}); assert.ok(sent.undo);
  const y = seat(t); await y.tax.act({do: 'drop', paths: [y.put('통장.csv', F.csv(F.bank([['2026-12-05 09:00', '12월급여', 900000, 0, 9000000]])))]}); const {hint} = await y.wage(); assert.deepEqual([hint.n, hint.g, hint.date], [1, 900000, '2026-12-05']);
});
test('진짜 장부에서: 여드레 뒤에 적으신 급여와 한 번에 보내신 일당도 드린 돈만큼만 비용이다', async t => {
  const F = require('./helpers/solio-tax-files.cjs'), x = seat(t, '2026-12-01'), {id} = await good(x, 'staff', MONTHLY), days = []; x.to('2026-12-20'); for (const last of ['2026-12-05', '2026-12-12', '2026-12-19']) days.push((await good(x, 'daily', {name: '한일용', pay: 180000, n: 1, last, mins: '8시간'})).id);
  await good(x, 'sent', {id: id + '.2026-11', date: '2026-12-18'}); await x.tax.act({do: 'drop', paths: [x.put('통장.csv', F.csv(F.bank([['2026-12-10 09:00', '김가상', 2217920, 0, 9000000], ['2026-12-20 09:00', '한일용', 532470, 0, 8000000]])))]}); for (const id of days) await good(x, 'sent', {id, date: '2026-12-20'});
  const cost = async o => { const l = (await o.tax.ledger({})).rows.filter(r => r.io === 'out'); return [l.length, l.reduce((n, r) => n + r.g, 0)]; }; assert.deepEqual(await cost(x), [4, 2500000 + 540000]);
  // 통장에 「알바비」라고만 찍힌 일당 다섯 번을 월말에 몰아 적으셔도, 비용은 드린 600,000원이다
  const y = seat(t, '2026-12-31'), five = ['01', '06', '11', '16', '21'].map(d => '2026-12-' + d); for (const last of five) { const {id} = await good(y, 'daily', {name: '한일용', pay: 120000, n: 1, last, mins: '8시간'}); await good(y, 'sent', {id, date: '2026-12-31'}); }
  await y.tax.act({do: 'drop', paths: [y.put('통장.csv', F.csv(F.bank(five.map((d, i) => [d + ' 18:00', '알바비', 118920, 0, 9000000 - i * 118920]))))]}); assert.deepEqual(await cost(y), [5, 600000]);
  // 두 분의 월급을 저마다 만 원 단위로 맞춰 한 번에 보내셔도 비용은 드린 5,000,000원이다
  const z = seat(t, '2026-12-01'); for (const name of ['김가상', '이가명']) await good(z, 'staff', {...MONTHLY, name}); z.to('2026-12-10'); for (const p of (await z.wage()).pays) await good(z, 'sent', {id: p.id, date: '2026-12-10'});
  await z.tax.act({do: 'drop', paths: [z.put('통장.csv', F.csv(F.bank([['2026-12-10 09:00', '급여', 4440000, 0, 9000000]])))]}); assert.deepEqual(await cost(z), [2, 5000000]);
});
