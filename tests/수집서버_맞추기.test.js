'use strict';
// 수집 서버 맞추기 시험: 같은 공고를 한 카드로, id는 처음 본 카드의 것(사람 판단이 사라질 쪽에만 있으면 그쪽), 별칭으로 「안 씀」을 잇는다.
// 설계: docs/수집서버_24시간_설계.md 6-6 · 6-7 1(3판 「합칠 때 판단 붙은 id가 남음」).
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const 코드 = path.resolve(__dirname, '../tools/수집서버');
const 부르기 = (상대) => import(pathToFileURL(path.join(코드, 상대)).href);

const 공고 = (덧 = {}) => ({
  section: 'contest', title: '2026 AI 영상 공모전', url: null, officialUrl: 'https://gongmo.synk-qa.kr/notice/15', organizer: '(재)가상문화재단', round: '2026',
  summary: '생성형 AI 영상 공모', deadline: '2026-12-20', eligibility: '누구나', aiClause: 'allowed', whyUs: '낼 수 있다',
  facts: [{ name: '마감', value: '2026-12-20', sourceUrl: 'https://gongmo.synk-qa.kr/notice/15', quote: '접수 마감 2026년 12월 20일' }], ...덧,
});
const 시각 = (일, 시 = 0) => Date.UTC(2026, 11, 일, 시);

test('맞추기: 같은 공식 주소 · 같은 회차는 한 카드가 되고, 처음 본 카드의 id를 남기며 찾은 쪽 · 출처 · 빈칸을 모은다', async () => {
  const { 합치기 } = await 부르기('lib/맞추기.mjs');
  const 묶음 = { cards: {}, aliases: {} };
  const a = 합치기(묶음, 공고(), { who: 'gpt', now: 시각(3) });
  assert.equal(a.새카드, true);
  const b = 합치기(묶음, 공고({ url: 'https://board.synk-qa.kr/view/9', eligibility: null, summary: null, facts: [{ name: '제출물', value: '영상', sourceUrl: 'https://gongmo.synk-qa.kr/notice/15', quote: '제출물: 영상' }] }), { who: 'gemini', now: 시각(4) });
  assert.deepEqual([b.새카드, b.id], [false, a.id]);
  const card = 묶음.cards[a.id];
  assert.deepEqual(card.foundBy, ['gpt', 'gemini']);
  assert.deepEqual(card.sources.map((s) => [s.url, s.who]), [['https://gongmo.synk-qa.kr/notice/15', 'gpt'], ['https://board.synk-qa.kr/view/9', 'gemini']]);
  assert.equal(card.url, 'https://board.synk-qa.kr/view/9', '빈칸은 들어온 값으로 채운다');
  assert.equal(card.eligibility, '누구나', '있는 값을 빈 값으로 덮지 않는다');
  assert.deepEqual(card.facts.map((f) => f.name), ['마감', '제출물']);
  assert.equal(card.seen, 2);
  assert.equal(Object.keys(묶음.cards).length, 1);
});

test('맞추기: 같은 주소라도 회차(연도)가 다르면 다른 카드다', async () => {
  const { 합치기 } = await 부르기('lib/맞추기.mjs');
  const 묶음 = { cards: {}, aliases: {} };
  const a = 합치기(묶음, 공고({ round: '2025', deadline: '2025-12-20' }), { who: 'gpt', now: 시각(3) });
  const b = 합치기(묶음, 공고(), { who: 'gpt', now: 시각(3, 1) });
  assert.notEqual(a.id, b.id);
  assert.equal(Object.keys(묶음.cards).length, 2);
});

test('맞추기: grok-contests 동일공고로 이름이 조금 다른 같은 공고(같은 주최 · 공고번호)를 합친다', async () => {
  const { 합치기 } = await 부르기('lib/맞추기.mjs');
  const 묶음 = { cards: {}, aliases: {} };
  const 번호 = { name: '공고번호', value: '제2026-15호', sourceUrl: null, quote: null };
  const a = 합치기(묶음, 공고({ facts: [번호] }), { who: 'gpt', now: 시각(3) });
  const b = 합치기(묶음, 공고({ title: '제1회 AI 영상 공모전 공고', organizer: '가상문화재단', round: null, officialUrl: null, url: 'https://board.synk-qa.kr/view/99', facts: [번호] }), { who: 'grok', now: 시각(3, 2) });
  assert.equal(b.id, a.id);
  assert.deepEqual(묶음.cards[a.id].foundBy, ['gpt', 'grok']);
  const c = 합치기(묶음, 공고({ title: '제1회 AI 영상 공모전 공고', organizer: '다른 시청', round: null, officialUrl: null, url: 'https://board.synk-qa.kr/view/100', facts: [{ ...번호, value: '제2026-16호' }] }), { who: 'grok', now: 시각(3, 3) });
  assert.notEqual(c.id, a.id, '공고번호가 다르면 합치지 않는다');
});

test('합칠 때 판단 붙은 id가 남음: 두 카드를 잇는 카드가 오면 처음 본 id를 남기되, 사람 판단이 사라질 쪽에만 있으면 그쪽 id를 남긴다', async () => {
  const { 합치기, 따라가기 } = await 부르기('lib/맞추기.mjs');
  const 만들기 = () => {
    const 묶음 = { cards: {}, aliases: {} };
    // 주최 이름이 달라 들어올 때는 따로 남고, 뗄 말(머리의 [모집] · 연도)을 뗀 제목이 같아 두 주소를 잇는 카드가 오면 합친다
    const a = 합치기(묶음, 공고({ title: 'AI 숏폼 공모전', officialUrl: 'https://gongmo.synk-qa.kr/notice/21', facts: [] }), { who: 'gpt', now: 시각(1) });
    const b = 합치기(묶음, 공고({ title: '[모집] 2026 AI 숏폼 공모전', organizer: '다른 이름 재단', officialUrl: 'https://gongmo.synk-qa.kr/notice/22', facts: [] }), { who: 'grok', now: 시각(2) });
    assert.notEqual(a.id, b.id);
    return { 묶음, a: a.id, b: b.id };
  };
  const 잇는카드 = 공고({ title: 'AI 숏폼 공모전', officialUrl: 'https://gongmo.synk-qa.kr/notice/21', url: 'https://gongmo.synk-qa.kr/notice/22', facts: [] });

  // 판단이 없으면 처음 본 카드(a)의 id가 남는다
  let { 묶음, a, b } = 만들기();
  let r = 합치기(묶음, 잇는카드, { who: 'gemini', now: 시각(3) });
  assert.equal(r.id, a);
  assert.deepEqual(Object.keys(묶음.cards), [a]);
  assert.equal(따라가기(묶음.aliases, b), a);

  // 사람 판단이 뒤에 본 카드(b)에만 있으면 b의 id가 남는다 — 워크스페이스는 줄 id로 판단을 맞춘다
  ({ 묶음, a, b } = 만들기());
  r = 합치기(묶음, 잇는카드, { who: 'gemini', now: 시각(3), 판단있음: (id) => id === b });
  assert.equal(r.id, b);
  assert.deepEqual(Object.keys(묶음.cards), [b]);
  assert.equal(따라가기(묶음.aliases, a), b, '사라진 id는 별칭으로 남은 id를 가리킨다');
  assert.equal(묶음.cards[b].firstSeenAt, new Date(시각(1)).toISOString(), '처음 본 때는 이른 쪽을 따른다');
  assert.deepEqual(묶음.cards[b].foundBy.sort(), ['gemini', 'gpt', 'grok']);

  // 둘 다 판단이 있으면 처음 본 카드의 id를 쓰고, 판단이 붙은 두 카드는 합치지 않는다(어느 판단도 화면에서 떨어지지 않게)
  ({ 묶음, a, b } = 만들기());
  r = 합치기(묶음, 잇는카드, { who: 'gemini', now: 시각(3), 판단있음: () => true });
  assert.equal(r.id, a);
  assert.deepEqual(Object.keys(묶음.cards).sort(), [a, b].sort(), '판단이 둘 다 붙은 카드는 합치지 않는다');

  // 먼저 본 카드에 「써 볼 것」, 뒤에 본 카드에 「안 씀」(카드에 붙은 판단) — 둘 다 남고 판단도 그대로다
  ({ 묶음, a, b } = 만들기());
  묶음.cards[a].decision = { status: '써 볼 것', note: '', decidedAt: new Date(시각(2, 1)).toISOString() };
  묶음.cards[b].decision = { status: '안 씀', note: '분야가 달라요', decidedAt: new Date(시각(2, 2)).toISOString() };
  r = 합치기(묶음, 잇는카드, { who: 'gemini', now: 시각(3) });
  assert.equal(r.id, a);
  assert.deepEqual([묶음.cards[a]?.decision.status, 묶음.cards[b]?.decision.status, 묶음.cards[b]?.decision.note], ['써 볼 것', '안 씀', '분야가 달라요']);
});

test('맞추기: 같은 주소를 다시 쓰는 공고는 같은 해라도 회차 번호(제N회 — 회차 글, 없으면 제목)가 다르면 다른 카드라 「안 씀」을 이어받지 않고, 한쪽만 번호를 적었으면 같은 카드다', async () => {
  const { 합치기 } = await 부르기('lib/맞추기.mjs');
  const 묶음 = { cards: {}, aliases: {} };
  const 일회 = 합치기(묶음, 공고({ round: '2026 제1회', deadline: '2026-06-30', facts: [] }), { who: 'gpt', now: 시각(1) });
  묶음.cards[일회.id].decision = { status: '안 씀', note: '분야가 달라요', decidedAt: new Date(시각(1, 5)).toISOString() };
  const 이회 = 합치기(묶음, 공고({ round: '2026 제2회', deadline: '2026-12-20', facts: [] }), { who: 'gpt', now: 시각(2) });
  assert.equal(이회.새카드, true);
  assert.notEqual(이회.id, 일회.id);
  const 앞카드 = 묶음.cards[일회.id];
  assert.deepEqual([앞카드.round, 앞카드.deadline, 앞카드.decision.status], ['2026 제1회', '2026-06-30', '안 씀'], '제1회 카드는 그대로');
  assert.equal(묶음.cards[이회.id].decision, null, '제2회는 「안 씀」을 이어받지 않는다');
  const 삼회 = 합치기(묶음, 공고({ round: '2026', title: '2026 제3회 AI 영상 공모전', deadline: '2026-12-28', facts: [] }), { who: 'grok', now: 시각(3) });
  assert.equal(삼회.새카드, true, '회차 글에 번호가 없으면 제목의 번호로 가른다');
  assert.equal(Object.keys(묶음.cards).length, 3);
  // 번호 없는 카드가 같은 주소의 제1회 · 제2회 · 제3회와 모두 맞으면 어느 회차인지 모른다 — 어느 쪽(「안 씀」인 제1회 포함)에도 붙이지 않는다
  const 모름 = 합치기(묶음, 공고({ round: '2026', deadline: '2026-12-20', facts: [] }), { who: 'gemini', now: 시각(3, 1) });
  assert.equal(모름.새카드, true);
  assert.deepEqual([앞카드.deadline, 앞카드.seen], ['2026-06-30', 1], '제1회 카드에 다른 회차의 마감이 덮이지 않는다');

  // 한쪽만 번호를 적은 같은 공고는 합친다 — 번호 없는 카드가 먼저 와도, 나중에 와도
  const 주소 = 'https://gongmo.synk-qa.kr/notice/16';
  const 맨 = 합치기(묶음, 공고({ officialUrl: 주소, round: '2026', title: 'AI 숏폼 공모전', facts: [] }), { who: 'gpt', now: 시각(4) });
  const 사회 = 합치기(묶음, 공고({ officialUrl: 주소, round: '제4회', title: 'AI 숏폼 공모전', facts: [] }), { who: 'grok', now: 시각(4, 1) });
  assert.equal(사회.id, 맨.id, '번호 없는 카드에 「제4회」가 붙는다');
  const 오회 = 합치기(묶음, 공고({ officialUrl: 주소, round: '2026 제5회', title: 'AI 숏폼 공모전', facts: [] }), { who: 'grok', now: 시각(4, 2) });
  assert.notEqual(오회.id, 맨.id, '제4회가 붙은 카드에 제5회는 붙지 않는다');
  const 다시맨 = 합치기(묶음, 공고({ officialUrl: 주소, round: '2026', title: 'AI 숏폼 공모전', facts: [] }), { who: 'gemini', now: 시각(4, 3) });
  assert.equal(다시맨.새카드, true, '번호 없는 원문은 제4회 · 제5회 가운데 어느 것인지 몰라 새 카드가 된다(제4회 카드가 전에 번호 없는 원문을 받았어도)');
  assert.deepEqual([묶음.cards[맨.id].seen, 묶음.cards[오회.id].seen], [2, 1]);
  const 칠회 = 합치기(묶음, 공고({ officialUrl: 'https://gongmo.synk-qa.kr/notice/17', round: '2026 제7회', title: 'AI 광고 공모전', facts: [] }), { who: 'grok', now: 시각(5) });
  const 뒤맨 = 합치기(묶음, 공고({ officialUrl: 'https://gongmo.synk-qa.kr/notice/17', round: '2026', title: 'AI 광고 공모전', facts: [] }), { who: 'gpt', now: 시각(5, 1) });
  assert.equal(뒤맨.id, 칠회.id, '번호 있는 카드 뒤에 온 번호 없는 같은 공고도 붙는다');
});

test('맞추기: 값이 같은 사실도 앞 근거가 확인되지 않았고(인용 없음) 새 주소 · 인용이 오면 새 근거로 바꿔 다시 확인하고, 확인된 근거와 같은 근거의 확인 기록은 그대로 둔다', async () => {
  const { 합치기 } = await 부르기('lib/맞추기.mjs');
  const 묶음 = { cards: {}, aliases: {} };
  const 틀린 = { name: '마감', value: '2026-12-20', sourceUrl: 'https://board.synk-qa.kr/view/9', quote: '마감 임박 공모 모음' };
  const 바른 = { name: '마감', value: '2026-12-20', sourceUrl: 'https://gongmo.synk-qa.kr/notice/15', quote: '접수 마감 2026년 12월 20일' };
  const a = 합치기(묶음, 공고({ facts: [틀린] }), { who: 'gpt', now: 시각(3) });
  const 사실 = () => 묶음.cards[a.id].facts[0];
  Object.assign(사실(), { check: '인용 없음', checkedAt: new Date(시각(3, 1)).toISOString(), checkedUrl: 틀린.sourceUrl, tries: 1 });
  const b = 합치기(묶음, 공고({ facts: [바른] }), { who: 'grok', now: 시각(4) });
  assert.deepEqual([사실().sourceUrl, 사실().quote, 사실().check, 사실().tries], [바른.sourceUrl, 바른.quote, null, 0], '새 근거로 바꿔 다시 확인할 차례에 둔다');
  assert.equal(b.바뀜, true, '값이 같아도 판정에 보이는 근거가 바뀌었으니 다시 판정한다');
  // 같은 근거가 다시 오면 확인 기록(열리지 않음 횟수)을 지우지 않는다
  Object.assign(사실(), { check: '열리지 않음', checkedAt: new Date(시각(4, 1)).toISOString(), checkedUrl: 바른.sourceUrl, tries: 2 });
  합치기(묶음, 공고({ facts: [바른] }), { who: 'gemini', now: 시각(5) });
  assert.deepEqual([사실().check, 사실().tries], ['열리지 않음', 2]);
  // 확인된 근거는 다른 근거가 와도 그대로
  Object.assign(사실(), { check: '확인됨', tries: 3 });
  합치기(묶음, 공고({ facts: [틀린] }), { who: 'gpt', now: 시각(6) });
  assert.deepEqual([사실().sourceUrl, 사실().check], [바른.sourceUrl, '확인됨']);
});

test('맞추기: 한 공식 안내 쪽(주소)을 함께 쓰는 서로 다른 항목은 뗄 말을 뗀 제목이 글자까지 같지 않으면 합치지 않고, 번갈아 다시 와도 항목마다 한 카드에 붙는다', async () => {
  const { 합치기, 따라가기, 자리색인, 이웃찾기 } = await 부르기('lib/맞추기.mjs');
  const 묶음 = { cards: {}, aliases: {} };
  const 안내 = 'https://univ.synk-qa.kr/scholarship/2026';
  const 장학 = (title, 덧 = {}) => ({ section: 'info', title, url: null, officialUrl: 안내, organizer: '가상대학교', round: null, summary: null, deadline: '2026-12-20', eligibility: null, aiClause: null, whyUs: null,
    facts: [{ name: '갈래', value: '장학금', sourceUrl: 안내, quote: '장학금 안내' }], ...덧 });
  const a = 합치기(묶음, 장학('2026 성적 우수 장학금', { deadline: '2026-12-20' }), { who: 'gpt', now: 시각(1) });
  const b = 합치기(묶음, 장학('저소득층 생활비 장학금', { deadline: '2026-12-28' }), { who: 'grok', now: 시각(1, 1) });
  assert.equal(b.새카드, true, '공식 주소가 같아도 제목이 다른 항목은 새 카드다');
  assert.notEqual(b.id, a.id);
  assert.deepEqual([묶음.cards[a.id].title, 묶음.cards[a.id].deadline], ['2026 성적 우수 장학금', '2026-12-20'], '앞 카드의 제목 · 마감이 덮이지 않는다');
  // 번갈아 다시 와도 각자 제 카드에 붙고 카드가 늘지 않는다(별칭이 한쪽만 가리켜도 카드의 열쇠로 찾는다)
  for (const [i, [제목, id]] of [['저소득층 생활비 장학금', b.id], ['성적 우수 장학금', a.id], ['저소득층 생활비 장학금', b.id]].entries()) {
    assert.equal(합치기(묶음, 장학(제목), { who: 'gemini', now: 시각(2, i) }).id, id, 제목);
  }
  assert.equal(Object.keys(묶음.cards).length, 2);
  assert.equal(따라가기(묶음.aliases, `info|${안내}`), a.id, '함께 쓰는 주소의 별칭은 먼저 잡은 카드를 그대로 가리킨다');
  // 같은 주소 · 같은 열쇠로 새 항목이 셋 와도 id가 겹치지 않는다
  const c = 합치기(묶음, 장학('해외 연수 장학금'), { who: 'gpt', now: 시각(3) });
  const d = 합치기(묶음, 장학('지역 인재 장학금'), { who: 'gpt', now: 시각(3) });
  assert.equal(new Set([a.id, b.id, c.id, d.id]).size, 4);
  assert.equal(Object.keys(묶음.cards).length, 4);
  // 어느 제목과도 같지 않은 제목은 새 카드다. 두 항목의 제목에 다 들어 있는 짧은 제목(「생활비 장학금」)은 저소득층 · 다자녀
  // 어느 카드에도 붙지 않고 제 카드가 되며 두 카드와 이웃 딱지(같은 안내 쪽의 다른 항목일 수 있어요)로 이어진다(GA3).
  const e = 합치기(묶음, 장학('장학금 안내'), { who: 'grok', now: 시각(4) });
  assert.equal(e.새카드, true, '「장학금 안내」(뗄 말을 떼면 「장학금」)는 어느 제목과도 같지 않다');
  const f = 합치기(묶음, 장학('다자녀 생활비 장학금'), { who: 'grok', now: 시각(4, 1) });
  assert.equal(f.새카드, true);
  const 짧은 = 합치기(묶음, 장학('생활비 장학금', { deadline: '2026-12-31', facts: [{ name: '갈래', value: '생활비', sourceUrl: 안내, quote: '생활비 장학금' }] }), { who: 'grok', now: 시각(4, 2) });
  assert.equal(짧은.새카드, true, '「생활비 장학금」은 먼저 본 「저소득층 생활비 장학금」에 붙지 않는다');
  assert.deepEqual([묶음.cards[b.id].deadline, 묶음.cards[f.id].deadline, 묶음.cards[b.id].seen, 묶음.cards[f.id].seen], ['2026-12-20', '2026-12-20', 3, 1],
    '두 카드의 마감 · 본 횟수가 늦게 온 짧은 제목의 원문(마감 12-31)으로 바뀌지 않는다');
  assert.deepEqual(묶음.cards[b.id].facts.find((x) => x.name === '갈래').value, '장학금', '근거도 옮겨 가지 않는다');
  const 이웃 = 이웃찾기(자리색인(Object.values(묶음.cards)), 묶음.cards[짧은.id]);
  assert.deepEqual([이웃.안씀, 이웃.품음.map((x) => x.id)], [[], [b.id, f.id]], '품는 제목의 두 카드가 이웃이다');
  assert.deepEqual(이웃찾기(자리색인(Object.values(묶음.cards)), 묶음.cards[b.id]).품음.map((x) => x.id), [짧은.id], '저소득층 카드에서도 짧은 제목의 카드가 이웃이다');
  assert.equal(합치기(묶음, 장학('생활비 장학금'), { who: 'gemini', now: 시각(5) }).id, 짧은.id, '다음에 같은 제목이 오면 그 카드에 붙는다');
  assert.equal(Object.keys(묶음.cards).length, 7);

  // 공모도 같다: 한 모음 쪽(공식 주소)을 함께 쓰는 서로 다른 공모는 합치지 않고, 연도 · 회차 표기만 다른 같은 제목은 합친다
  const 공모묶음 = { cards: {}, aliases: {} };
  const 공모쪽 = 'https://gongmo.synk-qa.kr/notice/40';
  const 영상 = 합치기(공모묶음, 공고({ officialUrl: 공모쪽, title: '2026 AI 영상 공모전', facts: [] }), { who: 'gpt', now: 시각(5) });
  const 사진 = 합치기(공모묶음, 공고({ officialUrl: 공모쪽, title: '2026 AI 사진 공모전', deadline: '2026-12-31', facts: [] }), { who: 'grok', now: 시각(5, 1) });
  assert.equal(사진.새카드, true);
  assert.equal(공모묶음.cards[영상.id].deadline, '2026-12-20', '다른 공모의 마감이 덮이지 않는다');
  assert.equal(합치기(공모묶음, 공고({ officialUrl: 공모쪽, title: '제1회 AI 영상 공모전', facts: [] }), { who: 'gemini', now: 시각(5, 2) }).id, 영상.id);
  assert.equal(Object.keys(공모묶음.cards).length, 2);
});

test('맞추기: 같은 공고의 마감 · AI 조항 · 사실 값은 늦게 본 것을 따르고, 먼저 본 원문이 뒤에 들어와도 값을 되돌리지 않는다(빈칸은 채운다)', async () => {
  const { 합치기 } = await 부르기('lib/맞추기.mjs');
  const 묶음 = { cards: {}, aliases: {} };
  const 공식 = 'https://gongmo.synk-qa.kr/notice/15';
  const 마감 = (날, quote) => ({ name: '마감', value: 날, sourceUrl: 공식, quote });
  const 본 = (일, 시) => new Date(시각(일, 시)).toISOString();
  // 같은 선별 회차에서 늦게 본 GPT 원문(연장 마감)을 먼저 맞추고, 먼저 본 Gemini 원문(옛 마감)을 뒤에 맞춘다
  const a = 합치기(묶음, 공고({ deadline: '2026-12-31', aiClause: 'allowed', facts: [마감('2026-12-31', '접수 마감 2026년 12월 31일(연장)')] }), { who: 'gpt', now: 시각(3, 2), 관측: 본(3, 1) });
  const 옛 = 합치기(묶음, 공고({ deadline: '2026-12-20', aiClause: 'prohibited', eligibility: null,
    facts: [마감('2026-12-20', '접수 마감 2026년 12월 20일'), { name: '제출물', value: '영상', sourceUrl: 공식, quote: '제출물: 영상' }] }), { who: 'gemini', now: 시각(3, 2), 관측: 본(2, 23) });
  const card = 묶음.cards[a.id];
  assert.equal(옛.id, a.id);
  assert.deepEqual([card.deadline, card.aiClause, card.facts.find((f) => f.name === '마감').value], ['2026-12-31', 'allowed', '2026-12-31'], '먼저 본 값이 늦게 본 값을 덮지 않는다');
  assert.deepEqual(card.facts.find((f) => f.name === '제출물')?.value, '영상', '없던 사실은 먼저 본 원문으로도 채운다');
  assert.equal(옛.바뀜, true);
  // 더 늦게 본 원문은 값을 바꾼다(같은 때면 들어온 것을 따른다)
  합치기(묶음, 공고({ deadline: '2027-01-10', facts: [마감('2027-01-10', '접수 마감 2027년 1월 10일')] }), { who: 'grok', now: 시각(4), 관측: 본(3, 5) });
  assert.deepEqual([card.deadline, card.facts.find((f) => f.name === '마감').value], ['2027-01-10', '2027-01-10']);
  // 「unconfirmed」는 아는 조항을 덮지 않고, 아는 조항끼리는 늦게 본 것을 따른다
  합치기(묶음, 공고({ aiClause: 'unconfirmed', facts: [] }), { who: 'grok', now: 시각(5), 관측: 본(5) });
  assert.equal(card.aiClause, 'allowed');
  합치기(묶음, 공고({ aiClause: 'prohibited', facts: [] }), { who: 'gpt', now: 시각(5, 1), 관측: 본(3, 2) });
  assert.equal(card.aiClause, 'allowed', '앞서 본 금지 조항이 늦게 본 허용을 되돌리지 않는다');

  // 이미 있는 두 카드를 합칠 때도 더 늦게 본 쪽의 마감을 따른다
  const 묶음2 = { cards: {}, aliases: {} };
  const 앞 = 합치기(묶음2, 공고({ title: 'AI 숏폼 공모전', officialUrl: 'https://gongmo.synk-qa.kr/notice/31', deadline: '2026-12-20', facts: [마감('2026-12-20', '접수 마감 2026년 12월 20일')] }), { who: 'gpt', now: 시각(1), 관측: 본(1) });
  const 뒤 = 합치기(묶음2, 공고({ title: '2026 AI 숏폼 공모전', organizer: '다른 이름 재단', officialUrl: 'https://gongmo.synk-qa.kr/notice/32', deadline: '2026-12-31', facts: [마감('2026-12-31', '접수 마감 2026년 12월 31일')] }), { who: 'grok', now: 시각(2), 관측: 본(2) });
  assert.notEqual(앞.id, 뒤.id);
  합치기(묶음2, 공고({ title: 'AI 숏폼 공모전', officialUrl: 'https://gongmo.synk-qa.kr/notice/31', url: 'https://gongmo.synk-qa.kr/notice/32', deadline: null, aiClause: null, facts: [] }), { who: 'gemini', now: 시각(3), 관측: 본(3) });
  assert.deepEqual(Object.keys(묶음2.cards), [앞.id]);
  assert.deepEqual([묶음2.cards[앞.id].deadline, 묶음2.cards[앞.id].facts.find((f) => f.name === '마감').value], ['2026-12-31', '2026-12-31'], '합친 카드는 늦게 본 쪽의 마감을 따른다');
});

test('맞추기: 내용 해시에는 판정에 보이는 근거(주소 · 인용 · 확인됨 여부)가 들고, 확인한 때 · 횟수 · 확인 못 한 까닭은 들지 않는다', async () => {
  const { 내용해시 } = await 부르기('lib/맞추기.mjs');
  const 카드 = (f = {}) => ({ deadline: '2026-12-20', aiClause: 'allowed', officialUrl: 'https://gongmo.synk-qa.kr/notice/15', eligibility: '누구나',
    facts: [{ name: '마감', value: '2026-12-20', sourceUrl: 'https://gongmo.synk-qa.kr/notice/15', quote: '접수 마감 2026년 12월 20일', check: null, checkedAt: null, checkedUrl: null, tries: 0, ...f }] });
  const 바탕 = 내용해시(카드());
  for (const [이름, 덧] of [['근거 주소', { sourceUrl: 'https://board.synk-qa.kr/view/9' }], ['인용', { quote: '마감 2026-12-20' }], ['확인됨', { check: '확인됨' }]]) {
    assert.notEqual(내용해시(카드(덧)), 바탕, 이름);
  }
  assert.equal(내용해시(카드({ check: '열리지 않음', checkedAt: '2026-12-03T00:00:00.000Z', tries: 2 })), 바탕, '확인되지 않은 상태 사이의 변화 · 때 · 횟수는 다시 판정할 까닭이 아니다');
});

test('맞추기: 다른 날 같은 공고가 다시 와도 별칭으로 처음 카드에 붙어 사람의 「안 씀」이 끊기지 않고, 지운 카드의 id는 다시 쓰지 않는다', async () => {
  const { 합치기 } = await 부르기('lib/맞추기.mjs');
  const 묶음 = { cards: {}, aliases: {} };
  const a = 합치기(묶음, 공고(), { who: 'gpt', now: 시각(3) });
  묶음.cards[a.id].decision = { status: '안 씀', note: '분야가 달라요', decidedAt: new Date(시각(3, 5)).toISOString() };
  const b = 합치기(묶음, 공고({ url: 'https://board.synk-qa.kr/view/15' }), { who: 'gemini', now: 시각(5) });
  assert.equal(b.id, a.id);
  assert.equal(묶음.cards[a.id].decision.status, '안 씀');
  // 카드를 지운 뒤(120일 정리) 같은 열쇠가 오면 새 카드지만 옛 id는 쓰지 않는다
  const 옛id = a.id;
  delete 묶음.cards[옛id];
  묶음.aliases[옛id] = 옛id;
  for (const k of Object.keys(묶음.aliases)) if (묶음.aliases[k] === 옛id && k !== 옛id) delete 묶음.aliases[k];
  const c = 합치기(묶음, 공고(), { who: 'gpt', now: 시각(9) });
  assert.equal(c.새카드, true);
  assert.notEqual(c.id, 옛id);
});

test('맞추기: 콘텐츠는 브랜드와 주제로 묶는다(같은 주제라도 브랜드가 다르면 다른 카드), 내용이 바뀌면 바뀐 때를 새로 적는다', async () => {
  const { 합치기 } = await 부르기('lib/맞추기.mjs');
  const 묶음 = { cards: {}, aliases: {} };
  const 소재 = (브랜드, 덧 = {}) => ({ section: 'content', title: '몽골 학생이 묻는 한국 아르바이트 시간', url: null, officialUrl: null, organizer: 브랜드, round: null, summary: null, deadline: null, eligibility: null, aiClause: null, whyUs: null, facts: [{ name: '반응', value: '댓글 120', sourceUrl: 'https://social.synk-qa.kr/p/1', quote: '아르바이트 몇 시간까지 되나요' }], ...덧 });
  const a = 합치기(묶음, 소재('lab-mn'), { who: 'grok', now: 시각(3) });
  const b = 합치기(묶음, 소재('synkbrief'), { who: 'grok', now: 시각(3) });
  assert.notEqual(a.id, b.id);
  const 앞 = 묶음.cards[a.id].changedAt;
  const c = 합치기(묶음, 소재('lab-mn', { facts: [{ name: '반응', value: '댓글 480', sourceUrl: 'https://social.synk-qa.kr/p/1', quote: '아르바이트 몇 시간까지 되나요' }] }), { who: 'grok', now: 시각(4) });
  assert.deepEqual([c.id, c.바뀜], [a.id, true]);
  assert.notEqual(묶음.cards[a.id].changedAt, 앞);
  const d = 합치기(묶음, 소재('lab-mn', { facts: [{ name: '반응', value: '댓글 480', sourceUrl: 'https://social.synk-qa.kr/p/1', quote: '아르바이트 몇 시간까지 되나요' }] }), { who: 'gpt', now: 시각(5) });
  assert.equal(묶음.cards[a.id].changedAt, new Date(시각(4)).toISOString(), '같은 내용이면 바뀐 때를 그대로 둔다');
  assert.equal(d.새카드, false);
});

test('맞추기(GC5): 같은 안내 쪽의 「미래인재 장학금」과 「미래인재 장학금 해외연수 트랙」은 어느 차례로 와도 따로 남고 마감이 덮이지 않으며, 서로 이웃 딱지로 이어진다', async () => {
  const { 합치기, 자리색인, 이웃찾기 } = await 부르기('lib/맞추기.mjs');
  const 쪽 = 'https://univ.synk-qa.kr/future-talent';
  const 마감 = { '미래인재 장학금': '2026-12-20', '미래인재 장학금 해외연수 트랙': '2026-12-31' };
  const 장학 = (title) => ({ section: 'info', title, url: null, officialUrl: 쪽, organizer: '가상재단', round: null, summary: null, deadline: 마감[title], eligibility: null, aiClause: null, whyUs: null,
    facts: [{ name: '마감', value: 마감[title], sourceUrl: 쪽, quote: `${title} 접수 마감 ${마감[title]}` }] });
  for (const 차례 of [['미래인재 장학금', '미래인재 장학금 해외연수 트랙'], ['미래인재 장학금 해외연수 트랙', '미래인재 장학금']]) {
    const 묶음 = { cards: {}, aliases: {} };
    const [가, 나] = 차례.map((title, i) => 합치기(묶음, 장학(title), { who: 'gpt', now: 시각(1, i) }));
    assert.deepEqual([가.새카드, 나.새카드], [true, true], 차례.join(' → '));
    for (const card of Object.values(묶음.cards)) assert.equal(card.deadline, 마감[card.title], `${차례.join(' → ')}: ${card.title}의 마감`);
    const 색인 = 자리색인(Object.values(묶음.cards));
    assert.deepEqual(이웃찾기(색인, 묶음.cards[가.id]).품음.map((x) => x.id), [나.id], '같은 안내 쪽의 다른 항목일 수 있다는 딱지로 잇는다');
    assert.deepEqual(이웃찾기(색인, 묶음.cards[나.id]).품음.map((x) => x.id), [가.id]);
    assert.equal(합치기(묶음, 장학(차례[1]), { who: 'grok', now: 시각(2) }).id, 나.id, '다시 와도 제 카드에 붙는다');
    assert.equal(Object.keys(묶음.cards).length, 2);
  }
});

test('맞추기: 뗄 말은 닫힌 목록(연도 · 제N회 · 머리의 [공고] · 끝의 공고 · 모집 · 안내 · 접수 · 신청)이고 항목을 가르는 말은 떼지 않으며, 회차 번호 가르기는 모든 칸에 건다', async () => {
  const { 합치기, 제목글 } = await 부르기('lib/맞추기.mjs');
  assert.equal(제목글('【모집】 2026년 제3회 AI 영상 공모전 모집 공고'), 제목글('AI 영상 공모전'));
  assert.equal(제목글('[공고] AI 영상 공모전 신청 접수'), 제목글('AI 영상 공모전'));
  for (const [가, 나] of [['장학금 상반기 모집', '장학금 하반기 모집'], ['학부 장학금', '대학원 장학금'], ['미래인재 장학금', '미래인재 장학금 해외연수 트랙'],
    ['영상 부문 공모', '사진 부문 공모'], ['장학생 1차 모집', '장학생 2차 모집'], ['장학생 모집', '장학생 추가 모집'], ['AI 공모전 일반 전형', 'AI 공모전 특별 전형'], ['[학부] 장학금', '[대학원] 장학금']]) {
    assert.notEqual(제목글(가), 제목글(나), `${가} / ${나}`);
  }
  // 정보 칸: 같은 안내 주소의 「제1차 장학생 모집」과 「제2차 장학생 모집」은 제목 꼴이 같아도 회차 번호가 달라 합치지 않는다
  const 묶음 = { cards: {}, aliases: {} };
  const 쪽 = 'https://univ.synk-qa.kr/scholarship/notice';
  const 장학 = (title, 덧 = {}) => ({ section: 'info', title, url: 쪽, officialUrl: null, organizer: '가상대학교', round: null, summary: null, deadline: '2026-12-20', eligibility: null, aiClause: null, whyUs: null, facts: [], ...덧 });
  const 일차 = 합치기(묶음, 장학('제1차 장학생 모집', { deadline: '2026-06-30' }), { who: 'gpt', now: 시각(1) });
  const 이차 = 합치기(묶음, 장학('제2차 장학생 모집'), { who: 'gpt', now: 시각(2) });
  assert.equal(이차.새카드, true);
  assert.equal(묶음.cards[일차.id].deadline, '2026-06-30', '1차 카드의 마감이 2차 원문으로 바뀌지 않는다');
  assert.equal(합치기(묶음, 장학('[공고] 제2차 장학생 모집 안내'), { who: 'grok', now: 시각(3) }).id, 이차.id, '뗄 말만 다른 같은 회차는 합친다');
  // 번호 없는 같은 제목은 어느 회차인지 몰라 1차 · 2차 어느 쪽에도 붙지 않고 제 카드가 된다(다음 번호 없는 원문은 그 카드에 붙는다)
  const 모름 = 합치기(묶음, 장학('장학생 모집'), { who: 'grok', now: 시각(4) });
  assert.equal(모름.새카드, true);
  assert.equal(합치기(묶음, 장학('2026 장학생 모집'), { who: 'gemini', now: 시각(5) }).id, 모름.id);
  assert.deepEqual([묶음.cards[일차.id].seen, 묶음.cards[이차.id].seen, Object.keys(묶음.cards).length], [1, 2, 3]);

  // GD8: 제목 · 안내 주소가 같고 회차를 회차 칸에만 적어도 번호가 다르면 합치지 않는다 — 「제」 없이 적은 「1차 · 2차」도 회차 번호다
  for (const [일, 이] of [['제1차', '제2차'], ['1차', '2차']]) {
    const 칸묶음 = { cards: {}, aliases: {} };
    const 가 = 합치기(칸묶음, 장학('미래인재 장학생 모집', { round: 일, deadline: '2026-06-30' }), { who: 'gpt', now: 시각(1) });
    const 나 = 합치기(칸묶음, 장학('미래인재 장학생 모집', { round: 이, deadline: '2026-12-20' }), { who: 'grok', now: 시각(2) });
    assert.equal(나.새카드, true, `${일} / ${이}`);
    const [갑, 을] = [칸묶음.cards[가.id], 칸묶음.cards[나.id]];
    assert.deepEqual([갑.id, 갑.round, 갑.deadline, 을.id, 을.round, 을.deadline], [가.id, 일, '2026-06-30', 나.id, 이, '2026-12-20'], `${일} / ${이}: 두 카드가 제 id와 마감을 지킨다`);
    assert.equal(합치기(칸묶음, 장학('미래인재 장학생 모집', { round: 이 }), { who: 'gemini', now: 시각(3) }).id, 나.id, '같은 회차는 제 카드에 붙는다');
    assert.deepEqual([갑.deadline, Object.keys(칸묶음.cards).length], ['2026-06-30', 2]);
  }
});

test('맞추기(5회차 GO1 · GO2 · GO3 · GU1): 공고번호 · 안내 주소가 같아도 부문 제목이 다르면 따로 두고 이웃으로 잇고, 지부나 공고번호의 영문이 다르면 같은 제목이어도 합치지 않는다', async () => {
  const { 합치기, 자리색인, 이웃찾기 } = await 부르기('lib/맞추기.mjs');
  const 번호 = (v) => ({ name: '공고번호', value: v, sourceUrl: null, quote: null });
  const 쪽 = 'https://gongmo.synk-qa.kr/notice/60';
  const 묶음 = { cards: {}, aliases: {} };
  const 학생 = 합치기(묶음, 공고({ officialUrl: 쪽, title: '청년 영상제 학생부', eligibility: '고등학생', deadline: '2026-12-20', facts: [번호('제2026-15호')] }), { who: 'gpt', now: 시각(1) });
  const 일반 = 합치기(묶음, 공고({ officialUrl: 쪽, title: '청년 영상제 일반부', eligibility: '만 19세 이상', deadline: '2026-12-28', facts: [번호('제2026-15호')] }), { who: 'gpt', now: 시각(1) });
  assert.notEqual(일반.id, 학생.id);
  assert.deepEqual([학생, 일반].map(({ id }) => [묶음.cards[id].eligibility, 묶음.cards[id].deadline]), [['고등학생', '2026-12-20'], ['만 19세 이상', '2026-12-28']], '자격과 마감이 섞이지 않는다');
  assert.deepEqual(이웃찾기(자리색인(Object.values(묶음.cards)), 묶음.cards[학생.id]).같은쪽.map((x) => x.id), [일반.id]);
  // 안내 주소가 달라도 같은 주최의 같은 공고번호면 이웃이다(제목 표기가 달라 두 줄로 남은 같은 공고를 판정이 본다)
  const 모음 = 합치기(묶음, 공고({ officialUrl: null, url: 'https://board.synk-qa.kr/view/60', title: '청년 영상제 참가자', facts: [번호('공고 제2026-015호')] }), { who: 'grok', now: 시각(2) });
  assert.deepEqual(이웃찾기(자리색인(Object.values(묶음.cards)), 묶음.cards[모음.id]).같은쪽.map((x) => x.id).sort(), [학생.id, 일반.id].sort());

  // 같은 제목 · 같은 공고번호라도 주최의 지부가 다르면 다른 공고다. 법인 꼴 괄호만 떼고 견준다
  const 지부 = { cards: {}, aliases: {} };
  const 낸다 = (organizer, n, 덧 = {}) => 합치기(지부, 공고({ officialUrl: `https://gongmo.synk-qa.kr/notice/7${n}`, title: '지역 문화 영상 공모', organizer, facts: [번호('2026-015')], ...덧 }), { who: 'gpt', now: 시각(3, n) });
  const 동부 = 낸다('지역문화재단 (동부지부)', 1), 서부 = 낸다('지역문화재단 (서부지부)', 2, { deadline: '2026-12-31' });
  assert.notEqual(서부.id, 동부.id);
  assert.equal(지부.cards[동부.id].deadline, '2026-12-20');
  assert.equal(낸다('(재)지역문화재단 (동부지부)', 3).id, 동부.id);

  // 공고번호의 영문 식별자가 다르면 같은 안내 주소 · 같은 제목이어도 다른 공고다
  const 영문 = { cards: {}, aliases: {} };
  const 번호별 = (v, 시) => 합치기(영문, 공고({ officialUrl: 쪽, title: '연구 영상 공모', facts: [번호(v)] }), { who: 'gpt', now: 시각(4, 시) });
  const ai = 번호별('AI-2026-015', 1);
  assert.notEqual(번호별('RND-2026-015', 2).id, ai.id);
  assert.equal(번호별('AI-2026-15', 3).id, ai.id, '앞의 0만 다른 번호는 같다');
});

test('맞추기(5회차 GO4 · GO6 · GO7): 기수와 차수를 따로 읽어 견주고, 합친 카드는 뒤에 확인한 회차 번호와 공고번호를 표시로 남긴다(사실이 16개 찼어도)', async () => {
  const { 합치기 } = await 부르기('lib/맞추기.mjs');
  // 제목의 차수(전각 숫자 포함)와 회차 글의 기수를 함께 본다
  for (const [일, 이] of [['제1차', '제2차'], ['제１차', '제２차']]) {
    const 묶음 = { cards: {}, aliases: {} };
    const 낸다 = (차, 시) => 합치기(묶음, 공고({ title: `${차} 로컬 창업팀 모집`, round: '2026년 10기', facts: [] }), { who: 'gpt', now: 시각(1, 시) });
    assert.notEqual(낸다(일, 1).id, 낸다(이, 2).id, `${일} / ${이}`);
  }
  // 함께 적은 사업 차수(10차)가 제목의 차수(1차 · 2차)가 다른 것을 가리지 않는다. 한쪽이 차수를 덜 적은 같은 공고는 합친다
  const 차수 = { cards: {}, aliases: {} };
  const 차수별 = (title, round, 시) => 합치기(차수, 공고({ title, round, facts: [] }), { who: 'gpt', now: 시각(1, 시) });
  const 첫차 = 차수별('제1차 지역 창업팀 모집', '2026년 제10차 사업', 3);
  assert.notEqual(차수별('제2차 지역 창업팀 모집', '2026년 제10차 사업', 4).id, 첫차.id);
  assert.equal(차수별('제1차 지역 창업팀 모집', '2026년', 5).id, 첫차.id);
  // 같은 안내 주소의 1차(마감을 안다)와 2차(마감이 비었다)가 있을 때, 회차를 적지 않은 연장 소식은 어느 쪽 마감도 덮지 않고 제 카드가 된다
  const 연장 = { cards: {}, aliases: {} };
  const 회차별 = (round, deadline, 시) => 합치기(연장, 공고({ title: '지역 창업팀 공모', round, deadline, facts: [] }), { who: 'gpt', now: 시각(1, 시) });
  const 일차 = 회차별('1차', '2026-12-18', 6), 이차 = 회차별('2차', null, 7);
  assert.notEqual(이차.id, 일차.id);
  assert.equal(회차별(null, '2026-12-28', 8).새카드, true);
  assert.deepEqual([연장.cards[일차.id].deadline, 연장.cards[이차.id].deadline], ['2026-12-18', null]);
  assert.equal(회차별('2차', '2026-12-28', 9).id, 이차.id, '회차를 적은 소식은 제 카드에 붙는다');
  // 회차 글의 반기가 다르면 같은 제목 · 같은 안내 주소여도 다른 회차다
  const 반기 = { cards: {}, aliases: {} };
  const 반기별 = (round, 시) => 합치기(반기, 공고({ title: '정기 영상 공모', round, deadline: null, facts: [] }), { who: 'gpt', now: 시각(2, 시) });
  assert.notEqual(반기별('2026 상반기', 1).id, 반기별('2026년 하반기', 2).id);

  // 정보 칸: 「2026년」 → 「2026년 1차」 → 「2026년 2차」 — 1차 번호가 카드에 남아 2차가 덮지 않는다
  const 정보 = { cards: {}, aliases: {} };
  const 장학 = (round, deadline, 시) => 합치기(정보, { section: 'info', title: '미래인재 장학금', url: 'https://univ.synk-qa.kr/s/1', officialUrl: null, organizer: '가상재단', round, summary: null, deadline,
    eligibility: null, aiClause: null, whyUs: null, facts: [] }, { who: 'gpt', now: 시각(3, 시) });
  const 맨 = 장학('2026년', null, 1);
  assert.equal(장학('2026년 1차', '2026-12-20', 2).id, 맨.id);
  assert.notEqual(장학('2026년 2차', '2026-12-28', 3).id, 맨.id);
  assert.equal(정보.cards[맨.id].deadline, '2026-12-20');

  // 사실 16개가 찬 카드에 뒤늦게 온 공고번호도 남아 다음 합침이 견준다
  const 찬 = { cards: {}, aliases: {} };
  const 사실들 = Array.from({ length: 16 }, (_, i) => ({ name: `항목 ${i}`, value: String(i), sourceUrl: null, quote: null }));
  const 번호 = (v) => ({ name: '공고번호', value: v, sourceUrl: null, quote: null });
  const 먼저 = 합치기(찬, 공고({ facts: 사실들 }), { who: 'gpt', now: 시각(4, 1) });
  assert.equal(합치기(찬, 공고({ facts: [번호('2026-015')] }), { who: 'grok', now: 시각(4, 2) }).id, 먼저.id);
  assert.notEqual(합치기(찬, 공고({ deadline: '2026-12-31', facts: [번호('2026-016')] }), { who: 'gemini', now: 시각(4, 3) }).id, 먼저.id);
  assert.equal(찬.cards[먼저.id].deadline, '2026-12-20');
});

test('맞추기(5회차 GO5 · GO8): 어느 해 · 어느 회차인지 적지 않은 원문은 서로 갈리는 카드 어느 쪽에도 붙지 않고, 마감을 한쪽만 알아도 같은 안내 주소의 「안 씀」 카드는 이웃으로 찾는다', async () => {
  const { 합치기, 자리색인, 이웃찾기 } = await 부르기('lib/맞추기.mjs');
  const 묶음 = { cards: {}, aliases: {} };
  const 낸다 = (덧, 시) => 합치기(묶음, 공고({ title: 'AI 숏폼 공모전', round: null, facts: [], ...덧 }), { who: 'gpt', now: 시각(1, 시) });
  const 작년 = 낸다({ deadline: '2025-12-20' }, 1), 올해 = 낸다({ deadline: '2026-12-20' }, 2);
  assert.notEqual(올해.id, 작년.id);
  const 모름 = 낸다({ deadline: null, summary: '연장 접수' }, 3);
  assert.equal(모름.새카드, true);
  assert.deepEqual([작년, 올해].map(({ id }) => [묶음.cards[id].seen, 묶음.cards[id].summary]), [[1, '생성형 AI 영상 공모'], [1, '생성형 AI 영상 공모']]);

  const 안씀묶음 = { cards: {}, aliases: {} };
  const 가 = 합치기(안씀묶음, 공고({ title: 'AI 광고 공모전', round: null, facts: [] }), { who: 'gpt', now: 시각(2) });
  안씀묶음.cards[가.id].decision = { status: '안 씀', note: '', decidedAt: new Date(시각(2, 1)).toISOString() };
  const 나 = 합치기(안씀묶음, 공고({ title: 'AI 광고 영상 공모전', round: null, deadline: null, facts: [] }), { who: 'grok', now: 시각(3) });
  assert.deepEqual(이웃찾기(자리색인(Object.values(안씀묶음.cards)), 안씀묶음.cards[나.id]).안씀.map((x) => x.id), [가.id]);
});

test('맞추기: 열쇠의 별칭이 제목이 다른 옛 카드를 가리켜 새 카드가 되면(본 때를 붙인 id) 별칭은 옛 카드에 두고, 다음에 오는 같은 항목은 카드의 열쇠로 새 카드에 붙는다 — 옛 카드를 지운 뒤에도', async () => {
  const { 합치기, 아이디, 따라가기 } = await 부르기('lib/맞추기.mjs');
  const 묶음 = { cards: {}, aliases: {} };
  const 쪽 = 'https://univ.synk-qa.kr/notice/7';
  const 열쇠 = `info|${쪽}`;
  const 정보 = (title) => ({ section: 'info', title, url: 쪽, officialUrl: null, organizer: '가상대학교', round: null, summary: null, deadline: null, eligibility: null, aiClause: null, whyUs: null, facts: [] });
  const 옛 = 합치기(묶음, 정보('교내 영상 공모'), { who: 'gpt', now: 시각(1) });
  assert.equal(옛.id, 아이디('info', 열쇠));
  const 새 = 합치기(묶음, 정보('교내 사진 공모'), { who: 'grok', now: 시각(2) });
  assert.equal(새.새카드, true);
  assert.equal(새.id, 아이디('info', `${열쇠}#${new Date(시각(2)).toISOString()}`), '주 열쇠의 id가 쓰였으면 본 때를 붙인 id다');
  assert.equal(따라가기(묶음.aliases, 열쇠), 옛.id, '별칭은 옛 카드를 그대로 가리킨다');
  assert.equal(합치기(묶음, 정보('교내 사진 공모'), { who: 'gemini', now: 시각(3) }).id, 새.id, '다음 원문은 카드의 열쇠로 새 카드에 붙는다');
  assert.equal(합치기(묶음, 정보('교내 영상 공모'), { who: 'gemini', now: 시각(3, 1) }).id, 옛.id);
  assert.deepEqual([묶음.cards[옛.id].seen, 묶음.cards[새.id].seen], [2, 2]);
  // 옛 카드를 지운 뒤(120일 정리)에도 새 카드에 붙고, 별칭은 살아 있는 새 카드로 옮겨진다
  delete 묶음.cards[옛.id];
  assert.equal(합치기(묶음, 정보('교내 사진 공모'), { who: 'gpt', now: 시각(4) }).id, 새.id);
  assert.equal(따라가기(묶음.aliases, 열쇠), 새.id);
  const 다시 = 합치기(묶음, 정보('교내 영상 공모'), { who: 'gpt', now: 시각(5) });
  assert.equal(다시.새카드, true);
  assert.notEqual(다시.id, 새.id);
  assert.deepEqual([묶음.cards[새.id].title, 묶음.cards[새.id].seen, 따라가기(묶음.aliases, 열쇠)], ['교내 사진 공모', 3, 새.id]);
});

test('맞추기 값 고르기(GC6): 두 카드를 합칠 때 같은 값이면 늦게 본 때를 남기고, 모르는 때를 다른 값의 때로 채워 오지 않는다', async () => {
  const { 합치기 } = await 부르기('lib/맞추기.mjs');
  const 본 = (일, 시) => new Date(시각(일, 시)).toISOString();
  const U1 = 'https://gongmo.synk-qa.kr/notice/61', U2 = 'https://gongmo.synk-qa.kr/notice/62';
  const 마감 = (날, quote) => ({ name: '마감', value: 날, sourceUrl: U1, quote });
  // 같은 마감을 10시 · 12시에 본 두 카드가 합쳐지면 12시가 남아, 11시에 본 다른 마감이 뒤에 와도 덮지 않는다
  const 묶음 = { cards: {}, aliases: {} };
  const 앞 = 합치기(묶음, 공고({ title: 'AI 숏폼 공모전', officialUrl: U1, facts: [마감('2026-12-20', '접수 마감 2026년 12월 20일')] }), { who: 'gpt', now: 시각(1, 10), 관측: 본(1, 10) });
  합치기(묶음, 공고({ title: '2026 AI 숏폼 공모전', organizer: '다른 이름 재단', officialUrl: U2, facts: [마감('2026-12-20', '마감 12월 20일')] }), { who: 'grok', now: 시각(1, 12), 관측: 본(1, 12) });
  합치기(묶음, 공고({ title: 'AI 숏폼 공모전', officialUrl: U1, url: U2, deadline: null, aiClause: null, facts: [] }), { who: 'gemini', now: 시각(1, 13), 관측: 본(1, 13) });
  const 카드 = 묶음.cards[앞.id];
  assert.equal(Object.keys(묶음.cards).length, 1);
  const 사실 = () => 카드.facts.find((f) => f.name === '마감');
  assert.deepEqual([사실().observedAt, 카드.observed.deadline], [본(1, 12), 본(1, 12)], '같은 값이면 늦게 본 때를 남긴다');
  합치기(묶음, 공고({ title: 'AI 숏폼 공모전', officialUrl: U1, deadline: '2026-12-31', facts: [마감('2026-12-31', '접수 마감 2026년 12월 31일')] }), { who: 'gpt', now: 시각(2), 관측: 본(1, 11) });
  assert.deepEqual([카드.deadline, 사실().value, 사실().observedAt], ['2026-12-20', '2026-12-20', 본(1, 12)], '11시에 본 값은 12시에 본 같은 값을 덮지 않는다');

  // AI 조항: 늦게 본 「unconfirmed」 카드에 본 때를 모르는(앞 판) 「allowed」 카드가 합쳐지면 allowed의 때는 모르는 채로 남고,
  // 그 뒤에 온 금지 조항(본 때를 안다)이 이긴다 — unconfirmed의 때를 빌려 와 막지 않는다
  const 묶음2 = { cards: {}, aliases: {} };
  const 모름 = 합치기(묶음2, 공고({ title: 'AI 광고 공모전', officialUrl: U1, aiClause: 'unconfirmed', facts: [] }), { who: 'gpt', now: 시각(3, 1), 관측: 본(3) });
  const 옛 = 합치기(묶음2, 공고({ title: '2026 AI 광고 공모전', organizer: '다른 이름 재단', officialUrl: U2, aiClause: 'allowed', facts: [] }), { who: 'grok', now: 시각(3, 2), 관측: 본(3, 2) });
  delete 묶음2.cards[옛.id].observed; // 앞 판 카드: 본 때가 없다
  합치기(묶음2, 공고({ title: 'AI 광고 공모전', officialUrl: U1, url: U2, deadline: null, aiClause: null, facts: [] }), { who: 'gemini', now: 시각(3, 3), 관측: 본(3, 3) });
  const 합친 = 묶음2.cards[모름.id];
  assert.deepEqual([Object.keys(묶음2.cards).length, 합친.aiClause, 합친.observed.aiClause], [1, 'allowed', undefined], '아는 값이 이기고 그 값의 때(모름)만 남는다');
  합치기(묶음2, 공고({ title: 'AI 광고 공모전', officialUrl: U1, aiClause: 'prohibited', facts: [] }), { who: 'gpt', now: 시각(4), 관측: 본(2) });
  assert.deepEqual([합친.aiClause, 합친.observed.aiClause], ['prohibited', 본(2)]);

  // 근거는 값과 함께 다닌다: 확인된 옛 값의 확인 기록이 늦게 본 새 값에 붙지 않는다
  const 묶음3 = { cards: {}, aliases: {} };
  const c3 = 합치기(묶음3, 공고({ officialUrl: U1, facts: [마감('2026-12-20', '접수 마감 2026년 12월 20일')] }), { who: 'gpt', now: 시각(5), 관측: 본(5) });
  Object.assign(묶음3.cards[c3.id].facts[0], { check: '확인됨', checkedAt: 본(5, 1), checkedUrl: U1, tries: 1 });
  합치기(묶음3, 공고({ officialUrl: U1, deadline: '2026-12-31', facts: [마감('2026-12-31', '접수 마감 2026년 12월 31일(연장)')] }), { who: 'grok', now: 시각(6), 관측: 본(6) });
  const f3 = 묶음3.cards[c3.id].facts[0];
  assert.deepEqual([f3.value, f3.quote, f3.check, f3.tries], ['2026-12-31', '접수 마감 2026년 12월 31일(연장)', null, 0]);
});

test('맞추기 성질: 관측 셋을 여섯 차례로 넣어도 같은 카드가 나오고, 들어온 카드를 붙이는 길과 따로 쌓인 카드를 합치는 길이 같은 답을 낸다', async () => {
  const { 합치기, 시험 } = await 부르기('lib/맞추기.mjs');
  const 공식 = 'https://gongmo.synk-qa.kr/notice/15', 다른쪽 = 'https://board.synk-qa.kr/view/15';
  const 본 = (일, 시) => new Date(시각(일, 시)).toISOString();
  // 셋째는 둘째와 같은 때에 본 원문이다 — 같은 때의 다른 값(AI 조항 · 응모 자격)과 같은 값의 다른 근거(마감)는 차례가 아니라 글자 차례로 정해진다
  const 관측들 = [
    { who: 'gpt', 관측: 본(2, 10), card: 공고({ deadline: '2026-12-20', aiClause: 'unconfirmed', eligibility: null,
      facts: [{ name: '마감', value: '2026-12-20', sourceUrl: 공식, quote: '접수 마감 2026년 12월 20일' }, { name: '제출물', value: '영상', sourceUrl: 공식, quote: '제출물: 영상' }] }) },
    { who: 'grok', 관측: 본(3, 10), card: 공고({ deadline: '2026-12-31', aiClause: 'allowed',
      facts: [{ name: '마감', value: '2026-12-31', sourceUrl: 공식, quote: '접수 마감 2026년 12월 31일(연장)' }, { name: '응모 자격', value: '개인', sourceUrl: 공식, quote: '개인만 낼 수 있습니다' }] }) },
    { who: 'gemini', 관측: 본(3, 10), card: 공고({ deadline: '2026-12-31', aiClause: 'prohibited',
      facts: [{ name: '마감', value: '2026-12-31', sourceUrl: 다른쪽, quote: '마감 12월 31일' }, { name: '응모 자격', value: '팀', sourceUrl: 공식, quote: '팀도 낼 수 있습니다' },
        { name: '제출물', value: '영상', sourceUrl: 다른쪽, quote: '영상 1편' }] }) },
  ];
  const 꼴 = (card) => ({
    id: card.id, deadline: card.deadline, aiClause: card.aiClause, observed: card.observed, eligibility: card.eligibility, seen: card.seen, contentSha: card.contentSha,
    firstSeenAt: card.firstSeenAt, lastSeenAt: card.lastSeenAt, foundBy: [...card.foundBy].sort(), keys: [...card.keys].sort(),
    facts: [...card.facts].sort((a, b) => a.name.localeCompare(b.name)).map((f) => [f.name, f.value, f.sourceUrl, f.quote, f.check, f.observedAt, f.evidenceAt]),
  });
  const 차례들 = [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]];
  const 붙이기 = (묶음, x) => 합치기(묶음, x.card, { who: x.who, now: 시각(4), 관측: x.관측 });
  const 답들 = 차례들.map((차례) => {
    const 묶음 = { cards: {}, aliases: {} };
    for (const i of 차례) 붙이기(묶음, 관측들[i]);
    assert.equal(Object.keys(묶음.cards).length, 1);
    return 꼴(Object.values(묶음.cards)[0]);
  });
  for (const [k, 답] of 답들.entries()) assert.deepEqual(답, 답들[0], `넣은 차례 ${차례들[k].join('')}`);
  const 답 = 답들[0];
  assert.deepEqual([답.deadline, 답.aiClause, 답.observed, 답.eligibility, 답.seen], ['2026-12-31', 'prohibited', { deadline: 본(3, 10), aiClause: 본(3, 10) }, '누구나', 3]);
  assert.deepEqual(답.facts, [
    ['마감', '2026-12-31', 공식, '접수 마감 2026년 12월 31일(연장)', null, 본(3, 10), 본(3, 10)],
    ['응모 자격', '팀', 공식, '팀도 낼 수 있습니다', null, 본(3, 10), 본(3, 10)],
    ['제출물', '영상', 다른쪽, '영상 1편', null, 본(3, 10), 본(3, 10)],
  ], '같은 값이면 늦게 본 때와 늦게 본 근거, 같은 때의 다른 값은 글자 차례가 뒤인 값');

  // 두 길: 관측마다 따로 쌓인 카드를 카드붙이기로 합쳐도(어느 차례든) 들어온 카드를 붙인 답과 같다
  for (const 차례 of 차례들) {
    const [kept, ...남은] = 차례.map((i) => { const 묶음 = { cards: {}, aliases: {} }; 붙이기(묶음, 관측들[i]); return Object.values(묶음.cards)[0]; });
    for (const gone of 남은) 시험.카드붙이기(kept, gone, { at: new Date(시각(4)).toISOString() });
    assert.deepEqual(꼴(kept), 답, `합치는 길 ${차례.join('')}`);
  }
  // 합치기 안에서도: 두 주소로 따로 쌓인 두 카드를 잇는 원문이 오는 길과, 두 주소를 아는 원문이 먼저 와서 나머지가 붙는 길이 같은 값을 낸다
  const 가 = { ...관측들[0], card: { ...관측들[0].card, officialUrl: 'https://gongmo.synk-qa.kr/notice/71' } };
  const 나 = { ...관측들[1], card: { ...관측들[1].card, officialUrl: 'https://gongmo.synk-qa.kr/notice/72', organizer: '다른 이름 재단' } };
  const 다리 = { ...관측들[2], card: { ...관측들[2].card, officialUrl: 'https://gongmo.synk-qa.kr/notice/71', url: 'https://gongmo.synk-qa.kr/notice/72' } };
  const 길 = (순서) => {
    const 묶음 = { cards: {}, aliases: {} };
    for (const [i, x] of 순서.entries()) {
      const r = 붙이기(묶음, x);
      if (순서[0] === 가 && i === 1) assert.equal(r.새카드, true, '두 주소의 카드는 따로 쌓인다');
    }
    assert.equal(Object.keys(묶음.cards).length, 1);
    const { deadline, aiClause, observed, facts, seen, foundBy } = 꼴(Object.values(묶음.cards)[0]);
    return { deadline, aiClause, observed, facts, seen, foundBy };
  };
  assert.deepEqual(길([가, 나, 다리]), 길([다리, 가, 나]));
  assert.deepEqual(길([가, 나, 다리]).facts, 답.facts);
});

test('맞추기(GJ1): 공고번호가 서로 다르게 적힌 카드는 어느 근거로도 합치지 않고, 닻과 직접 같은 근거가 없는 후보는 제목만 같아도 함께 합치지 않는다', async () => {
  const { 합치기 } = await 부르기('lib/맞추기.mjs');
  const 번호 = (v) => ({ name: '공고번호', value: v, sourceUrl: null, quote: null });
  // 제목만 같고 주소 · 공고번호가 다른 두 카드에, 첫 카드의 공고번호와 둘째 카드의 주소를 가진 편지가 온다
  const 묶음 = { cards: {}, aliases: {} };
  const U1 = 'https://gongmo.synk-qa.kr/notice/81', U2 = 'https://gongmo.synk-qa.kr/notice/82';
  const 첫 = 합치기(묶음, 공고({ officialUrl: U1, title: 'AI 영상 공모전', deadline: '2026-12-20', facts: [번호('제2026-15호')] }), { who: 'gpt', now: 시각(1) });
  const 둘 = 합치기(묶음, 공고({ officialUrl: U2, title: 'AI 영상 공모전', deadline: '2026-12-28', facts: [번호('제2026-16호')] }), { who: 'grok', now: 시각(2) });
  assert.equal(둘.새카드, true);
  const r = 합치기(묶음, 공고({ officialUrl: U2, title: 'AI 영상 공모전', deadline: '2026-12-20', facts: [번호('제2026-15호')] }), { who: 'gemini', now: 시각(3) });
  assert.equal(r.id, 첫.id, '같은 주최의 같은 공고번호 카드에 붙는다');
  assert.deepEqual([Object.keys(묶음.cards).length, 묶음.cards[둘.id]?.deadline, 묶음.cards[둘.id]?.seen], [2, '2026-12-28', 1], '공고번호가 다른 둘째 카드는 사라지지 않고 그대로다');
  // 표기만 다른 같은 번호(「공고 제2026-015호」)는 다르다고 보지 않는다
  assert.equal(합치기(묶음, 공고({ officialUrl: U1, title: 'AI 영상 공모전', facts: [번호('공고 제2026-015호')] }), { who: 'grok', now: 시각(4) }).id, 첫.id);
  // 공고번호를 적지 않은 편지가 공고번호가 서로 다른 두 카드에 함께 맞으면(동일공고) 어느 공고인지 모르므로 어느 쪽에도 붙이지 않는다
  const U3 = 'https://gongmo.synk-qa.kr/notice/83';
  const 모름 = 합치기(묶음, 공고({ officialUrl: U3, title: 'AI 영상 공모전', deadline: '2026-12-24', facts: [] }), { who: 'grok', now: 시각(5) });
  assert.equal(모름.새카드, true, '공고번호가 엇갈린 후보들 사이의 번호 없는 편지는 새 카드가 된다');
  assert.deepEqual([묶음.cards[첫.id].deadline, 묶음.cards[둘.id].deadline, Object.keys(묶음.cards).length], ['2026-12-20', '2026-12-28', 3]);

  // 공고번호로 닻이 된 2025년 카드와, 들어온 편지와만 동일공고로 맞는 2026년 카드는 제목이 같아도 서로 잇지 않는다
  const 묶음2 = { cards: {}, aliases: {} };
  const V1 = 'https://gongmo.synk-qa.kr/notice/91', V2 = 'https://gongmo.synk-qa.kr/notice/92', V3 = 'https://gongmo.synk-qa.kr/notice/93';
  const 공고25 = 합치기(묶음2, 공고({ officialUrl: V1, title: 'AI 숏폼 공모전', round: null, deadline: '2025-12-20', facts: [번호('제2025-7호')] }), { who: 'gpt', now: 시각(1) });
  const 공고26 = 합치기(묶음2, 공고({ officialUrl: V2, title: 'AI 숏폼 공모전', round: null, deadline: '2026-12-20', facts: [] }), { who: 'grok', now: 시각(2) });
  assert.equal(공고26.새카드, true, '마감 연도(회차)가 다르면 다른 카드다');
  const 다리 = 합치기(묶음2, 공고({ officialUrl: V3, title: 'AI 숏폼 공모전', round: null, deadline: '2026-12-20', facts: [번호('제2025-7호')] }), { who: 'gemini', now: 시각(3) });
  assert.equal(다리.id, 공고25.id);
  assert.deepEqual([Object.keys(묶음2.cards).length, 묶음2.cards[공고26.id]?.seen], [2, 1], '닻과 같은 자리도 동일공고도 아닌 후보는 합치지 않는다');
});

test('맞추기(GJ2): 주최 이름 가운데 괄호 뒤의 부서명은 지우지 않아, 같은 공고번호를 따로 쓰는 두 부서의 공고를 합치지 않는다(법인 꼴 괄호만 뗀다)', async () => {
  const { 합치기 } = await 부르기('lib/맞추기.mjs');
  const 번호 = { name: '공고번호', value: '제2026-1호', sourceUrl: null, quote: null };
  const 묶음 = { cards: {}, aliases: {} };
  const 창업원 = 합치기(묶음, 공고({ officialUrl: 'https://kaist.synk-qa.kr/startup/1', title: 'AI 창업 경진대회', organizer: '한국과학기술원 (KAIST) 창업원', facts: [번호] }), { who: 'gpt', now: 시각(1) });
  const 산학 = 합치기(묶음, 공고({ officialUrl: 'https://kaist.synk-qa.kr/iucf/1', title: 'AI 영상 아이디어 공모', organizer: '한국과학기술원 (KAIST) 산학협력단', facts: [번호] }), { who: 'grok', now: 시각(2) });
  assert.equal(산학.새카드, true, '부서가 다른 공고는 공고번호가 같아도 합치지 않는다');
  // 공고번호를 적지 않은 같은 제목의 공고도 부서가 다르면 동일공고로 잇지 않는다
  const 번호없음 = 합치기(묶음, 공고({ officialUrl: 'https://kaist.synk-qa.kr/iucf/2', title: 'AI 창업 경진대회', organizer: '한국과학기술원 (KAIST) 산학협력단', facts: [] }), { who: 'gemini', now: 시각(3) });
  assert.equal(번호없음.새카드, true);
  // 법인 꼴 괄호(「(재단법인)」)만 떼고 견준다
  assert.equal(합치기(묶음, 공고({ officialUrl: 'https://kaist.synk-qa.kr/startup/9', title: 'AI 창업 경진대회', organizer: '한국과학기술원 (KAIST) 창업원 (재단법인)', facts: [번호] }), { who: 'grok', now: 시각(4) }).id, 창업원.id);
  assert.equal(Object.keys(묶음.cards).length, 3);
});

test('맞추기(GJ3): 제목 · 회차 글에 적힌 모집 연도가 다르면 같은 안내 주소 · 같은 제목이어도 합치지 않고, 합친 카드가 모아 둔 연도로도 견준다', async () => {
  const { 합치기 } = await 부르기('lib/맞추기.mjs');
  const 쪽 = 'https://univ.synk-qa.kr/future-talent/notice';
  const 장학 = (title, 덧 = {}) => ({ section: 'info', title, url: 쪽, officialUrl: null, organizer: '가상재단', round: null, summary: null, deadline: null, eligibility: null, aiClause: null, whyUs: null, facts: [], ...덧 });
  const 묶음 = { cards: {}, aliases: {} };
  const 가 = 합치기(묶음, 장학('2025년 미래인재 장학금'), { who: 'gpt', now: 시각(1) });
  const 나 = 합치기(묶음, 장학('2026년 미래인재 장학금'), { who: 'grok', now: 시각(2) });
  assert.equal(나.새카드, true, '연도만 다른 같은 제목은 다른 카드다');
  // 연도를 적지 않은 원문은 두 연도 가운데 어느 것인지 몰라 어느 쪽에도 붙지 않는다
  const 모름 = 합치기(묶음, 장학('미래인재 장학금'), { who: 'gemini', now: 시각(3) });
  assert.equal(모름.새카드, true);
  assert.deepEqual([묶음.cards[가.id].seen, 묶음.cards[나.id].seen, Object.keys(묶음.cards).length], [1, 1, 3]);

  // 연도 없는 카드에 2025년 원문이 붙으면 그 연도를 모아 두어, 다음에 온 2026년 원문이 붙지 않는다(제목은 먼저 본 「미래인재 장학금」이어도)
  const 묶음2 = { cards: {}, aliases: {} };
  const 옛 = 합치기(묶음2, 장학('미래인재 장학금'), { who: 'gpt', now: 시각(1) });
  assert.equal(합치기(묶음2, 장학('2025년 미래인재 장학금', { summary: '2025년 모집' }), { who: 'grok', now: 시각(1, 1) }).id, 옛.id, '한쪽만 연도를 적었으면 같은 카드다');
  const 새 = 합치기(묶음2, 장학('2026년 미래인재 장학금', { summary: '2026년 모집' }), { who: 'gpt', now: 시각(2) });
  assert.equal(새.새카드, true);
  assert.deepEqual([묶음2.cards[옛.id].summary, 묶음2.cards[새.id].summary], ['2025년 모집', '2026년 모집']);
});

test('맞추기(GJ4): 같은 값의 근거는 주소 · 인용을 갖춘 쪽을 빈 근거보다 먼저 고른다(늦게 본 빈 근거가 먼저 본 공식 인용을 밀어내지 않는다, 넣는 차례와 상관없다)', async () => {
  const { 합치기 } = await 부르기('lib/맞추기.mjs');
  const 본 = (일, 시) => new Date(시각(일, 시)).toISOString();
  const 공식 = 'https://gongmo.synk-qa.kr/notice/15';
  const 편지들 = [
    { who: 'gpt', 관측: 본(2, 1), card: 공고({ deadline: '2026-11-30', facts: [{ name: '마감', value: '2026-11-30', sourceUrl: 공식, quote: '접수 마감 2026년 11월 30일' }] }) },
    { who: 'grok', 관측: 본(2, 5), card: 공고({ deadline: '2026-11-30', facts: [{ name: '마감', value: '2026-11-30', sourceUrl: null, quote: null }] }) },
  ];
  for (const 차례 of [[0, 1], [1, 0]]) {
    const 묶음 = { cards: {}, aliases: {} };
    for (const i of 차례) 합치기(묶음, 편지들[i].card, { who: 편지들[i].who, now: 시각(3), 관측: 편지들[i].관측 });
    const [card] = Object.values(묶음.cards);
    const f = card.facts.find((x) => x.name === '마감');
    assert.deepEqual([Object.keys(묶음.cards).length, f.value, f.sourceUrl, f.quote, f.observedAt], [1, '2026-11-30', 공식, '접수 마감 2026년 11월 30일', 본(2, 5)], 차례.join(''));
  }
});

test('맞추기(GK3): 토론 안건은 판정에 보이므로 내용 해시에 들어, 안건이 처음 생기거나 바뀌면 다시 판정한다(안건 없는 카드의 해시와 근거 · 입장은 그대로)', async () => {
  const { 합치기, 내용해시 } = await 부르기('lib/맞추기.mjs');
  const 카드 = (덧 = {}) => ({ deadline: null, aiClause: null, officialUrl: null, eligibility: null, facts: [], ...덧 });
  const 바탕 = 내용해시(카드());
  assert.equal(내용해시(카드({ debate: null })), 바탕);
  assert.equal(내용해시(카드({ debate: { motion: null, keyFacts: [], sideA: [], sideB: [] } })), 바탕, '안건이 없으면 앞과 같다');
  const 안건 = 내용해시(카드({ debate: { motion: '공개 모델을 규제해야 하나' } }));
  assert.notEqual(안건, 바탕);
  assert.notEqual(내용해시(카드({ debate: { motion: '다른 안건' } })), 안건);
  assert.equal(내용해시(카드({ debate: { motion: '공개 모델을 규제해야 하나', sideA: [{ text: '근거', url: 'https://forum.synk-qa.kr/a' }] } })), 안건, '근거 · 입장은 해시에 들지 않는다');
  // 안건 없이 쌓인 카드에 안건만 처음 채워져도 다시 판정한다
  const 묶음 = { cards: {}, aliases: {} };
  const 소재 = (덧 = {}) => ({ section: 'content', title: '공개 모델 규제 논쟁', url: 'https://news.synk-qa.kr/a', officialUrl: null, organizer: 'synkbrief', round: null, summary: null,
    deadline: null, eligibility: null, aiClause: null, whyUs: null, facts: [], debate: null, ...덧 });
  const a = 합치기(묶음, 소재(), { who: 'grok', now: 시각(3) });
  const 앞 = 묶음.cards[a.id].contentSha;
  const b = 합치기(묶음, 소재({ debate: { motion: '공개 모델을 규제해야 하나', keyFacts: [], policy: [], sideA: [], sideB: [], fit: null, fitWhy: null } }), { who: 'gpt', now: 시각(4) });
  assert.deepEqual([b.id, b.바뀜], [a.id, true]);
  assert.notEqual(묶음.cards[a.id].contentSha, 앞);
});
