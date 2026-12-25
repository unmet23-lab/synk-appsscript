'use strict';
/**
 * SNS 댓글 자동 소통 — workspace.synk.im 소셜 수신함 클라이언트(2026-12-07).
 * 서버 계약: docs/마케팅/온라인마케팅지도/engagement/company/ social-routes.mjs · social-replies.mjs · social-inbox-provider.mjs · social-marketing.mjs.
 *   - 로그인 POST /api/login {email,password} → 쿠키 synk_company_session + csrfToken. 모든 POST에 Origin과 x-csrf-token.
 *   - 오류 본문은 {error}만 온다(코드 대부분이 빠진다) — HTTP 상태로 가른다.
 *   - reply/send는 시도가 생기면 늘 200 {attempt}다. attempt.status(sent · unknown · failed)를 반드시 본다.
 *   - preview는 2분 안에 send해야 하고, preview가 행 revision을 올릴 수 있어 저장 전에 늘 다시 읽는다.
 *   - reply/quick(12-08)은 preview+send를 한 번에 하는 고속 경로다(같은 attempt 꼴). 구판 서버가 404면 preview+send로 물러난다.
 *   - moderation/delete(12-08)는 남의 스팸 댓글 삭제다. 200 {moderation}(status deleted · already_deleted · failed · unknown),
 *     보호 거절은 409 {code: OWN_COMMENT_PROTECTED · ALREADY_ANSWERED_PROTECTED · ALREADY_DELETED}.
 * 자격 값(이메일 · 비밀번호 · 쿠키)은 오류 글에 싣지 않는다.
 */
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const crypto = require('node:crypto');

const ORIGIN = 'https://workspace.synk.im';
const deepLink = (inboxId) => `${ORIGIN}/?tab=social&section=inbox&inboxId=${encodeURIComponent(inboxId)}`;

function credentialFile(env = process.env) {
  if (env.SYNK_WORKSPACE_CREDENTIAL_FILE) return env.SYNK_WORKSPACE_CREDENTIAL_FILE;
  if (env.CREDENTIALS_DIRECTORY) {
    const f = path.join(env.CREDENTIALS_DIRECTORY, 'workspace.json');
    if (fs.existsSync(f)) return f;
  }
  return null;
}

// PC 수동 점검용: 파일 자격이 없을 때만 Windows 자격 보관소(SYNK/SNS/workspace-automation)에서 읽는다.
// 값은 표준 출력으로만 받아 메모리에서 쓰고, 화면 · 디스크 · 오류 글에 남기지 않는다. 시험 자리(NODE_TEST_CONTEXT)에서는 부르지 않는다.
const WINDOWS_CREDENTIAL = 'SYNK/SNS/workspace-automation';
const CREDENTIAL_SCRIPT = path.join(__dirname, '..', '..', 'sns-자격.ps1');
function readWindowsCredential({ env = process.env, platform = process.platform, spawn = spawnSync } = {}) {
  if (platform !== 'win32' || env.NODE_TEST_CONTEXT) return null;
  const r = spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', CREDENTIAL_SCRIPT, 'get', WINDOWS_CREDENTIAL],
    { encoding: 'utf8', windowsHide: true, maxBuffer: 64 * 1024, timeout: 30_000 });
  if (r && r.status === 3) return null;
  if (!r || r.error || r.status !== 0) throw Object.assign(new Error('Windows 자격 보관소에서 작업실 자격을 읽지 못함(' + (r?.error?.code || r?.status) + ')'), { code: 'CREDENTIAL_UNREADABLE' });
  let v;
  try { v = JSON.parse(String(r.stdout || '').replace(/^﻿/, '')); } catch {
    throw Object.assign(new Error('Windows 자격 보관소의 작업실 자격이 JSON 아님'), { code: 'CREDENTIAL_UNREADABLE' });
  }
  if (!v || typeof v.email !== 'string' || typeof v.password !== 'string' || !v.email.trim() || !v.password) {
    throw Object.assign(new Error('Windows 자격 보관소의 작업실 자격에 이메일 · 비밀번호가 없음'), { code: 'CREDENTIAL_INVALID' });
  }
  return { email: v.email.trim(), password: v.password };
}

function readCredential(env = process.env, deps = {}) {
  const file = credentialFile(env);
  if (!file) return readWindowsCredential({ env, ...deps });
  let v;
  try { v = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^﻿/, '')); } catch (e) {
    throw Object.assign(new Error(`작업실 자격 파일을 읽지 못함(${e.code || 'JSON 아님'})`), { code: 'CREDENTIAL_UNREADABLE' });
  }
  if (!v || typeof v.email !== 'string' || typeof v.password !== 'string' || !v.email.trim() || !v.password) {
    throw Object.assign(new Error('작업실 자격 파일에 이메일 · 비밀번호가 없음'), { code: 'CREDENTIAL_INVALID' });
  }
  return { email: v.email.trim(), password: v.password };
}

const gatewayErrors = new Set([502, 503, 504]);
const networkErrors = new Set(['ECONNRESET', 'ECONNREFUSED', 'EAI_AGAIN', 'EPIPE', 'ENETUNREACH', 'EHOSTUNREACH', 'UND_ERR_SOCKET']);
const timeoutErrors = new Set(['ETIMEDOUT', 'UND_ERR_CONNECT_TIMEOUT', 'UND_ERR_HEADERS_TIMEOUT', 'UND_ERR_BODY_TIMEOUT']);

function transientFetch(error, signal) {
  if (error?.status != null || error?.code === 'LOGIN_NO_SESSION') return null;
  if (signal.reason?.name === 'TimeoutError') return 'timeout';
  if (error?.name === 'AbortError') return null;
  const code = error?.cause?.code ?? error?.code;
  if (error?.name === 'TimeoutError' || timeoutErrors.has(code)) return 'timeout';
  if (networkErrors.has(code)) return 'network';
  // 원인이 있는 fetch failed에는 인증서 오류와 차단한 리디렉션도 포함된다.
  if (!error?.cause && !code && /^(fetch failed|failed to fetch|network( error| failure| down)?|networkerror|socket hang up)$/i.test(error?.message)) {
    return 'network';
  }
  return null;
}

// 로그인 요청만 다시 보낸다. 응답을 받은 뒤의 세션 확인과 게시/댓글 POST는 이 반복문 밖에 둔다.
async function loginResponse(client, { email, password }) {
  const body = JSON.stringify({ email, password });
  const delays = (client.retryDelays ?? [1000, 3000]).slice(0, 2);
  let timeoutRetried = false;
  for (let attempt = 0; ; attempt++) {
    if (attempt) await new Promise(resolve => setTimeout(resolve, delays[attempt - 1]));
    const signal = AbortSignal.timeout(30_000);
    let response;
    try {
      response = await client.fetch(client.base + '/api/login', { method: 'POST', redirect: 'error',
        headers: { 'content-type': 'application/json', origin: client.origin }, body, signal });
    } catch (error) {
      const kind = transientFetch(error, signal);
      if (!kind || attempt >= delays.length || (kind === 'timeout' && timeoutRetried)) throw error;
      if (kind === 'timeout') timeoutRetried = true;
      continue;
    }
    if (!gatewayErrors.has(response.status) || attempt >= delays.length) return response;
    try { await response.body?.cancel?.(); } catch { /* 재시도할 응답은 쓰지 않는다. */ }
  }
}

class WorkspaceClient {
  constructor({ origin = ORIGIN, base = origin, fetchImpl = globalThis.fetch, retryDelays } = {}) {
    this.origin = origin.replace(/\/+$/, ''); this.base = base.replace(/\/+$/, ''); this.fetch = fetchImpl; this.cookie = null; this.csrf = null;
    this.retryDelays = retryDelays;
  }

  async login(credential) {
    const r = await loginResponse(this, credential);
    const data = await r.json().catch(() => ({}));
    if (!r.ok) throw Object.assign(new Error(`작업실 로그인 실패(${r.status})`), { status: r.status, code: 'LOGIN_FAILED' });
    const set = r.headers.getSetCookie ? r.headers.getSetCookie() : [r.headers.get('set-cookie') || ''];
    const cookie = set.map((c) => String(c).split(';')[0]).find((c) => c.startsWith('synk_company_session='));
    if (!cookie || !data?.csrfToken) throw Object.assign(new Error('작업실 로그인 응답에 세션이 없음'), { code: 'LOGIN_NO_SESSION' });
    this.cookie = cookie; this.csrf = data.csrfToken;
    return data.user;
  }

  headers(extra = {}) { return { cookie: this.cookie || '', origin: this.origin, 'x-csrf-token': this.csrf || '', ...extra }; }

  async parse(r, label) {
    const text = await r.text();
    let data = {};
    try { data = text ? JSON.parse(text) : {}; } catch { data = {}; }
    if (!r.ok) throw Object.assign(new Error(`${label} 실패(${r.status})${data.code ? ` ${data.code}` : ''}`), { status: r.status, code: data.code || `HTTP_${r.status}`, data });
    return data;
  }

  async get(p) {
    const r = await this.fetch(`${this.base}${p}`, { headers: this.headers(), redirect: 'error', signal: AbortSignal.timeout(60_000) });
    return this.parse(r, p);
  }

  async post(p, body) {
    const r = await this.fetch(`${this.base}${p}`, { method: 'POST', redirect: 'error', headers: this.headers({ 'content-type': 'application/json' }), body: JSON.stringify(body), signal: AbortSignal.timeout(120_000) });
    return this.parse(r, p);
  }

  getWorkspace() { return this.get('/api/social/workspace'); }
  configureProvider(channelId, enabled) { return this.post('/api/social/inbox/provider/configure', { channelId, enabled: enabled === true }); }
  syncProvider(channelId, { maxPosts = 10, maxComments = 200 } = {}) { return this.post('/api/social/inbox/provider/sync', { channelId, maxPosts, maxComments }); }
  preview(body) { return this.post('/api/social/inbox/reply/preview', body); }
  send(body) { return this.post('/api/social/inbox/reply/send', body); }
  quickReply(body) { return this.post('/api/social/inbox/reply/quick', body); }
  deleteComment(body) { return this.post('/api/social/inbox/moderation/delete', body); }
  recheckDelete(body) { return this.post('/api/social/inbox/moderation/recheck', body); }
  recheck(attemptId) { return this.post('/api/social/inbox/reply/recheck', { attemptId }); }
  updateInbox(id, body) { return this.post(`/api/social/inbox/${encodeURIComponent(id)}`, body); }
}

async function connect({ origin = ORIGIN, fetchImpl, retryDelays, env = process.env, credentialDeps = {} } = {}) {
  const client = new WorkspaceClient({ origin, fetchImpl, retryDelays });
  const cred = readCredential(env, credentialDeps);
  if (!cred) throw Object.assign(new Error('작업실 자격이 없음(SYNK_WORKSPACE_CREDENTIAL_FILE · CREDENTIALS_DIRECTORY/workspace.json · Windows 자격 ' + WINDOWS_CREDENTIAL + ')'), { code: 'NO_CREDENTIAL' });
  await client.login(cred);
  return client;
}

// ───────── 작업실 응답 읽기 ─────────

// 페이스북의 번호 주소(profile.php, people, pages, 숫자뿐인 경로)에는 핸들이 없다. 가짜 핸들을 만들면 이름으로 담당을 찾는 길이 막힌다.
const 핸들of = (url) => {
  if (/facebook\.com\/(?:profile\.php|people\/|pages\/|\d+(?:[/?#]|$))/i.test(String(url || ''))) return null;
  const m = /(?:instagram\.com|tiktok\.com|threads\.net|youtube\.com|facebook\.com|x\.com)\/(@?[\w.-]+)/i.exec(String(url || ''));
  return m ? (m[1].startsWith('@') ? m[1] : `@${m[1]}`) : null;
};

const 프로필정규 = (u) => {
  const s = String(u || '').trim().toLowerCase().replace(/^https?:\/\//, '').replace(/^(?:www|m|mobile|web)\./, '');
  // profile.php는 id가 페이지를 가른다. 쿼리를 떼면 서로 다른 페이지가 한 주소가 되어 남의 핸들을 가져온다.
  // people/이름/번호와 pages/이름/번호도 같은 번호의 페이지다.
  const 번호 = /^facebook\.com\/(?:profile\.php\/?\?(?:[^#]*&)?id=|(?:people|pages)\/[^/?#]+\/)(\d+)/.exec(s);
  return 번호 ? `facebook.com/${번호[1]}` : s.replace(/[?#].*$/, '').replace(/\/+$/, '');
};
/**
 * 채널 → 계정(GB5). 우선순위: ① id(채널 id · accountId) ② 프로필 주소 정규화 일치 ③ 같은 플랫폼에서 그 이름을 가진 계정이 하나뿐일 때만 이름.
 * 이름과 주소를 한 번에 섞어 찾으면 앞쪽 동명 계정이 주소가 맞는 계정을 가로챈다.
 */
function 계정찾기(accounts, c) {
  const list = accounts.filter(Boolean);
  const byId = list.find((a) => a.id && (a.id === c.id || (c.accountId && a.id === c.accountId)));
  if (byId) return byId;
  if (c.url) {
    const u = 프로필정규(c.url);
    const byUrl = list.find((a) => a.canonicalUrl && 프로필정규(a.canonicalUrl) === u && (!a.platform || !c.platform || a.platform === c.platform));
    if (byUrl) return byUrl;
  }
  if (c.name) {
    const same = list.filter((a) => a.platform === c.platform && a.name && a.name === c.name);
    if (same.length === 1) return same[0];
  }
  return null;
}

/** 수집 채널(inboxProvider.channels)에 이름 · 플랫폼 · 핸들을 붙인다 */
function buildChannels(ws) {
  const provider = Array.isArray(ws?.inboxProvider?.channels) ? ws.inboxProvider.channels : [];
  const chans = new Map((Array.isArray(ws?.channels) ? ws.channels : []).map((c) => [c.id, c]));
  const accounts = Array.isArray(ws?.accounts) ? ws.accounts : [];
  const health = new Map((Array.isArray(ws?.inboxHealth?.channels) ? ws.inboxHealth.channels : []).map((h) => [h.channelId, h]));
  const rank = { normal: 0, slow: 1, pause: 2 };
  // 알 수 없는 상위 쓰로틀 단계(미래 서버 확장)는 안전하게 pause로 본다(Fable 5.2 설계 검토).
  const 단계 = (v) => (v == null || v === '' ? 'normal' : rank[v] !== undefined ? v : 'pause');
  return provider.map((p) => {
    const c = chans.get(p.channelId) || {};
    const acct = 계정찾기(accounts, c);
    const h = health.get(p.channelId) || null;
    const pLevel = 단계(p.throttleLevel);
    const hLevel = 단계(h?.throttleLevel);
    const useHealth = rank[hLevel] > rank[pLevel];
    const throttleLevel = useHealth ? hLevel : pLevel;
    const metaUsage = useHealth ? (h?.metaUsage || p.metaUsage || null) : (p.metaUsage || h?.metaUsage || null);
    return {
      id: p.channelId, name: c.name || '', platform: c.platform || '', url: c.url || '',
      // 작업실은 채널 주소를 비우고 연결 계정에만 주소를 두기도 한다(12-25 운영 채널이 모두 그렇다).
      accountUrl: acct?.canonicalUrl || '',
      handle: acct?.handle || 핸들of(c.url) || null, accountId: acct?.id || null,
      enabled: p.enabled === true, canConfigure: p.canConfigure === true, canSync: p.canSync === true, available: p.available === true,
      missingScopes: Array.isArray(p.missingScopes) ? p.missingScopes : [], mode: p.mode || null,
      errorCode: p.errorCode || null, replyMode: p.replyMode || null,
      healthCanReply: h?.canReply, healthMissingScopes: h?.missingScopes || [],
      metaUsage,
      throttleLevel,
      metaAppGroup: h?.metaAppGroup || p.metaAppGroup || null,
    };
  });
}

/** 게시물 주소 비교용 정규화: 프로토콜 · www. · m. · 쿼리 · 해시 · 끝 / 를 뗀다 */
const 주소정규 = (u) => String(u || '').trim().toLowerCase()
  .replace(/^https?:\/\//, '').replace(/^(www\.|m\.)/, '').replace(/[?#].*$/, '').replace(/\/+$/, '');
/** Facebook 게시물을 가르는 쿼리(fbid · id · story_fbid · v)만 정렬해 남긴다 — utm_* · fbclid 같은 추적 쿼리는 버린다(GB9 · Fable 설계 검토) */
const FB_ID_PARAMS = ['fbid', 'id', 'story_fbid', 'v'];
function facebook식별쿼리(raw) {
  let q;
  try { q = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`).searchParams; } catch { return ''; }
  const kept = FB_ID_PARAMS.filter((k) => q.get(k)).map((k) => `${k}=${q.get(k)}`);
  return kept.length ? `?${kept.join('&')}` : '';
}
/** 주소의 같은 게시물 열쇠: 인스타 짧은코드 · 유튜브 영상 id(v= · youtu.be · shorts), Facebook은 식별 쿼리 보존, Threads는 threads.net 호스트로 통일, 없으면 정규화 주소 */
function 게시물열쇠(u) {
  const raw = String(u || '').trim();
  if (!raw) return '';
  const ig = /instagram\.com\/(?:[\w.-]+\/)?(?:p|reel|reels|tv)\/([\w-]+)/i.exec(raw);
  if (ig) return `ig:${ig[1]}`;
  const yt = /[?&]v=([\w-]{6,})/.exec(raw) || /youtu\.be\/([\w-]{6,})/i.exec(raw) || /youtube\.com\/(?:shorts|embed|live)\/([\w-]{6,})/i.exec(raw);
  if (yt && /youtu/i.test(raw)) return `yt:${yt[1]}`;
  if (/(^|[./])facebook\.com\//i.test(raw)) return `${주소정규(raw)}${facebook식별쿼리(raw)}`;
  // Threads는 threads.com · threads.net 두 도메인이 같은 게시물을 가리킨다 — threads.net으로 맞춘다.
  // 게시물 짧은 코드(/post/ABC123)는 대소문자를 가르므로 주소정규(전체 소문자화)를 타기 전에 원본에서 읽는다.
  // 호스트 · @핸들 · post 경로 낱말만 소문자로 맞추고 짧은 코드는 그대로 둔다.
  const th = /^(?:https?:\/\/)?(?:www\.|m\.)?threads\.(?:com|net)\/([^?#]*)/i.exec(raw);
  if (th) {
    const 경로 = th[1].replace(/\/+$/, '');
    const 글 = /^@([^/]+)\/post\/([^/]+)((?:\/.*)?)$/i.exec(경로);
    if (글) return `threads.net/@${글[1].toLowerCase()}/post/${글[2]}${글[3].toLowerCase()}`;
    return `threads.net/${경로.toLowerCase()}`.replace(/\/$/, '');
  }
  return 주소정규(raw);
}
const postUrlKey = 게시물열쇠;

/**
 * 댓글 행의 공개 게시물 제목 · 본문. ws.posts[].title은 제작 내부 메모라 넘기지 않고,
 * 채널 판(variants)의 공개 제목 · 본문만 싣는다.
 */
const AMBIGUOUS_JOB = Symbol('ambiguous_job');
function postIndex(ws) {
  const posts = new Map((Array.isArray(ws?.posts) ? ws.posts : []).filter((x) => x && x.id).map((x) => [x.id, x]));
  const byUrl = new Map();
  const jobByUrl = new Map();
  const jobByNativeId = new Map();
  const jobByPostChannel = new Map();
  // GC3: 공개 주소(publicationUrl)가 비어 있어도 게시물 ID(providerId)나 원고 연결(postId)이 있는 발행 완료 작업은 모두 인덱싱한다.
  const jobs = (Array.isArray(ws?.jobs) ? ws.jobs : []).filter((j) => j && (j.postId || (j.status === 'published' && (j.publicationUrl || j.providerId))));
  // published를 먼저 넣어 같은 주소 · 게시물 ID면 게시된 작업이 이긴다
  jobs.sort((a, b) => (a.status === 'published' ? 0 : 1) - (b.status === 'published' ? 0 : 1));
  for (const j of jobs) {
    const k = j.publicationUrl ? 게시물열쇠(j.publicationUrl) : '';
    if (k && j.postId && !byUrl.has(k)) byUrl.set(k, j.postId);
    if (j.status !== 'published') continue;
    if (k && !jobByUrl.has(k)) jobByUrl.set(k, j);
    const nid = typeof j.providerId === 'string' ? j.providerId.trim() : '';
    if (nid) {
      const nk = `${j.channelId || ''}|${nid}`;
      if (!jobByNativeId.has(nk)) jobByNativeId.set(nk, j);
    }
    if (j.postId) {
      const pc = `${j.postId}|${j.channelId || ''}`;
      // 같은 원고 · 같은 채널에 발행 완료 작업이 둘 이상이면 모호하므로 postId+channelId 폴백을 쓰지 않는다(Fable 5.2 설계 검토).
      if (!jobByPostChannel.has(pc)) jobByPostChannel.set(pc, j);
      else if (jobByPostChannel.get(pc) !== j) jobByPostChannel.set(pc, AMBIGUOUS_JOB);
    }
  }
  return { posts, byUrl, jobByUrl, jobByNativeId, jobByPostChannel };
}
function 일반객체인가(value) {
  return value != null && typeof value === 'object' && [Object.prototype, null].includes(Object.getPrototypeOf(value));
}
/** 발행 완료 작업의 공개 스냅샷(서버 jobView의 handoff = 발행 당시 제목, 본문과 요청 게시물 표시) */
function 공개스냅샷(job) {
  const h = job && job.status === 'published' && job.handoff && typeof job.handoff === 'object' ? job.handoff : null;
  if (!h) return null;
  const title = String(h.title || ''), text = String(h.text || '');
  const nameRequestPost = typeof h.nameRequestPost === 'boolean' ? h.nameRequestPost : null;
  const dateRequestPost = typeof h.dateRequestPost === 'boolean' ? h.dateRequestPost : null;
  const koreanNamePost = typeof h.koreanNamePost === 'boolean' ? h.koreanNamePost : null;
  const birthdayKoreanNameTable = 일반객체인가(h.birthdayKoreanNameTable) ? h.birthdayKoreanNameTable : null;
  return title.trim() || text.trim() || nameRequestPost !== null || dateRequestPost !== null || koreanNamePost !== null || birthdayKoreanNameTable
    ? { title, text, nameRequestPost, dateRequestPost, koreanNamePost, birthdayKoreanNameTable } : null;
}
function publicPost(r, idx) {
  let post = r.postId ? idx.posts.get(r.postId) : null;
  const rowUrlKey = r.url ? 게시물열쇠(r.url) : '';
  if (!post && rowUrlKey) { const pid = idx.byUrl.get(rowUrlKey); if (pid) post = idx.posts.get(pid) || null; }
  let title = '', text = '';
  // 게시된 그 판의 공개 스냅샷이 있으면 편집 중인 최신 초안(ws.posts)보다 먼저 쓴다(GB4 · GC3 · Fable 5.2 설계 검토).
  // 매칭 순서: ① 공개 주소(publicationUrl) ② 같은 채널의 게시물 ID(providerId === nativePostId) ③ 단일 발행 작업(postId|channelId, 주소·ID 충돌 없을 때만).
  const nid = typeof r.nativePostId === 'string' ? r.nativePostId.trim() : '';
  let job = (rowUrlKey && idx.jobByUrl.get(rowUrlKey))
    || (nid && idx.jobByNativeId.get(`${r.channelId || ''}|${nid}`))
    || null;
  if (!job && post) {
    const pcJob = idx.jobByPostChannel.get(`${post.id}|${r.channelId || ''}`) || null;
    if (pcJob && pcJob !== AMBIGUOUS_JOB) {
      const jobUrlKey = pcJob.publicationUrl ? 게시물열쇠(pcJob.publicationUrl) : '';
      const jobNid = typeof pcJob.providerId === 'string' ? pcJob.providerId.trim() : '';
      const urlConflict = Boolean(rowUrlKey && jobUrlKey && rowUrlKey !== jobUrlKey);
      const nidConflict = Boolean(nid && jobNid && nid !== jobNid);
      if (!urlConflict && !nidConflict) job = pcJob;
    }
  }
  if (!post && job?.postId) post = idx.posts.get(job.postId) || null;
  const hasHandoff = Boolean(job && job.status === 'published' && job.handoff && typeof job.handoff === 'object');
  const snap = 공개스냅샷(job);
  const vs = Array.isArray(post?.variants) ? post.variants.filter(Boolean) : [];
  const chId = job?.channelId || r.channelId || '';
  const channelVariant = vs.find((x) => x.channelId && x.channelId === chId) || null;
  // GA1 · GB4: 발행 완료 작업에 handoff 스냅샷 객체가 있으면 발행 당시 고정된 본문(빈 캡션 포함)만 쓰고
  // 사후 수정된 초안(post.variants/body)을 과거 게시물에 소급 적용하지 않는다. handoff가 아예 없는 구판 작업이나 미매칭 행만 post 폴백.
  if (hasHandoff) {
    const snapTitle = String(job.handoff.title || '');
    const 판제목 = String(channelVariant?.title || '').trim();
    title = channelVariant && 판제목 && snapTitle.trim() === 판제목 ? snapTitle : '';
    text = String(job.handoff.text || '');
  } else if (post) {
    if (vs.length) {
      const v = vs.find((x) => x.channelId && x.channelId === r.channelId) || vs.find((x) => String(x.title || '').trim() || String(x.text || '').trim()) || null;
      if (v) { title = String(v.title || ''); text = String(v.text || post.body || ''); } else text = String(post.body || '');
    } else text = String(post.body || '');
  }
  // GB4 · Fable 5.2 P1-2: 발행 완료 작업(job)을 찾았을 때만 그 발행 스냅샷/contentSummary의 고정 플래그를 쓴다.
  // 발행 작업이 없는 행에는 나중에 바뀔 수 있는 초안의 표시를 소급 적용하지 않는다.
  const flags = {};
  for (const key of ['nameRequestPost', 'dateRequestPost', 'koreanNamePost']) {
    const value = snap?.[key] ?? job?.contentSummary?.[key];
    if (typeof value === 'boolean') flags[key] = value;
  }
  const table = snap?.birthdayKoreanNameTable ?? job?.contentSummary?.birthdayKoreanNameTable;
  if (일반객체인가(table)) flags.birthdayKoreanNameTable = table;
  return { id: r.nativePostId || null, postId: r.postId || '', url: r.url || '', title, text, ...flags };
}

/** 수신함 행(API로 모은 댓글만) → 내부 꼴 */
function normalizeRows(ws) {
  const idx = postIndex(ws);
  const replies = new Map((Array.isArray(ws?.replies?.items) ? ws.replies.items : []).map((x) => [x.inboxId, x]));
  return (Array.isArray(ws?.inbox) ? ws.inbox : [])
    .filter((r) => r && r.kind === 'comment' && /^api:/.test(String(r.source || '')))
    .map((r) => {
      const perm = replies.get(r.id) || null;
      const st = r.inboxReplyState || {};
      return {
        id: r.id, revision: r.revision, status: r.status, channelId: r.channelId,
        lang: r.lang ?? r.language, triageRevision: r.triageRevision,
        platform: String(r.source).slice(4), sourceAccountId: r.sourceAccountId || null, externalId: r.externalId,
        parentExternalId: r.parentExternalId || null, author: r.author || '', text: r.text || '',
        createdAt: r.remoteCreatedAt || null, updatedAt: r.updatedAt || null,
        post: publicPost(r, idx), contentTruncated: r.contentTruncated === true,
        isAccountReply: st.isAccountReply === true || r.isAccountReply === true,
        // 서버가 원댓글 작성자 id로 가린 자기 댓글(고정 댓글 포함, 2026-12-07). 없으면 핸들 대조로 가른다.
        isOwnComment: r.isOwnComment === true, authorExternalId: typeof r.authorExternalId === 'string' ? r.authorExternalId : null,
        autoTriage: r.autoTriage && typeof r.autoTriage === 'object' ? r.autoTriage : null,
        deleted: r.deleted === true,
        outboundSent: r.outboundSent === true, alreadyAnswered: st.alreadyAnswered === true || r.alreadyAnswered === true,
        externalReplyEvidence: r.externalReplyEvidence || null, replyPermission: perm, replyDraft: r.replyDraft || '',
      };
    });
}

/**
 * 토큰 · 권한이 확인된 꺼진 채널만 한 번 켠다(수동 --계정켜기 전용). 이름은 예전 그대로 둔다.
 * 꺼져 있지만 준비된 채널은 작업실이 available: false, errorCode: 'NOT_ENABLED'로 준다.
 * NOT_CONNECTED · SCOPES_REQUIRED · AUTH_REQUIRED 채널은 켜지 않는다. YouTube는 collect_only(읽기 전용 수집)로 켠다.
 * Threads는 Instagram · Facebook처럼 점검(inboxHealth)이 답장 불가(canReply false)라고 하지 않을 때만 켠다.
 * 이미 켜진 채널에는 configure를 다시 부르지 않는다 — 진행(progress)이 초기화된다.
 */
async function enableReadyMetaChannels(client, ws, { log = () => {}, channelId = null } = {}) {
  const out = [];
  // --채널을 주면 그 채널만 켠다(GC3)
  for (const ch of buildChannels(ws).filter((c) => !channelId || c.id === channelId)) {
    if (ch.enabled) continue;
    const ready = ch.canConfigure && !ch.missingScopes.length && (ch.errorCode === 'NOT_ENABLED' || (ch.available && !ch.errorCode))
      && ((['instagram', 'facebook', 'threads'].includes(ch.platform) && ch.healthCanReply !== false) || ch.platform === 'youtube');
    if (!ready) { out.push({ channelId: ch.id, enabled: false, reason: 'not_ready' }); continue; }
    try {
      await client.configureProvider(ch.id, true);
      out.push({ channelId: ch.id, enabled: true });
      log(`수집 켬: ${ch.name || ch.id}`);
    } catch (e) { out.push({ channelId: ch.id, enabled: false, reason: e.code || 'error' }); }
  }
  return out;
}

/**
 * 수신함 행의 자동 분류 메타(autoTriage). 서버(social-marketing.mjs saveInbox)의 검증 규칙에 맞춰 자르고 거른다.
 * state: auto_replied · needs_human · hold · ignored · dm_owned · spam_deleted · spam_suspect
 */
const TRIAGE_STATES = new Set(['auto_replied', 'needs_human', 'hold', 'ignored', 'dm_owned', 'spam_deleted', 'spam_suspect']);
const 글자 = (v, max) => String(v == null ? '' : v).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim().slice(0, max);
function triageMeta(input, now = new Date()) {
  if (!input || typeof input !== 'object' || !TRIAGE_STATES.has(input.state)) return null;
  const category = 글자(input.category, 60), personaId = 글자(input.personaId, 100);
  return {
    state: input.state, reasonKo: 글자(input.reasonKo, 500), commentKo: 글자(input.commentKo, 2000),
    category: /^[a-z0-9_-]{1,60}$/.test(category) ? category : '', personaId: /^[A-Za-z0-9._:-]{1,100}$/.test(personaId) ? personaId : '',
    updatedAt: new Date(now).toISOString(),
  };
}

async function latestRow(client, inboxId) {
  const ws = await client.getWorkspace();
  return { ws, row: (Array.isArray(ws?.inbox) ? ws.inbox : []).find((r) => r.id === inboxId) || null };
}

/** 보낸 행을 resolved로 — 최신 revision을 다시 읽어 쓰고, 409면 한 번 더 읽어 다시 쓴다. */
async function markResolved(client, inboxId, { autoTriage = null } = {}) {
  const triage = triageMeta(autoTriage);
  for (let i = 0; i < 2; i += 1) {
    const { row } = await latestRow(client, inboxId);
    if (!row) return { saved: false, reason: 'row_missing' };
    if (row.status === 'resolved' && (!triage || row.autoTriage?.state === triage.state)) return { saved: true, already: true };
    // 담당자가 상태를 바꿨으면(assigned 등) resolved로 덮어쓰지 않는다 — 분류 메타만 남기고 물러난다(GB3)
    const humanStatus = row.status && !['open', 'resolved'].includes(row.status);
    if (humanStatus && (!triage || row.autoTriage?.state === triage.state)) return { saved: false, reason: 'human_status_changed' };
    const body = humanStatus ? { revision: row.revision, autoTriage: triage } : { revision: row.revision, status: 'resolved', ...(triage ? { autoTriage: triage } : {}) };
    try { await client.updateInbox(inboxId, body); return humanStatus ? { saved: false, reason: 'human_status_changed', triageSaved: true } : { saved: true }; } catch (e) {
      if (e.status !== 409) return { saved: false, reason: e.code || 'error' };
    }
  }
  return { saved: false, reason: 'conflict' };
}

/** 200 응답 · 4xx/5xx 예외 객체에서 공통 스로틀 · 로컬 한도 메타데이터를 한 곳에서 추출한다(Fable 5.2 설계 검토). */
function 응답메타(src) {
  if (!src || typeof src !== 'object') return {};
  const d = src.data && typeof src.data === 'object' ? src.data : null;
  const metaThrottle = src.metaThrottle || d?.metaThrottle || null;
  const localCooldown = src.localCooldown === true || d?.localCooldown === true;
  const localBudgetLimit = src.localBudgetLimit === true || d?.localBudgetLimit === true;
  const budgetScope = typeof src.budgetScope === 'string' && src.budgetScope ? src.budgetScope : (typeof d?.budgetScope === 'string' && d.budgetScope ? d.budgetScope : null);
  return {
    ...(metaThrottle ? { metaThrottle } : {}),
    ...(localCooldown ? { localCooldown: true } : {}),
    ...(localBudgetLimit ? { localBudgetLimit: true } : {}),
    ...(budgetScope ? { budgetScope } : {}),
  };
}

/** 보낸 attempt → 결과(sent면 최신 revision으로 resolved 저장) */
async function attempt결과(client, row, attempt, attemptId, autoTriage, res = null) {
  const extra = 응답메타(res);
  if (attempt?.status === 'sent') {
    let resolved;
    try { resolved = await markResolved(client, row.id, { autoTriage: autoTriage ? { ...autoTriage, state: 'auto_replied' } : null }); } catch (e) { resolved = { saved: false, reason: e.code || 'error' }; }
    return { outcome: 'sent', remoteReplyId: attempt.remoteReplyId || null, attemptId: attempt.id || attemptId, resolved, ...extra };
  }
  if (attempt?.status === 'failed') return { outcome: 'failed', errorCode: attempt.errorCode || 'FAILED', message: attempt.message || null, attemptId: attempt.id || attemptId, ...extra };
  return { outcome: 'unknown', attemptId: attempt?.id || attemptId, ...extra };
}
/**
 * 시도가 생기기 전 거절(409 · 429 등 4xx)만 보내지 않은 것이다. 응답을 못 받았거나 5xx는 결과를 모른다.
 * 다만 서버가 본문에 preAttempt: true를 실어 보낸 5xx(reply/quick의 사전 GET이 SNS 503 등으로 실패)는 시도 기록도 POST도 없다고
 * 서버가 보증한 것이다 — unknown으로 두면 recheck가 영영 REPLY_NOT_FOUND로 실패하므로 failed로 적는다(GB7).
 * preAttempt 표시가 없는 5xx(프록시 502 · 네트워크 끊김)는 그대로 unknown — 중복 전송을 막는다.
 */
function 보내기오류(e, attemptId) {
  const extra = 응답메타(e);
  if (e.preAttempt === true || e.data?.preAttempt === true) return { outcome: 'failed', errorCode: e.code || `HTTP_${e.status || 502}`, httpStatus: e.status || null, attemptId, preAttempt: true, ...extra };
  if (e.status && e.status >= 400 && e.status < 500) return { outcome: 'failed', errorCode: e.code || `HTTP_${e.status}`, httpStatus: e.status, attemptId, preAttempt: true, ...extra };
  return { outcome: 'unknown', attemptId, reason: e.code || 'no_response', ...extra };
}

/**
 * 답글 안전 전송.
 *   useQuick(기본)이고 client.quickReply가 있으면: idempotencyKey를 먼저 만들고 → onBeforeSend({ attemptId })로 원장에 sending을 적은 뒤
 *     → reply/quick 한 번(서버가 검증 · 기존 답글 확인 · POST를 한 번에, 같은 attempt 꼴). 구판 서버가 404면 아래 preview → send로 물러난다.
 *   아니면 preview → (onBeforeSend) → send → attempt.status 확인.
 *   sent → 최신 revision으로 resolved 저장 · { outcome: 'sent', remoteReplyId, attemptId }
 *   unknown(또는 응답을 못 받음) → { outcome: 'unknown', attemptId } — 절대 다시 보내지 않는다
 *   failed → { outcome: 'failed', errorCode, attemptId }
 *   preview 단계 실패 · onBeforeSend가 { abort } → { outcome: 'not_sent', reason }
 *   deadlineAt(ISO, 선택)은 reply/quick · preview · send(GE8, Threads 컨테이너 발행 전까지)에 넘겨 서버가 검증 중 · POST 직전까지 창 마감을 본다. 409 REPLY_WINDOW_EXPIRED면
 *     { outcome: 'not_sent', reason: 'older_than_window' }(POST 없음 · 시도 기록 없음)(GC6)
 */
async function sendReplySafely(client, row, text, { onBeforeSend = async () => {}, autoTriage = null, useQuick = true, deadlineAt = null } = {}) {
  const ack = row.replyPermission?.observedReplyAcknowledgmentKey;
  if (useQuick && row.platform !== 'threads' && typeof client.quickReply === 'function') {
    const idempotencyKey = crypto.randomUUID();
    const pre = await onBeforeSend({ attemptId: idempotencyKey });
    if (pre && pre.abort) return { outcome: 'not_sent', reason: pre.abort };
    let quickRes = null;
    let 구판 = false;
    try {
      quickRes = await client.quickReply({ inboxId: row.id, revision: row.revision, text, idempotencyKey, ...(ack ? { observedReplyAcknowledgmentKey: ack } : {}), ...(deadlineAt ? { deadlineAt } : {}) });
    } catch (e) {
      // 서버가 검증하는 동안 답장 창이 닫혔다 — POST 없이 거절됐다(GC6)
      if (e.status === 409 && e.code === 'REPLY_WINDOW_EXPIRED') return { outcome: 'not_sent', reason: 'older_than_window', ...응답메타(e) };
      // 404(reply/quick 없는 구판 서버) 또는 409 QUICK_REPLY_UNSUPPORTED(Threads 등)는 시도 전 거절 — preview → send로 물러난다
      if (e.status === 404 || (e.status === 409 && e.code === 'QUICK_REPLY_UNSUPPORTED')) 구판 = true; else return 보내기오류(e, idempotencyKey);
    }
    if (!구판) return attempt결과(client, row, quickRes?.attempt, idempotencyKey, autoTriage, quickRes);
  }
  let pv;
  try {
    const body = { inboxId: row.id, revision: row.revision, text, ...(deadlineAt ? { deadlineAt } : {}) };
    if (ack) body.observedReplyAcknowledgmentKey = ack;
    pv = await client.preview(body);
  } catch (e) {
    // GE8 — preview에서 이미 답장 창이 지났다(POST · 시도 기록 없음)
    if (e.status === 409 && e.code === 'REPLY_WINDOW_EXPIRED') return { outcome: 'not_sent', reason: 'older_than_window', ...응답메타(e) };
    return { outcome: 'not_sent', reason: e.code || 'preview_failed', status: e.status || null, ...응답메타(e) };
  }
  const pvMeta = 응답메타(pv);
  const attemptId = pv?.idempotencyKey;
  if (!pv?.preview?.id || !pv.confirmationToken || !attemptId) return { outcome: 'not_sent', reason: 'preview_incomplete', ...pvMeta };
  // preview가 오래 걸려 창(72시간)을 넘기는 등 보내면 안 되게 됐으면 onBeforeSend가 { abort }로 멈춘다 — sending 기록 · send 없음(GA19)
  const pre = await onBeforeSend({ attemptId });
  if (pre && pre.abort) return { outcome: 'not_sent', reason: pre.abort, ...pvMeta };
  let sendRes = null;
  try {
    sendRes = await client.send({ previewId: pv.preview.id, confirmationToken: pv.confirmationToken, idempotencyKey: attemptId, ...(deadlineAt ? { deadlineAt } : {}) });
  } catch (e) {
    // GE8 — 서버가 발행(threads_publish) 전에 창 마감을 넘겨 멈췄다 — 게시되지 않았다
    if (e.status === 409 && e.code === 'REPLY_WINDOW_EXPIRED') return { outcome: 'not_sent', reason: 'older_than_window', ...pvMeta, ...응답메타(e) };
    return { ...pvMeta, ...보내기오류(e, attemptId) };
  }
  const mergedMeta = { ...pvMeta, ...응답메타(sendRes) };
  const attempt = sendRes?.attempt;
  if (attempt?.status === 'failed' && attempt?.errorCode === 'REPLY_WINDOW_EXPIRED') return { outcome: 'not_sent', reason: 'older_than_window', ...mergedMeta };
  return attempt결과(client, row, attempt, attemptId, autoTriage, mergedMeta);
}

/**
 * 남의 스팸 · 광고 댓글을 SNS에서 지운다(12-08). 서버가 자기 댓글 · 이미 답한 댓글을 막고, 감사 원장에 원문을 남기며 수신함 행을 spam_deleted로 바꾼다.
 * → { outcome: 'deleted' | 'already_deleted' | 'protected' | 'failed' | 'unknown', attemptId, errorCode?, message?, httpStatus?, preAttempt? }
 * 삭제는 다시 해도 안전하다(서버가 원격에서 이미 없으면 already_deleted로 마감) — unknown은 다음 회차에 다시 해도 된다.
 */
async function deleteSpamSafely(client, row, { reason = '', idempotencyKey = crypto.randomUUID(), recheckOnly = false, onBeforeDelete = async () => {} } = {}) {
  const attemptId = idempotencyKey;
  const fn = recheckOnly ? client.recheckDelete : client.deleteComment;
  if (typeof fn !== 'function') return { outcome: 'failed', errorCode: recheckOnly ? 'DELETE_RECHECK_UNSUPPORTED' : 'DELETE_UNSUPPORTED', attemptId, preAttempt: true };
  const pre = await onBeforeDelete({ attemptId });
  if (pre && pre.abort) return { outcome: 'failed', errorCode: `ABORTED:${pre.abort}`, attemptId, preAttempt: true };
  let res = null;
  try {
    res = await fn.call(client, { inboxId: row.id, revision: row.revision, reason: String(reason || '').slice(0, 500), idempotencyKey: attemptId });
  } catch (e) {
    const extra = 응답메타(e);
    if (e.status === 409 && /_PROTECTED$/.test(String(e.code || ''))) return { outcome: 'protected', errorCode: e.code, attemptId, httpStatus: 409, ...extra };
    if (e.status === 409 && e.code === 'ALREADY_DELETED') return { outcome: 'already_deleted', errorCode: e.code, attemptId, ...extra };
    if (e.status && e.status >= 400 && e.status < 500) return { outcome: 'failed', errorCode: e.code || `HTTP_${e.status}`, httpStatus: e.status, attemptId, preAttempt: true, ...extra };
    return { outcome: 'unknown', errorCode: e.code || 'no_response', attemptId, ...extra };
  }
  const m = res?.moderation;
  const extra = 응답메타(res);
  const id = m?.id || attemptId;
  if (m?.status === 'deleted' || m?.status === 'already_deleted') return { outcome: m.status, attemptId: id, deletedAt: m.deletedAt || null, ...extra };
  if (m?.status === 'failed') return { outcome: 'failed', errorCode: m.errorCode || 'DELETE_FAILED', message: m.message || null, attemptId: id, ...extra };
  return { outcome: 'unknown', errorCode: m?.errorCode || null, attemptId: id, ...extra };
}

/**
 * 에스컬레이션 · hold 초안을 수신함 행의 replyDraft에 저장한다. 사람이 이미 초안을 쓰거나 처리했으면 덮어쓰지 않는다.
 * 409면 한 번 다시 읽어, 아직 열려 있고 초안이 비어 있을 때만 다시 쓴다.
 */
async function saveEscalationOrHoldDraft(client, inboxId, replyDraft, { knownRevision = null, autoTriage = null } = {}) {
  const draft = String(replyDraft || '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim().slice(0, 10_000);
  const triage = triageMeta(autoTriage);
  if (!draft && !triage) return { saved: false, reason: 'empty_draft' };
  for (let i = 0; i < 2; i += 1) {
    const { row } = await latestRow(client, inboxId);
    if (!row) return { saved: false, reason: 'row_missing' };
    if (row.status === 'resolved' || row.outboundSent === true) return { saved: false, reason: 'already_handled' };
    // GE6 — 최신 행이 이미 사람 확인(needs_human)이면 그보다 낮은 자동 분류(spam_suspect · hold …)로 덮어쓰지 않는다(오래된 판정의 위험 분류 덮어쓰기 금지)
    if (row.autoTriage?.state === 'needs_human' && triage && triage.state !== 'needs_human') return { saved: false, reason: 'already_needs_human' };
    // 초안을 쓸지: 비어 있으면 쓰고, 사람이 쓴 다른 초안이 있으면 그대로 둔다(분류 메타만 남긴다).
    const human = Boolean(draft && row.replyDraft && row.replyDraft.trim() && row.replyDraft.trim() !== draft);
    const sameDraft = Boolean(draft && row.replyDraft && row.replyDraft.trim() === draft);
    const writeDraft = Boolean(draft) && !human && !sameDraft;
    const writeTriage = Boolean(triage) && (row.autoTriage?.state !== triage.state || row.autoTriage?.category !== triage.category);
    if (human && !writeTriage) return { saved: false, reason: 'human_draft_exists' };
    if (!writeDraft && !writeTriage) return sameDraft ? { saved: true, already: true } : { saved: false, reason: 'nothing_to_save' };
    // 처음 읽은 뒤 사람이 행 상태를 바꿨으면(revision이 움직이고 open이 아님) 409 재시도 회차에도 덮어쓰지 않고 물러난다(GC11)
    if (knownRevision !== null && row.revision !== knownRevision && row.status !== 'open') return { saved: false, reason: 'human_changed' };
    const body = { revision: row.revision, ...(writeDraft ? { replyDraft: draft } : {}), ...(writeTriage ? { autoTriage: triage } : {}) };
    try {
      await client.updateInbox(inboxId, body);
      if (human) return { saved: false, reason: 'human_draft_exists', triageSaved: true };
      return writeDraft ? { saved: true, triageSaved: writeTriage } : sameDraft ? { saved: true, already: true, triageSaved: true } : { saved: false, reason: 'triage_only', triageSaved: true };
    } catch (e) {
      if (e.status !== 409) return { saved: false, reason: e.code || 'error' };
    }
  }
  return { saved: false, reason: 'conflict' };
}

module.exports = { ORIGIN, latestRow, deepLink, postUrlKey, credentialFile, readCredential, readWindowsCredential, WINDOWS_CREDENTIAL, triageMeta, WorkspaceClient, loginResponse, connect, buildChannels, normalizeRows, enableReadyMetaChannels, markResolved, sendReplySafely, deleteSpamSafely, saveEscalationOrHoldDraft, TRIAGE_STATES };
