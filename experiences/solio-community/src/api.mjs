// 커뮤니티 서버 함수(Supabase Edge Function) 호출. 화면은 이 열 개 함수만 부른다.
// 계약의 정본은 SYNK-talk/lib/solio-community-server.js다. 요청 · 응답 칸 이름을 그대로 쓰고, 화면 모델 변환은 이 파일 안에서만 한다.

export const ENDPOINTS = Object.freeze({
  read: 'community-read',
  post: 'community-post',
  editPost: 'community-edit-post',
  comment: 'community-comment',
  accept: 'community-accept',
  react: 'community-react',
  appeal: 'community-appeal',
  report: 'community-report',
  myPosts: 'community-my-posts',
  remove: 'community-delete',
});

/** 로그인해야 하는 함수. 손님 상태에서는 서버에 보내기 전에 로그인 안내로 돌린다. */
export const SIGN_IN_ENDPOINTS = new Set(['post', 'editPost', 'comment', 'accept', 'react', 'appeal', 'report', 'myPosts', 'remove']);

export const ERROR_MESSAGES = Object.freeze({
  SIGN_IN_REQUIRED: 'SYNK ID로 로그인하면 이어서 할 수 있습니다.',
  ACCOUNT_CHANGED: '그사이 로그인한 계정이 바뀌어 보내지 않았습니다. 지금 계정으로 다시 해 주세요.',
  SANCTIONED: '지금은 글과 댓글을 쓸 수 없는 계정입니다. 읽기는 그대로 하실 수 있습니다.',
  RATE_LIMIT: '짧은 시간에 너무 많이 보냈습니다. 잠시 뒤에 다시 해 주세요.',
  SECRET_DETECTED: '비밀번호나 로그인 키로 보이는 글자가 있어 올리지 않았습니다. 그 부분을 지운 뒤 다시 올려 주세요.',
  DUPLICATE: '같은 글이 이미 올라가 있습니다.',
  VALUE: '빈칸이나 너무 긴 칸이 있습니다. 제목과 본문을 확인해 주세요.',
  NOT_OWNER: '내가 쓴 글이나 댓글에서만 할 수 있습니다.',
  NOT_EDITABLE: '검토 중이거나 지운 글은 고칠 수 없습니다.',
  NOT_FOUND: '글을 찾지 못했습니다. 지워졌거나 검토 중일 수 있습니다.',
  NOT_ELIGIBLE: '이의 신청은 운영자가 지운 날부터 30일 안에만 할 수 있습니다.',
  ALREADY_APPEALED: '이 글은 이미 이의 신청을 보냈습니다.',
  ALREADY_REPORTED: '이미 신고한 글입니다. 운영자가 확인하고 있습니다.',
  NOT_DELETABLE: '검토 중이거나 이미 지운 글은 지울 수 없습니다.',
  NETWORK: '인터넷 연결을 확인하지 못했습니다. 잠시 뒤 다시 시도해 주세요.',
  SERVER: '서버가 잠시 답하지 않습니다. 잠시 뒤 다시 시도해 주세요.',
  UNKNOWN: '알 수 없는 문제로 처리하지 못했습니다. 잠시 뒤 다시 시도해 주세요.',
});

export class CommunityError extends Error {
  constructor(code, { status = 0, detail } = {}) {
    super(code);
    this.name = 'CommunityError';
    this.code = Object.hasOwn(ERROR_MESSAGES, code) ? code : 'UNKNOWN';
    this.status = status;
    this.detail = detail;
    this.userMessage = ERROR_MESSAGES[this.code];
  }
}

/** 서버 안쪽 사정을 알리는 코드. 화면에는 「서버가 잠시 답하지 않습니다」로 보인다. */
const SERVER_CODES = new Set(['AUTH_UNAVAILABLE', 'STORAGE']);

/** HTTP 상태와 서버 오류 꼴 { ok:false, error:{ code, secretKinds?, until?, retryAfterSec? } }을 화면 오류 코드로 바꾼다. */
export function mapError(status, body) {
  const error = body && typeof body.error === 'object' && body.error !== null ? body.error : null;
  const code = typeof error?.code === 'string' ? error.code : '';
  const detail = error ? Object.fromEntries(['secretKinds', 'until', 'retryAfterSec'].filter(k => Object.hasOwn(error, k)).map(k => [k, error[k]])) : undefined;
  if (Object.hasOwn(ERROR_MESSAGES, code)) return new CommunityError(code, { status, detail });
  if (SERVER_CODES.has(code)) return new CommunityError('SERVER', { status });
  if (status === 401) return new CommunityError('SIGN_IN_REQUIRED', { status });
  if (status === 404) return new CommunityError('NOT_FOUND', { status });
  if (status === 429) return new CommunityError('RATE_LIMIT', { status });
  if (status >= 500) return new CommunityError('SERVER', { status });
  if (status === 400 || status === 413 || status === 415 || status === 422) return new CommunityError('VALUE', { status });
  return new CommunityError('UNKNOWN', { status });
}

// ── 서버 답 → 화면 모델 ──
// 서버 칸(boardSlug · bodyExcerpt · myReacted · isAuthor · acceptedCommentId)은 그대로 두고, 화면이 읽는 짧은 이름(board · excerpt · reacted · mine · answered)을 곁에 붙인다.
export function toPost(p) {
  if (!p || typeof p !== 'object') return null;
  return { ...p, board: p.boardSlug ?? null, excerpt: p.bodyExcerpt ?? '', reacted: p.myReacted === true, mine: p.isAuthor === true, answered: Boolean(p.acceptedCommentId) };
}
export function toComment(c) {
  return { ...c, reacted: c.myReacted === true, mine: c.isAuthor === true, accepted: c.accepted === true };
}
export function toFeed(reply) {
  const page = Number.isInteger(reply.page) ? reply.page : 1;
  const items = (Array.isArray(reply.posts) ? reply.posts : []).map(toPost).filter(Boolean);
  return { boards: Array.isArray(reply.boards) ? reply.boards : [], items, page, pageSize: reply.pageSize, hasMore: reply.hasMore === true,
    nextPage: reply.hasMore === true ? page + 1 : null, viewer: reply.viewer ?? null };
}
export function toDetail(reply) {
  return { post: toPost(reply.post), comments: (Array.isArray(reply.comments) ? reply.comments : []).map(toComment), viewer: reply.viewer ?? null };
}

export const PAGE_SIZE = 20;
const SORT_IDS = ['latest', 'reactions', 'unanswered'];

export function createCommunityApi({ apiBase, apikey, auth, fetcher = globalThis.fetch, timeoutMs = 12000 }) {
  const base = String(apiBase).replace(/\/+$/, '');
  /** 서버 계약: community-read는 GET(쿼리), community-my-posts는 GET · POST, 나머지는 POST(JSON). */
  /** owner: 이 요청을 보내려는 계정 ID. 로그인이 필요한 요청은 주지 않으면 호출하는 순간의 계정을 붙잡아, 토큰을 받는 사이 계정이 바뀌면 보내지 않는다. */
  async function call(name, payload = {}, { method = 'POST', query = null, owner } = {}) {
    const endpoint = ENDPOINTS[name];
    if (!endpoint) throw new CommunityError('UNKNOWN');
    const expected = SIGN_IN_ENDPOINTS.has(name) ? (owner ?? auth?.userId ?? undefined) : undefined;
    let token = null;
    try { token = (await auth?.accessToken?.(expected)) ?? null; }
    catch (error) {
      if (error?.message === 'ACCOUNT_CHANGED') throw new CommunityError('ACCOUNT_CHANGED');
      token = null;
    }
    if (SIGN_IN_ENDPOINTS.has(name) && !token) throw new CommunityError('SIGN_IN_REQUIRED');
    const headers = { apikey };
    if (method === 'POST') headers['Content-Type'] = 'application/json';
    if (token) headers.Authorization = 'Bearer ' + token;
    let url = base + '/' + endpoint;
    if (query) {
      const qs = new URLSearchParams(Object.entries(query).filter(([, v]) => v !== undefined && v !== null && v !== '').map(([k, v]) => [k, String(v)])).toString();
      if (qs) url += '?' + qs;
    }
    let res;
    try {
      res = await fetcher(url, {
        method, headers, ...(method === 'POST' ? { body: JSON.stringify(payload) } : {}), cache: 'no-store', credentials: 'omit',
        redirect: 'error', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(timeoutMs),
      });
    } catch {
      throw new CommunityError('NETWORK');
    }
    const body = await res.json().catch(() => null);
    if (!res.ok || !body || body.ok !== true) throw mapError(res.ok ? 400 : res.status, body);
    return body;
  }
  return {
    call,
    /** 목록: {board, sort, q, page, pageSize} → {items, page, hasMore, nextPage, boards, viewer}. 글 하나: {postId} → {post, comments, viewer}. */
    async read({ postId, board, sort, q, page, pageSize } = {}) {
      if (postId) return toDetail(await call('read', null, { method: 'GET', query: { postId } }));
      const query = {
        board: ['cases', 'qna', 'rules'].includes(board) ? board : 'all',
        sort: SORT_IDS.includes(sort) ? sort : 'latest',
        q: typeof q === 'string' ? q.trim() : undefined,
        page: Number.isInteger(page) && page > 1 ? page : undefined,
        pageSize: Number.isInteger(pageSize) ? pageSize : PAGE_SIZE,
      };
      return toFeed(await call('read', null, { method: 'GET', query }));
    },
    // 쓰기와 내 글 요청은 두 번째 인자 { owner }로 창을 연 계정 ID를 받는다. 다른 계정의 토큰으로는 절대 보내지 않는다.
    post: ({ board, title, body, meta }, { owner } = {}) => call('post', meta ? { board, title, body, meta } : { board, title, body }, { owner }),
    editPost: ({ postId, title, body, meta }, { owner } = {}) => call('editPost', meta ? { postId, title, body, meta } : { postId, title, body }, { owner }),
    comment: ({ postId, body }, { owner } = {}) => call('comment', { postId, body }, { owner }),
    accept: ({ commentId }, { owner } = {}) => call('accept', { commentId }, { owner }),
    react: ({ targetType, targetId }, { owner } = {}) => call('react', { targetType, targetId }, { owner }),
    appeal: ({ targetType, targetId, reason }, { owner } = {}) => call('appeal', { targetType, targetId, reason }, { owner }),
    report: ({ targetType, targetId, reason, note }, { owner } = {}) => call('report', note ? { targetType, targetId, reason, note } : { targetType, targetId, reason }, { owner }),
    /** 내가 쓴 글과 댓글: {items:[{targetType, id, state, blind_reason, created_at, deleted_at, appealed}]}. 본문은 오지 않는다. */
    myPosts: ({ owner } = {}) => call('myPosts', {}, { owner }),
    remove: ({ targetType, targetId }, { owner } = {}) => call('remove', { targetType, targetId }, { owner }),
  };
}
