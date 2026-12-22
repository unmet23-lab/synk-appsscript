'use strict';
// 수집 서버 선별 시험(설계 6-5 ~ 6-8 · 6-11): 받은 편지함 → 가린 원문 보관 → 맞추기 → 근거 확인 → 1단계 거르기 → 눈가림 판정 묶음 →
// 판정 답 · 사람 판단 반영 → 판(outbox) → 내보내기, 그리고 판의 300줄 · 1,450,000바이트 상한을 워크스페이스 실제 검사로 확인한다.
// 바깥 인터넷을 열지 않는다(근거 읽기 · 공고 읽기는 가짜 함수).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const { pathToFileURL } = require('node:url');

const 코드 = path.resolve(__dirname, '../tools/수집서버');
const 부르기 = (상대) => import(pathToFileURL(path.join(코드, 상대)).href);
const 워크스페이스 = require('../docs/마케팅/온라인마케팅지도/engagement/company/collected.mjs');
const 그록 = require('../tools/lib/grok-contests.cjs');

function 뿌리만들기(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-collect-screen-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}
const 읽기 = (...p) => JSON.parse(fs.readFileSync(path.join(...p), 'utf8'));
const 있나 = (...p) => fs.existsSync(path.join(...p));
const iso = (ms) => new Date(ms).toISOString();
const 편지 = (뿌리, 줄, 이름, body) => { fs.mkdirSync(path.join(뿌리, 'inbox', 줄), { recursive: true }); fs.writeFileSync(path.join(뿌리, 'inbox', 줄, 이름), JSON.stringify(body)); };
const 원문 = (job, section, who, slot, cards, 덧 = {}) => ({
  schema: 'synk-collect-raw/v1', job, section, who, model: who === 'gpt' ? 'gpt-6.2-sol' : who, slot: iso(slot), startedAt: iso(slot + 60e3), finishedAt: iso(slot + 20 * 60e3),
  promptSha: null, status: 'ok', code: null, text: '공모전 두 건을 찾았다.', cards, redacted: 0, usage: null, ...덧,
});

const 공식A = 'https://gongmo.synk-qa.kr/notice/15';
const 공식B = 'https://short.synk-qa.kr/2026/challenge';
const 카드A = (덧 = {}) => ({
  title: '2026 AI 영상 공모전', url: null, officialUrl: 공식A, organizer: '가상문화재단', round: '2026', deadline: '2026-12-20', aiClause: 'allowed',
  summary: '생성형 AI 영상 공모. 문의 010-1234-5678', eligibility: '누구나', whyUs: 'AI 영상 실력을 보일 수 있다',
  facts: [{ name: '마감', value: '2026-12-20', sourceUrl: 공식A, quote: '접수 마감 2026년 12월 20일' }, { name: '공고번호', value: '제2026-15호', sourceUrl: null, quote: null }], ...덧,
});
const 카드B = { title: '청년 숏폼 챌린지', url: null, officialUrl: 공식B, organizer: '가상청년센터', round: '2026', deadline: '2026-12-28', aiClause: 'unconfirmed', summary: '1분 숏폼', eligibility: '개인', whyUs: '짧은 영상',
  facts: [{ name: '마감', value: '2026-12-28', sourceUrl: 공식B, quote: '접수 마감 2026년 12월 28일' }, { name: '응모 자격', value: '개인만', sourceUrl: 공식B, quote: '개인만 참여할 수 있습니다' }] };
const 공식C = 'https://city.synk-qa.kr/promo/2026';
// 카드C의 「응모 자격」 인용은 B 공고 쪽의 글이다(출처와 인용이 짝이 아닌 사실) — 근거 확인이 「인용 없음」으로 봐야 한다.
const 카드C = { title: '지역 홍보 영상 공모', url: null, officialUrl: 공식C, organizer: '가상시청', round: '2026', deadline: '2026-12-24', aiClause: 'allowed', summary: '도시 홍보', eligibility: '누구나', whyUs: '홍보 영상',
  facts: [{ name: '마감', value: '2026-12-24', sourceUrl: 공식C, quote: '접수 마감 2026년 12월 24일' }, { name: '응모 자격', value: '개인만', sourceUrl: 공식C, quote: '개인만 참여할 수 있습니다' }] };
const 소재 = { title: '몽골 학생이 묻는 한국 아르바이트 시간', url: 'https://social.synk-qa.kr/p/1', officialUrl: null, organizer: 'lab-mn', round: null, deadline: null, aiClause: null, summary: '시간제 취업 질문이 많다', eligibility: null, whyUs: '바로 답할 수 있다',
  facts: [{ name: '반응', value: '댓글 120', sourceUrl: 'https://social.synk-qa.kr/p/1', quote: '아르바이트 몇 시간까지 되나요' }] };
const 채움 = '이 공모전은 생성형 AI 도구로 만든 영상을 받습니다. 주제는 우리 동네의 하루이고 길이는 1분 안쪽입니다. 수상작은 누리집과 상영회에서 소개합니다. 심사는 주제 표현, 완성도, 창의성을 봅니다.';
// 가짜 읽기는 주소마다 그 공고의 글만 돌려준다(다른 공고 쪽의 인용으로 확인됨이 되지 않게). 모르는 주소는 열리지 않는다.
const 쪽 = (...글들) => `<html><body>${글들.map((x) => `<p>${x}</p>`).join('')}<p>${채움}</p><p>${채움}</p></body></html>`;
const 쪽들 = {
  [공식A]: 쪽('접수 마감 2026년 12월 20일'),
  [공식B]: 쪽('접수 마감 2026년 12월 28일', '개인만 참여할 수 있습니다'),
  [공식C]: 쪽('접수 마감 2026년 12월 24일'),
  'https://social.synk-qa.kr/p/1': 쪽('아르바이트 몇 시간까지 되나요'),
};
const 근거읽기 = async (url) => (Object.hasOwn(쪽들, url) ? { 됨: true, 끝주소: url, 글: 쪽들[url] } : { 됨: false, 까닭: '없는 쪽' });

const 묶음꼴키 = ['aiClause', 'deadline', 'eligibility', 'facts', 'id', 'officialUrl', 'organizer', 'round', 'summary', 'title', 'url', 'whyUs'];

test('선별 끝까지: 받은 편지함을 가려 보관하고, 두 AI가 찾은 같은 공고를 한 카드로 합쳐 근거를 확인한 뒤 눈가림 판정 묶음 · 판 · 내보내기를 만든다', async (t) => {
  const { 선별돌리기 } = await 부르기('lib/선별.mjs');
  const 판정 = await 부르기('lib/판정.mjs');
  const 뿌리 = 뿌리만들기(t);
  const T1 = Date.UTC(2026, 11, 3, 2, 40); // 12-03 11:40 KST
  const gpt칸 = Date.UTC(2026, 11, 3, 1, 30), grok칸 = Date.UTC(2026, 11, 2, 10, 30), 소재칸 = Date.UTC(2026, 11, 2, 21, 30);
  편지(뿌리, 'gpt', 'contest-gpt-20261203T1030-a1b2.json', 원문('contest-gpt', 'contest', 'gpt', gpt칸, [카드A(), 카드B], { text: '두 건. 담당 help@gongmo.synk-qa.kr' }));
  편지(뿌리, 'grok', 'contest-grok-20261202T1930-c3d4.json', 원문('contest-grok', 'contest', 'grok', grok칸, [카드A({ url: 'https://www.contestkorea.com/sub/view.php?str_no=202612030001' })]));
  편지(뿌리, 'grok', 'content-grok-0630-20261203T0630-e5f6.json', 원문('content-grok-0630', 'content', 'grok', 소재칸, [소재], { text: '소재 한 건' }));
  편지(뿌리, 'grok', 'broken-1.json', { schema: 'synk-collect-raw/v1', job: 'nope' });

  const r1 = await 선별돌리기({ 뿌리, 지금: () => T1, 설정: {}, 근거읽기 });
  assert.deepEqual([r1.받음, r1.새카드, r1.묶음.length], [4, 3, 2], '편지 넷(하나는 깨짐), 새 카드 셋(같은 공고 하나는 합침), 묶음 둘(공모 · 콘텐츠)');
  assert.deepEqual(fs.readdirSync(path.join(뿌리, 'inbox', 'gpt')).concat(fs.readdirSync(path.join(뿌리, 'inbox', 'grok'))), [], '다 읽은 편지는 지운다');

  // 원문 보관: raw/<한국 날짜>/<누가>/<일>-<HHMM>.json, 개인정보 꼴은 가린다
  const rawGpt = 읽기(뿌리, 'raw', '2026-12-03', 'gpt', 'contest-gpt-1030.json');
  assert.ok(있나(뿌리, 'raw', '2026-12-02', 'grok', 'contest-grok-1930.json'));
  assert.ok(있나(뿌리, 'raw', '2026-12-03', 'grok', 'content-grok-0630-0630.json'));
  assert.equal(rawGpt.text, '두 건. 담당 [가림]');
  assert.equal(rawGpt.cards[0].summary, '생성형 AI 영상 공모. 문의 [가림]');
  assert.equal(rawGpt.redacted, 2);
  assert.doesNotMatch(JSON.stringify(rawGpt), /010-1234-5678|help@/);

  // 맞추기: 같은 공식 주소 · 회차는 한 카드, 찾은 쪽은 둘
  const cards = 읽기(뿌리, 'cards', 'contest.json').cards;
  const A = Object.values(cards).find((c) => c.title === '2026 AI 영상 공모전');
  const B = Object.values(cards).find((c) => c.title === '청년 숏폼 챌린지');
  assert.equal(Object.keys(cards).length, 2);
  assert.deepEqual(A.foundBy, ['gpt', 'grok']);
  assert.deepEqual(A.facts.map((f) => [f.name, f.check]), [['마감', '확인됨'], ['공고번호', null]]);
  assert.deepEqual([A.screen.status, B.screen.status], ['pending', 'pending']);

  // 판정 묶음: 찾은 쪽(foundBy · 출처)을 싣지 않고, 근거는 확인됨 여부만
  const 묶음들 = 판정.기다리는묶음(뿌리);
  assert.equal(묶음들.length, 2);
  const 공모묶음 = 판정.묶음읽기(뿌리, 묶음들.find((b) => b.startsWith('contest-')));
  assert.deepEqual(공모묶음.cards.map((c) => c.title), ['2026 AI 영상 공모전', '청년 숏폼 챌린지']);
  for (const c of 공모묶음.cards) assert.deepEqual(Object.keys(c).sort(), 묶음꼴키);
  assert.doesNotMatch(JSON.stringify(공모묶음.cards), /foundBy|sources|"who"|"gpt"|"grok"/);
  assert.deepEqual(공모묶음.cards[0].facts[0], { name: '마감', value: '2026-12-20', sourceUrl: 공식A, confirmed: true, official: true, quote: '접수 마감 2026년 12월 20일' }, '마감 사실은 판정이 직접 읽도록 원문 인용을 싣는다');
  assert.ok(공모묶음.criteria.length > 0, '조건표를 함께 싣는다');
  assert.deepEqual(공모묶음.cases, []);

  // 판: 버전 2, 워크스페이스 줄 검사를 통과하고, 마감 가까운 판단 전 카드부터
  const 판1 = 읽기(뿌리, 'outbox', 'contest.json');
  assert.deepEqual(Object.keys(판1).sort(), ['contentHash', 'generatedAt', 'rows', 'version']);
  assert.equal(판1.version, 2);
  판1.rows.forEach((row, i) => 워크스페이스.collectedRow(row, i, { version: 2 }));
  assert.deepEqual(판1.rows.map((r) => r.title), ['2026 AI 영상 공모전', '청년 숏폼 챌린지']);
  assert.deepEqual(판1.rows[0].foundBy, ['GPT', '그록']);
  assert.deepEqual(판1.rows[0].group, { count: 1, others: [{ url: 'https://www.contestkorea.com/sub/view.php?str_no=202612030001', source: 'contestkorea.com' }] });
  assert.deepEqual(판1.rows[0].facts.find((f) => f.label === '마감'), { label: '마감', value: '2026-12-20', source: 공식A, check: '확인됨' });
  assert.equal(판1.rows[0].take.gain, 'AI 영상 실력을 보일 수 있다');
  assert.equal(읽기(뿌리, 'outbox', 'content.json').version, 2);
  assert.deepEqual([r1.판.info, r1.판.benchmark, 있나(뿌리, 'outbox', 'info.json'), 있나(뿌리, 'outbox', 'benchmark.json')], ['none', 'none', false, false],
    '카드를 한 번도 받지 않은 칸은 판을 쓰지 않는다(빈 판으로 워크스페이스 판을 덮지 않게)');

  // 내보내기: 공모는 grok-contests 보고서 꼴(가져오기를 그대로 통과), 콘텐츠는 서버_ 이름의 md
  const 보고 = 읽기(뿌리, 'exports', 'contest', 'report-20261203-1030-server-sol.json');
  assert.ok(있나(뿌리, 'exports', 'contest', 'report-20261202-1930-server-grok.json'));
  assert.equal(보고.finder, 'sol');
  const 지도 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-collect-map-'));
  t.after(() => fs.rmSync(지도, { recursive: true, force: true }));
  const 가져옴 = await 그록.가져오기(지도, 보고, 근거읽기);
  assert.equal(가져옴.already, false);
  assert.deepEqual(가져옴.items.map((x) => x.title), ['2026 AI 영상 공모전', '청년 숏폼 챌린지']);
  const md = fs.readFileSync(path.join(뿌리, 'exports', 'content', '2026-12-03', '서버_content-grok-0630-0630.md'), 'utf8');
  assert.match(md, /^# 서버 수집 content-grok-0630 2026-12-03 06:30/);
  assert.match(md, /반응: 댓글 120 — https:\/\/social\.synk-qa\.kr\/p\/1 「아르바이트 몇 시간까지 되나요」/);

  const 선별 = 읽기(뿌리, 'state', 'screen.json');
  assert.equal(선별.pendingJudge, 3);
  assert.deepEqual(선별.runs.map((x) => [x.job, x.newCards]), [['contest-gpt', 2], ['content-grok-0630', 1], ['contest-grok', 0]], '줄 차례(gpt → grok), 줄 안에서는 파일 이름 차례');
  assert.equal(선별.alerts[0].code, 'INBOX_BAD', '깨진 편지는 알림 하나를 남기고 건너뛴다');
  assert.deepEqual(읽기(뿌리, 'raw', '2026-12-03', 'bad', 'grok', 'broken-1.json'), { schema: 'synk-collect-raw/v1', job: 'nope' }, '깨진 편지는 지우기 전에 raw/<날짜>/bad/<줄>/에 옮겨 둔다');
  assert.match(선별.alerts[0].detail, /raw\/2026-12-03\/bad\/grok\/broken-1\.json/);

  // 2바퀴: 판정 답(A 통과 · B 걸러짐)을 받는다
  const T2 = T1 + 20 * 60e3;
  편지(뿌리, 'gpt', `judge-${공모묶음.batchId}-0a0b.json`, {
    schema: 판정.답꼴, batchId: 공모묶음.batchId, section: 'contest', status: 'ok', code: null, model: 'gpt-6.2-sol', account: 'bake1', finishedAt: iso(T2 - 60e3),
    results: [{ id: A.id, verdict: 'pass', reason: '조건에 맞아요. 담당 help@gongmo.synk-qa.kr' }, { id: B.id, verdict: 'filtered', reason: '팀으로는 낼 수 없어요.' }, { id: 'contest:없는카드', verdict: 'pass', reason: 'x' }],
  });
  const r2 = await 선별돌리기({ 뿌리, 지금: () => T2, 설정: {}, 근거읽기 });
  assert.deepEqual(r2.묶음, [], '판정한 카드는 같은 내용이면 다시 묶지 않는다');
  assert.equal(r2.판.contest, 2);
  assert.deepEqual([r2.판.content, r2.판.info], ['same', 'none']);
  assert.deepEqual(판정.기다리는묶음(뿌리).map((b) => b.split('-')[0]), ['content'], '답을 받은 묶음은 지운다');
  const 판2 = 읽기(뿌리, 'outbox', 'contest.json');
  assert.deepEqual(판2.rows.map((r) => [r.title, r.screen.status, r.screen.by, r.screen.reason]),
    [['2026 AI 영상 공모전', 'pass', 'GPT', '조건에 맞아요. 담당 [가림]'], ['청년 숏폼 챌린지', 'filtered', 'GPT', '팀으로는 낼 수 없어요.']], '판정 까닭의 메일 꼴도 가린다');
  assert.doesNotMatch(fs.readFileSync(path.join(뿌리, 'cards', 'contest.json'), 'utf8'), /help@/);

  // 3바퀴: 사람이 걸러진 B를 「써 볼 것」으로 살린다 → 잘못 거른 예로 쌓이고 다음 판정 묶음에 실린다
  const T3 = T2 + 60 * 60e3;
  fs.writeFileSync(path.join(뿌리, 'state', 'decisions-contest.json'), JSON.stringify({ version: 1, section: 'contest', receivedAt: iso(T3 - 60e3), decisions: [{ id: B.id, status: '써 볼 것', note: '팀 말고 개인으로 내면 돼요', decidedAt: iso(T3 - 120e3) }] }));
  편지(뿌리, 'docs', 'contest-gemini-20261203T0900-1a2b.json', 원문('contest-gemini', 'contest', 'gemini', Date.UTC(2026, 11, 3, 0, 0), [카드C], { model: 'gemini' }));
  const r3 = await 선별돌리기({ 뿌리, 지금: () => T3, 설정: {}, 근거읽기 });
  const 살린B = 읽기(뿌리, 'cards', 'contest.json').cards[B.id];
  assert.deepEqual([살린B.screen.status, 살린B.screen.by, 살린B.decision.status], ['pass', '사람', '써 볼 것']);
  const C = Object.values(읽기(뿌리, 'cards', 'contest.json').cards).find((c) => c.title === '지역 홍보 영상 공모');
  assert.deepEqual(C.facts.map((f) => [f.name, f.check]), [['마감', '확인됨'], ['응모 자격', '인용 없음']], '다른 공고 쪽에 있는 인용은 그 출처에서 확인하지 못한다');
  const 예 = fs.readFileSync(path.join(뿌리, 'cases', 'contest.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  assert.deepEqual(예.map((x) => [x.id, x.reason, x.by, x.status, x.note]), [[B.id, '팀으로는 낼 수 없어요.', 'GPT', '써 볼 것', '팀 말고 개인으로 내면 돼요']]);
  assert.equal(r3.묶음.length, 1);
  const 새묶음 = 판정.묶음읽기(뿌리, r3.묶음[0]);
  assert.deepEqual(새묶음.cards.map((c) => c.title), ['지역 홍보 영상 공모'], '판정한 A와 사람이 고른 B는 다시 묶지 않는다');
  assert.deepEqual(새묶음.cases, [{ title: '청년 숏폼 챌린지', reason: '팀으로는 낼 수 없어요.', status: '써 볼 것', note: '팀 말고 개인으로 내면 돼요' }]);
  assert.match(판정.판정프롬프트(새묶음), /청년 숏폼 챌린지: 걸렀던 까닭 「팀으로는 낼 수 없어요\.」 → 사람이 「써 볼 것」로 살림\(메모: 팀 말고 개인으로 내면 돼요\)/);
  assert.ok(새묶음.live.some((c) => c.title === '2026 AI 영상 공모전'), '살아 있는 카드를 같은 공고 판단용으로 싣는다');
  const 판3 = 읽기(뿌리, 'outbox', 'contest.json');
  assert.deepEqual(판3.rows.map((r) => r.title), ['2026 AI 영상 공모전', '지역 홍보 영상 공모', '청년 숏폼 챌린지'], '판단 전(마감 순) → 사람이 판단한 카드');
  assert.ok(있나(뿌리, 'exports', 'contest', 'report-20261203-0900-server-gemini.json'));

  // 같은 판단으로 다시 돌아도 사례를 두 번 쌓지 않고 판도 그대로다
  const r4 = await 선별돌리기({ 뿌리, 지금: () => T3 + 60e3, 설정: {}, 근거읽기 });
  assert.equal(r4.판.contest, 'same');
  assert.equal(fs.readFileSync(path.join(뿌리, 'cases', 'contest.jsonl'), 'utf8').trim().split('\n').length, 1);
});

const 판정답 = (판정, batchId, results, 덧 = {}) => ({
  schema: 판정.답꼴, batchId, section: 'contest', status: 'ok', code: null, model: 'gpt-6.2-sol', account: 'bake1', finishedAt: '2026-12-03T02:00:00.000Z', results, ...덧,
});

test('판정 답의 batchId는 묶음 id 꼴만 받는다: 경로 글자가 든 id로 묶음 폴더 밖의 카드 파일을 지우지 않는다', async (t) => {
  const { 선별돌리기 } = await 부르기('lib/선별.mjs');
  const 판정 = await 부르기('lib/판정.mjs');
  const 뿌리 = 뿌리만들기(t);
  const T1 = Date.UTC(2026, 11, 3, 2, 40);
  편지(뿌리, 'gpt', 'contest-gpt-20261203T1030-a1b2.json', 원문('contest-gpt', 'contest', 'gpt', Date.UTC(2026, 11, 3, 1, 30), [카드A()]));
  const r1 = await 선별돌리기({ 뿌리, 지금: () => T1, 설정: {}, 근거읽기 });
  assert.equal(판정.묶음id인가(r1.묶음[0]), true);
  for (const [i, batchId] of ['../../cards/contest', '..\\..\\cards\\contest', `${r1.묶음[0]}/../../../cards/contest`].entries()) {
    assert.equal(판정.묶음id인가(batchId), false, batchId);
    assert.throws(() => 판정.묶음읽기(뿌리, batchId), /판정 묶음 꼴이 틀렸다/);
    편지(뿌리, 'gpt', `judge-evil-${i}.json`, 판정답(판정, batchId, [], { status: 'failed', code: 'CLI_FAILED' }));
  }
  await 선별돌리기({ 뿌리, 지금: () => T1 + 60e3, 설정: {}, 근거읽기 });
  assert.ok(있나(뿌리, 'cards', 'contest.json'), '카드 파일이 남는다');
  assert.equal(Object.keys(읽기(뿌리, 'cards', 'contest.json').cards).length, 1);
  assert.deepEqual(판정.기다리는묶음(뿌리), r1.묶음, '진짜 묶음도 그대로 답을 기다린다');
  assert.deepEqual(fs.readdirSync(path.join(뿌리, 'inbox', 'gpt')), [], '꼴이 틀린 답 편지는 읽고 지운다');
});

test('판정 답은 묶음을 보낸 때와 카드 내용이 같을 때만 받는다: 그사이 마감이 바뀐 카드는 옛 답을 버리고 지금 내용으로 다시 묶는다', async (t) => {
  const { 선별돌리기 } = await 부르기('lib/선별.mjs');
  const 판정 = await 부르기('lib/판정.mjs');
  const 뿌리 = 뿌리만들기(t);
  const T1 = Date.UTC(2026, 11, 3, 2, 40);
  const 마감10 = 카드A({ deadline: '2026-12-10', facts: [{ name: '마감', value: '2026-12-10', sourceUrl: 공식A, quote: '접수 마감 2026년 12월 10일' }] });
  편지(뿌리, 'gpt', 'contest-gpt-20261203T1030-a1b2.json', 원문('contest-gpt', 'contest', 'gpt', Date.UTC(2026, 11, 3, 1, 30), [마감10]));
  const r1 = await 선별돌리기({ 뿌리, 지금: () => T1, 설정: {}, 근거읽기 });
  const [X] = r1.묶음;
  const [id] = Object.keys(읽기(뿌리, 'cards', 'contest.json').cards);
  const 보낸해시 = 읽기(뿌리, 'cards', 'contest.json').cards[id].contentSha;
  assert.deepEqual(판정.묶음읽기(뿌리, X).contentSha, { [id]: 보낸해시 }, '묶음에 보낸 때의 내용 해시를 싣는다');
  // 답이 오기 전에 같은 공고가 마감 12월 20일로 다시 들어온다(묶인 카드는 다시 묶지 않는다)
  편지(뿌리, 'grok', 'contest-grok-20261203T1130-c3d4.json', 원문('contest-grok', 'contest', 'grok', Date.UTC(2026, 11, 3, 2, 30), [카드A()]));
  const r2 = await 선별돌리기({ 뿌리, 지금: () => T1 + 10 * 60e3, 설정: {}, 근거읽기 });
  assert.deepEqual(r2.묶음, []);
  assert.notEqual(읽기(뿌리, 'cards', 'contest.json').cards[id].contentSha, 보낸해시);
  // 12월 10일 내용으로 매긴 「걸러짐」 답이 온다
  편지(뿌리, 'gpt', `judge-${X}-0a0b.json`, 판정답(판정, X, [{ id, verdict: 'filtered', reason: '마감이 너무 가까워요.' }]));
  const r3 = await 선별돌리기({ 뿌리, 지금: () => T1 + 20 * 60e3, 설정: {}, 근거읽기 });
  const 카드 = 읽기(뿌리, 'cards', 'contest.json').cards[id];
  assert.deepEqual([카드.screen.status, 카드.judgedSha === 카드.contentSha], ['pending', false], '옛 내용으로 매긴 답으로 거르지 않는다');
  assert.equal(r3.묶음.length, 1, '지금 내용으로 다시 묶는다');
  assert.equal(판정.묶음읽기(뿌리, r3.묶음[0]).cards[0].deadline, '2026-12-20');
  assert.deepEqual(판정.기다리는묶음(뿌리), r3.묶음, '답을 받은 옛 묶음은 지운다');
});

test('합친 카드의 사람 판단이 워크스페이스에 사라진 카드의 줄 id로 저장돼 있으면 판이 그 id로 줄을 내 화면에서 판단이 사라지지 않는다', async (t) => {
  const { 선별돌리기 } = await 부르기('lib/선별.mjs');
  const 뿌리 = 뿌리만들기(t);
  let 시각 = Date.UTC(2026, 11, 3, 2, 40);
  const 토큰 = crypto.randomBytes(32).toString('base64url');
  const 문서 = new Map();
  const store = {
    get: (k, id) => 문서.get(k)?.get(id), all: (k) => [...(문서.get(k)?.values() || [])],
    put(k, id, v) { if (!문서.has(k)) 문서.set(k, new Map()); 문서.get(k).set(id, v); }, remove: (k, id) => 문서.get(k)?.delete(id), transaction: (fn) => fn(),
  };
  const service = 워크스페이스.createCollectedService({ store, clock: () => 시각, sessionAlive: () => true, push: { tokenSha256: crypto.createHash('sha256').update(토큰).digest('hex'), sections: 'contest,content,info,benchmark' } });
  const 유호 = { id: 'yuho', role: 'admin' }, 세션 = { session: 'sess-yuho', expiresAt: '2026-12-31T00:00:00.000Z' };
  const 돌리기 = () => 선별돌리기({ 뿌리, 지금: () => 시각, 설정: {}, 근거읽기 });
  // 수집 서버 올리기처럼: 판을 올리고, 돌려받은 판단을 사본(state/decisions-contest.json)으로 둔다
  const 올리기 = () => {
    const 판 = 읽기(뿌리, 'outbox', 'contest.json');
    const 답 = service.pushBoard(토큰, 'contest', { version: 2, generatedAt: 판.generatedAt, rows: 판.rows });
    assert.equal(답.stored, true);
    fs.writeFileSync(path.join(뿌리, 'state', 'decisions-contest.json'), JSON.stringify({ version: 1, section: 'contest', receivedAt: iso(시각), decisions: 답.decisions }));
  };
  const 화면 = () => service.view(유호, 'contest', 세션).rows.map((r) => [r.id, r.title, r.decision?.status ?? null]);

  편지(뿌리, 'gpt', 'contest-gpt-20261203T1030-a1b2.json', 원문('contest-gpt', 'contest', 'gpt', Date.UTC(2026, 11, 3, 1, 30), [카드A()]));
  await 돌리기();
  시각 += 10 * 60e3;
  // 다른 주최 이름 · 다른 주소로 적힌 같은 공모(제목이 맞는다) — 들어올 때는 따로 남고, 두 주소를 잇는 카드가 오면 합친다
  편지(뿌리, 'grok', 'contest-grok-20261203T1130-c3d4.json', 원문('contest-grok', 'contest', 'grok', Date.UTC(2026, 11, 3, 2, 30), [{ ...카드B, title: 'AI 영상 공모전' }]));
  await 돌리기();
  올리기();
  const 첫카드 = Object.values(읽기(뿌리, 'cards', 'contest.json').cards);
  const A = 첫카드.find((c) => c.title === '2026 AI 영상 공모전'), B = 첫카드.find((c) => c.title === 'AI 영상 공모전');
  // 사람이 B에 「안 씀」을 남긴다 — 수집 서버의 판단 사본은 아직 모른다
  시각 += 60e3;
  service.decide(유호, 'contest', { id: B.id, status: '안 씀', note: '자격이 안 돼요' }, 세션);
  // 다음 선별이 A와 B를 잇는 카드(공식 주소 A, 찾은 주소 B)를 받아 B를 먼저 본 A로 합친다
  시각 += 60e3;
  편지(뿌리, 'gpt', 'contest-gpt-20261203T1430-e5f6.json', 원문('contest-gpt', 'contest', 'gpt', Date.UTC(2026, 11, 3, 5, 30), [카드A({ url: 공식B })]));
  await 돌리기();
  assert.deepEqual(Object.keys(읽기(뿌리, 'cards', 'contest.json').cards), [A.id], 'B는 A로 합쳐졌다');
  올리기();
  // 다음 선별은 별칭을 따라 판단을 A에 붙이고, 판은 워크스페이스가 그 판단을 저장한 줄 id(B)로 A를 낸다
  시각 += 5 * 60e3;
  const r = await 돌리기();
  assert.equal(r.판.contest, 1);
  assert.deepEqual(읽기(뿌리, 'outbox', 'contest.json').rows.map((x) => [x.id, x.title]), [[B.id, '2026 AI 영상 공모전']]);
  올리기();
  assert.deepEqual(화면(), [[B.id, '2026 AI 영상 공모전', '안 씀']], '화면에서 「안 씀」이 사라지지 않는다');
});

test('카드를 한 번도 받지 않은 칸(새 노드 · 카드 파일을 잃은 복구)은 판을 쓰지 않아 빈 판으로 워크스페이스 판을 덮지 않고, 카드를 받은 적 있는 칸은 비어도 판을 쓴다', async (t) => {
  const { 선별돌리기 } = await 부르기('lib/선별.mjs');
  const 뿌리 = 뿌리만들기(t);
  const T1 = Date.UTC(2026, 11, 3, 2, 40);
  const r1 = await 선별돌리기({ 뿌리, 지금: () => T1, 설정: {}, 근거읽기 });
  assert.deepEqual(r1.판, { contest: 'none', content: 'none', info: 'none', benchmark: 'none', lecturer: 'none' });
  assert.deepEqual(fs.readdirSync(path.join(뿌리, 'outbox')), [], '올리기가 보낼 판이 없다');
  // 앞 판에서 쓰던 카드 파일(firstCardAt 없음)은 카드가 있으면 받은 칸으로 본다
  const 옛카드 = { id: 'contest:aaaaaaaaaaaaaaaaaaaaaaaa', section: 'contest', title: '옛 공모', url: null, officialUrl: 공식A, organizer: '가상재단', round: '2026', summary: null, facts: [], deadline: '2026-12-20',
    eligibility: null, aiClause: 'allowed', whyUs: null, foundBy: ['gpt'], sources: [], firstSeenAt: '2026-12-01T00:00:00.000Z', lastSeenAt: '2026-12-02T00:00:00.000Z', changedAt: '2026-12-01T00:00:00.000Z',
    contentSha: 'x', screen: { status: 'pass', reason: '조건에 맞아요.', by: 'GPT', at: '2026-12-02T00:00:00.000Z' }, judgedSha: 'x', batch: null, decision: null, labels: [], seen: 1 };
  fs.writeFileSync(path.join(뿌리, 'cards', 'contest.json'), JSON.stringify({ version: 1, section: 'contest', updatedAt: '2026-12-02T00:00:00.000Z', cards: { [옛카드.id]: 옛카드 } }));
  // 카드를 받은 적 있는 칸이 비었으면(120일 정리 뒤) 빈 판을 쓴다
  fs.writeFileSync(path.join(뿌리, 'cards', 'info.json'), JSON.stringify({ version: 1, section: 'info', updatedAt: '2026-08-01T00:00:00.000Z', firstCardAt: '2026-08-01T00:00:00.000Z', cards: {} }));
  const r2 = await 선별돌리기({ 뿌리, 지금: () => T1 + 60e3, 설정: {}, 근거읽기 });
  assert.deepEqual(r2.판, { contest: 1, content: 'none', info: 0, benchmark: 'none', lecturer: 'none' });
  assert.equal(읽기(뿌리, 'cards', 'contest.json').firstCardAt, '2026-12-02T00:00:00.000Z');
  assert.deepEqual(읽기(뿌리, 'outbox', 'info.json').rows, []);
  // 처음 카드를 받으면 그때부터 판을 쓴다
  편지(뿌리, 'grok', 'content-grok-0630-20261203T0630-e5f6.json', 원문('content-grok-0630', 'content', 'grok', Date.UTC(2026, 11, 2, 21, 30), [소재], { text: '소재 한 건' }));
  const r3 = await 선별돌리기({ 뿌리, 지금: () => T1 + 120e3, 설정: {}, 근거읽기 });
  assert.equal(r3.판.content, 1);
  assert.equal(읽기(뿌리, 'cards', 'content.json').firstCardAt, iso(T1 + 120e3));
});

test('편지함 원본은 판과 내보내기를 끝낸 뒤에 지운다: 판 쓰기가 실패하면 편지가 남아 다음 바퀴가 내보내고, 내보내기만 실패하면 편지를 남겨 내보내기만 다시 한다(세 번째 실패에서 그만둔다)', async (t) => {
  const { 선별돌리기 } = await 부르기('lib/선별.mjs');
  const T1 = Date.UTC(2026, 11, 3, 2, 40);
  const 편지들 = (뿌리) => fs.readdirSync(path.join(뿌리, 'inbox', 'gpt'));
  // 판 자리를 폴더가 막아 판 쓰기가 실패한다
  const 뿌리 = 뿌리만들기(t);
  편지(뿌리, 'gpt', 'contest-gpt-20261203T1030-a1b2.json', 원문('contest-gpt', 'contest', 'gpt', Date.UTC(2026, 11, 3, 1, 30), [카드A()]));
  fs.mkdirSync(path.join(뿌리, 'outbox', 'contest.json'), { recursive: true });
  await assert.rejects(선별돌리기({ 뿌리, 지금: () => T1, 설정: {}, 근거읽기 }));
  assert.deepEqual(편지들(뿌리), ['contest-gpt-20261203T1030-a1b2.json'], '판을 쓰지 못했으면 편지를 지우지 않는다');
  fs.rmSync(path.join(뿌리, 'outbox', 'contest.json'), { recursive: true });
  const r2 = await 선별돌리기({ 뿌리, 지금: () => T1 + 60e3, 설정: {}, 근거읽기 });
  assert.equal(r2.판.contest, 1);
  assert.ok(있나(뿌리, 'exports', 'contest', 'report-20261203-1030-server-sol.json'), '다음 바퀴가 내보낸다');
  assert.deepEqual(편지들(뿌리), []);

  // 공모 내보내기 자리를 파일이 막아 내보내기만 실패한다
  const 뿌리2 = 뿌리만들기(t);
  const 칸2 = Date.UTC(2026, 11, 3, 5, 30);
  편지(뿌리2, 'gpt', 'contest-gpt-20261203T1430-c3d4.json', 원문('contest-gpt', 'contest', 'gpt', 칸2, [카드B]));
  fs.mkdirSync(path.join(뿌리2, 'exports'), { recursive: true });
  fs.writeFileSync(path.join(뿌리2, 'exports', 'contest'), '막음');
  const r3 = await 선별돌리기({ 뿌리: 뿌리2, 지금: () => T1, 설정: {}, 근거읽기 });
  assert.equal(r3.새카드, 1);
  assert.deepEqual(편지들(뿌리2), ['contest-gpt-20261203T1430-c3d4.json'], '내보내지 못한 편지는 남긴다');
  assert.ok(읽기(뿌리2, 'state', 'screen.json').alerts.some((a) => a.code === 'EXPORT_FAILED' && a.detail.includes('다음 바퀴에 다시 한다')));
  fs.rmSync(path.join(뿌리2, 'exports', 'contest'));
  const r4 = await 선별돌리기({ 뿌리: 뿌리2, 지금: () => T1 + 60e3, 설정: {}, 근거읽기 });
  assert.equal(r4.새카드, 0);
  assert.ok(있나(뿌리2, 'exports', 'contest', 'report-20261203-1430-server-sol.json'), '내보내기만 다시 한다');
  assert.deepEqual(편지들(뿌리2), []);
  const 선별 = 읽기(뿌리2, 'state', 'screen.json');
  assert.equal(선별.runs.filter((x) => x.slot === iso(칸2)).length, 1, '보관 · 맞추기는 한 번만 했다');
  assert.equal(fs.readdirSync(path.join(뿌리2, 'raw', '2026-12-03', 'gpt')).length, 1);
  assert.deepEqual(선별.exportRetry, {});

  // 세 번 이어 실패하면 그만두고 편지를 지운다
  const 뿌리3 = 뿌리만들기(t);
  편지(뿌리3, 'gpt', 'contest-gpt-20261203T1430-c3d4.json', 원문('contest-gpt', 'contest', 'gpt', 칸2, [카드B]));
  fs.mkdirSync(path.join(뿌리3, 'exports'), { recursive: true });
  fs.writeFileSync(path.join(뿌리3, 'exports', 'contest'), '막음');
  const 남은편지 = 'contest-gpt-20261203T1430-c3d4.json';
  for (let i = 0; i < 3; i += 1) {
    await 선별돌리기({ 뿌리: 뿌리3, 지금: () => T1 + i * 60e3, 설정: {}, 근거읽기 });
    const 상태 = 읽기(뿌리3, 'state', 'screen.json');
    const 실패알림 = 상태.alerts.filter((a) => a.code === 'EXPORT_FAILED');
    if (i < 2) {
      // 첫째 · 둘째 실패 바로 뒤: 편지가 남고, 다시 할 차례가 적히고, 그만둔다는 알림은 아직 없다
      assert.deepEqual(편지들(뿌리3), [남은편지], `${i + 1}번째 실패 뒤에는 편지를 남긴다`);
      assert.equal(상태.exportRetry[`gpt/${남은편지}`], i + 1);
      assert.ok(실패알림.some((a) => a.detail.includes('다음 바퀴에 다시 한다')));
      assert.equal(실패알림.some((a) => a.detail.includes('세 번 실패해 그만둔다')), false, `${i + 1}번째 실패 뒤에는 그만두지 않는다`);
    } else {
      // 셋째 실패: 지우기와 그만둔다는 알림이 함께 일어난다
      assert.deepEqual(편지들(뿌리3), []);
      assert.ok(실패알림.some((a) => a.detail.includes('세 번 실패해 그만둔다')));
      assert.deepEqual(상태.exportRetry, {});
    }
  }
});

test('편지함: 읽지 못한 편지(권한 등)는 지우지 않고 남겨 다음 바퀴에 다시 읽고, 읽었지만 꼴이 틀린 편지는 가려서 raw/<날짜>/bad/<줄>/에 옮긴 뒤 지운다', async (t) => {
  const { 선별돌리기 } = await 부르기('lib/선별.mjs');
  const 뿌리 = 뿌리만들기(t);
  const T1 = Date.UTC(2026, 11, 3, 2, 40);
  const 이름 = 'contest-gpt-20261203T1030-a1b2.json';
  편지(뿌리, 'gpt', 이름, 원문('contest-gpt', 'contest', 'gpt', Date.UTC(2026, 11, 3, 1, 30), [카드A()]));
  fs.mkdirSync(path.join(뿌리, 'inbox', 'grok'), { recursive: true });
  fs.writeFileSync(path.join(뿌리, 'inbox', 'grok', 'half-1.json'), '{"schema":"synk-collect-raw/v1","job":"contest-grok","text":"연락 010-1234-5678, hong@example.com');
  // 선별 사용자가 이 편지만 읽을 권한이 없다(지울 권한은 있다)
  const 막을곳 = path.resolve(뿌리, 'inbox', 'gpt', 이름);
  const 원래 = fs.readFileSync;
  fs.readFileSync = function (p, ...rest) {
    if (typeof p === 'string' && path.resolve(p) === 막을곳) { const e = new Error('permission denied'); e.code = 'EACCES'; throw e; }
    return 원래.call(this, p, ...rest);
  };
  let r1;
  try { r1 = await 선별돌리기({ 뿌리, 지금: () => T1, 설정: {}, 근거읽기 }); } finally { fs.readFileSync = 원래; }
  assert.deepEqual(fs.readdirSync(path.join(뿌리, 'inbox', 'gpt')), [이름], '읽지 못한 편지는 지우지 않는다');
  assert.equal(r1.새카드, 0);
  const 상태 = 읽기(뿌리, 'state', 'screen.json');
  assert.ok(상태.alerts.some((a) => a.code === 'INBOX_UNREADABLE' && a.detail.includes(`gpt/${이름}`) && a.detail.includes('EACCES')));
  assert.equal(상태.processed.includes(`gpt/${이름}`), false);
  assert.equal(있나(뿌리, 'raw', '2026-12-03', 'bad', 'gpt', 이름), false, '읽지 못한 편지는 꼴이 틀린 것으로 치지 않는다');
  // 꼴이 틀린 편지는 가려서 옮겨 둔 뒤에 지운다
  assert.deepEqual(fs.readdirSync(path.join(뿌리, 'inbox', 'grok')), []);
  const 옮김 = fs.readFileSync(path.join(뿌리, 'raw', '2026-12-03', 'bad', 'grok', 'half-1.json'), 'utf8');
  assert.match(옮김, /"job":"contest-grok"/);
  assert.doesNotMatch(옮김, /010-1234-5678|hong@example\.com/);
  assert.ok(상태.alerts.some((a) => a.code === 'INBOX_BAD' && a.detail.includes('raw/2026-12-03/bad/grok/half-1.json')));
  // 다음 바퀴에 읽히면 평소대로 보관 · 맞추기 · 내보내기를 한다
  const r2 = await 선별돌리기({ 뿌리, 지금: () => T1 + 60e3, 설정: {}, 근거읽기 });
  assert.equal(r2.새카드, 1);
  assert.deepEqual(fs.readdirSync(path.join(뿌리, 'inbox', 'gpt')), []);
  assert.ok(있나(뿌리, 'exports', 'contest', 'report-20261203-1030-server-sol.json'));
});

test('사람 판단 메모의 개인정보 꼴은 카드 · 잘못 거른 예(cases) · 판정 묶음에 가려서 남기고, 앞 판이 가리지 않고 쌓은 사례도 묶음에 싣기 전에 가린다', async (t) => {
  const { 선별돌리기 } = await 부르기('lib/선별.mjs');
  const 판정 = await 부르기('lib/판정.mjs');
  const 뿌리 = 뿌리만들기(t);
  const T1 = Date.UTC(2026, 11, 3, 2, 40);
  편지(뿌리, 'gpt', 'contest-gpt-20261203T1030-a1b2.json', 원문('contest-gpt', 'contest', 'gpt', Date.UTC(2026, 11, 3, 1, 30), [카드A()]));
  const r1 = await 선별돌리기({ 뿌리, 지금: () => T1, 설정: {}, 근거읽기 });
  const [id] = Object.keys(읽기(뿌리, 'cards', 'contest.json').cards);
  편지(뿌리, 'gpt', 'judge-contest-0a0b.json', 판정답(판정, r1.묶음[0], [{ id, verdict: 'filtered', reason: '조건 밖이에요.' }]));
  await 선별돌리기({ 뿌리, 지금: () => T1 + 10 * 60e3, 설정: {}, 근거읽기 });
  assert.equal(읽기(뿌리, 'cards', 'contest.json').cards[id].screen.status, 'filtered');
  // 앞 판이 가리지 않고 쌓은 사례 한 줄
  fs.mkdirSync(path.join(뿌리, 'cases'), { recursive: true });
  fs.writeFileSync(path.join(뿌리, 'cases', 'contest.jsonl'), JSON.stringify({ at: iso(T1), section: 'contest', id: 'contest:old', title: '옛 공모', reason: '옛 까닭', by: 'GPT', status: '보류', note: '담당 kim@example.com, 010-9999-8888', decidedAt: iso(T1) }) + '\n');
  // 사람이 걸러진 카드를 연락처가 든 메모와 함께 살린다
  fs.writeFileSync(path.join(뿌리, 'state', 'decisions-contest.json'), JSON.stringify({ version: 1, section: 'contest', receivedAt: iso(T1 + 20 * 60e3),
    decisions: [{ id, status: '써 볼 것', note: '연락은 hong@example.com 또는 010-2222-3333으로 해 주세요', decidedAt: iso(T1 + 15 * 60e3) }] }));
  편지(뿌리, 'docs', 'contest-gemini-20261203T0900-1a2b.json', 원문('contest-gemini', 'contest', 'gemini', Date.UTC(2026, 11, 3, 0, 0), [카드C], { model: 'gemini' }));
  const r3 = await 선별돌리기({ 뿌리, 지금: () => T1 + 30 * 60e3, 설정: {}, 근거읽기 });
  const 가린메모 = '연락은 [가림] 또는 [가림]으로 해 주세요';
  assert.equal(읽기(뿌리, 'cards', 'contest.json').cards[id].decision.note, 가린메모);
  const 사례 = fs.readFileSync(path.join(뿌리, 'cases', 'contest.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  assert.deepEqual(사례.map((x) => x.id), ['contest:old', id]);
  assert.equal(사례[1].note, 가린메모, '새 사례는 가려서 쌓는다');
  assert.equal(r3.묶음.length, 1);
  const 묶음 = 판정.묶음읽기(뿌리, r3.묶음[0]);
  assert.deepEqual(묶음.cases.map((x) => x.note), ['담당 [가림], [가림]', 가린메모], '앞 판의 사례도 묶음에 싣기 전에 가린다');
  assert.doesNotMatch(JSON.stringify(묶음), /hong@|kim@|010-2222|010-9999/);
  assert.doesNotMatch(fs.readFileSync(path.join(뿌리, 'cards', 'contest.json'), 'utf8'), /hong@|010-2222/);
});

test('잘못 거른 예(cases) 파일의 마지막 줄이 쓰다 끊겨 반만 남았으면, 다음 살림은 그 꼬리를 버리고 온전한 줄과 새 사례를 담은 파일로 통째로 갈아 끼운다', async (t) => {
  const { 선별돌리기 } = await 부르기('lib/선별.mjs');
  const 판정 = await 부르기('lib/판정.mjs');
  const 뿌리 = 뿌리만들기(t);
  const T1 = Date.UTC(2026, 11, 3, 2, 40);
  편지(뿌리, 'gpt', 'contest-gpt-20261203T1030-a1b2.json', 원문('contest-gpt', 'contest', 'gpt', Date.UTC(2026, 11, 3, 1, 30), [카드A()]));
  const r1 = await 선별돌리기({ 뿌리, 지금: () => T1, 설정: {}, 근거읽기 });
  const [id] = Object.keys(읽기(뿌리, 'cards', 'contest.json').cards);
  편지(뿌리, 'gpt', 'judge-contest-0a0b.json', 판정답(판정, r1.묶음[0], [{ id, verdict: 'filtered', reason: '조건 밖이에요.' }]));
  await 선별돌리기({ 뿌리, 지금: () => T1 + 10 * 60e3, 설정: {}, 근거읽기 });
  assert.equal(읽기(뿌리, 'cards', 'contest.json').cards[id].screen.status, 'filtered');
  // 앞 바퀴가 디스크가 차서 사례 한 줄을 반만 쓰고 멈췄다(줄바꿈 없이 끝난 읽히지 않는 꼬리)
  const 옛줄 = JSON.stringify({ at: iso(T1), section: 'contest', id: 'contest:old', title: '옛 공모', reason: '옛 까닭', by: 'GPT', status: '보류', note: null, decidedAt: iso(T1) });
  const 반쪽 = JSON.stringify({ at: iso(T1), section: 'contest', id: 'contest:half', title: '끊긴 공모', reason: '끊긴 까닭', by: 'GPT', status: '써 볼 것', note: null, decidedAt: iso(T1) }).slice(0, 40);
  fs.mkdirSync(path.join(뿌리, 'cases'), { recursive: true });
  fs.writeFileSync(path.join(뿌리, 'cases', 'contest.jsonl'), 옛줄 + '\n' + 반쪽);
  fs.writeFileSync(path.join(뿌리, 'state', 'decisions-contest.json'), JSON.stringify({ version: 1, section: 'contest', receivedAt: iso(T1 + 20 * 60e3),
    decisions: [{ id, status: '써 볼 것', note: '다시 볼게요', decidedAt: iso(T1 + 15 * 60e3) }] }));
  // 사례 파일을 읽지 못하면(5회차 GP2) 새 사례만으로 덮지 않고 바퀴를 멈춘다. 카드도 저장하지 않아 다음 바퀴가 다시 살린다
  const 사례곳 = path.join(뿌리, 'cases', 'contest.jsonl');
  fs.renameSync(사례곳, `${사례곳}.둠`);
  fs.mkdirSync(사례곳);
  await assert.rejects(선별돌리기({ 뿌리, 지금: () => T1 + 25 * 60e3, 설정: {}, 근거읽기 }), (e) => Boolean(e.code) && e.code !== 'ENOENT');
  assert.equal(읽기(뿌리, 'cards', 'contest.json').cards[id].screen.status, 'filtered');
  fs.rmdirSync(사례곳);
  fs.renameSync(`${사례곳}.둠`, 사례곳);
  await 선별돌리기({ 뿌리, 지금: () => T1 + 30 * 60e3, 설정: {}, 근거읽기 });
  const 글 = fs.readFileSync(사례곳, 'utf8');
  assert.ok(글.endsWith('\n'), '줄바꿈으로 끝난다');
  const 줄 = 글.slice(0, -1).split('\n');
  assert.equal(줄[0], 옛줄, '온전한 줄은 글자 그대로 둔다');
  assert.deepEqual(줄.map((l) => JSON.parse(l).id), ['contest:old', id], '반쪽 꼬리는 버리고 새 사례는 제 줄로 읽힌다');
  assert.equal(읽기(뿌리, 'cards', 'contest.json').cards[id].screen.status, 'pass');
});

test('개인정보 가리기: 국제 전화번호 꼴은 빈 줄이나 줄바꿈을 넘어 다음 문단의 날짜를 번호로 삼키지 않는다', async () => {
  const { 가리기 } = await 부르기('lib/가리기.mjs');
  assert.deepEqual(가리기('+976 9911 2233\n\n2026-12-04 접수 마감'), { 글: '[가림]\n\n2026-12-04 접수 마감', 수: 1 });
  assert.deepEqual(가리기('문의 +976 9911 2233\r\n2026-12-04 접수 마감'), { 글: '문의 [가림]\r\n2026-12-04 접수 마감', 수: 1 });
  assert.deepEqual(가리기('문의 +976 - 9911 - 2233, 마감 2026-12-04'), { 글: '문의 [가림], 마감 2026-12-04', 수: 1 }, '한 줄 안의 빈칸 · 하이픈 구분은 그대로 가린다');
});

test('합치기 전에 두 줄에 따로 남긴 사람 판단이 엇갈리면 둘 다 카드에 남기고 합친 줄에 「확인 필요」를 띄우며, 사람이 그 줄에서 다시 고르면 내린다', async (t) => {
  const { 선별돌리기 } = await 부르기('lib/선별.mjs');
  const 뿌리 = 뿌리만들기(t);
  let 시각 = Date.UTC(2026, 11, 3, 2, 40);
  const 토큰 = crypto.randomBytes(32).toString('base64url');
  const 문서 = new Map();
  const store = {
    get: (k, id) => 문서.get(k)?.get(id), all: (k) => [...(문서.get(k)?.values() || [])],
    put(k, id, v) { if (!문서.has(k)) 문서.set(k, new Map()); 문서.get(k).set(id, v); }, remove: (k, id) => 문서.get(k)?.delete(id), transaction: (fn) => fn(),
  };
  const service = 워크스페이스.createCollectedService({ store, clock: () => 시각, sessionAlive: () => true, push: { tokenSha256: crypto.createHash('sha256').update(토큰).digest('hex'), sections: 'contest,content,info,benchmark' } });
  const 유호 = { id: 'yuho', role: 'admin' }, 세션 = { session: 'sess-yuho', expiresAt: '2026-12-31T00:00:00.000Z' };
  const 돌리기 = () => 선별돌리기({ 뿌리, 지금: () => 시각, 설정: {}, 근거읽기 });
  const 올리기 = () => {
    const 판 = 읽기(뿌리, 'outbox', 'contest.json');
    const 답 = service.pushBoard(토큰, 'contest', { version: 2, generatedAt: 판.generatedAt, rows: 판.rows });
    assert.equal(답.stored, true);
    fs.writeFileSync(path.join(뿌리, 'state', 'decisions-contest.json'), JSON.stringify({ version: 1, section: 'contest', receivedAt: iso(시각), decisions: 답.decisions }));
  };
  const 화면 = () => service.view(유호, 'contest', 세션).rows;
  편지(뿌리, 'gpt', 'contest-gpt-20261203T1030-a1b2.json', 원문('contest-gpt', 'contest', 'gpt', Date.UTC(2026, 11, 3, 1, 30), [카드A()]));
  await 돌리기();
  시각 += 10 * 60e3;
  편지(뿌리, 'grok', 'contest-grok-20261203T1130-c3d4.json', 원문('contest-grok', 'contest', 'grok', Date.UTC(2026, 11, 3, 2, 30), [{ ...카드B, title: 'AI 영상 공모전' }]));
  await 돌리기();
  올리기();
  const 첫카드 = Object.values(읽기(뿌리, 'cards', 'contest.json').cards);
  const A = 첫카드.find((c) => c.title === '2026 AI 영상 공모전'), B = 첫카드.find((c) => c.title === 'AI 영상 공모전');
  // 사람이 두 줄을 따로 고른다 — 수집 서버의 판단 사본은 아직 모른다
  시각 += 60e3;
  service.decide(유호, 'contest', { id: A.id, status: '써 볼 것', note: '개인으로 낸다' }, 세션);
  시각 += 60e3;
  service.decide(유호, 'contest', { id: B.id, status: '안 씀', note: '분야가 달라요' }, 세션);
  // 그사이 선별이 두 주소를 잇는 카드를 받아 B를 먼저 본 A로 합친다
  시각 += 60e3;
  편지(뿌리, 'gpt', 'contest-gpt-20261203T1430-e5f6.json', 원문('contest-gpt', 'contest', 'gpt', Date.UTC(2026, 11, 3, 5, 30), [카드A({ url: 공식B })]));
  await 돌리기();
  assert.deepEqual(Object.keys(읽기(뿌리, 'cards', 'contest.json').cards), [A.id]);
  올리기(); // 판단 사본에 두 판단이 함께 들어온다
  시각 += 5 * 60e3;
  await 돌리기();
  const 합친 = 읽기(뿌리, 'cards', 'contest.json').cards[A.id];
  assert.deepEqual([합친.decision.id, 합친.decision.status], [B.id, '안 씀'], '늦은 판단을 카드 판단으로 둔다');
  assert.deepEqual(합친.decisionConflict.others.map((o) => [o.id, o.status, o.note]), [[A.id, '써 볼 것', '개인으로 낸다']], '다른 줄의 판단도 카드에 남긴다');
  올리기();
  let 줄 = 화면();
  assert.deepEqual(줄.map((r) => [r.id, r.decision?.status ?? null]), [[B.id, '안 씀']]);
  assert.match(줄[0].facts.find((f) => f.label === '확인 필요')?.value || '', /따로 고르신 판단이 서로 달라요.*다른 판단: 「써 볼 것」\(메모: 개인으로 낸다\)/);
  // 사람이 합친 줄에서 다시 고르면(같은 판단을 다시 골라도) 「확인 필요」를 내린다
  시각 += 60e3;
  service.decide(유호, 'contest', { id: B.id, status: '안 씀', note: '분야가 달라요' }, 세션);
  올리기();
  시각 += 5 * 60e3;
  await 돌리기();
  올리기();
  줄 = 화면();
  assert.deepEqual(줄.map((r) => [r.id, r.decision?.status ?? null]), [[B.id, '안 씀']]);
  assert.equal(줄[0].facts.some((f) => f.label === '확인 필요'), false);
  assert.ok(읽기(뿌리, 'cards', 'contest.json').cards[A.id].decisionConflict, '엇갈렸던 판단은 카드에 그대로 남는다');
});

test('한 선별 회차에 같은 공고의 늦게 본 원문(GPT)과 먼저 본 원문(Gemini 문서)이 함께 와도 편지함 차례와 상관없이 늦게 본 마감이 남는다', async (t) => {
  const { 선별돌리기 } = await 부르기('lib/선별.mjs');
  const 뿌리 = 뿌리만들기(t);
  const T1 = Date.UTC(2026, 11, 3, 6, 0);
  const 연장 = 카드A({ deadline: '2026-12-31', facts: [{ name: '마감', value: '2026-12-31', sourceUrl: 공식A, quote: '접수 마감 2026년 12월 31일(연장)' }] });
  편지(뿌리, 'gpt', 'contest-gpt-20261203T1430-a1b2.json', 원문('contest-gpt', 'contest', 'gpt', Date.UTC(2026, 11, 3, 5, 30), [연장]));
  // Gemini 문서 줄은 끝난 때 칸에 서버가 문서를 읽은 때를 적는다(회차는 09:00 KST) — 편지함은 gpt → grok → docs 차례로 돈다
  편지(뿌리, 'docs', 'contest-gemini-20261203T0900-1a2b.json', 원문('contest-gemini', 'contest', 'gemini', Date.UTC(2026, 11, 3, 0, 0), [카드A()], { model: 'gemini', startedAt: null, finishedAt: iso(T1 - 60e3) }));
  await 선별돌리기({ 뿌리, 지금: () => T1, 설정: {}, 근거읽기 });
  const cards = Object.values(읽기(뿌리, 'cards', 'contest.json').cards);
  assert.equal(cards.length, 1);
  const 마감 = cards[0].facts.find((f) => f.name === '마감');
  assert.deepEqual([cards[0].deadline, 마감.value, 마감.quote, 마감.sourceUrl], ['2026-12-31', '2026-12-31', '접수 마감 2026년 12월 31일(연장)', 공식A],
    '남은 마감 날짜와 그 인용은 같은 원문(늦게 본 GPT 편지)에서 온다');
  assert.deepEqual([...cards[0].foundBy].sort(), ['gemini', 'gpt']);
});

test('같은 공고의 먼저 본 원문(GPT)을 먼저 처리하고 늦게 본 원문(Gemini 문서)을 나중에 처리해도, 늦게 본 마감과 그 인용이 함께 남는다', async (t) => {
  const { 선별돌리기 } = await 부르기('lib/선별.mjs');
  const 뿌리 = 뿌리만들기(t);
  const T1 = Date.UTC(2026, 11, 3, 6, 0);
  const 연장 = 카드A({ deadline: '2026-12-31', facts: [{ name: '마감', value: '2026-12-31', sourceUrl: 공식A, quote: '접수 마감 2026년 12월 31일(연장)' }] });
  // 편지함은 gpt → grok → docs 차례로 돈다 — 먼저 처리하는 GPT 편지는 09:00 KST 회차의 옛 마감, 나중에 처리하는 Gemini 문서 편지는 14:30 KST 회차의 연장 마감이다
  편지(뿌리, 'gpt', 'contest-gpt-20261203T0900-a1b2.json', 원문('contest-gpt', 'contest', 'gpt', Date.UTC(2026, 11, 3, 0, 0), [카드A()]));
  편지(뿌리, 'docs', 'contest-gemini-20261203T1430-1a2b.json', 원문('contest-gemini', 'contest', 'gemini', Date.UTC(2026, 11, 3, 5, 30), [연장], { model: 'gemini', startedAt: null, finishedAt: iso(T1 - 60e3) }));
  await 선별돌리기({ 뿌리, 지금: () => T1, 설정: {}, 근거읽기 });
  const cards = Object.values(읽기(뿌리, 'cards', 'contest.json').cards);
  assert.equal(cards.length, 1);
  const 마감 = cards[0].facts.find((f) => f.name === '마감');
  assert.deepEqual([cards[0].deadline, 마감.value, 마감.quote, 마감.sourceUrl], ['2026-12-31', '2026-12-31', '접수 마감 2026년 12월 31일(연장)', 공식A],
    '나중에 처리한 편지의 원문이 더 늦으면 그 마감과 인용이 함께 이긴다(먼저 처리한 값을 남기지 않는다)');
  assert.deepEqual([...cards[0].foundBy].sort(), ['gemini', 'gpt']);
});

test('판정한 뒤에 근거 확인이 달라지면(열리지 않던 공식 원문을 다시 열어 확인됨) 앞 근거로 받은 판정을 두지 않고 지금 근거로 다시 묶는다', async (t) => {
  const { 선별돌리기 } = await 부르기('lib/선별.mjs');
  const 판정 = await 부르기('lib/판정.mjs');
  const 뿌리 = 뿌리만들기(t);
  let 열림 = false;
  const 가끔읽기 = async (url) => (열림 && Object.hasOwn(쪽들, url) ? { 됨: true, 끝주소: url, 글: 쪽들[url] } : { 됨: false, 까닭: '잠시 열리지 않음' });
  const T1 = Date.UTC(2026, 11, 3, 2, 40);
  편지(뿌리, 'gpt', 'contest-gpt-20261203T1030-a1b2.json', 원문('contest-gpt', 'contest', 'gpt', Date.UTC(2026, 11, 3, 1, 30), [카드A({ facts: [{ name: '마감', value: '2026-12-20', sourceUrl: 공식A, quote: '접수 마감 2026년 12월 20일' }] })]));
  const r1 = await 선별돌리기({ 뿌리, 지금: () => T1, 설정: {}, 근거읽기: 가끔읽기 });
  const [id] = Object.keys(읽기(뿌리, 'cards', 'contest.json').cards);
  assert.equal(읽기(뿌리, 'cards', 'contest.json').cards[id].facts[0].check, '열리지 않음');
  assert.equal(r1.묶음.length, 1);
  편지(뿌리, 'gpt', 'judge-contest-0a0b.json', 판정답(판정, r1.묶음[0], [{ id, verdict: 'pass', reason: '조건에 맞아요.' }]));
  await 선별돌리기({ 뿌리, 지금: () => T1 + 10 * 60e3, 설정: {}, 근거읽기: 가끔읽기 });
  assert.equal(읽기(뿌리, 'cards', 'contest.json').cards[id].screen.status, 'pass');
  // 6시간 뒤 다시 열어 공식 원문에서 확인된다
  열림 = true;
  const r3 = await 선별돌리기({ 뿌리, 지금: () => T1 + 6 * 3600e3 + 60e3, 설정: {}, 근거읽기: 가끔읽기 });
  const 카드 = 읽기(뿌리, 'cards', 'contest.json').cards[id];
  assert.equal(카드.facts[0].check, '확인됨');
  assert.deepEqual([카드.screen.status, 카드.judgedSha === 카드.contentSha], ['pending', false], '앞 근거로 받은 판정을 그대로 두지 않는다');
  assert.equal(r3.묶음.length, 1, '지금 근거로 다시 묶는다');
  assert.equal(판정.묶음읽기(뿌리, r3.묶음[0]).cards[0].facts[0].confirmed, true);
});

test('처리 표를 적기 전에 멈췄다가 같은 편지를 다시 처리해도 원문 · 내보내기가 -2로 또 생기지 않고 카드를 두 번 합치지 않는다(같은 회차의 다른 원문은 -2로 남긴다)', async (t) => {
  const { 선별돌리기 } = await 부르기('lib/선별.mjs');
  const 뿌리 = 뿌리만들기(t);
  const T1 = Date.UTC(2026, 11, 3, 2, 40);
  const 이름 = 'contest-gpt-20261203T1030-a1b2.json';
  편지(뿌리, 'gpt', 이름, 원문('contest-gpt', 'contest', 'gpt', Date.UTC(2026, 11, 3, 1, 30), [카드A(), 카드B]));
  // 선별 상태 자리를 폴더가 막아, 카드 · 판 · 내보내기를 다 쓴 뒤 처리 표를 적는 데서 멈춘다
  fs.mkdirSync(path.join(뿌리, 'state', 'screen.json'), { recursive: true });
  await assert.rejects(선별돌리기({ 뿌리, 지금: () => T1, 설정: {}, 근거읽기 }));
  assert.deepEqual(fs.readdirSync(path.join(뿌리, 'inbox', 'gpt')), [이름], '편지는 남는다');
  assert.ok(있나(뿌리, 'exports', 'contest', 'report-20261203-1030-server-sol.json'), '내보내기까지는 했다');
  fs.rmSync(path.join(뿌리, 'state', 'screen.json'), { recursive: true });
  const r2 = await 선별돌리기({ 뿌리, 지금: () => T1 + 60e3, 설정: {}, 근거읽기 });
  assert.equal(r2.받음, 1);
  assert.deepEqual(fs.readdirSync(path.join(뿌리, 'raw', '2026-12-03', 'gpt')), ['contest-gpt-1030.json'], '같은 원문을 -2로 또 보관하지 않는다');
  assert.deepEqual(fs.readdirSync(path.join(뿌리, 'exports', 'contest')), ['report-20261203-1030-server-sol.json'], 'PC가 같은 보고서를 두 번 받아 가지 않는다');
  const cards = Object.values(읽기(뿌리, 'cards', 'contest.json').cards);
  assert.deepEqual(cards.map((c) => [c.title, c.seen, c.foundBy]), [['2026 AI 영상 공모전', 1, ['gpt']], ['청년 숏폼 챌린지', 1, ['gpt']]], '같은 편지를 두 번 합치지 않는다');
  assert.deepEqual(fs.readdirSync(path.join(뿌리, 'inbox', 'gpt')), []);
  assert.equal(읽기(뿌리, 'state', 'screen.json').runs.length, 1);
  // 같은 회차에 다른 원문이 오면 여전히 -2로 남긴다
  편지(뿌리, 'gpt', 'contest-gpt-20261203T1030-ffff.json', 원문('contest-gpt', 'contest', 'gpt', Date.UTC(2026, 11, 3, 1, 30), [카드C]));
  await 선별돌리기({ 뿌리, 지금: () => T1 + 120e3, 설정: {}, 근거읽기 });
  assert.deepEqual(fs.readdirSync(path.join(뿌리, 'raw', '2026-12-03', 'gpt')).sort(), ['contest-gpt-1030-2.json', 'contest-gpt-1030.json']);
  assert.deepEqual(fs.readdirSync(path.join(뿌리, 'exports', 'contest')).sort(), ['report-20261203-1030-server-sol-2.json', 'report-20261203-1030-server-sol.json']);
});

test('선별: 설정 sections가 있으면 그 칸만 판을 만든다', async (t) => {
  const { 선별돌리기 } = await 부르기('lib/선별.mjs');
  const 뿌리 = 뿌리만들기(t);
  const r = await 선별돌리기({ 뿌리, 지금: () => Date.UTC(2026, 11, 3, 2), 설정: { sections: ['contest'] }, 근거읽기 });
  assert.deepEqual(Object.keys(r.판), ['contest']);
  assert.equal(있나(뿌리, 'outbox', 'content.json'), false);
});

// 판 만들기 시험용 카드(카드 파일 꼴)
const 판카드 = (i, 덧 = {}) => ({
  id: `contest:${String(i).padStart(4, '0')}`, section: 'contest', title: `공모 ${i}`, url: null, officialUrl: `https://gongmo.synk-qa.kr/notice/${i}`, organizer: '가상재단', round: '2026',
  summary: null, facts: [], deadline: null, eligibility: null, aiClause: 'allowed', whyUs: null, foundBy: ['gpt'], sources: [], firstSeenAt: '2026-12-01T00:00:00.000Z',
  lastSeenAt: '2026-12-03T00:00:00.000Z', changedAt: '2026-12-02T00:00:00.000Z', contentSha: 'x', screen: null, judgedSha: null, batch: null, decision: null, labels: [], seen: 1, ...덧,
});

test('판만들기: 판단 전(마감 가까운 순 → 마감 없음은 바뀐 때 최근 순) → 사람이 판단한 것 → 마감이 지난 판단 전 → 걸러짐(7일 · 100줄) → 지남(30일) 순으로 싣고 주소 없는 카드는 뺀다', async () => {
  const { 판만들기 } = await 부르기('lib/판만들기.mjs');
  const now = Date.UTC(2026, 11, 3, 3);
  const 전 = (d) => iso(now - d * 86400e3);
  const cards = [
    판카드(1, { title: '마감 없음 옛', changedAt: 전(2) }),
    판카드(2, { title: '지난 마감', deadline: '2026-11-30', labels: ['마감이 지난 것으로 보이나 공식 원문에서 확인하지 못했어요.'] }),
    판카드(3, { title: '마감 먼', deadline: '2026-12-28', screen: { status: 'pass', reason: '조건에 맞아요.', by: 'GPT', at: 전(1) } }),
    판카드(4, { title: '마감 가까움', deadline: '2026-12-05' }),
    판카드(5, { title: '마감 없음 새', changedAt: 전(1) }),
    판카드(6, { title: '판단 옛', decision: { status: '보류', note: '', decidedAt: 전(3) } }),
    판카드(7, { title: '판단 새', decision: { status: '써 볼 것', note: '', decidedAt: 전(1) } }),
    판카드(8, { title: '걸러짐 8일', screen: { status: 'filtered', reason: '조건 밖', by: 'GPT', at: 전(8) } }),
    판카드(9, { title: '지남 10일', screen: { status: 'expired', reason: '지났어요', by: '코드', at: 전(10) } }),
    판카드(10, { title: '지남 31일', screen: { status: 'expired', reason: '지났어요', by: '코드', at: 전(31) } }),
    판카드(11, { title: '주소 없음', officialUrl: null }),
    ...Array.from({ length: 105 }, (_, k) => 판카드(100 + k, { title: `걸러짐 ${k}`, screen: { status: 'filtered', reason: '조건 밖', by: 'GPT', at: iso(now - (k + 1) * 60e3) } })),
  ];
  const { rows, contentHash } = 판만들기(cards, { now });
  const 제목 = rows.map((r) => r.title);
  assert.deepEqual(제목.slice(0, 7), ['마감 가까움', '마감 먼', '마감 없음 새', '마감 없음 옛', '판단 새', '판단 옛', '지난 마감']);
  assert.equal(제목.filter((x) => x.startsWith('걸러짐')).length, 100, '걸러진 것은 100줄까지(최근 것부터)');
  assert.deepEqual(제목.slice(7, 9), ['걸러짐 0', '걸러짐 1']);
  assert.equal(제목.at(-1), '지남 10일');
  for (const 빠짐 of ['걸러짐 8일', '지남 31일', '주소 없음', '걸러짐 104']) assert.equal(제목.includes(빠짐), false, 빠짐);
  assert.deepEqual(rows[6].facts.find((f) => f.label === '확인 필요'), { label: '확인 필요', value: '마감이 지난 것으로 보이나 공식 원문에서 확인하지 못했어요.' });
  rows.forEach((row, i) => 워크스페이스.collectedRow(row, i, { version: 2 }));
  assert.equal(판만들기([...cards].reverse(), { now }).contentHash, contentHash, '같은 카드면 넣은 순서와 상관없이 같은 판');

  // 마감이 지난 판단 전 카드가 300줄을 넘게 쌓여도 사람이 판단한 줄은 판에 남는다
  const 쌓임 = [
    ...Array.from({ length: 320 }, (_, k) => 판카드(500 + k, { title: `지난 ${k}`, deadline: '2026-10-01' })),
    판카드(7, { title: '판단 새', decision: { status: '써 볼 것', note: '', decidedAt: 전(1) } }),
  ];
  const 판 = 판만들기(쌓임, { now }).rows.map((r) => r.title);
  assert.equal(판.length, 300);
  assert.equal(판[0], '판단 새', '사람이 고른 줄이 지난 마감 줄에 밀려나지 않는다');
});

test('판만들기 상한: 본문 전체 JSON.stringify({version:2,generatedAt,rows})가 300줄 · 1,450,000바이트를 넘지 않고, 워크스페이스가 자르지 않고 받는다', async () => {
  const { 판만들기, 판한도 } = await 부르기('lib/판만들기.mjs');
  assert.deepEqual([판한도.rows, 판한도.bytes], [300, 1_450_000]);
  const now = Date.UTC(2026, 11, 3, 3);
  const generatedAt = iso(now);
  const 본문 = (rows) => JSON.stringify({ version: 2, generatedAt, rows });
  const 토큰 = crypto.randomBytes(32).toString('base64url');
  const 문서 = new Map();
  const store = {
    get: (k, id) => 문서.get(k)?.get(id), all: (k) => [...(문서.get(k)?.values() || [])],
    put(k, id, v) { if (!문서.has(k)) 문서.set(k, new Map()); 문서.get(k).set(id, v); }, remove: (k, id) => 문서.get(k)?.delete(id), transaction: (fn) => fn(),
  };
  const service = 워크스페이스.createCollectedService({ store, clock: () => now, sessionAlive: () => true, push: { tokenSha256: crypto.createHash('sha256').update(토큰).digest('hex'), sections: 'contest,content,info,benchmark' } });

  // 작은 카드 400장 → 300줄에서 끊는다
  const 작은 = 판만들기(Array.from({ length: 400 }, (_, i) => 판카드(i)), { now });
  assert.equal(작은.rows.length, 300);
  const 받음1 = service.pushBoard(토큰, 'contest', { version: 2, generatedAt, rows: 작은.rows });
  assert.equal(받음1.stored, true);
  assert.equal(받음1.contentHash, 받음1.receivedHash);

  // 카드 한도를 꽉 채운 큰 카드 300장 → 바이트 상한에서 끊는다
  const 긴 = (n, 씨) => (씨 + '가나다라마바사아자차카타파하'.repeat(Math.ceil(n / 14))).slice(0, n);
  const 큰카드 = (i) => 판카드(i, {
    title: 긴(200, `큰 공모 ${i} `), organizer: 긴(120, '주최 '), round: 긴(80, '2026 '), summary: 긴(400, '요약 '), whyUs: 긴(200, '우리에게 '), eligibility: 긴(300, '자격 '), deadline: '2026-12-20',
    labels: ['마감이 지난 것으로 보이나 공식 원문에서 확인하지 못했어요.'],
    facts: Array.from({ length: 16 }, (_, k) => ({ name: `사실${k}`, value: 긴(300, `값${k} `), sourceUrl: `https://gongmo.synk-qa.kr/notice/${i}/fact/${k}`, quote: 긴(300, '인용 '), check: '확인됨' })),
  });
  const 큰카드들 = Array.from({ length: 300 }, (_, i) => 큰카드(i));
  const 큰 = 판만들기(큰카드들, { now });
  const 크기 = Buffer.byteLength(본문(큰.rows), 'utf8');
  assert.ok(큰.rows.length > 0 && 큰.rows.length < 300, `바이트 상한에서 끊긴다(${큰.rows.length}줄)`);
  assert.ok(크기 <= 1_450_000, `본문 ${크기}바이트`);
  const { 줄만들기 } = await 부르기('lib/판만들기.mjs');
  const 다음줄 = 줄만들기(큰카드들.find((c) => !큰.rows.some((r) => r.id === c.id)));
  assert.ok(크기 + 1 + Buffer.byteLength(JSON.stringify(다음줄), 'utf8') > 1_450_000, '한 줄 더 넣으면 넘는 데서 끊었다');
  assert.ok(크기 <= 워크스페이스.COLLECTED_LIMITS.pushBytes, '수집 서버 2판 한도(1판 한도 bytes는 PC 수집 도구 몫이라 더 작다)');
  for (const row of 큰.rows) assert.equal(row.facts.length, 16, '사실은 16칸까지');
  const 받음2 = service.pushBoard(토큰, 'contest', { version: 2, generatedAt: iso(now + 1000), rows: 큰.rows });
  assert.deepEqual([받음2.stored, 받음2.contentHash === 받음2.receivedHash], [true, true]);
  assert.equal(store.get('collectedItems', 'contest').rows.length, 큰.rows.length, '워크스페이스가 줄을 자르지 않고 그대로 둔다');
});

test('선별 서비스는 수집 전용 스풀에만 쓸 수 있고 드레인과 다른 생산자 칸은 가린다', async () => {
  const unit = fs.readFileSync(path.join(코드, 'systemd/synk-collect-screen.service'), 'utf8');
  const base = '/srv/synk-auto/data/ledger-spool';
  assert.match(unit, /^SupplementaryGroups=synk-collect-lanes synk-auto-spool$/m);
  assert.ok(unit.includes('\nEnvironment=SYNK_TIER4_SPOOL_DIR=' + base + '-collect\n'));
  assert.deepEqual(unit.match(/^ReadWritePaths=.*$/gm), ['ReadWritePaths=/srv/synk-collect /var/lib/synk-collect -' + base + '-collect']);
  const hidden = unit.split('\n').filter(line => line.startsWith('InaccessiblePaths='))
    .flatMap(line => line.slice('InaccessiblePaths='.length).split(' '));
  for (const suffix of ['', '-agent', '-ops', '-argon', '-mail']) assert.ok(hidden.includes('-' + base + suffix));
  assert.ok(!hidden.includes('-' + base + '-collect'));
  assert.match(unit, /^ProtectSystem=strict$/m);
  assert.match(unit, /^RestrictSUIDSGID=yes$/m);
  const { collectFiles } = await 부르기('설치.mjs');
  const files = collectFiles();
  for (const file of ['tools/lib/원장스풀공유.mjs', 'tools/lib/고유학습포집.js']) assert.ok(files.includes(file), file);
});

test('선별 입구는 처리 뒤 세그먼트를 공유하고 공유 경로가 링크면 원본과 종료 코드를 지킨다', { skip: process.platform !== 'linux' }, t => {
  const root = 뿌리만들기(t), dir = path.join(root, 'ledger-spool-collect');
  fs.mkdirSync(dir);
  const file = path.join(dir, 'seg-1-1.jsonl');
  fs.writeFileSync(file, '{}\n', { mode: 0o600 });
  const run = (box, base = root) => spawnSync(process.execPath, [path.join(코드, 'bin/선별.mjs')], { encoding: 'utf8',
    env: { ...process.env, SYNK_COLLECT_ROOT: base, SYNK_COLLECT_CONFIG: path.join(root, '없는설정.json'), SYNK_TIER4_SPOOL_DIR: box } });
  const link = path.join(root, 'link');
  fs.symlinkSync(dir, link, 'dir');
  assert.equal(run(link).status, 0);
  assert.equal(fs.statSync(file).mode & 0o777, 0o600);
  assert.equal(run(dir).status, 0);
  assert.equal(fs.statSync(file).mode & 0o777, 0o660);
  fs.chmodSync(file, 0o600);
  assert.equal(run(dir, file).status, 1, '선별 뿌리가 폴더가 아니면 실패 코드를 유지한다');
  assert.equal(fs.statSync(file).mode & 0o777, 0o660, '선별이 실패해도 남은 파일은 공유한다');
});

test('입구 bin/선별.mjs: 빈 뿌리에서도 0으로 끝나고, 인자가 있으면 2, 설정 JSON이 깨졌으면 3', (t) => {
  const 뿌리 = 뿌리만들기(t);
  const 입구 = path.join(코드, 'bin', '선별.mjs');
  const 돌리기 = (args, 설정) => spawnSync(process.execPath, [입구, ...args], { encoding: 'utf8', env: { ...process.env, SYNK_COLLECT_ROOT: 뿌리, SYNK_COLLECT_CONFIG: 설정 } });
  const 없음 = 돌리기([], path.join(뿌리, '없는설정.json'));
  assert.equal(없음.status, 0, 없음.stderr);
  assert.deepEqual(JSON.parse(없음.stdout.trim()), { 받음: 0, 새카드: 0, 묶음: 0, 판: { contest: 'none', content: 'none', info: 'none', benchmark: 'none', lecturer: 'none' }, 내보냄: 0 }, '빈 뿌리는 판을 쓰지 않는다');
  assert.equal(돌리기(['--다시'], path.join(뿌리, '없는설정.json')).status, 2);
  fs.writeFileSync(path.join(뿌리, '깨진설정.json'), '{ "sections": [');
  assert.equal(돌리기([], path.join(뿌리, '깨진설정.json')).status, 3);
});

test('편지함(GB4): 꼴이 틀린 편지를 raw/<날짜>/bad/<줄>/에 옮겨 두는 쓰기가 실패하면 원본을 지우지 않고 알림을 남기며, 쓸 수 있게 된 다음 바퀴에 옮긴 뒤에 지운다', async (t) => {
  const { 선별돌리기 } = await 부르기('lib/선별.mjs');
  const 뿌리 = 뿌리만들기(t);
  const T1 = Date.UTC(2026, 11, 3, 2, 40);
  const 깨진글 = '{"schema":"synk-collect-raw/v1","job":"contest-grok","text":"연락 010-1234-5678';
  fs.mkdirSync(path.join(뿌리, 'inbox', 'grok'), { recursive: true });
  fs.writeFileSync(path.join(뿌리, 'inbox', 'grok', 'half-1.json'), 깨진글);
  // 옮겨 둘 폴더 자리(raw/2026-12-03/bad)를 파일이 막아 사본 쓰기가 실패한다
  fs.mkdirSync(path.join(뿌리, 'raw', '2026-12-03'), { recursive: true });
  fs.writeFileSync(path.join(뿌리, 'raw', '2026-12-03', 'bad'), '막음');
  const r1 = await 선별돌리기({ 뿌리, 지금: () => T1, 설정: {}, 근거읽기 });
  assert.equal(r1.받음, 0);
  assert.equal(fs.readFileSync(path.join(뿌리, 'inbox', 'grok', 'half-1.json'), 'utf8'), 깨진글, '사본을 쓰지 못하면 원본을 지우지 않는다');
  const 상태 = 읽기(뿌리, 'state', 'screen.json');
  assert.ok(상태.alerts.some((a) => a.code === 'INBOX_UNREADABLE' && a.detail.includes('grok/half-1.json') && a.detail.includes('옮겨 두지 못해')));
  assert.equal(상태.alerts.some((a) => a.code === 'INBOX_BAD'), false);
  assert.equal(상태.processed.includes('grok/half-1.json'), false);
  // 막힌 자리가 풀리면 다음 바퀴에 가려서 옮겨 두고 지운다
  fs.rmSync(path.join(뿌리, 'raw', '2026-12-03', 'bad'));
  await 선별돌리기({ 뿌리, 지금: () => T1 + 60e3, 설정: {}, 근거읽기 });
  assert.deepEqual(fs.readdirSync(path.join(뿌리, 'inbox', 'grok')), []);
  const 옮김 = fs.readFileSync(path.join(뿌리, 'raw', '2026-12-03', 'bad', 'grok', 'half-1.json'), 'utf8');
  assert.match(옮김, /"job":"contest-grok"/);
  assert.doesNotMatch(옮김, /010-1234-5678/);
  assert.ok(읽기(뿌리, 'state', 'screen.json').alerts.some((a) => a.code === 'INBOX_BAD' && a.detail.includes('raw/2026-12-03/bad/grok/half-1.json')));
});

test('처리 표(GD9): 한 바퀴에 합친 편지가 적용한도보다 많아도 이번 바퀴 편지함의 표는 잘리지 않아, 처리 표를 적기 전에 멈췄다 다시 돌아도 앞 편지를 두 번 합치지 않는다', async (t) => {
  const { 선별돌리기 } = await 부르기('lib/선별.mjs');
  const 뿌리 = 뿌리만들기(t);
  const T1 = Date.UTC(2026, 11, 3, 6, 0);
  for (const [때, 시, card] of [['1030', 1, 카드A()], ['1130', 2, 카드B], ['1230', 3, 카드C]]) {
    편지(뿌리, 'gpt', `contest-gpt-20261203T${때}-a1b2.json`, 원문('contest-gpt', 'contest', 'gpt', Date.UTC(2026, 11, 3, 시, 30), [card]));
  }
  // 선별 상태 자리를 폴더가 막아, 카드 파일(처리 표 포함)을 쓴 뒤 처리 표를 적는 데서 멈춘다 — 적용한도는 1로 줄인다
  fs.mkdirSync(path.join(뿌리, 'state', 'screen.json'), { recursive: true });
  await assert.rejects(선별돌리기({ 뿌리, 지금: () => T1, 설정: {}, 근거읽기, 적용한도: 1 }));
  assert.equal(fs.readdirSync(path.join(뿌리, 'inbox', 'gpt')).length, 3, '편지는 남는다');
  assert.equal(Object.keys(읽기(뿌리, 'cards', 'contest.json').applied).length, 3, '이번 바퀴 편지함의 표는 한도와 상관없이 남는다');
  fs.rmSync(path.join(뿌리, 'state', 'screen.json'), { recursive: true });
  await 선별돌리기({ 뿌리, 지금: () => T1 + 60e3, 설정: {}, 근거읽기, 적용한도: 1 });
  const cards = Object.values(읽기(뿌리, 'cards', 'contest.json').cards);
  assert.deepEqual(cards.map((c) => [c.title, c.seen]).sort(), [['2026 AI 영상 공모전', 1], ['지역 홍보 영상 공모', 1], ['청년 숏폼 챌린지', 1]], '같은 편지를 두 번 합치지 않는다');
  assert.deepEqual(fs.readdirSync(path.join(뿌리, 'inbox', 'gpt')), []);
  // 편지를 다 지운 다음 바퀴부터 표는 한도로 줄어든다
  await 선별돌리기({ 뿌리, 지금: () => T1 + 120e3, 설정: {}, 근거읽기, 적용한도: 1 });
  assert.equal(Object.keys(읽기(뿌리, 'cards', 'contest.json').applied).length, 1);
});

test('「안 씀」이 끊기지 않게: 사람이 「안 씀」으로 고른 카드와 같은 안내 주소의 새 카드는 합치지 않고 딱지와 짝 id를 달며, 그 카드와 품는 제목의 카드(걸러졌어도)를 판정 묶음의 견줄 카드로 싣고, 판정이 같은 공고로 보면 거른다', async (t) => {
  const { 선별돌리기 } = await 부르기('lib/선별.mjs');
  const 판정 = await 부르기('lib/판정.mjs');
  const 뿌리 = 뿌리만들기(t);
  const 공식D = 'https://gongmo.synk-qa.kr/notice/77';
  const 같은쪽 = (title) => 카드A({ title, officialUrl: 공식D, facts: [{ name: '마감', value: '2026-12-20', sourceUrl: 공식D, quote: '접수 마감 2026년 12월 20일' }] });
  const T1 = Date.UTC(2026, 11, 3, 2, 40);
  편지(뿌리, 'gpt', 'contest-gpt-20261203T1030-a1b2.json', 원문('contest-gpt', 'contest', 'gpt', Date.UTC(2026, 11, 3, 1, 30), [같은쪽('AI 영상 공모전 일반부'), 같은쪽('AI 영상 공모전 청소년부 단편'), 카드C, 카드B]));
  const r1 = await 선별돌리기({ 뿌리, 지금: () => T1, 설정: {}, 근거읽기 });
  const 첫 = Object.values(읽기(뿌리, 'cards', 'contest.json').cards);
  const 찾기 = (title) => 첫.find((c) => c.title === title);
  const X = 찾기('AI 영상 공모전 일반부'), Z = 찾기('AI 영상 공모전 청소년부 단편'), W = 찾기('지역 홍보 영상 공모'), V = 찾기('청년 숏폼 챌린지');
  assert.equal(첫.length, 4, '같은 안내 주소라도 제목이 다른 항목은 합치지 않는다');
  // 한 안내 쪽의 서로 다른 항목(일반부 · 청소년부 단편)은 두 카드로 두고 딱지와 짝 id로 잇는다(설계 6-7의 1)
  assert.deepEqual([X.labels, Z.labels, X.related, Z.related],
    [['같은 안내 쪽에서 나온 카드예요: 「AI 영상 공모전 청소년부 단편」'], ['같은 안내 쪽에서 나온 카드예요: 「AI 영상 공모전 일반부」'], [Z.id], [X.id]],
    '같은 안내 주소의 다른 항목은 합치지 않고 서로 이웃으로 잇는다');
  assert.deepEqual([W.labels, V.labels, W.related, V.related], [[], [], undefined, undefined], '안내 주소가 다른 카드에는 이웃 딱지가 없다');

  // 2바퀴: 사람이 X와 V(다른 주소)를 「안 씀」으로 고르고 판정이 Z · W를 거른 뒤, X와 같은 안내 주소로 제목만 달리 적힌 Y가 들어온다
  const T2 = T1 + 20 * 60e3;
  const 안씀 = (id) => ({ id, status: '안 씀', note: '분야가 달라요', decidedAt: iso(T2 - 120e3) });
  fs.writeFileSync(path.join(뿌리, 'state', 'decisions-contest.json'), JSON.stringify({ version: 1, section: 'contest', receivedAt: iso(T2 - 60e3), decisions: [안씀(X.id), 안씀(V.id)] }));
  편지(뿌리, 'gpt', `judge-${r1.묶음[0]}-0a0b.json`, 판정답(판정, r1.묶음[0], [
    { id: X.id, verdict: 'pass', reason: '조건에 맞아요.' }, { id: Z.id, verdict: 'filtered', reason: '단편 부문은 학생만 내요.' }, { id: W.id, verdict: 'filtered', reason: '홍보 영상이에요.' },
    { id: V.id, verdict: 'pass', reason: '조건에 맞아요.' }]));
  편지(뿌리, 'grok', 'contest-grok-20261203T1130-c3d4.json', 원문('contest-grok', 'contest', 'grok', Date.UTC(2026, 11, 3, 2, 30), [같은쪽('AI 영상 공모전 청소년부')]));
  const r2 = await 선별돌리기({ 뿌리, 지금: () => T2, 설정: {}, 근거읽기 });
  const 둘 = 읽기(뿌리, 'cards', 'contest.json').cards;
  const Y = Object.values(둘).find((c) => c.title === 'AI 영상 공모전 청소년부');
  assert.equal(Object.keys(둘).length, 5, '「안 씀」 카드에도 품는 제목의 카드에도 합치지 않는다');
  assert.deepEqual(Y.labels, ['앞서 안 쓴 카드와 같은 안내 주소예요: 「AI 영상 공모전 일반부」', '같은 안내 쪽의 다른 항목일 수 있어요: 「AI 영상 공모전 청소년부 단편」']);
  assert.deepEqual(Y.related, [X.id, Z.id]);
  assert.deepEqual([둘[X.id].decision.status, 둘[V.id].decision.status, 둘[Z.id].screen.status, 둘[W.id].screen.status], ['안 씀', '안 씀', 'filtered', 'filtered']);
  assert.equal(r2.묶음.length, 1);
  const 묶음 = 판정.묶음읽기(뿌리, r2.묶음[0]);
  assert.deepEqual(묶음.cards.map((c) => [c.id, c.labels]), [[Y.id, Y.labels]], '딱지는 판정 묶음에도 실린다');
  assert.deepEqual(묶음.live.map((c) => c.id).sort(), [X.id, Z.id, V.id].sort(),
    '「안 씀」 카드(주소가 달라도)와 걸러진 짝 카드는 싣고, 짝이 아닌 걸러진 카드(W)는 싣지 않는다');

  // 3바퀴: 판정이 Y를 「안 씀」 카드와 같은 공고로 보면(통과로 매겼어도) 거른다
  const T3 = T2 + 20 * 60e3;
  편지(뿌리, 'gpt', `judge-${r2.묶음[0]}-1a1b.json`, 판정답(판정, r2.묶음[0], [{ id: Y.id, verdict: 'pass', reason: '조건에 맞아요.', dupOf: X.id }]));
  await 선별돌리기({ 뿌리, 지금: () => T3, 설정: {}, 근거읽기 });
  const 셋 = 읽기(뿌리, 'cards', 'contest.json').cards;
  assert.deepEqual([셋[Y.id].screen.status, 셋[Y.id].screen.reason], ['filtered', '앞서 「안 씀」으로 고르신 공고와 같아 보여요: 「AI 영상 공모전 일반부」']);
  assert.equal(Object.keys(셋).length, 5);

  // 4바퀴(5회차 GP3): 같은 공고가 이름만 바꿔 세 장 더 들어온다. 판정이 「안 씀」 카드 대신 그와 같아 거른 Y를 가리키거나, 이번 묶음의 다른 카드를
  // 줄줄이 가리켜도(R → Q → P → Y) 답의 차례와 상관없이 첫 「안 씀」을 이어 거른다
  const T4 = T3 + 20 * 60e3;
  편지(뿌리, 'grok', 'contest-grok-20261203T1230-e5f6.json', 원문('contest-grok', 'contest', 'grok', Date.UTC(2026, 11, 3, 3, 30), [같은쪽('AI 영상 공모전 대학부'), 같은쪽('AI 영상 공모전 시민부'), 같은쪽('AI 영상 공모전 직장인부')]));
  const r4 = await 선별돌리기({ 뿌리, 지금: () => T4, 설정: {}, 근거읽기 });
  const 넷 = Object.values(읽기(뿌리, 'cards', 'contest.json').cards);
  const [P, Q, R] = ['대학부', '시민부', '직장인부'].map((부) => 넷.find((c) => c.title === `AI 영상 공모전 ${부}`));
  assert.ok(판정.묶음읽기(뿌리, r4.묶음[0]).live.some((c) => c.id === Y.id), '같은 안내 주소의 걸러진 Y도 견줄 카드로 싣는다');
  편지(뿌리, 'gpt', `judge-${r4.묶음[0]}-2a2b.json`, 판정답(판정, r4.묶음[0], [
    { id: R.id, verdict: 'pass', reason: '조건에 맞아요.', dupOf: Q.id }, { id: Q.id, verdict: 'pass', reason: '조건에 맞아요.', dupOf: P.id },
    { id: P.id, verdict: 'pass', reason: '조건에 맞아요.', dupOf: Y.id }]));
  const T5 = T4 + 20 * 60e3;
  await 선별돌리기({ 뿌리, 지금: () => T5, 설정: {}, 근거읽기 });
  const 다섯 = 읽기(뿌리, 'cards', 'contest.json').cards;
  for (const c of [P, Q, R]) assert.deepEqual([다섯[c.id].screen.status, 다섯[c.id].screen.reason, 다섯[c.id].rejectedLike],
    ['filtered', '앞서 「안 씀」으로 고르신 공고와 같아 보여요: 「AI 영상 공모전 일반부」', X.id], c.title);
});

test('AI 금지 · 지남 다시 보기(GC3 · GC4): 코드는 AI 금지 카드를 거르지 않고 AI 조항 인용을 판정 묶음에 실어 요청문이 그 글을 읽게 하며, 앞 판 코드가 거르거나 지남으로 둔 카드는 다음 바퀴에 판정 대기로 돌아온다', async (t) => {
  const { 선별돌리기 } = await 부르기('lib/선별.mjs');
  const 판정 = await 부르기('lib/판정.mjs');
  const 뿌리 = 뿌리만들기(t);
  const 공식E = 'https://gongmo.synk-qa.kr/notice/88', 공식F = 'https://gongmo.synk-qa.kr/notice/89';
  const 금지글 = 'AI-generated submissions must not infringe copyright.';
  const 전시글 = '수상작 전시는 2026년 11월 30일까지 진행합니다.';
  const 쪽EF = { [공식E]: 쪽('접수 마감 2026년 12월 20일', 금지글), [공식F]: 쪽(전시글) };
  const 읽기EF = async (url) => (Object.hasOwn(쪽EF, url) ? { 됨: true, 끝주소: url, 글: 쪽EF[url] } : { 됨: false, 까닭: '없는 쪽' });
  const AI카드 = 카드A({ title: 'AI 단편 영화제', officialUrl: 공식E, aiClause: 'prohibited', facts: [
    { name: '마감', value: '2026-12-20', sourceUrl: 공식E, quote: '접수 마감 2026년 12월 20일' }, { name: 'AI 조항', value: 'AI 금지', sourceUrl: 공식E, quote: 금지글 }] });
  const 전시카드 = 카드A({ title: '시민 영상 공모', officialUrl: 공식F, deadline: '2026-11-30', facts: [{ name: '마감', value: '2026-11-30', sourceUrl: 공식F, quote: 전시글 }] });
  const T1 = Date.UTC(2026, 11, 3, 2, 40);
  편지(뿌리, 'gpt', 'contest-gpt-20261203T1030-a1b2.json', 원문('contest-gpt', 'contest', 'gpt', Date.UTC(2026, 11, 3, 1, 30), [AI카드, 전시카드]));
  const r1 = await 선별돌리기({ 뿌리, 지금: () => T1, 설정: {}, 근거읽기: 읽기EF });
  const cards = 읽기(뿌리, 'cards', 'contest.json').cards;
  const A = Object.values(cards).find((c) => c.title === 'AI 단편 영화제'), F = Object.values(cards).find((c) => c.title === '시민 영상 공모');
  assert.deepEqual([A.screen.status, A.facts.map((f) => f.check)], ['pending', ['확인됨', '확인됨']]);
  assert.deepEqual(A.labels, ['AI 사용 금지로 보여요(공식 공고 쪽에서 인용을 확인했어요). 무엇을 금지하는지는 판정이 인용을 읽고 가려요.']);
  assert.deepEqual([F.screen.status, F.labels], ['pending', ['마감이 지난 것으로 보이나, 공식 원문의 인용만으로는 그 날짜가 접수 마감인지 가를 수 없어요.']]);
  assert.equal(r1.묶음.length, 1);
  const 묶음 = 판정.묶음읽기(뿌리, r1.묶음[0]);
  assert.deepEqual(묶음.cards.find((c) => c.id === A.id).facts, [
    { name: '마감', value: '2026-12-20', sourceUrl: 공식E, confirmed: true, official: true, quote: '접수 마감 2026년 12월 20일' },
    { name: 'AI 조항', value: 'AI 금지', sourceUrl: 공식E, confirmed: true, official: true, quote: 금지글 },
  ], 'AI 조항과 마감 사실은 인용을 함께 싣는다');
  assert.deepEqual(묶음.cards.find((c) => c.id === F.id).facts.map((f) => f.quote), [전시글], '닫힌 낱말 밖의 지난 마감도 판정이 인용을 읽는다');
  // 오늘은 판정하는 날(서울)이다: 서울 12-03 23:50에 만든 묶음을 12-04 00:10(서울)에 판정하면 12-04
  const 글 = 판정.판정프롬프트(묶음, Date.UTC(2026, 11, 3, 15, 10));
  assert.ok(글.includes(금지글) && 글.includes(전시글));
  assert.match(글, /AI 사용 금지로 거를지는 `aiClause` 값이나 딱지가 아니라 AI 조항의 `quote`를 직접 읽고 정한다/);
  assert.match(글, /오늘은 2026-12-04\(서울\)이다\./);
  // 5회차 GU2 · GU3: 공식 원문에서 확인한 인용만 쓰고, 그 날짜가 카드의 지금 마감과 같으며 어제보다 앞일 때만 마감으로 거른다
  assert.match(글, /`official`이 `true`가 아니거나 `quote`가 없으면 그 사실로는 거르지 않는다/);
  assert.match(글, /그 날짜가 카드의 지금 `deadline`과 같으며, 어제\(2026-12-03\)보다 앞일 때뿐이다/);
  assert.ok(!/\{\{(?:오늘|어제)\}\}/.test(글));
  // 모음 사이트 · 게시글에서 확인한 인용은 official이 거짓이다(공식 주소가 없는 카드 포함)
  const 사실 = { name: 'AI 조항', value: 'AI 금지', sourceUrl: 'https://board.synk-qa.kr/view/88', checkedUrl: 'https://board.synk-qa.kr/view/88', quote: 금지글, check: '확인됨' };
  assert.deepEqual([null, 공식E].map((officialUrl) => 판정.눈가림({ officialUrl, facts: [사실] }).facts[0]).map((f) => [f.confirmed, f.official]), [[true, false], [true, false]]);

  // 앞 판 코드가 AI 금지로 거르거나(GC4) 「까지」만 보고 지남으로 둔(GC3) 카드는 다음 바퀴에 판정 대기로 돌아와 다시 묶인다
  const 파일 = 읽기(뿌리, 'cards', 'contest.json');
  for (const [id, screen] of [[A.id, { status: 'filtered', reason: '공식 원문이 생성형 AI 사용을 금지해요.', by: '코드', at: iso(T1) }], [F.id, { status: 'expired', reason: '공식 원문에서 확인한 마감이 지났어요.', by: '코드', at: iso(T1) }]]) {
    Object.assign(파일.cards[id], { screen, judgedSha: 파일.cards[id].contentSha, batch: null, batchAt: null });
  }
  fs.writeFileSync(path.join(뿌리, 'cards', 'contest.json'), JSON.stringify(파일));
  판정.묶음지우기(뿌리, r1.묶음[0]);
  const r2 = await 선별돌리기({ 뿌리, 지금: () => T1 + 10 * 60e3, 설정: {}, 근거읽기: 읽기EF });
  const 다시 = 읽기(뿌리, 'cards', 'contest.json').cards;
  assert.deepEqual([다시[A.id].screen.status, 다시[F.id].screen.status], ['pending', 'pending']);
  assert.equal(r2.묶음.length, 1);
  assert.deepEqual(판정.묶음읽기(뿌리, r2.묶음[0]).cards.map((c) => c.id).sort(), [A.id, F.id].sort());
  assert.equal(읽기(뿌리, 'state', 'screen.json').pendingJudge, 2);
});

test('이미 수집한 공고(state/known-contest.json): 선별이 카드를 저장한 뒤 마감 지난 공모 카드는 빼고 열린 카드의 제목 · 주최 · 회차 · 공고번호 · 공식 주소 · 마감만 최근 본 순 · 공백 정리 · 제목 200자 · 중복 제거 · 최대 120개로 0640에 적고, 내용이 같으면 다시 쓰지 않는다', async (t) => {
  const { 선별돌리기, 이미수집공모쓰기 } = await 부르기('lib/선별.mjs');
  const 뿌리 = 뿌리만들기(t);
  const T1 = Date.UTC(2026, 11, 7, 2, 40); // 12-07 11:40 KST
  const gpt칸 = Date.UTC(2026, 11, 7, 1, 30);
  편지(뿌리, 'gpt', 'contest-gpt-20261207T1030-a1b2.json', 원문('contest-gpt', 'contest', 'gpt', gpt칸, [
    카드A(), 카드B, { ...카드C, deadline: '2026-12-01', facts: [{ name: '마감', value: '2026-12-01', sourceUrl: 공식C, quote: '접수 마감 2026년 12월 1일' }] },
  ]));
  편지(뿌리, 'grok', 'content-grok-0630-20261207T0630-e5f6.json', 원문('content-grok-0630', 'content', 'grok', Date.UTC(2026, 11, 6, 21, 30), [소재]));
  await 선별돌리기({ 뿌리, 지금: () => T1, 설정: {}, 근거읽기 });
  const file = path.join(뿌리, 'state', 'known-contest.json');
  const k = 읽기(file);
  assert.equal(k.version, 2);
  assert.equal(k.updatedAt, iso(T1));
  assert.deepEqual(k.items.find((x) => x.title === '2026 AI 영상 공모전'), { title: '2026 AI 영상 공모전', org: '가상문화재단', round: '2026', notice: '제2026-15호', url: 공식A, deadline: '2026-12-20' }, '카드의 organizer · round · facts 공고번호 · officialUrl을 주최 · 회차 · 공고번호 · 공식 주소로 적는다');
  assert.deepEqual(k.items.map((x) => x.title).sort(), ['2026 AI 영상 공모전', '청년 숏폼 챌린지'].sort(), '마감 지난 공고(지역 홍보 영상 공모) · 다른 칸 카드는 빠진다');
  if (process.platform !== 'win32') assert.equal(fs.statSync(file).mode & 0o777, 0o640, '줄 사용자(synk-collect-lanes)가 읽도록 0640');

  // 내용이 같으면 다시 쓰지 않는다(updatedAt 그대로)
  await 선별돌리기({ 뿌리, 지금: () => T1 + 3600e3, 설정: {}, 근거읽기 });
  assert.equal(읽기(file).updatedAt, iso(T1));

  // 순서 · 공백 · 200자 · 중복 · 120개 · 마감 없음 · 오늘 마감
  const 뿌리2 = 뿌리만들기(t);
  fs.mkdirSync(path.join(뿌리2, 'state'), { recursive: true });
  const 때 = (분) => iso(T1 - 분 * 60e3);
  const cards = {
    a: { title: '  오래된   공모 ', deadline: '2026-12-30', lastSeenAt: 때(500), firstSeenAt: 때(900) },
    b: { title: '최근 공모', deadline: null, lastSeenAt: 때(1), firstSeenAt: 때(10) },
    c: { title: '오늘 마감 공모', deadline: '2026-12-07', firstSeenAt: 때(5) },
    d: { title: '어제 마감 공모', deadline: '2026-12-06', lastSeenAt: 때(0), firstSeenAt: 때(0) },
    e: { title: '최근   공모', deadline: '2026-12-31', lastSeenAt: 때(2), firstSeenAt: 때(2) },
    f: { title: '가'.repeat(250), deadline: '2026-12-31', lastSeenAt: 때(3), firstSeenAt: 때(3) },
  };
  for (let i = 0; i < 130; i++) cards[`n${i}`] = { title: `묶음 공모 ${i}`, deadline: '2027-01-31', lastSeenAt: 때(1000 + i), firstSeenAt: 때(1000 + i) };
  assert.equal(이미수집공모쓰기(뿌리2, cards, T1), 120);
  const k2 = 읽기(뿌리2, 'state', 'known-contest.json');
  const t2 = k2.items.map((x) => x.title);
  assert.deepEqual(t2.slice(0, 5), ['최근 공모', '가'.repeat(200), '오늘 마감 공모', '오래된 공모', '묶음 공모 0'], '제목 · 주최 · 회차 · 공고번호 · 주소가 모두 같은 「최근 공모」는 한 번만');
  assert.equal(t2.length, 120);
  assert.equal(new Set(t2).size, 120);
  assert.ok(!t2.includes('어제 마감 공모'));
  assert.equal(이미수집공모쓰기(뿌리2, cards, T1 + 60e3), 'same');
});

test('이미 수집한 공고: 제목이 같아도 주최나 공식 주소가 다르면 둘 다 적고, 셋 다 같으면 하나만 적는다(12-08 GA3)', async (t) => {
  const { 이미수집공모쓰기 } = await 부르기('lib/선별.mjs');
  const 뿌리 = 뿌리만들기(t);
  fs.mkdirSync(path.join(뿌리, 'state'), { recursive: true });
  const T1 = Date.UTC(2026, 11, 7, 2, 40);
  const 때 = (분) => iso(T1 - 분 * 60e3);
  const cards = {
    동: { title: '지역 문화 영상 공모', organizer: '동부문화재단', officialUrl: 'https://east.example/1', deadline: '2026-12-20', lastSeenAt: 때(1) },
    서: { title: '지역 문화 영상 공모', organizer: '서부문화재단', officialUrl: 'https://west.example/1', deadline: '2026-12-22', lastSeenAt: 때(2) },
    동주소만다름: { title: '지역 문화 영상 공모', organizer: '동부문화재단', officialUrl: 'https://east.example/2', deadline: '2026-12-20', lastSeenAt: 때(3) },
    겹침: { title: '지역  문화 영상 공모', organizer: '동부문화재단 ', officialUrl: 'https://EAST.example/1', deadline: '2026-12-20', lastSeenAt: 때(4) },
    옛꼴: { title: '옛 꼴 공모', org: '옛재단', url: 'https://old.example/x', deadline: '2026-12-30', lastSeenAt: 때(5) },
  };
  assert.equal(이미수집공모쓰기(뿌리, cards, T1), 4);
  const { items } = 읽기(뿌리, 'state', 'known-contest.json');
  assert.deepEqual(items, [
    { title: '지역 문화 영상 공모', org: '동부문화재단', round: '', notice: '', url: 'https://east.example/1', deadline: '2026-12-20' },
    { title: '지역 문화 영상 공모', org: '서부문화재단', round: '', notice: '', url: 'https://west.example/1', deadline: '2026-12-22' },
    { title: '지역 문화 영상 공모', org: '동부문화재단', round: '', notice: '', url: 'https://east.example/2', deadline: '2026-12-20' },
    { title: '옛 꼴 공모', org: '옛재단', round: '', notice: '', url: 'https://old.example/x', deadline: '2026-12-30' },
  ]);
});

test('이미 수집한 공고: 160자 넘는 공식 주소는 자르지 않고, 제목 · 주최 · 상시 주소가 같아도 회차나 공고번호가 다르면 둘 다 적는다(12-08 GA1 · GA5)', async (t) => {
  const { 이미수집공모쓰기 } = await 부르기('lib/선별.mjs');
  const 뿌리 = 뿌리만들기(t);
  fs.mkdirSync(path.join(뿌리, 'state'), { recursive: true });
  const T1 = Date.UTC(2026, 11, 7, 2, 40);
  const 때 = (분) => iso(T1 - 분 * 60e3);
  const 긴주소 = `https://board.example/notice/view?${'category=culture&'.repeat(12)}noticeNo=2026-99999`;
  assert.ok(긴주소.length > 160);
  const 상시 = 'https://always.example/apply';
  const cards = {
    긴: { title: '긴 주소 공모', organizer: '게시판재단', officialUrl: 긴주소, deadline: '2026-12-20', lastSeenAt: 때(1) },
    긴앞같음: { title: '긴 주소 공모', organizer: '게시판재단', officialUrl: `${긴주소.slice(0, 160)}noticeNo=2026-88888`, deadline: '2026-12-20', lastSeenAt: 때(2) },
    회1: { title: '상시 영상 공모', organizer: '상시재단', officialUrl: 상시, round: '1차', deadline: '2026-12-20', lastSeenAt: 때(3) },
    회2: { title: '상시 영상 공모', organizer: '상시재단', officialUrl: 상시, round: '2차', deadline: '2026-12-27', lastSeenAt: 때(4) },
    번1: { title: '상시 지원사업', organizer: '상시재단', officialUrl: 상시, facts: [{ name: '공고번호', value: '공고 제2026-1호' }], deadline: '2026-12-20', lastSeenAt: 때(5) },
    번2: { title: '상시 지원사업', organizer: '상시재단', officialUrl: 상시, facts: [{ name: '마감', value: '2026-12-27' }, { name: '공고번호', value: '공고 제2026-2호' }], deadline: '2026-12-27', lastSeenAt: 때(6) },
    번2겹침: { title: '상시 지원사업', organizer: '상시재단', officialUrl: 상시, marks: { notice: '공고 제2026-2호' }, deadline: '2026-12-27', lastSeenAt: 때(7) },
    번3: { title: '상시 지원사업', organizer: '상시재단', officialUrl: 상시, noticeNo: '공고 제2026-3호', deadline: '2026-12-27', lastSeenAt: 때(8) },
  };
  assert.equal(이미수집공모쓰기(뿌리, cards, T1), 7);
  const { items } = 읽기(뿌리, 'state', 'known-contest.json');
  assert.equal(items[0].url, 긴주소, '160자 뒤의 공고번호까지 원문 그대로');
  assert.equal(items[1].url.endsWith('noticeNo=2026-88888'), true, '앞 160자가 같아도 다른 공고로 남는다');
  assert.deepEqual(items.slice(2).map((x) => [x.title, x.round, x.notice]), [
    ['상시 영상 공모', '1차', ''], ['상시 영상 공모', '2차', ''],
    ['상시 지원사업', '', '공고 제2026-1호'], ['상시 지원사업', '', '공고 제2026-2호'], ['상시 지원사업', '', '공고 제2026-3호'],
  ], 'marks.notice가 같은 공고번호는 한 번만, noticeNo도 읽는다');
});

test('이미 수집한 공고: known-contest.json을 쓰지 못해도 선별은 끝까지 돌고 KNOWN_CONTEST_WRITE_FAILED 알림만 남긴다', async (t) => {
  const { 선별돌리기 } = await 부르기('lib/선별.mjs');
  const 뿌리 = 뿌리만들기(t);
  const T1 = Date.UTC(2026, 11, 7, 2, 40);
  fs.mkdirSync(path.join(뿌리, 'state', 'known-contest.json'), { recursive: true }); // 파일 자리에 폴더가 있어 rename이 실패한다
  편지(뿌리, 'gpt', 'contest-gpt-20261207T1030-a1b2.json', 원문('contest-gpt', 'contest', 'gpt', Date.UTC(2026, 11, 7, 1, 30), [카드A()]));
  const r = await 선별돌리기({ 뿌리, 지금: () => T1, 설정: {}, 근거읽기 });
  assert.equal(r.새카드, 1);
  assert.ok(있나(뿌리, 'outbox', 'contest.json'), '판은 그대로 쓴다');
  const 선별 = 읽기(뿌리, 'state', 'screen.json');
  assert.ok(선별.alerts.some((a) => a.code === 'KNOWN_CONTEST_WRITE_FAILED'), JSON.stringify(선별.alerts));
});

test('조기 마감 정정 공지: 선별이 원문에서 exports/contest 보고서를 내보내므로 판정이 워크스페이스에서 거르더라도 PC 지도에는 accepting: false가 닿는다(12-08)', async (t) => {
  const { 선별돌리기 } = await 부르기('lib/선별.mjs');
  const 뿌리 = 뿌리만들기(t);
  const T1 = Date.UTC(2026, 11, 7, 2, 40);
  const 조기카드 = 카드A({
    title: 'AI 업무혁신 아이디어 공모전',
    facts: [
      { name: '마감', value: '2026-12-20', sourceUrl: 공식A, quote: '접수 마감 2026년 12월 20일' },
      { name: '갈래', value: '공모전', sourceUrl: null, quote: null },
      { name: '바뀐 점', value: '12월 7일 선착순 조기 마감', sourceUrl: 공식A, quote: null },
      { name: '접수 상태', value: '마감', sourceUrl: 공식A, quote: null },
    ],
  });
  편지(뿌리, 'grok', 'contest-grok-20261207T1030-a1b2.json', 원문('contest-grok', 'contest', 'grok', Date.UTC(2026, 11, 7, 1, 30), [조기카드]));
  await 선별돌리기({ 뿌리, 지금: () => T1, 설정: {}, 근거읽기 });
  const 보고 = 읽기(뿌리, 'exports', 'contest', 'report-20261207-1030-server-grok.json');
  assert.equal(보고.items.length, 1);
  assert.equal(보고.items[0].accepting, false);
});

test('contest-muse 공식 게시판 훑기: 선별이 공모전 · 해커톤 카드는 exports/contest/report-...-server-muse.json으로 PC 공모 지도에 내보내고, 지원사업 카드는 거른다', async (t) => {
  const { 선별돌리기 } = await 부르기('lib/선별.mjs');
  const 뿌리 = 뿌리만들기(t);
  const T1 = Date.UTC(2026, 11, 7, 5, 0);
  const 공모카드 = 카드A({ facts: [...카드A().facts, { name: '갈래', value: '공모전', sourceUrl: null, quote: null }] });
  const 지원카드 = { ...카드B, title: '2026 청년 창업 지원사업', facts: [...카드B.facts, { name: '갈래', value: '정부 지원사업', sourceUrl: null, quote: null }] };
  const 해커톤카드 = { ...카드C, title: '2026 AI 에이전트 개발 해커톤', facts: [...카드C.facts, { name: '갈래', value: '해커톤', sourceUrl: null, quote: null }] };
  편지(뿌리, 'muse', 'contest-muse-20261207T1330-a1b2.json', 원문('contest-muse', 'contest', 'muse', Date.UTC(2026, 11, 7, 4, 30), [공모카드, 지원카드, 해커톤카드]));
  await 선별돌리기({ 뿌리, 지금: () => T1, 설정: {}, 근거읽기 });
  assert.ok(있나(뿌리, 'exports', 'contest', 'report-20261207-1330-server-muse.json'), 'contest-muse는 contest 내보내기를 만든다');
  const 보고 = 읽기(뿌리, 'exports', 'contest', 'report-20261207-1330-server-muse.json');
  assert.deepEqual(보고.items.map((x) => x.title), ['2026 AI 영상 공모전', '2026 AI 에이전트 개발 해커톤'], '해커톤은 지도로 가고 지원사업 카드는 가지 않는다');
  assert.equal(보고.finder, 'muse', '찾은 쪽은 muse');
});
