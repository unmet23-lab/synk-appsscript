/* 가게 한 장(packages/shop-sheet/shop-sheet.mjs)이 네 사업의 실제 칸, 책과 수업의 글과 맞는지 본다. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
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

test('수업 활동지와 솔리오가 내보낸 사업계획서를 읽는다', () => {
  assert.deepEqual(readSheetText('1. 상호: 연두지붕\n- **대표 상품** : 1호 케이크\n고민: ____\n\n[말투]\n다정하게\n짧게\n\n모르는 말\n유입 경로: 지도'),
    { name: '연두지붕', goods: '1호 케이크', tone: '다정하게\n짧게', way: '지도' });
  const canon = emptyCanon();
  for (const [칸, 값] of Object.entries(sheetTo('solio', 보기))) { const [묶음, 이름] = 칸.split('.'); if (canon[묶음]) canon[묶음][이름] = 값; }
  const 읽은 = readSheetText(canonToMarkdown(canon));
  for (const l of LINES) if (l.solio && l.solio !== 'promise.terms' && !['name', 'line'].includes(l.id)) assert.equal(읽은[l.id], 보기[l.id], l.label);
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
