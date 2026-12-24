'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { schemas, guide, build } = require('../src/solio-ops-sales.cjs');
const base = { today: '2026-12-14', nowHHmm: '11:00', canon: { brandName: '연습공방' } };
const cards = (kind, tables, extra) => build({ ...base, tables, ...extra }).filter(r => r.kind === kind);
const one = (kind, tables, extra) => {
  const list = cards(kind, tables, extra);
  assert.equal(list.length, 1);
  assert.match(list[0].id, /^[a-zA-Z0-9._-]{1,100}$/);
  return list[0];
};
const choice = (card, id) => {
  const item = card.choices.find(r => r.id === id);
  assert.ok(item, id);
  assert.match(item.id, /^[a-zA-Z0-9_-]{1,40}$/);
  return JSON.parse(JSON.stringify({ [item.key]: item.value }));
};
const thread = { 건번호: 'K1', 고객: '테스트' };
const inquiry = { ...thread, 문의번호: 'M1', 날짜: '2026-12-06', 방향: '수신', 동의: '예', 내용: '머그컵 가격을 알려주세요.' };
const answer = { ...thread, 문의번호: 'M2', 날짜: '2026-12-09', 방향: '발신', 동의: '', 내용: '견적을 보냅니다.' };
const follow = { ...thread, 상태: '진행', 약속일: '2026-12-14', 안내자료: '머그컵 색상표' };
const quote = { ...thread, 판: '1', 날짜: '2026-12-07', 상태: '확정', 합의내용: '머그컵 제작', 금액: '45000', 통화: 'KRW' };
const add = { 건번호: 'K1', 요청번호: 'A1', 판: '1', 내용: '각인', 수량: '3', 단가: '5000', 단가승인: '예', 고객동의: '예' };
const pay = { 건번호: 'K1', 거래번호: 'T1', 날짜: '2026-12-09', 구분: '입금', 금액: '20000', 통화: 'KRW' };
const sale = { 견적: [quote], 추가요청: [add], 입금: [pay] };
const money = change => one('balance', { ...sale, ...change });
const slot = { 자리번호: 'S1', 날짜: '2026-12-14', 시작: '14:00', 종료: '15:00', 상태: '취소' };
const first = { ...slot, 대기번호: 'W1', 고객: '첫손님', 순서: '1', 동의: '예', 상태: '대기', 응답기한: '2026-12-14 11:30' };
const second = { ...first, 고객: '둘째손님', 순서: '2', 대기번호: 'W2', 응답기한: '' };
const queue = { 취소자리: [slot], 대기자: [second, first] };
const wait = (state, extra, change) => one('wait', { ...queue, ...change }, { state, ...extra });

test('양식과 설명이 대응하며 연결하지 않은 자료와 빈 자료를 구분한다', () => {
  assert.equal(Object.keys(schemas).length, 7);
  for (const [name, columns] of Object.entries(schemas)) {
    assert.ok(guide[name]);
    assert.equal(columns.length, new Set(columns).size);
  }
  assert.deepEqual(schemas.문의, ['문의번호', '고객', '날짜', '방향', '내용', '동의', '건번호']);
  const missing = build({ ...base, tables: {} });
  assert.equal(missing.length, 3);
  assert.ok(missing.every(c => c.blocked && c.title.includes('연결')));
  const empty = build({ ...base, tables: { 문의: [], 견적: [], 취소자리: [] } });
  assert.equal(empty.length, 3);
  assert.deepEqual(empty.map(c => c.kind), ['lead', 'balance', 'wait']);
  assert.ok(empty.every(c => c.blocked && c.detail.includes('아직 기록') && !/연결/.test(c.title + c.detail)));
});

test('문의별 데이터로 약속일, 이전 대화, 함께 보낼 자료를 넣고 처리한 연락은 재시작 뒤 숨긴다', () => {
  const data = { 문의: [answer, inquiry], 후속: [follow] };
  const before = structuredClone(data);
  const card = one('lead', data);
  assert.match(card.detail, /약속한 연락일 2026-12-14/);
  assert.match(card.draft, /머그컵 가격/);
  assert.match(card.draft, /머그컵 색상표/);
  assert.match(card.draft, /연습공방/);
  const state = choice(card, 'handled');
  assert.equal(one('lead', data, { state }).draft, undefined);
  assert.deepEqual(data, before);
});

test('견적 발신 뒤 사흘 경과와 새로운 회신을 구분하고 발신 직후에는 연락하지 않는다', () => {
  const data = { 문의: [inquiry, answer] };
  assert.match(one('lead', data).detail, /견적 안내 후 5일/);
  assert.equal(one('lead', data, { today: '2026-12-10' }).draft, undefined);
  assert.equal(one('lead', data, { today: '2026-12-11' }).draft, undefined);
  assert.ok(one('lead', data, { today: '2026-12-12' }).draft);
  for (const content of ['네 감사합니다', '다음 주에 연락드리겠습니다', '취소할게요', '연락하지 마세요']) {
    const update = { ...inquiry, 문의번호: 'M3', 날짜: '2026-12-10', 내용: content };
    assert.equal(one('lead', { 문의: [...data.문의, update] }).draft, undefined);
  }
  const more = { ...inquiry, 문의번호: 'M4', 날짜: '2026-12-10', 내용: '파란색도 가능할까요?' };
  const direct = one('lead', { 문의: [...data.문의, more] });
  assert.match(direct.detail, /답한 기록/);
  assert.match(direct.draft, /파란색/);
  assert.doesNotMatch(direct.draft, /가격/);
});

test('동의가 모호하면 개별 질문만 직접 답변하고 거절, 무효 날짜와 중복은 발송문을 만들지 않는다', () => {
  const reply = one('lead', { 문의: [{ ...inquiry, 동의: '' }] });
  assert.match(reply.draft, /머그컵 가격/);
  assert.doesNotMatch(reply.draft, /주문|검토|재연락/);
  assert.equal(one('lead', { 문의: [{ ...inquiry, 동의: '', 내용: '안녕하세요.' }] }).draft, undefined);
  for (const update of [{ 동의: '아니오' }, { 동의: '' }, { 날짜: '2026-02-30' }, { 고객: '다른고객' }, { 문의번호: 'M2' }]) {
    assert.equal(one('lead', { 문의: [{ ...inquiry, ...update }, answer] }).draft, undefined);
  }
  assert.equal(one('lead', { 문의: [inquiry, answer], 후속: [{ ...follow, 상태: '취소' }] }).draft, undefined);
  assert.equal(one('lead', { 문의: [inquiry, answer], 견적: [{ ...quote, 상태: '취소' }] }).draft, undefined);
});

test('취소 조건을 묻거나 취소 후 다시 예약하는 문의를 버리지 않고 실제 취소와 구분한다', () => {
  const input = 내용 => ({ ...inquiry, 동의: '', 내용 });
  for (const text of ['예약 취소하면 환불되나요?', '예약 취소 시 환불이 되는지 궁금합니다', '취소 위약금이 얼마인가요',
    '지난번엔 취소했는데 다시 예약하고 싶어요', '취소해도 되나요?']) {
    const result = one('lead', { 문의: [input(text)] });
    assert.match(result.title, /답변이 필요/, text);
    assert.ok(result.draft, text);
  }
  const again = { ...input('다음 주에 다시 예약하고 싶어요'), 문의번호: 'M3', 날짜: base.today };
  assert.ok(one('lead', { 문의: [input('예약 취소할게요.'), answer, again] }).draft);
  for (const text of ['취소할게요', '예약 취소해 주세요.', '취소 부탁드립니다']) {
    const result = one('lead', { 문의: [{ ...inquiry, 내용: text }] });
    assert.equal(result.draft, undefined);
    assert.match(result.detail, /새로 처리할 건은 없/);
  }
  assert.match(one('lead', { 문의: [input('예약 취소 관련')] }).detail, /취소.*확인/);
});

test('취소를 요청하고 답장까지 받은 고객은 재연락하거나 확인을 다시 요구하지 않는다', () => {
  for (const 내용 of ['예약 취소하고 싶어요','예약 취소 가능할까요?','환불 가능한가요?']) {
    const item = one('lead', { 문의: [{ ...inquiry, 내용 }, { ...answer, 내용:'네, 처리했습니다.' }] });
    assert.match(item.detail, /새로 처리할 건은 없/);
    assert.equal(item.draft, undefined);
  }
});

test('취소나 환불 문의 뒤 직접 정한 연락일과 재주문일을 지키며 명시된 취소와 거절은 제외한다', () => {
  const sent = { ...answer, 내용:'확인 후 연락드리겠습니다.' };
  for (const 내용 of ['환불 가능한가요?', '취소 수수료가 얼마인가요?', '취소 후 다시 예약하고 싶어요']) {
    const 문의 = [{ ...inquiry, 내용 }, sent];
    assert.match(one('lead',{ 문의, 후속:[follow] }).detail,/약속한 연락일/);
    assert.match(one('lead',{ 문의, 후속:[{ ...follow, 약속일:'', 재주문일:base.today }] }).detail,/재주문 예정일/);
    assert.equal(one('lead',{ 문의, 후속:[{ ...follow, 상태:'취소' }] }).draft,undefined);
  }
  for (const 내용 of ['취소해 주세요.', '환불 가능한가요? 연락하지 마세요.']) {
    assert.equal(one('lead',{ 문의:[{ ...inquiry, 내용 },sent], 후속:[follow] }).draft,undefined);
  }
  for(const 내용 of ['지난번 취소했는데 다시 예약 가능할까요?', '견적 부탁드립니다. 취소와 환불 규정도 알려주세요.', '취소 수수료가 얼마인가요?']) {
    const 문의 = [{ ...inquiry, 내용 },answer];
    assert.match(one('lead',{ 문의 }).detail,/견적 안내 후 5일/);
    assert.equal(one('lead',{ 문의 },{today:'2026-12-10'}).draft,undefined);
  }
});

test('연락 판단은 마지막 수신, 약속과 의도에 따라 나뉘고 거절하거나 취소한 건에는 권유하지 않는다', () => {
  const {contactAction} = require('../src/solio-ops-sales.cjs');
  // 열은 미답, 미답이면서 약속일, 회신 후 사흘 경과, 회신 후 약속일 순이다.
  const table = {
    cancel:         ['none','none','none','none'],
    returning:      ['reply','reply','remind','scheduled'],
    question:       ['reply','reply','remind','scheduled'],
    refundQuestion: ['reply','reply','none','check'],
    unclear:        ['check','check','none','check'],
    ack:            ['none','scheduled','remind','scheduled'],
    other:          ['read','scheduled','remind','scheduled'],
  };
  for (const [intent,expected] of Object.entries(table)) {
    for (const pending of [true,false]) for (const due of [false,true]) {
      const row = {intent,pending,due,days:3};
      assert.equal(contactAction(row),expected[(pending?0:2)+Number(due)]);
      assert.equal(contactAction({...row,refused:true}),'none');
      assert.equal(contactAction({...row,cancelledCase:true}),pending && intent==='returning' ? 'reply' : 'none');
    }
  }
});

test('답변 전인 새 문의와 재예약은 보여 주고 모호한 취소나 환불 약속에는 원문 확인만 준다', () => {
  const incoming = (내용,후속=follow) => one('lead',{ 문의:[{...inquiry,내용}], 후속:[후속] });
  assert.match(incoming('지난번은 취소했는데 다시 예약할까요?',{...follow,상태:'취소'}).draft,/날짜/);
  assert.match(incoming('원하는 색상이 있나요?',{...follow,약속일:'2026-12-20'}).title,/답변/);
  assert.equal(incoming('취소할게요. 감사합니다').draft,undefined);
  for (const 내용 of ['포장은 필요 없어요','취소하고 싶어요','환불 가능한가요?']) {
    const data = { 문의:[{...inquiry,내용},answer], 후속:[follow] };
    const card=one('lead',data);
    assert.match(card.detail,/약속한 연락일/);
    assert.equal(card.draft,undefined);
    assert.equal(card.outputs,undefined);
    assert.match(one('lead',data,{state:choice(card,'handled')}).detail,/새로 처리할 건은 없/);
  }
});

test('같은 대화를 번호만 바꿔 가져오거나 답장 뒤 한 번 더 연락해도 다시 올리지 않는다', () => {
  const data={문의:[inquiry,answer]};
  const state=choice(one('lead',data),'handled');
  const renumbered={문의:[inquiry,{...answer,문의번호:'새번호'}]};
  assert.match(one('lead',renumbered,{state}).detail,/새로 처리할 건은 없/);
  const again={...answer,문의번호:'후속',날짜:'2026-12-10',내용:'궁금하신 부분이 있으실까요?'};
  assert.match(one('lead',{문의:[inquiry,answer,again]}).detail,/새로 처리할 건은 없/);
  const firstReply={...answer,문의번호:'접수',날짜:'2026-12-06',내용:'확인 후 연락드리겠습니다.'};
  const quoteSent={...answer,내용:'견적서 보내드립니다.'};
  const before=[inquiry,firstReply,quoteSent];
  const reminder=one('lead',{문의:before});
  assert.match(reminder.detail,/견적 안내 후 5일/);
  const sent={...again,내용:reminder.draft};
  assert.match(one('lead',{문의:[...before,sent]}).detail,/새로 처리할 건은 없/);
  const mail={문의:[{...inquiry,동의:''},answer]};
  const consent=one('lead',mail,{mailProof:new Map([['M1','첫 메일'],['M2','답장']])});
  assert.equal(consent.draft,undefined);
  assert.equal(consent.outputs,undefined);
  assert.ok(consent.choices.some(x=>x.id==='skip'));
});

test('메일 재연락을 처리한 다음 날에는 동의 확인을 다시 요구하지 않는다', () => {
  const tables = { 문의: [{ ...inquiry, 동의:'' }, answer] };
  const mailProof = new Map([['M1','first'],['M2','second']]);
  const card = one('lead',tables,{ mailProof });
  const skip = choice(card, 'skip');
  assert.match(one('lead',tables,{ mailProof, state:skip, today:'2026-12-15' }).detail,/새로 처리할 건은 없/);
  // 다시 연락하지 않기로 했거나, 손님이 마다했거나, 이미 한 번 더 연락한 대화는 견적을 맡은 주문에도 알린다
  const hushed=(rows,extra)=>{const c={...base,tables:{문의:rows},mailProof,...extra};build(c);return c.loneAll?['모두']:[...c.hush||[],...[...c.lone||[]].map(ref=>ref+' 모름')];};
  assert.deepEqual(hushed(tables.문의),['K1'],'다시 연락해도 되는지 모르는 메일 대화는 재촉하지 않는다');
  assert.deepEqual(hushed(tables.문의.map(r=>({...r,날짜:'2026-12-12'}))),['K1'],'아직 물을 때가 아니어도 모르는 것은 모르는 것이다');
  assert.deepEqual(hushed(tables.문의,{state:choice(card,'consent')}),[],'확인하면 풀린다');
  assert.deepEqual(hushed(tables.문의,{state:choice(card,'consent'),today:'2026-12-15'}),['K1'],'확인은 그날 하루만이다');
  assert.deepEqual(hushed(tables.문의.map((r,i)=>i?r:{...r,동의:'예'})),[]);
  assert.deepEqual(hushed(tables.문의.map((r,i)=>i?r:{...r,고객:'다른 이름'})),['K1 모름'],'자료가 어긋나 문의 줄이 서지 않는 대화는 주문이 직접 말한다');
  assert.deepEqual(hushed([...tables.문의,{...inquiry,문의번호:'M9',건번호:''}]),['모두'],'문의 표를 읽지 못하면 어느 대화에도 문의 줄이 서지 않는다');
  // 이미 한 번 더 연락했는지는 마지막 글 하나가 아니라 손님의 말 뒤에 보낸 글 모두에서 본다
  const ok=tables.문의.map((r,i)=>i?r:{...r,동의:'예'}),out=(n,날짜,내용)=>({...answer,문의번호:'N'+n,날짜,내용});
  assert.deepEqual(hushed([...ok,out(1,'2026-12-10','보내드린 머그컵 견적을 확인하셨을까요?'),out(2,'2026-12-11','시안도 첨부합니다.')]),['K1']);
  assert.deepEqual(hushed([...ok,out(1,'2026-12-10','보내드린 머그컵 견적을 확인하셨을까요?'),{...inquiry,문의번호:'N3',날짜:'2026-12-11',내용:'다음 주에 답할게요.'},out(4,'2026-12-11','네, 기다리겠습니다.')]),[],'손님이 답한 뒤에는 새로 센다');
  for(const said of ['확인하고 다시 연락드리겠습니다.','궁금한 점이 있으시면 다시 연락 주세요.','언제든 다시 연락해 주세요.','다시 연락 부탁드립니다.','재고를 확인한 뒤 다시 연락드리도록 하겠습니다.',
    '시안이 나오면 다시 연락드려도 될까요?','가격을 확인해서 다시 연락드립니다.','다음 주에 다시 연락드릴게요.','확인 후 바로 다시 한번 연락드려요.',
    '예약 변경은 이 번호로 다시 연락하시면 됩니다.','궁금하시면 언제든 다시 연락하셔도 됩니다.','변경은 하루 전까지 다시 연락 가능합니다.','언제 다시 연락드리는 게 편하실까요?'])
    assert.deepEqual(hushed([...ok,out(1,'2026-12-10',said)]),[],said+' 은 재촉한 글이 아니다');
  for(const said of ['견적 건으로 다시 연락드립니다.','다시 한번 연락드려요.','한 번 더 연락드립니다.','안녕하세요. 답이 없으셔서 다시 연락드렸습니다.','다시 연락드린 이유는 보내드린 견적 때문입니다.','다시 한번 연락 남깁니다.','시안은 확인한 뒤 다시 연락드리겠습니다. 보내드린 견적 건으로 한 번 더 연락드립니다.'])assert.deepEqual(hushed([...ok,out(1,'2026-12-10',said)]),['K1'],said);
  // 「다시 연락드립니다」로 시작해도, 그날 덧붙였거나 고쳐 알렸거나 손님의 말에 답한 글이면 재촉이 아니다. 말없이 빠지지 않게 한 번 더 연락할 때를 알린다
  const asked=(n,날짜,내용)=>({...inquiry,문의번호:'Q'+n,날짜,내용}),again='다시 연락드립니다. 네, 가능합니다.';
  for(const [why,rows] of [['보낸 날 덧붙인 글',[out(1,'2026-12-09','참고하실 사진을 빠뜨려서 한 번 더 연락드려요.')]],['보낸 날 덧붙인 글',[out(1,'2026-12-09','위치도 알려 드리려고 다시 연락드립니다.')]],
    ['고쳐 알린 글',[out(1,'2026-12-10','날짜가 잘못 적혀 다시 연락드립니다.')]],['물은 것에 답한 글',[asked(1,'2026-12-10','주차 되나요?'),out(2,'2026-12-10',again)]],['물은 것에 이튿날 답한 글',[asked(1,'2026-12-10','주차 되나요?'),out(2,'2026-12-11',again)]],
    ['알려 준 것에 답한 글',[asked(1,'2026-12-10','네, 4명이에요.'),out(2,'2026-12-11',again)]],['확인해서 알려 드린 글',[asked(1,'2026-12-09','주차 되나요?'),out(2,'2026-12-09','확인하고 다시 연락드리겠습니다.'),out(3,'2026-12-11',again)]]])
    assert.deepEqual(hushed([...ok,...rows]),[],why);
  for(const said of ['네, 감사합니다!','검토해 보고 연락드릴게요.','남편과 상의하고 말씀드릴게요.'])
    assert.deepEqual([out(2,'2026-12-10',again),out(2,'2026-12-11','견적 건으로 다시 연락드립니다.')].map(r=>hushed([...ok,asked(1,'2026-12-10',said),r])),[[],['K1']],said+' 뒤에는 다른 날에 쓴 것만 재촉이다');
  // 우리가 더 알려 드리기로 한 말 뒤에 온 글은 그 약속을 지킨 글이고, 답을 기다린다고 한 말 뒤에 온 글은 재촉이다
  for(const [said,want] of [['확인해서 안내해 드리겠습니다.',[]],['네, 알아볼게요.',[]],['편하게 보시고 답변 기다리겠습니다.',['K1']],['궁금한 점은 연락 주시면 안내드리겠습니다.',['K1']]])
    assert.deepEqual(hushed([...ok.map((r,i)=>i?{...r,내용:'견적입니다. '+said}:r),out(1,'2026-12-10','다시 연락드립니다. 말씀하신 건 때문입니다.')]),want,said);
  assert.deepEqual(hushed(tables.문의,{state:skip,today:'2026-12-15'}),['K1']);
  assert.deepEqual(hushed(tables.문의.map((r,i)=>i?r:{...r,동의:'아니오'})),['K1']);
  assert.deepEqual(hushed(tables.문의.map(r=>r.방향==='발신'?{...r,내용:'보내드린 머그컵 견적을 확인하셨을까요?'}:r)),['K1']);
  const no=tables.문의.map(r=>r.방향==='수신'?{...r,내용:'머그컵 가격만 알려 주세요. 다시 연락하지 마세요.'}:r);
  assert.deepEqual(hushed(no),['K1']);
  assert.deepEqual(hushed(no,{muted:new Set(['K1'])}),['K1'],'견적 비서가 맡은 대화여도 마다한 것은 안다');
  assert.equal(cards('lead',{문의:no},{mailProof,muted:new Set(['K1'])}).filter(c=>c.ref).length,0);
  const state = choice(card, 'consent');
  Object.assign(state, choice(one('lead',tables,{ mailProof, state }), 'handled'));
  const tomorrow = one('lead',tables,{ mailProof, state, today:'2026-12-15' });
  assert.match(tomorrow.detail, /새로 처리할 건은 없/);
  assert.equal(tomorrow.draft, undefined);
});

test('약속한 날 손님이 먼저 글을 보내도 약속은 남고, 우리가 연락했거나 처리했다고 적어야 끝난다', () => {
  const said = (n, 날짜, 방향, 내용) => ({ ...thread, 문의번호: 'N' + n, 날짜, 방향, 동의: '', 내용 });
  const card = (rows, extra) => one('lead', { 문의: [inquiry, answer, ...rows], 후속: [follow] }, extra);
  const yes = said(1, '2026-12-14', '수신', '네, 할게요.'), ask = said(1, '2026-12-14', '수신', '주차가 되나요?');
  assert.match(card([]).detail, /^약속한 연락일 2026-12-14/m);
  assert.match(card([yes]).detail, /^약속한 연락일 2026-12-14/m, '손님이 먼저 쓴 글로 약속이 사라지지 않는다');
  assert.match(card([ask]).title, /답변이 필요/, '새로 물은 것이 있으면 그 답이 먼저고, 약속은 그 줄에 함께 적는다');
  assert.match(card([ask]).detail, /약속한 연락일 2026-12-14/);
  assert.match(card([yes, said(2, '2026-12-14', '발신', '감사합니다. 준비하겠습니다.')]).detail, /새로 처리할 건은 없/, '우리가 그날 글을 보냈으면 지킨 약속이다');
  assert.match(card([yes], { today: '2026-12-16' }).detail, /^약속한 연락일 2026-12-14/m, '며칠이 지나도 그대로 남는다');
  // 약속을 처리했다고 적었으면 그 뒤에 글이 와도 다시 세우지 않는다. 새로 물은 것은 새 문의로 선다
  const done = choice(card([]), 'handled');
  assert.match(card([yes], { state: done }).detail, /새로 처리할 건은 없/);
  assert.match(card([ask], { state: done }).title, /답변이 필요/);
  assert.doesNotMatch(card([ask], { state: done }).detail, /약속한 연락일/);
  // 처리한 뒤에 새로 적은 약속은 처리한 것이 아니다. 마지막 글이 온 날과 약속한 날이 같아도 그렇다
  for (const 날짜 of ['2026-12-10', '2026-12-14']) {
    const 문의 = [{ ...inquiry, 날짜 }], handled = choice(one('lead', { 문의 }), 'handled'), later = 후속 => one('lead', { 문의, 후속 }, { state: handled }).detail;
    assert.match(later([]), /새로 처리할 건은 없/);
    assert.match(later([follow]), /약속한 연락일 2026-12-14/, 날짜);
  }
  // 글이 온 뒤에 처리했다고 적은 것도 그대로 간다
  assert.match(card([yes], { state: choice(card([yes]), 'handled') }).detail, /새로 처리할 건은 없/);
});

test('앞 판(0.6.31)에서 처리했다고 적은 연락은 판을 올려도 끝난 일이고, 처리한 뒤에 적은 약속은 말없이 빠지지 않는다', () => {
  // 앞 판의 표시에는 마지막 글이 온 날까지의 약속이 들어 있지 않다
  const hash = (...parts) => require('node:crypto').createHash('sha256').update(JSON.stringify(parts)).digest('hex').slice(0, 24);
  const [key] = Object.keys(choice(one('lead', { 문의: [inquiry] }), 'handled')), ask = (날짜, n = 1) => ({ ...inquiry, 문의번호: 'N' + n, 날짜, 내용: '주차가 되나요? ' + n });
  const old = (rows, due) => { const last = rows.at(-1); return { [key]: hash('v2', last.날짜, last.내용, last.방향, last.날짜, last.내용, due) }; };
  const see = (rows, 약속일, state) => one('lead', { 문의: rows, ...(약속일 ? { 후속: [{ ...follow, 약속일 }] } : {}) }, { state }).detail;
  const today = [ask('2026-12-14')], before = [ask('2026-12-13')];
  assert.match(see(today, '', old(today)), /새로 처리할 건은 없/);
  assert.match(see(today, '2026-12-14', old(today)), /약속한 연락일 2026-12-14/, '같은 날의 약속은 처리한 뒤에 적은 것일 수 있다');
  assert.match(see(before, '2026-12-14', old(before, ['2026-12-14', '약속한 연락일'])), /새로 처리할 건은 없/, '약속까지 함께 처리한 것');
  assert.match(see(before, '2026-12-10', old(before)), /새로 처리할 건은 없/, '글보다 앞선 약속은 그 글과 함께 처리했다');
  const more = see([...before, ask('2026-12-14', 2)], '2026-12-10', old(before));
  assert.match(more, /마지막 문의에 답한 기록이 없습니다/);
  assert.doesNotMatch(more, /약속한 연락일/, '새 글이 와도 끝난 약속을 다시 꺼내지 않는다');
});

test('답장을 마친 대화는 동의 여부를 묻지 않고 재연락 시기가 된 건만 한 줄로 요약한다', () => {
  const received = { ...inquiry, 동의: '' };
  for (const out of [[{ ...answer, 날짜: base.today }], [{ ...answer, 날짜: '2026-12-12' }], [answer, { ...answer, 문의번호: 'M3', 날짜: '2026-12-10', 내용: '다시 연락드립니다.' }]]) {
    const card = one('lead', { 문의: [received, ...out] });
    assert.match(card.detail, /새로 처리할 건은 없/);
    assert.doesNotMatch(card.title, /확인 필요/);
  }
  const other = [received, answer].map(r => ({ ...r, 문의번호: r.문의번호 + '2', 건번호: 'K2' }));
  const summary = one('lead', { 문의: [received, answer, ...other] });
  assert.match(summary.detail, /동의.*2건/);
  assert.doesNotMatch(summary.detail, /테스트|K1|K2/);
  assert.equal(summary.draft, undefined);
});

test('인용문과 다른 경로로 중복 수집한 메시지는 직전 답변 순서를 바꾸지 않는다', () => {
  const copy = { ...inquiry, 날짜: answer.날짜 };
  const messages = [copy, answer, { ...copy, 문의번호: 'M3' },
    { ...inquiry, 날짜: '2026-12-13', 문의번호: 'M4', 내용: '> 수신 거부\n> 문의 내용' }];
  const result = one('lead', { 문의: messages });
  assert.match(result.detail, /견적 안내 후 5일/);
  assert.doesNotMatch(result.draft, /수신 거부/);
});

test('품목이 정확히 맞는 단가만 답변에 쓰고 동의 없는 개별 회신에 재주문 제안을 넣지 않는다', () => {
  const data = { 문의: [{ ...inquiry, 동의: '' }] };
  const answer = one('lead', data, { canon: { pricing: '머그컵: 12,000원\n유리 머그컵 15000원' } });
  assert.match(answer.draft, /머그컵 가격은 12,000원/);
  assert.doesNotMatch(answer.draft, /15,000원|다시 주문|재주문/);
  for (const pricing of ['유리 머그컵 15000원', '머그컵 12,000원 이상', '머그컵: 1만원\n머그컵: 2만원']) {
    assert.doesNotMatch(one('lead', data, { canon: { pricing } }).draft, /\d원/);
  }
});

test('같은 고객의 건번호가 다르면 후속 안내와 준비한 자료가 섞이지 않는다', () => {
  const other = { ...inquiry, 건번호: 'K2', 문의번호: 'M9', 내용: '접시도 있나요?' };
  const results = cards('lead', { 문의: [inquiry, answer, other], 후속: [follow] });
  assert.equal(results.length, 2);
  assert.notEqual(results[0].id, results[1].id);
  assert.doesNotMatch(results[1].draft, /머그컵/);
  assert.doesNotMatch(results[0].draft, /접시/);
});

test('완료된 견적의 재주문은 지정일 이후에만 제시하고 이후 실제 연락이 있으면 숨긴다', () => {
  const data = { 문의: [inquiry, answer], 견적: [quote],
    후속: [{ ...thread, 상태: '완료', 재주문일: '2026-12-14' }] };
  assert.equal(one('lead', data, { today: '2026-12-13' }).draft, undefined);
  assert.match(one('lead', data).draft, /다시 주문/);
  data.문의.push({ ...answer, 문의번호: 'M3', 날짜: '2026-12-14' });
  assert.equal(one('lead', data).draft, undefined);
});

test('재주문일과 약속일이 도래해도 동의가 불명확하거나 거절한 고객에게는 연락문을 만들지 않는다', () => {
  for (const row of [follow, { ...thread, 상태: '완료', 재주문일: base.today }]) {
    for (const 동의 of ['예', '', '아니오']) {
      const data = { 후속: [row], 문의: [{ ...inquiry, 동의 }, answer] };
      const card = one('lead', data);
      if (동의 === '예') assert.match(card.draft, row.재주문일 ? /다시 주문/ : /약속드린/);
      else {
        assert.equal(card.draft, undefined);
        assert.equal(card.outputs, undefined);
      }
    }
  }
});

test('고객 동의 전 추가금은 변경 견적에만 넣고 사업자가 승인하지 않은 단가는 노출하지 않는다', () => {
  const proposed = { ...add, 요청번호: 'A2', 내용: '포장', 수량: '2', 단가: '3000', 고객동의: '' };
  const pending = { ...proposed, 요청번호: 'A3', 내용: '새 디자인', 단가: '999999', 단가승인: '' };
  const result = money({ 추가요청: [add, proposed, pending] });
  const [change, bill] = result.outputs;
  assert.match(change.bytes, /추가 제안액 6,000원/);
  assert.match(change.bytes, /총액 66,000원/);
  assert.match(bill.bytes, /남은 금액 40,000원/);
  assert.doesNotMatch(bill.bytes, /포장|새 디자인/);
  assert.doesNotMatch(result.draft, /999/);
  assert.match(result.detail, /단가 승인 필요/);
});

test('잔금과 변경 견적을 알리는 글은 날짜와 금액을 말하는 대로 적는다', () => {
  const one = money({ 추가요청: [] }), old = { ...quote, 날짜: '2025-12-30' };
  assert.match(one.draft, /안녕하세요\.\n\d+월 \d+일에 확정한 견적의 남은 금액을 안내해 드립니다\.\n[^\n]+원\n합계 [\d,]+원\n입금하신 금액 [\d,]+원\n남은 금액 [\d,]+원을 확인해 주세요\.$/);
  assert.doesNotMatch(one.draft, /\d{4}-\d{2}-\d{2}|\d판|실입금/);
  assert.match(one.detail, /^확정 견적 1판 \(\d{4}-\d{2}-\d{2}\)$/m);
  assert.match(money({ 추가요청: [], 견적: [old, { ...quote, 판: '2' }] }).draft, /에 확정한 견적 2판의 남은 금액을/);
  assert.match(money({ 추가요청: [], 견적: [old] }).draft, /\n2025년 12월 30일에 확정한 견적의/);
  assert.match(money({ 추가요청: [{ ...add, 고객동의: '' }] }).outputs[0].bytes, /일에 확정한 견적에서 바뀌는 내용을 안내해 드립니다\./);
});

test('최신 확정 전체 견적으로 대체하며 이전 판 추가금과 다음 판 제안을 이중 청구하지 않는다', () => {
  const v2 = { ...quote, 판: '2', 금액: '70000' };
  const v3 = { ...quote, 판: '3', 금액: '90000', 상태: '제안' };
  const card = money({ 견적: [v3, quote, v2] });
  assert.match(card.draft, /남은 금액 50,000원/);
  assert.match(card.detail, /3판은 확정 전/);
  assert.doesNotMatch(card.draft, /각인|90,000/);
  assert.ok(money({ 견적: [quote, { ...v2, 상태: '취소' }] }).blocked);
});

const video = { 견적: [{ ...quote, 합의내용: '가로형 영상 제작' }],
  문의: [{ ...inquiry, 날짜: '2026-12-12', 내용: '세로형과 썸네일도 추가해 주세요.' }], 입금: [pay] };
const priceList = { pricing: '세로형 20,000원, 썸네일: 1만원' };
test('대화의 복수 요청을 품목별로 선택해 변경 견적만 만들고 잔금에서 제외한다', () => {
  const draft = one('balance', video, { canon: priceList });
  assert.equal(draft.choices.length, 2);
  assert.match(draft.choices[0].label, /세로형 1건 20,000원/);
  assert.equal(draft.outputs.length, 1);
  const state = choice(draft, draft.choices[0].id);
  const chosen = one('balance', video, { canon: priceList, state });
  assert.equal(chosen.outputs.length, 2);
  assert.match(chosen.outputs[0].bytes, /세로형 1건 20,000원/);
  assert.doesNotMatch(chosen.outputs[0].bytes, /썸네일/);
  assert.match(chosen.outputs[1].bytes, /남은 금액 25,000원/);
  const both = { ...state, ...choice(chosen, chosen.choices[1].id) };
  const all = one('balance', video, { canon: priceList, state: both });
  assert.match(all.outputs[0].bytes, /추가 제안액 30,000원/);
  assert.doesNotMatch(all.outputs[1].bytes, /썸네일|세로형/);
  const updated = one('balance', video, { canon: { pricing: '세로형 12,000원' }, state: both });
  assert.equal(updated.outputs.length, 1);
  assert.doesNotMatch(updated.draft, /세로형|썸네일/);
});

test('추가 요청 후보는 기존 합의와 수기 입력, 인용, 발신, 취소, 다른 고객, 옛 견적의 요청을 제외한다', () => {
  const check = data => one('balance', { ...video, ...data }, { canon: priceList });
  const covered = check({ 견적: [{ ...quote, 합의내용: '가로형과 세로형' }], 추가요청: [{ ...add, 내용: '썸네일' }] });
  assert.equal(covered.choices, undefined);
  assert.match(covered.detail, /기존 합의와 겹쳐/);
  for (const update of [{ 날짜: '2026-12-05' }, { 내용: '알겠습니다.\n> 세로형과 썸네일도 추가해 주세요.' },
    { 방향: '발신' }, { 고객: '다른 손님' }]) {
    assert.equal(check({ 문의: [{ ...video.문의[0], ...update }] }).choices, undefined);
  }
  const cancel = { ...video.문의[0], 문의번호: 'M3', 내용: '추가 작업 취소할게요.' };
  assert.equal(check({ 문의: [...video.문의, cancel] }).choices, undefined);
});

test('가격표 금액이 조건부이거나 충돌하면 고객 제안에 적용하지 않고 확인할 대상을 알린다', () => {
  for (const pricing of ['세로형: 2만원부터', '세로형: 1만원\n세로형: 2만원', '세로형: 1만원 (단체)', '가격: 5만원', '']) {
    const result = one('balance', video, { canon: { pricing } });
    assert.equal(result.choices, undefined);
    assert.match(result.detail, /고객 요청 ‘세로형’의 수량과 단가/);
    assert.doesNotMatch(result.draft, /세로형/);
  }
});

test('분할 입금과 연결한 환불, 취소를 원거래 순서에 관계없이 각각 한 번 반영한다', () => {
  const part = { ...pay, 거래번호: 'T2', 금액: '15000' };
  const refund = { ...pay, 거래번호: 'T3', 금액: '5000', 구분: '환불', 원거래번호: 'T1' };
  const reversal = { ...part, 거래번호: 'T4', 구분: '취소', 원거래번호: 'T2' };
  assert.match(money({ 입금: [refund, part, pay] }).draft, /남은 금액 30,000원/);
  assert.match(money({ 입금: [reversal, refund, part, pay] }).draft, /남은 금액 45,000원/);
  for (const update of [{ 금액: '20001' }, { 원거래번호: 'T9' }, { 날짜: '2026-12-08' }, { 구분: '취소' }]) {
    assert.ok(money({ 입금: [pay, { ...refund, ...update }] }).blocked);
  }
});

test('입금표가 없거나 해당 기록이 없고 완납 또는 초과 입금일 때 잘못된 잔금 안내를 만들지 않는다', () => {
  for (const rows of [undefined, [], [{ ...pay, 금액: '60000' }], [{ ...pay, 금액: '75000' }]]) {
    const result = money({ 입금: rows });
    assert.equal(result.outputs, undefined);
    assert.equal(result.draft, undefined);
  }
  assert.match(money({ 입금: [] }).detail, /입금 기록을 확인하지 못했습니다/);
  assert.match(money({ 입금: undefined }).detail, /사업자료\.xlsx.*입금.*시트/);
});

test('사장님이 당일 해당 건의 입금 없음을 확인할 때만 확정 금액으로 잔금 안내를 만들고 취소할 수 있다', () => {
  const data = { ...sale, 입금: [] };
  const waiting = one('balance', data);
  assert.equal(waiting.draft, undefined);
  assert.ok(!waiting.blocked);
  assert.match(waiting.choices.find(c => c.id === 'noPayment').label, /입금이 없었음을 확인/);
  const state = choice(waiting, 'noPayment');
  const confirmed = one('balance', data, { state });
  assert.doesNotMatch(confirmed.draft, /입금하신 금액/);
  assert.match(confirmed.outputs[0].bytes, /남은 금액 60,000원/);
  assert.match(confirmed.detail, /사장님이 직접 확인/);
  assert.equal(one('balance', data, { state: choice(confirmed, 'undoNoPayment') }).draft, undefined);
  assert.equal(one('balance', data, { state, today: '2026-12-15' }).draft, undefined);
  for (const change of [
    { 견적: [{ ...quote, 금액: '90000' }] }, { 추가요청: [{ ...add, 수량: '4' }] },
    { 견적: [{ ...quote, 고객: '다른고객' }] }, { 입금: undefined },
    { 문의: [{ ...inquiry, 내용: '입금했습니다.' }] },
  ]) assert.equal(one('balance', { ...data, ...change }, { state }).draft, undefined);
  const paid = one('balance', sale, { state });
  assert.match(paid.draft, /남은 금액 40,000원/);
  assert.equal(paid.choices, undefined);
});

test('다른 건만 입금한 경우 확인 전에는 청구하지 않으며 한 건의 확인이 다른 건으로 넘어가지 않는다', () => {
  const other = { ...quote, 건번호: 'K2', 고객: '두번째', 금액: '100000' };
  const data = { 견적: [quote, other], 입금: [{ ...pay, 건번호: 'K2' }] };
  const [empty, received] = cards('balance', data);
  assert.equal(empty.draft, undefined);
  assert.match(received.draft, /남은 금액 80,000원/);
  const state = choice(empty, 'noPayment');
  const [first, second] = cards('balance', data, { state });
  assert.match(first.draft, /남은 금액 45,000원/);
  assert.match(second.draft, /남은 금액 80,000원/);
  const [, emptyOther] = cards('balance', { ...data, 입금: [] }, { state });
  assert.equal(emptyOther.draft, undefined);
});

test('문의, 미확정과 취소 견적, 무료 견적, 금액 오류와 입금표 미연결은 입금 없음 선택을 제공하지 않는다', () => {
  for (const partial of [{ 견적: [], 문의: [inquiry] }, { 견적: [{ ...quote, 상태: '제안' }] },
    { 견적: [{ ...quote, 상태: '취소' }] }, { 견적: [{ ...quote, 금액: '0' }] },
    { 견적: [{ ...quote, 금액: '-1' }] }, { 입금: undefined }]) {
    const card = one('balance', { 견적: [quote], 입금: [], ...partial });
    assert.equal(card.draft, undefined);
    assert.equal(card.choices, undefined);
  }
  const pending = { 견적: [quote], 입금: [], 추가요청: [{ ...add, 고객동의: '' }] };
  const state = choice(one('balance', pending), 'noPayment');
  const [change, bill] = one('balance', pending, { state }).outputs;
  assert.match(change.bytes, /추가 제안액 15,000원/);
  assert.match(bill.bytes, /남은 금액 45,000원/);
  assert.doesNotMatch(bill.bytes, /각인|60,000원/);
});

test('통화의 최소 단위로 정확하게 계산한다', () => {
  const r = money({ 견적: [{ ...quote, 금액: '20.30', 통화: 'USD' }], 추가요청: [{ ...add, 단가: '0.01' }],
    입금: [{ ...pay, 금액: '19.99', 통화: 'USD' }] });
  assert.match(r.draft, /0\.34 USD/);
});

test('통화, 합의 범위, 날짜, 중복, 계산 범위가 모호하면 정산을 중단한다', () => {
  for (const change of [
    { 입금: [pay, pay] }, { 입금: [pay, { ...pay, 거래번호: '다른번호' }] },
    { 입금: [{ ...pay, 금액: '2.5' }] }, { 입금: [{ ...pay, 통화: 'USD' }] },
    { 입금: [{ ...pay, 날짜: '2026-02-29' }] }, { 견적: [quote, quote] },
    { 견적: [{ ...quote, 금액: '9007199254740991' }] }, { 견적: [{ ...quote, 판: '1.5' }] },
    { 추가요청: [{ ...add, 내용: '머그컵 제작' }] }, { 추가요청: [{ ...add, 판: '3' }] },
    { 추가요청: [{ ...add, 수량: '9007199254740991' }] }, { 추가요청: [add, add] },
  ]) assert.ok(money(change).blocked, JSON.stringify(change));
});

test('다른 건에 한 거래번호가 중복 배정되면 관련된 두 건 모두 중단한다', () => {
  const result = cards('balance', { 견적: [quote, { ...quote, 건번호: 'K2' }], 입금: [pay, { ...pay, 건번호: 'K2' }] });
  assert.equal(result.length, 2);
  assert.ok(result.every(r => r.blocked && /중복/.test(r.detail)));
});

test('당일 빈자리에 동의한 대기자 중 시간 전체가 맞는 한 명만 순서대로 보여 준다', () => {
  const before = structuredClone(queue);
  const ready = wait();
  assert.match(ready.draft, /첫손님/);
  assert.doesNotMatch(ready.draft, /둘째손님/);
  assert.doesNotMatch(ready.title + ready.detail, /둘째손님/);
  for (const update of [{ 동의: '' }, { 동의: '아니오' }, { 시작: '14:01' }, { 종료: '14:59' },
    { 상태: '거절' }, { 날짜: '2026-12-15' }]) {
    const result = wait({}, {}, { 대기자: [{ ...first, ...update }, second] });
    assert.match(result.draft, /둘째손님/);
    assert.doesNotMatch(result.draft, /첫손님/);
  }
  assert.deepEqual(queue, before);
});

test('대기자에게 보내는 글은 날짜와 시각을 말하는 대로 적는다', () => {
  const say = (more, until) => wait({}, {}, { 취소자리: [{ ...slot, ...more }], 대기자: [{ ...first, 시작: '09:00', 종료: '20:00', 응답기한: until || '' }] }).draft;
  assert.match(say({ 시작: '14:00', 종료: '15:30' }), /안녕하세요\. 기다리시던 자리가 났습니다\. \d+월 \d+일 [일월화수목금토]요일 오후 2시부터 3시 30분까지입니다\. 원하시면 답장해 주세요\./);
  assert.match(say({ 시작: '11:30', 종료: '13:00' }), / 오전 11시 30분부터 오후 1시까지입니다\./);
  assert.doesNotMatch(say({ 시작: '14:00', 종료: '15:30' }), /\d{4}-\d{2}-\d{2}|\d{2}:\d{2}/);
  assert.match(say({ 시작: '18:00', 종료: '19:00' }, slot.날짜 + ' 12:30'), /원하시면 \d+월 \d+일 [일월화수목금토]요일 오후 12시 30분까지 답장해 주세요\./);
});

test('대기자가 실제로 연락받았을 때만 예약금 대기를 제공하고 재시작 후에도 다음 사람을 막는다', () => {
  const ready = wait();
  assert.equal(ready.choices.some(r => r.id === 'hold'), false);
  assert.equal(ready.choices.some(r => r.id === 'paid'), false);
  assert.equal(ready.choices.some(r => r.id === 'booked'), false);
  const sent = choice(ready, 'contact');
  const contacted = wait(sent);
  assert.equal(contacted.draft, undefined);
  assert.match(contacted.title, /첫손님.*응답 대기/);
  assert.ok(contacted.choices.some(r => r.id === 'hold'));
  const hold = choice(contacted, 'hold');
  assert.equal(wait(hold).draft, undefined);
  assert.match(wait(hold).title, /첫손님.*예약금/);
  const paid = choice(wait(hold), 'paid');
  assert.ok(wait(paid).blocked);
  assert.equal(wait(paid).choices, undefined);
  assert.match(wait(choice(wait(hold), 'declined')).draft, /둘째손님/);
  assert.deepEqual(choice(ready, 'contact'), sent);
});

test('연락 직후 입금한 경우에도 사장님이 직접 입금을 확인해야 다음 안내를 종료한다', () => {
  const sent = choice(wait(), 'contact');
  const pending = wait(sent);
  assert.ok(!pending.blocked);
  assert.match(pending.choices.find(c => c.id === 'paid').label, /예약금 입금 확인/);
  const paid = wait(choice(pending, 'paid'));
  assert.ok(paid.blocked);
  assert.equal(paid.choices, undefined);
  assert.equal(paid.draft, undefined);
  assert.match(paid.detail, /직접 확인한 입금/);
});

test('엑셀의 한 자리 오전 시각도 정렬과 기한 비교에 두 자리로 쓰고 원문은 보존한다', () => {
  const morning = {
    취소자리: [{ ...slot, 시작: '9:30', 종료: '10:30' }],
    대기자: [{ ...first, 시작: '8:05', 종료: '10:30', 응답기한: base.today + ' 9:05' }],
  };
  const before = structuredClone(morning);
  const early = wait({}, { nowHHmm: '8:59' }, morning);
  assert.match(early.draft, /오전 9시 30분부터 10시 30분까지입니다\. 원하시면 \d+월 \d+일 [일월화수목금토]요일 오전 9시 5분까지 답장해 주세요\./);
  assert.equal(early.validUntil, base.today + ' 09:05');
  assert.equal(wait({}, { nowHHmm: '09:00' }, morning).validUntil, early.validUntil);
  const contact = choice(early, 'contact');
  const after = wait(contact, { nowHHmm: '09:05' }, morning);
  assert.equal(after.validUntil, base.today + ' 09:30');
  assert.ok(after.choices.some(c => c.id === 'expired'));
  assert.ok(wait(contact, { nowHHmm: '09:30' }, morning).blocked);
  assert.deepEqual(morning, before);
  const tooShort = { ...morning.대기자[0], 종료: '9:45' };
  assert.ok(wait({}, { nowHHmm: '08:20' }, { ...morning, 대기자: [tooShort] }).blocked);
  for (const wrong of ['9:5', '24:00', '9:60', '09:61', '9:05:00']) {
    const invalid = { ...morning.대기자[0], 응답기한: base.today + ' ' + wrong };
    assert.ok(wait({}, { nowHHmm: '08:20' }, { ...morning, 대기자: [invalid] }).blocked);
  }
});

test('기한 경과만으로 자동 배정하지 않고 직접 확인해야 다음 순서로 이동한다', () => {
  const sent = choice(wait(), 'contact');
  const after = { nowHHmm: '11:31' };
  const timedOut = wait(sent, after);
  assert.equal(timedOut.draft, undefined);
  assert.ok(!wait(sent).choices.some(r => r.id === 'expired'));
  assert.match(wait(choice(timedOut, 'expired'), after).draft, /둘째손님/);
  assert.equal(wait(undefined, after).draft, undefined);
});

test('응답기한이 없을 때도 시작 직전까지만 안내하고 시작 시각부터 막는다', () => {
  const data = { 대기자: [second] };
  const before = wait({}, { nowHHmm: '13:59' }, data);
  assert.match(before.draft, /둘째손님/);
  assert.equal(before.validUntil, base.today + ' 14:00');
  const started = wait({}, { nowHHmm: '14:00' }, data);
  assert.equal(started.draft, undefined);
  assert.equal(started.choices, undefined);
  assert.match(started.detail, /시작 시각이 지났습니다/);
});

test('대기 중 자료가 바뀌거나 예약·입금 원본이 확인되면 다음 연락을 중단한다', () => {
  const sent = choice(wait(), 'contact');
  const changed = wait(sent, {}, { 대기자: [second] });
  assert.equal(changed.draft, undefined);
  assert.match(changed.detail, /자료가 달라/);
  for (const 상태 of ['입금대기', '확정', '마감']) {
    assert.ok(wait(sent, {}, { 취소자리: [{ ...slot, 상태 }] }).blocked);
  }
  for (const 상태 of ['입금완료', '확정']) {
    assert.ok(wait(sent, {}, { 대기자: [first, { ...second, 상태 }] }).blocked);
  }
});

test('이미 연락한 대기자의 원본 기록을 지키고 중복 명단과 잘못된 시각은 차단한다', () => {
  const active = wait({}, {}, { 대기자: [first, { ...second, 상태: '입금대기' }] });
  assert.equal(active.draft, undefined);
  assert.match(active.title, /둘째손님.*예약금/);
  for (const value of [{ 순서: '2' }, { 대기번호: 'W2' }, { 고객: '둘째손님' },
    { 시작: '24:01' }, { 응답기한: '2026-02-30 11:00' }]) {
    assert.ok(wait({}, {}, { 대기자: [{ ...first, ...value }, second] }).blocked);
  }
});

test('꽃 예약과 배송 문의에서 알려 준 시간과 예산은 다시 묻지 않고 배송 가능 여부를 지어내지 않는다',()=>{
  const reply=(내용,facts)=>one('lead',{문의:[{...inquiry,내용,동의:''}]},{facts}).draft.split('\n').slice(1).join('\n');
  const pink=reply('12월 16일 저녁 6시에 찾아갈 분홍 꽃다발이 필요해요. 오늘 예약하면 할인되나요?');
  assert.match(pink,/예산/);assert.match(pink,/할인 적용 여부/);
  assert.doesNotMatch(pink,/수령 시간|날짜|할인해|예약이 확정/);
  const delivery='12월 23일에 노란 꽃다발을 5만 원 안에서 배송받을 수 있나요?';
  assert.match(reply(delivery),/배송이 가능한지/);
  assert.doesNotMatch(reply(delivery),/배송이 가능합니다|예산|매장/);
  const pickup=reply(delivery,new Map([['배송',{field:'배송',value:'매장 수령만 가능합니다.'}]]));
  assert.match(pickup,/매장 수령만/);assert.match(pickup,/직접 들르실/);
  assert.doesNotMatch(reply('내일 오후 3시 예약 가능한가요?'),/알려 주시면/);
  assert.match(reply('내일 예약 가능한가요?'),/시간을 알려/);
  assert.match(reply('오후 4시 방문할 수 있나요?'),/날짜를 알려/);
  assert.match(reply('예약 가능한가요?'),/날짜와 시간/);
});
test('제작 견적에서 받은 수량과 규격은 다시 묻지 않고 추가 요청의 도면 판본과 합의 범위를 먼저 확인한다',()=>{
  const reply=내용=>one('lead',{문의:[{...inquiry,내용,동의:''}]}).draft.split('\n').at(-1);
  const quote=reply('종이 완충재 시제품 20개 제작 견적을 받을 수 있나요?');
  assert.match(quote,/상자 규격.*희망 일정/);
  assert.doesNotMatch(quote,/수량/);
  assert.doesNotMatch(reply('100x120mm 상자 20개 12월 23일 견적 문의'),/알려 주시면/);
  assert.match(reply('상자 제작 견적 문의'),/수량.*상자 규격.*희망 일정/);
  const change=reply('같은 도면으로 시제품 10개 추가 제작이 가능한가요?');
  assert.match(change,/도면의 번호나 버전.*합의 범위.*별도 견적/);
  assert.doesNotMatch(change,/추가 비용이 발생|제작 가능합니다/);
  assert.doesNotMatch(reply('도면 v2로 10개 추가 제작이 가능한가요?'),/버전을 알려/);
});

test('추가 제작 문의에 적힌 도면 번호와 판본을 수량, 일정 및 인용문과 구분한다',()=>{
  const reply=내용=>one('lead',{문의:[{...inquiry,내용,동의:''}]}).draft.split('\n').at(-1);
  for(const ref of ['도면 번호 ABC-24로','도면번호 P-03으로','도면 번호: ＡＢＣ－２４로',
    '도면 번호는 24입니다.','도면번호 금형24','도면 번호 ABC-24','도면 버전 2.1로',
    '도면 Rev. B로','도면 v2','도면 ABC-24로','도면 번호 4521 부품','도면 번호 4521 건으로',
    '도면 번호 4521 명세서 기준','도면 번호 4521 대로','도면 번호 4521 대비','도면 번호 4521 명함',
    '도면 번호 4521 개정본으로','도면 번호 4521 개정 B','도면 번호 4521 대응','도면 번호 4521 장착',
    '도면 번호 4521 부착','도면 번호 4521 부속품','도면 번호 4521 대체품',
    '도면 번호 4521 박스형','도면 번호 4521 원본','도면 번호 4521 일정',
    '도면 번호 4521대로','도면 번호 4521부터','도면 번호 4521건으로']){
    const body=reply(ref+' 시제품 10개 추가 제작이 가능한가요?');
    assert.doesNotMatch(body,/알려 주|제작 가능합니다|확정|추가 비용이 발생/,ref);
    assert.match(body,/합의 범위.*제작 가능 여부.*별도 견적/,ref);
  }
  for(const ref of ['같은 도면으로','도면 번호 미상','도면 번호는 모르고','도면 버전 10개',
    '도면 번호 12월 23일','도면 번호 2026-12-23까지','도면 변경 후 20개','도면 번호: 10 개',
    '도면 번호 없이10개','도면 번호는 모르는데20개','도면 버전 총10개','도면 번호: 10 EA',
    '도면 번호: 10ea','도면 번호 20pcs','도면 번호 10묶음','도면 번호: 5 상자','도면 번호: 3건',
    '도면 번호: 2개씩','도면 번호 없이10개로','도면 번호: 3건을','도면 번호 10 상자만',
    '도면 번호: 10 개가 필요합니다.','도면 번호: 3건이고','도면 번호 없이10개가','도면 번호: 5상자면',
    '도면 번호 3건으로','도면 번호 10 개로','도면 번호 2026-12-23 기준','도면 번호 12/23 납기',
    '도면 번호 23일 납기','도면 번호 미정10','도면 번호: 4롤','도면 번호: 5 kg',
    '도면 번호 3대로','도면 번호 23일부터','도면 번호 2026-12-23부터']){
    const body=reply(ref+' 시제품 추가 제작이 가능한가요?\r\n> 도면 번호 ABC-24');
    assert.match(body,/도면의 번호나 버전.*합의 범위/,ref);
  }
});

test('백일 촬영과 상자 규격, 단가와 달력 날짜를 서로 잘못 읽지 않는다',()=>{
  const reply=내용=>one('lead',{문의:[{...inquiry,동의:'',내용}]}).draft.split('\n').slice(1).join('\n');
  for(const when of ['100일 촬영','2월 30일','12/0','2.5cm']) assert.match(reply(when+' 오후 3시 예약 문의'),/날짜/,when);
  for(const when of ['오늘 저녁 6시','토요일 정오','12/16 자정','１２월 １６일 １８：３０','내일 여섯 시']) {
    assert.doesNotMatch(reply(when+' 예약 문의'),/날짜|시간/,when);
  }
  for(const when of ['내일 2시간','내일 24:60','내일 25시','내일 9:89']) assert.match(reply(when+' 예약 문의'),/시간/,when);
  for(const item of ['100x120 상자','A4 박스','12/23 상자','1장당 인쇄','1개월']) assert.match(reply(item+' 제작 견적 문의'),/수량/,item);
  for(const item of ['8.6x5.2cm 명함 200매','2.5cm 스티커 500장','1.0mm 아크릴 시제품 10개']) {
    const body=reply(item+' 인쇄 견적 문의');
    assert.match(body,/희망 일정/,item);assert.doesNotMatch(body,/수량/,item);
  }
  const multi=reply('엽서 100장 가격과 택배 가능 여부 알려주세요');
  assert.match(multi,/가격/);assert.match(multi,/배송/);
  for(const text of ['12월 16일 원하는 시간에 찾아갈 꽃다발 예약 가능한가요?', '내일 저녁 6시에 픽업할 꽃다발이 원래 할인되나요?', '신입사원 축하 꽃다발 내일 6시 수령 예약 가능한가요?'])assert.match(reply(text),/예산/,text);
  assert.doesNotMatch(reply('3만 원 꽃다발 내일 오후 4시 예약하면 할인되나요?'),/예산|수령 시간|날짜/);
  assert.match(reply('머그컵 가격과 재고도 알려 주세요.'),/가격.*재고/);
});


test('날짜와 기간, 인원 범위, 원단 두께, 품목을 꾸미는 한글을 구별한다',()=>{
  const reply=내용=>one('lead',{문의:[{...inquiry,내용,동의:''}]}).draft.split('\n').at(-1);
  for(const ask of ['성인 2-3명','오후 2-3시','2박 3일','30일 이용권','7일권','3일 동안','3일 이내','3.5만원','100일 기념 꽃다발']){
    assert.match(reply(ask+' 예약 가능한가요?'),/날짜/,ask);
  }
  for(const ask of ['1.5T 아크릴 시제품 10개','2-3장 인쇄','1.2kg 포장','3.5만원 꽃다발']){
    assert.match(reply(ask+' 견적 문의'),/희망 일정/,ask);
  }
  for(const ask of ['12/16 원하는 시간에 찾아갈','픽업은 12/16.','12월 16일','내일 저녁 6시']){
    assert.doesNotMatch(reply(ask+' 꽃다발 예약 가능한가요?'),/수령 날짜/,ask);
  }
  for(const ask of ['튼튼한 상자','깔끔한 박스','특별한 상자']) assert.match(reply(ask+' 제작 견적 문의'),/수량/,ask);
  for(const ask of ['한 상자','포장용 두 박스','상자20개']) assert.doesNotMatch(reply(ask+' 제작 견적 문의'),/수량/,ask);
});

test('점 날짜와 표준 날짜, 입체 규격과 꽃 픽업의 확인 항목을 분리한다',()=>{
  const reply=내용=>one('lead',{문의:[{...inquiry,내용,동의:''}]}).draft.split('\n').at(-1);
  for(const when of ['2026. 12. 16.','12. 16.','26.12.16','2026-12-16.','12/16.']) {
    assert.doesNotMatch(reply(when+' 오후 3시 예약 문의'),/날짜|시간/,when);
  }
  assert.doesNotMatch(reply('명함 90x50mm 200매 인쇄 견적 문의드립니다. 희망 일정은 12/16.'),/수량|희망 일정/);
  for(const item of ['100 x 120 x 80 상자','12. 23 상자','깔끔한 명함','단열 박스','튼튼한 상자','한 부분도 확인할 명함']) {
    assert.match(reply(item+' 제작 견적 문의'),/수량/,item);
  }
  for(const item of ['1.5t 아크릴 시제품 10개','2.5kg 상자 100개','4.5g 상자 20개']){
    assert.match(reply(item+' 제작 견적 문의'),/희망 일정/,item);
  }
  const flower=reply('졸업식 꽃다발 픽업 견적 문의드립니다');
  assert.match(flower,/수령 날짜.*수령 시간/);
  assert.doesNotMatch(flower,/희망 일정|규격/);
  assert.match(reply('꽃다발 3.5만 원 정도로 예약 가능한가요?'),/수령 날짜/);
});

test('명확한 날짜 다음의 명사와 숫자 수량의 조사를 보존하고 치수 두 축을 함께 해석한다',()=>{
  const reply=내용=>one('lead',{문의:[{...inquiry,내용,동의:''}]}).draft.split('\n').at(-1);
  for(const detail of ['매장 방문','개업 꽃다발','인원 2명','장미 꽃다발','부탁드립니다','시간을 정해']){
    assert.doesNotMatch(reply('12/16 '+detail+' 예약 문의'),/날짜/,detail);
  }
  for(const spec of ['12/16 명함 200매 인쇄','12/16 시제품 10개 제작','2026-12-16 매장 인쇄물 10개']){
    assert.doesNotMatch(reply(spec+' 견적 문의'),/희망 일정|수량/,spec);
  }
  for(const when of ['12/24-25','12/24-12/26','12.24-25','2026-12-16','26.12.16']){
    assert.doesNotMatch(reply(when+' 예약 문의'),/날짜/,when);
  }
  for(const n of ['명함 200매면','시제품 10개면','스티커 100장으로','10개예요','100개쯤']){
    assert.doesNotMatch(reply(n+' 제작 견적 부탁드립니다'),/수량/,n);
  }
  const dims=reply('8.6 x 5.2 상자 100개 제작 견적 문의');
  assert.match(dims,/희망 일정/);assert.doesNotMatch(dims,/규격|수량/);
});

test('마침표 날짜의 바로 뒤에 적힌 수량과 시간은 날짜에 흡수되지 않는다',()=>{
  const reply=내용=>one('lead',{문의:[{...inquiry,내용,동의:''}]}).draft.split('\n').at(-1);
  for(const line of ['12. 16. 50개 상자 100x100mm 제작','12. 16. 20세트 제작','12. 16. 30박스 제작',
    '12/16 명함 90x50mm 200매 인쇄','12/16 시제품 100x50mm 10개 제작','12/16 A4 전단지 500장 인쇄']){
    assert.doesNotMatch(reply(line+' 견적 문의'),/희망 일정|수량/,line);
  }
  for(const line of ['12. 16. 15:00','12. 16. 3시','12/16 개인 촬영 오후 3시','2026-12-16 매장 방문 오후 3시']){
    assert.doesNotMatch(reply(line+' 방문 예약 가능한가요?'),/날짜|시간/,line);
  }
});

test('월과 일이 있는 기한을 기간으로 지우지 않고 시간 범위는 시각으로 남긴다',()=>{
  const reply=내용=>one('lead',{문의:[{...inquiry,내용,동의:''}]}).draft.split('\n').at(-1);
  for (const suffix of ['전까지', '이내', '후', '동안']) {
    assert.doesNotMatch(reply('12월 16일 '+suffix+' 명함 200매 인쇄 견적 부탁드립니다'),/희망 일정|수량/,suffix);
  }
  for (const suffix of ['숙박','대여','기념 꽃다발']) {
    assert.doesNotMatch(reply('12월 24일 '+suffix+' 예약 가능한가요?'),/날짜/,suffix);
  }
  for (const slot of ['오후 2-3시','10-11시','2 - 3 시','2~3시','14-15:00']) {
    assert.doesNotMatch(reply('내일 '+slot+' 사이 방문 예약 가능한가요?'),/날짜|시간/,slot);
    assert.match(reply(slot+' 사이 방문 예약 가능한가요?'),/날짜/,slot);
  }
});

test('품목 앞 하이픈 날짜와 쉼표 수량, 유니코드 규격을 구분한다',()=>{
  const reply=내용=>one('lead',{문의:[{...inquiry,내용,동의:''}]}).draft.split('\n').at(-1);
  for (const spec of ['12-16 상자 100x100mm 50개','12-16 박스 100x100mm 50개','12-16 세트 상품 50개',
    '12. 16. 1,000개 상자 100x100mm','12. 16. 2,000매 명함 90x50mm','12. 16. 10,000장 전단지 A4']) {
    assert.doesNotMatch(reply(spec+' 제작 견적 문의'),/희망 일정|수량/,spec);
  }
  for (const spec of ['2.5㎝ 스티커','1.5㎜ 아크릴','1.2m 현수막','2.5in 스티커','2.5 inch 앨범','1.5L 용기','1.5㎖ 샘플']) {
    const result=reply(spec+' 500장 제작 견적 문의');
    assert.match(result,/희망 일정/,spec);
    assert.doesNotMatch(result,/수량|제품 규격/,spec);
  }
  for (const spec of ['2-3명','2-3장','2-3세트','2-3박스','1.5oz']) assert.match(reply(spec+' 제작 견적 문의'),/희망 일정/,spec);
});

test('날짜 뒤 시술 등 품목명과 시각 범위의 시작과 끝을 섞지 않는다',()=>{
  const reply=내용=>one('lead',{문의:[{...inquiry,내용,동의:''}]}).draft.split('\n').at(-1);
  for (const name of ['시술','시승','시공','시안 확인','시험 촬영','시제품']) {
    const result=reply('12-16 '+name+' 예약 가능한가요?');
    assert.doesNotMatch(result,/날짜/,name);
    assert.match(result,/시간/,name);
  }
  assert.doesNotMatch(reply('12-16 시공 견적 문의'),/희망 일정/);
  for (const slot of ['14:00-15:00','오후 2:30-3:30','오후 2:30 - 3:30','10:05-11:15','2-3시쯤','2-3 시에','2-3시까지','2-3시 반']) {
    assert.doesNotMatch(reply('내일 '+slot+' 방문 예약 가능한가요?'),/날짜|시간/,slot);
    assert.match(reply(slot+' 방문 예약 가능한가요?'),/날짜/,slot);
  }
});

test('옷과 꽃다발의 M, L 호수 앞에 적힌 날짜와 시각은 길이나 용량에 넣지 않는다',()=>{
  const reply=내용=>one('lead',{문의:[{...inquiry,내용,동의:''}]}).draft.split('\n').at(-1);
  for(const when of ['12/24 M 사이즈','2026-12-16 L 사이즈','12. 16 M 사이즈','12.16 M 사이즈','12/24 M','12-16 L']) {
    assert.doesNotMatch(reply(when+' 꽃다발 오후 3시 방문 예약 가능한가요?'),/수령 날짜|수령 시간/,when);
    assert.doesNotMatch(reply(when+' 단체티 50장 제작 견적 문의'),/희망 일정|수량/,when);
  }
  assert.doesNotMatch(reply('내일 14:00 L 사이즈 꽃다발 방문 예약 가능한가요?'),/수령 시간/);
  for(const size of ['1.2m','1.2 m','8.6 x 5.2m','1.2m 사이즈','2.5 in','1.5 L','1.5L','1.5 ℓ']) {
    const result=reply('규격: '+size+' 용기 10개 제작 견적 문의');
    assert.match(result,/희망 일정/,size);
    assert.doesNotMatch(result,/제품 규격|수량/,size);
  }
});

test('항목 뒤에 바로 붙은 날짜를 시각의 분과 구별한다',()=>{
  const reply=내용=>one('lead',{문의:[{...inquiry,내용,동의:''}]}).draft.split('\n').at(-1);
  for(const field of ['수령일:12/24','예약일:12-16','희망일：12.24','날짜: 12/24']) {
    assert.doesNotMatch(reply(field+' 꽃다발 오후 3시 방문 예약 가능한가요?'),/수령 날짜|수령 시간/,field);
  }
  for(const field of ['날짜:12-16 시공','납기:12.24 명함 200매','납기:12/24 상자 50개']) {
    assert.doesNotMatch(reply(field+' 견적 문의'),/희망 일정/,field);
  }
  for(const field of ['시간:2-3시','시간:14:00','시간:3시','시간:14:00-15:00','시간:2:30-3:30','시간: 14:00-15:00']) {
    const result=reply(field+' 방문 예약 문의');
    assert.match(result,/날짜/,field);
    assert.doesNotMatch(result,/시간/,field);
  }
});

test('점 날짜 뒤에 띄어 쓴 상품 호수와 용량을 구분하고 수치 뒤 사이즈 설명을 보존한다',()=>{
  const reply=내용=>one('lead',{문의:[{...inquiry,내용,동의:''}]}).draft.split('\n').at(-1);
  for(const size of ['M','L','m 사이즈','l 사이즈','M 사이즈']) {
    assert.doesNotMatch(reply('12.16 '+size+' 꽃다발 오후 3시 방문 예약 가능한가요?'),/수령 날짜|수령 시간/,size);
    assert.doesNotMatch(reply('12.16 '+size+' 단체티 50장 제작 견적 문의'),/희망 일정|수량/,size);
  }
  for(const spec of ['규격: 1.5 L 사이즈','1.5 L 사이즈','1.2 m 사이즈','규격: 2.50 L','용량 1.25 L','1.25 L','1.25L','규격 12.16 m']) {
    const result=reply(spec+' 용기 10개 제작 견적 문의');
    assert.match(result,/희망 일정/,spec);
    assert.doesNotMatch(result,/수량|제품 규격/,spec);
  }
});

test('시간 범위의 조사나 어미 때문에 시각이 날짜로 바뀌지 않는다',()=>{
  const reply=내용=>one('lead',{문의:[{...inquiry,내용,동의:''}]}).draft.split('\n').at(-1);
  for (const slot of ['2-3시는','14-15시는','2-3시나 4-5시','2-3시도','2-3시가','2-3시만','2-3시라도','2-3시인데','2-3시로는','2 - 3 시는']) {
    assert.doesNotMatch(reply('내일 '+slot+' 방문 예약 가능한가요?'),/날짜|시간/,slot);
    const result=reply(slot+' 방문 예약 가능한가요?');
    assert.match(result,/날짜/,slot);
    assert.doesNotMatch(result,/시간/,slot);
  }
  for(const item of ['시공','시안','시트지','시연','시승','시술']) {
    assert.doesNotMatch(reply('12-16 '+item+' 100x100mm 50개 제작 견적 문의'),/희망 일정|수량/,item);
  }
});

test('숫자에 붙은 시각 단위는 끝말이 달라도 한 시각과 범위에서 똑같이 읽는다',()=>{
  const reply=내용=>one('lead',{문의:[{...inquiry,내용,동의:''}]}).draft.split('\n').at(-1);
  for (const ending of ['엔','인가요','까진','부턴','께','쯤엔','여도','라서','랍니다','쯤으로','이면','밖에','밖에는','에만','든지','쯤이요']) {
    for(const hour of ['3시','2-3시','14-15시']) {
      const slot=hour+ending;
      const when=reply(slot+' 방문 예약 가능한가요?');
      assert.doesNotMatch(when,/시간/,slot);
      assert.match(when,/날짜/,slot);
      assert.doesNotMatch(reply('내일 '+slot+' 방문 예약 가능한가요?'),/날짜|시간/,slot);
    }
  }
  for(const hour of ['2-3 시엔','2-3 시이후','2-3 시이나','2-3 시전에','2-3 시인가요','2-3 시까진','2 - 3 시부턴']) {
    assert.doesNotMatch(reply('내일 '+hour+' 방문 예약 가능한가요?'),/날짜|시간/,hour);
  }
  for(const item of ['시술','시안','시공','시트지','시제품','시승','시험 촬영']) {
    const result=reply('12-16 '+item+' 방문 예약 문의');
    assert.doesNotMatch(result,/날짜/,item);
    assert.match(result,/시간/,item);
  }
});

test('두 자리 연도 뒤에 시술이나 매장을 적어도 날짜가 보존된다',()=>{
  const reply=내용=>one('lead',{문의:[{...inquiry,내용,동의:''}]}).draft.split('\n').at(-1);
  for (const date of ['26.12.16','26-12-16','26/12/16','26. 12. 16.']) {
    for(const product of ['시술','시승','시공','매장','명함','상자']) {
      const answer=reply(date+' '+product+' 방문 예약 문의');
      assert.doesNotMatch(answer,/날짜/,date+' '+product);
      assert.match(answer,/시간/,date+' '+product);
    }
  }
  for(const amount of ['1,000개','10개','20세트','200매']) {
    assert.doesNotMatch(reply('12. 16. '+amount+' 상자 90x50mm 제작 견적 문의'),/일정|수량/,amount);
  }
});
