'use strict';
// 솔리오 장부에 붙는 갈래의 접점(2026-12-24). 종이 영수증, 급여, 증빙 끊기, 종합소득세, 한 해 세금처럼 장부를 함께 쓰는 기능은 저마다 파일 하나로 서고, 아래 PARTS에 올리면 붙는다.
// 파일 읽기와 셈, 저장, 계정 확인은 장부가 그대로 맡는다. 한 갈래가 던져도 그 갈래의 그 자리만 빠지고 장부와 다른 갈래는 선다. 화면 쪽의 짝은 renderer/solio-tax-part.mjs다.
//
// ── 갈래 하나의 꼴(desktop/src/solio-<갈래>.cjs). key 말고는 쓰는 것만 적는다 ──
// key    영문 소문자 2~12자. 동작은 「갈래.동작」으로 불리고, 적은 것은 이 계정의 장부에 「갈래:종류」로 남는다
// takes  {동작: {칸: 꼴}}. 꼴은 solio-tax-takes.cjs의 것을 쓴다. 적지 않은 칸이나 꼴이 다른 값이 오면 동작을 부르지 않고 거절한다
//        화면에서 건너오는 값은 글(12,000자까지), 정수, 참거짓과 그것들의 목록(400개까지)이나 표(세 겹까지)뿐이고, 칸 이름은 영문 글자만 20자까지다(preload.cjs의 solioTaxValue)
// acts   kit => ({동작(a, 값들) { return {undo}; }}). a는 지금 계정이다. undo에 되돌릴 표를 주면 화면에 「되돌리기」가 선다. 그 밖의 값도 그대로 화면의 say에 닿는다.
//        사람이 고칠 수 있는 잘못은 throw kit.bad('까닭을 말하는 문장'). 기다리는 일(async)이 있으면 기다린 뒤에 kit.same(a)를 보고, 아니면 아무것도 적지 말고 null을 준다
// drops  {ext: ['jpg', 'png'], act: '동작'}. 창에 놓은 파일 가운데 이 갈래가 맡는 것. 그 동작은 {paths: PATHS}만 받고, 화면은 파일의 자리를 모른다
// spends (things, raws, set) => [{id, date, name, g, cat, why, got, who, say, account, proof}]. 장부에 더할 나간 돈. 셋 다 아래 b의 것과 같다
//        g는 장부에 세는 비용, got은 통장에서 나간 금액이다. got이 있으면 앞뒤 이레의 같은 금액 출금 가운데 이름(who, 없으면 name)이 닿거나 이름이 적히지 않은 것과 한 건으로 합친다.
//        g가 0이면 비용으로 세지 않는 출금이다(이미 다른 줄에 비용으로 든 돈). 통장 줄이 그대로 비용이 되지 않게 그 줄과 맞춰 둘 때만 쓰므로, got이 꼭 있어야 한다
//        cat은 OUT_CATS의 하나. why는 부가세 칸에 설 까닭(「인건비」), say는 자세히에 설 문장, account는 간편장부의 계정과목(없으면 분류를 따른다), proof는 간편장부의 비고
// lines  (things, raws) => [줄]. 장부의 바탕에 더할 줄. 파일에서 읽은 줄과 같은 꼴이다: {id, kind, date, name, g, vat, …}(solio-tax-read.cjs). 파일의 줄과 똑같이 맞추고 합친다.
//        deduct: 'no'인 줄에는 부가세를 빼 주지 않는 까닭을 why로 준다(「접대」). 적지 않으면 장부가 「홈택스 불공제」라고 말한다
//        things는 이 갈래가 적은 것, raws는 파일에서 읽은 줄 전부다. 파일에 이미 있는 것은 여기서 빼고 준다. 둘이 그대로면 같은 답을 내야 한다(날짜나 시각을 보지 않는다)
// splits (b) => [{id, to, g}]. 이미 매출로 센 거래(to, 세금계산서)를 나눠 받은 입금(id)과 그 몫(g). 이 물음을 얹기 전의 장부를 보고 답한다. 통째로 쓴 입금만 장부가 「같은 매출인가요」라고 여쭙고, 같다고 하시면 한 번만 센다
// sames  (b) => [{id, to}]. 이 갈래에 이미 같은 매출이라고 말씀하신 입금(id)과 그 증빙(to). 장부가 바로 그것을 「같은 매출인가요」라고 여쭐 자리에서만, 또 여쭙지 않고 그렇게 센다. 장부에서 손수 고르신 답이 먼저다
// moves  (b) => [{from, to}]. 이 갈래가 세웠던 줄(from)이 파일의 줄(to)로 바뀐 것. 앞의 줄과 견주어 하신 답이 새 줄에 그대로 이어져, 같은 것을 또 여쭙지 않는다
// snap   (b, kit, a) => 화면에 줄 값. JSON으로 넘어가는 것만. 화면을 그릴 때마다 불리니 오래 걸리는 셈은 b를 열쇠로 WeakMap에 둔다. 줄 것이 없으면 null
// stop   () => {}. 앱을 닫거나 계정이 바뀔 때. 켜 둔 프로그램이 있으면 여기서 끈다
//
// b      {today, entries, book, data: {files, raws, read, prefs, pays}, kinds, kind, known, shop, billed, money, others, things, set, parts}. 읽기만 한다. 고치면 던진다.
//        entries: 거래 전부(날짜순), book.within({from, to}), things: {종류: [{id, …}]} 적은 차례, 없는 종류는 undefined다. set: kit.set으로 적은 칸, 없으면 {}
//        data.raws는 갈래가 더한 줄까지, data.read는 파일에서 읽은 줄만. parts: 앞에 선 갈래의 snap({receipt: …}). 없으면 undefined다
//        data.files의 at은 넣으신 때, saved는 언제까지의 자료인가다(둘 다 ms). 같은 내용을 새로 받아 넣으시면 at은 그대로고 saved만 뒤로 간다. saved가 없으면 at으로 본다
//        data.pays는 프리랜서에게 보낸 것과 보낼 것 {id, name, pay, state, date, keep}. billed: 올해 상반기에 세금계산서를 끊었는가. money: 매출 관리에 적어 두신 받을 돈(owed, 얼마인지 확인하셔야 하는 것은 doubt, 매출 관리가 말하지 못하는 동안이면 lost)과 나갈 돈(fixed, plans). 없으면 빈 것이다(solio-tax-money.cjs)
//        끊어 드린 세금계산서의 줄(kind 'io')에는 파일에 적혀 있으면 상대의 boss(대표자)와 mail, 영수로 끊은 것이면 paid: true가 함께 있다
//        부가세는 require('./solio-tax-view.cjs')의 spans(b)와 taxOn(b, 기간).vat, 날짜와 기한은 solio-tax-days.cjs, 자료가 언제까지의 것인가는 solio-tax-reach.cjs, 손익은 solio-tax-vat.cjs의 net과 months로 센다
// kit    today() → '2026-12-24', clock() → Date, bad(글) → 던질 것
//        same(a) → 아직 그 계정인가, changed(a) → 화면에 다시 읽으라고 알린다, hold(a) → 앱을 켜 둔 동안만 쥐는 자리(객체 하나). 읽는 중인 걸음처럼 저장하지 않을 것을 둔다
//        book(a) → b, done(a) → 밖으로 내는 파일을 지을 때의 b. 파일을 읽는 중이면 거절한다
//        put(a, 종류, id, 값) → 표. 값에는 id가 함께 적힌다. undefined면 지운다. set(a, 칸, 값) → 표. 이 갈래의 설정 한 칸
//        many(a, w => { w.put(종류, id, 값); w.set(칸, 값); w.answer(거래의 id, 답); }) → 표 하나. 여럿을 한 번에 적고 한 번에 되돌린다. 하나라도 던지면 아무것도 적지 않는다
//        answer는 장부가 그 거래에 여쭌 것(solio-tax-answers.cjs의 ASKS)에 함께 답한다. 그 거래 하나에만 적고 같은 곳의 다른 거래와 규칙은 그대로 둔다. 여쭙지 않은 거래거나 그 물음의 답이 아니면 아무것도 적지 않고 거짓을 준다
//        folder(a, 이름) → 이 계정 장부 안의 폴더 길. 없으면 만든다. 파일은 require('./write-guard.cjs').fs로만 쓴다
//        a.root → 이 계정 장부의 폴더 길. 아직 없을 수 있다. 무엇이 있는지만 볼 때는 folder를 부르지 말고 이 길 아래를 본다. 앱을 켜기만 했는데 빈 폴더가 생기면 안 된다
//        save(a, 이름, 내용) → 「내보내기」 폴더에 적은 파일의 길. 같은 이름이 있으면 번호를 붙인다. show(길) → 그 파일이 든 폴더를 연다. 참거짓
//        browse(주소) → https 주소를 브라우저로 연다. 참거짓. copy(글) → 복사한다. talk(글) → 복사하고 카카오톡을 앞으로 꺼낸다. 참거짓
//        choose({title, name, ext: ['jpg']}) → 고르신 파일의 길들. 그만두시면 null. picture() → 복사해 두신 그림(PNG) 또는 null
const B = require('./solio-tax-book.cjs');
const T = require('./solio-tax-takes.cjs');
const {KINDS} = require('./solio-tax-read.cjs');
const {OUT_CATS} = require('./solio-tax-words.cjs');
const {answer} = require('./solio-tax-answers.cjs');

/* 붙어 있는 갈래. 이 차례로 서고, 뒤의 갈래는 앞의 갈래가 낸 값(b.parts)을 읽는다 */
const PARTS = Object.freeze([require('./solio-receipt.cjs'), require('./solio-wage.cjs'), require('./solio-bill.cjs'), require('./solio-income.cjs'), require('./solio-year.cjs')].map(m => m.part || m));

const isKey = v => typeof v === 'string' && /^[a-z]{2,12}$/.test(v);
/* 갈래의 동작이 받는 칸: 「갈래.동작」 → 칸 → 꼴 */
const takesOf = parts => Object.fromEntries(parts.flatMap(p => Object.entries(p.takes || {}).map(([k, v]) => [`${p.key}.${k}`, v])));
/* things에서 그 갈래의 것만. {종류: [값]} */
const ownOf = (things, key) => Object.freeze(Object.fromEntries([...things].filter(([k]) => k.startsWith(key + ':')).map(([k, l]) => [k.slice(key.length + 1), l])));
const said = v => v === undefined || typeof v === 'string';
/* 장부가 셀 수 있는 줄인가. 하나라도 아니면 그 갈래의 줄을 모두 받지 않는다. 장부가 멈추는 것보다 낫다 */
function fitLine(r) { if (!r || typeof r.id !== 'string' || !r.id || !KINDS.includes(r.kind) || !T.DAY.ok(r.date) || typeof r.name !== 'string' || !Number.isSafeInteger(r.g) || !r.g) throw Error('LINE'); return r; }
function fitSpend(x) { if (!x || typeof x.id !== 'string' || !x.id || !T.DAY.ok(x.date) || typeof x.name !== 'string' || !x.name || !Number.isSafeInteger(x.g) || !(x.g > 0 || x.g === 0 && x.got > 0) || !(x.got === undefined || Number.isSafeInteger(x.got) && x.got > 0) || !OUT_CATS.includes(x.cat) || ![x.why, x.who, x.say, x.account, x.proof].every(said)) throw Error('SPEND'); return x; }

/* parts: 갈래들. core: 장부의 창구(solio-tax-desktop.cjs)가 주는 손 */
function createParts(parts, core) {
  const names = parts.map(p => p.key);
  if (!names.every(isKey) || new Set(names).size !== names.length) throw Error('PART_KEY');
  const setOf = key => key + ':set', setIn = (data, key) => data.prefs[setOf(key)] || Object.freeze({});
  const faults = new Map();
  /* 갈래의 일 하나. 던지면 그 자리만 비운다. 다음에 잘 되면 흠도 지운다 */
  const safely = (p, what, work, none) => { const at = `${p.key}.${what}`; try { const v = work(); faults.delete(at); return v; } catch (e) { faults.set(at, e); return none; } };

  /* ── 장부에 더하는 것 ── */
  /* 갈래의 줄을 읽은 줄 뒤에 잇는다. 장부는 줄의 목록이 앞과 같은 것인지만 보고 다시 셀지 정한다(solio-tax-ledger.cjs의 raise). 그래서 읽은 줄과 더하는 줄이 그대로면 앞의 목록을 그대로 준다 */
  function join(memo, data) {
    const rows = parts.flatMap(p => (p.lines ? safely(p, 'lines', () => p.lines(ownOf(data.things, p.key), data.raws).map(r => ({time: '', ...fitLine(r), id: `${p.key}:${r.id}`, part: p.key})), []) : [])), text = JSON.stringify(rows);
    if (memo.text !== text) Object.assign(memo, {text, rows, made: new WeakMap()});
    const all = base => { if (!memo.rows.length) return base; let l = memo.made.get(base); if (!l) memo.made.set(base, l = [...base, ...memo.rows]); return l; };
    return {...data, read: data.raws, raws: all(data.raws), others: data.others.map(all)};
  }
  const spends = data => parts.flatMap(p => (p.spends ? safely(p, 'spends', () => p.spends(ownOf(data.things, p.key), data.read, setIn(data, p.key)).map(x => ({...fitSpend(x), part: p.key})), []) : []));

  /* 이미 매출로 센 세금계산서를 나눠 받은 입금: Map(입금 → 세금계산서들). 다른 매출과 섞여 온 돈은 통째로 뺄 수 없어 여기서 말하지 않는다. 개인 돈이라고 하신 입금은 그대로 둔다 */
  function splits(b) {
    const got = new Map(), out = new Map();
    for (const p of parts) if (p.splits) for (const [id, to, g] of safely(p, 'splits', () => p.splits(viewOf(p, b)).map(({id, to, g}) => { if (typeof id !== 'string' || typeof to !== 'string' || !Number.isSafeInteger(g) || g <= 0) throw Error('SPLIT'); return [id, to, g]; }), [])) { const x = got.get(id) || {to: [], g: 0}; if (!x.to.includes(to)) x.to.push(to); x.g += g; got.set(id, x); }
    if (got.size) for (const e of b.entries) { const x = e.ask === 'in' && !e.own ? got.get(e.id) : null; if (x && x.g >= e.g) out.set(e.id, x.to.sort()); }
    return out;
  }
  /* 갈래에 이미 같은 매출이라고 말씀하신 입금: Map(입금 → 장부에서 고르셨을 때와 같은 답) */
  function sames(b) {
    const said = new Map(parts.flatMap(p => (p.sames ? safely(p, 'sames', () => p.sames(viewOf(p, b)).map(({id, to}) => [id, to]), []) : []))), out = new Map();
    if (said.size) for (const e of b.entries) if (e.ask === 'dup' && e.pick === undefined && e.twin && said.get(e.id) === e.twin) out.set(e.id, answer(e, 'same'));
    return out;
  }
  /* 갈래의 줄이 파일의 줄로 바뀐 것: Map(앞의 열쇠 → 지금 열쇠) */
  const moves = b => new Map(parts.flatMap(p => (p.moves ? safely(p, 'moves', () => p.moves(viewOf(p, b)).map(({from, to}) => [from, to]), []) : [])));

  /* ── 화면에 주는 것 ── */
  /* 갈래마다의 b. 장부가 그대로면 같은 객체라 갈래가 셈을 기억해 둘 열쇠로 쓴다. parts는 앞에 선 갈래부터 채운다 */
  const views = new WeakMap(), seat = b => { let m = views.get(b); if (!m) views.set(b, m = {parts: {}, of: new Map(), full: false}); return m; };
  function viewOf(p, b) { const m = seat(b); let v = m.of.get(p.key); if (!v) m.of.set(p.key, v = Object.freeze({...b, things: ownOf(b.data.things, p.key), set: setIn(b.data, p.key), parts: m.parts})); return v; }
  function snaps(a, b) {
    const m = seat(b); m.full = true;
    for (const p of parts) { const v = p.snap ? safely(p, 'snap', () => p.snap(viewOf(p, b), kits.get(p.key), a), null) : null; if (v === null || v === undefined) delete m.parts[p.key]; else m.parts[p.key] = v; }
    return {parts: {...m.parts}, broken: [...faults.keys()].sort()};
  }

  /* ── 갈래에 주는 손 ── */
  const whole = (p, a, b) => { if (!seat(b).full) snaps(a, b); return viewOf(p, b); };
  function kitOf(p) {
    const {key} = p, many = (a, work) => core.remember(a, core.write(a, db => {
      const steps = [];
      work({put: (kind, id, v) => { if (!/^[a-z][a-zA-Z]{0,19}$/.test(kind) || typeof id !== 'string' || !id) throw Error('PUT'); steps.push(B.thing(db, `${key}:${kind}`, id, v === undefined ? undefined : {...v, id})); }, set: (k, v) => { steps.push(B.setSub(db, setOf(key), k, v)); },
        answer: (id, v) => { const told = core.answer(a, id, v); for (const s of told || []) steps.push(B.pick(db, s.scope, s.id, s.field, s.value)); return !!told; }});
      return steps;
    }));
    return Object.freeze({
      today: core.today, clock: core.clock, bad: T.bad, same: core.same, changed: core.changed, hold: a => core.held(a, key),
      book: a => whole(p, a, core.book(a)), done: a => whole(p, a, core.done(a)),
      many, put: (a, kind, id, v) => many(a, w => w.put(kind, id, v)), set: (a, k, v) => many(a, w => w.set(k, v)),
      folder: core.folder, save: core.save, show: core.show, browse: core.browse, copy: core.copy, talk: core.talk, choose: core.choose, picture: core.picture,
    });
  }
  const kits = new Map(parts.map(p => [p.key, kitOf(p)]));
  const acts = Object.fromEntries(parts.flatMap(p => Object.entries(p.acts?.(kits.get(p.key)) || {}).map(([k, fn]) => [`${p.key}.${k}`, fn])));
  const takes = takesOf(parts);
  // 받는 칸을 적지 않은 동작과 동작이 없는 칸은 만들 때 알린다. 붙어 있는 갈래는 시험이 늘 만들어 본다
  if (Object.keys(acts).sort().join() !== Object.keys(takes).sort().join()) throw Error('PART_ACTS');
  /* 놓은 파일을 맡는 갈래마다 나눈다. → given: [[동작, 파일의 자리들]], rest: 장부가 읽을 것 */
  function share(paths) {
    const given = new Map(), rest = [];
    for (const file of paths) { const ext = /\.([a-z0-9]{1,8})$/i.exec(file)?.[1].toLowerCase(), p = parts.find(x => x.drops?.ext.includes(ext)); if (!p) { rest.push(file); continue; } const what = `${p.key}.${p.drops.act}`; if (!given.has(what)) given.set(what, []); given.get(what).push(file); }
    return {given: [...given], rest};
  }
  return {join, spends, splits, sames, moves, snaps, share, acts, takes, faults: () => new Map(faults), stop: () => { for (const p of parts) if (p.stop) safely(p, 'stop', () => p.stop()); }};
}

module.exports = {PARTS, createParts, takesOf};
