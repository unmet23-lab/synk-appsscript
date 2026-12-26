'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const sha256 = f => require('node:crypto').createHash('sha256').update(fs.readFileSync(f)).digest('hex');
const { srtToLines, buildPrompt, buildWorthPrompt, parseCuts, cutShots, shotTimes, pickPrevious, previousList, episodeOf, 시청자 } = require('../tools/낯선이시험.js');

test('편의 첫 장면과 따로 만든 번역 시안이 같은 검사를 거치고 최종본 맹검은 따로 돈다', () => {
  const { 첫컷인자 } = require('../tools/낯선이시험.js');
  const ep = path.resolve('docs/마케팅/LAB_시험');
  const shot = path.join(ep, '장면', '시안.mp4');
  const external = path.resolve('preview.mp4');
  const 주문 = '연필이 「먹지」를 쓰는 사이 케이크를 두 입에 먹는다';
  const 끝 = ['--주문', 주문];
  assert.deepEqual(첫컷인자(shot, { 브랜드: 'lab-mn', 첫컷주문: 주문 }), [ep, shot, '--종류', 'LAB', ...끝]);
  assert.deepEqual(첫컷인자(shot, { 브랜드: 'lab-mn', 첫컷주문: 주문 }, 30), [ep, shot, '--종류', 'LAB', ...끝]);
  assert.equal(첫컷인자(shot, { 브랜드: 'lab-mn' }, 31), null, '긴 장면 영상의 일반 맹검은 전체 영상을 본다');
  assert.throws(() => 첫컷인자(shot, { 브랜드: 'lab-mn', 첫컷: ep }, 31), /대표 구간/);
  assert.throws(() => 첫컷인자(shot, { 브랜드: 'lab-mn', 첫컷주문: 주문 }, 31), /대표 구간/);
  assert.deepEqual(첫컷인자(shot, { 브랜드: 'lab-mn', 첫컷시작: '18', 첫컷끝: '22', 첫컷주문: 주문 }, 31),
    [ep, shot, '--시작', '18', '--끝', '22', '--종류', 'LAB', ...끝]);
  assert.deepEqual(첫컷인자(external, { 브랜드: 'lab-en', 첫컷: ep, 첫컷주문: 주문, 첫컷반박: '컷=0.5초 칸에 포크가 케이크를 찍는다' }),
    [ep, external, '--종류', 'LAB', ...끝, '--반박', '컷=0.5초 칸에 포크가 케이크를 찍는다']);
  assert.deepEqual(첫컷인자(external, { 브랜드: 'lab-mn', 첫컷: ep, 첫컷시작: '18', 첫컷끝: '22', 첫컷주문: 주문 }),
    [ep, external, '--시작', '18', '--끝', '22', '--종류', 'LAB', ...끝]);
  assert.throws(() => 첫컷인자(shot, { 브랜드: 'lab-mn', 첫컷끝: '35', 첫컷주문: 주문 }), /30초/);
  assert.equal(첫컷인자(path.join(ep, '게시', 'v1.mp4'), { 브랜드: 'lab-mn' }), null);
  // 11-18 저녁: 판정은 다른 눈이 한다 — 제작 세션의 판정 파일은 받지 않고, 편의 장면에는 주문이 있어야 한다
  assert.throws(() => 첫컷인자(shot, { 브랜드: 'lab-mn', 첫컷확인: 'review.json' }), /다른 눈/);
  assert.throws(() => 첫컷인자(shot, { 브랜드: 'lab-mn' }), /첫컷주문/);
  assert.throws(() => 첫컷인자(shot, { 브랜드: 'lab-mn', 첫컷주문: '   ' }), /첫컷주문/);
  assert.throws(() => 첫컷인자(external, { 브랜드: 'lab-mn', 첫컷주문: 주문 }), /--첫컷 <편 폴더>/);
  assert.throws(() => 첫컷인자(external, { 브랜드: 'lab-mn', 첫컷컷들: '1-1' }), /--첫컷 <편 폴더>/);
});

test('컷표 틀 2 편은 --첫컷컷들을 첫컷검사의 --컷들로 넘기고, 없으면 미리 멈춘다(11-18 GA2)', () => {
  const { 첫컷인자 } = require('../tools/낯선이시험.js');
  const 자리 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-firstcut-'));
  try {
    const ep = path.join(자리, '편');
    fs.mkdirSync(ep);
    fs.writeFileSync(path.join(ep, '컷표.json'), '﻿' + JSON.stringify({ 틀: 2, detail: [{ cut: 'C2', in: 0, out: 4.8 }] }));
    const video = path.join(자리, 'C2.mp4');
    assert.deepEqual(첫컷인자(video, { 브랜드: 'pulse', 첫컷: ep, 첫컷컷들: 'C2' }, 6), [ep, video, '--컷들', 'C2']);
    assert.deepEqual(첫컷인자(video, { 브랜드: 'pulse', 첫컷: ep, 첫컷컷들: 'C2', 첫컷주문: '전화를 받는다' }, 6),
      [ep, video, '--컷들', 'C2', '--주문', '전화를 받는다']);
    assert.throws(() => 첫컷인자(video, { 브랜드: 'pulse', 첫컷: ep, 첫컷주문: '전화를 받는다' }, 6), /--첫컷컷들/);
    fs.writeFileSync(path.join(ep, '컷표.json'), JSON.stringify({ detail: [] }));
    assert.throws(() => 첫컷인자(video, { 브랜드: 'pulse', 첫컷: ep, 첫컷컷들: 'C2', 첫컷주문: '전화를 받는다' }, 6), /틀 2 편에서만/,
      '틀 2가 아닌 편의 --첫컷컷들은 첫컷검사를 부르기 전에 멈춘다(GA3)');
  } finally {
    fs.rmSync(자리, { recursive: true, force: true });
  }
});

test('볼 이유 질문 — 무엇으로 이기나 · 볼 이유 점수 · 슬롭 · 약한 자리를 묻고, 광고(pulse)만 맡기겠나를 묻는다(10-29)', () => {
  const sns = buildWorthPrompt({ brand: 'lab-en', sheets: ['C:/a/정지컷_01.jpg'], speech: 'C:/a/말.txt' });
  assert.match(sns, /까다로운 시청자/);
  assert.match(sns, /C:\/a\/정지컷_01\.jpg/);
  assert.match(sns, /C:\/a\/말\.txt/);
  assert.match(sns, /^1\. 이 영상이 무엇으로 이기려 하나/m);
  assert.match(sns, /^2\. 볼 이유 점수 1~5/m);
  assert.match(sns, /^3\. AI 슬롭처럼 보이나/m);
  assert.match(sns, /^4\. 가장 약한 자리/m);
  assert.match(sns, /^5\. \(광고가 아님/m);
  // 10-29 시범: 유호님이 만족하신 「아니」 최종본을 펠트 질감 때문에 「슬롭 같음」으로 셌다 — 그 계정 고정 그림체는 그것만으로 세지 않는다
  assert.match(sns, /펠트 인형 마스코트.*그것만으로 슬롭으로 치지 않는다/);
  const ad = buildWorthPrompt({ brand: 'pulse', sheets: ['C:/a/정지컷_01.jpg'], speech: 'C:/a/말.txt', cuts: true });
  assert.doesNotMatch(ad, /그것만으로 슬롭으로 치지 않는다/);
  assert.match(ad, /회사 담당자의 눈/);
  assert.match(ad, /컷이 바뀔 때마다 한 장/);
  assert.match(ad, /^5\. 이 영상을 만든 팀에 돈 내고 광고를 맡기겠나/m);
  assert.throws(() => buildWorthPrompt({ brand: '없는곳', sheets: [], speech: 'x' }), /브랜드는/);
});

test('srt를 「초s  말」 줄로 바꾸고 빈 블록은 건너뛴다', () => {
  const srt = '1\r\n00:00:00,100 --> 00:00:04,000\r\n제가 나눠 드린 도구가,\r\n디스크를 썼어요.\r\n\r\n2\r\n00:01:04,500 --> 00:01:06,000\r\n둘째 줄\r\n\r\n3\r\n00:01:07,000 --> 00:01:08,000\r\n';
  assert.deepEqual(srtToLines(srt), ['0.1s  제가 나눠 드린 도구가, 디스크를 썼어요.', '64.5s  둘째 줄']);
});

test('질문에 장면 그림 전부 · 말 · 시청자가 들어가고, 재미 점수(6번)는 synkbrief와 yuhobuilds에 묻지 않으며, 지난 편을 주지 않으면 9번이 없다(12-26)', () => {
  const prompt = buildPrompt({ brand: 'synkbrief', sheets: ['C:/a/정지컷_01.jpg', 'C:/a/정지컷_02.jpg'], speech: 'C:/a/말.txt' });
  assert.match(prompt, /AI 도구를 가끔 쓰는 30대 한국인 직장인/);
  assert.match(prompt, /그림 2장.*C:\/a\/정지컷_01\.jpg · C:\/a\/정지컷_02\.jpg/);
  assert.match(prompt, /C:\/a\/말\.txt/);
  assert.match(prompt, /휴대폰에서 보는 크기/);
  assert.match(prompt, /0~3초는 0\.5초마다/);
  for (const n of [1, 2, 3, 4, 5, 7, 8]) assert.match(prompt, new RegExp(`^${n}\\. `, 'm'));
  for (const brand of ['synkbrief', 'yuhobuilds']) assert.doesNotMatch(buildPrompt({ brand, sheets: ['s1.jpg'], speech: 'm.txt' }), /^[69]\. /m, brand);
  for (const brand of ['lab-en', 'lab-mn', 'pulse', '공모전']) assert.match(buildPrompt({ brand, sheets: ['s1.jpg'], speech: 'm.txt' }), /^6\. 재미 점수 1~5/m, brand);
  assert.match(prompt, /^7\. 처음 3초.*「넘김」 또는 「계속 봄」/m);
  assert.match(prompt, /^8\. 저장하거나.*「안 함」/m);
  assert.match(prompt, /다른 파일·폴더·인터넷은 보지 마라/);
  // 옛 꼴(그림 하나 sheet)도 받는다
  assert.match(buildPrompt({ brand: 'lab-en', sheet: 'C:/a/x.jpg', speech: 'b' }), /그림 1장.*C:\/a\/x\.jpg/);
});

test('지난 편 묶음이 있으면 9번에만 열게 하고, 같아 보이면 어디가 같은지 묻는다', () => {
  const prompt = buildPrompt({ brand: 'lab-en', sheets: ['s1.jpg'], speech: 'm.txt', previous: [{ file: 'C:/a/지난1_E4.jpg' }, { file: 'C:/a/지난2_E1.jpg' }] });
  assert.match(prompt, /비교용\(9번에만\).*2편.*C:\/a\/지난1_E4\.jpg · C:\/a\/지난2_E1\.jpg.*1~8번은 이 영상만 보고/);
  assert.match(prompt, /^9\. 비교용 묶음과 견주어 .*「같아 보임」 또는 「달라 보임」.*끝 카드/m);
  // 10-29 조정 — 그 계정에 늘 나오는 캐릭터 · 장소는 같은 틀로 치지 않는다(LAB 몽글 · 펠트 카페), 고정이 없는 계정은 그 말이 없다
  assert.match(prompt, /^9\. .*몽글.*같은 틀로 치지 않는다.*무엇으로 끝나는지로만 판단한다/m);
  const pulse = buildPrompt({ brand: 'pulse', sheets: ['s1.jpg'], speech: 'm.txt', previous: [{ file: 'p.jpg' }] });
  assert.doesNotMatch(pulse, /같은 틀로 치지 않는다/);
  assert.match(buildPrompt({ brand: 'synkbrief', sheets: ['s1.jpg'], speech: 'm.txt', previous: [{ file: 'p.jpg' }] }), /「SYNK 브리핑」 이름표/);
});

test('사람이 나오는 브랜드만 10번 — 같은 사람이 장면마다 다른 사람처럼 보인 자리(11-16 흠 장부 인물튐), LAB은 묻지 않는다', () => {
  for (const brand of ['synkbrief', 'yuhobuilds', 'pulse']) {
    const p = buildPrompt({ brand, sheets: ['s1.jpg'], speech: 'm.txt' });
    assert.match(p, /^10\. 같은 사람인데 장면마다 다른 사람처럼 보인 자리 — 누가, 몇 초와 몇 초 사이에서.*없으면 「없음」/m, brand);
    assert.ok(p.indexOf('\n8. ') > 0 && p.indexOf('\n8. ') < p.indexOf('\n10. '), '10번은 8번 뒤(지난 편을 주지 않으면 9번이 없다)');
  }
  for (const brand of ['lab-en', 'lab-mn', 'lab-cn', 'lab-mm']) assert.doesNotMatch(buildPrompt({ brand, sheets: ['s1.jpg'], speech: 'm.txt' }), /^10\. /m, brand);
  // 지난 편 묶음이 있으면 10번도 이 영상만 보고 답한다
  // 12-04: synkbrief · yuhobuilds는 그래픽 질문 16 · 17번도 이 영상만 보고 답한다(끄면 예전 글 그대로) — PULSE는 그대로
  assert.match(buildPrompt({ brand: 'synkbrief', sheets: ['s1.jpg'], speech: 'm.txt', previous: [{ file: 'p.jpg' }] }), /1~8번과 10 · 11 · 16 · 17번은 이 영상만 보고/);
  assert.match(buildPrompt({ brand: 'synkbrief', sheets: ['s1.jpg'], speech: 'm.txt', previous: [{ file: 'p.jpg' }] }, { 그래픽질문: false }), /1~8번과 10 · 11번은 이 영상만 보고/);
  assert.match(buildPrompt({ brand: 'lab-en', sheets: ['s1.jpg'], speech: 'm.txt', previous: [{ file: 'p.jpg' }] }), /1~8번은 이 영상만 보고/);
});

test('같은 셋에 11번 — 끝 3초를 보고 힘 있게 끝났나 흐지부지 끝났나(11-16 흠 장부 끝약함), LAB은 묻지 않는다', () => {
  for (const brand of ['synkbrief', 'yuhobuilds', 'pulse']) {
    const p = buildPrompt({ brand, sheets: ['s1.jpg'], speech: 'm.txt' });
    assert.match(p, /^11\. 끝 3초\(마지막 칸과 마지막 말\)를 보고 영상이 힘 있게 끝났나, 앞보다 맥이 빠져 흐지부지 끝났나 — 「힘 있게」 또는 「흐지부지」/m, brand);
    assert.ok(p.indexOf('\n10. ') < p.indexOf('\n11. '), '11번은 10번 뒤');
  }
  for (const brand of ['lab-en', 'lab-mn', 'lab-cn', 'lab-mm']) assert.doesNotMatch(buildPrompt({ brand, sheets: ['s1.jpg'], speech: 'm.txt' }), /^11\. /m, brand);
});

test('회상 셋(11-18 유호님 「브랜드 회상 … 고정 질문 셋으로 넣자」) — 광고(pulse) · 공모전은 1번과 함께 12 브랜드 · 13 기분과 떠오를 장면을 묻고, SNS 계정 편은 묻지 않는다', () => {
  for (const brand of ['pulse', '공모전']) {
    const p = buildPrompt({ brand, sheets: ['s1.jpg'], speech: 'm.txt', previous: [{ file: 'p.jpg' }] });
    assert.match(p, /^1\. 이 영상이 말하려는 것/m, brand);
    assert.match(p, /^12\. 무슨 브랜드\(또는 제품 · 기관\)의 영상이었나 — .*「이야기에 붙음」 또는 「끝에만」/m, brand);
    assert.match(p, /^13\. 보고 난 기분 한 낱말과, 이 영상을 떠올리면 가장 먼저 떠오를 장면 하나/m, brand);
    assert.match(p, /^14\. 보는 동안 기분이 어떻게 바뀌었나 — 처음 · 가운데 · 끝을 한 낱말씩/m, brand);
    assert.ok(p.indexOf('\n11. ') < p.indexOf('\n12. ') && p.indexOf('\n12. ') < p.indexOf('\n13. ') && p.indexOf('\n13. ') < p.indexOf('\n14. '), '11 → 12 → 13 → 14 차례');
    assert.match(p, /1~8번과 10~14번은 이 영상만 보고 답한 뒤/, '비교용 묶음은 12~14번을 답한 뒤에 연다');
  }
  for (const brand of ['synkbrief', 'yuhobuilds', 'lab-en']) assert.doesNotMatch(buildPrompt({ brand, sheets: ['s1.jpg'], speech: 'm.txt' }), /^1[234]\. /m, brand);
});

test('「다음:」 줄 아래 답 처리(11-16 흠 장부) — 사람편 브랜드는 흠갈래 「올린곳」 가운데 검수 질문 · 이 도구 자리의 「할것」을 한 줄씩(답 10 · 11), LAB은 없음, 흠갈래를 못 읽으면 「다음:」 줄만', (t) => {
  const { 답처리줄, 다음글 } = require('../tools/낯선이시험.js');
  for (const brand of ['synkbrief', 'yuhobuilds', 'pulse']) {
    const 줄 = 다음글(brand);
    assert.match(줄[0], /^다음: 질문\.md를 /, brand);
    // 12-04: 16 · 17번(그래픽 질문)의 할것은 그 질문을 묻는 synkbrief · yuhobuilds에만 — PULSE는 예전 세 줄 그대로
    assert.equal(줄.length, brand === 'pulse' ? 3 : 5, `${brand}: ${JSON.stringify(줄)}`);
    assert.match(줄[1], /^ {2}→ 할 것: 이해 시험 답 10이 /);
    assert.match(줄[2], /^ {2}→ 할 것: 이해 시험 답 11이 /);
    if (brand !== 'pulse') {
      assert.match(줄[3], /^ {2}→ 할 것: 이해 시험 답 16이 /);
      assert.match(줄[4], /^ {2}→ 할 것: 이해 시험 답 17이 /);
      assert.deepEqual(다음글(brand, undefined, { 중간: true }), 줄.slice(0, 4), `${brand}: --중간이면 17번은 묻지 않아 그 할것도 없다`);
    }
    assert.deepEqual(다음글(brand, undefined, { 그래픽질문: false }), 줄.slice(0, 3), `${brand}: 그래픽 질문을 끄면 예전 세 줄`);
  }
  for (const brand of ['lab-en', 'lab-mn', 'lab-cn', 'lab-mm', '없는브랜드', 'constructor']) assert.deepEqual(다음글(brand).slice(1), [], brand);
  // 문장은 흠갈래에서 읽는다 — 가짜 표의 할것이 자리 번호 순으로 뜨고, 다른 단계 · 다른 도구 · 할것 없는 줄은 뜨지 않는다
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nangseon-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const 쓰기 = (이름, 글) => { const p = path.join(dir, 이름); fs.writeFileSync(p, 글); return p; };
  const 가짜 = 쓰기('흠갈래.json', JSON.stringify({
    줄: [{ 번호: 1, 올린곳: [{ 단계: '검수 질문', 자리: 'tools/낯선이시험.js 12번 — 끝', 할것: '가짜 할것 B' }, { 단계: '기본값', 자리: 'tools/낯선이시험.js 3번', 할것: '기본값은 안 뜸' }] }],
    항목: { 가: { 올린곳: [{ 단계: '검수 질문', 자리: 'tools/낯선이시험.js 4번 — 사람', 할것: '가짜 할것 A' }, { 단계: '검수 질문', 자리: 'tools/낯선이시험.jsx 1번', 할것: '다른 도구는 안 뜸' },
      { 단계: '검수 질문', 자리: 'tools/다른도구.js 1번', 할것: '안 뜸' }, { 단계: '검수 질문', 자리: 'tools/낯선이시험.js 5번' }] } },
  }));
  assert.deepEqual(답처리줄('synkbrief', 가짜), ['가짜 할것 A', '가짜 할것 B']);
  assert.deepEqual(답처리줄('lab-en', 가짜), []);
  // 못 읽음 — 없는 파일 · 깨진 JSON · 다른 꼴이면 던지지 않고 빈 목록, 「다음:」 줄은 그대로다(끝 코드와 만드는 파일은 이 줄들과 무관)
  for (const p of [path.join(dir, '없음.json'), 쓰기('깨짐.json', '{깨짐'), 쓰기('목록.json', '[]'), 쓰기('널.json', 'null'), 쓰기('꼴.json', '{"줄": "x", "항목": 3}'), 쓰기('곳꼴.json', '{"줄": [{"올린곳": "x"}, null], "항목": {"가": null}}')]) {
    assert.deepEqual(답처리줄('synkbrief', p), [], p);
    assert.deepEqual(다음글('synkbrief', p), [다음글('lab-en')[0]], p);
  }
});

test('--틀 퀴즈: 9번은 지난 퀴즈끼리 무대 · 주제 · 표정 · 색 · 구도로만 견주고 퀴즈 칸의 늘 있는 짜임은 세지 않는다', () => {
  const prompt = buildPrompt({ brand: 'lab-mn', sheets: ['s1.jpg'], speech: 'm.txt', previous: [{ file: 'C:/a/지난1_Q5.jpg' }, { file: 'C:/a/지난2_Q4.jpg' }], 틀: '퀴즈' });
  assert.match(prompt, /^9\. 비교용 묶음\(같은 계정의 지난 퀴즈 편\)과 견주어 .*「같아 보임」 또는 「달라 보임」.*무대 · 주제 · 마스코트 표정 · 색 · 구도 가운데/m);
  assert.match(prompt, /^9\. .*퀴즈 꼴.*머리 띠.*점수 칸.*몽글.*같은 퀴즈로 치지 않는다/m);
  assert.doesNotMatch(prompt, /^9\. .*끝 카드 가운데/m);
  // 지난 편을 주지 않으면 퀴즈 틀이어도 9번을 묻지 않는다
  assert.doesNotMatch(buildPrompt({ brand: 'lab-mn', sheets: ['s1.jpg'], speech: 'm.txt', 틀: '퀴즈' }), /^9\. /m);
});

test('브랜드마다 시청자가 있고, 모르는 브랜드는 멈춘다 · 본 계정으로 지난 편을 찾는다', () => {
  for (const brand of ['lab-en', 'lab-mn', 'lab-cn', 'lab-mm', 'synkbrief', 'yuhobuilds', 'pulse']) assert.ok(시청자[brand]);
  assert.equal(시청자['lab-en'].계정, 'lab-us-youtube', '11-21부터 영어 편은 @synklabusa에 먼저 나간다(@synkkorean은 몽골)');
  assert.equal(시청자.yuhobuilds.계정, 'yuhobuilds-instagram');
  assert.throws(() => buildPrompt({ brand: 'shift', sheets: ['a'], speech: 'b' }), /브랜드는/);
});

test('장면 — 0~3초는 0.5초마다, 그 뒤는 2초마다, 끝 장면 하나(끝 카드)', () => {
  const at = shotTimes(24.2).map((s) => s.at);
  assert.deepEqual(at.slice(0, 7), [0, 0.5, 1, 1.5, 2, 2.5, 3]);
  assert.deepEqual(at.slice(7, 10), [4, 6, 8]);
  assert.equal(at[at.length - 2], 22);
  assert.equal(at[at.length - 1], 23.9, '끝에서 0.3초 앞');
  assert.equal(shotTimes(24.2)[1].label, '0.5s');
  assert.equal(shotTimes(4.1).map((s) => s.at).join(','), '0,0.5,1,1.5,2,2.5,3,3.5,4', '한 장면 길이(6.5초 이하)는 끝까지 0.5초마다');
  assert.equal(shotTimes(6.0).map((s) => s.at).join(','), '0,0.5,1,1.5,2,2.5,3,3.5,4,4.5,5,5.5');
  assert.equal(shotTimes(7.0).map((s) => s.at).join(','), '0,0.5,1,1.5,2,2.5,3,4,6.7', '한 장면보다 길면 3초 뒤는 2초마다');
  assert.equal(shotTimes(3.4).map((s) => s.at).join(','), '0,0.5,1,1.5,2,2.5,3', '끝 장면이 마지막 칸과 0.5초 안이면 더하지 않는다');
});

test('컷마다 찍을 때는 질문이 컷이 시작하는 초라고 말하고, 컷 초는 커지는 순서여야 한다', () => {
  const prompt = buildPrompt({ brand: 'pulse', sheets: ['C:/a/정지컷_01.jpg'], speech: 'C:/a/말.txt', cuts: true });
  assert.match(prompt, /컷이 바뀔 때마다 한 장/);
  assert.match(prompt, /시작-끝/);
  assert.doesNotMatch(prompt, /2초마다/);
  assert.deepEqual(parseCuts('0, 3.56,4.52', 60), [0, 3.56, 4.52]);
  assert.throws(() => parseCuts('0,4.52,3.56', 60), /커지는 초/);
  assert.throws(() => parseCuts('0,61', 60), /커지는 초/);
  assert.deepEqual(cutShots([0, 4], 6), [{ at: 2, label: '0.0-4.0s' }, { at: 5, label: '4.0-6.0s' }]);
});

test('지난 편 — 같은 계정 판에 영상이 있는 편 가운데 이 편 말고 시각이 가장 늦은 두 편', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), '낯선이시험-'));
  try {
    fs.mkdirSync(path.join(root, 'docs', '마케팅'), { recursive: true });
    fs.mkdirSync(path.join(root, 'tools'));
    fs.writeFileSync(path.join(root, 'docs', '마케팅', 'sns-계정.json'), JSON.stringify({ accounts: {
      'lab-youtube': { platform: 'youtube' }, 'lab-instagram': { platform: 'instagram' } } }));
    const 편 = (name, account, time, withVideo = true) => {
      const dir = path.join(root, 'docs', '마케팅', name, '게시');
      fs.mkdirSync(dir, { recursive: true });
      if (withVideo) fs.writeFileSync(path.join(dir, 'video.mp4'), 'x');
      fs.writeFileSync(path.join(dir, '준비.json'), JSON.stringify({ 브랜드: 'LAB', 슬롯: time.slice(0, 10), 판: [{ 계정: account, 파일: `docs/마케팅/${name}/게시/video.mp4`, 시각: time }] }));
    };
    편('LAB_가_20261024', 'lab-youtube', '2026-10-24T21:00:00+09:00');
    편('LAB_나_20261026', 'lab-youtube', '2026-10-26T21:00:00+09:00');
    편('LAB_다_20261027', 'lab-youtube', '2026-10-27T21:00:00+09:00');
    편('LAB_몽골_20261028', 'lab-instagram', '2026-10-28T21:00:00+09:00');
    편('LAB_영상없음_20261029', 'lab-youtube', '2026-10-29T21:00:00+09:00', false);
    // 돌림 판(나라 판본)은 그 계정의 지난 편으로 고르지 않는다(11-21)
    const 돌림편 = path.join(root, 'docs', '마케팅', 'LAB_돌림_mn_20261030', '게시');
    fs.mkdirSync(돌림편, { recursive: true });
    fs.writeFileSync(path.join(돌림편, 'video.mp4'), 'x');
    fs.writeFileSync(path.join(돌림편, '준비.json'), JSON.stringify({ 브랜드: 'LAB', 슬롯: '2026-10-30', 판: [{ 계정: 'lab-youtube', 파일: 'docs/마케팅/LAB_돌림_mn_20261030/게시/video.mp4', 시각: '2026-10-30T21:00:00+09:00', 돌림: true }] }));
    const got = pickPrevious('lab-youtube', { exclude: 'LAB_다_20261027', roots: [root] });
    assert.deepEqual(got.map((p) => p.name), ['LAB_나_20261026', 'LAB_가_20261024']);
    assert.ok(got[0].video.endsWith('video.mp4'));
    // 자동으로 고른 이야기 편을 「지난 퀴즈 편」이라며 견주지 않는다(12-27)
    assert.equal(previousList('자동', { 계정: 'lab-youtube', roots: [root] }).length, 2);
    assert.deepEqual(previousList('자동', { 틀: '퀴즈', 계정: 'lab-youtube', roots: [root] }), []);
    assert.deepEqual(pickPrevious(null, { roots: [root] }), [], 'PULSE처럼 계정이 없으면 비교하지 않는다');
    assert.equal(episodeOf(path.join(root, 'docs', '마케팅', 'LAB_다_20261027', '게시', 'video.mp4')), 'LAB_다_20261027');
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

// 11-17 자동 칸 — LAB 교훈 L01(「짧은 칸이 많은 편은 처음부터 --컷」이 이해 시험 기록에 일곱 번 다시 적혔다)
const { sceneTimes, addCutShots, 자동칸 } = require('../tools/낯선이시험.js');
const { spawnSync } = require('node:child_process');

test('자동 칸 — showinfo 출력에서 칸 경계 초만 읽고, 0초 · 끝 근처와 0.05초 안에 붙은 경계는 하나로 친다', () => {
  const err = [
    '[Parsed_showinfo_1 @ 0x1] n:   0 pts:   1001 pts_time:0.0417  duration: 1 fmt:yuv420p',
    '[Parsed_showinfo_1 @ 0x1] n:   1 pts:  26400 pts_time:1.1 duration: 1',
    '[Parsed_showinfo_1 @ 0x1] n:   2 pts:  26500 pts_time:1.12 duration: 1',
    '[Parsed_showinfo_1 @ 0x1] n:   3 pts: 259200 pts_time:10.8 duration: 1',
    '[Parsed_showinfo_1 @ 0x1] n:   4 pts: 402000 pts_time:16.78 duration: 1',
  ].join('\n');
  assert.deepEqual(sceneTimes(err, 16.8), [1.1, 10.8]);
  assert.deepEqual(sceneTimes('', 10), []);
});

test('자동 칸 — 기본 장면이 안쪽에 하나도 없는 칸만 그 칸 가운데로 더 찍고, 칸 첫 0.1초에 걸친 장면은 그 칸을 덮은 것으로 치지 않는다', () => {
  // 11-17 M55 「단디」: 10.8~11.3 · 11.3~11.9초 칸을 2초 간격 장면(10 · 12초)이 못 봤다(기록 「제 실수 — v7부터 칸 바뀌는 초로 찍음」)
  const base = shotTimes(16.8);
  const r = addCutShots(base, [10.8, 11.3, 11.9], 16.8);
  assert.equal(r.more, 2);
  const 더한 = r.shots.filter((s) => s.칸);
  assert.deepEqual(더한.map((s) => s.at), [11.05, 11.6]);
  assert.deepEqual(더한.map((s) => s.label), ['11.1s', '11.6s']);
  assert.deepEqual(r.shots.map((s) => s.at), [...r.shots.map((s) => s.at)].sort((a, b) => a - b), '장면은 초 순서');
  // 칸이 4.0초에서 시작하고 기본 장면이 마침 4.0초(칸 첫 장)에 있으면 그 칸은 안 보인 것이다 — M51 「인사 한마디」의 0.05초 늦은 말풍선
  const r2 = addCutShots([{ at: 4, label: '4s' }], [4, 4.6], 10);
  assert.ok(r2.shots.some((s) => s.칸 && s.칸[0] === 4 && s.at === 4.3), '칸 첫 장만 있는 칸에 가운데 한 장');
  // 0.25초보다 짧은 칸(깜빡임 · 전환)은 더하지 않는다
  assert.equal(addCutShots([], [5, 5.2], 10).shots.filter((s) => s.칸 && s.칸[0] === 5).length, 0);
  // 경계가 없으면 기본 장면 그대로
  assert.deepEqual(addCutShots(base, [], 16.8).shots, [...base].sort((a, b) => a.at - b.at));
  assert.ok(Array.isArray(자동칸.문턱들) && 자동칸.문턱들[0] < 자동칸.문턱들[1], '낮은 문턱부터, 넘치면 높은 문턱으로');
});

test('자동 칸 — 질문 안내는 더한 칸이 있을 때만 「짧은 칸은 칸마다 한 장」을 말한다', () => {
  const auto = buildPrompt({ brand: 'lab-mn', sheets: ['C:/a/정지컷_01.jpg'], speech: 'C:/a/말.txt', cuts: '자동' });
  assert.match(auto, /짧은 칸은 칸마다 한 장/);
  const plain = buildPrompt({ brand: 'lab-mn', sheets: ['C:/a/정지컷_01.jpg'], speech: 'C:/a/말.txt', cuts: false });
  assert.doesNotMatch(plain, /짧은 칸은 칸마다 한 장/);
  assert.match(buildWorthPrompt({ brand: 'lab-mn', sheets: ['C:/a/정지컷_01.jpg'], speech: 'C:/a/말.txt', cuts: '자동' }), /짧은 칸은 칸마다 한 장/);
});

test('자동 칸 — 실제 ffmpeg로 0.5초 칸이 있는 영상을 만들면 그 칸이 장면에 들고, --컷 끔은 예전 장면 그대로다', { skip: spawnSync('ffmpeg', ['-version']).status !== 0 && 'ffmpeg 없음' }, () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), '자동칸-'));
  try {
    const v = path.join(dir, 'v.mp4');
    // 0~4.2초 검정 · 4.2~4.7초 흰색(0.5초 칸 — 기본 장면 4 · 6초 사이) · 4.7~7초 검정
    const r = spawnSync('ffmpeg', ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'color=c=black:s=180x320:d=4.2:r=24', '-f', 'lavfi', '-i', 'color=c=white:s=180x320:d=0.5:r=24',
      '-f', 'lavfi', '-i', 'color=c=black:s=180x320:d=2.3:r=24', '-filter_complex', '[0][1][2]concat=n=3:v=1:a=0', '-pix_fmt', 'yuv420p', v], { encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
    const 말 = path.join(dir, '말.txt');
    fs.writeFileSync(말, '0.0s  (말 없음)\n');
    const run = (extra) => spawnSync(process.execPath, [path.join(__dirname, '..', 'tools', '낯선이시험.js'), v, '--말', 말, '--브랜드', 'lab-mn', '--밖', path.join(dir, `out${extra.length}`), '--지난', '없음', ...extra], { encoding: 'utf8' });
    const auto = run([]);
    assert.equal(auto.status, 0, auto.stderr);
    assert.match(auto.stdout, /자동 칸: 장면 바뀜 2곳\(문턱 0\.1\) · 기본 장면이 못 덮은 칸 1곳/);
    assert.match(fs.readFileSync(path.join(dir, 'out0', '질문.md'), 'utf8'), /짧은 칸은 칸마다 한 장/);
    const off = run(['--컷', '끔']);
    assert.equal(off.status, 0, off.stderr);
    assert.doesNotMatch(off.stdout, /자동 칸/);
    assert.doesNotMatch(fs.readFileSync(path.join(dir, 'out2', '질문.md'), 'utf8'), /짧은 칸은 칸마다 한 장/);
    const auto칸 = Number(/장면 (\d+)칸/.exec(auto.stdout)[1]);
    const off칸 = Number(/장면 (\d+)칸/.exec(off.stdout)[1]);
    assert.equal(auto칸, off칸 + 1);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

// 중간 편집본(11-20) — 30초 시험 판처럼 유호님께 보내기 전의 판은 칸마다 누가 · 무엇을 · 왜를 묻고(15번), 끝 · 브랜드 회상은 묻지 않는다.
//   11-20 경산 공모전 편 앞 30초를 이 시험 없이 보냈다가 「연계도 안되고 처음에 할머니가 왜 입 막고 호호 부는지 이해도 안가」를 들었다.
test('--중간: 15번(칸마다 누가 · 무엇을 · 왜 · 끊김)을 묻고 11 · 12번은 「중간 판」으로 비운다 — 기본 질문은 그대로다', () => {
  const 중간 = buildPrompt({ brand: '공모전', sheets: ['s1.jpg'], speech: 'm.txt', 중간: true });
  assert.match(중간, /^15\. 칸마다\(칸 왼쪽 위 숫자 초\) 누가 · 무엇을 · 왜 하는지 한 줄씩.*「왜 모름」.*「끊김 — 무엇이 안 이어지나」/m);
  assert.match(중간, /^11\. \(편집 중인 앞부분이라 묻지 않는다/m);
  assert.match(중간, /^12\. \(편집 중인 앞부분이라 묻지 않는다/m);
  assert.match(중간, /^13\. 보고 난 기분/m);
  assert.match(중간, /편집 중인 앞부분이다/);
  const 기본 = buildPrompt({ brand: '공모전', sheets: ['s1.jpg'], speech: 'm.txt' });
  assert.doesNotMatch(기본, /^15\. /m);
  assert.match(기본, /^11\. 끝 3초/m);
  assert.match(기본, /전체 700자 안팎/);
  assert.match(require('../tools/낯선이시험.js').중간관문, /시험관 둘이 같은 칸을 「왜 모름」 · 「끊김」이라 하면 유호님께 보내지 않는다/);
});

test('㉓ 화면 글 먼저(11-23 유호님 「2번: 렌더 직후 먼저」) — LAB 편은 질문 전에 재고, 고칠 것이 있으면 멈춘다', () => {
  const { 화면글먼저 } = require('../tools/낯선이시험.js');
  const 줄들 = [];
  const 찍기 = (x) => 줄들.push(x);
  const 부름 = [];
  const 검사 = (줄) => (video, opts) => { 부름.push(opts.언어); return { 대상: true, 편: 'docs/마케팅/LAB_시험_mn_20261124', 줄 }; };
  const 고칠 = { level: '고칠 것', code: 'screen-text-핵심', where: '화면 글 out/final.mp4', message: '답 · 뜻풀이 「САЛЮТ」이 1.1초만 있다' };
  const 볼 = { level: '확인할 것', code: 'screen-text-읽기', where: '화면 글 out/final.mp4', message: '긴 줄' };
  const 영상 = path.join('docs', '마케팅', 'LAB_시험_mn_20261124', 'out', 'final.mp4');
  assert.equal(화면글먼저(영상, 'lab-mn', {}, { 검사: 검사([고칠, 볼]), 찍기 }).막음, true);
  assert.match(줄들[0], /고칠 것 1줄: 재료를 만들지 않았다/);
  assert.ok(줄들.some((x) => /확인할 것 · .*긴 줄/.test(x)));
  assert.deepEqual(부름, ['mn']);
  assert.equal(화면글먼저(영상, 'lab-cn', {}, { 검사: 검사([볼]), 찍기 }).막음, false);
  assert.equal(부름[1], 'zh-Hans');
  // LAB 밖 브랜드 · 첫 컷 확인(--첫컷… · 장면/ 영상)은 재지 않는다
  for (const [v, brand, opts] of [[영상, 'synkbrief', {}], [영상, 'pulse', {}], [영상, 'lab-mn', { 첫컷시작: '0' }], [path.join('docs', '마케팅', 'LAB_시험_mn_20261124', '장면', 'a.mp4'), 'lab-mn', {}]]) {
    assert.equal(화면글먼저(v, brand, opts, { 검사: () => { throw new Error('부르면 안 된다'); }, 찍기 }).막음, false);
  }
  // 편 폴더 밖 영상은 막지 않되 한 줄 알린다(Fable 설계 검토 11-24)
  const 밖줄 = [];
  assert.equal(화면글먼저(path.join(os.tmpdir(), 'final.mp4'), 'lab-mn', {}, { 찍기: (x) => 밖줄.push(x) }).막음, false);
  assert.ok(밖줄.some((x) => /편 폴더\(docs\/마케팅\/<편>\) 밖 영상이라 재지 않았다/.test(x)));
});

// 12-04 그래픽 편 질문 — synkbrief · yuhobuilds만 16(시인성) · 17(장면 사이 개연성)을 뒤에 붙인다. 1~15번 번호는 밀지 않는다
test('그래픽 편 질문(12-04) — synkbrief · yuhobuilds는 16 · 17번, --중간이면 17번 생략, LAB · PULSE · 공모전은 그대로, 끄면 예전 질문', (t) => {
  const 묻기 = (brand, o = {}, opts) => buildPrompt({ brand, sheets: ['s1.jpg'], speech: 'm.txt', ...o }, opts);
  for (const brand of ['synkbrief', 'yuhobuilds']) {
    assert.equal(시청자[brand].그래픽점검, true, brand);
    const p = 묻기(brand);
    assert.match(p, /^16\. 휴대폰 크기 그대로 봤을 때 핵심 앱 화면 · 그림 · 피사체가 너무 작거나 어두워서 .*없으면 「없음」\.$/m, brand);
    assert.match(p, /^17\. 바로 앞 장면에서 다음 장면으로 넘어갈 때 맥락이 끊겨 「왜 갑자기 이 장면이 나왔지\?」 .*없으면 「없음」\.$/m, brand);
    assert.ok(p.indexOf('\n11. ') < p.indexOf('\n16. ') && p.indexOf('\n16. ') < p.indexOf('\n17. '), `${brand}: 11 → 16 → 17 차례`);
    assert.doesNotMatch(p, /^1[2-5]\. /m, `${brand}: 12~15번은 생기지 않는다`);
    // --중간: 15번이 칸마다 개연성을 물으니 17번은 빼고 16번만, 비교용 안내도 16번까지만
    const 중간 = 묻기(brand, { 중간: true, previous: [{ file: 'p.jpg' }] });
    assert.match(중간, /^15\. /m);
    assert.match(중간, /^16\. /m);
    assert.doesNotMatch(중간, /^17\. /m, `${brand}: --중간이면 17번 없음`);
    assert.match(중간, /1~8번과 10 · 11 · 16번은 이 영상만 보고/);
    assert.ok(중간.indexOf('\n15. ') < 중간.indexOf('\n16. '), '15 → 16 차례');
    // 끄기 — 옵션 · 첫 인자 · 환경 변수 모두 예전 질문과 한 글자도 다르지 않다
    const 옛 = 묻기(brand, {}, { 그래픽질문: false });
    assert.doesNotMatch(옛, /^1[67]\. /m);
    assert.equal(묻기(brand, { 그래픽질문: false }), 옛);
    const 옛env = process.env.SYNK_그래픽질문;
    process.env.SYNK_그래픽질문 = '끔';
    try { assert.equal(묻기(brand), 옛, `${brand}: SYNK_그래픽질문=끔`); } finally { if (옛env === undefined) delete process.env.SYNK_그래픽질문; else process.env.SYNK_그래픽질문 = 옛env; }
    assert.equal(p.replace(/\n16\. [^\n]*\n17\. [^\n]*/, ''), 옛, `${brand}: 켜도 16 · 17번 두 줄만 더해진다`);
  }
  for (const brand of ['lab-en', 'lab-mn', 'lab-cn', 'lab-mm', 'pulse', '공모전']) {
    assert.ok(!시청자[brand].그래픽점검, brand);
    for (const o of [{}, { 중간: true }, { previous: [{ file: 'p.jpg' }] }]) {
      const p = 묻기(brand, o);
      assert.doesNotMatch(p, /^1[67]\. /m, brand);
      assert.equal(p, 묻기(brand, o, { 그래픽질문: false }), `${brand}: 켜고 끔이 같다(바뀐 것 없음)`);
    }
  }
  assert.match(묻기('pulse', { previous: [{ file: 'p.jpg' }] }), /1~8번과 10~14번은 이 영상만 보고/);
  assert.match(묻기('lab-en', { previous: [{ file: 'p.jpg' }] }), /1~8번은 이 영상만 보고/);
  // CLI 끄기 인자는 값 없는 선택이다 — 영상 인자를 먹지 않는다(쓰는 법 오류로 끝 코드 2)
  const { spawnSync } = require('node:child_process');
  const r = spawnSync(process.execPath, [path.join(__dirname, '..', 'tools', '낯선이시험.js'), '--그래픽질문끔'], { encoding: 'utf8' });
  assert.equal(r.status, 2);
  assert.match(r.stderr, /쓰는 법/);
});

// 12-07 첫 3초 무음 관문 — synkbrief · yuhobuilds 최종 판에만 블라인드 무음 질문 · 진단 · 자료 링크 점검을 더 만든다. 기존 질문.md는 그대로다
test('첫 3초 무음 관문 켜짐 조건 — synkbrief · yuhobuilds만, --중간 · --무음질문끔 · SYNK_무음질문=끔이면 끔', () => {
  const { 무음관문켬, 편폴더 } = require('../tools/낯선이시험.js');
  assert.equal(무음관문켬({ 브랜드: 'synkbrief' }), true);
  assert.equal(무음관문켬({ 브랜드: 'yuhobuilds' }), true);
  for (const brand of ['lab-en', 'lab-mn', 'pulse', '공모전']) assert.equal(무음관문켬({ 브랜드: brand }), false, brand);
  assert.equal(무음관문켬({ 브랜드: 'synkbrief', 중간: true }), false);
  assert.equal(무음관문켬({ 브랜드: 'synkbrief', 무음질문끔: true }), false);
  const 옛 = process.env.SYNK_무음질문;
  process.env.SYNK_무음질문 = '끔';
  try { assert.equal(무음관문켬({ 브랜드: 'synkbrief' }), false); } finally { if (옛 === undefined) delete process.env.SYNK_무음질문; else process.env.SYNK_무음질문 = 옛; }
  const ep = path.resolve('docs', '마케팅', 'synkbrief_시험_20261207');
  assert.equal(편폴더(path.join(ep, '최종.mp4')), ep);
  assert.equal(편폴더(path.join(ep, '게시', 'v.mp4')), ep);
  assert.equal(편폴더(path.join(os.tmpdir(), 'v.mp4')), null);
});

test('첫 3초 무음 재료가 실패해도 경고 한 줄만 남기고 던지지 않는다', (t) => {
  const { 첫3초무음재료 } = require('../tools/낯선이시험.js');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), '무음실패-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const 관문 = { 무음첫3초만들기: () => { throw new Error('ffmpeg 실패(무음 클립): 없음'); }, 무음질문만들기: () => '', 자료링크점검: () => { throw new Error('부르면 안 된다'); } };
  const r = 첫3초무음재료(path.join(dir, 'v.mp4'), dir, { 브랜드: 'synkbrief' }, { duration: 5 }, { 관문 });
  assert.equal(r.질문, false);
  assert.equal(r.줄.length, 1);
  assert.match(r.줄[0], /^ {2}경고: 첫 3초 무음 재료를 못 만들었다 — ffmpeg 실패/);
  assert.ok(!fs.existsSync(path.join(dir, '첫3초_무음_질문.md')));
  assert.ok(!fs.existsSync(path.join(dir, '무음블라인드', '첫3초_무음_질문.md')));
  const r2 = 첫3초무음재료(path.join(dir, 'v.mp4'), dir, { 브랜드: 'synkbrief', 편: path.join(dir, '없는편') }, { duration: 5 }, { 관문 });
  assert.match(r2.줄[1], /--편 .*폴더가 없어 자료 링크 점검을 건너뛰었다/);
});

test('첫 3초 무음 관문 — 실제 ffmpeg로 synkbrief 편을 돌리면 무음 재료 · 블라인드 질문 · 자료 링크 점검이 함께 생기고, 끄면 예전 재료만', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), '무음통합-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const ep = path.join(root, 'docs', '마케팅', 'synkbrief_시험_20261207');
  fs.mkdirSync(path.join(ep, '게시'), { recursive: true });
  fs.writeFileSync(path.join(ep, '게시', '자료.json'), JSON.stringify({ 채널: 'synkbrief', 편이름: '시험', 제목: '시험 자료', 단계: [{ 문장: '하나' }] }));
  fs.writeFileSync(path.join(ep, '게시', '원고.json'), JSON.stringify({ caption: '정리는 synk.im/brief/시험 에서' }));
  const v = path.join(ep, '최종.mp4');
  const g = spawnSync('ffmpeg', ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'color=c=black:s=180x320:d=1:r=24', '-f', 'lavfi', '-i', 'color=c=yellow:s=180x320:d=4:r=24',
    '-filter_complex', '[0][1]concat=n=2:v=1:a=0', '-pix_fmt', 'yuv420p', v], { encoding: 'utf8' });
  assert.equal(g.status, 0, g.stderr);
  const 말 = path.join(root, '말.txt');
  fs.writeFileSync(말, '0.0s  비밀 대본 문장\n');
  const run = (out, extra = [], env = {}) => spawnSync(process.execPath, [path.join(__dirname, '..', 'tools', '낯선이시험.js'), v, '--말', 말, '--브랜드', 'synkbrief', '--밖', out, '--지난', '없음', '--컷', '끔', ...extra],
    { encoding: 'utf8', env: { ...process.env, ...env } });
  const on = path.join(root, 'on');
  const r = run(on);
  assert.equal(r.status, 0, r.stderr);
  for (const f of ['질문.md', '볼이유_질문.md', '말.txt', '자료링크_점검.json']) assert.ok(fs.existsSync(path.join(on, f)), f);
  // 블라인드 재료는 무음블라인드/에만 있고, 그 폴더에는 말.txt · 질문.md · 자료링크_점검.json이 없다(12-07 2차 교차 검수 P1)
  const 블라인드 = path.join(on, '무음블라인드');
  const 정보 = JSON.parse(fs.readFileSync(path.join(on, '영상정보.json'), 'utf8'));
  assert.deepEqual(정보, {
    schema: 'synk-stranger-video/v1', brand: 'synkbrief', videoPath: path.resolve(v), videoSha256: sha256(v),
    durationSec: 5, hasAudio: false, intermediate: false, previous: [],
    silentBlind: {
      dir: '무음블라인드', video: '첫3초_무음.mp4', videoSha256: sha256(path.join(블라인드, '첫3초_무음.mp4')),
      sheet: '첫3초_시트.jpg', smallSheet: '첫3초_작은시트.jpg', prompt: '첫3초_무음_질문.md',
    },
  });
  assert.doesNotMatch(JSON.stringify(정보), /비밀 대본|자료\.json|한 문장/);
  assert.deepEqual(fs.readdirSync(블라인드).sort(), ['첫3초_무음.mp4', '첫3초_무음_시트.jpg', '첫3초_무음_질문.md', '첫3초_작은화면.jpg', '첫3초_진단.json'].sort());
  for (const f of ['첫3초_무음.mp4', '첫3초_무음_시트.jpg', '첫3초_작은화면.jpg', '첫3초_진단.json', '첫3초_무음_질문.md']) assert.ok(!fs.existsSync(path.join(on, f)), `${f}는 위 폴더에 없다`);
  const q = fs.readFileSync(path.join(블라인드, '첫3초_무음_질문.md'), 'utf8');
  assert.doesNotMatch(q, /비밀 대본|말\.txt|질문\.md/, '무음 질문에는 대본이 새지 않는다');
  // 질문 · 진단 JSON에 사용자 홈 경로 · 편 폴더 이름이 들어가지 않는다 — 그림은 같은 폴더의 파일 이름으로만 가리킨다(12-07 교차 검수 P1)
  const 진단글 = fs.readFileSync(path.join(블라인드, '첫3초_진단.json'), 'utf8');
  const 금지 = [os.homedir(), os.homedir().split(path.sep).join('/'), JSON.stringify(os.homedir()).slice(1, -1), path.basename(os.homedir()), root, 'synkbrief_시험_20261207']
    .filter((x) => x && x.length >= 3);
  for (const [이름, 글] of [['첫3초_무음_질문.md', q], ['첫3초_진단.json', 진단글]]) {
    for (const x of 금지) assert.ok(!글.includes(x), `${이름}에 「${x}」가 들어 있다`);
  }
  assert.match(q, /: 첫3초_무음_시트\.jpg — /);
  assert.match(q, /: 첫3초_작은화면\.jpg — /);
  assert.match(q, /이 질문 파일과 같은 폴더\(무음블라인드\)에 있는 아래 그림 두 장만/);
  assert.deepEqual(['영상', '클립', '시트', '작은시트'].map((k) => JSON.parse(진단글)[k]), ['영상.mp4', '첫3초_무음.mp4', '첫3초_무음_시트.jpg', '첫3초_작은화면.jpg']);
  assert.match(fs.readFileSync(path.join(on, '질문.md'), 'utf8'), /^17\. /m, '기존 질문은 그대로');
  assert.equal(JSON.parse(fs.readFileSync(path.join(on, '자료링크_점검.json'), 'utf8')).상태, '통과');
  assert.match(r.stdout, /자료 링크 점검: synkbrief_시험_20261207 — 통과/);
  const 줄들 = r.stdout.split(/\r?\n/);
  const 다음 = 줄들.findIndex((x) => x.startsWith('다음: '));
  const 무음 = 줄들.indexOf('  → 첫 3초 무음(12-04 개편): 무음블라인드/첫3초_무음_질문.md를 기획·대본 없이 독립 시험관 1명에게 먼저 주어 소리 없이 변화가 읽히는지 확인한다(그 폴더만 열게 한다).');
  assert.ok(다음 >= 0 && 무음 > 다음, r.stdout);
  // 끄기 — 인자 · 환경 변수 · --중간
  for (const [name, extra, env] of [['off1', ['--무음질문끔'], {}], ['off2', [], { SYNK_무음질문: '끔' }], ['off3', ['--중간'], {}]]) {
    const out = path.join(root, name);
    const x = run(out, extra, env);
    assert.equal(x.status, 0, x.stderr);
    assert.ok(fs.existsSync(path.join(out, '질문.md')), name);
    const off = JSON.parse(fs.readFileSync(path.join(out, '영상정보.json'), 'utf8'));
    assert.equal(off.silentBlind, null);
    assert.equal(off.intermediate, name === 'off3');
    assert.ok(!fs.existsSync(path.join(out, '첫3초_무음_질문.md')) && !fs.existsSync(path.join(out, '무음블라인드')) && !fs.existsSync(path.join(out, '자료링크_점검.json')), name);
    assert.doesNotMatch(x.stdout, /첫 3초 무음/, name);
  }
  // --편으로 다른 편 폴더를 주면 그 편을 점검한다
  const 다른 = path.join(root, 'docs', '마케팅', 'synkbrief_다른_20261206');
  fs.mkdirSync(path.join(다른, '게시'), { recursive: true });
  fs.writeFileSync(path.join(다른, '게시', '원고.json'), JSON.stringify({ caption: 'synk.im/brief/x-20261101' }));
  const y = run(path.join(root, 'ep'), ['--편', 다른]);
  assert.equal(y.status, 0, y.stderr);
  assert.match(y.stdout, /자료 링크 점검: synkbrief_다른_20261206 — 문제/);
});

test('영상정보의 오디오는 실제 스트림으로 판단하고 지난 편은 번호와 파일명만 남긴다', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'stranger-audio-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const video = path.join(dir, 'sample.mp4'), out = path.join(dir, 'out');
  const g = spawnSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'color=s=96x160:d=2',
    '-f', 'lavfi', '-i', 'anullsrc=d=2', '-c:v', 'libx264', '-c:a', 'aac', video], { encoding: 'utf8' });
  assert.equal(g.status, 0, g.stderr);
  const speech = path.join(dir, 'speech.txt');
  fs.writeFileSync(speech, '인물 이름 비공개');
  const r = spawnSync(process.execPath, [require.resolve('../tools/낯선이시험.js'), video, '--말', speech,
    '--브랜드', 'pulse', '--지난', video, '--밖', out, '--컷', '0'], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  const v = JSON.parse(fs.readFileSync(path.join(out, '영상정보.json'), 'utf8'));
  assert.equal(v.hasAudio, true);
  assert.equal(v.silentBlind, null);
  assert.deepEqual(v.previous, [{ index: 1, file: '지난1_sample.jpg' }]);

  // 같은 폴더를 첫 컷 확인용으로 다시 쓰면 전체 영상 시험 표시를 지운다. 실제 눈은 부르지 않는다.
  const 대역 = path.join(dir, 'first-cut.cjs');
  fs.writeFileSync(대역, `
    const cp = require('node:child_process'), spawn = cp.spawnSync;
    cp.spawnSync = (cmd, args, opts) => args.some(x => String(x).endsWith('첫컷검사.py'))
      ? { status: 0, stdout: '' } : spawn(cmd, args, opts);
  `);
  const cut = spawnSync(process.execPath, ['--require', 대역, require.resolve('../tools/낯선이시험.js'), video, '--말', speech,
    '--브랜드', 'pulse', '--지난', '없음', '--밖', out, '--첫컷', dir, '--첫컷시작', '0', '--첫컷끝', '1', '--첫컷주문', '첫 장면'],
  { encoding: 'utf8' });
  assert.equal(cut.status, 0, cut.stderr);
  assert.ok(fs.existsSync(path.join(out, '질문.md')));
  assert.ok(!fs.existsSync(path.join(out, '영상정보.json')));
});

test('첫 3초 무음 관문 — 편 제목이 짧은 영상 파일 이름(눈사람.mp4)도 블라인드 진단에 새지 않고, 다시 돌리면 블라인드 폴더를 새로 채운다(12-07 2차 교차 검수 P1)', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), '무음제목-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const ep = path.join(root, 'docs', '마케팅', 'synkbrief_눈사람_20261207');
  fs.mkdirSync(path.join(ep, '게시'), { recursive: true });
  fs.writeFileSync(path.join(ep, '게시', '원고.json'), JSON.stringify({ caption: '정리는 synk.im/brief/눈사람-20261207 에서' }));
  const v = path.join(ep, '눈사람.mp4');
  const g = spawnSync('ffmpeg', ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'color=c=white:s=180x320:d=4:r=24', '-pix_fmt', 'yuv420p', v], { encoding: 'utf8' });
  assert.equal(g.status, 0, g.stderr);
  const 말 = path.join(root, '말.txt');
  fs.writeFileSync(말, '0.0s  눈사람 대본\n');
  const out = path.join(root, 'out');
  fs.mkdirSync(path.join(out, '무음블라인드'), { recursive: true });
  fs.writeFileSync(path.join(out, '무음블라인드', '심사기록.md'), '기존 검수 기록');
  fs.writeFileSync(path.join(out, '무음블라인드', '첫3초_진단.json'), JSON.stringify({ 영상: '옛눈사람.mp4' }));
  const r = spawnSync(process.execPath, [path.join(__dirname, '..', 'tools', '낯선이시험.js'), v, '--말', 말, '--브랜드', 'synkbrief', '--밖', out, '--지난', '없음', '--컷', '끔'], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  const 블라인드 = path.join(out, '무음블라인드');
  const 파일들 = fs.readdirSync(블라인드);
  assert.ok(파일들.includes('심사기록.md'), '기존 사용자 검수 파일은 지우지 않는다');
  for (const f of 파일들.filter((x) => x !== '심사기록.md' && /\.(md|json)$/.test(x))) {
    const 글 = fs.readFileSync(path.join(블라인드, f), 'utf8');
    assert.ok(!글.includes('눈사람'), `${f}에 편 제목이 들어 있다`);
  }
  assert.equal(JSON.parse(fs.readFileSync(path.join(블라인드, '첫3초_진단.json'), 'utf8')).영상, '영상.mp4');
  assert.ok(fs.existsSync(path.join(out, '자료링크_점검.json')));
});
