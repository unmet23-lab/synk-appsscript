'use strict';

// 미학 맹검(tools/미학맹검.js) — 아르곤을 부르지 않고 본다: 점검표 읽기 · 기준 글 · 4장 묶음 · 지시문 · 답 모으기 · 끝 코드.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const 맹검 = require('../tools/미학맹검.js');

const 표 = [
  '## 점검표', '',
  '| # | 자리 | 유호님 말씀 | 이렇게 본다 | 대신 |', '|---|---|---|---|---|',
  '| 1 | 끝 화면 | 11-04 「밑에 써있는게 슬롭같은데?」 | 납작한 색 판에 큰 글자를 얹었나. [끝판검사.py](../x/끝판검사.py)가 잰다 | 판을 쓰지 않는다 |',
  '| 24 | 제품 옆 강조 글 | 11-06 「이거 좀 짜친다」 | **기본 굵은 고딕**을 친 글자인가 | 직접 그린 타이포 |',
  '| 표 | 아님 | x | y | z |',
].join('\n');

test('점검표 번호 줄만 읽고 링크 · 굵게를 걷는다', () => {
  const 줄들 = 맹검.기준읽기(표);
  assert.deepEqual(줄들.map(r => r.번호), [1, 24]);
  assert.equal(줄들[0].본다, '납작한 색 판에 큰 글자를 얹었나. 끝판검사.py가 잰다');
  assert.equal(줄들[1].본다, '기본 굵은 고딕을 친 글자인가');
  const 글 = 맹검.기준글(줄들);
  assert.match(글, /^K1 \[영상 · 끝 화면\] 납작한 색 판/m, '매체를 안 적은 옛 줄은 영상');
  assert.match(글, /K24 \[영상 · 제품 옆 강조 글\].*말씀: 11-06 「이거 좀 짜친다」/);
  assert.match(글, /재료나 기법.*넓혀 읽지 않는다/, '11-08 첫 실측 — 영상 속 펠트 CG 지적이 고르신 펠트 정물 기각으로 번졌다');
  assert.match(글, /통과한 판[\s\S]*\(아직 없음\)/);
});

test('통과한 판(G줄)과 매체 표시를 읽어 기준 글에 함께 싣는다', () => {
  const 글 = [표, '', '## 통과한 판', '', '| # | 자리 | 유호님 말씀 | 무엇이 좋았나 |', '|---|---|---|---|',
    '| G1 | 그림 · 링크드인 커버 | 11-05 「이걸로」 | 펠트 실물 한 장 · 빛 하나 · 글 없음 |',
    '| 2 | SNS · 카드 글자 | 11-03 「최악」 | 흰 굵은 글자에 검은 테인가 | 색 하나 |'].join('\n');
  const 지적 = 맹검.기준읽기(글), 통과 = 맹검.통과읽기(글);
  assert.deepEqual(지적.map(r => `${r.번호}:${r.매체}`), ['1:영상', '24:영상', '2:SNS']);
  assert.deepEqual(통과.map(r => `G${r.번호}:${r.매체}:${r.자리}`), ['G1:그림:링크드인 커버']);
  const 기준 = 맹검.기준글(지적, 통과);
  assert.match(기준, /^K2 \[SNS · 카드 글자\]/m);
  assert.match(기준, /^G1 \[그림 · 링크드인 커버\] 펠트 실물 한 장/m);
  assert.deepEqual(맹검.매체가르기('화면 · 첫 화면'), { 매체: '화면', 자리: '첫 화면' });
});

test('실제 점검표를 읽으면 기준 줄이 20줄 넘게 나온다', () => {
  const 글 = fs.readFileSync(path.join(__dirname, '..', 'docs', '마케팅', '제작양식', '광고영상_슬롭점검표.md'), 'utf8');
  assert.ok(맹검.기준읽기(글).length >= 20);
});

test('한 대화 4장 — 쌍은 같은 대화에, 나머지는 빈자리부터', () => {
  const 번호 = ['01', '02', '03', '04', '05', '06', '07', '08', '09'];
  const 묶음 = 맹검.묶음나누기(번호, [['01', '09'], ['02', '08']]);
  assert.ok(묶음.every(b => b.length <= 맹검.한대화));
  assert.deepEqual(묶음.flat().sort(), 번호);
  const 같이 = (a, b) => 묶음.some(x => x.includes(a) && x.includes(b));
  assert.ok(같이('01', '09') && 같이('02', '08'));
  assert.equal(묶음.length, 3);
});

test('지시문은 아르곤 웹 한도(4,300자) 안이고 판정이 드러나는 낱말이 없다', () => {
  const 화면 = Array.from({ length: 4 }, (_, i) => ({ 번호: `0${i + 1}`, 설명: '가상 러닝화 광고의 끝 화면(9:16)' }));
  const 글 = 맹검.지시문(화면, [['01', '02']]);
  assert.ok(글.length < 4300, `${글.length}자`);
  assert.match(글, /유호님_기준/);
  assert.match(글, /쌍: \(01, 02\)/);
  assert.ok(!/새 판|옛 판|고친 판/.test(글));
});

test('답 모으기: 꼴이 아닌 판정 · 모르는 번호는 버리고, 빠진 화면은 끝 코드 2', () => {
  const 모음 = 맹검.답모으기([
    { 낱장: [{ 번호: '01', 판정: '기각', 점수: 3, 약점: ['[K24] 강조 글'], 강점: '빛' }, { 번호: '9', 판정: '그대로 냄' }, { 번호: '02', 판정: '좋음' }], 쌍: [{ 쌍: '01-02', 고름: '02', 까닭: '…' }] },
    null,
  ], ['01', '02']);
  assert.deepEqual(모음.낱장.map(x => x.번호), ['01']);
  assert.deepEqual(모음.빠짐, ['02']);
  assert.equal(맹검.끝코드(모음), 2);
  assert.equal(맹검.끝코드({ 낱장: [{ 판정: '기각' }], 빠짐: [] }), 1);
  assert.equal(맹검.끝코드({ 낱장: [{ 판정: '고쳐서 냄' }], 빠짐: [] }), 0);
});

test('모음 JSON: 매체로 고르고, 점검표 줄이 있거나 질문이 빈 항목은 빼며, 범위 주의를 달아 싣는다', () => {
  const 글 = JSON.stringify({
    지적: [
      { id: 'C001', 매체: '영상', 자리: '끝 화면', 질문: '판을 덮었나', 말씀: '「슬롭」', 점검표행: 1 },
      { id: 'C002', 매체: 'SNS', 자리: '카드 글자', 질문: '흰 굵은 글자에 검은 테인가', 말씀: '「최악」', '범위 주의': '영상 자막에는 넓히지 않는다' },
      { id: 'C003', 매체: '소리', 자리: '목소리', 질문: 'AI 같나', 말씀: '「AI 같아」' },
      { id: 'C004', 매체: '화면', 자리: '첫 화면', 질문: '', 말씀: 'x' },
    ],
    통과: [{ id: 'P001', 매체: '그림', 자리: '커버', 질문: '펠트 실물 한 장인가', 말씀: '「훨씬 낫다」' }],
  });
  const 기본 = 맹검.모음읽기(글);
  assert.deepEqual(기본.지적.map(x => x.id), ['C002'], '점검표행이 있는 C001 · 소리 C003 · 질문 빈 C004는 뺀다');
  assert.deepEqual(기본.통과.map(x => x.id), ['P001']);
  assert.deepEqual(맹검.모음읽기(글, ['영상']).지적, [], '영상만 고르면 SNS 지적은 안 붙는다');
  assert.deepEqual(맹검.모음읽기('{깨진'), { 지적: [], 통과: [] });
  const 기준 = 맹검.기준글([], [], 기본);
  assert.match(기준, /^C002 \[SNS · 카드 글자\] 흰 굵은 글자에 검은 테인가 \/ 말씀: 「최악」 \(범위 주의: 영상 자막에는 넓히지 않는다\)$/m);
  assert.match(기준, /^P001 \[그림 · 커버\] 펠트 실물 한 장인가/m);
  assert.ok(!/\(아직 없음\)/.test(기준), '모음에 통과가 있으면 「아직 없음」을 쓰지 않는다');
});

test('실제 모음 JSON은 매체마다 지적이 있고, 넷을 합친 기본이 가장 많다', () => {
  const 글 = fs.readFileSync(path.join(__dirname, '..', 'docs', '마케팅', '제작양식', '슬롭점검_모음.json'), 'utf8');
  const 넷 = 맹검.모음읽기(글);
  for (const 매 of ['영상', 'SNS', '화면', '그림']) {
    const r = 맹검.모음읽기(글, [매]);
    assert.ok(r.지적.length > 0, `${매} 지적`);
    assert.ok(r.지적.length < 넷.지적.length, `${매}만 고르면 줄어든다`);
    assert.ok(r.지적.every(x => x.매체 === 매));
  }
  assert.ok(넷.지적.every(x => /^C\d+$/.test(x.id)) && 넷.통과.every(x => /^P\d+$/.test(x.id)));
});

test('인자 --매체: 기본은 소리를 뺀 넷, 쉼표로 여럿, 모르는 매체는 거른다', () => {
  assert.deepEqual(맹검.인자(['a.png']).매체, ['영상', 'SNS', '화면', '그림']);
  assert.deepEqual(맹검.인자(['a.png', '--매체', 'SNS, 화면', '--참고', '없음=시험']).매체, ['SNS', '화면']);
  assert.throws(() => 맹검.인자(['a.png', '--매체', '영화']), /--매체는/);
  assert.throws(() => 맹검.인자(['a.png', '--매체']), /--매체는/);
});

test('저장소경로: 편 폴더 기록에는 저장소 안 상대 경로 · 밖이면 파일 이름만(이 PC 사용자 폴더 경로를 올리지 않는다)', () => {
  const 바탕 = path.resolve(__dirname, '..');
  assert.equal(맹검.저장소경로(path.join(바탕, '.tmp', '미학맹검', '가', '결과.md'), [바탕]), '.tmp/미학맹검/가/결과.md');
  assert.equal(맹검.저장소경로(path.join(require('node:os').tmpdir(), 'scratch', '첫장.jpg'), [바탕]), '첫장.jpg');
  assert.ok(!/[A-Za-z]:[\\/]|Users[\\/]/.test(맹검.저장소경로('C:/Users/someone/AppData/Local/Temp/x/끝.jpg', [바탕])));
});

test('인자: 그림::설명 · --쌍 · 모르는 인자', () => {
  const o = 맹검.인자(['a.png::끝 화면', 'b.png', '--무엇', '썸네일', '--쌍', 'a.png,b.png']);
  assert.deepEqual(o.그림, [{ 파일: 'a.png', 설명: '끝 화면' }, { 파일: 'b.png', 설명: '' }]);
  assert.equal(o.무엇, '썸네일');
  assert.deepEqual(o.쌍, [['a.png', 'b.png']]);
  assert.throws(() => 맹검.인자(['--모름']));
  assert.throws(() => 맹검.인자([]));
});

// ── 11-10 LAB 하루 두 편 설계 17 · 18: 띠 · 의도 · 지문 이어받기 · 막힌 증거 · 대체 눈(가짜 ffmpeg · 가짜 아르곤 · 가짜 GPT — AI도 ffmpeg도 부르지 않는다) ──
const os = require('node:os');
const 그림눈 = require('../tools/lib/그림눈.js');
const 관문 = require('../tools/lib/미학관문.js');

test('인자: --영상 · --순간 · --의도 · --눈(Fable · 그록은 시각 대체에서 뺌) · --받기 · --적중시험', () => {
  const o = 맹검.인자(['--영상', 'a.mp4', '--순간', '6.5::연필', '--순간', '9', '--의도', '글자 그대로 그린 개그', '--편', '편', '--눈', 'gpt']);
  assert.deepEqual(o.순간, [{ 초: 6.5, 설명: '연필' }, { 초: 9, 설명: '' }]);
  assert.equal(o.눈, 'gpt');
  assert.throws(() => 맹검.인자(['--순간', '3']), /--영상과 함께/);
  assert.throws(() => 맹검.인자(['a.png', '--눈', 'fable']), /언어 교정 몫/);
  assert.throws(() => 맹검.인자(['a.png', '--눈', '그록']), /무르다/);
  assert.throws(() => 맹검.인자(['--받기', 'x', '--편', 'y']), /--눈 opus와 함께/);
  // --받기는 --편 없이도 읽는다(편 없는 화면 · 발표물 재료 — GB3). 편이 있는 재료면 opus받기가 --편을 요구하고, --막힘은 늘 --편과 함께
  assert.equal(맹검.인자(['--눈', 'opus', '--받기', 'x']).받기, 'x');
  assert.throws(() => 맹검.인자(['--눈', 'opus', '--막힘', 'x']), /--편/);
  assert.equal(맹검.인자(['--적중시험', 'd']).눈, 'gpt', '적중시험은 도구가 부르는 GPT');
  assert.ok(맹검.인자(['a.png', '--의도', 'x'.repeat(300)]).의도.length <= 200);
  assert.throws(() => 맹검.인자(['--영상', 'a.mp4', '--순간', '-1']), /0 이상/);
});

test('띠: 핵심 순간 앞뒤 1초를 0.25초 간격 8칸(0이 그 순간) — 영상 밖은 처음 · 끝 프레임으로, 칸 이름은 실제 초 차이', () => {
  assert.deepEqual(맹검.띠프레임(6.5, 30, 18.6), [165, 173, 180, 188, 195, 203, 210, 218]);
  assert.deepEqual(맹검.띠프레임(0.3, 30, 10).slice(0, 4), [0, 0, 0, 2]);
  assert.deepEqual(맹검.띠프레임(18.4, 30, 18.6).slice(-3), [557, 557, 557]);
  const 이름 = 맹검.띠이름(6.5, 맹검.띠프레임(6.5, 30, 18.6), 30);
  assert.equal(이름[4], '6.50s');
  assert.equal(이름[0], '-1.00');
  assert.equal(이름[5], '+0.27');
  assert.equal(맹검.띠간격.length, 8);
});

test('그림눈 띠필터 · 대조필터: 칸마다 이름표 · 강조 칸 빨간 테 · xstack 자리', () => {
  const f = 그림눈.띠필터(8, { 열: 4, 이름들: ['-1.00', 'a', 'b', 'c', '6.50s'], 강조: 4, 글꼴파일: 'C:/Windows/Fonts/arial.ttf' });
  assert.match(f, /\[4:v\]format=rgb24,drawtext=fontfile='C\\:\/Windows\/Fonts\/arial\.ttf':text='6\.50s'.*color=0xFF3B30\[c4\]/);
  assert.match(f, /xstack=inputs=8:layout=0_0\|w0_0\|w0\+w1_0\|w0\+w1\+w2_0\|0_h0\|w0_h0\|w0\+w1_h0\|w0\+w1\+w2_h0:fill=white\[out\]$/);
  assert.match(그림눈.띠필터(1, { 글꼴파일: null }), /^\[0:v\]format=rgb24,pad=.*\[out\]$/);
  assert.match(맹검.대조필터(3, ['S1 1.20s', 'S2', 'S3'], null), /\[r\]\[s0\]\[s1\]\[s2\]xstack=inputs=4:layout=0_0\|0_h0\|w1_h0\|w1\+w2_h0/);
});

test('격자같음: 같은 렌더는 같고, 글자 몇 px 옮김(최대 30)은 다르다', () => {
  const a = Buffer.alloc(4096, 100);
  const 잡음 = Buffer.from(a); 잡음[10] = 102; 잡음[500] = 98;
  const 옮김 = Buffer.from(a); for (let i = 0; i < 60; i += 1) 옮김[2000 + i] = 130;
  assert.equal(그림눈.격자같음(a.toString('base64'), a.toString('base64')), true);
  assert.equal(그림눈.격자같음(a.toString('base64'), 잡음.toString('base64')), true);
  assert.equal(그림눈.격자같음(a.toString('base64'), 옮김.toString('base64')), false);
  assert.equal(그림눈.격자같음(null, a.toString('base64')), false);
});

test('이어받기: 같은 컷 이름 · 같은 지문이면 지난 판정을 새 번호로, 쌍 · --다시모두 · 바뀐 컷은 다시 본다', () => {
  const 격 = (v) => Buffer.alloc(4096, v).toString('base64');
  const 지난 = { 기록: { 만든때: '2026-11-10T01:00:00Z', 이름: 'v1', 화면: [{ 번호: '01', 컷: '순간@1.20' }, { 번호: '02', 컷: '순간@4.29' }, { 번호: '03', 컷: '마스코트' }],
    낱장: [{ 번호: '01', 판정: '그대로 냄', 점수: 8 }, { 번호: '02', 판정: '기각', 점수: 3 }, { 번호: '03', 판정: '고쳐서 냄' }] },
  격자: new Map([['순간@1.20', 격(100)], ['순간@4.29', 격(100)], ['마스코트', 격(90)]]) };
  const 새 = [{ 번호: '01', 컷: '순간@4.29', 격자: 격(100) }, { 번호: '02', 컷: '순간@1.20', 격자: 격(140) }, { 번호: '03', 컷: '마스코트', 격자: 격(90) }, { 번호: '04', 컷: '새컷', 격자: 격(1) }];
  const 옮김 = 맹검.이어받기(새, 지난);
  assert.deepEqual([...옮김.keys()], ['01', '03'], '순간@1.20은 바뀌어(고친 컷) 다시 본다');
  assert.equal(옮김.get('01').판정, '기각');
  assert.deepEqual(옮김.get('01').이어받음, { 만든때: '2026-11-10T01:00:00Z', 이름: 'v1', 눈: '아르곤' });
  assert.equal(맹검.이어받기(새, 지난, { 쌍번호: new Set(['01']) }).has('01'), false);
  assert.equal(맹검.이어받기(새, 지난, { 다시모두: true }).size, 0);
  assert.equal(맹검.이어받기(새, null).size, 0);
});

test('막힘읽기: 거절 한 줄 · 보낸 글 사라짐 · 안 보내짐 · 아르곤웹 실패 줄을 꼴과 증거로 — JSON 답이면 막힘 아님', (t) => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), '막힘읽기-')); t.after(() => fs.rmSync(d, { recursive: true, force: true }));
  const 답 = (n) => path.join(d, `답_${n}.md`);
  fs.writeFileSync(답(1), '# 아르곤 답 — 2026-11-09 17:36:24\n\n대화: https://gemini.google.com/u/1/app/x\n올린 것: 화면01.jpg\n\nGemini의 응답\n\n저는 그런 것을 하도록 프로그램되지 않았습니다.\n');
  assert.deepEqual(맹검.막힘읽기(답(1)), { 꼴: '거절', 보낸때: '2026-11-09 17:36:24', 첫줄: '저는 그런 것을 하도록 프로그램되지 않았습니다.' });
  fs.writeFileSync(답(2), '# 아르곤 답\n\n```json\n{"낱장":[{"번호":"01","판정":"기각"}]}\n```');
  assert.equal(맹검.막힘읽기(답(2)), null);
  fs.writeFileSync(`${답(3)}.보냄.json`, JSON.stringify({ 시각: '2026-11-09 15:47:00', 대화: null }));
  assert.deepEqual(맹검.막힘읽기(답(3)), { 꼴: '답 없음', 보낸때: '2026-11-09 15:47:00', 첫줄: '보낸 글이 사라짐(대화 없음)' });
  fs.writeFileSync(`${답(4)}.안보내짐.json`, JSON.stringify([{ 시각: '2026-11-08 16:39:45', 까닭: '사이드바 최근 대화 15개에 없다 · 보낸 지 146분' }]));
  assert.equal(맹검.막힘읽기(답(4)).꼴, '안 보내짐');
  assert.match(맹검.막힘읽기(답(4)).첫줄, /사이드바/);
  const 실패 = 맹검.막힘읽기(답(5), '아르곤웹 · 1건\n  안 함  작업_5_ab — 보내기 전 실패가 두 번 이어짐 — 업로드 창 안 열림', '작업_5_ab');
  assert.equal(실패.꼴, '보내기 실패');
  assert.match(실패.첫줄, /업로드 창 안 열림/);
  for (const m of [맹검.막힘읽기(답(1)), 맹검.막힘읽기(답(3)), 맹검.막힘읽기(답(4)), 실패]) assert.equal(관문.막힘됨(m), true, '관문이 받는 증거 꼴');
});

test('줄꺼짐(11-12 여러 줄): 메인 ego 줄이 하나라도 켜져 있으면 막힘이 아니고, 다 꺼졌으면 끈 까닭을(같으면 한 번) 막힘으로 · 이름 붙은 ego 줄만 남으면 그 ego를 본다', async (t) => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), '줄꺼짐-')); t.after(() => fs.rmSync(d, { recursive: true, force: true }));
  const 차례 = path.join(d, '차례.py');
  let 부름 = 0;
  const 됨 = async () => { 부름 += 1; return { 됨: true, 까닭: 'ego 서버 gemini-x에 붙음' }; };
  const 안됨 = async () => { 부름 += 1; return { 됨: false, 까닭: 'ego 서버 gemini-x를 띄웠는데 30초 안에 통로가 안 생겼다' }; };
  const 다섯 = ['a', 'b', 'c', 'd', 'e'].map((k) => ({ 줄: `gemini-${k}`, 키: k, ego: '' }));
  assert.equal(await 맹검.줄꺼짐(차례, 됨, 다섯), null);
  fs.writeFileSync(path.join(d, 'gemini-a.off'), '11-08 07:41 공모전 관리 세션: a 줄 끔\n');
  assert.equal(await 맹검.줄꺼짐(차례, 됨, 다섯), null, 'a가 꺼져도 b · c · d · e로 간다');
  for (const k of 'bcde') fs.writeFileSync(path.join(d, `gemini-${k}.off`), '2026-11-12 22:00:00 아르곤웹 · 로봇 확인(sorry)\n');
  const m = await 맹검.줄꺼짐(차례, 됨, 다섯);
  assert.equal(m.꼴, '줄 꺼짐');
  assert.match(m.첫줄, /^a 줄: 11-08 07:41 공모전 관리 세션: a 줄 끔 · b,c,d,e 줄: 2026-11-12 22:00:00 아르곤웹 · 로봇 확인\(sorry\)$/);
  assert.equal(부름, 0, '메인 ego 줄만 있으면 ego 서버를 건드리지 않는다');
  assert.equal(관문.막힘됨(m), true);
  fs.writeFileSync(path.join(d, 'gemini-a.off'), '2026-11-12 22:00:00 아르곤웹 · 로봇 확인(sorry)\n');
  assert.equal((await 맹검.줄꺼짐(차례, 됨, 다섯)).첫줄, '모든 줄: 2026-11-12 22:00:00 아르곤웹 · 로봇 확인(sorry)', '까닭이 같으면 한 번');
  assert.equal((await 맹검.줄꺼짐(차례, 됨, 다섯.map((l) => ({ ...l, 꺼짐: true, 꺼진까닭: '차례가 알려 준 까닭' })))).꼴, '줄 꺼짐', '차례 줄들의 꺼짐도 본다');
  const 섞임 = [...다섯, { 줄: 'gemini-f', 키: 'f', ego: 'gemini-x' }];
  assert.equal(await 맹검.줄꺼짐(차례, 됨, 섞임), null, '켜진 줄이 이름 붙은 ego 줄뿐이어도 그 ego가 되면 간다');
  assert.equal(부름, 1);
  const 못씀 = await 맹검.줄꺼짐(차례, 안됨, 섞임);
  assert.match(못씀.첫줄, /f 줄은 ego 서버 gemini-x를 못 씀: ego 서버 gemini-x를 띄웠는데/);
  for (const k of 'bcde') fs.rmSync(path.join(d, `gemini-${k}.off`));
  assert.equal(await 맹검.줄꺼짐(차례, 됨), null, '줄 목록을 못 읽으면(옛 차례.py) 끔 파일 a · b만 — b가 켜져 있으면 간다');
});

test('아르곤부르기(11-12 · 12-07) — 보내기 · 읽기 모두 --여러줄과 역할 「맹검」으로 부른다(먼저 비는 줄을 77yuhbs부터 — 계정마다 역할별로)', () => {
  const 글 = fs.readFileSync(path.join(__dirname, '..', 'tools', '미학맹검.js'), 'utf8');
  assert.match(글, /spawn\(process\.execPath, \[아르곤, 명령, \.\.\.남은, '--여러줄', '--역할', '맹검'\]/);
});

test('아르곤부르기(11-13) — 답이 있나는 아르곤웹과 같은 잣대(답있음): 앞 판이 Gemini 오류 · 거절 문구를 써 둔 묶음도 다시 보낸다', () => {
  const 글 = fs.readFileSync(path.join(__dirname, '..', 'tools', '미학맹검.js'), 'utf8');
  const 덩이 = 글.slice(글.indexOf('async function 아르곤부르기('), 글.indexOf('function 적중읽기('));
  assert.match(덩이, /const \{ 답있음 \} = require\('\.\/아르곤웹\.js'\);/);
  assert.match(덩이, /작업들\.filter\(w => !답있음\(w\.답\)\)/);
  assert.match(덩이, /작업들\.some\(w => !답있음\(w\.답\)\)/);
  assert.doesNotMatch(덩이, /fs\.existsSync\(w\.답\)/);
  const { 답있음 } = require('../tools/아르곤웹.js');
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'mh-'));
  const 오류답 = path.join(d, '답_1.md');
  fs.writeFileSync(오류답, '# 아르곤 답 — 2026-11-13 01:49:48\n\n대화: https://gemini.google.com/u/8/app/1\n올린 것: 화면01.jpg\n\nGemini의 응답\n오류가 발생했습니다.\n다시 시도\n');
  const 진짜 = path.join(d, '답_2.md');
  fs.writeFileSync(진짜, '# 아르곤 답 — 2026-11-13 01:49:48\n\n대화: https://gemini.google.com/u/8/app/2\n올린 것: 화면01.jpg\n\nGemini의 응답\n{"낱장":[]}\n');
  assert.deepEqual([답있음(오류답), 답있음(진짜), 답있음(path.join(d, '없음.md'))], [false, true, false]);
});

test('아르곤부르기(12-05 유호님 「그렇게 해」) — 보낸 글이 사라진 묶음(표시에 대화 없음)은 보낸 지 20분 + 1분까지 기다렸다가 보내기를 한 번 더 부르고(아르곤웹이 안 보내짐 뒤 「보통」으로), 작업 파일에 「사라지면: 보통」을 단다', async () => {
  const 웹 = require('../tools/아르곤웹.js');
  const 글 = fs.readFileSync(path.join(__dirname, '..', 'tools', '미학맹검.js'), 'utf8');
  assert.match(글, /out: path\.basename\(답\), 사라지면: '보통' \}/, '맹검 작업 파일만 「사라지면: 보통」');
  const 받은답 = (답, k) => fs.writeFileSync(답, `# 아르곤 답 — 2026-12-05 01:20:00\n\n대화: https://gemini.google.com/u/2/app/${k}\n올린 것: 화면01.jpg\n\nGemini의 응답\n{"낱장":[]}\n`);
  const 판 = (첫보내기, 다시보내기 = () => {}) => {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), 'mh-'));
    const 작업들 = [1, 2].map((k) => ({ k, 작업: path.join(d, `작업_${k}.json`), 답: path.join(d, `답_${k}.md`) }));
    const 부름 = [], 쉼 = [];
    const 받은대상 = [];
    const 한번 = async (명령, 대상) => {
      부름.push(명령);
      받은대상.push(대상.map((w) => w.k));
      if (부름.length === 1) 첫보내기(작업들);
      if (부름.length === 3) 다시보내기(작업들);
      return 0;
    };
    return { 작업들, 부름, 쉼, 받은대상, 끼움: { 한번, 쉬기: async (ms) => { 쉼.push(ms); }, 지금: () => Date.parse('2026-12-05T01:06:00+09:00') } };
  };
  const 사라진표시 = (답, 시각 = '2026-12-05 01:00:00', 대화 = null) => fs.writeFileSync(웹.표시경로(답), JSON.stringify({ 시각, 계정: 2, 계정이름: '77yuhbs', 줄: 'gemini-a', 대화 }));
  // 1은 사라지고 2는 받음 → 읽기 → 01:00 + 21분까지(지금 01:06 — 15분) 쉬고 보내기 한 번 더(아르곤웹이 표시를 옮기고 보통으로 받음) → 다 받았으니 읽기 없음
  const 가 = 판((w) => { 사라진표시(w[0].답); 받은답(w[1].답, 2); }, (w) => { fs.rmSync(웹.표시경로(w[0].답)); 받은답(w[0].답, 1); });
  await 맹검.아르곤부르기(가.작업들, 가.끼움);
  assert.deepEqual(가.부름, ['보내기', '읽기', '보내기']);
  assert.deepEqual(가.쉼, [15 * 60_000]);
  // 대화가 생긴 표시(늦음 — 답이 아직 안 끝남)는 사라진 것이 아니다 — 기다리거나 다시 부르지 않는다
  const 나 = 판((w) => { 사라진표시(w[0].답, '2026-12-05 01:00:00', 'https://gemini.google.com/u/2/app/abc'); 받은답(w[1].답, 2); });
  await 맹검.아르곤부르기(나.작업들, 나.끼움);
  assert.deepEqual([나.부름, 나.쉼], [['보내기', '읽기'], []]);
  // 첫 보내기로 다 받으면 읽기도 없다 · 다시 보내기도 사라지면 그대로 끝(한 번만)
  const 다 = 판((w) => { 받은답(w[0].답, 1); 받은답(w[1].답, 2); });
  await 맹검.아르곤부르기(다.작업들, 다.끼움);
  assert.deepEqual(다.부름, ['보내기']);
  const 라 = 판((w) => { 사라진표시(w[0].답); 받은답(w[1].답, 2); }, (w) => { 사라진표시(w[0].답, '2026-12-05 01:22:00'); });
  await 맹검.아르곤부르기(라.작업들, 라.끼움);
  assert.deepEqual(라.부름, ['보내기', '읽기', '보내기', '읽기'], '다시 보낸 것도 사라지면 읽기 뒤 끝낸다(세 번째로 보내지 않는다)');
  // 보낸 때가 이상해도 25분 넘게 기다리지 않는다 · 이미 지났으면 바로 부른다
  const 마 = 판((w) => { 사라진표시(w[0].답, '2026-12-05 09:00:00'); 받은답(w[1].답, 2); });
  await 맹검.아르곤부르기(마.작업들, 마.끼움);
  assert.deepEqual(마.쉼, [25 * 60_000]);
  const 바 = 판((w) => { 사라진표시(w[0].답, '2026-12-05 00:30:00'); 받은답(w[1].답, 2); });
  await 맹검.아르곤부르기(바.작업들, 바.끼움);
  assert.deepEqual([바.부름, 바.쉼], [['보내기', '읽기', '보내기', '읽기'], []]);
  // 검수를 agy로 돌리는 동안에는 웹에서 사라진 1만 다시 보내고, agy가 못 받은 2(보냄 표시 없음)는 다시 보내지 않는다(12-25 검수 GA4). 웹이 먼저인 때는 옛날처럼 둘 다다
  for (const [agy때, 다시] of [[true, [1]], [false, [1, 2]]]) {
    const 사 = 판((w) => { 사라진표시(w[0].답, '2026-12-05 00:30:00'); });
    await 맹검.아르곤부르기(사.작업들, { ...사.끼움, agy때 });
    assert.deepEqual(사.받은대상, [[1, 2], [1, 2], 다시, 다시], `agy때 ${agy때}`);
  }
});

test('지시문: 띠 · 마스코트 대조 · 대본 의도 줄 — 긴 설명 넷 + 의도 200자도 아르곤 한도 안, 기준 없음(11-08 적중시험 꼴)', () => {
  const 화면 = [1, 2, 3].map((k) => ({ 번호: `0${k}`, 종류: '띠', 설명: 'ㄱ'.repeat(220) })).concat([{ 번호: '04', 종류: '마스코트', 설명: 'ㄴ'.repeat(220) }]);
  const 글 = 맹검.지시문(화면, [], { 의도: '배우는 사람이 ㅈ을 일본어 ス로 착각해 지우는 개그'.padEnd(200, '.') });
  assert.ok(글.length < 맹검.지시문한도, `${글.length}자`);
  assert.match(글, /대본 의도 — 결함이 아니다\): 배우는 사람이/);
  assert.match(글, /0\.25초 간격으로 찍은 8칸/);
  assert.match(글, /REF 줄은 정본/);
  assert.ok(!/새 판|옛 판|고친 판/.test(글));
  const 맨 = 맹검.지시문([{ 번호: '01', 설명: '링크드인 커버' }], [], { 기준: false });
  assert.ok(!/유호님_기준|띠|REF/.test(맨), '11-08 눈가림과 같은 맨 지시문');
});

test('채점: 11-08 눈가림 셈(기각 8 · 채택 4 · 쌍)', () => {
  const 답안 = { 답안: [{ 번호: '01', 판정: '기각' }, { 번호: '02', 판정: '기각' }, { 번호: '03', 판정: '채택' }, { 번호: '04', 판정: '기각' }], 쌍들: [{ A: '03', B: '04', 채택: '03' }] };
  const r = 맹검.채점(답안, { 낱장: [{ 번호: '01', 판정: '기각', 점수: 3 }, { 번호: '02', 판정: '고쳐서 냄', 점수: 5 }, { 번호: '03', 판정: '그대로 냄', 점수: 8 }], 쌍: [{ 쌍: '03-04', 고름: '3' }], 빠짐: ['04'] });
  assert.deepEqual({ 잡음: r.기각잡음, 반: r.기각반, 놓침: r.기각놓침, 채택: r.채택맞음, 쌍: r.쌍맞음, 없음: r.답없음 }, { 잡음: 1, 반: 1, 놓침: 0, 채택: 1, 쌍: 1, 없음: 1 });
  assert.deepEqual(r.평균점수, { 기각: 4, 채택: 8 });
});

// 이 파일의 ⑱ 단언은 도구가 남긴 기록을 옛 막음 판정으로 읽는다 — 11-12부터 기본은 권고라 부를 때만 SYNK_미학관문=막음을 켜고 원래 값으로 되돌린다
function aestheticFindingsOf(편) {
  let prep = {};
  try { prep = JSON.parse(fs.readFileSync(path.join(편, '게시', '준비.json'), 'utf8')); } catch { /* 없다 */ }
  const 앞 = process.env.SYNK_미학관문;
  process.env.SYNK_미학관문 = '막음';
  try { return 관문.aestheticFindings({ dir: 편, prep }, []); } finally { if (앞 === undefined) delete process.env.SYNK_미학관문; else process.env.SYNK_미학관문 = 앞; }
}

test('흐름(가짜 눈): 아르곤 줄 꺼짐 → 막힘 기록 → ⑱ 고칠 것 → GPT 대체 → ⑱ 확인할 것 → 다시 부르면 이어받아 안 보낸다 → opus 재료 · 받기', async (t) => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), '맹검흐름-')); t.after(() => fs.rmSync(d, { recursive: true, force: true }));
  const 편 = path.join(d, 'LAB_시험_20261113'); fs.mkdirSync(편);
  const 그림 = ['첫화면.jpg', '번짐.jpg', '끝.jpg'].map((n, i) => { const f = path.join(d, n); fs.writeFileSync(f, `그림${i}`); return f; });
  const 적중파일 = path.join(d, '적중.json');
  fs.writeFileSync(적중파일, JSON.stringify({ 시험: { 기각: 8, 채택: 4, 쌍: 4, 이름: '11-08' }, 눈: { 아르곤: { 기각잡음: 7, 채택맞음: 1, 쌍맞음: 3 }, gpt: { 잰날: '2026-11-10', 기각잡음: 5, 채택맞음: 2, 쌍맞음: 3 } } }));
  const 묻은 = [];
  const 손 = { 작업뿌리: path.join(d, 'tmp'), 적중파일, 격자: () => Buffer.alloc(4096, 7).toString('base64'),
    줄꺼짐: () => ({ 꼴: '줄 꺼짐', 끈때: '2026-11-10 03:00:00', 첫줄: 'a 줄 끔(시험)' }),
    GPT묻기: async ({ 그림들, 글, 답파일 }) => {
      묻은.push({ 그림들, 글 });
      const 번호 = [...글.matchAll(/^- (\d\d): /gm)].map((m) => m[1]);
      const 답 = JSON.stringify({ 낱장: 번호.map((n) => ({ 번호: n, 판정: n === '02' ? '고쳐서 냄' : '그대로 냄', 점수: 7 })), 쌍: [] });
      fs.writeFileSync(답파일, 답);
      return { 결과: '받음', 답, 초: 1 };
    } };
  const 그림인자 = 그림.map((f, i) => `${f}::장면 ${i + 1}`);
  t.mock.method(console, 'log', () => {});
  assert.equal(await 맹검.main([...그림인자, '--편', 편, '--이름', 'a1'], 손), 2, '답 못 받음');
  const P = JSON.parse(fs.readFileSync(path.join(편, '게시', 관문.기록이름), 'utf8'));
  assert.equal(P.눈, '아르곤');
  assert.deepEqual(P.빠짐, ['01', '02', '03']);
  assert.deepEqual(P.막힘.map((m) => [m.꼴, m.첫줄]), [['줄 꺼짐', 'a 줄 끔(시험)']]);
  assert.deepEqual(P.화면.map((h) => h.컷), ['첫화면', '번짐', '끝']);
  assert.ok(!JSON.stringify(P).includes(d.replace(/\\/g, '\\\\')) && !JSON.stringify(P).includes(path.basename(d)), '공개 기록에 이 PC 임시 경로를 남기지 않는다');
  const 판정 = () => aestheticFindingsOf(편).map((f) => `${f.level}:${f.code}`);
  assert.deepEqual(판정(), ['고칠 것:aesthetic-unverified']);

  assert.equal(await 맹검.main([...그림인자, '--편', 편, '--이름', 'g1', '--눈', 'gpt'], 손), 0);
  assert.equal(묻은.length, 1, '한 대화 4장 안 — 한 번');
  assert.match(묻은[0].글, /붙인 글 파일 「유호님_기준」 — 아래가 그 전문/);
  const S = JSON.parse(fs.readFileSync(path.join(편, '게시', 관문.대체이름), 'utf8'));
  assert.equal(S.눈, 'gpt');
  assert.deepEqual(S.적중, { 잰날: '2026-11-10', 기각: '5/8', 채택: '2/4', 쌍: '3/4', 시험: '11-08', 아르곤: '7/8' });
  assert.deepEqual(S.앞눈.막힘.map((m) => m.꼴), ['줄 꺼짐']);
  assert.deepEqual(판정(), ['확인할 것:aesthetic-substitute', '확인할 것:aesthetic-fix']);

  // 다시 렌더 없이 다시 부르면 — 같은 컷 · 같은 지문은 이어받고 GPT를 다시 안 부른다
  assert.equal(await 맹검.main([...그림인자, '--편', 편, '--이름', 'g2', '--눈', 'gpt'], 손), 0);
  assert.equal(묻은.length, 1);
  const S2 = JSON.parse(fs.readFileSync(path.join(편, '게시', 관문.대체이름), 'utf8'));
  assert.ok(S2.낱장.every((x) => x.이어받음 && x.이어받음.이름 === 'g1'));

  // opus: 재료만(4) → 답 → 받기
  assert.equal(await 맹검.main([그림인자[0], '--편', 편, '--이름', 'o1', '--눈', 'opus', '--다시모두'], 손), 4);
  const 폴더 = path.join(손.작업뿌리, 'o1');
  const 질문 = fs.readdirSync(폴더).find((f) => f.startsWith('opus_질문_'));
  const 질문글 = fs.readFileSync(path.join(폴더, 질문), 'utf8');
  assert.match(질문글, /Read 도구로 순서대로/);
  const 답파일 = /Write 도구로 (.+?)에 그대로/.exec(질문글)[1];
  const 표식 = /"재료": "([^"]+)"을 그대로 넣는다/.exec(질문글)[1];
  fs.writeFileSync(답파일, JSON.stringify({ 재료: 표식, 낱장: [{ 번호: '01', 판정: '기각', 점수: 3, 약점: ['떠 있는 잎'] }], 쌍: [] }));
  assert.equal(await 맹검.main(['--눈', 'opus', '--받기', 폴더, '--편', 편], 손), 1);
  const S3 = JSON.parse(fs.readFileSync(path.join(편, '게시', 관문.대체이름), 'utf8'));
  assert.equal(S3.눈, 'opus');
  assert.equal(S3.낱장[0].판정, '기각');
});

test('흐름(가짜 눈): GPT도 막히고 Opus도 막히면 ⑱이 예비편(고칠 것)을 가리킨다', async (t) => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), '맹검셋막힘-')); t.after(() => fs.rmSync(d, { recursive: true, force: true }));
  const 편 = path.join(d, 'LAB_막힘_20261113'); fs.mkdirSync(편);
  const f = path.join(d, '첫.jpg'); fs.writeFileSync(f, 'x');
  const 적중파일 = path.join(d, '적중.json'); fs.writeFileSync(적중파일, JSON.stringify({ 시험: {}, 눈: { gpt: { 기각잡음: 5, 채택맞음: 1, 쌍맞음: 2 } } }));
  const 손 = { 작업뿌리: path.join(d, 'tmp'), 적중파일, 격자: () => null, 줄꺼짐: () => ({ 꼴: '줄 꺼짐', 끈때: '2026-11-10 03:00:00', 첫줄: 'a 줄 끔' }),
    GPT묻기: async () => ({ 결과: '막힘', 꼴: '계정 없음', 첫줄: '[codex계정] 쓸 수 있는 굽기 계정이 없다', 초: 1 }) };
  t.mock.method(console, 'log', () => {});
  t.mock.method(console, 'error', () => {});
  await 맹검.main([f, '--편', 편, '--이름', 'a'], 손);
  assert.equal(await 맹검.main([f, '--편', 편, '--이름', 'g', '--눈', 'gpt'], 손), 2);
  assert.deepEqual(aestheticFindingsOf(편).map((x) => x.code), ['aesthetic-unverified']);
  assert.match(aestheticFindingsOf(편)[0].message, /다음 눈 Claude Opus/);
  assert.equal(await 맹검.main(['--눈', 'opus', '--막힘', '하위 에이전트 한도', '--편', 편], 손), 2);
  assert.deepEqual(aestheticFindingsOf(편).map((x) => `${x.level}:${x.code}`), ['고칠 것:aesthetic-swap']);
});

test('GPT 적중 기록이 없으면 --눈 gpt를 안 받는다(지난 기각 사례로 먼저 잰다)', async (t) => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), '맹검적중없음-')); t.after(() => fs.rmSync(d, { recursive: true, force: true }));
  const f = path.join(d, 'a.jpg'); fs.writeFileSync(f, 'x');
  const 적중파일 = path.join(d, '적중.json'); fs.writeFileSync(적중파일, JSON.stringify({ 눈: { 아르곤: { 기각잡음: 7 } } }));
  await assert.rejects(맹검.main([f, '--눈', 'gpt'], { 작업뿌리: path.join(d, 'tmp'), 적중파일 }), /--적중시험/);
});

// ── 11-11 Fable 5.2 끝 판 검수 P1-4: 맹검 기록이 실제로 본 것과 다르게 적히던 길 ⓐ~ⓖ(가짜 눈 · 가짜 ffmpeg — 모델 · 영상 도구를 부르지 않는다) ──
const crypto = require('node:crypto');
function 시험판(t, 이름) {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), `맹검P14-${이름}-`)); t.after(() => fs.rmSync(d, { recursive: true, force: true }));
  const 편 = path.join(d, `편_${이름}`); fs.mkdirSync(편, { recursive: true });
  const 적중파일 = path.join(d, '적중.json');
  fs.writeFileSync(적중파일, JSON.stringify({ 시험: { 기각: 8, 채택: 4, 쌍: 4, 이름: '11-08' }, 눈: { 아르곤: { 기각잡음: 7, 채택맞음: 1, 쌍맞음: 3 }, gpt: { 잰날: '2026-11-10', 기각잡음: 5, 채택맞음: 2, 쌍맞음: 3 } } }));
  const 상태 = { 영상내용: 'V1', 띠훅: null };
  const 손 = { 작업뿌리: path.join(d, 'tmp'), 적중파일, 줄꺼짐: () => null,
    // 가짜 격자 — 파일 바이트의 sha256을 4,096칸에 펼친다(같은 바이트 = 같은 격자, 다른 바이트 = 아주 다른 격자)
    격자: (f) => { const h = crypto.createHash('sha256').update(fs.readFileSync(f)).digest(); const g = Buffer.alloc(4096); for (let i = 0; i < 4096; i += 1) g[i] = h[i % 32]; return g.toString('base64'); },
    영상정보: () => ({ fps: 30, 길이: 20, 너비: 1080, 높이: 1920 }),
    // 가짜 ffmpeg — 띠 그림 내용은 영상 내용 + 칸 이름표(순간 초)로 정해진다(같은 영상 · 같은 순간 = 같은 바이트)
    ffmpeg: (args) => { const 밖 = args[args.length - 1]; if (/\.(jpg|png)$/.test(밖) && !/%/.test(밖)) { fs.writeFileSync(밖, `띠:${상태.영상내용}:${(String(args[args.indexOf('-filter_complex') + 1]).match(/text='[^']*'/g) || []).join(',')}`); if (상태.띠훅) 상태.띠훅(밖); } return ''; } };
  const 그림 = (n, 내용 = `그림-${n}`) => { const f = path.join(d, n); fs.writeFileSync(f, 내용); return f; };
  const 영상 = (내용 = 'V1') => { const v = path.join(편, 'video.mp4'); fs.writeFileSync(v, 내용.repeat(100)); 상태.영상내용 = 내용; return v; };
  const 기록 = (파일 = 관문.기록이름) => JSON.parse(fs.readFileSync(path.join(편, '게시', 파일), 'utf8'));
  const 있나 = (파일 = 관문.기록이름) => fs.existsSync(path.join(편, '게시', 파일));
  const 판정 = () => aestheticFindingsOf(편).map((f) => `${f.level}:${f.code}`);
  return { d, 편, 손, 상태, 그림, 영상, 기록, 있나, 판정 };
}
// 가짜 아르곤 — 화면마다 정하기(h)로 판정을 정해 답 파일을 쓴다. 부른 묶음을 적어 둔다
const 가짜아르곤 = (정하기, 부름 = []) => async (작업들) => {
  부름.push(작업들.map((w) => w.번호들));
  for (const w of 작업들) fs.writeFileSync(w.답, JSON.stringify({ 낱장: w.이.map((h) => ({ 번호: h.번호, 판정: 정하기(h), 점수: 5, 약점: [`${h.번호} 약점`] })), 쌍: [] }));
  return '';
};

test('P1-4 ⓐ 기각 컷을 빼고 다시 맹검해도 옛 기각은 「이번에 안 봄」으로 남는다 — --뺌 까닭이 있어야 빠지고, 뺀 컷 · 옛 판정 · 까닭이 기록에 남는다', async (t) => {
  t.mock.method(console, 'log', () => {});
  const 판 = 시험판(t, 'a1');
  const [첫, 가운데, 끝] = ['첫.png', '가운데.png', '끝.png'].map((n) => 판.그림(n));
  const 손 = { ...판.손, 아르곤부르기: 가짜아르곤((h) => (/나쁨/.test(h.설명) ? '기각' : '그대로 냄')) };
  assert.equal(await 맹검.main([`${첫}::첫 장면`, `${가운데}::가운데 나쁨`, `${끝}::끝 장면`, '--편', 판.편, '--이름', 'c1'], 손), 1);
  // 설계 17 「고친 컷만 다시 본다」를 글자 그대로 — 기각 컷을 빼고 나머지만 다시 넣는다(탐침 p2 C: 전에는 끝 코드 0 · ⑱ 지적 없음)
  assert.equal(await 맹검.main([`${첫}::첫 장면`, `${끝}::끝 장면`, '--편', 판.편, '--이름', 'c2'], 손), 1, '이번 목록에 없는 기각도 기록에 남아 끝 코드 1');
  const P = 판.기록();
  assert.deepEqual(P.화면.map((h) => `${h.번호}:${h.컷}${h.안봄 ? '(안봄)' : ''}`), ['01:첫', '02:끝', '03:가운데(안봄)']);
  const 옛 = P.낱장.find((x) => x.번호 === '03');
  assert.deepEqual([옛.판정, 옛.눈, 옛.안봄.이름], ['기각', '아르곤', 'c1'], '어디서 마지막으로 봤는지 함께');
  assert.deepEqual(판.판정(), ['고칠 것:aesthetic-reject']);
  assert.match(aestheticFindingsOf(판.편)[0].message, /03\(5점 · 이번에 안 봄\)/);
  // 한 번 더 빼도 안 봄 출처는 처음 그대로
  await 맹검.main([`${첫}::첫 장면`, `${끝}::끝 장면`, '--편', 판.편, '--이름', 'c3'], 손);
  assert.equal(판.기록().낱장.find((x) => x.안봄).안봄.이름, 'c1');
  // 정말 뺀다 — 까닭과 함께
  assert.equal(await 맹검.main([`${첫}::첫 장면`, `${끝}::끝 장면`, '--편', 판.편, '--이름', 'c4', '--뺌', '가운데=가운데 장면을 렌더에서 뺐다(편집 판 2)'], 손), 0);
  const P2 = 판.기록();
  assert.deepEqual(P2.화면.map((h) => h.컷), ['첫', '끝']);
  assert.deepEqual(P2.뺌.map((x) => [x.컷, x.판정, x.눈, x.까닭]), [['가운데', '기각', '아르곤', '가운데 장면을 렌더에서 뺐다(편집 판 2)']]);
  assert.deepEqual(판.판정(), ['확인할 것:aesthetic-history'], '뺀 기각은 ⑱이 내력으로 보인다');
  assert.match(aestheticFindingsOf(판.편)[0].message, /뺀 컷 1 — 가운데\(옛 기각\) 「가운데 장면을 렌더에서 뺐다/);
  assert.throws(() => 맹검.인자(['a.png', '--편', 'x', '--뺌', '가운데']), /--뺌은 "<옛 번호 또는 컷>=<까닭>"/);
  assert.throws(() => 맹검.인자(['a.png', '--뺌', '가운데=까닭']), /--편/);
});

test('P1-4 ⓐ 같은 그림을 이름만 바꿔 넣으면 지난 판정(기각)을 이어받고 다시 묻지 않는다 — 옛 컷은 「안 봄」으로 겹쳐 남지 않는다', async (t) => {
  t.mock.method(console, 'log', () => {});
  const 판 = 시험판(t, 'a2');
  const p = 판.그림('끝.png', 'same-bytes'), q = 판.그림('끝_v2.png', 'same-bytes');
  const 부름 = [];
  const 손 = { ...판.손, 아르곤부르기: 가짜아르곤(() => (부름.length === 1 ? '기각' : '그대로 냄'), 부름) };
  assert.equal(await 맹검.main([`${p}::끝 장면`, '--편', 판.편, '--이름', 'd1'], 손), 1);
  assert.equal(await 맹검.main([`${q}::끝 장면`, '--편', 판.편, '--이름', 'd2'], 손), 1, '탐침 p2 D: 전에는 새로 물어 「그대로 냄」이 옛 기각을 덮었다');
  assert.equal(부름.length, 1, '다시 부르지 않는다');
  const P = 판.기록();
  assert.deepEqual(P.화면.map((h) => h.컷), ['끝_v2']);
  assert.deepEqual([P.낱장[0].판정, P.낱장[0].이어받음.이름, P.낱장[0].이어받음.컷], ['기각', 'd1', '끝']);
  assert.deepEqual(판.판정(), ['고칠 것:aesthetic-reject']);
});

test('P1-4 ⓐ 다시 물어 지난 판정을 덮으면 「앞판정」이 남는다 — 같은 그림의 기각이 바뀌면 ⑱ 확인할 것, 고친 그림은 조용', async (t) => {
  t.mock.method(console, 'log', () => {});
  const 판 = 시험판(t, 'a3');
  const p = 판.그림('끝.png', '처음 그림');
  const 부름 = [];
  const 손 = { ...판.손, 아르곤부르기: 가짜아르곤(() => (부름.length === 1 ? '기각' : '그대로 냄'), 부름) };
  await 맹검.main([`${p}::끝 장면`, '--편', 판.편, '--이름', 'r1'], 손);
  assert.equal(await 맹검.main([`${p}::끝 장면`, '--편', 판.편, '--이름', 'r2', '--다시모두'], 손), 0);
  const x = 판.기록().낱장[0];
  assert.deepEqual([x.판정, x.눈, x.앞판정.판정, x.앞판정.이름, x.앞판정.같은그림], ['그대로 냄', '아르곤', '기각', 'r1', true]);
  assert.deepEqual(판.판정(), ['확인할 것:aesthetic-history']);
  assert.match(aestheticFindingsOf(판.편)[0].message, /같은 그림을 다시 물어 「기각」이 바뀐 컷 1 — 끝\(카본 기각 → 그대로 냄\)/);
  // 고친 그림(같은 컷 이름 · 다른 그림)이면 앞판정은 남되 같은그림 false — ⑱은 조용
  fs.writeFileSync(p, '고친 그림');
  await 맹검.main([`${p}::끝 장면`, '--편', 판.편, '--이름', 'r3'], 손);
  assert.equal(판.기록().낱장[0].앞판정.같은그림, false);
  assert.deepEqual(판.판정(), []);
});

test('P1-4 ⓐ 아르곤이 답 못 준 화면을 목록에서 빼도 「답 없음」과 막힌 증거가 「이번에 안 봄」으로 남는다', async (t) => {
  t.mock.method(console, 'log', () => {});
  const 판 = 시험판(t, 'a4');
  const f = ['첫.png', '가운데.png', '끝.png'].map((n) => 판.그림(n));
  const 인자 = f.map((x, i) => `${x}::장면 ${i + 1}`);
  await 맹검.main([...인자, '--편', 판.편, '--이름', 'm1'], { ...판.손, 줄꺼짐: () => ({ 꼴: '줄 꺼짐', 끈때: '2026-11-11 03:00:00', 첫줄: 'a 줄 끔(시험)' }) });
  assert.equal(await 맹검.main([인자[0], 인자[2], '--편', 판.편, '--이름', 'm2'], { ...판.손, 아르곤부르기: 가짜아르곤(() => '그대로 냄') }), 2, '지난 답 없음이 남아 끝 코드 2');
  const P = 판.기록();
  assert.deepEqual(P.빠짐, ['03']);
  assert.equal(P.화면[2].컷, '가운데');
  assert.deepEqual(P.막힘.map((m) => [m.화면, m.꼴, m.안봄]), [[['03'], '줄 꺼짐', true]]);
  assert.deepEqual(판.판정(), ['고칠 것:aesthetic-unverified'], '못 본 화면은 대체 눈이 덮어야 한다 — 빼서 통과하지 않는다');
});

test('P1-4 ⓐ ⓔ 지난정리: 다른 눈의 판정은 옮기지 않고, 대체 기록은 지금 아르곤 기록에 같은 컷이 다른 그림이면 옮기지 않으며, 못 찾은 --뺌은 무시(더 엄하다)', () => {
  const 지난 = { 기록: { 눈: 'gpt', 이름: 's1', 만든때: '2026-11-11T00:00:00Z', 화면: [{ 번호: '01', 컷: 'A', 지문: 'a' }, { 번호: '02', 컷: 'B', 지문: 'b' }, { 번호: '03', 컷: 'X', 지문: 'x1' }, { 번호: '04', 컷: 'Y', 지문: 'y' }],
    낱장: [{ 번호: '01', 판정: '그대로 냄' }, { 번호: '02', 판정: '기각', 눈: 'opus' }, { 번호: '03', 판정: '그대로 냄' }, { 번호: '04', 판정: '기각' }], 빠짐: [] }, 격자: new Map() };
  const 새 = [{ 번호: '01', 컷: 'A', 지문: 'a' }];
  const 아르곤 = { 기록: { 화면: [{ 번호: '01', 컷: 'X', 지문: 'x2' }, { 번호: '02', 컷: 'Y', 지문: 'y' }] }, 격자: new Map() };
  const r = 맹검.지난정리(새, 지난, { 눈: 'gpt', 뺌: [{ 대상: '없는컷', 까닭: '오타' }], 아르곤 });
  assert.deepEqual(r.남김화면.map((h) => [h.번호, h.컷]), [['02', 'Y']], 'B는 Opus 판정 — 안 옮김, X는 아르곤 기록에서 다시 그린 컷 — 안 옮김, Y는 같은 그림이라 옮김');
  assert.deepEqual(r.남김낱장.map((x) => [x.번호, x.판정, x.눈]), [['02', '기각', 'gpt']]);
  assert.deepEqual(r.안옮김, ['X']);
  assert.deepEqual(r.뺌못찾음, ['없는컷']);
  assert.equal(r.앞판정.get('01').판정, '그대로 냄');
  assert.deepEqual(맹검.지난정리(새, 지난, { 눈: 'gpt' }).남김화면.map((h) => h.컷), ['X', 'Y'], '아르곤 기록을 안 주면(아르곤 기록 파일) 대조 없이 옮긴다');
  assert.deepEqual(맹검.지난정리(새, 지난, { 눈: 'gpt', 뺌: [{ 대상: '04', 까닭: '옛 번호로도 뺀다' }] }).뺌.map((x) => [x.컷, x.번호, x.판정]), [['Y', '04', '기각']]);
  // 11-10 전 기록(판 없음 — 컷 이름 · 지문 없음)은 새 화면과 맞출 수 없어 모두 남긴다 — 옛 번호로 까닭과 함께 뺀다
  const 옛판 = { 기록: { 만든때: '2026-11-08T00:00:00Z', 이름: 'v1', 화면: [{ 번호: '01', 파일: 'LAB_x_1.jpg' }, { 번호: '02', 파일: 'LAB_x_2.jpg' }], 낱장: [{ 번호: '01', 판정: '기각' }, { 번호: '02', 판정: '그대로 냄' }], 빠짐: [] }, 격자: new Map() };
  const 옛r = 맹검.지난정리([{ 번호: '01', 컷: '순간@1.00', 지문: 'n1' }], 옛판, { 눈: '아르곤', 뺌: [{ 대상: '1', 까닭: '11-08 대표 프레임 판 — 띠 맹검으로 대신' }] });
  assert.deepEqual(옛r.뺌.map((x) => [x.번호, x.판정]), [['01', '기각']]);
  assert.deepEqual(옛r.남김화면.map((h) => [h.번호, h.옛번호, h.파일]), [['02', '02', 'LAB_x_2.jpg']]);
});

test('P1-4 ⓑ --영상 맹검은 순간 셋 · 첫 장면(앞 3초) · 끝 장면(끝 4초) — 못 채우면 멈추고, --순간예외 까닭은 기록에 남는다', async (t) => {
  t.mock.method(console, 'log', () => {});
  const 판 = 시험판(t, 'b');
  const v = 판.영상();
  const 손 = { ...판.손, 아르곤부르기: 가짜아르곤(() => '그대로 냄') };
  const 기본 = ['--영상', v, '--마스코트', '없음', '--편', 판.편];
  await assert.rejects(맹검.main([...기본, '--순간', '1', '--순간', '18'], 손), /순간 2개\(3개 이상\)/);
  await assert.rejects(맹검.main([...기본, '--순간', '5', '--순간', '10', '--순간', '18'], 손), /첫 장면 순간 없음/);
  await assert.rejects(맹검.main([...기본, '--순간', '1', '--순간', '10', '--순간', '15.9'], 손), /끝 장면 순간 없음\(끝 4초 안 — 16\.00초 뒤\)/, '실물 「화날때」 24.50초(28.6초 편)가 이 꼴');
  await assert.rejects(맹검.main([...기본, '--순간', '1', '--순간', '10', '--순간', '9999', '--순간예외', '까닭'], 손), /영상 길이 20\.00초 밖/, '영상 밖 순간은 까닭으로도 못 넘는다(끝 장면처럼 보이게)');
  assert.equal(판.있나(), false, '멈춘 실행은 기록을 쓰지 않는다');
  assert.equal(await 맹검.main([...기본, '--순간', '1', '--순간', '10', '--순간', '16', '--이름', 'b1'], 손), 0);
  assert.equal(판.기록().순간예외, undefined);
  assert.equal(await 맹검.main([...기본, '--순간', '0.5', '--순간', '10', '--순간예외', '끝 4초는 검은 화면뿐이다', '--이름', 'b2'], 손), 0);
  assert.deepEqual(판.기록().순간예외, { 까닭: '끝 4초는 검은 화면뿐이다', 모자람: ['순간 2개(3개 이상)', '끝 장면 순간 없음(끝 4초 안 — 16.00초 뒤)'] });
  assert.throws(() => 맹검.인자(['--영상', 'a.mp4', '--순간', '1', '--순간', '1.001']), /--순간이 겹친다/);
  assert.throws(() => 맹검.인자(['a.png', '--순간예외', 'x']), /--영상과 함께/);
  assert.deepEqual(맹검.순간모자람([{ 초: 1 }, { 초: 9 }, { 초: 17 }], 20.6), []);
  assert.throws(() => 맹검.순간모자람([{ 초: 1 }], 0), /길이를 못 읽었다/);
});

test('P1-4 ⓒ --영상을 줘도 그 영상의 띠를 다루지 않은 실행은 「영상」을 적지 않고, 띠를 본 실행은 띠를 뽑을 때 잰 크기 · 해시를 적는다', async (t) => {
  t.mock.method(console, 'log', () => {});
  const 판 = 시험판(t, 'c');
  const v = 판.영상('V1');
  const 표지 = 판.그림('표지.png');
  const 손 = { ...판.손, 아르곤부르기: 가짜아르곤(() => '그대로 냄') };
  assert.equal(await 맹검.main(['--영상', v, `${표지}::표지 한 장`, '--순간예외', '표지만 본다', '--편', 판.편, '--이름', 'c1'], 손), 0);
  assert.equal(판.기록().영상, undefined, '탐침 p2 A: 전에는 띠 없이도 「영상」이 적혀 ⑱이 그 영상만 봤다');
  assert.equal(await 맹검.main(['--영상', v, '--순간', '1', '--순간', '10', '--순간', '17', '--마스코트', '없음', '--편', 판.편, '--이름', 'c2'], 손), 0);
  const 영상칸 = 판.기록().영상;
  assert.deepEqual(영상칸.map((x) => [x.이름, x.크기, x.해시]), [['video.mp4', 200, crypto.createHash('sha256').update(fs.readFileSync(v)).digest('hex')]]);
  assert.ok(!JSON.stringify(영상칸).includes(판.d.replace(/\\/g, '\\\\')), '공개 기록에 이 PC 경로가 없다');
});

test('P1-4 ⓓ 띠를 뽑은 뒤(눈을 기다리는 사이) 영상이 다시 렌더되면 기록하지 않고 멈춘다 — 띠를 뽑는 사이 바뀌어도 멈춘다', async (t) => {
  t.mock.method(console, 'log', () => {});
  t.mock.method(console, 'error', () => {});
  const 판 = 시험판(t, 'd');
  const v = 판.영상('OLD');
  const 순간 = ['--영상', v, '--순간', '1', '--순간', '10', '--순간', '17', '--마스코트', '없음', '--편', 판.편];
  const 다시렌더 = () => { fs.writeFileSync(v, 'NEWRENDER'.repeat(100)); 판.상태.영상내용 = 'NEW'; };
  const 손 = { ...판.손, 아르곤부르기: async (작업들) => { 다시렌더(); return 가짜아르곤(() => '그대로 냄')(작업들); } };
  assert.equal(await 맹검.main([...순간, '--이름', 'd1'], 손), 2, '탐침 p2 B: 전에는 새 판 크기를 적고 끝 코드 0 · ⑱ 통과');
  assert.equal(판.있나(), false, '편 기록을 쓰지 않는다');
  // 띠를 뽑는 사이에 바뀜
  판.영상('OLD');
  판.상태.띠훅 = (밖) => { if (/띠_2\.jpg$/.test(밖)) 다시렌더(); };
  await assert.rejects(맹검.main([...순간, '--이름', 'd2'], { ...판.손, 아르곤부르기: 가짜아르곤(() => '그대로 냄') }), /띠를 뽑는 사이 영상이 바뀌었다/);
  판.상태.띠훅 = null;
  // 안 바뀌면 띠를 뽑을 때 잰 값으로 기록
  판.영상('OLD');
  assert.equal(await 맹검.main([...순간, '--이름', 'd3'], { ...판.손, 아르곤부르기: 가짜아르곤(() => '그대로 냄') }), 0);
  assert.equal(판.기록().영상[0].크기, 300);
});

test('P1-4 ⓔ 대체 눈끼리 판정을 이어받지 않는다 — Opus 판정 뒤 --눈 gpt는 GPT를 실제로 부르고, 낱장마다 판정한 눈 · 실제 부른 시도만 적는다', async (t) => {
  t.mock.method(console, 'log', () => {});
  const 판 = 시험판(t, 'e');
  const f = ['첫.png', '끝.png'].map((n) => 판.그림(n));
  const 인자 = [`${f[0]}::첫 장면`, `${f[1]}::끝 장면`, '--편', 판.편];
  let gpt부름 = 0;
  const 손 = { ...판.손, 줄꺼짐: () => ({ 꼴: '줄 꺼짐', 끈때: '2026-11-11 03:00:00', 첫줄: 'a 줄 끔(시험)' }),
    GPT묻기: async ({ 글, 답파일 }) => { gpt부름 += 1; const 번호 = [...글.matchAll(/^- (\d\d): /gm)].map((m) => m[1]); const 답 = JSON.stringify({ 낱장: 번호.map((n) => ({ 번호: n, 판정: '기각', 점수: 3 })), 쌍: [] }); fs.writeFileSync(답파일, 답); return { 결과: '받음', 답, 초: 1 }; } };
  await 맹검.main([...인자, '--이름', 'p'], 손);
  assert.equal(await 맹검.main([...인자, '--이름', 'o', '--눈', 'opus'], 손), 4);
  const 폴더 = path.join(손.작업뿌리, 'o');
  const 묶음 = JSON.parse(fs.readFileSync(path.join(폴더, '묶음.json'), 'utf8'));
  for (const w of 묶음.묶음) fs.writeFileSync(path.join(폴더, w.답), JSON.stringify({ 재료: w.꼬리, 낱장: w.번호들.map((n) => ({ 번호: n, 판정: '그대로 냄', 점수: 9 })), 쌍: [] }));
  await assert.rejects(맹검.main(['--눈', 'opus', '--받기', 폴더], 손), /--편/, '편이 있는 재료는 --편 없이 받지 않는다(GB3)');
  assert.equal(await 맹검.main(['--눈', 'opus', '--받기', 폴더, '--편', 판.편], 손), 0);
  assert.deepEqual(판.기록(관문.대체이름).낱장.map((x) => x.눈), ['opus', 'opus']);
  assert.equal(await 맹검.main([...인자, '--이름', 'g', '--눈', 'gpt'], 손), 1);
  assert.equal(gpt부름, 1, '탐침 p4 X1: 전에는 Opus 판정을 이어받아 GPT를 한 번도 안 부르고 「눈 gpt · 적중 5/8」로 적었다');
  const S = 판.기록(관문.대체이름);
  assert.equal(S.눈, 'gpt');
  assert.deepEqual(S.낱장.map((x) => [x.판정, x.눈, x.이어받음, x.앞판정?.눈]), [['기각', 'gpt', undefined, 'opus'], ['기각', 'gpt', undefined, 'opus']], 'Opus 판정은 흔적(앞판정)으로만');
  assert.deepEqual(S.시도.map((x) => [x.눈, x.결과]), [['opus', '받음'], ['gpt', '받음']]);
  // 같은 눈으로 다시 — 다 이어받으면 부르지 않고, 지어낸 시도도 없다
  assert.equal(await 맹검.main([...인자, '--이름', 'g2', '--눈', 'gpt'], 손), 1);
  assert.equal(gpt부름, 1);
  const S2 = 판.기록(관문.대체이름);
  assert.deepEqual(S2.시도.map((x) => [x.눈, x.결과]), [['opus', '받음'], ['gpt', '받음']], '부르지 않은 실행은 시도를 덧붙이지 않는다');
  assert.ok(S2.낱장.every((x) => x.눈 === 'gpt' && x.이어받음?.눈 === 'gpt'));
  // 탐침 p4 X2: 판정이 든 대체 기록 위에 --눈 opus --막힘 — 판정의 눈 · 만든때는 그대로, 시도만 덧붙는다
  t.mock.method(console, 'error', () => {});
  assert.equal(await 맹검.main(['--눈', 'opus', '--막힘', '하위 에이전트 한도', '--편', 판.편], 손), 2);
  const S3 = 판.기록(관문.대체이름);
  assert.deepEqual([S3.눈, S3.만든때, S3.낱장.length, S3.시도.at(-1).눈, S3.시도.at(-1).결과], ['gpt', S2.만든때, 2, 'opus', '막힘']);
});

test('P1-4 ⓔ GPT가 막힌 대체 기록에 Opus 막힘을 적으면 눈은 opus, GPT 적중은 남기지 않는다', async (t) => {
  t.mock.method(console, 'log', () => {});
  const 판 = 시험판(t, 'e2');
  const f = 판.그림('첫.png');
  const 손 = { ...판.손, 줄꺼짐: () => ({ 꼴: '줄 꺼짐', 끈때: '2026-11-11 03:00:00', 첫줄: 'a 줄 끔' }), GPT묻기: async () => ({ 결과: '막힘', 꼴: '계정 없음', 첫줄: '쓸 수 있는 굽기 계정이 없다', 초: 1 }) };
  await 맹검.main([f, '--편', 판.편, '--이름', 'a'], 손);
  await 맹검.main([f, '--편', 판.편, '--이름', 'g', '--눈', 'gpt'], 손);
  assert.ok(판.기록(관문.대체이름).적중);
  await 맹검.main(['--눈', 'opus', '--막힘', '하위 에이전트 한도', '--편', 판.편], 손);
  const S = 판.기록(관문.대체이름);
  assert.deepEqual([S.눈, S.적중], ['opus', undefined]);
  assert.deepEqual(판.판정(), ['고칠 것:aesthetic-swap']);
});

test('P1-4 ⓕ --눈 opus --받기는 재료의 편 · 화면 지문 · 답의 재료 표식을 대조하고 어긋나면 기록하지 않는다 — 답 파일 지문을 남긴다', async (t) => {
  t.mock.method(console, 'log', () => {});
  const 판 = 시험판(t, 'f');
  const 편2 = path.join(판.d, '편_다른'); fs.mkdirSync(편2);
  const f = ['첫.png', '끝.png'].map((n) => 판.그림(n));
  const 손 = { ...판.손, 줄꺼짐: () => ({ 꼴: '줄 꺼짐', 끈때: '2026-11-11 03:00:00', 첫줄: 'a 줄 끔' }) };
  const 인자 = [`${f[0]}::첫 장면`, `${f[1]}::끝 장면`];
  for (const e of [판.편, 편2]) await 맹검.main([...인자, '--편', e, '--이름', `p-${path.basename(e)}`], 손);
  assert.equal(await 맹검.main([...인자, '--편', 판.편, '--이름', 'o1', '--눈', 'opus'], 손), 4);
  const 폴더 = path.join(손.작업뿌리, 'o1');
  const 묶음 = JSON.parse(fs.readFileSync(path.join(폴더, '묶음.json'), 'utf8'));
  const 답쓰기 = (재료) => { for (const w of 묶음.묶음) fs.writeFileSync(path.join(폴더, w.답), JSON.stringify({ ...(재료 === undefined ? {} : { 재료 }), 낱장: w.번호들.map((n) => ({ 번호: n, 판정: '그대로 냄', 점수: 9 })), 쌍: [] })); };
  답쓰기(묶음.묶음[0].꼬리);
  await assert.rejects(맹검.main(['--눈', 'opus', '--받기', 폴더, '--편', 편2], 손), /다른 편/, '탐침 p2 E2: 전에는 다른 편 재료를 받아 그 편 ⑱이 확인할 것이 됐다');
  assert.equal(fs.existsSync(path.join(편2, '게시', 관문.대체이름)), false);
  답쓰기('엉뚱한표식');
  await assert.rejects(맹검.main(['--눈', 'opus', '--받기', 폴더, '--편', 판.편], 손), /재료」 엉뚱한표식/);
  답쓰기(undefined);
  await assert.rejects(맹검.main(['--눈', 'opus', '--받기', 폴더, '--편', 판.편], 손), /「재료」 없음/);
  const 화면01 = path.join(폴더, '화면01.png'), 원래 = fs.readFileSync(화면01);
  fs.writeFileSync(화면01, '바꿔치기');
  답쓰기(묶음.묶음[0].꼬리);
  await assert.rejects(맹검.main(['--눈', 'opus', '--받기', 폴더, '--편', 판.편], 손), /재료 그림이 만든 뒤 바뀌었거나 없다\(화면 01\)/);
  fs.writeFileSync(화면01, 원래);
  assert.equal(판.있나(관문.대체이름), false, '어긋난 받기는 하나도 기록하지 않았다');
  assert.equal(await 맹검.main(['--눈', 'opus', '--받기', 폴더, '--편', 판.편], 손), 0);
  const S = 판.기록(관문.대체이름);
  const 답파일 = path.join(폴더, 묶음.묶음[0].답);
  assert.deepEqual(S.답파일, [{ 묶음: 1, 파일: path.basename(답파일), 지문: crypto.createHash('sha1').update(fs.readFileSync(답파일)).digest('hex') }]);
  // 재료를 만든 뒤 아르곤 기록이 다른 그림으로 다시 적히면(다시 렌더 · 다시 맹검) 옛 재료의 답은 받지 않는다
  fs.writeFileSync(f[0], '다시 그린 첫 장면');
  await 맹검.main([...인자, '--편', 판.편, '--이름', 'p-다시'], 손);
  await assert.rejects(맹검.main(['--눈', 'opus', '--받기', 폴더, '--편', 판.편], 손), /지금 카본 기록의 같은 컷과 다른 그림이다\(첫\)/);
});

test('P1-4 ⓖ 답모으기는 묶음(한 대화 4장) 경계를 본다 — 묶음 밖 번호 · 다시 매긴 번호 · 묶음을 건넌 쌍은 버린다', async (t) => {
  const 번호들 = ['01', '02', '03', '04', '05', '06'], 묶음 = [['01', '02', '03', '04'], ['05', '06']];
  const 다 = (판정, ns) => ({ 낱장: ns.map((n) => ({ 번호: n, 판정, 점수: 5 })) });
  const g1 = 맹검.답모으기([다('그대로 냄', 번호들), null], 번호들, 묶음);
  assert.deepEqual([g1.낱장.map((x) => x.번호), g1.빠짐], [['01', '02', '03', '04'], ['05', '06']], '탐침 p3 G1: 묶음 1 답에 낀 05 · 06은 묶음 2 답이 아니다');
  assert.deepEqual(g1.묶음밖, [{ 묶음: 1, 번호: '05' }, { 묶음: 1, 번호: '06' }]);
  const g2 = 맹검.답모으기([다('기각', ['01', '02', '03', '04']), 다('그대로 냄', ['1', '2'])], 번호들, 묶음);
  assert.deepEqual(g2.낱장.map((x) => `${x.번호}:${x.판정}`), ['01:기각', '02:기각', '03:기각', '04:기각'], '탐침 p3 G2: 묶음 2가 01부터 다시 매긴 번호가 묶음 1 기각을 덮지 않는다');
  assert.deepEqual(g2.빠짐, ['05', '06']);
  const g3 = 맹검.답모으기([{ ...다('그대로 냄', ['01', '02', '03', '04']), 쌍: [{ 쌍: '04-05', 고름: '04' }, { 쌍: '01-02', 고름: '02' }] }, 다('그대로 냄', ['05', '06'])], 번호들, 묶음);
  assert.deepEqual(g3.쌍.map((p) => p.쌍), ['01-02']);
  assert.deepEqual(맹검.답모으기([다('그대로 냄', 번호들)], 번호들).빠짐, [], '묶음을 안 주면 예전처럼(적중시험 밖 옛 부름)');
  // 실행 흐름 — 다섯 장(대화 둘): 묶음 1 답이 05를 적고 묶음 2 눈이 번호를 01로 매기면 05는 답 못 받음(끝 코드 2)
  t.mock.method(console, 'log', () => {});
  const 판 = 시험판(t, 'g');
  const f = ['가', '나', '다', '라', '마'].map((n) => 판.그림(`${n}.png`));
  const 엉킨눈 = async (작업들) => {
    for (const w of 작업들) {
      const 낱장 = w.k === 1 ? ['01', '02', '03', '04', '05'].map((n) => ({ 번호: n, 판정: '그대로 냄', 점수: 8 })) : [{ 번호: '01', 판정: '기각', 점수: 2 }];
      fs.writeFileSync(w.답, JSON.stringify({ 낱장, 쌍: [] }));
    }
    return '';
  };
  assert.equal(await 맹검.main([...f, '--편', 판.편, '--이름', 'g1'], { ...판.손, 아르곤부르기: 엉킨눈 }), 2);
  const P = 판.기록();
  assert.deepEqual([P.낱장.map((x) => `${x.번호}:${x.판정}`), P.빠짐], [['01:그대로 냄', '02:그대로 냄', '03:그대로 냄', '04:그대로 냄'], ['05']]);
});

// ── 11-11 밤 Fable 5.2 다시 검수 P1-미1 · 미2 ──
// 작업 폴더를 저장소 .tmp/미학맹검 아래에 둔다 — 편 기록의 「결과」가 저장소 안 경로가 되어, 지난 격자를 작업 폴더에서 읽는 길(실제 쓰임)을 그대로 탄다.
// 임시 폴더에 두면 「결과」에 파일 이름만 남아 고치기 전 도구는 격자를 못 찾는다 — 격자 길이 시험 밖이던 까닭이고, 그 길에 P1-미1이 있었다.
function 저장소작업뿌리(t) {
  const 뿌리 = path.join(__dirname, '..', '.tmp', '미학맹검', `_시험-${process.pid}-${crypto.randomBytes(4).toString('hex')}`);
  fs.mkdirSync(뿌리, { recursive: true });
  t.after(() => fs.rmSync(뿌리, { recursive: true, force: true }));
  return 뿌리;
}
// 띠 그림을 「띠 파일 이름 : 영상 내용」으로 만드는 가짜 ffmpeg와, 바뀌지 않은 컷(안바뀐 — 다시 렌더해도 같은 장면)은 영상 내용을 빼고 재는 가짜 격자
const 띠손 = (판, 안바뀐 = []) => ({
  ffmpeg: (args) => { const 밖 = args[args.length - 1]; if (/\.(jpg|png)$/.test(밖) && !/%/.test(밖)) fs.writeFileSync(밖, `${path.basename(밖)}:${판.상태.영상내용}`); return ''; },
  격자: (f) => {
    const 글 = fs.readFileSync(f, 'utf8');
    const 열쇠 = 안바뀐.some((n) => 글.startsWith(`${n}:`)) ? 글.split(':')[0] : 글;
    const h = crypto.createHash('sha256').update(열쇠).digest(); const g = Buffer.alloc(4096); for (let i = 0; i < 4096; i += 1) g[i] = h[i % 32]; return g.toString('base64');
  },
});
const 막힌줄 = () => ({ 꼴: '줄 꺼짐', 끈때: '2026-11-11 03:00:00', 첫줄: 'a 줄 끔(시험)' });

test('P1-미1 두 눈이 같은 --이름을 써도, 다시 렌더한 뒤 대체 눈은 새 영상의 바뀐 컷을 실제로 본다 — 카본이 덮은 새 격자로 옛 판정을 이어받지 않는다', async (t) => {
  t.mock.method(console, 'log', () => {});
  t.mock.method(console, 'error', () => {});
  const 판 = 시험판(t, '미1');
  const 작업뿌리 = 저장소작업뿌리(t);
  const 본 = []; // GPT에게 보낸 화면 번호들
  const 손 = { ...판.손, ...띠손(판, ['띠_1.jpg']), 작업뿌리, 줄꺼짐: 막힌줄,
    GPT묻기: async ({ 글, 답파일 }) => { const 번호 = [...글.matchAll(/^- (\d\d): /gm)].map((m) => m[1]); 본.push(번호); const 답 = JSON.stringify({ 낱장: 번호.map((n) => ({ 번호: n, 판정: 본.length === 1 ? '그대로 냄' : '기각', 점수: 5 })), 쌍: [] }); fs.writeFileSync(답파일, 답); return { 결과: '받음', 답, 초: 1 }; } };
  const v = 판.영상('V1');
  const 인자 = ['--영상', v, '--순간', '1', '--순간', '10', '--순간', '17', '--마스코트', '없음', '--편', 판.편, '--이름', '같은이름'];
  // 옛 영상: 카본 막힘 → GPT 대체(같은 이름)
  assert.equal(await 맹검.main(인자, 손), 2);
  assert.equal(await 맹검.main([...인자, '--눈', 'gpt'], 손), 0);
  assert.deepEqual(본, [['01', '02', '03']]);
  // 다시 렌더(첫 장면 띠는 그대로, 뒤 두 장면이 바뀜) → 카본 또 막힘(같은 이름 — 그 폴더의 카본 결과를 새 영상의 격자로 덮는다) → GPT 대체(같은 이름)
  판.영상('V2');
  assert.equal(await 맹검.main(인자, 손), 2);
  assert.equal(await 맹검.main([...인자, '--눈', 'gpt'], 손), 1, '바뀐 두 컷을 GPT가 실제로 봤다(이번 가짜 답은 기각)');
  assert.deepEqual(본, [['01', '02', '03'], ['02', '03']], '고치기 전: 카본이 덮은 새 격자를 제 옛 격자로 읽어 세 컷을 다 같은 컷으로 보고 GPT를 부르지 않았다 — 옛 판정이 새 영상 기록으로 적혔다');
  const S = 판.기록(관문.대체이름);
  assert.equal(S.영상[0].해시, crypto.createHash('sha256').update(fs.readFileSync(v)).digest('hex'), '기록의 영상은 새 영상');
  assert.deepEqual(S.낱장.map((x) => [x.번호, x.판정, Boolean(x.이어받음)]), [['01', '그대로 냄', true], ['02', '기각', false], ['03', '기각', false]], '안 바뀐 컷만 제 옛 판정을 이어받는다(제 기록이 본 그림의 격자로)');
  assert.deepEqual(판.판정(), ['확인할 것:aesthetic-substitute', '고칠 것:aesthetic-reject']);
  // 눈마다 결과 파일이 따로다 — 카본의 결과.json · GPT의 결과_gpt.json, 편 기록의 「결과」도 제 눈의 글을 가리킨다
  const 폴더 = path.join(작업뿌리, '같은이름');
  assert.deepEqual([JSON.parse(fs.readFileSync(path.join(폴더, '결과.json'), 'utf8')).눈, JSON.parse(fs.readFileSync(path.join(폴더, '결과_gpt.json'), 'utf8')).눈], ['아르곤', 'gpt']);
  assert.match(S.결과, /같은이름\/결과_gpt\.md$/);
  assert.match(판.기록().결과, /같은이름\/결과\.md$/);
});

test('P1-미1 격자는 그 기록이 판정한 바로 그 그림의 것일 때만 쓴다 — 작업 폴더의 결과가 다른 그림으로 덮였으면 버리고 다시 묻는다', async (t) => {
  t.mock.method(console, 'log', () => {});
  const 판 = 시험판(t, '미1b');
  const 작업뿌리 = 저장소작업뿌리(t);
  const 부름 = [];
  const 손 = { ...판.손, ...띠손(판, ['띠_1.jpg', '띠_2.jpg', '띠_3.jpg']), 작업뿌리, 아르곤부르기: 가짜아르곤(() => '그대로 냄', 부름) };
  const v = 판.영상('V1');
  const 인자 = ['--영상', v, '--순간', '1', '--순간', '10', '--순간', '17', '--마스코트', '없음', '--편', 판.편, '--이름', '한이름'];
  assert.equal(await 맹검.main(인자, 손), 0);
  assert.equal(부름.length, 1);
  // 다시 렌더해도 장면이 그대로면(격자 같음) 지난 판정을 이어받는다 — 격자 길이 살아 있다
  판.영상('V2');
  assert.equal(await 맹검.main(인자, 손), 0);
  assert.equal(부름.length, 1, '세 컷 다 격자가 같아 다시 묻지 않는다');
  const 지난 = 맹검.지난기록읽기(판.편, 관문.기록이름, { 작업: 작업뿌리 });
  assert.equal(지난.격자.size, 3, '기록의 화면과 컷 이름 · 파일 해시가 같은 격자');
  // 그 폴더의 결과 JSON이 다른 그림의 것으로 덮였다(다른 편 · 다른 실행이 같은 이름을 씀) — 컷 이름은 같아도 파일 해시가 달라 격자를 버린다
  const 결과파일 = path.join(작업뿌리, '한이름', '결과.json');
  const j = JSON.parse(fs.readFileSync(결과파일, 'utf8'));
  fs.writeFileSync(결과파일, JSON.stringify({ ...j, 화면: j.화면.map((h) => ({ ...h, 지문: 'f'.repeat(40) })) }));
  assert.equal(맹검.지난기록읽기(판.편, 관문.기록이름, { 작업: 작업뿌리 }).격자.size, 0);
  판.영상('V3');
  assert.equal(await 맹검.main(인자, 손), 0);
  assert.equal(부름.length, 2, '격자를 못 믿으면 파일 해시가 같을 때만 이어받는다 — 다시 렌더한 띠는 다시 묻는다');
});

test('P1-미2 대체 눈이 카본 기록과 다른 영상을 보면 부르지 않고 기록하지 않는다 — 컷 이름(순간@초)만 같은 다른 판 영상, 기다리는 사이 카본 기록이 바뀐 때도', async (t) => {
  t.mock.method(console, 'log', () => {});
  t.mock.method(console, 'error', () => {});
  const 판 = 시험판(t, '미2');
  let gpt부름 = 0, 사이 = null;
  const 손 = { ...판.손, ...띠손(판), 줄꺼짐: 막힌줄,
    GPT묻기: async ({ 글, 답파일 }) => { gpt부름 += 1; if (사이) 사이(); const 번호 = [...글.matchAll(/^- (\d\d): /gm)].map((m) => m[1]); const 답 = JSON.stringify({ 낱장: 번호.map((n) => ({ 번호: n, 판정: '그대로 냄', 점수: 8 })), 쌍: [] }); fs.writeFileSync(답파일, 답); return { 결과: '받음', 답, 초: 1 }; } };
  const v = 판.영상('V1'); // 카본에게 보인 영상(판본 영상)
  const 다른 = path.join(판.편, '게시', '01-ig', 'video.mp4'); // 같은 편의 다른 판 영상 — 한 편에 video.mp4가 판마다 있다
  fs.mkdirSync(path.dirname(다른), { recursive: true }); fs.writeFileSync(다른, 'OTHER'.repeat(100));
  const 순간 = ['--순간', '1', '--순간', '10', '--순간', '17', '--마스코트', '없음', '--편', 판.편];
  assert.equal(await 맹검.main(['--영상', v, ...순간, '--이름', 'p'], 손), 2, '카본 막힘');
  // GPT에게 다른 영상을 — 컷 이름은 셋 다 같다
  판.상태.영상내용 = 'OTHER';
  await assert.rejects(맹검.main(['--영상', 다른, ...순간, '--이름', 'g', '--눈', 'gpt'], 손), /대체 눈에게 보일 화면이 지금 카본 기록의 같은 컷과 다른 그림이다\(순간@1\.00, 순간@10\.00, 순간@17\.00\)/);
  assert.equal(gpt부름, 0, '고치기 전: GPT를 부르고 그 판정을 대체 기록으로 적어 ⑱이 「확인할 것」으로 받았다');
  assert.equal(판.있나(관문.대체이름), false);
  assert.deepEqual(판.판정(), ['고칠 것:aesthetic-unverified']);
  // Opus 재료도 만들 때 멈춘다(받을 때까지 가지 않는다)
  await assert.rejects(맹검.main(['--영상', 다른, ...순간, '--이름', 'o', '--눈', 'opus'], 손), /같은 컷과 다른 그림이다/);
  // 대체 눈의 답을 기다리는 사이 카본 기록이 다른 그림으로 다시 적혔다 — 답은 받았어도 기록하지 않는다
  판.상태.영상내용 = 'V1';
  사이 = () => { const f = path.join(판.편, '게시', 관문.기록이름); const P = JSON.parse(fs.readFileSync(f, 'utf8')); P.화면[0].지문 = '0'.repeat(40); fs.writeFileSync(f, JSON.stringify(P)); };
  assert.equal(await 맹검.main(['--영상', v, ...순간, '--이름', 'g2', '--눈', 'gpt'], 손), 2);
  assert.equal(gpt부름, 1);
  assert.equal(판.있나(관문.대체이름), false, '지금 카본 기록의 화면 것이 아닌 답은 적지 않는다');
  // 카본이 본 영상 그대로면 받는다
  사이 = null;
  assert.equal(await 맹검.main(['--영상', v, ...순간, '--이름', 'p2'], 손), 2, '카본 다시(막힘)');
  assert.equal(await 맹검.main(['--영상', v, ...순간, '--이름', 'g3', '--눈', 'gpt'], 손), 0);
  assert.deepEqual(판.판정(), ['확인할 것:aesthetic-substitute']);
});

// 11-18 유호님 「매번 말하는데 이거 디자인 사이트크롤링해서 프론트 신경써서 만든거 맞아? 누가봐도 슬롭같고 무슨 내용인지 하나도 이해가 안가」
test('화면 맹검(--매체 화면)은 --참고가 없으면 멈추고, 「없음=까닭」이나 참고 글이 있으면 돈다', () => {
  assert.throws(() => 맹검.인자(['a.png::앱 화면', '--매체', '화면']), /--참고/);
  assert.throws(() => 맹검.인자(['a.png::앱 화면', '--매체', '화면', '--참고', '없음=']), /--참고는 글과 함께/);
  const o = 맹검.인자(['a.png::앱 화면', '--매체', '화면', '--참고', '참고 장부 1절 Linear → 첫 화면이 곧 제품 화면']);
  assert.deepEqual(o.참고, ['참고 장부 1절 Linear → 첫 화면이 곧 제품 화면']);
  assert.equal(맹검.화면맹검(o), true);
  assert.equal(맹검.인자(['a.png::앱 화면', '--매체', '화면', '--참고', '없음=적중 재기']).참고.length, 1);
  // 매체를 주지 않은 기본 실행(SNS · 영상)과 화면이 없는 매체는 묻지 않는다
  assert.equal(맹검.화면맹검(맹검.인자(['a.png::카드'])), false);
  assert.equal(맹검.화면맹검(맹검.인자(['a.png::카드', '--매체', 'SNS'])), false);
});

test('화면 맹검의 지시문은 「이해」를 묻고, 「아니오」면 점수와 상관없이 기각으로 모은다', () => {
  const 화면 = [{ 번호: '01', 설명: '학습 앱의 오늘 화면' }, { 번호: '02', 설명: '학습 앱의 오늘 화면' }];
  assert.match(맹검.지시문(화면, [], { 이해: true }), /- 이해:/);
  assert.match(맹검.지시문(화면, [], { 이해: true }), /"이해":"예\|아니오"/);
  assert.doesNotMatch(맹검.지시문(화면, []), /- 이해:/);
  const 모음 = 맹검.답모으기([{ 낱장: [
    { 번호: '01', 판정: '고쳐서 냄', 점수: 7, 이해: '아니오', 이해까닭: '「점검 · 입장 검사 게임」이 무엇인지 모른다', 약점: ['글이 많다'], 강점: '날짜' },
    { 번호: '02', 판정: '고쳐서 냄', 점수: 7, 이해: '예', 약점: [], 강점: '날짜' },
  ] }], ['01', '02']);
  const [가, 나] = 모음.낱장;
  assert.equal(가.판정, '기각');
  assert.equal(가.이해로기각, '고쳐서 냄');
  assert.match(가.약점[0], /^\[이해\] .*입장 검사 게임/);
  assert.equal(나.판정, '고쳐서 냄');
  assert.equal(맹검.끝코드(모음), 1);
  assert.match(맹검.결과글('x', 화면, 모음, { 참고: ['장부 1절 Linear → 첫 화면'] }), /^참고: 장부 1절 Linear/m);
});

test('12-02 제미나이 편집 편: 콘티 때 카본 기록이 남아 있어도 타사 눈(GPT · Opus) 기록을 막힘 없이 생성하고, 참여사 눈은 모두 거절한다', async (t) => {
  t.mock.method(console, 'log', () => {});
  t.mock.method(console, 'error', () => {});
  const 판 = 시험판(t, '제미나이편집_20261201');
  const 작업뿌리 = 저장소작업뿌리(t);
  const 손 = {
    ...판.손, ...띠손(판), 작업뿌리, 줄꺼짐: 막힌줄,
    GPT묻기: async ({ 글, 답파일 }) => {
      const 번호 = [...글.matchAll(/^- (\d\d): /gm)].map((m) => m[1]);
      const 답 = JSON.stringify({ 낱장: 번호.map((n) => ({ 번호: n, 판정: '그대로 냄', 점수: 8 })), 쌍: [] });
      fs.writeFileSync(답파일, 답);
      return { 결과: '받음', 답, 초: 1 };
    },
  };
  const v = 판.영상('CONTI');
  const 순간 = ['--순간', '1', '--순간', '10', '--순간', '17', '--마스코트', '없음', '--편', 판.편];
  // 1) 콘티 때 카본 기록(미학맹검.json)이 지문과 함께 남고, 비-제미나이 상태에서는 바뀐 영상에 --눈 gpt가 재료엇갈림으로 멈추는 대조군 확인(CA5)
  assert.equal(await 맹검.main(['--영상', v, ...순간, '--이름', 'conti-p'], 손), 2);
  assert.equal(판.기록().화면.length, 3);
  assert.ok(판.기록().화면.every((h) => Boolean(h.지문)), '카본 기록에 비교용 화면 지문이 실제로 존재한다');
  판.영상('FINAL_EDITED');
  await assert.rejects(맹검.main(['--영상', v, ...순간, '--이름', 'ctrl-gpt', '--눈', 'gpt'], 손), /같은 컷과 다른 그림이다/);

  // 제미나이 편집으로 기록된 뒤에는 기본 눈(카본) 호출은 자기 검수로 거절하고(GA2), 콘티 정지 그림 대체 기각이 있어도 최종 영상(--영상) 판정으로 잘못 이어붙이지 않는다(GA10 · CA8)
  fs.writeFileSync(path.join(판.편, '컷표.json'), JSON.stringify({ 컨셉: '코믹', 편: { 편집주전: 'gemini' } }));
  await assert.rejects(맹검.main(['--영상', v, ...순간, '--이름', 'self-argon'], 손), /후반 편집에 참여해 자기 결과물을 독립 맹검할 수 없다/);
  fs.writeFileSync(path.join(판.편, '게시', 관문.대체이름), JSON.stringify({
    판: 3, 만든때: new Date().toISOString(), 눈: 'gpt',
    화면: [{ 번호: '01', 컷: 'C1', 파일: '정지/C1.png', 설명: '콘티', 지문: 'a'.repeat(40) }],
    낱장: [{ 번호: '01', 판정: '기각', 점수: 2, 약점: ['옛 콘티 정지 기각'], 눈: 'gpt' }],
    쌍: [], 빠짐: [], 적중: { 기각: '7/8' },
  }));
  assert.equal(await 맹검.main(['--영상', v, ...순간, '--이름', 'final-gpt', '--눈', 'gpt'], 손), 0, '콘티 정지 그림 기각이 최종 영상 기록으로 넘어오지 않는다');
  assert.equal(판.있나(관문.대체이름), true);
  assert.equal(판.기록(관문.대체이름).낱장.some((x) => x.판정 === '기각'), false);

  // GA9: 카본이 일부 컷을 본 비-제미나이 상태에서 GPT를 부르는 사이 제미나이 편집으로 바뀌면 부분 기록을 저장하지 않는다
  const 경합편 = 시험판(t, '경합부분_20261130');
  const 경합v = 경합편.영상('RACE');
  const 일부카본 = async (작업들) => {
    fs.writeFileSync(작업들[0].답, JSON.stringify({ 낱장: [{ 번호: '01', 판정: '그대로 냄', 점수: 8 }, { 번호: '02', 판정: '그대로 냄', 점수: 8 }], 쌍: [] }));
    return '';
  };
  assert.equal(await 맹검.main(['--영상', 경합v, '--순간', '1', '--순간', '10', '--순간', '17', '--마스코트', '없음', '--편', 경합편.편, '--이름', 'race-c'], { ...경합편.손, ...띠손(경합편), 작업뿌리, 아르곤부르기: 일부카본 }), 2);
  assert.equal(await 맹검.main(['--영상', 경합v, '--순간', '1', '--순간', '10', '--순간', '17', '--마스코트', '없음', '--편', 경합편.편, '--이름', 'race-g', '--눈', 'gpt'], {
    ...경합편.손, ...띠손(경합편), 작업뿌리,
    GPT묻기: async ({ 글, 답파일 }) => {
      fs.writeFileSync(path.join(경합편.편, '컷표.json'), JSON.stringify({ 편: { 편집주전: 'gemini' } }));
      const 번호 = [...글.matchAll(/^- (\d\d): /gm)].map((m) => m[1]);
      const 답 = JSON.stringify({ 낱장: 번호.map((n) => ({ 번호: n, 판정: '그대로 냄', 점수: 8 })), 쌍: [] });
      fs.writeFileSync(답파일, 답);
      return { 결과: '받음', 답, 초: 1 };
    },
  }), 2, '호출 중 제미나이 편집으로 바뀌면 부분 결과를 쓰지 않는다');
  assert.equal(경합편.있나(관문.대체이름), false);

  // 2) GA3: 카본이 일부 컷을 본 비-제미나이 상태에서 만든 Opus 재료(아르곤본 포함)는 나중에 제미나이 편집으로 바뀐 뒤 --받기에서 거절된다
  const 부분편 = 시험판(t, '부분아르곤_20261130');
  const 부분손 = { ...부분편.손, ...띠손(부분편), 작업뿌리 };
  const pv = 부분편.영상('PARTIAL');
  const 부분카본 = async (작업들) => {
    fs.writeFileSync(작업들[0].답, JSON.stringify({ 낱장: [{ 번호: '01', 판정: '그대로 냄', 점수: 8 }, { 번호: '02', 판정: '그대로 냄', 점수: 8 }], 쌍: [] }));
    return '';
  };
  assert.equal(await 맹검.main(['--영상', pv, '--순간', '1', '--순간', '10', '--순간', '17', '--마스코트', '없음', '--편', 부분편.편, '--이름', 'part-c'], { ...부분손, 아르곤부르기: 부분카본 }), 2);
  assert.equal(await 맹검.main(['--영상', pv, '--순간', '1', '--순간', '10', '--순간', '17', '--마스코트', '없음', '--편', 부분편.편, '--이름', 'part-o', '--눈', 'opus'], 부분손), 4);
  const 부분opus폴더 = path.join(작업뿌리, 'part-o');
  const 부분묶음 = JSON.parse(fs.readFileSync(path.join(부분opus폴더, '묶음.json'), 'utf8'));
  for (const w of 부분묶음.묶음) {
    fs.writeFileSync(path.join(부분opus폴더, w.답), JSON.stringify({ 재료: w.꼬리, 낱장: w.번호들.map((n) => ({ 번호: n, 판정: '그대로 냄', 점수: 8 })), 쌍: [] }));
  }
  fs.writeFileSync(path.join(부분편.편, '컷표.json'), JSON.stringify({ 편: { 편집주전: 'gemini' } }));
  await assert.rejects(맹검.main(['--눈', 'opus', '--받기', 부분opus폴더, '--편', 부분편.편], 부분손), /카본이 본 컷.*빼지 않고 전체 화면을 타사 눈으로 본다/);

  // 3) 비주얼 공동 편집(gemini + gpt) 편에서는 --눈 gpt를 거절하고 전체 화면 Opus 재료 생성·받기는 통과하며, 클로드 단독 편집 편에서도 --눈 opus를 거절한다(GA2 · CA3)
  fs.writeFileSync(path.join(판.편, '컷표.json'), JSON.stringify({ 컨셉: '비주얼', 편: { 편집주전: ['gemini', 'gpt'] } }));
  await assert.rejects(맹검.main(['--영상', v, ...순간, '--이름', 'co-gpt', '--눈', 'gpt'], 손), /후반 편집에 참여해 자기 결과물을 독립 맹검할 수 없다/);
  assert.equal(await 맹검.main(['--영상', v, ...순간, '--이름', 'co-opus', '--눈', 'opus'], 손), 4);
  const opus폴더 = path.join(작업뿌리, 'co-opus');
  const 묶음 = JSON.parse(fs.readFileSync(path.join(opus폴더, '묶음.json'), 'utf8'));
  for (const w of 묶음.묶음) {
    fs.writeFileSync(path.join(opus폴더, w.답), JSON.stringify({
      재료: w.꼬리,
      낱장: w.번호들.map((n) => ({ 번호: n, 판정: '그대로 냄', 점수: 8 })),
      쌍: [],
    }));
  }
  assert.equal(await 맹검.main(['--눈', 'opus', '--받기', opus폴더, '--편', 판.편], 손), 0);

  const 클로드편 = 시험판(t, '클로드단독_20261130');
  const cv = 클로드편.영상('CLAUDE_EDIT');
  const 클로드손 = { ...클로드편.손, ...띠손(클로드편), 작업뿌리 };
  // CA4: 재료를 만든 뒤 편집주전이 claude로 기록되어도 --받기에서도 참여사 눈을 거절한다
  assert.equal(await 맹검.main(['--영상', cv, '--순간', '1', '--순간', '10', '--순간', '17', '--마스코트', '없음', '--편', 클로드편.편, '--이름', 'cl-opus', '--눈', 'opus'], 클로드손), 4);
  fs.writeFileSync(path.join(클로드편.편, '컷표.json'), JSON.stringify({ 편: { 편집주전: 'claude' } }));
  await assert.rejects(맹검.main(['--눈', 'opus', '--받기', path.join(작업뿌리, 'cl-opus'), '--편', 클로드편.편], 클로드손), /후반 편집에 참여해 자기 결과물을 독립 맹검할 수 없다/);
  await assert.rejects(맹검.main(['--영상', cv, '--순간', '1', '--순간', '10', '--순간', '17', '--마스코트', '없음', '--편', 클로드편.편, '--눈', 'opus'], 클로드손), /후반 편집에 참여해 자기 결과물을 독립 맹검할 수 없다/);
});
test('GA6 GPT 대체 눈이 구독(Codex)과 OpenAI API 크레딧 가운데 어느 길로 돌았는지 시도 · 적중 기록에 남긴다', async (t) => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), '맹검길-')); t.after(() => fs.rmSync(d, { recursive: true, force: true }));
  t.mock.method(console, 'log', () => {});
  // 1) 적중시험: 다섯 장 → 두 묶음. 첫 묶음은 API 크레딧, 둘째 묶음은 구독으로 받는다
  const 시험 = path.join(d, '눈가림'); fs.mkdirSync(path.join(시험, '그림'), { recursive: true });
  const 번호들 = ['01', '02', '03', '04', '05'];
  for (const n of 번호들) fs.writeFileSync(path.join(시험, '그림', `화면${n}.jpg`), `그림${n}`);
  fs.writeFileSync(path.join(시험, '문제.json'), JSON.stringify({ 낱장: 번호들.map((n) => ({ 번호: n, 무엇: `화면 ${n}` })), 쌍들: [] }));
  fs.writeFileSync(path.join(시험, '답안.json'), JSON.stringify({ 답안: 번호들.map((n, i) => ({ 번호: n, 판정: i < 3 ? '기각' : '채택' })), 쌍들: [] }));
  const 적중파일 = path.join(d, '적중.json'); fs.writeFileSync(적중파일, JSON.stringify({ 시험: {}, 눈: {} }));
  let k = 0, 모드 = null;
  const 답하기 = ({ 글, 답파일 }) => {
    const 번호 = [...글.matchAll(/^- (\d\d): /gm)].map((m) => m[1]);
    if (모드 === '거절') { fs.writeFileSync(답파일, '이 그림은 판정할 수 없습니다.'); return { 결과: '받음', 답: '이 그림은 판정할 수 없습니다.', 초: 1, 코드: 0, 경로: 'OpenAI API 크레딧', API크레딧: { 조직: 'org.two', 어림USD: 0.07, 정산: true } }; }
    const 답 = JSON.stringify({ 낱장: 번호.map((n) => ({ 번호: n, 판정: '기각', 점수: 3 })), 쌍: [] });
    fs.writeFileSync(답파일, 답);
    if (모드 === '조직없음') return { 결과: '받음', 답, 초: 1, 코드: 0, 경로: 'OpenAI API 크레딧', API크레딧: { 조직: null, 어림USD: 0.05, 정산: false } };
    if (모드 === '경로만') return { 결과: '받음', 답, 초: 1, 코드: 0, 경로: 'OpenAI API 크레딧' };
    k += 1;
    return k === 1 ? { 결과: '받음', 답, 초: 1, 코드: 0, 경로: 'OpenAI API 크레딧', API크레딧: { 조직: 'org.one', 어림USD: 0.12, 정산: true } } : { 결과: '받음', 답, 초: 1, 코드: 0 };
  };
  const 손 = { 작업뿌리: path.join(d, 'tmp'), 적중파일, GPT묻기: async (a) => 답하기(a) };
  assert.equal(await 맹검.main(['--적중시험', 시험, '--눈', 'gpt', '--이름', '길'], 손), 0);
  const 결과 = JSON.parse(fs.readFileSync(path.join(손.작업뿌리, '길', '결과.json'), 'utf8'));
  assert.deepEqual(결과.시도.map((x) => [x.묶음, x.경로, x.API크레딧?.조직 ?? null]), [[1, 'OpenAI API 크레딧', 'org.one'], [2, '구독(Codex)', null]]);
  const 기록 = JSON.parse(fs.readFileSync(적중파일, 'utf8')).눈.gpt;
  assert.deepEqual(기록.경로들, ['OpenAI API 크레딧', '구독(Codex)']);
  assert.deepEqual(기록.API조직, ['org.one']);
  assert.match(기록.모델, /^OpenAI API 크레딧\(org\.one\) \+ 구독\(Codex\) · /);

  // 2) 구독으로만 받은 적중시험은 예전처럼 구독(Codex)으로 적힌다
  k = 1;
  assert.equal(await 맹검.main(['--적중시험', 시험, '--눈', 'gpt', '--이름', '길2'], 손), 0);
  const 기록2 = JSON.parse(fs.readFileSync(적중파일, 'utf8')).눈.gpt;
  assert.deepEqual(기록2.경로들, ['구독(Codex)']);
  assert.equal(기록2.API조직, undefined);
  assert.match(기록2.모델, /^구독\(Codex\) · /);

  // 2-1) API 조직을 모르거나(조직 null) API크레딧 없이 경로만 오면 빈 괄호 · 빈 API조직 칸을 적지 않는다
  for (const [m, 이름] of [['조직없음', '길3'], ['경로만', '길4']]) {
    모드 = m;
    assert.equal(await 맹검.main(['--적중시험', 시험, '--눈', 'gpt', '--이름', 이름], 손), 0);
    const 기록3 = JSON.parse(fs.readFileSync(적중파일, 'utf8')).눈.gpt;
    assert.deepEqual(기록3.경로들, ['OpenAI API 크레딧'], m);
    assert.equal(기록3.API조직, undefined, m);
    assert.doesNotMatch(기록3.모델, /\(\)/, m);
    assert.match(기록3.모델, /^OpenAI API 크레딧 · /, m);
  }
  모드 = null;

  // 3) 편 맹검(--눈 gpt): 편 대체 기록의 시도에 경로와 API 조직이 남는다
  const 편 = path.join(d, 'LAB_길_20261203'); fs.mkdirSync(편);
  const 그림 = ['첫.jpg', '끝.jpg'].map((n, i) => { const f = path.join(d, n); fs.writeFileSync(f, `편그림${i}`); return f; });
  k = 0;
  const 편손 = { ...손, 격자: () => Buffer.alloc(4096, 7).toString('base64'), 줄꺼짐: () => ({ 꼴: '줄 꺼짐', 끈때: '2026-12-03 03:00:00', 첫줄: 'a 줄 끔(시험)' }) };
  await 맹검.main([...그림.map((f, i) => `${f}::장면 ${i + 1}`), '--편', 편, '--이름', 'a'], 편손);
  assert.equal(await 맹검.main([...그림.map((f, i) => `${f}::장면 ${i + 1}`), '--편', 편, '--이름', 'g', '--눈', 'gpt'], 편손), 1, '답은 받았고 가짜 눈이 기각을 냈다(1)');
  const S = JSON.parse(fs.readFileSync(path.join(편, '게시', 관문.대체이름), 'utf8'));
  const 받은시도 = S.시도.filter((x) => x.눈 === 'gpt' && x.결과 === '받음');
  assert.equal(받은시도.length, 1);
  assert.equal(받은시도[0].경로, 'OpenAI API 크레딧');
  assert.deepEqual(받은시도[0].API크레딧, { 조직: 'org.one', 어림USD: 0.12, 정산: true });
  const 길파일 = fs.readdirSync(path.join(손.작업뿌리, 'g')).filter((n) => n.endsWith('.길.json'));
  assert.equal(길파일.length, 1, '새로 받은 답 옆에 길 곁 파일을 남긴다');

  // 4) 같은 편을 다시 돌리면 앞답 줄에 곁 파일에서 읽은 길이 붙고, 곁 파일이 없는 옛 앞답은 경로 「모름」이 붙는다
  const 다시 = async () => {
    const 읽기 = () => JSON.parse(fs.readFileSync(path.join(편, '게시', 관문.대체이름), 'utf8')).시도;
    const 전 = 읽기().length;   // 시도는 실행마다 쌓인다 — 이번 실행이 더한 줄만 본다
    await 맹검.main([...그림.map((f, i) => `${f}::장면 ${i + 1}`), '--편', 편, '--이름', 'g', '--눈', 'gpt', '--다시모두'], 편손);
    return 읽기().slice(전).filter((x) => x.눈 === 'gpt' && x.앞답);
  };
  let 앞답 = await 다시();
  assert.equal(앞답.length, 1);
  assert.equal(앞답[0].경로, 'OpenAI API 크레딧');
  assert.deepEqual(앞답[0].API크레딧, { 조직: 'org.one', 어림USD: 0.12, 정산: true });
  fs.rmSync(path.join(손.작업뿌리, 'g', 길파일[0]));
  앞답 = await 다시();
  assert.equal(앞답.length, 1);
  assert.equal(앞답[0].경로, '모름');
  assert.equal(앞답[0].API크레딧, undefined);

  // 5) API 크레딧으로 받았는데 JSON 없는 거절이 오면 막힘(거절)이어도 경로와 API크레딧이 시도에 남는다
  const 편2 = path.join(d, 'LAB_거절_20261203'); fs.mkdirSync(편2);
  await 맹검.main([...그림.map((f, i) => `${f}::장면 ${i + 1}`), '--편', 편2, '--이름', 'a2'], 편손);
  모드 = '거절';
  await 맹검.main([...그림.map((f, i) => `${f}::장면 ${i + 1}`), '--편', 편2, '--이름', 'g2', '--눈', 'gpt'], 편손);
  const S2 = JSON.parse(fs.readFileSync(path.join(편2, '게시', 관문.대체이름), 'utf8'));
  const 거절 = S2.시도.filter((x) => x.눈 === 'gpt');
  assert.equal(거절.length, 1);
  assert.equal(거절[0].결과, '막힘');
  assert.equal(거절[0].꼴, '거절');
  assert.equal(거절[0].경로, 'OpenAI API 크레딧');
  assert.deepEqual(거절[0].API크레딧, { 조직: 'org.two', 어림USD: 0.07, 정산: true });
  assert.equal(fs.readdirSync(path.join(손.작업뿌리, 'g2')).filter((n) => n.endsWith('.길.json')).length, 0, '거절 답에는 길 곁 파일을 남기지 않는다');
});

/* ── 12-06 고친 화면 · 반복 약점 · 시안 확인(회고 장부 「기획이 장으로 올릴 것」 19행) ── */

const 화면인자 = ['--매체', '화면', '--참고', '없음=시험'];
// 가짜 카본 — 화면마다 정하기(h)로 판정 · 약점을 정해 답 파일을 쓴다(h.옛판으로 옛 판을 알 수 있다 — 실제 카본은 모른다)
const 약점아르곤 = (정하기, 부름 = []) => async (작업들) => {
  부름.push(작업들);
  for (const w of 작업들) {
    fs.writeFileSync(w.답, JSON.stringify({ 낱장: w.이.map((h) => ({ 번호: h.번호, 점수: 5, 강점: '색', ...정하기(h) })), 쌍: [] }));
  }
  return '';
};

test('12-06 고친 화면은 --옛판도 --옛판없음도 없으면 멈춘다(--준비만도) — 같은 그림을 다시 읽는 실행은 묻지 않는다', async (t) => {
  t.mock.method(console, 'log', () => {});
  const 판 = 시험판(t, 'h1');
  const p = 판.그림('홈.png', '1판');
  const 손 = { ...판.손, 아르곤부르기: 약점아르곤(() => ({ 판정: '고쳐서 냄', 약점: ['여백이 좁다'] })) };
  assert.equal(await 맹검.main([`${p}::학습 앱의 오늘 화면`, ...화면인자, '--편', 판.편, '--이름', 'h1a'], 손), 0, '처음 맹검은 옛 판이 없다');
  assert.equal(await 맹검.main([`${p}::학습 앱의 오늘 화면`, ...화면인자, '--편', 판.편, '--이름', 'h1b'], 손), 0, '같은 그림을 다시 읽는다 — 고친 화면이 아니다');
  fs.writeFileSync(p, '2판');
  await assert.rejects(맹검.main([`${p}::학습 앱의 오늘 화면`, ...화면인자, '--편', 판.편, '--이름', 'h1c'], 손), /고친 화면은 옛 판과 함께.*--옛판.*--옛판없음/);
  await assert.rejects(맹검.main([`${p}::학습 앱의 오늘 화면`, ...화면인자, '--편', 판.편, '--이름', 'h1d', '--준비만'], 손), /고친 화면은 옛 판과 함께/);
  assert.ok(!fs.existsSync(path.join(판.손.작업뿌리, 'h1c')), '멈출 때는 작업 폴더도 만들지 않는다');
  // --편 없이 같은 --이름의 결과.json이 있을 때도
  const q = 판.그림('설정.png', '1판');
  assert.equal(await 맹검.main([`${q}::학습 앱의 설정 화면`, ...화면인자, '--이름', 'h1e'], 손), 0);
  fs.writeFileSync(q, '2판');
  await assert.rejects(맹검.main([`${q}::학습 앱의 설정 화면`, ...화면인자, '--이름', 'h1e'], 손), /결과\.json/);
  // 화면 맹검이 아니면(SNS 카드) 묻지 않는다 — 기존 흐름 그대로
  assert.equal(await 맹검.main([`${p}::카드`, '--편', 판.편, '--이름', 'h1f'], 손), 0);
  assert.throws(() => 맹검.인자(['a.png', '--옛판', 'b.png', '--옛판없음', '까닭']), /따로/);
  assert.throws(() => 맹검.인자(['a.png', '--옛판없음', '']), /까닭/);
});

test('12-06 --옛판없음 "<까닭>"이면 고친 화면도 돌고, 까닭이 결과 · 편 기록에 남는다', async (t) => {
  t.mock.method(console, 'log', () => {});
  const 판 = 시험판(t, 'h2');
  const p = 판.그림('홈.png', '1판');
  const 손 = { ...판.손, 아르곤부르기: 약점아르곤(() => ({ 판정: '그대로 냄', 약점: [] })) };
  await 맹검.main([`${p}::학습 앱의 오늘 화면`, ...화면인자, '--편', 판.편, '--이름', 'h2a'], 손);
  fs.writeFileSync(p, '2판');
  assert.equal(await 맹검.main([`${p}::학습 앱의 오늘 화면`, ...화면인자, '--편', 판.편, '--이름', 'h2b', '--옛판없음', '옛 판 캡처를 남기지 않았다'], 손), 0);
  assert.equal(판.기록().옛판없음, '옛 판 캡처를 남기지 않았다');
  assert.match(fs.readFileSync(path.join(판.손.작업뿌리, 'h2b', '결과.md'), 'utf8'), /옛 판 없이 맹검: 옛 판 캡처를 남기지 않았다/);
});

test('12-06 --옛판은 중립 번호(화면NN) · 같은 중립 설명으로 섞여 같은 대화에 들어가고 쌍으로 견주며, 판정은 「옛판목록」에만 — 끝 코드 · 낱장 · 지난 기록 정리는 새 판만', async (t) => {
  t.mock.method(console, 'log', () => {});
  const 판 = 시험판(t, 'h3');
  const p = 판.그림('홈.png', '1판');
  const 부름 = [];
  const 손 = { ...판.손, 아르곤부르기: 약점아르곤((h) => (h.옛판 ? { 판정: '기각', 점수: 3, 약점: ['[K24] 기본 굵은 고딕'] } : { 판정: '그대로 냄', 점수: 8, 약점: [] }), 부름) };
  assert.equal(await 맹검.main([`${p}::학습 앱의 오늘 화면`, ...화면인자, '--편', 판.편, '--이름', 'h3a'], { ...손, 아르곤부르기: 약점아르곤(() => ({ 판정: '기각', 점수: 3, 약점: ['[K24] 기본 굵은 고딕'] })) }), 1);
  const 옛 = 판.그림('홈_옛판캡처.png', '1판');
  fs.writeFileSync(p, '2판');
  assert.equal(await 맹검.main([`${p}::학습 앱의 오늘 화면`, ...화면인자, '--편', 판.편, '--이름', 'h3b', '--옛판', 옛], 손), 0, '옛 판의 기각은 끝 코드에 넣지 않는다');
  const 폴더 = path.join(판.손.작업뿌리, 'h3b');
  const 보낸 = fs.readdirSync(폴더).filter((f) => /^화면\d\d\./.test(f)).sort();
  assert.deepEqual(보낸, ['화면01.png', '화면02.png'], '파일 이름은 중립 번호뿐');
  assert.equal(부름[0].length, 1, '한 대화');
  assert.deepEqual(부름[0][0].번호들.slice().sort(), ['01', '02']);
  const 지시 = fs.readFileSync(path.join(폴더, fs.readdirSync(폴더).find((f) => f.startsWith('지시_'))), 'utf8');
  assert.match(지시, /- 01: 학습 앱의 오늘 화면\n- 02: 학습 앱의 오늘 화면/, '두 판에 같은 중립 설명');
  assert.match(지시, /쌍: \(01, 02\)/);
  assert.doesNotMatch(지시, /옛|새 판|고친|홈_옛판캡처|홈\.png/);
  const 결과 = JSON.parse(fs.readFileSync(path.join(폴더, '결과.json'), 'utf8'));
  const 옛번호 = 결과.옛판목록[0].번호;
  assert.equal(결과.옛판목록.length, 1);
  assert.deepEqual([결과.옛판목록[0].판정, 결과.옛판목록[0].점수, 결과.옛판목록[0].컷], ['기각', 3, '옛판:홈_옛판캡처']);
  assert.deepEqual(결과.낱장.map((x) => [x.판정, x.점수]), [['그대로 냄', 8]], '결과 낱장은 새 판만');
  assert.ok(!결과.낱장.some((x) => x.번호 === 옛번호));
  assert.ok(결과.화면.find((h) => h.번호 === 옛번호).옛판);
  const P = 판.기록();
  assert.deepEqual(P.화면.map((h) => h.컷), ['홈'], '편 기록의 화면은 새 판만(옛 판은 「이번에 안 봄」으로도 남지 않는다)');
  assert.match(P.화면[0].해시, /^[0-9a-f]{64}$/, 'SHA-256을 남긴다');
  assert.equal(P.옛판목록[0].번호, 옛번호);
  assert.deepEqual(판.판정(), [], '⑱은 옛 판의 기각으로 막지 않는다');
  assert.match(fs.readFileSync(path.join(폴더, '결과.md'), 'utf8'), /옛 판\(견줌용/);
  // 옛 판 캡처가 지난 기각 그림과 같은 바이트여도 지난 기각을 씻지 않는다 — 새 판에서 빠진 지난 기각 컷은 「이번에 안 봄」으로 남는다
  const 다른 = 판.그림('설정.png', '설정 1판');
  await 맹검.main([`${다른}::학습 앱의 오늘 화면`, ...화면인자, '--편', 판.편, '--이름', 'h3c', '--옛판', 옛], 손);
  assert.deepEqual(판.기록().화면.map((h) => `${h.컷}${h.안봄 ? '(안봄)' : ''}`), ['설정', '홈(안봄)']);
  // 설명이 판을 드러내면 멈춘다
  assert.throws(() => 맹검.인자([`${p}::고친 오늘 화면`, '--옛판', 옛]), /판을 드러낸다/);
  assert.throws(() => 맹검.인자([p, '--옛판', `${옛}::old version`]), /판을 드러낸다/);
});

test('12-06 반복약점찾기: 같은 점검표 번호 · 같은 핵심 구절이 두 판 이어 나오면 잡고, 세 판째는 판수 3 — 이어받은 판정 · 안 본 화면 · 옛 판은 대지 않는다', () => {
  const 지난 = { 화면: [{ 번호: '01', 컷: '홈' }, { 번호: '02', 컷: '설정' }], 낱장: [
    { 번호: '01', 판정: '기각', 약점: ['[K24] 기본 굵은 고딕을 친 강조 글', '버튼 그림자가 흐릿하고 싸 보인다'] },
    { 번호: '02', 판정: '고쳐서 냄', 약점: ['아이콘 크기가 제각각'] },
  ] };
  const 이번 = { 화면: [{ 번호: '01', 컷: '홈' }], 낱장: [{ 번호: '01', 판정: '고쳐서 냄', 약점: ['[K24 · K3] 제목 글꼴이 여전히 기본', '주문 버튼의 그림자가 흐릿해 싸구려 같다'] }] };
  const r = 맹검.반복약점찾기(지난, 이번);
  assert.deepEqual(r.map((x) => [x.꼴, x.열쇠, x.판수, x.이번.join()]), [['점검표', 'K24', 2, '홈'], ['구절', '그림자 버튼 흐릿', 2, '홈']]);
  assert.deepEqual(r[1].겹친말.sort(), ['그림자', '버튼', '흐릿']);
  // 세 판째 — 지난 기록의 반복약점을 이어 센다
  const 셋째 = { 화면: [{ 번호: '01', 컷: '홈' }], 낱장: [{ 번호: '01', 판정: '고쳐서 냄', 약점: ['[K24] 강조 글이 기본 고딕'] }] };
  assert.deepEqual(맹검.반복약점찾기({ ...이번, 반복약점: r }, 셋째).map((x) => [x.열쇠, x.판수]), [['K24', 3]]);
  // 다른 약점 · 이어받은 판정 · 안 본 화면 · 옛 판은 반복이 아니다
  assert.deepEqual(맹검.반복약점찾기(지난, { 화면: [], 낱장: [{ 번호: '01', 약점: ['사진이 어둡다'] }] }), []);
  assert.deepEqual(맹검.반복약점찾기(지난, { 낱장: [{ 번호: '01', 약점: ['[K24] 같은 그림'], 이어받음: { 이름: 'a' } }] }), []);
  assert.deepEqual(맹검.반복약점찾기(지난, { 낱장: [{ 번호: '03', 약점: ['[K24] x'], 안봄: { 이름: 'a' } }] }), []);
  assert.deepEqual(맹검.반복약점찾기(지난, { 옛판목록: [{ 번호: '02' }], 낱장: [{ 번호: '02', 약점: ['[K24] 옛 판'] }] }), []);
  assert.deepEqual(맹검.반복약점찾기(null, 이번), []);
  // 이해 못 함도 번호처럼 센다
  assert.equal(맹검.반복약점찾기({ 낱장: [{ 번호: '01', 약점: ['[이해] 처음 보는 사람이 뜻을 모른다'] }] }, { 낱장: [{ 번호: '01', 약점: ['[이해] 처음 보는 사람이 뜻을 모른다 — 「점검」'] }] })[0].열쇠, '이해');
});

test('12-06 반복약점: 같은 약점이 두 판 이어 나오면 결과 JSON · 편 기록 「반복약점」과 결과.md · 콘솔 경고로 낸다', async (t) => {
  const 찍음 = [];
  t.mock.method(console, 'log', (...a) => 찍음.push(a.join(' ')));
  const 판 = 시험판(t, 'h4');
  const p = 판.그림('홈.png', '1판');
  const 손 = { ...판.손, 아르곤부르기: 약점아르곤((h) => (h.옛판 ? { 판정: '기각', 약점: ['[K24] 옛 판 약점'] } : { 판정: '고쳐서 냄', 약점: ['[K24] 강조 글이 기본 고딕', '카드 모서리가 제각각이다'] })) };
  await 맹검.main([`${p}::학습 앱의 오늘 화면`, ...화면인자, '--편', 판.편, '--이름', 'h4a'], 손);
  assert.equal(판.기록().반복약점, undefined, '첫 판은 반복이 없다');
  const 옛 = 판.그림('옛.png', '1판');
  fs.writeFileSync(p, '2판');
  await 맹검.main([`${p}::학습 앱의 오늘 화면`, ...화면인자, '--편', 판.편, '--이름', 'h4b', '--옛판', 옛], 손);
  const P = 판.기록();
  assert.deepEqual(P.반복약점.map((x) => [x.꼴, x.열쇠, x.판수]), [['점검표', 'K24', 2], ['구절', '모서리 제각각 카드', 2]]);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(판.손.작업뿌리, 'h4b', '결과.json'), 'utf8')).반복약점.length, 2);
  assert.match(fs.readFileSync(path.join(판.손.작업뿌리, 'h4b', '결과.md'), 'utf8'), /⚠ 같은 약점이 판을 넘어 이어 나왔다 2건[\s\S]*\[K24\] 2판 이어짐/);
  assert.ok(찍음.some((s) => /⚠ 같은 약점이 판을 넘어 이어 나왔다 2건/.test(s)));
  // 세 판째
  fs.writeFileSync(옛, '2판'); fs.writeFileSync(p, '3판');
  await 맹검.main([`${p}::학습 앱의 오늘 화면`, ...화면인자, '--편', 판.편, '--이름', 'h4c', '--옛판', 옛], 손);
  assert.deepEqual(판.기록().반복약점.map((x) => x.판수), [3, 3]);
});

test('12-06 --시안확인: 기록없음 · 기각남음(예외승인이면 경고로 통과) · 해시불일치 · 정상 통과, 반복약점은 함께 보고', async (t) => {
  t.mock.method(console, 'log', () => {});
  const 판 = 시험판(t, 'h5');
  const 확인 = (대상, ...덧) => 맹검.main(['--시안확인', 대상, ...덧], 판.손);
  // 기록없음
  const 빈 = path.join(판.d, '빈 시안'); fs.mkdirSync(빈);
  assert.equal(await 확인(빈), 1);
  assert.deepEqual(관문.시안맹검확인({ 대상: 빈 }).막힘.map((m) => m.까닭), ['기록없음']);
  assert.equal(관문.시안맹검확인({ 대상: path.join(판.d, '없는 곳') }).코드, 1);
  // 기각남음 — 전 장 기각
  const p = 판.그림('홈.png', '1판');
  await 맹검.main([`${p}::학습 앱의 오늘 화면`, ...화면인자, '--편', 판.편, '--이름', 'h5a'], { ...판.손, 아르곤부르기: 약점아르곤(() => ({ 판정: '기각', 점수: 3, 약점: ['[이해] 뜻을 모른다'] })) });
  const r1 = 관문.시안맹검확인({ 대상: 판.편, 그림들: [p] });
  assert.deepEqual([r1.코드, r1.막힘.map((m) => m.까닭)], [1, ['기각남음']]);
  assert.match(r1.막힘[0].글, /새 판 1장 모두 기각/);
  assert.equal(await 확인(판.편, '--그림', p), 1);
  const r2 = 관문.시안맹검확인({ 대상: 판.편, 그림들: [p], 예외승인: '유호님이 기각 판도 보자고 하셨다' });
  assert.deepEqual([r2.통과, r2.코드, r2.경고.map((w) => w.까닭)], [true, 0, ['기각남음']]);
  assert.equal(await 확인(판.편, '--그림', p, '--예외승인', '유호님이 보자고 하셨다'), 0);
  // 정상 통과 — 고쳐 다시 맹검(옛 판 함께), 결과.json 경로로도
  const 옛 = 판.그림('옛.png', '1판');
  fs.writeFileSync(p, '2판');
  await 맹검.main([`${p}::학습 앱의 오늘 화면`, ...화면인자, '--편', 판.편, '--이름', 'h5b', '--옛판', 옛], { ...판.손, 아르곤부르기: 약점아르곤((h) => (h.옛판 ? { 판정: '기각', 약점: ['[이해] 뜻을 모른다'] } : { 판정: '그대로 냄', 점수: 8, 약점: [] })) });
  const r3 = 관문.시안맹검확인({ 대상: 판.편, 그림들: [p] });
  assert.deepEqual([r3.통과, r3.코드, r3.막힘, r3.새판], [true, 0, [], 1], '옛 판의 기각은 남은 기각이 아니다');
  assert.equal(await 확인(path.join(판.손.작업뿌리, 'h5b', '결과.json'), '--그림', p), 0);
  // 해시불일치 — 맹검 뒤 시안을 바꿨다 · 옛 판 그림을 지금 시안으로 내밀었다
  fs.writeFileSync(p, '3판(맹검 안 함)');
  assert.deepEqual(관문.시안맹검확인({ 대상: 판.편, 그림들: [p] }).막힘.map((m) => m.까닭), ['해시불일치']);
  assert.equal(await 확인(판.편, '--그림', p, '--예외승인', '까닭'), 1, '예외승인은 해시불일치를 넘지 못한다');
  assert.deepEqual(관문.시안맹검확인({ 대상: 판.편, 그림들: [옛] }).막힘.map((m) => m.까닭), ['해시불일치']);
  // 옛 기록(해시 없음)은 SHA-1 지문으로 댄다 · 반복약점을 함께 보고
  const 옛기록 = path.join(판.d, '옛기록.json');
  fs.writeFileSync(옛기록, JSON.stringify({ 화면: [{ 번호: '01', 컷: '홈', 지문: crypto.createHash('sha1').update(fs.readFileSync(p)).digest('hex') }], 낱장: [{ 번호: '01', 판정: '고쳐서 냄' }], 반복약점: [{ 꼴: '점검표', 열쇠: 'K24', 판수: 2, 이번: ['홈'], 글: 'x' }] }));
  const r4 = 관문.시안맹검확인({ 대상: 옛기록, 그림들: [p] });
  assert.deepEqual([r4.코드, r4.반복약점.length, r4.경고.map((w) => w.까닭)], [0, 1, ['반복약점']]);
  assert.throws(() => 맹검.인자(['a.png', '--그림', 'b.png']), /--시안확인과 함께/);
});

/* ── 12-06 본보기 견주어 묻기 · 발표물 맹검 · 견줌 되돌려(회고 장부 15행) ── */

// 가짜 눈 — 화면마다 점수of(h)로 판정 · 점수를 정하고, 지시문의 쌍마다 점수가 높은 쪽을 고른다(h.본보기로 본보기를 알 수 있다 — 실제 눈은 모른다)
const 견줌아르곤 = (점수of, 부름 = []) => async (작업들) => {
  부름.push(작업들);
  for (const w of 작업들) {
    const 낱장 = w.이.map((h) => ({ 번호: h.번호, 약점: [], 강점: '색', ...점수of(h) }));
    const 쌍 = [...w.지시.matchAll(/\((\d\d), (\d\d)\)/g)].map((m) => {
      const a = 낱장.find((x) => x.번호 === m[1]), b = 낱장.find((x) => x.번호 === m[2]);
      return { 쌍: `${m[1]}-${m[2]}`, 고름: a.점수 >= b.점수 ? m[1] : m[2], 까닭: '더 단정하다' };
    });
    fs.writeFileSync(w.답, JSON.stringify({ 낱장, 쌍 }));
  }
  return '';
};

test('12-06 인자: --본보기 종류=그림::설명(만족 · 참고 · 지적 정규화) · --본보기창고(값 있음 · 없음) · --본보기없음 · --본보기컨셉 · --매체 발표물', () => {
  const o = 맹검.인자(['a.png::앱 화면', '--매체', '화면', '--참고', '없음=시험', '--본보기', '만족=g.png', '--본보기', '참고=r.png::앱 화면', '--본보기', '지적=b.png', '--본보기컨셉', '컨셉가']);
  assert.deepEqual(o.본보기.map((b) => [b.구분, b.파일, b.설명]), [['만족 사례', 'g.png', ''], ['참고 앱', 'r.png', '앱 화면'], ['지적본', 'b.png', '']]);
  assert.equal(o.본보기컨셉, '컨셉가');
  assert.equal(맹검.인자(['a.png', '--매체', '화면', '--참고', '없음=시험', '--본보기창고']).본보기창고, true);
  assert.equal(맹검.인자(['--본보기창고', '--매체', '화면', '--참고', '없음=시험', 'a.png']).본보기창고, true, '다음 인자가 --로 시작하면 기본 창고');
  assert.equal(맹검.인자(['a.png', '--매체', '화면', '--참고', '없음=시험', '--본보기창고', '/창고']).본보기창고, '/창고');
  assert.equal(맹검.인자(['a.png', '--본보기없음', '창고가 비었다']).본보기없음, '창고가 비었다');
  assert.throws(() => 맹검.인자(['a.png', '--본보기', '좋음=g.png']), /만족\|참고\|지적/);
  assert.throws(() => 맹검.인자(['a.png', '--본보기', '만족=g.png', '--본보기없음', '까닭']), /따로/);
  assert.throws(() => 맹검.인자(['a.png', '--본보기창고', '--본보기없음', '까닭']), /따로/);
  assert.throws(() => 맹검.인자(['a.png', '--본보기없음', '']), /까닭/);
  assert.throws(() => 맹검.인자(['a.png::만족 사례 화면', '--본보기', '지적=b.png']), /드러낸다/);
  assert.throws(() => 맹검.인자(['a.png', '--본보기', '지적=b.png::고친 판']), /드러낸다/);
  // 발표물 — 매체로 받고, 이해를 묻되 --참고는 꼭 받지 않는다(주면 남긴다)
  assert.ok(맹검.매체들.includes('발표물'));
  const p = 맹검.인자(['쪽01.png::발표 장표', '--매체', '발표물']);
  assert.equal(맹검.발표물맹검(p), true);
  assert.equal(맹검.화면맹검(p), false);
  assert.deepEqual(맹검.인자(['쪽01.png', '--매체', '발표물', '--참고', '참고 시안 2장 → 카드 셋']).참고, ['참고 시안 2장 → 카드 셋']);
  assert.equal(맹검.발표물맹검(맹검.인자(['a.png'])), false);
  assert.deepEqual(맹검.매체가르기('발표물 · 첫 장'), { 매체: '발표물', 자리: '첫 장' });
});

test('12-06 본보기묶음나누기: 대상 1~2장 + 본보기 2장은 한 대화 3~4장, 넘치면 본보기를 복제하지 않고 대표 둘씩 — 한 대화 4장 한도, 묶음 안은 모두 쌍', () => {
  const 하나 = 맹검.본보기묶음나누기(['01', '02', '03'], [], ['02', '03']);
  assert.deepEqual(하나.묶음.map((b) => b.slice().sort()), [['01', '02', '03']]);
  assert.deepEqual(하나.견줌쌍, [['01', '02'], ['01', '03'], ['02', '03']]);
  const 둘 = 맹검.본보기묶음나누기(['01', '02', '03', '04'], [], ['01', '04']);
  assert.equal(둘.묶음.length, 1);
  assert.equal(둘.견줌쌍.length, 6);
  const 많음 = 맹검.본보기묶음나누기(['01', '02', '03', '04', '05', '06', '07', '08'], [['01', '02']], ['06', '07', '08']);
  assert.ok(많음.묶음.every((b) => b.length <= 맹검.한대화));
  assert.deepEqual(많음.묶음.flat().sort(), ['01', '02', '03', '04', '05', '06', '07', '08'], '본보기도 대상도 한 번씩만');
  assert.ok(많음.묶음.some((b) => b.includes('01') && b.includes('02')), '이미 쌍인 둘은 같은 대화');
  for (const [a, b] of 많음.견줌쌍) assert.ok(많음.묶음.some((x) => x.includes(a) && x.includes(b)), '쌍은 같은 대화 안에서만');
  assert.ok(많음.묶음.filter((b) => b.some((n) => ['06', '07', '08'].includes(n))).every((b) => b.some((n) => !['06', '07', '08'].includes(n))), '본보기만 든 대화가 없다');
  // 본보기가 없으면 예전 나누기 그대로
  assert.deepEqual(맹검.본보기묶음나누기(['01', '02'], [['01', '02']], []), { 묶음: 맹검.묶음나누기(['01', '02'], [['01', '02']]), 견줌쌍: [], 빠진쌍: [] });
});

test('12-06 --본보기는 중립 번호(화면NN) · 같은 중립 설명으로 대상과 한 대화에 섞이고 쌍으로 견주며, 지시문은 본보기를 알리지 않는다 — 결과는 「본보기목록」 · 「본보기견줌」에만', async (t) => {
  t.mock.method(console, 'log', () => {});
  const 판 = 시험판(t, 'b1');
  const 대상 = 판.그림('오늘.png', '대상판');
  const 만족 = 판.그림('만족_사례_홈.png', '만족판'), 지적 = 판.그림('지적본_홈.png', '지적판');
  const 부름 = [];
  const 점수 = (h) => (h.본보기 === '지적본' ? { 판정: '기각', 점수: 3 } : h.본보기 === '만족 사례' ? { 판정: '그대로 냄', 점수: 9 } : { 판정: '그대로 냄', 점수: 8 });
  const 손 = { ...판.손, 아르곤부르기: 견줌아르곤(점수, 부름) };
  assert.equal(await 맹검.main([`${대상}::학습 앱의 오늘 화면`, ...화면인자, '--편', 판.편, '--이름', 'b1a', '--본보기', `만족=${만족}`, '--본보기', `지적=${지적}`], 손), 0, '본보기의 기각은 끝 코드에 넣지 않는다');
  const 폴더 = path.join(판.손.작업뿌리, 'b1a');
  assert.deepEqual(fs.readdirSync(폴더).filter((f) => /^화면\d\d\./.test(f)).sort(), ['화면01.png', '화면02.png', '화면03.png']);
  assert.equal(부름[0].length, 1, '대상 하나 + 본보기 둘은 한 대화');
  const 지시 = fs.readFileSync(path.join(폴더, fs.readdirSync(폴더).find((f) => f.startsWith('지시_'))), 'utf8');
  assert.match(지시, /- 01: 학습 앱의 오늘 화면\n- 02: 학습 앱의 오늘 화면\n- 03: 학습 앱의 오늘 화면/, '모두 같은 중립 설명');
  assert.match(지시, /쌍: \(01, 02\) · \(01, 03\) · \(02, 03\)/, '묶음 안은 모두 쌍(쌍의 모양으로 대상이 드러나지 않게)');
  assert.doesNotMatch(지시, /본보기|만족|지적본|참고 앱|오늘\.png|홈\.png/);
  assert.match(지시, /- 이해:/);
  const 작업 = JSON.parse(fs.readFileSync(path.join(폴더, fs.readdirSync(폴더).find((f) => f.startsWith('작업_'))), 'utf8'));
  assert.ok(작업.files.every((f) => /화면\d\d\.png$|유호님_기준\.md$/.test(f)), '보내는 파일 이름은 중립');
  const 결과 = JSON.parse(fs.readFileSync(path.join(폴더, '결과.json'), 'utf8'));
  assert.deepEqual(결과.낱장.map((x) => [x.판정, x.점수]), [['그대로 냄', 8]], '낱장은 대상만');
  assert.deepEqual(결과.화면.map((h) => h.컷), ['오늘'], '결과 화면에도 본보기를 싣지 않는다(시안 확인이 본보기 그림을 새 판으로 받지 않게)');
  assert.deepEqual(결과.본보기목록.map((x) => [x.구분, x.판정, x.점수]).sort(), [['만족 사례', '그대로 냄', 9], ['지적본', '기각', 3]]);
  assert.deepEqual([결과.본보기견줌.대상수, 결과.본보기견줌.본보기수, 결과.본보기견줌.좋음대비우세, 결과.본보기견줌.좋음대비열세, 결과.본보기견줌.지적대비우세, 결과.본보기견줌.지적대비열세, 결과.본보기견줌.역전경고], [1, 2, 0, 1, 1, 0, false]);
  assert.match(결과.본보기견줌.요약줄, /본보기 2장과 견줌/);
  const P = 판.기록();
  assert.deepEqual(P.화면.map((h) => h.컷), ['오늘']);
  assert.equal(P.본보기목록.length, 2);
  assert.ok(P.본보기견줌);
  assert.match(fs.readFileSync(path.join(폴더, '결과.md'), 'utf8'), /본보기\(견줌용[\s\S]*본보기 2장과 견줌/);
  assert.deepEqual(판.판정(), [], '⑱은 본보기의 기각으로 막지 않는다');
});

test('12-06 역전경고: 지적본이 만족 사례 · 참고 앱보다 높으면 경고하고, 대상이 지적본에 지거나 이하이면 결과.md · 콘솔에 뚜렷하게 경고한다', async (t) => {
  const 찍힘 = [];
  t.mock.method(console, 'log', (...a) => 찍힘.push(a.join(' ')));
  const 판 = 시험판(t, 'b2');
  const 대상 = 판.그림('오늘.png', '대상판');
  const 참고 = 판.그림('r.png', '참고판'), 지적 = 판.그림('b.png', '지적판');
  const 점수 = (h) => (h.본보기 === '지적본' ? { 판정: '그대로 냄', 점수: 9 } : h.본보기 ? { 판정: '기각', 점수: 4 } : { 판정: '고쳐서 냄', 점수: 6 });
  const 손 = { ...판.손, 아르곤부르기: 견줌아르곤(점수) };
  await 맹검.main([`${대상}::학습 앱의 오늘 화면`, ...화면인자, '--편', 판.편, '--이름', 'b2a', '--본보기', `참고=${참고}`, '--본보기', `지적=${지적}`], 손);
  const 결과 = JSON.parse(fs.readFileSync(path.join(판.손.작업뿌리, 'b2a', '결과.json'), 'utf8'));
  assert.equal(결과.본보기견줌.역전경고, true);
  assert.ok(결과.본보기견줌.역전.some((x) => /지적본.*9점 > 참고 앱/.test(x)));
  assert.ok(결과.본보기견줌.역전.some((x) => /그대로 냄 · 참고 앱.*기각/.test(x)));
  assert.equal(결과.본보기견줌.지적대비열세, 1);
  assert.deepEqual(결과.본보기견줌.지적본이하, [결과.낱장[0].번호]);
  const md = fs.readFileSync(path.join(판.손.작업뿌리, 'b2a', '결과.md'), 'utf8');
  assert.match(md, /⚠ 역전 경고/);
  assert.match(md, /지적본보다 낫지 않다/);
  assert.ok(찍힘.some((x) => /⚠ 역전 경고/.test(x)));
  assert.ok(찍힘.some((x) => /지적본과의 견줌에서 졌거나 점수가 지적본 이하/.test(x)));
  // 본보기견줌셈만 — 쌍에서 지적본을 골라도 역전이다
  const r = 맹검.본보기견줌셈([{ 번호: '02', 구분: '만족 사례', 점수: 8 }, { 번호: '03', 구분: '지적본', 점수: 5 }], [{ 번호: '01', 점수: 7 }], [{ 쌍: '02-03', 고름: '03' }, { 쌍: '01-03', 고름: '01' }]);
  assert.deepEqual([r.역전경고, r.지적대비우세, r.지적본이하], [true, 1, []]);
});

test('12-06 본보기 창고: --매체 발표물이면 「발표물 첫 시안」 칸을 뽑아 섞고, 시험 실행에서는 창고를 직접 줄 때만 부르며, 직접 준 창고에서 못 뽑으면 멈춘다', async (t) => {
  t.mock.method(console, 'log', () => {});
  const 판 = 시험판(t, 'b3');
  const 쪽 = [판.그림('쪽01.png', '쪽1'), 판.그림('쪽02.png', '쪽2')];
  const 받은 = [];
  const 뽑기 = (옵션) => {
    받은.push(옵션);
    fs.mkdirSync(옵션.판폴더, { recursive: true });
    const 항목 = [['만족 사례', '창고만족'], ['참고 앱', '창고참고'], ['지적본', '창고지적']].map(([구분, 내용], i) => {
      const 파일 = path.join(옵션.판폴더, `본보기_0${i + 1}.png`); fs.writeFileSync(파일, 내용);
      return { 구분, 파일, 방향: null, 바뀐것: null, 번호: i + 1 };
    });
    return { ok: true, 칸: 옵션.칸, 단계: '장표 첫 시안', 항목, 부족구분: [] };
  };
  const 점수 = (h) => (h.본보기 === '지적본' ? { 판정: '기각', 점수: 2 } : h.본보기 ? { 판정: '그대로 냄', 점수: 9 } : { 판정: '그대로 냄', 점수: 8, 이해: '예' });
  // 시험 실행(NODE_TEST_CONTEXT)에서는 창고를 주지 않으면 자동 조회하지 않는다 — 기존 흐름 그대로
  assert.equal(await 맹검.main([`${쪽[0]}::발표 장표 한 장`, '--매체', '발표물', '--이름', 'b3a'], { ...판.손, 본보기뽑기: 뽑기, 아르곤부르기: 견줌아르곤(점수) }), 0);
  assert.equal(받은.length, 0);
  // 창고를 주면 칸 「발표물 첫 시안」으로 뽑는다(판폴더는 작업 폴더 아래, 편표식 · 소금 · 컨셉을 넘긴다)
  const 부름 = [];
  assert.equal(await 맹검.main([...쪽.map((f) => `${f}::발표 장표 한 장`), '--매체', '발표물', '--이름', 'b3b', '--편', 판.편, '--본보기컨셉', '컨셉가'], { ...판.손, 본보기창고: true, 본보기뽑기: 뽑기, 아르곤부르기: 견줌아르곤(점수, 부름) }), 0);
  assert.equal(받은.length, 1);
  assert.equal(받은[0].칸, '발표물 첫 시안');
  assert.equal(받은[0].컨셉, '컨셉가');
  assert.equal(path.dirname(받은[0].판폴더), path.join(판.손.작업뿌리, 'b3b', '본보기'), '판폴더는 작업 폴더의 본보기/ 아래 회차 폴더(GA2)');
  assert.match(path.basename(받은[0].판폴더), /^회차_\d+_[0-9a-f]{6}$/);
  assert.match(받은[0].편표식, /^[0-9a-f]{12}$/);
  assert.equal(받은[0].소금, 'b3b');
  assert.ok(부름[0].every((w) => w.번호들.length <= 맹검.한대화));
  assert.deepEqual(부름[0].flatMap((w) => w.번호들).sort(), ['01', '02', '03', '04', '05'], '본보기는 복제하지 않는다');
  const 결과 = JSON.parse(fs.readFileSync(path.join(판.손.작업뿌리, 'b3b', '결과.json'), 'utf8'));
  assert.deepEqual(결과.본보기목록.map((x) => x.구분).sort(), ['만족 사례', '지적본', '참고 앱']);
  assert.equal(결과.낱장.length, 2);
  assert.equal(결과.본보기견줌.역전경고, false);
  for (const w of 부름[0]) assert.match(w.지시, /- 이해:/, '발표물 맹검도 이해를 묻는다');
  // --본보기창고 <폴더>를 CLI로 주면 그 폴더를 창고로 넘긴다
  await 맹검.main([`${쪽[0]}::발표 장표 한 장`, '--매체', '발표물', '--이름', 'b3c', '--본보기창고', '/어느/창고'], { ...판.손, 본보기뽑기: 뽑기, 아르곤부르기: 견줌아르곤(점수) });
  assert.equal(받은[1].창고, '/어느/창고');
  // 직접 준 창고에서 하나도 못 뽑으면 멈춘다(--본보기없음을 안내)
  await assert.rejects(맹검.main([`${쪽[0]}::발표 장표 한 장`, '--매체', '발표물', '--이름', 'b3d', '--본보기창고'], { ...판.손, 본보기뽑기: () => ({ ok: false, 까닭: '창고가 없다', 부족구분: ['만족 사례'] }), 아르곤부르기: 견줌아르곤(점수) }), /못 뽑았다[\s\S]*--본보기없음/);
  // --본보기없음은 까닭을 결과 · 편 기록에 남긴다
  await 맹검.main([`${쪽[0]}::발표 장표 한 장`, '--매체', '발표물', '--이름', 'b3e', '--편', 판.편, '--본보기없음', '첫 발표물이라 창고가 비었다'], { ...판.손, 아르곤부르기: 견줌아르곤(점수) });
  assert.equal(판.기록().본보기없음, '첫 발표물이라 창고가 비었다');
  assert.match(fs.readFileSync(path.join(판.손.작업뿌리, 'b3e', '결과.md'), 'utf8'), /본보기 없이 맹검: 첫 발표물이라 창고가 비었다/);
});

test('12-06 --견줌되돌려: 답을 아는 대상을 본보기와 중립 번호로 섞어 쌍으로 묻고 지적본가림 · 만족통과 · 쌍정확도 · 오탐 · 역전을 되돌려결과.json에 낸다', async (t) => {
  t.mock.method(console, 'log', () => {});
  const 판 = 시험판(t, 'b4');
  const 문제 = path.join(판.d, '되돌려'); fs.mkdirSync(path.join(문제, '그림'), { recursive: true });
  const 쓰기 = (n, 내용) => { fs.writeFileSync(path.join(문제, '그림', n), 내용); return `그림/${n}`; };
  fs.writeFileSync(path.join(문제, '문제.json'), JSON.stringify({
    칸: '화면 시안',
    대상: [{ 번호: 1, 파일: 쓰기('a.png', 'GOOD-대상'), 정답: '좋음', 설명: '학습 앱의 오늘 화면' }, { 번호: 2, 파일: 쓰기('b.png', 'BAD-대상'), 정답: '나쁨', 설명: '학습 앱의 오늘 화면' }],
    본보기: [{ 구분: '만족', 파일: 쓰기('g.png', 'GOOD-본') }, { 구분: '지적', 파일: 쓰기('x.png', 'BAD-본') }, { 구분: '참고', 파일: 쓰기('r.png', 'GOOD-참고') }],
  }));
  const 글들 = [];
  // 가짜 GPT — 그림 내용(GOOD · BAD)으로 판정하고 쌍마다 GOOD 쪽을 고른다
  const GPT묻기 = async ({ 그림들, 글, 답파일 }) => {
    글들.push({ 글, 그림들 });
    const 점 = new Map(그림들.map((f) => [path.basename(f).match(/\d\d/)[0], fs.readFileSync(f, 'utf8').startsWith('GOOD') ? 8 : 3]));
    const 낱장 = [...점].map(([번호, 점수]) => ({ 번호, 판정: 점수 > 5 ? '그대로 냄' : '기각', 점수, 이해: '예', 약점: [], 강점: '' }));
    const 쌍 = [...글.matchAll(/\((\d\d), (\d\d)\)/g)].map((m) => ({ 쌍: `${m[1]}-${m[2]}`, 고름: 점.get(m[1]) >= 점.get(m[2]) ? m[1] : m[2], 까닭: 'x' }));
    const 답 = JSON.stringify({ 낱장, 쌍 });
    fs.writeFileSync(답파일, 답);
    return { 결과: '받음', 답, 초: 1 };
  };
  const o = 맹검.인자(['--견줌되돌려', 문제, '--눈', 'gpt', '--이름', 'b4a']);
  assert.equal(await 맹검.main(['--견줌되돌려', 문제, '--눈', 'gpt', '--이름', 'b4a'], { ...판.손, GPT묻기 }), 0);
  assert.equal(o.견줌되돌려, 문제);
  assert.equal(글들.length, 2, '대상마다 한 대화');
  for (const { 글, 그림들 } of 글들) {
    assert.equal(그림들.length, 4, '대상 하나 + 본보기 셋 = 한 대화 4장');
    assert.ok(그림들.every((f) => /화면\d\d\.png$/.test(f)));
    assert.doesNotMatch(글.split('[붙인 글 파일')[0], /본보기|만족|지적본|a\.png|g\.png|GOOD|BAD/);
    assert.equal([...글.matchAll(/\((\d\d), (\d\d)\)/g)].length, 6, '모든 쌍');
  }
  const r = JSON.parse(fs.readFileSync(path.join(문제, '되돌려결과.json'), 'utf8'));
  assert.deepEqual([r.지적본가림, r.만족통과, r.오탐수, r.역전수, r.답없음], ['1/1', '1/1', 0, 0, 0]);
  // 정답을 아는 쌍(좋은 쪽과 나쁜 쪽이 갈리는 쌍)의 수 — 회차 1(좋음 대상): 대상 · 만족 · 참고 대 지적 = 3, 회차 2(나쁨 대상): 만족 · 참고 대 대상 · 지적 = 4 → 7(GA5 — 0/0이 지나가지 않게)
  const 아는쌍 = 7;
  assert.equal(r.쌍정확도, `${아는쌍}/${아는쌍}`, '정답을 아는 쌍은 모두 맞혔다');
  assert.ok(!JSON.stringify(r).includes(판.d), '경로를 싣지 않는다');
  // 거꾸로 보는 눈(BAD를 고른다)이면 가리지 못하고 역전이 잡힌다
  const 거꾸로 = async (a) => { const x = await GPT묻기(a); const j = JSON.parse(x.답); for (const p of j.쌍) { const [m, n] = p.쌍.split('-'); p.고름 = p.고름 === m ? n : m; } for (const s of j.낱장) { s.점수 = 11 - s.점수; s.판정 = s.점수 > 5 ? '그대로 냄' : '기각'; } fs.writeFileSync(a.답파일, JSON.stringify(j)); return { ...x, 답: JSON.stringify(j) }; };
  assert.equal(await 맹검.main(['--견줌되돌려', 문제, '--눈', 'gpt', '--이름', 'b4b'], { ...판.손, GPT묻기: 거꾸로 }), 0);
  const 뒤 = JSON.parse(fs.readFileSync(path.join(문제, '되돌려결과.json'), 'utf8'));
  assert.deepEqual([뒤.지적본가림, 뒤.만족통과, 뒤.오탐수, 뒤.역전수], ['0/1', '0/1', 1, 2]);
  assert.equal(뒤.쌍정확도, `0/${아는쌍}`);
  // 모듈 함수로도, 문제 꼴이 틀리면 멈춘다
  assert.equal(typeof 맹검.견줌되돌려실행, 'function');
  fs.writeFileSync(path.join(문제, '문제.json'), JSON.stringify({ 대상: [{ 파일: '그림/a.png', 정답: '모름' }], 본보기: [] }));
  await assert.rejects(맹검.main(['--견줌되돌려', 문제, '--눈', 'gpt', '--이름', 'b4c'], { ...판.손, GPT묻기 }), /정답은 좋음 · 나쁨/);
  assert.throws(() => 맹검.인자(['a.png', '--견줌되돌려', 문제]), /--견줌되돌려는/);
});

/* ── GPT 6.2 교차 검수(retro-compare-grade-20261207) 회귀 ── */

test('GB3 — 발표물 --눈 opus 재료(편 없음)를 --편 없이 --받기로 받아 결과.json · 결과.md를 남기고, 답 표식 · 지문 · 이름이 틀리면 받지 않는다', async (t) => {
  t.mock.method(console, 'log', () => {});
  const 판 = 시험판(t, 'gb3');
  const 쪽 = [판.그림('쪽01.png', '표지'), 판.그림('쪽02.png', '본문')];
  const 인자들 = [...쪽.map((f) => `${f}::발표물 첫 시안의 한 쪽`), '--매체', '발표물', '--이름', 'gb3a', '--눈', 'opus'];
  assert.equal(await 맹검.main(인자들, 판.손), 4, '재료만 만든다');
  const 폴더 = path.join(판.손.작업뿌리, 'gb3a');
  const 묶음 = JSON.parse(fs.readFileSync(path.join(폴더, '묶음.json'), 'utf8'));
  assert.equal(묶음.편, null);
  assert.deepEqual(묶음.매체, ['발표물']);
  const 답쓰기 = (표식) => { for (const w of 묶음.묶음) fs.writeFileSync(path.join(폴더, w.답), JSON.stringify({ 재료: 표식 ?? w.꼬리, 낱장: w.번호들.map((n) => ({ 번호: n, 판정: '그대로 냄', 점수: 8, 이해: '예', 약점: [], 강점: '' })), 쌍: [] })); };
  // 답 표식이 틀리면 거절
  답쓰기('엉뚱한표식');
  await assert.rejects(맹검.main(['--눈', 'opus', '--받기', 폴더], 판.손), /재료」 엉뚱한표식/);
  // --편을 주면 거절(편 없는 재료), 다른 --이름도 거절
  답쓰기();
  await assert.rejects(맹검.main(['--눈', 'opus', '--받기', 폴더, '--편', 판.편], 판.손), /편이 없다/);
  await assert.rejects(맹검.main(['--눈', 'opus', '--받기', 폴더, '--이름', '다른이름'], 판.손), /다른 이름/);
  // 재료 지문이 바뀌면 거절
  const 화면01 = path.join(폴더, '화면01.png'), 원래 = fs.readFileSync(화면01);
  fs.writeFileSync(화면01, '바꿔치기');
  await assert.rejects(맹검.main(['--눈', 'opus', '--받기', 폴더], 판.손), /재료 그림이 만든 뒤 바뀌었거나 없다/);
  fs.writeFileSync(화면01, 원래);
  assert.equal(fs.existsSync(path.join(폴더, '결과_opus.json')), false, '어긋난 받기는 결과를 쓰지 않았다');
  // 맞는 답 — --편 없이(이름으로도) 받는다
  assert.equal(await 맹검.main(['--눈', 'opus', '--받기', 'gb3a', '--이름', 'gb3a'], 판.손), 0);
  const 결과 = JSON.parse(fs.readFileSync(path.join(폴더, '결과_opus.json'), 'utf8'));
  assert.deepEqual(결과.낱장.map((x) => x.판정), ['그대로 냄', '그대로 냄']);
  assert.match(fs.readFileSync(path.join(폴더, '결과_opus.md'), 'utf8'), /그대로 냄/);
  assert.equal(판.있나(관문.대체이름), false, '편이 없으니 편 기록은 쓰지 않는다');
  // 편 없는 영상 · SNS 재료(매체가 화면 · 발표물이 아님)는 여전히 --편이 없다고 거절
  assert.equal(await 맹검.main([`${쪽[0]}::한 장`, '--이름', 'gb3b', '--눈', 'opus'], 판.손), 4);
  await assert.rejects(맹검.main(['--눈', 'opus', '--받기', path.join(판.손.작업뿌리, 'gb3b')], 판.손), /편이 없다/);
});

test('GB3 — 발표물첫시안 --눈 opus는 --편 없는 --받기 길을 안내한다', async (t) => {
  const 찍힘 = [];
  t.mock.method(console, 'log', (...a) => 찍힘.push(a.join(' ')));
  const 판 = 시험판(t, 'gb3c');
  const 쪽 = 판.그림('쪽01.png', '표지');
  assert.equal(await 맹검.main([`${쪽}::발표물 첫 시안의 한 쪽`, '--매체', '발표물', '--이름', 'gb3c', '--눈', 'opus'], 판.손), 4);
  const 안내 = 찍힘.find((x) => /--받기/.test(x));
  assert.ok(안내 && /--받기 \S+ --이름 gb3c/.test(안내) && !/--받기 \S+ --편/.test(안내), 안내);
});

test('GB6 — 대상 6장 + 본보기 3장은 세 대화(대상 둘 + 본보기 하나)로 모두 본보기와 견주고, 대상 10장 + 본보기 1장은 견주지 못한 대상을 결과 JSON · 결과.md에 적는다', async (t) => {
  const 고르게 = 맹검.본보기묶음나누기(['01', '02', '03', '04', '05', '06', '07', '08', '09'], [], ['07', '08', '09']);
  assert.equal(고르게.묶음.length, 3);
  for (const b of 고르게.묶음) {
    assert.equal(b.length, 3);
    assert.equal(b.filter((n) => ['07', '08', '09'].includes(n)).length, 1, '묶음마다 본보기 하나');
  }
  assert.deepEqual(고르게.묶음.flat().sort(), ['01', '02', '03', '04', '05', '06', '07', '08', '09'], '본보기 복제 없음');
  assert.deepEqual(고르게.미비교대상, []);
  const 모자람 = 맹검.본보기묶음나누기(Array.from({ length: 11 }, (_, i) => String(i + 1).padStart(2, '0')), [], ['11']);
  assert.ok(모자람.묶음.every((b) => b.length <= 맹검.한대화));
  assert.equal(모자람.묶음.filter((b) => b.includes('11')).length, 1);
  assert.equal(모자람.묶음.find((b) => b.includes('11')).length, 4, '본보기 하나에 대상 셋');
  assert.equal(모자람.미비교대상.length, 7);
  // main까지 — 결과 JSON의 본보기비교됨 · 미비교대상과 결과.md · 콘솔 경고
  const 찍힘 = [];
  t.mock.method(console, 'log', (...a) => 찍힘.push(a.join(' ')));
  const 판 = 시험판(t, 'gb6');
  const 대상 = Array.from({ length: 10 }, (_, i) => 판.그림(`화면${i + 1}.png`, `대상${i + 1}`));
  const 본 = 판.그림('b.png', '본보기');
  const 점수 = (h) => (h.본보기 ? { 판정: '그대로 냄', 점수: 9 } : { 판정: '그대로 냄', 점수: 7, 이해: '예' });
  assert.equal(await 맹검.main([...대상.map((f) => `${f}::학습 앱의 오늘 화면`), ...화면인자, '--이름', 'gb6a', '--본보기', `만족=${본}`], { ...판.손, 아르곤부르기: 견줌아르곤(점수) }), 0);
  const 결과 = JSON.parse(fs.readFileSync(path.join(판.손.작업뿌리, 'gb6a', '결과.json'), 'utf8'));
  const 비교됨 = 결과.낱장.filter((x) => x.본보기비교됨 === true).map((x) => x.번호);
  const 안됨 = 결과.낱장.filter((x) => x.본보기비교됨 === false).map((x) => x.번호);
  assert.equal(비교됨.length, 3, '본보기 한 장은 대상 셋과만 한 대화에 든다');
  assert.equal(안됨.length, 7);
  assert.deepEqual(결과.미비교대상, 안됨);
  assert.deepEqual(결과.본보기견줌.미비교대상, 안됨);
  const md = fs.readFileSync(path.join(판.손.작업뿌리, 'gb6a', '결과.md'), 'utf8');
  assert.ok(md.includes(`⚠ 본보기와 견주지 못한 대상 ${안됨.join(', ')}`), md);
  assert.ok(찍힘.some((x) => x.includes(`본보기와 견주지 못한 대상 ${안됨.join(', ')}`)));
  // 고르게 나뉘는 판(대상 6 + 본보기 3)은 미비교대상이 비고 모든 대상이 본보기비교됨
  const 판2 = 시험판(t, 'gb6b');
  const 대상2 = Array.from({ length: 6 }, (_, i) => 판2.그림(`화면${i + 1}.png`, `대상${i + 1}`));
  const 본2 = [판2.그림('g.png', '만족'), 판2.그림('r.png', '참고'), 판2.그림('x.png', '지적')];
  const 부름 = [];
  await 맹검.main([...대상2.map((f) => `${f}::학습 앱의 오늘 화면`), ...화면인자, '--이름', 'gb6c', '--본보기', `만족=${본2[0]}`, '--본보기', `참고=${본2[1]}`, '--본보기', `지적=${본2[2]}`], { ...판2.손, 아르곤부르기: 견줌아르곤(점수, 부름) });
  assert.equal(부름[0].length, 3);
  assert.ok(부름[0].every((w) => w.번호들.length === 3 && w.이.filter((h) => h.본보기).length === 1));
  const 결과2 = JSON.parse(fs.readFileSync(path.join(판2.손.작업뿌리, 'gb6c', '결과.json'), 'utf8'));
  assert.deepEqual(결과2.미비교대상, []);
  assert.equal(결과2.낱장.length, 6);
  assert.ok(결과2.낱장.every((x) => x.본보기비교됨 === true));
});

test('GB7 — 발표물 맹검의 이해 질문은 「핵심 메시지」를 묻고(「무엇을 누르면」 없음) 표지가 이해 「예」면 그대로 냄, 「아니오」일 때만 기각한다. 앱 화면은 그대로 「무엇을 누르면」', async (t) => {
  t.mock.method(console, 'log', () => {});
  const 화면 = [{ 번호: '01', 설명: '발표물 첫 시안의 한 쪽' }];
  const 발표 = 맹검.지시문(화면, [], { 이해: '발표물' });
  assert.doesNotMatch(발표, /무엇을 누르면/);
  assert.match(발표, /이 장이 전하려는 핵심 메시지가 한눈에 들어오는지/);
  assert.match(맹검.지시문(화면, [], { 이해: '화면' }), /나는 무엇을 누르면 되는지/);
  assert.match(맹검.지시문(화면, [], { 이해: true }), /나는 무엇을 누르면 되는지/, '예전 참값은 앱 화면 질문');
  for (const [이해, 판정] of [['예', '그대로 냄'], ['아니오', '기각']]) {
    const 판 = 시험판(t, `gb7${이해 === '예' ? 'y' : 'n'}`);
    const 표지 = 판.그림('쪽01.png', '표지');
    const 지시들 = [];
    const 아르곤부르기 = async (작업들) => { for (const w of 작업들) { 지시들.push(w.지시); fs.writeFileSync(w.답, JSON.stringify({ 낱장: w.이.map((h) => ({ 번호: h.번호, 판정: '그대로 냄', 점수: 8, 이해, 이해까닭: 이해 === '예' ? '' : '무슨 발표인지 모르겠다', 약점: [], 강점: '' })), 쌍: [] })); } return ''; };
    await 맹검.main([`${표지}::발표물 첫 시안의 한 쪽`, '--매체', '발표물', '--이름', 'gb7'], { ...판.손, 아르곤부르기 });
    assert.ok(지시들.length && 지시들.every((x) => !/무엇을 누르면/.test(x) && /핵심 메시지/.test(x)));
    const 결과 = JSON.parse(fs.readFileSync(path.join(판.손.작업뿌리, 'gb7', '결과.json'), 'utf8'));
    assert.equal(결과.낱장[0].판정, 판정, `이해 ${이해}`);
  }
  // 앱 화면 맹검은 「무엇을 누르면」을 그대로 묻는다
  const 판 = 시험판(t, 'gb7app');
  const 앱 = 판.그림('홈.png', '홈');
  const 지시들 = [];
  await 맹검.main([`${앱}::학습 앱의 오늘 화면`, ...화면인자, '--이름', 'gb7app'], { ...판.손, 아르곤부르기: async (작업들) => { for (const w of 작업들) { 지시들.push(w.지시); fs.writeFileSync(w.답, JSON.stringify({ 낱장: w.이.map((h) => ({ 번호: h.번호, 판정: '그대로 냄', 점수: 8, 이해: '예' })), 쌍: [] })); } return ''; } });
  assert.ok(지시들.every((x) => /나는 무엇을 누르면 되는지/.test(x)));
});

test('GB8 — --견줌되돌려에서 본보기 낱장 · 쌍이 빠진 불완전한 답은 답없음으로 세고 가림 · 통과 · 쌍에 넣지 않으며, 다시 부르면 재사용하지 않고 새로 묻는다', async (t) => {
  t.mock.method(console, 'log', () => {});
  const 판 = 시험판(t, 'gb8');
  const 문제 = path.join(판.d, '되돌려'); fs.mkdirSync(path.join(문제, '그림'), { recursive: true });
  const 쓰기 = (n, 내용) => { fs.writeFileSync(path.join(문제, '그림', n), 내용); return `그림/${n}`; };
  fs.writeFileSync(path.join(문제, '문제.json'), JSON.stringify({
    칸: '화면 시안',
    대상: [{ 번호: 1, 파일: 쓰기('b.png', 'BAD-대상'), 정답: '나쁨', 설명: '학습 앱의 오늘 화면' }],
    본보기: [{ 구분: '만족', 파일: 쓰기('g.png', 'GOOD-본') }, { 구분: '지적', 파일: 쓰기('x.png', 'BAD-본') }],
  }));
  let 부름 = 0;
  // 불완전 — 대상 낱장 하나만, 본보기 판정과 쌍은 통째로 없다(대상은 BAD이니 기각)
  const 불완전 = async ({ 그림들, 답파일 }) => {
    부름 += 1;
    const 대상번호 = 그림들.map((f) => path.basename(f).match(/\d\d/)[0]).find((n, i) => fs.readFileSync(그림들[i], 'utf8') === 'BAD-대상');
    const 답 = JSON.stringify({ 낱장: [{ 번호: 대상번호, 판정: '기각', 점수: 2, 이해: '예', 약점: [], 강점: '' }], 쌍: [] });
    fs.writeFileSync(답파일, 답);
    return { 결과: '받음', 답, 초: 1 };
  };
  assert.equal(await 맹검.main(['--견줌되돌려', 문제, '--눈', 'gpt', '--이름', 'gb8a'], { ...판.손, GPT묻기: 불완전 }), 2, '답 없음이 있으면 2');
  const r = JSON.parse(fs.readFileSync(path.join(문제, '되돌려결과.json'), 'utf8'));
  assert.deepEqual([r.지적본가림, r.만족통과, r.쌍정확도, r.답없음], ['0/0', '0/0', '0/0', 1], '불완전한 답은 가림 · 통과 · 쌍에 세지 않는다');
  assert.equal(r.회차[0].답, '불완전');
  // 같은 이름으로 다시 — 불완전한 앞 답을 재사용하지 않고 새로 묻는다
  const 완전 = async ({ 그림들, 글, 답파일 }) => {
    부름 += 1;
    const 점 = new Map(그림들.map((f) => [path.basename(f).match(/\d\d/)[0], fs.readFileSync(f, 'utf8').startsWith('GOOD') ? 8 : 3]));
    const 낱장 = [...점].map(([번호, 점수]) => ({ 번호, 판정: 점수 > 5 ? '그대로 냄' : '기각', 점수, 이해: '예', 약점: [], 강점: '' }));
    const 쌍 = [...글.matchAll(/\((\d\d), (\d\d)\)/g)].map((m) => ({ 쌍: `${m[1]}-${m[2]}`, 고름: 점.get(m[1]) >= 점.get(m[2]) ? m[1] : m[2], 까닭: 'x' }));
    const 답 = JSON.stringify({ 낱장, 쌍 });
    fs.writeFileSync(답파일, 답);
    return { 결과: '받음', 답, 초: 1 };
  };
  assert.equal(await 맹검.main(['--견줌되돌려', 문제, '--눈', 'gpt', '--이름', 'gb8a'], { ...판.손, GPT묻기: 완전 }), 0);
  assert.equal(부름, 2, '불완전한 앞 답을 쓰지 않고 다시 물었다');
  assert.equal(fs.readdirSync(판.d, { recursive: true }).filter((f) => /\.md\.옛-.+\.md$/.test(f)).length, 1, '앞 답은 지우지 않고 옆으로 옮겨 둔다');
  const r2 = JSON.parse(fs.readFileSync(path.join(문제, '되돌려결과.json'), 'utf8'));
  // 나쁨 대상 + 만족 + 지적: 아는 쌍 = 대상-만족, 지적-만족 = 2
  assert.deepEqual([r2.지적본가림, r2.만족통과, r2.쌍정확도, r2.답없음], ['1/1', '0/0', '2/2', 0]);
  // 완전한 앞 답은 재사용한다(부르지 않는다)
  assert.equal(await 맹검.main(['--견줌되돌려', 문제, '--눈', 'gpt', '--이름', 'gb8a'], { ...판.손, GPT묻기: 불완전 }), 0);
  assert.equal(부름, 2);
});

test('GB9 — 본보기와 견줄 때 --의도의 판 · 본보기 단서는 직접 --본보기와 창고(직접 · 자동 조회) 모두에서 시작 전에 거절한다', async (t) => {
  t.mock.method(console, 'log', () => {});
  const 의도 = '새 판은 오늘 버튼을 강조했다';
  assert.throws(() => 맹검.인자(['a.png::학습 앱의 오늘 화면', ...화면인자, '--본보기', '지적=b.png', '--의도', 의도]), /--의도가 어느 쪽인지 드러낸다/);
  assert.throws(() => 맹검.인자(['a.png::학습 앱의 오늘 화면', ...화면인자, '--본보기창고', '--의도', '만족 사례처럼 정리했다']), /--의도가 어느 쪽인지 드러낸다/);
  assert.equal(맹검.인자(['a.png', '--의도', 의도]).의도, 의도, '본보기 없이 보면 의도를 그대로 둔다');
  const 판 = 시험판(t, 'gb9');
  const 대상 = 판.그림('오늘.png', '대상');
  let 뽑음 = 0;
  const 뽑기 = (옵션) => { 뽑음 += 1; fs.mkdirSync(옵션.판폴더, { recursive: true }); const 파일 = path.join(옵션.판폴더, '본보기_01.png'); fs.writeFileSync(파일, '창고'); return { ok: true, 칸: 옵션.칸, 단계: '완성 화면', 항목: [{ 구분: '만족 사례', 파일, 번호: 1 }], 부족구분: [] }; };
  const 아르곤부르기 = 견줌아르곤(() => ({ 판정: '그대로 냄', 점수: 8, 이해: '예' }));
  // 자동 조회(창고를 주지 않은 화면 맹검) — 손.창고자동: true로 시험에서도 자동 길을 탄다
  await assert.rejects(맹검.main([`${대상}::학습 앱의 오늘 화면`, ...화면인자, '--이름', 'gb9a', '--의도', 의도], { ...판.손, 창고자동: true, 본보기뽑기: 뽑기, 아르곤부르기 }), /--의도가 어느 쪽인지 드러낸다/);
  assert.equal(fs.existsSync(path.join(판.손.작업뿌리, 'gb9a')), false, '시작 전에 멈춰 작업 폴더도 만들지 않는다');
  // 손으로 준 창고도
  await assert.rejects(맹검.main([`${대상}::학습 앱의 오늘 화면`, ...화면인자, '--이름', 'gb9b', '--의도', 의도], { ...판.손, 본보기창고: true, 본보기뽑기: 뽑기, 아르곤부르기 }), /--의도가 어느 쪽인지 드러낸다/);
  assert.equal(뽑음, 0);
  // 중립 의도면 자동 조회로 견준다
  assert.equal(await 맹검.main([`${대상}::학습 앱의 오늘 화면`, ...화면인자, '--이름', 'gb9c', '--의도', '오늘 할 일을 먼저 보이게 했다'], { ...판.손, 창고자동: true, 본보기뽑기: 뽑기, 아르곤부르기 }), 0);
  assert.equal(뽑음, 1);
});

/* ── GPT 6.2 2차 교차 검수(retro-compare-grade-20261207-r2) 회귀 — GA2 · GA3 · GA4 · GA6 · GA8 · GA9 ── */
const { spawnSync } = require('node:child_process');

test('GA2(r2) — 이미 본보기/본보기_01.png가 남은 작업 폴더에 같은 --이름으로 다시 돌려도 앞 파일을 덮거나 지우지 않고 새 회차 폴더로 뽑아 견준다', async (t) => {
  t.mock.method(console, 'log', () => {});
  const 판 = 시험판(t, 'ga2');
  const 대상 = 판.그림('오늘.png', '대상');
  const 옛 = path.join(판.손.작업뿌리, 'ga2', '본보기', '본보기_01.png');
  fs.mkdirSync(path.dirname(옛), { recursive: true });
  fs.writeFileSync(옛, '앞 회차 본보기');
  const 받은 = [];
  // 관문본보기.js처럼 같은 이름이 있으면 덮지 않고 입력 오류로 답한다
  const 뽑기 = (옵션) => {
    받은.push(옵션.판폴더);
    const 파일 = path.join(옵션.판폴더, '본보기_01.png');
    if (fs.existsSync(파일)) return { ok: false, 까닭: `이미 같은 이름의 본보기 파일이 있어 덮어쓰지 않는다: ${파일}`, 부족구분: [], 입력오류: true };
    fs.mkdirSync(옵션.판폴더, { recursive: true }); fs.writeFileSync(파일, `창고-${받은.length}`);
    return { ok: true, 칸: 옵션.칸, 단계: '완성 화면', 항목: [{ 구분: '만족 사례', 파일, 번호: 1 }], 부족구분: [] };
  };
  const 아르곤부르기 = 견줌아르곤((h) => (h.본보기 ? { 판정: '그대로 냄', 점수: 9 } : { 판정: '그대로 냄', 점수: 8, 이해: '예' }));
  for (let i = 0; i < 2; i += 1) {
    assert.equal(await 맹검.main([`${대상}::학습 앱의 오늘 화면`, ...화면인자, '--이름', 'ga2'], { ...판.손, 창고자동: true, 본보기뽑기: 뽑기, 아르곤부르기 }), 0);
    const 결과 = JSON.parse(fs.readFileSync(path.join(판.손.작업뿌리, 'ga2', '결과.json'), 'utf8'));
    assert.equal(결과.본보기목록.length, 1, `${i + 1}번째 실행도 본보기를 붙여 견준다`);
    assert.equal(결과.본보기경고, undefined);
  }
  assert.equal(new Set(받은).size, 2, '실행마다 다른 회차 폴더');
  for (const p of 받은) assert.equal(path.dirname(p), path.join(판.손.작업뿌리, 'ga2', '본보기'));
  assert.equal(fs.readFileSync(옛, 'utf8'), '앞 회차 본보기', '앞 파일은 그대로');
  assert.equal(fs.readFileSync(path.join(받은[0], '본보기_01.png'), 'utf8'), '창고-1', '앞 회차 폴더도 그대로');
  // 자동 조회가 오류로 못 뽑으면 조용히 0으로 삼키지 않고 결과 JSON · 결과.md에 비교가 빠진 까닭을 남긴다
  const 오류뽑기 = () => { throw new Error('창고 색인이 깨졌다'); };
  assert.equal(await 맹검.main([`${대상}::학습 앱의 오늘 화면`, ...화면인자, '--이름', 'ga2b'], { ...판.손, 창고자동: true, 본보기뽑기: 오류뽑기, 아르곤부르기 }), 0);
  const 결과 = JSON.parse(fs.readFileSync(path.join(판.손.작업뿌리, 'ga2b', '결과.json'), 'utf8'));
  assert.match(결과.본보기경고, /오류로 .*본보기를 붙이지 못해 본보기와 견주지 않았다\(창고 색인이 깨졌다\)/);
  assert.match(fs.readFileSync(path.join(판.손.작업뿌리, 'ga2b', '결과.md'), 'utf8'), /⚠ 본보기 창고 자동 조회가 오류로/);
  // 창고에 그 칸의 본보기가 없을 뿐이면 조용히 건넌다(경고 없음)
  const 빈뽑기 = () => ({ ok: false, 까닭: '본보기가 없다: 화면 시안', 부족구분: ['만족 사례'] });
  assert.equal(await 맹검.main([`${대상}::학습 앱의 오늘 화면`, ...화면인자, '--이름', 'ga2c'], { ...판.손, 창고자동: true, 본보기뽑기: 빈뽑기, 아르곤부르기 }), 0);
  assert.equal(JSON.parse(fs.readFileSync(path.join(판.손.작업뿌리, 'ga2c', '결과.json'), 'utf8')).본보기경고, undefined);
});

test('GA3 · GA11(r2) — 대상 1장 + 본보기 1장이 한 대화에 들어도 쌍 답이 비면(쌍: []) 본보기비교됨은 거짓이고 미비교대상 · 결과.md · 콘솔에 적는다', async (t) => {
  const 찍힘 = [];
  t.mock.method(console, 'log', (...a) => 찍힘.push(a.join(' ')));
  const 판 = 시험판(t, 'ga3');
  const 대상 = 판.그림('오늘.png', '대상');
  const 본 = 판.그림('만족.png', '만족');
  const 부름 = [];
  const 쌍없는아르곤 = async (작업들) => {
    부름.push(작업들);
    for (const w of 작업들) fs.writeFileSync(w.답, JSON.stringify({ 낱장: w.이.map((h) => ({ 번호: h.번호, 판정: '그대로 냄', 점수: 8, 이해: '예', 약점: [], 강점: '색' })), 쌍: [] }));
    return '';
  };
  assert.equal(await 맹검.main([`${대상}::학습 앱의 오늘 화면`, ...화면인자, '--본보기', `만족=${본}`, '--이름', 'ga3'], { ...판.손, 아르곤부르기: 쌍없는아르곤 }), 0);
  assert.equal(부름[0].length, 1, '본보기와 한 대화에 들었다');
  const 결과 = JSON.parse(fs.readFileSync(path.join(판.손.작업뿌리, 'ga3', '결과.json'), 'utf8'));
  const 대상번호 = 결과.화면.find((h) => h.파일 === path.resolve(대상) || path.basename(h.파일) === '오늘.png').번호;
  const 낱 = 결과.낱장.find((x) => x.번호 === 대상번호);
  assert.equal(낱.본보기비교됨, false, '쌍 답이 없으면 같은 대화여도 견준 것이 아니다');
  assert.deepEqual(결과.미비교대상, [대상번호]);
  assert.deepEqual(결과.본보기견줌.미비교대상, [대상번호]);
  assert.match(fs.readFileSync(path.join(판.손.작업뿌리, 'ga3', '결과.md'), 'utf8'), new RegExp(`본보기와 견주지 못한 대상 ${대상번호}`));
  assert.ok(찍힘.some((x) => x.includes(`본보기와 견주지 못한 대상 ${대상번호}`)), '콘솔 경고');
  // 유효한 쌍 답이 오면 견줬다
  assert.equal(await 맹검.main([`${대상}::학습 앱의 오늘 화면`, ...화면인자, '--본보기', `만족=${본}`, '--이름', 'ga3b'], { ...판.손, 아르곤부르기: 견줌아르곤(() => ({ 판정: '그대로 냄', 점수: 8, 이해: '예' })) }), 0);
  const 결과2 = JSON.parse(fs.readFileSync(path.join(판.손.작업뿌리, 'ga3b', '결과.json'), 'utf8'));
  assert.equal(결과2.낱장.find((x) => x.번호 === 대상번호 || !결과2.본보기목록.some((b) => b.번호 === x.번호)).본보기비교됨, true);
  assert.deepEqual(결과2.미비교대상, []);
});

test('GA4(r2) — 대상 A~E + 본보기 3장 + --쌍 D-E A-B B-C면 이어진 쌍을 한 대화에 두어 세 쌍이 모두 질문에 든다', async (t) => {
  t.mock.method(console, 'log', () => {});
  const 판 = 시험판(t, 'ga4');
  const [A, B, C, D, E] = ['A', 'B', 'C', 'D', 'E'].map((k) => 판.그림(`${k}.png`, `대상${k}`));
  const 본 = [['만족', '만족'], ['참고', '참고'], ['지적', '지적']].map(([k, 내용]) => `${k}=${판.그림(`본${k}.png`, 내용)}`);
  const 부름 = [];
  const 인자들 = [...[A, B, C, D, E].map((f) => `${f}::학습 앱의 오늘 화면`), ...화면인자, ...본.flatMap((b) => ['--본보기', b]), '--쌍', `${D},${E}`, '--쌍', `${A},${B}`, '--쌍', `${B},${C}`, '--이름', 'ga4'];
  assert.equal(await 맹검.main(인자들, { ...판.손, 아르곤부르기: 견줌아르곤(() => ({ 판정: '그대로 냄', 점수: 8, 이해: '예' }), 부름) }), 0);
  const 화면 = JSON.parse(fs.readFileSync(path.join(판.손.작업뿌리, 'ga4', '화면.json'), 'utf8'));
  const 번호 = (f) => 화면.find((h) => h.파일 === path.resolve(f)).번호;
  const 지시들 = 부름[0].map((w) => w.지시);
  for (const [x, y] of [[D, E], [A, B], [B, C]]) {
    const [a, b] = [번호(x), 번호(y)];
    assert.ok(지시들.some((s) => s.includes(`(${a}, ${b})`) || s.includes(`(${b}, ${a})`)), `쌍 ${path.basename(x)}-${path.basename(y)}(${a}-${b})가 질문에 든다`);
  }
  assert.ok(부름[0].every((w) => w.번호들.length <= 맹검.한대화));
  const 결과 = JSON.parse(fs.readFileSync(path.join(판.손.작업뿌리, 'ga4', '결과.json'), 'utf8'));
  assert.equal(결과.빠진쌍, undefined, '빠진 쌍이 없다');
  // 함수 단위 — 이어진 쌍은 한 덩이, 한 대화보다 큰 덩이는 갈라진 쌍을 빠진쌍에 적는다
  const 나눔 = 맹검.본보기묶음나누기(['01', '02', '03', '04', '05', '06', '07', '08'], [['04', '05'], ['01', '02'], ['02', '03']], ['06', '07', '08']);
  assert.ok(나눔.묶음.some((m) => ['01', '02', '03'].every((n) => m.includes(n))));
  assert.ok(나눔.묶음.some((m) => ['04', '05'].every((n) => m.includes(n))));
  assert.deepEqual(나눔.빠진쌍, []);
  const 큰 = 맹검.묶음나누기(['01', '02', '03', '04', '05'], [['01', '02'], ['02', '03'], ['03', '04'], ['04', '05']]);
  assert.ok(큰.every((m) => m.length <= 맹검.한대화));
  // 5장 체인에서 갈라진 쌍(04-05)도 쌍 전용 대화로 따로 물어 빠진 쌍이 없다(GA4 r3)
  const 체인 = 맹검.본보기묶음나누기(['01', '02', '03', '04', '05'], [['01', '02'], ['02', '03'], ['03', '04'], ['04', '05']], []);
  assert.deepEqual(체인.빠진쌍, []);
  assert.ok(체인.묶음.some((m) => m.length === 2 && m.includes('04') && m.includes('05')));
  assert.ok(체인.묶음.every((m) => m.length <= 맹검.한대화));
});

test('GA6(r2) — --받기는 결과_opus.json · 결과_opus.md가 git에 올라갈 수 있거나 이미 추적 중인 자리면 쓰거나 덮지 않고 실패한다', async (t) => {
  t.mock.method(console, 'log', () => {});
  const 오류 = [];
  t.mock.method(console, 'error', (...a) => 오류.push(a.join(' ')));
  const 판 = 시험판(t, 'ga6');
  const 저장소 = path.join(판.d, '저장소');
  assert.equal(spawnSync('git', ['init', '-q', 저장소], { encoding: 'utf8' }).status, 0);
  const 손 = { ...판.손, 작업뿌리: path.join(저장소, 'work') };
  const 쪽 = [판.그림('쪽01.png', '표지')];
  assert.equal(await 맹검.main([...쪽.map((f) => `${f}::발표물 첫 시안의 한 쪽`), '--매체', '발표물', '--이름', 'ga6', '--눈', 'opus'], 손), 4);
  const 폴더 = path.join(손.작업뿌리, 'ga6');
  const 묶음 = JSON.parse(fs.readFileSync(path.join(폴더, '묶음.json'), 'utf8'));
  for (const w of 묶음.묶음) fs.writeFileSync(path.join(폴더, w.답), JSON.stringify({ 재료: w.꼬리, 낱장: w.번호들.map((n) => ({ 번호: n, 판정: '그대로 냄', 점수: 8, 이해: '예', 약점: [], 강점: '' })), 쌍: [] }));
  // 1) 무시 규칙이 없다 — 올라갈 수 있는 자리
  assert.equal(await 맹검.main(['--눈', 'opus', '--받기', 폴더], 손), 2);
  assert.equal(fs.existsSync(path.join(폴더, '결과_opus.json')), false);
  assert.equal(fs.existsSync(path.join(폴더, '결과_opus.md')), false);
  assert.ok(오류.some((x) => /공개 저장소에 올라갈 수 있거나 이미 추적 중/.test(x)));
  // 2) 폴더는 무시되지만 결과_opus.md가 이미 추적 중 — 덮지 않는다
  fs.writeFileSync(path.join(저장소, '.gitignore'), 'work/\n');
  fs.writeFileSync(path.join(폴더, '결과_opus.md'), '추적 중인 옛 결과');
  assert.equal(spawnSync('git', ['-C', 저장소, 'add', '-f', path.join('work', 'ga6', '결과_opus.md')], { encoding: 'utf8' }).status, 0);
  assert.equal(await 맹검.main(['--눈', 'opus', '--받기', 폴더], 손), 2);
  assert.equal(fs.readFileSync(path.join(폴더, '결과_opus.md'), 'utf8'), '추적 중인 옛 결과');
  assert.equal(fs.existsSync(path.join(폴더, '결과_opus.json')), false);
  // 3) 검사 도구를 못 부르면 쓰지 않는다(fail-closed)
  assert.equal(spawnSync('git', ['-C', 저장소, 'rm', '-q', '--cached', path.join('work', 'ga6', '결과_opus.md')], { encoding: 'utf8' }).status, 0);
  assert.equal(await 맹검.main(['--눈', 'opus', '--받기', 폴더], { ...손, 검사불러오기: () => { throw new Error('모듈 없음'); } }), 2);
  assert.equal(fs.existsSync(path.join(폴더, '결과_opus.json')), false);
  // 4) 둘 다 무시되고 추적하지 않으면 받는다
  assert.equal(await 맹검.main(['--눈', 'opus', '--받기', 폴더], 손), 0);
  assert.ok(fs.existsSync(path.join(폴더, '결과_opus.json')));
});

test('GA8(r2) — 설명에 「이전 판」이 있어 자동 조회가 창고를 건너뛰면 --의도를 묻지 않고 낱장 검수로 진행한다', async (t) => {
  t.mock.method(console, 'log', () => {});
  const 판 = 시험판(t, 'ga8');
  const 쪽 = 판.그림('쪽01.png', '표지');
  let 뽑음 = 0;
  const 뽑기 = () => { 뽑음 += 1; return { ok: false, 까닭: '부르면 안 된다', 부족구분: [] }; };
  const 부름 = [];
  const 끝 = await 맹검.main([`${쪽}::이전 판보다 제목을 키운 발표 장표`, '--매체', '발표물', '--이름', 'ga8', '--의도', '새 판은 제목 가독성을 본다'], { ...판.손, 창고자동: true, 본보기뽑기: 뽑기, 아르곤부르기: 견줌아르곤(() => ({ 판정: '그대로 냄', 점수: 8, 이해: '예' }), 부름) });
  assert.equal(끝, 0, '중단하지 않는다');
  assert.equal(뽑음, 0, '창고를 부르지 않는다');
  assert.equal(부름[0].length, 1, '낱장 검수로 보냈다');
  const 결과 = JSON.parse(fs.readFileSync(path.join(판.손.작업뿌리, 'ga8', '결과.json'), 'utf8'));
  assert.equal(결과.낱장.length, 1);
  assert.equal(결과.본보기목록, undefined);
});

test('GA9(r2) — 안내 명령의 값은 빈칸 · 특수 문자가 있으면 따옴표로 감싼다', () => {
  assert.equal(맹검.인용('덱-p12'), '덱-p12');
  assert.equal(맹검.인용('C:\\Users\\내 문서\\맹검'), '"C:\\Users\\내 문서\\맹검"', '역빗금은 그대로');
  assert.equal(맹검.인용('a b'), '"a b"');
  assert.equal(맹검.인용('$x y'), "'$x y'");
});

/* ── GPT 6.2 3차 교차 검수(retro-compare-grade-20261207-r3) 회귀 — GA1 · GA4 · GA7 · GA8 ── */

test('GA1(r3) · GA5(r4) — 창고 오류 원문에 공백 든 윈도 경로 · UNC 경로 · POSIX 경로가 섞여도 --편 실행의 게시/미학맹검*.json에는 고정 요약 문구만 남고, 원문은 Git 밖 작업 폴더 결과에만 남는다', async (t) => {
  t.mock.method(console, 'log', () => {});
  const 원문 = String.raw`ffmpeg 실패: C:\Users\Alice Doe\AppData\Local\Temp\ref.png: Invalid data (\\nas\share\team folder\ref.png · /Users/Alice Doe/본보기_02.png)`;
  const 오류뽑기 = () => { throw new Error(원문); };
  // JSON 글에서 역빗금은 둘로 적히므로 C:\\Users(JSON 꼴)와 C:\Users(날 꼴)를 모두 본다
  const 금지들 = ['Alice', 'Doe', 'AppData', String.raw`C:\\Users`, String.raw`C:\Users`, '/Users/', 'nas', 'share', 'ref.png', 'Invalid data'];
  const 고정문구 = /^본보기 창고 자동 조회가 오류로 화면 시안 본보기를 붙이지 못해 본보기와 견주지 않았다\(창고 호출 오류 · 상세 원문은 작업 폴더 결과 참고\)$/;
  // ① 아르곤 --편
  const 판 = 시험판(t, 'ga1r3');
  const 대상 = 판.그림('오늘.png', '대상');
  const 아르곤부르기 = 견줌아르곤(() => ({ 판정: '그대로 냄', 점수: 8, 이해: '예' }));
  assert.equal(await 맹검.main([`${대상}::학습 앱의 오늘 화면`, ...화면인자, '--이름', 'ga1r3', '--편', 판.편], { ...판.손, 창고자동: true, 본보기뽑기: 오류뽑기, 아르곤부르기 }), 0);
  const 글 = fs.readFileSync(path.join(판.편, '게시', 관문.기록이름), 'utf8');
  assert.match(JSON.parse(글).본보기경고, 고정문구);
  for (const 금지 of 금지들) assert.ok(!글.includes(금지), `게시 기록에 ${금지}가 남았다`);
  // Git 밖 작업 폴더의 결과에는 원문 진단이 남는다(디버깅용)
  const 결과 = fs.readFileSync(path.join(판.손.작업뿌리, 'ga1r3', '결과.json'), 'utf8');
  assert.ok(JSON.parse(결과).본보기경고.includes('Invalid data'), '작업 폴더 결과에는 원문이 남는다');
  assert.ok(JSON.parse(결과).본보기경고.includes('Alice Doe'));
  assert.ok(fs.readFileSync(path.join(판.손.작업뿌리, 'ga1r3', '결과.md'), 'utf8').includes('Invalid data'));
  // ② --눈 opus --받기 --편(카본은 막혔다)
  const 판2 = 시험판(t, 'ga5r4');
  const 대상2 = 판2.그림('오늘.png', '대상');
  const 손2 = { ...판2.손, 창고자동: true, 본보기뽑기: 오류뽑기, 줄꺼짐: () => ({ 꼴: '줄 꺼짐', 끈때: '2026-12-07 03:00:00', 첫줄: 'a 줄 끔(시험)' }) };
  const 인자2 = [`${대상2}::학습 앱의 오늘 화면`, ...화면인자, '--편', 판2.편];
  await 맹검.main([...인자2, '--이름', 'p'], 손2);
  assert.equal(await 맹검.main([...인자2, '--이름', 'o', '--눈', 'opus'], 손2), 4);
  const 폴더 = path.join(손2.작업뿌리, 'o');
  const 묶음 = JSON.parse(fs.readFileSync(path.join(폴더, '묶음.json'), 'utf8'));
  assert.match(묶음.본보기공개경고, /상세 원문은 작업 폴더 묶음\.json 참고\)$/);
  for (const w of 묶음.묶음) fs.writeFileSync(path.join(폴더, w.답), JSON.stringify({ 재료: w.꼬리, 낱장: w.번호들.map((n) => ({ 번호: n, 판정: '그대로 냄', 점수: 9, 이해: '예' })), 쌍: [] }));
  assert.equal(await 맹검.main(['--눈', 'opus', '--받기', 폴더, '--편', 판2.편], 손2), 0);
  const 글2 = fs.readFileSync(path.join(판2.편, '게시', 관문.대체이름), 'utf8');
  assert.match(JSON.parse(글2).본보기경고, 고정문구);
  for (const 금지 of 금지들) assert.ok(!글2.includes(금지), `대체 게시 기록에 ${금지}가 남았다`);
  assert.ok(fs.readFileSync(path.join(폴더, '결과_opus.json'), 'utf8').includes('Invalid data'), 'opus 작업 폴더 결과에는 원문이 남는다');
  // 옛 묶음.json(공개경고 없음 · 손댄 값)이어도 원문을 옮기지 않고 칸만 뽑아 고정 문구를 짓는다
  for (const 공개 of [null, `본보기 창고 자동 조회가 오류로 발표물 첫 시안 본보기를 붙이지 못해 본보기와 견주지 않았다(${원문})`]) {
    const 짓기 = 맹검.공개본보기경고(`본보기 창고 자동 조회가 오류로 발표물 첫 시안 본보기를 붙이지 못해 본보기와 견주지 않았다(${원문})`, 공개);
    assert.match(짓기, /^본보기 창고 자동 조회가 오류로 발표물 첫 시안 본보기를 붙이지 못해 본보기와 견주지 않았다\(오류 구분 모름 · 상세 원문은 작업 폴더 결과 참고\)$/);
    for (const 금지 of 금지들) assert.ok(!짓기.includes(금지));
  }
  assert.equal(맹검.공개본보기경고(null, null), null);
  // 함수 단위 — 경로가리기
  assert.equal(맹검.경로가리기(String.raw`열기 실패 C:\Users\bob\a.png 와 /tmp/x/y.png, 상대 a/b.png`), '열기 실패 [경로] 와 [경로], 상대 a/b.png');
  assert.equal(맹검.경로가리기(String.raw`C:\Users\Alice Doe\AppData\Local\Temp\ref.png 와 상대 a/b.png`), '[경로] 와 상대 a/b.png');
  assert.equal(맹검.경로가리기(String.raw`\\nas\share\dir name\ref.png 가 없다`), '[경로] 가 없다');
  assert.equal(맹검.경로가리기(String.raw`\\nas\share\team folder\ref.png`), '[경로]');
  assert.equal(맹검.경로가리기(String.raw`(\\nas\share\ref.png)`), '([경로])');
  assert.equal(맹검.경로가리기('C:/x/y.png, 끝'), '[경로], 끝');
  assert.equal(맹검.경로가리기('/Users/Alice Doe/docs/ref.png 와 /tmp/x/y.png 둘'), '[경로] 와 [경로] 둘');
  assert.equal(맹검.경로가리기('상대 a/b.png만'), '상대 a/b.png만');
});

/* ── GPT 6.2 4차 교차 검수(retro-compare-grade-20261207-r4) 회귀 — GA2 ── */

test('GA2(r4) — 01-02 · 02-03 · 03-04 · 04-05를 이어 물었는데 04-05의 유효한 쌍 답이 없으면(빠짐 · 고름 99) 결과 「빠진쌍」과 결과.md에 04-05가 남는다(아르곤 · --눈 opus --받기 모두)', async (t) => {
  const 찍힘 = [];
  t.mock.method(console, 'log', (...a) => 찍힘.push(a.join(' ')));
  const 판 = 시험판(t, 'ga2r4');
  const 그림들 = ['A', 'B', 'C', 'D', 'E'].map((k) => 판.그림(`${k}.png`, `대상${k}`));
  const [, , , D, E] = 그림들;
  const 인자들 = (이름) => [...그림들.map((f) => `${f}::학습 앱의 오늘 화면`), ...화면인자, ...[0, 1, 2, 3].flatMap((i) => ['--쌍', `${그림들[i]},${그림들[i + 1]}`]), '--이름', 이름];
  const DE쌍인가 = (w, a, b) => { const 파일 = new Set([a, b].map((n) => w.이.find((h) => h.번호 === n)?.파일)); return 파일.has(path.resolve(D)) && 파일.has(path.resolve(E)); };
  // 낱장은 다섯 장 모두 답하고, D-E 쌍만 빼거나 고름을 엉뚱한 번호로 적는 눈
  const 눈 = (꼴) => async (작업들) => {
    for (const w of 작업들) {
      const 낱장 = w.이.map((h) => ({ 번호: h.번호, 판정: '그대로 냄', 점수: 8, 이해: '예', 약점: [], 강점: '색' }));
      const 쌍 = [...w.지시.matchAll(/\((\d\d), (\d\d)\)/g)].flatMap((m) => (DE쌍인가(w, m[1], m[2]) ? (꼴 === '빠짐' ? [] : [{ 쌍: `${m[1]}-${m[2]}`, 고름: '99', 까닭: '엉뚱' }]) : [{ 쌍: `${m[1]}-${m[2]}`, 고름: m[1], 까닭: '단정' }]));
      fs.writeFileSync(w.답, JSON.stringify({ 낱장, 쌍 }));
    }
    return '';
  };
  for (const 꼴 of ['빠짐', '고름99']) {
    const 이름 = `ga2r4-${꼴}`;
    assert.equal(await 맹검.main(인자들(이름), { ...판.손, 아르곤부르기: 눈(꼴) }), 0);
    const 화면 = JSON.parse(fs.readFileSync(path.join(판.손.작업뿌리, 이름, '화면.json'), 'utf8'));
    const 번호 = (f) => 화면.find((h) => h.파일 === path.resolve(f)).번호;
    const 기대 = `${번호(D)}-${번호(E)}`;
    const 결과 = JSON.parse(fs.readFileSync(path.join(판.손.작업뿌리, 이름, '결과.json'), 'utf8'));
    assert.equal(결과.낱장.length, 5, '낱장은 다섯 장 모두 받았다');
    assert.deepEqual(결과.빠진쌍, [기대], `${꼴}: 요청한 쌍의 유효한 답이 없으면 빠진쌍에 적는다`);
    assert.match(fs.readFileSync(path.join(판.손.작업뿌리, 이름, '결과.md'), 'utf8'), new RegExp(`답을 못 받은 쌍 ${기대}`));
    assert.ok(찍힘.some((x) => x.includes(`답을 못 받은 쌍 ${기대}`)), '콘솔 경고');
  }
  // 모든 쌍 답이 오면 빠진쌍이 없다
  assert.equal(await 맹검.main(인자들('ga2r4-온전'), { ...판.손, 아르곤부르기: 견줌아르곤(() => ({ 판정: '그대로 냄', 점수: 8, 이해: '예' })) }), 0);
  assert.equal(JSON.parse(fs.readFileSync(path.join(판.손.작업뿌리, 'ga2r4-온전', '결과.json'), 'utf8')).빠진쌍, undefined);
  // --눈 opus --받기 — 묶음.json의 요청쌍과 받은 답을 댄다
  assert.equal(await 맹검.main([...인자들('ga2r4-o'), '--눈', 'opus'], 판.손), 4);
  const 폴더 = path.join(판.손.작업뿌리, 'ga2r4-o');
  const 묶음 = JSON.parse(fs.readFileSync(path.join(폴더, '묶음.json'), 'utf8'));
  const 화면o = JSON.parse(fs.readFileSync(path.join(폴더, '화면.json'), 'utf8'));
  const 번호o = (f) => 화면o.find((h) => h.파일 === path.resolve(f)).번호;
  const 기대o = `${번호o(D)}-${번호o(E)}`;
  assert.equal(묶음.요청쌍.length, 4);
  assert.ok(묶음.요청쌍.includes(기대o));
  for (const w of 묶음.묶음) {
    const 지시 = fs.readFileSync(path.join(폴더, `지시_${w.꼬리}.md`), 'utf8');
    const 쌍 = [...지시.matchAll(/\((\d\d), (\d\d)\)/g)].filter((m) => [m[1], m[2]].sort().join('-') !== [번호o(D), 번호o(E)].sort().join('-')).map((m) => ({ 쌍: `${m[1]}-${m[2]}`, 고름: m[1], 까닭: '단정' }));
    fs.writeFileSync(path.join(폴더, w.답), JSON.stringify({ 재료: w.꼬리, 낱장: w.번호들.map((n) => ({ 번호: n, 판정: '그대로 냄', 점수: 9, 이해: '예' })), 쌍 }));
  }
  assert.equal(await 맹검.main(['--눈', 'opus', '--받기', 폴더], 판.손), 0);
  const 결과o = JSON.parse(fs.readFileSync(path.join(폴더, '결과_opus.json'), 'utf8'));
  assert.deepEqual(결과o.빠진쌍, [기대o]);
  assert.match(fs.readFileSync(path.join(폴더, '결과_opus.md'), 'utf8'), new RegExp(`답을 못 받은 쌍 ${기대o}`));
});

test('GA7 · GA8(r3) — 01-02-03처럼 번호가 셋인 쌍 답은 버려, 유효한 두 번호 쌍이 없으면 대상이 본보기비교됨: 거짓 · 미비교대상에 든다', async (t) => {
  t.mock.method(console, 'log', () => {});
  assert.equal(맹검.쌍번호풀기('01-02-03'), null);
  assert.equal(맹검.쌍번호풀기('02-02'), null);
  assert.deepEqual(맹검.쌍번호풀기('1-02'), ['01', '02']);
  assert.deepEqual(맹검.답모으기([{ 낱장: [], 쌍: [{ 쌍: '01-02-03', 고름: '01' }, { 쌍: '01-02', 고름: '02' }] }], ['01', '02', '03']).쌍.map((p) => p.쌍), ['01-02']);
  // 쌍마다 세 번호 글로만 답하는 눈
  const 세번호아르곤 = async (작업들) => {
    for (const w of 작업들) {
      const 낱장 = w.이.map((h) => ({ 번호: h.번호, 판정: '그대로 냄', 점수: 8, 이해: '예', 약점: [], 강점: '색' }));
      const 쌍 = [...w.지시.matchAll(/\((\d\d), (\d\d)\)/g)].map((m) => ({ 쌍: `${m[1]}-${m[2]}-${w.번호들.find((n) => n !== m[1] && n !== m[2]) || m[1]}`, 고름: m[1], 까닭: '셋' }));
      fs.writeFileSync(w.답, JSON.stringify({ 낱장, 쌍 }));
    }
    return '';
  };
  const 판 = 시험판(t, 'ga7r3');
  for (const [이름, 대상수, 본보기수] of [['ga7a', 1, 1], ['ga7b', 6, 3]]) {
    const 대상들 = Array.from({ length: 대상수 }, (_, i) => 판.그림(`${이름}_대상${i}.png`, `${이름}-대상-${i}`));
    const 본 = [['만족', '만족'], ['참고', '참고'], ['지적', '지적']].slice(0, 본보기수).map(([k, 내용]) => `${k}=${판.그림(`${이름}_본${k}.png`, `${이름}-${내용}`)}`);
    assert.equal(await 맹검.main([...대상들.map((f) => `${f}::학습 앱의 오늘 화면`), ...화면인자, ...본.flatMap((b) => ['--본보기', b]), '--이름', 이름], { ...판.손, 아르곤부르기: 세번호아르곤 }), 0);
    const 결과 = JSON.parse(fs.readFileSync(path.join(판.손.작업뿌리, 이름, '결과.json'), 'utf8'));
    const 본번호 = new Set(결과.본보기목록.map((b) => b.번호));
    const 대상낱장 = 결과.낱장.filter((x) => !본번호.has(x.번호));
    assert.equal(대상낱장.length, 대상수);
    assert.ok(대상낱장.every((x) => x.본보기비교됨 === false), `${이름}: 세 번호 쌍만으로 견줬다고 보지 않는다`);
    assert.deepEqual([...결과.미비교대상].sort(), 대상낱장.map((x) => x.번호).sort());
    assert.equal(결과.쌍.length, 0, '세 번호 쌍은 모으지 않는다');
  }
});

test('GA4(r3) — --적중시험에 01-02 · 02-03 · 04-05 · 03-05를 주면 한 대화에 못 든 쌍도 쌍 전용 대화로 물어 4/4 · 답없음 0이다', async (t) => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), '맹검적중쌍-')); t.after(() => fs.rmSync(d, { recursive: true, force: true }));
  t.mock.method(console, 'log', () => {});
  const 시험 = path.join(d, '눈가림'); fs.mkdirSync(path.join(시험, '그림'), { recursive: true });
  const 번호들 = ['01', '02', '03', '04', '05'];
  for (const n of 번호들) fs.writeFileSync(path.join(시험, '그림', `화면${n}.jpg`), `그림${n}`);
  const 쌍들 = [['01', '02', '02'], ['02', '03', '02'], ['04', '05', '05'], ['03', '05', '03']].map(([A, B, 채택]) => ({ A, B, 채택 }));
  fs.writeFileSync(path.join(시험, '문제.json'), JSON.stringify({ 낱장: 번호들.map((n) => ({ 번호: n, 무엇: `화면 ${n}` })), 쌍들: 쌍들.map(({ A, B }) => ({ A, B })) }));
  fs.writeFileSync(path.join(시험, '답안.json'), JSON.stringify({ 답안: 번호들.map((n) => ({ 번호: n, 판정: '기각' })), 쌍들 }));
  const 적중파일 = path.join(d, '적중.json'); fs.writeFileSync(적중파일, JSON.stringify({ 시험: {}, 눈: {} }));
  const 물은쌍 = [], 대화 = [];
  const GPT묻기 = async ({ 그림들, 글, 답파일 }) => {
    const 번호 = [...글.matchAll(/^- (\d\d): /gm)].map((m) => m[1]);
    대화.push(그림들.length);
    const 쌍 = [...글.matchAll(/\((\d\d), (\d\d)\)/g)].map((m) => {
      물은쌍.push(`${m[1]}-${m[2]}`);
      const k = 쌍들.find((p) => (p.A === m[1] && p.B === m[2]) || (p.A === m[2] && p.B === m[1]));
      return { 쌍: `${m[1]}-${m[2]}`, 고름: k.채택, 까닭: '맞힘' };
    });
    const 답 = JSON.stringify({ 낱장: 번호.map((n) => ({ 번호: n, 판정: '기각', 점수: 3 })), 쌍 });
    fs.writeFileSync(답파일, 답);
    return { 결과: '받음', 답, 초: 1, 코드: 0 };
  };
  assert.equal(await 맹검.main(['--적중시험', 시험, '--눈', 'gpt', '--이름', '쌍넷'], { 작업뿌리: path.join(d, 'tmp'), 적중파일, GPT묻기 }), 0);
  assert.ok(대화.every((n) => n <= 맹검.한대화), `대화마다 4장 안: ${대화}`);
  assert.deepEqual([...new Set(물은쌍)].sort(), ['01-02', '02-03', '03-05', '04-05']);
  const 결과 = JSON.parse(fs.readFileSync(path.join(d, 'tmp', '쌍넷', '결과.json'), 'utf8'));
  assert.equal(결과.점수.쌍맞음, 4);
  assert.equal(결과.점수.쌍수, 4);
  assert.equal(결과.점수.답없음, 0);
  assert.equal(결과.점수.기각잡음, 5);
});

/* ── GPT 6.2 5차 교차 검수(retro-compare-grade-20261207-r5) 회귀 — GA2 · GA4 ── */

{
  const 원문 = String.raw`ffmpeg 실패: C:\Users\Alice Doe\AppData\Local\Temp\ref.png: Invalid data (\\nas\share\ref.png · C:\Users\bob\a.png)`;
  const 오류뽑기 = () => { throw new Error(원문); };
  const 금지들 = ['Alice', 'Doe', 'bob', 'AppData', String.raw`C:\\Users`, String.raw`C:\Users`, 'nas', 'share', 'ref.png', 'Invalid data'];
  const 고정문구 = /^본보기 창고 자동 조회가 오류로 화면 시안 본보기를 붙이지 못해 본보기와 견주지 않았다\(창고 호출 오류 · 상세 원문은 작업 폴더 결과 참고\)$/;
  const 미저장문구 = /창고 호출 오류 · 원문은 저장소 밖 작업 폴더에서만 저장됨\(이번 실행은 미저장\)\)$/;
  // 시험 자체의 임시 폴더 경로(윈도에서는 C:\Users\…\AppData\…)는 원문과 상관없으니 지우고 본다
  const 씻기 = (글, 뿌리) => [뿌리, JSON.stringify(뿌리).slice(1, -1), 뿌리.split(path.sep).join('/')].reduce((g, x) => g.split(x).join(''), 글);
  const 원문없음 = (글, 뿌리, 뜻) => { const g = 씻기(글, 뿌리); for (const 금지 of 금지들) assert.ok(!g.includes(금지), `${뜻}에 ${금지}가 남았다`); };
  // 판 d 아래에 Git 저장소를 만들고, 작업뿌리는 무시되는 .tmp/미학맹검, --이름은 무시되지 않는 docs/검수진단으로 풀리게 한다
  const 저장소판 = (t, 이름, 무시글) => {
    const 판 = 시험판(t, 이름);
    const 저장소 = path.join(판.d, '저장소');
    fs.mkdirSync(저장소, { recursive: true });
    assert.equal(spawnSync('git', ['init', '-q', 저장소], { encoding: 'utf8' }).status, 0);
    fs.writeFileSync(path.join(저장소, '.gitignore'), 무시글);
    const 작업뿌리 = path.join(저장소, '.tmp', '미학맹검');
    fs.mkdirSync(작업뿌리, { recursive: true });
    return { 판, 저장소, 손: { ...판.손, 작업뿌리, 창고자동: true, 본보기뽑기: 오류뽑기, 아르곤부르기: 견줌아르곤(() => ({ 판정: '그대로 냄', 점수: 8, 이해: '예' })) }, 폴더: path.join(저장소, 'docs', '검수진단') };
  };
  const 돌리기 = async (판, 손) => 맹검.main([`${판.그림('오늘.png', '대상')}::학습 앱의 오늘 화면`, ...화면인자, '--이름', '../../docs/검수진단', '--편', 판.편], 손);
  const 읽기 = (f) => fs.readFileSync(f, 'utf8');

  test('GA2 · GA4(r5) — --이름이 저장소 안 무시되지 않는 docs/검수진단으로 풀리면 게시 기록 · 묶음.json · 결과.json · 결과.md 네 파일 모두 고정 요약만 쓴다', async (t) => {
    t.mock.method(console, 'log', () => {});
    const { 판, 손, 폴더 } = 저장소판(t, 'ga2r5', '.tmp/\n');
    assert.equal(await 돌리기(판, 손), 0);
    const 파일들 = { '게시 기록': path.join(판.편, '게시', 관문.기록이름), '묶음.json': path.join(폴더, '묶음.json'), '결과.json': path.join(폴더, '결과.json'), '결과.md': path.join(폴더, '결과.md') };
    for (const [뜻, f] of Object.entries(파일들)) { assert.ok(fs.existsSync(f), `${뜻}가 있다`); 원문없음(읽기(f), 판.d, 뜻); }
    for (const f of Object.values(파일들)) {
      if (f.endsWith('.json')) assert.match(JSON.parse(읽기(f)).본보기경고, 미저장문구);
      else assert.ok(읽기(f).includes('이번 실행은 미저장'));
      assert.ok(!읽기(f).includes('작업 폴더 결과 참고'));
    }
  });

  test('GA2 · GA4(r5) — 결과.json만 무시되고 결과.md · 묶음.json은 무시되지 않으면 결과.json에만 원문, 나머지는 고정 요약', async (t) => {
    t.mock.method(console, 'log', () => {});
    const { 판, 손, 폴더 } = 저장소판(t, 'ga4r5', '.tmp/\ndocs/검수진단/결과.json\n');
    assert.equal(await 돌리기(판, 손), 0);
    const 결과 = JSON.parse(읽기(path.join(폴더, '결과.json')));
    assert.ok(결과.본보기경고.includes('Invalid data') && 결과.본보기경고.includes('Alice Doe'), '무시되는 결과.json에는 원문 진단이 남는다');
    원문없음(읽기(path.join(폴더, '결과.md')), 판.d, '결과.md');
    원문없음(읽기(path.join(폴더, '묶음.json')), 판.d, '묶음.json');
    assert.match(JSON.parse(읽기(path.join(폴더, '묶음.json'))).본보기경고, 고정문구);
    원문없음(읽기(path.join(판.편, '게시', 관문.기록이름)), 판.d, '게시 기록');
  });

  test('GA2(r6) 결과.md만 원문을 담으면 나머지 파일은 작업 폴더 결과로 안내한다', async (t) => {
    t.mock.method(console, 'log', () => {});
    const { 판, 손, 폴더 } = 저장소판(t, '글만', '.tmp/\ndocs/검수진단/결과.md\n');
    assert.equal(await 돌리기(판, 손), 0);
    assert.match(읽기(path.join(폴더, '결과.md')), /Invalid data/);
    for (const f of [path.join(폴더, '결과.json'), path.join(폴더, '묶음.json'), path.join(판.편, '게시', 관문.기록이름)]) {
      원문없음(읽기(f), 판.d, path.basename(f));
      assert.match(JSON.parse(읽기(f)).본보기경고, 고정문구);
    }
  });

  test('GA2(r6) 묶음만 원문을 담으면 두 결과와 편 기록은 묶음으로 안내한다', async (t) => {
    t.mock.method(console, 'log', () => {});
    const { 판, 손, 폴더 } = 저장소판(t, '묶음만', '.tmp/\ndocs/검수진단/묶음.json\n');
    assert.equal(await 돌리기(판, 손), 0);
    assert.match(JSON.parse(읽기(path.join(폴더, '묶음.json'))).본보기경고, /Invalid data/);
    for (const f of [path.join(폴더, '결과.md'), path.join(폴더, '결과.json'), path.join(판.편, '게시', 관문.기록이름)]) {
      원문없음(읽기(f), 판.d, path.basename(f));
      assert.match(읽기(f), /상세 원문은 작업 폴더 묶음\.json 참고/);
    }
  });

  test('GA2(r6) 원문을 저장하지 못한 Opus 재료를 받아도 공개 요약을 원문으로 세지 않는다', async (t) => {
    t.mock.method(console, 'log', () => {});
    const 판 = 시험판(t, '받기미저장');
    const 손 = { ...판.손, 창고자동: true, 본보기뽑기: 오류뽑기, 검사불러오기: () => ({}) };
    assert.equal(await 맹검.main([판.그림('오늘.png'), ...화면인자, '--눈', 'opus', '--이름', '준비'], 손), 4);
    const 폴더 = path.join(손.작업뿌리, '준비');
    const 묶음 = JSON.parse(읽기(path.join(폴더, '묶음.json')));
    for (const w of 묶음.묶음) {
      const 낱장 = w.번호들.map(번호 => ({ 번호, 판정: '그대로 냄', 점수: 8, 이해: '예' }));
      fs.writeFileSync(path.join(폴더, w.답), JSON.stringify({ 재료: w.꼬리, 낱장, 쌍: [] }));
    }
    assert.equal(await 맹검.main(['--눈', 'opus', '--받기', 폴더], 판.손), 0);
    assert.match(JSON.parse(읽기(path.join(폴더, '결과_opus.json'))).본보기경고, 미저장문구);
    assert.ok(읽기(path.join(폴더, '결과_opus.md')).includes('이번 실행은 미저장'));
  });

  test('GA2 · GA4(r5) — 검사 도구를 못 부르면(던짐) Git 밖 폴더여도 묶음.json · 결과.json · 결과.md에 고정 요약만 쓴다(fail-closed)', async (t) => {
    t.mock.method(console, 'log', () => {});
    const 판 = 시험판(t, 'ga2r5닫힘');
    const 손 = { ...판.손, 창고자동: true, 본보기뽑기: 오류뽑기, 아르곤부르기: 견줌아르곤(() => ({ 판정: '그대로 냄', 점수: 8, 이해: '예' })), 검사불러오기: () => { throw new Error('검사 도구 없음'); } };
    assert.equal(await 맹검.main([`${판.그림('오늘.png', '대상')}::학습 앱의 오늘 화면`, ...화면인자, '--이름', 'x', '--편', 판.편], 손), 0);
    const 폴더 = path.join(판.손.작업뿌리, 'x');
    for (const 이름 of ['묶음.json', '결과.json', '결과.md']) 원문없음(읽기(path.join(폴더, 이름)), 판.d, 이름);
    assert.match(JSON.parse(읽기(path.join(폴더, '결과.json'))).본보기경고, 미저장문구);
    assert.match(판.기록().본보기경고, 미저장문구);
    assert.match(JSON.parse(읽기(path.join(폴더, '묶음.json'))).본보기공개경고, 미저장문구);
    assert.ok(읽기(path.join(폴더, '결과.md')).includes('이번 실행은 미저장'));
    // 함수 단위 — 못 부름 · 함수 없음 · ok 거짓은 모두 거짓, ok 참만 참
    assert.equal(맹검.파일이저장소밖인가(['a'], () => { throw new Error('x'); }), false);
    assert.equal(맹검.파일이저장소밖인가(['a'], () => ({})), false);
    assert.equal(맹검.파일이저장소밖인가(['a'], () => ({ 안올라가는지: () => { throw new Error('x'); } })), false);
    assert.equal(맹검.파일이저장소밖인가(['a'], () => ({ 안올라가는지: () => ({ ok: false }) })), false);
    assert.equal(맹검.파일이저장소밖인가(['a'], () => ({ 안올라가는지: () => ({ ok: true }) })), true);
  });
}

test('--화면영상은 화면 시안의 mp4와 webm을 받으며 광고 영상의 순간 규칙과 분리한다', () => {
  for (const ext of ['MP4', 'webm']) {
    const o = 맹검.인자(['--화면영상', 'screen.' + ext, '--참고', '없음=시험']);
    assert.deepEqual(o.매체, ['화면']);
    assert.deepEqual(o.순간, []);
  }
  for (const args of [['--화면영상'], ['--화면영상', 'a.gif'], ['--화면영상', 'a.mp4', '--영상', 'b.mp4'], ['--매체', '발표물', '--화면영상', 'a.webm']]) {
    assert.throws(() => 맹검.인자(args), /화면영상/);
  }
  assert.throws(() => 맹검.인자(['--화면영상', 'a.mp4']), /참고/);
});

function 시청답(그림들) {
  const 낱장 = 그림들.map(f => ({ 번호: /화면(\d+)\./.exec(path.basename(f))[1], 판정: '그대로 냄', 점수: 8, 이해: '예' }));
  return { 결과: '받음', 초: 1, 답: JSON.stringify({ 낱장, 쌍: [] }) };
}

function 시청길확인(폴더) {
  const 읽기 = f => JSON.parse(fs.readFileSync(path.join(폴더, f), 'utf8'));
  const [w] = 읽기('묶음.json').묶음;
  const 경로 = '구독(Codex · astra-video)';
  assert.equal(읽기(w.답 + '.길.json').경로, 경로);
  assert.equal(읽기('결과_gpt.json').시도[0].경로, 경로);
  assert.ok(읽기('화면.json').every(h => !Object.hasOwn(h, '순간초')));
}

test('GPT 영상 맹검은 각 순간 앞뒤 1.5초만 같은 번호의 띠와 본다. 정지 답과 영상 답은 별개다', async t => {
  t.mock.method(console, 'log', () => {});
  const 판 = 시험판(t, '순간시청');
  const args = ['--눈', 'gpt', '--영상', 판.영상(), '--순간', '0', '--순간', '10', '--순간', '19.75', '--이름', '묶음'];
  const 폴더 = path.join(판.손.작업뿌리, '묶음');
  let 방, 정지수 = 0, 시청수 = 0;
  const 구간 = [];
  const 손 = { ...판.손,
    GPT묻기({ 그림들, 답파일 }) {
      정지수++;
      const r = 시청답(그림들);
      fs.writeFileSync(답파일, r.답);
      return r;
    },
    클립만들기({ 경로, 시작, 길이 }) {
      구간.push([시작, 길이]);
      fs.writeFileSync(경로, '모의 클립');
      return false;
    },
    아스트라영상묻기({ 영상들, 그림들, 글, 오디오필수 }) {
      시청수++;
      방 = path.dirname(영상들[0].경로);
      assert.equal(오디오필수, false);
      assert.deepEqual(그림들.map(f => path.basename(f)), ['화면01.jpg', '화면02.jpg', '화면03.jpg']);
      assert.deepEqual(영상들.map(v => v.이름), ['클립_화면01.mp4', '클립_화면02.mp4', '클립_화면03.mp4']);
      assert.ok(영상들.every(v => fs.existsSync(v.경로) && path.basename(v.경로) === v.이름));
      assert.match(글, /^함께 제공된 클립\(클립_화면01\.mp4.*video_understanding/);
      assert.match(글, /유호님_기준/);
      return 시청답(그림들);
    },
  };
  assert.equal(await 맹검.main([...args, '--정지만'], 손), 0);
  assert.deepEqual([정지수, 시청수], [1, 0]);
  assert.equal(await 맹검.main(args, 손), 0);
  assert.deepEqual([정지수, 시청수], [1, 1]);
  assert.deepEqual(구간, [[0, 1.5], [8.5, 3], [18.25, 1.75]]);
  assert.ok(!fs.existsSync(방));
  시청길확인(폴더);
  // 같은 띠 그림을 유지한 채 영상 바이트만 바꿔도 새로 보아야 한다.
  fs.appendFileSync(args[3], '다른 오디오');
  assert.equal(await 맹검.main(args, 손), 0);
  assert.equal(시청수, 2);
  assert.equal(await 맹검.main(['--눈', 'gpt', 판.그림('still.png'), '--이름', '정지'], 손), 0);
  assert.deepEqual([정지수, 시청수], [2, 2]);
});

test('GPT 클립 추출 중 원본이 바뀌면 전송을 중지하고 임시 폴더를 정리한다', async t => {
  t.mock.method(console, 'log', () => {});
  const 판 = 시험판(t, '클립변경');
  let 방;
  await assert.rejects(맹검.main(['--눈', 'gpt', '--영상', 판.영상(), '--순간', '1', '--순간', '10', '--순간', '18'], {
    ...판.손,
    클립만들기({ 원본, 경로 }) { 방 = path.dirname(경로); fs.appendFileSync(원본, '바뀜'); },
    아스트라영상묻기() { assert.fail('바뀐 영상을 전송했다'); },
  }), /영상이 바뀌었다/);
  assert.ok(방 && !fs.existsSync(방));
});

test('GPT 직시청 중 원본이 바뀌면 답과 경로를 저장하지 않고 중단한다', async t => {
  t.mock.method(console, 'log', () => {});
  const 판 = 시험판(t, '시청중변경'), 원본 = 판.영상();
  const 폴더 = path.join(판.손.작업뿌리, '시청');
  await assert.rejects(맹검.main(['--눈', 'gpt', '--영상', 원본, '--순간', '1', '--순간', '10', '--순간', '18', '--이름', '시청'], {
    ...판.손,
    클립만들기({ 경로 }) { fs.writeFileSync(경로, '모의 클립'); },
    아스트라영상묻기({ 그림들 }) { fs.appendFileSync(원본, '새 렌더'); return 시청답(그림들); },
  }), /영상이 바뀌었다/);
  assert.deepEqual(fs.readdirSync(폴더).filter(f => /^(gpt_답_|결과_gpt)/.test(f)), []);
});

test('GPT 직시청 막힘과 JSON 없는 거절은 시도에 경로를 적고 답 파일을 쓰지 않는다', async t => {
  t.mock.method(console, 'log', () => {});
  const 판 = 시험판(t, '시청막힘');
  for (const 응답 of [{ 결과: '막힘', 꼴: '계정 없음', 첫줄: '소진' }, { 결과: '받음', 답: '볼 수 없습니다' }]) {
    const 폴더 = path.join(판.손.작업뿌리, 응답.결과);
    const code = await 맹검.main(['--눈', 'gpt', '--영상', 판.영상(), '--순간', '1', '--순간', '10', '--순간', '18', '--이름', 응답.결과], {
      ...판.손,
      클립만들기({ 경로 }) { fs.writeFileSync(경로, '모의 클립'); },
      아스트라영상묻기() { return { ...응답, 초: 1 }; },
    });
    assert.equal(code, 2);
    const [시도] = JSON.parse(fs.readFileSync(path.join(폴더, '결과_gpt.json'))).시도;
    assert.equal(시도.경로, '구독(Codex · astra-video)');
    assert.equal(시도.결과, '막힘');
    assert.equal(시도.꼴, 응답.꼴 || '거절');
    assert.deepEqual(fs.readdirSync(폴더).filter(f => f.startsWith('gpt_답_')), []);
  }
});

test('GPT 화면 맹검은 시안과 영상 본보기만 같은 규격의 MP4로 익명화하고 PNG까지 띠로 붙인다', async t => {
  if (['ffmpeg', 'ffprobe'].some(bin => spawnSync(bin, ['-version'], { stdio: 'ignore' }).status !== 0)) return t.skip('ffmpeg와 ffprobe가 필요하다');
  t.mock.method(console, 'log', () => {});
  const 판 = 시험판(t, '익명시청');
  const 폴더 = path.join(판.손.작업뿌리, '혼합');
  const ff = (이름, args) => {
    const 파일 = path.join(판.d, 이름);
    const r = spawnSync('ffmpeg', ['-v', 'error', '-nostdin', ...args, '-metadata', 'title=secret', 파일], { encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
    return 파일;
  };
  const 시안 = ff('secretA.mp4', ['-f', 'lavfi', '-i', 'color=blue:s=960x540:d=1:r=10', '-c:v', 'libx264']);
  const 영상 = ff('secretB.webm', ['-f', 'lavfi', '-i', 'color=red:s=64x96:d=1:r=10', '-f', 'lavfi', '-i', 'sine=d=1', '-c:v', 'libvpx-vp9', '-c:a', 'libopus']);
  const 정지 = ff('secretC.png', ['-f', 'lavfi', '-i', 'color=green:s=64x96', '-frames:v', '1']);
  let 방;
  const 손 = { ...판.손, 아스트라영상묻기({ 영상들, 그림들, 오디오필수, 글 }) {
    방 = path.dirname(영상들[0].경로);
    assert.equal(오디오필수, true, '본보기에서만 소리가 난다');
    assert.doesNotMatch(글, /secret[A-C]|\.webm/);
    const 화면 = JSON.parse(fs.readFileSync(path.join(폴더, '화면.json'), 'utf8'));
    assert.deepEqual(그림들.map(f => path.basename(f)), 화면.map(h => `화면${h.번호}.png`));
    const 대상 = 화면.filter(h => h.원본 !== 정지);
    assert.equal(영상들.length, 2);
    assert.deepEqual(영상들.map(v => v.이름), 대상.map(h => `클립_화면${h.번호}.mp4`));
    for (const [i, v] of 영상들.entries()) {
      const r = spawnSync('ffprobe', ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', v.경로], { encoding: 'utf8' });
      assert.equal(r.status, 0, r.stderr);
      assert.doesNotMatch(r.stdout, /secret/);
      const [화상, 소리] = JSON.parse(r.stdout).streams;
      assert.equal(화상.codec_name, 'h264');
      assert.equal(화상.pix_fmt, 'yuv420p');
      assert.ok([화상.width, 화상.height].every(n => n <= 720 && n % 2 === 0));
      assert.equal(소리?.codec_name, 대상[i].원본 === 영상 ? 'aac' : undefined);
    }
    return 시청답(그림들);
  } };
  assert.equal(await 맹검.main(['--눈', 'gpt', '--화면영상', 시안, '--참고', '없음=시험', '--이름', '혼합',
    '--본보기', '참고=' + 영상, '--본보기', '지적=' + 정지], 손), 0);
  assert.ok(방 && !fs.existsSync(방));
  시청길확인(폴더);

  await assert.rejects(맹검.main(['--눈', 'gpt', '--화면영상', 시안, '--참고', '없음=시험', '--이름', '본보기변경',
    '--본보기', '참고=' + 영상], {
    ...판.손,
    클립만들기({ 경로 }) { fs.writeFileSync(경로, '모의 클립'); },
    아스트라영상묻기({ 그림들 }) { fs.appendFileSync(영상, '바뀐 본보기'); return 시청답(그림들); },
  }), /원본 영상이 바뀌었다/);
  assert.deepEqual(fs.readdirSync(path.join(판.손.작업뿌리, '본보기변경')).filter(f => /^(gpt_답_|결과_gpt)/.test(f)), []);
});

test('화면 영상 맹검은 mp4 시안과 직접 또는 창고의 webm 본보기를 실제 등간격 프레임으로 같은 대화에서 견준다', async (t) => {
  if (['ffmpeg', 'ffprobe'].some(bin => spawnSync(bin, ['-version'], { stdio: 'ignore' }).status !== 0)) return t.skip('ffmpeg와 ffprobe가 필요하다');
  t.mock.method(console, 'log', () => {});
  const 판 = 시험판(t, '화면클립');
  const 창고도구 = require('../tools/관문본보기.js');
  const 창고 = path.join(판.d, '임시창고');
  const ff = (args, input) => {
    const r = spawnSync('ffmpeg', ['-v', 'error', '-nostdin', ...args], { input, windowsHide: true, maxBuffer: 8 * 1024 * 1024 });
    assert.equal(r.status, 0, String(r.stderr));
    return r.stdout;
  };
  const 클립 = (이름, 코덱, 반대) => {
    const 파일 = path.join(판.d, 이름);
    const 프레임 = Array.from({ length: 15 }, (_, i) => Buffer.alloc(32 * 24 * 3, 30 + 12 * (반대 ? 14 - i : i)));
    ff(['-f', 'rawvideo', '-pixel_format', 'rgb24', '-video_size', '32x24', '-framerate', '7', '-i', 'pipe:0', '-c:v', 코덱, '-pix_fmt', 'yuv420p', 파일], Buffer.concat(프레임));
    return 파일;
  };
  const 대상 = 클립('candidate-secret.mp4', 'libx264', false);
  const 참고 = 클립('reference-secret.webm', 'libvpx-vp9', true);
  assert.equal(창고도구.주(['더하기', '--칸', '화면', '--단계', '완성 화면', '--쪽', '좋음', '--참고앱', '--컨셉', '공통', '--출처', '시험클립', '--편', '시험클립편', '--창고', 창고, '--화면영상', 참고]), 0);
  assert.equal(창고도구.화면본보기뽑기({ 칸: '화면', 창고, 판폴더: path.join(판.d, '정지판') }).ok, false);

  const 정지 = path.join(판.d, 'still-secret.png');
  ff(['-i', 참고, '-frames:v', '1', 정지]);
  assert.equal(창고도구.주(['더하기', '--칸', '화면', '--단계', '완성 화면', '--쪽', '나쁨', '--컨셉', '공통', '--출처', '시험캡처', '--편', '시험캡처편', '--창고', 창고, '--그림', 정지]), 0);

  for (const [이름, 인자] of [['직접', ['--본보기', '참고=' + 참고]], ['창고', ['--본보기창고', 창고]]]) {
    const 부름 = [];
    const 손 = { ...판.손, 아르곤부르기: 견줌아르곤(() => ({ 판정: '그대로 냄', 점수: 8, 이해: '예' }), 부름) };
    assert.equal(await 맹검.main(['--화면영상', 대상, '--참고', '없음=시험', '--이름', 이름, ...인자], 손), 0);
    const [[작업]] = 부름;
    assert.equal(작업.이.length, 이름 === '창고' ? 3 : 2);
    assert.match(작업.지시, /\(01, 02\)/);
    for (const 항목 of ['떨림', '멀미', '급격한 전환', '깜빡임']) assert.ok(작업.지시.includes(항목));
    assert.doesNotMatch(작업.지시, /본보기|참고 앱|지적본|만족 사례|secret|\.webm|\.mp4/);
    for (const h of 작업.이) {
      assert.match(path.basename(h.보낸파일), /^화면\d\d\.png$/);
      assert.deepEqual(창고도구.그림크기(h.보낸파일), { 너비: 1568, 높이: 640 });
      const rgb = ff(['-i', h.보낸파일, '-pix_fmt', 'rgb24', '-f', 'rawvideo', 'pipe:1']);
      for (let i = 0; i < 8; i++) {
        const x = (i % 4) * 392 + 196, y = Math.floor(i / 4) * 320 + 160;
        const 기대 = h.본보기 === '지적본' ? 198 : 30 + 24 * (h.본보기 ? 7 - i : i);
        assert.ok(Math.abs(rgb[(1568 * y + x) * 3] - 기대) < 5, 이름 + ' 화면 ' + h.번호 + '의 ' + (i + 1) + '번째 프레임');
      }
    }
    const 결과 = JSON.parse(fs.readFileSync(path.join(손.작업뿌리, 이름, '결과.json'), 'utf8'));
    assert.equal(결과.낱장.length, 1);
    assert.equal(결과.낱장[0].본보기비교됨, true);
    assert.deepEqual(결과.본보기목록.map(x => x.구분).sort(), 이름 === '창고' ? ['지적본', '참고 앱'] : ['참고 앱']);
    assert.equal(await 맹검.main(['--시안확인', path.join(손.작업뿌리, 이름), '--그림', 대상]), 0);
  }
});

test('웹에서 긁은 답의 글자열 안 줄바꿈을 고쳐 판정을 읽는다(12-08 카본 맹검 「답 없음 3」)', () => {
  const { 마지막JSON } = require('../tools/lib/그록호출.js');
  const 답 = 'Gemini의 응답\n\n{"낱장":[{"번호":"01","판정":"기각","점수":5,"약점":["[K58] 카드를 되풀이한다\n."],"강점":"대비가 또렷하다\n."}],"쌍":[{"쌍":"01-02","고름":"01","까닭":"뼈대가 낫다\n."}]}   \n화면01.jpg\n+ 4';
  const j = 마지막JSON(답);
  assert.equal(j.낱장[0].판정, '기각');
  assert.equal(j.낱장[0].점수, 5);
  assert.equal(j.쌍[0].고름, '01');
  assert.match(j.낱장[0].약점[0], /되풀이한다/);
  // 바른 JSON은 그대로, 덩이가 여럿이면 마지막 것
  assert.deepEqual(마지막JSON('{"a":"b"}\n{"c":"d\\ne"}'), { c: 'd\ne' });
  assert.equal(마지막JSON('JSON 없음'), null);
});

test('화면 맹검 자기 지적본 자동 제외 — --편이 없어도 1차 README 폴더와 2차 격자 지문 거리로 자기 지적본을 뺀다', async (t) => {
  if (spawnSync('ffmpeg', ['-version'], { stdio: 'ignore' }).status !== 0) return t.skip('ffmpeg가 필요하다');
  t.mock.method(console, 'log', () => {});
  const 판 = 시험판(t, '자기제외');
  const 창고도구 = require('../tools/관문본보기.js');
  const 창고 = path.join(판.d, '창고');
  const 저장소 = path.join(판.d, '가짜저장소');
  fs.mkdirSync(path.join(저장소, '.git'), { recursive: true });
  fs.writeFileSync(path.join(저장소, 'README.md'), '# root\n');

  const 쓰기png = (파일, 색함수) => {
    const w = 128, h = 128, rgb = Buffer.alloc(w * h * 3);
    for (let y = 0; y < h; y += 1) {
      for (let x = 0; x < w; x += 1) {
        const [r, g, b] = 색함수(x, y);
        const o = (y * w + x) * 3;
        rgb[o] = r; rgb[o + 1] = g; rgb[o + 2] = b;
      }
    }
    fs.mkdirSync(path.dirname(파일), { recursive: true });
    fs.writeFileSync(파일, 창고도구.png글(w, h, rgb));
    return 파일;
  };

  // 1차(README 폴더): 폴더 A의 지적본과 타 화면의 지적본을 창고에 올린다
  const 폴더A = path.join(저장소, 'docs', '디자인', '화면A_시안');
  fs.mkdirSync(폴더A, { recursive: true });
  fs.writeFileSync(path.join(폴더A, 'README.md'), '# A\n');
  const a구판 = 쓰기png(path.join(폴더A, 'shots', 'v1.png'), (x, y) => (y < 24 ? [225, 225, 225] : [35, 35, 35]));
  const a신판 = 쓰기png(path.join(폴더A, 'shots', 'v2.png'), (x, y) => (x < 40 ? [240, 240, 240] : [20, 20, 20]));
  const 타지적 = 쓰기png(path.join(판.d, 'other_bad.png'), (x, y) => (x >= 72 && x < 116 && y >= 72 && y < 116 ? [180, 180, 180] : [14, 14, 14]));
  assert.equal(창고도구.더하기({ 창고, 칸: '화면 시안', 쪽: '나쁨', 단계: '완성 화면', 컨셉: '공통', 출처: '지적A', 그림: a구판 }).번호, 1);
  assert.equal(창고도구.더하기({ 창고, 칸: '화면 시안', 쪽: '나쁨', 단계: '완성 화면', 컨셉: '공통', 출처: '지적타', 편: '타화면편', 그림: 타지적 }).번호, 2);

  // 실제 ffmpeg로 격자 계산이 돌도록 가짜 격자 · 가짜 ffmpeg는 뺀다(본보기뽑기는 실제 창고도구를 감싸서 뽑힌 번호 · 제외 수만 기록)
  const 뽑힌기록 = [];
  const 실손 = {
    작업뿌리: 판.손.작업뿌리,
    적중파일: 판.손.적중파일,
    줄꺼짐: () => null,
    본보기뽑기: (옵션) => {
      const r = 창고도구.화면본보기뽑기(옵션);
      뽑힌기록.push({ 이름: 옵션.소금, 번호: (r.항목 || []).map((x) => x.번호), 제외: r.제외 });
      return r;
    },
    아르곤부르기: 견줌아르곤((h) => (h.본보기 ? { 판정: '기각', 점수: 3 } : { 판정: '그대로 냄', 점수: 8, 이해: '예' })),
  };
  assert.equal(await 맹검.main([`${a신판}::학습 앱의 오늘 화면`, ...화면인자, '--본보기창고', 창고, '--이름', 'self-readme'], 실손), 0);
  const 화면1 = JSON.parse(fs.readFileSync(path.join(판.손.작업뿌리, 'self-readme', '화면.json'), 'utf8'));
  assert.equal(화면1.filter((x) => x.본보기).length, 1);
  assert.deepEqual(뽑힌기록[0].번호, [2], '--편이 없어도 README.md 폴더 기준으로 1번(자기 지적본)을 빼고 2번을 뽑는다');
  assert.equal(뽑힌기록[0].제외.지금편, 1);

  // 2차(.tmp — README 없음 · --편 없음): 비슷한 수정본은 격자 거리로 자기 지적본(3번)을 빼고 2번(타 어두운 화면)을 뽑는다
  const 임시v1 = 쓰기png(path.join(저장소, '.tmp', 'cap', 'v1.png'), (x, y) => (y < 20 ? [230, 230, 230] : x < 70 ? [190, 190, 190] : [28, 28, 28]));
  const 임시v2 = 쓰기png(path.join(저장소, '.tmp', 'cap', 'v2.png'), (x, y) => (y < 20 ? [230, 230, 230] : x < 70 ? [190, 190, 190] : (y > 96 && x > 96 ? [165, 165, 165] : [28, 28, 28])));
  assert.equal(창고도구.더하기({ 창고, 칸: '화면 시안', 쪽: '나쁨', 단계: '완성 화면', 컨셉: '공통', 출처: '지적임시', 편: '임시편3', 그림: 임시v1 }).번호, 3);
  assert.equal(await 맹검.main([`${임시v2}::학습 앱의 오늘 화면`, ...화면인자, '--본보기창고', 창고, '--이름', 'self-grid'], 실손), 0);
  const 화면2 = JSON.parse(fs.readFileSync(path.join(판.손.작업뿌리, 'self-grid', '화면.json'), 'utf8'));
  const 뽑힌번호2 = 뽑힌기록[1].번호;
  assert.ok(화면2.filter((x) => x.본보기).length >= 1);
  assert.ok(뽑힌번호2.length >= 1 && 뽑힌번호2.every((n) => n !== 3), `격자 거리로 자기 지적본(3번)을 빼야 한다: ${JSON.stringify(뽑힌번호2)}`);
  assert.equal(뽑힌기록[1].제외.비슷한화면, 1);
});

test('화면 맹검 대상 스냅샷 · 격자캐시(GA2 · r2 GA5) — 조회 도중 원본이 B로 바뀌어도 A 스냅샷으로 일관 처리돼 B가 대상과 본보기에 동시 진입하거나 A 통과를 물려받지 못한다', async (t) => {
  if (spawnSync('ffmpeg', ['-version'], { stdio: 'ignore' }).status !== 0) return t.skip('ffmpeg가 필요하다');
  t.mock.method(console, 'log', () => {});
  const 판 = 시험판(t, '격자캐시변경');
  const 창고도구 = require('../tools/관문본보기.js');
  const 그림눈 = require('../tools/lib/그림눈.js');
  const 창고 = path.join(판.d, '창고');
  const 편폴더 = path.join(판.d, '편_교체시험');
  fs.mkdirSync(편폴더, { recursive: true });
  const 그림파일 = path.join(편폴더, 'shot.png');
  const 쓰기 = (파일, 색함수) => {
    const w = 96, h = 96, rgb = Buffer.alloc(w * h * 3);
    for (let y = 0; y < h; y += 1) for (let x = 0; x < w; x += 1) {
      const [r, g, b] = 색함수(x, y);
      const o = (y * w + x) * 3;
      rgb[o] = r; rgb[o + 1] = g; rgb[o + 2] = b;
    }
    fs.writeFileSync(파일, 창고도구.png글(w, h, rgb));
  };
  쓰기(그림파일, (x, y) => (y < 20 ? [240, 240, 240] : [25, 25, 25]));
  const 격자A = 그림눈.격자(그림파일);
  const 지문A = 그림눈.파일해시(그림파일);
  const 첫부름 = [];
  const 기본손 = { 작업뿌리: 판.손.작업뿌리, 적중파일: 판.손.적중파일, 줄꺼짐: () => null };
  assert.equal(await 맹검.main([`${그림파일}::학습 앱 첫 화면`, ...화면인자, '--편', 편폴더, '--본보기없음', '1차 시험', '--이름', 'ga2-run1'], {
    ...기본손,
    아르곤부르기: 견줌아르곤(() => ({ 판정: '그대로 냄', 점수: 8, 이해: '예' }), 첫부름),
  }), 0);
  assert.equal(첫부름.length, 1);

  // 다른 편에 등록된 B를 창고에 올린다
  const 백업B = path.join(판.d, 'b_backup.png');
  쓰기(백업B, (x) => (x < 48 ? [20, 20, 20] : [235, 235, 235]));
  const 격자B = 그림눈.격자(백업B);
  const 지문B = 그림눈.파일해시(백업B);
  assert.notEqual(격자A, 격자B);
  assert.equal(창고도구.더하기({ 창고, 칸: '화면 시안', 쪽: '나쁨', 단계: '완성 화면', 컨셉: '공통', 출처: '타편B', 편: '다른편B', 그림: 백업B }).번호, 1);

  // 2차 실행(r2 GA5): 본보기 조회 도중에 같은 경로의 파일을 B로 교체해도 스냅샷이 A를 고정하므로
  // 대상(A)과 본보기(B)의 바이트 · 지문 · 격자가 일관되며, B에 A의 통과가 붙지 않는다
  assert.equal(await 맹검.main([`${그림파일}::학습 앱 첫 화면`, ...화면인자, '--편', 편폴더, '--옛판없음', '교체 시험', '--이름', 'ga2-run2'], {
    ...기본손,
    창고자동: true,
    본보기뽑기: (옵션) => {
      fs.copyFileSync(백업B, 그림파일);
      return 창고도구.화면본보기뽑기({ ...옵션, 창고 });
    },
    아르곤부르기: 견줌아르곤((h) => (h.본보기 ? { 판정: '기각', 점수: 3 } : { 판정: '그대로 냄', 점수: 8, 이해: '예' })),
  }), 0);
  const 화면2 = JSON.parse(fs.readFileSync(path.join(판.손.작업뿌리, 'ga2-run2', '화면.json'), 'utf8'));
  const 대상2 = 화면2.find((x) => !x.본보기);
  assert.equal(대상2.지문, 지문A, '스냅샷 고정으로 대상 사본은 시작 시점의 A 바이트를 유지한다');
  assert.equal(대상2.격자, 격자A);
  // 디스크의 그림파일은 이제 B이므로, --시안확인에 B를 넘기면 기록(A)과 해시 불일치로 통과하지 못한다
  assert.notEqual(await 맹검.main(['--시안확인', 편폴더, '--그림', 그림파일], 기본손), 0, '교체된 B로 A 기록의 --시안확인을 통과할 수 없다');

  // 3차 실행: 이제 B가 디스크에 있는 상태로 맹검하면 창고의 B는 자기 제외되고 A의 통과를 이어받지 않고 B를 새로 검수한다
  const 셋째부름 = [];
  let 셋째제외 = null;
  assert.equal(await 맹검.main([`${그림파일}::학습 앱 첫 화면`, ...화면인자, '--편', 편폴더, '--옛판없음', '교체 후 재검수', '--이름', 'ga2-run3'], {
    ...기본손,
    창고자동: true,
    본보기뽑기: (옵션) => {
      const r = 창고도구.화면본보기뽑기({ ...옵션, 창고 });
      셋째제외 = r.제외;
      return r;
    },
    아르곤부르기: 견줌아르곤(() => ({ 판정: '기각', 점수: 3, 이해: '예' }), 셋째부름),
  }), 1);
  assert.equal(셋째부름.length, 1, 'B는 A의 그대로 냄을 이어받지 않고 새로 검수된다');
  assert.equal(셋째제외.같은그림, 1, '창고에 있던 B는 대상(B)과 같은 그림으로 자동 제외된다');
  const 화면3 = JSON.parse(fs.readFileSync(path.join(판.손.작업뿌리, 'ga2-run3', '화면.json'), 'utf8'));
  assert.equal(화면3[0].지문, 지문B);
  assert.equal(화면3[0].격자, 격자B);

  // r3 GA2: 스냅샷 복사 도중 두 번째 파일이 실패(ENOENT 등)해도 대상스냅-* 임시 폴더가 남지 않는다
  const 스냅실패폴더 = path.join(판.손.작업뿌리, 'ga2-snap-fail');
  const 원래복사 = fs.copyFileSync;
  let 복사횟수 = 0;
  t.mock.method(fs, 'copyFileSync', (src, dest, mode) => {
    if (String(dest).includes('대상스냅-')) {
      복사횟수 += 1;
      if (복사횟수 === 2) { const err = new Error('ENOENT'); err.code = 'ENOENT'; throw err; }
    }
    return 원래복사(src, dest, mode);
  });
  await assert.rejects(() => 맹검.main([`${그림파일}::첫 화면`, `${백업B}::둘째 화면`, ...화면인자, '--본보기없음', '스냅 정리 시험', '--이름', 'ga2-snap-fail'], 기본손), /ENOENT/);
  assert.deepEqual(fs.readdirSync(스냅실패폴더).filter((n) => n.startsWith('대상스냅-')), [], '스냅샷 복사 실패 뒤 대상스냅-* 폴더가 남지 않아야 한다');
});

test('화면 영상 맹검 자기 제외(CA4) — 세로 화면 영상은 원래방향(세로)을 유지하고 8칸 띠 대조로 자기 지적본을 뺀다', async (t) => {
  if (['ffmpeg', 'ffprobe'].some(bin => spawnSync(bin, ['-version'], { stdio: 'ignore' }).status !== 0)) return t.skip('ffmpeg와 ffprobe가 필요하다');
  t.mock.method(console, 'log', () => {});
  const 판 = 시험판(t, '영상자기제외');
  const 창고도구 = require('../tools/관문본보기.js');
  const 창고 = path.join(판.d, '창고');
  const 클립만들기 = (이름, w, h, fn) => {
    const 파일 = path.join(판.d, 이름);
    const 프레임들 = Array.from({ length: 12 }, (_, i) => {
      const b = Buffer.alloc(w * h * 3);
      for (let y = 0; y < h; y += 1) for (let x = 0; x < w; x += 1) {
        const [r, g, bl] = fn(x, y, i, w, h);
        const o = (y * w + x) * 3;
        b[o] = r; b[o + 1] = g; b[o + 2] = bl;
      }
      return b;
    });
    const r = spawnSync('ffmpeg', ['-v', 'error', '-nostdin', '-f', 'rawvideo', '-pixel_format', 'rgb24', '-video_size', `${w}x${h}`, '-framerate', '6', '-i', 'pipe:0', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', 파일], { input: Buffer.concat(프레임들), windowsHide: true });
    assert.equal(r.status, 0, String(r.stderr));
    return 파일;
  };
  const 자기세로 = 클립만들기('self_v.mp4', 24, 32, (x, y, i) => (y < 10 ? [225, 225, 225] : [20 + i * 7, 20 + i * 7, 20 + i * 7]));
  const 타세로 = 클립만들기('other_v.mp4', 24, 32, (x, y, i) => (x >= 14 ? [230 - i * 6, 230 - i * 6, 230 - i * 6] : [18, 18, 18]));
  const 타가로 = 클립만들기('other_h.mp4', 32, 24, (x, y, i) => ((x + y) % 8 < 4 ? [220, 220, 220] : [35 + i * 4, 35 + i * 4, 35 + i * 4]));
  assert.equal(창고도구.더하기({ 창고, 칸: '화면 시안', 쪽: '나쁨', 단계: '완성 화면', 컨셉: '공통', 출처: '자기세로', 편: '클립편1', 화면영상: 자기세로 }).번호, 1);
  assert.equal(창고도구.더하기({ 창고, 칸: '화면 시안', 쪽: '나쁨', 단계: '완성 화면', 컨셉: '공통', 출처: '타세로', 편: '클립편2', 화면영상: 타세로 }).번호, 2);
  assert.equal(창고도구.더하기({ 창고, 칸: '화면 시안', 쪽: '나쁨', 단계: '완성 화면', 컨셉: '공통', 출처: '타가로', 편: '클립편3', 화면영상: 타가로 }).번호, 3);

  let 받은옵션 = null, 받은결과 = null;
  const 손 = {
    작업뿌리: 판.손.작업뿌리, 적중파일: 판.손.적중파일, 줄꺼짐: () => null,
    본보기뽑기: (옵션) => {
      받은옵션 = 옵션;
      받은결과 = 창고도구.화면본보기뽑기(옵션);
      return 받은결과;
    },
    아르곤부르기: 견줌아르곤((h) => (h.본보기 ? { 판정: '기각', 점수: 3 } : { 판정: '그대로 냄', 점수: 8, 이해: '예' })),
  };
  assert.equal(await 맹검.main(['--화면영상', 자기세로, '--참고', '없음=시험', '--본보기창고', 창고, '--이름', 'ca4-video'], 손), 0);
  assert.equal(받은옵션.방향, '세로', '8칸 띠로 바뀐 뒤에도 원래 영상 방향(세로)을 전달해야 한다');
  assert.equal(받은결과.제외.같은그림, 1);
  assert.deepEqual(받은결과.항목.map((x) => x.번호), [2], '자기 세로 클립(1번)은 빼고 같은 세로 방향 타 클립(2번)을 고른다');

  // Fable 5.2 설계 검토 1번: 창고에 낱장(--그림) 지적본만 있어도 --화면영상 맹검이 원본 첫 장 격자(대상격자들)로 자기 낱장 지적본을 제외한다
  const 낱장창고 = path.join(판.d, '낱장창고');
  const 자기첫장 = path.join(판.d, 'self_v_f0.png');
  const 타첫장 = path.join(판.d, 'other_v_f0.png');
  assert.equal(spawnSync('ffmpeg', ['-v', 'error', '-nostdin', '-i', 자기세로, '-frames:v', '1', 자기첫장], { windowsHide: true }).status, 0);
  assert.equal(spawnSync('ffmpeg', ['-v', 'error', '-nostdin', '-i', 타세로, '-frames:v', '1', 타첫장], { windowsHide: true }).status, 0);
  assert.equal(창고도구.더하기({ 창고: 낱장창고, 칸: '화면 시안', 쪽: '나쁨', 단계: '완성 화면', 컨셉: '공통', 출처: '자기낱장', 편: '낱장A', 그림: 자기첫장 }).번호, 1);
  assert.equal(창고도구.더하기({ 창고: 낱장창고, 칸: '화면 시안', 쪽: '나쁨', 단계: '완성 화면', 컨셉: '공통', 출처: '타낱장', 편: '낱장B', 그림: 타첫장 }).번호, 2);
  let 교차결과 = null;
  const 교차손 = {
    작업뿌리: 판.손.작업뿌리, 적중파일: 판.손.적중파일, 줄꺼짐: () => null,
    본보기뽑기: (옵션) => { 교차결과 = 창고도구.화면본보기뽑기(옵션); return 교차결과; },
    아르곤부르기: 견줌아르곤((h) => (h.본보기 ? { 판정: '기각', 점수: 3 } : { 판정: '그대로 냄', 점수: 8, 이해: '예' })),
  };
  assert.equal(await 맹검.main(['--화면영상', 자기세로, '--참고', '없음=시험', '--본보기창고', 낱장창고, '--이름', 'ca4-video-still'], 교차손), 0);
  assert.equal(교차결과.제외.비슷한화면, 1, '화면영상 맹검도 창고의 자기 낱장 지적본(1번)을 제외한다');
  assert.deepEqual(교차결과.항목.map((x) => x.번호), [2]);

  // r4 GA1: 1568×640 MP4라도 첫 장 격자를 대상띠격자들에 섞지 않는다(대상띠격자들에는 8칸 띠 격자만 들어가야 한다)
  const 넓은클립 = path.join(판.d, 'wide_1568x640_clip.mp4');
  const 넓은배열 = Buffer.alloc(1568 * 640 * 3, 40);
  const wRes = spawnSync('ffmpeg', ['-v', 'error', '-nostdin', '-f', 'rawvideo', '-pixel_format', 'rgb24', '-video_size', '1568x640', '-framerate', '6', '-i', 'pipe:0', '-frames:v', '6', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', 넓은클립], { input: Buffer.concat(Array.from({ length: 6 }, () => 넓은배열)), windowsHide: true });
  assert.equal(wRes.status, 0, String(wRes.stderr));
  let 넓은옵션 = null;
  const 넓은손 = {
    작업뿌리: 판.손.작업뿌리, 적중파일: 판.손.적중파일, 줄꺼짐: () => null,
    본보기뽑기: (옵션) => { 넓은옵션 = 옵션; return 창고도구.화면본보기뽑기(옵션); },
    아르곤부르기: 견줌아르곤((h) => (h.본보기 ? { 판정: '기각', 점수: 3 } : { 판정: '그대로 냄', 점수: 8, 이해: '예' })),
  };
  assert.equal(await 맹검.main(['--화면영상', 넓은클립, '--참고', '없음=시험', '--본보기창고', 창고, '--이름', 'r4-ga1-wide-mp4'], 넓은손), 0);
  assert.equal(넓은옵션.대상띠격자들.length, 1, '1568×640 MP4의 첫 장 격자가 대상띠격자들에 중복/오염 추가되지 않아야 한다');
});

test('줄꺼짐(12-19): 해지한 구독이 끝난 계정의 줄은 꺼진 줄처럼 센다 — 켜진 줄이 끝난 줄뿐이면 막힘(날은 SYNK_GEMINI_SUB_NOW)', async (t) => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), '줄꺼짐-'));
  const 앞때 = process.env.SYNK_GEMINI_SUB_NOW;
  t.after(() => {
    fs.rmSync(d, { recursive: true, force: true });
    if (앞때 === undefined) delete process.env.SYNK_GEMINI_SUB_NOW; else process.env.SYNK_GEMINI_SUB_NOW = 앞때;
  });
  const 차례 = path.join(d, '차례.py');
  const 됨 = async () => ({ 됨: true, 까닭: '붙음' });
  const 줄들 = [['a', '77yuhbs'], ['c', '77unmet'], ['f', 'yuhobuilds']].map(([k, 계정]) => ({ 줄: `gemini-${k}`, 키: k, 계정, ego: '' }));
  process.env.SYNK_GEMINI_SUB_NOW = '2027-01-10T00:00:00+09:00';
  assert.equal(await 맹검.줄꺼짐(차례, 됨, 줄들), null, 'a가 켜져 있으면 간다');
  fs.writeFileSync(path.join(d, 'gemini-a.off'), '2027-01-10 00:00:00 시험 · a 끔\n');
  process.env.SYNK_GEMINI_SUB_NOW = '2027-01-03T12:00:00+09:00';
  assert.equal(await 맹검.줄꺼짐(차례, 됨, 줄들), null, '끝나기 전에는 c · f로 간다');
  process.env.SYNK_GEMINI_SUB_NOW = '2027-01-10T00:00:00+09:00';
  const m = await 맹검.줄꺼짐(차례, 됨, 줄들);
  assert.equal(m.꼴, '줄 꺼짐');
  assert.equal(m.첫줄, 'a 줄: 2027-01-10 00:00:00 시험 · a 끔 · c,f 줄: 계정 구독이 끝남(tools/lib/제미나이역할.js 구독끝)');
});
