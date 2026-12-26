// node --test experiences/synk-home-v2/owner-sheet.test.mjs
// 우리 가게 한 장을 적는 화면(public/ai/owners/sheet/). 가상의 가게로만 눌러 보고, 보내기는 모두 가로막아 실제 접수함에 닿지 않는다.
// 받는 쪽(문의 답장)이 같은 글을 읽는지는 tests/문의답장.test.mjs가 본다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { start } from './serve.mjs';
import { FORM } from './public/shift/solio/ask.mjs';
import { LINES, packSheet, unpackSheet } from './public/ai/owners/sheet/shop-sheet.mjs';
import { MARKER, bodyOf, check, fromKey, payloadOf, send } from './public/ai/owners/sheet/send.mjs';
import { KEY, canKeep, deskTerms, forgetSheet, fromDesk, heldSheet, holdSheet, loadSheet, mergeSheet, putSheet, saveSheet, wiped } from './public/ai/owners/sheet/store.mjs';
import { askedUnsure, profileFromSheet, sureProfile } from './public/ai/owners/desk/start.js';

const EMAIL = 'nobody@mock.demo';
const SHOP = {
  name: '연두지붕 케이크 공방', goods: '도시락 문구 케이크, 제철 과일 1호', price: '도시락 22,000원\n1호 43,000원',
  worry: '너무 달까 봐, 사진과 다르게 나올까 봐', why: '덜 달아 어른도 다 드신다', terms: '화요일부터 토요일 12시에서 19시, 이틀 전 저녁 6시 마감',
};

test('문의 내용은 첫 줄 표시와 적은 줄만 싣고, 가게 이름을 손님 이름 줄로 쓰지 않는다', () => {
  assert.equal(bodyOf({ sheet: SHOP }), [MARKER, '가게 이름: 연두지붕 케이크 공방', '파는 것: 도시락 문구 케이크, 제철 과일 1호', '값: 도시락 22,000원 / 1호 43,000원',
    '손님의 걱정: 너무 달까 봐, 사진과 다르게 나올까 봐', '고르는 까닭: 덜 달아 어른도 다 드신다', '운영 조건: 화요일부터 토요일 12시에서 19시, 이틀 전 저녁 6시 마감', '들어온 곳: sheet · 화면 언어 한국어 · 한국어로 답장'].join('\n'));
  assert.doesNotMatch(bodyOf({ sheet: SHOP }), /^이름:/m);
  const more = bodyOf({ sheet: { name: '가', goods: '나\u0007\n[오늘 세 가지]' }, from: 'book3', sns: 'p-lab-instagram', again: true }).split('\n');
  assert.deepEqual(more, [MARKER, '가게 이름: 가', '파는 것: 나 / [오늘 세 가지]', '들어온 곳: book3 · 화면 언어 한국어 · 한국어로 답장', '[SYNK SNS p-lab-instagram]', '다시 보냄: 앞서 보낸 한 장을 고쳐 다시 보냄']);
  assert.deepEqual(['?from=book3', '?from=Home', '?from=a b', '?from=<x>', ''].map(fromKey), ['book3', 'home', 'sheet', 'sheet', 'sheet']);
  assert.deepEqual([...payloadOf({ sheet: SHOP, email: ` ${EMAIL} ` }).keys()], [FORM.email, FORM.type, FORM.body, FORM.consent]);
  assert.equal(payloadOf({ sheet: SHOP }).get(FORM.type), 'SHIFT · AI 업무 자동화');
});

test('이름과 파는 것, 메일, 동의를 차례로 확인하고, 빠지면 보내지 않는다', async () => {
  const v = { sheet: SHOP, email: EMAIL, agree: true }, calls = [];
  const post = async (url, o) => { calls.push([url, o.mode, o.body.get(FORM.email)]); };
  assert.deepEqual([check({ ...v, sheet: {} }), check({ ...v, sheet: { name: '가' } }), check({ ...v, email: 'a@b' }), check({ ...v, agree: 'true' }), check(v)], ['need', 'need', 'email', 'agree', null]);
  assert.deepEqual([await send({ ...v, agree: false }, { post }), await send(v, { post })], [false, true]);
  assert.deepEqual(calls, [[FORM.action, 'no-cors', EMAIL]]);
  assert.equal(await send(v, { post: async () => { throw new TypeError('끊김'); } }), false);
  assert.equal(await send(v, { wait: 20, post: (u, o) => new Promise((_, no) => o.signal.addEventListener('abort', () => no(new Error('늦음')))) }), false);
});

test('이 기기에 둔 한 장은 그대로 돌아오고, 못 읽을 자료나 막힌 저장소에서는 빈손으로 시작한다', () => {
  const m = new Map(), box = { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: k => m.delete(k) };
  assert.equal(loadSheet(box), null);
  assert.equal(saveSheet({ sheet: SHOP, at: 5, sent: { at: 7, sheet: { name: '가' } } }, box), true);
  assert.deepEqual(loadSheet(box), { sheet: SHOP, at: 5, sent: { at: 7, sheet: { name: '가' } } });
  for (const bad of ['{', 'null', '{"v":2}', '{"v":1,"sheet":{"name":7}}']) { m.set(KEY, bad); assert.equal(loadSheet(box), null, bad); }
  assert.equal(wiped(box), false); forgetSheet(box);
  assert.equal(loadSheet(box), null); assert.equal(wiped(box), true, '지웠다는 표시만 남고'); assert.doesNotMatch([...m.values()].join(), /[가-힣]/, '글은 남지 않는다');
  m.clear();
  assert.equal(saveSheet({ sheet: SHOP }, { setItem() { throw new Error('꽉 참'); } }), false);
  assert.equal(loadSheet({ getItem() { throw new Error('막힘'); } }), null);
  // 아직 고르지 않은 글은 창에 맡겼다가 그대로 찾고, 다 고르면 치운다
  holdSheet({ price: '2만 원', 없는줄: 'x' }, box); assert.deepEqual(heldSheet(box), { price: '2만 원' });
  holdSheet(null, box); assert.equal(m.size, 0); assert.equal(heldSheet(box), null);
  holdSheet({ name: '가' }, { setItem() { throw new Error('막힘'); } }); assert.equal(heldSheet({ getItem() { throw new Error('막힘'); } }), null);
});

test('이 화면에서 고친 줄만 저장본에 얹어, 다른 창에서 적은 줄을 지우지 않는다', () => {
  const m = new Map(), box = { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: k => m.delete(k) };
  const shut = { getItem() { throw new Error('막힘'); }, setItem() { throw new Error('막힘'); }, removeItem() { throw new Error('막힘'); } };
  assert.deepEqual([canKeep(box), canKeep(shut), m.size], [true, false, 0]);
  // 처음 저장할 때는 화면의 글(업무실에서 읽어 온 글)도 함께 둔다
  assert.deepEqual(putSheet({ sheet: { name: '가', goods: '나' }, edits: { goods: '나' } }, box), { sheet: { name: '가', goods: '나' }, sent: null, saved: true });
  saveSheet({ sheet: { name: '가', goods: '나', why: '다른 창', tone: '다른 창' }, sent: { at: 9, sheet: { name: '가' } } }, box);
  const now = putSheet({ sheet: { name: '가', goods: '나', price: '1만 원' }, edits: { price: '1만 원', goods: '' }, sent: { at: 5, sheet: {} } }, box);
  assert.deepEqual(now, { sheet: { name: '가', price: '1만 원', why: '다른 창', tone: '다른 창' }, sent: { at: 9, sheet: { name: '가' } }, saved: true });
  assert.deepEqual(loadSheet(box).sheet, now.sheet);
  // 다른 창에서 모두 지운 뒤에는 여기서 새로 적은 줄만 남는다
  forgetSheet(box); assert.deepEqual(putSheet({ sheet: now.sheet, edits: { mood: '환하게' } }, box).sheet, { mood: '환하게' });
  // 저장하지 못하면 화면의 글을 그대로 돌려준다
  assert.deepEqual(putSheet({ sheet: SHOP, edits: { name: SHOP.name } }, shut), { sheet: SHOP, sent: null, saved: false });
});

test('새로 들어온 한 장은 빈 줄만 채우고, 다른 글이 있는 줄은 고르게 남긴다', () => {
  assert.deepEqual(mergeSheet({ name: '가', price: '1만 원' }, { name: '가', price: '2만 원', tone: '네' }),
    { sheet: { name: '가', price: '1만 원', tone: '네' }, filled: ['tone'], clash: [{ id: 'price', mine: '1만 원', theirs: '2만 원' }] });
});

test('사장님 업무실의 가게 비서와 한 장은 서로의 글을 읽는다', () => {
  const p = profileFromSheet({ ...SHOP, terms: '화요일부터 토요일 12시에서 19시, 이틀 전 저녁 6시 마감, 매장 수령\n쉬는 날: 일요일\n주말 배달은 어렵습니다' });
  assert.deepEqual([p.shop, p.service, p.price], [SHOP.name, SHOP.goods, SHOP.price]);
  assert.equal(p.hours, '화요일부터 토요일 12시에서 19시, 쉬는 날: 일요일', '여는 시간만 영업시간 칸으로 간다');
  assert.equal(p.rules, '이틀 전 저녁 6시 마감, 매장 수령\n주말 배달은 어렵습니다', '나머지 약속은 적은 차례대로 남는다');
  assert.deepEqual(Object.values(profileFromSheet(undefined)).filter(Boolean), []);
  const box = v => ({ getItem: k => (k === 'synk_owners_desk_v1' ? v : null) });
  assert.deepEqual(fromDesk(box(JSON.stringify({ rev: 1, state: { profile: { shop: '봄날 꽃방', service: '꽃다발', price: '', hours: '11시부터 19시', region: '성수역 1번 출구', rules: '당일 수령은 세 시간 전 예약' } } }))),
    { name: '봄날 꽃방', goods: '꽃다발', terms: '영업시간: 11시부터 19시\n당일 수령은 세 시간 전 예약\n위치: 성수역 1번 출구' });
  for (const bad of [null, '{', '{}', '{"state":{"profile":{}}}']) assert.equal(fromDesk(box(bad)), null, String(bad));
  // 업무실의 글로 만든 한 장을 다시 업무실로 옮기면 영업시간, 위치, 규칙이 제 칸으로 그대로 돌아간다. 붙였던 이름이 칸에 남지 않는다
  for (const [hours, region, rules] of [
    ['11시부터 19시', '성수역 1번 출구', '당일 수령은 세 시간 전 예약'], ['평일 10시부터 20시까지, 마지막 주문 19시, 일요일 휴무', '마포구 망원역 2번 출구, 도보 3분', '매장 수령만 가능합니다.\n10개 이상은 이틀 전까지 예약, 명절 당일 휴무'],
    ['24시간', '', ''], ['', '역삼동', '예약만 받습니다'], ['11~19시', '', '주말 배달은 어렵습니다'],
  ]) {
    const back = profileFromSheet(fromDesk(box(JSON.stringify({ state: { profile: { shop: '봄날 꽃방', hours, region, rules } } }))));
    assert.deepEqual([back.hours, back.region, back.rules], [hours, region, rules]);
    assert.equal(deskTerms(back), deskTerms({ hours, region, rules }));
  }
  // 한 줄에 섞어 적은 조건에서는 여닫는 때만 영업시간 칸으로 가고, 요일이나 순서가 쉼표에서 갈라지지 않는다
  for (const [terms, hours, rules = ''] of [
    ['매주 월, 화 휴무', '매주 월, 화 휴무'], ['설날, 추석 당일 휴무', '설날, 추석 당일 휴무'], ['매달 첫째, 셋째 월요일 쉽니다', '매달 첫째, 셋째 월요일 쉽니다'],
    ['둘째, 넷째 일요일 휴무, 예약 필수', '둘째, 넷째 일요일 휴무', '예약 필수'],
    ['10시~20시, 일요일 휴무, 예약 필수', '10시~20시, 일요일 휴무', '예약 필수'],
    ['오전 11시부터 저녁 8시까지, 월요일 휴무, 예약은 전화로', '오전 11시부터 저녁 8시까지, 월요일 휴무', '예약은 전화로'],
    ['평일 10시~19시, 주말 11시~17시', '평일 10시~19시, 주말 11시~17시'], ['월요일은 쉽니다, 10:00-19:00', '월요일은 쉽니다, 10:00-19:00'],
    ['평일 10% 할인, 11시부터 19시', '11시부터 19시', '평일 10% 할인'], ['토요일 추가 요금 5천 원, 9시~18시', '9시~18시', '토요일 추가 요금 5천 원'],
    ['매일 신선한 재료로 만듭니다, 10시~20시', '10시~20시', '매일 신선한 재료로 만듭니다'], ['주말 주차 불가, 평일 10시~19시', '평일 10시~19시', '주말 주차 불가'],
    ['토요일, 일요일 배송 안 함', '', '토요일, 일요일 배송 안 함'], ['12시 전 주문은 당일 출고, 3만 원 이상 무료 배송', '', '12시 전 주문은 당일 출고, 3만 원 이상 무료 배송'],
    ['11시부터 19시, 단 명절은 쉽니다', '', '11시부터 19시, 단 명절은 쉽니다'], ['제작에 3시간, 5만 원 이상 배송', '', '제작에 3시간, 5만 원 이상 배송'],
  ]) { const p = profileFromSheet({ terms }); assert.deepEqual([p.hours, p.rules], [hours, rules], terms); }
  // 한 줄 칸으로 가는 글은 줄이 붙지 않게 쉼표로 잇는다
  assert.equal(profileFromSheet({ goods: '- 꽃다발\n- 화분, \n드라이플라워' }).service, '꽃다발, 화분, 드라이플라워');
  const memo = profileFromSheet({ terms: '영업시간: 11시부터 19시\n쉬는 날: 일요일\n배달: 하지 않는다' });
  assert.deepEqual([memo.hours, memo.rules], ['11시부터 19시, 쉬는 날: 일요일', '배달: 하지 않는다']);
});

test('업무실은 「확인 필요」라고 적은 말을 칸에는 그대로 두고, 손님께 드리는 글에는 확인이 끝난 말만 쓴다', () => {
  const prof = { industry: '기타', tone: '', ...profileFromSheet({ name: '한올 수선', goods: '바지 기장, 지퍼 갈기(값 확인 필요)', price: '기장 5,000원, 지퍼 확인 필요', terms: '9시~19시, 일요일 쉼\n주차: 확인 필요\n환불: 확인 필요, 장부에서 찾기\n맡긴 옷은 한 달 안에 찾아 주세요' }) };
  assert.equal(prof.price, '기장 5,000원, 지퍼 확인 필요'); assert.match(prof.rules, /^주차: 확인 필요\n환불: 확인 필요/);
  const sure = sureProfile(prof);
  assert.deepEqual([sure.shop, sure.service, sure.price, sure.hours, sure.rules, sure.industry], ['한올 수선', '바지 기장, 지퍼 갈기', '기장 5,000원', '9시~19시, 일요일 쉼', '맡긴 옷은 한 달 안에 찾아 주세요', '기타']);
  assert.equal(sureProfile({ ...prof, price: '확인 필요, 장부에서 찾기' }).price, '', '모르는 것뿐이면 빈칸으로 읽는다');
  // 표시만 따로 적으면 바로 앞의 말이 모르는 것이다. 시간과 규칙으로 나누면서 표시와 떨어지지 않는다
  for (const [terms, hours, rules, knownHours, knownRules] of [
    ['9시~19시, 확인 필요\n예약 필수', '', '9시~19시, 확인 필요\n예약 필수', '', '예약 필수'], ['9시~19시\n확인 필요', '', '9시~19시\n확인 필요', '', ''], ['확인 필요, 사장님께 묻기\n9시~19시', '', '확인 필요, 사장님께 묻기\n9시~19시', '', ''],
    ['9시~19시, 일요일은 확인 필요', '9시~19시', '일요일은 확인 필요', '9시~19시', ''], ['영업시간: 9시~19시\n쉬는 날: 확인 필요\n주차: 2대', '9시~19시, 쉬는 날: 확인 필요', '주차: 2대', '9시~19시', '주차: 2대'],
    ['영업시간: 확인 필요\n사장님께 묻기', '', '영업시간: 확인 필요\n사장님께 묻기', '', ''],
  ]) { const cut = profileFromSheet({ terms }), seen = sureProfile(cut); assert.deepEqual([cut.hours, cut.rules, seen.hours, seen.rules], [hours, rules, knownHours, knownRules], terms); }
  // 모두 아는 가게의 글은 빈칸과 줄바꿈까지 한 글자도 달라지지 않는다
  const known = { ...prof, service: ' 꽃다발,  화분 ', price: '꽃다발 45,000원\n', rules: '확인 필요 없음\n\n당일 수령은 세 시간 전 예약 ' };
  assert.deepEqual(sureProfile(known), known);
  // 모르는 것을 물으셨을 때만 확인해서 알려 드린다고 답한다
  for (const [q, yes] of [['지퍼 가는 값이 얼마예요?', true], ['환불 되나요?', true], ['주차할 수 있나요?', true], ['기장 얼마예요?', false], ['몇 시까지 하세요?', false], ['확인 부탁드려요', false], ['', false]])
    assert.equal(askedUnsure(prof, sure, q), yes, q);
  assert.equal(askedUnsure(known, sureProfile(known), '꽃다발 얼마예요?'), false);
  // 어디에나 쓰는 말로는 모르는 것을 물었다고 여기지 않고, 한 글자 품목은 알아본다
  const hair = { ...prof, service: '커트, 펌(가격 확인 필요)', price: '커트 15,000원, 펌 확인 필요' };
  for (const [q, yes] of [['커트 가격이 얼마예요?', false], ['펌 얼마예요?', true], ['펌은 되나요?', true], ['대표 번호가 뭐예요?', false]]) assert.equal(askedUnsure(hair, sureProfile(hair), q), yes, q);
  // 띄어쓰기, 말끝, 주말과 토요일처럼 사장님과 손님이 달리 부르는 말도 알아본다. 옆에 적은 할 일의 낱말은 보지 않는다
  for (const [k, v, q, yes] of [
    ['hours', '9시~19시, 일요일은 확인 필요', '일요일에도 하세요?', true], ['hours', '평일 9시~19시, 주말은 확인 필요', '토요일에도 하세요?', true], ['hours', '평일 9시~19시, 토요일과 일요일은 확인 필요', '토요일에도 하세요?', true],
    ['price', '2호 58,000원, 3호 확인 필요', '3호 케이크 얼마예요?', true], ['price', '2호 58,000원, 3호 확인 필요', '2호 얼마예요?', false], ['price', '컷 15,000원, 뿌리염색 확인 필요', '뿌리 염색 얼마예요?', true], ['rules', '맡긴 옷은 한 달 안에 찾아 주세요\n주차장: 확인 필요', '주차 되나요?', true], ['price', '기장 5,000원, 지퍼 확인 필요, 장부에서 바지 수 세기', '바지 기장 얼마예요?', false],
    ['price', '기장 5,000원, 지퍼 확인 필요, 장부에서 바지 수 세기\n허리 확인 필요', '바지 기장 얼마예요?', false], ['price', '기장 5,000원, 지퍼 확인 필요, 장부에서 바지 수 세기\n허리 확인 필요', '지퍼 얼마예요?', true],
    ['price', '10개 8,000원, 20개 확인 필요', '20개 얼마예요?', true], ['price', '10개 8,000원, 20개 확인 필요', '10개 얼마예요?', false], ['price', '10개 8,000원, 20개 확인 필요', '120개 얼마예요?', false],
  ]) { const one = { ...prof, price: '', rules: '', hours: '', service: '', [k]: v }; assert.equal(askedUnsure(one, sureProfile(one), q), yes, `${v} | ${q}`); }
  // 무엇의 값인지 모르게 된 숫자를 건네면 홈페이지와 홍보글이 모든 품목의 값으로 적는다
  assert.equal(sureProfile({ ...prof, price: '5,000원, 나머지는 확인 필요' }).price, '');
  // 상품 칸에 「펌(가격 확인 필요)」이라고 적으셨으면 값 칸의 이름 없는 값도 펌의 값이 아니다
  for (const [service, price, left] of [['커트, 펌(가격 확인 필요)', '15,000원', ''], ['커트, 펌(가격 확인 필요)', '커트 15,000원', '커트 15,000원'], ['커트, 펌', '15,000원', '15,000원']]) assert.equal(sureProfile({ ...prof, service, price }).price, left, `${service} | ${price}`);
});

test('화면', { timeout: 600000 }, async t => {
  let browser;
  try { browser = await chromium.launch({ channel: 'chrome' }); }
  catch (chrome) {
    try { browser = await chromium.launch(); }
    catch (e) {
      const missing = x => /not found|doesn.t exist|not installed|is not found/i.test(x.message);
      if (missing(chrome) && missing(e)) return t.skip('Chromium이 필요합니다.');
      throw e;
    }
  }
  const server = await start(0);
  t.after(async () => { await browser.close(); server.close(); });
  const origin = `http://127.0.0.1:${server.address().port}`;

  async function visit(t, { width = 390, height = width > 900 ? 900 : 844, path = '', init, net = 'ok', touch = width < 900, clock } = {}) {
    const c = await browser.newContext({ viewport: { width, height }, hasTouch: touch, reducedMotion: 'reduce', serviceWorkers: 'block', locale: 'ko-KR', permissions: ['clipboard-read', 'clipboard-write'] });
    const p = await c.newPage(), errors = [], sent = [];
    p.setDefaultTimeout(6500);
    p.on('pageerror', e => errors.push(e.message));
    p.on('console', m => { if (m.type() === 'error' && !(net !== 'ok' && /ERR_FAILED|Failed to load/.test(m.text()))) errors.push(m.text()); });
    await c.route('**/*', r => {
      const q = r.request(), u = new URL(q.url());
      if (u.href === FORM.action) { sent.push(new URLSearchParams(q.postData() || '')); if (net === 'late') return new Promise(ok => setTimeout(ok, 1200)).then(() => r.abort()); return net === 'cut' ? r.abort() : r.fulfill({ status: 200, body: 'ok' }); }
      if (['blob:', 'data:'].includes(u.protocol) || (u.origin === origin && q.method() === 'GET' && !/sheet=/.test(q.url()))) return r.continue();
      errors.push([q.method(), u.href]); return r.abort();
    });
    if (init) await p.addInitScript(init);
    if (clock) await p.clock.setFixedTime(new Date(clock));
    await p.goto(`${origin}/ai/owners/sheet/${path}`);
    await p.waitForSelector('.cam.set', { state: 'attached' });
    // 시험은 사람보다 빨리 이어 눌러 두 번 누르는 버릇으로 걸러진다. 사이에 다른 키를 쳐서 따로 누른 것으로 알린다
    const click = p.click.bind(p);
    p.click = async (...a) => { await p.keyboard.press('Shift'); await click(...a); };
    t.after(async () => { await c.close(); assert.deepEqual(errors, []); });
    return { p, sent };
  }
  /** 지금 보이는 누를 것이 화면 안에 있고 다른 것에 가려지지 않았는지, 옆으로 넘치지 않는지 */
  async function clear(p, where) {
    const bad = await p.evaluate(() => {
      const W = visualViewport.width, H = visualViewport.height, out = [];
      if (document.documentElement.scrollWidth > W) out.push(['옆으로 넘침', document.documentElement.scrollWidth, W]);
      for (const n of document.querySelectorAll('button,a,input:not([type=checkbox],[type=radio]),textarea,h1,h2')) {
        if (n.closest('[hidden]') || n.closest('.scroll') || n.matches('.skip')) continue;
        const r = n.getBoundingClientRect();
        if (!r.width || getComputedStyle(n).visibility === 'hidden') continue;
        const name = (n.textContent || n.placeholder || n.getAttribute('aria-label') || n.tagName).trim().slice(0, 14);
        if (r.left < -1 || r.right > W + 1 || r.top < -1 || r.bottom > H + 1) { out.push(['화면 밖', name, Math.round(r.left), Math.round(r.top), Math.round(r.right), Math.round(r.bottom)]); continue; }
        const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        if (hit !== n && !n.contains(hit) && !hit?.contains(n)) out.push(['가려짐', name, hit?.className || hit?.tagName]);
        if (n.matches('button') && r.height < 40) out.push(['작은 단추', name, Math.round(r.height)]);
      }
      return out;
    });
    assert.deepEqual(bad, [], where);
  }
  const answer = async (p, id, press) => { await p.fill('#answer', SHOP[id]); if (press) await p.press('#answer', 'Enter'); else await p.click('[data-next]'); };

  await Promise.all([[1440, 900], [390, 844], [360, 640], [390, 460], [844, 390], [820, 1180]].map(([width, height]) => t.test(`여섯 줄을 적고 보내기까지 ${width}x${height}`, async t => {
    const { p, sent } = await visit(t, { width, height, path: '?from=test', clock: '2027-01-03T23:59:59+09:00' });
    await clear(p, '첫 화면');
    const stage = await p.locator('.cam').textContent(), ink = () => p.locator('.cam .ink').allInnerTexts().then(a => a.map(x => x.replace(/\s+/g, ' ')));
    assert.match(stage, /58,000원/);
    // 종이 위의 글은 제 면 안에 들어가고, 한 줄씩 물을 때는 그 종이만 무대에 남는다
    assert.deepEqual(await p.locator('.cam .ob').evaluateAll(a => a.filter(e => e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 1).map(e => e.className)), []);
    const papers = () => p.locator('.cam .ob').evaluateAll(a => [...new Set(a.filter(e => getComputedStyle(e).opacity === '1').map(e => e.dataset.on))]);
    if (await p.isVisible('#first-name')) {
      await p.fill('#first-name', SHOP.name);
      assert.match(await p.locator('.ob-tent').innerText(), new RegExp(SHOP.name), '적은 이름이 명패에 앉는다');
      await p.press('#first-name', 'Enter');
    } else { await p.click('.start .fire'); await clear(p, '이름'); await answer(p, 'name', true); }
    await p.click('[data-next]');
    assert.match(await p.locator('#ask-err').innerText(), /꼭 적어야/);
    const low = await p.locator('.app[data-low]').count(); // 자판이 올라온 크기에서는 무대와 막대를 접는다
    for (const [id, leg, paper, words] of [['goods', '소개 한 줄: 파는 것', 'tent', ['부모님 생신 케이크']], ['price', '문의 답장: 값', 'talk', ['2호는 58,000원이에요.']], ['terms', '문의 답장: 운영 조건', 'talk', ['이틀 전 저녁 6시 마감이에요.']],
      ['worry', '광고 대본: 손님의 걱정', 'strip', ['0~3초 부모님은 달다며 남기셨죠']], ['why', '광고 대본: 고르는 까닭', 'strip', ['3~7초 그래서 설탕을 줄였습니다', '7~11초 이번엔 접시가 비었네요']]]) {
      assert.equal(await p.locator('.v-ask .legs [aria-current]').getAttribute('aria-label'), leg);
      if (!low) { assert.deepEqual(await ink(), words, `${id}: 예시에서 그 줄이 쓰인 구절만 진하다`); assert.deepEqual(await papers(), [paper], `${id}: 그 종이만 남는다`); }
      await clear(p, id); await answer(p, id);
    }
    assert.equal(await p.locator('.v-send .legs .on').count(), 6);
    assert.equal(await p.evaluate(() => document.activeElement.id), 'email');
    assert.equal(await p.locator('.ob-tent').textContent(), SHOP.name, '예시가 물러나고 우리 가게 이름만 남는다');
    await clear(p, '메일');
    await p.click('[data-fire]'); assert.match(await p.locator('#send-err').innerText(), /메일 주소/);
    await p.fill('#email', EMAIL); await p.press('#email', 'Enter'); assert.match(await p.locator('#send-err').innerText(), /동의/);
    assert.equal(sent.length, 0);
    await p.locator('#agree').check({ force: true }); await p.click('[data-fire]');
    await p.waitForSelector('.v-sent:not([hidden])');
    await clear(p, '보낸 뒤');
    assert.deepEqual(sent.map(x => [x.get(FORM.email), x.get(FORM.body)]), [[EMAIL, bodyOf({ sheet: SHOP, from: 'test' })]]);
    assert.match(await p.locator('.v-sent').innerText(), new RegExp(EMAIL.replace('.', '\\.')));
    assert.equal(await p.isVisible('[data-pulse]'), false, '새 광고 의뢰를 받기 전에는 의뢰서로 가는 줄이 없다');
    await p.reload(); await p.waitForSelector('.cam.set', { state: 'attached' });
    assert.equal(await p.locator('[data-start]').textContent(), '이어서 적기');
    assert.deepEqual((await p.evaluate(k => JSON.parse(localStorage.getItem(k)), KEY)).sheet, SHOP);
  })));

  await Promise.all([[1440, 900], [390, 844], [360, 640], [390, 460], [844, 390], [820, 1180]].map(([width, height]) => t.test(`새 광고 의뢰를 받는 때부터는 보낸 한 장을 들고 의뢰서로 간다 ${width}x${height}`, async t => {
    const kept = JSON.stringify(JSON.stringify({ v: 1, sheet: SHOP, at: 1 }));
    const { p } = await visit(t, { width, height, clock: '2027-01-04T00:00:00+09:00', init: `if (!localStorage.getItem(${JSON.stringify(KEY)})) localStorage.setItem(${JSON.stringify(KEY)}, ${kept})` });
    await p.click('.start .fire'); await p.click('[data-send]');
    await p.fill('#email', EMAIL); await p.locator('#agree').check({ force: true }); await p.click('[data-fire]');
    await p.waitForSelector('.v-sent:not([hidden])');
    await p.waitForFunction(() => document.querySelector('[data-pulse]').href.includes('#sheet='));
    await clear(p, '보낸 뒤');
    const to = new URL(await p.getAttribute('[data-pulse]', 'href'));
    assert.equal(to.origin + to.pathname + to.search, 'https://workspace.synk.im/pulse-app/?start=request');
    assert.deepEqual(await unpackSheet(to.hash.slice('#sheet='.length)), SHOP);
  })));

  await t.test('업무실은 적은 한 장이 없는 분께만 적는 자리를 알린다', async t => {
    const { p } = await visit(t, { width: 1440 });
    await p.goto(`${origin}/ai/owners/desk/#profile`);
    await p.click('a[data-sheet-go]'); await p.waitForSelector('.cam.set', { state: 'attached' });
    assert.equal(new URL(p.url()).pathname + new URL(p.url()).search, '/ai/owners/sheet/?from=desk');
    await p.fill('#first-name', SHOP.name); await p.waitForFunction(k => localStorage.getItem(k), KEY);
    await p.goto(`${origin}/ai/owners/desk/#profile`); await p.waitForSelector('#prof-shop');
    assert.deepEqual([await p.inputValue('#prof-shop'), await p.locator('[data-sheet-go]:visible').count()], [SHOP.name, 0]);
  });

  await t.test('종이에 찍힌 글씨는 모두 함께 실은 명조로 그린다', async t => {
    const { p } = await visit(t, { width: 1440 });
    await p.evaluate(() => document.fonts.ready.then(() => true));
    const cdp = await p.context().newCDPSession(p);
    await cdp.send('DOM.enable'); await cdp.send('CSS.enable');
    const { root } = await cdp.send('DOM.getDocument', { depth: -1 });
    const { nodeIds } = await cdp.send('DOM.querySelectorAll', { nodeId: root.nodeId, selector: '.ob-s p, .ob-tent p' });
    const fonts = [];
    for (const nodeId of nodeIds) fonts.push(...(await cdp.send('CSS.getPlatformFontsForNode', { nodeId })).fonts.map(f => [f.isCustomFont, f.familyName]));
    assert.equal(nodeIds.length, 5);
    assert.deepEqual(fonts.filter(f => !f[0]), [], '예시 글을 고쳤으면 docs/디자인/가게한장_무대_20261225/글꼴.py로 글꼴을 다시 뽑는다');
  });

  await t.test('세로로 세운 태블릿의 한 장과 붙이기 화면은 무대를 접어 머리줄 바로 아래에서 시작한다', async t => {
    const { p } = await visit(t, { width: 820, height: 1180, init: `localStorage.setItem(${JSON.stringify(KEY)}, ${JSON.stringify(JSON.stringify({ v: 1, sheet: SHOP, at: 1 }))})` });
    const top = view => p.evaluate(v => { const box = q => document.querySelector(q).getBoundingClientRect(); return [Math.round(box(`[data-v=${v}]`).top - box('.top').bottom), getComputedStyle(document.querySelector('.cam')).visibility]; }, view);
    await p.click('.start .fire'); await p.waitForSelector('.v-sheet:not([hidden])');
    assert.deepEqual(await top('sheet'), [0, 'hidden']); await clear(p, '한 장');
    await p.click('.top [data-go=paste]'); assert.deepEqual(await top('paste'), [0, 'hidden']); await clear(p, '붙이기');
    // 자판이 올라와 낮아져도 묻는 화면이 머리줄 아래로 파고들지 않는다
    await p.setViewportSize({ width: 820, height: 560 }); await p.click('.v-paste [data-back]'); await p.click('.v-sheet [data-send]');
    assert.ok((await top('send'))[0] >= 0); await clear(p, '낮아진 메일');
  });

  await t.test('돌아온 첫 화면의 명패는 소개 한 줄의 예시다', async t => {
    const init = `localStorage.setItem(${JSON.stringify(KEY)}, ${JSON.stringify(JSON.stringify({ v: 1, sheet: SHOP, at: 1 }))})`;
    const small = (await visit(t, { width: 390, height: 700, init })).p, wide = (await visit(t, { width: 1440, init })).p;
    await small.click('[data-look=tent]');
    for (const p of [small, wide]) assert.match((await p.locator('.ob-tent').innerText()).replace(/\s+/g, ' '), /연두지붕 케이크 공방 어른도 끝까지 드시는 부모님 생신 케이크/);
    await wide.fill('#first-name', '봄날 꽃방'); assert.equal((await wide.locator('.ob-tent').innerText()).trim(), '봄날 꽃방');
  });

  await t.test('저장이 막힌 브라우저에는 이 기기에 저장된다고 하지 않는다', async t => {
    // 쿠키를 모두 막은 브라우저에서는 저장소를 부르기만 해도 오류가 난다. 그래도 적고 보낼 수 있다
    const { p, sent } = await visit(t, { init: `for (const k of ['localStorage', 'sessionStorage']) Object.defineProperty(window, k, { get() { throw new DOMException('막힘', 'SecurityError'); } });` });
    await p.click('.start .fire');
    assert.doesNotMatch(await p.locator('.v-ask .note').innerText(), /이 기기에만 남습니다/); assert.match(await p.locator('.v-ask .note').innerText(), /사라/);
    for (const id of ['name', 'goods', 'price', 'terms', 'worry', 'why']) await answer(p, id);
    await p.fill('#email', EMAIL); await p.locator('#agree').check({ force: true }); await p.click('[data-fire]');
    await p.waitForSelector('.v-sent:not([hidden])');
    assert.equal(sent.length, 1);
    const fact = await p.locator('.v-sent .fact').innerText();
    assert.match(fact, /사람이 확인한 뒤 보냅니다/); assert.doesNotMatch(fact, /이 기기에 저장/);
    assert.match(await p.locator('.v-sent .fact').textContent(), new RegExp(`${EMAIL.replace('.', '\\.')} 사람이`), '메일 주소와 다음 말이 붙지 않는다');
  });

  await t.test('아이폰처럼 자판이 화면을 덮어도 묻는 말과 칸, 단추가 보이는 자리에 있다', async t => {
    const { p } = await visit(t, { height: 664 });
    await p.click('.start .fire');
    // 아이폰은 자판이 올라와도 화면 높이는 그대로고 보이는 높이만 줄어든다
    await p.evaluate(() => { Object.defineProperty(visualViewport, 'height', { value: 352, configurable: true }); visualViewport.dispatchEvent(new Event('resize')); });
    for (const id of ['name', 'goods', 'price', 'terms', 'worry', 'why']) { await p.fill('#answer', SHOP[id]); await clear(p, `자판 위 ${id}`); await p.click('[data-next]'); }
    await clear(p, '자판 위 메일');
    await p.evaluate(() => { delete visualViewport.height; visualViewport.dispatchEvent(new Event('resize')); });
    assert.equal(await p.locator('.app[data-low]').count(), 0, '자판이 내려가면 종이가 다시 보인다');
    await clear(p, '자판이 내려간 뒤');
  });

  await t.test('보내다 끊기면 알리고, 적은 글과 주소를 그대로 둔다', async t => {
    const { p, sent } = await visit(t, { net: 'cut', init: `localStorage.setItem(${JSON.stringify(KEY)}, ${JSON.stringify(JSON.stringify({ v: 1, sheet: SHOP, at: 1 }))})` });
    await p.click('.start .fire'); await p.click('[data-send]');
    await p.fill('#email', EMAIL); await p.locator('#agree').check({ force: true }); await p.click('[data-fire]');
    await p.waitForFunction(() => /보내지 못했지만/.test(document.querySelector('#send-err').textContent));
    assert.equal(sent.length, 1); assert.equal(await p.inputValue('#email'), EMAIL);
    assert.equal(await p.locator('[data-fire]').textContent(), '보내기');
  });

  await t.test('보내는 동안 앞 화면으로 갔다가 끊겨도 그 자리에서 알리고, 다시 보내러 가면 거둔다', async t => {
    for (const width of [390, 1440]) {
      const { p, sent } = await visit(t, { width, net: 'late', init: `localStorage.setItem(${JSON.stringify(KEY)}, ${JSON.stringify(JSON.stringify({ v: 1, sheet: SHOP, at: 1 }))})` });
      await p.click('.start .fire'); await p.click('[data-send]');
      await p.fill('#email', EMAIL); await p.locator('#agree').check({ force: true }); await p.click('[data-fire]');
      await p.click('.v-send [data-back]'); await p.waitForSelector('.v-sheet:not([hidden])');
      await p.waitForSelector('.told:not([hidden])');
      assert.match(await p.locator('.told').innerText(), /보내지 못했지만/); assert.equal(sent.length, 1);
      await clear(p, `${width} 알림`);
      await p.click('.told [data-go=send]'); await p.waitForSelector('.v-send:not([hidden])');
      assert.equal(await p.isVisible('.told'), false); assert.match(await p.locator('#send-err').innerText(), /보내지 못했지만/);
      assert.equal(await p.inputValue('#email'), EMAIL);
    }
  });

  await t.test('두 창에서 함께 적어도 서로 적은 줄이 남고, 한 창에서 고친 줄이 다른 창에 보인다', async t => {
    const { p } = await visit(t, { width: 1440 }), q = await p.context().newPage();
    await q.goto(`${origin}/ai/owners/sheet/`); await q.waitForSelector('.cam.set', { state: 'attached' });
    const kept = () => p.evaluate(k => JSON.parse(localStorage.getItem(k)).sheet, KEY);
    await q.fill('#first-name', SHOP.name); await q.press('#first-name', 'Enter');
    for (const id of ['goods', 'price']) await answer(q, id);
    await q.waitForTimeout(500);
    // 먼저 열어 둔 창의 첫 화면에도 이름이 보이고, 거기서 한 줄을 적어도 앞의 줄이 남는다
    await p.waitForFunction(n => document.querySelector('#first-name').value === n, SHOP.name);
    await p.click('.start .fire'); await p.waitForSelector('.v-ask:not([hidden])'); await answer(p, 'terms'); await p.waitForTimeout(500);
    assert.deepEqual(await kept(), { name: SHOP.name, goods: SHOP.goods, price: SHOP.price, terms: SHOP.terms });
    await q.fill('#answer', SHOP.why); await q.waitForTimeout(500); // 이 창은 운영 조건을 묻고 있다. 나중에 적은 글이 남는다
    assert.deepEqual(await kept(), { name: SHOP.name, goods: SHOP.goods, price: SHOP.price, terms: SHOP.why });
    await q.close();
  });

  await t.test('되돌리기는 붙여서 바뀐 줄만 되돌리고, 그 뒤에 직접 적은 줄은 둔다', async t => {
    const { p } = await visit(t, { width: 1440, init: `if (!localStorage.getItem(${JSON.stringify(KEY)})) localStorage.setItem(${JSON.stringify(KEY)}, ${JSON.stringify(JSON.stringify({ v: 1, sheet: SHOP, at: 1 }))})` });
    const cell = n => p.locator('.ln textarea').nth(n);
    await p.click('.start .fire'); await p.click('.top [data-go=paste]'); await p.fill('#pasted', '말투: 네, 잡아 드릴게요\n피할 것: 과장'); await p.click('[data-take]');
    await p.waitForSelector('.v-sheet:not([hidden])');
    await cell(5).fill('생신 준비하는 자녀'); await cell(13).fill('과장과 반말');
    await p.click('[data-undo]');
    assert.deepEqual([await cell(5).inputValue(), await cell(11).inputValue(), await cell(13).inputValue()], ['생신 준비하는 자녀', '', '과장과 반말']);
    assert.equal(await p.isVisible('[data-undo]'), false);
    assert.deepEqual(await p.evaluate(k => JSON.parse(localStorage.getItem(k)).sheet, KEY), { ...SHOP, who: '생신 준비하는 자녀', avoid: '과장과 반말' });
  });

  await t.test('지도 주소처럼 긴 글도 고르기와 한 장에서 화면 안에 다 보이고, 도중에 잘린 한 장은 붙이라고 알린다', async t => {
    const url = 'https://map.naver.com/p/entry/place/1234567890?c=15.00,0,0,0,dh&placePath=%2Fhome', mine = { ...SHOP, terms: `찾아오시는 길 ${url}` };
    const code = await packSheet({ terms: `예약은 ${url}/booking 에서` });
    for (const width of [390, 1440]) {
      const { p } = await visit(t, { width, path: `#sheet=${code}.`, init: `if (location.protocol !== 'about:' && !localStorage.getItem(${JSON.stringify(KEY)})) localStorage.setItem(${JSON.stringify(KEY)}, ${JSON.stringify(JSON.stringify({ v: 1, sheet: mine, at: 1 }))})` });
      await p.waitForSelector('.v-clash:not([hidden])'); assert.equal(new URL(p.url()).hash, '', '뒤에 마침표가 붙어 와도 읽는다');
      const out = () => p.evaluate(() => [...document.querySelectorAll('.pair p,.ln textarea')].filter(e => e.offsetWidth).filter(e => { const r = e.getBoundingClientRect(), b = e.closest('.scroll').getBoundingClientRect(); return r.right > b.right + 1 || e.scrollWidth > e.clientWidth + 1; }).length);
      assert.equal(await out(), 0, `${width} 고르기`); await clear(p, `${width} 고르기`);
      await p.click('[data-settle]'); await p.waitForSelector('.v-sheet:not([hidden])'); assert.equal(await out(), 0, `${width} 한 장`);
      await p.goto('about:blank'); await p.goto(`${origin}/ai/owners/sheet/#sheet=${code.slice(0, -9)}`); await p.waitForSelector('.v-paste:not([hidden])');
      assert.equal(new URL(p.url()).hash, ''); assert.match(await p.locator('#paste-read').innerText(), /읽지 못했/); await clear(p, `${width} 잘린 한 장`);
      await p.fill('#pasted', '값: 3만 원'); await p.fill('#pasted', ''); assert.doesNotMatch(await p.locator('#paste-read').innerText(), /읽었습니다/);
    }
  });

  await t.test('「본문으로 바로 가기」는 묻던 화면에 머문다', async t => {
    const { p } = await visit(t, { width: 1440 });
    await p.fill('#first-name', SHOP.name); await p.press('#first-name', 'Enter'); await p.waitForSelector('.v-ask:not([hidden])');
    await p.waitForTimeout(620); await p.locator('.skip').focus(); await p.keyboard.press('Enter');
    assert.equal(await p.isVisible('.v-ask'), true); assert.equal(await p.evaluate(() => document.activeElement.id), 'main');
    await p.evaluate(() => { location.hash = 'main'; }); await p.waitForTimeout(100); assert.equal(await p.isVisible('.v-ask'), true);
  });

  await t.test('다른 화면이 넘긴 한 장은 주소에서 지우고, 다른 글이 있는 줄은 고르게 한다', async t => {
    const code = await packSheet({ name: SHOP.name, price: '1호 45,000원', tone: '네, 잡아 드릴게요' });
    const { p } = await visit(t, { width: 1440, path: `?from=book3#sheet=${code}`, init: `if (!localStorage.getItem(${JSON.stringify(KEY)})) localStorage.setItem(${JSON.stringify(KEY)}, ${JSON.stringify(JSON.stringify({ v: 1, sheet: SHOP, at: 1 }))})` });
    await p.waitForSelector('.v-clash:not([hidden])');
    assert.equal(new URL(p.url()).hash, '');
    assert.equal(await p.locator('.pair').count(), 1);
    assert.equal(await p.locator('.pair input:checked').getAttribute('value'), 'mine', '지금 적힌 글이 먼저 골라져 있다');
    await clear(p, '고르기');
    await p.locator('.pair label').nth(1).click(); await p.click('[data-settle]');
    assert.equal(await p.locator('.ln textarea').nth(4).inputValue(), '1호 45,000원');
    assert.equal(await p.locator('.ln textarea').nth(11).inputValue(), '네, 잡아 드릴게요');
    await p.click('[data-undo]');
    assert.equal(await p.locator('.ln textarea').nth(4).inputValue(), SHOP.price, '되돌리면 받기 전 글이다');
    assert.equal(await p.locator('.ln textarea').nth(11).inputValue(), '');
  });

  await t.test('고르기는 다음을 눌러야 정해진다: 이전이면 받기 전 그대로고, 새로 고쳐도 받은 글이 남는다', async t => {
    const { p } = await visit(t, { init: `if (!localStorage.getItem(${JSON.stringify(KEY)})) localStorage.setItem(${JSON.stringify(KEY)}, ${JSON.stringify(JSON.stringify({ v: 1, sheet: SHOP, at: 1 }))})` });
    const kept = () => p.evaluate(k => JSON.parse(localStorage.getItem(k)).sheet, KEY), memo = '값: 1호 45,000원\n말투: 네, 잡아 드릴게요';
    await p.click('.top [data-go=paste]'); await p.fill('#pasted', memo); await p.click('[data-take]');
    await p.waitForSelector('.v-clash:not([hidden])');
    await p.locator('.pair label').nth(1).click(); await p.waitForTimeout(450);
    assert.deepEqual(await kept(), SHOP, '고르는 동안에는 적힌 글이 그대로다');
    await p.reload(); await p.waitForSelector('.v-clash:not([hidden])');
    assert.equal(await p.locator('.pair p').nth(1).innerText(), '1호 45,000원', '새로 고쳐도 받은 글을 다시 고를 수 있다');
    await p.click('.v-clash [data-back]'); await p.waitForSelector('.v-open:not([hidden])');
    assert.deepEqual(await kept(), SHOP);
    await p.reload(); await p.waitForSelector('.cam.set', { state: 'attached' });
    assert.equal(await p.isVisible('.v-clash'), false, '이전으로 물린 글은 다시 묻지 않는다');
    await p.click('.top [data-go=paste]'); await p.fill('#pasted', memo); await p.click('[data-take]'); await p.waitForSelector('.v-clash:not([hidden])');
    await p.click('.v-clash [data-back]'); await p.waitForSelector('.v-paste:not([hidden])');
    assert.equal(await p.inputValue('#pasted'), memo, '붙여 넣은 원문도 그대로다');
    await p.goForward(); await p.waitForSelector('.v-clash:not([hidden])');
    await p.locator('.pair label').nth(1).click(); await p.click('[data-settle]'); await p.waitForSelector('.v-sheet:not([hidden])');
    assert.deepEqual(await kept(), { ...SHOP, price: '1호 45,000원', tone: '네, 잡아 드릴게요' });
    await p.click('.top [data-go=paste]'); assert.equal(await p.inputValue('#pasted'), '', '다 옮긴 글은 치운다');
  });

  await t.test('책을 보며 적은 메모를 붙이면 줄을 읽고, 복사와 지우기가 듣는다', async t => {
    const { p } = await visit(t, {});
    await p.click('.top [data-go=paste]');
    assert.equal(await p.locator('[data-take]').isDisabled(), true);
    await p.fill('#pasted', '안녕하세요'); assert.match(await p.locator('#paste-read').innerText(), /채울 내용을 찾지 못했습니다/);
    await p.fill('#pasted', `우리 가게 정보\n가게 이름: ${SHOP.name}\n대표 상품: 제철 과일 1호\n쉬는 날: 일요일`);
    assert.match(await p.locator('#paste-read').innerText(), /^세 줄을 읽었습니다\. 이름, 파는 것, 운영 조건$/);
    await p.click('[data-take]'); await p.waitForSelector('.v-sheet:not([hidden])'); await clear(p, '한 장');
    await p.click('.tail [data-copy]');
    assert.match((await p.evaluate(() => navigator.clipboard.readText())).replace(/\r\n/g, '\n'), /^우리 가게 한 장 \(\d{4}-\d\d-\d\d\)\n\n이름: 연두지붕 케이크 공방\n파는 것: 제철 과일 1호\n운영 조건: 쉬는 날: 일요일\n$/);
    await p.click('[data-wipe]'); await p.click('[data-wipe-yes]');
    assert.equal(await p.locator('[data-start]').textContent(), '여섯 줄 적기');
    assert.equal(await p.evaluate(k => localStorage.getItem(k), KEY), null);
    await p.reload(); await p.waitForSelector('.cam.set', { state: 'attached' });
    assert.equal(await p.locator('[data-start]').textContent(), '여섯 줄 적기', '지운 뒤에는 다시 열어도 비어 있다');
  });

  await t.test('붙인 글에서 넣지 않은 글은 붙이는 자리에서 바로 알리고, 다음 화면에서 보고 옮겨 적게 한다', async t => {
    const memo = '상호 - 봄날꽃집\n메뉴 - 꽃다발\n가격 - 3만원\n영업시간 - 10시~20시\n전화 - 010-1234-5678\n인스타 - @bom\n블로그 - https://blog.example/bom\n담당 - 봄날지기';
    for (const [width, height] of [[1440, 900], [360, 640]]) {
      const { p } = await visit(t, { width, height });
      await p.click('.top [data-go=paste]'); await p.fill('#pasted', memo);
      assert.deepEqual((await p.locator('#paste-read>span').allInnerTexts()), ['네 줄을 읽었습니다. 이름, 파는 것, 값, 운영 조건', '남은 글 전화 - 010-1234-5678, 인스타 - @bom, 블로그 - https://blog.example/bom 외 1줄']);
      await clear(p, `${width} 붙이기`); await p.click('[data-take]'); await p.waitForSelector('.v-sheet:not([hidden])');
      assert.equal(await p.locator('.left p').innerText(), '전화 - 010-1234-5678\n인스타 - @bom\n블로그 - https://blog.example/bom\n담당 - 봄날지기'); await clear(p, `${width} 한 장`);
      assert.deepEqual(await p.evaluate(k => JSON.parse(localStorage.getItem(k)).sheet, KEY), { name: '봄날꽃집', goods: '꽃다발', price: '3만원', terms: '영업시간: 10시~20시' });
      await p.click('.top [data-go=paste]'); await p.fill('#pasted', '말투: 네, 됩니다'); assert.equal(await p.locator('#paste-read>span').count(), 1, '다 넣었으면 남은 글을 말하지 않는다');
      await p.click('[data-take]'); await p.waitForSelector('.v-sheet:not([hidden])'); assert.equal(await p.isVisible('.left'), false);
    }
  });

  await t.test('수업 활동지를 옮긴 글에서는 적은 답만 채우고, 어느 번호의 답인지 모르면 할 일을 알린다', async t => {
    const mine = { name: '봄날꽃집', price: '꽃다발 30,000원' }, printed = LINES.slice(0, 16).map((l, i) => [`${i + 1} ${l.label}`, l.ask, l.eg]);
    await Promise.all([[1440, 900], [390, 844], [360, 640]].map(async ([width, height]) => {
      const { p } = await visit(t, { width, height }), read = p.locator('#paste-read');
      await p.click('.top [data-go=paste]');
      for (const say of ['', '모든 칸이 비어 있습니다.']) { await p.fill('#pasted', [...printed.flatMap(rows => [...rows, '']), say].join('\n')); assert.match(await read.innerText(), /채울 내용을 찾지 못했습니다/, '아무것도 적지 않은 활동지'); }
      // 휴대폰의 글자 인식은 인쇄된 글을 먼저 적고 답을 뒤에 몰아 준다. 묻는 말 가운데서도 줄이 바뀌고 물음표는 빠지기도 한다
      for (const mark of ['?', '']) {
        await p.fill('#pasted', [...printed.flat().map(row => row.replace(' 가게 ', ' 가게\n').replace('?', mark)), ...Object.values(mine)].join('\n'));
        assert.match(await read.innerText(), /번호대로 옮겨 줘/);
      }
      assert.equal(await p.locator('[data-take]').isDisabled(), true); await clear(p, `${width} 모르는 활동지 글`);
      await p.fill('#pasted', printed.flatMap((rows, i) => [...rows, mine[LINES[i].id] ?? '(빈칸)', '']).join('\n'));
      assert.deepEqual(await p.locator('#paste-read>span').allInnerTexts(), ['두 줄을 읽었습니다. 이름, 값']); await clear(p, `${width} 활동지 글`);
      await p.click('[data-take]'); await p.waitForSelector('.v-sheet:not([hidden])'); assert.equal(await p.isVisible('.left'), false);
      assert.deepEqual(await p.evaluate(k => JSON.parse(localStorage.getItem(k)).sheet, KEY), mine);
    }));
  });

  await t.test('업무실의 빈 칸을 한 장으로 채우고, 다르게 적힌 칸은 고르게 한다', async t => {
    const sheet = JSON.stringify(JSON.stringify({ v: 1, sheet: SHOP, at: 1 }));
    const { p } = await visit(t, { width: 1440, init: `if (!localStorage.getItem(${JSON.stringify(KEY)})) localStorage.setItem(${JSON.stringify(KEY)}, ${sheet})` });
    await p.goto(`${origin}/ai/owners/desk/#profile`);
    await p.click('#btn-storage'); await p.click('#btn-confirm-ok');
    assert.equal(await p.inputValue('#prof-shop'), SHOP.name);
    assert.equal(await p.inputValue('#prof-hours'), '화요일부터 토요일 12시에서 19시');
    assert.equal(await p.inputValue('#prof-rules'), '이틀 전 저녁 6시 마감');
    assert.doesNotMatch(await p.evaluate(() => localStorage.getItem('synk_owners_desk_v1') || ''), /연두지붕/, '저장은 사장님이 누른다');
    await p.fill('#prof-price', '도시락 21,000원'); await p.click('#prof-save');
    assert.equal(await p.isVisible('#prof-sheet'), false);
    await p.reload(); await p.waitForSelector('[data-from-sheet]');
    assert.deepEqual(await p.locator('[data-from-sheet]').evaluateAll(a => a.map(b => b.dataset.fromSheet)), ['price']);
    assert.equal(await p.inputValue('#prof-price'), '도시락 21,000원', '저장해 둔 글은 그대로다');
    await p.click('[data-from-sheet=price]');
    assert.equal(await p.inputValue('#prof-price'), SHOP.price);
    assert.equal(await p.isVisible('#prof-sheet'), false);
    assert.equal(await p.isVisible('#prof-sheet-get'), false, '가져올 것이 없으면 단추도 없다');
    await p.click('#prof-save');
    await p.click('#prof-sample'); assert.notEqual(await p.inputValue('#prof-shop'), SHOP.name); assert.equal(await p.isVisible('#prof-out'), true);
    await p.click('#prof-sheet-get');
    assert.equal(await p.inputValue('#prof-shop'), SHOP.name); assert.equal(await p.isVisible('#prof-out'), false, '예시로 만든 결과를 내 가게의 것처럼 남기지 않는다');
    assert.equal(await p.isVisible('#prof-sheet-get'), false);
    await p.click('#prof-clear'); await p.click('#prof-sheet-get');
    assert.equal(await p.inputValue('#prof-shop'), SHOP.name, '비운 뒤에도 다시 가져온다');
    await p.fill('#prof-price', '도시락 20,000원'); await p.click('#prof-sheet-get');
    assert.deepEqual(await p.locator('[data-from-sheet]').evaluateAll(a => a.map(b => b.dataset.fromSheet)), ['price'], '고쳐 적은 뒤에도 한 장과 견줄 수 있다');
  });

  await t.test('업무실에 저장한 글로 시작한 한 장은 업무실로 돌아와도 다른 글이라고 하지 않는다', async t => {
    const profile = { shop: '봄날 꽃방', industry: '꽃집', hours: '11시부터 19시', region: '성수역 1번 출구', rules: '당일 수령은 세 시간 전 예약, 명절 당일 휴무', service: '꽃다발', price: '', tone: '' };
    const { p } = await visit(t, { init: `if (!localStorage.getItem('synk_owners_desk_v1')) localStorage.setItem('synk_owners_desk_v1', ${JSON.stringify(JSON.stringify({ v: 1, rev: 1, state: { profile } }))})` });
    assert.equal(await p.locator('[data-start]').textContent(), '이어서 적기');
    await p.click('.start .fire'); await p.waitForSelector('.v-ask:not([hidden])'); await p.fill('#answer', '꽃다발 45,000원'); await p.click('[data-next]');
    await p.waitForFunction(k => localStorage.getItem(k), KEY);
    await p.goto(`${origin}/ai/owners/desk/#profile`); await p.waitForSelector('#prof-shop');
    assert.equal(await p.inputValue('#prof-price'), '꽃다발 45,000원', '한 장에서 새로 적은 값만 채운다');
    assert.deepEqual([await p.inputValue('#prof-hours'), await p.inputValue('#prof-region'), await p.inputValue('#prof-rules')], [profile.hours, profile.region, profile.rules]);
    assert.equal(await p.locator('[data-from-sheet]').count(), 0);
    // 한 장을 모두 지우면 업무실의 글은 남는다고 알리고, 다시 열어도 업무실의 글로 저절로 채우지 않는다
    await p.goto(`${origin}/ai/owners/sheet/`); await p.waitForSelector('.cam.set', { state: 'attached' });
    await p.click('.start .fire'); await p.waitForSelector('.v-ask:not([hidden])'); await p.click('.top [data-go=sheet]');
    await p.click('[data-wipe]'); assert.match(await p.locator('.wipe p').innerText(), /업무실/); await clear(p, '지우기'); await p.click('[data-wipe-yes]');
    for (let i = 0; i < 2; i++) { assert.equal(await p.locator('[data-start]').textContent(), '여섯 줄 적기'); await p.reload(); await p.waitForSelector('.cam.set', { state: 'attached' }); }
    assert.match(await p.evaluate(() => localStorage.getItem('synk_owners_desk_v1')), /봄날 꽃방/);
  });

  await t.test('브라우저의 뒤로는 앞 물음으로 돌아간다', async t => {
    const { p } = await visit(t, { width: 1440 });
    await p.fill('#first-name', SHOP.name); await p.press('#first-name', 'Enter'); await answer(p, 'goods'); await answer(p, 'price');
    await p.goBack(); assert.equal(await p.inputValue('#answer'), SHOP.price);
    await p.click('.v-ask [data-back]'); assert.equal(await p.inputValue('#answer'), SHOP.goods);
    await p.goBack(); await p.waitForSelector('.v-open:not([hidden])');
    assert.equal(await p.inputValue('#first-name'), SHOP.name);
  });

  await t.test('단추를 두 번 눌러도 한 걸음만 간다: 물음을 건너뛰지 않고, 동의 칸이 저절로 눌리지 않는다', async t => {
    await Promise.all([[390, 844], [360, 640], [1440, 900]].map(async ([width, height]) => {
      const { p } = await visit(t, { width, height }), at = `${width}x${height}`, seen = sel => p.locator(sel).isVisible();
      const twice = async sel => {
        await p.waitForTimeout(620); await p.locator(sel).scrollIntoViewIfNeeded(); // 앞에서 누른 것과 따로
        const b = await p.locator(sel).boundingBox(), x = b.x + b.width / 2, y = b.y + b.height / 2;
        await p.mouse.click(x, y); await p.waitForTimeout(200); await p.mouse.click(x, y); await p.waitForTimeout(100);
      };
      const nth = () => p.locator('[data-nth]').innerText();
      await twice('.start .fire'); assert.equal(await nth(), '첫째 줄', at);
      await p.fill('#answer', SHOP.name);
      if (width < 900) await twice('[data-next]'); else { await p.press('#answer', 'Enter'); await p.waitForTimeout(150); await p.press('#answer', 'Enter'); }
      assert.deepEqual([await nth(), await p.locator('#ask-err').innerText()], ['둘째 줄', ''], `${at} 다음 물음이 오류와 함께 뜨지 않는다`);
      assert.equal(await p.evaluate(() => document.activeElement.id), 'answer', '둘째 누름이 적을 칸의 자판을 거두지 않는다');
      await p.fill('#answer', SHOP.goods); await twice('[data-next]'); assert.equal(await nth(), '셋째 줄', `${at} 가격 물음을 건너뛰지 않는다`);
      for (const id of ['price', 'terms', 'worry']) await answer(p, id);
      await p.fill('#answer', SHOP.why); await twice('[data-next]');
      assert.deepEqual([await seen('.v-send'), await p.locator('#agree').isChecked(), await p.locator('#send-err').innerText()], [true, false, ''], `${at} 동의는 직접 누른 때만 된다`);
      await p.click('.top [data-go=sheet]'); await p.click('.top [data-go=paste]'); await p.fill('#pasted', '값: 1호 45,000원\n파는 것: 쿠키');
      await twice('[data-take]');
      assert.deepEqual([await seen('.v-clash'), await p.locator('.pair input:checked').evaluateAll(all => all.map(e => e.value))], [true, ['mine', 'mine']], `${at} 고르는 화면을 지나치거나 저절로 고르지 않는다`);
      await twice('[data-settle]'); assert.ok(await seen('.v-sheet'), `${at} 채운 한 장을 보고 간다`);
      await twice('[data-wipe]'); assert.ok(await seen('.wipe'), `${at} 지울지 묻는 말이 남는다`);
      await p.waitForTimeout(620); await p.click('[data-wipe-no]'); assert.equal(await seen('.wipe'), false, `${at} 따로 누르면 그대로 듣는다`);
    }));
  });

});
