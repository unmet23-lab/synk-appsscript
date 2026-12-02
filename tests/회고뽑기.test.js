'use strict';
// 회고 발췌 도구(tools/회고뽑기.js) 시험.
// 이 PC의 실제 세션 기록(~/.claude/projects)과 진행 기록(%LOCALAPPDATA%\synk\회고)을 읽지 않는다.
// 가짜 기록 뿌리와 진행 기록 경로를 옵션(기록뿌리 · 폴더규칙 · 진행경로)이나 환경 변수(SYNK_RETRO_PROJECTS · SYNK_RETRO_STATE)로 준다.
const { test } = require('node:test');
const assert = require('node:assert/strict');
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
    대기열(분, 글, { 종류 = 'human', 모드 = 'prompt' } = {}) {
      줄들.push(JSON.stringify({
        parentUuid: `p${n}`, isSidechain: false,
        attachment: { type: 'queued_command', prompt: 글, commandMode: 모드, ...(종류 ? { origin: { kind: 종류 } } : {}), ...(종류 === 'human' ? { humanTurn: true } : {}), source_uuid: 's', delivery_id: 'd', timestamp: 시각(분) },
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

  const 목록 = JSON.parse(fs.readFileSync(path.join(임시, 'out', '목록.json'), 'utf8'));
  assert.equal(목록.세션[0].세션, 'aaaaaaaa-1111-2222-3333-444444444444');
  assert.equal(목록.세션[0].끝바이트, fs.statSync(목록.세션[0].기록).size);
  assert.equal(목록.세션[0].사람말수, 2);
  assert.equal(목록.세션[0].갈래, '영상');
  assert.ok(!fs.existsSync(진행경로), '뽑기는 진행 기록을 쓰지 않는다');
});

test('일하는 중에 친 말(대기열 첨부)도 사람 말로 세고, 같은 첨부 꼴의 알림 · 하위 에이전트 보고는 빼며, 두 번 적힌 같은 말은 한 번만 센다', (t) => {
  const 임시 = 임시폴더(t, 'queued');
  const 뿌리 = path.join(임시, 'projects');
  const 진행경로 = path.join(임시, 'state', '진행.json');
  const s = 기록짓기('acacacac-0000-0000-0000-000000000000', Date.now() - 3 * 3600000);
  s.글(0, '작업을 시작합니다.');
  s.사람(1, '영상 만들어줘');
  s.부름(2, 'b1', 'Bash', { command: 'python -X utf8 tools/시드림그림.py C1' });
  s.결과(2, 'b1', 'ok');
  s.대기열(3, '그리고 자막은 빼줘');
  s.사람(3.2, '그리고 자막은 빼줘');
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
  const 목록경로 = path.join(출력, '목록.json');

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
