/* 가게 한 장(packages/shop-sheet/shop-sheet.mjs)이 네 사업의 실제 칸, 책과 수업의 글과 맞는지 본다. */
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import test from 'node:test';
import { LINES, IDS, TITLE, cleanSheet, countLines, sheetText, readSheetText, packSheet, unpackSheet, sheetTo, sheetFrom } from '../packages/shop-sheet/shop-sheet.mjs';
import { 다른사본 } from '../tools/가게한장.mjs';
import { emptyAnswers } from '../docs/마케팅/온라인마케팅지도/engagement/company/public/pulse-app/request-data.mjs';

const require = createRequire(import.meta.url), { emptyCanon, canonToMarkdown } = require('../desktop/src/solio-canon.cjs');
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

/* 활동지를 사진으로 찍어 옮긴 글. 아래 꼴은 2026-12-26에 채운 활동지 사진 두 장씩을 여러 AI와 휴대폰 글자 인식에 넣어 받은 글에서 땄다 */
const 읽기 = 글 => { const 남은 = [], 읽은 = readSheetText(글, 남은); return { 읽은, 남은 }; };
const 답 = { name: '한땀 수선집', type: '옷 고쳐 주는 동네 수선집', goods: '바지 기장, 허리 줄이기\n지퍼 갈기', price: '바지 6,000원, 허리 9,000원\n지퍼 12,000원부터', worry: '너무 짧아질까 봐\n얼마나 걸리는지', terms: '월~토 10시에서 19시, 일요일 쉼\n맡기고 이틀 뒤 찾기' };
const 열여섯 = LINES.slice(0, 16), 한줄 = id => (답[id] ?? '').replace(/\n/g, ' / ');
/** 활동지 원고에서 눈에 보이는 글만. 손으로 적는 자리에는 적은 답을 넣고, 사람이 옮길 때처럼 번호가 바뀌면 한 줄을 띈다 */
function 종이(적은 = {}) {
  let i = -1;
  return readFileSync(new URL('../docs/SHIFT/수업상자_20261224/_src_활동지.html', import.meta.url), 'utf8').replace(/^.*<body>/s, '')
    .replace(/<svg.*?<\/svg>/gs, 'SYNK').replace(/<div class="쓰">.*?<\/div>/gs, () => `\n${적은[IDS[++i]] ?? ''}\n`)
    .replace(/<b class="번">/g, '\n¶').replace(/<q>/g, '「').replace(/<\/q>/g, '」').replace(/&nbsp;/g, ' ').replace(/<em>|<\/(?:p|div|h\d|b|small|em|header|footer)>/g, '\n').replace(/<\/span>/g, ' ').replace(/<[^>]+>/g, '')
    .split('\n').map(줄 => 줄.trim()).filter(Boolean).join('\n').replace(/¶/g, '\n');
}

test('활동지에 인쇄된 글은 답으로도 남은 글로도 읽지 않는다', () => {
  // 활동지의 문장을 바꾸거나 더했는데 shop-sheet.mjs의 PRINTED가 옛 문장이면 여기서 그 문장이 남는다
  assert.deepEqual(읽기(종이()), { 읽은: {}, 남은: [] });
  assert.deepEqual(읽기(`${종이()}\n${종이()}`), { 읽은: {}, 남은: [] }, '두 번 붙여도');
  assert.deepEqual(읽기(종이(답)), { 읽은: 답, 남은: [] });
  // 물음만 있고 번호와 이름이 없는 글, 사진에서 한두 글자가 틀린 글
  assert.deepEqual(읽기(열여섯.map(l => `${l.ask}\n${l.eg}\n${답[l.id] ?? ''}`).join('\n')).읽은, 답);
  assert.deepEqual(읽기(종이(답).replace('검색할 때 치는', '검색할 떄 치는').replace('추가 비용은', '추가 비옹은').replace('3번은 비워 두었다가', '3변은 비워 두었다가').replace('제철 과일 1호', '제절 과일 1호')), { 읽은: 답, 남은: [] });
});

test('활동지를 표나 목록으로 정리해 준 글에서도 적은 답만 읽는다', () => {
  const 빈칸 = ['(빈칸)', '(비어 있음)', '*(미기재)*', '(적힌 내용 없음)', '-', ''];
  const 표 = (줄, 머리) => [`| ${머리.join(' | ')} |`, `|${머리.map(() => '---').join('|')}|`, ...줄.map(칸 => `| ${칸.join(' | ')} |`)].join('\n');
  const 뒷말 = '\n\n**아직 채우지 않은 곳**\n- **빈칸:** 3, 6, 8번입니다. 3번은 16번까지 채운 뒤 맨 마지막에 적으시면 됩니다.\n- **그 밖의 칸:** 적은 날도 비어 있습니다.';
  const 꼴 = {
    '물음 없는 표': 표(열여섯.map((l, i) => [i + 1, l.label, 한줄(l.id) || 빈칸[i % 6]]), ['번호', '항목', '적은 내용']) + 뒷말,
    '물음 있는 표': `### 1. 우리 가게 한 장 (1번~16번)\n* **적은 날**: *(미기재)*\n\n${표(열여섯.map((l, i) => [`**${i + 1}**`, `**${l.label}**`, l.ask, 한줄(l.id) || 빈칸[i % 6]]), ['번호', '항목', '질문 안내', '작성 내용'])}${뒷말}`,
    '목록': `## 앞면\n\n${열여섯.map((l, i) => `- **${i + 1}. ${l.label}${i === 3 ? '(하는 일)' : ''}:** ${한줄(l.id) || 빈칸[i % 6]}`).join('\n')}${뒷말}`,
    '물음과 보기를 이름표로 가른 글': 열여섯.map((l, i) => `${i + 1}. ${l.label}\n- 질문: ${l.ask}\n- 보기: ${l.eg}\n- 손글씨: ${한줄(l.id) || 빈칸[i % 6]}`).join('\n\n') + 뒷말,
    '앞뒤를 제목으로 가른 목록': `회색 글씨는 연두지붕 케이크 공방의 보기라서 뺐습니다.\n\n${[열여섯.slice(0, 9), 열여섯.slice(9)].map((쪽, k) => `**${k ? '뒷' : '앞'}면**\n\n${쪽.map((l, i) => `${k * 9 + i + 1}. **${l.label}**: ${한줄(l.id) || '(빈칸)'}`).join('\n')}`).join('\n\n')}`,
    '칸마다 줄이 바뀐 표': ['번호', '항목', '적은 내용', ...열여섯.flatMap((l, i) => [String(i + 1), l.label, 한줄(l.id) || '(빈칸)'])].join('\n'),
    '제목과 문단으로 띄어 적고 빈칸은 말하지 않은 글': `두 장을 읽었습니다.\n\n${열여섯.map((l, i) => `### ${i + 1}. ${l.label}\n\n${l.ask}\n\n${l.eg}${답[l.id] ? `\n\n**${한줄(l.id)}**` : ''}`).join('\n\n')}`,
    '줄을 띄지 않고 답에 이름표를 붙인 글': `사진의 글을 옮겼습니다.\n${열여섯.map((l, i) => `${i + 1} ${l.label}\n${l.ask}\n${l.eg}${답[l.id] ? `\n답: ${한줄(l.id)}` : ''}`).join('\n')}`,
    '번호만': `**앞.jpg**\n\n${열여섯.map((l, i) => `${i + 1}. ${한줄(l.id) || 빈칸[i % 5]}`).join('\n')}\n\n**손님에게 바로 보낼 답장 셋**\n\n- **첫째**\n  - 손님 문자: 바지 밑단 얼마예요?`,
    '빈 번호를 건너뛴 글': 열여섯.map((l, i) => 답[l.id] && `* **${i + 1}**: ${한줄(l.id)}`).filter(Boolean).join('\n'),
  };
  for (const [이름, 글] of Object.entries(꼴)) assert.deepEqual(읽기(글).읽은, 답, `${이름}: 빗금으로 이은 답은 종이에서처럼 줄을 바꾼다`);
  assert.deepEqual(읽기(꼴['번호만']).남은, ['손님 문자: 바지 밑단 얼마예요?'], '답장 칸은 어느 줄에도 넣지 않는다');
  assert.deepEqual(읽기(꼴['앞뒤를 제목으로 가른 목록']).남은, ['회색 글씨는 연두지붕 케이크 공방의 보기라서 뺐습니다.'], '옮긴 쪽의 말은 인쇄된 글이 들어 있어도 자르지 않는다');
});

test('번호만 붙은 글은 활동지로 볼 까닭이 있을 때만 읽는다', () => {
  const 적은 = ['한땀 수선집', '옷 고쳐 주는 동네 수선집', '아끼던 옷을 다시 입게', '바지 기장, 지퍼 갈기', '바지 6,000원', '교복 산 학생', '너무 짧아질까 봐', '핀을 꽂아 맞춘다', '8년째', '입어 보기', '시장 골목 간판', '네 해 놓을게요', '깨끗한 흰 벽', '최저가', '역 앞 세탁소', '월~토 10시에서 19시'];
  const 번호 = (글, 처음 = 0) => 글.map((줄, i) => `${처음 + i + 1}. ${줄}`).join('\n');
  assert.deepEqual(읽기(번호(적은)).읽은, Object.fromEntries(적은.map((줄, i) => [IDS[i], 줄])), '다섯째에만 금액이 있다');
  assert.deepEqual(읽기(번호(적은.slice(9), 9)).읽은, Object.fromEntries(적은.slice(9).map((줄, i) => [IDS[9 + i], 줄])), '뒤쪽만 옮긴 글');
  assert.deepEqual(읽기(`우리 가게 한 장\n${번호(적은).replace(/\. /g, ' ')}`).읽은, Object.fromEntries(적은.map((줄, i) => [IDS[i], 줄])), '번호 뒤에 점이 없다');
  for (const [i, 말] of [[6, '가격'], [7, '서비스'], [10, '소개'], [1, '서비스']]) assert.deepEqual(읽기(번호(적은.map((줄, k) => (k === i ? 말 : 줄)))).읽은, Object.fromEntries(적은.map((줄, k) => [IDS[k], k === i ? 말 : 줄])), `한 낱말 답 「${말}」`);
  // 번호를 붙인 이용 안내와 가격표
  const 안내 = ['월요일 휴무', '이틀 전 예약', '반려동물 안 됨', '확인 필요', '예약금 10,000원', '주차 두 대'];
  for (const 제목 of ['운영 조건', '영업조건:', '이용 안내', '[유의사항]']) assert.deepEqual(읽기(`${제목}\n${번호(안내)}`), { 읽은: { terms: 번호(안내) }, 남은: [] }, 제목);
  for (const 차례 of [[1, 2, 3, 4, 6, 7], [1, 2, 4, 5, 6, 7], [10, 11, 12, 13, 14, 15]]) assert.deepEqual(읽기(['커트', '염색', '펌', '매직', '클리닉', '두피'].map((줄, i) => `${차례[i]}. ${줄} ${i + 2}0,000원`).join('\n')).읽은, {}, String(차례));
  assert.deepEqual(읽기(`${번호(적은.slice(9), 9)}\n손님 문자: 토요일도 해요?\n내 답장: 네, 열어요.`), { 읽은: Object.fromEntries(적은.slice(9).map((줄, i) => [IDS[9 + i], 줄])), 남은: ['손님 문자: 토요일도 해요?', '내 답장: 네, 열어요.'] });
  const 비운 = 적은.map((줄, i) => ({ 2: '(빈칸)', 4: '확인 필요' })[i] ?? 줄);
  assert.deepEqual(읽기(번호(비운)).읽은, Object.fromEntries(적은.map((줄, i) => [IDS[i], 줄]).filter((_, i) => i !== 2 && i !== 4)), '비운 칸이 보인다');
  // 번호를 붙인 상품 목록은 가게 이름이나 하는 일로 읽지 않는다. 메모장은 다음 번호를 저절로 붙여 둔다
  const 상품 = '아메리카노 라떼 모카 녹차 홍차 케이크 쿠키 빵 잼 우유 주스 물 차 떡 죽 국'.split(' ');
  assert.deepEqual(읽기(번호(상품)).읽은, {}); assert.deepEqual(읽기(`${번호(상품.slice(0, 5))}\n6. `).읽은, {}); assert.equal(읽기(번호(상품.map(줄 => `${줄} 4,000원`))).읽은.name, undefined);
});

const 인쇄 = i => [`${i + 1} ${LINES[i].label}`, LINES[i].ask, LINES[i].eg], 칸 = (i, 말, 사이 = '\n') => [...인쇄(i), ...(말 ? [말] : [])].join(사이);
const 모두 = [...IDS.slice(0, 16).keys()], 가득 = ['한땀 수선집', '옷 고쳐 주는 동네 수선집', '아끼던 옷을 다시 입게', '바지 기장, 지퍼 갈기', '바지 6,000원', '교복 산 학생', '너무 짧아질까 봐', '핀을 꽂아 맞춘다', '8년째 같은 자리', '입어 보러 오기', '시장 골목 간판', '네, 해 놓을게요', '깨끗한 흰 벽', '최저가라는 말', '역 앞 세탁소', '월~토 10시에서 19시'];
const 한장 = (글들, 빈 = []) => Object.fromEntries(글들.map((글, i) => [IDS[i], 글]).filter(([, 글], i) => 글 && !빈.includes(i)));

test('어느 줄의 답인지 알 수 없는 활동지 글은 아무 칸에도 넣지 않고 남은 글로 돌려준다', () => {
  // 휴대폰의 글자 인식은 왼쪽 인쇄 글을 먼저 다 적고 오른쪽 답을 몰아 준다. 줄마다 한 칸씩 띄거나 한 번도 띄지 않는다
  const 적은 = Object.values(답);
  for (const 사이 of ['\n\n', '\n']) {
    const 몰아 = [...[0, 1, 2, 3, 4].flatMap(인쇄), ...적은.slice(0, 4), ...[5, 6].flatMap(인쇄), 적은[4], ...[7, 8].flatMap(인쇄)].join(사이);
    assert.deepEqual(읽기(몰아).읽은, {}, 사이.length === 2 ? '띄어 적은 글' : '붙여 적은 글');
    assert.deepEqual(읽기(몰아).남은.join('\n'), 적은.slice(0, 5).join('\n'));
  }
  // 정리해 준 쪽이 인쇄된 글과 손글씨를 갈라 모은 글. 띄기와 제목은 저마다 다르다
  const 앞면 = 모두.slice(0, 9), 뒷면 = 모두.slice(9), 글 = (쪽, 사이) => 쪽.map(i => 칸(i)).join(사이), 답들 = 쪽 => 쪽.map(i => 가득[i]);
  for (const [이름, 몰린] of Object.entries({
    '번호마다 띄고 답은 끝에': `${글(모두, '\n\n')}\n${가득.join('\n')}`,
    '번호마다 띄고 답도 하나씩 띄고': [글(앞면, '\n\n'), ...답들(앞면), 글(뒷면, '\n\n'), ...답들(뒷면)].join('\n\n'),
    '제목을 굵게': `**우리 가게 한 장**\n${글(앞면, '\n')}\n${답들(앞면).join('\n')}`,
    '두 제목으로 가름': `## 인쇄된 글\n${글(모두, '\n')}\n\n## 손글씨\n${가득.map(줄 => `- ${줄}`).join('\n')}`,
    '면마다 이름표를 달아': [앞면, 뒷면].map((쪽, k) => `# ${k ? '뒷' : '앞'}면\n${글(쪽, '\n')}\n손글씨:\n${답들(쪽).join('\n')}`).join('\n'),
    '답이 저마다 제 이름 위에': 모두.map(i => `${가득[i]}\n${칸(i)}`).join('\n\n'),
  })) assert.deepEqual(읽기(몰린).읽은, {}, 이름);
});

test('비워 둔 칸에 옮긴 쪽의 끝인사나 쪽 제목을 넣지 않는다', () => {
  const 글 = (빈, 사이말, 끝말) => [모두.slice(0, 9).map(i => 칸(i, i !== 빈 && 가득[i])).join('\n\n'), 사이말, 모두.slice(9).map(i => 칸(i, i !== 빈 && 가득[i])).join('\n\n'), 끝말].filter(Boolean).join('\n\n');
  for (const 말 of ['원하시면 표로 정리해 드릴게요.', '빈칸은 16번입니다.', '답장 1\n바지 얼마예요?\n6,000원입니다']) assert.deepEqual(읽기(글(15, '', 말)).읽은, 한장(가득, [15]), 말);
  for (const 말 of ['**뒷면 (10~16번)**', '사진 2 (뒷면)', '=== 뒷면 ===', '뒷장']) assert.deepEqual(읽기(글(8, 말)).읽은, 한장(가득, [8]), 말);
  const 목록 = 가득.map((줄, i) => `**${i + 1}. ${LINES[i].label}**\n${i === 15 ? '(빈칸)' : 줄}`).join('\n\n');
  assert.deepEqual(읽기(`${목록}\n\n원하시면 표로 정리해 드릴게요.`), { 읽은: 한장(가득, [15]), 남은: ['원하시면 표로 정리해 드릴게요.'] });
  assert.deepEqual(읽기(`| 번호 | 항목 | 적은 내용 |\n|---|---|---|\n${가득.map((줄, i) => `| ${i + 1} | ${LINES[i].label} | ${i === 15 ? '' : 줄} |`).join('\n')}\n\n빈칸은 16번입니다.`).읽은, 한장(가득, [15]));
});

test('번호와 이름, 물음을 달리 옮긴 활동지도 제 줄로 읽는다', () => {
  const 바꿈 = (i, 이름) => 모두.map(k => 칸(k, 가득[k]).replace(...(k === i ? [LINES[i].label, 이름] : ['', '']))).join('\n');
  for (const [i, 이름] of [[3, '파는 겻'], [4, '갑'], [4, '가격'], [1, '업종'], [6, '고민']]) assert.deepEqual(읽기(바꿈(i, 이름)).읽은, 한장(가득), 이름);
  assert.deepEqual(읽기(모두.map(i => 칸(i, 가득[i]).replace(/^\d+/, String.fromCharCode(0x2460 + i))).join('\n\n')).읽은, 한장(가득), '동그라미 번호');
  assert.deepEqual(읽기(모두.map(i => `Q${i + 1}. ${LINES[i].label} (${LINES[i].ask}): ${가득[i]}`).join('\n')).읽은, 한장(가득), 'Q1');
  for (const [물음, 대답] of [['Q. ', 'A. '], ['Q: ', 'A: '], ['**Q.** ', '**A.** '], ['질문: ', '답변: ']]) {
    const 글 = 적은 => 모두.map(i => `${i + 1}. ${LINES[i].label}\n${물음}${LINES[i].ask}\n예시: ${LINES[i].eg}${적은.includes(i) ? `\n${대답}${가득[i]}` : ''}`).join('\n\n');
    assert.deepEqual(읽기(글([])), { 읽은: {}, 남은: [] }, 물음); assert.deepEqual(읽기(글([0, 4, 15])).읽은, { name: 가득[0], price: 가득[4], terms: 가득[15] }, 물음);
  }
  // 이름 옆에 적은 답, 답에 적은 번호 목록, 사진에 덜 잡힌 보기
  assert.deepEqual(읽기(모두.map(i => `${i + 1} ${LINES[i].label} ${가득[i]}\n${LINES[i].ask}\n${LINES[i].eg}`).join('\n')).읽은, 한장(가득));
  const 목록 = '1. 이름 자수\n2. 와펜 자수\n3. 로고 자수';
  assert.deepEqual(읽기(모두.map(i => 칸(i, i === 3 ? 목록 : 가득[i])).join('\n\n')).읽은, { ...한장(가득), goods: 목록 });
  for (const 조각 of ['1호 43,000원, 2호 58,000원, 그림 추가 5,000원', '작은 케이크 22,000원, 1호 43,000원', '작은 케이크 22,000원, 2호 58,000원, 그림 추가 5,000원'])
    assert.deepEqual(읽기(모두.map(i => 칸(i, 가득[i])).join('\n').replace(LINES[4].eg, 조각)).읽은, 한장(가득), 조각);
});

test('번호와 이름으로 정리한 글에서 적은 말을 바꾸거나 버리지 않는다', () => {
  const 넷 = '1. 이름: 봄날\n2. 하는 일: 꽃집\n4. 파는 것: 꽃다발\n5. 값: ', 바탕 = { name: '봄날', type: '꽃집', goods: '꽃다발' };
  for (const 값 of ['-5,000원', '10%', '3.3%', '8', '커트\n8\n펌\n15']) assert.deepEqual(읽기(넷 + 값), { 읽은: { ...바탕, price: 값 }, 남은: [] }, 값);
  for (const 줄 of ['전화: 010-0000-0000', '계좌번호: 000-000-000000', '이메일: shop@example.invalid', '인스타: @bom', '대표: 가상인물']) assert.deepEqual(읽기(`${넷}3만원\n${줄}`), { 읽은: { ...바탕, price: '3만원' }, 남은: [줄] }, 줄);
  for (const [id, 말] of [['worry', '질문: 주차 되나요?'], ['tone', '예: 네, 됩니다'], ['line', '「달지 않아요」'], ['terms', '적은 날 이후 7일'], ['way', `${LINES[10].eg}, 인스타그램`]])
    assert.equal(읽기(LINES.slice(0, 16).map((l, i) => `${i + 1}. ${l.label}: ${l.id === id ? 말 : 가득[i]}`).join('\n')).읽은[id], 말);
  // 묻는 말은 빼고 보기만 함께 옮긴 글
  assert.deepEqual(읽기(모두.map(i => `${i + 1}. ${LINES[i].label}\n- 보기: ${LINES[i].eg}\n- 답: ${가득[i]}`).join('\n\n')), { 읽은: 한장(가득), 남은: [] });
  assert.deepEqual(읽기(`| 번호 | 항목 | 보기 | 적은 내용 |\n|---|---|---|---|\n${모두.map(i => `| ${i + 1} | ${LINES[i].label} | ${LINES[i].eg} | ${가득[i]} |`).join('\n')}`), { 읽은: 한장(가득), 남은: [] });
});

test('한쪽만 옮긴 표와 이름표로 갈라 적은 글에서도 인쇄된 물음을 답으로 읽지 않는다', () => {
  const 표 = (번호들, 줄, 머리) => [머리, ...번호들.map(i => `| ${i + 1} | ${LINES[i].label} | ${줄(i)} |`)].join('\n'), 뒤 = 모두.slice(9), 앞빔 = 모두.slice(0, 9);
  const 물음표 = 답들 => 표(뒤, i => `${LINES[i].ask} | ${LINES[i].eg} | ${답들[i] ?? ''}`, '| 번호 | 항목 | 질문 | 보기 | 손글씨 |\n|---|---|---|---|---|');
  assert.deepEqual([읽기(물음표([])).읽은, 읽기(물음표(가득)).읽은], [{}, 한장(가득, 앞빔)]);
  for (const [인쇄표, 손] of [['인쇄: ', '손글씨: '], ['[인쇄] ', '[손글씨] '], ['인쇄된 글: ', '손글씨: ']]) for (const 사이 of ['\n', '\n\n'])
    assert.deepEqual(읽기(모두.map(i => `${i + 1}. ${LINES[i].label}\n${인쇄표}${LINES[i].ask} ${LINES[i].eg}\n${손}${가득[i]}`).join(사이)), { 읽은: 한장(가득), 남은: [] }, 인쇄표);
});

test('연락처와 계좌번호는 활동지에 적었어도 보내는 칸에 넣지 않고 남은 글로 돌려준다', () => {
  const 메모 = ['상호: 꽃마루', '업종: 꽃집', '소개: 매일 새 꽃', '상품: 장미', '가격: 3만원', '예약: 하루 전', '주차: 두 대', '연락처: 010-0000-0000', '계좌번호: 000-00-0000'].map((줄, i) => `${i + 1}. ${줄}`).join('\n');
  assert.deepEqual(읽기(메모), { 읽은: { name: '꽃마루', type: '꽃집', line: '매일 새 꽃', goods: '장미', price: '3만원', terms: '예약: 하루 전\n주차: 두 대' }, 남은: ['8. 연락처: 010-0000-0000', '9. 계좌번호: 000-00-0000'] });
  for (const 연락 of ['전화: 010-0000-0000', '전화 010-0000-0000', '계좌번호\n국민 000-00-0000', '대표자: 가상인물', '이메일: shop@example.invalid']) {
    const { 읽은, 남은 } = 읽기(모두.map(i => 칸(i, i === 15 ? `월~토 10시~19시\n${연락}\n주차 두 대` : 가득[i])).join('\n\n'));
    assert.deepEqual([읽은.terms, 남은.join('\n')], ['월~토 10시~19시\n주차 두 대', 연락]);
  }
  // 바라는 행동과 알게 되는 길, 파는 것과 근거에 적은 같은 이름은 그 칸의 답이다
  const 둔답 = { 3: '블로그: 월 30만원', 8: '네이버: 별점 4.9, 후기 210개', 9: '전화: 010-0000-0000', 10: '인스타그램 @hanttam' }, 섞음 = 가득.map((글, i) => 둔답[i] ?? 글);
  assert.deepEqual(읽기(모두.map(i => 칸(i, 섞음[i])).join('\n\n')), { 읽은: 한장(섞음), 남은: [] });
});

test('적은 부호와 묶음표, 한 낱말로 적은 답을 그대로 둔다', () => {
  for (const 값 of ['-10%', '-5,000원', '-₩2,000', '① 10% 할인', '서비스', '가격']) for (const 물음 of [true, false]) for (const 표시 of ['', '손글씨: ', '- ']) {
    const 글들 = 가득.map((글, i) => i === 7 ? 값 : 글);
    assert.deepEqual(읽기(모두.map(i => 물음 ? 칸(i, 표시 + 글들[i]) : `${i + 1}. ${LINES[i].label}\n${표시}${글들[i]}`).join('\n\n')).읽은, 한장(글들), JSON.stringify([값, 물음, 표시]));
  }
  // 답마다 대괄호로 감싸 옮겼으면 벗기고, 한두 칸만 그러면 빈칸이나 못 읽은 글자를 알린 말이다
  const 못읽음 = ['[글씨가 흐려 읽기 어려움]', '(판독 불가)', '[비워 두심]'];
  for (const 물음 of [true, false]) assert.deepEqual(읽기(모두.map(i => `${물음 ? 인쇄(i).join('\n') : `${i + 1}. ${LINES[i].label}`}\n손글씨: [${i === 6 ? '빈칸' : 가득[i]}]`).join('\n\n')).읽은, 한장(가득, [6]));
  for (const 말 of 못읽음) assert.deepEqual(읽기(모두.map(i => 칸(i, i === 6 ? 말 : 가득[i])).join('\n\n')), { 읽은: 한장(가득, [6]), 남은: [] }, 말);
  assert.equal(readSheetText(sheetText({ name: '공백', type: '카페' }, { date: '2026-12-26' })).name, '공백');
});

test('한쪽만 몰리거나 번호 위에 붙은 답은 넣지 않고, 마지막 번호에 이름표를 달아 적은 답은 넣는다', () => {
  const 몰림 = (시작, 끝, 다른) => [모두.map(i => 칸(i, i === 끝 ? 가득.slice(시작, 끝 + 1).join('\n') : i === 다른 && `손글씨: ${가득[i]}`)).join('\n\n'), 가득.slice(시작, 끝 + 1)];
  for (const [시작, 끝, 다른] of [[9, 15, 0], [9, 15, 3], [0, 8, 9], [0, 8, 11]]) { const [글, 몰린] = 몰림(시작, 끝, 다른); assert.deepEqual(읽기(글), { 읽은: { [IDS[다른]]: 가득[다른] }, 남은: 몰린 }); }
  for (const i of [8, 15]) assert.deepEqual(읽기(모두.map(k => 칸(k, k === i && `손글씨: ${가득[i]}`)).join('\n\n')), { 읽은: { [IDS[i]]: 가득[i] }, 남은: [] });
  const 앞만 = 가득.map((글, i) => i < 9 ? 글 : i === 15 ? '월~토 10시~19시\n주차 두 대' : '');
  assert.deepEqual(읽기(모두.map(i => 칸(i, 앞만[i])).join('\n\n')), { 읽은: 한장(앞만), 남은: [] });
  for (const 표시 of ['손글씨: ', '- ']) for (const 물음 of [true, false])
    assert.deepEqual(읽기(모두.map(i => `${표시}${가득[i]}\n${물음 ? 칸(i) : `${i + 1}. ${LINES[i].label}`}`).join('\n\n')), { 읽은: {}, 남은: 가득 }, 표시);
  assert.deepEqual(읽기(`${모두.map(i => `${i + 1}. ${LINES[i].label}`).join('\n')}\n${가득.join('\n')}`), { 읽은: {}, 남은: 가득 });
});

test('AI가 제 나름으로 묶어 정리해 준 글도 읽고, 모르는 이름의 줄과 뒷말은 칸에 섞지 않는다', () => {
  const 줄 = i => `${i + 1}. ${LINES[i].label}: ${가득[i]}`, 뒷말 = ['말투: 더 부드럽게 바꿔 드릴까요?', '값: 지퍼는 길이마다 다른지 알려 주세요'], 넷 = { name: 가득[0], price: 가득[4], worry: 가득[6], tone: 가득[11] };
  for (const 제목 of ['## 추가 확인이 필요한 사항', '**더 채우면 좋은 곳**', '**확인해 주세요**', '## 보여 주기 전에 확인할 것', '■ 아직 빈칸인 곳'])
    assert.deepEqual(읽기(`${모두.map(줄).join('\n')}\n\n${제목}\n${뒷말.map(말 => `- ${말}`).join('\n')}`), { 읽은: 한장(가득), 남은: [제목.replace(/[#*]+ ?/g, ''), ...뒷말] }, 제목);
  assert.match(읽기(`말투: 네, 됩니다\n\n**예약 전에 확인해 주세요**\n주차: 두 대`).읽은.terms, /주차: 두 대/, '손님에게 하는 말은 뒷말이 아니다');
  // 요약과 전체를 두 번 적은 글, 제목을 다듬은 글, 번호를 뒤에 단 글, 빈칸이라는 말을 저마다 달리 적은 글
  assert.deepEqual(읽기(`${모두.map(i => `${i + 1}. ${LINES[i].label}`).join('\n')}\n\n## 적은 내용\n${모두.map(줄).join('\n')}`).읽은, 한장(가득));
  const 다듬음 = { 3: '판매 메뉴', 4: '금액', 6: '손님이 자주 하는 걱정' };
  assert.deepEqual(읽기(모두.map(i => `**${i + 1}. ${다듬음[i] ?? LINES[i].label}**\n- ${가득[i]}`).join('\n\n')).읽은, 한장(가득));
  assert.deepEqual(읽기(모두.map(i => `- **${LINES[i].label} (${i + 1}번)**: ${가득[i]}`).join('\n')).읽은, 한장(가득));
  for (const 빈 of ['— (빈칸)', '— 빈칸', '(확인 필요)', '확인 필요 (16번까지 채운 뒤 작성)', '(빈칸, 16번까지 채운 뒤에 적는 칸)']) assert.deepEqual(읽기(모두.map(i => i % 3 ? 줄(i) : `${i + 1}. ${LINES[i].label}: ${빈}`).join('\n')).읽은, 한장(가득, 모두.filter(i => !(i % 3))), 빈);
  // 번호를 새로 붙여 묶은 글, 도형 제목, 나란한 이름표, 질문 열이 있는 표
  const 묶음 = `이름: ${넷.name}\n값: ${넷.price}\n손님의 걱정: ${넷.worry}\n말투: ${넷.tone}`.split('\n');
  const 표 = 쪽 => ['| 번호 | 항목 | 내용 |', '|---|---|---|', ...쪽.map(i => `| ${i + 1} | ${LINES[i].label} | ${가득[i]} |`)].join('\n');
  assert.deepEqual(읽기(`## 1. 가게 기본 정보\n\n${표(모두.slice(0, 5))}\n\n## 2. 손님과 고르는 까닭\n\n${표(모두.slice(5, 9))}\n\n## 3. 홍보와 말투\n\n${표(모두.slice(9, 15))}\n\n## 4. 운영 조건 (16번)\n\n- ${가득[15]}`).읽은, 한장(가득));
  assert.deepEqual(읽기(`■ 가게 이름\n${넷.name}\n\n■ 가격\n${넷.price}\n\n【손님의 걱정】\n${넷.worry}\n\n📍 말투\n${넷.tone}`).읽은, 넷);
  assert.deepEqual(읽기(`${묶음.map(말 => `- ${말}\n- 매장 규모: 열 평`).join('\n')}`), { 읽은: 넷, 남은: 묶음.map(() => '- 매장 규모: 열 평') });
  assert.deepEqual(읽기(`| 구분 | 내용 |\n|---|---|\n${묶음.map(말 => `| ${말.replace(': ', ' | ')} |\n| 매장 규모 | 열 평 |`).join('\n')}`).읽은, 넷);
  assert.deepEqual(읽기(`| 항목 | 질문 요지 | 작성 내용 |\n|---|---|---|\n${묶음.map(말 => `| ${말.replace(': ', ' | 무엇을 적나요 | ')} |`).join('\n')}`).읽은, 넷);
  // 「아래를 복사해 붙이세요」라며 글 상자에 담아 준 글
  assert.deepEqual(읽기(`정리했습니다. 아래를 복사하세요.\n\n\`\`\`\n${묶음.join('\n')}\n\`\`\`\n\n값: 지퍼는 길이마다 다른가요?`), { 읽은: 넷, 남은: ['정리했습니다. 아래를 복사하세요.', '값: 지퍼는 길이마다 다른가요?'] });
});

test('이름을 제 말로 바꾸거나 다른 칸의 이름을 단 줄에서도 답을 잃거나 엉뚱한 칸에 넣지 않는다', () => {
  const 앞 = { name: '봄날', type: '꽃집', goods: '꽃다발' }, 뒤 = { worry: '당일 되나요?', why: '당일 배송' }, 다섯 = { ...앞, price: '3만원', ...뒤 };
  const 여섯 = '1. 이름: 봄날\n2. 하는 일: 꽃집\n4. 파는 것: 꽃다발\n5. 값: 3만원\n7. 손님의 걱정: 당일 되나요?\n8. 고르는 까닭: 당일 배송';
  const 다섯째 = 줄 => 여섯.replace('5. 값: 3만원', 줄), 사이 = 줄 => 여섯.replace('\n7.', `\n${줄}\n7.`), 제목꼴 = 글 => 글.replace(/^(\d+\. [^:\n]+): /gm, '## $1\n');
  for (const [글, 읽은, 남은 = []] of [
    // 번호 뒤에 이름 없이 답만 적은 줄과, 활동지에 없는 이름이나 다른 칸의 이름을 단 줄
    [다섯째('5. 25,000원'), { ...다섯, price: '25,000원' }],
    [다섯째('5. 소형: 2만원, 대형: 5만원'), { ...다섯, price: '소형: 2만원, 대형: 5만원' }],
    [다섯째('5. 기본 가격 3만원\n추가 한 송이 3천원'), { ...다섯, price: '기본 가격 3만원\n추가 한 송이 3천원' }],
    [제목꼴(여섯).replace('## 5. 값\n3만원', '## 5. 기본 가격 3만원\n추가 한 송이 3천원'), { ...다섯, price: '기본 가격 3만원\n추가 한 송이 3천원' }],
    [사이('6. 주요 고객: 직장인'), { ...다섯, who: '직장인' }],
    [사이('6. 매장 규모: 열 평'), 다섯, ['6. 매장 규모: 열 평']],
    [사이('6. 영업시간: 10~19시'), { ...다섯, terms: '영업시간: 10~19시' }],
    // 번호 없이 다른 칸의 이름표를 단 줄은 그 칸으로 간다. 걱정과 까닭에 하나씩 꼽은 말은 그 칸의 답이다
    [사이('영업시간: 10시~19시\n말투: 네, 됩니다'), { ...다섯, tone: '네, 됩니다', terms: '영업시간: 10시~19시' }],
    [`${여섯}\n가격: 저렴하다\n분위기: 아늑하다`, { ...다섯, why: '당일 배송\n가격: 저렴하다\n분위기: 아늑하다' }],
    [`${여섯}\n16. 운영 조건: 일요일 휴무\n\n## 요약\n휴무: 일요일`, { ...다섯, terms: '일요일 휴무' }, ['휴무: 일요일']],
    // 뒷면을 번호 없이, 번호를 다시 붙여, 표로 적은 글
    ...['## 사진 2 (뒷면)\n바라는 행동: 전화 예약\n말투: 다정하게', '\n## 뒷면\n1. 바라는 행동: 전화 예약\n2. 말투: 다정하게', '\n## 두 번째 사진\n| 항목 | 작성 내용 |\n|---|---|\n| 바라는 행동 | 전화 예약 |\n| 말투 | 다정하게 |']
      .map(뒷면 => [`${여섯}\n${뒷면}`, { ...다섯, act: '전화 예약', tone: '다정하게' }]),
    // 용도를 덧붙인 전화번호와, 대답을 적은 뒤의 계좌번호는 어느 칸에도 넣지 않는다
    [사이('전화: 010-0000-0000 (예약 전용)'), 다섯, ['전화: 010-0000-0000 (예약 전용)']],
    [사이('메일: order@example.invalid (주문용)'), 다섯, ['메일: order@example.invalid (주문용)']],
    [`${여섯}\n10. 바라는 행동: 예약금 입금\n계좌번호: 000-000-000000`, { ...다섯, act: '예약금 입금' }, ['계좌번호: 000-000-000000']],
    ['상호: 봄날\n바라는 행동: 전화: 010-0000-0000\n계좌번호: 000-000-000000', { name: '봄날', act: '전화: 010-0000-0000' }, ['계좌번호: 000-000-000000']],
    // 매출은 근거 칸에서만 답이다
    ['상호: 봄날\n근거\n월매출: 300만원', { name: '봄날', proof: '월매출: 300만원' }],
    ['상호: 봄날\n운영 조건: 일요일 휴무\n월매출: 300만원', { name: '봄날', terms: '일요일 휴무' }, ['월매출: 300만원']],
    // 까닭을 붙인 「확인 필요」는 적은 그대로 그 칸에 둔다. 종이와 글씨 이야기면 옮긴 쪽이 알린 말이라 남은 글로 보여 준다
    ['상호: 봄날\n가격: 확인 필요 (장미는 3만원 확정)', { name: '봄날', price: '확인 필요 (장미는 3만원 확정)' }],
    [다섯째('5. 값: 확인 필요 (장미는 3만원 확정)'), { ...다섯, price: '확인 필요 (장미는 3만원 확정)' }],
    [다섯째('5. 값: 확인 필요 (글씨가 흐림)'), { ...다섯, price: undefined }, ['확인 필요 (글씨가 흐림)']],
    // 도형과 꺾쇠로 단 제목, 같은 이모지를 단 목록, 해시태그
    ['<상호>\n봄날\n<메뉴>\n💐 꽃다발\n💐 포장\n💐 배달', { name: '봄날', goods: '💐 꽃다발\n💐 포장\n💐 배달' }],
    ['■ 이름\n봄날\n■ 메뉴\n꽃다발\n■ 가격\n3만원\n\n## 추가 확인이 필요한 사항\n- 가격: 5만원 맞나요?', { ...앞, type: undefined, price: '3만원' }, ['추가 확인이 필요한 사항', '가격: 5만원 맞나요?']],
    [사이('6. 손님: 직장인\n#당일배송 #꽃다발'), { ...다섯, who: '직장인\n#당일배송 #꽃다발' }],
  ]) assert.deepEqual(읽기(글), { 읽은: cleanSheet(읽은), 남은 }, 글);
  // 내보낸 글의 「확인 필요 (…)」는 그대로 돌아오고, 「친절한 설명」은 표의 머리줄이 아니라 답이고, 「작성 예시」 열은 답이 아니다
  const 미정 = { name: '봄날', price: '확인 필요 (주말 할증 10%)' };
  assert.deepEqual(readSheetText(sheetText(미정, { date: '2026-12-26' })), 미정);
  assert.deepEqual(readSheetText('| 항목 | 작성 내용 |\n|---|---|\n| 이름 | 봄날 |\n| 강점 | 친절한 설명 |'), { name: '봄날', why: '친절한 설명' });
  for (const 열 of ['작성 예시', '참고 예시', '인쇄된 보기', '질문'])
    assert.deepEqual(readSheetText(`| 항목 | ${열} | 작성 내용 |\n|---|---|---|\n${모두.slice(0, 6).map(i => `| ${LINES[i].label} | 케이크 ${i} | ${가득[i]} |`).join('\n')}`), 한장(가득.slice(0, 6)), 열);
});

test('비워 둔 칸에는 칸의 이름이나 빈칸이라는 말, 옮긴 쪽의 제안을 넣지 않고 연락처와 비고는 남은 글로 돌려준다', () => {
  const 답들 = { name: '봄날', type: '꽃집', goods: '꽃다발', price: '3만원', worry: '당일 되나요?', why: '당일 배송' };
  const 여섯 = '1. 이름: 봄날\n2. 하는 일: 꽃집\n4. 파는 것: 꽃다발\n5. 값: 3만원\n7. 손님의 걱정: 당일 되나요?\n8. 고르는 까닭: 당일 배송';
  const 사이 = 줄 => 여섯.replace('\n7.', `\n${줄}\n7.`), 제목꼴 = 글 => 글.replace(/^(\d+\. [^:\n]+): /gm, '## $1\n'), 표 = (...줄들) => 줄들.map((줄, i) => `| ${줄.join(' | ')} |${i ? '' : `\n|${줄.map(() => '---').join('|')}|`}`).join('\n');
  for (const 말 of ['비어 있습니다.', '미작성 (나중에 적기)', '빈칸 — 나중에 채워 주세요', '작성되지 않음', '손글씨 없음', '추가 작성 필요', '주로 어떤 손님이 무슨 일로 찾는지 적는 칸', '예) 동네 주민'])
    assert.equal(readSheetText(사이(`6. 주 손님: ${말}`)).who, undefined, 말);
  const 줄들 = [[1, '이름', '가게 이름', '봄날'], [2, '하는 일', '무엇을 하는 가게인지', '꽃집'], [4, '파는 것', '주로 파는 것', '꽃다발'], [5, '값', '기본 가격', '3만원'], [7, '손님의 걱정', '자주 묻는 점', '당일 되나요?'], [8, '고르는 까닭', '칭찬받는 점', '당일 배송']];
  for (const [글, 읽은, 남은 = []] of [
    // 값 없이 이름만 적은 줄은 비워 둔 칸이다. 「친절한 말투」는 답이다
    [`${사이('6. 주요 고객:')}\n9. 확인된 근거 —\n12. 친절한 말투\n16. 운영 안내:`, { ...답들, tone: '친절한 말투' }],
    [`${제목꼴(여섯)}\n\n## 9. 확인된 근거\n\n## 10. 손님에게 바라는 행동\n`, 답들],
    [표(['번호', '항목', '내용'], [1, '이름', '봄날'], [2, '하는 일', '꽃집'], [3, '소개', ''], [4, '파는 것', '꽃다발'], [5, '가격', ''], [6, '주요 고객', '']), { name: '봄날', type: '꽃집', goods: '꽃다발' }],
    // 번호가 이미 나온 칸과 답장 칸에는 뒤에 덧붙인 말을 넣지 않는다. 이름표만 단 뒷면은 아랫줄까지 그 칸이다
    [`${사이('6. 주 손님: (빈칸)')}\n\n이렇게 적으시면 어떨까요?\n- 주 손님: 퇴근길 직장인\n- 한 줄 소개(제안): 매일 봄`, 답들, ['이렇게 적으시면 어떨까요?', '주 손님: 퇴근길 직장인', '한 줄 소개(제안): 매일 봄']],
    [`${여섯}\n\n손님에게 보낼 답장 셋\n손님: 토요일에 될까요\n답장: 네, 됩니다`, 답들, ['손님: 토요일에 될까요', '답장: 네, 됩니다']],
    [`${여섯}\n운영 조건: 월요일 휴무\n알게 되는 길: 네이버\n인스타그램\n말투:\n전화: 010-0000-0000`, { ...답들, way: '네이버\n인스타그램', terms: '월요일 휴무' }, ['전화: 010-0000-0000']],
    [`\`\`\`\n${여섯}\n\`\`\`\n\n뒷면입니다.\n\n\`\`\`\n10. 바라는 행동: 전화 예약\n16. 운영 조건: 월요일 휴무\n\`\`\``, { ...답들, act: '전화 예약', terms: '월요일 휴무' }, ['뒷면입니다.']],
    // 줄마다 이모지를 단 목록의 「🎁 포장」은 메뉴고, 아랫줄이 대답이면 제목이다
    ['🌸 상호\n봄날\n📋 메뉴\n💐 꽃다발\n🎁 포장\n🚚 배달\n⏰ 영업시간\n10시~19시', { name: '봄날', goods: '💐 꽃다발\n🎁 포장\n🚚 배달', terms: '영업시간: 10시~19시' }],
    ['상호: 봄날\n강점\n🅿️ 주차\n말투: 네, 됩니다', { name: '봄날', why: '🅿️ 주차', tone: '네, 됩니다' }],
    // 표에서 물음의 열은 빼고 비고의 열은 남은 글로 보여 준다. 화면에서 긁어 온 표는 칸 사이가 탭이다
    [표(['번호', '항목', '질문', '사장님 답변'], ...줄들), 답들],
    [['번호\t항목\t질문\t기재 내용', ...줄들.map(줄 => 줄.join('\t'))].join('\n'), 답들],
    [표(['번호', '항목', '작성 내용', '비고'], ...줄들.map(([no, 이름, , 답]) => [no, 이름, 답, no === 5 ? '숫자가 흐림' : '작성됨'])), 답들, ['값: 숫자가 흐림']],
    // 연락처는 이름표가 없거나 달라도 값으로 가린다. 대괄호로 감싸 옮긴 답은 버리지 않고 보여 준다
    ...['문의: 010-0000-0000', '매장 전화 02-000-0000', '입금 계좌: 국민 000000-01-000000', 'shop@example.invalid'].map(줄 => [`상호: 봄날\n가격: 3만원\n${줄}\n배달비 3천원`, { name: '봄날', price: '3만원\n배달비 3천원' }, [줄]]),
    [여섯.replace('5. 값: 3만원', '5. 값: [3만원?]'), { ...답들, price: undefined }, ['[3만원?]']],
    // 답을 다 적은 표 뒤에 이어진 빈칸 안내
    [`${표(['번호', '항목', '작성된 내용'], ...줄들.map(([no, 이름, , 답]) => [`**${no}**`, `**${이름}**`, 답]))}\n\n### 2. 추가로 채워야 할 빈칸 안내\n* **6. 주 손님:** 주로 어떤 손님이 무슨 일로 찾는지`, 답들, ['2. 추가로 채워야 할 빈칸 안내', '6. 주 손님: 주로 어떤 손님이 무슨 일로 찾는지']],
  ]) assert.deepEqual(읽기(글), { 읽은: cleanSheet(읽은), 남은 }, 글);
});

test('「확인 필요」라고 적은 칸은 할 일까지 적은 그대로 두고, 그 칸 때문에 다른 칸을 비우지 않는다', () => {
  // 수업에서는 모르는 칸에 「확인 필요」라고 적고 그 옆에 가게에 가서 세어 볼 것을 적으라고 읽어 준다. 표시가 떨어지면 이미 확인한 답처럼 읽힌다
  const 할일 = '장부에서 11월 바지 수 세기', 꼴들 = {
    '활동지 글 통째': 글들 => 종이(Object.fromEntries(글들.map((글, i) => [IDS[i], 글]))), '띄지 않은 글': 글들 => 모두.map(i => 칸(i, 글들[i])).join('\n'),
    '번호와 이름': 글들 => 글들.map((글, i) => `${i + 1}. ${LINES[i].label}: ${글}`).join('\n'), '제목 아래': 글들 => 글들.map((글, i) => `**${i + 1}. ${LINES[i].label}**\n${글}`).join('\n\n'),
  };
  const 바꿔 = (i, 말) => 가득.map((글, k) => (k === i ? 말 : 글));
  for (const [꼴, 글] of Object.entries(꼴들)) for (const i of [4, 8, 15]) {
    for (const 말 of [`확인 필요, ${할일}`, `확인 필요 ${할일}`, `확인 필요 (${할일})`, `확인 필요. ${할일}`, `확인 필요 - ${할일}`, `확인 필요\n${할일}`, `${가득[i]}\n지퍼 기준 확인 필요`, `${가득[i]}\n지퍼 기준\n확인 필요`])
      assert.deepEqual(읽기(글(바꿔(i, 말))), { 읽은: 한장(바꿔(i, 말)), 남은: [] }, `${꼴} ${i + 1}번 「${말}」`);
    for (const 말 of ['확인 필요 (16번까지 채운 뒤 작성)', '확인 필요 - 글씨가 흐림']) assert.deepEqual(읽기(글(바꿔(i, 말))), { 읽은: 한장(가득, [i]), 남은: [말] }, `${꼴} ${i + 1}번 「${말}」`);
    assert.deepEqual(읽기(글(바꿔(i, '확인 필요'))), { 읽은: 한장(가득, [i]), 남은: [] }, `${꼴} ${i + 1}번 네 글자만`);
  }
  // 메모장에 적은 글과, 우리 화면이 내보낸 글
  assert.deepEqual(읽기(`상호: 봄날\n확인한 근거: 확인 필요\n${할일}\n환불: 확인 필요\n주차:\n확인 필요\n배달: 안 함\n계좌: 확인 필요`), { 읽은: { name: '봄날', proof: `확인 필요\n${할일}`, terms: '환불: 확인 필요\n주차: 확인 필요\n배달: 안 함' }, 남은: ['계좌: 확인 필요'] });
  const 내보낼 = { name: '봄날', price: '바지 6,000원\n지퍼\n확인 필요', proof: `확인 필요\n${할일}` };
  assert.deepEqual(읽기(sheetText(내보낼, { date: '2026-12-26' })), { 읽은: 내보낼, 남은: [] });
});

test('활동지가 아닌 글은 전처럼 읽는다', () => {
  assert.deepEqual(readSheetText(`${TITLE}\n\n이름: 봄날\n파는 것:\n  1. 커트\n  2. 펌\n  3. 염색\n  4. 매직\n  5. 클리닉\n  6. 두피`), { name: '봄날', goods: '1. 커트\n2. 펌\n3. 염색\n4. 매직\n5. 클리닉\n6. 두피' });
  const 조건 = { terms: ['월요일 휴무', '이틀 전 예약', '반려동물 안 됨', '현금과 카드', '주차 두 대'].map((줄, i) => `${i + 1}. ${줄}`).join('\n') };
  assert.deepEqual(readSheetText(sheetText(조건)), 조건);
  assert.deepEqual(readSheetText('| 메뉴 | 가격 |\n|---|---|\n| 아메리카노 | 4,000원 |\n| 라떼 | 4,500원 |'), { goods: '아메리카노 4,000원\n라떼 4,500원' });
  assert.deepEqual(readSheetText('이름: 봄날꽃집\n값: (빈칸)\n\n**뒷면**\n\n말투: 네, 됩니다'), { name: '봄날꽃집', tone: '네, 됩니다' }, '빈칸이라고 적은 칸에 아랫줄의 제목을 넣지 않는다');
  assert.deepEqual(readSheetText('상호: 봄날식당\n메뉴: [점심]\n제육볶음 9,000원\n김치찌개 8,000원'), { name: '봄날식당', goods: '제육볶음 9,000원\n김치찌개 8,000원' });
  for (const 더한 of [{ worry: LINES[4].ask }, { worry: `${LINES[4].ask}\n카드도 되나요?` }, { terms: '(환불하지 않음)' }, { terms: '(배달하지 않음)' }]) { const 장 = { name: '봄날꽃집', goods: '꽃다발', price: '3만원', ...더한 }; assert.deepEqual(readSheetText(sheetText(장, { date: '2026-12-26' })), cleanSheet(장)); }
  // 보기와 같은 말을 답으로 적은 가게
  assert.deepEqual(읽기(`11 알게 되는 길\n${LINES[10].ask}\n${LINES[10].eg}\n${LINES[10].eg}`).읽은, { way: LINES[10].eg });
});

test('아주 긴 글을 붙여도 멈추지 않는다', () => {
  const 물음 = LINES[0].ask, 시작 = performance.now(), 셋 = '1. 이름: 봄날\n2. 하는 일: 꽃집\n3. 한 줄 소개: 매일 봄\n';
  for (const 말 of ['손님에게 바로 보낼 답장 셋 ', LINES[0].eg, 물음, '\n']) readSheetText(셋 + 말.repeat(Math.floor(38000 / 말.length)), []);
  for (const 글 of ['(', '* ', '| ', '보기', ' ', '1 ', '\n', '「', '가'].map(말 => `${물음}${말.repeat(Math.floor(38000 / 말.length))}x${물음}`)) readSheetText(글, []);
  for (let i = 0; i < 20; i++) readSheetText(종이(답), []);
  assert.ok(performance.now() - 시작 < 4000, `${Math.round(performance.now() - 시작)}밀리초`);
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
