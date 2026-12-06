'use strict';
// 영어 유출 판별(tools/lib/영어유출.js)과 집계 도구(tools/영어유출검사.js) 시험.
// 이 PC의 실제 세션 기록을 읽지 않는다. 가짜 Claude · Codex · Antigravity 기록을 임시 폴더에 짓고 시험 격리 변수
// (SYNK_회고_기록폴더 · SYNK_코덱스_홈 · SYNK_제미나이_홈)로만 가리킨다. 시험 속 비밀값 꼴은 지어낸 것이다.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { pathToFileURL } = require('node:url');

const 영어 = require('../tools/lib/영어유출.js');
const 도구경로 = path.join(__dirname, '..', 'tools', '영어유출검사.js');
const { 프로젝트폴더이름 } = require('../tools/lib/세션기록.js');

const 판정 = (글, 옵션) => 영어.영어답판정(글, 옵션);
/** 시험 비밀값은 실행 때 조립한다(이 파일이 비밀 검사에 걸리지 않게) */
const 이어 = (...조각) => 조각.join('');
const 가짜토큰 = 이어('sk-', 'ant-', 'api03-', 'Zx9QwErTyUiOpAsDfGhJkLzXcVbNm1234567890');
const 가짜메일 = 이어('bat.erdene', '@', 'gmail.com');
const 가짜전화 = 이어('010-', '6372-', '1948');
const 띄운전화 = 이어('010 ', '6372 ', '1948');

// ── 오탐 방지 ───────────────────────────────────────────────────────────────

const 오탐아님 = [
  ['한국어 + 기술 이름 · 고유명사', 'Playwright와 GitHub Actions로 API 시험을 돌렸고, SYNK WORLD 화면은 GPT 6.2와 Claude Fable 5.2로 검수했습니다. Windows의 Electron 앱 JSON 설정도 바꿨습니다.'],
  ['코드 블록 위주 답', '고친 코드입니다.\n```js\n// Return the list when the cache is empty and the user is signed in\nfunction load(user) {\n  if (!user) throw new Error("You must be signed in to do this");\n  return cache.get(user.id) ?? [];\n}\n```\n위처럼 바꿨습니다.'],
  ['펜스 없는 에러 로그 인용', '시험이 실패했어요.\nTypeError: Cannot read properties of undefined (reading \'map\')\n    at render (tools/x.js:10:5)\n    at Object.<anonymous> (tests/a.test.js:3:1)\n원인은 빈 배열이라 고쳤습니다.'],
  ['파일 경로 · 주소 다수', '바꾼 파일은 tools/공개검사.js, D:\\SYNK-worktrees\\SYNK-appsscript\\a\\b.md, ./docs/회고/장부.md, /home/user/.config/app/settings.json이고 참고는 https://docs.github.com/en/actions/using-workflows/about-workflows 입니다.'],
  ['짧은 영문 머리 + 한국어 본문', '## Summary\n\n- 공개 검사에 미발표 공모작 규칙을 더했습니다.\n- 시험 9개가 모두 통과했습니다.\n\n## Next Steps\n\n네온이 확인한 뒤 올립니다.'],
  ['인라인 코드 속 영어', '`npm run build -- --watch` 대신 `node tools/발표물빌드.js --check if the output is stale`를 돌리면 됩니다.'],
  ['명령 줄과 CLI 플래그', '다음 명령으로 확인했습니다.\n$ node --test tests/a.test.js --test-name-pattern="should keep the list when it is empty"\ngit push origin master --force-with-lease\n결과는 통과입니다.'],
  ['펜스 없는 JSON', '설정은 이렇게 두었습니다.\n{\n  "description": "This is the default value that will be used when the user has no setting",\n  "enabled": true\n}\n위 값이 기본입니다.'],
  ['겹낫표 · 큰따옴표 인용', '유호님이 말씀하신 「Make it work, make it right, make it fast」처럼, 커밋 메시지도 "fix: handle the empty list when the cache is cold"로 남겼습니다.'],
  ['기술 이름 표', '| 도구 | 쓰임 |\n|---|---|\n| Playwright | 화면 시험 |\n| GitHub Actions | CI 실행 |\n| Hugging Face Inference API | 요약 |'],
  ['전치사만 든 제품 기능 이름', 'Sign in with Google, Add to Home Screen, Share to Instagram Stories 기능을 넣었습니다.'],
  ['이름표 A~D', '검수자 넷(Claude A~D, GPT A~B)이 모두 그대로라고 봤습니다.'],
  ['코드만 있는 답', '```diff\n- the old line that we will remove from the file\n+ the new line that we have added\n```'],
  ['빈 글', ''],
  ['XML 태그 속 알림 인용', '<system-reminder>This is a reminder that you should check the tasks.</system-reminder>\n작업을 이어서 하겠습니다.'],
];

for (const [이름, 글] of 오탐아님) {
  test(`오탐 아님: ${이름}`, () => {
    const r = 판정(글);
    assert.equal(r.유출, false, JSON.stringify(r));
    assert.equal(r.갈래, null);
    assert.equal(r.발췌, '');
  });
}

// ── 유출 탐지 ───────────────────────────────────────────────────────────────

const 유출 = [
  ['전면 영어 답', 'Done. All 42 tests pass now and the build is green, so I will move on to the next task.', '전면영어'],
  ['짧은 영어 중간 보고', 'Now let me check the actual state in the shared work copy.', '전면영어'],
  ['한국어 뒤 영어 문단', '수정했습니다. 시험도 통과했습니다.\n\nI also updated the deploy script so that it skips the security gate until we have customers. The review step is still required for every video.', '혼합영어문장'],
  ['한 줄 안에 섞인 영어 문장', '공개 검사를 고쳤습니다 — and I think we should also add the same check to the release tool before it ships.', '혼합영어문장'],
  ['영어 물음과 보기', '어떻게 할까요?\nShould I deploy this to the live server now?\n- Yes, deploy it now\n- No, wait for the review first', '영어선택지'],
  ['전부 영어인 선택지 질문', 'Which approach do you want?\n1. Keep the old parser and add a fallback\n2. Rewrite the parser from scratch', '영어선택지'],
  ['코드 블록 뒤 영어 설명', '```js\nconst a = 1;\n```\nThis change makes the loader skip files that are older than the cache, which is what we want here.', '전면영어'],
  ['비밀값이 섞인 영어 답', `I have saved the key ${가짜토큰} and the contact ${가짜메일} (${가짜전화}) in the config so the job can use them.`, '전면영어'],
];

for (const [이름, 글, 갈래] of 유출) {
  test(`유출 탐지: ${이름}`, () => {
    const r = 판정(글);
    assert.equal(r.유출, true, JSON.stringify(r));
    assert.equal(r.갈래, 갈래, JSON.stringify(r));
    assert.ok(r.발췌.length > 0 && [...r.발췌].length <= 120, r.발췌);
    assert.ok(r.영문단어수 >= 5);
    assert.ok(r.한글비율 >= 0 && r.한글비율 <= 1);
  });
}

test('유출 탐지: 발췌는 120자 이하이고 토큰 · 메일 · 전화 · 사용자 폴더를 가린다', () => {
  const r = 판정(`I have saved the key ${가짜토큰} and the contact ${가짜메일} (${가짜전화}) in the config so the job can use them.`);
  for (const 비밀 of [가짜토큰, 가짜메일, 가짜전화, 'Zx9QwErTy']) assert.ok(!r.발췌.includes(비밀), r.발췌);
  const 긴 = 판정(`${'This is a very long English sentence that keeps going and going. '.repeat(6)}`);
  assert.equal(긴.유출, true);
  assert.ok([...긴.발췌].length <= 120);
  assert.ok(!영어.비밀가리기(`see C:\\Users\\${'someone'}\\notes and ${os.homedir()}`).includes('someone'));
});

test('영어선택지: 물음 도구 글({선택지: true})은 짧은 영어 물음 · 보기도 세고, 한국어 물음은 세지 않는다', () => {
  assert.equal(판정('Which one should we use?\n- Playwright\n- Cypress', { 선택지: true }).갈래, '영어선택지');
  assert.equal(판정('- Use the new parser\n- Keep the old one', { 선택지: true }).갈래, '영어선택지');
  assert.equal(판정('어느 쪽으로 할까요?\n- Playwright로 시험\n- 손으로 확인', { 선택지: true }).유출, false);
});

test('자연어정제: 코드 · 주소 · 링크 주소 · 경로 · 플래그 · 태그 · 스택트레이스를 걷는다', () => {
  const s = 영어.자연어정제('설명 [문서](https://example.com/a) 와 `code here` 그리고 tools/a.js --flag <b>굵게</b>\n    at foo (x.js:1:2)\n```\nconst x = 1;\n```\n끝');
  assert.equal(s, '설명 [문서] 와 그리고 굵게\n끝');
});

// ── 문맥 분류 ───────────────────────────────────────────────────────────────

const 사 = (글) => ({ 종류: '사람', 글 });
const 답 = (글) => ({ 종류: '답', 글 });
const 현재 = { 종류: '답', 글: 'Now let me check the tests.' };

test('문맥분류: 여섯 갈래를 가른다', () => {
  assert.deepEqual(영어.문맥갈래, ['곁세션_전달', '백그라운드_알림', '문맥_압축_직후', '영어_질문_선택지', '정정_직후_재발', '일반']);
  assert.equal(영어.문맥분류([사('고쳐줘'), 답('네, 보겠습니다.'), { 종류: '곁세션', 글: '' }], 현재), '곁세션_전달');
  assert.equal(영어.문맥분류([사('고쳐줘'), 답('네.'), { 종류: '백그라운드', 글: '' }], 현재), '백그라운드_알림');
  assert.equal(영어.문맥분류([사('첫 말'), { 종류: '압축', 글: '' }, 사('이어서 해'), 답('이어 갑니다.')], 현재), '문맥_압축_직후');
  assert.equal(영어.문맥분류([사('고쳐줘'), 답('네.')], { 종류: '질문', 글: 'Which one?' }), '영어_질문_선택지');
  assert.equal(영어.문맥분류([사('고쳐줘'), 답('Done.'), 사('한국어로 말해줘')], 현재), '정정_직후_재발');
  assert.equal(영어.문맥분류([사('고쳐줘'), 답('네.'), 사('다음 것도 해줘')], 현재), '일반');
});

test('문맥분류: 정정 직후 재발은 정정 뒤 첫째 · 둘째 답까지이고, 세션 첫 지시문 속 「한국어로」는 정정이 아니다', () => {
  for (const 말 of ['한국어로 해', '한글로 써줘', '영어로 말하지 마', '영어 쓰지 마', 'Please answer in Korean']) {
    assert.equal(영어.문맥분류([사('시작'), 답('Done.'), 사(말)], 현재), '정정_직후_재발', 말);
  }
  assert.equal(영어.문맥분류([사('시작'), 답('Done.'), 사('한국어로 해'), 답('네, 알겠습니다.')], 현재), '정정_직후_재발', '둘째 답');
  assert.equal(영어.문맥분류([사('시작'), 답('Done.'), 사('한국어로 해'), 답('네.'), 답('보겠습니다.')], 현재), '일반', '셋째 답');
  assert.equal(영어.문맥분류([사('한국어로 대화한다. 이 작업을 해줘')], 현재), '일반', '첫 지시문');
  assert.equal(영어.문맥분류([사('시작'), 답('네.'), 사(`한국어로 보고한다. ${'긴 작업 지시 '.repeat(60)}`)], 현재), '일반', '긴 작업 지시');
});

test('문맥분류: 압축은 두 턴(사람 말 둘) 안까지만, 곁세션 · 알림은 마지막 답 글 이후에 있을 때만 본다', () => {
  assert.equal(영어.문맥분류([{ 종류: '압축', 글: '' }, 사('하나'), 답('네.'), 사('둘'), 답('네.'), 사('셋')], 현재), '일반');
  assert.equal(영어.문맥분류([사('하나'), { 종류: '백그라운드', 글: '' }, 답('확인했습니다.')], 현재), '일반');
  assert.equal(영어.문맥분류([사('하나'), 답('보낼게요.'), { 종류: '곁세션', 글: '' }, { 종류: '백그라운드', 글: '' }], 현재), '백그라운드_알림', '가장 가까운 것');
});

// ── 가짜 기록 세 종류 ───────────────────────────────────────────────────────

function 임시폴더(t, 이름) {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), `english-leak-${이름}-`));
  t.after(() => fs.rmSync(d, { recursive: true, force: true }));
  return d;
}
const jsonl = (행) => `${행.map((o) => JSON.stringify(o)).join('\n')}\n`;
function 쓰기(파일, 행) {
  fs.mkdirSync(path.dirname(파일), { recursive: true });
  fs.writeFileSync(파일, jsonl(행));
  return 파일;
}
const id = (n) => `bbbbbbbb-0000-0000-0000-${String(n).padStart(12, '0')}`;
const 시각 = new Date().toISOString();

// Claude 줄
const c사람 = (text) => ({ type: 'user', origin: { kind: 'human' }, message: { role: 'user', content: text }, timestamp: 시각 });
const c답 = (text) => ({ type: 'assistant', message: { role: 'assistant', content: [{ type: 'text', text }] }, timestamp: 시각 });
const c도구 = (name, input) => ({ type: 'assistant', message: { role: 'assistant', content: [{ type: 'tool_use', id: 'tu', name, input }] }, timestamp: 시각 });
const c결과 = () => ({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'tu', content: 'ok' }] }, timestamp: 시각 });
const c알림 = () => ({ type: 'user', origin: { kind: 'task-notification' }, message: { role: 'user', content: '<task-notification><status>completed</status></task-notification>' }, timestamp: 시각 });
const c압축 = () => [{ type: 'system', subtype: 'compact_boundary', content: 'Conversation compacted', timestamp: 시각 },
  { type: 'user', isCompactSummary: true, message: { role: 'user', content: 'This session is being continued from a previous conversation.' }, timestamp: 시각 }];
const c곁가지 = (text) => ({ ...c답(text), isSidechain: true });
const c합성 = () => ({ type: 'assistant', isApiErrorMessage: true, message: { model: '<synthetic>', content: [{ type: 'text', text: "You've hit your weekly limit and it resets at 7pm" }] }, timestamp: 시각 });

function 가짜기록짓기(t) {
  const 뿌리 = 임시폴더(t, 'logs');
  const 저장소 = path.join(뿌리, 'repo');
  fs.mkdirSync(저장소, { recursive: true });
  const 클로드 = path.join(뿌리, 'claude');
  const 코덱스 = path.join(뿌리, 'codex');
  const 제미나이 = path.join(뿌리, 'gemini');
  const 폴더 = path.join(클로드, 프로젝트폴더이름(저장소));

  // Claude 세션 1: 정정 직후 재발 · 곁세션 · 알림 · 압축 · 물음 도구 · 비밀값 · 곁가지 · 합성 답
  쓰기(path.join(폴더, `${id(1)}.jsonl`), [
    c사람('공개 검사를 고쳐줘'),
    c답('Let me look at the current check and the tests first.'),                     // 2 일반
    c사람('한국어로 말해줘'),
    c답('I will answer in Korean from now on, sorry about that.'),                     // 4 정정_직후_재발
    c답('네, 이제 한국어로 하겠습니다.'),
    c도구('Agent', { prompt: '검수해줘' }), c결과(),
    c답('The reviewer found two issues and I am fixing them now.'),                    // 8 곁세션_전달
    c알림(),
    c답(`The background job is done and the key ${가짜토큰} was saved for ${가짜메일}, call ${띄운전화} if it fails.`), // 10 백그라운드_알림
    ...c압축(),
    c사람('이어서 해'),
    c답('Continuing from where we left off with the public check.'),                   // 14 문맥_압축_직후
    c도구('AskUserQuestion', { questions: [{ question: 'Which option should we use for the release?', header: 'Release', options: [{ label: 'Ship it now', description: 'Deploy to the live server' }, { label: 'Wait for the review', description: 'Hold until checked' }] }] }), // 15 영어_질문_선택지
    c곁가지('This is a subagent line that we must not count at all.'),
    c합성(),
    c답('모두 고쳤습니다. Playwright와 GitHub Actions 시험이 통과했습니다.'),
  ]);
  // Claude 세션 2: 유출 없음
  쓰기(path.join(폴더, `${id(2)}.jsonl`), [c사람('정리해줘'), c답('정리했습니다. `node --test`로 확인했습니다.')]);

  // Codex 세션 3: 같은 답이 두 사건으로 겹쳐 와도 한 번만, 압축 · 에이전트 전달
  const 사건 = (type, payload) => ({ timestamp: 시각, type, payload });
  const 완료 = (item) => 사건('event_msg', { type: 'item_completed', item });
  쓰기(path.join(코덱스, 'sessions', '2026', '12', '06', `rollout-day-${id(3)}.jsonl`), [
    사건('session_meta', { id: id(3), cwd: 저장소, source: 'vscode' }),
    완료({ type: 'UserMessage', id: 'turn-1', content: [{ type: 'text', text: '시험을 고쳐줘' }] }),
    사건('event_msg', { type: 'agent_message', message: 'I am going to update the failing test and run it again.' }),
    완료({ type: 'AgentMessage', content: [{ type: 'Text', text: 'I am going to update the failing test and run it again.' }] }),
    사건('compacted', { message: 'summary' }),
    완료({ type: 'UserMessage', id: 'turn-2', content: [{ type: 'text', text: '계속' }] }),
    완료({ type: 'AgentMessage', content: [{ type: 'Text', text: 'The summary says we were fixing the parser, so I will continue with that.' }] }),
    사건('inter_agent_communication_metadata', { trigger_turn: true }),
    완료({ type: 'AgentMessage', content: [{ type: 'Text', text: 'The worker has finished and all of the tests are passing now.' }] }),
    완료({ type: 'AgentMessage', content: [{ type: 'Text', text: '모두 통과했습니다.' }] }),
  ]);
  // 다른 저장소의 Codex 세션은 세지 않는다
  쓰기(path.join(코덱스, 'sessions', '2026', '12', '06', `rollout-day-${id(4)}.jsonl`), [
    사건('session_meta', { id: id(4), cwd: `${저장소}-다른곳`, source: 'vscode' }),
    완료({ type: 'AgentMessage', content: [{ type: 'Text', text: 'This one belongs to another project and must not be counted.' }] }),
  ]);

  // Antigravity 세션 5: SYSTEM_MESSAGE 알림 직후 · 압축 · ask_question 도구
  const 홈 = path.join(제미나이, 'antigravity');
  const 단계 = (type, source, i, 덧) => ({ type, source, step_index: i, created_at: 시각, ...덧 });
  쓰기(path.join(홈, 'brain', id(5), '.system_generated', 'logs', 'transcript_full.jsonl'), [
    단계('USER_INPUT', 'USER_EXPLICIT', 0, { content: '<USER_REQUEST>\n화면을 고쳐줘\n</USER_REQUEST>' }),
    단계('PLANNER_RESPONSE', 'MODEL', 1, { content: '화면을 고치겠습니다.' }),
    단계('SYSTEM_MESSAGE', 'SYSTEM', 2, { content: '<SYSTEM_MESSAGE>Background command finished</SYSTEM_MESSAGE>' }),
    단계('PLANNER_RESPONSE', 'MODEL', 3, { content: 'The command has finished and the screen now renders without errors.' }),
    단계('PLANNER_RESPONSE', 'MODEL', 4, { content: '확인했습니다.', tool_calls: [{ name: 'ask_question', args: { Question: 'Do you want me to deploy the new screen now?', Options: ['Yes, deploy it', 'No, not yet'] } }] }),
  ]);
  const { DatabaseSync } = require('node:sqlite');
  const db = new DatabaseSync(path.join(홈, 'conversation_summaries.db'));
  try {
    db.exec('CREATE TABLE conversation_summaries(conversation_id TEXT, workspace_uris TEXT, parent_conversation_id TEXT)');
    db.prepare('INSERT INTO conversation_summaries VALUES (?, ?, ?)').run(id(5), JSON.stringify([pathToFileURL(저장소).href]), '');
  } finally { db.close(); }

  const env = { ...process.env, SYNK_회고_기록폴더: 클로드, SYNK_코덱스_홈: 코덱스, SYNK_제미나이_홈: 제미나이 };
  for (const k of ['SYNK_RETRO_PROJECTS', 'SYNK_RETRO_CODEX_HOME', 'SYNK_RETRO_GEMINI_HOME', 'CODEX_HOME']) delete env[k];
  return { 저장소, 클로드, 코덱스, 제미나이, env, 클로드파일: path.join(폴더, `${id(1)}.jsonl`) };
}

const 돌리기 = (판, ...args) => spawnSync(process.execPath, [도구경로, '--저장소', 판.저장소, ...args], { encoding: 'utf8', env: 판.env });

test('기록분석: Claude 가짜 기록에서 여섯 문맥을 줄 번호와 함께 가르고 곁가지 · 합성 답은 세지 않는다', (t) => {
  const 판 = 가짜기록짓기(t);
  const r = 영어.기록분석(판.클로드파일);
  assert.equal(r.형식, 'Claude');
  assert.deepEqual(r.유출.map((x) => [x.줄, x.문맥]), [
    [2, '일반'], [4, '정정_직후_재발'], [8, '곁세션_전달'], [10, '백그라운드_알림'], [14, '문맥_압축_직후'], [15, '영어_질문_선택지'],
  ]);
  assert.equal(r.유출.find((x) => x.줄 === 15).갈래, '영어선택지');
  assert.equal(r.답수, 8);
  const 글 = JSON.stringify(r);
  assert.ok(!글.includes(가짜토큰) && !글.includes(가짜메일) && !글.includes('subagent line') && !글.includes('weekly limit'), 글);
});

test('CLI --json: Claude · Codex · Antigravity 세 기록을 이 저장소 것만 세고 비밀값을 싣지 않는다', (t) => {
  const 판 = 가짜기록짓기(t);
  const c = 돌리기(판, '--json');
  assert.equal(c.status, 0, c.stderr);
  const r = JSON.parse(c.stdout);
  assert.equal(r.세션수, 4, '다른 저장소 Codex 세션은 빠진다');
  assert.deepEqual(r.AI별, { claude: 6, codex: 3, antigravity: 2 });
  assert.equal(r.유출수, 11);
  assert.equal(r.정정직후재발, 1);
  assert.deepEqual(r.문맥별, { 곁세션_전달: 2, 백그라운드_알림: 2, 문맥_압축_직후: 2, 영어_질문_선택지: 2, 정정_직후_재발: 1, 일반: 2 });
  assert.deepEqual(r.AI문맥.codex, { 곁세션_전달: 1, 백그라운드_알림: 0, 문맥_압축_직후: 1, 영어_질문_선택지: 0, 정정_직후_재발: 0, 일반: 1 });
  assert.deepEqual(r.AI문맥.antigravity, { 곁세션_전달: 0, 백그라운드_알림: 1, 문맥_압축_직후: 0, 영어_질문_선택지: 1, 정정_직후_재발: 0, 일반: 0 });
  assert.equal(r.세션[0].세션, id(1), '정정 직후 재발이 있는 세션이 먼저');
  assert.equal(r.세션[0].AI, 'Claude');
  for (const s of r.세션) for (const x of s.사례) assert.ok(Number.isInteger(x.줄) && x.발췌 && x.문맥 && x.갈래);
  for (const 비밀 of [가짜토큰, 가짜메일, 띄운전화, 판.저장소, os.homedir(), 'another project']) assert.ok(!c.stdout.includes(비밀), 비밀);
});

test('CLI 글 출력 · --ai 거르기 · --파일 하나 · 인자 오류', (t) => {
  const 판 = 가짜기록짓기(t);
  const 글 = 돌리기(판);
  assert.equal(글.status, 0, 글.stderr);
  assert.match(글.stdout, /^\[영어 유출\] 최근 14일, 세션 4개의 답 \d+개 가운데 유출 11건 \(정정 직후 재발 1건\)/);
  assert.match(글.stdout, /AI별: Claude 6, Codex 3, Antigravity 2/);
  assert.match(글.stdout, /정정_직후_재발 1/);
  assert.match(글.stdout, new RegExp(`Claude ${id(1)} — 유출 6건`));
  assert.match(글.stdout, /줄 4, 정정_직후_재발, 전면영어: I will answer in Korean/);
  assert.ok(!글.stdout.includes(가짜토큰) && !글.stdout.includes(가짜메일));
  assert.match(글.stdout, /\[전화\]/, '정제 뒤에도 남는 전화번호는 발췌에서 가린다');
  assert.ok(!글.stdout.includes(띄운전화));

  const 코덱스만 = JSON.parse(돌리기(판, '--json', '--ai', 'codex').stdout);
  assert.deepEqual(코덱스만.AI별, { codex: 3 });
  assert.equal(코덱스만.세션수, 1);

  const 하나 = JSON.parse(돌리기(판, '--json', '--파일', 판.클로드파일).stdout);
  assert.equal(하나.세션수, 1);
  assert.equal(하나.유출수, 6);

  const 틀림 = 돌리기(판, '--ai', 'gpt');
  assert.equal(틀림.status, 2);
  assert.match(틀림.stderr, /--ai는 claude/);
  assert.equal(돌리기(판, '--일수', '0').status, 2);
});

test('사건뽑기 · 형식짐작: 세 형식의 첫 줄과 어댑터 재사용', () => {
  assert.equal(영어.형식짐작(JSON.stringify({ type: 'session_meta', payload: {} })), 'Codex');
  assert.equal(영어.형식짐작(JSON.stringify({ type: 'USER_INPUT', source: 'USER_EXPLICIT', step_index: 0 })), 'Antigravity');
  assert.equal(영어.형식짐작(JSON.stringify({ type: 'user', origin: { kind: 'human' } })), 'Claude');
  assert.deepEqual(영어.사건뽑기({ type: 'event_msg', payload: { type: 'agent_message', message: 'hi there' } }, 'Codex'), [{ 종류: '답', 글: 'hi there' }]);
  assert.deepEqual(영어.사건뽑기({ type: 'USER_INPUT', source: 'USER_EXPLICIT', content: '<USER_REQUEST>\n안녕\n</USER_REQUEST>' }, 'Antigravity'), [{ 종류: '사람', 글: '\n안녕\n' }]);
  assert.deepEqual(영어.사건뽑기({ type: 'user', origin: { kind: 'peer' }, message: { content: 'from peer' } }), [{ 종류: '곁세션', 글: '' }]);
});

// ── 공식 교차 검수 지적(12-06) 회귀 시험 ─────────────────────────────────────

test('GA3: 정제가 키 이름을 지우기 전에 key=value 비밀값을 먼저 가린다', () => {
  const 값1 = 이어('juniper', 'lake');
  const 값2 = 이어('mysecret', 'value123');
  const r = 판정(`I have updated the config with client_secret=${값1} and api_key=${값2} so the job can sign in now.`);
  assert.equal(r.유출, true, JSON.stringify(r));
  for (const 비밀 of [값1, 값2]) assert.ok(!r.발췌.includes(비밀), r.발췌);
  assert.match(r.발췌, /\[지움\]/);
});

test('GA5: --파일 이름에 든 메일은 세션 ID에서 가린다(글 출력 · --json 모두)', (t) => {
  const 판 = 가짜기록짓기(t);
  const 메일이름 = 이어('sample', '@', 'example.com');
  const 파일 = path.join(임시폴더(t, 'named'), `${메일이름}.jsonl`);
  fs.copyFileSync(판.클로드파일, 파일);
  for (const 덧 of [[], ['--json']]) {
    const c = 돌리기(판, '--파일', 파일, ...덧);
    assert.equal(c.status, 0, c.stderr);
    assert.ok(!c.stdout.includes(메일이름), c.stdout);
    assert.match(c.stdout, /\[메일\]/);
  }
  assert.equal(JSON.parse(돌리기(판, '--json').stdout).세션[0].세션, id(1), '세션 UUID는 그대로');
});

test('GA9: Claude가 도구 호출 앞뒤로 같은 영어 문장을 두 번 보내면 두 건 모두 센다(겹침 제거는 Codex만)', (t) => {
  const 파일 = 쓰기(path.join(임시폴더(t, 'dup'), `${id(9)}.jsonl`), [
    c사람('파일을 봐줘'),
    c답('Let me check the file and the tests now.'),
    c도구('Read', { file_path: 'a.js' }), c결과(),
    c답('Let me check the file and the tests now.'),
  ]);
  const r = 영어.기록분석(파일);
  assert.deepEqual(r.유출.map((x) => x.줄), [2, 5]);
  assert.equal(r.답수, 2);
});

test('GA10: Codex request_user_input_async의 questions[].title도 영어_질문_선택지로 잡는다', (t) => {
  const 사건 = (type, payload) => ({ timestamp: 시각, type, payload });
  const 인자 = { questions: [{ title: 'Choose how to proceed?', options: [{ label: 'Keep going with the plan' }] }] };
  assert.deepEqual(영어.사건뽑기(사건('response_item', { type: 'function_call', name: 'request_user_input_async', arguments: JSON.stringify(인자) }), 'Codex'),
    [{ 종류: '질문', 글: 'Choose how to proceed?\n- Keep going with the plan' }]);
  const 파일 = 쓰기(path.join(임시폴더(t, 'codexq'), 'rollout.jsonl'), [
    사건('session_meta', { id: id(10), cwd: '/tmp/x', source: 'vscode' }),
    사건('response_item', { type: 'function_call', name: 'request_user_input_async', arguments: JSON.stringify({ questions: [{ title: 'Choose how to proceed?' }] }) }),
  ]);
  const r = 영어.기록분석(파일);
  assert.equal(r.형식, 'Codex');
  assert.deepEqual(r.유출.map((x) => [x.문맥, x.갈래]), [['영어_질문_선택지', '영어선택지']]);
});

test('GA11: 한국어 안내 뒤 영어 보기 둘 이상은 영어선택지, 이름 · 경로 목록은 아니다', () => {
  const r = 판정('선택해 주세요.\n- Use the new parser\n- Keep the old one');
  assert.equal(r.갈래, '영어선택지', JSON.stringify(r));
  assert.equal(판정('다음 도구를 씁니다.\n- Playwright Test Runner\n- GitHub Actions Workflow').유출, false);
});

test('GA12: 화면 문구를 한국어로 바꾸라는 지시는 정정이 아니고, 한국어로 대답하라는 말은 정정이다', () => {
  assert.equal(영어.문맥분류([사('시작'), 답('Done.'), 사('이 버튼 이름을 한국어로 바꿔줘')], 현재), '일반');
  assert.equal(영어.문맥분류([사('시작'), 답('Done.'), 사('메뉴 제목도 한국어로 번역해 줘')], 현재), '일반');
  assert.equal(영어.문맥분류([사('시작'), 답('Done.'), 사('한국어로 대답해 줘')], 현재), '정정_직후_재발');
  assert.equal(영어.문맥분류([사('시작'), 답('Done.'), 사('한국어로')], 현재), '정정_직후_재발');
  assert.equal(영어.문맥분류([사('시작'), 답('Done.'), 사('버튼은 한국어로 바꾸고, 대답도 한국어로 해줘')], 현재), '정정_직후_재발');
  assert.equal(영어.정정인가('Please reply in Korean'), true);
  assert.equal(영어.정정인가('이 화면 텍스트를 한국어로 표시해줘'), false);
});

test('GA13: 압축 뒤 첫째 · 둘째 사람 말의 답은 문맥_압축_직후, 셋째는 일반', () => {
  const 압 = { 종류: '압축', 글: '' };
  assert.equal(영어.문맥분류([압, 사('하나'), 답('네.'), 사('둘')], 현재), '문맥_압축_직후');
  assert.equal(영어.문맥분류([압, 사('하나')], 현재), '문맥_압축_직후');
  assert.equal(영어.문맥분류([압, 사('하나'), 답('네.'), 사('둘'), 답('네.'), 사('셋')], 현재), '일반');
});

test('GA14: JSON 문자열 값 속 괄호는 깊이에 세지 않아 뒤 영어 설명을 놓치지 않는다', () => {
  assert.equal(영어.자연어정제('{"template":"{"}\nNow I will check the next file.'), 'Now I will check the next file.');
  const r = 판정('{"template":"{"}\nNow I will check the next file.');
  assert.equal(r.갈래, '전면영어', JSON.stringify(r));
  assert.equal(영어.자연어정제('{\n  "a": "}\\"]",\n  "b": "x"\n}\n끝'), '끝');
});

test('GA15: 제목 한 줄과 Antigravity 시스템 알림 껍데기는 유출이 아니다', () => {
  assert.equal(판정('## The Story of the Moon').유출, false);
  assert.equal(판정('The following is a <SYSTEM_MESSAGE> not actually sent by the user. It is provided by the system as important information to pay attention to.\n확인했습니다.').유출, false);
  assert.equal(판정('## The Story of the Moon\nI will rewrite this section so that it reads better.').갈래, '전면영어');
});

// ── 공식 교차 검수 둘째 판 지적(12-06 r2) 회귀 시험 ───────────────────────────

test('GA1 r2: 인라인 코드 속 비밀값을 가려도 닫는 백틱이 남아 뒤 코드 조각까지 발췌에서 빠진다', () => {
  const 옛값 = 이어('old', 'value');
  const 새값 = 이어('new', 'value');
  const 글 = `I will replace \`client_secret=${옛값}\` with \`${새값}\` before I run the job.`;
  assert.equal(영어.비밀가리기(글), `I will replace \`client_secret=[지움]\` with \`${새값}\` before I run the job.`);
  const r = 판정(글);
  assert.equal(r.유출, true, JSON.stringify(r));
  assert.ok(!r.발췌.includes(옛값) && !r.발췌.includes(새값), r.발췌);
  // 바깥 열쇠 뒤에 인라인 코드로 적은 값은 조각째 가린다
  const 값 = 이어('hunter', '2abc');
  assert.ok(!영어.비밀가리기(`password: \`${값}\` 입니다`).includes(값));
});

test('GA4 r2: 가린 자리도 낱말 하나로 세어 password reset 문장을 전면영어로 잡고, 발췌에는 [지움]만 남긴다', () => {
  const r = 판정('We need a password reset.');
  assert.equal(r.갈래, '전면영어', JSON.stringify(r));
  assert.ok(!/xredacted/.test(r.발췌), r.발췌);
  const 값 = 이어('juniper', 'lake');
  const r2 = 판정(`Set client_secret=${값} and run it now please.`);
  assert.equal(r2.유출, true, JSON.stringify(r2));
  assert.ok(!r2.발췌.includes(값) && !/xredacted/.test(r2.발췌), r2.발췌);
  assert.match(r2.발췌, /\[지움\]/);
});

test('GA10 r2: UUID를 로컬파트로 쓴 메일 이름은 통째로 [메일]이 되고, 일반 세션 UUID는 그대로다', (t) => {
  const 판 = 가짜기록짓기(t);
  const uuid = '550e8400-e29b-41d4-a716-446655440000';
  const 폴더 = 임시폴더(t, 'uuidmail');
  const 메일파일 = path.join(폴더, `${uuid}${이어('@', 'example.com')}.jsonl`);
  const 세션파일 = path.join(폴더, `${uuid}.jsonl`);
  fs.copyFileSync(판.클로드파일, 메일파일);
  fs.copyFileSync(판.클로드파일, 세션파일);
  for (const 덧 of [[], ['--json']]) {
    const c = 돌리기(판, '--파일', 메일파일, ...덧);
    assert.equal(c.status, 0, c.stderr);
    assert.ok(!c.stdout.includes('example.com') && !c.stdout.includes(uuid), c.stdout);
    assert.match(c.stdout, /\[메일\]/);
  }
  const 하나 = JSON.parse(돌리기(판, '--json', '--파일', 세션파일).stdout);
  assert.equal(하나.세션[0].세션, uuid);
});

test('GA5 r2: 한국어 안내 뒤 영어 책 · 작품 제목 목록은 영어선택지가 아니다', () => {
  assert.equal(판정('참고 자료입니다.\n- The Great Gatsby\n- The Lord of the Rings').유출, false);
  assert.equal(판정('선택해 주세요.\n- Use the new parser\n- Keep the old one').갈래, '영어선택지');
});

test('GA6 r2: 「한국어로만.」 단독도 정정이다', () => {
  assert.equal(영어.정정인가('한국어로만.'), true);
  assert.equal(영어.정정인가('한국어로만'), true);
  assert.equal(영어.문맥분류([사('시작'), 답('Done.'), 사('한국어로만.')], 현재), '정정_직후_재발');
});

test('GA7 r2: 번역 지시는 문장 안에서만 걷어 가운데 정정을 지우지 않는다', () => {
  const 글 = '버튼은 그대로 두고, 답변은 한국어로 해줘. 메뉴는 한국어로 바꿔줘.';
  assert.equal(영어.정정인가(글), true);
  assert.equal(영어.문맥분류([사('시작'), 답('Done.'), 사(글)], 현재), '정정_직후_재발');
  assert.equal(영어.정정인가('이 버튼 이름을 한국어로 바꿔줘.'), false);
  assert.equal(영어.문맥분류([사('시작'), 답('Done.'), 사('이 버튼 이름을 한국어로 바꿔줘.')], 현재), '일반');
});

// ── 공식 교차 검수 셋째 판 지적(12-06 r3) 회귀 시험 ───────────────────────────

test('GA1 r3: 백틱 안 열쇠(`client_secret=`) 바로 뒤 바깥 값도 가린다', () => {
  const 값 = 이어('dummy', 'value');
  const 글 = `Set \`client_secret=\`${값} and run the job.`;
  assert.equal(영어.비밀가리기(글), 'Set `client_secret=`[지움] and run the job.');
  const r = 판정(글);
  assert.equal(r.유출, true, JSON.stringify(r));
  assert.ok(!r.발췌.includes(값), r.발췌);
});

test('GA8 r3: 입력에 보충 사용자 영역 글자가 있어도 코드 조각 보호를 건너뛰지 않는다', () => {
  const 옛값 = 이어('old', 'value');
  const 새값 = 이어('new', 'value');
  for (const 앞 of ['\u{F0001}', '', '']) {
    const 글 = `${앞} I will replace \`client_secret=${옛값}\` with \`${새값}\` before I run the job.`;
    assert.equal(영어.비밀가리기(글), `${앞} I will replace \`client_secret=[지움]\` with \`${새값}\` before I run the job.`);
    const r = 판정(글);
    assert.equal(r.유출, true, JSON.stringify(r));
    assert.ok(!r.발췌.includes(옛값) && !r.발췌.includes(새값), r.발췌);
  }
});

test('GA6 r3: 가린 자리는 이웃 영어 낱말과 붙지 않고 발췌에서 [전화]로 돌아온다', () => {
  const r = 판정('Call 010-0000-0000ext. 123 if you need help.');
  assert.equal(r.유출, true, JSON.stringify(r));
  assert.ok(!/xredacted/.test(r.발췌), r.발췌);
  assert.match(r.발췌, /\[전화\] ?ext/);
});

test('GA7 · GA12 r3: UUID 끝 16진 조각은 전화가 아니고, 한글 로컬파트 메일은 가린다', (t) => {
  assert.equal(영어.연락처가리기('id a01000000000'), 'id a01000000000');
  assert.equal(영어.연락처가리기(`${이어('민지', '@', 'example.com')} 로 보내`), '[메일] 로 보내');
  const 판 = 가짜기록짓기(t);
  const 폴더 = 임시폴더(t, 'r3names');
  const uuid = '550e8400-e29b-41d4-a716-a01000000000';
  const 세션파일 = path.join(폴더, `${uuid}.jsonl`);
  const 한글메일 = path.join(폴더, `${이어('민지', '@', 'example.com')}.jsonl`);
  const uuid메일 = path.join(폴더, `${이어('550e8400-e29b-41d4-a716-446655440000', '@', 'example.com')}.jsonl`);
  for (const f of [세션파일, 한글메일, uuid메일]) fs.copyFileSync(판.클로드파일, f);
  assert.equal(JSON.parse(돌리기(판, '--json', '--파일', 세션파일).stdout).세션[0].세션, uuid);
  for (const 파일 of [한글메일, uuid메일]) {
    for (const 덧 of [[], ['--json']]) {
      const c = 돌리기(판, '--파일', 파일, ...덧);
      assert.equal(c.status, 0, c.stderr);
      assert.ok(!c.stdout.includes('example.com') && !c.stdout.includes('민지'), c.stdout);
      assert.match(c.stdout, /\[메일\]/);
    }
  }
});

test('GA4 r3: Title Case여도 명령형 동사로 시작하는 영어 보기는 영어선택지이고, 관사로 시작하는 책 제목은 아니다', () => {
  assert.equal(판정('선택해 주세요.\n- Use the New Parser\n- Keep the Old One').갈래, '영어선택지');
  assert.equal(판정('참고 자료입니다.\n- The Great Gatsby\n- The Lord of the Rings').유출, false);
});

test('GA5 r3: 따옴표 안의 물음표는 문장을 끊지 않아 번역 지시를 정정으로 오인하지 않는다', () => {
  assert.equal(영어.정정인가('제목 “Ready?”를 한국어로 적어 넣어 주세요.'), false);
  assert.equal(영어.문맥분류([사('시작'), 답('Done.'), 사('제목 “Ready?”를 한국어로 적어 넣어 주세요.')], 현재), '일반');
  const 글 = '버튼은 그대로 두고, 답변은 한국어로 해줘. 메뉴는 한국어로 바꿔줘.';
  assert.equal(영어.정정인가(글), true);
  assert.equal(영어.문맥분류([사('시작'), 답('Done.'), 사(글)], 현재), '정정_직후_재발');
});
