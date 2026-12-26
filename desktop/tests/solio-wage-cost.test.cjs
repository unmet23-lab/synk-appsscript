'use strict';
// 솔리오 직원 급여와 4대보험의 비용(2026-12-26). 직원이 들고 나고, 지원을 켜고 끄고, 보험료를 한 번에나 나눠 내고, 한 분의 급여를 어느 달부터 보내지 않는 일을 씨앗대로 섞는다.
// 어떤 순서로도 비용의 합은 통장에서 나간 돈에 급여에서 뗀 세금을 더한 것과 1원도 다르지 않아야 한다. 이름과 금액은 모두 지어낸 값이다.
const test = require('node:test');
const assert = require('node:assert/strict');
const D = require('../src/solio-tax-days.cjs'), {part} = require('../src/solio-wage.cjs'), {open} = require('../src/solio-tax-domain.cjs'), {booksOf} = require('../src/solio-income-books.cjs');

const NAME = {np: '국민연금', hi: '건강보험', ei: '고용보험', wc: '산재보험'}, sum = (l, f) => l.reduce((n, v) => n + f(v), 0), month = d => d.slice(0, 7);
/* 되풀이되는 주사위. 같은 씨앗이면 늘 같은 가게다 */
const diceOf = s => () => ((s = Math.imul(s ^ (s >>> 15), 2246822507) + 0x9e3779b9 | 0), ((s ^ (s >>> 13)) >>> 0) / 4294967296);
/* 장부를 메모리에 두고 진짜 본체의 동작을 부른다. 받아 주지 않는 것(지난 달의 지원처럼)은 조용히 넘긴다 */
function shopAt(day) {
  const T = {staff: new Map(), month: new Map(), day: new Map(), told: new Map()}, set = {}, held = {}; let today = day;
  const things = () => Object.fromEntries(Object.entries(T).map(([k, m]) => [k, [...m].map(([id, v]) => ({...structuredClone(v), id}))])), book = () => ({today, things: things(), set, data: {read: [], raws: [], prefs: {}}, parts: {}}), undo = () => {};
  const put = (a, kind, id, v) => { if (v) { const {id: _, ...rest} = v; T[kind].set(id, structuredClone(rest)); } else T[kind].delete(id); return undo; }, mark = (a, k, v) => { set[k] = v; return undo; };
  const acts = part.acts({bad: m => Object.assign(new Error(m), {soft: true}), today: () => today, hold: () => held, book, put, set: mark, many: (a, make) => { make({put: (...v) => put(a, ...v), set: (...v) => mark(a, ...v)}); return undo; }, web: () => () => ({opened: true})});
  return {T, set, things, get today() { return today; }, to: d => { today = d; }, snap: () => part.snap(book(), {hold: () => held}, 'a'), act: (n, v) => { try { return acts[n]('a', v); } catch (e) { if (!e.soft) throw e; return null; } }};
}
/* 다섯 달을 산다. 보험료는 모두 내고, 급여는 홀수 씨앗에서 한 분의 것을 어느 달부터 아직 보내지 않는다. 통장에서 나간 줄(raws)과 급여 밖에 낸 비용(paid), 보험료를 둘로 나눠 낸 횟수(cuts), 안 보낸 급여(late)를 돌려준다 */
function live(seed) {
  const r = diceOf(seed), pick = l => l[Math.floor(r() * l.length)], x = shopAt('2026-10-02'), raws = [], crew = [], bank = (date, name, g) => { raws.push({id: 'b' + raws.length, kind: 'bank', date, dir: 'out', g, name, memo: ''}); return g; }; let paid = 0, cuts = 0, slow = ''; const late = [];
  if (seed % 3) x.act('crew', {on: seed % 3 > 1});
  for (const name of ['김가상', '박알바', '이가명'].slice(0, pick([1, 2, 3]))) {
    const hour = r() < 0.35, f = {name, kind: hour ? 'hour' : 'month', pay: hour ? pick([10320, 13000]) : pick([2300000, 2600000, 1500000, 3100000]), days: hour ? pick(['토일', '월수금']) : '월화수목금', mins: hour ? '6시간' : '8시간', payday: 10, lag: true, age: '', start: pick(['2026-10-01', '2026-10-01', '2026-11-02', '2026-12-01'])};
    x.act('staff', f); const id = [...x.T.staff.keys()].at(-1); crew.push({id, f}); if (hour) x.act('long', {id, on: true});
  }
  for (let m = '2026-10'; m <= '2027-02'; m = D.monthShift(m, 1)) {
    const next = D.monthShift(m, 1); x.to(next + '-05');
    // 지원을 켜거나 끄고, 그만두신 날을 적는다. 마지막 급여를 보낸 뒤에 지원을 켜시면 따로 돌려 드릴 돈이 생긴다
    const aid = p => { const aided = pick(['', '2026-10', m, m]); if (x.act('staff', {...p.f, id: p.id, aided})) p.f.aided = aided; };
    for (const p of crew.filter(v => !v.f.end)) { aid(p); const end = p.f.start < m + '-05' && r() < 0.3 ? `${m}-${pick([10, 20, 28])}` : ''; if (end && x.act('staff', {...p.f, id: p.id, end})) p.f.end = end; }
    if (seed % 2 && !slow && m >= ['2026-11', '2026-12', '2027-01'][seed % 3]) { const all = crew.filter(v => v.f.start < next && !(v.f.end && v.f.end < m)); if (all.length > 1) slow = all[seed % all.length].id; }
    const open = x.snap().pays.find(p => p.who === slow && p.month <= m); if (open) { const id = `${slow}.${m}`; late.push(id); if (open.kind === 'hour') { x.act('draft', {id, k: 'work', v: '40시간'}); x.act('keep', {id}); } }
    for (let l; (l = x.snap().pays.filter(p => p.month <= m && p.who !== slow)).length;) for (const p of l) { if (!p.slip.g || r() < 0.05) x.act('off', {id: p.id}); else x.act('sent', {id: p.id, date: x.today}); }
    crew.filter(v => v.f.end).forEach(aid);
    for (const q of x.snap().report.owed) if (r() < 0.7) { x.act('repaid', {list: [q.id]}); paid += bank(x.today, q.name, q.back); }
    const bill = x.snap().insured.find(v => v.month === m), way = pick(['한 번에', '보험마다', '두 번에']), rows = (bill?.rows || []).filter(([, a, b]) => a + b > 0);
    // 그달 급여를 한 분도 안 보내셨으면 통장 줄을 그대로 둔다. 「국민연금」이라고만 적힌 줄은 사장님 본인의 것일 수 있어 비용이 아니다
    const own = !x.things().month.some(v => v.m === m && v.sent);
    if (way === '한 번에' && rows.length) paid += bank(next + '-10', '4대보험', sum(rows, ([, a, b]) => a + b));
    else for (const [k, a, b] of rows) { const g = a + b, first = way === '두 번에' && g > 20 ? Math.floor(g * pick([0.2, 0.5, 0.97])) : 0; if (first) { cuts++; bank(next + '-07', NAME[k], first); } bank(next + '-10', NAME[k], g - first); if (k !== 'np' || !own) paid += g; }
  }
  for (const {name, sent, slip} of x.things().month) if (sent && slip.send) bank(sent, name, slip.send);
  return {raws, paid, cuts, late, things: x.things(), set: x.set};
}

test('급여와 보험료의 비용: 어떤 순서로 적고 어떻게 나눠 내셔도 나간 돈에 뗀 세금을 더한 것과 같다', () => {
  // 고지서보다 많이 뗀 돈, 급여에 더하거나 따로 돌려 드린 돈, 적어 둔 지원금, 나눠 낸 돈의 끝수, 다른 보험의 사장님 몫에서 빼는 것을 하나씩 빠뜨려 보았을 때 저마다 두 곳 넘게 어긋난 씨앗들이다
  const seen = {back: 0, apart: 0, over: 0, end: 0, cuts: 0, late: 0};
  for (const seed of [2, 14, 16, 21, 25, 58, 62, 94, 96, 119]) {
    const {raws, paid, cuts, late, things, set} = live(seed), sent = things.month.filter(v => v.sent), lines = part.spends(things, raws, set), ledger = open({spends: lines.map(v => ({...v, part: 'wage'})), raws, kinds: 'simple'});
    const cost = sum(['2026', '2027'], y => booksOf({kinds: 'simple', book: ledger, entries: ledger.entries, today: '2027-12-31', shop: {}, data: {read: raws, files: []}}, y).now?.cost || 0), want = paid + sum(sent, ({slip: s}) => s.send - (s.lack || 0) + s.cuts.a + s.cuts.b);
    assert.equal(cost, want, `씨앗 ${seed}: 비용 ${cost}원, 나간 돈과 뗀 세금 ${want}원, 나눠 낸 것 ${cuts}번, 안 보낸 급여 ${late.join(' ') || '없음'}`); seen.cuts += cuts; seen.late += late.length;
    seen.back += sent.filter(v => v.slip.back).length; seen.apart += things.told.filter(v => v.id.startsWith('back.')).length; seen.over += lines.filter(v => v.id.startsWith('ins.') && !v.g).length; seen.end += things.staff.filter(v => v.end).length;
  }
  // 섞은 가게들이 볼 자리를 실제로 지났는지
  for (const [k, n] of Object.entries(seen)) assert.ok(n > 0, `${k}를 지나지 않았다`);
});
