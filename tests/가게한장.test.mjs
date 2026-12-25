/* 가게 한 장(packages/shop-sheet/shop-sheet.mjs)이 네 사업의 실제 칸, 책과 수업의 글과 맞는지 본다. */
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import test from 'node:test';
import { LINES, IDS, TITLE, cleanSheet, countLines, sheetText, readSheetText, packSheet, unpackSheet, sheetTo, sheetFrom } from '../packages/shop-sheet/shop-sheet.mjs';
import { 다른사본 } from '../tools/가게한장.mjs';
import { emptyAnswers } from '../docs/마케팅/온라인마케팅지도/engagement/company/public/pulse-app/request-data.mjs';

const { emptyCanon, canonToMarkdown } = createRequire(import.meta.url)('../desktop/src/solio-canon.cjs');
const 보기 = Object.fromEntries(LINES.map(l => [l.id, l.eg]));

test('사본은 원본과 같다', () => assert.deepEqual(다른사본(), [], '다르면 node tools/가게한장.mjs 맞추기'));

test('줄의 차례와 id는 그대로다(주소에 실린 한 장을 차례로 읽는다)', () => {
  assert.deepEqual(IDS.slice(0, 16), 'name type line goods price who worry why proof act way tone mood avoid rival terms'.split(' '));
  const 이름 = LINES.flatMap(l => [l.label, ...l.also]).map(s => s.replace(/\s/g, ''));
  assert.equal(new Set(이름).size, 이름.length, '두 줄이 같은 이름으로 불린다');
});

test('제품의 칸이 실제로 있다', () => {
  const canon = emptyCanon(), 답 = emptyAnswers();
  const 업무실 = readFileSync(new URL('../experiences/synk-home-v2/public/ai/owners/desk/start.js', import.meta.url), 'utf8');
  for (const l of LINES) {
    const [묶음, 칸] = l.solio.split('.');
    // 운영 조건 칸은 솔리오가 사업계획서에 더하는 중이다
    if (l.solio && l.solio !== 'promise.terms') assert.equal(typeof canon[묶음]?.[칸], 'string', `솔리오에 ${l.solio}가 없다`);
    if (l.pulse) assert.equal(typeof 답[l.pulse], 'string', `의뢰서에 ${l.pulse}가 없다`);
    if (l.desk) assert.match(업무실, new RegExp(`id="prof-${l.desk}"`), `업무실에 ${l.desk}가 없다`);
  }
});

test('내보낸 글을 그대로 다시 읽는다', () => {
  assert.deepEqual(readSheetText(sheetText(보기, { date: '2026-12-24' })), 보기);
  assert.match(sheetText(보기), new RegExp(`^${TITLE}\n\n이름: `));
  const 두줄 = { goods: '1호 케이크\n2호 케이크', tone: '네, 알겠습니다' };
  assert.deepEqual(readSheetText(sheetText(두줄)), 두줄);
  // 이름표나 제목처럼 생긴 줄을 적었어도 그 칸의 글로 돌아온다
  const 조각 = ['도시락 22,000원', '포장: 1,000원', '- 꽃다발', '1) 화분', '메뉴', '값', '가격: 별도', '전화: 02', '배달: 안 함', '# 제목', '### 말투', '이름: 다른 가게', '우리 가게 정보', '가게 정보에 없는 것: 확인', '평일 10:00-19:00', 'https://a.example/b', '「한 줄 소개」', '1호 - 3만원', '메뉴 - 꽃', TITLE];
  조각.forEach((글, 몇째) => {
    const 한장 = cleanSheet(Object.fromEntries(LINES.map((l, i) => [l.id, [글, 조각[(몇째 + i) % 조각.length], 조각[(몇째 * 7 + i * 3) % 조각.length]].join('\n')])));
    assert.deepEqual(readSheetText(sheetText(한장, { date: '2026-12-25' })), 한장, 글);
  });
});

test('책을 따라 적은 가게 정보를 읽는다', () => {
  const 메모 = '우리 가게 정보\n파는 것: 도시락 한 개 9,000원\n배달: 하지 않는다. 가게로 와서 받는다\n할인: 없다\n주문 마감: 전날 저녁 6시, 하루 30개\n환불: 전날 저녁 6시까지\n'
    + '말투: 네, 가능하세요. 찾으실 시간만 알려 주세요\n밥 추가: 안 된다\n가게 정보에 없는 것: 확인하고 알려 드리겠다고 쓴다\n이 손님 문자에 보낼 답장 짧게 써 줘.\n내일 도시락 8개 되나요?';
  const 한장 = {
    goods: '도시락 한 개 9,000원', tone: '네, 가능하세요. 찾으실 시간만 알려 주세요',
    terms: '배달: 하지 않는다. 가게로 와서 받는다\n할인: 없다\n주문 마감: 전날 저녁 6시, 하루 30개\n환불: 전날 저녁 6시까지\n밥 추가: 안 된다',
  };
  assert.deepEqual(readSheetText(메모), 한장);
  assert.deepEqual(readSheetText(sheetText(한장)), 한장);
});

test('메모장에 적어 둔 글을 읽는다: 흔히 쓰는 이름을 알아보고, 모르는 줄은 앞 칸에 붙이지 않는다', () => {
  for (const [글, 바람] of [
    ['가게명: 봄날 분식\n가격: 떡볶이 4,000원', { name: '봄날 분식', price: '떡볶이 4,000원' }],
    ['상호: 봄날\n메뉴: 꽃다발\n가격: 3만원\n영업시간: 10:00~19:00\n휴무: 일요일', { name: '봄날', goods: '꽃다발', price: '3만원', terms: '영업시간: 10:00~19:00\n휴무: 일요일' }],
    ['가게이름 - 봄날\n메뉴 - 꽃다발', { name: '봄날', goods: '꽃다발' }],
    ['가게 이름\t봄날\n메뉴\t꽃다발\n가격\t3만 원', { name: '봄날', goods: '꽃다발', price: '3만 원' }],
    ['① 이름: 봄날\n② 파는 것: 꽃', { name: '봄날', goods: '꽃' }],
    // 가게 이름과 한 줄 소개는 한 줄로 끝난다. 모르는 이름표나 이름표 없는 줄이 뒤에 와도 잇지 않는다
    ['가게 이름: 봄날\n전화: 가게로 문의\n대표 상품: 꽃다발', { name: '봄날', goods: '꽃다발' }],
    ['이름: 봄날 분식\n떡볶이 4,000원\n순대 3,000원', { name: '봄날 분식' }],
    ['상호: 봄날\n대표: 김아무개\n업종: 꽃집\n주소: 성수동\n인스타: @bom', { name: '봄날', type: '꽃집', terms: '주소: 성수동' }],
    ['한 줄 소개: 설탕을 줄여\n어른도 끝까지 드시는 케이크', { line: '설탕을 줄여\n어른도 끝까지 드시는 케이크' }],
    // 목록은 빈 줄을 넘어 이어지고, 값의 목록에서는 금액이 든 줄이 이름표째 남는다
    ['파는 것:\n- 꽃다발\n- 화분\n\n값:\n꽃다발 3만원\n\n화분 2만원\n\n감사합니다', { goods: '- 꽃다발\n- 화분', price: '꽃다발 3만원\n화분 2만원' }],
    ['값: 도시락 22,000원\n포장: 1,000원\n배송비: 3,000원\n배송: 5만원 이상 무료', { price: '도시락 22,000원\n포장: 1,000원\n배송비: 3,000원', terms: '배송: 5만원 이상 무료' }],
    ['우리 가게 정보\n가게 이름: 봄날\n가격:\n1호: 43,000원\n2호: 58,000원\n밥 추가: 안 된다\n말투: 네', { name: '봄날', price: '1호: 43,000원\n2호: 58,000원', terms: '밥 추가: 안 된다', tone: '네' }],
    // 주소의 쌍점은 이름표가 아니다
    ['이름: 봄날\n운영 조건: 예약 https://booking.example/13 에서 받습니다\nhttps://map.example/7', { name: '봄날', terms: '예약 https://booking.example/13 에서 받습니다\nhttps://map.example/7' }],
    ['알게 되는 길:\n네이버: 지도 검색\n인스타: 사진 보고', { way: '네이버: 지도 검색\n인스타: 사진 보고' }],
    ['안녕하세요\n감사합니다', {}],
  ]) assert.deepEqual(readSheetText(글), 바람, 글);
});

test('영업시간, 휴무, 전화를 쌍점 없이 적어도 파는 것과 값 칸에 붙지 않고, 어느 칸에도 넣지 않은 글은 남은 글로 돌려준다', () => {
  for (const [글, 바람, 남은 = []] of [
    ['가게명 - 봄날\n메뉴 - 꽃다발\n가격 - 3만원\n영업시간 - 10시~20시\n휴무 - 월요일', { name: '봄날', goods: '꽃다발', price: '3만원', terms: '영업시간: 10시~20시\n휴무: 월요일' }],
    ['가게명\t봄날\n메뉴\t꽃다발\n가격\t3만원\n영업시간\t10시~20시\n전화\t010-1234-5678', { name: '봄날', goods: '꽃다발', price: '3만원', terms: '영업시간: 10시~20시' }, ['전화 010-1234-5678']],
    ['[가게명]\n봄날\n[메뉴]\n꽃다발\n[영업시간]\n10시~20시\n[주차]\n불가', { name: '봄날', goods: '꽃다발', terms: '영업시간: 10시~20시\n주차: 불가' }],
    ['가게명:\n봄날\n메뉴:\n꽃다발\n영업시간:\n평일: 10시~20시\n전화:\n010-1234-5678', { name: '봄날', goods: '꽃다발', terms: '영업시간: 평일 10시~20시' }, ['전화: 010-1234-5678']],
    ['상호: 봄날\n메뉴: 꽃다발\n가격 3만원\n쉬는 날 월요일\n인스타 @bom\n와이파이: 있음\n슬로건: 매일 봄', { name: '봄날', goods: '꽃다발', price: '3만원', terms: '쉬는 날: 월요일\n와이파이: 있음\n슬로건: 매일 봄' }, ['인스타 @bom']],
    ['이름: 봄날\n금액 - 1호: 43,000원\n2호: 58,000원\n환불: 당일 100% 환불\n할인: 학생 10%', { name: '봄날', price: '1호: 43,000원\n2호: 58,000원', terms: '환불: 당일 100% 환불\n할인: 학생 10%' }],
    ['메뉴\t가격\n아메리카노\t4,000원\n라떼\t4,500원', { goods: '아메리카노 4,000원\n라떼 4,500원' }], // 표의 머리줄
    ['메뉴: 라떼 4,500원\n\n케이크 6,000원\n\n감사합니다', { goods: '라떼 4,500원\n케이크 6,000원' }, ['감사합니다']],
    // 그 일을 파는 가게에서는 상품이다
    ['상호: 정성\n서비스\n- 선물 포장\n- 보관\n- 배송\n- 전화 상담', { name: '정성', goods: '- 선물 포장\n- 보관\n- 배송\n- 전화 상담' }],
    ['상호: 글벗\n서비스:\n블로그: 월 30만원\n인스타: 월 20만원', { name: '글벗', goods: '블로그: 월 30만원\n인스타: 월 20만원' }],
    ['상호: 짐맡김\n서비스\n보관\n배송\n가격\n보관 1일 5,000원', { name: '짐맡김', goods: '보관\n배송', price: '보관 1일 5,000원' }],
    ['이름: 봄날 분식\n회사: 봄날식품\n예약 가능한가요?', { name: '봄날 분식' }, ['회사: 봄날식품', '예약 가능한가요?']], // 가게 이름은 하나고, 묻는 말은 이름표가 아니다
  ]) {
    const 받은 = [];
    assert.deepEqual(readSheetText(글, 받은), 바람, 글);
    assert.deepEqual(받은, 남은, 글);
    assert.deepEqual(readSheetText(글), 바람, '남은 글을 받지 않아도 같다');
  }
  const 넘친 = []; readSheetText(`가게 이름: ${'가'.repeat(80)}나머지`, 넘친);
  assert.deepEqual(넘친, ['나머지'], '한도를 넘어 잘린 글도 남은 글이다');
  // 붙이는 동안 글자마다 다시 읽으니 별난 글에도 멈추지 않아야 한다
  const 시작 = performance.now();
  for (const 글 of [' '.repeat(39000) + 'b', '* '.repeat(19000) + '!', '포장\n\n'.repeat(12000), '전화 ' + 'a@'.repeat(19000), '메뉴 '.repeat(13000)]) readSheetText(글, []);
  assert.ok(performance.now() - 시작 < 3000);
});

test('이름표를 적는 꼴과 줄 차례를 섞어도 저마다 제 칸으로 간다', () => {
  let 씨 = 20261225; const 고름 = a => a[(씨 = (씨 * 1103515245 + 12345) & 0x7fffffff) % 9973 % a.length];
  const 꼴 = [(l, v) => `${l}: ${v}`, (l, v) => `${l} - ${v}`, (l, v) => `${l}\t${v}`, (l, v) => `${l} = ${v}`, (l, v) => `- ${l}: ${v}`, (l, v) => `**${l}** ${v}`, (l, v) => `3. ${l}: ${v}`,
    (l, v) => `[${l}]\n${v}`, (l, v) => `## ${l}\n${v}`, (l, v) => `**${l}**\n${v}`, (l, v) => `${l}\n${v}`, (l, v) => `${l}:\n${v}`];
  const 파는것 = ['꽃다발', '커트\n펌', '원데이 수업\n정규 수업', '전화 상담\n방문 상담', '선물 포장\n택배 대행'], 값 = ['3만원', '꽃다발 3만원\n화분 15,000원', '1호: 43,000원\n2호: 58,000원', '상담 후 결정'];
  const 약속 = [['영업시간', '평일 10:00~20:00'], ['휴무', '월요일'], ['주차', '가게 앞 2대'], ['주차', '불가'], ['환불', '이틀 전까지'], ['배달', '하지 않습니다'], ['포장', '가능'], ['주문 마감', '전날 저녁 6시']], 연락 = [['전화', '010-1234-5678'], ['인스타', '@bom_flower'], ['블로그', 'https://blog.example/bom']];
  for (let i = 0; i < 1500; i++) {
    const 하나 = 고름(꼴), 섞음 = i % 3 === 0, 적기 = (l, v) => (섞음 ? 고름(꼴) : 하나)(l, v), 바람 = { name: 고름(['봄날꽃집', '정다운 분식']), goods: 고름(파는것), price: 고름(값) }, [l, v] = 고름(약속), [ll, vv] = 고름(연락);
    const 줄 = [적기(고름(['가게명', '상호', '이름']), 바람.name), 적기(고름(['메뉴', '파는 것', '주메뉴']), 바람.goods), 적기(고름(['가격', '값', '금액']), 바람.price)];
    줄.splice(1 + i % 3, 0, 적기(l, v)); 줄.splice(1 + (i >> 2) % 4, 0, 적기(ll, vv));
    const 글 = 줄.join(고름(['\n', '\n\n'])), 남은 = [];
    assert.deepEqual(readSheetText(글, 남은), { ...바람, terms: `${l}: ${v}` }, 글);
    assert.ok(남은.length === 1 && 남은[0].includes(vv), 글);
  }
});

test('수업 활동지와 솔리오가 내보낸 사업계획서를 읽는다', () => {
  assert.deepEqual(readSheetText('1. 상호: 연두지붕\n- **대표 상품** : 1호 케이크\n고민: ____\n\n[말투]\n다정하게\n짧게\n\n모르는 말\n유입 경로: 지도'),
    { name: '연두지붕', goods: '1호 케이크', tone: '다정하게\n짧게', way: '지도' });
  const canon = emptyCanon();
  for (const [칸, 값] of Object.entries(sheetTo('solio', 보기))) { const [묶음, 이름] = 칸.split('.'); if (canon[묶음]) canon[묶음][이름] = 값; }
  const 읽은 = readSheetText(canonToMarkdown(canon));
  for (const l of LINES) if (l.solio && l.solio !== 'promise.terms' && !['name', 'line'].includes(l.id)) assert.equal(읽은[l.id], 보기[l.id], l.label);
});

test('수업 활동지의 이름, 묻는 말, 보기는 양식과 글자까지 같다', () => {
  const 활동지 = readFileSync(new URL('../docs/SHIFT/수업상자_20261224/_src_활동지.html', import.meta.url), 'utf8');
  const 글 = html => html.replace(/<em>.*?<\/em>|<[^>]+>/gs, '').replace(/&nbsp;/g, ' ').trim();
  const 줄 = [...활동지.matchAll(/<div class="묻"><h3>(.*?)<\/h3><p>(.*?)<\/p><small>(.*?)<\/small>/gs)].map(m => m.slice(1).map(글));
  assert.deepEqual(줄, LINES.slice(0, 16).map(l => [l.label, l.ask, l.eg]));
});

test('주소에 싣고 다시 읽는다', async () => {
  const 코드 = await packSheet(보기);
  assert.match(코드, /^b[A-Za-z0-9_-]+$/);
  assert.ok(코드.length < 1500, `보기 한 장이 ${코드.length}자`);
  assert.deepEqual(await unpackSheet(코드), 보기);
  const 줄이기 = globalThis.CompressionStream;
  try { globalThis.CompressionStream = undefined; const 그대로 = await packSheet(보기); assert.equal(그대로[0], 'a'); assert.deepEqual(await unpackSheet(그대로), 보기); }
  finally { globalThis.CompressionStream = 줄이기; }
  for (const 나쁜 of ['', 'b', 'c123', 'bAAAA', 'a%%%', 코드.slice(0, -9), 'b' + '_'.repeat(30000), null]) assert.equal(await unpackSheet(나쁜), null, String(나쁜).slice(0, 12));
});

test('옛 아이폰과 옛 브라우저에서도 열린다', async () => {
  // iOS 16.4 전 사파리는 뒤보기 정규식이 하나라도 든 파일을 읽지 못해 화면이 통째로 비었다
  const 화면 = new URL('../experiences/synk-home-v2/public/ai/owners/sheet/', import.meta.url);
  for (const 파일 of [new URL('../packages/shop-sheet/shop-sheet.mjs', import.meta.url), ...readdirSync(화면).filter(이름 => 이름.endsWith('.mjs')).map(이름 => new URL(이름, 화면))])
    assert.equal(/\(\?<[=!]/.test(readFileSync(파일, 'utf8')), false, `${파일.pathname.split('/').at(-1)}에 뒤보기 정규식이 있다`);
  // 글을 줄이는 기능이 없거나 이 꼴을 모르는 브라우저에서는 줄이지 않고 그대로 싣는다
  const 원래 = globalThis.CompressionStream;
  try {
    for (const 막힘 of [undefined, class { constructor() { throw new TypeError('deflate-raw'); } }]) {
      globalThis.CompressionStream = 막힘;
      const 코드 = await packSheet(보기);
      assert.equal(코드[0], 'a');
      assert.deepEqual(await unpackSheet(코드), cleanSheet(보기));
    }
  } finally { globalThis.CompressionStream = 원래; }
});

test('손님이 적은 글만 담는다', () => {
  assert.deepEqual(cleanSheet({ name: '  연두지붕\u202e  케이크 ', goods: '하나\r\n\r\n 둘 ', 없는줄: 'x', price: 3, __proto__: { tone: '끼어든 말투' } }), { name: '연두지붕 케이크', goods: '하나\n둘' });
  assert.equal(cleanSheet({ name: '가'.repeat(200) }).name.length, 80);
  assert.equal(countLines({}), 0);
});

test('제품 칸으로 옮기고 되가져온다', () => {
  assert.equal(sheetTo('pulse', 보기).facts, `${보기.why}\n${보기.proof}`);
  assert.deepEqual(Object.keys(sheetTo('desk', 보기)).sort(), ['price', 'rules', 'service', 'shop']);
  const { why, proof, rival, ...나머지 } = 보기;
  assert.deepEqual(sheetFrom('solio', sheetTo('solio', 보기)), { ...나머지, why, proof });
});
