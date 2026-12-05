'use strict';
/**
 * 텔레그램 시안 승인용 Bot API 호출(2026-12-05, 설계 docs/설계_텔레그램_시안승인_20261205.md v4).
 *
 * 인증 · 허용 대상 검증 · 본문 다듬기는 tools/lib/텔레그램보내기.js의 설정읽기 · 대상확인 · 본문다듬기를 그대로 쓴다.
 *   시안보내기(target, { text, filePath, relPath, replyMarkup, silent, timeout, uploadTimeout, fetchImpl, env })
 *     이미지 sendPhoto(≤10MB) · 영상 sendVideo · 소리 sendAudio · 음성 sendVoice(400이면 sendDocument 1회) · wav sendDocument(≤50MB).
 *     파일 없음 · 미지원 확장자 · 크기 초과 · HTTP 400 거절은 sendMessage(상대경로와 사유 한 줄) + 같은 버튼으로 폴백한다.
 *     업로드 중 시간 초과 · 끊김 · HTTP 5xx는 서버 도달 여부를 모르므로 폴백하지 않고 { ok: false, delivery: 'uncertain' }을 돌려준다(중복 발송 방지).
 *   업데이트받기({ offset, limit, timeout, requestTimeout, fetchImpl, env })   HTTP 409 → code CONFLICT_OTHER_POLLER_OR_WEBHOOK
 *   콜백응답 · 버튼지우기 · 답장보내기 — best-effort(던지지 않는다)
 * JSON API는 기본 15초, 미디어 업로드는 기본 120초 AbortSignal.timeout. redirect: 'error'. 오류 글에서 봇 토큰을 가린다.
 * 시험: node --test tests/시안승인.test.js
 */
const fs = require('node:fs');
const path = require('node:path');
const { 설정읽기, 대상확인, 본문다듬기, 기본대상 } = require('./텔레그램보내기.js');

const JSON한도ms = 15_000;
const 업로드한도ms = 120_000;
const MB = 1024 * 1024;
const 설명최대 = 1024;   // 미디어 caption 한도
const 글최대 = 3900;     // 텔레그램보내기.본문다듬기와 같은 글 한도
const 종류표 = {
  '.png': { method: 'sendPhoto', field: 'photo', max: 10 * MB },
  '.jpg': { method: 'sendPhoto', field: 'photo', max: 10 * MB },
  '.jpeg': { method: 'sendPhoto', field: 'photo', max: 10 * MB },
  '.webp': { method: 'sendPhoto', field: 'photo', max: 10 * MB },
  '.mp4': { method: 'sendVideo', field: 'video', max: 50 * MB },
  '.mov': { method: 'sendVideo', field: 'video', max: 50 * MB },
  '.mp3': { method: 'sendAudio', field: 'audio', max: 50 * MB },
  '.m4a': { method: 'sendAudio', field: 'audio', max: 50 * MB },
  '.ogg': { method: 'sendVoice', field: 'voice', max: 50 * MB },
  '.wav': { method: 'sendDocument', field: 'document', max: 50 * MB },
};

const 가림 = (s) => String(s ?? '').replace(/bot\d{6,}:[A-Za-z0-9_-]{20,}/g, 'bot[숨김]').replace(/\d{6,}:[A-Za-z0-9_-]{20,}/g, '[숨김]').slice(0, 300);

function 준비(target, env) {
  const cfg = 설정읽기(env);
  if (!cfg.token || !/^\d+:[A-Za-z0-9_-]{20,}$/.test(cfg.token)) return { ok: false, error: 'TELEGRAM_BOT_TOKEN이 없거나 형식이 올바르지 않다', delivery: 'not-started' };
  if (target === undefined) return { ok: true, cfg };
  const dest = 대상확인(target, cfg.allowed);
  if (!dest.ok) return { ok: false, error: dest.error, delivery: 'not-started' };
  return { ok: true, cfg, chatId: dest.chatId };
}

/** 끊김 · 시간 초과 · HTTP 5xx(502 · 504 포함)는 서버가 메시지를 이미 만들었을 수 있다 — 다시 보내지 않게 uncertain(GB6 · CB2). 4xx만 확실한 실패 */
const 불확실인가 = (r) => Boolean(r.network || (r.status >= 500 && r.status <= 599));

const 시간초과인가 = (e) => e?.name === 'TimeoutError' || e?.name === 'AbortError';

/** 응답 본문을 읽는다. HTTP 2xx 뒤 본문 읽기가 끊기면(시간 초과 · Abort) 텔레그램이 이미 만들었을 수 있어 network(uncertain)로 돌린다(GA2) */
async function 응답풀기(res, method) {
  let data = null;
  try { data = await res.json(); } catch (e) {
    if (res.ok) return { ok: false, status: res.status, network: true, uncertain: true, error: 가림(`${method} 응답을 읽지 못했다(${시간초과인가(e) ? '시간 초과' : e?.message || e}) — 보냈는지 모른다`) };
  }
  if (res.ok && data?.ok === true) return { ok: true, status: res.status, result: data.result };
  return { ok: false, status: res.status, error: 가림(data?.description || `HTTP ${res.status}`) };
}

/** JSON 요청 한 번 → { ok, status, result, error, description } (던지지 않는다) */
async function 부르기(cfg, method, body, { timeout = JSON한도ms, fetchImpl = fetch } = {}) {
  let res;
  try {
    res = await fetchImpl(`https://api.telegram.org/bot${cfg.token}/${method}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      redirect: 'error',
      signal: AbortSignal.timeout(Math.max(1, timeout)),
    });
  } catch (e) {
    return { ok: false, status: 0, network: true, error: 가림(시간초과인가(e) ? `${method} 시간 초과(${timeout}ms)` : (e?.message || e)) };
  }
  return 응답풀기(res, method);
}

/** 미디어 업로드 한 번(multipart) → 부르기와 같은 꼴. 업로드 중 시간 초과 · 끊김은 network: true */
async function 올리기(cfg, method, field, 파일, 글, { chatId, replyMarkup, silent, timeout = 업로드한도ms, fetchImpl = fetch, 내용 }) {
  const form = new FormData();
  form.append('chat_id', chatId);
  if (글) form.append('caption', 글.length > 설명최대 ? `${글.slice(0, 설명최대 - 1)}…` : 글);
  if (replyMarkup) form.append('reply_markup', JSON.stringify(replyMarkup));
  if (silent) form.append('disable_notification', 'true');
  form.append(field, new Blob([내용]), path.basename(파일));
  let res;
  try {
    res = await fetchImpl(`https://api.telegram.org/bot${cfg.token}/${method}`, {
      method: 'POST', body: form, redirect: 'error', signal: AbortSignal.timeout(Math.max(1, timeout)),
    });
  } catch (e) {
    return { ok: false, status: 0, network: true, error: 가림(시간초과인가(e) ? `${method} 업로드 시간 초과(${timeout}ms)` : (e?.message || e)) };
  }
  return 응답풀기(res, method);
}

function 성공(r, chatId, method, 더 = {}) {
  const 원 = r.result?.message_id;
  const id = typeof 원 === 'string' && /^\d+$/.test(원) ? Number(원) : 원;
  // 0 · 음수 · 소수 · 빈 값은 아직 쓸 수 없는 id다 — 메시지가 생겼는지 모르므로 uncertain(GB5)
  if (!Number.isInteger(id) || id <= 0) return { ok: false, error: '응답에 쓸 수 있는 message_id가 없다', delivery: 'uncertain', method };
  return { ok: true, chat_id: String(chatId), message_id: id, method, ...더 };
}

/** 시안 한 통(미디어 + 설명 + 버튼). 실패 사유가 확실할 때만 글 + 같은 버튼으로 폴백한다. */
async function 시안보내기(target = 기본대상, { text = '', filePath = '', relPath = '', replyMarkup = null, silent = false, timeout = JSON한도ms, uploadTimeout = 업로드한도ms, fetchImpl = fetch, env = process.env } = {}) {
  const p = 준비(target, env);
  if (!p.ok) return p;
  const 글 = 본문다듬기(text);
  const 보일경로 = relPath || (filePath ? path.basename(filePath) : '');
  const 글로 = async (사유) => {
    // 안내 줄 자리를 먼저 잡고 본문을 자른다 — 긴 설명 때문에 경로 · 사유 안내가 잘리지 않게(GA4)
    let 줄 = 사유 ? `\n\n(미리보기를 붙이지 못했어요: ${보일경로 || '파일 없음'} — ${사유})` : '';
    if (줄.length > 1000) 줄 = `${줄.slice(0, 998)}…)`;
    const 자리 = 글최대 - 줄.length;
    const 앞 = 글.length > 자리 ? `${글.slice(0, Math.max(0, 자리 - 1))}…` : 글;
    const 본문 = `${앞}${줄}`.trim() || '시안 확인 부탁드려요.';
    const r = await 부르기(p.cfg, 'sendMessage', { chat_id: p.chatId, text: 본문, disable_notification: Boolean(silent), disable_web_page_preview: true, ...(replyMarkup ? { reply_markup: replyMarkup } : {}) }, { timeout, fetchImpl });
    if (r.ok) return 성공(r, p.chatId, 'sendMessage', 사유 ? { fallback: 사유 } : {});
    return { ok: false, status: r.status, error: r.error, delivery: 불확실인가(r) ? 'uncertain' : 'failed' };
  };
  if (!filePath) return 글로('');
  const 종류 = 종류표[path.extname(filePath).toLowerCase()];
  let 크기;
  try { 크기 = fs.statSync(filePath).size; } catch { return 글로('파일이 없어요'); }
  if (!종류) return 글로(`지원하지 않는 형식(${path.extname(filePath) || '확장자 없음'})`);
  if (크기 > 종류.max) return 글로(`파일이 너무 커요(${(크기 / MB).toFixed(1)}MB > ${종류.max / MB}MB)`);
  // 파일은 한 번만 읽어 sendVoice → sendDocument 폴백에 그대로 쓴다. 읽지 못하면 던지지 않고 글로 폴백한다(GA3)
  let 내용;
  try { 내용 = fs.readFileSync(filePath); } catch (e) { return 글로(`파일을 읽지 못했어요(${e.code || '읽기 오류'})`); }
  const 한번 = (method, field) => 올리기(p.cfg, method, field, filePath, 글, { chatId: p.chatId, replyMarkup, silent, timeout: uploadTimeout, fetchImpl, 내용 });
  let r = await 한번(종류.method, 종류.field);
  let method = 종류.method;
  if (!r.ok && 불확실인가(r)) return { ok: false, status: r.status, delivery: 'uncertain', error: r.error, method };
  if (!r.ok && r.status === 400 && method === 'sendVoice') {
    method = 'sendDocument';
    r = await 한번('sendDocument', 'document');
    if (!r.ok && 불확실인가(r)) return { ok: false, status: r.status, delivery: 'uncertain', error: r.error, method };
  }
  if (r.ok) return 성공(r, p.chatId, method);
  if (r.status === 400) return 글로(`텔레그램이 파일을 받지 않았어요(${r.error})`);
  return { ok: false, status: r.status, error: r.error, delivery: 'failed', method };
}

/** getUpdates — offset이 없으면 칸을 빼고 부른다. 409면 상태를 건드리지 말라는 뜻으로 code를 단다. */
async function 업데이트받기({ offset, limit = 50, timeout = 0, requestTimeout = JSON한도ms, fetchImpl = fetch, env = process.env } = {}) {
  const p = 준비(undefined, env);
  if (!p.ok) return p;
  const body = { limit, timeout, allowed_updates: ['message', 'callback_query'] };
  if (offset !== undefined && offset !== null) body.offset = offset;
  const r = await 부르기(p.cfg, 'getUpdates', body, { timeout: requestTimeout + timeout * 1000, fetchImpl });
  if (r.status === 409) return { ok: false, code: 'CONFLICT_OTHER_POLLER_OR_WEBHOOK', status: 409, error: r.error };
  if (!r.ok) return { ok: false, status: r.status, error: r.error };
  return { ok: true, updates: Array.isArray(r.result) ? r.result : [] };
}

async function 콜백응답(callbackId, text = '', { timeout = JSON한도ms, fetchImpl = fetch, env = process.env } = {}) {
  try {
    const p = 준비(undefined, env);
    if (!p.ok) return p;
    return await 부르기(p.cfg, 'answerCallbackQuery', { callback_query_id: String(callbackId), ...(text ? { text: String(text).slice(0, 190) } : {}) }, { timeout, fetchImpl });
  } catch (e) { return { ok: false, error: 가림(e?.message || e) }; }
}

async function 버튼지우기(chatId, messageId, { timeout = JSON한도ms, fetchImpl = fetch, env = process.env } = {}) {
  try {
    const p = 준비(String(chatId), env);
    if (!p.ok) return p;
    return await 부르기(p.cfg, 'editMessageReplyMarkup', { chat_id: p.chatId, message_id: Number(messageId), reply_markup: { inline_keyboard: [] } }, { timeout, fetchImpl });
  } catch (e) { return { ok: false, error: 가림(e?.message || e) }; }
}

/** 시안 메시지에 답장으로 짧은 글을 보낸다 → { ok, message_id } */
async function 답장보내기(chatId, replyTo, text, { silent = true, timeout = JSON한도ms, fetchImpl = fetch, env = process.env } = {}) {
  try {
    const p = 준비(String(chatId), env);
    if (!p.ok) return p;
    const 본문 = 본문다듬기(text);
    if (!본문) return { ok: false, error: '보낼 본문이 비어 있다' };
    const r = await 부르기(p.cfg, 'sendMessage', {
      chat_id: p.chatId, text: 본문, disable_notification: Boolean(silent), disable_web_page_preview: true,
      ...(replyTo ? { reply_parameters: { message_id: Number(replyTo), allow_sending_without_reply: true } } : {}),
    }, { timeout, fetchImpl });
    return r.ok ? 성공(r, p.chatId, 'sendMessage') : { ok: false, status: r.status, error: r.error };
  } catch (e) { return { ok: false, error: 가림(e?.message || e) }; }
}

module.exports = { JSON한도ms, 업로드한도ms, 종류표, 가림, 시안보내기, 업데이트받기, 콜백응답, 버튼지우기, 답장보내기, 설정읽기, 대상확인 };
