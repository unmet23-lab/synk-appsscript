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
    const a = 합치기(묶음, 공고({ title: 'AI 숏폼 공모', officialUrl: 'https://gongmo.synk-qa.kr/notice/21', facts: [] }), { who: 'gpt', now: 시각(1) });
    const b = 합치기(묶음, 공고({ title: '숏폼 영상 대회', organizer: '다른 이름 재단', officialUrl: 'https://gongmo.synk-qa.kr/notice/22', facts: [] }), { who: 'grok', now: 시각(2) });
    assert.notEqual(a.id, b.id);
    return { 묶음, a: a.id, b: b.id };
  };
  const 잇는카드 = 공고({ title: 'AI 숏폼 공모', officialUrl: 'https://gongmo.synk-qa.kr/notice/21', url: 'https://gongmo.synk-qa.kr/notice/22', facts: [] });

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
  assert.equal(다시맨.id, 맨.id);
  assert.ok(묶음.cards[오회.id], '번호 없는 카드가 다시 와도 제4회 · 제5회를 한 카드로 묶지 않는다');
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
  assert.equal(b.바뀜, false, '값이 같으면 내용은 그대로다(다시 판정하지 않는다)');
  // 같은 근거가 다시 오면 확인 기록(열리지 않음 횟수)을 지우지 않는다
  Object.assign(사실(), { check: '열리지 않음', checkedAt: new Date(시각(4, 1)).toISOString(), checkedUrl: 바른.sourceUrl, tries: 2 });
  합치기(묶음, 공고({ facts: [바른] }), { who: 'gemini', now: 시각(5) });
  assert.deepEqual([사실().check, 사실().tries], ['열리지 않음', 2]);
  // 확인된 근거는 다른 근거가 와도 그대로
  Object.assign(사실(), { check: '확인됨', tries: 3 });
  합치기(묶음, 공고({ facts: [틀린] }), { who: 'gpt', now: 시각(6) });
  assert.deepEqual([사실().sourceUrl, 사실().check], [바른.sourceUrl, '확인됨']);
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
