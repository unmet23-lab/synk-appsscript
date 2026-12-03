// 올리기(설계 6-8): 5분마다 칸마다 outbox 판을 워크스페이스 토큰 길로 올리고, 사람 판단을 받아 state/decisions-<칸>.json에 두고,
// 수집 상태 문서를 올린다. 새 원문이 없어도 돈다.
//  - 판은 답의 stored가 참이고 contentHash와 receivedHash가 같을 때만 보낸 것으로 친다. 아니면 다음 회차에 같은 판을 다시 보낸다.
//    stored:false(워크스페이스에 더 늦은 시각의 판이 있음)면 시각을 다시 찍어 덮지 않는다(백업에서 되살린 옛 판이 새 판을 밀어내지 않게).
//    PUSH_STALE 실패로 세어 세 번 이어지면 상태 문서에 알림이 뜨고, 선별이 더 늦은 새 판을 쓰면 그 판이 올라간다. outbox 파일은 건드리지 않는다.
//  - 본문은 정확히 { version: 2, generatedAt, rows }다. contentHash는 outbox 파일에만 있다.
//  - 토큰은 systemd LoadCredential이 건네는 $CREDENTIALS_DIRECTORY/push-token에서만 읽는다(환경변수 · 인자로 받지 않는다).
//    요청에는 Authorization: Bearer만 싣고 쿠키를 싣지 않으며, 넘김(3xx)을 따라가지 않는다(토큰이 다른 곳으로 새지 않게).
//  - 앞 시도가 토큰 · 칸 묶임(401 · 403 · 404)으로 실패한 칸은 큰 판을 바로 다시 올리지 않는다. 먼저 판단 읽기(GET)로 길이 열렸는지
//    보고 200일 때만 판을 보낸다. GET도 실패하면 판 없이 실패 수만 올린다. 상태 문서는 매 회차 보내되 실패해도 기록만 하고 넘어간다.
import fs from 'node:fs';
import path from 'node:path';
import { 칸들, 판단들, 원자쓰기, 너그럽게읽기, 폴더, 기본뿌리, iso, 시간 } from './바탕.mjs';
import { 목록읽기 } from './목록.mjs';
import { 상태문서 } from './상태.mjs';

export const 토큰꼴 = /^[!-~]{32,512}$/;
const 요청시간ms = 30e3;
const 다시보낼때 = 6 * 시간;
const 판단한도 = 3000;
/** 토큰 · 칸 묶임 실패(토큰 틀림 401 · 맡지 않은 칸 403 · 워크스페이스에 토큰 설정이 아직 없음 404). */
export const 묶임코드 = Object.freeze(['PUSH_TOKEN', 'PUSH_FORBIDDEN', 'PUSH_NOT_FOUND']);

/** 토큰 읽기: $CREDENTIALS_DIRECTORY/push-token 한 곳뿐이다. 없거나 꼴이 틀리면 null. */
export function 토큰읽기(env = process.env) {
  const dir = env.CREDENTIALS_DIRECTORY;
  if (typeof dir !== 'string' || !dir) return null;
  try {
    const t = fs.readFileSync(path.join(dir, 'push-token'), 'utf8').trim();
    return 토큰꼴.test(t) ? t : null;
  } catch { return null; }
}

/** 워크스페이스 주소: https만(시험용 이 기계 주소만 http 허용). 질의 · 조각 · 자격은 받지 않는다. 끝 빗금은 뗀다. */
export function 워크스페이스주소(value) {
  if (typeof value !== 'string' || !value.trim()) return null;
  let u;
  try { u = new URL(value.trim()); } catch { return null; }
  const 이기계 = ['localhost', '127.0.0.1', '[::1]'].includes(u.hostname);
  if (u.protocol !== 'https:' && !(u.protocol === 'http:' && 이기계)) return null;
  if (u.username || u.password || u.search || u.hash) return null;
  return u.origin + u.pathname.replace(/\/+$/, '');
}

const 상태코드 = (s) => ({ 400: 'PUSH_INVALID', 401: 'PUSH_TOKEN', 403: 'PUSH_FORBIDDEN', 404: 'PUSH_NOT_FOUND', 405: 'PUSH_METHOD', 409: 'PUSH_CONFLICT', 413: 'PUSH_TOO_LARGE', 429: 'PUSH_RATE' })[s]
  || (s >= 500 ? 'PUSH_SERVER' : `PUSH_HTTP_${s}`);

/** 요청 하나 → { 됨, json, code, status }. 던지지 않는다. */
async function 부르기(fetch함수, url, { method, 토큰, body }) {
  const headers = { authorization: `Bearer ${토큰}`, accept: 'application/json', 'user-agent': 'synk-collect/1' };
  if (body !== undefined) headers['content-type'] = 'application/json';
  let r;
  try {
    r = await fetch함수(url, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), redirect: 'error', signal: AbortSignal.timeout(요청시간ms) });
  } catch (e) {
    const 글 = `${e?.name || ''} ${e?.message || ''} ${e?.cause?.message || ''}`;
    return { 됨: false, code: /timeout|abort/i.test(글) ? 'PUSH_TIMEOUT' : /redirect/i.test(글) ? 'PUSH_REDIRECT' : 'PUSH_NETWORK' };
  }
  let json = null;
  try { const text = await r.text(); json = text ? JSON.parse(text) : null; } catch { json = null; }
  if (r.status !== 200) return { 됨: false, code: r.status >= 300 && r.status < 400 ? 'PUSH_REDIRECT' : 상태코드(r.status), status: r.status };
  if (!json || typeof json !== 'object' || Array.isArray(json)) return { 됨: false, code: 'PUSH_BAD_RESPONSE', status: 200 };
  return { 됨: true, json, status: 200 };
}

/** 워크스페이스가 돌려준 판단 목록을 믿지 않는 입력으로 다시 본다. */
export function 판단맞추기(list) {
  const out = [];
  for (const d of Array.isArray(list) ? list : []) {
    if (!d || typeof d !== 'object' || typeof d.id !== 'string' || !d.id.trim() || d.id.length > 200 || !판단들.includes(d.status)) continue;
    out.push({
      id: d.id, status: d.status, note: typeof d.note === 'string' ? d.note.slice(0, 300) : '',
      decidedAt: typeof d.decidedAt === 'string' && Number.isFinite(Date.parse(d.decidedAt)) ? d.decidedAt : null,
    });
    if (out.length >= 판단한도) break;
  }
  return out;
}

const 자리 = (뿌리) => ({
  outbox: (칸) => path.join(뿌리, 'outbox', `${칸}.json`),
  보낸것: (칸) => path.join(뿌리, 'state', `outbox-${칸}.json`),
  판단: (칸) => path.join(뿌리, 'state', `decisions-${칸}.json`),
  올리기: path.join(뿌리, 'state', 'push.json'),
});

/** 판단 사본을 바뀌었을 때만 쓴다(선별이 읽는다). */
function 판단쓰기(곳, 칸, list, now) {
  const decisions = 판단맞추기(list);
  const 앞 = 너그럽게읽기(곳.판단(칸), null);
  if (앞 && JSON.stringify(앞.decisions) === JSON.stringify(decisions)) return false;
  원자쓰기(곳.판단(칸), { version: 1, section: 칸, receivedAt: iso(now), decisions }, { 표: 'push' });
  return true;
}

function 판읽기(file) {
  const b = 너그럽게읽기(file, null);
  return b && b.version === 2 && Array.isArray(b.rows) && typeof b.contentHash === 'string' && typeof b.generatedAt === 'string' && Number.isFinite(Date.parse(b.generatedAt)) ? b : null;
}

async function 칸올리기(ctx, 칸) {
  const { 곳, 기본, 토큰, fetch함수, 지금 } = ctx;
  const now = 지금();
  const st = { sentHash: null, sentGeneratedAt: null, lastOkAt: null, pendingSince: null, failures: 0, lastTryAt: null, lastError: null, decisionsAt: null, decisionsError: null, ...너그럽게읽기(곳.보낸것(칸), {}) };
  const 판 = 판읽기(곳.outbox(칸));
  let 판단받음 = false, 판단봄 = false, 결과 = 'same';
  const 새판 = 판 && st.sentHash !== 판.contentHash;
  const 오래됨 = 판 && !새판 && (!st.lastOkAt || now - Date.parse(st.lastOkAt) > 다시보낼때);
  let 보낼까 = Boolean(새판 || 오래됨);
  if (새판 && !st.pendingSince) st.pendingSince = iso(now);
  if (보낼까 && 묶임코드.includes(st.lastError)) {
    // 앞 시도가 토큰 · 칸 묶임으로 실패했다 — 길이 열렸는지 판단 읽기로 먼저 본다(큰 판을 5분마다 헛되이 보내지 않게).
    const r = await 부르기(fetch함수, `${기본}/api/collected/${칸}/decisions`, { method: 'GET', 토큰 });
    판단봄 = true;
    st.lastTryAt = iso(지금());
    if (r.됨 && Array.isArray(r.json.decisions) && (r.json.section === undefined || r.json.section === 칸)) {
      판단쓰기(곳, 칸, r.json.decisions, 지금());
      판단받음 = true;
    } else {
      st.failures = (st.failures || 0) + 1;
      st.lastError = r.code || 'PUSH_BAD_RESPONSE';
      st.decisionsError = st.lastError;
      결과 = 'failed';
      보낼까 = false;
    }
  }
  if (보낼까) {
    결과 = 'failed';
    const r = await 부르기(fetch함수, `${기본}/api/collected/${칸}/push`, { method: 'POST', 토큰, body: { version: 2, generatedAt: 판.generatedAt, rows: 판.rows } });
    st.lastTryAt = iso(지금());
    if (!r.됨) { st.failures = (st.failures || 0) + 1; st.lastError = r.code; }
    else {
      if (Array.isArray(r.json.decisions)) { 판단쓰기(곳, 칸, r.json.decisions, 지금()); 판단받음 = true; }
      if (r.json.stored === true && typeof r.json.contentHash === 'string' && r.json.contentHash === r.json.receivedHash) {
        Object.assign(st, { sentHash: 판.contentHash, sentGeneratedAt: 판.generatedAt, lastOkAt: iso(지금()), pendingSince: null, failures: 0, lastError: null });
        결과 = 'sent';
      } else {
        // stored:false는 워크스페이스에 이 판보다 늦은 판이 서 있다는 뜻이다 — 시각을 다시 찍어 덮지 않고 실패로만 센다.
        st.failures = (st.failures || 0) + 1;
        st.lastError = r.json.stored === true ? 'PUSH_HASH_MISMATCH' : r.json.stored === false ? 'PUSH_STALE' : 'PUSH_BAD_RESPONSE';
      }
    }
  }
  if (판단받음) { st.decisionsAt = iso(지금()); st.decisionsError = null; }
  else if (!판단봄) {
    const r = await 부르기(fetch함수, `${기본}/api/collected/${칸}/decisions`, { method: 'GET', 토큰 });
    if (r.됨 && Array.isArray(r.json.decisions) && (r.json.section === undefined || r.json.section === 칸)) {
      판단쓰기(곳, 칸, r.json.decisions, 지금());
      st.decisionsAt = iso(지금()); st.decisionsError = null;
    } else st.decisionsError = r.code || 'PUSH_BAD_RESPONSE';
  }
  원자쓰기(곳.보낸것(칸), st, { 표: 'push' });
  return { 판: 판 ? 결과 : 'none', 판단: st.decisionsError || 'ok', ...(st.lastError && 결과 === 'failed' ? { code: st.lastError } : {}) };
}

/**
 * 올리기 한 바퀴 → { 칸: {판, 판단, code?}, 상태: 'ok' | 코드 }.
 * 옵션: 뿌리 · 설정 · 토큰 · 지금 · 목록 · fetch(시험이 갈아 끼우는 자리). 토큰은 bin/올리기.mjs가 토큰읽기()로만 넘긴다.
 */
export async function 올리기돌리기(옵션 = {}) {
  const 뿌리 = 옵션.뿌리 || 기본뿌리();
  const 설정 = 옵션.설정 || {};
  const 기본 = 워크스페이스주소(설정.workspaceUrl);
  if (!기본) throw Object.assign(Error('설정에 workspaceUrl(https)이 없다'), { code: 'NO_WORKSPACE_URL' });
  if (typeof 옵션.토큰 !== 'string' || !토큰꼴.test(옵션.토큰)) throw Object.assign(Error('올리기 토큰이 없다'), { code: 'NO_TOKEN' });
  const 칸목록 = Array.isArray(설정.sections) && 설정.sections.length ? 칸들.filter((c) => 설정.sections.includes(c)) : [...칸들];
  const 곳 = 자리(뿌리);
  폴더(path.join(뿌리, 'state'));
  const ctx = { 곳, 기본, 토큰: 옵션.토큰, fetch함수: 옵션.fetch || globalThis.fetch, 지금: 옵션.지금 || Date.now };
  const 칸결과 = {};
  for (const 칸 of 칸목록) 칸결과[칸] = await 칸올리기(ctx, 칸);
  // 수집 상태 문서는 판을 올린 뒤에 만든다(올리기 결과가 문서의 outbox 칸에 실린다).
  const doc = 상태문서(뿌리, { 목록: 옵션.목록 || 목록읽기(), now: ctx.지금(), 칸목록 });
  const r = await 부르기(ctx.fetch함수, `${기본}/api/collected/status`, { method: 'POST', 토큰: ctx.토큰, body: doc });
  const 됨 = r.됨 && r.json.stored === true;
  const 앞 = 너그럽게읽기(곳.올리기, {});
  원자쓰기(곳.올리기, {
    version: 1, lastRunAt: iso(ctx.지금()), lastStatusAt: 됨 ? iso(ctx.지금()) : 앞.lastStatusAt || null,
    statusError: 됨 ? null : r.code || 'PUSH_BAD_RESPONSE', statusFailures: 됨 ? 0 : (앞.statusFailures || 0) + 1,
  }, { 표: 'push' });
  return { 칸: 칸결과, 상태: 됨 ? 'ok' : r.code || 'PUSH_BAD_RESPONSE' };
}
