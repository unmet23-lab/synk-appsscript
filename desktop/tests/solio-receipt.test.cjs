'use strict';
// 솔리오 장부의 종이 영수증 갈래, 본체 쪽(src/solio-receipt.cjs). 진짜 장부를 임시 폴더에 띄우고 갈래를 붙여 사진 받기부터 장부, 카드 내역과 통장과 맞추기, 되돌리기, 다시 켜기까지 본다. 글자 인식은 저장해 둔 글줄을 돌려주는 가짜다. 자료는 모두 지어낸 값이다
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {createHash} = require('node:crypto');
const {createReceipt, wrongIn, settle, lines, spends, EXT} = require('../src/solio-receipt.cjs');
const {open} = require('../src/solio-tax-domain.cjs');
const {createParts, takesOf} = require('../src/solio-tax-part.cjs');
const F = require('./helpers/solio-tax-files.cjs');
const {place, bridgeOf} = require('./helpers/solio-tax-place.cjs');

const page = (...rows) => ({w: 1000, h: 1600, words: rows.flatMap((r, i) => { let x = 40; return r.split(' ').map(t => { const w = t.length * 22, out = [t, x, 60 + i * 44, w, 30, i]; x += w + 14; return out; }); })});
const slipOf = (name, no, day, supply, ap, ...more) => { const won = n => n.toLocaleString('ko-KR') + '원', vat = supply / 10; return page(name, `사업자번호: ${no}`, `거래일시: ${day} 14:22`, 'KB국민카드', `승인번호 ${ap}`, `공급가액 ${won(supply)}`, `부가세 ${won(vat)}`, `합계 ${won(supply + vat)}`, '신용승인', ...more); };
const PAGES = {
  카드: slipOf('온새미로 포장재', '995-81-13202', '2026-12-03', 128000, '00417266'), 카드2: slipOf('별빛문구', '994-27-30619', '2026-12-04', 20000, '00417267'), 카드3: slipOf('한아름식자재', '997-01-28830', '2026-12-05', 30000, '00417268'), 국수: slipOf('바다솜 국수집', '991-32-76041', '2026-12-06', 40000, '00417269', '[매장] 테이블 07 No.0132'),
  간이: page('간 이 영 수 증', '상호 두레박그릇', '성명 마두레', '작성일 2026-12-05', '접시 52,000', '합계 52,000원'), 채소: page('영수증', '상호 늘푸른채소', '사업자번호 996-44-02187', '2026-12-17 06:12', '면세물품 66,500', '합계 66,500원', '현금 66,500원'), 바다: page('바다', '여름 휴가'),
  우리: page('솔리가게', '사업자번호 123-45-67891', '2026-12-10 10:00', '합계 30,000원'), 취소: page('온새미로 포장재', '사업자번호: 995-81-13202', '거래일시: 2026-12-08 11:00', 'KB국민카드', '승인번호 00417299', '신용승인취소', '공급가액 -128,000원', '부가세 -12,800원', '합계 -140,800원'), 못읽음: 'UNREAD', 아이폰: 'HEIC', 망가짐: 'IMAGE',
};
const photo = (name, more = '') => Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.from((name + '|' + more).padEnd(60, ' '))]), keyOf = bytes => bytes.subarray(4).toString().split('|')[0];
/* 가짜 글자 인식. eye.looked에 읽은 장이, eye.enough에 두 번 읽고 그만 읽어도 되는지의 답이 쌓인다. eye.wait가 있으면 그때까지 기다린다. 장을 배열로 두면 읽을 때마다 다르게 읽힌 것이다 */
const eyesOf = eye => () => ({able: eye.able, async look(bytes, {enough}) {
  const key = keyOf(bytes); eye.looked.push(key); await new Promise(r => setImmediate(r)); await eye.wait; const v = eye.pages[key]; if (typeof v === 'string') { if (eye.once) eye.pages = {...eye.pages, [key]: eye.once}; throw Object.assign(new Error(v), {code: v}); }
  const looks = Array.isArray(v) ? v : [v, v]; eye.enough.push(enough(looks)); return {w: 1, h: 1, taken: eye.taken, view: Buffer.from('보기 ' + key), looks, turned: 0};
}, close() { eye.closed++; }});
/* bend: 동작이 빌리는 장부의 손을 바꿔 끼운다. 적다가 실패하는 것과 그 사이에 계정이 바뀌는 것을 본다 */
function world(t, {bend, ...more} = {}) {
  const eye = {able: true, looked: [], enough: [], closed: 0, taken: '', wait: null, pages: PAGES}, made = createReceipt({eyes: eyesOf(eye), small: async () => Buffer.from('작은 그림')}), part = bend ? {...made, acts: kit => made.acts({...kit, ...bend(kit, () => x)})} : made, x = place(t, {parts: [part], at: new Date(2026, 11, 24, 15, 0, 0), ...more});
  return Object.assign(x, {
    eye, part, rows: async () => (await x.tax.ledger({})).rows, seat: async () => (await x.tax.snapshot()).parts.receipt, file: (name, tail) => x.put(name + '.jpg', photo(name, tail)),
    read: async () => { for (let i = 0; i < 600; i++) { const s = await x.seat(); if (s && !s.reading) return s; await new Promise(r => setTimeout(r, 4)); } assert.fail('다 읽지 못했다'); },
    drop: async (...names) => { const r = await x.act('drop', {paths: names.map(n => x.file(n))}); assert.equal(r.ok, true); await x.read(); return r.did[0]; },
    /* 솔리오가 읽은 값 그대로, 고치신 칸(more)만 바꿔 「맞습니다」를 누른다 */
    ok: async (more = {}) => { const {now} = await x.seat(), {v} = now, r = await x.act('receipt.ok', {id: now.id, date: v.date, name: v.name, no: v.no || '', g: v.g, pay: v.pay, ...(v.vat === undefined ? {} : {vat: v.vat}), ...(v.cat ? {cat: v.cat} : {}), ...(v.back ? {back: true} : {}), ...more}); assert.equal(r.ok, true, r.message); return r; },
    bank: (...rows) => x.act('drop', {paths: [x.put('통장.csv', F.csv(F.bank(rows)))]}), cards: (...rows) => x.act('drop', {paths: [x.put('카드.csv', F.csv(F.bizCards(rows)))]}),
    until: async ok => { for (let i = 0; i < 600; i++) { const s = await x.seat(); if (ok(s)) return s; await new Promise(r => setTimeout(r, 4)); } assert.fail('기다리던 것이 되지 않았다'); }, copy: (name, ...tails) => tails.map(n => x.put(`${name}_${n}.jpg`, photo(name, String(n)))),
    kept: () => fs.readdirSync(path.join(x.dir, 'ud'), {recursive: true}).filter(n => /영수증/.test(n) && /\.jpg$/.test(n)).map(n => path.basename(n)).sort(),
  });
}
const pick = (o, ...keys) => keys.map(k => o[k]), CUT = '낼 부가세에서 {vat}을 뺍니다.', TREAT = '접대에 쓴 돈이라 부가세는 빼지 않고 비용으로 적습니다.';

test('사진을 놓으면 읽고, 맞다고 하시기 전에는 장부에 없으며, 맞다고 하시면 카드 줄과 비용으로 적힌다', async t => {
  const x = world(t), r = await x.drop('카드', '간이', '채소'); assert.deepEqual(pick(r, 'do', 'n', 'same', 'bad'), ['receipt.take', 3, 0, 0]); assert.deepEqual([...x.tax.faults()], []);
  let s = await x.seat(); assert.deepEqual(pick(s, 'able', 'wait', 'clear', 'total'), [true, 3, 1, 0]); assert.equal(s.now.v.name, '두레박그릇', '여쭐 것이 있는 장부터 보인다'); assert.equal((await x.rows()).length, 0); assert.match(s.now.src, /^data:image\/jpeg;base64,/);
  assert.match(s.now.say, /^간이영수증은 .*가산세 2%/); const plain = await x.ok({cat: '장비와 소품'}); assert.deepEqual(pick(plain, 'as', 'vat', 'ask', 'paid', 'say'), ['spend', undefined, undefined, undefined, undefined]);
  s = await x.seat(); assert.equal(s.now.v.name, '늘푸른채소'); await x.ok(); s = await x.seat(); assert.deepEqual(pick(s.now.v, 'name', 'vat', 'no', 'pay'), ['온새미로 포장재', 12800, '9958113202', 'card']); assert.equal((await x.ok()).vat, 12800); assert.equal((await x.seat()).now, undefined);
  const rows = await x.rows(), at = name => rows.find(e => e.name === name); assert.equal(rows.length, 3); assert.deepEqual(pick(at('온새미로 포장재'), 'g', 'vat', 'ded'), [140800, 12800, true]); assert.deepEqual(pick(at('두레박그릇'), 'g', 'vat', 'ded', 'cat', 'why', 'part'), [52000, 0, false, '장비와 소품', '간이영수증', 'receipt']); assert.equal(at('늘푸른채소').cat, '재료와 상품');
  s = await x.seat(); assert.deepEqual(s.years, {2026: {n: 3, g: 259300, own: {n: 0, g: 0}, plain: {n: 2, g: 118500}, over: {n: 2, g: 118500}, fine: 2370, treat: {n: 0, g: 0}, vat: 12800, keep: '2032-06-30'}}); assert.deepEqual(s.weak, [{year: '2026', n: 2, g: 118500}], '종합소득세 갈래가 읽는 값');
});
test('또렷하게 읽은 것은 모아서 한 번에 맞다고 하고, 한 번에 되돌린다', async t => {
  const x = world(t); await x.drop('카드', '카드2', '카드3'); let s = await x.seat(); assert.equal(s.now, undefined); assert.deepEqual(s.sure.map(v => pick(v, 'name', 'g', 'vat')), [['온새미로 포장재', 140800, 12800], ['별빛문구', 22000, 2000], ['한아름식자재', 33000, 3000]]);
  await x.act('receipt.each'); assert.equal((await x.seat()).now.v.name, '온새미로 포장재', '한 장씩 보기'); await x.ok(); s = await x.seat(); assert.equal(s.now.v.name, '별빛문구'); const ids = [s.now.id, '없는것'], one = await x.act('receipt.okAll', {ids}); assert.deepEqual(pick(one, 'n', 'left'), [1, 1]);
  assert.equal((await x.rows()).length, 2); await x.act('undo', {token: one.undo}); assert.equal((await x.rows()).length, 1); assert.equal((await x.seat()).wait, 2); assert.match((await x.act('receipt.okAll', {ids: ['없는것']})).message, /그 사이에 바뀐 것이 있습니다/);
});
test('같은 사진은 한 번만 받고, 다른 사진이어도 같은 거래의 영수증이면 하나만 센다', async t => {
  const x = world(t); await x.drop('카드'); await x.ok(); const again = await x.act('drop', {paths: [x.file('카드')]}); assert.deepEqual(pick(again.did[0], 'n', 'same'), [0, 1]); let s = await x.read(); assert.equal(s.wait, 0); assert.equal(s.last.same[0].name, '온새미로 포장재'); assert.equal(x.eye.looked.length, 1, '다시 읽지 않는다'); await x.act('receipt.seen'); assert.equal((await x.seat()).last, undefined);
  // 같은 영수증을 다시 찍은 것은 사진이 다르다
  await x.act('drop', {paths: [x.put('카드_또.jpg', photo('카드', '다시 찍음'))]}); s = await x.read(); assert.equal(s.now.twin.name, '온새미로 포장재'); const dup = await x.ok(); assert.equal(dup.as, 'dup'); assert.equal((await x.rows()).length, 1); assert.equal((await x.seat()).dup.n, 1);
  const two = await x.act('receipt.two', {id: (await x.seat()).dup.rows[0].id}); assert.equal((await x.rows()).length, 2, '다른 영수증이라고 하시면 둘 다 센다'); await x.act('undo', {token: two.undo}); assert.equal((await x.rows()).length, 1);
  await x.act('drop', {paths: [x.put('카드_셋.jpg', photo('카드', '세 번째'))]}); await x.read(); const gone = await x.act('receipt.no', {id: (await x.seat()).now.id}); assert.equal(gone.was, 'wait'); assert.equal((await x.seat()).wait, 0);
  // 여쭙는 중에 다른 영수증이라고 하셔도 같다. 그 뒤에 다시 찍으신 사진은 여전히 알아본다
  const y = world(t); await y.drop('카드'); await y.ok(); await y.act('drop', {paths: y.copy('카드', '또')}); s = await y.read(); assert.equal(s.now.twin.name, '온새미로 포장재'); await y.act('receipt.two', {id: s.now.id}); s = await y.seat(); assert.equal(s.now.twin, undefined); assert.equal((await y.ok()).as, 'line'); assert.equal((await y.rows()).length, 2);
  await y.act('drop', {paths: y.copy('카드', '셋')}); assert.equal((await y.read()).now.twin.name, '온새미로 포장재'); assert.equal((await y.ok()).as, 'dup'); assert.equal((await y.rows()).length, 2);
});
test('빼신 영수증을 되돌리면 받은 차례와 남기는 장까지 앞과 똑같다', async t => {
  const plain = (name, won) => page('간 이 영 수 증', `상호 ${name}`, '작성일 2026-12-05', `합계 ${won}원`), x = world(t), names = async () => (await x.rows()).map(e => `${e.name} ${e.cat}`), now = async () => (await x.seat()).now;
  x.eye.pages = {하나: plain('두레박그릇', '52,000'), 둘: plain('두레박그릇 시장점', '52,000'), 셋: plain('가온철물', '9,000'), 넷: plain('늦은문구', '3,000')}; await x.drop('하나', '둘', '셋');
  const {id, v} = await now(); assert.equal(v.name, '두레박그릇'); const no = await x.act('receipt.no', {id}); assert.equal((await now()).v.name, '두레박그릇 시장점'); await x.act('undo', {token: no.undo}); assert.equal((await now()).id, id, '여쭙던 차례로 돌아온다');
  await x.ok({cat: '장비와 소품'}); assert.equal((await x.ok({cat: '광고'})).as, 'dup'); assert.deepEqual(await names(), ['두레박그릇 장비와 소품'], '먼저 받은 장으로 적는다'); const gone = await x.act('receipt.erase', {id}); assert.deepEqual(await names(), ['두레박그릇 시장점 광고']); await x.act('undo', {token: gone.undo}); assert.deepEqual(await names(), ['두레박그릇 장비와 소품']);
  // 이 PC의 시계가 뒤로 가도 나중에 받은 것이 뒤에 선다
  x.at = new Date(2026, 11, 10, 9, 0, 0); await x.drop('넷'); assert.equal((await now()).v.name, '가온철물'); await x.ok(); assert.equal((await now()).v.name, '늦은문구');
});
test('두 번 찍으신 것이 많아도 모두 찾아 고치실 수 있다', async t => {
  const x = world(t), more = Array.from({length: 22}, (_, i) => i); await x.drop('카드'); await x.ok(); await x.act('drop', {paths: x.copy('카드', ...more)}); await x.read(); for (const _ of more) await x.ok();
  const at = async () => { const {dup} = await x.seat(); return [dup.n, dup.from, dup.rows.length]; }, next = () => x.act('receipt.more', {list: 'dup'}); assert.deepEqual(await at(), [22, 0, 20]); const first = (await x.seat()).dup.rows.map(v => v.id);
  await next(); assert.deepEqual(await at(), [22, 20, 2]); const {rows} = (await x.seat()).dup; assert.equal(new Set([...first, ...rows.map(v => v.id)]).size, 22, '빠지거나 겹치는 것 없이 모두 보인다'); assert.equal((await x.rows()).length, 1);
  for (const n of [2, 3]) { await x.act('receipt.two', {id: (await x.seat()).dup.rows[0].id}); assert.equal((await x.rows()).length, n); } assert.deepEqual(await at(), [20, 0, 20], '마지막 쪽이 비면 처음으로 돌아간다'); await next(); assert.deepEqual(await at(), [20, 0, 20]); assert.equal((await x.act('receipt.more', {list: 'all'})).ok, false);
});
test('카드 전표를 적은 뒤 카드 파일이 들어와도 한 건이고, 다른 거래라고 하시면 둘 다 센다', async t => {
  const x = world(t); await x.drop('카드'); const {id} = (await x.seat()).now; await x.ok(); await x.cards(['2026-12-04', '(주)온새미로', '995-81-13202', 128000, 12800], ['2026-12-04', '다른가게', '222-22-22222', 5000, 500]);
  assert.deepEqual((await x.rows()).map(e => e.g).sort(), [140800, 5500].sort()); let s = await x.seat(); assert.deepEqual([s.met.n, s.met.rows[0].kind, s.years], [1, 'biz', {}], '카드 내역에 있는 것은 영수증의 합계에 세지 않는다');
  const apart = await x.act('receipt.apart', {id}); assert.equal((await x.rows()).length, 3); assert.equal((await x.seat()).met.n, 0); await x.act('undo', {token: apart.undo}); assert.equal((await x.rows()).length, 2);
});
test('카드 파일이 먼저 있으면 새로 적지 않고, 여쭐 때 그렇게 말한다', async t => {
  const x = world(t); await x.cards(['2026-12-03', '온새미로', '995-81-13202', 128000, 12800]); await x.drop('카드', '카드2'); let s = await x.seat(); assert.deepEqual(s.sure.map(v => [v.met, v.look]), [['biz', undefined], [undefined, true]]); const r = await x.act('receipt.okAll', {ids: s.sure.map(v => v.id)}); assert.equal(r.n, 2); assert.equal((await x.rows()).length, 2); assert.equal((await x.seat()).total, 2);
  // 통장에서 나간 돈만 찾은 카드 전표는 새로 적는 것이다. 카드 내역에 있다고 말하지 않고, 산 곳이 부가세를 빼 주는 곳인지 봐 주시라고 한다
  const y = world(t); await y.bank(['2026-12-03 15:00', '온새미로', 140800, 0, 900000]); await y.drop('카드', '카드2'); assert.deepEqual((await y.seat()).sure.map(v => [v.name, v.met, v.look]), [['온새미로 포장재', undefined, true], ['별빛문구', undefined, true]]); await y.act('receipt.okAll', {ids: (await y.seat()).sure.map(v => v.id)}); assert.equal((await y.rows()).length, 2);
  // 날이 달라 같은 결제인지 가릴 수 없는 것은 한 번에 받지 않고 한 장씩 여쭌다
  const z = world(t); await z.cards(['2026-12-04', '온새미로', '995-81-13202', 128000, 12800]); await z.drop('카드', '카드2', '카드3'); s = await z.seat(); assert.deepEqual([s.clear, s.now.easy, s.now.met.kind, s.now.met.sure, s.now.met.date], [2, undefined, 'biz', false, '2026-12-04']);
});
test('한 번에 맞다고 하신 뒤에는 앞서 고르시던 것을 쥐고 있지 않는다', async t => {
  const x = world(t); await x.drop('카드', '카드2'); await x.act('receipt.each'); const {id} = (await x.seat()).now; await x.act('receipt.sort', {id, pay: 'proof'}); await x.act('receipt.next', {id}); const {undo} = await x.act('receipt.okAll', {ids: [id]}); await x.act('receipt.see', {id}); assert.equal((await x.seat()).now.v.pay, 'proof'); await x.act('receipt.next', {id});
  await x.act('undo', {token: undo}); await x.act('receipt.each'); const {now} = await x.seat(); assert.deepEqual([now.id, now.v.pay], [id, 'card'], '되돌리시면 읽은 그대로 처음부터다');
});
test('접대라고 하신 카드 전표는 분류를 지키고 부가세를 빼지 않는다', async t => {
  const x = world(t); await x.drop('카드'); const {id} = (await x.seat()).now, r = await x.ok({cat: '접대'}); assert.deepEqual(pick(r, 'as', 'vat', 'treat', 'say'), ['spend', 0, 'self', '접대에 쓴 돈이라 부가세는 빼지 않고 비용으로 적습니다.']); const [e] = await x.rows(); assert.deepEqual(pick(e, 'cat', 'g', 'vat', 'ded', 'why', 'part'), ['접대', 140800, 0, false, '접대', 'receipt']);
  // 고치려고 펼치시면 분류가 그대로 서 있고, 다른 분류로 바꾸시면 여느 카드 전표다
  await x.act('receipt.see', {id}); let {now} = await x.seat(); assert.deepEqual([now.v.cat, now.cats.includes('접대')], ['접대', true]); await x.act('receipt.sort', {id, cat: '재료와 상품'}); ({now} = await x.seat()); assert.deepEqual([now.v.cat, now.cats, now.say], [undefined, undefined, CUT]); await x.act('receipt.next', {id});
  // 체크카드로 낸 것이면 통장의 그 출금과 한 건이다
  await x.bank(['2026-12-03 15:00', '온새미로', 140800, 0, 900000]); assert.equal((await x.rows()).length, 1);
});
test('카드 내역에 있는 거래를 접대라고 하시면 그 거래의 부가세를 빼지 않는다. 카드 파일이 나중에 들어와도 같다', async t => {
  const FILE = ['2026-12-03', '온새미로', '995-81-13202', 128000, 12800], vatOf = async x => (await x.rows()).filter(e => e.ded).reduce((a, e) => a + e.vat, 0);
  for (const late of [false, true]) {
    const x = world(t); if (!late) await x.cards(FILE); const [was] = await x.rows(); await x.drop('카드'); const {id} = (await x.seat()).now, r = await x.ok({cat: '접대'}); assert.deepEqual(pick(r, 'as', 'treat'), [late ? 'spend' : 'met', 'self']); if (late) await x.cards(FILE);
    let l = await x.rows(); assert.equal(l.length, 1, '한 건이다'); assert.deepEqual(pick(l[0], 'g', 'vat', 'ded'), [140800, 12800, false], '파일의 금액은 그대로다'); if (was) assert.equal(l[0].id, was.id, '파일의 거래 그대로다'); assert.equal(await vatOf(x), 0); let s = await x.seat(); assert.deepEqual([s.treats, s.met.rows[0].treat, s.met.hand], [[id], 'self', 0]);
    // 접대가 아니라고 고치시거나 다른 거래라고 하시면 파일의 거래는 도로 빼 준다
    await x.act('receipt.see', {id}); await x.act('receipt.sort', {id, cat: '재료와 상품'}); await x.ok(); assert.equal(await vatOf(x), 12800); assert.equal((await x.rows()).length, 1); await x.act('receipt.see', {id}); await x.act('receipt.sort', {id, pay: 'plain', cat: '접대'}); await x.ok({cat: '접대'}); await x.act('receipt.sort', {id, pay: 'card'}); assert.equal(await vatOf(x), 0); s = await x.act('receipt.apart', {id}); l = await x.rows(); assert.deepEqual([await vatOf(x), l.length], [12800, 1], '3만 원이 넘는 접대 간이영수증은 세지 않는다'); assert.equal((await x.seat()).treats.length, 0);
  }
  // 맞다고 하시기 전에도, 솔리오가 스스로 막는 것인지 사장님이 바꾸셔야 하는 것인지 안다
  const w = world(t); await w.cards(FILE); await w.act('drop', {paths: [w.put('매입전자세금계산서목록.xls', F.xls([F.invoices('ii', [['2026-12-04', 'a-1', '994-27-30619', '별빛문구', 20000, 2000, '문구']], {me: '123-45-67891'})]))]}); await w.drop('카드'); let {now} = await w.seat(); assert.equal(now.treat, undefined); await w.act('receipt.sort', {id: now.id, cat: '접대'}); assert.equal((await w.seat()).now.treat, 'self'); assert.equal((await w.ok()).treat, 'self');
  await w.drop('카드2'); ({now} = await w.seat()); await w.act('receipt.sort', {id: now.id, pay: 'bill', cat: '접대'}); assert.equal((await w.seat()).now.treat, 'hand'); assert.equal((await w.ok()).treat, 'hand');
  // 종이로 뽑은 전자세금계산서는 장부에서 분류를 바꾸시라고 알리고, 바꾸시면 그만 알린다
  const y = world(t); await y.act('drop', {paths: [y.put('매입전자세금계산서목록.xls', F.xls([F.invoices('ii', [['2026-12-02', 'a-9', '995-81-13202', '온새미로 포장재', 128000, 12800, '포장재']], {me: '123-45-67891'})]))]}); const [e] = await y.rows(); assert.equal(e.ded, true); await y.drop('카드'); assert.equal((await y.ok({pay: 'bill', cat: '접대'})).treat, 'hand'); let {met} = await y.seat(); assert.deepEqual([met.hand, met.rows[0].treat], [1, 'hand']); await y.act('cat', {id: e.id, cat: '접대'}); ({met} = await y.seat()); assert.deepEqual([met.hand, met.rows[0].treat], [0, 'self']);
});
test('접대라고 하신 거래에 받은 계산서가 있으면, 부가세를 막지 못한 것을 누르시기 전에도 뒤에도 말한다', async t => {
  const II = ['2026-12-05', 'a-9', '995-81-13202', '온새미로 포장재', 128000, 12800, '포장재'], file = x => x.act('drop', {paths: [x.put('매입전자세금계산서목록.xls', F.xls([F.invoices('ii', [II], {me: '123-45-67891'})]))]}), sum = async x => (await x.rows()).map(e => pick(e, 'g', 'ded')), cards = x => x.cards(['2026-12-03', '온새미로', '995-81-13202', 128000, 12800]);
  // 카드 내역과 계산서가 함께 있는 거래, 계산서만 있는 거래. 접대 전표를 비용으로 따로 적으면 같은 돈이 두 번 선다
  for (const both of [true, false]) {
    const x = world(t); await file(x); if (both) await cards(x); await x.drop('카드'); const {id} = (await x.seat()).now; await x.act('receipt.sort', {id, cat: '접대'}); let {now} = await x.seat(); assert.deepEqual([now.met.kind, now.treat], [both ? 'biz' : 'ii', 'hand']); const r = await x.ok(); assert.deepEqual(pick(r, 'as', 'treat'), ['met', 'hand']); assert.deepEqual(await sum(x), [[140800, true]]);
    let s = await x.seat(); assert.deepEqual([s.met.hand, s.met.rows[0].treat, s.treats, s.hands], [1, 'hand', [], [id]]); await x.act('receipt.see', {id}); assert.equal((await x.seat()).now.treat, 'hand'); await x.act('receipt.next', {id});
    // 장부에서 분류를 바꾸시면 막은 것이다
    await x.act('cat', {id: (await x.rows())[0].id, cat: '접대'}); assert.deepEqual(await sum(x), [[140800, false]]); s = await x.seat(); assert.deepEqual([s.met.hand, s.met.rows[0].treat, s.treats, s.hands], [0, 'self', both ? [id] : [], undefined]); assert.equal((await x.act('receipt.erase', {id})).treat, both || undefined);
  }
  // 종이로 넣으신 계산서는 솔리오가 한 장으로 줄여 스스로 막는다
  const y = world(t); y.eye.pages = {...PAGES, 계산서: page('세금계산서', '등록번호 995-81-13202', '공급자 온새미로 포장재', '상호 온새미로 포장재', '공급받는자 솔리가게', '작성일자 2026-12-05', '공급가액 128,000원', '세액 12,800원', '합계금액 140,800원')}; await cards(y); await y.drop('계산서'); await y.ok(); assert.deepEqual(await sum(y), [[140800, true]]);
  await y.drop('카드'); await y.act('receipt.sort', {id: (await y.seat()).now.id, cat: '접대'}); assert.equal((await y.seat()).now.twin.pay, 'bill'); assert.deepEqual(pick(await y.ok(), 'as', 'treat', 'swap'), ['met', 'self', true]); assert.deepEqual(await sum(y), [[140800, false]]);
});
/* 한 거래의 종이와 파일. 종이: [종류, 번호가 있는가, 부가세가 있는가]. 계산서만 끊은 날(day)이 다를 수 있다 */
const DEAL = {name: '온새미로 포장재', no: '9958113202', g: 140800}, dayAt = n => new Date(Date.UTC(2026, 8, 10 + n)).toISOString().slice(0, 10), SLIPS = [['card', 1, 1], ['card', 0, 1], ['card', 1, 0], ['proof', 1, 1], ['home', 1, 0], ['plain', 0, 0], ['sent', 0, 0], ['bill', 1, 1], ['note', 1, 0]];
const paperOf = (i, [pay, no, vat], day, more = {}) => ({id: 's' + i, at: `2026-12-24T00:00:0${i}.000Z`, state: 'ok', val: {...DEAL, no: no ? DEAL.no : undefined, date: dayAt(['bill', 'note'].includes(pay) ? day : 0), pay, ...(vat ? {vat: 12800} : {}), ...(['plain', 'sent', 'home'].includes(pay) ? {cat: '재료와 상품'} : {}), ...more}});
const fileOf = (kind, n, more = {}) => ({id: kind + n, kind, src: more.cash ? 'cash' : 'hometax', time: '', date: dayAt(n), ...DEAL, vat: 12800, ...(kind === 'biz' ? {deduct: 'yes'} : {item: '포장재'}), ...more});
/* 갈래의 줄을 붙여 장부를 세운다. → 나간 돈의 합과 뺄 부가세 */
const booked = (slip, raws) => { const s = settle({slip}, raws), {entries} = open({raws: [...raws, ...lines({slip}, raws).map(l => ({time: '', ...l, id: 'receipt:' + l.id, part: 'receipt'}))], spends: spends({slip}, raws).map(v => ({...v, part: 'receipt'})), manual: [], choices: new Map(), rules: new Map(), kinds: 'normal'}), out = entries.filter(e => e.io === 'out'), add = (l, k) => l.reduce((a, e) => a + e[k], 0); return {s, entries, g: add(out, 'g'), vat: add(out.filter(e => e.ded), 'vat')}; };
test('한 거래의 종이와 파일이 어떻게 섞여 와도 비용은 한 번만 세고, 접대라고 하셨으면 부가세를 빼지 않거나 빼고 있다고 안다', () => {
  let n = 0; const bad = [];
  for (const day of [0, 5, 40]) for (const [file, raws] of Object.entries({없음: [], 카드: [fileOf('biz', 0)], 현금영수증: [fileOf('biz', 0, {cash: true})], 계산서: [fileOf('ii', day)], '카드와 계산서': [fileOf('biz', 0), fileOf('ii', day)]})) for (const a of SLIPS) for (const b of [null, ...SLIPS]) for (const treat of [-1, 0, 1]) {
    const papers = [a, b].filter(Boolean), pays = [...papers.map(v => v[0]), ...raws.map(r => (r.kind === 'ii' ? 'bill' : r.cash ? 'proof' : 'card'))]; if (treat >= papers.length || (b && a[0] === b[0]) || (pays.includes('card') && pays.includes('proof'))) continue; n++;
    const isTreat = treat >= 0, {s, entries, g, vat} = booked(papers.map((v, i) => paperOf(i, v, day, i === treat ? {cat: '접대'} : {})), raws), good = pays.some(k => ['card', 'proof', 'bill', 'note'].includes(k)), billed = raws.some(r => r.kind === 'ii'), taxed = raws.length > 0 || papers.some(([pay, no, v]) => v && no), say = `${day}일 ${file} ${papers.map((v, i) => v.join('') + (i === treat ? ' 접대' : '')).join(' + ')}`;
    if (g !== (isTreat && !good ? 0 : 140800)) bad.push(`${say}: 비용 ${g}`); if (!isTreat && !pays.includes('note') && vat !== (taxed ? 12800 : 0)) bad.push(`${say}: 부가세 ${vat}`); if (isTreat && vat && !billed) bad.push(`${say}: 접대인데 부가세 ${vat}`);
    if (isTreat && vat && ![...s.met.of].some(([id, m]) => s.list.find(x => x.id === id).cat === '접대' && entries.some(e => e.ded && e.raws.some(r => r.id === m.id)))) bad.push(`${say}: 막지 못한 것을 모른다`);
  }
  assert.ok(n > 2000, String(n)); assert.deepEqual(bad.slice(0, 5), []);
});
test('산 것을 다 돌려받으시면 비용도 부가세도 0원으로 돌아온다. 부가세를 뺀 적 없는 것은 도로 더하지 않는다', () => {
  const T = {cat: '접대'}, buys = {카드: [['card', 1, 1]], '번호 없는 카드': [['card', 0, 1]], '접대 카드': [['card', 1, 1], T], '간이과세 카드': [['card', 1, 1], {seller: 'simple'}], 현금영수증: [['proof', 1, 1]], '접대 현금영수증': [['proof', 1, 1], T], 소득공제용: [['home', 1, 0]], 간이영수증: [['plain', 0, 0]], 계산서: [['bill', 1, 1]], '접대 계산서': [['bill', 1, 1], T]}, bad = [];
  for (const [name, [paper, more]] of Object.entries(buys)) for (const note of ['', 'bill']) for (const raws of [[], [fileOf(paper[0] === 'bill' ? 'ii' : 'biz', 0, ['proof', 'home'].includes(paper[0]) ? {cash: true} : {})]]) for (const part of [1, 4]) {
    // 접대로 사신 것의 카드 전표와 계산서를 둘 다 물리시고 그 결제가 카드 내역에도 있으면 비용을 한 번 더 덜어 낸다. 아주 드물고 세금이 더 나오는 쪽이라 그대로 둔다
    if (note && (paper[0] === 'bill' || (raws.length && more?.cat))) continue; const bought = [paperOf(0, paper, 0, more), ...(note ? [paperOf(1, ['bill', 1, 1], 3)] : [])], g = {g: 140800 / part, vat: 12800 / part, back: true}, card = ['home', 'plain'].includes(paper[0]) ? 'proof' : paper[0], gone = [paperOf(2, [card, 1, 1], 5, {...g, date: dayAt(5)}), ...(note ? [paperOf(3, ['bill', 1, 1], 5, g)] : [])];
    if (name === '간이영수증' && raws.length) continue; const was = booked(bought, raws), now = booked([...bought, ...gone], raws), want = [was.g - 140800 / part, was.vat - was.vat / part]; if (now.g !== want[0] || now.vat !== want[1]) bad.push(`${name} ${note} ${raws.length ? '파일' : ''} ${part}: ${[was.g, was.vat]} → ${[now.g, now.vat]}`);
  }
  assert.deepEqual(bad, []);
  // 넉 달 전에 사신 것도 찾는다
  const far = booked([paperOf(0, ['card', 1, 1], 0, T), paperOf(1, ['card', 1, 1], 0, {back: true, date: dayAt(100)})], []); assert.deepEqual([far.g, far.vat], [0, 0]);
});
test('같은 가게의 간이영수증이나 접대 전표가 함께 있고 돌려받은 전표의 가게 이름이 조금 달라도, 뺀 부가세를 도로 더한다', () => {
  const others = {없음: [], 간이영수증: [paperOf(0, ['plain', 1, 0], 0, {g: 55000, date: dayAt(-2)})], 접대: [paperOf(0, ['card', 1, 1], 0, {g: 55000, vat: 5000, date: dayAt(-2), cat: '접대'})]}, back = (name, no, g, vat) => paperOf(2, ['card', no, 1], 0, {name, g, vat, back: true, date: dayAt(4)}), bad = [];
  for (const [what, other] of Object.entries(others)) for (const [name, no] of [[DEAL.name, 1], ['온새미로 포장재 본점', 1], ['온새미로', 0], ['ONSAEMIRO', 1], ['온새미로 포장제', 0]]) {
    const had = [...other, paperOf(1, ['card', 1, 1], 0, {g: 33000, vat: 3000})], was = booked(had, []), now = booked([...had, back(name, no, 33000, 3000)], []); if (was.vat !== 3000 || now.g !== was.g - 33000 || now.vat) bad.push(`${what} ${name}: ${[was.g, was.vat]} → ${[now.g, now.vat]}`);
  }
  assert.deepEqual(bad, []);
  // 금액이 꼭 같은 것이 접대로 사신 것뿐이면 그것을 물리신 것이다. 다른 날 카드로 사신 것의 부가세는 그대로 뺀다
  const own = booked([...others.접대, paperOf(1, ['card', 1, 1], 0, {g: 66000, vat: 6000}), back('온새미로 포장재 본점', 1, 55000, 5000)], []); assert.deepEqual([own.g, own.vat], [66000, 6000]);
});
test('접대로 사신 것을 돌려받으신 전표는 부가세를 도로 더하지 않는다고 앞뒤로 말한다', async t => {
  const x = world(t); await x.drop('카드'); await x.act('receipt.sort', {id: (await x.seat()).now.id, cat: '접대'}); assert.equal((await x.ok()).as, 'spend'); await x.drop('취소'); const {now} = await x.seat(); assert.deepEqual([now.v.back, now.flat], [true, [true, true]]); const r = await x.ok(); assert.deepEqual([r.back, r.say, r.vat], [true, '사실 때 부가세를 빼지 않은 것이라 도로 더하지 않습니다.', 0]);
  const rows = await x.rows(); assert.deepEqual([rows.reduce((a, e) => a + e.g, 0), rows.filter(e => e.ded).length], [0, 0]); assert.equal((await x.seat()).says[now.id], r.say);
  // 산 것이 카드 내역에 있으면 거기 적힌 이름으로 찾아 그 거래를 따른다. 접대라고 하셨으면 뺀 적이 없고, 아니면 뺀 만큼 도로 더한다
  const y = world(t); await y.drop('카드'); await y.act('receipt.sort', {id: (await y.seat()).now.id, cat: '접대'}); await y.ok(); await y.cards(['2026-12-05', '온새미로', '995-81-13202', 128000, 12800]); await y.drop('취소'); assert.deepEqual((await y.seat()).now.flat, [true, true]); assert.equal((await y.ok()).say, undefined); assert.deepEqual((await y.rows()).map(e => pick(e, 'name', 'g', 'ded')), [['온새미로', 140800, false], ['온새미로', -140800, false]]); await y.act('receipt.see', {id: (await y.seat()).met.rows[0].id}); await y.act('receipt.sort', {id: (await y.seat()).now.id, cat: '재료와 상품'}); await y.ok(); assert.deepEqual((await y.rows()).map(e => pick(e, 'g', 'ded')), [[140800, true], [-140800, true]]);
  // 못 읽은 사진을 손으로 적으신 취소 전표에서 부가세 칸을 비우시면 합계의 11분의 1로 본다. 전부 면세로 보지 않는다
  for (const name of ['못읽음', '아이폰', '바다']) { const z = world(t); await z.drop('카드'); await z.ok(); await z.drop(name); const q = await z.act('receipt.ok', {id: (await z.seat()).now.id, date: '2026-12-08', name: '온새미로 포장재', no: '9958113202', g: 140800, pay: 'card', back: true}); assert.match(q.say, /11분의 1/, name); assert.equal((await z.rows()).filter(e => e.ded).reduce((a, e) => a + e.vat, 0), 0); }
});
test('산 곳의 사업자번호가 없는 카드 전표와 세금계산서는 부가세를 빼지 않고, 면세가 섞인 영수증은 나머지에서만 뺀다', async t => {
  const x = world(t); await x.drop('카드'); const {now} = await x.seat(); assert.deepEqual(now.ways.map(l => l.map(w => w.slice(0, 14))), [['영수증에 부가세가 따로 적', '산 곳의 사업자번호가 없어', CUT.slice(0, 14)], ['영수증에 부가세가 따로 적', '산 곳의 사업자번호가 없어', '부가세를 빼 주는 곳이면 ']], '적으시는 대로 바뀔 말을 함께 준다'); assert.equal(now.look, true); assert.equal((await x.ok({no: ''})).vat, 0); let [e] = await x.rows(); assert.deepEqual(pick(e, 'ded', 'g'), [false, 140800]); assert.match((await x.seat()).says[now.id], /사업자번호가 없어/);
  await x.act('receipt.see', {id: now.id}); assert.match((await x.act('receipt.ok', {id: now.id, date: '2026-12-03', name: '온새미로', no: '', g: 140800, vat: 12800, pay: 'bill'})).message, /번호가 없는 종이면 영수증 종류를 간이영수증으로/); assert.equal((await x.ok({no: '995-81-13202', pay: 'bill'})).vat, 12800);
  // 물건값을 면세로 잘못 읽은 전표. 부가세를 적으시면 그 부가세를 쓴다
  const y = world(t); y.eye.pages = {카드: page('온새미로 포장재', '사업자번호: 995-81-13202', '거래일시: 2026-12-03 14:22', 'KB국민카드', '승인번호 00417266', '면세물품 110,000원', '합계 110,000원', '신용승인')}; await y.drop('카드'); let s = await y.seat(); assert.deepEqual(pick(s.now.v, 'g', 'free'), [110000, 110000]);
  assert.match((await y.act('receipt.ok', {id: s.now.id, date: '2026-12-03', name: '온새미로', no: '995-81-13202', g: 110000, vat: 10000, free: 99000, pay: 'card'})).message, /면세로 산 것을 뺀 금액의 11분의 1/); assert.equal((await y.ok({vat: 10000})).vat, 10000); [e] = await y.rows(); assert.deepEqual(pick(e, 'vat', 'ded'), [10000, true]);
  await y.act('receipt.see', {id: s.now.id}); assert.match((await y.act('receipt.ok', {id: s.now.id, date: '2026-12-03', name: '온새미로', no: '995-81-13202', g: 110000, vat: 10000, free: 110000, pay: 'card'})).message, /면세로 산 것을 뺀 금액의 11분의 1/, '손수 적으신 면세 금액은 바꾸지 않고 어긋난다고 말한다'); assert.equal((await y.ok({vat: 1000, free: 99000})).vat, 1000); s = await y.seat(); assert.equal(s.years['2026'].vat, 1000);
  // 합계를 고치시면 전부 면세이던 것은 그대로 전부 면세이고, 부가세 칸이 없는 간이영수증은 잘못 읽은 면세 금액에 막히지 않는다
  const z = world(t); z.eye.pages = y.eye.pages; await z.drop('카드'); const {id} = (await z.seat()).now; await z.ok({g: 88000}); assert.deepEqual(pick((await z.rows())[0], 'g', 'why'), [88000, '면세']); await z.act('receipt.see', {id}); assert.equal((await z.ok({pay: 'plain', g: 20000, cat: '배송'})).as, 'spend');
  // 면세 사업이면 번호가 없어도 부가세를 말하지 않는다. 어차피 빼지 않는다
  const w = world(t); await w.act('drop', {paths: [w.put('매입전자세금계산서목록.xls', F.xls([F.invoices('ii', [['2026-07-05', 'a-1', '222-33-44444', '만든빌딩', 500000, 50000, '임대료']], {me: '123-95-67891'})]))]}); await w.drop('카드'); const free = (await w.seat()).now; assert.match(free.ways[0][1], /면세 사업이라/); await w.drop('국수'); await w.act('receipt.each', {}); await w.act('receipt.next', {id: free.id}); assert.match((await w.seat()).now.say, /면세 사업이라/); assert.deepEqual(pick(await w.ok(), 'ask', 'say'), [undefined, '면세 사업이라 부가세는 따로 없고 비용으로 적습니다.'], '뺄 부가세가 없으니 부가세를 여쭙는다고 하지 않는다'); await w.ok({no: ''}); assert.equal((await w.seat()).says[free.id], undefined);
});
test('칸을 고치시는 동안 화면이 할 말을 함께 준다. 이름을 고치셨을 때와 합계가 3만 원을 넘을 때의 말이 따로 있다', async t => {
  const x = world(t); x.eye.pages = {카드: slipOf('가온미용실', '995-81-13202', '2026-12-03', 20000, '00417266'), 카드2: page('온새미로 포장재', '합계 11,000원', '부가세 1,000원', '신용승인', 'KB국민카드'), 간이: PAGES.간이}; await x.drop('카드'); let {now} = await x.seat(); assert.match(now.say, /부가세를 빼 주지 않는 업종/); assert.equal(now.ways[0][2], now.say); assert.equal(now.ways[1][2], '부가세를 빼 주는 곳이면 ' + CUT, '고치신 이름은 어떤 곳인지 아직 모른다'); assert.equal((await x.ok({name: '가온상사'})).vat, 2000);
  // 날짜를 못 읽은 장도 지금 아는 만큼 말한다
  await x.drop('카드2'); ({now} = await x.seat()); assert.deepEqual([now.v.date, now.v.no], [undefined, undefined]); assert.match(now.say, /사업자번호가 없어/); await x.act('receipt.no', {id: now.id});
  await x.drop('간이'); ({now} = await x.seat()); assert.deepEqual([now.ways, now.tiers.at], [undefined, 30000]); for (const [small, big] of now.tiers.say) { assert.doesNotMatch(small, /가산세/); assert.match(big, /가산세 2%/); } assert.equal(now.say, now.tiers.say[0][1]); await x.act('receipt.sort', {id: now.id, cat: '접대'}); ({now} = await x.seat()); for (const [small, big] of now.tiers.say) { assert.doesNotMatch(small, /세지 않습니다/); assert.match(big, /장부에 세지 않습니다/); }
});
test('합계를 고치셔도 화면에 서 있던 면세 금액은 그대로 적고, 부가세는 그것을 뺀 금액과 견준다', async t => {
  const x = world(t); x.eye.pages = {카드: page('온새미로 포장재', '사업자번호: 995-81-13202', '거래일시: 2026-12-03 14:22', 'KB국민카드', '승인번호 00417266', '면세물품 99,000원', '공급가액 17,272원', '부가세 1,727원', '합계 117,999원', '신용승인')}; await x.drop('카드'); const {now} = await x.seat(); assert.equal(now.v.free, 99000); const at = {id: now.id, date: '2026-12-03', name: '온새미로', no: '995-81-13202', g: 110000, pay: 'card'};
  assert.match((await x.act('receipt.ok', {...at, vat: 10000})).message, /면세로 산 것을 뺀 금액의 11분의 1/); assert.equal((await x.act('receipt.ok', {...at, vat: 1000})).vat, 1000); await x.act('receipt.see', {id: now.id}); assert.deepEqual(pick((await x.seat()).now.v, 'g', 'vat', 'free'), [110000, 1000, 99000]);
});
test('종이 세금계산서는 우리가 끊어 드린 것일 수도 있어 또렷이 읽혀도 한 장씩 여쭌다', async t => {
  const x = world(t), bill = (no, ap) => page('세금계산서', `등록번호 ${no}`, '공급자 가온철물', '공급받는자 솔리가게', '작성일자 2026-12-03', '공급가액 20,000원', '세액 2,000원', '합계금액 22,000원', '청구금액 22,000원', `일련번호 ${ap}`); x.eye.pages = {카드: bill('995-81-13202', '1'), 카드2: bill('994-27-30619', '2')}; await x.drop('카드', '카드2'); const s = await x.seat(); assert.deepEqual([s.now.v.pay, s.now.v.vat, s.clear, s.sure], ['bill', 2000, 0, []]);
});
test('포인트를 섞어 낸 영수증은 카드로 낸 금액으로 채우고 영수증의 합계를 함께 알린다', async t => {
  const x = world(t); x.eye.pages = {카드: page('온새미로 포장재', '사업자번호: 995-81-13202', '거래일시: 2026-12-03 14:22', '합계 50,000원', '포인트사용 5,000원', '카드결제 45,000원', '부가세 4,545원', '신용승인', '승인번호 00417266')}; await x.drop('카드'); const {now} = await x.seat(); assert.deepEqual([now.v.g, now.v.vat, now.whole, now.easy], [45000, 4090, 50000, undefined]); await x.ok(); assert.equal((await x.rows())[0].g, 45000);
});
test('통장에서 그 가게로 나간 돈이 있으면 계좌로 보내신 것으로 보고 한 건으로 센다', async t => {
  const x = world(t); await x.bank(['2026-12-06 09:00', '마두레', 52000, 0, 900000], ['2026-12-20 09:00', '알파상사', 52000, 0, 800000]); await x.drop('간이'); const {now} = await x.seat(); assert.deepEqual([now.met.kind, now.met.name, now.v.pay], ['bank', '마두레', 'sent'], '대표자 이름으로 찾는다');
  const r = await x.ok({cat: '장비와 소품'}); assert.deepEqual(pick(r, 'as', 'paid'), ['spend', 'bank']); const rows = await x.rows(); assert.equal(rows.length, 2, '맞은 출금은 따로 서지 않는다'); assert.deepEqual(pick(rows.find(e => e.part === 'receipt'), 'name', 'g', 'got', 'cat'), ['두레박그릇', 52000, 52000, '장비와 소품']);
  // 현금으로 냈다고 두셨어도 그 출금과 한 건이다. 다른 거래라고 하시면 따로 센다
  await x.act('receipt.see', {id: now.id}); await x.ok({pay: 'plain', cat: '장비와 소품'}); assert.equal((await x.rows()).length, 2); await x.act('receipt.apart', {id: now.id}); assert.equal((await x.rows()).length, 3);
  // 통장 파일이 나중에 들어와도 같다
  const y = world(t); await y.drop('간이'); await y.ok(); assert.equal((await y.rows()).length, 1); await y.bank(['2026-12-06 09:00', '마두레', 52000, 0, 900000]); assert.equal((await y.rows()).length, 1);
});
test('식당의 카드 전표는 이름에 식당이 없어도 직원과 드신 것인지 장부가 여쭙고, 그 전에는 부가세를 빼지 않는다', async t => {
  const x = world(t); await x.drop('국수'); assert.match((await x.seat()).now.say, /한 가지만 더 여쭙니다/); const r = await x.ok(); assert.deepEqual(pick(r, 'as', 'say', 'ask'), ['line', undefined, true]); const [e] = await x.rows(); assert.deepEqual(pick(e, 'cat', 'ded', 'ask'), ['식사', false, 'food']); assert.equal((await x.seat()).years['2026'].vat, undefined);
});
/* 누르시기 전에 한 말이 누르신 뒤의 장부와 같은가 */
const eat = (name, day, ap) => slipOf(name, '991-32-76041', day, 40000, ap, '[매장] 테이블 07 No.0132'), after = async x => (await x.tax.snapshot()).now;
test('앞서 정하신 답이 있는 곳은 다시 여쭙지 않고, 그 답대로 적는다고 앞뒤로 말한다', async t => {
  for (const [ans, say, ded] of [['staff', '앞서 「직원 식사」라고 정하신 대로 ' + CUT, true], ['own', '앞서 「내 식사」라고 정하신 대로 개인 돈으로 적습니다. 가게 비용으로는 세지 않습니다.', false]]) {
    const x = world(t); x.eye.pages = {국수: PAGES.국수, 카드: eat('바다솜 국수집', '2026-12-08', '00417301'), 카드2: slipOf('만든식당', '997-01-28830', '2026-12-09', 30000, '00417302')}; await x.drop('국수'); assert.equal((await x.ok()).ask, true); await x.act('pick', {group: 'food', ans, key: (await after(x)).key});
    await x.drop('카드'); const {now} = await x.seat(); assert.equal(now.say, say); assert.deepEqual(now.ways.map(l => l[2]), [say, say], '칸을 고치시는 동안의 말도 같다. 식당의 영수증은 이름을 고치셔도 같은 물음이다'); const r = await x.ok(); assert.deepEqual(pick(r, 'ask', 'say', 'vat'), [undefined, say, ded ? 4000 : 0]); const e = (await x.rows()).find(v => v.date === '2026-12-08'); assert.deepEqual(pick(e, 'ded', 'own'), [ded, !ded]);
    // 다른 식당도 같은 물음이라 그 답을 쓴다. 다음에도 이렇게 적기를 끄시면 다시 여쭙는다
    await x.drop('카드2'); const {now: other} = await x.seat(); assert.deepEqual([other.say, other.ways[1][2]], [say, '부가세를 빼 주는 곳이면 ' + CUT], '이름으로만 식당인 줄 안 곳은 고치시면 모른다'); await x.act('rule', {on: false}); assert.match((await x.seat()).now.say, /한 가지만 더 여쭙니다/); assert.equal((await x.ok()).ask, true);
  }
  // 개인 돈이라고 정하신 곳과 접대로 정하신 곳. 부가세 칸을 비우셔도 개인 돈이라고 말한다
  const y = world(t); y.eye.pages = {카드: PAGES.카드, 카드2: slipOf('온새미로 포장재', '995-81-13202', '2026-12-08', 20000, '00417303'), 카드3: slipOf('온새미로 포장재', '995-81-13202', '2026-12-09', 30000, '00417304')}; await y.drop('카드'); await y.ok(); const [{id}] = await y.rows(); await y.act('cat', {id, cat: '접대'}); await y.drop('카드2'); let {now} = await y.seat(); assert.equal(now.say, '앞서 접대로 정하신 곳이라 부가세는 빼지 않고 비용으로 적습니다.'); let r = await y.ok(); assert.deepEqual(pick(r, 'say', 'vat', 'ask'), [now.say, 0, undefined]);
  await y.act('own', {id, own: true}); await y.drop('카드3'); ({now} = await y.seat()); assert.match(now.say, /^앞서 개인 돈으로 정하신 곳이라/); assert.equal(now.ways[0][0], now.say); r = await y.ok({vat: undefined}); assert.equal(r.say, now.say); assert.equal((await y.rows()).find(e => e.date === '2026-12-09').own, true); assert.deepEqual((await y.seat()).years['2026'].own, {n: 2, g: 173800}, '비용으로 세지 않는 것은 따로 센다');
});
test('종이 세금계산서의 대금을 카드로 내셨으면 그 결제와 한 건으로 세고, 부가세를 한 번만 뺀다고 앞뒤로 말한다', async t => {
  const once = '낼 부가세에서 {vat}을 한 번만 뺍니다.', x = world(t); await x.cards(['2026-12-04', '별빛문구', '994-27-30619', 20000, 2000]); await x.drop('카드2'); let {now} = await x.seat(); const {id} = now; assert.equal(now.met.kind, 'biz'); await x.act('receipt.sort', {id, pay: 'bill'}); ({now} = await x.seat()); assert.deepEqual([now.met, now.paid.kind, now.paid.name, now.say], [undefined, 'biz', '별빛문구', once]);
  let r = await x.ok(); assert.deepEqual(pick(r, 'as', 'paid', 'vat', 'say'), ['bill', 'biz', 2000, once]); assert.deepEqual((await x.rows()).map(e => pick(e, 'g', 'vat', 'ded')), [[22000, 2000, true]]);
  // 빼셔도 카드로 내신 결제는 남는다
  await x.act('receipt.see', {id}); assert.equal((await x.seat()).now.kept, 'biz'); r = await x.act('receipt.erase', {id}); assert.equal(r.kept, 'biz'); assert.equal((await x.rows()).length, 1); await x.act('undo', {token: r.undo});
  // 접대라고 하시면 그 결제의 부가세도 빼지 않는다. 비용으로 따로 적으면 같은 돈이 두 번 선다
  await x.act('receipt.see', {id}); await x.act('receipt.sort', {id, cat: '접대'}); ({now} = await x.seat()); assert.deepEqual([now.met?.kind, now.treat], ['biz', 'self']); r = await x.ok(); assert.deepEqual(pick(r, 'as', 'treat'), ['met', 'self']); assert.deepEqual((await x.rows()).map(e => pick(e, 'g', 'ded')), [[22000, false]]);
});
test('계산서를 받고 카드로 내신 것은 장부가 한 건으로 묶는다고 앞뒤로 말하고, 부가세를 따로 뺀다고 하지 않는다', async t => {
  const bill = day => [day, 'a-1', '995-81-13202', '온새미로 포장재', 128000, 12800, '상자'], file = (x, ...rows) => x.act('drop', {paths: [x.put('매입전자세금계산서목록.xls', F.xls([F.invoices('ii', rows)]))]}), vats = async x => (await x.rows()).map(e => pick(e, 'g', 'vat', 'ded'));
  // 홈택스에서 받은 계산서. 또렷이 읽혔어도 모아서 여쭙지 않고 한 장씩 말한다
  const x = world(t); await file(x, bill('2026-12-05')); await x.drop('카드'); let s = await x.seat(), {now} = s; const {id} = now; assert.equal(s.clear, 0); assert.equal(now.met, undefined); assert.deepEqual(pick(now.paid, 'kind', 'date', 'name', 'mine'), ['ii', '2026-12-05', '온새미로 포장재', undefined]); assert.equal(now.ways[0][2], CUT, '날짜나 합계를 고치시면 따로 서는 영수증이다');
  let r = await x.ok(); assert.deepEqual(pick(r, 'as', 'paid', 'vat', 'say', 'ask'), ['line', 'ii', undefined, undefined, undefined]); assert.deepEqual(await vats(x), [[140800, 12800, true]]); s = await x.seat(); assert.deepEqual([s.total, s.years], [1, {}], '계산서로 센 거래는 영수증의 합계에 더하지 않는다');
  await x.act('receipt.see', {id}); assert.equal((await x.seat()).now.kept, 'ii'); r = await x.act('receipt.erase', {id}); assert.equal(r.kept, 'ii'); assert.deepEqual(await vats(x), [[140800, 12800, true]]);
  // 종이 계산서와 카드 영수증을 둘 다 넣으셨다. 날이 달라도 장부가 한 건으로 묶는다. 어느 것을 먼저 넣으셔도 같다
  const pages = {카드: PAGES.카드, 계산서: slipOf('온새미로 포장재', '995-81-13202', '2026-12-05', 128000, '')}; pages.계산서.words = pages.계산서.words.filter(w => !/승인|국민카드/.test(w[0]));
  const y = world(t); y.eye.pages = pages; await y.drop('카드'); await y.ok(); await y.drop('계산서'); await y.act('receipt.sort', {id: (await y.seat()).now.id, pay: 'bill'}); ({now} = await y.seat()); assert.deepEqual([now.twin, now.paid.kind, now.paid.mine, now.say], [undefined, 'biz', true, '낼 부가세에서 {vat}을 한 번만 뺍니다.']);
  r = await y.ok(); assert.deepEqual(pick(r, 'as', 'paid', 'vat'), ['bill', 'biz', 12800]); assert.deepEqual(await vats(y), [[140800, 12800, true]]); const year = (await y.seat()).years['2026']; assert.deepEqual(pick(year, 'n', 'g', 'vat'), [1, 140800, 12800]); assert.equal((await y.act('receipt.erase', {id: now.id})).kept, 'twin'); assert.deepEqual(await vats(y), [[140800, 12800, true]]);
  const z = world(t); z.eye.pages = pages; await z.drop('계산서'); await z.act('receipt.sort', {id: (await z.seat()).now.id, pay: 'bill'}); await z.ok(); await z.drop('카드'); s = await z.seat(); assert.deepEqual([s.clear, s.now.paid.kind, s.now.paid.mine], [0, 'ii', true]); assert.deepEqual(pick(await z.ok(), 'as', 'paid', 'say'), ['line', 'ii', undefined]); assert.deepEqual(await vats(z), [[140800, 12800, true]]); assert.equal((await z.seat()).years['2026'].n, 1);
  // 계산서 한 장의 대금을 둘로 나눠 내셨다. 둘째 장이 와서 합이 맞으면 장부가 묶는다
  const w = world(t); w.eye.pages = {카드: slipOf('온새미로 포장재', '995-81-13202', '2026-12-03', 100000, '00417311'), 카드2: slipOf('온새미로 포장재', '995-81-13202', '2026-12-04', 200000, '00417312')}; await file(w, ['2026-12-05', 'a-2', '995-81-13202', '온새미로 포장재', 300000, 30000, '상자']); await w.drop('카드'); assert.equal((await w.ok()).vat, 10000); await w.drop('카드2'); ({now} = await w.seat()); assert.equal(now.paid?.kind, 'ii'); assert.equal((await w.ok()).paid, 'ii'); assert.deepEqual(await vats(w), [[330000, 30000, true]]);
});
test('종이 계산서와 함께 받은 간이영수증은 날이 달라도 두 번 세지 않는다', async t => {
  const pages = {간이: page('간 이 영 수 증', '상호 온새미로 포장재', '사업자번호 995-81-13202', '작성일 2026-12-03', '합계 140,800원'), 계산서: page('세금계산서', '등록번호 995-81-13202', '공급자 온새미로 포장재', '상호 온새미로 포장재', '공급받는자 솔리가게', '작성일자 2026-12-08', '공급가액 128,000원', '세액 12,800원', '합계금액 140,800원')};
  const x = world(t); x.eye.pages = pages; await x.drop('간이'); assert.equal((await x.ok()).as, 'spend'); await x.drop('계산서'); let {now} = await x.seat(); assert.deepEqual(pick(now.twin, 'pay', 'date', 'swap'), ['plain', '2026-12-03', true]); assert.deepEqual(pick(await x.ok(), 'as', 'vat', 'swap'), ['bill', 12800, true]); assert.deepEqual((await x.rows()).map(e => pick(e, 'date', 'g', 'ded')), [['2026-12-08', 140800, true]]);
  const y = world(t); y.eye.pages = pages; await y.drop('계산서'); await y.ok(); await y.drop('간이'); ({now} = await y.seat()); assert.deepEqual(pick(now.twin, 'pay', 'swap'), ['bill', undefined]); await y.act('receipt.two', {id: now.id}); await y.ok(); assert.equal((await y.rows()).length, 2, '다른 거래라고 하시면 둘 다 센다');
});
test('이미 있는 거래의 영수증에서 날짜를 고치시면, 앞서 정하신 답대로 따로 선다고 말한다', async t => {
  const x = world(t); x.eye.pages = {카드: slipOf('쿠팡 주식회사', '995-81-13202', '2026-12-03', 20000, '00417321')}; await x.cards(['2026-12-03', '쿠팡', '995-81-13202', 20000, 2000]); const {asks: [q], key} = await after(x); await x.act('pick', {group: q.key, ans: 'own', key}); await x.drop('카드'); const {now} = await x.seat(); assert.equal(now.met.kind, 'biz'); for (const names of now.ways.slice(0, 1)) for (const w of names) assert.match(w, /개인 돈/);
  const r = await x.ok({date: '2026-12-09'}); assert.deepEqual([r.as, /개인 돈/.test(r.say)], ['line', true]); assert.equal((await x.rows()).find(e => e.date === '2026-12-09').own, true);
});
test('한 건인 통장 줄에 하신 답은 한 건일 때만 말하고, 합계를 고치셔서 갈라지면 말하지 않는다', async t => {
  const own = /개인 돈으로/, x = world(t); x.eye.pages = {카드: slipOf('새벽상회', '995-81-13202', '2026-12-05', 30000, '00417331'), 카드2: slipOf('새벽상회', '995-81-13202', '2026-12-09', 30000, '00417332')};
  await x.bank(['2026-12-05 09:00', '새벽상회', 33000, 0, 900000], ['2026-12-09 09:00', '새벽상회', 33000, 0, 867000]); const {asks: [q], key} = await after(x); await x.act('pick', {group: q.key, ans: 'own', key});
  await x.drop('카드'); let {now} = await x.seat(); assert.equal(now.paid.kind, 'bank'); assert.match(now.say, own); for (const w of now.here) assert.match(w, own, '부가세 칸만 고치시면 그대로 한 건이다'); for (const w of now.ways.flat()) assert.doesNotMatch(w, own);
  let r = await x.ok({vat: 2000}); assert.deepEqual([r.as, r.paid, own.test(r.say)], ['line', 'bank', true]); await x.drop('카드2'); r = await x.ok({g: 11000, vat: 1000}); assert.deepEqual(pick(r, 'as', 'paid', 'say', 'vat'), ['line', undefined, CUT, 1000]); assert.equal((await x.rows()).find(e => e.g === 11000).own, false);
});
test('계산서 한 장의 대금을 나눠 내신 것과 일부만 돌려받으신 것도, 누르시기 전의 말이 장부와 같다', async t => {
  const shop = ['온새미로 포장재', '995-81-13202'], note = (...v) => { const p = slipOf(...shop, ...v, ''); return {...p, words: p.words.filter(w => !/승인|국민카드/.test(w[0]))}; }, sums = async x => (await x.rows()).map(e => pick(e, 'g', 'vat', 'ded'));
  const pages = {하나: slipOf(...shop, '2026-12-03', 10000, '00417361'), 둘: slipOf(...shop, '2026-12-04', 20000, '00417362'), 계산서: note('2026-12-05', 30000)};
  // 카드로 두 번 내신 뒤에 종이 계산서를 넣으셨다
  const x = world(t); x.eye.pages = pages; await x.drop('하나'); await x.ok(); await x.drop('둘'); await x.ok(); await x.drop('계산서'); await x.act('receipt.sort', {id: (await x.seat()).now.id, pay: 'bill'}); let {now} = await x.seat(); assert.deepEqual([now.paid?.kind, now.paid?.mine], ['biz', true]); assert.equal((await x.ok()).paid, 'biz'); assert.deepEqual(await sums(x), [[33000, 3000, true]]);
  // 그 계산서의 대금이 통장에서 이미 나갔으면 카드 영수증은 따로 산 것이다
  const y = world(t); y.eye.pages = pages; await y.act('drop', {paths: [y.put('매입전자세금계산서목록.xls', F.xls([F.invoices('ii', [['2026-12-05', 'a-3', shop[1], shop[0], 30000, 3000, '상자']])]))]}); await y.bank(['2026-12-05 11:00', '온새미로포장재', 33000, 0, 1]); await y.drop('하나'); await y.ok(); await y.drop('둘'); ({now} = await y.seat()); assert.equal(now.paid, undefined); assert.equal((await y.ok()).paid, undefined); assert.equal((await y.rows()).length, 3);
  // 산 것의 절반을 돌려받으셨고, 통장에서는 남은 금액만 나갔다
  const z = world(t); z.eye.pages = {산것: pages.둘, 취소: page(shop[0], `사업자번호: ${shop[1]}`, '거래일시: 2026-12-05 11:00', 'KB국민카드', '승인번호 00417399', '신용승인취소', '공급가액 -10,000원', '부가세 -1,000원', '합계 -11,000원')};
  await z.bank(['2026-12-05 11:30', '온새미로포장재', 11000, 0, 1]); await z.drop('취소'); await z.ok(); await z.drop('산것'); ({now} = await z.seat()); const r = await z.ok(); assert.equal(r.paid, now.paid?.kind, '장부가 어떻게 묶든 앞뒤의 말이 같다'); assert.equal((await z.rows()).filter(e => e.g === 22000).length, 1);
});
test('이미 적은 영수증의 짝은 정말 한 건으로 묶인 것만 말하고, 빼도 남는다는 말은 그 거래가 남을 때만 한다', async t => {
  // 승인번호를 못 읽은 둘째 장은 앞뒤의 두 장과 다 닮았다. 그런데 그 두 장은 승인번호가 달라 서로 다른 거래다
  const of = ap => slipOf('별빛문구', '994-27-30619', '2026-12-04', 20000, ap), blind = of(''), x = world(t); x.eye.pages = {하나: of('55512345'), 둘: {...blind, words: blind.words.filter(w => w[0] !== '승인번호')}, 셋: of('00417266')};
  const ids = []; for (const [name, as] of [['하나', 'line'], ['둘', 'dup'], ['셋', 'line']]) { await x.drop(name); const s = await x.seat(), v = s.now || s.sure[0]; ids.push(v.id); if (!s.now) await x.act('receipt.each'); assert.equal((await x.ok()).as, as, name); }
  assert.equal((await x.rows()).length, 2); const seen = async id => { await x.act('receipt.see', {id}); return (await x.seat()).now; }; assert.equal((await seen(ids[2])).twin, undefined); assert.equal((await seen(ids[0])).twin.id, ids[1]); const two = await seen(ids[1]); assert.deepEqual([two.twin.id, two.dup, two.kept], [ids[0], true, 'twin']);
  // 카드 전표를 빼면, 남은 간이영수증은 카드 내역에 따로 있던 거래와 한 건이 된다. 전표로 적은 거래는 장부에서 빠진다
  const y = world(t); y.eye.pages = {전표: slipOf('별빛문구', '997-01-28830', '2026-12-04', 20000, '00417267'), 간이: page('간 이 영 수 증', '상호 별빛문구', '2026-12-04 14:22', '합계 22,000원')}; await y.cards(['2026-12-05', '별빛문구', '994-27-30619', 20000, 2000]); await y.drop('전표'); const {id} = (await y.seat()).now; await y.ok(); assert.equal((await y.rows()).length, 2);
  await y.drop('간이'); assert.equal((await y.ok()).as, 'dup'); const gone = await y.act('receipt.erase', {id}); assert.equal(gone.kept, undefined); assert.equal((await y.rows()).length, 1); await y.act('undo', {token: gone.undo}); const {rows: [{id: plain}]} = (await y.seat()).dup; assert.equal((await y.act('receipt.erase', {id: plain})).kept, 'twin'); assert.equal((await y.rows()).length, 2);
});
test('적힌 꼴마다 장부가 여쭙는 것이 다르면 말도 그대로 다르고, 날짜에 따라 달라지면 그렇다고 알려 준다', async t => {
  const own = /개인 돈으로/, x = world(t); x.eye.pages = {식사: eat('만든식당', '2026-12-05', '00417341'), 식사2: eat('만든식당', '2026-12-06', '00417342'), 식사3: page('만든식당', '[매장] 테이블 07 No.0132', '거래일시: 2026-12-07 14:22', 'KB국민카드', '승인번호 00417343', '공급가액 40,000원', '부가세 4,000원', '합계 44,000원', '신용승인')};
  await x.drop('식사'); let {now} = await x.seat(); assert.equal(now.shifts, undefined, '정하신 답이 없다'); await x.ok(); const {asks: [q], key} = await after(x); await x.act('pick', {group: q.key, ans: 'own', key});
  // 부가세나 사업자번호가 없으면 장부가 누구와 드셨는지 여쭙지 않는다. 그래서 앞서 하신 답도 쓰지 않는다
  await x.drop('식사2'); ({now} = await x.seat()); assert.deepEqual(now.ways[0].map(w => own.test(w)), [false, false, true]); assert.match(now.say, own); assert.match(now.ways[0][0], /부가세가 따로 적혀 있지 않아/); let r = await x.ok({vat: undefined}); assert.equal(r.say, undefined, '부가세가 없으면 누르신 뒤에 되풀이하지 않는다'); assert.equal((await x.rows()).find(e => e.date === '2026-12-06').own, false);
  await x.drop('식사3'); ({now} = await x.seat()); assert.equal(now.v.no, undefined); assert.equal(now.say, now.ways[0][1]); assert.match(now.say, /사업자번호가 없어/); r = await x.ok(); assert.equal(r.say, now.say);
  // 두 번 찍으신 것 같은 장도, 합계를 고치시면 따로 선다. 그때 할 말을 미리 준다
  await x.act('drop', {paths: [x.file('식사', '또')]}); ({now} = await x.read()); assert.equal(now.twin.date, '2026-12-05'); assert.deepEqual([now.met, now.paid, now.dup, now.out], [undefined, undefined, undefined, undefined]); assert.match(now.ways[0][2], own); r = await x.ok({g: 33000, vat: 3000}); assert.equal(r.say, now.ways[0][2]);
  // 개인 돈이라고 정하신 곳은 정하신 날 뒤의 거래에만 그렇게 센다
  const y = world(t); y.eye.pages = {하나: slipOf('새벽상회', '995-81-13202', '2026-12-05', 30000, '00417351'), 둘: slipOf('새벽상회', '995-81-13202', '2026-12-09', 40000, '00417352')}; await y.drop('하나'); await y.ok(); await y.act('own', {id: (await y.rows())[0].id, own: true}); await y.drop('둘'); ({now} = await y.seat()); assert.equal(now.shifts, true); assert.match(now.say, own); r = await y.ok({date: '2026-12-04'}); assert.equal(r.say, CUT);
  const z = world(t); z.eye.pages = y.eye.pages; await z.drop('둘'); assert.equal((await z.seat()).now.shifts, undefined);
});
test('새 영수증이 앞서 넣은 영수증의 자리에 앉으면, 따로 서게 된 영수증을 앞뒤로 알린다', async t => {
  // 이름만 닿던 간이영수증이 카드 내역의 결제와 한 건으로 서 있다. 사업자번호까지 닿는 전표가 오면 그 결제는 전표의 것이다
  const x = world(t); x.eye.pages = {...PAGES, 간이: page('간 이 영 수 증', '상호 별빛문구', '2026-12-04 09:10', '합계 22,000원')}; await x.cards(['2026-12-04', '별빛문구', '994-27-30619', 20000, 2000]); await x.drop('간이'); const {id} = (await x.seat()).now; assert.equal((await x.ok()).as, 'met'); assert.equal((await x.rows()).length, 1);
  await x.drop('카드2'); const {now} = await x.seat(); assert.deepEqual([now.met.kind, now.out?.id, now.out?.name], ['biz', id, '별빛문구']); const r = await x.ok(); assert.deepEqual([r.as, r.out.id], ['met', id]); assert.deepEqual((await x.rows()).map(e => pick(e, 'g', 'ded')).sort(), [[22000, false], [22000, true]]); await x.act('undo', {token: r.undo}); assert.equal((await x.rows()).length, 1);
});
test('적은 영수증을 고치고, 빼고, 되돌린다. 물린 전표는 돌려받은 돈으로 적는다', async t => {
  const x = world(t); await x.drop('카드'); const {id} = (await x.seat()).now; await x.ok(); await x.act('receipt.see', {id}); let {now} = await x.seat(); assert.deepEqual([now.again, now.v.g, now.src.length > 30], [true, 140800, true]); const fixed = await x.ok({g: 110000, vat: 10000, date: '2026-12-02'}); assert.equal(fixed.again, true); assert.deepEqual(pick((await x.rows())[0], 'g', 'vat', 'date'), [110000, 10000, '2026-12-02']); assert.equal((await x.seat()).now, undefined);
  await x.act('undo', {token: fixed.undo}); assert.equal((await x.rows())[0].g, 140800); await x.act('receipt.see', {id}); assert.equal((await x.act('receipt.next', {id})).was, true); assert.equal((await x.seat()).now, undefined, '그만두기');
  const gone = await x.act('receipt.erase', {id}); assert.equal(gone.was, 'ok'); assert.equal((await x.rows()).length, 0); assert.equal((await x.act('receipt.erase', {id})).message, '이미 뺀 영수증입니다.'); await x.act('undo', {token: gone.undo}); assert.equal((await x.rows()).length, 1);
  await x.drop('취소'); ({now} = await x.seat()); assert.deepEqual([now.v.back, now.v.g, now.v.vat], [true, 140800, 12800]); assert.equal((await x.ok()).back, true); const rows = await x.rows(); assert.equal(rows.reduce((a, e) => a + (e.ded ? e.vat : 0), 0), 0, '앞서 뺀 부가세를 도로 덜어 낸다');
});
test('돌려받은 전표에 부가세가 적혀 있지 않으면 합계에 들었다고 보고 그렇게 말한다. 앞서 뺀 적이 없으면 지출만 덜어 낸다', async t => {
  const slip = (day, ...rows) => page('온새미로 포장재', '사업자번호: 995-81-13202', `거래일시: ${day} 11:00`, 'KB국민카드', ...rows), pages = {...PAGES, 물림: slip('2026-12-08', '승인번호 00417299', '신용승인취소', '합계 -140,800원'), 조금: slip('2026-12-09', '승인번호 00417300', '신용승인취소', '합계 -11,000원'), 맨카드: slip('2026-12-03', '승인번호 00417266', '합계 140,800원', '신용승인')};
  const start = async (first, more) => { const x = world(t); x.eye.pages = pages; await x.drop(first); await x.ok(more); return Object.assign(x, {cut: async () => (await x.rows()).reduce((a, e) => a + (e.ded ? e.vat : 0), 0)}); };
  const x = await start('카드'); assert.equal(await x.cut(), 12800); await x.drop('물림'); let {now} = await x.seat(); const {id} = now; assert.deepEqual([now.v.back, now.v.g, now.v.vat, now.flat], [true, 140800, undefined, undefined]); const r = await x.ok(); assert.match(r.say, /^돌려받은 전표에 부가세가 적혀 있지 않아 합계의 11분의 1로 보았습니다/); assert.equal(await x.cut(), 0, '앞서 뺀 부가세가 남지 않는다'); assert.equal((await x.seat()).says[id], r.say, '거래 자세히에서도 말한다');
  // 0원이라고 적으시면 그대로 듣는다. 고치시는 동안에도 앞서 산 것에서 뺀 부가세가 있다고 안다
  await x.act('receipt.see', {id}); assert.equal((await x.seat()).now.flat, undefined); assert.equal((await x.ok({vat: 0})).say, undefined); assert.equal(await x.cut(), 12800); assert.equal((await x.seat()).says[id], undefined); await x.act('receipt.see', {id}); assert.equal((await x.seat()).now.flat, undefined);
  // 일부만 돌려받으셨으면 그만큼만 덜어 낸다
  const p = await start('카드'); await p.drop('조금'); assert.equal((await p.seat()).now.flat, undefined); assert.match((await p.ok()).say, /11분의 1/); assert.equal(await p.cut(), 11800);
  // 산 영수증에 부가세가 적혀 있지 않아 뺀 적이 없으면 도로 더할 것도 없다. 면세 사업도 그렇다
  for (const back of ['물림', '조금']) { const y = await start('맨카드'); assert.equal(await y.cut(), 0); await y.drop(back); assert.deepEqual((await y.seat()).now.flat, [true, true], back); assert.equal((await y.ok()).say, undefined); assert.equal(await y.cut(), 0); assert.deepEqual((await y.seat()).says, {}); }
  const free = world(t); free.eye.pages = pages; await free.act('drop', {paths: [free.put('매입전자세금계산서목록.xls', F.xls([F.invoices('ii', [['2026-07-05', 'a-1', '222-33-44444', '만든빌딩', 500000, 50000, '임대료']], {me: '123-95-67891'})]))]}); await free.drop('물림'); assert.equal((await free.seat()).now.flat, 'shop'); assert.equal((await free.ok()).say, undefined);
  // 접대라고 하신 전표도 앞서 산 것에서 부가세를 뺐으면 도로 더한다. 면세뿐인 전표는 부가세를 적으셨을 때만 더한다
  const z = await start('카드'); await z.drop('물림'); await z.act('receipt.sort', {id: (await z.seat()).now.id, cat: '접대'}); assert.deepEqual([(await z.seat()).now.v.cat, (await z.seat()).now.flat], ['접대', undefined]); const {id: treat} = (await z.seat()).now; assert.match((await z.ok()).say, /11분의 1/); assert.equal(await z.cut(), 0); assert.match((await z.seat()).says[treat], /11분의 1/, '빼지 않는다고 말하지 않는다');
  // 간이과세 가게나 면세 가게라고 고르신 전표도 그렇다. 0원이라고 적으신 것은 그대로 듣는다
  for (const seller of ['simple', 'free']) for (const [vat, want] of [[0, 12800], [undefined, 0]]) { const y = await start('카드'); await y.drop('물림'); assert.equal((await y.ok({seller, ...(vat === undefined ? {} : {vat})})).say === undefined, vat === 0, seller); assert.equal(await y.cut(), want, seller); }
  // 종이 세금계산서도 그렇다. 앞서 산 것도 접대였으면 뺀 적이 없어 더할 것이 없다
  for (const [more, had] of [[{pay: 'bill'}, 12800], [{pay: 'bill', cat: '접대'}, 0]]) { const y = await start('카드', more); assert.equal(await y.cut(), had); await y.drop('물림'); assert.equal((await y.ok({pay: 'bill', cat: '접대'})).back, true); assert.equal(await y.cut(), 0, JSON.stringify(more)); assert.equal((await y.rows()).reduce((a, e) => a + e.g, 0), 0); }
  const e = world(t); e.eye.pages = pages; await e.act('drop', {paths: [e.put('매입전자세금계산서목록.xls', F.xls([F.invoices('ii', [['2026-12-03', 'a-1', '995-81-13202', '온새미로 포장재', 128000, 12800, '포장재']])]))]}); await e.drop('물림'); await e.ok({pay: 'bill', cat: '접대'}); assert.equal((await e.rows()).reduce((a, v) => a + (v.ded ? v.vat : 0), 0), 0, '파일에서 온 계산서에서 뺀 부가세도 도로 더한다');
  const w = world(t); w.eye.pages = {면세: slip('2026-12-08', '승인번호 00417299', '신용승인취소', '면세물품 -20,000원', '합계 -20,000원')}; await w.drop('면세'); assert.deepEqual([(await w.seat()).now.v.free, (await w.seat()).now.flat], [20000, [true, false]]);
});
test('덮은 장은 덮은 횟수를 알려 화면이 적다 마신 글을 다시 보이지 않게 한다. 뒤로 미루신 장은 그대로다', async t => {
  const x = world(t), turn = async () => (await x.seat()).now?.turn || 0; await x.drop('카드', '간이'); const [one] = [(await x.seat()).now]; await x.act('receipt.next', {id: one.id}); assert.equal(await turn(), 0); await x.ok(); assert.equal((await x.seat()).now.id, one.id); assert.equal(await turn(), 0); await x.ok(); const {id} = one;
  const seen = []; for (const how of ['next', 'next']) { await x.act('receipt.see', {id}); seen.push(await turn()); await x.act('receipt.' + how, {id}); } await x.act('receipt.see', {id}); seen.push(await turn()); assert.deepEqual(seen, [1, 2, 3]); const gone = await x.act('receipt.erase', {id}); await x.act('undo', {token: gone.undo}); await x.act('receipt.see', {id}); assert.equal(await turn(), 4);
});
test('계산대 영수증을 먼저 넣고 같은 거래의 카드 영수증을 나중에 넣으시면 카드 영수증으로 바꿔 적는다', async t => {
  // 부가세를 빼 주는 것은 카드 영수증이다. 빼시라고 하면 부가세를 더 내시게 된다
  const till = page('영 수 증', '상호 온새미로 포장재', '사업자번호 995-81-13202', '2026-12-03 14:20', '합계 140,800원'), x = world(t); x.eye.pages = {...PAGES, 계산대: till}; await x.drop('계산대'); assert.equal((await x.ok()).as, 'spend'); const [was] = await x.rows(); assert.deepEqual(pick(was, 'ded', 'why'), [false, '간이영수증']);
  await x.drop('카드'); let {now} = await x.seat(); assert.deepEqual(pick(now.twin, 'pay', 'swap'), ['plain', true]); const r = await x.ok(); assert.deepEqual(pick(r, 'as', 'vat', 'swap'), ['line', 12800, true]); let rows = await x.rows(), s = await x.seat(); assert.equal(rows.length, 1); assert.deepEqual(pick(rows[0], 'g', 'vat', 'ded'), [140800, 12800, true]); assert.deepEqual([s.dup.n, s.years['2026'].n, s.years['2026'].plain.n, s.years['2026'].over.n], [1, 1, 0, 0]);
  await x.act('undo', {token: r.undo}); assert.equal((await x.rows())[0].ded, false); assert.equal((await x.act('receipt.two', {id: now.id})).ok, true); ({now} = await x.seat()); assert.equal(now.twin, undefined); await x.ok(); assert.equal((await x.rows()).length, 2, '다른 거래의 영수증이라고 하시면 둘 다 센다');
  // 둘 다 여쭙는 중이어도 같다. 앞의 것이 이미 카드 내역의 거래와 한 건이면 바꿀 것이 없어 빼시라고 한다. 앞의 것이 세금계산서면 둘 다 적고 장부가 한 건으로 묶는다
  const y = world(t); y.eye.pages = x.eye.pages; await y.drop('계산대', '카드'); await y.act('receipt.next', {id: (await y.seat()).now.id}); assert.equal((await y.seat()).now.twin.swap, true); assert.equal((await y.ok()).vat, 12800); assert.equal((await y.seat()).now.twin.swap, undefined, '남은 계산대 영수증은 빼시면 된다');
  const z = world(t); z.eye.pages = x.eye.pages; await z.cards(['2026-12-03', '온새미로', '995-81-13202', 128000, 12800]); await z.drop('계산대'); assert.equal((await z.ok()).as, 'met'); await z.drop('카드'); assert.equal((await z.seat()).now.twin.swap, undefined);
  const w = world(t); await w.drop('카드'); await w.ok({pay: 'bill'}); await w.act('drop', {paths: w.copy('카드', '전표')}); await w.read(); ({now} = await w.seat()); assert.deepEqual([now.twin, now.paid.kind, now.paid.mine], [undefined, 'ii', true]); await w.ok(); assert.deepEqual((await w.rows()).map(e => pick(e, 'g', 'vat', 'ded')), [[140800, 12800, true]]);
  // 바꿔 적을 카드 영수증이 카드 내역의 거래와 한 건이면 그렇게 말한다. 계산대 영수증은 번호도 이름도 달라 못 찾던 것이다
  const v = world(t); v.eye.pages = {...x.eye.pages, 계산대: page('영 수 증', '상호 새벽시장', '2026-12-03 14:22', '합계 140,800원')}; await v.cards(['2026-12-03', '온새미로', '995-81-13202', 128000, 12800]); await v.drop('계산대'); assert.equal((await v.ok()).as, 'spend'); assert.equal((await v.rows()).length, 2); await v.drop('카드'); ({now} = await v.seat()); assert.deepEqual([now.twin.swap, now.met.kind], [true, 'biz']); assert.equal((await v.ok()).as, 'met'); assert.equal((await v.rows()).length, 1);
});
test('같은 거래의 영수증 두 장 가운데 한 장에만 접대라고 하셨어도 그 거래는 접대다', async t => {
  const till = page('영 수 증', '상호 온새미로 포장재', '사업자번호 995-81-13202', '2026-12-03 14:20', '합계 140,800원'), vatOf = async x => (await x.rows()).filter(e => e.ded).reduce((a, e) => a + e.vat, 0);
  // 계산대 영수증에 접대라고 하셨으면, 비용이 되는 카드 영수증으로 바꿔 적고 부가세는 빼지 않는다
  const x = world(t); x.eye.pages = {...PAGES, 계산대: till}; await x.drop('계산대'); assert.equal((await x.ok({cat: '접대'})).as, 'none'); await x.drop('카드'); let {now} = await x.seat(); const {id} = now; assert.deepEqual([now.v.cat, now.cats.includes('접대'), now.say], ['접대', true, TREAT]); let r = await x.ok(); assert.deepEqual(pick(r, 'as', 'vat', 'treat', 'swap'), ['spend', 0, 'self', true]); assert.deepEqual((await x.rows()).map(e => pick(e, 'cat', 'g', 'ded')), [['접대', 140800, false]]);
  // 카드 영수증을 먼저 적고 계산대 영수증에 접대라고 하셔도 같다. 펼치시면 접대로 서 있고, 여기서 바꾸시면 바뀐다
  const y = world(t); y.eye.pages = x.eye.pages; await y.drop('카드'); const card = (await y.seat()).now.id; assert.equal((await y.ok()).vat, 12800); await y.drop('계산대'); assert.equal((await y.seat()).now.twin.swap, undefined); assert.equal((await y.ok({cat: '접대'})).as, 'dup'); assert.deepEqual((await y.rows()).map(e => pick(e, 'cat', 'ded')), [['접대', false]]);
  await y.act('receipt.see', {id: card}); ({now} = await y.seat()); assert.deepEqual([now.v.cat, now.say], ['접대', TREAT]); await y.act('receipt.sort', {id: card, cat: '재료와 상품'}); ({now} = await y.seat()); assert.deepEqual([now.v.cat, now.say], [undefined, CUT]); r = await y.ok(); assert.equal(r.vat, 12800); assert.equal(await vatOf(y), 12800); assert.equal((await y.rows()).length, 1); await y.act('undo', {token: r.undo}); assert.equal(await vatOf(y), 0, '한 번에 되돌린다');
  // 이미 바꿔 적은 것을 다시 고치셨을 때는 바꿨다고 또 말하지 않고, 합계를 고치셔서 새로 한 건이 되었을 때만 말한다
  const v = world(t); v.eye.pages = {...x.eye.pages, 큰카드: slipOf('온새미로 포장재', '995-81-13202', '2026-12-03', 200000, '00417266')}; await v.drop('계산대'); await v.ok({cat: '배송'}); await v.drop('큰카드'); const big = (await v.seat()).now.id; assert.equal((await v.ok()).swap, undefined); assert.equal((await v.rows()).length, 2); for (const [more, want] of [[{g: 140800, vat: 12800}, true], [{name: '온새미로'}, undefined]]) { await v.act('receipt.see', {id: big}); assert.equal((await v.ok(more)).swap, want); assert.equal((await v.rows()).length, 1); }
  // 다른 값만 고치신 것은 접대를 풀지 않는다
  await y.act('receipt.see', {id: card}); ({now} = await y.seat()); assert.equal((await y.ok({name: '온새미로'})).treat, 'self'); assert.equal(await vatOf(y), 0);
});
test('비용이 되지 않는 접대는 장부에 서지 않아도 목록에서 다시 펼쳐 고치신다', async t => {
  const x = world(t); await x.drop('간이'); const {id} = (await x.seat()).now; assert.equal((await x.ok({cat: '접대'})).as, 'none'); let s = await x.seat(); assert.deepEqual([s.none.n, s.none.rows.map(v => v.id), (await x.rows()).length], [1, [id], 0]);
  await x.act('receipt.see', {id}); ({now: s} = await x.seat()); assert.deepEqual(pick(s, 'again', 'kept'), [true, 'none']); assert.match(s.say, /장부에 세지 않습니다/); assert.equal((await x.ok({cat: '배송'})).as, 'spend'); s = await x.seat(); assert.deepEqual([s.none.n, (await x.rows()).length], [0, 1]);
});
test('세지 않던 접대의 합계를 낮추시면 앞서 개인 돈이라고 하신 것까지 누르시기 전에 말한다', async t => {
  const x = world(t); await x.drop('간이'); const {id} = (await x.seat()).now; await x.ok({cat: '배송'}); await x.act('own', {id: (await x.rows())[0].id, own: true}); await x.act('receipt.see', {id}); await x.act('receipt.sort', {id, cat: '접대'}); const {now} = await x.seat(); assert.match(now.say, /장부에 세지 않습니다/); assert.match(now.tiers.say[0][0], /개인 돈으로 정하신 곳/); assert.match(now.tiers.say[0][1], /장부에 세지 않습니다/);
  const r = await x.ok({g: 20000}); assert.equal(r.as, 'spend'); assert.match(r.say, /개인 돈으로 정하신 곳/);
});
test('카드 내역에 있는 거래의 영수증을 빼시면 그 거래는 장부에 남는다고 알린다', async t => {
  const x = world(t); await x.cards(['2026-12-03', '온새미로', '995-81-13202', 128000, 12800]); await x.drop('카드'); const {id} = (await x.seat()).now; await x.ok({cat: '접대'}); assert.equal((await x.rows())[0].ded, false); const r = await x.act('receipt.erase', {id}); assert.deepEqual(pick(r, 'kept', 'treat'), ['biz', true]); assert.deepEqual((await x.rows()).map(e => pick(e, 'g', 'ded')), [[140800, true]]);
  await x.act('undo', {token: r.undo}); await x.act('receipt.see', {id}); await x.act('receipt.sort', {id, cat: '재료와 상품'}); await x.ok(); assert.deepEqual(pick(await x.act('receipt.erase', {id}), 'kept', 'treat'), ['biz', undefined]); assert.equal((await x.rows()).length, 1);
  // 영수증으로만 적은 것과 통장에서 나간 돈만 있는 것은 장부에서 빠진다
  const y = world(t); await y.drop('카드'); const {now} = await y.seat(); await y.ok(); assert.equal('kept' in await y.act('receipt.erase', {id: now.id}), false); assert.equal((await y.rows()).length, 0);
  // 통장에서 나간 돈과 한 건이면 그 돈이, 같은 거래의 영수증이 또 있으면 그 거래가 남는다
  const z = world(t); await z.bank(['2026-12-03 15:00', '온새미로', 140800, 0, 900000]); await z.drop('카드'); const {id: k} = (await z.seat()).now; await z.ok(); assert.equal((await z.rows()).length, 1); assert.equal((await z.act('receipt.erase', {id: k})).kept, 'bank'); assert.deepEqual((await z.rows()).map(e => pick(e, 'g', 'ded')), [[140800, false]]);
  const w = world(t); await w.drop('카드'); const {id: one} = (await w.seat()).now; await w.ok(); await w.act('drop', {paths: w.copy('카드', '또')}); await w.read(); assert.equal((await w.ok()).as, 'dup'); assert.equal((await w.act('receipt.erase', {id: one})).kept, 'twin'); assert.equal((await w.rows()).length, 1); assert.equal('kept' in await w.act('receipt.erase', {id: (await w.rows())[0].ref || (await w.rows())[0].raws[0].ref}), false); assert.equal((await w.rows()).length, 0);
  // 남은 영수증이 비용이 되지 않는 접대뿐이면 그 거래는 장부에 남지 않는다
  const v = world(t); v.eye.pages = {...PAGES, 계산대: page('영 수 증', '상호 온새미로 포장재', '사업자번호 995-81-13202', '2026-12-03 14:20', '합계 140,800원')}; await v.drop('계산대'); const {id: till} = (await v.seat()).now; await v.ok({cat: '접대'}); await v.drop('카드'); const {id: card} = (await v.seat()).now; await v.ok(); assert.equal((await v.rows()).length, 1); const out = await v.act('receipt.erase', {id: card}); assert.equal('kept' in out, false); assert.equal((await v.rows()).length, 0);
  await v.act('undo', {token: out.undo}); assert.equal((await v.act('receipt.erase', {id: till})).kept, 'twin'); assert.equal((await v.rows()).length, 1);
});
test('산 영수증인지 돌려받은 전표인지를 종류와 함께 고르시면 바로 바뀐다', async t => {
  const x = world(t); await x.drop('취소'); let {now} = await x.seat(); assert.equal(now.v.back, true); await x.act('receipt.sort', {id: now.id, pay: 'card', back: false}); ({now} = await x.seat()); assert.deepEqual([now.v.back, now.v.pay], [undefined, 'card']); assert.equal((await x.ok({back: false})).back, false); assert.equal((await x.rows())[0].g, 140800);
  await x.drop('카드2'); ({now} = await x.seat()); assert.equal(now.easy, true); await x.act('receipt.sort', {id: now.id, pay: 'card', back: true}); ({now} = await x.seat()); assert.deepEqual([now.v.back, now.easy], [true, undefined]); await x.ok(); assert.equal((await x.rows()).find(e => e.name === '별빛문구').g, -22000);
});
test('간이과세 가게는 산 금액을 한 해로 모아 한 번에 센다. 다 물린 것은 한 푼도 남지 않는다', async t => {
  const x = world(t), back = ['신용승인취소', '공급가액 -1,000원', '부가세 -100원', '합계 -1,100원']; await x.act('kind', {kind: 'simple', all: true}); x.eye.pages = {카드: slipOf('별빛문구', '994-27-30619', '2026-12-04', 1000, '00417267'), 카드2: page('별빛문구', '사업자번호: 994-27-30619', '거래일시: 2026-12-08 11:00', 'KB국민카드', '승인번호 00417299', ...back), 카드3: slipOf('온새미로 포장재', '995-81-13202', '2026-12-05', 1000, '00417268'), 국수: slipOf('늘봄꽃집', '997-01-28830', '2026-12-06', 1000, '00417269')};
  await x.drop('카드'); await x.ok(); await x.drop('카드2'); await x.ok(); assert.equal((await x.rows()).length, 2); assert.equal((await x.seat()).years['2026'].vat, 0); await x.drop('카드3', '국수'); await x.act('receipt.okAll', {ids: (await x.seat()).sure.map(v => v.id)}); assert.equal((await x.seat()).years['2026'].vat, 11, '거래마다 반올림하면 12원이 된다');
});
test('뒤로 미루신 장은 맨 뒤로 가고, 미룰 다음 장이 없으면 미루라고 하지 않는다', async t => {
  const x = world(t), at = async () => { const {now, sure} = await x.seat(); return now ? now.v.name : sure.length; }, next = async () => { await x.act('receipt.next', {id: (await x.seat()).now.id}); return at(); };
  await x.drop('간이', '카드'); assert.equal(await at(), '두레박그릇'); assert.equal((await x.seat()).now.more, true); assert.equal(await next(), '온새미로 포장재'); assert.equal((await x.seat()).now.easy, true); assert.equal(await next(), '두레박그릇', '한 바퀴 돌아 다시 선다');
  // 또렷한 것이 여럿이면 미룬 장보다 그 목록이 먼저다
  await x.act('receipt.sort', {id: (await x.seat()).now.id, cat: '배송'}); await x.drop('카드2'); assert.equal(await at(), 2); await x.act('receipt.okAll', {ids: (await x.seat()).sure.map(v => v.id)}); const {now} = await x.seat(); assert.deepEqual([now.v.name, now.v.cat, now.more], ['두레박그릇', '배송', undefined], '고르신 분류는 그대로다');
  const y = world(t), step = async () => { await y.act('receipt.next', {id: (await y.seat()).now.id}); return (await y.seat()).now.v.name; }; await y.drop('카드', '카드2', '카드3'); await y.act('receipt.each'); assert.deepEqual([await step(), await step(), await step()], ['별빛문구', '한아름식자재', '온새미로 포장재']);
});
test('받다가 앱이 꺼지거나 적지 못해도 보관한 사진을 잃지 않고 되살린다', async t => {
  // 사진 파일만 남았을 때: 다음에 켜면 여쭐 것으로 선다. 쓰다 만 파일은 지운다
  const x = world(t); await x.drop('카드'); await x.ok(); const dir = path.dirname(fs.readdirSync(path.join(x.dir, 'ud'), {recursive: true}).map(n => path.join(x.dir, 'ud', n)).find(n => /[0-9a-f]{32}\.jpg$/.test(n))), bytes = photo('카드2'), id = createHash('sha256').update(bytes).digest('hex').slice(0, 32);
  fs.writeFileSync(path.join(dir, id + '.jpg'), bytes); fs.writeFileSync(path.join(dir, '.만드는중_가나다'), '쓰다 만 것'); fs.writeFileSync(path.join(dir, '메모.txt'), '사장님이 두신 것'); x.again(); let s = await x.until(v => v?.wait === 1 && !v.reading); assert.deepEqual([s.now.v.name, s.now.id, s.total], ['별빛문구', id, 1]); assert.deepEqual(fs.readdirSync(dir).filter(n => !/^[0-9a-f]{32}/.test(n)), ['메모.txt'], '모르는 것은 건드리지 않는다');
  // 여쭐 것까지 적고 사진의 기록을 못 적었을 때
  let n = 0; const y = world(t, {bend: kit => ({many: (a, w) => { if (++n === 2) throw Error('DISK'); return kit.many(a, w); }})}); const {did} = await y.act('drop', {paths: [y.file('카드')]}); assert.deepEqual([did[0].ok, did[0].message], [false, '파일을 받지 못했습니다. 다시 놓아 주세요.']); s = await y.until(v => v?.now?.v.g); assert.deepEqual([s.wait, s.now.v.g, s.now.fail], [1, 140800, undefined]); assert.equal(y.kept().length, 2);
  // 그 사이에 빼신 영수증의 사진은 지우지 않는다. 아직 되돌리실 수 있다
  const gone = await y.act('receipt.no', {id: s.now.id}); n = 0; await y.act('drop', {paths: [y.file('카드2')]}); s = await y.until(v => v?.now?.v.g); assert.equal(s.now.v.name, '별빛문구'); assert.equal(y.kept().length, 4); await y.act('undo', {token: gone.undo}); s = await y.seat(); assert.deepEqual([s.wait, s.clear], [2, 2]);
  // 받는 사이에 계정이 바뀌었을 때: 먼저 보관한 한 장이 돌아오신 뒤에 선다
  let m = 0; const z = world(t, {bend: (kit, at) => ({same: a => { if (++m === 3) { at().user = 'member-b'; at().tax.accountChanged(); } return kit.same(a); }})}); await z.act('drop', {paths: [z.file('카드'), z.file('카드2')]}); assert.deepEqual(pick(await z.seat(), 'wait', 'total'), [0, 0]); z.user = 'member-a'; z.generation++; z.tax.accountChanged(); s = await z.until(v => v?.now?.v.g); assert.deepEqual([s.wait, s.now.v.name], [1, '온새미로 포장재']);
  // 빼셨던 사진을 다시 넣다가 끊겨도 다음에 켤 때 지우지 않고 되살린다. 다시 넣지 않으신 것은 지운다
  let k = -99; const w = world(t, {bend: (kit, at) => ({same: a => { if (++k === 3) { at().user = 'member-b'; at().tax.accountChanged(); } return kit.same(a); }})}); await w.drop('카드', '간이'); for (let i = 0; i < 2; i++) await w.act('receipt.no', {id: (await w.seat()).now.id}); assert.equal(w.kept().length, 4); const marks = () => fs.readdirSync(path.join(w.dir, 'ud'), {recursive: true}).filter(f => f.includes('.다시_')).length;
  k = 0; await w.act('drop', {paths: [w.file('카드'), w.file('카드2')]}); k = -1e9; assert.equal(marks(), 1); w.user = 'member-a'; w.generation++; w.again(); s = await w.until(v => v?.wait === 1 && v.now?.v.g); assert.deepEqual([s.now.v.name, marks(), w.kept().length], ['온새미로 포장재', 0, 2]);
  // 되살아난 것을 다시 빼시면 다음에 켤 때 지운다
  await w.act('receipt.no', {id: s.now.id}); w.again(); await w.seat(); for (let i = 0; i < 400 && w.kept().length; i++) await new Promise(r => setTimeout(r, 5)); assert.deepEqual([w.kept(), (await w.seat()).wait], [[], 0]);
});
test('잇달아 놓으신 사진은 차례로 받고, 받는 동안에는 막 보관한 사진을 끊긴 것으로 알지 않는다', async t => {
  let fail = false, m = 0; const x = world(t, {bend: (kit, at) => ({many: (a, w) => { if (fail) throw Error('DISK'); return kit.many(a, w); }, same: a => { if (++m === 3) void at().tax.snapshot(); return kit.same(a); }})}), big = (name, n) => x.put(`${name}_${n}.jpg`, Buffer.concat([photo(name, String(n)), Buffer.alloc(6e6)]));
  // 켤 때의 정리가 한 번 실패해 다시 하려는 참이다
  m = -99; await x.drop('카드'); await x.ok(); const dir = path.dirname(fs.readdirSync(path.join(x.dir, 'ud'), {recursive: true}).map(n => path.join(x.dir, 'ud', n)).find(n => /[0-9a-f]{32}\.jpg$/.test(n))); fs.writeFileSync(path.join(dir, '0'.repeat(32) + '.jpg'), photo('카드3')); fail = true; x.again(); await x.seat(); await new Promise(r => setTimeout(r, 30)); fail = false;
  m = 0; const [one, two] = await Promise.all([x.act('drop', {paths: [x.file('간이'), x.file('채소'), big('국수', 1)]}), x.act('drop', {paths: [x.file('카드2'), x.file('간이')]})]); assert.deepEqual([pick(one.did[0], 'n', 'same', 'bad'), pick(two.did[0], 'n', 'same', 'bad')], [[3, 0, 0], [1, 1, 0]]); const s = await x.read(); assert.equal(s.wait, 5, '끊겼던 한 장까지');
});
test('읽는 자리가 자꾸 닫혀도 끝없이 다시 읽지 않는다', async t => {
  const x = world(t); x.eye.pages = {...PAGES, 카드: 'CLOSED'}; await x.act('drop', {paths: [x.file('카드'), x.file('간이')]}); const s = await x.until(v => v?.wait === 2 && !v.reading); await new Promise(r => setTimeout(r, 60)); await x.seat(); assert.deepEqual(x.eye.looked, ['카드', '카드', '간이']); assert.equal(s.now.fail, 'UNREAD'); await x.act('receipt.next', {id: s.now.id}); assert.equal((await x.seat()).now.v.g, 52000);
});
test('여쭐 칸이 남아 있으면 한 번 더 읽는다. 이름은 전에 확인하신 가게면 번호로 안다', async t => {
  const x = world(t), other = slipOf('은새미르 포장제', '995-81-13202', '2026-12-03', 128000, '00417266'); x.eye.pages = {...PAGES, 카드: [PAGES.카드, other], 국수: [PAGES.카드2, slipOf('별씨문구', '994-27-30619', '2026-12-04', 20000, '00417267')]};
  await x.drop('카드'); await x.drop('카드3'); assert.deepEqual(x.eye.enough, [false, true]); await x.ok(); await x.drop('국수'); assert.equal(x.eye.enough.at(-1), false); x.eye.pages = {...x.eye.pages, 카드2: [slipOf('온새미로 포장재', '995-81-13202', '2026-12-09', 20000, '00417301'), slipOf('은새미르 포장제', '995-81-13202', '2026-12-09', 20000, '00417301')]}; for (let s; (s = await x.seat()).now;) await x.ok({name: s.now.v.name || '온새미로'}); await x.drop('카드2'); assert.equal(x.eye.enough.at(-1), true);
});
test('앱을 다시 켜면 빼신 사진만 지우고, 읽은 값과 여쭙던 것은 그대로다', async t => {
  const x = world(t); await x.drop('카드', '간이'); assert.equal(x.kept().length, 4); assert.equal(x.kept().filter(n => n.endsWith('_보기.jpg')).length, 2); const {now} = await x.seat(), out = await x.act('receipt.no', {id: now.id}); assert.equal((await x.seat()).wait, 1); await x.act('undo', {token: out.undo}); assert.equal((await x.seat()).wait, 2); assert.equal(x.eye.looked.length, 2, '되돌린 사진을 다시 읽지 않는다');
  await x.act('receipt.no', {id: now.id}); assert.equal(x.kept().length, 4, '되돌리실 수 있게 그대로 둔다'); x.again(); await x.seat(); for (let i = 0; i < 200 && x.kept().length !== 2; i++) await new Promise(r => setTimeout(r, 5)); assert.equal(x.kept().length, 2); const s = await x.seat(); assert.deepEqual([s.wait, s.now.v.g, x.eye.looked.length], [1, 140800, 2]);
  const y = world(t), d = await y.drop('카드'), back = await y.act('undo', {token: d.undo}); assert.equal(back.ok, true, '다 읽은 뒤에도 넣은 것을 되돌린다'); assert.equal((await y.seat()).wait, 0);
});
test('못 읽은 사진은 까닭을 말하고 손으로 적으시게 하며, 다시 놓으시면 다시 읽는다', async t => {
  const x = world(t); await x.drop('못읽음'); let s = await x.seat(); assert.deepEqual([s.now.fail, s.now.blank, s.now.v.pay, x.eye.looked.length], ['UNREAD', true, 'plain', 2], '바빠서 늦은 것일 수 있어 한 번 더 읽는다'); assert.equal(s.now.say, undefined, '합계를 모르면 말하지 않는다');
  x.eye.pages = {...PAGES, 못읽음: PAGES.카드}; const again = await x.drop('못읽음'); assert.deepEqual(pick(again, 'n', 'same', 'undo'), [1, 0, undefined]); s = await x.seat(); assert.deepEqual([s.wait, s.now.v.g, s.now.fail], [1, 140800, undefined]);
  const y = world(t); await y.drop('아이폰', '망가짐', '바다'); const seen = []; for (let i = 0; i < 3; i++) { const {now} = await y.seat(); seen.push([now.fail || '', !!now.blank, now.v.name || '']); await y.act('receipt.next', {id: now.id}); } assert.deepEqual(seen, [['HEIC', true, ''], ['IMAGE', true, ''], ['', true, '']], '영수증이 아닌 사진의 글자는 칸에 넣지 않는다'); assert.equal((await y.seat()).now.fail, 'HEIC', '뒤로 미룬 것은 한 바퀴 돌아 다시 선다');
  // 한 번 더 읽어 되면 그 값을 쓴다
  const z = world(t); z.eye.once = PAGES.카드; await z.drop('못읽음'); assert.equal((await z.seat()).now.v.g, 140800);
});
test('글자를 못 읽는 컴퓨터에서는 사진을 보관하고 손으로 적는다', async t => {
  const x = world(t); x.eye.able = false; await x.act('drop', {paths: [x.file('카드')]}); let s = await x.seat(); assert.deepEqual([s.able, s.lang, s.now.fail, s.now.blank], [false, undefined, 'BLIND', true]); for (let i = 0; i < 100 && !s.now.src; i++) { await new Promise(r => setTimeout(r, 5)); s = await x.seat(); } assert.ok(s.now.src, '운영체제가 만든 작은 그림을 보인다');
  const r = await x.ok({date: '2026-12-03', name: '온새미로', g: 11000, vat: 1000, pay: 'card'}); assert.equal(r.vat, 0, '산 곳의 번호를 적지 않으셨다'); assert.match(r.say, /사업자번호가 없어/); await x.act('receipt.see', {id: (await x.rows())[0].raws[0].ref}); assert.equal((await x.ok({no: '995-81-13202'})).vat, 1000); assert.equal((await x.rows())[0].vat, 1000);
  // Windows에 한국어 글자 인식이 없는 것은 읽어 보아야 안다. 그 뒤로는 읽으려 들지 않는다
  const y = world(t); y.eye.pages = {카드: 'UNSUPPORTED', 간이: 'UNSUPPORTED'}; await y.act('drop', {paths: [y.file('카드'), y.file('간이')]}); for (let i = 0; i < 200 && (await y.seat()).able; i++) await new Promise(r => setTimeout(r, 5)); s = await y.seat(); assert.deepEqual([s.able, s.lang, s.wait, s.now.fail, y.eye.looked.length], [false, true, 2, 'BLIND', 1]);
});
test('사진을 찍은 날로 날짜를 채우고, 전에 맞다고 하신 가게는 그 이름과 분류를 쓴다', async t => {
  const x = world(t); x.eye.taken = '2026-12-05'; x.eye.pages = {간이: page('간 이 영 수 증', '상호 두레박그릇', '사업자번호 998-53-40710', '합계 52,000원'), 간이2: page('영수증', '상호 두레빅그릇', '사업자번호 998-53-40710', '2026-12-09', '합계 20,000원')};
  await x.drop('간이'); let {now} = await x.seat(); assert.deepEqual([now.dated, now.v.date], [true, '2026-12-05']); await x.ok({name: '두레박 그릇가게', cat: '장비와 소품'}); await x.drop('간이2'); ({now} = await x.seat()); assert.deepEqual([now.v.name, now.v.cat, now.v.date, now.dated], ['두레박 그릇가게', '장비와 소품', '2026-12-09', undefined]);
});
test('사업자번호가 같아도 전에 확인하신 것과 다른 상호를 또렷이 읽었으면 읽은 대로 두고 여쭌다', async t => {
  const x = world(t); x.eye.pages = {카드: PAGES.카드, 카드2: slipOf('가람포장재', '995-81-13202', '2026-12-10', 20000, '00417301'), 카드3: slipOf('온새미로포장재', '995-81-13202', '2026-12-11', 30000, '00417302')}; await x.drop('카드'); await x.ok(); await x.drop('카드2', '카드3'); let s = await x.seat(); assert.deepEqual([s.now.v.name, !!s.now.sure.name, s.clear], ['가람포장재', false, 1], '상호를 바꾼 가게일 수 있다'); await x.ok(); s = await x.seat(); assert.deepEqual([s.now.v.name, s.now.easy], ['온새미로 포장재', true], '띄어쓰기만 다른 것은 확인하신 이름을 쓴다');
  // 가게 이름인지 모르는 글이 맨 위에 또렷이 읽혔으면 확인하신 이름을 채우고 여쭌다. 확인하신 적이 없으면 카드 내역의 이름을 쓰고, 그것도 없으면 읽은 대로 두고 여쭌다
  for (const [first, cards, name, sure] of [['온새미로 포장재', [], '온새미로 포장재', false], ['매니저 김하늘', [], '매니저 김하늘', true], [null, [['2026-11-03', '가온상사', '995-81-13202', 5000, 500]], '가온상사', true], [null, [], '매니저 김하늘', false]]) {
    const y = world(t); if (cards.length) await y.cards(...cards); y.eye.pages = {카드: slipOf(first || '없음', '995-81-13202', '2026-12-10', 20000, '00417301'), 카드2: slipOf('매니저 김하늘', '995-81-13202', '2026-12-11', 20000, '00417302')}; if (first) { await y.drop('카드'); await y.ok(); } await y.drop('카드2'); const s = await y.seat(), v = s.now?.v.name || s.sure[0].name; assert.deepEqual([v, s.now ? !!s.now.sure.name : true], [name, sure], String(first || cards));
  }
  // 전의 이름을 담은 더 긴 이름이 읽혔으면 그 이름을 쓰고, 부가세를 빼 주지 않는 곳이 되었으면 여쭌다. 거꾸로여도 여쭌다
  const at = (name, day, ap) => slipOf(name, '995-81-13202', day, 20000, ap); for (const [first, then, name, sure, never] of [['가온', '가온미용실', '가온미용실', false, true], ['가온미용실', '가온', '가온미용실', false, true], ['가온', '가온 상사', '가온 상사', true, false], ['가온 상사', '가온상사', '가온 상사', true, false]]) {
    const y = world(t); y.eye.pages = {카드: at(first, '2026-12-10', '00417301'), 카드2: at(then, '2026-12-11', '00417302')}; await y.drop('카드'); await y.ok(); await y.drop('카드2'); const {now} = await y.seat(); assert.deepEqual([now.v.name, !!now.sure.name, /빼 주지 않는 업종/.test(now.say)], [name, sure, never], `${first} → ${then}`);
  }
  // 고치신 이름은 사진에서 그때와 똑같이 읽혔을 때 다시 쓴다
  const z = world(t); z.eye.pages = {카드: at('별씨문구', '2026-12-10', '00417301'), 카드2: at('별씨문구', '2026-12-11', '00417302'), 카드3: at('별빛문구', '2026-12-12', '00417303')}; await z.drop('카드'); await z.ok({name: '별빛문구'}); await z.drop('카드2', '카드3'); s = await z.seat(); assert.deepEqual(s.sure.map(v => v.name), ['별빛문구', '별빛문구']);
  // 흐리게 읽은 이름은 카드 내역의 이름으로 채운다. 읽은 글자가 부가세를 빼 주지 않는 곳이라고 하면 여쭌다
  for (const [read, sure] of [['가온상사', true], ['가온미용실', false]]) { const w = world(t); await w.cards(['2026-11-03', '가온', '995-81-13202', 5000, 500]); w.eye.pages = {카드: [at(read, '2026-12-10', '00417301'), at(read.replace('온', '운'), '2026-12-10', '00417301')]}; await w.drop('카드'); const {now} = await w.seat(); assert.deepEqual([now.v.name, !!now.sure.name], ['가온', sure], read); }
});
test('고르시는 대로 장부에 어떻게 적힐지 바뀌고, 맞다고 하시기 전에는 적지 않는다', async t => {
  const x = world(t); await x.drop('간이'); let {now} = await x.seat(); assert.equal(now.v.cat, '재료와 상품'); await x.act('receipt.sort', {id: now.id, cat: '접대'}); assert.match((await x.seat()).now.say, /장부에 세지 않습니다/); await x.act('receipt.sort', {id: now.id, pay: 'card'}); ({now} = await x.seat()); assert.deepEqual([now.say, now.v.pay, now.v.cat, now.sure.pay], [TREAT, 'card', '접대', true], '무엇으로 내셨든 접대는 접대다'); await x.act('receipt.sort', {id: now.id, cat: '배송'}); ({now} = await x.seat()); assert.deepEqual([now.say.slice(0, 14), now.cats], ['영수증에 부가세가 따로 적', undefined]); assert.equal((await x.rows()).length, 0);
  await x.act('receipt.sort', {id: now.id, pay: 'plain'}); assert.equal((await x.seat()).now.v.cat, '배송'); assert.equal((await x.ok({cat: '접대'})).as, 'none'); assert.equal((await x.rows()).length, 0); assert.deepEqual((await x.seat()).years['2026'].treat, {n: 1, g: 52000});
});
test('우리 가게가 손님께 준 영수증, 직접 적으신 거래와 겹치는 영수증을 알린다', async t => {
  const x = world(t); await x.act('drop', {paths: [x.put('매입전자세금계산서목록.xls', F.xls([F.invoices('ii', [['2026-07-05', 'a-1', '222-33-44444', '만든빌딩', 500000, 50000, '임대료']], {me: '123-45-67891'})]))]});
  await x.drop('우리'); let {now} = await x.seat(); assert.deepEqual([now.own, now.v.no, now.v.g], [true, undefined, 30000]); assert.match((await x.act('receipt.ok', {id: now.id, date: '2026-12-10', name: '솔리가게', no: '123-45-67891', g: 30000, pay: 'plain'})).message, /우리 가게의 사업자번호/); await x.act('receipt.no', {id: now.id});
  assert.equal((await x.act('add', {io: 'out', date: '2026-12-04', name: '그릇 산 돈', g: 52000})).ok, true); await x.drop('간이'); ({now} = await x.seat()); assert.deepEqual(now.hand, {date: '2026-12-04', name: '그릇 산 돈', g: 52000}); assert.deepEqual((await x.ok()).hand, now.hand, '적은 뒤에도 지우실 것을 알린다');
  // 합계를 고치셔서 겹치게 된 것은 적은 뒤에 알린다. 카드 내역의 거래와 한 건이거나 돌려받은 돈이면 알리지 않는다
  await x.act('add', {io: 'out', date: '2026-12-03', name: '포장재', g: 132000}); await x.drop('카드'); ({now} = await x.seat()); assert.equal(now.hand, undefined); assert.equal((await x.ok({g: 132000, vat: 12000})).hand.name, '포장재'); await x.cards(['2026-12-04', '별빛문구', '994-27-30619', 20000, 2000]); await x.act('add', {io: 'out', date: '2026-12-04', name: '문구', g: 22000}); await x.drop('카드2'); const met = await x.ok(); assert.deepEqual([met.as, met.hand], ['met', undefined]);
});
test('적을 수 없는 값은 까닭을 말하고 적지 않는다', async t => {
  const v = {date: '2026-12-03', name: '온새미로', no: '9958113202', g: 11000, vat: 1000, pay: 'card'}, at = {today: '2026-12-24', mine: '1234567891'}; assert.equal(wrongIn(v, at), '');
  for (const [more, want] of [[{date: ''}, /날짜를 적어/], [{date: '2026-12-25'}, /아직 오지 않은/], [{date: '2020-12-25'}, /다섯 해가 넘은/], [{name: ''}, /가게 이름/], [{no: '9942730618'}, /사업자번호가 맞지/], [{no: '1234567891'}, /우리 가게의/], [{g: 0}, /합계를 적어/], [{vat: 1013}, /합계의 11분의 1을 넘지/], [{g: 330000, vat: 30031}, /합계의 11분의 1을 넘지/], [{g: 10010, free: 10000, vat: 30}, /면세로 산 것을 뺀 금액의 11분의 1/], [{free: 11000, vat: 1}, /면세로 산 것을 뺀 금액의 11분의 1/], [{g: 110000, vat: 10000, free: 99000}, /면세로 산 것을 뺀 금액의 11분의 1/], [{free: 11001, vat: 0}, /합계보다 큽니다/], [{pay: 'bill', no: ''}, /^세금계산서에는 .*번호가 없는 종이면/], [{pay: 'note', no: '', vat: undefined}, /^계산서에는 .*번호가 없는 종이면/], [{pay: 'plain', vat: undefined, back: true}, /현금으로 돌려받으신/]]) assert.match(wrongIn({...v, ...more}, at), want, JSON.stringify(more));
  for (const more of [{vat: 1012}, {g: 330000, vat: 30030}]) assert.equal(wrongIn({...v, ...more}, at), '', '물건마다 올린 끝수까지는 봐준다'); for (const more of [{no: ''}, {free: 11000, vat: 0}, {g: 110000, free: 99000, vat: 1000}, {pay: 'note', vat: undefined}]) assert.equal(wrongIn({...v, ...more}, at), '', JSON.stringify(more)); assert.equal(wrongIn({...v, date: '2026-12-24'}, at), '');
  const x = world(t); await x.drop('카드'); const {now} = await x.seat(), bad = await x.act('receipt.ok', {id: now.id, date: '2026-12-31', name: '온새미로', no: '', g: 1000, pay: 'card'}); assert.equal(bad.ok, false); assert.match(bad.message, /아직 오지 않은/); assert.equal((await x.rows()).length, 0); assert.equal((await x.act('receipt.ok', {id: '없는것', date: '2026-12-01', name: '가', no: '', g: 1, pay: 'card'})).message, '이미 뺀 영수증입니다.');
});
test('읽는 사이에 계정이 바뀌면 아무것도 적지 않고, 돌아오시면 다시 읽는다', async t => {
  const x = world(t); let go; x.eye.wait = new Promise(r => { go = r; }); await x.act('drop', {paths: [x.file('카드')]}); const s = await x.seat(); assert.deepEqual([s.reading.n, s.reading.of, s.wait], [0, 1, 0]);
  x.user = 'member-b'; x.tax.accountChanged(); assert.equal(x.eye.closed, 1, '켜 둔 글자 인식을 끈다'); go(); await new Promise(r => setTimeout(r, 40)); assert.deepEqual(pick(await x.seat(), 'wait', 'total'), [0, 0]); x.eye.wait = null; x.user = 'member-a'; x.generation++; x.tax.accountChanged(); assert.equal((await x.read()).now.v.g, 140800); assert.deepEqual([...x.tax.faults()], []);
});
test('사진 고르기, 복사한 그림 넣기, 폴더 열기는 장부의 손을 빌리고, 받지 못한 사진은 까닭을 말한다', async t => {
  let png = null; const x = world(t, {picture: () => png}); assert.deepEqual(pick(await x.act('receipt.pick'), 'n', 'none'), [0, true]); assert.deepEqual([...x.asked[0].ext], [...EXT]); x.picked = [x.file('카드'), x.put('글.jpg', '사진이 아닌 글'), path.join(x.inbox, '없는것.jpg')]; const got = await x.act('receipt.pick'); assert.deepEqual(pick(got, 'n', 'bad'), [1, 2]); const s = await x.read(); assert.deepEqual(s.last.bad, [{name: '글.jpg', why: 'IMAGE'}, {name: '없는것.jpg', why: 'OPEN'}]);
  assert.match((await x.act('receipt.paste')).message, /복사해 두신 그림이 없습니다/); png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(40)]); x.eye.pages = {...PAGES, [keyOf(png)]: PAGES.카드2}; assert.equal((await x.act('receipt.paste')).n, 1); assert.equal((await x.read()).wait, 2);
  const shown = await x.act('receipt.show', {id: s.now.id}); assert.equal(shown.opened, true); assert.match(path.basename(x.shown[0]), /^[0-9a-f]{32}\.jpg$/); assert.ok(fs.existsSync(x.shown[0]));
});
test('사진을 한 번도 넣지 않은 장부는 켜고 그리기만 해서는 아무 폴더도 만들지 않고, 폴더만 지우셨으면 빼신 사진의 기록을 다음에 켤 때 지운다', async t => {
  let photos = null; const x = world(t, {bend: k => ({many: (a, w) => { photos = () => (k.book(a).things.photo || []).length; return k.many(a, w); }})}), ud = path.join(x.dir, 'ud'), calm = async () => { for (let i = 0; i < 6; i++) { await x.seat(); await new Promise(r => setImmediate(r)); } };
  await calm(); assert.equal(fs.existsSync(ud), false); x.again(); await calm(); assert.equal(fs.existsSync(ud), false);
  await x.drop('카드'); await x.act('receipt.no', {id: (await x.seat()).now.id}); assert.equal(photos(), 1, '되돌리실 수 있게 다음에 켤 때까지 둔다');
  fs.rmSync(path.join(ud, fs.readdirSync(ud, {recursive: true}).find(n => path.basename(n) === '영수증')), {recursive: true}); x.again(); await calm(); await x.drop('카드2'); assert.equal(photos(), 1, '새로 넣으신 한 장만 남는다'); assert.deepEqual([(await x.seat()).wait, ...x.tax.faults()], [1]);
});
test('접점의 약속을 지킨다: 동작과 받는 칸이 짝을 이루고, 화면의 다리가 그 칸을 그대로 건네며, 셈은 같은 자료에 같은 답을 낸다', async () => {
  const part = createReceipt({eyes: () => ({able: false, close() {}})}); createParts([part], {}); assert.deepEqual(Object.keys(part.takes[part.drops.act]), ['paths']); const {bridge, calls} = bridgeOf();
  for (const [what, takes] of Object.entries(takesOf([part]))) { if (Object.values(takes).some(v => v.paths)) continue; const full = {do: what, ...Object.fromEntries(Object.entries(takes).map(([k, v]) => [k, v.eg]))}; assert.equal((await bridge.act(full)).ok, true, what); assert.deepEqual(calls.at(-1), full); }
  const val = {date: '2026-12-03', name: '온새미로', no: '9958113202', g: 11000, vat: 1000, pay: 'card'}, things = {slip: [{id: 'a', state: 'ok', val}, {id: 'b', state: 'ok', val: {...val, g: 5000, vat: undefined, pay: 'plain', cat: '배송'}}, {id: 'c', state: 'wait'}]}, raws = []; assert.deepEqual(part.lines(things, raws), part.lines(things, raws)); assert.deepEqual(part.lines(things, raws).map(r => r.id), ['a']); assert.deepEqual(part.spends(things, raws).map(r => pick(r, 'id', 'g', 'cat', 'proof')), [['b', 5000, '배송', '간이영수증']]); assert.deepEqual([part.lines({}, []), part.spends({}, [])], [[], []]);
});
