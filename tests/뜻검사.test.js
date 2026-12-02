'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const 판본글 = require('../tools/lib/판본글.js');

// 지난 기록은 빈 폴더에서 읽게(저장소 기록이 쌓여도 시험이 흔들리지 않게)
const 빈마케팅 = fs.mkdtempSync(path.join(os.tmpdir(), '뜻검사-빈-'));
process.env.SYNK_MARKETING_DIR = 빈마케팅;
const M = require('../tools/뜻검사.js');

function 판본글만들기(방, 덧 = {}) {
  const 편 = path.join(방, 'LAB_시험퀴즈_20261110');
  fs.mkdirSync(path.join(편, '게시'), { recursive: true });
  fs.writeFileSync(path.join(편, '기획.md'), '| 칸 | 내용 |\n|---|---|\n| 재미가 나는 초와 장면 | 배꼽이 빠져 굴러가는 곰 — 글자 그대로 그린 엉뚱함 |\n| **한 문장** | **배꼽이 빠지다는 너무 웃긴다는 뜻이다** |\n');
  const 글 = {
    꼴: '판본글/1', 편: 'LAB_시험퀴즈_20261110', 판본: 'TH', 언어: 'th', 나라: ['TH'], 틀: '퀴즈',
    줄: [
      { id: 'hud', 칸: '진행', 글: 'ทายสำนวน #2', 원문: '관용구 퀴즈 #2', 초: [0, 9] },
      { id: 'ko', 칸: '한국어', 글: '배꼽이 빠지다', 초: [0, 9] },
      { id: 'tag', 칸: '딱지', 글: 'สะดือหลุด?', 원문: '배꼽이 빠진다?', 초: [0.3, 1.8], 장면: '배꼽이 떨어져 굴러가는 곰' },
      { id: 'o1', 칸: '보기', 글: 'ขำท้องแข็ง', 원문: '엄청 웃는다', 초: [2.6, 5] },
      { id: 'o2', 칸: '보기', 글: 'ปวดท้อง', 원문: '배가 아프다', 초: [2.8, 5] },
      { id: 'o3', 칸: '보기', 글: 'กินมากไป', 원문: '너무 많이 먹는다', 초: [3, 5] },
      { id: 'gloss', 칸: '예문', 글: 'ตลกมาก ขำจนท้องแข็งเลย!', 원문: '너무 웃겨서 배꼽 빠지겠어요!', 초: [6, 9] },
      { id: 'say', 칸: '읽기', 글: 'แพกโกบ ปาจีเกซอโย', 초: [7, 9] },
      { id: 'cap', 칸: '게시글', 글: 'คอมเมนต์คะแนน', 원문: '점수 댓글' },
    ],
    퀴즈: [{ 문제: 1, 관용구: '배꼽이 빠지다', 보기: ['o1', 'o2', 'o3'], 정답: 1, 딱지: 'tag' }],
    ...덧,
  };
  const 글파일 = path.join(편, '글_TH.json');
  fs.writeFileSync(글파일, JSON.stringify(글, null, 2));
  fs.writeFileSync(path.join(편, '게시', '준비.json'), JSON.stringify({ 브랜드: 'LAB', 돌림: { 형식: '퀴즈', 판본: { TH: { 언어: 'th', 파일: 'th.mp4', 글: '글_TH.json' } } } }, null, 2));
  return { 편, 글파일 };
}

const 답 = (o) => JSON.stringify({ 요약: '', 풀기: [], 유일: [], 웃음: { 웃김: true, 줄: [], 까닭: '' }, 모름줄: [], 불편: [], 결함: [], ...o });
const 조용히 = (fn) => { const a = console.log, b = console.error; console.log = () => {}; console.error = () => {}; try { return fn(); } finally { console.log = a; console.error = b; } };

test('재료 — 원문 · 한국어 · 게시글은 안 주고 현지어 글을 화면 순서로, 퀴즈 보기는 A · B · C로, 그림은 그 줄 끝에', () => {
  const 방 = fs.mkdtempSync(path.join(os.tmpdir(), '뜻검사-'));
  const { 편, 글파일 } = 판본글만들기(방);
  const 밖 = path.join(방, '밖');
  const 재료 = M.재료만들기(글파일, { 편, 밖, 기록: [] });
  const q = fs.readFileSync(path.join(밖, '질문.md'), 'utf8');
  assert.match(q, /너는 태국 사람이고 태국어로 생각한다/);
  assert.match(q, /สะดือหลุด\?\s+\[그림: 배꼽이 떨어져 굴러가는 곰\]/);
  assert.match(q, /- 문제 1: A\(줄 4\) · B\(줄 5\) · C\(줄 6\)/);
  for (const 숨김 of ['엄청 웃는다', '배꼽이 빠지다', 'แพกโกบ', 'คอมเมนต์คะแนน', '너무 웃겨서']) assert.ok(!q.includes(숨김), `질문에 「${숨김}」가 들었다`);
  assert.match(q, /\[한국어 글 · 소리 — 너는 아직 뜻을 모른다\]/);
  assert.equal(재료.기준.한문장, '배꼽이 빠지다는 너무 웃긴다는 뜻이다');
  assert.equal(재료.지문, 판본글.sha256(글파일));
  assert.equal(재료.퀴즈[0].정답원문, '엄청 웃는다');
  // 새 언어 · 문자 체계 첫 3편 · 새 틀이라 시험관 넷
  assert.equal(재료.시험관넷.넷, true);
  assert.deepEqual(재료.시험관, M.넷시험관);
  assert.ok(재료.딱지경고.some((w) => w.수준 === '확인할 것'));
});

test('재료 — 현지어 줄에 섞인 한국어는 그 한국어 줄과 같은 딱지로 보인다(뜻은 숨기고 같은 글자인 것만), 이야기 틀은 마음이 움직이는 자리도 묻는다', () => {
  const 방 = fs.mkdtempSync(path.join(os.tmpdir(), '뜻검사-'));
  const 줄 = [
    { id: 'ko.1', 칸: '한국어', 글: '먹지 마!', 초: [1.6, 3.7] },
    { id: 'means.1', 칸: '뜻', 글: "Don't eat that!", 원문: '먹지 마!', 초: [1.6, 3.7] },
    { id: 'ko.4', 칸: '한국어', 글: '가지 마…', 초: [10.6, 12.8] },
    { id: 'means.4', 칸: '뜻', 글: "Don't go…", 원문: '가지 마…', 초: [10.6, 12.8] },
    { id: 'ko.6', 칸: '한국어', 글: '먹어.', 초: [15.6, 17.7] },
    { id: 'means.6', 칸: '뜻', 글: 'Eat up.', 원문: '먹어.', 초: [15.6, 17.7] },
    { id: 'endCard', 칸: '상황', 글: 'Blizzard out there?\n가지 마!', 원문: '밖에 눈보라가 쳐? 가지 마!', 초: [18, 20.6] },
    { id: 'ask', 칸: '끝질문', 글: 'Who says 먹지 마 at yours?', 원문: '너희 집에서는 누가 먹지 마라고 해?', 초: [18, 20.6] },
  ];
  const { 편, 글파일 } = 판본글만들기(방, { 판본: 'CA', 언어: 'en', 나라: ['CA'], 틀: '이야기', 줄, 퀴즈: [] });
  const 밖 = path.join(방, '밖');
  M.재료만들기(글파일, { 편, 밖, 기록: [] });
  const q = fs.readFileSync(path.join(밖, '질문.md'), 'utf8');
  assert.match(q, /1\. \(1\.6초\) \[한국어 글 ㉮ · 소리 — 너는 아직 뜻을 모른다\]/, q);
  assert.match(q, /3\. \(10\.6초\) \[한국어 글 ㉯ · 소리 — 너는 아직 뜻을 모른다\]/);
  assert.match(q, /5\. \(15\.6초\) \[한국어 글 · 소리 — 너는 아직 뜻을 모른다\]/, '다른 줄에 안 나오는 한국어는 딱지가 없다');
  assert.match(q, /Blizzard out there\? \/ 〔한국어 글 ㉯〕!/);
  assert.match(q, /Who says 〔한국어 글 ㉮〕 at yours\?/);
  for (const 숨김 of ['먹지 마', '가지 마', '먹어']) assert.ok(!q.includes(숨김), `질문에 「${숨김}」가 들었다`);
  assert.match(q, /딱지가 붙은 것은 앞에 나온 같은 딱지의 한국어 글이/);
  assert.match(q, /마음이 움직이는/);
  // 팻말 「-지 마 =」(기호로 끝남)가 있어도 끝 카드 「먹지 마 = …」는 더 긴 「먹지 마」 딱지로 보이고, 게시글에서 뽑은 「예문」 줄은 화면 줄이 아니라 뺀다
  const 방3 = fs.mkdtempSync(path.join(os.tmpdir(), '뜻검사-'));
  const 줄3 = [
    { id: 'ko.1', 칸: '한국어', 글: '먹지 마!', 초: [1.6, 3.7] },
    { id: 'means.1', 칸: '뜻', 글: "Don't eat that!", 원문: '먹지 마!', 초: [1.6, 3.7] },
    { id: 'ko.rule', 칸: '한국어', 글: '-지 마 =', 초: [7.7, 9.3] },
    { id: 'rule', 칸: '뜻', 글: "don't", 원문: '~하지 마', 초: [7.7, 9.3] },
    { id: 'endCard', 칸: '끝', 글: "먹지 마 = Don't eat that", 원문: '먹지 마 = 그거 먹지 마', 초: [18, 20.6] },
    { id: '게시글.youtube.본문.2', 칸: '예문', 글: 'Last slice of pizza? 먹지 마!', 원문: '마지막 피자 한 조각? 먹지 마!' },
  ];
  const 셋 = 판본글만들기(방3, { 판본: 'US', 언어: 'en', 나라: ['US'], 틀: '이야기', 줄: 줄3, 퀴즈: [] });
  const 밖3 = path.join(방3, '밖');
  M.재료만들기(셋.글파일, { 편: 셋.편, 밖: 밖3, 기록: [] });
  const q3 = fs.readFileSync(path.join(밖3, '질문.md'), 'utf8');
  assert.match(q3, /〔한국어 글 ㉮〕 = Don't eat that/, q3);
  assert.ok(!q3.includes('먹〔'), '끝 카드의 한국어가 쪼개져 보였다');
  assert.ok(!q3.includes('pizza'), '게시글 예문 줄이 화면 줄로 들어갔다');
  // 섞인 한국어가 없으면 예전 그대로(딱지 안내도 없다)
  const 밖2 = path.join(방, '밖2');
  const 둘 = 판본글만들기(fs.mkdtempSync(path.join(os.tmpdir(), '뜻검사-')));
  M.재료만들기(둘.글파일, { 편: 둘.편, 밖: 밖2, 기록: [] });
  const q2 = fs.readFileSync(path.join(밖2, '질문.md'), 'utf8');
  assert.ok(!q2.includes('㉮') && !q2.includes('딱지가 붙은') && !q2.includes('마음이 움직이는'));
});

test('시험관 넷 판단 — 새 언어 · 문자 체계 첫 3편 · 새 틀 · 문화 소재 · 같은 실수 다시', () => {
  const 통과 = (언어, 틀, 시각 = '2026-11-01') => ({ 편: `편${시각}${언어}`, 판본: 'X', 언어, 틀, 결과: '통과', 시각 });
  const 기록 = [통과('th', '퀴즈'), 통과('my', '퀴즈'), 통과('km', '퀴즈')];
  assert.deepEqual(M.넷판단({ 언어: 'th', 틀: '퀴즈', 기록 }), { 넷: false, 까닭: [] });
  assert.match(M.넷판단({ 언어: 'si', 틀: '퀴즈', 기록 }).까닭.join(), /새 언어/);
  assert.match(M.넷판단({ 언어: 'en', 틀: '퀴즈', 기록: [...기록, 통과('en', '퀴즈')] }).까닭.join(), /문자 체계\(라틴\) 첫 3편 — 이 편 앞에 통과한 편 1/);
  // 첫 3편은 판본 기록 수가 아니라 편(원본) 수다(11-11 P2-7): 첫 원본의 라틴 판본이 스무 개 통과했어도 둘째 원본은 「이 편 앞에 1편」이라 시험관 넷
  const 판본들 = (편, 언어들) => 언어들.map((언어, i) => ({ 편, 판본: `K${i}`, 언어, 틀: '이야기', 결과: '통과', 시각: '2026-11-10' }));
  const 첫원본 = 판본들('LAB_첫', ['en', 'en', 'en', 'es', 'es', 'pt-BR', 'ms', 'fil', 'vi', 'uz', 'id']);
  const 둘째 = M.넷판단({ 언어: 'en', 틀: '이야기', 편: 'LAB_둘째', 기록: 첫원본 });
  assert.equal(둘째.넷, true);
  assert.match(둘째.까닭.join(), /문자 체계\(라틴\) 첫 3편 — 이 편 앞에 통과한 편 1/);
  // 그 편 자신의 다른 판본 통과는 「앞에 통과한 편」으로 세지 않는다
  assert.match(M.넷판단({ 언어: 'en', 틀: '이야기', 편: 'LAB_둘째', 기록: [...첫원본, ...판본들('LAB_둘째', ['en', 'es'])] }).까닭.join(), /이 편 앞에 통과한 편 1/);
  // 앞에 세 편이 통과했으면 넷째 편부터 시험관 둘
  const 세편 = [...첫원본, ...판본들('LAB_둘째', ['en']), ...판본들('LAB_셋째', ['es'])];
  assert.deepEqual(M.넷판단({ 언어: 'en', 틀: '이야기', 편: 'LAB_넷째', 기록: 세편 }), { 넷: false, 까닭: [] });
  assert.equal(M.넷판단({ 언어: 'en', 틀: '이야기', 편: 'LAB_셋째', 기록: 세편 }).넷, true, '셋째 편 자신은 아직 첫 3편 안이다');
  assert.match(M.넷판단({ 언어: 'th', 틀: '이야기', 기록 }).까닭.join(), /새 틀/);
  assert.match(M.넷판단({ 언어: 'th', 틀: '퀴즈', 문화소재: true, 기록 }).까닭.join(), /문화 소재/);
  const 다시 = [...기록, { 편: '최근', 판본: 'TH', 언어: 'th', 틀: '퀴즈', 결과: '고칠 것', 다음은넷: true, 시각: '2026-11-09' }];
  assert.match(M.넷판단({ 언어: 'th', 틀: '퀴즈', 기록: 다시 }).까닭.join(), /같은 실수가 다시/);
});

test('재료 — 판본 글 맨 위 「문화소재」(true 또는 까닭 한 줄)가 있으면 시험관 넷 · 받은 때의 셈도 넷, 없으면 앞뒤 그대로 둘(11-13 「사층F」)', () => {
  // 앞에 같은 언어 · 같은 틀 · 같은 문자 체계 편이 셋 통과했고 관용구 딱지 경고도 없는 판 — 문화 소재 말고는 시험관 넷일 까닭이 없다
  const 통과 = (편) => ({ 편, 판본: 'TH', 언어: 'th', 틀: '퀴즈', 결과: '통과', 시각: '2026-11-01T09:00:00+09:00' });
  const 기록 = [통과('LAB_가'), 통과('LAB_나'), 통과('LAB_다')];
  const 퀴즈 = [{ 문제: 1, 보기: ['o1', 'o2', 'o3'], 정답: 1, 딱지: 'tag' }];
  const 둘 = 판본글만들기(fs.mkdtempSync(path.join(os.tmpdir(), '뜻검사-')), { 퀴즈 });
  const r2 = M.재료만들기(둘.글파일, { 편: 둘.편, 밖: path.join(둘.편, '뜻'), 기록 });
  assert.deepEqual(r2.시험관, ['sonnet', 'haiku']);
  assert.deepEqual(r2.시험관넷, { 넷: false, 까닭: [] });
  assert.equal(r2.시험관셈.넷, false);
  for (const 표시 of ['한국의 숫자 4 기피(사 = 죽음)', true]) {
    const 넷 = 판본글만들기(fs.mkdtempSync(path.join(os.tmpdir(), '뜻검사-')), { 퀴즈, 문화소재: 표시 });
    const 밖 = path.join(넷.편, '뜻');
    const r4 = M.재료만들기(넷.글파일, { 편: 넷.편, 밖, 기록 });
    assert.deepEqual(r4.시험관, ['sonnet', 'haiku', 'opus', 'gpt'], String(표시));
    assert.deepEqual(r4.시험관넷.까닭, ['문화 소재(판본 글 「문화소재」)']);
    // 관문(시험관모자람)이 읽는 받은 때의 셈도 넷이다 — 둘로 받은 기록은 돌림에 못 든다
    assert.equal(r4.시험관셈.넷, true);
    assert.deepEqual(판본글.readJson(path.join(밖, '재료.json')).시험관셈.까닭, ['문화 소재(판본 글 「문화소재」)']);
    assert.ok(M.시험관모자람({ 시험관: ['sonnet', 'haiku'], 시험관셈: r4.시험관셈 }, {}), '문화 소재 판을 시험관 둘로 받은 기록은 모자람');
    assert.equal(M.시험관모자람({ 시험관: r4.시험관, 시험관셈: r4.시험관셈 }, {}), null);
  }
});

test('요약 견주기 — 핵심 낱말 묶음을 얼마나 짚었나(0.6 같음 · 0.3 아래 다름)', () => {
  const 재료 = { 기준: { 핵심: [['약속', '바람맞'], ['어렵', '어려'], ['절대', '없을']] }, 퀴즈: [] };
  assert.equal(M.요약견주기('약속한 사람이 안 오고, 별 따기는 아주 어렵고, 해가 서쪽에서 뜨는 건 절대 없는 일이라는 퀴즈', 재료).판정, '같음');
  assert.equal(M.요약견주기('하늘 관용구 퀴즈인데 약속에 바람맞았다는 뜻도 있다', 재료).판정, '모호');
  assert.equal(M.요약견주기('곰이 춤추는 귀여운 영상', 재료).판정, '다름');
  // 핵심이 없으면 퀴즈 정답 원문(진짜 뜻)에서 뽑는다 — 관용구 이름만 댄 요약은 같음이 아니다
  const 퀴즈재료 = { 기준: {}, 퀴즈: [{ 정답원문: '엄청 웃는다', 관용구: '배꼽이 빠지다' }] };
  assert.equal(M.요약견주기('너무 웃겨서 배가 아플 만큼 웃는다는 뜻을 맞히는 퀴즈', 퀴즈재료).판정, '같음');
  assert.equal(M.요약견주기('배꼽 빠지게 웃기다는 뜻이라는 걸 알려 주는 영상', 퀴즈재료).판정, '같음'); // 11-10 실측 sonnet 답
  assert.equal(M.요약견주기('배가 아플 때 먹는 약 이야기', 퀴즈재료).판정, '다름');
  assert.equal(M.요약견주기('배꼽이 빠지다를 알려 주는 영상', 퀴즈재료).판정, '다름');
  assert.equal(M.줄기('약속에'), '약속');
  assert.equal(M.줄기('바람맞았다'), '바람맞았');
  assert.equal(M.줄기('웃다'), '웃다'); // 두 글자 아래로는 떼지 않는다
});

test('답 읽기 — 코드 울타리 · 앞뒤 말이 있어도 JSON 하나를 꺼낸다', () => {
  assert.deepEqual(M.답읽기('여기 답입니다\n```json\n{"요약": "가"}\n```\n끝'), { 요약: '가' });
  assert.deepEqual(M.답읽기('{"요약": "나", "풀기": []}'), { 요약: '나', 풀기: [] });
  assert.throws(() => M.답읽기('JSON 없음'));
});

test('채점 — 정답 오류 · 정답이 하나가 아님 · 화면 결함은 한 시험관이 짚어도 고칠 것, 한국어 줄 「모름」은 세지 않는다, 같이 짚은 줄은 고칠 것', () => {
  const 방 = fs.mkdtempSync(path.join(os.tmpdir(), '뜻검사-'));
  const { 편, 글파일 } = 판본글만들기(방);
  const 밖 = path.join(방, '밖');
  const 재료 = M.재료만들기(글파일, { 편, 밖, 기록: [] });
  재료.시험관 = ['sonnet', 'haiku'];
  fs.writeFileSync(path.join(밖, '재료.json'), JSON.stringify(재료));
  const 요약 = '배꼽이 빠지다는 너무 웃긴다는 뜻을 맞히는 퀴즈';
  fs.writeFileSync(path.join(밖, '답_sonnet.md'), 답({ 요약, 풀기: [{ 문제: 1, 고름: 'B', 까닭: '줄 5' }], 유일: [{ 문제: 1, 또있음: null }], 웃음: { 웃김: true, 줄: [3], 까닭: '글자 그대로' }, 모름줄: [{ 줄: 2, 까닭: '한국어라 모름' }, { 줄: 7, 까닭: '뜻이 흐림' }] }));
  fs.writeFileSync(path.join(밖, '답_haiku.md'), '```json\n' + 답({ 요약, 풀기: [{ 문제: 1, 고름: 'A' }], 유일: [{ 문제: 1, 또있음: 'B', 까닭: '웃다가 배가 아플 수도 있다' }], 웃음: { 웃김: true, 줄: [3], 까닭: '엉뚱' }, 모름줄: [{ 줄: 2, 까닭: '한국어' }, { 줄: 7, 까닭: '어색' }], 결함: [{ 줄: 4, 까닭: '네모 글자' }, { 줄: 8, 까닭: '한국어 소리' }] }) + '\n```');
  const { 채점 } = M.채점하기(밖);
  const 코드 = 채점.찾음.map((f) => `${f.수준}:${f.코드}`);
  assert.equal(채점.결과, '고칠 것');
  assert.ok(코드.includes('고칠 것:정답오류'), 코드.join());
  assert.ok(코드.includes('고칠 것:유일성'));
  assert.ok(코드.includes('고칠 것:화면결함'));
  assert.ok(코드.includes('고칠 것:같이짚음')); // 줄 7(gloss)을 둘 다
  assert.ok(!채점.찾음.some((f) => f.줄 === 'ko'), '한국어 줄 「모름」 · 「결함」은 세지 않는다');
  assert.ok(!채점.찾음.some((f) => f.줄 === 'say'), '읽기 줄 결함은 세지 않는다');
  assert.equal(채점.시험관별.sonnet.요약.판정, '같음');
  assert.equal(채점.시험관별.haiku.웃음.판정, '같음');
  assert.ok(채점.걸린것.includes('정답오류'));
});

test('채점 — 요약 · 웃음은 한 시험관만 다르면 확인할 것, --판정으로 사람이 정하면 그대로', () => {
  const 방 = fs.mkdtempSync(path.join(os.tmpdir(), '뜻검사-'));
  const { 편, 글파일 } = 판본글만들기(방);
  const 밖 = path.join(방, '밖');
  const 재료 = M.재료만들기(글파일, { 편, 밖, 기록: [] });
  재료.시험관 = ['sonnet', 'haiku'];
  재료.딱지경고 = [];
  fs.writeFileSync(path.join(밖, '재료.json'), JSON.stringify(재료));
  const 좋은 = { 요약: '너무 웃겨서 배꼽이 빠지겠다는 뜻을 맞히는 퀴즈', 풀기: [{ 문제: 1, 고름: 'A' }], 유일: [{ 문제: 1, 또있음: null }], 웃음: { 웃김: true, 줄: [3] } };
  fs.writeFileSync(path.join(밖, '답_sonnet.md'), 답(좋은));
  fs.writeFileSync(path.join(밖, '답_haiku.md'), 답({ ...좋은, 요약: '곰 인형 영상', 웃음: { 웃김: false, 까닭: '모르겠다' } }));
  let r = M.채점하기(밖).채점;
  assert.equal(r.결과, '확인할 것');
  assert.ok(r.찾음.some((f) => f.코드 === '요약다름' && f.수준 === '확인할 것'));
  assert.ok(r.찾음.some((f) => f.코드 === '웃음안됨' && f.수준 === '확인할 것'));
  // 사람 판정은 까닭이 있어야 받는다 — 흔적 없이 「다름」이 「같음」으로 바뀌지 않게(11-11 Fable 검수)
  assert.throws(() => M.채점하기(밖, { 사람판정: { haiku: { 요약: '같음', 웃음: '같음' } } }), /haiku\.요약에 까닭이 없다/);
  assert.throws(() => M.채점하기(밖, { 사람판정: { haiku: { 요약: '같음', 요약까닭: '곰 인형이 웃겨서 배꼽이 빠진다는 장면을 줄여 말했다', 웃음: '같음' } } }), /haiku\.웃음에 까닭이 없다/);
  assert.throws(() => M.채점하기(밖, { 사람판정: { haiku: { 요약: '맞음', 요약까닭: 'x' } } }), /같음 · 다름 가운데 하나다/);
  assert.throws(() => M.채점하기(밖, { 사람판정: { haiko: { 요약: '같음', 요약까닭: 'x' } } }), /시험관 「haiko」 답이 없다/);
  const 판정 = { haiku: { 요약: '같음', 요약까닭: '곰 인형이 웃겨서 배꼽이 빠진다는 장면을 줄여 말했다', 웃음: '같음', 웃음까닭: '답 까닭 칸에 반전 자리를 적었다' }, sonnet: { 요약: '같음', 요약까닭: '도구도 같음 — 바꾼 것이 아니다' } };
  r = M.채점하기(밖, { 사람판정: 판정 }).채점;
  assert.equal(r.결과, '통과', JSON.stringify(r.찾음));
  assert.deepEqual(r.사람판정, [
    { 시험관: 'haiku', 칸: '요약', 앞: '다름', 뒤: '같음', 까닭: '곰 인형이 웃겨서 배꼽이 빠진다는 장면을 줄여 말했다' },
    { 시험관: 'haiku', 칸: '웃음', 앞: '안 웃김', 뒤: '같음', 까닭: '답 까닭 칸에 반전 자리를 적었다' },
  ], '도구 판정을 바꾼 것만 남는다(sonnet은 도구도 같음)');
  // --기록이면 준비.json 검수.뜻에도 남는다
  const 판정파일 = path.join(방, '판정.json');
  fs.writeFileSync(판정파일, JSON.stringify(판정));
  재료.편폴더 = 편; 재료.판본 = 'TH';
  fs.writeFileSync(path.join(밖, '재료.json'), JSON.stringify(재료));
  assert.equal(조용히(() => M.main(['채점', 밖, '--판정', 판정파일, '--기록'])), 0);
  const 기록 = JSON.parse(fs.readFileSync(path.join(편, '게시', '준비.json'), 'utf8')).돌림.판본.TH.검수.뜻;
  assert.equal(기록.결과, '통과');
  assert.deepEqual(기록.사람판정.map((x) => `${x.시험관} ${x.칸} ${x.앞}→${x.뒤}`), ['haiku 요약 다름→같음', 'haiku 웃음 안 웃김→같음']);
  assert.ok(기록.사람판정.every((x) => x.까닭));
  // 까닭 없는 판정 파일은 CLI도 거절한다(종료 2 · 기록하지 않는다)
  fs.writeFileSync(판정파일, JSON.stringify({ haiku: { 요약: '같음' } }));
  assert.throws(() => 조용히(() => M.main(['채점', 밖, '--판정', 판정파일, '--기록'])), /까닭이 없다/);
});

test('채점 --기록 — 준비.json 돌림.판본[키].검수.뜻에 판본 글 지문을 적고, 재료 뒤 글이 바뀌면 적지 않는다', () => {
  const 방 = fs.mkdtempSync(path.join(os.tmpdir(), '뜻검사-'));
  const { 편, 글파일 } = 판본글만들기(방);
  const 밖 = path.join(방, '밖');
  조용히(() => M.main(['판본', 편, 'TH', '--밖', 밖]));
  const 재료 = JSON.parse(fs.readFileSync(path.join(밖, '재료.json'), 'utf8'));
  assert.equal(재료.판본, 'TH');
  const 좋은 = { 요약: '배꼽이 빠지다는 너무 웃긴다는 뜻', 풀기: [{ 문제: 1, 고름: 'A' }], 유일: [{ 문제: 1, 또있음: null }], 웃음: { 웃김: true, 줄: [3] } };
  for (const s of 재료.시험관) fs.writeFileSync(path.join(밖, `답_${s}.md`), 답(좋은));
  const code = 조용히(() => M.main(['채점', 밖, '--기록']));
  const prep = JSON.parse(fs.readFileSync(path.join(편, '게시', '준비.json'), 'utf8'));
  const 기록 = prep.돌림.판본.TH.검수.뜻;
  assert.equal(기록.지문, 판본글.sha256(글파일));
  assert.equal(기록.도구, 'tools/뜻검사.js');
  assert.equal(기록.시험관넷, true);
  assert.equal(기록.언어, 'th');
  assert.equal(기록.결과, code === 0 ? '통과' : code === 3 ? '확인할 것' : '고칠 것');
  // 글을 고치면 지문이 달라 기록하지 않는다
  fs.appendFileSync(글파일, '\n');
  assert.equal(조용히(() => M.main(['채점', 밖, '--기록'])), 2);
});

test('채점 --눈확인 — 한 시험관만 짚은 확인할 것은 본 메모와 함께 통과로, 고칠 것 · 모호 · 빠진 답은 못 넘긴다', () => {
  const 방 = fs.mkdtempSync(path.join(os.tmpdir(), '뜻검사-'));
  const { 편, 글파일 } = 판본글만들기(방);
  const 밖 = path.join(방, '밖');
  조용히(() => M.main(['판본', 편, 'TH', '--밖', 밖]));
  const 재료 = JSON.parse(fs.readFileSync(path.join(밖, '재료.json'), 'utf8'));
  재료.딱지경고 = [];
  fs.writeFileSync(path.join(밖, '재료.json'), JSON.stringify(재료));
  const 좋은 = { 요약: '배꼽이 빠지다는 너무 웃긴다는 뜻', 풀기: [{ 문제: 1, 고름: 'A' }], 유일: [{ 문제: 1, 또있음: null }], 웃음: { 웃김: true, 줄: [3] } };
  const 검수 = () => JSON.parse(fs.readFileSync(path.join(편, '게시', '준비.json'), 'utf8')).돌림.판본.TH.검수?.뜻;
  // 시험관 하나가 한 줄을 짚었다 → 확인할 것. 메모 없이는 확인할 것으로, 메모와 함께면 통과로 적는다
  for (const s of 재료.시험관) fs.writeFileSync(path.join(밖, `답_${s}.md`), 답(s === 'haiku' ? { ...좋은, 모름줄: [{ 줄: 1, 까닭: '너무 빨리 지나간다' }] } : 좋은));
  assert.equal(조용히(() => M.main(['채점', 밖, '--기록'])), 3);
  assert.equal(검수().결과, '확인할 것');
  assert.equal(조용히(() => M.main(['채점', 밖, '--기록', '--눈확인', '진행 줄이 빠르다는 지적 하나 — 원본 박자라 그대로 둔다'])), 0);
  assert.equal(검수().결과, '통과');
  assert.equal(검수().눈확인, '진행 줄이 빠르다는 지적 하나 — 원본 박자라 그대로 둔다');
  assert.equal(검수().확인할것, 1);
  assert.equal(JSON.parse(fs.readFileSync(path.join(밖, '채점.json'), 'utf8')).눈확인, '진행 줄이 빠르다는 지적 하나 — 원본 박자라 그대로 둔다');
  // 둘이 같은 줄을 짚으면 고칠 것 — 메모로 못 넘긴다
  for (const s of 재료.시험관) fs.writeFileSync(path.join(밖, `답_${s}.md`), 답({ ...좋은, 모름줄: [{ 줄: 1, 까닭: '모르겠다' }] }));
  assert.equal(조용히(() => M.main(['채점', 밖, '--기록', '--눈확인', '봤다'])), 1);
  assert.equal(검수().결과, '고칠 것');
  // 요약 모호 · 빠진 답은 메모로 못 넘긴다(--판정 · 답 채우기가 먼저) — 새 밖에서(같은 밖에서 답을 바꾸면 앞 채점의 지적을 함께 센다, 11-15)
  const 밖2 = path.join(방, '밖2');
  조용히(() => M.main(['판본', 편, 'TH', '--밖', 밖2]));
  fs.writeFileSync(path.join(밖2, '재료.json'), JSON.stringify({ ...JSON.parse(fs.readFileSync(path.join(밖2, '재료.json'), 'utf8')), 딱지경고: [] }));
  for (const s of 재료.시험관.slice(1)) fs.writeFileSync(path.join(밖2, `답_${s}.md`), 답(좋은));
  assert.equal(조용히(() => M.main(['채점', 밖2, '--기록', '--눈확인', '봤다'])), 3);
  assert.equal(검수().결과, '확인할 것');
});

test('채점 --판정 「줄」 — 둘이 같이 짚은 모름줄을 원본 · 전제로 판정하면 확인할 것으로 내리고(눈확인이 있어야 통과) 판정줄로 남긴다, 불편 · 결함 · 까닭 없는 판정은 못 내린다', () => {
  const 방 = fs.mkdtempSync(path.join(os.tmpdir(), '뜻검사-'));
  const { 편, 글파일 } = 판본글만들기(방);
  const 밖 = path.join(방, '밖');
  조용히(() => M.main(['판본', 편, 'TH', '--밖', 밖]));
  const 재료 = JSON.parse(fs.readFileSync(path.join(밖, '재료.json'), 'utf8'));
  재료.딱지경고 = [];
  fs.writeFileSync(path.join(밖, '재료.json'), JSON.stringify(재료));
  const 좋은 = { 요약: '배꼽이 빠지다는 너무 웃긴다는 뜻', 풀기: [{ 문제: 1, 고름: 'A' }], 유일: [{ 문제: 1, 또있음: null }], 웃음: { 웃김: true, 줄: [3] } };
  const 줄1 = 재료.줄.find((z) => z.번호 === 1).id;
  for (const s of 재료.시험관) fs.writeFileSync(path.join(밖, `답_${s}.md`), 답({ ...좋은, 모름줄: [{ 줄: 1, 까닭: '너무 빨리 지나간다' }] }));
  const 판정 = path.join(방, '판정.json');
  // 까닭이 없거나 갈래가 다르면 그대로 고칠 것
  fs.writeFileSync(판정, JSON.stringify({ 줄: { [줄1]: { 갈래: '원본' } } }));
  assert.equal(M.채점하기(밖, { 사람판정: JSON.parse(fs.readFileSync(판정, 'utf8')) }).채점.결과, '고칠 것');
  fs.writeFileSync(판정, JSON.stringify({ 줄: { [줄1]: { 갈래: '취향', 까닭: '괜찮다' } } }));
  assert.equal(M.채점하기(밖, { 사람판정: JSON.parse(fs.readFileSync(판정, 'utf8')) }).채점.결과, '고칠 것');
  // 원본 판정 → 확인할 것, 눈확인 없이는 통과가 아니다
  fs.writeFileSync(판정, JSON.stringify({ 줄: { [줄1]: { 갈래: '원본', 까닭: '첫 카드 1.6초는 동결된 원본 박자' } } }));
  assert.equal(조용히(() => M.main(['채점', 밖, '--판정', 판정, '--기록'])), 3);
  const 검수 = () => JSON.parse(fs.readFileSync(path.join(편, '게시', '준비.json'), 'utf8')).돌림.판본.TH.검수.뜻;
  assert.equal(검수().결과, '확인할 것');
  assert.deepEqual(검수().판정줄.map((x) => [x.줄, x.갈래, x.짚은수]), [[줄1, '원본', 재료.시험관.length]]);
  assert.equal(조용히(() => M.main(['채점', 밖, '--판정', 판정, '--기록', '--눈확인', '원본 박자 지적 — 그대로 둔다'])), 0);
  assert.equal(검수().결과, '통과');
  assert.ok(검수().판정줄);
  // 불편 · 결함은 판정으로 못 내린다
  for (const s of 재료.시험관) fs.writeFileSync(path.join(밖, `답_${s}.md`), 답({ ...좋은, 불편: [{ 줄: 1, 까닭: '거슬린다' }] }));
  assert.equal(M.채점하기(밖, { 사람판정: JSON.parse(fs.readFileSync(판정, 'utf8')) }).채점.결과, '고칠 것');
  for (const s of 재료.시험관) fs.writeFileSync(path.join(밖, `답_${s}.md`), 답(s === 'haiku' ? { ...좋은, 결함: [{ 줄: 1, 까닭: '네모 글자' }] } : 좋은));
  assert.equal(M.채점하기(밖, { 사람판정: JSON.parse(fs.readFileSync(판정, 'utf8')) }).채점.결과, '고칠 것');
});

test('채점 --판정 「줄」 갈래 「틀」 · 여럿 — 인사 카드 · 끝 카드 박자처럼 판본 틀이 붙이는 장면은 「틀」로, 까닭이 갈래마다 다르면 목록으로 내리고 기록은 「전제 · 틀」 한 글(11-14 「사층F」 고침 다시 검수 P2)', () => {
  const 방 = fs.mkdtempSync(path.join(os.tmpdir(), '뜻검사-'));
  const { 편 } = 판본글만들기(방);
  const 밖 = path.join(방, '밖');
  조용히(() => M.main(['판본', 편, 'TH', '--밖', 밖]));
  const 재료 = JSON.parse(fs.readFileSync(path.join(밖, '재료.json'), 'utf8'));
  재료.딱지경고 = [];
  fs.writeFileSync(path.join(밖, '재료.json'), JSON.stringify(재료));
  const 좋은 = { 요약: '배꼽이 빠지다는 너무 웃긴다는 뜻', 풀기: [{ 문제: 1, 고름: 'A' }], 유일: [{ 문제: 1, 또있음: null }], 웃음: { 웃김: true, 줄: [3] } };
  const 줄1 = 재료.줄.find((z) => z.번호 === 1).id;
  for (const s of 재료.시험관) fs.writeFileSync(path.join(밖, `답_${s}.md`), 답({ ...좋은, 모름줄: [{ 줄: 1, 까닭: '1초 남짓이라 못 읽었다' }] }));
  const 채점 = (갈래) => M.채점하기(밖, { 사람판정: { 줄: { [줄1]: { 갈래, 까닭: '인사 카드 길이는 판본 틀 · 인사 카드 정본이 정한다' } } } }).채점;
  // 셋째 갈래 「틀」 — 확인할 것으로 내리고 판정줄 · 찾음에 그대로 남는다
  const 틀 = 채점('틀');
  assert.equal(틀.결과, '확인할 것');
  assert.deepEqual(틀.판정줄.map((x) => [x.줄, x.갈래]), [[줄1, '틀']]);
  assert.equal(틀.찾음.find((f) => f.줄 === 줄1).판정, '틀');
  // 갈래 하나는 앞과 같은 글로 남는다(옛 판정 파일 · 기록 그대로)
  assert.deepEqual(채점('원본').판정줄.map((x) => x.갈래), ['원본']);
  assert.deepEqual(채점(['원본']).판정줄.map((x) => x.갈래), ['원본']);
  // 여럿 — 적은 차례대로 「 · 」로 이은 한 글
  const 여럿 = 채점(['전제', '틀']);
  assert.equal(여럿.결과, '확인할 것');
  assert.deepEqual(여럿.판정줄.map((x) => x.갈래), ['전제 · 틀']);
  assert.match(여럿.찾음.find((f) => f.줄 === 줄1).말, /판정 「전제 · 틀」/);
  // 빈 목록 · 겹침 · 셋 밖의 갈래가 하나라도 섞이면 · 글이 아니면 내리지 않는다(고칠 것 그대로)
  for (const 나쁜 of [[], ['틀', '틀'], ['전제', '취향'], [1], '전제 · 틀', null, { 갈래: '틀' }]) {
    const c = 채점(나쁜);
    assert.equal(c.결과, '고칠 것', JSON.stringify(나쁜));
    assert.equal(c.판정줄, undefined, JSON.stringify(나쁜));
  }
  // 기록도 같은 글 — 눈확인을 거쳐 통과
  const 판정 = path.join(방, '판정.json');
  fs.writeFileSync(판정, JSON.stringify({ 줄: { [줄1]: { 갈래: ['전제', '틀'], 까닭: '한글을 못 읽음 + 인사 카드 길이' } } }));
  assert.equal(조용히(() => M.main(['채점', 밖, '--판정', 판정, '--기록', '--눈확인', '틀 · 전제 지적 — 판본 글로 못 고친다'])), 0);
  const 검수 = JSON.parse(fs.readFileSync(path.join(편, '게시', '준비.json'), 'utf8')).돌림.판본.TH.검수.뜻;
  assert.equal(검수.결과, '통과');
  assert.deepEqual(검수.판정줄.map((x) => [x.줄, x.갈래, x.짚은수]), [[줄1, '전제 · 틀', 재료.시험관.length]]);
});

test('재료 — 글에 줄 바꿈이 있으면 「 / 」가 줄 바꿈 자리라고 알린다(빗금을 화면 결함으로 짚지 않게)', () => {
  const 방 = fs.mkdtempSync(path.join(os.tmpdir(), '뜻검사-'));
  const 줄 = [
    { id: 'hook', 칸: '머리', 글: '“Huwag!” ang lagi\nniyang sabi…', 원문: '「하지 마!」가 늘 그의 말이었다…', 초: [0, 1.6] },
    { id: 'ko.1', 칸: '한국어', 글: '먹지 마!', 초: [1.6, 3.7] },
    { id: 'means.1', 칸: '뜻', 글: 'Huwag mong kainin!', 원문: '먹지 마!', 초: [1.6, 3.7] },
  ];
  const { 편, 글파일 } = 판본글만들기(방, { 판본: 'PH', 언어: 'fil', 나라: ['PH'], 틀: '이야기', 줄, 퀴즈: [] });
  const 밖 = path.join(방, '밖');
  M.재료만들기(글파일, { 편, 밖, 기록: [] });
  const q = fs.readFileSync(path.join(밖, '질문.md'), 'utf8');
  assert.match(q, /ang lagi \/ niyang sabi/);
  assert.match(q, /「 \/ 」는 화면에서 줄이 바뀌는 자리다/);
  const 둘 = 판본글만들기(fs.mkdtempSync(path.join(os.tmpdir(), '뜻검사-')));
  M.재료만들기(둘.글파일, { 편: 둘.편, 밖: path.join(방, '밖2'), 기록: [] });
  assert.ok(!fs.readFileSync(path.join(방, '밖2', '질문.md'), 'utf8').includes('줄이 바뀌는 자리'));
});

test('재료 — 인사가 붙은 판본은 장면 설명 속 때(N초에 · 부터 · ~)도 인사 길이만큼 밀고, 같은 글이 다시 뜨는 줄에는 되풀이 표시를 단다(11-15)', () => {
  const 방 = fs.mkdtempSync(path.join(os.tmpdir(), '뜻검사-'));
  const 줄 = [
    { id: 'hello', 칸: '진행', 글: 'Oppa,', 원문: '오빠', 초: [0, 1.2] },
    { id: 'means.1a', 칸: '뜻', 글: 'Girls call their big bro this', 원문: '여자는 손위 남자 형제를 이렇게 불러요', 초: [9.95, 11.4], 장면: '여동생 말풍선이 바뀐다. 0.6초 뒤 반짝 소리' },
    { id: 'reveal', 칸: '진행', 글: 'Same big bro, two names!', 원문: '같은 형, 이름은 둘!', 초: [11.4, 13.1] },
    { id: 'ko.hyeong', 칸: '한국어', 글: '형!', 초: [11.4, 14.9], 장면: '남동생이 형에게 안긴다 — 11.9초에 위 띠가 바뀌고 22.35초~끝까지 이름표' },
    { id: 'means.1', 칸: '뜻', 글: 'Girls call their big bro this', 원문: '여자는 손위 남자 형제를 이렇게 불러요', 초: [14.9, 17.1] },
  ];
  const { 편, 글파일 } = 판본글만들기(방, { 판본: 'AU', 언어: 'en', 나라: ['AU'], 틀: '이야기', 인사: { 초: 1.2 }, 줄, 퀴즈: [] });
  M.재료만들기(글파일, { 편, 밖: path.join(방, '밖'), 기록: [] });
  const q = fs.readFileSync(path.join(방, '밖', '질문.md'), 'utf8');
  assert.match(q, /13\.1초에 위 띠가 바뀌고 23\.55초~끝까지 이름표/);
  assert.match(q, /0\.6초 뒤 반짝 소리/);
  assert.match(q, /5\. \(14\.9초\) Girls call their big bro this \(앞 2줄과 같은 글이 다시 뜬다\)/);
  assert.ok(!/2\. \(9\.95초\) Girls call their big bro this \(앞/.test(q));
  assert.match(q, /「같은 말이 두 번」 결함으로 적지 않는다/);
  // 인사가 없고 되풀이가 없는 판본은 장면 초 · 표시를 건드리지 않는다
  const 둘 = 판본글만들기(fs.mkdtempSync(path.join(os.tmpdir(), '뜻검사-')), { 판본: 'AU', 언어: 'en', 나라: ['AU'], 틀: '이야기', 줄: 줄.slice(2, 4), 퀴즈: [] });
  M.재료만들기(둘.글파일, { 편: 둘.편, 밖: path.join(방, '밖2'), 기록: [] });
  const q2 = fs.readFileSync(path.join(방, '밖2', '질문.md'), 'utf8');
  assert.match(q2, /11\.9초에 위 띠가 바뀌고 22\.35초~끝까지/);
  assert.ok(!q2.includes('같은 글이 다시 뜬다'));
});

test('재료 — 노래 틀: 「…」로 끝나는 다리 글은 일부러 끊은 말이라고 알리고, 손뼉 · 말하기 줄이 없는 노래만 판은 웃음 물음에 손뼉을 넣지 않는다(11-14)', () => {
  const 방 = fs.mkdtempSync(path.join(os.tmpdir(), '뜻검사-'));
  const 노래줄 = (차례) => [
    { id: 'bridge', 칸: '머리', 글: 'Tummy rumbling? Koreans just say…', 원문: '배에서 꼬르륵 소리? 한국 사람은 그냥 이렇게 말해…', 초: [0, 4] },
    { id: 'ko.1', 칸: '한국어', 글: '배', 초: [4, 11] },
    { id: 'mean', 칸: '뜻', 글: 'I’m hungry!', 원문: '배고파!', 초: [5, 11], 대조: '웃음' },
    ...(차례 ? [{ id: 'clap', 칸: '진행', 글: 'Clap on the beat!', 원문: '박자에 맞춰 손뼉!', 대조: '웃음', 초: [11, 13] }] : []),
  ];
  const 만들기 = (차례, 이름) => {
    const { 편, 글파일 } = 판본글만들기(fs.mkdtempSync(path.join(os.tmpdir(), '뜻검사-')), { 판본: 'AU', 언어: 'en', 나라: ['AU'], 틀: '노래', 줄: 노래줄(차례), 퀴즈: [] });
    M.재료만들기(글파일, { 편, 밖: path.join(방, 이름), 기록: [] });
    return fs.readFileSync(path.join(방, 이름, '질문.md'), 'utf8');
  };
  const 노래만 = 만들기(false, '노래만');
  assert.match(노래만, /「…」로 끝나는 줄은 다음에 나오는 노래 낱말\(한국어 줄\)로 이어지게 일부러 끊은 말이다/);
  assert.match(노래만, /소리 내어 따라 부르거나 따라 말하고 싶은/);
  assert.ok(!노래만.includes('손뼉'));
  assert.match(만들기(true, '손뼉'), /손뼉을 치거나 소리 내어 따라 말하고 싶은/);
  const 이야기 = 판본글만들기(fs.mkdtempSync(path.join(os.tmpdir(), '뜻검사-')), { 판본: 'AU', 언어: 'en', 나라: ['AU'], 틀: '이야기', 줄: 노래줄(false), 퀴즈: [] });
  M.재료만들기(이야기.글파일, { 편: 이야기.편, 밖: path.join(방, '이야기'), 기록: [] });
  assert.ok(!fs.readFileSync(path.join(방, '이야기', '질문.md'), 'utf8').includes('일부러 끊은 말'));
});

test('시험관 수 관문은 기록에 얼린 「시험관셈」(받은 때의 셈)만 읽는다 — 앞 편 기록이 다시 적히는 사이 뒤 편의 정당한 시험관 둘 통과가 뒤집히지 않는다(P1-시1)', () => {
  const 둘 = ['sonnet', 'haiku'];
  const 통과줄 = (편, 시각, 결과 = '통과') => ({ 편, 판본: 'MX', 언어: 'es', 틀: '이야기', 결과, 시각 });
  // 넷째 편(LAB_라)의 파라과이판 — 받을 때 앞에 통과한 라틴 편이 셋이라 시험관 둘이 맞았다(시험관셈.넷 false)
  const 얼린 = { 결과: '통과', 시험관: 둘, 시각: '2026-11-20T10:00:00+09:00', 언어: 'es', 틀: '이야기', 시험관셈: { 넷: false, 까닭: [], 센때: '2026-11-20T09:50:00+09:00' } };
  const 앞셋 = [통과줄('LAB_가', '2026-11-10T10:00:00+09:00'), 통과줄('LAB_나', '2026-11-11T10:00:00+09:00'), 통과줄('LAB_다', '2026-11-12T10:00:00+09:00')];
  assert.equal(M.시험관모자람(얼린, { 편: 'LAB_라', 판본: 'PY', 기록: 앞셋 }), null);
  // 앞 편(LAB_다)을 다시 받는 중 — 첫 걸음 --기록이 「확인할 것」으로 적혔다: 지금 기록으로 되짚으면 앞에 통과한 편이 둘이지만 얼린 셈은 그대로다
  const 받는중 = [앞셋[0], 앞셋[1], 통과줄('LAB_다', '2026-11-21T10:00:00+09:00', '확인할 것')];
  assert.equal(M.시험관모자람(얼린, { 편: 'LAB_라', 판본: 'PY', 기록: 받는중 }), null, '앞 편이 다시 받는 중이어도 뒤집히지 않는다');
  // 두 걸음 끝 — 앞 편이 통과로 다시 적혔지만 처음통과가 다시 받은 때다(뒤 기록보다 나중): 그래도 그대로다
  const 두걸음 = [앞셋[0], 앞셋[1], { ...통과줄('LAB_다', '2026-11-21T10:10:00+09:00'), 처음통과: '2026-11-21T10:10:00+09:00' }];
  assert.equal(M.시험관모자람(얼린, { 편: 'LAB_라', 판본: 'PY', 기록: 두걸음 }), null);
  // 앞 편 폴더를 치워도 그대로다
  assert.equal(M.시험관모자람(얼린, { 편: 'LAB_라', 판본: 'PY', 기록: [앞셋[0], 앞셋[1]] }), null);
  // 거꾸로 — 받을 때 넷이어야 했던 기록(시험관셈.넷 true)은 뒤에 다른 편이 더 통과해도 넉넉해지지 않고, 얼린 까닭을 보인다
  const 모자란 = { ...얼린, 시험관셈: { 넷: true, 까닭: ['문자 체계(라틴) 첫 3편 — 이 편 앞에 통과한 편 1'], 센때: '2026-11-20T09:50:00+09:00' } };
  const lack = M.시험관모자람(모자란, { 편: 'LAB_라', 판본: 'PY', 기록: [...앞셋, 통과줄('LAB_마', '2026-11-13T10:00:00+09:00')] });
  assert.deepEqual([lack.수, lack.까닭.join(' ')], [2, '문자 체계(라틴) 첫 3편 — 이 편 앞에 통과한 편 1']);
  // 넷이 답한 기록은 셈이 무엇이든 묻지 않는다 · 시험관셈이 없는 옛 기록은 전처럼 지금 기록으로 되짚는다
  assert.equal(M.시험관모자람({ ...모자란, 시험관: ['sonnet', 'haiku', 'opus', 'gpt'] }, { 편: 'LAB_라', 판본: 'PY', 기록: [] }), null);
  const { 시험관셈: _셈, ...옛 } = 얼린;
  assert.match(M.시험관모자람(옛, { 편: 'LAB_라', 판본: 'PY', 기록: 받는중 }).까닭.join(' '), /이 편 앞에 통과한 편 2/);
});

test('받은 때의 셈 — 시험지를 만든 때까지 통과해 있던 다른 편으로 센다: 채점 --기록이 「시험관셈」으로 적는다(P1-시1)', () => {
  const 통과줄 = (편, 시각, 덧 = {}) => ({ 편, 판본: 'MX', 언어: 'es', 틀: '이야기', 결과: '통과', 시각, ...덧 });
  const 재료 = { 편: 'LAB_라', 판본: 'PY', 언어: 'es', 틀: '이야기', 시각: '2026-11-20T09:50:00+09:00', 딱지경고: [], 시험관넷: { 넷: false, 까닭: [] } };
  const 앞셋 = [통과줄('LAB_가', '2026-11-10T10:00:00+09:00'), 통과줄('LAB_나', '2026-11-11T10:00:00+09:00'), 통과줄('LAB_다', '2026-11-12T10:00:00+09:00')];
  assert.deepEqual(M.받은때셈(재료, { 기록: 앞셋 }), { 넷: false, 까닭: [], 센때: 재료.시각 });
  // 시험지를 만든 뒤에 통과한 편은 세지 않는다 — 시험관 둘의 옛 답을 뒤에 다시 적어도 넉넉해지지 않는다
  const 뒤에통과 = [앞셋[0], 앞셋[1], 통과줄('LAB_다', '2026-11-21T10:00:00+09:00')];
  const 셈 = M.받은때셈(재료, { 기록: 뒤에통과 });
  assert.equal(셈.넷, true);
  assert.match(셈.까닭.join(' '), /이 편 앞에 통과한 편 2/);
  // 처음통과를 이어받은 기록은 먼저 통과한 편이다 · 자기 기록은 세지 않는다 · 재료가 적어 둔 문화 소재는 그대로 넷이다
  assert.equal(M.받은때셈(재료, { 기록: [앞셋[0], 앞셋[1], 통과줄('LAB_다', '2026-11-21T10:00:00+09:00', { 처음통과: '2026-11-12T10:00:00+09:00' })] }).넷, false);
  assert.equal(M.받은때셈(재료, { 기록: [...앞셋.slice(0, 2), { ...통과줄('LAB_라', '2026-11-01T10:00:00+09:00'), 판본: 'PY' }] }).넷, true, '자기 기록은 앞 편이 아니다');
  assert.equal(M.받은때셈({ ...재료, 시험관넷: { 넷: true, 까닭: ['문화 소재(판본 글 「문화소재」)'] } }, { 기록: 앞셋 }).넷, true);
});

test('채점 --기록 — 뜻 기록에 받은 때의 셈(시험관셈)을 얼려 적는다(P1-시1)', () => {
  const 방 = fs.mkdtempSync(path.join(os.tmpdir(), '뜻검사-셈-'));
  const 앞 = process.env.SYNK_MARKETING_DIR;
  process.env.SYNK_MARKETING_DIR = path.join(방, '빈마당'); // 다른 편 기록이 하나도 없는 마당 — 이 저장소의 실제 기록에 기대지 않는다
  try {
    const { 편 } = 판본글만들기(방);
    const 밖 = path.join(방, '밖');
    조용히(() => M.main(['판본', 편, 'TH', '--밖', 밖]));
    const 재료 = JSON.parse(fs.readFileSync(path.join(밖, '재료.json'), 'utf8'));
    const 좋은 = { 요약: '배꼽이 빠지다는 너무 웃긴다는 뜻', 풀기: [{ 문제: 1, 고름: 'A' }], 유일: [{ 문제: 1, 또있음: null }], 웃음: { 웃김: true, 줄: [3] } };
    for (const s of 재료.시험관) fs.writeFileSync(path.join(밖, `답_${s}.md`), 답(좋은));
    조용히(() => M.main(['채점', 밖, '--기록']));
    const 기록 = JSON.parse(fs.readFileSync(path.join(편, '게시', '준비.json'), 'utf8')).돌림.판본.TH.검수.뜻;
    assert.equal(기록.시험관셈.넷, true);
    assert.match(기록.시험관셈.까닭.join(' '), /새 언어/);
    assert.equal(기록.시험관셈.센때, 재료.시각);
  } finally {
    if (앞 === undefined) delete process.env.SYNK_MARKETING_DIR; else process.env.SYNK_MARKETING_DIR = 앞;
    fs.rmSync(방, { recursive: true, force: true });
  }
});

test('받은 때의 셈은 재료를 만든 때 한 번 세어 재료에 적고 채점 --기록은 옮겨 적기만 한다 — 재료를 만든 뒤 이웃 편이 두 걸음으로 다시 받아져도 뒤집히지 않는다(다시 검수 3 P1-셈1)', () => {
  const 방 = fs.mkdtempSync(path.join(os.tmpdir(), '뜻검사-셈재료-'));
  const 앞 = process.env.SYNK_MARKETING_DIR;
  const 마당 = path.join(방, '마당');
  process.env.SYNK_MARKETING_DIR = 마당;
  try {
    // 이웃 세 편 — 같은 언어 · 같은 틀로 이미 통과(문자 체계 첫 3편이 찼다)
    const 이웃준비 = (name) => path.join(마당, name, '게시', '준비.json');
    const 이웃쓰기 = (name, 뜻) => {
      fs.mkdirSync(path.dirname(이웃준비(name)), { recursive: true });
      fs.writeFileSync(이웃준비(name), JSON.stringify({ 브랜드: 'LAB', 돌림: { 형식: '퀴즈', 판본: { TH: { 언어: 'th', 검수: { 뜻 } } } } }));
    };
    const 통과뜻 = (시각, 덧 = {}) => ({ 결과: '통과', 언어: 'th', 틀: '퀴즈', 시각, 시험관: ['sonnet', 'haiku', 'opus', 'gpt'], ...덧 });
    이웃쓰기('LAB_이웃가', 통과뜻('2026-11-01T10:00:00+09:00'));
    이웃쓰기('LAB_이웃나', 통과뜻('2026-11-02T10:00:00+09:00'));
    이웃쓰기('LAB_이웃다', 통과뜻('2026-11-03T10:00:00+09:00'));
    const { 편 } = 판본글만들기(방);
    const 밖 = path.join(방, '밖');
    조용히(() => M.main(['판본', 편, 'TH', '--밖', 밖]));
    const 재료파일 = path.join(밖, '재료.json');
    const 재료 = JSON.parse(fs.readFileSync(재료파일, 'utf8'));
    const 좋은 = { 요약: '배꼽이 빠지다는 너무 웃긴다는 뜻', 풀기: [{ 문제: 1, 고름: 'A' }], 유일: [{ 문제: 1, 또있음: null }], 웃음: { 웃김: true, 줄: [3] } };
    for (const s of 재료.시험관) fs.writeFileSync(path.join(밖, `답_${s}.md`), 답(좋은));
    // 재료를 만든 뒤 — 이웃 「다」가 두 걸음으로 다시 받아졌다(확인할 것 → 눈확인 통과: 처음통과가 새 시각이 된다)
    const 나중 = '2099-01-01T10:10:00+09:00';
    이웃쓰기('LAB_이웃다', 통과뜻(나중, { 처음통과: 나중 }));
    const 첫3편 = (셈) => 셈.까닭.some((x) => /첫 3편/.test(x));
    assert.equal(첫3편(M.받은때셈(재료)), true, '지금의 이웃 기록으로 다시 세면 「앞에 통과한 편」이 둘로 준다');
    const 뜻기록 = () => JSON.parse(fs.readFileSync(path.join(편, '게시', '준비.json'), 'utf8')).돌림.판본.TH.검수.뜻;
    조용히(() => M.main(['채점', 밖, '--기록']));
    // 고치기 전: 채점할 때의 이웃 기록으로 다시 세어 「첫 3편 — 이 편 앞에 통과한 편 2」가 얼었다
    assert.equal(첫3편(뜻기록().시험관셈), false, '채점은 재료를 만든 때의 셈을 옮겨 적는다');
    assert.deepEqual(뜻기록().시험관셈, 재료.시험관셈);
    assert.equal(재료.시험관셈.센때, 재료.시각);
    // 같은 재료로 다시 적어도 같다(--눈확인 두 걸음 · 다시 채점)
    조용히(() => M.main(['채점', 밖, '--기록']));
    assert.deepEqual(뜻기록().시험관셈, 재료.시험관셈);
    // 셈 칸이 없는 옛 재료 — 같은 재료로 앞서 적은 기록(센때 = 재료 시각)이 있으면 그 값을 물려받는다
    const { 시험관셈: _셈, ...옛재료 } = 재료;
    fs.writeFileSync(재료파일, JSON.stringify(옛재료, null, 2));
    조용히(() => M.main(['채점', 밖, '--기록']));
    assert.deepEqual(뜻기록().시험관셈, 재료.시험관셈, '앞 기록의 셈을 물려받는다');
    // 물려받을 기록도 없으면 전처럼 지금 기록으로 센다(옛 재료의 동작 그대로)
    const 준비파일 = path.join(편, '게시', '준비.json');
    const p = JSON.parse(fs.readFileSync(준비파일, 'utf8'));
    delete p.돌림.판본.TH.검수.뜻;
    fs.writeFileSync(준비파일, JSON.stringify(p, null, 2));
    조용히(() => M.main(['채점', 밖, '--기록']));
    assert.equal(첫3편(뜻기록().시험관셈), true);
  } finally {
    if (앞 === undefined) delete process.env.SYNK_MARKETING_DIR; else process.env.SYNK_MARKETING_DIR = 앞;
    fs.rmSync(방, { recursive: true, force: true });
  }
});

// 11-15 Fable 5.2 판본 회차 · 「미안」 농담 인사 검수 — 인사 카드 한 줄 · 같은 시험지 앞 회차
const 인사판 = (방, 덧 = {}) => 판본글만들기(방, {
  판본: 'AU', 언어: 'en', 나라: ['AU'], 틀: '이야기', 인사: { 초: 1.2 }, 퀴즈: [],
  줄: [
    { id: 'hello', 칸: '진행', 글: 'Sorry,', 원문: '미안', 초: [0, 1.2], 장면: '인사 장면 — 몽글이 캥거루 주머니 속' },
    { id: 'hello.name', 칸: '한국어', 글: '호주!', 초: [0, 1.2] },
    { id: 'hello.read', 칸: '읽기', 글: 'ho-ju', 초: [0, 1.2] },
    { id: 'hello.vo', 칸: '한국어', 글: '쏘리, 호주!', 초: [0, 1.2] },
    { id: 'scene', 칸: '머리', 글: 'I bumped into my boss.', 원문: '사장님과 부딪쳤다', 초: [1.2, 3] },
    { id: 'ko.1', 칸: '한국어', 글: '미안.', 초: [3, 4] },
    { id: 'end', 칸: '끝질문', 글: 'Who do you say sorry to?', 원문: '누구에게 사과해?', 초: [4, 6] },
  ],
  ...덧,
});

test('재료 — 인사 카드는 한 줄로(인사말 / 〔이 나라 이름〕+끝 부호 / 읽는 법), 묶인 줄은 같은 번호 · 그 줄 지적은 hello로 센다(11-15)', () => {
  const 방 = fs.mkdtempSync(path.join(os.tmpdir(), '뜻검사-'));
  const { 편, 글파일 } = 인사판(방);
  const 밖 = path.join(방, '밖');
  const 재료 = M.재료만들기(글파일, { 편, 밖, 기록: [] });
  const q = fs.readFileSync(path.join(밖, '질문.md'), 'utf8');
  assert.match(q, /\n1\. \(0초\) Sorry, \/ 〔한국어 글: 이 나라 이름〕! \/ ho-ju {3}\[인사 카드: 이 줄들이 그림 한 장에 함께 뜬다 — 〔한국어 글〕은 이 나라 이름을 한글로 쓴 것이고 그 아래가 읽는 법이다\. 목소리가 이 인사를 한국어 소리로 읽는다\] {3}\[그림: 인사 장면/);
  assert.match(q, /\n2\. \(1\.2초\) I bumped into my boss\./);
  assert.match(q, /\n3\. \(3초\) \[한국어 글/);
  assert.ok(!/\n5\./.test(q), '인사 넷이 한 줄이라 줄은 넷');
  assert.match(q, /\[인사 카드: …\] · 〔한국어 글: 이 나라 이름〕/);
  assert.match(q, /「 \/ 」는 화면에서 줄이 바뀌는 자리다/);
  assert.deepEqual(재료.줄.filter((z) => z.번호 === 1).map((z) => `${z.id}${z.묶음 ? '*' : ''}`), ['hello', 'hello.name*', 'hello.read*', 'hello.vo*']);
  fs.writeFileSync(path.join(밖, '답_sonnet.md'), 답({ 요약: '사과', 결함: [{ 줄: 1, 까닭: '여는 느낌표만 있다' }] }));
  fs.writeFileSync(path.join(밖, '답_haiku.md'), 답({ 요약: '사과', 모름줄: [{ 줄: 1, 까닭: '왜 나라에 사과하나' }] }));
  const { 채점 } = M.채점하기(밖);
  assert.ok(채점.찾음.some((x) => x.코드 === '화면결함' && x.줄 === 'hello'), JSON.stringify(채점.찾음));
  assert.ok(채점.찾음.some((x) => x.코드 === '같이짚음' && x.줄 === 'hello'), '묶인 줄은 진행 줄이라 모름줄도 센다');
  // hello.name이 없는 판(인사말만)은 예전처럼 그 줄만 보인다
  const 둘 = fs.mkdtempSync(path.join(os.tmpdir(), '뜻검사-'));
  const 하나 = 인사판(둘, { 줄: [{ id: 'hello', 칸: '진행', 글: 'Hi!', 원문: '안녕', 초: [0, 1.2] }, { id: 'scene', 칸: '머리', 글: 'Boss', 원문: '사장', 초: [1.2, 3] }] });
  M.재료만들기(하나.글파일, { 편: 하나.편, 밖: path.join(둘, '밖'), 기록: [] });
  const q2 = fs.readFileSync(path.join(둘, '밖', '질문.md'), 'utf8');
  assert.match(q2, /\n1\. \(0초\) Hi!\n/);
  assert.ok(!q2.includes('[인사 카드'));
});

test('재료를 같은 밖에 다시 만들면 앞 회차를 앞회차/<n>/로 옮기고, 같은 시험지면 채점이 앞 회차 지적을 함께 센다 — 같은 시험관은 한 명으로(11-15)', () => {
  const 방 = fs.mkdtempSync(path.join(os.tmpdir(), '뜻검사-'));
  const { 편, 글파일 } = 인사판(방);
  const 밖 = path.join(방, '밖');
  M.재료만들기(글파일, { 편, 밖, 기록: [] });
  fs.writeFileSync(path.join(밖, '답_sonnet.md'), 답({ 요약: '사과', 불편: [{ 줄: 4, 까닭: '흔한 고정관념' }], 모름줄: [{ 줄: 4, 까닭: '누구에게?' }] }));
  fs.writeFileSync(path.join(밖, '답_haiku.md'), 답({ 요약: '사과', 모름줄: [{ 줄: 2, 까닭: '누가 부딪쳤나' }] }));
  M.채점하기(밖);
  // 2회차 — 시험지 글자 그대로
  const 재료2 = M.재료만들기(글파일, { 편, 밖, 기록: [] });
  assert.deepEqual({ 번호: 재료2.앞회차.번호, 같은시험지: 재료2.앞회차.같은시험지, 시험관: 재료2.앞회차.시험관 }, { 번호: 1, 같은시험지: true, 시험관: ['haiku', 'sonnet'] });
  for (const x of ['질문.md', '재료.json', '답_sonnet.md', '답_haiku.md', '채점.json']) assert.ok(fs.existsSync(path.join(밖, '앞회차', '1', x)), x);
  assert.ok(!fs.existsSync(path.join(밖, '답_sonnet.md')));
  fs.writeFileSync(path.join(밖, '답_sonnet.md'), 답({ 요약: '사과', 모름줄: [{ 줄: 2, 까닭: '또 모름' }, { 줄: 4, 까닭: '여전히 누구에게?' }] }));
  fs.writeFileSync(path.join(밖, '답_haiku.md'), 답({ 요약: '사과' }));
  const { 채점 } = M.채점하기(밖);
  const 불편 = 채점.찾음.find((x) => x.코드 === '불편');
  assert.ok(불편 && 불편.수준 === '확인할 것' && /앞 회차 1\(같은 시험지/.test(불편.말), JSON.stringify(채점.찾음));
  const 같이 = 채점.찾음.find((x) => x.코드 === '같이짚음' && x.줄 === 'scene');
  assert.ok(같이 && 같이.수준 === '고칠 것', '앞 회차 haiku와 이번 sonnet — 다른 시험관 둘');
  const 한명 = 채점.찾음.find((x) => x.줄 === 'end' && x.코드 === '같이짚음');
  assert.ok(한명 && 한명.수준 === '확인할 것' && /여전히 누구에게/.test(한명.말) && /누구에게\?/.test(한명.말), '같은 sonnet이 두 회차에 짚은 줄은 한 명 — 글은 이어 붙인다');
  assert.deepEqual(채점.앞회차.센회차, [1]);
  assert.equal(채점.앞회차.센지적, 3);
  // 3회차 — 시험지가 바뀌면(글을 고침) 앞 회차 지적은 세지 않는다
  const 글 = JSON.parse(fs.readFileSync(글파일, 'utf8'));
  글.줄[4].글 = 'I crashed into my boss.';
  fs.writeFileSync(글파일, JSON.stringify(글, null, 2));
  const 재료3 = M.재료만들기(글파일, { 편, 밖, 기록: [] });
  assert.equal(재료3.앞회차.번호, 2);
  assert.equal(재료3.앞회차.같은시험지, false);
  fs.writeFileSync(path.join(밖, '답_sonnet.md'), 답({ 요약: '사과' }));
  fs.writeFileSync(path.join(밖, '답_haiku.md'), 답({ 요약: '사과' }));
  const 셋 = M.채점하기(밖).채점;
  assert.ok(!셋.찾음.some((x) => ['불편', '같이짚음'].includes(x.코드)), JSON.stringify(셋.찾음));
});

test('앞 회차 — 같은 시험지의 앞 결함은 한 명이어도 고칠 것, 답 없이 다시 만든 재료는 옮기지 않고, Q1 → Q2 → Q1로 되돌려도 첫 회차를 센다(11-15)', () => {
  const 방 = fs.mkdtempSync(path.join(os.tmpdir(), '뜻검사-'));
  const { 편, 글파일 } = 인사판(방);
  const 밖 = path.join(방, '밖');
  const 원래 = fs.readFileSync(글파일, 'utf8');
  M.재료만들기(글파일, { 편, 밖, 기록: [] }); // Q1
  fs.writeFileSync(path.join(밖, '답_haiku.md'), 답({ 요약: '사과', 결함: [{ 줄: 2, 까닭: '같은 말이 두 번' }], 모름줄: [{ 줄: 3, 까닭: '한국어 줄' }] }));
  const 재료b = M.재료만들기(글파일, { 편, 밖, 기록: [] }); // 답을 받기 전에 시험지만 다시 만든다 — 그 재료는 옮기지 않는다
  assert.equal(재료b.앞회차.번호, 1);
  const 재료c = M.재료만들기(글파일, { 편, 밖, 기록: [] });
  assert.equal(재료c.앞회차, undefined, '답 없는 재료는 옮기지 않는다');
  assert.ok(!fs.existsSync(path.join(밖, '앞회차', '2')));
  // Q2로 한 바퀴
  const 글 = JSON.parse(원래);
  글.줄[4].글 = 'I crashed into my boss.';
  fs.writeFileSync(글파일, JSON.stringify(글, null, 2));
  M.재료만들기(글파일, { 편, 밖, 기록: [] });
  fs.writeFileSync(path.join(밖, '답_haiku.md'), 답({ 요약: '사과' }));
  fs.writeFileSync(path.join(밖, '답_sonnet.md'), 답({ 요약: '사과' }));
  M.채점하기(밖);
  // Q1로 되돌림
  fs.writeFileSync(글파일, 원래);
  const 재료d = M.재료만들기(글파일, { 편, 밖, 기록: [] });
  assert.equal(재료d.앞회차.번호, 2);
  assert.equal(재료d.앞회차.같은시험지, false);
  fs.writeFileSync(path.join(밖, '답_haiku.md'), 답({ 요약: '사과' }));
  fs.writeFileSync(path.join(밖, '답_sonnet.md'), 답({ 요약: '사과' }));
  const { 채점 } = M.채점하기(밖);
  const 결함 = 채점.찾음.find((x) => x.코드 === '화면결함');
  assert.ok(결함 && 결함.수준 === '고칠 것' && 결함.앞회차 === 1 && 결함.줄 === 'scene', JSON.stringify(채점.찾음));
  assert.ok(!채점.찾음.some((x) => x.줄 === 'ko.1'), '앞 회차의 한국어 줄 모름은 세지 않는다');
  assert.equal(채점.결과, '고칠 것');
  assert.deepEqual(M.앞회차답(밖, JSON.parse(fs.readFileSync(path.join(밖, '재료.json'), 'utf8'))).map((x) => `${x.회차}:${x.칸}:${x.줄}`), ['1:결함:scene']);
});

test('답넣기 — 옆에 같은 질문.md가 있는 이 사본 재료의 답만, 재료보다 늦게 쓴 것만 넣는다 · 못 읽는 답 · 이상한 이름은 넣지 않는다(11-15)', () => {
  const 방 = fs.mkdtempSync(path.join(os.tmpdir(), '뜻검사-'));
  const { 편, 글파일 } = 인사판(방);
  const 밖 = path.join(방, '밖');
  M.재료만들기(글파일, { 편, 밖, 기록: [] });
  const 시험방 = (누구) => { const d = path.join(방, '시험관', 누구); fs.mkdirSync(d, { recursive: true }); fs.copyFileSync(path.join(밖, '질문.md'), path.join(d, '질문.md')); return path.join(d, '답.md'); };
  const 받은곳 = 시험방('sonnet');
  fs.writeFileSync(받은곳, '앞말\n\`\`\`json\n' + 답({ 요약: '사과' }) + '\n\`\`\`');
  assert.equal(조용히(() => M.main(['답넣기', 밖, 'sonnet', 받은곳])), 0);
  assert.equal(fs.readFileSync(path.join(밖, '답_sonnet.md'), 'utf8'), fs.readFileSync(받은곳, 'utf8'));
  const 깨진 = 시험방('haiku');
  fs.writeFileSync(깨진, '답이 없다');
  assert.equal(조용히(() => M.main(['답넣기', 밖, 'haiku', 깨진])), 2);
  assert.ok(!fs.existsSync(path.join(밖, '답_haiku.md')));
  assert.equal(조용히(() => M.main(['답넣기', 밖, '../밖', 받은곳])), 2);
  assert.equal(조용히(() => M.main(['답넣기', path.join(방, '없는밖'), 'sonnet', 받은곳])), 2);
  // 옆에 질문.md가 없거나 다른 시험지면 받지 않는다(다른 판본 · 앞 회차의 답 — 셋째 검수 P2-1)
  const 맨답 = path.join(방, '맨답.md');
  fs.writeFileSync(맨답, 답({ 요약: '사과' }));
  assert.equal(조용히(() => M.main(['답넣기', 밖, 'haiku', 맨답])), 2);
  const 남의 = path.join(방, '남의', 'haiku');
  fs.mkdirSync(남의, { recursive: true });
  fs.writeFileSync(path.join(남의, '질문.md'), '다른 판본의 시험지');
  fs.writeFileSync(path.join(남의, '답.md'), 답({ 요약: '다른 판본' }));
  assert.equal(조용히(() => M.main(['답넣기', 밖, 'haiku', path.join(남의, '답.md')])), 2);
  // 재료보다 먼저 쓴 답은 받지 않는다(다시 검수 P1)
  const 옛답 = 시험방('opus');
  fs.writeFileSync(옛답, 답({ 요약: '앞 회차' }));
  const 한시간전 = new Date(Date.now() - 3600 * 1000);
  fs.utimesSync(옛답, 한시간전, 한시간전);
  assert.equal(조용히(() => M.main(['답넣기', 밖, 'opus', 옛답])), 2);
  assert.ok(!fs.existsSync(path.join(밖, '답_opus.md')));
  // 다른 사본이 만든 재료에는 넣지 않는다(다시 검수 P2) · 대소문자만 다른 같은 사본은 같은 곳이다(다시 검수 P3)
  const 재료 = JSON.parse(fs.readFileSync(path.join(밖, '재료.json'), 'utf8'));
  fs.writeFileSync(path.join(밖, '재료.json'), JSON.stringify({ ...재료, 만든곳: fs.mkdtempSync(path.join(os.tmpdir(), '뜻검사-남사본-')) }));
  const 새답 = 시험방('gpt');
  fs.writeFileSync(새답, 답({ 요약: '사과' }));
  assert.equal(조용히(() => M.main(['답넣기', 밖, 'gpt', 새답])), 2);
  fs.writeFileSync(path.join(밖, '재료.json'), JSON.stringify({ ...재료, 만든곳: process.platform === 'win32' ? 재료.만든곳.toLowerCase() : 재료.만든곳 }));
  assert.equal(조용히(() => M.main(['답넣기', 밖, 'gpt', 새답])), 0);
});

test('채점답 — 채점한 뒤 같은 시험관의 답이 바뀌면(codex -o를 다시 · 답넣기로 덮음) 다음 채점이 앞 채점을 앞회차로 옮기고 그 지적을 함께 센다(11-15 셋째 검수 P2-2)', () => {
  const 방 = fs.mkdtempSync(path.join(os.tmpdir(), '뜻검사-'));
  const { 편, 글파일 } = 인사판(방);
  const 밖 = path.join(방, '밖');
  M.재료만들기(글파일, { 편, 밖, 기록: [] });
  fs.writeFileSync(path.join(밖, '답_gpt.md'), 답({ 요약: '사과', 결함: [{ 줄: 2, 까닭: '네모 글자' }] }));
  fs.writeFileSync(path.join(밖, '답_sonnet.md'), '깨진 답');
  const 첫 = M.채점하기(밖).채점;
  assert.equal(첫.결과, '고칠 것');
  assert.deepEqual(fs.readdirSync(path.join(밖, '채점답')), ['답_gpt.md'], '못 읽은 답은 채점에 안 들어가 남기지 않는다');
  // 같은 답으로 다시 채점(눈확인 · 판정을 더할 때)은 옮기지 않는다
  M.채점하기(밖);
  assert.ok(!fs.existsSync(path.join(밖, '앞회차')));
  // 못 읽은 답을 고쳐 넣는 것도 옮기지 않는다
  fs.writeFileSync(path.join(밖, '답_sonnet.md'), 답({ 요약: '사과' }));
  M.채점하기(밖);
  assert.ok(!fs.existsSync(path.join(밖, '앞회차')));
  // gpt 답을 깨끗한 답으로 덮으면 — 앞 채점이 앞회차/1로 가고 그 결함을 함께 센다
  fs.writeFileSync(path.join(밖, '답_gpt.md'), 답({ 요약: '사과' }));
  const 둘 = M.채점하기(밖).채점;
  assert.equal(둘.앞회차.옮긴채점, 1);
  for (const x of ['답_gpt.md', '답_sonnet.md', '채점.json', '질문.md', '재료.json']) assert.ok(fs.existsSync(path.join(밖, '앞회차', '1', x)), x);
  assert.match(fs.readFileSync(path.join(밖, '앞회차', '1', '답_gpt.md'), 'utf8'), /네모 글자/);
  assert.equal(둘.결과, '고칠 것');
  assert.ok(둘.찾음.some((x) => x.코드 === '화면결함' && x.앞회차 === 1));
  // 채점에 들어간 답을 지워도 같다
  fs.rmSync(path.join(밖, '답_sonnet.md'));
  const 셋 = M.채점하기(밖).채점;
  assert.equal(셋.앞회차.옮긴채점, 2);
  // 채점답이 지금 답과 다른 채로 재료를 다시 만들면 그 채점을 먼저 한 회차로 남긴다
  M.채점하기(밖);
  fs.writeFileSync(path.join(밖, '답_gpt.md'), 답({ 요약: '또 바꿈' }));
  M.재료만들기(글파일, { 편, 밖, 기록: [] });
  const 번호들 = fs.readdirSync(path.join(밖, '앞회차')).sort();
  assert.deepEqual(번호들, ['1', '2', '3', '4']);
  assert.match(fs.readFileSync(path.join(밖, '앞회차', '4', '답_gpt.md'), 'utf8'), /또 바꿈/);
  assert.ok(!fs.existsSync(path.join(밖, '채점답')));
});

test('채점 --눈확인 · --판정 까닭에 절대 경로가 있으면 받지 않는다 — 준비.json은 공개 저장소에 올라간다(11-15 다시 검수 P3)', () => {
  const 방 = fs.mkdtempSync(path.join(os.tmpdir(), '뜻검사-'));
  const { 편, 글파일 } = 인사판(방);
  const 밖 = path.join(방, '밖');
  M.재료만들기(글파일, { 편, 밖, 기록: [] });
  fs.writeFileSync(path.join(밖, '답_sonnet.md'), 답({ 요약: '사과', 모름줄: [{ 줄: 2, 까닭: '흐림' }] }));
  fs.writeFileSync(path.join(밖, '답_haiku.md'), 답({ 요약: '사과' }));
  assert.equal(조용히(() => M.main(['채점', 밖, '--눈확인', 'C:\\Users\\누구\\프레임.png를 열어 봤다'])), 2);
  const 판정 = path.join(방, '판정.json');
  fs.writeFileSync(판정, JSON.stringify({ 줄: { scene: { 갈래: '원본', 까닭: 'D:/사본/그림을 봤다' } } }));
  assert.equal(조용히(() => M.main(['채점', 밖, '--판정', 판정])), 2);
  assert.notEqual(조용히(() => M.main(['채점', 밖, '--눈확인', '2초 프레임에서 본 것 — 원본 박자, https://example.com/a 참고'])), 2);
  assert.equal(조용히(() => M.main(['채점', 밖, '--눈확인', '/c/Users/누구/프레임에서 봤다'])), 2);
  fs.writeFileSync(판정, JSON.stringify({ 줄: { scene: { 갈래: '원본', 까닭: '보기 "B:" 뒤가 맞다는 원본 박자' } } }));
  assert.notEqual(조용히(() => M.main(['채점', 밖, '--판정', 판정])), 2);
});

test('다른 사본 — 다른 사본이 만들고 아직 채점하지 않은 12시간 안의 재료는 덮지 않고, 다른 사본의 재료로는 이 저장소에 같은 판본 글이 없으면 기록하지 않는다(11-15 P1-2)', () => {
  const 방 = fs.mkdtempSync(path.join(os.tmpdir(), '뜻검사-'));
  const { 편, 글파일 } = 인사판(방);
  const 밖 = path.join(방, '밖');
  const 재료 = M.재료만들기(글파일, { 편, 밖, 기록: [] });
  const 남 = fs.mkdtempSync(path.join(os.tmpdir(), '뜻검사-남사본-'));
  fs.writeFileSync(path.join(밖, '재료.json'), JSON.stringify({ ...재료, 만든곳: 남 }));
  assert.throws(() => M.재료만들기(글파일, { 편, 밖, 기록: [] }), /다른 사본\(.+\)이 .+ 아직 답을 다 받지 않았다/);
  // 한 번 채점했어도(GPT 답 대기) 답이 다 있지 않으면 잠근다(다시 검수 P2)
  fs.writeFileSync(path.join(밖, '답_sonnet.md'), 답({ 요약: '사과' }));
  fs.writeFileSync(path.join(밖, '채점.json'), '{}');
  assert.throws(() => M.재료만들기(글파일, { 편, 밖, 기록: [] }), /아직 답을 다 받지 않았다/);
  for (const 누구 of 재료.시험관) fs.writeFileSync(path.join(밖, `답_${누구}.md`), 답({ 요약: '사과' }));
  assert.doesNotThrow(() => M.재료만들기(글파일, { 편, 밖, 기록: [] }), '답이 다 들어왔으면 다시 만든다(앞 회차로 옮긴다)');
  // 12시간이 지났거나 그 사본이 지워졌으면 다시 만든다
  fs.writeFileSync(path.join(밖, '재료.json'), JSON.stringify({ ...재료, 만든곳: 남, 시각: '2026-01-01T00:00:00+09:00' }));
  assert.doesNotThrow(() => M.재료만들기(글파일, { 편, 밖, 기록: [] }));
  fs.writeFileSync(path.join(밖, '재료.json'), JSON.stringify({ ...재료, 만든곳: path.join(남, '지워진사본') }));
  assert.doesNotThrow(() => M.재료만들기(글파일, { 편, 밖, 기록: [] }));
  // 다른 사본의 재료로 채점 --기록 — 그 사본 안의 편은 이 저장소에 없다 → 기록하지 않는다(그 사본의 준비.json도 그대로)
  const 남편 = path.join(남, 'docs', '마케팅', 'LAB_시험퀴즈_20261110');
  fs.mkdirSync(path.join(남편, '게시'), { recursive: true });
  fs.copyFileSync(path.join(편, '게시', '준비.json'), path.join(남편, '게시', '준비.json'));
  fs.copyFileSync(글파일, path.join(남편, '글_TH.json'));
  const 새재료 = JSON.parse(fs.readFileSync(path.join(밖, '재료.json'), 'utf8'));
  fs.writeFileSync(path.join(밖, '재료.json'), JSON.stringify({ ...새재료, 만든곳: 남, 편폴더: 남편, 글: path.join(남편, '글_TH.json'), 판본: 'TH' }));
  fs.writeFileSync(path.join(밖, '답_sonnet.md'), 답({ 요약: '사과' }));
  fs.writeFileSync(path.join(밖, '답_haiku.md'), 답({ 요약: '사과' }));
  const 앞준비 = fs.readFileSync(path.join(남편, '게시', '준비.json'), 'utf8');
  assert.equal(조용히(() => M.main(['채점', 밖, '--기록'])), 2);
  assert.equal(fs.readFileSync(path.join(남편, '게시', '준비.json'), 'utf8'), 앞준비);
});

test('예약 회차의 시험지만 같은 예약 사본에서 이어받고 시험지 지문을 재료에 적는다(11-23부터 뮤즈 없이)', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'meaning-run-'));
  t.after(() => fs.rmSync(root, {recursive:true,force:true}));
  const marketing = path.join(root, 'docs', '마케팅');
  fs.mkdirSync(marketing, {recursive:true});
  const { 편, 글파일 } = 판본글만들기(marketing);
  const exam = path.join(root, '.tmp', '뜻검사');
  const material = M.재료만들기(글파일,{편,밖:exam,기록:[],사본:root,예약검수:true});
  const 지문 = require('node:crypto').createHash('sha256').update(fs.readFileSync(path.join(exam,'질문.md'))).digest('hex');
  assert.deepEqual(material.시험지, {질문지문: 지문});
  assert.equal(material.뮤즈1차, undefined);
  const worker = require('../tools/나라판본뜻복구');
  assert.deepEqual(worker.activeFolders(root,{시작:Date.parse(material.시각)}),[exam]);
  assert.deepEqual(worker.activeFolders(root,{시작:Date.parse(material.시각)+1000}),[]);
});

test('같은 사본에 회차가 겹치면 실제 실행 ID로 재료의 소유 회차를 고른다',()=>{
  const tree=path.resolve('fixture');
  const rows=['first','second'].map((name,i)=>({작업:'synk-daily-lab-versions',세션:name,시작:i,실행:{사본:tree,CLI:name+'-cli'}}));
  assert.equal(M.예약세션선택(rows,tree,'first-cli'),'first');
  assert.equal(M.예약세션선택(rows,tree,'first'),'first');
  assert.equal(M.예약세션선택(rows,tree,'absent'),null);
  assert.equal(M.예약세션선택(rows,tree,undefined),null);
  assert.equal(M.예약세션선택(rows.slice(0,1),tree,undefined),'first');
});

/* ── gpt 시험관(12-03) — 구독 3계정을 먼저, 모두 한도(종료 3)일 때만 허용된 무료 OpenAI API 크레딧으로 ───────────────
 * 가짜 계정 돌림(SYNK_CODEX_ROTATE)과 이 프로세스 안의 가짜 Responses 서버(SYNK_OPENAI_BASE) · 임시 키 목록 · 허용 목록 · 장부만 쓴다.
 * 실제 codex · ~/.codex-bake · ~/SYNK_보안 · 실제 API는 건드리지 않는다. 키 값은 지어낸 sk-test- 값이다. */
const http = require('node:http');
const 해시 = (글) => require('node:crypto').createHash('sha256').update(글).digest('hex');
const { GPT검수 } = require('../tools/lib/GPT검수모델.js');

/* FAKE_ROTATE_MODE: ok(-o 자리에 FAKE_ROTATE_ANSWER 파일 글을 쓰고 0) · limit(쓸 구독 계정 없음 — 모두 한도, 3) ·
 * login(쓸 구독 계정 없음 — 로그인 필요가 섞임, 3) · old3(「모두 한도」를 밝히지 않은 종료 3) · fail(다른 오류, 1). 부른 인자를 FAKE_ROTATE_LOG에 적는다.
 * FAKE_ROTATE_TOUCH: ok에서 답을 쓴 뒤 그 파일을 바꾼다(.json이면 「시각」을 새로, 아니면 줄을 덧붙임) — 부르는 동안 회차가 바뀐 경우
 * FAKE_ROTATE_BLOCK: ok에서 답을 쓴 뒤 그 자리를 폴더로 바꾼다 — 부른 뒤 답_gpt.md 쓰기만 실패하는 경우(2차 GA1) */
const 가짜돌림 = `
const fs = require('fs');
const args = process.argv.slice(2);
let input = '';
process.stdin.on('data', (d) => { input += d; });
process.stdin.on('end', () => {
  const mode = process.env.FAKE_ROTATE_MODE || 'ok';
  fs.appendFileSync(process.env.FAKE_ROTATE_LOG, JSON.stringify({ args, cwd: process.cwd(), 키: Object.keys(process.env).some((k) => /^(OPENAI|CODEX)_API_KEY$/i.test(k)), 질문: input }) + '\\n');
  if (mode === 'ok') {
    fs.writeFileSync(args[args.indexOf('-o') + 1], fs.readFileSync(process.env.FAKE_ROTATE_ANSWER, 'utf8'));
    const 건드림 = process.env.FAKE_ROTATE_TOUCH;
    if (건드림 && 건드림.endsWith('.json')) { const j = JSON.parse(fs.readFileSync(건드림, 'utf8')); j.시각 = new Date(Date.now() + 1000).toISOString(); fs.writeFileSync(건드림, JSON.stringify(j)); }
    else if (건드림) fs.appendFileSync(건드림, '\\n부르는 동안 바뀐 줄');
    const 막을곳 = process.env.FAKE_ROTATE_BLOCK;
    if (막을곳) { fs.rmSync(막을곳, { force: true }); fs.mkdirSync(막을곳); }
    return;
  }
  if (mode === 'limit') { console.error('[codex계정] 쓸 수 있는 굽기 계정이 없다(모두 한도). 본 계정 폴더(~/.codex)로는 넘어가지 않는다.\\n  bake1 ba***@example.com — 12-10 09:00에 풀림\\n  bake2 ba***@example.com — 12-10 10:00에 풀림'); process.exit(3); }
  if (mode === 'login') { console.error('[codex계정] 쓸 수 있는 굽기 계정이 없다(로그인 필요·실패 포함). 본 계정 폴더(~/.codex)로는 넘어가지 않는다.\\n  bake1 ba***@example.com — 12-10 09:00에 풀림\\n  bake2 ba***@example.com — 로그인 필요'); process.exit(3); }
  if (mode === 'old3') { console.error('[codex계정] 쓸 수 있는 굽기 계정이 없다. 본 계정 폴더(~/.codex)로는 넘어가지 않는다.'); process.exit(3); }
  console.error('ERROR: stream disconnected before completion'); process.exit(1);
});
`;
const API답글 = 답({ 요약: '배꼽이 빠질 만큼 웃긴다는 말', 풀기: [{ 문제: 1, 고름: 'A', 까닭: '웃음' }], 유일: [{ 문제: 1, 하나: true }] });
const 완료응답 = (text) => ({ id: 'resp_meaning1', object: 'response', status: 'completed', output: [{ type: 'message', content: [{ type: 'output_text', text }] }],
  usage: { input_tokens: 900, input_tokens_details: { cached_tokens: 0 }, output_tokens: 1500, output_tokens_details: { reasoning_tokens: 1100 } } });

/** 가짜 Responses 서버 — 받은 요청을 적는다. 처리(r) → { 상태, json } */
function 가짜API(t, 처리 = (r) => (r.방법 === 'POST' ? { json: 완료응답(API답글) } : { json: { id: 'resp_meaning1', deleted: true } })) {
  return new Promise((resolve) => {
    const 받은 = [];
    const s = http.createServer((req, res) => {
      let 글 = '';
      req.on('data', (d) => { 글 += d; });
      req.on('end', () => {
        let 몸 = null;
        try { 몸 = 글 ? JSON.parse(글) : null; } catch { /* 몸 없음 */ }
        const r = { 방법: req.method, url: req.url, 몸 };
        받은.push(r);
        const 답 = 처리(r);
        res.writeHead(답.상태 ?? 200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(답.json ?? {}));
      });
    });
    t.after(() => { s.closeAllConnections?.(); s.close(); });
    s.listen(0, '127.0.0.1', () => resolve({ 받은, 바탕: `http://127.0.0.1:${s.address().port}/v1` }));
  });
}

/** 재료(시험관 넷 · 시험지 지문) · 가짜 돌림 · 가짜 서버 · 임시 API 자리. 부르기(인자, 덧환경) → { 코드, 말 } */
async function gpt판(t) {
  const 방 = fs.mkdtempSync(path.join(os.tmpdir(), '뜻검사-gpt-'));
  t.after(() => fs.rmSync(방, { recursive: true, force: true }));
  const { 편, 글파일 } = 판본글만들기(방);
  const 밖 = path.join(방, '밖');
  조용히(() => M.재료만들기(글파일, { 편, 밖, 기록: [], 예약검수: true }));
  const 돌림 = path.join(방, 'fake-rotate.js'), 돌림기록 = path.join(방, 'rotate.log'), 구독답 = path.join(방, '구독답.md');
  fs.writeFileSync(돌림, 가짜돌림);
  const 구독답글 = '```json\n' + 답({ 요약: '배꼽이 빠지게 웃긴다는 뜻', 풀기: [{ 문제: 1, 고름: 'A', 까닭: '웃음' }], 유일: [{ 문제: 1, 하나: true }] }) + '\n```';
  fs.writeFileSync(구독답, 구독답글);
  const 키 = 'sk-test-meaning-alpha-0123456789abcdef';
  fs.writeFileSync(path.join(방, 'synk.yuh.txt'), `${키}\n`);
  fs.writeFileSync(path.join(방, '키목록.json'), JSON.stringify([{ 이름: 'synk.yuh', 파일: 'synk.yuh.txt' }]));
  const 오늘 = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
  // 허용 목록은 문의 넷째 판 꼴이다(문판 2 · 검수조직, 12-03). 문은 청구 조직 표를 아는(등록한) 키로만 보내므로 장부에 조직표 줄을 미리 적어 둔다
  fs.writeFileSync(path.join(방, '몫.json'), JSON.stringify({
    문판: 2,
    검수조직: [{ 이름: 'synk.yuh', 키지문: 해시(키).slice(0, 16), '31일상한USD': 50, 하루상한USD: 10, 결제수단없음확인: 오늘 }],
    단가: { [GPT검수.모델]: { 입력: 2, 캐시입력: 0.5, 캐시쓰기: 2.5, 출력: 10 } },
  }));
  const API = await 가짜API(t);
  const 장부 = path.join(방, '장부.jsonl');
  fs.writeFileSync(장부, JSON.stringify({ 때: new Date().toISOString(), 조직: 'synk.yuh', 단계: '조직표', 키지문: 해시(키).slice(0, 16), 조직표: 'testorg00001' }) + '\n');
  const 바탕환경 = {
    SYNK_CODEX_ROTATE: 돌림, FAKE_ROTATE_LOG: 돌림기록, FAKE_ROTATE_ANSWER: 구독답, FAKE_ROTATE_MODE: 'ok',
    SYNK_OPENAI_BASE: API.바탕, SYNK_OPENAI_KEYLIST: path.join(방, '키목록.json'), SYNK_OPENAI_REVIEW_BUDGET: path.join(방, '몫.json'), SYNK_OPENAI_REVIEW_LEDGER: 장부,
    OPENAI_KEY_FILE: undefined,
    /* 이 PC의 ~/.config/synk/lab-meaning-review.json을 읽지 않게 없는 자리를 준다(없으면 API 크레딧 허용 — 2차 GA2) */
    SYNK_LAB_MEANING_REVIEW_CONFIG: path.join(방, '설정없음', 'lab-meaning-review.json'),
  };
  const 부르기 = async (인자 = [], 덧 = {}) => {
    const 바꿀 = { ...바탕환경, ...덧 };
    const 옛 = Object.fromEntries(Object.keys(바꿀).map((k) => [k, process.env[k]]));
    for (const [k, v] of Object.entries(바꿀)) if (v === undefined) delete process.env[k]; else process.env[k] = v;
    const a = console.log, b = console.error, 말 = [];
    console.log = (...x) => 말.push(x.join(' '));
    console.error = (...x) => 말.push(x.join(' '));
    try { return { 코드: await M.main(['gpt', 밖, ...인자]), 말: 말.join('\n') }; } finally {
      console.log = a; console.error = b;
      for (const [k, v] of Object.entries(옛)) if (v === undefined) delete process.env[k]; else process.env[k] = v;
    }
  };
  const 불림 = () => (fs.existsSync(돌림기록) ? fs.readFileSync(돌림기록, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []);
  // 미리 적어 둔 조직표 줄(등록 표시)은 빼고 읽는다 — 아래 단언은 이 부름이 적은 예약 · 끝 줄만 본다
  const 장부줄 = () => (fs.existsSync(장부) ? fs.readFileSync(장부, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)).filter((l) => l.단계 !== '조직표') : []);
  return { 방, 밖, 부르기, 불림, 장부줄, API, 구독답글, 답경로: path.join(밖, '답_gpt.md'), 호출경로: path.join(밖, '호출_gpt.json'), 질문경로: path.join(밖, '질문.md') };
}
const 인자값 = (args, k) => args[args.indexOf(k) + 1];

test('gpt — 구독 3계정이 답하면 답_gpt.md · 호출_gpt.json(기존 GPT 구독)을 넣고 API 크레딧은 부르지 않는다(12-03)', async (t) => {
  const 판 = await gpt판(t);
  const { 코드, 말 } = await 판.부르기([], { OPENAI_API_KEY: 'sk-test-should-not-reach-subscription' });
  assert.equal(코드, 0, 말);
  assert.match(말, /받았다: .*답_gpt\.md · 기존 GPT 구독/);
  assert.equal(fs.readFileSync(판.답경로, 'utf8'), 판.구독답글);
  const 호출 = JSON.parse(fs.readFileSync(판.호출경로, 'utf8'));
  assert.deepEqual([호출.경로, 호출.모델, 호출.추론], ['기존 GPT 구독', GPT검수.모델, GPT검수.추론]);
  assert.equal(호출.질문지문, 판본글.sha256(판.질문경로));
  assert.equal(호출.답지문, 판본글.sha256(판.답경로));
  assert.ok(Number.isFinite(Date.parse(호출.받은시각)));
  assert.equal(판.API.받은.length, 0, 'API 크레딧 서버를 부르지 않는다');
  const [한번, ...더] = 판.불림();
  assert.equal(더.length, 0);
  assert.equal(한번.args[0], 'exec');
  assert.deepEqual([인자값(한번.args, '-s'), 인자값(한번.args, '-m'), 인자값(한번.args, '-c')], ['read-only', GPT검수.모델, `model_reasoning_effort=${GPT검수.추론}`]);
  const 빈곳 = 인자값(한번.args, '-C');
  assert.equal(path.resolve(한번.cwd).toLowerCase(), path.resolve(빈곳).toLowerCase(), '빈 임시 폴더에서 부른다');
  assert.ok(!path.resolve(빈곳).toLowerCase().startsWith(path.resolve(판.밖).toLowerCase()), '밖 폴더(앞 답 · 재료)를 보이지 않는다');
  assert.ok(!fs.existsSync(빈곳), '빈 임시 폴더는 끝나면 지운다');
  assert.equal(한번.질문, fs.readFileSync(판.질문경로, 'utf8'), '질문은 표준입력으로 그대로 준다');
  assert.equal(한번.키, false, '구독 길에는 API 키 변수를 넘기지 않는다');
});

test('gpt — 구독 3계정이 모두 한도(종료 3)면 허용된 무료 API 크레딧(용도 「검수」)으로 이어가 답과 조직 · 어림 값을 적는다(12-03)', async (t) => {
  const 판 = await gpt판(t);
  const { 코드, 말 } = await 판.부르기([], { FAKE_ROTATE_MODE: 'limit' });
  assert.equal(코드, 0, 말);
  assert.match(말, /허용된 무료 OpenAI API 크레딧\(용도 「검수」\)으로 이어간다/);
  assert.match(말, /\[codex계정\] 쓸 수 있는 굽기 계정이 없다/, '계정 돌림의 안내 줄을 옮긴다');
  assert.match(말, /받았다: .*답_gpt\.md · OpenAI API 크레딧 \(synk\.yuh · \$\d+\.\d{4}\)/);
  assert.equal(fs.readFileSync(판.답경로, 'utf8'), API답글);
  const 호출 = JSON.parse(fs.readFileSync(판.호출경로, 'utf8'));
  assert.deepEqual([호출.경로, 호출.모델, 호출.추론, 호출.조직, 호출.정산], ['OpenAI API 크레딧', GPT검수.모델, GPT검수.추론, 'synk.yuh', true]);
  assert.ok(호출.어림USD > 0 && 호출.예약USD >= 호출.어림USD, JSON.stringify(호출));
  assert.equal(호출.사용.output_tokens, 1500);
  assert.equal(호출.답지문, 판본글.sha256(판.답경로));
  const 보냄 = 판.API.받은.filter((r) => r.방법 === 'POST');
  assert.equal(보냄.length, 1);
  assert.equal(보냄[0].url, '/v1/responses');
  assert.equal(보냄[0].몸.model, GPT검수.모델);
  assert.deepEqual(보냄[0].몸.reasoning, { effort: GPT검수.추론 });
  assert.equal(보냄[0].몸.input[0].content[0].text, fs.readFileSync(판.질문경로, 'utf8'));
  assert.deepEqual(판.장부줄().map((l) => l.단계), ['예약', '끝'], '보내기 전에 예약하고 받은 뒤 실제 값으로 고친다');
  assert.equal(판.장부줄()[0].메모, '뜻검사/LAB_시험퀴즈_20261110/TH');
});

test('gpt — --API크레딧안씀이면 구독이 모두 한도여도 API를 부르지 않고 3, 한도 밖 오류(종료 1)나 못 읽는 답이면 API 없이 1(12-03)', async (t) => {
  const 판 = await gpt판(t);
  const 끔 = await 판.부르기(['--API크레딧안씀'], { FAKE_ROTATE_MODE: 'limit' });
  assert.equal(끔.코드, 3, 끔.말);
  assert.match(끔.말, /API 크레딧 연결이 꺼져 있다\(--API크레딧안씀\)/);
  const 실패 = await 판.부르기([], { FAKE_ROTATE_MODE: 'fail' });
  assert.equal(실패.코드, 1, 실패.말);
  assert.match(실패.말, /종료 1\) — 한도 소진이 아니라 API 크레딧으로 잇지 않는다: .*stream disconnected/);
  const 깨진답 = path.join(path.dirname(판.밖), '깨진답.md');
  fs.writeFileSync(깨진답, '답이 아니다');
  const 못읽음 = await 판.부르기([], { FAKE_ROTATE_ANSWER: 깨진답 });
  assert.equal(못읽음.코드, 1, 못읽음.말);
  assert.match(못읽음.말, /받은 답을 못 읽었다/);
  assert.equal(판.API.받은.length, 0, '어느 경우에도 API 크레딧 서버를 부르지 않는다');
  assert.equal(판.불림().length, 3);
  assert.ok(!fs.existsSync(판.답경로) && !fs.existsSync(판.호출경로), '답 · 호출 기록을 쓰지 않는다');
  assert.equal(판.장부줄().length, 0);
});

test('gpt — 이번 회차 답_gpt.md가 이미 있으면 --다시 없이는 부르지 않는다 · 시험관에 gpt가 없거나 시험지가 바뀐 재료는 거절한다(12-03)', async (t) => {
  const 판 = await gpt판(t);
  assert.equal((await 판.부르기()).코드, 0);
  const 다시없이 = await 판.부르기();
  assert.equal(다시없이.코드, 2);
  assert.match(다시없이.말, /이미 이번 회차의 답_gpt\.md가 있다 — 다시 받으려면 --다시/);
  assert.equal(판.불림().length, 1, '거절할 때는 시험관을 부르지 않는다');
  const 다시 = await 판.부르기(['--다시']);
  assert.equal(다시.코드, 0, 다시.말);
  assert.equal(판.불림().length, 2);

  const 재료파일 = path.join(판.밖, '재료.json');
  const 재료 = JSON.parse(fs.readFileSync(재료파일, 'utf8'));
  fs.writeFileSync(재료파일, JSON.stringify({ ...재료, 시험관: ['sonnet', 'haiku'] }));
  const 없음 = await 판.부르기(['--다시']);
  assert.equal(없음.코드, 2);
  assert.match(없음.말, /시험관에 gpt가 없다\(sonnet · haiku\)/);
  fs.writeFileSync(재료파일, JSON.stringify(재료));
  fs.appendFileSync(판.질문경로, '\n덧붙인 줄');
  const 바뀜 = await 판.부르기(['--다시']);
  assert.equal(바뀜.코드, 2);
  assert.match(바뀜.말, /시험지 지문과 다르다/);
  assert.equal(판.불림().length, 2);
  assert.equal(판.API.받은.length, 0);
});

test('gpt — 종료 3이어도 codex계정이 「모두 한도」를 밝히지 않았으면(로그인 필요가 섞임 · 옛 안내) API 크레딧을 부르지 않고 3(12-03 GA1)', async (t) => {
  const 판 = await gpt판(t);
  const 로그인 = await 판.부르기([], { FAKE_ROTATE_MODE: 'login' });
  assert.equal(로그인.코드, 3, 로그인.말);
  assert.match(로그인.말, /GPT 구독 계정이 한도 소진이 아닌 까닭\(로그인 필요 등\)으로 막혀 API 크레딧으로 잇지 않는다 — node tools\/codex계정\.js로 로그인 상태를 확인한다/);
  assert.doesNotMatch(로그인.말, /OpenAI API 크레딧\(용도 「검수」\)으로 이어간다/);
  const 옛 = await 판.부르기([], { FAKE_ROTATE_MODE: 'old3' });
  assert.equal(옛.코드, 3, 옛.말);
  assert.match(옛.말, /한도 소진이 아닌 까닭/);
  assert.equal(판.API.받은.length, 0, 'API 크레딧 서버를 부르지 않는다');
  assert.equal(판.장부줄().length, 0, '예약도 잡지 않는다');
  assert.equal(판.불림().length, 2);
  assert.ok(!fs.existsSync(판.답경로) && !fs.existsSync(판.호출경로));
});

test('gpt — 부르는 동안 질문.md나 재료.json(새 회차)이 바뀌면 받은 답으로 답_gpt.md · 호출_gpt.json을 쓰지 않고 1(12-03 GB1)', async (t) => {
  const 질문판 = await gpt판(t);
  const 질문 = await 질문판.부르기([], { FAKE_ROTATE_TOUCH: 질문판.질문경로 });
  assert.equal(질문.코드, 1, 질문.말);
  assert.match(질문.말, /\[뜻검사 gpt\] 시험 도중 회차나 질문\.md가 바뀌었다 — 답_gpt\.md를 덮지 않았다/);
  assert.ok(!fs.existsSync(질문판.답경로) && !fs.existsSync(질문판.호출경로));

  const 재료판 = await gpt판(t);
  const 재료 = await 재료판.부르기([], { FAKE_ROTATE_TOUCH: path.join(재료판.밖, '재료.json') });
  assert.equal(재료.코드, 1, 재료.말);
  assert.match(재료.말, /시험 도중 회차나 질문\.md가 바뀌었다/);
  assert.ok(!fs.existsSync(재료판.답경로) && !fs.existsSync(재료판.호출경로));

  /* 바뀌지 않았으면 호출 기록의 질문지문은 부르기 전에 맞춰 본 시험지 지문이다 */
  const 그대로 = await gpt판(t);
  const 처음 = 판본글.sha256(그대로.질문경로);
  assert.equal((await 그대로.부르기()).코드, 0);
  assert.equal(JSON.parse(fs.readFileSync(그대로.호출경로, 'utf8')).질문지문, 처음);
});

test('gpt — 같은 밖 폴더에 gpt를 겹쳐 부르면 둘째는 잠금에 막혀 2로 멈추고 시험관은 한 번만 부른다(12-03 GB2)', async (t) => {
  const 판 = await gpt판(t);
  const [첫, 둘] = await Promise.all([판.부르기(), 판.부르기()]);
  /* 어느 쪽이 먼저 잠금을 잡을지는 정해져 있지 않다 — 성공한 쪽과 막힌 쪽을 코드로 가른다(2차 GA3) */
  const [성공, 막힘] = 첫.코드 === 0 ? [첫, 둘] : [둘, 첫];
  assert.equal(성공.코드, 0, 성공.말);
  assert.equal(막힘.코드, 2, 막힘.말);
  assert.match(막힘.말, /이미 다른 뜻검사 gpt 호출이 진행 중이다 — 중복 호출을 막기 위해 멈춘다/);
  assert.equal(판.불림().length, 1, '시험관은 한 번만 부른다');
  assert.ok(!fs.existsSync(path.join(판.밖, '.gpt호출.lock')), '끝나면 잠금을 푼다');
  /* 잠금이 풀린 뒤에는 이미 받은 답을 보고 거절한다(잠근 뒤에 답을 본다) */
  const 셋 = await 판.부르기();
  assert.equal(셋.코드, 2);
  assert.match(셋.말, /이미 이번 회차의 답_gpt\.md가 있다/);
  assert.equal(판.불림().length, 1);
});

test('gpt — --다시=true 뒤의 --API크레딧안씀을 값으로 삼키지 않는다 · 값이 빠진 옵션과 깃발의 이상한 값은 2(12-03 GB3)', async (t) => {
  const 판 = await gpt판(t);
  const r = await 판.부르기(['--다시=true', '--API크레딧안씀'], { FAKE_ROTATE_MODE: 'limit' });
  assert.equal(r.코드, 3, r.말);
  assert.match(r.말, /API 크레딧 연결이 꺼져 있다\(--API크레딧안씀\)/);
  assert.equal(판.API.받은.length, 0, 'API 크레딧 서버를 부르지 않는다');
  const 이상 = await 판.부르기(['--다시=yes']);
  assert.equal(이상.코드, 2, 이상.말);
  assert.match(이상.말, /--다시는 켜고 끄는 깃발이다/);
  assert.equal(판.불림().length, 1, '이상한 깃발 값이면 부르지 않는다');
  /* 값 받는 옵션 뒤에 값 없이 다음 깃발이 오면 그 깃발을 값으로 삼키지 않고 거절한다 */
  assert.equal(조용히(() => M.main(['채점', 판.밖, '--판정', '--기록'])), 2);
  assert.equal(조용히(() => M.main(['채점', 판.밖, '--판정'])), 2);
});

test('gpt — 답_gpt.md · 호출_gpt.json 자리가 폴더면 gpt를 부르기 전에 2로 거절하고 답도 남기지 않는다(12-03 GB4)', async (t) => {
  const 판 = await gpt판(t);
  fs.mkdirSync(판.호출경로);
  const r = await 판.부르기();
  assert.equal(r.코드, 2, r.말);
  assert.match(r.말, /호출_gpt\.json 자리가 폴더다/);
  assert.ok(!fs.existsSync(판.답경로), '답_gpt.md를 남기지 않는다');
  fs.rmdirSync(판.호출경로);
  fs.mkdirSync(판.답경로);
  const r2 = await 판.부르기(['--다시']);
  assert.equal(r2.코드, 2, r2.말);
  assert.match(r2.말, /답_gpt\.md 자리가 폴더다/);
  assert.equal(판.불림().length, 0, '시험관을 부르지 않는다');
  assert.equal(판.API.받은.length, 0);
  assert.ok(!fs.readdirSync(판.밖).some((f) => f.endsWith('.tmp')), '임시 파일이 남지 않는다');
});

test('gpt — --다시로 받은 뒤 답_gpt.md 쓰기만 실패하면 호출_gpt.json을 앞 기록으로 되돌리고, 앞 기록이 없었으면 지운다(12-03 2차 GA1)', async (t) => {
  const 판 = await gpt판(t);
  assert.equal((await 판.부르기()).코드, 0);
  const 앞호출 = fs.readFileSync(판.호출경로);
  const r = await 판.부르기(['--다시'], { FAKE_ROTATE_BLOCK: 판.답경로 });
  assert.equal(r.코드, 1, r.말);
  assert.match(r.말, /\[뜻검사 gpt\] 답_gpt\.md를 쓰지 못했다\(.+\) — 호출_gpt\.json을 앞 기록으로 되돌렸다/);
  assert.ok(fs.readFileSync(판.호출경로).equals(앞호출), '호출_gpt.json이 앞 기록 그대로다');
  assert.equal(판.불림().length, 2);
  assert.ok(!fs.readdirSync(판.밖).some((f) => f.endsWith('.tmp')), '임시 파일이 남지 않는다');

  /* 앞 호출 기록이 없던 첫 호출이면 이번에 쓴 호출_gpt.json을 지운다 */
  const 새판 = await gpt판(t);
  const r2 = await 새판.부르기([], { FAKE_ROTATE_BLOCK: 새판.답경로 });
  assert.equal(r2.코드, 1, r2.말);
  assert.match(r2.말, /답_gpt\.md를 쓰지 못했다\(.+\) — 이번에 쓴 호출_gpt\.json을 지웠다/);
  assert.ok(!fs.existsSync(새판.호출경로), '답 없는 호출 기록을 남기지 않는다');
  assert.ok(!fs.readdirSync(새판.밖).some((f) => f.endsWith('.tmp')));
});

test('gpt — 설정 allowOpenAiApiCredit: false(또는 깨진 설정)면 --API크레딧안씀 없이도 구독이 모두 한도일 때 API를 부르지 않고 3(12-03 2차 GA2)', async (t) => {
  const 판 = await gpt판(t);
  const 설정 = path.join(판.방, 'lab-meaning-review.json');
  fs.writeFileSync(설정, JSON.stringify({ allowOpenAiApiCredit: false }));
  const 끔 = await 판.부르기([], { FAKE_ROTATE_MODE: 'limit', SYNK_LAB_MEANING_REVIEW_CONFIG: 설정 });
  assert.equal(끔.코드, 3, 끔.말);
  assert.match(끔.말, /API 크레딧 연결이 꺼져 있다/);
  assert.match(끔.말, /설정 lab-meaning-review\.json의 allowOpenAiApiCredit: false/);
  fs.writeFileSync(설정, JSON.stringify({ allowOpenAiApiCredit: 'false' }));
  const 문자열 = await 판.부르기([], { FAKE_ROTATE_MODE: 'limit', SYNK_LAB_MEANING_REVIEW_CONFIG: 설정 });
  assert.equal(문자열.코드, 3, 문자열.말);
  fs.writeFileSync(설정, '{ 깨진 설정');
  const 깨짐 = await 판.부르기([], { FAKE_ROTATE_MODE: 'limit', SYNK_LAB_MEANING_REVIEW_CONFIG: 설정 });
  assert.equal(깨짐.코드, 3, 깨짐.말);
  assert.equal(판.API.받은.length, 0, 'API 크레딧 서버를 부르지 않는다');
  assert.equal(판.장부줄().length, 0, '예약도 잡지 않는다');
  assert.ok(!fs.existsSync(판.답경로) && !fs.existsSync(판.호출경로));

  /* 허용이 그대로인 설정이면 전처럼 API 크레딧으로 잇는다 */
  fs.writeFileSync(설정, JSON.stringify({ allowOpenAiApiCredit: true, 다른칸: 1 }));
  const 켬 = await 판.부르기([], { FAKE_ROTATE_MODE: 'limit', SYNK_LAB_MEANING_REVIEW_CONFIG: 설정 });
  assert.equal(켬.코드, 0, 켬.말);
  assert.equal(판.API.받은.filter((r) => r.방법 === 'POST').length, 1);
});

test('gpt — 목록에 없는 옵션(오타 --API크레딧안쑴=true · --없는옵션 값)은 시험관을 부르지 않고 2로 거절한다(12-03 2차 GA7)', async (t) => {
  const 판 = await gpt판(t);
  const 오타 = await 판.부르기(['--API크레딧안쑴=true'], { FAKE_ROTATE_MODE: 'limit' });
  assert.equal(오타.코드, 2, 오타.말);
  assert.match(오타.말, /알 수 없는 옵션이다: --API크레딧안쑴/);
  const 없는 = await 판.부르기(['--없는옵션', '값'], { FAKE_ROTATE_MODE: 'limit' });
  assert.equal(없는.코드, 2, 없는.말);
  assert.match(없는.말, /알 수 없는 옵션이다: --없는옵션/);
  assert.equal(판.불림().length, 0, '시험관을 부르지 않는다');
  assert.equal(판.API.받은.length, 0, 'API 크레딧 서버를 부르지 않는다');
  assert.equal(판.장부줄().length, 0);
  /* 다른 명령도 같다 — 채점의 오타 깃발 */
  assert.equal(조용히(() => M.main(['채점', 판.밖, '--기룩'])), 2);
});
