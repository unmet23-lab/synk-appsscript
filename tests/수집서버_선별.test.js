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
  assert.deepEqual(공모묶음.cards[0].facts[0], { name: '마감', value: '2026-12-20', sourceUrl: 공식A, confirmed: true });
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
  편지(뿌리, 'grok', 'contest-grok-20261203T1130-c3d4.json', 원문('contest-grok', 'contest', 'grok', Date.UTC(2026, 11, 3, 2, 30), [카드B]));
  await 돌리기();
  올리기();
  const 첫카드 = Object.values(읽기(뿌리, 'cards', 'contest.json').cards);
  const A = 첫카드.find((c) => c.title === '2026 AI 영상 공모전'), B = 첫카드.find((c) => c.title === '청년 숏폼 챌린지');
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
  assert.deepEqual(r1.판, { contest: 'none', content: 'none', info: 'none', benchmark: 'none' });
  assert.deepEqual(fs.readdirSync(path.join(뿌리, 'outbox')), [], '올리기가 보낼 판이 없다');
  // 앞 판에서 쓰던 카드 파일(firstCardAt 없음)은 카드가 있으면 받은 칸으로 본다
  const 옛카드 = { id: 'contest:aaaaaaaaaaaaaaaaaaaaaaaa', section: 'contest', title: '옛 공모', url: null, officialUrl: 공식A, organizer: '가상재단', round: '2026', summary: null, facts: [], deadline: '2026-12-20',
    eligibility: null, aiClause: 'allowed', whyUs: null, foundBy: ['gpt'], sources: [], firstSeenAt: '2026-12-01T00:00:00.000Z', lastSeenAt: '2026-12-02T00:00:00.000Z', changedAt: '2026-12-01T00:00:00.000Z',
    contentSha: 'x', screen: { status: 'pass', reason: '조건에 맞아요.', by: 'GPT', at: '2026-12-02T00:00:00.000Z' }, judgedSha: 'x', batch: null, decision: null, labels: [], seen: 1 };
  fs.writeFileSync(path.join(뿌리, 'cards', 'contest.json'), JSON.stringify({ version: 1, section: 'contest', updatedAt: '2026-12-02T00:00:00.000Z', cards: { [옛카드.id]: 옛카드 } }));
  // 카드를 받은 적 있는 칸이 비었으면(120일 정리 뒤) 빈 판을 쓴다
  fs.writeFileSync(path.join(뿌리, 'cards', 'info.json'), JSON.stringify({ version: 1, section: 'info', updatedAt: '2026-08-01T00:00:00.000Z', firstCardAt: '2026-08-01T00:00:00.000Z', cards: {} }));
  const r2 = await 선별돌리기({ 뿌리, 지금: () => T1 + 60e3, 설정: {}, 근거읽기 });
  assert.deepEqual(r2.판, { contest: 1, content: 'none', info: 0, benchmark: 'none' });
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
  for (let i = 0; i < 3; i += 1) await 선별돌리기({ 뿌리: 뿌리3, 지금: () => T1 + i * 60e3, 설정: {}, 근거읽기 });
  assert.deepEqual(편지들(뿌리3), []);
  assert.ok(읽기(뿌리3, 'state', 'screen.json').alerts.some((a) => a.code === 'EXPORT_FAILED' && a.detail.includes('세 번 실패해 그만둔다')));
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

test('판만들기: 판단 전(마감 가까운 순 → 마감 없음은 바뀐 때 최근 순 → 지난 마감) → 사람이 판단한 것 → 걸러짐(7일 · 100줄) → 지남(30일) 순으로 싣고 주소 없는 카드는 뺀다', async () => {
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
  assert.deepEqual(제목.slice(0, 7), ['마감 가까움', '마감 먼', '마감 없음 새', '마감 없음 옛', '지난 마감', '판단 새', '판단 옛']);
  assert.equal(제목.filter((x) => x.startsWith('걸러짐')).length, 100, '걸러진 것은 100줄까지(최근 것부터)');
  assert.deepEqual(제목.slice(7, 9), ['걸러짐 0', '걸러짐 1']);
  assert.equal(제목.at(-1), '지남 10일');
  for (const 빠짐 of ['걸러짐 8일', '지남 31일', '주소 없음', '걸러짐 104']) assert.equal(제목.includes(빠짐), false, 빠짐);
  assert.deepEqual(rows[4].facts.find((f) => f.label === '확인 필요'), { label: '확인 필요', value: '마감이 지난 것으로 보이나 공식 원문에서 확인하지 못했어요.' });
  rows.forEach((row, i) => 워크스페이스.collectedRow(row, i, { version: 2 }));
  assert.equal(판만들기([...cards].reverse(), { now }).contentHash, contentHash, '같은 카드면 넣은 순서와 상관없이 같은 판');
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

test('입구 bin/선별.mjs: 빈 뿌리에서도 0으로 끝나고, 인자가 있으면 2, 설정 JSON이 깨졌으면 3', (t) => {
  const 뿌리 = 뿌리만들기(t);
  const 입구 = path.join(코드, 'bin', '선별.mjs');
  const 돌리기 = (args, 설정) => spawnSync(process.execPath, [입구, ...args], { encoding: 'utf8', env: { ...process.env, SYNK_COLLECT_ROOT: 뿌리, SYNK_COLLECT_CONFIG: 설정 } });
  const 없음 = 돌리기([], path.join(뿌리, '없는설정.json'));
  assert.equal(없음.status, 0, 없음.stderr);
  assert.deepEqual(JSON.parse(없음.stdout.trim()), { 받음: 0, 새카드: 0, 묶음: 0, 판: { contest: 'none', content: 'none', info: 'none', benchmark: 'none' }, 내보냄: 0 }, '빈 뿌리는 판을 쓰지 않는다');
  assert.equal(돌리기(['--다시'], path.join(뿌리, '없는설정.json')).status, 2);
  fs.writeFileSync(path.join(뿌리, '깨진설정.json'), '{ "sections": [');
  assert.equal(돌리기([], path.join(뿌리, '깨진설정.json')).status, 3);
});
