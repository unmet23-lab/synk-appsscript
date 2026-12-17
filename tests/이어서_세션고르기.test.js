'use strict';
/* /이어서 스킬의 세션고르기 — 어떤 세션에 「이어서 해」를 보내고, 무엇을 바로 보관하고, 무엇을 건드리지 않는지. */
const test = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const 고르기 = require('../.claude/skills/이어서/세션고르기.cjs');

const 지금 = Date.parse('2026-10-20T10:30:00Z');
const 분 = 60 * 1000;
const 일 = 24 * 60 * 분;
const 만 = 10000;

let 번호 = 0;
function 새id() {
  번호 += 1;
  return `local_${String(번호).padStart(8, '0')}-0000-4000-8000-000000000000`;
}

function 기록(덧 = {}) {
  return {
    sessionId: 새id(),
    cliSessionId: `${String(번호).padStart(8, '0')}-1111-4111-8111-111111111111`,
    cwd: 'C:\\work\\repo',
    title: `세션 ${번호}`,
    isArchived: false,
    lastActivityAt: 지금 - 60 * 분,
    postTurnSummary: { status_category: 'review_ready', needs_action: '' },
    ...덧,
  };
}

const 사람 = (글, 시각 = 지금 - 61 * 분) => ({ type: 'user', timestamp: new Date(시각).toISOString(), message: { role: 'user', content: 글 } });
const 도구결과 = (글, 시각 = 지금 - 61 * 분) => ({
  type: 'user',
  timestamp: new Date(시각).toISOString(),
  message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 't1', content: 글 }] },
});
const 답 = (글, 시각 = 지금 - 60 * 분, 덧 = {}) => ({
  type: 'assistant',
  timestamp: new Date(시각).toISOString(),
  message: { role: 'assistant', content: [{ type: 'text', text: 글 }], stop_reason: 'end_turn' },
  ...덧,
});
const 도구부름 = (시각 = 지금 - 60 * 분) => ({
  type: 'assistant',
  timestamp: new Date(시각).toISOString(),
  message: { role: 'assistant', content: [{ type: 'tool_use', id: 't1', name: 'Bash', input: {} }], stop_reason: 'tool_use' },
});
const 보정 = "[Tool call interrupted: the session ended before this call's result was recorded]";

/* ── 원문 끝 ──────────────────────────────────────────────────────────── */

test('원문 끝: 한도·오류·재시작·멈춤·답없음·보통 끝을 가른다', () => {
  const k = (메시지) => 고르기.끝판정(메시지).종류;
  assert.equal(k([사람('해 줘'), 답("You've hit your session limit · resets 8:20pm (Asia/Seoul)", 지금, { isApiErrorMessage: true })]), '한도');
  assert.equal(k([사람('해 줘'), 답("You've hit your 5-hour limit · resets 9:50am (Asia/Seoul)", 지금, { isApiErrorMessage: true })]), '한도');
  assert.equal(k([답('Claude AI usage limit reached|1792000000', 지금, { isApiErrorMessage: true })]), '한도');
  assert.equal(k([답('API Error: 500 Internal server error', 지금, { isApiErrorMessage: true })]), '오류');
  assert.equal(k([도구부름(), 도구결과(보정), 답('No response requested.')]), '재시작');
  assert.equal(고르기.끝판정([도구부름(), 도구결과(보정), 답('No response requested.')]).보정, true, '보정 줄은 끝난 차례가 분명하다');
  assert.equal(고르기.끝판정([도구부름(), 도구결과(보정)]).보정, true);
  assert.equal(k([도구부름(), 도구결과('ok')]), '재시작', '도구 결과 뒤에 답이 없으면 차례 한가운데에서 끝난 것');
  assert.equal(고르기.끝판정([도구부름(), 도구결과('ok')]).보정, undefined);
  assert.equal(k([사람('해 줘'), 도구부름()]), '재시작', '도구를 부르다 끝난 것');
  assert.equal(k([도구부름(), 사람('[Request interrupted by user]')]), '멈춤');
  assert.equal(k([도구부름(), 도구결과('[Request interrupted by user for tool use]'), 답('No response requested.')]), '멈춤');
  assert.equal(k([답('끝났습니다'), 사람('<system-reminder>Linked sessions now</system-reminder>')]), '답없음');
  assert.equal(k([사람('해 줘'), 답('다 했습니다.')]), '끝남');
  assert.equal(k([]), '모름');
});

test('원문 끝: 멈춤 줄 뒤에 글이 이어졌으면 멈춤이 아니다(차례 중간에 글을 보낸 경우)', () => {
  const 판 = 고르기.끝판정([도구부름(), 사람('[Request interrupted by user]'), 사람('이것도 같이 해 줘'), 답('네, 같이 했습니다.')]);
  assert.equal(판.종류, '끝남');
});

/* 11-02 1481ae86·b596135f — 한도로 끊긴 뒤 곁 에이전트 실패 알림이 들어와 CLI가 0턴으로 넘겼다. */
const 실패알림 = (시각, 덧 = { origin: { kind: 'task-notification' } }) => ({
  type: 'user',
  timestamp: new Date(시각).toISOString(),
  ...덧,
  message: { role: 'user', content: '<task-notification>\n<task-id>a944ad53</task-id>\n<status>failed</status>\n</task-notification>' },
});

test('원문 끝: 한도·오류 응답 뒤에 작업 알림만 들어와 답 없이 끝났으면 그 오류를 앞오류로 단다', () => {
  const 한도 = 답("You've hit your session limit · resets 2:20am (Asia/Seoul)", 지금 - 5 * 분, { isApiErrorMessage: true });
  const 판 = 고르기.끝판정([사람('해 줘'), 한도, 실패알림(지금 - 4 * 분), 실패알림(지금 - 2 * 분)]);
  assert.equal(판.종류, '답없음');
  assert.equal(판.앞오류.종류, '한도');
  assert.match(판.앞오류.글, /session limit/);
  assert.equal(고르기.끝판정([한도, 실패알림(지금 - 2 * 분, {})]).앞오류.종류, '한도', 'origin 없이 글만 알림이어도 알림이다');
  const 오류 = 답('API Error: 500 Internal server error', 지금 - 5 * 분, { isApiErrorMessage: true });
  assert.equal(고르기.끝판정([오류, 실패알림(지금 - 2 * 분)]).앞오류.종류, '오류');
  assert.equal(고르기.끝판정([한도, 사람('이어서 해')]).앞오류, undefined, '사람 글에 답이 없는 것은 알림 뒤가 아니다');
  assert.equal(고르기.끝판정([한도, 실패알림(지금 - 3 * 분), 사람('이어서 해')]).앞오류, undefined);
  assert.equal(고르기.끝판정([답('다 했습니다.'), 실패알림(지금 - 2 * 분)]).앞오류, undefined, '보통 끝 뒤의 알림은 지금처럼 답없음');
  assert.equal(고르기.끝판정([실패알림(지금 - 2 * 분)]).앞오류, undefined, '앞을 못 읽었으면 모른다');
});

/* ── 끊김·상태 ────────────────────────────────────────────────────────── */

test('끊김: 앱 기록의 한도 오류, 지난 오류, Stop 표식, 앱 종료 표식', () => {
  const 한도기록 = 기록({ error: "You've hit your session limit · resets 8:30pm", errorAt: 지금 - 30 * 분, lastTurnCutShort: true });
  assert.equal(고르기.끊김(한도기록, undefined, 지금).종류, '한도');

  const 지난오류 = 기록({ error: 'API Error', errorAt: 지금 - 50 * 분 });
  assert.equal(고르기.끊김(지난오류, { 종류: '끝남', 시각: 지금 - 10 * 분 }, 지금), null, '오류 뒤에 보통 끝난 차례가 있으면 지난 오류');

  const 오래된오류 = 기록({ error: 'API Error', errorAt: 지금 - 8 * 일 });
  assert.equal(고르기.끊김(오래된오류, { 종류: '끝남', 시각: 지금 - 8 * 일 }, 지금), null, '7일 넘은 오류는 앱도 실패로 안 띄운다');

  const 멈춤판 = { 종류: '멈춤', 시각: 지금 - 30 * 분 };
  assert.equal(고르기.끊김(기록({ lastTurnCutShort: true }), 멈춤판, 지금).종류, '멈춤');
  assert.equal(고르기.끊김(기록({}), 멈춤판, 지금).종류, '재시작', '앱 표식 없는 멈춤 줄은 앱이 스스로 끊은 것');

  const 오류뒤Stop = 기록({ error: 'API Error: overloaded', errorAt: 지금 - 40 * 분, lastTurnCutShort: true });
  assert.equal(고르기.끊김(오류뒤Stop, 멈춤판, 지금).종류, '멈춤', '오류보다 늦은 Stop이 이긴다');

  assert.equal(고르기.끊김(기록({ interruptedByQuitAt: 지금 - 5 * 분 }), { 종류: '끝남', 시각: 지금 - 6 * 분 }, 지금).종류, '재시작');
  const 권한대기 = 고르기.끊김(기록({ interruptedByQuitAt: 지금 - 5 * 분, interruptedAwaitingPerson: true }), undefined, 지금);
  assert.equal(권한대기.종류, '멈춤', '앱 종료 때 권한·대화 상자를 기다리던 세션은 앱도 사람이 열 때까지 둔다');
  assert.equal(권한대기.원인, '종료 때 권한·대화 상자 대기');
  /* Esc·Stop은 원문에 멈춤 줄을 안 남기기도 한다(10-20 4/4) — 로그로 까닭을 모르면 표식만으로 깨우지 않는다. */
  assert.equal(고르기.끊김(기록({ lastTurnCutShort: true }), { 종류: '끝남', 시각: 지금 - 6 * 분 }, 지금).종류, '불명');
  assert.equal(고르기.끊김(기록({ lastTurnCutShort: true }), { 종류: '재시작', 시각: 지금 - 6 * 분 }, 지금).종류, '불명');
  assert.equal(고르기.끊김(기록({ lastTurnCutShort: true }), undefined, 지금).종류, '불명', '원문 없이 표식만 있으면 Stop인지 모른다');
  assert.equal(고르기.끊김(기록({ lastTurnCutShort: true }), { 종류: '모름' }, 지금).종류, '불명');
  assert.equal(고르기.끊김(기록({ postTurnSummary: { status_category: 'failed' } }), undefined, 지금).종류, '오류');
  assert.equal(고르기.끊김(기록({}), { 종류: '끝남', 시각: 지금 - 6 * 분 }, 지금), null);
});

test('끊김: 한도 뒤 작업 알림만 받고 답 없이 끝난 세션은 앱 표식이 켜져도 한도로 깨운다(그 차례의 Stop은 이긴다)', () => {
  const 알림뒤 = { 종류: '답없음', 시각: 지금 - 2 * 분, 앞오류: { 종류: '한도', 글: "You've hit your session limit" } };
  const k = 고르기.끊김(기록({ lastTurnCutShort: true }), 알림뒤, 지금);
  assert.equal(k.종류, '한도');
  assert.equal(k.글, "You've hit your session limit");
  assert.equal(고르기.끊김(기록({}), 알림뒤, 지금).종류, '한도', '표식이 꺼져 있어도 답없음보다 한도가 정확한 까닭이다');
  const Stop = { 의도: { 원인: 'Stop', 시각: 지금 - 1 * 분 } };
  assert.equal(고르기.끊김(기록({ lastTurnCutShort: true }), 알림뒤, 지금, Stop).원인, 'Stop');
  assert.equal(고르기.끊김(기록({ lastTurnCutShort: true }), { 종류: '답없음', 시각: 지금 - 2 * 분 }, 지금).종류, '불명', '앞오류 없는 답없음은 지금처럼');
  const 세션 = 기록({ lastTurnCutShort: true });
  const r = 고르기.나누기([세션], new Map([[세션.sessionId, 알림뒤]]), { self: 'x', busy: [], 지금 });
  assert.equal(r.보냄[0].id, 세션.sessionId);
  assert.equal(r.보냄[0].이유, '사용량 한도로 끊김');
});

test('끊김: 앱 로그의 멈춤 원인 — Stop·Esc·다른 세션은 멈춤, 일하다 앱 종료로 끊긴 것은 재시작', () => {
  const 표식기록 = () => 기록({ lastTurnCutShort: true });
  const 도구중 = { 종류: '재시작', 시각: 지금 - 30 * 분 };
  const Esc = { 의도: { 원인: 'Esc', 시각: 지금 - 29 * 분 } };
  const k = 고르기.끊김(표식기록(), 도구중, 지금, Esc);
  assert.equal(k.종류, '멈춤');
  assert.equal(k.원인, 'Esc');
  assert.equal(고르기.끊김(기록({}), 도구중, 지금, Esc).종류, '재시작', '앱 표식이 꺼져 있으면(멈춘 뒤 새 차례가 잘 끝남) 로그의 Esc는 지난 일이다');
  assert.equal(
    고르기.끊김(표식기록(), 도구중, 지금, { 의도: { 원인: 'Esc', 시각: 지금 - 90 * 분 } }).종류,
    '불명',
    '그 차례보다 앞선 Esc는 이 차례의 원인이 아니다',
  );
  /* Esc로 멈춘 세션을 나중에 앱이 다시 띄우면 CLI가 보정 줄을 붙인다 — 보정 줄 앞의 실제 시각으로 맞춘다. */
  const 보정끝 = { 종류: '재시작', 보정: true, 시각: 지금 - 2 * 분, 앞시각: 지금 - 30 * 분 };
  assert.equal(고르기.끊김(표식기록(), 보정끝, 지금, Esc).종류, '멈춤');
  /* Stop하고 한참 뒤 앱을 껐다 — 앱 종료 줄이 더 늦어도 Stop이 그 차례의 원인이다. */
  const Stop뒤종료 = { 의도: { 원인: 'Stop', 시각: 지금 - 29 * 분 }, 종료: { 시각: 지금 - 5 * 분 } };
  assert.equal(고르기.끊김(표식기록(), 도구중, 지금, Stop뒤종료).원인, 'Stop');
  /* 일하던 세션이 앱 종료로 끊김 — 앱이 표식을 켜도 깨운다. */
  assert.equal(고르기.끊김(표식기록(), 도구중, 지금, { 종료: { 시각: 지금 - 25 * 분 } }).종류, '재시작');
  assert.equal(고르기.끊김(표식기록(), 도구중, 지금, { 종료: { 시각: 지금 - 25 * 분 } }).확정, true);
  const 종료멈춤줄 = { 종류: '멈춤', 시각: 지금 - 30 * 분 };
  assert.equal(고르기.끊김(표식기록(), 종료멈춤줄, 지금, { 종료: { 시각: 지금 - 30 * 분 + 20 * 1000 } }).종류, '재시작', '멈춤 줄이 앱 종료 때 찍혔다');
  assert.equal(고르기.끊김(표식기록(), 종료멈춤줄, 지금, { 종료: { 시각: 지금 - 5 * 분 } }).종류, '멈춤', '한참 뒤의 앱 종료는 그 멈춤 줄의 원인이 아니다');
  assert.equal(고르기.끊김(기록({}), { 종류: '끝남', 시각: 지금 - 30 * 분 }, 지금, { 종료: { 시각: 지금 - 5 * 분 } }), null, '쉬던 세션의 앱 종료 줄은 끊김이 아니다');
  const 끝들 = new Map();
  const 세션 = 표식기록();
  끝들.set(세션.sessionId, 도구중);
  const r = 고르기.나누기([세션], 끝들, { self: 'x', busy: [], 지금, 멈춤들: new Map([[세션.sessionId, Esc]]) });
  assert.equal(r.직접멈춤[0].이유, 'Esc로 멈춤(컴퓨터 사용)');
});

test('로그읽기: 로그인 줄과 세션별 마지막 의도한 멈춤·앱 종료를 따로 뽑는다', (t) => {
  const 바탕 = fs.mkdtempSync(path.join(os.tmpdir(), '이어서-'));
  t.after(() => fs.rmSync(바탕, { recursive: true, force: true }));
  const A = 'local_aaaaaaaa-0000-4000-8000-000000000000';
  const B = 'local_bbbbbbbb-0000-4000-8000-000000000000';
  const C = 'local_cccccccc-0000-4000-8000-000000000000';
  const 계정 = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
  const 조직 = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
  const 로그 = path.join(바탕, 'main.log');
  fs.writeFileSync(
    로그,
    [
      `2026-10-20 18:40:00 [info] LocalSessions.interrupt: sessionId=${A}`,
      `2026-10-20 18:40:00 [info] Interrupting session ${A}`,
      `2026-10-20 18:50:00 [info] Interrupting session ${C}`,
      `2026-10-20 19:22:00 [info] beforeQuit: handler is not yet run, preventing quit and cleaning things up`,
      `2026-10-20 19:22:00 [info] Running onQuitCleanup: mcp-shutdown`,
      `2026-10-20 19:22:00 [info] Stopping session ${A}`,
      `2026-10-20 19:22:00 [info] Stopping session ${B}`,
      `2026-10-20 19:23:16 [info] [LocalSessionManager] Initialization succeeded — accountId=${계정}, orgId=${조직}, existingSessions=0`,
      `2026-10-20 19:31:36 [info] [cu-esc] escape pressed, stopping ${B}`,
      `2026-10-20 19:31:36 [info] Stopping session ${B}`,
      `2026-10-20 19:40:00 [info] Stopping session ${C}`,
      '',
    ].join('\r\n'),
  );
  const { 로그인, 멈춤들 } = 고르기.로그읽기([로그]);
  const 때 = (s) => Date.parse(`2026-10-20T${s}`); // 앱 로그는 PC 시간대로 적힌다 — 시험도 PC 시간대로 읽는다
  assert.equal(로그인.계정, 계정);
  assert.equal(로그인.조직, 조직);
  assert.deepEqual(멈춤들.get(A), { 의도: { 원인: 'Stop', 시각: 때('18:40:00') }, 종료: { 시각: 때('19:22:00') } }, 'Stop 뒤 앱 종료도 둘 다 남긴다');
  assert.deepEqual(멈춤들.get(B), { 종료: { 시각: 때('19:22:00') }, 의도: { 원인: 'Esc', 시각: 때('19:31:36') } }, 'Esc 뒤 붙는 Stopping 줄은 같은 사건');
  assert.deepEqual(멈춤들.get(C), { 의도: { 원인: '다른 세션', 시각: 때('18:50:00') } }, '종료와 상관없는 Stopping 줄은 원인을 모르니 셈하지 않는다');
});

test('인자: Windows PowerShell 5.1이 빈 --busy 값을 빼도 「일하는 세션 없음」으로 읽는다', (t) => {
  const 바탕 = fs.mkdtempSync(path.join(os.tmpdir(), '이어서-'));
  t.after(() => fs.rmSync(바탕, { recursive: true, force: true }));
  const 나 = 기록({});
  const 남 = 기록({ lastActivityAt: 지금 - 8 * 일 });
  for (const r of [나, 남]) fs.writeFileSync(path.join(바탕, `${r.sessionId}.json`), JSON.stringify(r));
  const 공통 = ['--기록', 바탕, '--원문', path.join(바탕, 'p'), '--지금', new Date(지금).toISOString()];
  const 빠짐 = 고르기.실행(['--self', 나.sessionId, '--busy', '--전부', ...공통], {});
  assert.equal(빠짐.ok, true);
  assert.equal(칸(빠짐, 남.sessionId), '보냄', '--전부가 busy 값으로 먹히지 않는다');
  const 등호 = 고르기.실행(['--self', 나.sessionId, `--busy=${남.sessionId}`, ...공통], {});
  assert.equal(칸(등호, 남.sessionId), '일하는중');
});

test('상태: 유호님 지시 대기 신호는 하나라도 있으면 대기다(마무리 상자가 요약을 낮춰도)', () => {
  const 마무리승인 = 고르기.상태(기록({ turnWrapUp: { description: '준비됨', needsUser: '최종 업로드 검토' } }));
  assert.equal(마무리승인.대기, true);
  assert.equal(마무리승인.기다림, '최종 업로드 검토');
  assert.equal(고르기.상태(기록({ turnWrapUp: { description: 'x' }, postTurnSummary: { status_category: 'blocked' } })).대기, true);
  const 완료인데할일 = 고르기.상태(기록({ turnWrapUp: { description: '준비됨' }, postTurnSummary: { status_category: 'completed', needs_action: '최종 업로드 검토' } }));
  assert.equal(완료인데할일.대기, true);
  assert.equal(완료인데할일.기다림, '최종 업로드 검토');
  assert.equal(고르기.상태(기록({ postTurnSummary: { status_category: 'need_input', needs_action: '시안 고르기' } })).기다림, '시안 고르기');
  const 완료설명 = 고르기.상태(기록({ postTurnSummary: { status_category: 'completed', status_detail: '7일 판정 완료', needs_action: '' } }));
  assert.equal(완료설명.대기, false, '상태 설명은 유호님이 할 일이 아니다');
  assert.equal(완료설명.설명, '7일 판정 완료');
  assert.equal(고르기.부모({ spawnedFrom: JSON.stringify({ sessionId: 'local_p', taskId: 'task_1' }) }), 'local_p');
  assert.equal(고르기.부모({ spawnedFrom: { sessionId: 'local_q' } }), 'local_q');
  assert.equal(고르기.부모({ spawnedFrom: '{깨짐' }), null);
});

test('상태: 앱 요약이 도구 응답·한도 풀림만 기다린다고 적었으면 유호님 지시 대기가 아니다(11-04)', () => {
  const 요약 = (글, 범주 = 'blocked') => 기록({ postTurnSummary: { status_category: 범주, needs_action: 글 } });
  for (const 글 of [
    "Argon's response on the missing TOPIK II level 3-4 records", // 11-04 실제 오분류
    '주간 사용 한도가 풀린 뒤 세션 재개 (화면 검수 · WORLD 공개 · talk 굽기 · 운영 반영 · 기록)', // 10-30 실제
    'waiting on Argon code-review result before staged release', // 앱 요약이 쓰는 꼴
    '아르곤 검수 결과 기다림',
    '아르곤의 응답',
    'GPT 검수 응답 대기',
    'CI 결과 기다리는 중',
    'CI 통과 대기',
    'Fable 최종 검수 결과',
    '백그라운드 작업 끝나기를 기다림',
    'background task result',
    'resume once the weekly limit resets',
  ]) {
    const s = 고르기.상태(요약(글));
    assert.equal(s.대기, false, 글);
    assert.equal(s.도구기다림, true, 글);
  }
  for (const 글 of [
    /* 실제 기록의 말 — 도구 이름·「results」·「세션」·「한도」가 들어 있어도 사람 일이다 */
    'PC 재부팅 후 GPT 채팅에서 재개 말하기; 담당 세션에서 영상판과 홈 칸 덧니 선배 판 승인 여부 답하기',
    '유호 to pick a number from the scan results',
    "유호's answers: allow B8 to use the ChatGPT account memory for recording, and allow B6 to handle this PC's Claude app screen",
    'press the new coordination session card task_b4476b44 to start the talk push and server rollout',
    'ego 브라우저에 claude.ai 로그인 (한도가 남은 계정, 다른 세션이 쓰지 않는 계정)',
    '침대 이불(제품)을 블렌더 렌더로 바꿀지 결정',
    '공개 배포 승인 기다림',
    /* 도구 이름으로 시작해도 사람 일이 섞이면 대기로 남긴다 */
    '아르곤 검수 결과 보고 올릴지 결정',
    'GPT 응답 확인 후 「올려」 답하기',
    'Argon response — confirm and post it',
    'Codex 앱에서 결과 붙여 넣기',
    'Codex 앱에서 결과 가져오기',
    'Gemini 결과 고르기',
    'CI 빨간불 고칠지 정하기',
    'GPT 구독 결제',
    /* 무엇이 더 남았는지 모르는 글은 도구 기다림으로 보지 않는다 */
    '아르곤 응답; 슬라이드 고치기',
    '검수 결과 기다림',
    '다음 차례 대기',
    'Review the Argon result',
  ]) {
    const s = 고르기.상태(요약(글));
    assert.equal(s.대기, true, 글);
    assert.equal(s.도구기다림, false, 글);
  }
  /* 세션이 직접 물은 마무리 상자는 말과 상관없이 대기다. 요약의 말이 도구 기다림이어도 그렇다. */
  const 직접물음 = 고르기.상태(
    기록({ turnWrapUp: { description: 'x', needsUser: '아르곤 검수 결과' }, postTurnSummary: { status_category: 'blocked', needs_action: '아르곤 검수 결과' } }),
  );
  assert.equal(직접물음.대기, true);
  assert.equal(직접물음.도구기다림, false);
  const 상자와도구 = 고르기.상태(기록({ turnWrapUp: { description: 'x', needsUser: '어느 안으로 할까요?' }, postTurnSummary: { status_category: 'blocked', needs_action: 'GPT 응답' } }));
  assert.equal(상자와도구.대기, true);
  assert.equal(상자와도구.기다림, '어느 안으로 할까요?');
  /* 빈칸은 도구 기다림이 아니다 — blocked인데 할 일이 비었으면 지금처럼 대기다. */
  assert.equal(고르기.상태(요약('')).대기, true);
  assert.equal(고르기.상태(요약('')).도구기다림, false);
});

/* ── 나누기 ──────────────────────────────────────────────────────────── */

function 판(기록들, 끝들 = new Map(), 덧 = {}) {
  return 고르기.나누기(기록들, 끝들, { self: 'local_self', busy: [], 지금, ...덧 });
}
const 칸 = (결과, id) => Object.keys(결과).find((k) => Array.isArray(결과[k]) && 결과[k].some((s) => s && s.id === id));

test('나누기: 한도로 끊긴 세션은 보내고, 승인을 기다리는 세션은 끊겼어도·--전부여도 보내지 않는다', () => {
  const 한도 = 기록({ error: "You've hit your session limit", errorAt: 지금 - 20 * 분, lastTurnCutShort: true });
  const 승인 = 기록({ postTurnSummary: { status_category: 'blocked', needs_action: '공개 배포 승인 기다림' } });
  const 마무리승인 = 기록({ turnWrapUp: { description: '준비됨', needsUser: '최종 업로드 검토' } });
  const 승인뒤한도 = 기록({
    turnWrapUp: { description: '준비됨', needsUser: '게시 승인' },
    error: "You've hit your session limit",
    errorAt: 지금 - 15 * 분,
    lastTurnCutShort: true,
  });
  const 승인뒤종료 = 기록({ postTurnSummary: { status_category: 'need_input', needs_action: '시안 고르기' }, interruptedByQuitAt: 지금 - 5 * 분 });
  const 완료인데할일 = 기록({ turnWrapUp: { description: '준비됨' }, postTurnSummary: { status_category: 'completed', needs_action: '최종 업로드 검토' } });
  for (const 전부 of [false, true]) {
    const r = 판([한도, 승인, 마무리승인, 승인뒤한도, 승인뒤종료, 완료인데할일], new Map(), { 전부 });
    assert.equal(칸(r, 한도.sessionId), '보냄');
    for (const s of [승인, 마무리승인, 승인뒤한도, 승인뒤종료, 완료인데할일]) assert.equal(칸(r, s.sessionId), '유호님차례', s.title);
    assert.equal(r.유호님차례.find((s) => s.id === 마무리승인.sessionId).기다림, '최종 업로드 검토');
    assert.equal(r.유호님차례.find((s) => s.id === 승인뒤한도.sessionId).이유, '그 뒤 사용량 한도로 끊김');
  }
  assert.equal(판([한도]).보냄[0].이유, '사용량 한도로 끊김');
});

test('나누기: 도구 응답만 기다리던 세션은 유호님 차례가 아니라 끝난 모양대로 나뉜다(11-04 지하철 환승 러시)', () => {
  const 도구글 = "Argon's response on the missing TOPIK II level 3-4 records";
  const 도구 = (덧 = {}) => 기록({ postTurnSummary: { status_category: 'blocked', needs_action: 도구글, summarizes_uuid: 'u-도구' }, ...덧 });
  const 끝남 = { 종류: '끝남', 시각: 지금 - 60 * 분 };

  /* 실제 사례 — 「아르곤을 기다립니다」로 차례를 끝낸 뒤 검수 실패 알림이 들어왔고, 답하지 못한 채 끊겼다 */
  const 실패알림 = '<task-notification>\n<status>failed</status>\n<summary>Background command "공개 후보 아르곤 검수" failed with exit code 4</summary>\n</task-notification>';
  const 답못함 = 도구();
  const 답못함끝 = 고르기.끝판정([답('아르곤을 기다립니다.', 지금 - 40 * 분), 사람(실패알림, 지금 - 30 * 분)]);
  assert.equal(답못함끝.종류, '답없음');

  const 쉬는중 = 도구();
  const 끝남도구완료 = 도구({ postTurnSummary: { status_category: 'completed', needs_action: 도구글, summarizes_uuid: 'u-완료' } });
  const 고정도구 = 도구({ isStarred: true });
  const 멈춘도구 = 도구({ lastTurnCutShort: true });
  const 방금도구 = 도구({ lastActivityAt: 지금 - 5 * 분 });
  const 오래도구 = 도구({ lastActivityAt: 지금 - 8 * 일 });
  const 부모도구 = 도구();
  const 곁일함 = 기록({ spawnedFrom: JSON.stringify({ sessionId: 부모도구.sessionId, taskId: 'task_1' }) });
  /* 사람 일이 섞인 세션은 끊겼어도 그대로 유호님 차례다 */
  const 사람일 = 기록({ postTurnSummary: { status_category: 'blocked', needs_action: '아르곤 검수 결과 보고 올릴지 결정' } });

  const 끝들 = new Map([
    [답못함.sessionId, 답못함끝],
    [쉬는중.sessionId, 끝남],
    [끝남도구완료.sessionId, 끝남],
    [고정도구.sessionId, 끝남],
    [멈춘도구.sessionId, { 종류: '멈춤', 시각: 지금 - 60 * 분 }],
    [방금도구.sessionId, { 종류: '끝남', 시각: 지금 - 5 * 분 }],
    [오래도구.sessionId, { 종류: '끝남', 시각: 지금 - 8 * 일 }],
    [부모도구.sessionId, 끝남],
    [곁일함.sessionId, 끝남],
    [사람일.sessionId, 답못함끝],
  ]);
  const 보고들 = new Map([[끝남도구완료.sessionId, { 글: 깨끗한보고, 온전: true, uuid: 'u-완료' }]]);
  for (const 전부 of [false, true]) {
    const r = 판([답못함, 쉬는중, 끝남도구완료, 고정도구, 멈춘도구, 방금도구, 오래도구, 부모도구, 곁일함, 사람일], 끝들, {
      전부,
      보고들,
      busy: [곁일함.sessionId],
      워크트리상태: () => ({ 깨끗: true }),
    });
    const 보냄 = (s) => r.보냄.find((x) => x.id === s.sessionId);

    assert.equal(칸(r, 답못함.sessionId), '보냄');
    assert.equal(보냄(답못함).이유, '받은 글에 답하지 못하고 멈춤');
    assert.equal(보냄(답못함).도구기다림, 도구글, '무엇을 기다리던 세션인지 보고에 쓸 수 있게 남긴다');

    assert.equal(칸(r, 쉬는중.sessionId), '보냄');
    assert.match(보냄(쉬는중).이유, /도구 응답을 기다리며 쉬는 중/);

    /* 보고가 깨끗해도 끝난 일이 아니다 — 바로 보관하지 않고 깨운다 */
    assert.equal(칸(r, 끝남도구완료.sessionId), '보냄');
    assert.equal(r.보관.some((x) => x.id === 끝남도구완료.sessionId), false);

    /* 고정 칸은 「일을 끝낸 세션」이다. 기다리던 세션은 깨운다 */
    assert.equal(칸(r, 고정도구.sessionId), '보냄');
    assert.equal(r.고정.length, 0);

    /* 곁 세션이 일하면 지금처럼 기다린다 */
    assert.equal(칸(r, 부모도구.sessionId), '곁세션대기');

    assert.equal(칸(r, 사람일.sessionId), '유호님차례');
    assert.equal(r.유호님차례.find((x) => x.id === 사람일.sessionId).이유, '그 뒤 받은 글에 답하지 못하고 멈춤');
    assert.equal(r.유호님차례.length, 1, '도구 기다림은 유호님 차례에 들지 않는다');

    assert.equal(칸(r, 방금도구.sessionId), '방금끝남');
    if (전부) {
      assert.equal(칸(r, 멈춘도구.sessionId), '보냄');
      assert.equal(칸(r, 오래도구.sessionId), '옮김', '하루 넘게 쉰 세션은 --전부여도 깨우지 않고 새 세션으로 옮긴다(12-16)');
    } else {
      assert.equal(칸(r, 멈춘도구.sessionId), '직접멈춤', '사람이 멈춘 세션은 지금처럼 건드리지 않는다');
      assert.equal(칸(r, 오래도구.sessionId), '오래쉼');
    }
  }
});

test('나누기: 일하는 중(전체 id·앞부분), 이 세션, 보관된 세션은 건드리지 않는다', () => {
  const 일1 = 기록({ lastTurnCutShort: true });
  const 일2 = 기록({ lastTurnCutShort: true });
  const 나 = 기록({ lastTurnCutShort: true });
  const 보관됨 = 기록({ isArchived: true, lastTurnCutShort: true });
  const r = 고르기.나누기([일1, 일2, 나, 보관됨], new Map(), {
    self: 나.sessionId,
    busy: [일1.sessionId, 일2.sessionId.slice('local_'.length, 'local_'.length + 8)],
    지금,
  });
  assert.equal(칸(r, 일1.sessionId), '일하는중');
  assert.equal(칸(r, 일2.sessionId), '일하는중', 'local_ 없는 8자 앞부분도 맞춘다');
  assert.equal(칸(r, 나.sessionId), undefined);
  assert.equal(칸(r, 보관됨.sessionId), undefined);
  const 짧은앞부분 = 고르기.나누기([일1], new Map(), { self: 'x', busy: ['local_0'], 지금 });
  assert.equal(칸(짧은앞부분, 일1.sessionId), '직접멈춤', '너무 짧은 앞부분은 무시한다(원문 없는 표식은 불명)');
});

test('나누기: Stop·까닭 모를 끊김은 기본은 그대로 두고 --전부면 보낸다', () => {
  const 멈춤 = 기록({ lastTurnCutShort: true });
  const 불명 = 기록({ lastTurnCutShort: true });
  const 끝들 = new Map([[멈춤.sessionId, { 종류: '멈춤', 시각: 지금 - 30 * 분 }]]);
  const r = 판([멈춤, 불명], 끝들);
  assert.equal(칸(r, 멈춤.sessionId), '직접멈춤');
  assert.equal(r.직접멈춤.find((s) => s.id === 멈춤.sessionId).이유, 'Stop으로 멈춤');
  assert.equal(칸(r, 불명.sessionId), '직접멈춤');
  assert.equal(r.직접멈춤.find((s) => s.id === 불명.sessionId).이유, '앱 표식은 멈춤인데 원문·로그로 까닭을 못 가름');
  const 전부 = 판([멈춤, 불명], 끝들, { 전부: true });
  assert.equal(칸(전부, 멈춤.sessionId), '보냄');
  assert.equal(칸(전부, 불명.sessionId), '보냄');
});

/* 완료로 끝난 세션 — 원문이 보통으로 끝났고, 앱 요약이 원문 마지막 차례 것이며, 마지막 보고가 깨끗한 것.
 * 보고만 바꿔 애매한 경우를 만든다. 보고는 마지막보고()가 내는 모양({ 글, 온전, uuid })으로 넘긴다. */
const 깨끗한보고 = '공개했고 배포 점검도 통과했습니다. 남은 일은 없습니다.';
const 요약차례 = (r) => (r.postTurnSummary && r.postTurnSummary.summarizes_uuid) || '';
const 보고판 = (r, 글, 덧 = {}) => ({ 글, 온전: true, uuid: 요약차례(r), ...덧 });
function 완료판(세션들, 덧 = {}) {
  const 끝들 = new Map();
  const 보고들 = new Map();
  for (const [r, 보고] of 세션들) {
    if (보고 === undefined) continue;
    끝들.set(r.sessionId, { 종류: '끝남', 시각: 지금 - 60 * 분 });
    if (보고 !== null) 보고들.set(r.sessionId, 보고판(r, 보고));
  }
  return 판(세션들.map(([r]) => r), 끝들, { 보고들, 워크트리상태: () => ({ 깨끗: true }), ...덧 });
}
const 완료 = (덧 = {}) => {
  const r = 기록(덧);
  if (!덧.postTurnSummary) r.postTurnSummary = { status_category: 'completed', needs_action: '', summarizes_uuid: `u-${r.sessionId}` };
  return r;
};

test('나누기: 완료로 끝났고 마지막 보고가 깨끗하면 예약 실행·대화형·깨끗한 워크트리 세션을 깨우지 않고 바로 보관한다', () => {
  const 예약 = 완료({ scheduledTaskId: 'tip-review' });
  const 대화형 = 완료({});
  const 워크트리 = 완료({ cwd: 'C:\\work\\repo\\.claude\\worktrees\\x' });
  const 끝낸말 = 완료({ turnWrapUp: { description: '마무리했습니다.' } });
  const r = 완료판([
    [예약, '적용안을 쓸 줄이 없어서 그대로 끝냈습니다.'],
    [대화형, 깨끗한보고],
    [워크트리, '커밋 다섯 개가 모두 origin에 있고, 워크트리에 미커밋 변경과 돌고 있는 작업은 없습니다. 남은 일은 없습니다.'],
    [끝낸말, '이 세션은 보관해도 됩니다.'],
  ]);
  for (const s of [예약, 대화형, 워크트리, 끝낸말]) assert.equal(칸(r, s.sessionId), '보관', s.title);
  assert.equal(r.보관.find((s) => s.id === 예약.sessionId).이유, '예약 실행이 완료로 끝남');
  assert.equal(r.보관.find((s) => s.id === 대화형.sessionId).이유, '완료로 끝났고 남은 일 없음');
});

test('나누기: 완료로 끝난 예약 회차는 같은 예약의 뒤 회차가 떴으면 보고에 걸림 표현이 있어도 깨우지 않고 보관한다', () => {
  const 앞 = 완료({ scheduledTaskId: 'daily-lab', createdAt: 지금 - 600 * 분 });
  const 뒤 = 완료({ scheduledTaskId: 'daily-lab', createdAt: 지금 - 120 * 분 });
  const 다른예약 = 완료({ scheduledTaskId: 'daily-brief', createdAt: 지금 - 600 * 분 });
  const 대화형 = 완료({ createdAt: 지금 - 600 * 분 });
  const 더러운앞 = 완료({ scheduledTaskId: 'daily-lab', createdAt: 지금 - 900 * 분, cwd: 'C:\\work\\repo\\.claude\\worktrees\\y' });
  const 걸린보고 = '이 회차 편은 올렸습니다. CI 미확인.';
  const 세션들 = [[앞, 걸린보고], [뒤, 걸린보고], [다른예약, 걸린보고], [대화형, 걸린보고], [더러운앞, 걸린보고]];
  const r = 완료판(세션들, { 워크트리상태: (x) => (x.sessionId === 더러운앞.sessionId ? { 깨끗: false, 까닭: '미커밋 1개' } : { 깨끗: true }) });
  assert.equal(칸(r, 앞.sessionId), '보관');
  assert.equal(r.보관.find((s) => s.id === 앞.sessionId).이유, '예약 실행이 완료로 끝났고 뒤 회차가 이어받음');
  assert.equal(칸(r, 뒤.sessionId), '보냄', '가장 늦은 회차는 지금처럼 깨운다');
  assert.equal(칸(r, 다른예약.sessionId), '보냄', '다른 예약의 회차는 뒤 회차가 아니다');
  assert.equal(칸(r, 대화형.sessionId), '보냄', '대화형 세션은 그대로다');
  assert.equal(칸(r, 더러운앞.sessionId), '보냄', '워크트리에 미커밋이 있으면 뒤 회차가 있어도 보관하지 않는다');
});

test('나누기: 바로 보관은 확실할 때만 — 애매하거나 못 읽으면 지금처럼 깨운다', () => {
  /* 10-20 완료 세션의 실제 보고에서 뽑은 문장들 — 앱은 completed로 분류했지만 남은 일이 있다. */
  const 애매한보고 = {
    'CI 미확인': '제 커밋을 origin에 올렸습니다. CI 미확인.',
    '확인 안 함': '이 세션 작업은 여기서 끝이에요. origin CI 결과는 확인하지 않았어요.',
    '유호님 할 일': '마쳤습니다. 휴대폰에서 하실 것: 인스타 댓글 고정만 남았어요.',
    '유호님 몫': '릴스는 올라갔습니다. 로그인이 필요한 마무리는 못 했고, 유호님 몫으로 남겼습니다.',
    '아직': '뒤로 가기 고침은 origin에 있고, synk.im/world 공개는 아직 하지 않았습니다.',
    '다른 세션이 이어서': '직접 할 일은 남아 있지 않습니다. 17판은 두 세션이 이어서 맡고 있어 보관하지 않고 그대로 둡니다.',
    '보류': 'master 맞추기는 보류했고 보강 세션이 진행 중입니다.',
    '넘김': '공개·반영을 다른 세션에 넘겼습니다. 정리를 마쳤습니다.',
    '질문': '다 했습니다. 다음 묶음도 바로 띄울까요?',
    '끝맺음 없음': '올렸습니다.',
    /* 10-20 Fable 검수가 찾은, 「마쳤습니다」만으로 통과하던 보고들 */
    '앞으로 할 일': '작업을 마쳤습니다. 공개는 내일 하겠습니다.',
    '검수 대기': '1차 작업을 마쳤습니다. Fable 검수 에이전트를 띄웠고 결과가 오면 반영하겠습니다.',
    '안 한 일': '커밋은 안 했습니다. 남은 일은 없습니다.',
    '진행 중': '영상 렌더 중입니다. 이 묶음은 끝냈습니다. 남은 일은 없습니다.',
    '다음 세션': '운영 반영은 다음 세션이 맡습니다. 남은 일은 없습니다.',
    '영어 요약': 'prod deploy not yet. 남은 일은 없습니다.',
    '완료어만': '렌더가 끝났습니다.',
    '없다고는 못 함': '남은 일이 없다고는 못 합니다.',
    '굵은 글씨 질문': '남은 일은 없습니다. **이대로 띄울까요?**',
  };
  const 세션들 = Object.entries(애매한보고).map(([이름, 보고]) => [완료({ title: 이름 }), 보고]);
  const 원문없음 = 완료({ title: '원문 없음' });
  const 보고없음 = 완료({ title: '보고 글 없음' });
  const 보통끝아님 = 완료({ title: '보통 끝 아님' });
  const 요약걸림 = 완료({
    title: '요약에 걸림',
    postTurnSummary: { status_category: 'completed', status_detail: '초기화권 만료 정확한 시각 미확인', needs_action: '', summarizes_uuid: 'u-요약걸림' },
  });
  const 마무리걸림 = 완료({ title: '마무리 상자에 걸림', turnWrapUp: { description: 'push했습니다. 공개는 유호님 승인 뒤에 하겠습니다.' } });
  const 쪽지 = 완료({ title: '남은 쪽지', queuedSideSessionNotes: [{ sessionId: 'local_z' }] });
  const 할일 = 완료({ title: '할 일', postTurnSummary: { status_category: 'completed', needs_action: '결과 읽기' } });
  const 워크트리더러움 = 완료({ title: '워크트리 미커밋', cwd: 'C:\\work\\repo\\.claude\\worktrees\\a' });
  const 워크트리모름 = 완료({ title: '워크트리 모름', cwd: 'C:\\work\\repo\\.claude\\worktrees\\b' });
  const 제외표시 = 완료({ title: '자동 보관 제외', autoArchiveExempt: true });
  const 다른차례 = 완료({ title: '요약이 다른 차례 것' });
  const 요약차례없음 = 완료({ title: '요약 차례 모름', postTurnSummary: { status_category: 'completed', needs_action: '' } });
  const 앞잘림 = 완료({ title: '차례 앞부분 잘림' });
  const 앞블록 = 완료({ title: '앞 글에 남은 일' });
  const 앱보고 = 완료({ title: '앱이 저장한 보고에 남은 일', lastTurnReport: 'CI는 확인하지 못했습니다. 유호님 몫입니다.' });
  const 끝들보정 = [
    ...세션들,
    [원문없음, undefined],
    [보고없음, null],
    [보통끝아님, 깨끗한보고],
    [요약걸림, 깨끗한보고],
    [마무리걸림, 깨끗한보고],
    [쪽지, 깨끗한보고],
    [할일, 깨끗한보고],
    [워크트리더러움, 깨끗한보고],
    [워크트리모름, 깨끗한보고],
    [제외표시, 깨끗한보고],
    [다른차례, 깨끗한보고],
    [요약차례없음, 깨끗한보고],
    [앞잘림, 깨끗한보고],
    [앞블록, `보고: CI는 확인하지 못했습니다. 유호님 몫으로 남겼습니다.\n${깨끗한보고}`],
    [앱보고, 깨끗한보고],
  ];
  const 워크트리상태 = (rr) =>
    rr.sessionId === 워크트리더러움.sessionId ? { 깨끗: false, 까닭: '미커밋 3·미푸시 1' } : { 깨끗: false, 까닭: '상태를 읽지 못함(git 없음)' };
  const 끝들 = new Map();
  const 보고들 = new Map();
  for (const [rr, 보고] of 끝들보정) {
    if (보고 === undefined) continue;
    끝들.set(rr.sessionId, { 종류: rr === 보통끝아님 ? '재시작' : '끝남', 시각: 지금 - 60 * 분, ...(rr === 보통끝아님 ? { 보정: true } : {}) });
    if (보고 === null) continue;
    const 덧 = rr === 다른차례 ? { uuid: 'u-다른-차례' } : rr === 앞잘림 ? { 온전: false } : {};
    보고들.set(rr.sessionId, 보고판(rr, 보고, 덧));
  }
  const r = 판(끝들보정.map(([rr]) => rr), 끝들, { 보고들, 워크트리상태 });
  assert.equal(r.보관.length, 0, `애매한 세션은 하나도 보관하지 않는다: ${r.보관.map((s) => s.제목).join(', ')}`);
  for (const [s] of 끝들보정) {
    const 기대 = s === 할일 ? '유호님차례' : '보냄';
    assert.equal(칸(r, s.sessionId), 기대, s.title);
  }
  const 이유 = (s) => r.보냄.find((x) => x.id === s.sessionId).이유;
  assert.match(이유(세션들[0][0]), /^완료로 끝났지만 마지막 보고에 「미확인」 — 스스로 확인하고 보관$/);
  assert.match(이유(세션들[1][0]), /「확인하지 않」/);
  assert.match(이유(세션들[9][0]), /끝맺음 말이 없음/);
  assert.match(이유(원문없음), /마지막 보고를 읽지 못함/);
  assert.match(이유(보고없음), /마지막 보고를 읽지 못함/);
  assert.match(이유(요약걸림), /「미확인」/, '앱 요약의 상태 설명도 본다');
  assert.match(이유(마무리걸림), /「유호님 승인」/, '마무리 상자도 본다');
  assert.match(이유(워크트리더러움), /워크트리 미커밋 3·미푸시 1/);
  assert.match(이유(워크트리모름), /워크트리 상태를 읽지 못함/);
  assert.match(이유(제외표시), /앱 자동 보관 제외 표시/, '유호님이 앱 자동 보관에서 뺀 세션은 보관하지 않는다');
  assert.match(이유(다른차례), /앱 요약이 원문 마지막 차례 것인지 확인하지 못함/);
  assert.match(이유(요약차례없음), /앱 요약이 원문 마지막 차례 것인지 확인하지 못함/);
  assert.match(이유(앞잘림), /마지막 보고를 읽지 못함/, '차례 앞부분을 못 읽었으면 믿지 않는다');
  assert.match(이유(앞블록), /「확인하지 못」/, '마지막 차례의 앞 글까지 본다');
  assert.match(이유(앱보고), /「확인하지 못」/, '앱이 저장한 마지막 보고(lastTurnReport)도 본다');
});

test('나누기: 완료로 끝났어도 애매하면 오래 쉰 세션은 오래쉼에 둔다(--전부면 깨운다)', () => {
  const 오래 = 완료({ lastActivityAt: 지금 - 9 * 일 });
  const 끝들 = new Map([[오래.sessionId, { 종류: '끝남', 시각: 지금 - 9 * 일 }]]);
  const 보고들 = new Map([[오래.sessionId, 보고판(오래, '올렸습니다. CI 미확인.')]]);
  assert.equal(칸(판([오래], 끝들, { 보고들 }), 오래.sessionId), '오래쉼');
  assert.equal(칸(판([오래], 끝들, { 보고들, 전부: true }), 오래.sessionId), '옮김', '--전부면 깨울 대상이지만 하루 넘게 쉬어 새 세션으로 옮긴다(12-16)');
  보고들.set(오래.sessionId, 보고판(오래, 깨끗한보고));
  assert.equal(칸(판([오래], 끝들, { 보고들 }), 오래.sessionId), '보관', '깨끗하면 오래 쉬었어도 보관한다');
});

test('나누기: 곁 세션이 그 아래까지 모두 보관 칸일 때만 부모도 보관하고, 아니면 부모는 깨우지 않고 기다린다', () => {
  const 곁 = (부모, 덧 = {}) => 완료({ spawnedFrom: JSON.stringify({ sessionId: 부모.sessionId }), ...덧 });
  const 부모1 = 완료({ title: '부모1' });
  const 끝난자식 = 곁(부모1, { title: '끝난 자식' });
  const 부모2 = 완료({ title: '부모2' });
  const 승인자식 = 곁(부모2, { title: '승인 자식', postTurnSummary: { status_category: 'blocked', needs_action: '시안 고르기' } });
  const 부모3 = 완료({ title: '부모3' });
  const 일하는자식 = 곁(부모3, { title: '일하는 자식' });
  const 부모4 = 완료({ title: '부모4' });
  const 멈춘자식 = 곁(부모4, { title: '멈춘 자식', lastTurnCutShort: true });
  const 부모5 = 완료({ title: '부모5' });
  const 가운데 = 곁(부모5, { title: '가운데' });
  const 손주 = 곁(가운데, { title: '손주', postTurnSummary: { status_category: 'review_ready', needs_action: '' } });
  const 부모6 = 완료({ title: '부모6' });
  const 떼어낸 = 곁(부모6, { title: '떼어 낸 곁 세션', lineageDetached: true, postTurnSummary: { status_category: 'review_ready' } });
  const 부모7 = 완료({ title: '부모7' });
  const 나 = 곁(부모7, { title: '이어서 친 세션' });
  const 끝들 = new Map();
  const 보고들 = new Map();
  const 모두 = [부모1, 끝난자식, 부모2, 승인자식, 부모3, 일하는자식, 부모4, 멈춘자식, 부모5, 가운데, 손주, 부모6, 떼어낸, 부모7, 나];
  for (const s of 모두) {
    if (s === 멈춘자식) continue;
    끝들.set(s.sessionId, { 종류: '끝남', 시각: 지금 - 60 * 분 });
    보고들.set(s.sessionId, 보고판(s, 깨끗한보고));
  }
  끝들.set(멈춘자식.sessionId, { 종류: '멈춤', 시각: 지금 - 60 * 분 });
  const r = 고르기.나누기(모두, 끝들, { self: 나.sessionId, busy: [일하는자식.sessionId], 지금, 보고들 });
  const 보관순 = r.보관.map((s) => s.제목);
  assert.deepEqual(보관순.filter((t) => t === '부모1' || t === '끝난 자식'), ['부모1', '끝난 자식'], '부모를 먼저 보관한다(부모를 보관하면 끝난 곁 세션도 같이 보관된다)');
  const 기다림 = (s) => r.곁세션대기.find((x) => x.id === s.sessionId);
  assert.deepEqual(기다림(부모2).곁, ['승인 자식'], '유호님 답을 기다리는 곁 세션은 쉬고 있어 같이 보관된다 — 부모를 보관하지 않는다');
  assert.equal(기다림(부모2).이유, '완료로 끝남 — 곁 세션이 끝나면 보관');
  assert.deepEqual(기다림(부모3).곁, ['일하는 자식']);
  assert.deepEqual(기다림(부모4).곁, ['멈춘 자식'], '멈춘 곁 세션도 같이 보관되므로 부모를 보관하지 않는다');
  assert.deepEqual(기다림(부모5).곁, ['손주'], '손주가 막으면 그 이름을 댄다');
  assert.deepEqual(기다림(가운데).곁, ['손주'], '손주가 보관 칸이 아니면 가운데도 기다린다');
  assert.equal(칸(r, 부모6.sessionId), '보관', '최상위로 떼어 낸 세션은 곁 세션으로 치지 않는다');
  assert.deepEqual(기다림(부모7).곁, ['이어서 친 세션'], '이 세션(/이어서를 친 곁 세션)도 일하는 곁 세션이다');
  assert.equal(칸(r, 나.sessionId), undefined, '이 세션은 어느 칸에도 넣지 않는다');

  /* 쉬는 부모(끊기지 않음)도 /이어서를 친 곁 세션이 끝나기를 기다린다 — 그 곁 세션이 끝나면 앱이 부모를 깨운다. */
  const 부모8 = 기록({ title: '쉬는 부모8' });
  const 나2 = 곁(부모8, { title: '이어서 친 세션2' });
  const r2 = 고르기.나누기([부모8, 나2], new Map(), { self: 나2.sessionId, busy: [], 지금 });
  assert.equal(칸(r2, 부모8.sessionId), '곁세션대기');
  assert.deepEqual(r2.곁세션대기[0].곁, ['이어서 친 세션2']);
});

test('나누기: 바로 보관을 끄면(기록 깨짐·계정 불확실) 완료 세션은 깨워서 스스로 정하게 한다', () => {
  const 예약완료 = 기록({ scheduledTaskId: 'tip-review', postTurnSummary: { status_category: 'completed' } });
  const r = 판([예약완료], new Map(), { 바로보관: false, 바로보관막힘: '기록 1개를 읽지 못해' });
  assert.equal(r.보관.length, 0);
  assert.equal(칸(r, 예약완료.sessionId), '보냄');
  assert.match(r.보냄[0].이유, /기록 1개를 읽지 못해/);
});

test('나누기: 곁 세션이 일하거나 이번에 깨울 대상이면 끊기지 않은 부모는 기다린다', () => {
  const 부모1 = 기록({});
  const 일하는자식 = 기록({ spawnedFrom: { sessionId: 부모1.sessionId } });
  const 부모2 = 기록({});
  const 끊긴자식 = 기록({ spawnedFrom: { sessionId: 부모2.sessionId }, error: 'API Error', errorAt: 지금 - 30 * 분 });
  const 끊긴부모 = 기록({ error: "You've hit your session limit", errorAt: 지금 - 30 * 분 });
  const 그자식 = 기록({ spawnedFrom: { sessionId: 끊긴부모.sessionId } });
  const 부모3 = 기록({});
  const 끝난자식 = 기록({ spawnedFrom: { sessionId: 부모3.sessionId }, lastActivityAt: 지금 - 9 * 일 });
  const 부모4 = 기록({});
  const 승인자식 = 기록({ spawnedFrom: { sessionId: 부모4.sessionId }, postTurnSummary: { status_category: 'blocked' } });
  const r = 고르기.나누기([부모1, 일하는자식, 부모2, 끊긴자식, 끊긴부모, 그자식, 부모3, 끝난자식, 부모4, 승인자식], new Map(), {
    self: 'local_self',
    busy: [일하는자식.sessionId, 그자식.sessionId],
    지금,
  });
  assert.equal(칸(r, 부모1.sessionId), '곁세션대기');
  assert.deepEqual(r.곁세션대기.find((s) => s.id === 부모1.sessionId).곁, [일하는자식.title]);
  assert.equal(칸(r, 부모2.sessionId), '곁세션대기');
  assert.equal(칸(r, 끊긴자식.sessionId), '보냄');
  assert.equal(칸(r, 끊긴부모.sessionId), '보냄', '부모가 끊겼으면 자식이 일해도 깨운다(보관은 보낼 글이 막는다)');
  assert.equal(칸(r, 부모3.sessionId), '보냄', '오래 쉬는 자식은 기다릴 이유가 아니다');
  assert.equal(칸(r, 부모4.sessionId), '곁세션대기', '자식이 유호님 차례면 부모도 건드리지 않는다');
});

test('나누기: 사이드바에 고정된 세션은 끊김 없이 끝났으면 깨우지도 보관하지도 않고(--전부여도), 한도·재시작으로 끊겼으면 지금처럼 깨운다', () => {
  /* 10-21 「LORA 학습 진행 상황」 — 앱이 고정 세션의 보관을 거절해 「보관은 보류」를 남겼고, 일괄 재개마다 네 번 깨어났다. */
  const 보관거절 = 완료({ title: '보관이 거절된 고정', isStarred: true });
  const 사이드바부탁 = 기록({ title: '사이드바 보관을 부탁한 고정', isStarred: true });
  const 깨끗한고정 = 완료({ title: '깨끗한 고정', isStarred: true });
  const 한도고정 = 기록({ title: '한도 고정', isStarred: true, error: "You've hit your session limit", errorAt: 지금 - 20 * 분, lastTurnCutShort: true });
  const 재시작고정 = 기록({ title: '재시작 고정', isStarred: true });
  const 핀풂 = 완료({ title: '핀을 푼 세션', isStarred: false });
  const 모두 = [보관거절, 사이드바부탁, 깨끗한고정, 한도고정, 재시작고정, 핀풂];
  const 끝들 = new Map(모두.map((s) => [s.sessionId, { 종류: '끝남', 시각: 지금 - 60 * 분 }]));
  끝들.set(한도고정.sessionId, { 종류: '한도', 시각: 지금 - 20 * 분, 글: "You've hit your session limit" });
  끝들.set(재시작고정.sessionId, { 종류: '재시작', 시각: 지금 - 30 * 분 });
  const 보고들 = new Map([
    [보관거절.sessionId, 보고판(보관거절, '고정돼 있어서 앱이 보관을 거절했어요. 남아 있는 일은 없어요. 핀은 그대로 두고 보관은 보류했어요.')],
    [사이드바부탁.sessionId, 보고판(사이드바부탁, '다 했어요. 보관하시려면 사이드바에서 고정을 풀고 보관해 주세요.')],
    [깨끗한고정.sessionId, 보고판(깨끗한고정, 깨끗한보고)],
    [핀풂.sessionId, 보고판(핀풂, 깨끗한보고)],
  ]);
  for (const 전부 of [false, true]) {
    const r = 판(모두, 끝들, { 보고들, 전부 });
    for (const s of [보관거절, 사이드바부탁, 깨끗한고정]) assert.equal(칸(r, s.sessionId), '고정', `${s.title}(--전부 ${전부})`);
    assert.equal(r.고정.find((s) => s.id === 깨끗한고정.sessionId).이유, '사이드바 고정 — 마지막 차례가 끊김 없이 끝남');
    assert.equal(칸(r, 한도고정.sessionId), '보냄');
    assert.equal(r.보냄.find((s) => s.id === 한도고정.sessionId).이유, '사용량 한도로 끊김');
    assert.equal(칸(r, 재시작고정.sessionId), '보냄');
    assert.equal(r.보냄.find((s) => s.id === 재시작고정.sessionId).이유, '앱 재시작·계정 전환으로 끊김');
    assert.equal(칸(r, 핀풂.sessionId), '보관', '핀을 풀면(isStarred: false) 지금처럼 바로 보관한다');
  }
});

test('나누기: 고정 세션도 유호님 지시 대기·Stop·쌓인 곁 세션 쪽지·못 읽은 원문은 지금 칸대로 두고, 고정된 곁 세션이 있는 부모는 보관하지 않는다', () => {
  const 승인고정 = 기록({ title: '승인 기다리는 고정', isStarred: true, turnWrapUp: { description: '준비됨', needsUser: '게시 승인' } });
  const 멈춘고정 = 기록({ title: 'Stop한 고정', isStarred: true, lastTurnCutShort: true });
  const 쪽지고정 = 완료({ title: '쪽지 쌓인 고정', isStarred: true, queuedSideSessionNotes: [{ sessionId: 'local_z' }] });
  const 원문모름 = 기록({ title: '원문 모르는 고정', isStarred: true });
  const 도구이름 = 기록({ title: 'pinned 칸으로 온 고정', pinned: true });
  const 부모 = 완료({ title: '고정 곁 세션의 부모' });
  const 고정자식 = 완료({ title: '고정된 곁 세션', isStarred: true, spawnedFrom: { sessionId: 부모.sessionId } });
  const 쉬는부모 = 기록({ title: '쉬는 부모' });
  const 고정자식2 = 기록({ title: '고정된 곁 세션2', isStarred: true, spawnedFrom: { sessionId: 쉬는부모.sessionId } });
  const 모두 = [승인고정, 멈춘고정, 쪽지고정, 원문모름, 도구이름, 부모, 고정자식, 쉬는부모, 고정자식2];
  const 끝들 = new Map(모두.filter((s) => s !== 원문모름).map((s) => [s.sessionId, { 종류: '끝남', 시각: 지금 - 60 * 분 }]));
  끝들.set(멈춘고정.sessionId, { 종류: '멈춤', 시각: 지금 - 60 * 분 });
  const 보고들 = new Map([부모, 고정자식, 쪽지고정].map((s) => [s.sessionId, 보고판(s, 깨끗한보고)]));
  const r = 판(모두, 끝들, { 보고들 });
  assert.equal(칸(r, 승인고정.sessionId), '유호님차례', '기다리는 것을 보고한다');
  assert.equal(칸(r, 멈춘고정.sessionId), '직접멈춤');
  assert.equal(칸(판(모두, 끝들, { 보고들, 전부: true }), 멈춘고정.sessionId), '보냄', 'Stop한 고정 세션은 --전부면 지금처럼 보낸다');
  assert.equal(칸(r, 쪽지고정.sessionId), '보냄', '곁 세션 쪽지가 쌓였으면 깨워서 읽게 한다');
  assert.equal(칸(r, 원문모름.sessionId), '보냄', '끝난 모양을 모르면 지금처럼 깨운다');
  assert.equal(칸(r, 도구이름.sessionId), '고정', 'list_sessions가 쓰는 pinned 이름도 고정으로 읽는다');
  assert.equal(칸(r, 고정자식.sessionId), '고정');
  const 기다림 = r.곁세션대기.find((s) => s.id === 부모.sessionId);
  assert.deepEqual(기다림.곁, ['고정된 곁 세션'], '앱은 고정된 곁 세션 아래 쉬는 세션을 같이 보관할 수 있어 부모를 보관하지 않는다');
  assert.equal(기다림.이유, '완료로 끝남 — 고정된 곁 세션이 있어 보관하지 않음');
  assert.equal(칸(r, 쉬는부모.sessionId), '보냄', '일을 끝낸 고정 곁 세션은 끊기지 않은 부모를 붙잡지 않는다');
});

test('나누기: 방금 끝난 세션·오래 쉰 세션·막 움직이는 세션·재시작 보정 줄·/loop 깨우기', () => {
  const 방금 = 기록({ lastActivityAt: 지금 - 4 * 분 });
  const 오래 = 기록({ lastActivityAt: 지금 - 8 * 일 });
  const 오래끊김 = 기록({ lastActivityAt: 지금 - 8 * 일, error: 'API Error', errorAt: 지금 - 6 * 일 });
  const 막 = 기록({ lastActivityAt: 지금 - 20 * 분 });
  const 막종료 = 기록({ lastActivityAt: 지금 - 20 * 분, interruptedByQuitAt: 지금 - 3 * 분 });
  const 막보정 = 기록({ lastActivityAt: 지금 - 1 * 분 });
  const 루프 = 기록({ lastTurnCutShort: true, pendingLoopWakeup: { at: 지금 + 10 * 분 } });
  const 끝들 = new Map([
    [막.sessionId, { 종류: '답없음', 시각: 지금 - 20 * 1000 }],
    [막종료.sessionId, { 종류: '재시작', 시각: 지금 - 30 * 1000 }],
    [막보정.sessionId, { 종류: '재시작', 보정: true, 시각: 지금 - 20 * 1000 }],
  ]);
  const r = 판([방금, 오래, 오래끊김, 막, 막종료, 막보정, 루프], 끝들);
  assert.equal(칸(r, 방금.sessionId), '방금끝남');
  assert.equal(칸(r, 오래.sessionId), '오래쉼');
  assert.equal(칸(r, 오래끊김.sessionId), '오래쉼');
  assert.equal(칸(r, 막.sessionId), '일하는중');
  assert.equal(칸(r, 막종료.sessionId), '보냄', '앱 종료 표식이 있으면 막 쓰인 원문이어도 끊긴 것');
  assert.equal(칸(r, 막보정.sessionId), '보냄', '다시 뜬 CLI의 보정 줄은 끝난 차례 — 막 쓰였어도 깨운다');
  assert.equal(칸(r, 루프.sessionId), '일하는중');
  const 전부 = 판([오래, 오래끊김], new Map(), { 전부: true });
  assert.equal(칸(전부, 오래.sessionId), '보냄');
  assert.equal(칸(전부, 오래끊김.sessionId), '보냄');
});

test('나누기: 끊긴 세션을 먼저, 그 안에서는 최근 것부터 보낸다', () => {
  const 쉼 = 기록({ lastActivityAt: 지금 - 30 * 분 });
  const 옛끊김 = 기록({ lastActivityAt: 지금 - 3 * 일, error: 'API Error', errorAt: 지금 - 3 * 일 });
  const 새끊김 = 기록({ lastActivityAt: 지금 - 2 * 60 * 분, error: 'API Error', errorAt: 지금 - 2 * 60 * 분 });
  const r = 판([쉼, 옛끊김, 새끊김]);
  assert.deepEqual(r.보냄.map((s) => s.id), [새끊김.sessionId, 옛끊김.sessionId, 쉼.sessionId]);
});

test('나누기: 최상위·권한 우회 모드 세션은 보내지 않고 직접입력으로 먼저 알린다(곁 세션은 받는다)', () => {
  const 끊김 = { error: "You've hit your session limit", errorAt: 지금 - 30 * 분 };
  const 우회 = (덧) => 기록({ permissionMode: 'bypassPermissions', ...끊김, ...덧 });
  const 최상위 = 우회({ title: '최상위 우회' });
  const 부모 = 기록({ title: '곁 부모', ...끊김 });
  const 곁우회 = 우회({ title: '곁 우회', spawnedFrom: { sessionId: 부모.sessionId } });
  const 떼어낸 = 우회({ title: '떼어 낸 우회', spawnedFrom: { sessionId: 부모.sessionId }, lineageDetached: true });
  const 자동 = 기록({ title: '최상위 자동', permissionMode: 'auto', ...끊김 });
  const 로그로우회 = 기록({ title: '기록엔 모드 없음', ...끊김 });
  const 거절뒤그대로 = 기록({ title: '거절 뒤 그대로', permissionMode: 'auto', lastActivityAt: 지금 - 60 * 분, ...끊김 });
  const 거절뒤움직임 = 기록({ title: '거절 뒤 움직임', permissionMode: 'auto', lastActivityAt: 지금 - 20 * 분, ...끊김 });
  const 모두 = [최상위, 부모, 곁우회, 떼어낸, 자동, 로그로우회, 거절뒤그대로, 거절뒤움직임];
  const 모드들 = new Map([[로그로우회.sessionId, { 모드: 'bypassPermissions', 시각: 지금 - 2 * 일 }]]);
  const 거절들 = new Map([
    [거절뒤그대로.sessionId, 지금 - 50 * 분],
    [거절뒤움직임.sessionId, 지금 - 50 * 분],
  ]);
  const r = 판(모두, new Map(), { 모드들, 거절들 });
  for (const s of [최상위, 떼어낸, 로그로우회, 거절뒤그대로]) assert.equal(칸(r, s.sessionId), '직접입력', s.title);
  for (const s of [부모, 곁우회, 자동, 거절뒤움직임]) assert.equal(칸(r, s.sessionId), '보냄', s.title);
  const 최상위판 = r.직접입력.find((s) => s.id === 최상위.sessionId);
  assert.equal(최상위판.직접, '최상위·권한 우회 모드라 다른 세션 글을 받지 않음');
  assert.equal(최상위판.이유, '사용량 한도로 끊김', '깨울 까닭은 그대로 남긴다');
  assert.match(r.직접입력.find((s) => s.id === 거절뒤그대로.sessionId).직접, /지난번 다른 세션 글을 받지 않았고 그 뒤 움직임 없음/);
  assert.equal(r.보냄.find((s) => s.id === 곁우회.sessionId).우회곁, true, '우회 모드 곁 세션은 보내되 받지 않을 수 있다고 표시한다');

  /* 이 세션도 우회 모드면 모드 갈래가 같아 받으므로 보낸다(우회끼리 표시 — 10-21 실측 4개 모두 받음). */
  const 우회에서 = 판(모두, new Map(), { 모드들, 거절들, 내모드: 'bypassPermissions' });
  assert.equal(칸(우회에서, 최상위.sessionId), '보냄');
  assert.equal(우회에서.보냄.find((s) => s.id === 최상위.sessionId).우회끼리, true);
  assert.equal(칸(우회에서, 거절뒤그대로.sessionId), '보냄', '지난 거절은 다른 모드 세션이 보낸 글이었을 수 있다');
});

test('나누기: 사용량과 상관없이 깨울 세션은 모두 보낸다 — 마감 → 끊김(최근 것부터) → 쉼 차례로(11-13 「나눠깨우지마」)', () => {
  const 끊김 = (덧) => 기록({ error: 'API Error', errorAt: 지금 - 30 * 분, ...덧 });
  const 큰끊김 = 끊김({ title: '큰 끊김', lastActivityAt: 지금 - 30 * 분 });
  const 작은끊김 = 끊김({ title: '작은 끊김', lastActivityAt: 지금 - 40 * 분 });
  const 쉼 = 기록({ title: '쉼', lastActivityAt: 지금 - 20 * 분 });
  const 마감쉼 = 기록({ title: '공모전 접수 마감 10-21', lastActivityAt: 지금 - 50 * 분 });
  const 영상마감 = 기록({ title: '영상 마감 처리', lastActivityAt: 지금 - 6 * 60 * 분 });
  const 일하는 = 기록({ title: '일하는 중' });
  const 문맥들 = new Map([
    [큰끊김.sessionId, 90 * 만],
    [작은끊김.sessionId, 10 * 만],
    [쉼.sessionId, 50 * 만],
  ]);
  /* 옛 한도 옵션을 넘겨도(사용 100%) 나누지 않는다. */
  const r = 판([큰끊김, 작은끊김, 쉼, 마감쉼, 영상마감, 일하는], new Map(), { 문맥들, busy: [일하는.sessionId], 한도: { 사용: 100 } });
  assert.deepEqual(
    r.보냄.map((s) => s.제목),
    ['공모전 접수 마감 10-21', '큰 끊김', '작은 끊김', '쉼', '영상 마감 처리'],
    '날짜 없는 「마감」은 마감이 아니다',
  );
  assert.equal(r.보냄[0].마감, true);
  assert.equal(r.보냄[1].문맥, '90만');
  assert.equal(r.보냄[1].몫, undefined, '몫(한도 어림)은 더 붙이지 않는다');
  assert.equal(r.한도대기, undefined, '한도대기 칸은 없다');
  assert.equal(r.한도, undefined);
});

test('원문 끝: 마지막 실제 응답의 문맥 크기와 마지막 보고 글', () => {
  const 쓴답 = {
    type: 'assistant',
    timestamp: new Date(지금 - 70 * 분).toISOString(),
    message: {
      role: 'assistant',
      model: 'claude-opus-5-5',
      content: [{ type: 'text', text: '남은 일은 없습니다.' }],
      usage: { input_tokens: 2, cache_creation_input_tokens: 3000, cache_read_input_tokens: 700000, output_tokens: 90 },
    },
  };
  const 한도답 = {
    type: 'assistant',
    timestamp: new Date(지금 - 60 * 분).toISOString(),
    isApiErrorMessage: true,
    message: {
      role: 'assistant',
      model: '<synthetic>',
      content: [{ type: 'text', text: "You've hit your session limit" }],
      usage: { input_tokens: 0, cache_creation_input_tokens: 0, cache_read_input_tokens: 0, output_tokens: 0 },
    },
  };
  assert.equal(고르기.문맥크기([사람('해 줘'), 쓴답, 한도답]), 703002, '한도 오류 글(usage 0)은 건너뛴다');
  assert.equal(고르기.문맥크기([사람('해 줘')]), 0);
  assert.deepEqual(
    고르기.마지막보고([사람('해 줘'), { ...쓴답, uuid: 'u1' }, { ...한도답, uuid: 'u2' }]),
    { 글: '남은 일은 없습니다.', 온전: true, uuid: 'u2' },
    '한도 오류 글은 보고가 아니고, uuid는 원문 마지막 응답 줄 것이다',
  );
  /* 보고 → 도구 → 짧은 마무리 글: 그 차례의 응답 글을 모두 잇는다(마지막 글만 보면 앞의 「확인 못함」을 놓친다). */
  const 여러글 = 고르기.마지막보고([사람('해 줘'), 답('보고: CI는 확인하지 못했습니다.'), 도구부름(), 도구결과('ok'), 답('보관하겠습니다.')]);
  assert.equal(여러글.글, '보고: CI는 확인하지 못했습니다.\n보관하겠습니다.');
  assert.equal(여러글.온전, true);
  assert.equal(고르기.마지막보고([쓴답, 도구부름(), 도구결과(보정), 답('No response requested.')]).글, '남은 일은 없습니다.');
  assert.equal(고르기.마지막보고([쓴답, 도구부름(), 도구결과('ok')]).온전, false, '읽은 범위에 차례를 연 글이 없으면 온전하지 않다');
  assert.deepEqual(고르기.마지막보고([사람('해 줘')]), { 글: '', 온전: true, uuid: '' });
});

test('보고걸림: 남은 일이 없다고 밝힌 보고만 깨끗, 남은 일·미확인·유호님 할 일·앞으로 할 일·질문·끝맺음 없음은 걸림', () => {
  const 깨끗 = [
    '그래서 이 작업으로 남은 일은 없습니다.',
    '적용안을 쓸 줄이 없어서 그대로 끝냈습니다.',
    '판단할 팁 줄이 없었어요.',
    '남의 미커밋 수정과 origin이 넣은 줄은 그대로 두었습니다. 남은 일은 없습니다.',
    '커밋 다섯 개가 모두 origin에 있고, 워크트리에 미커밋 변경과 돌고 있는 작업은 없습니다. 남은 일은 없습니다.',
    '그 세션에 답했습니다. 이 세션은 그대로 종료하셔도 됩니다.',
    'synk-tip review: 0 pending rows. 끝냈습니다.',
    '오늘 기준 93일 남았습니다. 더 할 일은 없습니다.',
    '공개 주소는 https://synk.im/world?x=1 입니다. 다시 배포할 필요는 없습니다. 남은 일은 없습니다.',
    '할 일이 없어서 그대로 끝냈습니다.',
  ];
  for (const 글 of 깨끗) assert.equal(고르기.보고걸림(글), '', 글);
  /* 「마쳤습니다·끝났습니다」 같은 일반 완료어나 「필요 없음」만으로는 끝맺음이 아니다(10-20 Fable). */
  for (const 글 of ['작업을 마쳤습니다.', '렌더가 끝났습니다.', '다시 배포할 필요 없이 끝났습니다.', '팁 장부에 대기 중인 줄이 하나도 없습니다.']) {
    assert.equal(고르기.보고걸림(글), '끝맺음 말이 없음', 글);
  }
  const 걸림 = [
    /* 10-20 Fable 검수가 찾은, 예전 판에서 깨끗으로 통과하던 보고들 */
    ['작업을 마쳤습니다. 공개는 내일 하겠습니다.', '「내일」'],
    ['CI가 통과하면 공개할 예정입니다. 남은 일은 없습니다.', '「예정」'],
    ['Fable 검수 에이전트를 띄웠고 결과가 오면 반영하겠습니다. 남은 일은 없습니다.', '「띄웠」'],
    ['검수 대기입니다. 남은 일은 없습니다.', '「대기」'],
    ['push는 하지 않았습니다. 남은 일은 없습니다.', '「않았」'],
    ['커밋은 안 했습니다. 남은 일은 없습니다.', '「안 했」'],
    ['push가 남습니다. 남은 일은 없습니다.', '「남습」'],
    ['올리기가 막혀 트랙에 적었습니다. 남은 일은 없습니다.', '「막혀」'],
    ['영상 렌더 중입니다. 남은 일은 없습니다.', '「더 중입니다」'],
    ['운영 반영은 다음 세션이 맡습니다. 남은 일은 없습니다.', '「다음 세션」'],
    ['17판 세션이 합니다. 남은 일은 없습니다.', '「세션이 합」'],
    ['prod deploy not yet. 남은 일은 없습니다.', '「not yet」'],
    ['남은 작업은 다 끝나지 않았습니다.', '「남은 작업」'],
    ['할 일이 모두 끝난 것은 아닙니다.', '「할 일이」'],
    ['남은 일이 없다고는 못 합니다.', '「남은 일」'],
    ['남은 일은 없습니다. **이대로 띄울까요?**', '「까요」'],
    ['남은 일은 없습니다. 어느 쪽이 좋습니까?**', '「습니까」'],
    ['제 커밋을 origin에 올렸습니다. CI 미확인.', '「미확인」'],
    ['origin CI 결과는 확인하지 않았어요. 여기서 끝이에요.', '「확인하지 않」'],
    ['마쳤습니다. 휴대폰에서 하실 것: 인스타 댓글 고정만 남았어요.', '「하실 것」'],
    ['로그인 마무리는 못 했고, 유호님 몫으로 남겼습니다.', '「못 했」'],
    ['로그인이 필요한 마무리는 유호님 몫입니다. 끝냈습니다.', '「필요」'],
    ['끝냈습니다. 배포는 확인 필요.', '「필요」'],
    ['남은 건 댓글 고정뿐입니다. 끝냈습니다.', '「남은 건」'],
    ['유호님이 할 일은 업로드 확인입니다. 마쳤습니다.', '「할 일은」'],
    ['유호님이 보시고 고르시면 됩니다. 마쳤습니다.', '「보시고」'],
    ['공개는 아직 하지 않았습니다. 마쳤습니다.', '「아직」'],
    ['두 세션이 이어서 맡고 있어 보관하지 않고 그대로 둡니다.', '「세션이 이어」'],
    ['남은 일 셋은 새 작업 카드로 남겨 두었습니다.', '「남은 일」'],
    ['다 했습니다. 다음 묶음도 바로 띄울까요?', '「다음 묶음」'],
    ['다 끝냈습니다. 이대로 둘까요?', '「까요」'],
    ['올렸습니다.', '끝맺음 말이 없음'],
  ];
  for (const [글, 기대] of 걸림) assert.equal(고르기.보고걸림(글), 기대, 글);
});

/* ── 파일에서 끝까지 ─────────────────────────────────────────────────── */

function 임시폴더() {
  return fs.mkdtempSync(path.join(os.tmpdir(), '이어서-'));
}

function 원문쓰기(뿌리, 기록값, 메시지들, 꼬리 = '') {
  const 폴더 = path.join(뿌리, 고르기.원문폴더이름(기록값.cwd));
  fs.mkdirSync(폴더, { recursive: true });
  const 메타 = JSON.stringify({ type: 'custom-title', customTitle: 'x' });
  const 줄들 = [메타, ...메시지들.map((m) => JSON.stringify(m)), 메타];
  fs.writeFileSync(path.join(폴더, `${기록값.cliSessionId}.jsonl`), `${줄들.join('\n')}\n${꼬리}`);
}

test('실행: 기록·원문 폴더를 읽어 칸을 나누고, --busy·이 세션이 없으면 고르지 않는다', (t) => {
  const 바탕 = 임시폴더();
  t.after(() => fs.rmSync(바탕, { recursive: true, force: true }));
  const 기록폴더 = path.join(바탕, 'sessions', 'acct', 'org');
  const 원문뿌리 = path.join(바탕, 'projects');
  fs.mkdirSync(기록폴더, { recursive: true });
  const 나 = 기록({ title: '이어서 실행' });
  const 한도 = 기록({ title: '한도' });
  const 재시작 = 기록({ title: '재시작', cwd: 'C:\\work\\repo\\.claude\\worktrees\\abc' });
  const 끝 = 기록({ title: '끝남' });
  const 원문없음 = 기록({ title: '원문 없음' });
  const 보관됨 = 기록({ title: '보관됨', isArchived: true });
  const 예약완료 = 기록({ title: '예약 완료', scheduledTaskId: 'tip', postTurnSummary: { status_category: 'completed', summarizes_uuid: 'u-예약' } });
  const 원문없는완료 = 기록({ title: '원문 없는 완료', postTurnSummary: { status_category: 'completed', summarizes_uuid: 'u-원문없음' } });
  for (const r of [나, 한도, 재시작, 끝, 원문없음, 보관됨, 예약완료, 원문없는완료]) {
    fs.writeFileSync(path.join(기록폴더, `${r.sessionId}.json`), JSON.stringify(r));
  }
  fs.writeFileSync(path.join(기록폴더, 'archived-sessions.idx'), 'x');
  원문쓰기(원문뿌리, 한도, [사람('해 줘'), 답("You've hit your session limit · resets 8:20pm", 지금 - 40 * 분, { isApiErrorMessage: true })]);
  /* 메시지 뒤에 메타 줄이 1MB 넘게 붙어 있어도 읽는 범위를 넓혀 찾는다. */
  const 큰꼬리 = `${JSON.stringify({ type: 'attachment', attachment: { type: 'x', content: 'x'.repeat(1000) } })}\n`.repeat(1400);
  원문쓰기(원문뿌리, 재시작, [도구부름(), 도구결과(보정), 답('No response requested.')], 큰꼬리);
  원문쓰기(원문뿌리, 끝, [사람('해 줘'), 답('다 했습니다.')]);
  원문쓰기(원문뿌리, 예약완료, [사람('예약 실행'), { ...답('적용안을 쓸 줄이 없어서 그대로 끝냈습니다.'), uuid: 'u-예약' }]);

  const 공통 = ['--기록', 기록폴더, '--원문', 원문뿌리, '--지금', new Date(지금).toISOString()];
  const 결과 = 고르기.실행(['--self', 나.sessionId, '--busy', '', ...공통], {});
  assert.equal(결과.ok, true, JSON.stringify(결과));
  assert.equal(결과.세션수, 6);
  assert.deepEqual(new Set(결과.보냄.map((s) => s.제목)), new Set(['한도', '재시작', '끝남', '원문 없음', '원문 없는 완료']));
  assert.deepEqual(결과.보관.map((s) => s.제목), ['예약 완료'], '원문이 깨끗하게 끝난 예약 실행만 보관한다');
  assert.match(결과.보냄.find((s) => s.제목 === '원문 없는 완료').이유, /마지막 보고를 읽지 못함/, '원문을 못 읽으면 완료여도 깨운다');
  assert.equal(결과.보냄.find((s) => s.제목 === '한도').이유, '사용량 한도로 끊김');
  assert.equal(결과.보냄.find((s) => s.제목 === '재시작').이유, '앱 재시작·계정 전환으로 끊김');
  assert.equal(결과.보냄.find((s) => s.제목 === '재시작').워크트리, true);
  assert.equal(결과.지금, new Date(지금).toISOString(), '고른 시각 — 4단계 받았나의 --보낸때로 넘긴다');
  assert.ok(결과.알림.some((a) => a.includes('원문을 못 찾은 세션 2개')), JSON.stringify(결과.알림));
  assert.ok(!결과.알림.some((a) => a.includes('한도')), '한도 알림은 없다(나눠 깨우지 않는다)');
  assert.equal(결과.한도, undefined);
  assert.equal(결과.기억, undefined, '미룸 파일은 없다');

  const 바쁨 = 고르기.실행(['--self', 나.sessionId, '--busy', `${한도.sessionId},${재시작.sessionId.slice(6, 14)}`, ...공통], {});
  assert.deepEqual(바쁨.일하는중.map((s) => s.제목).sort(), ['재시작', '한도']);
  assert.ok(!바쁨.알림.some((a) => a.includes('기록에 없는')), '앞부분으로 준 id도 기록에 있는 것으로 센다');

  /* 기록 하나가 깨져 있으면 곁 세션 관계를 믿을 수 없으니 바로 보관하지 않는다. */
  fs.writeFileSync(path.join(기록폴더, 'local_eeeeeeee-0000-4000-8000-000000000000.json'), '{');
  const 깨짐 = 고르기.실행(['--self', 나.sessionId, '--busy', '', ...공통], {});
  assert.equal(깨짐.보관.length, 0);
  assert.ok(깨짐.보냄.some((s) => s.제목 === '예약 완료'));
  assert.ok(깨짐.알림.some((a) => a.includes('읽지 못한 세션 기록 1개')));

  assert.equal(고르기.실행(['--self', 나.sessionId, ...공통], {}).ok, false, '--busy가 없으면 고르지 않는다');
  assert.equal(고르기.실행(['--self', 'local_ffffffff-0000-4000-8000-000000000000', '--busy', '', ...공통], {}).ok, false);
  assert.equal(고르기.실행(['--busy', '', ...공통], {}).ok, false);
  assert.throws(() => 고르기.실행(['--모름'], {}), /모르는 인자/);
});

test('실행: 앱 기록의 isStarred(사이드바 고정)를 읽어 일을 끝낸 고정 세션은 고정 칸에 두고, 핀을 풀면 지금처럼 고른다', (t) => {
  const 바탕 = 임시폴더();
  t.after(() => fs.rmSync(바탕, { recursive: true, force: true }));
  const 기록폴더 = path.join(바탕, 'sessions', 'acct', 'org');
  const 원문뿌리 = path.join(바탕, 'projects');
  fs.mkdirSync(기록폴더, { recursive: true });
  const 나 = 기록({ title: '이어서 실행' });
  const 고정 = 기록({ title: '고정', isStarred: true, postTurnSummary: { status_category: 'completed', summarizes_uuid: 'u-고정' } });
  const 핀풂 = 기록({ title: '핀 풂', isStarred: false });
  for (const r of [나, 고정, 핀풂]) fs.writeFileSync(path.join(기록폴더, `${r.sessionId}.json`), JSON.stringify(r));
  원문쓰기(원문뿌리, 고정, [사람('이어서 해'), { ...답('고정돼 있어서 보관이 거절됐어요. 보관은 보류했어요.'), uuid: 'u-고정' }]);
  원문쓰기(원문뿌리, 핀풂, [사람('해 줘'), 답('다 했습니다.')]);
  const 결과 = 고르기.실행(['--self', 나.sessionId, '--busy', '', '--기록', 기록폴더, '--원문', 원문뿌리, '--지금', new Date(지금).toISOString()], {});
  assert.equal(결과.ok, true, JSON.stringify(결과));
  assert.deepEqual(결과.고정.map((s) => s.제목), ['고정']);
  assert.deepEqual(결과.보냄.map((s) => s.제목), ['핀 풂']);
});

test('원문 끝: 읽는 범위 끝까지 메시지가 없으면 빈 목록(모름)이다', (t) => {
  const 바탕 = 임시폴더();
  t.after(() => fs.rmSync(바탕, { recursive: true, force: true }));
  const 기록값 = 기록({});
  const 꼬리 = `${JSON.stringify({ type: 'attachment', attachment: { content: 'y'.repeat(2000) } })}\n`.repeat(200);
  원문쓰기(바탕, 기록값, [사람('해 줘'), 답('다 했습니다.')], 꼬리);
  const 파일 = 고르기.원문찾기(바탕, 기록값);
  assert.deepEqual(고르기.원문끝메시지(파일, 6, [64 * 1024, 128 * 1024]), [], '범위 안에 메시지가 없으면 비어 있다');
  assert.equal(고르기.끝판정(고르기.원문끝메시지(파일, 6, [64 * 1024, 128 * 1024])).종류, '모름');
  assert.equal(고르기.끝판정(고르기.원문끝메시지(파일)).종류, '끝남', '기본 범위면 찾는다');
});

test('지금계정폴더: 돌려 쓴 로그까지 보고 가장 늦은 로그인 줄을 고르며, 못 찾으면 확실하지 않다고 표시한다', (t) => {
  const 바탕 = 임시폴더();
  t.after(() => fs.rmSync(바탕, { recursive: true, force: true }));
  const 뿌리 = path.join(바탕, 'claude-code-sessions');
  const A = ['aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'];
  const B = ['cccccccc-cccc-4ccc-8ccc-cccccccccccc', 'dddddddd-dddd-4ddd-8ddd-dddddddddddd'];
  for (const [계정, 조직] of [A, B]) {
    fs.mkdirSync(path.join(뿌리, 계정, 조직), { recursive: true });
    fs.writeFileSync(path.join(뿌리, 계정, 조직, 'local_1.json'), '{}');
  }
  const 로그폴더 = path.join(바탕, 'logs');
  fs.mkdirSync(로그폴더);
  const 줄 = (시각, [계정, 조직]) =>
    `${시각} [info] [LocalSessionManager] Initialization succeeded — accountId=${계정}, orgId=${조직}, existingSessions=0`;
  /* 막 돌려 써서 main.log에는 로그인 줄이 없고, main1.log에 두 번 있다. */
  fs.writeFileSync(path.join(로그폴더, 'main.log'), '2026-10-20 19:30:00 [info] something\r\n');
  fs.writeFileSync(path.join(로그폴더, 'main1.log'), [줄('2026-10-20 18:14:17', B), 줄('2026-10-20 19:23:16', A), ''].join('\r\n'));
  fs.writeFileSync(path.join(로그폴더, 'main2.log'), [줄('2026-10-19 10:00:00', B), ''].join('\r\n'));
  const 로그들 = fs.readdirSync(로그폴더).map((f) => path.join(로그폴더, f));
  const 로그로 = 고르기.지금계정폴더({ 뿌리들: [뿌리], 로그들 });
  assert.equal(로그로.폴더, path.join(뿌리, A[0], A[1]));
  assert.equal(로그로.확실, true);
  assert.match(로그로.근거, /19:23:16/);

  const 나중 = new Date(Date.now() + 60 * 1000);
  fs.utimesSync(path.join(뿌리, B[0], B[1]), 나중, 나중);
  const 로그없이 = 고르기.지금계정폴더({ 뿌리들: [뿌리], 로그들: [] });
  assert.equal(로그없이.폴더, path.join(뿌리, B[0], B[1]));
  assert.equal(로그없이.확실, false);
  assert.equal(고르기.지금계정폴더({ 뿌리들: [], 로그들: [] }), null);
});

test('로그후보: 앱 로그 폴더의 main.log와 돌려 쓴 main1.log…를 모두 찾는다', (t) => {
  const 바탕 = 임시폴더();
  t.after(() => fs.rmSync(바탕, { recursive: true, force: true }));
  const 로그폴더 = path.join(바탕, 'Claude', 'logs');
  fs.mkdirSync(로그폴더, { recursive: true });
  for (const f of ['main.log', 'main1.log', 'main3.log', 'renderer.log']) fs.writeFileSync(path.join(로그폴더, f), 'x');
  const 찾음 = 고르기.로그후보({ LOCALAPPDATA: 바탕 }).map((p) => path.basename(p)).sort();
  assert.deepEqual(찾음, ['main.log', 'main1.log', 'main3.log']);
});

/* 원문에 남는 실제 응답 한 줄(문맥 크기 usage 포함). */
const 응답 = (문맥, 시각) => ({
  type: 'assistant',
  timestamp: new Date(시각).toISOString(),
  message: {
    role: 'assistant',
    model: 'claude-opus-5-5',
    content: [{ type: 'tool_use', id: 't1', name: 'Bash', input: {} }],
    usage: { input_tokens: 2, cache_creation_input_tokens: 1000, cache_read_input_tokens: 문맥 - 1002, output_tokens: 50 },
  },
});

test('실행: 옛 --한도·--한도풀림을 넘겨도 멈추지 않고 모두 깨우며, 미룸 파일을 쓰지 않는다', (t) => {
  const 바탕 = 임시폴더();
  t.after(() => fs.rmSync(바탕, { recursive: true, force: true }));
  const 기록폴더 = path.join(바탕, 'sessions', 'acct', 'org');
  const 원문뿌리 = path.join(바탕, 'projects');
  const 설정 = path.join(바탕, 'config');
  fs.mkdirSync(기록폴더, { recursive: true });
  const 나 = 기록({ title: '이어서 실행' });
  const 앞 = 기록({ title: '앞 끊김', error: 'API Error', errorAt: 지금 - 30 * 분, lastActivityAt: 지금 - 30 * 분 });
  const 뒤 = 기록({ title: '뒤 끊김', error: 'API Error', errorAt: 지금 - 40 * 분, lastActivityAt: 지금 - 40 * 분 });
  for (const r of [나, 앞, 뒤]) fs.writeFileSync(path.join(기록폴더, `${r.sessionId}.json`), JSON.stringify(r));
  원문쓰기(원문뿌리, 앞, [사람('해 줘'), 응답(50 * 만, 지금 - 31 * 분), 답('API Error: 500', 지금 - 30 * 분, { isApiErrorMessage: true })]);
  원문쓰기(원문뿌리, 뒤, [사람('해 줘'), 응답(50 * 만, 지금 - 41 * 분), 답('API Error: 500', 지금 - 40 * 분, { isApiErrorMessage: true })]);
  const 공통 = ['--self', 나.sessionId, '--busy', '', '--기록', 기록폴더, '--원문', 원문뿌리, '--지금', new Date(지금).toISOString()];

  /* 예전이면 사용 88%에서 앞 하나만 깨우고 뒤를 미뤘다. */
  const 옛인자 = 고르기.실행([...공통, '--한도', '88', '--한도풀림', '2026-10-20T16:40:00.168Z'], { CLAUDE_CONFIG_DIR: 설정 });
  assert.equal(옛인자.ok, true, JSON.stringify(옛인자));
  assert.deepEqual(옛인자.보냄.map((s) => s.제목), ['앞 끊김', '뒤 끊김']);
  assert.equal(옛인자.보냄[0].문맥, '50만');
  assert.ok(옛인자.알림.some((a) => a.includes('--한도는 11-13부터 쓰지 않습니다')), JSON.stringify(옛인자.알림));
  assert.equal(fs.existsSync(path.join(설정, '이어서_미룸.json')), false, '미룸 파일을 만들지 않는다');
  const 빠짐 = 고르기.실행([...공통, '--한도', '--전부'], {});
  assert.equal(빠짐.ok, true, '값이 빠진 --한도는 다음 인자를 먹지 않는다');
  assert.deepEqual(빠짐.보냄.map((s) => s.제목), ['앞 끊김', '뒤 끊김']);
  assert.throws(() => 고르기.실행([...공통, '--미룸파일', path.join(바탕, 'x.json')], {}), /모르는 인자: --미룸파일/);
});

test('실행: 우회 모드에서 치면 최상위·우회 세션에도 보낸다고 알리고, 자동 모드에서는 직접입력으로 뺀다', (t) => {
  const 바탕 = 임시폴더();
  t.after(() => fs.rmSync(바탕, { recursive: true, force: true }));
  const 나 = 기록({ title: '이어서 실행' });
  const 우회 = 기록({ title: '최상위 우회', permissionMode: 'bypassPermissions', error: 'API Error', errorAt: 지금 - 30 * 분 });
  for (const r of [나, 우회]) fs.writeFileSync(path.join(바탕, `${r.sessionId}.json`), JSON.stringify(r));
  const 기본 = ['--self', 나.sessionId, '--busy', '', '--기록', 바탕, '--원문', path.join(바탕, 'p'), '--지금', new Date(지금).toISOString()];
  const 자동에서 = 고르기.실행([...기본, '--내모드', 'auto'], {});
  assert.equal(칸(자동에서, 우회.sessionId), '직접입력');
  const 우회에서 = 고르기.실행([...기본, '--내모드', 'bypassPermissions'], {});
  assert.equal(칸(우회에서, 우회.sessionId), '보냄');
  assert.ok(
    우회에서.알림.some((a) => a.includes('이 세션이 권한 우회 모드라 최상위·우회 모드 세션 1개에도 보냅니다')),
    JSON.stringify(우회에서.알림),
  );
  assert.ok(!우회에서.알림.some((a) => a.includes('실측하지 않았습니다')), '우회 모드에서 보내는 길은 10-21 실측으로 맞아 실측 전이라는 알림을 붙이지 않는다');
});

test('로그읽기: 다른 세션 글을 받지 않은 때(refused)와 띄울 때의 권한 모드를 세션별 마지막 값으로 뽑는다', (t) => {
  const 바탕 = 임시폴더();
  t.after(() => fs.rmSync(바탕, { recursive: true, force: true }));
  const A = 'local_aaaaaaaa-0000-4000-8000-000000000000';
  const B = 'local_bbbbbbbb-0000-4000-8000-000000000000';
  const C = 'local_cccccccc-0000-4000-8000-000000000000';
  const 꼬리 = (모드) => `provisional=false source=unknown autoState=unknown requested=${모드} effective=${모드} mdmAutoOff=false`;
  const 입력 = '192ef09a-066d-483d-995d-05a8373c19c9';
  const D = 'local_dddddddd-0000-4000-8000-000000000000';
  fs.writeFileSync(path.join(바탕, 'main1.log'), [`2026-10-20 19:00:00 [info] [permissionMode] spawn ${A} mode=default ${꼬리('default')}`, ''].join('\r\n'));
  fs.writeFileSync(
    path.join(바탕, 'main.log'),
    [
      `2026-10-20 20:44:25 [info] [permissionMode] spawn ${A} mode=auto ${꼬리('auto')}`,
      `2026-10-20 20:45:03 [info] [permissionMode] spawn ${A} mode=bypassPermissions ${꼬리('bypassPermissions')}`,
      `2026-10-20 20:46:00 [info] [permissionMode] spawn ${D} mode=auto provisional=false source=unknown autoState=unknown requested=auto effective=default mdmAutoOff=true`,
      `2026-10-20 20:45:10 [info] [LocalSessionManager] CLI undelivered input ${입력} for ${B} without running it — settled (hold=false cycle=true next=false)`,
      `2026-10-20 20:45:10 [warn] [LocalSessionManager] peer input ${입력} for ${B} drew no acknowledgement from the CLI in 45005ms — settled as undelivered (ownedCycle=true)`,
      `2026-10-20 20:49:27 [info] [LocalSessionManager] CLI refused input ${입력} for ${B} without running it — settled (hold=false cycle=false next=false)`,
      `2026-10-20 20:50:00 [info] [LocalSessionManager] CLI undelivered input ${입력} for ${C} without running it — settled (hold=false cycle=true next=false)`,
      '',
    ].join('\r\n'),
  );
  const 때 = (s) => Date.parse(`2026-10-20T${s}`); // 앱 로그는 PC 시간대로 적힌다
  const { 거절들, 모드들 } = 고르기.로그읽기(['main1.log', 'main.log'].map((f) => path.join(바탕, f)));
  assert.equal(거절들.get(B), 때('20:49:27'));
  assert.equal(거절들.has(C), false, '45초 무응답(undelivered)은 늦게라도 들어갈 수 있어 세지 않는다');
  assert.deepEqual(모드들.get(A), { 모드: 'bypassPermissions', 시각: 때('20:45:03') }, '파일 순서가 아니라 줄 시각으로 마지막 모드를 고른다');
  assert.equal(모드들.get(D).모드, 'default', '요청한 모드가 막혀 실제 모드(effective)가 다르면 실제 모드를 쓴다');
});

test('워크트리상태: git으로 미커밋·미푸시를 세고, 다시 쌓아 올린 커밋은 올라간 것으로, origin에 없는 커밋은 공용 master에 있어도 미푸시로 친다', (t) => {
  const 바탕 = 임시폴더();
  t.after(() => fs.rmSync(바탕, { recursive: true, force: true }));
  const g = (폴더, ...인자) =>
    execFileSync('git', ['-C', 폴더, '-c', 'user.name=시험', '-c', 'user.email=test@example.invalid', ...인자], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    });
  const 원격 = path.join(바탕, 'origin.git');
  execFileSync('git', ['init', '-q', '--bare', '-b', 'master', 원격], { stdio: 'ignore' });
  const 본 = path.join(바탕, 'main');
  execFileSync('git', ['clone', '-q', 원격, 본], { stdio: 'ignore' });
  g(본, 'config', 'core.autocrlf', 'false');
  const 커밋 = (폴더, 파일, 제목) => {
    fs.writeFileSync(path.join(폴더, 파일), `${파일}\n`);
    g(폴더, 'add', 파일);
    g(폴더, 'commit', '-q', '-m', 제목);
  };
  커밋(본, 'a.txt', '처음');
  g(본, 'push', '-q', 'origin', 'HEAD:master');
  const wt = path.join(바탕, 'wt');
  g(본, 'worktree', 'add', '-q', '-b', 'claude/wt', wt);
  const 상태 = () => 고르기.워크트리상태({ worktreePath: wt });
  assert.deepEqual(상태(), { 깨끗: true, 미커밋: 0, 미푸시: 0 });
  fs.writeFileSync(path.join(wt, 'b.txt'), 'b\n');
  assert.equal(상태().까닭, '미커밋 1', '추적하지 않는 새 파일도 센다(보관하면 워크트리와 함께 지워진다)');
  g(wt, 'add', 'b.txt');
  g(wt, 'commit', '-q', '-m', '곁 세션 일');
  assert.equal(상태().까닭, '미푸시 1');
  /* 내커밋.js 올리기처럼 origin 위에 같은 변경을 다시 쌓아 올리면 커밋 번호가 달라도 올라간 것으로 본다. */
  const 곁커밋 = g(wt, 'rev-parse', 'HEAD').trim();
  커밋(본, 'c.txt', '남의 일');
  g(본, 'cherry-pick', 곁커밋);
  g(본, 'push', '-q', 'origin', 'HEAD:master');
  assert.notEqual(g(본, 'rev-parse', 'HEAD').trim(), 곁커밋);
  assert.deepEqual(상태(), { 깨끗: true, 미커밋: 0, 미푸시: 0 });
  /* 공용 작업본 master에만 있고 origin에 없는 커밋(물려받은 미푸시 꼬리, master에 합친 이 세션 커밋)은 미푸시로 친다 —
   * 「origin에 반영됐을 때만 보관」을 지키는 보수 쪽이다. 그 세션을 깨워 스스로 정하게 한다(10-20 Fable). */
  커밋(본, 'd.txt', '공용 꼬리');
  const wt2 = path.join(바탕, 'wt2');
  g(본, 'worktree', 'add', '-q', '-b', 'claude/wt2', wt2);
  assert.deepEqual(고르기.워크트리상태({ worktreePath: wt2 }), { 깨끗: false, 미커밋: 0, 미푸시: 1, 까닭: '미푸시 1' });
  /* 분리된 HEAD도 같은 기준으로 센다. */
  g(wt, 'checkout', '-q', '--detach');
  assert.deepEqual(상태(), { 깨끗: true, 미커밋: 0, 미푸시: 0 });
  assert.deepEqual(고르기.워크트리상태({ cwd: path.join(바탕, '.claude', 'worktrees', '없음') }), { 깨끗: false, 까닭: '폴더를 찾지 못함' });
  assert.deepEqual(고르기.워크트리상태({ cwd: 'C:\\work\\repo' }), { 깨끗: false, 까닭: '폴더를 찾지 못함' }, '워크트리가 아닌 폴더는 보지 않는다');
});

/* ── 받았나(4단계 다시 보내기) ─────────────────────────────────────────── */

const 초 = 1000;
/* 앱 로그는 이 PC 시간대로 초까지 적는다(스크립트도 PC 시간대로 읽는다). */
function 로그때(ms) {
  const d = new Date(ms);
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}
const 로그줄 = (뒤초, 글, 수준 = 'info') => `${로그때(지금 + 뒤초 * 초)} [${수준}] ${글}`;
const 원문때 = (뒤초) => new Date(지금 + 뒤초 * 초).toISOString();
const 대기열 = (뒤초, operation, content) => ({ type: 'queue-operation', operation, timestamp: 원문때(뒤초), sessionId: 'x', ...(content ? { content } : {}) });
const 세션글 = (보낸이, 본문) => `<cross-session-message from="${보낸이}" name="이어서">\n${본문}\n</cross-session-message>`;
const 다른세션글 = (뒤초, 보낸이, 본문) => ({
  type: 'user',
  isMeta: true,
  timestamp: 원문때(뒤초),
  origin: { kind: 'peer', from: 보낸이, hostInjected: true, fromMode: 'bypass' },
  message: { role: 'user', content: `Another Claude session sent a message:\n${세션글(보낸이, 본문)}` },
});
const 작업알림 =
  "<task-notification>\n<task-id>bstxvwyj7</task-id>\n<status>stopped</status>\n<summary>Background shell command didn't finish before the previous session ended</summary>\n</task-notification>";
const 실제답 = (글, 뒤초) => ({ ...답(글, 지금 + 뒤초 * 초), message: { role: 'assistant', model: 'claude-opus-5-5', content: [{ type: 'text', text: 글 }] } });

test('받았나판정: 받았거나 다른 차례가 돌았으면 다시 보내지 않고, CLI가 떴는데 차례가 없을 때만 한 번 더 보낸다', () => {
  const 판 = (사건, 뒤초) => 고르기.받았나판정(사건, { 이후: 지금, 지금: 지금 + 뒤초 * 초 }).판;
  assert.equal(판({ 떴음: 지금 + 5 * 초, 받음: 지금 + 40 * 초 }, 60), '받음', '늦게라도 받았으면 건너뛴다');
  assert.equal(판({ 떴음: 지금 + 5 * 초, 차례: 지금 + 30 * 초 }, 60), '움직임', '다른 글로 이미 일을 시작했으면 건너뛴다');
  assert.equal(판({ 보관됨: true }, 60), '움직임');
  assert.equal(판({ 떴음: 지금 + 2 * 초, 묶임: 지금 + 45 * 초 }, 60), '묶임', '모드 맞춤으로 묶인 글은 다시 보내도 또 묶인다');
  assert.equal(판({ 기록없음: true }, 60), '모름');
  /* 10-21 06:58·09:31 — CLI는 몇 초 만에 떴는데 그 글이 들어가지 않았다. 보낸 뒤 50초·뜬 뒤 15초를 채우면 다시 보낸다. */
  assert.equal(판({ 떴음: 지금 + 5 * 초 }, 30), '기다림', '묶인 글은 45초 뒤에야 로그에 찍히니 50초는 기다린다');
  assert.equal(판({ 떴음: 지금 + 5 * 초 }, 50), '다시보냄');
  assert.equal(판({ 떴음: 지금 + 45 * 초 }, 55), '기다림', '막 뜬 CLI에는 차례가 열릴 틈을 준다');
  assert.equal(판({ 떴음: 지금 + 45 * 초 }, 60), '다시보냄');
  /* 늦게 뜨는 CLI(원격 제어 연결이 60초 막힘)는 늦게라도 받으니 상한까지 기다리고, 그래도 안 뜨면 다시 보내지 않는다. */
  assert.equal(판({}, 120), '기다림');
  assert.equal(판({}, 299), '기다림');
  assert.equal(판({}, 300), '안뜸');
});

test('받았나로그사건: 보낸 뒤 앱 로그에서 CLI가 뜬 줄·차례가 돈 줄·묶인 줄을 세션마다 첫 시각으로 뽑는다', (t) => {
  const 바탕 = 임시폴더();
  t.after(() => fs.rmSync(바탕, { recursive: true, force: true }));
  const [잃음, 늦게, 묶임, 오류차례, 남] = [새id(), 새id(), 새id(), 새id(), 새id()];
  const cli = '95cb97e0-ad98-4107-9739-129b7179ca86';
  const 입력 = '192ef09a-066d-483d-995d-05a8373c19c9';
  const 로그 = path.join(바탕, 'main.log');
  fs.writeFileSync(
    로그,
    [
      /* 보내기 전의 줄은 세지 않는다 */
      로그줄(-90, `[Stop hook] Query completed for session ${잃음}`),
      로그줄(-90, `Mapping internal session ${잃음} to CLI session ${cli}`),
      /* 10-21 09:31 그대로 — CLI는 6초 만에 떴고 첫 응답 없이 주기가 끝나 쉬었다 */
      로그줄(0, `Resuming session ${잃음} in C:\\work\\repo`),
      로그줄(3, `[CCD CycleHealth] unhealthy cycle for ${오류차례} (3s, hadFirstResponse=true, reason=api_error)`),
      로그줄(4, `[Stop hook] Query completed for session ${남}`),
      로그줄(6, `Mapping internal session ${잃음} to CLI session ${cli}`),
      로그줄(6, `[CCD CycleHealth] healthy cycle for ${잃음} (6s, hadFirstResponse=false)`),
      로그줄(6, `[WarmLifecycle:preview] Starting idle timeout for ${잃음}: 1800s`),
      로그줄(6, `[CliGovernor] at cap=21; would evict ${잃음} (idle 0s) for user spawn`),
      로그줄(45, `[LocalSessionManager] CLI undelivered input ${입력} for ${묶임} without running it — settled (hold=false cycle=true next=false)`),
      로그줄(45, `[LocalSessionManager] peer input ${입력} for ${묶임} drew no acknowledgement from the CLI in 45005ms — settled as undelivered (ownedCycle=true)`, 'warn'),
      /* 10-21 09:36~09:39처럼 원격 제어 연결이 막혀 늦게 떴지만 받았다 */
      로그줄(71, `Mapping internal session ${늦게} to CLI session ${cli.replace('95cb', '96cb')}`),
      로그줄(85, `[CCD start-timing] ${늦게} preflight=27ms worktree=20ms mcp=165ms query=13ms enqueue=62ms init=70479ms first_assistant=14462ms | ccd_overhead=225ms`),
      '',
    ].join('\r\n'),
  );
  const 사건들 = 고르기.받았나로그사건(고르기.로그줄뒤([로그], 지금), [잃음, 늦게, 묶임, 오류차례]);
  const 잃은 = 사건들.get(잃음);
  assert.equal(잃은.떴음, 지금 + 6 * 초);
  assert.equal(잃은.차례, undefined, '보내기 전의 차례와 첫 응답 없는 주기는 차례가 아니다');
  assert.deepEqual([...잃은.CLI들], [cli]);
  assert.equal(사건들.get(늦게).떴음, 지금 + 71 * 초);
  assert.equal(사건들.get(늦게).차례, 지금 + 85 * 초);
  assert.equal(사건들.get(늦게).init, 70479, 'init은 첫 글이 실제로 들어가기까지의 시간이라 차례의 증거로만 남긴다');
  assert.equal(사건들.get(묶임).묶임, 지금 + 45 * 초);
  assert.equal(사건들.get(오류차례).차례, 지금 + 3 * 초, '오류로 끝났어도 첫 응답이 있었으면 차례가 돌았다');
  assert.equal(사건들.has(남), false, '묻지 않은 세션은 모으지 않는다');
  assert.equal(
    고르기.받았나로그사건(고르기.로그줄뒤([로그], 지금, 지금 + 60 * 초), [늦게]).get(늦게).떴음,
    undefined,
    '--지금으로 지난 일괄을 되짚을 때는 그 뒤 줄을 뺀다',
  );
  /* 보낸 뒤 쓰인 적 없는 로그 파일(돌려 쓴 옛 main1.log)은 읽지 않는다. */
  const 옛 = path.join(바탕, 'main1.log');
  fs.writeFileSync(옛, `${로그줄(10, `[Stop hook] Query completed for session ${잃음}`)}\r\n`);
  fs.utimesSync(옛, new Date(지금 - 60 * 분), new Date(지금 - 60 * 분));
  assert.equal(고르기.받았나로그사건(고르기.로그줄뒤([옛, 로그], 지금), [잃음]).get(잃음).차례, undefined);
});

test('받았나원문사건: 끊긴 작업 알림만 들어간 원문은 떴음뿐이고, 이 세션 글이 대기열에 들어가면 받음, 다른 글로 차례가 돌면 차례다', (t) => {
  const 바탕 = 임시폴더();
  t.after(() => fs.rmSync(바탕, { recursive: true, force: true }));
  const 나 = 'local_aaaaaaaa-0000-4000-8000-000000000000';
  const 부모 = 'local_bbbbbbbb-0000-4000-8000-000000000000';
  const 쓰기 = (이름, 줄들) => {
    const p = path.join(바탕, `${이름}.jsonl`);
    fs.writeFileSync(p, `${줄들.map((j) => JSON.stringify(j)).join('\n')}\n`);
    return p;
  };
  /* 10-21 06:58·09:31 그대로 — 다시 뜬 CLI가 끊긴 작업 알림만 넣고 뺐고, /이어서 글은 대기열에 없다. */
  const 잃음 = 쓰기('잃음', [
    다른세션글(-600, 나, '이어서 해.'),
    실제답('지난 /이어서에 답했습니다.', -590),
    대기열(5, 'enqueue', 작업알림),
    대기열(5.1, 'dequeue'),
    { type: 'user', timestamp: 원문때(5.2), origin: { kind: 'task-notification' }, message: { role: 'user', content: 작업알림 } },
  ]);
  assert.deepEqual(고르기.받았나원문사건(잃음, 지금, 나), { 떴음: 지금 + 5 * 초 }, '지난 /이어서 글과 끊긴 작업 알림은 받음·차례가 아니다');
  /* 10-21 00:27 그대로 — 알림 1.2초 뒤에 /이어서 글이 대기열에 들어가 차례가 열렸다. */
  const 받음 = 쓰기('받음', [
    대기열(5, 'enqueue', 작업알림),
    대기열(5.3, 'dequeue'),
    대기열(6.2, 'enqueue', 세션글(나, '이어서 해.')),
    대기열(6.6, 'dequeue'),
    다른세션글(6.6, 나, '이어서 해.'),
    실제답('이어서 합니다.', 19),
  ]);
  assert.equal(고르기.받았나원문사건(받음, 지금, 나).받음, 지금 + 6.2 * 초);
  /* 대기열 줄이 없는 원문(옛 판)도 이 세션 글이 든 user 줄로 받음을 본다. */
  assert.equal(고르기.받았나원문사건(쓰기('옛판', [다른세션글(8, 나, '이어서 해.')]), 지금, 나).받음, 지금 + 8 * 초);
  /* 부모 세션이 다시 보낸 글로 차례가 돌았다(07:04:52) — 이 세션 글은 아니지만 이미 일한다. */
  const 다른 = 쓰기('다른', [대기열(30, 'enqueue', 세션글(부모, '감시가 끊겼어요')), 다른세션글(30, 부모, '감시가 끊겼어요'), 실제답('다시 걸었습니다.', 40)]);
  const 다른사건 = 고르기.받았나원문사건(다른, 지금, 나);
  assert.equal(다른사건.받음, undefined);
  assert.equal(다른사건.차례, 지금 + 30 * 초);
  /* 재시작 보정 줄(도구 결과·No response requested.)은 차례가 아니고, 사람이 친 글·API 오류 응답은 차례다. */
  const 보정줄 = 쓰기('보정', [
    도구결과(보정, 지금 + 5 * 초),
    { ...답('No response requested.', 지금 + 5 * 초), message: { role: 'assistant', model: '<synthetic>', content: [{ type: 'text', text: 'No response requested.' }] } },
  ]);
  assert.deepEqual(고르기.받았나원문사건(보정줄, 지금, 나), {});
  const 사람 = 쓰기('사람', [{ type: 'user', timestamp: 원문때(10), origin: { kind: 'human' }, message: { role: 'user', content: '이어서 해' } }]);
  assert.equal(고르기.받았나원문사건(사람, 지금, 나).차례, 지금 + 10 * 초);
  const 오류 = 쓰기('오류', [답("You've hit your session limit", 지금 + 12 * 초, { isApiErrorMessage: true })]);
  assert.equal(고르기.받았나원문사건(오류, 지금, 나).차례, 지금 + 12 * 초);
});

test('실행 --받았나: 글을 잃어버린 세션만 다시보냄에 두고, 늦게 받은 세션·다른 글로 움직인 세션은 건너뛰며, 상한을 넘기거나 두 번째도 못 받으면 전달안됨이다', (t) => {
  const 바탕 = 임시폴더();
  t.after(() => fs.rmSync(바탕, { recursive: true, force: true }));
  const 기록폴더 = path.join(바탕, 'sessions', 'acct', 'org');
  const 원문뿌리 = path.join(바탕, 'projects');
  const 로그폴더 = path.join(바탕, 'logs');
  fs.mkdirSync(기록폴더, { recursive: true });
  fs.mkdirSync(로그폴더);
  const 나 = 기록({ title: '이어서 실행' });
  const 잃음 = 기록({ title: '글을 잃어버림' });
  const 다시받음 = 기록({ title: '다시 보내 받음' });
  const 늦게 = 기록({ title: '늦게 받음' });
  const 다른 = 기록({ title: '다른 글로 움직임' });
  const 안뜸 = 기록({ title: 'CLI가 안 뜸' });
  const 묶임 = 기록({ title: '모드 맞춤으로 묶임', permissionMode: 'bypassPermissions' });
  const 보관됨 = 기록({ title: '그 사이 보관됨', isArchived: true });
  for (const r of [나, 잃음, 다시받음, 늦게, 다른, 안뜸, 묶임, 보관됨]) fs.writeFileSync(path.join(기록폴더, `${r.sessionId}.json`), JSON.stringify(r));
  const 원문파일 = (r) => path.join(원문뿌리, 고르기.원문폴더이름(r.cwd), `${r.cliSessionId}.jsonl`);
  const 덧쓰기 = (r, 줄들) => fs.appendFileSync(원문파일(r), `${줄들.map((j) => JSON.stringify(j)).join('\n')}\n`);
  for (const r of [잃음, 다시받음]) 원문쓰기(원문뿌리, r, [대기열(6, 'enqueue', 작업알림), 대기열(6.1, 'dequeue')]);
  원문쓰기(원문뿌리, 늦게, [대기열(72, 'enqueue', 세션글(나.sessionId, '이어서 해.')), 대기열(72.3, 'dequeue'), 다른세션글(72.3, 나.sessionId, '이어서 해.')]);
  원문쓰기(원문뿌리, 다른, [다른세션글(30, 'local_cccccccc-0000-4000-8000-000000000000', '감시가 끊겼어요'), 실제답('다시 걸었습니다.', 40)]);
  const 로그 = path.join(로그폴더, 'main.log');
  const 떴다 = (r, 뒤초) => [
    로그줄(뒤초, `Mapping internal session ${r.sessionId} to CLI session ${r.cliSessionId}`),
    로그줄(뒤초, `[CCD CycleHealth] healthy cycle for ${r.sessionId} (6s, hadFirstResponse=false)`),
    로그줄(뒤초, `[WarmLifecycle:preview] Starting idle timeout for ${r.sessionId}: 1800s`),
  ];
  fs.writeFileSync(
    로그,
    [
      ...떴다(잃음, 6),
      ...떴다(다시받음, 6),
      로그줄(45, `[LocalSessionManager] CLI undelivered input 192ef09a-066d-483d-995d-05a8373c19c9 for ${묶임.sessionId} without running it — settled (hold=false cycle=true next=false)`),
      로그줄(71, `Mapping internal session ${늦게.sessionId} to CLI session ${늦게.cliSessionId}`),
      로그줄(85, `[CCD start-timing] ${늦게.sessionId} preflight=27ms enqueue=62ms init=70479ms first_assistant=14462ms | ccd_overhead=225ms`),
      '',
    ].join('\r\n'),
  );
  const 첫때 = 지금 + 90 * 초;
  const 받았나 = (ids, 보낸때, 때, ...덧) =>
    고르기.실행(
      ['--self', 나.sessionId, '--받았나', ids.map((r) => r.sessionId).join(','), '--보낸때', new Date(보낸때).toISOString(), '--기록', 기록폴더, '--원문', 원문뿌리, '--로그', 로그폴더, '--지금', new Date(때).toISOString(), ...덧],
      {},
    );
  const 이름 = (목록) => 목록.map((s) => s.제목).sort();

  const 첫 = 받았나([잃음, 다시받음, 늦게, 다른, 안뜸, 묶임, 보관됨], 지금, 첫때);
  assert.equal(첫.ok, true, JSON.stringify(첫));
  assert.equal(첫.차례, 1);
  assert.deepEqual(이름(첫.다시보냄), ['글을 잃어버림', '다시 보내 받음'], 'CLI는 떴는데 글이 대기열에 들어가지 않은 세션만 다시 보낸다');
  assert.equal(첫.다시보냄[0].떴음, new Date(지금 + 6 * 초 + 9 * 60 * 분).toISOString().slice(11, 19), 'CLI가 뜬 때를 KST로 보인다');
  assert.deepEqual(이름(첫.받음), ['늦게 받음'], '늦게 뜬 CLI가 받은 세션은 건너뛴다');
  assert.equal(첫.받음[0].init, '70초');
  assert.deepEqual(이름(첫.움직임), ['그 사이 보관됨', '다른 글로 움직임'], '이미 일을 시작했거나 보관된 세션은 건너뛴다');
  assert.deepEqual(
    첫.전달안됨.map((s) => [s.제목, s.까닭]),
    [['모드 맞춤으로 묶임', '다른 세션 글을 승인 대기로 묶음(모드 맞춤) — 다시 보내도 또 묶여서 보내지 않음']],
  );
  assert.deepEqual(이름(첫.기다림), ['CLI가 안 뜸'], '--지금으로 한 번만 볼 때 상한 전이면 기다림으로 둔다');
  assert.equal(첫.지금, new Date(첫때).toISOString(), '두 번째 받았나의 --보낸때로 넘긴다');
  /* 우회 모드 세션이 못 받았는데 이 세션이 우회 모드가 아니면, 우회 모드 세션에서 /이어서를 치게 권한다(10-21 10:56 0a6e197f). */
  assert.equal(첫.전달안됨[0].우회, true);
  const 권함 = (결과) => 결과.알림.some((a) => a.includes('우회 모드 세션에서 /이어서를 치면 받습니다'));
  assert.equal(권함(첫), false, '이 세션의 모드를 모르면 권하지 않는다');
  const 자동에서 = 받았나([묶임], 지금, 첫때, '--내모드', 'auto');
  assert.ok(권함(자동에서), JSON.stringify(자동에서.알림));
  assert.ok(자동에서.알림.some((a) => a.startsWith('전달 안 됨 1개는 권한 우회 모드 세션이라 이 세션(auto)')));
  assert.equal(권함(받았나([묶임], 지금, 첫때, '--내모드', 'bypassPermissions')), false, '우회 모드에서 보냈으면 권하지 않는다');

  /* 상한(5분)을 넘기면 CLI가 안 뜬 세션은 다시 보내지 않고 전달안됨이다. */
  const 상한뒤 = 받았나([안뜸], 지금, 지금 + 301 * 초);
  assert.deepEqual(상한뒤.전달안됨.map((s) => [s.제목, s.까닭]), [['CLI가 안 뜸', '보낸 뒤 5분 안에 CLI가 뜨지 않음']]);
  assert.equal(상한뒤.다시보냄.length, 0);

  /* 두 번째로 보낸 뒤: 들어갔으면 받음, 떠 있는 CLI에 또 들어가지 않았으면 세 번째는 보내지 않고 전달안됨이다. */
  fs.appendFileSync(
    로그,
    [
      로그줄(95, `Sending message to session ${잃음.sessionId}`),
      로그줄(95, `Mapping internal session ${잃음.sessionId} to CLI session ${잃음.cliSessionId}`),
      로그줄(95, `Sending message to session ${다시받음.sessionId}`),
      로그줄(95, `Mapping internal session ${다시받음.sessionId} to CLI session ${다시받음.cliSessionId}`),
      '',
    ].join('\r\n'),
  );
  덧쓰기(다시받음, [대기열(95.2, 'enqueue', 세션글(나.sessionId, '이어서 해.')), 대기열(95.3, 'dequeue'), 실제답('이어서 합니다.', 110)]);
  const 둘째 = 받았나([잃음, 다시받음], 첫때, 지금 + 150 * 초, '--다시보낸뒤');
  assert.equal(둘째.차례, 2);
  assert.deepEqual(이름(둘째.받음), ['다시 보내 받음']);
  assert.deepEqual(둘째.전달안됨.map((s) => [s.제목, s.까닭]), [['글을 잃어버림', '다시 보낸 글도 CLI에 들어가지 않음(CLI는 떠 있음)']]);
  assert.equal(둘째.다시보냄.length, 0, '세 번째는 보내지 않는다');

  /* 인자: 빈 --받았나(PowerShell 5.1이 ""를 뺌)·시각 아닌 --보낸때는 가르지 않는다. */
  const 기본 = ['--self', 나.sessionId, '--기록', 기록폴더, '--원문', 원문뿌리, '--지금', new Date(첫때).toISOString()];
  assert.match(고르기.실행([...기본, '--받았나', '--보낸때', new Date(지금).toISOString()], {}).까닭, /가를 세션이 없습니다/);
  assert.match(고르기.실행([...기본, '--받았나', 잃음.sessionId, '--보낸때', '어제'], {}).까닭, /--보낸때를 시각으로 읽지 못했습니다: 어제/);
  assert.match(고르기.실행([...기본, '--받았나', 잃음.sessionId], {}).까닭, /--보낸때를 시각으로 읽지 못했습니다/);
});

test('받았나기다리기: CLI가 뜨기를 기다렸다가 다시 보낼 세션을 고르고, 다 가르면 바로 멈추며, 상한을 넘기면 다시 보내지 않는다', () => {
  const [잃음, 늦게, 안뜸] = [새id(), 새id(), 새id()];
  let 시각 = 0;
  const 쉰 = [];
  const 도구 = {
    시계: () => 시각,
    잠깐: (ms) => {
      쉰.push(ms);
      시각 += ms;
    },
  };
  const 물음 = [];
  /* 잃음: 6초에 CLI가 떴고 차례가 없다. 늦게: 71초에 떠서 72초에 받는다. 안뜸: 끝내 뜨지 않는다. */
  const 모으기 = (남은, 까지) => {
    물음.push(남은.length);
    const 뒤 = 까지 - 지금;
    return new Map(
      남은.map((id) => {
        if (id === 잃음) return [id, { 떴음: 지금 + 6 * 초 }];
        if (id === 늦게) return [id, 뒤 >= 72 * 초 ? { 떴음: 지금 + 71 * 초, 받음: 지금 + 72 * 초 } : 뒤 >= 71 * 초 ? { 떴음: 지금 + 71 * 초 } : {}];
        return [id, {}];
      }),
    );
  };
  시각 = 지금 + 20 * 초; /* send_message가 20초를 기다리고 undelivered를 낸 때 */
  const 둘 = 고르기.받았나기다리기([잃음, 늦게], 모으기, { 이후: 지금 }, 도구);
  assert.equal(둘.get(잃음).판, '다시보냄');
  assert.equal(둘.get(늦게).판, '받음', '늦게 뜬 CLI가 받을 때까지 기다린다 — 곧바로 다시 보내지 않는다');
  assert.ok(시각 - 지금 >= 72 * 초 && 시각 - 지금 < 80 * 초, `다 가르면 바로 멈춘다(${(시각 - 지금) / 초}초)`);
  assert.equal(물음.at(-1), 1, '가른 세션은 다시 모으지 않는다');
  assert.ok(쉰.every((ms) => ms === 3 * 초), '3초마다 다시 읽는다');

  시각 = 지금 + 20 * 초;
  const 셋 = 고르기.받았나기다리기([잃음, 늦게, 안뜸], 모으기, { 이후: 지금 }, 도구);
  assert.equal(셋.get(잃음).판, '다시보냄');
  assert.equal(셋.get(늦게).판, '받음');
  assert.equal(셋.get(안뜸).판, '안뜸');
  assert.ok(시각 - 지금 >= 5 * 분 && 시각 - 지금 <= 5 * 분 + 21 * 초, `상한 5분과 유예까지만 기다린다(${(시각 - 지금) / 초}초)`);

  /* --보낸때를 한참 전 시각으로 넘겨도 한 번 보고 끝낸다 — 그때도 못 가른 세션은 떴으면 다시보냄, 아니면 안뜸이다. */
  시각 = 지금 + 30 * 분;
  const 옛 = 고르기.받았나기다리기([잃음, 안뜸], (남은) => new Map(남은.map((id) => [id, id === 잃음 ? { 떴음: 지금 + 6 * 초 } : {}])), { 이후: 지금 }, 도구);
  assert.equal(옛.get(잃음).판, '다시보냄');
  assert.equal(옛.get(안뜸).판, '안뜸');
  assert.equal(시각, 지금 + 30 * 분, '기다리지 않는다');
});

/* ── 자동 이어서(--자동, 앱 예약 synk-auto-resume) ─────────────────────── */

/* Claude Code 2.1.33x가 사용량 한도 응답에 적는 줄 모양(12-07 원문). resetsAt은 초 단위다. */
const 한도응답 = (시각, 덧 = {}) =>
  답("You've hit your weekly limit · resets 7pm (Asia/Seoul)", 시각, {
    isApiErrorMessage: true,
    error: 'rate_limit',
    apiError: 'usage_limit_reached',
    apiErrorStatus: 429,
    ...덧,
  });
const 초기화정보 = (ms, 종류 = 'seven_day') => ({ apiErrorParams: { rate_limit_info: { status: 'rejected', resetsAt: Math.floor(ms / 1000), rateLimitType: 종류 } } });
const 계정A = 'aaaaaaaa-1111-4111-8111-aaaaaaaaaaaa';
const 계정B = 'bbbbbbbb-2222-4222-8222-bbbbbbbbbbbb';
const 조직 = 'cccccccc-3333-4333-8333-cccccccccccc';
const 로그인줄 = (ms, 계정) => `${로그때(ms)} [info] [LocalSessionManager] Initialization succeeded — accountId=${계정}, orgId=${조직}, existingSessions=0`;

test('한도정보: 한도 응답 줄의 초기화 시각(초)과 한도 종류를 읽고, 없으면 초기화 0, 한도 응답이 없으면 null', () => {
  const 풀림 = 지금 + 3 * 60 * 분;
  const h = 고르기.한도정보([사람('해 줘'), 한도응답(지금 - 5 * 분, 초기화정보(풀림))]);
  assert.equal(h.시각, 지금 - 5 * 분);
  assert.equal(h.초기화, Math.floor(풀림 / 1000) * 1000);
  assert.equal(h.종류, 'seven_day');
  assert.deepEqual(고르기.한도정보([답("You've hit your session limit", 지금, { isApiErrorMessage: true })]), { 시각: 지금, 초기화: 0, 종류: '' });
  assert.equal(고르기.한도정보([사람('해 줘'), 답('다 했습니다.')]), null);
  assert.equal(고르기.한도정보([답('API Error: 500', 지금, { isApiErrorMessage: true })]), null, '한도가 아닌 오류는 아니다');
});

test('오류갈래: 구독·로그인 문제는 계정, 대화 길이 같은 요청 문제는 요청, 그 밖은 일시', () => {
  assert.equal(고르기.오류갈래("oauth_org_not_allowed Claude Code can't use your Claude subscription, usually because a payment is past due"), '계정');
  assert.equal(고르기.오류갈래('API Error: 401 authentication_error · Please run /login'), '계정');
  assert.equal(고르기.오류갈래('API Error: 400 Prompt is too long'), '요청');
  assert.equal(고르기.오류갈래('API Error: 529 Overloaded'), '일시');
  assert.equal(고르기.오류갈래(''), '일시');
});

function 자동바탕(t) {
  const 바탕 = 임시폴더();
  t.after(() => fs.rmSync(바탕, { recursive: true, force: true }));
  const 기록폴더 = path.join(바탕, 'sessions', 'acct', 'org');
  const 원문뿌리 = path.join(바탕, 'projects');
  const 로그폴더 = path.join(바탕, 'logs');
  const 레지스트리 = path.join(바탕, 'registry');
  for (const p of [기록폴더, 원문뿌리, 로그폴더, 레지스트리]) fs.mkdirSync(p, { recursive: true });
  const 상태파일 = path.join(바탕, '이어서_자동.json');
  const env = { SYNK_이어서_자동상태: 상태파일, SYNK_CLAUDE_REGISTRY: 레지스트리 };
  const 쓰기 = (...기록들) => {
    for (const r of 기록들) fs.writeFileSync(path.join(기록폴더, `${r.sessionId}.json`), JSON.stringify(r));
  };
  const 돌리기 = (때 = 지금, 덧 = []) =>
    고르기.실행(['--자동', '--기록', 기록폴더, '--원문', 원문뿌리, '--로그', 로그폴더, '--지금', new Date(때).toISOString(), ...덧], env);
  return { 바탕, 기록폴더, 원문뿌리, 로그폴더, 레지스트리, 상태파일, env, 쓰기, 돌리기 };
}

test('실행 --자동: 한도·오류·재시작으로 끊긴 세션만 깨우고, 한도는 초기화 뒤에, 쉬는 세션·완료·승인 대기·Stop은 그대로 둔다', (t) => {
  const 판 = 자동바탕(t);
  const 회차 = 기록({ title: '자동 이어서', scheduledTaskId: 고르기.자동예약, createdAt: 지금 - 분, lastActivityAt: 지금 - 분, permissionMode: 'auto' });
  const 지난실패 = 기록({ title: '지난 회차(한도)', scheduledTaskId: 고르기.자동예약, createdAt: 지금 - 31 * 분, lastActivityAt: 지금 - 31 * 분 });
  const 지난성공 = 기록({ title: '지난 회차', scheduledTaskId: 고르기.자동예약, createdAt: 지금 - 61 * 분, postTurnSummary: { status_category: 'completed' } });
  const 한도풀림 = 기록({ title: '한도 풀림' });
  const 한도남음 = 기록({ title: '한도 남음' });
  const 한도모름 = 기록({ title: '한도 시각 모름' });
  const 재시작 = 기록({ title: '재시작' });
  const 쉬는중 = 기록({ title: '쉬는 중' });
  const 완료 = 기록({ title: '완료', scheduledTaskId: 'tip', postTurnSummary: { status_category: 'completed', summarizes_uuid: 'u-완료' } });
  const 승인 = 기록({ title: '승인 대기', postTurnSummary: { status_category: 'blocked', needs_action: '최종 업로드 검토' } });
  const 멈춤 = 기록({ title: 'Stop', lastTurnCutShort: true });
  const 결제 = 기록({ title: '결제 오류' });
  const 길이 = 기록({ title: '대화 길이 오류' });
  const 우회 = 기록({ title: '최상위 우회', permissionMode: 'bypassPermissions' });
  const 일함 = 기록({ title: '일하는 중' });
  판.쓰기(회차, 지난실패, 지난성공, 한도풀림, 한도남음, 한도모름, 재시작, 쉬는중, 완료, 승인, 멈춤, 결제, 길이, 우회, 일함);
  const 풀림 = 지금 + 3 * 60 * 분;
  원문쓰기(판.원문뿌리, 지난실패, [사람('예약 실행'), 한도응답(지금 - 31 * 분, 초기화정보(지금 - 20 * 분))]);
  원문쓰기(판.원문뿌리, 지난성공, [사람('예약 실행'), 답('깨울 세션이 없습니다.')]);
  원문쓰기(판.원문뿌리, 한도풀림, [사람('해 줘'), 한도응답(지금 - 5 * 60 * 분, 초기화정보(지금 - 10 * 분))]);
  원문쓰기(판.원문뿌리, 한도남음, [사람('해 줘'), 한도응답(지금 - 40 * 분, 초기화정보(풀림))]);
  원문쓰기(판.원문뿌리, 한도모름, [사람('해 줘'), 답("You've hit your session limit", 지금 - 20 * 분, { isApiErrorMessage: true })]);
  원문쓰기(판.원문뿌리, 재시작, [도구부름(), 도구결과(보정), 답('No response requested.')]);
  원문쓰기(판.원문뿌리, 쉬는중, [사람('해 줘'), 답('다 했습니다.')]);
  원문쓰기(판.원문뿌리, 완료, [사람('예약 실행'), { ...답('적용안을 쓸 줄이 없어서 그대로 끝냈습니다.'), uuid: 'u-완료' }]);
  원문쓰기(판.원문뿌리, 승인, [사람('해 줘'), 한도응답(지금 - 5 * 60 * 분, 초기화정보(지금 - 10 * 분))]);
  원문쓰기(판.원문뿌리, 멈춤, [도구부름(), 사람('[Request interrupted by user]')]);
  원문쓰기(판.원문뿌리, 결제, [사람('해 줘'), 답("oauth_org_not_allowed Claude Code can't use your Claude subscription, usually because a payment is past due", 지금 - 30 * 분, { isApiErrorMessage: true })]);
  원문쓰기(판.원문뿌리, 길이, [사람('해 줘'), 답('API Error: 400 Prompt is too long', 지금 - 30 * 분, { isApiErrorMessage: true })]);
  원문쓰기(판.원문뿌리, 우회, [도구부름(), 도구결과(보정), 답('No response requested.')]);
  원문쓰기(판.원문뿌리, 일함, [도구부름(), 도구결과(보정), 답('No response requested.')]);
  /* 차례를 도는 살아 있는 CLI(이 시험 프로세스)와 죽은 CLI의 기록 — 죽은 것은 바쁘지 않다. */
  fs.writeFileSync(path.join(판.레지스트리, `${process.pid}.json`), JSON.stringify({ pid: process.pid, hostSessionId: 일함.sessionId, status: 'busy' }));
  fs.writeFileSync(path.join(판.레지스트리, '999999.json'), JSON.stringify({ pid: 999999, hostSessionId: 쉬는중.sessionId, status: 'busy' }));
  fs.writeFileSync(path.join(판.레지스트리, '1.json'), JSON.stringify({ pid: process.pid, hostSessionId: 재시작.sessionId, status: 'idle' }));

  const 제목들 = (목록) => 목록.map((s) => s.제목).sort();
  const 첫 = 판.돌리기();
  assert.equal(첫.ok, true, JSON.stringify(첫));
  assert.equal(첫.자동, true);
  assert.equal(첫.self, 회차.sessionId, '--self 없이 이 예약의 가장 늦은 회차를 이 세션으로 삼는다');
  assert.deepEqual(제목들(첫.보냄), ['재시작', '한도 풀림']);
  assert.equal(첫.깨울, 2);
  assert.equal(첫.보냄.find((s) => s.제목 === '한도 풀림').끊긴종류, '한도');
  assert.deepEqual(제목들(첫.한도대기), ['결제 오류', '한도 남음', '한도 시각 모름']);
  assert.equal(첫.한도대기.find((s) => s.제목 === '한도 남음').풀림, new Date(Math.floor(풀림 / 1000) * 1000).toISOString());
  assert.equal(첫.한도대기.find((s) => s.제목 === '한도 남음').한도종류, 'seven_day');
  assert.match(첫.한도대기.find((s) => s.제목 === '결제 오류').이유, /다른 계정으로 바꾸면 깨움/);
  assert.deepEqual(첫.직접입력.map((s) => s.제목), ['최상위 우회'], '회차 기록의 권한 모드(auto)로 받지 않을 세션을 가른다');
  assert.deepEqual(첫.보관.map((s) => [s.제목, s.자동회차]), [['지난 회차(한도)', true]], '바로 보관은 이 예약의 시작하자마자 끊긴 회차만');
  assert.deepEqual(첫.그대로, { 일하는중: 1, 유호님차례: 1, 직접멈춤: 1, 자동회차: 1, 그대로: 3 });
  const 상태1 = JSON.parse(fs.readFileSync(판.상태파일, 'utf8'));
  assert.deepEqual(Object.keys(상태1.보냄).sort(), [한도풀림.sessionId, 재시작.sessionId].sort());
  assert.equal(상태1.보냄[재시작.sessionId].횟수, 1);
  assert.equal(상태1.보냄[재시작.sessionId].활동, 재시작.lastActivityAt);
  assert.deepEqual(Object.keys(상태1.알림), [우회.sessionId]);

  /* 다음 회차: 받은 세션은 움직여 lastActivityAt이 바뀐다. 그대로면 한 번 더 보내고, 알린 세션은 다시 알리지 않는다. */
  const 둘 = 판.돌리기(지금 + 30 * 분);
  assert.deepEqual(제목들(둘.보냄), ['재시작', '한도 풀림']);
  assert.ok(둘.보냄.every((s) => s.다시 === true), JSON.stringify(둘.보냄));
  assert.deepEqual(둘.알린뒤그대로.map((s) => s.제목), ['최상위 우회']);
  assert.deepEqual(둘.직접입력, []);
  assert.equal(JSON.parse(fs.readFileSync(판.상태파일, 'utf8')).보냄[재시작.sessionId].횟수, 2);

  /* 두 번 보내도 그대로면 더 보내지 않는다. 한도 시각을 모르는 세션은 끊긴 지 1시간이 지나 깨운다. */
  const 셋 = 판.돌리기(지금 + 60 * 분);
  assert.deepEqual(제목들(셋.보낸뒤그대로), ['재시작', '한도 풀림']);
  assert.match(셋.보낸뒤그대로[0].이유, /두 번 보냈는데 움직임이 없음/);
  assert.deepEqual(제목들(셋.보냄), ['한도 시각 모름']);

  /* 세션이 움직였다가 또 끊기면 새 끊김이라 다시 보낸다. */
  판.쓰기({ ...재시작, lastActivityAt: 지금 + 70 * 분 });
  const 넷 = 판.돌리기(지금 + 90 * 분);
  assert.ok(넷.보냄.some((s) => s.제목 === '재시작' && !s.다시), JSON.stringify(넷.보냄));
  assert.equal(JSON.parse(fs.readFileSync(판.상태파일, 'utf8')).보냄[재시작.sessionId].횟수, 1);

  /* --보기만은 상태 파일을 쓰지 않는다. */
  const 앞상태 = fs.readFileSync(판.상태파일, 'utf8');
  판.쓰기({ ...재시작, lastActivityAt: 지금 + 100 * 분 });
  assert.ok(판.돌리기(지금 + 120 * 분, ['--보기만']).보냄.some((s) => s.제목 === '재시작'));
  assert.equal(fs.readFileSync(판.상태파일, 'utf8'), 앞상태);
});

test('실행 --자동: 오류·재시작 끊김은 하루에 네 번까지만 깨운다(곧바로 다시 끊기는 세션)', (t) => {
  const 판 = 자동바탕(t);
  const 회차 = 기록({ title: '자동 이어서', scheduledTaskId: 고르기.자동예약, createdAt: 지금 - 분, permissionMode: 'auto' });
  const 오류 = 기록({ title: '일시 오류' });
  판.쓰기(회차, 오류);
  원문쓰기(판.원문뿌리, 오류, [사람('해 줘'), 답('API Error: 529 Overloaded', 지금 - 30 * 분, { isApiErrorMessage: true })]);
  for (let i = 0; i < 4; i++) {
    판.쓰기({ ...오류, lastActivityAt: 지금 + i * 30 * 분 });
    const 결과 = 판.돌리기(지금 + i * 30 * 분 + 분);
    assert.deepEqual(결과.보냄.map((s) => s.제목), ['일시 오류'], `${i + 1}번째`);
  }
  판.쓰기({ ...오류, lastActivityAt: 지금 + 4 * 30 * 분 });
  const 다섯 = 판.돌리기(지금 + 4 * 30 * 분 + 분);
  assert.deepEqual(다섯.보냄, []);
  assert.match(다섯.보낸뒤그대로[0].이유, /하루에 네 번 깨웠는데 또 끊김/);
  /* 하루가 지나면 다시 깨운다. */
  판.쓰기({ ...오류, lastActivityAt: 지금 + 30 * 60 * 분 });
  assert.deepEqual(판.돌리기(지금 + 30 * 60 * 분 + 분).보냄.map((s) => s.제목), ['일시 오류']);
});

test('실행 --자동: 한도로 끊긴 뒤 다른 계정으로 바꿨으면 초기화 전에도 깨우고, 같은 계정으로 앱만 다시 켰으면 기다린다', (t) => {
  const 판 = 자동바탕(t);
  const 회차 = 기록({ title: '자동 이어서', scheduledTaskId: 고르기.자동예약, createdAt: 지금 - 분, permissionMode: 'auto' });
  const 한도 = 기록({ title: '한도' });
  const 결제 = 기록({ title: '결제 오류' });
  판.쓰기(회차, 한도, 결제);
  원문쓰기(판.원문뿌리, 한도, [사람('해 줘'), 한도응답(지금 - 2 * 60 * 분, 초기화정보(지금 + 3 * 60 * 분))]);
  원문쓰기(판.원문뿌리, 결제, [사람('해 줘'), 답("oauth_org_not_allowed Claude Code can't use your Claude subscription", 지금 - 2 * 60 * 분, { isApiErrorMessage: true })]);
  const 로그 = (...줄) => fs.writeFileSync(path.join(판.로그폴더, 'main.log'), [...줄, ''].join('\r\n'));
  const 깨움 = () =>
    판
      .돌리기(지금, ['--보기만'])
      .보냄.map((s) => s.제목)
      .sort();

  로그(로그인줄(지금 - 5 * 60 * 분, 계정A), 로그인줄(지금 - 60 * 분, 계정A));
  assert.deepEqual(깨움(), [], '같은 계정으로 앱만 다시 켰으면 초기화를 기다린다');
  로그(로그인줄(지금 - 5 * 60 * 분, 계정A), 로그인줄(지금 - 60 * 분, 계정B));
  assert.deepEqual(깨움(), ['결제 오류', '한도'], '다른 계정으로 바꿨으면 바로 깨운다');
  로그(로그인줄(지금 - 5 * 60 * 분, 계정A), 로그인줄(지금 - 90 * 분, 계정B), 로그인줄(지금 - 60 * 분, 계정A));
  assert.deepEqual(깨움(), [], '끊긴 계정으로 돌아왔으면 다시 기다린다');
  로그(로그인줄(지금 - 60 * 분, 계정B));
  assert.deepEqual(깨움(), [], '끊긴 때가 로그보다 오래되어 그때 계정을 모르면 기다린다');
});

test('실행 --자동: 이 예약의 회차 기록이 없으면 고르지 않고, --self·--busy를 주면 그것을 쓴다', (t) => {
  const 판 = 자동바탕(t);
  const 나 = 기록({ title: '사람이 친 자동 시험' });
  const 재시작 = 기록({ title: '재시작' });
  판.쓰기(나, 재시작);
  원문쓰기(판.원문뿌리, 재시작, [도구부름(), 도구결과(보정), 답('No response requested.')]);
  const 없음 = 판.돌리기();
  assert.equal(없음.ok, false);
  assert.match(없음.까닭, /회차 기록이 없습니다/);
  const 직접 = 판.돌리기(지금, ['--self', 나.sessionId, '--busy', '', '--보기만']);
  assert.equal(직접.ok, true, JSON.stringify(직접));
  assert.deepEqual(직접.보냄.map((s) => s.제목), ['재시작']);
  const 바쁨 = 판.돌리기(지금, ['--self', 나.sessionId, '--busy', 재시작.sessionId, '--보기만']);
  assert.deepEqual(바쁨.보냄, []);
  assert.equal(바쁨.그대로.일하는중, 1);
  assert.equal(고르기.실행(['--자동', '--받았나', 재시작.sessionId, '--보낸때', new Date(지금).toISOString()], 판.env).ok, false, '받았나는 --self가 있어야 한다');
});

test('기록읽기: 앱 보관 목록에 있고 그보다 먼저 바뀐 기록은 열지 않고, 목록 뒤에 바뀐 기록과 목록에 없는 기록은 읽는다', (t) => {
  const 바탕 = 임시폴더();
  t.after(() => fs.rmSync(바탕, { recursive: true, force: true }));
  const 옛보관 = 'local_aaaaaaaa-0000-4000-8000-000000000001';
  const 풀린 = 'local_aaaaaaaa-0000-4000-8000-000000000002';
  const 새것 = 'local_aaaaaaaa-0000-4000-8000-000000000003';
  fs.writeFileSync(path.join(바탕, `${옛보관}.json`), '{'); // 열면 깨짐으로 센다
  fs.writeFileSync(path.join(바탕, `${풀린}.json`), JSON.stringify({ sessionId: 풀린, isArchived: false }));
  fs.writeFileSync(path.join(바탕, `${새것}.json`), JSON.stringify({ sessionId: 새것 }));
  const 목록파일 = path.join(바탕, 'archived-sessions.idx');
  fs.writeFileSync(목록파일, JSON.stringify({ v: 1, archived: [옛보관, 풀린] }));
  const 때 = Date.now() / 1000;
  fs.utimesSync(목록파일, 때 - 100, 때 - 100);
  fs.utimesSync(path.join(바탕, `${옛보관}.json`), 때 - 200, 때 - 200);
  fs.utimesSync(path.join(바탕, `${풀린}.json`), 때 - 10, 때 - 10);
  const { 기록들, 깨짐 } = 고르기.기록읽기(바탕);
  assert.deepEqual(기록들.map((r) => r.sessionId).sort(), [풀린, 새것].sort(), '보관 목록 뒤에 바뀐 기록(보관을 푼 것)은 읽는다');
  assert.equal(깨짐, 0, '목록보다 먼저 바뀐 보관 기록은 열지 않는다');
  fs.writeFileSync(목록파일, 'x');
  assert.equal(고르기.기록읽기(바탕).깨짐, 1, '목록을 못 읽으면 모든 기록을 연다');
});

/* ── 네이티브 원문 읽기(cortex-transcript selector) ───────────────────── */

test('네이티브 원문 읽기: require와 off의 실행 결과가 같고, 못 쓰는 바이너리면 auto는 JS로, require는 실패한다', (t) => {
  const { native } = require('./_cortex-native.cjs');
  if (native.skip) return t.skip(native.skip);
  const 바탕 = 임시폴더();
  t.after(() => fs.rmSync(바탕, { recursive: true, force: true }));
  const 기록폴더 = path.join(바탕, 'sessions', 'acct', 'org');
  const 원문뿌리 = path.join(바탕, 'projects');
  fs.mkdirSync(기록폴더, { recursive: true });
  const 나 = 기록({ title: '이어서 실행' });
  const 한도 = 기록({ title: '한도' });
  const 재시작 = 기록({ title: '재시작' });
  const 긴완료 = 기록({ title: '긴 완료', scheduledTaskId: 'tip', postTurnSummary: { status_category: 'completed', summarizes_uuid: 'u-긴' } });
  const 짝없음 = 기록({ title: '짝 없는 이스케이프' });
  const 세션들 = [나, 한도, 재시작, 긴완료, 짝없음];
  for (const r of 세션들) fs.writeFileSync(path.join(기록폴더, `${r.sessionId}.json`), JSON.stringify(r));
  const 풀림 = 지금 + 3 * 60 * 분;
  const 큰입력 = { ...응답(42 * 만, 지금 - 50 * 분), uuid: 'u-응답' };
  큰입력.message.content = [{ type: 'thinking', thinking: 'x'.repeat(5000) }, { type: 'tool_use', id: 't1', name: 'Bash', input: { command: 'y'.repeat(300000) } }];
  원문쓰기(원문뿌리, 한도, [사람('해 줘'), 큰입력, 도구결과([{ type: 'text', text: '끝' }, { type: 'image', source: { data: 'AAAA' } }]), 한도응답(지금 - 40 * 분, 초기화정보(풀림))]);
  const 큰꼬리 = `${JSON.stringify({ type: 'attachment', attachment: { type: 'x', content: 'x'.repeat(1000) } })}\n`.repeat(1400);
  원문쓰기(원문뿌리, 재시작, [사람('해 줘'), 응답(30 * 만, 지금 - 70 * 분), 도구결과(보정), 답('No response requested.')], 큰꼬리);
  /* 마지막 차례가 1MB 창보다 길다 — 끝 6개로는 차례를 연 글이 안 보여 400개를 다시 읽는다. */
  const 긴차례 = [사람('예약 실행', 지금 - 90 * 분)];
  for (let i = 0; i < 10; i++) 긴차례.push(도구부름(지금 - 80 * 분), 도구결과('z'.repeat(200000), 지금 - 80 * 분));
  긴차례.push({ ...답('남은 일 없이 다 끝냈습니다.', 지금 - 70 * 분), uuid: 'u-긴' });
  원문쓰기(원문뿌리, 긴완료, 긴차례);
  /* JSON.parse는 받지만 serde_json은 못 읽는 줄 — 이 파일만 JS로 읽는다. */
  const 짝없는폴더 = path.join(원문뿌리, 고르기.원문폴더이름(짝없음.cwd));
  fs.writeFileSync(
    path.join(짝없는폴더, `${짝없음.cliSessionId}.jsonl`),
    `${JSON.stringify(사람('해 줘'))}\n{"type":"assistant","timestamp":"${new Date(지금 - 30 * 분).toISOString()}","message":{"content":[{"type":"text","text":"\\ud800 다 했습니다."}]}}\n`,
  );

  const 일반 = ['--self', 나.sessionId, '--busy', '', '--기록', 기록폴더, '--원문', 원문뿌리, '--지금', new Date(지금).toISOString()];
  const 자동 = ['--자동', '--보기만', '--self', 나.sessionId, '--busy', '', '--기록', 기록폴더, '--원문', 원문뿌리, '--로그', 바탕, '--지금', new Date(지금).toISOString()];
  const 상태 = { SYNK_이어서_자동상태: path.join(바탕, '자동.json'), SYNK_CLAUDE_REGISTRY: path.join(바탕, 'registry') };
  const 돌림 = (인자, 덧) => 고르기.실행(인자, { ...process.env, ...상태, ...덧 });

  const 끔 = 돌림(일반, { SYNK_CORTEX_NATIVE: 'off' });
  assert.equal(끔.ok, true, JSON.stringify(끔));
  assert.deepEqual(돌림(일반, { SYNK_CORTEX_NATIVE: 'require' }), 끔);
  assert.deepEqual(끔.보관.map((s) => s.제목), ['긴 완료'], '400개를 다시 읽어 차례 끝 uuid와 앱 요약을 맞춘다');
  assert.equal(끔.보냄.find((s) => s.제목 === '한도').문맥, '42만', '큰 도구 입력을 빼도 usage는 남는다(만 토큰)');
  assert.equal(끔.보냄.find((s) => s.제목 === '재시작').문맥, '30만');
  assert.ok(끔.보냄.some((s) => s.제목 === '짝 없는 이스케이프'));

  const 자동끔 = 돌림(자동, { SYNK_CORTEX_NATIVE: 'off' });
  assert.equal(자동끔.ok, true, JSON.stringify(자동끔));
  assert.deepEqual(돌림(자동, { SYNK_CORTEX_NATIVE: 'require' }), 자동끔);
  const 한도대기 = 자동끔.한도대기.find((s) => s.제목 === '한도');
  assert.ok(한도대기, JSON.stringify(자동끔));
  assert.match(JSON.stringify(한도대기), new RegExp(new Date(Math.floor(풀림 / 1000) * 1000).toISOString().slice(0, 16)), '한도 초기화 시각을 읽었다');

  /* 원문끝메시지들은 네이티브가 읽은 메시지를 그대로 돌려준다(못 읽은 파일만 null). */
  const 파일들 = [한도, 짝없음].map((r) => path.join(원문뿌리, 고르기.원문폴더이름(r.cwd), `${r.cliSessionId}.jsonl`));
  const [네이티브한도, 네이티브짝없음] = 고르기.원문끝메시지들(파일들, 6, { ...process.env, SYNK_CORTEX_NATIVE: 'require' });
  assert.equal(네이티브짝없음, null);
  assert.equal(네이티브한도[1].uuid, 'u-응답');
  assert.deepEqual(네이티브한도[1].message.content, [{ type: 'thinking' }, { type: 'tool_use' }]);
  assert.deepEqual(네이티브한도[2].message.content[0].content, [{ type: 'text', text: '끝' }, { type: 'image' }]);
  assert.equal(네이티브한도[3].apiErrorParams.rate_limit_info.resetsAt, Math.floor(풀림 / 1000));
  assert.deepEqual(고르기.원문끝메시지들(파일들, 6, { SYNK_CORTEX_NATIVE: 'off' }), [null, null]);
  const 긴파일 = path.join(원문뿌리, 고르기.원문폴더이름(긴완료.cwd), `${긴완료.cliSessionId}.jsonl`);
  assert.equal(고르기.마지막보고(고르기.원문끝메시지(긴파일)).온전, false, '끝 6개로는 차례 처음이 안 보인다');
  const [긴메시지] = 고르기.원문끝메시지들([긴파일], 400, { ...process.env, SYNK_CORTEX_NATIVE: 'require' });
  assert.deepEqual(고르기.마지막보고(긴메시지), { 글: '남은 일 없이 다 끝냈습니다.', 온전: true, uuid: 'u-긴' });
  assert.equal(긴메시지.length, 22);

  const 없는곳 = path.join(바탕, '없는-바이너리');
  const 못씀 = { LOCALAPPDATA: 없는곳, SYNK_CORTEX_BIN_DIR: 없는곳 };
  assert.deepEqual(돌림(일반, { ...못씀, SYNK_CORTEX_NATIVE: 'auto' }), 끔, 'auto는 바로 JS로 읽는다');
  assert.throws(() => 돌림(일반, { ...못씀, SYNK_CORTEX_NATIVE: 'require' }), /CORTEX_NATIVE_REQUIRED_UNAVAILABLE/);
});

/* ── 옮기기(12-16) — 하루 넘게 쉰 세션은 인계문으로 새 세션을 띄우고 옛 세션은 보관한다 ─────────────── */

const 하루넘게 = (덧 = {}) => 기록({ lastActivityAt: 지금 - 2 * 일, createdAt: 지금 - 3 * 일, ...덧 });
const 끝남 = (시각 = 지금 - 2 * 일) => ({ 종류: '끝남', 시각 });

test('옮기기: 하루 넘게 쉰 세션은 보낼 세션이든 직접 칠 세션이든 옮김 칸에 두고, 하루가 안 됐으면 지금처럼 깨운다', () => {
  const 쉬는 = 하루넘게({ title: '쉬는 세션' });
  const 한도 = 하루넘게({ title: '한도', error: "You've hit your session limit", errorAt: 지금 - 2 * 일, lastTurnCutShort: true });
  const 최상위우회 = 하루넘게({ title: '최상위 우회', permissionMode: 'bypassPermissions' });
  const 어제밤 = 기록({ title: '23시간 쉼', lastActivityAt: 지금 - 23 * 60 * 분 });
  const 끝들 = new Map([
    [쉬는.sessionId, 끝남()],
    [한도.sessionId, { 종류: '한도', 시각: 지금 - 2 * 일 }],
    [최상위우회.sessionId, 끝남()],
    [어제밤.sessionId, 끝남(지금 - 23 * 60 * 분)],
  ]);
  const r = 판([쉬는, 한도, 최상위우회, 어제밤], 끝들, { 내모드: 'auto' });
  assert.deepEqual(new Set(r.옮김.map((s) => s.제목)), new Set(['쉬는 세션', '한도', '최상위 우회']));
  assert.equal(r.옮김.find((s) => s.제목 === '한도').이유, '사용량 한도로 끊김');
  assert.equal(r.옮김.find((s) => s.제목 === '쉬는 세션').쉰, '2일');
  assert.equal(r.옮김.find((s) => s.제목 === '최상위 우회').원래칸, '직접입력', '옮기기는 다른 세션 글을 받지 않아도 된다');
  assert.equal(r.옮김[0].제목, '한도', '끊긴 세션이 앞이다');
  assert.equal(칸(r, 어제밤.sessionId), '보냄');
  assert.equal(r.보냄[0].안옮김, undefined);
});

test('옮기기: 고정·자동 보관 제외·곁 세션·부모·원문 없음·더러운 워크트리·바로 보관 꺼짐은 옮기지 않고 까닭을 붙인다', () => {
  const 끊김 = { error: "You've hit your session limit", errorAt: 지금 - 2 * 일, lastTurnCutShort: true };
  const 고정 = 하루넘게({ title: '고정', isStarred: true, ...끊김 });
  const 제외 = 하루넘게({ title: '제외', autoArchiveExempt: true });
  const 부모 = 하루넘게({ title: '부모', ...끊김 });
  const 자식 = 하루넘게({ title: '자식', spawnedFrom: JSON.stringify({ sessionId: 부모.sessionId }), ...끊김 });
  const 원문없음 = 하루넘게({ title: '원문 없음' });
  const 워크 = 하루넘게({ title: '워크트리', cwd: 'C:\\work\\repo\\.claude\\worktrees\\abc', worktreePath: 'C:\\work\\repo\\.claude\\worktrees\\abc' });
  const 깨끗워크 = 하루넘게({ title: '깨끗한 워크트리', cwd: 'C:\\work\\repo\\.claude\\worktrees\\def', worktreePath: 'C:\\work\\repo\\.claude\\worktrees\\def' });
  const 끝들 = new Map();
  for (const s of [고정, 부모, 자식]) 끝들.set(s.sessionId, { 종류: '한도', 시각: 지금 - 2 * 일 });
  for (const s of [제외, 워크, 깨끗워크]) 끝들.set(s.sessionId, 끝남());
  const 본것 = [];
  const 워크트리상태 = (r, 덧) => {
    본것.push(덧);
    return r === 워크 ? { 깨끗: false, 까닭: '무시된 산출물 3' } : { 깨끗: true };
  };
  const r = 판([고정, 제외, 부모, 자식, 원문없음, 워크, 깨끗워크], 끝들, { 워크트리상태 });
  const 안 = (s) => (r.보냄.find((x) => x.id === s.sessionId) || {}).안옮김;
  assert.equal(안(고정), '사이드바 고정');
  assert.equal(안(제외), '앱 자동 보관 제외 표시');
  assert.equal(안(부모), '곁 세션이 남아 있음', '옛 세션을 보관하면 쉬는 곁 세션까지 같이 보관된다');
  assert.equal(안(자식), '띄운 세션이 남아 있음', '부모가 결과를 기다린다');
  assert.equal(안(원문없음), '대화 원문을 읽지 못함');
  assert.equal(안(워크), '워크트리 무시된 산출물 3');
  assert.deepEqual(r.옮김.map((s) => s.제목), ['깨끗한 워크트리']);
  assert.ok(본것.every((덧) => 덧 && 덧.무시도 === true), '옮길 때는 무시된 산출물까지 본다');

  const 꺼짐 = 판([깨끗워크], 끝들, { 워크트리상태, 바로보관: false, 바로보관막힘: '기록 1개를 읽지 못해' });
  assert.equal(꺼짐.보냄[0].안옮김, '기록 1개를 읽지 못해', '곁 세션 관계를 믿을 수 없으면 옮기지 않는다');
});

test('옮기기: 하루 넘게 쉰 예약 실행은 뒤 회차가 있으면 인계문 없이 보관하고, 없으면 옮긴다', () => {
  const 앞회차 = 하루넘게({ title: '예약 앞 회차', scheduledTaskId: 'tip', createdAt: 지금 - 3 * 일 });
  const 뒤회차 = 기록({ title: '예약 뒤 회차', scheduledTaskId: 'tip', createdAt: 지금 - 2 * 분, lastActivityAt: 지금 - 1 * 분 });
  const 홀로 = 하루넘게({ title: '홀로 예약', scheduledTaskId: 'solo' });
  const 끝들 = new Map([
    [앞회차.sessionId, 끝남()],
    [뒤회차.sessionId, 끝남(지금 - 분)],
    [홀로.sessionId, 끝남()],
  ]);
  const r = 판([앞회차, 뒤회차, 홀로], 끝들);
  assert.match(r.보관.find((s) => s.id === 앞회차.sessionId).이유, /하루 넘게 쉰 예약 실행.*뒤 회차가 이어받음/);
  assert.deepEqual(r.옮김.map((s) => s.제목), ['홀로 예약']);
});

test('옮기기: 자동 회차는 하루 넘게 쉰 세션을 깨우지 않고 그대로(옮길 표시) 둔다', () => {
  const 한도 = 하루넘게({ title: '한도', error: "You've hit your session limit", errorAt: 지금 - 2 * 일, lastTurnCutShort: true });
  const r = 판([한도], new Map([[한도.sessionId, { 종류: '한도', 시각: 지금 - 2 * 일 }]]), { 자동: true, 한도들: new Map(), 로그인들: [], 자동상태: { 보냄: {}, 알림: {} } });
  assert.equal(r.보냄.length, 0);
  assert.equal(r.옮김.length, 0);
  assert.equal(r.그대로[0].옮길, true);
  assert.match(r.그대로[0].이유, /하루 넘게 쉬어 \/이어서를 치면 새 세션으로 옮김/);
});

test('옮기기: 옮긴 기록이 있는 옛 세션은 새 세션을 또 띄우지 않고 보관만 다시 하며, 그 뒤 옛 세션에서 일했으면 기록을 잊는다', () => {
  const 옛 = 하루넘게({ title: '옛 세션', error: "You've hit your session limit", errorAt: 지금 - 2 * 일, lastTurnCutShort: true });
  const 끝들 = new Map([[옛.sessionId, { 종류: '한도', 시각: 지금 - 2 * 일 }]]);
  const 옮김기록 = { [옛.sessionId]: { 활동: 옛.lastActivityAt, 때: 지금 - 분, 새: 'local_new' } };
  const r = 판([옛], 끝들, { 옮김기록 });
  assert.deepEqual(r.보관.map((s) => [s.이유, s.옮긴곳]), [['새 세션으로 옮긴 옛 세션', 'local_new']]);
  const 자동 = 판([옛], 끝들, { 옮김기록, 자동: true, 한도들: new Map(), 로그인들: [], 자동상태: { 보냄: {}, 알림: {} } });
  assert.equal(칸(자동, 옛.sessionId), '그대로', '자동 회차도 옮긴 옛 세션을 깨우지 않는다');
  const 띄우기전 = 판([옛], 끝들, { 옮김기록: { [옛.sessionId]: { 활동: 옛.lastActivityAt, 때: 지금 - 분 } } });
  assert.equal(칸(띄우기전, 옛.sessionId), '옮김', '새 세션 id가 없으면(띄우지 못함) 다시 옮긴다');
  const 다시씀 = { ...옛, lastActivityAt: 옛.lastActivityAt + 60 * 분 };
  assert.equal(칸(판([다시씀], 끝들, { 옮김기록 }), 옛.sessionId), '옮김', '옮긴 뒤 옛 세션에서 다시 일했으면 기록을 잊는다');
});

function 압축원문(파일) {
  const 때 = (n) => new Date(지금 - 2 * 일 - (100 - n) * 분).toISOString();
  const 줄들 = [
    { type: 'user', uuid: 'u1', timestamp: 때(1), origin: { kind: 'human' }, message: { role: 'user', content: '처음 요청: 홈페이지를 고쳐 줘' } },
    { type: 'assistant', uuid: 'u2', timestamp: 때(2), message: { role: 'assistant', content: [{ type: 'text', text: '압축 전 답(빠져야 함)' }] } },
    { type: 'assistant', uuid: 'u3', timestamp: 때(3), message: { role: 'assistant', content: [{ type: 'text', text: '남긴 답(들어가야 함)' }] } },
    { type: 'system', subtype: 'compact_boundary', timestamp: 때(4), compactMetadata: { preservedMessages: { uuids: ['u3'] } } },
    {
      type: 'user',
      uuid: 'u5',
      isCompactSummary: true,
      timestamp: 때(5),
      message: {
        role: 'user',
        content:
          'This session is being continued from a previous conversation that ran out of context. The summary below covers the earlier portion of the conversation.\n\n<system-reminder>\n<tools-used-before-summary>Bash</tools-used-before-summary>\n</system-reminder>\nSummary:\n## 1. What the user asked for\n요약 본문\n\n' +
          'If you need specific details from before compaction (like exact code snippets), read the full transcript at: C:/x/a.jsonl\n\n' +
          "Of the tools listed above, you can't call these directly unless your tool list has them: WebFetch.\n\n" +
          'Continue the conversation from where it left off without asking the user any further questions. Resume directly.\n\n' +
          'The messages after this summary are the most recent messages from before compaction, kept verbatim.',
      },
    },
    { type: 'user', uuid: 'u6', timestamp: 때(6), origin: { kind: 'human' }, message: { role: 'user', content: '요약 뒤 말씀: 공개는 하지 마\n<system-reminder>앱이 붙인 글</system-reminder>' } },
    { type: 'assistant', uuid: 'u7', timestamp: 때(7), message: { role: 'assistant', content: [{ type: 'thinking', thinking: '생각 글(빠져야 함)' }, { type: 'tool_use', id: 't1', name: 'Edit', input: { file_path: 'C:/x/a.js' } }] } },
    { type: 'assistant', uuid: 'u8', timestamp: 때(8), message: { role: 'assistant', content: [{ type: 'tool_use', id: 't2', name: 'Bash', input: { command: 'node tools/바로올리기.js a.js -m "홈 문구 고침" --실행', description: '올리기' } }] } },
    { type: 'user', uuid: 'u9', timestamp: 때(9), message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 't2', content: '도구 결과(빠져야 함)' }] } },
    { type: 'user', uuid: 'u10', timestamp: 때(10), origin: { kind: 'task-notification' }, message: { role: 'user', content: '<task-notification><summary>검수 끝남</summary></task-notification>' } },
    { type: 'user', uuid: 'u10b', timestamp: 때(10), origin: { kind: 'task-notification', subkind: 'scheduled-trigger' }, message: { role: 'user', content: '<scheduled-task name="synk-daily" file="C:/x/SKILL.md">\nThis is an automated run of a scheduled task. The user is not present to answer questions. When in doubt, producing a report of what you found is the correct output.\n\n예약 실행: 매일 홍보 조사를 돌린다\n</scheduled-task>' } },
    { type: 'user', uuid: 'u10c', timestamp: 때(10), origin: { kind: 'human' }, message: { role: 'user', content: [{ type: 'text', text: '[Request interrupted by user for tool use]' }] } },
    { type: 'assistant', uuid: 'u11', timestamp: 때(11), message: { role: 'assistant', content: [{ type: 'tool_use', id: 't3', name: 'Read', input: { file_path: 'C:/x/b.js' } }] } },
    { type: 'assistant', uuid: 'u12', timestamp: 때(12), isSidechain: true, message: { role: 'assistant', content: [{ type: 'text', text: '곁 에이전트 글(빠져야 함)' }] } },
    { type: 'assistant', uuid: 'u13', timestamp: 때(13), message: { role: 'assistant', content: [{ type: 'text', text: '마지막 보고: 카본 지적을 고치는 중' }] } },
  ];
  fs.writeFileSync(파일, `${줄들.map((j) => JSON.stringify(j)).join('\n')}\n`);
}

test('옮기기: 인계문은 마지막 압축 요약, 압축 때 남긴 대화, 그 뒤 대화를 옮기고 도구 결과·생각·읽기 도구는 뺀다', (t) => {
  const 바탕 = 임시폴더();
  t.after(() => fs.rmSync(바탕, { recursive: true, force: true }));
  const 파일 = path.join(바탕, 'a.jsonl');
  압축원문(파일);
  const 읽음 = 고르기.원문인계읽기(파일);
  assert.match(읽음.요약.글, /요약 본문/);
  assert.doesNotMatch(읽음.요약.글, /Continue the conversation|tools-used-before-summary|kept verbatim|This session is being continued|^Summary:|If you need specific details|Of the tools listed above/, 'CLI용 머리말, 맺음말, 도구 목록은 뺀다');
  assert.match(읽음.요약.글, /^## 1\. What the user asked for/);
  assert.deepEqual(
    읽음.사건들.map((x) => [x.종류, x.글]),
    [
      ['답', '남긴 답(들어가야 함)'],
      ['사람', '요약 뒤 말씀: 공개는 하지 마'],
      ['도구', 'Edit: C:/x/a.js'],
      ['도구', 'Bash: 올리기 — `node tools/바로올리기.js a.js -m "홈 문구 고침" --실행`'],
      ['알림', '검수 끝남'],
      ['예약', 'synk-daily: 예약 실행: 매일 홍보 조사를 돌린다'],
      ['멈춤', '도구를 쓰던 중에 차례가 끊김(멈춤이나 새 글)'],
      ['답', '마지막 보고: 카본 지적을 고치는 중'],
    ],
  );
  assert.deepEqual(읽음.파일들, ['C:/x/a.js']);
  assert.deepEqual(읽음.커밋들, ['홈 문구 고침']);

  const r = 하루넘게({ title: '홈 리라이팅', postTurnSummary: { status_detail: '카본 검수 중', needs_action: '' }, lastTurnReport: '카본 검수를 돌리는 중입니다.' });
  const 글 = 고르기.인계문만들기(r, { 이유: '사용량 한도로 끊김' }, 파일, 읽음, 지금);
  for (const 있음 of ['# 인계: 홈 리라이팅', '## 마지막 압축 요약', '## 그 뒤 대화', '### 유호님', '요약 뒤 말씀: 공개는 하지 마', '- 도구 Edit: C:/x/a.js', '`C:/x/a.js`', '홈 문구 고침', '사용량 한도로 끊김', '카본 검수 중', '카본 검수를 돌리는 중입니다.', '- 예약 실행 지시', '- 도구를 쓰던 중에 차례가 끊김', 파일]) {
    assert.ok(글.includes(있음), 있음);
  }
  for (const 없음 of ['압축 전 답', '도구 결과(빠져야 함)', '생각 글', 'C:/x/b.js', '곁 에이전트 글', '앱이 붙인 글', 'Request interrupted']) assert.ok(!글.includes(없음), 없음);
});

test('옮기기: 압축이 없으면 대화 전체를 옮기고, 길면 유호님 말씀은 모두 두고 오래된 답과 도구부터 줄인다', (t) => {
  const 바탕 = 임시폴더();
  t.after(() => fs.rmSync(바탕, { recursive: true, force: true }));
  const 파일 = path.join(바탕, 'b.jsonl');
  fs.writeFileSync(파일, [사람('처음 요청'), 답('첫 답')].map((j) => JSON.stringify(j)).join('\n'));
  const 작은것 = 고르기.원문인계읽기(파일);
  assert.equal(작은것.요약, null);
  assert.equal(작은것.앞빠짐, false);
  assert.deepEqual(작은것.사건들.map((x) => x.글), ['처음 요청', '첫 답'], '오래된 원문은 origin이 없어도 사람 글로 읽는다');

  const 사건들 = [{ 종류: '사람', 시각: 지금, 글: '첫 말씀' }];
  for (let i = 0; i < 40; i++) 사건들.push({ 종류: '답', 시각: 지금, 글: `답${i} ${'가'.repeat(3000)}` });
  사건들.push({ 종류: '사람', 시각: 지금, 글: '마지막 말씀' });
  사건들.push({ 종류: '답', 시각: 지금, 글: `마지막 답 ${'나'.repeat(7000)}` });
  const 글 = 고르기.인계문만들기(하루넘게(), {}, 파일, { 요약: null, 사건들, 처음: [], 앞빠짐: false, 파일들: [], 커밋들: [] }, 지금);
  assert.ok(글.includes('첫 말씀') && 글.includes('마지막 말씀'), '유호님 말씀은 모두 둔다');
  assert.match(글, /앞의 답과 도구 \d+줄은 줄였다/);
  assert.ok(!글.includes('답0 '), '오래된 답부터 줄인다');
  assert.ok(글.includes('답39 '));
  assert.ok(글.includes('나'.repeat(7000)), '마지막 답은 길게 둔다');
  assert.ok(글.length < 90000, `인계문이 너무 길다: ${글.length}`);
});

test('옮기기: 새 세션에 줄 글은 SKILL.md 원문에서 자리만 채우고, 시작 값은 폴더·워크트리·모델·노력·권한을 맞춘다', () => {
  const 글 = 고르기.새세션글({ 제목: '홈 리라이팅', 인계문: '`C:/h/인계.md`', 원문: '`C:/p/a.jsonl`', 마지막: '2026-12-14 10:00' });
  for (const 있음 of ['홈 리라이팅', '`C:/h/인계.md`', '`C:/p/a.jsonl`', '2026-12-14 10:00', 'archive_session']) assert.ok(글.includes(있음), 있음);
  assert.doesNotMatch(글, /\{(?:제목|인계문|원문|마지막)\}/);

  const 내폴더 = 'C:\\work\\repo';
  const 기본 = { 제목: '홈', 인계문: 'C:/h/인계.md', 원문: 'C:/p/a.jsonl', 쉰: '2일', 내폴더, 내모드: 'auto', 내노력: 'high', 프롬프트: 글 };
  const 같은곳 = 고르기.시작값(하루넘게({ model: 'claude-fable-5-2', effort: 'medium', permissionMode: 'acceptEdits' }), 기본);
  assert.equal(같은곳.값.initiation, 'user_asked');
  assert.equal(같은곳.값.context, 'fresh');
  assert.equal(같은곳.값.use_worktree, false);
  assert.equal(같은곳.값.cwd, undefined, '이 세션과 같은 작업본이면 cwd를 넘기지 않는다');
  assert.equal(같은곳.값.model, 'claude-fable-5-2', '모델은 넘긴다(이 세션보다 높으면 앱이 무시한다)');
  assert.equal(같은곳.값.effort, 'medium');
  assert.equal(같은곳.값.permission_mode, 'acceptEdits');
  assert.equal(같은곳.메모, '');
  assert.ok(같은곳.값.background.length >= 80);
  assert.ok(같은곳.값.background.includes('C:/h/인계.md'));

  const 높음 = 고르기.시작값(하루넘게({ cwd: 'D:\\other', effort: 'max', permissionMode: 'bypassPermissions' }), 기본);
  assert.equal(높음.값.cwd, 'D:\\other');
  assert.equal(높음.값.effort, undefined);
  assert.equal(높음.값.permission_mode, undefined);
  assert.equal(높음.메모, '노력 max 대신 high, 권한 bypassPermissions 대신 이 세션 모드 auto');

  const 워크 = 고르기.시작값(하루넘게({ cwd: 'C:\\work\\repo\\.claude\\worktrees\\abc', worktreePath: 'C:\\work\\repo\\.claude\\worktrees\\abc', originCwd: 내폴더 }), 기본);
  assert.equal(워크.값.use_worktree, true, '워크트리 세션은 새 워크트리에서 띄운다');
  assert.equal(워크.값.cwd, undefined);
});

test('실행: 하루 넘게 쉰 세션의 인계문을 써 두고 시작 값을 내며, --옮겼음 뒤에는 옛 세션을 보관 칸에 둔다', (t) => {
  const 바탕 = 임시폴더();
  t.after(() => fs.rmSync(바탕, { recursive: true, force: true }));
  const 기록폴더 = path.join(바탕, 'sessions', 'acct', 'org');
  const 원문뿌리 = path.join(바탕, 'projects');
  fs.mkdirSync(기록폴더, { recursive: true });
  const 나 = 기록({ title: '이어서 실행', cwd: 바탕 });
  const 옛 = 하루넘게({ title: '오래된 일', cwd: 바탕, model: 'claude-opus-5-5', effort: 'high' });
  for (const r of [나, 옛]) fs.writeFileSync(path.join(기록폴더, `${r.sessionId}.json`), JSON.stringify(r));
  원문쓰기(원문뿌리, 옛, [사람('홈페이지 고쳐 줘', 지금 - 2 * 일 - 분), 답('고치는 중입니다.', 지금 - 2 * 일)]);
  const env = { SYNK_이어서_인계폴더: path.join(바탕, '인계'), SYNK_이어서_옮김기록: path.join(바탕, '옮김.json') };
  const 공통 = ['--self', 나.sessionId, '--busy', '', '--기록', 기록폴더, '--원문', 원문뿌리, '--지금', new Date(지금).toISOString(), '--내모드', 'auto', '--내노력', 'xhigh'];

  const 미리 = 고르기.실행([...공통, '--보기만'], env);
  assert.equal(미리.옮김.length, 1);
  assert.equal(미리.옮김[0].인계문, undefined);
  assert.equal(fs.existsSync(path.join(바탕, '인계')), false, '--보기만이면 쓰지 않는다');

  const 결과 = 고르기.실행(공통, env);
  assert.equal(결과.ok, true, JSON.stringify(결과));
  assert.equal(결과.보냄.length, 0);
  const s = 결과.옮김[0];
  assert.equal(s.제목, '오래된 일');
  assert.equal(s.원래칸, undefined);
  assert.ok(fs.existsSync(s.인계문));
  assert.ok(s.인계문.includes(path.join('인계', '2026-10-20')), s.인계문);
  assert.ok(fs.readFileSync(s.인계문, 'utf8').includes('홈페이지 고쳐 줘'));
  assert.ok(s.시작.prompt.includes(s.인계문) && s.시작.prompt.includes('오래된 일'));
  assert.equal(s.시작.title, '오래된 일');
  assert.equal(s.시작.cwd, undefined);
  assert.equal(s.시작.effort, 'high');
  const 기록1 = JSON.parse(fs.readFileSync(env.SYNK_이어서_옮김기록, 'utf8')).옮김[옛.sessionId];
  assert.equal(기록1.활동, 옛.lastActivityAt);
  assert.equal(기록1.새, undefined);

  assert.equal(고르기.실행(['--옮겼음', '틀린값'], env).ok, false);
  const 적음 = 고르기.실행(['--옮겼음', `${옛.sessionId}=local_aaaaaaaa-0000-4000-8000-000000000000`, '--지금', new Date(지금 + 분).toISOString()], env);
  assert.equal(적음.ok, true, JSON.stringify(적음));
  const 다시 = 고르기.실행(공통, env);
  assert.equal(다시.옮김.length, 0, '새 세션을 또 띄우지 않는다');
  assert.deepEqual(다시.보관.map((x) => [x.제목, x.옮긴곳]), [['오래된 일', 'local_aaaaaaaa-0000-4000-8000-000000000000']]);

  const 집모름 = 고르기.실행(공통, {});
  assert.equal(집모름.옮김.length, 0);
  assert.equal(집모름.보냄[0].안옮김, '인계문을 둘 폴더를 모름', '집 폴더를 모르면 진짜 집에 쓰지 않고 지금처럼 깨운다');
});
