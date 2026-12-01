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
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');

const 기본대상 = 'telegram:6017495834';
const 최대길이 = 3900;
const 기본한도ms = 30000;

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

/** 설정 파일에서 TELEGRAM_BOT_TOKEN과 TELEGRAM_ALLOWED_USERS를 읽는다. 값 원문은 반환하되 밖으로 찍지 않는다. */
function 설정읽기(환경 = process.env) {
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

/** 비동기 직접 발송. 네트워크 호출 전 실패만 delivery: 'not-started'를 돌려준다. */
async function 보내기(target, text, { silent = false, timeout = 기본한도ms, fetchImpl = fetch, env = process.env } = {}) {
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
  let res;
  try {
    res = await fetchImpl(`https://api.telegram.org/bot${cfg.token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: payload,
      redirect: 'error',
      signal: AbortSignal.timeout(timeout),
    });
  } catch (err) {
    const msg = String(err?.name === 'TimeoutError' ? `전송 시간 초과(${timeout}ms)` : (err?.message || err || '전송 실패'));
    // 오류 메시지에 토큰이 섞이지 않도록 가린다
    return { ok: false, error: msg.replace(/\d{6,}:[A-Za-z0-9_-]{20,}/g, '[숨김]').slice(0, 200) };
  }
  let data = null;
  try { data = await res.json(); } catch { /* 응답 파싱 실패 시 전송 여부 미확인 */ }
  const msgId = data?.result?.message_id;
  if (res.ok && data?.ok === true && (typeof msgId === 'number' || typeof msgId === 'string')) {
    return { ok: true, message_id: String(msgId), note: '' };
  }
  const desc = data?.description || `HTTP ${res.status}`;
  return { ok: false, error: String(desc).replace(/\d{6,}:[A-Za-z0-9_-]{20,}/g, '[숨김]').slice(0, 200) };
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
    const r = spawn(process.execPath, args, { encoding: 'utf8', windowsHide: true, timeout: timeout + 5000, env });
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

module.exports = { 기본대상, 최대길이, 기본한도ms, 설정읽기, 대상확인, 본문다듬기, 보내기, 보내기동기 };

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
  보내기(대상, fs.readFileSync(파일, 'utf8'), { silent: 무음, timeout: 제한 })
    .then((r) => {
      console.log(JSON.stringify(r));
      process.exit(r.ok ? 0 : 1);
    })
    .catch((e) => {
      console.log(JSON.stringify({ ok: false, error: String(e?.message || e).replace(/\d{6,}:[A-Za-z0-9_-]{20,}/g, '[숨김]').slice(0, 200) }));
      process.exit(1);
    });
}
