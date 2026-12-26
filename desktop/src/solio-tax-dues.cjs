'use strict';
// 솔리오 장부의 대금 맞추기(2026-12-25, solio-tax-bank.cjs에서 떼어 냈다). 받은 세금계산서는 이미 지출로 적혀 있으니, 그 대금으로 나간 통장의 돈이 지출로 한 번 더 서지 않게 한다.
// 금액이 같은 짝은 통장 맞추기(attach)가 먼저 잇는다. 여기서는 금액이 다른 대금을 근거가 센 것부터 맞춘다.
//   1. 더하면 꼭 맞는 것: 몇 장을 한 번에 냈거나 한 장을 나눠 냈다.
//   2. 거의 맞는 것: 끝자리를 자르거나 수신료처럼 조금 얹었다.
//   3. 다달이 같은 금액의 계산서보다 조금 더 보낸 것: 월세에 관리비를 얹었다. 얹은 만큼은 지출로 남는다.
//   4. 그 밖의 돈은 외상값을 적듯 오래된 계산서부터 채운다. 다만 계산서대로 내 오신 곳이면, 통장 자료가 시작하기 전의 계산서는 이미 다 낸 것이라 채우지 않는다.
// 헷갈리면 대금으로 본다. 두 번 세면 세금이 적게 나와 나중에 가산세가 붙는다. 그 대신 무엇의 대금으로 보았는지를 함께 돌려주어, 아니면 사장님이 장부에서 바로잡으신다(답의 apart).
const {gap, shift, between, index, sum} = require('./solio-tax-days.cjs');
const {OWN_MOVE, LOAN, INTEREST, WAGE, mallOf, marketOf, placeKey, called, headOf, headsIn, nameless, roomOf, firmOf, calledOf, told, undated, taxLine, billLine} = require('./solio-tax-words.cjs');

const byDate = (a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0), has = (e, kind) => e.raws.some(r => r.kind === kind);
/* 은행이 현금을 내준 줄, 나중에 돌려받을 돈, 나눠 낸 것이라고 적힌 말 */
const DRAWN = /atm|현금\s*(?:인출|출금)|cd출금/i, DEPOSIT = /보증금/, PREMIUM = /권리금/, PART = /계약금|착수금|선금|선급|중도금|잔금/;

const isBill = e => e.raws[0]?.kind === 'ii' && e.g > 0 && !e.raws[0].month;
/* 물건값으로 나간 돈일 수 있는 출금인가. 급여와 이자, 카드값, 보증금, 내가 쓴 돈은 계산서의 대금이 아니다 */
const payable = b => b.dir === 'out' && !taxLine(b) && !billLine(b) && ![WAGE, OWN_MOVE, LOAN, INTEREST, DRAWN, DEPOSIT, PREMIUM].some(re => re.test(told(b)));
/* 계산서를 끊은 곳의 열쇠 */
const sellerOf = e => e.no || placeKey(calledOf(e));
/* 계산서가 월세의 것인가(1) 관리비의 것인가(2) 둘 다인가(3). 품목에 적혀 있으면 품목으로, 없으면 이름까지 본다 */
const roomIn = e => { const note = undated(e.note || ''); return roomOf(/월세|임대|임차|관리비/.test(note) ? note : e.name + ' ' + note); };

/* 그 출금을 받았을 수 있는 곳들 {shops: [{key, es: 그곳이 끊은 계산서(날짜 차례), rooms}], sure, care}. 상호나 대표자의 이름이 적혀 있는 곳이고, 없으면 월세나 관리비라고 적힌 돈은 그것을 끊은 적이 있는 건물주다.
   sure: 이름이 닿거나 이름 없이 「월세」라고만 적었다. 「김창고 월세」처럼 다른 분의 이름이 적힌 돈은 금액이 받쳐 줄 때만 그 건물주의 것으로 본다. care: 관리비라고만 적었다. 금액이 다르면 임대료 계산서의 대금으로 보지 않는다.
   장부를 묶음으로 나눌 때(ground)와 묶음 안에서 맞출 때(attach)가 같은 답을 얻는다. 닿는 곳의 계산서는 날짜와 관계없이 모두 한 묶음에 든다. 아무나 사고파는 쇼핑몰의 이름은 보지 않는다 */
function payees(bills) {
  const memo = new Map(), shops = [...index([...bills].sort(byDate), sellerOf)].map(([key, es]) => {
    const names = [...new Set(es.flatMap(e => [calledOf(e), e.raws[0].boss]))].filter(n => n && !mallOf(n) && !marketOf(n)), rooms = new Map(es.map(e => [e, roomIn(e)])), same = index(es, e => e.g);
    return {key, es, names, rooms, firms: new Set(names.map(firmOf).filter(i => i >= 0)), room: es.reduce((n, e) => n | rooms.get(e), 0), steady: e => same.get(e.g).length > 1};
  });
  // 거래처가 수백 곳이어도 출금마다 모두 견주지 않는다
  const heads = new Map(); for (const s of shops) for (const k of new Set(s.names.map(headOf))) heads.set(k, [...(heads.get(k) || []), s]);
  return b => {
    const say = undated(told(b)); let v = memo.get(say);
    if (!v) {
      const firm = firmOf(say), room = roomOf(say), some = new Set(headsIn(say).flatMap(k => heads.get(k) || [])); let sure = true, l = shops.filter(s => s.firms.has(firm) || (some.has(s) && s.names.some(n => called(n, say))));
      if (!l.length && room) { l = shops.filter(s => s.room & room); sure = nameless(say); }
      memo.set(say, v = {shops: l, sure, care: room === 2});
    }
    return v;
  };
}

/* 돈이 나간 날에서 계산서의 날까지: 넉 달 앞부터 두 달 뒤나 그 반기의 끝까지. 몇 달 치를 몰아 끊는 계산서가 있다 */
const BACK = 120, AHEAD = 60, NEAR = 45, YEAR = 366, lastDay = date => { const at = shift(date, AHEAD), half = date.slice(0, 4) + (date.slice(5, 7) < '07' ? '-06-30' : '-12-31'); return at > half ? at : half; };
/* 카드로 냈거나 이미 통장 줄이 붙은 계산서에는 낼 돈이 없다 */
const settled = e => has(e, 'bank') || has(e, 'biz');
const openAt = (b, {shops, care}, owe, back = BACK) => shops.map(s => [s, between(s.es, shift(b.date, -back), lastDay(b.date)).filter(e => owe(e) > 0 && !(care && s.rooms.get(e) === 1))]).filter(([, l]) => l.length);
/* 늦게 끊은 것부터 더해 꼭 그 돈(g)이 되는 계산서들 */
const tailOf = (es, owe, g) => { let i = es.length, n = 0; while (i && n < g) n += owe(es[--i]); return n === g ? es.slice(i) : null; };
/* 받는 곳의 계산서로 다 풀릴 수 있는 출금인가. 그런 돈은 금액만 같은 남의 계산서에 붙이지 않는다 */
const homed = (b, dueTo, left) => { const to = dueTo(b); return to.sure && sum(openAt(b, to, e => (settled(e) ? 0 : left(e))), ([, l]) => sum(l, left)) >= b.g; };

/* 한 곳의 계산서(bills)와 그곳에 보낸 출금(wires)을 날짜 차례로 나란히 놓고, 짝을 지은 뒤 남는 돈이 가장 적은 길을 찾는다(문장 정렬에 쓰는 동적 계획법). 가까운 날의 짝부터 하나씩 고르면 한 달씩 밀려, 끝 달의 월세가 갈 곳을 잃고 지출로 한 번 더 선다.
   짝은 셋이다. 출금 하나가 이어진 계산서 몇 장과 맞거나, 이어진 출금 몇 번이 계산서 한 장과 맞거나, (loose) 다달이 같은 금액의 계산서보다 조금 더 보냈다. loose면 끝자리를 자르거나 조금 얹은 것까지 보되, 돈이 나가고 한 달 반이 넘어 끊은 계산서는 보지 않는다.
   견주는 차례: 짝을 못 지은 출금의 금액, 어림으로 맞춘 수, 통장 자료가 있는 때(first부터)의 계산서 가운데 비워 둔 금액, 짝 사이의 날수. → [{wires, bills, over}] */
const BIT = 1024, DAYS = 131072, CELLS = 4e6, slackOf = g => Math.min(10000, Math.floor(g * .05));
function align(bills, wires, {owe, steady, rent, shy, first, loose}) {
  const n = bills.length, m = wires.length, w = n + 1, size = w * (m + 1), A = new Float64Array(size), B = new Float64Array(size), from = new Int32Array(size), over = new Uint8Array(size), zero = bills[0].date;
  const E = Int32Array.from(bills, e => gap(zero, e.date)), W = Int32Array.from(wires, b => gap(zero, b.date)), end = Int32Array.from(wires, (b, j) => (loose ? W[j] + NEAR : gap(zero, lastDay(b.date)))), same = Uint8Array.from(bills, e => (steady(e) ? 1 : 0)), room = Uint8Array.from(bills, e => (rent(e) ? 1 : 0)), care = Uint8Array.from(wires, b => (shy(b) ? 1 : 0));
  const meets = (j, i) => E[i] >= W[j] - BACK && E[i] <= end[j] && !(care[j] && room[i]), away = (j, i) => Math.abs(E[i] - W[j]);
  /* 앞에서부터 더한 금액(P 계산서, Q 출금)과, 비워 두면 드는 값. row와 col은 그 앞의 합을 찾는 자리로, 차례로 나아가기만 한다 */
  const P = new Float64Array(w), Q = new Float64Array(m + 1), skip = new Float64Array(n), col = new Int32Array(n);
  bills.forEach((e, i) => { const g = owe(e); P[i + 1] = P[i] + g; skip[i] = e.date >= first ? g * DAYS : 0; }); wires.forEach((b, j) => { Q[j + 1] = Q[j] + b.g; });
  let a = 0, b = 0, f = 0, more = 0; const put = (k, x, y, o) => { const p = A[k] + x, q = B[k] + y; if (p < a || (p === a && q < b)) { a = p; b = q; f = k; more = o; } };
  for (let i = 1; i <= n; i++) { B[i] = B[i - 1] + skip[i - 1]; from[i] = i - 1; }
  for (let j = 1; j <= m; j++) {
    const at = j * w, up = at - w, J = j - 1, g = wires[J].g, slack = loose ? slackOf(g) : 0; let row = 0, top = 0;
    A[at] = A[up] + g * BIT; B[at] = B[up]; from[at] = up;
    for (let i = 1; i <= n; i++) {
      const I = i - 1; a = A[at + I]; b = B[at + I] + skip[I]; f = at + I; more = 0; put(up + i, g * BIT, 0, 0);
      if (meets(J, I)) {
        const far = away(J, I), need = P[i] - P[I], room1 = loose ? slackOf(need) : 0;
        // 출금 하나와 이어진 계산서들
        while (P[row] < P[i] - g - slack) row++;
        for (let k = row; k < i && P[i] - P[k] >= g - slack; k++) if (meets(J, k)) { const all = P[i] - P[k]; put(up + k, Math.max(0, g - all) * BIT + (all === g ? 0 : 1), Math.min(far, away(J, k)), 0); }
        // 이어진 출금들과 계산서 한 장
        let k = col[I]; while (Q[k] < Q[j] - need - room1) k++; col[I] = k;
        for (; k < J && Q[j] - Q[k] >= need - room1; k++) if (meets(k, I)) { const all = Q[j] - Q[k]; put(k * w + I, Math.max(0, all - need) * BIT + (all === need ? 0 : 1), Math.min(far, away(k, I)), 0); }
        // 다달이 같은 금액보다 더 보낸 돈. 넘친 만큼이 한 달 치보다 적을 때만이다
        if (loose && far <= NEAR && same[I]) { while (P[top] < P[i] - g) top++; let k = top; while (k < i && !(same[k] && away(J, k) <= NEAR && meets(J, k))) k++; const left = g - (P[i] - P[k]); if (k < i && left > slack && left < need) put(up + k, left * BIT + 2, Math.min(far, away(J, k)), 1); }
      }
      A[at + i] = a; B[at + i] = b; from[at + i] = f; over[at + i] = more;
    }
  }
  const out = []; for (let at = m * w + n; at;) { const k = from[at], [i, j, x, y] = [at % w, Math.floor(at / w), k % w, Math.floor(k / w)]; if (i > x && j > y) out.push({wires: wires.slice(y, j), bills: bills.slice(x, i), over: over[at] === 1}); at = k; }
  return out;
}

/* 남은 출금(rows, 날짜 차례)을 계산서에 맞춘다. left(e): 물리고 남은 계산서의 금액. spans: Map(계좌 → [통장 자료의 첫날, 끝날]).
   → Map(출금의 열쇠 → {g: 이미 센 지출인 금액, of: 그 돈으로 낸 계산서들}) */
function settle(rows, {dueTo, left, spans}) {
  const owed = new Map(), owe = e => { let v = owed.get(e); if (v === undefined) owed.set(e, v = settled(e) ? 0 : left(e)); return v; }, out = new Map(), rest = new Map(rows.map(b => [b, b.g])), paid = new Map(), done = new Set();
  const bankOf = e => e.raws.find(r => r.kind === 'bank'), wiresOf = new Map(); for (const b of rows) for (const s of dueTo(b).shops) { const l = wiresOf.get(s); if (l) l.push(b); else wiresOf.set(s, [b]); }
  const give = (b, e, g) => { const o = out.get(b.id) || {g: 0, of: []}; o.g += g; o.of.push(e); out.set(b.id, o); rest.set(b, rest.get(b) - g); owed.set(e, owe(e) - g); }, open = b => !out.has(b.id), split = [];
  /* 그곳에 돈을 보낸 계좌마다 통장 자료가 있는 날과, 그 가운데 첫날. 그 앞의 계산서를 냈는지는 통장으로 알 수 없다 */
  const spanned = new Map(), daysOf = s => { let l = spanned.get(s); if (!l) spanned.set(s, l = [...new Set([...s.es.map(e => bankOf(e)?.acct), ...(wiresOf.get(s) || []).map(b => b.acct)])].map(a => spans.get(a)).filter(Boolean)); return l; }, firstOf = s => daysOf(s).reduce((m, [d]) => (d < m ? d : m), '9999');
  /* 맞춘 짝을 적는다. 모자란 끝자리는 깎아 주신 것으로 보고 계산서를 닫는다 */
  const cover = ({wires, bills, over, all}) => {
    for (const e of bills) { let need = owe(e); for (const b of wires) { const g = Math.min(rest.get(b), need); if (g > 0) { need -= g; give(b, e, g); } } owed.set(e, 0); paid.set(e, {date: wires.at(-1).date, whole: wires.length === 1}); }
    if (!over) for (const b of wires) done.add(b);
    if (wires.length > 1 && !all) split.push([wires, bills[0]]);
  };
  // 꼭 맞는 것을 모든 곳에서 다 찾은 뒤에 어림으로 맞춘다
  const how = s => ({owe, steady: s.steady, rent: e => s.rooms.get(e) === 1, shy: b => dueTo(b).care, first: firstOf(s)});
  for (const loose of [false, true]) for (const [s, all] of wiresOf) {
    let wires = all.filter(open);
    // 그곳에 보낸 돈과 그곳의 계산서를 더해서 꼭 같으면 모두 그 대금이다. 나눠 낸 돈 하나가 다른 계산서와 금액이 같아 먼저 이어지면, 남은 것은 날짜 차례로 맞지 않는다. 통장 자료가 시작하기 전에 끊은 계산서의 돈도 있어, 늦게 끊은 것부터 더해 본다
    const sent = loose ? [] : wires.filter(b => { const to = dueTo(b); return to.sure && !to.care && to.shops.length === 1; }), own = sent.length > 1 ? tailOf(s.es.filter(e => e.date >= [firstOf(s), shift(sent[0].date, -BACK)].sort()[0] && e.date <= shift(sent.at(-1).date, BACK)), owe, sum(sent, b => b.g)) : null;
    // 한 곳과 수천 번 주고받았으면 날짜 차례로 끊어서 본다
    for (let bills; wires.length && (bills = s.es.filter(e => owe(e) > 0)).length;) { const n = Math.max(1, Math.floor(CELLS / bills.length)); for (const x of align(bills, wires.slice(0, n), {...how(s), loose})) cover(x); wires = wires.slice(n); }
    if (own && sent.some(open) && sum(sent.filter(open), b => b.g) === sum(own, owe)) cover({wires: sent.filter(open), bills: own.filter(e => owe(e) > 0), all: true});
  }
  /* 계산서대로 내 오신 곳인가. 통장 자료가 있는 동안의 계산서를 하나도 빠짐없이 한 번에 냈거나, 셋 가운데 둘은 그렇게 냈고 남은 출금이 모두 가장 적은 계산서의 절반도 안 되게 작으면 그렇다. 나눠 내거나 모아 갚는 곳이면 남은 출금도 외상값이다. 막 끊은 것은 아직 내지 않으셨을 수 있어 세지 않는다 */
  const habits = new Map(), tidy = s => {
    let v = habits.get(s); if (v !== undefined) return v;
    const first = firstOf(s), late = shift(daysOf(s).reduce((m, [, d]) => (d > m ? d : m), '2000-01-01'), -NEAR), paidOn = e => !!bankOf(e) || paid.has(e), once = e => !!bankOf(e) || paid.get(e)?.whole === true;
    const kept = s.es.filter(e => e.date >= first && !has(e, 'biz') && left(e) > 0 && (paidOn(e) || e.date <= late)), good = kept.filter(once).length, least = kept.reduce((m, e) => Math.min(m, left(e)), Infinity);
    v = good > 0 && (good === kept.length || good * 3 >= kept.length * 2 && wiresOf.get(s).every(b => !open(b) || b.g * 2 < least)); habits.set(s, v); return v;
  };
  // 나눠 갚는 곳에 갈 곳을 잃은 출금이 남았으면, 여럿을 모아 맞춘 짝을 풀고 처음부터 외상값 채우듯 채운다. 석 달 치를 몰아 끊는 건물주에게 보낸 첫 달 월세가 혼자 남지 않는다
  const short = new Set([...wiresOf].filter(([s, l]) => l.some(b => open(b) && dueTo(b).sure) && !tidy(s)).map(([s]) => s));
  for (const [wires, e] of split) if ([...short].some(s => s.rooms.has(e))) { for (const b of wires) { out.delete(b.id); rest.set(b, b.g); done.delete(b); } owed.delete(e); paid.delete(e); }
  /* 외상값을 적듯 오래된 계산서부터 채운다. 계산서를 받았거나 마지막으로 갚은 날부터 넉 달 안에 나간 돈까지다. 장비 하나를 열 달에 나눠 내기도 한다. 통장 자료가 시작하기 전에 갚은 것은 보이지 않으니, 그 전의 계산서는 자료가 시작하고 한 달 반 안에 이어 갚으면 아직 남은 외상이다. 계산서대로 내 오신 곳이면 그 전의 것은 이미 다 낸 것이다.
     앞서 받은 계산서에 쓰고 남은 돈으로는, 돈이 나간 뒤에 끊은 계산서를 다 채울 때만 채운다. 이달 월세에 얹어 내신 관리비가, 아직 안 낸 다음 달 계산서에 들어가 비용에서 빠지지 않는다. 미리 충전해 두고 쓰는 돈은 뒤의 계산서로 차례차례 넘어간다 */
  const back = new Map();
  for (const b of rows) {
    const to = dueTo(b); if (!to.sure || done.has(b)) continue;
    const part = PART.test(told(b)), soon = shift(b.date, -BACK), list = openAt(b, to, owe, YEAR).flatMap(([s, l]) => { const first = firstOf(s), shut = !part && tidy(s); return l.filter(e => (e.date >= first || !shut) && (e.date >= soon || back.get(e) >= soon || e.date < first && gap(first, b.date) <= NEAR)); }).sort(byDate); let fresh = open(b);
    for (const e of list) { const old = e.date <= b.date, g = Math.min(rest.get(b), owe(e)); if (g > 0 && (old || fresh || g === owe(e))) { give(b, e, g); back.set(e, b.date); if (old) fresh = false; } }
  }
  return out;
}

module.exports = {isBill, payable, payees, sellerOf, homed, settle, DRAWN, DEPOSIT};
