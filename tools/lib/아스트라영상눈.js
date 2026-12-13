'use strict';

// Pro 구독 전용. 답 본문과 실제 도구 호출 증거(JSONL)는 서로 다른 통로로 받는다.
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');
const { createInterface } = require('node:readline');
const { candidatePaths, commandFor, codexWindows } = require('../../desktop/src/ai-subscriptions.cjs');
const 계정도구 = require('../codex계정.js');
const { GPT검수, 추론수준순, codex모델인자 } = require('./GPT검수모델.js');

function 스키마정규화(schema) {
  const copy = structuredClone(schema);
  function visit(node) {
    if (!node || typeof node !== 'object') return;
    if (node.type === 'object' && node.properties && !Object.hasOwn(node, 'additionalProperties')) {
      node.additionalProperties = false;
    }
    for (const child of Object.values(node)) visit(child);
  }
  visit(copy);
  return copy;
}

async function Pro계정순서({ 장부읽기 = 계정도구.장부읽기, 묻기 = 계정도구.묻기, 시간 = 15000 } = {}) {
  if (process.env.NODE_TEST_CONTEXT && 묻기 === 계정도구.묻기) throw new Error('시험에서는 계정 조회를 주입해야 한다');
  const 장부 = 장부읽기();
  if (장부.손상) return [];
  const 후보 = 장부.계정.filter(a => a.굽기우선 !== true && !a.로그인필요 && !(a.막힘까지 > Date.now()));
  const 열린 = await Promise.all(후보.map(async ({ 이름 }) => {
    try {
      const [정보, 한도] = await 묻기(이름, [
        { method: 'account/read', params: {} }, { method: 'account/rateLimits/read', params: {} },
      ], 시간);
      const account = 정보?.account;
      if (!account?.email || !/^pro(?:lite|[-_]lite)?$/i.test(account.planType) || !계정도구.한도판정(한도)) return null;
      const { weekly } = codexWindows(한도.rateLimits || Object.values(한도.rateLimitsByLimitId)[0]);
      return { 이름, 사용률: weekly?.usedPercent ?? 100 };
    } catch { return null; } // 조회 불가 계정은 쓰지 않는다.
  }));
  return 열린.filter(Boolean).sort((a, b) => a.사용률 - b.사용률);
}

// 영상·음성 본문은 보관하지 않는다. metadata가 돌려준 참조가 있으면 실제 시청 대상을 역으로 확인한다.
function 이벤트읽기(line) {
  let e;
  try { e = typeof line === 'string' ? JSON.parse(line) : line; } catch { return null; }
  const c = e?.item;
  if (e?.type !== 'item.completed' || c?.type !== 'mcp_tool_call' || c.server !== 'codex_apps'
      || c.status !== 'completed' || c.error != null || c.result?.isError || c.result?.is_error) return null;
  const { tool, arguments: args = {} } = c;
  if (tool === 'video_understanding.get_metadata' && typeof args?.path === 'string') {
    const result = c.result || {};
    let ref = result.source_ref || result.structured_content?.source_ref || result.structuredContent?.source_ref;
    let audio = result.has_audio ?? result.structured_content?.has_audio ?? result.structuredContent?.has_audio;
    for (const part of Array.isArray(result.content) ? result.content : []) {
      if (ref && audio != null) break;
      if (typeof part?.text !== 'string') continue;
      try {
        const parsed = JSON.parse(part.text);
        ref ||= parsed?.source_ref;
        audio ??= parsed?.has_audio;
      } catch { /* 일반 텍스트 */ }
    }
    return { id: c.id, tool, path: args.path, source_ref: ref, has_audio: typeof audio === 'boolean' ? audio : undefined };
  }
  if (tool === 'video_understanding.video_view' && args) {
    return { id: c.id, tool, source_ref: args.source_ref, modalities: args.modalities };
  }
  return null;
}

function 시청증거모으기(rows) {
  const ids = new Set();
  const calls = [];
  for (const c of rows) {
    if (!c || (c.id && ids.has(c.id))) continue;
    if (c.id) ids.add(c.id);
    calls.push(c);
  }
  const metadataPaths = [...new Set(calls.filter(c => c.path).map(c => c.path))];
  const viewCount = calls.filter(c => c.tool === 'video_understanding.video_view').length;
  return { metadataPaths, viewCount, calls };
}

function 시청증거읽기(jsonl) {
  const rows = Array.isArray(jsonl) ? jsonl : String(jsonl || '').split(/\r?\n/);
  return 시청증거모으기(rows.map(이벤트읽기));
}

function 시청확인(증거, 방, 이름들, 최소, 오디오필수) {
  const 경로 = p => process.platform === 'win32' ? path.resolve(방, p).toLowerCase() : path.resolve(방, p);
  const 대상 = 이름들.map(경로);
  const 본파일 = new Set(증거.metadataPaths.map(경로));
  if (!대상.every(p => 본파일.has(p)) || 증거.viewCount < 최소) return false;
  const views = 증거.calls.filter(c => c.tool === 'video_understanding.video_view');
  const 포함 = (c, m) => c.modalities === undefined || (Array.isArray(c.modalities) && c.modalities.includes(m));
  const 파일별 = 대상.map(file => 증거.calls.filter(c => c.path && 경로(c.path) === file));
  function 모두시청(목록, 종류, 횟수) {
    const 본것 = views.filter(c => 포함(c, 종류));
    if (본것.length < 횟수) return false;
    const refs = new Set(본것.map(c => c.source_ref).filter(Boolean));
    if (목록.length > 1 && refs.size < 목록.length) return false;
    return 목록.every(metadata => !metadata.some(c => c.source_ref) || metadata.some(c => refs.has(c.source_ref)));
  }
  if (!모두시청(파일별, 'frames', 최소)) return false;
  if (!오디오필수) return true;
  const 오디오대상 = 파일별.filter(metadata => !metadata.some(c => c.has_audio === false));
  return !오디오대상.length || 모두시청(오디오대상, 'audio', 오디오대상.length);
}

// 한 줄에 프레임 데이터가 들어올 수 있어 stdout 전체를 쌓지 않는다.
function runCodex({ args, cwd, input, env, timeoutMs, script }) {
  const platform = process.platform;
  const file = script || env.CODEX_BIN || candidatePaths('codex', { platform, env, home: os.homedir() }).find(p => fs.existsSync(p));
  if (!file) throw new Error('Codex CLI를 찾지 못했다');
  const { command, argv, verbatim } = /\.[cm]?js$/i.test(file)
    ? { command: process.execPath, argv: [path.resolve(file), ...args], verbatim: false }
    : commandFor(file, args, { platform, env });
  return new Promise((resolve, reject) => {
    const child = spawn(command, argv, { cwd, env, windowsHide: true, windowsVerbatimArguments: verbatim });
    const calls = [];
    let stderr = '', timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      if (platform === 'win32' && child.pid) {
        spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' })
          .on('error', () => child.kill());
      } else child.kill('SIGKILL');
    }, timeoutMs);
    const log = s => { stderr = (stderr + s).slice(-16384); };
    createInterface({ input: child.stdout, crlfDelay: Infinity }).on('line', line => {
      let e;
      try { e = JSON.parse(line); } catch { return; }
      if (e?.type === 'error' || e?.type === 'turn.failed') log(line);
      const call = 이벤트읽기(e);
      if (call) calls.push(call);
    });
    child.stderr.setEncoding('utf8').on('data', log);
    child.on('error', err => { clearTimeout(timer); reject(err); });
    child.on('close', code => {
      clearTimeout(timer);
      resolve({ code: timedOut ? 2 : code ?? 1, stderr: timedOut ? '시간 넘김' : stderr, calls });
    });
    child.stdin.on('error', () => {}); // 자식이 먼저 종료한 경우
    child.stdin.end(input);
  });
}

function 해시(file) {
  const hash = crypto.createHash('sha256');
  const buf = Buffer.allocUnsafe(1024 * 1024);
  const fd = fs.openSync(file, 'r');
  try {
    let n;
    while ((n = fs.readSync(fd, buf)) > 0) hash.update(buf.subarray(0, n));
    return hash.digest('hex');
  } finally { fs.closeSync(fd); }
}

function 입력파일(p) {
  const file = fs.realpathSync.native(p);
  const st = fs.statSync(file);
  if (!st.isFile() || !st.size) throw new Error('입력 파일이 비었거나 올바른 파일이 아니다');
  return file;
}

function 영상준비(영상들, 방) {
  const 사용 = new Set();
  return 영상들.map((item, i) => {
    const { 경로, 이름 = `video_${String(i + 1).padStart(2, '0')}.mp4`, sha256 } = typeof item === 'string' ? { 경로: item } : item;
    if (typeof 이름 !== 'string' || !/^[\p{L}\p{N}_-][\p{L}\p{N}_. -]*\.mp4$/iu.test(이름)
        || /^(con|prn|aux|nul|com\d|lpt\d)\./i.test(이름) || 사용.has(이름.toLowerCase())) {
      throw new Error('영상 이름은 겹치지 않는 안전한 MP4 파일명이어야 한다');
    }
    사용.add(이름.toLowerCase());
    const 원본 = 입력파일(경로);
    const 기대 = sha256 == null ? 해시(원본) : String(sha256).toLowerCase();
    const 사본 = path.join(방, 이름);
    fs.copyFileSync(원본, 사본, fs.constants.COPYFILE_EXCL);
    if (해시(사본) !== 기대) throw new Error(`${이름} 복사본의 SHA-256이 다르다`);
    return { 이름, 원본: path.resolve(경로), 사본, sha256: 기대 };
  });
}

function 모의허용인가(env = process.env) {
  return Boolean(env.NODE_TEST_CONTEXT) || env.SYNK_ASTRA_VIDEO_FAKE_ALLOW === '1';
}

function 모의경로(실행기) {
  if (typeof 실행기 === 'function') return undefined;
  const fake = process.env.SYNK_ASTRA_VIDEO_FAKE;
  if (fake && !모의허용인가()) {
    throw new Error('SYNK_ASTRA_VIDEO_FAKE는 시험 전용이다(SYNK_ASTRA_VIDEO_FAKE_ALLOW=1 또는 node --test 필요)');
  }
  return fake;
}

// 실행기({ args, cwd, input, env, 답파일, timeoutMs, 계정 }) → { code, stdout(JSONL) 또는 events, stderr, 답? }.
// SYNK_ASTRA_VIDEO_FAKE는 같은 결과를 담은 JSON 또는 Codex 인자와 stdin을 받는 Node 스크립트다.
async function 아스트라영상묻기({
  영상들, 그림들 = [], 글, 스키마 = null, 검수설정 = GPT검수, 시간 = 15 * 60 * 1000, 오디오필수 = false,
  최소시청수 = 영상들?.length, 실행기, 계정조회,
} = {}) {
  const fake = 모의경로(실행기);
  if (process.env.NODE_TEST_CONTEXT && typeof 실행기 !== 'function' && !fake) {
    throw new Error('시험(node --test)에서는 실제 Codex를 부르지 않는다. 실행기 또는 SYNK_ASTRA_VIDEO_FAKE가 필요하다');
  }
  if (fake && !실행기 && (!/\.(?:json|[cm]?js)$/i.test(fake) || !fs.statSync(fake).isFile())) {
    throw new Error('SYNK_ASTRA_VIDEO_FAKE에는 모의 JSON 또는 Node 스크립트 경로가 필요하다');
  }
  const 시작 = Date.now();
  const 초 = () => Math.round((Date.now() - 시작) / 1000);
  const 막힘 = (꼴, 첫줄, 코드 = 2, extra = {}) => ({ 결과: '막힘', 답: '', 꼴, 첫줄, 코드, 초: 초(), ...extra });
  const 설정 = { ...검수설정 };
  if (설정.모델 !== GPT검수.모델 || !추론수준순.includes(설정.추론)) return 막힘('부르기 실패', `정본 아스트라 모델 ${GPT검수.모델}과 유효한 추론 수준이 필요하다`);
  if (!Array.isArray(영상들) || !영상들.length || typeof 글 !== 'string' || !글.trim()
      || !Number.isInteger(최소시청수) || 최소시청수 < 1 || !Number.isFinite(시간) || 시간 <= 0) throw new Error('영상과 질문, 양수인 최소시청수와 시간이 필요하다');
  const 방 = fs.mkdtempSync(path.join(fs.realpathSync.native(os.tmpdir()), 'synk-astra-video-'));
  try {
    const 자료 = 영상준비(영상들, 방);
    const 영상 = 자료.map(({ 이름, sha256 }) => ({ 이름, sha256 }));
    const 이름들 = 영상.map(x => x.이름);
    // 그림도 방 안에 복사해 회차 폴더나 원본 제목이 -i 인자에 새지 않게 한다.
    const 그림 = 그림들.map(p => {
      const src = 입력파일(p), dst = path.join(방, path.basename(p));
      if (!/\.(?:jpe?g|png|webp|gif)$/i.test(dst)) throw new Error('정지 그림 파일이 아니다');
      fs.copyFileSync(src, dst, fs.constants.COPYFILE_EXCL);
      return dst;
    });
    const input = [
      `Use ONLY the built-in video_understanding tools (get_metadata and video_view with frames and audio) to directly watch and listen to every MP4 video file in the current directory (${이름들.join(', ')}). Do NOT guess from filenames, do NOT skip any video, and do NOT attempt shell commands.`,
      '각 영상마다 get_metadata로 해당 파일을 열고 그 참조로 video_view를 호출해 화면과 소리를 직접 확인하라. 정지 그림만으로 판정하지 마라.',
      ...(그림.length ? [`첨부 그림 순서: ${그림.map(p => path.basename(p)).join(', ')}`] : []), '', 글,
    ].join('\n');
    const args = ['exec', '--skip-git-repo-check', '--ephemeral', '-C', 방, '-s', 'read-only', '--disable', 'shell_tool',
      ...codex모델인자(설정), '-c', 'approval_policy="never"', ...그림.flatMap(p => ['-i', p])];
    if (스키마) {
      const file = path.join(방, 'schema.json');
      fs.writeFileSync(file, JSON.stringify(스키마정규화(스키마)));
      args.push('--output-schema', file);
    }
    const 답파일 = path.join(방, 'answer.txt');
    args.push('--json', '-o', 답파일, '-');
    const 모의 = 실행기 || fake;
    const 남은시간 = () => 시간 - (Date.now() - 시작);
    if (남은시간() <= 0) return 막힘('부르기 실패', '시간 넘김');
    const 계정들 = 모의 && !계정조회 ? [{ 이름: 'test' }]
      : await Pro계정순서({ 시간: Math.min(15000, 남은시간()), ...(모의 ? 계정조회 : {}) });
    for (const { 이름: 계정 } of 계정들) {
      if (남은시간() <= 0) return 막힘('부르기 실패', '시간 넘김');
      const root = process.env.CODEX_BAKE_DIR || path.join(os.homedir(), '.codex-bake');
      let home = 방;
      if (!모의) {
        try { home = fs.realpathSync.native(path.join(root, 계정)); } catch { continue; }
        if (home === 계정도구.실제자리(path.join(os.homedir(), '.codex'))) continue;
      }
      const env = 계정도구.구독키지우기({ ...process.env });
      for (const k of Object.keys(env)) if (k.toUpperCase() === 'CODEX_HOME') delete env[k];
      env.CODEX_HOME = home;
      fs.rmSync(답파일, { force: true });
      const ctx = { args, cwd: 방, input, env, 답파일, timeoutMs: 남은시간(), 계정 };
      let r;
      try {
        if (실행기) r = await 실행기(ctx);
        else if (fake && /\.json$/i.test(fake)) r = JSON.parse(fs.readFileSync(fake, 'utf8'));
        else r = await runCodex({ ...ctx, script: fake });
      } catch (e) { r = { code: 1, stderr: e.message }; }
      try {
        if (자료.some(x => 해시(x.원본) !== x.sha256 || 해시(x.사본) !== x.sha256)) return 막힘('영상 변경', '시청 도중 영상이 바뀌었다');
      } catch { return 막힘('영상 변경', '시청 도중 영상을 다시 읽을 수 없게 됐다'); }
      const 코드 = r.code ?? r.status ?? r.코드 ?? 0;
      const 답 = String(r.답 ?? r.answer ?? (fs.existsSync(답파일) ? fs.readFileSync(답파일, 'utf8') : '')).trim();
      if (코드 !== 0 || !답) {
        const log = [r.stderr, r.첫줄, r.stdout].filter(Boolean).join('\n');
        if (계정도구.한도문구.test(log) || 계정도구.로그인문구.test(log) || /usage limit/i.test(log)) continue;
        const 첫줄 = log.split(/\r?\n/)[0].slice(0, 200).replace(/\S+@\S+/g, 계정도구.메일가림);
        return 막힘(코드 ? '부르기 실패' : '답 없음', 첫줄 || '아스트라 답이 없다');
      }
      const 시청증거 = 실행기 || /\.json$/i.test(fake || '')
        ? 시청증거읽기(r.events ?? r.stdout ?? r.jsonl) : 시청증거모으기(r.calls);
      const extra = { 계정, 영상들: 영상, 시청증거 };
      if (!시청확인(시청증거, 방, 이름들, Math.max(영상.length, 최소시청수), 오디오필수)) {
        return 막힘('미시청', '모든 영상의 get_metadata와 video_view 시청 증거를 확인할 수 없다', 2, extra);
      }
      return { 결과: '받음', 답, 초: 초(), 코드: 0, ...extra };
    }
    return 막힘('계정 없음', '지금 사용할 수 있는 Pro 구독 계정이 없다', 3);
  } finally {
    try { fs.rmSync(방, { recursive: true, force: true, maxRetries: 5, retryDelay: 30 }); } catch { /* Windows 잠금 */ }
  }
}

module.exports = { 아스트라영상묻기, Pro계정순서, 스키마정규화, 시청증거읽기, 모의허용인가, 모의경로 };
