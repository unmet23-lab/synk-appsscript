'use strict';
// 회고 발췌 도구(tools/회고뽑기.js) 시험.
// 이 PC의 실제 세션 기록(~/.claude/projects)과 진행 기록(%LOCALAPPDATA%\synk\회고)을 읽지 않는다.
// 가짜 기록 뿌리와 진행 기록 경로를 옵션(기록뿌리 · 폴더규칙 · 진행경로)이나 환경 변수(SYNK_RETRO_PROJECTS · SYNK_RETRO_STATE)로 준다.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const 회고 = require('../tools/회고뽑기.js');
const { 프로젝트폴더이름 } = require('../tools/현장주입.js');

const 저장소 = path.join(__dirname, '..');
const 도구 = path.join(저장소, 'tools', '회고뽑기.js');
const 접두 = 'C--fake-SYNK';
const 규칙 = { 접두: [접두], 꼴: [] };
const 편 = 'docs/마케팅/LAB_테스트_20261201';

function 임시폴더(t, 이름) {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), `retro-${이름}-`));
  t.after(() => fs.rmSync(d, { recursive: true, force: true }));
  return d;
}

// Claude Code 기록과 같은 키 순서(parentUuid · isSidechain · promptId · type · message · … · timestamp · origin …)로 한 줄씩 짓는다.
function 기록짓기(세션, 시작ms) {
  const 줄들 = [];
  let n = 0;
  const 시각 = (분) => new Date(시작ms + 분 * 60000).toISOString();
  const 공통 = { userType: 'external', entrypoint: 'claude-desktop', cwd: 'C:\\fake\\SYNK-appsscript', sessionId: 세션, version: '2.9.0', gitBranch: 'master' };
  return {
    줄들,
    사람(분, 글, { 종류 = 'human', 곁가지 = false, 메타 = false, 그림 = 0, 그림바이트 = 2000, 기타 = {} } = {}) {
      const content = 그림
        ? [...Array.from({ length: 그림 }, () => ({ type: 'image', source: { type: 'base64', media_type: 'image/png', data: 'iVBOR'.padEnd(그림바이트, 'A') } })), { type: 'text', text: 글 }]
        : 글;
      줄들.push(JSON.stringify({
        parentUuid: `p${n}`, isSidechain: 곁가지, promptId: 'q', type: 'user', message: { role: 'user', content }, uuid: `u${n++}`, timestamp: 시각(분),
        ...(메타 ? { isMeta: true } : {}), permissionMode: 'auto', ...(종류 ? { origin: { kind: 종류 } } : {}),
        promptSource: 종류 === 'human' ? 'sdk' : 'system', turnOrigin: 종류 === 'human' ? 'human' : 'task_notification', ...기타, ...공통,
      }));
    },
    // origin 없는 사용자 줄(앱 알림 · 끊김 표시 · 압축 요약 · SDK 지시문).
    원없음(분, 글, 기타 = {}) {
      줄들.push(JSON.stringify({ parentUuid: `p${n}`, isSidechain: false, promptId: 'q', type: 'user', message: { role: 'user', content: 글 }, uuid: `u${n++}`, timestamp: 시각(분), ...기타, ...공통 }));
    },
    답(분, 블록들, { 곁가지 = false } = {}) {
      줄들.push(JSON.stringify({
        parentUuid: `p${n}`, isSidechain: 곁가지, message: { model: 'claude-opus-5-5', id: `msg_${n}`, type: 'message', role: 'assistant', content: 블록들 },
        requestId: 'r', type: 'assistant', uuid: `a${n++}`, timestamp: 시각(분), ...공통,
      }));
    },
    글(분, 글, 옵션) { this.답(분, [{ type: 'text', text: 글 }], 옵션); },
    부름(분, id, 이름, 입력) { this.답(분, [{ type: 'tool_use', id, name: 이름, input: 입력 }]); },
    결과(분, id, 글, { 종류먼저 = false } = {}) {
      const 블록 = 종류먼저 ? { type: 'tool_result', tool_use_id: id, content: 글 } : { tool_use_id: id, type: 'tool_result', content: 글 };
      줄들.push(JSON.stringify({ parentUuid: `p${n}`, isSidechain: false, promptId: 'q', type: 'user', message: { role: 'user', content: [블록] }, uuid: `r${n++}`, timestamp: 시각(분), toolUseResult: { stdout: 글 }, ...공통 }));
    },
    // AI가 일하는 중에 친 말 · 배경 알림 · 하위 에이전트 보고가 붙는 대기열 첨부.
    대기열(분, 글, { 종류 = 'human', 모드 = 'prompt', 원uuid = 's' } = {}) {
      줄들.push(JSON.stringify({
        parentUuid: `p${n}`, isSidechain: false,
        attachment: { type: 'queued_command', prompt: 글, commandMode: 모드, ...(종류 ? { origin: { kind: 종류 } } : {}), ...(종류 === 'human' ? { humanTurn: true } : {}), source_uuid: 원uuid, delivery_id: 'd', timestamp: 시각(분) },
        type: 'attachment', uuid: `q${n++}`, timestamp: 시각(분), ...공통,
      }));
    },
    훅문맥(분, 글) {
      줄들.push(JSON.stringify({ parentUuid: `p${n}`, isSidechain: false, attachment: { type: 'hook_additional_context', content: [글] }, type: 'attachment', uuid: `t${n++}`, timestamp: 시각(분), ...공통 }));
    },
    큰잡줄() { 줄들.push(JSON.stringify({ type: 'api-request-blob', sessionId: 세션, message: 'x'.repeat(300000) })); },
    글모음() { return `${줄들.join('\n')}\n`; },
    쓰기(뿌리, 폴더 = 접두, { 끝줄바꿈 = true } = {}) {
      const d = path.join(뿌리, 폴더);
      fs.mkdirSync(d, { recursive: true });
      const p = path.join(d, `${세션}.jsonl`);
      fs.writeFileSync(p, 줄들.join('\n') + (끝줄바꿈 ? '\n' : ''));
      return p;
    },
  };
}

/** 사람 말 둘과, 사람 말로 세면 안 되는 줄 갈래를 모두 담은 영상 세션. */
function 영상세션(세션, 시작ms) {
  const s = 기록짓기(세션, 시작ms);
  s.훅문맥(0, '훅이 붙인 문맥 하지마');
  s.원없음(0, '<system-reminder>The session "x" finished a turn.</system-reminder>', { promptSource: 'sdk', turnOrigin: 'host_synthetic' });
  s.글(1, '앞선 안내입니다. 컷표를 만들었습니다.');
  s.사람(2, '컷 3이 너무 길어. 3초 안으로 줄여줘 비밀번호는 hunter22 메일 me@example.com 전화 010-1234-5678 키 sk-ant-api03-AAAAAAAAAAAAAAAAAAAAAAAA');
  s.답(3, [
    { type: 'text', text: '네, 컷 3을 줄이겠습니다.' },
    { type: 'tool_use', id: 'e1', name: 'Edit', input: { file_path: `C:\\fake\\SYNK-appsscript\\${편.replace(/\//g, '\\')}\\컷표.md`, old_string: 'a', new_string: 'b' } },
  ]);
  s.결과(3, 'e1', 'ok');
  s.큰잡줄();
  s.부름(4, 'b1', 'Bash', { command: `cd "C:/fake/SYNK-appsscript" && node tools/영상기준.js "${편}"` });
  s.결과(4, 'b1', '기준 통과', { 종류먼저: true });
  s.부름(4, 'p1', 'mcp__ccd_turn__update_plan', { advance: true });
  s.부름(5, 's1', 'Skill', { skill: '굽기전검수', args: 편 });
  s.사람(6, '<task-notification>배경 작업 끝 하지마</task-notification>', { 종류: 'task-notification' });
  s.사람(6, '다른 세션이 보낸 글', { 종류: 'peer', 메타: true });
  s.사람(7, '하위 에이전트에게 간 말 하지마', { 곁가지: true });
  s.글(7, '곁가지의 답', { 곁가지: true });
  s.원없음(8, '[Request interrupted by user]', { rowSource: 'harness' });
  s.원없음(9, 'This session is being continued from a previous conversation that ran out of context.', { isCompactSummary: true });
  s.글(10, '컷 3을 2.8초로 줄였습니다. 확인해 주세요.');
  s.사람(11, '<system-reminder>다른 세션 알림</system-reminder>\n좋아 이대로 가자');
  s.사람(12, '이어서 해');
  s.사람(13, 'Background (from the session that started this one):\n이전 일의 지시문');
  s.사람(14, '<system-reminder>알림만 있는 줄</system-reminder>');
  s.글(15, '마무리했습니다.');
  return s;
}

function 기본옵션(뿌리, 진행경로, 덧 = {}) {
  return { 기록뿌리: 뿌리, 폴더규칙: 규칙, 진행경로, 조용: 0, ...덧 };
}

test('사람 줄만 고르고 도구 결과 · 알림 · 하위 에이전트 · 예약 지시문 · 압축 요약 · 자동말은 뺀다, 앞뒤 AI 글과 「그 뒤 한 일」을 붙인다', (t) => {
  const 임시 = 임시폴더(t, 'pick');
  const 뿌리 = path.join(임시, 'projects');
  const 진행경로 = path.join(임시, 'state', '진행.json');
  영상세션('aaaaaaaa-1111-2222-3333-444444444444', Date.now() - 3 * 3600000).쓰기(뿌리);

  const r = 회고.뽑기({ ...기본옵션(뿌리, 진행경로), 세션들: ['aaaaaaaa'], 출력: path.join(임시, 'out') });
  assert.equal(r.세션.length, 1);
  assert.equal(r.세션[0].사람말수, 2);
  assert.equal(r.세션[0].갈래, '영상');
  const 글 = fs.readFileSync(path.join(임시, 'out', 'aaaaaaaa.md'), 'utf8');

  assert.match(글, /컷 3이 너무 길어/);
  assert.match(글, /좋아 이대로 가자/);
  for (const 섞이면안됨 of ['하지마', '다른 세션이 보낸 글', '곁가지의 답', 'Background', 'This session is being continued', '[Request interrupted', '이어서 해', '알림만 있는 줄', '다른 세션 알림', 'update_plan']) {
    assert.ok(!글.includes(섞이면안됨), `${섞이면안됨}이(가) 발췌에 섞임`);
  }
  // 토막 1: 직전 · 직후 AI 글과 그 뒤 한 일
  const [토막1, 토막2] = 글.split(/^## /m).slice(1);
  assert.match(토막1, /\*\*직전 AI 글\*\*[^\n]*\n> 앞선 안내입니다/);
  assert.match(토막1, /\*\*직후 AI 글\*\*[^\n]*\n> 네, 컷 3을 줄이겠습니다/);
  assert.match(토막1, /- Edit docs\/마케팅\/LAB_테스트_20261201\/컷표\.md/);
  assert.match(토막1, /- Bash node tools\/영상기준\.js "docs\/마케팅\/LAB_테스트_20261201"/);
  assert.match(토막1, /- Skill 굽기전검수 docs\/마케팅\/LAB_테스트_20261201/);
  assert.match(토막1, /도구 3번/);
  // 토막 2: 알림을 걷어낸 사람 말, 그 앞뒤
  assert.match(토막2, /\*\*직전 AI 글\*\*[^\n]*\n> 컷 3을 2\.8초로 줄였습니다/);
  assert.match(토막2, /\*\*직후 AI 글\*\*[^\n]*\n> 마무리했습니다/);
  assert.match(토막2, /\(도구를 부르지 않음\)/);
  // 머리: 고친 파일 · 편 폴더 · 관문 흔적
  assert.match(글, /- 가장 많이 고친 파일: \n {2}- docs\/마케팅\/LAB_테스트_20261201\/컷표\.md \(1번\)/);
  assert.match(글, /- 보인 편 폴더: docs\/마케팅\/LAB_테스트_20261201 \(\d+\)/);
  assert.match(글, /- 검수 관문 흔적[^:]*: 굽기전검수 1번/);
  assert.match(글, /- 작업 폴더: C:\\fake\\SYNK-appsscript/);
  // 비밀 지우기: 키 · 비밀번호 · 메일 · 전화는 지우고 편 폴더 경로는 남긴다
  for (const 샌것 of ['hunter22', 'me@example.com', '010-1234-5678', 'sk-ant-api03']) assert.ok(!글.includes(샌것), `${샌것}이(가) 남음`);
  assert.match(글, /비밀번호는 \[지움\]/);

  // 목록 이름은 뽑기마다 다르다(목록-<YYYYMMDD-HHmmss>-<pid>.json). 뽑기가 돌려준 경로로 읽는다.
  assert.match(path.basename(r.목록경로), /^목록-\d{8}-\d{6}-\d+\.json$/);
  const 목록 = JSON.parse(fs.readFileSync(r.목록경로, 'utf8'));
  assert.equal(목록.판, 2);
  assert.equal(목록.세션[0].세션, 'aaaaaaaa-1111-2222-3333-444444444444');
  assert.equal(목록.세션[0].끝바이트, fs.statSync(목록.세션[0].기록).size);
  assert.equal(목록.세션[0].사람말수, 2);
  assert.equal(목록.세션[0].갈래, '영상');
  assert.ok(!fs.existsSync(진행경로), '뽑기는 진행 기록을 쓰지 않는다');
});

test('일하는 중에 친 말(대기열 첨부)도 사람 말로 세고, 같은 첨부 꼴의 알림 · 하위 에이전트 보고는 빼며, 같은 식별자로 두 번 적힌 같은 말은 한 번만 센다', (t) => {
  const 임시 = 임시폴더(t, 'queued');
  const 뿌리 = path.join(임시, 'projects');
  const 진행경로 = path.join(임시, 'state', '진행.json');
  const s = 기록짓기('acacacac-0000-0000-0000-000000000000', Date.now() - 3 * 3600000);
  s.글(0, '작업을 시작합니다.');
  s.사람(1, '영상 만들어줘');
  s.부름(2, 'b1', 'Bash', { command: 'python -X utf8 tools/시드림그림.py C1' });
  s.결과(2, 'b1', 'ok');
  // 같은 입력이라는 근거는 기록의 식별자다(첨부의 source_uuid = 사용자 줄의 uuid).
  s.대기열(3, '그리고 자막은 빼줘', { 원uuid: 'send-1' });
  s.사람(3.2, '그리고 자막은 빼줘', { 기타: { uuid: 'send-1' } });
  s.대기열(3.3, '<task-notification>배경 작업 끝</task-notification>', { 종류: 'task-notification', 모드: 'task-notification' });
  s.대기열(3.4, '<agent-message from="a1">[Subagent hand-back] 하위 에이전트 보고</agent-message>', { 종류: 'peer' });
  s.대기열(3.5, '<system-reminder>연결된 세션 알림</system-reminder>', { 종류: null });
  s.부름(4, 'e1', 'Edit', { file_path: `C:\\fake\\SYNK-appsscript\\${편.replace(/\//g, '\\')}\\자막.json` });
  s.글(5, '자막을 뺐습니다.');
  s.쓰기(뿌리);
  const 옵션 = 기본옵션(뿌리, 진행경로);

  assert.equal(회고.대기(옵션).세션[0].사람말수, 2);
  const r = 회고.뽑기({ ...옵션, 세션들: ['acacacac'], 출력: path.join(임시, 'out') });
  assert.equal(r.세션[0].사람말수, 2);
  const 글 = fs.readFileSync(path.join(임시, 'out', 'acacacac.md'), 'utf8');
  for (const 섞이면안됨 of ['배경 작업 끝', '하위 에이전트 보고', '연결된 세션 알림']) assert.ok(!글.includes(섞이면안됨), `${섞이면안됨}이(가) 섞임`);
  const [토막1, 토막2] = 글.split(/^## /m).slice(1);
  assert.match(토막1, /> 영상 만들어줘/);
  assert.match(토막1, /- Bash python -X utf8 tools\/시드림그림\.py C1/);
  assert.match(토막2, /\*\*사람 말\*\*\n> 그리고 자막은 빼줘/);
  assert.match(토막2, /\*\*직전 AI 글\*\*[^\n]*\n> 작업을 시작합니다/);
  assert.match(토막2, /\*\*직후 AI 글\*\*[^\n]*\n> 자막을 뺐습니다/);
  assert.match(토막2, /- Edit docs\/마케팅\/LAB_테스트_20261201\/자막\.json/);
});

test('「그 뒤 한 일」은 25줄을 넘으면 고침과 쓰는 명령을 먼저 남기고, 저장소 · scratchpad 절대 경로를 줄인다', (t) => {
  const 임시 = 임시폴더(t, 'did');
  const 뿌리 = path.join(임시, 'projects');
  const 진행경로 = path.join(임시, 'state', '진행.json');
  const s = 기록짓기('adadadad-0000-0000-0000-000000000000', Date.now() - 3 * 3600000);
  const 메모장 = 'C:/Users/someone/AppData/Local/Temp/claude/abc123/0f0f0f0f-1111-2222-3333-444444444444/scratchpad';
  s.사람(0, '이거 고쳐서 올려줘');
  for (let i = 0; i < 30; i += 1) s.부름(1, `g${i}`, 'Bash', { command: `grep -n "말${i}" docs/a.md | head -5` });
  s.부름(2, 'r1', 'Read', { file_path: 'C:\\Users\\someone\\Documents\\SYNK-appsscript\\docs\\a.md' });
  s.부름(3, 'e1', 'Edit', { file_path: 'D:\\SYNK-worktrees\\SYNK-appsscript\\busy-hopper-a5b873\\docs\\a.md' });
  s.부름(4, 'w1', 'Write', { file_path: `${메모장}/커밋메시지.txt`, content: 'x' });
  s.부름(5, 'b1', 'Bash', { command: `S="${메모장}"; node C:/Users/someone/Documents/SYNK-appsscript/tools/바로올리기.js docs/a.md -F "$S/커밋메시지.txt" --실행` });
  s.부름(6, 'b2', 'Bash', { command: 'cat > docs/b.md <<\'EOF\'\n내용\nEOF' });
  s.쓰기(뿌리);
  회고.뽑기({ ...기본옵션(뿌리, 진행경로), 세션들: ['adadadad'], 출력: path.join(임시, 'out') });
  const 글 = fs.readFileSync(path.join(임시, 'out', 'adadadad.md'), 'utf8');
  assert.match(글, /- Edit docs\/a\.md/);
  assert.match(글, /- Write \(scratchpad\)\/커밋메시지\.txt/);
  assert.match(글, /- Bash node tools\/바로올리기\.js docs\/a\.md -F "\$S\/커밋메시지\.txt" --실행/);
  assert.match(글, /- Bash cat > docs\/b\.md <<'EOF' …/);
  assert.match(글, /- … 외 \d+번\(읽기 · 찾기 \d+\)/);
  assert.match(글, /도구 35번/);
  // 남은 21자리는 읽기 · 찾기 31번 가운데 처음 11번과 끝 10번(끝 Read 포함)이 채운다.
  assert.equal((글.match(/^- Bash grep/gm) || []).length, 20);
  assert.match(글, /- Bash grep -n "말0" docs\/a\.md \| head -5\n/);
  assert.match(글, /- Bash grep -n "말29" docs\/a\.md \| head -5\n- Read docs\/a\.md\n/);
  assert.ok(!글.includes('"말15"'), '가운데 읽기 명령은 줄인다');
  assert.ok(!글.includes('someone'), '절대 경로 머리는 줄인다');
  // 머리의 「가장 많이 고친 파일」에는 scratchpad 파일을 넣지 않는다.
  assert.match(글, /- 가장 많이 고친 파일: \n {2}- docs\/a\.md \(1번\)\n- 보인 편 폴더/);
});

test('가벼운 비밀 거르개는 키 · 토큰 · 비밀번호 · 메일 · 전화만 지우고 경로 · 세션 id · 커밋 해시는 남긴다', () => {
  const 원 = [
    'OPENAI_API_KEY=sk-proj-abcdefghijklmnopqrstuv ghp_ABCDEFGHIJKLMNOPQRSTUV1234 AIzaSyA1234567890abcdefghijk',
    'token: "tok_live_9f8e7d" password=Secr3t! 비밀번호 알려줄게 비번: qwer1234',
    'Authorization: Bearer abcdef1234567890 eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.abcdEFGH1234',
    'https://x.example.com/cb?code=AbC123&state=1 me.name+tag@example.co.kr +82-10-9876-5432 02-123-4567',
    'Xk9fQ2LmP7rT4vW8yZ1aB3cD5eF6gH0jK2nM 와 docs/마케팅/LAB_테스트_20261201/컷표.md',
    'C--Users-q1212-Documents-SYNK-appsscript--claude-worktrees-adoring-merkle-1128f4 aaaaaaaa-1111-2222-3333-444444444444 6f8e2306f7a1b2c3d4e5f60718293a4b5c6d7e8f',
  ].join('\n');
  const 지운 = 회고.비밀만지우기(원);
  for (const 샌것 of ['sk-proj', 'ghp_', 'AIzaSy', 'tok_live', 'Secr3t', 'qwer1234', 'abcdef1234567890', 'eyJhbGci', 'AbC123', 'me.name', '9876-5432', '123-4567', 'Xk9fQ2LmP7']) {
    assert.ok(!지운.includes(샌것), `${샌것}이(가) 남음: ${지운}`);
  }
  for (const 남을것 of ['docs/마케팅/LAB_테스트_20261201/컷표.md', 'x.example.com/cb', 'C--Users-q1212-Documents-SYNK-appsscript--claude-worktrees-adoring-merkle-1128f4', 'aaaaaaaa-1111-2222-3333-444444444444', '6f8e2306f7a1b2c3d4e5f60718293a4b5c6d7e8f', '비밀번호 알려줄게']) {
    assert.ok(지운.includes(남을것), `${남을것}이(가) 지워짐: ${지운}`);
  }
});

test('마침 뒤에는 덧붙은 말만 다시 나오고, 첫 토막의 직전 AI 글은 이미 읽은 쪽에서 찾는다', (t) => {
  const 임시 = 임시폴더(t, 'resume');
  const 뿌리 = path.join(임시, 'projects');
  const 진행경로 = path.join(임시, 'state', '진행.json');
  const 세션 = 'bbbbbbbb-1111-2222-3333-444444444444';
  const s = 영상세션(세션, Date.now() - 5 * 3600000);
  const 경로 = s.쓰기(뿌리);
  const 옵션 = 기본옵션(뿌리, 진행경로);

  const 처음 = 회고.대기(옵션);
  assert.equal(처음.세션.length, 1);
  assert.equal(처음.세션[0].사람말수, 2);
  const 뽑음 = 회고.뽑기({ ...옵션, 다음: 5, 출력: path.join(임시, 'out1') });
  const 목록경로 = 뽑음.목록경로;

  const 미리 = 회고.마침({ ...옵션, 목록: 목록경로 });
  assert.equal(미리.실행, false);
  assert.equal(미리.바꿈.length, 1);
  assert.ok(!fs.existsSync(진행경로), '--실행 없이는 진행 기록을 쓰지 않는다');
  const 적음 = 회고.마침({ ...옵션, 목록: 목록경로, 실행: true });
  assert.equal(적음.바꿈[0].후, fs.statSync(경로).size);
  const 진행 = JSON.parse(fs.readFileSync(진행경로, 'utf8'));
  assert.equal(진행.파일[경로].bytes, fs.statSync(경로).size);
  assert.ok(진행.파일[경로].마침시각);
  assert.ok(Number.isFinite(진행.파일[경로].mtimeMs));
  assert.equal(회고.대기(옵션).세션.length, 0, '다 읽은 기록은 대기에 없다');
  assert.equal(회고.마침({ ...옵션, 목록: 목록경로, 실행: true }).건너뜀[0].까닭, '이미 그 자리까지 읽음');

  // 다시 연 세션에 새 말씀이 붙는다(앞에 새 AI 글 없이 바로 사람 말).
  const 덧 = 기록짓기(세션, Date.now() - 4 * 3600000);
  덧.사람(0, '자막 글꼴이 별로야');
  덧.부름(1, 'w1', 'Write', { file_path: `C:\\fake\\SYNK-appsscript\\${편.replace(/\//g, '\\')}\\자막.json`, content: '{}' });
  덧.글(2, '글꼴을 바꿨습니다.');
  fs.appendFileSync(경로, 덧.글모음());
  const 다음 = 회고.대기(옵션);
  assert.equal(다음.세션.length, 1);
  assert.equal(다음.세션[0].사람말수, 1);
  assert.equal(다음.세션[0].시작바이트, 적음.바꿈[0].후);
  회고.뽑기({ ...옵션, 다음: 5, 출력: path.join(임시, 'out2') });
  const 글 = fs.readFileSync(path.join(임시, 'out2', 'bbbbbbbb.md'), 'utf8');
  assert.match(글, /자막 글꼴이 별로야/);
  assert.ok(!글.includes('컷 3이 너무 길어'), '이미 읽은 말은 다시 나오지 않는다');
  assert.match(글, /\*\*직전 AI 글\*\*[^\n]*\n> 마무리했습니다/, '직전 AI 글은 읽은 쪽 끝에서 가져온다');
  assert.match(글, /- Write docs\/마케팅\/LAB_테스트_20261201\/자막\.json/);
  assert.match(글, /- 사람 말: 1개/);
});

test('기록이 진행 자리보다 줄었거나 그 자리가 줄 끝이 아니면 처음부터 다시 본다', (t) => {
  const 임시 = 임시폴더(t, 'shrink');
  const 뿌리 = path.join(임시, 'projects');
  const 진행경로 = path.join(임시, 'state', '진행.json');
  const 경로 = 영상세션('cccccccc-1111-2222-3333-444444444444', Date.now() - 3 * 3600000).쓰기(뿌리);
  const 크기 = fs.statSync(경로).size;
  const 옵션 = 기본옵션(뿌리, 진행경로);

  fs.mkdirSync(path.dirname(진행경로), { recursive: true });
  fs.writeFileSync(진행경로, JSON.stringify({ 판: 1, 파일: { [경로]: { bytes: 크기 + 500, mtimeMs: 1, 마침시각: 'x' } } }));
  let r = 회고.대기(옵션);
  assert.equal(r.세션[0].시작바이트, 0);
  assert.equal(r.세션[0].다시읽음, '줄어듦');
  assert.equal(r.세션[0].사람말수, 2);

  fs.writeFileSync(진행경로, JSON.stringify({ 판: 1, 파일: { [경로]: { bytes: 37, mtimeMs: 1, 마침시각: 'x' } } }));
  r = 회고.대기(옵션);
  assert.equal(r.세션[0].시작바이트, 0);
  assert.equal(r.세션[0].다시읽음, '바뀜');
  assert.equal(r.세션[0].사람말수, 2);

  // 깨진 진행 기록은 빈 것으로 덮어쓰지 않고 멈춘다.
  fs.writeFileSync(진행경로, '{ 깨짐');
  assert.throws(() => 회고.마침({ ...옵션, 무인: true, 실행: true }));
  assert.equal(fs.readFileSync(진행경로, 'utf8'), '{ 깨짐');
});

test('조용한 시간과 일수로 거르고, 일수보다 오래된 사람 말은 세지 않는다', (t) => {
  const 임시 = 임시폴더(t, 'quiet');
  const 뿌리 = path.join(임시, 'projects');
  const 진행경로 = path.join(임시, 'state', '진행.json');
  const 지금 = Date.now();
  const 막 = 영상세션('dddddddd-0000-0000-0000-000000000001', 지금 - 3600000).쓰기(뿌리);
  const 이틀 = 영상세션('dddddddd-0000-0000-0000-000000000002', 지금 - 2 * 86400000).쓰기(뿌리);
  const 스무날 = 영상세션('dddddddd-0000-0000-0000-000000000003', 지금 - 20 * 86400000).쓰기(뿌리);
  // 이틀 전 기록 안에 스무 날 전 사람 말이 섞인 긴 세션
  const 긴 = 기록짓기('dddddddd-0000-0000-0000-000000000004', 지금 - 20 * 86400000);
  긴.사람(0, '스무 날 전 말');
  긴.글(1, '옛 답');
  const 긴경로 = 긴.쓰기(뿌리);
  const 새 = 기록짓기('dddddddd-0000-0000-0000-000000000004', 지금 - 2 * 86400000);
  새.사람(0, '이틀 전 말');
  fs.appendFileSync(긴경로, 새.글모음());
  fs.utimesSync(막, new Date(지금 - 3600000), new Date(지금 - 3600000));
  fs.utimesSync(이틀, new Date(지금 - 2 * 86400000), new Date(지금 - 2 * 86400000));
  fs.utimesSync(긴경로, new Date(지금 - 2 * 86400000), new Date(지금 - 2 * 86400000));
  fs.utimesSync(스무날, new Date(지금 - 20 * 86400000), new Date(지금 - 20 * 86400000));

  const r = 회고.대기({ 기록뿌리: 뿌리, 폴더규칙: 규칙, 진행경로 });
  const id = r.세션.map((x) => x.세션.slice(-1)).sort();
  assert.deepEqual(id, ['2', '4'], '한 시간 전 기록(조용 6시간 미만)과 스무 날 전 기록(14일 밖)은 뺀다');
  const 긴줄 = r.세션.find((x) => x.세션.endsWith('4'));
  assert.equal(긴줄.사람말수, 1);
  assert.equal(긴줄.옛말수, 1);

  const 조용0 = 회고.대기({ 기록뿌리: 뿌리, 폴더규칙: 규칙, 진행경로, 조용: 0 });
  assert.equal(조용0.세션.length, 3);
  const 일수30 = 회고.대기({ 기록뿌리: 뿌리, 폴더규칙: 규칙, 진행경로, 일수: 30 });
  assert.equal(일수30.세션.length, 3);
  assert.equal(일수30.세션.find((x) => x.세션.endsWith('4')).사람말수, 2);

  // 뽑기 --다음도 옛말은 토막으로 만들지 않는다.
  회고.뽑기({ 기록뿌리: 뿌리, 폴더규칙: 규칙, 진행경로, 다음: 5, 출력: path.join(임시, 'out') });
  const 글 = fs.readFileSync(path.join(임시, 'out', 'dddddddd.md'), 'utf8') + fs.readdirSync(path.join(임시, 'out')).filter((f) => f.endsWith('.md')).map((f) => fs.readFileSync(path.join(임시, 'out', f), 'utf8')).join('');
  assert.ok(!글.includes('스무 날 전 말'));
  assert.match(글, /이틀 전 말/);
  assert.match(글, /일수보다 오래돼 건너뛴 말 1개/);
});

test('무인 회차(예약 지시문만 있는 기록)는 마침 --무인으로 넘기고, 사람 말 있는 세션은 남긴다', (t) => {
  const 임시 = 임시폴더(t, 'unattended');
  const 뿌리 = path.join(임시, 'projects');
  const 진행경로 = path.join(임시, 'state', '진행.json');
  const 무인 = 기록짓기('eeeeeeee-0000-0000-0000-000000000001', Date.now() - 3 * 3600000);
  무인.사람(0, '<scheduled-task name="origin-wheel" file="C:\\x\\SKILL.md">\nThis is an automated run of a scheduled task.\n</scheduled-task>', { 종류: 'task-notification', 기타: { turnOrigin: 'scheduled' } });
  무인.부름(1, 'b1', 'Bash', { command: 'node tools/예약큐.js' });
  무인.결과(1, 'b1', 'ok');
  무인.글(2, '끝났습니다.');
  const 무인경로 = 무인.쓰기(뿌리);
  const sdk = 기록짓기('eeeeeeee-0000-0000-0000-000000000002', Date.now() - 3 * 3600000);
  sdk.원없음(0, '너는 SYNK의 검수자다. 아래 diff를 읽어라', { promptSource: 'sdk', turnOrigin: 'sdk' });
  sdk.글(1, '검수 결과');
  sdk.쓰기(뿌리, `${접두}--claude-worktrees-review`);
  영상세션('eeeeeeee-0000-0000-0000-000000000003', Date.now() - 3 * 3600000).쓰기(뿌리);
  const 옵션 = 기본옵션(뿌리, 진행경로);

  const r = 회고.대기(옵션);
  assert.equal(r.합계.대기, 3);
  assert.equal(r.합계.무인, 2);
  assert.equal(r.합계.사람있음, 1);
  assert.equal(r.세션[0].세션.slice(-1), '3', '사람 말 있는 세션이 먼저');

  const 미리 = 회고.마침({ ...옵션, 무인: true });
  assert.equal(미리.바꿈.length, 2);
  assert.ok(!fs.existsSync(진행경로));
  회고.마침({ ...옵션, 무인: true, 실행: true });
  const 진행 = JSON.parse(fs.readFileSync(진행경로, 'utf8'));
  assert.equal(진행.파일[무인경로].bytes, fs.statSync(무인경로).size);
  const 뒤 = 회고.대기(옵션);
  assert.deepEqual(뒤.세션.map((x) => x.세션.slice(-1)), ['3']);

  // --다음은 무인 세션을 고르지 않는다.
  const 뽑음 = 회고.뽑기({ ...옵션, 다음: 5, 출력: path.join(임시, 'out') });
  assert.deepEqual(뽑음.세션.map((x) => x.세션.slice(-1)), ['3']);
});

test('차례는 사람 말 있는 것 → 영상 갈래 → 오래 기다린 것 순이다', (t) => {
  const 임시 = 임시폴더(t, 'order');
  const 뿌리 = path.join(임시, 'projects');
  const 진행경로 = path.join(임시, 'state', '진행.json');
  const 지금 = Date.now();
  const 코드세션 = (id, 시작) => {
    const s = 기록짓기(id, 시작);
    s.사람(0, '함수 시험이 깨졌어 고쳐줘');
    s.부름(1, 'e', 'Edit', { file_path: 'C:\\fake\\SYNK-appsscript\\tools\\x.js' });
    s.부름(2, 'e2', 'Edit', { file_path: 'C:\\fake\\SYNK-appsscript\\tests\\x.test.js' });
    return s;
  };
  코드세션('ffffffff-0000-0000-0000-00000000000a', 지금 - 3 * 86400000).쓰기(뿌리);
  영상세션('ffffffff-0000-0000-0000-00000000000b', 지금 - 1 * 86400000).쓰기(뿌리);
  영상세션('ffffffff-0000-0000-0000-00000000000c', 지금 - 2 * 86400000).쓰기(뿌리);
  const 무인 = 기록짓기('ffffffff-0000-0000-0000-00000000000d', 지금 - 4 * 86400000);
  무인.글(0, '혼자 한 일');
  무인.쓰기(뿌리);

  const r = 회고.대기(기본옵션(뿌리, 진행경로));
  assert.deepEqual(r.세션.map((x) => x.세션.slice(-1)), ['c', 'b', 'a', 'd']);
  assert.deepEqual(r.세션.map((x) => x.갈래), ['영상', '영상', '코드', '운영']);
  assert.deepEqual(r.세션.map((x) => x.무인), [false, false, false, true]);
  const 뽑음 = 회고.뽑기({ ...기본옵션(뿌리, 진행경로), 다음: 2, 출력: path.join(임시, 'out') });
  assert.deepEqual(뽑음.세션.map((x) => x.세션.slice(-1)), ['c', 'b']);
});

test('-o가 이 저장소나 git 작업 폴더 안이면 거절한다', (t) => {
  const 임시 = 임시폴더(t, 'refuse');
  const 뿌리 = path.join(임시, 'projects');
  const 진행경로 = path.join(임시, 'state', '진행.json');
  영상세션('abababab-0000-0000-0000-000000000000', Date.now() - 3 * 3600000).쓰기(뿌리);
  const 옵션 = { ...기본옵션(뿌리, 진행경로), 세션들: ['abababab'] };
  assert.throws(() => 회고.뽑기({ ...옵션, 출력: path.join(저장소, '.tmp', '회고발췌') }), /git 작업 폴더/);
  assert.ok(!fs.existsSync(path.join(저장소, '.tmp', '회고발췌')));
  const 깃 = path.join(임시, 'other-repo');
  fs.mkdirSync(path.join(깃, '.git'), { recursive: true });
  assert.throws(() => 회고.뽑기({ ...옵션, 출력: path.join(깃, 'a', 'b') }), /git 작업 폴더/);
  assert.equal(회고.git안인가(path.join(임시, 'out')), '');

  const cli = spawnSync(process.execPath, [도구, '뽑기', 'abababab', '-o', path.join(저장소, '.tmp', '회고발췌')], {
    encoding: 'utf8', env: { ...process.env, SYNK_RETRO_PROJECTS: 뿌리, SYNK_RETRO_STATE: 진행경로 },
  });
  assert.equal(cli.status, 2, cli.stderr);
  assert.match(cli.stderr, /git 작업 폴더/);
});

test('한 세션 발췌가 80KB를 넘으면 AI 글을 줄이고, 그래도 넘으면 -2.md로 나눈다', (t) => {
  const 임시 = 임시폴더(t, 'split');
  const 뿌리 = path.join(임시, 'projects');
  const 진행경로 = path.join(임시, 'state', '진행.json');
  const s = 기록짓기('12345678-0000-0000-0000-000000000000', Date.now() - 3 * 3600000);
  for (let i = 0; i < 40; i += 1) {
    s.글(i * 2, `안내 ${i} `.repeat(200));
    s.사람(i * 2 + 1, `${i}번째 말 `.padEnd(3000, '가'));
  }
  s.쓰기(뿌리);
  const r = 회고.뽑기({ ...기본옵션(뿌리, 진행경로), 세션들: ['12345678'], 출력: path.join(임시, 'out') });
  const 파일 = r.세션[0].발췌.map((x) => x.이름);
  assert.ok(파일.length >= 2, `나뉘지 않음: ${파일}`);
  assert.equal(파일[0], '12345678.md');
  assert.equal(파일[1], '12345678-2.md');
  for (const f of 파일) {
    const 글 = fs.readFileSync(path.join(임시, 'out', f), 'utf8');
    assert.ok(Buffer.byteLength(글) <= 80 * 1024, `${f}가 80KB를 넘음`);
    assert.match(글, /끝 120자/, 'AI 글을 가장 짧게 줄인 뒤에 나눈다');
  }
  const 모두 = 파일.map((f) => fs.readFileSync(path.join(임시, 'out', f), 'utf8')).join('');
  for (let i = 0; i < 40; i += 1) assert.ok(모두.includes(`> ${i}번째 말 `), `${i}번째 말이 빠짐`);
  assert.match(fs.readFileSync(path.join(임시, 'out', '12345678-2.md'), 'utf8'), /이어짐 2\//);
});

test('줄이 조각 경계를 넘고 그림 든 큰 줄이 있어도 같게 읽고, 쓰는 중인 끝 줄은 세지 않는다', (t) => {
  const 임시 = 임시폴더(t, 'chunks');
  const 뿌리 = path.join(임시, 'projects');
  const 진행경로 = path.join(임시, 'state', '진행.json');
  const s = 영상세션('77777777-0000-0000-0000-000000000000', Date.now() - 3 * 3600000);
  s.사람(16, '이 화면 봐줘', { 그림: 2, 그림바이트: 1500000 });
  s.글(17, '봤습니다.');
  const 경로 = s.쓰기(뿌리);
  const 옵션 = 기본옵션(뿌리, 진행경로, { 캐시쓰기: false });

  const 보통 = 회고.대기(옵션);
  const 잘게 = 회고.대기({ ...옵션, 조각바이트: 61 });
  assert.equal(보통.세션[0].사람말수, 3);
  assert.equal(잘게.세션[0].사람말수, 3);
  assert.equal(잘게.세션[0].끝바이트, 보통.세션[0].끝바이트);
  assert.equal(잘게.세션[0].갈래, 보통.세션[0].갈래);
  const 뽑음 = 회고.뽑기({ ...옵션, 세션들: ['77777777'], 출력: path.join(임시, 'out'), 조각바이트: 97 });
  const 글 = fs.readFileSync(path.join(임시, 'out', '77777777.md'), 'utf8');
  assert.match(글, /\*\*사람 말\*\* \(그림 2장\)\n> 이 화면 봐줘/);
  assert.equal(뽑음.세션[0].사람말수, 3);

  // 끝에 줄바꿈 없는 줄(쓰는 중)은 넘기지도 세지도 않는다.
  const 덧 = 기록짓기('77777777-0000-0000-0000-000000000000', Date.now() - 3 * 3600000);
  덧.사람(20, '아직 쓰는 중인 말');
  fs.appendFileSync(경로, 덧.줄들[0]);
  const 쓰는중 = 회고.대기(옵션);
  assert.equal(쓰는중.세션[0].사람말수, 3);
  assert.equal(쓰는중.세션[0].끝바이트, 보통.세션[0].끝바이트);
  fs.appendFileSync(경로, '\n');
  assert.equal(회고.대기(옵션).세션[0].사람말수, 4);
});

test('대기는 훑은 셈을 캐시해 두 번째에는 덧붙은 바이트만 읽고, 일꾼 스레드로 나눠 읽어도 결과가 같다', (t) => {
  const 임시 = 임시폴더(t, 'cache');
  const 뿌리 = path.join(임시, 'projects');
  const 진행경로 = path.join(임시, 'state', '진행.json');
  const 경로들 = ['1', '2', '3', '4', '5'].map((k) => 영상세션(`99999999-0000-0000-0000-00000000000${k}`, Date.now() - 3 * 3600000).쓰기(뿌리));
  const 옵션 = 기본옵션(뿌리, 진행경로, { 일꾼: 0 });

  const 첫 = 회고.대기(옵션);
  assert.equal(첫.훑은파일, 5);
  assert.ok(fs.existsSync(회고.캐시경로(진행경로)));
  const 둘 = 회고.대기(옵션);
  assert.equal(둘.읽은바이트, 0);
  assert.deepEqual(둘.세션, 첫.세션);

  const 덧 = 기록짓기('99999999-0000-0000-0000-000000000001', Date.now() - 2 * 3600000);
  덧.사람(0, '하나 더');
  fs.appendFileSync(경로들[0], 덧.글모음());
  const 셋 = 회고.대기(옵션);
  assert.equal(셋.훑은파일, 1);
  assert.equal(셋.읽은바이트, Buffer.byteLength(덧.글모음()));
  assert.equal(셋.세션.find((x) => x.기록 === 경로들[0]).사람말수, 3);

  fs.rmSync(회고.캐시경로(진행경로));
  const 나눠 = 회고.대기({ ...옵션, 일꾼: 2, 일꾼문턱: 0, 캐시쓰기: false });
  assert.equal(나눠.훑기.일꾼, 2);
  assert.equal(나눠.훑기.일꾼결과, 5);
  assert.equal(나눠.훑기.직접, 0);
  const 혼자 = 회고.대기({ ...옵션, 캐시쓰기: false });
  const 뼈대 = (r) => r.세션.map(({ 세션, 사람말수, 갈래, 끝바이트, 처음, 끝 }) => ({ 세션, 사람말수, 갈래, 끝바이트, 처음, 끝 }));
  assert.deepEqual(뼈대(나눠), 뼈대(혼자));
});

test('폴더 규칙은 이 저장소 · .claude 워크트리 · D: 워크트리 · codex 워크트리만 맞히고, 정션으로 옮긴 폴더도 따라간다', (t) => {
  const 규 = 회고.기본폴더규칙();
  const 메인 = 프로젝트폴더이름(path.join(os.homedir(), 'Documents', 'SYNK-appsscript'));
  const 집 = 프로젝트폴더이름(os.homedir());
  assert.ok(회고.폴더맞음(메인, 규));
  assert.ok(회고.폴더맞음(`${메인}--claude-worktrees-adoring-merkle-1128f4`, 규));
  assert.ok(회고.폴더맞음('D--SYNK-worktrees-SYNK-appsscript-busy-hopper-a5b873', 규));
  assert.ok(회고.폴더맞음(`${집}--codex-worktrees-topik-writing-loop-SYNK-appsscript`, 규));
  assert.ok(!회고.폴더맞음(`${메인}2`, 규));
  assert.ok(!회고.폴더맞음('D--SYNK-worktrees-SYNK-talk', 규));
  assert.ok(!회고.폴더맞음(`${집}-AppData-Local-Temp-claude-${메인}-abc-scratchpad`, 규));

  const 임시 = 임시폴더(t, 'junction');
  const 뿌리 = path.join(임시, 'projects');
  const 바깥 = path.join(임시, 'history');
  영상세션('56565656-0000-0000-0000-000000000000', Date.now() - 3 * 3600000).쓰기(바깥, `${접두}--claude-worktrees-old`);
  fs.mkdirSync(뿌리, { recursive: true });
  try {
    fs.symlinkSync(path.join(바깥, `${접두}--claude-worktrees-old`), path.join(뿌리, `${접두}--claude-worktrees-old`), 'junction');
  } catch (e) {
    t.skip(`정션을 만들 수 없음: ${e.code}`);
    return;
  }
  const 목록 = 회고.기록목록(뿌리, 규칙);
  assert.equal(목록.length, 1);
  assert.equal(목록[0].세션, '56565656-0000-0000-0000-000000000000');
});

test('CLI는 환경 변수로 받은 가짜 기록만 읽고, 대기 출력에 말 내용을 찍지 않으며, 마침은 --실행 없이 쓰지 않는다', (t) => {
  const 임시 = 임시폴더(t, 'cli');
  const 뿌리 = path.join(임시, 'projects');
  const 진행경로 = path.join(임시, 'state', '진행.json');
  const 폴더 = 프로젝트폴더이름(저장소);
  const 경로 = 영상세션('a1b2c3d4-0000-0000-0000-000000000000', Date.now() - 3 * 3600000).쓰기(뿌리, 폴더);
  fs.utimesSync(경로, new Date(Date.now() - 7 * 3600000), new Date(Date.now() - 7 * 3600000));
  영상세션('a1b2c3d4-0000-0000-0000-00000000ffff', Date.now() - 3 * 3600000).쓰기(뿌리, 'C--Other-project');
  const env = { ...process.env, SYNK_RETRO_PROJECTS: 뿌리, SYNK_RETRO_STATE: 진행경로 };
  const 돌림 = (...인자) => spawnSync(process.execPath, [도구, ...인자], { encoding: 'utf8', env });

  const 글 = 돌림('대기');
  assert.equal(글.status, 0, 글.stderr);
  assert.match(글.stdout, /\[회고 대기\] 조용 6시간 넘음 · 14일 안/);
  assert.match(글.stdout, /a1b2c3d4-0000-0000-0000-000000000000 {2}영상 {2}사람 말 {3}2/);
  assert.match(글.stdout, /합계: 대기 1개 · 사람 말 있음 1개\(영상 1개, 말 2개\) · 무인 0개/);
  assert.ok(!글.stdout.includes('컷 3이') && !글.stdout.includes('이대로'), '대기 출력에 말 내용이 찍힘');

  const 제이슨 = 돌림('대기', '--json');
  assert.equal(제이슨.status, 0, 제이슨.stderr);
  const r = JSON.parse(제이슨.stdout);
  assert.equal(r.세션.length, 1);
  assert.equal(r.세션[0].기록, 경로);

  const 출력 = path.join(임시, 'out');
  const 뽑 = 돌림('뽑기', '--다음', '3', '-o', 출력);
  assert.equal(뽑.status, 0, 뽑.stderr);
  assert.ok(fs.existsSync(path.join(출력, 'a1b2c3d4.md')));
  // 목록 이름은 뽑기마다 달라 끝줄에 찍힌 경로를 쓴다.
  const 목록경로 = /목록: (.+)$/m.exec(뽑.stdout)[1].trim();
  assert.ok(fs.existsSync(목록경로), 목록경로);

  const 미리 = 돌림('마침', '--목록', 목록경로);
  assert.equal(미리.status, 0, 미리.stderr);
  assert.match(미리.stdout, /미리 보기/);
  assert.ok(!fs.existsSync(진행경로));
  const 실행 = 돌림('마침', '--목록', 목록경로, '--실행');
  assert.equal(실행.status, 0, 실행.stderr);
  assert.ok(fs.existsSync(진행경로));
  assert.match(돌림('대기').stdout, /합계: 대기 0개/);

  assert.equal(돌림('뽑기', '--다음', '3').status, 2, '-o 없이 뽑기는 끝 코드 2');
  assert.equal(돌림('모르는명령').status, 2);
  assert.equal(돌림('대기', '--조용').status, 2);
});

// ── GPT-B 설계 검수(12-02)가 짚은 일곱 가지 ─────────────────────────────────

function 가짜환경(뿌리, 진행경로) {
  const env = { ...process.env, SYNK_RETRO_PROJECTS: 뿌리, SYNK_RETRO_STATE: 진행경로 };
  return (...인자) => spawnSync(process.execPath, [도구, ...인자], { encoding: 'utf8', env });
}

test('마침 --목록 --세션은 목록의 고른 세션만 발췌 끝까지 적고, 목록에 없는 세션은 건너뜀으로 알리며, 목록 없이 세션만 주면 거절한다', (t) => {
  const 임시 = 임시폴더(t, 'pick-some');
  const 뿌리 = path.join(임시, 'projects');
  const 진행경로 = path.join(임시, 'state', '진행.json');
  const 경로 = {};
  for (const k of ['1', '2']) {
    const s = 기록짓기(`2a2a2a2${k}-0000-0000-0000-000000000000`, Date.now() - 3 * 3600000);
    s.글(0, '안내입니다.');
    s.사람(1, `${k}번 세션의 말`);
    s.글(2, '고쳤습니다.');
    경로[k] = s.쓰기(뿌리);
  }
  const 옵션 = 기본옵션(뿌리, 진행경로);
  const 뽑음 = 회고.뽑기({ ...옵션, 다음: 5, 출력: path.join(임시, 'out') });
  assert.equal(뽑음.세션.length, 2);
  const 끝 = (k) => 뽑음.세션.find((x) => x.기록 === 경로[k]).끝바이트;
  // 첫 세션만 읽는 사이 그 세션에 새 말이 붙었다.
  const 덧 = 기록짓기('2a2a2a21-0000-0000-0000-000000000000', Date.now() - 2 * 3600000);
  덧.사람(0, '발췌 뒤에 덧붙은 말');
  fs.appendFileSync(경로['1'], 덧.글모음());

  const r = 회고.마침({ ...옵션, 목록: 뽑음.목록경로, 목록세션: ['2a2a2a21', '9f9f9f9f'], 실행: true });
  assert.deepEqual(r.바꿈.map((x) => x.세션.slice(0, 8)), ['2a2a2a21']);
  assert.deepEqual(r.건너뜀.map((x) => [x.세션, x.까닭]), [['9f9f9f9f', '목록에 없음']]);
  let 진행 = JSON.parse(fs.readFileSync(진행경로, 'utf8'));
  assert.equal(진행.파일[경로['1']].bytes, 끝('1'), '목록에 적힌 발췌 끝까지만 적는다');
  assert.ok(!진행.파일[경로['2']], '고르지 않은 세션은 적지 않는다');
  const 뒤 = 회고.대기(옵션);
  assert.deepEqual(뒤.세션.map((x) => [x.세션.slice(0, 8), x.사람말수]).sort(), [['2a2a2a21', 1], ['2a2a2a22', 1]]);
  assert.equal(뒤.세션.find((x) => x.기록 === 경로['1']).시작바이트, 끝('1'));

  // 목록 없이 세션만 주면 지금 기록 끝까지 넘겨 덧붙은 말까지 읽은 것으로 적히므로 받지 않는다.
  assert.throws(() => 회고.마침({ ...옵션, 세션들: ['2a2a2a21'], 실행: true }), /목록 없이 세션만/);
  assert.throws(() => 회고.마침({ ...옵션, 목록세션: ['2a2a2a21'], 실행: true }), /목록 없이 세션만/);
  assert.throws(() => 회고.마침({ ...옵션, 목록: 뽑음.목록경로, 세션들: ['2a2a2a22'] }), /--세션 뒤에/);
  assert.throws(() => 회고.마침({ ...옵션, 목록: 뽑음.목록경로, 목록세션: ['2a2a2a2'] }), /8자 이상/);
  assert.equal(JSON.parse(fs.readFileSync(진행경로, 'utf8')).파일[경로['1']].bytes, 끝('1'), '거절한 마침은 쓰지 않는다');

  const 돌림 = 가짜환경(뿌리, 진행경로);
  const 세션만 = 돌림('마침', '2a2a2a22', '--실행');
  assert.equal(세션만.status, 2, 세션만.stderr);
  assert.match(세션만.stderr, /목록 없이 세션만/);
  assert.equal(돌림('마침', '--목록', 뽑음.목록경로, '--세션').status, 2, '--세션 뒤에 id가 없으면 끝 코드 2');
  assert.equal(돌림('뽑기', '--세션', '2a2a2a22', '-o', path.join(임시, 'out2')).status, 2, '--세션은 마침에서만 쓴다');
  const 골라 = 돌림('마침', '--목록', 뽑음.목록경로, '--세션', '2a2a2a22', '--실행');
  assert.equal(골라.status, 0, 골라.stderr);
  assert.match(골라.stdout, /적음 · 기록 1개/);
  진행 = JSON.parse(fs.readFileSync(진행경로, 'utf8'));
  assert.equal(진행.파일[경로['2']].bytes, 끝('2'));
  assert.equal(진행.파일[경로['1']].bytes, 끝('1'));
});

test('같은 폴더에 두 번 뽑아도 앞 목록과 발췌를 덮지 않고, 앞 목록으로 마치면 앞에 뽑은 세션만 적는다', (t) => {
  const 임시 = 임시폴더(t, 'same-dir');
  const 뿌리 = path.join(임시, 'projects');
  const 진행경로 = path.join(임시, 'state', '진행.json');
  const 경로 = {};
  for (const k of ['1', '2']) {
    const s = 기록짓기(`1b1b1b1${k}-0000-0000-0000-000000000000`, Date.now() - 3 * 3600000);
    s.글(0, '안내입니다.');
    s.사람(1, `${k}번 세션의 말`);
    경로[k] = s.쓰기(뿌리);
  }
  const 옵션 = 기본옵션(뿌리, 진행경로);
  const 폴더 = path.join(임시, '근거', '20261202');
  const 첫 = 회고.뽑기({ ...옵션, 세션들: ['1b1b1b11'], 출력: 폴더 });
  const 둘 = 회고.뽑기({ ...옵션, 세션들: ['1b1b1b12'], 출력: 폴더 });
  assert.notEqual(첫.목록경로, 둘.목록경로);
  assert.equal(path.dirname(첫.목록경로), path.dirname(둘.목록경로));
  assert.equal(JSON.parse(fs.readFileSync(첫.목록경로, 'utf8')).세션[0].기록, 경로['1'], '둘째 뽑기가 첫 목록을 덮지 않는다');

  // 같은 세션을 같은 폴더에 다시 뽑으면 발췌도 새 이름으로 쓴다.
  const 첫글 = fs.readFileSync(path.join(폴더, '1b1b1b11.md'), 'utf8');
  const 덧 = 기록짓기('1b1b1b11-0000-0000-0000-000000000000', Date.now() - 2 * 3600000);
  덧.사람(0, '다시 뽑을 때 붙은 말');
  fs.appendFileSync(경로['1'], 덧.글모음());
  const 셋 = 회고.뽑기({ ...옵션, 세션들: ['1b1b1b11'], 출력: 폴더 });
  assert.deepEqual(셋.세션[0].발췌.map((x) => x.이름), ['1b1b1b11_2.md']);
  assert.equal(fs.readFileSync(path.join(폴더, '1b1b1b11.md'), 'utf8'), 첫글, '앞 발췌를 덮지 않는다');
  assert.match(fs.readFileSync(path.join(폴더, '1b1b1b11_2.md'), 'utf8'), /다시 뽑을 때 붙은 말/);
  assert.equal(new Set([첫.목록경로, 둘.목록경로, 셋.목록경로]).size, 3);

  const 마 = 회고.마침({ ...옵션, 목록: 첫.목록경로, 실행: true });
  assert.deepEqual(마.바꿈.map((x) => x.세션.slice(0, 8)), ['1b1b1b11']);
  const 진행 = JSON.parse(fs.readFileSync(진행경로, 'utf8'));
  assert.equal(진행.파일[경로['1']].bytes, 첫.세션[0].끝바이트);
  assert.ok(!진행.파일[경로['2']]);
});

test('뽑은 뒤 발췌 범위의 내용이 바뀌면 그 세션은 건너뛰고 대기에 남기며, 지문 없는 옛 목록은 받지 않는다', (t) => {
  const 임시 = 임시폴더(t, 'hash');
  const 뿌리 = path.join(임시, 'projects');
  const 진행경로 = path.join(임시, 'state', '진행.json');
  const s = 기록짓기('3c3c3c3c-0000-0000-0000-000000000000', Date.now() - 3 * 3600000);
  s.글(0, '안내입니다.');
  s.사람(1, '처음 말 가');
  s.글(2, '고쳤습니다.');
  const 경로 = s.쓰기(뿌리);
  const 옵션 = 기본옵션(뿌리, 진행경로);
  const 뽑음 = 회고.뽑기({ ...옵션, 세션들: ['3c3c3c3c'], 출력: path.join(임시, 'out'), 조각바이트: 97 });
  const x = JSON.parse(fs.readFileSync(뽑음.목록경로, 'utf8')).세션[0];
  // 목록의 지문은 기록의 [시작바이트, 끝바이트) 바이트의 sha256이다(작은 조각으로 읽어도 같다).
  const 원 = fs.readFileSync(경로);
  assert.equal(x.범위sha256, crypto.createHash('sha256').update(원.subarray(x.시작바이트, x.끝바이트)).digest('hex'));

  // 같은 길이의 다른 말로 바뀌어 같은 바이트 자리에 줄바꿈이 그대로 남는다.
  fs.writeFileSync(경로, 원.toString('utf8').replace('처음 말 가', '새로 말 나'));
  assert.equal(fs.statSync(경로).size, 원.length);
  const r = 회고.마침({ ...옵션, 목록: 뽑음.목록경로, 실행: true });
  assert.equal(r.바꿈.length, 0);
  assert.match(r.건너뜀[0].까닭, /발췌한 범위의 내용이 바뀜/);
  assert.ok(!fs.existsSync(진행경로), '넘길 세션이 없으면 진행 기록을 쓰지 않는다');
  assert.equal(회고.대기(옵션).세션[0].사람말수, 1, '바뀐 말은 대기에 남는다');

  // 판 1 목록(범위 지문 없음)은 받지 않고 다시 뽑으라고 알린다.
  const 옛 = path.join(임시, 'out', '목록.json');
  fs.writeFileSync(옛, JSON.stringify({ 판: 1, 세션: [{ 세션: x.세션, 기록: 경로, 시작바이트: 0, 끝바이트: x.끝바이트 }] }));
  assert.throws(() => 회고.마침({ ...옵션, 목록: 옛, 실행: true }), /옛 꼴 목록/);
  const cli = 가짜환경(뿌리, 진행경로)('마침', '--목록', 옛, '--실행');
  assert.equal(cli.status, 2, cli.stderr);
  assert.match(cli.stderr, /뽑기를 다시/);
  assert.ok(!fs.existsSync(진행경로));
});

test('첨부와 사용자 줄은 식별자가 같을 때만 합치고, 글과 그림이 같아도 식별자가 없거나 다르면 따로 센다', (t) => {
  const 임시 = 임시폴더(t, 'dedupe');
  const 뿌리 = path.join(임시, 'projects');
  const 진행경로 = path.join(임시, 'state', '진행.json');
  const s = 기록짓기('5d5d5d5d-0000-0000-0000-000000000000', Date.now() - 3 * 3600000);
  s.글(0, '안내입니다.');
  s.사람(1, '자막이 너무 커');
  s.글(2, '줄였습니다.');
  s.사람(5, '자막이 너무 커'); // 4분 뒤 다시 하신 말: 따로
  s.글(6, '더 줄였습니다.');
  s.사람(7, '', { 그림: 1 });
  s.글(8, '봤습니다.');
  s.사람(8.3, '', { 그림: 1 }); // 그림만 보낸 말 둘: 따로
  s.글(9, '이것도 봤습니다.');
  s.대기열(10, '색은 그대로 둬');
  s.사람(10.2, '색은 그대로 둬'); // 12초 안 첨부 → 사용자 줄이지만 식별자가 다름: 따로
  s.글(11, '알겠습니다.');
  s.대기열(12, '배경을 밝게');
  s.사람(15, '배경을 밝게'); // 3분 뒤, 식별자 없음: 따로
  s.글(16, '밝혔습니다.');
  s.대기열(17, '끝 장면을 늘려줘', { 원uuid: 'send-1' });
  s.사람(19, '끝 장면을 늘려줘', { 기타: { uuid: 'send-1' } }); // 2분 차지만 같은 식별자: 겹침
  s.글(20, '늘렸습니다.');
  s.사람(21, '로고를 크게', { 기타: { uuid: 'send-2' } });
  s.대기열(21.2, '로고를 크게', { 원uuid: 'send-2' }); // 사용자 줄 → 첨부 순서, 같은 식별자: 겹침
  s.글(22, '키웠습니다.');
  s.쓰기(뿌리);
  const 옵션 = 기본옵션(뿌리, 진행경로);

  assert.equal(회고.대기(옵션).세션[0].사람말수, 10);
  const r = 회고.뽑기({ ...옵션, 세션들: ['5d5d5d5d'], 출력: path.join(임시, 'out') });
  assert.equal(r.세션[0].사람말수, 10);
  const 글 = fs.readFileSync(path.join(임시, 'out', '5d5d5d5d.md'), 'utf8');
  const 셈 = (말) => 글.split(/^## /m).slice(1).filter((x) => x.includes(`**사람 말**\n> ${말}\n`)).length;
  assert.equal(셈('자막이 너무 커'), 2);
  assert.equal((글.match(/\*\*사람 말\*\* \(그림 1장\)/g) || []).length, 2);
  assert.equal(셈('색은 그대로 둬'), 2);
  assert.equal(셈('배경을 밝게'), 2);
  assert.equal(셈('끝 장면을 늘려줘'), 1);
  assert.equal(셈('로고를 크게'), 1);
});

test('첫 말이 --일수 밖이고 같은 글의 둘째 말이 안쪽이면, 둘째 말을 세어 무인으로 넘기지 않는다', (t) => {
  const 임시 = 임시폴더(t, 'edge-days');
  const 뿌리 = path.join(임시, 'projects');
  const 진행경로 = path.join(임시, 'state', '진행.json');
  const 지금 = Date.now();
  // 첫 말(첨부)은 14일 경계 5초 밖, 같은 글의 둘째 말(사용자 줄, 식별자 다름)은 10초 뒤 경계 안이다.
  const s = 기록짓기('5e5e5e5e-0000-0000-0000-000000000000', 지금 - 14 * 86400000 - 5000);
  s.글(0, '안내입니다.');
  s.대기열(0, '경계에 걸친 말');
  s.사람(10 / 60, '경계에 걸친 말');
  s.글(1, '알겠습니다.');
  const 경로 = s.쓰기(뿌리);
  fs.utimesSync(경로, new Date(지금 - 3 * 3600000), new Date(지금 - 3 * 3600000));
  const 옵션 = { ...기본옵션(뿌리, 진행경로), 현재ms: 지금 };

  const 줄 = 회고.대기(옵션).세션[0];
  assert.equal(줄.무인, false);
  assert.equal(줄.사람말수, 1);
  assert.equal(줄.옛말수, 1);
  assert.equal(회고.마침({ ...옵션, 무인: true, 실행: true }).바꿈.length, 0);
  assert.ok(!fs.existsSync(진행경로), '마침 --무인이 둘째 말까지 읽은 것으로 적지 않는다');
});

test('두 마침이 겹쳐도 잠금 안에서 진행 기록을 다시 읽어 둘 다 남기고, 잠금을 못 얻으면 쓰지 않고 멈춘다', (t) => {
  const 임시 = 임시폴더(t, 'lock');
  const 뿌리 = path.join(임시, 'projects');
  const 진행경로 = path.join(임시, 'state', '진행.json');
  const 옵션 = 기본옵션(뿌리, 진행경로);
  const 경로 = {};
  const 목록 = {};
  for (const k of ['1', '2']) {
    const s = 기록짓기(`8e8e8e8${k}-0000-0000-0000-000000000000`, Date.now() - 3 * 3600000);
    s.글(0, '안내입니다.');
    s.사람(1, `${k}번 세션의 말`);
    경로[k] = s.쓰기(뿌리);
    목록[k] = 회고.뽑기({ ...옵션, 세션들: [`8e8e8e8${k}`], 출력: path.join(임시, `out${k}`) }).목록경로;
  }
  // 첫 마침이 넘길 세션을 다 고르고 잠금을 만들려는 순간, 둘째 마침이 먼저 끝까지 적는다.
  const 원open = fs.openSync;
  let 끼움 = false;
  fs.openSync = function 열기(p, flag, ...나머지) {
    if (!끼움 && flag === 'wx' && String(p).endsWith('.lock')) {
      끼움 = true;
      회고.마침({ ...옵션, 목록: 목록['2'], 실행: true });
    }
    return 원open.call(this, p, flag, ...나머지);
  };
  let 첫;
  try { 첫 = 회고.마침({ ...옵션, 목록: 목록['1'], 실행: true }); } finally { fs.openSync = 원open; }
  assert.ok(끼움, '둘째 마침이 끼어들었다');
  assert.deepEqual(첫.바꿈.map((x) => x.세션.slice(0, 8)), ['8e8e8e81']);
  const 진행 = JSON.parse(fs.readFileSync(진행경로, 'utf8'));
  assert.equal(진행.파일[경로['1']].bytes, fs.statSync(경로['1']).size);
  assert.equal(진행.파일[경로['2']].bytes, fs.statSync(경로['2']).size, '먼저 끝난 마침의 진행이 지워지지 않는다');
  assert.ok(!fs.existsSync(`${진행경로}.lock`), '끝나면 잠금을 푼다');

  // 남은 잠금이 있으면 짧게 다시 해 보고 쓰지 않고 멈춘다. 남은 잠금은 저절로 지우지 않는다.
  const 덧 = 기록짓기('8e8e8e81-0000-0000-0000-000000000000', Date.now() - 2 * 3600000);
  덧.사람(0, '덧붙은 말');
  fs.appendFileSync(경로['1'], 덧.글모음());
  const 셋 = 회고.뽑기({ ...옵션, 세션들: ['8e8e8e81'], 출력: path.join(임시, 'out3') }).목록경로;
  fs.writeFileSync(`${진행경로}.lock`, '멈춘 실행');
  const 전글 = fs.readFileSync(진행경로, 'utf8');
  assert.throws(() => 회고.마침({ ...옵션, 목록: 셋, 실행: true, 잠금기다림ms: 200 }), /잠금/);
  assert.equal(fs.readFileSync(진행경로, 'utf8'), 전글);
  assert.equal(fs.readFileSync(`${진행경로}.lock`, 'utf8'), '멈춘 실행');
  assert.equal(회고.마침({ ...옵션, 목록: 셋 }).바꿈.length, 1, '미리 보기는 잠금 없이 돈다');
});

test('-o가 정션을 거쳐 git 작업 폴더 안을 가리키면 거절하고 그 안에 아무것도 쓰지 않는다', (t) => {
  const 임시 = 임시폴더(t, 'o-junction');
  const 뿌리 = path.join(임시, 'projects');
  const 진행경로 = path.join(임시, 'state', '진행.json');
  영상세션('4f4f4f4f-0000-0000-0000-000000000000', Date.now() - 3 * 3600000).쓰기(뿌리);
  const 깃 = path.join(임시, 'other-repo');
  fs.mkdirSync(path.join(깃, '.git'), { recursive: true });
  fs.mkdirSync(path.join(깃, 'sub'));
  const 바깥 = path.join(임시, 'outside');
  fs.mkdirSync(바깥);
  try {
    fs.symlinkSync(path.join(깃, 'sub'), path.join(바깥, 'link'), 'junction');
  } catch (e) {
    t.skip(`정션을 만들 수 없음: ${e.code}`);
    return;
  }
  const 옵션 = { ...기본옵션(뿌리, 진행경로), 세션들: ['4f4f4f4f'] };
  assert.throws(() => 회고.뽑기({ ...옵션, 출력: path.join(바깥, 'link', 'out') }), /git 작업 폴더/);
  assert.throws(() => 회고.뽑기({ ...옵션, 출력: path.join(바깥, 'link') }), /git 작업 폴더/);
  assert.deepEqual(fs.readdirSync(path.join(깃, 'sub')), [], 'git 작업 폴더 안에 아무것도 쓰지 않는다');
  assert.equal(회고.git안인가(path.join(바깥, 'link', 'a', 'b')), fs.realpathSync.native(깃));
  const cli = 가짜환경(뿌리, 진행경로)('뽑기', '4f4f4f4f', '-o', path.join(바깥, 'link', 'out'));
  assert.equal(cli.status, 2, cli.stderr);
  assert.match(cli.stderr, /실제 경로/);
  // 정션이 아닌 바깥 폴더는 받는다.
  const 됨 = 회고.뽑기({ ...옵션, 출력: path.join(바깥, 'plain') });
  assert.ok(fs.existsSync(path.join(됨.출력, '4f4f4f4f.md')));
});

test('AI 글 800자 경계와 명령 줄 140자 경계에 걸친 비밀값도 발췌에 남지 않는다(통째로 가린 뒤 자른다)', (t) => {
  const 임시 = 임시폴더(t, 'mask-cut');
  const 뿌리 = path.join(임시, 'projects');
  const 진행경로 = path.join(임시, 'state', '진행.json');
  // 직전 AI 글의 끝 800자가 'word=값'부터 시작한다: 'word='(5) + 값(9) + 빈칸(1) + 785자 = 800자.
  const 값 = 'Zq7Wx9Vb3';
  const 직전 = `${'가'.repeat(499)} password=${값} ${'나'.repeat(785)}`;
  // 둘째 직전 AI 글의 끝 800자는 키의 가운데('oj-…')부터 시작한다.
  const 키 = 'sk-proj-Ab3dEf6hIj9kLm2nOp5qRs8t';
  const 직전2 = `${'다'.repeat(300)} ${키} ${'라'.repeat(800 - (키.length - 5) - 1)}`;
  // 「그 뒤 한 일」의 명령 줄은 140자에서 자른다. 토큰이 134자째에서 시작해 앞 5자가 경계 안에 든다.
  const 토큰 = 'abcdefgh12345678ijklmnop';
  const 앞 = 'curl -H "Authorization: Bearer ';
  const 명령 = `echo ${'x'.repeat(134 - 앞.length - 'echo '.length - ' && '.length)} && ${앞}${토큰}" https://x.example.com/api`;
  assert.equal(명령.indexOf(토큰), 134);
  // 시험이 경계를 제대로 겨누는지: 먼저 자르고 가리던 옛 순서라면 값이 남는다.
  assert.ok(회고.비밀만지우기(직전.slice(-800)).includes(값));
  assert.ok(회고.비밀만지우기(직전2.slice(-800)).includes(키.slice(5)));
  assert.ok(회고.비밀만지우기(`${명령.slice(0, 139)}…`).includes(토큰.slice(0, 5)));

  const s = 기록짓기('13131313-0000-0000-0000-000000000000', Date.now() - 3 * 3600000);
  s.글(0, 직전);
  s.사람(1, '확인했어');
  s.부름(2, 'b1', 'Bash', { command: 명령 });
  s.글(3, 직전2);
  s.사람(4, '이것도 확인');
  s.쓰기(뿌리);
  const r = 회고.뽑기({ ...기본옵션(뿌리, 진행경로), 세션들: ['13131313'], 출력: path.join(임시, 'out') });
  const 글 = fs.readFileSync(path.join(임시, 'out', r.세션[0].발췌[0].이름), 'utf8');
  assert.match(글, /\*\*직전 AI 글\*\* \(끝 800자\)/);
  assert.ok(!글.includes(값), '직전 AI 글 경계의 비밀번호가 남음');
  assert.ok(!글.includes(키.slice(5)), '직전 AI 글 경계의 키 조각이 남음');
  assert.ok(!글.includes(토큰.slice(0, 5)), '명령 줄 경계의 토큰 조각이 남음');
  assert.ok(!글.includes('[지움]]'), '두 번 가려 괄호가 겹치지 않는다');
  assert.match(글, /- Bash echo x+ && curl -H "Authorization: Bearer \[지움\]/);
});

// ── GPT-B 둘째 검수(12-02)가 짚은 것 ─────────────────────────────────────

test('잠금을 기다리는 사이 발췌 범위의 내용이 바뀌면 적지 않고 건너뜀으로 알린다', (t) => {
  const 임시 = 임시폴더(t, 'lock-recheck');
  const 뿌리 = path.join(임시, 'projects');
  const 진행경로 = path.join(임시, 'state', '진행.json');
  const s = 기록짓기('3d3d3d3d-0000-0000-0000-000000000000', Date.now() - 3 * 3600000);
  s.글(0, '안내입니다.');
  s.사람(1, '처음 말 가');
  const 경로 = s.쓰기(뿌리);
  const 옵션 = 기본옵션(뿌리, 진행경로);
  const 목록 = 회고.뽑기({ ...옵션, 세션들: ['3d3d3d3d'], 출력: path.join(임시, 'out') }).목록경로;
  assert.equal(회고.마침({ ...옵션, 목록 }).바꿈.length, 1, '미리 볼 때는 그대로다');

  // 마침이 잠금을 만들려는 순간 기록이 같은 길이의 다른 말로 바뀐다.
  const 원open = fs.openSync;
  let 바꿈 = false;
  fs.openSync = function 열기(p, flag, ...나머지) {
    if (!바꿈 && flag === 'wx' && String(p).endsWith('.lock')) {
      바꿈 = true;
      fs.writeFileSync(경로, fs.readFileSync(경로, 'utf8').replace('처음 말 가', '새로 말 나'));
    }
    return 원open.call(this, p, flag, ...나머지);
  };
  let r;
  try { r = 회고.마침({ ...옵션, 목록, 실행: true }); } finally { fs.openSync = 원open; }
  assert.ok(바꿈);
  assert.equal(r.바꿈.length, 0);
  assert.match(r.건너뜀[0].까닭, /발췌한 범위의 내용이 바뀜/);
  assert.ok(!(fs.existsSync(진행경로) && JSON.parse(fs.readFileSync(진행경로, 'utf8')).파일[경로]), '바뀐 기록을 적지 않는다');
  assert.ok(!fs.existsSync(`${진행경로}.lock`));
  assert.equal(회고.대기(옵션).세션[0].사람말수, 1, '바뀐 말은 대기에 남는다');
});

test('같은 세션 id의 기록이 둘이면 --세션 id로는 적지 않고 멈추며, 경로로 고른 기록 하나만 적는다', (t) => {
  const 임시 = 임시폴더(t, 'same-id');
  const 뿌리 = path.join(임시, 'projects');
  const 진행경로 = path.join(임시, 'state', '진행.json');
  const 경로 = [];
  for (const [폴더, 말] of [[접두, '첫 기록의 말'], [`${접두}--claude-worktrees-other`, '둘째 기록의 말']]) {
    const s = 기록짓기('4d4d4d4d-0000-0000-0000-000000000000', Date.now() - 3 * 3600000);
    s.글(0, '안내입니다.');
    s.사람(1, 말);
    경로.push(s.쓰기(뿌리, 폴더));
  }
  const 옵션 = 기본옵션(뿌리, 진행경로);
  const 뽑음 = 회고.뽑기({ ...옵션, 세션들: ['4d4d4d4d'], 출력: path.join(임시, 'out') });
  assert.equal(뽑음.세션.length, 2);

  assert.throws(() => 회고.마침({ ...옵션, 목록: 뽑음.목록경로, 목록세션: ['4d4d4d4d'], 실행: true }), (e) => {
    assert.match(e.message, /경로로 하나씩 준다/);
    for (const p of 경로) assert.ok(e.message.includes(p), `맞은 경로 ${p}를 보인다`);
    return true;
  });
  assert.ok(!fs.existsSync(진행경로), '멈추면 아무 기록도 적지 않는다');
  const cli = 가짜환경(뿌리, 진행경로)('마침', '--목록', 뽑음.목록경로, '--세션', '4d4d4d4d', '--실행');
  assert.equal(cli.status, 2, cli.stderr);
  assert.ok(cli.stderr.includes(경로[0]) && cli.stderr.includes(경로[1]));

  const r = 회고.마침({ ...옵션, 목록: 뽑음.목록경로, 목록세션: [경로[0]], 실행: true });
  assert.deepEqual(r.바꿈.map((x) => x.기록), [경로[0]]);
  const 진행 = JSON.parse(fs.readFileSync(진행경로, 'utf8'));
  assert.ok(진행.파일[경로[0]]);
  assert.ok(!진행.파일[경로[1]], '고르지 않은 기록은 적지 않는다');
});

test('두 줄에 걸친 인용 비밀번호도 「그 뒤 한 일」에 남지 않는다(줄을 고르고, 가리고, 줄인다)', (t) => {
  const 임시 = 임시폴더(t, 'mask-lines');
  const 뿌리 = path.join(임시, 'projects');
  const 진행경로 = path.join(임시, 'state', '진행.json');
  const 첫 = 'Kp4first';
  const 둘 = 'Qx9second';
  const s = 기록짓기('5f5f5f5f-0000-0000-0000-000000000000', Date.now() - 3 * 3600000);
  s.사람(0, '설정 파일에서 찾아줘');
  s.부름(1, 'g1', 'Grep', { pattern: `password = "${첫}\n${둘}"`, path: 'C:\\fake\\SYNK-appsscript\\docs', glob: `*.md\n*.txt` });
  s.부름(2, 'w1', 'WebSearch', { query: `token: '${첫}\n\n${둘}' 오류` });
  s.부름(3, 'b1', 'Bash', { command: `curl -d "password=${첫}\n${둘}" https://x.example.com` });
  s.쓰기(뿌리);
  const r = 회고.뽑기({ ...기본옵션(뿌리, 진행경로), 세션들: ['5f5f5f5f'], 출력: path.join(임시, 'out') });
  const 글 = fs.readFileSync(path.join(임시, 'out', r.세션[0].발췌[0].이름), 'utf8');
  const 한일 = 글.split('\n').filter((l) => l.startsWith('- '));
  assert.ok(!글.includes(첫), '인용 값의 첫 줄이 남음');
  assert.ok(!글.includes(둘), '인용 값의 둘째 줄이 남음');
  assert.ok(한일.some((l) => /^- Grep "password = \[지움\]" docs \(\*\.md \*\.txt\)$/.test(l)), 한일.join('\n'));
  assert.ok(한일.some((l) => /^- WebSearch token: \[지움\] 오류$/.test(l)), 한일.join('\n'));
  assert.ok(!글.includes('[지움]]'));
});

test('-o가 저장소 안의 정션을 거쳐 바깥 폴더를 가리켜도 거절한다(적힌 경로와 실제 경로를 둘 다 본다)', (t) => {
  const 임시 = 임시폴더(t, 'o-inner-junction');
  const 뿌리 = path.join(임시, 'projects');
  const 진행경로 = path.join(임시, 'state', '진행.json');
  영상세션('3f3f3f3f-0000-0000-0000-000000000000', Date.now() - 3 * 3600000).쓰기(뿌리);
  const 깃 = path.join(임시, 'other-repo');
  fs.mkdirSync(path.join(깃, '.git'), { recursive: true });
  const 바깥 = path.join(임시, 'outside');
  fs.mkdirSync(바깥);
  try {
    fs.symlinkSync(바깥, path.join(깃, 'link'), 'junction');
  } catch (e) {
    t.skip(`정션을 만들 수 없음: ${e.code}`);
    return;
  }
  t.after(() => { try { fs.rmdirSync(path.join(깃, 'link')); } catch { /* 임시 폴더와 함께 지운다 */ } });
  const 옵션 = { ...기본옵션(뿌리, 진행경로), 세션들: ['3f3f3f3f'] };
  assert.throws(() => 회고.뽑기({ ...옵션, 출력: path.join(깃, 'link', 'out') }), /git 작업 폴더/);
  assert.throws(() => 회고.뽑기({ ...옵션, 출력: path.join(깃, 'link') }), /git 작업 폴더/);
  assert.deepEqual(fs.readdirSync(바깥), [], '정션이 가리키는 바깥 폴더에도 쓰지 않는다');
  assert.equal(회고.git안인가(path.join(깃, 'link', 'a')), 깃);
  // 같은 바깥 폴더를 정션 없이 바로 주면 받는다.
  const 됨 = 회고.뽑기({ ...옵션, 출력: path.join(바깥, 'plain') });
  assert.ok(fs.existsSync(path.join(됨.출력, '3f3f3f3f.md')));
});

test('잠금 파일을 만든 뒤 쓰기가 실패하면 그 잠금을 지우고 원래 오류를 낸다', (t) => {
  const 임시 = 임시폴더(t, 'lock-write-fail');
  const 뿌리 = path.join(임시, 'projects');
  const 진행경로 = path.join(임시, 'state', '진행.json');
  const s = 기록짓기('7f7f7f7f-0000-0000-0000-000000000000', Date.now() - 3 * 3600000);
  s.글(0, '안내입니다.');
  s.사람(1, '말');
  const 경로 = s.쓰기(뿌리);
  const 옵션 = 기본옵션(뿌리, 진행경로);
  const 목록 = 회고.뽑기({ ...옵션, 세션들: ['7f7f7f7f'], 출력: path.join(임시, 'out') }).목록경로;
  const 원write = fs.writeSync;
  let 넣음 = false;
  fs.writeSync = function 쓰기(fd, 글, ...나머지) {
    if (!넣음 && typeof 글 === 'string' && 글.startsWith('{"pid"')) {
      넣음 = true;
      const e = Error('ENOSPC: no space left on device, write');
      e.code = 'ENOSPC';
      throw e;
    }
    return 원write.call(this, fd, 글, ...나머지);
  };
  try {
    assert.throws(() => 회고.마침({ ...옵션, 목록, 실행: true }), (e) => e.code === 'ENOSPC');
  } finally { fs.writeSync = 원write; }
  assert.ok(넣음);
  assert.ok(!fs.existsSync(`${진행경로}.lock`), '빈 잠금이 남지 않는다');
  assert.ok(!fs.existsSync(진행경로));
  const 다시 = 회고.마침({ ...옵션, 목록, 실행: true, 잠금기다림ms: 200 });
  assert.equal(다시.바꿈.length, 1, '다시 하면 잠금을 얻어 적는다');
  assert.equal(JSON.parse(fs.readFileSync(진행경로, 'utf8')).파일[경로].bytes, fs.statSync(경로).size);
});

test('캐시로 이어 훑어도 앞에서 본 식별자를 이어 받아, 전체를 훑을 때와 같은 수를 낸다', (t) => {
  const 임시 = 임시폴더(t, 'cache-ids');
  const 뿌리 = path.join(임시, 'projects');
  const 진행경로 = path.join(임시, 'state', '진행.json');
  const 세션들 = ['6f6f6f61-0000-0000-0000-000000000000', '6f6f6f62-0000-0000-0000-000000000000'];
  const 경로 = 세션들.map((id) => {
    const s = 기록짓기(id, Date.now() - 3 * 3600000);
    s.글(0, '안내입니다.');
    s.사람(1, '첫 말');
    s.대기열(2, '일하는 중에 한 말', { 원uuid: `send-${id.slice(7, 8)}` });
    s.글(3, '알겠습니다.');
    return s.쓰기(뿌리);
  });
  const 옵션 = 기본옵션(뿌리, 진행경로, { 일꾼: 0 });
  const 셈 = (r) => r.세션.map((x) => x.사람말수);
  assert.deepEqual(셈(회고.대기(옵션)), [2, 2]);

  // 같은 입력이 사용자 줄로도 적혀 덧붙는다(첨부의 source_uuid = 사용자 줄의 uuid).
  const 덧붙이기 = (i, 몇시간전) => {
    const 덧 = 기록짓기(세션들[i], Date.now() - 몇시간전 * 3600000);
    덧.사람(0, '일하는 중에 한 말', { 기타: { uuid: `send-${세션들[i].slice(7, 8)}` } });
    덧.글(1, '반영했습니다.');
    fs.appendFileSync(경로[i], 덧.글모음());
  };
  덧붙이기(0, 2.9);
  const 이어 = 회고.대기(옵션);
  assert.equal(이어.훑은파일, 1, '덧붙은 기록만 이어 훑었다');
  assert.ok(이어.읽은바이트 < fs.statSync(경로[0]).size, '덧붙은 바이트만 읽었다');
  assert.deepEqual(셈(이어), [2, 2]);
  const 전체 = 회고.대기({ ...옵션, 캐시쓰기: false, 진행경로: path.join(임시, 'state2', '진행.json') });
  assert.deepEqual(셈(전체), [2, 2]);
  const 뽑음 = 회고.뽑기({ ...옵션, 세션들: ['6f6f6f61'], 출력: path.join(임시, 'out') });
  assert.equal(뽑음.세션[0].사람말수, 2);

  // 일꾼 스레드 둘이 나눠 이어 훑어도 같다.
  덧붙이기(1, 2.8);
  const 덧 = 기록짓기(세션들[0], Date.now() - 2.8 * 3600000);
  덧.사람(0, '셋째 말');
  fs.appendFileSync(경로[0], 덧.글모음());
  const 일꾼 = 회고.대기({ ...옵션, 일꾼: 2, 일꾼문턱: 0 });
  assert.equal(일꾼.훑기.일꾼결과, 2);
  assert.deepEqual(셈(일꾼).sort(), [2, 3]);
  assert.deepEqual(셈(회고.대기({ ...옵션, 캐시쓰기: false, 진행경로: path.join(임시, 'state3', '진행.json') })).sort(), [2, 3]);
});
