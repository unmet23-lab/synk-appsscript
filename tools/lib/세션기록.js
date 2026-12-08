'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { fileURLToPath } = require('node:url');
const { isUtf8 } = require('node:buffer');
const { 공용작업본 } = require('./공용작업본.js');

function 프로젝트폴더이름(경로) {
  return path.resolve(경로).replace(/[^A-Za-z0-9]/g, '-');
}

function 못오름추가(못오름, 자리, e) {
  if (!못오름) return;
  if (e && e.code === 'ENOENT') {
    // 따라간 끝이 없는 연결은 이름이 남아 있다(lstat이 된다). 이름까지 없으면 사라진 것이다.
    try { fs.lstatSync(자리); } catch (e2) { if (e2 && e2.code === 'ENOENT') return; }
  }
  못오름.push({ 자리, 까닭: (/^[A-Z_0-9]+$/.test(e?.code) ? e.code : '기록 오류') });
}

function 정규식글(s) {
  return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** 이 저장소와 그 워크트리들의 프로젝트 폴더 규칙: 접두(같거나 접두 + -) 또는 꼴. */
function 기본폴더규칙(저장소 = path.resolve(__dirname, '../..')) {
  const 접두 = new Set();
  try { 접두.add(프로젝트폴더이름(공용작업본(저장소))); } catch { /* ignore */ }
  접두.add(프로젝트폴더이름(path.join(os.homedir(), 'Documents', 'SYNK-appsscript')));
  접두.add('D:\\SYNK-worktrees\\SYNK-appsscript'.replace(/[^A-Za-z0-9]/g, '-'));
  const 코덱스 = 프로젝트폴더이름(path.join(os.homedir(), '.codex', 'worktrees'));
  return { 접두: [...접두], 꼴: [/^D--SYNK-worktrees-codex-.+-SYNK-appsscript$/i, new RegExp(`^${정규식글(코덱스)}-.+-SYNK-appsscript$`)] };
}

function 폴더맞음(이름, 규칙) {
  return (규칙.접두 || []).some((p) => 이름 === p || 이름.startsWith(`${p}-`)) || (규칙.꼴 || []).some((re) => re.test(이름));
}

// Windows에서 입력한 경로의 대소문자가 달라도 목록에 발견한 원래 이름을 진행 키로 쓴다.
function 경로열쇠(p) {
  const 절대 = path.resolve(p);
  return process.platform === 'win32' ? 절대.toLowerCase() : 절대;
}

// 경로만 지정한 뽑기는 그 파일과 상위 폴더만 탐색한다. id도 함께 주면 전체에서 모호성을 확인한다.
function 경로선택(인자들) {
  if (!인자들?.length || !인자들.every((a) => /\.jsonl$/i.test(String(a).trim()))) return null;
  const 파일들 = 인자들.map((a) => path.resolve(String(a).trim()));
  const 자리 = new Set();
  for (const p of 파일들) {
    for (let k = 경로열쇠(p); !자리.has(k); k = path.dirname(k)) 자리.add(k);
  }
  return { 파일들, 포함: (p) => 자리.has(경로열쇠(p)) };
}

/**
 * 규칙에 맞는 폴더 바로 아래의 *.jsonl 기록들. 못오름 배열을 주면 목록에 올리지 못한 자리를 { 자리, 까닭 }으로 담는다. 읽지 못한
 * 기록 뿌리, 따라가지 못한 폴더 정션, 열지 못한 폴더, 크기를 읽지 못한 기록(끊긴 파일 연결)이다. 그런 자리의 기록은 목록에 없어
 * 대기가 어느 줄에도 세지 못하니, 대기가 그 수를 따로 드러내고 모르는 종류의 근거를 온전하지 않다고 본다. 이름까지 사라진 것
 * (뿌리가 아예 없거나, 목록을 읽은 뒤 지워진 폴더 · 기록)은 기록이 없는 것이라 담지 않는다.
 */
function 기록목록(뿌리, 규칙, 못오름 = null) {
  const 결과 = [];
  클로드목록(뿌리, 규칙, 못오름, 결과, -Infinity, null);
  return 결과.sort((a, b) => a.경로.localeCompare(b.경로));
}

function 클로드목록(뿌리, 규칙, 못오름, 결과, 이후, 선택) {
  if (선택 && !선택.포함(뿌리)) return;
  const 못 = (자리, e) => 못오름추가(못오름, 자리, e);
  let 폴더들;
  try { 폴더들 = fs.readdirSync(뿌리, { withFileTypes: true }); } catch (e) { 못(뿌리, e); return; }
  for (const d of 폴더들) {
    if (!폴더맞음(d.name, 규칙)) continue;
    const 폴더 = path.join(뿌리, d.name);
    if (선택 && !선택.포함(폴더)) continue;
    // 옛 워크트리 폴더는 D:\SYNK-claude-history\projects로 옮기고 정션으로 이어 둔 것이 많다(12-02 실측 147개). 연결도 따라간다.
    if (!d.isDirectory()) {
      if (!d.isSymbolicLink() || 규칙.연결폴더 === false) continue;
      try { if (!fs.statSync(폴더).isDirectory()) continue; } catch (e) { 못(폴더, e); continue; }
    }
    let 파일들;
    try { 파일들 = fs.readdirSync(폴더, { withFileTypes: true }); } catch (e) { 못(폴더, e); continue; }
    for (const f of 파일들) {
      // 기록 파일도 D:로 옮기고 연결만 남긴 것이 많다(12-02 메인 폴더 1,418개 가운데 1,231개). statSync가 연결을 따라간다.
      if (!(f.isFile() || f.isSymbolicLink()) || !f.name.endsWith('.jsonl')) continue;
      const 경로 = path.join(폴더, f.name);
      if (선택 && !선택.포함(경로)) continue;
      try {
        const st = fs.statSync(경로);
        if (!st.isFile() || st.mtimeMs < 이후) continue;
        // 생긴ms: 기록이 생긴 시각(대기의 「조용하지 않아 건너뛴 기록」이 진행 기록에 넘긴 시각이 없을 때 쓴다). 못 읽는 파일 체계면 수정 · 바뀐 시각 가운데 이른 것.
        const 생긴ms = st.birthtimeMs > 0 ? st.birthtimeMs : Math.min(st.ctimeMs, st.mtimeMs);
        결과.push({ 경로, 세션: f.name.slice(0, -'.jsonl'.length), 폴더: d.name, 크기: st.size, mtimeMs: st.mtimeMs, 생긴ms });
      } catch (e) { 못(경로, e); }
    }
  }
}

// 소유 프로젝트는 대화 본문을 보기 전에 기록의 작업 폴더로 판정한다.
// Claude의 납작한 폴더 이름은 경로 경계를 잃으므로 다른 두 형식에는 그 비교를 쓰지 않는다.
function 작업폴더맞음(cwd, 저장소, 공용) {
  if (typeof cwd !== 'string' || !path.isAbsolute(cwd)) return false;
  const 경로 = path.resolve(cwd);
  const 안쪽 = (뿌리) => {
    const rel = path.relative(뿌리, 경로);
    return rel !== '..' && !rel.startsWith('..' + path.sep) && !path.isAbsolute(rel);
  };
  if (안쪽(저장소) || 안쪽(공용)) return true;
  const 웍 = path.join(os.homedir(), '.codex', 'worktrees');
  if (안쪽(웍) && path.relative(웍, 경로).split(path.sep)[1]?.toLowerCase() === 'synk-appsscript') return true;
  return /^D:\/SYNK-worktrees\/(?:SYNK-appsscript\/[^/]+|codex\/[^/]+\/SYNK-appsscript)(?:\/|$)/i.test(경로.replace(/\\/g, '/'));
}

const uuid꼴 = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i;

function 파일정보(경로, 세션, 형식, cwd, st) {
  return { 경로, 세션, 형식, 폴더: 형식, cwd, 크기: st.size, mtimeMs: st.mtimeMs,
    생긴ms: st.birthtimeMs > 0 ? st.birthtimeMs : Math.min(st.ctimeMs, st.mtimeMs) };
}

// 큰 rollout 전체를 읽지 않고 첫 완결 줄(session_meta)만 검사한다.
function 코덱스머리(파일, 조각) {
  const fd = fs.openSync(파일, 'r');
  try {
    const 모음 = [];
    for (let 합 = 0; 합 < 64 * 1024 * 1024; 합 += 조각.length) {
      const n = fs.readSync(fd, 조각, 0, 조각.length);
      if (!n) break;
      const 끝 = 조각.subarray(0, n).indexOf(10);
      if (끝 >= 0) {
        const 마지막 = 조각.subarray(0, 끝);
        const 머리 = 모음.length ? Buffer.concat([...모음, 마지막]) : 마지막;
        if (!isUtf8(머리)) break;
        const o = JSON.parse(머리.toString('utf8'));
        if (o?.type === 'session_meta' && typeof o.payload?.id === 'string' && uuid꼴.test(o.payload.id)
          && typeof o.payload.cwd === 'string' && path.isAbsolute(o.payload.cwd)) return o.payload;
        break;
      }
      모음.push(Buffer.from(조각.subarray(0, n)));
    }
    throw Error('session_meta');
  } finally { fs.closeSync(fd); }
}

/**
 * exec 머리인 Codex 기록이 정말 한 번 돈 exec인지 기록 전체를 줄 단위로 훑어 본다. 한 번 도는 exec는 turn_context 줄과
 * event_msg의 task_started(새 판은 turn_started) 줄이 각각 하나뿐이고, 사람 표식이 선 사용자 줄(회고어댑터가 사람 줄로 고르는 두 꼴:
 * event_msg의 user_message, event_msg item_completed의 UserMessage)도 꼴마다 하나(한 턴 몫)뿐이다. `codex resume`으로 사람이 이어
 * 쓰면 턴이 늘어 이 줄들이 더 생긴다. 줄마다 JSON을 풀어 구조 칸만 보고 글은 보지 않는다.
 * 턴 표식은 줄 수가 아니라 서로 다른 payload.turn_id 수로 센다(Codex는 한 턴 안에서 자동 압축 뒤 같은 턴의 turn_context를 다시 적는다).
 *   turn_id가 없는 표식 줄은 줄마다 다른 턴으로 친다(보수 쪽).
 * 돌려줌: 한 턴이면 { 끝 }(센 마지막 완결 줄의 끝 바이트 — 회고뽑기는 이 앞에서 시작한 줄만 프로그램 세션으로 센다. 판정한 뒤 덧붙은 줄은 말씀으로 읽는다),
 *   넘으면 '이어씀', 풀지 못한 완결 줄이나 줄 상한(64MB)을 넘는 줄이 있으면 '못 셈'(둘 다 보수 쪽: 표시를 달지 않는다).
 * 쓰이는 중인 끝 줄(줄바꿈이 아직 없는 꼬리)은 회고뽑기도 읽지 않으니 세지 않는다.
 */
function 코덱스한턴(파일, 조각, 크기) {
  const 줄최대 = 64 * 1024 * 1024;
  const 셈 = { user_message: 0, UserMessage: 0 };
  const 턴 = { turn_context: new Set(), task_started: new Set(), turn_started: new Set() };
  let 이름없는턴 = 0;
  const 줄보기 = (줄) => {
    let o;
    try { o = JSON.parse(줄.toString('utf8')); } catch { return '못 셈'; }
    const p = o && typeof o === 'object' ? o.payload : null;
    let 칸 = null;
    if (o?.type === 'turn_context') 칸 = 'turn_context';
    else if (o?.type === 'event_msg' && p && typeof p === 'object') {
      if (['task_started', 'turn_started', 'user_message'].includes(p.type)) 칸 = p.type;
      else if (p.type === 'item_completed' && p.item?.type === 'UserMessage') 칸 = 'UserMessage';
    }
    if (칸 && 턴[칸]) {
      const 턴id = p?.turn_id ?? p?.turn_attribution?.turn_id;
      const id = typeof 턴id === 'string' && 턴id ? 턴id : `이름없음:${이름없는턴++}`;
      턴[칸].add(id);
      if (턴[칸].size > 1) return '이어씀';
    } else if (칸 && ++셈[칸] > 1) return '이어씀';
    return null;
  };
  const fd = fs.openSync(파일, 'r');
  try {
    let 모음 = [];
    let 길이 = 0;
    let 큼 = false;
    let 끝 = 0;
    for (let pos = 0; pos < 크기;) {
      const n = fs.readSync(fd, 조각, 0, Math.min(조각.length, 크기 - pos), pos);
      if (n <= 0) break;
      pos += n;
      let s = 0;
      for (let e = 조각.indexOf(10, s); e !== -1 && e < n; s = e + 1, e = 조각.indexOf(10, s)) {
        if (큼 || 길이 + (e - s) > 줄최대) return '못 셈';
        const 줄 = 길이 ? Buffer.concat([...모음, 조각.subarray(s, e)]) : 조각.subarray(s, e);
        모음 = [];
        길이 = 0;
        if (줄.length) {
          const r = 줄보기(줄);
          if (r) return r;
        }
        끝 = pos - n + e + 1;
      }
      if (s < n) {
        if (길이 + (n - s) > 줄최대) { 큼 = true; 모음 = []; 길이 = 0; } else { 모음.push(Buffer.from(조각.subarray(s, n))); 길이 += n - s; }
      }
    }
    return { 끝 };
  } finally { fs.closeSync(fd); }
}

function 코덱스목록(홈, 소속, 이후, 결과, 못오름, 선택) {
  // 이 PC의 보통 머리말은 약 29 KB다. 목록 한 번에 하나의 읽기 버퍼를 재사용한다.
  const 머리버퍼 = Buffer.allocUnsafe(32 * 1024);
  function 폴더읽기(폴더, 깊이) {
    if (선택 && !선택.포함(폴더)) return;
    let 항목;
    try { 항목 = fs.readdirSync(폴더, { withFileTypes: true }); }
    catch (e) { 못오름추가(못오름, 폴더, e); return; }
    for (const f of 항목) {
      const 파일 = path.join(폴더, f.name);
      if (선택 && !선택.포함(파일)) continue;
      if (깊이 < 3 && /^\d{2,4}$/.test(f.name) && (f.isDirectory() || f.isSymbolicLink())) {
        폴더읽기(파일, 깊이 + 1);
      } else if (/^rollout-.*\.jsonl$/i.test(f.name) && (f.isFile() || f.isSymbolicLink())) {
        try {
          const st = fs.statSync(파일);
          if (!st.isFile() || st.mtimeMs < 이후) continue;
          const m = 코덱스머리(파일, 머리버퍼);
          if ((m.source && typeof m.source === 'object' && Object.hasOwn(m.source, 'subagent')) || ['subagent', 'guardian_review'].includes(m.thread_source)) continue;
          if (!소속(m.cwd)) continue;
          const 정보 = 파일정보(파일, m.id, 'Codex', m.cwd, st);
          // 프로그램이 띄운 세션(codex exec): 첫 줄 session_meta의 구조 칸 두 값을 본다(글자 그대로 같을 때만. 대소문자 · 빈 값은 아니다).
          // 그 머리여도 `codex resume`으로 사람이 이어 쓴 기록(턴이 둘 이상, 코덱스한턴)에는 표시를 달지 않고 프로그램이음만 단다(못 센 기록은 둘 다 달지 않는다).
          // 그 기록의 사람 줄은 첫 exec 지시문까지 모두 말씀으로 읽힌다(사람이 끼어든 것으로 보는 보수 쪽).
          // 세션을 빼지 않고 표시만 달아, 회고뽑기가 그 세션의 사람 줄을 줄마다 「프로그램 세션」 거르개로 센다.
          if (m.source === 'exec' || m.originator === 'codex_exec') {
            const 한턴 = 코덱스한턴(파일, 머리버퍼, st.size);
            if (한턴 && typeof 한턴 === 'object') { 정보.프로그램 = true; 정보.프로그램끝 = 한턴.끝; }
            else if (한턴 === '이어씀') 정보.프로그램이음 = true;
          }
          결과.push(정보);
        } catch (e) { 못오름추가(못오름, 파일, e); }
      }
    }
  }
  폴더읽기(path.join(홈, 'sessions'), 0);
  폴더읽기(path.join(홈, 'archived_sessions'), 0);
}

function 제미나이목록(홈, 소속, 이후, 결과, 못오름, 선택) {
  const brain = path.join(홈, 'brain');
  if (선택 && !선택.포함(brain)) return;
  const 색인 = path.join(홈, 'conversation_summaries.db');
  let db;
  try {
    fs.statSync(색인);
    const { DatabaseSync } = require('node:sqlite');
    db = new DatabaseSync(색인, { readOnly: true });
    let sql = "SELECT conversation_id, workspace_uris FROM conversation_summaries WHERE COALESCE(parent_conversation_id, '') = ''";
    const 인자 = [];
    if (선택) {
      const ids = 선택.파일들.map((p) => path.relative(brain, p).split(path.sep)[0]).filter((id) => uuid꼴.test(id));
      sql += ' AND conversation_id COLLATE NOCASE IN (SELECT value FROM json_each(?))';
      인자.push(JSON.stringify(ids));
    }
    const 소속폴더 = new Map();
    for (const { conversation_id: id, workspace_uris } of db.prepare(sql).iterate(...인자)) {
      if (!uuid꼴.test(id)) { 못오름추가(못오름, 색인, Error('id')); continue; }
      if (!workspace_uris) continue;
      let 파일;
      try {
        if (!소속폴더.has(workspace_uris)) {
          const uris = JSON.parse(workspace_uris);
          if (!Array.isArray(uris)) throw Error('workspace_uris');
          const 경로들 = uris.map(uri => fileURLToPath(uri));
          소속폴더.set(workspace_uris, 경로들.length && 경로들.every(소속) ? 경로들[0] : null);
        }
        const cwd = 소속폴더.get(workspace_uris);
        if (!cwd) continue;
        const 대화폴더 = path.join(brain, id);
        // 이름까지 사라진 옛 대화는 기록이 없는 것이라 담지 않는다. 끊긴 연결이나 빈 폴더는 아래에서 누락으로 남는다.
        try { fs.lstatSync(대화폴더); } catch (e) { if (e.code === 'ENOENT') continue; throw e; }
        const 폴더 = path.join(대화폴더, '.system_generated', 'logs');
        파일 = path.join(폴더, 'transcript_full.jsonl');
        let st;
        try { st = fs.statSync(파일); } catch (e) {
          if (e.code !== 'ENOENT') throw e;
          파일 = path.join(폴더, 'transcript.jsonl');
          st = fs.statSync(파일);
        }
        if (st.isFile() && st.mtimeMs >= 이후 && (!선택 || 선택.포함(파일))) 결과.push(파일정보(파일, id, 'Antigravity', cwd, st));
      } catch (e) {
        // 색인에 있는 해당 프로젝트의 대화에 원문이 없으면 누락을 숨기지 않는다.
        if (e.code === 'ENOENT') 못오름?.push({ 자리: 파일, 까닭: e.code });
        else 못오름추가(못오름, 파일 || path.join(brain, id), e);
      }
    }
  } catch (e) {
    if (e.code === 'ENOENT' && fs.existsSync(path.join(홈, 'brain'))) 못오름?.push({ 자리: 색인, 까닭: e.code });
    else 못오름추가(못오름, 색인, e);
  } finally { db?.close(); }
}

// 별도 Claude 뿌리를 준 호출은 예전처럼 그 뿌리만 읽는다. 시험도 실제 홈을 열지 않는다.
function 세션기록목록(옵션 = {}, 못오름, 이후 = -Infinity, 인자들) {
  const 선택 = 경로선택(인자들);
  const 저장소 = 옵션.저장소 || path.resolve(__dirname, '../..');
  const 뿌리 = 옵션.기록뿌리 || process.env.SYNK_RETRO_PROJECTS;
  const 공용 = 공용작업본(저장소);
  const 소속 = (cwd) => 작업폴더맞음(cwd, 저장소, 공용);
  const 규칙 = 옵션.폴더규칙 || 기본폴더규칙(저장소);
  const 결과 = [];
  클로드목록(뿌리 || path.join(os.homedir(), '.claude', 'projects'), 규칙, 못오름, 결과, 이후, 선택);
  const 코덱스 = 옵션.코덱스홈 || process.env.SYNK_RETRO_CODEX_HOME || (!뿌리 && (process.env.CODEX_HOME || path.join(os.homedir(), '.codex')));
  if (옵션.코덱스홈 !== false && 코덱스) 코덱스목록(코덱스, 소속, 이후, 결과, 못오름, 선택);
  const 제미나이 = 옵션.제미나이홈 || process.env.SYNK_RETRO_GEMINI_HOME || (!뿌리 && path.join(os.homedir(), '.gemini'));
  if (제미나이) {
    for (const 앱 of ['antigravity', 'antigravity-cli']) 제미나이목록(path.join(제미나이, 앱), 소속, 이후, 결과, 못오름, 선택);
  }
  return 결과.sort((a, b) => a.경로.localeCompare(b.경로));
}

// 사람 입력이 붙는 두 자리. 대기열의 origin, prompt, commandMode는 attachment 안에 있다.
function 사용자입력자리(o) {
  if (o.type === 'user') return { 사용자줄: true, 원: o.origin, 본문: o.message?.content };
  const a = o.attachment;
  if (o.type !== 'attachment' || a?.type !== 'queued_command') return null;
  return { 사용자줄: false, 원: a.origin, 본문: a.prompt, 모드: a.commandMode };
}

module.exports = { 기본폴더규칙, 기록목록, 세션기록목록, 폴더맞음, 프로젝트폴더이름, 사용자입력자리 };
