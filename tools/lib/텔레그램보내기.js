#!/usr/bin/env node
'use strict';
/**
 * 텔레그램 Bot API 직접 발송(2026-12-01) — hermes.exe(40~180초 기동 지연) 없이 sendMessage를 바로 호출한다.
 *
 *   node tools/lib/텔레그램보내기.js --파일 <보낼 글.txt> [--대상 telegram:6017495834] [--무음]
 *
 * 설정은 %LOCALAPPDATA%\synk\telegram.env를 먼저 읽고, 없으면 %LOCALAPPDATA%\hermes\.env를 읽는다.
 * TELEGRAM_ALLOWED_USERS에 있는 chat_id만 허용하며(fail-closed), 비밀값은 출력·오류에 싣지 않는다.
 */
const fs = require('node:fs');
const https = require('node:https');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');

const 기본대상 = 'telegram:6017495834';
const 최대길이 = 3900;
const 기본한도ms = 30000;
const 응답한도 = 1024 * 1024;

function 기본설정경로(환경 = process.env) {
  if (환경.SYNK_TELEGRAM_ENV) return [환경.SYNK_TELEGRAM_ENV];
  const 로컬 = 환경.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
  return [
    path.join(로컬, 'synk', 'telegram.env'),
    path.join(로컬, 'hermes', '.env'),
  ];
}

function 줄값풀기(원문) {
  const s = String(원문 || '').trim();
  const q = /^(['"])(.*)\1$/.exec(s);
  return q ? q[2].trim() : s;
}

/**
 * 시험 전용 봇 토큰(SYNK_TELEGRAM_TEST_BOT_TOKEN) → 정규화한 토큰 또는 ''.
 *   시험 자리(NODE_TEST_CONTEXT, 호출 env · 프로세스 환경)이거나 호출자가 격리(별도 state · 장부)라고 밝힌 호출에서만 쓴다 —
 *   운영 기본 상태 비시험 프로세스에서는 이 값이 있어도 언제나 빈 값이다. 프로세스가 물려받은 SYNK_TELEGRAM_BOT_TOKEN은 운영 토큰으로
 *   보호되므로(텔레그램액션.js 시작토큰), 시험 봇은 이 전용 변수나 SYNK_TELEGRAM_BOT_TOKEN을 비운 SYNK_TELEGRAM_ENV로만 넘긴다
 */
function 시험봇토큰(환경 = process.env, { 격리 = false } = {}) {
  // 부모가 격리 판정 뒤 넘긴 표지(SYNK_TELEGRAM_ISOLATED=1)도 격리다(v6 GB1) — 비시험 자식 프로세스가 시험 토큰을 무시하고 운영 토큰으로 보내지 않게
  if (!격리 && !격리표지(환경) && !(환경?.NODE_TEST_CONTEXT || process.env.NODE_TEST_CONTEXT)) return '';
  return 줄값풀기(String(환경?.SYNK_TELEGRAM_TEST_BOT_TOKEN || '').replace(/^\uFEFF/, '').replace(/\r/g, ''));
}
/** 부모가 격리라고 밝힌 표지 — SYNK_TELEGRAM_ISOLATED=1 */
const 격리표지 = (환경) => String(환경?.SYNK_TELEGRAM_ISOLATED || '').trim() === '1';
/** 시험 봇 토큰을 쓸 호출이면 그 토큰을 SYNK_TELEGRAM_BOT_TOKEN 자리에 넣은 환경 사본, 아니면 받은 환경 그대로 */
function 시험토큰환경(환경 = process.env, { 격리 = false } = {}) {
  const t = 시험봇토큰(환경, { 격리 });
  return t ? { ...환경, SYNK_TELEGRAM_BOT_TOKEN: t } : 환경;
}

/** 설정 파일에서 TELEGRAM_BOT_TOKEN과 TELEGRAM_ALLOWED_USERS를 읽는다. 값 원문은 반환하되 밖으로 찍지 않는다.
 *  시험 자리에서 SYNK_TELEGRAM_TEST_BOT_TOKEN을 주면 SYNK_TELEGRAM_BOT_TOKEN보다 먼저 그 시험 봇을 쓴다 */
function 설정읽기(환경 = process.env) {
  환경 = 시험토큰환경(환경 || {});
  if (환경.SYNK_TELEGRAM_BOT_TOKEN) {
    const allowed = String(환경.SYNK_TELEGRAM_ALLOWED_USERS || '')
      .split(/[\s,;]+/)
      .map((x) => x.trim())
      .filter((x) => /^\d+$/.test(x));
    return { token: 환경.SYNK_TELEGRAM_BOT_TOKEN.trim(), allowed: new Set(allowed), path: 'env' };
  }
  for (const 파일 of 기본설정경로(환경)) {
    let 글;
    try { 글 = fs.readFileSync(파일, 'utf8'); } catch { continue; }
    let token = '';
    const allowed = new Set();
    for (const rawLine of 글.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith('#')) continue;
      const m = /^(?:export\s+)?([A-Z0-9_]+)\s*=\s*(.*)$/.exec(line);
      if (!m) continue;
      if (m[1] === 'TELEGRAM_BOT_TOKEN') token = 줄값풀기(m[2]);
      else if (m[1] === 'TELEGRAM_ALLOWED_USERS') {
        for (const id of 줄값풀기(m[2]).split(/[\s,;]+/)) {
          if (/^\d+$/.test(id.trim())) allowed.add(id.trim());
        }
      }
    }
    if (token) return { token, allowed, path: 파일 };
  }
  return { token: '', allowed: new Set(), path: null };
}

/** target(`telegram:<숫자>` 또는 `<숫자>`)이 허용 목록에 있는지 검사한다. */
function 대상확인(target, allowed) {
  const m = /^(?:telegram:)?([1-9]\d*)$/.exec(String(target || '').trim());
  if (!m) return { ok: false, error: '허용되지 않은 텔레그램 대상 형식' };
  const chatId = m[1];
  if (!(allowed instanceof Set) || !allowed.has(chatId)) {
    return { ok: false, error: 'TELEGRAM_ALLOWED_USERS에 없는 대상' };
  }
  return { ok: true, chatId };
}

/** 첨부 지시문(MEDIA: · [[as_document]] · [[audio_as_voice]])을 무력화하고 3900자 안으로 자른다. */
function 본문다듬기(text) {
  let s = String(text ?? '');
  // 중첩 삽입([[as_doc[[as_document]]ument]])까지 제거되도록 반복 치환
  for (let i = 0; i < 4; i++) {
    const next = s.replace(/\[\[(?:as_document|audio_as_voice)\]\]/gi, ' ');
    if (next === s) break;
    s = next;
  }
  s = s.replace(/MEDIA\s*:/gi, 'MEDIA :').trim();
  if (s.length > 최대길이) s = s.slice(0, 최대길이 - 1) + '…';
  return s;
}

// IPv6 경로가 없는 서버에서 주소 자동 선택 중 느린 IPv4 연결을 포기하지 않도록 한다.
async function 기본IPv4전송(url, payload, timeout, { requestImpl = https.request } = {}) {
  const 주소 = new URL(url);
  if (주소.protocol !== 'https:' || 주소.host !== 'api.telegram.org' || 주소.username || 주소.password) {
    throw new Error('허용되지 않은 텔레그램 주소');
  }
  let timer;
  try {
    return await new Promise((resolve, reject) => {
      const req = requestImpl(주소, {
        method: 'POST',
        family: 4,
        headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload) },
      }, (res) => {
        const status = res.statusCode;
        res.on('error', reject);
        if (status >= 300 && status < 400) {
          중단(`리다이렉트 거부(HTTP ${status})`);
          return;
        }
        const chunks = [];
        let size = 0;
        res.on('data', (chunk) => {
          size += Buffer.byteLength(chunk);
          if (size > 응답한도) {
            중단('텔레그램 응답 크기 초과(1 MiB)');
            return;
          }
          chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
        });
        res.on('end', () => resolve({
          ok: status >= 200 && status < 300,
          status,
          json: () => JSON.parse(Buffer.concat(chunks).toString('utf8')),
        }));
      });
      function 중단(message) {
        reject(new Error(message));
        req.destroy();
      }
      req.on('error', reject);
      // 연결부터 응답 본문을 다 읽을 때까지 총 시간을 제한한다.
      timer = setTimeout(() => 중단(`전송 시간 초과(${timeout}ms)`), timeout);
      req.end(payload);
    });
  } finally {
    clearTimeout(timer);
  }
}

function 오류가리기(message) {
  // 긴 숫자열에서도 맨 앞자리에서만 토큰 검사를 시작하고, 가린 뒤에 자른다.
  return String(message).replace(/(?<!\d)\d{6,}:[A-Za-z0-9_-]{20,}/g, '[숨김]').slice(0, 200);
}

/** 비동기 직접 발송. 네트워크 호출 전 실패만 delivery: 'not-started'를 돌려준다. */
async function 보내기(target, text, { silent = false, timeout = 기본한도ms, fetchImpl = null, env = process.env } = {}) {
  const cfg = 설정읽기(env);
  if (!cfg.token || !/^\d+:[A-Za-z0-9_-]{20,}$/.test(cfg.token)) {
    return { ok: false, error: 'TELEGRAM_BOT_TOKEN이 없거나 형식이 올바르지 않다', delivery: 'not-started' };
  }
  const dest = 대상확인(target, cfg.allowed);
  if (!dest.ok) {
    return { ok: false, error: dest.error, delivery: 'not-started' };
  }
  const bodyText = 본문다듬기(text);
  if (!bodyText) {
    return { ok: false, error: '보낼 본문이 비어 있다', delivery: 'not-started' };
  }
  const payload = JSON.stringify({
    chat_id: dest.chatId,
    text: bodyText,
    disable_notification: Boolean(silent),
    disable_web_page_preview: true,
  });
  const url = `https://api.telegram.org/bot${cfg.token}/sendMessage`;
  let res;
  try {
    if (fetchImpl === null) {
      res = await 기본IPv4전송(url, payload, timeout);
    } else {
      res = await fetchImpl(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: payload,
        redirect: 'error',
        signal: AbortSignal.timeout(timeout),
      });
    }
  } catch (err) {
    const msg = err?.name === 'TimeoutError' ? `전송 시간 초과(${timeout}ms)` : (err?.message || err || '전송 실패');
    return { ok: false, error: 오류가리기(msg) };
  }
  let data = null;
  try { data = await res.json(); } catch { /* 응답 파싱 실패 시 전송 여부 미확인 */ }
  const msgId = data?.result?.message_id;
  if (res.ok && data?.ok === true && (typeof msgId === 'number' || typeof msgId === 'string')) {
    return { ok: true, message_id: String(msgId), note: '' };
  }
  const desc = data?.description || `HTTP ${res.status}`;
  return { ok: false, error: 오류가리기(desc) };
}

/** 보내기동기 자식에게 넘길 환경 — 부모 판정(설정읽기)이 시험 토큰을 골랐으면 그 토큰을 SYNK_TELEGRAM_BOT_TOKEN에 싣고 시험 자리를 전파한다 */
function 자식발송환경(env = process.env) {
  const e = env || {};
  const 시험 = 시험봇토큰(e);
  if (!시험) return e;
  const 자식 = { ...e, SYNK_TELEGRAM_BOT_TOKEN: 시험 };
  if (!자식.NODE_TEST_CONTEXT && !격리표지(e) && process.env.NODE_TEST_CONTEXT) 자식.NODE_TEST_CONTEXT = process.env.NODE_TEST_CONTEXT;
  return 자식;
}

/**
 * CLI 직접 실행의 격리 판정(v6 GB1) — 격리 환경이면 시험 전용 봇(SYNK_TELEGRAM_TEST_BOT_TOKEN)으로만 보낸다 → { 격리, env } 또는 { 격리, error }.
 *   격리 = SYNK_TELEGRAM_ISOLATED=1, 또는 SYNK_TELEGRAM_ACTIONS_STATE · SYNK_PREVIEW_APPROVAL_STATE가 운영 기본이 아닌 별도 state(판정 실패도 격리로 본다).
 *   자식 프로세스는 프로세스 환경이 물려준 SYNK_TELEGRAM_BOT_TOKEN · SYNK_TELEGRAM_ENV가 시험 봇인지 운영 봇인지 가를 수 없으므로
 *   격리에서는 그 둘을 믿지 않는다(fail-closed) — 시험 전용 토큰이 없거나 운영 설정 파일 토큰과 같으면 보내지 않는다
 */
const 시작액션기본상태 = path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'), 'synk', 'telegram-actions', 'state.json');
const 시작시안기본상태 = path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'), 'synk', 'preview-approval', 'state.json');

function 실경로풀기(p) {
  const abs = path.resolve(String(p));
  try { return fs.realpathSync.native ? fs.realpathSync.native(abs) : fs.realpathSync(abs); } catch { /* 아직 없는 파일 */ }
  const dir = path.dirname(abs);
  try { return path.join(fs.realpathSync.native ? fs.realpathSync.native(dir) : fs.realpathSync(dir), path.basename(abs)); } catch { return abs; }
}
function 같은경로인가(a, b) {
  const ra = 실경로풀기(a), rb = 실경로풀기(b);
  return process.platform === 'win32' ? ra.toLowerCase() === rb.toLowerCase() : ra === rb;
}

function CLI격리판정(env = process.env) {
  const e = env || {};
  const 로컬 = e.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
  let 격리 = 격리표지(e);
  if (!격리 && String(e.SYNK_TELEGRAM_ACTIONS_STATE || '').trim()) {
    const 기본들 = [path.join(로컬, 'synk', 'telegram-actions', 'state.json'), 시작액션기본상태];
    try { 격리 = !기본들.some((p) => 같은경로인가(e.SYNK_TELEGRAM_ACTIONS_STATE, p)); } catch { 격리 = true; }
  }
  if (!격리 && String(e.SYNK_PREVIEW_APPROVAL_STATE || '').trim()) {
    const 기본들 = [path.join(로컬, 'synk', 'preview-approval', 'state.json'), 시작시안기본상태];
    try { 격리 = !기본들.some((p) => 같은경로인가(e.SYNK_PREVIEW_APPROVAL_STATE, p)); } catch { 격리 = true; }
  }
  if (!격리) return { 격리: false, env: e };
  const 시험 = 시험봇토큰(e, { 격리: true });
  if (!시험) return { 격리: true, error: '격리 규칙: 격리 환경에서는 SYNK_TELEGRAM_TEST_BOT_TOKEN(시험 전용 봇)으로만 보낸다 — 운영 봇으로 보내지 않는다' };
  const { SYNK_TELEGRAM_BOT_TOKEN: _토큰, SYNK_TELEGRAM_ENV: _설정, SYNK_TELEGRAM_TEST_BOT_TOKEN: _시험, ...기본env } = e;
  const 운영 = 설정읽기(기본env).token;
  if (운영 && 운영 === 시험) return { 격리: true, error: '격리 규칙: 시험 전용 봇 토큰이 운영 봇 토큰과 같다 — 보내지 않는다' };
  return { 격리: true, env: { ...e, SYNK_TELEGRAM_BOT_TOKEN: 시험, SYNK_TELEGRAM_ISOLATED: '1' } };
}

/** 기존 동기 호출자(헤르메스보내기.js · 크레딧실행.js · 텔레그램승인.js)용 동기 발송 래퍼. */
function 보내기동기(target, text, { silent = false, timeout = 기본한도ms, env = process.env, spawn = spawnSync } = {}) {
  const cfg = 설정읽기(env);
  if (!cfg.token || !/^\d+:[A-Za-z0-9_-]{20,}$/.test(cfg.token)) {
    return { ok: false, error: 'TELEGRAM_BOT_TOKEN이 없거나 형식이 올바르지 않다', delivery: 'not-started' };
  }
  const dest = 대상확인(target, cfg.allowed);
  if (!dest.ok) {
    return { ok: false, error: dest.error, delivery: 'not-started' };
  }
  const bodyText = 본문다듬기(text);
  if (!bodyText) {
    return { ok: false, error: '보낼 본문이 비어 있다', delivery: 'not-started' };
  }
  const file = path.join(os.tmpdir(), `synk-tg-direct-${process.pid}-${Date.now()}-${crypto.randomBytes(3).toString('hex')}.txt`);
  try { fs.writeFileSync(file, bodyText, 'utf8'); }
  catch (err) {
    return { ok: false, error: String(err?.message || err).slice(0, 200), delivery: 'not-started' };
  }
  try {
    const args = [__filename, '--파일', file, '--대상', String(target), '--시간제한', String(timeout)];
    if (silent) args.push('--무음');
    // 부모가 시험 토큰으로 판정했으면 자식도 같은 토큰으로 보낸다(v6 GB3) — 치환한 SYNK_TELEGRAM_BOT_TOKEN을 싣고,
    // 부모 프로세스의 시험 자리(NODE_TEST_CONTEXT)도 넘겨 자식의 판정이 부모와 갈리지 않게 한다
    const 자식env = 자식발송환경(env);
    const r = spawn(process.execPath, args, { encoding: 'utf8', windowsHide: true, timeout: timeout + 5000, env: 자식env });
    const out = String(r.stdout || '').trim();
    let parsed = null;
    for (const line of [out, ...out.split(/\r?\n/).reverse()]) {
      try { parsed = JSON.parse(line); break; } catch { /* 다음 줄 */ }
    }
    if (parsed && typeof parsed.ok === 'boolean') return parsed;
    const notStarted = !r.pid && ['ENOENT', 'EACCES'].includes(r.error?.code) && !out && !String(r.stderr || '').trim();
    const errText = String(r.error?.message || r.stderr || out || `종료 ${r.status}`).replace(/\d{6,}:[A-Za-z0-9_-]{20,}/g, '[숨김]').trim().slice(0, 200);
    return { ok: false, error: errText, ...(notStarted ? { delivery: 'not-started' } : {}) };
  } finally {
    try { fs.rmSync(file, { force: true }); } catch { /* ignore */ }
  }
}

module.exports = { 기본대상, 최대길이, 기본한도ms, 시험봇토큰, 시험토큰환경, 격리표지, 자식발송환경, CLI격리판정, 설정읽기, 대상확인, 본문다듬기, 보내기, 보내기동기 };

if (require.main === module) {
  const argv = process.argv.slice(2);
  const idx = (flag) => { const i = argv.indexOf(flag); return i >= 0 ? argv[i + 1] : ''; };
  const 파일 = idx('--파일');
  const 대상 = idx('--대상') || 기본대상;
  const 무음 = argv.includes('--무음');
  const 제한 = Number(idx('--시간제한')) || 기본한도ms;
  if (!파일 || !fs.existsSync(파일)) {
    console.error('쓰는 법: node tools/lib/텔레그램보내기.js --파일 <보낼 글.txt> [--대상 telegram:6017495834] [--무음]');
    process.exit(2);
  }
  // 격리 환경(SYNK_TELEGRAM_ISOLATED=1 · 별도 state)에서는 시험 전용 봇으로만 보낸다(v6 GB1)
  const 판 = CLI격리판정(process.env);
  if (판.error) {
    console.log(JSON.stringify({ ok: false, error: 판.error, delivery: 'not-started', 코드: 2 }));
    process.exit(2);
  }
  보내기(대상, fs.readFileSync(파일, 'utf8'), { silent: 무음, timeout: 제한, env: 판.env })
    .then((r) => {
      console.log(JSON.stringify(r));
      process.exit(r.ok ? 0 : 1);
    })
    .catch((e) => {
      console.log(JSON.stringify({ ok: false, error: String(e?.message || e).replace(/\d{6,}:[A-Za-z0-9_-]{20,}/g, '[숨김]').slice(0, 200) }));
      process.exit(1);
    });
}
