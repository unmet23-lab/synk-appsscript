// 「내 가게」 맡기기 구역과 오늘 목록 줄(renderer/solio-hand-model.mjs). 3단계 설계 10장. 자료는 모두 합성이다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { HAND_TEXT, BRIEF_FIELDS, briefFrom, handSection, handInput, handAskText, handFail, endParts, handTodayRows, allHandStrings, HAND_KINDS } from '../renderer/solio-hand-model.mjs';

const now = Date.parse('2026-12-19T10:00:00+09:00');
const ID1 = 'a'.repeat(32), ID2 = 'b'.repeat(32), ID3 = 'c'.repeat(32);
const KINDS = [{ kind: 's15', n: 2900, days: 10, fixes: 2, gets: '15초 세로 영상 한 편' }, { kind: 'photo', n: 1000, days: 3, fixes: 2, gets: '제품을 든 사진 5장' }];
const QUOTE = { n: 2900, days: 10, gets: '15초 세로 영상 한 편', fixes: 2, say: '', until: '2026-12-25', round: 1 };
const HOLD = { n: 2900, d: 0, due: '2026-12-29', reclaim: '2027-01-02' };
const order = (changes = {}) => ({ id: ID1, kind: 's15', state: 'quoted', rev: 2, brief: null, asked: '2026-12-18', quote: QUOTE, offer: { n: 2900, d: 0, due: '2026-12-29' },
  hold: null, made: null, trouble: null, fixesLeft: 2, end: null, ...changes });
const held = (changes = {}) => order({ state: 'held', rev: 3, offer: null, hold: HOLD, ...changes });
const made = (changes = {}) => held({ state: 'made', rev: 4, made: { link: 'https://drive.google.com/file/d/x/view', say: '', at: '2026-12-19', auto: '2026-12-26', round: 1 }, ...changes });
const ended = (end, changes = {}) => order({ id: ID3, state: end.how === 'withdraw' || end.how === 'decline' ? 'stopped' : 'done', offer: null, end: { how: 'owner', used: 0, back: 0, gone: 0, frozen: 0, say: '', at: '2026-12-18', ...end }, ...changes });
const hand = (changes = {}) => ({ open: true, today: '2026-12-19', bought: 3000, asksLeft: 5, ever: !!changes.orders?.length, kinds: KINDS, orders: [], ...changes });
const DOC = {
  identity: { brandName: '달빛 베이커리', oneLiner: '동네 빵집 [확인 필요]', industry: '제과점' },
  essence: { products: ['식빵', '소금빵 [확인 필요]', '[확인 필요]'] },
  audience: { targetCustomers: '근처 직장인', channels: '인스타그램\n네이버 플레이스' },
  taste: { brandMood: '따뜻하게', avoidStyle: '과한 할인 느낌', avoidColors: ['형광 초록'] },
};
const READY = briefFrom({ state: 'ready', doc: DOC });
const enc = new TextEncoder();
const sec = (h, ui = {}, brief = READY) => handSection(h, brief, { read: 'ok', ...ui }, now);
const open = (h, ui = {}, brief = READY) => sec(h, { open: true, ...ui }, brief);
const rowOf = (s, k) => s.card.rows.find(r => r.k === k);
const argsOf = r => (r?.acts || []).map(a => a.arg);

test('요청서는 AI 없이 내 가게 정보의 여덟 칸에서 옮기고, 확인 필요 표시를 걷고 한 줄로 고른다', () => {
  assert.equal(READY.state, 'ready');
  assert.deepEqual(READY.brief, { name: '달빛 베이커리', line: '동네 빵집', field: '제과점', goods: '식빵, 소금빵', guests: '근처 직장인', where: '인스타그램 네이버 플레이스',
    mood: '따뜻하게', avoid: '과한 할인 느낌, 형광 초록' });
  assert.deepEqual(READY.rows.map(r => [r.label, ...r.fixes.map(x => x.path)]), [['가게 이름', 'identity.brandName'], ['한 줄 소개', 'identity.oneLiner'], ['업종', 'identity.industry'],
    ['상품', 'essence.products'], ['손님', 'audience.targetCustomers'], ['쓸 곳', 'audience.channels'], ['분위기', 'taste.brandMood'], ['피할 것', 'taste.avoidStyle', 'taste.avoidColors']]);
  // 피할 것은 두 칸에서 온다. 글이 든 칸을 열고, 둘 다 들었으면 칸마다 하나씩 세우며, 둘 다 비었으면 첫 칸을 연다
  const avoid = taste => briefFrom({ state: 'ready', doc: { ...DOC, taste } }).rows.at(-1);
  assert.deepEqual(avoid({ avoidStyle: '과한 할인 느낌', avoidColors: ['빨간색'] }).fixes, [{ label: '느낌 고치기', path: 'taste.avoidStyle' }, { label: '색 고치기', path: 'taste.avoidColors' }]);
  assert.deepEqual([avoid({ avoidStyle: '[확인 필요]', avoidColors: ['빨간색'] }).text, avoid({ avoidStyle: '[확인 필요]', avoidColors: ['빨간색'] }).fixes], ['빨간색', [{ label: '고치기', path: 'taste.avoidColors' }]]);
  assert.deepEqual(avoid({ avoidStyle: '과한 할인 느낌' }).fixes, [{ label: '고치기', path: 'taste.avoidStyle' }]);
  assert.deepEqual([avoid({}).text, avoid({}).fixes], ['', [{ label: '고치기', path: 'taste.avoidStyle' }]]);
  assert.deepEqual(Object.keys(READY.brief), BRIEF_FIELDS.map(f => f.k));
  // 보이지 않는 글자는 걷고, 칸마다 300자에서 자르되 글자 하나를 반으로 가르지 않는다
  const one = doc => briefFrom({ state: 'ready', doc: { ...DOC, identity: { ...DOC.identity, ...doc } } }).brief.line;
  assert.equal(one({ oneLiner: '동네\u200b빵집\u0007  [확인 필요]  ' }), '동네빵집');
  assert.equal(one({ oneLiner: '가'.repeat(310) }).length, 300);
  assert.equal(one({ oneLiner: 'a'.repeat(299) + '😀' }), 'a'.repeat(299));
  // 모두 합쳐 4KB를 넘으면 가게 이름은 두고 나머지 칸을 고르게 깎는다
  const big = Object.fromEntries(Object.keys(DOC).map(s => [s, Object.fromEntries(Object.keys(DOC[s]).map(k => [k, '가'.repeat(300)]))]));
  const fit = briefFrom({ state: 'ready', doc: big }).brief;
  assert.ok(enc.encode(JSON.stringify(fit)).length <= 4096);
  assert.equal(fit.name, '가'.repeat(300));
  const others = Object.keys(fit).filter(k => k !== 'name').map(k => fit[k].length);
  assert.ok(Math.min(...others) > 0 && Math.max(...others) - Math.min(...others) <= 1, others.join());
  // 가게 이름이 없으면 요청서를 쓰지 않는다. 정보를 읽는 중이거나 읽지 못했으면 그렇다고만 한다
  assert.equal(briefFrom({ state: 'ready', doc: { ...DOC, identity: { brandName: '[확인 필요]' } } }).state, 'missing');
  assert.equal(briefFrom({ state: 'ready', doc: null }).state, 'missing');
  assert.equal(briefFrom({ state: 'loading' }).state, 'wait');
  assert.equal(briefFrom({ state: 'failed' }).state, 'fail');
});

test('맡긴 일이 없으면 종류마다 한 줄과 견적 받기, 그 아래 요청서 여덟 칸과 칸마다 고치기가 선다', () => {
  const folded = sec(hand());
  assert.equal(folded.say, HAND_TEXT.intro);
  assert.deepEqual(folded.act, { label: '맡기기 보기', arg: 'hand:open', name: '맡기기 보기' });
  assert.deepEqual(folded.rows.map(r => [r.label, r.text]), [
    ['15초 광고', '15초 세로 영상 한 편, 수정 2번. 보통 2,900크레딧이고 맡긴 날부터 10일 안에 드립니다.'],
    ['제품 사진', '제품을 든 사진 5장, 수정 2번. 보통 1,000크레딧이고 맡긴 날부터 3일 안에 드립니다.'],
  ]);
  assert.equal(folded.card, null);
  const s = open(hand());
  assert.equal(s.act.arg, 'hand:fold');
  assert.equal(rowOf(s, 's15').text, 'PULSE 모델이 나오는 15초 광고. 15초 세로 영상 한 편, 수정 2번. 보통 2,900크레딧이고 맡긴 날부터 10일 안에 드립니다.');
  assert.equal(rowOf(s, 'photo').text, 'PULSE 모델이 제품을 든 사진 5장, 수정 2번. 보통 1,000크레딧이고 맡긴 날부터 3일 안에 드립니다.', '상품 이름이 받으실 것으로 끝나면 같은 말을 두 번 쓰지 않는다');
  assert.deepEqual(argsOf(rowOf(s, 's15')), ['hand:ask:s15']);
  assert.deepEqual(argsOf(rowOf(s, 'photo')), ['hand:ask:photo']);
  assert.equal(rowOf(s, 'brief').text, HAND_TEXT.briefFrom);
  assert.deepEqual(s.card.rows.filter(r => r.k.startsWith('brief:')).map(r => [r.label, r.text, r.acts.map(a => [a.label, a.arg, a.lnk])]),
    READY.rows.map(r => [r.label, r.text, r.fixes.map(x => [x.label, 'hand:field:' + x.path, true])]));
  // 빈 칸은 「아직 적지 않았습니다」로 흐리게 선다
  const thin = briefFrom({ state: 'ready', doc: { identity: { brandName: '달빛' } } });
  assert.deepEqual([rowOf(open(hand(), {}, thin), 'brief:mood').text, rowOf(open(hand(), {}, thin), 'brief:mood').dim], ['아직 적지 않았습니다.', true]);
  // 오늘 보낼 수 있는 의뢰를 다 썼으면 견적 받기가 없다
  const full = open(hand({ asksLeft: 0 }));
  assert.ok(rowOf(full, 's15').text.endsWith(HAND_TEXT.dayFull));
  assert.deepEqual(argsOf(rowOf(full, 's15')), []);
});

test('가게 이름이 없으면 요청서 없이 안내와 고치기만 서고, 정보를 읽는 동안에는 기다린다고만 한다', () => {
  const missing = briefFrom({ state: 'ready', doc: { identity: {} } });
  const folded = sec(hand(), {}, missing);
  assert.equal(folded.say, '', '요청서를 써 두지 못했으면 「써 두었습니다」라고 하지 않는다');
  assert.deepEqual(folded.rows, [{ k: 'brief', label: '요청서', text: HAND_TEXT.noName, go: { label: '고치기', arg: 'hand:field:identity.brandName', name: '요청서 고치기' } }]);
  const s = open(hand(), {}, missing);
  assert.deepEqual(s.card.rows.map(r => [r.k, r.text, argsOf(r)]), [['brief', '내 가게 정보에 가게 이름을 적으면 요청서를 써 둡니다.', ['hand:field:identity.brandName']]]);
  assert.deepEqual(open(hand(), {}, briefFrom({ state: 'loading' })).card.rows.map(r => [r.text, r.dim]), [[HAND_TEXT.briefWait, true]]);
  assert.deepEqual(open(hand(), {}, briefFrom({ state: 'failed' })).card.rows.map(r => r.text), [HAND_TEXT.briefFail]);
});

test('견적이 오면 받으실 것과 받을 날, 맡아 둘 크레딧과 할인, 모자란 수를 그대로 보이고, 단추는 맡기기(모자라면 충전하기)와 견적 거절이다', () => {
  const folded = sec(hand({ orders: [order()] }));
  assert.equal(folded.rows[0].text, '견적이 왔습니다. 12월 25일까지 맡길 수 있습니다.');
  const s = open(hand({ orders: [order()] }));
  assert.equal(rowOf(s, 's15').text, '견적이 왔습니다. 2,900크레딧에 15초 세로 영상 한 편, 수정 2번입니다. 결과물은 맡긴 날부터 10일 안에 드리고, 오늘 맡기면 12월 29일까지입니다. 맡기면 충전한 크레딧 3,000개 가운데 2,900개를 맡아 둡니다. 12월 25일까지 맡길 수 있습니다.');
  assert.deepEqual(rowOf(s, 's15').acts, [{ label: '2,900크레딧으로 맡기기', arg: 'hand:take:' + ID1 }, { label: '견적 거절', arg: 'hand:refuse:' + ID1 }]);
  assert.deepEqual(argsOf(rowOf(s, 'photo')), ['hand:ask:photo'], '다른 종류는 따로 보낼 수 있다');
  const off = open(hand({ orders: [order({ quote: { ...QUOTE, say: '배경은 매장 안으로 찍겠습니다' }, offer: { n: 2610, d: 290, due: '2026-12-29' } })] }));
  assert.equal(rowOf(off, 's15').text, '견적이 왔습니다. 2,900크레딧에 15초 세로 영상 한 편, 수정 2번입니다. 배경은 매장 안으로 찍겠습니다. 결과물은 맡긴 날부터 10일 안에 드리고, 오늘 맡기면 12월 29일까지입니다. 맡기면 울트라 할인 290크레딧을 빼고, 충전한 크레딧 3,000개 가운데 2,610개를 맡아 둡니다. 12월 25일까지 맡길 수 있습니다.');
  assert.equal(rowOf(off, 's15').acts[0].label, '2,610크레딧으로 맡기기');
  const short = open(hand({ bought: 1000, orders: [order()] }));
  assert.equal(rowOf(short, 's15').text, '견적이 왔습니다. 2,900크레딧에 15초 세로 영상 한 편, 수정 2번입니다. 결과물은 맡긴 날부터 10일 안에 드리고, 오늘 맡기면 12월 29일까지입니다. 맡기려면 충전한 크레딧 2,900개가 필요합니다. 지금 충전한 크레딧은 1,000개라 1,900개 모자랍니다. 12월 25일까지 맡길 수 있습니다.', '모자라도 충전하기 전에 받을 날을 본다');
  assert.deepEqual(rowOf(short, 's15').acts, [{ label: '충전하기', arg: 'hand:charge' }, { label: '견적 거절', arg: 'hand:refuse:' + ID1 }]);
  // 판매가 닫히면 이미 맡긴 사람의 일만 남는다. 새로 맡기기와 새 요청서는 없고 견적 거절은 된다
  const closed = open(hand({ open: false, orders: [order()] }));
  assert.equal(rowOf(closed, 's15').text, '견적이 왔습니다. 2,900크레딧에 15초 세로 영상 한 편, 수정 2번입니다. 지금은 새로 맡길 수 없습니다.', '맡길 수 없는 동안에는 맡길 수 있는 기한도 받을 날도 말하지 않는다');
  assert.equal(sec(hand({ open: false, orders: [order()] })).rows[0].text, '견적이 왔습니다. 지금은 새로 맡길 수 없습니다.');
  assert.deepEqual(argsOf(rowOf(closed, 's15')), ['hand:refuse:' + ID1]);
  assert.deepEqual(closed.card.rows.map(r => r.k), ['s15']);
  assert.equal(closed.say, '');
  // 서버가 맡기기 값을 싣지 않은 견적(값 짝이 어긋난 때)에도 깨지지 않고 맡기기 단추만 걷는다. 맡길 수 있다고도 하지 않는다
  const odd = rowOf(open(hand({ orders: [order({ offer: null })] })), 's15');
  assert.deepEqual([argsOf(odd), odd.text], [['hand:refuse:' + ID1], '견적이 왔습니다. 2,900크레딧에 15초 세로 영상 한 편, 수정 2번입니다. 결과물은 맡긴 날부터 10일 안에 드립니다.']);
});

test('맡긴 뒤에는 만드는 중, 받을 날 지남과 거두기, 결과물과 확인, 문제 알림, 결제 확인 중의 글과 단추가 선다', () => {
  assert.deepEqual([rowOf(open(hand({ orders: [held()] })), 's15').text, argsOf(rowOf(open(hand({ orders: [held()] })), 's15'))], ['SYNK가 만드는 중입니다. 12월 29일까지 드립니다.', []]);
  const late = open(hand({ orders: [held({ hold: { ...HOLD, due: '2026-12-17', reclaim: '2026-12-21' } })] }));
  assert.deepEqual([rowOf(late, 's15').text, argsOf(rowOf(late, 's15'))], ['받을 날이 지났습니다. 12월 21일부터 맡긴 크레딧을 거둘 수 있습니다.', []]);
  const due = open(hand({ orders: [held({ hold: { ...HOLD, due: '2026-12-15', reclaim: '2026-12-19' } })] }));
  assert.deepEqual([rowOf(due, 's15').text, argsOf(rowOf(due, 's15'))], ['받을 날이 지났습니다. 맡긴 크레딧 2,900개를 거둘 수 있습니다.', ['hand:reclaim:' + ID1]]);
  const m = open(hand({ orders: [made({ made: { ...made().made, say: '두 가지 길이로 넣었습니다' } })] }));
  assert.equal(rowOf(m, 's15').text, '결과물이 왔습니다. 따로 누르지 않으면 12월 26일에 확인한 것으로 봅니다. 두 가지 길이로 넣었습니다.');
  assert.deepEqual(rowOf(m, 's15').acts.map(a => a.label), ['결과물 열기', '확인했습니다', '문제 알리기']);
  assert.deepEqual(argsOf(rowOf(m, 's15')), ['hand:link:' + ID1, 'hand:done:' + ID1, 'hand:trouble:' + ID1]);
  assert.equal(sec(hand({ orders: [made()] })).rows[0].text, '결과물이 왔습니다. 따로 누르지 않으면 12월 26일에 확인한 것으로 봅니다.');
  assert.ok(rowOf(open(hand({ orders: [made({ fixesLeft: 0 })] })), 's15').text.endsWith('약속한 수정 2번을 모두 썼습니다.'));
  // 정해 둔 곳이 아니어서 본체가 비운 주소는 열기 단추를 세우지 않는다
  assert.deepEqual(argsOf(rowOf(open(hand({ orders: [made({ made: { ...made().made, link: '' } })] })), 's15')), ['hand:done:' + ID1, 'hand:trouble:' + ID1]);
  const tr = open(hand({ orders: [made({ state: 'trouble', trouble: { why: 'fix', at: '2026-12-19' } })] }));
  assert.deepEqual([rowOf(tr, 's15').text, argsOf(rowOf(tr, 's15'))], ['수정을 요청했습니다. 수정할 항목과 원하는 내용은 앱 내 ‘문의’로 따로 남겨 주세요. SYNK가 살펴보고 다시 넘기거나 크레딧을 돌려드립니다.', ['hand:link:' + ID1, 'hand:done:' + ID1]]);
  const ck = open(hand({ orders: [made({ state: 'check' })] }));
  assert.deepEqual([rowOf(ck, 's15').text, argsOf(rowOf(ck, 's15'))], ['결제를 확인한 뒤 마무리합니다.', ['hand:link:' + ID1]]);
});

test('끝난 일의 글은 끝의 실제 수(넘어간 수, 돌려준 수, 결제가 취소된 수, 묶인 수)로만 쓴다', () => {
  const e = (end) => endParts(ended(end), now);
  assert.deepEqual(e({ how: 'decline', say: '이번 달은 영상 의뢰가 많아 맡기 어렵습니다' }), ['SYNK가 이 의뢰를 맡지 않기로 했습니다', '이번 달은 영상 의뢰가 많아 맡기 어렵습니다']);
  assert.deepEqual(e({ how: 'force' }), ['SYNK가 이 일을 닫았습니다', '궁금한 점은 문의해 주세요.']);
  assert.deepEqual(e({ how: 'cancel', back: 2900 }), ['맡긴 크레딧 2,900개를 모두 돌려드렸습니다']);
  assert.deepEqual(e({ how: 'cancel', back: 2000, gone: 900 }), ['맡긴 크레딧 2,900개 가운데 2,000개를 돌려드렸습니다', '결제가 취소된 900개는 크레딧으로 돌아오지 않습니다', '환불은 결제한 곳에서 확인해 주세요']);
  assert.deepEqual(e({ how: 'late-auto', gone: 2900 }), ['결제가 취소된 2,900개는 크레딧으로 돌아오지 않습니다', '환불은 결제한 곳에서 확인해 주세요']);
  assert.deepEqual(e({ how: 'cancel', used: 1000, back: 1900 }), ['1,000개는 SYNK로 넘어가고 1,900개를 돌려드렸습니다']);
  // 일부만 넘어가고 나머지가 모두 결제가 취소된 몫이어도, 넘어간 수와 돌아오지 않는 수를 둘 다 적는다
  const part = ['맡긴 크레딧 2,000개가 SYNK로 넘어갔습니다', '결제가 취소된 900개는 크레딧으로 돌아오지 않습니다', '환불은 결제한 곳에서 확인해 주세요'];
  assert.deepEqual(e({ how: 'cancel', used: 2000, gone: 900 }), part);
  assert.deepEqual(e({ how: 'staff', used: 2000, gone: 900 }), ['SYNK가 마무리했습니다', ...part]);
  assert.deepEqual(e({ how: 'owner', used: 2000, gone: 900 }), ['확인하고 마쳤습니다', ...part]);
  assert.deepEqual(e({ how: 'cancel', used: 1000, back: 1000, gone: 900 }), ['1,000개는 SYNK로 넘어가고 1,000개를 돌려드렸습니다', ...part.slice(1)]);
  assert.deepEqual(e({ how: 'late', back: 2900, frozen: 900 }), ['맡긴 크레딧 2,900개를 모두 돌려드렸습니다', '900개는 결제를 확인한 뒤 쓸 수 있습니다']);
  assert.deepEqual(e({ how: 'auto', used: 2900, at: '2026-12-26' }), ['12월 26일에 확인한 것으로 보고 마쳤습니다']);
  assert.deepEqual(e({ how: 'staff', used: 2900 }), ['SYNK가 마무리했습니다', '맡긴 크레딧 2,900개가 SYNK로 넘어갔습니다']);
  assert.deepEqual(e({ how: 'owner', used: 2900 }), ['확인하고 마쳤습니다']);
  assert.deepEqual(e({ how: 'withdraw' }), ['의뢰를 거두었습니다']);
  assert.deepEqual(e({ how: 'quote-old' }), ['견적 기한이 지나 의뢰가 닫혔습니다']);
  assert.deepEqual(e({ how: '' }), ['이 일은 닫혔습니다'], '서버가 새로 더한 끝 모양도 글이 비지 않는다');
  assert.deepEqual(e({ how: '', used: 2900 }), ['맡긴 크레딧 2,900개가 SYNK로 넘어갔습니다']);
  // 구역에는 최근 90일의 끝난 일이 끝난 날과 함께 흐리게 선다. 열 개가 넘으면 그 전에 끝난 일은 보이지 않는다고 말한다(서버도 최근 것부터 정해진 수만 실어 남은 수를 세지 않는다)
  const many = Array.from({ length: 12 }, (_, i) => ended({ how: 'cancel', back: 1000 }, { id: String(i).padStart(32, '0'), kind: 'photo' }));
  const s = open(hand({ orders: many }));
  const ends = s.card.rows.filter(r => r.k.startsWith('end:'));
  assert.equal(ends.length, 10);
  assert.deepEqual([ends[0].label, ends[0].text, ends[0].dim], ['12월 18일', '제품 사진, 맡긴 크레딧 1,000개를 모두 돌려드렸습니다.', true]);
  assert.equal(rowOf(s, 'more').text, '그 전에 끝난 일은 여기에 보이지 않습니다.');
  assert.equal(rowOf(open(hand({ orders: many.slice(0, 10) })), 'more'), undefined);
  // 끝난 일은 새로 보낼 종류 바로 아래, 요청서 칸들 위에 선다(확인하거나 거둔 자리 바로 아래에 결과 글이 보이게)
  assert.deepEqual(s.card.rows.map(r => r.k.split(':')[0]).filter((k, i, a) => k !== a[i - 1]), ['s15', 'photo', 'end', 'more', 'brief']);
  // 판매가 닫힌 계정은 끝난 일만으로 구역이 서고, 맡긴 일도 끝난 일도 없으면 구역이 없다
  assert.deepEqual(sec(hand({ open: false, orders: [ended({ how: 'staff', used: 2900 })] })).rows.map(r => r.text), ['15초 광고, SYNK가 마무리했습니다. 맡긴 크레딧 2,900개가 SYNK로 넘어갔습니다.']);
  assert.equal(sec(hand({ open: false })), null);
  assert.equal(sec(null), null);
  assert.deepEqual(handSection(null, READY, { open: true, fail: handFail('LOGIN') }, now).card.fail, 'SYNK 계정으로 로그인한 뒤 다시 눌러 주세요.');
});

test('보낼 값은 서버가 보여 준 값 그대로이고, 지금 상태에서 할 수 없는 일은 보내지 않는다', () => {
  const h = hand({ orders: [order()] });
  assert.deepEqual(handInput('hand:ask:photo', h, READY, now), { op: 'ask', kind: 'photo', brief: READY.brief });
  assert.equal(handInput('hand:ask:s15', h, READY, now), null, '같은 종류의 열린 일이 있다');
  assert.equal(handInput('hand:ask:photo', hand({ asksLeft: 0 }), READY, now), null);
  assert.equal(handInput('hand:ask:photo', hand({ open: false }), READY, now), null);
  assert.equal(handInput('hand:ask:photo', hand(), briefFrom({ state: 'ready', doc: {} }), now), null);
  assert.equal(handInput('hand:ask:reel', hand(), READY, now), null);
  assert.deepEqual(handInput('hand:take:' + ID1, h, READY, now), { op: 'take', id: ID1, rev: 2, n: 2900, due: '2026-12-29' });
  assert.deepEqual(handInput('hand:take:' + ID1, hand({ orders: [order({ offer: { n: 2610, d: 290, due: '2026-12-30' } })] }), READY, now), { op: 'take', id: ID1, rev: 2, n: 2610, due: '2026-12-30' });
  assert.equal(handInput('hand:take:' + ID1, hand({ bought: 2899, orders: [order()] }), READY, now), null);
  assert.equal(handInput('hand:take:' + ID1, hand({ open: false, orders: [order()] }), READY, now), null);
  assert.deepEqual(handInput('hand:withdraw:' + ID1, h, READY, now), { op: 'withdraw', id: ID1, rev: 2 });
  assert.deepEqual(handInput('hand:refuse:' + ID1, hand({ open: false, orders: [order()] }), READY, now), { op: 'refuse', id: ID1, rev: 2 });
  assert.equal(handInput('hand:withdraw:' + ID1, hand({ orders: [held()] }), READY, now), null);
  assert.deepEqual(handInput('hand:done:' + ID1, hand({ orders: [made()] }), READY, now), { op: 'confirm', id: ID1, rev: 4 });
  assert.deepEqual(handInput('hand:trouble:' + ID1, hand({ orders: [made()] }), READY, now), { op: 'trouble', id: ID1, rev: 4 });
  assert.equal(handInput('hand:trouble:' + ID1, hand({ orders: [made({ state: 'trouble', trouble: { why: 'open', at: '2026-12-19' } })] }), READY, now), null);
  assert.equal(handInput('hand:reclaim:' + ID1, hand({ orders: [held()] }), READY, now), null, '받을 날이 사흘 지나기 전');
  assert.deepEqual(handInput('hand:reclaim:' + ID1, hand({ orders: [held({ hold: { ...HOLD, due: '2026-12-15', reclaim: '2026-12-19' } })] }), READY, now), { op: 'reclaim', id: ID1, rev: 3 });
  for (const bad of ['hand:take:' + ID2, 'hand:take', 'plan:take:' + ID1, 'hand:zap:' + ID1, null]) assert.equal(handInput(bad, h, READY, now), null, String(bad));
});

test('견적 받기, 맡기기, 확인, 거두기, 문제 알리기는 한 번 더 묻고, 맡기기 물음에는 잡을 수와 할인, 받을 날, 받을 것, 거두는 길이 다 들어 있다', () => {
  assert.equal(handAskText('hand:ask:s15', hand(), now), '내 가게 정보로 쓴 요청서를 SYNK에 보내고 PULSE 모델이 나오는 15초 광고 견적을 받습니다. 크레딧은 맡길 때만 씁니다.');
  assert.equal(handAskText('hand:take:' + ID1, hand({ orders: [order()] }), now),
    '충전한 크레딧 2,900개를 맡아 둡니다. SYNK가 12월 29일까지 만들어 드리고, 수정은 2번까지 받습니다. 받으실 것은 15초 세로 영상 한 편입니다. 맡긴 뒤 거두고 싶으면 문의로 SYNK에 알려 주세요. 받을 날이 사흘 지나도 결과물이 없으면 여기서 바로 거둘 수 있습니다.');
  assert.equal(handAskText('hand:take:' + ID1, hand({ orders: [order({ offer: { n: 2610, d: 290, due: '2026-12-30' } })] }), now).split('. ')[0],
    '견적 2,900크레딧에서 울트라 할인 290크레딧을 빼고, 충전한 크레딧 2,610개를 맡아 둡니다');
  assert.equal(handAskText('hand:done:' + ID1, hand({ orders: [made()] }), now), '15초 광고의 결과물을 확인했다고 SYNK에 알립니다. 맡아 둔 크레딧 2,900개가 SYNK로 넘어가고 이 일은 끝납니다.');
  assert.equal(handAskText('hand:reclaim:' + ID1, hand({ orders: [held()] }), now), '15초 광고에 맡긴 크레딧 2,900개를 거둡니다. 크레딧은 돌아오고 이 일은 닫힙니다.');
  assert.equal(handAskText('hand:trouble:' + ID1, hand({ orders: [made({ fixesLeft: 0 })] }), now),
    '15초 광고에 어떤 문제가 있는지 골라 주세요. 알리면 자동 확인이 멈추고, SYNK가 다시 넘기거나 크레딧을 돌려드립니다. 약속한 수정 2번을 모두 썼습니다.');
  // 같은 수를 맡긴 두 일이 함께 있어도 묻는 글로 어느 일인지 안다
  const P = 'b'.repeat(32), both = made => hand({ orders: [made(), made({ id: P, kind: 'photo' })] });
  for (const [op, h] of [['done', both(made)], ['trouble', both(made)], ['reclaim', both(held)]])
    assert.deepEqual([ID1, P].map(id => handAskText(`hand:${op}:${id}`, h, now).slice(0, 5)), ['15초 광', '제품 사진'], op);
  // 열 수 없는 주소로 온 결과물은 열 단추 대신 까닭과 할 일을 말한다
  const shut = open(hand({ orders: [made({ made: { ...made().made, link: '' } })] })).card.rows.find(r => r.k === 's15');
  assert.ok(shut.text.includes(HAND_TEXT.noLink), shut.text);
  assert.deepEqual(shut.acts.map(a => a.arg.split(':')[1]), ['done', 'trouble']);
  assert.equal(handAskText('hand:withdraw:' + ID1, hand({ orders: [order()] }), now), '', '의뢰 거두기는 묻지 않는다');
  // 묻는 자리: 묻는 글과 확인, 취소만. 문제 알리기는 무엇이 문제인지 고르고, 수정 횟수를 다 썼으면 고칠 곳은 고를 수 없다
  const ask = open(hand({ orders: [order()] }), { ask: 'hand:take:' + ID1, askText: '묻는 글' }).card.ask;
  assert.deepEqual(ask, { text: '묻는 글', arg: 'hand:take:' + ID1, busy: false, acts: [{ label: '확인', arg: 'hand:confirm', go: true }, { label: '취소', arg: 'hand:cancel', go: false }] });
  const pick = h => open(h, { ask: 'hand:trouble:' + ID1, askText: '묻는 글' }).card.ask.acts.map(a => a.arg);
  assert.deepEqual(pick(hand({ orders: [made()] })), ['hand:pick:diff', 'hand:pick:open', 'hand:pick:fix', 'hand:cancel']);
  assert.deepEqual(pick(hand({ orders: [made({ fixesLeft: 0 })] })), ['hand:pick:diff', 'hand:pick:open', 'hand:cancel']);
  // 지금 상태를 확인하지 못한 동안에는 묻지 않고, 내 가게 정보 고치기 말고는 단추를 세우지 않는다. 보내는 중이면 물을 때 본 글을 그대로 둔다
  const wait = open(hand({ orders: [order()] }), { read: 'wait', ask: 'hand:take:' + ID1, askText: '묻는 글' });
  assert.equal(wait.card.ask, null);
  assert.ok(wait.card.rows.every(r => (r.acts || []).every(a => a.arg.startsWith('hand:field:'))));
  assert.ok(wait.say.endsWith(HAND_TEXT.reading));
  assert.equal(open(hand({ orders: [order()] }), { read: 'wait', ask: 'hand:take:' + ID1, askText: '묻는 글', busy: true }).card.ask.busy, true);
  assert.equal(open(hand({ orders: [order()] }), { read: 'fail' }).card.fail, HAND_TEXT.readFail);
  // 펼치며 서버에 새로 묻는 동안에는 글과 단추가 그 자리에 있되 단추가 쉬고(busy), 까닭은 제목 옆에 적는다. 읽지 못했거나 아직 받은 것이 없으면 위의 규칙을 따른다
  const calm = open(hand({ orders: [order()] })), checking = open(hand({ orders: [order()] }), { check: true });
  assert.deepEqual([checking.card.busy, checking.note, checking.say], [true, HAND_TEXT.reading, calm.say]);
  assert.deepEqual(checking.card.rows, calm.card.rows);
  assert.deepEqual([calm.card.busy, calm.note], [false, '']);
  assert.equal(sec(hand({ orders: [order()] }), { check: true }).note, '', '접힌 구역은 쉴 단추가 없다');
  assert.deepEqual([open(hand(), { read: 'fail', check: true }).card.busy, open(hand(), { read: 'fail', check: true }).note], [false, '']);
});

test('오늘 목록에는 견적, 결과물(사흘 남으면 다시), 받을 날 지남, 결제 확인, 끝난 뒤 사흘, 권하는 줄 하나만 선다', () => {
  const rows = h => handTodayRows(h, READY, now);
  assert.deepEqual(rows(hand({ orders: [order()] })), [{ key: 'hand-quote-' + ID1, band: 'now', rank: 45, title: 'SYNK 견적이 왔습니다',
    line: 'PULSE 모델이 나오는 15초 광고, 2,900크레딧. 12월 25일까지 맡길 수 있습니다.', fp: ['hand-quote', ID1, 1, 'quote'] }]);
  const fresh = rows(hand({ orders: [made()] }))[0];
  assert.deepEqual([fresh.title, fresh.line, fresh.fp], ['맡긴 일의 결과물이 왔습니다', 'PULSE 모델이 나오는 15초 광고. 따로 누르지 않으면 12월 26일에 확인한 것으로 봅니다.', ['hand-made', ID1, 1, 'new']]);
  const soon = rows(hand({ orders: [made({ made: { ...made().made, auto: '2026-12-22' } })] }))[0];
  assert.deepEqual([soon.title, soon.line, soon.fp[3]], ['12월 22일에 확인한 것으로 봅니다', 'PULSE 모델이 나오는 15초 광고. 결과물을 보고 확인하거나 문제를 알려 주세요.', 'soon']);
  // 다시 넘긴 결과물은 차례가 바뀌어 넘겼던 줄도 다시 선다
  assert.notDeepEqual(rows(hand({ orders: [made({ made: { ...made().made, round: 2 } })] }))[0].fp, fresh.fp);
  const late = rows(hand({ orders: [held({ hold: { ...HOLD, due: '2026-12-17', reclaim: '2026-12-21' } })] }))[0];
  assert.deepEqual([late.key, late.band, late.title, late.line], ['hand-late-' + ID1, 'now', '받을 날이 지났습니다', 'PULSE 모델이 나오는 15초 광고. 12월 21일부터 맡긴 크레딧을 거둘 수 있습니다.']);
  assert.deepEqual(rows(hand({ orders: [held()] })), [], '받을 날 전에는 줄이 없다');
  assert.deepEqual(rows(hand({ orders: [made({ state: 'check' })] })).map(r => [r.band, r.title]), [['week', '결제를 확인한 뒤 마무리합니다']]);
  const end = rows(hand({ orders: [ended({ how: 'decline', say: '이번 달은 어렵습니다', at: '2026-12-17' })] }))[0];
  assert.deepEqual([end.band, end.title, end.line, end.fp], ['week', 'SYNK가 이 의뢰를 맡지 않기로 했습니다', 'PULSE 모델이 나오는 15초 광고. 이번 달은 어렵습니다.', ['hand-end', ID3, 0, 'decline']]);
  assert.deepEqual(rows(hand({ orders: [ended({ how: 'decline', at: '2026-12-16' })] })), [], '끝난 지 사흘이 지나면 줄이 없다');
  for (const how of ['owner', 'withdraw', 'refuse', 'late']) assert.deepEqual(rows(hand({ orders: [ended({ how, used: how === 'owner' ? 2900 : 0, back: how === 'late' ? 2900 : 0 })] })), [], how + ': 사장님이 누른 끝은 다시 알리지 않는다');
  assert.equal(rows(hand({ orders: [ended({ how: 'late-auto', back: 2900 })] }))[0].title, '맡긴 크레딧 2,900개를 모두 돌려드렸습니다', '기한이 지나 저절로 돌려준 끝은 알린다');
  // 권하는 줄: 판매가 열렸고, 쓸 수 있는 충전 크레딧이 가장 작은 의뢰만큼 있고, 맡긴 적이 없고, 요청서를 써 둘 수 있을 때 하나만
  assert.deepEqual(rows(hand()), [{ key: 'hand-offer', band: 'week', rank: 160, title: '충전한 크레딧으로 SYNK에 일을 맡길 수 있습니다', line: '요청서는 써 두었습니다.', fp: ['hand-offer'] }]);
  assert.deepEqual(rows(hand({ bought: 999 })), []);
  assert.deepEqual(rows(hand({ orders: [ended({ how: 'withdraw', at: '2026-11-01' })] })), []);
  assert.deepEqual(rows(hand({ ever: true })), [], '끝난 지 오래되어 목록에 없어도 맡긴 적이 있으면 권하지 않는다');
  assert.deepEqual(handTodayRows(hand(), briefFrom({ state: 'ready', doc: {} }), now), []);
  assert.deepEqual(rows(hand({ open: false, bought: 30000 })), []);
  assert.deepEqual(rows(hand({ open: false, orders: [order()] })).map(r => [r.key, r.line]), [['hand-quote-' + ID1, 'PULSE 모델이 나오는 15초 광고, 2,900크레딧. 지금은 새로 맡길 수 없습니다.']], '판매가 닫혀도 이미 맡긴 일의 줄은 서지만 맡길 수 있다고 하지 않는다');
  assert.deepEqual(rows(null), []);
});

test('화면 글에는 가운뎃점, 줄표와 내부 낱말이 없고, 실패 코드마다 크레딧이 움직였는지 헷갈리지 않는 글이 있다', () => {
  for (const s of allHandStrings()) {
    assert.doesNotMatch(s, /[\xb7\u2014\u2013]/, s);
    assert.doesNotMatch(s, /원가|남는 돈|마진|rid|rev|op\b/i, s);
  }
  assert.deepEqual(HAND_KINDS, ['s15', 'photo']);
  assert.equal(handFail('SHORT', 400), '충전한 크레딧이 400개 모자랍니다. 충전한 뒤 다시 맡겨 주세요.');
  assert.equal(handFail('SHORT'), '충전한 크레딧이 모자랍니다. 충전한 뒤 다시 맡겨 주세요.');
  assert.equal(handFail('SHORT_N'), handFail('WHATEVER'));
  assert.equal(handFail(''), '');
  for (const code of ['LOGIN', 'RATE', 'NETWORK', 'TEMPORARY', 'CHANGED', 'CLOSED', 'LIMIT_OPEN', 'LIMIT_DAY', 'MODE', 'DONE', 'CHECK', 'STOPPED', 'BUSY', 'FIX_LIMIT', 'TOO_EARLY', 'NOT_FOUND', 'LINK', 'BROWSER']) {
    assert.notEqual(handFail(code), handFail('WHATEVER'), code);
  }
});
