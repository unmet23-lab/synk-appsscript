// 영업 Gmail 연결(설계 docs/설계_자동화_3대파이프라인_20261206.md 5.1-1 · 5.1-4, CA2 · CA7).
//   임시보관함 전용 자격 SYNK/SALES/gmail-draft-account(gmail.compose) — PKCE로 한 번 연결, 토큰은 Windows 자격 보관소에만 둔다.
//   Gmail 쓰기 요청은 draftPostOnly 하나뿐이고 DRAFT_CREATE_URL(초안 만들기) 말고는 런타임에 던진다. 이 패키지에는 메일을 내보내는 코드가 없다.
//   발송 · 회신 감지는 기존 읽기 전용 SYNK/AUTO/mail-accounts(gmail.readonly)로 하고, founder@synk.im(건수만계정)은 읽지도 연결하지도 않는다.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { 보관소, 계정묶음, 목록읽기 } from '../../자동화서버/메일연결.mjs';
import { 건수만계정, 민감가리기, 원본주소, 링크가리기 } from '../../자동화서버/bin/메일훑기.mjs';
import { 공용도메인인가 } from './원장.mjs';
import { 기관정규화 } from './파서.mjs';

const require = createRequire(import.meta.url);
const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '..', '..', '..');
const { addressOK, sameGoogleProject } = require('../../../desktop/src/office-auto-reply-mail-send.cjs');

export const DRAFT_CREATE_URL = 'https://gmail.googleapis.com/gmail/v1/users/me/drafts';
export const DRAFT_CRED_NAME = 'SYNK/SALES/gmail-draft-account';
export const GMAIL_COMPOSE_SCOPE = 'https://www.googleapis.com/auth/gmail.compose';
export const TOKEN_URL = 'https://oauth2.googleapis.com/token';
export const USERINFO_URL = 'https://openidconnect.googleapis.com/v1/userinfo';
const MESSAGES_URL = 'https://gmail.googleapis.com/gmail/v1/users/me/messages';
const THREADS_URL = 'https://gmail.googleapis.com/gmail/v1/users/me/threads';
export const DRAFT_OAUTH = Object.freeze({
  auth: 'https://accounts.google.com/o/oauth2/v2/auth', token: TOKEN_URL, host: '127.0.0.1', scope: `openid email ${GMAIL_COMPOSE_SCOPE}`,
});
// 임시보관함 자격이 받아도 되는 스코프(이보다 넓은 권한이 섞이면 저장하지 않는다)
const 허용스코프 = new Set(['openid', 'email', 'https://www.googleapis.com/auth/userinfo.email', GMAIL_COMPOSE_SCOPE]);

const 오류 = (code, message = code, 더 = {}) => Object.assign(new Error(message), { code, ...더 });

/** Gmail 쓰기의 유일한 길 — 초안 만들기 주소 · POST가 아니면 즉시 던진다(CA2) */
export function draftPostOnly(fetchImpl, url, init = {}) {
  if (url !== DRAFT_CREATE_URL) throw 오류('MAIL_SEND_FORBIDDEN');
  if (String(init?.method || '').toUpperCase() !== 'POST') throw 오류('MAIL_SEND_FORBIDDEN');
  if (typeof fetchImpl !== 'function') throw new Error('MAIL_FETCH_MISSING');
  return fetchImpl(DRAFT_CREATE_URL, { ...init, method: 'POST', redirect: 'error' });
}

/** 토큰 교환(OAuth 서버) — 이 주소에만 POST한다 */
function tokenPost(fetchImpl, params) {
  return fetchImpl(TOKEN_URL, {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(30_000),
    headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(params),
  });
}

/** 메일 보내기 금지 오류인지(CC5) — code나 글 어느 쪽이든 */
export const 발송금지오류인가 = (e) => e?.code === 'MAIL_SEND_FORBIDDEN' || String(e?.message || '').includes('MAIL_SEND_FORBIDDEN');

/** 읽기(GET)는 Gmail 편지 목록 · 머리 · 스레드 머리와 OpenID 사용자 정보에만 */
async function readGet(fetchImpl, url, token) {
  const u = String(url);
  if (!(u === USERINFO_URL || u.startsWith(`${MESSAGES_URL}?`) || u.startsWith(`${MESSAGES_URL}/`) || u.startsWith(`${THREADS_URL}/`))) throw new Error('MAIL_READ_FORBIDDEN');
  const r = await fetchImpl(u, { method: 'GET', redirect: 'error', signal: AbortSignal.timeout(30_000), headers: { authorization: `Bearer ${token}` } });
  if (!r.ok) throw 오류(`HTTP_${r.status}`);
  return r.json();
}

async function 접근토큰(fetchImpl, { refreshToken, clientId, clientSecret }) {
  const r = await tokenPost(fetchImpl, { grant_type: 'refresh_token', refresh_token: refreshToken, client_id: clientId, ...(clientSecret ? { client_secret: clientSecret } : {}) });
  if (!r.ok) throw 오류(`TOKEN_HTTP_${r.status}`);
  const j = await r.json();
  if (typeof j.access_token !== 'string' || !j.access_token) throw 오류('NO_ACCESS_TOKEN');
  return j.access_token;
}

const 건수만인가 = (email) => String(email || '').trim().toLowerCase() === 건수만계정;

// ── 임시보관함 연결 ───────────────────────────────────────────────────────────

/** 기본 승인: desktop/src/office-mail-oauth.cjs의 browserCode PKCE + 코드 교환 + OpenID 사용자 정보 */
async function 기본승인({ client, open, fetchImpl = globalThis.fetch, timeoutMs = 300_000 }) {
  const { browserCode } = require(path.join(REPO, 'desktop', 'src', 'office-mail-oauth.cjs'));
  const { code, verifier, redirect } = await browserCode({ provider: 'gmail', client, open, timeoutMs, config: DRAFT_OAUTH });
  const r = await tokenPost(fetchImpl, { grant_type: 'authorization_code', code, code_verifier: verifier, redirect_uri: redirect, client_id: client.id, ...(client.secret ? { client_secret: client.secret } : {}) });
  if (!r.ok) throw 오류('MAIL_RECONNECT');
  const j = await r.json();
  if (typeof j.refresh_token !== 'string' || !j.refresh_token || typeof j.access_token !== 'string') throw 오류('MAIL_RECONNECT');
  const info = await readGet(fetchImpl, USERINFO_URL, j.access_token);
  if (info.email_verified !== true) throw 오류('MAIL_CHANGED');
  return { address: info.email, refreshToken: j.refresh_token, scope: j.scope || DRAFT_OAUTH.scope };
}

function 브라우저(url) {
  const { spawn } = require('node:child_process');
  const c = spawn('rundll32.exe', ['url.dll,FileProtocolHandler', url], { detached: true, stdio: 'ignore', windowsHide: true });
  c.unref();
}

// ── 영업 초안 전용 OAuth 앱(GB2) ─────────────────────────────────────────────
//   PC 자동회신 발송 앱의 OAuth 설정과 완전히 따로다. 아래 자리만 읽는다.
//     ① 옵션 clientFile  ② ~/SYNK_보안/sales_draft_oauth_clients.json  ③ 자격 보관소 SYNK/AUTO/sales-draft-oauth-clients.json
export const 영업초안앱파일 = 'sales_draft_oauth_clients.json';
export const 영업초안앱보관소이름 = 'SYNK/AUTO/sales-draft-oauth-clients.json';
const 구글앱id꼴 = /^[0-9]{6,20}-[A-Za-z0-9_-]{6,80}\.apps\.googleusercontent\.com$/;

/** { gmail: { id | clientId, secret | clientSecret } } 또는 { id | clientId, … } → { id, secret } 또는 null */
export function 영업초안앱꼴(v) {
  const g = v && typeof v === 'object' ? (v.gmail && typeof v.gmail === 'object' ? v.gmail : v) : null;
  const id = String(g?.id ?? g?.clientId ?? g?.client_id ?? '').trim();
  const secret = String(g?.secret ?? g?.clientSecret ?? g?.client_secret ?? '');
  if (!구글앱id꼴.test(id) || secret.length > 512) return null;
  return { id, secret };
}

/** 영업 초안 전용 OAuth 앱 → { gmail: { id, secret }, source } 또는 {} */
export async function 영업초안앱읽기({ clientFile, home = os.homedir(), store = 보관소 } = {}) {
  const 파일들 = [clientFile, path.join(home, 'SYNK_보안', 영업초안앱파일)].filter(Boolean);
  for (const f of 파일들) {
    try {
      const st = fs.lstatSync(f);
      if (!st.isFile() || st.size > 16384) continue;
      const g = 영업초안앱꼴(JSON.parse(fs.readFileSync(f, 'utf8').replace(/^﻿/, '')));
      if (g) return { gmail: g, source: 'file' };
    } catch { /* 없거나 깨졌으면 다음 자리 */ }
  }
  try {
    const g = 영업초안앱꼴(store?.읽기?.(영업초안앱보관소이름));
    if (g) return { gmail: g, source: 'store' };
  } catch { /* 보관소가 없으면 없음 */ }
  return {};
}

/**
 * 임시보관함 계정을 연결한다 → { email, warnings }.
 *   clients: 영업 초안 전용 OAuth 앱 읽기(영업초안앱읽기, clientFile로 파일을 고를 수 있다) · authorize: 주입 승인(시험) · store: 자격 보관소
 *   founder@synk.im은 FOUNDER_NOT_ALLOWED. compose보다 넓은 스코프가 섞이면 MAIL_SCOPE.
 */
export async function 임시보관함연결({ store = 보관소, authorize, clients, clientFile, home, open = 브라우저, fetchImpl = globalThis.fetch, timeoutMs } = {}) {
  const 앱 = (await (clients ? clients() : 영업초안앱읽기({ clientFile, home, store })))?.gmail;
  if (!앱?.id) throw 오류('MAIL_CONFIG', `영업 초안 전용 Google OAuth 앱 설정(~/SYNK_보안/${영업초안앱파일} 또는 자격 보관소 ${영업초안앱보관소이름})이 없다 — PC 자동회신 발송 앱은 쓰지 않는다`);
  const grant = await (authorize || 기본승인)({ client: 앱, open, fetchImpl, timeoutMs, scope: DRAFT_OAUTH.scope });
  const email = String(grant?.address || '').trim().toLowerCase();
  if (!addressOK(email) || typeof grant?.refreshToken !== 'string' || !grant.refreshToken) throw 오류('MAIL_RECONNECT', '연결 결과의 꼴이 틀리다');
  if (건수만인가(email)) throw 오류('FOUNDER_NOT_ALLOWED', `${건수만계정}은 건수만 세는 계정이라 임시보관함 연결을 받지 않는다(CA7)`);
  const 스코프 = String(grant.scope || DRAFT_OAUTH.scope).trim().split(/\s+/);
  if (!스코프.includes(GMAIL_COMPOSE_SCOPE) || 스코프.some((s) => !허용스코프.has(s))) throw 오류('MAIL_SCOPE', '임시보관함 연결은 gmail.compose · openid · email만 받는다');
  const warnings = [];
  try {
    const 읽기 = 목록읽기(store);
    if (읽기?.client?.id && sameGoogleProject(앱.id, 읽기.client.id)) warnings.push({ code: 'PROJECT_SHARED_WITH_READONLY' });
  } catch { /* 읽기 목록이 없어도 연결은 된다 */ }
  store.쓰기(DRAFT_CRED_NAME, { schema: 'synk-sales-draft-account/v1', email, refreshToken: grant.refreshToken, client: { id: 앱.id, secret: 앱.secret || '' }, scope: 스코프.join(' '), connectedAt: new Date().toISOString() });
  return { email, warnings };
}

/** 연결한 임시보관함 계정 → { email, refreshToken, clientId, clientSecret } 또는 null */
export function 임시보관함계정읽기(store = 보관소) {
  const v = store?.읽기?.(DRAFT_CRED_NAME);
  if (!v) return null;
  if (v.schema !== 'synk-sales-draft-account/v1' || !addressOK(v.email) || typeof v.refreshToken !== 'string' || !v.client?.id) throw 오류('DRAFT_ACCOUNT_BROKEN', '임시보관함 자격의 꼴이 틀리다(다시 연결해 주세요)');
  return { email: v.email.toLowerCase(), refreshToken: v.refreshToken, clientId: v.client.id, clientSecret: v.client.secret || '' };
}

// ── 임시보관함 적재 ───────────────────────────────────────────────────────────

/**
 * .eml을 Gmail 임시보관함에 넣는다 → { ok: true, draftId, messageId } 또는 { ok: false, code, uncertain }.
 *   uncertain: 초안 요청을 보냈는데 결과를 모른다(네트워크 · 5xx) — 다시 하지 말고 임시보관함을 확인해야 한다.
 */
export async function 임시보관함적재({ emlBuffer, account, fetchImpl = globalThis.fetch } = {}) {
  if (!Buffer.isBuffer(emlBuffer) || !emlBuffer.length) return { ok: false, code: 'NO_EML', uncertain: false };
  if (emlBuffer.length > 25 * 1024 * 1024) return { ok: false, code: 'EML_TOO_LARGE', uncertain: false };
  if (!account?.refreshToken || !account?.clientId) return { ok: false, code: 'DRAFT_ACCOUNT_MISSING', uncertain: false };
  if (건수만인가(account.email)) return { ok: false, code: 'FOUNDER_NOT_ALLOWED', uncertain: false };
  let token;
  try { token = await 접근토큰(fetchImpl, account); } catch (e) { return { ok: false, code: e.code || 'TOKEN_FAILED', uncertain: false }; }
  const raw = emlBuffer.toString('base64url');
  let r;
  try {
    r = await draftPostOnly(fetchImpl, DRAFT_CREATE_URL, {
      method: 'POST', signal: AbortSignal.timeout(60_000),
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: JSON.stringify({ message: { raw } }),
    });
  } catch (e) {
    if (발송금지오류인가(e)) throw e;
    return { ok: false, code: 'DRAFT_NETWORK', uncertain: true };
  }
  if (!r.ok) return { ok: false, code: `DRAFT_HTTP_${r.status}`, uncertain: r.status >= 500 || r.status === 408 || r.status === 429 };
  let j;
  try { j = await r.json(); } catch { return { ok: false, code: 'DRAFT_BAD_RESPONSE', uncertain: true }; }
  if (typeof j?.id !== 'string' || !j.id) return { ok: false, code: 'DRAFT_BAD_RESPONSE', uncertain: true };
  return { ok: true, draftId: j.id, messageId: typeof j.message?.id === 'string' ? j.message.id : null, account: account.email };
}

// ── 발송 · 회신 읽기 전용 조회 ────────────────────────────────────────────────

/** 읽기 계정 묶음 → [{ email, refreshToken, clientId, clientSecret }] (founder 제외) */
export function 읽기계정정리(묶음) {
  if (!묶음) return [];
  const 앱 = 묶음.client || {};
  const 목록 = Array.isArray(묶음) ? 묶음 : (묶음.accounts || []);
  return 목록.map((a) => ({
    email: String(a.email || '').toLowerCase(), refreshToken: a.refreshToken,
    clientId: a.clientId || 앱.id, clientSecret: a.clientSecret ?? 앱.secret ?? '',
  })).filter((a) => addressOK(a.email) && !건수만인가(a.email) && typeof a.refreshToken === 'string' && a.refreshToken);
}

/** 기본 읽기 계정: SYNK/AUTO/mail-accounts(gmail.readonly) */
export const 기본읽기계정 = (store = 보관소) => 읽기계정정리(계정묶음(store));

const 도메인꼴 = /^(?=.{1,253}$)[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/;

/**
 * 대상 하나의 대조 기준 → { 주소들, 도메인들 } (검색어에 넣기 전에 꼴을 확인한다).
 * 공용 메일 도메인(gmail.com · naver.com …)은 도메인들에 넣지 않는다 — 그런 곳은 등록한 정확한 주소로만 맞춘다(CA1).
 */
export function 대조기준(target, contact) {
  const 주소들 = [contact?.to].filter((x) => addressOK(x)).map((x) => x.trim().toLowerCase());
  const 도메인들 = [...new Set([...(contact?.domains || []), ...(target?.domains || [])].map((d) => String(d).toLowerCase().replace(/^@/, '')))]
    .filter((d) => 도메인꼴.test(d) && !공용도메인인가(d));
  return { 주소들, 도메인들 };
}

/** 주소가 대상 기준에 맞는지 — 정확한 주소, 또는 (공용이 아닌) 기관 도메인 · 그 하위 도메인. 공용 도메인 주소는 정확히 같을 때만 */
export const 주소맞음 = (주소, 기준) => {
  const a = String(주소 || '').trim().toLowerCase();
  if (!a) return false;
  if (기준.주소들.includes(a)) return true;
  const d = a.split('@')[1] || '';
  if (!d || 공용도메인인가(d)) return false;
  return 기준.도메인들.some((x) => !공용도메인인가(x) && (d === x || d.endsWith(`.${x}`)));
};

const 머리값 = (m, n) => (m.payload?.headers || []).find((x) => String(x.name).toLowerCase() === n)?.value || '';
const 받는주소들 = (v) => [...String(v || '').matchAll(/[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+/g)].map((x) => x[0].toLowerCase());
const 제목가리기 = (s) => 링크가리기(민감가리기(String(s || '').replace(/[\u0000-\u001f\u007f]+/g, ' ')))
  .replace(/[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+/g, '[주소]').replace(/\s+/g, ' ').trim().slice(0, 80);

// 회신 · 전달 머리(Re: · Fwd: · 답장: · 회신: · 전달: · RE[2]: …)
const 회신머리꼴 = /^\s*(?:re|fwd?|aw|sv|답장|회신|전달|답변)\s*(?:\[\d+\])?\s*[:：]\s*/i;
/** 제목 정규화: 회신 머리 · 앞 대괄호 머리표([다시 여쭙니다] …)를 떼고 공백 · 대소문자를 맞춘다 */
export function 제목정규화(s) {
  let x = String(s ?? '').normalize('NFC').replace(/[\u0000-\u001f\u007f]+/g, ' ').trim();
  for (let i = 0; i < 10; i++) {
    const y = x.replace(회신머리꼴, '').replace(/^\s*\[[^\]]{1,30}\]\s*/, '').trim();
    if (y === x) break;
    x = y;
  }
  return x.replace(/\s+/g, ' ').toLowerCase();
}
export const 회신제목인가 = (s) => 회신머리꼴.test(String(s ?? ''));
/** 두 제목이 같은 영업 제목인지 — 정규화해서 같거나, 둘 다 10자 이상이고 앞 10자 이상이 같다 */
export function 제목맞음(a, b) {
  const x = 제목정규화(a), y = 제목정규화(b);
  if (!x || !y) return false;
  if (x === y) return true;
  const n = Math.min(x.length, y.length);
  return n >= 10 && x.slice(0, n) === y.slice(0, n);
}

/**
 * 자동 발신자인지(GB6) — Auto-Submitted가 auto-generated · auto-replied …이거나, 누가 봐도 시스템 주소(noreply · no-reply · donotreply ·
 * mailer-daemon · postmaster · bounces)일 때만. 등록한 연락처 주소와 정확히 같은 발신자(marketing@ · info@ …)는 주소 꼴로 거르지 않는다.
 */
export function 자동발신자인가(from, autoSubmitted, 기준 = { 주소들: [] }) {
  const as = String(autoSubmitted || '').trim().toLowerCase();
  if (as && as !== 'no') return true;
  const 주소 = 원본주소(from).toLowerCase();
  if (기준.주소들.includes(주소)) return false;
  return /^(?:no-?reply|do-?not-?reply|donotreply|mailer-daemon|postmaster|bounces?)(?:[-._+].*)?$/i.test(주소.split('@')[0] || '');
}

export const 쪽상한 = 5;
/** 검색 → { ids, truncated } — 쪽상한 뒤에도 nextPageToken이 오면 truncated(GB12: 그 계정은 다 읽지 못한 것으로 다룬다) */
async function 찾기(fetchImpl, token, q, 상한 = 쪽상한) {
  const ids = [];
  let page = '', 쪽 = 0;
  do {
    const u = new URL(MESSAGES_URL);
    u.searchParams.set('q', q);
    u.searchParams.set('maxResults', '100');
    if (page) u.searchParams.set('pageToken', page);
    const j = await readGet(fetchImpl, u.href, token);
    for (const m of j.messages || []) if (typeof m?.id === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(m.id)) ids.push(m.id);
    page = typeof j.nextPageToken === 'string' && j.nextPageToken ? j.nextPageToken : '';
    쪽 += 1;
  } while (page && 쪽 < 상한);
  return { ids: [...new Set(ids)], truncated: Boolean(page) };
}

export const 읽을머리 = Object.freeze(['From', 'To', 'Cc', 'Subject', 'Date', 'In-Reply-To', 'References', 'Auto-Submitted']);
async function 머리읽기(fetchImpl, token, id) {
  const u = new URL(`${MESSAGES_URL}/${id}`);
  u.searchParams.set('format', 'metadata');
  for (const h of 읽을머리) u.searchParams.append('metadataHeaders', h);
  u.searchParams.set('fields', 'id,threadId,labelIds,internalDate,payload/headers');
  return readGet(fetchImpl, u.href, token);
}

/** 스레드의 모든 메시지 머리(GB7) — threads/<id>?format=metadata */
async function 스레드읽기(fetchImpl, token, threadId) {
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(String(threadId || ''))) return [];
  const u = new URL(`${THREADS_URL}/${threadId}`);
  u.searchParams.set('format', 'metadata');
  for (const h of 읽을머리) u.searchParams.append('metadataHeaders', h);
  u.searchParams.set('fields', 'id,messages(id,threadId,labelIds,internalDate,payload/headers)');
  // 스레드 id는 편지함마다 따로라, 다른 계정에서 보낸 스레드는 이 계정에서 404다 — 오류가 아니라 「이 편지함엔 없음」
  let j;
  try { j = await readGet(fetchImpl, u.href, token); } catch (e) { if (e?.code === 'HTTP_404') return []; throw e; }
  return Array.isArray(j?.messages) ? j.messages : [];
}

/** 이 대상의 준비 · 등록 초안 제목들 → [{ stage, subject, at }] (Gmail 초안 · 로컬 꾸러미 · 운영자 등록 발송) */
function 초안제목들(entry) {
  const out = [];
  for (const [모음, 이름] of [[entry?.drafts, 'drafts'], [entry?.localDrafts, 'localDrafts']]) {
    for (const [stage, d] of Object.entries(모음 || {})) {
      if (typeof d?.subject === 'string' && d.subject.trim()) out.push({ stage, subject: d.subject, at: Date.parse(d.preparedAt || d.createdAt || ''), from: 이름 });
      // GB4: --강제 재적재 전 옛 초안(Gmail에 남아 있을 수 있다)도 발송 판정에 쓴다
      if (typeof d?.prevSubject === 'string' && d.prevSubject.trim()) out.push({ stage, subject: d.prevSubject, at: Date.parse(d.prevPreparedAt || ''), from: `${이름}.prev` });
      for (const p of Array.isArray(d?.prevDrafts) ? d.prevDrafts : []) {
        if (typeof p?.subject === 'string' && p.subject.trim()) out.push({ stage, subject: p.subject, at: Date.parse(p.preparedAt || ''), from: `${이름}.prevDrafts` });
      }
    }
  }
  return out;
}

/** 이 대상의 영업 제목 후보(회신 제목 대조용 — 준비한 초안 · 운영자 등록 · SHIFT 정본 · 비공개 맞춤 제목) */
function 영업제목들(target, contact, entry) {
  return [
    ...초안제목들(entry).map((d) => d.subject), ...(entry?.manualSent || []).map((m) => m?.subject),
    target?.brand === 'SHIFT' ? target?.subject : null, contact?.customSubject,
  ].filter((x) => typeof x === 'string' && x.trim());
}

/** 회신 머리만 뗀 제목(대괄호 머리표는 남긴다) — 단계 구분용 */
const 단계제목 = (s) => {
  let x = String(s ?? '').normalize('NFC').replace(/[\u0000-\u001f\u007f]+/g, ' ').trim();
  for (let i = 0; i < 10; i++) { const y = x.replace(회신머리꼴, '').trim(); if (y === x) break; x = y; }
  return x.replace(/\s+/g, ' ').toLowerCase();
};

/**
 * 보낸 편지가 이 대상의 영업 발송인지(GB6) → null 또는 { via, stage }.
 *   ① 준비한 초안(drafts · localDrafts): 준비한 뒤에 보냈고 제목이 그 초안 제목과 이어진다
 *   ② 이미 아는 영업 스레드(sentThreadIds)
 *   ③ 운영자가 명시 등록한 발송 이력(manualSent: messageId · threadId · 제목)
 *   제목에 기관 이름이 있다는 것만으로는 영업 발송으로 보지 않는다(일반 업무 메일 오인 금지).
 *   stage(GC7): 단계 제목(대괄호 머리표 포함)이 정확히 같은 초안 → 머리표(다시 · 마지막으로 여쭙니다) → 첫 메일 제목 순. 모르면 null.
 */
/**
 * 운영자 등록 한 줄이 이 메일에 맞는지(GB7) — 계층으로 본다: messageId가 있으면 그것만, 없고 threadId가 있으면 스레드만,
 * 둘 다 없을 때만 제목으로. → 'message' | 'thread' | 'subject' | null
 */
export function 등록맞춤(m, { subject, threadId, messageId }) {
  if (!m || typeof m !== 'object') return null;
  if (m.messageId) return m.messageId === messageId ? 'message' : null;
  if (m.threadId) return threadId && m.threadId === threadId ? 'thread' : null;
  return m.subject && 제목맞음(subject, m.subject) ? 'subject' : null;
}

export function 영업발송판정({ entry, subject, threadId, messageId, date, assigned = null, threadFirstSentAt }) {
  const t = Date.parse(date);
  const 초안들 = 초안제목들(entry).filter((d) => Number.isFinite(d.at) && t >= d.at - 60_000 && 제목맞음(subject, d.subject));
  const 등록 = (entry?.manualSent || []).map((m) => ({ m, 어떻게: 등록맞춤(m, { subject, threadId, messageId }) })).filter((x) => x.어떻게);
  const 스레드 = Boolean(threadId && (entry?.sentThreadIds || []).includes(threadId));
  if (!초안들.length && !등록.length && !스레드) return null;
  if (!초안들.length && !등록.length) {
    // GB1: 스레드 id가 같다는 것만으로는 영업 발송이 아니다 — 이미 확인된 영업 발송 id이거나, 확인된 첫 영업 발송 뒤에 같은 스레드로 보낸 것만 인정한다
    //   (영업 제안 전에 같은 스레드로 보낸 일반 메일을 영업 발송 · 회신 기점으로 삼지 않는다)
    const 확인됨 = new Set([...(entry?.sentMessageIds || []), ...Object.values(entry?.sentStages || {}).map((v) => v?.messageId).filter(Boolean)]);
    // GA8: 기점은 대상 전체의 firstSentAt이 아니라 그 스레드 안 확인된 영업 발송의 가장 이른 시각(threadFirstSentAt)이다.
    //   발송회신조회는 언제나 스레드 기점을 넘긴다(영업 발송이 없는 스레드면 null → 기록하지 않는다). 직접 부를 때만 옛 기점을 쓴다
    const 첫 = threadFirstSentAt !== undefined ? Number(threadFirstSentAt ?? NaN) : Date.parse(entry?.firstSentAt || '');
    if (!(messageId && 확인됨.has(messageId)) && !(Number.isFinite(첫) && Number.isFinite(t) && t > 첫)) return null;
  }
  const 이 = 단계제목(subject);
  // 이미 다른 메시지에 묶인 단계(원장 sentStages + 이번 회차 배정)
  const 묶임 = new Map(Object.entries(entry?.sentStages || {}).filter(([, v]) => v?.messageId).map(([k, v]) => [k, v.messageId]));
  if (assigned) for (const [k, v] of assigned) if (!묶임.has(k)) 묶임.set(k, v);
  const 비었나 = (s) => !묶임.has(s) || 묶임.get(s) === messageId;
  const 후보 = [...초안들.map((d) => ({ stage: d.stage, subject: d.subject })), ...등록.filter((x) => x.m.stage && x.어떻게 === 'subject').map((x) => ({ stage: x.m.stage, subject: x.m.subject || '' }))];
  // 운영자가 메시지 id로 직접 등록한 발송은 그 단계가 정답이다
  let stage = 등록.find((x) => x.m.stage && x.어떻게 === 'message')?.m.stage || null;
  // GB8: 스레드로 등록한 단계는 그 스레드에서 그 단계에 맞는 첫 메시지 하나에만 묶는다 — 이미 다른 메시지가 그 단계면 덮지 않고,
  //   팔로업 단계는 스레드의 첫 메일(첫 제안)이 따로 묶였거나 이 메일이 답장(Re:)일 때만 준다
  if (!stage) {
    for (const { m } of 등록.filter((x) => x.m.stage && x.어떻게 === 'thread')) {
      if (!비었나(m.stage)) continue;
      // GB3 · GA9: 이미 다른 단계(첫 제안뿐 아니라 1차 팔로업 등 모든 단계)에 묶인 메시지는 이 단계로 다시 묶지 않는다
      //   (followup2를 스레드로 등록해도 기존 followup1 메시지를 덮어쓰지 않는다)
      const 이미묶인 = new Set([...묶임].filter(([k]) => k !== m.stage).map(([, v]) => v));
      if (messageId && 이미묶인.has(messageId)) continue;
      if (m.stage !== 'initial' && !(묶임.has('initial') && 묶임.get('initial') !== messageId) && !회신제목인가(subject)) continue;
      stage = m.stage; break;
    }
  }
  if (!stage) stage = 후보.find((d) => d.subject && 단계제목(d.subject) === 이)?.stage || null;
  if (!stage && 후보.length) {
    const 단계있음 = (s) => 후보.some((d) => d.stage === s);
    if (/마지막으로\s*여쭙니다/.test(이) && 단계있음('followup2')) stage = 'followup2';
    else if (/다시\s*여쭙니다/.test(이) && 단계있음('followup1')) stage = 'followup1';
    else if (!/여쭙니다\]/.test(이) && 단계있음('initial')) stage = 'initial';
  }
  return { via: 초안들.length ? 'draft' : 등록.length ? 'manual' : 'thread', stage };
}

/**
 * 적재 직전 회신 재확인(GC2) — 읽기 계정으로 아는 스레드를 다시 읽어 since 뒤에 우리 · 초안 · 자동이 아닌 메일이 있으면 true.
 *   계정 하나의 오류는 건너뛴다(이번 회차 조회는 이미 끝까지 됐다).
 */
export async function 스레드회신있음({ accounts = [], threadIds = [], since = 0, ownAddresses = [], 기준 = { 주소들: [], 도메인들: [] }, fetchImpl = globalThis.fetch } = {}) {
  const 스레드들 = [...new Set((threadIds || []).filter((x) => /^[A-Za-z0-9_-]{1,64}$/.test(String(x || ''))))];
  if (!스레드들.length) return false;
  const 계정들 = 읽기계정정리(accounts);
  const 우리주소 = new Set([...계정들.map((a) => a.email), ...ownAddresses.map((x) => String(x || '').trim().toLowerCase()).filter(Boolean)]);
  const 기점 = Number.isFinite(since) ? since : 0;
  for (const a of 계정들) {
    let token;
    try { token = await 접근토큰(fetchImpl, a); } catch { continue; }
    for (const th of 스레드들) {
      let 메시지들 = [];
      try { 메시지들 = await 스레드읽기(fetchImpl, token, th); } catch { continue; }
      for (const m of 메시지들) {
        const from = 머리값(m, 'from');
        const 주소 = 원본주소(from).toLowerCase();
        const 라벨 = m.labelIds || [];
        if (!주소 || 우리주소.has(주소) || 라벨.includes('SENT') || 라벨.includes('DRAFT')) continue;
        if (자동발신자인가(from, 머리값(m, 'auto-submitted'), 기준)) continue;
        if (Number(m.internalDate) > 기점) return true;
      }
    }
  }
  return false;
}

// 반송(12-14 첫 연락): 메일 서버의 배달 실패 알림만 반송이다. 지연 · 임시 실패 안내(아직 다시 보내는 중)는 반송이 아니다
const 반송제목꼴 = /fail|undeliver|not\s+delivered|could\s+not\s+be\s+delivered|returned|rejected|address\s+not\s+found|실패|반송|전송되지|배달되지|주소를 찾을 수 없/i;
const 영구제목꼴 = /permanent|영구/i;
const 임시제목꼴 = /delay|temporar|will\s+retry|retrying|지연|일시적|warning:/i;
// 영구 실패는 「Warning:」 머리가 붙어도 반송이고, 임시 실패나 지연은 제목에 failure가 섞여도 반송이 아니다(12-14 GPT GB9 · 다시 4 · Q16)
export const 반송제목인가 = (s) => {
  const x = String(s ?? '');
  if (!반송제목꼴.test(x)) return false;
  return 영구제목꼴.test(x) || !임시제목꼴.test(x);
};
/**
 * 받는 주소 하나의 반송 조회(읽기 전용) → { ok, bounced, truncated, errors }
 *   읽기 계정마다 from:(mailer-daemon OR postmaster)이고 since 뒤에 왔으며 본문에 그 주소가 든 편지를 찾아, 제목이 배달 실패를 말하면 반송이다.
 *   계정 하나라도 읽지 못했거나 덜 읽었으면 ok: false다(부른 쪽은 보내지 않고 다음에 다시 본다).
 */
export async function 반송조회({ accounts = [], to, since, fetchImpl = globalThis.fetch, now = Date.now() } = {}) {
  const 주소 = String(to ?? '').trim().toLowerCase();
  if (!addressOK(주소)) return { ok: false, bounced: false, truncated: false, errors: [{ account: null, code: 'BAD_ADDRESS' }] };
  const 계정들 = 읽기계정정리(accounts);
  if (!계정들.length) return { ok: false, bounced: false, truncated: false, errors: [{ account: null, code: 'NO_READ_ACCOUNTS' }] };
  // 중계 호출이 끝나기 전에 온 즉시 반송과 서버 사이 시계 차이를 놓치지 않게 2분 앞에서부터 본다(12-14 카본 CB4)
  const 기점 = (Number.isFinite(since) ? since : now - 30 * 86_400_000) - 2 * 60_000;
  const after = Math.floor(기점 / 1000);
  const errors = [];
  let bounced = false, truncated = false;
  for (const a of 계정들) {
    let token;
    try { token = await 접근토큰(fetchImpl, a); } catch (e) { errors.push({ account: a.email, code: e.code || 'TOKEN_FAILED' }); continue; }
    try {
      const r = await 찾기(fetchImpl, token, `from:(mailer-daemon OR postmaster) after:${after} "${주소}"`);
      truncated ||= r.truncated;
      for (const id of r.ids) {
        const m = await 머리읽기(fetchImpl, token, id);
        if (!(Number(m.internalDate) > 기점)) continue;
        if (반송제목인가(머리값(m, 'subject'))) bounced = true;
      }
    } catch (e) { errors.push({ account: a.email, code: e.code || 'READ_FAILED' }); }
  }
  return { ok: !errors.length && !truncated, bounced, truncated, errors };
}

/**
 * 읽기 전용 발송 · 회신 조회 → { results, scanned, errors, accountStatus }
 *   results: { [id]: { sent: [{ account, messageId, threadId, date, to, stage, via }], replies: [{ account, messageId, threadId, date, fromDomain, maskedSubject }] } }
 *   accountStatus: { [email]: { ok, truncated, error } } — truncated(GB12)면 그 계정 결과는 덜 읽힌 것이라 무응답 판정에 쓰지 않는다.
 *   보낸 편지(GB6 · CB2): 수신자 주소가 정확히 같은 대상이 하나라도 있으면 후보를 그 대상들로 먼저 좁힌 뒤(없을 때만 도메인 후보) 영업발송판정을 본다.
 *     그래도 여럿에 걸치면 어느 쪽에도 넣지 않는다(같은 도메인 다른 대상 중복 귀속 · 일반 메일 오인 금지). 오래된 메일부터 보아
 *     스레드로 등록한 단계는 첫 일치 메시지 하나에만 묶는다(GB8). 연락처가 없어도 등록한 messageId · threadId는 직접 읽는다(GB9).
 *   회신 기점(GB5): 그 스레드 안의 확인된 영업 발송(원장 · 이번 회차) 시각의 최솟값뿐 — 없으면 그 스레드 회신 판정은 보류한다.
 *   회신(GB7): 보낸 스레드는 threads API로 스레드 안 모든 메시지를 직접 보고, 발송 뒤 온 것 중 우리 계정이 보낸 것 · 초안 · 자동 회신을 뺀 나머지를 모두 회신으로 본다
 *     (참조로 받은 다른 도메인 담당자의 전체 답장 포함). 스레드 밖은 등록 주소 · 기관 도메인에서 온 이어진 회신 제목만.
 */
export async function 발송회신조회({ accounts = [], targets = [], contacts = {}, ledger = {}, sinceDays = 30, fetchImpl = globalThis.fetch, now = Date.now(), ownAddresses = [] } = {}) {
  const 계정들 = 읽기계정정리(accounts);
  const 우리주소 = new Set([...계정들.map((a) => a.email), ...ownAddresses.map((x) => String(x || '').trim().toLowerCase()).filter(Boolean)]);
  const after = Math.floor((now - Math.max(1, Number(sinceDays) || 30) * 86_400_000) / 1000);
  const 아이디꼴 = /^[A-Za-z0-9_-]{1,64}$/;
  // GB9: 연락처가 비어 있어도 운영자가 messageId · threadId로 등록한 발송이 있으면 그 메시지 · 스레드를 직접 읽는다
  const 직접등록 = (id) => (ledger[id]?.manualSent || []).filter((m) => m && ((m.messageId && 아이디꼴.test(m.messageId)) || (m.threadId && 아이디꼴.test(m.threadId))));
  const 대상들 = targets.map((t) => ({ t, 기준: 대조기준(t, contacts[t.id]), 직접: 직접등록(t.id) }))
    .filter((x) => x.기준.주소들.length || x.기준.도메인들.length || x.직접.length);
  const results = Object.fromEntries(대상들.map(({ t }) => [t.id, { sent: [], replies: [] }]));
  const scanned = [], errors = [], accountStatus = {};
  for (const a of 계정들) {
    let token;
    try { token = await 접근토큰(fetchImpl, a); } catch (e) { errors.push({ account: a.email, code: e.code || 'TOKEN_FAILED' }); accountStatus[a.email] = { ok: false, truncated: false, error: e.code || 'TOKEN_FAILED' }; continue; }
    let truncated = false;
    try {
      // ① 보낸 편지: 대상마다 찾고 한 통씩 한 번만 머리를 읽어 대상을 하나만 정한다
      const 머리표 = new Map();
      const 찾은대상 = new Map(); // messageId → Set(target id)
      const 직접표 = new Map(); // messageId → Set(target id) — 운영자가 id로 등록한 메시지(수신자 대조 없이 정확 후보)
      const 더하기 = (표, mid, tid) => { if (!표.has(mid)) 표.set(mid, new Set()); 표.get(mid).add(tid); };
      for (const { t, 기준, 직접 } of 대상들) {
        if (기준.주소들.length || 기준.도메인들.length) {
          const 묶음 = [...기준.주소들, ...기준.도메인들].join(' OR ');
          const r = await 찾기(fetchImpl, token, `in:sent after:${after} to:(${묶음})`);
          truncated ||= r.truncated;
          for (const id of r.ids) 더하기(찾은대상, id, t.id);
        }
        for (const m of 직접) {
          let 메시지없음 = false; // GA2: 등록한 messageId가 이 편지함에 없다(404)
          if (m.messageId) {
            let h = 머리표.get(m.messageId);
            if (!h) { try { h = await 머리읽기(fetchImpl, token, m.messageId); } catch (e) { if (e?.code === 'HTTP_404') { h = null; 메시지없음 = true; } else throw e; } if (h) 머리표.set(m.messageId, h); }
            // GB2: 직접 등록한 메시지도 실제로 보낸 편지(SENT · DRAFT 아님)일 때만 발송 후보로 본다
            const 라벨 = Array.isArray(h?.labelIds) ? h.labelIds : [];
            if (h && 라벨.includes('SENT') && !라벨.includes('DRAFT')) { 더하기(찾은대상, m.messageId, t.id); 더하기(직접표, m.messageId, t.id); }
          }
          if (m.threadId) {
            // GA2: messageId와 threadId를 함께 등록했는데 messageId가 404면, 스레드의 다른 발송은 수신자(To)가 이 대상의
            //   유효 연락처 주소와 정확히 같을 때만 후보로 본다(유효 연락처가 없으면 스레드 추정 매칭을 하지 않는다)
            const 폴백주소 = m.messageId && 메시지없음 ? (기준.주소들[0] || null) : undefined;
            if (폴백주소 === null) continue;
            // CB5: 직접 등록한 스레드가 이 편지함에 없으면(404) 계정 전체 조회를 깨지 않고 건너뛴다
            let 스레드메시지 = [];
            try { 스레드메시지 = await 스레드읽기(fetchImpl, token, m.threadId); } catch (e) { if (e?.code !== 'HTTP_404') throw e; }
            for (const x of 스레드메시지) {
              if (typeof x?.id !== 'string' || !아이디꼴.test(x.id)) continue;
              const 우리 = (x.labelIds || []).includes('SENT') || 우리주소.has(원본주소(머리값(x, 'from')).toLowerCase());
              if (!우리 || (x.labelIds || []).includes('DRAFT')) continue;
              if (폴백주소 && !받는주소들(머리값(x, 'to')).includes(폴백주소)) continue;
              if (!머리표.has(x.id)) 머리표.set(x.id, { ...x, threadId: x.threadId || m.threadId });
              더하기(찾은대상, x.id, t.id); 더하기(직접표, x.id, t.id);
            }
          }
        }
      }
      for (const id of 찾은대상.keys()) if (!머리표.has(id)) 머리표.set(id, await 머리읽기(fetchImpl, token, id));
      const 대상표 = new Map(대상들.map((x) => [x.t.id, x]));
      const 이번발송 = new Map(); // target id → [sent]
      // GA8: 스레드별 기점 — 그 스레드 안에서 이 대상의 영업 발송으로 확정된 메시지(원장 · 이번 회차)의 가장 이른 시각
      const 스레드원문 = new Map(); // threadId → 메시지들(한 계정 회차에 한 번만 읽는다)
      const 스레드메시지들 = async (th) => {
        if (!스레드원문.has(th)) {
          let 목록 = [];
          try { 목록 = await 스레드읽기(fetchImpl, token, th); } catch (e) { if (e?.code !== 'HTTP_404') throw e; }
          스레드원문.set(th, 목록);
        }
        return 스레드원문.get(th);
      };
      const 확인발송ids = (tid) => {
        const entry = ledger[tid] || {};
        return new Set([...(entry.sentMessageIds || []), ...Object.values(entry.sentStages || {}).map((v) => v?.messageId).filter(Boolean), ...(이번발송.get(tid) || []).map((x) => x.messageId)]);
      };
      const 스레드기점 = async (tid, th) => {
        if (!th || !(ledger[tid]?.sentThreadIds || []).includes(th)) return null;
        const 확인 = 확인발송ids(tid);
        const 시각들 = (ms) => ms.filter((x) => x && 확인.has(x.id)).map((x) => Number(x.internalDate)).filter(Number.isFinite);
        let 본 = 시각들([...머리표.entries()].filter(([, x]) => x?.threadId === th).map(([id, x]) => ({ ...x, id })));
        if (!본.length) 본 = 시각들((await 스레드메시지들(th)).filter((x) => !x?.threadId || x.threadId === th));
        return 본.length ? Math.min(...본) : null;
      };
      const 배정 = new Map(); // target id → Map(stage → messageId) (GB8: 이번 회차에 이미 묶은 단계)
      // 오래된 것부터 본다 — 스레드 등록 단계는 첫 일치 메시지 하나에만 묶인다
      const 차례 = [...찾은대상.keys()].sort((x, y) => (Number(머리표.get(x)?.internalDate) || 0) - (Number(머리표.get(y)?.internalDate) || 0));
      for (const id of 차례) {
        const 대상ids = 찾은대상.get(id);
        const m = 머리표.get(id);
        const 받는이 = [...받는주소들(머리값(m, 'to')), ...받는주소들(머리값(m, 'cc'))];
        const date = new Date(Number(m.internalDate) || now).toISOString();
        const threadId = typeof m.threadId === 'string' ? m.threadId : null;
        // GB6: 먼저 수신자 주소가 정확히 같은 대상(또는 운영자가 id로 등록한 대상)으로 후보를 좁힌 뒤 제목 · 스레드 · 초안 증거를 본다
        const 후보 = [];
        for (const tid of 대상ids) {
          const { 기준 } = 대상표.get(tid);
          const 직접 = Boolean(직접표.get(id)?.has(tid));
          const 정확 = 받는이.find((x) => 기준.주소들.includes(x));
          const 맞은 = 정확 || 받는이.find((x) => 주소맞음(x, 기준)) || (직접 ? (받는이[0] || '') : null);
          if (맞은 == null) continue;
          후보.push({ tid, 정확: Boolean(정확) || 직접, 맞은 });
        }
        const 정확후보 = 후보.filter((x) => x.정확);
        const 풀 = 정확후보.length ? 정확후보 : 후보;
        const 맞음 = [];
        for (const x of 풀) {
          const threadFirstSentAt = await 스레드기점(x.tid, threadId);
          const 판정 = 영업발송판정({ entry: ledger[x.tid] || {}, subject: 머리값(m, 'subject'), threadId, messageId: id, date, assigned: 배정.get(x.tid), threadFirstSentAt });
          if (판정) 맞음.push({ ...x, 판정 });
        }
        if (맞음.length !== 1) continue; // 없거나 여럿에 걸치면 어느 대상에도 넣지 않는다(CB2)
        const g = 맞음[0];
        const s = { account: a.email, messageId: id, threadId, date, to: g.맞은, stage: g.판정.stage, via: g.판정.via };
        results[g.tid].sent.push(s);
        if (!이번발송.has(g.tid)) 이번발송.set(g.tid, []);
        이번발송.get(g.tid).push(s);
        if (s.stage) { if (!배정.has(g.tid)) 배정.set(g.tid, new Map()); if (!배정.get(g.tid).has(s.stage)) 배정.get(g.tid).set(s.stage, id); }
      }
      // ② 회신
      for (const { t, 기준 } of 대상들) {
        const contact = contacts[t.id] || {};
        const entry = ledger[t.id] || {};
        const 이번 = 이번발송.get(t.id) || [];
        // 12-14 첫 연락: 회사 메일 중계로 보낸 단계(sentStages의 channel: 'relay')도 보낸 적이 있는 것이다. Gmail 스레드가 없으니 아래 스레드 밖 길로 찾는다
        const 중계보냄 = Object.values(entry.sentStages || {}).some((v) => v?.channel === 'relay') && Boolean(entry.firstSentAt);
        const 보낸적 = ((entry.sentMessageIds || []).length > 0 && entry.lastSentAt) || 이번.length > 0 || 중계보냄;
        if (!보낸적) continue;
        const 첫발송 = Math.min(...[entry.firstSentAt, ...이번.map((x) => x.date)].map((x) => Date.parse(x || '')).filter(Number.isFinite));
        const 스레드 = [...new Set([...(entry.sentThreadIds || []), ...이번.map((x) => x.threadId).filter(Boolean)])];
        // GB5: 회신 기점은 확인된 영업 발송 메시지의 시각만 쓴다(같은 스레드의 영업 전 일반 발송은 기점이 아니다)
        const 영업발송ids = new Set([...(entry.sentMessageIds || []), ...Object.values(entry.sentStages || {}).map((v) => v?.messageId).filter(Boolean), ...이번.map((x) => x.messageId)]);
        const 본 = new Set();
        const 넣기 = (m, 주소) => {
          if (본.has(m.id)) return;
          본.add(m.id);
          results[t.id].replies.push({ account: a.email, messageId: m.id, threadId: m.threadId || null, date: new Date(Number(m.internalDate) || now).toISOString(), fromDomain: 주소.split('@')[1] || '', maskedSubject: 제목가리기(머리값(m, 'subject')) });
        };
        // 스레드 직접 조회(GB7): 주소 필터 없이, 우리 계정 · 초안 · 자동 회신만 뺀다
        for (const th of 스레드) {
          // GA8: 그 스레드 안 확정된 영업 발송의 가장 이른 시각이 기점이다 — 영업 발송이 없는 스레드는 보류하고, 기점 전의 메일은 회신이 아니다
          const 메시지들 = await 스레드읽기(fetchImpl, token, th);
          const 우리발송시각 = 메시지들.filter((m) => 영업발송ids.has(m.id)).map((m) => Number(m.internalDate)).filter(Number.isFinite);
          if (!우리발송시각.length) continue; // 기점 미정 — 이 스레드의 회신 판정은 보류한다
          const 기점 = Math.min(...우리발송시각);
          for (const m of 메시지들) {
            const from = 머리값(m, 'from');
            const 주소 = 원본주소(from).toLowerCase();
            const 라벨 = m.labelIds || [];
            if (!주소 || 우리주소.has(주소) || 라벨.includes('SENT') || 라벨.includes('DRAFT')) continue;
            if (자동발신자인가(from, 머리값(m, 'auto-submitted'), 기준)) continue;
            if (!(Number(m.internalDate) > 기점)) continue;
            넣기({ ...m, threadId: m.threadId || th }, 주소);
          }
        }
        // 스레드 밖: 등록 주소 · 기관 도메인에서 온 이어진 회신 제목만(대조 기준이 없으면 건너뛴다)
        if (!기준.주소들.length && !기준.도메인들.length) continue;
        const 묶음 = [...기준.주소들, ...기준.도메인들].join(' OR ');
        const 제목들 = 영업제목들(t, contact, entry);
        const r = await 찾기(fetchImpl, token, `from:(${묶음}) after:${after} -in:sent -in:drafts -in:spam -in:trash`);
        truncated ||= r.truncated;
        for (const id of r.ids) {
          if (본.has(id)) continue;
          const m = 머리표.get(id) || await 머리읽기(fetchImpl, token, id);
          머리표.set(id, m);
          if (m.threadId && 스레드.includes(m.threadId)) continue; // 스레드 안은 위에서 이미 봤다
          const from = 머리값(m, 'from');
          const 주소 = 원본주소(from).toLowerCase();
          if (!주소맞음(주소, 기준) || 자동발신자인가(from, 머리값(m, 'auto-submitted'), 기준)) continue;
          if (!(Number(m.internalDate) > 첫발송)) continue;
          const subject = 머리값(m, 'subject');
          if (!(회신제목인가(subject) && 제목들.some((x) => 제목맞음(subject, x)))) continue;
          넣기(m, 주소);
        }
      }
      scanned.push(a.email);
      accountStatus[a.email] = { ok: true, truncated, error: null };
    } catch (e) {
      errors.push({ account: a.email, code: e.code || 'READ_FAILED' });
      accountStatus[a.email] = { ok: false, truncated, error: e.code || 'READ_FAILED' };
    }
  }
  return { results, scanned, errors, accountStatus };
}

/**
 * 첫 연락 직전 확인(12-14 GPT 다시 r3 GA1 · GA2) → { ok, exchanged, errors, accountStatus }
 *   최근 sinceDays일 안에 읽기 계정이 이 곳의 등록 주소로 보낸 메일이나 그 주소에서 받은 메일이 한 통이라도 있으면 exchanged다.
 *   영업발송판정과 달리 일반 메일도 센다 — 원장 동기화 전에 Gmail로 직접 보낸 첫 연락이 있는 곳에 같은 첫 연락이 또 나가지 않게.
 *   기관 도메인은 보지 않는다 — 같은 도메인을 쓰는 다른 곳(실제 원장에 두 도메인 다섯 곳)에 우리가 보낸 첫 연락을 이곳의 주고받음으로 오인하지 않게.
 *   한 통이라도 있는지만 보므로 검색마다 첫 쪽만 읽는다. 계정 하나라도 토큰 · 조회에 실패하면 ok: false다(보내지 않고 미룬다).
 */
export async function 주고받음조회({ accounts = [], target, contact, sinceDays = 30, fetchImpl = globalThis.fetch, now = Date.now() } = {}) {
  const 계정들 = 읽기계정정리(accounts);
  const 주소들 = 대조기준(target, contact).주소들;
  const errors = [], accountStatus = {};
  if (!계정들.length) return { ok: false, exchanged: false, errors: [{ account: null, code: 'NO_READ_ACCOUNTS' }], accountStatus };
  if (!주소들.length) return { ok: false, exchanged: false, errors: [{ account: null, code: 'NO_ADDRESS' }], accountStatus };
  const after = Math.floor((now - Math.max(1, Number(sinceDays) || 30) * 86_400_000) / 1000);
  const 묶음 = 주소들.join(' OR ');
  let exchanged = false;
  for (const a of 계정들) {
    let token;
    try { token = await 접근토큰(fetchImpl, a); } catch (e) {
      errors.push({ account: a.email, code: e.code || 'TOKEN_FAILED' });
      accountStatus[a.email] = { ok: false, truncated: false, error: e.code || 'TOKEN_FAILED' };
      continue;
    }
    try {
      // 받는 사람 칸만이 아니라 참조와 숨은 참조로 넣은 보낸 메일도 본다(12-15 Fable 설계 검토 P3)
      const 보냄 = await 찾기(fetchImpl, token, `in:sent after:${after} {to:(${묶음}) cc:(${묶음}) bcc:(${묶음})}`, 1);
      const 받음 = await 찾기(fetchImpl, token, `from:(${묶음}) after:${after} -in:sent -in:drafts -in:spam -in:trash`, 1);
      if (보냄.ids.length || 받음.ids.length) exchanged = true;
      accountStatus[a.email] = { ok: true, truncated: false, error: null };
    } catch (e) {
      errors.push({ account: a.email, code: e.code || 'READ_FAILED' });
      accountStatus[a.email] = { ok: false, truncated: false, error: e.code || 'READ_FAILED' };
    }
  }
  return { ok: !errors.length, exchanged, errors, accountStatus };
}
