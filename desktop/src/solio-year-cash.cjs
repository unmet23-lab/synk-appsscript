'use strict';
// 솔리오 장부의 통장 앞일(2026-12-24). 통장 파일에 적힌 마지막 잔액에서 시작해, 앞으로 석 달의 잔액을 날마다 센다. 파일도 시계도 건드리지 않는다.
//
// ── 무엇으로 세는가 ──
// 통장에서 실제로 오간 돈만 본다. 카드로 쓴 지출은 세지 않고 그것이 한꺼번에 빠지는 카드값만 센다. 그래서 같은 돈을 두 번 세지 않는다. 내 계좌끼리 옮긴 돈은 양쪽 파일이 다 있으면 뺀다
// 달마다 나가는 돈(monthlyOf)은 지난 석 달의 통장에서 찾는다. 세금은 낼 것의 목록(solio-year-dues.cjs)에서, 직원 급여는 급여 갈래(solio-year-crew.cjs)에서 오므로 통장에서 되풀이하지 않는다. 나머지 나간 돈은 30일씩 나눈 석 달의 가운데 값으로 날마다 고르게 뺀다
// 들어올 매출은 최근 30일과 지난 석 달 가운데 하루 평균이 적은 쪽으로 잡는다. 받기로 한 돈은 그날에 넣고, 평균에서 그만큼을 던다. 기한이 지난 받을 돈은 넣지 않는다
// 자료의 마지막 날은 파일을 받으신 뒤로도 남아 있었을 수 있다. 그날 오갈 돈이 통장에 보이지 않으면 다음 날 오가는 것으로 센다
//
// ── 언제 모자란다고 말하는가 ── 틀린 경고는 없느니만 못하다. 하나라도 어긋나면 「오늘」에 세우지 않고 보기에만 남긴다
// 1. 달마다 나가는 돈을 두 번은 본 통장이다(60일치). 한 번 본 것으로는 해마다 내는 보험료와 달마다 내는 보험료를 가르지 못한다
// 2. 마지막 거래가 두 주를 넘지 않았다. 그 사이에 월세나 급여가 한 번은 나갔을 수 있어 지금 잔액을 모른다. 이때는 앞일을 아예 말하지 않는다
// 3. 두 달 안의 일이다. 석 달째는 매출이 어떻게 될지 몰라 보기에서만 보인다
// 4. 모자라는 금액이 문턱보다 크다. 문턱은 10만 원과, 같은 방법으로 지난 30일을 세었을 때 실제 잔액보다 적게 본 금액 가운데 큰 쪽이다. 이 가게의 통장이 얼마나 고르지 않은지를 그 가게의 자료로 잰다. 자료가 90일이 안 되어 재지 못하면 한 달에 나가는 돈의 10%를 쓴다
// 5. 매출은 최근 30일과 지난 석 달 가운데 많은 쪽으로, 달마다 나가는 돈은 지난 세 번 가운데 적은 금액으로, 그 밖의 씀씀이는 석 달 가운데 가장 적은 달로, 세금은 지금까지 쌓인 만큼만 보아도 모자란다. 낮춰 잡은 탓에만 모자라는 것은 말하지 않는다. 이런 날이 여럿이면 첫날부터 이레 안에서 가장 모자라는 날을 말한다
// 6. 마이너스 통장이 아니다. 한도를 몰라 모자라는지 알 수 없다
// 앞날까지 지어낸 가게 700곳으로 재면, 모자란다고 말한 94번 가운데 87번은 두 달 안에 실제로 모자랐고 84번은 열흘 안에서 맞았다. 실제로 모자란 198곳 가운데 미리 말한 것은 87곳이다. 나머지는 보기에만 보인다(작은 판은 tests/solio-year-cash.test.cjs)
const {gap, shift, monthShift, monthEnd, nextOpen, index, sum} = require('./solio-tax-days.cjs');
const {placeKey, coOf, catOf, near, quiet, strip, told, undated, taxLine, billLine, INTEREST, LOAN} = require('./solio-tax-words.cjs');
const {halved, wordOf} = require('./solio-year-dues.cjs');
const {PAY, sift, crewOf} = require('./solio-year-crew.cjs');

/* fresh: 마지막 거래가 며칠 안이어야 하는가. least: 앞일을 말하는 데 드는 날수. twice, ahead, tested, won, share: 위의 1, 3, 4. busy: 요즘 쓰는 계좌로 볼 30일의 줄 수. rests: 이만큼 조용하면 쓰지 않는 계좌로 본다. hole: 자료가 비었다고 볼 날수 */
const LIMITS = Object.freeze({fresh: 14, least: 28, twice: 60, ahead: 60, tested: 90, won: 100000, share: .1, busy: 4, rests: 60, hole: 20});
const signed = r => (r.dir === 'in' ? r.g : -r.g), known = r => Number.isFinite(r.left), named = acct => /^\d+$/.test(acct || '');
const median = l => { const s = [...l].sort((a, b) => a - b), n = s.length; return !n ? 0 : n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2; };
const byDate = (a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0);

/* ── 계좌마다 마지막 잔액 ── */
/* 같은 계좌를 모양이 다른 두 파일로 받으면, 계좌번호가 적힌 쪽과 없는 쪽이 있어 장부가 다른 줄로 안다. 날짜와 금액, 남은 돈까지 같은 줄은 한 파일의 것만 남긴다. 계좌번호를 둘 다 알고 서로 다르면 우연히 같은 다른 계좌의 줄이라 모두 남긴다. 번호를 모르는 쪽의 줄이 더 많을 때만 그쪽을 남긴다.
   잔액이 적히지 않은 줄은, 잔액이 적힌 다른 파일에 같은 날 같은 금액의 줄이 있으면 하나에 하나씩 뺀다. 잔액 칸이 없는 파일을 넣으셨다가 잔액이 나오는 파일로 다시 받으신 것이다. 같은 계좌번호가 아니면 이름도 닿아야 한다.
   둘 다 시각이 적혀 있고 서로 다르면 다른 돈이다. 앞의 파일을 받으신 뒤에 나간 것일 수 있다 */
function onceOf(rows) {
  const kept = [...index(rows, r => (known(r) ? [r.date, r.dir, r.g, r.left].join('|') : r.id)).values()].flatMap(l => {
    if (l.length < 2) return l;
    const mine = l.filter(r => named(r.acct)), [[, rest] = ['', []]] = [...index(l.filter(r => !named(r.acct)), r => r.acct || '')].sort(([a, x], [b, y]) => y.length - x.length || (a < b ? -1 : 1));
    return rest.length > mine.length ? rest : mine;
  }), day = r => [r.date, r.dir, r.g].join('|'), full = index(kept.filter(known), day), met = new Set(), sameTime = (k, r) => !k.time || !r.time || k.time.slice(0, 5) === r.time.slice(0, 5);
  return kept.filter(r => {
    const pair = k => r.file + '|' + k.id, k = !known(r) && (full.get(day(r)) || []).find(k => k.file !== r.file && !met.has(pair(k)) && (named(k.acct) && named(r.acct) ? k.acct === r.acct : near(k.name, r.name)) && sameTime(k, r));
    if (k) met.add(pair(k)); return !k;
  });
}
/* 지난 차례로 세운다. 같은 날이면 시각으로, 시각이 없으면 파일에 적힌 차례로 본다. 은행마다 새것부터도 옛것부터도 적어서, 날짜와 잔액이 이어지는 쪽으로 그 파일의 방향을 안다 */
function inOrder(rows) {
  const before = r => r.left - signed(r), way = new Map([...index(rows, r => r.file)].map(([f, list]) => {
    const l = [...list].sort((a, b) => a.line - b.line); let n = 0;
    for (let i = 1; i < l.length; i++) { const a = l[i - 1], b = l[i]; n += Math.sign(gap(a.date, b.date)) || (known(a) && known(b) ? (before(b) === a.left) - (before(a) === b.left) : 0); }
    return [f, n < 0 ? -1 : 1];
  }));
  return [...rows].sort((a, b) => byDate(a, b) || (a.time && b.time && a.time !== b.time ? (a.time < b.time ? -1 : 1) : a.file === b.file ? (a.line - b.line) * way.get(a.file) : 0));
}
/* 하루의 줄을 잔액으로 잇는다. 줄마다 앞의 잔액과 뒤의 잔액을 알면 이어지는 것끼리 묶이고, 그 묶음에서 나가기만 하는 잔액이 첫 잔액(from), 들어오기만 하는 잔액이 마지막 잔액(to)이다. 그래서 같은 날의 차례를 몰라도 마지막 잔액을 안다.
   들어온 만큼 다시 나가 제자리로 돌아온 묶음은 둘 다 모른다(null) */
function links(day) {
  const up = new Map(), root = v => { let x = v; while (up.get(x) !== x) x = up.get(x); return x; }, before = r => r.left - signed(r);
  for (const r of day) { for (const v of [before(r), r.left]) if (!up.has(v)) up.set(v, v); up.set(root(before(r)), root(r.left)); }
  return [...index(day, r => root(r.left)).values()].map(rows => {
    const turn = new Map(); for (const r of rows) { turn.set(before(r), (turn.get(before(r)) || 0) - 1); turn.set(r.left, (turn.get(r.left) || 0) + 1); }
    const [from = null] = [...turn].find(([, n]) => n < 0) || [], [to = null] = [...turn].find(([, n]) => n > 0) || [];
    return {from, to, all: new Set(turn.keys()), rows};
  });
}
/* 계좌들. 계좌번호를 알면 번호로 가른다. 번호가 없는 파일은 같은 은행의 다른 계좌와 이름이 같아서, 같은 때에 따로 이어지는 잔액이 있으면 다른 계좌로 보고 차례로 이어지면 줄이 빠진 한 계좌로 본다.
   → [{acct, left: 마지막 잔액, at: 그 날짜, open: 첫 줄 앞의 잔액, from: 첫 날짜, days: [[날짜, 그날 마지막 잔액]], dates: 줄마다의 날짜}] */
function accountsOf(rows) {
  const at = new Map(rows.map((r, i) => [r, i])), chains = [], out = [];
  for (const [date, day] of index(rows.filter(known), r => r.date)) for (const [acct, list] of index(day, r => r.acct || '')) {
    for (const x of links(list).sort((a, b) => at.get(a.rows.at(-1)) - at.get(b.rows.at(-1)))) {
      const fits = s => (x.from === null ? x.all.has(s.left) : s.left === x.from), end = x.rows.at(-1);
      // 앞의 잔액에서 이어지면 같은 계좌다. 번호를 모르는 파일은 다른 모양으로 받은 같은 계좌일 수 있어 잔액으로 잇는다
      let s = chains.findLast(v => v.acct === acct && fits(v)) || (x.from ? chains.findLast(v => v.acct !== acct && !(named(acct) && named(v.acct)) && fits(v)) : null);
      const left = x.to ?? (s ? s.left : end.left);
      if (!s) chains.push(s = {acct, open: x.from ?? end.left - signed(end), from: date, days: [], dates: []});
      Object.assign(s, {left, at: date, end: at.get(end), ...(named(acct) ? {acct} : {})}); s.days.push([date, left]); s.dates.push(...x.rows.map(r => r.date));
    }
  }
  for (const s of chains) {
    const on = out.filter(v => v.acct === s.acct && (named(s.acct) || v.at <= s.from)).sort((a, b) => b.end - a.end)[0];
    if (!on) { out.push(s); continue; }
    on.days.push(...s.days); on.dates.push(...s.dates); if (s.end > on.end) Object.assign(on, {left: s.left, at: s.at, end: s.end});
  }
  for (const s of out) { s.days.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)); s.dates.sort(); }
  return out;
}
/* 그날 밤의 잔액을 모두 더한 것. 아직 줄이 없던 계좌는 첫 줄 앞의 잔액이다 */
const totalAt = (accounts, d) => sum(accounts, s => { const day = s.days.findLast(([x]) => x <= d); return day ? day[1] : s.open; });

/* ── 달마다 되풀이되는 돈 ── */
/* 달마다 나가는 것이 보통인 갈래. 이 밖의 것은 같은 금액이 한 달 사이로 두 번이거나, 한 달에 한 번씩 세 번은 나가야 달마다로 본다 */
const MONTHLY = new Set(['월세', '통신', '보험', '전기와 수도', '소프트웨어', '카드값', '이자', '대출', '급여']);
/* 어느 곳인가. 「신한카드12월분」의 12월은 이름이 아니다. 상대가 적히지 않은 줄은 메모까지 본다 */
const nameOf = r => strip(undated(r.name)) || strip(r.name) || r.name;
const placeOf = r => (r.cat === '카드값' ? '카드값 ' + coOf(r.name) : placeKey(undated(quiet(r) ? told(r) : r.name)));
/* 그 달의 그날. 쉬는 날이면 다음 평일에 나간다. 31은 말일이다 */
const ENDS = new Map(), endOf = m => { if (!ENDS.has(m)) ENDS.set(m, monthEnd(m)); return ENDS.get(m); }, dayIn = (month, n) => (n >= Number(endOf(month).slice(8)) ? endOf(month) : `${month}-${String(n).padStart(2, '0')}`), onDay = (month, n) => nextOpen(dayIn(month, n));
/* 늘 며칠에 나가는가. 지난 날짜들을 모두 맞히는 날을 찾고, 없으면 그 날짜들과 가장 가까운 날로 본다. 손으로 보내시는 돈은 쉬는 날에도 그날 나가고, 1일에 낼 것을 미리 내시면 앞 달의 말일에 나간다. 그래서 쉬는 날에 밀리지 않은 날과 앞뒤 달의 그날과도 견준다 */
function dayOf(dates) {
  const spots = dates.map(d => [d, d.slice(0, 7), monthShift(d.slice(0, 7), -1)]), fits = n => spots.every(([d, now, before]) => onDay(now, n) === d || onDay(before, n) === d);
  for (let n = 31; n > 0; n--) if (fits(n)) return n;
  const off = Array.from({length: 31}, (_, i) => sum(spots, ([d, now, before]) => Math.min(...[before, now, monthShift(now, 1)].flatMap(m => [dayIn(m, i + 1), onDay(m, i + 1)]).map(x => Math.abs(gap(x, d)))))), least = Math.min(...off), near = off.flatMap((n, i) => (n === least ? [i + 1] : []));
  return near[near.length >> 1];
}
/* rows: 한 방향의 줄(날짜순). end: 자료의 마지막 날, days: 그 줄들의 날수. → [{key, place, day, name, cat, dir, what, g, low, first, last, n, ids}]. g는 다음에 오갈 금액, low는 지난 세 번 가운데 적은 금액, first와 last는 처음과 마지막 날이다 */
function monthlyOf(rows, end, days) {
  const out = [], months = Math.max(1, days / 30);
  for (const [place, list] of index(rows, placeOf)) {
    // 한 날에 여러 번 나간 것은 하나로 본다. 달에 여러 번 오가는 곳은 달마다 나가는 돈이 아니라 그때그때 쓰는 돈이다
    const left = [...index(list, r => r.date)].map(([date, l]) => ({date, g: sum(l, r => r.g), rows: l})), often = left.length / months, sure = MONTHLY.has(list.at(-1).cat) && list[0].dir === 'out';
    // 하루 일당으로 적으신 돈은 언제 또 나갈지 모른다. 달에 한 번 모아 보내시는 것만 달마다의 돈이고, 나머지는 평소에 쓰는 돈이다
    if (often > 1.4 && list.every(r => r.kept && !r.steady && r.what === 'out')) continue;
    while (left.length && gap(left.at(-1).date, end) <= 40) {
      const run = [left.pop()];
      for (;;) {
        // 한 달 앞의 것. 날짜와 금액이 가까운 쪽을 고른다
        const now = run[0], far = e => Math.abs(gap(e.date, now.date) - 30.5) / 7 + Math.abs(e.g - now.g) / Math.max(e.g, now.g), was = left.filter(e => { const n = gap(e.date, now.date); return n >= 25 && n <= 37; }).sort((a, b) => far(a) - far(b))[0];
        if (!was) break; left.splice(left.indexOf(was), 1); run.unshift(was);
      }
      const last = run.at(-1), same = run.length > 1 && run.at(-2).g === last.g, r = last.rows.at(-1), three = run.slice(-3).map(e => e.g);
      if (!(same && often <= 3 || sure && often <= 4 && (run.length > 1 || days < LIMITS.twice) || run.length > 2 && often <= 1.4)) continue;
      const day = dayOf(run.map(e => e.date)); out.push({key: `${place}|${day}`, place, day, name: nameOf(r), cat: r.cat || '', dir: r.dir, what: r.what, g: same ? last.g : Math.round(median(three)), low: Math.min(...three), first: run[0].date, last: last.date, n: run.length, ids: run.flatMap(e => e.rows.map(v => v.id))});
    }
  }
  return out;
}
/* 다음에 오갈 날들. 이번 달 것이 이미 오갔으면 건너뛰고, 때가 되었는데 자료에 없으면 자료가 끝난 다음 날로 본다 */
function datesOf(s, end, until) {
  const out = [];
  for (let m = s.last.slice(0, 7), d; (d = onDay(m, s.day)) <= until; m = monthShift(m, 1)) if (gap(s.last, d) >= 20) out.push(d > end ? d : nextOpen(shift(end, 1)));
  return out;
}

/* ── 이 가게의 한 달 ── */
/* 자료로 달마다 오가는 돈(monthly), 그 밖에 하루에 쓰는 돈(rest), 하루에 들어오는 매출(sale)을 센다. sale: {low, high: 하루 평균의 적은 쪽과 많은 쪽, soft와 top: 그 가운데 카드 매출이 아닌 것, by: low가 며칠의 평균인가} */
function modelOf(rows, end, days) {
  const wide = Math.min(days, 100), mine = rows.filter(r => r.date > shift(end, -wide)), monthly = [mine.filter(r => ['out', 'ins', 'hold'].includes(r.what)), mine.filter(r => r.what === 'sale')].flatMap(l => monthlyOf(l, end, wide)), used = new Set(monthly.flatMap(s => s.ids));
  const free = mine.filter(r => !used.has(r.id)), one = Math.min(30, days), n = Math.max(1, Math.min(3, Math.floor(days / 30))), of = (l, k) => sum(l.filter(r => r.what === k), r => r.g);
  // 석 달이 다 있으면 가운데 값, 아니면 적은 달로 본다. 큰 물건을 한 번 산 달이 앞날의 씀씀이로 보이지 않는다
  const parts = Array.from({length: n}, (_, i) => { const l = free.filter(r => r.date > shift(end, -one * (i + 1)) && r.date <= shift(end, -one * i)); return Math.max(0, of(l, 'out') - of(l, 'back')) / one; });
  const per = d => { const l = free.filter(r => r.date > shift(end, -d)), soft = of(l, 'sale') / d; return {g: soft + of(l, 'card') / d, soft, days: d}; }, now = per(one), all = per(Math.min(90, days)), [low, high] = now.g <= all.g ? [now, all] : [all, now];
  return {monthly, rest: {low: Math.min(...parts), high: n === 3 ? median(parts) : Math.min(...parts)}, sale: {low: low.g, high: high.g, soft: low.soft, top: high.soft, by: low.days}};
}
/* 날마다 잔액을 센다. items: 날짜가 정해진 돈 [{type, date, g: 적게 본 쪽, top: 많게 본 쪽}]. 나갈 돈은 음수다. low와 high: 날마다 고르게 오가는 돈. top: 많게 볼 때 날마다 이체로 받는 매출. 받기로 한 돈(owed)도 그 매출의 일부라, 그날까지 쌓인 둘 가운데 큰 쪽만 센다. 달마다 들어오던 입금을 대신한 만큼(own)은 그 매출에 들어 있지 않아 따로 더한다. → [[날짜, 적게 본 잔액, 많게 본 잔액]] */
function walk({start, end, until, low, high = 0, top = 0, items}) {
  const by = index(items, x => x.date), out = []; let a = start, b = start, owed = 0, n = 0;
  for (let d = shift(end, 1); d <= until; d = shift(d, 1)) {
    const l = by.get(d) || [], due = sum(l.filter(x => x.type === 'owed'), x => x.g - (x.own || 0)); n++; owed += due;
    a += low + sum(l, x => x.g); b += high + sum(l, x => x.top ?? x.g) - due; out.push([d, Math.round(a), Math.round(b + Math.max(owed, top * n))]);
  }
  return out;
}
/* 무슨 돈인가. 통장에서 찾은 것은 그 갈래(cat)로, 적어 두신 것은 이름으로 안다. 대출의 이자와 원금은 한 갈래로 본다. 모르면 빈 글이다 */
const PAYROLL = new RegExp(PAY.source + '|상여'), kindOf = ({name, cat}) => { const c = cat && cat !== '그 밖에' ? cat : billLine({name}) ? '카드값' : INTEREST.test(name) || LOAN.test(name) ? '대출' : PAYROLL.test(name) ? '급여' : catOf(name); return c === '이자' ? '대출' : c; };
/* 물건을 사거나 고치는 돈의 이름인가: 「카메라 렌즈」, 「새 의자」, 「간판 교체」. 물건의 이름인지는 뒤에 「임대료」를 붙여 본다. 낱말표(solio-tax-words.cjs)가 「카메라 임대료」는 장비로, 「작업실 임대료」는 월세로 가른다. 낱말표가 모르는 흔한 물건은 BUYS에 적는다. 「김영기」는 사람 이름일 수 있어 「기」로 끝나는 세 글자는 거기 적은 것만 보고, 「SH공사」는 임대인일 수 있어 공사는 「바닥 공사」나 「전기공사」처럼 일의 이름일 때만 본다 */
const BUYS = /수리|설치|교체|시공|인테리어|(?:^|[^\p{L}]|전기|방수|바닥|철거|타일|배관|누수|보수|내부|외부|확장|복구)공사|구[입매]|간판|배너|도배|페인트|세탁기|건조기|청소기|진열[장대]|선반|커튼|블라인드|드론|재봉틀|삼각대|명함|유니폼|포장/u, goods = name => BUYS.test(name) || name.split(/[^\p{L}]+/u).some(w => w.length > 1 && !/^[가-힣]{2}기$/.test(w) && ['장비와 소품', '차량'].includes(catOf(w + ' 임대료')));
/* 매출 관리에 적어 두신 것과 통장에서 찾은 것이 같은 돈인가: 이름이 닿거나, 금액과 날이 거의 같다. 금액과 날만 같고 하나는 급여, 하나는 월세처럼 갈래가 다르면 다른 돈이다 */
const alike = (a, b) => Math.abs(a.g - b.g) <= b.g * .05 && Math.abs(a.day - b.day) <= 4, sameThing = (a, b) => { const x = kindOf(a), y = kindOf(b); return near(a.name, b.name) || alike(a, b) && (!x || !y || x === y); };
/* 여기서 더하신 달마다의 돈(v: {name, g, day, date})이 통장에서 찾은 것(s)과 같은 돈인가. 일부러 더하신 것이라 더 까다롭게 본다. 이름이 닿고 금액도 비슷하거나, 금액과 날이 거의 같으면서 같은 갈래(「월세」와 「만든빌딩」)일 때다. 갈래를 모르면 더하신 날 뒤에 통장에 처음 나타난 것만 같은 돈으로 본다. 통장에 급여나 대출이라고 적힌 것(SAID)은 더하신 이름에도 그 말이 있어야 한다 */
const SAID = ['카드값', '보험', '대출', '급여'], sameAdd = (v, s) => { const x = kindOf(v), y = kindOf(s); return near(v.name, s.name) && (Math.abs(v.g - s.g) <= s.g * .05 || v.g >= s.g / 2 && v.g <= s.g * 2 && Math.abs(v.day - s.day) <= 4) || alike(v, s) && (x && y ? x === y : !SAID.includes(y) && s.first >= shift(v.date, -7)); };
/* 4대보험료라는 말. 자동차보험 같은 다른 보험은 아니다. sameLevy: 두 이름이 같은 보험료인가. 국민연금과 건강보험료는 다른 돈이고, 「4대보험료」처럼 묶은 말은 그 넷을 모두 품는다. levied: 세금이나 4대보험료의 이름인가. 「세금계산서 대행료」는 세금이 아니다 */
const TAXES = /부가세|부가가치세|종소세|소득세|원천세|법인세|세금(?!계산서)/, FUNDS = [/연금/, /건강(?!보험공단)|건보(?!공단)/, /고용|근로복지공단/, /산재|근로복지공단/], sameLevy = (a, b) => [a, b].some(v => FUNDS.every(f => !f.test(v))) || FUNDS.some(f => f.test(a) && f.test(b)), LEVY = /사회보험|[4사]대\s*보험|통합징수|건강보험|건보|국민연금|연금공단|고용보험|산재보험|근로복지공단/, levied = name => TAXES.test(name) || LEVY.test(name) || !!wordOf(name) || taxLine({name, dir: 'out'}), lowOf = path => path.reduce((a, p) => (p[1] < a[1] ? p : a));
/* 금액이 같고 날이 가까워도 다른 돈인가. r: 통장 줄이나 이미 센 것, v: 견주는 것. 이름이 닿으면 같은 돈이다. 세금과 4대보험료로 나간 줄은 그렇게 적으신 것하고만 맞추고, 카드사가 넣어 준 돈은 적어 두신 돈과 맞추지 않는다. 그 밖에는 무슨 돈인지 둘 다 알고 서로 다르거나, 급여나 대출이라고 적혔는데(SAID) 다른 쪽 이름에는 그 말이 없으면 다른 돈이다. 월세나 통신비처럼 물건값일 수 없는 돈(FLAT)과, 손으로 적으신(type이 plan) 물건의 이름도 다른 돈이다. 통장에 적힌 이름은 상호라서 물건의 이름으로 보지 않는다 */
const FLAT = ['월세', '통신', '전기와 수도'], bought = v => v.type === 'plan' && goods(v.name);
const unlike = (r, v) => { if (near(r.name, v.name)) return false; if (r.what === 'card') return true; if (['tax', 'hold', 'ins'].includes(r.what)) return !levied(v.name); const x = kindOf(r), y = kindOf(v); return x && y ? x !== y : SAID.includes(x) || FLAT.includes(x) && bought(v) || FLAT.includes(y) && bought(r); };
/* 적어 두신 것(v: {name, date, g})이 낼 것의 목록에 있는 그 세금(t)인가. 기한(나눠 내셨으면 첫 기한도)이나 낸 날과 스무 날 안이고, 이름에 세목이 있으면 그 세목일 때다. 「세금 납부」처럼 세목이 없으면 금액도 전부나, 일부가 나간 뒤의 나머지나, 이미 나간 둘째(tail)의 반에서 두 배 사이여야 한다. 「국세」와 「지방세」는 서로 다른 돈이다. 이미 낸 것도 본다. 어림해 적어 두신 것을 낸 뒤에 또 빼지 않는다 */
const KIN = Object.freeze({vat: ['vat', 'pre', 'corpvat'], hold: ['hold'], local: ['local', 'corplocal'], corp: ['corp', 'corpmid'], income: ['income', 'mid'], ins: ['ins'], town: ['local', 'corplocal'], state: ['vat', 'pre', 'corpvat', 'hold', 'corp', 'corpmid', 'income', 'mid']}), kinOf = name => (LEVY.test(name) ? 'ins' : /\bvat\b/i.test(name) ? 'vat' : wordOf(name));
function sameDue(v, t) {
  const kin = kinOf(v.name), kind = KIN[kin]; if (!(kind ? kind.includes(t.type) : !kin && TAXES.test(v.name) && t.type !== 'ins') || t.act === 'file' || t.none || !(t.g > 0 || t.done) || ![t.date, t.was, t.paid?.date, t.tail?.date].some(d => d && Math.abs(gap(d, v.date)) <= 20)) return false;
  return !!kin && !['state', 'town'].includes(kin) || [t.g || 0, (t.g || 0) + (t.part?.g || 0), t.tail?.g || 0].some(g => v.g >= g * .5 && v.g <= g * 2);
}

/* ── 통장 앞일 ── */
/* x: {today, rows, dues, owed, fixed, plans, adds, stops, cards, half, crew}
     rows: 통장 줄 [{id, date, time, line, file, dir, g, left, acct, name, memo, doubt, cat, what, kept, steady, who}]. kept: 급여 갈래가 적은 돈과 이미 맞은 줄, steady: 그 가운데 달마다의 급여, who: 그 급여를 받으신 직원. what은 그 돈이 무엇인가: card 카드사가 넣어 준 매출, sale 그 밖의 매출, back 돌려받은 돈, out 나간 돈, ins 4대보험료, hold 뗀 세금, tax 그 밖의 세금, move 내 계좌끼리 옮긴 돈, else 빌린 돈이나 지원금처럼 다시 들어온다고 볼 수 없는 돈
     dues: 낼 것의 목록(solio-year-dues.cjs). owed: 받을 돈 [{name, g, due}]. fixed: 매출 관리에 적으신 달마다 나갈 돈 [{name, day, g}]. plans: 한 번 나갈 돈 [{name, date, g}]. cards: 지난 석 달에 카드로 쓴 것 [{name, g, date}]
     adds: 여기서 더하신 나갈 돈 [{id, name, g, date, every}]. stops: 이제 안 나간다고 하신 것 [{id, place, day, date, g}]. half: 뗀 세금을 언제부터 반기마다 내시는가(solio-year-dues.cjs의 halved). crew: 급여 갈래가 아는 급여(solio-year-crew.cjs의 crewOf). 그 갈래가 없으면 급여도 통장에서 찾은 대로 센다
   → 셀 수 없으면 {ok: false, need, at, days}. need: none 통장 자료가 없다, doubt 읽은 금액을 아직 확인하지 않으셨다, left 잔액이 적혀 있지 않다, old 마지막 거래가 오래됐다, short 한 달이 안 된다
   → {ok: true, at: 자료의 마지막 날, until: 세는 마지막 날, start: at의 잔액, accounts, minus, days, sale, rest, monthly, twins, stopped, items, sums, months, lowest, limit, missed, short, tight, late, hand, unsent, away, blank}
       monthly: 달마다 나가는 돈. crew가 선 것은 급여 갈래의 급여이고 next가 다음 월급날이다. twins: 더하신 것(id) 가운데 통장에서 찾은 것(name)이나 급여 갈래의 급여(crew)와 같은 돈으로 보고 한 번만 센 것. stopped: 이제 안 나간다고 하셔서 뺀 것(id: 그렇게 적으신 것). sale: 매출을 얼마로 잡았는가(cut: 받기로 한 돈과 겹치는 만큼을 뺐다). rest: 달마다 나가는 것 말고 한 달에 쓰는 돈. short: 모자란다고 말할 날과 금액, 말하지 않을 때는 null. tight: 말할 만큼은 아니지만 모자라게 나온 날. late: 받을 날이 지났거나 없어 넣지 않은 돈. hand: 냈거나 보냈다고 적으셨지만 통장 파일에 보이지 않아 앞으로 나갈 돈으로 뺀 세금과 급여 [{name, g}]. unsent: 월급날이 지났는데 통장에 보이지 않아 오늘 나갈 돈으로 뺀 급여 {n, g}. away: 보내신 급여가 통장 파일에 보인 적이 없어 빼지 않은 것의 이름. blank: 금액을 몰라 넣지 않은 세금의 이름 */
function cashOf(x) {
  const {today, dues = [], stops = [], cards = [], crew} = x, rows = inOrder(onceOf(x.rows)), end = rows.at(-1)?.date || '', none = (need, more = {}) => ({ok: false, need, at: end, ...more});
  if (!rows.length) return none('none');
  if (rows.some(r => r.doubt && r.date > shift(end, -100))) return none('doubt');
  // 잔액을 아는 마지막 줄보다 뒤에 잔액이 없는 줄이 있으면, 오래된 것이라도 그 계좌에 지금 얼마가 있는지 모른다. 다른 파일의 같은 날 줄은 어느 쪽이 뒤인지 알 수 없다. 잔액이 한 번도 적히지 않은 계좌는 요즘 쓰신 것만 본다
  const accounts = accountsOf(rows), lost = [...index(rows, r => r.acct || '').values()].some(l => { const n = l.findLastIndex(known), k = l[n]; return l.some((r, i) => !known(r) && (k ? i > n || r.date === k.date && r.file !== k.file : r.date > shift(end, -30))); });
  if (!accounts.length || lost) return none('left');
  // 자주 쓰는 계좌는 모두 최근 자료여야 한다. 적금처럼 드물게 쓰는 계좌와 비우신 계좌는 조용한 것이 보통이다
  const busy = accounts.filter(s => s.dates.filter(d => d > shift(s.at, -30)).length >= LIMITS.busy), stale = [end, ...busy.filter(s => s.left && gap(s.at, today) <= LIMITS.rests).map(s => s.at)].sort()[0];
  if (gap(stale, today) > LIMITS.fresh) return none('old', {at: stale, n: accounts.length});
  // 자료가 비지 않고 이어지는 첫날. 자주 쓰는 계좌가 여럿이면 모두 자료가 있는 날부터다. 0원에서 시작한 계좌는 그때 만든 것이다
  let first = end; for (let i = rows.length - 1; i >= 0 && gap(rows[i].date, first) <= LIMITS.hole; i--) first = rows[i].date;
  for (const s of busy) if (s.open !== 0 && s.from > first) first = s.from;
  const days = gap(first, end) + 1; if (days < LIMITS.least) return none('short', {days, n: accounts.length});

  const month = today.slice(0, 7), until = monthEnd(monthShift(month, Number(today.slice(8)) < 15 ? 2 : 3)), start = sum(accounts, s => s.left), wages = crew ? sift(rows, crew, end) : null, flows = wages ? wages.rows : rows, {monthly: found, rest, sale} = modelOf(flows, end, days), outs = l => l.filter(s => s.dir === 'out');
  // 이제 안 나간다고 하신 것. 같은 곳에 나가는 돈이 여럿이면 날과 금액이 가장 가까운 하나만 뺀다. 그렇게 하셨어도 그 뒤에 또 나갔으면 다시 세고, 그 말을 같은 곳의 다른 돈으로 옮기지 않는다
  const over = new Map(), off = (t, s) => Math.abs(t.day - s.day) + (t.g ? Math.abs(t.g - s.g) / Math.max(t.g, s.g) * 8 : 0);
  for (const t of stops) { const [s] = outs(found).filter(s => !over.has(s) && s.place === t.place && Math.abs(t.day - s.day) <= 4 && (!t.g || s.g <= t.g * 2 && s.g >= t.g / 2)).sort((a, b) => off(t, a) - off(t, b)); if (s && t.date >= s.last) over.set(s, t.id); }
  // 통장 줄 하나는 한 번만 쓴다. 낼 것의 목록이 이미 그 세금을 낸 것으로 본 줄(ids)도 다시 쓰지 않는다. 자료의 마지막 날에 오갈 돈은 그날 통장에 보이면 이미 오간 것이고(gone), 보이지 않으면 다음 날로 넣는다. 그날이 이미 지났으면 다른 통장이나 카드로 내셨을 수도 있어, 많게 볼 때는 나간 것으로 세지 않는다
  const monthly = found.filter(s => !over.has(s)), items = [], gone = [], pay = crew ? crewOf(crew, wages, {today, end, until, flows: outs(monthly).filter(s => kindOf(s) === '급여')}) : null, payIn = (list, how) => (pay ? pay.twins((list || []).filter(v => ['', '급여'].includes(kindOf(v)) && !levied(v.name)), how) : new Map()), used = new Set([...dues.flatMap(v => v.ids || []), ...(wages ? wages.used : [])]), take = f => { const r = rows.find(r => !used.has(r.id) && r.what !== 'move' && f(r)); if (r) used.add(r.id); return !!r; };
  const put = (type, date, name, g, more = {}) => {
    if (date < end || date > until) return; const last = date === end, v = {type, date, name, g, ...more};
    if (last && type !== 'tax' && take(r => r.date === end && (signed(r) === g && !unlike(r, v) || signed(r) * g > 0 && r.g * 2 >= Math.abs(g) && near(r.name, name)))) { gone.push(v); return; }
    items.push({...v, date: last ? shift(end, 1) : date, ...(last && end < today ? {top: 0} : {})});
  };
  // 세금. 낸 줄은 낼 것의 목록이 이미 다 맞춰 보았다. 냈다고 적으신 날이 자료의 마지막 날이면, 세금인지 알 수 없는 이름으로 나간 같은 금액의 줄이 그 돈이다
  // 손으로 냈다고 적으신 날이 자료보다 뒤면 그 돈은 아직 잔액에서 빠지지 않았다. 자료의 마지막 날에 내셨다는데 보이지 않으면 다른 통장으로 내셨을 수도 있고, 이미 나간 「국세」가 이 세금이었는지 여쭙는 중이면(ask) 낸 것일 수도 있다. 냈다고 금액만 적으셔서 날을 모르는 것(undated)은 오늘 이체하셨을 수도, 카드로 이미 내셨을 수도 있다. 나눠 내신 세금의 나머지가 남았는지, 얼마인지 모르는 것(maybe)도 있다. 모두 많게 볼 때는 빼지 않아 경고가 되지 않게 하고, 냈다고 하신 돈을 뺐다고 화면에서 말한다(byHand). 기한이 자료의 마지막 날 뒤이면 오늘이 그 기한을 넘겼어도 그날 나간 것으로 센다. 기한이 자료보다 앞인데 보이지 않는 것만 빼지 않는다. 지금 채우는 기간의 부가세는 기간이 끝날 때까지의 매출로 늘려 본 금액(g)이고, 많게 볼 때는 지금까지 쌓인 금액(now)만 뺀다. 아직 내지 않은 고지서의 몫(still)은 그 고지서에서 빠지므로 던다. 뗀 세금은 통장에 보이지 않은 몫(rests)을, 첫 번째만 냈다고 적으신 세금은 그 돈(first)과 나머지를 저마다의 날에 뺀다
  const dayOn = v => (v.done ? v.paid.date : v.date), byHand = [], taxes = dues.flatMap(v => (v.rests ? v.rests.map(r => ({...v, ...r, bank: false, paid: {date: r.date}})) : v.first ? [{...v, done: true, bank: false, maybe: false, seen: 0, g: v.first.g, paid: {date: v.first.date}}, v] : [v])).filter(v => v.act !== 'file' && !v.bank && !v.none && dayOn(v) >= end), dueIn = (type, d) => dues.some(v => v.type === type && v.g > 0 && v.date.slice(0, 7) === d.slice(0, 7));
  for (const v of taxes) { const g = v.g - (v.seen || 0), d = dayOn(v); if (g > 0 && !(v.done && d === end && take(r => r.date === end && signed(r) === -g && ![...SAID, '월세'].includes(kindOf(r))))) { if (v.done && d <= until) byHand.push({name: v.name, g}); put('tax', d, v.name, -g, {top: v.ask || v.undated || v.maybe || v.done && d === end ? 0 : -(v.now === undefined ? g : Math.min(g, Math.max(0, v.now - (v.still || 0)))), key: v.key}); } }
  // 달마다 오가는 돈. 뗀 세금과 4대보험료는 낼 것의 목록에 있는 달이면 그쪽으로 센다. 앞 달에 뗀 세금을 반기마다 내시면 그달에는 나가지 않는다
  // 더하신 나갈 돈이 통장에서 찾은 것과 같은 돈이면 한 번만 센다. 날은 통장의 것이고, 금액은 더하신 날부터 적으신 것이다. 오른 월세를 미리 적어 두셨을 수 있다
  const owed = (x.owed || []).filter(v => v.due && v.due >= today), late = (x.owed || []).filter(v => !owed.includes(v)), twins = new Map(), told = (x.adds || []).map(v => ({...v, day: Number(v.date.slice(8))})), staff = new Map([true, false].flatMap(every => [...payIn(told.filter(v => !!v.every === every), {once: !every, added: true})])), extra = told.filter(v => !staff.has(v)), adds = extra.filter(v => v.every);
  for (const s of outs(monthly)) { const v = adds.find(a => !twins.has(a) && sameAdd(a, s)); if (v) twins.set(v, s); }
  // 직원 급여는 급여 갈래의 금액으로 넣는다. 통장에서 찾은 것(found)에는 그 급여가 들어 있지 않다
  if (pay) { items.push(...pay.items); byHand.push(...pay.hand); }
  for (const s of outs(monthly)) { const own = adds.find(v => twins.get(v) === s); for (const d of datesOf(s, end, until)) {
    if (['ins', 'hold'].includes(s.what) && dueIn(s.what, d) || s.what === 'hold' && halved(x.half, monthShift(d.slice(0, 7), -1))) continue; const set = own && d >= own.date; put('monthly', d, s.name, -(set ? own.g : s.g), {top: -(set ? own.g : s.low), key: s.key, cat: s.cat});
  } }
  // 받을 돈. 달마다 돈이 들어오던 곳의 것이면 날이 가장 가까운 입금 하나를 대신한다. 그 입금은 날마다의 이체 매출(soft, top)에 들어 있지 않으니, 그 금액까지(own)는 거기서 덜지 않는다. 받을 돈이 늘 들어오던 것보다 적으면, 많게 볼 때는 나머지도 들어온다고 본다
  const soon = monthly.filter(s => s.dir === 'in').flatMap(s => datesOf(s, end, until).map(d => ({s, d, g: 0})));
  for (const v of owed) {
    const far = i => Math.abs(gap(v.due, i.d)), [i] = soon.filter(i => near(v.name, i.s.name) && far(i) <= 15).sort((a, b) => far(a) - far(b)), own = i ? Math.min(v.g, Math.max(0, i.s.g - i.g)) : 0;
    if (i) i.g += v.g; put('owed', v.due, v.name, v.g, own ? {own} : {});
  }
  for (const {s, d, g} of soon) if (g < s.g) put('sale', d, s.name, g ? 0 : s.low, {top: s.g - g, key: s.key});
  // 적어 두신 나갈 돈. 쉬는 날에 걸려 다음 달로 넘어온 것이 있어 앞 달의 것부터 본다. 매출 관리의 것은 통장에서 이미 찾았거나 카드로 내시면 두 번 세지 않는다. 4대보험료는 낼 것의 목록에 있는 달이면 그쪽으로 센다
  const every = (v, from) => { for (let m = monthShift(from.slice(0, 7), -1), d; (d = onDay(m, v.day)) <= until; m = monthShift(m, 1)) if (d >= from && !(LEVY.test(v.name) && dueIn('ins', d))) put('plan', d, v.name, -v.g, v.id ? {id: v.id} : {}); }, mine = adds.filter(v => !twins.has(v));
  // 카드로 내시는 돈: 이름이 닿는 곳에서 같은 금액을 썼거나 달마다 쓰셨을 때, 이름이 다르면 금액과 날이 맞고 달마다 쓰셨을 때다. 금액만 같은 물건을 카드로 한 번 사신 것은 다른 돈이다
  const again = c => cards.some(o => o.date.slice(0, 7) !== c.date.slice(0, 7) && Math.abs(o.g - c.g) <= c.g * .05 && placeKey(o.name) === placeKey(c.name)), apart = (c, v) => Math.abs(Number(c.date.slice(8)) - v.day), byCard = v => cards.some(c => (near(c.name, v.name) ? c.g === v.g || again(c) : c.g === v.g && Math.min(apart(c, v), 31 - apart(c, v)) <= 4 && again(c)));
  for (const v of mine) every(v, v.date > end ? v.date : end);
  for (const v of extra.filter(v => !v.every)) put('plan', v.date, v.name, -v.g, {id: v.id});
  // 한 번 나갈 돈이 급여와 금액도 날도 비슷한데 「카메라 렌즈」처럼 물건의 이름이면(thing), 같은 돈인지 알 수 없다. 다른 것을 다 맞춘 뒤에 남은 급여와 견주어, 지우지 않고 적게 볼 때만 뺀다
  const plans = (x.plans || []).map(v => ({...v, type: 'plan'})).sort(byDate), thing = v => !kindOf(v) && goods(v.name), paid = payIn(x.fixed), booked = payIn([...plans.filter(v => !thing(v)), ...plans.filter(thing)], {once: true});
  for (const v of x.fixed || []) if (!TAXES.test(v.name) && !paid.has(v) && ![...outs(found), ...mine].some(s => sameThing(v, s) || s.what === 'ins' && LEVY.test(v.name) && sameLevy(s.name, v.name)) && !byCard(v)) every(v, end);
  // 매출 관리에 예정으로 적으신 것이 이미 센 것이나 마지막 날에 이미 나간 것(gone)과 금액이 같고 날도 나흘 안이면 같은 돈이다. 통장에서 찾은 월세나 달마다 나갈 돈에 적으신 것을 거기에도 적어 두신 것이다. 하나에 하나씩, 날짜가 앞선 것부터 맞추고, 금액과 날이 같은 것이 둘이면 이름이 닿는 쪽이 먼저다. 다만 두 곳 모두에 손으로 적으신 이름이 서로 다르고 무슨 돈인지도 모르면(「가게 월세」와 「A-1」) 같은 돈인지 알 수 없다(unsure). 같은 것끼리 다 맞춘 뒤에 남은 것과 견주어, 지우지 않고 적게 볼 때만 뺀다. 거기 없는 것은 며칠 일찍 내셔서 통장에 이미 보이는지 본다. 4대보험료는 어림한 금액이어도 같은 돈이고, 낼 것의 목록에 있는 세금은 그쪽으로 센다
  const close = (a, b) => Math.abs(gap(a, b)) <= 4, had = [...items, ...gone].filter(i => i.type !== 'tax' && i.g < 0).sort(byDate), levy = (i, v) => LEVY.test(i.name) && LEVY.test(v.name) && sameLevy(i.name, v.name), unsure = (i, v) => i.type === 'plan' && !near(i.name, v.name) && !levy(i, v) && !(kindOf(i) && kindOf(v));
  const twice = (v, ok = () => true) => { const met = i => close(i.date, v.date) && (i.g === -v.g && !unlike(i, v) || levy(i, v)) && ok(i, v), i = had.find(i => met(i) && near(i.name, v.name)) || had.find(met); return !!i && had.splice(had.indexOf(i), 1).length > 0; };
  const alone = plans.filter(v => !dues.some(t => sameDue(v, t)) && (!booked.has(v) || thing(v)) && !(v.date >= end && twice(v, (i, v) => !unsure(i, v))) && !take(r => r.dir === 'out' && r.g === v.g && close(r.date, v.date) && !unlike(r, v)) && v.date >= end);
  for (const v of alone) put('plan', v.date, v.name, -v.g, booked.has(v) || twice(v) ? {top: 0} : {});
  // 받기로 한 돈은 평소에 이체로 받아 온 매출의 일부로 본다. 둘 가운데 큰 쪽만 남는다
  const got = sum(items.filter(i => i.type === 'owed'), i => i.g - (i.own || 0)), soft = Math.max(0, sale.soft - got / gap(end, until)), daily = sale.low - sale.soft + soft, path = walk({start, end, until, low: daily - rest.high, high: sale.high - sale.top - rest.low, top: sale.top, items});

  // 같은 방법으로 지난 30일을 세어 본다. 세금과 급여, 빌린 돈처럼 앞일에서 따로 세거나 세지 않는 것은 실제로 오간 대로 넣는다
  let missed = null;
  if (days >= LIMITS.tested) {
    const cut = shift(end, -30), m = modelOf(flows.filter(r => r.date <= cut), cut, days - 30), real = flows.filter(r => r.date > cut).flatMap(r => (['tax', 'wage', 'else'].includes(r.what) ? [{date: r.date, g: signed(r)}] : r.wage ? [{date: r.date, g: -r.wage}] : [])), monthlies = m.monthly.flatMap(s => datesOf(s, cut, end).map(date => ({date, g: s.dir === 'in' ? s.low : -s.g})));
    missed = Math.max(0, ...walk({start: totalAt(accounts, cut), end: cut, until: end, low: m.sale.low - m.rest.high, items: [...real, ...monthlies]}).map(([d, g]) => totalAt(accounts, d) - g));
  }
  const bills = [...(pay ? pay.lines : []), ...outs(monthly).map(({key, name, cat, g, day, first, last, n}) => ({key, name, cat, g, day, first, last, n}))];
  const limit = Math.round(Math.max(LIMITS.won, missed ?? (sum(bills, s => s.g) + rest.high * 30) * LIMITS.share)), minus = accounts.some(s => s.left < 0) || rows.some(r => r.left < 0 && r.date > shift(end, -90));
  // 오늘까지 이미 모자랐다고 나오면 셈이 틀린 것이라 앞날의 모자람도 믿지 않는다. 월급날이 지나 오늘 뺀 급여(unsent) 탓이면 그렇게 보지 않는다. 두 달 안에서 문턱보다 많이 모자라고 많게 보아도 모자라는 날(hits)을 찾아, 그 첫날부터 이레 안에서 가장 모자라는 날을 말한다
  const ahead = path.filter(([d]) => d >= today), lowest = lowOf(ahead), sure = days >= LIMITS.twice && !minus && !path.some(([d, g]) => d <= today && g + (pay && d === today ? pay.unsent.g : 0) < 0), hits = ahead.filter(([d, g, top]) => gap(today, d) <= LIMITS.ahead && -g > limit && top < 0), deep = hits.length ? lowOf(hits.filter(([d]) => gap(hits[0][0], d) < 7)) : null;
  const sumsOf = l => { const [a, z] = [l[0][0], l.at(-1)[0]], n = gap(a, z) + 1, of = type => sum(items.filter(i => i.type === type && i.date >= a && i.date <= z), i => i.g); return {sale: Math.round(daily * n) + of('sale'), owed: of('owed'), monthly: of('monthly'), plan: of('plan'), rest: 0 - Math.round(rest.high * n), tax: of('tax')}; };
  // sums: 자료의 마지막 날부터 그날까지 오갈 돈. 어떻게 모자라게 되었는지 보일 때 쓴다
  // months: 달마다의 끝에 남는 돈. 자료가 지난달에서 끝났으면 그 뒤의 며칠은 이번 달에 더한다. 지나간 날의 줄을 앞날이라고 세우지 않는다
  const short = sure && deep ? {date: deep[0], g: -deep[1], sums: sumsOf(path.filter(([d]) => d <= deep[0]))} : null;
  return {ok: true, need: '', at: end, until, days, start, minus, accounts: accounts.map(({acct, left, at: on}) => ({tail: named(acct) ? acct.slice(-4) : '', left, at: on})).sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : b.left - a.left)),
    sale: {day: Math.round(daily), month: Math.round(daily * 30), by: sale.by, ...(soft < sale.soft ? {cut: true} : {})}, rest: Math.round(rest.high * 30), monthly: bills, twins: [...[...twins].map(([v, s]) => ({id: v.id, name: s.name})), ...[...staff].map(([v, name]) => ({id: v.id, name, crew: true}))], stopped: [...over].map(([{key, name, g}, id]) => ({id, key, name, g})),
    items: items.sort((a, b) => byDate(a, b) || a.g - b.g), sums: sumsOf(path), months: [...index(path, ([d]) => (d.slice(0, 7) < month ? month : d.slice(0, 7)))].map(([m, l]) => { const low = lowOf(l); return {month: m, to: l.at(-1)[0], left: l.at(-1)[1], min: {date: low[0], left: low[1]}, ...sumsOf(l)}; }),
    lowest: {date: lowest[0], left: lowest[1]}, limit, missed: missed === null ? null : Math.round(missed), short, tight: !short && sure && lowest[1] < 0 ? {date: lowest[0], g: -lowest[1]} : null, late: {n: late.length, g: sum(late, v => v.g)}, hand: byHand, unsent: pay ? pay.unsent : {n: 0, g: 0}, away: pay ? pay.away : [], blank: taxes.filter(v => !v.done && v.g === null && v.date <= until && (v.date > end || !v.late)).map(v => v.name)};
}

module.exports = {LIMITS, LEVY, onceOf, inOrder, links, accountsOf, totalAt, onDay, dayOf, monthlyOf, datesOf, modelOf, alike, sameAdd, cashOf};
