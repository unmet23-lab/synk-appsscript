'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const sales = require('../src/solio-ops-sales.cjs');
const { build, links, schemas, guide } = require('../src/solio-ops-shop.cjs');
const { imagePrices } = require('../src/solio-ops-shop-ocr.cjs');

const today = '2026-12-14';
const context = (tables = {}, more = {}) => ({ today, nowHHmm: '09:00', tables, files: [], sites: [], ...more });
const field = (항목, 내용, 출처 = '기준', 확인일 = today) => ({ 출처, 항목, 내용, 확인일 });
const slot = (날짜, 예약창, 시작 = '10:00', 종료 = '11:00') => ({ 날짜, 시작, 종료, 예약창 });
const message = (id, 내용, 날짜 = today, 방향 = '수신') =>
  ({ 문의번호: String(id), 고객: '손님' + id, 날짜, 방향, 내용, 건번호: '건' + id });
const file = (name, content) => ({ name: '가게/' + name, bytes: Buffer.from(content) });
const site = (url, status = 'ok', text) => ({ url, status, mobile: true, text });
function outputText(files) {
  assert.ok(files.length);
  return files.map(({ name, bytes }) => {
    assert.ok(typeof bytes === 'string' || Buffer.isBuffer(bytes));
    return name + '\n' + String(bytes);
  }).join('\n');
}

test('빈 입력에서는 안내와 양식을 주고 점검 성공이나 질문 0건으로 표시하지 않는다', async () => {
  const cards = await build(context());
  assert.deepEqual(cards.map(c => c.kind), ['shop', 'faq']);
  assert.ok(cards.every(c => c.blocked && !c.outputs));
  assert.deepEqual(schemas.가게정보, ['출처', '항목', '내용', '확인일']);
  assert.match(guide.예약가능, /미개방/);
  assert.match(cards[1].detail, /사업자료\.xlsx의 문의 시트/);
});

test('가게 자료가 연결돼도 비어 있는 문의 시트와 아직 연결하지 않은 시트를 구별한다', async () => {
  const 가게정보 = [field('주차', '건물 지하에 주차할 수 있습니다.')];
  const [, missing] = await build(context({ 가게정보 }));
  const [shop, empty] = await build(context({ 가게정보, 문의: [] }));
  assert.ok(shop.outputs.length);
  assert.ok(missing.blocked && empty.blocked && !empty.outputs && !empty.draft);
  assert.match(missing.detail, /사업자료\.xlsx의 문의 시트/);
  assert.equal(empty.title, '문의 시트에 아직 기록이 없습니다');
  assert.match(empty.detail, /최근 30일 동안 받은 문의/);
  assert.doesNotMatch(empty.title + empty.detail, /연결|0건|완료/);
});

test('사업계획서의 가격 범위는 주인이 확인한 단일 가격을 무효로 만들지 않는다', async () => {
  const [shop, faq] = await build(context({
    가게정보: [field('가격', '30,000원'), field('가격', '25,000원', '지도')],
    문의: [message(1, '가격은 얼마인가요?'), message(2, '가격 알려주세요.')]
  }, { canon: { pricing: '가격: 20,000원~50,000원' } }));
  assert.doesNotMatch(shop.detail, /가격 기준이 중복되거나/);
  assert.match(shop.draft, /30,000원/);
  assert.match(faq.draft, /30,000원/);
});

test('채널의 영업일, 전화, 주말 안내, 예전 가격을 교정한 사본만 만든다', async () => {
  const ctx = context({ 가게정보: [
    field('연락처', '02-123-4567'), field('영업일', '월요일부터 토요일'), field('주말문의', '토요일 오전에 전화해 주세요.'),
    field('영업시간', '10:00~19:00', '네이버 지도'), field('연락처', '02-987-6543', '네이버 지도'),
    field('가격', '30000', '상세페이지 이미지'),
  ] }, {
    canon: { channels: '영업시간: 09:00~18:00', pricing: '4만원' },
    files: [file('소개.md', '영업일: 월요일부터 금요일\n연락처: 021234567\n고객 명단은 공개 금지')],
  });
  const before = JSON.stringify(ctx);
  const [c] = await build(ctx);
  assert.equal(JSON.stringify(ctx), before);
  assert.match(c.detail, /네이버 스마트플레이스/);
  assert.match(c.detail, /상세페이지 이미지.*30,000원 → 40,000원/);
  assert.match(c.detail, /영업일.*월요일부터 토요일/);
  assert.match(c.detail, /^가게\/소개\.md 2행의 연락처 표기가 기준 \(.+\)의 내용과 일치합니다\.$/m);
  assert.doesNotMatch(c.detail, /가게\/소개\.md 2행의 연락처.*(?:불일치|일치하지|다릅니다|→)/);
  assert.match(c.draft, /토요일 오전에 전화/);
  assert.doesNotMatch(c.draft, /987-6543|30,000원|고객 명단/);
  assert.equal(c.outputs.length, 4);
  assert.ok(c.outputs.every(f => /^가게점검\/[^/]+\.txt$/.test(f.name)));
  assert.equal(new Set(c.outputs.map(f => f.name)).size, c.outputs.length);
  const copies = c.outputs.slice(1);
  assert.doesNotMatch(outputText(copies), /987-6543|30,000원|고객 명단|월요일부터 금요일|10:00~19:00/);
  assert.deepEqual(copies.map(f => String(f.bytes)), [
    '영업시간  09:00~18:00\n연락처  02-123-4567\n주말문의  토요일 오전에 전화해 주세요.',
    '가격  40,000원',
    '영업일  월요일부터 토요일\n연락처  02-123-4567\n주말문의  토요일 오전에 전화해 주세요.',
  ]);
});

test('줄글 뒤에 나란히 있는 예약과 문의 링크를 구분한다', () => {
  const html = '<p>매장으로 오실 때 이용하세요 <a href="https://example.org/book">예약하기</a> <a href="https://example.org/contact">문의하기</a></p>';
  const found = links(context({}, { files: [file('매장.html', html)] }));
  assert.deepEqual(found.map(s => s.url).sort(), ['https://example.org/book', 'https://example.org/contact']);
});

test('문서의 표시 금액과 공개 버튼만 읽고 HTML, 비공개 주소와 다른 폴더는 제외한다', async () => {
  const ctx = context({ 가게정보: [field('가격', '10000')] }, {
    files: [
      file('홈.html', '<p>가격: <del>50,000원</del> 9,000원</p><script>doNotCopy()</script>' +
        '<a href="https://shop.example.org/contact">문의</a><a hidden href="https://shop.example.org/hidden">예약</a>' +
        '<a href="javascript:show()">예약하기</a><a href="https://example.org/?token=notPublic">문의</a>'),
      file('예약.md', '[예약](https://shop.example.org/book)\n문의링크: http://localhost/p'),
      { name: '납품/자료.html', bytes: Buffer.from('<a href="https://other.example.org/">예약</a>') },
    ],
  });
  assert.deepEqual(links(ctx).map(x => x.url), ['https://shop.example.org/contact', 'https://shop.example.org/book']);
  const [c] = await build(ctx);
  assert.match(c.detail, /9,000원 → 10,000원/);
  assert.match(c.detail, /연결을 확인하지 못/);
  const output = outputText(c.outputs);
  assert.match(output, /가격  10,000원/);
  assert.doesNotMatch([c.title, c.detail, c.draft, output].join('\n'), /<script|doNotCopy|javascript:|notPublic|localhost|other\.example|hidden/);
});

test('가게 문서와 홈페이지에서 링크 앞 항목을 이중 판정하지 않고 이메일과 주소 문구도 읽는다', async () => {
  const base = 'https://shop.example.org/';
  const html = '<p>예약: <a href="' + base + 'book"><b>예약하기</b></a></p>' +
    '<p>문의： <a href="' + base + 'ask">바로 가기</a></p>' +
    '<p>연락처: <a href="mailto:hi@shop.example.org?subject=skipSubject">메일 보내기</a></p>' +
    '<p>주소: <a href="' + base + 'map" title="지도">서울 <span>가상길 1</span></a></p>';
  const ctx = context({ 가게정보: [field('연락처', 'hi@shop.example.org'), field('주소', '서울 가상길 1')] },
    { files: [file('소개.html', html)], sites: [site(base, 'ok', html), site(base + 'book'), site(base + 'ask')] });
  assert.deepEqual(links(ctx).map(x => x.url), [base + 'book', base + 'ask']);
  const [c] = await build(ctx);
  assert.equal(c.detail.match(/연락처 표기가 기준 .*의 내용과 일치합니다\./g)?.length, 2);
  assert.equal(c.detail.match(/주소 표기가 기준 .*의 내용과 일치합니다\./g)?.length, 2);
  assert.doesNotMatch(outputText(c.outputs), /표기를 확인하세요|연결을 확인하지 못|skipSubject|여러 개입니다/);
});

test('0507 안심번호의 국내외 표기를 비교해 잘못된 번호만 고치고 다른 12자리 번호는 거른다', async () => {
  const ctx = context({ 가게정보: [
    field('연락처', '0507-1234-5678'), field('연락처', '050712345678', '네이버 지도'),
    field('연락처', '0507-9876-5432', '카카오'), field('연락처', '010-12345-6789', '확인 대상'),
  ] }, { files: [file('소개.html', '<p>전화: <a href="tel:+8250712345678">0507-1234-5678</a></p>')] });
  const [c] = await build(ctx);
  assert.match(c.detail, /^네이버 지도 .*연락처 표기가 기준 .*의 내용과 일치합니다\.$/m);
  assert.match(c.detail, /^가게\/소개\.html의 연락처 표기가 기준 .*의 내용과 일치합니다\.$/m);
  assert.match(c.detail, /^카카오 .*0507-9876-5432 → 0507-1234-5678$/m);
  assert.match(c.detail, /^확인 대상 .*연락처 표기를 확인하세요\.$/m);
  assert.equal(c.outputs.length, 2);
  assert.equal(String(c.outputs[1].bytes), '연락처  0507-1234-5678');
});

test('모바일 홈페이지에서 같은 출처의 상대 링크만 읽고 만료와 미확인, 실제 터치 미검사를 구분한다', async () => {
  const base = 'https://shop.example.org/';
  const home = site(base, 'ok', '<a href="booking">예약하기</a><a href="/info" aria-label="문의"></a>' +
    '<a href="https://external.example.org/join">문의</a><a href="/other">이용약관</a><button disabled>예약하기</button>');
  home.finalUrl = base + 'index/';
  const ctx = context({ 가게정보: [field('예약링크', base + 'new'), field('예약링크', base + 'old', '인스타 프로필')] }, { sites: [home] });
  assert.deepEqual(links(ctx).map(x => x.url), [base + 'new', base + 'old', base + 'index/booking', base + 'info']);
  ctx.sites.push(site(base + 'old', 'down'), site(base + 'new'), site(base + 'index/booking'), site(base + 'info', 'unknown'));
  const [c] = await build(ctx);
  assert.match(c.detail, /인스타 프로필.*모바일 요청.*열리지 않았/);
  assert.match(c.detail, /info.*도달 여부를 확인하지 못/);
  assert.match(c.detail, /직접 눌러/);
  assert.match(c.draft, /shop\.example\.org\/new/);
  assert.doesNotMatch(c.draft, /\/old/);
});

test('기준 주소를 다시 확인하지 못하면 오래된 점검 결과만으로 FAQ와 교정본에 넣지 않는다', async () => {
  const url = 'https://shop.example.org/book';
  const ctx = context({ 가게정보: [field('예약링크', url), field('예약링크', 'https://shop.example.org/old', '인스타')],
    문의: [message(1, '예약 방법이 궁금합니다.'), message(2, '예약은 어떻게 해요?')] }, { sites: [{ url, status: 'ok' }] });
  const [shop, faq] = await build(ctx);
  assert.match(shop.detail, /이전 점검/);
  assert.equal(shop.draft, '');
  assert.equal(faq.blocked, true);
  ctx.sites = [site(url)];
  assert.match((await build(ctx))[1].draft, /shop\.example\.org\/book/);
});

test('기준 충돌, 잘못된 가격과 날짜가 있으면 불명확한 항목을 고객용 안내에서 뺀다', async () => {
  const ctx = context({ 가게정보: [
    field('가격', '23,000원'), field('가격', '20000', '홈페이지'), field('가격/기본', '120.5원'),
    field('가격/행사', '1000000000000000000'), field('가격/외화', 'USD 100'), field('영업일', '월~금', '기준', '2026-02-29'),
    field('배송', '즉시 출고', '기준', '2026-12-15'), field('주차', '가능'), field('주차', '불가'),
    field('주차', '가능', '지도'), field('연락처', '02-123-4567', '네이버'), field('연락처', '02-111-1111', '카카오'),
  ], 문의: [message(1, '가격과 주차가 궁금해요.'), message(2, '주차와 가격 알려주세요.')] }, { canon: { pricing: '22,000원' } });
  const [shop, faq] = await build(ctx);
  assert.match(shop.detail, /가격 기준이 중복되거나/);
  assert.match(shop.detail, /연락처 표기가 출처마다/);
  assert.match(shop.detail, /가격\/행사 표기를 확인/);
  assert.match(shop.detail, /확인일/);
  assert.equal(shop.draft, '');
  assert.equal(faq.blocked, true);
  assert.doesNotMatch(JSON.stringify(faq), /23,000|즉시 출고|22,000/);
});

test('지난 시간과 다음다음 달을 빼고 다음 달 미개방과 자료 없음은 구별한다', async () => {
  const [c] = await build(context({ 예약가능: [
    slot(today, '마감', '08:00', '08:30'), slot(today, '공개'), slot('2027-01-03', '미개방'), slot('2027-01-06', '마감'),
    slot('2027-02-03', '마감'), slot('2026-12-33', '마감'), slot(today, '마감', '23:70', '23:90'),
  ] }));
  assert.match(c.detail, /다음 달\(2027-01\).+2개.+닫혀/);
  assert.match(c.detail, /공개로 확인한 시간은 1개/);
  assert.match(c.detail, /예약가능 시트의 6번째 기록/);
  assert.doesNotMatch(c.detail, /08:00|2027-02-03/);
  const [unknown] = await build(context({ 예약가능: [slot('2027-01-03', '미확인')] }));
  assert.match(unknown.detail, /2027-01-03 .*예약창이 열렸는지 확인하세요/);
  assert.doesNotMatch(unknown.detail, /모두 닫혀/);
  const [missing] = await build(context({ 예약가능: [slot(today, '공개')] }));
  assert.match(missing.detail, /2027-01에 확인된 자료가 없어 다음 달 예약창을 점검하지 못했습니다/);
  assert.doesNotMatch(missing.detail, /모두 닫혀|미개방|마감 상태/);
});

test('엑셀에서 한 자리로 저장한 시각도 예약 공백과 겹침을 두 자리 시각과 동일하게 점검한다', async () => {
  const ctx = context({
    예약가능: [
      slot(today, '마감', '8:30', '9:00'), slot(today, '미개방', '9:30', '10:30'),
      slot('2026-12-15', '마감', '9:00', '9:45'), slot('2026-12-15', '공개', '09:30', '10:00'),
      slot('2026-12-16', '미개방', '09:50', '10:40'), slot('2026-12-17', '미개방', '9:6', '10:00'),
      slot('2026-12-18', '미개방', '23:30', '24:00'),
    ],
    취소자리: [{ 자리번호: 'S1', 상태: '확정', 날짜: '2026-12-16', 시작: '9:30', 종료: '10:30' }],
  }, { nowHHmm: '9:00' });
  const [c] = await build(ctx);
  assert.match(c.detail, /2026-12-14 09:30~10:30.*미개방/);
  assert.doesNotMatch(c.detail, /08:30|예약가능 시트의 [1-5]번째 기록/);
  assert.equal(c.detail.match(/시간이 겹칩니다/g)?.length, 2);
  assert.match(c.detail, /2026-12-16 09:50~10:40.*충돌/);
  assert.match(c.detail, /예약가능 시트의 6번째 기록/);
  assert.match(c.detail, /예약가능 시트의 7번째 기록/);
  assert.equal(ctx.tables.예약가능[1].시작, '9:30');
  assert.equal(ctx.tables.취소자리[0].시작, '9:30');
});

test('중복, 예약 확정, 진행 중인 대기 연락과 겹친 시간을 빈 예약으로 안내하지 않는다', async () => {
  const row = (n, status = '취소') => ({ 자리번호: 'a' + n, 날짜: '2027-01-0' + n, 시작: '09:30', 종료: '10:30', 상태: status });
  const tables = {
    예약가능: [1, 2, 3, 4, 4].map(n => slot('2027-01-0' + n, '마감')),
    취소자리: [row(1, '확정'), row(2), row(3)],
    대기자: [2, 3].map(n => ({ ...row(n, n === 2 ? '입금대기' : '대기'), 대기번호: 'w' + n,
      고객: '손님' + n, 순서: '1', 동의: '예', 응답기한: '' })),
  };
  const [before] = await build(context(tables));
  assert.match(before.detail, /2027-01-03 .*예약 가능한 시간인데/);
  const contact = sales.build(context(tables)).filter(c => c.kind === 'wait')
    .flatMap(c => c.choices || []).find(choice => choice.id === 'contact');
  assert.ok(contact);
  const state = JSON.parse(JSON.stringify({ [contact.key]: contact.value }));
  const [c] = await build(context(tables, { state }));
  assert.match(c.detail, /2027-01-03 .*충돌합니다/);
  assert.equal(c.detail.match(/충돌합니다/g)?.length, 3);
  assert.match(c.detail, /시간이 겹칩니다/);
  assert.doesNotMatch(c.detail, /예약 가능한 시간인데|모두 닫혀/);
});

test('최근 30일의 수신 질문에서 인용, 중복, 판매자 답변, 미래와 잘못된 날짜를 거른다', async () => {
  const messages = [
    message(1, '주차 가능할까요? 주차비는 얼마인가요?\n> 환불 가능할까요?', '2026-11-15'),
    message(2, '주차는 어디에 하나요?\n-----Original Message-----\n환불이 되나요?'),
    message(3, '주차를 어디에 할 수 있죠?', '2026-11-14'),
    message(4, '주차가 되나요?', today, '발신'), message(5, '주차 되나요?', '2026-11-31'),
    message(6, '주차 되나요?', '2026-12-15'), message(7, '주차 되나요?'), message(7, '주차 되나요?'),
    message(8, '주차 알려주셔서 감사합니다.'), message(9, 'On Mon, someone wrote:\n환불 가능한가요?'),
  ];
  messages.push({ ...messages[1], 문의번호: '10' });
  const [, faq] = await build(context({ 가게정보: [field('주차', '건물 지하 1층을 이용해 주세요.')], 문의: messages }));
  assert.match(faq.detail, /주차 질문 2건/);
  assert.match(faq.detail, /제외/);
  assert.doesNotMatch(JSON.stringify(faq), /손님[0-9]|환불|주차비|Original|가격 질문/);
  assert.match(faq.draft, /건물 지하 1층/);
});

test('주문, 방문과 가격 질문을 주제별로 집계하고 확인된 내용만 채널별로 제공한다', async () => {
  const [, faq] = await build(context({
    문의: [
      message(1, '주차 가능한가요? 준비물이 있나요? 가격이 궁금해요. 배송은 언제 오나요? 환불 규정을 알려주세요.'),
      message(2, '차를 어디에 대나요? 뭘 준비해야 되나요? 비용이 얼마인가요? 택배는 언제 발송되나요? 반품 가능한가요?'),
    ],
    가게정보: [field('준비물', '앞치마를 가져와 주세요.'), field('주차', '인근 공영 주차장을 이용하세요.'),
      field('가격/기본', '28000'), field('가격/기본', '29000', '상세페이지'), field('배송', '결제 후 이틀 안에 출고합니다.'), field('환불', '무조건 전액 환불', '방문자 후기')],
  }));
  assert.match(faq.title, /5가지 중 4가지/);
  assert.match(faq.detail, /환불/);
  assert.match(faq.detail, /상세페이지.*기준과 다릅니다/);
  assert.match(faq.draft, /28,000원/);
  assert.doesNotMatch(faq.draft, /무조건|환불|29,000/);
  assert.equal(faq.outputs.length, 3);
  assert.match(faq.outputs[1].bytes, /주문 전 안내/);
  assert.match(faq.outputs[2].bytes, /앞치마/);
  assert.doesNotMatch(faq.outputs[2].bytes, /출고/);
});

test('이미지 인식이 미리 취소되면 인식기를 실행하지 않는다', async () => {
  const files = [file('예전 가격.jpg', '이전 행사 100원')], signal = AbortSignal.abort();
  assert.equal((await imagePrices(files, signal, () => assert.fail('취소 후 실행'))).size, 0);
});

test('깨진 그림의 인식 결과가 비어 있으면 그림 자체에서 가격을 짐작하지 않는다', async t => {
  const files = [file('예전 가격.jpg', '이전 행사 100원')], signal = new AbortController().signal;
  assert.equal((await imagePrices(files, signal)).size, 0);
  const recognize = t.mock.fn(async () => '\r\n');
  const [c] = await build(context({}, { files, signal }), recognize);
  assert.equal(recognize.mock.callCount(), 1);
  assert.deepEqual(recognize.mock.calls[0].arguments, [files, signal]);
  assert.match(c.detail, /예전 가격.jpg의 가격을 읽지 못/);
  assert.doesNotMatch(c.detail, /100원/);
});

test('인식한 가격을 파일별로 대조하고 같은 점검에서 인식 결과를 다시 쓴다', async t => {
  const files = [file('깨진.jpg', 'x'), file('예전.png', 'y'), file('최신.jpeg', 'z')];
  const recognize = t.mock.fn(async () => '\r\n판매가39,000원|39000원\r\n할인가45,000원\r\n');
  const ctx = context({ 가게정보: [field('가격', '45000')] }, { files, ocr: new Map() });
  const [first] = await build(ctx, recognize);
  const [second] = await build(ctx, recognize);
  assert.equal(recognize.mock.callCount(), 1);
  assert.deepEqual(ctx.ocr.get('prices'), new Map([['가게/예전.png', [39000]], ['가게/최신.jpeg', [45000]]]));
  assert.match(first.detail, /깨진\.jpg의 가격을 읽지 못/);
  assert.match(first.detail, /예전\.png에서 읽은 금액 후보 39,000원이 기준 가격 45,000원과 다를 수 있습니다\./);
  assert.match(first.detail, /최신\.jpeg에서 읽은 금액 후보 45,000원입니다\./);
  assert.equal(second.detail, first.detail);
  assert.doesNotMatch(outputText(first.outputs), /판매가|할인가/);
});

test('관리주소는 직접 입력한 출처의 점검표에만 남기며 접속 대상과 고객용 교정 사본에 넣지 않는다', async () => {
  const ctx = context({ 가게정보: [
    field('관리주소', 'https://admin.example.org/edit', '지도'), field('가격', '1000', '지도'),
    field('관리주소', 'https://admin.example.org/edit?token=private', '다른 지도'), field('가격', '2000', '다른 지도'),
    field('가격', '3000'),
  ] });
  assert.deepEqual(links(ctx), []);
  const [c] = await build(ctx);
  assert.match(c.detail, /수정 위치  https:\/\/admin\.example\.org\/edit/);
  assert.match(outputText(c.outputs.slice(0, 1)), /admin\.example\.org\/edit/);
  assert.doesNotMatch([c.title, c.detail, c.draft, outputText(c.outputs)].join('\n'), /token=private/);
  assert.doesNotMatch(c.draft + outputText(c.outputs.slice(1)), /admin\.example/);
});

test('요일과 시각 표기만 다르면 고치지 않고, 잘못된 시간과 미확정 조건은 답변에서 뺀다', async () => {
  const [c, faq] = await build(context({
    가게정보: [
      field('영업일', '월요일~금요일'), field('영업일', '월-금', '홈페이지'),
      field('영업시간', '9시~19시 30분'), field('영업시간', '09:00~19:30', '홈페이지'),
      field('영업시간', '25시~26시', '지도'), field('주차', '확인 중'),
    ],
    문의: [message(1, '주차 가능한가요?'), message(2, '주차장 위치가 어딘가요?')],
  }));
  assert.equal(c.draft, '');
  assert.match(c.detail, /^홈페이지 \(.+\)의 영업시간 표기가 기준 \(.+\)의 내용과 일치합니다\.$/m);
  assert.doesNotMatch(c.detail, /홈페이지 .*영업시간.*(?:불일치|일치하지|다릅니다|→)/);
  assert.match(c.detail, /영업시간 표기를 확인/);
  assert.equal(faq.blocked, true);
});

test('가게 영업시간의 9:30과 09:30은 같게 읽고 19:30은 구별한다', async () => {
  const [c] = await build(context({ 가게정보: [
    field('영업시간', '9:30~22:00'), field('영업시간', '09:30~22:00', '지도'), field('영업시간', '19:30~22:00', '홈페이지'),
  ] }));
  assert.match(c.detail, /^지도 \(.+\)의 영업시간 표기가 기준 \(.+\)의 내용과 일치합니다\.$/m);
  assert.doesNotMatch(c.detail, /지도 .*영업시간.*(?:불일치|일치하지|다릅니다|→)/);
  assert.match(c.detail, /홈페이지.*19:30~22:00 → 9:30~22:00/);
});
