'use strict';
/* 가게 숏폼 계획기(solio-shortform-planner) 회귀 시험 — 1차 교차검수 2절(B1~B10 · GB1~GB12 · CB1~CB8)과 GE13 */
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const os = require('node:os');
const fs = require('node:fs');
const P = require('../src/solio-shortform-planner.cjs');

const BRAND = P.brandFromManual({brandName: '콩카페', primary: '#FF6600', secondary: '#222222'});
const FACTS = {menuName: '딸기 라떼', price: '5,500원', feature: '창가 자리'};
const ASSETS = [{assetId: 'mascot0001', kind: 'mascot', sha256: 'a'.repeat(64)}, {assetId: 'photo00001', kind: 'store_photo', sha256: 'b'.repeat(64)}];
const TITLE_BLOCK = {lines: ['콩카페'], fontSize: 76, box: {x: 380, y: 640, w: 230, h: 147}};
const codeOf = fn => { try { fn(); return 'OK'; } catch (e) { return e.code + (e.rule ? ':' + e.rule : ''); } };

test('B1 · GB9: 정리(clean)는 하이픈과 ZWJ 이모지를 지우지 않고, 제어 · 방향 문자만 지운다', () => {
  assert.equal(P.clean('딸기-라떼 - 신메뉴'), '딸기-라떼 - 신메뉴');
  const chef = '봄날 \u{1F469}‍\u{1F373}';
  assert.equal(P.clean(chef), chef, 'ZWJ 보존');
  assert.equal(P.clean('a​b‮c⁦d﻿e\u0007f'), 'a b c d e f');
  assert.equal(P.brandFromManual({brandName: '봄-날 카페', primary: '#000000', secondary: '#FFFFFF'}).brandName, '봄-날 카페');
  assert.equal(P.checkFacts({menuName: '딸기-라떼', feature: '창가 자리'}).menuName, '딸기-라떼');
  assert.equal(codeOf(() => P.checkFacts({menuName: '딸기-라떼', feature: chef})), 'SHORTFORM_SUBTITLE_OVERFLOW', '번들 글꼴에 없는 이모지는 자막에 못 쓴다(GB7)');
});

test('GB9: 정리 전 원문에도 비밀 검사를 한다', () => {
  const secret = 'ghp_' + 'a'.repeat(30);
  assert.equal(codeOf(() => P.checkFacts({menuName: secret})), 'SECRET_IN_BRIEF');
  assert.equal(codeOf(() => P.checkBrief(secret)), 'SECRET_IN_BRIEF');
  assert.equal(P.brandFromManual({brandName: secret, primary: '#000000', secondary: '#FFFFFF'}), null);
  assert.equal(codeOf(() => P.buildPlan({preset: 'sf-cafe-15s', brief: '소식', facts: FACTS, brand: BRAND, assets: ASSETS, lastPhrase: secret})), 'SECRET_IN_BRIEF');
});

test('GB1 · CB1: 글자 고치기에서 그대로인 AI 자막은 source:ai를 유지하고, 바뀐 자막만 user가 된다', () => {
  const ai = ['따뜻한 겨울 신메뉴', '딸기 라떼 드셔 보세요', '한 잔 5,500원이에요', '창가 자리 있어요', '오늘 들러 주세요'];
  const plan = P.buildPlan({preset: 'sf-cafe-15s', brief: '새 메뉴 출시', facts: FACTS, brand: BRAND, assets: ASSETS, aiCaptions: ai});
  assert.equal(plan.aiCopyAdopted, true);
  const same = P.reviseCaptions(plan, {captions: {0: plan.cuts[0].caption.text}, accent: '#FFFFFF'});
  assert.equal(same.cuts[0].caption.source, 'ai', '그대로면 AI 유지');
  assert.equal(same.aiCopyAdopted, true);
  assert.equal(codeOf(() => P.reviseCaptions(plan, {captions: {0: plan.cuts[0].caption.text}})), 'VALUE', '바뀐 것이 없으면 고치기 아님');
  const changed = P.reviseCaptions(plan, {captions: {0: '겨울 소식이에요'}});
  assert.equal(changed.cuts[0].caption.source, 'user');
  assert.equal(changed.cuts[1].caption.source, 'ai');
});

test('GB2 · CB6 · B5: 숫자 확인은 전각 · 천 단위 쉼표 · 소수점 · 단위를 구분한다', () => {
  assert.deepEqual(P.numbersIn('１，５００원 ４．９점 1.5만원'), ['1500원', '4.9', '1.5만원']);
  const inputs = ['가격 1.5만원', '12.25 오픈', '1,2층 매장', '평점 4.9점', '15원 쿠폰', '12,000원'];
  const ok = t => { try { P.verifyAiCaptions([t], inputs); return true; } catch (e) { assert.equal(e.code, 'SHORTFORM_UNVERIFIED_FACT', t); return false; } };
  for (const t of ['1.5만원 특가', '1.5만 원', '단돈 1.5', '12월 25일 오픈', '1층과 2층', '평점 4.9', '15원 할인', '12000원', '１２,０００원']) assert.equal(ok(t), true, t);
  for (const t of ['15만원 특가', '1.5원', '1225', '49점', '15만원', '4.9만원', '9점', '120원']) assert.equal(ok(t), false, t);
  assert.equal(ok('5만원'), false, '입력에 없는 숫자');
});

test('GB3 · B6: 모든 컷(소개 · 본문 · 채움 · 끝 장면)의 factKeys를 자막 글에서 찾는다', () => {
  const plan = P.buildPlan({preset: 'sf-cafe-15s', brief: '딸기 라떼가 새로 나왔어요', facts: FACTS, brand: BRAND, assets: ASSETS, lastPhrase: '창가 자리에서 만나요'});
  assert.deepEqual(plan.cuts[0].caption.factKeys, ['menuName'], '소개 컷');
  assert.deepEqual(plan.cuts.at(-1).caption.factKeys, ['feature'], '끝 장면');
  assert.deepEqual(P.matchedFactKeys('딸기 라떼 5,500원', FACTS), ['menuName', 'price']);
  const r = P.reviseCaptions(plan, {captions: {4: '딸기 라떼 또 오세요'}});
  assert.deepEqual(r.cuts[4].caption.factKeys, ['menuName']);
});

test('GB4: 마스코트와 같은 SHA-256의 매장 사진은 고유 매장 사진으로 세지 않는다', () => {
  const assets = [{assetId: 'mascot0001', kind: 'mascot', sha256: 'a'.repeat(64)}, {assetId: 'photo00001', kind: 'store_photo', sha256: 'a'.repeat(64)}];
  assert.equal(codeOf(() => P.buildPlan({preset: 'sf-cafe-15s', brief: '소식', facts: FACTS, brand: BRAND, assets})), 'INSUFFICIENT_STORE_ASSETS');
});

test('GB5 · CB5 · B4 · GE13: 120프레임 정지는 정상 통과, 121프레임은 SHORTFORM_STATIC_FREEZE, 같은 그림을 다른 ID로 올려도 같은 화면 · 같은 주 배경으로 센다', () => {
  const cap = {lines: ['같은 화면'], fontSize: 64, box: {x: 300, y: 1180, w: 300, h: 100}, factKeys: []};
  const mk = (a, b, {sameSha = true} = {}) => {
    const rest = 450 - 90 - a - b, x = Math.floor(rest / 3);
    return {fps: 30, cuts: [
      {kind: 'content', primaryVisualId: 'p1', visualKind: 'store_photo', visualSha256: 'b', frames: a, caption: {...cap, factKeys: ['menuName']}},
      {kind: 'content', primaryVisualId: 'p1b', visualKind: 'store_photo', visualSha256: sameSha ? 'b' : 'c', frames: b, caption: {...cap, factKeys: ['price']}},
      {kind: 'content', primaryVisualId: 'm1', visualKind: 'mascot', visualSha256: 'm', frames: rest - 2 * x, caption: {...cap, lines: ['다른 화면 하나']}},
      {kind: 'content', primaryVisualId: 'p2', visualKind: 'store_photo', visualSha256: 'd', frames: x, caption: {...cap, lines: ['또 다른 화면']}},
      {kind: 'content', primaryVisualId: 'm2', visualKind: 'mascot', visualSha256: 'n', frames: x, caption: {...cap, lines: ['세 번째 화면']}},
      {kind: 'endcard', primaryVisualId: 'endcard', visualKind: 'endcard', frames: 90, caption: {...cap, lines: ['끝']}, title: TITLE_BLOCK}]};
  };
  const vb = plan => P.validateStoryboard(plan);
  assert.equal(codeOf(() => vb(mk(60, 60))), 'OK', '60+60=120 정지는 허용');
  assert.equal(codeOf(() => vb(mk(60, 61))), 'SHORTFORM_STATIC_FREEZE', '60+61=121 정지는 차단');
  assert.equal(codeOf(() => vb(mk(60, 61, {sameSha: false}))), 'OK', '다른 그림이면 정지가 아니다');
  // 같은 그림을 다른 ID로 세 번 올려 180프레임을 넘기면 visualCap
  const plan = mk(60, 60, {sameSha: false});
  plan.cuts[1].caption = {...cap, lines: ['둘째 자막'], factKeys: ['price']};
  plan.cuts[1].visualSha256 = 'b'; plan.cuts[3].visualSha256 = 'b'; plan.cuts[3].frames += 0;
  plan.cuts[1].frames = 100; plan.cuts[0].frames = 60; plan.cuts[2].frames = 54; plan.cuts[3].frames = 82; plan.cuts[4].frames = 64;
  assert.equal(codeOf(() => vb(plan)), 'SHORTFORM_PLAN_INVALID:visualCap', '60+100+82=242 > 180');
  assert.equal(P.screenKey({visualSha256: 'x', primaryVisualId: 'a', stickerSha256: 's', sticker: 'k', caption: {lines: ['가']}}), 'x|s|가');
});

test('GB6 · GB7 · B2 · B3: 줄바꿈 폴백 · 안전한 소개 · 27자 특징 · 40자 가게명', () => {
  assert.deepEqual(P.wrapLines('Caramel Macchiato Large', 14, 2), ['Caramel Macchi', 'ato Large']);
  assert.deepEqual(P.wrapLines('겨울 한정 딸기 라떼가 새로 나왔어요', 14, 2), ['겨울 한정 딸기 라떼가', '새로 나왔어요'], '어절 우선');
  assert.equal(P.wrapLines('가'.repeat(29), 14, 2), null);
  const feature = '직접 구운 빵과 신선한 원두로 내린 커피가 있어요'.slice(0, 27);
  assert.equal(P.graphemes(feature).length, 27);
  assert.equal(P.checkFacts({feature}).feature, feature, '27그래핌 특징은 미리 거절하지 않는다');
  assert.equal(codeOf(() => P.checkFacts({feature: '가'.repeat(29)})), 'SHORTFORM_SUBTITLE_OVERFLOW');
  for (const name of ['가'.repeat(31), '가나다라마바사아자차카타파하'.repeat(2) + '가나다라마바사아자차카타', 'WWWWWWWWWWWWWW', 'Caramel Macchiato Large Store Name Here!'.slice(0, 40)]) {
    const t = P.fitTitle(name);
    assert.ok(t.lines.length <= 3 && t.box.x >= 65 && t.box.x + t.box.w <= 920 && t.box.y + t.box.h <= 1428, name);
  }
  // 소개: 첫 줄 · 첫 문장만, fitCaption을 반드시 통과, 숫자 중간을 자르지 않는다
  assert.equal(P.hookOf('첫 줄 소개\n둘째 줄은 쓰지 않아요'), '첫 줄 소개');
  assert.equal(P.hookOf('짧은 소개. 두 번째 문장'), '짧은 소개.');
  const long = '이번 겨울 새로 나온 딸기 라떼와 초코 케이크를 꼭 맛보러 와 주세요';
  const h = P.hookOf(long);
  assert.ok(long.startsWith(h) && h.length > 8);
  P.fitCaption(h);
  const num = P.hookOf('가나다라마바사아자차카타파하가나다라마바사아자 12345678');
  assert.ok(!/\d/.test(num) || /12345678$/.test(num), num);
  P.fitCaption(num);
  // 넓은 영문 가게 특징 · 소개로도 계획을 만든다
  const plan = P.buildPlan({preset: 'sf-event-15s', brief: 'Caramel Macchiato Large is here', facts: {menuName: 'Caramel Macchiato Large', feature}, brand: P.brandFromManual({brandName: '가'.repeat(40), primary: '#000000', secondary: '#FFFFFF'}), assets: ASSETS});
  assert.equal(plan.cuts.reduce((a, c) => a + c.frames, 0), 450);
});

test('GB8: 읽기 속도는 보이는 띄어쓰기까지 센다', () => {
  assert.equal(P.captionMinFrames('가 '.repeat(13).trim()), Math.ceil(25 * 30 / 13));
  const box = {x: 300, y: 1180, w: 300, h: 100}, fontSize = 54;
  const mk = lines => ({fps: 30, cuts: [
    {kind: 'content', primaryVisualId: 'p1', visualKind: 'store_photo', visualSha256: 'b', frames: 60, caption: {lines, fontSize, box, factKeys: ['menuName']}},
    {kind: 'content', primaryVisualId: 'm1', visualKind: 'mascot', visualSha256: 'm', frames: 75, caption: {lines: ['둘'], fontSize, box, factKeys: ['price']}},
    {kind: 'content', primaryVisualId: 'p2', visualKind: 'store_photo', visualSha256: 'c', frames: 75, caption: {lines: ['셋'], fontSize, box, factKeys: []}},
    {kind: 'content', primaryVisualId: 'm2', visualKind: 'mascot', visualSha256: 'n', frames: 75, caption: {lines: ['넷'], fontSize, box, factKeys: []}},
    {kind: 'content', primaryVisualId: 'p3', visualKind: 'store_photo', visualSha256: 'd', frames: 75, caption: {lines: ['다섯'], fontSize, box, factKeys: []}},
    {kind: 'endcard', primaryVisualId: 'endcard', visualKind: 'endcard', frames: 90, caption: {lines: ['끝'], fontSize, box, factKeys: []}, title: TITLE_BLOCK}]});
  // 26글자(띄어쓰기 12칸 포함)는 60프레임에 26*30=780 > 13*60=780 → 통과 경계, 27글자는 차단(띄어쓰기를 빼면 둘 다 통과하던 사례)
  assert.equal(codeOf(() => P.validateStoryboard(mk(['가 가 가 가 가 가 가', '가 가 가 가 가 가 가']))), 'OK');
  assert.equal(codeOf(() => P.validateStoryboard(mk(['가 가 가 가 가 가 가', '가가 가 가 가 가 가 가']))), 'SHORTFORM_SUBTITLE_OVERFLOW');
});

test('GB10 · CB2 · CB4 · B7 · GB5 · B4: AI 문구의 비밀 · 입력에 없는 숫자는 계획 전체를 멈추고, 형 · 안전 영역 · 사실 누락만 그 슬롯을 로컬로 둔다', () => {
  const ai = [42, '라떼 드셔 보세요', 'W'.repeat(28), '창가 자리 있어요', '오늘 들러 주세요'];
  const plan = P.buildPlan({preset: 'sf-cafe-15s', brief: '새 메뉴 출시', facts: FACTS, brand: BRAND, assets: ASSETS, aiCaptions: ai});
  assert.equal(plan.cuts[0].caption.source, 'local', '문자열 아님');
  assert.equal(plan.cuts[1].caption.source, 'local', '메뉴 슬롯에 메뉴명이 없다');
  assert.equal(plan.cuts[2].caption.source, 'local', '안전 영역 초과');
  assert.equal(plan.cuts[3].caption.source, 'ai');
  const run = list => codeOf(() => P.buildPlan({preset: 'sf-cafe-15s', brief: '새 메뉴 출시', facts: FACTS, brand: BRAND, assets: ASSETS, aiCaptions: list}));
  assert.equal(run([42, '딸기 라떼 9,900원 특가', '5,500원', '창가 자리', '와요']), 'SHORTFORM_UNVERIFIED_FACT', '입력에 없는 숫자');
  assert.equal(run([42, '딸기 라떼', 'ghp_' + 'a'.repeat(30), '창가 자리', '와요']), 'SECRET_IN_BRIEF', '비밀');
  assert.equal(run(['소식', '딸기 라떼', '5,500원', '창가 자리', '와요', '여섯째 오천원 할인']), 'SHORTFORM_UNVERIFIED_FACT', '슬롯 밖 AI 문구도 검사');
  assert.equal(run(['소식', '딸기 라떼 반값', '5,500원', '창가 자리', '와요']), 'SHORTFORM_UNVERIFIED_FACT', '한글 할인 표현');
  assert.equal(codeOf(() => P.buildPlan({preset: 'sf-cafe-15s', brief: '소식', facts: FACTS, brand: BRAND, assets: ASSETS, lastPhrase: '오늘만 9,900원'})), 'SHORTFORM_UNVERIFIED_FACT');
  assert.equal(codeOf(() => P.buildPlan({preset: 'sf-cafe-15s', brief: '소식', facts: FACTS, brand: BRAND, assets: ASSETS, lastPhrase: 7})), 'VALUE');
  assert.equal(P.buildPlan({preset: 'sf-cafe-15s', brief: '소식', facts: FACTS, brand: BRAND, assets: ASSETS, lastPhrase: '5,500원에 만나요'}).cuts.at(-1).caption.source, 'user');
  // AI 문구가 모두 길어 프레임이 모자라면 로컬 문구로 되돌려 다시 나눈다
  const longAi = Array.from({length: 6}, (_, i) => `딸기 라떼 창가 자리 5,500원 정말 맛있어요 ${'가나다라마바'.slice(0, i)}`.slice(0, 28));
  const fb = P.buildPlan({preset: 'sf-event-15s', brief: '시즌 이벤트', facts: FACTS, brand: BRAND, assets: ASSETS, aiCaptions: longAi});
  assert.equal(fb.cuts.reduce((a, c) => a + c.frames, 0), 450);
});

test('GB11 · B9: 틀 · 어댑터는 자기 칸만 보고, 비용은 0 이상의 정수만 더하며 buildPlan도 누적 비용을 본다', () => {
  for (const k of ['__proto__', 'constructor', 'toString', 'hasOwnProperty']) {
    assert.equal(codeOf(() => P.estimateAdapter(k)), 'VALUE', k);
    assert.equal(codeOf(() => P.assertAdapter(k)), 'VALUE', k);
    assert.equal(codeOf(() => P.buildPlan({preset: k, brief: '소식', facts: FACTS, brand: BRAND, assets: ASSETS})), 'VALUE', k);
  }
  for (const [a, b] of [[-1, 0], [0, -5], [0, 1.5], [NaN, 0], [0, Infinity], ['10', 0], [0, null]]) assert.equal(codeOf(() => P.addCost(a, b)), 'SHORTFORM_COST_LIMIT', `${a}+${b}`);
  assert.equal(P.addCost(200, 50), 250);
  assert.equal(codeOf(() => P.addCost(200, 51)), 'SHORTFORM_COST_LIMIT');
  assert.equal(codeOf(() => P.buildPlan({preset: 'sf-cafe-15s', brief: '소식', facts: FACTS, brand: BRAND, assets: ASSETS, totalCents: 251})), 'SHORTFORM_COST_LIMIT');
  assert.equal(codeOf(() => P.buildPlan({preset: 'sf-cafe-15s', brief: '소식', facts: FACTS, brand: BRAND, assets: ASSETS, totalCents: 200, adapter: 'creatify-api'})), 'SHORTFORM_COST_LIMIT');
  assert.equal(codeOf(() => P.buildPlan({preset: 'sf-cafe-15s', brief: '소식', facts: FACTS, brand: BRAND, assets: ASSETS, totalCents: -1})), 'SHORTFORM_COST_LIMIT');
  assert.equal(codeOf(() => P.buildPlan({preset: 'sf-cafe-15s', brief: '소식', facts: FACTS, brand: BRAND, assets: ASSETS, totalCents: 250})), 'OK');
});

test('GB12 · B8: 브랜드 키트 · 직접 입력은 형을 엄격히 본다', () => {
  const kit = {v: 1, id: 'opt1', readId: 'read1', brandName: '키트 가게', palette: {primary: '#112233', secondary: '#445566'}, confirmedAt: 5, updatedAt: 7};
  const res = (k = kit, dept = 'dept-cafe-01') => ({ok: true, feature: 'branding', departmentId: dept, activeKit: k});
  assert.equal(P.brandFromKit(res(), 'dept-cafe-01').brandName, '키트 가게');
  assert.equal(P.brandFromKit(res({...kit, brandName: ['키트 가게']}), 'dept-cafe-01'), null, '배열 가게명');
  assert.equal(P.brandFromKit(res({...kit, palette: {primary: ['#112233'], secondary: '#445566'}}), 'dept-cafe-01'), null, '배열 색');
  assert.equal(P.brandFromKit(res({...kit, confirmedAt: 0}), 'dept-cafe-01'), null, '확정 시각 0');
  assert.equal(P.brandFromKit(res({...kit, departmentId: 'dept-other'}), 'dept-cafe-01'), null, '키트의 부서가 다르다');
  assert.equal(P.brandFromKit(res(kit, ''), ''), null, '빈 부서');
  assert.equal(P.brandFromManual({brandName: {toString: () => '가게'}, primary: '#000000', secondary: '#FFFFFF'}), null);
  assert.equal(P.brandFromManual({brandName: '가게', primary: ['#000000'], secondary: '#FFFFFF'}), null);
});

test('B10 · CB8: 글꼴 파일이 없거나 깨지면 SHORTFORM_FONT_MISSING', () => {
  assert.equal(codeOf(() => P.loadFont(path.join(os.tmpdir(), 'no-such-font-' + process.pid + '.otf'))), 'SHORTFORM_FONT_MISSING');
  const bad = path.join(os.tmpdir(), 'broken-font-' + process.pid + '.otf');
  fs.writeFileSync(bad, Buffer.from([0, 1, 0, 0, 0, 9]));
  try { assert.equal(codeOf(() => P.loadFont(bad)), 'SHORTFORM_FONT_MISSING'); } finally { fs.rmSync(bad, {force: true}); }
  assert.equal(P.loadFont().unitsPerEm, 1000, '번들 글꼴은 다시 읽힌다');
});

/* ════════════ 2차 교차검수 planner 절 ════════════ */

test('2차 B1: NFC 정규화 — macOS NFD 한글도 1음절로 세고 사실과 맞춘다', () => {
  const nfd = '딸기 라떼'.normalize('NFD');
  assert.notEqual(nfd.length, '딸기 라떼'.length, 'NFD는 자모로 풀려 있다');
  assert.equal(P.clean(nfd), '딸기 라떼');
  assert.equal(P.graphemes(P.clean(nfd)).length, 5);
  assert.deepEqual(P.matchedFactKeys(nfd + ' 나왔어요', FACTS), ['menuName']);
  assert.equal(P.checkFacts({menuName: nfd, feature: '창가 자리'}).menuName, '딸기 라떼');
  const plan = P.buildPlan({preset: 'sf-cafe-15s', brief: '딸기 라떼가 새로 나왔어요'.normalize('NFD'), facts: {...FACTS, menuName: nfd}, brand: BRAND, assets: ASSETS});
  assert.equal(plan.cuts[0].caption.text, '딸기 라떼가 새로 나왔어요');
  assert.deepEqual(plan.cuts[0].caption.factKeys, ['menuName']);
});

test('2차 GB1 · CB5: 소개를 자를 때 금액 중간에서 끊지 않고, 잘린 뒷부분이 뜻을 뒤집으면 로컬 문구로 대신한다', () => {
  // '1만 5천원'에서 5천원이 잘려 나가면 1만도 함께 뺀다
  const money = P.hookOf('가나다라마바사 아자차카타파하 가나다라마 1만 5천원에 드려요');
  assert.equal(money, '가나다라마바사 아자차카타파하 가나다라마');
  assert.equal(P.hookOf('가나다라마바사 아자차카타파하 가나다라마 5천 원에 드려요'), '가나다라마바사 아자차카타파하 가나다라마 5천 원에', '금액이 다 들어가면 남긴다');
  assert.equal(P.hookOf('가나다라마바사 아자차카타파하 가나다라마바사 5천 원에 드려요'), '가나다라마바사 아자차카타파하 가나다라마바사', '5천 | 원이면 5천도 뺀다');
  // 부정 · 종료 · 예외가 잘려 나가면 앞부분만 쓰지 않는다
  const neg = '가나다라마바사 아자차카타파하 딸기 할인 행사가 오늘로 종료됩니다';
  assert.equal(P.hookOf(neg, {menuName: '딸기 라떼'}), '딸기 라떼', '메뉴명으로 대신');
  assert.equal(P.hookOf(neg), '새 소식을 전해요', '메뉴명이 없으면 일반 안내');
  for (const tail of ['포장은 불가합니다', '주말은 제외예요', '오늘은 영업을 안 해요', '재료가 없습니다', '이벤트가 끝났어요', '예약은 취소됐어요'])
    assert.equal(P.hookOf('가나다라마바사 아자차카타파하 가나다라 ' + tail), '새 소식을 전해요', tail);
  assert.equal(P.hookOf('할인 행사 종료'), '할인 행사 종료', '다 들어가면 그대로');
  // 계획에서도 소개 컷이 뜻이 뒤집힌 앞부분이 되지 않는다
  const plan = P.buildPlan({preset: 'sf-cafe-15s', brief: neg, facts: FACTS, brand: BRAND, assets: ASSETS});
  assert.equal(plan.cuts[0].caption.text, '딸기 라떼');
  // 브리프 이모지 중 글꼴에 없는 글자만 거른다
  assert.equal(P.hookOf('🍓 딸기 라떼 출시!'), '딸기 라떼 출시!');
  assert.equal(P.hookOf('봄날 \u{1F469}\u200d\u{1F373} 신메뉴'), '봄날 신메뉴');
});

test('2차 GB2 · CB1 · CB4: 한국어 금액 — 순수 숫자 · 같은 금액 환산은 허용, 복합 단위 · 한글 수사 · 할인 표현은 입력에 없으면 차단', () => {
  const ok = (t, inputs) => { try { P.verifyAiCaptions([t], inputs); return true; } catch (e) { assert.equal(e.code, 'SHORTFORM_UNVERIFIED_FACT', t); return false; } };
  for (const t of ['4500원', '4,500원', '4500']) assert.equal(ok(t, ['라떼 4500']), true, t);
  assert.equal(ok('4500원', ['라떼 4,500']), true);
  for (const t of ['50,000원', '50000원', '5만원', '5만 원', '5만']) assert.equal(ok(t, ['세트 5만원']), true, t);
  for (const t of ['5만원', '5만 원']) assert.equal(ok(t, ['세트 50,000원']), true, t);
  assert.equal(ok('15,000원', ['1.5만원']), true);
  assert.equal(ok('1.5만원', ['15000원']), true);
  assert.equal(ok('5,000원', ['5천원']), true);
  assert.equal(ok('5천원', ['5,000원']), true);
  for (const t of ['5만 달러', '5만달러', '5백만원', '5백만 원', '5천만원', '5십만원', '5만엔', '5만 유로', '50,000달러'])
    assert.equal(ok(t, ['세트 5만원']), false, t);
  assert.equal(ok('4500달러', ['라떼 4500']), false, '순수 숫자는 원만 붙일 수 있다');
  for (const t of ['오천원 할인', '삼만 원', '다섯 천원', '두 만원이에요', '천원 쿠폰', '반값 행사', '오늘 무료', '공짜로 드려요', '1+1 행사', '50% 할인'])
    assert.equal(ok(t, ['딸기 라떼 5,500원']), false, t);
  assert.equal(ok('오천원 할인', ['오천원 할인 행사']), true, '같은 표현');
  assert.equal(ok('오천원 할인', ['5,000원 할인']), true, '같은 금액');
  assert.equal(ok('5,000원 할인', ['오천원 할인']), true, '같은 금액(반대 방향)');
  assert.equal(ok('반값 행사', ['오늘 반값']), true);
  assert.equal(ok('1+1 행사', ['1+1 이벤트']), true);
  for (const t of ['이 원두로 내려요', '원래 맛 그대로', '회사원 점심 특선']) assert.equal(ok(t, ['라떼']), true, '금액이 아닌 말: ' + t);
  // 계획의 마지막 문구 · 글자 고치기도 같은 규칙
  assert.equal(codeOf(() => P.buildPlan({preset: 'sf-cafe-15s', brief: '소식', facts: FACTS, brand: BRAND, assets: ASSETS, lastPhrase: '오늘만 반값'})), 'SHORTFORM_UNVERIFIED_FACT');
  const plan = P.buildPlan({preset: 'sf-cafe-15s', brief: '소식', facts: FACTS, brand: BRAND, assets: ASSETS});
  assert.equal(codeOf(() => P.reviseCaptions(plan, {captions: {1: '딸기 라떼 오천원'}})), 'SHORTFORM_UNVERIFIED_FACT');
  assert.equal(codeOf(() => P.reviseCaptions(plan, {captions: {1: '딸기 라떼 5500원'}})), 'OK');
});

test('2차 GB3 · CB2: 사실 찾기는 띄어쓰기 · 쉼표를 맞추고 숫자 경계를 본다', () => {
  assert.deepEqual(P.matchedFactKeys('딸기라떼 4500원', {menuName: '딸기 라떼', price: '4,500원'}), ['menuName', 'price']);
  assert.deepEqual(P.matchedFactKeys('딸기 라떼 4,500원', {menuName: '딸기라떼', price: '4500원'}), ['menuName', 'price']);
  assert.deepEqual(P.matchedFactKeys('세트 1,500원', {price: '500원'}), [], '1,500원 안의 500원은 아니다');
  assert.deepEqual(P.matchedFactKeys('세트 1500원', {price: '500원'}), []);
  assert.deepEqual(P.matchedFactKeys('세트 500원', {price: '500원'}), ['price']);
  assert.deepEqual(P.matchedFactKeys('2층 25석', {feature: '2층 2'}), [], '뒤가 다른 숫자로 이어진다');
  assert.deepEqual(P.matchedFactKeys('가격 12.500', {price: '12'}), []);
  // AI 사실 슬롯도 같은 규칙으로 사실을 확인한다
  const plan = P.buildPlan({preset: 'sf-cafe-15s', brief: '새 메뉴 출시', facts: FACTS, brand: BRAND, assets: ASSETS, aiCaptions: ['소식', '딸기라떼 드세요', '한 잔 5500원', '창가자리 있어요']});
  assert.deepEqual(plan.cuts.slice(1, 4).map(c => [c.caption.source, c.caption.factKeys.join()]), [['ai', 'menuName'], ['ai', 'price'], ['ai', 'feature']]);
});

test('2차 GB4: 최소 2장 자산에서 한 배경에 긴 자막이 몰리면 슬롯 순서를 바꿔 다른 배경에 나눈다(소개는 첫 컷 유지)', () => {
  const facts = {menuName: '딸기'.repeat(14), price: '5,500원', feature: '창가'.repeat(14)};
  const plan = P.buildPlan({preset: 'sf-event-15s', brief: '시즌 이벤트', facts, brand: BRAND, assets: ASSETS});
  assert.equal(plan.cuts[0].caption.slot, 'hook', '소개를 버리지 않고 첫 컷에 둔다');
  const byVisual = slot => plan.cuts.find(c => c.caption.slot === slot).visualSha256;
  assert.notEqual(byVisual('menuName'), byVisual('feature'), '긴 사실 둘은 다른 배경');
  // 원래 차례(소개 · 메뉴 · 가격 · 특징 · 채움…)로는 마스코트 배경(1 · 3 · 5번)이 65+65+54=184 > 180
  const mins = ['시즌 이벤트', facts.menuName, facts.price, facts.feature, '이번 시즌 한정이에요', '놓치지 마세요'].map(t => P.captionMinFrames(P.fitCaption(t).lines.join('')));
  assert.equal(codeOf(() => P.allocateFrames(mins.map((m, i) => ({visualId: i % 2 ? 'm' : 'p', minFrames: m})))), 'SHORTFORM_PLAN_IMPOSSIBLE');
  assert.equal(plan.cuts.reduce((a, c) => a + c.frames, 0), 450);
});

test('2차 GB7 · CB8: 번들 글꼴에 없는 글자는 자막 · 제목에서 SHORTFORM_SUBTITLE_OVERFLOW', () => {
  assert.equal(codeOf(() => P.fitCaption('딸기 🍓')), 'SHORTFORM_SUBTITLE_OVERFLOW');
  assert.equal(codeOf(() => P.fitCaption('１２월 행사')), 'SHORTFORM_SUBTITLE_OVERFLOW', '전각 숫자');
  assert.equal(codeOf(() => P.fitTitle('콩카페 \u{1F469}\u200d\u{1F373}')), 'SHORTFORM_SUBTITLE_OVERFLOW');
  assert.equal(codeOf(() => P.fitCaption('딸기 라떼 · 5,500원!')), 'OK');
  assert.equal(codeOf(() => P.buildPlan({preset: 'sf-cafe-15s', brief: '소식', facts: FACTS, brand: BRAND, assets: ASSETS, lastPhrase: '또 만나요 🍓'})), 'SHORTFORM_SUBTITLE_OVERFLOW');
  const emojiBrand = P.brandFromManual({brandName: '콩카페 🍓', primary: '#FF6600', secondary: '#222222'});
  assert.equal(codeOf(() => P.buildPlan({preset: 'sf-cafe-15s', brief: '소식', facts: FACTS, brand: emojiBrand, assets: ASSETS})), 'SHORTFORM_SUBTITLE_OVERFLOW');
  // 브리프의 이모지는 걸러 로컬 기본 흐름이 그대로 간다
  const plan = P.buildPlan({preset: 'sf-cafe-15s', brief: '🍓 딸기 라떼가 새로 나왔어요 🎉', facts: FACTS, brand: BRAND, assets: ASSETS});
  assert.equal(plan.cuts[0].caption.text, '딸기 라떼가 새로 나왔어요');
});

test('2차 GB6 · B2: 강조색이 지금과 같으면(대소문자 무시) 바뀐 것이 아니다', () => {
  const plan = P.buildPlan({preset: 'sf-cafe-15s', brief: '소식', facts: FACTS, brand: BRAND, assets: ASSETS});
  assert.equal(plan.accent, '#FF6600');
  assert.equal(codeOf(() => P.reviseCaptions(plan, {accent: '#ff6600'})), 'VALUE');
  assert.equal(codeOf(() => P.reviseCaptions(plan, {accent: '#FF6600', captions: {0: plan.cuts[0].caption.text}})), 'VALUE');
  assert.equal(P.reviseCaptions(plan, {accent: '#ffffff'}).accent, '#FFFFFF');
});

test('2차 GB8 · B7: 계획 검사는 상자 유한수 · 양수 크기 · 실제 글자 폭 · 끝 장면 제목까지 본다', () => {
  const base = P.buildPlan({preset: 'sf-cafe-15s', brief: '소식', facts: FACTS, brand: BRAND, assets: ASSETS});
  const vb = mut => { const p = JSON.parse(JSON.stringify(base)); mut(p); return codeOf(() => P.validateStoryboard(p)); };
  assert.equal(vb(() => {}), 'OK');
  // JSON을 거치면 NaN · Infinity는 null이 되므로 직접 넣는다
  for (const [k, v] of [['x', NaN], ['y', Infinity], ['w', NaN], ['h', -Infinity], ['w', 0], ['h', -1], ['x', '100'], ['w', null]])
    assert.equal(vb(p => { p.cuts[1].caption.box[k] = v; }), 'SHORTFORM_SUBTITLE_OVERFLOW', `${k}=${v}`);
  assert.equal(vb(p => { delete p.cuts[1].caption.fontSize; }), 'SHORTFORM_SUBTITLE_OVERFLOW', '글자 크기 없음');
  assert.equal(vb(p => { p.cuts[1].caption.lines = ['W'.repeat(14)]; p.cuts[1].caption.fontSize = 64; }), 'SHORTFORM_SUBTITLE_OVERFLOW', '실제 폭 초과');
  assert.equal(vb(p => { delete p.cuts.at(-1).title; }), 'SHORTFORM_SUBTITLE_OVERFLOW:endcardTitle');
  assert.equal(vb(p => { p.cuts.at(-1).title.box.h = NaN; }), 'SHORTFORM_SUBTITLE_OVERFLOW:endcardTitle');
  assert.equal(vb(p => { p.cuts.at(-1).title.box.y = 1400; }), 'SHORTFORM_SUBTITLE_OVERFLOW:endcardTitle');
  assert.equal(vb(p => { p.cuts.at(-1).title.lines = ['가', '나', '다', '라']; }), 'SHORTFORM_SUBTITLE_OVERFLOW:endcardTitle');
  assert.equal(vb(p => { p.cuts.at(-1).title.lines = ['W'.repeat(14)]; }), 'SHORTFORM_SUBTITLE_OVERFLOW:endcardTitle');
});

test('2차 GB10 · B5 · B6 · CB6: 브랜드 키트 칸 · 빈 번호 · 수정 시각 0, 직접 넘어온 가게명', () => {
  assert.ok(P.BRAND_KIT_READ_KEYS.includes('activeKit.departmentId'));
  const kit = {v: 1, id: 'opt1', readId: 'read1', brandName: '키트 가게', palette: {primary: '#112233', secondary: '#445566'}, confirmedAt: 5, updatedAt: 7};
  const res = k => ({ok: true, feature: 'branding', departmentId: 'dept-cafe-01', activeKit: k});
  assert.equal(P.brandFromKit(res(kit), 'dept-cafe-01').kitVersion, 7);
  for (const [name, k] of [['빈 id', {...kit, id: '  '}], ['빈 readId', {...kit, readId: ''}], ['수정 시각 0', {...kit, updatedAt: 0}], ['수정 시각 음수', {...kit, updatedAt: -3}], ['수정 시각 소수', {...kit, updatedAt: 1.5}]])
    assert.equal(P.brandFromKit(res(k), 'dept-cafe-01'), null, name);
  const direct = name => codeOf(() => P.buildPlan({preset: 'sf-cafe-15s', brief: '소식', facts: FACTS, brand: {brandName: name, primary: '#FF6600', secondary: '#222222'}, assets: ASSETS}));
  assert.equal(direct('ghp_' + 'a'.repeat(30)), 'SECRET_IN_BRIEF');
  assert.equal(direct('   '), 'SHORTFORM_BRAND_REQUIRED');
  assert.equal(direct('\u0007'), 'SHORTFORM_BRAND_REQUIRED');
  assert.equal(direct('가'.repeat(41)), 'SHORTFORM_BRAND_REQUIRED');
  const plan = P.buildPlan({preset: 'sf-cafe-15s', brief: '소식', facts: FACTS, brand: {brandName: ' 콩\u0007카페 ', primary: '#FF6600', secondary: '#222222'}, assets: ASSETS});
  assert.equal(plan.brand.brandName, '콩 카페');
  assert.deepEqual(plan.cuts.at(-1).title.lines, ['콩 카페']);
});
