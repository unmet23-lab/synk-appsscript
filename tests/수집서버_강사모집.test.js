'use strict';
// 수집 서버 강사 모집 칸(lecturer, 2026-12-18) 시험: 마감 칸 규칙(맞추기 · 거르기), 정정 공지의 마감과 합침, 판 만들기의 이름표,
// 이미 수집한 공고 목록, PC 대화 받기의 회차 고르기 · 읽기 · 잠금, 서버 대화 받기(lib/대화복구.mjs를 서버처럼 돌린다), 소식 문서의 받은 회차.
// 설계: docs/SHIFT/강사관리와_모집공고_설계_20261218.md 4절. 12-18 코드 검수 r1(GPT GA1~GA10 · GB1~GB5, 카본 A1~A4)과 설계 넷째 회차 GA1~GA3을 함께 본다.
// 공모 지도 경계는 c 사슬 r2 설계 검토의 한 제목 표(tests/fixtures/사람모집제목표.json, tests/공모지도.test.js와 함께 씀)로 서버와 PC를 함께 본다.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { spawn, spawnSync } = require('node:child_process');

const 코드 = path.resolve(__dirname, '../tools/수집서버');
const 부르기 = (상대) => import(pathToFileURL(path.join(코드, 상대)).href);
const 임시뿌리 = (t) => {
  const 뿌리 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-lecturer-'));
  t.after(() => fs.rmSync(뿌리, { recursive: true, force: true }));
  fs.mkdirSync(path.join(뿌리, 'state'), { recursive: true });
  return 뿌리;
};

const 주소 = 'https://lll.synk-qa.kr/board/notice/301';
const 공고 = (덧 = {}) => ({
  section: 'lecturer', title: '2027년 디지털배움터 강사 인력풀 모집', url: null, officialUrl: 주소, organizer: '가상시 평생학습관', round: '2027',
  summary: '디지털 기초와 생성형 AI 활용 강사를 모은다', deadline: '2026-12-20', eligibility: '강의 경력 1년 이상', aiClause: 'unconfirmed', whyUs: '명부의 AI 기초 강사가 맞는다',
  facts: [
    { name: '마감', value: '2026-12-20', sourceUrl: 주소, quote: '접수 기간: 2026. 12. 1. ~ 2026. 12. 20.' },
    { name: '공고번호', value: '제2026-301호', sourceUrl: 주소, quote: '공고 제2026-301호' },
  ],
  ...덧,
});
const 정정 = (값, 덧 = {}) => ({ name: '바뀐 점', value: 값, sourceUrl: 주소, quote: 값, ...덧 });
const 때 = (일, 시 = 0) => Date.UTC(2026, 11, 일, 시);

test('칸 목록: 강사 모집은 다섯째 칸이고 마감 칸 묶음에 공모전과 함께 든다', async () => {
  const b = await 부르기('lib/바탕.mjs');
  assert.deepEqual([...b.칸들], ['contest', 'content', 'info', 'benchmark', 'lecturer']);
  assert.deepEqual([...b.마감칸들], ['contest', 'lecturer']);
  const 스키마 = JSON.parse(fs.readFileSync(path.join(코드, '카드스키마.json'), 'utf8'));
  assert.match(JSON.stringify(스키마), /"enum":\["contest","content","info","benchmark","lecturer"\]/);
});

test('예약표: 강사 모집 일 넷은 웹 Gemini 08:00(서버가 부르지 않음) · GPT 12:00 · 그록 15:00 · Muse 18:00이고 내보내지 않는다', async () => {
  const { 목록읽기 } = await 부르기('lib/목록.mjs');
  const 일들 = 목록읽기().filter((j) => j.section === 'lecturer');
  assert.deepEqual(일들.map((j) => [j.id, j.lane, j.schedule.times.join(), j.export, j.runner ?? null, Boolean(j.addedAt)]), [
    ['lecturer-gemini', 'docs', '08:00', 'none', null, true],
    ['lecturer-gpt', 'gpt', '12:00', 'none', null, true],
    ['lecturer-grok', 'grok', '15:00', 'none', null, true],
    ['lecturer-muse', 'muse', '18:00', 'none', null, true],
  ]);
  for (const j of 일들) assert.ok(fs.existsSync(path.join(코드, j.prompt)), j.prompt);
  const 글 = fs.readFileSync(path.join(코드, '요청문/gemini-lecturer-gemini.md'), 'utf8');
  assert.doesNotMatch(글, /\{\{/, '웹 태스크에 붙이는 글이라 자리 글이 없다');
  assert.match(글, /SYNK-COLLECT-BEGIN lecturer-gemini@YYYY-MM-DDT08:00/);
});

test('맞추기: 강사 모집 열쇠는 칸 이름과 해를 붙이고, 같은 기관의 같은 공고번호는 같은 제목이면 한 카드다', async () => {
  const { 합치기, 열쇠들 } = await 부르기('lib/맞추기.mjs');
  assert.deepEqual(열쇠들(공고()), [`lecturer|${주소}|y2027`]);
  const 묶음 = { cards: {}, aliases: {} };
  const a = 합치기(묶음, 공고(), { who: 'gpt', now: 때(3) });
  const b = 합치기(묶음, 공고({ officialUrl: null, url: 'https://portal.synk-qa.kr/job/9' }), { who: 'muse', now: 때(4) });
  assert.equal(b.id, a.id, '같은 제목 · 같은 기관 · 같은 공고번호');
  const c = 합치기(묶음, 공고({ title: '2027년 디지털배움터 강사 인력풀 모집 (AI 영상)', officialUrl: null, url: 'https://portal.synk-qa.kr/job/10' }), { who: 'muse', now: 때(4, 1) });
  assert.notEqual(c.id, a.id, '제목이 다른 글은 공고번호가 같아도 갈린 채 남는다');
});

test('정정 마감(안전망): 처음 제목을 빌려 쓴 정정 글이 처음 카드에 붙으면, 정정에서 온 마감은 늦게 본 옛 관측에 지지 않고 사실 「마감」도 같은 쪽을 따른다', async () => {
  const { 합치기 } = await 부르기('lib/맞추기.mjs');
  const 묶음 = { cards: {}, aliases: {} };
  const a = 합치기(묶음, 공고(), { who: 'gpt', now: 때(3) });
  const 연장 = 공고({ deadline: '2026-12-27', facts: [{ name: '마감', value: '2026-12-27', sourceUrl: 주소, quote: '접수 기간을 2026. 12. 27.까지 연장합니다' }, 정정('마감 연장 12-20 → 12-27')] });
  합치기(묶음, 연장, { who: 'grok', now: 때(5) });
  const card = 묶음.cards[a.id];
  assert.equal(card.deadline, '2026-12-27');
  assert.equal(card.observed.deadlineFix, true);
  // 기관이 옛 공고 글을 그대로 둔 채 정정을 따로 올렸고, 다음 날 Gemini가 옛 글만 다시 읽었다.
  합치기(묶음, 공고(), { who: 'gemini', now: 때(6) });
  assert.equal(card.deadline, '2026-12-27', '옛 글을 늦게 다시 봐도 연장된 마감이 남는다');
  assert.equal(card.facts.find((f) => f.name === '마감').value, '2026-12-27', '화면의 마감 사실도 같다');
  // 둘 다 정정이면 늦게 본 쪽이다.
  합치기(묶음, 공고({ deadline: '2027-01-03', facts: [{ name: '마감', value: '2027-01-03', sourceUrl: 주소, quote: '재연장 2027. 1. 3.' }, 정정('마감 재연장')] }), { who: 'gpt', now: 때(7) });
  assert.equal(card.deadline, '2027-01-03');
  assert.equal(Object.keys(묶음.cards).length, 1);
});

test('정정 마감: 정정이 없는 카드끼리는 예전처럼 늦게 본 값이 이긴다(공모전 칸도 같다)', async () => {
  const { 합치기 } = await 부르기('lib/맞추기.mjs');
  for (const section of ['lecturer', 'contest']) {
    const 묶음 = { cards: {}, aliases: {} };
    const a = 합치기(묶음, 공고({ section }), { who: 'gpt', now: 때(3) });
    합치기(묶음, 공고({ section, deadline: '2026-12-22', facts: [{ name: '마감', value: '2026-12-22', sourceUrl: 주소, quote: '접수 마감 2026. 12. 22.' }] }), { who: 'grok', now: 때(4) });
    assert.equal(묶음.cards[a.id].deadline, '2026-12-22', section);
    assert.equal(묶음.cards[a.id].observed.deadlineFix, undefined, section);
  }
});

test('공식 글 하나가 카드 하나: 제목이 다른 연장 · 취소 글은 공고번호가 같아도 처음 카드에 붙지 않고 새 카드로 남으며, 처음 카드의 마감은 그대로다', async () => {
  const { 합치기 } = await 부르기('lib/맞추기.mjs');
  const 번호 = { name: '공고번호', value: '제2026-301호', sourceUrl: 주소, quote: '공고 제2026-301호' };
  const 취소글 = (덧 = {}) => 공고({ title: '[취소] 디지털배움터 강사 인력풀 모집 공고 취소 안내', officialUrl: 'https://lll.synk-qa.kr/board/notice/350', deadline: null, facts: [번호, 정정('공고 취소 · 처음 공고 「2027년 디지털배움터 강사 인력풀 모집」')], ...덧 });
  const 연장글 = 공고({ title: '2027년 디지털배움터 강사 인력풀 모집 기간 연장 안내(영상 분야)', officialUrl: 'https://lll.synk-qa.kr/board/notice/351', deadline: '2026-12-27',
    facts: [{ name: '마감', value: '2026-12-27', sourceUrl: 'https://lll.synk-qa.kr/board/notice/351', quote: '영상 분야 접수 마감 2026. 12. 27.' }, 번호, 정정('영상 분야 마감 12-20 → 12-27 연장 · 처음 공고 「2027년 디지털배움터 강사 인력풀 모집」')] });
  for (const [이름, 정정글] of [['취소', 취소글()], ['연장', 연장글]]) {
    const 묶음 = { cards: {}, aliases: {} };
    const a = 합치기(묶음, 공고(), { who: 'gpt', now: 때(3) });
    const b = 합치기(묶음, 정정글, { who: 'gemini', now: 때(5) });
    assert.equal(b.새카드, true, `${이름}: 새 카드`);
    assert.notEqual(b.id, a.id, `${이름}: 처음 카드에 붙지 않는다`);
    assert.equal(묶음.cards[a.id].deadline, '2026-12-20', `${이름}: 처음 카드의 마감은 그대로다`);
    assert.equal(묶음.cards[a.id].facts.some((f) => f.name === '바뀐 점'), false, `${이름}: 처음 카드에는 바뀐 점이 붙지 않는다`);
    // 다음 날 Gemini가 처음 글을 다시 읽어도 처음 카드에만 붙는다.
    assert.equal(합치기(묶음, 공고(), { who: 'gemini', now: 때(6) }).id, a.id);
    assert.equal(Object.keys(묶음.cards).length, 2);
  }
  // 분야가 여럿인 처음 글이 한 카드일 때도, 처음 카드가 둘일 때도 같다(합침은 제목이 글자까지 같을 때만).
  const 둘 = { cards: {}, aliases: {} };
  합치기(둘, 공고(), { who: 'gpt', now: 때(3) });
  합치기(둘, 공고({ title: '2027년 디지털배움터 시니어 강사 인력풀 모집', officialUrl: 'https://lll.synk-qa.kr/board/notice/302' }), { who: 'gpt', now: 때(3, 1) });
  assert.equal(합치기(둘, 취소글(), { who: 'gemini', now: 때(5) }).새카드, true);
  assert.equal(Object.keys(둘.cards).length, 3);
  // 공모전 칸도 같다.
  const 넷 = { cards: {}, aliases: {} };
  const e = 합치기(넷, 공고({ section: 'contest' }), { who: 'gpt', now: 때(3) });
  assert.notEqual(합치기(넷, 취소글({ section: 'contest' }), { who: 'gemini', now: 때(5) }).id, e.id);
});

test('1단계 거르기: 강사 모집도 공식 원문에서 확인한 지난 마감은 지남이고, AI 조항 딱지는 공모전만 단다', async () => {
  const { 일단계 } = await 부르기('lib/거르기.mjs');
  const 오늘 = '2026-12-23';
  const 지난 = { ...공고(), facts: [{ name: '마감', value: '2026-12-20', sourceUrl: 주소, quote: '접수 기간: 2026. 12. 1. ~ 2026. 12. 20.', check: '확인됨', checkedUrl: 주소 }] };
  assert.equal(일단계(지난, { 오늘 }).status, 'expired');
  assert.equal(일단계({ ...공고(), deadline: null }, { 오늘 }).status, 'pending', '상시 모집(마감 없음)은 그대로 판정에 간다');
  assert.deepEqual(일단계({ ...공고(), deadline: '2027-01-10', aiClause: 'prohibited' }, { 오늘 }).labels, []);
  // 따로 올라온 연장 글 카드는 제 마감까지 남고, 마감 없는 취소 공지 카드는 판정에 간다(처음 카드만 제 마감에 「지남」).
  assert.equal(일단계({ ...공고(), deadline: '2026-12-27', facts: [{ name: '마감', value: '2026-12-27', sourceUrl: 주소, quote: '영상 분야 접수 마감 2026. 12. 27.', check: '확인됨', checkedUrl: 주소 }, 정정('영상 분야 연장')] }, { 오늘 }).status, 'pending');
  assert.equal(일단계({ ...공고(), deadline: null, facts: [정정('공고 취소')] }, { 오늘 }).status, 'pending');
});

test('판 만들기: 강사 모집 줄은 기관 이름표, 앞 사실 차례, 「제출 서류」 이름, 「지원 자격」을 쓴다', async () => {
  const { 줄만들기 } = await 부르기('lib/판만들기.mjs');
  const 사실 = (name, value) => ({ name, value, sourceUrl: 주소, quote: value });
  const card = {
    ...공고(), id: 'lecturer-aaaa', keys: [], sources: [], foundBy: ['gpt'], firstSeenAt: '2026-12-03T00:00:00.000Z', lastSeenAt: '2026-12-03T00:00:00.000Z', labels: [],
    facts: [사실('제출물', '지원서, 강의계획서'), 사실('강사료', '시간당 5만 원'), 사실('지역', '경기 수원시'), 사실('마감', '2026-12-20'), 사실('모집 분야', 'AI 기초'), 사실('강의 방식', '대면')],
  };
  const row = 줄만들기(card);
  assert.deepEqual(row.facts.map((f) => f.label), ['기관', '회차', '마감', '모집 분야', '지역', '강의 방식', '강사료', '제출 서류', '지원 자격']);
  assert.equal(row.facts.at(-1).value, '강의 경력 1년 이상');
  const 정정줄 = 줄만들기({ ...card, facts: [...card.facts, 사실('바뀐 점', '영상 분야 마감 12-20 → 12-27 연장')] });
  assert.deepEqual(정정줄.facts.slice(0, 4).map((f) => f.label), ['기관', '회차', '바뀐 점', '마감'], '바뀐 점이 앞 사실 맨 앞에 와서 잘리지 않는다');
  const 있음 = 줄만들기({ ...card, facts: [...card.facts, 사실('지원 자격', '관련 경력 2년')] });
  assert.equal(있음.facts.filter((f) => f.label === '지원 자격').length, 1, '같은 이름의 사실이 있으면 eligibility를 붙이지 않는다');
  // 값도 근거도 없는 빈 지원 자격 사실은 줄에 실리지 않으므로 eligibility를 대신 싣는다(GB4).
  const 빈자격 = 줄만들기({ ...card, facts: [...card.facts, { name: '지원 자격', value: null, sourceUrl: null, quote: null }] });
  assert.deepEqual(빈자격.facts.filter((f) => f.label === '지원 자격').map((f) => f.value), ['강의 경력 1년 이상']);
});

test('이미 수집한 공고: 선별은 강사 모집 목록을 known-lecturer.json에 쓰고, GPT · 그록 · Muse 요청문 끝에 「기관」으로 같은 꼬리가 붙는다(GA10)', async (t) => {
  const 뿌리 = 임시뿌리(t);
  const { 이미수집공모쓰기 } = await 부르기('lib/선별.mjs');
  const { 요청문만들기 } = await 부르기('lib/줄.mjs');
  const { 목록읽기 } = await 부르기('lib/목록.mjs');
  const cards = { a: { ...공고(), firstSeenAt: '2026-12-03T00:00:00.000Z', lastSeenAt: '2026-12-03T00:00:00.000Z' } };
  assert.equal(이미수집공모쓰기(뿌리, cards, 때(3), 'lecturer'), 1);
  assert.equal(JSON.parse(fs.readFileSync(path.join(뿌리, 'state', 'known-lecturer.json'), 'utf8')).items[0].org, '가상시 평생학습관');
  assert.equal(fs.existsSync(path.join(뿌리, 'state', 'known-contest.json')), false, '공모전 목록은 건드리지 않는다');
  const 일 = Object.fromEntries(목록읽기().map((j) => [j.id, j]));
  const 꼬리들 = [];
  for (const id of ['lecturer-gpt', 'lecturer-grok', 'lecturer-muse']) {
    const 글 = 요청문만들기(일[id], 때(4, 3), { 뿌리 });
    assert.match(글, /## 이미 수집한 공고/, id);
    assert.match(글, /- 2027년 디지털배움터 강사 인력풀 모집 \(기관: 가상시 평생학습관 · 회차: 2027/, id);
    const 꼬리 = 글.split('## 이미 수집한 공고').at(-1);
    assert.doesNotMatch(꼬리, /주최:/, id);
    assert.match(꼬리, /공고번호가 같아도 넣는다/, id);
    // 설계 넷째 회차 GA2 · GA3: 마감이 그대로인 정정(분야 추가 · 제목 고침)도 다시 넣고, 바뀐 점 목록에 분야 추가가 든다.
    assert.match(꼬리, /정정을 밝혔으면\(마감이 그대로여도\) 다시 넣고/, id);
    assert.match(꼬리, /`바뀐 점`은 그 글이 스스로 연장 · 추가 모집 · 분야 추가 · 취소 · 조기 마감 · 정정을 밝힐 때만/, id);
    assert.match(꼬리, /`deadline`을 `null`로 둔다/, id);
    assert.match(꼬리, /같은 글이면 글이 제목을 고쳤어도 아래 목록의 제목을 그대로 쓴다/, id);
    assert.doesNotMatch(꼬리, /글자 그대로|분야를 붙인 새 카드|같은 공고번호이거나|연장 · 추가 모집 · 취소/, id);
    꼬리들.push(꼬리);
  }
  assert.equal(new Set(꼬리들).size, 1, '세 일의 꼬리가 같다');
  const 웹 = 요청문만들기(일['lecturer-gemini'], 때(4, 23), { 뿌리 });
  assert.doesNotMatch(웹, /## 이미 수집한 공고/, '웹 태스크 일(서버가 부르지 않음)에는 붙이지 않는다');
  assert.equal(웹, fs.readFileSync(path.join(코드, '요청문/gemini-lecturer-gemini.md'), 'utf8'), '태스크 글은 저장소 파일 그대로다');
});

test('이미 수집한 공고(수집 서버 d 검수 GD4): 주소의 경로 · 질의값 대소문자만 다른 두 글은 둘 다 적고, 스킴 · 호스트 대소문자만 다르면 같은 글이다', async (t) => {
  const 뿌리 = 임시뿌리(t);
  const { 이미수집공모쓰기 } = await 부르기('lib/선별.mjs');
  const 목록 = () => JSON.parse(fs.readFileSync(path.join(뿌리, 'state', 'known-lecturer.json'), 'utf8')).items.map((x) => [x.url, x.deadline]);
  const 카드 = (officialUrl, deadline, 일) => ({ ...공고({ officialUrl, deadline }), lastSeenAt: new Date(때(일)).toISOString() });
  assert.equal(이미수집공모쓰기(뿌리, {
    a: 카드('https://lll.synk-qa.kr/notice/Ab1', '2026-12-20', 3),
    b: 카드('https://lll.synk-qa.kr/notice/ab1', '2026-12-24', 2),
    c: 카드('https://lll.synk-qa.kr/notice/view?id=Ab1', '2026-12-26', 2),
    d: 카드('https://lll.synk-qa.kr/notice/view?id=ab1', '2026-12-27', 1),
  }, 때(3), 'lecturer'), 4);
  assert.deepEqual(목록(), [
    ['https://lll.synk-qa.kr/notice/Ab1', '2026-12-20'], ['https://lll.synk-qa.kr/notice/ab1', '2026-12-24'],
    ['https://lll.synk-qa.kr/notice/view?id=Ab1', '2026-12-26'], ['https://lll.synk-qa.kr/notice/view?id=ab1', '2026-12-27'],
  ], '경로 · 질의값은 대소문자로 다른 글을 가리킬 수 있다');
  // 스킴 · 호스트는 대소문자를 가리지 않는다 — 더 나중에 본 카드 하나만 남고, 적힌 주소는 카드의 글 그대로다.
  assert.equal(이미수집공모쓰기(뿌리, {
    a: 카드('HTTPS://LLL.Synk-QA.kr/notice/Ab1', '2026-12-24', 3),
    b: 카드('https://lll.synk-qa.kr/notice/Ab1', '2026-12-20', 2),
  }, 때(3), 'lecturer'), 1);
  assert.deepEqual(목록(), [['HTTPS://LLL.Synk-QA.kr/notice/Ab1', '2026-12-24']]);
  // 주소로 읽지 못하는 글은 그대로 견준다(대소문자를 가린다).
  assert.equal(이미수집공모쓰기(뿌리, { a: 카드('게시판 Ab1', '2026-12-24', 3), b: 카드('게시판 ab1', '2026-12-20', 2) }, 때(3), 'lecturer'), 2);
});

test('걷은 규칙이 요청문 넷 · 조건표 · 맞추기에 남지 않고, 새 규칙은 모두 같은 말을 한다', () => {
  const 읽기 = (상대) => fs.readFileSync(path.join(코드, 상대), 'utf8');
  const 걷은말 = /분야마다 카드를 따로|글자 그대로|같은 기관의 같은 공고번호이거나|다른 살아 있는 카드가 없는|분야별 카드|처음 공고의 제목을 그대로 쓰고/;
  for (const 상대 of ['요청문/lecturer-gpt.md', '요청문/lecturer-grok.md', '요청문/lecturer-muse.md', '요청문/gemini-lecturer-gemini.md', '조건표/lecturer.md']) {
    assert.doesNotMatch(읽기(상대), 걷은말, 상대);
  }
  for (const 상대 of ['요청문/lecturer-gpt.md', '요청문/lecturer-grok.md', '요청문/lecturer-muse.md']) {
    const 글 = 읽기(상대);
    assert.match(글, /공고번호가 같아도 글이 다르면/, 상대);
    assert.match(글, /기관 · 제목 · 마감이 모두 같을 때만/, 상대);
    assert.match(글, /`deadline`을 `null`로 두고/, 상대);
    assert.match(글, /`바뀐 점`은 그 글이 스스로/, 상대);
    assert.match(글, /가장 늦은 마감/, 상대);
    assert.match(글, /같은 글을 다시 넣을 때는 글이 제목을 고쳤어도 목록에 적힌 제목을 그대로 쓴다/, 상대);
    assert.match(글, /정정을 밝혔으면\(마감이 그대로여도\) 다시 넣는다/, 상대);
    assert.match(글, /`바뀐 점`은 그 글이 스스로 연장 · 추가 모집 · 분야 추가 · 취소 · 조기 마감 · 정정이라고 밝힐 때만/, 상대);
    assert.doesNotMatch(글, /연장 · 추가 모집 · 취소/, `${상대}: 분야 추가가 빠진 옛 목록`);
  }
  const 웹 = 읽기('요청문/gemini-lecturer-gemini.md');
  for (const 말 of [/공고번호가 같아도 글이 다르면 따로/, /deadline을 null로 두고/, /`바뀐 점`은 그 글이 스스로/, /가장 늦은 마감/]) assert.match(웹, 말);
  assert.equal((웹.match(/연장 · 추가 모집 · 분야 추가 · 취소 · 조기 마감 · 정정/g) || []).length, 2, '웹 태스크 글의 바뀐 점 두 곳에 분야 추가가 든다');
  assert.doesNotMatch(웹, /연장 · 추가 모집 · 취소/);
  assert.doesNotMatch(읽기('lib/줄.mjs'), /연장 · 추가 모집 · 취소/);
  const 조건 = 읽기('조건표/lecturer.md');
  assert.match(조건, /기관 · 제목 · 마감이 모두 같은 카드/);
  assert.match(조건, /판정 틀의 일반 규칙/);
  assert.doesNotMatch(읽기('lib/맞추기.mjs'), /정정짝|덧붙인제목/);
});

// 서버가 받은 회차 기록(state/recovered/<일>@<날짜>T<시>-<분>.json, 회차마다 파일 하나)을 시험이 읽고 쓴다.
const 기록폴더 = (뿌리) => path.join(뿌리, 'state', 'recovered');
const 기록파일 = (뿌리, 열쇠) => path.join(기록폴더(뿌리), 열쇠.replace(/:(\d{2})$/, '-$1') + '.json');
const 기록 = (뿌리) => Object.fromEntries((fs.existsSync(기록폴더(뿌리)) ? fs.readdirSync(기록폴더(뿌리)) : [])
  .filter((f) => /^[a-z0-9-]+@\d{4}-\d{2}-\d{2}T\d{2}-\d{2}\.json$/.test(f))
  .map((f) => [f.replace(/T(\d{2})-(\d{2})\.json$/, 'T$1:$2'), JSON.parse(fs.readFileSync(path.join(기록폴더(뿌리), f), 'utf8'))]));
const 기록쓰기 = (뿌리, 열쇠, 값) => {
  fs.mkdirSync(기록폴더(뿌리), { recursive: true });
  fs.writeFileSync(기록파일(뿌리, 열쇠), typeof 값 === 'string' ? 값 : JSON.stringify(값));
};
const 기록지우기 = (뿌리) => fs.rmSync(기록폴더(뿌리), { recursive: true, force: true });

test('소식 문서: PC 대화 받기로 서버가 받은 회차(state/recovered/의 회차 파일)는 늦음이 아니라 돌았음이다', async (t) => {
  const 뿌리 = 임시뿌리(t);
  const { 상태문서 } = await 부르기('lib/상태.mjs');
  const { 목록읽기 } = await 부르기('lib/목록.mjs');
  const 일 = 목록읽기().filter((j) => j.id === 'lecturer-gemini');
  fs.writeFileSync(path.join(뿌리, 'state', 'lane-docs.json'), JSON.stringify({ lane: 'docs', state: 'idle', startedAt: '2026-12-18T00:00:00.000Z', runs: {}, history: [] }));
  const now = Date.parse('2026-12-20T12:00:00+09:00');
  const 행들 = () => 상태문서(뿌리, { 목록: 일, now }).jobs.map((j) => [j.scheduledAt, j.result, j.finishedAt]);
  assert.deepEqual(행들(), [['2026-12-19T23:00:00.000Z', 'late', null], ['2026-12-18T23:00:00.000Z', 'late', null]]);
  // 기록은 받은 때와 결과다. 새 공고가 없던 회차(empty)는 ok로 보이지 않는다(GA8).
  기록쓰기(뿌리, 'lecturer-gemini@2026-12-20T08:00', { at: '2026-12-20T00:25:00.000Z', status: 'ok' });
  기록쓰기(뿌리, 'lecturer-gemini@2026-12-19T08:00', { at: '2026-12-19T00:40:00.000Z', status: 'empty' });
  assert.deepEqual(행들(), [['2026-12-19T23:00:00.000Z', 'ok', '2026-12-20T00:25:00.000Z'], ['2026-12-18T23:00:00.000Z', 'empty', '2026-12-19T00:40:00.000Z']]);
  // 꼴이 틀린 파일, 받은 때 글 하나만 적힌 파일, 읽지 못하는 자리(폴더)는 받지 않은 회차다. 소식 문서는 그 파일을 비키거나 지우지 않는다.
  기록쓰기(뿌리, 'lecturer-gemini@2026-12-20T08:00', '"2026-12-20T00:25:00.000Z"');
  fs.rmSync(기록파일(뿌리, 'lecturer-gemini@2026-12-19T08:00'));
  fs.mkdirSync(기록파일(뿌리, 'lecturer-gemini@2026-12-19T08:00'));
  assert.deepEqual(행들(), [['2026-12-19T23:00:00.000Z', 'late', null], ['2026-12-18T23:00:00.000Z', 'late', null]]);
  assert.deepEqual(fs.readdirSync(기록폴더(뿌리)).sort(), ['lecturer-gemini@2026-12-19T08-00.json', 'lecturer-gemini@2026-12-20T08-00.json']);
  // 옛 공용 기록 파일(state/recovered.json)은 읽지 않는다 — 두 곳을 함께 읽어 한쪽을 고르지 않게.
  fs.writeFileSync(path.join(뿌리, 'state', 'recovered.json'), JSON.stringify({ version: 2, items: { 'lecturer-gemini@2026-12-19T08:00': { at: '2026-12-19T00:40:00.000Z', status: 'ok' } } }));
  assert.equal(행들()[1][1], 'late');
  const { 받은기록 } = await 부르기('lib/상태.mjs');
  assert.deepEqual(받은기록({ at: '2026-12-19T00:40:00.000Z', status: 'empty' }), { at: '2026-12-19T00:40:00.000Z', status: 'empty' });
  for (const 틀림 of [null, [], {}, '2026-12-20T00:25:00.000Z', { at: '어제' }, { at: '어제', status: 'ok' }, 7, { at: '2026-12-19T00:40:00.000Z' }, { at: '2026-12-19T00:40:00.000Z', status: 'failed' }]) assert.equal(받은기록(틀림), null, JSON.stringify(틀림));
});

test('소식 문서(수집 서버 d 검수 GD2): 문서 줄이 처음 돌기 전 회차도 PC 대화 받기로 서버가 받았으면 싣고, 받지 않은 그 앞 회차는 늦음으로 싣지 않는다', async (t) => {
  const 뿌리 = 임시뿌리(t);
  const { 상태문서 } = await 부르기('lib/상태.mjs');
  const { 목록읽기 } = await 부르기('lib/목록.mjs');
  const 일 = 목록읽기().filter((j) => j.id === 'lecturer-gemini');
  assert.equal(일[0].addedAt, '2026-12-19T00:00:00+09:00', '등록일(시험의 전제)');
  // 12월 21일 오전 9시에 문서 줄이 처음 돌고, 오전 10시 30분에 PC가 같은 날 오전 8시 회차를 넘겨 서버가 받았다.
  fs.writeFileSync(path.join(뿌리, 'state', 'lane-docs.json'), JSON.stringify({ lane: 'docs', state: 'idle', startedAt: '2026-12-21T00:00:00.000Z', runs: {}, history: [] }));
  const now = Date.parse('2026-12-21T10:30:00+09:00');
  const 행들 = () => 상태문서(뿌리, { 목록: 일, now }).jobs.map((j) => [j.scheduledAt, j.result, j.finishedAt]);
  assert.deepEqual(행들(), [], '받은 회차가 없으면 줄 시작 전 회차는 싣지 않는다');
  기록쓰기(뿌리, 'lecturer-gemini@2026-12-21T08:00', { at: '2026-12-21T01:30:00.000Z', status: 'ok' });
  assert.deepEqual(행들(), [['2026-12-20T23:00:00.000Z', 'ok', '2026-12-21T01:30:00.000Z']]);
  // 주말에 꺼져 있던 PC가 지난 회차도 넘기면 그 회차도 싣는다(등록일부터, 70시간 창 안).
  기록쓰기(뿌리, 'lecturer-gemini@2026-12-19T08:00', { at: '2026-12-21T01:31:00.000Z', status: 'empty' });
  assert.deepEqual(행들(), [['2026-12-20T23:00:00.000Z', 'ok', '2026-12-21T01:30:00.000Z'], ['2026-12-18T23:00:00.000Z', 'empty', '2026-12-21T01:31:00.000Z']]);
});

test('PC 대화 받기(수집 서버 d 검수 GD3): 받음 표에 열쇠만 있고 받은 때가 비었거나 깨진 회차는 받지 않은 회차라 다시 열고, 다음 적기 때 지운다', () => {
  const { missing, 받음적기, 받음읽기 } = require('../tools/수집서버/대화복구.cjs');
  const root = { path뿌리: 'info', 수요뿌리: 'content' };
  const now = Date.parse('2026-12-19T09:00:00+09:00');
  const 강사 = (done) => missing(root, now, () => true, done).filter((x) => x.section === 'lecturer').map((x) => x.key);
  const 열쇠 = 'lecturer-gemini@2026-12-19T08:00';
  for (const 깨진 of [null, '', '어제', 7, {}, []]) assert.deepEqual(강사({ [열쇠]: 깨진 }), [열쇠], JSON.stringify(깨진));
  assert.deepEqual(강사({ [열쇠]: '2026-12-19T00:30:00.000Z' }), [], '받은 때가 제대로 적힌 회차는 열지 않는다');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-receive-done-'));
  try {
    const file = path.join(dir, 'done.json');
    fs.writeFileSync(file, JSON.stringify({ version: 1, done: { [열쇠]: null } }));
    받음적기(['lecturer-gemini@2026-12-20T08:00'], Date.parse('2026-12-20T09:00:00+09:00'), file);
    assert.deepEqual(받음읽기(file), { 'lecturer-gemini@2026-12-20T08:00': '2026-12-20T00:00:00.000Z' }, '받은 때가 깨진 열쇠는 적을 때 지운다');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('PC 대화 받기: 강사 모집 회차는 45분에서 70시간까지 열고, 받았다고 적힌 회차와 등록 전 회차는 열지 않는다', () => {
  const { missing, 받은강사회차, 받음적기, 받음읽기 } = require('../tools/수집서버/대화복구.cjs');
  const root = { path뿌리: 'info', 수요뿌리: 'content' };
  const 강사 = (now, done = {}) => missing(root, now, () => true, done).filter((x) => x.section === 'lecturer').map((x) => x.key);
  assert.deepEqual(강사(Date.parse('2026-12-19T08:44:00+09:00')), [], '45분 전');
  assert.deepEqual(강사(Date.parse('2026-12-19T08:45:00+09:00')), ['lecturer-gemini@2026-12-19T08:00']);
  assert.deepEqual(강사(Date.parse('2026-12-21T09:00:00+09:00')), ['lecturer-gemini@2026-12-19T08:00', 'lecturer-gemini@2026-12-20T08:00', 'lecturer-gemini@2026-12-21T08:00'], '주말 동안 꺼져 있던 PC가 켜져도 지난 회차를 받는다');
  assert.deepEqual(강사(Date.parse('2026-12-22T07:00:00+09:00')), ['lecturer-gemini@2026-12-20T08:00', 'lecturer-gemini@2026-12-21T08:00'], '70시간 지난 회차는 열지 않는다');
  // 수집 서버 c 검수 GB6: 회차 뒤 70시간째까지 열고 그 1분 뒤에는 닫는다(12-19 08:00 회차의 경계는 12-22 06:00).
  assert.ok(강사(Date.parse('2026-12-22T06:00:00+09:00')).includes('lecturer-gemini@2026-12-19T08:00'), '70시간째까지 연다');
  assert.ok(!강사(Date.parse('2026-12-22T06:01:00+09:00')).includes('lecturer-gemini@2026-12-19T08:00'), '70시간을 넘으면 닫는다');
  assert.deepEqual(강사(Date.parse('2026-12-21T09:00:00+09:00'), { 'lecturer-gemini@2026-12-20T08:00': '2026-12-20T00:30:00.000Z' }), ['lecturer-gemini@2026-12-19T08:00', 'lecturer-gemini@2026-12-21T08:00']);
  assert.deepEqual(강사(Date.parse('2026-12-18T12:00:00+09:00')), [], '예약표에 넣기(addedAt) 전 회차는 열지 않는다');
  const 첫 = missing(root, Date.parse('2026-12-19T08:45:00+09:00'), () => true, {}).find((x) => x.section === 'lecturer');
  assert.equal(첫.label, 'lecturer-gemini', '태스크 이름 「SYNK 수집 · lecturer-gemini」');
  assert.deepEqual(받은강사회차({
    'lecturer-gemini@2026-12-19T08:00': 'accepted', 'lecturer-gemini@2026-12-20T08:00': 'duplicate', 'lecturer-gemini@2026-12-21T08:00': 'invalid',
    'content-gemini-0600@2026-12-21T06:00': 'accepted',
  }), ['lecturer-gemini@2026-12-19T08:00', 'lecturer-gemini@2026-12-20T08:00'], '받음 · 이미 받음인 강사 모집 회차만 적는다(깨진 회차는 다음 받기가 다시 연다)');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-receive-done-'));
  try {
    const file = path.join(dir, 'sub', 'done.json');
    받음적기(['lecturer-gemini@2026-12-19T08:00'], Date.parse('2026-12-19T09:00:00+09:00'), file);
    받음적기(['lecturer-gemini@2026-12-27T08:00'], Date.parse('2026-12-27T09:00:00+09:00'), file);
    assert.deepEqual(Object.keys(받음읽기(file)), ['lecturer-gemini@2026-12-27T08:00'], '7일 지난 기록은 지운다');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

// 새 Gemini 화면을 흉내 낸 작은 문서. 읽기 함수가 쓰는 것(querySelectorAll · querySelector · cloneNode · replaceWith · after · createTextNode ·
// textContent · innerText)만 둔다. 가짜 evaluate 대신 대화복구.cjs의 읽기 함수를 이 문서에서 그대로 돌린다(12-18 GA9).
// 화면 글(innerText)은 접힌 칸(숨김)의 글을 빼고 블록마다 줄을 바꿔 그때그때 셈한다 — 사본에서 코드 칸을 바꾸면 사본의 글도 바뀐다(카본 b A2).
const 블록 = new Set(['p', 'div', 'pre', 'li']);
class 글마디 {
  constructor(글) { this.글 = 글; this.parent = null; }
  get textContent() { return this.글; }
  cloneNode() { return new 글마디(this.글); }
}
class 요소 {
  constructor(tag, kids = [], { 숨김 = false } = {}) {
    this.tag = tag; this.kids = []; this.parent = null; this.숨김 = 숨김;
    for (const k of kids) this.붙이기(typeof k === 'string' ? new 글마디(k) : k);
  }
  붙이기(k) { k.parent = this; this.kids.push(k); }
  get textContent() { return this.kids.map((k) => k.textContent).join(''); }
  get innerText() { return this.숨김 ? '' : this.kids.map((k) => (k instanceof 요소 ? k.innerText + (블록.has(k.tag) ? '\n' : '') : k.textContent)).join(''); }
  // 브라우저처럼 deep을 빼거나 거짓으로 주면 자식 없는 빈 마디를 돌려준다(수집 서버 c 검수 카본 B2: 읽기 함수가 true를 빠뜨리면 시험이 잡는다).
  cloneNode(deep = false) { const c = new 요소(this.tag, [], { 숨김: this.숨김 }); if (deep) for (const k of this.kids) c.붙이기(k.cloneNode(true)); return c; }
  *아래() { for (const k of this.kids) if (k instanceof 요소) { yield k; yield* k.아래(); } }
  querySelectorAll(sel) { const 이름 = sel.split(',').map((x) => x.trim()); return [...this.아래()].filter((e) => 이름.includes(e.tag)); }
  querySelector(sel) { return this.querySelectorAll(sel)[0] ?? null; }
  replaceWith(n) { const p = this.parent; p.kids.splice(p.kids.indexOf(this), 1, n); n.parent = p; this.parent = null; }
  after(n) { const p = this.parent; p.kids.splice(p.kids.indexOf(this) + 1, 0, n); n.parent = p; }
}
// 새 화면의 답 하나: JSON은 접힌 코드 칸(code-block > pre > code)에 있고 화면 글(innerText)에는 「JSON」 한 낱말만 보인다.
const 새화면답 = (key, json, { 끝 = true } = {}) => new 요소('model-response', [
  new 요소('p', [`SYNK-COLLECT-BEGIN ${key}`]),
  new 요소('code-block', [new 요소('div', ['JSON']), new 요소('pre', [new 요소('code', [json])], { 숨김: true })]),
  ...(끝 ? [new 요소('p', [`SYNK-COLLECT-END ${key}`])] : []),
]);
const 가리기주소 = pathToFileURL(path.join(코드, 'lib', '가리기.mjs')).href;
// 판정을 주면 조건 함수의 답(참 · 거짓)과 시간이 다 된 것('시간 초과')을 차례로 적고, 불림을 주면 기다림을 부른 인자(받을 회차 열쇠들)를 적는다
// (수집 서버 d 검수 GPT B3: 기다림이 어떤 글에서 끝나고 일마다 몇 번 불리는지까지 본다).
const 대화읽기 = async (t, 답들, keys, 꼴, { 늦게 = [], 판정 = [], 불림 = [], 이동, 누름 = [], 기다림 = [], 새판 = false } = {}) => {
  const { collect } = require('../tools/수집서버/대화복구.cjs');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-chat-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const 전 = globalThis.document;
  globalThis.document = { querySelectorAll: (sel) => (sel === (새판 ? '[data-test-id="model-response"][data-turn-status="settled"]' : 'model-response') ? 답들 : []), createTextNode: (글) => new 글마디(글) };
  const page = {
    goto: async (url) => { page.href = 이동 ?? url; }, url: async () => page.href,
    waitForSelector: async (s) => { 기다림.push(s); }, click: async (s) => { 누름.push(s); },
    // 실제처럼 조건 함수를 문서에 돌리고, 끝 표식이 없으면 시간이 다 된 것으로 던진다. 늦게 줄 답이 있으면 첫 판정이 거짓일 때 화면에 더하고
    // 다시 본다(기다리는 사이에 늦게 그려지는 답, 수집 서버 c 검수 GB3).
    waitForFunction: async (fn, arg) => {
      불림.push(arg);
      const 처음 = fn(arg);
      판정.push(처음);
      if (처음) return;
      if (늦게.length) { 답들.push(...늦게.splice(0)); const 다시 = fn(arg); 판정.push(다시); if (다시) return; }
      판정.push('시간 초과');
      throw Error('Timeout 25000ms exceeded');
    },
    evaluate: async (fn) => fn(),
  };
  const file = path.join(dir, 'data.json');
  const items = keys.map((d) => ({ slot: 8, label: 'lecturer-gemini', key: `lecturer-gemini@${d}`, section: 'lecturer' }));
  try { await collect(async (name, options) => {
    assert.equal(options.profileId, 'Profile 7');
    return { page: () => page, finish: async () => {} };
  }, items, file, 꼴, 가리기주소); }
  finally { if (전 === undefined) delete globalThis.document; else globalThis.document = 전; }
  return JSON.parse(fs.readFileSync(file, 'utf8'));
};

test('PC 대화 받기: 로그인한 프로필의 예약 단추와 대화 단추를 차례로 기다리고 누른다', async (t) => {
  const 누름 = [], 기다림 = [];
  await 대화읽기(t, [], ['2026-12-19T08:00'], undefined, { 누름, 기다림 });
  const 단추 = ['loc=role:button[name*="SYNK 수집 · lecturer-gemini"]', 'loc=role:button[name="Go to chat"]'];
  assert.deepEqual(기다림, 단추);
  assert.deepEqual(누름, 단추);
});

test('PC 대화 받기: 다른 계정이나 로그인 화면으로 이동하면 같은 이름의 예약이 보여도 열지 않는다', async (t) => {
  for (const 이동 of ['https://gemini.google.com/u/0/scheduled', 'https://accounts.google.com/u/8/scheduled']) {
    const 누름 = [];
    const 답 = await 대화읽기(t, [], ['2026-12-19T08:00'], undefined, { 이동, 누름 });
    assert.deepEqual(누름, []);
    assert.deepEqual(답, { data: [], failed: 1, unreadable: 0, unseen: 0 });
  }
});

test('PC 대화 받기(GA9 · GB1): 새 Gemini 화면의 접힌 코드 칸 속 JSON을 실제 읽기 함수로 읽고, 카드 스키마에 없는 칸(연락처 같은)은 넘기지 않는다', async (t) => {
  const 꼴 = JSON.parse(fs.readFileSync(path.join(코드, '카드스키마.json'), 'utf8'));
  const 카드 = { ...공고(), contact: '담당 주무관 010-0000-0000', facts: [{ ...공고().facts[0], phone: '010-0000-0000' }, 공고().facts[1]] };
  const 좋은 = JSON.stringify({ report: '공고 하나', unavailable: ['한 곳은 열리지 않음'], cards: [카드], debug: { 원문: '전체 글' } });
  const 새판 = await 대화읽기(t, [새화면답('lecturer-gemini@2026-12-19T08:00', 좋은)], ['2026-12-19T08:00'], 꼴, { 새판:true });
  assert.equal(새판.data.length, 1);
  const 답 = await 대화읽기(t, [
    새화면답('lecturer-gemini@2026-12-19T08:00', 좋은),
    새화면답('lecturer-gemini@2026-12-20T08:00', '{"cards":[', { 끝: false }), // 둘째 회차는 끝 표식이 잘렸다
  ], ['2026-12-19T08:00', '2026-12-20T08:00'], 꼴);
  assert.deepEqual(답, { data: [['lecturer-gemini@2026-12-19T08-00.json', { report: '공고 하나', unavailable: ['한 곳은 열리지 않음'], cards: [공고()] }]], failed: 0, unreadable: 1, unseen: 0 });
});

test('PC 대화 받기(GB3): 끝 표식을 기다리다 시간이 다 돼도 읽어서, 시작 표식만 보이는 회차는 읽지 못함으로 세고 아무 회차도 안 보일 때만 실패로 센다', async (t) => {
  const 잘린 = await 대화읽기(t, [새화면답('lecturer-gemini@2026-12-20T08:00', '{"cards":[', { 끝: false })], ['2026-12-20T08:00']);
  assert.deepEqual(잘린, { data: [], failed: 0, unreadable: 1, unseen: 0 });
  const 없음 = await 대화읽기(t, [new 요소('model-response', [new 요소('p', ['오늘은 조사를 마치지 못했습니다.'])])], ['2026-12-20T08:00']);
  assert.deepEqual(없음, { data: [], failed: 1, unreadable: 0, unseen: 1 });
});

test('PC 대화 받기(GB5): 받기는 한 번에 하나만 돈다. 다른 받기가 잡은 잠금이면 기다리지 않고 null이고, 풀면 다시 잡히며, 10분 넘은 잠금은 치운다', () => {
  const { 받기잠금 } = require('../tools/수집서버/대화복구.cjs');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-receive-lock-'));
  try {
    const file = path.join(dir, 'sub', 'gemini-receive-done.json.lock');
    const 풀기 = 받기잠금(file);
    assert.equal(typeof 풀기, 'function');
    assert.equal(받기잠금(file), null, '잡혀 있으면 넘어간다');
    풀기();
    assert.equal(fs.existsSync(file), false);
    assert.equal(typeof 받기잠금(file), 'function', '풀면 다시 잡힌다');
    assert.equal(typeof 받기잠금(file, Date.now() + 11 * 60000), 'function', '10분 넘은 잠금은 멈춘 받기가 남긴 것이라 치운다');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('정정 마감(코드 검수 GA1 · GA3): 같은 글이 상시 분야를 더한 정정은 빈 마감도 값이라 아는 날짜를 이기고, 옛 마감 사실은 빠지며 모집 분야는 정정 쪽을 따른다', async () => {
  const { 합치기 } = await 부르기('lib/맞추기.mjs');
  const 묶음 = { cards: {}, aliases: {} };
  const a = 합치기(묶음, 공고({ facts: [...공고().facts, { name: '모집 분야', value: 'AI 기초', sourceUrl: 주소, quote: 'AI 기초' }] }), { who: 'gpt', now: 때(3) });
  합치기(묶음, 공고({ deadline: null, facts: [{ name: '모집 분야', value: 'AI 기초(12-20 마감), AI 영상(상시)', sourceUrl: 주소, quote: 'AI 영상 분야는 상시 모집합니다' }, 정정('분야 추가 · AI 영상 상시 모집')] }), { who: 'grok', now: 때(5) });
  const card = 묶음.cards[a.id];
  assert.equal(Object.keys(묶음.cards).length, 1, '같은 글은 한 카드다');
  assert.equal(card.deadline, null, '상시 분야가 생기면 카드 마감은 상시다');
  assert.equal(card.facts.some((f) => f.name === '마감'), false, '이긴 마감과 다른 옛 마감 사실은 뺀다');
  assert.equal(card.facts.find((f) => f.name === '모집 분야').value, 'AI 기초(12-20 마감), AI 영상(상시)');
  assert.ok(card.facts.some((f) => f.name === '바뀐 점'));
  assert.deepEqual([card.observed.deadlineFix, card.observed.deadlineFixAt], [true, new Date(때(5)).toISOString()]);
  // 정정이 아닌 관측이 옛 글의 마감을 다시 보아도 상시가 남는다.
  합치기(묶음, 공고(), { who: 'gemini', now: 때(6) });
  assert.equal(card.deadline, null);
  assert.equal(card.facts.some((f) => f.name === '마감'), false);
  assert.equal(card.facts.find((f) => f.name === '모집 분야').value, 'AI 기초(12-20 마감), AI 영상(상시)');
});

test('정정 마감(코드 검수 GA2): 정정끼리는 정정을 늦게 본 쪽이 이기고, 합치는 차례가 달라도 마감 · 사실 「마감」 · 정정 때가 같다', async () => {
  const { 합치기 } = await 부르기('lib/맞추기.mjs');
  const 마감사실 = (v) => ({ name: '마감', value: v, sourceUrl: 주소, quote: v });
  const 글들 = {
    G: [공고({ deadline: '2026-12-20', facts: [마감사실('2026-12-20')] }), 때(20, 23)], // 옛 글을 가장 늦게 다시 본 일반 관측
    C1: [공고({ deadline: '2026-12-27', facts: [마감사실('2026-12-27'), 정정('마감 연장 12-20 → 12-27')] }), 때(18, 23)],
    C2: [공고({ deadline: '2026-12-31', facts: [마감사실('2026-12-31'), 정정('마감 재연장 12-27 → 12-31')] }), 때(19, 23)],
  };
  for (const 차례 of [['G', 'C1', 'C2'], ['C2', 'G', 'C1'], ['C1', 'C2', 'G'], ['G', 'C2', 'C1'], ['C2', 'C1', 'G']]) {
    const 묶음 = { cards: {}, aliases: {} };
    for (const k of 차례) 합치기(묶음, 글들[k][0], { who: 'gpt', now: 글들[k][1] });
    const cards = Object.values(묶음.cards), 이름 = 차례.join('>');
    assert.equal(cards.length, 1, 이름);
    assert.equal(cards[0].deadline, '2026-12-31', 이름);
    assert.equal(cards[0].facts.find((f) => f.name === '마감').value, '2026-12-31', 이름);
    assert.equal(cards[0].observed.deadlineFixAt, new Date(때(19, 23)).toISOString(), 이름);
  }
});

test('정정 마감(카본 A2): 정정 카드에 늦게 붙은 일반 관측이 마감 없이 「상시 모집」 사실을 보내도 카드 마감과 사실 「마감」이 갈리지 않는다', async () => {
  const { 합치기 } = await 부르기('lib/맞추기.mjs');
  const 묶음 = { cards: {}, aliases: {} };
  const a = 합치기(묶음, 공고({ deadline: '2026-12-27', facts: [{ name: '마감', value: '2026-12-27', sourceUrl: 주소, quote: '12. 27.까지 연장합니다' }, 정정('마감 연장 12-20 → 12-27')] }), { who: 'gpt', now: 때(5) });
  합치기(묶음, 공고({ deadline: null, facts: [{ name: '마감', value: '상시 모집', sourceUrl: 주소, quote: '상시 모집' }] }), { who: 'gemini', now: 때(6) });
  const card = 묶음.cards[a.id];
  assert.equal(card.deadline, '2026-12-27');
  assert.deepEqual(card.facts.filter((f) => f.name === '마감').map((f) => f.value), ['2026-12-27']);
  // 이긴 정정 쪽에 사실 「마감」이 없으면, 진 쪽의 다른 날짜 사실은 남지 않는다.
  const 둘 = { cards: {}, aliases: {} };
  const b = 합치기(둘, 공고(), { who: 'gpt', now: 때(3) });
  합치기(둘, 공고({ deadline: '2026-12-27', facts: [정정('마감 연장 12-20 → 12-27')] }), { who: 'grok', now: 때(5) });
  assert.equal(둘.cards[b.id].deadline, '2026-12-27');
  assert.equal(둘.cards[b.id].facts.some((f) => f.name === '마감'), false);
});

test('사실 한도(GA7 · 카본 A1): 사실이 16개로 찬 카드에 정정이 붙거나 17개 넘는 정정 카드가 들어와도 「바뀐 점」 · 「마감」 · 「모집 분야」는 남는다', async () => {
  const { 합치기 } = await 부르기('lib/맞추기.mjs');
  const 많은 = Array.from({ length: 14 }, (_, i) => ({ name: `덧사실${i}`, value: `값${i}`, sourceUrl: 주소, quote: `값${i}` }));
  const 묶음 = { cards: {}, aliases: {} };
  const a = 합치기(묶음, 공고({ facts: [...공고().facts, ...많은] }), { who: 'gpt', now: 때(3) });
  assert.equal(묶음.cards[a.id].facts.length, 16);
  합치기(묶음, 공고({ deadline: '2026-12-27', facts: [{ name: '마감', value: '2026-12-27', sourceUrl: 주소, quote: '연장' }, { name: '모집 분야', value: 'AI 기초, AI 영상', sourceUrl: 주소, quote: '영상 분야 추가' }, 정정('분야 추가 · 마감 연장')] }), { who: 'grok', now: 때(5) });
  const card = 묶음.cards[a.id];
  assert.equal(card.facts.length, 16);
  assert.deepEqual(['바뀐 점', '마감', '모집 분야'].map((n) => card.facts.find((f) => f.name === n)?.value), ['분야 추가 · 마감 연장', '2026-12-27', 'AI 기초, AI 영상']);
  const 둘 = { cards: {}, aliases: {} };
  const b = 합치기(둘, 공고({ facts: [...공고().facts, ...많은, { name: '모집 분야', value: 'AI', sourceUrl: 주소, quote: 'AI' }, 정정('분야 추가')] }), { who: 'gpt', now: 때(3) });
  const 새 = 둘.cards[b.id].facts;
  assert.equal(새.length, 16);
  assert.ok(['바뀐 점', '마감', '모집 분야'].every((n) => 새.some((f) => f.name === n)), 새.map((f) => f.name).join());
});

test('다른 글(설계 넷째 회차 GA1): 제목 · 공고번호가 같아도 공식 글 주소와 마감이 모두 다르면 따로 올라온 글이라 합치지 않고, 주소만 다르고 마감이 같으면 포털 사본이라 합친다', async () => {
  const { 합치기 } = await 부르기('lib/맞추기.mjs');
  const 연장주소 = 'https://lll.synk-qa.kr/board/notice/360';
  const 원글 = 공고({ deadline: '2026-12-27', facts: [{ name: '마감', value: '2026-12-27', sourceUrl: 주소, quote: 'AI 분야 접수 마감 2026. 12. 27.' }, 공고().facts[1]] });
  const 연장 = 공고({ officialUrl: 연장주소, deadline: '2026-12-24', facts: [
    { name: '마감', value: '2026-12-24', sourceUrl: 연장주소, quote: '영상 분야 접수 마감 2026. 12. 24.' }, { ...공고().facts[1], sourceUrl: 연장주소 },
    정정('영상 분야 마감 12-20 → 12-24 연장 · 처음 공고 「2027년 디지털배움터 강사 인력풀 모집」', { sourceUrl: 연장주소 })] });
  for (const 차례 of [[원글, 연장], [연장, 원글]]) {
    const 묶음 = { cards: {}, aliases: {} };
    const ids = 차례.map((c, i) => 합치기(묶음, c, { who: 'gpt', now: 때(3 + i) }).id);
    assert.notEqual(ids[0], ids[1]);
    const 마감들 = Object.values(묶음.cards).map((c) => c.deadline).sort();
    assert.deepEqual(마감들, ['2026-12-24', '2026-12-27'], '열린 AI 분야의 마감이 부분 연장 글에 덮이지 않는다');
  }
  const 셋 = { cards: {}, aliases: {} };
  const e = 합치기(셋, 공고(), { who: 'gpt', now: 때(3) });
  assert.equal(합치기(셋, 공고({ officialUrl: 'https://www.synk-qa.kr/notice/77' }), { who: 'muse', now: 때(4) }).id, e.id);
  assert.equal(Object.keys(셋.cards).length, 1);
});

// 서버 대화 받기(lib/대화복구.mjs)를 서버처럼 돌린다: 수집 서버 폴더에서 stdin 모듈로, 앞에 apply · data와 시험용 뿌리 · 지금을 둔다(카본 A4).
// 앞글을 주면 --import로 먼저 돌린다(링크가 막힌 곳을 흉내 낸다).
const 복구글 = fs.readFileSync(path.join(코드, 'lib', '대화복구.mjs'), 'utf8');
const 서버복구 = (뿌리, data, { now, apply = true, 앞글 = null }) => new Promise((풀림, 막힘) => {
  const 인자 = [...(앞글 ? ['--import', 'data:text/javascript,' + encodeURIComponent(앞글)] : []), '--input-type=module', '-'];
  const 자식 = spawn(process.execPath, 인자, { cwd: 코드, windowsHide: true });
  let 밖 = '', 오류 = '';
  자식.stdout.on('data', (d) => { 밖 += d; });
  자식.stderr.on('data', (d) => { 오류 += d; });
  자식.on('error', 막힘);
  자식.on('close', (code) => 풀림({ code, 답: code === 0 ? JSON.parse(밖) : null, 오류 }));
  자식.stdin.end(`const apply=${apply},data=${JSON.stringify(data)},뿌리=${JSON.stringify(뿌리)},지금=${now};\n` + 복구글);
});
const 복구뿌리 = (t) => { const 뿌리 = 임시뿌리(t); fs.mkdirSync(path.join(뿌리, 'inbox', 'docs'), { recursive: true }); return 뿌리; };
const 회차 = (d, 덧 = {}) => [`lecturer-gemini@${d}T08-00.json`, { report: '공고 하나', unavailable: [], cards: [공고(덧)] }];
const 받은날 = Date.parse('2026-12-19T09:00:00+09:00');
const 수신함 = (뿌리) => path.join(뿌리, 'inbox', 'docs');
/** 받기가 남긴 점 임시 파일(수신함과 기록 폴더) */
const 임시파일 = (뿌리) => [수신함(뿌리), 기록폴더(뿌리)].flatMap((d) => (fs.existsSync(d) ? fs.readdirSync(d) : []).filter((f) => f.startsWith('.')));

test('서버 대화 받기(카본 A4 · GA6 · GA8): 받은 회차는 수신함에 넣고 회차 파일에 받은 때와 결과를 적으며, 다시 오면 이미 받음이다. 원문을 붙인 뒤 기록 전에 멈춘 회차는 기록을 붙인다', async (t) => {
  const 뿌리 = 복구뿌리(t);
  const 첫 = await 서버복구(뿌리, [회차('2026-12-19')], { now: 받은날 });
  assert.equal(첫.code, 0, 첫.오류);
  assert.deepEqual([첫.답.accepted, 첫.답.cards, 첫.답.results], [1, 1, { 'lecturer-gemini@2026-12-19T08:00': 'accepted' }]);
  const 수신 = fs.readdirSync(수신함(뿌리));
  assert.equal(수신.length, 1);
  assert.match(수신[0], /^lecturer-gemini-.+-recovery\.json$/);
  const 원 = JSON.parse(fs.readFileSync(path.join(수신함(뿌리), 수신[0]), 'utf8'));
  assert.deepEqual([원.section, 원.status, 원.cards.length, 원.usage.block], ['lecturer', 'ok', 1, 'lecturer-gemini@2026-12-19T08:00']);
  assert.deepEqual(기록(뿌리), { 'lecturer-gemini@2026-12-19T08:00': { at: new Date(받은날).toISOString(), status: 'ok' } });
  assert.deepEqual(fs.readdirSync(path.join(뿌리, 'state')), ['recovered'], '공용 기록 파일도 잠금도 만들지 않는다');
  assert.deepEqual(임시파일(뿌리), [], '임시 파일을 남기지 않는다');
  const 둘 = await 서버복구(뿌리, [회차('2026-12-19')], { now: 받은날 + 60000 });
  assert.deepEqual(둘.답.results, { 'lecturer-gemini@2026-12-19T08:00': 'duplicate' });
  assert.equal(fs.readdirSync(수신함(뿌리)).length, 1);
  assert.equal(기록(뿌리)['lecturer-gemini@2026-12-19T08:00'].at, new Date(받은날).toISOString(), '있는 기록을 고쳐 쓰지 않는다');
  // 원문을 붙인 뒤 기록 전에 멈춘 회차(기록 없음): 다시 오면 이미 받음이고 기록을 붙인다(결과는 그 원문의 것).
  fs.rmSync(기록파일(뿌리, 'lecturer-gemini@2026-12-19T08:00'));
  const 셋 = await 서버복구(뿌리, [회차('2026-12-19')], { now: 받은날 + 120000 });
  assert.deepEqual(셋.답.results, { 'lecturer-gemini@2026-12-19T08:00': 'duplicate' });
  assert.deepEqual(기록(뿌리), { 'lecturer-gemini@2026-12-19T08:00': { at: new Date(받은날 + 120000).toISOString(), status: 'ok' } });
  assert.equal(fs.readdirSync(수신함(뿌리)).length, 1);
  // 새 공고가 없던 회차는 결과 empty로 적는다(소식 문서가 ok로 보이지 않게).
  const 넷 = await 서버복구(뿌리, [[`lecturer-gemini@2026-12-18T08-00.json`, { report: '새 공고 없음', unavailable: [], cards: [] }]], { now: 받은날 + 180000 });
  assert.deepEqual([넷.답.accepted, 넷.답.empty], [1, 1]);
  assert.equal(기록(뿌리)['lecturer-gemini@2026-12-18T08:00'].status, 'empty');
});

test('서버 대화 받기(GA5 · 설계 검토): 꼴이 틀린 회차 파일은 옆 이름으로 비키고 다시 받으며, 회차 파일을 읽지 못하면 수신함에도 기록에도 쓰지 않고 멈춘다', async (t) => {
  const 뿌리 = 복구뿌리(t);
  기록쓰기(뿌리, 'lecturer-gemini@2026-12-19T08:00', '{"at":');
  const r = await 서버복구(뿌리, [회차('2026-12-19')], { now: 받은날 });
  assert.equal(r.code, 0, r.오류);
  assert.equal(r.답.accepted, 1);
  const 비킨 = fs.readdirSync(기록폴더(뿌리)).filter((f) => f.startsWith('lecturer-gemini@2026-12-19T08-00.json.깨짐-'));
  assert.equal(비킨.length, 1, '깨진 파일을 남겨 둔다');
  assert.equal(fs.readFileSync(path.join(기록폴더(뿌리), 비킨[0]), 'utf8'), '{"at":');
  assert.deepEqual(기록(뿌리), { 'lecturer-gemini@2026-12-19T08:00': { at: new Date(받은날).toISOString(), status: 'ok' } });
  // 읽지 못하는 회차 파일(같은 이름의 폴더): 아무것도 쓰지 않고, 비키지도 않고 멈춘다.
  const 뿌리2 = 복구뿌리(t);
  fs.mkdirSync(기록파일(뿌리2, 'lecturer-gemini@2026-12-19T08:00'), { recursive: true });
  const r2 = await 서버복구(뿌리2, [회차('2026-12-19')], { now: 받은날 });
  assert.notEqual(r2.code, 0);
  assert.deepEqual(fs.readdirSync(수신함(뿌리2)), [], '수신함에 넣지 않는다');
  assert.deepEqual(fs.readdirSync(기록폴더(뿌리2)), ['lecturer-gemini@2026-12-19T08-00.json']);
});

test('서버 대화 받기(수집 서버 c 검수 GC4): 깨진 회차 파일을 비키는 사이 다른 받기가 먼저 비키고 바른 기록을 붙였으면, 옮긴 바른 기록을 제 이름으로 되돌리고 이미 받음으로 친다. 거듭 바뀌면 비키지 않고 멈춘다', async (t) => {
  const 바른 = { at: '2026-12-19T00:30:00.000Z', status: 'ok' };
  // stat과 rename 사이: 다른 받기가 깨진 파일을 먼저 비키고 바른 기록을 붙인다(첫 비키기 직전에 한 번).
  const 끼어들기 = `import fs from 'node:fs';const 원래=fs.renameSync;let 한번=false;fs.renameSync=function(a,b,...r){if(!한번&&String(b).includes('.깨짐-')){한번=true;원래.call(fs,a,a+'.깨짐-남');fs.writeFileSync(a,${JSON.stringify(JSON.stringify(바른))});}return 원래.call(this,a,b,...r)};`;
  const 뿌리 = 복구뿌리(t);
  기록쓰기(뿌리, 'lecturer-gemini@2026-12-19T08:00', '{"at":');
  const r = await 서버복구(뿌리, [회차('2026-12-19')], { now: 받은날, 앞글: 끼어들기 });
  assert.equal(r.code, 0, r.오류);
  assert.deepEqual(r.답.results, { 'lecturer-gemini@2026-12-19T08:00': 'duplicate' }, '바른 기록이 붙은 회차는 이미 받음이다');
  assert.deepEqual(기록(뿌리), { 'lecturer-gemini@2026-12-19T08:00': 바른 }, '바른 기록이 제 이름에 남는다');
  assert.deepEqual(fs.readdirSync(수신함(뿌리)), [], '받지 않은 회차로 치고 원문을 다시 넣지 않는다');
  assert.deepEqual(fs.readdirSync(기록폴더(뿌리)).sort(), ['lecturer-gemini@2026-12-19T08-00.json', 'lecturer-gemini@2026-12-19T08-00.json.깨짐-남'], '다른 받기가 비킨 깨진 파일만 옆에 남는다');
  // 읽는 사이 이름의 파일이 거듭 다른 파일로 바뀌면 비키지 않고 아무것도 쓰지 않고 멈춘다.
  const 바뀜 = "import fs from 'node:fs';const 원래=fs.statSync;let n=0;fs.statSync=function(p,...r){const s=원래.call(fs,p,...r);return s&&String(p).endsWith('08-00.json')?Object.assign(Object.create(Object.getPrototypeOf(s)),s,{ino:-(++n)}):s};";
  const 뿌리2 = 복구뿌리(t);
  기록쓰기(뿌리2, 'lecturer-gemini@2026-12-19T08:00', '{"at":');
  const r2 = await 서버복구(뿌리2, [회차('2026-12-19')], { now: 받은날, 앞글: 바뀜 });
  assert.notEqual(r2.code, 0);
  assert.match(r2.오류, /거듭 바뀐다/);
  assert.deepEqual(fs.readdirSync(기록폴더(뿌리2)), ['lecturer-gemini@2026-12-19T08-00.json'], '비키지 않는다');
  assert.equal(fs.readFileSync(기록파일(뿌리2, 'lecturer-gemini@2026-12-19T08:00'), 'utf8'), '{"at":');
  assert.deepEqual(fs.readdirSync(수신함(뿌리2)), []);
});

test('서버 대화 받기(설계 검토 · GA4): 두 받기가 같은 회차를 함께 보내면 원문 하나, 기록 하나에 받음 하나와 이미 받음 하나이고, 다른 회차를 함께 보내면 둘 다 남는다', async (t) => {
  for (let 번 = 0; 번 < 3; 번 += 1) {
    const 뿌리 = 복구뿌리(t);
    const 답들 = await Promise.all([서버복구(뿌리, [회차('2026-12-19')], { now: 받은날 }), 서버복구(뿌리, [회차('2026-12-19')], { now: 받은날 + 1000 })]);
    for (const 답 of 답들) assert.equal(답.code, 0, 답.오류);
    assert.deepEqual(답들.map((답) => 답.답.results['lecturer-gemini@2026-12-19T08:00']).sort(), ['accepted', 'duplicate']);
    assert.equal(fs.readdirSync(수신함(뿌리)).filter((f) => f.endsWith('-recovery.json')).length, 1);
    assert.deepEqual(Object.keys(기록(뿌리)), ['lecturer-gemini@2026-12-19T08:00']);
    assert.deepEqual(임시파일(뿌리), []);
  }
  const 뿌리 = 복구뿌리(t);
  const [가, 나] = await Promise.all([서버복구(뿌리, [회차('2026-12-18')], { now: 받은날 }), 서버복구(뿌리, [회차('2026-12-19')], { now: 받은날 })]);
  assert.equal(가.code, 0, 가.오류);
  assert.equal(나.code, 0, 나.오류);
  assert.deepEqual(Object.keys(기록(뿌리)).sort(), ['lecturer-gemini@2026-12-18T08:00', 'lecturer-gemini@2026-12-19T08:00']);
});

test('서버 대화 받기(수집 서버 c 검수 GB1): 같은 회차에 다른 공고 둘과 빈 답이 함께 와도 받음은 하나이고, 받은 쪽의 원문이 덮이지 않고 남으며 기록의 결과는 남은 원문의 결과다', async (t) => {
  const 열쇠 = 'lecturer-gemini@2026-12-19T08:00';
  const 보낼 = [
    회차('2026-12-19', { title: '가상구 AI 교육 강사 모집', officialUrl: 'https://lll.synk-qa.kr/board/notice/381' }),
    ['lecturer-gemini@2026-12-19T08-00.json', { report: '새 공고 없음', unavailable: [], cards: [] }],
    회차('2026-12-19', { title: '가상시 영상 강사 위촉', officialUrl: 'https://lll.synk-qa.kr/board/notice/382' }),
  ];
  for (let 번 = 0; 번 < 3; 번 += 1) {
    const 뿌리 = 복구뿌리(t);
    const 답들 = await Promise.all(보낼.map((x, i) => 서버복구(뿌리, [x], { now: 받은날 + i * 1000 })));
    for (const 답 of 답들) assert.equal(답.code, 0, 답.오류);
    const 결과 = 답들.map((답) => 답.답.results[열쇠]);
    assert.deepEqual([...결과].sort(), ['accepted', 'duplicate', 'duplicate']);
    const 받은 = 보낼[결과.indexOf('accepted')][1];
    const 원문들 = fs.readdirSync(수신함(뿌리)).filter((f) => f.endsWith('-recovery.json'));
    assert.equal(원문들.length, 1);
    const 원 = JSON.parse(fs.readFileSync(path.join(수신함(뿌리), 원문들[0]), 'utf8'));
    assert.deepEqual(원.cards.map((c) => c.title), 받은.cards.map((c) => c.title), '받은 쪽의 원문이 남는다');
    assert.equal(원.status, 받은.cards.length ? 'ok' : 'empty');
    assert.deepEqual(Object.keys(기록(뿌리)), [열쇠]);
    assert.equal(기록(뿌리)[열쇠].status, 원.status, '기록의 결과는 남은 원문의 결과다');
    assert.deepEqual(임시파일(뿌리), []);
  }
});

test('서버 대화 받기(설계 검토): 같은 이름의 복구 원문은 덮지 않는다. 받은 꼴이면 이미 받음이고, 받은 꼴이 아니면 글자 그대로 두고 기록 없이 멈춘다', async (t) => {
  const { 회차표 } = await 부르기('lib/바탕.mjs');
  const 이름 = `lecturer-gemini-${회차표(Date.parse('2026-12-19T08:00:00+09:00'))}-recovery.json`;
  const 뿌리 = 복구뿌리(t);
  const 받은글 = JSON.stringify({ schema: 'synk-collect-raw/v1', job: 'lecturer-gemini', section: 'lecturer', slot: '2026-12-18T23:00:00.000Z', status: 'empty', text: '앞서 받은 글', cards: [] });
  fs.writeFileSync(path.join(수신함(뿌리), 이름), 받은글);
  const r = await 서버복구(뿌리, [회차('2026-12-19')], { now: 받은날 });
  assert.equal(r.code, 0, r.오류);
  assert.deepEqual(r.답.results, { 'lecturer-gemini@2026-12-19T08:00': 'duplicate' });
  assert.equal(fs.readFileSync(path.join(수신함(뿌리), 이름), 'utf8'), 받은글, '글자 그대로 남는다');
  assert.equal(기록(뿌리)['lecturer-gemini@2026-12-19T08:00'].status, 'empty', '결과는 있는 원문의 것이다');
  const 뿌리2 = 복구뿌리(t);
  const 틀린글 = '{"status":"ok"';
  fs.writeFileSync(path.join(수신함(뿌리2), 이름), 틀린글);
  const r2 = await 서버복구(뿌리2, [회차('2026-12-19')], { now: 받은날 });
  assert.notEqual(r2.code, 0);
  assert.match(r2.오류, /받은 꼴이 아니다/);
  assert.equal(fs.readFileSync(path.join(수신함(뿌리2), 이름), 'utf8'), 틀린글, '덮지 않는다');
  assert.deepEqual(기록(뿌리2), {}, '받지 않은 회차를 받았다고 적지 않는다');
  assert.deepEqual(임시파일(뿌리2), []);
  // 수집 서버 c 검수 GC6: JSON이어도 받은 꼴이 아닌 원문(결과만 적힘, 다른 회차, 결과와 카드가 어긋남, 다른 일)은 받은 것으로 치지 않고,
  // 같은 이름이면 덮지 않고 기록 없이 멈춘다.
  const 원문꼴 = { schema: 'synk-collect-raw/v1', job: 'lecturer-gemini', section: 'lecturer', slot: '2026-12-18T23:00:00.000Z' };
  for (const 틀린 of [{ status: 'ok' }, { ...원문꼴, slot: '2026-12-19T23:00:00.000Z', status: 'ok', cards: [공고()] }, { ...원문꼴, status: 'ok', cards: [] },
    { ...원문꼴, status: 'empty', cards: [공고()] }, { ...원문꼴, job: 'content-gemini-0600', section: 'content', status: 'empty', cards: [] }]) {
    const 뿌리3 = 복구뿌리(t);
    fs.writeFileSync(path.join(수신함(뿌리3), 이름), JSON.stringify(틀린));
    const r3 = await 서버복구(뿌리3, [회차('2026-12-19')], { now: 받은날 });
    assert.notEqual(r3.code, 0, JSON.stringify(틀린));
    assert.match(r3.오류, /받은 꼴이 아니다/);
    assert.deepEqual(기록(뿌리3), {}, JSON.stringify(틀린));
  }
  // 문서 줄이 남긴 원문(꼬리가 다른 이름)이 받은 꼴이 아니면 받은 회차가 아니라 PC가 넘긴 답을 받는다.
  const 뿌리4 = 복구뿌리(t);
  fs.writeFileSync(path.join(수신함(뿌리4), 이름.replace('-recovery.json', '-ab12.json')), JSON.stringify({ status: 'ok' }));
  const r4 = await 서버복구(뿌리4, [회차('2026-12-19')], { now: 받은날 });
  assert.equal(r4.code, 0, r4.오류);
  assert.deepEqual(r4.답.results, { 'lecturer-gemini@2026-12-19T08:00': 'accepted' });
  assert.equal(기록(뿌리4)['lecturer-gemini@2026-12-19T08:00'].status, 'ok');
  // 수집 서버 d 검수 GPT C(cards:[null]): 카드 자리에 null · 글자 · 배열만 있는 원문은 결과가 ok여도 받은 꼴이 아니다. 같은 이름이면 덮지 않고
  // 기록 없이 멈추고, 꼬리가 다른 이름(문서 줄이 남긴 원문)이면 받은 회차로 치지 않고 PC가 넘긴 답을 받는다.
  for (const 카드들 of [[null], ['글'], [[공고()]]]) {
    const 틀린원문 = JSON.stringify({ ...원문꼴, status: 'ok', cards: 카드들 });
    const 뿌리5 = 복구뿌리(t);
    fs.writeFileSync(path.join(수신함(뿌리5), 이름), 틀린원문);
    const r5 = await 서버복구(뿌리5, [회차('2026-12-19')], { now: 받은날 });
    assert.notEqual(r5.code, 0, 틀린원문);
    assert.match(r5.오류, /받은 꼴이 아니다/);
    assert.equal(fs.readFileSync(path.join(수신함(뿌리5), 이름), 'utf8'), 틀린원문, '덮지 않는다');
    assert.deepEqual(기록(뿌리5), {}, 틀린원문);
    const 뿌리6 = 복구뿌리(t);
    fs.writeFileSync(path.join(수신함(뿌리6), 이름.replace('-recovery.json', '-ab12.json')), 틀린원문);
    const r6 = await 서버복구(뿌리6, [회차('2026-12-19')], { now: 받은날 });
    assert.equal(r6.code, 0, r6.오류);
    assert.deepEqual(r6.답.results, { 'lecturer-gemini@2026-12-19T08:00': 'accepted' }, 틀린원문);
    assert.equal(기록(뿌리6)['lecturer-gemini@2026-12-19T08:00'].status, 'ok');
  }
});

test('서버 대화 받기(설계 검토): 링크가 안 되는 곳에서는 바꿔 끼우기나 복사로 돌아가지 않고 원문도 기록도 없이 멈춘다', async (t) => {
  const 뿌리 = 복구뿌리(t);
  const 막기 = "import fs from 'node:fs';fs.linkSync=()=>{throw Object.assign(new Error('EPERM: operation not permitted, link'),{code:'EPERM'})};";
  const r = await 서버복구(뿌리, [회차('2026-12-19')], { now: 받은날, 앞글: 막기 });
  assert.notEqual(r.code, 0);
  assert.match(r.오류, /EPERM/);
  assert.deepEqual(fs.readdirSync(수신함(뿌리)), [], '원문도 임시 파일도 없다');
  assert.deepEqual(기록(뿌리), {});
  // 바탕.mjs 없을때붙이기: 이미 있으면 false이고 있던 글이 그대로다.
  const { 없을때붙이기 } = await 부르기('lib/바탕.mjs');
  const 파일 = path.join(뿌리, 'state', '붙이기.json');
  assert.equal(없을때붙이기(파일, { 처음: 1 }), true);
  assert.equal(없을때붙이기(파일, { 둘째: 2 }), false);
  assert.deepEqual(JSON.parse(fs.readFileSync(파일, 'utf8')), { 처음: 1 });
  assert.deepEqual(fs.readdirSync(path.join(뿌리, 'state')).filter((f) => f.startsWith('.')), []);
});

test('서버 대화 받기(수집 서버 d 검수 GPT B5): 원문을 붙이는 링크 바로 앞에서 다른 받기가 같은 이름의 받은 꼴 원문(빈 회차)을 먼저 붙였으면, 덮지 않고 이미 받음이며 기록은 그 원문의 결과(empty)이고 임시 파일이 남지 않는다', async (t) => {
  const 뿌리 = 복구뿌리(t);
  const 먼저 = JSON.stringify({ schema: 'synk-collect-raw/v1', job: 'lecturer-gemini', section: 'lecturer', slot: '2026-12-18T23:00:00.000Z', status: 'empty', text: '다른 받기가 먼저 붙인 글', cards: [] });
  // 없을때붙이기의 하드 링크에 끼어든다: 처음 붙이는 복구 원문 자리에 다른 받기의 원문을 먼저 쓴 뒤 원래 링크를 부른다(그래서 EEXIST).
  const 끼어들기 = `import fs from 'node:fs';const 원래=fs.linkSync;let 처음=true;fs.linkSync=(a,b)=>{if(처음&&String(b).endsWith('-recovery.json')){처음=false;fs.writeFileSync(b,${JSON.stringify(먼저)});}return 원래(a,b);};`;
  const r = await 서버복구(뿌리, [회차('2026-12-19')], { now: 받은날, 앞글: 끼어들기 });
  assert.equal(r.code, 0, r.오류);
  assert.deepEqual([r.답.results, r.답.accepted, r.답.duplicate], [{ 'lecturer-gemini@2026-12-19T08:00': 'duplicate' }, 0, 1]);
  const 수신 = fs.readdirSync(수신함(뿌리));
  assert.equal(수신.length, 1);
  assert.match(수신[0], /^lecturer-gemini-.+-recovery\.json$/);
  assert.equal(fs.readFileSync(path.join(수신함(뿌리), 수신[0]), 'utf8'), 먼저, '먼저 붙은 원문을 덮지 않는다');
  assert.equal(기록(뿌리)['lecturer-gemini@2026-12-19T08:00'].status, 'empty', '결과는 먼저 붙은 원문의 것이다');
  assert.deepEqual(임시파일(뿌리), [], '임시 파일을 남기지 않는다');
});

test('서버 대화 받기(설계 검토 ㉮): 원문 뒤 기록 전에 멈추고 선별이 원문을 가져간 뒤 다시 보낸 회차는, 선별이 다시 읽어도 카드 수 · 마감 · 정정 때가 그대로다', async (t) => {
  const { 선별돌리기 } = await 부르기('lib/선별.mjs');
  const 뿌리 = 복구뿌리(t);
  const 설정 = { sections: ['contest', 'content', 'info', 'benchmark', 'lecturer'] };
  const 근거읽기 = async () => ({ 됨: false, 까닭: '없는 쪽' });
  const 보낼 = 회차('2026-12-19', { deadline: '2026-12-27', facts: [{ name: '마감', value: '2026-12-27', sourceUrl: 주소, quote: '12. 27.까지 연장' }, 정정('마감 연장 12-20 → 12-27')] });
  const 첫 = await 서버복구(뿌리, [보낼], { now: 받은날 });
  assert.equal(첫.답.results['lecturer-gemini@2026-12-19T08:00'], 'accepted');
  await 선별돌리기({ 뿌리, 지금: () => 받은날 + 60e3, 설정, 근거읽기 });
  const 카드 = () => Object.values(JSON.parse(fs.readFileSync(path.join(뿌리, 'cards', 'lecturer.json'), 'utf8')).cards);
  const 앞 = 카드();
  assert.equal(앞.length, 1);
  assert.equal(앞[0].observed.deadlineFix, true);
  assert.deepEqual(fs.readdirSync(수신함(뿌리)).filter((f) => !f.startsWith('.')), [], '선별이 원문을 가져갔다');
  // 기록 전에 멈춘 꼴: 기록이 없고 원문은 선별로 넘어갔다. PC가 다시 보내면 원문이 한 번 더 들어간다(설계 7절 대화 받기 잣대의 한계 2).
  기록지우기(뿌리);
  const 둘 = await 서버복구(뿌리, [보낼], { now: 받은날 + 3600e3 });
  assert.equal(둘.답.results['lecturer-gemini@2026-12-19T08:00'], 'accepted');
  const 둘선별 = await 선별돌리기({ 뿌리, 지금: () => 받은날 + 3660e3, 설정, 근거읽기 });
  assert.equal(둘선별.받음, 1, '둘째 선별이 다시 보낸 원문을 받았다(수집 서버 c 검수 GB5)');
  assert.deepEqual(fs.readdirSync(수신함(뿌리)).filter((f) => !f.startsWith('.')), [], '둘째 선별도 원문을 가져갔다');
  const 뒤 = 카드();
  assert.equal(뒤.length, 1, '같은 카드에 합쳐진다');
  const 볼것 = (c) => [c.id, c.deadline, c.observed.deadline, c.observed.deadlineFix, c.observed.deadlineFixAt, c.facts.map((f) => [f.name, f.value, f.observedAt])];
  assert.deepEqual(볼것(뒤[0]), 볼것(앞[0]), '관측 때가 회차 시각이라 같은 때로 다시 합쳐진다');
  const 회차때 = new Date(Date.parse('2026-12-19T08:00:00+09:00')).toISOString();
  assert.deepEqual([뒤[0].observed.deadline, 뒤[0].observed.deadlineFixAt], [회차때, 회차때], '마감과 정정을 본 때는 회차 시각이다');
});

test('서버 대화 받기(설계 검토 ㉲): 받기를 끝낸 뒤 이름의 회차 날짜가 7일 지난 기록만 지우고, 7일은 받기 기한(사흘)과 소식 문서 창(70시간)보다 길다', async (t) => {
  const { 대화받기기한일, 받은회차보관일, 대화받기창, 하루 } = await 부르기('lib/바탕.mjs');
  assert.ok(대화받기기한일 < 받은회차보관일, '지운 기록의 회차는 받지 않는 회차다');
  assert.ok(Object.values(대화받기창).every(([, 끝]) => 끝 + 하루 < 받은회차보관일 * 하루), '소식 문서가 펼치는 회차(어제 0시와 받기 창 끝 가운데 이른 쪽부터)의 기록은 지우지 않는다');
  const 뿌리 = 복구뿌리(t);
  // 받은날(12-19)에서 7일 앞은 12-12: 12-11 이름은 지우고 12-12 이름은 남긴다. 꼴이 다른 이름(비킨 파일 · 남의 파일)은 그대로 둔다.
  for (const 열쇠 of ['lecturer-gemini@2026-12-11T08:00', 'lecturer-gemini@2026-12-12T08:00', 'content-gemini-0600@2026-12-01T06:00']) 기록쓰기(뿌리, 열쇠, { at: '2026-12-11T00:00:00.000Z', status: 'ok' });
  fs.writeFileSync(path.join(기록폴더(뿌리), 'lecturer-gemini@2026-12-01T08-00.json.깨짐-2026'), '{');
  fs.writeFileSync(path.join(기록폴더(뿌리), '메모.json'), '{}');
  const r = await 서버복구(뿌리, [회차('2026-12-19')], { now: 받은날 });
  assert.equal(r.code, 0, r.오류);
  assert.deepEqual(fs.readdirSync(기록폴더(뿌리)).sort(), ['lecturer-gemini@2026-12-01T08-00.json.깨짐-2026', 'lecturer-gemini@2026-12-12T08-00.json', 'lecturer-gemini@2026-12-19T08-00.json', '메모.json']);
  // 사흘 지난 회차는 받지 않으므로 지운 기록의 회차가 다시 받아지지 않는다.
  const 옛 = await 서버복구(뿌리, [회차('2026-12-11')], { now: 받은날 });
  assert.deepEqual(옛.답.results, { 'lecturer-gemini@2026-12-11T08:00': 'stale' });
  // apply가 거짓이면 지우지 않는다.
  기록쓰기(뿌리, 'lecturer-gemini@2026-12-10T08:00', { at: '2026-12-10T00:00:00.000Z', status: 'ok' });
  const 셈 = await 서버복구(뿌리, [회차('2026-12-19')], { now: 받은날, apply: false });
  assert.equal(셈.code, 0, 셈.오류);
  assert.ok(fs.existsSync(기록파일(뿌리, 'lecturer-gemini@2026-12-10T08:00')));
});

// 12-18 수집 서버 검수 b(강사관리-수집서버b-20261218) ---------------------------------------------------------------------

test('다른 글(수집 서버 검수 b GB3): 기관이 다르게 적힌 두 강사 모집은 한 포털 안내 주소를 함께 쓰거나 제목 · 마감이 같아도 합치지 않고, 공식 글 주소가 같으면 기관 표기만 달라도 한 글이다', async () => {
  const { 합치기 } = await 부르기('lib/맞추기.mjs');
  const 포털 = 'https://portal.synk-qa.kr/jobs/list?category=lecturer';
  const 묶음 = { cards: {}, aliases: {} };
  const a = 합치기(묶음, 공고({ officialUrl: null, url: 포털 }), { who: 'gpt', now: 때(3) });
  const b = 합치기(묶음, 공고({ officialUrl: null, url: 포털, organizer: '가상구 디지털배움터' }), { who: 'grok', now: 때(4) });
  assert.notEqual(a.id, b.id, '한 포털 목록에서 찾은 두 기관의 같은 제목 · 같은 마감 모집');
  const c = 합치기(묶음, 공고({ officialUrl: 'https://gu.synk-qa.kr/notice/9', organizer: '가상구 디지털배움터' }), { who: 'muse', now: 때(5) });
  assert.notEqual(c.id, a.id, '기관이 다르면 다른 글');
  assert.equal(c.id, b.id, '기관이 같고 한쪽 주소를 모르면 같음 근거(공고번호)로 합친다');
  const 둘 = { cards: {}, aliases: {} };
  const d = 합치기(둘, 공고(), { who: 'gpt', now: 때(3) });
  assert.equal(합치기(둘, 공고({ organizer: '가상시평생학습관(평생교육과)' }), { who: 'grok', now: 때(4) }).id, d.id, '공식 글 주소가 같으면 기관 표기만 달라도 한 글');
  assert.equal(Object.keys(둘.cards).length, 1);
});

test('닻 고르기(수집 서버 검수 b GB4): 같은 글의 정정은 근거가 같아도 공식 글 주소가 같은 카드에 붙어, 먼저 본 다른 글(부분 연장 글)이 아니라 그 글의 마감이 바뀐다', async () => {
  const { 합치기 } = await 부르기('lib/맞추기.mjs');
  const 연장주소 = 'https://lll.synk-qa.kr/board/notice/360';
  const 마감사실 = (v, u = 주소) => ({ name: '마감', value: v, sourceUrl: u, quote: v });
  const 묶음 = { cards: {}, aliases: {} };
  const 연장 = 합치기(묶음, 공고({ officialUrl: 연장주소, deadline: '2026-12-27', facts: [마감사실('2026-12-27', 연장주소), { ...공고().facts[1], sourceUrl: 연장주소 }] }), { who: 'grok', now: 때(3) });
  const 원 = 합치기(묶음, 공고(), { who: 'gpt', now: 때(4) });
  assert.notEqual(연장.id, 원.id);
  const 정정된 = 합치기(묶음, 공고({ deadline: '2026-12-27', facts: [마감사실('2026-12-27'), 공고().facts[1], 정정('마감 연장 12-20 → 12-27')] }), { who: 'muse', now: 때(5) });
  assert.equal(정정된.id, 원.id, '공식 글 주소가 같은 카드에 붙는다');
  assert.deepEqual([묶음.cards[원.id].deadline, 묶음.cards[원.id].observed.deadlineFix], ['2026-12-27', true]);
  assert.equal(Object.keys(묶음.cards).length, 2);
  assert.equal(묶음.cards[연장.id].facts.some((f) => f.name === '바뀐 점'), false, '다른 글에 정정이 붙지 않는다');
});

test('사실 한도(카본 b B1): 이긴 정정 쪽에 「마감」 사실이 없을 때 진 쪽의 옛 「마감」은 16개 한도의 자리를 잠깐도 빼앗지 않는다', async () => {
  const { 합치기 } = await 부르기('lib/맞추기.mjs');
  const 덧 = (n) => Array.from({ length: n }, (_, i) => ({ name: `덧사실${i}`, value: `값${i}`, sourceUrl: 주소, quote: `값${i}` }));
  // ① 상시 분야 추가 정정(마감 없음, 사실 16개)에 옛 글의 일반 관측이 붙는다.
  const 묶음 = { cards: {}, aliases: {} };
  const a = 합치기(묶음, 공고({ deadline: null, facts: [{ name: '모집 분야', value: 'AI 영상(상시)', sourceUrl: 주소, quote: '상시' }, 정정('분야 추가 · AI 영상 상시 모집'), ...덧(14)] }), { who: 'gpt', now: 때(5) });
  assert.equal(묶음.cards[a.id].facts.length, 16);
  합치기(묶음, 공고(), { who: 'grok', now: 때(6) });
  const 첫 = 묶음.cards[a.id].facts.map((f) => f.name);
  assert.equal(첫.length, 16, 첫.join());
  assert.ok(첫.includes('덧사실13') && !첫.includes('마감'), 첫.join());
  // ② 옛 「마감」 사실을 가진 카드에 「마감」 사실 없이 일반 사실 15개를 가진 정정이 붙는다.
  const 둘 = { cards: {}, aliases: {} };
  const b = 합치기(둘, 공고(), { who: 'gpt', now: 때(3) });
  합치기(둘, 공고({ deadline: null, facts: [...덧(15), 정정('분야 추가 · AI 영상 상시 모집')] }), { who: 'grok', now: 때(5) });
  const 둘째 = 둘.cards[b.id].facts.map((f) => f.name);
  assert.equal(둘째.length, 16, 둘째.join());
  assert.ok(둘째.includes('바뀐 점') && 둘째.includes('덧사실13') && !둘째.includes('마감'), 둘째.join());
});

test('정정 마감(GPT b A2): 일반 관측이 첫 정정과 같은 마감을 보내도, 합치는 여섯 차례 모두 마지막 정정의 마감 · 사실 「마감」 · 정정 때가 남는다', async () => {
  const { 합치기 } = await 부르기('lib/맞추기.mjs');
  const 마감사실 = (v) => ({ name: '마감', value: v, sourceUrl: 주소, quote: v });
  for (const G마감 of ['2026-12-20', '2026-12-27']) {
    const 글들 = {
      G: [공고({ deadline: G마감, facts: [마감사실(G마감)] }), 때(20, 23)],
      C1: [공고({ deadline: '2026-12-27', facts: [마감사실('2026-12-27'), 정정('마감 연장 12-20 → 12-27')] }), 때(18, 23)],
      C2: [공고({ deadline: '2026-12-31', facts: [마감사실('2026-12-31'), 정정('마감 재연장 12-27 → 12-31')] }), 때(19, 23)],
    };
    for (const 차례 of [['G', 'C1', 'C2'], ['G', 'C2', 'C1'], ['C1', 'G', 'C2'], ['C1', 'C2', 'G'], ['C2', 'G', 'C1'], ['C2', 'C1', 'G']]) {
      const 묶음 = { cards: {}, aliases: {} };
      for (const k of 차례) 합치기(묶음, 글들[k][0], { who: 'gpt', now: 글들[k][1] });
      const cards = Object.values(묶음.cards), 이름 = `G ${G마감} · ${차례.join('>')}`;
      assert.equal(cards.length, 1, 이름);
      assert.equal(cards[0].deadline, '2026-12-31', 이름);
      assert.deepEqual(cards[0].facts.filter((f) => f.name === '마감').map((f) => f.value), ['2026-12-31'], 이름);
      assert.equal(cards[0].observed.deadlineFixAt, new Date(때(19, 23)).toISOString(), 이름);
    }
  }
});

test('정정 마감(GPT b A5): 공모전 칸도 마감이 적힌 정정이면 늦게 다시 본 옛 글의 마감이 정정을 덮지 않고, 마감이 빈 정정은 값으로 치지 않는다', async () => {
  const { 합치기 } = await 부르기('lib/맞추기.mjs');
  const 공모 = (덧 = {}) => 공고({ section: 'contest', title: '가상시 AI 영상 공모전', organizer: '가상시', round: '2026', ...덧 });
  const 연장 = { name: '마감', value: '2026-12-27', sourceUrl: 주소, quote: '12. 27.까지 연장' };
  const 묶음 = { cards: {}, aliases: {} };
  const a = 합치기(묶음, 공모(), { who: 'gpt', now: 때(3) });
  합치기(묶음, 공모({ deadline: '2026-12-27', facts: [연장, 정정('마감 연장 12-20 → 12-27')] }), { who: 'grok', now: 때(5) });
  합치기(묶음, 공모(), { who: 'muse', now: 때(7) });
  const card = 묶음.cards[a.id];
  assert.deepEqual([card.deadline, card.facts.find((f) => f.name === '마감').value, card.observed.deadlineFix], ['2026-12-27', '2026-12-27', true]);
  const 둘 = { cards: {}, aliases: {} };
  const b = 합치기(둘, 공모({ deadline: '2026-12-27', facts: [연장, 정정('마감 연장 12-20 → 12-27')] }), { who: 'gpt', now: 때(3) });
  합치기(둘, 공모({ deadline: null, facts: [정정('심사 일정 변경')] }), { who: 'grok', now: 때(5) });
  assert.equal(둘.cards[b.id].deadline, '2026-12-27', '공모전 칸의 빈 마감은 정정 값이 아니다');
});

test('정정 모집 분야(수집 서버 c 검수 GC2): 둘 다 정정이면 모집 분야는 그 사실을 늦게 본 쪽이라, 늦게 도착한 사이 정정의 분야가 앞 정정에서 물려받은 값에 지지 않는다', async () => {
  const { 합치기 } = await 부르기('lib/맞추기.mjs');
  const 분야 = (v) => ({ name: '모집 분야', value: v, sourceUrl: 주소, quote: v });
  const 공지 = { 19: 공고({ facts: [...공고().facts, 분야('AI'), 정정('AI 분야 공지')] }), 20: 공고({ facts: [...공고().facts, 분야('AI·영상'), 정정('영상 분야 추가')] }), 21: 공고({ facts: [...공고().facts, 정정('접수처 변경')] }) };
  for (const 차례 of [[19, 20, 21], [19, 21, 20], [20, 19, 21], [21, 19, 20]]) {
    const 묶음 = { cards: {}, aliases: {} };
    let id = null;
    for (const 일 of 차례) id = 합치기(묶음, structuredClone(공지[일]), { who: 'gemini', now: 때(일) }).id;
    assert.equal(Object.keys(묶음.cards).length, 1, 차례.join('→'));
    assert.equal(묶음.cards[id].facts.find((f) => f.name === '모집 분야').value, 'AI·영상', 차례.join('→'));
  }
});

// 세 관측이 도착할 수 있는 여섯 차례.
const 여섯차례 = ([a, b, c]) => [[a, b, c], [a, c, b], [b, a, c], [b, c, a], [c, a, b], [c, b, a]];

test('정정 모집 분야(수집 서버 d 검수 GPT C · P1-1): 08시 정정(분야 없음) · 15시 일반(분야) · 12시 정정(분야)이 여섯 차례 어느 것으로 와도 정정의 분야가 남고, 정정에 분야가 없고 일반 관측 둘이 분야를 말하면 여섯 차례 모두 같은 값이 남는다', async () => {
  const { 합치기 } = await 부르기('lib/맞추기.mjs');
  const 분야 = (v) => ({ name: '모집 분야', value: v, sourceUrl: 주소, quote: v });
  const 남은분야 = (판, 차례) => {
    const 묶음 = { cards: {}, aliases: {} };
    let id = null;
    for (const 시 of 차례) id = 합치기(묶음, structuredClone(판[시]), { who: 'gemini', now: 때(19, 시) }).id;
    assert.equal(Object.keys(묶음.cards).length, 1, 차례.join('→'));
    return 묶음.cards[id].facts.find((f) => f.name === '모집 분야');
  };
  const 판 = { 8: 공고({ facts: [...공고().facts, 정정('접수처 변경')] }), 15: 공고({ facts: [...공고().facts, 분야('일반 분야')] }),
    12: 공고({ facts: [...공고().facts, 분야('정정 분야'), 정정('모집 분야 정정')] }) };
  for (const 차례 of 여섯차례([8, 15, 12])) {
    const f = 남은분야(판, 차례);
    assert.deepEqual([f.value, f.inherited ?? false], ['정정 분야', false], 차례.join('→'));
  }
  // 둘 다 물려받은 값: 정정(08시)은 분야를 말하지 않고 일반 관측 둘(10시 · 15시)이 서로 다른 분야를 말한다. 일반 카드끼리처럼 늦게 본 값이
  // 차례와 관계없이 남는다(물려받은 값 표시도 늘 붙는다).
  const 물림 = { 8: 판[8], 10: 공고({ facts: [...공고().facts, 분야('앞 일반 분야')] }), 15: 판[15] };
  const 값들 = 여섯차례([8, 10, 15]).map((차례) => { const f = 남은분야(물림, 차례); return `${f.value}|${f.inherited}`; });
  assert.deepEqual(값들, Array(6).fill('일반 분야|true'), JSON.stringify(값들));
});

// 관측들이 도착할 수 있는 모든 차례(순열).
const 모든차례 = (xs) => (xs.length <= 1 ? [xs] : xs.flatMap((x, i) => 모든차례([...xs.slice(0, i), ...xs.slice(i + 1)]).map((r) => [x, ...r])));

test('정정 모집 분야(수집 서버 d r2 검수 GPT GA1 · GA4 · GA5 · 카본 A1 ~ A3): 일반 관측과 값 · 근거가 같은 정정이 끼어도 그 정정은 일반 관측의 본 때를 물려받지 않아, 네 관측 스물네 차례와 다섯 관측 백스무 차례 모두 같은 분야가 남는다', async () => {
  const { 합치기 } = await 부르기('lib/맞추기.mjs');
  const 분야 = (v) => ({ name: '모집 분야', value: v, sourceUrl: 주소, quote: v });
  const 남은 = (판, 차례) => {
    const 묶음 = { cards: {}, aliases: {} };
    let id = null;
    for (const 시 of 차례) id = 합치기(묶음, structuredClone(판[시]), { who: 'gemini', now: 때(19, 시) }).id;
    assert.equal(Object.keys(묶음.cards).length, 1, 차례.join('→'));
    const f = 묶음.cards[id].facts.find((x) => x.name === '모집 분야');
    return `${f.value}|${f.inherited ?? false}|${Date.parse(f.observedAt)}`;
  };
  const 어긋남 = (판, 시들, 답) => 모든차례(시들).map((차례) => [차례.join('→'), 남은(판, 차례)]).filter(([, v]) => v !== 답);
  // 08시 정정(분야 없음) · 15시 일반 A · 10시 정정 A(일반 A와 값 · 주소 · 인용이 같다) · 12시 정정 B → 늘 12시 정정의 B(본 때도 12시).
  const 판 = {
    8: 공고({ facts: [...공고().facts, 정정('접수처 변경')] }),
    15: 공고({ facts: [...공고().facts, 분야('A')] }),
    10: 공고({ facts: [...공고().facts, 분야('A'), 정정('분야 A 공지')] }),
    12: 공고({ facts: [...공고().facts, 분야('B'), 정정('분야 B로 정정')] }),
  };
  assert.equal(모든차례([8, 15, 10, 12]).length, 24);
  assert.deepEqual(어긋남(판, [8, 15, 10, 12], `B|false|${때(19, 12)}`), []);
  // 16시 일반 C를 더해도(물려받은 값끼리는 늦게 본 C지만 정정에서 온 분야에 진다) 백스무 차례 모두 B다.
  const 다섯판 = { ...판, 16: 공고({ facts: [...공고().facts, 분야('C')] }) };
  assert.deepEqual(어긋남(다섯판, [8, 15, 10, 12, 16], `B|false|${때(19, 12)}`), []);
  // 같은 값 · 같은 근거의 정정 둘(10시 · 13시 A)은 늦은 때(13시)라 12시 B를 이긴다 — 정정끼리는 예전처럼 그 사실을 늦게 본 쪽이다.
  const 정정둘 = { ...판, 13: 공고({ facts: [...공고().facts, 분야('A'), 정정('분야 A 다시 공지')] }) };
  assert.deepEqual(어긋남(정정둘, [8, 15, 10, 12, 13], `A|false|${때(19, 13)}`), []);
  // 카본 r2 A1 ~ A3의 재현 그대로: 15시 일반(분야 「AI 기초」) · 08시 1차 정정(마감 연장, 같은 근거의 「AI 기초」) · 12시 2차 정정
  // (「AI 기초·심화」)이 여섯 차례 어느 것으로 와도 카드 마감은 12시 정정의 12-27이고 분야도 12시 정정의 것이다(연장 마감과 분야가 어긋나지 않는다).
  const 마감 = (v, q) => ({ name: '마감', value: v, sourceUrl: 주소, quote: q });
  const 번호 = 공고().facts[1];
  const 카본판 = {
    15: 공고({ facts: [...공고().facts, 분야('AI 기초')] }),
    8: 공고({ deadline: '2026-12-24', facts: [마감('2026-12-24', '12. 24.까지 연장'), 번호, 분야('AI 기초'), 정정('마감 연장')] }),
    12: 공고({ deadline: '2026-12-27', facts: [마감('2026-12-27', '12. 27.까지 연장'), 번호, 분야('AI 기초·심화'), 정정('모집 분야 · 마감 변경')] }),
  };
  const 카본결과 = 여섯차례([15, 8, 12]).map((차례) => {
    const 묶음 = { cards: {}, aliases: {} };
    let id = null;
    for (const 시 of 차례) id = 합치기(묶음, structuredClone(카본판[시]), { who: 'gemini', now: 때(19, 시) }).id;
    const 카드 = 묶음.cards[id], f = 카드.facts.find((x) => x.name === '모집 분야');
    return `${Object.keys(묶음.cards).length}|${카드.deadline}|${f.value}|${f.inherited ?? false}|${Date.parse(f.observedAt)}`;
  });
  assert.deepEqual(카본결과, Array(6).fill(`1|2026-12-27|AI 기초·심화|false|${때(19, 12)}`), JSON.stringify(카본결과));
});

test('제목의 모집 해(수집 서버 d r2 검수 GPT GA2): 해를 밝힌 글(년 · 학년도 · 상반기 · 학기 · 방학)만 해로 치고, 마감 해와 한 해 넘게 어긋나면 마감 해를 쓴다', async () => {
  const { 열쇠들 } = await 부르기('lib/맞추기.mjs');
  const 열쇠 = (title, deadline) => 열쇠들(공고({ title, round: null, deadline })).map((k) => k.split('|').at(-1));
  const 해마다 = (title) => [...열쇠(title, '2026-03-31'), ...열쇠(title, '2027-03-31')];
  // 해가 아닌 숫자(「2030세대」, 제품 판 「한글 2020」)는 마감 해로 갈려, 해마다 같은 주소로 올라오는 모집이 한 카드로 묶이지 않는다.
  assert.deepEqual(해마다('2030세대 재무교육 강사 모집'), ['y2026', 'y2027']);
  assert.deepEqual(해마다('한글 2020 강사 모집'), ['y2026', 'y2027']);
  // 목표 해처럼 마감 해와 한 해 넘게 어긋난 해도 마감 해다.
  assert.deepEqual(해마다('2030년 탄소중립 교육 강사 모집'), ['y2026', 'y2027']);
  // 해를 밝히지 않은 숫자는 마감 해와 한 해 안쪽이어도 해가 아니다(「2022 개정 교육과정」은 교육과정 이름이라, 해마다 올라오는 같은 모집이 갈린다).
  const 개정 = '2022 개정 교육과정 연수 강사 모집';
  assert.deepEqual([...열쇠(개정, '2022-12-20'), ...열쇠(개정, '2023-03-31')], ['y2022', 'y2023']);
  // 해를 밝힌 글은 마감 해와 한 해 안쪽이면 제목의 해다(해를 넘긴 연장이 한 카드에 붙는 까닭).
  for (const [title, deadline] of [['2027년 겨울방학 AI 강사 모집', '2026-12-31'], ['2027학년도 방과후학교 강사 모집', '2027-02-20'],
    ['2027 상반기 AI 리터러시 강사 모집', '2026-12-24'], ['2027 1학기 코딩 강사 모집', '2027-01-10'], ['2027 겨울방학 SW 캠프 강사 모집', '2026-12-28'],
    ['2027년도 디지털배움터 강사 모집', null]]) assert.deepEqual(열쇠(title, deadline), ['y2027'], title);
  // 해를 밝힌 글이 둘이면 예전처럼 마감 해다.
  assert.deepEqual(열쇠('2026년 하반기 ~ 2027년 상반기 강사 모집', '2026-12-24'), ['y2026']);
});

test('해를 넘긴 연장(수집 서버 d 검수 GPT C · P1-2): 제목에 모집 해가 하나 적힌 강사 모집은 같은 주소의 마감이 12월 31일에서 1월 7일로 연장돼도 한 카드에 붙고, 제목에 해가 없으면 예전처럼 마감 해로 갈리며(한계), 공모전 칸의 열쇠는 그대로다', async () => {
  const { 합치기, 열쇠들 } = await 부르기('lib/맞추기.mjs');
  // 회차 글(round)의 해가 제목의 해보다 먼저라 회차 글은 비운다.
  const 원 = (title) => 공고({ title, round: null, deadline: '2026-12-31', facts: [{ name: '마감', value: '2026-12-31', sourceUrl: 주소, quote: '12. 31.까지' }] });
  const 연장 = (title) => 공고({ title, round: null, deadline: '2027-01-07', facts: [{ name: '마감', value: '2027-01-07', sourceUrl: 주소, quote: '1. 7.까지 연장' }, 정정('마감 연장 12-31 → 1-7')] });
  const 제목 = '2027년 겨울방학 AI 강사 모집';
  assert.deepEqual([...열쇠들(원(제목)), ...열쇠들(연장(제목))], [`lecturer|${주소}|y2027`, `lecturer|${주소}|y2027`], '제목의 해가 마감 해보다 먼저다');
  const 묶음 = { cards: {}, aliases: {} };
  const a = 합치기(묶음, 원(제목), { who: 'gemini', now: 때(18, 8) });
  const b = 합치기(묶음, 연장(제목), { who: 'gemini', now: 때(19, 8) });
  assert.deepEqual([b.id, Object.keys(묶음.cards).length], [a.id, 1]);
  const 카드 = 묶음.cards[a.id];
  assert.deepEqual([카드.deadline, 카드.observed.deadlineFix, 카드.facts.find((f) => f.name === '마감').value], ['2027-01-07', true, '2027-01-07']);
  // 대조(한계): 제목에 해가 없으면 마감 해(y2026 · y2027)로 열쇠가 갈려 한 모집이 두 카드다. 같은 기관의 같은 공고번호가 적혀 있으면 공고번호로 붙는다.
  const 해없는 = '겨울방학 AI 강사 모집';
  assert.deepEqual([...열쇠들(원(해없는)), ...열쇠들(연장(해없는))], [`lecturer|${주소}|y2026`, `lecturer|${주소}|y2027`]);
  const 둘 = { cards: {}, aliases: {} };
  합치기(둘, 원(해없는), { who: 'gemini', now: 때(18, 8) });
  합치기(둘, 연장(해없는), { who: 'gemini', now: 때(19, 8) });
  assert.deepEqual(Object.values(둘.cards).map((c) => c.deadline).sort(), ['2026-12-31', '2027-01-07'], '한계: 한 모집이 두 카드다');
  const 번호 = { name: '공고번호', value: '제2026-301호', sourceUrl: 주소, quote: '공고 제2026-301호' };
  const 셋 = { cards: {}, aliases: {} };
  합치기(셋, 공고({ ...원(해없는), facts: [...원(해없는).facts, 번호] }), { who: 'gemini', now: 때(18, 8) });
  합치기(셋, 공고({ ...연장(해없는), facts: [...연장(해없는).facts, 번호] }), { who: 'gemini', now: 때(19, 8) });
  assert.deepEqual(Object.values(셋.cards).map((c) => c.deadline), ['2027-01-07']);
  // 공모전 칸은 이미 쌓인 카드의 열쇠가 갈리지 않게 제목의 해를 쓰지 않는다(회차 글의 해와 마감 해는 예전 그대로).
  const 공모 = (덧) => ({ ...원(제목), section: 'contest', title: '2027년 겨울 AI 영상 공모전', ...덧 });
  assert.deepEqual(열쇠들(공모()), [`contest|${주소}|y2026`]);
  assert.deepEqual(열쇠들(공모({ round: '2027' })), [`contest|${주소}|y2027`]);
  assert.deepEqual(열쇠들(공모({ deadline: null })), [`contest|${주소}|`]);
});

test('같은 정정 다시 읽기(수집 서버 d 검수 GPT C · P1-3): 「확인됨」인 정정 마감을 같은 값 · 같은 근거로 다시 읽어도 확인 기록(확인됨 · 확인한 때 · 확인한 주소 · 연 횟수)이 남고 본 때만 늦춰지며, 내용 해시가 그대로라 지난 마감 정정 카드가 거르기에서 바로 지난 공고로 빠진다', async () => {
  const { 합치기, 내용해시 } = await 부르기('lib/맞추기.mjs');
  const { 일단계 } = await 부르기('lib/거르기.mjs');
  const 정정판 = 공고({ deadline: '2026-12-27', facts: [{ name: '마감', value: '2026-12-27', sourceUrl: 주소, quote: '접수 기간: 2026. 12. 1. ~ 2026. 12. 27.' }, 정정('마감 연장 12-20 → 12-27')] });
  const 묶음 = { cards: {}, aliases: {} };
  const r = 합치기(묶음, structuredClone(정정판), { who: 'gemini', now: 때(18, 8) });
  // 근거 확인이 공식 원문에서 인용을 찾아 적은 뒤(내용 해시도 그때 다시 잰다).
  const 확인 = { check: '확인됨', checkedAt: new Date(때(18, 9)).toISOString(), checkedUrl: 주소, tries: 1 };
  Object.assign(묶음.cards[r.id].facts.find((f) => f.name === '마감'), 확인);
  묶음.cards[r.id].contentSha = 내용해시(묶음.cards[r.id]);
  const 앞해시 = 묶음.cards[r.id].contentSha;
  const 다시 = 합치기(묶음, structuredClone(정정판), { who: 'gemini', now: 때(19, 8) });
  assert.deepEqual([다시.id, 다시.바뀜, Object.keys(묶음.cards).length], [r.id, false, 1], '내용이 바뀌지 않아 다시 판정하지 않는다');
  const 카드 = 묶음.cards[r.id];
  const 마감 = 카드.facts.find((f) => f.name === '마감');
  assert.deepEqual([마감.value, 마감.check, 마감.checkedAt, 마감.checkedUrl, 마감.tries], ['2026-12-27', 확인.check, 확인.checkedAt, 확인.checkedUrl, 확인.tries]);
  assert.equal(마감.observedAt, new Date(때(19, 8)).toISOString(), '본 때는 늦은 쪽이다');
  assert.deepEqual([카드.contentSha, 내용해시(카드)], [앞해시, 앞해시]);
  assert.deepEqual([카드.deadline, 카드.observed.deadlineFix, 카드.observed.deadlineFixAt], ['2026-12-27', true, new Date(때(19, 8)).toISOString()]);
  // 거르기: 공식 원문에서 확인한 지난 마감이라 지난 공고로 빠진다. 다시 읽기가 확인을 지웠다면(고치기 전) 판정을 기다리며 근거를 다시 연다.
  const 오늘 = '2026-12-29';
  assert.equal(일단계(카드, { 오늘 }).status, 'expired');
  const 지운 = structuredClone(카드);
  Object.assign(지운.facts.find((f) => f.name === '마감'), { check: null, checkedAt: null, checkedUrl: null, tries: 0 });
  assert.equal(일단계(지운, { 오늘 }).status, 'pending');
});

test('앞 판 정정 표시(수집 서버 검수 b GB5 · d 검수 GPT B6): 정정 표시가 생기기 전 판이 쓴 카드 파일(version 1)은 선별이 처음 읽을 때 한 번 표시를 채워, 늦게 다시 본 옛 글이 연장 마감을 덮지 않는다', async (t) => {
  const { 합치기, 앞판정정채우기 } = await 부르기('lib/맞추기.mjs');
  const { 선별돌리기 } = await 부르기('lib/선별.mjs');
  const 공모 = (덧 = {}) => 공고({ section: 'contest', title: '가상시 AI 영상 공모전', organizer: '가상시', round: '2026', eligibility: '누구나', ...덧 });
  const 묶음 = { cards: {}, aliases: {} };
  const r = 합치기(묶음, 공모({ deadline: '2026-12-27', facts: [{ name: '마감', value: '2026-12-27', sourceUrl: 주소, quote: '12. 27.까지 연장' }, 정정('마감 연장 12-20 → 12-27')] }), { who: 'gpt', now: 때(5) });
  const 옛카드 = 묶음.cards[r.id];
  delete 옛카드.observed.deadlineFix; delete 옛카드.observed.deadlineFixAt; // 앞 판이 쓴 꼴
  const 사본 = structuredClone(옛카드);
  assert.equal(앞판정정채우기(사본), true);
  assert.deepEqual([사본.observed.deadlineFix, 사본.observed.deadlineFixAt], [true, new Date(때(5)).toISOString()]);
  assert.equal(앞판정정채우기(사본), false, '표시 칸이 이미 있으면 다시 채우지 않는다');
  assert.equal(앞판정정채우기(structuredClone({ ...옛카드, facts: 옛카드.facts.filter((f) => f.name !== '바뀐 점') })), false, '정정이 아니면 채우지 않는다');
  assert.equal(앞판정정채우기(structuredClone({ ...옛카드, section: 'lecturer', deadline: null })), true, '강사 모집은 빈 마감 정정도 값이다');
  // 둘째 회차 GA1: 3일에 마감 20일을 본 카드에 5일의 마감 없는 정정 공지(심사 일정 변경)가 붙었으면, 그 마감은 정정 값이 아니라 채우지 않는다.
  const 묶음2 = { cards: {}, aliases: {} };
  const r2 = 합치기(묶음2, 공모({ deadline: '2026-12-20', facts: [{ name: '마감', value: '2026-12-20', sourceUrl: 주소, quote: '12. 20.까지' }] }), { who: 'gpt', now: 때(3) });
  합치기(묶음2, 공모({ deadline: null, facts: [정정('심사 일정 변경')] }), { who: 'grok', now: 때(5) });
  const 일반카드 = structuredClone(묶음2.cards[r2.id]);
  assert.deepEqual([Object.keys(묶음2.cards).length, 일반카드.deadline, Object.hasOwn(일반카드.observed, 'deadlineFix')], [1, '2026-12-20', false]);
  assert.equal(앞판정정채우기(일반카드), false, '마감은 정정보다 앞서 본 일반 관측이다');
  assert.equal(Object.hasOwn(일반카드.observed, 'deadlineFix'), false);
  const 때없는 = structuredClone(옛카드); delete 때없는.observed.deadline;
  assert.equal(앞판정정채우기(때없는), false, '마감을 본 때가 없으면 가를 수 없어 채우지 않는다');
  // 선별: 앞 판 카드 파일에 옛 글의 일반 관측이 들어와도 연장 마감이 남고, 파일은 version 2로 다시 쓴다.
  const 뿌리 = 임시뿌리(t);
  fs.mkdirSync(path.join(뿌리, 'cards'), { recursive: true });
  fs.writeFileSync(path.join(뿌리, 'cards', 'contest.json'), JSON.stringify({ version: 1, section: 'contest', updatedAt: new Date(때(5)).toISOString(), firstCardAt: new Date(때(5)).toISOString(), applied: {}, cards: 묶음.cards }));
  fs.writeFileSync(path.join(뿌리, 'aliases.json'), JSON.stringify({ version: 1, map: 묶음.aliases }));
  const 칸때 = Date.parse('2026-12-10T10:30:00+09:00');
  fs.mkdirSync(path.join(뿌리, 'inbox', 'gpt'), { recursive: true });
  fs.writeFileSync(path.join(뿌리, 'inbox', 'gpt', 'contest-gpt-20261210T1030-a1b2.json'), JSON.stringify({
    schema: 'synk-collect-raw/v1', job: 'contest-gpt', section: 'contest', who: 'gpt', model: 'gpt-6.2-sol', slot: new Date(칸때).toISOString(),
    startedAt: new Date(칸때 + 60e3).toISOString(), finishedAt: new Date(칸때 + 20 * 60e3).toISOString(), promptSha: null, status: 'ok', code: null,
    text: '공모전 한 건', cards: [공모()], redacted: 0, usage: null,
  }));
  const 결과 = await 선별돌리기({ 뿌리, 지금: () => 칸때 + 70 * 60e3, 설정: {}, 근거읽기: async () => ({ 됨: false, 까닭: '없는 쪽' }) });
  // GPT d 검수 B6: 옛 글이 실제로 들어와 같은 카드에 붙었는지까지 본다(받은 원문 하나, 본 횟수 2, 마지막으로 본 때는 이번 선별 때).
  assert.equal(결과.받음, 1);
  const 파일 = JSON.parse(fs.readFileSync(path.join(뿌리, 'cards', 'contest.json'), 'utf8'));
  assert.equal(파일.version, 2);
  const 남은 = Object.values(파일.cards);
  assert.equal(남은.length, 1);
  assert.deepEqual([남은[0].deadline, 남은[0].observed.deadlineFix], ['2026-12-27', true]);
  assert.deepEqual([남은[0].seen, 남은[0].lastSeenAt], [2, new Date(칸때 + 70 * 60e3).toISOString()]);
});

test('앞 판 정정 표시 · 한계로 둔 꼴(설계 검토 ㉴): 정정 공지 뒤에 같은 마감을 다시 봐서 본 때가 늦춰진 앞 판 카드는 정정에서 오지 않은 마감도 채우고, 그 뒤 일반 관측의 다른 마감은 진다', async () => {
  const { 합치기, 앞판정정채우기 } = await 부르기('lib/맞추기.mjs');
  const 공모 = (덧 = {}) => 공고({ section: 'contest', title: '가상시 AI 영상 공모전', organizer: '가상시', round: '2026', eligibility: '누구나', ...덧 });
  const 마감20 = () => 공모({ deadline: '2026-12-20', facts: [{ name: '마감', value: '2026-12-20', sourceUrl: 주소, quote: '12. 20.까지' }] });
  const 묶음 = { cards: {}, aliases: {} };
  const r = 합치기(묶음, 마감20(), { who: 'gpt', now: 때(3) });
  합치기(묶음, 공모({ deadline: null, facts: [정정('심사 일정 변경')] }), { who: 'grok', now: 때(5) });
  합치기(묶음, 마감20(), { who: 'muse', now: 때(6) });
  assert.equal(Object.keys(묶음.cards).length, 1);
  const 카드 = structuredClone(묶음.cards[r.id]);
  delete 카드.observed.deadlineFix; delete 카드.observed.deadlineFixAt; // 앞 판이 쓴 꼴
  assert.equal(카드.observed.deadline, new Date(때(6)).toISOString(), '같은 값을 다시 보면 마감을 본 때가 늦춰진다');
  assert.equal(앞판정정채우기(카드), true, '한계: 정정에서 온 마감이 아닌데도 채운다(설계 7절 대화 받기 · 앞 판 옮기기 잣대의 한계 4)');
  assert.equal(카드.observed.deadlineFixAt, new Date(때(5)).toISOString());
  묶음.cards[r.id] = 카드;
  합치기(묶음, 공모({ deadline: '2026-12-27', facts: [{ name: '마감', value: '2026-12-27', sourceUrl: 주소, quote: '12. 27.까지' }] }), { who: 'gpt', now: 때(7) });
  assert.equal(묶음.cards[r.id].deadline, '2026-12-20', '바뀐 점 없는 일반 관측의 다른 마감은 다음 정정 관측이 올 때까지 진다');
});

test('앞 판 정정 표시는 한 번뿐(수집 서버 c 검수 GB2): version 2 카드 파일은 선별이 다시 읽어도 표시를 채우지 않아, 정정 표시가 없는 카드의 마감은 그 뒤 일반 관측을 따른다', async (t) => {
  const { 합치기 } = await 부르기('lib/맞추기.mjs');
  const { 선별돌리기 } = await 부르기('lib/선별.mjs');
  const 공모 = (덧 = {}) => 공고({ section: 'contest', title: '가상시 AI 영상 공모전', organizer: '가상시', round: '2026', eligibility: '누구나', ...덧 });
  const 마감20 = () => 공모({ deadline: '2026-12-20', facts: [{ name: '마감', value: '2026-12-20', sourceUrl: 주소, quote: '12. 20.까지' }] });
  // 한계 시험(㉴)의 카드: 정정 공지 뒤에 같은 마감을 다시 봐 본 때가 늦춰졌다. 앞판정정채우기를 걸면 정정 표시가 생기는 꼴이다.
  const 묶음 = { cards: {}, aliases: {} };
  const r = 합치기(묶음, 마감20(), { who: 'gpt', now: 때(3) });
  합치기(묶음, 공모({ deadline: null, facts: [정정('심사 일정 변경')] }), { who: 'grok', now: 때(5) });
  합치기(묶음, 마감20(), { who: 'muse', now: 때(6) });
  const 카드 = 묶음.cards[r.id];
  delete 카드.observed.deadlineFix; delete 카드.observed.deadlineFixAt;
  const 뿌리 = 임시뿌리(t);
  fs.mkdirSync(path.join(뿌리, 'cards'), { recursive: true });
  fs.writeFileSync(path.join(뿌리, 'cards', 'contest.json'), JSON.stringify({ version: 2, section: 'contest', updatedAt: new Date(때(6)).toISOString(), firstCardAt: new Date(때(3)).toISOString(), applied: {}, cards: 묶음.cards }));
  fs.writeFileSync(path.join(뿌리, 'aliases.json'), JSON.stringify({ version: 1, map: 묶음.aliases }));
  const 칸때 = Date.parse('2026-12-10T10:30:00+09:00');
  fs.mkdirSync(path.join(뿌리, 'inbox', 'gpt'), { recursive: true });
  fs.writeFileSync(path.join(뿌리, 'inbox', 'gpt', 'contest-gpt-20261210T1030-c3d4.json'), JSON.stringify({
    schema: 'synk-collect-raw/v1', job: 'contest-gpt', section: 'contest', who: 'gpt', model: 'gpt-6.2-sol', slot: new Date(칸때).toISOString(),
    startedAt: new Date(칸때 + 60e3).toISOString(), finishedAt: new Date(칸때 + 20 * 60e3).toISOString(), promptSha: null, status: 'ok', code: null,
    text: '공모전 한 건', cards: [공모({ deadline: '2026-12-27', facts: [{ name: '마감', value: '2026-12-27', sourceUrl: 주소, quote: '12. 27.까지' }] })], redacted: 0, usage: null,
  }));
  await 선별돌리기({ 뿌리, 지금: () => 칸때 + 70 * 60e3, 설정: {}, 근거읽기: async () => ({ 됨: false, 까닭: '없는 쪽' }) });
  const 파일 = JSON.parse(fs.readFileSync(path.join(뿌리, 'cards', 'contest.json'), 'utf8'));
  const 남은 = Object.values(파일.cards);
  assert.equal(남은.length, 1);
  assert.deepEqual([파일.version, 남은[0].deadline, Object.hasOwn(남은[0].observed, 'deadlineFix')], [2, '2026-12-27', false], 'version 2 파일에는 앞 판 표시를 다시 채우지 않아 일반 관측의 마감 변경이 들어온다');
});

test('강사 모집은 공모 지도와 마감 임박 알림 밖(GPT b A4 · 카본 b A1): 마감이 내일인 강사 모집 카드도 선별을 거쳐 공모 지도 보고서를 만들지 않고, 15분 넘게 판정을 기다려도 마감 임박 알림을 내지 않는다', async (t) => {
  const { 선별돌리기 } = await 부르기('lib/선별.mjs');
  const 판정 = await 부르기('lib/판정.mjs');
  const 뿌리 = 임시뿌리(t);
  const 칸때 = Date.parse('2026-12-19T12:00:00+09:00'), T = Date.parse('2026-12-19T12:40:00+09:00');
  fs.mkdirSync(path.join(뿌리, 'inbox', 'gpt'), { recursive: true });
  fs.writeFileSync(path.join(뿌리, 'inbox', 'gpt', 'lecturer-gpt-20261219T1200-a1b2.json'), JSON.stringify({
    schema: 'synk-collect-raw/v1', job: 'lecturer-gpt', section: 'lecturer', who: 'gpt', model: 'gpt-6.2-sol', slot: new Date(칸때).toISOString(),
    startedAt: new Date(칸때 + 60e3).toISOString(), finishedAt: new Date(칸때 + 20 * 60e3).toISOString(), promptSha: null, status: 'ok', code: null,
    text: '공고 한 건', cards: [공고({ deadline: '2026-12-20' })], redacted: 0, usage: null,
  }));
  const 설정 = { sections: ['contest', 'content', 'info', 'benchmark', 'lecturer'] };
  const 근거읽기 = async () => ({ 됨: false, 까닭: '없는 쪽' });
  const r1 = await 선별돌리기({ 뿌리, 지금: () => T, 설정, 근거읽기 });
  assert.equal(r1.새카드, 1);
  const 카드들 = Object.values(JSON.parse(fs.readFileSync(path.join(뿌리, 'cards', 'lecturer.json'), 'utf8')).cards);
  assert.equal(카드들.length, 1);
  assert.equal(판정.임박일(카드들[0], T), '2026-12-20', '마감은 내일이다');
  const 지도 = path.join(뿌리, 'exports', 'contest');
  assert.deepEqual(fs.existsSync(지도) ? fs.readdirSync(지도) : [], [], '공모 지도 보고서를 만들지 않는다');
  assert.equal(fs.existsSync(path.join(뿌리, 'exports', 'lecturer')), false);
  await 선별돌리기({ 뿌리, 지금: () => T + 20 * 60e3, 설정, 근거읽기 });
  const 선별 = JSON.parse(fs.readFileSync(path.join(뿌리, 'state', 'screen.json'), 'utf8'));
  assert.equal((선별.alerts || []).some((a) => a.code === 'JUDGE_DELAYED'), false, '마감 임박 알림은 공모전 칸만 낸다');
  // 12-14에 공모전 칸에 넣었던 강사 모집 말은 공모전 요청문 · 조건표에서 걷혔고, 강사 모집을 넣지 말라는 한 줄만 남았다.
  for (const 상대 of ['요청문/contest-gpt.md', '요청문/contest-grok.md', '요청문/contest-muse.md', '요청문/contest-gemini.md', '조건표/contest.md']) {
    const 글 = fs.readFileSync(path.join(코드, 상대), 'utf8');
    assert.doesNotMatch(글, /AI 교육 강사 · 운영기관 모집|강사 이력서|강의계획서|강사 · 컨설턴트 모집에 붙은/, 상대);
    assert.match(글, /강사 · 강사 인력풀 · 전문가 풀 · 운영기관 모집 공고/, 상대);
  }
});

test('공모 지도 경계(수집 서버 검수 b GB2): 공모전 칸 답에 섞여 온 강사 · 운영 기관 모집은 지도 보고서에 싣지 않고, 교육안 · 강의 콘텐츠 공모전은 싣는다', async () => {
  const { 공모전인가, 공모보고서 } = await 부르기('lib/내보내기.mjs');
  const 공모 = (덧 = {}) => ({ ...공고(), section: 'contest', ...덧 });
  const 갈래 = (v) => ({ name: '갈래', value: v, sourceUrl: 주소, quote: v });
  for (const card of [공모({ title: 'AI 교육 강사 모집 공고' }), 공모({ title: '2027 AI 리터러시 교육', facts: [갈래('강사 인력풀 모집')] }),
    공모({ title: 'AI 교육 운영기관 모집', facts: [갈래('공모')] }), 공모({ title: '디지털배움터 전문가 풀 구성' }), 공모({ title: '청년 AI 멘토단 공개 모집' }),
    // 둘째 회차 GA6: 꾸밈말이나 괄호 속 분야를 건너 모집 낱말이 오는 꼴도 사람을 뽑는 글이다(갈래가 공모전이어도).
    공모({ title: 'AI 교육 강사 추가 모집 공고', facts: [갈래('공모전')] }), 공모({ title: 'AI 교육 강사(코딩 분야) 모집 공고', facts: [갈래('공모전')] }),
    공모({ title: 'AI 교육 운영기관 공개 모집', facts: [갈래('공모전')] }), 공모({ title: '2027 AI 교육 컨설턴트 및 코치 상시 모집' })]) {
    assert.equal(공모전인가(card), false, card.title);
  }
  assert.equal(공모전인가(공모({ title: 'AI 교육안 공모전', facts: [갈래('공모전')] })), true);
  assert.equal(공모전인가(공모({ title: '강의 콘텐츠 공모전', facts: [] })), true);
  // 둘째 회차 GA2: 강사 모집을 알리는 홍보물을 받는 공모전은 공모전이다.
  assert.equal(공모전인가(공모({ title: 'AI 교육 강사 모집 홍보영상 공모전', facts: [갈래('공모전')] })), true);
  assert.equal(공모전인가(공모({ title: '청소년 AI 멘토링 공모전', facts: [갈래('공모전')] })), true);
  // 수집 서버 c 검수 GC1: 사람 꼴과 작품 낱말이 함께 있으면 뒤에 오는 쪽이 글의 갈래다. 사람 꼴 안의 「공모」는 작품 낱말로 세지 않는다.
  assert.equal(공모전인가(공모({ title: '청소년 영상 공모전 사전교육 강사 모집', facts: [갈래('공모전')] })), false, '공모전을 돕는 강사를 뽑는 글');
  assert.equal(공모전인가(공모({ title: 'AI 교육 강사 모집 홍보영상 공모', facts: [갈래('공모전')] })), true, '강사 모집을 알리는 홍보영상을 받는 공모');
  assert.equal(공모전인가(공모({ title: 'AI 교육 강사 공모', facts: [갈래('공모전')] })), false, '강사를 뽑는 공모');
  assert.equal(공모전인가(공모({ title: '청소년 AI 공모전 멘토 모집', facts: [갈래('공모전')] })), false, '공모전을 돕는 멘토를 뽑는 글');
  // 수집 서버 c 검수 카본 C1: 「및」 뒤 낱말은 띄어쓰기 · 괄호 · 모집 낱말 앞에서 끝난다. 붙여 쓴 꼴과 괄호가 붙은 꼴도 사람을 뽑는 글로 본다.
  for (const title of ['AI 강사 및 코치모집 안내', 'AI 강사및멘토 모집', 'AI 강사 및 멘토(코딩 분야) 모집', 'AI 강사 및 멘토[코딩] 모집'])
    assert.equal(공모전인가(공모({ title, facts: [갈래('공모전')] })), false, title);
  assert.equal(공모전인가(공모({ title: 'AI 강사 및 코치 양성 공모전', facts: [갈래('공모전')] })), true, '모집 낱말이 없는 공모전');
  const 보고 = 공모보고서({ who: 'gpt', slot: '2026-12-19T01:30:00.000Z', cards: [공모({ title: 'AI 교육 강사 모집 공고' }), 공모({ title: 'AI 교육안 공모전', facts: [갈래('공모전')] })] });
  assert.deepEqual(보고.items.map((x) => x.title), ['AI 교육안 공모전']);
});

// c 사슬 r2 설계 검토(.tmp/검수/강사관리-수집서버c-20261218-r2-설계검토-20261218.md): 서버와 PC가 한 규칙(tools/lib/grok-contests.cjs 사람모집제목인가)을
// 쓰고, 지어낸 제목이 아니라 PC 공모 지도 보관함에서 실제로 받은 제목 표로 묶는다. 표는 tests/공모지도.test.js와 함께 쓴다.
const 제목표 = () => JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', '사람모집제목표.json'), 'utf8'));

test('공모 지도 경계(c 사슬 r2 설계 검토 필수 1 ~ 5): 실제로 받은 제목과 꼴을 모은 한 표에서 공모전은 하나도 빠지지 않고 강사 모집은 모두 빠지며, 서버 공모전인가와 PC 강사모집카드가 같은 답을 낸다', async () => {
  const { 공모전인가 } = await 부르기('lib/내보내기.mjs');
  const 그록 = require('../tools/lib/grok-contests.cjs');
  const 표 = 제목표();
  assert.ok(표.사람.실제.length >= 25 && 표.공모.실제.length >= 25, '실제 제목은 양쪽 모두 스물다섯 개가 넘는다');
  const 공모 = (title, 갈래 = '공모전') => ({ ...공고(), section: 'contest', title, facts: [{ name: '갈래', value: 갈래, sourceUrl: 주소, quote: 갈래 }] });
  for (const title of [...표.사람.실제, ...표.사람.꼴]) {
    assert.equal(공모전인가(공모(title)), false, `서버가 지도에 남김: ${title}`);
    assert.equal(그록.강사모집카드({ title, video: false }), true, `PC가 지도에 남김: ${title}`);
    // 영상 표시로 남기지 않는다(PC의 옛 video 예외를 걷음): 강사 모집에 「영상: 예」가 붙어도 빠진다.
    assert.equal(그록.강사모집카드({ title, video: true }), true, `영상 표시로 PC가 지도에 남김: ${title}`);
  }
  for (const title of [...표.공모.실제, ...표.공모.꼴]) {
    assert.equal(공모전인가(공모(title)), true, `서버가 지도에서 뺌: ${title}`);
    assert.equal(그록.강사모집카드({ title, video: false }), false, `PC가 지도에서 뺌: ${title}`);
  }
  // 두 자리는 같은 함수다. 제목을 220자로 다듬는 것까지 같아, 띄어쓰기가 흐트러진 제목도 같은 답이다.
  assert.equal(그록.사람모집제목인가('  AI 교육\n강사   재모집 '), true);
  // 모집 낱말 「공모」는 「공모전」이 아니다: 갈래 칸에 「강사 공모전」이 와도 사람 꼴이 아니고, 제목 「AI 교육 강사 공모전」도 남는다(한계 13).
  assert.equal(그록.사람꼴인가('강사 공모전'), false);
  assert.equal(그록.사람꼴인가('강사 공모'), true);
  assert.equal(공모전인가(공모('AI 교육 강사 공모전', '강사 공모전')), true);
  // 갈래 칸은 차례를 따지지 않는다(한계 14): 사람 꼴이 있기만 하면 뺀다.
  assert.equal(공모전인가(공모('AI 교육 강사 모집 홍보영상 공모전', '공모전(강사 모집 홍보영상)')), false);
  assert.equal(공모전인가(공모('2027 AI 리터러시 교육', '강사 인력풀 모집')), false);
});

test('공모 지도 경계(수집 서버 d 검수 GPT A2 · 카본 C2 · C3): 규칙의 낱말마다 표 제목 속 그 낱말 한 자리를 같은 길이의 빈칸(□)으로 지우면 갈래가 뒤집히는 제목이 표에 있고, 잇단 모집 낱말은 둘째 낱말이 뒤집기를 만든다', async () => {
  const { 공모전인가 } = await 부르기('lib/내보내기.mjs');
  const 그록 = require('../tools/lib/grok-contests.cjs');
  const 표 = 제목표();
  const [, ...개수] = /사람 실제 (\d+) · 꼴 (\d+), 공모 실제 (\d+) · 꼴 (\d+)/.exec(표.설명) || [];
  assert.deepEqual(개수.map(Number), [표.사람.실제.length, 표.사람.꼴.length, 표.공모.실제.length, 표.공모.꼴.length], '표 설명의 개수가 표와 같다');
  // 갈래마다 지우기 전의 답: 사람 꼴을 이루는 낱말(역할 · 꾸밈 · 모집 · 풀)은 사람 모집(참)에서 지우면 거짓이 되고, 작품 낱말과 역할을 부정하는
  // 「비」는 공모전(거짓)에서 지우면 참이 된다.
  const 목록 = {
    역할: [true, ['강사', '교수자', '튜터', '멘토', '퍼실리테이터', '컨설턴트', '코치', '전문가', '전문 인력', '강의 인력', '교육 인력', '운영 기관', '수행 기관', '위탁 기관', '대행 기관']],
    꾸밈: [true, ['을', '를', '재', '단', '진', '연중', '긴급', '추가', '공개', '신규', '상시', '수시', '예비', '후보', '후속', '분야별', '구성', '2차', '1기', '2명', '3인', '및']],
    모집: [true, ['모집', '채용', '위촉', '선정', '공모', '등록', '신청', '접수']],
    풀: [true, ['인재풀', '인재뱅크', '풀', '은행', '은행제', '뱅크', 'pool', '인력풀', '인력은행', '인력뱅크']],
    작품: [false, ['공모전', '공모', '경진대회', '대회', '콘테스트', '챌린지', '어워드', '영화제', '페스티벌', '출품', 'contest', 'competition', 'award', 'festival', 'challenge']],
    부정: [false, ['비']],
  };
  // 낱말 속 빈칸은 제목에서 붙여 써도 된다(「운영 기관」은 「운영기관」도 찾는다). 영어는 대소문자를 가리지 않는다.
  const 찾기 = (w) => new RegExp(w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/ /g, '\\s*'), 'gi');
  const 지움 = (t, i, n) => t.slice(0, i) + '□'.repeat(n) + t.slice(i + n);
  const 모든낱말 = [...Object.values(목록).flatMap(([, 낱말들]) => 낱말들), '해커톤', 'hackathon'];
  /** 지우기 전 답이 원답인 제목 가운데, 낱말 w의 한 자리를 지우면 답이 뒤집히는 제목들. 더 긴 낱말 속 자리(「인재풀」의 「재」, 「예비」의 「비」,
   *  「공모전」의 「공모」)는 그 낱말의 자리가 아니라 세지 않는다. */
  const 뒤집는제목 = (w, 원답, 제목들) => 제목들.filter((t) => {
    if (그록.사람모집제목인가(t) !== 원답) return false;
    const 긴자리 = 모든낱말.filter((x) => x.length > w.length).flatMap((x) => [...t.matchAll(찾기(x))].map((m) => [m.index, m.index + m[0].length]));
    return [...t.matchAll(찾기(w))].some((m) => !긴자리.some(([s, e]) => s <= m.index && m.index + m[0].length <= e)
      && 그록.사람모집제목인가(지움(t, m.index, m[0].length)) !== 원답);
  });
  const 제목들 = [...표.사람.실제, ...표.사람.꼴, ...표.공모.실제, ...표.공모.꼴];
  for (const [갈래, [원답, 낱말들]] of Object.entries(목록)) {
    for (const w of 낱말들) assert.ok(뒤집는제목(w, 원답, 제목들).length > 0, `${갈래} 낱말 「${w}」의 자리를 지워 뒤집히는 제목이 표에 없다`);
  }
  // 해커톤 · hackathon은 서버가 영상 표시 없는 공모 카드를 개발 경진 규칙으로 따로 빼(PC는 남긴다) 표에 둘 수 없다. 규칙 함수로 바로 본다.
  for (const [w, t] of [['해커톤', 'AI 교육 강사 모집 홍보영상 해커톤'], ['hackathon', 'AI 멘토 모집 기념 GenAI hackathon']]) {
    assert.equal(그록.사람모집제목인가(t), false, t);
    assert.deepEqual(뒤집는제목(w, false, [t]), [t], `「${w}」를 지우면 사람 모집이다`);
    assert.equal(공모전인가({ ...공고(), section: 'contest', title: t, facts: [{ name: '갈래', value: '공모전', sourceUrl: 주소, quote: '공모전' }] }), false, '서버는 개발 경진으로 뺀다');
  }
  // 잇단 모집 낱말: 「강사은행 등록 공모」에서 앞 낱말(등록)만 지우면 둘째 낱말(공모)이 작품 낱말로 남아 거짓이 되고, 둘째 낱말까지 지우면 참으로
  // 돌아온다 — 뒤집기를 만드는 것은 둘째 낱말이다.
  const 모집둘 = /(모집|채용|위촉|선정|공모(?!전)|등록|신청|접수)(\s*)(모집|채용|위촉|선정|공모(?!전)|등록|신청|접수)/g;
  const 잇단 = [...표.사람.실제, ...표.사람.꼴].flatMap((t) => [...t.matchAll(모집둘)].map((m) => {
    const 앞만 = 지움(t, m.index, m[1].length);
    return [t, 그록.사람모집제목인가(앞만), 그록.사람모집제목인가(지움(앞만, m.index + m[1].length + m[2].length, m[3].length))];
  }));
  assert.deepEqual(잇단.filter(([, 앞만, 둘다]) => 앞만 === false && 둘다 === true).map(([t]) => t), ['평생학습관 강사은행 등록 공모', 'AI 강사 인력풀 등록 공모']);
  // 규칙 쪽에서도 본다: 규칙 글의 잇단 모집 낱말 자리(모집말들의 둘째 모집말)를 같은 길이의 빈칸으로 지운 규칙으로는 「선정 공모」 · 「등록 공모」로
  // 끝나는 표의 사람 모집 제목이 모두 틀린다(작품 낱말 「공모」가 사람 꼴 뒤에 남는다).
  const Module = require('node:module');
  const 규칙파일 = require.resolve('../tools/lib/grok-contests.cjs');
  const 규칙글 = fs.readFileSync(규칙파일, 'utf8');
  const 잇단줄 = 'const 모집말들 = `${모집말}(?:\\\\s*${모집말})*`;';
  assert.ok(규칙글.includes(잇단줄), '규칙 글에서 잇단 모집 낱말 자리를 찾지 못했다');
  const 지운규칙 = new Module(규칙파일, module);
  지운규칙.filename = 규칙파일;
  지운규칙.paths = Module._nodeModulePaths(path.dirname(규칙파일));
  지운규칙._compile(규칙글.replace(잇단줄, 잇단줄.replace('${모집말})*', '□'.repeat('${모집말}'.length) + ')*')), 규칙파일);
  assert.deepEqual([...표.사람.실제, ...표.사람.꼴].filter((t) => 지운규칙.exports.사람모집제목인가(t) !== true),
    ['2026년 디지털배움터 운영기관 선정 공모', '평생학습관 강사은행 등록 공모', 'AI 강사 인력풀 등록 공모']);
});

test('공모 지도 경계(수집 서버 d 검수 GPT B2): 220자를 넘는 제목은 두 자리 모두 띄어쓰기를 한 칸으로 줄인 앞 220자로 가른다 — 작품 낱말이 220자 밖으로 잘리면 사람 모집이다', async () => {
  const { 공모전인가 } = await 부르기('lib/내보내기.mjs');
  const 그록 = require('../tools/lib/grok-contests.cjs');
  const 공모 = (title) => ({ ...공고(), section: 'contest', title, facts: [{ name: '갈래', value: '공모전', sourceUrl: 주소, quote: '공모전' }] });
  const 꼬리 = ' 강사 모집 홍보영상 공모전';
  // 줄인 앞 220자가 「… 강사 모집」에서 끝난다. 섞인 것은 줄이기 전에 자르면 「… 강」에서 끝나는 꼴이다(줄이고 자르는 차례까지 본다).
  const 긴 = '가'.repeat(214) + 꼬리;
  const 섞인 = '가'.repeat(107) + ' \n\t ' + '가'.repeat(106) + '  강사 \n 모집 홍보영상\t\t공모전';
  for (const t of [긴, 섞인]) {
    assert.ok(t.length > 220);
    assert.equal(그록.사람모집제목인가(t), true, '사람모집제목인가');
    assert.equal(공모전인가(공모(t)), false, '서버가 지도에 남김');
    assert.equal(그록.강사모집카드({ title: t, video: false }), true, 'PC가 지도에 남김');
  }
  // 대조: 215자 제목은 작품 낱말까지 220자 안이라 공모전이다.
  const 짧은 = '가'.repeat(200) + 꼬리;
  assert.deepEqual([그록.사람모집제목인가(짧은), 공모전인가(공모(짧은)), 그록.강사모집카드({ title: 짧은, video: false })], [false, true, false]);
});

test('공모 지도 경계(c 사슬 r2 설계 검토 필수 1 · d 검수 GPT B1): 서버 공모보고서가 쓴 보고서를 PC 받기처럼 report-<sha256>.json으로 두고 보고서읽기로 읽어도, 서버가 남긴 공모전은 하나도 빠지지 않고 강사 모집은 하나도 없다. 강사 모집이 섞인 옛 꼴 보고서도 공모전만 남는다', async (t) => {
  const { 공모보고서 } = await 부르기('lib/내보내기.mjs');
  const 그록 = require('../tools/lib/grok-contests.cjs');
  const crypto = require('node:crypto');
  const 표 = 제목표();
  const 갈래 = { name: '갈래', value: '공모전', sourceUrl: 주소, quote: '공모전' };
  const 공모전들 = [...표.공모.실제, ...표.공모.꼴];
  const 섞음 = [...표.사람.실제, ...표.사람.꼴, ...공모전들].map((title) => ({ ...공고(), section: 'contest', title, facts: [갈래] }));
  const 보고 = 공모보고서({ who: 'gpt', slot: '2026-12-19T01:30:00.000Z', job: 'contest-gpt', cards: 섞음 });
  assert.deepEqual(보고.items.map((x) => x.title), 공모전들, '서버는 공모전만 차례대로 싣는다');
  // PC 받기(tools/수집서버/받기.cjs 공모검사)와 같은 길: 서버 본문 바이트 그대로 그록공모전/report-<본문 sha256>.json에 두고 읽는다.
  const 뿌리 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-contest-read-'));
  t.after(() => fs.rmSync(뿌리, { recursive: true, force: true }));
  const 바이트 = Buffer.from(JSON.stringify(보고, null, 2) + '\n');
  fs.mkdirSync(path.join(뿌리, '그록공모전'));
  fs.writeFileSync(path.join(뿌리, '그록공모전', `report-${crypto.createHash('sha256').update(바이트).digest('hex')}.json`), 바이트);
  const 읽음 = 그록.보고서읽기(뿌리);
  assert.equal(읽음.length, 1);
  assert.deepEqual(읽음[0].items.map((x) => x.title), 공모전들, 'PC가 서버가 남긴 공모전을 다시 빼지 않는다');
  // GPT d 검수 B1: 서버가 이미 거른 보고서만 읽으면 PC 거르기(보고서읽기)를 지나는 강사 모집이 없다. 12-14 ~ 12-17에 받아 둔 옛 꼴 보고서처럼
  // 강사 모집과 공모전이 섞인 보고서(보고서마다 100개까지, 공식 주소를 읽지 못한 공고는 찾은 주소만, 영상 표시가 붙은 강사 모집 포함)를 함께 두고
  // 읽으면 옛 보고서에서는 공모전만 남고 서버 보고서는 그대로다.
  const 옛섞음 = [...표.사람.실제, ...표.사람.꼴].flatMap((사람, i) => [사람, 공모전들[i]]).filter(Boolean);
  assert.ok(옛섞음.length > 100 && 옛섞음.length <= 200);
  const 옛줄 = 옛섞음.map((title, i) => ({ title, organizer: '', edition: '', noticeId: '', video: i % 3 === 0,
    discoveryUrl: `https://contest.synk-qa.kr/notice/${i + 1}`, officialUrl: i % 2 ? `https://contest.synk-qa.kr/notice/${i + 1}` : '',
    ai: { status: 'unconfirmed' }, deadline: { date: '', kst: '' }, deliverables: { items: [] } }));
  const 옛회차 = ['2026-12-15_0830', '2026-12-16_1430'];
  for (const [k, reportId] of 옛회차.entries()) {
    const 옛바이트 = Buffer.from(JSON.stringify({ schema: 'synk-grok-contests-v1', reportId, ...(k ? { finder: 'gpt' } : {}), reports: [`${reportId}.md`],
      importedAt: `2026-12-1${5 + k}T00:00:00.000Z`, items: 옛줄.slice(k * 100, k * 100 + 100) }, null, 2) + '\n');
    fs.writeFileSync(path.join(뿌리, '그록공모전', `report-${crypto.createHash('sha256').update(옛바이트).digest('hex')}.json`), 옛바이트);
  }
  const 다시읽음 = 그록.보고서읽기(뿌리);
  assert.deepEqual(다시읽음.map((r) => r.reportId), [...옛회차, 보고.reportId], '회차 차례로 읽는다');
  assert.deepEqual(다시읽음.slice(0, 2).flatMap((r) => r.items.map((x) => x.title)), 옛섞음.filter((x) => 공모전들.includes(x)), '옛 보고서에서는 공모전만 남는다');
  assert.deepEqual(다시읽음[2].items.map((x) => x.title), 공모전들);
});

test('공모 지도 경계(수집 서버 c 검수 카본 C1 · r2 설계 검토): 「및단」이 거듭되는 220자 제목과 무작위로 지은 220자 제목 5,000개도 가르기가 곧바로 끝난다(따로 띄운 프로세스가 20초 안에 끝나야 한다)', () => {
  // 고치기 전에는 첫 제목 하나가 2분 넘게 돌았다. 정규식은 이벤트 고리를 막으므로 시험 제한 시간 대신 자식 프로세스의 제한 시간으로 잰다.
  // r2에서 규칙이 tools/lib/grok-contests.cjs로 옮겨 가며 모집 낱말과 풀 꼴, 괄호 비우기가 늘어, 그 조각을 섞은 무작위 제목 5,000개로도 잰다(씨앗을 고정해 늘 같은 제목).
  const 대본 = `import { pathToFileURL } from 'node:url';
    const m = await import(pathToFileURL(process.argv[1]).href);
    const 갈래 = { name: '갈래', value: '공모전', sourceUrl: 'https://example.test/', quote: '공모전' };
    const 제목들 = ['강사 ' + '및단'.repeat(40) + ' 안내', '강사 ' + '및 단단단단'.repeat(18) + ' 안내', '강사 ' + '및'.repeat(120) + ' 안내',
      '강사 ' + '(가)및단'.repeat(20) + ' 안내', '강사 ' + '및추가'.repeat(30) + ' 안내', '강사 ' + '및 a[b]'.repeat(30) + ' 안내', '강사 ' + '및 모집'.repeat(30) + '단',
      '강사' + '·보조강사'.repeat(30) + ' 안내', '강사풀' + ' 상시'.repeat(70) + ' 안내', '강사 ' + '2차 '.repeat(70) + '안내', '인력풀' + ' 및 가'.repeat(50),
      '강사 ' + '을를'.repeat(100), '강사 ' + '(가)'.repeat(50) + ' 모', '강사 및' + '모집'.repeat(100) + '가', '강사' + '은행'.repeat(100)];
    const 조각 = ['강사', '멘토', '코치', '전문가', '교육 인력', '운영 기관', '인력', '및', '및 ', '단', '진', '재', '을', '를', '·', ',', '보조', '풀', '인재풀', '은행제', '뱅크',
      '모집', '공모', '공모전', '등록', '신청', '접수', '선정', '추가', '공개', '상시', '연중', '긴급', '구성', '후속', '1', '12', '차', '기', '명', ' ', '  ', '(', ')', '[', ']',
      '(가)', '[나]', '및단', '대회', '영상', 'AI'];
    let 씨 = 20261218;
    const 난수 = () => { 씨 = (씨 + 0x6D2B79F5) | 0; let x = Math.imul(씨 ^ (씨 >>> 15), 1 | 씨); x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x; return ((x ^ (x >>> 14)) >>> 0) / 4294967296; };
    for (let i = 0; i < 5000; i++) { let t = ''; while (t.length < 220) t += 조각[Math.floor(난수() * 조각.length)]; 제목들.push(t); }
    let 가장 = 0;
    for (const t of 제목들) { const s = performance.now(); m.공모전인가({ section: 'contest', title: t.slice(0, 220), facts: [갈래] }); 가장 = Math.max(가장, performance.now() - s); }
    console.log(JSON.stringify({ 가장, 수: 제목들.length }));`;
  const r = spawnSync(process.execPath, ['--input-type=module', '-e', 대본, path.join(코드, 'lib/내보내기.mjs')], { encoding: 'utf8', timeout: 20000 });
  assert.equal(r.signal, null, '20초 안에 끝나지 않았다');
  assert.equal(r.status, 0, r.stderr);
  const { 가장, 수 } = JSON.parse(r.stdout.trim().split('\n').pop());
  assert.equal(수, 5015);
  assert.ok(가장 < 2000, `제목 하나에 ${가장}ms`);
});

test('제목 다듬기와 사람 모집 가르기의 되돌이(수집 서버 d 검수 ReDoS): 「모집공고」 · 「모집 공고 」가 거듭되는 220자 제목에서 제목글이, 겹친 괄호와 「및 강사」가 거듭되는 제목에서 사람모집제목인가가 곧바로 끝난다(따로 띄운 프로세스가 20초 안에, 제목 하나 200ms 안에)', async () => {
  // 고치기 전 꼬리말(겹친 되풀이)은 「모집공고」 24번 뒤에 한 글자만 붙어도 2초가 걸렸고 한 번 늘 때마다 두 배였다. 정규식은 이벤트 고리를 막으므로
  // 따로 띄운 프로세스의 제한 시간으로 잰다. 뜻은 그대로다: 꼬리의 모집 · 공고 낱말은 몇 개가 붙어 있어도 떼고, 괄호 속 차례는 남긴다.
  const { 제목글 } = await 부르기('lib/맞추기.mjs');
  for (const [제목, 답] of [['AI 강사 모집공고', 'ai강사'], ['AI 강사 모집 공고', 'ai강사'], ['[공고] AI 강사 모집 안내', 'ai강사'], ['AI 강사 공고모집', 'ai강사'],
    ['AI 강사 신청 접수', 'ai강사'], ['2027년 AI 강사 모집', 'ai강사'], ['AI 강사 모집 (2차)', 'ai강사모집2차']]) assert.equal(제목글(제목), 답, 제목);
  const 대본 = `import { pathToFileURL } from 'node:url';
    import { createRequire } from 'node:module';
    const { 제목글 } = await import(pathToFileURL(process.argv[1]).href);
    const 그록 = createRequire(process.argv[2])(process.argv[2]);
    const 재기 = (f, 글들) => 글들.map((t) => { const s = performance.now(); f(t); return [t.length, performance.now() - s]; });
    const 제목 = ['모집공고'.repeat(55), '모집공고'.repeat(54) + '가', '모집 공고 '.repeat(36) + '가', '모집 공고 '.repeat(36) + '모', '공고'.repeat(109) + '가',
      ' 모집'.repeat(73) + '가', '\\t모집\\n공고 '.repeat(31) + '가', '[공고] '.repeat(44) + '가'];
    const 사람 = ['('.repeat(110) + ')'.repeat(110), '['.repeat(110) + ']'.repeat(110), '(['.repeat(55) + '])'.repeat(55), '(가'.repeat(73) + ')'.repeat(73),
      '강사 ' + '및 강사'.repeat(50) + ' 모집', '강사' + ' 및 강사'.repeat(43) + '가', '강사 ' + '(및 강사)'.repeat(30) + ' 모집', '강사 ' + '및 강사 모집 '.repeat(30) + '공모전'];
    console.log(JSON.stringify({ 제목: 재기(제목글, 제목), 사람: 재기(그록.사람모집제목인가, 사람) }));`;
  const r = spawnSync(process.execPath, ['--input-type=module', '-e', 대본, path.join(코드, 'lib/맞추기.mjs'), require.resolve('../tools/lib/grok-contests.cjs')], { encoding: 'utf8', timeout: 20000 });
  assert.equal(r.signal, null, '20초 안에 끝나지 않았다');
  assert.equal(r.status, 0, r.stderr);
  const 잰 = JSON.parse(r.stdout.trim().split('\n').pop());
  assert.deepEqual([잰.제목.length, 잰.사람.length], [8, 8]);
  for (const [갈래, 줄] of Object.entries(잰)) {
    for (const [길이, ms] of 줄) {
      assert.ok(길이 >= 150 && 길이 <= 260, `${갈래} ${길이}자`);
      assert.ok(ms < 200, `${갈래} ${길이}자 제목 하나에 ${ms}ms`);
    }
  }
});

test('판 만들기(수집 서버 검수 b GB9): 근거 주소만 있고 값이 빈 「지원 자격」 사실은 카드의 eligibility 글로 채워 지원 자격이 숨지 않는다', async () => {
  const { 줄만들기 } = await 부르기('lib/판만들기.mjs');
  const card = { ...공고(), id: 'lecturer-bbbb', keys: [], sources: [], foundBy: ['gpt'], firstSeenAt: '2026-12-03T00:00:00.000Z', lastSeenAt: '2026-12-03T00:00:00.000Z', labels: [],
    facts: [...공고().facts, { name: '지원 자격', value: '', sourceUrl: 주소, quote: '', check: '확인됨' }] };
  const 자격 = 줄만들기(card).facts.filter((f) => f.label === '지원 자격');
  // 수집 서버 c 검수 GC3: 채운 글은 그 근거에서 읽은 글이 아니라 근거 주소와 확인 결과를 붙이지 않는다.
  assert.deepEqual(자격.map((f) => [f.value, f.source ?? null, f.check ?? null]), [['강의 경력 1년 이상', null, null]]);
  const 없음 = 줄만들기({ ...card, eligibility: null }).facts.filter((f) => f.label === '지원 자격');
  assert.deepEqual(없음.map((f) => [f.value, f.source, f.check]), [['', 주소, '확인됨']], 'eligibility도 없으면 근거 주소와 그 근거의 확인 결과만 남긴다');
});

test('소식 문서(수집 서버 검수 b GB7 · GB10): 문서 읽기가 실패한 회차도 PC 대화 받기로 받았으면 받은 결과로 보이고, 강사 모집은 어제 0시 앞 회차도 70시간 창 안이면 60개 한도에 밀리지 않고 늦음으로 남는다', async (t) => {
  const 뿌리 = 임시뿌리(t);
  const { 상태문서 } = await 부르기('lib/상태.mjs');
  const { 목록읽기 } = await 부르기('lib/목록.mjs');
  const { 줄들 } = await 부르기('lib/바탕.mjs');
  const 일 = 목록읽기().filter((j) => j.id === 'lecturer-gemini');
  const 실패 = { job: 'lecturer-gemini', slot: '2026-12-19T23:00:00.000Z', startedAt: '2026-12-20T00:10:00.000Z', finishedAt: '2026-12-20T00:12:00.000Z', result: 'failed', code: 'BAD_OUTPUT', cards: 0 };
  fs.writeFileSync(path.join(뿌리, 'state', 'lane-docs.json'), JSON.stringify({ lane: 'docs', state: 'idle', startedAt: '2026-12-18T00:00:00.000Z', runs: {}, history: [실패] }));
  const now = Date.parse('2026-12-20T12:00:00+09:00');
  const 행 = () => 상태문서(뿌리, { 목록: 일, now }).jobs.find((j) => j.scheduledAt === '2026-12-19T23:00:00.000Z');
  assert.deepEqual([행().result, 행().code], ['failed', 'format-bad-output']);
  기록쓰기(뿌리, 'lecturer-gemini@2026-12-20T08:00', { at: '2026-12-20T02:00:00.000Z', status: 'ok' });
  assert.deepEqual([행().result, 행().code, 행().startedAt, 행().finishedAt], ['ok', null, '2026-12-20T00:10:00.000Z', '2026-12-20T02:00:00.000Z']);
  // 둘째 회차 GA5: PC가 09:05에 먼저 받고 문서 읽기가 09:10에 시작해 실패했으면 시작 때를 붙이지 않는다(시작과 끝이 뒤집히지 않게).
  기록쓰기(뿌리, 'lecturer-gemini@2026-12-20T08:00', { at: '2026-12-20T00:05:00.000Z', status: 'ok' });
  assert.deepEqual([행().result, 행().startedAt, 행().finishedAt], ['ok', null, '2026-12-20T00:05:00.000Z']);
  // 둘째 회차 GA4: 결과가 failed이거나 없는 받은 기록은 실제 실패 기록을 덮지 않는다.
  for (const 틀린 of [{ at: '2026-12-20T02:00:00.000Z', status: 'failed' }, { at: '2026-12-20T02:00:00.000Z' }]) {
    기록쓰기(뿌리, 'lecturer-gemini@2026-12-20T08:00', 틀린);
    assert.deepEqual([행().result, 행().code], ['failed', 'format-bad-output'], JSON.stringify(틀린));
  }
  // 70시간 창: 모든 일을 실은 문서(60개 한도)에서도 어제 0시 앞의 강사 모집 늦은 회차가 빠지지 않고, 다른 일은 예전처럼 어제 0시부터다.
  for (const 줄 of 줄들) fs.writeFileSync(path.join(뿌리, 'state', `lane-${줄}.json`), JSON.stringify({ lane: 줄, state: 'idle', startedAt: '2026-12-01T00:00:00.000Z', runs: {}, history: [] }));
  기록지우기(뿌리);
  const 늦게 = Date.parse('2026-12-21T23:30:00+09:00'); // 이때는 모든 일의 회차가 60개를 넘는다
  const 문서 = 상태문서(뿌리, { 목록: 목록읽기(), now: 늦게 });
  assert.equal(문서.jobs.length, 60);
  assert.deepEqual(문서.jobs.filter((j) => j.id === 'lecturer-gemini').map((j) => [j.scheduledAt, j.result]).at(-1), ['2026-12-18T23:00:00.000Z', 'late']);
  assert.ok(문서.jobs.every((j) => j.id === 'lecturer-gemini' || j.scheduledAt >= '2026-12-19T15:00:00.000Z'));
  기록쓰기(뿌리, 'lecturer-gemini@2026-12-19T08:00', { at: '2026-12-21T00:05:00.000Z', status: 'ok' });
  assert.equal(상태문서(뿌리, { 목록: 일, now: 늦게 }).jobs.find((j) => j.scheduledAt === '2026-12-18T23:00:00.000Z').result, 'ok');
});

test('PC 대화 받기(수집 서버 검수 b GB1): 옮긴 칸의 글도 서버와 같은 가리기를 거친 뒤 PC 임시 파일에 쓴다', async (t) => {
  const 꼴 = JSON.parse(fs.readFileSync(path.join(코드, '카드스키마.json'), 'utf8'));
  const 카드 = { ...공고(), summary: '문의 help@lll.synk-qa.kr 010-1234-5678', facts: [{ ...공고().facts[0], quote: '담당 help@lll.synk-qa.kr' }, 공고().facts[1]] };
  const 답 = await 대화읽기(t, [새화면답('lecturer-gemini@2026-12-19T08:00', JSON.stringify({ report: '담당자 메일 help@lll.synk-qa.kr', unavailable: [], cards: [카드] }))], ['2026-12-19T08:00'], 꼴);
  assert.equal(답.data.length, 1);
  assert.doesNotMatch(JSON.stringify(답), /help@lll|010-1234-5678/);
  assert.match(답.data[0][1].report, /\[가림\]/);
  assert.equal(답.data[0][1].cards[0].deadline, '2026-12-20', '가릴 것이 아닌 글은 그대로다');
});

test('PC 대화 받기(수집 서버 검수 b GB11 · GPT b A3 · 카본 b A2): 끝 표식은 받을 회차의 것만 세고, 옛 화면 글도 읽으며, 끝 표식이 없거나 본문이 깨졌거나 비면 읽지 못함이다', async (t) => {
  const 좋은 = JSON.stringify({ report: '공고 하나', unavailable: [], cards: [공고()] });
  const 열쇠 = 'lecturer-gemini@2026-12-20T08:00';
  // 앞 회차 답만 있는 대화: 오늘 회차의 끝 표식이 없으니 실패로 센다(앞 회차의 끝 표식으로 기다림을 끝내지 않는다).
  assert.deepEqual(await 대화읽기(t, [새화면답('lecturer-gemini@2026-12-19T08:00', 좋은)], ['2026-12-20T08:00']), { data: [], failed: 1, unreadable: 0, unseen: 1 });
  // 옛 화면: JSON이 화면 글에 그대로 보인다.
  const 옛화면 = new 요소('model-response', [new 요소('p', [`SYNK-COLLECT-BEGIN ${열쇠}\n${좋은}\nSYNK-COLLECT-END ${열쇠}`])]);
  assert.deepEqual((await 대화읽기(t, [옛화면], ['2026-12-20T08:00'])).data.map(([f]) => f), ['lecturer-gemini@2026-12-20T08-00.json']);
  // 새 화면의 화면 글에는 JSON이 보이지 않는다(가짜 문서도 실제처럼 접힌 칸을 숨긴다).
  assert.doesNotMatch(새화면답(열쇠, 좋은).innerText, /"report"/);
  // 맞는 JSON인데 끝 표식이 없다 · 두 표식 사이 JSON이 깨졌다 · 두 표식 사이가 비었다 → 읽지 못함.
  for (const 답 of [새화면답(열쇠, 좋은, { 끝: false }), 새화면답(열쇠, 좋은.slice(0, -3)),
    new 요소('model-response', [new 요소('p', [`SYNK-COLLECT-BEGIN ${열쇠}`]), new 요소('p', [`SYNK-COLLECT-END ${열쇠}`])])]) {
    assert.deepEqual(await 대화읽기(t, [답], ['2026-12-20T08:00']), { data: [], failed: 0, unreadable: 1, unseen: 0 });
  }
});

test('PC 대화 받기(수집 서버 c 검수 GC5 · GB3 · GC8 · d 검수 GPT B3 · 카본 D2): 여러 회차를 함께 받을 때 모든 회차의 끝 표식을 기다리고(일마다 한 번), 보이지 않은 회차는 회차마다 세며, 줄이 바뀐 시작 표식도 읽지 못함으로 센다. 기다림은 블록 읽기와 같은 글 · 대소문자로 본다', async (t) => {
  const 좋은 = JSON.stringify({ report: '공고 하나', unavailable: [], cards: [공고()] });
  const 어제 = 'lecturer-gemini@2026-12-19T08:00', 오늘 = 'lecturer-gemini@2026-12-20T08:00', 둘 = ['2026-12-19T08:00', '2026-12-20T08:00'];
  const 파일들 = (답) => 답.data.map(([f]) => f);
  // 어제 답이 먼저 보이고 오늘 답은 기다리는 사이에 그려진다: 어제 끝 표식으로 기다림을 끝내지 않고 오늘 답까지 읽는다.
  // GPT d 검수 B3: 기다림의 판정도 적어, 첫 판정(어제 끝 표식만 보임)이 거짓이고 오늘 답이 그려진 뒤에야 참인지, 기다림이 일(태스크)마다 한 번
  // 받을 회차 열쇠를 모두 넘겨 불리는지(대화복구.cjs collect의 waitForFunction) 본다.
  const 늦은판정 = [], 늦은불림 = [];
  const 늦은 = await 대화읽기(t, [새화면답(어제, 좋은)], 둘, undefined, { 늦게: [새화면답(오늘, 좋은)], 판정: 늦은판정, 불림: 늦은불림 });
  assert.deepEqual([파일들(늦은), 늦은.failed, 늦은.unreadable, 늦은.unseen], [['lecturer-gemini@2026-12-19T08-00.json', 'lecturer-gemini@2026-12-20T08-00.json'], 0, 0, 0]);
  assert.deepEqual(늦은판정, [false, true], '어제 끝 표식만으로 기다림을 끝내지 않는다');
  assert.deepEqual(늦은불림, [[어제, 오늘]], '일 하나에 한 번, 받을 회차를 모두 넘긴다');
  // 어제 답만 끝내 보이면 오늘 회차는 보이지 않은 회차로 센다(어제 회차를 보았다고 오늘 회차의 누락을 묻지 않는다).
  const 어제만판정 = [], 어제만불림 = [];
  const 어제만 = await 대화읽기(t, [새화면답(어제, 좋은)], 둘, undefined, { 판정: 어제만판정, 불림: 어제만불림 });
  assert.deepEqual([파일들(어제만), 어제만.failed, 어제만.unreadable, 어제만.unseen], [['lecturer-gemini@2026-12-19T08-00.json'], 0, 0, 1]);
  assert.deepEqual([어제만판정, 어제만불림.length], [[false, '시간 초과'], 1], '시간이 다 된 뒤에 읽는다');
  // 끝 표식은 있으나 본문이 깨진 어제 답이 기다림을 끝내지 않는다: 늦게 그려진 오늘 답을 읽고, 어제 회차는 읽지 못함이다.
  const 깨진판정 = [], 깨진불림 = [];
  const 깨진 = await 대화읽기(t, [새화면답(어제, 좋은.slice(0, -3))], 둘, undefined, { 늦게: [새화면답(오늘, 좋은)], 판정: 깨진판정, 불림: 깨진불림 });
  assert.deepEqual([파일들(깨진), 깨진.failed, 깨진.unreadable, 깨진.unseen], [['lecturer-gemini@2026-12-20T08-00.json'], 0, 1, 0]);
  assert.deepEqual([깨진판정, 깨진불림.length], [[false, true], 1]);
  // 카본 d 검수 D2: 기다림도 블록 읽기와 같은 글(화면 글과, 코드 칸을 풀고 블록 · 줄바꿈 뒤에 줄을 넣은 사본의 글)을 대소문자 없이 본다.
  // <br>로 줄이 바뀐 끝 표식과 소문자 표식에서 첫 판정에 끝나고(25초를 다 쓰지 않는다) 그 답을 읽는다.
  const 칸 = (json) => new 요소('code-block', [new 요소('div', ['JSON']), new 요소('pre', [new 요소('code', [json])], { 숨김: true })]);
  for (const [이름, 답] of [
    ['<br> 끝 표식', new 요소('model-response', [new 요소('p', [`SYNK-COLLECT-BEGIN ${오늘}`]), 칸(좋은), new 요소('p', ['SYNK-COLLECT-END', new 요소('br'), 오늘])])],
    ['소문자 표식', new 요소('model-response', [new 요소('p', [`synk-collect-begin ${오늘}`]), 칸(좋은), new 요소('p', [`synk-collect-end ${오늘}`])])],
  ]) {
    const 판정 = [];
    const 읽음 = await 대화읽기(t, [답], ['2026-12-20T08:00'], undefined, { 판정 });
    assert.deepEqual(판정, [true], 이름);
    assert.deepEqual([파일들(읽음), 읽음.failed, 읽음.unreadable, 읽음.unseen], [['lecturer-gemini@2026-12-20T08-00.json'], 0, 0, 0], 이름);
  }
  // GC8: 시작 표식 다음 줄에 회차 열쇠가 오고 끝이 잘린 답도 읽지 못함이다(블록 읽기와 같은 공백 · 회차 경계).
  const 줄바꿈 = new 요소('model-response', [new 요소('p', [`SYNK-COLLECT-BEGIN\n${오늘}`]), new 요소('p', ['{"report":"공고'])]);
  assert.deepEqual(await 대화읽기(t, [줄바꿈], ['2026-12-20T08:00']), { data: [], failed: 0, unreadable: 1, unseen: 0 });
});

test('PC 대화 받기(수집 서버 c 검수 GB4 · d 검수 GPT B4): 임시 파일에 처음 쓰는 글부터 가린 글이고, 가리기 전 글을 먼저 쓰고 고쳐 쓰지 않으며, 동기 쓰기로도 가리기 전 글이 임시 폴더에 닿지 않는다', async (t) => {
  const 꼴 = JSON.parse(fs.readFileSync(path.join(코드, '카드스키마.json'), 'utf8'));
  const 프 = require('node:fs/promises');
  const { syncBuiltinESMExports } = require('node:module');
  const 원래 = { writeFile: 프.writeFile, appendFile: 프.appendFile, open: 프.open };
  const 쓴것 = [];
  프.writeFile = async function (file, 글, ...rest) { 쓴것.push(['writeFile', String(file), String(글)]); return 원래.writeFile.call(this, file, 글, ...rest); };
  프.appendFile = async function (file, 글, ...rest) { 쓴것.push(['appendFile', String(file), String(글)]); return 원래.appendFile.call(this, file, 글, ...rest); };
  프.open = async function (file, ...rest) { 쓴것.push(['open', String(file), '']); return 원래.open.call(this, file, ...rest); };
  // GPT d 검수 B4: 동기 쓰기도 엿본다. writeFileSync · appendFileSync는 쓴 글을, openSync는 쓰기로 연 것만 fd와 자리를 적어 writeSync가 그 자리에
  // 쓴 글을 적는다(읽기로 연 fd와 표준 출력은 적지 않는다).
  const 동기원래 = { writeFileSync: fs.writeFileSync, appendFileSync: fs.appendFileSync, openSync: fs.openSync, writeSync: fs.writeSync };
  const 쓰기로연 = new Map(), 동기쓴것 = [];
  const 쓰기깃발 = (flags) => (typeof flags === 'number'
    ? (flags & (fs.constants.O_WRONLY | fs.constants.O_RDWR | fs.constants.O_APPEND | fs.constants.O_CREAT | fs.constants.O_TRUNC)) !== 0
    : /[wa+]/.test(String(flags ?? 'r')));
  const 글로 = (x) => (ArrayBuffer.isView(x) ? Buffer.from(x.buffer, x.byteOffset, x.byteLength).toString('utf8') : String(x));
  const 자리 = (file) => (typeof file === 'number' ? 쓰기로연.get(file) ?? `fd:${file}` : String(file));
  fs.writeFileSync = function (file, 글, ...rest) { 동기쓴것.push(['writeFileSync', 자리(file), 글로(글)]); return 동기원래.writeFileSync.call(this, file, 글, ...rest); };
  fs.appendFileSync = function (file, 글, ...rest) { 동기쓴것.push(['appendFileSync', 자리(file), 글로(글)]); return 동기원래.appendFileSync.call(this, file, 글, ...rest); };
  fs.openSync = function (file, flags, ...rest) { const fd = 동기원래.openSync.call(this, file, flags, ...rest); if (쓰기깃발(flags)) 쓰기로연.set(fd, String(file)); return fd; };
  fs.writeSync = function (fd, 글, ...rest) { if (쓰기로연.has(fd)) 동기쓴것.push(['writeSync', 쓰기로연.get(fd), 글로(글)]); return 동기원래.writeSync.call(this, fd, 글, ...rest); };
  syncBuiltinESMExports();
  t.after(() => { Object.assign(프, 원래); Object.assign(fs, 동기원래); syncBuiltinESMExports(); });
  const 카드 = { ...공고(), summary: '문의 help@lll.synk-qa.kr 010-1234-5678', facts: [{ ...공고().facts[0], quote: '담당 help@lll.synk-qa.kr' }, 공고().facts[1]] };
  const 답 = await 대화읽기(t, [새화면답('lecturer-gemini@2026-12-19T08:00', JSON.stringify({ report: '담당자 메일 help@lll.synk-qa.kr 010-1234-5678', unavailable: [], cards: [카드] }))], ['2026-12-19T08:00'], 꼴);
  Object.assign(fs, 동기원래);
  syncBuiltinESMExports();
  assert.equal(답.data.length, 1);
  assert.deepEqual(쓴것.map(([방법]) => 방법), ['writeFile'], '임시 파일은 한 번에 쓴다');
  assert.doesNotMatch(쓴것[0][2], /help@lll|010-1234-5678/, '처음 쓰는 글부터 가린 글이다');
  assert.match(쓴것[0][2], /\[가림\]/);
  // 대화 임시 폴더(synk-chat-)에 닿은 쓰기는 비동기든 동기든 모두 가린 글이다.
  const 임시쓰기 = [...쓴것, ...동기쓴것].filter(([, file]) => file.includes('synk-chat-'));
  assert.ok(임시쓰기.length > 0, '임시 폴더에 쓴 것을 엿봤다');
  for (const [방법, file, 글] of 임시쓰기) assert.doesNotMatch(글, /help@lll|010-1234-5678/, `${방법} ${file}`);
});

test('PC 받음 표(수집 서버 검수 b GB13): 깨진 표는 읽을 때 빈 표로 보고 적을 때 옆 이름으로 비켜 두며, 읽기 자체가 실패하면 던진다', () => {
  const { 받음적기, 받음읽기 } = require('../tools/수집서버/대화복구.cjs');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-receive-broken-'));
  try {
    const file = path.join(dir, 'done.json');
    fs.writeFileSync(file, '{"done":');
    assert.deepEqual(받음읽기(file), {});
    assert.deepEqual(fs.readdirSync(dir), ['done.json'], '읽기만 할 때는 옮기지 않는다');
    받음적기(['lecturer-gemini@2026-12-19T08:00'], Date.parse('2026-12-19T09:00:00+09:00'), file);
    assert.ok(fs.readdirSync(dir).some((f) => f.startsWith('done.json.깨짐-')));
    assert.deepEqual(Object.keys(받음읽기(file)), ['lecturer-gemini@2026-12-19T08:00']);
    const 폴더 = path.join(dir, 'dir.json');
    fs.mkdirSync(폴더);
    assert.throws(() => 받음읽기(폴더), '있는 표를 읽지 못하면 빈 표로 덮지 않는다');
    assert.throws(() => 받음적기(['lecturer-gemini@2026-12-20T08:00'], Date.parse('2026-12-20T09:00:00+09:00'), 폴더));
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('잠금(수집 서버 검수 b GB8): 풀 때는 제 표가 적힌 잠금만 지우고, 잡은 받기가 죽은 잠금은 바로 치우며, 낡은 잠금 치우기는 한 줄로 선다', async (t) => {
  const { 받기잠금 } = require('../tools/수집서버/대화복구.cjs');
  const { 잠그기, 잠금풀기 } = await 부르기('lib/바탕.mjs');
  const 뿌리 = 임시뿌리(t);
  // PC 받기 잠금: 앞 받기가 멈춘 줄 알고 뒤 받기가 치우고 잡은 뒤, 늦게 깨어난 앞 받기가 풀어도 뒤 받기의 잠금은 남는다.
  const file = path.join(뿌리, 'gemini-receive-done.json.lock');
  const 앞 = 받기잠금(file);
  const 뒤 = 받기잠금(file, Date.now() + 11 * 60000);
  assert.equal(typeof 뒤, 'function');
  앞();
  assert.equal(fs.existsSync(file), true, '뒤 받기의 잠금은 그대로다');
  뒤();
  assert.equal(fs.existsSync(file), false);
  fs.writeFileSync(file, `${spawnSync(process.execPath, ['-e', '0']).pid}:죽은받기`);
  const 다시 = 받기잠금(file);
  assert.equal(typeof 다시, 'function', '잡은 받기가 죽었으면 10분을 기다리지 않는다');
  다시();
  // 치우기 줄: 다른 받기가 치우는 중(치우기 잠금이 30초 안)이면 낡은 잠금도 치우지 않고, 30초 넘은 치우기 잠금은 멈춘 받기의 것이라 치우고 잇는다.
  const 늦은지금 = () => Date.now() + 11 * 60000;
  const 가 = 잠그기(file);
  fs.writeFileSync(file + '.치움', '');
  assert.equal(잠그기(file, { 지금: 늦은지금 }), null);
  assert.equal(fs.readFileSync(file, 'utf8'), 가);
  const 옛때 = new Date(Date.now() - 60000);
  fs.utimesSync(file + '.치움', 옛때, 옛때);
  const 나 = 잠그기(file, { 지금: 늦은지금 });
  assert.ok(나 && 나 !== 가);
  assert.equal(fs.existsSync(file + '.치움'), false);
  assert.equal(잠금풀기(file, 가), false, '가는 제 잠금이 아니라 풀지 못한다');
  assert.equal(fs.readFileSync(file, 'utf8'), 나);
  assert.equal(잠금풀기(file, 나), true);
  assert.equal(fs.existsSync(file), false);
  // 둘째 회차 GA7: 치우기 잠금 안에서 다시 읽은 잠금의 표가 본 것과 다르거나(그사이 남이 새로 잡음) 더는 낡지 않았으면 지우지 않는다.
  const { 낡은잠금치우기 } = await 부르기('lib/바탕.mjs');
  const 새 = 잠그기(file);
  assert.equal(낡은잠금치우기(file, { 표: '1:옛표', pid: 1, mtimeMs: 0 }, { 지금: 늦은지금 }), false, '본 표와 지금 표가 다르다');
  assert.equal(fs.readFileSync(file, 'utf8'), 새);
  const 본 = { 표: 새, pid: process.pid, mtimeMs: 0 };
  assert.equal(낡은잠금치우기(file, 본), false, '표가 같아도 다시 읽은 잠금이 낡지 않았다');
  assert.equal(fs.readFileSync(file, 'utf8'), 새);
  assert.equal(낡은잠금치우기(file, 본, { 지금: 늦은지금 }), true);
  assert.deepEqual([fs.existsSync(file), fs.existsSync(file + '.치움')], [false, false]);
});

test('서버 대화 받기(카본 b A3): apply가 거짓이면 아무것도 쓰지 않고 받을 결과만 센다', async (t) => {
  const 뿌리 = 복구뿌리(t);
  const r = await 서버복구(뿌리, [회차('2026-12-19')], { now: 받은날, apply: false });
  assert.equal(r.code, 0, r.오류);
  assert.deepEqual([r.답.accepted, r.답.results], [1, { 'lecturer-gemini@2026-12-19T08:00': 'accepted' }]);
  assert.deepEqual(fs.readdirSync(path.join(뿌리, 'inbox', 'docs')), []);
  assert.deepEqual(fs.readdirSync(path.join(뿌리, 'state')), [], '기록 폴더도 만들지 않는다');
});

test('서버 대화 받기(수집 서버 검수 b GB6 · GB12 · GPT b A1): 문서 읽기가 실패해 남긴 원문은 받은 것이 아니고, 회차 파일만 남아도 이미 받음이며, 결과가 받은 꼴이 아닌 회차 파일은 비키고 다시 받는다', async (t) => {
  const { 회차표 } = await 부르기('lib/바탕.mjs');
  const 뿌리 = 복구뿌리(t);
  const 수신 = 수신함(뿌리);
  const 원문 = (d, status, 꼬리) => fs.writeFileSync(path.join(수신, `lecturer-gemini-${회차표(Date.parse(`${d}T08:00:00+09:00`))}-${꼬리}.json`),
    JSON.stringify({ schema: 'synk-collect-raw/v1', job: 'lecturer-gemini', section: 'lecturer', slot: new Date(Date.parse(`${d}T08:00:00+09:00`)).toISOString(), status, code: status === 'failed' ? 'BAD_OUTPUT' : null, cards: [] }));
  원문('2026-12-19', 'failed', 'ab12');
  const r = await 서버복구(뿌리, [회차('2026-12-19')], { now: 받은날 });
  assert.equal(r.code, 0, r.오류);
  assert.deepEqual(r.답.results, { 'lecturer-gemini@2026-12-19T08:00': 'accepted' }, '실패 원문만 있는 회차는 PC가 넘긴 답을 받는다');
  assert.equal(기록(뿌리)['lecturer-gemini@2026-12-19T08:00'].status, 'ok');
  // GPT b A1: 수신함 원문이 선별로 넘어가 회차 파일만 남아도 다시 오면 이미 받음이다.
  for (const f of fs.readdirSync(수신)) fs.rmSync(path.join(수신, f));
  const 둘 = await 서버복구(뿌리, [회차('2026-12-19')], { now: 받은날 + 60000 });
  assert.deepEqual(둘.답.results, { 'lecturer-gemini@2026-12-19T08:00': 'duplicate' });
  assert.deepEqual(fs.readdirSync(수신), []);
  // 기록이 없고 수신함에 빈 회차 원문만 있으면 이미 받음이고, 기록은 그 원문의 결과(empty)로 붙인다.
  원문('2026-12-18', 'empty', 'cd34');
  const 셋 = await 서버복구(뿌리, [회차('2026-12-18')], { now: 받은날 + 120000 });
  assert.deepEqual(셋.답.results, { 'lecturer-gemini@2026-12-18T08:00': 'duplicate' });
  assert.equal(기록(뿌리)['lecturer-gemini@2026-12-18T08:00'].status, 'empty');
  // GB12 · 둘째 회차 GA4: 때를 읽지 못하거나 결과가 failed인 회차 파일은 받은 기록이 아니다. 받는 쪽은 비키고 다시 받으며, 다른 회차 파일은 건드리지 않는다.
  const 바른 = 기록(뿌리)['lecturer-gemini@2026-12-18T08:00'];
  기록쓰기(뿌리, 'lecturer-gemini@2026-12-17T08:00', { at: '어제', status: 'ok' });
  기록쓰기(뿌리, 'lecturer-gemini@2026-12-16T08:00', { at: '2026-12-16T00:00:00.000Z', status: 'failed' });
  const 넷 = await 서버복구(뿌리, [회차('2026-12-17'), 회차('2026-12-16')], { now: 받은날 + 180000 });
  assert.deepEqual(넷.답.results, { 'lecturer-gemini@2026-12-17T08:00': 'accepted', 'lecturer-gemini@2026-12-16T08:00': 'accepted' });
  assert.deepEqual(fs.readdirSync(기록폴더(뿌리)).filter((f) => f.includes('.깨짐-')).map((f) => f.split('.깨짐-')[0]).sort(), ['lecturer-gemini@2026-12-16T08-00.json', 'lecturer-gemini@2026-12-17T08-00.json']);
  assert.deepEqual(Object.keys(기록(뿌리)).sort(), ['lecturer-gemini@2026-12-16T08:00', 'lecturer-gemini@2026-12-17T08:00', 'lecturer-gemini@2026-12-18T08:00', 'lecturer-gemini@2026-12-19T08:00']);
  assert.equal(기록(뿌리)['lecturer-gemini@2026-12-16T08:00'].status, 'ok');
  assert.deepEqual(기록(뿌리)['lecturer-gemini@2026-12-18T08:00'], 바른);
});

test('판정 묶음(카본 b A1): 마감 칸 규칙이 강사 모집에도 걸려 마감 임박 묶음이 먼저 판정되고, 한 장 묶음도 한 줄 점수(L1) 지름길로 거르지 않는다', async (t) => {
  const 판정 = await 부르기('lib/판정.mjs');
  const 뿌리 = 임시뿌리(t);
  const T = Date.parse('2026-12-19T12:40:00+09:00');
  const 먼 = 판정.묶음쓰기(뿌리, { section: 'lecturer', cards: [{ ...공고({ deadline: '2027-01-31' }), id: 'lecturer-far' }], criteria: '', cases: [], live: [], now: T - 120e3 });
  const 가까운 = 판정.묶음쓰기(뿌리, { section: 'lecturer', cards: [{ ...공고({ deadline: '2026-12-20' }), id: 'lecturer-near' }], criteria: '', cases: [], live: [], now: T - 60e3 });
  assert.deepEqual(판정.우선묶음(뿌리, [먼, 가까운], T), { batchId: 가까운, deadline: '2026-12-20' }, '나중에 만들었어도 마감 임박 묶음이 먼저다');
  // 한 장 지름길(L1 한 줄 점수)은 마감 칸이 아닌 칸만 쓴다 — 강사 모집도 마감 칸이라 한 장 묶음도 판정 모델에 남는다.
  const { 마감칸들 } = await 부르기('lib/바탕.mjs');
  assert.ok(마감칸들.includes('lecturer'));
  assert.match(fs.readFileSync(path.join(코드, 'lib', '판정.mjs'), 'utf8'), /batch\.cards\.length === 1 && !마감칸들\.includes\(batch\.section\)/);
  const r = await 판정.운영선판정({ section: 'lecturer', cards: [{ ...공고({ deadline: null, aiClause: null, facts: [] }), id: 'lecturer-one' }], live: [], cases: [], criteria: '' }, { 지금: T, decide: async () => { throw Error('L1을 부르면 안 된다'); } });
  assert.deepEqual(r.remaining.map((c) => c.id), ['lecturer-one']);
});

test('서버 대화 받기(수집 서버 검수 b 둘째 회차 GA3): 같은 회차 원문을 읽다 ENOENT가 아닌 오류가 나면 새 원문도 기록도 쓰지 않고 멈춘다', async (t) => {
  const { 회차표 } = await 부르기('lib/바탕.mjs');
  const 뿌리 = 복구뿌리(t);
  const 수신 = path.join(뿌리, 'inbox', 'docs');
  // 읽지 못하는 원문: 같은 회차 이름의 폴더(읽으면 EISDIR)로 권한 오류 같은 읽기 오류를 낸다.
  fs.mkdirSync(path.join(수신, `lecturer-gemini-${회차표(Date.parse('2026-12-19T08:00:00+09:00'))}-ef56.json`));
  const r = await 서버복구(뿌리, [회차('2026-12-19')], { now: 받은날 });
  assert.notEqual(r.code, 0);
  assert.match(r.오류, /EISDIR|EPERM|EACCES/);
  assert.deepEqual(fs.readdirSync(수신).filter((f) => f.endsWith('-recovery.json')), [], '새 원문을 쓰지 않는다');
  assert.deepEqual(fs.readdirSync(path.join(뿌리, 'state')), [], '기록 폴더도 만들지 않는다');
});
