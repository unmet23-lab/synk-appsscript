'use strict';
// 회고 발췌 도구(tools/회고뽑기.js) 시험.
// 이 PC의 실제 세션 기록(~/.claude/projects)과 진행 기록(%LOCALAPPDATA%\synk\회고)을 읽지 않는다.
// 가짜 기록 뿌리와 진행 기록 경로를 옵션(기록뿌리 · 폴더규칙 · 진행경로)이나 환경 변수(SYNK_RETRO_PROJECTS · SYNK_RETRO_STATE)로 준다.
// 저장소의 알던줄 파일(docs/회고/알던줄.jsonl)도 읽지 않는다. 이 파일 안의 SYNK_RETRO_KNOWN을 없는 임시 경로로 덮어(CLI로 띄운
// 자식 프로세스도 process.env를 물려받는다) 가르친 종류가 없는 목록으로 돌고, 가르치는 시험만 제 임시 파일을 준다.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

process.env.SYNK_RETRO_KNOWN = path.join(os.tmpdir(), `retro-known-none-${process.pid}-${Date.now()}`, '알던줄.jsonl');
const 회고 = require('../tools/회고뽑기.js');
const { 프로젝트폴더이름 } = require('../tools/현장주입.js');
const { 공용작업본 } = require('../tools/lib/공용작업본.js');

const 저장소 = path.join(__dirname, '..');
const 도구 = path.join(저장소, 'tools', '회고뽑기.js');
// 가짜 기록을 둘 프로젝트 폴더 이름. CLI가 쓰는 기본 폴더 규칙(회고.기본폴더규칙)은 공용 작업본의 폴더 이름을 첫 접두로 안다.
// 이 저장소의 폴더 이름은 공용 작업본 안이나 D: 워크트리 자리일 때만 그 규칙에 맞는다. 일꾼 서버의 시험 자리(~/slot/N)는 그 밖에
// 있는 ~/repo의 워크트리라 맞지 않아, 이 이름으로 둔 CLI 시험 열다섯이 서버에서만 깨졌다(12-05). 이 PC와 CI에서는 두 이름 모두 맞는다.
const 기록폴더 = 프로젝트폴더이름(공용작업본(저장소));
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
    // 원: origin 칸을 통째로 줄 때(열쇠가 더 붙은 꼴 · 처음 보는 꼴). humanTurn은 앱처럼 실제 origin의 kind가 human일 때만 단다.
    대기열(분, 글, { 종류 = 'human', 모드 = 'prompt', 원uuid = 's', 원 } = {}) {
      const origin = 원 !== undefined ? { origin: 원 } : (종류 ? { origin: { kind: 종류 } } : {});
      const 사람원 = Boolean(origin.origin) && typeof origin.origin === 'object' && origin.origin.kind === 'human';
      줄들.push(JSON.stringify({
        parentUuid: `p${n}`, isSidechain: false,
        attachment: { type: 'queued_command', prompt: 글, commandMode: 모드, ...origin, ...(사람원 ? { humanTurn: true } : {}), source_uuid: 원uuid, delivery_id: 'd', timestamp: 시각(분) },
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
  s.사람(7, '하위 에이전트에게 간 말 하지마', { 곁가지: true, 종류: null }); // 앱은 곁가지 줄에 사람 표식을 달지 않는다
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
  assert.equal(목록.판, 6);
  // 목록에는 그 목록을 뽑은 도구의 지문(도구와 판독 모듈의 sha256)이 있다. 마침은 지금 도구의 지문과 같은 목록만 받는다.
  assert.match(목록.도구지문, /^[0-9a-f]{64}$/);
  assert.deepEqual(목록.막힌세션, []);
  for (const 칸 of ['꼴모름줄수', '꼴모름못실은줄수', '꼴모름머리만줄수']) assert.ok(!(칸 in 목록.세션[0]), `목록 항목에 ${칸}이 남음`);
  assert.equal(목록.세션[0].세션, 'aaaaaaaa-1111-2222-3333-444444444444');
  assert.equal(목록.세션[0].끝바이트, fs.statSync(목록.세션[0].기록).size);
  assert.equal(목록.세션[0].사람말수, 2);
  assert.equal(목록.세션[0].갈래, '영상');
  assert.ok(!fs.existsSync(진행경로), '뽑기는 진행 기록을 쓰지 않는다');
});

test('일하는 중에 친 말(대기열 첨부)도 사람 말로 세고, 같은 첨부 꼴의 알림 · 하위 에이전트 보고는 빼며, 같은 말이 두 줄로 적히면 절도 둘이다', (t) => {
  const 임시 = 임시폴더(t, 'queued');
  const 뿌리 = path.join(임시, 'projects');
  const 진행경로 = path.join(임시, 'state', '진행.json');
  const s = 기록짓기('acacacac-0000-0000-0000-000000000000', Date.now() - 3 * 3600000);
  s.글(0, '작업을 시작합니다.');
  s.사람(1, '영상 만들어줘');
  s.부름(2, 'b1', 'Bash', { command: 'python -X utf8 tools/시드림그림.py C1' });
  s.결과(2, 'b1', 'ok');
  // 식별자가 같아도 줄 사이에 상태를 두지 않으므로 두 줄을 따로 센다(12-03 설계 검토 물음 1).
  s.대기열(3, '그리고 자막은 빼줘', { 원uuid: 'send-1' });
  s.사람(3.2, '그리고 자막은 빼줘', { 기타: { uuid: 'send-1' } });
  s.대기열(3.3, '<task-notification>배경 작업 끝</task-notification>', { 종류: 'task-notification', 모드: 'task-notification' });
  s.대기열(3.4, '<agent-message from="a1">[Subagent hand-back] 하위 에이전트 보고</agent-message>', { 종류: 'peer' });
  s.대기열(3.5, '<system-reminder>연결된 세션 알림</system-reminder>', { 종류: null });
  s.부름(4, 'e1', 'Edit', { file_path: `C:\\fake\\SYNK-appsscript\\${편.replace(/\//g, '\\')}\\자막.json` });
  s.글(5, '자막을 뺐습니다.');
  s.쓰기(뿌리);
  const 옵션 = 기본옵션(뿌리, 진행경로);

  assert.equal(회고.대기(옵션).세션[0].사람말수, 3);
  const r = 회고.뽑기({ ...옵션, 세션들: ['acacacac'], 출력: path.join(임시, 'out') });
  assert.equal(r.세션[0].사람말수, 3);
  const 글 = fs.readFileSync(path.join(임시, 'out', 'acacacac.md'), 'utf8');
  for (const 섞이면안됨 of ['배경 작업 끝', '하위 에이전트 보고', '연결된 세션 알림']) assert.ok(!글.includes(섞이면안됨), `${섞이면안됨}이(가) 섞임`);
  const [토막1, 토막2, 토막3] = 글.split(/^## /m).slice(1);
  assert.match(토막1, /> 영상 만들어줘/);
  assert.match(토막1, /- Bash python -X utf8 tools\/시드림그림\.py C1/);
  assert.match(토막2, /\*\*사람 말\*\*\n> 그리고 자막은 빼줘/);
  assert.match(토막2, /\*\*직전 AI 글\*\*[^\n]*\n> 작업을 시작합니다/);
  assert.match(토막3, /\*\*사람 말\*\*\n> 그리고 자막은 빼줘/);
  assert.match(토막3, /\*\*직후 AI 글\*\*[^\n]*\n> 자막을 뺐습니다/);
  assert.match(토막3, /- Edit docs\/마케팅\/LAB_테스트_20261201\/자막\.json/);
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

test('D:로 돌린 Claude 임시 자리(12-25)도 (scratchpad)로 줄이고 고친 파일에 넣지 않는다', (t) => {
  const 임시 = 임시폴더(t, 'did-d');
  const 뿌리 = path.join(임시, 'projects');
  const 진행경로 = path.join(임시, 'state', '진행.json');
  const s = 기록짓기('aeaeaeae-0000-0000-0000-000000000000', Date.now() - 3 * 3600000);
  s.사람(0, '이거 고쳐서 올려줘');
  s.부름(1, 'w1', 'Write', { file_path: 'D:\\SYNK-local\\Temp\\claude\\s\\123456789012\\scratchpad\\커밋메시지.txt', content: 'x' });
  s.부름(2, 'b1', 'Bash', { command: 'S="/d/SYNK-local/Temp/claude/s/123456789012/scratchpad"; node tools/바로올리기.js docs/a.md -F "$S/커밋메시지.txt" --실행' });
  s.부름(3, 'w2', 'Write', { file_path: 'D:\\SYNK-local\\Temp\\claude\\낱개.txt', content: 'x' });
  s.부름(4, 'e1', 'Edit', { file_path: 'D:\\SYNK-worktrees\\SYNK-appsscript\\busy-hopper-a5b873\\docs\\a.md' });
  s.쓰기(뿌리);
  회고.뽑기({ ...기본옵션(뿌리, 진행경로), 세션들: ['aeaeaeae'], 출력: path.join(임시, 'out') });
  const 글 = fs.readFileSync(path.join(임시, 'out', 'aeaeaeae.md'), 'utf8');
  assert.match(글, /- Write \(scratchpad\)\/커밋메시지\.txt/);
  assert.match(글, /- Bash node tools\/바로올리기\.js docs\/a\.md -F "\$S\/커밋메시지\.txt" --실행/);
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
  const 폴더 = 기록폴더;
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

function 가짜환경(뿌리, 진행경로, 덧환경 = {}) {
  const env = { ...process.env, SYNK_RETRO_PROJECTS: 뿌리, SYNK_RETRO_STATE: 진행경로, ...덧환경 };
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

test('첨부와 사용자 줄에 같은 말이 적히면 식별자가 같든 다르든 없든 줄마다 따로 센다(줄 사이 상태 없음)', (t) => {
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
  s.사람(19, '끝 장면을 늘려줘', { 기타: { uuid: 'send-1' } }); // 같은 식별자여도 따로
  s.글(20, '늘렸습니다.');
  s.사람(21, '로고를 크게', { 기타: { uuid: 'send-2' } });
  s.대기열(21.2, '로고를 크게', { 원uuid: 'send-2' }); // 사용자 줄 → 첨부 순서, 같은 식별자여도 따로
  s.글(22, '키웠습니다.');
  s.쓰기(뿌리);
  const 옵션 = 기본옵션(뿌리, 진행경로);

  assert.equal(회고.대기(옵션).세션[0].사람말수, 12);
  const r = 회고.뽑기({ ...옵션, 세션들: ['5d5d5d5d'], 출력: path.join(임시, 'out') });
  assert.equal(r.세션[0].사람말수, 12);
  const 글 = fs.readFileSync(path.join(임시, 'out', '5d5d5d5d.md'), 'utf8');
  const 셈 = (말) => 글.split(/^## /m).slice(1).filter((x) => x.includes(`**사람 말**\n> ${말}\n`)).length;
  assert.equal(셈('자막이 너무 커'), 2);
  assert.equal((글.match(/\*\*사람 말\*\* \(그림 1장\)/g) || []).length, 2);
  assert.equal(셈('색은 그대로 둬'), 2);
  assert.equal(셈('배경을 밝게'), 2);
  assert.equal(셈('끝 장면을 늘려줘'), 2);
  assert.equal(셈('로고를 크게'), 2);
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

test('캐시로 이어 훑어도 앞 범위에서 넘겨받을 상태가 없어, 전체를 훑을 때와 뽑기와 같은 수를 낸다', (t) => {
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

  // 같은 입력이 사용자 줄로도 적혀 덧붙는다(첨부의 source_uuid = 사용자 줄의 uuid). 줄마다 따로 센다.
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
  assert.deepEqual(셈(이어).sort(), [2, 3]);
  const 전체 = 회고.대기({ ...옵션, 캐시쓰기: false, 진행경로: path.join(임시, 'state2', '진행.json') });
  assert.deepEqual(셈(전체).sort(), [2, 3]);
  const 뽑음 = 회고.뽑기({ ...옵션, 세션들: ['6f6f6f61'], 출력: path.join(임시, 'out') });
  assert.equal(뽑음.세션[0].사람말수, 3);

  // 일꾼 스레드 둘이 나눠 이어 훑어도 같다.
  덧붙이기(1, 2.8);
  const 덧 = 기록짓기(세션들[0], Date.now() - 2.8 * 3600000);
  덧.사람(0, '셋째 말');
  fs.appendFileSync(경로[0], 덧.글모음());
  const 일꾼 = 회고.대기({ ...옵션, 일꾼: 2, 일꾼문턱: 0 });
  assert.equal(일꾼.훑기.일꾼결과, 2);
  assert.deepEqual(셈(일꾼).sort(), [3, 4]);
  assert.deepEqual(셈(회고.대기({ ...옵션, 캐시쓰기: false, 진행경로: path.join(임시, 'state3', '진행.json') })).sort(), [3, 4]);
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

test('origin이 human이고 다른 칸이 붙은 줄은 말씀으로 싣고 칸 이름을 대기에 보이며, 처음 보는 kind의 줄은 세션을 막아 무인으로도 넘기지 않는다', (t) => {
  const 임시 = 임시폴더(t, 'origin-shape');
  const 뿌리 = path.join(임시, 'projects');
  const 진행경로 = path.join(임시, 'state', '진행.json');
  const 폴더 = 기록폴더;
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
  더함.사람(3, '열쇠가 하나 더 붙은 말', { 기타: { origin: { kind: 'human', source: 'app', device: 'desk' } } });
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
  const 셈 = (r) => Object.fromEntries(r.세션.map((x) => [x.세션.slice(0, 8), [x.사람말수, x.모름수, x.막힘, x.무인]]));
  const 기대 = {
    '0a0a0a01': [0, 0, false, true],
    '0a0a0a02': [1, 0, false, false], // kind가 human이면 다른 칸이 붙어도 말씀이다
    '0a0a0a03': [1, 0, false, false],
    '0a0a0a04': [0, 1, true, false], // 처음 보는 kind는 막는다
    '0a0a0a05': [0, 1, true, false],
    '0a0a0a06': [2, 0, false, false],
  };
  const r = 회고.대기(옵션);
  assert.deepEqual(셈(r), 기대);
  assert.deepEqual([r.합계.대기, r.합계.사람있음, r.합계.무인, r.합계.막힘, r.합계.모름줄, r.합계.사람말], [6, 3, 1, 2, 2, 4]);
  // 덧붙은 칸 이름(값은 싣지 않는다)과 모르는 줄의 까닭 · 이름.
  const 줄 = (k) => r.세션.find((x) => x.세션.startsWith(k));
  assert.deepEqual(줄('0a0a0a02').덧칸, [{ 이름: 'source', 수: 1 }]);
  assert.deepEqual(줄('0a0a0a03').덧칸, [{ 이름: 'device', 수: 1 }, { 이름: 'source', 수: 1 }]);
  assert.deepEqual(줄('0a0a0a01').덧칸, []);
  assert.deepEqual([줄('0a0a0a04').모름까닭, 줄('0a0a0a04').모름이름], [{ 원: 1 }, [{ 까닭: '원', 이름: 'voice', 수: 1 }]]);
  assert.deepEqual([줄('0a0a0a05').모름까닭, 줄('0a0a0a05').모름이름], [{ 원: 1 }, [{ 까닭: '원', 이름: 'dictation', 수: 1 }]]);
  assert.deepEqual(r.합계.모름이름, [{ 까닭: '원', 이름: 'dictation', 수: 1 }, { 까닭: '원', 이름: 'voice', 수: 1 }]);
  // 차례: 막히지 않은 말 있는 세션 → 막힌 세션 → 무인.
  assert.deepEqual(r.세션.map((x) => (x.막힘 ? '막힘' : x.무인 ? '무인' : '말')), ['말', '말', '말', '막힘', '막힘', '무인']);
  // 캐시로 다시 세도, 일꾼 스레드로 나눠 세도 같다.
  assert.deepEqual(셈(회고.대기(옵션)), 기대);
  assert.deepEqual(셈(회고.대기({ ...옵션, 캐시쓰기: false, 진행경로: path.join(임시, 'state2', '진행.json'), 일꾼: 2, 일꾼문턱: 0 })), 기대);

  // CLI 대기는 막힌 세션과 까닭 · 이름을 보이고 말 내용은 찍지 않는다.
  const 돌림 = 가짜환경(뿌리, 진행경로);
  const 글 = 돌림('대기');
  assert.equal(글.status, 0, 글.stderr);
  assert.match(글.stdout, /합계: 대기 6개 · 사람 말 있음 3개\(영상 1개, 말 4개\) · 무인 1개 · 막힘 2개 · 안 읽은/);
  assert.match(글.stdout, /\n {2}막힌 세션 2개 · 모르는 줄 2줄\(처음 보는 origin 2; 이름 원 dictation 1, 원 voice 1\) · 가장 오래 막힌 날 0일\n/);
  assert.match(글.stdout, /\n {2}origin에 덧붙은 칸: source 2, device 1\n/);
  assert.match(글.stdout, /막힘 0a0a0a04-[^\n]*모르는 줄 1줄\(처음 보는 origin 1; 이름 원 voice 1\) {2}사람 말 0/);
  assert.ok(!/처음 보는 종류의 말|열쇠 차례가 바뀐 말|처음 보는 꼴로 친 말|desk/.test(글.stdout), '대기 출력에 말이나 칸 값이 찍힘');
  const 제이슨 = JSON.parse(돌림('대기', '--json').stdout);
  assert.equal(제이슨.합계.막힘, 2);
  assert.equal(제이슨.세션.find((x) => x.세션.startsWith('0a0a0a04')).모름수, 1);
  assert.ok(!/desk|"app"/.test(JSON.stringify(제이슨)), '--json에 칸 값이 찍힘');

  // 마침 --무인은 미리 보기와 실행 모두 무인 세션만 넘기고, 막힌 세션은 까닭과 함께 건너뛴다.
  const 미리 = 회고.마침({ ...옵션, 무인: true });
  assert.deepEqual(미리.바꿈.map((x) => x.세션.slice(0, 8)), ['0a0a0a01']);
  const 막힘까닭 = '모르는 줄 1개(처음 보는 origin 1). 막힌 세션이라 넘기지 않고 대기에 남긴다';
  assert.deepEqual(미리.건너뜀.map((x) => [x.세션.slice(0, 8), x.까닭]).sort(), [['0a0a0a04', 막힘까닭], ['0a0a0a05', 막힘까닭]]);
  assert.ok(!fs.existsSync(진행경로));
  const cli = 돌림('마침', '--무인', '--실행');
  assert.equal(cli.status, 0, cli.stderr);
  assert.match(cli.stdout, /적음 · 기록 1개 · 건너뜀 2개\n/);
  assert.deepEqual(Object.keys(JSON.parse(fs.readFileSync(진행경로, 'utf8')).파일), [경로['1']], '무인 세션만 적는다');
  assert.deepEqual(Object.keys(셈(회고.대기(옵션))).sort(), ['0a0a0a02', '0a0a0a03', '0a0a0a04', '0a0a0a05', '0a0a0a06'], '막힌 세션은 대기에 남는다');

  // 뽑기 --다음은 막힌 세션을 고르지 않는다. 다른 칸이 붙은 human 줄은 말씀으로 실린다.
  const 뽑음 = 회고.뽑기({ ...옵션, 다음: 10, 출력: path.join(임시, 'out') });
  assert.deepEqual(뽑음.세션.map((x) => [x.세션.slice(0, 8), x.사람말수]).sort(), [['0a0a0a02', 1], ['0a0a0a03', 1], ['0a0a0a06', 2]]);
  assert.deepEqual(뽑음.막힌세션, []);
  const 발췌 = (k) => fs.readFileSync(path.join(임시, 'out', `${k}.md`), 'utf8');
  assert.match(발췌('0a0a0a02'), /\*\*사람 말\*\*\n> 열쇠 차례가 바뀐 말/);
  assert.match(발췌('0a0a0a03'), /\*\*사람 말\*\*\n> 열쇠가 하나 더 붙은 말/);
  for (const k of ['0a0a0a04', '0a0a0a05']) assert.ok(!fs.existsSync(path.join(임시, 'out', `${k}.md`)), `${k}: 막힌 세션의 발췌를 썼다`);
});

test('무인은 모든 줄을 알아본 세션뿐이다: 열쇠 차례를 바꾼 줄 · 띄어 쓴 줄은 풀어서 말로 세고, 처음 보는 맨 위 type · 엉뚱한 자리의 사람 표식 · 풀리지 않는 줄 · 처음 보는 첨부가 있으면 막는다', (t) => {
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
    s.사람(0.2, '곁가지 사람 말', { 곁가지: true, 종류: null }); // 앱은 곁가지 줄에 사람 표식을 달지 않는다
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
    for (const 종류 of 회고.알던기록종류) s.줄들.push(JSON.stringify({ type: 종류, sessionId: id, ...(종류 === 'api-request-blob' ? { blob: 'x'.repeat(5000) } : {}) }));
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
    // 처음 보는 맨 위 type에 사람 표식(사용자 줄이 아닌 줄의 표식은 모르는 줄이다)
    4: `{"parentUuid":"p","isSidechain":false,"promptId":"q","type":"user-voice","message":{"role":"user","content":"처음 보는 type의 말"},"timestamp":"${시각(6)}","origin":{"kind":"human"}}`,
    // 처음 보는 기록용 type, JSON이 아닌 줄
    5: [`{"type":"voice-note","sessionId":"x","text":"알던 종류가 아닌 줄의 말"}`, '이 줄은 JSON이 아니다'],
    // 처음 보는 첨부
    6: `{"parentUuid":"p","isSidechain":false,"attachment":{"type":"voice_input","prompt":"처음 보는 첨부의 말"},"type":"attachment","timestamp":"${시각(6)}"}`,
  };
  for (const k of ['1', '2', '3', '4', '5', '6']) {
    const s = 바탕(`0b0b0b0${k}-0000-0000-0000-000000000000`);
    for (const 줄 of [].concat(덧줄[k] || [])) s.줄들.push(줄);
    경로[k] = s.쓰기(뿌리);
  }
  const 옵션 = 기본옵션(뿌리, 진행경로, { 일꾼: 0 });
  const 셈 = (r) => Object.fromEntries(r.세션.map((x) => [x.세션.slice(0, 8), [x.사람말수, x.모름수, x.무인]]));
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
  assert.deepEqual(r.세션.find((x) => x.세션.startsWith('0b0b0b04')).모름이름, [{ 까닭: '표식', 이름: 'user-voice', 수: 1 }]);
  assert.deepEqual(r.세션.find((x) => x.세션.startsWith('0b0b0b05')).모름이름, [{ 까닭: '깨짐', 이름: '', 수: 1 }, { 까닭: '종류', 이름: 'voice-note', 수: 1 }]);
  // 바탕의 줄은 하나하나 풀어 가르면 모두 알던 줄이다(빈 줄과 NUL 줄은 건넌다).
  for (const 줄 of fs.readFileSync(경로['1'], 'utf8').split('\n').slice(0, -1)) {
    const 판 = 회고.줄가르기(Buffer.from(줄));
    assert.notEqual(판.종류, '모름', `${줄.slice(0, 80)}: ${판.까닭} ${판.이름}`);
  }

  const 미리 = 회고.마침({ ...옵션, 무인: true });
  const 실행 = 회고.마침({ ...옵션, 무인: true, 실행: true });
  // 건너뜀 까닭은 모르는 줄 수와 까닭별 수다(GB6).
  const 까닭 = (s) => `모르는 줄 ${s}. 막힌 세션이라 넘기지 않고 대기에 남긴다`;
  for (const x of [미리, 실행]) {
    assert.deepEqual(x.바꿈.map((y) => y.세션.slice(0, 8)), ['0b0b0b01']);
    assert.deepEqual(x.건너뜀.map((y) => [y.세션.slice(0, 8), y.까닭]).sort(), [
      ['0b0b0b04', 까닭('1개(사람 표식이 엉뚱한 자리에 선 줄 1)')],
      ['0b0b0b05', 까닭('2개(객체로 풀리지 않는 줄 1, 처음 보는 맨 위 type 1)')],
      ['0b0b0b06', 까닭('1개(처음 보는 첨부 종류 1)')],
    ]);
  }
  assert.deepEqual(Object.keys(JSON.parse(fs.readFileSync(진행경로, 'utf8')).파일), [경로['1']], '알던 줄만 있는 세션만 적는다');

  // 열쇠 차례를 바꾼 줄과 띄어 쓴 줄의 말은 발췌에 실린다.
  회고.뽑기({ ...옵션, 세션들: ['0b0b0b02', '0b0b0b03'], 출력: path.join(임시, 'out') });
  assert.match(fs.readFileSync(path.join(임시, 'out', '0b0b0b02.md'), 'utf8'), /> 열쇠 차례를 바꾼 줄의 말/);
  assert.match(fs.readFileSync(path.join(임시, 'out', '0b0b0b03.md'), 'utf8'), /> 띄어 쓴 줄의 말/);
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

test('마침 --무인은 대기가 센 범위의 지문을 그 읽기에서 얻어 잠금 안에서 대조하고, 그사이 내용이 바뀐 세션은 넘기지 않는다', (t) => {
  const 임시 = 임시폴더(t, 'unattended-hash');
  const 뿌리 = path.join(임시, 'projects');
  const 진행경로 = path.join(임시, 'state', '진행.json');
  const 시작 = Date.now() - 3 * 3600000;
  const 짓기 = (id) => {
    const s = 기록짓기(`${id}-0000-0000-0000-000000000000`, 시작);
    s.사람(0, '<task-notification>끝</task-notification>', { 종류: 'task-notification' });
    // 다른 세션이 보낸 말(origin peer). 같은 길이로 kind만 human으로 바뀌면 사람 말이 된다.
    s.사람(1, '다른 세션의 말이던 줄', { 종류: 'peer', 기타: { pad: 'xx' } });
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

  // 잠금을 얻는 순간 가의 origin kind를 같은 길이로 human으로 바꿔 사람 말이 생긴다(크기와 줄 끝 자리는 그대로).
  const 원open = fs.openSync;
  let 끼움 = false;
  fs.openSync = function 열기(p, flag, ...나머지) {
    if (!끼움 && flag === 'wx' && String(p).endsWith('.lock')) {
      끼움 = true;
      const 원 = fs.readFileSync(경로.가, 'utf8');
      const 새 = 원.replace('"kind":"peer"', '"kind":"human"').replace('"pad":"xx"', '"pad":"x"');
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
  항목('5b5b5b5b').끝바이트 = String(항목('5b5b5b5b').끝바이트); // 끝바이트가 정수가 아님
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

test('대기의 사람이 읽는 출력은 막힌 세션 줄과 합계 아래 막힌 세션 줄에 모르는 줄의 까닭별 수와 이름을 붙이고, --json에도 같은 칸을 둔다(줄 내용은 찍지 않는다)', (t) => {
  const 임시 = 임시폴더(t, 'reason-counts');
  const 뿌리 = path.join(임시, 'projects');
  const 진행경로 = path.join(임시, 'state', '진행.json');
  const 폴더 = 기록폴더;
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
  const 줄 = (k) => 제이슨.세션.find((x) => x.세션.startsWith(k));
  assert.deepEqual([줄('8a8a8a8a').막힘, 줄('8a8a8a8a').모름수, 줄('8a8a8a8a').모름까닭], [true, 2, { 첨부: 1, 깨짐: 1 }]);
  assert.deepEqual(줄('8a8a8a8a').모름이름, [{ 까닭: '깨짐', 이름: '', 수: 1 }, { 까닭: '첨부', 이름: 'voice_input', 수: 1 }]);
  assert.deepEqual([줄('8b8b8b8b').막힘, 줄('8b8b8b8b').사람말수, 줄('8b8b8b8b').모름까닭], [true, 1, { 종류: 1 }]);
  assert.equal(typeof 줄('8a8a8a8a').첫모름자리, 'number');
  assert.equal(줄('8a8a8a8a').첫모름시각, new Date(시작 + 60000).toISOString(), '시각을 읽은 모르는 줄 가운데 가장 이른 시각');
  assert.deepEqual([제이슨.합계.막힘, 제이슨.합계.모름줄, 제이슨.합계.모름까닭], [2, 3, { 첨부: 1, 깨짐: 1, 종류: 1 }]);
  const 글 = 돌림('대기', '--조용', '0');
  assert.equal(글.status, 0, 글.stderr);
  assert.match(글.stdout, /막힘 8a8a8a8a-0000-0000-0000-000000000000 {2}모르는 줄 2줄\(객체로 풀리지 않는 줄 1, 처음 보는 첨부 종류 1; 이름 깨짐 1, 첨부 voice_input 1\) {2}사람 말 0 {2}기다림/);
  assert.match(글.stdout, /막힘 8b8b8b8b-0000-0000-0000-000000000000 {2}모르는 줄 1줄\(처음 보는 맨 위 type 1; 이름 종류 voice-note 1\) {2}사람 말 1 {2}기다림/);
  assert.match(글.stdout, / · 막힘 2개 · 안 읽은/);
  assert.match(글.stdout, /\n {2}막힌 세션 2개 · 모르는 줄 3줄\(객체로 풀리지 않는 줄 1, 처음 보는 첨부 종류 1, 처음 보는 맨 위 type 1; 이름 깨짐 1, 첨부 voice_input 1, 종류 voice-note 1\) · 가장 오래 막힌 날 0일\n/);
  assert.match(글.stdout, /사람 말 있음 0개/, '막힌 세션의 말은 사람 말 있음으로 세지 않는다');
  assert.ok(!/낯선 첨부의 글|낯선 줄의 글|나 세션의 말|JSON이 아니다/.test(글.stdout), '대기 출력에 줄 내용이 찍힘');
});

// ── GPT 여섯째 검수(회고뽑기 여섯째 판, origin-roles-20261203-f)가 짚은 것 ─────────────

/** 기록 줄 배열에서 i번째 줄이 시작하는 바이트 자리(쓰기()처럼 줄마다 줄바꿈을 붙인다고 보고). */
const 줄자리 = (줄들, i) => Buffer.byteLength(줄들.slice(0, i).map((l) => `${l}\n`).join(''));
/** 발췌에서 그 말이 「사람 말」로 실린 절의 수. */
const 절셈 = (글, 말) => 글.split(/^## /m).slice(1).filter((x) => new RegExp(`\\*\\*사람 말\\*\\*[^\\n]*\\n> ${말}\\n`).test(x)).length;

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

test('모르는 줄의 시각은 맨 위 timestamp → attachment.timestamp 차례로 읽어, 시각이 attachment 안에만 있는 옛 줄은 세션을 막지 않고, 다른 안쪽 칸에만 시각이 있거나 시각이 없거나 풀리지 않는 줄은 막는다(GA6)', (t) => {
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
  // 가: 16일 전 시각이 attachment.timestamp에만 있는 처음 보는 첨부와 최근 사람 말(검수의 재현). --일수 밖이라 세지 않는다.
  // 나: 맨 위에도 attachment에도 시각이 없고 줄 안의 다른 칸에만 16일 전 시각이 있는 처음 보는 type의 줄.
  //     안쪽 칸의 시각은 그 줄이 적힌 때가 아닐 수 있으니(옛 글을 품은 새 줄) 그것으로 기간 밖이라 치지 않고 막는다.
  // 다: 시각이 하나도 없는 처음 보는 type의 줄은 기간을 알 수 없으니 막는다.
  const 경로 = {
    가: 짓기('7d7d7d7d-0000-0000-0000-000000000000', JSON.stringify({ parentUuid: 'p', isSidechain: false, attachment: { type: 'voice_input', timestamp: 옛, prompt: '옛 첨부' }, type: 'attachment', uuid: 'v1' }), '가의 최근 말'),
    나: 짓기('7e7e7e7e-0000-0000-0000-000000000000', JSON.stringify({ type: 'voice-memo', uuid: 'v2', meta: { timestamp: 옛 }, note: '옛 메모' }), '나의 최근 말'),
    다: 짓기('7f7f7f7f-0000-0000-0000-000000000000', JSON.stringify({ type: 'voice-memo', uuid: 'v3', note: '시각 없는 메모' }), '다의 최근 말'),
  };
  const 옵션 = 기본옵션(뿌리, 진행경로, { 일꾼: 0 });
  const 셈 = (r) => r.세션.map((x) => [x.세션.slice(0, 8), x.사람말수, x.모름수, x.막힘]);
  const 기대 = [['7d7d7d7d', 1, 0, false], ['7e7e7e7e', 1, 1, true], ['7f7f7f7f', 1, 1, true]];
  assert.deepEqual(셈(회고.대기(옵션)), 기대);
  assert.deepEqual(셈(회고.대기({ ...옵션, 캐시쓰기: false, 진행경로: path.join(임시, 'state2', '진행.json'), 일꾼: 2, 일꾼문턱: 0 })), 기대);
  // 뽑기도 같은 시각 함수로 옛 줄을 뺀다. --다음은 막힌 세션을 고르지 않고, 직접 준 세션은 이 읽기에서 막힘을 정한다.
  const 뽑음 = 회고.뽑기({ ...옵션, 다음: 5, 출력: path.join(임시, 'out') });
  assert.deepEqual([뽑음.세션.map((x) => [x.세션.slice(0, 8), x.사람말수]), 뽑음.막힌세션], [[['7d7d7d7d', 1]], []]);
  const 직접 = 회고.뽑기({ ...옵션, 세션들: ['7d7d7d7d', '7e7e7e7e', '7f7f7f7f'], 일수: 14, 일수지정: true, 출력: path.join(임시, 'out2') });
  assert.deepEqual(직접.세션.map((x) => x.세션.slice(0, 8)), ['7d7d7d7d']);
  assert.deepEqual(직접.막힌세션.map((x) => [x.세션.slice(0, 8), x.모름수, x.모름까닭]), [['7e7e7e7e', 1, { 종류: 1 }], ['7f7f7f7f', 1, { 종류: 1 }]]);
  // --일수 없이 직접 준 세션은 기간을 따지지 않으니 옛 모르는 줄도 세어 막는다(더 막는 쪽).
  const 기간없이 = 회고.뽑기({ ...옵션, 세션들: ['7d7d7d7d'], 출력: path.join(임시, 'out3') });
  assert.deepEqual([기간없이.세션.length, 기간없이.막힌세션.map((x) => x.세션.slice(0, 8))], [0, ['7d7d7d7d']]);
  const 마침 = 회고.마침({ ...옵션, 목록: 뽑음.목록경로, 실행: true });
  assert.deepEqual(마침.바꿈.map((x) => x.세션.slice(0, 8)), ['7d7d7d7d'], '시각이 attachment 안에 있는 옛 모르는 줄은 최근 말까지 붙들지 않는다');
  assert.deepEqual(Object.keys(JSON.parse(fs.readFileSync(진행경로, 'utf8')).파일).sort(), [경로.가]);

  // 시각 함수의 차례. 풀지 못한 줄(null)은 시각이 없다(줄 바이트에서 시각 글을 찾지 않는다).
  // 12-04부터 이 함수의 이름은 줄시각이고, 모르는 줄뿐 아니라 모든 줄의 시각을 이 함수로 읽는다(아홉째 판 GA7).
  const A = '2026-11-01T00:00:00.000Z';
  const B = '2026-11-02T00:00:00.000Z';
  const C = '2026-11-03T00:00:00.000Z';
  assert.equal(회고.줄시각({ timestamp: A, attachment: { timestamp: B } }), Date.parse(A));
  assert.equal(회고.줄시각({ attachment: { timestamp: B } }), Date.parse(B));
  assert.equal(회고.줄시각({ timestamp: '읽을 수 없음', attachment: { timestamp: B } }), Date.parse(B));
  assert.ok(Number.isNaN(회고.줄시각({ x: { timestamp: C } })), '다른 안쪽 칸의 시각을 읽지 않는다');
  assert.ok(Number.isNaN(회고.줄시각(null)));
  assert.ok(Number.isNaN(회고.줄시각({ note: 1 })));
  assert.equal(회고.줄가르기(Buffer.from(`깨진 줄 "timestamp":"${C}"`)).o, null);
});

// ── 여덟째 판: 푼 값 하나로 가르기와 막힘(12-03 설계 검토 물음 2) ─────────────────────

/** 안내 답 · 주어진 줄(글 하나나 글 배열) · 답으로 된 세션 기록을 쓴다. CLI로 돌릴 세션은 폴더에 이 저장소의 프로젝트 폴더 이름을 준다. */
function 줄든세션(뿌리, id, 시작, 줄들, 폴더 = 접두) {
  const s = 기록짓기(id, 시작);
  s.글(0, '안내입니다.');
  for (const 줄 of [].concat(줄들)) s.줄들.push(줄);
  s.글(2, '반영했습니다.');
  return s.쓰기(뿌리, 폴더);
}

/**
 * 대기(캐시 씀) · 대기(캐시로 다시) · 대기(캐시 없이 새로, 일꾼 스레드 둘)의 세션별 [사람말수, 모름수, 막힘, 무인]이 같은지 보고
 * 첫 대기와 그 셈을 돌려준다. 새로 읽기는 지문 옵션(캐시를 쓰지 않는다)으로 한다.
 */
function 세셈(옵션) {
  const 셈 = (r) => Object.fromEntries(r.세션.map((x) => [x.세션.slice(0, 8), [x.사람말수, x.모름수, x.막힘, x.무인]]));
  const 첫 = 회고.대기(옵션);
  assert.deepEqual(셈(회고.대기(옵션)), 셈(첫), '캐시로 다시 센 수가 다르다');
  assert.deepEqual(셈(회고.대기({ ...옵션, 지문: true, 캐시쓰기: false, 일꾼: 2, 일꾼문턱: 0 })), 셈(첫), '일꾼 스레드로 새로 센 수가 다르다');
  return { r: 첫, 셈: 셈(첫) };
}

test('물음 2의 첫 표: 겹친 열쇠 · 이스케이프된 열쇠 · 다른 칸에 든 바이트로 빠른 길이 놓치던 일곱 줄과 견주는 줄은 모두 푼 값대로 사람 말이 되어, 무인으로 넘어가지 않고 발췌에 실린다', (t) => {
  const 임시 = 임시폴더(t, 'parse-gaps');
  const 뿌리 = path.join(임시, 'projects');
  const 진행경로 = path.join(임시, 'state', '진행.json');
  const 시작 = Date.now() - 3 * 3600000;
  const ts = new Date(시작 + 60000).toISOString();
  const 알던첨부 = [...회고.알던첨부종류].find((k) => k !== 'queued_command');
  const 몸 = (말) => `"message":{"role":"user","content":"${말}"},"uuid":"u1","timestamp":"${ts}"`;
  // [말, 줄 짓기]. 줄은 손으로 적은 JSON 글이다. 겹친 열쇠는 JSON.parse에서 마지막 값이 이긴다.
  const 표 = [
    ['답 type 뒤에 사용자 type이 한 번 더', (m) => `{"parentUuid":"p","isSidechain":false,"type":"assistant",${몸(m)},"origin":{"kind":"human"},"type":"user"}`],
    ['곁가지 참 뒤에 거짓이 한 번 더', (m) => `{"parentUuid":"p","isSidechain":true,"type":"user",${몸(m)},"origin":{"kind":"human"},"isSidechain":false}`],
    ['다른 칸에 도구 결과 바이트', (m) => `{"parentUuid":"p","isSidechain":false,"type":"user",${몸(m)},"toolUseResult":{"content":[{"tool_use_id":"t1","type":"tool_result","content":"ok"}]},"origin":{"kind":"human"}}`],
    ['이스케이프로 적은 origin 열쇠', (m) => `{"parentUuid":"p","isSidechain":false,"type":"user",${몸(m)},"or\\u0069gin":{"kind":"human"}}`],
    ['기록용 type 뒤에 사용자 type', (m) => `{"type":"queue-operation","parentUuid":"p","isSidechain":false,${몸(m)},"origin":{"kind":"human"},"type":"user"}`],
    ['알던 첨부 뒤에 대기열 첨부', (m) => `{"parentUuid":"p","isSidechain":false,"attachment":{"type":"${알던첨부}","content":"값"},"type":"attachment","uuid":"q1","timestamp":"${ts}","attachment":{"type":"queued_command","prompt":"${m}","commandMode":"prompt","origin":{"kind":"human"},"humanTurn":true}}`],
    ['system type 뒤에 사용자 type', (m) => `{"parentUuid":"p","isSidechain":false,"type":"system",${몸(m)},"origin":{"kind":"human"},"type":"user"}`],
    // 견주는 줄: origin이 알림으로 한 번, 사람으로 한 번 더 적혔다.
    ['알림 원 뒤에 사람 원', (m) => `{"parentUuid":"p","isSidechain":false,"type":"user","origin":{"kind":"task-notification"},${몸(m)},"origin":{"kind":"human"}}`],
    // 끝 열쇠에 이스케이프된 따옴표가 있어 바이트로는 "type":"assistant"가 보이는 줄.
    ['따옴표가 든 열쇠가 끝에', (m) => `{"parentUuid":"p","isSidechain":false,"type":"user",${몸(m)},"origin":{"kind":"human"},"legacy\\"type":"assistant"}`],
  ];
  const 아이디 = (i) => `0c0c0c${String(i + 1).padStart(2, '0')}-0000-0000-0000-000000000000`;
  표.forEach(([말, 짓], i) => {
    const 줄 = 짓(말);
    const 판 = 회고.줄가르기(Buffer.from(줄));
    assert.deepEqual([판.종류, 판.말 && 판.말.글], ['사람말', 말], `${i + 1}번 줄`);
    줄든세션(뿌리, 아이디(i), 시작, 줄);
  });
  const 옵션 = 기본옵션(뿌리, 진행경로, { 일꾼: 0 });
  const { 셈 } = 세셈(옵션);
  assert.deepEqual(셈, Object.fromEntries(표.map((_, i) => [아이디(i).slice(0, 8), [1, 0, false, false]])));
  const 마 = 회고.마침({ ...옵션, 무인: true, 실행: true });
  assert.deepEqual([마.바꿈.length, fs.existsSync(진행경로)], [0, false], '사람 말이 있는 세션을 무인으로 넘겼다');
  const 뽑음 = 회고.뽑기({ ...옵션, 다음: 20, 출력: path.join(임시, 'out') });
  assert.deepEqual([뽑음.세션.length, 뽑음.막힌세션.length], [표.length, 0]);
  표.forEach(([말], i) => {
    const 글 = fs.readFileSync(path.join(임시, 'out', `${아이디(i).slice(0, 8)}.md`), 'utf8');
    assert.equal(절셈(글, 말), 1, `${i + 1}번 세션의 발췌에 말이 한 절로 실리지 않았다`);
  });
});

test('물음 2의 둘째 표: 사람 표식이 선 줄은 말씀 · 걸러냄 · 모르는 줄 가운데 하나가 되고(둘째 표식만 선 줄은 막고 압축 요약은 건넌다), 모르는 줄이 든 세션은 막혀 마침 --무인 --실행이 넘기지 않는다', (t) => {
  const 임시 = 임시폴더(t, 'marker-table');
  const 뿌리 = path.join(임시, 'projects');
  const 진행경로 = path.join(임시, 'state', '진행.json');
  const 시작 = Date.now() - 3 * 3600000;
  const ts = new Date(시작 + 60000).toISOString();
  const 사용자 = (덧 = {}, 빼기 = []) => {
    const o = { parentUuid: 'p', isSidechain: false, promptId: 'q', type: 'user', message: { role: 'user', content: '표의 말' }, uuid: 'u1', timestamp: ts, origin: { kind: 'human' }, turnOrigin: 'human', ...덧 };
    for (const k of 빼기) delete o[k];
    return o;
  };
  const 대기열 = (덧 = {}, 빼기 = []) => {
    const a = { type: 'queued_command', prompt: '표의 첨부 말', commandMode: 'prompt', origin: { kind: 'human' }, humanTurn: true, ...덧 };
    for (const k of 빼기) delete a[k];
    return { parentUuid: 'p', isSidechain: false, attachment: a, type: 'attachment', uuid: 'q1', timestamp: ts };
  };
  const 결과줄 = (글) => ({ parentUuid: 'p', isSidechain: false, type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 't1', content: 글 }] }, uuid: 'r1', timestamp: ts, toolUseResult: { stdout: 글 } });
  // 앱이 스스로 넣는 글(12-26). 허락 글은 명령과 도구, 한 번과 이 대화 동안의 네 갈래다.
  const 앱글 = (kind, 글, 덧 = {}, 빼기 = []) => 사용자({ isMeta: true, promptSource: 'system', origin: { kind }, turnOrigin: 'host_synthetic', message: { role: 'user', content: 글 }, ...덧 }, 빼기);
  const 허락글 = (것 = 'command', 끝 = 'This covers one run.', 담긴 = 'cd "C:/fake" && echo \'a\\b\' 2>&1\nls') => `Permission granted for this exact ${것} only, as one whole string: ${JSON.stringify(담긴)}. This does not approve any other ${것}, any part of this one, or running it with added options such as turning off the sandbox, extra network access, or running in the background. You may now retry this exact ${것} if you would like. ${끝}`;
  const 대화동안 = `It covers the rest of this session, in this folder (${JSON.stringify('C:\\fake\\SYNK')}), but never another person's pull request or code from one.`;
  const 이음글 = '[MESSAGE FROM NON-USER SOURCE - NOT USER INPUT]\n<system-reminder>\n앱 안내 하나\n</system-reminder>\n<system-reminder>\n앱 안내 둘\n</system-reminder>\n\nThe app was quit while you were working. Please continue from where you left off.';
  const 이음 = { hostSaysNotTyped: true };
  // [차림, 푼 값, 기대]. 기대: ['사람말', 글] · ['걸러냄', 까닭] · ['모름', 까닭, 이름] · ['건넘'].
  const 표 = [
    ['사람 표식 + isMeta true', 사용자({ isMeta: true }), ['모름', '꼴', 'isMeta']],
    ['사람 표식 + isCompactSummary true', 사용자({ isCompactSummary: true }), ['모름', '꼴', 'isCompactSummary']],
    ['사람 표식 + isSidechain이 참거짓 아닌 값', 사용자({ isSidechain: 'yes' }), ['모름', '꼴', 'isSidechain']],
    ['사람 표식 + 본문이 객체', 사용자({ message: { role: 'user', content: { text: '표의 말' } } }), ['모름', '꼴', 'content']],
    ['사람 표식 + 처음 보는 블록 type만', 사용자({ message: { role: 'user', content: [{ type: 'audio', data: 'AAAA' }] } }), ['모름', '꼴', 'audio']],
    ['사람 표식 + text 블록과 처음 보는 블록이 섞임', 사용자({ message: { role: 'user', content: [{ type: 'text', text: '표의 말' }, { type: 'audio', data: 'AAAA' }] } }), ['모름', '꼴', 'audio']],
    ['사람 표식 + message 칸 없음', 사용자({}, ['message']), ['모름', '꼴', 'message']],
    ['사람 표식 대기열 첨부 + prompt가 객체', 대기열({ prompt: { text: '표의 첨부 말' } }), ['모름', '꼴', 'prompt']],
    ['origin 없음 + turnOrigin human + 글', 사용자({}, ['origin']), ['모름', '표식', 'turnOrigin']],
    ['대기열 첨부 origin 없음 + humanTurn true + 글', 대기열({}, ['origin']), ['모름', '표식', 'attachment.humanTurn']],
    ['알던 첨부 종류(date)에 사람 표식과 글', { parentUuid: 'p', isSidechain: false, attachment: { type: 'date', prompt: '표의 말', origin: { kind: 'human' }, humanTurn: true }, type: 'attachment', timestamp: ts }, ['모름', '표식', 'date']],
    ['type system 줄에 사람 표식과 글', { parentUuid: 'p', isSidechain: false, type: 'system', content: '표의 말', origin: { kind: 'human' }, timestamp: ts }, ['모름', '표식', 'system']],
    ['사람 표식 대기열 첨부 + commandMode가 prompt 아님', 대기열({ commandMode: 'bash' }), ['사람말', '표의 첨부 말']],
    ['사람 표식 + 다른 세션이 대신 쓴 지시문 머리', 사용자({ message: { role: 'user', content: 'Background (from the session that started this one):\n앞 일의 지시문' } }), ['걸러냄', '대신 쓴 머리']],
    ['사람 표식 + 알림 태그 쌍 안에만 글', 사용자({ message: { role: 'user', content: '<system-reminder>알림</system-reminder>' } }), ['걸러냄', '빈 글']],
    ['사람 표식 + 짧은 재촉(자동말)', 사용자({ message: { role: 'user', content: '이어서 해' } }), ['걸러냄', '자동말']],
    ['알던 기록용 type(queue-operation)의 글 칸', { type: 'queue-operation', operation: 'enqueue', content: '기록용 줄의 글', sessionId: 's', timestamp: ts }, ['건넘']],
    ['도구 결과 줄 안의 거절 말', 결과줄("The user doesn't want to proceed with this tool use. 거절하며 남긴 말"), ['건넘']],
    ['구조 없이 글로만 남은 답은 건넘', 결과줄('User has answered your questions: "어느 쪽?"="가 쪽"'), ['건넘']],
    // 표에 더한 차림
    ['사람 표식 + isSidechain true', 사용자({ isSidechain: true }), ['모름', '꼴', 'isSidechain']],
    ['origin 없는 압축 요약 + turnOrigin human', 사용자({ isCompactSummary: true, message: { role: 'user', content: 'This session is being continued from a previous conversation.' } }, ['origin']), ['건넘']],
    ['알림 원 + turnOrigin human', 사용자({ origin: { kind: 'task-notification' } }), ['모름', '표식', 'turnOrigin']],
    ['다른 세션 원 대기열 + humanTurn true', 대기열({ origin: { kind: 'peer' } }), ['모름', '표식', 'attachment.humanTurn']],
    ['기록용 type + origin human', { type: 'queue-operation', content: '글', origin: { kind: 'human' }, timestamp: ts }, ['모름', '표식', 'queue-operation']],
    ['사용자 줄의 attachment.origin이 human', { ...사용자({}, ['origin', 'turnOrigin']), attachment: { origin: { kind: 'human' } } }, ['모름', '표식', 'attachment.origin']],
    ['대기열 첨부의 맨 위 origin이 human', { ...대기열({ origin: { kind: 'task-notification' } }, ['humanTurn']), origin: { kind: 'human' } }, ['모름', '표식', 'origin']],
    ['평범한 사람 줄(견줌)', 사용자(), ['사람말', '표의 말']],
    ['앱의 허락 글: 명령 한 번', 앱글('auto-continuation', 허락글()), ['건넘']],
    ['앱의 허락 글: 도구 한 번', 앱글('auto-continuation', 허락글('call')), ['건넘']],
    ['앱의 허락 글: 명령을 이 대화 동안', 앱글('auto-continuation', 허락글('command', 대화동안)), ['건넘']],
    ['허락 글 뒤에 덧붙인 말', 앱글('auto-continuation', `${허락글()}\n다음부터는 먼저 물어봐`), ['모름', '원', 'auto-continuation']],
    ['허락 글 앞에 붙은 말', 앱글('auto-continuation', `이건 해도 돼. ${허락글()}`), ['모름', '원', 'auto-continuation']],
    ['허락 글의 따옴표 밖에 낀 말', 앱글('auto-continuation', 허락글().replace('. This does', ' 그런데 "이건" 빼고. This does')), ['모름', '원', 'auto-continuation']],
    ['허락 글이지만 앱이 넣었다는 표시가 없음', 앱글('auto-continuation', 허락글(), {}, ['isMeta']), ['모름', '원', 'auto-continuation']],
    ['허락 글 + turnOrigin human', 앱글('auto-continuation', 허락글(), { turnOrigin: 'human' }), ['모름', '원', 'auto-continuation']],
    ['같은 글이지만 처음 보는 kind', 앱글('voice', 허락글()), ['모름', '원', 'voice']],
    ['앱이 다시 켜진 뒤의 이음 글', 앱글('unclassified', 이음글, 이음), ['건넘']],
    ['이음 글 뒤에 덧붙인 말', 앱글('unclassified', `${이음글}\n버튼부터 고쳐줘`, 이음), ['모름', '원', 'unclassified']],
    ['이음 글이지만 치지 않았다는 표시가 없음', 앱글('unclassified', 이음글), ['모름', '원', 'unclassified']],
  ];
  const 판꼴 = (판) => (판.종류 === '사람말' ? ['사람말', 판.말.글] : 판.종류 === '걸러냄' ? ['걸러냄', 판.까닭] : 판.종류 === '모름' ? ['모름', 판.까닭, 판.이름] : [판.종류]);
  for (const [차림, 값, 기대] of 표) {
    assert.deepEqual(판꼴(회고.줄판정(값)), 기대, 차림);
    assert.deepEqual(판꼴(회고.줄가르기(Buffer.from(JSON.stringify(값)))), 기대, `${차림}(줄로)`);
  }
  assert.equal(회고.줄판정(표[12][1]).모드, 'bash');

  // 한 차림씩 세션 하나에 담아 대기 · 마침으로 본다.
  const 아이디 = (i) => `0d0d0d${String(i + 1).padStart(2, '0')}-0000-0000-0000-000000000000`;
  표.forEach(([, 값], i) => 줄든세션(뿌리, 아이디(i), 시작, JSON.stringify(값)));
  const 옵션 = 기본옵션(뿌리, 진행경로, { 일꾼: 0 });
  const { r, 셈 } = 세셈(옵션);
  const 갈래 = (k) => 표.map(([, , 기대], i) => [기대[0], 아이디(i)]).filter(([g]) => k.includes(g)).map(([, id]) => id).sort();
  const 기대셈 = Object.fromEntries(표.map(([, , 기대], i) => [아이디(i).slice(0, 8),
    기대[0] === '사람말' ? [1, 0, false, false] : 기대[0] === '모름' ? [0, 1, true, false] : [0, 0, false, true]]));
  assert.deepEqual(셈, 기대셈);
  const 줄 = (i) => r.세션.find((x) => x.세션 === 아이디(i));
  표.forEach(([차림, , 기대], i) => {
    if (기대[0] === '모름') assert.deepEqual(줄(i).모름이름, [{ 까닭: 기대[1], 이름: 기대[2], 수: 1 }], 차림);
    if (기대[0] === '걸러냄') assert.deepEqual(줄(i).걸러냄, { [기대[1]]: 1 }, 차림);
  });
  assert.deepEqual(줄(12).모드, [{ 이름: 'bash', 수: 1 }], 'prompt가 아닌 모드 이름을 대기에 드러낸다');
  assert.equal(r.합계.막힘, 갈래(['모름']).length);

  const 마 = 회고.마침({ ...옵션, 무인: true, 실행: true });
  assert.deepEqual(마.바꿈.map((x) => x.세션).sort(), 갈래(['걸러냄', '건넘']), '걸러냄 · 건넘만 있는 세션만 넘긴다');
  assert.deepEqual(마.건너뜀.map((x) => x.세션).sort(), 갈래(['모름']), '막힌 세션은 건너뜀으로 알린다');
  assert.deepEqual(Object.keys(JSON.parse(fs.readFileSync(진행경로, 'utf8')).파일).length, 갈래(['걸러냄', '건넘']).length);
  assert.deepEqual(회고.대기(옵션).세션.map((x) => x.세션).sort(), 갈래(['모름', '사람말']), '사람 말 세션과 막힌 세션은 대기에 남는다');
});

test('줄 상한을 넘는 줄은 종류와 상관없이 모르는 줄(큼)로 세션을 막고, 상한 안의 줄과 빈 줄 · NUL 줄은 그대로 읽으며, 조각을 넘는 줄도 같게 가른다', (t) => {
  const 임시 = 임시폴더(t, 'line-cap');
  const 뿌리 = path.join(임시, 'projects');
  const 진행경로 = path.join(임시, 'state', '진행.json');
  const 상한 = 2000;
  const 시작 = Date.now() - 3 * 3600000;
  const ts = new Date(시작 + 60000).toISOString();
  // 바이트 길이를 꼭 n으로 맞춘 줄.
  const 길이맞춤 = (n, 짓) => {
    const 줄 = 짓('x'.repeat(n - Buffer.byteLength(짓(''))));
    assert.equal(Buffer.byteLength(줄), n);
    return 줄;
  };
  const 답 = (채움) => JSON.stringify({ parentUuid: 'p', isSidechain: false, message: { role: 'assistant', content: [{ type: 'text', text: 채움 }] }, type: 'assistant', uuid: 'a1', timestamp: ts });
  const 첨부 = (채움) => JSON.stringify({ parentUuid: 'p', isSidechain: false, attachment: { type: 'hook_additional_context', content: [채움] }, type: 'attachment', uuid: 't1', timestamp: ts });
  const 사람 = (채움) => JSON.stringify({ parentUuid: 'p', isSidechain: false, type: 'user', message: { role: 'user', content: `큰 사람 말 ${채움}` }, uuid: 'u1', timestamp: ts, origin: { kind: 'human' } });
  const 말줄 = JSON.stringify({ parentUuid: 'p', isSidechain: false, type: 'user', message: { role: 'user', content: '상한 안의 말' }, uuid: 'u2', timestamp: ts, origin: { kind: 'human' } });
  const 세션들 = {
    '0e0e0e01': 길이맞춤(상한 + 1, 답),
    '0e0e0e02': 길이맞춤(상한 + 1, 첨부),
    '0e0e0e03': 길이맞춤(상한 * 3, 사람),
    '0e0e0e04': ['', '\u0000'.repeat(50), '  ', 말줄, 길이맞춤(상한, 답)],
    '0e0e0e05': 길이맞춤(상한, 첨부),
  };
  for (const [k, 줄] of Object.entries(세션들)) 줄든세션(뿌리, `${k}-0000-0000-0000-000000000000`, 시작, 줄);
  const 기대 = {
    '0e0e0e01': [0, 1, true, false],
    '0e0e0e02': [0, 1, true, false],
    '0e0e0e03': [0, 1, true, false],
    '0e0e0e04': [1, 0, false, false],
    '0e0e0e05': [0, 0, false, true],
  };
  for (const 조각바이트 of [undefined, 97]) {
    const 옵션 = 기본옵션(뿌리, path.join(임시, `state-${조각바이트 || 0}`, '진행.json'), { 일꾼: 0, 줄최대: 상한, 조각바이트 });
    const { r, 셈 } = 세셈(옵션);
    assert.deepEqual(셈, 기대, `조각 ${조각바이트}`);
    for (const k of ['0e0e0e01', '0e0e0e02', '0e0e0e03']) {
      assert.deepEqual(r.세션.find((x) => x.세션.startsWith(k)).모름이름, [{ 까닭: '큼', 이름: '', 수: 1 }], `${k} 조각 ${조각바이트}`);
    }
  }

  const 옵션 = 기본옵션(뿌리, 진행경로, { 일꾼: 0, 줄최대: 상한 });
  const 뽑음 = 회고.뽑기({ ...옵션, 세션들: Object.keys(세션들), 출력: path.join(임시, 'out'), 조각바이트: 97 });
  assert.deepEqual(뽑음.막힌세션.map((x) => [x.세션.slice(0, 8), x.모름까닭]).sort(), [['0e0e0e01', { 큼: 1 }], ['0e0e0e02', { 큼: 1 }], ['0e0e0e03', { 큼: 1 }]]);
  assert.deepEqual(뽑음.세션.map((x) => [x.세션.slice(0, 8), x.사람말수]).sort(), [['0e0e0e04', 1], ['0e0e0e05', 0]]);
  assert.equal(절셈(fs.readFileSync(path.join(임시, 'out', '0e0e0e04.md'), 'utf8'), '상한 안의 말'), 1);
  const 마 = 회고.마침({ ...옵션, 무인: true, 실행: true });
  assert.deepEqual(마.바꿈.map((x) => x.세션.slice(0, 8)), ['0e0e0e05']);
  assert.deepEqual(마.건너뜀.map((x) => [x.세션.slice(0, 8), x.까닭]).sort(), ['0e0e0e01', '0e0e0e02', '0e0e0e03']
    .map((k) => [k, '모르는 줄 1개(줄 상한(64MB)을 넘는 줄 1). 막힌 세션이라 넘기지 않고 대기에 남긴다']));

  // 상한을 기본(64MB)으로 되돌리면 캐시를 버리고 다시 훑어 큰 줄도 푼 값대로 가른다.
  const 기본 = 기본옵션(뿌리, 진행경로, { 일꾼: 0 });
  const 다시 = 회고.대기(기본);
  assert.ok(다시.읽은바이트 > 0 && 다시.훑은파일 === 4, '줄 상한이 바뀌었는데 캐시를 썼다');
  assert.deepEqual(세셈(기본).셈, {
    '0e0e0e01': [0, 0, false, true],
    '0e0e0e02': [0, 0, false, true],
    '0e0e0e03': [1, 0, false, false],
    '0e0e0e04': [1, 0, false, false],
  });
});

test('__proto__ · constructor 같은 이름도 모르는 줄로 세고, 모르는 줄 이름 · 덧칸 · 모드를 셀 때 객체 프로토타입을 건드리지 않는다', (t) => {
  const 임시 = 임시폴더(t, 'proto-names');
  const 뿌리 = path.join(임시, 'projects');
  const 진행경로 = path.join(임시, 'state', '진행.json');
  const 폴더 = 기록폴더;
  const 시작 = Date.now() - 3 * 3600000;
  const ts = new Date(시작 + 60000).toISOString();
  줄든세션(뿌리, '0f0f0f01-0000-0000-0000-000000000000', 시작, [
    `{"type":"__proto__","sessionId":"s","timestamp":"${ts}"}`,
    `{"type":"constructor","sessionId":"s","timestamp":"${ts}"}`,
    `{"parentUuid":"p","isSidechain":false,"attachment":{"type":"__proto__","content":"값"},"type":"attachment","timestamp":"${ts}"}`,
    `{"parentUuid":"p","isSidechain":false,"attachment":{"type":"constructor","content":"값"},"type":"attachment","timestamp":"${ts}"}`,
    `{"__proto__":{"type":"user"},"type":"hasOwnProperty","timestamp":"${ts}"}`,
    `{"parentUuid":"p","isSidechain":false,"type":"user","message":{"role":"user","content":"원이 toString인 말"},"timestamp":"${ts}","origin":{"kind":"toString"}}`,
  ], 폴더);
  // 막히지 않는 세션: origin에 __proto__ · constructor 칸이 붙은 사람 줄과 commandMode가 __proto__인 대기열 첨부.
  줄든세션(뿌리, '0f0f0f02-0000-0000-0000-000000000000', 시작, [
    `{"parentUuid":"p","isSidechain":false,"type":"user","message":{"role":"user","content":"덧칸이 __proto__인 말"},"uuid":"u1","timestamp":"${ts}","origin":{"kind":"human","__proto__":{"polluted":true}}}`,
    `{"parentUuid":"p","isSidechain":false,"type":"user","message":{"role":"user","content":"덧칸이 constructor인 말"},"uuid":"u2","timestamp":"${ts}","origin":{"kind":"human","constructor":"x"}}`,
    `{"parentUuid":"p","isSidechain":false,"attachment":{"type":"queued_command","prompt":"모드가 __proto__인 말","commandMode":"__proto__","origin":{"kind":"human"},"humanTurn":true},"type":"attachment","uuid":"q1","timestamp":"${ts}"}`,
  ], 폴더);
  const 옵션 = { 기록뿌리: 뿌리, 폴더규칙: { 접두: [폴더], 꼴: [] }, 진행경로, 조용: 0, 일꾼: 0 };
  const { r, 셈 } = 세셈(옵션);
  assert.deepEqual(셈, { '0f0f0f01': [0, 6, true, false], '0f0f0f02': [3, 0, false, false] });
  const 줄 = (k) => r.세션.find((x) => x.세션.startsWith(k));
  assert.deepEqual(줄('0f0f0f01').모름까닭, { 원: 1, 첨부: 2, 종류: 3 });
  const 모름이름 = [
    { 까닭: '원', 이름: 'toString', 수: 1 },
    { 까닭: '첨부', 이름: '__proto__', 수: 1 },
    { 까닭: '첨부', 이름: 'constructor', 수: 1 },
    { 까닭: '종류', 이름: '__proto__', 수: 1 },
    { 까닭: '종류', 이름: 'constructor', 수: 1 },
    { 까닭: '종류', 이름: 'hasOwnProperty', 수: 1 },
  ];
  assert.deepEqual(줄('0f0f0f01').모름이름, 모름이름);
  assert.deepEqual(r.합계.모름이름, 모름이름);
  assert.deepEqual(줄('0f0f0f02').덧칸, [{ 이름: '__proto__', 수: 1 }, { 이름: 'constructor', 수: 1 }]);
  assert.deepEqual(줄('0f0f0f02').모드, [{ 이름: '__proto__', 수: 1 }]);
  assert.equal(({}).polluted, undefined, '프로토타입이 바뀌었다');

  const 돌림 = 가짜환경(뿌리, 진행경로);
  const 제이슨 = JSON.parse(돌림('대기', '--조용', '0', '--json').stdout);
  assert.deepEqual(제이슨.세션.find((x) => x.세션.startsWith('0f0f0f01')).모름이름, 모름이름);
  const 마 = 회고.마침({ ...옵션, 무인: true, 실행: true });
  assert.deepEqual(마.바꿈, []);
  assert.deepEqual(마.건너뜀.map((x) => x.까닭), ['모르는 줄 6개(처음 보는 origin 1, 처음 보는 첨부 종류 2, 처음 보는 맨 위 type 3). 막힌 세션이라 넘기지 않고 대기에 남긴다']);
});

test('막힌 세션은 직접 줘도 발췌를 쓰지 않고 목록의 세션에 넣지 않으며(함께 준 세션은 뽑는다), 마침은 세션 배열만 읽고, 막힘은 캐시가 아니라 뽑기의 새 읽기에서 정한다', (t) => {
  const 임시 = 임시폴더(t, 'blocked');
  const 뿌리 = path.join(임시, 'projects');
  const 진행경로 = path.join(임시, 'state', '진행.json');
  const 폴더 = 기록폴더;
  const 시작 = Date.now() - 3 * 3600000;
  const ts = new Date(시작 + 60000).toISOString();
  const 모름줄 = `{"type":"voice-note","sessionId":"s","timestamp":"${ts}"}`;
  const 짓기 = (id, 덧줄 = []) => {
    const s = 기록짓기(id, 시작);
    s.글(0, '안내입니다.');
    for (const 줄 of 덧줄) s.줄들.push(줄);
    s.사람(1, `${id.slice(0, 8)}의 말`);
    s.글(2, '반영했습니다.');
    return s.쓰기(뿌리, 폴더);
  };
  const 경로 = {
    가: 짓기('1c1c1c01-0000-0000-0000-000000000000', [모름줄]),
    나: 짓기('1c1c1c02-0000-0000-0000-000000000000'),
    다: 짓기('1c1c1c03-0000-0000-0000-000000000000'),
    라: 줄든세션(뿌리, '1c1c1c04-0000-0000-0000-000000000000', 시작, 모름줄, 폴더), // 사람 말 없이 모르는 줄만
  };
  const 옵션 = { 기록뿌리: 뿌리, 폴더규칙: { 접두: [폴더], 꼴: [] }, 진행경로, 조용: 0, 일꾼: 0 };
  const 대 = 회고.대기(옵션);
  const 줄 = (k) => 대.세션.find((x) => x.세션.startsWith(k));
  assert.deepEqual([줄('1c1c1c04').막힘, 줄('1c1c1c04').무인, 줄('1c1c1c04').사람말수], [true, false, 0], '모르는 줄만 있는 세션도 무인이 아니다');
  assert.deepEqual([줄('1c1c1c01').막힘, 줄('1c1c1c01').사람말수], [true, 1]);
  assert.deepEqual([대.합계.막힘, 대.합계.무인, 대.합계.사람있음, 대.합계.사람말], [2, 0, 2, 2], '막힌 세션의 말은 사람 말 있음으로 세지 않는다');

  // 직접 준 세션: 막힌 가만 빼고 나는 뽑는다.
  const 출력 = path.join(임시, 'out');
  const 뽑음 = 회고.뽑기({ ...옵션, 세션들: ['1c1c1c01', '1c1c1c02'], 출력 });
  assert.deepEqual(뽑음.세션.map((x) => x.세션.slice(0, 8)), ['1c1c1c02']);
  assert.deepEqual(뽑음.막힌세션, [{ 세션: '1c1c1c01-0000-0000-0000-000000000000', 모름수: 1, 모름까닭: { 종류: 1 } }]);
  assert.ok(!fs.existsSync(path.join(출력, '1c1c1c01.md')), '막힌 세션의 발췌를 썼다');
  const 목록 = JSON.parse(fs.readFileSync(뽑음.목록경로, 'utf8'));
  assert.deepEqual([목록.판, 목록.세션.map((x) => x.세션.slice(0, 8)), 목록.막힌세션.map((x) => x.세션.slice(0, 8))], [6, ['1c1c1c02'], ['1c1c1c01']]);
  assert.deepEqual(Object.keys(목록.막힌세션[0]).sort(), ['모름까닭', '모름수', '세션'], '막힌세션 칸에는 세션과 까닭별 수만 적는다');

  // 마침은 막힌세션 칸을 읽지 않는다. 그 칸에 온전한 항목이 들어 있어도 넘기지 않는다.
  const 칸만 = path.join(임시, '칸만.json');
  fs.writeFileSync(칸만, JSON.stringify({ ...목록, 세션: [], 막힌세션: 목록.세션 }));
  assert.deepEqual(회고.마침({ ...옵션, 목록: 칸만 }).바꿈, [], '마침이 막힌세션 칸을 읽었다');
  // --세션으로 막힌 세션을 골라도 목록에 없다고 알리고, 함께 고른 세션은 적는다.
  const 골라 = 회고.마침({ ...옵션, 목록: 뽑음.목록경로, 목록세션: ['1c1c1c01', '1c1c1c02'], 실행: true });
  assert.deepEqual(골라.바꿈.map((x) => x.세션.slice(0, 8)), ['1c1c1c02']);
  assert.deepEqual(골라.건너뜀.map((x) => [x.세션, x.까닭]), [['1c1c1c01', '목록에 없음']]);
  assert.deepEqual(Object.keys(JSON.parse(fs.readFileSync(진행경로, 'utf8')).파일), [경로.나]);

  // CLI 뽑기도 막힌 세션을 알리고 발췌를 쓰지 않는다.
  const 돌림 = 가짜환경(뿌리, 진행경로);
  const cli = 돌림('뽑기', '1c1c1c01', '1c1c1c03', '-o', path.join(임시, 'out-cli'));
  assert.equal(cli.status, 0, cli.stderr);
  assert.match(cli.stdout, /막힘 1c1c1c01-0000-0000-0000-000000000000 {2}모르는 줄 1줄\(처음 보는 맨 위 type 1\)\. 발췌를 쓰지 않았고 목록의 세션에도 넣지 않았습니다/);
  assert.ok(!fs.existsSync(path.join(임시, 'out-cli', '1c1c1c01.md')));
  assert.ok(fs.existsSync(path.join(임시, 'out-cli', '1c1c1c03.md')));

  // 대기가 캐시를 쓴 뒤 다의 답 줄 하나가 같은 크기의 처음 보는 type으로 바뀌었다. 캐시는 끝 바이트 자리만 맞춰 보므로
  // 대기의 셈은 낡을 수 있지만, 뽑기는 새로 읽어 막고 마침 --무인도 새로 읽어 막힌 세션으로 본다.
  회고.대기(옵션);
  const 원 = fs.readFileSync(경로.다, 'utf8');
  const 바뀐 = 원.replace('"type":"assistant"', '"type":"assistanX"');
  assert.equal(Buffer.byteLength(바뀐), Buffer.byteLength(원));
  fs.writeFileSync(경로.다, 바뀐);
  const 다시뽑음 = 회고.뽑기({ ...옵션, 다음: 5, 출력: path.join(임시, 'out2') });
  assert.deepEqual(다시뽑음.세션, []);
  assert.deepEqual(다시뽑음.막힌세션.map((x) => [x.세션.slice(0, 8), x.모름까닭]), [['1c1c1c03', { 종류: 1 }]], '뽑기가 캐시의 낡은 셈을 믿었다');
  assert.ok(!fs.existsSync(path.join(임시, 'out2', '1c1c1c03.md')));
  const 무 = 회고.마침({ ...옵션, 무인: true });
  assert.deepEqual(무.바꿈, []);
  assert.ok(무.건너뜀.some((x) => x.세션.startsWith('1c1c1c03') && /막힌 세션이라/.test(x.까닭)), '마침 --무인이 새로 읽지 않았다');
});

test('성질: 대기(처음 · 캐시로 이어서 · 새로 일꾼 둘) · 뽑기의 사람 말 수와 발췌 절 수가 늘 같고, 대기가 캐시에 무인으로 적은 기록을 같은 크기로 갈아 끼우면 마침 --무인이 넘기지 않는다', (t) => {
  const 임시 = 임시폴더(t, 'property');
  const 뿌리 = path.join(임시, 'projects');
  const 진행경로 = path.join(임시, 'state', '진행.json');
  const 시작 = Date.now() - 5 * 3600000;
  // 같은 말이 사용자 줄 둘 · 대기열 첨부 하나로 적힌 세션(자동말 하나 포함)과 영상 세션.
  const 가 = 기록짓기('1d1d1d01-0000-0000-0000-000000000000', 시작);
  가.글(0, '안내입니다.');
  가.사람(1, '같은 말');
  가.대기열(1.1, '같은 말');
  가.사람(1.2, '같은 말');
  가.사람(1.3, '이어서 해');
  가.글(2, '반영했습니다.');
  const 경로가 = 가.쓰기(뿌리);
  영상세션('1d1d1d02-0000-0000-0000-000000000000', 시작).쓰기(뿌리);
  const 옵션 = 기본옵션(뿌리, 진행경로, { 일꾼: 0 });
  const 수 = (r) => Object.fromEntries(r.세션.map((x) => [x.세션.slice(0, 8), x.사람말수]));
  회고.대기(옵션);
  // 캐시를 쓴 뒤 덧붙는다. 덧붙은 첫 줄은 앞 범위의 끝 말과 같은 말이다.
  const 덧 = 기록짓기('1d1d1d01-0000-0000-0000-000000000000', 시작 + 3600000);
  덧.사람(0, '같은 말');
  덧.대기열(0.5, '덧붙은 말');
  덧.글(1, '또 반영했습니다.');
  fs.appendFileSync(경로가, 덧.글모음());
  const 이어 = 회고.대기(옵션);
  const 새로 = 회고.대기({ ...옵션, 지문: true, 캐시쓰기: false });
  const 일꾼 = 회고.대기({ ...옵션, 지문: true, 캐시쓰기: false, 일꾼: 2, 일꾼문턱: 0 });
  assert.ok(이어.읽은바이트 < 새로.읽은바이트, '캐시로 이어 훑지 않았다');
  assert.deepEqual(수(새로), { '1d1d1d01': 5, '1d1d1d02': 2 });
  assert.deepEqual(수(이어), 수(새로), '캐시로 이어 훑은 수가 다르다');
  assert.deepEqual(수(일꾼), 수(새로), '일꾼 스레드의 수가 다르다');
  const 뽑음 = 회고.뽑기({ ...옵션, 다음: 5, 출력: path.join(임시, 'out') });
  assert.equal(뽑음.세션.length, 2);
  for (const x of 뽑음.세션) {
    const 글 = x.발췌.map((y) => fs.readFileSync(path.join(임시, 'out', y.이름), 'utf8')).join('\n');
    assert.equal(x.사람말수, 수(새로)[x.세션.slice(0, 8)], `${x.세션}: 목록의 사람 말 수`);
    assert.equal(절머리들(글).length, x.사람말수, `${x.세션}: 발췌 절 수`);
  }

  // 사람 말 없는 세션 둘을 대기가 캐시에 무인으로 적은 뒤, 같은 크기로 사람 말 줄과 모르는 줄을 갈아 끼운다(파일 시각도 되돌린다).
  const 무인짓기 = (id) => {
    const s = 기록짓기(id, 시작);
    s.사람(0, '다른 세션이 보낸 글', { 종류: 'peer', 기타: { origin: { kind: 'peer', pad: 'xx' } } });
    s.원없음(0.5, '<system-reminder>알림</system-reminder>', { promptSource: 'sdk', turnOrigin: 'host_synthetic' });
    s.글(1, '끝났습니다.');
    return s.쓰기(뿌리);
  };
  const 무 = { 사람: 무인짓기('1d1d1d03-0000-0000-0000-000000000000'), 모름: 무인짓기('1d1d1d04-0000-0000-0000-000000000000') };
  const 앞 = 회고.대기(옵션);
  assert.deepEqual(['1d1d1d03', '1d1d1d04'].map((k) => 앞.세션.find((x) => x.세션.startsWith(k)).무인), [true, true]);
  const 갈기 = (p, 옛글, 새글) => {
    const 원 = fs.readFileSync(p, 'utf8');
    const 새 = 원.replace(옛글, 새글);
    assert.ok(새 !== 원 && Buffer.byteLength(새) === Buffer.byteLength(원));
    const st = fs.statSync(p);
    fs.writeFileSync(p, 새);
    fs.utimesSync(p, st.atime, st.mtime);
  };
  갈기(무.사람, '"kind":"peer","pad":"xx"', '"kind":"human","pad":"x"');
  갈기(무.모름, '"type":"assistant"', '"type":"assistanX"');
  for (const 실행 of [false, true]) {
    const 마 = 회고.마침({ ...옵션, 무인: true, 실행 });
    assert.deepEqual(마.바꿈.map((x) => x.세션.slice(0, 8)), [], `실행 ${실행}: 갈아 끼운 기록을 넘겼다`);
  }
  assert.ok(!fs.existsSync(진행경로), '넘길 세션이 없는데 진행 기록을 썼다');
  const 뒤 = 회고.대기(옵션);
  const 뒤줄 = (k) => 뒤.세션.find((x) => x.세션.startsWith(k));
  assert.deepEqual([뒤줄('1d1d1d03').사람말수, 뒤줄('1d1d1d03').막힘, 뒤줄('1d1d1d04').막힘], [1, false, true]);
});

test('모르는 줄 · 덧칸 · 모드의 이름이 이름 꼴이 아니면 「이름 꼴 아님(길이 N)」만 보이고, 대기 · --json · 뽑기 · 마침 출력과 목록 어디에도 기록의 글이 나가지 않는다', (t) => {
  const 임시 = 임시폴더(t, 'no-text');
  const 뿌리 = path.join(임시, 'projects');
  const 진행경로 = path.join(임시, 'state', '진행.json');
  const 폴더 = 기록폴더;
  const 시작 = Date.now() - 3 * 3600000;
  const ts = new Date(시작 + 60000).toISOString();
  const 가짜키 = `sk-ant-api03-${'A'.repeat(24)}`; // 시험용 가짜 키 꼴
  const 쓰기 = (id, 줄들) => {
    const s = 기록짓기(id, 시작);
    s.글(0, '안내입니다.');
    for (const 줄 of 줄들) s.줄들.push(줄);
    s.글(2, '반영했습니다.');
    return s.쓰기(뿌리, 폴더);
  };
  쓰기('2e2e2e01-0000-0000-0000-000000000000', [
    `{"type":"처음 보는 기록 종류","sessionId":"s","timestamp":"${ts}"}`,
    `{"type":"${가짜키}","sessionId":"s","timestamp":"${ts}"}`,
    `{"parentUuid":"p","isSidechain":false,"attachment":{"type":{"속":"객체 type 글"}},"type":"attachment","timestamp":"${ts}"}`,
    `{"parentUuid":"p","isSidechain":false,"type":"user","message":{"role":"user","content":"엉뚱한 원의 말"},"timestamp":"${ts}","origin":{"kind":"말하는 원"}}`,
    '깨진 줄의 글 {"type":"user"',
  ]);
  쓰기('2e2e2e02-0000-0000-0000-000000000000', [
    `{"parentUuid":"p","isSidechain":false,"type":"user","message":{"role":"user","content":"덧칸 세션의 말"},"uuid":"u1","timestamp":"${ts}","origin":{"kind":"human","기기 이름":"내 책상"}}`,
    `{"parentUuid":"p","isSidechain":false,"attachment":{"type":"queued_command","prompt":"모드 세션의 말","commandMode":"자연어 모드","origin":{"kind":"human"},"humanTurn":true},"type":"attachment","uuid":"q1","timestamp":"${ts}"}`,
  ]);
  const 금지 = /처음 보는 기록 종류|sk-ant-api03|객체 type 글|엉뚱한 원의 말|말하는 원|깨진 줄의 글|덧칸 세션의 말|모드 세션의 말|기기 이름|내 책상|자연어 모드/;
  const 옵션 = { 기록뿌리: 뿌리, 폴더규칙: { 접두: [폴더], 꼴: [] }, 진행경로, 조용: 0, 일꾼: 0 };
  const r = 회고.대기(옵션);
  const 줄 = (k) => r.세션.find((x) => x.세션.startsWith(k));
  assert.deepEqual(줄('2e2e2e01').모름이름, [
    { 까닭: '깨짐', 이름: '', 수: 1 },
    { 까닭: '원', 이름: '', 수: 1 },
    { 까닭: '첨부', 이름: '객체', 수: 1 },
    { 까닭: '종류', 이름: '이름 꼴 아님(길이 11)', 수: 1 },
    { 까닭: '종류', 이름: '이름 꼴 아님(길이 37)', 수: 1 },
  ]);
  assert.deepEqual([줄('2e2e2e02').덧칸, 줄('2e2e2e02').모드], [[{ 이름: '이름 꼴 아님(길이 5)', 수: 1 }], [{ 이름: '이름 꼴 아님(길이 6)', 수: 1 }]]);
  assert.ok(!금지.test(JSON.stringify(r)), '대기의 돌려줌에 기록의 글이 실렸다');

  const 돌림 = 가짜환경(뿌리, 진행경로);
  const 대기글 = 돌림('대기', '--조용', '0');
  assert.equal(대기글.status, 0, 대기글.stderr);
  assert.match(대기글.stdout, /막힘 2e2e2e01-[^\n]*이름 깨짐 1, 원 1, 첨부 객체 1, 종류 이름 꼴 아님\(길이 11\) 1, 종류 이름 꼴 아님\(길이 37\) 1\)/);
  const 제이슨 = 돌림('대기', '--조용', '0', '--json');
  assert.equal(제이슨.status, 0, 제이슨.stderr);
  const 뽑글 = 돌림('뽑기', '2e2e2e01', '2e2e2e02', '-o', path.join(임시, 'out'));
  assert.equal(뽑글.status, 0, 뽑글.stderr);
  const 목록경로 = /목록: (.+)$/m.exec(뽑글.stdout)[1].trim();
  const 마침글 = 돌림('마침', '--무인', '--조용', '0');
  assert.equal(마침글.status, 0, 마침글.stderr);
  assert.match(마침글.stdout, /2e2e2e01/, '마침 --무인이 막힌 세션을 알리지 않았다');
  for (const [이름, 글] of [['대기', 대기글.stdout], ['--json', 제이슨.stdout], ['뽑기', 뽑글.stdout], ['목록', fs.readFileSync(목록경로, 'utf8')], ['마침', 마침글.stdout]]) {
    assert.ok(!금지.test(글), `${이름}에 기록의 글이 찍혔다: ${(금지.exec(글) || [''])[0]}`);
  }
  assert.ok(!fs.existsSync(path.join(임시, 'out', '2e2e2e01.md')));
  assert.match(fs.readFileSync(path.join(임시, 'out', '2e2e2e02.md'), 'utf8'), /> 덧칸 세션의 말/, '말씀은 발췌에는 실린다');
});

test('판 5 이하의 목록(판 5 · 4 · 1 · 판 없음)은 지금 도구라면 막을 세션이 세션 배열에 들어 있을 수 있어 까닭을 알리고 받지 않는다', (t) => {
  const 임시 = 임시폴더(t, 'list-v4');
  const 뿌리 = path.join(임시, 'projects');
  const 진행경로 = path.join(임시, 'state', '진행.json');
  const s = 기록짓기('3f3f3f3f-0000-0000-0000-000000000000', Date.now() - 3 * 3600000);
  s.글(0, '안내입니다.');
  s.사람(1, '판 시험의 말');
  s.글(2, '반영했습니다.');
  s.쓰기(뿌리);
  const 옵션 = 기본옵션(뿌리, 진행경로);
  const 뽑음 = 회고.뽑기({ ...옵션, 세션들: ['3f3f3f3f'], 출력: path.join(임시, 'out') });
  const 목록 = JSON.parse(fs.readFileSync(뽑음.목록경로, 'utf8'));
  assert.equal(목록.판, 6);
  const 옛 = path.join(임시, '옛목록.json');
  // 앞 판들의 꼴로 짓는다. 판 5는 도구지문만 없고, 판 4는 막힌세션 칸도 없으며, 판 1은 범위 지문도 없다. 판 없음은 지금 목록에서
  // 판 칸만 지운 것이다(도구지문은 지금 도구와 같아 판만으로 받지 않음을 보인다).
  const { 도구지문: _지문, 막힌세션: _막힌, ...판4꼴 } = 목록;
  const { 판: _판, ...판없는목록 } = 목록;
  const 옛목록들 = [
    [5, { ...판4꼴, 막힌세션: 목록.막힌세션, 판: 5 }],
    [4, { ...판4꼴, 판: 4 }],
    [1, { 판: 1, 세션: 목록.세션.map((x) => ({ 세션: x.세션, 기록: x.기록, 시작바이트: x.시작바이트, 끝바이트: x.끝바이트 })) }],
    ['없음', 판없는목록],
  ];
  for (const [판, 옛꼴] of 옛목록들) {
    fs.writeFileSync(옛, JSON.stringify(옛꼴));
    assert.throws(() => 회고.마침({ ...옵션, 목록: 옛, 실행: true }), new RegExp(`판 ${판}의 옛 꼴 목록이라 받지 않는다\\(지금 판 6\\)\\. 옛 도구가 뽑은 목록에는 지금 도구라면 모르는 줄로 막을 세션이 들어 있을 수 있어`), `판 ${판}`);
    const cli = 가짜환경(뿌리, 진행경로)('마침', '--목록', 옛, '--실행');
    assert.equal(cli.status, 2, cli.stderr);
    assert.match(cli.stderr, /뽑기를 다시/);
  }
  assert.ok(!fs.existsSync(진행경로), '옛 목록으로 진행 기록을 썼다');
  assert.deepEqual(회고.마침({ ...옵션, 목록: 뽑음.목록경로 }).바꿈.map((x) => x.세션.slice(0, 8)), ['3f3f3f3f'], '판 6 목록은 받는다');
});

test('캐시는 판 · 도구 지문 · 알던 목록의 지문 · 줄 상한이 모두 같을 때만 쓰고, 일꾼 스레드와 뽑기도 받은 알던 목록으로 가른다', (t) => {
  const 임시 = 임시폴더(t, 'known-list');
  const 뿌리 = path.join(임시, 'projects');
  const 진행경로 = path.join(임시, 'state', '진행.json');
  const 시작 = Date.now() - 3 * 3600000;
  const ts = new Date(시작 + 60000).toISOString();
  const s = 기록짓기('4a4a4a4a-0000-0000-0000-000000000000', 시작);
  s.글(0, '안내입니다.');
  s.줄들.push(`{"type":"voice-note","sessionId":"s","timestamp":"${ts}"}`);
  s.사람(1, '알던 목록 시험의 말');
  s.글(2, '반영했습니다.');
  const 경로 = s.쓰기(뿌리);
  const 크기 = fs.statSync(경로).size;
  const 옵션 = 기본옵션(뿌리, 진행경로, { 일꾼: 0 });
  const 넓은 = 회고.기본알던();
  넓은.종류.add('voice-note');
  const 꼴 = (r) => [r.세션[0].사람말수, r.세션[0].막힘, r.읽은바이트];

  assert.deepEqual(꼴(회고.대기(옵션)), [1, true, 크기]);
  const 캐시p = 회고.캐시경로(진행경로);
  const 캐시 = JSON.parse(fs.readFileSync(캐시p, 'utf8'));
  // 캐시 머리에는 그 캐시를 쓴 도구의 지문(도구와 판독 모듈의 sha256)도 있다.
  assert.deepEqual([캐시.판, /^[0-9a-f]{64}$/.test(캐시.도구지문), /^[0-9a-f]{16}$/.test(캐시.알던지문), 캐시.줄최대], [16, true, true, 64 * 1024 * 1024]);
  assert.deepEqual(꼴(회고.대기(옵션)), [1, true, 0], '같은 알던 목록이면 캐시를 쓴다');
  assert.deepEqual(꼴(회고.대기({ ...옵션, 알던: 넓은 })), [1, false, 크기], '알던 목록이 바뀌면 캐시를 버린다');
  assert.deepEqual(꼴(회고.대기(옵션)), [1, true, 크기], '알던 목록이 돌아와도 캐시를 버린다');
  // 일꾼 스레드는 기록이 둘 이상일 때만 뜬다. 같은 줄을 든 기록을 하나 더 두고(다른 진행 경로라 캐시와 섞이지 않는다) 일꾼 둘로 훑는다.
  const 둘째뿌리 = path.join(임시, 'projects2');
  for (const id of ['4b4b4b01', '4b4b4b02']) {
    const u = 기록짓기(`${id}-0000-0000-0000-000000000000`, 시작);
    u.줄들.push(`{"type":"voice-note","sessionId":"s","timestamp":"${ts}"}`);
    u.사람(1, '일꾼 시험의 말');
    u.쓰기(둘째뿌리);
  }
  const 일꾼옵션 = { ...기본옵션(둘째뿌리, path.join(임시, 'state-w', '진행.json')), 지문: true, 캐시쓰기: false, 일꾼: 2, 일꾼문턱: 0 };
  for (const [알던, 막힘] of [[넓은, false], [undefined, true]]) {
    const w = 회고.대기({ ...일꾼옵션, 알던 });
    assert.equal(w.훑기.일꾼결과, 2, '일꾼 스레드로 훑지 않았다');
    assert.deepEqual(w.세션.map((x) => [x.사람말수, x.막힘]), [[1, 막힘], [1, 막힘]], `일꾼 스레드가 받은 알던 목록(막힘 ${막힘})`);
  }
  const 뽑음 = 회고.뽑기({ ...옵션, 알던: 넓은, 세션들: ['4a4a4a4a'], 출력: path.join(임시, 'out') });
  assert.deepEqual([뽑음.세션.length, 뽑음.막힌세션.length], [1, 0]);

  // 셈이 거짓(사람 말 0)인 캐시를 머리만 바꿔 넣어 본다. 머리가 모두 맞을 때만 그 셈을 쓴다.
  const 거짓요약 = { 사람: [], 걸러냄: [], 덧칸: [], 모드: [], 물음답: [], 모름: [], 표식끝: null, 경로점: [0, 0, 0, 0, 0], 처음: null, 끝: null, cwd: '' };
  const 머리 = { 판: 16, 도구지문: 캐시.도구지문, 알던지문: 캐시.알던지문, 줄최대: 캐시.줄최대 };
  const 넣기 = (덧) => fs.writeFileSync(캐시p, JSON.stringify({ ...머리, ...덧, 파일: { [경로]: { 시작: 0, 끝바이트: 크기, 요약: 거짓요약 } } }));
  // 판 15는 요약에 물음답 칸과 칸마다의 줄 시작 자리가 없는 캐시다(물음 도구의 답과 늦은 기록을 반영하기 전).
  // 판 14는 요약에 모르는 줄의 꼴 묶음(모름꼴 · 모름꼴넘침)과 줄마다의 가장 긴 글 길이가 든 캐시다(옛 셈을 이어 쓰지 않게 버린다).
  // 판 13은 줄의 판정(깨진 UTF-8 줄, 빗금 명령)과 사람 말의 시각 읽기, 모르는 줄의 요약 꼴이 바뀌기 전의 캐시다.
  // 도구 지문이 다른 캐시는 글이 다른 도구가 쓴 것이다. 줄의 판정이 달랐을 수 있어, 판이 같아도 버린다.
  const 다른지문 = (캐시.도구지문[0] === '0' ? '1' : '0') + 캐시.도구지문.slice(1);
  for (const 덧 of [{ 판: 15 }, { 판: 14 }, { 판: 13 }, { 도구지문: 다른지문 }, { 도구지문: null }, { 알던지문: '0000000000000000' }, { 줄최대: 2000 }]) {
    넣기(덧);
    assert.deepEqual(꼴(회고.대기(옵션)), [1, true, 크기], `${JSON.stringify(덧)}인 캐시를 썼다`);
  }
  // 도구 지문 칸이 아예 없는 캐시(지문을 적기 전의 도구가 쓴 것)도 버린다.
  const { 도구지문: _뺀지문, ...지문없는머리 } = 머리;
  fs.writeFileSync(캐시p, JSON.stringify({ ...지문없는머리, 파일: { [경로]: { 시작: 0, 끝바이트: 크기, 요약: 거짓요약 } } }));
  assert.deepEqual(꼴(회고.대기(옵션)), [1, true, 크기], '도구 지문 칸이 없는 캐시를 썼다');
  넣기({});
  assert.deepEqual(꼴(회고.대기(옵션)), [0, false, 0], '머리가 모두 맞는 캐시는 쓴다(위 거절이 머리 때문임을 보인다)');
});

// ── 여덟째 판 1b: 가르친 종류 · 좁은 --일수 · 기록별 오류 · 드러내는 줄(12-03 설계 검토 물음 3 · 6, 1b 지시) ─────────────

const 가르친날 = '2026-12-04';
/** 알던줄 파일의 한 줄(JSON 글). 덧으로 칸을 바꾸거나 더한다. */
function 가르침줄(칸, 이름, 덧 = {}) {
  return JSON.stringify({ 칸, 이름, 날: 가르친날, 근거: '시험용 종류다. 긴 글 칸이 없다', 누가: '시험', ...덧 });
}
function 알던줄쓰기(파일, 줄들) {
  fs.mkdirSync(path.dirname(파일), { recursive: true });
  fs.writeFileSync(파일, `${줄들.join('\n')}\n`);
  return 파일;
}
/** 주 스레드의 fs.openSync가 거르개(경로, 몇 번째로 여는지)에 맞는 경로에서 EBUSY를 던지게 한다. 돌려준 함수로 되돌린다. */
function 열기막기(거르개) {
  const 원 = fs.openSync;
  const 셈 = new Map();
  fs.openSync = function 막는열기(p, ...rest) {
    const k = String(p);
    셈.set(k, (셈.get(k) || 0) + 1);
    if (거르개(k, 셈.get(k))) throw Object.assign(new Error(`열 수 없음 ${k} sk-ant-api03-FAKEFAKEFAKEFAKEFAKE1234`), { code: 'EBUSY' });
    return 원.call(this, p, ...rest);
  };
  return () => { fs.openSync = 원; };
}
/** CLI 자식 프로세스에서 경로 끝이 RETRO_TEST_FAIL_OPEN(| 로 나눔)에 맞는 기록을 열면 EBUSY를 던지게 하는 미리 읽기 파일. */
function 열기막기파일(임시) {
  const p = path.join(임시, 'open-fail-preload.js');
  fs.writeFileSync(p, [
    "'use strict';",
    "const fs = require('node:fs');",
    "const 막을 = (process.env.RETRO_TEST_FAIL_OPEN || '').split('|').filter(Boolean);",
    'const 원 = fs.openSync;',
    'fs.openSync = function 막는열기(p, ...rest) {',
    "  if (막을.some((x) => String(p).endsWith(x))) throw Object.assign(new Error(`열 수 없음 ${p} hunter22-secret`), { code: 'EBUSY' });",
    '  return 원.call(this, p, ...rest);',
    '};',
    '',
  ].join('\n'));
  return p;
}
function 막는환경(뿌리, 진행경로, 미리읽기, 덧환경) {
  const env = { ...process.env, SYNK_RETRO_PROJECTS: 뿌리, SYNK_RETRO_STATE: 진행경로, ...덧환경 };
  return (...인자) => spawnSync(process.execPath, ['-r', 미리읽기, 도구, ...인자], { encoding: 'utf8', env });
}

test('알던줄 파일은 꼴에 맞는 줄만 받고, user · queued_command · assistant · system · attachment와 이름 꼴이 아닌 줄 · 열쇠가 더 있거나 모자란 줄 · 깨진 줄은 그 줄만 무시해 수를 세며, 없거나 깨지거나 크거나 못 읽는 파일이면 더한 것이 0이다', (t) => {
  const 임시 = 임시폴더(t, 'known-file');
  const 파일 = path.join(임시, '알던줄.jsonl');
  const 줄끝 = String.fromCharCode(0x2028);
  const 무시할줄 = [
    ...['user', 'assistant', 'attachment', 'system', 'queued_command'].map((x) => 가르침줄('type', x)),
    ...['queued_command', 'user', 'assistant', 'attachment', 'system'].map((x) => 가르침줄('attachment.type', x)),
    가르침줄('type', 'voice memo'), // 빈칸이 든 이름
    가르침줄('type', 'x'.repeat(41)),
    가르침줄('type', 'sk-ant-api03-AAAAAAAAAAAAAAAAAAAAAAAA'), // 비밀값 거르개가 건드리는 이름
    가르침줄('origin', 'dictation'), // origin은 가르칠 수 없다(칸이 둘뿐이다)
    가르침줄('type', 'note-a', { 덧칸: 1 }), // 열쇠가 더 있음
    JSON.stringify({ 칸: 'type', 이름: 'note-b', 날: 가르친날, 근거: '근거' }), // 누가 없음
    가르침줄('type', 'note-c', { 날: '2026-12-4' }),
    가르침줄('type', 'note-d', { 근거: '가'.repeat(201) }),
    가르침줄('type', 'note-e', { 누가: '나'.repeat(41) }),
    가르침줄('type', 'note-f', { 근거: '두 줄\n근거' }),
    가르침줄('type', 'note-g', { 근거: `줄 나눔${줄끝}근거` }),
    가르침줄('type', 'note-h', { 누가: ' ' }),
    가르침줄('type', 'note-i', { 근거: 5 }),
    '{"칸":"type","이름":"note-j"', // 깨진 줄
    '["type","note-k"]', // 객체가 아님
    'null',
  ];
  알던줄쓰기(파일, [
    가르침줄('type', 'voice-memo'),
    가르침줄('attachment.type', 'voice_input'),
    가르침줄('type', 'voice-memo'), // 같은 쌍은 한 번으로 친다
    가르침줄('type', '__proto__'),
    가르침줄('attachment.type', 'constructor'),
    가르침줄('type', 'note-ok', { 근거: '가'.repeat(200), 누가: '나'.repeat(40) }), // 길이 경계 안
    가르침줄('type', 'mode'), // 코드의 상수에 이미 있다: 조용히 지나간다
    가르침줄('attachment.type', 'date'),
    '',
    '   ',
    ...무시할줄,
  ]);
  const 읽음 = 회고.알던줄읽기(파일);
  const 기대쌍 = [
    { 칸: 'attachment.type', 이름: 'constructor' }, { 칸: 'attachment.type', 이름: 'voice_input' },
    { 칸: 'type', 이름: '__proto__' }, { 칸: 'type', 이름: 'note-ok' }, { 칸: 'type', 이름: 'voice-memo' },
  ];
  assert.deepEqual(읽음.쌍, 기대쌍);
  assert.equal(읽음.무시, 무시할줄.length, '무시한 줄 수');
  assert.equal(읽음.못읽음, '');
  // 쓰는 목록은 코드의 상수 ∪ 받은 줄이고, 기본알던은 코드의 상수만이다.
  const 알던 = 회고.알던만들기(파일);
  for (const 이름 of ['voice-memo', '__proto__', 'note-ok', 'mode']) assert.ok(알던.종류.has(이름), 이름);
  for (const 이름 of ['voice_input', 'constructor', 'date']) assert.ok(알던.첨부.has(이름), 이름);
  const 기본 = 회고.기본알던();
  assert.ok(!기본.종류.has('voice-memo') && !기본.종류.has('__proto__') && !기본.첨부.has('voice_input'), '기본알던에 가르친 종류가 섞였다');
  assert.deepEqual(회고.가르친쌍(알던), 기대쌍);
  assert.deepEqual(회고.가르친쌍(기본), []);
  assert.equal(({}).voice, undefined);

  // 없는 파일은 더한 것 0개이고 알리지 않는다. 통째로 깨진 파일은 줄마다 무시한다. 1MB를 넘거나 읽다 오류가 나면 그 까닭을 둔다.
  assert.deepEqual(회고.알던줄읽기(path.join(임시, '없음', '알던줄.jsonl')), { 경로: path.join(임시, '없음', '알던줄.jsonl'), 쌍: [], 무시: 0, 못읽음: '' });
  const 깨진 = path.join(임시, '깨진.jsonl');
  fs.writeFileSync(깨진, Buffer.concat([Buffer.from([0xff, 0xfe, 0x00, 0x7b]), Buffer.from('\n{{{\n아무 글\n')]));
  assert.deepEqual(회고.알던줄읽기(깨진).쌍, []);
  assert.equal(회고.알던줄읽기(깨진).무시, 3);
  const 큰 = path.join(임시, '큰.jsonl');
  fs.writeFileSync(큰, `${가르침줄('type', 'big-kind')}\n${' '.repeat(1024 * 1024)}\n`);
  assert.deepEqual([회고.알던줄읽기(큰).쌍, 회고.알던줄읽기(큰).못읽음], [[], '1MB 넘음']);
  const 폴더 = path.join(임시, '폴더.jsonl');
  fs.mkdirSync(폴더);
  assert.deepEqual([회고.알던줄읽기(폴더).쌍, 회고.알던줄읽기(폴더).못읽음], [[], 'EISDIR']);
  // 시험 파일 맨 위에서 덮은 기본 자리(없는 임시 경로)를 쓴다.
  assert.equal(회고.알던줄경로기본(), path.resolve(process.env.SYNK_RETRO_KNOWN));
  assert.ok(!회고.알던줄경로기본().startsWith(저장소), '시험이 저장소의 알던줄 파일을 가리킨다');

  // 깨지거나 못 읽는 파일이어도 도구는 돈다(더한 것 0개). 대기는 무시한 줄 수와 읽지 못한 까닭을 드러낸다.
  const 뿌리 = path.join(임시, 'projects');
  const 진행경로 = path.join(임시, 'state', '진행.json');
  영상세션('2a2a2a2a-0000-0000-0000-000000000000', Date.now() - 3 * 3600000).쓰기(뿌리);
  const 옵션 = 기본옵션(뿌리, 진행경로, { 일꾼: 0 });
  const 깨진대기 = 회고.대기({ ...옵션, 알던줄: 깨진 });
  assert.deepEqual([깨진대기.합계.사람있음, 깨진대기.드러냄.가르침.수, 깨진대기.드러냄.가르침.무시, 깨진대기.드러냄.가르침.못읽음], [1, 0, 3, '']);
  const 폴더대기 = 회고.대기({ ...옵션, 알던줄: 폴더 });
  assert.deepEqual([폴더대기.합계.사람있음, 폴더대기.드러냄.가르침.수, 폴더대기.드러냄.가르침.못읽음], [1, 0, 'EISDIR']);
  const 뽑음 = 회고.뽑기({ ...옵션, 알던줄: 깨진, 세션들: ['2a2a2a2a'], 출력: path.join(임시, 'out') });
  assert.deepEqual([뽑음.세션.length, 뽑음.가르친종류], [1, []]);
});

test('가르친 종류: 알던줄에 더하면 캐시가 있어도 그 종류의 줄이 풀리고, 지우면 다시 막히며, __proto__ · constructor도 세고 가르칠 수 있고, 가르친 종류의 줄에 사람 표식이 서면 막는다', (t) => {
  const 임시 = 임시폴더(t, 'teach');
  const 뿌리 = path.join(임시, 'projects');
  const 진행경로 = path.join(임시, 'state', '진행.json');
  const 폴더 = 기록폴더;
  const 시작 = Date.now() - 3 * 3600000;
  const ts = new Date(시작 + 60000).toISOString();
  const 파일 = path.join(임시, 'known', '알던줄.jsonl');
  const 경로 = {
    가: 줄든세션(뿌리, '5a5a5a01-0000-0000-0000-000000000000', 시작, [
      `{"type":"voice-memo","sessionId":"s","timestamp":"${ts}"}`,
      `{"parentUuid":"p","isSidechain":false,"attachment":{"type":"voice_input","sizeBytes":12},"type":"attachment","timestamp":"${ts}"}`,
      JSON.stringify({ parentUuid: 'p', isSidechain: false, type: 'user', message: { role: 'user', content: '가르침 시험의 말' }, uuid: 'u9', timestamp: ts, origin: { kind: 'human' }, turnOrigin: 'human' }),
    ], 폴더),
    나: 줄든세션(뿌리, '5a5a5a02-0000-0000-0000-000000000000', 시작, [
      `{"type":"__proto__","sessionId":"s","timestamp":"${ts}"}`,
      `{"parentUuid":"p","attachment":{"type":"constructor"},"type":"attachment","timestamp":"${ts}"}`,
    ], 폴더),
    // 가르친 종류의 줄에 사람 표식(turnOrigin human, attachment.humanTurn)이 섰다. 가르쳐도 모르는 줄(표식)이다.
    다: 줄든세션(뿌리, '5a5a5a03-0000-0000-0000-000000000000', 시작, [
      `{"type":"voice-memo","turnOrigin":"human","message":{"role":"user","content":"표식 선 말"},"timestamp":"${ts}"}`,
      `{"parentUuid":"p","attachment":{"type":"voice_input","humanTurn":true,"prompt":"표식 선 첨부"},"type":"attachment","timestamp":"${ts}"}`,
    ], 폴더),
  };
  const 크기합 = Object.values(경로).reduce((n, p) => n + fs.statSync(p).size, 0);
  const 옵션 = { 기록뿌리: 뿌리, 폴더규칙: { 접두: [폴더], 꼴: [] }, 진행경로, 조용: 0, 일꾼: 0, 알던줄: 파일 };
  const 셈 = (r) => Object.fromEntries(r.세션.map((x) => [x.세션.slice(0, 8), [x.사람말수, x.모름수, x.막힘, x.무인]]));

  // 가르치기 전(파일 없음): 셋 다 막힌다. __proto__ · constructor도 제 이름으로 센다.
  const 전 = 세셈(옵션);
  assert.deepEqual(전.셈, { '5a5a5a01': [1, 2, true, false], '5a5a5a02': [0, 2, true, false], '5a5a5a03': [0, 2, true, false] });
  const 나줄 = 전.r.세션.find((x) => x.세션.startsWith('5a5a5a02'));
  assert.deepEqual(나줄.모름이름, [{ 까닭: '첨부', 이름: 'constructor', 수: 1 }, { 까닭: '종류', 이름: '__proto__', 수: 1 }]);
  assert.deepEqual(전.r.세션.find((x) => x.세션.startsWith('5a5a5a03')).모름까닭, { 표식: 2 });
  assert.equal(({}).constructor, Object, '프로토타입이 바뀌었다');

  // 가르친 뒤: 캐시가 있어도(알던 목록의 지문이 달라 버린다) 가 · 나는 풀리고, 표식이 선 다는 그대로 막힌다.
  알던줄쓰기(파일, [가르침줄('type', 'voice-memo'), 가르침줄('attachment.type', 'voice_input'), 가르침줄('type', '__proto__'), 가르침줄('attachment.type', 'constructor')]);
  const 뒤 = 회고.대기(옵션);
  assert.equal(뒤.읽은바이트, 크기합, '가르친 뒤에도 옛 캐시의 셈을 썼다');
  assert.deepEqual(셈(뒤), { '5a5a5a01': [1, 0, false, false], '5a5a5a02': [0, 0, false, true], '5a5a5a03': [0, 2, true, false] });
  assert.deepEqual(세셈(옵션).셈, 셈(뒤));
  assert.deepEqual([뒤.드러냄.가르침.수, 뒤.드러냄.가르침.무시], [4, 0]);
  // CLI도 SYNK_RETRO_KNOWN으로 같은 파일을 읽고, 가르친 종류를 늘 보인다.
  const 돌림 = 가짜환경(뿌리, 진행경로, { SYNK_RETRO_KNOWN: 파일 });
  const 글 = 돌림('대기', '--조용', '0');
  assert.equal(글.status, 0, 글.stderr);
  assert.match(글.stdout, /\n {2}회고가 가르친 종류 4개\(첨부 종류 constructor, 첨부 종류 voice_input, 맨 위 type __proto__, 맨 위 type voice-memo\)\n/);
  assert.match(글.stdout, /합계: 대기 3개 · 사람 말 있음 1개\(영상 0개, 말 1개\) · 무인 1개 · 막힘 1개/);
  // --알던줄로 준 파일이 환경 변수보다 먼저다.
  assert.match(돌림('대기', '--조용', '0', '--알던줄', path.join(임시, '없는', '파일.jsonl')).stdout, /회고가 가르친 종류 0개\n/);
  // 마침 --무인은 가르친 목록으로 나를 넘기고 표식이 선 다는 넘기지 않는다.
  const 무 = 회고.마침({ ...옵션, 무인: true });
  assert.deepEqual([무.바꿈.map((x) => x.세션.slice(0, 8)), 무.건너뜀.map((x) => x.세션.slice(0, 8))], [['5a5a5a02'], ['5a5a5a03']]);

  // 지운 뒤: 다시 막힌다(캐시를 버리고 새로 읽는다).
  알던줄쓰기(파일, [가르침줄('attachment.type', 'voice_input'), 가르침줄('type', '__proto__'), 가르침줄('attachment.type', 'constructor')]);
  const 지운뒤 = 회고.대기(옵션);
  assert.equal(지운뒤.읽은바이트, 크기합, '지운 뒤에도 옛 캐시의 셈을 썼다');
  assert.deepEqual(셈(지운뒤), { '5a5a5a01': [1, 1, true, false], '5a5a5a02': [0, 0, false, true], '5a5a5a03': [0, 2, true, false] });
  assert.deepEqual(지운뒤.세션.find((x) => x.세션.startsWith('5a5a5a01')).모름이름, [{ 까닭: '종류', 이름: 'voice-memo', 수: 1 }]);
});

test('가르친 것을 지운 뒤에는 그 전에 뽑은 목록을 마침 --목록이 통째로 받지 않고, 다시 더한 뒤(다른 쌍이 더해져도)에는 받으며, 가르친종류 칸이 없거나 배열이 아닌 목록은 받지 않는다', (t) => {
  const 임시 = 임시폴더(t, 'teach-list');
  const 뿌리 = path.join(임시, 'projects');
  const 진행경로 = path.join(임시, 'state', '진행.json');
  const 폴더 = 기록폴더;
  const 시작 = Date.now() - 3 * 3600000;
  const ts = new Date(시작 + 60000).toISOString();
  const 파일 = path.join(임시, 'known', '알던줄.jsonl');
  const s = 기록짓기('6b6b6b6b-0000-0000-0000-000000000000', 시작);
  s.글(0, '안내입니다.');
  s.줄들.push(`{"type":"voice-memo","sessionId":"s","timestamp":"${ts}"}`);
  s.사람(1, '목록 시험의 말');
  s.글(2, '반영했습니다.');
  const 경로 = s.쓰기(뿌리, 폴더);
  const 옵션 = { 기록뿌리: 뿌리, 폴더규칙: { 접두: [폴더], 꼴: [] }, 진행경로, 조용: 0, 일꾼: 0, 알던줄: 파일 };
  알던줄쓰기(파일, [가르침줄('type', 'voice-memo')]);
  const 뽑음 = 회고.뽑기({ ...옵션, 세션들: ['6b6b6b6b'], 출력: path.join(임시, 'out') });
  assert.deepEqual([뽑음.세션.length, 뽑음.가르친종류], [1, [{ 칸: 'type', 이름: 'voice-memo' }]]);
  const 목록 = JSON.parse(fs.readFileSync(뽑음.목록경로, 'utf8'));
  assert.deepEqual([목록.판, 목록.가르친종류, 목록.못읽은세션], [6, [{ 칸: 'type', 이름: 'voice-memo' }], []]);

  // 지운 뒤: 함수도 CLI도 거절하고 진행 기록을 쓰지 않는다.
  알던줄쓰기(파일, [가르침줄('type', 'other-kind')]);
  assert.throws(() => 회고.마침({ ...옵션, 목록: 뽑음.목록경로, 실행: true }), /가르친 종류 1개\(type voice-memo\)가 지금 알던 목록에 없어 받지 않는다/);
  const cli = 가짜환경(뿌리, 진행경로, { SYNK_RETRO_KNOWN: 파일 })('마침', '--목록', 뽑음.목록경로, '--실행');
  assert.equal(cli.status, 2, cli.stderr);
  assert.match(cli.stderr, /가르친 것을 지운 뒤라/);
  assert.ok(!fs.existsSync(진행경로), '거절한 목록으로 진행 기록을 썼다');
  // --세션으로 골라도 같다(목록 전체를 받지 않는다).
  assert.throws(() => 회고.마침({ ...옵션, 목록: 뽑음.목록경로, 목록세션: ['6b6b6b6b'], 실행: true }), /받지 않는다/);
  // 가르친종류 칸이 글자이거나 칸을 지운 목록도 받지 않는다. 뽑기는 이 칸을 늘 적으므로(가르친 것이 없으면 빈 배열) 칸이 없는 목록을
  // 가르친 것 없이 뽑은 목록으로 볼 수 없다.
  const 틀린 = path.join(임시, '틀린.json');
  fs.writeFileSync(틀린, JSON.stringify({ ...목록, 가르친종류: 'type voice-memo' }));
  const 칸없음 = path.join(임시, '칸없음.json');
  const { 가르친종류: _뺌, ...칸없는목록 } = 목록;
  fs.writeFileSync(칸없음, JSON.stringify(칸없는목록));
  for (const p of [틀린, 칸없음]) {
    assert.throws(() => 회고.마침({ ...옵션, 목록: p, 실행: true }), /가르친종류 칸이 없거나 배열이 아니라 받지 않는다/, path.basename(p));
  }
  assert.ok(!fs.existsSync(진행경로), '가르친종류 칸이 틀린 목록으로 진행 기록을 썼다');

  // 다시 더한 뒤(그 뒤에 더해진 쌍은 문제 삼지 않는다): 받는다.
  알던줄쓰기(파일, [가르침줄('type', 'other-kind'), 가르침줄('type', 'voice-memo'), 가르침줄('attachment.type', 'voice_input')]);
  const 다시 = 회고.마침({ ...옵션, 목록: 뽑음.목록경로, 실행: true });
  assert.deepEqual(다시.바꿈.map((x) => x.세션.slice(0, 8)), ['6b6b6b6b']);
  assert.equal(JSON.parse(fs.readFileSync(진행경로, 'utf8')).파일[경로].bytes, fs.statSync(경로).size);
});

test('뽑기와 마침은 14보다 좁은 --일수를 세 길(뽑기 --다음 · 뽑기 <세션> · 마침 --목록과 --무인) 모두에서 함수로 불러도 거절하고(끝 코드 2), 14 이상은 받으며, 대기는 좁은 값을 받되 그 캐시가 기본 대기의 셈을 바꾸지 않는다', (t) => {
  const 임시 = 임시폴더(t, 'narrow-days');
  const 뿌리 = path.join(임시, 'projects');
  const 진행경로 = path.join(임시, 'state', '진행.json');
  const 폴더 = 기록폴더;
  const 지금 = Date.now();
  // 이틀 전 사람 말 하나뿐인 세션(검토 기록의 재현), 사흘 전 모르는 줄이 있는 세션, 스무 날 전 말과 오늘 말이 함께 있는 세션.
  const 이틀 = 기록짓기('7a7a7a01-0000-0000-0000-000000000000', 지금 - 2 * 86400000);
  이틀.사람(0, '이틀 전 말');
  이틀.글(1, '답');
  const 이틀경로 = 이틀.쓰기(뿌리, 폴더);
  const 사흘 = 기록짓기('7a7a7a02-0000-0000-0000-000000000000', 지금 - 3 * 86400000);
  사흘.글(0, '안내');
  사흘.줄들.push(`{"type":"voice-memo","timestamp":"${new Date(지금 - 3 * 86400000).toISOString()}"}`);
  const 사흘경로 = 사흘.쓰기(뿌리, 폴더);
  const 긴 = 기록짓기('7a7a7a03-0000-0000-0000-000000000000', 지금 - 20 * 86400000);
  긴.사람(0, '스무 날 전 말');
  const 긴경로 = 긴.쓰기(뿌리, 폴더);
  const 오늘 = 기록짓기('7a7a7a03-0000-0000-0000-000000000000', 지금 - 3 * 3600000);
  오늘.사람(0, '오늘 말');
  fs.appendFileSync(긴경로, 오늘.글모음());
  // 마지막으로 쓰인 때: 이틀 전, 사흘 전, 세 시간 전(좁은 대기는 그 기간 밖의 기록을 열지 않는다).
  for (const [p, 전] of [[이틀경로, 2 * 86400000], [사흘경로, 3 * 86400000], [긴경로, 3 * 3600000]]) fs.utimesSync(p, new Date(지금 - 전), new Date(지금 - 전));
  const 옵션 = { 기록뿌리: 뿌리, 폴더규칙: { 접두: [폴더], 꼴: [] }, 진행경로, 조용: 0, 일꾼: 0, 현재ms: 지금 };
  const 셈 = (r) => Object.fromEntries(r.세션.map((x) => [x.세션.slice(0, 8), [x.사람말수, x.옛말수, x.모름수, x.막힘, x.무인]]));
  const 기대 = { '7a7a7a01': [1, 0, 0, false, false], '7a7a7a02': [0, 0, 1, true, false], '7a7a7a03': [1, 1, 0, false, false] };
  const 출력 = path.join(임시, 'out');

  // 좁은 대기가 쓴 캐시를 기본 대기가 이어 써도 셈이 같다(요약은 기간과 상관없이 범위의 줄을 다 담는다).
  const 좁은 = 회고.대기({ ...옵션, 일수: 1 });
  assert.deepEqual(셈(좁은), { '7a7a7a03': [1, 1, 0, false, false] }, '좁은 대기는 그 기간의 기록만 본다');
  const 이어 = 회고.대기(옵션);
  assert.deepEqual(셈(이어), 기대);
  assert.deepEqual(셈(회고.대기({ ...옵션, 지문: true, 캐시쓰기: false })), 기대, '새로 읽은 셈과 다르다');
  회고.대기({ ...옵션, 일수: 2.5 });
  assert.deepEqual(셈(회고.대기(옵션)), 기대, '좁은 대기 뒤의 기본 대기가 다르다');

  // 함수로 부른 세 길. 14보다 좁거나 수가 아닌 값은 출력 폴더도 만들기 전에 거절한다.
  const 목록 = 회고.뽑기({ ...옵션, 세션들: ['7a7a7a01'], 출력: path.join(임시, 'list') }).목록경로;
  for (const 일수 of [13, 1, 0.5, 13.99, '20', Number.NaN]) {
    assert.throws(() => 회고.뽑기({ ...옵션, 다음: 5, 일수, 출력 }), /받지 않는다/, `뽑기 --다음 --일수 ${일수}`);
    assert.throws(() => 회고.뽑기({ ...옵션, 세션들: ['7a7a7a01'], 일수, 일수지정: true, 출력 }), /받지 않는다/, `뽑기 <세션> --일수 ${일수}`);
    assert.throws(() => 회고.마침({ ...옵션, 목록, 일수, 실행: true }), /받지 않는다/, `마침 --목록 --일수 ${일수}`);
    assert.throws(() => 회고.마침({ ...옵션, 무인: true, 일수, 실행: true }), /받지 않는다/, `마침 --무인 --일수 ${일수}`);
  }
  assert.ok(!fs.existsSync(출력), '거절한 뽑기가 출력 폴더를 만들었다');
  assert.ok(!fs.existsSync(진행경로), '거절한 마침이 진행 기록을 썼다');
  // 14와 그보다 넓은 값은 받는다.
  for (const 일수 of [14, 20]) {
    assert.equal(회고.뽑기({ ...옵션, 다음: 5, 일수, 출력: path.join(임시, `next-${일수}`) }).세션.length, 2);
    assert.equal(회고.뽑기({ ...옵션, 세션들: ['7a7a7a01'], 일수, 일수지정: true, 출력: path.join(임시, `one-${일수}`) }).세션.length, 1);
    assert.equal(회고.마침({ ...옵션, 목록, 일수 }).바꿈.length, 1);
    assert.deepEqual(회고.마침({ ...옵션, 무인: true, 일수 }).바꿈, []);
  }

  // CLI: 같은 세 길이 끝 코드 2로 거절하고, 대기는 좁은 값을 받는다. 거절된 마침 --무인 뒤에도 이틀 전 말이 대기에 남는다.
  const 돌림 = 가짜환경(뿌리, 진행경로);
  for (const 인자 of [
    ['뽑기', '--다음', '3', '-o', 출력, '--일수', '13'],
    ['뽑기', '7a7a7a01', '-o', 출력, '--일수', '1'],
    ['마침', '--목록', 목록, '--일수', '13', '--실행'],
    ['마침', '--무인', '--일수', '1', '--실행'],
  ]) {
    const r = 돌림(...인자, '--조용', '0');
    assert.equal(r.status, 2, `${인자.join(' ')}: ${r.stderr}`);
    assert.match(r.stderr, /--일수 14보다 좁은 값\(\d+\)을 받지 않는다/);
  }
  assert.ok(!fs.existsSync(진행경로) && !fs.existsSync(출력));
  assert.equal(돌림('대기', '--조용', '0', '--일수', '1').status, 0);
  const 남음 = JSON.parse(돌림('대기', '--조용', '0', '--json').stdout);
  assert.equal(남음.세션.find((x) => x.세션.startsWith('7a7a7a01')).사람말수, 1, '이틀 전 말이 넘어갔다');
  assert.equal(fs.statSync(이틀경로).size > 0, true);
  assert.equal(돌림('뽑기', '7a7a7a01', '-o', path.join(임시, 'cli-14'), '--일수', '14').status, 0);
});

test('뽑기에서 한 기록을 열다 난 오류는 그 세션만 못읽은세션(까닭은 오류 code만)으로 적고 다른 기록의 발췌와 목록을 막지 않으며, 그 세션은 마침 --목록으로 넘어가지 않고, 대기는 못 읽은 기록을 세어 보이며(일꾼이 답하지 않은 일감 포함), 모두 못 읽으면 목록은 쓰되 끝 코드 1이다', (t) => {
  const 임시 = 임시폴더(t, 'record-error');
  const 뿌리 = path.join(임시, 'projects');
  const 진행경로 = path.join(임시, 'state', '진행.json');
  const 폴더 = 기록폴더;
  const 시작 = Date.now() - 3 * 3600000;
  const 경로 = {};
  for (const k of ['1', '2', '3']) {
    const s = 기록짓기(`8c8c8c0${k}-0000-0000-0000-000000000000`, 시작);
    s.글(0, '안내입니다.');
    s.사람(1, `기록 ${k}의 말`);
    s.글(2, '반영했습니다.');
    경로[k] = s.쓰기(뿌리, 폴더);
  }
  const 옵션 = { 기록뿌리: 뿌리, 폴더규칙: { 접두: [폴더], 꼴: [] }, 진행경로, 조용: 0, 일꾼: 0 };
  const 출력 = path.join(임시, 'out');

  // 둘째 기록을 열면 EBUSY(메시지에 경로와 가짜 비밀값이 든다).
  let 되돌림 = 열기막기((p) => p === 경로['2']);
  let 뽑음;
  try { 뽑음 = 회고.뽑기({ ...옵션, 세션들: ['8c8c8c01', '8c8c8c02', '8c8c8c03'], 출력 }); } finally { 되돌림(); }
  assert.deepEqual(뽑음.세션.map((x) => x.세션.slice(0, 8)), ['8c8c8c01', '8c8c8c03']);
  assert.deepEqual(뽑음.못읽은세션, [{ 세션: '8c8c8c02-0000-0000-0000-000000000000', 기록: 경로['2'], 까닭: 'EBUSY' }]);
  assert.equal(뽑음.고른수, 3);
  assert.ok(fs.existsSync(path.join(출력, '8c8c8c01.md')) && fs.existsSync(path.join(출력, '8c8c8c03.md')));
  assert.ok(!fs.existsSync(path.join(출력, '8c8c8c02.md')));
  const 목록글 = fs.readFileSync(뽑음.목록경로, 'utf8');
  const 목록 = JSON.parse(목록글);
  assert.deepEqual([목록.세션.map((x) => x.세션.slice(0, 8)), 목록.못읽은세션], [['8c8c8c01', '8c8c8c03'], 뽑음.못읽은세션]);
  assert.ok(!/열 수 없음|sk-ant|FAKEFAKE/.test(목록글), '목록에 오류 메시지 글이 실렸다');
  // 마침은 세션 배열만 읽는다. --세션으로 못 읽은 세션을 골라도 목록에 없다고 알린다.
  const 골라 = 회고.마침({ ...옵션, 목록: 뽑음.목록경로, 목록세션: ['8c8c8c02'], 실행: true });
  assert.deepEqual([골라.바꿈, 골라.건너뜀.map((x) => [x.세션, x.까닭])], [[], [['8c8c8c02', '목록에 없음']]]);
  const 마 = 회고.마침({ ...옵션, 목록: 뽑음.목록경로, 실행: true });
  assert.deepEqual(마.바꿈.map((x) => x.세션.slice(0, 8)), ['8c8c8c01', '8c8c8c03']);
  assert.deepEqual(Object.keys(JSON.parse(fs.readFileSync(진행경로, 'utf8')).파일).sort(), [경로['1'], 경로['3']].sort());
  assert.deepEqual(회고.대기(옵션).세션.map((x) => [x.세션.slice(0, 8), x.사람말수]), [['8c8c8c02', 1]], '못 읽은 세션이 대기에 남지 않았다');

  // 대기: 진행을 지운 새 자리에서 센다. 열다 난 오류, 훑다 난 오류(둘째로 열 때), 일꾼이 답하지 않아 직접 훑다 난 오류를 모두 못읽음으로 센다.
  const 새옵션 = (이름, 덧 = {}) => ({ ...옵션, 진행경로: path.join(임시, `state-${이름}`, '진행.json'), ...덧 });
  const 대기셈 = (r) => [r.세션.map((x) => x.세션.slice(0, 8)).sort(), r.못읽음.map((x) => [x.세션.slice(0, 8), x.까닭]), r.합계.못읽음, r.드러냄.못읽음];
  const 기대 = [['8c8c8c01', '8c8c8c03'], [['8c8c8c02', 'EBUSY']], 1, 1];
  되돌림 = 열기막기((p) => p === 경로['2']);
  try { assert.deepEqual(대기셈(회고.대기(새옵션('open'))), 기대, '열다 난 오류'); } finally { 되돌림(); }
  되돌림 = 열기막기((p, n) => p === 경로['2'] && n >= 2);
  try {
    const r = 회고.대기(새옵션('scan'));
    assert.deepEqual(대기셈(r), 기대, '훑다 난 오류');
    assert.equal(r.훑기.못읽음, 1);
  } finally { 되돌림(); }
  // 일꾼 스레드가 죽으면 주 스레드는 소식을 기다리다(일꾼기다림ms) 남은 일감을 직접 훑는다. 0으로 두어 그 길을 바로 탄다.
  되돌림 = 열기막기((p, n) => p === 경로['2'] && n >= 2);
  try {
    const r = 회고.대기(새옵션('worker', { 일꾼: 2, 일꾼문턱: 0, 일꾼기다림ms: 0, 캐시쓰기: false }));
    assert.deepEqual([r.훑기.일꾼, r.훑기.일꾼결과, r.훑기.직접, r.훑기.못읽음], [2, 0, 2, 1]);
    assert.deepEqual(대기셈(r), 기대, '일꾼이 답하지 않은 일감');
  } finally { 되돌림(); }
  const 일꾼만 = 회고.대기(새옵션('worker-ok', { 일꾼: 2, 일꾼문턱: 0, 일꾼기다림ms: 0, 캐시쓰기: false }));
  assert.deepEqual([일꾼만.세션.length, 일꾼만.못읽음.length, 일꾼만.합계.사람말], [3, 0, 3], '일꾼이 답하지 않아도 직접 훑어 모두 센다');

  // CLI: 미리 읽기로 자식 프로세스의 열기를 막는다. 대기는 못 읽은 기록 수를 보이고, 모두 못 읽은 뽑기는 목록을 쓰되 끝 코드 1이다.
  const 미리읽기 = 열기막기파일(임시);
  const 돌림 = 막는환경(뿌리, path.join(임시, 'state-cli', '진행.json'), 미리읽기, { RETRO_TEST_FAIL_OPEN: path.basename(경로['2']) });
  const 대 = 돌림('대기', '--조용', '0');
  assert.equal(대.status, 0, 대.stderr);
  assert.match(대.stdout, /\n {2}읽지 못한 기록 1개\(EBUSY 1\)\n/);
  assert.ok(!/hunter22|열 수 없음/.test(대.stdout));
  const 일부 = 돌림('뽑기', '8c8c8c01', '8c8c8c02', '-o', path.join(임시, 'cli-some'));
  assert.equal(일부.status, 0, 일부.stderr);
  assert.match(일부.stdout, /못 읽음 8c8c8c02-0000-0000-0000-000000000000 {2}EBUSY\. 발췌를 쓰지 않았고/);
  const 모두 = 돌림('뽑기', '8c8c8c02', '-o', path.join(임시, 'cli-none'));
  assert.equal(모두.status, 1, 모두.stderr);
  const 모두목록 = /목록: (.+)$/m.exec(모두.stdout)[1].trim();
  assert.deepEqual(JSON.parse(fs.readFileSync(모두목록, 'utf8')).못읽은세션.map((x) => x.까닭), ['EBUSY']);
  assert.ok(!/hunter22|열 수 없음/.test(모두.stdout + fs.readFileSync(모두목록, 'utf8')));
});

test('대기가 합계 아래 드러내는 줄 일곱(사람 표식 줄 · 막힌 세션 · 넘기는 옛말 · 조용하지 않은 기록 · 못 읽은 기록 · 목록에 오르지 못한 자리 · 가르친 종류)과 덧칸 · 모드 줄은 제 조건에서만 찍히고(첫째와 일곱째는 늘) --json의 드러냄과 같으며, 옛말만 남은 무인 세션의 옛말도 센다', (t) => {
  const 임시 = 임시폴더(t, 'surface');
  const 뿌리 = path.join(임시, 'projects');
  const 진행경로 = path.join(임시, 'state', '진행.json');
  const 폴더 = 기록폴더;
  const 지금 = Date.now();
  const 일 = 86400000;
  const 시 = 3600000;
  const 조용시각 = new Date(지금 - 7 * 시);
  const 파일 = 알던줄쓰기(path.join(임시, 'known', '알던줄.jsonl'), [가르침줄('type', 'voice-memo'), 가르침줄('type', 'user'), '{깨진 줄']);
  // 가: 스무 날 전 말(옛말) 뒤에 말씀 둘(하나는 origin에 칸이 붙음, 하나는 commandMode bash인 대기열), 자동말, 지시문, 빈 글, 가르친 종류의 줄.
  const 가시작 = 지금 - 8 * 시;
  const 가옛 = 기록짓기('9d9d9d01-0000-0000-0000-000000000000', 지금 - 20 * 일);
  가옛.사람(0, '스무 날 전 말');
  const 가경로 = 가옛.쓰기(뿌리, 폴더);
  const 가 = 기록짓기('9d9d9d01-0000-0000-0000-000000000000', 가시작);
  가.사람(1, '첫 말씀', { 기타: { origin: { kind: 'human', source: 'app' } } });
  가.사람(2, '이어서 해');
  가.사람(3, 'Background (from the session that started this one):\n앞 세션의 지시');
  가.사람(4, '<system-reminder>알림만</system-reminder>');
  가.대기열(5, '일하는 중의 말', { 모드: 'bash' });
  가.줄들.push(`{"type":"voice-memo","timestamp":"${new Date(가시작 + 6 * 60000).toISOString()}"}`);
  가.글(7, '반영했습니다.');
  fs.appendFileSync(가경로, 가.글모음());
  // 나: 스무 날 전 말만 남고 최근에는 답뿐인 기록(무인, 옛말 1).
  const 나옛 = 기록짓기('9d9d9d02-0000-0000-0000-000000000000', 지금 - 20 * 일);
  나옛.사람(0, '나의 스무 날 전 말');
  const 나경로 = 나옛.쓰기(뿌리, 폴더);
  const 나 = 기록짓기('9d9d9d02-0000-0000-0000-000000000000', 가시작);
  나.글(0, '예약 회차의 답');
  fs.appendFileSync(나경로, 나.글모음());
  // 다: 사흘 하고 한 시간 전의 모르는 줄로 막힌 기록.
  const 다 = 기록짓기('9d9d9d03-0000-0000-0000-000000000000', 지금 - 3 * 일 - 시);
  다.글(0, '안내');
  다.줄들.push(`{"type":"mystery-kind","timestamp":"${new Date(지금 - 3 * 일 - 시).toISOString()}"}`);
  const 다경로 = 다.쓰기(뿌리, 폴더);
  // 라: 지금 쓰이는(조용하지 않은) 기록. 진행 기록은 첫 줄까지 읽었고 닷새 하고 한 시간 전에 넘겼다. 넘긴 지 문턱(36시간)이 넘었고
  // 안 읽은 말(닷새 하고 두 시간 전)도 문턱보다 오래돼 늦은 기록이 된다. 조용선 뒤 말씀이 없어 끝까지 읽는다.
  // 말가장오래날 5는 닷새 하고 두 시간 전이라 엿새까지 22시간의 여유가 있다(느린 PC에서도 날 수가 바뀌지 않는다).
  const 라 = 기록짓기('9d9d9d04-0000-0000-0000-000000000000', 지금 - 5 * 일 - 2 * 시);
  라.사람(0, '라의 첫 말');
  라.사람(1, '라의 둘째 말');
  const 라경로 = 라.쓰기(뿌리, 폴더);
  const 첫줄끝 = Buffer.byteLength(`${라.줄들[0]}\n`);
  // 마: 열면 EBUSY가 나는 기록(CLI 미리 읽기로 막는다).
  const 마 = 기록짓기('9d9d9d05-0000-0000-0000-000000000000', 가시작);
  마.사람(0, '마의 말');
  const 마경로 = 마.쓰기(뿌리, 폴더);
  for (const p of [가경로, 나경로, 다경로, 마경로]) fs.utimesSync(p, 조용시각, 조용시각);
  fs.mkdirSync(path.dirname(진행경로), { recursive: true });
  fs.writeFileSync(진행경로, JSON.stringify({ 판: 1, 파일: { [라경로]: { bytes: 첫줄끝, mtimeMs: 지금 - 5 * 일, 마침시각: new Date(지금 - 5 * 일 - 시).toISOString() } } }));

  const 미리읽기 = 열기막기파일(임시);
  const 돌림 = 막는환경(뿌리, 진행경로, 미리읽기, { SYNK_RETRO_KNOWN: 파일, RETRO_TEST_FAIL_OPEN: path.basename(마경로) });
  const 제이슨 = JSON.parse(돌림('대기', '--json').stdout);
  const 글 = 돌림('대기');
  assert.equal(글.status, 0, 글.stderr);
  const d = 제이슨.드러냄;
  const 최근 = new Date(가시작 + 5 * 60000).toISOString();
  // 말씀 셋은 가의 둘과 늦은 기록 라의 하나다(라의 말은 닷새 넘게 전이라 최근은 그대로 가의 것이다).
  assert.deepEqual(d.표식, { 수: 6, 말씀: 3, 자동말: 1, 지시문: 1, 빈글: 1, 프로그램: 0, 최근, 물음답: 0, 고른답: 0, 답대신: 0 });
  const 라줄 = 제이슨.세션.find((x) => x.세션.startsWith('9d9d9d04'));
  assert.deepEqual([라줄.늦음, 라줄.무인, 라줄.사람말수, 라줄.시작바이트, 라줄.끝바이트], [true, false, 1, 첫줄끝, fs.statSync(라경로).size]);
  assert.deepEqual([d.막힘.세션, d.막힘.줄, d.막힘.까닭, d.막힘.이름, d.막힘.가장오래날], [1, 1, { 종류: 1 }, [{ 까닭: '종류', 이름: 'mystery-kind', 수: 1 }], 3]);
  assert.equal(d.옛말, 2, '옛말만 남은 무인 세션의 옛말이 빠졌다');
  assert.deepEqual(제이슨.세션.find((x) => x.세션.startsWith('9d9d9d02')).무인, true);
  assert.deepEqual(d.안조용, { 기록: 1, 가장오래날: 5, 늦음: 1, 말가장오래날: 5 });
  assert.deepEqual([d.못읽음, 제이슨.합계.못읽음, 제이슨.못읽음.map((x) => [x.세션.slice(0, 8), x.까닭])], [1, 1, [['9d9d9d05', 'EBUSY']]]);
  // 목록에 올리지 못한 자리가 없으면 0이고 그 줄은 찍히지 않는다(0이 아닐 때는 아래 「목록에 올리지 못한 자리」 시험들이 본다).
  assert.deepEqual([d.못오름, 제이슨.못오름], [0, []]);
  assert.ok(!글.stdout.includes('목록에 올리지 못한 자리'), '못오름이 0인데 그 줄이 찍혔다');
  assert.deepEqual([d.가르침.수, d.가르침.쌍, d.가르침.무시, d.가르침.못읽음], [1, [{ 칸: 'type', 이름: 'voice-memo' }], 2, '']);
  assert.deepEqual([d.덧칸, d.모드], [[{ 이름: 'source', 수: 1 }], [{ 이름: 'bash', 수: 1 }]]);
  // 사람이 읽는 줄은 --json과 같은 값이다.
  const KST글 = new Date(Date.parse(최근) + 9 * 시).toISOString().slice(0, 16).replace('T', ' ');
  const 줄들 = [
    `  사람 표식 줄 ${d.표식.수}개(말씀 ${d.표식.말씀}, 자동말 ${d.표식.자동말}, 지시문 ${d.표식.지시문}, 빈 글 ${d.표식.빈글}, 프로그램 세션 ${d.표식.프로그램}) · 가장 최근 ${KST글} KST · 물음에 적으신 답 0 · 보기로 고르신 답 0`,
    `  막힌 세션 ${d.막힘.세션}개 · 모르는 줄 ${d.막힘.줄}줄(처음 보는 맨 위 type 1; 이름 종류 mystery-kind 1) · 가장 오래 막힌 날 ${d.막힘.가장오래날}일`,
    `  14일을 넘겨 읽지 않고 넘기는 말 ${d.옛말}개`,
    `  조용하지 않아 이번에 건너뛴 기록 ${d.안조용.기록}개 · 가장 오래 못 읽은 날 ${d.안조용.가장오래날}일 · 끊어 읽을 기록 ${d.안조용.늦음}개 · 가장 오래 기다린 말 ${d.안조용.말가장오래날}일`,
    `  읽지 못한 기록 ${d.못읽음}개(EBUSY 1)`,
    `  회고가 가르친 종류 ${d.가르침.수}개(맨 위 type voice-memo) · 알던줄 파일에서 무시한 줄 ${d.가르침.무시}개`,
    '  origin에 덧붙은 칸: source 1',
    '  prompt가 아닌 commandMode: bash 1',
  ];
  const 출력줄 = 글.stdout.split(/\r?\n/);
  const 합계자리 = 출력줄.findIndex((x) => x.startsWith('  합계: '));
  assert.ok(합계자리 > 0, 글.stdout);
  assert.deepEqual(출력줄.slice(합계자리 + 1, 합계자리 + 1 + 줄들.length), 줄들);
  assert.match(출력줄[합계자리 + 1 + 줄들.length], /^ {2}막힘: .*알던줄 파일에 한 줄을 더하면 풀립니다\. .*「기획이 장으로 올릴 것」에 올립니다\.$/);
  // 막고 있는 줄을 모두 열어 볼 자리가 어디에 있는지도 알린다(조용하지 않은 기록까지 훑는 --조용 0으로, 근거가 온전할 때만 나온다는 것까지).
  assert.ok(출력줄[합계자리 + 1 + 줄들.length].includes('막고 있는 줄의 자리는 대기 --json --조용 0의 모르는종류에 있습니다('), '막힘 안내에 줄의 자리를 찾는 곳이 없다');
  assert.ok(출력줄[합계자리 + 1 + 줄들.length].includes('모르는종류근거의 온전이 참일 때만 자리가 나옵니다'), '막힘 안내에 자리가 나오는 조건이 없다');
  for (const 말 of ['첫 말씀', '일하는 중의 말', '앞 세션의 지시', '알림만', '스무 날 전 말', 'hunter22', '라의 둘째 말']) assert.ok(!글.stdout.includes(말), `대기 출력에 ${말}이 찍혔다`);
  assert.match(글.stdout, /9d9d9d04-0000-0000-0000-000000000000 .*\(쓰이는 중, 끊어 읽음\)$/m);

  // 0일 때: 첫째와 일곱째만 찍히고 나머지는 찍히지 않는다. --json은 0과 빈 값이다.
  const 빈뿌리 = path.join(임시, 'projects-quiet');
  const 한 = 기록짓기('9e9e9e01-0000-0000-0000-000000000000', 가시작);
  한.사람(0, '조용한 말');
  fs.utimesSync(한.쓰기(빈뿌리, 폴더), 조용시각, 조용시각);
  const 빈돌림 = 가짜환경(빈뿌리, path.join(임시, 'state-quiet', '진행.json'));
  const 빈제이슨 = JSON.parse(빈돌림('대기', '--json').stdout).드러냄;
  assert.deepEqual(빈제이슨, {
    표식: { 수: 1, 말씀: 1, 자동말: 0, 지시문: 0, 빈글: 0, 프로그램: 0, 최근: new Date(가시작).toISOString(), 물음답: 0, 고른답: 0, 답대신: 0 },
    막힘: { 세션: 0, 줄: 0, 까닭: {}, 이름: [], 가장오래날: null },
    옛말: 0,
    안조용: { 기록: 0, 가장오래날: null, 늦음: 0, 말가장오래날: null },
    못읽음: 0,
    못오름: 0,
    가르침: { 수: 0, 쌍: [], 무시: 0, 못읽음: '', 경로: path.resolve(process.env.SYNK_RETRO_KNOWN) },
    덧칸: [],
    모드: [],
  });
  const 빈글 = 빈돌림('대기');
  assert.ok(!빈글.stdout.includes('목록에 올리지 못한 자리'), '못오름이 0인데 그 줄이 찍혔다');
  const 빈줄 = 빈글.stdout.split(/\r?\n/);
  const 빈합계 = 빈줄.findIndex((x) => x.startsWith('  합계: '));
  assert.deepEqual(빈줄.slice(빈합계 + 1).filter(Boolean), [
    `  사람 표식 줄 1개(말씀 1, 자동말 0, 지시문 0, 빈 글 0, 프로그램 세션 0) · 가장 최근 ${new Date(가시작 + 9 * 시).toISOString().slice(0, 16).replace('T', ' ')} KST · 물음에 적으신 답 0 · 보기로 고르신 답 0`,
    '  회고가 가르친 종류 0개',
  ]);
});

test('대기 --json의 모르는종류는 종류마다 까닭 · 이름 · 줄 수 · 세션 수와 그 종류의 줄이 시작하는 자리(기록마다 묶음)만 내고 값은 싣지 않으며, 깨진 줄(까닭 깨짐)도 자리가 나오고, 한 기록에 종류가 스물다섯 가지여도 모두 같은 꼴로 나오며, 줄을 덧붙이면 앞 대기의 캐시가 있어도 처음부터 다시 훑어 그 줄의 자리가 뒤에 더해진다', (t) => {
  const 임시 = 임시폴더(t, 'unknown-shape');
  const 뿌리 = path.join(임시, 'projects');
  const 진행경로 = path.join(임시, 'state', '진행.json');
  const 폴더 = 기록폴더;
  const 시작 = Date.now() - 3 * 3600000;
  const ts = new Date(시작 + 60000).toISOString();
  const 가짜비밀 = 'sk-ant-api03-FAKEFAKEFAKEFAKEFAKE1234';
  const 수수께끼 = JSON.stringify({
    type: 'mystery-kind', note: 가짜비밀, nested: { inner: 'hunter22-가짜-값', n: 5, 'Bad Key!': '숨은값' }, 'Bad Key!': '값값', flag: true, list: [1, 2, 3], timestamp: ts,
  });
  const 넓은 = JSON.stringify(Object.fromEntries([['type', 'wide-kind'], ...Array.from({ length: 50 }, (_, i) => [`k${String(i).padStart(2, '0')}`, i])]));
  const 깨진 = `이 줄은 JSON이 아니다 ${가짜비밀}`;
  const 가경로 = 줄든세션(뿌리, 'aa11aa11-0000-0000-0000-000000000000', 시작, [수수께끼, 넓은, 깨진], 폴더);
  const 나경로 = 줄든세션(뿌리, 'aa22aa22-0000-0000-0000-000000000000', 시작, [수수께끼], 폴더);
  const 많은 = Array.from({ length: 25 }, (_, i) => `{"type":"many-${String(i).padStart(2, '0')}","timestamp":"${ts}"}`);
  const 다경로 = 줄든세션(뿌리, 'aa33aa33-0000-0000-0000-000000000000', 시작, 많은, 폴더);
  const 자리 = (경로, 줄) => Buffer.from(fs.readFileSync(경로)).indexOf(Buffer.from(`${줄}\n`));

  const 돌림 = 가짜환경(뿌리, 진행경로);
  const 제이슨글 = 돌림('대기', '--조용', '0', '--json').stdout;
  // 칸 이름도 싣지 않는다(앞 판은 줄을 합친 꼴로 칸 이름을 냈다).
  for (const 값 of [가짜비밀, 'FAKEFAKE', 'hunter22', '숨은값', '값값', 'Bad Key!', 'JSON이 아니다', 'nested']) assert.ok(!제이슨글.includes(값), `--json에 ${값}이 실렸다`);
  const 종류 = JSON.parse(제이슨글).모르는종류;
  const 찾기 = (이름) => 종류.find((x) => x.이름 === 이름);
  // 가와 나에 같은 줄이 하나씩 있다. 자리는 기록마다 한 묶음이다(기록은 경로 차례). 줄 하나를 근거로 고르는 칸(첫자리 · 긴글)이나
  // 줄을 합친 꼴(꼴 · 꼴없는세션)은 없다.
  assert.deepEqual(찾기('mystery-kind'), {
    까닭: '종류',
    이름: 'mystery-kind',
    줄: 2,
    세션: 2,
    자리: [{ 기록: 가경로, 바이트: [자리(가경로, 수수께끼)] }, { 기록: 나경로, 바이트: [자리(나경로, 수수께끼)] }],
  });
  // 칸이 쉰한 개인 줄도 칸 수와 상관없이 같은 꼴이다.
  assert.deepEqual(찾기('wide-kind'), { 까닭: '종류', 이름: 'wide-kind', 줄: 1, 세션: 1, 자리: [{ 기록: 가경로, 바이트: [자리(가경로, 넓은)] }] });
  // 풀리지 않는 줄(까닭 깨짐)도 자리가 나온다.
  assert.deepEqual(종류.find((x) => x.까닭 === '깨짐'), { 까닭: '깨짐', 이름: '', 줄: 1, 세션: 1, 자리: [{ 기록: 가경로, 바이트: [자리(가경로, 깨진)] }] });
  // 다에는 스물다섯 종류가 있다. 종류가 몇 가지든 모두 같은 꼴로 나온다(앞 판은 한 기록에 스무 가지가 넘으면 그 기록의 종류를 꼴 없이 냈다).
  const 많은종류 = 종류.filter((x) => x.이름.startsWith('many-'));
  assert.equal(많은종류.length, 25);
  for (const x of 많은종류) {
    const 바이트 = 자리(다경로, 많은[Number(x.이름.slice(5))]);
    assert.deepEqual(x, { 까닭: '종류', 이름: x.이름, 줄: 1, 세션: 1, 자리: [{ 기록: 다경로, 바이트: [바이트] }] }, x.이름);
  }
  assert.equal(종류.length, 28, '위에서 본 종류 말고 다른 항목이 있다');
  // 가에 같은 줄을 하나 더 덧붙이면 줄 수가 늘고 그 줄의 자리가 가의 묶음 뒤에 더해진다. 앞 대기가 캐시를 남겼어도 CLI 대기는 모르는
  // 종류의 자리를 캐시의 셈으로 내지 않고 처음부터 다시 훑어 낸다(셋째 검수 GA1). 캐시로 이어 훑은 셈이 처음부터 훑은 것과 같은지는
  // 아래 「캐시로 이어 훑어도 처음부터 훑은 것과 같다」 시험이 본다.
  const 덧자리 = fs.statSync(가경로).size;
  const 덧 = `${수수께끼}\n`;
  fs.appendFileSync(가경로, 덧);
  const 이어 = JSON.parse(돌림('대기', '--조용', '0', '--json').stdout);
  assert.equal(이어.읽은바이트, [가경로, 나경로, 다경로].reduce((n, p) => n + fs.statSync(p).size, 0), '캐시 없이 처음부터 다시 훑지 않았다');
  assert.deepEqual(이어.모르는종류근거, { 온전: true, 조용하지않은기록: 0, 못읽은기록: 0, 목록에못오른자리: 0, 일수: 14, 캐시로이은기록: 0 });
  assert.deepEqual(이어.모르는종류.find((x) => x.이름 === 'mystery-kind'), {
    까닭: '종류',
    이름: 'mystery-kind',
    줄: 3,
    세션: 2,
    자리: [{ 기록: 가경로, 바이트: [자리(가경로, 수수께끼), 덧자리] }, { 기록: 나경로, 바이트: [자리(나경로, 수수께끼)] }],
  });
  assert.deepEqual(이어.모르는종류.filter((x) => x.이름 !== 'mystery-kind'), 종류.filter((x) => x.이름 !== 'mystery-kind'));
  // 화면 출력에는 종류 이름과 수까지만 보인다.
  const 글 = 돌림('대기', '--조용', '0');
  assert.match(글.stdout, /이름 종류 many-00 1/);
  for (const 칸 of ['nested', 'note', 'k38', 'flag', 'JSON이 아니다', 'hunter22', 'FAKEFAKE']) assert.ok(!글.stdout.includes(칸), `화면 출력에 ${칸}이 찍혔다`);
});

// ── 여덟째 판 2단계: 줄마다 가리는 문 · 훑는 도중의 캐시(12-03 설계 검토 물음 4, 2단계 지시) ─────────────

const 줄끝 = String.fromCharCode(0x2028);
const 문단끝 = String.fromCharCode(0x2029);
// 도구가 발췌의 줄을 가르는 줄바꿈(\r\n, \r, \n, U+2028, U+2029). U+2028 · U+2029는 글자 코드로 짓는다.
const 줄나눔 = new RegExp(`\\r\\n|[\\r\\n${줄끝}${문단끝}]`);

// 가짜 비밀값. 실제 서비스의 키 꼴을 통째로 적지 않고 머리를 조각으로 이어 짓는다. 값마다 찾을 표(Zq9x<16진 4자리>Wv)를 가려질 자리에 심는다.
const 표머리 = ['Zq', '9x'].join('');
const 비밀표 = (n) => `${표머리}${n.toString(16).padStart(4, '0')}Wv`;
const 비밀표꼴 = new RegExp(`${표머리}([0-9a-f]{4})Wv`);
const 열쇠값비밀 = (m) => `${['pass', 'word'].join('')}=${m}x`;
const 메일비밀 = (m) => `${m}@example.invalid`;
// 이름 꼴(영문자 · 숫자 · _ . : -)로만 된 비밀값. 칸 이름(열쇠)에 심는다. 이름글 규칙을 지나는 길이라 가리는 식이 알아봐야만 막힌다.
const 이름꼴비밀 = [
  (m) => `${['s', 'k-'].join('')}${m}abcdefgh`,
  (m) => `${['gh', 'p_'].join('')}${m}abcdefghij`,
  (m) => `${['AI', 'za'].join('')}${m}abcdefgh`,
  (m) => `${['xo', 'xb-'].join('')}${m}12345678`,
  (m) => `${['ey', 'J'].join('')}${m}ab.cdefghijkl.mnop`,
  (m) => `${m}${['ABCdef', '123GHI', 'jkl456', 'MNOpqr'].join('')}`,
];
// 글 값에 심는 비밀값(빈칸이 든 꼴 포함). 가리는 식의 갈래마다 하나다.
const 글꼴비밀 = [
  ...이름꼴비밀,
  열쇠값비밀,
  (m) => `${['tok', 'en'].join('')}: ${m}`,
  (m) => `${['Bear', 'er'].join('')} ${m}abcdefgh`,
  (m) => `https://example.invalid/cb?${['co', 'de'].join('')}=${m}`,
  메일비밀,
  (m) => `비밀번호는 ${m}x1`,
];

/** 글 잎이 많은 가짜 기록 한 벌(줄마다 푼 값). 사람 말 다섯(글 · 그림 · 문서 · 대기열 둘)과 도구 열셋, 훅 첨부, 도구 결과, 끊김 표시, AI 글. */
function 잎많은줄들(세션, 시작) {
  const s = 기록짓기(세션, 시작);
  const 뿌리 = 'C:\\fake\\SYNK-appsscript';
  s.훅문맥(0, '훅이 붙인 문맥');
  s.글(1, '직전 AI 글입니다.');
  s.사람(2, `컷 3을 줄여줘. ${편}/컷표.md를 봐`);
  s.답(3, [
    { type: 'text', text: '직후 AI 글입니다.' },
    { type: 'tool_use', id: 't1', name: 'Bash', input: { command: `cd "C:/fake/SYNK-appsscript" && node tools/영상기준.js "${편}"`, description: '기준 보기' } },
    { type: 'tool_use', id: 't2', name: 'Edit', input: { file_path: `${뿌리}\\docs\\마케팅\\LAB_테스트_20261201\\컷표.md`, old_string: '옛 글', new_string: '새 글' } },
    { type: 'tool_use', id: 't3', name: 'Write', input: { file_path: `${뿌리}\\docs\\note.md`, content: '쓴 글' } },
    { type: 'tool_use', id: 't4', name: 'Read', input: { file_path: `${뿌리}\\docs\\read.md` } },
    { type: 'tool_use', id: 't5', name: 'Grep', input: { pattern: '찾을말', path: `${뿌리}\\docs`, glob: '*.md' } },
    { type: 'tool_use', id: 't6', name: 'Glob', input: { pattern: '**/*.md', path: `${뿌리}\\tools` } },
    { type: 'tool_use', id: 't7', name: 'Skill', input: { skill: '굽기전검수', args: 편 } },
    { type: 'tool_use', id: 't8', name: 'Agent', input: { subagent_type: 'general-purpose', description: '찾기 맡김', prompt: '찾아 줘' } },
    { type: 'tool_use', id: 't9', name: 'WebSearch', input: { query: '검색어' } },
    { type: 'tool_use', id: 't10', name: 'WebFetch', input: { url: 'https://example.invalid/page', prompt: '읽어 줘' } },
    { type: 'tool_use', id: 't11', name: 'mcp__srv__publish_doc', input: { title: '문서 제목', body: '본문' } },
    { type: 'tool_use', id: 't12', name: 'CustomTool', input: { message: '알림 글' } },
    { type: 'tool_use', id: 't13', name: 'TodoWrite', input: { todos: [{ content: '할 일', status: 'pending', activeForm: '하는 중' }] } },
  ]);
  s.결과(3, 't1', '기준 통과');
  s.사람(4, '그림과 함께 보낸 말', { 그림: 1, 그림바이트: 40 });
  s.사람(5, '문서를 보낸 말');
  // 문서 블록이 든 사용자 줄: 방금 지은 줄의 본문을 문서 블록과 글 블록의 배열로 바꾼다.
  const 문서줄 = JSON.parse(s.줄들.pop());
  문서줄.message.content = [{ type: 'document', source: { type: 'text', media_type: 'text/plain', data: '문서 안의 글' }, title: '문서 제목' }, { type: 'text', text: 문서줄.message.content }];
  s.줄들.push(JSON.stringify(문서줄));
  s.대기열(6, '일하는 중에 친 말', { 원: { kind: 'human', source: 'keyboard' } });
  s.대기열(7, '셸 모드로 친 말', { 모드: 'bash' });
  s.원없음(8, '[Request interrupted by user]', { rowSource: 'harness' });
  s.글(9, '마무리 AI 글입니다.');
  return s.줄들.map((x) => JSON.parse(x));
}

/** 값의 모든 글 잎(글 값)과 열쇠 잎(객체의 칸 이름)의 길. 칸 이름을 손으로 적지 않으니 다음에 더한 칸도 걸린다. */
function 잎들(값, 길 = []) {
  if (typeof 값 === 'string') return [{ 종류: '값', 길 }];
  if (Array.isArray(값)) return 값.flatMap((v, i) => 잎들(v, [...길, i]));
  if (값 && typeof 값 === 'object') return Object.keys(값).flatMap((k) => [{ 종류: '열쇠', 길: [...길, k] }, ...잎들(값[k], [...길, k])]);
  return [];
}

/** 그 잎 하나에만 비밀값을 심은 사본. 글 값은 「값 비밀」로, 칸 이름은 「이름_비밀」로 바꾼다(칸 차례는 그대로). */
function 잎심기(o, 잎, 비밀) {
  const 사본 = JSON.parse(JSON.stringify(o));
  const 부모 = 잎.길.slice(0, -1).reduce((x, k) => x[k], 사본);
  const 끝 = 잎.길[잎.길.length - 1];
  if (잎.종류 === '값') {
    부모[끝] = `${부모[끝]} ${비밀}`;
    return 사본;
  }
  const 새 = {};
  for (const k of Object.keys(부모)) 새[k === 끝 ? `${k}_${비밀}` : k] = 부모[k];
  for (const k of Object.keys(부모)) delete 부모[k];
  return Object.assign(부모, 새) && 사본;
}

/** 모든 글 값에 f를 건 사본. */
function 글잎바꾸기(값, f) {
  if (typeof 값 === 'string') return f(값);
  if (Array.isArray(값)) return 값.map((v) => 글잎바꾸기(v, f));
  if (값 && typeof 값 === 'object') return Object.fromEntries(Object.entries(값).map(([k, v]) => [k, 글잎바꾸기(v, f)]));
  return 값;
}

test('기록의 모든 글 잎(값과 칸 이름)과 편 폴더 이름에 서로 다른 가짜 비밀값을 하나씩 심어도 발췌 · 목록 · 대기 --json · 대기 · 뽑기 · 마침 출력 어디에도 남지 않고, 쓰인 발췌의 절 수는 목록의 사람 말 수와 같다', (t) => {
  const 임시 = 임시폴더(t, 'all-leaves');
  const 뿌리 = path.join(임시, 'projects');
  const 진행경로 = path.join(임시, 'state', '진행.json');
  const 폴더 = 기록폴더;
  const 시작 = Date.now() - 3 * 3600000;
  const 세션id = (n) => `c0de${n.toString(16).padStart(4, '0')}-0000-0000-0000-000000000000`;
  const 쓰기 = (n, 줄들) => {
    const d = path.join(뿌리, 폴더);
    fs.mkdirSync(d, { recursive: true });
    fs.writeFileSync(path.join(d, `${세션id(n)}.jsonl`), `${줄들.map((o) => JSON.stringify(o)).join('\n')}\n`);
  };
  const 바탕 = 잎많은줄들(세션id(0), 시작);
  쓰기(0, 바탕);
  const 심은 = new Map();
  let n = 0;
  바탕.forEach((줄, i) => {
    for (const 잎 of 잎들(줄)) {
      n += 1;
      const 비밀 = (잎.종류 === '열쇠' ? 이름꼴비밀[n % 이름꼴비밀.length] : 글꼴비밀[n % 글꼴비밀.length])(비밀표(n));
      쓰기(n, 바탕.map((o, j) => (j === i ? 잎심기(o, 잎, 비밀) : o)));
      심은.set(n, `${i}번 줄(${줄.type}) ${잎.종류} ${잎.길.join('.')}`);
    }
  });
  // 편 폴더 이름: 말씀 · 명령 · 스킬 인자의 편 폴더 이름 안에 비밀값을 넣는다(빈칸 없는 꼴만 편 폴더 꼴을 지난다).
  const 편변형 = [];
  for (const 꼴 of [...이름꼴비밀, 열쇠값비밀, 메일비밀]) {
    n += 1;
    const 새편 = `docs/마케팅/LAB_${꼴(비밀표(n))}_20261201`;
    쓰기(n, 바탕.map((o) => 글잎바꾸기(o, (s) => s.split(편).join(새편))));
    심은.set(n, `편 폴더 이름 ${새편}`);
    편변형.push(세션id(n));
  }

  const 돌림 = 가짜환경(뿌리, 진행경로);
  const 출력 = path.join(임시, 'out');
  const 나온 = [];
  const 돌려보기 = (이름, ...인자) => {
    const r = 돌림(...인자);
    나온.push([`${이름} 화면`, r.stdout], [`${이름} 오류 출력`, r.stderr]);
    return r;
  };
  const 제이슨 = 돌려보기('대기 --json', '대기', '--json', '--조용', '0');
  assert.equal(제이슨.status, 0, 제이슨.stderr);
  assert.equal(돌려보기('대기', '대기', '--조용', '0').status, 0);
  const 뽑음 = 돌려보기('뽑기', '뽑기', ...Array.from({ length: n + 1 }, (_, k) => 세션id(k).slice(0, 8)), '-o', 출력);
  assert.equal(뽑음.status, 0, 뽑음.stderr);
  const 목록경로 = /목록: (.+)/.exec(뽑음.stdout)[1].trim();
  assert.equal(돌려보기('마침 --목록', '마침', '--목록', 목록경로).status, 0);
  assert.equal(돌려보기('마침 --무인', '마침', '--무인', '--조용', '0').status, 0);
  for (const 파일 of fs.readdirSync(출력)) 나온.push([파일, fs.readFileSync(path.join(출력, 파일), 'utf8')]);
  for (const [무엇, 글] of 나온) {
    const m = 비밀표꼴.exec(글);
    assert.ok(!m, m ? `${무엇}에 ${심은.get(parseInt(m[1], 16))}에 심은 값이 남았다: …${글.slice(Math.max(0, m.index - 80), m.index + 30)}…` : '');
  }

  // 바탕(심지 않은 세션)은 막히지 않고 사람 말 다섯, 덧붙은 칸과 prompt가 아닌 모드를 지난다(그 길들에도 심은 값이 지나갔다는 뜻이다).
  const 대기 = JSON.parse(제이슨.stdout);
  const 바탕줄 = 대기.세션.find((x) => x.세션 === 세션id(0));
  assert.deepEqual([바탕줄.사람말수, 바탕줄.막힘, 바탕줄.덧칸, 바탕줄.모드], [5, false, [{ 이름: 'source', 수: 1 }], [{ 이름: 'bash', 수: 1 }]]);
  assert.ok(대기.합계.막힘 > 0 && 대기.합계.사람있음 > 0, '심은 값이 막힌 세션과 막히지 않은 세션 양쪽을 지나지 않았다');
  // 쓰인 발췌의 절 수는 목록의 사람 말 수와 같다. 편 폴더 변형은 발췌 머리의 「보인 편 폴더」 줄을 지났다.
  const 목록 = JSON.parse(fs.readFileSync(목록경로, 'utf8'));
  assert.ok(목록.세션.length > n / 2, `발췌를 쓴 세션이 ${목록.세션.length}개뿐이다`);
  for (const x of 목록.세션) {
    const 글들 = x.발췌.map((f) => fs.readFileSync(path.join(출력, f.이름), 'utf8'));
    assert.equal(글들.reduce((k, 글) => k + 절머리들(글).length, 0), x.사람말수, `${x.세션}의 절 수`);
    if (편변형.includes(x.세션)) assert.match(글들[0], /^- 보인 편 폴더: docs\/마케팅\/\S*\[(?:지움|메일)\]\S* \(3\)/m, `${x.세션}의 편 폴더 줄`);
  }
  // 뼈대라서 가리지 않는 값: 세션 id(기록 파일 이름, 발췌 제목 · 목록의 세션)와 기록 경로(「- 기록:」 줄, 목록 · --json의 기록).
  // 가리면 회고가 기록을 찾지 못하고 마침이 그 기록을 넘기지 못한다. 그래서 이 시험은 비밀값을 기록 경로가 아닌 기록 안의 글에만 심는다.
});

/** 문 앞의 줄 목록과 문을 지난 글을 줄마다 맞대어 뼈대 줄이 그대로인지 본다. 내용 줄은 줄바꿈 글자로 갈린 조각 수만큼 차지한다. 뼈대 줄 수를 준다. */
function 뼈대그대로(줄들, 글) {
  const 나온 = 글.split('\n');
  let i = 0;
  let 뼈대수 = 0;
  for (const x of 줄들) {
    if (x.뼈대 === true) {
      assert.equal(나온[i], x.글, '문이 뼈대 줄을 바꿨다');
      i += 1;
      뼈대수 += 1;
    } else i += String(x.글).split(줄나눔).length;
  }
  assert.equal(i, 나온.length);
  return 뼈대수;
}

test('물음 4의 표 여섯 줄: 작업 폴더 · 도구 이름의 끝 표시 없는 PEM 머리, password:로 끝난 말씀, secret=로 끝난 「그 뒤 한 일」, 전화번호 꼴 말씀 열쇠, 토큰 꼴 폴더의 기록 경로에서도 절과 뼈대 줄이 그대로다', (t) => {
  const 임시 = 임시폴더(t, 'door-table');
  const 뿌리 = path.join(임시, 'projects');
  const 진행경로 = path.join(임시, 'state', '진행.json');
  const 시작 = Date.now() - 3 * 3600000;
  const 토큰폴더 = ['ABCdef', '123GHI', 'jkl456', 'MNOpqr', '789STU', 'vwx012'].join('');
  const PEM머리 = ['-----BEGIN', ' A', '-----'].join('');
  // 말씀 둘과 그 사이의 도구 하나가 든 세션. 덧: { 첫말, 도구이름, 명령, cwd, 첫uuid, 폴더 }.
  const 두말 = (id, 덧 = {}) => {
    const s = 기록짓기(id, 시작);
    s.글(0, '안내입니다.');
    s.사람(1, 덧.첫말 || '첫 말씀', 덧.첫uuid ? { 기타: { uuid: 덧.첫uuid } } : {});
    s.답(2, [{ type: 'text', text: '첫 답' }, { type: 'tool_use', id: 'b1', name: 덧.도구이름 || 'Bash', input: { command: 덧.명령 || 'node tools/x.js' } }]);
    s.사람(3, '둘째 말씀');
    s.글(4, '둘째 답');
    if (덧.cwd) s.줄들.splice(0, s.줄들.length, ...s.줄들.map((x) => JSON.stringify({ ...JSON.parse(x), cwd: 덧.cwd })));
    return s.쓰기(뿌리, 덧.폴더 || 접두);
  };
  // 전화번호 꼴 말씀 열쇠: 첫 말씀의 uuid를 바꿔 가며 열쇠(sha256("<세션>|<uuid>|<timestamp>") 앞 12자)가 가리는 식에 걸리는 것을 찾는다.
  const 열쇠세션 = 'f0f0f005-0000-0000-0000-000000000000';
  const 첫시각 = new Date(시작 + 60000).toISOString();
  let 첫uuid = '';
  let 열쇠 = '';
  for (let k = 0; !열쇠; k += 1) {
    const 후보 = sha글(`${열쇠세션}|u-${k}|${첫시각}`).slice(0, 12);
    if (회고.비밀만지우기(후보) !== 후보) { 첫uuid = `u-${k}`; 열쇠 = 후보; }
  }
  const 줄들 = [
    ['f0f0f001', { cwd: PEM머리 }],
    ['f0f0f002', { 도구이름: PEM머리 }],
    ['f0f0f003', { 첫말: '이걸로 설정해 password:' }],
    ['f0f0f004', { 명령: 'echo secret=' }],
    ['f0f0f005', { 첫uuid }],
    ['f0f0f006', { 폴더: 토큰폴더 }],
  ];
  const 경로 = Object.fromEntries(줄들.map(([앞, 덧]) => [앞, 두말(`${앞}-0000-0000-0000-000000000000`, 덧)]));
  const 옵션 = { ...기본옵션(뿌리, 진행경로), 폴더규칙: { 접두: [접두, 토큰폴더], 꼴: [] } };
  const 뽑음 = 회고.뽑기({ ...옵션, 세션들: 줄들.map(([앞]) => 앞), 출력: path.join(임시, 'out') });
  assert.equal(뽑음.세션.length, 6);
  const 글 = Object.fromEntries(뽑음.세션.map((x) => [x.세션.slice(0, 8), fs.readFileSync(path.join(뽑음.출력, x.발췌[0].이름), 'utf8')]));
  for (const [앞] of 줄들) {
    assert.deepEqual(절머리들(글[앞]).map((x) => `${x.번호}/${x.전체}`), ['1/2', '2/2'], `${앞}의 절`);
    // 문을 지나기 전과 뒤의 뼈대 줄이 같고, 쓰인 파일은 문을 지난 글 그대로다.
    const r = 회고.세션훑기(경로[앞], 0, { 세션: `${앞}-0000-0000-0000-000000000000` });
    const [파일] = 회고.발췌짓기(`${앞}-0000-0000-0000-000000000000`, 경로[앞], r, 앞);
    assert.equal(회고.문지난글(파일.줄들), 글[앞]);
    assert.ok(뼈대그대로(파일.줄들, 글[앞]) >= 14, '뼈대 줄이 모자란다');
  }
  assert.match(글.f0f0f001, /^- 작업 폴더: \[지움\]$/m);
  // 대기 --json의 작업폴더도 나가는 자리에서 가린다.
  assert.equal(회고.대기({ ...옵션, 캐시쓰기: false }).세션.find((x) => x.세션.startsWith('f0f0f001')).작업폴더, '[지움]');
  assert.match(글.f0f0f002, /^- \[지움\] node tools\/x\.js$/m);
  assert.match(글.f0f0f003, /^> 이걸로 설정해 password:\n\n\*\*직후 AI 글\*\* \(앞 800자\)$/m);
  assert.match(글.f0f0f004, /^- Bash echo secret=\n\n## 2\/2 · /m);
  // 아래 둘은 뼈대 줄을 글 전체째 가렸다면 바뀌었을 줄이다(문이 뼈대 줄을 건드리지 않아 그대로다).
  const 열쇠줄 = 글.f0f0f005.split('\n').find((l) => l.startsWith('## 1/2'));
  assert.ok(열쇠줄.endsWith(`말씀 열쇠 ${열쇠}`), 열쇠줄);
  assert.notEqual(회고.비밀만지우기(열쇠줄), 열쇠줄);
  const 기록줄 = `- 기록: ${경로.f0f0f006}`;
  assert.ok(글.f0f0f006.split('\n').includes(기록줄));
  assert.notEqual(회고.비밀만지우기(기록줄), 기록줄);
  assert.equal(뽑음.세션.find((x) => x.세션.startsWith('f0f0f006')).기록, 경로.f0f0f006);
  assert.deepEqual(회고.마침({ ...옵션, 목록: 뽑음.목록경로 }).바꿈.map((x) => x.세션.slice(0, 8)).sort(), 줄들.map(([앞]) => 앞), '토큰 꼴 폴더의 기록도 마침이 찾는다');
});

test('끝 표시 없는 PEM 머리는 머리 표시와 바로 뒤의 base64 덩어리만 지워 같은 줄의 뒤 글과 뒤의 말씀이 발췌에 남고, 끝 표시가 있는 PEM 덩어리는 통째로 지운다', (t) => {
  const 임시 = 임시폴더(t, 'pem-tail');
  const 뿌리 = path.join(임시, 'projects');
  const 진행경로 = path.join(임시, 'state', '진행.json');
  const 머리 = (이름) => ['-----', 'BEGIN ', 이름, '-----'].join('');
  const 끝 = (이름) => ['-----', 'END ', 이름, '-----'].join('');
  // 지어낸 몸 줄(64자)과 =로 끝나는 짧은 마지막 줄이다. 실제 키가 아니다.
  const 몸1 = `MIIB${'abcdEFGH0123'.repeat(5)}`;
  const 몸2 = `QQQQ${'ijklMNOP4567'.repeat(5)}`;
  const 꼬리 = 'BBBBccccDDDD==';
  const s = 기록짓기('e0e0e001-0000-0000-0000-000000000000', Date.now() - 3 * 3600000);
  s.글(0, '안내입니다.');
  s.사람(1, `앞 말씀\n${머리('RSA PRIVATE KEY')}\n${몸1}\n${몸2}\n${꼬리}\n뒤에 적은 지시는 남아야 한다`);
  s.사람(2, `앞 글\n${머리('A')}\nMIIBinside\n그 사이 글도 덩어리째\n${끝('A')}\n덩어리 뒤 말씀`);
  // 한 줄 말씀에 머리 표시를 적으셔도 같은 줄의 뒤 글이 남는다.
  s.사람(3, `키가 ${머리('RSA PRIVATE KEY')} 이런 식으로 시작하는 파일은 올리지 마`);
  s.글(4, '반영했습니다.');
  s.쓰기(뿌리);
  const 뽑음 = 회고.뽑기({ ...기본옵션(뿌리, 진행경로), 세션들: ['e0e0e001'], 출력: path.join(임시, 'out') });
  const 글 = fs.readFileSync(path.join(뽑음.출력, 뽑음.세션[0].발췌[0].이름), 'utf8');
  assert.match(글, /^> 앞 말씀\n> \[지움\]\n> 뒤에 적은 지시는 남아야 한다$/m);
  assert.match(글, /^> 앞 글\n> \[지움\]\n> 덩어리 뒤 말씀$/m);
  assert.match(글, /^> 키가 \[지움\] 이런 식으로 시작하는 파일은 올리지 마$/m);
  for (const 샌것 of ['MIIB', 'QQQQ', 'abcdEFGH', 'ijklMNOP', 'BBBBcccc', '그 사이 글도', 'BEGIN', 'END']) assert.ok(!글.includes(샌것), `${샌것}이 남았다`);

  const f = 회고.비밀만지우기;
  const 역 = String.fromCharCode(92);
  assert.equal(f(`가 ${머리('A')}${줄끝}남는 말`), `가 [지움]${줄끝}남는 말`);
  // 머리 뒤의 다음 줄이 키 몸이 아니면(20자보다 짧은 낱말, name="x" 같은 줄) 그 줄은 그대로 남는다.
  assert.equal(f(`${머리('A')}\nyes\ndo it`), '[지움]\nyes\ndo it');
  assert.equal(f(`${머리('A')}\nname="x"\n뒤 글`), '[지움]\nname="x"\n뒤 글');
  assert.equal(f(`${머리('A')}\nQw==\n뒤 글`), '[지움]\nQw==\n뒤 글');
  // 한 줄로 이어 적힌 몸(빈칸 사이), 인용 표시 뒤의 몸, 글자 그대로 적힌 \n · \r\n으로 이어진 몸도 머리와 함께 지운다.
  assert.equal(f(`${머리('A')} ${몸1} ${몸2} ${꼬리} 뒤 글`), '[지움] 뒤 글');
  assert.equal(f(`> ${머리('A')}\n> ${몸1}\n> ${몸2}\n> ${꼬리}\n> 뒤 글`), '> [지움]\n> 뒤 글');
  assert.equal(f(`${머리('A')}${역}n${몸1}${역}r${역}n${몸2}${역}n뒤 글`), `[지움]${역}n뒤 글`);
  assert.equal(f(`"${머리('A')}${역}${역}n${몸1}${역}${역}n${몸2}${역}${역}n${꼬리}"`), '"[지움]"');
  // 20자보다 짧고 =로 끝나지 않는 마지막 조각은 남는다(한계). 그 앞의 몸은 지워진다.
  assert.equal(f(`${머리('A')}\n${몸1}\nAbCd1234\n뒤 글`), '[지움]\nAbCd1234\n뒤 글');
  // 머리 바로 뒤에 온 20자 이상 base64 글자 묶음은 경로 머리여도 지운다(키 몸과 가를 수 없어 지우는 쪽을 고른다).
  assert.equal(f(`${머리('A')}\ndesktop/renderer/solio-today.mjs 를 고쳐`), '[지움]-today.mjs 를 고쳐');
});

test('비밀만지우기는 줄바꿈 없이 이어진 긴 덩이에서도 길이에 비례해 끝난다(20만 자 덩이마다 10초 안)', () => {
  const f = 회고.비밀만지우기;
  const n = 200000;
  const 되풀이 = (s) => s.repeat(Math.floor(n / s.length));
  // 고치기 전에는 골뱅이 없는 낱말 글자 덩이가 10만 자에 10초, 20만 자에 40초쯤 걸렸다(메일 식이 글자마다 덩이 끝까지 다시 훑었다).
  // 열쇠 낱말 뒤의 긴 빈칸 줄은 2만 자에 0.6초, 20만 자에 1분쯤이었다(빈칸 줄을 두 묶음이 나눠 가졌다).
  const 덩이 = {
    '낱말 글자만': 'a'.repeat(n),
    '16진 글자': 되풀이('0123456789abcdef'),
    '줄표와 밑줄이 든 base64': 되풀이('aB3-dE6_'),
    '점 섞인 낱말': 되풀이('a.'),
    '주소 앞쪽 글자만': 되풀이('abc.def-ghi+'),
    '골뱅이 뒤 긴 덩이': `a@${'b'.repeat(n)}`,
    '암호 뒤 긴 빈칸': `암호${' '.repeat(n)}가`,
    'password 뒤 긴 탭': `password${'\t'.repeat(n)}가`,
    'PEM 머리 뒤 긴 빈칸': `${['-----', 'BEGIN ', 'A', '-----'].join('')}${' '.repeat(n)}가`,
  };
  for (const [이름, s] of Object.entries(덩이)) {
    const 시작 = process.hrtime.bigint();
    const 나온 = f(s);
    const ms = Number(process.hrtime.bigint() - 시작) / 1e6;
    assert.ok(ms < 10000, `${이름}: ${Math.round(ms)}ms`);
    assert.ok(typeof 나온 === 'string' && 나온.length > 0, 이름);
  }
  // 빨라진 식이 잡는 것은 그대로다: 메일은 한 덩이에 이어 붙어도 저마다 가리고, 골뱅이가 없거나 도메인에 점이 없으면 그대로 둔다.
  assert.equal(f('a@b.c+d@e.f'), '[메일][메일]');
  assert.equal(f('x.y+z@ab-cd.co.kr 로 보내'), '[메일] 로 보내');
  assert.equal(f('a@b 와 abc.def-ghi+ 는 그대로'), 'a@b 와 abc.def-ghi+ 는 그대로');
  for (const [넣은, 나올] of [['암호 hunter22', '암호 [지움]'], ['암호는 hunter22', '암호는 [지움]'], ['암호 는 hunter22', '암호 는 [지움]'], ['암호: hunter22', '암호: [지움]'], ['암호 : hunter22', '암호 : [지움]'], ['암호 :hunter22', '암호 :[지움]'],['암호는hunter22', '암호는hunter22']]) {
    assert.equal(f(넣은), 나올, 넣은);
  }
});

test('말씀 안에 「## 1/2 …」 꼴이나 「- 기록:」 꼴의 줄을 비밀값과 함께 넣어도 그 줄은 내용 줄이라 가려지고 절로 세지 않으며, 문은 표시로만 뼈대를 가른다', (t) => {
  const 임시 = 임시폴더(t, 'fake-skeleton');
  const 뿌리 = path.join(임시, 'projects');
  const 진행경로 = path.join(임시, 'state', '진행.json');
  const 비밀 = 이름꼴비밀[0](비밀표(1));
  const s = 기록짓기('e0e0e002-0000-0000-0000-000000000000', Date.now() - 3 * 3600000);
  s.글(0, '안내입니다.');
  s.사람(1, `## 1/2 · 2026-12-01 00:00 · 말씀 열쇠 0123456789ab ${비밀}\n- 기록: ${열쇠값비밀(비밀표(2))}\n**직후 AI 글** ${메일비밀(비밀표(3))}`);
  s.글(2, '반영했습니다.');
  s.쓰기(뿌리);
  const 뽑음 = 회고.뽑기({ ...기본옵션(뿌리, 진행경로), 세션들: ['e0e0e002'], 출력: path.join(임시, 'out') });
  const 글 = fs.readFileSync(path.join(뽑음.출력, 뽑음.세션[0].발췌[0].이름), 'utf8');
  assert.ok(!비밀표꼴.test(글), '말씀 안의 뼈대 꼴 줄이 가려지지 않았다');
  assert.match(글, /^> ## 1\/2 · 2026-12-01 00:00 · 말씀 열쇠 0123456789ab \[지움\]\n> - 기록: password=\[지움\]\n> \*\*직후 AI 글\*\* \[메일\]$/m);
  assert.deepEqual(절머리들(글).map((x) => `${x.번호}/${x.전체}`), ['1/1']);
  // 문은 줄의 꼴이 아니라 표시만 본다: 뼈대 표시가 없는 줄(그냥 글로 든 줄 포함)은 꼴이 절 머리여도 가리고, 뼈대 줄은 가리지 않는다.
  // 줄바꿈 글자가 든 뼈대 줄은 내용 줄로 보고 조각마다 가린다.
  const 전화꼴 = '01012345678a';
  assert.equal(회고.문지난글([
    { 글: `## 1/2 · x · 말씀 열쇠 ${전화꼴}`, 뼈대: true },
    { 글: `## 1/2 · x · 말씀 열쇠 ${전화꼴}` },
    `- 기록: ${['tok', 'en'].join('')}=abc`,
    { 글: `제목${줄끝}${['tok', 'en'].join('')}=abc`, 뼈대: true },
    { 글: `- 기록: ${['tok', 'en'].join('')}=abc`, 뼈대: 'true' },
  ]), [`## 1/2 · x · 말씀 열쇠 ${전화꼴}`, '## 1/2 · x · 말씀 열쇠 [전화]a', '- 기록: token=[지움]', '제목', 'token=[지움]', '- 기록: token=[지움]'].join('\n'));
  assert.throws(() => 회고.문지난글('글 한 덩어리'), /줄 목록/);
});

test('인용은 \\r · U+2028 · U+2029도 줄바꿈으로 갈라, 그런 글자가 든 말씀의 모든 줄이 「>」로 시작한다', (t) => {
  const 임시 = 임시폴더(t, 'quote-breaks');
  const 뿌리 = path.join(임시, 'projects');
  const 진행경로 = path.join(임시, 'state', '진행.json');
  const 말 = `첫 줄\r둘째 줄${줄끝}셋째 줄${문단끝}넷째 줄\r\n다섯째 줄\n\n일곱째 줄`;
  assert.deepEqual(회고.인용(말).map((x) => x.글), ['> 첫 줄', '> 둘째 줄', '> 셋째 줄', '> 넷째 줄', '> 다섯째 줄', '>', '> 일곱째 줄']);
  assert.ok(회고.인용(말).every((x) => x.뼈대 !== true));
  const s = 기록짓기('e0e0e003-0000-0000-0000-000000000000', Date.now() - 3 * 3600000);
  s.글(0, `앞 AI 글${줄끝}둘째 줄`);
  s.사람(1, 말);
  s.글(2, `뒤 AI 글\r끝 줄`);
  s.쓰기(뿌리);
  const 뽑음 = 회고.뽑기({ ...기본옵션(뿌리, 진행경로), 세션들: ['e0e0e003'], 출력: path.join(임시, 'out') });
  const 글 = fs.readFileSync(path.join(뽑음.출력, 뽑음.세션[0].발췌[0].이름), 'utf8');
  assert.ok(!/[\r]/.test(글) && !글.includes(줄끝) && !글.includes(문단끝), '발췌에 \\n 말고 줄바꿈 글자가 남았다');
  const 줄 = 글.split('\n');
  for (const 소제목 of ['**직전 AI 글**', '**사람 말**', '**직후 AI 글**']) {
    const i = 줄.findIndex((l) => l.startsWith(소제목));
    const 끝 = 줄.indexOf('', i);
    const 절 = 줄.slice(i + 1, 끝);
    assert.ok(절.length >= 2 && 절.every((l) => l.startsWith('>')), `${소제목}: ${JSON.stringify(절)}`);
  }
});

test('발췌를 나누는 크기는 문을 지난 글로 잰다: 문 앞의 글은 80KB 안이어도 문이 값을 [지움]으로 바꿔 넘치면 나누고, 조각 수와 머리의 i/n과 목록의 발췌 이름 · 바이트가 쓰인 파일과 같다', (t) => {
  const 임시 = 임시폴더(t, 'split-after-door');
  const 뿌리 = path.join(임시, 'projects');
  const 진행경로 = path.join(임시, 'state', '진행.json');
  const 시작 = Date.now() - 3 * 3600000;
  const id = 'd00d0001-0000-0000-0000-000000000000';
  // 2만 자를 넘는 말씀 셋. 끝 6천 자가 「token=x 」로 시작하고 그 앞 글자는 한글이다. 말씀 전체를 가릴 때는 열쇠와 값 식의 앞 경계에
  // 걸리지 않고(한글 뒤), 끝 6천 자가 따로 실린 줄에서는 문이 x를 [지움]으로 바꾼다(1바이트가 8바이트, 말씀마다 7바이트가 는다).
  const 긴말 = `${'p'.repeat(14500)}가${['tok', 'en'].join('')}=x ${'q'.repeat(5992)}`;
  const 짓기 = (채움) => {
    const s = 기록짓기(id, 시작);
    for (let k = 1; k <= 3; k += 1) s.사람(k, 긴말);
    s.사람(4, '가'.repeat(채움));
    return s.쓰기(뿌리);
  };
  const 재기 = (채움) => {
    const 경로 = 짓기(채움);
    const r = 회고.세션훑기(경로, 0, { 세션: id });
    const [하나] = 회고.발췌짓기(id, 경로, r, id.slice(0, 8), Infinity);
    return { 앞: Buffer.byteLength(하나.줄들.map((x) => x.글).join('\n')), 뒤: Buffer.byteLength(회고.문지난글(하나.줄들)) };
  };
  const 처음 = 재기(100);
  assert.equal(처음.뒤 - 처음.앞, 21, '문이 말씀마다 7바이트를 더하지 않았다');
  const 채움 = 100 + Math.floor((80 * 1024 - 처음.앞) / 3);
  assert.ok(채움 <= 20000, '채움 말씀이 2만 자를 넘는다');
  const 맞춤 = 재기(채움);
  assert.ok(맞춤.앞 <= 80 * 1024 && 맞춤.뒤 > 80 * 1024, `문 앞 ${맞춤.앞} · 문 뒤 ${맞춤.뒤}바이트`);

  const 뽑음 = 회고.뽑기({ ...기본옵션(뿌리, 진행경로), 세션들: ['d00d0001'], 출력: path.join(임시, 'out') });
  const 발췌 = 뽑음.세션[0].발췌;
  assert.ok(발췌.length >= 2, '나누지 않았다');
  assert.deepEqual(fs.readdirSync(뽑음.출력).filter((x) => x.endsWith('.md')).sort(), 발췌.map((f) => f.이름).sort());
  const 글들 = 발췌.map((f) => fs.readFileSync(path.join(뽑음.출력, f.이름), 'utf8'));
  발췌.forEach((f, k) => {
    assert.equal(f.바이트, Buffer.byteLength(글들[k]), `${f.이름}의 바이트`);
    assert.ok(f.바이트 <= 80 * 1024, `${f.이름}이 ${f.바이트}바이트다`);
    assert.equal(f.이름, k === 0 ? 'd00d0001.md' : `d00d0001-${k + 1}.md`);
    const 제목 = 글들[k].split('\n')[0];
    assert.equal(제목, `# 회고 발췌 · 세션 ${id}${k ? ` (이어짐 ${k + 1}/${발췌.length})` : ''}`);
  });
  assert.deepEqual(JSON.parse(fs.readFileSync(뽑음.목록경로, 'utf8')).세션[0].발췌, 발췌);
  assert.deepEqual(글들.flatMap(절머리들).map((x) => `${x.번호}/${x.전체}`), ['1/4', '2/4', '3/4', '4/4']);
  assert.equal((글들.join('\n').match(/^> token=\[지움\] q/gm) || []).length, 3);
});

test('비밀만지우기는 두 번 넣어도 한 번 넣은 것과 같고(가리는 식마다 보기, 씨앗을 고정한 무작위 글 4천 개), 값 자리로 넘어가는 빈칸이 줄을 넘지 않는다', () => {
  const f = 회고.비밀만지우기;
  const sk = ['s', 'k-'].join('');
  const 보기 = [
    `앞 ${['-----BEGIN', ' A-----'].join('')}\nMIIB\n${['-----END', ' A-----'].join('')}\n뒤`,
    `앞\n${['-----BEGIN', ' RSA PRIVATE KEY-----'].join('')}\nMIIB${'abcdEFGH0123'.repeat(5)}\nAAAA==\n뒤에 적은 지시`,
    `앞 ${['-----BEGIN', ' RSA PRIVATE KEY-----'].join('')} 뒤에 적은 지시`,
    `${sk}ABCDEFGHIJKLMN mcp__srv__${sk}ABCDEFGHIJKLMN LAB_${sk}ABCDEFGHIJKLMN_20261201`,
    `${['gh', 'p_'].join('')}ABCDEFGHIJKLMNOPQR x_${['AI', 'za'].join('')}ABCDEFGHIJKLMNOPQR ${['xo', 'xb-'].join('')}12345678 ${['AK', 'IA'].join('')}ABCDEFGHIJKL`,
    `${['ey', 'J'].join('')}abcdefghij.abcdefghij.abcd ${['ya', '29.'].join('')}abcdefghijk ${['gl', 'pat-'].join('')}abcdefghijklmnop ${['h', 'f_'].join('')}abcdefghijklmnopqrstu`,
    'Authorization: Bearer abcdefghijkl basic\tabcdefghijkl',
    'password: [지움] token=abc api_key="a b" client_secret=\'x\' 비밀번호: hunter22 비번=xyz 암호:abc 토큰: q api키=1 pwd=9',
    'password=[전화] token=[메일] secret=x[지움] pwd=[지움 api_key=[abc] passwd=a]b',
    '비밀번호는 hunter22 password 1234abcd 암호가 zz9 비번 ab_[지움]',
    'https://example.invalid/cb?code=abc&token=def#sig=ghi',
    'me@example.com 010-1234-5678 +82 10 1234 5678 02-123-4567 900101-1234567',
    `ABCdef123GHIjkl456MNOpqr789STUvw ${['-----END', ' A-----'].join('')}ABCdef123GHIjkl456MNOpqr789STUvw`,
    `01012345678${sk}ABCDEFGHIJKLMN`,
  ];
  for (const s of 보기) {
    assert.notEqual(f(s), s, `가리는 식에 걸리지 않는 보기: ${JSON.stringify(s)}`);
    assert.equal(f(f(s)), f(s), `두 번 넣으면 달라진다: ${JSON.stringify(s)}`);
    // 값 자리에 [전화] · [메일] · [지움 · 대괄호 값이 와도 반쯤 먹어 [지움]]을 남기지 않는다(글에 짝 없는 ]가 있던 자리만 남는다).
    assert.ok(!/\[지움\]\](?!b)/.test(f(s)), `값 자리에 깨진 꼴이 남았다: ${JSON.stringify(f(s))}`);
  }
  // 앞 경계는 \b가 아니라 영문자 · 숫자가 아닌 글자다(밑줄 뒤에 붙은 키도 잡는다). 줄표가 넷 넘게 든 마디에 붙은 섞인 덩어리도 지운다.
  assert.equal(f(`mcp__srv__${sk}ABCDEFGHIJKLMN`), 'mcp__srv__[지움]');
  assert.equal(f(`LAB_${sk}ABCDEFGHIJKLMN_20261201`), 'LAB_[지움]');
  assert.equal(f(`x_${['AI', 'za'].join('')}ABCDEFGHIJKLMNOPQR`), 'x_[지움]');
  assert.equal(f(`${['-----END', ' A-----'].join('')}ABCdef123GHIjkl456MNOpqr789STUvw`), `${['-----END', ' A-----'].join('')}[지움]`);
  assert.equal(f('C--Users-q-Documents-SYNK-appsscript-ABCdef123GHIjkl456MNOpqr789STUvw'), 'C--Users-q-Documents-SYNK-appsscript-[지움]');
  // 값이 다음 줄에 따로 적히면 알아보지 못한다(한계). 다음 줄 머리를 값으로 삼아 지우거나 두 줄을 한 줄로 잇지 않는다.
  for (const s of [`token:\nnext`, `password:\r\nnext`, `비밀번호는${줄끝}next1`, `Bearer${문단끝}abcdefghij`, `010\n1234 5678`, `secret=\n\n## 2/2 · 말씀 열쇠`]) {
    assert.equal(f(s), s, JSON.stringify(s));
  }

  // 씨앗을 고정한 무작위 글. 키 꼴 · 열쇠와 값 · 이미 가린 표시 · 전화 · 메일 · PEM 표시 · 여러 줄바꿈을 섞는다.
  let 씨 = 20261204;
  const 난수 = () => { 씨 = (Math.imul(씨, 1103515245) + 12345) >>> 0; return 씨 / 4294967296; };
  const 고름 = (a) => a[Math.floor(난수() * a.length)];
  const 글자 = (모음, n) => Array.from({ length: n }, () => 모음[Math.floor(난수() * 모음.length)]).join('');
  const 수 = (a, b) => a + Math.floor(난수() * (b - a + 1));
  const 영숫 = 'ABCDEFGHabcdefgh0123456789';
  const 조각 = [
    () => `${고름(['s', 'p', 'r'])}k-${글자(영숫, 수(12, 30))}`,
    () => `${['g', 'h'].join('')}${고름(['p', 'o', 'u', 's', 'r'])}_${글자(영숫, 수(16, 30))}`,
    () => `${['ey', 'J'].join('')}${글자(영숫, 수(8, 14))}.${글자(영숫, 수(8, 14))}`,
    () => `${고름(['password', 'token', 'api_key', 'client_secret', '비밀번호', '비번', '토큰', 'pwd'])}${고름([':', '=', ' : ', ': ', '="', ":'", ':\n', '=\r\n', `:${줄끝}`, ':\t'])}${고름(['abc', '[지움]', '[지움', '[전화]', '[메일]', '"a b"', '', 'x]y', '[a b]'])}`,
    () => `${고름(['비밀번호', '암호', 'password', '비번'])}${고름(['은', '는', '이', ':', ''])}${고름([' ', '\t', '\n', 줄끝])}${고름(['hunter22', '[지움]', 'ab_[전화]', '', '[x1]', '가'])}`,
    () => `${고름(['bearer', 'Basic'])}${고름([' ', '\n', '\t', 문단끝])}${글자(영숫, 수(8, 20))}`,
    () => `${고름(['?', '&', '#'])}${고름(['code', 'token', 'sig'])}=${고름(['abc', '[지움]', '[전화]'])}`,
    () => 고름(['010-1234-5678', '01012345678', '+82 10 1234 5678', '02-123-4567', '900101-1234567', '010\n1234 5678']),
    () => `${글자('abc', 3)}@${글자('abc', 3)}.co.kr`,
    () => 고름([['-----BEGIN', ' A-----'].join(''), ['-----END', ' A-----'].join('')]),
    () => 글자(`${영숫}+/=`, 수(20, 60)),
    () => 고름([' ', '\n', '\r\n', '\r', 줄끝, 문단끝, '_', '-', '-_-_', '.', '/', ':', '=', '[', ']', '가', '말씀 ', '> ', '## ', '[지움]', '[전화]', '[메일]']),
  ];
  for (let i = 0; i < 4000; i += 1) {
    let s = '';
    for (let k = 수(1, 10); k > 0; k -= 1) s += 고름(조각)();
    const 한 = f(s);
    if (f(한) !== 한) assert.fail(`두 번 넣으면 달라진다: ${JSON.stringify(s)}`);
    if (!줄나눔.test(s) && 줄나눔.test(한)) assert.fail(`한 줄 글이 여러 줄이 됐다: ${JSON.stringify(s)}`);
    if (!f(`${s}\nendmark7 끝까지 남을 말씀`).endsWith('\nendmark7 끝까지 남을 말씀')) assert.fail(`다음 줄을 지웠다: ${JSON.stringify(s)}`);
  }
});

test('대기는 훑는 도중에도 캐시를 남겨, 끊긴 뒤 다시 돌리면 이어서 훑고 세션마다의 수가 같다(앞 칸이 맞던 기록은 못 훑었으면 앞 칸 그대로, 일꾼 스레드도 같고, 캐시쓰기 false면 도중에도 쓰지 않으며, 기본 15초 간격 안에는 쓰지 않는다)', (t) => {
  const 임시 = 임시폴더(t, 'mid-cache');
  const 뿌리 = path.join(임시, 'projects');
  const 시작 = Date.now() - 3 * 3600000;
  const 경로들 = [];
  for (let k = 1; k <= 4; k += 1) {
    const s = 기록짓기(`ca5e000${k}-0000-0000-0000-000000000000`, 시작);
    s.글(0, '안내입니다.');
    for (let j = 0; j < k; j += 1) s.사람(1 + j, `말씀 ${k}-${j}`);
    s.글(9, '반영했습니다.');
    경로들.push(s.쓰기(뿌리));
  }
  const 상태 = (이름) => path.join(임시, 이름, '진행.json');
  const 옵션 = (이름, 덧 = {}) => 기본옵션(뿌리, 상태(이름), { 일꾼: 0, ...덧 });
  const 셈 = (r) => Object.fromEntries(r.세션.map((x) => [x.세션.slice(0, 8), [x.사람말수, x.막힘, x.무인]]));
  const 캐시파일 = (이름) => JSON.parse(fs.readFileSync(회고.캐시경로(상태(이름)), 'utf8'));
  const 끊기 = (몇) => (끝난) => { if (끝난 >= 몇) throw Error('흉내 끊김'); };
  const 크기합 = (경로목록) => 경로목록.reduce((n, p) => n + fs.statSync(p).size, 0);

  const 온 = 회고.대기(옵션('whole'));
  const 온캐시 = 캐시파일('whole');
  assert.equal(온.읽은바이트, 크기합(경로들));
  // (가) 둘째 기록이 끝난 뒤 끊긴 대기: 돌려주는 것 없이 던지고, 캐시에는 끝난 두 기록의 칸이 끊기지 않은 대기의 칸과 같게 남는다.
  assert.throws(() => 회고.대기(옵션('cut', { 캐시간격ms: 0, 끊김흉내: 끊기(2) })), /흉내 끊김/);
  const 끊긴 = 캐시파일('cut');
  assert.deepEqual([끊긴.판, 끊긴.도구지문, 끊긴.알던지문, 끊긴.줄최대], [온캐시.판, 온캐시.도구지문, 온캐시.알던지문, 온캐시.줄최대]);
  assert.match(끊긴.도구지문, /^[0-9a-f]{64}$/, '훑는 도중에 쓴 캐시 머리에 도구 지문이 없다');
  assert.equal(Object.keys(끊긴.파일).length, 2);
  for (const [p, 칸] of Object.entries(끊긴.파일)) assert.deepEqual(칸, 온캐시.파일[p]);
  // (나) 다시 돌린 대기는 못 훑은 두 기록만 읽고, 세션마다의 수와 캐시가 끊기지 않은 대기와 같다.
  const 다시 = 회고.대기(옵션('cut'));
  assert.equal(다시.읽은바이트, 크기합(경로들.filter((p) => !끊긴.파일[p])));
  assert.ok(다시.읽은바이트 < 온.읽은바이트);
  assert.deepEqual(셈(다시), 셈(온));
  assert.deepEqual(캐시파일('cut').파일, 온캐시.파일);
  // (다) 캐시쓰기 false면 끊겨도 캐시 파일이 생기지 않는다. 기본 간격(15초) 안에 끊긴 대기도 도중에 쓰지 않는다.
  assert.throws(() => 회고.대기(옵션('nocache', { 캐시쓰기: false, 캐시간격ms: 0, 끊김흉내: 끊기(2) })), /흉내 끊김/);
  assert.ok(!fs.existsSync(회고.캐시경로(상태('nocache'))));
  assert.throws(() => 회고.대기(옵션('interval', { 끊김흉내: 끊기(3) })), /흉내 끊김/);
  assert.ok(!fs.existsSync(회고.캐시경로(상태('interval'))));

  // 앞 칸이 맞던 기록: 네 기록에 말씀을 덧붙이고 첫 기록이 끝난 뒤 끊으면, 못 훑은 셋은 앞 칸 그대로 남고 다시 돌리면 그 셋의 덧붙은 바이트만 읽는다.
  const 덧 = new Map();
  for (const p of 경로들) {
    const u = 기록짓기('ca5e0000-0000-0000-0000-000000000000', 시작);
    u.사람(20, '덧붙은 말씀');
    const 글 = u.글모음();
    fs.appendFileSync(p, 글);
    덧.set(p, Buffer.byteLength(글));
  }
  assert.throws(() => 회고.대기(옵션('whole', { 캐시간격ms: 0, 끊김흉내: 끊기(1) })), /흉내 끊김/);
  const 덧캐시 = 캐시파일('whole');
  assert.equal(Object.keys(덧캐시.파일).length, 4);
  const 새로 = 경로들.filter((p) => !require('node:util').isDeepStrictEqual(덧캐시.파일[p], 온캐시.파일[p]));
  assert.equal(새로.length, 1);
  const 이어 = 회고.대기(옵션('whole'));
  assert.equal(이어.읽은바이트, 경로들.filter((p) => p !== 새로[0]).reduce((n, p) => n + 덧.get(p), 0));
  const 새셈 = 셈(회고.대기(옵션('fresh', { 지문: true, 캐시쓰기: false })));
  assert.deepEqual(셈(이어), 새셈);
  assert.deepEqual(Object.values(새셈).map((x) => x[0]), [2, 3, 4, 5]);
  // 일꾼 스레드로 훑다 끊겨도 끝난 기록의 칸이 남고, 다시 돌리면 나머지만 읽어 셈이 같다.
  assert.throws(() => 회고.대기(옵션('workers', { 일꾼: 2, 일꾼문턱: 0, 캐시간격ms: 0, 끊김흉내: 끊기(1) })), /흉내 끊김/);
  const 일꾼캐시 = 캐시파일('workers');
  const 기준 = (회고.대기(옵션('ref')), 캐시파일('ref'));
  assert.equal(Object.keys(일꾼캐시.파일).length, 1);
  for (const [p, 칸] of Object.entries(일꾼캐시.파일)) assert.deepEqual(칸, 기준.파일[p]);
  const 일꾼다시 = 회고.대기(옵션('workers', { 일꾼: 2, 일꾼문턱: 0 }));
  assert.equal(일꾼다시.읽은바이트, 크기합(경로들.filter((p) => !일꾼캐시.파일[p])));
  assert.deepEqual(셈(일꾼다시), 새셈);
});

test('좁힌 --일수의 대기는 기간 밖 기록의 캐시 칸을 비우지 않아 뒤의 기본 대기가 다시 읽는 바이트가 0이고 셈이 같으며, 수정 시각이 14일보다 오래된 기록의 칸은 버린다', (t) => {
  const 임시 = 임시폴더(t, 'narrow-keep');
  const 뿌리 = path.join(임시, 'projects');
  const 진행경로 = path.join(임시, 'state', '진행.json');
  const 지금 = Date.now();
  const 지어 = (id, 전) => {
    const s = 기록짓기(id, 지금 - 전);
    s.글(0, '안내입니다.');
    s.사람(1, '말씀');
    s.글(2, '반영했습니다.');
    const p = s.쓰기(뿌리);
    fs.utimesSync(p, new Date(지금 - 전 + 180000), new Date(지금 - 전 + 180000));
    return p;
  };
  const 오늘 = 지어('3e3e3e01-0000-0000-0000-000000000000', 3 * 3600000);
  const 닷새 = 지어('3e3e3e02-0000-0000-0000-000000000000', 5 * 86400000);
  const 스무날 = 지어('3e3e3e03-0000-0000-0000-000000000000', 20 * 86400000);
  const 옵션 = { ...기본옵션(뿌리, 진행경로), 일꾼: 0, 현재ms: 지금 };
  const 셈 = (r) => Object.fromEntries(r.세션.map((x) => [x.세션.slice(0, 8), [x.사람말수, x.막힘, x.무인]]));
  const 캐시칸 = () => Object.keys(JSON.parse(fs.readFileSync(회고.캐시경로(진행경로), 'utf8')).파일).sort();

  회고.대기({ ...옵션, 일수: 30 });
  assert.deepEqual(캐시칸(), [오늘, 닷새, 스무날].sort());
  const 좁은 = 회고.대기({ ...옵션, 일수: 1 });
  assert.deepEqual(Object.keys(셈(좁은)), ['3e3e3e01']);
  assert.deepEqual(캐시칸(), [오늘, 닷새].sort(), '좁힌 대기가 14일 안의 칸을 비웠거나 14일보다 오래된 칸을 남겼다');
  const 기본 = 회고.대기(옵션);
  assert.equal(기본.읽은바이트, 0, '좁힌 대기 뒤의 기본 대기가 기록을 다시 훑었다');
  assert.deepEqual(셈(기본), 셈(회고.대기({ ...옵션, 지문: true, 캐시쓰기: false })));
  assert.deepEqual(Object.keys(셈(기본)).sort(), ['3e3e3e01', '3e3e3e02']);
});

// ── 아홉째 판: GPT 검수(origin-roles-20261204-retro)가 짚은 여덟 가지 ─────────────

test('빗금 명령 태그를 본문에 붙이고 다른 말을 함께 적은 사람 줄은 줄이지 않고 통째로 싣는다: 사용자 줄과 대기열 첨부 모두 사람 말 하나로 세고, 발췌에 태그 글과 함께 적은 말이 모두 있다(GA1)', (t) => {
  const 임시 = 임시폴더(t, 'slash-mixed');
  const 뿌리 = path.join(임시, 'projects');
  const 진행경로 = path.join(임시, 'state', '진행.json');
  const 시작 = Date.now() - 3 * 3600000;
  const 태그 = '<command-name>/review</command-name>';
  // 검수의 재현: 앱이 적는 꼴의 태그 다음 줄에 사람이 지어낸 문장을 함께 적었다. 앞 판은 글 전체를 「/review」로 바꿔 문장이 발췌에서 빠졌다.
  const 말 = { a1a1a101: '이 태그는 예시로 붙였고 진짜 부탁은 자막 색을 바꾸는 거야', a1a1a102: '일하는 중에 태그를 붙여 보낸 말인데 끝 화면도 빼줘' };
  const 가 = 기록짓기('a1a1a101-0000-0000-0000-000000000000', 시작);
  가.글(0, '안내입니다.');
  가.사람(1, `${태그}\n${말.a1a1a101}`);
  가.글(2, '반영했습니다.');
  가.쓰기(뿌리);
  const 나 = 기록짓기('a1a1a102-0000-0000-0000-000000000000', 시작);
  나.글(0, '안내입니다.');
  나.대기열(1, `${태그}\n${말.a1a1a102}`);
  나.글(2, '반영했습니다.');
  나.쓰기(뿌리);
  const 옵션 = 기본옵션(뿌리, 진행경로, { 일꾼: 0 });
  const { 셈 } = 세셈(옵션);
  assert.deepEqual(셈, { a1a1a101: [1, 0, false, false], a1a1a102: [1, 0, false, false] });
  const 뽑음 = 회고.뽑기({ ...옵션, 세션들: Object.keys(말), 출력: path.join(임시, 'out') });
  assert.deepEqual(뽑음.세션.map((x) => [x.세션.slice(0, 8), x.사람말수]), [['a1a1a101', 1], ['a1a1a102', 1]]);
  for (const [id, 문장] of Object.entries(말)) {
    const 글 = fs.readFileSync(path.join(임시, 'out', `${id}.md`), 'utf8');
    assert.ok(글.includes(`**사람 말**\n> ${태그}\n> ${문장}\n`), `${id}: 발췌에 태그 글과 함께 적은 말이 통째로 실리지 않았다`);
  }
});

test('빗금 명령은 글 전체가 앱이 적는 꼴일 때만 「/이름 인자」로 줄이고(태그 차례, 빈 메시지, 이름 그대로인 메시지, 빗금 뗀 메시지, 인자 태그가 있음 · 빔 · 없음), 태그가 겹치거나 메시지가 앱의 꼴이 아니거나 태그 밖에 글자가 하나라도 있으면 한 글자도 줄이지 않는다(GA1)', () => {
  const ts = '2026-12-04T00:00:00.000Z';
  const 사용자 = (글) => ({ parentUuid: 'p', isSidechain: false, type: 'user', message: { role: 'user', content: 글 }, uuid: 'u1', timestamp: ts, origin: { kind: 'human' } });
  const 대기열 = (글) => ({ parentUuid: 'p', isSidechain: false, attachment: { type: 'queued_command', prompt: 글, commandMode: 'prompt', origin: { kind: 'human' } }, type: 'attachment', uuid: 'q1', timestamp: ts });
  const 이름 = (x) => `<command-name>${x}</command-name>`;
  const 메시지 = (x) => `<command-message>${x}</command-message>`;
  const 인자 = (x) => `<command-args>${x}</command-args>`;
  // [차림, 글, 실릴 글]. 첫 줄이 12-04 실제 14일치에서 본 꼴이다(메시지 태그 다음에 이름 태그, 인자 태그 없음).
  const 줄임 = [
    ['메시지가 빗금 뗀 이름이고 이름 태그보다 앞', `${메시지('review')}\n${이름('/review')}`, '/review'],
    ['메시지가 이름 태그보다 뒤', `${이름('/review')}\n${메시지('review')}`, '/review'],
    ['메시지가 빈 글', `${메시지('')}${이름('/review')}`, '/review'],
    ['메시지가 이름 그대로', `${메시지('/review')} ${이름('/review')}`, '/review'],
    ['메시지 태그 없음', 이름('/review'), '/review'],
    ['인자 태그 있음', `${메시지('review')}\n${이름('/review')}\n${인자('PR 12번 봐줘')}`, '/review PR 12번 봐줘'],
    ['인자 태그가 빔', `${메시지('review')}\n${이름('/review')}\n${인자('  ')}`, '/review'],
    ['인자 태그가 맨 앞', `${인자('PR 12번')}\n${이름('/review')}\n${메시지('review')}`, '/review PR 12번'],
  ];
  // [차림, 글]. 이런 글은 통째로 사람 말로 싣는다.
  const 그대로 = [
    ['이름 태그 둘', `${이름('/review')}${이름('/deploy')}`],
    ['메시지 태그 둘', `${메시지('review')}${메시지('review')}${이름('/review')}`],
    ['인자 태그 둘', `${이름('/review')}${인자('가')}${인자('나')}`],
    ['메시지가 앱의 꼴이 아닌 글', `${메시지('이건 내가 쓴 다른 말')}\n${이름('/review')}`],
    ['태그 밖에 글자 하나', `${메시지('review')}\n${이름('/review')}x`],
  ];
  const 실린글 = (o) => {
    const 판 = 회고.줄판정(o);
    const 줄판 = 회고.줄가르기(Buffer.from(JSON.stringify(o)));
    assert.deepEqual([줄판.종류, 줄판.말 && 줄판.말.글], [판.종류, 판.말 && 판.말.글], '줄로 가른 것과 푼 값으로 가른 것이 다르다');
    return [판.종류, 판.말 && 판.말.글];
  };
  for (const [꼴이름, 짓] of [['사용자 줄', 사용자], ['대기열 첨부', 대기열]]) {
    for (const [차림, 글, 실릴] of 줄임) assert.deepEqual(실린글(짓(글)), ['사람말', 실릴], `${꼴이름}: ${차림}`);
    for (const [차림, 글] of 그대로) assert.deepEqual(실린글(짓(글)), ['사람말', 글], `${꼴이름}: ${차림}`);
  }
});

test('올바른 UTF-8이 아닌 줄은 JSON으로 풀지 않고 모르는 줄(깨짐)이다: 열쇠 origin의 끝 바이트가 0xFF인 사람 줄과 값 안의 한글을 반쯤 자른 줄은 세션을 막아, 마침 --무인 --실행이 그 세션의 읽은 자리를 옮기지 않는다(GA2)', (t) => {
  const 임시 = 임시폴더(t, 'bad-utf8');
  const 뿌리 = path.join(임시, 'projects');
  const 진행경로 = path.join(임시, 'state', '진행.json');
  const 시작 = Date.now() - 3 * 3600000;
  const ts = new Date(시작 + 60000).toISOString();
  // 맨 위 origin.kind만 사람 표식이고 turnOrigin은 사람이 아닌 사용자 줄.
  const 사람줄 = (말) => Buffer.from(JSON.stringify({
    parentUuid: 'p', isSidechain: false, promptId: 'q', type: 'user', message: { role: 'user', content: 말 }, uuid: 'u1', timestamp: ts, origin: { kind: 'human' }, turnOrigin: 'sdk',
  }));
  // 가: 열쇠 "origin"의 끝 글자(n) 바이트를 0xFF로 바꾼 줄(검수의 재현). 앞 판은 그 바이트를 U+FFFD로 바꿔 풀어, 사람 표식이 없는 줄로 건넜다.
  const 가줄 = 사람줄('바이트가 깨진 줄의 말씀');
  const 열쇠자리 = 가줄.indexOf(Buffer.from('"origin"'));
  assert.ok(열쇠자리 > 0);
  가줄[열쇠자리 + '"origin'.length - 1] = 0xFF;
  // 나: 값 안의 한글 「씀」(3바이트)을 앞 두 바이트만 남기고 자른 줄. 열쇠는 멀쩡해 앞 판은 사람 말로 셌다.
  const 나원 = 사람줄('한글이 반쯤 잘린 말씀');
  const 글자자리 = 나원.indexOf(Buffer.from('씀'));
  const 나줄 = Buffer.concat([나원.subarray(0, 글자자리 + 2), 나원.subarray(글자자리 + 3)]);
  for (const [이름, 줄] of [['가', 가줄], ['나', 나줄]]) {
    assert.ok(!Buffer.from(줄.toString('utf8')).equals(줄), `${이름}: 시험 줄이 올바른 UTF-8이다`);
    const 판 = 회고.줄가르기(줄);
    assert.deepEqual([판.종류, 판.까닭, 판.이름, 판.o], ['모름', '깨짐', '', null], 이름);
  }
  // 줄을 바이트 그대로 쓴다(안내 답 · 그 줄 · 답).
  const 기록쓰기 = (id, 줄) => {
    const s = 기록짓기(id, 시작);
    s.글(0, '안내입니다.');
    s.글(2, '반영했습니다.');
    const d = path.join(뿌리, 접두);
    fs.mkdirSync(d, { recursive: true });
    const p = path.join(d, `${id}.jsonl`);
    fs.writeFileSync(p, Buffer.concat([Buffer.from(`${s.줄들[0]}\n`), 줄, Buffer.from(`\n${s.줄들[1]}\n`)]));
    return p;
  };
  const 경로 = { 가: 기록쓰기('a2a2a201-0000-0000-0000-000000000000', 가줄), 나: 기록쓰기('a2a2a202-0000-0000-0000-000000000000', 나줄) };
  // 견줌: 알던 줄만 있는 무인 세션은 그대로 넘어간다.
  const 다 = 기록짓기('a2a2a203-0000-0000-0000-000000000000', 시작);
  다.글(0, '안내입니다.');
  다.글(2, '반영했습니다.');
  경로.다 = 다.쓰기(뿌리);
  const 옵션 = 기본옵션(뿌리, 진행경로, { 일꾼: 0 });
  const { r, 셈 } = 세셈(옵션);
  assert.deepEqual(셈, { a2a2a201: [0, 1, true, false], a2a2a202: [0, 1, true, false], a2a2a203: [0, 0, false, true] });
  for (const k of ['a2a2a201', 'a2a2a202']) assert.deepEqual(r.세션.find((x) => x.세션.startsWith(k)).모름까닭, { 깨짐: 1 }, k);
  const 마 = 회고.마침({ ...옵션, 무인: true, 실행: true });
  assert.deepEqual(마.바꿈.map((x) => x.세션.slice(0, 8)), ['a2a2a203']);
  assert.deepEqual(마.건너뜀.map((x) => x.세션.slice(0, 8)).sort(), ['a2a2a201', 'a2a2a202']);
  assert.deepEqual(Object.keys(JSON.parse(fs.readFileSync(진행경로, 'utf8')).파일), [경로.다], '깨진 줄이 든 세션의 읽은 자리를 옮겼다');
});

test('비밀만지우기는 열쇠 뒤 따옴표 값 안의 역빗금 따옴표를 값의 일부로 읽어 뒷부분이 남지 않고(큰따옴표 · 작은따옴표 · JSON 열쇠), 역빗금 둘 뒤에 닫히는 값과 역빗금으로 끝나는 경로 값과 닫히지 않는 따옴표는 지금처럼 지우며, 두 번 넣어도 같고 발췌의 문을 지나도 남지 않으며 긴 줄에서도 느려지지 않는다(GA3)', (t) => {
  const f = 회고.비밀만지우기;
  const 역 = '\\';
  const 열쇠 = ['pass', 'word'].join('');
  const 표 = (n) => 비밀표(0x300 + n);
  // [차림, 넣을 글, 나올 글]. 값마다 찾을 표를 심는다.
  const 보기 = [
    ['큰따옴표 값 안의 역빗금 따옴표', `${열쇠}="${표(1)}${역}"${표(2)} ${표(3)}" 뒤 말`, `${열쇠}=[지움] 뒤 말`],
    ['작은따옴표 값 안의 역빗금 따옴표', `${열쇠}='${표(4)}${역}'${표(5)} ${표(6)}' 뒤 말`, `${열쇠}=[지움] 뒤 말`],
    ['JSON 열쇠 값 안의 역빗금 따옴표', `{"${열쇠}":"${표(7)}${역}"${표(8)} ${표(9)}","x":1}`, `{"${열쇠}":[지움],"x":1}`],
    // 역빗금 둘은 서로를 값으로 만들어, 그 뒤의 따옴표가 값을 닫는다(같은 줄의 다음 따옴표 글은 남는다).
    ['역빗금 둘 다음에 닫는 따옴표', `${열쇠}="${표(10)}${역}${역}" 그리고 "다른 말"`, `${열쇠}=[지움] 그리고 "다른 말"`],
    // 역빗금으로 끝나 첫째 갈래로는 그 줄에서 닫히지 않는 값은 역빗금을 모르는 채로 첫 따옴표까지 통째로 지운다.
    ['역빗금으로 끝나고 빈칸이 든 경로 값(뒤에 따옴표가 더 없다)', `${열쇠}="C:${역}my ${표(11)} dir${역}" 다음 말`, `${열쇠}=[지움] 다음 말`],
    // 닫히지 않는 따옴표 값은 빈칸 앞까지만 지운다(빈칸 뒤는 알아보지 못한다. 한계 그대로다).
    ['닫는 따옴표가 없는 값', `${열쇠}="${표(12)} 닫히지 않은 뒤 말`, `${열쇠}=[지움] 닫히지 않은 뒤 말`],
  ];
  for (const [차림, 넣을, 나올] of 보기) {
    assert.equal(f(넣을), 나올, 차림);
    assert.equal(f(f(넣을)), f(넣을), `${차림}: 두 번 넣으면 달라진다`);
  }
  // 문(문지난글)을 지난 글에도 남지 않는다. 발췌의 내용 줄로 넣어 본다.
  assert.equal(회고.문지난글([{ 글: `> 설정은 ${보기[2][1]}` }, `> ${보기[0][1]}`]), `> 설정은 ${보기[2][2]}\n> ${보기[0][2]}`);

  // 기록에 적힌 말씀 · 명령 · AI 글에 넣어 뽑아도 발췌에 남지 않는다.
  const 임시 = 임시폴더(t, 'quoted-escape');
  const 뿌리 = path.join(임시, 'projects');
  const 진행경로 = path.join(임시, 'state', '진행.json');
  const s = 기록짓기('a3a3a301-0000-0000-0000-000000000000', Date.now() - 3 * 3600000);
  s.글(0, '안내입니다.');
  s.사람(1, `설정 파일에 이렇게 적었어 ${보기[2][1]} 그리고 ${보기[0][1]}`);
  s.부름(2, 'b1', 'Bash', { command: `node tools/설정.js --${열쇠}="${표(13)}${역}"${표(14)} ${표(15)}"` });
  s.글(3, `확인했습니다. ${보기[1][1]}`);
  s.쓰기(뿌리);
  const 뽑음 = 회고.뽑기({ ...기본옵션(뿌리, 진행경로), 세션들: ['a3a3a301'], 출력: path.join(임시, 'out') });
  const 글 = fs.readFileSync(path.join(뽑음.출력, 뽑음.세션[0].발췌[0].이름), 'utf8');
  const m = 비밀표꼴.exec(글);
  assert.ok(!m, m ? `발췌에 값이 남았다: …${글.slice(Math.max(0, m.index - 60), m.index + 20)}…` : '');
  assert.ok(글.includes(`> 설정 파일에 이렇게 적었어 {"${열쇠}":[지움],"x":1} 그리고 ${열쇠}=[지움] 뒤 말\n`), '말씀의 값이 [지움] 하나로 바뀌지 않았다');
  assert.match(글, new RegExp(`- Bash node tools/설정\\.js --${열쇠}=\\[지움\\]\\n`));

  // 긴 줄에서도 길이에 비례해 끝난다(지금 있는 가리기 시간 시험과 같은 잣대, 20만 자에 10초 안).
  const n = 200000;
  const 긴줄 = [
    ['따옴표 값 안에 역빗금 쌍이 길게 이어진 줄', `${열쇠}="${역.repeat(n)}" 뒤 말`, `${열쇠}=[지움] 뒤 말`],
    ['닫히지 않는 따옴표 뒤에 역빗금 쌍이 길게 이어진 줄', `${열쇠}="${역.repeat(n)} 뒤 말`, `${열쇠}=[지움] 뒤 말`],
    ['닫히지 않는 따옴표가 든 긴 줄', `${열쇠}="${'a'.repeat(n)} 뒤 말`, `${열쇠}=[지움] 뒤 말`],
  ];
  for (const [차림, 넣을, 나올] of 긴줄) {
    const 처음 = process.hrtime.bigint();
    const 나온 = f(넣을);
    const ms = Number(process.hrtime.bigint() - 처음) / 1e6;
    assert.ok(ms < 10000, `${차림}: ${Math.round(ms)}ms`);
    assert.equal(나온, 나올, 차림);
  }
});

test('마침 --실행은 지문을 모두 대조한 뒤 적기 직전에 기록마다 크기와 고친 시각을 다시 보아, 앞 기록을 대조하고 뒤 기록을 보는 사이 앞 기록이 같은 길이로 바뀌었으면 그 기록은 적지 않고(있던 진행 줄은 그대로 둔다) 나머지만 적으며, --무인도 같다(GA4)', (t) => {
  const 임시 = 임시폴더(t, 'after-match');
  const 뿌리 = path.join(임시, 'projects');
  const 진행경로 = path.join(임시, 'state', '진행.json');
  const 시작 = Date.now() - 3 * 3600000;
  const 까닭 = '지문을 대조한 뒤 적기 전에 기록이 바뀜(다음 대기가 다시 본다)';
  // 같은 길이의 다른 글로 덮고 고친 시각을 2초 뒤로 민다.
  const 덮기 = (p, 옛글, 새글) => {
    const st = fs.statSync(p);
    const 원 = fs.readFileSync(p, 'utf8');
    const 새 = 원.replace(옛글, 새글);
    assert.ok(새 !== 원 && Buffer.byteLength(새) === Buffer.byteLength(원));
    fs.writeFileSync(p, 새);
    fs.utimesSync(p, st.atime, new Date(st.mtimeMs + 2000));
  };
  const 짓기 = (id, 말) => {
    const s = 기록짓기(`${id}-0000-0000-0000-000000000000`, 시작);
    s.글(0, '안내입니다.');
    s.사람(1, 말);
    s.글(2, '반영했습니다.');
    return s.쓰기(뿌리);
  };
  // 가: 진행 줄이 없던 기록. 나: 앞 마침이 읽은 자리를 적은 뒤 말이 덧붙은 기록. 다: 마지막 항목(흉내가 이 항목을 받을 때 가와 나를 바꾼다).
  const 경로 = { 가: 짓기('a4a4a401', '가 기록의 말'), 나: 짓기('a4a4a402', '나 기록의 말'), 다: 짓기('a4a4a403', '다 기록의 말') };
  const 옵션 = 기본옵션(뿌리, 진행경로, { 일꾼: 0 });
  회고.마침({ ...옵션, 목록: 회고.뽑기({ ...옵션, 세션들: ['a4a4a402'], 출력: path.join(임시, 'out0') }).목록경로, 실행: true });
  const 나앞줄 = JSON.parse(fs.readFileSync(진행경로, 'utf8')).파일[경로.나];
  assert.equal(나앞줄.bytes, fs.statSync(경로.나).size);
  const 덧 = 기록짓기('a4a4a402-0000-0000-0000-000000000000', 시작 + 600000);
  덧.사람(0, '나에 덧붙은 말 가');
  fs.appendFileSync(경로.나, 덧.글모음());
  const 목록 = 회고.뽑기({ ...옵션, 세션들: ['a4a4a401', 'a4a4a402', 'a4a4a403'], 출력: path.join(임시, 'out') }).목록경로;
  assert.deepEqual(JSON.parse(fs.readFileSync(목록, 'utf8')).세션.map((x) => x.세션.slice(0, 8)), ['a4a4a401', 'a4a4a402', 'a4a4a403']);

  const 받은 = [];
  const r = 회고.마침({
    ...옵션,
    목록,
    실행: true,
    대조뒤흉내: ({ 세션, 기록 }) => {
      받은.push([세션.slice(0, 8), 기록]);
      if (기록 !== 경로.다) return;
      덮기(경로.가, '가 기록의 말', '가 기록의 글');
      덮기(경로.나, '나에 덧붙은 말 가', '나에 덧붙은 말 나');
    },
  });
  assert.deepEqual(받은, [['a4a4a401', 경로.가], ['a4a4a402', 경로.나], ['a4a4a403', 경로.다]], '잠금 안에서 항목마다 대조 뒤 흉내를 부르지 않았다');
  assert.deepEqual(r.바꿈.map((x) => x.세션.slice(0, 8)), ['a4a4a403']);
  assert.deepEqual(r.건너뜀.map((x) => [x.세션.slice(0, 8), x.까닭]), [['a4a4a401', 까닭], ['a4a4a402', 까닭]]);
  const 진행 = JSON.parse(fs.readFileSync(진행경로, 'utf8'));
  assert.ok(!Object.hasOwn(진행.파일, 경로.가), '바뀐 기록 가를 적었다');
  assert.deepEqual(진행.파일[경로.나], 나앞줄, '바뀐 기록 나의 있던 진행 줄이 바뀌었다');
  assert.equal(진행.파일[경로.다].bytes, fs.statSync(경로.다).size);
  assert.ok(!fs.existsSync(`${진행경로}.lock`), '잠금을 풀지 않았다');
  // 바뀐 기록의 말은 대기에 남는다(다음 회차가 다시 뽑는다).
  assert.deepEqual(회고.대기(옵션).세션.map((x) => [x.세션.slice(0, 8), x.사람말수]).sort(), [['a4a4a401', 1], ['a4a4a402', 1]]);

  // --무인: 사람 말 없는 기록 둘(라가 먼저). 흉내가 마를 받을 때 라의 답을 같은 길이로 바꾼다.
  const 무뿌리 = path.join(임시, 'projects-unattended');
  const 무진행 = path.join(임시, 'state-unattended', '진행.json');
  const 무짓기 = (id, 분, 답) => {
    const s = 기록짓기(`${id}-0000-0000-0000-000000000000`, 시작 + 분 * 60000);
    s.사람(0, '<task-notification>끝</task-notification>', { 종류: 'task-notification' });
    s.글(1, 답);
    return s.쓰기(무뿌리);
  };
  const 무 = { 라: 무짓기('a4a4a404', 0, '라 기록의 답'), 마: 무짓기('a4a4a405', 10, '마 기록의 답') };
  const 무받은 = [];
  const 무r = 회고.마침({
    ...기본옵션(무뿌리, 무진행, { 일꾼: 0 }),
    무인: true,
    실행: true,
    대조뒤흉내: ({ 세션, 기록 }) => {
      무받은.push(세션.slice(0, 8));
      if (기록 === 무.마) 덮기(무.라, '라 기록의 답', '라 기록의 글');
    },
  });
  assert.deepEqual(무받은, ['a4a4a404', 'a4a4a405']);
  assert.deepEqual(무r.바꿈.map((x) => x.세션.slice(0, 8)), ['a4a4a405']);
  assert.deepEqual(무r.건너뜀.map((x) => [x.세션.slice(0, 8), x.까닭]), [['a4a4a404', 까닭]]);
  assert.deepEqual(Object.keys(JSON.parse(fs.readFileSync(무진행, 'utf8')).파일), [무.마]);
});

test('마침 --실행은 잠금을 얻은 직후 알던줄 파일을 다시 읽어, 처음 읽은 가르친 종류가 하나라도 빠졌으면 아무것도 적지 않고 던지며(--목록과 --무인 모두, 진행 기록은 그대로), 다른 종류가 더해지기만 했으면 지금처럼 적는다(GA5)', (t) => {
  const 임시 = 임시폴더(t, 'teach-recheck');
  const 뿌리 = path.join(임시, 'projects');
  const 진행경로 = path.join(임시, 'state', '진행.json');
  const 시작 = Date.now() - 3 * 3600000;
  const ts = new Date(시작 + 60000).toISOString();
  const 파일 = path.join(임시, 'known', '알던줄.jsonl');
  const 가르침 = [가르침줄('type', 'voice-memo')];
  const 되돌리기 = () => 알던줄쓰기(파일, 가르침);
  const 빼는흉내 = () => fs.writeFileSync(파일, '');
  const 더하는흉내 = () => 알던줄쓰기(파일, [...가르침, 가르침줄('attachment.type', 'voice_input')]);
  const 가르친줄 = `{"type":"voice-memo","sessionId":"s","timestamp":"${ts}"}`;
  // 가: 가르친 종류의 줄과 사람 말. 무: 가르친 종류의 줄만 있는 무인 세션.
  const 경로 = {
    가: 줄든세션(뿌리, 'a5a5a501-0000-0000-0000-000000000000', 시작, [
      가르친줄,
      JSON.stringify({ parentUuid: 'p', isSidechain: false, type: 'user', message: { role: 'user', content: '가르침 다시 보기 시험의 말' }, uuid: 'u9', timestamp: ts, origin: { kind: 'human' }, turnOrigin: 'human' }),
    ]),
    무: 줄든세션(뿌리, 'a5a5a502-0000-0000-0000-000000000000', 시작, [가르친줄]),
  };
  const 옵션 = { ...기본옵션(뿌리, 진행경로, { 일꾼: 0 }), 알던줄: 파일 };
  const 오류꼴 = /마침이 도는 사이 가르친 종류 1개가 알던줄 파일에서 빠져 아무것도 적지 않았다/;
  되돌리기();
  const 목록 = 회고.뽑기({ ...옵션, 세션들: ['a5a5a501'], 출력: path.join(임시, 'out') }).목록경로;
  assert.deepEqual(JSON.parse(fs.readFileSync(목록, 'utf8')).가르친종류, [{ 칸: 'type', 이름: 'voice-memo' }]);

  // --목록, 진행 기록이 없던 차림: 잠금을 얻기 바로 전에 가르친 줄을 지운다. 던지고, 진행 기록은 여전히 없다.
  let 불림 = 0;
  assert.throws(() => 회고.마침({ ...옵션, 목록, 실행: true, 잠금전흉내: () => { 불림 += 1; 빼는흉내(); } }), 오류꼴);
  assert.equal(불림, 1);
  assert.ok(!fs.existsSync(진행경로), '던진 마침이 진행 기록을 썼다');
  assert.ok(!fs.existsSync(`${진행경로}.lock`), '잠금을 풀지 않았다');
  // 흉내가 다른 종류를 한 줄 더하기만 하면 지금처럼 적는다.
  되돌리기();
  assert.deepEqual(회고.마침({ ...옵션, 목록, 실행: true, 잠금전흉내: 더하는흉내 }).바꿈.map((x) => x.세션.slice(0, 8)), ['a5a5a501']);
  const 앞진행 = fs.readFileSync(진행경로, 'utf8');
  assert.equal(JSON.parse(앞진행).파일[경로.가].bytes, fs.statSync(경로.가).size, '더하기만 한 흉내 뒤에 가 기록을 끝까지 적지 않았다');

  // --무인, 진행 기록이 있던 차림: 가르친 목록으로는 무인인 세션이다. 같은 흉내에 던지고, 진행 기록은 한 글자도 바뀌지 않는다.
  되돌리기();
  assert.deepEqual(회고.마침({ ...옵션, 무인: true }).바꿈.map((x) => x.세션.slice(0, 8)), ['a5a5a502']);
  assert.throws(() => 회고.마침({ ...옵션, 무인: true, 실행: true, 잠금전흉내: 빼는흉내 }), 오류꼴);
  assert.equal(fs.readFileSync(진행경로, 'utf8'), 앞진행);
  assert.ok(!fs.existsSync(`${진행경로}.lock`), '잠금을 풀지 않았다');
  되돌리기();
  assert.deepEqual(회고.마침({ ...옵션, 무인: true, 실행: true, 잠금전흉내: 더하는흉내 }).바꿈.map((x) => x.세션.slice(0, 8)), ['a5a5a502']);
  assert.ok(JSON.parse(fs.readFileSync(진행경로, 'utf8')).파일[경로.무], '더하기만 한 흉내 뒤에 무인 세션을 적지 않았다');
});

/** 지어낸 긴 글: 머리 글을 빈칸으로 이어 n자로 자른다. 글이 밖으로 실리는지 볼 조각을 머리에 둔다(실제 사람 말을 쓰지 않는다). */
const 지어냄 = (머리, n) => `${머리} `.repeat(Math.ceil(n / (머리.length + 1))).slice(0, n);

test('대기 --json의 모르는종류는 기간 안의 줄만 자리에 싣는다: 14일 밖의 식별자뿐인 줄 뒤에 기간 안의 긴 글 줄이 오면 줄 1이고 자리는 둘째 줄뿐이며, 깊은 자리에만 글이 있는 줄도 자리가 나오고, 기록의 글은 싣지 않는다(GA6)', (t) => {
  const 임시 = 임시폴더(t, 'unknown-evidence');
  const 뿌리 = path.join(임시, 'projects');
  const 진행경로 = path.join(임시, 'state', '진행.json');
  const 지금 = Date.now();
  const 옛 = new Date(지금 - 16 * 86400000).toISOString();
  const 시작 = 지금 - 3 * 3600000;
  const 최근 = new Date(시작 + 60000).toISOString();
  // 지어낸 긴 글(300자와 280자).
  const 긴글1 = 지어냄('지어낸메모조각 일하는 중에 녹음해 둔 긴 메모', 300);
  const 긴글2 = 지어냄('깊이숨은조각 안쪽 깊은 자리에 든 긴 설명', 280);
  assert.deepEqual([긴글1.length, 긴글2.length], [300, 280]);
  // 가: 첫 줄은 16일 전 시각에 식별자뿐, 둘째 줄은 기간 안 시각에 긴 글(검수의 재현). 나: 긴 글이 맨 위에서 두 단계 안쪽에 든 줄.
  const 옛줄 = JSON.stringify({ type: 'voice-memo', uuid: 'o1', sizeBytes: 12, timestamp: 옛 });
  const 새줄 = JSON.stringify({ type: 'voice-memo', uuid: 'n-000001', timestamp: 최근, note: 긴글1 });
  const 깊은줄 = JSON.stringify({ type: 'voice-deep', uuid: 'n-000002', timestamp: 최근, meta: { inner: { text: 긴글2 } } });
  const 가경로 = 줄든세션(뿌리, 'a6a6a601-0000-0000-0000-000000000000', 시작, [옛줄, 새줄]);
  const 나경로 = 줄든세션(뿌리, 'a6a6a602-0000-0000-0000-000000000000', 시작, [깊은줄]);
  const 자리 = (경로, 줄) => fs.readFileSync(경로).indexOf(Buffer.from(`${줄}\n`));
  const r = 회고.대기(기본옵션(뿌리, 진행경로, { 일꾼: 0 }));
  const 찾기 = (이름) => r.모르는종류.find((x) => x.이름 === 이름);
  // 여덟째 판은 첫자리를 첫 줄(14일 밖, 식별자뿐)에서 가져와 지금 막고 있는 둘째 줄이 보이지 않았다. 14일 밖의 줄은 자리에 싣지 않는다.
  assert.deepEqual(찾기('voice-memo'), { 까닭: '종류', 이름: 'voice-memo', 줄: 1, 세션: 1, 자리: [{ 기록: 가경로, 바이트: [자리(가경로, 새줄)] }] });
  // 긴 글이 맨 위에서 두 단계 안쪽에만 있는 줄도 자리가 나온다(자리는 줄의 글과 상관없이 막고 있는 줄마다 나온다).
  assert.deepEqual(찾기('voice-deep'), { 까닭: '종류', 이름: 'voice-deep', 줄: 1, 세션: 1, 자리: [{ 기록: 나경로, 바이트: [자리(나경로, 깊은줄)] }] });
  assert.equal(r.모르는종류.length, 2);
  assert.equal(r.세션.find((x) => x.세션.startsWith('a6a6a601')).모름수, 1, '14일 밖의 모르는 줄을 셌다');
  // 기록의 글은 싣지 않는다: 지어낸 긴 글의 조각이 대기의 돌려줌 어디에도 없다.
  const 돌려줌 = JSON.stringify(r);
  for (const 조각 of ['지어낸메모조각', '깊이숨은조각', '녹음해 둔', '깊은 자리에']) assert.ok(!돌려줌.includes(조각), `대기의 돌려줌에 기록의 글(${조각})이 실렸다`);
});

/** 기록 파일을 줄로 갈라, 맨 위 type이 이름인 줄이 시작하는 자리를 모두 준다(도구를 거치지 않고 기록에서 직접 센다). */
function 종류줄자리(경로, 이름) {
  const 글 = fs.readFileSync(경로);
  const 자리들 = [];
  let 처음 = 0;
  for (let i = 0; i < 글.length; i += 1) {
    if (글[i] !== 10) continue;
    try { if (JSON.parse(글.subarray(처음, i).toString('utf8')).type === 이름) 자리들.push(처음); } catch { /* 풀리지 않는 줄은 넘긴다 */ }
    처음 = i + 1;
  }
  return 자리들;
}

test('대기 --json의 모르는종류는 캐시로 이어 훑어도 처음부터 훑은 것과 같다: 캐시에 든 flag 줄 뒤에 같은 종류의 새 칸 서른여덟 개짜리 줄과 flag가 0인 줄을 한 번에 덧붙인 기록, 종류가 스물다섯 가지인 기록, 덧붙여서 스물을 넘는 기록 모두 같고, 덧붙인 줄의 자리가 기록에 적힌 차례로 뒤에 더해진다(둘째 검수 GA4)', (t) => {
  const 임시 = 임시폴더(t, 'unknown-resume');
  const 뿌리 = path.join(임시, 'projects');
  const 진행경로 = path.join(임시, 'state', '진행.json');
  const 시작 = Date.now() - 3 * 3600000;
  const ts = new Date(시작 + 60000).toISOString();
  const 옛 = new Date(Date.now() - 16 * 86400000).toISOString();
  const 종류줄 = (이름, 덧 = {}) => JSON.stringify({ type: 이름, timestamp: ts, ...덧 });
  // 가: 같은 종류의 줄 둘(하나는 14일 밖). 다: 스물다섯 종류(앞 범위에서 이미 스물이 넘음). 라: 열다섯 종류(덧붙인 열 종류로 넘음).
  // 마: 검수의 재현. 캐시에 들 flag:true 줄 하나.
  const 가경로 = 줄든세션(뿌리, 'a6a6a611-0000-0000-0000-000000000000', 시작, [JSON.stringify({ type: 'voice-memo', uuid: 'o1', timestamp: 옛 }), 종류줄('voice-memo', { note: '짧은 메모' })]);
  const 다경로 = 줄든세션(뿌리, 'a6a6a612-0000-0000-0000-000000000000', 시작, Array.from({ length: 25 }, (_, i) => 종류줄(`many-${String(i).padStart(2, '0')}`)));
  const 라경로 = 줄든세션(뿌리, 'a6a6a613-0000-0000-0000-000000000000', 시작, Array.from({ length: 15 }, (_, i) => 종류줄(`more-${String(i).padStart(2, '0')}`)));
  const 마첫줄 = 종류줄('gauge-kind', { flag: true });
  const 마경로 = 줄든세션(뿌리, 'a6a6a614-0000-0000-0000-000000000000', 시작, [마첫줄]);
  const 옵션 = 기본옵션(뿌리, 진행경로, { 일꾼: 0 });
  회고.대기(옵션);
  // 한 번에 덧붙인다: 가에 같은 종류의 줄, 다에 앞에 있던 종류 하나와 새 종류 하나, 라에 새 종류 열,
  // 마에 type · timestamp 말고 새 칸 서른여덟 개가 있는 줄과 flag가 0인 줄(앞 판은 이 차례에서 이어 훑은 결과가 처음부터 훑은 것과 달랐다).
  const 칸많은줄 = 종류줄('gauge-kind', Object.fromEntries(Array.from({ length: 38 }, (_, i) => [`f${String(i).padStart(2, '0')}`, i])));
  const 덧 = [
    [가경로, [종류줄('voice-memo', { note: '덧붙은 줄의 메모', extra: true })]],
    [다경로, [종류줄('many-00'), 종류줄('many-25')]],
    [라경로, Array.from({ length: 10 }, (_, i) => 종류줄(`more-${String(15 + i).padStart(2, '0')}`))],
    [마경로, [칸많은줄, 종류줄('gauge-kind', { flag: 0 })]],
  ];
  const 덧자리 = new Map();
  let 덧바이트 = 0;
  for (const [p, 줄들] of 덧) {
    let 자리 = fs.statSync(p).size;
    덧자리.set(p, 줄들.map((x) => { const 앞 = 자리; 자리 += Buffer.byteLength(`${x}\n`); return 앞; }));
    const 글 = 줄들.map((x) => `${x}\n`).join('');
    fs.appendFileSync(p, 글);
    덧바이트 += Buffer.byteLength(글);
  }
  // 같은 상태 폴더(캐시 있음)로 이어 훑는다. 새 상태 폴더(캐시 없음)로는 처음부터 훑고 그 셈을 그 폴더의 캐시에 쓴다.
  const 이어 = 회고.대기(옵션);
  const 새진행 = path.join(임시, 'state-fresh', '진행.json');
  const 새로 = 회고.대기({ ...옵션, 진행경로: 새진행 });
  const 전체바이트 = [가경로, 다경로, 라경로, 마경로].reduce((n, p) => n + fs.statSync(p).size, 0);
  assert.equal(이어.읽은바이트, 덧바이트, '캐시로 이어 훑지 않았다');
  assert.equal(새로.읽은바이트, 전체바이트, '처음부터 훑지 않았다');
  // 먼저 본다: 이어 훑어 합친 캐시의 칸(시작 · 끝바이트와 요약. 요약에는 모르는 줄마다의 시각 · 까닭 · 이름 · 줄 자리가 기록에 적힌
  // 차례로 있다)이 처음부터 훑어 쓴 칸과 기록마다 같다. 앞 판은 이어 훑은 요약이 처음부터 훑은 것과 달랐다.
  const 캐시칸 = (진행p) => JSON.parse(fs.readFileSync(회고.캐시경로(진행p), 'utf8')).파일;
  assert.deepEqual(Object.keys(캐시칸(진행경로)).sort(), [가경로, 다경로, 라경로, 마경로].sort());
  assert.deepEqual(캐시칸(진행경로), 캐시칸(새진행), '캐시로 이어 훑은 셈이 처음부터 훑은 것과 다르다');
  // 이어 훑은 대기가 내는 종류마다의 줄 수 · 세션 수도 처음부터 훑은 것과 같다. 자리는 캐시의 셈을 쓴 대기라 내지 않는다(셋째 검수
  // GA1: 가르칠 근거는 캐시에 기대지 않는다).
  assert.deepEqual([이어.모르는종류근거.온전, 이어.모르는종류근거.캐시로이은기록, 새로.모르는종류근거.온전, 새로.모르는종류근거.캐시로이은기록], [false, 4, true, 0]);
  assert.deepEqual(이어.모르는종류, 새로.모르는종류.map((x) => ({ ...x, 자리: null })), '캐시로 이어 훑은 모르는종류의 수가 처음부터 훑은 것과 다르다');
  // 캐시가 있는 상태 폴더에서 근거다시훑기를 받은 대기(CLI 대기가 준다)는 캐시 없이 다시 훑어, 처음부터 훑은 것과 같은 자리를 낸다.
  const 근거 = 회고.대기({ ...옵션, 근거다시훑기: true });
  assert.equal(근거.읽은바이트, 전체바이트, '근거를 내는 대기가 캐시 없이 처음부터 훑지 않았다');
  assert.deepEqual(근거.모르는종류, 새로.모르는종류, '다시 훑어 낸 모르는종류가 처음부터 훑은 것과 다르다');
  const 찾기 = (이름) => 근거.모르는종류.find((x) => x.이름 === 이름);
  // 마: 캐시에 든 줄과 덧붙인 두 줄의 자리가 기록에 적힌 차례로 있다.
  const 마자리 = [fs.readFileSync(마경로).indexOf(Buffer.from(`${마첫줄}\n`)), ...덧자리.get(마경로)];
  assert.deepEqual(마자리, 종류줄자리(마경로, 'gauge-kind'));
  assert.deepEqual(찾기('gauge-kind'), { 까닭: '종류', 이름: 'gauge-kind', 줄: 3, 세션: 1, 자리: [{ 기록: 마경로, 바이트: 마자리 }] });
  // 가: 14일 밖의 줄은 빼고 기간 안의 두 줄(캐시에 든 줄, 덧붙인 줄).
  const 가자리 = 종류줄자리(가경로, 'voice-memo');
  assert.deepEqual(가자리.slice(2), 덧자리.get(가경로));
  assert.deepEqual(찾기('voice-memo'), { 까닭: '종류', 이름: 'voice-memo', 줄: 2, 세션: 1, 자리: [{ 기록: 가경로, 바이트: 가자리.slice(1) }] });
  // 다 · 라: 스무 가지가 넘는 기록의 종류도 모두 같은 꼴이고, 다의 many-00은 앞에 있던 줄과 덧붙인 줄의 자리가 차례로 있다.
  for (const [머리, 수, p] of [['many-', 26, 다경로], ['more-', 25, 라경로]]) {
    const 종류들 = 근거.모르는종류.filter((x) => x.이름.startsWith(머리));
    assert.equal(종류들.length, 수, 머리);
    for (const x of 종류들) {
      const 바이트 = 종류줄자리(p, x.이름);
      assert.deepEqual(x, { 까닭: '종류', 이름: x.이름, 줄: 바이트.length, 세션: 1, 자리: [{ 기록: p, 바이트 }] }, x.이름);
    }
  }
  assert.deepEqual(찾기('many-00').자리[0].바이트.length, 2);
  assert.equal(근거.모르는종류.length, 2 + 26 + 25);
});

test('사람 말의 시각도 맨 위 timestamp가 없으면 attachment.timestamp로 읽어, 그 시각만 있는 대기열 첨부의 말이 14일을 넘었으면 옛말로 세어 뽑기 --다음에 싣지 않고, 최근이면 사람 말로 세어 드러냄의 가장 최근 시각이 되며, 대기와 뽑기의 수가 같다(GA7)', (t) => {
  const 임시 = 임시폴더(t, 'attach-time');
  const 뿌리 = path.join(임시, 'projects');
  const 진행경로 = path.join(임시, 'state', '진행.json');
  const 지금 = Date.now();
  const 시작 = 지금 - 3 * 3600000;
  const 옛 = new Date(지금 - 16 * 86400000).toISOString();
  const 최근 = new Date(시작 + 30 * 60000).toISOString();
  // 맨 위 timestamp 없이 attachment.timestamp만 있는 사람의 대기열 첨부(검수의 재현). 앞 판은 이 말의 시각을 못 읽어 기간 안으로 셌다.
  const 첨부줄 = (말, 시각, uuid) => JSON.stringify({
    parentUuid: 'p', isSidechain: false,
    attachment: { type: 'queued_command', prompt: 말, commandMode: 'prompt', origin: { kind: 'human' }, humanTurn: true, source_uuid: uuid, timestamp: 시각 },
    type: 'attachment', uuid,
  });
  const 가 = 기록짓기('a7a7a701-0000-0000-0000-000000000000', 시작);
  가.글(0, '안내입니다.');
  가.줄들.push(첨부줄('열엿새 전에 친 첨부의 말', 옛, 'q-old'));
  가.사람(1, '가의 최근 말');
  가.글(2, '반영했습니다.');
  가.쓰기(뿌리);
  const 나 = 기록짓기('a7a7a702-0000-0000-0000-000000000000', 시작);
  나.글(0, '안내입니다.');
  나.줄들.push(첨부줄('최근에 친 첨부의 말', 최근, 'q-new'));
  나.글(40, '반영했습니다.');
  나.쓰기(뿌리);
  const 옵션 = 기본옵션(뿌리, 진행경로, { 일꾼: 0 });
  const 셈 = (x) => Object.fromEntries(x.세션.map((y) => [y.세션.slice(0, 8), [y.사람말수, y.옛말수]]));
  const 기대 = { a7a7a701: [1, 1], a7a7a702: [1, 0] };
  const r = 회고.대기(옵션);
  assert.deepEqual(셈(r), 기대);
  assert.deepEqual(셈(회고.대기({ ...옵션, 지문: true, 캐시쓰기: false, 일꾼: 2, 일꾼문턱: 0 })), 기대, '일꾼 스레드로 새로 센 수가 다르다');
  assert.deepEqual([r.드러냄.옛말, r.드러냄.표식.말씀, r.드러냄.표식.최근], [1, 2, 최근]);
  // 뽑기 --다음: 옛 첨부의 말은 싣지 않고 옛말로 세며, 최근 첨부의 말은 그 시각으로 싣는다. 목록의 수가 대기와 같다.
  const 뽑음 = 회고.뽑기({ ...옵션, 다음: 5, 출력: path.join(임시, 'out') });
  assert.deepEqual(셈(뽑음), 기대);
  const 발췌 = (id) => fs.readFileSync(path.join(임시, 'out', `${id}.md`), 'utf8');
  assert.ok(!발췌('a7a7a701').includes('열엿새 전에 친 첨부의 말'), '14일을 넘긴 첨부의 말이 발췌에 실렸다');
  assert.match(발췌('a7a7a701'), /일수보다 오래돼 건너뛴 말 1개/);
  assert.deepEqual([절셈(발췌('a7a7a701'), '가의 최근 말'), 절셈(발췌('a7a7a702'), '최근에 친 첨부의 말')], [1, 1]);
  const KST글 = new Date(Date.parse(최근) + 9 * 3600000).toISOString().slice(0, 16).replace('T', ' ');
  assert.deepEqual(절머리들(발췌('a7a7a702')).map((x) => x.시각), [KST글]);
});

test('뽑기에 .jsonl로 끝나는 기록 경로를 주면 있는지 보지 않고 받아, 없는 경로는 그 세션만 못읽은세션(ENOENT)으로 적고 함께 준 기록은 그대로 뽑으며, 없는 경로만 주면 목록은 쓰되 CLI 끝 코드가 1이다(GA8)', (t) => {
  const 임시 = 임시폴더(t, 'missing-path');
  const 뿌리 = path.join(임시, 'projects');
  const 진행경로 = path.join(임시, 'state', '진행.json');
  const s = 기록짓기('a8a8a801-0000-0000-0000-000000000000', Date.now() - 3 * 3600000);
  s.글(0, '안내입니다.');
  s.사람(1, '있는 기록의 말');
  s.글(2, '반영했습니다.');
  const 있는 = s.쓰기(뿌리);
  const 없는 = path.join(뿌리, 접두, 'a8a8a802-0000-0000-0000-000000000000.jsonl');
  const 옵션 = 기본옵션(뿌리, 진행경로);
  // 앞 판은 없는 경로를 세션 id로 다시 찾다가 던져, 함께 준 있는 기록의 뽑기까지 멈췄다.
  const 뽑음 = 회고.뽑기({ ...옵션, 세션들: [있는, 없는], 출력: path.join(임시, 'out') });
  assert.deepEqual(뽑음.세션.map((x) => x.기록), [있는]);
  assert.deepEqual(뽑음.못읽은세션, [{ 세션: 'a8a8a802-0000-0000-0000-000000000000', 기록: 없는, 까닭: 'ENOENT' }]);
  assert.equal(뽑음.고른수, 2);
  assert.match(fs.readFileSync(path.join(임시, 'out', 'a8a8a801.md'), 'utf8'), /> 있는 기록의 말/);
  const 목록 = JSON.parse(fs.readFileSync(뽑음.목록경로, 'utf8'));
  assert.deepEqual([목록.세션.map((x) => x.기록), 목록.못읽은세션], [[있는], 뽑음.못읽은세션]);
  // 세션 id로 준 인자는 지금처럼 아무 기록에도 맞지 않으면 던진다(쓰임이 틀린 것이다).
  assert.throws(() => 회고.뽑기({ ...옵션, 세션들: ['a8a8a809'], 출력: path.join(임시, 'out-id') }), /찾지 못했다/);
  // CLI: 없는 경로만 주면 목록은 쓰고 끝 코드 1, 하나라도 읽으면 0이다.
  const 돌림 = 가짜환경(뿌리, 진행경로);
  const 없음만 = 돌림('뽑기', 없는, '-o', path.join(임시, 'cli-none'));
  assert.equal(없음만.status, 1, 없음만.stderr);
  assert.match(없음만.stdout, /못 읽음 a8a8a802-0000-0000-0000-000000000000 {2}ENOENT\./);
  const 없음목록 = /목록: (.+)$/m.exec(없음만.stdout)[1].trim();
  assert.deepEqual(JSON.parse(fs.readFileSync(없음목록, 'utf8')).못읽은세션.map((x) => [x.세션, x.까닭]), [['a8a8a802-0000-0000-0000-000000000000', 'ENOENT']]);
  const 섞음 = 돌림('뽑기', 있는, 없는, '-o', path.join(임시, 'cli-some'));
  assert.equal(섞음.status, 0, 섞음.stderr);
});

test('닫지 않은 여는 태그가 아주 많은 사람 말도 글 길이만큼만 보고 통째로 싣는다: 알림 태그와 빗금 명령 태그를 20만 개씩 이은 글이 10초 안에 사람 말로 갈리고, 닫힌 알림 토막은 앞 판과 똑같이 걷힌다(여는 글부터 그 뒤 첫 닫는 글까지, 짝 없는 여는 글은 남는다)', () => {
  const ts = '2026-12-04T00:00:00.000Z';
  const 사용자 = (글) => ({ parentUuid: 'p', isSidechain: false, type: 'user', message: { role: 'user', content: 글 }, uuid: 'u1', timestamp: ts, origin: { kind: 'human' } });
  const 실린글 = (글) => {
    const 판 = 회고.줄가르기(Buffer.from(JSON.stringify(사용자(글))));
    return [판.종류, 판.말 && 판.말.글];
  };
  // 앞 판의 정규식은 닫지 않은 여는 알림 태그마다 글 끝까지 닫는 태그를 찾아, 글이 길어지면 그 제곱으로 느려졌다. 12-04에 이 PC에서 재니
  // 여는 태그 4만 개인 68만 자 글 하나에 한가할 때 2~3초, 다른 시험들로 바쁠 때 55~63초였다(지금 식은 3ms와 106ms). 줄 하나가 대기 전체를 붙드는 길이었다.
  // 태그를 20만 개로 잡는 까닭: 제곱으로 느는 식은 이 글 하나에 몇 분이 걸려(12-04에 옛 식 둘로 잰 값이 171초와 258초) 10초 한도를 크게 넘고,
  // 글 길이만큼만 보는 식은 다섯 글을 합쳐 0.1초다. 4만 개로는 한가한 PC의 옛 정규식(2~3초)이 한도 안에 들어와 이 시험이 그것을 가려내지 못했다.
  const n = 200000;
  const 긴글 = [
    ['닫지 않은 system-reminder', `앞 말 ${'<system-reminder>'.repeat(n)} 뒤 말`],
    ['닫지 않은 task-notification', `앞 말 ${'<task-notification>'.repeat(n)} 뒤 말`],
    ['닫지 않은 command-name', '<command-name>'.repeat(n)],
    ['닫지 않은 command-args 다음에 이름 태그', `${'<command-args>'.repeat(n)}<command-name>/review</command-name>`],
    ['닫힌 이름 태그 다음에 닫지 않은 command-message', `<command-name>/review</command-name>${'<command-message>'.repeat(n)}`],
  ];
  for (const [차림, 글] of 긴글) {
    const 처음 = process.hrtime.bigint();
    const 나온 = 실린글(글);
    const ms = Number(process.hrtime.bigint() - 처음) / 1e6;
    assert.ok(ms < 10000, `${차림}: ${Math.round(ms)}ms`);
    assert.equal(나온[0], '사람말', 차림);
    // 글이 수백만 자라 실패 글에 통째로 찍히지 않게 길이만 알린다.
    assert.ok(나온[1] === 글, `${차림}: 실린 글이 받은 글과 다르다(실린 길이 ${String(나온[1]).length} / 받은 길이 ${글.length})`);
  }
  // 걷는 규칙은 앞 판 그대로다. [차림, 글, 실릴 글].
  const 걷힘 = [
    ['닫힌 토막 둘', '앞 <system-reminder>알림</system-reminder>가운데<task-notification>끝</task-notification> 뒤', '앞 가운데 뒤'],
    ['닫힌 토막 다음에 짝 없는 여는 글', '<system-reminder>가</system-reminder>말<system-reminder>닫지 않음', '말<system-reminder>닫지 않음'],
    ['여는 글이 겹치면 첫 닫는 글까지', '<system-reminder>가<system-reminder>나</system-reminder>다</system-reminder>', '다</system-reminder>'],
    ['닫는 글이 여는 글보다 앞', '</system-reminder>말<system-reminder>', '</system-reminder>말<system-reminder>'],
    ['같은 토막이 잇달아', '<task-notification>가</task-notification><task-notification>나</task-notification>말', '말'],
    ['알림을 걷고 나면 드러나는 다른 알림', '<task-notification>가<system-reminder>나</system-reminder>다</task-notification>말', '말'],
    ['알림 안의 빗금 명령 태그는 알림과 함께 걷힌다', '<system-reminder><command-name>/x</command-name></system-reminder>진짜 말', '진짜 말'],
  ];
  for (const [차림, 글, 실릴] of 걷힘) assert.deepEqual(실린글(글), ['사람말', 실릴], 차림);
  assert.deepEqual(실린글('<system-reminder>알림뿐</system-reminder>'), ['걸러냄', undefined], '알림뿐인 글은 빈 글로 걸러진다');
});

// ── 열째 판: 둘째 검수(12-04)가 짚은 GA1 ~ GA6(GA4는 위 「캐시로 이어 훑어도 처음부터 훑은 것과 같다」 시험) ─────────────

test('옛 도구가 뽑은 목록은 통째로 받지 않는다: 사람 말 한 줄과 깨진 UTF-8 줄이 든 기록을 여덟째 판이 뽑았을 판 5 목록(도구 지문 없음)은 범위 지문이 맞아도 받지 않아(CLI 끝 코드 2) 진행 기록이 생기지 않고 세션은 막힌 채 남으며, 지금 도구가 뽑은 목록도 도구 지문을 바꾸거나 지우면 받지 않고 그대로면 받는다(둘째 검수 GA1)', (t) => {
  const 임시 = 임시폴더(t, 'list-tool-bound');
  const 뿌리 = path.join(임시, 'projects');
  const 진행경로 = path.join(임시, 'state', '진행.json');
  const 시작 = Date.now() - 3 * 3600000;
  const ts = new Date(시작 + 60000).toISOString();
  // 가: 안내 답 · 멀쩡한 사람 말 · 값 안의 한글 「씀」(3바이트)을 앞 두 바이트만 남기고 자른 사람 줄 · 답(검수의 재현).
  const 원 = Buffer.from(JSON.stringify({
    parentUuid: 'p', isSidechain: false, promptId: 'q', type: 'user', message: { role: 'user', content: '한글이 반쯤 잘린 말씀' }, uuid: 'u9', timestamp: ts, origin: { kind: 'human' }, turnOrigin: 'human',
  }));
  const 글자자리 = 원.indexOf(Buffer.from('씀'));
  const 깨진줄 = Buffer.concat([원.subarray(0, 글자자리 + 2), 원.subarray(글자자리 + 3)]);
  assert.ok(!Buffer.from(깨진줄.toString('utf8')).equals(깨진줄), '시험 줄이 올바른 UTF-8이다');
  const 가id = 'b1b1b101-0000-0000-0000-000000000000';
  const s = 기록짓기(가id, 시작);
  s.글(0, '안내입니다.');
  s.사람(1, '옛 목록 시험의 멀쩡한 말');
  s.글(2, '반영했습니다.');
  const 폴더 = path.join(뿌리, 접두);
  fs.mkdirSync(폴더, { recursive: true });
  const 가경로 = path.join(폴더, `${가id}.jsonl`);
  fs.writeFileSync(가경로, Buffer.concat([Buffer.from(`${s.줄들[0]}\n${s.줄들[1]}\n`), 깨진줄, Buffer.from(`\n${s.줄들[2]}\n`)]));
  const 옵션 = 기본옵션(뿌리, 진행경로, { 일꾼: 0 });
  const 가대기 = () => 회고.대기(옵션).세션.find((x) => x.세션 === 가id);
  // 지금 도구의 대기는 깨진 줄 때문에 그 세션을 막는다.
  assert.deepEqual([가대기().막힘, 가대기().모름까닭, 가대기().사람말수], [true, { 깨짐: 1 }, 1]);

  // 여덟째 판이 냈을 목록: 깨진 줄을 건너뛰고 사람 말 하나를 실은 판 5 목록(도구 지문 없음). 범위 지문은 그 범위의 바이트 그대로라 맞는다.
  const 바이트 = fs.readFileSync(가경로);
  const 옛목록 = path.join(임시, 'old-list', '목록.json');
  fs.mkdirSync(path.dirname(옛목록), { recursive: true });
  fs.writeFileSync(옛목록, JSON.stringify({
    판: 5,
    가르친종류: [],
    세션: [{
      세션: 가id, 기록: 가경로, 시작바이트: 0, 끝바이트: 바이트.length, 범위sha256: crypto.createHash('sha256').update(바이트).digest('hex'), mtimeMs: fs.statSync(가경로).mtimeMs,
    }],
  }));
  // 아홉째 판은 판과 범위 지문이 맞아 깨진 줄까지 읽은 것으로 적었다.
  assert.throws(() => 회고.마침({ ...옵션, 목록: 옛목록, 실행: true }), /받지 않는다/);
  const 돌림 = 가짜환경(뿌리, 진행경로);
  const 옛cli = 돌림('마침', '--목록', 옛목록, '--실행');
  assert.equal(옛cli.status, 2, 옛cli.stderr);
  assert.match(옛cli.stderr, /뽑기를 다시/);
  assert.ok(!fs.existsSync(진행경로), '옛 도구가 뽑은 목록으로 진행 기록을 썼다');
  assert.equal(가대기().막힘, true, '옛 목록을 준 뒤 막힌 세션이 풀렸다');

  // 견줌: 지금 도구가 뽑은 목록. 도구 지문을 다른 64자리 값으로 바꾸거나 지우면 받지 않고, 그대로면 받는다.
  const 나id = 'b1b1b102-0000-0000-0000-000000000000';
  const 나 = 기록짓기(나id, 시작);
  나.글(0, '안내입니다.');
  나.사람(1, '지금 도구가 뽑을 말');
  나.글(2, '반영했습니다.');
  const 나경로 = 나.쓰기(뿌리);
  const 목록 = 회고.뽑기({ ...옵션, 세션들: ['b1b1b102'], 출력: path.join(임시, 'out') }).목록경로;
  const 원목록 = JSON.parse(fs.readFileSync(목록, 'utf8'));
  assert.match(원목록.도구지문, /^[0-9a-f]{64}$/);
  const 바꾼 = path.join(임시, 'out', '지문바꿈.json');
  const 지운 = path.join(임시, 'out', '지문없음.json');
  fs.writeFileSync(바꾼, JSON.stringify({ ...원목록, 도구지문: (원목록.도구지문[0] === '0' ? '1' : '0') + 원목록.도구지문.slice(1) }));
  const 지문없음 = { ...원목록 };
  delete 지문없음.도구지문;
  fs.writeFileSync(지운, JSON.stringify(지문없음));
  for (const p of [바꾼, 지운]) {
    assert.throws(() => 회고.마침({ ...옵션, 목록: p, 실행: true }), /이 목록을 뽑은 뒤 도구\(tools\/회고뽑기\.js\)가 바뀌어 받지 않는다/, path.basename(p));
  }
  const 바꾼cli = 돌림('마침', '--목록', 바꾼, '--실행');
  assert.equal(바꾼cli.status, 2, 바꾼cli.stderr);
  assert.match(바꾼cli.stderr, /받지 않는다/);
  assert.ok(!fs.existsSync(진행경로), '도구 지문이 다른 목록으로 진행 기록을 썼다');
  assert.deepEqual(회고.마침({ ...옵션, 목록, 실행: true }).바꿈.map((x) => x.세션), [나id]);
  assert.deepEqual(Object.keys(JSON.parse(fs.readFileSync(진행경로, 'utf8')).파일), [나경로]);
  assert.equal(JSON.parse(fs.readFileSync(진행경로, 'utf8')).파일[나경로].bytes, fs.statSync(나경로).size);
});

test('비밀만지우기는 열쇠가 나오는 자리를 모두 찾아, 앞 값의 끝을 잘못 읽어 그 안에 삼켜진 다음 열쇠의 값도 가리고(따옴표 뒤 조사와 JSON의 다음 칸은 남는다), 발췌에도 남지 않고 긴 줄에서도 느려지지 않는다(둘째 검수 GA2)', (t) => {
  const f = 회고.비밀만지우기;
  const 역 = '\\';
  const 열쇠 = ['pass', 'word'].join('');
  const 표 = (n) => 비밀표(0x600 + n);
  // 검수의 재현: 첫 값이 역빗금 따옴표로 끝나, 앞 판은 첫 값을 둘째 열쇠의 여는 따옴표까지로 읽고 둘째 값을 남겼다.
  const 셸 = `node tools/설정.js --${열쇠}='${표(1)}${역}'; node tools/설정.js --${열쇠}='${표(2)} ${표(3)} ${표(4)}'`;
  // [차림, 넣을 글, 나올 글]. 값마다 찾을 표를 심는다.
  const 보기 = [
    ['(가) 역빗금 따옴표로 끝난 값 뒤에 삼켜진 둘째 열쇠의 값', 셸, `node tools/설정.js --${열쇠}=[지움]`],
    ['(다) JSON 값 안의 역빗금 따옴표(아홉째 판이 고친 경우)', `{"${열쇠}":"${표(5)}${역}"${표(6)} ${표(7)}"}`, `{"${열쇠}":[지움]}`],
    // 닫는 따옴표가 다음 열쇠의 여는 따옴표로도 읽히면 더 넓게 가린다(의도한 방향이다).
    ['닫는 따옴표가 다음 열쇠의 여는 따옴표로도 읽히는 값', `${열쇠}="${표(8)} token=" ${표(9)} ${표(10)} "d"`, `${열쇠}=[지움]d"`],
    // 닫는 따옴표 바로 뒤에 이어 붙인 따옴표 조각(겹친 따옴표 · 세 겹 따옴표 · 셸의 이어 붙인 조각)은 값으로 잇지 않는다. 그 줄들은
    // 아래 「닫는 따옴표에서 끝낸다」 시험의 한계 표에 있다(셋째 검수 GA2).
    ['따옴표 값 뒤의 조사는 남는다', `비밀번호: "${표(25)}"로 바꿔 줘`, '비밀번호: [지움]로 바꿔 줘'],
    ['JSON 값 뒤의 다음 칸은 남는다', `{"${열쇠}":"${표(26)}","next":"남는 글"}`, `{"${열쇠}":[지움],"next":"남는 글"}`],
  ];
  // 어긋난 차림을 모두 모아 한 번에 알린다.
  const 틀림 = [];
  for (const [차림, 넣을, 나올] of 보기) {
    const 나온 = f(넣을);
    const 남은 = 비밀표꼴.exec(나온);
    if (남은) 틀림.push(`${차림}: 값 ${남은[0]}이 남았다 → ${나온}`);
    else if (나온 !== 나올) 틀림.push(`${차림}: ${나온} (기대 ${나올})`);
    else if (f(나온) !== 나온) 틀림.push(`${차림}: 두 번 넣으면 달라진다`);
  }
  assert.deepEqual(틀림, []);

  // (나) 같은 글이 말씀과 명령에 든 기록을 뽑아도 발췌에 둘째 값이 남지 않는다.
  const 임시 = 임시폴더(t, 'swallowed-key');
  const 뿌리 = path.join(임시, 'projects');
  const 진행경로 = path.join(임시, 'state', '진행.json');
  const s = 기록짓기('b2b2b201-0000-0000-0000-000000000000', Date.now() - 3 * 3600000);
  s.글(0, '안내입니다.');
  s.사람(1, `설정은 이렇게 돌렸어 ${셸}`);
  s.부름(2, 'b1', 'Bash', { command: 셸 });
  s.글(3, '확인했습니다.');
  s.쓰기(뿌리);
  const 뽑음 = 회고.뽑기({ ...기본옵션(뿌리, 진행경로), 세션들: ['b2b2b201'], 출력: path.join(임시, 'out') });
  const 글 = fs.readFileSync(path.join(뽑음.출력, 뽑음.세션[0].발췌[0].이름), 'utf8');
  const m = 비밀표꼴.exec(글);
  assert.ok(!m, m ? `발췌에 값이 남았다: …${글.slice(Math.max(0, m.index - 60), m.index + 20)}…` : '');
  assert.ok(글.includes(`> 설정은 이렇게 돌렸어 node tools/설정.js --${열쇠}=[지움]\n`), '말씀의 값이 [지움] 하나로 바뀌지 않았다');
  assert.match(글, new RegExp(`- Bash node tools/설정\\.js --${열쇠}=\\[지움\\]\\n`));

  // (마) 긴 줄에서도 길이에 비례해 끝난다(지금 있는 가리기 시간 시험과 같은 잣대, 20만 자 안팎에 10초 안).
  // 12-04에 이 PC에서 열째 판으로 잰 값은 글마다 2~121ms였다. 값을 읽은 범위 안의 열쇠를 건너뛰는 줄(열쇠값범위의
  // `if (v < 덩어리끝) continue;`)을 지운 사본은 덩어리 안 열쇠에서 길이의 제곱으로 느려져, 5만 번 줄에 10~24초, 10만 번 줄에 102초였다.
  // 5만 번 줄만으로는 빠른 PC에서 그 사본이 10초 한도 안에 들 수 있어 10만 번 줄을 더 둔다(열째 판은 9ms).
  const 긴줄 = [
    ['덩어리 안에 열쇠가 5만 번 이어진 줄', `${'token='.repeat(50000)}x`, 'token=[지움]'],
    ['덩어리 안에 열쇠가 10만 번 이어진 줄', `${'token='.repeat(100000)}x`, 'token=[지움]'],
    ['여는 작은따옴표 뒤에 열쇠가 5만 번 이어진 줄', "token='".repeat(50000), 'token=[지움]'],
    ['큰따옴표 값과 작은따옴표 값이 엇갈려 이어진 줄', 'token="a token=\'b '.repeat(25000), 'token=[지움] '],
    ['역빗금 따옴표로 끝나는 값이 5만 번 이어진 줄', "token='a\\' ".repeat(50000), 'token=[지움] '],
    ['열쇠 없이 따옴표와 역빗금만 20만 자인 줄', '"\'\\'.repeat(70000).slice(0, 200000), null],
    // 작은따옴표가 줄줄이 붙은 줄: 값은 첫 따옴표 쌍(빈 값)에서 끝나고 그 뒤의 따옴표는 값으로 잇지 않아 그대로 남는다.
    ['세 겹 작은따옴표 값이 20만 번 이어진 줄', "token=''' ".repeat(200000), "token=[지움]' ".repeat(200000)],
    ['세 겹과 두 겹 작은따옴표 값이 엇갈려 10만 번 이어진 줄', "token=''' token='' ".repeat(100000), "token=[지움]' token=[지움] ".repeat(100000)],
    ['열쇠 뒤에 작은따옴표만 20만 개인 줄', `token=${"'".repeat(200000)}`, `token=[지움]${"'".repeat(199998)}`],
    ['큰따옴표 안에 작은따옴표 값이 20만 번 이어진 줄', `a="${"token='x ".repeat(200000)}"`, 'a="token=[지움] "'],
  ];
  for (const [차림, 넣을, 나올] of 긴줄) {
    const 처음 = process.hrtime.bigint();
    const 나온 = f(넣을);
    const ms = Number(process.hrtime.bigint() - 처음) / 1e6;
    assert.ok(ms < 10000, `${차림}: ${Math.round(ms)}ms`);
    // 글이 수십만 자라 실패 글에 통째로 찍히지 않게 길이만 알린다.
    const 기대 = 나올 === null ? 넣을 : 나올;
    assert.ok(나온 === 기대, `${차림}: 나온 글이 기대와 다르다(나온 길이 ${나온.length} / 기대 길이 ${기대.length}, 앞 40자 ${JSON.stringify(나온.slice(0, 40))})`);
  }
});

// N2 (라)의 옛 규칙 둘. git에서 그대로 옮겼다(tools/회고뽑기.js 여덟째 판 1eae3679b5 1369~1401행, 아홉째 판 52a806ab25 1577~1619행의
// 가리는식 첫 규칙과 그것이 쓰는 상수). 이름 앞에만 옛 · 여덟째 · 아홉째를 붙였다.
const 옛줄끝글자 = String.fromCharCode(0x2028, 0x2029);
const 옛줄바꿈묶음 = `\\r\\n${옛줄끝글자}`;
const 옛가로빈칸 = `[^\\S${옛줄바꿈묶음}]`;
const 여덟째열쇠값 = `"[^"${옛줄바꿈묶음}]*"|'[^'${옛줄바꿈묶음}]*'|(?:\\[[^\\[\\]\\s,;)}]*\\]?|[^\\s,;)}\\[\\]])+`;
const 아홉째따옴표값 = (q) => `${q}(?:[^${q}\\\\${옛줄바꿈묶음}]|\\\\[^${옛줄바꿈묶음}])*${q}|${q}[^${q}${옛줄바꿈묶음}]*${q}`;
const 아홉째열쇠값 = `${아홉째따옴표값('"')}|${아홉째따옴표값("'")}|(?:\\[[^\\[\\]\\s,;)}]*\\]?|[^\\s,;)}\\[\\]])+`;
const 옛열쇠값규칙 = (열쇠값) => [new RegExp(`((?:(?:(?<![A-Za-z_가-힣])[A-Za-z_]*|(?<=[가-힣])[A-Za-z]*_[A-Za-z_]*)(?:api[_-]?key|access[_-]?token|refresh[_-]?token|client[_-]?secret|secret|password|passwd|token)|(?<![A-Za-z가-힣])(?:pwd|비밀번호|비번|암호|토큰|api키))["']?${옛가로빈칸}*[:=]${옛가로빈칸}*)(?!\\[지움\\])(?:${열쇠값})`, 'gi'), '$1[지움]'];

test('성질 시험: 열쇠 낱말 · 구분 · 따옴표(겹친 것 포함) · 역빗금 · 빈칸 · 끊는 글자 · 아무 낱말을 고정 씨앗 난수로 섞은 글 3,000개에서, 여덟째 판과 아홉째 판의 열쇠 값 규칙이 가리던 자리가 모두 열쇠값범위를 합친 범위 안에 들고, 비밀만지우기를 두 번 한 것이 한 번 한 것과 같다(둘째 검수 GA2)', () => {
  const 규칙들 = [['여덟째', 옛열쇠값규칙(여덟째열쇠값)], ['아홉째', 옛열쇠값규칙(아홉째열쇠값)]];
  // 옛 규칙이 가리던 자리: 맞은 것마다 [열쇠와 구분 뒤, 값 끝).
  const 옛지운자리 = ([식], s) => [...s.matchAll(new RegExp(식.source, 식.flags))].map((m) => [m.index + m[1].length, m.index + m[0].length]);
  const 범위합치기 = (범위) => {
    const 나온 = [];
    for (const [a, b] of [...범위].sort((x, y) => x[0] - y[0])) {
      const 끝 = 나온[나온.length - 1];
      if (끝 && a <= 끝[1]) { if (b > 끝[1]) 끝[1] = b; } else 나온.push([a, b]);
    }
    return 나온;
  };
  const 범위안 = (합친, [a, b]) => 합친.some(([x, y]) => x <= a && b <= y);
  // 멱등 시험과 같은 생성기(고정 씨앗).
  let 씨 = 20261204;
  const 난수 = () => { 씨 = (Math.imul(씨, 1103515245) + 12345) >>> 0; return 씨 / 4294967296; };
  const 고름 = (a) => a[Math.floor(난수() * a.length)];
  const 수 = (a, b) => a + Math.floor(난수() * (b - a + 1));
  const 열쇠 = [['pass', 'word'].join(''), 'token', 'api_key', 'secret', 'pwd', '비밀번호', '토큰', 'MY_API_KEY', 'x_token', 'passwd', 'client_secret', '암호'];
  const 조각 = [
    () => 고름(열쇠), () => 고름(열쇠), () => '=', () => ': ', () => '"', () => "'", () => '\\', () => ' ',
    () => 고름(["''", '""', "'''", '"""']),
    () => `${고름(열쇠)}${고름(['=', ': ', '="', "='", ': "', " = '"])}`,
    () => 고름(["\\'", '\\"']),
    () => 고름([',', ';', ')', '}', '[', ']']),
    () => 고름(['demo', 'alpha', 'abc', '값', 'tool', '--', 'x1', '[지움]', '\n']),
  ];
  let 맞은글 = 0;
  let 갈린글 = 0;
  const 깨짐 = [];
  for (let i = 0; i < 3000; i += 1) {
    let s = '';
    for (let k = 수(1, 16); k > 0; k -= 1) s += 고름(조각)();
    const 옛 = 규칙들.map(([, 규칙]) => 옛지운자리(규칙, s));
    // 자리를 옳게 얻었는지: 그 자리를 [지움]으로 바꾼 글이 옛 규칙으로 바꾼 글과 같다.
    for (let j = 0; j < 2; j += 1) {
      let 바꾼 = '';
      let 앞 = 0;
      for (const [a, b] of 옛[j]) { 바꾼 += `${s.slice(앞, a)}[지움]`; 앞 = b; }
      바꾼 += s.slice(앞);
      assert.equal(바꾼, s.replace(규칙들[j][1][0], 규칙들[j][1][1]), `${규칙들[j][0]} 판의 자리를 옳게 얻지 못했다: ${JSON.stringify(s)}`);
    }
    if (옛[0].length || 옛[1].length) 맞은글 += 1;
    // 여덟째 판이 가리던 자리를 아홉째 판이 놓친 글(검수가 짚은 꼴).
    if (옛[0].some((x) => !범위안(범위합치기(옛[1]), x))) 갈린글 += 1;
    const 지금 = 범위합치기(회고.열쇠값범위(s));
    for (let j = 0; j < 2; j += 1) {
      for (const x of 옛[j]) if (!범위안(지금, x)) 깨짐.push({ 판: 규칙들[j][0], 글: s, 옛: 옛[j], 지금 });
    }
    const 한 = 회고.비밀만지우기(s);
    assert.equal(회고.비밀만지우기(한), 한, `두 번 넣으면 달라진다: ${JSON.stringify(s)}`);
  }
  assert.equal(깨짐.length, 0, `옛 판이 가리던 자리를 지금 판이 놓친 글 ${깨짐.length}개: ${JSON.stringify(깨짐.slice(0, 5))}`);
  assert.ok(맞은글 > 1000, `옛 규칙이 맞은 글이 ${맞은글}개뿐이다`);
  assert.ok(갈린글 > 0, '여덟째 판이 가리던 자리를 아홉째 판이 놓친 글(검수의 꼴)이 하나도 지어지지 않았다');
});

test('마침 --실행은 진행 기록을 쓴 뒤 기록마다 크기와 고친 시각을 한 번 더 보아, 마지막 확인이 앞 기록을 보고 뒤 기록을 보는 사이 앞 기록이 같은 길이의 다른 글로 바뀌었으면 그 기록의 줄만 이 마침 전 값으로 되돌리고(없던 줄은 지우고, 앞선 마침이 적은 줄은 그 값 그대로) 건너뜀으로 알리며, 대조 뒤에 바뀐 기록은 쓰기 전에 걸러진다(둘째 검수 GA5)', (t) => {
  const 임시 = 임시폴더(t, 'after-write');
  const 시작 = Date.now() - 3 * 3600000;
  const 쓴뒤까닭 = '적은 뒤 다시 보니 기록이 바뀌어 적은 것을 되돌림(다음 대기가 다시 본다)';
  const 대조뒤까닭 = '지문을 대조한 뒤 적기 전에 기록이 바뀜(다음 대기가 다시 본다)';
  // 기록의 마지막 사람 말(「 말 」이 든 말)을 같은 길이의 다른 글로 덮고 고친 시각을 2초 뒤로 민다.
  const 덮기 = (p) => {
    const st = fs.statSync(p);
    const 원 = fs.readFileSync(p, 'utf8');
    const i = 원.lastIndexOf(' 말 ');
    assert.ok(i > 0);
    const 새 = `${원.slice(0, i)} 글 ${원.slice(i + 3)}`;
    assert.equal(Buffer.byteLength(새), Buffer.byteLength(원));
    fs.writeFileSync(p, 새);
    fs.utimesSync(p, st.atime, new Date(st.mtimeMs + 2000));
  };
  // 차림마다 새 기록 뿌리와 진행 기록에 사람 말 하나씩인 기록 둘(c3c3c3<차림>1, c3c3c3<차림>2)을 짓는다.
  const 차림 = (이름) => {
    const 뿌리 = path.join(임시, `projects-${이름}`);
    const 진행경로 = path.join(임시, `state-${이름}`, '진행.json');
    const 경로 = {};
    for (const k of ['1', '2']) {
      const s = 기록짓기(`c3c3c3${이름}${k}-0000-0000-0000-000000000000`, 시작);
      s.글(0, '안내입니다.');
      s.사람(1, `${k}번 기록의 말 첫째`);
      s.글(2, '반영했습니다.');
      경로[k] = s.쓰기(뿌리);
    }
    const 옵션 = 기본옵션(뿌리, 진행경로, { 일꾼: 0 });
    const 뽑기 = (출력) => {
      const 목록 = 회고.뽑기({ ...옵션, 세션들: [`c3c3c3${이름}1`, `c3c3c3${이름}2`], 출력: path.join(임시, 출력) }).목록경로;
      // 목록 순서로 먼저 볼 기록과 나중에 볼 기록을 정한다.
      const 기록들 = JSON.parse(fs.readFileSync(목록, 'utf8')).세션.map((x) => x.기록);
      assert.deepEqual([...기록들].sort(), [경로['1'], 경로['2']].sort());
      return { 목록, 먼저: 기록들[0], 나중: 기록들[1] };
    };
    return { 진행경로, 경로, 옵션, 뽑기, 진행: () => JSON.parse(fs.readFileSync(진행경로, 'utf8')).파일 };
  };
  // 다시 보기 갈고리: 쓰기 전 다시 보기가 나중 기록을 본 직후에 먼저 본 기록을 덮는다(한 번만). 받은 것을 본에 모은다.
  const 덮는갈고리 = (먼저, 나중) => {
    const 상태 = { 본: [], 덮음: false };
    상태.갈고리 = ({ 기록, 때 }) => {
      상태.본.push([때, 기록]);
      if (때 === '쓰기전' && 기록 === 나중 && !상태.덮음) { 상태.덮음 = true; 덮기(먼저); }
    };
    return 상태;
  };

  // (가) 진행 줄이 없던 두 기록(검수의 재현). 앞 판은 덮인 기록의 옛 끝 바이트를 진행 기록에 남겼다.
  const 가 = 차림('a');
  const 가뽑음 = 가.뽑기('out-a');
  const 가갈고리 = 덮는갈고리(가뽑음.먼저, 가뽑음.나중);
  const r = 회고.마침({ ...가.옵션, 목록: 가뽑음.목록, 실행: true, 다시본뒤흉내: 가갈고리.갈고리 });
  assert.ok(가갈고리.덮음, '갈고리가 덮지 않았다');
  const 가진행 = 가.진행();
  assert.ok(!Object.hasOwn(가진행, 가뽑음.먼저), `덮인 기록의 읽은 자리를 진행 기록에 남겼다: ${JSON.stringify(가진행[가뽑음.먼저])}`);
  assert.equal(가진행[가뽑음.나중].bytes, fs.statSync(가뽑음.나중).size);
  assert.deepEqual(r.바꿈.map((x) => x.기록), [가뽑음.나중]);
  assert.deepEqual(r.건너뜀.map((x) => [x.기록, x.까닭]), [[가뽑음.먼저, 쓴뒤까닭]]);
  assert.deepEqual(가갈고리.본, [['쓰기전', 가뽑음.먼저], ['쓰기전', 가뽑음.나중], ['쓴뒤', 가뽑음.먼저], ['쓴뒤', 가뽑음.나중]], '다시 보기 갈고리가 쓰기 전과 쓴 뒤에 항목마다 불리지 않았다');
  assert.ok(!fs.existsSync(`${가.진행경로}.lock`), '잠금을 풀지 않았다');
  // 덮인 기록의 말은 대기에 남는다(다음 회차가 다시 뽑는다).
  assert.deepEqual(회고.대기(가.옵션).세션.map((x) => [x.기록, x.사람말수]), [[가뽑음.먼저, 1]]);

  // (나) 앞선 마침이 적은 줄이 있던 기록: 둘을 뽑아 10분 전 시각으로 마친 뒤 말을 한 줄씩 덧붙여 다시 뽑고 같은 갈고리로 마친다.
  // 덮인 기록의 진행 줄은 앞선 마침이 적은 값(bytes · mtimeMs · 마침시각)과 똑같이 돌아온다.
  const 나 = 차림('b');
  회고.마침({ ...나.옵션, 목록: 나.뽑기('out-b0').목록, 실행: true, 현재ms: Date.now() - 600000 });
  const 앞줄 = 나.진행();
  for (const k of ['1', '2']) {
    const 덧 = 기록짓기(`c3c3c3b${k}-0000-0000-0000-000000000000`, 시작 + 600000);
    덧.사람(0, `${k}번 기록에 덧붙은 말 둘째`);
    fs.appendFileSync(나.경로[k], 덧.글모음());
  }
  const 나뽑음 = 나.뽑기('out-b');
  const 나갈고리 = 덮는갈고리(나뽑음.먼저, 나뽑음.나중);
  const 나r = 회고.마침({ ...나.옵션, 목록: 나뽑음.목록, 실행: true, 다시본뒤흉내: 나갈고리.갈고리 });
  assert.ok(나갈고리.덮음, '갈고리가 덮지 않았다');
  const 나진행 = 나.진행();
  assert.deepEqual(나진행[나뽑음.먼저], 앞줄[나뽑음.먼저], '덮인 기록의 진행 줄이 앞선 마침이 적은 값으로 돌아오지 않았다');
  assert.equal(나진행[나뽑음.나중].bytes, fs.statSync(나뽑음.나중).size);
  assert.notEqual(나진행[나뽑음.나중].마침시각, 앞줄[나뽑음.나중].마침시각);
  assert.deepEqual(나r.건너뜀.map((x) => [x.기록, x.까닭]), [[나뽑음.먼저, 쓴뒤까닭]]);

  // (다) 대조 뒤 갈고리가 나중 기록 차례에 먼저 기록을 덮으면 쓰기 전 다시 보기가 걸러, 먼저 기록은 적지 않고 나중 기록만 적는다.
  const 다 = 차림('c');
  const 다뽑음 = 다.뽑기('out-c');
  const 다r = 회고.마침({ ...다.옵션, 목록: 다뽑음.목록, 실행: true, 대조뒤흉내: ({ 기록 }) => { if (기록 === 다뽑음.나중) 덮기(다뽑음.먼저); } });
  assert.deepEqual(다r.바꿈.map((x) => x.기록), [다뽑음.나중]);
  assert.deepEqual(다r.건너뜀.map((x) => [x.기록, x.까닭]), [[다뽑음.먼저, 대조뒤까닭]]);
  assert.deepEqual(Object.keys(다.진행()), [다뽑음.나중]);
});

test('마침 --실행은 도는 사이 알던줄 파일에서 가르친 종류가 빠지면 아무것도 적지 않는다: 대조 뒤 갈고리가 지우면 쓰기 전에 던지고, 쓰기 전 다시 보기를 지난 뒤 지우면 쓴 뒤 다시 보기가 이 마침이 적은 줄을 모두 되돌려 던지며(앞서 있던 다른 기록의 줄은 그대로라 진행 기록이 마침 전과 같다), --무인도 같다(둘째 검수 GA6)', (t) => {
  const 임시 = 임시폴더(t, 'teach-midway');
  const 뿌리 = path.join(임시, 'projects');
  const 진행경로 = path.join(임시, 'state', '진행.json');
  const 시작 = Date.now() - 3 * 3600000;
  const ts = new Date(시작 + 60000).toISOString();
  const 파일 = path.join(임시, 'known', '알던줄.jsonl');
  const 되돌리기 = () => 알던줄쓰기(파일, [가르침줄('type', 'voice-memo')]);
  const 지우기 = () => fs.writeFileSync(파일, '');
  const 가르친줄 = `{"type":"voice-memo","sessionId":"s","timestamp":"${ts}"}`;
  const 말줄 = (말) => JSON.stringify({ parentUuid: 'p', isSidechain: false, type: 'user', message: { role: 'user', content: 말 }, uuid: 'u9', timestamp: ts, origin: { kind: 'human' }, turnOrigin: 'human' });
  // 가 · 나: 가르친 종류의 줄과 사람 말. 다: 사람 말만 있고 이 시험의 마침 전에 끝까지 적어 둔 기록(진행 줄이 앞서 있다).
  const 경로 = {
    가: 줄든세션(뿌리, 'c4c4c401-0000-0000-0000-000000000000', 시작, [가르친줄, 말줄('가르침 중간 시험 가의 말')]),
    나: 줄든세션(뿌리, 'c4c4c402-0000-0000-0000-000000000000', 시작, [가르친줄, 말줄('가르침 중간 시험 나의 말')]),
    다: 줄든세션(뿌리, 'c4c4c403-0000-0000-0000-000000000000', 시작, [말줄('가르침 중간 시험 다의 말')]),
  };
  const 옵션 = { ...기본옵션(뿌리, 진행경로, { 일꾼: 0 }), 알던줄: 파일 };
  const 오류꼴 = /마침이 도는 사이 가르친 종류 1개가 알던줄 파일에서 빠져 아무것도 적지 않았다/;
  되돌리기();
  회고.마침({ ...옵션, 목록: 회고.뽑기({ ...옵션, 세션들: ['c4c4c403'], 출력: path.join(임시, 'out0') }).목록경로, 실행: true });
  const 앞진행 = fs.readFileSync(진행경로, 'utf8');
  assert.deepEqual(Object.keys(JSON.parse(앞진행).파일), [경로.다]);
  const 목록 = 회고.뽑기({ ...옵션, 세션들: ['c4c4c401', 'c4c4c402'], 출력: path.join(임시, 'out') }).목록경로;
  assert.deepEqual(JSON.parse(fs.readFileSync(목록, 'utf8')).가르친종류, [{ 칸: 'type', 이름: 'voice-memo' }]);

  // (가) 잠금 안의 첫 확인 뒤 지문을 대조하는 사이(대조 뒤 갈고리, 첫 항목 차례) 가르친 줄을 지운다(검수의 재현).
  // 쓰기 전 다시 보기가 던지고, 진행 기록은 한 글자도 바뀌지 않는다.
  let 불림 = 0;
  assert.throws(() => 회고.마침({ ...옵션, 목록, 실행: true, 대조뒤흉내: () => { 불림 += 1; if (불림 === 1) 지우기(); } }), 오류꼴);
  assert.ok(불림 >= 1, '대조 뒤 갈고리가 불리지 않았다');
  assert.equal(fs.readFileSync(진행경로, 'utf8'), 앞진행, '던진 마침이 진행 기록을 바꿨다');
  assert.ok(!fs.existsSync(`${진행경로}.lock`), '잠금을 풀지 않았다');

  // (나) 쓰기 전 다시 보기가 첫 기록을 본 직후에 지운다(가르친 종류는 이미 본 뒤라 두 기록이 적힌다).
  // 쓴 뒤 다시 보기가 둘 다 되돌리고 던져, 진행 기록이 마침 전과 같다(다의 줄은 그대로다).
  되돌리기();
  const 때들 = [];
  assert.throws(() => 회고.마침({ ...옵션, 목록, 실행: true, 다시본뒤흉내: ({ 때 }) => { 때들.push(때); if (때들.length === 1) 지우기(); } }), 오류꼴);
  assert.deepEqual(때들, ['쓰기전', '쓰기전'], '쓰기 전 다시 보기를 두 기록 모두 지나지 않았다');
  assert.equal(fs.readFileSync(진행경로, 'utf8'), 앞진행, '이 마침이 적은 줄을 되돌리지 않았다');
  assert.ok(!fs.existsSync(`${진행경로}.lock`), '잠금을 풀지 않았다');

  // 견줌: 가르친 줄을 되돌리면 같은 목록으로 둘 다 적는다.
  되돌리기();
  assert.deepEqual(회고.마침({ ...옵션, 목록, 실행: true }).바꿈.map((x) => x.세션.slice(0, 8)).sort(), ['c4c4c401', 'c4c4c402']);
  const 뒤진행 = JSON.parse(fs.readFileSync(진행경로, 'utf8')).파일;
  for (const k of ['가', '나', '다']) assert.equal(뒤진행[경로[k]].bytes, fs.statSync(경로[k]).size, k);

  // (다) --무인: 가르친 종류의 줄만 있는 세션(가르친 목록으로는 무인). 대조 뒤 갈고리가 지우면 던지고 진행 기록이 생기지 않는다.
  const 무뿌리 = path.join(임시, 'projects-unattended');
  const 무진행 = path.join(임시, 'state-unattended', '진행.json');
  const 무경로 = 줄든세션(무뿌리, 'c4c4c404-0000-0000-0000-000000000000', 시작, [가르친줄]);
  const 무옵션 = { ...기본옵션(무뿌리, 무진행, { 일꾼: 0 }), 알던줄: 파일 };
  되돌리기();
  assert.deepEqual(회고.마침({ ...무옵션, 무인: true }).바꿈.map((x) => x.기록), [무경로]);
  assert.throws(() => 회고.마침({ ...무옵션, 무인: true, 실행: true, 대조뒤흉내: 지우기 }), 오류꼴);
  assert.ok(!fs.existsSync(무진행), '던진 마침이 진행 기록을 썼다');
  assert.ok(!fs.existsSync(`${무진행}.lock`), '잠금을 풀지 않았다');
  되돌리기();
  assert.deepEqual(회고.마침({ ...무옵션, 무인: true, 실행: true }).바꿈.map((x) => x.기록), [무경로]);
});

test('대기 --json의 모르는종류는 막고 있는 줄을 하나도 빼지 않고 자리를 낸다: 같은 새 종류의 최근 줄 둘에 표식 없는 80자 메모와 300자 안내가 차례로 있으면 한 항목에 줄 2와 두 줄의 자리가 나오고 글은 싣지 않으며, 같은 줄이 다른 기록에도 있으면 묶음이 둘이고 세션이 2이며, CLI 출력도 같다(둘째 검수 GA3)', (t) => {
  const 임시 = 임시폴더(t, 'unknown-all-lines');
  const 뿌리 = path.join(임시, 'projects');
  const 진행경로 = path.join(임시, 'state', '진행.json');
  const 폴더 = 기록폴더;
  const 시작 = Date.now() - 3 * 3600000;
  const ts = (분) => new Date(시작 + 분 * 60000).toISOString();
  // 지어낸 글(80자 메모, 300자 안내). 앞 판의 긴글은 둘 가운데 긴 안내만 가리켰다.
  const 메모 = 지어냄('지어낸곁메모조각 표식 없이 남긴 짧은 메모', 80);
  const 안내 = 지어냄('지어낸앱안내조각 앱이 붙인 긴 안내 글', 300);
  assert.deepEqual([메모.length, 안내.length], [80, 300]);
  const 메모줄 = JSON.stringify({ type: 'side-note', uuid: 'n-000001', timestamp: ts(1), text: 메모 });
  const 안내줄 = JSON.stringify({ type: 'side-note', uuid: 'n-000002', timestamp: ts(2), content: 안내 });
  const 가경로 = 줄든세션(뿌리, 'c5c5c501-0000-0000-0000-000000000000', 시작, [메모줄, 안내줄], 폴더);
  // CLI 대기처럼 근거다시훑기를 준다(둘째 대기는 첫 대기가 캐시에 남긴 가의 셈을 쓰지 않고 다시 훑어 자리를 낸다).
  const 옵션 = { ...기본옵션(뿌리, 진행경로, { 일꾼: 0, 근거다시훑기: true }), 폴더규칙: { 접두: [폴더], 꼴: [] } };
  const 자리 = (경로, 줄) => fs.readFileSync(경로).indexOf(Buffer.from(`${줄}\n`));
  const 조각들 = ['지어낸곁메모조각', '지어낸앱안내조각', '짧은 메모', '긴 안내'];
  const r = 회고.대기(옵션);
  assert.deepEqual(r.모르는종류, [{ 까닭: '종류', 이름: 'side-note', 줄: 2, 세션: 1, 자리: [{ 기록: 가경로, 바이트: [자리(가경로, 메모줄), 자리(가경로, 안내줄)] }] }]);
  for (const 칸 of ['긴글', '꼴', '첫자리', '꼴없는세션']) assert.ok(!Object.hasOwn(r.모르는종류[0], 칸), `모르는종류에 ${칸} 칸이 있다`);
  const 돌려줌 = JSON.stringify(r);
  for (const 조각 of 조각들) assert.ok(!돌려줌.includes(조각), `대기의 돌려줌에 기록의 글(${조각})이 실렸다`);

  // 같은 종류의 줄이 다른 기록에도 있으면 기록마다 한 묶음(기록은 경로 차례)이고 세션이 2다.
  const 나경로 = 줄든세션(뿌리, 'c5c5c502-0000-0000-0000-000000000000', 시작, [메모줄], 폴더);
  const 둘 = 회고.대기(옵션).모르는종류;
  assert.deepEqual(둘, [{
    까닭: '종류',
    이름: 'side-note',
    줄: 3,
    세션: 2,
    자리: [{ 기록: 가경로, 바이트: [자리(가경로, 메모줄), 자리(가경로, 안내줄)] }, { 기록: 나경로, 바이트: [자리(나경로, 메모줄)] }],
  }]);
  // CLI 대기 --json도 같은 꼴이고 글을 싣지 않는다.
  const cli = 가짜환경(뿌리, 진행경로)('대기', '--조용', '0', '--json');
  assert.equal(cli.status, 0, cli.stderr);
  assert.deepEqual(JSON.parse(cli.stdout).모르는종류, 둘);
  for (const 조각 of 조각들) assert.ok(!cli.stdout.includes(조각), `--json에 기록의 글(${조각})이 실렸다`);
});

// ── 열째 판 덧붙임: 도는 사이 도구 파일이 바뀐 경우(둘째 검수 GA1에 이어, 도구 지문을 뜰 때 읽는다) ─────────────

// 도구 사본이 읽는 원본. 실제 도구 파일은 시험에서 고치지 않고, 임시 폴더의 사본만 바꾼다.
const 사본원본 = 도구;

/**
 * 도구 사본을 폴더에 이름으로 쓴다(사본마다 이름을 달리해 require 캐시가 겹치지 않게). 공용 작업본 참조를 절대 경로로 바꾸고 실행할 판독 모듈을 사본 곁에 둔다(도구의 require 글이 바뀌면 이 시험이 조용히 지나가지 않게).
 * 사본은 「저장소」를 제 폴더의 위로 셈해 그 안에 발췌를 쓰지 않으므로, 폴더는 <임시>/사본/tools처럼 출력 폴더와 갈래가 다른 곳에 둔다.
 */
function 도구사본(폴더, 이름) {
  let 글 = fs.readFileSync(사본원본, 'utf8');
  const 바꿀 = [
    ["require('./lib/공용작업본.js')", path.join(저장소, 'tools', 'lib', '공용작업본.js')],
  ];
  for (const [앞, 절대] of 바꿀) {
    const 뒤 = `require(${JSON.stringify(절대)})`;
    assert.equal(글.split(앞).length - 1, 1, `도구 사본: 「${앞}」 자리가 한 곳이 아니다`);
    글 = 글.replace(앞, () => 뒤);
    assert.ok(!글.includes(앞) && 글.includes(뒤), `도구 사본: 「${앞}」 자리를 바꾸지 못했다`);
  }
  fs.mkdirSync(path.join(폴더, 'lib'), { recursive: true });
  for (const 이름 of ['공용작업본', '세션기록', '회고어댑터']) {
    fs.copyFileSync(path.join(저장소, 'tools', 'lib', 이름 + '.js'), path.join(폴더, 'lib', 이름 + '.js'));
  }
  const p = path.join(폴더, 이름);
  fs.writeFileSync(p, 글);
  return p;
}
/** 도구와 두 판독 모듈의 LF 원문을 NUL로 구분해 계산한다. */
function 파일지문(p, 글 = fs.readFileSync(p, 'utf8')) {
  const 본문들 = [글, ...['세션기록', '회고어댑터'].map((이름) => fs.readFileSync(path.join(path.dirname(p), 'lib', 이름 + '.js'), 'utf8'))];
  return crypto.createHash('sha256').update(본문들.map((x) => x.replace(/\r\n/g, '\n')).join('\0')).digest('hex');
}
/** 사본을 「바꾼다」: 끝에 주석 한 줄을 덧붙인다. 동작은 같고 지문만 달라진다. */
const 사본바꾸기 = (p) => fs.appendFileSync(p, '\r\n// 바뀜\r\n');

test('도구 지문은 도구가 뜰 때 읽는다: 뜬 뒤 도구 파일이 바뀌면 뽑기가 쓰는 목록에는 뜰 때의 지문이 적혀, 바뀐 도구 파일로 돌린 마침 --실행은 그 목록을 받지 않고(끝 코드 2, 진행 기록 없음), 바뀌지 않은 도구는 제 목록을 받는다(둘째 검수 GA1에 이어)', (t) => {
  const 임시 = 임시폴더(t, 'tool-print-at-load');
  const 뿌리 = path.join(임시, 'projects');
  const 가 = 기록짓기('d7d7d701-0000-0000-0000-000000000000', Date.now() - 3 * 3600000);
  가.글(0, '안내입니다.');
  가.사람(1, '도구 지문 시험의 말');
  가.글(2, '반영했습니다.');
  const 가경로 = 가.쓰기(뿌리);
  // 사본을 자식 프로세스로 돌린다(환경 변수는 가짜환경과 같다. SYNK_RETRO_KNOWN은 이 파일 맨 위에서 덮은 값을 물려받는다).
  const 사본돌림 = (사본, 진행경로) => (...인자) => spawnSync(process.execPath, [사본, ...인자], { encoding: 'utf8', env: { ...process.env, SYNK_RETRO_PROJECTS: 뿌리, SYNK_RETRO_STATE: 진행경로 } });

  // 사본 A: 뜬(require한) 뒤 파일 끝에 주석 한 줄을 덧붙이고, 메모리의 A로 뽑는다.
  const 사본A = 도구사본(path.join(임시, '사본', 'tools'), '회고뽑기-A.js');
  const A = require(사본A);
  const 뜰때지문 = 파일지문(사본A);
  사본바꾸기(사본A);
  const 바뀐지문 = 파일지문(사본A);
  assert.notEqual(바뀐지문, 뜰때지문);
  const 진행A = path.join(임시, 'state-a', '진행.json');
  const 목록A = A.뽑기({ ...기본옵션(뿌리, 진행A), 세션들: ['d7d7d701'], 출력: path.join(임시, 'out-a') }).목록경로;
  const 적힌 = JSON.parse(fs.readFileSync(목록A, 'utf8')).도구지문;
  // 바뀐 사본 A 파일을 자식 프로세스로 돌려 그 목록으로 마친다.
  const 바뀐cli = 사본돌림(사본A, 진행A)('마침', '--목록', 목록A, '--실행');
  // 앞 판은 지문을 처음 쓸 때(뽑기가 목록을 쓸 때) 읽어, 옛 코드로 가른 목록에 바뀐 도구의 지문이 적혔고 바뀐 도구의 마침이 그 목록을 받았다.
  assert.deepEqual(
    { 목록지문: 적힌 === 뜰때지문 ? '뜰 때' : 적힌 === 바뀐지문 ? '바뀐 뒤' : 적힌, 끝코드: 바뀐cli.status, 진행기록: fs.existsSync(진행A) },
    { 목록지문: '뜰 때', 끝코드: 2, 진행기록: false },
  );
  assert.match(바뀐cli.stderr, /받지 않는다/);
  assert.match(바뀐cli.stderr, /뽑기를 다시/);

  // 견줌: 바꾸지 않은 사본 B가 같은 재료로 뽑은 목록은 사본 B 파일로 돌린 마침 --실행이 받는다.
  const 사본B = 도구사본(path.join(임시, '사본', 'tools'), '회고뽑기-B.js');
  const B = require(사본B);
  const 진행B = path.join(임시, 'state-b', '진행.json');
  const 목록B = B.뽑기({ ...기본옵션(뿌리, 진행B), 세션들: ['d7d7d701'], 출력: path.join(임시, 'out-b') }).목록경로;
  assert.equal(JSON.parse(fs.readFileSync(목록B, 'utf8')).도구지문, 파일지문(사본B));
  const 그대로cli = 사본돌림(사본B, 진행B)('마침', '--목록', 목록B, '--실행');
  assert.equal(그대로cli.status, 0, 그대로cli.stderr);
  assert.equal(JSON.parse(fs.readFileSync(진행B, 'utf8')).파일[가경로].bytes, fs.statSync(가경로).size);
});

test('대기가 도는 사이 도구 파일이 바뀌면 일꾼 스레드는 훑지 않고 주 스레드가 직접 훑는다: 바뀐 뒤 같은 옵션(일꾼 2, 문턱 0, 캐시 안 씀)으로 다시 돌리면 일꾼결과 0, 직접이 기록 수, 못읽음 0이고 세션과 합계는 바뀌기 전과 같다(둘째 검수 GA1에 이어)', (t) => {
  const 임시 = 임시폴더(t, 'tool-changed-worker');
  const 뿌리 = path.join(임시, 'projects');
  const 진행경로 = path.join(임시, 'state', '진행.json');
  const 시작 = Date.now() - 3 * 3600000;
  // 안 읽은 기록 셋: 사람 말이 든 기록 둘과 사람 말 없는 기록 하나.
  for (const k of ['1', '2']) {
    const s = 기록짓기(`d7d7d71${k}-0000-0000-0000-000000000000`, 시작);
    s.글(0, '안내입니다.');
    s.사람(1, `일꾼 시험 ${k}번 기록의 말`);
    s.글(2, '반영했습니다.');
    s.쓰기(뿌리);
  }
  const 무 = 기록짓기('d7d7d713-0000-0000-0000-000000000000', 시작);
  무.사람(0, '<task-notification>끝</task-notification>', { 종류: 'task-notification' });
  무.글(1, '무인 기록의 답');
  무.쓰기(뿌리);
  const 사본C = 도구사본(path.join(임시, '사본', 'tools'), '회고뽑기-C.js');
  const C = require(사본C);
  const 옵션 = { ...기본옵션(뿌리, 진행경로), 일꾼: 2, 일꾼문턱: 0, 캐시쓰기: false };
  const 셈 = (r) => [r.훑기.일꾼, r.훑기.일꾼결과, r.훑기.직접, r.훑기.못읽음];
  const 앞답 = C.대기(옵션);
  assert.deepEqual(셈(앞답), [2, 3, 0, 0], '바뀌기 전에 일꾼 스레드로 훑지 않았다');
  assert.deepEqual(앞답.세션.map((x) => [x.세션.slice(0, 8), x.사람말수, x.무인]).sort(), [['d7d7d711', 1, false], ['d7d7d712', 1, false], ['d7d7d713', 0, true]]);
  assert.ok(!fs.existsSync(C.캐시경로(진행경로)), '캐시를 써서 다음 대기가 처음부터 훑지 않게 된다');
  // 사본 C 파일을 바꾼다. 일꾼 스레드는 바뀐 파일로 뜬다.
  사본바꾸기(사본C);
  const 뒤답 = C.대기(옵션);
  // 앞 판의 일꾼은 지문을 대지 않아 바뀐 코드로 훑은 결과를 그대로 냈다(일꾼결과 3).
  assert.deepEqual(셈(뒤답), [2, 0, 3, 0], '도구가 바뀐 뒤에도 일꾼 스레드의 결과를 썼다');
  assert.deepEqual(뒤답.세션, 앞답.세션);
  assert.deepEqual(뒤답.합계, 앞답.합계);
});

test('훑기 캐시도 도구 지문에 묶는다: 같은 도구가 쓴 캐시는 이어 쓰고, 글이 한 줄 다른 도구(지문이 다른 사본)는 그 캐시를 버리고 처음부터 다시 훑어 제 지문으로 다시 쓰며, 먼저 도구로 돌아와도 그 캐시를 쓰지 않는다(둘째 검수 GA1에 이어)', (t) => {
  const 임시 = 임시폴더(t, 'tool-print-cache');
  const 뿌리 = path.join(임시, 'projects');
  const 진행경로 = path.join(임시, 'state', '진행.json');
  const s = 기록짓기('d7d7d721-0000-0000-0000-000000000000', Date.now() - 3 * 3600000);
  s.글(0, '안내입니다.');
  s.사람(1, '캐시와 도구 지문 시험의 말');
  s.글(2, '반영했습니다.');
  const 경로 = s.쓰기(뿌리);
  const 크기 = fs.statSync(경로).size;
  const 옵션 = 기본옵션(뿌리, 진행경로, { 일꾼: 0 });
  // 사본 D와, 끝에 주석 한 줄을 덧붙인 뒤에 띄운 사본 E. 동작은 같고 지문만 다르다.
  const 사본D = 도구사본(path.join(임시, '사본', 'tools'), '회고뽑기-D.js');
  const 사본E = 도구사본(path.join(임시, '사본', 'tools'), '회고뽑기-E.js');
  사본바꾸기(사본E);
  assert.notEqual(파일지문(사본D), 파일지문(사본E));
  const D = require(사본D);
  const E = require(사본E);
  const 캐시p = D.캐시경로(진행경로);
  const 캐시지문 = () => JSON.parse(fs.readFileSync(캐시p, 'utf8')).도구지문;
  const 꼴 = (r) => [r.세션.length, r.세션[0].사람말수, r.읽은바이트];

  assert.deepEqual(꼴(D.대기(옵션)), [1, 1, 크기]);
  assert.equal(캐시지문(), 파일지문(사본D), '캐시 머리에 그 캐시를 쓴 도구의 지문이 없다');
  assert.deepEqual(꼴(D.대기(옵션)), [1, 1, 0], '같은 도구가 쓴 캐시를 쓰지 않았다');
  // 앞 판은 캐시를 판 번호와 알던 목록의 지문으로만 갈라, 도구가 바뀌어도(판을 올리지 않으면) 옛 도구의 셈을 이어 썼다.
  assert.deepEqual(꼴(E.대기(옵션)), [1, 1, 크기], '글이 다른 도구가 쓴 캐시를 썼다');
  assert.equal(캐시지문(), 파일지문(사본E), '다시 훑은 뒤 캐시 머리의 지문이 지금 도구의 것이 아니다');
  assert.deepEqual(꼴(E.대기(옵션)), [1, 1, 0], '다시 쓴 캐시를 같은 도구가 쓰지 않았다');
  assert.deepEqual(꼴(D.대기(옵션)), [1, 1, 크기], '먼저 도구로 돌아와 다른 도구의 캐시를 썼다');
});

// ── 열하나째 판 덧붙임: 모르는종류의 근거, 일꾼 답의 지문, 제 글로 띄우기, 마침의 다시 해 보기와 잠금, 한 번에 가리기 ─────────────

/** 처음 보는 맨 위 type의 줄(이름마다 한 줄)이 든 기록을 쓴다. 조용하면 고친 시각을 일곱 시간 전으로 민다(기본 조용 6시간 밖). */
function 낯선종류기록(뿌리, id, 시작, 이름들, { 조용 = true, 폴더 = 접두 } = {}) {
  const 줄들 = [].concat(이름들).map((이름, i) => JSON.stringify({ type: 이름, uuid: `${id.slice(0, 8)}-${i}`, timestamp: new Date(시작 + (i + 1) * 60000).toISOString() }));
  const p = 줄든세션(뿌리, id, 시작, 줄들, 폴더);
  if (조용) {
    const 때 = new Date(Date.now() - 7 * 3600000);
    fs.utimesSync(p, 때, 때);
  }
  return p;
}

test('대기의 모르는종류 자리는 근거가 온전할 때만 나온다: 기본 조용(6시간)으로 부르면 조용하지 않아 열지 않은 기록이 있어 모르는종류근거의 온전이 거짓이고 모든 자리가 null이며(줄 수 · 세션 수는 훑은 기록의 것 그대로), 조용 0으로 부르면 온전이 참이고 두 기록의 줄이 자리에 모두 있다', (t) => {
  const 임시 = 임시폴더(t, 'unknown-evidence-quiet');
  const 뿌리 = path.join(임시, 'projects');
  const 진행경로 = path.join(임시, 'state', '진행.json');
  const 시작 = Date.now() - 9 * 3600000;
  // 가: 조용한 기록(처음 보는 종류 둘, 막힌 세션). 나: 고친 시각이 조용 창 안인 기록(가와 같은 종류 하나).
  const 가경로 = 낯선종류기록(뿌리, 'e6e6e601-0000-0000-0000-000000000000', 시작, ['radar-kind', 'sonar-kind']);
  const 나경로 = 낯선종류기록(뿌리, 'e6e6e602-0000-0000-0000-000000000000', 시작, ['radar-kind'], { 조용: false });
  // 조용을 주지 않는다(기본 6시간). 기본옵션은 조용 0을 주므로 쓰지 않는다. CLI 대기처럼 근거다시훑기를 준다(앞 대기가 캐시에 남긴
  // 셈을 쓴 기록이 있으면 캐시 없이 다시 훑어 자리를 낸다).
  const 기본 = { 기록뿌리: 뿌리, 폴더규칙: 규칙, 진행경로, 일꾼: 0, 근거다시훑기: true };
  const r = 회고.대기(기본);
  assert.equal(r.조용, 6);
  assert.equal(r.세션.find((x) => x.기록 === 가경로).막힘, true, '조용한 기록이 막히지 않았다');
  assert.deepEqual(r.모르는종류근거, { 온전: false, 조용하지않은기록: 1, 못읽은기록: 0, 목록에못오른자리: 0, 일수: 14, 캐시로이은기록: 0 });
  // 앞 판은 조용하지 않아 열지 않은 기록(나)의 줄을 뺀 자리를 온전한 것처럼 냈다. 자리만 null이고 다른 칸은 훑은 기록의 셈 그대로다.
  assert.deepEqual(r.모르는종류, [
    { 까닭: '종류', 이름: 'radar-kind', 줄: 1, 세션: 1, 자리: null },
    { 까닭: '종류', 이름: 'sonar-kind', 줄: 1, 세션: 1, 자리: null },
  ]);
  assert.ok(r.모르는종류.every((x) => x.자리 === null), '근거가 온전하지 않은데 자리가 나왔다');

  // 조용 0: 조용한 시간을 따지지 않고 모두 훑는다. 두 기록의 그 종류 줄이 자리에 모두 있다.
  const 모두 = 회고.대기({ ...기본, 조용: 0 });
  assert.deepEqual(모두.모르는종류근거, { 온전: true, 조용하지않은기록: 0, 못읽은기록: 0, 목록에못오른자리: 0, 일수: 14, 캐시로이은기록: 0 });
  assert.deepEqual(모두.모르는종류, [
    { 까닭: '종류', 이름: 'radar-kind', 줄: 2, 세션: 2, 자리: [{ 기록: 가경로, 바이트: 종류줄자리(가경로, 'radar-kind') }, { 기록: 나경로, 바이트: 종류줄자리(나경로, 'radar-kind') }] },
    { 까닭: '종류', 이름: 'sonar-kind', 줄: 1, 세션: 1, 자리: [{ 기록: 가경로, 바이트: 종류줄자리(가경로, 'sonar-kind') }] },
  ]);
  assert.deepEqual([종류줄자리(가경로, 'radar-kind').length, 종류줄자리(나경로, 'radar-kind').length], [1, 1]);
});

test('대기의 모르는종류 자리는 읽지 못한 기록이 있으면 나오지 않는다: 같은 새 종류의 줄이 든 기록 둘 가운데 하나를 열지 못하면 온전이 거짓 · 못읽은기록 1이고 자리가 null이며, 열 수 있게 되면 온전이 참이고 두 기록의 자리가 나온다', (t) => {
  const 임시 = 임시폴더(t, 'unknown-evidence-unread');
  const 뿌리 = path.join(임시, 'projects');
  const 진행경로 = path.join(임시, 'state', '진행.json');
  const 시작 = Date.now() - 9 * 3600000;
  const 가경로 = 낯선종류기록(뿌리, 'e6e6e611-0000-0000-0000-000000000000', 시작, ['radar-kind']);
  const 나경로 = 낯선종류기록(뿌리, 'e6e6e612-0000-0000-0000-000000000000', 시작, ['radar-kind']);
  const 옵션 = 기본옵션(뿌리, 진행경로, { 일꾼: 0, 근거다시훑기: true });
  const 되돌림 = 열기막기((p) => p === 나경로);
  let r;
  try { r = 회고.대기(옵션); } finally { 되돌림(); }
  assert.deepEqual(r.못읽음.map((x) => [x.기록, x.까닭]), [[나경로, 'EBUSY']]);
  assert.deepEqual(r.모르는종류근거, { 온전: false, 조용하지않은기록: 0, 못읽은기록: 1, 목록에못오른자리: 0, 일수: 14, 캐시로이은기록: 0 });
  assert.deepEqual(r.모르는종류, [{ 까닭: '종류', 이름: 'radar-kind', 줄: 1, 세션: 1, 자리: null }]);
  const 다시 = 회고.대기(옵션);
  assert.deepEqual(다시.모르는종류근거, { 온전: true, 조용하지않은기록: 0, 못읽은기록: 0, 목록에못오른자리: 0, 일수: 14, 캐시로이은기록: 0 });
  assert.deepEqual(다시.모르는종류, [
    { 까닭: '종류', 이름: 'radar-kind', 줄: 2, 세션: 2, 자리: [{ 기록: 가경로, 바이트: 종류줄자리(가경로, 'radar-kind') }, { 기록: 나경로, 바이트: 종류줄자리(나경로, 'radar-kind') }] },
  ]);
});

test('대기의 모르는종류 자리는 --일수가 14보다 좁으면 나오지 않는다: 같은 재료를 조용 0으로 세어도 일수 7 · 13이면 온전이 거짓이고 자리가 null이며, 14면 온전이 참이고 자리가 나온다', (t) => {
  const 임시 = 임시폴더(t, 'unknown-evidence-days');
  const 뿌리 = path.join(임시, 'projects');
  const 진행경로 = path.join(임시, 'state', '진행.json');
  const 시작 = Date.now() - 9 * 3600000;
  const 가경로 = 낯선종류기록(뿌리, 'e6e6e621-0000-0000-0000-000000000000', 시작, ['radar-kind']);
  const 나경로 = 낯선종류기록(뿌리, 'e6e6e622-0000-0000-0000-000000000000', 시작, ['radar-kind'], { 조용: false });
  const 옵션 = 기본옵션(뿌리, 진행경로, { 일꾼: 0, 근거다시훑기: true });
  // 13일 대기는 7일 대기가 쓴 캐시의 칸 둘을 쓴다(일수가 좁아 근거를 내지 않으니 캐시 없이 다시 훑지도 않는다).
  for (const [일수, 캐시로이은기록] of [[7, 0], [13, 2]]) {
    const r = 회고.대기({ ...옵션, 일수 });
    assert.deepEqual(r.모르는종류근거, { 온전: false, 조용하지않은기록: 0, 못읽은기록: 0, 목록에못오른자리: 0, 일수, 캐시로이은기록 }, `일수 ${일수}`);
    // 줄은 모두 기간 안이라 셈은 같고 자리만 null이다.
    assert.deepEqual(r.모르는종류, [{ 까닭: '종류', 이름: 'radar-kind', 줄: 2, 세션: 2, 자리: null }], `일수 ${일수}`);
  }
  const r = 회고.대기({ ...옵션, 일수: 14 });
  assert.deepEqual(r.모르는종류근거, { 온전: true, 조용하지않은기록: 0, 못읽은기록: 0, 목록에못오른자리: 0, 일수: 14, 캐시로이은기록: 0 });
  assert.deepEqual(r.모르는종류, [
    { 까닭: '종류', 이름: 'radar-kind', 줄: 2, 세션: 2, 자리: [{ 기록: 가경로, 바이트: 종류줄자리(가경로, 'radar-kind') }, { 기록: 나경로, 바이트: 종류줄자리(나경로, 'radar-kind') }] },
  ]);
});

test('CLI 대기 --json --조용 0은 조용하지 않은 기록까지 훑어 모르는종류근거의 온전이 참이고 자리를 내며, --조용 없이 부르면 온전이 거짓이고 자리가 null이다', (t) => {
  const 임시 = 임시폴더(t, 'unknown-evidence-cli');
  const 뿌리 = path.join(임시, 'projects');
  const 진행경로 = path.join(임시, 'state', '진행.json');
  const 폴더 = 기록폴더;
  const 시작 = Date.now() - 9 * 3600000;
  const 가경로 = 낯선종류기록(뿌리, 'e6e6e631-0000-0000-0000-000000000000', 시작, ['radar-kind'], { 폴더 });
  const 나경로 = 낯선종류기록(뿌리, 'e6e6e632-0000-0000-0000-000000000000', 시작, ['radar-kind'], { 조용: false, 폴더 });
  const 돌림 = 가짜환경(뿌리, 진행경로);
  const 기본 = 돌림('대기', '--json');
  assert.equal(기본.status, 0, 기본.stderr);
  const 기본답 = JSON.parse(기본.stdout);
  assert.deepEqual(기본답.모르는종류근거, { 온전: false, 조용하지않은기록: 1, 못읽은기록: 0, 목록에못오른자리: 0, 일수: 14, 캐시로이은기록: 0 });
  assert.deepEqual(기본답.모르는종류, [{ 까닭: '종류', 이름: 'radar-kind', 줄: 1, 세션: 1, 자리: null }]);
  const 모두 = 돌림('대기', '--json', '--조용', '0');
  assert.equal(모두.status, 0, 모두.stderr);
  const 모두답 = JSON.parse(모두.stdout);
  assert.equal(모두답.모르는종류근거.온전, true);
  assert.deepEqual(모두답.모르는종류근거, { 온전: true, 조용하지않은기록: 0, 못읽은기록: 0, 목록에못오른자리: 0, 일수: 14, 캐시로이은기록: 0 });
  assert.deepEqual(모두답.모르는종류, [
    { 까닭: '종류', 이름: 'radar-kind', 줄: 2, 세션: 2, 자리: [{ 기록: 가경로, 바이트: 종류줄자리(가경로, 'radar-kind') }, { 기록: 나경로, 바이트: 종류줄자리(나경로, 'radar-kind') }] },
  ]);
});

/**
 * 기록의 둘째 줄을 같은 바이트 길이의 처음 보는 종류(이름) 줄로 바꾸고 고친 시각을 되돌린다(크기도 시각도 그대로, 글만 다르다).
 * 돌려줌: 바꾼 줄이 시작하는 자리.
 */
function 같은길이로바꾸기(경로, 이름, 시각ms) {
  const 옛글 = fs.readFileSync(경로);
  const 때 = fs.statSync(경로).mtime;
  const 옛줄들 = 옛글.toString('utf8').split('\n');
  assert.equal(옛줄들.length, 3, '기록이 두 줄과 끝 줄바꿈이 아니다');
  const 새줄 = (채움) => JSON.stringify({ type: 이름, uuid: 'memo-0', timestamp: new Date(시각ms).toISOString(), note: 채움 });
  const 모자람 = Buffer.byteLength(옛줄들[1]) - Buffer.byteLength(새줄(''));
  assert.ok(모자람 >= 0, '같은 길이의 줄을 지을 수 없다');
  const 새글 = Buffer.from(`${옛줄들[0]}\n${새줄('m'.repeat(모자람))}\n`);
  assert.equal(새글.length, 옛글.length);
  fs.writeFileSync(경로, 새글);
  fs.utimesSync(경로, 때, 때);
  assert.deepEqual([fs.statSync(경로).size, fs.statSync(경로).mtimeMs], [옛글.length, 때.getTime()], '크기나 고친 시각이 달라졌다');
  return Buffer.byteLength(옛줄들[0]) + 1;
}

test('대기는 가르칠 근거를 훑기 캐시에 기대지 않는다: 캐시를 쓴 뒤 같은 바이트 길이로(고친 시각도 그대로) 바뀐 기록의 새 종류 줄도 자리에 나오고(모르는 종류가 있으면 캐시 없이 처음부터 다시 훑어 캐시로이은기록 0 · 온전 참이다), 모르는 종류가 캐시의 셈에 보이지 않는 대기는 캐시의 셈을 쓴 기록 수를 드러내며 온전이 거짓이고, 그렇게 바뀐 기록은 무인 마침으로 넘어가지 않는다(셋째 검수 GA1)', (t) => {
  const 임시 = 임시폴더(t, 'unknown-evidence-stale-cache');
  const 시작 = Date.now() - 9 * 3600000;
  const 때 = new Date(Date.now() - 7 * 3600000);
  const 근거 = (온전, 캐시로이은기록) => ({ 온전, 조용하지않은기록: 0, 못읽은기록: 0, 목록에못오른자리: 0, 일수: 14, 캐시로이은기록 });
  // 알아보는 줄 둘(안내 답 · 답)만 든 조용한 기록.
  const 아는기록 = (뿌리, id) => {
    const s = 기록짓기(id, 시작);
    s.글(0, '안내입니다.');
    s.글(1, '확인했습니다. 다음 단계로 넘어가겠습니다. 바뀐 곳은 두 군데이고 시험은 모두 통과했습니다.');
    const p = s.쓰기(뿌리);
    fs.utimesSync(p, 때, 때);
    return p;
  };
  const 캐시의기록 = (진행경로) => Object.keys(JSON.parse(fs.readFileSync(path.join(path.dirname(진행경로), '훑기캐시.json'), 'utf8')).파일).sort();

  // (ㄱ) 검수의 재현. 가: 처음 보는 종류(side-note)의 줄이 든 기록. 나: 알아보는 줄만 든 기록.
  const 뿌리 = path.join(임시, 'a', 'projects');
  const 진행경로 = path.join(임시, 'a', 'state', '진행.json');
  const 가경로 = 낯선종류기록(뿌리, 'e6e6e651-0000-0000-0000-000000000000', 시작, ['side-note']);
  const 나경로 = 아는기록(뿌리, 'e6e6e652-0000-0000-0000-000000000000');
  const 옵션 = 기본옵션(뿌리, 진행경로, { 일꾼: 0 });
  // 첫 대기: 캐시가 없다. 가의 줄만 막고 있고, 두 기록의 셈이 캐시에 남는다.
  const 첫 = 회고.대기(옵션);
  assert.deepEqual(첫.모르는종류근거, 근거(true, 0));
  assert.deepEqual(첫.모르는종류, [{ 까닭: '종류', 이름: 'side-note', 줄: 1, 세션: 1, 자리: [{ 기록: 가경로, 바이트: 종류줄자리(가경로, 'side-note') }] }]);
  assert.deepEqual(캐시의기록(진행경로), [가경로, 나경로].sort(), '두 기록의 셈이 캐시에 남지 않았다');
  const 나자리 = 같은길이로바꾸기(나경로, 'side-note', 시작 + 60000);
  assert.deepEqual(종류줄자리(나경로, 'side-note'), [나자리]);
  // 앞 판은 나의 캐시 칸(옛 글의 셈)을 그대로 써서 가의 줄만 싣고 온전이 참이라고 했다. 이제 캐시의 셈을 쓴 대기는 그 기록 수를
  // 드러내고 온전하다고 하지 않으며 자리를 내지 않는다(셈은 캐시의 낡은 셈 그대로다. 도구 머리의 한계).
  const 캐시로 = 회고.대기(옵션);
  assert.deepEqual(캐시로.모르는종류근거, 근거(false, 2));
  assert.deepEqual(캐시로.모르는종류, [{ 까닭: '종류', 이름: 'side-note', 줄: 1, 세션: 1, 자리: null }]);
  // CLI 대기가 주는 근거다시훑기를 받으면 캐시 없이 처음부터 다시 훑어 두 기록의 줄을 낸다.
  const 다시 = 회고.대기({ ...옵션, 근거다시훑기: true });
  assert.equal(다시.읽은바이트, fs.statSync(가경로).size + fs.statSync(나경로).size, '캐시 없이 처음부터 훑지 않았다');
  assert.deepEqual(다시.모르는종류근거, 근거(true, 0));
  assert.deepEqual(다시.모르는종류, [{
    까닭: '종류', 이름: 'side-note', 줄: 2, 세션: 2,
    자리: [{ 기록: 가경로, 바이트: 종류줄자리(가경로, 'side-note') }, { 기록: 나경로, 바이트: [나자리] }],
  }]);
  assert.equal(다시.세션.find((x) => x.기록 === 나경로).막힘, true, '바뀐 기록이 막히지 않았다');
  // 다시 훑은 대기가 캐시를 새로 썼다. 그 캐시를 쓰는 대기는 두 줄을 세지만 여전히 자리를 내지 않는다.
  const 새캐시로 = 회고.대기(옵션);
  assert.deepEqual(새캐시로.모르는종류근거, 근거(false, 2));
  assert.deepEqual(새캐시로.모르는종류, [{ 까닭: '종류', 이름: 'side-note', 줄: 2, 세션: 2, 자리: null }]);

  // (ㄴ) 모르는 종류가 캐시의 셈에 보이지 않는 대기. 다: 알아보는 줄만 든 기록 하나로 캐시를 쓴 뒤 같은 길이의 처음 보는 종류 줄로 바꾼다.
  const 뿌리2 = path.join(임시, 'b', 'projects');
  const 진행경로2 = path.join(임시, 'b', 'state', '진행.json');
  const 다경로 = 아는기록(뿌리2, 'e6e6e653-0000-0000-0000-000000000000');
  const 옵션2 = 기본옵션(뿌리2, 진행경로2, { 일꾼: 0 });
  const 첫2 = 회고.대기(옵션2);
  assert.deepEqual([첫2.모르는종류근거, 첫2.모르는종류, 첫2.세션.map((x) => [x.기록, x.무인])], [근거(true, 0), [], [[다경로, true]]]);
  assert.deepEqual(캐시의기록(진행경로2), [다경로]);
  const 다자리 = 같은길이로바꾸기(다경로, 'side-note', 시작 + 60000);
  // 캐시의 셈(옛 글)에는 모르는 종류가 없어 근거다시훑기를 받아도 다시 훑지 않는다. 그 대신 캐시의 셈을 쓴 기록이 있다고 드러내고
  // 온전하다고 하지 않는다.
  const 낡음 = 회고.대기({ ...옵션2, 근거다시훑기: true });
  assert.deepEqual([낡음.모르는종류근거, 낡음.모르는종류, 낡음.읽은바이트], [근거(false, 1), [], 0]);
  // 읽은 자리를 옮기는 판정은 캐시를 쓰지 않는다: 무인 마침은 기록을 처음부터 다시 훑어 바뀐 줄에서 막히고, 아무것도 적지 않는다.
  const 마침 = 회고.마침({ ...옵션2, 무인: true, 실행: true });
  assert.deepEqual(마침.바꿈, [], '같은 길이로 바뀐 기록을 무인으로 넘겼다');
  assert.ok(!fs.existsSync(진행경로2) || !JSON.parse(fs.readFileSync(진행경로2, 'utf8')).파일[다경로], '바뀐 기록의 읽은 자리를 적었다');
  // 무인 마침이 처음부터 훑은 셈이 캐시에 남는다. 그래서 그 뒤의 대기는 캐시의 셈을 써도 바뀐 줄을 세고 그 기록을 막힌 세션으로
  // 보인다(낡은 캐시로 대기의 수가 틀리는 것은 다음 무인 마침까지다).
  const 마침뒤 = 회고.대기(옵션2);
  assert.deepEqual(
    [마침뒤.모르는종류근거, 마침뒤.모르는종류, 마침뒤.세션.map((x) => [x.기록, x.막힘]), 마침뒤.읽은바이트],
    [근거(false, 1), [{ 까닭: '종류', 이름: 'side-note', 줄: 1, 세션: 1, 자리: null }], [[다경로, true]], 0],
  );
  // 캐시 없이 훑으면 그 줄이 자리에 나온다.
  const 새로 = 회고.대기({ ...옵션2, 캐시무시: true });
  assert.deepEqual(새로.모르는종류근거, 근거(true, 0));
  assert.deepEqual(새로.모르는종류, [{ 까닭: '종류', 이름: 'side-note', 줄: 1, 세션: 1, 자리: [{ 기록: 다경로, 바이트: [다자리] }] }]);
});

test('주 스레드는 제 지문과 다른 일꾼의 답을 받지 않는다: 주 스레드가 뜬 뒤 도구 파일을 일꾼 쪽 지문 확인을 뺀 글로 바꾸면 그 글로 뜬 일꾼은 훑어 답하지만, 주 스레드가 지문이 다르거나 없는 답을 버리고 직접 훑어 일꾼 2 · 일꾼결과 0 · 직접이 기록 수이고 세션마다의 수가 일꾼 없이 센 것과 같다', (t) => {
  const 임시 = 임시폴더(t, 'worker-reply-print');
  const 뿌리 = path.join(임시, 'projects');
  const 진행경로 = path.join(임시, 'state', '진행.json');
  const 시작 = Date.now() - 3 * 3600000;
  // 안 읽은 기록 셋: 사람 말이 든 기록 둘과 사람 말 없는 기록 하나.
  for (const k of ['1', '2']) {
    const s = 기록짓기(`e7e7e70${k}-0000-0000-0000-000000000000`, 시작);
    s.글(0, '안내입니다.');
    s.사람(1, `일꾼 답 시험 ${k}번 기록의 말`);
    s.글(2, '반영했습니다.');
    s.쓰기(뿌리);
  }
  const 무 = 기록짓기('e7e7e703-0000-0000-0000-000000000000', 시작);
  무.사람(0, '<task-notification>끝</task-notification>', { 종류: 'task-notification' });
  무.글(1, '무인 기록의 답');
  무.쓰기(뿌리);
  const 기록수 = 3;
  // 글 A(지금 도구의 사본), B(A에서 일꾼 쪽 확인 한 줄을 바꾼 글), C(B에서 답에 싣는 지문까지 뺀 글).
  const 사본 = 도구사본(path.join(임시, '사본', 'tools'), '회고뽑기-W.js');
  const A글 = fs.readFileSync(사본, 'utf8');
  const 확인줄 = 'const 다른도구 = 띄운도구 !== 도구지문값;';
  const 답지문 = '범위sha256: r.범위sha256, 도구: 도구지문값 }';
  assert.equal(A글.split(확인줄).length - 1, 1, `일꾼 쪽 확인 줄(${확인줄})이 한 곳이 아니다`);
  const B글 = A글.replace(확인줄, () => 'const 다른도구 = false;');
  assert.ok(!B글.includes(확인줄) && B글.includes('const 다른도구 = false;'), 'B 글을 짓지 못했다');
  assert.equal(B글.split(답지문).length - 1, 1, `답에 지문을 싣는 자리(${답지문})가 한 곳이 아니다`);
  const C글 = B글.replace(답지문, () => '범위sha256: r.범위sha256 }');
  assert.ok(!C글.includes(답지문), 'C 글을 짓지 못했다');
  const 옵션 = { ...기본옵션(뿌리, 진행경로), 일꾼: 2, 일꾼문턱: 0, 캐시쓰기: false };
  const 셈 = (r) => [r.훑기.일꾼, r.훑기.일꾼결과, r.훑기.직접, r.훑기.못읽음];
  const W = require(사본);
  const 견줌 = W.대기({ ...옵션, 일꾼: 0 });
  assert.deepEqual(셈(견줌), [0, 0, 기록수, 0]);
  assert.deepEqual(셈(W.대기(옵션)), [2, 기록수, 0, 0], '바꾸기 전에 일꾼 스레드의 답을 받지 않았다');
  // 먼저 본다: B 글은 일꾼이 거절하지 않고 훑어 답하는 글이다(B 글로 뜬 주 스레드는 같은 글의 일꾼 답을 받는다).
  const 사본B = path.join(path.dirname(사본), '회고뽑기-WB.js');
  fs.writeFileSync(사본B, B글);
  assert.deepEqual(셈(require(사본B).대기(옵션)), [2, 기록수, 0, 0], 'B 글로 뜬 일꾼이 같은 글의 주 스레드에 답하지 않았다');
  // A로 뜬 주 스레드 W가 도는 동안 사본 파일을 B, C로 바꾼다. 일꾼 스레드는 바뀐 파일로 떠서 훑어 답한다.
  for (const [이름, 글] of [['지문이 다른 답(B)', B글], ['지문 없는 답(C)', C글]]) {
    fs.writeFileSync(사본, 글);
    const r = W.대기(옵션);
    // 일꾼 쪽 확인만 있던 판이라면, 그 확인이 없는 글로 뜬 일꾼의 답을 받아 바뀐 글로 가른 결과가 섞였다(일꾼결과 3).
    assert.deepEqual(셈(r), [2, 0, 기록수, 0], `${이름}을 받았다`);
    assert.deepEqual(r.세션, 견줌.세션, 이름);
    assert.deepEqual(r.합계, 견줌.합계, 이름);
  }
});

test('도구 지문은 원본과 사본 모두 실제 도구와 함께 띄운 판독 모듈의 글로 결정된다', (t) => {
  assert.match(회고.도구지문(), /^[0-9a-f]{64}$/);
  assert.equal(회고.도구지문(), 파일지문(도구));
  const 임시 = 임시폴더(t, 'tool-print-self');
  const 사본 = 도구사본(path.join(임시, '사본', 'tools'), '회고뽑기-S.js');
  assert.notEqual(파일지문(사본), 파일지문(도구));
  assert.equal(require(사본).도구지문(), 파일지문(사본));
});

test('도구 지문은 Node가 도구 파일을 읽어 띄우는 사이 파일이 바뀌어도 돌고 있는 글의 것이다: 읽은 글 A를 띄우기 직전에 파일이 B로 바뀌면 돌고 있는 코드도 B이고 지문도 B의 것이다(자식 프로세스)', (t) => {
  const 임시 = 임시폴더(t, 'tool-print-race');
  const 사본 = 도구사본(path.join(임시, '사본', 'tools'), '회고뽑기-R.js');
  const 바탕 = fs.readFileSync(사본, 'utf8');
  assert.ok(바탕.endsWith('\n'));
  // A와 B는 끝에 덧붙인 한 줄만 다르다.
  const A글 = `${바탕}module.exports.표지 = 'A';\r\n`;
  const B글 = `${바탕}module.exports.표지 = 'B';\r\n`;
  fs.writeFileSync(사본, A글);
  const B파일 = path.join(임시, 'B글.txt');
  fs.writeFileSync(B파일, B글);
  // 이 프로세스의 Module은 건드리지 않는다. 자식 프로세스가 .js 띄우기를 감싸, 사본 차례에 ① 디스크의 글(A)을 읽고 ② 디스크를 B로
  // 바꾼 뒤 ③ 읽은 글 A를 띄운다(Node가 A를 읽어 띄우는 사이 파일이 B로 바뀐 것과 같다).
  const 끼움 = path.join(임시, 'race-load.js');
  fs.writeFileSync(끼움, [
    "'use strict';",
    "const Module = require('node:module');",
    "const fs = require('node:fs');",
    "const path = require('node:path');",
    'const [사본, B파일] = process.argv.slice(2);',
    "const B = fs.readFileSync(B파일, 'utf8');",
    "const 원 = Module._extensions['.js'];",
    'let 끼운 = 0;',
    "Module._extensions['.js'] = function 끼운띄우기(module, filename, ...나머지) {",
    '  if (path.resolve(filename) !== path.resolve(사본)) return 원.call(this, module, filename, ...나머지);',
    '  끼운 += 1;',
    "  const A = fs.readFileSync(filename, 'utf8');",
    '  fs.writeFileSync(filename, B);',
    '  module._compile(A, filename);',
    '};',
    'const m = require(사본);',
    'process.stdout.write(JSON.stringify({ 끼운, 표지: m.표지, 도구지문: m.도구지문() }));',
    '',
  ].join('\n'));
  const 돌림 = spawnSync(process.execPath, [끼움, 사본, B파일], { encoding: 'utf8' });
  assert.equal(돌림.status, 0, 돌림.stderr);
  const 답 = JSON.parse(돌림.stdout);
  const 지문 = (글) => 파일지문(사본, 글);
  assert.notEqual(지문(A글), 지문(B글));
  assert.equal(파일지문(사본), 지문(B글), '사본 파일이 B로 바뀌지 않았다');
  // 열째 판은 Node가 띄운 A가 돌면서 파일을 다시 읽어 B의 지문을 셈해, 돌고 있는 코드(A)와 지문(B)이 갈렸다.
  const 어느글 = (값) => (값 === 지문(B글) ? 'B' : 값 === 지문(A글) ? 'A' : 값);
  assert.deepEqual({ 끼운: 답.끼운, 표지: 답.표지, 지문: 어느글(답.도구지문) }, { 끼운: 1, 표지: 'B', 지문: 'B' });
});

/** 사본 끝에 덧붙이는 줄. 이 줄에서 만든 오류의 첫 자취가 가리키는 줄 번호를 본다. */
const 자취줄 = "module.exports.자취 = () => new Error('x').stack;";
/** 사본 p를 띄워 자취줄의 첫 자취를 받고, [자취가 가리키는 줄 번호, 파일에서 그 줄의 번호, 첫 자취]를 준다. */
function 자취줄번호(p) {
  const 줄번호 = fs.readFileSync(p, 'utf8').split(/\r?\n/).indexOf(자취줄) + 1;
  const 첫자취 = require(p).자취().split('\n')[1];
  const m = /:(\d+):\d+\)?$/.exec(첫자취);
  assert.ok(m && 첫자취.includes(path.basename(p)), `첫 자취가 사본을 가리키지 않는다: ${첫자취}`);
  return [Number(m[1]), 줄번호, 첫자취];
}

test('제 글로 띄운 도구도 줄 번호가 밀리지 않는다: 사본 끝에 덧붙인 줄에서 만든 오류의 첫 자취가 사본 파일에서 그 줄의 번호를 가리킨다', (t) => {
  const 임시 = 임시폴더(t, 'tool-line-numbers');
  const 사본 = 도구사본(path.join(임시, '사본', 'tools'), '회고뽑기-L.js');
  assert.ok(fs.readFileSync(사본, 'utf8').endsWith('\n'));
  fs.appendFileSync(사본, `${자취줄}\r\n`);
  const [가리킨, 줄번호, 첫자취] = 자취줄번호(사본);
  assert.ok(줄번호 > 2000, `덧붙인 줄을 찾지 못했다(${줄번호})`);
  assert.equal(가리킨, 줄번호, 첫자취);
});

test('도구 파일 맨 앞에 #! 줄이나 BOM이 있든 없든 제 글로 뜨고, 도구 지문이 그 파일의 지문과 같으며 줄 번호가 밀리지 않는다', (t) => {
  const 임시 = 임시폴더(t, 'tool-bom-hashbang');
  const 원사본 = 도구사본(path.join(임시, '사본', 'tools'), '회고뽑기-V.js');
  const 글 = fs.readFileSync(원사본, 'utf8');
  // 도구 파일은 이미 #! 줄로 시작한다. 그 줄을 뗀 몸에 #! 줄이나 BOM을 붙여 세 꼴을 짓는다. #! 줄이 둘인 글과 BOM 바로 뒤에 #! 줄이
  // 오는 글은 Node(v26)가 도구의 첫 줄을 돌리기 전에 문법 오류로 띄우지 못해(module.exports만 든 파일도 같다) 이 시험에 넣지 않는다.
  // 받아 온 작업본의 줄 끝은 곳마다 다르다(Windows는 CRLF, CI의 리눅스는 LF). 원본의 #! 줄은 두 줄 끝을 모두 받고, 사본은 줄 끝을
  // LF와 CRLF로 저마다 지어 두 줄 끝을 어디서나 본다.
  const 머리 = /^#!\/usr\/bin\/env node\r?\n/.exec(글);
  assert.ok(머리, '도구 파일이 #! 줄로 시작하지 않는다');
  const 비오엠 = String.fromCharCode(0xFEFF);
  const 몸LF = `${글.slice(머리[0].length).replace(/\r\n/g, '\n')}${자취줄}\n`;
  const 꼴들 = [];
  for (const [끝이름, 줄끝] of [['LF', '\n'], ['CRLF', '\r\n']]) {
    const 몸 = 줄끝 === '\n' ? 몸LF : 몸LF.replace(/\n/g, '\r\n');
    assert.equal(몸.includes('\r\n'), 줄끝 === '\r\n', `${끝이름}: 사본의 줄 끝이 섞였다`);
    꼴들.push([`#! 줄 없음(${끝이름})`, 몸], [`#! 줄(${끝이름})`, `#!/usr/bin/env node${줄끝}${몸}`], [`BOM(${끝이름})`, `${비오엠}${몸}`]);
  }
  꼴들.forEach(([이름, 꼴글], i) => {
    const p = path.join(path.dirname(원사본), `회고뽑기-V${i}.js`);
    fs.writeFileSync(p, 꼴글);
    const m = require(p);
    assert.equal(m.도구지문(), 파일지문(p), `${이름}: 도구 지문이 파일의 지문과 다르다`);
    assert.equal(m.비밀만지우기('password=abc'), 'password=[지움]', `${이름}: 띄운 도구가 돌지 않는다`);
    const [가리킨, 줄번호, 첫자취] = 자취줄번호(p);
    assert.equal(가리킨, 줄번호, `${이름}: ${첫자취}`);
  });
});

test('도구 파일은 문법 검사(node --check)를 지난다', () => {
  const r = spawnSync(process.execPath, ['--check', 도구], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
});

/** 마침 시험의 차림: 사람 말 한 줄씩인 기록 둘(<머리>1, <머리>2)을 짓고 저마다 뽑은 목록을 준다. 머리는 세션 id 앞 7자다. */
function 마침차림(t, 이름, 머리) {
  const 임시 = 임시폴더(t, 이름);
  const 뿌리 = path.join(임시, 'projects');
  const 진행경로 = path.join(임시, 'state', '진행.json');
  const 옵션 = 기본옵션(뿌리, 진행경로, { 일꾼: 0 });
  const 경로 = {};
  const 목록 = {};
  for (const k of ['1', '2']) {
    const s = 기록짓기(`${머리}${k}-0000-0000-0000-000000000000`, Date.now() - 3 * 3600000);
    s.글(0, '안내입니다.');
    s.사람(1, `${k}번 기록의 말`);
    s.글(2, '반영했습니다.');
    경로[k] = s.쓰기(뿌리);
    목록[k] = 회고.뽑기({ ...옵션, 세션들: [`${머리}${k}`], 출력: path.join(임시, `out${k}`) }).목록경로;
  }
  return { 임시, 진행경로, 옵션, 경로, 목록, 잠금: `${진행경로}.lock` };
}
/**
 * 이 프로세스의 fs[이름](renameSync · unlinkSync)을 감싼다. 고르개(인자들)가 참인 부름만 세고, 막기(그 부름이 몇 번째인지, 인자들)가
 * 오류를 주면 그 오류를 던지며 아니면 원래대로 부른다. t.after로 되돌린다. 돌려줌: { 부름(고른 부름의 수), 던짐(던진 오류들), 되돌리기 }.
 */
function 함수감싸기(t, 이름, 고르개, 막기) {
  const 원 = fs[이름];
  const 상태 = { 부름: 0, 던짐: [] };
  상태.되돌리기 = () => { fs[이름] = 원; };
  fs[이름] = function 감싼부름(...인자) {
    if (고르개(...인자)) {
      상태.부름 += 1;
      const e = 막기(상태.부름, ...인자);
      if (e) {
        상태.던짐.push(e);
        throw e;
      }
    }
    return 원.apply(this, 인자);
  };
  t.after(상태.되돌리기);
  return 상태;
}
/** 흉내 낸 파일 오류(code와 syscall이 붙는다). */
const 막힘오류 = (code, 일, 경로) => Object.assign(new Error(`${code}: 흉내 낸 막힘, ${일} '${경로}'`), { code, syscall: 일, path: 경로 });
const 같은자리 = (가, 나) => path.resolve(String(가)).toLowerCase() === path.resolve(String(나)).toLowerCase();
/** 진행 기록 폴더에 남은 임시 파일(원자쓰기의 <진행.json>.tmp-…). */
const 남은임시 = (진행경로) => fs.readdirSync(path.dirname(진행경로)).filter((x) => x.includes('.tmp-'));
/** 일이 던진 오류를 준다. 던지지 않으면 실패한다. */
function 던진오류(일) {
  try { 일(); } catch (e) { return e; }
  return assert.fail('던지지 않았다');
}

test('마침 --실행은 진행 기록으로 가는 이름 바꾸기가 잠깐 막혀도(EPERM 두 번) 다시 해 보아 적고, 임시 파일과 잠금을 남기지 않는다', (t) => {
  const 차 = 마침차림(t, 'rename-retry', 'e8e8e81');
  const 이름바꿈 = 함수감싸기(t, 'renameSync', (앞, 뒤) => 같은자리(뒤, 차.진행경로), (n, 앞, 뒤) => (n <= 2 ? 막힘오류('EPERM', 'rename', 뒤) : null));
  const r = 회고.마침({ ...차.옵션, 목록: 차.목록['1'], 실행: true });
  이름바꿈.되돌리기();
  assert.deepEqual([이름바꿈.부름, 이름바꿈.던짐.length], [3, 2], '막힌 두 번 뒤에 다시 해 보지 않았다');
  assert.deepEqual(r.바꿈.map((x) => x.기록), [차.경로['1']]);
  assert.ok(!Object.hasOwn(r, '잠금남음'), `잠금을 지웠는데 잠금남음이 있다: ${r.잠금남음}`);
  assert.equal(JSON.parse(fs.readFileSync(차.진행경로, 'utf8')).파일[차.경로['1']].bytes, fs.statSync(차.경로['1']).size);
  assert.deepEqual(남은임시(차.진행경로), []);
  assert.ok(!fs.existsSync(차.잠금), '잠금을 풀지 않았다');
});

test('마침 --실행은 진행 기록으로 가는 이름 바꾸기가 끝내 막히면(늘 EPERM) 그 오류를 던지고, 진행 기록은 전과 같으며, 임시 파일과 잠금을 남기지 않는다', (t) => {
  const 차 = 마침차림(t, 'rename-fail', 'e8e8e82');
  회고.마침({ ...차.옵션, 목록: 차.목록['1'], 실행: true });
  const 전글 = fs.readFileSync(차.진행경로, 'utf8');
  const 이름바꿈 = 함수감싸기(t, 'renameSync', (앞, 뒤) => 같은자리(뒤, 차.진행경로), (n, 앞, 뒤) => 막힘오류('EPERM', 'rename', 뒤));
  const 던진 = 던진오류(() => 회고.마침({ ...차.옵션, 목록: 차.목록['2'], 실행: true }));
  이름바꿈.되돌리기();
  assert.equal(던진.code, 'EPERM');
  assert.equal(던진, 이름바꿈.던짐[이름바꿈.던짐.length - 1], '던진 오류가 마지막 이름 바꾸기의 오류가 아니다');
  assert.equal(이름바꿈.던짐.length, 5, '다섯 번까지 해 보지 않았다');
  assert.ok(!던진.message.includes('잠금 파일'), `잠금을 지웠는데 잠금 글이 붙었다: ${던진.message}`);
  assert.equal(fs.readFileSync(차.진행경로, 'utf8'), 전글, '던진 마침이 진행 기록을 바꿨다');
  assert.deepEqual(남은임시(차.진행경로), [], '임시 파일이 남았다');
  assert.ok(!fs.existsSync(차.잠금), '잠금을 풀지 않았다');
  // 막힘이 풀리면 같은 목록으로 적는다.
  assert.deepEqual(회고.마침({ ...차.옵션, 목록: 차.목록['2'], 실행: true }).바꿈.map((x) => x.기록), [차.경로['2']]);
});

test('마침 --실행은 잠금 파일을 끝내 지우지 못해도(늘 EPERM) 던지지 않고 적은 것을 그대로 두며, 결과의 잠금남음에 잠금 경로와 오류 이름을 싣는다', (t) => {
  const 차 = 마침차림(t, 'unlock-fail', 'e8e8e83');
  const 지우기 = 함수감싸기(t, 'unlinkSync', (p) => 같은자리(p, 차.잠금), () => 막힘오류('EPERM', 'unlink', 차.잠금));
  t.after(() => { 지우기.되돌리기(); fs.rmSync(차.잠금, { force: true }); });
  const r = 회고.마침({ ...차.옵션, 목록: 차.목록['1'], 실행: true });
  지우기.되돌리기();
  assert.equal(지우기.던짐.length, 5, '다섯 번까지 해 보지 않았다');
  assert.equal(r.잠금남음, `${차.잠금}(EPERM)`);
  assert.ok(r.잠금남음.includes(차.잠금) && r.잠금남음.includes('EPERM'));
  assert.deepEqual(r.바꿈.map((x) => x.기록), [차.경로['1']]);
  assert.equal(JSON.parse(fs.readFileSync(차.진행경로, 'utf8')).파일[차.경로['1']].bytes, fs.statSync(차.경로['1']).size);
  assert.ok(fs.existsSync(차.잠금), '잠금남음이 가리키는 잠금 파일이 없다');
  fs.rmSync(차.잠금);
});

test('마침 --실행이 잠금을 쥔 채 오류로 멈추고 잠금 파일도 지우지 못하면, 원래 오류(그 code)를 그대로 던지고 그 글 끝에 잠금 파일을 지우지 못했다는 말을 덧붙인다', (t) => {
  const 차 = 마침차림(t, 'unlock-fail-on-error', 'e8e8e84');
  // 원래 오류는 진행 기록으로 가는 이름 바꾸기의 EBUSY(늘), 잠금 지우기는 EPERM(늘)이다. 둘의 code를 달리해 어느 오류가 나왔는지 가른다.
  const 이름바꿈 = 함수감싸기(t, 'renameSync', (앞, 뒤) => 같은자리(뒤, 차.진행경로), (n, 앞, 뒤) => 막힘오류('EBUSY', 'rename', 뒤));
  const 지우기 = 함수감싸기(t, 'unlinkSync', (p) => 같은자리(p, 차.잠금), () => 막힘오류('EPERM', 'unlink', 차.잠금));
  t.after(() => { 지우기.되돌리기(); fs.rmSync(차.잠금, { force: true }); });
  const 던진 = 던진오류(() => 회고.마침({ ...차.옵션, 목록: 차.목록['1'], 실행: true }));
  이름바꿈.되돌리기();
  지우기.되돌리기();
  assert.equal(던진, 이름바꿈.던짐[이름바꿈.던짐.length - 1], '던진 오류가 원래 오류(마지막 이름 바꾸기의 오류)가 아니다');
  assert.equal(던진.code, 'EBUSY');
  assert.equal(지우기.던짐.length, 5);
  const 원래글 = `EBUSY: 흉내 낸 막힘, rename '${차.진행경로}'`;
  assert.equal(던진.message, `${원래글} 잠금 파일 ${차.잠금}도 지우지 못했다(EPERM). 그 파일을 지운 뒤 다시 한다`);
  assert.ok(던진.message.includes('잠금 파일') && 던진.message.includes('지우지 못했다'));
  assert.ok(!fs.existsSync(차.진행경로), '던진 마침이 진행 기록을 썼다');
  assert.deepEqual(남은임시(차.진행경로), [], '임시 파일이 남았다');
  assert.ok(fs.existsSync(차.잠금), '지우지 못했다고 알린 잠금 파일이 없다');
  fs.rmSync(차.잠금);
});

test('마침 --실행이 적은 뒤 바뀐 기록의 줄을 되돌려 쓸 때 이름 바꾸기가 한 번 막혀도(EPERM) 다시 해 보아 되돌리기를 끝낸다', (t) => {
  const 차 = 마침차림(t, 'revert-retry', 'e8e8e85');
  const 쓴뒤까닭 = '적은 뒤 다시 보니 기록이 바뀌어 적은 것을 되돌림(다음 대기가 다시 본다)';
  // 앞서 있던 줄(2번 기록). 되돌린 뒤의 진행 기록은 이것과 같아야 한다.
  회고.마침({ ...차.옵션, 목록: 차.목록['2'], 실행: true });
  const 전파일 = JSON.parse(fs.readFileSync(차.진행경로, 'utf8')).파일;
  // 진행 기록으로 가는 이름 바꾸기 가운데 둘째(되돌려 쓰기의 첫 시도)만 막는다.
  const 이름바꿈 = 함수감싸기(t, 'renameSync', (앞, 뒤) => 같은자리(뒤, 차.진행경로), (n, 앞, 뒤) => (n === 2 ? 막힘오류('EPERM', 'rename', 뒤) : null));
  // 쓰기 전 다시 보기가 1번 기록을 본 직후에 그 기록에 줄을 덧붙인다(쓴 뒤 다시 보기가 바뀐 것을 보고 되돌린다).
  const 때들 = [];
  const 갈고리 = ({ 기록, 때 }) => {
    때들.push(때);
    if (때 === '쓰기전' && 기록 === 차.경로['1']) {
      const 덧 = 기록짓기('e8e8e851-0000-0000-0000-000000000000', Date.now() - 600000);
      덧.글(0, '덧붙은 답');
      fs.appendFileSync(기록, 덧.글모음());
    }
  };
  const r = 회고.마침({ ...차.옵션, 목록: 차.목록['1'], 실행: true, 다시본뒤흉내: 갈고리 });
  이름바꿈.되돌리기();
  assert.deepEqual(때들, ['쓰기전', '쓴뒤']);
  assert.deepEqual([이름바꿈.부름, 이름바꿈.던짐.length], [3, 1], '적기 한 번과 되돌려 쓰기(막힘 한 번 뒤 다시) 두 번이 아니다');
  assert.deepEqual(r.바꿈, []);
  assert.deepEqual(r.건너뜀.map((x) => [x.기록, x.까닭]), [[차.경로['1'], 쓴뒤까닭]]);
  assert.deepEqual(JSON.parse(fs.readFileSync(차.진행경로, 'utf8')).파일, 전파일, '되돌려 쓰지 못했다');
  assert.deepEqual(남은임시(차.진행경로), []);
  assert.ok(!fs.existsSync(차.잠금), '잠금을 풀지 않았다');
});

test('비밀만지우기는 모든 식이 같은 글을 보고 낸 범위를 한 번에 바꿔, 한 식이 넓게 지운 자리 안에 다른 식이 알아보는 머리가 있어도 그 값이 남지 않고, bearer 뒤 빈칸을 다루며, 흔한 꼴은 앞 판과 같다', () => {
  const f = 회고.비밀만지우기;
  const 값 = 비밀표(0x700);
  const 표 = [
    // 한 식이 넓게 지운 자리에 다른 식의 머리(「비밀번호 」, 「token: 」, 전화번호의 앞 마디)가 든 글.
    [`pwd="token=" 비밀번호 "${값}"`, 'pwd=[지움]'],
    ['password="token=abc"010 1234 5678', 'password=[지움]'],
    // 따옴표 없는 값이 빈칸 앞까지 한 덩이로 지워지는 자리에 「비밀번호 」의 머리가 든 글(식을 차례로 넣던 판은 값을 남겼다).
    [`token=x/비밀번호 ${값}`, 'token=[지움] [지움]'],
    [`비밀번호=token: 비밀번호 ${값}`, '비밀번호=[지움] [지움] [지움]'],
    [`token: 비밀번호 ${값}`, 'token: [지움] [지움]'],
    // bearer 뒤의 빈칸은 그대로 두고 값만 지운다.
    [`Authorization: Bearer    ${값}${값} 뒤`, 'Authorization: Bearer    [지움] 뒤'],
    // 앞 판과 같아야 하는 흔한 꼴.
    ['암호: "", 다음', '암호: [지움], 다음'],
    ['password: abc, def', 'password: [지움], def'],
    [`내암호: ${값}`, '내암호: [지움]'],
    [`비밀번호는 ${값}.`, '비밀번호는 [지움]'],
    [`password: ,${값}`, 'password: [지움]'],
  ];
  // 어긋난 줄을 모두 모아 한 번에 알린다.
  const 틀림 = [];
  for (const [넣을, 나올] of 표) {
    const 나온 = f(넣을);
    if (나온.includes(값)) 틀림.push(`${넣을}: 값이 남았다 → ${나온}`);
    else if (나온 !== 나올) 틀림.push(`${넣을}: ${나온} (기대 ${나올})`);
    else if (f(나온) !== 나온) 틀림.push(`${넣을}: 두 번 넣으면 달라진다`);
  }
  assert.deepEqual(틀림, []);
});

// ── 열하나째 판 덧붙임 둘: 식이 만나는 자리, 붙여 쓴 열쇠, 겹친 범위의 표, 되풀이 상한, 목록에 올리지 못한 자리 ─────────────
// 아래 가리기 표 시험의 키 · 토큰은 머리와 몸을 조각으로 이어 지은 가짜 값이다.
const 이음 = (...조각들) => 조각들.join('');
const 가짜sk = 이음('s', 'k-', 'AbCd', 'Q1z', 'EfGh12IjKl34MnOp56QrSt78');
const 가짜gh = 이음('gh', 'p_', 'AbCd', 'Q3z', 'EfGh12IjKl34MnOp56QrSt');
const 가짜hf = 이음('h', 'f_', 'AbCd', 'Q4z', 'EfGh12IjKl34MnOp');
const 가짜jwt = 이음('ey', 'JhbGci', 'Q5z', 'OiJIUz.eyJzdWIi', 'OiIxMjM0.abcDEF123');
const 가짜긴 = 이음('AbCdEfGh', 'Q2z', '12345678IjKlMnOp90123456QrSt');
/** 표([넣을 글, 나올 글]…)의 줄마다 비밀만지우기 결과가 나올 글과 글자 그대로 같고 두 번 넣어도 같은지 보아, 어긋난 줄을 모두 모은다. */
function 가리기표틀림(표) {
  const f = 회고.비밀만지우기;
  const 틀림 = [];
  for (const [넣을, 나올] of 표) {
    const 나온 = f(넣을);
    if (나온 !== 나올) 틀림.push(`${JSON.stringify(넣을)}: ${JSON.stringify(나온)} (기대 ${JSON.stringify(나올)})`);
    else if (f(나온) !== 나온) 틀림.push(`${JSON.stringify(넣을)}: 두 번 넣으면 달라진다`);
  }
  return 틀림;
}

test('비밀만지우기의 흔한 꼴은 앞 판과 같은 결과다: 열쇠의 값 자리에서 키 · 토큰 식이 알아본 값이 시작하면 열쇠 식은 그 값 너머를 지우지 않아 열쇠 이름, 주소의 뒤 칸, 닫는 따옴표와 뒤 인자가 남고(토큰 바로 뒤에 붙인 글자도 남는다. 한계), 값꼴이 아닌 따옴표 없는 값은 빈칸 앞까지 한 덩이로 지운다', () => {
  const 표 = [
    [`OPENAI_API_KEY=${가짜sk}`, 'OPENAI_API_KEY=[지움]'],
    [`GITHUB_TOKEN=${가짜gh}`, 'GITHUB_TOKEN=[지움]'],
    [`export HF_TOKEN=${가짜hf}`, 'export HF_TOKEN=[지움]'],
    // 토큰 바로 뒤에 띄어 쓰지 않고 붙인 글자는 남는다(도구 머리 주석의 한계).
    [`password=${가짜sk}!extra`, 'password=[지움]!extra'],
    [`비밀번호는 ${가짜sk}입니다`, '비밀번호는 [지움]입니다'],
    [`https://example.com/#access_token=${가짜hf}&token_type=bearer&x=note2x`, 'https://example.com/#access_token=[지움]&token_type=bearer&x=note2x'],
    [`https://example.com/#access_token=${가짜jwt}&token_type=bearer&x=note2x`, 'https://example.com/#access_token=[지움]&token_type=bearer&x=note2x'],
    [`docker run -e "DB_PASSWORD=${가짜hf}" -e MODE=x app`, 'docker run -e "DB_PASSWORD=[지움]" -e MODE=x app'],
    [`set PASSWORD=${가짜jwt}&& node a.js`, 'set PASSWORD=[지움]&& node a.js'],
    // 값꼴식이 알아보지 않는 값은 열쇠 식이 읽는다. 따옴표 없는 값은 빈칸 앞까지 한 덩이다(주소의 &page=2와 닫는 따옴표까지).
    [`mysql --password=${가짜긴} -e "select 1"`, 'mysql --password=[지움] -e "select 1"'],
    [`curl "https://x.example/api?token=${가짜긴}&page=2"`, 'curl "https://x.example/api?token=[지움]'],
  ];
  assert.deepEqual(가리기표틀림(표), []);
});

test('비밀만지우기는 키 · 토큰 · 메일 · 전화 · 주민번호 꼴 값 바로 뒤에 띄어 쓰지 않고 붙여 쓴 열쇠(쌍점이나 등호가 붙은 것)도 가리기 한 번에 읽어 그 값을 지우고, 쌍점 · 등호가 없으면 열쇠로 읽지 않는다', () => {
  const 주민 = 이음('800101', '-', '1234567');
  // [넣을 글, 나올 글, 붙은 열쇠의 값]
  const 표 = [
    [`x-api-key: ${가짜gh}토큰: Q2z1234, 말3씀`, 'x-api-key: [지움]토큰: [지움], 말3씀', 'Q2z1234'],
    [`?token=${가짜gh}토큰: Q9z1234`, '?token=[지움] [지움]', 'Q9z1234'],
    ['bearer token=Wx토큰 =Zq12x', 'bearer [지움] =[지움]', 'Zq12x'],
    ['kim@example.com토큰: Zq12x9 뒤', '[메일]토큰: [지움] 뒤', 'Zq12x9'],
    ['010-1234-5678비밀번호: Zq12x9 뒤', '[전화]비밀번호: [지움] 뒤', 'Zq12x9'],
    [`${주민}암호: Zq12x9 뒤`, '[지움]암호: [지움] 뒤', 'Zq12x9'],
    [`${가짜sk}비번=Zq12x9 뒤`, '[지움]비번=[지움] 뒤', 'Zq12x9'],
  ];
  // 쌍점 · 등호 없이 붙인 낱말은 열쇠가 아니라 값이 남는다.
  const 안읽음 = ['kim@example.com토큰 Zq12x9 뒤', '[메일]토큰 Zq12x9 뒤', 'Zq12x9'];
  assert.deepEqual(가리기표틀림([...표, 안읽음]), []);
  // 한 번에 읽는다: 가리기 한 번이 지울 범위가 뒤 값의 자리를 통째로 덮는다(되풀이의 둘째 번에 기대지 않는다).
  const 덮음 = (s, 값) => {
    const 자리 = s.indexOf(값);
    assert.ok(자리 >= 0 && s.indexOf(값, 자리 + 1) < 0, `${값}이 ${s}에 한 번만 있지 않다`);
    return 회고.가릴범위(s).some(([a, b]) => a <= 자리 && 자리 + 값.length <= b);
  };
  for (const [넣을, , 값] of 표) assert.ok(덮음(넣을, 값), `가리기 한 번이 ${JSON.stringify(넣을)}의 ${값}을 덮지 않는다`);
  assert.ok(!덮음(안읽음[0], 안읽음[2]), `가리기 한 번이 ${JSON.stringify(안읽음[0])}의 ${안읽음[2]}을 덮었다`);
});

test('비밀만지우기는 「비번:비밀번호 password 5029」처럼 「비밀번호 …」 꼴을 두 가지로 읽을 수 있는 글에서 어느 읽기의 값도 남기지 않고, 열쇠의 따옴표 값 안에서 시작한 「비밀번호 …」 값은 닫는 따옴표 너머를 쉼표 · 쌍반점 · 닫는 괄호 앞까지만 지운다', () => {
  const 표 = [
    ['비번:비밀번호 password 5029', '비번:[지움] [지움] [지움]'],
    ['비밀번호 password 5029', '비밀번호 [지움] [지움]'],
    ['암호는 password 5029 입니다', '암호는 [지움] [지움] 입니다'],
    // 한 줄 JSON에서 따옴표 값 안의 「password 1234」가 닫는 따옴표를 넘어 뒤 칸까지 지우지 않는다.
    ['{"username":"kim","password":"temp password 1234","remember":true}', '{"username":"kim","password":[지움],"remember":true}'],
    ['{"old_password":"old password 1234","new_password":"Abc123","remember":true,"note":"다음 단계"}', '{"old_password":[지움],"new_password":[지움],"remember":true,"note":"다음 단계"}'],
    ['token: "비밀번호 abc123",next: 다음 말씀', 'token: [지움],next: 다음 말씀'],
    // 닫는 따옴표 바로 뒤에 붙여 쓴 글자는 지우고, 쉼표 · 쌍반점 · 닫는 괄호부터는 남긴다.
    ['token: "비밀번호 ab12"cd34 뒤', 'token: [지움] 뒤'],
    ['token: "비밀번호 ab12";cd34 뒤', 'token: [지움];cd34 뒤'],
    ['token: "비밀번호 ab12")cd34 뒤', 'token: [지움])cd34 뒤'],
    // 열쇠 값 범위의 마지막 글자(닫는 따옴표로 읽힌 따옴표)에서 시작한 값은 통째로 지운다.
    [`pwd="token=" 비밀번호 "${비밀표(1)}"`, 'pwd=[지움]'],
  ];
  assert.deepEqual(가리기표틀림(표), []);
});

test('비밀만지우기는 표가 다른 범위가 겹친 묶음을, 묶음을 통째로 덮는 범위가 있고 같은 자리에 표가 다른 범위가 없으면 그 범위의 표로, 아니면 [지움]으로 바꾸고, 맞닿지 않은 범위는 따로 바꾼다', () => {
  const 표 = [
    // 메일 식이 묶음(전화번호 꼴 숫자, 긴 덩어리)을 통째로 덮는다.
    ['연락처 01012345678@example.com 으로 보내줘', '연락처 [메일] 으로 보내줘'],
    ['010-1234-5678@x.com', '[메일]'],
    [`${가짜긴}@x.com 뒤`, '[메일] 뒤'],
    // 열쇠의 값 · 「비밀번호는 …」 값과 메일이 똑같은 자리를 덮으면 [지움]이다.
    ['password=kim@example.com 뒤', 'password=[지움] 뒤'],
    ['비밀번호는 kim@example.com 입니다', '비밀번호는 [지움] 입니다'],
    // bearer 뒤의 값을 지우는 범위만 남고(긴 덩어리 식은 그 범위 밖의 조각만 본다), 맞닿지 않은 범위는 저마다의 표다.
    [`Authorization: Bearer ${가짜긴} 뒤`, 'Authorization: Bearer [지움] 뒤'],
    ['token=abc 010-1234-5678', 'token=[지움] [전화]'],
  ];
  assert.deepEqual(가리기표틀림(표), []);
});

test('긴 덩어리 식은 다른 식이 낸 범위 밖에 남는 조각만 보아 32자가 안 되거나 섞이지 않은 조각은 남기고, 열쇠로 치지 않는 이름이 붙은 마디는 통째로 보며, 다른 범위를 주지 않고 따로 부르면 마디를 통째로 낸다', () => {
  const 표 = [
    // 열쇠 이름까지 한 마디로 32자를 넘어도, 키 식이 값을 지우고 남는 조각은 열쇠 이름뿐이라 남는다.
    [`OPENAI_API_KEY=${가짜sk}`, 'OPENAI_API_KEY=[지움]'],
    // 열쇠로 치지 않는 이름이 붙은 마디는 다른 식의 범위가 없어 통째로 본다.
    [`AWS_SECRET_ACCESS_KEY=${가짜긴}`, '[지움]'],
    // 한가운데의 전화번호 꼴 숫자 열한 자리를 뺀 앞뒤 조각: 24자씩이고 섞이지 않았으면 남고, 32자를 넘고 섞였으면 지운다.
    ['AbCdEfGhIjKlMnOpQrStUvWx01012345678AbCdEfGhIjKlMnOpQrStUvWx', 'AbCdEfGhIjKlMnOpQrStUvWx[전화]AbCdEfGhIjKlMnOpQrStUvWx'],
    ['AbCdEfGh12IjKl34MnOp56QrSt78UvWx90AbCd01012345678AbCdEfGh12IjKl34MnOp56QrSt78UvWx90AbCd', '[지움][전화][지움]'],
    // 빈칸으로 띄운 전화번호의 첫 마디가 붙은 마디도 전화번호를 뺀 조각(36자)이 섞이지 않아 남는다.
    ['AbCdEfGhIjKlMnOpQrStUvWxAbCdEfGhIjKl010 1234 5678', 'AbCdEfGhIjKlMnOpQrStUvWxAbCdEfGhIjKl[전화]'],
  ];
  assert.deepEqual(가리기표틀림(표), []);
  // 다른 범위를 주지 않고 식을 따로 부르면 마디(32자 넘는 덩어리 글자 묶음)를 통째로 낸다.
  const 긴식 = 회고.가리는식.find((식) => 식.name === '긴덩어리범위');
  assert.equal(typeof 긴식, 'function', '가리는식에 긴덩어리범위가 없다');
  const 마디들 = [표[0][0], 표[1][0], 표[2][0], 표[3][0], 'AbCdEfGhIjKlMnOpQrStUvWxAbCdEfGhIjKl010'];
  표.forEach(([넣을], i) => assert.deepEqual(긴식(넣을), [[0, 마디들[i].length, '[지움]']], 넣을));
});

test('주소의 사용자 정보에 든 비밀번호는 뒤의 호스트와 함께 메일 꼴로 지워진다(도구 머리 주석에 적은 넓게 지우는 자리): 키 꼴이든 아니든 https://이름:[메일]/… 이 된다', () => {
  const 표 = [
    [`git clone https://kim:${가짜sk}@github.com/kim/x.git`, 'git clone https://kim:[메일]/kim/x.git'],
    ['git clone https://kim:hunter22@github.com/kim/x.git', 'git clone https://kim:[메일]/kim/x.git'],
  ];
  assert.deepEqual(가리기표틀림(표), []);
});

test('가리기 되풀이 상한은 12만 5천 자 아래 64번이고 길수록 줄어 100만 자부터 8번이며, 한 번에 한 마디씩만 풀리는 붙여 이은 전화번호는 64마디까지 모두 지우고 65마디는 마지막 한 마디가 남는다(도구 머리 주석의 한계)', () => {
  const 상한 = 회고.가리기되풀이상한;
  assert.deepEqual([0, 1000, 125000, 250000, 999999, 1000000, 5000000].map((n) => [n, 상한(n)]),
    [[0, 64], [1000, 64], [125000, 63], [250000, 31], [999999, 8], [1000000, 8], [5000000, 8]]);
  const f = 회고.비밀만지우기;
  // 앞 번호가 [전화]로 바뀌어야 다음 번호의 앞 경계가 맞아 가리기 한 번에 한 마디씩만 풀린다. 앞 판들의 상한 8로는 9마디부터 남았다.
  const 마디 = ['+82 10 ', '1234 ', '5678'].join('');
  const 예순넷 = f(마디.repeat(64));
  assert.equal(예순넷, '[전화]'.repeat(64));
  assert.equal(f(예순넷), 예순넷, '두 번 넣으면 달라진다');
  const 예순다섯 = f(마디.repeat(65));
  assert.ok(예순다섯.endsWith(마디), `65마디의 끝: ${예순다섯.slice(-40)}`);
  assert.equal(예순다섯, `${'[전화]'.repeat(64)}${마디}`);
});

test('성질 시험: 열쇠 낱말 · 구분 · 따옴표와 역빗금 조각 · 탐침을 품은 꼴을 고정 씨앗 난수로 섞은 글 3,000개에서, 가리기 한 번이 지울 범위(가릴범위) 안, 문맥 없이 범위를 내는 식(열쇠범위와 긴덩어리범위가 아닌 열하나) 하나하나가 낸 범위 안, 열쇠와 값 식이 낸 범위 가운데 값꼴식이 알아본 값의 시작에서 시작하지 않는 범위 안에 통째로 든 탐침은 비밀만지우기의 결과에 남지 않고, 두 번 넣어도 같으며, 줄바꿈 글자의 수와 차례가 원문과 같다', () => {
  const f = 회고.비밀만지우기;
  const 식들 = 회고.가리는식;
  assert.ok(Array.isArray(식들) && 식들.length > 0 && 식들.every((x) => typeof x === 'function'), '가리는식이 함수 배열이 아니다');
  // (ㄴ)의 식: 앞자리를 받는 열쇠범위와 다른 범위를 받는 긴덩어리범위를 뺀 열하나(값꼴식 여섯, 주소 열쇠, 메일 · 전화 둘 · 주민번호).
  // 넓게 읽는 그 둘은 다른 식이 알아본 값과 만나는 자리에서 그 값 너머를 읽지 않는다(도구 한번가리기의 「만나는 자리」).
  const 홀로식 = 식들.filter((식) => 식.name !== '열쇠범위' && 식.name !== '긴덩어리범위');
  assert.deepEqual([식들.length - 홀로식.length, 홀로식.length], [2, 11], '가리는식에서 열쇠범위 · 긴덩어리범위를 이름으로 가르지 못했다');
  const 값꼴 = 회고.값꼴식;
  assert.ok(Array.isArray(값꼴) && 값꼴.length === 6 && 값꼴.every((식) => 홀로식.includes(식)), '값꼴식이 가리는식 안의 식 여섯이 아니다');
  let 씨 = 20261205;
  const 난수 = () => { 씨 = (Math.imul(씨, 1103515245) + 12345) >>> 0; return 씨 / 4294967296; };
  const 고름 = (a) => a[Math.floor(난수() * a.length)];
  const 수 = (a, b) => a + Math.floor(난수() * (b - a + 1));
  // 탐침: 글마다 한 번만 나오는 낱말. 늘어나는 번호로 지어 서로 겹치지 않는다.
  let 번 = 0;
  const 탐침들 = [];
  const 심기 = (p) => { 탐침들.push(p); return p; };
  const 글자표 = 'bcdfghjkmnpqrstvwxz';
  const 낱말탐침 = () => {
    let n = 번++;
    let 꼬리 = '';
    for (let i = 0; i < 4; i += 1) { 꼬리 += 글자표[n % 글자표.length]; n = Math.floor(n / 글자표.length); }
    return 심기(`Tq${꼬리}Yw`);
  };
  const 숫자탐침 = () => { const n = 번++; return 심기(`5${String(n % 1000).padStart(3, '0')} 6${String(Math.floor(n / 1000) % 1000).padStart(3, '0')}`); };
  const 메일탐침 = () => { const n = String(번++).padStart(6, '0'); return 심기(`u${n}@ex${n}.com`); };
  const 열쇠 = [['pass', 'word'].join(''), 'token', 'pwd', '비밀번호', '암호', '토큰', 'MY_API_KEY', 'api_key', 'secret', 'passwd', '비번'];
  const 구분 = ['=', ':', ': ', ' = ', '="', "='", ' ', '는 '];
  const 따옴 = ['"', "'", '\\"', "\\'", "'\\''", '"\\""'];
  const 탐침꼴 = [
    () => `010 ${숫자탐침()}`,
    () => 메일탐침(),
    () => `비밀번호는 ${낱말탐침()}`,
    () => `비밀번호 ${낱말탐침()}`,
    () => `?token=${낱말탐침()}`,
    () => `bearer ${낱말탐침()}AbCdEfGh`,
    () => `${['s', 'k-'].join('')}${낱말탐침()}abcdefghijklmn`,
    () => 낱말탐침(),
  ];
  const 조각 = [
    () => 고름(열쇠), () => 고름(열쇠), () => 고름(구분), () => 고름(구분), () => 고름(따옴), () => 고름(따옴),
    () => 고름(탐침꼴)(), () => 고름(탐침꼴)(), () => 고름(탐침꼴)(),
    () => 고름([' ', ',', ';', '가', '다음', '\t', '[지움]', '\n', '\r\n', '\r', 줄끝, 문단끝]),
  ];
  const 줄바꿈만 = (s) => s.replace(new RegExp(`[^\\r\\n${줄끝}${문단끝}]`, 'g'), '');
  const 든다 = (범위, 자리, 길이) => 범위.some(([a, b]) => a <= 자리 && 자리 + 길이 <= b);
  // 가릴범위안 · 홀로식안 · 열쇠값안: (ㄱ) · (ㄴ) · (ㄷ)의 범위 안에 통째로 든 탐침 수. 건너뛴범위: (ㄷ)에서 시작이 값꼴식 범위의 시작이라
  // 보지 않은 열쇠와 값 식의 범위 수(그 열쇠의 값은 값꼴식이 지운 것까지라 범위의 뒤쪽이 남을 수 있다. 「만나는 자리」 1).
  const 셈 = { 탐침: 0, 가릴범위안: 0, 홀로식안: 0, 열쇠값안: 0, 건너뛴범위: 0, 홀로식마다: new Array(홀로식.length).fill(0) };
  const 틀림 = [];
  for (let i = 0; i < 3000; i += 1) {
    탐침들.length = 0;
    let s = '';
    for (let k = 수(2, 14); k > 0; k -= 1) s += 고름(조각)();
    // 모두 같은 글 s를 보고 낸 범위. (ㄱ) 가리기 한 번이 지울 범위. (ㄴ) 문맥 없이 범위를 내는 식마다의 범위.
    // (ㄷ) 열쇠와 값 식의 범위 가운데 시작이 값꼴식이 지울 자리(겹친 범위는 합친 것)의 시작이 아닌 것. 도구의 앞자리.값시작과 같은 셈이다.
    const 지울범위 = 회고.가릴범위(s);
    const 홀로범위들 = 홀로식.map((식) => 식(s));
    const 값꼴시작 = new Set();
    let 값꼴끝 = -1;
    for (const [a, b] of 값꼴.flatMap((식) => 식(s)).sort((x, y) => (x[0] - y[0]) || (y[1] - x[1]))) {
      if (a >= 값꼴끝) 값꼴시작.add(a);
      if (b > 값꼴끝) 값꼴끝 = b;
    }
    const 열쇠값 = 회고.열쇠값범위(s);
    const 볼열쇠값 = 열쇠값.filter(([a]) => !값꼴시작.has(a));
    셈.건너뛴범위 += 열쇠값.length - 볼열쇠값.length;
    const 한 = f(s);
    if (f(한) !== 한) 틀림.push(`두 번 넣으면 달라진다: ${JSON.stringify(s)}`);
    if (줄바꿈만(한) !== 줄바꿈만(s)) 틀림.push(`줄바꿈 글자가 달라졌다: ${JSON.stringify(s)} → ${JSON.stringify(한)}`);
    for (const p of 탐침들) {
      const 자리 = s.indexOf(p);
      assert.ok(자리 >= 0 && s.indexOf(p, 자리 + 1) < 0, `탐침 ${p}이 글에 한 번만 있지 않다: ${JSON.stringify(s)}`);
      셈.탐침 += 1;
      const 남음 = 한.includes(p);
      const 보기 = `${JSON.stringify(s)} → ${JSON.stringify(한)}`;
      if (든다(지울범위, 자리, p.length)) {
        셈.가릴범위안 += 1;
        if (남음) 틀림.push(`(ㄱ) 가릴범위 안의 탐침 ${p}이 남았다: ${보기}`);
      }
      const 품은식 = [];
      홀로범위들.forEach((범위, j) => {
        if (든다(범위, 자리, p.length)) { 품은식.push(j); 셈.홀로식마다[j] += 1; }
      });
      if (품은식.length) {
        셈.홀로식안 += 1;
        if (남음) 틀림.push(`(ㄴ) 식 ${품은식.join(', ')}번이 낸 범위 안의 탐침 ${p}이 남았다: ${보기}`);
      }
      if (든다(볼열쇠값, 자리, p.length)) {
        셈.열쇠값안 += 1;
        if (남음) 틀림.push(`(ㄷ) 열쇠와 값 식이 낸 범위 안의 탐침 ${p}이 남았다: ${보기}`);
      }
    }
  }
  assert.deepEqual(틀림.slice(0, 5), [], `어긋난 것 ${틀림.length}개`);
  // 재료가 한쪽으로 쏠리지 않았는지: 가릴범위 안에 든 탐침이 넉넉하고, (ㄴ) · (ㄷ)도 저마다 탐침을 넉넉히 품었으며, (ㄷ)의 예외 길
  // (시작이 값꼴식 범위의 시작이라 건너뛴 범위)도 실제로 밟혔다. 재료가 닿는 식은 (ㄴ)의 키 머리 · bearer · 주소 열쇠 · 메일 ·
  // 휴대전화 다섯과 (ㄷ)의 열쇠와 값 식, 모두 여섯이다(앞 판의 일곱 가운데 긴 덩어리 식은 다른 식의 범위 밖 조각만 보게 되어
  // 따로 세지 않고 (ㄱ)에 든다).
  assert.ok(셈.가릴범위안 > 3000, `가릴범위 안에 든 탐침이 ${셈.가릴범위안}개뿐이다(탐침 ${셈.탐침}개)`);
  assert.ok(셈.홀로식안 > 2000 && 셈.열쇠값안 > 500, `(ㄴ) · (ㄷ)의 범위 안에 든 탐침이 적다: ${JSON.stringify(셈)}`);
  assert.ok(셈.건너뛴범위 > 0, '(ㄷ)에서 시작이 값꼴식 범위의 시작이라 건너뛴 범위가 없다');
  const 품은식수 = 셈.홀로식마다.filter((n) => n > 0).length + (셈.열쇠값안 > 0 ? 1 : 0);
  assert.ok(품은식수 >= 6, `탐침을 품은 식이 적다: ${JSON.stringify(셈)}`);
});

test('비밀만지우기는 이어 붙인 따옴표 조각 · 열쇠 겹침 · 메일 · JSON 칸이 길게 이어진 글에서도 길이에 비례해 끝난다(20만 자 안팎 글마다 10초 안)', () => {
  const f = 회고.비밀만지우기;
  const n = 200000;
  const 되풀이 = (s, 앞 = '') => `${앞}${s.repeat(Math.ceil((n - 앞.length) / s.length))}`;
  const 글들 = {
    'token= 뒤에 역빗금 따옴표 쌍으로 이은 조각': 되풀이("'a'\\''", 'token='),
    "token='x'\\'' 되풀이": 되풀이("token='x'\\''"),
    '비밀번호 password 되풀이': 되풀이('비밀번호 password '),
    '메일 되풀이': 되풀이('a@b.co '),
    'password="a token=" b 되풀이': 되풀이('password="a token=" b '),
    'JSON 열쇠 뒤 칸 되풀이': 되풀이('"x": "y", ', '{"password": '),
  };
  for (const [이름, s] of Object.entries(글들)) {
    assert.ok(s.length >= n && s.length < n + 64, `${이름}: 길이 ${s.length}`);
    const 처음 = process.hrtime.bigint();
    const 나온 = f(s);
    const ms = Number(process.hrtime.bigint() - 처음) / 1e6;
    assert.ok(ms < 10000, `${이름}: ${Math.round(ms)}ms`);
    assert.ok(typeof 나온 === 'string' && 나온.length > 0, 이름);
  }
});

/**
 * 자리에 대상 폴더를 가리키는 폴더 정션을 만들고 대상을 지워 끊는다(Windows에서 권한 없이 만든다). 정션을 만들 수 없으면 시험을
 * 건너뛰고 false를 준다.
 */
function 끊긴정션(t, 대상, 자리) {
  fs.mkdirSync(대상, { recursive: true });
  fs.mkdirSync(path.dirname(자리), { recursive: true });
  try {
    fs.symlinkSync(대상, 자리, 'junction');
  } catch (e) {
    t.skip(`정션을 만들 수 없음: ${e.code}`);
    return false;
  }
  fs.rmSync(대상, { recursive: true, force: true });
  return true;
}

test('기록목록은 규칙에 맞는 이름의 끊긴 폴더 정션을 못오름에 그 자리와 까닭 ENOENT로 담고 옆의 멀쩡한 폴더의 기록은 그대로 올리며, 셋째 인자 없이 불러도 목록이 같고 던지지 않고, 기록 뿌리 자체가 끊긴 정션이면 그 뿌리를 까닭 ENOENT로 담는다', (t) => {
  const 임시 = 임시폴더(t, 'unlisted-junction');
  const 뿌리 = path.join(임시, 'projects');
  const 가 = 기록짓기('f1f1f101-0000-0000-0000-000000000000', Date.now() - 3 * 3600000);
  가.사람(0, '멀쩡한 폴더의 말');
  const 가경로 = 가.쓰기(뿌리);
  const 정션 = path.join(뿌리, `${접두}--claude-worktrees-gone`);
  if (!끊긴정션(t, path.join(임시, 'history', 'gone'), 정션)) return;
  const 못오름 = [];
  const 목록 = 회고.기록목록(뿌리, 규칙, 못오름);
  assert.deepEqual(못오름, [{ 자리: 정션, 까닭: 'ENOENT' }]);
  assert.deepEqual(목록.map((x) => x.경로), [가경로]);
  // 셋째 인자를 주지 않아도 목록은 같고 던지지 않는다.
  assert.deepEqual(회고.기록목록(뿌리, 규칙), 목록);

  const 끊긴뿌리 = path.join(임시, 'projects-link');
  if (!끊긴정션(t, path.join(임시, 'history', 'root'), 끊긴뿌리)) return;
  const 뿌리못오름 = [];
  assert.deepEqual(회고.기록목록(끊긴뿌리, 규칙, 뿌리못오름), []);
  assert.deepEqual(뿌리못오름, [{ 자리: 끊긴뿌리, 까닭: 'ENOENT' }]);
});

test('기록목록은 열지 못한 폴더(readdirSync가 EACCES)를 그 폴더와 까닭 EACCES로, 크기를 읽지 못한 기록(statSync가 EIO)을 그 기록 경로와 까닭 EIO로 못오름에 담고, 그 기록은 목록에 올리지 않는다', (t) => {
  const 임시 = 임시폴더(t, 'unlisted-errors');
  const 뿌리 = path.join(임시, 'projects');
  const 시작 = Date.now() - 3 * 3600000;
  const 가 = 기록짓기('f1f1f111-0000-0000-0000-000000000000', 시작);
  가.사람(0, '가의 말');
  const 가경로 = 가.쓰기(뿌리);
  const 나 = 기록짓기('f1f1f112-0000-0000-0000-000000000000', 시작);
  나.사람(0, '나의 말');
  const 나경로 = 나.쓰기(뿌리, `${접두}-blocked`);
  const 막을폴더 = path.dirname(나경로);
  assert.deepEqual(회고.기록목록(뿌리, 규칙).map((x) => x.경로).sort(), [가경로, 나경로].sort(), '막기 전에 두 기록이 목록에 오르지 않는다');

  const 열기 = 함수감싸기(t, 'readdirSync', (p) => 같은자리(p, 막을폴더), () => 막힘오류('EACCES', 'scandir', 막을폴더));
  const 못오름 = [];
  const 목록 = 회고.기록목록(뿌리, 규칙, 못오름);
  열기.되돌리기();
  assert.equal(열기.던짐.length, 1);
  assert.deepEqual(못오름, [{ 자리: 막을폴더, 까닭: 'EACCES' }]);
  assert.deepEqual(목록.map((x) => x.경로), [가경로]);

  const 크기 = 함수감싸기(t, 'statSync', (p) => 같은자리(p, 나경로), () => 막힘오류('EIO', 'stat', 나경로));
  const 못오름2 = [];
  const 목록2 = 회고.기록목록(뿌리, 규칙, 못오름2);
  크기.되돌리기();
  assert.equal(크기.던짐.length, 1);
  assert.deepEqual(못오름2, [{ 자리: 나경로, 까닭: 'EIO' }]);
  assert.deepEqual(목록2.map((x) => x.경로), [가경로]);
});

test('기록목록은 이름까지 사라진 것은 못오름에 담지 않는다: 기록 뿌리가 아예 없으면 못오름도 목록도 비고, 목록을 읽은 뒤 지워진 기록(statSync 앞에서 지우고 ENOENT)도 담지 않는다', (t) => {
  const 임시 = 임시폴더(t, 'unlisted-gone');
  const 없는뿌리못오름 = [];
  assert.deepEqual(회고.기록목록(path.join(임시, 'none'), 규칙, 없는뿌리못오름), []);
  assert.deepEqual(없는뿌리못오름, []);

  const 뿌리 = path.join(임시, 'projects');
  const 시작 = Date.now() - 3 * 3600000;
  const 가 = 기록짓기('f1f1f121-0000-0000-0000-000000000000', 시작);
  가.사람(0, '가의 말');
  const 가경로 = 가.쓰기(뿌리);
  const 나 = 기록짓기('f1f1f122-0000-0000-0000-000000000000', 시작);
  나.사람(0, '나의 말');
  const 나경로 = 나.쓰기(뿌리);
  // 목록을 읽은 뒤 크기를 읽기 직전에 그 기록이 지워진 것처럼: 실제로 지운 뒤 ENOENT를 던진다.
  const 크기 = 함수감싸기(t, 'statSync', (p) => 같은자리(p, 나경로), (n, p) => {
    fs.unlinkSync(p);
    return 막힘오류('ENOENT', 'stat', p);
  });
  const 못오름 = [];
  const 목록 = 회고.기록목록(뿌리, 규칙, 못오름);
  크기.되돌리기();
  assert.deepEqual([크기.던짐.length, fs.existsSync(나경로)], [1, false]);
  assert.deepEqual(못오름, []);
  assert.deepEqual(목록.map((x) => x.경로), [가경로]);
});

test('대기는 목록에 올리지 못한 자리를 못오름과 드러냄.못오름에 세고, 조용 0으로 불러도 모르는종류근거를 온전하지 않다고 보아(목록에못오른자리 1) 모르는 종류의 자리를 내지 않으며, 끊긴 정션을 지우고 다시 부르면 온전이 참이고 자리가 나온다', (t) => {
  const 임시 = 임시폴더(t, 'unknown-evidence-unlisted');
  const 뿌리 = path.join(임시, 'projects');
  const 진행경로 = path.join(임시, 'state', '진행.json');
  const 가경로 = 낯선종류기록(뿌리, 'e6e6e641-0000-0000-0000-000000000000', Date.now() - 9 * 3600000, ['radar-kind']);
  const 정션 = path.join(뿌리, `${접두}--claude-worktrees-gone`);
  if (!끊긴정션(t, path.join(임시, 'history', 'gone'), 정션)) return;
  const 옵션 = 기본옵션(뿌리, 진행경로, { 일꾼: 0, 근거다시훑기: true });
  const r = 회고.대기(옵션);
  assert.equal(r.못오름.length, 1);
  assert.deepEqual(r.못오름, [{ 자리: 정션, 까닭: 'ENOENT' }]);
  assert.equal(r.드러냄.못오름, 1);
  assert.deepEqual(r.모르는종류근거, { 온전: false, 조용하지않은기록: 0, 못읽은기록: 0, 목록에못오른자리: 1, 일수: 14, 캐시로이은기록: 0 });
  assert.deepEqual(r.모르는종류, [{ 까닭: '종류', 이름: 'radar-kind', 줄: 1, 세션: 1, 자리: null }]);
  assert.ok(r.모르는종류.length > 0 && r.모르는종류.every((x) => x.자리 === null), '근거가 온전하지 않은데 자리가 나왔다');

  // 끊긴 정션을 지우면 목록에 올리지 못한 자리가 없어 근거가 온전하다.
  fs.rmSync(정션, { recursive: true, force: true });
  assert.throws(() => fs.lstatSync(정션), { code: 'ENOENT' }, '끊긴 정션이 지워지지 않았다');
  const 다시 = 회고.대기(옵션);
  assert.deepEqual([다시.못오름, 다시.드러냄.못오름], [[], 0]);
  assert.deepEqual(다시.모르는종류근거, { 온전: true, 조용하지않은기록: 0, 못읽은기록: 0, 목록에못오른자리: 0, 일수: 14, 캐시로이은기록: 0 });
  assert.deepEqual(다시.모르는종류, [{ 까닭: '종류', 이름: 'radar-kind', 줄: 1, 세션: 1, 자리: [{ 기록: 가경로, 바이트: 종류줄자리(가경로, 'radar-kind') }] }]);
});

test('CLI 대기는 목록에 올리지 못한 자리를 합계 아래 「목록에 올리지 못한 자리 N곳(까닭 이름과 수) · 그 자리의 기록은 위 셈에 없습니다」 줄로 드러내고, --json에는 못오름 배열이 있다', (t) => {
  const 임시 = 임시폴더(t, 'unlisted-cli');
  const 뿌리 = path.join(임시, 'projects');
  const 진행경로 = path.join(임시, 'state', '진행.json');
  const 폴더 = 기록폴더;
  const 가 = 기록짓기('f1f1f131-0000-0000-0000-000000000000', Date.now() - 9 * 3600000);
  가.사람(0, '조용한 기록의 말');
  const 때 = new Date(Date.now() - 7 * 3600000);
  fs.utimesSync(가.쓰기(뿌리, 폴더), 때, 때);
  const 정션 = path.join(뿌리, `${폴더}--claude-worktrees-gone`);
  if (!끊긴정션(t, path.join(임시, 'history', 'gone'), 정션)) return;
  const 돌림 = 가짜환경(뿌리, 진행경로);

  const 글 = 돌림('대기');
  assert.equal(글.status, 0, 글.stderr);
  const 줄들 = 글.stdout.split(/\r?\n/).filter((x) => x.startsWith('  목록에 올리지 못한 자리 1곳(ENOENT'));
  assert.equal(줄들.length, 1, 글.stdout);
  assert.ok(줄들[0].endsWith('그 자리의 기록은 위 셈에 없습니다'), 줄들[0]);
  assert.equal(줄들[0], '  목록에 올리지 못한 자리 1곳(ENOENT 1) · 그 자리의 기록은 위 셈에 없습니다');

  const 제이슨 = 돌림('대기', '--json');
  assert.equal(제이슨.status, 0, 제이슨.stderr);
  const r = JSON.parse(제이슨.stdout);
  assert.ok(Array.isArray(r.못오름), '--json에 못오름 배열이 없다');
  assert.deepEqual(r.못오름, [{ 자리: 정션, 까닭: 'ENOENT' }]);
  assert.equal(r.드러냄.못오름, 1);
});

// ── 열하나째 판 덧붙임 셋: 따옴표로 싼 명령 안의 열쇠, 키 꼴이 밑줄로 줄줄이 붙은 글의 시간 ─────────────

test('비밀만지우기는 열쇠의 따옴표 값을 닫는 따옴표에서 끝내고 그 뒤의 따옴표를 값으로 잇지 않아, 따옴표로 싼 글 안의 열쇠에서 명령 뒤에 적은 말씀이 남고(큰따옴표 안의 작은따옴표 값, 작은따옴표 안의 큰따옴표 값, 한 줄 JSON 안의 명령, 같은 따옴표로 겹쳐 싼 글, 역빗금 따옴표나 짝 없는 따옴표가 앞에 든 줄), 발췌에도 그 말씀이 남으며, 닫는 따옴표 뒤에 이어 붙인 조각은 한계로 남고, 이어 붙인 조각이 80만 개여도 느려지지 않는다(셋째 검수 GA2 · GA4)', (t) => {
  const 역 = '\\';
  const 값 = (n) => 비밀표(0x800 + n);
  // 셋째 검수 GA2의 글. 열째 판은 닫는 따옴표 뒤의 따옴표 조각을 값으로 이어 읽으면서, 열쇠 앞의 따옴표 수로 「열쇠가 열린 따옴표
  // 안에 있는가」를 갈랐다. 역빗금 따옴표까지 세어 명령을 닫는 따옴표를 값의 다음 조각으로 읽었고 「재시작하지 말고」가 지워졌다.
  const 검수글 = `bash -c "echo '${역}"'; export DB_PASSWORD='${값(28)}'" 재시작하지 말고 "원인"만 봐 줘`;
  const 검수글나올 = `bash -c "echo '${역}"'; export DB_PASSWORD=[지움]" 재시작하지 말고 "원인"만 봐 줘`;
  const 표 = [
    [검수글, 검수글나올],
    // 같은 갈래: 열쇠 앞에 짝 없는 따옴표(인치 표시)나 역빗금 작은따옴표가 있는 줄.
    [`15" 모니터에서 ssh prod "export DB_PASSWORD='${값(29)}'" 이렇게 했는데 "permission denied"가 떠`, '15" 모니터에서 ssh prod "export DB_PASSWORD=[지움]" 이렇게 했는데 "permission denied"가 떠'],
    [`sh -c 'echo "${역}'"; export HF_TOKEN="${값(30)}"' 그대로 두고 '원인'만 봐 줘`, `sh -c 'echo "${역}'"; export HF_TOKEN=[지움]' 그대로 두고 '원인'만 봐 줘`],
    // 열째 판의 첫 커밋은 값 바로 뒤의 바깥 따옴표를 이어 붙인 조각을 여는 따옴표로 읽어, 그 줄의 다음 따옴표까지(명령 뒤의 말씀)를 지웠다.
    [`ssh prod "export DB_PASSWORD='${값(1)}'" 이렇게 실행했는데 에러가 나. 로그에는 "permission denied"라고 떠`,
      'ssh prod "export DB_PASSWORD=[지움]" 이렇게 실행했는데 에러가 나. 로그에는 "permission denied"라고 떠'],
    [`echo 'export HF_TOKEN="${값(2)}"' >> ~/.bashrc 하고 'source ~/.bashrc' 해줘`, "echo 'export HF_TOKEN=[지움]' >> ~/.bashrc 하고 'source ~/.bashrc' 해줘"],
    [`{"command":"export TOKEN='${값(3)}'","description":"토큰 설정"}`, '{"command":"export TOKEN=[지움]","description":"토큰 설정"}'],
    [`cursor.execute("UPDATE users SET password='${값(4)}'"); print("완료")`, 'cursor.execute("UPDATE users SET password=[지움]"); print("완료")'],
    [`"비밀번호='${값(5)}'"라고 적었는데 "로그인 실패"가 떠`, '"비밀번호=[지움]"라고 적었는데 "로그인 실패"가 떠'],
    // 같은 종류의 따옴표로 겹쳐 싼 글.
    [`"password="${값(6)}"" 라고 했는데 "실패"가 떠`, '"password=[지움]" 라고 했는데 "실패"가 떠'],
  ];
  assert.deepEqual(가리기표틀림(표), []);
  for (const [넣을] of 표) {
    const 남은 = 비밀표꼴.exec(회고.비밀만지우기(넣을));
    assert.ok(!남은, `${JSON.stringify(넣을)}: 값 ${남은 && 남은[0]}이 남았다`);
  }
  // 열쇠와 값 식이 낸 범위도 값의 닫는 따옴표에서 끝난다(바깥 따옴표는 범위 밖이다).
  for (const 글 of [검수글, `ssh prod "export DB_PASSWORD='${값(27)}'" 다음 "말씀"`]) {
    const 여는 = 글.indexOf("'", 글.indexOf('PASSWORD='));
    assert.deepEqual(회고.열쇠값범위(글), [[여는, 글.indexOf("'", 여는 + 1) + 1]], JSON.stringify(글));
  }

  // 한계(도구 머리 주석): 닫는 따옴표 바로 뒤에 이어 붙인 따옴표 조각은 값으로 잇지 않아 남는다. 그 따옴표가 값을 잇는 것인지 값을 싼
  // 바깥 글을 닫는 것인지 글만 보고 가를 수 없어 말씀이 지워지지 않는 쪽을 골랐다(아홉째 판까지와 같은 읽기다). 남는 꼴을 글자 그대로
  // 적어 둔다.
  assert.deepEqual(가리기표틀림([
    // 따옴표를 겹쳐 적어 따옴표 글자를 나타낸 값.
    [`password: '${값(7)}''${값(8)} ${값(9)}' 끝`, `password: [지움]'${값(8)} ${값(9)}' 끝`],
    [`password="${값(10)} ""${값(11)} ${값(12)}"" ${값(13)}" 끝`, `password=[지움]"${값(11)} ${값(12)}"" ${값(13)}" 끝`],
    [`{"password":"${값(14)}""${값(15)} ${값(16)}"}`, `{"password":[지움]"${값(15)} ${값(16)}"}`],
    // 세 겹 따옴표 값(첫 따옴표 쌍을 빈 값으로 읽는다).
    [`password = """${값(17)} ${값(18)} ${값(19)}""" 끝`, `password = [지움]"${값(17)} ${값(18)} ${값(19)}""" 끝`],
    // 셸에서 이어 붙인 조각과 역빗금 + 따옴표 쌍.
    [`--password='${값(20)} ${값(21)}'"${값(22)} ${값(23)}" --next`, `--password=[지움]"${값(22)} ${값(23)}" --next`],
    [`mysql --password='ab'${역}''${값(24)}' -e "select 1"`, `mysql --password=[지움]${역}''${값(24)}' -e "select 1"`],
    [`password="ab"${역}""${값(25)}"`, `password=[지움]${역}""${값(25)}"`],
    [`bash -c "mysql --password='${값(26)}'${역}''${값(31)} ${값(32)}' -e x" 하고 "끝" 봐줘`, `bash -c "mysql --password=[지움]${역}''${값(31)} ${값(32)}' -e x" 하고 "끝" 봐줘`],
    // 같은 줄의 앞에 짝 없는 따옴표가 있어도 같다.
    [`그는 "이렇게 말했다 password='${값(33)}'"${값(34)}" 끝`, `그는 "이렇게 말했다 password=[지움]"${값(34)}" 끝`],
  ]), []);

  // 검수의 글이 말씀에 든 기록을 뽑으면 발췌에 명령 뒤의 말씀이 남고 값은 남지 않는다.
  const 임시 = 임시폴더(t, 'quoted-command');
  const 뿌리 = path.join(임시, 'projects');
  const 진행경로 = path.join(임시, 'state', '진행.json');
  const s = 기록짓기('b2b2b203-0000-0000-0000-000000000000', Date.now() - 3 * 3600000);
  s.글(0, '안내입니다.');
  s.사람(1, 검수글);
  s.글(2, '확인했습니다.');
  s.쓰기(뿌리);
  const 뽑음 = 회고.뽑기({ ...기본옵션(뿌리, 진행경로), 세션들: ['b2b2b203'], 출력: path.join(임시, 'out') });
  const 발췌 = fs.readFileSync(path.join(뽑음.출력, 뽑음.세션[0].발췌[0].이름), 'utf8');
  const 남은값 = 비밀표꼴.exec(발췌);
  assert.ok(!남은값, 남은값 ? `발췌에 값이 남았다: …${발췌.slice(Math.max(0, 남은값.index - 60), 남은값.index + 20)}…` : '');
  assert.ok(발췌.includes(`> ${검수글나올}\n`), '발췌에 명령 뒤의 말씀(「재시작하지 말고」)이 남지 않았다');

  // 셋째 검수 GA4: 열째 판은 이어 붙인 조각마다 열쇠 머리를 처음부터 다시 훑어, 열쇠 뒤 빈칸 40만 개와 빈 따옴표 쌍 40만 개에 이
  // PC에서 12.7초가 걸렸다(머리 길이와 조각 수의 곱). 빠른 PC에서도 그 판이 10초 한도 안에 들지 않게 두 배 길이로 잰다(네 배 걸린다).
  const 개수 = 800000;
  const 긴글 = `password=${' '.repeat(개수)}${"''".repeat(개수)}`;
  const 처음 = process.hrtime.bigint();
  const 나온 = 회고.비밀만지우기(긴글);
  const ms = Number(process.hrtime.bigint() - 처음) / 1e6;
  assert.ok(ms < 10000, `열쇠 뒤 빈칸 ${개수}개와 빈 따옴표 쌍 ${개수}개: ${Math.round(ms)}ms`);
  // 글이 수백만 자라 실패 글에 통째로 찍히지 않게 길이만 알린다.
  assert.ok(나온 === `password=${' '.repeat(개수)}[지움]${"''".repeat(개수 - 1)}`, `나온 글이 기대와 다르다(나온 길이 ${나온.length})`);
});

test('비밀만지우기는 키 꼴 값이 밑줄로 줄줄이 붙은 글에서도 길이에 비례해 끝나고(100만 자에 10초 안. 붙여 쓴 열쇠를 영문자 · 밑줄 묶음마다 한 번만 통째로 맞춰 본다), 같은 묶음의 뒤 자리에 붙여 쓴 pwd · api키 열쇠와 앞 글자가 한글인 묶음 끝의 영문 열쇠도 그대로 읽는다', () => {
  const f = 회고.비밀만지우기;
  const 가짜키1 = 이음('AK', 'IA', 'ABCDEFGHIJKLMNOP');
  const 가짜키2 = 이음('AK', 'IA', 'QRSTUVWXYZABCDEF');
  // 같은 영문자 · 밑줄 묶음 안에 값이 끝나는 자리가 둘이다(첫 키 뒤의 밑줄, 둘째 키 뒤의 소문자). 둘째 자리의 pwd · api키 열쇠는 앞
  // 글자가 영문자라 보통 열쇠로는 읽히지 않고, 붙여 쓴 열쇠로만 읽힌다.
  const 표 = [
    [`${가짜키1}_${가짜키2}pwd=Zq12x9 뒤`, '[지움]_[지움]pwd=[지움] 뒤'],
    [`${가짜키1}_${가짜키2}api키: Zq12x9 뒤`, '[지움]_[지움]api키: [지움] 뒤'],
    [`${가짜키1}_${가짜키2}_x 뒤`, '[지움]_[지움]_x 뒤'],
    [`가${가짜키1}token=Zq12x9 뒤`, '가[지움]token=[지움] 뒤'],
    [`가${가짜키1}_${가짜키2}api-key: Zq12x9 뒤`, '가[지움]_[지움]api-key: [지움] 뒤'],
    [`${가짜gh}_${가짜gh}토큰: Zq12x9 뒤`, '[지움]_[지움]토큰: [지움] 뒤'],
  ];
  assert.deepEqual(가리기표틀림(표), []);
  // 12-04에 이 PC에서 잰 값: 자리마다 통째로 맞춰 보던 판은 100만 자에 50초(40만 자에 10초), 지금 판은 0.2초 안이다.
  const n = 1000000;
  const 마디들 = { 'AKIA 꼴': `${가짜키1}_`, 'hf_ 꼴': `${이음('h', 'f_', 'abcdefghijklmnopqrstuv')}_`, 'ghp_ 꼴': `${이음('gh', 'p_', 'abcdefghijklmnopqr')}_` };
  for (const [이름, 마디] of Object.entries(마디들)) {
    const s = 마디.repeat(Math.ceil(n / 마디.length));
    const 처음 = process.hrtime.bigint();
    const 나온 = f(s);
    const ms = Number(process.hrtime.bigint() - 처음) / 1e6;
    assert.ok(ms < 10000, `${이름}: ${Math.round(ms)}ms`);
    assert.ok(나온 === '[지움]_'.repeat(Math.ceil(n / 마디.length)), `${이름}: 나온 글이 기대와 다르다(길이 ${나온.length}, 앞 40자 ${JSON.stringify(나온.slice(0, 40))})`);
  }
});

// ── 물음에 직접 적으신 답(오리진 판 261203-ALL-retro-tool-result-speech, 시험 계획 열 갈래와 설계 검토 P3 ①) ──────────────

/** 물음 도구의 답이 든 사용자 줄(앱이 적는 꼴: origin 없음, 도구 결과 블록, 맨 위 toolUseResult에 questions와 answers). */
function 물음줄(s, 분, questions, answers, 덧 = {}) {
  const tur = { questions, ...(answers === undefined ? {} : { answers }), ...(덧.결과덧 || {}) };
  const o = {
    parentUuid: 'p', isSidechain: Boolean(덧.곁가지), promptId: 'q', type: 'user',
    message: { role: 'user', content: [{ tool_use_id: 'ask1', type: 'tool_result', content: 'User has answered your questions.' }] },
    uuid: `ask-${s.줄들.length}`, timestamp: new Date(덧.기준ms + 분 * 60000).toISOString(), toolUseResult: tur,
    userType: 'external', cwd: 'C:\\fake\\SYNK-appsscript', sessionId: 'x', ...(덧.줄덧 || {}),
  };
  s.줄들.push(JSON.stringify(o));
}
const 물음 = (글, ...보기) => ({ question: 글, header: '물음', options: 보기.map((label) => ({ label, description: '설명' })), multiSelect: false });

/** 안내 · 물음 부름 · 물음답 줄 · 답으로 된 세션을 쓴다. CLI로 돌릴 세션은 덧.폴더에 이 저장소의 프로젝트 폴더 이름을 준다. */
function 물음세션(뿌리, id, 기준ms, questions, answers, 덧 = {}) {
  const s = 기록짓기(id, 기준ms);
  s.글(0, '두 길 가운데 고르실 것을 여쭙겠습니다.');
  s.부름(1, 'ask1', 'AskUserQuestion', { questions });
  물음줄(s, 2, questions, answers, { 기준ms, ...덧 });
  s.글(3, '말씀대로 반영했습니다.');
  s.부름(4, 'e1', 'Edit', { file_path: 'C:\\fake\\SYNK-appsscript\\tools\\a.js', old_string: 'a', new_string: 'b' });
  return s.쓰기(뿌리, 덧.폴더 || 접두);
}
// CLI가 읽는 폴더(기록폴더)에 둔 세션을 함수로도 같은 폴더에서 읽는 규칙.
const CLI규칙 = { 접두: [기록폴더], 꼴: [] };

function 발췌글(r) {
  return r.세션.flatMap((x) => x.발췌.map((f) => fs.readFileSync(path.join(r.출력, f.이름), 'utf8'))).join('\n');
}

test('물음답 1: 보기에 없는 답 하나가 든 줄은 대기의 사람 말 1이고, 발췌에 「물음에 적으신 답」 절 하나와 그 안의 물음 · 보기 · 답이 실린다', (t) => {
  const 임시 = 임시폴더(t, 'ask-direct');
  const 뿌리 = path.join(임시, 'projects');
  const 진행경로 = path.join(임시, 'state', '진행.json');
  const qs = [물음('어느 색으로 할까요?', '파랑', '빨강')];
  물음세션(뿌리, 'a5a5a501-0000-0000-0000-000000000000', Date.now() - 3 * 3600000, qs, { '어느 색으로 할까요?': '둘 다 말고 초록으로 해 줘' });
  const 옵션 = 기본옵션(뿌리, 진행경로);
  const 대 = 회고.대기(옵션);
  assert.deepEqual([대.세션[0].사람말수, 대.세션[0].물음답수, 대.세션[0].무인, 대.세션[0].직접답수, 대.세션[0].고른답수], [1, 1, false, 1, 0]);
  assert.deepEqual([대.드러냄.표식.말씀, 대.드러냄.표식.수, 대.드러냄.표식.물음답, 대.드러냄.표식.고른답, 대.드러냄.표식.최근], [0, 0, 1, 0, null]);
  const r = 회고.뽑기({ ...옵션, 세션들: ['a5a5a501'], 출력: path.join(임시, 'out') });
  const 글 = 발췌글(r);
  assert.equal(r.세션[0].사람말수, 1);
  assert.equal((글.match(/^## \d+\/\d+ /gm) || []).length, 1);
  assert.equal((글.match(/^\*\*물음에 적으신 답\*\*$/gm) || []).length, 1);
  assert.ok(!글.includes('**사람 말**'), '물음답 절에 사람 말 소제목이 붙었다');
  for (const 조각 of ['> 어느 색으로 할까요?', '> - 파랑', '> - 빨강', '> 둘 다 말고 초록으로 해 줘']) assert.ok(글.includes(조각), `발췌에 ${조각}이 없다`);
  assert.ok(글.includes('> 두 길 가운데 고르실 것을 여쭙겠습니다.') && 글.includes('> 말씀대로 반영했습니다.'), '직전 · 직후 AI 글이 없다');
});

test('물음답 2: 보기 그대로 고르신 답만 든 줄(하나 고름의 글, 여럿 고름의 글 배열)은 발췌에 절이 없고 보기로 고르신 답으로 세어지며, 그 줄뿐인 세션은 무인이다', (t) => {
  const 임시 = 임시폴더(t, 'ask-picked');
  const 뿌리 = path.join(임시, 'projects');
  const 진행경로 = path.join(임시, 'state', '진행.json');
  const 시작 = Date.now() - 3 * 3600000;
  물음세션(뿌리, 'a5a5a511-0000-0000-0000-000000000000', 시작, [물음('하나만?', '가', '나')], { '하나만?': ' 가 ' }, { 폴더: 기록폴더 });
  const 여럿 = { ...물음('여럿?', '가', '나', '다'), multiSelect: true };
  물음세션(뿌리, 'a5a5a512-0000-0000-0000-000000000000', 시작, [여럿], { '여럿?': ['가', '다'] }, { 폴더: 기록폴더 });
  const 옵션 = 기본옵션(뿌리, 진행경로, { 폴더규칙: CLI규칙 });
  const { r: 대, 셈 } = 세셈(옵션);
  assert.deepEqual(셈, { a5a5a511: [0, 0, false, true], a5a5a512: [0, 0, false, true] });
  for (const x of 대.세션) assert.deepEqual([x.걸러냄, x.고른답수, x.직접답수, x.물음답수], [{ '고른 답': 1 }, 1, 0, 0]);
  assert.deepEqual([대.드러냄.표식.물음답, 대.드러냄.표식.고른답, 대.드러냄.표식.답대신, 대.드러냄.표식.수], [0, 2, 0, 0]);
  const r = 회고.뽑기({ ...옵션, 세션들: ['a5a5a511', 'a5a5a512'], 출력: path.join(임시, 'out') });
  assert.deepEqual(r.세션.map((x) => [x.사람말수, x.발췌.length]), [[0, 0], [0, 0]]);
  // 사람이 읽는 대기 출력에는 수만 나온다.
  const 글 = 가짜환경(뿌리, path.join(임시, 'state-cli', '진행.json'))('대기', '--조용', '0');
  assert.equal(글.status, 0, 글.stderr);
  assert.match(글.stdout, /^ {2}사람 표식 줄 0개\(.*\) · 가장 최근 없음 · 물음에 적으신 답 0 · 보기로 고르신 답 2$/m);
  for (const 글조각 of ['하나만?', '여럿?']) assert.ok(!글.stdout.includes(글조각));
});

test('물음답 3: 직접 적으신 답 하나뿐인 세션은 무인이 아니고, 마침 --무인 --실행이 넘기지 않아 진행 기록의 읽은 자리가 그대로다', (t) => {
  const 임시 = 임시폴더(t, 'ask-only');
  const 뿌리 = path.join(임시, 'projects');
  const 진행경로 = path.join(임시, 'state', '진행.json');
  물음세션(뿌리, 'a5a5a521-0000-0000-0000-000000000000', Date.now() - 3 * 3600000, [물음('이름은?', '가안', '나안')], { '이름은?': '두 안 모두 길어. 세 글자로 줄여' });
  const 옵션 = 기본옵션(뿌리, 진행경로);
  assert.deepEqual(회고.대기(옵션).세션.map((x) => [x.무인, x.사람말수]), [[false, 1]]);
  const 마 = 회고.마침({ ...옵션, 무인: true, 실행: true });
  assert.deepEqual(마.바꿈, []);
  assert.ok(!fs.existsSync(진행경로) || !Object.keys(JSON.parse(fs.readFileSync(진행경로, 'utf8')).파일 || {}).length, '읽은 자리가 옮겨졌다');
  assert.equal(회고.대기(옵션).세션[0].사람말수, 1);
});

test('물음답 4: 한 줄에 물음 셋(고름 둘, 직접 하나)이면 절 하나에 직접 적으신 답만 실리고 고르신 답은 수로만 적히며, 보기 이름과 직접 적으신 글이 섞인 배열 답은 통째로 직접 적으신 답이라 항목이 줄로 나뉘어 실린다', (t) => {
  const 임시 = 임시폴더(t, 'ask-mixed');
  const 뿌리 = path.join(임시, 'projects');
  const 진행경로 = path.join(임시, 'state', '진행.json');
  const 시작 = Date.now() - 3 * 3600000;
  const qs = [물음('첫 물음?', '고른보기하나', '안고른보기'), 물음('둘째 물음?', '고른보기둘', '또다른보기'), 물음('셋째 물음?', '보기셋')];
  물음세션(뿌리, 'a5a5a531-0000-0000-0000-000000000000', 시작, qs, { '첫 물음?': '고른보기하나', '둘째 물음?': '고른보기둘', '셋째 물음?': '보기 말고 이렇게 해' });
  const 여럿 = { ...물음('무엇을 넣을까요?', '표', '그림'), multiSelect: true };
  물음세션(뿌리, 'a5a5a532-0000-0000-0000-000000000000', 시작, [여럿], { '무엇을 넣을까요?': ['표', '설명 글도 한 줄'] });
  const 옵션 = 기본옵션(뿌리, 진행경로);
  const 대 = 회고.대기(옵션);
  const 줄 = (k) => 대.세션.find((x) => x.세션.startsWith(k));
  assert.deepEqual([줄('a5a5a531').사람말수, 줄('a5a5a531').직접답수, 줄('a5a5a531').고른답수], [1, 1, 2]);
  assert.deepEqual([줄('a5a5a532').사람말수, 줄('a5a5a532').직접답수, 줄('a5a5a532').고른답수], [1, 1, 0]);
  assert.deepEqual([대.드러냄.표식.물음답, 대.드러냄.표식.고른답], [2, 2]);
  const r = 회고.뽑기({ ...옵션, 세션들: ['a5a5a531'], 출력: path.join(임시, 'out1') });
  const 글 = 발췌글(r);
  assert.equal((글.match(/^## \d+\/\d+ /gm) || []).length, 1);
  assert.ok(글.includes('> 셋째 물음?') && 글.includes('> 보기 말고 이렇게 해'));
  assert.ok(글.includes('보기로 고르신 답 2개'));
  for (const 고른글 of ['첫 물음?', '고른보기하나', '둘째 물음?', '고른보기둘']) assert.ok(!글.includes(고른글), `고르신 답의 글 ${고른글}이 발췌에 실렸다`);
  const r2 = 회고.뽑기({ ...옵션, 세션들: ['a5a5a532'], 출력: path.join(임시, 'out2') });
  const 글2 = 발췌글(r2);
  assert.match(글2, /^적으신 답\n> - 표\n> - 설명 글도 한 줄$/m);
  assert.ok(!글2.includes('보기로 고르신 답'));
});

test('물음답 5: 앱의 자리 표시로 시작하는 답만 든 줄은 절이 되지 않고 걸러냄(답 대신)으로 세어지며, 답이 하나도 없는 줄(answers가 빈 객체)은 건너고 어디에도 세어지지 않는다', (t) => {
  const 임시 = 임시폴더(t, 'ask-placeholder');
  const 뿌리 = path.join(임시, 'projects');
  const 진행경로 = path.join(임시, 'state', '진행.json');
  const 시작 = Date.now() - 3 * 3600000;
  const 폴 = { 폴더: 기록폴더 };
  물음세션(뿌리, 'a5a5a541-0000-0000-0000-000000000000', 시작, [물음('갈까요?', '예', '아니오')], { '갈까요?': '[User did not answer this question and sent a message instead]' }, 폴);
  물음세션(뿌리, 'a5a5a542-0000-0000-0000-000000000000', 시작, [물음('갈까요?', '예', '아니오')], {}, 폴);
  물음세션(뿌리, 'a5a5a543-0000-0000-0000-000000000000', 시작, [], {}, 폴);
  const 옵션 = 기본옵션(뿌리, 진행경로, { 폴더규칙: CLI규칙 });
  const { r: 대, 셈 } = 세셈(옵션);
  assert.deepEqual(셈, { a5a5a541: [0, 0, false, true], a5a5a542: [0, 0, false, true], a5a5a543: [0, 0, false, true] });
  const 줄 = (k) => 대.세션.find((x) => x.세션.startsWith(k));
  assert.deepEqual([줄('a5a5a541').걸러냄, 줄('a5a5a541').답대신수, 줄('a5a5a541').고른답수], [{ '답 대신': 1 }, 1, 0]);
  for (const k of ['a5a5a542', 'a5a5a543']) assert.deepEqual([줄(k).걸러냄, 줄(k).답대신수, 줄(k).고른답수, 줄(k).직접답수], [{}, 0, 0, 0]);
  assert.deepEqual([대.드러냄.표식.물음답, 대.드러냄.표식.고른답, 대.드러냄.표식.답대신], [0, 0, 1]);
  const r = 회고.뽑기({ ...옵션, 세션들: ['a5a5a541'], 출력: path.join(임시, 'out') });
  assert.deepEqual([r.세션[0].사람말수, r.세션[0].발췌.length], [0, 0]);
  // 사람이 읽는 첫째 줄에 답 대신 말씀의 수도 보인다.
  const 글 = 가짜환경(뿌리, path.join(임시, 'state-cli', '진행.json'))('대기', '--조용', '0');
  assert.equal(글.status, 0, 글.stderr);
  assert.match(글.stdout, /^ {2}사람 표식 줄 0개\(.*\) · 가장 최근 없음 · 물음에 적으신 답 0 · 보기로 고르신 답 0 · 답 대신 말씀 1$/m);
});

test('물음답 6: 꼴이 어긋난 물음답 줄은 갈래마다 모르는 줄(꼴, toolUseResult)이 되어 세션이 막히고, 마침 --무인 --실행이 넘기지 않는다', (t) => {
  const 임시 = 임시폴더(t, 'ask-shape');
  const 뿌리 = path.join(임시, 'projects');
  const 진행경로 = path.join(임시, 'state', '진행.json');
  const 시작 = Date.now() - 3 * 3600000;
  const q = 물음('어느 쪽?', '가', '나');
  const 표 = [
    ['답이 수', [q], { '어느 쪽?': 3 }],
    ['답이 객체', [q], { '어느 쪽?': { label: '가' } }],
    ['배열에 글 아닌 항목', [q], { '어느 쪽?': ['가', 1] }],
    ['물음 꼴인데 answers 없음', [q], undefined],
    ['answers가 배열', [q], ['가']],
    ['물음 항목이 글', ['어느 쪽?'], { '어느 쪽?': '가' }],
    ['물음 글이 글 아님', [{ ...q, question: 7 }], { 7: '가' }],
    ['보기가 배열 아님', [{ ...q, options: '가,나' }], { '어느 쪽?': '가' }],
    ['보기 항목이 객체 아님', [{ ...q, options: ['가', '나'] }], { '어느 쪽?': '가' }],
    ['보기 이름이 글 아님', [{ ...q, options: [{ label: 1 }] }], { '어느 쪽?': '가' }],
    // 물음이 없는데 답이 있으면 답 없음으로 건너지 않는다(앱이 물음을 다른 칸으로 옮긴 날에 적으신 답을 놓치지 않게).
    ['물음 없이 직접 적은 답', [], { '질문': '직접 적은 답' }],
    ['물음 없이 answers가 배열', [], ['이상한꼴']],
  ];
  const 아이디 = (i) => `a5a5a6${String(i).padStart(2, '0')}-0000-0000-0000-000000000000`;
  표.forEach(([, qs, ans], i) => 물음세션(뿌리, 아이디(i), 시작, qs, ans));
  const 옵션 = 기본옵션(뿌리, 진행경로, { 일꾼: 0 });
  const { r: 대, 셈 } = 세셈(옵션);
  표.forEach(([차림], i) => {
    assert.deepEqual(셈[아이디(i).slice(0, 8)], [0, 1, true, false], 차림);
    assert.deepEqual(대.세션.find((x) => x.세션 === 아이디(i)).모름이름, [{ 까닭: '꼴', 이름: 'toolUseResult', 수: 1 }], 차림);
  });
  const 마 = 회고.마침({ ...옵션, 무인: true, 실행: true });
  assert.deepEqual(마.바꿈, []);
  assert.equal(마.건너뜀.length, 표.length);
  const r = 회고.뽑기({ ...옵션, 다음: 20, 출력: path.join(임시, 'out') });
  assert.equal(r.세션.length, 0);
  // 물음도 답도 없는 줄(answers 없음, 빈 객체)은 지금처럼 건넌다.
  const 바탕 = { parentUuid: 'p', isSidechain: false, type: 'user', message: { role: 'user', content: [{ tool_use_id: 't', type: 'tool_result', content: 'x' }] }, uuid: 'u', timestamp: new Date().toISOString() };
  for (const tur of [{ questions: [] }, { questions: [], answers: undefined }, { questions: [], answers: {} }]) {
    assert.equal(회고.줄판정({ ...바탕, toolUseResult: tur }).종류, '건넘', JSON.stringify(tur));
  }
  for (const answers of [{ '질문': '직접 적은 답' }, ['이상한꼴'], '글', null]) {
    const 판 = 회고.줄판정({ ...바탕, toolUseResult: { questions: [], answers } });
    assert.deepEqual([판.종류, 판.까닭, 판.이름], ['모름', '꼴', 'toolUseResult'], JSON.stringify(answers));
  }
});

test('물음답 7: 곁가지 줄의 물음답과 toolUseResult에 다른 도구의 결과(stdout)가 든 줄은 지금처럼 건넌다', () => {
  const ts = new Date().toISOString();
  const 바탕 = { parentUuid: 'p', type: 'user', message: { role: 'user', content: [{ tool_use_id: 't', type: 'tool_result', content: 'x' }] }, uuid: 'u', timestamp: ts };
  const 곁 = { ...바탕, isSidechain: true, toolUseResult: { questions: [물음('곁?', '가')], answers: { '곁?': '직접 쓴 글' } } };
  const 다른 = { ...바탕, isSidechain: false, toolUseResult: { stdout: '어느 쪽?="가 쪽"', stderr: '' } };
  const 배열아님 = { ...바탕, isSidechain: false, toolUseResult: { questions: '어느 쪽?', answers: { '어느 쪽?': '글' } } };
  for (const o of [곁, 다른, 배열아님]) {
    assert.equal(회고.줄판정(o).종류, '건넘');
    assert.equal(회고.줄가르기(Buffer.from(JSON.stringify(o))).종류, '건넘');
  }
});

test('물음답 8: 사람 표식이 선 사용자 줄에 물음 구조가 붙어 있으면 표식의 판정이 먼저다(말씀이나 모르는 줄, 물음답 갈래로 가지 않는다)', () => {
  const ts = new Date().toISOString();
  const tur = { questions: [물음('어느 쪽?', '가')], answers: { '어느 쪽?': '직접 적은 답' } };
  const 사람 = { parentUuid: 'p', isSidechain: false, type: 'user', message: { role: 'user', content: '표식이 선 말씀' }, uuid: 'u', timestamp: ts, origin: { kind: 'human' }, toolUseResult: tur };
  const 판 = 회고.줄판정(사람);
  assert.deepEqual([판.종류, 판.말.글, 판.말.물음답], ['사람말', '표식이 선 말씀', undefined]);
  const 엉뚱 = { ...사람, origin: undefined, turnOrigin: 'human' };
  delete 엉뚱.origin;
  const 판2 = 회고.줄판정(엉뚱);
  assert.deepEqual([판2.종류, 판2.까닭, 판2.이름], ['모름', '표식', 'turnOrigin']);
  const 꼴 = { ...사람, message: { role: 'user', content: { text: 'x' } } };
  assert.deepEqual([회고.줄판정(꼴).종류, 회고.줄판정(꼴).이름], ['모름', 'content']);
});

test('물음답 9: 답 · 물음 · 보기에 든 비밀값 꼴의 글은 발췌에서 가려진다', (t) => {
  const 임시 = 임시폴더(t, 'ask-secret');
  const 뿌리 = path.join(임시, 'projects');
  const 진행경로 = path.join(임시, 'state', '진행.json');
  const 키 = 'sk-ant-api03-QQQQQQQQQQQQQQQQQQQQQQQQ';
  const qs = [물음('키는 password=hunter22 맞나요?', `보기 ${키}`, '나 me@example.com')];
  const 여럿 = { ...물음('여럿?', '가'), multiSelect: true };
  물음세션(뿌리, 'a5a5a591-0000-0000-0000-000000000000', Date.now() - 3 * 3600000, [...qs, 여럿], {
    '키는 password=hunter22 맞나요?': `아니 비밀번호는 qwerty77 이고 키는 ${키}`,
    '여럿?': ['가', '전화 010-1234-5678로 해'],
  }, { 폴더: 기록폴더 });
  const 옵션 = 기본옵션(뿌리, 진행경로, { 폴더규칙: CLI규칙 });
  const r = 회고.뽑기({ ...옵션, 세션들: ['a5a5a591'], 출력: path.join(임시, 'out') });
  const 글 = 발췌글(r);
  assert.ok(글.includes('**물음에 적으신 답**'));
  for (const 값 of ['hunter22', 'qwerty77', 키, 'me@example.com', '010-1234-5678']) assert.ok(!글.includes(값), `발췌에 ${값}이 남았다`);
  assert.ok(글.includes('[지움]'));
  // 대기의 화면과 --json, 목록 어디에도 물음과 답의 글이 없다.
  const 돌림 = 가짜환경(뿌리, 진행경로);
  const 화면 = 돌림('대기', '--조용', '0').stdout;
  assert.match(화면, /물음에 적으신 답 2 · 보기로 고르신 답 0/, '대기가 이 세션을 읽지 않았다');
  const 밖 = `${화면}${돌림('대기', '--조용', '0', '--json').stdout}${fs.readFileSync(r.목록경로, 'utf8')}`;
  // 화면에는 「보기로 고르신 답」이 늘 찍히므로 보기 글은 보기 이름 통째(「보기 sk-…」)로 본다.
  const 조각들 = ['키는', '비밀번호는', '전화', '여럿?', 'hunter22', 'qwerty77', 키, `보기 ${키}`, '나 me@example.com', 'me@example.com', '010-1234-5678'];
  for (const 글조각 of 조각들) assert.ok(!밖.includes(글조각), `대기 출력이나 목록에 ${글조각}이 나왔다`);
});

test('물음답 10: 대기가 센 사람 말 수(말씀과 물음답)와 뽑기가 실은 절 수가 같다(캐시로 이어 훑은 때, 일꾼 스레드로 나눠 읽은 때 포함)', (t) => {
  const 임시 = 임시폴더(t, 'ask-count');
  const 뿌리 = path.join(임시, 'projects');
  const 진행경로 = path.join(임시, 'state', '진행.json');
  const 시작 = Date.now() - 3 * 3600000;
  const s = 기록짓기('a5a5a5a1-0000-0000-0000-000000000000', 시작);
  s.사람(0, '첫 말씀');
  s.글(1, '여쭙니다');
  물음줄(s, 2, [물음('어느 쪽?', '가', '나')], { '어느 쪽?': '다 쪽으로' }, { 기준ms: 시작 });
  물음줄(s, 3, [물음('또?', '가')], { '또?': '가' }, { 기준ms: 시작 });
  const 경로 = s.쓰기(뿌리);
  // 일꾼 스레드는 기록 수만큼만 띄우므로 기록을 하나 더 둔다.
  const 곁 = 기록짓기('a5a5a5a2-0000-0000-0000-000000000000', 시작);
  곁.사람(0, '곁 세션의 말씀');
  곁.쓰기(뿌리);
  const 옵션 = 기본옵션(뿌리, 진행경로);
  const 첫 = 세셈(옵션);
  assert.deepEqual(첫.셈, { a5a5a5a1: [2, 0, false, false], a5a5a5a2: [1, 0, false, false] });
  // 캐시가 남은 뒤 덧붙은 물음답을 캐시로 이어 훑어도 같은 수다.
  const 덧 = 기록짓기('a5a5a5a1-0000-0000-0000-000000000000', 시작);
  물음줄(덧, 10, [물음('셋째?', '가')], { '셋째?': ['가', '직접'] }, { 기준ms: 시작 });
  덧.사람(11, '둘째 말씀');
  fs.appendFileSync(경로, 덧.글모음());
  const 이은 = 회고.대기(옵션);
  const 그 = (r) => r.세션.find((x) => x.세션.startsWith('a5a5a5a1'));
  assert.ok(이은.훑기.직접 >= 1);
  assert.equal(그(이은).사람말수, 4);
  assert.deepEqual([그(이은).물음답수, 이은.드러냄.표식.말씀, 이은.드러냄.표식.물음답, 이은.드러냄.표식.고른답], [2, 3, 2, 1]);
  const 일꾼 = 회고.대기({ ...옵션, 지문: true, 캐시쓰기: false, 일꾼: 2, 일꾼문턱: 0 });
  assert.equal(일꾼.훑기.일꾼결과, 2, '일꾼 스레드가 돌지 않았다');
  assert.equal(그(일꾼).사람말수, 4);
  const r = 회고.뽑기({ ...옵션, 세션들: ['a5a5a5a1'], 출력: path.join(임시, 'out') });
  const 글 = 발췌글(r);
  assert.equal(r.세션[0].사람말수, 4);
  assert.equal((글.match(/^## \d+\/4 /gm) || []).length, 4);
  assert.equal((글.match(/^\*\*물음에 적으신 답\*\*$/gm) || []).length, 2);
});

test('물음답 P3 ①: answers에 어느 물음 글과도 맞지 않는 열쇠가 있으면 답 없음으로 건너지 않고 모르는 줄(꼴, toolUseResult)로 막는다', (t) => {
  const 임시 = 임시폴더(t, 'ask-key');
  const 뿌리 = path.join(임시, 'projects');
  const 진행경로 = path.join(임시, 'state', '진행.json');
  const 시작 = Date.now() - 3 * 3600000;
  const qs = [물음('어느 쪽?', '가', '나'), 물음('언제?', '오늘')];
  물음세션(뿌리, 'a5a5a5b1-0000-0000-0000-000000000000', 시작, qs, { 0: '직접 적은 답' });
  물음세션(뿌리, 'a5a5a5b2-0000-0000-0000-000000000000', 시작, qs, { '어느 쪽?': '가', '어느 쪽': '직접 적은 답' });
  // 맞는 열쇠만 있고 한 물음의 열쇠가 없는 것은 답 없음이다(어긋난 것이 아니다).
  물음세션(뿌리, 'a5a5a5b3-0000-0000-0000-000000000000', 시작, qs, { '언제?': '오늘' });
  const 옵션 = 기본옵션(뿌리, 진행경로);
  const { r: 대, 셈 } = 세셈(옵션);
  assert.deepEqual(셈, { a5a5a5b1: [0, 1, true, false], a5a5a5b2: [0, 1, true, false], a5a5a5b3: [0, 0, false, true] });
  for (const k of ['a5a5a5b1', 'a5a5a5b2']) assert.deepEqual(대.세션.find((x) => x.세션.startsWith(k)).모름이름, [{ 까닭: '꼴', 이름: 'toolUseResult', 수: 1 }]);
  assert.deepEqual(회고.마침({ ...옵션, 무인: true, 실행: true }).바꿈.map((x) => x.세션.slice(0, 8)), ['a5a5a5b3']);
});

test('물음답 P2 GB5: 배열 답은 항목을 이은 글 전체가 2만 자를 넘으면 앞과 끝을 남기고 가운데를 줄인다(1만 5천 자 항목 둘)', (t) => {
  const 임시 = 임시폴더(t, 'ask-long-array');
  const 뿌리 = path.join(임시, 'projects');
  const 진행경로 = path.join(임시, 'state', '진행.json');
  const 앞항목 = `앞머리${'ㄱ'.repeat(15000 - 3)}`;
  const 끝항목 = `${'ㄴ'.repeat(15000 - 3)}끝지시`;
  물음세션(뿌리, 'a5a5a5c1-0000-0000-0000-000000000000', Date.now() - 3 * 3600000, [물음('어느 쪽?', '가', '나')], { '어느 쪽?': [앞항목, 끝항목] });
  const r = 회고.뽑기({ ...기본옵션(뿌리, 진행경로), 세션들: ['a5a5a5c1'], 출력: path.join(임시, 'out') });
  const 글 = 발췌글(r);
  const 이은 = `- ${앞항목}\n- ${끝항목}`;
  assert.equal(이은.length, 30005);
  const 줄인 = 이은.length - 20000;
  assert.ok(글.includes(`> - 앞머리${'ㄱ'.repeat(100)}`), '배열 답의 앞이 없다');
  assert.ok(글.includes(`> …(가운데 ${줄인}자 줄임)…\n`), '배열 답 전체의 가운데가 줄지 않았다');
  assert.ok(글.includes(`> ${'ㄴ'.repeat(5997)}끝지시\n`), '배열 답의 끝이 없다');
  assert.ok(!글.includes('> - ㄴ'), '둘째 항목의 머리가 줄이지 않고 남았다');
  // 2만 자 안의 배열 답은 지금처럼 항목마다 「> - 항목」 줄이다.
  물음세션(뿌리, 'a5a5a5c2-0000-0000-0000-000000000000', Date.now() - 3 * 3600000, [물음('어느 쪽?', '가', '나')], { '어느 쪽?': ['가', '직접 쓴 항목\n둘째 줄'] });
  const r2 = 회고.뽑기({ ...기본옵션(뿌리, path.join(임시, 'state2', '진행.json')), 세션들: ['a5a5a5c2'], 출력: path.join(임시, 'out2') });
  assert.ok(발췌글(r2).includes('적으신 답\n> - 가\n> - 직접 쓴 항목\n> 둘째 줄\n'), 발췌글(r2));
});

// ── 며칠씩 이어 쓰시는 세션(오리진 판 261203-ALL-retro-busy-session-read, 시험 계획 아홉 갈래) ──────────────

const 일ms = 86400000;
const 시ms = 3600000;
const 분ms = 60000;

/** 기록 s의 i번째 줄이 시작하는 바이트 자리(위의 줄자리를 기록으로 받는 꼴). */
function 기록줄자리(s, i) {
  return 줄자리(s.줄들, i);
}

/** 진행 기록에 기록마다 { bytes, mtimeMs, 마침시각 }을 적는다. mtimeMs를 따로 주지 않으면 넘긴 시각과 같다. */
function 진행쓰기(진행경로, 항목) {
  fs.mkdirSync(path.dirname(진행경로), { recursive: true });
  const 파일 = {};
  for (const [경로, { bytes, 넘긴ms, mtimeMs = 넘긴ms }] of Object.entries(항목)) 파일[경로] = { bytes, mtimeMs, 마침시각: new Date(넘긴ms).toISOString() };
  fs.writeFileSync(진행경로, JSON.stringify({ 판: 1, 파일 }));
}

/** 조용 규칙을 켠(기본 6시간) 옵션. 기록 파일은 막 써서 조용하지 않다. */
function 늦은옵션(뿌리, 진행경로, 지금, 덧 = {}) {
  return { 기록뿌리: 뿌리, 폴더규칙: 규칙, 진행경로, 현재ms: 지금, ...덧 };
}

/** 지금을 바탕으로 분 단위 줄을 짓는 기록(분은 음수로 지금보다 앞이다). 첫 줄은 이미 읽은 안내 줄이다. */
function 쓰이는기록(id, 지금) {
  const s = 기록짓기(id, 지금);
  s.글(-6 * 24 * 60, '지난번에 읽은 안내입니다.');
  return s;
}

test('늦음 1: 조용하지 않은 기록에 사흘 전 · 하루 전 · 두 시간 전 말씀이 있으면 늦음으로 들어 사람 말 2 · 끝바이트는 두 시간 전 말씀 줄의 시작이고, 뽑기 --다음은 두 절과 그 범위의 지문을 쓰며, 마침 뒤 읽은 자리는 끊는 자리이고 다음 대기에서는 건너뛴 기록으로 세어진다', (t) => {
  const 임시 = 임시폴더(t, 'late-basic');
  const 뿌리 = path.join(임시, 'projects');
  const 진행경로 = path.join(임시, 'state', '진행.json');
  const 지금 = Date.now();
  const s = 쓰이는기록('b6b6b601-0000-0000-0000-000000000000', 지금);
  s.사람(-3 * 24 * 60, '사흘 전 말씀');
  s.글(-3 * 24 * 60 + 1, '사흘 전 말씀을 반영했습니다.');
  s.사람(-24 * 60, '하루 전 말씀');
  s.글(-24 * 60 + 1, '하루 전 말씀을 반영했습니다.');
  s.사람(-120, '두 시간 전 말씀');
  s.글(-119, '두 시간 전 말씀을 반영 중입니다.');
  const 경로 = s.쓰기(뿌리);
  const 시작 = 기록줄자리(s, 1);
  const 끊음 = 기록줄자리(s, 5);
  진행쓰기(진행경로, { [경로]: { bytes: 시작, 넘긴ms: 지금 - 5 * 일ms } });
  const 옵션 = 늦은옵션(뿌리, 진행경로, 지금);
  const 대 = 회고.대기(옵션);
  assert.equal(대.세션.length, 1);
  const x = 대.세션[0];
  assert.deepEqual([x.늦음, x.무인, x.막힘, x.사람말수, x.시작바이트, x.끝바이트, x.안읽은바이트], [true, false, false, 2, 시작, 끊음, 끊음 - 시작]);
  assert.deepEqual(대.드러냄.안조용, { 기록: 1, 가장오래날: 5, 늦음: 1, 말가장오래날: 3 });
  assert.equal(대.드러냄.표식.말씀, 2);

  const r = 회고.뽑기({ ...옵션, 다음: 5, 출력: path.join(임시, 'out') });
  assert.equal(r.세션.length, 1);
  const 항 = r.세션[0];
  const 바이트 = fs.readFileSync(경로);
  assert.deepEqual([항.시작바이트, 항.끝바이트, 항.사람말수, 항.늦음], [시작, 끊음, 2, true]);
  assert.equal(항.범위sha256, crypto.createHash('sha256').update(바이트.subarray(시작, 끊음)).digest('hex'));
  const 글 = 발췌글(r);
  assert.equal((글.match(/^## \d+\/2 /gm) || []).length, 2);
  assert.ok(글.includes('> 사흘 전 말씀') && 글.includes('> 하루 전 말씀'));
  assert.ok(!글.includes('두 시간 전 말씀'), '끊는 자리 뒤의 말씀이 실렸다');
  assert.ok(글.includes(`- 읽은 범위: ${시작}~${끊음} 바이트 (기록 전체 ${바이트.length}, ${끊음}바이트에서 끊음, 뒤에 안 읽은 ${바이트.length - 끊음}바이트)`), 글.slice(0, 600));

  const 마 = 회고.마침({ ...옵션, 목록: r.목록경로, 실행: true });
  assert.deepEqual(마.바꿈.map((y) => [y.전, y.후]), [[시작, 끊음]]);
  assert.equal(JSON.parse(fs.readFileSync(진행경로, 'utf8')).파일[경로].bytes, 끊음);
  const 다음 = 회고.대기(옵션);
  assert.deepEqual([다음.세션.length, 다음.드러냄.안조용.기록, 다음.드러냄.안조용.늦음, 다음.훑은파일], [0, 1, 0, 0]);
});

test('늦음 2: 여섯 시간 안의 말씀이 없는 늦은 기록(사흘 전 말씀 뒤로 AI 줄만 이어짐)은 마지막 완결 줄까지 읽는다', (t) => {
  const 임시 = 임시폴더(t, 'late-tail');
  const 뿌리 = path.join(임시, 'projects');
  const 진행경로 = path.join(임시, 'state', '진행.json');
  const 지금 = Date.now();
  const s = 쓰이는기록('b6b6b621-0000-0000-0000-000000000000', 지금);
  s.사람(-3 * 24 * 60, '사흘 전 말씀');
  s.글(-3 * 24 * 60 + 1, '하는 중');
  s.글(-60, '혼자 계속 도는 중');
  s.글(-1, '여전히 도는 중');
  const 경로 = s.쓰기(뿌리, 접두, { 끝줄바꿈: false });
  const 완결끝 = 기록줄자리(s, s.줄들.length - 1);
  진행쓰기(진행경로, { [경로]: { bytes: 기록줄자리(s, 1), 넘긴ms: 지금 - 4 * 일ms } });
  const 옵션 = 늦은옵션(뿌리, 진행경로, 지금);
  const x = 회고.대기(옵션).세션[0];
  assert.deepEqual([x.늦음, x.사람말수, x.끝바이트], [true, 1, 완결끝]);
  const r = 회고.뽑기({ ...옵션, 다음: 1, 출력: path.join(임시, 'out') });
  assert.equal(r.세션[0].끝바이트, 완결끝);
  // 줄바꿈 없이 쓰다 만 끝 줄 앞에서 멈추므로 발췌 머리에 끊은 자리와 뒤에 남은 바이트가 적힌다.
  assert.ok(발췌글(r).includes('바이트에서 끊음, 뒤에 안 읽은'));
  // 대기가 끝난 뒤 기록 끝에 새 완결 줄(한 시간 전 말씀과 AI 줄)이 덧붙어도, 대기가 본 끝바이트를 주면 거기까지만 읽는다.
  const 덧 = 기록짓기('b6b6b621-0000-0000-0000-000000000000', 지금);
  덧.사람(-60, '대기 뒤에 덧붙은 말씀');
  덧.글(-59, '덧붙은 답');
  fs.appendFileSync(경로, `\n${덧.글모음()}`);
  const 훑음 = 회고.세션훑기(경로, 기록줄자리(s, 1), { 끝바이트: x.끝바이트, 늦음: true });
  assert.deepEqual([훑음.끝바이트, 훑음.토막들.length, 훑음.늦음], [x.끝바이트, 1, true]);
  assert.ok(!훑음.토막들.some((y) => y.말.includes('덧붙은')), '대기가 본 끝 뒤에 덧붙은 말씀이 실렸다');
  assert.equal(훑음.토막들[0].말, '사흘 전 말씀');
});

test('늦음 3: 가장 이른 안 읽은 말씀이 문턱(36시간) 안이면 늦음이 아니라 뽑기 --다음이 고르지 않고(35시간 · 37시간), 넘긴 지 문턱이 안 된 조용하지 않은 기록은 열지도 않는다', (t) => {
  const 임시 = 임시폴더(t, 'late-threshold');
  const 뿌리 = path.join(임시, 'projects');
  const 진행경로 = path.join(임시, 'state', '진행.json');
  const 지금 = Date.now();
  const 짓기 = (id, 시간전) => {
    const s = 쓰이는기록(id, 지금);
    s.사람(-시간전 * 60, `${시간전}시간 전 말씀`);
    s.글(-시간전 * 60 + 1, '반영');
    s.글(-1, '도는 중');
    return { 경로: s.쓰기(뿌리), 시작: 기록줄자리(s, 1) };
  };
  const 아래 = 짓기('b6b6b631-0000-0000-0000-000000000000', 35);
  const 위 = 짓기('b6b6b632-0000-0000-0000-000000000000', 37);
  // 문턱은 진행 기록의 마침시각(닷새 전)으로 잰다. mtimeMs(열 시간 전)는 보지 않는다.
  const 진 = (시작) => ({ bytes: 시작, 넘긴ms: 지금 - 5 * 일ms, mtimeMs: 지금 - 10 * 시ms });
  진행쓰기(진행경로, { [아래.경로]: 진(아래.시작), [위.경로]: 진(위.시작) });
  const 옵션 = 늦은옵션(뿌리, 진행경로, 지금);
  const 대 = 회고.대기(옵션);
  assert.deepEqual(대.세션.map((x) => [x.세션.slice(0, 8), x.늦음]), [['b6b6b632', true]]);
  assert.deepEqual([대.훑은파일, 대.드러냄.안조용.기록, 대.드러냄.안조용.늦음, 대.드러냄.안조용.말가장오래날], [2, 2, 1, 1]);
  const r = 회고.뽑기({ ...옵션, 다음: 5, 출력: path.join(임시, 'out') });
  assert.deepEqual(r.세션.map((x) => x.세션.slice(0, 8)), ['b6b6b632']);
  // --늦음 3이면 문턱이 60시간이라 37시간 말씀도 늦음이 아니다.
  assert.deepEqual(회고.대기({ ...옵션, 늦음: 3 }).세션, []);

  // 넘긴 지 열 시간인 기록은 안에 엿새 전 말씀이 있어도 열지 않는다(훑은 파일 0, 연 기록이 없어 말가장오래날은 null).
  // mtimeMs는 닷새 전으로 달리 주어, 문턱이 mtimeMs가 아니라 마침시각으로 잼을 본다.
  const 뿌리2 = path.join(임시, 'projects2');
  const 진행경로2 = path.join(임시, 'state2', '진행.json');
  const s = 쓰이는기록('b6b6b633-0000-0000-0000-000000000000', 지금);
  s.사람(-6 * 24 * 60 + 5, '엿새 전 말씀');
  s.글(-1, '도는 중');
  const 경로 = s.쓰기(뿌리2);
  진행쓰기(진행경로2, { [경로]: { bytes: 기록줄자리(s, 1), 넘긴ms: 지금 - 10 * 시ms, mtimeMs: 지금 - 5 * 일ms } });
  const 대2 = 회고.대기(늦은옵션(뿌리2, 진행경로2, 지금));
  assert.deepEqual([대2.세션.length, 대2.훑은파일, 대2.드러냄.안조용.기록, 대2.드러냄.안조용.늦음, 대2.드러냄.안조용.말가장오래날], [0, 0, 1, 0, null]);
});

test('늦음 3-2: 대기 화면의 기다림은 늦은 기록이면 가장 이른 안 읽은 말씀부터 세고(사흘 전 말씀 · 1분 전 끝 줄이면 3일), --늦음이 CLI에서 대기로 건너가며, 연 기록이 없으면 가장 오래 기다린 말은 모름으로 찍힌다', (t) => {
  const 임시 = 임시폴더(t, 'late-cli');
  const 뿌리 = path.join(임시, 'projects');
  const 진행경로 = path.join(임시, 'state', '진행.json');
  const 지금 = Date.now();
  const 가 = 쓰이는기록('c7c7c701-0000-0000-0000-000000000000', 지금);
  가.사람(-3 * 24 * 60, '사흘 전 말씀');
  가.글(-3 * 24 * 60 + 1, '반영');
  가.글(-1, '도는 중');
  const 가경로 = 가.쓰기(뿌리, 기록폴더);
  // 끊는 자리 앞에 모르는 줄이 있어 막힌 늦은 기록도 같은 잣대로 센다.
  const 나 = 쓰이는기록('c7c7c702-0000-0000-0000-000000000000', 지금);
  나.사람(-3 * 24 * 60, '사흘 전 말씀');
  나.줄들.push(`{"type":"mystery-kind","timestamp":"${new Date(지금 - 2 * 일ms).toISOString()}"}`);
  나.글(-1, '도는 중');
  const 나경로 = 나.쓰기(뿌리, 기록폴더);
  const 다 = 쓰이는기록('c7c7c703-0000-0000-0000-000000000000', 지금);
  다.사람(-37 * 60, '37시간 전 말씀');
  다.글(-37 * 60 + 1, '반영');
  다.글(-1, '도는 중');
  const 다경로 = 다.쓰기(뿌리, 기록폴더);
  const 진 = (s) => ({ bytes: 기록줄자리(s, 1), 넘긴ms: 지금 - 5 * 일ms });
  진행쓰기(진행경로, { [가경로]: 진(가), [나경로]: 진(나), [다경로]: 진(다) });
  const 돌림 = 가짜환경(뿌리, 진행경로);
  const 글 = 돌림('대기');
  assert.equal(글.status, 0, 글.stderr);
  assert.match(글.stdout, /^ {2} {2}\d\. c7c7c701-0000-0000-0000-000000000000 .* 기다림 {4}3일 .*\(쓰이는 중, 끊어 읽음\)$/m, 글.stdout);
  assert.match(글.stdout, /^ {3}막힘 c7c7c702-0000-0000-0000-000000000000 .* 기다림 {4}3일 /m, 글.stdout);
  assert.ok(!/c7c7c70[12].* 기다림 +0시간/.test(글.stdout), `늦은 기록의 기다림이 끝 줄부터 세어졌다\n${글.stdout}`);
  assert.match(글.stdout, /c7c7c703-0000-0000-0000-000000000000 .*\(쓰이는 중, 끊어 읽음\)$/m, '--늦음 2에서 37시간 전 말씀이 늦음으로 나오지 않았다');
  const 셋 = 돌림('대기', '--늦음', '3');
  assert.equal(셋.status, 0, 셋.stderr);
  assert.ok(셋.stdout.includes('c7c7c701-0000-0000-0000-000000000000'), 셋.stdout);
  assert.ok(!셋.stdout.includes('c7c7c703'), `--늦음 3이 대기에 건너가지 않았다\n${셋.stdout}`);

  // 넘긴 지 열 시간이라 열지 않은 기록뿐이면 안조용.기록 1 · 늦음 0 · 말가장오래날 null이고 화면에는 「모름」으로 찍힌다.
  const 뿌리2 = path.join(임시, 'projects2');
  const 진행경로2 = path.join(임시, 'state2', '진행.json');
  const 라 = 쓰이는기록('c7c7c704-0000-0000-0000-000000000000', 지금);
  라.사람(-3 * 24 * 60, '사흘 전 말씀');
  라.글(-1, '도는 중');
  const 라경로 = 라.쓰기(뿌리2, 기록폴더);
  진행쓰기(진행경로2, { [라경로]: { bytes: 기록줄자리(라, 1), 넘긴ms: 지금 - 10 * 시ms } });
  const 돌림2 = 가짜환경(뿌리2, 진행경로2);
  const 안 = JSON.parse(돌림2('대기', '--json').stdout).드러냄.안조용;
  assert.deepEqual([안.기록, 안.늦음, 안.말가장오래날], [1, 0, null]);
  const 글2 = 돌림2('대기');
  assert.equal(글2.status, 0, 글2.stderr);
  assert.match(글2.stdout, /^ {2}조용하지 않아 이번에 건너뛴 기록 1개 · 가장 오래 못 읽은 날 0일 · 끊어 읽을 기록 0개 · 가장 오래 기다린 말 모름$/m, 글2.stdout);
  assert.ok(!글2.stdout.includes('null일'), 글2.stdout);
});

test('늦음 3-3: 조용선 뒤 첫 사람 말이 물음답 줄이면 그 줄 바로 앞에서 끊고, 36시간 넘은 물음답 줄 하나뿐인 쓰이는 중인 기록은 늦은 기록으로 들어 발췌된다', (t) => {
  const 임시 = 임시폴더(t, 'late-ask');
  const 뿌리 = path.join(임시, 'projects');
  const 진행경로 = path.join(임시, 'state', '진행.json');
  const 지금 = Date.now();
  const 가 = 쓰이는기록('c7c7c711-0000-0000-0000-000000000000', 지금);
  가.사람(-3 * 24 * 60, '사흘 전 말씀');
  가.글(-3 * 24 * 60 + 1, '반영');
  물음줄(가, -60, [물음('어느 쪽?', '가', '나')], { '어느 쪽?': '한 시간 전에 직접 적은 답' }, { 기준ms: 지금 });
  가.글(-59, '반영 중');
  const 가경로 = 가.쓰기(뿌리);
  const 나 = 쓰이는기록('c7c7c712-0000-0000-0000-000000000000', 지금);
  물음줄(나, -3 * 24 * 60, [물음('어느 쪽?', '가', '나')], { '어느 쪽?': '사흘 전에 직접 적은 답' }, { 기준ms: 지금 });
  나.글(-3 * 24 * 60 + 1, '반영');
  나.글(-1, '도는 중');
  const 나경로 = 나.쓰기(뿌리);
  const 진 = (s) => ({ bytes: 기록줄자리(s, 1), 넘긴ms: 지금 - 5 * 일ms });
  진행쓰기(진행경로, { [가경로]: 진(가), [나경로]: 진(나) });
  const 옵션 = 늦은옵션(뿌리, 진행경로, 지금);
  const 대 = 회고.대기(옵션);
  const 줄 = (k) => 대.세션.find((x) => x.세션.startsWith(k));
  assert.deepEqual([줄('c7c7c711').늦음, 줄('c7c7c711').사람말수, 줄('c7c7c711').물음답수, 줄('c7c7c711').끝바이트], [true, 1, 0, 기록줄자리(가, 3)]);
  assert.deepEqual([줄('c7c7c712').늦음, 줄('c7c7c712').사람말수, 줄('c7c7c712').물음답수, 줄('c7c7c712').무인], [true, 1, 1, false]);
  const r = 회고.뽑기({ ...옵션, 다음: 5, 출력: path.join(임시, 'out') });
  const 글 = (k) => 발췌글({ ...r, 세션: r.세션.filter((x) => x.세션.startsWith(k)) });
  assert.ok(글('c7c7c711').includes('> 사흘 전 말씀'));
  assert.ok(!글('c7c7c711').includes('한 시간 전에 직접 적은 답'), '끊는 자리 뒤의 물음답이 실렸다');
  assert.ok(글('c7c7c712').includes('**물음에 적으신 답**') && 글('c7c7c712').includes('> 사흘 전에 직접 적은 답'), 글('c7c7c712').slice(0, 800));
});

test('늦음 4: 끊는 자리 뒤에만 모르는 줄이 있으면 막히지 않고, 앞에 있으면 막힌 세션으로 남아 뽑히지 않는다', (t) => {
  const 임시 = 임시폴더(t, 'late-unknown');
  const 뿌리 = path.join(임시, 'projects');
  const 진행경로 = path.join(임시, 'state', '진행.json');
  const 지금 = Date.now();
  const 모르는줄 = (분) => `{"type":"mystery-kind","timestamp":"${new Date(지금 + 분 * 분ms).toISOString()}"}`;
  const 뒤 = 쓰이는기록('b6b6b641-0000-0000-0000-000000000000', 지금);
  뒤.사람(-3 * 24 * 60, '사흘 전 말씀');
  뒤.글(-3 * 24 * 60 + 1, '반영');
  뒤.사람(-60, '한 시간 전 말씀');
  뒤.줄들.push(모르는줄(-30));
  const 뒤경로 = 뒤.쓰기(뿌리);
  const 앞 = 쓰이는기록('b6b6b642-0000-0000-0000-000000000000', 지금);
  앞.사람(-3 * 24 * 60, '사흘 전 말씀');
  앞.줄들.push(모르는줄(-2 * 24 * 60));
  앞.사람(-60, '한 시간 전 말씀');
  const 앞경로 = 앞.쓰기(뿌리);
  진행쓰기(진행경로, { [뒤경로]: { bytes: 기록줄자리(뒤, 1), 넘긴ms: 지금 - 5 * 일ms }, [앞경로]: { bytes: 기록줄자리(앞, 1), 넘긴ms: 지금 - 5 * 일ms } });
  const 옵션 = 늦은옵션(뿌리, 진행경로, 지금);
  const 대 = 회고.대기(옵션);
  const 줄 = (k) => 대.세션.find((x) => x.세션.startsWith(k));
  assert.deepEqual([줄('b6b6b641').늦음, 줄('b6b6b641').막힘, 줄('b6b6b641').모름수, 줄('b6b6b641').끝바이트], [true, false, 0, 기록줄자리(뒤, 3)]);
  assert.deepEqual([줄('b6b6b642').늦음, 줄('b6b6b642').막힘, 줄('b6b6b642').모름수], [true, true, 1]);
  const r = 회고.뽑기({ ...옵션, 다음: 5, 출력: path.join(임시, 'out') });
  assert.deepEqual(r.세션.map((x) => x.세션.slice(0, 8)), ['b6b6b641']);
});

test('늦음 5: 시각을 읽지 못한 사람 말은 조용선 뒤의 말로 보아 그 앞에서 끊고, 그런 말이 안 읽은 첫 사람 말이라 끊는 자리가 읽은 자리와 같으면 늦은 기록이 아니다', (t) => {
  const 임시 = 임시폴더(t, 'late-nots');
  const 뿌리 = path.join(임시, 'projects');
  const 진행경로 = path.join(임시, 'state', '진행.json');
  const 지금 = Date.now();
  const 시각뺀사람 = (s, 글) => {
    s.사람(0, 글);
    const o = JSON.parse(s.줄들.pop());
    delete o.timestamp;
    s.줄들.push(JSON.stringify(o));
  };
  const 가 = 쓰이는기록('b6b6b651-0000-0000-0000-000000000000', 지금);
  가.사람(-3 * 24 * 60, '사흘 전 말씀');
  가.글(-3 * 24 * 60 + 1, '반영');
  시각뺀사람(가, '시각 없는 말씀');
  가.글(-1, '반영');
  const 가경로 = 가.쓰기(뿌리);
  const 나 = 쓰이는기록('b6b6b652-0000-0000-0000-000000000000', 지금);
  시각뺀사람(나, '맨 앞의 시각 없는 말씀');
  나.사람(-3 * 24 * 60, '사흘 전 말씀');
  나.글(-1, '반영');
  const 나경로 = 나.쓰기(뿌리);
  진행쓰기(진행경로, { [가경로]: { bytes: 기록줄자리(가, 1), 넘긴ms: 지금 - 5 * 일ms }, [나경로]: { bytes: 기록줄자리(나, 1), 넘긴ms: 지금 - 5 * 일ms } });
  const 대 = 회고.대기(늦은옵션(뿌리, 진행경로, 지금));
  assert.deepEqual(대.세션.map((x) => [x.세션.slice(0, 8), x.늦음, x.사람말수, x.끝바이트]), [['b6b6b651', true, 1, 기록줄자리(가, 3)]]);
  assert.deepEqual([대.드러냄.안조용.기록, 대.드러냄.안조용.늦음], [2, 1]);
});

test('늦음 6: 뽑은 뒤 끊는 자리 뒤로 줄이 덧붙어도 마침 --세션이 끊는 자리까지 적고, 끊은 범위 안의 바이트가 바뀌면 건너뛴다', (t) => {
  const 임시 = 임시폴더(t, 'late-finish');
  const 뿌리 = path.join(임시, 'projects');
  const 진행경로 = path.join(임시, 'state', '진행.json');
  const 지금 = Date.now();
  const 짓기 = (id) => {
    const s = 쓰이는기록(id, 지금);
    s.사람(-3 * 24 * 60, '사흘 전 말씀');
    s.글(-3 * 24 * 60 + 1, '반영');
    s.사람(-60, '한 시간 전 말씀');
    s.글(-59, '반영 중');
    return { s, 경로: s.쓰기(뿌리) };
  };
  const 가 = 짓기('b6b6b661-0000-0000-0000-000000000000');
  const 나 = 짓기('b6b6b662-0000-0000-0000-000000000000');
  진행쓰기(진행경로, { [가.경로]: { bytes: 기록줄자리(가.s, 1), 넘긴ms: 지금 - 5 * 일ms }, [나.경로]: { bytes: 기록줄자리(나.s, 1), 넘긴ms: 지금 - 5 * 일ms } });
  const 옵션 = 늦은옵션(뿌리, 진행경로, 지금);
  const r = 회고.뽑기({ ...옵션, 다음: 5, 출력: path.join(임시, 'out') });
  assert.equal(r.세션.length, 2);
  // 가: 끊는 자리 뒤로 줄이 덧붙는다. 나: 끊은 범위 안의 말씀 글자가 같은 길이로 바뀐다.
  const 덧 = 기록짓기('b6b6b661-0000-0000-0000-000000000000', 지금);
  덧.사람(0, '방금 하신 말씀');
  fs.appendFileSync(가.경로, 덧.글모음());
  const 나글 = fs.readFileSync(나.경로, 'utf8');
  fs.writeFileSync(나.경로, 나글.replace('사흘 전 말씀', '사흘 전 말슴'));
  const 마가 = 회고.마침({ ...옵션, 목록: r.목록경로, 목록세션: ['b6b6b661'], 실행: true });
  assert.deepEqual(마가.바꿈.map((y) => y.후), [기록줄자리(가.s, 3)]);
  const 마나 = 회고.마침({ ...옵션, 목록: r.목록경로, 목록세션: ['b6b6b662'], 실행: true });
  assert.deepEqual(마나.바꿈, []);
  assert.match(마나.건너뜀[0].까닭, /발췌한 범위의 내용이 바뀜/);
  const 진행 = JSON.parse(fs.readFileSync(진행경로, 'utf8')).파일;
  assert.deepEqual([진행[가.경로].bytes, 진행[나.경로].bytes], [기록줄자리(가.s, 3), 기록줄자리(나.s, 1)]);
});

test('늦음 7: 마침 --무인의 지문 대기는 조용하지 않은 기록을 열지 않고, 늦은 기록 항목의 무인은 거짓이며, 끊는 자리 앞에 사람 말이 없는 조용하지 않은 기록은 세션 목록에 들지 않는다(무인으로도 안 나온다)', (t) => {
  const 임시 = 임시폴더(t, 'late-unattended');
  const 뿌리 = path.join(임시, 'projects');
  const 진행경로 = path.join(임시, 'state', '진행.json');
  const 지금 = Date.now();
  const 늦 = 쓰이는기록('b6b6b671-0000-0000-0000-000000000000', 지금);
  늦.사람(-3 * 24 * 60, '사흘 전 말씀');
  늦.글(-1, '반영');
  const 늦경로 = 늦.쓰기(뿌리);
  // 끊는 자리 앞에 AI 줄만 있다: 안 읽은 첫 사람 말이 두 시간 전(조용선 뒤)이라 그 줄이 끊는 자리이고, 그 앞은 사흘 전의 AI 줄뿐이다.
  // 뒤에 시각이 사흘 전으로 적힌 말씀이 있어 가장 이른 말은 문턱을 넘지만, 끊는 자리 앞의 범위에는 사람 말이 없다.
  const AI = 쓰이는기록('b6b6b672-0000-0000-0000-000000000000', 지금);
  AI.글(-3 * 24 * 60, '사흘 전 AI 줄');
  AI.사람(-120, '두 시간 전 말씀');
  AI.사람(-3 * 24 * 60, '시각이 뒤섞여 앞선 말씀');
  AI.글(-1, '반영');
  const AI경로 = AI.쓰기(뿌리);
  진행쓰기(진행경로, { [늦경로]: { bytes: 기록줄자리(늦, 1), 넘긴ms: 지금 - 5 * 일ms }, [AI경로]: { bytes: 기록줄자리(AI, 1), 넘긴ms: 지금 - 5 * 일ms } });
  const 옵션 = 늦은옵션(뿌리, 진행경로, 지금);
  const 대 = 회고.대기(옵션);
  assert.deepEqual(대.세션.map((x) => [x.세션.slice(0, 8), x.늦음, x.무인]), [['b6b6b671', true, false]]);
  assert.deepEqual([대.훑은파일, 대.드러냄.안조용.기록, 대.드러냄.안조용.늦음], [2, 2, 1]);
  const 지문대 = 회고.대기({ ...옵션, 지문: true, 캐시쓰기: false });
  assert.deepEqual([지문대.훑은파일, 지문대.세션.length, 지문대.드러냄.안조용.기록, 지문대.드러냄.안조용.늦음], [0, 0, 2, 0]);
  const 마 = 회고.마침({ ...옵션, 무인: true, 실행: true });
  assert.deepEqual([마.바꿈, 마.건너뜀], [[], []]);
  assert.deepEqual(Object.values(JSON.parse(fs.readFileSync(진행경로, 'utf8')).파일).map((x) => x.bytes).sort((a, b) => a - b), [기록줄자리(늦, 1), 기록줄자리(AI, 1)].sort((a, b) => a - b));
});

test('늦음 8: 대기가 센 늦은 기록의 사람 말 수와 뽑기가 실은 절 수가 같다(캐시로 이어 훑은 때와 일꾼 스레드로 나눠 읽은 때 포함)', (t) => {
  const 임시 = 임시폴더(t, 'late-count');
  const 뿌리 = path.join(임시, 'projects');
  const 진행경로 = path.join(임시, 'state', '진행.json');
  const 지금 = Date.now();
  const s = 쓰이는기록('b6b6b681-0000-0000-0000-000000000000', 지금);
  s.사람(-4 * 24 * 60, '나흘 전 말씀');
  s.글(-4 * 24 * 60 + 1, '반영');
  물음줄(s, -3 * 24 * 60, [물음('어느 쪽?', '가')], { '어느 쪽?': '직접 적은 답' }, { 기준ms: 지금 });
  s.사람(-2 * 24 * 60, '이틀 전 말씀');
  s.글(-2 * 24 * 60 + 1, '반영');
  const 경로 = s.쓰기(뿌리);
  진행쓰기(진행경로, { [경로]: { bytes: 기록줄자리(s, 1), 넘긴ms: 지금 - 5 * 일ms } });
  // 일꾼 스레드는 기록 수만큼만 띄우므로 조용한 기록을 하나 더 둔다.
  const 곁 = 기록짓기('b6b6b682-0000-0000-0000-000000000000', 지금 - 2 * 일ms);
  곁.사람(0, '곁 세션의 말씀');
  const 곁경로 = 곁.쓰기(뿌리);
  fs.utimesSync(곁경로, new Date(지금 - 일ms), new Date(지금 - 일ms));
  const 옵션 = 늦은옵션(뿌리, 진행경로, 지금);
  const 첫 = 회고.대기(옵션);
  assert.deepEqual([첫.세션[0].늦음, 첫.세션[0].사람말수, 첫.세션[0].물음답수], [true, 3, 1]);
  // 캐시가 남은 뒤 조용선 앞뒤로 줄이 덧붙는다: 다섯 시간 전 말씀은 조용선 뒤라 끊는 자리를 만든다.
  const 덧 = 기록짓기('b6b6b681-0000-0000-0000-000000000000', 지금);
  덧.사람(-10 * 60, '열 시간 전 말씀');
  덧.글(-10 * 60 + 1, '반영');
  덧.사람(-5 * 60, '다섯 시간 전 말씀');
  덧.글(-5 * 60 + 1, '반영 중');
  fs.appendFileSync(경로, 덧.글모음());
  const 이은 = 회고.대기(옵션);
  const 일꾼 = 회고.대기({ ...옵션, 캐시쓰기: false, 캐시무시: true, 일꾼: 2, 일꾼문턱: 0 });
  const 꼴 = (r) => r.세션.map((x) => [x.세션.slice(0, 8), x.늦음, x.사람말수, x.시작바이트, x.끝바이트]);
  const 그 = (r) => r.세션.find((x) => x.세션.startsWith('b6b6b681'));
  assert.equal(이은.훑기.직접, 1, '캐시로 이어 훑지 않았다');
  assert.equal(일꾼.훑기.일꾼결과, 2, '일꾼 스레드가 돌지 않았다');
  assert.deepEqual([그(이은).늦음, 그(이은).사람말수, 그(이은).끝바이트], [true, 4, Buffer.byteLength(s.글모음()) + 줄자리(덧.줄들, 2)]);
  assert.deepEqual(꼴(일꾼), 꼴(이은));
  const r = 회고.뽑기({ ...옵션, 다음: 2, 출력: path.join(임시, 'out') });
  const 항 = r.세션.find((x) => x.세션.startsWith('b6b6b681'));
  assert.deepEqual([항.사람말수, 항.끝바이트, 항.늦음], [4, 그(이은).끝바이트, true]);
  r.세션 = [항];
  const 글 = 발췌글(r);
  assert.equal((글.match(/^## \d+\/4 /gm) || []).length, 4);
  assert.ok(!글.includes('다섯 시간 전 말씀'));
});

test('늦음 9: 조용한 기록의 세션 항목(세션 id, 사람 말 수, 시작 · 끝바이트)은 늦은 기록 규칙이 없을 때와 같다', (t) => {
  const 임시 = 임시폴더(t, 'late-quiet');
  const 뿌리 = path.join(임시, 'projects');
  const 진행경로 = path.join(임시, 'state', '진행.json');
  const 지금 = Date.now();
  const 조 = 기록짓기('b6b6b691-0000-0000-0000-000000000000', 지금 - 3 * 일ms);
  조.글(0, '안내');
  조.사람(1, '조용한 기록의 말씀');
  조.글(2, '반영');
  조.사람(3, '둘째 말씀');
  const 조경로 = 조.쓰기(뿌리);
  const 옛 = new Date(지금 - 2 * 일ms);
  fs.utimesSync(조경로, 옛, 옛);
  const 늦 = 쓰이는기록('b6b6b692-0000-0000-0000-000000000000', 지금);
  늦.사람(-3 * 24 * 60, '사흘 전 말씀');
  늦.글(-1, '반영');
  const 늦경로 = 늦.쓰기(뿌리);
  진행쓰기(진행경로, { [늦경로]: { bytes: 기록줄자리(늦, 1), 넘긴ms: 지금 - 5 * 일ms } });
  const 옵션 = 늦은옵션(뿌리, 진행경로, 지금);
  const 꼴 = (r) => r.세션.filter((x) => !x.늦음).map((x) => [x.세션, x.사람말수, x.시작바이트, x.끝바이트, x.늦음]);
  const 새 = 회고.대기(옵션);
  // --늦음을 아주 크게 주면 문턱을 넘는 기록이 없어 늦은 기록 규칙이 없을 때와 같다.
  const 옛판 = 회고.대기({ ...옵션, 늦음: 1000, 캐시쓰기: false });
  assert.deepEqual(꼴(새), [['b6b6b691-0000-0000-0000-000000000000', 2, 0, fs.statSync(조경로).size, false]]);
  assert.deepEqual(꼴(새), 꼴(옛판));
  assert.deepEqual([새.세션.length, 옛판.세션.length], [2, 1]);
  // 차례: 늦은 기록은 가장 이른 안 읽은 말씀(사흘 전)으로 재어, 마지막 줄이 사흘 전에서 3분 뒤인 조용한 기록보다 앞에 선다
  // (마지막 줄로 쟀다면 1분 전이라 맨 뒤에 섰다).
  assert.deepEqual(새.세션.map((x) => x.세션.slice(0, 8)), ['b6b6b692', 'b6b6b691']);
});

test('Codex와 Antigravity의 가상 원문을 같은 발췌로 뽑고 파일의 실제 바이트로 이어 읽는다', (t) => {
  const { DatabaseSync } = require('node:sqlite');
  const { pathToFileURL } = require('node:url');
  const 임시 = 임시폴더(t, 'multi');
  const 옵션 = {
    저장소: path.join(임시, '작업'), 기록뿌리: path.join(임시, 'claude'),
    코덱스홈: path.join(임시, 'codex'), 제미나이홈: path.join(임시, 'gemini'),
    진행경로: path.join(임시, 'state', '진행.json'), 출력: path.join(임시, 'out'), 조용: 0,
  };
  const 시각 = new Date().toISOString();
  const 다른곳 = 옵션.저장소 + '2';
  const id = (n) => 'aaaaaaaa-0000-0000-0000-' + String(n).padStart(12, '0');
  const jsonl = (행) => 행.map((o) => JSON.stringify(o)).join('\n') + '\n';
  const 쓰기 = (파일, 행) => {
    fs.mkdirSync(path.dirname(파일), { recursive: true });
    fs.writeFileSync(파일, jsonl(행));
    return 파일;
  };
  const 사건 = (type, payload) => ({ timestamp: 시각, type, payload });
  const 완료 = (item) => 사건('event_msg', { type: 'item_completed', item });
  const 사용자 = (text, n) => 완료({ type: 'UserMessage', id: 'turn-' + n, content: [{ type: 'text', text }] });
  const 코덱스답 = (text) => 완료({ type: 'AgentMessage', content: [{ type: 'Text', text }] });
  function rollout(n, cwd, 행, 추가 = {}, 보관 = false) {
    const 폴더 = 보관 ? 'archived_sessions' : path.join('sessions', '2026', '12', '06');
    return 쓰기(path.join(옵션.코덱스홈, 폴더, 'rollout-day-' + id(n) + '.jsonl'), [
      사건('session_meta', { id: id(n), cwd, source: 'vscode', ...추가 }), ...행,
    ]);
  }

  const 말 = '아니 가상 목록의 정렬이 틀렸어 다시 고쳐줘';
  const 코덱스 = rollout(1, 옵션.저장소, [
    코덱스답('정렬 기준을 골랐습니다.'), 사용자(말, 1),
    사건('response_item', { type: 'message', role: 'user', content: [{ type: 'input_text', text: 말 }] }),
    사건('response_item', { type: 'function_call_output', output: '제외할 도구 출력' }),
    사건('response_item', { type: 'reasoning', summary: '제외할 추론' }),
    사건('response_item', { type: 'custom_tool_call', name: 'apply_patch', input: '제외할 원본 수정문' }),
    완료({ type: 'FileChange', status: 'completed', changes: {
      '가상.js': { type: 'update', unified_diff: '제외할 수정 내용', move_path: '가상이동.js' },
      '가상추가.js': { type: 'add', content: '제외할 파일 내용' },
    } }),
    완료({ type: 'FileChange', status: 'failed', changes: { '제외할실패.js': { type: 'delete' } } }),
    완료({ type: 'CommandExecution', command: ['node', 'fixture.js'] }), 코덱스답('정렬을 바꿨습니다. password=fixtureValue'),
  ]);
  const 이웃기록 = rollout(2, 다른곳, [사용자('다른 작업 가상 입력', 2)]);
  rollout(3, 옵션.저장소, [사용자('가상 하위 작업', 3)], { source: { subagent: 'review' } });
  rollout(4, 옵션.저장소, [사용자(말, 4), 완료({ type: 'FutureMessage' })]);
  const 그림기록 = rollout(5, 옵션.저장소, [
    사건('event_msg', { type: 'user_message', message: '', local_images: ['가상그림경로.png'] }),
  ], {}, true);

  function gemini(앱, n, 작업들, 행, 부모 = '') {
    const 홈 = path.join(옵션.제미나이홈, 앱);
    const 폴더 = path.join(홈, 'brain', id(n), '.system_generated', 'logs');
    const 파일 = 쓰기(path.join(폴더, 'transcript_full.jsonl'), 행);
    쓰기(path.join(폴더, 'transcript.jsonl'), [{ type: '읽지않을축약판' }]);
    const db = new DatabaseSync(path.join(홈, 'conversation_summaries.db'));
    try {
      db.exec('CREATE TABLE IF NOT EXISTS conversation_summaries(conversation_id TEXT, workspace_uris TEXT, parent_conversation_id TEXT)');
      db.prepare('INSERT INTO conversation_summaries VALUES (?, ?, ?)').run(id(n), JSON.stringify(작업들.map((p) => pathToFileURL(p).href)), 부모);
    } finally { db.close(); }
    return 파일;
  }
  const 단계 = (type, source, i, 덧) => ({ type, source, step_index: i, created_at: 시각, ...덧 });
  const 입력 = (text, i) => 단계('USER_INPUT', 'USER_EXPLICIT', i, {
    content: '<USER_REQUEST>\n' + text + '\n</USER_REQUEST>\n<ADDITIONAL_METADATA>제외할 메타</ADDITIONAL_METADATA>',
  });
  const 답 = (content, i, 덧 = {}) => 단계('PLANNER_RESPONSE', 'MODEL', i, { content, thinking: '제외할 추론', ...덧 });
  const 제미나이 = gemini('antigravity-cli', 6, [옵션.저장소], [
    답('앞선 색상입니다.', 0), 입력('아니 가상 도형 색이 틀렸어 다시 바꿔줘', 1),
    답('색을 바꿨습니다. password=fixtureValue', 2, { tool_calls: [{ name: 'run_command', args: { CommandLine: 'node fixture.js' } }] }),
  ]);
  gemini('antigravity', 7, [옵션.저장소], [입력('가상 편집기 입력', 0)]);
  gemini('antigravity', 8, [옵션.저장소, 다른곳], [입력('가상 혼합 작업', 0)]);
  gemini('antigravity', 9, [옵션.저장소], [입력('하위 작업', 0)], id(7));
  gemini('antigravity', 10, [옵션.저장소], [입력('가상 잘린 메시지', 0), 단계('USER_INPUT', '새출처', 1, {})]);

  assert.throws(() => 회고.뽑기({ ...옵션, 세션들: [이웃기록] }), /이 저장소/);
  const { 저장소, ...수확옵션 } = 옵션;
  const 수확 = require('../tools/현장주입.js').수확({ ...수확옵션, 뿌리: 저장소, 상태폴더: path.join(임시, 'cards') });
  assert.equal(수확.읽은파일, 6);
  assert.equal(수확.지적수, 2);
  const 대기 = 회고.대기({ ...옵션, 일꾼: 2, 일꾼문턱: 0 });
  const 셈 = 대기.세션.map((x) => [x.세션, x.사람말수, x.막힘]).sort();
  assert.deepEqual(셈, [[1, 1, false], [4, 1, true], [5, 1, false], [6, 1, false], [7, 1, false], [10, 1, true]].map(([n, ...v]) => [id(n), ...v]));
  assert.deepEqual(대기.못오름, []);
  assert.ok(!JSON.stringify(대기).includes(말));
  const 첫 = 회고.뽑기({ ...옵션, 다음: 10 });
  assert.equal(첫.세션.length, 4);
  const 그림발췌 = 첫.세션.find((x) => x.기록 === 그림기록).발췌[0];
  const 그림글 = fs.readFileSync(path.join(옵션.출력, 그림발췌.이름), 'utf8');
  assert.match(그림글, /사람 말\*\* \(그림 1장\)/);
  assert.doesNotMatch(그림글, /가상그림경로/);
  for (const [파일, 앞, 말씀, 뒤, 도구] of [
    [코덱스, '정렬 기준을 골랐습니다.', 말, '정렬을 바꿨습니다.', 'exec_command'],
    [제미나이, '앞선 색상입니다.', '아니 가상 도형 색이 틀렸어 다시 바꿔줘', '색을 바꿨습니다.', 'run_command'],
  ]) {
    const 항목 = 첫.세션.find((x) => x.기록 === 파일);
    const 원문 = fs.readFileSync(파일);
    assert.equal(항목.끝바이트, 원문.length);
    assert.equal(항목.범위sha256, crypto.createHash('sha256').update(원문).digest('hex'));
    const 글 = fs.readFileSync(path.join(옵션.출력, 항목.발췌[0].이름), 'utf8');
    for (const 단어 of [앞, 말씀, 뒤, 도구]) assert.ok(글.includes(단어), 단어);
    assert.equal(글.match(/^## .*말씀 열쇠 [0-9a-f]{12}/gm).length, 1);
    assert.doesNotMatch(글, /제외할|ADDITIONAL_METADATA|fixtureValue/);
    assert.match(글, /password=\[지움\]/);
    if (파일 === 코덱스) {
      assert.ok(글.includes('가상추가.js (1번)') && 글.includes('가상이동.js (1번)'));
      assert.match(글, /도구 2번/); // 패치 호출과 명령 실행. 완료 결과가 호출 수를 부풀리지 않는다.
    }
    const 열린파일 = [];
    const 원래열기 = fs.openSync;
    fs.openSync = function (p, ...args) {
      열린파일.push(p);
      return 원래열기.call(this, p, ...args);
    };
    try {
      // Windows에서는 드라이브와 폴더 이름 대소문자를 달리 줘도 기존 기록 경로와 진행 키를 사용한다.
      const 직접경로 = process.platform === 'win32' ? 파일.toUpperCase() : 파일;
      const 직접 = 회고.뽑기({ ...옵션, 출력: path.join(임시, '직접', 항목.세션), 세션들: [파일, 직접경로] });
      assert.deepEqual(직접.세션.map((x) => [x.기록, x.세션, x.사람말수]), [[파일, 항목.세션, 1]]);
    } finally { fs.openSync = 원래열기; }
    assert.ok(!열린파일.includes(이웃기록), '지정하지 않은 rollout까지 열었다');
  }
  const 막힘 = 회고.뽑기({ ...옵션, 세션들: [id(4), id(10)] });
  assert.deepEqual(막힘.막힌세션.map((x) => x.세션), [id(4), id(10)]);
  assert.deepEqual(막힘.세션, []);
  assert.deepEqual(회고.마침({ ...옵션, 무인: true, 실행: true }).바꿈, []);
  assert.equal(회고.마침({ ...옵션, 목록: 첫.목록경로, 실행: true }).바꿈.length, 4);
  fs.appendFileSync(코덱스, jsonl([사용자('새 가상 정렬 입력', 2)]));
  fs.appendFileSync(제미나이, jsonl([입력('새 가상 색상 입력', 3)]));
  const 다음 = 회고.뽑기({ ...옵션, 다음: 10 });
  assert.equal(다음.세션.length, 2);
  for (const 항목 of 다음.세션) {
    assert.equal(항목.시작바이트, 첫.세션.find((x) => x.기록 === 항목.기록).끝바이트);
    assert.equal(항목.사람말수, 1);
  }
});

// Codex 기록 꾸미기(프로그램 세션 시험 둘이 함께 쓴다). 첫 줄 session_meta의 칸만 바꿔 쓴다.
function 코덱스틀(t, 이름) {
  const 임시 = 임시폴더(t, 이름);
  const 옵션 = {
    저장소: path.join(임시, '작업'), 기록뿌리: path.join(임시, 'claude'),
    코덱스홈: path.join(임시, 'codex'), 제미나이홈: path.join(임시, 'gemini'),
    진행경로: path.join(임시, 'state', '진행.json'), 출력: path.join(임시, 'out'), 조용: 0,
  };
  const 시각 = new Date(Date.now() - 3600000).toISOString();
  const id = (n) => 'eeeeeeee-0000-0000-0000-' + String(n).padStart(12, '0');
  const 사건 = (type, payload) => ({ timestamp: 시각, type, payload });
  const 경로들 = {};
  return {
    임시, 옵션, id, 경로들,
    사용자: (text, n) => 사건('event_msg', { type: 'item_completed', item: { type: 'UserMessage', id: 'turn-' + n, content: [{ type: 'text', text }] } }),
    옛사용자: (message) => 사건('event_msg', { type: 'user_message', message }),
    코덱스답: (text) => 사건('event_msg', { type: 'item_completed', item: { type: 'AgentMessage', content: [{ type: 'Text', text }] } }),
    메타: (n, 칸) => 사건('session_meta', { id: id(n), cwd: 옵션.저장소, ...칸 }),
    // 턴 표식: 한 번 도는 exec 기록에는 각각 하나뿐이다(codex resume으로 이어 쓰면 늘어난다).
    턴맥락: () => 사건('turn_context', { cwd: 옵션.저장소, model: 'gpt' }),
    턴시작: (type = 'task_started') => 사건('event_msg', { type }),
    rollout(n, 머리, 행) {
      const 파일 = path.join(옵션.코덱스홈, 'sessions', '2026', '12', '08', 'rollout-day-' + id(n) + '.jsonl');
      fs.mkdirSync(path.dirname(파일), { recursive: true });
      fs.writeFileSync(파일, [머리, ...행].map((o) => JSON.stringify(o)).join('\n') + '\n');
      경로들[n] = 파일;
      return 파일;
    },
  };
}
// 사람 세션과 프로그램 세션의 첫 말 글을 똑같이 둔다(낱말로 가르지 않는다는 것을 보인다).
const 의뢰같은말 = '이 묶음을 검수해 줘. 의뢰문이다.';

test('프로그램이 띄운 Codex 세션(첫 줄 session_meta의 source exec · originator codex_exec)의 사람 줄은 말씀 0, 「프로그램 세션」 거르개의 수로 세고 마침 --무인으로 넘긴다', (t) => {
  const { 옵션, id, 경로들, 사용자, 옛사용자, 코덱스답, 메타, rollout } = 코덱스틀(t, 'codex-exec');
  rollout(1, 메타(1, { source: 'exec', originator: 'codex_exec' }), [사용자(의뢰같은말, 1), 옛사용자(의뢰같은말), 코덱스답('검수했습니다.')]);
  // 이웃 입력: 두 칸 가운데 하나만 맞아도 프로그램 세션이다. 대소문자가 다르거나 빈 값이면 알려진 표식이 아니라 사람 세션으로 읽는다.
  rollout(3, 메타(3, { originator: 'codex_exec' }), [사용자('짧은 부탁', 1)]);
  rollout(4, 메타(4, { source: 'exec', originator: 'Codex Desktop' }), [사용자('짧은 부탁', 1)]);
  rollout(5, 메타(5, { source: 'EXEC', originator: 'Codex_Exec' }), [사용자('짧은 부탁', 1)]);
  rollout(6, 메타(6, { source: '', originator: '' }), [사용자('짧은 부탁', 1)]);
  // 첫 줄이 session_meta가 아니거나 payload가 없으면 지금처럼 목록에 올리지 못한 자리로 드러난다(조용히 어느 쪽으로도 읽지 않는다).
  rollout(7, 사용자('머리 없는 기록', 1), [메타(7, { source: 'exec' })]);
  rollout(8, { timestamp: new Date().toISOString(), type: 'session_meta' }, [사용자('payload 없는 머리', 1)]);

  // 주 스레드와 일꾼 스레드가 같은 셈을 낸다.
  for (const 일꾼 of [{}, { 일꾼: 2, 일꾼문턱: 0 }]) {
    const 대기 = 회고.대기({ ...옵션, ...일꾼, 캐시쓰기: false });
    const 셈 = Object.fromEntries(대기.세션.map((x) => [x.세션, [x.사람말수, x.걸러냄['프로그램 세션'] || 0, x.무인, Boolean(x.프로그램)]]));
    assert.deepEqual(셈, {
      [id(1)]: [0, 2, true, true],
      [id(3)]: [0, 1, true, true],
      [id(4)]: [0, 1, true, true],
      [id(5)]: [1, 0, false, false],
      [id(6)]: [1, 0, false, false],
    });
    assert.deepEqual([대기.드러냄.표식.프로그램, 대기.드러냄.표식.말씀, 대기.드러냄.표식.수], [4, 2, 6]);
    assert.deepEqual(대기.못오름.map((x) => x.자리).sort(), [경로들[7], 경로들[8]].sort());
    // 일꾼을 요청한 돌림은 기록 다섯을 모두 일꾼 스레드가 훑었는지 본다(주 스레드가 직접 훑고 같은 셈을 내도 지나가지 않게).
    if (일꾼.일꾼) assert.deepEqual([대기.훑기.일꾼결과, 대기.훑기.직접], [5, 0], '일꾼 스레드로 훑지 않았다');
  }
  // 뽑기: --다음은 프로그램 세션을 고르지 않고, 경로로 직접 줘도 말씀 0이라 발췌가 없다.
  assert.deepEqual(회고.뽑기({ ...옵션, 다음: 10 }).세션.map((x) => x.세션).sort(), [id(5), id(6)]);
  const 직접 = 회고.뽑기({ ...옵션, 출력: path.join(옵션.출력, '..', '직접'), 세션들: [경로들[1]] });
  assert.deepEqual(직접.세션.map((x) => [x.세션, x.사람말수, x.발췌.length]), [[id(1), 0, 0]]);
  // 마침 --무인이 프로그램 세션을 끝까지 읽은 것으로 넘기고, 다음 대기에는 남지 않는다.
  assert.deepEqual(회고.마침({ ...옵션, 무인: true, 실행: true }).바꿈.map((x) => x.세션).sort(), [id(1), id(3), id(4)]);
  assert.deepEqual(회고.대기({ ...옵션, 캐시쓰기: false }).세션.map((x) => x.세션).sort(), [id(5), id(6)]);
});

test('Codex Desktop(originator Codex Desktop · source vscode)의 한 줄 세션은 프로그램 세션과 같은 글이어도 말씀 1로 뽑힌다', (t) => {
  const { 옵션, id, 사용자, 코덱스답, 메타, rollout } = 코덱스틀(t, 'codex-desktop');
  rollout(1, 메타(1, { source: 'exec', originator: 'codex_exec' }), [사용자(의뢰같은말, 1), 코덱스답('검수했습니다.')]);
  rollout(2, 메타(2, { source: 'vscode', originator: 'Codex Desktop' }), [사용자(의뢰같은말, 1), 코덱스답('검수했습니다.')]);
  const 대기 = 회고.대기({ ...옵션, 캐시쓰기: false });
  const 셈 = Object.fromEntries(대기.세션.map((x) => [x.세션, [x.사람말수, x.걸러냄['프로그램 세션'] || 0, x.무인]]));
  assert.deepEqual(셈, { [id(1)]: [0, 1, true], [id(2)]: [1, 0, false] });
  const 첫 = 회고.뽑기({ ...옵션, 다음: 10 });
  assert.deepEqual(첫.세션.map((x) => [x.세션, x.사람말수]), [[id(2), 1]]);
  assert.ok(fs.readFileSync(path.join(옵션.출력, 첫.세션[0].발췌[0].이름), 'utf8').includes(의뢰같은말));
});

test('이어 쓴 exec 세션(codex resume으로 턴이 둘 이상)은 프로그램 표시를 달지 않아 첫 exec 지시문까지 사람 줄을 모두 말씀으로 센다: 턴 표식(turn_context · task_started · turn_started)이나 사람 줄(꼴마다)이 하나라도 둘이 되면 표시가 꺼진다(GPT 검수 GA1)', (t) => {
  const { 옵션, id, 사용자, 옛사용자, 코덱스답, 메타, rollout, 턴맥락, 턴시작 } = 코덱스틀(t, 'codex-resume');
  const exec = () => 메타(0, { source: 'exec', originator: 'codex_exec' });
  const 머리 = (n) => ({ ...exec(), payload: { ...exec().payload, id: id(n) } });
  const 첫턴 = [턴맥락(), 턴시작(), 사용자(의뢰같은말, 1), 옛사용자(의뢰같은말), 코덱스답('검수했습니다.')];
  // 1: 한 번 돈 exec(턴 표식 하나씩, 사람 줄은 꼴마다 하나) — 지금처럼 프로그램 세션.
  rollout(1, 머리(1), 첫턴);
  // 2: 사람이 이어 쓴 두 번째 턴(turn_context + task_started + 사람 user_message) — 말씀 둘(첫 지시문 + 새 말).
  rollout(2, 머리(2), [턴맥락(), 턴시작(), 사용자(의뢰같은말, 1), 코덱스답('검수했습니다.'), 턴맥락(), 턴시작(), 옛사용자('이어서 이것도 봐 줘'), 코덱스답('봤습니다.')]);
  // 이웃 입력: 표식 하나씩만 늘어도 표시가 꺼진다(각 조건이 따로 막는지).
  rollout(3, 머리(3), [...첫턴, 턴맥락()]);
  rollout(4, 머리(4), [...첫턴, 턴시작()]);
  rollout(5, 머리(5), [...첫턴, 턴시작('turn_started'), 턴시작('turn_started')]);
  rollout(6, 머리(6), [...첫턴, 사용자('다음 말', 2)]);
  rollout(7, 머리(7), [...첫턴, 옛사용자('다음 말')]);
  for (const 일꾼 of [{}, { 일꾼: 2, 일꾼문턱: 0 }]) {
    const 대기 = 회고.대기({ ...옵션, ...일꾼, 캐시쓰기: false });
    if (일꾼.일꾼) assert.deepEqual([대기.훑기.일꾼결과, 대기.훑기.직접], [7, 0], '일꾼 스레드로 훑지 않았다');
    const 셈 = Object.fromEntries(대기.세션.map((x) => [x.세션, [x.사람말수, x.걸러냄['프로그램 세션'] || 0, Boolean(x.프로그램), Boolean(x.프로그램이음)]]));
    assert.deepEqual(셈, {
      [id(1)]: [0, 2, true, false],
      [id(2)]: [2, 0, false, true],
      [id(3)]: [2, 0, false, true],
      [id(4)]: [2, 0, false, true],
      [id(5)]: [2, 0, false, true],
      [id(6)]: [3, 0, false, true],
      [id(7)]: [3, 0, false, true],
    });
  }
});

test('무인으로 넘긴 exec 세션에 사람이 두 번째 턴을 붙이면 다음 대기에서 새 사람 줄이 말씀 1로 잡히고 뽑기 --다음이 그 줄을 발췌한다(GPT 검수 GA1)', (t) => {
  const { 옵션, id, 경로들, 사용자, 옛사용자, 코덱스답, 메타, rollout, 턴맥락, 턴시작 } = 코덱스틀(t, 'codex-resume-after');
  rollout(1, 메타(1, { source: 'exec', originator: 'codex_exec' }), [턴맥락(), 턴시작(), 사용자(의뢰같은말, 1), 코덱스답('검수했습니다.')]);
  const 첫 = 회고.대기({ ...옵션, 캐시쓰기: false });
  assert.deepEqual(첫.세션.map((x) => [x.세션, x.사람말수, x.무인, Boolean(x.프로그램)]), [[id(1), 0, true, true]]);
  assert.deepEqual(회고.마침({ ...옵션, 무인: true, 실행: true }).바꿈.map((x) => x.세션), [id(1)]);
  assert.deepEqual(회고.대기({ ...옵션, 캐시쓰기: false }).세션, []);
  const 새말 = '아까 그 검수 결과 다시 정리해 줘';
  fs.appendFileSync(경로들[1], [턴맥락(), 턴시작(), 옛사용자(새말), 코덱스답('정리했습니다.')].map((o) => JSON.stringify(o)).join('\n') + '\n');
  const 다음 = 회고.대기({ ...옵션, 캐시쓰기: false });
  assert.deepEqual(다음.세션.map((x) => [x.세션, x.사람말수, x.걸러냄['프로그램 세션'] || 0, x.무인, Boolean(x.프로그램), Boolean(x.프로그램이음)]),
    [[id(1), 1, 0, false, false, true]]);
  const 뽑음 = 회고.뽑기({ ...옵션, 다음: 10 });
  assert.deepEqual(뽑음.세션.map((x) => [x.세션, x.사람말수]), [[id(1), 1]]);
  const 글 = fs.readFileSync(path.join(옵션.출력, 뽑음.세션[0].발췌[0].이름), 'utf8');
  assert.ok(글.includes(새말), '새 말씀이 발췌에 없다');
  assert.ok(!글.includes(의뢰같은말), '이미 넘긴 exec 지시문을 다시 실었다');
});

test('훑기 캐시 칸은 훑을 때의 프로그램 표시를 적고, exec 세션을 이어 써서 표시가 꺼지면 그 칸을 버리고 처음부터 다시 훑어 첫 지시문도 말씀으로 센다(GPT 검수 GA2)', (t) => {
  const { 옵션, id, 경로들, 사용자, 옛사용자, 코덱스답, 메타, rollout, 턴맥락, 턴시작 } = 코덱스틀(t, 'codex-resume-cache');
  rollout(1, 메타(1, { source: 'exec', originator: 'codex_exec' }), [턴맥락(), 턴시작(), 사용자(의뢰같은말, 1), 코덱스답('검수했습니다.')]);
  const 첫 = 회고.대기(옵션);
  assert.deepEqual(첫.세션.map((x) => [x.세션, x.사람말수, Boolean(x.프로그램)]), [[id(1), 0, true]]);
  const 캐시 = JSON.parse(fs.readFileSync(path.join(path.dirname(옵션.진행경로), '훑기캐시.json'), 'utf8'));
  const 칸 = 캐시.파일[경로들[1]];
  assert.equal(칸.프로그램끝, fs.statSync(경로들[1]).size);
  assert.equal(칸.끝바이트, fs.statSync(경로들[1]).size);
  // 표시가 그대로면 캐시를 쓴다(다시 훑을 것이 없다).
  assert.deepEqual([회고.대기(옵션).세션[0].사람말수, 회고.대기(옵션).훑기.직접 + 회고.대기(옵션).훑기.일꾼결과], [0, 0]);
  fs.appendFileSync(경로들[1], [턴맥락(), 턴시작(), 옛사용자('이어서 이것도'), 코덱스답('네.')].map((o) => JSON.stringify(o)).join('\n') + '\n');
  // 캐시 칸에서 이어 훑었다면 첫 지시문은 옛 판정(프로그램 세션) 그대로 남아 말씀 1이었다.
  const 다음 = 회고.대기(옵션);
  assert.deepEqual(다음.세션.map((x) => [x.세션, x.사람말수, x.걸러냄['프로그램 세션'] || 0, Boolean(x.프로그램)]), [[id(1), 2, 0, false]]);
  const 새칸 = JSON.parse(fs.readFileSync(path.join(path.dirname(옵션.진행경로), '훑기캐시.json'), 'utf8')).파일[경로들[1]];
  assert.deepEqual([새칸.시작, 새칸.프로그램끝, 새칸.끝바이트], [0, null, fs.statSync(경로들[1]).size]);
});

test('목록이 exec 한 턴으로 판정한 뒤 훑기 전에 재개 턴이 붙어도, 판정한 끝 바이트(프로그램끝) 뒤의 사람 줄은 말씀으로 읽어 마침 --무인이 넘기지 않고 뽑기가 그 줄만 싣는다(GPT 다시 검수 GA1 · GA4)', (t) => {
  const { 옵션, id, 경로들, 사용자, 옛사용자, 코덱스답, 메타, rollout, 턴맥락, 턴시작 } = 코덱스틀(t, 'codex-resume-race');
  const 머리 = rollout(1, 메타(1, { source: 'exec', originator: 'codex_exec' }), [턴맥락(), 턴시작(), 사용자(의뢰같은말, 1), 코덱스답('검수했습니다.')]);
  const 판정크기 = fs.statSync(머리).size;
  const 새말 = '방금 그 결과를 다시 정리해 줘';
  const 이어쓰기 = () => fs.appendFileSync(경로들[1], [턴맥락(), 턴시작(), 옛사용자(새말), 코덱스답('정리했습니다.')].map((o) => JSON.stringify(o)).join('\n') + '\n');
  // 목록(세션기록 코덱스목록)이 기록의 크기를 잰 바로 뒤에 재개 턴이 붙는 꼴: 그 stat이 돌아간 뒤에 덧붙인다.
  const 원래 = fs.statSync;
  let 붙임 = false;
  t.mock.method(fs, 'statSync', function (p, ...나머지) {
    const st = 원래.call(this, p, ...나머지);
    if (!붙임 && path.resolve(String(p)) === path.resolve(경로들[1])) { 붙임 = true; 이어쓰기(); }
    return st;
  });
  const r = 회고.대기({ ...옵션, 캐시쓰기: false });
  assert.ok(붙임, '목록이 기록을 재지 않았다');
  assert.deepEqual(r.세션.map((x) => [x.세션, x.사람말수, x.걸러냄['프로그램 세션'] || 0, x.무인, x.프로그램끝]),
    [[id(1), 1, 1, false, 판정크기]]);
  t.mock.restoreAll();
  // 다음 목록은 이어 쓴 기록(턴 둘)을 보고 표시를 끈다. 어느 쪽이든 무인으로 넘기지 않는다.
  assert.deepEqual(회고.마침({ ...옵션, 무인: true, 실행: true }).바꿈.map((x) => x.세션), []);
  const 뽑음 = 회고.뽑기({ ...옵션, 다음: 10 });
  const 글 = fs.readFileSync(path.join(옵션.출력, 뽑음.세션[0].발췌[0].이름), 'utf8');
  assert.ok(글.includes(새말), '새 말씀이 발췌에 없다');
});

test('세션훑기도 프로그램끝 앞에서 시작한 줄만 프로그램 세션으로 거르고, 그 뒤의 줄은 말씀으로 싣는다(이웃 값: 0 · 파일 끝)', (t) => {
  const { 옵션, 경로들, 사용자, 옛사용자, 코덱스답, 메타, rollout, 턴맥락, 턴시작 } = 코덱스틀(t, 'codex-program-end');
  const 파일 = rollout(1, 메타(1, { source: 'exec', originator: 'codex_exec' }), [턴맥락(), 턴시작(), 사용자(의뢰같은말, 1), 코덱스답('검수했습니다.')]);
  const 끝 = fs.statSync(파일).size;
  fs.appendFileSync(경로들[1], [옛사용자('이어서 이것도 봐 줘'), 코덱스답('네.')].map((o) => JSON.stringify(o)).join('\n') + '\n');
  const 훑기 = (프로그램끝) => 회고.세션훑기(파일, 0, { 이후ms: 0, 형식: 'Codex', 프로그램끝 });
  const 수 = (프로그램끝) => 훑기(프로그램끝).토막들.length;
  // 끝에서: exec 지시문만 걸러지고 이어 쓴 말 하나가 실린다. 0 · 없음: 아무 줄도 걸러지지 않는다. 파일 끝: 둘 다 걸러진다.
  assert.deepEqual([수(끝), 수(0), 수(undefined), 수(fs.statSync(파일).size)], [1, 2, 2, 0]);
});

test('같은 turn_id로 다시 적은 turn_context(한 턴 안의 자동 압축)는 한 턴으로 세어 프로그램 세션이고, turn_id가 다른 둘째 턴이 붙으면 이어 쓴 세션으로 본다(GPT 다시 검수 GA2)', (t) => {
  const { 옵션, id, 경로들, 사용자, 코덱스답, 메타, rollout } = 코덱스틀(t, 'codex-compact');
  const 시각 = new Date(Date.now() - 3600000).toISOString();
  const 맥락 = (turn_id) => ({ timestamp: 시각, type: 'turn_context', payload: { cwd: 옵션.저장소, turn_id } });
  const 시작 = (turn_id) => ({ timestamp: 시각, type: 'event_msg', payload: { type: 'task_started', turn_attribution: { turn_id, turn_trigger: 'exec' } } });
  rollout(1, 메타(1, { source: 'exec', originator: 'codex_exec' }), [시작('A'), 맥락('A'), 사용자(의뢰같은말, 1), 맥락('A'), 코덱스답('검수했습니다.')]);
  const 첫 = 회고.대기({ ...옵션, 캐시쓰기: false });
  assert.deepEqual(첫.세션.map((x) => [x.세션, x.사람말수, Boolean(x.프로그램), Boolean(x.프로그램이음)]), [[id(1), 0, true, false]]);
  fs.appendFileSync(경로들[1], [시작('B'), 맥락('B')].map((o) => JSON.stringify(o)).join('\n') + '\n');
  const 다음 = 회고.대기({ ...옵션, 캐시쓰기: false });
  assert.deepEqual(다음.세션.map((x) => [x.세션, x.사람말수, Boolean(x.프로그램), Boolean(x.프로그램이음)]), [[id(1), 1, false, true]]);
});

test('회고 모듈만 달라져도 옛 목록과 캐시를 새 판독기로 넘기지 않는다', (t) => {
  const 임시 = 임시폴더(t, 'adapter-fingerprint');
  const 사본 = 도구사본(path.join(임시, '사본', 'tools'), '회고.js');
  const 부품 = path.join(path.dirname(사본), 'lib', '회고어댑터.js');
  const 옛도구 = require(사본);
  const 옵션 = 기본옵션(path.join(임시, 'projects'), path.join(임시, 'state', '진행.json'));
  const 가 = 기록짓기('cccccccc-0000-0000-0000-000000000000', Date.now());
  가.사람(0, '가상의 진행 호환 확인');
  가.쓰기(옵션.기록뿌리);
  옛도구.대기(옵션);
  const r = 옛도구.뽑기({ ...옵션, 세션들: ['cccccccc'], 출력: path.join(임시, 'out') });
  fs.appendFileSync(부품, '\n// 다른 판독기 사본\n');
  delete require.cache[사본];
  const 새도구 = require(사본);
  assert.notEqual(새도구.도구지문(), 옛도구.도구지문());
  assert.throws(() => 새도구.마침({ ...옵션, 목록: r.목록경로, 실행: true }), /지문/);
  assert.equal(새도구.대기(옵션).모르는종류근거.캐시로이은기록, 0);
  assert.ok(!fs.existsSync(옵션.진행경로));
});

test('기존 Claude 진행 파일에서 이어 읽어 같은 대기열 말씀 열쇠를 내고 이전 도구의 캐시는 다시 계산한다', (t) => {
  const 임시 = 임시폴더(t, 'legacy-progress');
  const 옵션 = 기본옵션(path.join(임시, 'projects'), path.join(임시, 'state', '진행.json'));
  const id = 'cccccccc-1111-2222-3333-444444444444';
  const 가 = 기록짓기(id, Date.now() - 3600000);
  가.사람(0, '이미 읽은 가상 말씀');
  가.글(1, '이전 가상 답변입니다.');
  const 시작 = Buffer.byteLength(가.글모음());
  가.대기열(2, '대기열에 덧붙인 가상 말씀');
  const 파일 = 가.쓰기(옵션.기록뿌리);
  const 마지막 = JSON.parse(가.줄들.at(-1));
  const 열쇠 = crypto.createHash('sha256').update([id, 마지막.uuid, 마지막.timestamp].join('|')).digest('hex').slice(0, 12);
  fs.mkdirSync(path.dirname(옵션.진행경로));
  const 옛진행 = JSON.stringify({ 판: 1, 파일: { [파일]: { bytes: 시작, mtimeMs: Date.now(), 마침시각: 마지막.timestamp } } });
  fs.writeFileSync(옵션.진행경로, 옛진행);
  const 캐시 = 회고.캐시경로(옵션.진행경로);
  fs.writeFileSync(캐시, JSON.stringify({ 판: 16, 도구지문: '0'.repeat(64), 파일: { [파일]: {} } }));
  const 대기 = 회고.대기(옵션);
  assert.equal(대기.세션[0].시작바이트, 시작);
  assert.equal(대기.세션[0].사람말수, 1);
  assert.equal(JSON.parse(fs.readFileSync(캐시)).도구지문, 회고.도구지문());
  const r = 회고.뽑기({ ...옵션, 다음: 1, 출력: path.join(임시, 'out') });
  const 글 = fs.readFileSync(path.join(r.출력, r.세션[0].발췌[0].이름), 'utf8');
  assert.ok(글.includes('말씀 열쇠 ' + 열쇠));
  assert.match(글, /이전 가상 답변입니다/);
  assert.doesNotMatch(글, /이미 읽은 가상 말씀/);
  assert.equal(fs.readFileSync(옵션.진행경로, 'utf8'), 옛진행);
  assert.equal(회고.마침({ ...옵션, 목록: r.목록경로, 실행: true }).바꿈.length, 1);
  assert.equal(JSON.parse(fs.readFileSync(옵션.진행경로)).파일[파일].bytes, fs.statSync(파일).size);
});

test('다른 AI의 낯선 입력 블록과 잘린 요청은 Claude의 알던줄로도 넘길 수 없다', () => {
  const 알던 = 회고.기본알던();
  const 판정 = (o, 형식) => 회고.줄가르기(Buffer.from(JSON.stringify(o)), 알던, false, 형식).종류;
  const 사건 = (content) => ({ type: 'event_msg', payload: { type: 'item_completed', item: { type: 'UserMessage', content } } });
  assert.equal(판정(사건([{ type: 'image', url: '가상 그림' }]), 'Codex'), '사람말');
  const 옛입력 = (p) => ({ type: 'event_msg', payload: { type: 'user_message', message: '', ...p } });
  assert.equal(판정(옛입력({ images: ['가상 그림 자료'], local_images: [] }), 'Codex'), '사람말');
  assert.equal(판정(옛입력({ images: null, local_images: ['가상 경로'] }), 'Codex'), '사람말');
  assert.equal(판정(옛입력({ images: [{ future: '새 첨부 형식' }] }), 'Codex'), '모름');
  assert.equal(판정(사건([{ type: 'new_input', text: '가상 글' }]), 'Codex'), '모름');
  assert.equal(판정({ type: 'system' }, 'Codex'), '모름');
  const 전달표지 = (payload) => ({ timestamp: '2026-12-06T00:00:00Z', ordinal: 3, type: 'inter_agent_communication_metadata', payload });
  assert.equal(판정(전달표지({ trigger_turn: true }), 'Codex'), '건넘');
  assert.equal(판정(전달표지({ trigger_turn: false }), 'Codex'), '건넘');
  assert.equal(판정(전달표지({ trigger_turn: true, message: '가상' }), 'Codex'), '모름');
  assert.equal(판정(전달표지({ trigger_turn: 'yes' }), 'Codex'), '모름');
  assert.equal(판정(전달표지({}), 'Codex'), '모름');
  const 요청 = { type: 'USER_INPUT', source: 'USER_EXPLICIT', content: '<USER_REQUEST>가상 글</USER_REQUEST>' };
  assert.equal(판정({ ...요청, truncated_fields: ['content'] }, 'Antigravity'), '모름');
  assert.equal(판정({ ...요청, content: '<USER_REQUEST>끝이 잘림' }, 'Antigravity'), '모름');
  assert.equal(판정({ ...요청, source: 'SYSTEM' }, 'Antigravity'), '모름');
});

test('Antigravity 색인에만 남은 지워진 대화는 건너뛰고 폴더만 있고 원문이 없는 대화는 누락으로 표시한다', (t) => {
  const { DatabaseSync } = require('node:sqlite');
  const { pathToFileURL } = require('node:url');
  const 임시 = 임시폴더(t, 'gemini-missing');
  const 저장소 = path.join(임시, 'repo');
  const 제미나이홈 = path.join(임시, 'gemini');
  const 홈 = path.join(제미나이홈, 'antigravity');
  const id = (n) => 'bbbbbbbb-0000-0000-0000-' + String(n).padStart(12, '0');
  const 있음 = path.join(홈, 'brain', id(1), '.system_generated', 'logs', 'transcript.jsonl');
  fs.mkdirSync(path.dirname(있음), { recursive: true });
  fs.writeFileSync(있음, JSON.stringify({ type: 'USER_INPUT', source: 'USER_EXPLICIT', content: '<USER_REQUEST>가상</USER_REQUEST>' }) + '\n');
  fs.mkdirSync(path.join(홈, 'brain', id(3), '.system_generated', 'logs'), { recursive: true });
  const db = new DatabaseSync(path.join(홈, 'conversation_summaries.db'));
  try {
    db.exec('CREATE TABLE conversation_summaries(conversation_id TEXT, workspace_uris TEXT, parent_conversation_id TEXT)');
    const 넣기 = db.prepare('INSERT INTO conversation_summaries VALUES (?, ?, ?)');
    for (const n of [1, 2, 3]) 넣기.run(id(n), JSON.stringify([pathToFileURL(저장소).href]), '');
  } finally { db.close(); }

  const 못오름 = [];
  const 목록 = 회고.세션기록목록({ 저장소, 기록뿌리: path.join(임시, 'claude'), 코덱스홈: path.join(임시, 'codex'), 제미나이홈 }, 못오름);
  assert.deepEqual(목록.map((x) => [x.경로, x.세션]), [[있음, id(1)]]);
  // id(2)는 brain 폴더 자체가 없어 담지 않고, id(3)은 폴더만 있고 원문이 없어 누락으로 남는다.
  assert.deepEqual(못오름, [{ 자리: path.join(홈, 'brain', id(3), '.system_generated', 'logs', 'transcript.jsonl'), 까닭: 'ENOENT' }]);
});

test('Codex 머리말은 버퍼를 넘어도 작업 폴더를 판별하고 깨진 머리말은 누락으로 표시한다', (t) => {
  const 임시 = 임시폴더(t, 'rollout-header');
  const 기록뿌리 = path.join(임시, 'claude');
  const 코덱스홈 = path.join(임시, 'codex');
  const 폴더 = path.join(코덱스홈, 'archived_sessions');
  const 저장소 = path.join(임시, 'repo');
  fs.mkdirSync(폴더, { recursive: true });
  const id = 'cccccccc-0000-0000-0000-000000000001';
  const 큰머리 = JSON.stringify({ type: 'session_meta', payload: { id, base_instructions: '가'.repeat(31000), cwd: 저장소 } });
  const 파일 = path.join(폴더, 'rollout-A.jsonl');
  fs.writeFileSync(파일, 큰머리 + '\n');
  fs.writeFileSync(path.join(폴더, 'rollout-B.jsonl'), 큰머리.replace(JSON.stringify(저장소), JSON.stringify(저장소 + '2')) + '\n');
  const 깨짐 = path.join(폴더, 'rollout-C.jsonl');
  const raw = Buffer.from(큰머리 + '\n');
  raw[raw.indexOf(Buffer.from('가'))] = 0xff;
  fs.writeFileSync(깨짐, raw);

  const 못오름 = [];
  const 목록 = 회고.세션기록목록({ 저장소, 기록뿌리, 코덱스홈 }, 못오름);
  assert.deepEqual(목록.map((x) => [x.경로, x.세션]), [[파일, id]]);
  assert.deepEqual(못오름.map((x) => x.자리), [깨짐]);
});
