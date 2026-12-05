/* 솔리오 「커뮤니티」 방의 상태와 동작. DOM이 없다(그리기는 solio-community-view.mjs).
   설계: docs/디자인/솔리오_추가기능_20261130/커뮤니티_사람멘토_설계.md 1.2 · 1.5. 글과 자료는 synk.im 웹과 같은 서버 한 곳에 있고, 이 방은 같은 글을 앱 안에서 보인다.
   api: window.synkDesktop.solioCommunity(readFeed, readPost, createPost, editPost, createComment, acceptComment, toggleReact, report, deleteOwn, myPosts, appeal, openWeb).
   방을 열고 닫을 때마다 세대(gen)가, 읽을 때마다 읽기 번호가 올라 늦게 온 답이 다른 화면을 덮지 못한다.
   쓰던 글(새 글 · 고치는 글)은 올리거나 「쓰기 그만두기」를 누르기 전까지 지킨다. 보내기 전에 화면에서도 커뮤니티 공용 검사기로 보고, 비밀값이면 보내지 않는다 */
import { scanWithLabels, scanText } from './solio-community-scanner.mjs';
import { safeCall } from './office-feature-kit.mjs';

export const COMMUNITY_BOARDS = Object.freeze([
  { id: 'all', name: '전체' },
  { id: 'cases', name: 'AI 활용 사례', hint: '맡긴 일, 쓴 기능, 전과 후, 한 줄 팁 순서로 적어 주시면 읽는 분이 바로 따라 할 수 있습니다.' },
  { id: 'qna', name: '질문과 답변', hint: '막힌 곳, 쓰는 기능, 시도해 본 것을 적어 주시면 더 빨리 답을 받습니다.' },
  { id: 'rules', name: '규칙과 지시문 공유', hint: '규칙이나 지시문 원문은 ``` 줄 사이에 넣어 주시면 읽는 분이 한 번에 복사할 수 있습니다.' },
]);
export const WRITABLE = COMMUNITY_BOARDS.filter(b => b.id !== 'all');
export const COMMUNITY_SORTS = Object.freeze([{ id: 'latest', name: '최신순' }, { id: 'reactions', name: '공감순' }, { id: 'unanswered', name: '답변 기다림' }]);
export const REPORT_REASONS = Object.freeze([
  { id: 'spam', name: '스팸이나 광고' }, { id: 'pii', name: '개인정보나 비밀값 노출' }, { id: 'abuse', name: '욕설이나 비방' },
  { id: 'copyright', name: '저작권 침해' }, { id: 'illegal', name: '불법이거나 위험한 내용' }, { id: 'other', name: '기타' },
]);
export const STATE_LABELS = Object.freeze({ visible: '공개 중', blinded: '검토 중', deleted: '작성자 삭제', deleted_by_admin: '운영자 삭제' });
// 서버 blind_reason: 신고 사유(report_<사유>), 신고 셋(reports_threshold), 새 계정 링크 검토, 운영자 삭제 사유(pii, secret, 적은 글)
export const REASON_LABELS = Object.freeze({ ...Object.fromEntries(REPORT_REASONS.flatMap(r => [[r.id, r.name], ['report_' + r.id, r.name]])), secret: '비밀값 노출', pii: '개인정보 노출', policy: '운영 규칙 위반', reports_threshold: '여러 분의 신고', new_account_link_review: '새 계정의 링크 확인' });
export const INDUSTRIES = Object.freeze(['음식점', '카페', '미용', '학원과 교육', '쇼핑몰', '병원과 약국', '1인 사업', '기타']);
export const FEATURES = Object.freeze(['자동 답장', '부서 규칙', '사업계획서', '홈페이지 제작', '브랜딩', '경쟁사 살피기', '예약 작업', '기타']);
export const META_LABELS = Object.freeze({ industry: '업종', feature: '관련 기능', department: '쓰는 부서', before: '전', after: '후' });
export const COMMUNITY_MESSAGES = Object.freeze({
  SIGN_IN_REQUIRED: 'SYNK ID로 로그인하면 이어서 할 수 있습니다.',
  SANCTIONED: '지금은 글과 댓글을 쓸 수 없는 계정입니다. 읽기는 그대로 하실 수 있습니다.',
  RATE_LIMIT: '짧은 시간에 너무 많이 보냈습니다. 잠시 뒤에 다시 해 주세요.',
  SECRET_DETECTED: '비밀값으로 보이는 글자가 있어 올리지 않았습니다. 그 부분을 지운 뒤 다시 올려 주세요.',
  DUPLICATE: '같은 글이 이미 올라가 있습니다.',
  VALUE: '빈칸이나 너무 긴 칸이 있습니다. 제목과 본문을 확인해 주세요.',
  NOT_OWNER: '내가 쓴 글이나 댓글에서만 할 수 있습니다.',
  NOT_EDITABLE: '검토 중이거나 지운 글은 고칠 수 없습니다.',
  NOT_FOUND: '글을 찾지 못했습니다. 지워졌거나 검토 중일 수 있습니다.',
  NOT_ELIGIBLE: '이의 신청은 운영자가 지운 날부터 30일 안에만 할 수 있습니다.',
  ALREADY_APPEALED: '이 글은 이미 이의 신청을 보냈습니다.',
  ALREADY_REPORTED: '이미 신고한 글입니다. 운영자가 확인하고 있습니다.',
  NOT_DELETABLE: '검토 중이거나 이미 지운 글은 지울 수 없습니다.',
  ACCOUNT_CHANGED: '그사이 로그인한 계정이 바뀌었습니다. 다시 확인한 뒤 해 주세요.',
  BUSY: '앞의 일을 하는 중입니다. 잠시 뒤 다시 눌러 주세요.',
  OPEN_FAILED: '브라우저를 열지 못했습니다.',
  NETWORK: '인터넷 연결을 확인하지 못했습니다. 잠시 뒤 다시 시도해 주세요.',
  SERVER: '서버가 잠시 답하지 않습니다. 잠시 뒤 다시 시도해 주세요.',
  UNKNOWN: '알 수 없는 문제로 처리하지 못했습니다. 잠시 뒤 다시 시도해 주세요.',
});
/* 새 계정의 링크 글은 서버가 운영 확인 줄에 두고 pendingReview: true로 답한다. 그 글은 아직 열 수 없다 */
export const PENDING_MESSAGE = '새 계정의 링크가 들어간 글은 운영 확인 뒤에 공개됩니다.';
export const PENDING_COMMENT_MESSAGE = '새 계정의 링크가 들어간 댓글은 운영 확인 뒤에 공개됩니다.';
/* 서버 본문 한도(유니코드 글자 수, SYNK-talk/lib/solio-community-server.js와 같다) */
export const COMMUNITY_BODY_MAX = 20000;
export const charLength = text => [...String(text ?? '')].length;
/** 원문을 감쌀 ``` 줄: 원문 안의 가장 긴 백틱 줄보다 하나 길게(최소 셋) 해 원문이 중간에 닫히지 않게 한다 */
export function fenceFor(text) {
  let most = 0;
  for (const m of String(text ?? '').matchAll(/`+/g)) most = Math.max(most, m[0].length);
  return '`'.repeat(Math.max(3, most + 1));
}
export const communitySay = code => COMMUNITY_MESSAGES[code] || COMMUNITY_MESSAGES.UNKNOWN;
export const boardName = id => COMMUNITY_BOARDS.find(b => b.id === id)?.name || '';
const DAY = 24 * 3600_000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function formatWhen(iso, now = Date.now()) {
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return '';
  const diff = now - t;
  if (diff < 60_000) return '방금';
  if (diff < 3600_000) return Math.floor(diff / 60_000) + '분 전';
  if (diff < DAY) return Math.floor(diff / 3600_000) + '시간 전';
  const d = new Date(t);
  return `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')}`;
}
/** 운영자 삭제(deleted_at) 뒤 30일 안이고 아직 신청하지 않은 건만 이의 신청을 받는다(웹 판 · 서버 store.appeal과 같다) */
export function appealable(item, now = Date.now()) {
  if (item?.state !== 'deleted_by_admin' || item.appealed) return false;
  if (typeof item.appealable === 'boolean') return item.appealable;
  const since = Date.parse(item.deleted_at);
  return Number.isFinite(since) && now - since <= 30 * DAY;
}
/** 본문을 글과 ``` 원문 덩이로 나눈다. 여는 줄의 백틱 수(셋 이상)와 꼭 같은 길이의 백틱에서만 닫으므로,
    fenceFor로 더 길게 감싼 원문 안의 ```는 원문으로 남는다. 규칙 게시판에 원문 덩이가 없으면 본문 전체를 복사할 원문으로 본다 */
export function splitBody(text, board) {
  const src = typeof text === 'string' ? text : '';
  const out = [];
  const open = /(`{3,})[^\n`]*\n/g;
  let at = 0;
  for (let m; (m = open.exec(src));) {
    const n = m[1].length, from = m.index + m[0].length;
    const close = new RegExp('(?<!`)`{' + n + '}(?!`)', 'g');
    close.lastIndex = from;
    const c = close.exec(src);
    if (!c) break;
    const before = src.slice(at, m.index).trim();
    if (before) out.push({ type: 'text', text: before });
    out.push({ type: 'code', text: src.slice(from, c.index).replace(/\n$/, '') });
    at = c.index + n;
    open.lastIndex = at;
  }
  const rest = src.slice(at).trim();
  if (rest) out.push({ type: 'text', text: rest });
  if (board === 'rules' && !out.some(b => b.type === 'code') && src.trim()) return [{ type: 'code', text: src.trim() }];
  return out;
}
/** 글쓰기 미리 보기: 비밀값이면 막고, 가린 항목과 가린 뒤의 글을 보인다 */
export function composePreview({ title = '', body = '', meta = {} } = {}) {
  const r = scanWithLabels({ title, body, meta });
  const lines = [...new Set(r.secrets.map(s => s.line))];
  return {
    blocked: r.blocked, secretLabels: r.secretLabels, secretWhere: r.secrets.map(s => ({ field: s.field === 'title' ? '제목' : s.field === 'body' ? '본문' : '태그', line: s.line })),
    secretLines: lines, maskLabels: r.maskLabels, maskTotal: r.maskTotal, masked: r.masked, links: r.links.length, nameContact: r.nameContact,
  };
}
/** 댓글 입력 중 미리 보기: 비밀값이면 막고(댓글 달기 단추 잠금), 개인정보는 ●●●로 가린 뒤의 댓글을 보인다 */
export function commentPreview(text = '') {
  const r = scanWithLabels(String(text ?? ''));
  return { blocked: r.blocked, secretLabels: r.secretLabels, secretLines: [...new Set(r.secrets.map(s => s.line))], maskLabels: r.maskLabels, maskTotal: r.maskTotal,
    masked: typeof r.masked === 'string' ? r.masked : String(text ?? ''), links: r.links.length, nameContact: r.nameContact, empty: !String(text ?? '').trim() };
}
const EDITED_META = Object.freeze(['industry', 'feature', 'department']);
/* 서버가 받는 meta 값(글 · 글 목록 · 참거짓 · 숫자)은 고칠 때 그대로 지킨다. 전과 후(before · after) 같은 목록 칸을 버리지 않는다 */
const keepableMeta = v => (typeof v === 'string' && v !== '') || (Array.isArray(v) && v.every(x => typeof x === 'string')) || typeof v === 'boolean' || (typeof v === 'number' && Number.isFinite(v));
const keptMeta = raw => Object.fromEntries(Object.entries(raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {})
  .filter(([k, v]) => !EDITED_META.includes(k) && keepableMeta(v)).map(([k, v]) => [k, Array.isArray(v) ? [...v] : v]));
const parseTarget = arg => { const [type, id] = String(arg || '').split(':'); return (type === 'post' || type === 'comment') && id ? { targetType: type, targetId: id } : null; };

export function createSolioCommunityRoom({ api = null, changed = () => {}, copy = null, now = () => Date.now() } = {}) {
  const fresh = () => ({
    open: false, tab: 'feed', view: 'list', board: 'all', sort: 'latest', q: '',
    feed: { items: [], next: null, loading: false, error: null, signedIn: null, loaded: false },
    post: null, draft: null, mine: { items: [], loading: false, error: null, loaded: false }, modal: null,
    live: '', busy: null, fieldSeq: 0, clearSeq: 0, clearNames: [], from: 'list',
  });
  let st = fresh(), gen = 0, feedSeq = 0, postSeq = 0, mineSeq = 0;
  const call = (name, ...a) => safeCall(api, name, ...a);
  const fail = r => (r && typeof r === 'object' && r.ok !== false ? null : (r?.code || 'UNKNOWN'));
  const loginLost = code => { if (code === 'SIGN_IN_REQUIRED' || code === 'ACCOUNT_CHANGED') st.feed.signedIn = false; };

  async function loadFeed({ append = false } = {}) {
    const my = gen, seq = ++feedSeq;
    st.feed.loading = true; st.feed.error = null; if (!append) st.feed.next = null;
    changed();
    const r = await call('readFeed', { board: st.board, sort: st.sort, q: st.q || undefined, page: append ? st.feed.next ?? undefined : undefined });
    if (my !== gen || seq !== feedSeq) return null;
    st.feed.loading = false;
    const code = fail(r);
    if (code) { st.feed.error = code; if (!append) st.feed.items = []; changed(); return r; }
    const items = Array.isArray(r.posts) ? r.posts.filter(i => i && typeof i.id === 'string') : [];
    st.feed.items = append ? [...st.feed.items, ...items.filter(i => !st.feed.items.some(x => x.id === i.id))] : items;
    // 서버는 page · hasMore로 답한다. 다음 쪽 번호만 들고 있는다
    st.feed.next = r.hasMore === true && Number.isInteger(r.page) ? r.page + 1 : null;
    st.feed.signedIn = typeof r.signedIn === 'boolean' ? r.signedIn : st.feed.signedIn;
    st.feed.loaded = true;
    changed();
    return r;
  }
  async function loadPost(id, { keepLive = false } = {}) {
    const my = gen, seq = ++postSeq;
    st.post = { id, loading: true, error: null, data: null, comments: [] };
    if (!keepLive) st.live = '';
    changed();
    const r = await call('readPost', id);
    if (my !== gen || seq !== postSeq || st.post?.id !== id) return null;
    const code = fail(r) || (!r.post ? 'NOT_FOUND' : null);
    if (code) { st.post = { id, loading: false, error: code, data: null, comments: [] }; changed(); return r; }
    st.post = { id, loading: false, error: null, data: r.post, comments: Array.isArray(r.comments) ? r.comments : [] };
    if (typeof r.signedIn === 'boolean') st.feed.signedIn = r.signedIn;
    changed();
    return r;
  }
  async function loadMine() {
    const my = gen, seq = ++mineSeq;
    st.mine = { ...st.mine, loading: true, error: null };
    changed();
    const r = await call('myPosts');
    if (my !== gen || seq !== mineSeq) return null;
    const code = fail(r);
    if (code) { loginLost(code); st.mine = { items: [], loading: false, error: code, loaded: true }; changed(); return r; }
    st.mine = { items: Array.isArray(r.items) ? r.items : [], loading: false, error: null, loaded: true };
    changed();
    return r;
  }
  /* 보내기 한 번. 같은 세대일 때만 결과를 쓴다 */
  async function send(name, input, busy) {
    if (st.busy) { st.live = communitySay('BUSY'); changed(); return null; }
    const my = gen;
    st.busy = busy; changed();
    const r = await call(name, input);
    if (my !== gen) return null;
    st.busy = null;
    const code = fail(r);
    if (code) { loginLost(code); return { ok: false, code }; }
    return r;
  }
  const goPost = id => { st.view = 'post'; st.modal = null; st.fieldSeq += 1; return loadPost(id); };
  const backToList = () => { st.view = st.tab === 'mine' ? 'mine' : 'list'; st.post = null; st.modal = null; st.live = ''; st.fieldSeq += 1; changed(); };
  function startDraft(mode, base = {}) {
    const keep = st.draft && st.draft.mode === mode && st.draft.postId === (base.postId || null);
    if (!keep) {
      st.draft = { mode, postId: base.postId || null, board: base.board || (WRITABLE.some(b => b.id === st.board) ? st.board : 'cases'),
        title: base.title || '', body: base.body || '', meta: { industry: base.meta?.industry || '', feature: base.meta?.feature || '', department: base.meta?.department || '' },
        // 고칠 때 편집기에 없는 칸(before · after · ruleSource · fileName 등)은 지우지 않고 그대로 보낸다
        keepMeta: mode === 'edit' ? keptMeta(base.meta) : {}, error: null };
    }
    st.from = st.view;
    st.view = 'compose'; st.modal = null; st.live = ''; st.fieldSeq += 1;
    changed();
  }
  function takeDraft(f) {
    const d = st.draft;
    if (!d) return;
    if (typeof f['cm-title'] === 'string') d.title = f['cm-title'];
    if (typeof f['cm-body'] === 'string') d.body = f['cm-body'];
    for (const k of ['industry', 'feature', 'department']) if (typeof f['cm-' + k] === 'string') d.meta[k] = f['cm-' + k];
  }
  /* 기존 meta 위에 편집기 칸(업종 · 관련 기능 · 쓰는 부서)만 덮는다. 편집기에서 비운 칸은 뺀다 */
  const draftMeta = d => {
    const meta = { ...(d.keepMeta || {}) };
    if (d.meta.industry) meta.industry = d.meta.industry;
    if (d.meta.feature) meta.feature = d.meta.feature;
    if (d.board === 'rules' && d.meta.department.trim()) meta.department = d.meta.department.trim();
    return meta;
  };
  async function submitDraft() {
    const d = st.draft;
    if (!d) return true;
    const title = d.title.trim(), body = d.body.trim(), meta = draftMeta(d);
    if (!title || !body) { d.error = 'VALUE'; changed(); return true; }
    const pv = composePreview({ title, body, meta });
    // 비밀값이면 본체에도 보내지 않는다. 가린 글만 보낸다(본체가 한 번 더, 서버가 또 한 번 본다)
    if (pv.blocked) { d.error = 'SECRET_DETECTED'; changed(); return true; }
    const out = { title: pv.masked.title, body: pv.masked.body, meta: pv.masked.meta };
    const r = d.mode === 'edit' ? await send('editPost', { postId: d.postId, ...out }, 'compose') : await send('createPost', { board: d.board, ...out }, 'compose');
    if (!r) return true;
    if (r.ok === false) { if (st.draft === d) d.error = r.code; changed(); return true; }
    const id = d.mode === 'edit' ? d.postId : (typeof r.id === 'string' ? r.id : null);
    const masked = r.masked === true || pv.maskTotal > 0;
    st.draft = null;
    st.feed.loaded = false; st.mine.loaded = false;
    // 운영 확인을 기다리는 글은 아직 열 수 없다. 상세로 가지 않고 내가 쓴 글로 돌아가 안내한다
    if (r.pendingReview === true) {
      st.tab = 'mine'; st.view = 'mine'; st.post = null; st.modal = null; st.fieldSeq += 1;
      st.live = PENDING_MESSAGE;
      await loadMine();
      return true;
    }
    st.live = (d.mode === 'edit' ? '글을 고쳤습니다.' : '글을 올렸습니다.') + (masked ? ' 개인정보로 보이는 부분은 가린 채로 올렸습니다.' : '');
    if (id) { st.tab = 'feed'; st.view = 'post'; st.fieldSeq += 1; await loadPost(id, { keepLive: true }); }
    else { st.view = 'list'; void loadFeed(); }
    return true;
  }
  function openModal(kind, t, extra = {}) {
    st.modal = { kind, ...t, reason: '', error: null, ...extra };
    st.fieldSeq += 1; changed();
    return true;
  }
  const reloadView = () => (st.view === 'post' && st.post?.id ? loadPost(st.post.id, { keepLive: true }) : st.view === 'mine' ? loadMine() : loadFeed());

  return {
    isOpen: () => st.open,
    /* 연다. postId가 있으면 그 글로 바로 간다(직원 규칙의 「커뮤니티에서 보기」) */
    open({ postId = null } = {}) {
      if (!st.open) { gen += 1; st = { ...fresh(), open: true }; void loadFeed(); }
      if (typeof postId === 'string' && postId) { st.tab = 'feed'; void goPost(postId); }
      changed();
      return true;
    },
    close() { if (!st.open) return false; gen += 1; st = fresh(); changed(); return true; },
    /* Esc: 모달 → 글 · 글쓰기 → 목록 순서로 한 걸음씩. 더 갈 곳이 없으면 false(방을 닫는다) */
    escape() {
      if (!st.open) return false;
      if (st.modal) { st.modal = null; changed(); return true; }
      if (st.view === 'compose') { st.view = st.from === 'post' && st.post ? 'post' : st.tab === 'mine' ? 'mine' : 'list'; st.fieldSeq += 1; changed(); return true; }
      if (st.view === 'post') { backToList(); if (!st.feed.loaded && st.view === 'list') void loadFeed(); return true; }
      return false;
    },
    async handle(p) {
      const a = String(p?.act || ''), arg = p?.arg == null ? '' : String(p.arg), f = p?.fields && typeof p.fields === 'object' ? p.fields : {};
      if (!st.open) return false;
      const my = gen;
      switch (a) {
        case 'cm-input': takeDraft(f); if (st.modal && typeof f['cm-modal-text'] === 'string') st.modal.reason = f['cm-modal-text']; return true;
        case 'cm-tab':
          if (arg === 'mine') { st.tab = 'mine'; st.view = 'mine'; st.post = null; st.modal = null; st.live = ''; st.fieldSeq += 1; void loadMine(); return true; }
          if (arg === 'feed') { st.tab = 'feed'; backToList(); if (!st.feed.loaded) void loadFeed(); return true; }
          return true;
        case 'cm-board': if (COMMUNITY_BOARDS.some(b => b.id === arg)) { st.board = arg; st.tab = 'feed'; st.view = 'list'; st.post = null; st.fieldSeq += 1; void loadFeed(); } return true;
        case 'cm-sort': if (COMMUNITY_SORTS.some(s => s.id === arg)) { st.sort = arg; st.view = 'list'; void loadFeed(); } return true;
        case 'cm-search': {
          const q = String(f['cm-q'] ?? '').trim().slice(0, 100);
          st.q = q; st.tab = 'feed'; st.view = 'list'; st.post = null; void loadFeed();
          return true;
        }
        case 'cm-search-clear': st.q = ''; st.clearSeq += 1; st.clearNames = ['cm-q']; void loadFeed(); return true;
        case 'cm-more': if (st.feed.next != null && !st.feed.loading) void loadFeed({ append: true }); return true;
        case 'cm-reload': void reloadView(); return true;
        case 'cm-web': {
          const id = UUID.test(arg) ? arg : st.view === 'post' && UUID.test(st.post?.id || '') ? st.post.id : '';
          const r = await call('openWeb', id || undefined);
          if (my !== gen) return true;
          st.live = fail(r) ? communitySay(fail(r)) : '브라우저에서 커뮤니티를 열었습니다.';
          changed();
          return true;
        }
        case 'cm-open': if (arg) { st.tab = st.tab === 'mine' ? 'mine' : 'feed'; void goPost(arg); } return true;
        case 'cm-back': backToList(); if (st.view === 'list' && !st.feed.loaded) void loadFeed(); return true;
        case 'cm-new':
          if (st.feed.signedIn === false) { st.live = communitySay('SIGN_IN_REQUIRED'); changed(); return true; }
          startDraft('new'); return true;
        case 'cm-edit': {
          const post = st.post?.data;
          if (!post || !post.isAuthor || post.deletedPlaceholder) return true;
          startDraft('edit', { postId: post.id, board: post.boardSlug, title: post.title, body: post.body, meta: post.meta });
          return true;
        }
        case 'cm-draft-board': takeDraft(f); if (st.draft && st.draft.mode === 'new' && WRITABLE.some(b => b.id === arg)) { st.draft.board = arg; changed(); } return true;
        case 'cm-draft-cancel': st.draft = null; st.view = st.from === 'post' && st.post ? 'post' : st.tab === 'mine' ? 'mine' : 'list'; st.fieldSeq += 1; changed(); if (st.view === 'list' && !st.feed.loaded) void loadFeed(); return true;
        case 'cm-submit': takeDraft(f); return submitDraft();
        case 'cm-copy': {
          const post = st.post?.data, block = post ? splitBody(post.body, post.boardSlug).filter(b => b.type === 'code')[Number(arg)] : null;
          if (!block) return true;
          let ok = false;
          try { ok = typeof copy === 'function' && (await copy(block.text)) !== false; } catch { ok = false; }
          if (my !== gen) return true;
          st.live = ok ? '원문을 복사했습니다. 부서 규칙 방에 붙여 넣어 쓰세요.' : '복사하지 못했습니다. 글을 직접 골라 복사해 주세요.';
          changed();
          return true;
        }
        case 'cm-react': {
          const t = parseTarget(arg);
          if (!t) return true;
          const r = await send('toggleReact', t, 'react');
          if (!r) return true;
          if (r.ok === false) { st.live = communitySay(r.code); changed(); return true; }
          const set = x => (x && x.id === t.targetId ? { ...x, myReacted: !!r.reacted, reactionCount: Number(r.count) || 0 } : x);
          if (st.post?.data) { if (t.targetType === 'post') st.post.data = set(st.post.data); else st.post.comments = st.post.comments.map(set); }
          st.feed.items = st.feed.items.map(i => (t.targetType === 'post' ? set(i) : i));
          st.live = r.reacted ? '공감했습니다.' : '공감을 거뒀습니다.';
          changed();
          return true;
        }
        case 'cm-comment': {
          const post = st.post?.data;
          const body = String(f['cm-comment'] ?? '').trim();
          if (!post || post.deletedPlaceholder) return true;
          if (!body) { st.live = '댓글을 적어 주세요.'; changed(); return true; }
          const scan = scanText(body);
          if (scan.blocked) { st.live = communitySay('SECRET_DETECTED'); changed(); return true; }
          const r = await send('createComment', { postId: post.id, body: scan.masked }, 'comment');
          if (!r) return true;
          if (r.ok === false) { st.live = communitySay(r.code); changed(); return true; }
          st.clearSeq += 1; st.clearNames = ['cm-comment'];
          // 운영 확인을 기다리는 댓글: 글은 그대로 열려 있으니 글에 머물고, 댓글이 아직 보이지 않는 까닭을 알린다
          st.live = r.pendingReview === true ? PENDING_COMMENT_MESSAGE : '댓글을 달았습니다.' + (scan.maskTotal ? ' 개인정보로 보이는 부분은 가린 채로 올렸습니다.' : '');
          await loadPost(post.id, { keepLive: true });
          return true;
        }
        case 'cm-accept': {
          if (!arg || !st.post?.data) return true;
          const postId = st.post.id;
          const r = await send('acceptComment', arg, 'accept');
          if (!r) return true;
          // 답을 기다리는 사이 목록으로 가거나 다른 글을 열었으면 지금 화면을 건드리지 않는다
          if (!st.post || st.post.id !== postId) return true;
          if (r.ok === false) { st.live = communitySay(r.code); changed(); return true; }
          st.live = r.accepted === false ? '도움된 답 표시를 거뒀습니다.' : '도움된 답으로 골랐습니다.';
          await loadPost(postId, { keepLive: true });
          return true;
        }
        case 'cm-delete': { const t = parseTarget(arg); return t ? openModal('delete', t) : true; }
        case 'cm-delete-yes': {
          const m = st.modal;
          if (!m || m.kind !== 'delete') return true;
          const r = await send('deleteOwn', { targetType: m.targetType, targetId: m.targetId }, 'delete');
          if (!r) return true;
          if (r.ok === false) { if (st.modal === m) m.error = r.code; changed(); return true; }
          st.modal = null; st.feed.loaded = false; st.mine.loaded = false;
          if (m.targetType === 'post') { backToList(); st.live = '글을 지웠습니다.'; if (st.view === 'list') void loadFeed(); else void loadMine(); }
          else { st.live = '댓글을 지웠습니다.'; await loadPost(st.post?.id, { keepLive: true }); }
          return true;
        }
        case 'cm-report': { const t = parseTarget(arg); return t ? openModal('report', t) : true; }
        case 'cm-report-reason': if (st.modal?.kind === 'report' && REPORT_REASONS.some(r => r.id === arg)) { if (typeof f['cm-modal-text'] === 'string') st.modal.note = f['cm-modal-text']; st.modal.pick = arg; st.modal.error = null; changed(); } return true;
        case 'cm-report-send': {
          const m = st.modal;
          if (!m || m.kind !== 'report') return true;
          if (!m.pick) { m.error = 'PICK'; changed(); return true; }
          const note = String(f['cm-modal-text'] ?? m.note ?? '').trim().slice(0, 500), scan = scanText(note);
          if (scan.blocked) { m.error = 'SECRET_DETECTED'; changed(); return true; }
          const r = await send('report', { targetType: m.targetType, targetId: m.targetId, reason: m.pick, ...(note ? { note: scan.masked } : {}) }, 'report');
          if (!r) return true;
          if (r.ok === false) { if (st.modal === m) m.error = r.code; changed(); return true; }
          st.modal = null;
          const said = r.blinded ? '신고를 받았습니다. 운영자가 확인할 때까지 이 글을 숨깁니다.' : '신고를 받았습니다. 운영자가 확인합니다.';
          st.live = said;
          if (r.blinded && m.targetType === 'post') { backToList(); st.live = said; void loadFeed(); } else if (r.blinded && st.post) await loadPost(st.post.id, { keepLive: true }); else changed();
          return true;
        }
        case 'cm-appeal': {
          const t = parseTarget(arg), item = t && st.mine.items.find(i => i.id === t.targetId && (i.targetType || 'post') === t.targetType);
          if (!t || !item || !appealable(item, now())) return true;
          return openModal('appeal', t, { reasonLabel: REASON_LABELS[item.blind_reason] || '운영 규칙 확인' });
        }
        case 'cm-appeal-send': {
          const m = st.modal;
          if (!m || m.kind !== 'appeal') return true;
          const reason = String(f['cm-modal-text'] ?? '').trim();
          if (!reason) { m.error = 'EMPTY'; changed(); return true; }
          const scan = scanText(reason);
          if (scan.blocked) { m.error = 'SECRET_DETECTED'; changed(); return true; }
          const r = await send('appeal', { targetType: m.targetType, targetId: m.targetId, reason: scan.masked }, 'appeal');
          if (!r) return true;
          if (r.ok === false) { if (st.modal === m) m.error = r.code; changed(); return true; }
          st.modal = null; st.live = '이의 신청을 보냈습니다. 운영자가 다시 살펴보고 알려 드립니다.';
          await loadMine();
          return true;
        }
        case 'cm-modal-close': st.modal = null; changed(); return true;
        default: return false;
      }
    },
    scene() {
      if (!st.open) return null;
      const t = now();
      const base = { kind: 'solio-community', tab: st.tab, view: st.view, board: st.board, sort: st.sort, q: st.q, busy: st.busy, live: st.live, fieldSeq: st.fieldSeq,
        clear: { seq: st.clearSeq, names: st.clearNames }, signedIn: st.feed.signedIn, boards: COMMUNITY_BOARDS.map(b => [b.name, b.id]), sorts: COMMUNITY_SORTS.map(s => [s.name, s.id]) };
      let modal = null;
      if (st.modal) {
        const m = st.modal;
        const err = m.error === 'PICK' ? '신고 까닭을 하나 골라 주세요.' : m.error === 'EMPTY' ? '이의 내용을 적어 주세요.' : m.error ? communitySay(m.error) : '';
        modal = m.kind === 'report' ? { kind: 'report', title: m.targetType === 'comment' ? '이 댓글을 신고합니다' : '이 글을 신고합니다', reasons: REPORT_REASONS.map(r => [r.name, r.id]), pick: m.pick || '', note: m.note || '', error: err }
          : m.kind === 'appeal' ? { kind: 'appeal', title: '운영자 삭제에 이의를 신청합니다', reasonLabel: m.reasonLabel, error: err }
            : { kind: 'delete', title: m.targetType === 'comment' ? '이 댓글을 지울까요?' : '이 글을 지울까요?', note: m.targetType === 'comment' ? '지운 댓글은 되살릴 수 없습니다.' : '목록과 검색에서 바로 빠집니다. 댓글이 달린 글은 「작성자가 지운 글입니다」로 남습니다.', error: err };
        modal.target = m.targetType + ':' + m.targetId;
      }
      if (st.view === 'compose' && st.draft) {
        const d = st.draft;
        return { ...base, modal, compose: { mode: d.mode, board: d.board, boardName: boardName(d.board), boards: WRITABLE.map(b => [b.name, b.id]), hint: WRITABLE.find(b => b.id === d.board)?.hint || '',
          title: d.title, body: d.body, meta: { ...d.meta }, industries: INDUSTRIES, features: FEATURES, error: d.error ? communitySay(d.error) : '',
          preview: composePreview({ title: d.title, body: d.body, meta: draftMeta(d) }) } };
      }
      if (st.view === 'post' && st.post) {
        const p = st.post, d = p.data;
        if (!d) return { ...base, modal, post: { id: p.id, loading: p.loading, error: p.error ? communitySay(p.error) : '' } };
        const mine = d.isAuthor === true, placeholder = !!d.deletedPlaceholder || d.state === 'deleted';
        const reacted = d.myReacted === true;
        const post = placeholder
          ? { id: d.id, placeholder: true, board: d.boardSlug, boardName: boardName(d.boardSlug) }
          : { id: d.id, placeholder: false, board: d.boardSlug, boardName: boardName(d.boardSlug), title: d.title || '', authorName: d.authorName || '이름 없음', when: formatWhen(d.createdAt, t), edited: !!d.editedAt,
            meta: Object.entries(d.meta || {}).filter(([k, v]) => META_LABELS[k] && typeof v === 'string' && v).map(([k, v]) => [META_LABELS[k], v]),
            blocks: splitBody(d.body, d.boardSlug), reactionCount: Number(d.reactionCount) || 0, reacted, mine, canWeb: UUID.test(d.id) };
        const qnaOwner = mine && d.boardSlug === 'qna' && !placeholder;
        const comments = p.comments.map(c => ({ id: c.id, body: c.body || '', authorName: c.authorName || '이름 없음', when: formatWhen(c.createdAt, t), accepted: !!c.accepted,
          mine: c.isAuthor === true, reactionCount: Number(c.reactionCount) || 0, reacted: c.myReacted === true, canAccept: qnaOwner && c.isAuthor !== true }));
        return { ...base, modal, post: { ...post, loading: false, error: '' }, comments, canComment: !placeholder && st.feed.signedIn !== false };
      }
      if (st.view === 'mine') {
        const m = st.mine;
        return { ...base, modal, mine: { loading: m.loading, error: m.error ? communitySay(m.error) : '', items: m.items.map(i => ({ id: i.id, targetType: i.targetType || 'post', kindName: (i.targetType || 'post') === 'comment' ? '댓글' : '글',
          state: i.state, stateLabel: STATE_LABELS[i.state] || '확인 중', reason: i.blind_reason && i.state !== 'visible' && i.state !== 'deleted' ? REASON_LABELS[i.blind_reason] || '운영 규칙 확인' : '',
          when: formatWhen(i.created_at, t), canOpen: i.state === 'visible' && (i.targetType || 'post') === 'post', appealable: appealable(i, t), appealed: !!i.appealed })) } };
      }
      const fd = st.feed;
      return { ...base, modal, feed: { loading: fd.loading, error: fd.error ? communitySay(fd.error) : '', more: fd.next != null,
        empty: !fd.loading && !fd.error && fd.loaded && !fd.items.length ? (st.q ? `「${st.q}」에 맞는 글을 찾지 못했습니다.` : st.sort === 'unanswered' ? '답을 기다리는 질문이 없습니다.' : '아직 글이 없습니다. 첫 글을 남겨 주세요.') : '',
        items: fd.items.map(i => ({ id: i.id, board: i.boardSlug, boardName: boardName(i.boardSlug), title: i.title || '', excerpt: i.bodyExcerpt || '', authorName: i.authorName || '이름 없음', when: formatWhen(i.createdAt, t),
          reactionCount: Number(i.reactionCount) || 0, reacted: i.myReacted === true, commentCount: Number(i.commentCount) || 0, answered: !!i.acceptedCommentId })) } };
    },
  };
}
