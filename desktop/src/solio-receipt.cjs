'use strict';
// 솔리오 장부의 종이 영수증 갈래(2026-12-24). 장부에 붙는 접점은 solio-tax-part.cjs, 화면 쪽의 짝은 renderer/solio-receipt.mjs다.
// 받은 사진을 이 계정 장부 안의 「영수증」 폴더에 두고, 이 PC의 글자 인식으로 읽어(solio-receipt-ocr.cjs, solio-receipt-read.cjs) 맞는지 여쭙는다. 맞다고 하신 것만 장부에 적는다. 사진은 이 PC 밖으로 나가지 않는다.
// 장부에 남기는 것은 둘이다.
//   slip   사장님이 하신 일. {id: 사진의 지문, at: 받은 차례(slipsOf), state: 'wait' 여쭙는 중 | 'ok' 장부에 적음, val: 맞다고 하신 값, apart: 카드 내역이나 통장에 있는 것과 다른 결제, two: 닮았지만 다른 영수증이라고 하신 것들의 id}
//   photo  사진과 거기서 읽은 값. {id, at, name, ext, size, taken: 찍은 날, read: 읽은 값, fail: 읽지 못한 까닭}
// 둘을 나눠 두는 까닭: 읽기는 뒤에서 늦게 끝난다. 한 곳에 적으면 그 사이에 바뀐 것이 되어 「사진 넣기」의 되돌리기가 막힌다(solio-tax-book.cjs의 undo).
// 빼신 영수증은 slip만 지운다. 되돌리실 수 있게 사진은 두었다가, 다음에 앱을 켤 때 지운다(sweep).
// 받을 때는 사진 파일, slip, photo의 차례로 적는다. 그래서 photo만 있으면 늘 빼신 것이고, 파일만 있으면 받다가 끊긴 것이다. 끊긴 것은 다음에 되살린다.
const path = require('node:path');
const {createHash, randomUUID} = require('node:crypto');
const {fs, fsp} = require('./write-guard.cjs');
const {createEyes, kindOf, MAX_BYTES} = require('./solio-receipt-ocr.cjs');
const {readReceipt, validNo, sameName} = require('./solio-receipt-read.cjs');
const {PAYS, EAT, MORE, GUESSED, FLAT, isPlain, never, ruleAt, vatOf, fateOf, sayOf, yearsOf, keepUntil} = require('./solio-receipt-tax.cjs');
const {meet, matchOf, place, twins, twinOf, twinFor, isNote, lone, oneShop, noted, better} = require('./solio-receipt-match.cjs');
const {gap, shift, kindAt} = require('./solio-tax-days.cjs');
const {OUT_CATS, catOf, near, placeKey} = require('./solio-tax-words.cjs');
const {open, ASKS} = require('./solio-tax-domain.cjs');
const T = require('./solio-tax-takes.cjs');

const EXT = Object.freeze(['jpg', 'jpeg', 'png', 'heic', 'heif', 'webp']), NONE = Object.freeze([]);
/* 한 번에 받는 사진, 한 번에 보이고 맞다고 하시는 목록, 장부의 판에서 목록마다 한 번에 보이는 줄(판 하나에 설 단추는 예순까지다), 읽은 값을 모아 적는 수. 적을 때마다 되돌리기 자리를 하나씩 쓴다(스무 자리) */
const MANY = 100, LIST = 40, ROWS = Object.freeze({met: 20, dup: 20, none: 10}), SAVE = 10, VIEW = 1100;
/* 계정이 바뀌었거나 자료를 지우는 중이다. 하던 일을 놓는다 */
const GONE = new Set(['AUTH_CHANGED', 'DATA_DELETING', 'NOT_AVAILABLE', 'CLOSED']);

const SELLERS = ['', 'simple', 'free'], ID = {id: T.KEY};
const takes = Object.freeze({
  take: {paths: T.PATHS}, pick: {}, paste: {},
  ok: {...ID, date: T.DAY, name: T.text(60), no: T.text(20), g: T.WON, vat: T.may(T.WON), free: T.may(T.WON), pay: T.one(...PAYS), cat: T.may(T.one(...OUT_CATS)), seller: T.may(T.one(...SELLERS)), back: T.may(T.BOOL)},
  okAll: {ids: T.list(T.KEY, LIST)}, sort: {...ID, pay: T.may(T.one(...PAYS)), back: T.may(T.BOOL), cat: T.may(T.one(...OUT_CATS)), seller: T.may(T.one(...SELLERS))},
  no: ID, erase: ID, apart: {...ID, on: T.may(T.BOOL)}, two: ID, show: ID, see: ID, next: ID, each: {}, more: {list: T.one(...Object.keys(ROWS))}, seen: {},
});

/* ── 순수한 셈 ── */
/* 분류를 적어 두는 영수증인가. 카드 전표와 계산서의 분류는 장부가 가게 이름으로 정하지만, 접대라고 하신 것은 부가세를 빼면 안 되어 무엇으로 내셨든 적어 둔다 */
const needsCat = (pay, cat) => isPlain(pay) || pay === 'home' || cat === '접대';
/* 영수증을 받은 차례로 세운다. 장부는 적은 차례로 주는데, 뺐다가 되돌리신 것은 맨 뒤에 다시 적힌다. 차례가 바뀌면 같은 거래의 여러 장 가운데 남기는 장이 바뀌어, 되돌리셔도 앞의 장부로 돌아가지 않는다 */
const SORTED = new WeakMap();
function slipsOf({slip: list = NONE}) {
  let v = SORTED.get(list); if (!v) SORTED.set(list, v = list.some((x, i) => i && list[i - 1].at > x.at) ? [...list].sort((p, q) => (p.at < q.at ? -1 : p.at > q.at ? 1 : 0)) : list);
  return v;
}
/* 새로 받는 것마다 줄 차례. 한꺼번에 놓으셔도, 이 PC의 시계가 뒤로 가도 앞서 받은 것보다 늘 뒤다 */
const turnsOf = (slips, now) => { let n = Math.max(+now, (Date.parse(slips.at(-1)?.at) || 0) + 1); return () => new Date(n++).toISOString(); };
/* 비어 있는 칸은 적지 않는다. 부가세 0원은 「0원」이라고 적힌 것이라 남긴다 */
const bare = o => Object.fromEntries(Object.entries(o).filter(([k, v]) => v !== undefined && v !== null && v !== '' && v !== false && !((k === 'free' || k === 'whole') && !v)));
const KEEP = ['date', 'time', 'name', 'no', 'boss', 'g', 'vat', 'free', 'ap', 'card', 'pay', 'seller', 'back', 'eat'];
const valueOf = v => bare(Object.fromEntries([...KEEP, 'cat'].map(k => [k, v[k]])));
/* 장부에 적을 꼴로. 부가세를 빼 주지 않는 종류에는 부가세와 면세 금액을 적지 않는다 */
const valOf = v => valueOf(['card', 'proof', 'bill'].includes(v.pay) ? v : {...v, vat: undefined, free: 0});
/* 맞다고 하신 slip. slip: 앞의 것, val: 맞다고 하신 값 */
const jot = ({at, apart, two}, val) => bare({at, state: 'ok', val, apart, two});
/* 이 장(c)을 val로 맞다고 하실 때 적을 것. → Map(id → slip). 다른 장에서 접대라고 하셔서 접대로 서 있던 것(host)을 이 장에서 바꾸셨으면, 그 장의 말도 함께 거둔다. 안 그러면 바꾸신 것이 먹지 않는다 */
function marks(slips, c, val) {
  const {id} = c.x, slip = slips.find(y => y.id === id), out = new Map([[id, jot(slip, val)]]), me = {...val, id, two: slip.two};
  if (c.host && val.cat !== '접대') for (const {id: k, ...y} of slips) if (y.state === 'ok' && k !== id && y.val.cat === '접대' && twinOf({...y.val, id: k, two: y.two}, me)) out.set(k, {...y, val: bare({...y.val, cat: ''})});
  return out;
}
/* 장부에 적을 수 있는 값인가. → 고치실 곳을 말하는 글. 괜찮으면 '' */
function wrongIn(v, {today, mine = ''}) {
  if (!v.date) return '날짜를 적어 주세요.';
  if (v.date > today) return '아직 오지 않은 날짜입니다. 영수증의 날짜를 다시 확인해 주세요.';
  if (gap(v.date, today) > 366 * 5) return '다섯 해가 넘은 영수증입니다. 영수증의 날짜를 다시 확인해 주세요.';
  if (!v.name) return '가게 이름을 적어 주세요.';
  if (v.no && !validNo(v.no)) return '사업자번호가 맞지 않습니다. 영수증에 적힌 열 자리를 다시 확인해 주세요. 적혀 있지 않으면 비워 두시면 됩니다.';
  if (v.no && v.no === mine) return '우리 가게의 사업자번호입니다. 물건을 산 곳의 번호를 적어 주세요. 손님께 드린 영수증이면 빼 주세요.';
  if (!(v.g > 0)) return '합계를 적어 주세요.';
  if (v.free > v.g) return '면세로 산 금액이 합계보다 큽니다. 합계와 면세 금액을 다시 확인해 주세요.';
  // 면세가 섞였으면 부가세는 나머지에만 붙는다. 물건마다 올린 끝수만큼은 봐주되, 산 금액이 작으면 그만큼 적게 봐준다
  const taxed = v.g - (v.free || 0); if (v.vat > (taxed && taxed / 11 + Math.min(30, 1 + taxed / 1000))) return v.free ? '부가세는 면세로 산 것을 뺀 금액의 11분의 1을 넘지 않습니다. 합계와 면세 금액, 부가세를 다시 확인해 주세요.' : '부가세는 합계의 11분의 1을 넘지 않습니다. 합계와 부가세를 다시 확인해 주세요.';
  // 파는 사업자의 등록번호는 세금계산서와 계산서에 꼭 적을 것이다(부가가치세법 제32조 제1항 제1호, 소득세법 시행령 제211조 제1항 제1호)
  if ((v.pay === 'bill' || v.pay === 'note') && !v.no) return `${v.pay === 'bill' ? '세금계산서' : '계산서'}에는 파는 곳의 사업자번호가 꼭 있어야 합니다. 번호를 적어 주세요. 번호가 없는 종이면 영수증 종류를 간이영수증으로 바꿔 주세요.`;
  if (v.back && needsCat(v.pay)) return '현금으로 돌려받으신 것은 장부에 따로 적지 않습니다. 앞서 넣으신 영수증을 고치거나 빼 주세요.';
  return '';
}

/* 사업자번호로 아는 가게. 글자 인식은 가게 이름을 가장 자주 틀린다. 카드 내역이나 전에 확인하신 영수증에 같은 번호가 있으면 그 이름과 분류를 쓴다 */
/* 두 이름이 부가세를 달리 가르는가. 「가온」이 「가온미용실」이 되었으면 이제 부가세를 빼 주지 않는 곳이다. 흐리게 읽은 이름은 빼 주지 않는 곳이라고 말할 때만 듣는다 */
const partly = (read, known, clear) => (never(read) ? !never(known) : clear && never(known)) || (clear && !!catOf(read) && catOf(read) !== catOf(known));
const NAMES = new WeakMap(), namesIn = raws => { let m = NAMES.get(raws); if (!m) { NAMES.set(raws, m = new Map()); for (const r of raws) if ((r.kind === 'biz' || r.kind === 'ii') && r.no && r.name && !r.month) m.set(r.no, {name: r.name}); } return m; };
/* 맞다고 하신 영수증 가운데 장부에 적을 것(on), 파일에서 찾은 같은 결제(met), 두 번 찍으신 것(dup), 사업자번호마다 맞다고 하신 것들(shops). 카드 내역과 계산서에 이미 있는 것은 적지 않고, 통장에서 나간 돈만 있는 것은 적는다.
   lines: 장부에 더할 줄, put: 그 가운데 카드 줄을 세울 때 준 것(place), treats: 카드 내역의 거래에 접대라고 덧붙인 것의 id, fate: 그 영수증이 장부에서 되는 것. 받은 영수증과 파일의 줄이 그대로면 앞의 답을 그대로 쓴다.
   같은 거래의 영수증 가운데 한 장에라도 접대라고 하셨으면 남기는 장도 접대다. 카드 영수증에는 분류를 여쭙지 않아, 남기는 장에는 그 말이 없기도 하다.
   비용으로만 적은 것(lone)은 장부의 카드 줄이 아니라서, 그것을 돌려받으신 전표가 와도 장부는 산 것을 찾지 못한다. 그대로 두면 뺀 적 없는 부가세를 도로 더하니, 그런 전표(flat)에는 빼 주지 않은 것이라고 적는다. 장부가 부가세를 뺀 다른 산 것을 찾으면 그것을 따른다.
   장부가 옆의 결제와 갈라 세우지 못하는 영수증도 사라지지 않는다. 부가세를 빼지 않는 비용으로 적는다(alone). 돌려받은 전표는 비용이 아니라서 장부가 붙일 그 취소와 한 건으로 세었다고 목록에 보인다 */
const SETTLED = new WeakMap(), filed = met => !!met && met.kind !== 'bank', ALONE = Object.freeze({as: 'spend', vat: 0, type: '', deduct: '', why: '카드 내역과 겹침', fine: false, ask: false, look: false, say: '같은 날 같은 금액의 결제가 카드 내역에 더 있어 이 영수증과 가릴 수 없습니다. 부가세는 빼지 않고 비용으로만 적습니다.'});
function settle(things, raws) {
  const slips = slipsOf(things); let m = SETTLED.get(slips); if (!m) SETTLED.set(slips, m = new WeakMap());
  let s = m.get(raws); if (s) return s;
  const shops = new Map(), all = slips.filter(x => x.state === 'ok').map(x => ({...x.val, id: x.id, apart: !!x.apart, two: x.two || NONE})), dup = twins(all), host = new Set(all.filter(x => dup.has(x.id) && x.cat === '접대' && !x.back).map(x => dup.get(x.id)));
  const list = host.size ? all.map(x => (host.has(x.id) ? {...x, cat: '접대'} : x)) : all, one = list.filter(x => !dup.has(x.id)), met = meet(one, raws), {of} = met;
  for (const x of list) if (x.no) (shops.get(x.no) || shops.set(x.no, []).get(x.no)).push(x);
  const has = x => filed(of.get(x.id)), treat = one.filter(x => x.cat === '접대' && !x.back && of.get(x.id)?.kind === 'biz'), papers = [], put = [];
  const cut = x => raws.some(r => r.kind === 'ii' && r.g > 0 && r.no === x.no) || one.some(y => y.pay === 'bill' && !y.back && y.cat !== '접대' && y.no === x.no);
  const flat = new Set(one.filter(x => x.back && !has(x) && one.some(y => lone(y) && (!has(y) || (isNote(x.pay) && of.get(y.id).kind === 'biz')) && y.g >= x.g && y.date <= x.date && oneShop(y, x))).map(x => x.id)), fate = (x, kind) => fateOf(flat.has(x.id) ? {...x, flat: true} : x, kind);
  const line = (x, ...how) => ({...lineOf(x, ...how), ...(x.back ? {name: calledIn(x, raws, one.filter(y => !has(y) && !lone(y)), one.filter(lone))} : {})});
  for (const x of one) if (!has(x)) { const f = fate(x); if (f.as === 'bill') papers.push(line(x, f, f.deduct !== 'no' || cut(x))); else if (f.as === 'line') put.push([line(x, f), null, {ap: x.ap, card: x.card}]); }
  for (const x of treat) put.push([treatOf(x, met.rows.get(x.id)), met.rows.get(x.id)]);
  const {lines, stuck} = place(put, raws), alone = new Set();
  for (const x of one) if (stuck.has(x.id) && !has(x)) { if (!x.back) alone.add(x.id); else of.set(x.id, matchOf(stuck.get(x.id), false)); }
  m.set(raws, s = {list, dup, met, shops, on: one.filter(x => !has(x)), lines: [...papers, ...lines], put, treats: new Set(treat.map(x => x.id).filter(id => !stuck.has(id))), fate: (x, kind) => (alone.has(x.id) ? ALONE : fate(x, kind))});
  return s;
}
/* 돌려받은 전표를 장부에 낼 이름. 장부는 이름이 같은 곳에서 산 것만 찾아 그 답을 따른다(solio-tax-papers.cjs의 undone). 같은 곳이 카드 내역에는 다른 이름으로 적히고, 전표에는 지점 이름이 붙거나 한 글자가 다르게 읽힌다. 그래서 앞서 산 것(앞서 적으신 영수증 own과 파일의 줄)에 적힌 이름으로 낸다. 못 찾으면 뺐던 부가세를 도로 더하지 않거나, 뺀 적 없는 부가세를 더한다.
   금액이 꼭 같은 것은 비용으로만 적은 것(lones)뿐이면 그것을 물리신 것이다. 다른 것의 이름으로 내지 않는다 */
function calledIn(x, raws, own, lones) {
  const key = placeKey(x.name), paper = isNote(x.pay), was = v => !v.back && v.g >= x.g && v.date <= x.date && oneShop(v, x), last = list => list.reduce((a, r) => (!a || r.date >= a.date ? r : a), null);
  const rows = [...own.filter(y => isNote(y.pay) === paper), ...raws.filter(r => r.kind === (paper ? 'ii' : 'biz') && !r.month)].filter(was), same = rows.filter(r => r.g === x.g);
  if (rows.some(r => placeKey(r.name) === key) || (!same.length && lones.some(y => y.g === x.g && was(y)))) return x.name;
  return (last(same) || last(rows))?.name || x.name;
}
/* 카드 내역과 받은 계산서의 줄과 같은 꼴(solio-tax-read.cjs). 카드 줄의 출처는 place가 정한다.
   돌려받은 전표에는 접대나 간이과세 가게, 면세 가게라고 하셨어도 세액을 싣는다. 도로 더할지는 장부가 앞서 산 것을 따라 정한다. 0원으로 주면 앞서 뺀 부가세가 그대로 남는다.
   종이 계산서만은 산 것을 찾지 못해도 장부가 도로 더한다. 그래서 접대라고 하신 것과 비용으로만 적은 것을 돌려받으신 것은 같은 곳에서 산 계산서를 빼 준 적이 있을 때만(cut) 싣는다 */
function lineOf(x, f, cut = true) {
  const sign = x.back ? -1 : 1, paper = f.as === 'bill', vat = sign * vatOf(x);
  return {id: x.id, kind: paper ? 'ii' : 'biz', date: x.date, name: x.name, g: sign * x.g, ...(x.no ? {no: x.no} : {}), ...(x.eat && !paper ? {trade: EAT} : {}), ...(paper ? {src: 'receipt', item: ''} : x.pay === 'proof' ? {cash: true} : {}),
    ...(f.type === 'free' ? {vat: x.back && !paper ? vat : 0, type: 'free', ...(paper ? {free: true} : {})} : f.type === 'simple' ? {type: 'simple', ...(x.back ? {vat} : {})} : {vat: paper && f.deduct === 'no' && !cut ? 0 : vat, ...(f.deduct ? {deduct: f.deduct} : {}), ...(f.deduct === 'no' ? {why: f.why} : {})})};
}
const PROOF = {plain: '간이영수증', sent: '간이영수증', home: '소득공제용 현금영수증', card: '카드', proof: '현금영수증', bill: '세금계산서', note: '계산서'};
/* 카드 내역에 이미 있는 거래를 접대라고 하신 영수증. 그 거래의 부가세를 빼면 안 되니, 파일의 줄과 똑같은 줄에 「빼 주지 않음」만 적어 낸다. 장부가 한 결제로 합치면서 그 말을 따른다(solio-tax-papers.cjs의 joined). 세액을 싣지 않아 파일에 적힌 금액은 그대로다.
   받은 계산서가 있는 거래는 장부가 이 말을 듣지 않고 계산서대로 부가세를 뺀다(같은 파일의 bought). 종이로 뽑은 전자세금계산서(ii)는 덧붙일 줄도 없다. 그런 것과 제 결제에 붙일 길이 없는 것(place의 stuck)은 장부에서 분류를 바꾸시라고 화면이 말한다(stillCut) */
const treatOf = (x, r) => ({id: x.id, kind: 'biz', date: r.date, name: r.name, g: r.g, deduct: 'no', ...Object.fromEntries(['no', 'ap', 'card', 'cash', 'doubt'].filter(k => r[k]).map(k => [k, r[k]]))});
const lines = (things, raws) => settle(things, raws).lines;
/* 부가세를 빼 주지 않는 나간 돈. 통장에서 나간 돈이면 그 출금과 한 건으로 합치게 나간 금액과 받은 사람을 함께 준다. 현금으로 냈다고 두셨어도 통장에 그 가게로 나간 같은 금액이 있으면 그 돈으로 본다. 따로 세면 비용이 두 번 잡힌다. 카드나 계산서로 낸 접대도 체크카드나 이체로 나간 돈이면 그 출금과 한 건이다 */
function spends(things, raws) {
  const {on, met, fate} = settle(things, raws);
  return on.map(x => [x, fate(x), met.of.get(x.id)]).filter(([, f]) => f.as === 'spend')
    .map(([x, f, bank]) => ({id: x.id, date: x.date, name: x.name, g: x.g, cat: x.cat || catOf(x.name, x.eat ? EAT : '') || '그 밖에', why: f.why, say: f.say, proof: PROOF[x.pay], ...(bank || (!x.apart && (x.pay === 'sent' || !needsCat(x.pay))) ? {got: x.g, who: bank?.name || x.name} : {})}));
}

/* ── 장부에 선 거래 ── */
/* 이 영수증이 든 거래. 카드 내역이나 통장의 줄과 한 건이 되었으면 그 거래다 */
const OURS = 'receipt:', entryOf = (entries, id) => entries.find(e => e.id === OURS + id || e.raws.some(r => r.id === OURS + id)) || null;
/* 접대라고 하신 영수증이 붙은 파일의 거래(met)에서 부가세를 아직 빼고 있는가. 그러면 사장님이 장부에서 분류를 바꾸셔야 한다 */
const stillCut = (entries, met) => filed(met) && entries.some(e => e.ded && e.raws.some(r => r.id === met.id));
/* 이 영수증과 한 건이 된 다른 줄. 계산서의 대금을 카드나 계좌로 내신 것, 카드로 내신 것의 계산서, 간이영수증의 돈이 통장에서 나간 것이다. 종이로 함께 넣으신 다른 영수증일 수도 있다(part). 계산서가 있으면 부가세는 그 계산서대로 세니 그것부터 본다 */
const mateOf = (e, id) => (e && ['ii', 'biz', 'bank'].flatMap(k => e.raws.filter(r => r.kind === k && r.id !== OURS + id))[0]) || null, mateLine = r => ({...matchOf(r, true), ...(r.part ? {mine: true} : {})});
/* 돌려받은 전표에 적혀 있지 않은 부가세를 짐작해(vatOf) 도로 더했는가. 도로 더할지는 장부가 앞서 산 것을 따라 정한다. e: 그 전표가 든 거래, kind: 가게의 과세 종류 */
const guessed = (x, e, kind) => !!x.back && x.vat === undefined && kind !== 'free' && !!e?.ded;
/* 돌려받은 전표의 부가세를 짐작해 도로 더했거나, 산 것에서 뺀 적이 없어 더하지 않았을 때 화면에 설 말. f: 그 전표의 셈 */
const backSay = (x, e, f, kind) => (guessed(x, e, kind) ? GUESSED : f.say === FLAT && kind !== 'free' && !e?.ded ? FLAT : '');
/* 장부가 그 거래에 입힌 것. 앞서 하신 답과 같은 곳의 규칙까지 든다(solio-tax-answers.cjs). x: 영수증의 값. mate: 한 건이 된 다른 줄, food: 식사를 여쭙는 갈래인가. 식당의 영수증은 가게 이름이 달라도 같은 물음이라 그 답이 그대로 쓰인다 */
const howOf = (e, x, mate) => (e ? {own: !!e.own, open: !!(e.ask && e.open), word: (e.ask && !e.open && [ASKS[e.ask].a, ASKS[e.ask].b].find(([k]) => k === e.pick)?.[1]) || '', treat: e.cat === '접대' && x.cat !== '접대', off: !e.ded, once: mate?.kind === 'biz', food: e.ask === 'food' && !!(e.open || e.pick)} : {});
/* 이 영수증과 한 건으로 묶인 다른 영수증. 이 장이 남기는 장이 아니면 남기는 장이다 */
const twinIn = (s, id) => { const top = s.dup.get(id); return s.list.find(y => (top ? y.id === top : s.dup.get(y.id) === id)) || null; };
/* 이 장(x)이 장부에서 닿을 수 있는 것을 고르는 잣대. 장부는 금액이 같은 것끼리 한 건으로 묶는다. 다만 같은 가게의 계산서나 돌려받은 돈이 있으면(이 장이 그것이어도) 금액을 더하고 빼서도 맞춘다. 계산서 한 장의 대금을 나눠 내신 것과 일부만 돌려받으신 것이다(solio-tax-papers.cjs의 splitPays와 amountsOf).
   그때는 그 가게의 것 모두와, 그 계산서의 금액이거나 돌려받고 남은 금액인 것까지 고른다. 돌려받은 전표는 얼마나 오래전에 사신 것이든 장부가 찾는다. rows: 파일의 줄, vals: 적은 영수증의 값 */
const FAR = 120;
function kinOf(x, rows, vals) {
  const key = placeKey(x.name), [from, to] = [x.back ? '' : shift(x.date, -FAR), shift(x.date, FAR)], shop = v => v.date >= from && v.date <= to && ((!!x.no && v.no === x.no) || placeKey(v.name) === key || near(v.name, x.name));
  const bills = [...rows.filter(r => r.kind === 'ii'), ...vals.filter(v => isNote(v.pay))].filter(shop), backs = [...rows.filter(r => r.kind === 'biz' && r.g < 0), ...vals.filter(v => v.back)].filter(shop).sort((a, b) => (a.date < b.date ? -1 : 1));
  if (!bills.length && !backs.length && !isNote(x.pay) && !x.back) return v => Math.abs(v.g) === x.g;
  const sums = new Set([x.g, ...bills.map(v => Math.abs(v.g))]); let left = x.g; for (const v of backs) { const g = Math.abs(v.g); left -= g; sums.add(x.g - g).add(left); }
  return v => sums.has(Math.abs(v.g)) || ((!v.kind || v.kind === 'biz' || v.kind === 'ii') && shop(v));
}
/* 이 장(c)을 이대로 맞다고 하시면 어떻게 되는가. 누르신 뒤에 세는 것과 같은 함수로 장부를 작게 세워 보아, 누르시기 전의 말이 장부와 어긋나지 않게 한다. 닿을 수 있는 것(kinOf)만 함께 세운다.
   → s: 그때의 settle, mate: 장부가 이 장과 한 건으로 묶는 다른 줄(mateOf), how: 장부가 입힐 것(howOf). 파일의 거래와 한 건이거나 두 번 찍으신 것이면 따로 서지 않아 없다, hand: 접대라고 하셨는데도 그 거래의 부가세가 빠지는가(stillCut), tied: 부가세 칸을 고치셔도 옆의 것과 묶여 있는가, same(more): 그때 장부가 입힐 것
   alone(more, by): 이 장 하나만 있는 장부가 입힐 것. 날짜나 합계를 고치시면 한 건이던 것과 갈라져 이렇게 선다. 앞서 정하신 답과 같은 곳의 규칙은 여기에도 입혀지지만, 한 건이던 통장 줄에 하신 답은 들지 않는다. more: 고치신 칸, by: 쓸 규칙 */
function ahead(b, c) {
  const {x} = c, slips = slipsOf(b.things), {read, raws, manual = NONE, choices, rules, prefs} = b.data, ruling = prefs.rule ? rules : new Map(), rows = raws.filter(r => r.part !== 'receipt'), kin = kinOf(x, rows, slips.filter(y => y.state === 'ok').map(y => y.val)), files = rows.filter(kin), hand = manual.filter(kin);
  /* things: 함께 세울 영수증, seen: 맞춰 볼 파일의 줄, more: 장부에 세울 다른 줄과 규칙 */
  const stand = (things, seen, more) => open({raws: [...(more.raws || NONE), ...settle(things, seen).lines.map(l => ({time: '', ...l, id: OURS + l.id, part: 'receipt'}))], spends: spends(things, seen).map(v => ({...v, part: 'receipt'})), manual: more.manual || NONE, choices, rules: more.rules || ruling, me: prefs.owner, kinds: b.kinds}).entries;
  const stood = v => { const put = marks(slips, c, valOf(v)), things = {slip: slips.filter(y => put.has(y.id) || (y.state === 'ok' && kin(y.val))).map(y => (put.has(y.id) ? {...put.get(y.id), id: y.id} : y))}; const all = stand(things, read, {raws: files, manual: hand}); return {s: settle(things, read), all, e: entryOf(all, x.id)}; };
  const {s, all, e} = stood(x), met = s.met.of.get(x.id), out = s.dup.has(x.id) || filed(met), mate = out ? null : mateOf(e, x.id);
  return {s, mate, hand: stillCut(all, met), how: out ? null : howOf(e, x, mate), tied: !out && (!!mate || s.fate(x) === ALONE), same: more => howOf(stood({...x, ...more}).e, x, mate),
    alone: (more, by) => { const v = {...x, ...more}; return howOf(entryOf(stand({slip: [{...marks(slips, c, valOf(v)).get(x.id), id: x.id}]}, NONE, {rules: by}), x.id), v); }};
}
/* 파일의 거래와 한 건으로 세던 다른 영수증이, 이 장(id)이 그 자리에 앉아 따로 서게 되었는가. was: 앞의 settle, now: 뒤의 settle. 없으면 null */
const pushed = (was, now, id) => { const g = now.list.find(y => y.id === id)?.g; return now.list.find(y => y.id !== id && y.g === g && was.met.of.has(y.id) && !now.met.of.has(y.id) && !now.dup.has(y.id)) || null; };

/* eyes: 글자 읽는 자리를 만드는 것, small: 읽는 자리가 보기 사진을 못 만들 때(맥) 운영체제가 만드는 작은 그림 */
function createReceipt({eyes: hire = createEyes, small = thumb} = {}) {
  let eyes = null, blind = false;
  const seeing = () => (eyes ||= hire()), able = () => !blind && seeing().able;
  /* 앱을 켜 둔 동안만 쥐는 것. made: 이번에 읽은 사진. 파일을 읽는 동안에는 화면이 앞의 장부를 보므로 앱을 켜 둔 동안 쥔다, fresh: 그 가운데 아직 적지 못한 것, queue: 읽을 차례, n과 of: 이번에 읽은 장수와 읽을 장수, later: 뒤로 미루신 것, see: 고치려고 펼치신 것, each: 한 장씩 보시겠다고 하신 것, fix: 고르신 종류와 분류, last: 마지막에 넣으신 사진들의 결과, view: 보이고 있는 사진, from: 장부의 판에서 목록마다 몇 번째부터 보이는가, swept: 켜고 처음 하는 정리를 했는가, lost: 받다가 끊겨 되살릴 사진이 있을 수 있는가, line: 사진을 받는 차례, taking: 받는 중인가, turn: 장마다 덮은 횟수(화면이 덮은 장에 적다 마신 글을 다시 보이지 않게 칸의 열쇠에 붙인다) */
  const seat = (kit, a) => { const h = kit.hold(a); if (!h.made) Object.assign(h, {made: new Map(), fresh: new Set(), queue: [], waits: new Set(), tried: new Set(), n: 0, of: 0, busy: false, later: [], see: '', each: false, fix: new Map(), last: null, view: null, from: {met: 0, dup: 0, none: 0}, swept: false, lost: false, line: Promise.resolve(), taking: false, turn: new Map()}); return h; };
  const fileOf = (kit, a, p, view = false) => path.join(kit.folder(a, '영수증'), view ? `${p.id}_보기.jpg` : `${p.id}.${p.ext}`);
  const photosOf = (h, things) => new Map([...(things.photo || NONE).map(p => [p.id, p]), ...h.made]);
  const ready = p => !p || !!p.read || !!p.fail || !able();
  const mineOf = b => b.data.prefs.owner?.no || '';

  /* 쓰다 만 것이 남지 않게 다 쓴 뒤에 이름을 붙인다 */
  const MAKING = '.만드는중_', AGAIN = '.다시_';
  const markOf = (kit, a, id) => path.join(kit.folder(a, '영수증'), AGAIN + id);
  function keep(file, bytes) {
    if (fs.lstatSync(file, {throwIfNoEntry: false})?.size === bytes.length) return;
    const making = path.join(path.dirname(file), MAKING + randomUUID());
    try { fs.writeFileSync(making, bytes, {flag: 'wx', mode: 0o600}); fs.renameSync(making, file); } catch (e) { try { fs.rmSync(making, {force: true}); } catch { /* 이름이 붙지 않은 것이라 아무도 읽지 않는다 */ } throw e; }
  }
  /* 표시는 slip을 적은 뒤에만 지운다. 못 지운 것은 다음에 켤 때 지운다. slip이 있으면 남아 있어도 아무 일도 하지 않는다 */
  function unmark(kit, a, ids) { for (const id of ids) try { fs.rmSync(markOf(kit, a, id), {force: true}); } catch (e) { if (GONE.has(e?.code)) throw e; } }
  /* 앱을 켜고 처음 한 번 하는 정리. 빼신 영수증의 사진(photo만 있는 것)을 지운다. 그 뒤에 빼신 것은 되돌리실 수 있게 다음에 켤 때까지 둔다.
     폴더에는 있는데 받은 적이 적혀 있지 않은 사진은 받다가 앱이 꺼졌거나 계정이 바뀐 것이다. 지우면 하나뿐인 원본을 잃으니 되살려 여쭌다. 빼셨다가 다시 넣으신 사진은 photo가 남아 있어 그것만으로는 모르니, 받을 때 표시(AGAIN)를 남겨 두고 본다.
     켜 둔 동안 받다가 끊긴 것(lost)도 되살리되, 그때는 아무것도 지우지 않는다. 받는 중에는 하지 않는다. 막 보관한 사진을 끊긴 것으로 알게 된다.
     사진을 한 번도 넣지 않은 장부에는 폴더도 만들지 않는다(kit.folder는 없으면 만든다). → 되살린 장수 */
  function sweep(kit, a) {
    const h = seat(kit, a), first = !h.swept; if (h.taking || (!first && !h.lost)) return 0; h.swept = h.lost = true;
    const {things} = kit.book(a), photos = things.photo || NONE; if (!photos.length && !fs.existsSync(path.join(a.root, '영수증'))) { h.lost = false; return 0; }
    const turn = turnsOf(slipsOf(things), kit.clock()), slips = new Set(slipsOf(things).map(x => x.id)), known = new Set(photos.map(p => p.id)), dir = kit.folder(a, '영수증'), back = [], marks = new Set();
    for (const name of fs.readdirSync(dir)) {
      if (name.startsWith(AGAIN)) marks.add(name.slice(AGAIN.length));
      const [, id, ext] = /^([0-9a-f]{32})\.(jpg|png|webp|heic)$/.exec(name) || []; if (id && !known.has(id)) back.push({id, ext, name: '받다가 끊긴 사진', size: fs.statSync(path.join(dir, name)).size, at: kit.clock().toISOString()});
      // 이름이 붙지 않은 것은 쓰다 만 것이라 열리지 않는다
      if (first && name.startsWith(MAKING)) try { fs.rmSync(path.join(dir, name), {force: true}); } catch (e) { if (GONE.has(e?.code)) throw e; /* 다음에 켤 때 지운다 */ }
    }
    for (const p of photos) if (marks.has(p.id) && !slips.has(p.id)) back.push(p);
    const done = !first ? NONE : photos.filter(p => !slips.has(p.id) && !marks.has(p.id)).filter(p => { try { for (const view of [true, false]) fs.rmSync(fileOf(kit, a, p, view), {force: true}); return true; } catch (e) { if (GONE.has(e?.code)) throw e; return false; } });
    if (done.length || back.length) kit.many(a, w => { for (const p of done) w.put('photo', p.id, undefined); for (const p of back) { if (!slips.has(p.id)) w.put('slip', p.id, {at: turn(), state: 'wait'}); w.put('photo', p.id, p); } });
    unmark(kit, a, marks); h.lost = false; return back.length;
  }

  /* ── 읽기. 뒤에서 한 장씩 ── */
  function wake(kit, a, h, slips, photos) {
    if (!able()) return;
    for (const x of slips) { const p = x.state === 'wait' && !h.waits.has(x.id) ? photos.get(x.id) : null; if (p && !ready(p)) { h.waits.add(p.id); h.queue.push(p); h.of++; } }
    if (h.queue.length && !h.busy) { h.busy = true; void run(kit, a, h); }
  }
  /* 읽은 것을 장부에 적는다. 못 적었으면 쥐고 있다가 다음에 함께 적는다. 앱을 끄시면 다음에 다시 읽는다 */
  function save(kit, a, h) {
    if (h.fresh.size) kit.many(a, w => { for (const id of h.fresh) w.put('photo', id, h.made.get(id)); }); h.fresh.clear();
  }
  async function readOne(kit, a, p) {
    const {data, things} = kit.book(a), opts = {today: kit.today(), mine: data.prefs.owner?.no || ''}, bytes = await fsp.readFile(fileOf(kit, a, p));
    // 이름은 가장 자주 틀리지만, 전에 확인하신 가게면 번호로 안다. 글자는 또렷한데 가게 이름인지 모르는 것(vague)은 더 읽어도 달라지지 않는다
    const got = await seeing().look(bytes, {enough: looks => { const {sure, no, vague} = readReceipt(looks, opts); return ['date', 'no', 'g', 'vat', 'pay'].every(k => sure[k]) && (!!sure.name || vague || settle(things, data.read).shops.has(no)); }});
    if (!kit.same(a)) throw Object.assign(new Error('AUTH_CHANGED'), {code: 'AUTH_CHANGED'});
    try { if (got.view) keep(fileOf(kit, a, p, true), got.view); } catch (e) { if (GONE.has(e?.code)) throw e; /* 보기 사진이 없으면 원본을 여시면 된다 */ }
    const {sure, blank, own, vat, ...read} = readReceipt(got.looks, opts);
    return {...(got.taken ? {taken: got.taken} : {}), read: {...bare({...read, own, blank}), ...(vat === null ? {} : {vat}), sure: bare(sure)}};
  }
  async function run(kit, a, h) {
    let gone = false;
    try {
      await null;
      for (let p; (p = h.queue[0]);) {
        // 읽기를 기다리는 사이에 빼신 것은 읽지 않는다
        const live = kit.same(a) && slipsOf(kit.book(a).things).some(x => x.id === p.id && x.state === 'wait'); let got = null;
        if (live) try { got = await readOne(kit, a, p); } catch (e) {
          // 읽는 자리가 닫혔으면 다음에 그릴 때 새로 켜서 다시 읽는다. 다시 해도 닫히면 못 읽은 것으로 둔다. 안 그러면 끝없이 켜고 끈다
          if (GONE.has(e?.code) && !(e.code === 'CLOSED' && h.tried.has(p.id))) { gone = e.code !== 'CLOSED'; h.tried.add(p.id); return; }
          // 이 PC에 한국어 글자 인식이 없다. 사진은 그대로 두고 손으로 적으시게 한다. 다음에 앱을 켤 때 다시 본다
          if (e?.code === 'UNSUPPORTED') { blind = true; return; }
          // PC가 바빠 늦은 것일 수 있어 맨 뒤에서 한 번만 더 읽는다
          if (['TIMEOUT', 'UNREAD'].includes(e?.code) && !h.tried.has(p.id)) { h.tried.add(p.id); h.queue.push(h.queue.shift()); continue; }
          got = {fail: e?.code === 'ENOENT' ? 'LOST' : ['HEIC', 'IMAGE'].includes(e?.code) ? e.code : 'UNREAD'};
        }
        if (!kit.same(a)) return;
        h.queue.shift(); h.waits.delete(p.id); h.n++;
        if (got) { h.made.set(p.id, {...p, ...got}); h.fresh.add(p.id); }
        if (!h.queue.length || h.fresh.size >= SAVE) save(kit, a, h);
        kit.changed(a);
      }
    } catch (e) { gone = GONE.has(e?.code); /* 못 적은 것은 쥐고 있다가 다음에 함께 적는다 */ } finally {
      Object.assign(h, {busy: false, queue: [], n: 0, of: 0}); h.waits.clear();
      // 이제 쓸 수 없는 자리면 다시 그리라고 하지 않는다. 그리면 또 읽으려 들어 끝나지 않는다
      if (!gone && kit.same(a)) kit.changed(a);
    }
  }

  /* ── 여쭐 것 한 장 ── */
  function cardOf(kit, h, b, s, slip, photos, before) {
    const photo = photos.get(slip.id), today = b.today, mine = mineOf(b), {sure: read = {}, own = false, blank = false, vague = false, ...got} = photo?.read || {}, again = slip.state === 'ok', sure = again ? Object.fromEntries(KEEP.map(k => [k, true])) : {...read}, fix = h.fix.get(slip.id) || {}, v = {pay: 'plain', ...(again ? slip.val : blank ? {} : got), ...fix}; // 영수증으로 보이지 않는 사진의 글자는 칸에 채우지 않는다
    for (const k of Object.keys(fix)) sure[k] = true;
    // 날짜를 못 읽었으면 사진을 찍은 날로 채우고 그렇게 말한다
    const dated = !v.date && !!photo?.taken && photo.taken <= today && gap(photo.taken, today) <= 366; if (dated) v.date = photo.taken;
    // 전에 맞다고 하신 가게면 그 이름을 쓴다. 사진에서 그때와 똑같이 읽혔으면 그때 고치신 이름이 맞다. 다만 이번에 또렷이 읽은 이름이 그 이름과도, 그때 읽은 이름과도 다르면 상호를 바꾼 것일 수 있다. 읽은 대로 두고 여쭌다
    const seen = v.name || '', clear = !!sure.name, was = y => photos.get(y.id)?.read?.name || '', met = (v.no && !again && s.shops.get(v.no)) || NONE, same = seen ? met.findLast(y => was(y) === seen) : null, told = same || (clear ? met.findLast(y => [y.name, was(y)].some(n => n && sameName(n, seen))) : met.at(-1));
    // 카드 내역에만 있는 이름은 영수증과 다르게 적히기도 해서, 솔리오가 이름을 또렷이 읽지 못했을 때만 쓴다
    const known = told || (v.no && !again && !clear ? namesIn(b.data.read).get(v.no) : null);
    // 이번에 더 길게 읽혔으면 그것을 쓴다(「가온」이라고 하셨는데 「가온미용실」이라고 읽힌 것). 또렷이 읽었지만 가게 이름인지 모르는 글이 확인하신 이름과 다르면, 확인하신 이름을 채우고 상호를 바꾼 것은 아닌지 여쭌다
    if (known) { const longer = !same && clear && seen.length > known.name.length && seen.replace(/\s/g, '').includes(known.name.replace(/\s/g, '')); v.name = longer ? seen : known.name; sure.name = !!same || (!partly(seen, known.name, clear || vague) && !(vague && told && ![told.name, was(told)].some(n => n && sameName(n, seen)))); } else if (met.length) sure.name = false;
    const kept = again ? s.list.find(y => y.id === slip.id)?.cat || '' : '', cat = fix.cat || kept; if (needsCat(v.pay, cat)) v.cat = cat || (told || met.at(-1))?.cat || (v.name && catOf(v.name, v.eat ? EAT : '')) || '재료와 상품'; else delete v.cat;
    const x = {...valueOf(v), id: slip.id, apart: !!slip.apart, two: slip.two || NONE}, fail = photo ? photo.fail || (photo.read ? '' : 'BLIND') : 'LOST';
    // 지금 누르시면 묶일 짝부터 본다. 없으면 앞서 여쭙는 장(before)까지 함께 본다. 이미 적은 것을 고치시는 중이면, 정말 한 건으로 묶인 것만 짝이라고 말한다(twinIn)
    const twin = again ? null : twinFor(x, s.list) || (before.length ? twinFor(x, [...s.list, ...before]) : null);
    // 계산대 영수증을 먼저 넣고 카드 영수증을 나중에 넣으셨으면, 나중 것이 부가세를 빼 주는 증빙이다. 빼시라고 하지 않고 앞의 것과 바꿔 적는다. 앞의 것에 접대라고 하셨으면 이것도 접대다. 앞의 것이 이미 카드 내역의 거래와 한 건이면 바꿀 것이 없다
    const swap = !!twin && needsCat(twin.pay) && !isPlain(x.pay) && better(x, twin) && !filed(s.met.of.get(twin.id)), host = again ? kept === '접대' && slip.val.cat !== '접대' : swap && twin.cat === '접대' && !x.back; if (host && !again && !fix.cat) x.cat = '접대';
    return {swap, host, x, sure, dated, again, fail, whole: again ? 0 : got.whole || 0, blank: !again && (blank || !photo?.read), own: !again && own, twin, seller: !!(got.seller || fix.seller || (again && slip.val.seller)), wrong: wrongIn(x, {today, mine})};
  }
  /* 장부에 직접 적으신 지출 가운데 같은 금액의 것. 하루 차이까지 본다 */
  const handOf = (b, x) => { const e = x.date && x.g ? b.entries.find(v => v.mine && v.io === 'out' && v.g === x.g && Math.abs(gap(v.date, x.date)) <= 1) : null; return e ? {date: e.date, name: e.name, g: e.g} : null; };
  /* 이 영수증을 빼도 장부에 남는 것. twin: 같은 거래의 다른 영수증, biz와 ii: 카드 내역과 받은 계산서에 있는 그 거래(장부가 스스로 한 건으로 묶은 것도 든다), bank: 통장에서 나간 그 돈, none: 처음부터 장부에 세지 않은 접대. 없으면 ''.
     같은 거래의 다른 영수증이 비용이 되지 않는 접대뿐이거나, 남은 영수증이 파일에 따로 있던 거래와 한 건이 되면 그 거래는 남지 않는다. 그래서 이 장을 뺀 채로 다시 세어 본다 */
  function keptBy(b, s, id) {
    const x = s.list.find(y => y.id === id), met = s.met.of.get(id), top = k => s.dup.get(k) || k, mates = new Set(s.list.filter(y => y.id !== id && top(y.id) === top(id)).map(y => y.id));
    if (mates.size) { const rest = settle({slip: slipsOf(b.things).filter(y => y.id !== id && y.state === 'ok' && y.val.g === x.g)}, b.data.read); if (rest.list.some(y => mates.has(y.id) && !rest.dup.has(y.id) && (filed(rest.met.of.get(y.id)) ? filed(s.met.of.get(top(id))) : rest.fate(y).as !== 'none'))) return 'twin'; }
    const mate = mateOf(entryOf(b.entries, id), id); return filed(met) ? met.kind : s.fate(x).as === 'none' ? 'none' : mate?.part ? 'twin' : mate?.kind || '';
  }
  /* 여쭐 것 모두. 받은 차례다. 카드 내역의 줄은 이미 장부에 적은 영수증부터 앉힌다. 여기서 찾은 것(met)은 또렷한 것을 가리고 목록에 보이는 데 쓴다 */
  function cardsOf(kit, a, b, h) {
    const slips = slipsOf(b.things), photos = photosOf(h, b.things), s = settle(b.things, b.data.read), cards = [], before = [];
    for (const slip of slips) { const p = photos.get(slip.id); if (slip.state === 'wait' ? !ready(p) : slip.id !== h.see) continue; const c = cardOf(kit, h, b, s, slip, photos, before); cards.push(c); if (!c.again && c.x.g) before.push(c.x); }
    const {of} = meet(cards.filter(c => !c.again && !c.twin).map(c => c.x), b.data.read, s.met.took);
    for (const c of cards) {
      const {x} = c; c.met = of.get(x.id) || null;
      // 통장에서 그 가게로 나간 돈이 있으면 계좌로 보내신 것이다. 고르신 것이 있으면 그대로 둔다
      if (c.met?.kind === 'bank' && x.pay === 'plain' && !c.again && !h.fix.get(x.id)?.pay) x.pay = 'sent';
      c.hand = handOf(b, x);
      // 솔리오가 또렷하게 읽었고 더 여쭐 것이 없는가. 간이영수증은 무엇을 사셨는지까지 여쭈고, 종이 계산서는 우리가 끊어 드린 것일 수도 있어 늘 한 장씩 본다. 계산서를 받고 카드로 내신 것도 장부가 한 건으로 묶는다고 한 장씩 말한다
      c.clear = !c.again && !c.fail && !c.blank && !c.own && !c.twin && !c.hand && !c.wrong && !x.back && (x.pay === 'card' || x.pay === 'proof') && !needsCat(x.pay, x.cat) && !!x.no && (!c.met || c.met.sure) && ['date', 'name', 'no', 'g', 'vat', 'free', 'pay'].every(k => c.sure[k]) && !noted(x, b.data.read, s.list);
    }
    return {cards, photos, slips, s};
  }

  /* 보일 사진. 읽을 때 만들어 둔 작은 그림이고, 없으면 운영체제에 부탁해 다음에 그릴 때 보인다 */
  function srcFor(kit, a, h, p) {
    if (!p) return ''; if (h.view?.id === p.id) return h.view.src;
    const url = jpg => 'data:image/jpeg;base64,' + jpg.toString('base64'), view = h.view = {id: p.id, src: ''};
    try { view.src = url(fs.readFileSync(fileOf(kit, a, p, true))); } catch {
      void (async () => { const jpg = await small(fileOf(kit, a, p), VIEW); if (!jpg?.length || !kit.same(a)) return; view.src = url(jpg); keep(fileOf(kit, a, p, true), jpg); kit.changed(a); })().catch(() => { /* 보기 사진 없이 원본을 여시면 된다 */ });
    }
    return view.src;
  }

  /* 해마다의 합계(solio-receipt-tax.cjs의 yearsOf). vat: 영수증 덕분에 낼 부가세에서 뺀 금액. 장부가 빼 주기로 한 거래만 더한다. 간이과세자는 산 금액의 0.5%를 뺀다(부가가치세법 제63조 제3항) */
  const YEARS = new WeakMap();
  function totalsOf(b, s) {
    let y = YEARS.get(b); if (y) return y;
    // 장부에서 개인 돈이라고 정하신 영수증은 비용이 아니라서 가산세도 붙지 않는다. 계산서가 있는 거래의 카드 영수증은 그 계산서로 세니 여기서는 더하지 않는다
    const at = new Map(); for (const e of b.entries) for (const {id} of [e, ...e.raws]) if (id.startsWith(OURS)) at.set(id.slice(OURS.length), e);
    YEARS.set(b, y = yearsOf(s.on.filter(x => mateOf(at.get(x.id), x.id)?.kind !== 'ii').map(x => [x, {...s.fate(x, kindAt(b.kinds, x.date)), own: !!at.get(x.id)?.own}]))); const small = new Map();
    for (const e of b.entries) { const k = e.date.slice(0, 4), kind = e.ded && y[k] && e.id.startsWith(OURS) && kindAt(b.kinds, e.date); if (kind === 'normal') y[k].vat = (y[k].vat || 0) + e.vat; else if (kind === 'simple') small.set(k, (small.get(k) || 0) + e.g); }
    // 장부도 한 해를 모아 한 번에 센다(solio-tax-vat.cjs). 거래마다 끝수를 버리면 물린 것이 딱 맞게 지워지지 않는다
    for (const [k, g] of small) y[k].vat = (y[k].vat || 0) + Math.trunc(g * .005);
    for (const [k, v] of Object.entries(y)) v.keep = keepUntil(k);
    return y;
  }
  /* 칸을 고치시는 동안 화면이 할 말. 고치신 값으로 본체에 다시 묻지 않고도 맞게 말하도록, 적힌 꼴마다 장부를 세워 보고 미리 준다. next: ahead의 답. 가게 이름을 못 읽어 세워 보지 못했으면 null
     look: 부가세와 번호를 다 적으셨을 때 부가세를 빼 주지 않는 업종인지 솔리오가 모르는가
     ways: 부가세를 빼 주는 종류의 날짜나 합계, 번호를 고치셨을 때. [읽은 이름 그대로일 때, 이름을 고치셨을 때] 저마다 [부가세가 없을 때, 부가세는 있고 번호가 없을 때, 둘 다 있을 때]. 이름을 고치시면 어디인지 모르는 곳으로 말한다. 식당의 영수증만은 이름이 달라도 같은 물음이다
     here: 부가세 칸만 고치셨을 때. 옆의 것과 묶인 것이 그대로일 때만 있다
     tiers: 간이영수증과 소득공제용. {at: 가르는 금액, say: 이름마다 [그 금액까지, 그보다 클 때]}
     shifts: 날짜를 고치시면 이 말들이 달라질 수 있는가. 앞서 정하신 답은 정하신 날 뒤의 거래에만 쓰고, 과세 유형은 해 가운데 바뀌기도 한다 */
  function saysOf(b, x, kind, next) {
    const say = (more, how, name = x.name) => sayOf(fateOf({...x, ...more, name}, kind), kind, how), alone = (...v) => next?.alone(...v) || {}, anew = how => ({...(x.eat && how.food ? how : {}), maybe: true}), vat = x.vat || 1, taxed = ['card', 'proof', 'bill', 'note'].includes(x.pay), rule = ruleAt(x.date), at = x.cat === '접대' ? rule.treat : rule.plain, list = taxed ? [{vat: 0}, {vat, no: ''}, {vat, no: x.no || '0'}] : [{g: at}, {g: at + 1}], hows = list.map(more => alone(more)), full = list.at(-1);
    const shifts = !!next && ((Array.isArray(b.kinds) && b.kinds.length > 1) || (!!b.data.prefs.rule && !!b.data.rules?.size && say(full, alone({...full, date: b.today})) !== say(full, alone(full, new Map()))));
    const both = [list.map((more, i) => say(more, hows[i])), list.map((more, i) => say(more, anew(hows[i]), ''))]; if (!taxed) return {shifts, tiers: {at, say: both}};
    return {shifts, look: fateOf({...x, ...full}, kind).look, ways: both, ...(next?.tied ? {here: list.map(more => sayOf(next.s.fate({...x, vat: more.vat}, kind), kind, next.same({vat: more.vat})))} : {})};
  }
  const recent = (p, q) => (p.date < q.date ? 1 : p.date > q.date ? -1 : 0);
  const brief = x => ({id: x.id, date: x.date, name: x.name, g: x.g, pay: x.pay});

  function snap(b, kit, a) {
    const h = seat(kit, a), before = photosOf(h, b.things); if (!h.swept || h.lost) setImmediate(() => { try { if (kit.same(a) && sweep(kit, a)) kit.changed(a); } catch { /* 다음에 그릴 때 다시 한다 */ } });
    wake(kit, a, h, slipsOf(b.things), before);
    const {cards, photos, slips, s} = cardsOf(kit, a, b, h), left = slips.filter(x => x.state === 'wait' && !ready(photos.get(x.id))).length;
    const later = list => list.map(c => [h.later.indexOf(c.x.id), c]).sort(([p], [q]) => p - q).map(([, c]) => c), odd = later(cards.filter(c => !c.clear && !c.again)), clear = later(cards.filter(c => c.clear)), again = cards.find(c => c.again);
    if (!clear.length) h.each = false;
    // 여쭐 것이 있는 장, 또렷한 장의 차례로 서고, 뒤로 미루신 장은 맨 뒤로 간다. 또렷한 것은 다 읽은 뒤에, 여럿이면 한 번에 보인다. 고치려고 펼치신 것이 있으면 그것부터다
    const line = later([...odd, ...(left ? NONE : clear)]), all = line[0]?.clear && !h.each && clear.length > 1, c = again || (all ? null : line[0]), day = c?.x.date || b.today, kind = kindAt(b.kinds, day);
    // 같은 거래의 영수증이 이미 있으면 빼시라고 말할 뿐이라, 맞춘 것(seen)은 말하지 않는다. 고치시면 따로 서니 미리 세어 두기는 한다. 못 읽은 날짜는 오늘로, 못 읽은 합계는 1원으로 세워 본다
    const x = c && {...c.x, date: day}, next = c?.x.name ? ahead(b, {...c, x: {...x, g: x.g || 1}}) : null, seen = next && c.x.date && c.x.g && (!c.twin || c.swap || c.again) ? next : null, met = seen?.s.met.of.get(x.id) || null, mate = seen?.mate, out = seen && pushed(s, seen.s, x.id), twin = c?.twin || (c?.again && seen ? twinIn(seen.s, x.id) : null);
    // flat: 돌려받은 전표인데 도로 더할 부가세가 없는가. 'shop': 면세 사업이라 늘 없다. 아니면 [부가세 칸이 비었을 때, 적혀 있을 때]. 앞서 산 것에서 부가세를 뺀 적이 없는지까지 장부를 세워 보고 안다. 날짜나 합계를 고치시면 앞서 산 것이 달라질 수 있다
    const flats = c?.x.back && next && kind !== 'free' ? [undefined, x.vat || 1].map(vat => !!next.same({vat}).off) : NONE, flat = c?.x.back && kind === 'free' ? 'shop' : flats.includes(true) ? flats : '';
    const now = c && {...bare({flat, again: c.again, dated: c.dated, own: c.own, fail: c.fail, blank: c.blank, seller: c.seller, whole: c.whole, easy: c.clear, more: !c.again && line.length > 1, turn: c && h.turn.get(c.x.id)}), id: c.x.id, file: photos.get(c.x.id)?.name || '', v: valueOf(c.x), sure: c.sure, ...(needsCat(c.x.pay, c.x.cat) ? {cats: OUT_CATS} : {}),
      ...bare({say: x.g ? sayOf((next?.s.fate || fateOf)(x, kind), kind, next?.how || next?.alone({}) || {}) : '', ...saysOf(b, x, kind, next)}), ...(met ? {met} : {}), ...(!met && mate ? {paid: mateLine(mate)} : {}), ...(seen?.s.dup.has(x.id) ? {dup: true} : {}), ...(filed(met) && x.cat === '접대' && !x.back ? {treat: seen.hand ? 'hand' : 'self'} : {}), ...(out ? {out: brief(out)} : {}), ...(twin ? {twin: {...brief(twin), ...(c.swap ? {swap: true} : {})}} : {}), ...(c.again ? bare({kept: keptBy(b, s, c.x.id)}) : {}), ...(c.hand ? {hand: c.hand} : {}), src: srcFor(kit, a, h, photos.get(c.x.id))};
    /* 목록의 지금 보일 쪽. 끝까지 넘기셨거나 줄이 줄었으면 처음으로 돌아간다 */
    const leaf = (name, list, make) => { const from = h.from[name] = h.from[name] < list.length ? h.from[name] : 0; return {n: list.length, from, rows: list.slice(from, from + ROWS[name]).map(make)}; };
    const said = id => { const x = slips.find(y => y.id === id); return x && {...(x.state === 'ok' ? brief({...x.val, id}) : {id}), file: photos.get(id)?.name || ''}; }, gone = [...s.met.of].map(([id, m]) => [s.list.find(x => x.id === id), m]).sort(([p], [q]) => recent(p, q)), twice = s.list.filter(x => s.dup.has(x.id)).sort(recent);
    // 접대라고 하셨는데 받은 계산서가 있어 솔리오가 막지 못한 것(hand). 장부에서 분류를 바꾸시기 전까지 부가세가 빠진다
    const years = totalsOf(b, s), treat = gone.filter(([x, m]) => x.cat === '접대' && !x.back && filed(m)), cut = new Set(treat.length ? b.entries.filter(e => e.ded).flatMap(e => e.raws.map(r => r.id)) : NONE), hand = new Set(treat.filter(([, m]) => cut.has(m.id)).map(([x]) => x.id)), self = new Set(treat.map(([x]) => x.id).filter(id => !hand.has(id)));
    return {able: able(), ...(blind ? {lang: true} : {}), wait: cards.filter(x => !x.again).length, ...(left ? {reading: {n: h.n, of: Math.max(h.of, h.n + left)}} : {}), ...(now ? {now} : {}), clear: clear.length,
      sure: all && !again ? clear.slice(0, LIST).map(x => ({...brief(x.x), vat: x.x.vat || 0, ...(filed(x.met) ? {met: x.met.kind} : fateOf(x.x, kindAt(b.kinds, x.x.date)).look ? {look: true} : {})})) : [],
      ...(h.last ? {last: {n: h.last.n, same: h.last.same.map(said).filter(Boolean), bad: h.last.bad}} : {}),
      // weak: 종합소득세 갈래(income)가 읽는 값. 한 번에 3만 원이 넘어 증빙이 되지 못하는 간이영수증의 해마다 건수와 합계다(소득세법 제160조의2 제2항, 시행령 제208조의2 제1항). 이름을 바꾸지 않는다
      weak: Object.entries(years).filter(([, y]) => y.over.n).map(([year, y]) => ({year, ...y.over})),
      total: s.list.length, years, met: {...leaf('met', gone, ([x, m]) => ({...brief(x), kind: m.kind, ...bare({treat: self.has(x.id) ? 'self' : hand.has(x.id) ? 'hand' : ''})})), hand: hand.size}, dup: leaf('dup', twice, brief), none: leaf('none', s.on.filter(x => s.fate(x).as === 'none').sort(recent), brief),
      // 거래 자세히에 덧붙일 말. 업종 때문에 빼 주지 않는 것과, 돌려받은 전표의 부가세를 짐작했거나 도로 더하지 않은 것은 장부가 까닭을 모른다
      says: Object.fromEntries(s.on.flatMap(x => {
        const kind = kindAt(b.kinds, x.date), f = s.fate(x, kind); if (!x.back && f.deduct !== 'no') return NONE;
        const e = entryOf(b.entries, x.id), say = mateOf(e, x.id)?.kind === 'ii' ? '' : x.back ? backSay(x, e, f, kind) : f.say; return say ? [[x.id, say]] : NONE;
      })), treats: [...s.treats].filter(id => self.has(id)), ...(hand.size ? {hands: [...hand]} : {})};
  }

  /* ── 동작 ── */
  const acts = kit => {
    const find = (a, id) => { const x = slipsOf(kit.book(a).things).find(y => y.id === id); if (!x) throw kit.bad('이미 뺀 영수증입니다.'); return x; };
    /* 그 영수증을 쥐고 있던 자리를 비운다 */
    const forget = (a, id) => { const h = seat(kit, a); h.later = h.later.filter(x => x !== id); h.fix.delete(id); h.turn.set(id, (h.turn.get(id) || 0) + 1); if (h.see === id) h.see = ''; return h; };
    /* 사진들을 받는다. list: [{name, load}]. 같은 사진은 한 번만 받는다 */
    function receive(a, list) {
      // 앞의 것을 다 받은 뒤에 받는다. 잇달아 놓으시면 앞에서 보관만 한 사진을 끊긴 것으로 알게 된다
      const h = seat(kit, a), now = h.line.then(async () => {
        if (!kit.same(a)) return null; try { sweep(kit, a); } catch (e) { if (GONE.has(e?.code)) throw e; }
        h.taking = true; try { return await gather(a, h, list); } finally { h.taking = false; }
      });
      h.line = now.catch(() => {}); return now;
    }
    async function gather(a, h, list) {
      const got = new Map(), same = new Set(), bad = [], again = new Set();
      for (const {name, load} of list.slice(0, MANY)) {
        const say = String(name || '').slice(0, 120); let bytes;
        try { bytes = await load(); } catch (e) { bad.push({name: say, why: e?.code === 'BIG' ? 'BIG' : 'OPEN'}); bytes = null; }
        // 앞서 보관한 사진은 다시 오셨을 때 되살린다
        if (!kit.same(a)) { h.lost = true; return null; } if (!bytes) continue;
        const ext = kindOf(bytes); if (!ext) { bad.push({name: say, why: 'IMAGE'}); continue; }
        const id = createHash('sha256').update(bytes).digest('hex').slice(0, 32); if (got.has(id)) { same.add(id); continue; }
        try {
          const {photo = NONE, slip = NONE} = kit.book(a).things; if (photo.some(p => p.id === id) && !slip.some(x => x.id === id)) { fs.writeFileSync(markOf(kit, a, id), ''); again.add(id); }
          keep(fileOf(kit, a, {id, ext}), bytes);
        } catch (e) { if (GONE.has(e?.code)) throw e; bad.push({name: say, why: 'FULL'}); continue; }
        got.set(id, {id, name: say, ext, size: bytes.length});
      }
      for (const {name} of list.slice(MANY)) bad.push({name: String(name || '').slice(0, 120), why: 'MANY'});
      const {things} = kit.book(a), photos = photosOf(h, things), slips = slipsOf(things), have = new Map(slips.map(x => [x.id, x])), at = kit.clock().toISOString(), turn = turnsOf(slips, kit.clock()), fresh = [];
      for (const p of got.values()) {
        const x = have.get(p.id), old = photos.get(p.id);
        // 앞에서 못 읽은 사진을 다시 놓으시면 다시 읽는다
        if (x && !(x.state === 'wait' && old?.fail)) { same.add(p.id); continue; }
        h.made.delete(p.id); h.fresh.delete(p.id); h.tried.delete(p.id); fresh.push([{...p, at: old?.at || at, ...(old?.read ? {read: old.read, taken: old.taken} : {})}, !x]);
      }
      let undo; const news = fresh.filter(([, is]) => is).map(([p]) => p);
      // photo만 남으면 빼신 것으로 보고 원본을 지우게 된다. 그래서 slip부터 적는다. photo를 못 적었으면 다음에 그릴 때 되살린다
      try {
        if (news.length) undo = kit.many(a, w => { for (const p of news) w.put('slip', p.id, {at: turn(), state: 'wait'}); }); unmark(kit, a, again);
        if (fresh.length) kit.many(a, w => { for (const [p] of fresh) w.put('photo', p.id, p); });
      } catch (e) { h.lost = true; throw e; }
      h.last = {n: fresh.length, same: [...same].filter(id => !fresh.some(([p]) => p.id === id)), bad: bad.slice(0, 40)};
      return {n: fresh.length, same: h.last.same.length, bad: bad.length, ...(undo ? {undo} : {})};
    }
    const fromFiles = paths => paths.map(file => ({name: path.basename(file), load: async () => { const st = await fsp.stat(file); if (!st.isFile()) throw Error('OPEN'); if (st.size > MAX_BYTES) throw Object.assign(new Error('BIG'), {code: 'BIG'}); return fsp.readFile(file); }}));
    /* kept: 이 영수증을 빼도 장부에 남는 것(keptBy), treat: 카드 내역의 거래에서 부가세를 막던 접대 표시가 함께 빠지는가 */
    const drop = (a, {id}) => { const x = find(a, id), b = kit.book(a), s = settle(b.things, b.data.read), kept = x.state === 'ok' && keptBy(b, s, id); forget(a, id); unmark(kit, a, [id]); return {was: x.state, ...(kept ? {kept, ...(kept === 'biz' && s.treats.has(id) && !stillCut(b.entries, s.met.of.get(id)) ? {treat: true} : {})} : {}), undo: kit.put(a, 'slip', id, undefined)}; };
    return {
      take: (a, {paths}) => receive(a, fromFiles(paths)),
      async pick(a) { const paths = await kit.choose({title: '영수증 사진 고르기', name: '사진', ext: [...EXT]}); if (!kit.same(a)) return null; return paths?.length ? receive(a, fromFiles(paths)) : {n: 0, same: 0, bad: 0, none: true}; },
      async paste(a) { const png = await kit.picture(); if (!kit.same(a)) return null; if (!png?.length) throw kit.bad('복사해 두신 그림이 없습니다. 카카오톡이나 사진 앱에서 영수증 그림을 복사한 뒤 다시 눌러 주세요.'); return receive(a, [{name: '복사한 그림', load: async () => Buffer.from(png)}]); },
      /* 맞습니다. 화면에서 고치신 칸을 모두 받는다. vat가 없으면 부가세가 따로 적혀 있지 않은 영수증이고, free가 없으면 읽은 면세 금액을 그대로 쓴다. 답은 다시 센 장부에서 그 거래를 찾아 말한다. say: 부가세를 어떻게 했는지(solio-receipt-tax.cjs의 sayOf. 돌려받은 전표는 backSay), paid: 장부가 한 건으로 묶은 다른 것의 갈래(mateOf). 계산서와 묶였으면 부가세는 그 계산서대로라 따로 말하지 않는다, out: 이 장이 자리를 넘겨받아 따로 서게 된 영수증, treat: 접대라고 하신 것의 부가세를 솔리오가 스스로 막았는가(self), 사장님이 분류를 바꾸셔야 하는가(hand), swap: 앞서 넣으신 같은 거래의 영수증 대신 이것으로 적었는가, hand: 장부에 직접 적으신 것 가운데 같은 금액의 지출. 두 번 센 것일 수 있다 */
      ok(a, {id, ...x}) {
        const slip = find(a, id), b = kit.book(a), h = seat(kit, a), was = settle(b.things, b.data.read), c = cardOf(kit, h, b, was, slip, photosOf(h, b.things), []), cat = x.cat || c.x.cat || '재료와 상품';
        const v = {...c.x, ...x, name: x.name.replace(/\s+/g, ' ').trim(), no: x.no.replace(/[\s-]/g, ''), vat: x.vat, free: x.free ?? (c.x.free && c.x.free === c.x.g ? x.g : c.x.free), cat: needsCat(x.pay, cat) ? cat : undefined};
        // 부가세를 적으셨는데 모두 면세로 읽혀 있으면 면세 금액을 잘못 읽은 것이다. 면세 금액까지 손수 적으셨으면 고치지 않고 어긋난다고 말한다
        if (x.free === undefined && v.vat > 0 && v.free === v.g) v.free = 0; const val = valOf(v);
        const wrong = wrongIn(val, {today: b.today, mine: mineOf(b)}); if (wrong) throw kit.bad(wrong);
        const undo = kit.many(a, w => { for (const [k, v] of marks(slipsOf(b.things), c, val)) w.put('slip', k, v); }); forget(a, id); h.last = null;
        const now = kit.book(a), s = settle(now.things, now.data.read), kind = kindAt(b.kinds, val.date), own = s.list.find(y => y.id === id), f = s.fate(own, kind), at = s.met.of.get(id), dup = s.dup.has(id), alone = !dup && !filed(at), swap = [...s.dup].some(([k, top]) => top === id && was.dup.get(k) !== id), hand = !alone || val.back ? null : handOf(b, val);
        const e = alone ? entryOf(now.entries, id) : null, mate = mateOf(e, id), how = howOf(e, own, mate), out = pushed(was, s, id), told = mate?.kind === 'ii' ? '' : sayOf(f, kind, how), ask = !val.back && told === MORE, say = val.back ? backSay(own, e, f, kind) : !ask && (val.vat > 0 || (how.own && told)) ? told : '';
        return {undo, as: dup ? 'dup' : alone ? f.as : 'met', ...bare({paid: mate?.kind, ask, say, swap}), ...(say ? {vat: e?.ded ? e.vat : 0, g: val.g} : {}), treat: own.cat !== '접대' || val.back ? '' : stillCut(now.entries, s.met.of.get(s.dup.get(id) || id)) ? 'hand' : 'self', ...(out ? {out: brief(out)} : {}), back: !!val.back, again: slip.state === 'ok', ...(hand ? {hand} : {})};
      },
      /* 또렷하게 읽은 것 모두 맞습니다. 그 사이에 여쭐 것이 생긴 장은 남겨 둔다 */
      okAll(a, {ids}) {
        const b = kit.book(a), h = seat(kit, a), {cards, slips} = cardsOf(kit, a, b, h), good = cards.filter(c => c.clear && ids.includes(c.x.id)); if (!good.length) throw kit.bad('그 사이에 바뀐 것이 있습니다. 목록을 다시 확인해 주세요.');
        const undo = kit.many(a, w => { for (const c of good) w.put('slip', c.x.id, jot(slips.find(x => x.id === c.x.id), valueOf(c.x))); }); for (const c of good) forget(a, c.x.id); h.last = null;
        return {undo, n: good.length, left: ids.length - good.length};
      },
      /* 고르시는 대로 바로 아는 칸. 장부에는 「맞습니다」를 누르셔야 적는다 */
      sort(a, {id, ...x}) { find(a, id); const {fix} = seat(kit, a); fix.set(id, {...fix.get(id), ...x}); return {}; },
      no: (a, x) => { const out = drop(a, x); seat(kit, a).last = null; return out; }, erase: drop,
      apart(a, {id, on = true}) { const x = find(a, id); return {undo: kit.put(a, 'slip', id, {...x, apart: on})}; },
      /* 닮은 영수증 모두와 다른 것이라고 적는다. 어느 것과 다른지까지 적어 두어, 나중에 다시 찍으신 같은 영수증은 알아본다 */
      two(a, {id}) {
        const slip = find(a, id), b = kit.book(a), {cards, s} = cardsOf(kit, a, b, seat(kit, a)), wait = cards.filter(c => !c.again).map(c => c.x), me = wait.find(x => x.id === id) || s.list.find(x => x.id === id);
        const like = me ? [...s.list, ...wait].filter(y => y.id !== id && twinOf(y, me)).map(y => y.id) : NONE; return {undo: kit.put(a, 'slip', id, {...slip, two: [...new Set([...(slip.two || NONE), ...like])]})};
      },
      async show(a, {id}) { find(a, id); const p = photosOf(seat(kit, a), kit.book(a).things).get(id), file = p && fileOf(kit, a, p); if (!file || !fs.existsSync(file)) throw kit.bad('보관해 둔 사진을 찾지 못했습니다.'); const opened = await kit.show(file); return kit.same(a) ? {opened: opened === true} : null; },
      see(a, {id}) { find(a, id); seat(kit, a).see = id; return {}; },
      /* 고치던 것은 그만두고, 여쭙던 것은 뒤로 미룬다. 미룬 장에서 고르신 종류와 분류는 그대로 둔다 */
      next(a, {id}) { const h = seat(kit, a), was = h.see === id; if (was) forget(a, id); else h.later = [...h.later.filter(x => x !== id), id]; return {was}; },
      each(a) { seat(kit, a).each = true; return {}; },
      more(a, {list}) { seat(kit, a).from[list] += ROWS[list]; return {}; },
      seen(a) { seat(kit, a).last = null; return {}; },
    };
  };
  return {key: 'receipt', takes, drops: {ext: EXT, act: 'take'}, acts, lines, spends, snap, stop: () => { eyes?.close(); eyes = null; blind = false; }};
}
/* 맥과 Windows가 폴더에 보이는 작은 그림. 눕혀 찍은 사진도 바로 세우고 아이폰의 HEIC도 연다. 시험처럼 앱 밖에서는 던진다 */
async function thumb(file, side) { const {nativeImage} = require('electron'), im = await nativeImage.createThumbnailFromPath(file, {width: side, height: side}); return im.isEmpty() ? null : im.toJPEG(82); }

module.exports = {part: createReceipt(), createReceipt, wrongIn, settle, lines, spends, EXT};
