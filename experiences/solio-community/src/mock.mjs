// 오프라인 QA와 자동 시험용 흉내 서버. fetch와 같은 모양이라 api.mjs의 실제 경로를 그대로 지난다.
// 요청 · 응답 · 오류 꼴은 정본 서버(SYNK-talk/lib/solio-community-server.js)와 같다. read는 GET 쿼리, 나머지는 POST JSON이다.
// 주소 예: ?mock=1&mockUser=me&mockFail=read  (read 첫 호출만 실패)
//         ?mockFail=post:SANCTIONED:always  ?mockEmpty=1  ?mockDelay=800
//         ?mockPending=1  (새 계정 링크 글처럼 쓰기 응답에 pendingReview:true, 글은 검토 중으로 둔다)
//         ?mockBlind=1    (신고하면 바로 숨김 blinded:true)
import { scanCommunityContent } from './scanner.mjs';
import { ENDPOINTS } from './api.mjs';

const HOUR = 3600_000, DAY = 24 * HOUR;
const BOARDS = ['cases', 'qna', 'rules'];
const REPORT_REASONS = ['spam', 'pii', 'abuse', 'copyright', 'illegal', 'other'];
const byName = Object.fromEntries(Object.entries(ENDPOINTS).map(([k, v]) => [v, k]));

export function parseMockOptions(search) {
  const p = new URLSearchParams(search);
  const fail = {};
  for (const raw of p.getAll('mockFail')) {
    const [name, code = 'SERVER', mode = 'once'] = raw.split(':');
    fail[name] = { code, always: mode === 'always' || code === 'always' };
    if (code === 'always') fail[name].code = 'SERVER';
  }
  return { user: p.get('mockUser') === 'me' ? 'mock-me' : null, fail, empty: p.get('mockEmpty') === '1', delayMs: Math.min(Number(p.get('mockDelay')) || 0, 10000),
    pending: p.get('mockPending') === '1', blind: p.get('mockBlind') === '1' };
}

function seed(now) {
  const t = h => new Date(now - h * HOUR).toISOString();
  const posts = [
    { id: 'p1', board: 'cases', title: '예약 문의 답장을 AI 직원에게 맡기고 저녁 시간이 생겼습니다', body: '작은 미용실을 혼자 하고 있습니다. 밤마다 예약 문의 답장에 한 시간씩 쓰다가 자동 답장 말투 규칙을 정해 맡겼습니다.\n\n전에는 손님이 기다리다 다른 곳으로 가는 일이 잦았는데, 지금은 10분 안에 첫 답이 나갑니다.\n\n한 줄 팁: 가격과 휴무일은 규칙 맨 위에 적어 두면 틀리지 않습니다.', meta: { industry: '미용', feature: '자동 답장', before: '하루 한 시간 답장', after: '10분 안에 첫 답' }, author: 'u1', authorName: '단발머리 원장', state: 'visible', createdAt: t(3), reactions: ['u2', 'u3', 'u4', 'u5', 'u6', 'u7'] },
    { id: 'p2', board: 'qna', title: '자동 답장이 존댓말과 반말을 섞어 씁니다', body: '카페를 합니다. 손님이 반말로 물으면 AI 직원도 가끔 반말로 답합니다. 규칙에 「항상 존댓말」을 넣었는데도 그렇습니다.\n\n시도한 것: 규칙 맨 아래에 한 줄 추가', meta: { industry: '카페', feature: '자동 답장' }, author: 'mock-me', authorName: '나', state: 'visible', createdAt: t(5), reactions: ['u1'] },
    { id: 'p3', board: 'rules', title: '음식점 리뷰 답글 말투 규칙', body: '```\n# 리뷰 답글 규칙\n- 손님 이름 대신 「손님」이라고 부른다.\n- 불만 리뷰에는 사과 한 문장, 바로잡은 일 한 문장, 다시 오시라는 말 한 문장만 쓴다.\n- 할인이나 보상은 약속하지 않는다.\n```\n\n쓰는 법: 솔리오 앱의 직원 규칙 화면에 붙여 넣고 가게 이름만 바꾸세요.', meta: { industry: '음식점', feature: '부서 규칙', department: '손님 응대' }, author: 'u2', authorName: '국밥집 사장', state: 'visible', createdAt: t(9), reactions: ['u1', 'u3', 'u4', 'u5', 'u6', 'u7', 'u8', 'u9', 'mock-me'] },
    { id: 'p4', board: 'qna', title: '사업계획서 심사 점수가 매번 조금씩 다릅니다', body: '같은 계획서를 두 번 넣었더니 점수가 3점 차이가 났습니다. 원래 그런가요?', meta: { industry: '1인 사업', feature: '사업계획서' }, author: 'u3', authorName: '창업 준비생', state: 'visible', createdAt: t(20), reactions: [] },
    { id: 'p5', board: 'cases', title: '학원 상담 기록 정리를 맡겨 학부모 연락이 빨라졌습니다', body: '상담이 끝나면 메모만 남기고 정리는 AI 직원에게 맡깁니다. 다음 날 아침에 학부모 연락 목록이 정리되어 있어 놓치는 집이 없어졌습니다.', meta: { industry: '학원과 교육', feature: '예약 작업' }, author: 'u4', authorName: '수학 학원 원장', state: 'visible', createdAt: t(30), reactions: ['u1', 'u2'] },
    { id: 'p6', board: 'rules', title: '쇼핑몰 교환 문의 지시문', body: '교환 문의가 오면 주문 번호를 먼저 묻고, 받은 날부터 7일이 지났는지 확인한 뒤 안내하라는 지시문입니다.\n\n```\n주문 번호를 먼저 물어 주세요.\n받은 날부터 7일 안이면 교환 방법을 안내해 주세요.\n7일이 지났으면 정중히 어렵다고 말씀해 주세요.\n```', meta: { industry: '쇼핑몰', feature: '자동 답장', department: '고객 지원' }, author: 'u5', authorName: '옷가게 대표', state: 'visible', createdAt: t(50), reactions: ['u2', 'u3', 'u4'] },
    { id: 'p7', board: 'qna', title: '홈페이지 제작에서 메뉴 사진 순서를 바꿀 수 있나요?', body: '만든 홈페이지에서 메뉴 사진 순서를 바꾸고 싶습니다.', meta: { industry: '음식점', feature: '홈페이지 제작' }, author: 'u6', authorName: '분식집 사장', state: 'visible', createdAt: t(70), reactions: ['u7'] },
    { id: 'p8', board: 'cases', title: '경쟁 가게 가격 변화를 매주 받아 봅니다', body: '근처 세 가게의 가격표 변화를 매주 월요일에 정리해 받습니다. 가격을 올릴 때 근거가 생겼습니다.', meta: { industry: '카페', feature: '경쟁사 살피기' }, author: 'u7', authorName: '골목 카페', state: 'visible', createdAt: t(90), reactions: ['u1', 'u2', 'u3', 'u4'] },
    { id: 'p9', board: 'qna', title: null, body: null, meta: null, author: 'u8', authorName: null, state: 'deleted', createdAt: t(100), deletedAt: t(99), reactions: [] },
    { id: 'p10', board: 'cases', title: '검토 중인 글', body: '숨겨진 본문', meta: {}, author: 'mock-me', authorName: '나', state: 'blinded', blindReason: 'spam', createdAt: t(120), reactions: [] },
    { id: 'p11', board: 'rules', title: '운영자가 지운 글', body: '지운 본문', meta: {}, author: 'mock-me', authorName: '나', state: 'deleted_by_admin', blindReason: 'pii', createdAt: t(240), deletedAt: t(240), reactions: [] },
    { id: 'p12', board: 'cases', title: '오래전에 운영자가 지운 글', body: '지운 본문', meta: {}, author: 'mock-me', authorName: '나', state: 'deleted_by_admin', blindReason: 'spam', createdAt: t(45 * 24), deletedAt: t(40 * 24), reactions: [] },
    { id: 'p13', board: 'qna', title: '내가 지운 질문', body: '지운 본문', meta: {}, author: 'mock-me', authorName: '나', state: 'deleted', createdAt: t(300), deletedAt: t(290), reactions: [] },
  ];
  const comments = [
    { id: 'c1', postId: 'p2', author: 'u1', authorName: '단발머리 원장', body: '규칙 맨 위에 「손님이 반말을 써도 항상 존댓말로 답한다」를 두니 고쳐졌습니다. 아래쪽 규칙은 덜 지키는 것 같아요.', state: 'visible', accepted: false, createdAt: t(4), reactions: ['u2'] },
    { id: 'c2', postId: 'p2', author: 'u2', authorName: '국밥집 사장', body: '예시 답장을 두세 개 같이 넣어 주면 말투가 금방 잡힙니다.', state: 'visible', accepted: false, createdAt: t(4.5), reactions: [] },
    { id: 'c3', postId: 'p3', author: 'u4', authorName: '수학 학원 원장', body: '학원 후기 답글에도 그대로 써 봤는데 잘 맞습니다. 감사합니다.', state: 'visible', accepted: false, createdAt: t(8), reactions: ['u1'] },
    { id: 'c4', postId: 'p7', author: 'u1', authorName: '단발머리 원장', body: '홈페이지 방에서 사진을 길게 누르고 끌면 순서가 바뀝니다.', state: 'visible', accepted: true, createdAt: t(60), reactions: ['u6'] },
    { id: 'c5', postId: 'p9', author: 'u3', authorName: '창업 준비생', body: '저도 같은 문제를 겪었는데, 앱을 다시 켜니 괜찮아졌습니다.', state: 'visible', accepted: false, createdAt: t(99), reactions: [] },
    { id: 'c6', postId: 'p9', author: 'mock-me', authorName: '나', body: '저는 설정에서 연결을 한 번 끊었다 다시 이으니 됐습니다.', state: 'visible', accepted: false, createdAt: t(98), reactions: [] },
    { id: 'c7', postId: 'p1', author: 'mock-me', authorName: '나', body: '휴무일을 맨 위에 두는 팁 좋네요. 바로 따라 했습니다.', state: 'visible', accepted: false, createdAt: t(2), reactions: [] },
    { id: 'c8', postId: 'p5', author: 'mock-me', authorName: '나', body: '운영자가 숨긴 댓글', state: 'blinded', blindReason: 'abuse', accepted: false, createdAt: t(25), reactions: [] },
  ];
  return { posts, comments };
}

// 서버 오류 꼴 하나: { ok:false, error:{ code, ...extra } }
const err = (status, code, extra = {}) => ({ status, body: { ok: false, error: { code, ...extra } } });
const BOARD_NAMES = { cases: 'AI 활용 사례', qna: '질문과 답변', rules: '규칙과 지시문 공유' };
const METHODS = { read: ['GET'], myPosts: ['GET', 'POST'] };

export function createMockFetch(options = {}) {
  const now = options.now ?? Date.now();
  const fail = { ...(options.fail || {}) };
  const data = options.empty ? { posts: [], comments: [] } : seed(now);
  const reports = new Set(), appeals = new Map();
  let seq = 100;
  const visibleComments = postId => data.comments.filter(c => c.postId === postId && c.state === 'visible');
  const findPost = id => data.posts.find(p => p.id === id);
  const findComment = id => data.comments.find(c => c.id === id);
  // 공개 화면에 보이는 글: 공개 글, 또는 보이는 댓글이 남은 작성자 삭제 글(자리표시자). 서버 뷰 community_public_posts와 같다.
  const publicPost = p => p && (p.state === 'visible' || (p.state === 'deleted' && visibleComments(p.id).length > 0));
  const accepted = p => visibleComments(p.id).find(c => c.accepted)?.id || null;
  const viewer = me => ({ signedIn: Boolean(me), synkUserId: me, displayName: me ? '나' : null, isAdmin: false });
  const listItem = (p, me) => ({
    id: p.id, boardSlug: p.board, boardName: BOARD_NAMES[p.board], title: p.title, bodyExcerpt: String(p.body || '').slice(0, 200), meta: p.meta ?? null,
    authorName: p.authorName, isAuthor: Boolean(me) && p.author === me, reactionCount: p.reactions.length, commentCount: visibleComments(p.id).length,
    acceptedCommentId: accepted(p), myReacted: Boolean(me && p.reactions.includes(me)), createdAt: p.createdAt, editedAt: p.editedAt || null,
  });
  const handlers = {
    read(query, me) {
      if (query.has('postId')) {
        const p = findPost(query.get('postId'));
        if (!publicPost(p)) return err(404, 'NOT_FOUND');
        const placeholder = p.state === 'deleted';
        const comments = visibleComments(p.id).map(c => ({ id: c.id, postId: p.id, body: c.body, authorName: c.authorName, isAuthor: Boolean(me) && c.author === me, accepted: c.accepted,
          reactionCount: c.reactions.length, myReacted: Boolean(me && c.reactions.includes(me)), createdAt: c.createdAt }));
        const post = placeholder
          ? { id: p.id, boardSlug: p.board, boardName: BOARD_NAMES[p.board], state: 'deleted', deletedPlaceholder: true, title: null, body: null, meta: null, authorName: null, isAuthor: false,
            reactionCount: 0, commentCount: comments.length, acceptedCommentId: accepted(p), myReacted: false, createdAt: p.createdAt, editedAt: null }
          : { ...listItem(p, me), bodyExcerpt: undefined, state: 'visible', deletedPlaceholder: false, body: p.body };
        delete post.bodyExcerpt;
        return { ok: true, post, comments, viewer: viewer(me) };
      }
      for (const key of query.keys()) if (!['board', 'sort', 'q', 'page', 'pageSize'].includes(key)) return err(400, 'VALUE');
      const board = query.get('board') || 'all', sort = query.get('sort') || 'latest';
      const page = Number(query.get('page') || 1), pageSize = Number(query.get('pageSize') || 20);
      if (!['all', ...BOARDS].includes(board) || !['latest', 'reactions', 'unanswered'].includes(sort) || !Number.isInteger(page) || page < 1 || !Number.isInteger(pageSize) || pageSize < 1 || pageSize > 50) return err(400, 'VALUE');
      let rows = data.posts.filter(p => p.state === 'visible');
      if (board !== 'all') rows = rows.filter(p => p.board === board);
      const q = String(query.get('q') || '').trim().toLowerCase();
      if (q) rows = rows.filter(p => (p.title + '\n' + p.body).toLowerCase().includes(q));
      // 서버와 같이 「답변 기다림」은 보이는 댓글이 하나도 없는 글이다.
      if (sort === 'unanswered') rows = rows.filter(p => visibleComments(p.id).length === 0);
      rows.sort(sort === 'reactions' ? (a, b) => b.reactions.length - a.reactions.length || b.createdAt.localeCompare(a.createdAt) : (a, b) => b.createdAt.localeCompare(a.createdAt));
      const start = (page - 1) * pageSize;
      return { ok: true, boards: BOARDS.map((slug, i) => ({ id: 'b-' + slug, slug, name: BOARD_NAMES[slug], description: null, sort: i + 1 })),
        posts: rows.slice(start, start + pageSize).map(p => listItem(p, me)), page, pageSize, hasMore: start + pageSize < rows.length, viewer: viewer(me) };
    },
    post(input, me) {
      if (!BOARDS.includes(input.board)) return err(400, 'VALUE');
      return write(input, me, null);
    },
    editPost(input, me) {
      const p = findPost(input.postId);
      if (!p) return err(404, 'NOT_FOUND');
      if (p.author !== me) return err(403, 'NOT_OWNER');
      if (p.state !== 'visible') return err(409, 'NOT_EDITABLE');
      return write(input, me, p);
    },
    comment(input, me) {
      const p = findPost(input.postId);
      if (!p || p.state !== 'visible') return err(404, 'NOT_FOUND');
      const body = String(input.body || '').trim();
      if (!body || [...body].length > 5000) return err(400, 'VALUE');
      const scan = scanCommunityContent({ body });
      if (scan.blocked) return err(422, 'SECRET_DETECTED', { secretKinds: scan.secretKinds });
      const c = { id: 'c' + ++seq, postId: p.id, author: me, authorName: '나', body: scan.body, state: options.pending ? 'blinded' : 'visible', blindReason: options.pending ? 'new_account_link_review' : undefined, accepted: false, createdAt: new Date().toISOString(), reactions: [] };
      data.comments.push(c);
      return { ok: true, id: c.id, masked: scan.masked, maskedKinds: scan.maskedKinds, pendingReview: Boolean(options.pending) };
    },
    accept(input, me) {
      const c = findComment(input.commentId);
      const p = c && findPost(c.postId);
      if (!c || !p || c.state !== 'visible' || p.state !== 'visible') return err(404, 'NOT_FOUND');
      if (p.author !== me) return err(403, 'NOT_OWNER');
      if (p.board !== 'qna') return err(400, 'VALUE');
      const next = !c.accepted;
      for (const other of data.comments) if (other.postId === p.id) other.accepted = false;
      c.accepted = next;
      return { ok: true, accepted: next, postId: p.id, commentId: c.id };
    },
    react(input, me) {
      const target = input.targetType === 'comment' ? findComment(input.targetId) : findPost(input.targetId);
      const ok = input.targetType === 'comment' ? target?.state === 'visible' && publicPost(findPost(target.postId)) : target?.state === 'visible';
      if (!ok) return err(404, 'NOT_FOUND');
      const i = target.reactions.indexOf(me);
      if (i >= 0) target.reactions.splice(i, 1); else target.reactions.push(me);
      return { ok: true, reacted: i < 0, count: target.reactions.length };
    },
    report(input, me) {
      if (!REPORT_REASONS.includes(input.reason)) return err(400, 'VALUE');
      const target = input.targetType === 'comment' ? findComment(input.targetId) : findPost(input.targetId);
      if (!target || target.state !== 'visible') return err(404, 'NOT_FOUND');
      const key = input.targetType + ':' + input.targetId + ':' + me;
      if (reports.has(key)) return err(409, 'ALREADY_REPORTED');
      reports.add(key);
      if (options.blind) { target.state = 'blinded'; target.blindReason = 'report_' + input.reason; return { ok: true, blinded: true }; }
      return { ok: true, blinded: false };
    },
    myPosts(_input, me) {
      const row = (targetType, x) => ({ targetType, id: x.id, state: x.state, blind_reason: x.blindReason || null, created_at: x.createdAt, deleted_at: x.deletedAt || null, appealed: appeals.has(targetType + ':' + x.id) });
      const items = [
        ...data.posts.filter(p => p.author === me).map(p => row('post', p)),
        ...data.comments.filter(c => c.author === me).map(c => row('comment', c)),
      ].sort((a, b) => b.created_at.localeCompare(a.created_at));
      return { ok: true, items };
    },
    appeal(input, me) {
      const target = input.targetType === 'comment' ? findComment(input.targetId) : findPost(input.targetId);
      if (!target) return err(404, 'NOT_FOUND');
      if (target.author !== me) return err(403, 'NOT_OWNER');
      if (target.state !== 'deleted_by_admin' || !target.deletedAt || now - Date.parse(target.deletedAt) > 30 * DAY) return err(409, 'NOT_ELIGIBLE');
      const key = input.targetType + ':' + input.targetId;
      if (appeals.has(key)) return err(409, 'ALREADY_APPEALED');
      const reason = String(input.reason || '').trim();
      if (!reason || [...reason].length > 2000) return err(400, 'VALUE');
      appeals.set(key, reason);
      return { ok: true, appealId: 'a' + ++seq };
    },
    remove(input, me) {
      const target = input.targetType === 'comment' ? findComment(input.targetId) : findPost(input.targetId);
      if (!target) return err(404, 'NOT_FOUND');
      if (target.author !== me) return err(403, 'NOT_OWNER');
      if (target.state !== 'visible') return err(409, 'NOT_DELETABLE');
      target.state = 'deleted';
      target.deletedAt = new Date().toISOString();
      return { ok: true };
    },
  };
  // 서버와 같은 공용 검사기(scanCommunityContent)로 다시 보고, 가린 글만 둔다.
  function write(input, me, existing) {
    const title = String(input.title || '').trim(), body = String(input.body || '').trim();
    if (!title || [...title].length > 120 || !body || [...body].length > 20000) return err(400, 'VALUE');
    const scan = scanCommunityContent({ title, body, meta: input.meta ?? null });
    if (scan.blocked) return err(422, 'SECRET_DETECTED', { secretKinds: scan.secretKinds });
    const masked = { title: scan.title, body: scan.body, meta: scan.meta };
    if (data.posts.some(p => p !== existing && p.author === me && ['visible', 'blinded'].includes(p.state) && p.body === masked.body)) return err(409, 'DUPLICATE');
    if (existing) {
      Object.assign(existing, masked, { editedAt: new Date().toISOString() });
      if (options.pending) Object.assign(existing, { state: 'blinded', blindReason: 'new_account_link_review' });
      return { ok: true, masked: scan.masked, maskedKinds: scan.maskedKinds, editedAt: existing.editedAt, pendingReview: Boolean(options.pending) };
    }
    const p = { id: 'p' + ++seq, board: input.board, ...masked, author: me, authorName: '나', state: options.pending ? 'blinded' : 'visible', blindReason: options.pending ? 'new_account_link_review' : undefined, createdAt: new Date().toISOString(), reactions: [] };
    data.posts.push(p);
    return { ok: true, id: p.id, masked: scan.masked, maskedKinds: scan.maskedKinds, pendingReview: Boolean(options.pending) };
  }

  return async function mockFetch(url, init = {}) {
    if (options.delayMs) await new Promise(r => setTimeout(r, options.delayMs));
    const parsed = new URL(String(url));
    const endpoint = parsed.pathname.split('/').pop();
    const name = byName[endpoint];
    const method = String(init.method || 'GET').toUpperCase();
    const reply = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
    if (!name) return reply(404, err(404, 'NOT_FOUND').body);
    if (!(METHODS[name] || ['POST']).includes(method)) return reply(405, err(405, 'METHOD_NOT_ALLOWED').body);
    const rule = fail[name];
    if (rule) {
      if (!rule.always) delete fail[name];
      if (rule.code === 'NETWORK') throw new TypeError('Failed to fetch');
      return reply(rule.code === 'SERVER' ? 503 : 409, err(0, rule.code === 'SERVER' ? 'STORAGE' : rule.code).body);
    }
    const auth = new Headers(init.headers).get('Authorization') || '';
    const me = auth.startsWith('Bearer mock-token:') ? auth.slice('Bearer mock-token:'.length) : null;
    if (name !== 'read' && !me) return reply(401, err(401, 'SIGN_IN_REQUIRED').body);
    let input = {};
    if (method === 'POST') {
      try { input = JSON.parse(init.body || '{}'); } catch { return reply(400, err(400, 'VALUE').body); }
    }
    const out = name === 'read' ? handlers.read(parsed.searchParams, me) : handlers[name](input, me);
    return out.status ? reply(out.status, out.body) : reply(200, out);
  };
}
