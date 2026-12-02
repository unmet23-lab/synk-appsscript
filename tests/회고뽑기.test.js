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
    // 원: origin 칸을 통째로 줄 때(열쇠가 더 붙은 꼴 · 처음 보는 꼴).
    대기열(분, 글, { 종류 = 'human', 모드 = 'prompt', 원uuid = 's', 원 } = {}) {
      const origin = 원 !== undefined ? { origin: 원 } : (종류 ? { origin: { kind: 종류 } } : {});
      줄들.push(JSON.stringify({
        parentUuid: `p${n}`, isSidechain: false,
        attachment: { type: 'queued_command', prompt: 글, commandMode: 모드, ...origin, ...(종류 === 'human' ? { humanTurn: true } : {}), source_uuid: 원uuid, delivery_id: 'd', timestamp: 시각(분) },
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
  assert.equal(목록.판, 4);
  assert.deepEqual([목록.세션[0].꼴모름줄수, 목록.세션[0].꼴모름못실은줄수, 목록.세션[0].꼴모름머리만줄수], [0, 0, 0]);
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

// ── GPT 셋째 검수(origin-roles-20261202-c)가 짚은 것 ──────────────────────────

test('목록의 범위sha256이 비었거나 64자리 소문자 16진수가 아니면 미리 보기와 실행이 같은 항목을 건너뛰고 진행 기록을 바꾸지 않는다', (t) => {
  const 임시 = 임시폴더(t, 'bad-hash');
  const 뿌리 = path.join(임시, 'projects');
  const 진행경로 = path.join(임시, 'state', '진행.json');
  const 아이디 = ['9a9a9a91', '9a9a9a92', '9a9a9a93', '9a9a9a94', '9a9a9a95'];
  const 경로 = {};
  for (const a of 아이디) {
    const s = 기록짓기(`${a}-0000-0000-0000-000000000000`, Date.now() - 3 * 3600000);
    s.글(0, '안내입니다.');
    s.사람(1, '처음 말 가');
    s.글(2, '고쳤습니다.');
    경로[a] = s.쓰기(뿌리);
  }
  const 옵션 = 기본옵션(뿌리, 진행경로);
  // 완결 줄이 하나도 없는 빈 범위도 뽑기는 64자리 지문(빈 바이트의 sha256)을 적는다.
  const 빈 = 기록짓기('9a9a9a96-0000-0000-0000-000000000000', Date.now() - 3 * 3600000);
  빈.사람(1, '쓰는 중인 끝 줄');
  빈.쓰기(뿌리, 접두, { 끝줄바꿈: false });
  const 빈항목 = JSON.parse(fs.readFileSync(회고.뽑기({ ...옵션, 세션들: ['9a9a9a96'], 출력: path.join(임시, 'out-empty') }).목록경로, 'utf8')).세션[0];
  assert.deepEqual([빈항목.시작바이트, 빈항목.끝바이트, 빈항목.범위sha256], [0, 0, crypto.createHash('sha256').digest('hex')]);
  const 뽑음 = 회고.뽑기({ ...옵션, 세션들: 아이디, 출력: path.join(임시, 'out') });
  const 목록 = JSON.parse(fs.readFileSync(뽑음.목록경로, 'utf8'));
  assert.equal(목록.세션.length, 5);
  for (const x of 목록.세션) assert.match(x.범위sha256, /^[0-9a-f]{64}$/, '뽑기는 늘 제대로 된 지문을 적는다');
  const 틀린지문 = { '9a9a9a91': '', '9a9a9a92': 'abc', '9a9a9a93': null, '9a9a9a94': 'A'.repeat(64) };
  for (const x of 목록.세션) {
    const k = x.세션.slice(0, 8);
    if (k in 틀린지문) x.범위sha256 = 틀린지문[k];
  }
  const 틀린목록 = path.join(임시, 'out', '틀린-목록.json');
  // 지문이 글이 아닌 항목(null)이 있어도 목록 전체를 옛 꼴로 거절하지 않는다(옛 꼴은 판으로만 가른다, GB3).
  // 빈 글 · 짧은 글 · null · 대문자 지문인 항목만 건너뛴다(다른 줄 모양 검사처럼 항목별로).
  fs.writeFileSync(틀린목록, JSON.stringify(목록));
  // 기록은 같은 크기 · 같은 줄 끝 자리를 지닌 새 내용으로 바뀐다(GA1 재현: 지문 대조를 건너뛰면 새 말까지 읽은 것으로 적힌다).
  for (const a of 아이디) {
    const 원 = fs.readFileSync(경로[a]);
    fs.writeFileSync(경로[a], 원.toString('utf8').replace('처음 말 가', '새로 말 나'));
    assert.equal(fs.statSync(경로[a]).size, 원.length);
  }
  const 지문까닭 = /^발췌 범위 지문\(범위sha256\)이 64자리 소문자 16진수가 아님/;
  const 미리 = 회고.마침({ ...옵션, 목록: 틀린목록 });
  const 실행 = 회고.마침({ ...옵션, 목록: 틀린목록, 실행: true });
  const 건너뜀표 = (r) => r.건너뜀.map((x) => [x.세션.slice(0, 8), x.까닭]).sort();
  assert.deepEqual(건너뜀표(미리), 건너뜀표(실행), '미리 보기와 실행이 같은 항목을 같은 까닭으로 건너뛴다');
  assert.deepEqual(건너뜀표(실행).filter((x) => 지문까닭.test(x[1])).map((x) => x[0]), ['9a9a9a91', '9a9a9a92', '9a9a9a93', '9a9a9a94']);
  // 제대로 된 지문을 지닌 항목은 바뀐 내용을 알아보고 건너뛴다.
  assert.deepEqual(건너뜀표(실행).find((x) => x[0] === '9a9a9a95'), ['9a9a9a95', '발췌한 범위의 내용이 바뀜(다시 뽑는다)']);
  assert.deepEqual([미리.바꿈.length, 실행.바꿈.length], [0, 0]);
  assert.ok(!fs.existsSync(진행경로), '진행 기록을 쓰지 않는다');
  // CLI(마침 --목록 … --실행)도 같다.
  const cli = 가짜환경(뿌리, 진행경로)('마침', '--목록', 틀린목록, '--실행');
  assert.equal(cli.status, 0, cli.stderr);
  assert.match(cli.stdout, /적음 · 기록 0개 · 건너뜀 5개/);
  assert.match(cli.stdout, /건너뜀 9a9a9a91-[^:]*: 발췌 범위 지문\(범위sha256\)이 64자리/);
  assert.ok(!fs.existsSync(진행경로));
  assert.equal(회고.대기(옵션).세션.filter((x) => x.사람말수 === 1).length, 5, '모든 세션의 말이 대기에 남는다');
});

test('마침이 기록을 연 뒤 읽다 오류가 나면 그 기록만 건너뛰고 나머지는 적으며, 연 파일은 모두 닫는다', (t) => {
  const 임시 = 임시폴더(t, 'read-error');
  const 뿌리 = path.join(임시, 'projects');
  const 진행경로 = path.join(임시, 'state', '진행.json');
  for (const k of ['1', '2']) {
    const s = 기록짓기(`7e7e7e7${k}-0000-0000-0000-000000000000`, Date.now() - 3 * 3600000);
    s.글(0, '안내입니다.');
    s.사람(1, `${k}번 세션의 말`);
    s.쓰기(뿌리);
  }
  const 옵션 = 기본옵션(뿌리, 진행경로);
  const 목록 = 회고.뽑기({ ...옵션, 세션들: ['7e7e7e71', '7e7e7e72'], 출력: path.join(임시, 'out') }).목록경로;
  const [첫, 둘] = JSON.parse(fs.readFileSync(목록, 'utf8')).세션;
  const 같은경로 = (가, 나) => path.resolve(String(가)).toLowerCase() === path.resolve(String(나)).toLowerCase();

  // fs를 감싸 기록 fd를 따라가고, 고른 때(잠금 밖 · 잠금 안)에 첫 기록의 fstatSync만 EIO로 실패시킨다.
  const 원 = { openSync: fs.openSync, fstatSync: fs.fstatSync, closeSync: fs.closeSync };
  const 감싸기 = ({ 잠금안에서만 }) => {
    const 열린 = new Map();
    const 닫힌 = new Set();
    let 잠금안 = false;
    let 터뜨림 = 0;
    fs.openSync = function 열기(p, flag, ...나머지) {
      const fd = 원.openSync.call(this, p, flag, ...나머지);
      if (flag === 'wx' && String(p).endsWith('.lock')) 잠금안 = true;
      else if (같은경로(p, 첫.기록) || 같은경로(p, 둘.기록)) 열린.set(fd, String(p));
      return fd;
    };
    fs.fstatSync = function 상태(fd, ...나머지) {
      if (열린.has(fd) && 같은경로(열린.get(fd), 첫.기록) && (!잠금안에서만 || 잠금안) && !터뜨림) {
        터뜨림 += 1;
        const e = Error('EIO: i/o error, fstat');
        e.code = 'EIO';
        throw e;
      }
      return 원.fstatSync.call(this, fd, ...나머지);
    };
    fs.closeSync = function 닫기(fd, ...나머지) {
      if (열린.has(fd)) 닫힌.add(fd);
      return 원.closeSync.call(this, fd, ...나머지);
    };
    return { 열린, 닫힌, 터진: () => 터뜨림 };
  };
  const 풀기 = () => Object.assign(fs, 원);

  // 미리 보기(잠금 밖): 첫 기록만 건너뛰고 둘째는 넘길 것으로 보인다.
  let 본 = 감싸기({ 잠금안에서만: false });
  let 미리;
  try { 미리 = 회고.마침({ ...옵션, 목록 }); } finally { 풀기(); }
  assert.equal(본.터진(), 1);
  assert.deepEqual(미리.바꿈.map((x) => x.세션), [둘.세션]);
  assert.deepEqual(미리.건너뜀.map((x) => [x.세션, x.까닭]), [[첫.세션, '기록을 읽지 못함(EIO)']]);
  assert.deepEqual([...본.열린.keys()].filter((fd) => !본.닫힌.has(fd)), [], '미리 보기가 연 기록을 모두 닫는다');

  // 실행: 잠금 밖에서는 둘 다 정상이고, 잠금 안에서 첫 기록을 연 직후 fstat이 실패한다(GA2 재현).
  본 = 감싸기({ 잠금안에서만: true });
  let r;
  try { r = 회고.마침({ ...옵션, 목록, 실행: true }); } finally { 풀기(); }
  assert.equal(본.터진(), 1, '잠금 안에서 첫 기록의 읽기 오류가 났다');
  assert.deepEqual(r.바꿈.map((x) => x.세션), [둘.세션], '둘째 기록은 적힌다');
  assert.deepEqual(r.건너뜀.map((x) => [x.세션, x.까닭]), [[첫.세션, '기록을 읽지 못함(EIO)']]);
  assert.deepEqual([...본.열린.keys()].filter((fd) => !본.닫힌.has(fd)), [], '잠금 안에서 연 기록도 모두 닫는다');
  const 진행 = JSON.parse(fs.readFileSync(진행경로, 'utf8'));
  assert.equal(진행.파일[둘.기록].bytes, 둘.끝바이트);
  assert.ok(!진행.파일[첫.기록], '읽지 못한 기록은 적지 않는다');
  assert.ok(!fs.existsSync(`${진행경로}.lock`), '잠금을 푼다');
  // 오류가 걷히면 남은 기록을 마저 적는다.
  assert.deepEqual(회고.마침({ ...옵션, 목록, 실행: true }).바꿈.map((x) => x.세션), [첫.세션]);
});

// ── 역할 줄 설계 검토(역할줄_설계검토_20261202)가 짚은 것 ─────────────────────────

test('origin 칸이 알던 꼴이 아닌 사용자 줄이 있는 세션은 무인으로 세지 않고 마침 --무인이 적지 않으며, 지금 꼴의 무인 세션은 그대로 무인이다', (t) => {
  const 임시 = 임시폴더(t, 'origin-shape');
  const 뿌리 = path.join(임시, 'projects');
  const 진행경로 = path.join(임시, 'state', '진행.json');
  const 폴더 = 프로젝트폴더이름(저장소);
  const 시작 = Date.now() - 8 * 3600000;
  // 예약 회차처럼 사람 말이 없는 바탕. 12-02 실측의 사람 아닌 꼴(열쇠가 더 붙은 작업 알림 · 다른 세션 글, origin 없는 알림)을 모두 담는다.
  const 바탕 = (끝자리) => {
    const s = 기록짓기(`0a0a0a0${끝자리}-0000-0000-0000-000000000000`, 시작);
    s.사람(0, '<scheduled-task name="x">자동 회차</scheduled-task>', { 종류: 'task-notification', 기타: { origin: { kind: 'task-notification', subkind: 'scheduled-trigger', fireReason: 'scheduled' } } });
    s.사람(0.5, '<task-notification>배경 작업 끝</task-notification>', { 종류: 'task-notification', 기타: { origin: { kind: 'task-notification', producer: 'session-task', runId: '0mx4abc-1234' } } });
    s.사람(0.6, '하위 에이전트 보고', { 종류: 'peer', 메타: true, 기타: { origin: { kind: 'peer', from: 'a1', name: 'general-purpose', body: '보고', handback: true, handbackReportText: '보고' } } });
    s.대기열(0.7, '<task-notification>끝</task-notification>', { 모드: 'task-notification', 원: { kind: 'task-notification', producer: 'session-task' } });
    s.대기열(0.8, '<agent-message>보고</agent-message>', { 원: { kind: 'peer', from: 'a2', senderTaskId: 'a2', name: 'web-fetch', body: '보고', handback: true } });
    s.원없음(0.9, '<system-reminder>알림</system-reminder>', { promptSource: 'sdk', turnOrigin: 'host_synthetic' });
    s.부름(1, 'b1', 'Bash', { command: 'node tools/예약큐.js' });
    s.결과(1, 'b1', 'ok');
    s.글(2, '끝났습니다.');
    return s;
  };
  const 경로 = {};
  경로['1'] = 바탕('1').쓰기(뿌리, 폴더);
  const 차례 = 바탕('2');
  차례.사람(3, '열쇠 차례가 바뀐 말', { 기타: { origin: { source: 'app', kind: 'human' } } });
  경로['2'] = 차례.쓰기(뿌리, 폴더);
  const 더함 = 바탕('3');
  더함.사람(3, '열쇠가 하나 더 붙은 말', { 기타: { origin: { kind: 'human', source: 'app' } } });
  경로['3'] = 더함.쓰기(뿌리, 폴더);
  const 새종류 = 바탕('4');
  새종류.사람(3, '처음 보는 종류의 말', { 종류: 'voice' });
  경로['4'] = 새종류.쓰기(뿌리, 폴더);
  const 첨부 = 바탕('5');
  첨부.대기열(3, '일하는 중에 처음 보는 꼴로 친 말', { 원: { kind: 'dictation' } });
  경로['5'] = 첨부.쓰기(뿌리, 폴더);
  경로['6'] = 영상세션('0a0a0a06-0000-0000-0000-000000000000', 시작).쓰기(뿌리, 폴더);
  for (const p of Object.values(경로)) fs.utimesSync(p, new Date(Date.now() - 7 * 3600000), new Date(Date.now() - 7 * 3600000));
  const 옵션 = { 기록뿌리: 뿌리, 폴더규칙: { 접두: [폴더], 꼴: [] }, 진행경로, 일꾼: 0 };
  const 셈 = (r) => Object.fromEntries(r.세션.map((x) => [x.세션.slice(0, 8), [x.사람말수, x.꼴모름수, x.무인]]));
  const 기대 = {
    '0a0a0a01': [0, 0, true],
    '0a0a0a02': [1, 1, false], // kind가 human이면 꼴을 몰라도 사람 말로 세고, 꼴 모름으로도 센다
    '0a0a0a03': [1, 1, false],
    // 처음 보는 kind라도 글이 나오면 kind 검사만 건너뛰고 사람 말로 센다(12-03 GA3). 꼴 모름으로도 센다.
    '0a0a0a04': [1, 1, false],
    '0a0a0a05': [1, 1, false],
    '0a0a0a06': [2, 0, false],
  };
  const r = 회고.대기(옵션);
  assert.deepEqual(셈(r), 기대);
  assert.deepEqual([r.합계.대기, r.합계.사람있음, r.합계.무인, r.합계.꼴모름, r.합계.사람말], [6, 5, 1, 4, 6]);
  // 캐시로 다시 세도, 일꾼 스레드로 나눠 세도 같다.
  assert.deepEqual(셈(회고.대기(옵션)), 기대);
  assert.deepEqual(셈(회고.대기({ ...옵션, 캐시쓰기: false, 진행경로: path.join(임시, 'state2', '진행.json'), 일꾼: 2, 일꾼문턱: 0 })), 기대);

  // CLI 대기는 꼴 모름의 수와 세션을 보이고 말 내용은 찍지 않는다.
  const 돌림 = 가짜환경(뿌리, 진행경로);
  const 글 = 돌림('대기');
  assert.equal(글.status, 0, 글.stderr);
  assert.match(글.stdout, /합계: 대기 6개 · 사람 말 있음 5개\(영상 1개, 말 6개\) · 무인 1개 · 꼴 모름 4개 4줄\(origin 꼴을 모르는 사람 말 4\) · 안 읽은/);
  for (const k of ['0a0a0a02', '0a0a0a04', '0a0a0a05']) {
    assert.match(글.stdout, new RegExp(`${k}-[^\\n]*사람 말 {3}1[^\\n]*꼴 모름 1줄\\(origin 꼴을 모르는 사람 말 1\\)`), k);
  }
  assert.ok(!/처음 보는 종류의 말|열쇠 차례가 바뀐 말|처음 보는 꼴로 친 말/.test(글.stdout), '대기 출력에 말 내용이 찍힘');
  const 제이슨 = JSON.parse(돌림('대기', '--json').stdout);
  assert.equal(제이슨.합계.꼴모름, 4);
  assert.equal(제이슨.세션.find((x) => x.세션.startsWith('0a0a0a04')).꼴모름수, 1);

  // 마침 --무인은 미리 보기와 실행 모두 알던 꼴의 무인 세션만 넘긴다. 꼴 모름 세션은 모두 사람 말이 있어 무인이 아니다
  // (사람 말 0개인 꼴 모름 세션의 건너뜀 까닭은 아래 GA3 시험과 「무인은 모든 줄을 알아본 세션뿐이다」 시험이 본다).
  for (const k of ['0a0a0a02', '0a0a0a04', '0a0a0a05']) assert.deepEqual(r.세션.find((x) => x.세션.startsWith(k)).꼴모름갈래, { 'origin 꼴을 모르는 사람 말': 1 }, k);
  const 미리 = 회고.마침({ ...옵션, 무인: true });
  assert.deepEqual(미리.바꿈.map((x) => x.세션.slice(0, 8)), ['0a0a0a01']);
  assert.deepEqual(미리.건너뜀, []);
  assert.ok(!fs.existsSync(진행경로));
  const cli = 돌림('마침', '--무인', '--실행');
  assert.equal(cli.status, 0, cli.stderr);
  assert.match(cli.stdout, /적음 · 기록 1개\n/);
  assert.deepEqual(Object.keys(JSON.parse(fs.readFileSync(진행경로, 'utf8')).파일), [경로['1']], '알던 꼴의 무인 세션만 적는다');
  assert.deepEqual(Object.keys(셈(회고.대기(옵션))).sort(), ['0a0a0a02', '0a0a0a03', '0a0a0a04', '0a0a0a05', '0a0a0a06'], '꼴 모름 세션은 대기에 남는다');

  // 뽑기도 같은 판정을 써서, 대기가 사람 말로 센 꼴 모름 줄은 토막으로 싣는다(「꼴 모름 줄」에 다시 싣지 않는다).
  const 뽑음 = 회고.뽑기({ ...옵션, 다음: 10, 출력: path.join(임시, 'out') });
  assert.deepEqual(뽑음.세션.map((x) => [x.세션.slice(0, 8), x.사람말수, x.꼴모름줄수]).sort(),
    [['0a0a0a02', 1, 0], ['0a0a0a03', 1, 0], ['0a0a0a04', 1, 0], ['0a0a0a05', 1, 0], ['0a0a0a06', 2, 0]]);
  const 발췌 = (k) => fs.readFileSync(path.join(임시, 'out', `${k}.md`), 'utf8');
  assert.match(발췌('0a0a0a02'), /> 열쇠 차례가 바뀐 말/);
  assert.match(발췌('0a0a0a03'), /> 열쇠가 하나 더 붙은 말/);
  for (const k of ['0a0a0a02', '0a0a0a04', '0a0a0a05']) assert.ok(!발췌(k).includes('꼴 모름 줄'), `${k}: 사람 말로 센 줄은 꼴 모름 줄에 다시 싣지 않는다`);
  // origin 꼴을 모르는 줄은 kind가 human이어도(모르는 칸이 붙음) 그 꼴과 함께 읽고 판단하라고 적는다(GA7). 처음 보는 kind의 줄도 같다.
  assert.match(발췌('0a0a0a02'), /\*\*사람 말\*\* \(origin 꼴을 모르는 줄, kind human, 모르는 칸 있음\(source\)\. 사람이 치신 말인지 도구가 가르지 못했으니 읽고 판단한다\)\n> 열쇠 차례가 바뀐 말/);
  assert.match(발췌('0a0a0a03'), /\*\*사람 말\*\* \(origin 꼴을 모르는 줄, kind human, 모르는 칸 있음\(source\)\.[^\n]*\n> 열쇠가 하나 더 붙은 말/);
  assert.match(발췌('0a0a0a04'), /\*\*사람 말\*\* \(origin 꼴을 모르는 줄, kind voice\. 사람이 치신 말인지 도구가 가르지 못했으니 읽고 판단한다\)\n> 처음 보는 종류의 말/);
  assert.match(발췌('0a0a0a05'), /\*\*사람 말\*\* \(origin 꼴을 모르는 줄, kind dictation\.[^\n]*\n> 일하는 중에 처음 보는 꼴로 친 말/);
});

test('무인은 모든 줄을 알아본 세션뿐이다: 열쇠 차례를 바꾼 줄 · 띄어 쓴 줄 · 처음 보는 맨 위 type · 알던 머리가 아닌 줄 · 처음 보는 첨부가 있으면 무인으로 세지 않는다', (t) => {
  const 임시 = 임시폴더(t, 'line-shape');
  const 뿌리 = path.join(임시, 'projects');
  const 진행경로 = path.join(임시, 'state', '진행.json');
  const 시작 = Date.now() - 3 * 3600000;
  const 시각 = (분) => new Date(시작 + 분 * 60000).toISOString();
  // 12-03 실측의 줄 꼴을 모두 담은 무인 바탕: 대화 줄 넷, 첨부 서른아홉, 맨 앞이 type인 기록용 줄 스물다섯, 빈 줄과 NUL 줄.
  const 바탕 = (id) => {
    const s = 기록짓기(id, 시작);
    s.사람(0, '<task-notification>끝</task-notification>', { 종류: 'task-notification', 기타: { origin: { kind: 'task-notification', producer: 'session-task', runId: '0mx4-1' } } });
    s.사람(0.1, '하위 에이전트 보고', { 종류: 'peer', 메타: true, 기타: { origin: { kind: 'peer', from: 'a1', name: 'web-fetch', body: '보고', handback: true } } });
    s.사람(0.2, '곁가지 사람 말', { 곁가지: true });
    s.원없음(0.3, '<system-reminder>알림</system-reminder>', { promptSource: 'sdk', turnOrigin: 'host_synthetic' });
    s.부름(1, 'b1', 'Bash', { command: 'node tools/예약큐.js' });
    s.결과(1, 'b1', 'ok');
    s.글(1.5, '짧은 답');
    s.글(1.6, `긴 답 ${'가'.repeat(2000)}`); // 맨 위 type이 앞 1KB 밖에 놓이는 답
    s.줄들.push(JSON.stringify({ parentUuid: 'p', isSidechain: false, type: 'system', subtype: 'informational', content: '알림', timestamp: 시각(2) }));
    for (const 종류 of 회고.알던첨부종류) {
      const 첨부 = 종류 === 'queued_command'
        ? { type: 종류, prompt: '<task-notification>끝</task-notification>', commandMode: 'task-notification', origin: { kind: 'task-notification', producer: 'session-task' } }
        : { type: 종류, content: 종류 === 'hook_additional_context' ? ['문맥 '.repeat(400)] : '값' }; // 하나는 맨 위 type이 1KB 밖
      s.줄들.push(JSON.stringify({ parentUuid: 'p', isSidechain: false, attachment: 첨부, type: 'attachment', uuid: `t-${종류}`, timestamp: 시각(3) }));
    }
    for (const 종류 of 회고.알던머리종류) s.줄들.push(JSON.stringify({ type: 종류, sessionId: id, ...(종류 === 'api-request-blob' ? { blob: 'x'.repeat(5000) } : {}) }));
    s.줄들.push('');
    s.줄들.push('\u0000'.repeat(300));
    // 띄어 쓴 답 줄과 기록용 줄도 풀어 보면 알던 줄이다.
    s.줄들.push(`{"parentUuid": "p", "isSidechain": false, "message": {"role": "assistant", "content": [{"type": "text", "text": "띄어 쓴 답"}]}, "type": "assistant", "timestamp": "${시각(4)}"}`);
    s.글(5, '끝났습니다.');
    return s;
  };
  const 경로 = {};
  const 덧줄 = {
    // 맨 위 열쇠 차례를 바꾼 사람 줄({"parentUuid"로 시작하지 않음)
    2: `{"type":"user","parentUuid":"p","isSidechain":false,"message":{"role":"user","content":"열쇠 차례를 바꾼 줄의 말"},"timestamp":"${시각(6)}","origin":{"kind":"human"}}`,
    // "type": "user"처럼 띄어 쓴 사람 줄("origin": 도 띄어 씀)
    3: `{"parentUuid": "p", "isSidechain": false, "promptId": "q", "type": "user", "message": {"role": "user", "content": "띄어 쓴 줄의 말"}, "timestamp": "${시각(6)}", "origin": {"kind": "human"}}`,
    // 처음 보는 맨 위 type
    4: `{"parentUuid":"p","isSidechain":false,"promptId":"q","type":"user-voice","message":{"role":"user","content":"처음 보는 type의 말"},"timestamp":"${시각(6)}","origin":{"kind":"human"}}`,
    // 알던 머리가 아닌 줄, JSON이 아닌 줄
    5: [`{"type":"voice-note","sessionId":"x","text":"알던 머리가 아닌 줄의 말"}`, '이 줄은 JSON이 아니다'],
    // 처음 보는 첨부
    6: `{"parentUuid":"p","isSidechain":false,"attachment":{"type":"voice_input","prompt":"처음 보는 첨부의 말"},"type":"attachment","timestamp":"${시각(6)}"}`,
  };
  for (const k of ['1', '2', '3', '4', '5', '6']) {
    const s = 바탕(`0b0b0b0${k}-0000-0000-0000-000000000000`);
    for (const 줄 of [].concat(덧줄[k] || [])) s.줄들.push(줄);
    경로[k] = s.쓰기(뿌리);
  }
  const 옵션 = 기본옵션(뿌리, 진행경로, { 일꾼: 0 });
  const 셈 = (r) => Object.fromEntries(r.세션.map((x) => [x.세션.slice(0, 8), [x.사람말수, x.꼴모름수, x.무인]]));
  const 기대 = {
    '0b0b0b01': [0, 0, true], // 실측된 줄 꼴만 있으면 그대로 무인
    '0b0b0b02': [1, 0, false], // 열쇠 차례를 바꾼 사람 줄은 풀어서 사람 말로 센다
    '0b0b0b03': [1, 0, false], // 띄어 쓴 사람 줄도 풀어서 사람 말로 센다
    '0b0b0b04': [0, 1, false],
    '0b0b0b05': [0, 2, false],
    '0b0b0b06': [0, 1, false],
  };
  const r = 회고.대기(옵션);
  assert.deepEqual(셈(r), 기대);
  assert.deepEqual(셈(회고.대기({ ...옵션, 캐시쓰기: false, 진행경로: path.join(임시, 'state2', '진행.json'), 일꾼: 2, 일꾼문턱: 0 })), 기대);
  // 머리로 가른 알던 줄과 풀어서 가른 갈래가 같다(빠른 판정이 거짓으로 알던 줄을 만들지 않는다).
  // 끝 갈래(맨 위 type이 머리 밖인 답 · 첨부)는 줄 끝 확인을 거쳐 풀지 않고 답 · 알던 첨부가 된다.
  const 끝셈 = {};
  const 끝판정 = { 끝답: [{ 종류: '답' }, '답', 'assistant'], 끝첨부: [{ 종류: '건넘' }, '', 'attachment'] };
  for (const 줄 of fs.readFileSync(경로['1'], 'utf8').split('\n').filter((l) => l.startsWith('{'))) {
    const b = Buffer.from(줄);
    let 머리갈래 = 회고.줄갈래(b.subarray(0, 1024));
    if (머리갈래 === '모름') continue;
    if (끝판정[머리갈래]) {
      끝셈[머리갈래] = (끝셈[머리갈래] || 0) + 1;
      const [판, 갈래, 기대] = 끝판정[머리갈래];
      assert.ok(회고.맨위type끝(b, 기대), `${머리갈래}는 줄 끝 확인을 지난다`);
      assert.deepEqual(회고.줄판정(머리갈래, b), 판, `${머리갈래}는 풀지 않고 가른다`);
      머리갈래 = 갈래;
    }
    const 푼갈래 = 회고.푼줄갈래(JSON.parse(줄));
    assert.ok(머리갈래 === 푼갈래 || (머리갈래 === '' && 푼갈래 === '사용자' && 줄.includes('"tool_result"')), `${줄.slice(0, 80)}: 머리 ${머리갈래} · 풀어 봄 ${푼갈래}`);
  }
  assert.deepEqual(끝셈, { 끝답: 1, 끝첨부: 1 }, '긴 답 줄 하나와 긴 훅 문맥 첨부 하나가 끝 갈래다');

  const 미리 = 회고.마침({ ...옵션, 무인: true });
  const 실행 = 회고.마침({ ...옵션, 무인: true, 실행: true });
  // 건너뜀 까닭은 꼴 모름 줄 수와 까닭 갈래별 수다(GB6). 처음 보는 type의 기록용 줄만 있는 세션을 origin 꼴로 알리지 않는다.
  const 까닭 = (s) => `꼴 모름 줄 ${s}. 무인으로 넘기지 않고 대기에 남긴다`;
  for (const x of [미리, 실행]) {
    assert.deepEqual(x.바꿈.map((y) => y.세션.slice(0, 8)), ['0b0b0b01']);
    assert.deepEqual(x.건너뜀.map((y) => [y.세션.slice(0, 8), y.까닭]).sort(), [
      ['0b0b0b04', 까닭('1개(처음 보는 맨 위 type 1개)')],
      ['0b0b0b05', 까닭('2개(처음 보는 맨 위 type 1개, 객체로 풀리지 않는 줄 1개)')],
      ['0b0b0b06', 까닭('1개(처음 보는 첨부 종류 1개)')],
    ]);
  }
  assert.deepEqual(Object.keys(JSON.parse(fs.readFileSync(진행경로, 'utf8')).파일), [경로['1']], '알던 줄만 있는 세션만 적는다');

  // 열쇠 차례를 바꾼 줄과 띄어 쓴 줄의 말은 발췌에 실린다.
  회고.뽑기({ ...옵션, 세션들: ['0b0b0b02', '0b0b0b03'], 출력: path.join(임시, 'out') });
  assert.match(fs.readFileSync(path.join(임시, 'out', '0b0b0b02.md'), 'utf8'), /> 열쇠 차례를 바꾼 줄의 말/);
  assert.match(fs.readFileSync(path.join(임시, 'out', '0b0b0b03.md'), 'utf8'), /> 띄어 쓴 줄의 말/);
});

test('꼴 모름 줄은 발췌에 가린 원문 머리로 20줄까지 싣고 넘는 수를 적으며, 그 안의 키 꼴 글자는 남지 않는다', (t) => {
  const 임시 = 임시폴더(t, 'unknown-lines');
  const 뿌리 = path.join(임시, 'projects');
  const 진행경로 = path.join(임시, 'state', '진행.json');
  const 키 = 'sk-proj-Ab3dEf6hIj9kLm2nOp5qRs8t';
  const 비번 = 'Zq7Wx9Vb3';
  const s = 기록짓기('0c0c0c0c-0000-0000-0000-000000000000', Date.now() - 3 * 3600000);
  s.글(0, '안내입니다.');
  s.사람(1, '이 세션의 사람 말');
  s.글(2, '알겠습니다.');
  for (let i = 0; i < 25; i += 1) s.줄들.push(JSON.stringify({ type: 'voice-note', n: i, token: 키, password: 비번, text: `처음 보는 줄 ${i}` }));
  // 300자 경계에 걸친 키: 먼저 자르고 가리면 앞 조각이 남는다.
  const 앞 = JSON.stringify({ type: 'voice-note', n: 99, pad: '' }).length - 2;
  const 경계줄 = JSON.stringify({ type: 'voice-note', n: 99, pad: `${'가'.repeat(290 - 앞 - 1)} ${키} 끝` });
  assert.equal(경계줄.indexOf(키), 290);
  assert.ok(회고.비밀만지우기(경계줄.slice(0, 300)).includes('sk-proj-Ab'), '시험이 300자 경계를 겨눈다');
  s.줄들.splice(4, 0, 경계줄);
  s.쓰기(뿌리);
  const 옵션 = 기본옵션(뿌리, 진행경로);
  const 대기 = 회고.대기(옵션).세션[0];
  assert.deepEqual([대기.사람말수, 대기.꼴모름수, 대기.무인], [1, 26, false]);
  const 뽑음 = 회고.뽑기({ ...옵션, 다음: 5, 출력: path.join(임시, 'out') });
  assert.equal(뽑음.세션[0].꼴모름줄수, 26);
  const 글 = 뽑음.세션[0].발췌.map((f) => fs.readFileSync(path.join(임시, 'out', f.이름), 'utf8')).join('\n');
  assert.match(글, /- 꼴 모름 줄 26개\. 도구가 사람 말인지 가르지 못한 줄이니 아래 원문 머리를 직접 본다/);
  const 머리줄 = 글.split('\n').filter((l) => /^ {2}- .* · \{"type":"voice-note"/.test(l));
  assert.equal(머리줄.length, 20, '20줄까지만 싣는다');
  assert.match(글, /^ {2}- …외 6줄$/m);
  for (const l of 머리줄) assert.ok(l.replace(/^ {2}- [^·]*· /, '').length <= 300, `300자를 넘음: ${l.length}`);
  assert.match(글, /> 이 세션의 사람 말/, '사람 말 토막도 그대로 싣는다');
  for (const 조각 of ['sk-proj', 'Ab3dEf6h', 비번]) assert.ok(!글.includes(조각), `키 꼴 글자 ${조각}이(가) 남음`);
  assert.ok(머리줄.every((l) => l.includes('[지움]')));
});

test('2만 자를 넘는 말씀은 앞 1만 4천 자와 끝 6천 자를 함께 싣고 가운데만 줄이며, 2만 자 안의 말씀은 그대로 싣는다(가린 뒤 자른다)', (t) => {
  const 임시 = 임시폴더(t, 'long-speech');
  const 뿌리 = path.join(임시, 'projects');
  const 진행경로 = path.join(임시, 'state', '진행.json');
  const 앞글자 = 14000;
  const 끝글자 = 6000;
  const 길이 = 25000;
  const 앞글 = '아래 붙인 글을 읽고 정리해줘.\n';
  const 끝지시 = '마지막으로 자막 글꼴을 고딕으로 바꿔줘';
  const 키1 = 'sk-proj-Ab3dEf6hIj9kLm2nOp5qRs8t';
  const 키2 = 'sk-live-Zy8xWv7uTs6rQp5oNm4lKj3i';
  const 키1자리 = 앞글자 - 11; // 앞 1만 4천 자가 키의 앞 11자('sk-proj-Ab3')에서 끊기는 자리
  const 키2자리 = 길이 - 끝글자 - 3; // 끝 6천 자가 키의 넷째 글자부터 시작하는 자리
  const 말 = 앞글 + '가'.repeat(키1자리 - 1 - 앞글.length) + ` ${키1} ` + '나'.repeat(키2자리 - 키1자리 - 키1.length - 2)
    + ` ${키2} ` + '다'.repeat(길이 - 키2자리 - 키2.length - 1 - 끝지시.length) + 끝지시;
  assert.deepEqual([말.length, 말.indexOf(키1), 말.indexOf(키2)], [길이, 키1자리, 키2자리]);
  // 시험이 경계를 제대로 겨누는지: 먼저 자르고 가리면 두 키의 조각이 남는다.
  assert.ok(회고.비밀만지우기(말.slice(0, 앞글자)).endsWith('sk-proj-Ab3'));
  assert.ok(회고.비밀만지우기(말.slice(-끝글자)).startsWith('live-Zy8xWv7uTs6rQp5oNm4lKj3i'));
  const 말2끝 = '여기까지가 꼭 2만 자';
  const 말2 = '라'.repeat(20000 - 말2끝.length) + 말2끝;
  assert.equal(말2.length, 20000);

  const s = 기록짓기('1e1e1e1e-0000-0000-0000-000000000000', Date.now() - 3 * 3600000);
  s.글(0, '안내입니다.');
  s.사람(1, 말);
  s.글(2, '정리했습니다.');
  s.사람(3, 말2);
  s.글(4, '확인했습니다.');
  s.쓰기(뿌리);
  const r = 회고.뽑기({ ...기본옵션(뿌리, 진행경로), 세션들: ['1e1e1e1e'], 출력: path.join(임시, 'out') });
  const 글 = r.세션[0].발췌.map((f) => fs.readFileSync(path.join(임시, 'out', f.이름), 'utf8')).join('\n');
  // 가린 말의 앞 1만 4천 자 + 줄임 알림(줄인 글자 수) + 끝 6천 자가 그대로 실린다.
  const 가린 = 회고.비밀만지우기(말);
  const 실릴 = [가린.slice(0, 앞글자), `…(가운데 ${가린.length - 앞글자 - 끝글자}자 줄임)…`, 가린.slice(-끝글자)].join('\n');
  assert.ok(글.includes(`**사람 말**\n${실릴.split('\n').map((l) => `> ${l}`).join('\n')}\n\n**직후 AI 글**`), '앞과 끝이 함께 실리지 않음');
  assert.ok(글.includes(끝지시), '끝에 둔 지시가 빠짐');
  // 두 키(32자)가 [지움](4자)으로 가려져 2만 4,944자가 되고, 그 가운데 4,944자를 줄인다.
  assert.equal(가린.length, 길이 - 2 * (키1.length - 4));
  assert.ok(글.includes('(가운데 4944자 줄임)'));
  for (const 조각 of ['sk-proj', 'ive-Zy8x', 'Ab3dEf6h', 'Zy8xWv7u']) assert.ok(!글.includes(조각), `경계의 키 조각 ${조각}이(가) 남음`);
  // 2만 자 안의 말씀은 글자 하나 다르지 않다.
  assert.ok(글.includes(`**사람 말**\n> ${말2}\n\n**직후 AI 글**`), '2만 자 말씀이 그대로 실리지 않음');
  assert.equal((글.match(/줄임\)/g) || []).length, 1);
  assert.deepEqual([회고.사람말앞글자, 회고.사람말끝글자], [앞글자, 끝글자]);
  // 이어 쓴 한 글자(서로게이트 쌍)를 가르지 않는다.
  const 외톨이 = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/;
  for (const 그림글 of ['😀'.repeat(12500), `가${'😀'.repeat(12500)}`, `가${'😀'.repeat(12500)}가`]) {
    const 줄인 = 회고.긴말줄이기(그림글);
    assert.ok(!외톨이.test(줄인), '서로게이트 쌍이 갈림');
    assert.ok(줄인.length <= 20000 + 40);
  }
});

test('마침은 미리 보기와 --실행(잠금 안)이 한 판정 함수를 써서, 같은 차림이면 같은 항목을 같은 까닭으로 건너뛴다', (t) => {
  const 임시 = 임시폴더(t, 'one-judge');
  const 뿌리 = path.join(임시, 'projects');
  const 진행경로 = path.join(임시, 'state', '진행.json');
  const 옵션 = 기본옵션(뿌리, 진행경로);
  const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
  const 세션짓기 = (머리, 이름들) => {
    const 경로 = {};
    이름들.forEach((k, i) => {
      const s = 기록짓기(`${머리}${i}-0000-0000-0000-000000000000`, Date.now() - 3 * 3600000);
      s.글(0, '안내입니다.');
      s.사람(1, '처음 말 가');
      s.글(2, '고쳤습니다.');
      경로[k] = s.쓰기(뿌리);
    });
    return 경로;
  };
  const 표 = (r) => r.건너뜀.map((x) => [String(x.세션).slice(0, 8), x.까닭]).sort((a, b) => a[0].localeCompare(b[0]) || a[1].localeCompare(b[1]));

  // (가) 까닭이 저마다 다른 항목 아홉과 같은 기록이 두 번 든 목록.
  const 이름 = ['모양', '지문', '없음', '줄음', '줄끝', '읽음', '뒤로', '바뀜', '됨'];
  const 경로 = 세션짓기('b0b0b00', 이름);
  const 뽑음 = 회고.뽑기({ ...옵션, 세션들: 이름.map((_, i) => `b0b0b00${i}`), 출력: path.join(임시, 'out') });
  const 목록 = JSON.parse(fs.readFileSync(뽑음.목록경로, 'utf8'));
  const 항목 = (k) => 목록.세션.find((x) => x.기록 === 경로[k]);
  항목('모양').시작바이트 = -1;
  항목('지문').범위sha256 = '';
  fs.rmSync(경로.없음);
  const 줄음 = fs.readFileSync(경로.줄음);
  fs.writeFileSync(경로.줄음, 줄음.subarray(0, 줄음.length - 10));
  const 줄끝 = Buffer.from(fs.readFileSync(경로.줄끝));
  줄끝[항목('줄끝').끝바이트 - 1] = 0x20;
  fs.writeFileSync(경로.줄끝, Buffer.concat([줄끝, Buffer.from('\n')]));
  const 뒤 = 항목('뒤로');
  const 뒤원 = fs.readFileSync(경로.뒤로);
  뒤.시작바이트 = 뒤원.indexOf(10) + 1;
  뒤.범위sha256 = sha(뒤원.subarray(뒤.시작바이트, 뒤.끝바이트));
  fs.writeFileSync(경로.바뀜, fs.readFileSync(경로.바뀜, 'utf8').replace('처음 말 가', '새로 말 나'));
  목록.세션.push({ ...항목('됨') });
  const 고친목록 = path.join(임시, 'out', '고친-목록.json');
  fs.writeFileSync(고친목록, JSON.stringify(목록));
  fs.mkdirSync(path.dirname(진행경로), { recursive: true });
  fs.writeFileSync(진행경로, JSON.stringify({ 판: 1, 파일: { [경로.읽음]: { bytes: 항목('읽음').끝바이트 } } }));

  const 미리 = 회고.마침({ ...옵션, 목록: 고친목록 });
  const 실행 = 회고.마침({ ...옵션, 목록: 고친목록, 실행: true });
  const 기대 = [
    ['b0b0b000', '목록 줄 모양이 다름'],
    ['b0b0b001', '발췌 범위 지문(범위sha256)이 64자리 소문자 16진수가 아님(대조할 수 없어 적지 않는다. 다시 뽑는다)'],
    ['b0b0b002', '기록 없음'],
    ['b0b0b003', '기록이 줄었음'],
    ['b0b0b004', '끝바이트가 줄 끝이 아님(기록이 바뀜)'],
    ['b0b0b005', '이미 그 자리까지 읽음'],
    ['b0b0b006', '발췌 시작 앞에 아직 안 읽은 부분이 있음(진행 기록이 뒤로 감)'],
    ['b0b0b007', '발췌한 범위의 내용이 바뀜(다시 뽑는다)'],
    ['b0b0b008', '이미 그 자리까지 읽음'], // 목록에 두 번 든 기록의 둘째
  ];
  assert.deepEqual(표(미리), 기대);
  assert.deepEqual(표(실행), 기대, '미리 보기와 실행의 건너뜀과 까닭 글이 같다');
  assert.deepEqual([미리.바꿈.map((x) => x.세션.slice(0, 8)), 실행.바꿈.map((x) => x.세션.slice(0, 8))], [['b0b0b008'], ['b0b0b008']]);
  const 진행 = JSON.parse(fs.readFileSync(진행경로, 'utf8'));
  assert.deepEqual(Object.keys(진행.파일).sort(), [경로.읽음, 경로.됨].sort());

  // (나) 잠금을 기다리는 사이 바뀐 것도, 바뀐 뒤의 차림으로 본 미리 보기와 같은 까닭 글로 알린다.
  const 둘째이름 = ['줄음', '줄끝', '읽음', '바뀜', '뒤로'];
  const 둘째 = 세션짓기('b1b1b10', 둘째이름);
  // 뒤로: 한 번 마친 뒤 말이 덧붙어 둘째 발췌가 앞 마침 자리에서 시작한다.
  const 첫목록 = 회고.뽑기({ ...옵션, 세션들: ['b1b1b104'], 출력: path.join(임시, 'out2a') }).목록경로;
  회고.마침({ ...옵션, 목록: 첫목록, 실행: true });
  const 덧 = 기록짓기('b1b1b104-0000-0000-0000-000000000000', Date.now() - 2 * 3600000);
  덧.사람(0, '덧붙은 말');
  fs.appendFileSync(둘째.뒤로, 덧.글모음());
  const 둘째목록경로 = 회고.뽑기({ ...옵션, 세션들: 둘째이름.map((_, i) => `b1b1b10${i}`), 출력: path.join(임시, 'out2') }).목록경로;
  const 둘째목록 = JSON.parse(fs.readFileSync(둘째목록경로, 'utf8'));
  const 둘째항목 = (k) => 둘째목록.세션.find((x) => x.기록 === 둘째[k]);
  assert.ok(둘째항목('뒤로').시작바이트 > 0);
  assert.equal(회고.마침({ ...옵션, 목록: 둘째목록경로 }).바꿈.length, 5, '바뀌기 전 미리 보기는 다섯 모두 넘긴다');
  const 원open = fs.openSync;
  let 끼움 = false;
  fs.openSync = function 열기(p, flag, ...나머지) {
    if (!끼움 && flag === 'wx' && String(p).endsWith('.lock')) {
      끼움 = true;
      const 원 = fs.readFileSync(둘째.줄음);
      fs.writeFileSync(둘째.줄음, 원.subarray(0, 원.length - 10));
      const 끝 = Buffer.from(fs.readFileSync(둘째.줄끝));
      끝[둘째항목('줄끝').끝바이트 - 1] = 0x20;
      fs.writeFileSync(둘째.줄끝, Buffer.concat([끝, Buffer.from('\n')]));
      fs.writeFileSync(둘째.바뀜, fs.readFileSync(둘째.바뀜, 'utf8').replace('처음 말 가', '새로 말 나'));
      // 다른 마침이 「읽음」을 끝까지 적고, 「뒤로」의 진행 자리를 지웠다.
      const 지금진행 = JSON.parse(fs.readFileSync(진행경로, 'utf8'));
      delete 지금진행.파일[둘째.뒤로];
      지금진행.파일[둘째.읽음] = { bytes: 둘째항목('읽음').끝바이트 };
      fs.writeFileSync(진행경로, JSON.stringify(지금진행));
    }
    return 원open.call(this, p, flag, ...나머지);
  };
  let 잠금안;
  try { 잠금안 = 회고.마침({ ...옵션, 목록: 둘째목록경로, 실행: true }); } finally { fs.openSync = 원open; }
  assert.ok(끼움);
  assert.equal(잠금안.바꿈.length, 0);
  const 뒤미리 = 회고.마침({ ...옵션, 목록: 둘째목록경로 });
  assert.deepEqual(표(잠금안), 표(뒤미리), '잠금 안의 까닭 글이 바뀐 뒤의 미리 보기와 같다');
  assert.deepEqual(표(잠금안), [
    ['b1b1b100', '기록이 줄었음'],
    ['b1b1b101', '끝바이트가 줄 끝이 아님(기록이 바뀜)'],
    ['b1b1b102', '이미 그 자리까지 읽음'],
    ['b1b1b103', '발췌한 범위의 내용이 바뀜(다시 뽑는다)'],
    ['b1b1b104', '발췌 시작 앞에 아직 안 읽은 부분이 있음(진행 기록이 뒤로 감)'],
  ]);
  assert.ok(!fs.existsSync(`${진행경로}.lock`));
});

// ── GPT 넷째 검수(회고뽑기 넷째 판)가 짚은 것 ───────────────────────────────

test('꼴 모름 줄을 발췌에 다 싣지 못한 세션은 마침이 목록으로도 --세션으로도 넘기지 않고, 대기 합계에 보이며 다른 읽을 세션 뒤에 뽑힌다', (t) => {
  const 임시 = 임시폴더(t, 'overflow');
  const 뿌리 = path.join(임시, 'projects');
  const 진행경로 = path.join(임시, 'state', '진행.json');
  const 폴더 = 프로젝트폴더이름(저장소);
  const 지금 = Date.now();
  const 모름줄 = (s, n, 시작ms) => {
    for (let i = 0; i < n; i += 1) s.줄들.push(JSON.stringify({ type: 'voice-note', n: i, text: `낯선 음성 메모 ${i}`, timestamp: new Date(시작ms + 60000).toISOString() }));
  };
  // 가: 꼴 모름 줄 25개에 사람 말 없음. 가장 오래 기다려, 넘치지 않았다면 맨 앞에 뽑힌다.
  const 가시작 = 지금 - 3 * 86400000;
  const 가 = 기록짓기('2a2a2a2a-0000-0000-0000-000000000000', 가시작);
  가.글(0, '안내입니다.');
  모름줄(가, 25, 가시작);
  가.글(2, '끝났습니다.');
  // 다: 꼴 모름 줄 20개와 origin 꼴을 모르는 사람 말 하나. 사람 말로 센 줄은 「꼴 모름 줄」에 싣지 않으니 20줄이 다 실린다.
  const 다시작 = 지금 - 2 * 86400000;
  const 다 = 기록짓기('2c2c2c2c-0000-0000-0000-000000000000', 다시작);
  다.글(0, '안내입니다.');
  다.사람(1, '꼴을 모르는 origin으로 적힌 말', { 기타: { origin: { kind: 'human', source: 'app' } } });
  모름줄(다, 20, 다시작);
  다.글(2, '알겠습니다.');
  // 나: 사람 말 하나.
  const 나 = 기록짓기('2b2b2b2b-0000-0000-0000-000000000000', 지금 - 86400000);
  나.글(0, '안내입니다.');
  나.사람(1, '나 세션의 말');
  나.글(2, '고쳤습니다.');
  const 경로 = { 가: 가.쓰기(뿌리, 폴더), 나: 나.쓰기(뿌리, 폴더), 다: 다.쓰기(뿌리, 폴더) };
  const 옵션 = { 기록뿌리: 뿌리, 폴더규칙: { 접두: [폴더], 꼴: [] }, 진행경로, 조용: 0, 일꾼: 0 };

  const r = 회고.대기(옵션);
  const 셈 = Object.fromEntries(r.세션.map((x) => [x.세션.slice(0, 8), [x.사람말수, x.꼴모름수, x.꼴모름넘침]]));
  assert.deepEqual(셈, { '2a2a2a2a': [0, 25, true], '2b2b2b2b': [1, 0, false], '2c2c2c2c': [1, 21, false] });
  assert.deepEqual(r.세션.map((x) => x.세션.slice(0, 8)), ['2c2c2c2c', '2b2b2b2b', '2a2a2a2a'], '넘치는 세션은 오래 기다렸어도 다른 읽을 세션 뒤에 선다');
  assert.deepEqual([r.합계.꼴모름, r.합계.꼴모름넘침], [2, 1]);
  const 돌림 = 가짜환경(뿌리, 진행경로);
  const 글 = 돌림('대기', '--조용', '0');
  assert.equal(글.status, 0, 글.stderr);
  assert.match(글.stdout, / · 꼴 모름 2개 46줄\(처음 보는 맨 위 type 45, origin 꼴을 모르는 사람 말 1\), 발췌에 다 싣지 못하는 세션 1개 · /);
  assert.match(글.stdout, /2a2a2a2a-0000-0000-0000-000000000000 {2}꼴 모름 25줄\(처음 보는 맨 위 type 25\), 사람 말 0, 발췌에 다 싣지 못함\(20줄을 넘어 싣지 않은 줄 5개\) /);
  assert.ok(!글.stdout.includes('낯선 음성 메모'), '대기 출력에 줄 내용이 찍힘');

  // 하루 뽑는 양이 둘이면 넘치는 세션이 자리를 먹지 않는다.
  assert.deepEqual(회고.뽑기({ ...옵션, 다음: 2, 출력: path.join(임시, 'out2') }).세션.map((x) => x.세션.slice(0, 8)), ['2c2c2c2c', '2b2b2b2b']);
  const 뽑음 = 회고.뽑기({ ...옵션, 다음: 5, 출력: path.join(임시, 'out') });
  assert.deepEqual(뽑음.세션.map((x) => [x.세션.slice(0, 8), x.꼴모름줄수, x.꼴모름못실은줄수]), [['2c2c2c2c', 20, 0], ['2b2b2b2b', 0, 0], ['2a2a2a2a', 25, 5]]);
  const 넘침글 = '꼴 모름 줄 25개 가운데 5개를 다 싣지 못했다(20줄을 넘어 싣지 않은 줄 5개). 도구가 이 줄 꼴을 알아보게 고친 뒤 다시 뽑는다';
  const 발췌 = (k) => fs.readFileSync(path.join(임시, 'out', `${k}.md`), 'utf8');
  assert.ok(발췌('2a2a2a2a').includes(`\n  ${넘침글}. 이 세션은 마침에 넘겨도 넘어가지 않고 대기에 남는다\n`), '발췌 머리에 같은 말을 적는다');
  assert.match(발췌('2a2a2a2a'), /^ {2}- …외 5줄$/m);
  assert.ok(!발췌('2c2c2c2c').includes('싣지 못했다'), '20줄이 다 실린 세션에는 적지 않는다');
  assert.match(발췌('2c2c2c2c'), /\(원문 [\d,]+바이트, 다 실림\) · /);
  assert.ok(!발췌('2c2c2c2c').includes('머리만 실림'), '짧은 줄은 다 실린다');
  assert.match(발췌('2c2c2c2c'), /> 꼴을 모르는 origin으로 적힌 말/);

  // 마침은 --세션으로 골라도, 목록을 통째로 줘도 넘치는 세션을 넘기지 않는다. 미리 보기와 실행이 같다.
  const 건너뜀표 = (x) => x.건너뜀.map((y) => [y.세션.slice(0, 8), y.까닭]);
  assert.deepEqual(건너뜀표(회고.마침({ ...옵션, 목록: 뽑음.목록경로, 목록세션: ['2a2a2a2a'], 실행: true })), [['2a2a2a2a', 넘침글]]);
  assert.ok(!fs.existsSync(진행경로), '넘치는 세션만 고르면 진행 기록을 쓰지 않는다');
  assert.deepEqual(건너뜀표(회고.마침({ ...옵션, 목록: 뽑음.목록경로 })), [['2a2a2a2a', 넘침글]]);
  const cli = 돌림('마침', '--목록', 뽑음.목록경로, '--실행');
  assert.equal(cli.status, 0, cli.stderr);
  assert.match(cli.stdout, /적음 · 기록 2개 · 건너뜀 1개/);
  assert.ok(cli.stdout.includes(`건너뜀 2a2a2a2a-0000-0000-0000-000000000000: ${넘침글}`));
  assert.deepEqual(Object.keys(JSON.parse(fs.readFileSync(진행경로, 'utf8')).파일).sort(), [경로.나, 경로.다].sort());
  assert.deepEqual(회고.대기(옵션).세션.map((x) => [x.세션.slice(0, 8), x.꼴모름넘침]), [['2a2a2a2a', true]], '넘치는 세션은 대기에 남는다');

  // 판 2 목록(못 실은 수가 없음)은 받지 않고 다시 뽑으라고 알린다.
  const 옛 = path.join(임시, 'out', '판2-목록.json');
  const 옛목록 = JSON.parse(fs.readFileSync(뽑음.목록경로, 'utf8'));
  옛목록.판 = 2;
  for (const x of 옛목록.세션) { delete x.꼴모름줄수; delete x.꼴모름못실은줄수; }
  fs.writeFileSync(옛, JSON.stringify(옛목록));
  assert.throws(() => 회고.마침({ ...옵션, 목록: 옛 }), /판 2의 옛 꼴 목록이라 받지 않는다/);
  const 옛cli = 돌림('마침', '--목록', 옛, '--실행');
  assert.equal(옛cli.status, 2, 옛cli.stderr);
  assert.match(옛cli.stderr, /뽑기를 다시/);
});

test('맨 위 type이 머리 밖인 답 줄은 줄 끝에서 맨 위 type을 확인하고, 확인되지 않으면 풀어서 가르며, 처음 보는 type이면 꼴 모름으로 센다', (t) => {
  const 긴글 = '가'.repeat(2000);
  const 답줄 = (꼬리) => Buffer.from(`{"parentUuid":"p","isSidechain":false,"message":{"role":"assistant","content":[{"type":"text","text":"${긴글}"}]},"requestId":"r",${꼬리}}`);
  const 끝 = '"uuid":"a","timestamp":"2026-12-03T00:00:00.000Z","cwd":"/fake","slug":"s"';
  const 판 = (꼬리) => {
    const 줄 = 답줄(꼬리);
    assert.equal(회고.줄갈래(줄.subarray(0, 1024)), '끝답', 꼬리);
    const r = 회고.줄판정('끝답', 줄);
    return [r.종류, Boolean(r.o), r.까닭 || ''];
  };
  // 실측의 꼴: 맨 위 type 뒤에 글 · 참거짓 값 열쇠가 온다. 줄 끝 꼬리를 풀어 확인하고 줄 전체는 풀지 않는다.
  assert.deepEqual(판(`"type":"assistant",${끝}`), ['답', false, '']);
  assert.deepEqual(판(`"meta":{"type":"tool"},"type":"assistant",${끝}`), ['답', false, '']);
  // 맨 위 type 뒤에 배열 · 객체 값이 오거나(12-03 실측 86만 줄 가운데 한 줄의 supersedesUuids) 글 값에 괄호가 있어도 꼬리가 풀리니 같은 길이다.
  assert.deepEqual(판(`"type":"assistant","supersedesUuids":["u1"],${끝}`), ['답', false, '']);
  assert.deepEqual(판('"type":"assistant","slug":"a}b"'), ['답', false, '']);
  // 맨 위 type 토큰이 줄 끝 128KB 밖이면 확인하지 않고 줄 전체를 풀어 가른다. 답은 그대로 답이다.
  assert.deepEqual(판(`"type":"assistant","pad":"${'x'.repeat(140 * 1024)}"`), ['답', true, '']);
  // 처음 보는 맨 위 type, type 없음, 겹친 type 열쇠의 마지막이 다른 값, 속 객체에만 있는 assistant, 글 안에 적힌 "type":"assistant"는 모두 꼴 모름이다.
  for (const 꼬리 of [
    `"type":"assistant-v2",${끝}`,
    끝,
    `"type":"assistant",${끝},"type":"voice"`,
    '"type":"voice","meta":{"type":"assistant"}',
    '"type":"voice","note":"x \\"type\\":\\"assistant\\" y"',
  ]) assert.deepEqual(판(꼬리), ['모름', true, '종류'], 꼬리);

  // 처음 보는 type의 답 줄이 든 세션은 무인으로 넘기지 않는다(고치기 전에는 message.role만 보고 답으로 세어 무인이 됐다).
  const 임시 = 임시폴더(t, 'assistant-tail');
  const 뿌리 = path.join(임시, 'projects');
  const 진행경로 = path.join(임시, 'state', '진행.json');
  const 꼬리시각 = `"uuid":"a","timestamp":"${new Date(Date.now() - 3 * 3600000).toISOString()}","cwd":"/fake"`;
  for (const [id, 꼬리] of [['3a3a3a3a', `"type":"assistant",${꼬리시각}`], ['3b3b3b3b', `"type":"assistant-v2",${꼬리시각}`]]) {
    const s = 기록짓기(`${id}-0000-0000-0000-000000000000`, Date.now() - 3 * 3600000);
    s.글(0, '짧은 답');
    s.줄들.push(답줄(꼬리).toString('utf8'));
    s.쓰기(뿌리);
  }
  const 옵션 = 기본옵션(뿌리, 진행경로, { 일꾼: 0 });
  const 셈 = 회고.대기(옵션).세션.map((x) => [x.세션.slice(0, 8), x.무인, x.꼴모름수, x.꼴모름갈래]);
  assert.deepEqual(셈.sort((a, b) => a[0].localeCompare(b[0])), [['3a3a3a3a', true, 0, {}], ['3b3b3b3b', false, 1, { '처음 보는 맨 위 type': 1 }]]);
  const 무인 = 회고.마침({ ...옵션, 무인: true, 실행: true });
  assert.deepEqual(무인.바꿈.map((x) => x.세션.slice(0, 8)), ['3a3a3a3a']);
  assert.deepEqual(무인.건너뜀.map((x) => [x.세션.slice(0, 8), x.까닭]), [['3b3b3b3b', '꼴 모름 줄 1개(처음 보는 맨 위 type 1개). 무인으로 넘기지 않고 대기에 남긴다']]);
});

test('맨 위 type이 머리 밖인 첨부 줄도 줄 끝 꼬리를 풀어 맨 위 type을 확인하고, 처음 보는 type이나 속 객체에만 있는 type이면 꼴 모름으로 세며, 대기열 첨부는 그 길에서도 말로 뽑힌다', (t) => {
  const 시각글 = new Date(Date.now() - 3 * 3600000).toISOString();
  // 12-03 실측의 꼴: 맨 위 type 뒤에 rendered · renderedInHumanTurn 같은 객체 값이 온다(글 안의 괄호도 넣는다).
  const 끝 = (n) => `"uuid":"t${n}","timestamp":"${시각글}","rendered":{"blocks":[{"type":"text","text":"보이는 글 }]{["}],"role":"user"},"renderedInHumanTurn":{"shown":true},"renderedRole":"user","cwd":"/fake","sessionId":"s"`;
  const 첨부줄 = (첨부, 꼬리) => `{"parentUuid":"p","isSidechain":false,"attachment":${JSON.stringify(첨부)},${꼬리}}`;
  const 훅 = { type: 'hook_additional_context', content: ['문맥 '.repeat(400)] }; // 맨 위 type이 앞 1KB 밖에 놓인다
  const 말 = { type: 'queued_command', prompt: `꼬리로 확인한 대기열의 말 ${'나'.repeat(1500)}`, commandMode: 'prompt', origin: { kind: 'human' }, humanTurn: true, source_uuid: 's', delivery_id: 'd' };
  const 줄들 = {
    알던: 첨부줄(훅, `"type":"attachment",${끝(1)}`),
    대기열: 첨부줄(말, `"type":"attachment",${끝(2)}`),
    처음: 첨부줄(훅, `"type":"attachment-v2",${끝(3)}`),
    속만: 첨부줄(훅, `"type":"note",${끝(4)},"meta":{"type":"attachment"}`), // 토큰은 속 객체에만 있고 맨 위 type은 다른 값
    대기열처음: 첨부줄(말, `"type":"queued-v2",${끝(5)}`),
    대기열멂: 첨부줄(말, `"type":"attachment",${끝(6)},"pad":"${'x'.repeat(140 * 1024)}"`), // 맨 위 type 토큰이 줄 끝 128KB 밖
  };
  const 판 = (k) => {
    const b = Buffer.from(줄들[k]);
    const 갈래 = 회고.줄갈래(b.subarray(0, 1024));
    const r = 회고.줄판정(갈래, b);
    return [갈래, 회고.맨위type끝(b, 'attachment'), r.종류, r.까닭 || ''];
  };
  // 빠른 길: 줄 끝 확인을 지나면 알던 첨부는 풀지 않고 건너고, 대기열 첨부는 지금처럼 origin을 보고 사람 말이 된다.
  assert.deepEqual(판('알던'), ['끝첨부', true, '건넘', '']);
  assert.deepEqual(판('대기열'), ['끝대기열', true, '사람', '']);
  // 확인되지 않으면 줄 전체를 풀어 가른다: 처음 보는 맨 위 type과 속 객체에만 있는 토큰은 꼴 모름, 범위 밖 토큰의 대기열은 그대로 사람 말이다.
  assert.deepEqual(판('처음'), ['끝첨부', false, '모름', '종류']);
  assert.deepEqual(판('속만'), ['끝첨부', false, '모름', '종류']);
  assert.deepEqual(판('대기열처음'), ['끝대기열', false, '모름', '종류']);
  assert.deepEqual(판('대기열멂'), ['끝대기열', false, '사람', '']);

  const 임시 = 임시폴더(t, 'attachment-tail');
  const 뿌리 = path.join(임시, 'projects');
  const 진행경로 = path.join(임시, 'state', '진행.json');
  const 세션줄 = { '4a4a4a4a': ['알던', '대기열'], '4b4b4b4b': ['알던'], '4c4c4c4c': ['처음'], '4d4d4d4d': ['속만'], '4e4e4e4e': ['대기열처음'], '4f4f4f4f': ['대기열멂'] };
  for (const [id, 넣을] of Object.entries(세션줄)) {
    const s = 기록짓기(`${id}-0000-0000-0000-000000000000`, Date.now() - 3 * 3600000);
    s.글(0, '짧은 답');
    for (const k of 넣을) s.줄들.push(줄들[k]);
    s.쓰기(뿌리);
  }
  const 옵션 = 기본옵션(뿌리, 진행경로, { 일꾼: 0 });
  const 셈 = (r) => r.세션.map((x) => [x.세션.slice(0, 8), x.사람말수, x.꼴모름수, x.무인, x.꼴모름갈래]).sort((a, b) => a[0].localeCompare(b[0]));
  const 처음본 = { '처음 보는 맨 위 type': 1 };
  const 기대 = [
    ['4a4a4a4a', 1, 0, false, {}],
    ['4b4b4b4b', 0, 0, true, {}],
    ['4c4c4c4c', 0, 1, false, 처음본],
    ['4d4d4d4d', 0, 1, false, 처음본],
    ['4e4e4e4e', 0, 1, false, 처음본],
    ['4f4f4f4f', 1, 0, false, {}],
  ];
  assert.deepEqual(셈(회고.대기(옵션)), 기대);
  assert.deepEqual(셈(회고.대기({ ...옵션, 캐시쓰기: false, 진행경로: path.join(임시, 'state2', '진행.json'), 일꾼: 2, 일꾼문턱: 0 })), 기대);

  const 무인 = 회고.마침({ ...옵션, 무인: true, 실행: true });
  assert.deepEqual(무인.바꿈.map((x) => x.세션.slice(0, 8)), ['4b4b4b4b']);
  const 까닭 = '꼴 모름 줄 1개(처음 보는 맨 위 type 1개). 무인으로 넘기지 않고 대기에 남긴다';
  assert.deepEqual(무인.건너뜀.map((x) => [x.세션.slice(0, 8), x.까닭]).sort(), [['4c4c4c4c', 까닭], ['4d4d4d4d', 까닭], ['4e4e4e4e', 까닭]]);

  // 대기열 첨부의 말은 줄 끝 확인 길(4a)에서도, 범위 밖이라 풀어서 가른 길(4f)에서도 발췌에 실린다.
  회고.뽑기({ ...옵션, 세션들: ['4a4a4a4a', '4f4f4f4f'], 출력: path.join(임시, 'out') });
  for (const id of ['4a4a4a4a', '4f4f4f4f']) assert.match(fs.readFileSync(path.join(임시, 'out', `${id}.md`), 'utf8'), /> 꼬리로 확인한 대기열의 말/, id);
  // 처음 보는 type의 대기열 첨부는 버려지지 않고 꼴 모름 줄로 발췌에 드러난다.
  회고.뽑기({ ...옵션, 세션들: ['4e4e4e4e'], 출력: path.join(임시, 'out2') });
  assert.match(fs.readFileSync(path.join(임시, 'out2', '4e4e4e4e.md'), 'utf8'), /꼴 모름 줄[\s\S]*꼬리로 확인한 대기열의 말/);
});

test('마침 --무인은 대기가 센 범위의 지문을 그 읽기에서 얻어 잠금 안에서 대조하고, 그사이 내용이 바뀐 세션은 넘기지 않는다', (t) => {
  const 임시 = 임시폴더(t, 'unattended-hash');
  const 뿌리 = path.join(임시, 'projects');
  const 진행경로 = path.join(임시, 'state', '진행.json');
  const 시작 = Date.now() - 3 * 3600000;
  const 짓기 = (id) => {
    const s = 기록짓기(`${id}-0000-0000-0000-000000000000`, 시작);
    s.사람(0, '<task-notification>끝</task-notification>', { 종류: 'task-notification' });
    // 하위 에이전트에게 간 말(곁가지). 같은 길이로 곁가지 표시만 바뀌면 사람 말이 된다.
    s.사람(1, '곁가지였던 말', { 곁가지: true, 기타: { pad: 'x' } });
    s.글(2, '끝났습니다.');
    return s;
  };
  const 경로 = { 가: 짓기('4a4a4a4a').쓰기(뿌리), 나: 짓기('4b4b4b4b').쓰기(뿌리) };
  const 옵션 = 기본옵션(뿌리, 진행경로, { 일꾼: 0 });
  const sha = (p, a, b) => crypto.createHash('sha256').update(fs.readFileSync(p).subarray(a, b)).digest('hex');

  // 캐시를 만든 뒤 줄이 덧붙어도, 지문을 달라고 한 대기는 캐시로 이어 훑지 않고 시작부터 읽어 범위 전체의 지문을 낸다.
  assert.ok(회고.대기(옵션).세션.every((x) => x.무인 && x.범위sha256 === undefined));
  const 덧 = 기록짓기('4a4a4a4a-0000-0000-0000-000000000000', 시작 + 600000);
  덧.글(0, '덧붙은 답');
  fs.appendFileSync(경로.가, 덧.글모음());
  const 지문대기 = 회고.대기({ ...옵션, 지문: true });
  assert.equal(지문대기.세션.length, 2);
  for (const x of 지문대기.세션) {
    assert.deepEqual([x.시작바이트, x.끝바이트], [0, fs.statSync(x.기록).size]);
    assert.equal(x.범위sha256, sha(x.기록, 0, x.끝바이트));
  }
  assert.equal(지문대기.읽은바이트, fs.statSync(경로.가).size + fs.statSync(경로.나).size, '캐시로 이어 훑지 않는다');

  // 잠금을 얻는 순간 가의 곁가지 표시를 같은 길이로 바꿔 사람 말이 생긴다(크기와 줄 끝 자리는 그대로).
  const 원open = fs.openSync;
  let 끼움 = false;
  fs.openSync = function 열기(p, flag, ...나머지) {
    if (!끼움 && flag === 'wx' && String(p).endsWith('.lock')) {
      끼움 = true;
      const 원 = fs.readFileSync(경로.가, 'utf8');
      const 새 = 원.replace('"isSidechain":true', '"isSidechain":false').replace('"pad":"x"', '"pad":""');
      assert.ok(새 !== 원 && Buffer.byteLength(새) === Buffer.byteLength(원));
      fs.writeFileSync(경로.가, 새);
    }
    return 원open.call(this, p, flag, ...나머지);
  };
  let r;
  try { r = 회고.마침({ ...옵션, 무인: true, 실행: true }); } finally { fs.openSync = 원open; }
  assert.ok(끼움);
  assert.deepEqual(r.바꿈.map((x) => x.세션.slice(0, 8)), ['4b4b4b4b']);
  assert.deepEqual(r.건너뜀.map((x) => [x.세션.slice(0, 8), x.까닭]), [['4a4a4a4a', '무인으로 센 범위의 내용이 바뀜(다음 대기가 다시 센다)']]);
  assert.deepEqual(Object.keys(JSON.parse(fs.readFileSync(진행경로, 'utf8')).파일), [경로.나]);
  // 다음 마침 --무인은 캐시를 믿지 않고 시작부터 다시 세어, 바뀐 범위에 생긴 사람 말을 보고 넘기지 않는다. 그 말은 대기에 남는다.
  const 다시 = 회고.마침({ ...옵션, 무인: true, 실행: true });
  assert.deepEqual([다시.바꿈, 다시.건너뜀], [[], []]);
  assert.deepEqual(Object.keys(JSON.parse(fs.readFileSync(진행경로, 'utf8')).파일), [경로.나]);
  assert.deepEqual(회고.대기(옵션).세션.map((x) => [x.세션.slice(0, 8), x.사람말수, x.무인]), [['4a4a4a4a', 1, false]]);
});

test('목록 항목 하나의 꼴이 틀려도 목록 전체를 거절하지 않고 그 항목만 건너뛰며, 다른 항목과 --세션으로 고른 항목은 적는다', (t) => {
  const 임시 = 임시폴더(t, 'bad-item');
  const 뿌리 = path.join(임시, 'projects');
  const 진행경로 = path.join(임시, 'state', '진행.json');
  const 아이디 = ['5a5a5a5a', '5b5b5b5b', '5c5c5c5c', '5d5d5d5d'];
  const 경로 = {};
  for (const a of 아이디) {
    const s = 기록짓기(`${a}-0000-0000-0000-000000000000`, Date.now() - 3 * 3600000);
    s.글(0, '안내입니다.');
    s.사람(1, `${a} 세션의 말`);
    s.글(2, '고쳤습니다.');
    경로[a] = s.쓰기(뿌리);
  }
  const 옵션 = 기본옵션(뿌리, 진행경로);
  const 목록경로 = 회고.뽑기({ ...옵션, 세션들: 아이디, 출력: path.join(임시, 'out') }).목록경로;
  const 목록 = JSON.parse(fs.readFileSync(목록경로, 'utf8'));
  const 항목 = (a) => 목록.세션.find((x) => x.세션.startsWith(a));
  항목('5a5a5a5a').범위sha256 = 12345; // 지문이 글이 아님(고치기 전에는 목록 전체를 옛 꼴로 거절했다)
  delete 항목('5b5b5b5b').꼴모름못실은줄수; // 못 실은 수가 없음
  목록.세션.push(null); // 항목이 객체가 아님
  fs.writeFileSync(목록경로, JSON.stringify(목록));
  const 표 = (r) => r.건너뜀.map((x) => [String(x.세션).slice(0, 8), x.까닭]);

  // --세션으로 고른 정상 항목은 적는다.
  const 고름 = 회고.마침({ ...옵션, 목록: 목록경로, 목록세션: ['5c5c5c5c'], 실행: true });
  assert.deepEqual([고름.바꿈.map((x) => x.세션.slice(0, 8)), 표(고름)], [['5c5c5c5c'], []]);
  // 목록을 통째로 주면 꼴이 틀린 항목만 건너뛰고 남은 정상 항목을 적는다.
  const 기대 = [
    ['5a5a5a5a', '발췌 범위 지문(범위sha256)이 64자리 소문자 16진수가 아님(대조할 수 없어 적지 않는다. 다시 뽑는다)'],
    ['5b5b5b5b', '목록 줄 모양이 다름'],
    ['5c5c5c5c', '이미 그 자리까지 읽음'],
    ['null', '목록 줄 모양이 다름'],
  ];
  assert.deepEqual(표(회고.마침({ ...옵션, 목록: 목록경로 })), 기대);
  const cli = 가짜환경(뿌리, 진행경로)('마침', '--목록', 목록경로, '--실행');
  assert.equal(cli.status, 0, cli.stderr);
  assert.match(cli.stdout, /적음 · 기록 1개 · 건너뜀 4개/);
  assert.match(cli.stdout, /5d5d5d5d-0000-0000-0000-000000000000 {2}0 → \d+ 바이트/);
  assert.deepEqual(Object.keys(JSON.parse(fs.readFileSync(진행경로, 'utf8')).파일).sort(), [경로['5c5c5c5c'], 경로['5d5d5d5d']].sort());
  // 꼴이 틀린 항목의 말은 대기에 남는다.
  assert.deepEqual(회고.대기(옵션).세션.map((x) => x.세션.slice(0, 8)).sort(), ['5a5a5a5a', '5b5b5b5b']);
});

// ── GPT 다섯째 검수(회고뽑기 다섯째 판, origin-roles-20261203-e)가 짚은 것 ─────────────

const sha글 = (s) => crypto.createHash('sha256').update(s, 'utf8').digest('hex');
const 절머리꼴 = /^## (\d+)\/(\d+) · ([^\n]*?) · 말씀 열쇠 ([0-9a-f]{12})$/gm;
const 절머리들 = (글) => [...글.matchAll(절머리꼴)].map((m) => ({ 번호: Number(m[1]), 전체: Number(m[2]), 시각: m[3], 열쇠: m[4] }));

test('절 머리의 말씀 열쇠는 기록 줄의 세션 id · uuid · timestamp로 정해, 같은 분의 두 말씀도 열쇠가 다르고 읽기 시작 자리를 달리해 뽑아도 같은 말씀은 같은 열쇠다(GA2)', (t) => {
  const 임시 = 임시폴더(t, 'speech-key');
  const 뿌리 = path.join(임시, 'projects');
  const 진행경로 = path.join(임시, 'state', '진행.json');
  const 세션 = '6a6a6a6a-0000-0000-0000-000000000000';
  // 같은 분 안의 02초와 48초에 하신 두 말씀(검수의 재현과 같은 차림), 같은 분의 대기열 첨부 하나, uuid도 timestamp도 없는 말 하나.
  const 분머리 = Math.floor((Date.now() - 3 * 3600000) / 60000) * 60000;
  const s = 기록짓기(세션, 분머리);
  s.글(0, '안내입니다.');
  s.사람(2 / 60, '자막 색이 너무 튀어');
  s.글(30 / 60, '자막 색을 바꾸겠습니다.');
  s.사람(48 / 60, '컷 길이도 줄여줘');
  s.대기열(50 / 60, '그리고 끝 화면도 빼줘', { 원uuid: 'send-x' });
  s.글(55 / 60, '고쳤습니다.');
  s.줄들.push(JSON.stringify({ parentUuid: 'p', isSidechain: false, promptId: 'q', type: 'user', message: { role: 'user', content: '시각 없는 말' }, origin: { kind: 'human' } }));
  const 경로 = s.쓰기(뿌리);
  const 줄들 = s.줄들.map((l) => JSON.parse(l));
  const 기대열쇠 = (o) => sha글(`${세션}|${o.uuid}|${o.timestamp}`).slice(0, 12);
  const 사람줄 = 줄들.filter((o) => (o.type === 'user' && o.origin) || o.type === 'attachment');
  assert.equal(사람줄.length, 4);
  // uuid가 없는 줄은 기록 파일 처음부터 그 줄이 시작하는 바이트 자리와 timestamp(없으면 빈 글)로 만든다(12-03 GA4).
  const 끝줄자리 = Buffer.byteLength(s.줄들.slice(0, -1).map((l) => `${l}\n`).join(''));
  const 기대 = [...사람줄.slice(0, 3).map(기대열쇠), sha글(`${세션}|@${끝줄자리}|`).slice(0, 12)];
  assert.equal(new Set(기대).size, 4);

  const 옵션 = 기본옵션(뿌리, 진행경로);
  const 첫 = 회고.뽑기({ ...옵션, 세션들: ['6a6a6a6a'], 출력: path.join(임시, 'out1') });
  const 첫머리 = 절머리들(fs.readFileSync(path.join(임시, 'out1', '6a6a6a6a.md'), 'utf8'));
  assert.deepEqual(첫머리.map((x) => [x.번호, x.전체, x.열쇠]), 기대.map((k, i) => [i + 1, 4, k]));
  // 같은 분: 절 머리의 시각은 같고 열쇠는 다르다(고치기 전에는 시각과 차례로 계산해 둘째 말씀의 첫 지적이 빠졌다).
  assert.equal(첫머리[0].시각, 첫머리[1].시각);
  assert.notEqual(첫머리[0].열쇠, 첫머리[1].열쇠);
  assert.equal(첫머리[3].시각, '?');
  assert.equal(첫.세션[0].사람말수, 4);

  // 첫 말씀 줄 바로 뒤에서 읽기 시작하면 나머지 셋만 1/3부터 다시 번호가 붙지만 열쇠는 첫 뽑기와 같다.
  const 원 = fs.readFileSync(경로);
  const 첫사람 = s.줄들.findIndex((l) => l.includes('자막 색이 너무 튀어'));
  let 자리 = 0;
  for (let i = 0; i <= 첫사람; i += 1) 자리 = 원.indexOf(10, 자리) + 1;
  fs.mkdirSync(path.dirname(진행경로), { recursive: true });
  fs.writeFileSync(진행경로, JSON.stringify({ 판: 1, 파일: { [경로]: { bytes: 자리 } } }));
  회고.뽑기({ ...옵션, 세션들: ['6a6a6a6a'], 출력: path.join(임시, 'out2') });
  const 둘째머리 = 절머리들(fs.readFileSync(path.join(임시, 'out2', '6a6a6a6a.md'), 'utf8'));
  assert.deepEqual(둘째머리.map((x) => [x.번호, x.전체, x.열쇠]), 기대.slice(1).map((k, i) => [i + 1, 3, k]));
  // 뽑기를 되풀이해도(다른 폴더, 같은 시작) 같은 열쇠다.
  회고.뽑기({ ...옵션, 세션들: ['6a6a6a6a'], 출력: path.join(임시, 'out3') });
  assert.deepEqual(절머리들(fs.readFileSync(path.join(임시, 'out3', '6a6a6a6a.md'), 'utf8')).map((x) => x.열쇠), 기대.slice(1));
});

test('origin 꼴을 모르는 사용자 줄에 글이 있으면 kind 검사만 건너뛰어 2만 자 규칙대로 실어 끝 지시가 빠지지 않고, 글이 없는 줄은 「꼴 모름 줄」에 원문 크기와 함께 싣는다(GA3)', (t) => {
  const 임시 = 임시폴더(t, 'unknown-origin-speech');
  const 뿌리 = path.join(임시, 'projects');
  const 진행경로 = path.join(임시, 'state', '진행.json');
  const 시작 = Date.now() - 3 * 3600000;
  const 끝지시 = '마지막으로 결론 문단을 맨 앞으로 옮겨줘';
  const 앞글 = '아래 글을 다듬어줘.\n';
  const 긴말 = `${앞글}${'가'.repeat(25000 - 앞글.length - 1 - 끝지시.length)}\n${끝지시}`;
  assert.equal(긴말.length, 25000);
  // 가: 처음 보는 kind의 사용자 줄에 2만 5천 자 본문과 끝 지시(고치기 전에는 「꼴 모름 줄」에 머리 300자만 실리고 넘어갔다).
  const 가 = 기록짓기('7a7a7a7a-0000-0000-0000-000000000000', 시작);
  가.글(0, '안내입니다.');
  가.사람(1, 긴말, { 종류: 'voice' });
  가.글(2, '다듬었습니다.');
  가.쓰기(뿌리);
  // 나: 같은 꼴 모름 origin의 tool_result 줄(블록 열쇠 차례가 달라 머리가 도구 결과로 거르지 못한다). 글이 나오지 않는다.
  const 나 = 기록짓기('7b7b7b7b-0000-0000-0000-000000000000', 시작);
  나.글(0, '안내입니다.');
  const 결과줄 = JSON.stringify({
    parentUuid: 'p', isSidechain: false, promptId: 'q', type: 'user',
    message: { role: 'user', content: [{ content: `도구 결과 글 ${'x'.repeat(12000)}`, tool_use_id: 't1', type: 'tool_result' }] },
    uuid: 'r1', timestamp: new Date(시작 + 60000).toISOString(), origin: { kind: 'voice' },
  });
  나.줄들.push(결과줄);
  나.글(2, '끝났습니다.');
  나.쓰기(뿌리);
  // 다: 처음 보는 kind의 대기열 첨부(일하는 중에 친 말).
  const 다 = 기록짓기('7c7c7c7c-0000-0000-0000-000000000000', 시작);
  다.글(0, '안내입니다.');
  다.대기열(1, '일하는 중에 낯선 꼴로 친 말', { 원: { kind: 'dictation' } });
  다.글(2, '알겠습니다.');
  다.쓰기(뿌리);

  const 옵션 = 기본옵션(뿌리, 진행경로, { 일꾼: 0 });
  const 셈 = (r) => r.세션.map((x) => [x.세션.slice(0, 8), x.사람말수, x.꼴모름수, x.무인, x.꼴모름갈래]).sort((a, b) => a[0].localeCompare(b[0]));
  const 말갈래 = { 'origin 꼴을 모르는 사람 말': 1 };
  const 기대 = [
    ['7a7a7a7a', 1, 1, false, 말갈래],
    ['7b7b7b7b', 0, 1, false, { 'origin 꼴을 모르는 사용자 줄': 1 }],
    ['7c7c7c7c', 1, 1, false, 말갈래],
  ];
  assert.deepEqual(셈(회고.대기(옵션)), 기대);
  assert.deepEqual(셈(회고.대기({ ...옵션, 캐시쓰기: false, 진행경로: path.join(임시, 'state2', '진행.json'), 일꾼: 2, 일꾼문턱: 0 })), 기대);

  const 뽑음 = 회고.뽑기({ ...옵션, 다음: 5, 출력: path.join(임시, 'out') });
  // 나의 줄은 원문이 1만 2천 자를 넘어 머리만 실리니 다 싣지 못한 줄로 센다(12-03 후속).
  const 목록셈 = [['7a7a7a7a', 1, 0, 0, 0], ['7b7b7b7b', 0, 1, 1, 1], ['7c7c7c7c', 1, 0, 0, 0]];
  assert.deepEqual(뽑음.세션.map((x) => [x.세션.slice(0, 8), x.사람말수, x.꼴모름줄수, x.꼴모름못실은줄수, x.꼴모름머리만줄수]).sort((a, b) => a[0].localeCompare(b[0])), 목록셈);
  const 목록 = JSON.parse(fs.readFileSync(뽑음.목록경로, 'utf8'));
  assert.deepEqual(목록.세션.map((x) => [x.세션.slice(0, 8), x.사람말수, x.꼴모름줄수, x.꼴모름못실은줄수, x.꼴모름머리만줄수]).sort((a, b) => a[0].localeCompare(b[0])), 목록셈);
  const 발췌 = (k) => fs.readFileSync(path.join(임시, 'out', `${k}.md`), 'utf8');
  // 가: 다른 말씀처럼 절로 싣고(앞 1만 4천 자와 끝 6천 자), 끝 지시가 실리며, kind와 함께 읽고 판단하라고 적는다.
  const 가글 = 발췌('7a7a7a7a');
  assert.match(가글, /\*\*사람 말\*\* \(origin 꼴을 모르는 줄, kind voice\. 사람이 치신 말인지 도구가 가르지 못했으니 읽고 판단한다\)\n> 아래 글을 다듬어줘\./);
  assert.ok(가글.includes(`> ${끝지시}\n`), '끝 지시가 빠짐');
  assert.ok(가글.includes('(가운데 5000자 줄임)'));
  assert.ok(!가글.includes('꼴 모름 줄'), '사람 말로 실은 줄은 꼴 모름 줄에 다시 싣지 않는다');
  // 나: 토막이 되지 않고 「꼴 모름 줄」에 원문 크기, 머리만 실렸다는 표시와 함께 머리만 실린다.
  const 나글 = 발췌('7b7b7b7b');
  assert.ok(!/^## /m.test(나글), 'tool_result 줄이 토막이 됨');
  const 크기 = Buffer.byteLength(결과줄).toLocaleString('en-US');
  assert.match(크기, /,/);
  const 나까닭 = '꼴 모름 줄 1개 가운데 1개를 다 싣지 못했다(원문이 길어 머리만 실은 줄 1개). 도구가 이 줄 꼴을 알아보게 고친 뒤 다시 뽑는다';
  assert.ok(나글.includes(`\n  ${나까닭}. 이 세션은 마침에 넘겨도 넘어가지 않고 대기에 남는다\n`), '발췌 머리에 머리만 실린 까닭을 적는다');
  assert.match(나글, /\n {2}원문 머리\(줄마다 원문 크기와 다 실렸는지, 앞 300자까지, 비밀값 가림\):\n {2}- [^\n]* \(원문 ([\d,]+)바이트, 머리만 실림\) · \{"parentUuid"/);
  assert.ok(나글.includes(`(원문 ${크기}바이트, 머리만 실림) · `));
  // 다: 대기열 첨부도 같다.
  assert.match(발췌('7c7c7c7c'), /\*\*사람 말\*\* \(origin 꼴을 모르는 줄, kind dictation\.[^\n]*\n> 일하는 중에 낯선 꼴로 친 말/);

  // 마침 --무인은 사람 말이 있는 두 세션을 무인으로 넘기지 않고, 글이 없는 꼴 모름 줄만 있는 세션은 까닭과 함께 남긴다.
  const 무인 = 회고.마침({ ...옵션, 무인: true, 실행: true });
  assert.deepEqual(무인.바꿈, []);
  assert.deepEqual(무인.건너뜀.map((x) => [x.세션.slice(0, 8), x.까닭]), [['7b7b7b7b', '꼴 모름 줄 1개(origin 꼴을 모르는 사용자 줄 1개). 무인으로 넘기지 않고 대기에 남긴다']]);
  // 목록으로 마치면 가와 다는 적고(말씀이 발췌에 다 실렸다), 나는 꼴 모름 줄이 머리만 실려 같은 까닭으로 건너뛴다.
  const 마침 = 회고.마침({ ...옵션, 목록: 뽑음.목록경로, 실행: true });
  assert.deepEqual(마침.바꿈.map((x) => x.세션.slice(0, 8)).sort(), ['7a7a7a7a', '7c7c7c7c']);
  assert.deepEqual(마침.건너뜀.map((x) => [x.세션.slice(0, 8), x.까닭]), [['7b7b7b7b', 나까닭]]);
});

test('줄 끝 확인은 이스케이프된 따옴표에서 시작한 토큰을 확인으로 치지 않아, 맨 위 type이 user인 줄을 답으로 확정하지 않고 마침 --무인이 그 세션을 넘기지 않는다(GA4)', (t) => {
  const 임시 = 임시폴더(t, 'escaped-token');
  const 뿌리 = path.join(임시, 'projects');
  const 진행경로 = path.join(임시, 'state', '진행.json');
  const 폴더 = 프로젝트폴더이름(저장소);
  const 시각글 = new Date(Date.now() - 8 * 3600000).toISOString();
  // 머리는 message.role이 assistant이고 맨 위 type이 앞 1KB 밖이라 끝답으로 갈린다. 실제 맨 위 type은 user이고,
  // 줄 끝에 이름이 legacy"type인 속성이 값 assistant로 붙는다(검수의 재현과 같은 꼴).
  const 줄 = `{"parentUuid":"p","isSidechain":false,"promptId":"q","message":{"role":"assistant","content":[{"type":"text","text":"이스케이프 뒤에 숨은 사람 말 ${'가'.repeat(2000)}"}]},"type":"user","uuid":"u1","timestamp":"${시각글}","origin":{"kind":"human"},"legacy\\"type":"assistant"}`;
  const 푼 = JSON.parse(줄);
  assert.deepEqual([푼.type, 푼['legacy"type']], ['user', 'assistant']);
  const b = Buffer.from(줄);
  assert.equal(회고.줄갈래(b.subarray(0, 1024)), '끝답');
  assert.equal(b[b.lastIndexOf('"type":"assistant"') - 1], 0x5c, '시험이 이스케이프된 따옴표의 토큰을 겨눈다');
  assert.equal(회고.맨위type끝(b, 'assistant'), false);
  const 판 = 회고.줄판정('끝답', b);
  assert.equal(판.종류, '사람');
  assert.ok(회고.사람말(판.o).글.startsWith('이스케이프 뒤에 숨은 사람 말'));
  // 역슬래시로 끝나는 글 값 바로 뒤의 진짜 맨 위 type은 그대로 확인된다(토큰 앞 바이트는 쉼표다).
  const 진짜 = Buffer.from(`{"parentUuid":"p","isSidechain":false,"message":{"role":"assistant","content":[{"type":"text","text":"${'가'.repeat(2000)}"}]},"slug":"끝이 역슬래시\\\\","type":"assistant","uuid":"a1"}`);
  assert.equal(JSON.parse(진짜.toString()).type, 'assistant');
  assert.equal(회고.줄갈래(진짜.subarray(0, 1024)), '끝답');
  assert.equal(회고.맨위type끝(진짜, 'assistant'), true);

  // 세션: 가는 위 줄이 든 세션, 나는 짧은 답만 있는 무인 세션.
  const 경로 = {};
  for (const [id, 넣을] of [['9a9a9a9a', true], ['9b9b9b9b', false]]) {
    const s = 기록짓기(`${id}-0000-0000-0000-000000000000`, Date.now() - 8 * 3600000);
    s.글(0, '짧은 답');
    if (넣을) s.줄들.push(줄);
    경로[id] = s.쓰기(뿌리, 폴더);
    fs.utimesSync(경로[id], new Date(Date.now() - 7 * 3600000), new Date(Date.now() - 7 * 3600000));
  }
  const 옵션 = { 기록뿌리: 뿌리, 폴더규칙: { 접두: [폴더], 꼴: [] }, 진행경로, 일꾼: 0 };
  const 셈 = 회고.대기(옵션).세션.map((x) => [x.세션.slice(0, 8), x.사람말수, x.무인]).sort((a, c) => a[0].localeCompare(c[0]));
  assert.deepEqual(셈, [['9a9a9a9a', 1, false], ['9b9b9b9b', 0, true]]);
  const cli = 가짜환경(뿌리, 진행경로)('마침', '--무인', '--실행');
  assert.equal(cli.status, 0, cli.stderr);
  assert.match(cli.stdout, /적음 · 기록 1개\n/);
  assert.deepEqual(Object.keys(JSON.parse(fs.readFileSync(진행경로, 'utf8')).파일), [경로['9b9b9b9b']], '사람 말이 든 세션은 넘기지 않는다');
  회고.뽑기({ ...옵션, 세션들: ['9a9a9a9a'], 출력: path.join(임시, 'out') });
  assert.match(fs.readFileSync(path.join(임시, 'out', '9a9a9a9a.md'), 'utf8'), /> 이스케이프 뒤에 숨은 사람 말/);
});

test('대기의 사람이 읽는 출력은 세션 줄과 합계의 「꼴 모름 N줄」 뒤에 --json과 같은 까닭 갈래별 수를 붙인다(GA6)', (t) => {
  const 임시 = 임시폴더(t, 'reason-counts');
  const 뿌리 = path.join(임시, 'projects');
  const 진행경로 = path.join(임시, 'state', '진행.json');
  const 폴더 = 프로젝트폴더이름(저장소);
  const 시작 = Date.now() - 3 * 3600000;
  // 가: 처음 보는 첨부 종류 한 줄과 깨진 줄 한 줄(사람 말 0). 나: 사람 말 하나와 처음 보는 맨 위 type 한 줄.
  const 가 = 기록짓기('8a8a8a8a-0000-0000-0000-000000000000', 시작);
  가.글(0, '안내입니다.');
  가.줄들.push(JSON.stringify({ parentUuid: 'p', isSidechain: false, attachment: { type: 'voice_input', prompt: '낯선 첨부의 글' }, type: 'attachment', timestamp: new Date(시작 + 60000).toISOString() }));
  가.줄들.push('이 줄은 JSON이 아니다');
  가.쓰기(뿌리, 폴더);
  const 나 = 기록짓기('8b8b8b8b-0000-0000-0000-000000000000', 시작);
  나.글(0, '안내입니다.');
  나.사람(1, '나 세션의 말');
  나.줄들.push(JSON.stringify({ type: 'voice-note', text: '낯선 줄의 글' }));
  나.쓰기(뿌리, 폴더);

  const 돌림 = 가짜환경(뿌리, 진행경로);
  const 제이슨 = JSON.parse(돌림('대기', '--조용', '0', '--json').stdout);
  const 갈래 = (k) => 제이슨.세션.find((x) => x.세션.startsWith(k)).꼴모름갈래;
  assert.deepEqual(갈래('8a8a8a8a'), { '처음 보는 첨부 종류': 1, '객체로 풀리지 않는 줄': 1 });
  assert.deepEqual(갈래('8b8b8b8b'), { '처음 보는 맨 위 type': 1 });
  const 글 = 돌림('대기', '--조용', '0');
  assert.equal(글.status, 0, 글.stderr);
  assert.match(글.stdout, /- {2}8a8a8a8a-0000-0000-0000-000000000000 {2}꼴 모름 2줄\(처음 보는 첨부 종류 1, 객체로 풀리지 않는 줄 1\), 사람 말 0 {2}기다림/);
  assert.match(글.stdout, /8b8b8b8b-0000-0000-0000-000000000000[^\n]*사람 말 {3}1[^\n]* {2}꼴 모름 1줄\(처음 보는 맨 위 type 1\)\n/);
  assert.match(글.stdout, / · 꼴 모름 2개 3줄\(처음 보는 맨 위 type 1, 처음 보는 첨부 종류 1, 객체로 풀리지 않는 줄 1\) · 안 읽은/);
  assert.ok(!/낯선 첨부의 글|낯선 줄의 글|나 세션의 말/.test(글.stdout), '대기 출력에 줄 내용이 찍힘');
});

test('원문이 머리 한도보다 긴 꼴 모름 줄은 머리만 실린 줄로 세어, 대기가 발췌에 다 싣지 못하는 세션으로 맨 뒤에 두고 마침이 넘기지 않으며, 한도 안의 짧은 줄은 그대로 넘어간다(12-03 후속)', (t) => {
  const 임시 = 임시폴더(t, 'head-only');
  const 뿌리 = path.join(임시, 'projects');
  const 진행경로 = path.join(임시, 'state', '진행.json');
  const 폴더 = 프로젝트폴더이름(저장소);
  const 지금 = Date.now();
  const 끝지시 = '맨 끝에 둔 지시는 컷 3을 빼 달라는 것';
  // 가: 사람 말 없이 처음 보는 맨 위 type의 긴 줄 하나(수천 자 뒤 끝에 지시). 가장 오래 기다렸다.
  const 가시작 = 지금 - 3 * 86400000;
  const 가 = 기록짓기('5a5a5a5a-0000-0000-0000-000000000000', 가시작);
  가.글(0, '안내입니다.');
  const 긴줄 = JSON.stringify({ type: 'voice-memo', uuid: 'm1', timestamp: new Date(가시작 + 60000).toISOString(), note: `${'가'.repeat(4000)} ${끝지시}` });
  가.줄들.push(긴줄);
  가.글(2, '끝났습니다.');
  // 나: 사람 말 하나와 한도 안의 짧은 꼴 모름 줄 하나. 다 실리니 넘어간다.
  const 나 = 기록짓기('5b5b5b5b-0000-0000-0000-000000000000', 지금 - 86400000);
  나.글(0, '안내입니다.');
  나.사람(1, '나 세션의 말');
  const 짧은줄 = JSON.stringify({ type: 'voice-memo', n: 1, text: '짧은 메모' });
  나.줄들.push(짧은줄);
  나.글(2, '고쳤습니다.');
  // 다: 사람 말 하나와 8KB · 2천 자 안이지만 가린 머리가 300자를 넘는 꼴 모름 줄(300자에서 잘리니 머리만 실린다).
  const 다 = 기록짓기('5c5c5c5c-0000-0000-0000-000000000000', 지금 - 2 * 86400000);
  다.글(0, '안내입니다.');
  다.사람(1, '다 세션의 말');
  const 중간줄 = JSON.stringify({ type: 'voice-memo', n: 2, text: 'word '.repeat(80) });
  assert.ok(중간줄.length > 300 && 중간줄.length < 2000);
  다.줄들.push(중간줄);
  다.글(2, '알겠습니다.');
  const 경로 = { 가: 가.쓰기(뿌리, 폴더), 나: 나.쓰기(뿌리, 폴더), 다: 다.쓰기(뿌리, 폴더) };
  const 옵션 = { 기록뿌리: 뿌리, 폴더규칙: { 접두: [폴더], 꼴: [] }, 진행경로, 조용: 0, 일꾼: 0 };

  // 대기: 가와 다를 발췌에 다 싣지 못하는 세션(머리만 1)으로 세고, 오래 기다렸어도 나 뒤에 둔다.
  const 셈 = (r) => r.세션.map((x) => [x.세션.slice(0, 8), x.사람말수, x.꼴모름수, x.꼴모름넘침, x.꼴모름못실은수, x.꼴모름넘친수, x.꼴모름머리만수]);
  const 기대 = [
    ['5b5b5b5b', 1, 1, false, 0, 0, 0],
    ['5a5a5a5a', 0, 1, true, 1, 0, 1],
    ['5c5c5c5c', 1, 1, true, 1, 0, 1],
  ];
  const 첫 = 회고.대기(옵션);
  assert.deepEqual(셈(첫), 기대);
  assert.equal(첫.합계.꼴모름넘침, 2);
  // 캐시에 머리만 표시가 남는다(판 11, 모름 칸의 셋째 값).
  const 캐시 = JSON.parse(fs.readFileSync(회고.캐시경로(진행경로), 'utf8'));
  assert.equal(캐시.판, 11);
  assert.deepEqual(캐시.파일[경로.가].요약.모름.map((x) => [x[1], x[2]]), [['종류', true]]);
  assert.deepEqual(캐시.파일[경로.나].요약.모름.map((x) => [x[1], x[2]]), [['종류', false]]);
  assert.deepEqual(캐시.파일[경로.다].요약.모름.map((x) => [x[1], x[2]]), [['종류', true]]);
  // 캐시에서 이어 훑은 대기와 처음부터 훑은 대기(일꾼 스레드)가 같다.
  fs.appendFileSync(경로.가, `${JSON.stringify({ parentUuid: 'p9', isSidechain: false, message: { role: 'assistant', content: [{ type: 'text', text: '덧붙인 답' }] }, type: 'assistant', uuid: 'a9', timestamp: new Date(가시작 + 180000).toISOString() })}\n`);
  const 이어 = 회고.대기(옵션);
  const 새로 = 회고.대기({ ...옵션, 캐시쓰기: false, 진행경로: path.join(임시, 'state2', '진행.json'), 일꾼: 2, 일꾼문턱: 0 });
  assert.ok(이어.읽은바이트 < 새로.읽은바이트, '둘째 대기가 캐시에서 이어 훑지 않았다');
  assert.deepEqual(셈(이어), 기대);
  assert.deepEqual(셈(새로), 기대);

  // 사람이 읽는 대기 출력과 --json이 같은 뜻을 낸다. 줄 내용은 찍지 않는다.
  const 돌림 = 가짜환경(뿌리, 진행경로);
  const 글 = 돌림('대기', '--조용', '0');
  assert.equal(글.status, 0, 글.stderr);
  assert.match(글.stdout, /5a5a5a5a-0000-0000-0000-000000000000 {2}꼴 모름 1줄\(처음 보는 맨 위 type 1\), 사람 말 0, 발췌에 다 싣지 못함\(원문이 길어 머리만 실은 줄 1개\) {2}기다림/);
  assert.match(글.stdout, /5c5c5c5c-0000-0000-0000-000000000000[^\n]* {2}꼴 모름 1줄\(처음 보는 맨 위 type 1\), 발췌에 다 싣지 못함\(원문이 길어 머리만 실은 줄 1개\)\n/);
  assert.match(글.stdout, /5b5b5b5b-0000-0000-0000-000000000000[^\n]* {2}꼴 모름 1줄\(처음 보는 맨 위 type 1\)\n/);
  assert.match(글.stdout, / · 꼴 모름 3개 3줄\(처음 보는 맨 위 type 3\), 발췌에 다 싣지 못하는 세션 2개 · /);
  assert.match(글.stdout, /원문이 300자 머리보다 길어 머리만 실리는 줄/);
  assert.ok(!/짧은 메모|맨 끝에 둔 지시|word word/.test(글.stdout), '대기 출력에 줄 내용이 찍힘');
  const 제이슨 = JSON.parse(돌림('대기', '--조용', '0', '--json').stdout);
  assert.deepEqual(셈(제이슨), 기대);

  // 뽑기: 목록 판 4, 머리만 실린 줄을 못 실은 줄로 세고, 발췌 줄마다 다 실렸는지 적는다.
  const 뽑음 = 회고.뽑기({ ...옵션, 다음: 5, 출력: path.join(임시, 'out') });
  const 목록셈 = [['5b5b5b5b', 1, 0, 0], ['5a5a5a5a', 1, 1, 1], ['5c5c5c5c', 1, 1, 1]];
  assert.deepEqual(뽑음.세션.map((x) => [x.세션.slice(0, 8), x.꼴모름줄수, x.꼴모름못실은줄수, x.꼴모름머리만줄수]), 목록셈);
  const 목록 = JSON.parse(fs.readFileSync(뽑음.목록경로, 'utf8'));
  assert.equal(목록.판, 4);
  assert.deepEqual(목록.세션.map((x) => [x.세션.slice(0, 8), x.꼴모름줄수, x.꼴모름못실은줄수, x.꼴모름머리만줄수]), 목록셈);
  const 발췌 = (k) => fs.readFileSync(path.join(임시, 'out', `${k}.md`), 'utf8');
  const 머리만까닭 = '꼴 모름 줄 1개 가운데 1개를 다 싣지 못했다(원문이 길어 머리만 실은 줄 1개). 도구가 이 줄 꼴을 알아보게 고친 뒤 다시 뽑는다';
  const 가글 = 발췌('5a5a5a5a');
  assert.ok(가글.includes(`\n  ${머리만까닭}. 이 세션은 마침에 넘겨도 넘어가지 않고 대기에 남는다\n`));
  assert.ok(가글.includes(`(원문 ${Buffer.byteLength(긴줄).toLocaleString('en-US')}바이트, 머리만 실림) · {"type":"voice-memo"`));
  assert.ok(!가글.includes(끝지시), '머리만 실린 줄의 끝 지시가 발췌에 없다(그래서 넘기지 않는다)');
  const 다글 = 발췌('5c5c5c5c');
  assert.ok(다글.includes(`(원문 ${Buffer.byteLength(중간줄).toLocaleString('en-US')}바이트, 머리만 실림) · `));
  assert.ok(다글.includes(`\n  ${머리만까닭}. `));
  const 나글 = 발췌('5b5b5b5b');
  assert.ok(나글.includes(`(원문 ${Buffer.byteLength(짧은줄)}바이트, 다 실림) · ${짧은줄}`), '한도 안의 줄은 원문 그대로 다 실린다');
  assert.ok(!나글.includes('싣지 못했다'));
  const 뽑기글 = 돌림('뽑기', '--다음', '5', '--조용', '0', '-o', path.join(임시, 'out-cli'));
  assert.equal(뽑기글.status, 0, 뽑기글.stderr);
  assert.match(뽑기글.stdout, /5a5a5a5a-0000-0000-0000-000000000000[^\n]*꼴 모름 1줄\(1줄 다 싣지 못함, 그 가운데 머리만 실린 줄 1, 마침에 넘어가지 않음\)/);

  // 판 3 목록(머리만 실린 줄 수가 없음)은 받지 않는다. 판 4라도 칸이 맞지 않는 항목은 건너뛴다.
  const 옛 = path.join(임시, 'out', '판3-목록.json');
  const 옛목록 = JSON.parse(JSON.stringify(목록));
  옛목록.판 = 3;
  for (const x of 옛목록.세션) delete x.꼴모름머리만줄수;
  fs.writeFileSync(옛, JSON.stringify(옛목록));
  assert.throws(() => 회고.마침({ ...옵션, 목록: 옛 }), /판 3의 옛 꼴 목록이라 받지 않는다/);
  const 옛cli = 돌림('마침', '--목록', 옛, '--실행');
  assert.equal(옛cli.status, 2, 옛cli.stderr);
  assert.match(옛cli.stderr, /뽑기를 다시/);
  const 틀린 = path.join(임시, 'out', '칸틀린-목록.json');
  const 틀린목록 = JSON.parse(JSON.stringify(목록));
  틀린목록.세션[0].꼴모름머리만줄수 = 1;
  fs.writeFileSync(틀린, JSON.stringify(틀린목록));
  assert.deepEqual(회고.마침({ ...옵션, 목록: 틀린 }).건너뜀.map((x) => [x.세션.slice(0, 8), x.까닭]).slice(0, 1), [['5b5b5b5b', '목록 줄 모양이 다름']]);
  assert.ok(!fs.existsSync(진행경로), '미리 보기는 진행 기록을 쓰지 않는다');

  // 마침: 미리 보기와 실행이 같은 까닭으로 가와 다를 건너뛰고, 같은 목록의 나는 넘긴다.
  const 건너뜀표 = (x) => x.건너뜀.map((y) => [y.세션.slice(0, 8), y.까닭]);
  const 기대건너뜀 = [['5a5a5a5a', 머리만까닭], ['5c5c5c5c', 머리만까닭]];
  const 미리 = 회고.마침({ ...옵션, 목록: 뽑음.목록경로 });
  assert.deepEqual(건너뜀표(미리), 기대건너뜀);
  assert.deepEqual(미리.바꿈.map((x) => x.세션.slice(0, 8)), ['5b5b5b5b']);
  assert.deepEqual(건너뜀표(회고.마침({ ...옵션, 목록: 뽑음.목록경로, 목록세션: ['5a5a5a5a'] })), [['5a5a5a5a', 머리만까닭]]);
  const cli = 돌림('마침', '--목록', 뽑음.목록경로, '--실행');
  assert.equal(cli.status, 0, cli.stderr);
  assert.match(cli.stdout, /적음 · 기록 1개 · 건너뜀 2개/);
  assert.ok(cli.stdout.includes(`건너뜀 5a5a5a5a-0000-0000-0000-000000000000: ${머리만까닭}`));
  assert.ok(cli.stdout.includes(`건너뜀 5c5c5c5c-0000-0000-0000-000000000000: ${머리만까닭}`));
  assert.deepEqual(Object.keys(JSON.parse(fs.readFileSync(진행경로, 'utf8')).파일), [경로.나]);
  assert.deepEqual(회고.대기(옵션).세션.map((x) => [x.세션.slice(0, 8), x.꼴모름넘침]), [['5a5a5a5a', true], ['5c5c5c5c', true]], '머리만 실린 세션은 대기에 남는다');
});

// ── GPT 여섯째 검수(회고뽑기 여섯째 판, origin-roles-20261203-f)가 짚은 것 ─────────────

/** 기록 줄 배열에서 i번째 줄이 시작하는 바이트 자리(쓰기()처럼 줄마다 줄바꿈을 붙인다고 보고). */
const 줄자리 = (줄들, i) => Buffer.byteLength(줄들.slice(0, i).map((l) => `${l}\n`).join(''));
/** 발췌에서 그 말이 「사람 말」로 실린 절의 수. */
const 절셈 = (글, 말) => 글.split(/^## /m).slice(1).filter((x) => new RegExp(`\\*\\*사람 말\\*\\*[^\\n]*\\n> ${말}\\n`).test(x)).length;

test('식별자가 겹쳐도 말이 다르면 첨부와 사용자 줄을 둘 다 싣고(origin을 모르는 첨부도 아는 첨부도), 말까지 같은 겹침만 한 번 실으며, 대기 · 캐시로 이어 훑은 대기 · 일꾼 · 뽑기가 같은 수를 낸다(GA3)', (t) => {
  const 임시 = 임시폴더(t, 'merged-send');
  const 뿌리 = path.join(임시, 'projects');
  const 진행경로 = path.join(임시, 'state', '진행.json');
  const 시작 = Date.now() - 3 * 3600000;
  const 짓기 = (id, 채우기) => {
    const s = 기록짓기(id, 시작);
    s.글(0, '안내입니다.');
    채우기(s);
    s.글(5, '반영했습니다.');
    return s.쓰기(뿌리);
  };
  // 가: origin을 모르는 대기열 첨부 「요청 A」 뒤에 그 식별자를 mergedSendUuids로 단 사용자 줄 「요청 A + 함께 보낸 지시 B」(검수의 재현).
  짓기('3a3a3a3a-0000-0000-0000-000000000000', (s) => {
    s.대기열(1, '요청 A', { 원uuid: 'send-a', 원: { kind: 'dictation' } });
    s.사람(1.2, '요청 A\n함께 보낸 지시 B', { 기타: { mergedSendUuids: ['send-a'] } });
  });
  // 나: 같은 차림에서 첨부의 origin이 알던 꼴(human)이다.
  짓기('3b3b3b3b-0000-0000-0000-000000000000', (s) => {
    s.대기열(1, '요청 A', { 원uuid: 'send-b' });
    s.사람(1.2, '요청 A\n함께 보낸 지시 B', { 기타: { mergedSendUuids: ['send-b'] } });
  });
  // 다: 말까지 같은 진짜 겹침 둘(알던 첨부 → mergedSendUuids 사용자 줄, origin을 모르는 첨부 → uuid 사용자 줄)은 한 번씩만,
  //   사용자 줄이 먼저이고 같은 식별자의 첨부 말이 다르면 둘 다.
  짓기('3c3c3c3c-0000-0000-0000-000000000000', (s) => {
    s.대기열(1, '같은 말 하나', { 원uuid: 'send-c' });
    s.사람(1.2, '같은 말 하나', { 기타: { mergedSendUuids: ['send-c'] } });
    s.대기열(2, '같은 말 둘', { 원uuid: 'send-d', 원: { kind: 'dictation' } });
    s.사람(2.2, '같은 말 둘', { 기타: { uuid: 'send-d' } });
    s.사람(3, '로고를 크게', { 기타: { uuid: 'send-e' } });
    s.대기열(3.2, '로고를 크게 해 줘', { 원uuid: 'send-e' });
  });
  const 옵션 = 기본옵션(뿌리, 진행경로, { 일꾼: 0 });
  const 기대 = [['3a3a3a3a', 2], ['3b3b3b3b', 2], ['3c3c3c3c', 4]];
  const 셈 = (세션들, 칸) => 세션들.map((x) => [x.세션.slice(0, 8), x[칸]]).sort((a, b) => a[0].localeCompare(b[0]));
  assert.deepEqual(셈(회고.대기(옵션).세션, '사람말수'), 기대);
  assert.deepEqual(셈(회고.대기({ ...옵션, 캐시쓰기: false, 진행경로: path.join(임시, 'state2', '진행.json'), 일꾼: 2, 일꾼문턱: 0 }).세션, '사람말수'), 기대);
  const 뽑음 = 회고.뽑기({ ...옵션, 다음: 5, 출력: path.join(임시, 'out') });
  assert.deepEqual(셈(뽑음.세션, '사람말수'), 기대);
  const 발췌 = (k) => fs.readFileSync(path.join(임시, 'out', `${k}.md`), 'utf8');
  for (const k of ['3a3a3a3a', '3b3b3b3b']) {
    const 글 = 발췌(k);
    assert.equal(절셈(글, '요청 A'), 2, `${k}: 첨부 절과 합친 사용자 줄 절`);
    assert.ok(글.includes('> 함께 보낸 지시 B\n'), `${k}: 함께 보낸 지시가 빠짐`);
  }
  assert.match(발췌('3a3a3a3a'), /\*\*사람 말\*\* \(origin 꼴을 모르는 줄, kind dictation\.[^\n]*\n> 요청 A\n\n/);
  const 다글 = 발췌('3c3c3c3c');
  assert.deepEqual(['같은 말 하나', '같은 말 둘', '로고를 크게', '로고를 크게 해 줘'].map((말) => 절셈(다글, 말)), [1, 1, 1, 1]);
  // 지시 B가 발췌에 실린 뒤에야 마침이 넘긴다(목록의 세 세션 모두 꼴 모름 줄을 다 실었다).
  assert.deepEqual(회고.마침({ ...옵션, 목록: 뽑음.목록경로, 실행: true }).바꿈.map((x) => x.세션.slice(0, 8)).sort(), ['3a3a3a3a', '3b3b3b3b', '3c3c3c3c']);

  // 캐시로 이어 훑을 때도 같은 판정이다: 앞 범위의 표는 식별자마다 말 해시를 함께 적고(캐시 판 11), 덧붙은 사용자 줄을 그 표로 가른다.
  const 뿌리2 = path.join(임시, 'projects2');
  const 진행2 = path.join(임시, 'state3', '진행.json');
  const 경로2 = {};
  for (const [id, 원uuid] of [['3d3d3d3d-0000-0000-0000-000000000000', 'send-f'], ['3e3e3e3e-0000-0000-0000-000000000000', 'send-g']]) {
    const s = 기록짓기(id, 시작);
    s.글(0, '안내입니다.');
    s.대기열(1, '요청 C', { 원uuid, ...(id.startsWith('3e') ? { 원: { kind: 'dictation' } } : {}) });
    s.글(2, '알겠습니다.');
    경로2[id.slice(0, 8)] = s.쓰기(뿌리2);
  }
  const 옵션2 = 기본옵션(뿌리2, 진행2, { 일꾼: 0 });
  assert.deepEqual(셈(회고.대기(옵션2).세션, '사람말수'), [['3d3d3d3d', 1], ['3e3e3e3e', 1]]);
  const 캐시 = JSON.parse(fs.readFileSync(회고.캐시경로(진행2), 'utf8'));
  assert.equal(캐시.판, 11);
  assert.ok(캐시.파일[경로2['3d3d3d3d']].요약.표.첨부.some((x) => /^send-f\|[0-9a-f]{16}$/.test(x)), '표에 식별자와 말 해시를 함께 적는다');
  // 3d: 같은 식별자, 같은 말 → 겹침. 3e: 같은 식별자(mergedSendUuids), 다른 말 → 따로.
  const 덧 = (k, 말, 기타) => {
    const d = 기록짓기(`${k}-0000-0000-0000-000000000000`, Date.now() - 2.9 * 3600000);
    d.사람(0, 말, { 기타 });
    d.글(1, '반영했습니다.');
    fs.appendFileSync(경로2[k], d.글모음());
  };
  덧('3d3d3d3d', '요청 C', { uuid: 'send-f' });
  덧('3e3e3e3e', '요청 C\n함께 보낸 지시 D', { mergedSendUuids: ['send-g'] });
  const 이어 = 회고.대기(옵션2);
  assert.equal(이어.훑은파일, 2);
  assert.ok(이어.읽은바이트 < fs.statSync(경로2['3d3d3d3d']).size + fs.statSync(경로2['3e3e3e3e']).size, '덧붙은 바이트만 읽었다');
  const 기대2 = [['3d3d3d3d', 1], ['3e3e3e3e', 2]];
  assert.deepEqual(셈(이어.세션, '사람말수'), 기대2);
  assert.deepEqual(셈(회고.대기({ ...옵션2, 캐시쓰기: false, 진행경로: path.join(임시, 'state4', '진행.json') }).세션, '사람말수'), 기대2);
  assert.deepEqual(셈(회고.뽑기({ ...옵션2, 다음: 5, 출력: path.join(임시, 'out2') }).세션, '사람말수'), 기대2);
  assert.ok(fs.readFileSync(path.join(임시, 'out2', '3e3e3e3e.md'), 'utf8').includes('> 함께 보낸 지시 D\n'));
});

test('맨 위 uuid가 없는 줄의 말씀 열쇠는 기록 파일 안의 줄 자리와 timestamp로 만들어, timestamp가 같은 첨부 둘도 열쇠가 다르고 읽기 시작 자리를 달리해 뽑아도 같다(GA4)', (t) => {
  const 임시 = 임시폴더(t, 'key-position');
  const 뿌리 = path.join(임시, 'projects');
  const 진행경로 = path.join(임시, 'state', '진행.json');
  const 세션 = '4a4a4a4a-0000-0000-0000-000000000000';
  const 시작 = Date.now() - 3 * 3600000;
  const 같은시각 = new Date(시작 + 60000).toISOString();
  // 맨 위 uuid가 없고 맨 위 timestamp가 같은 대기열 첨부 둘(source_uuid와 말이 다르다, 검수의 재현).
  const 첨부줄 = (말, 원uuid) => JSON.stringify({
    parentUuid: 'p', isSidechain: false,
    attachment: { type: 'queued_command', prompt: 말, commandMode: 'prompt', origin: { kind: 'human' }, source_uuid: 원uuid },
    type: 'attachment', timestamp: 같은시각,
  });
  const s = 기록짓기(세션, 시작);
  s.글(0, '안내입니다.');
  s.줄들.push(첨부줄('첫째 요청', 's1'));
  s.줄들.push(첨부줄('둘째 요청', 's2'));
  s.글(2, '알겠습니다.');
  s.사람(3, 'uuid가 있는 말');
  const 경로 = s.쓰기(뿌리);
  const 끝줄 = JSON.parse(s.줄들[4]);
  const 기대 = [
    sha글(`${세션}|@${줄자리(s.줄들, 1)}|${같은시각}`).slice(0, 12),
    sha글(`${세션}|@${줄자리(s.줄들, 2)}|${같은시각}`).slice(0, 12),
    // 맨 위 uuid가 있는 줄은 지금 식 그대로다(열쇠가 바뀌지 않는다).
    sha글(`${세션}|${끝줄.uuid}|${끝줄.timestamp}`).slice(0, 12),
  ];
  assert.equal(new Set(기대).size, 3);
  const 옵션 = 기본옵션(뿌리, 진행경로, { 일꾼: 0 });
  assert.equal(회고.대기(옵션).세션[0].사람말수, 3);
  const 첫 = 회고.뽑기({ ...옵션, 세션들: ['4a4a4a4a'], 출력: path.join(임시, 'out1') });
  assert.equal(첫.세션[0].사람말수, 3);
  const 머리들 = 절머리들(fs.readFileSync(path.join(임시, 'out1', '4a4a4a4a.md'), 'utf8'));
  assert.deepEqual(머리들.map((x) => x.열쇠), 기대);
  assert.equal(머리들[0].시각, 머리들[1].시각);

  // 첫째 첨부 바로 뒤에서 읽기 시작해도(줄 자리는 파일 처음부터라) 나머지의 열쇠가 같고, 뒤에 줄이 덧붙어도 같다.
  fs.mkdirSync(path.dirname(진행경로), { recursive: true });
  fs.writeFileSync(진행경로, JSON.stringify({ 판: 1, 파일: { [경로]: { bytes: 줄자리(s.줄들, 2) } } }));
  const 덧 = 기록짓기(세션, 시작 + 10 * 60000);
  덧.글(0, '덧붙은 답');
  fs.appendFileSync(경로, 덧.글모음());
  회고.뽑기({ ...옵션, 세션들: ['4a4a4a4a'], 출력: path.join(임시, 'out2') });
  assert.deepEqual(절머리들(fs.readFileSync(path.join(임시, 'out2', '4a4a4a4a.md'), 'utf8')).map((x) => [x.번호, x.전체, x.열쇠]), 기대.slice(1).map((k, i) => [i + 1, 2, k]));
});

test('origin 표시는 값을 싣지 않고 꼴만 적어, 객체 kind 안의 따옴표 든 비밀번호가 발췌에 남지 않으며, kind는 흔한 이름 글자로만 된 40자 안쪽 글일 때만 보인다(GA5)', (t) => {
  const 임시 = 임시폴더(t, 'origin-shape-text');
  const 뿌리 = path.join(임시, 'projects');
  const 진행경로 = path.join(임시, 'state', '진행.json');
  const 비번뒤 = '뒷부분Qz7Secret';
  const kind = { mode: 'x', password: `Pa"ss${비번뒤}` };
  // 고치기 전처럼 kind를 통째로 직렬화해 가리면 이스케이프된 따옴표에서 값이 끊겨 뒷부분이 남는다(시험이 그 길을 겨눈다).
  assert.ok(회고.비밀만지우기(JSON.stringify(kind)).includes(비번뒤));
  const s = 기록짓기('5f5f5f5f-0000-0000-0000-000000000000', Date.now() - 3 * 3600000);
  s.글(0, '안내입니다.');
  // 말이 길어 origin 칸은 원문 앞 300자 밖에 놓인다(검수의 재현과 같은 차림).
  s.사람(1, `객체 kind로 적힌 말 ${'가'.repeat(400)}`, { 종류: null, 기타: { origin: { kind } } });
  s.글(2, '알겠습니다.');
  const 줄 = s.줄들[1];
  assert.ok(줄.indexOf('"origin"') > 300);
  s.쓰기(뿌리);
  const 옵션 = 기본옵션(뿌리, 진행경로, { 일꾼: 0 });
  const 대기 = 회고.대기(옵션).세션[0];
  assert.deepEqual([대기.사람말수, 대기.꼴모름수], [1, 1]);
  회고.뽑기({ ...옵션, 세션들: ['5f5f5f5f'], 출력: path.join(임시, 'out') });
  const 글 = fs.readFileSync(path.join(임시, 'out', '5f5f5f5f.md'), 'utf8');
  assert.match(글, /\*\*사람 말\*\* \(origin 꼴을 모르는 줄, kind가 객체\. 사람이 치신 말인지 도구가 가르지 못했으니 읽고 판단한다\)\n> 객체 kind로 적힌 말/);
  for (const 샌것 of [비번뒤, 'Secret', 'password', 'Pa"ss', 'Pa\\"ss']) assert.ok(!글.includes(샌것), `${샌것}이(가) 발췌에 남음`);

  // 꼴 글의 규칙: kind는 이름 글일 때만 보이고, 그 밖에는 종류와 길이만, 다른 칸은 이름 글인 칸 이름만 세 개까지.
  const 꼴 = (origin, 첨부 = false) => 회고.원꼴글(첨부
    ? { type: 'attachment', attachment: { type: 'queued_command', origin } }
    : { type: 'user', origin });
  const 긴이름 = 'x'.repeat(41);
  const 키꼴 = `sk-${'A1b2'.repeat(5)}`;
  assert.ok(/^[A-Za-z0-9_.:-]{1,40}$/.test(키꼴), '이름 글자로만 된 키 꼴 글도 겨눈다');
  const 표 = [
    [{ kind: 'voice' }, 'kind voice'],
    [{ kind: 'voice.v2:beta-1' }, 'kind voice.v2:beta-1'],
    [{ kind: 'a b c' }, 'kind가 이름 꼴이 아닌 글(길이 5)'],
    [{ kind: '음성' }, 'kind가 이름 꼴이 아닌 글(길이 2)'],
    [{ kind: 긴이름 }, 'kind가 이름 꼴이 아닌 글(길이 41)'],
    [{ kind: 키꼴 }, `kind가 이름 꼴이 아닌 글(길이 ${키꼴.length})`],
    [{ kind: { password: 'x' } }, 'kind가 객체'],
    [{ kind: ['a', 'b'] }, 'kind가 배열(길이 2)'],
    [{ kind: 3 }, 'kind가 숫자'],
    [{ kind: null }, 'kind가 null'],
    [{ source: 'app' }, 'kind 없음, 모르는 칸 있음(source)'],
    [{ kind: 'human', device: 'other' }, 'kind human, 모르는 칸 있음(device)'],
    [{ kind: 'human', 'pass word': 'x', a: 1, b: 2, c: 3, d: 4 }, 'kind human, 모르는 칸 있음(a, b, c, 그 밖에 2개)'],
    [{ kind: 'voice', 'pass word': 'x' }, 'kind voice, 모르는 칸 있음(1개)'],
    ['human', 'origin 칸이 글(길이 5)'],
    [['human'], 'origin 칸이 배열(길이 1)'],
  ];
  for (const [origin, 기대] of 표) {
    assert.equal(꼴(origin), 기대, JSON.stringify(origin));
    assert.equal(꼴(origin, true), 기대, `첨부 ${JSON.stringify(origin)}`);
  }
  // 첨부의 origin은 알던 꼴이고 맨 위 origin이 모르는 꼴이면 맨 위 것을 적는다.
  assert.equal(회고.원꼴글({ type: 'attachment', origin: { kind: 'voice' }, attachment: { type: 'queued_command', origin: { kind: 'human' } } }), '맨 위 kind voice');
});

test('kind가 human이어도 모르는 칸이 붙어 꼴 모름으로 센 줄은 발췌의 그 절에 origin의 꼴을 적고, 알던 꼴의 줄에는 적지 않는다(GA7)', (t) => {
  const 임시 = 임시폴더(t, 'human-extra');
  const 뿌리 = path.join(임시, 'projects');
  const 진행경로 = path.join(임시, 'state', '진행.json');
  const s = 기록짓기('6b6b6b6b-0000-0000-0000-000000000000', Date.now() - 3 * 3600000);
  s.글(0, '안내입니다.');
  s.사람(1, '보통 말');
  s.글(1.5, '네.');
  s.사람(2, '기기 칸이 붙은 말', { 기타: { origin: { kind: 'human', device: 'other' } } });
  s.글(2.5, '네.');
  s.대기열(3, '기기 칸이 붙은 첨부 말', { 원: { kind: 'human', device: 'other' } });
  s.글(4, '반영했습니다.');
  s.쓰기(뿌리);
  const 옵션 = 기본옵션(뿌리, 진행경로, { 일꾼: 0 });
  const 대기 = 회고.대기(옵션).세션[0];
  assert.deepEqual([대기.사람말수, 대기.꼴모름수, 대기.꼴모름갈래], [3, 2, { 'origin 꼴을 모르는 사람 말': 2 }]);
  const 뽑음 = 회고.뽑기({ ...옵션, 세션들: ['6b6b6b6b'], 출력: path.join(임시, 'out') });
  assert.equal(뽑음.세션[0].사람말수, 3);
  const 글 = fs.readFileSync(path.join(임시, 'out', '6b6b6b6b.md'), 'utf8');
  assert.match(글, /\*\*사람 말\*\*\n> 보통 말\n/);
  const 표시 = '\\*\\*사람 말\\*\\* \\(origin 꼴을 모르는 줄, kind human, 모르는 칸 있음\\(device\\)\\. 사람이 치신 말인지 도구가 가르지 못했으니 읽고 판단한다\\)\\n> ';
  assert.match(글, new RegExp(`${표시}기기 칸이 붙은 말\\n`));
  assert.match(글, new RegExp(`${표시}기기 칸이 붙은 첨부 말\\n`));
  assert.equal((글.match(/origin 꼴을 모르는 줄/g) || []).length, 2, '대기가 꼴 모름으로 센 줄 수와 발췌의 표시 수가 같다');
});

test('꼴 모름 줄의 시각은 맨 위 timestamp → attachment.timestamp 차례로 읽어, 시각이 attachment 안에만 있는 옛 줄은 기간을 벗어나 세션을 붙들지 않고, 다른 안쪽 칸에만 시각이 있거나 시각이 하나도 없는 줄은 붙든다(GA6)', (t) => {
  const 임시 = 임시폴더(t, 'inner-time');
  const 뿌리 = path.join(임시, 'projects');
  const 진행경로 = path.join(임시, 'state', '진행.json');
  const 지금 = Date.now();
  const 옛 = new Date(지금 - 16 * 86400000).toISOString();
  const 시작 = 지금 - 3 * 3600000;
  const 짓기 = (id, 모름줄, 말) => {
    const s = 기록짓기(id, 시작);
    s.글(0, '안내입니다.');
    s.줄들.push(모름줄);
    s.사람(1, 말);
    s.글(2, '반영했습니다.');
    return s.쓰기(뿌리);
  };
  // 가: 16일 전 시각이 attachment.timestamp에만 있는 처음 보는 첨부(원문이 길어 머리만 실린다)와 최근 사람 말(검수의 재현).
  // 나: 맨 위에도 attachment에도 시각이 없고 줄 안의 다른 칸에만 16일 전 시각이 있는 처음 보는 type의 긴 줄.
  //     안쪽 칸의 시각은 그 줄이 적힌 때가 아닐 수 있으니(옛 글을 품은 새 줄) 그것으로 기간 밖이라 치지 않고 붙든다.
  // 다: 시각이 하나도 없는 처음 보는 type의 긴 줄은 기간을 알 수 없으니 붙든다(넘기지 않는 쪽).
  const 경로 = {
    가: 짓기('7d7d7d7d-0000-0000-0000-000000000000', JSON.stringify({ parentUuid: 'p', isSidechain: false, attachment: { type: 'voice_input', timestamp: 옛, prompt: `옛 첨부 ${'가'.repeat(3000)}` }, type: 'attachment', uuid: 'v1' }), '가의 최근 말'),
    나: 짓기('7e7e7e7e-0000-0000-0000-000000000000', JSON.stringify({ type: 'voice-memo', uuid: 'v2', meta: { timestamp: 옛 }, note: `옛 메모 ${'나'.repeat(3000)}` }), '나의 최근 말'),
    다: 짓기('7f7f7f7f-0000-0000-0000-000000000000', JSON.stringify({ type: 'voice-memo', uuid: 'v3', note: `시각 없는 메모 ${'다'.repeat(3000)}` }), '다의 최근 말'),
  };
  const 옵션 = 기본옵션(뿌리, 진행경로, { 일꾼: 0 });
  const 셈 = (r) => r.세션.map((x) => [x.세션.slice(0, 8), x.사람말수, x.꼴모름수, x.꼴모름넘침]);
  // 붙든 세션(나 · 다)은 발췌에 다 싣지 못하는 세션이라 뒤에 온다.
  const 기대 = [['7d7d7d7d', 1, 0, false], ['7e7e7e7e', 1, 1, true], ['7f7f7f7f', 1, 1, true]];
  assert.deepEqual(셈(회고.대기(옵션)), 기대);
  assert.deepEqual(셈(회고.대기({ ...옵션, 캐시쓰기: false, 진행경로: path.join(임시, 'state2', '진행.json'), 일꾼: 2, 일꾼문턱: 0 })), 기대);
  // 뽑기도 같은 시각 함수로 옛 줄을 빼서 대기와 같은 수를 낸다.
  const 뽑음 = 회고.뽑기({ ...옵션, 다음: 5, 출력: path.join(임시, 'out') });
  assert.deepEqual(뽑음.세션.map((x) => [x.세션.slice(0, 8), x.사람말수, x.꼴모름줄수, x.꼴모름못실은줄수]), [['7d7d7d7d', 1, 0, 0], ['7e7e7e7e', 1, 1, 1], ['7f7f7f7f', 1, 1, 1]]);
  const 마침 = 회고.마침({ ...옵션, 목록: 뽑음.목록경로, 실행: true });
  assert.deepEqual(마침.바꿈.map((x) => x.세션.slice(0, 8)), ['7d7d7d7d'], '시각이 attachment 안에 있는 옛 꼴 모름 줄은 최근 말까지 붙들지 않는다');
  assert.deepEqual(마침.건너뜀.map((x) => x.세션.slice(0, 8)).sort(), ['7e7e7e7e', '7f7f7f7f']);
  assert.deepEqual(Object.keys(JSON.parse(fs.readFileSync(진행경로, 'utf8')).파일).sort(), [경로.가]);

  // 시각 함수의 차례.
  const A = '2026-11-01T00:00:00.000Z';
  const B = '2026-11-02T00:00:00.000Z';
  const C = '2026-11-03T00:00:00.000Z';
  const 빈 = Buffer.from('{}');
  assert.equal(회고.모름시각({ timestamp: A, attachment: { timestamp: B } }, Buffer.from(`{"x":{"timestamp":"${C}"}}`)), Date.parse(A));
  assert.equal(회고.모름시각({ attachment: { timestamp: B } }, Buffer.from(`{"x":{"timestamp":"${C}"}}`)), Date.parse(B));
  assert.equal(회고.모름시각({ timestamp: '읽을 수 없음', attachment: { timestamp: B } }, 빈), Date.parse(B));
  assert.ok(Number.isNaN(회고.모름시각({ x: { timestamp: C } }, Buffer.from(`{"x":{"timestamp":"${C}"}}`))), '풀린 줄은 다른 안쪽 칸의 시각을 읽지 않는다');
  assert.equal(회고.모름시각(null, Buffer.from(`깨진 줄 "timestamp":"${C}"`)), Date.parse(C));
  assert.ok(Number.isNaN(회고.모름시각({ note: 1 }, 빈)));
});

test('발췌의 「꼴 모름 줄」은 줄마다 말씀 열쇠를 찍어(풀린 줄은 uuid와 timestamp, uuid가 없거나 풀지 못한 줄은 줄 자리) 다 실린 줄의 지적도 장부에 적을 수 있고, 읽기 시작 자리를 달리해도 같다(GA8)', (t) => {
  const 임시 = 임시폴더(t, 'unknown-key');
  const 뿌리 = path.join(임시, 'projects');
  const 진행경로 = path.join(임시, 'state', '진행.json');
  const 세션 = '8c8c8c8c-0000-0000-0000-000000000000';
  const 시작 = Date.now() - 3 * 3600000;
  const T = new Date(시작 + 60000).toISOString();
  const s = 기록짓기(세션, 시작);
  s.글(0, '안내입니다.');
  s.사람(0.5, '세션의 말');
  // 짧은 미등록 type 줄에 든 지적(검수의 재현), uuid가 없는 같은 꼴 줄, 풀리지 않는 줄.
  s.줄들.push(JSON.stringify({ type: 'voice-note', uuid: 'vn1', timestamp: T, text: '짧은 지적 하나' }));
  s.줄들.push(JSON.stringify({ type: 'voice-note', timestamp: T, text: '짧은 지적 둘' }));
  s.줄들.push('이 줄은 JSON이 아니다');
  s.글(2, '끝났습니다.');
  const 경로 = s.쓰기(뿌리);
  const 기대 = [
    sha글(`${세션}|vn1|${T}`).slice(0, 12),
    sha글(`${세션}|@${줄자리(s.줄들, 3)}|${T}`).slice(0, 12),
    sha글(`${세션}|@${줄자리(s.줄들, 4)}|`).slice(0, 12),
  ];
  assert.equal(new Set(기대).size, 3);
  const 옵션 = 기본옵션(뿌리, 진행경로, { 일꾼: 0 });
  const 대기 = 회고.대기(옵션).세션[0];
  assert.deepEqual([대기.사람말수, 대기.꼴모름수, 대기.꼴모름넘침], [1, 3, false]);
  const 열쇠들 = (글) => [...글.matchAll(/^ {2}- [^,\n]*, 말씀 열쇠 ([0-9a-f]{12}) \(원문 [\d,]+바이트, 다 실림\) · /gm)].map((m) => m[1]);
  const 뽑음 = 회고.뽑기({ ...옵션, 세션들: ['8c8c8c8c'], 출력: path.join(임시, 'out1') });
  assert.deepEqual([뽑음.세션[0].꼴모름줄수, 뽑음.세션[0].꼴모름못실은줄수], [3, 0]);
  const 글 = fs.readFileSync(path.join(임시, 'out1', '8c8c8c8c.md'), 'utf8');
  assert.deepEqual(열쇠들(글), 기대);
  assert.match(글, /- 꼴 모름 줄 3개\. 도구가 사람 말인지 가르지 못한 줄이니 아래 원문 머리를 직접 본다\. 유호님 말씀이면 그 줄의 말씀 열쇠에 차례를 붙여 장부에 적는다\n/);
  assert.ok(글.includes('짧은 지적 하나') && 글.includes('짧은 지적 둘'), '짧은 줄은 다 실린다');
  // 사람 말 절의 열쇠와 겹치지 않는다.
  assert.ok(절머리들(글).every((x) => !기대.includes(x.열쇠)));

  // 첫 꼴 모름 줄 바로 뒤에서 읽기 시작해도 나머지 둘의 열쇠는 같다.
  fs.mkdirSync(path.dirname(진행경로), { recursive: true });
  fs.writeFileSync(진행경로, JSON.stringify({ 판: 1, 파일: { [경로]: { bytes: 줄자리(s.줄들, 3) } } }));
  회고.뽑기({ ...옵션, 세션들: ['8c8c8c8c'], 출력: path.join(임시, 'out2') });
  assert.deepEqual(열쇠들(fs.readFileSync(path.join(임시, 'out2', '8c8c8c8c.md'), 'utf8')), 기대.slice(1));
});
