'use strict';
// 솔리오 「커뮤니티」의 서버 길(Supabase Edge Function community-*). main만 부른다(설계: docs/디자인/솔리오_추가기능_20261130/커뮤니티_사람멘토_설계.md 1.2 · 1.4 · 1.5).
// - 주소는 고정 하나다(SYNK_COMMUNITY_API_BASE는 시험용으로 https나 이 PC 주소만 받는다). 쿠키를 보내지 않고(credentials omit), 이동을 따르지 않는다(redirect error).
// - 쓰기는 지금 로그인한 SYNK ID의 access token으로만 한다. 토큰을 받는 앞뒤로 같은 로그인(id · generation)인지 보고, 다르면 보내지 않는다(solio-feedback.cjs와 같은 길).
// - 공개 읽기(readFeed · readPost)는 로그인하지 않아도 된다. 로그인했으면 토큰을 붙여 내 공감과 내 글 표시를 함께 받는다.
// - 로그인한 채 보낸 모든 요청(myPosts · 쓰기 포함)은 답을 받은 뒤 다시 로그인(id · generation)을 보고, 그사이 로그아웃하거나 바뀌었으면 답 본문을 버리고 ACCOUNT_CHANGED만 돌려준다.
// - 글 · 댓글 · 신고 메모 · 이의 내용은 보내기 전에 여기서도 커뮤니티 공용 검사기로 다시 본다. 비밀값이면 서버에 묻지 않고 바로 SECRET_DETECTED로 돌려주고,
//   개인정보와 내 컴퓨터 사용자 이름은 ●●●로 가린 글만 보낸다(화면이 무엇을 건네든).
// - 토큰과 서버의 원본 오류는 화면에 돌려주지도 기록하지도 않는다.
const { scanPost, scanText } = require('./solio-community-scanner.cjs');

const COMMUNITY_API_BASE = 'https://qiwxeddwwnzkwalpsuty.supabase.co/functions/v1';
const COMMUNITY_WEB_URL = 'https://synk.im/solio/community/';
const ENDPOINTS = Object.freeze({
  read: 'community-read', post: 'community-post', editPost: 'community-edit-post', comment: 'community-comment', accept: 'community-accept',
  react: 'community-react', appeal: 'community-appeal', report: 'community-report', myPosts: 'community-my-posts', remove: 'community-delete',
});
const BOARDS = Object.freeze(['cases', 'qna', 'rules']);
const SORTS = Object.freeze(['latest', 'reactions', 'unanswered']);
const TARGETS = Object.freeze(['post', 'comment']);
// 서버(SYNK-talk/lib/solio-community-server.js) REPORT_REASONS · META_KEYS와 같다
const REPORT_REASONS = Object.freeze(['spam', 'pii', 'abuse', 'copyright', 'illegal', 'other']);
const META_KEYS = Object.freeze(['industry', 'feature', 'department', 'before', 'after', 'ruleSource', 'fileName']);
const ERROR_CODES = Object.freeze(['SIGN_IN_REQUIRED', 'SANCTIONED', 'RATE_LIMIT', 'SECRET_DETECTED', 'DUPLICATE', 'VALUE', 'NOT_OWNER', 'NOT_EDITABLE', 'NOT_FOUND',
  'NOT_ELIGIBLE', 'ALREADY_APPEALED', 'ALREADY_REPORTED', 'NOT_DELETABLE', 'NETWORK', 'SERVER', 'UNKNOWN']);
// 서버(SYNK-talk/lib/solio-community-server.js)의 칸 길이와 같다. meta 한 칸은 서버(500)보다 짧게 둔다
const LIMITS = Object.freeze({ title: 120, body: 20000, comment: 5000, meta: 200, q: 100, note: 500, appeal: 2000, page: 1000, pageSize: 50 });
const MAX_BYTES = 1048576, MAX_TOKEN = 16384, TIMEOUT_MS = 15000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CONTROL = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g;

/* 시험이 주입한 주소는 https이거나 이 PC(127.0.0.1 · localhost)여야 한다. 그 밖은 고정 주소로 돌린다 */
function resolveApiBase(value) {
  if (typeof value !== 'string' || !value) return COMMUNITY_API_BASE;
  try {
    const u = new URL(value);
    const local = u.protocol === 'http:' && ['127.0.0.1', 'localhost', '[::1]'].includes(u.hostname);
    if ((u.protocol !== 'https:' && !local) || u.username || u.password || u.search || u.hash) return COMMUNITY_API_BASE;
    return u.href.replace(/\/+$/, '');
  } catch { return COMMUNITY_API_BASE; }
}

/** 서버 오류 꼴 { ok:false, error:{ code, secretKinds?, until?, retryAfterSec? } }의 code를 앱 오류 낱말 하나로 바꾼다. 서버 안쪽 사정(AUTH_UNAVAILABLE · STORAGE)은 SERVER로 묶는다 */
function mapError(status, body) {
  const raw = body?.error?.code;
  const code = typeof raw === 'string' ? raw : '';
  if (ERROR_CODES.includes(code)) return code;
  if (code === 'AUTH_UNAVAILABLE' || code === 'STORAGE') return 'SERVER';
  if (status === 401) return 'SIGN_IN_REQUIRED';
  if (status === 404) return 'NOT_FOUND';
  if (status === 429) return 'RATE_LIMIT';
  if (status >= 500) return 'SERVER';
  if (status === 400 || status === 413 || status === 422) return 'VALUE';
  return 'UNKNOWN';
}

const clean = (v, max) => {
  // 서버처럼 유니코드 글자(코드포인트) 수로 잰다
  if (typeof v !== 'string' || v.length > max * 2 || [...v].length > max) return null;
  return v.replace(/\r\n?/g, '\n').replace(CONTROL, '').trim();
};
// 서버는 글 · 댓글 번호를 UUID로만 받는다
const idOf = v => (typeof v === 'string' && UUID.test(v) ? v.toLowerCase() : null);
const target = input => {
  const t = input && typeof input === 'object' ? input : {};
  const id = idOf(t.targetId);
  return TARGETS.includes(t.targetType) && id ? { targetType: t.targetType, targetId: id } : null;
};
// 서버 meta 꼴(SYNK-talk meta()): 글, 글 목록(20개, 한 줄 200자), 참거짓, 숫자(절댓값 10억 미만). 글을 고칠 때 전과 후 같은 목록 칸도 그대로 보낸다
function metaOf(raw) {
  if (raw == null) return {};
  if (typeof raw !== 'object' || Array.isArray(raw)) return null;
  const out = {};
  for (const [k, v] of Object.entries(raw)) {
    if (!META_KEYS.includes(k) || v == null || v === '') continue;
    if (typeof v === 'boolean') { out[k] = v; continue; }
    if (typeof v === 'number') { if (!Number.isFinite(v) || Math.abs(v) >= 1e9) return null; out[k] = v; continue; }
    if (Array.isArray(v)) {
      if (v.length > 20 || !v.every(x => typeof x === 'string')) return null;
      const items = v.map(x => clean(x, LIMITS.meta));
      if (items.some(x => x === null)) return null;
      out[k] = items;
      continue;
    }
    const s = clean(v, LIMITS.meta);
    if (s === null) return null;
    if (s) out[k] = s;
  }
  if (Buffer.byteLength(JSON.stringify(out), 'utf8') > 4096) return null;
  return out;
}
/* 글 묶음을 다시 만들고 검사한다. 비밀값이면 SECRET_DETECTED, 빈칸 · 너무 긴 칸이면 VALUE, 아니면 가린 글 */
function postInput(input) {
  const v = input && typeof input === 'object' ? input : {};
  const title = clean(v.title, LIMITS.title), body = clean(v.body, LIMITS.body), meta = metaOf(v.meta);
  if (!title || !body || meta === null) return { code: 'VALUE' };
  const scan = scanPost({ title, body, meta });
  if (scan.blocked) return { code: 'SECRET_DETECTED' };
  return { value: { title: scan.masked.title, body: scan.masked.body, meta: scan.masked.meta }, masked: scan.maskTotal > 0 };
}
function textInput(raw, max, { optional = false } = {}) {
  if (optional && (raw == null || raw === '')) return { value: '' };
  const s = clean(raw, max);
  if (!s) return { code: 'VALUE' };
  const scan = scanText(s);
  if (scan.blocked) return { code: 'SECRET_DETECTED' };
  return { value: scan.masked };
}

async function readLimited(response) {
  const body = response && response.body;
  if (!body || typeof body[Symbol.asyncIterator] !== 'function') return typeof response?.text === 'function' ? String(await response.text()).slice(0, MAX_BYTES) : '';
  const chunks = []; let size = 0;
  for await (const chunk of body) { const b = Buffer.from(chunk); size += b.length; if (size > MAX_BYTES) throw new Error('SIZE'); chunks.push(b); }
  return Buffer.concat(chunks).toString('utf8');
}

/* current(): 지금 로그인 {id, generation} 또는 null. openExternal(url): 기본 브라우저로 연다 */
function createSolioCommunity({ current, getAccessToken, fetcher, apikey = '', apiBase, openExternal, timeoutMs = TIMEOUT_MS, webUrl = COMMUNITY_WEB_URL } = {}) {
  const base = resolveApiBase(apiBase);
  const live = () => { try { const c = typeof current === 'function' ? current() : null; return c && typeof c.id === 'string' && c.id ? c : null; } catch { return null; } };
  const same = (a, b) => !!a && !!b && a.id === b.id && a.generation === b.generation;
  const failed = (error, code) => ({ ok: false, code: error?.retryable === true ? 'NETWORK' : code });
  let writing = false;

  /* 지금 로그인의 토큰을 받는다. 받는 앞뒤 로그인이 같아야 한다. need가 아니면 로그인하지 않은 상태를 그대로 손님으로 둔다 */
  async function tokenFor(need) {
    if (typeof getAccessToken !== 'function') return need ? { ok: false, code: 'SIGN_IN_REQUIRED' } : { ok: true, token: null, who: null };
    // 멈춘 로그인을 푸는 데만 한 번 부른다. 보낼 토큰은 로그인을 확인한 뒤에 다시 받는다(solio-feedback.cjs GA1)
    if (!live() && need) { try { await getAccessToken(); } catch (error) { return failed(error, 'SIGN_IN_REQUIRED'); } }
    const before = live();
    if (!before) return need ? { ok: false, code: 'SIGN_IN_REQUIRED' } : { ok: true, token: null, who: null };
    let token;
    try { token = await getAccessToken(); } catch (error) { return need ? failed(error, 'SIGN_IN_REQUIRED') : { ok: true, token: null, who: null }; }
    if (typeof token !== 'string' || !token || token.length > MAX_TOKEN || /\s/.test(token)) return need ? { ok: false, code: 'SIGN_IN_REQUIRED' } : { ok: true, token: null, who: null };
    const after = live();
    if (!same(before, after)) return { ok: false, code: 'ACCOUNT_CHANGED' };
    return { ok: true, token, who: before };
  }

  async function request(name, { method = 'POST', payload = null, query = null, need = true } = {}) {
    if (typeof fetcher !== 'function') return { ok: false, code: 'NETWORK' };
    const auth = await tokenFor(need);
    if (!auth.ok) return auth;
    const headers = { Accept: 'application/json' };
    if (apikey) headers.apikey = apikey;
    if (auth.token) headers.Authorization = 'Bearer ' + auth.token;
    let url = base + '/' + ENDPOINTS[name];
    if (query) { const qs = new URLSearchParams(Object.entries(query).filter(([, v]) => v != null && v !== '').map(([k, v]) => [k, String(v)])).toString(); if (qs) url += '?' + qs; }
    const init = { method, headers, redirect: 'error', credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(timeoutMs) };
    if (method === 'POST') { headers['Content-Type'] = 'application/json'; init.body = JSON.stringify(payload || {}); }
    let response, text;
    try { response = await fetcher(url, init); text = await readLimited(response); } catch { return { ok: false, code: 'NETWORK' }; }
    let data = null;
    try { data = text ? JSON.parse(text) : null; } catch { data = null; }
    // 로그인한 채 받은 답(공개 읽기의 내 공감 · 내 글, 그리고 모든 인증 요청)은 받는 사이 로그아웃하거나 계정이 바뀌었으면 본문을 버린다
    if ((need || auth.who) && !same(auth.who, live())) return { ok: false, code: 'ACCOUNT_CHANGED' };
    if (!response.ok || !data || typeof data !== 'object' || data.ok === false) return { ok: false, code: mapError(response.ok ? 400 : response.status, data) };
    const { ok: _ok, ...rest } = data;
    return { ok: true, signedIn: !!auth.who, ...rest };
  }
  /* 쓰기는 한 번에 하나만 보낸다 */
  async function write(work) {
    if (writing) return { ok: false, code: 'BUSY' };
    writing = true;
    try { return await work(); } finally { writing = false; }
  }

  const actions = {
    readFeed(input) {
      const v = input && typeof input === 'object' ? input : {};
      const board = v.board == null || v.board === 'all' || v.board === '' ? null : v.board;
      if (board !== null && !BOARDS.includes(board)) return { ok: false, code: 'VALUE' };
      const sort = v.sort == null || v.sort === '' ? 'latest' : v.sort;
      if (!SORTS.includes(sort)) return { ok: false, code: 'VALUE' };
      const q = v.q == null ? '' : clean(v.q, LIMITS.q);
      if (q === null) return { ok: false, code: 'VALUE' };
      // 서버 계약: GET community-read?board&sort&q&page&pageSize. page는 1부터, pageSize는 1~50(빼면 서버 기본 20)
      const page = v.page == null || v.page === '' ? null : v.page;
      if (page !== null && !(Number.isInteger(page) && page >= 1 && page <= LIMITS.page)) return { ok: false, code: 'VALUE' };
      const pageSize = v.pageSize == null || v.pageSize === '' ? null : v.pageSize;
      if (pageSize !== null && !(Number.isInteger(pageSize) && pageSize >= 1 && pageSize <= LIMITS.pageSize)) return { ok: false, code: 'VALUE' };
      return request('read', { method: 'GET', need: false, query: { board, sort, q, page, pageSize } });
    },
    readPost(postId) {
      const id = idOf(postId);
      return id ? request('read', { method: 'GET', need: false, query: { postId: id } }) : { ok: false, code: 'VALUE' };
    },
    createPost(input) {
      const board = input && typeof input === 'object' ? input.board : null;
      if (!BOARDS.includes(board)) return { ok: false, code: 'VALUE' };
      const p = postInput(input);
      if (p.code) return { ok: false, code: p.code };
      return write(async () => { const r = await request('post', { payload: { board, ...p.value } }); return r.ok ? { ...r, masked: r.masked === true || p.masked } : r; });
    },
    editPost(input) {
      const postId = idOf(input?.postId);
      if (!postId) return { ok: false, code: 'VALUE' };
      const p = postInput(input);
      if (p.code) return { ok: false, code: p.code };
      return write(async () => { const r = await request('editPost', { payload: { postId, ...p.value } }); return r.ok ? { ...r, masked: r.masked === true || p.masked } : r; });
    },
    createComment(input) {
      const postId = idOf(input?.postId);
      if (!postId) return { ok: false, code: 'VALUE' };
      const t = textInput(input?.body, LIMITS.comment);
      if (t.code) return { ok: false, code: t.code };
      return write(() => request('comment', { payload: { postId, body: t.value } }));
    },
    acceptComment(commentId) {
      const id = idOf(commentId);
      return id ? write(() => request('accept', { payload: { commentId: id } })) : { ok: false, code: 'VALUE' };
    },
    toggleReact(input) {
      const t = target(input);
      return t ? write(() => request('react', { payload: t })) : { ok: false, code: 'VALUE' };
    },
    report(input) {
      const t = target(input);
      if (!t || !REPORT_REASONS.includes(input?.reason)) return { ok: false, code: 'VALUE' };
      const note = textInput(input?.note, LIMITS.note, { optional: true });
      if (note.code) return { ok: false, code: note.code };
      return write(() => request('report', { payload: note.value ? { ...t, reason: input.reason, note: note.value } : { ...t, reason: input.reason } }));
    },
    deleteOwn(input) {
      const t = target(input);
      return t ? write(() => request('remove', { payload: t })) : { ok: false, code: 'VALUE' };
    },
    myPosts() { return request('myPosts', { payload: {} }); },
    appeal(input) {
      const t = target(input);
      if (!t) return { ok: false, code: 'VALUE' };
      const reason = textInput(input?.reason, LIMITS.appeal);
      if (reason.code) return { ok: false, code: reason.code };
      return write(() => request('appeal', { payload: { ...t, reason: reason.value } }));
    },
    /* 웹 커뮤니티를 기본 브라우저로 연다. 글 번호는 UUID 꼴만 붙인다 */
    async openWeb(postId) {
      let url = webUrl;
      if (postId != null && postId !== '') {
        if (typeof postId !== 'string' || !UUID.test(postId)) return { ok: false, code: 'VALUE' };
        url += '?post=' + postId.toLowerCase();
      }
      if (typeof openExternal !== 'function') return { ok: false, code: 'OPEN_FAILED' };
      try { await openExternal(url); return { ok: true }; } catch { return { ok: false, code: 'OPEN_FAILED' }; }
    },
  };
  const ACTIONS = Object.freeze(Object.keys(actions));
  /* IPC 한 길: 정해진 낱말만 받는다 */
  async function call(action, input) {
    if (typeof action !== 'string' || !ACTIONS.includes(action)) return { ok: false, code: 'VALUE' };
    try { return await actions[action](input); } catch { return { ok: false, code: 'UNKNOWN' }; }
  }
  return { call, ...actions, apiBase: base };
}

const COMMUNITY_ACTIONS = Object.freeze(['readFeed', 'readPost', 'createPost', 'editPost', 'createComment', 'acceptComment', 'toggleReact', 'report', 'deleteOwn', 'myPosts', 'appeal', 'openWeb']);
module.exports = { createSolioCommunity, mapError, resolveApiBase, COMMUNITY_API_BASE, COMMUNITY_WEB_URL, COMMUNITY_ACTIONS, ENDPOINTS, BOARDS, SORTS, REPORT_REASONS, META_KEYS, LIMITS };
