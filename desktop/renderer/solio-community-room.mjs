/* 솔리오 「커뮤니티」 방의 상태와 동작. DOM이 없다(그리기는 solio-community-view.mjs).
   설계: docs/디자인/솔리오_추가기능_20261130/커뮤니티_사람멘토_설계.md 1.2 · 1.5. 글과 자료는 synk.im 웹과 같은 서버 한 곳에 있고, 이 방은 같은 글을 앱 안에서 보인다.
   api: window.synkDesktop.solioCommunity(readFeed, readPost, createPost, editPost, createComment, acceptComment, toggleReact, report, deleteOwn, myPosts, appeal, openWeb).
   방을 열고 닫을 때마다 세대(gen)가, 읽을 때마다 읽기 번호가 올라 늦게 온 답이 다른 화면을 덮지 못한다.
   쓰던 글(새 글 · 고치는 글)은 올리거나 「쓰기 그만두기」를 누르기 전까지 지킨다. 보내기 전에 화면에서도 커뮤니티 공용 검사기로 보고, 비밀값이면 보내지 않는다 */
import { scanWithLabels, scanText } from './solio-community-scanner.mjs';
import { safeCall } from './office-feature-kit.mjs';
import { rulesCodeSay, RULES_MD_FILES, RULES_ROLE_MAX, RULES_BAN_MAX } from './office-employee-rules-model.mjs';
import { pickDefaultDepartment, pickDefaultTarget, buildRoleImport, buildMarkdownImport, hasMaskedPlaceholder, importHasExisting, importSay } from './solio-community-import.mjs';

export const COMMUNITY_BOARDS = Object.freeze([
  { id: 'all', name: '전체' },
  { id: 'cases', name: 'AI 활용 사례', hint: '맡긴 일, 쓴 기능, 전과 후, 한 줄 팁 순서로 적어 주시면 읽는 분이 바로 따라 할 수 있습니다.' },
  { id: 'qna', name: '질문과 답변', hint: '막힌 곳, 쓰는 기능, 시도해 본 것을 적어 주시면 더 빨리 답을 받습니다.' },
  { id: 'rules', name: '규칙과 지시문 공유', hint: '규칙이나 지시문 원문은 ``` 줄 사이에 넣어 주시면 읽는 분이 한 번에 복사할 수 있습니다.' },
]);
export const WRITABLE = COMMUNITY_BOARDS.filter(b => b.id !== 'all');
export const COMMUNITY_SORTS = Object.freeze([{ id: 'latest', name: '최신순' }, { id: 'bounty', name: '크레딧 의뢰순' }, { id: 'reactions', name: '공감순' }, { id: 'unanswered', name: '답변 기다림' }]);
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
  /* 3단계(크레딧 의뢰 · 1차 진단 · 비공개 진단 요청). 네온 확정 문구 그대로 */
  INSUFFICIENT_CREDITS: '사용할 수 있는 솔리오 크레딧이 부족합니다.',
  BOUNTY_QNA_ONLY: '해결 감사 크레딧은 질문과 답변 게시판에서만 걸 수 있습니다.',
  BOUNTY_LIMIT: '가입 후 7일 동안은 한 번에 100 크레딧, 하루 두 번까지 크레딧 의뢰를 올릴 수 있습니다.',
  SELF_ACCEPT_NOT_ALLOWED: '내가 쓴 댓글이나 요청에는 크레딧을 전달할 수 없습니다.',
  SELF_ASSIGN_NOT_ALLOWED: '본인이 올린 진단 요청은 직접 수락하거나 답변할 수 없습니다.',
  BOUNTY_ALREADY_AWARDED: '이미 크레딧이 전달된 질문은 채택을 바꿀 수 없습니다.',
  BOUNTY_EXPIRED: '의뢰 기간 14일이 지나 채택할 수 없습니다.',
  HAS_ANSWERS: '이미 다른 회원의 답변이 달려 있어 크레딧 의뢰를 취소하거나 글을 지울 수 없습니다.',
  EDIT_LOCKED_AFTER_ANSWERS: '다른 회원의 답변이 달린 크레딧 질문은 본문을 고칠 수 없습니다. 추가 내용은 댓글로 남겨 주세요.',
  HAS_UNSETTLED_BOUNTY: '답변이 도착한 크레딧 요청입니다. 해결 확인으로 크레딧을 전달하거나 환불 검토 요청을 선택한 뒤 지워 주세요.',
  TOO_EARLY_TO_ACCEPT: '글을 올린 직후 1분 동안은 채택할 수 없습니다. 잠시 뒤 다시 눌러 주세요.',
  INVALID_WINNER: '탈퇴했거나 활동이 제한된 회원의 답변에는 크레딧을 전달할 수 없습니다.',
  ALREADY_SETTLED: '이미 정산이 끝난 의뢰입니다.',
  ALREADY_PROCESSED: '이미 처리되거나 삭제된 요청입니다. 새 요청으로 다시 시도해 주세요.',
  WALLET_FROZEN: '크레딧 지갑이 일시 제한된 상태입니다. 운영팀에 문의해 주세요.',
  HASH_MISMATCH: '미리보기에서 확인한 내용과 달라 보내지 않았습니다. 미리보기를 다시 확인해 주세요.',
  REPLY_NOT_SHAREABLE: '답변 작성자가 비공개 전용으로 보낸 답변이라 질문과 진단서만 공유할 수 있습니다.',
  PURGED: '보관 기간이 지났거나 지워진 진단 요청이라 열 수 없습니다.',
  CONFLICT: '같은 요청 번호로 다른 내용이 들어왔습니다. 화면을 새로고침한 뒤 다시 시도해 주세요.',
  /* 화면에서만 쓰는 확인(서버 코드가 아니다) */
  BOUNTY_RANGE: '직접 입력은 10에서 2000 사이의 크레딧으로 적어 주세요.',
  DIAG_EMPTY: '어느 기능에서 막혔는지와 어떤 문제가 생겼는지 적어 주세요.',
  DIAG_SHORT: '증상을 10자 이상으로 조금 더 자세히 적어 주세요.',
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

/* ── 3단계: 솔리오 크레딧 · 1차 진단 · 비공개 진단 요청(설계 docs/디자인/솔리오_추가기능_20261130/커뮤니티_진단_크레딧_설계.md 8장 문구 그대로) ── */
export const CREDIT_COPY = Object.freeze({
  welcome: '처음 오신 기념으로 200 솔리오 크레딧을 드렸습니다. 막힌 문제가 있을 때 해결 감사 크레딧으로 걸어 보세요.',
  about: '솔리오 크레딧은 커뮤니티에서 도움을 주고받을 때 쓰는 전용 크레딧입니다. 현금으로 바꾸거나 외부로 옮길 수 없습니다.',
  filterDiag: '솔리오 진단서 포함만 보기',
  diagnoseCta: '솔리오에게 먼저 진단받기',
  diagnoseSub: '막힌 상황을 간단히 적어 주시면 솔리오가 먼저 살펴보고, 바로 확인해 볼 방법과 사람에게 전달할 진단서를 정리해 드립니다.',
  aiNotice: '입력하신 증상과 시도 내역은 개인정보를 가린 뒤 연결된 AI 도구로 전달되어 1차 진단서를 정리합니다.',
  featureLabel: '어느 기능에서 막히셨나요?',
  symptomLabel: '어떤 문제가 생겼나요?',
  symptomHint: '예: 자동 답장 메일 연결을 눌렀는데 권한 오류가 계속 뜹니다.',
  triedLabel: '이미 해 보신 일이 있다면 적어 주세요 (선택)',
  start: '솔리오로 1차 진단 시작',
  running: '솔리오가 입력하신 내용과 최근 앱 오류 기록을 정리하고 있습니다.',
  noTool: '연결된 AI 도구가 없어 기본 점검 항목과 입력하신 내용으로 진단서 초안을 만들었습니다. 내용을 다듬어 그대로 전달할 수 있습니다.',
  aiError: 'AI 도구 응답이 늦어져 기본 점검 항목과 입력하신 내용으로 진단서 초안을 만들었습니다. 내용을 다듬어 그대로 전달할 수 있습니다.',
  byokRun: '연결된 구독 도구가 없어 본인 API 키로 1차 진단을 실행합니다. 설정한 예산 안에서 소액 사용됩니다.',
  byokBtn: '내 API 키로 1차 진단 돌리기',
  selfTitle: '먼저 이 순서대로 확인해 보세요',
  selfDone: '이 방법으로 해결됐어요',
  humanTitle: '해결이 안 됐다면 정리된 진단서를 사람에게 전달하세요',
  routePublic: '커뮤니티에 공개로 올리기',
  routePublicNote: '다른 회원이나 공식 멘토, 운영팀 누구든지 보고 바로 도와줄 수 있습니다. 해결 감사 크레딧을 걸 수도 있습니다.',
  routePrivate: '멘토와 운영팀에만 비공개로 보내기',
  routePrivateNote: '가게 내부 설정처럼 공개하기 어려운 내용일 때 선택하세요. 보낸 진단서는 30일 뒤 자동으로 지워집니다.',
  maskNotice: 'API 키나 비밀번호는 올라가지 않으며, 이메일과 전화번호, 내 컴퓨터 경로의 사용자 이름은 자동으로 가려집니다.',
  agree: '위 미리보기 내용 그대로 전달하는 데 동의합니다.',
  agreePrivate: '전달된 비공개 진단서는 30일 뒤 자동 파기되며 원할 때 바로 지울 수 있습니다.',
  bountyLabel: '해결 감사 크레딧 걸기 (선택)',
  bountyNote: '답변을 채택하면 걸어 둔 크레딧이 도와주신 분께 바로 전달됩니다. 14일 동안 다른 회원의 답변이 없으면 자동으로 돌려드립니다.',
  autoReview: '자동 한도 확인이 필요해 답변은 채택하고 크레딧 지급은 운영팀 검토로 넘겼습니다. 확인이 끝나는 대로 바로 지급됩니다.',
  cancelBounty: '크레딧 의뢰 취소하고 돌려받기',
  requestReview: '운영팀에 지급 검토 요청하기',
  diagsTitle: '내 비공개 진단 요청',
  deleteNow: '지금 지우기',
  unsettledDelete: '답변이 도착한 크레딧 요청입니다. 해결 확인으로 크레딧을 전달한 뒤 지우거나, 환불 검토를 요청하면서 본문만 먼저 지울 수 있습니다.',
  share: '다른 분들도 볼 수 있게 커뮤니티에 공유하기',
  shareAgree: '위 미리보기 내용(개인정보 가림 완료)을 커뮤니티 질문과 답변 게시판에 공개로 올리는 데 동의합니다.',
  freeAccept: '도움이 된 답으로 고르기',
});
export const walletLabel = n => `내 크레딧 ${n}`;
export const escrowLabel = n => `예치 중 ${n}`;
export const acceptBountyLabel = n => `해결로 채택하고 ${n} 크레딧 전달`;
export const acceptConfirmText = n => `이 답변을 해결로 채택하고 ${n} 솔리오 크레딧을 전달할까요? 한 번 전달된 크레딧은 되돌릴 수 없습니다.`;
export const resolveLabel = n => (n > 0 ? `해결됐어요 (${n} 크레딧 전달)` : '해결됐어요');
export const BOUNTY_PRESETS = Object.freeze([['무료', '0'], ['50', '50'], ['100', '100'], ['300', '300'], ['500', '500'], ['직접 입력', 'custom']]);
export const BOUNTY_MIN = 10, BOUNTY_MAX = 2000;
/** 고른 의뢰비: 무료와 빠른 선택은 그 값, 직접 입력은 10~2000 정수만. 틀리면 null */
export function bountyAmount(pick, custom) {
  if (pick === 'custom') {
    const s = String(custom ?? '').trim();
    if (!/^\d{1,5}$/.test(s)) return null;
    const n = Number(s);
    return n >= BOUNTY_MIN && n <= BOUNTY_MAX ? n : null;
  }
  const hit = BOUNTY_PRESETS.find(p => p[1] === String(pick ?? '0') && p[1] !== 'custom');
  return hit ? Number(hit[1]) : 0;
}
/* 공개 의뢰의 미정산 상태(설계 3장 UNSETTLED)와 비공개 진단의 미정산 상태 */
export const BOUNTY_UNSETTLED = Object.freeze(['open', 'review_requested', 'review_expired']);
const PRIVATE_UNSETTLED = Object.freeze(['escrowed', 'review_requested', 'review_expired']);
const bountyText = (amount, phase) => (phase === 'open' ? { text: `${amount} 크레딧 예치됨`, tone: 'credit' } : phase === 'awarded' ? { text: `해결 완료 (${amount} 크레딧 지급)`, tone: 'ok' }
  : phase === 'review' ? { text: '크레딧 정산 검토 중', tone: 'warn' } : { text: '크레딧 의뢰 종료됨', tone: '' });
/** 공개 글의 크레딧 배지(목록과 상세가 같이 쓴다). 걸린 크레딧이 없으면 null */
export function bountyBadge(b) {
  const amount = Number(b?.amount) || 0;
  if (!b || typeof b !== 'object' || amount <= 0) return null;
  const s = b.status;
  return bountyText(amount, s === 'open' ? 'open' : s === 'awarded' ? 'awarded' : s === 'review_requested' || s === 'review_expired' ? 'review' : 'closed');
}
/** 아직 정산 전이고 채택된 답이 없는 공개 의뢰의 크레딧(없으면 0). 채택하면 이 크레딧이 답변자에게 간다 */
export function openBounty(post) {
  const b = post?.bounty, n = Number(b?.amount) || 0;
  return b && typeof b === 'object' && n > 0 && BOUNTY_UNSETTLED.includes(b.status) && !b.winnerCommentId ? n : 0;
}
/** 비공개 진단 요청의 크레딧 배지(bounty_status: none · escrowed · review_* · awarded · refunded · forfeited) */
export function privateBountyBadge(amount, status) {
  const n = Number(amount) || 0;
  if (n <= 0 || !status || status === 'none') return null;
  return bountyText(n, status === 'escrowed' ? 'open' : status === 'awarded' ? 'awarded' : status === 'review_requested' || status === 'review_expired' ? 'review' : 'closed');
}
export const DIAG_STATE_LABELS = Object.freeze({ open: '접수됨', assigned: '담당자 확인 중', answered: '답변 도착', resolved: '해결 완료', closed: '종료 및 환불됨', deleted: '삭제됨', purged: '파기됨' });
/* 1차 진단의 기능 고르기: 본체 기본 점검표(solio-community-diagnose.cjs FEATURE_CHECKS)의 기능 이름과 같다 */
export const DIAG_FEATURES = Object.freeze(['자동 답장', '사무실', '사업계획서', '디자인', '워크플로우', '계정과 로그인', '기타']);
export const DIAG_CARD_LABELS = Object.freeze(['관련 기능', '증상 요약', '확인된 환경', '시도해 본 조치', '의심되는 원인', '사람에게 확인할 질문']);
export const REPLY_LABELS = Object.freeze({ summary: '핵심 원인 한 줄', steps: '따라 할 해결 순서', prevention: '다시 막히지 않는 팁', suggestedRule: '부서 규칙 보완안' });
export const AUTHOR_BADGES = Object.freeze({ mentor: '공식 멘토', admin: 'SYNK 팀' });
const AI_TOOLS = Object.freeze({ cli_claude: 'Claude 구독 도구', cli_codex: 'Codex 구독 도구', byok: '내 API 키', none: '연결된 AI 도구 없음' });
export const LEDGER_LABELS = Object.freeze({ welcome: '처음 오신 기념', bounty_lock: '크레딧 의뢰 예치', bounty_release: '답변 채택으로 전달', bounty_earn: '답변 채택으로 받음', bounty_refund_cancel: '의뢰 취소로 돌려받음',
  bounty_refund_expired: '기간이 지나 돌려받음', bounty_refund_admin: '운영팀 환불', bounty_forfeit: '운영팀 회수', diag_lock: '비공개 진단 예치', diag_release: '진단 해결로 전달', diag_earn: '진단 답변으로 받음',
  diag_refund: '비공개 진단 환불', diag_forfeit: '비공개 진단 회수', admin_grant: '운영팀 지급', admin_revoke: '운영팀 회수' });
const strOf = v => (typeof v === 'string' ? v : '');
const listOf = v => (Array.isArray(v) ? v.filter(x => typeof x === 'string' && x.trim()) : []);
/** 확인된 환경을 사람 말 한 줄로(앱 판 · 운영체제 · AI 도구 · 최근 오류) */
export function environmentText(env) {
  if (!env || typeof env !== 'object') return '';
  const parts = [];
  if (strOf(env.appVersion)) parts.push(`앱 ${env.appVersion}`);
  const os = [strOf(env.platform), strOf(env.arch)].filter(Boolean).join(' ');
  if (os) parts.push(os);
  if (strOf(env.aiTool)) parts.push(AI_TOOLS[env.aiTool] || env.aiTool);
  const codes = listOf(env.recentErrorCodes);
  if (codes.length) parts.push(`최근 오류 ${codes.join(', ')}`);
  return parts.join(', ');
}
/** 진단 카드 여섯 칸 [항목명, 글 또는 글 목록]. 항목명은 확정 문구 그대로다 */
export function diagnosticRows(dg) {
  if (!dg || typeof dg !== 'object') return [];
  const v = [strOf(dg.feature), strOf(dg.symptom), environmentText(dg.environment), listOf(dg.triedSteps), listOf(dg.suspectedCauses), strOf(dg.humanAsk)];
  return DIAG_CARD_LABELS.map((label, i) => [label, v[i]]);
}
/** 서버 영구 멱등표에 쓰는 UUIDv4 요청 번호 */
export function newRequestId(rand = globalThis.crypto) {
  if (typeof rand?.randomUUID === 'function') return rand.randomUUID();
  const b = new Uint8Array(16);
  if (typeof rand?.getRandomValues === 'function') rand.getRandomValues(b); else for (let i = 0; i < 16; i++) b[i] = Math.floor(Math.random() * 256);
  b[6] = (b[6] & 0x0f) | 0x40; b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map(x => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}
export function formatDay(iso) {
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return '';
  const d = new Date(t);
  return `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')}`;
}
const HOUR = 3600_000;
const lines = t => String(t ?? '').split(/\r?\n/).map(s => s.trim()).filter(Boolean).slice(0, 10).map(s => [...s].slice(0, 300).join(''));
const firstLine = (t, max) => { const s = String(t ?? '').split(/\r?\n/).map(x => x.trim()).find(Boolean) || ''; const a = [...s]; return a.length > max ? a.slice(0, max - 1).join('') + '…' : s; };
const ENV_KEYS = ['appVersion', 'platform', 'arch', 'aiTool', 'recentErrorCodes'];
const envOf = env => {
  if (!env || typeof env !== 'object' || Array.isArray(env)) return null;
  const out = {};
  for (const k of ENV_KEYS) if (k === 'recentErrorCodes') out[k] = listOf(env[k]).slice(0, 5); else if (typeof env[k] === 'string') out[k] = env[k];
  return out;
};
/** 서버 진단 카드(읽은 값)를 보낼 꼴의 여덟 칸으로만 추린다(남는 칸이 있으면 본체 검사가 VALUE로 막는다) */
const diagnosticOf = dg => {
  const env = envOf(dg?.environment);
  return { feature: strOf(dg?.feature), symptom: strOf(dg?.symptom), ...(env ? { environment: env } : {}), triedSteps: listOf(dg?.triedSteps), suspectedCauses: listOf(dg?.suspectedCauses),
    humanAsk: strOf(dg?.humanAsk), selfChecks: listOf(dg?.selfChecks), ...(strOf(dg?.diagnosticSource) ? { diagnosticSource: dg.diagnosticSource } : {}) };
};

/* 「내 부서에 넣기」의 자리와 넣는 방법(2단계, 설계 1.2 · 1.5) */
export const IMPORT_TARGETS = Object.freeze([['부서 역할과 금지 사항', 'role'], ...RULES_MD_FILES.map(f => [f, f])]);
export const IMPORT_MODES = Object.freeze([['기존 내용 뒤에 덧붙이기', 'append'], ['이 내용으로 바꾸기', 'replace']]);
const IMPORT_AUTH = ['AUTH_CHANGED', 'SIGN_IN_REQUIRED', 'NOT_ALLOWED', 'FORBIDDEN'];
const targetLabel = t => (t === 'role' ? '부서 역할과 금지 사항' : t);
const deptList = v => (Array.isArray(v) ? v : []).filter(d => d && typeof d.id === 'string' && d.id).map(d => ({ id: d.id, name: String(d.name || '').trim() || '이름 없는 부서', tool: typeof d.tool === 'string' ? d.tool : '' }));
const groupNum = n => Number(n).toLocaleString('ko-KR');

/* rulesApi: 직원 규칙 다리(snapshot · saveDepartmentRules · saveMarkdown). getDepartments: 이미 읽은 사무실 부서, fetchDepartments: 아직 없을 때만 묻는 사무실 판.
   openRules(부서, { tab, file }): 넣은 뒤 그 부서의 직원 규칙 방으로. openAddDepartment: 부서가 없을 때 부서 더하기로 */
export function createSolioCommunityRoom({ api = null, changed = () => {}, copy = null, now = () => Date.now(), rulesApi = null, getDepartments = null, fetchDepartments = null, openRules = null, openAddDepartment = null, importTimeoutMs = 15000, makeId = newRequestId } = {}) {
  const fresh = () => ({
    open: false, tab: 'feed', view: 'list', board: 'all', sort: 'latest', q: '', hasDiagnostic: false,
    feed: { items: [], next: null, loading: false, error: null, signedIn: null, loaded: false }, viewer: null,
    post: null, draft: null, mine: { items: [], loading: false, error: null, loaded: false }, modal: null,
    wallet: { data: null, ledger: [], loading: false, error: null, loaded: false, welcome: false },
    diag: null, diags: { items: [], loading: false, error: null, loaded: false }, detail: null,
    live: '', busy: null, fieldSeq: 0, clearSeq: 0, clearNames: [], from: 'list',
  });
  let st = fresh(), gen = 0, feedSeq = 0, postSeq = 0, mineSeq = 0, importSeq = 0, importModalSeq = 0, walletSeq = 0, diagSeq = 0, diagsSeq = 0, detailSeq = 0;
  const call = (name, ...a) => safeCall(api, name, ...a);
  const fail = r => (r && typeof r === 'object' && r.ok !== false ? null : (r?.code || 'UNKNOWN'));
  const loginLost = code => { if (code === 'SIGN_IN_REQUIRED' || code === 'ACCOUNT_CHANGED' || code === 'AUTH_CHANGED') st.feed.signedIn = false; };
  const canImport = Boolean(rulesApi && typeof rulesApi.snapshot === 'function' && typeof rulesApi.saveDepartmentRules === 'function' && typeof rulesApi.saveMarkdown === 'function');
  const importing = () => st.modal?.kind === 'import' ? st.modal : null;
  const codeBlocks = post => (post ? splitBody(post.body, post.boardSlug).filter(b => b.type === 'code') : []);
  /* 고른 부서의 직원 규칙 판을 읽는다. 늦게 온 앞 부서 · 앞 창의 답은 버린다 */
  async function importSnap(m, { keep = false } = {}) {
    const my = gen, seq = ++importSeq, dept = m.deptId;
    m.snapLoading = true; m.snapError = null; if (!keep) m.snap = null;
    changed();
    const r = await safeCall(rulesApi, 'snapshot', dept);
    if (my !== gen || seq !== importSeq || st.modal !== m || m.deptId !== dept) return null;
    m.snapLoading = false;
    if (!r || typeof r !== 'object' || r.ok === false) {
      const code = r?.code || 'STORAGE';
      if (IMPORT_AUTH.includes(code)) loginLost(code);
      m.snap = null; m.snapError = rulesCodeSay(code);
    } else {
      m.snap = r;
      // 손님이 자리를 직접 고르기 전이면 방금 읽은 부서 도구(claude · codex)까지 반영해 기본 자리를 맞춘다
      if (!m.targetManual) {
        const listed = m.departments.find(d => d.id === dept) || null;
        m.target = pickDefaultTarget({ rawText: m.rawText, meta: m.postMeta, title: m.postTitle, body: m.postBody, department: r.department || listed });
      }
    }
    changed();
    return r;
  }
  /* 창을 연 뒤: 부서 목록(이미 읽은 것, 없으면 사무실 판) → 기본 부서와 자리 → 그 부서의 규칙 판 */
  async function importStart(m) {
    const my = gen, seq = ++importSeq;
    m.deptsLoading = true; m.deptsError = null;
    let list = [];
    try { list = deptList(typeof getDepartments === 'function' ? getDepartments() : []); } catch { list = []; }
    if (!list.length && typeof fetchDepartments === 'function') {
      let r = null;
      try { r = await fetchDepartments(); } catch { r = null; }
      if (my !== gen || seq !== importSeq || st.modal !== m) return null;
      if (!r || typeof r !== 'object' || r.ok === false) {
        const code = r?.code || 'STORAGE';
        if (IMPORT_AUTH.includes(code)) loginLost(code);
        m.departments = []; m.deptsLoading = false; m.deptsError = rulesCodeSay(code);
        changed();
        return null;
      }
      // 사무실 기능을 사용할 수 없는 계정(available: false)은 「부서 없음」으로 오인하지 않는다
      if (r.available === false) {
        m.departments = []; m.deptsLoading = false; m.deptsError = '이 계정에서는 AI 직원 부서 기능을 사용할 수 없습니다.';
        changed();
        return null;
      }
      list = deptList(r.departments);
    }
    m.departments = list; m.deptsLoading = false; m.deptsError = null;
    m.deptId = pickDefaultDepartment(list, m.postMeta?.department);
    if (!m.targetManual) m.target = pickDefaultTarget({ rawText: m.rawText, meta: m.postMeta, title: m.postTitle, body: m.postBody, department: list.find(d => d.id === m.deptId) || null });
    changed();
    return m.deptId ? importSnap(m) : null;
  }
  const importPlan = m => (!m?.snap ? null : m.target === 'role' ? buildRoleImport({ snap: m.snap, rawText: m.rawText, mode: m.mode }) : buildMarkdownImport({ snap: m.snap, fileName: m.target, rawText: m.rawText, mode: m.mode }));
  async function importApply(m) {
    if (m.done || m.deptsLoading || m.snapLoading || !m.snap) return true;
    if (st.busy) { st.live = communitySay('BUSY'); changed(); return true; }
    const plan = importPlan(m);
    if (!plan || !plan.ok) { m.error = plan?.text || rulesCodeSay(plan?.code); changed(); return true; }
    const deptId = m.deptId, target = m.target;
    const rulesSha = typeof m.snap?.rulesSha256 === 'string' && /^[a-f0-9]{64}$/.test(m.snap.rulesSha256) ? m.snap.rulesSha256 : null;
    const [name, input] = target === 'role'
      ? ['saveDepartmentRules', { departmentId: deptId, ...(plan.roleChanged ? { role: plan.role } : {}), ...(plan.bansChanged ? { prohibitions: plan.bans } : {}), ...(rulesSha ? { expectedRulesSha256: rulesSha } : {}) }]
      : ['saveMarkdown', { departmentId: deptId, fileName: target, content: plan.contentToSave, expectedSha256: plan.expectedSha256 ?? null, ...(plan.expectedFolderToken ? { expectedFolderToken: plan.expectedFolderToken } : {}) }];
    const my = gen, mySeq = ++importSeq;
    st.busy = 'import'; m.error = null; m.conflict = false;
    changed();
    // 저장 응답이 끝없이 지연되어 앱이 잠기지 않도록 제한 시간을 둔다(시간 초과 시 잠금을 풀고 최신 내용 확인을 안내한다)
    const callPromise = safeCall(rulesApi, name, input);
    let res, timedOut = false, timer = null;
    if (Number.isFinite(importTimeoutMs) && importTimeoutMs > 0) {
      res = await Promise.race([
        callPromise,
        new Promise(resolve => {
          timer = setTimeout(() => { timedOut = true; resolve({ ok: false, code: 'TIMEOUT' }); }, importTimeoutMs);
          timer?.unref?.();
        }),
      ]);
      if (timer !== null) clearTimeout(timer);
    } else res = await callPromise;
    if (my !== gen || mySeq !== importSeq) return true;
    st.busy = null;
    if (st.modal !== m) { changed(); return true; }
    if (timedOut) {
      importSeq += 1;
      m.conflict = true;
      m.error = '저장 응답이 늦어 결과를 확인하지 못했습니다. 최신 내용을 다시 불러와 반영되었는지 확인해 주세요.';
      changed();
      return true;
    }
    if (!res || res.ok === false) {
      const code = res?.code || 'STORAGE';
      if (code === 'CONFLICT') m.conflict = true;
      if (IMPORT_AUTH.includes(code)) loginLost(code);
      m.error = importSay(code);
      changed();
      return true;
    }
    const deptName = m.departments.find(d => d.id === deptId)?.name || m.snap?.department?.name || '이 부서';
    m.done = { deptId, deptName, target, tab: target === 'role' ? 'role' : 'md', file: target === 'role' ? 'CLAUDE.md' : target, targetLabel: targetLabel(target), hadMask: !!plan.hadMask };
    st.live = `${deptName}의 ${m.done.targetLabel}에 적용했습니다.`;
    changed();
    return true;
  }
  /* 창 장면: 뷰가 그대로 그릴 값만 */
  function importScene(m) {
    const plan = importPlan(m), existing = importHasExisting(m.snap, m.target), loading = m.deptsLoading || m.snapLoading;
    let preview = null;
    if (plan?.ok && plan.target === 'role') preview = { kind: 'role', summary: `부서 역할 ${groupNum(plan.roleLength)} / ${groupNum(RULES_ROLE_MAX)}자, 금지 사항 ${plan.banCount} / ${RULES_BAN_MAX}건`, role: plan.role, bans: [...plan.bans],
      added: plan.addedBansCount, skipped: plan.skippedDupBansCount };
    else if (plan?.ok) preview = { kind: 'md', summary: `${plan.target}, 적용 후 ${plan.sizeText} / ${plan.maxSizeText}`, text: plan.text, file: plan.target };
    return { kind: 'import', modalId: m.modalId, title: m.done ? '내 부서에 적용했습니다' : '내 부서에 규칙 넣기', target: `post:${m.targetId}${m.done ? ':done' : ''}`, postTitle: m.postTitle,
      departments: m.departments.map(d => [d.name, d.id]), deptId: m.deptId, deptsLoading: !!m.deptsLoading, deptsError: m.deptsError || '', noDepts: !m.deptsLoading && !m.deptsError && !m.departments.length,
      targets: IMPORT_TARGETS.map(t => [...t]), into: m.target, modes: IMPORT_MODES.map(x => [...x]), mode: m.mode, loading, snapLoading: !!m.snapLoading, snapError: m.snapError || '',
      hasExisting: existing, replaceWarn: m.mode === 'replace' && existing, emptyNote: !!m.snap && plan?.ok === true && !existing, hadMask: hasMaskedPlaceholder(m.rawText),
      plan: plan ? { ok: plan.ok === true, code: plan.code || '', text: plan.ok ? '' : plan.text || '' } : null, preview,
      canApply: !loading && !!m.snap && plan?.ok === true && !st.busy && !m.done, busy: st.busy === 'import' || st.busy === 'open-rules' || st.busy === 'open-add', conflict: !!m.conflict, error: m.error || '',
      done: m.done ? { ...m.done } : null };
  }

  async function loadFeed({ append = false } = {}) {
    const my = gen, seq = ++feedSeq;
    st.feed.loading = true; st.feed.error = null; if (!append) st.feed.next = null;
    changed();
    // 크레딧 의뢰순은 크레딧이 걸린 글만, 진단서 필터는 체크했을 때만 붙인다(안 쓸 때는 칸을 보내지 않는다)
    const r = await call('readFeed', { board: st.board, sort: st.sort, q: st.q || undefined, page: append ? st.feed.next ?? undefined : undefined,
      ...(st.sort === 'bounty' ? { onlyBounty: true } : {}), ...(st.hasDiagnostic ? { hasDiagnostic: true } : {}) });
    if (my !== gen || seq !== feedSeq) return null;
    st.feed.loading = false;
    const code = fail(r);
    if (code) { st.feed.error = code; if (!append) st.feed.items = []; changed(); return r; }
    const items = Array.isArray(r.posts) ? r.posts.filter(i => i && typeof i.id === 'string') : [];
    st.feed.items = append ? [...st.feed.items, ...items.filter(i => !st.feed.items.some(x => x.id === i.id))] : items;
    // 서버는 page · hasMore로 답한다. 다음 쪽 번호만 들고 있는다
    st.feed.next = r.hasMore === true && Number.isInteger(r.page) ? r.page + 1 : null;
    st.feed.signedIn = typeof r.signedIn === 'boolean' ? r.signedIn : st.feed.signedIn;
    if (r.viewer && typeof r.viewer === 'object') {
      st.viewer = r.viewer;
      const cb = r.viewer.creditBalance;
      const wd = st.wallet.data;
      if (cb && typeof cb === 'object' && wd && (Number(cb.available) !== Number(wd.available) || Number(cb.escrowed) !== Number(wd.escrowed) || Boolean(cb.frozen) !== Boolean(wd.frozen))) {
        st.wallet = { ...st.wallet, data: { ...wd, available: Number(cb.available) || 0, escrowed: Number(cb.escrowed) || 0, frozen: cb.frozen === true }, loaded: false };
      }
    }
    st.feed.loaded = true;
    changed();
    // 로그인한 회원은 지갑을 한 번 읽는다(첫 방문이면 이때 웰컴 크레딧이 들어온다)
    if (st.feed.signedIn === true && !st.wallet.loaded && !st.wallet.loading) void loadWallet();
    return r;
  }
  async function loadWallet() {
    const my = gen, seq = ++walletSeq;
    st.wallet.loading = true; st.wallet.error = null;
    const r = await call('wallet');
    if (my !== gen || seq !== walletSeq) return null;
    const code = fail(r) || (!r.wallet || typeof r.wallet !== 'object' ? 'UNKNOWN' : null);
    if (code) { loginLost(code); st.wallet = { ...st.wallet, loading: false, error: code, loaded: false }; changed(); return r; }
    st.wallet = { data: r.wallet, ledger: Array.isArray(r.ledger) ? r.ledger.filter(e => e && typeof e === 'object') : [], loading: false, error: null, loaded: true, welcome: st.wallet.welcome || r.welcomeJustGranted === true };
    if (st.viewer && typeof st.viewer === 'object') {
      st.viewer = { ...st.viewer, creditBalance: { available: Number(r.wallet.available) || 0, escrowed: Number(r.wallet.escrowed) || 0, frozen: r.wallet.frozen === true } };
    }
    changed();
    return r;
  }
  async function loadDiags() {
    const my = gen, seq = ++diagsSeq;
    st.diags = { ...st.diags, loading: true, error: null };
    changed();
    const r = await call('listDiagnostics');
    if (my !== gen || seq !== diagsSeq) return null;
    const code = fail(r);
    if (code) { loginLost(code); st.diags = { items: [], loading: false, error: code, loaded: true }; changed(); return r; }
    st.diags = { items: Array.isArray(r.items) ? r.items.filter(i => i && typeof i.id === 'string') : [], loading: false, error: null, loaded: true };
    changed();
    return r;
  }
  async function loadDetail(id, { keepLive = false } = {}) {
    const my = gen, seq = ++detailSeq;
    const prevDraft = st.detail?.id === id ? (st.detail.followupDraft || '') : '';
    st.detail = { id, loading: true, error: null, data: null, replies: [], followupDraft: prevDraft };
    if (!keepLive) st.live = '';
    changed();
    const r = await call('readDiagnostic', id);
    if (my !== gen || seq !== detailSeq || st.detail?.id !== id) return null;
    const code = fail(r) || (!r.diagnostic ? 'NOT_FOUND' : null);
    if (code) { loginLost(code); st.detail = { id, loading: false, error: code, data: null, replies: [], followupDraft: st.detail?.followupDraft || '' }; changed(); return r; }
    st.detail = { id, loading: false, error: null, data: r.diagnostic, replies: Array.isArray(r.replies) ? r.replies.filter(x => x && typeof x === 'object') : [], followupDraft: st.detail?.followupDraft || '' };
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
  const tabView = () => (st.tab === 'mine' ? 'mine' : st.tab === 'diagnostics' ? 'diagnostics' : 'list');
  const backToList = () => { st.view = tabView(); st.post = null; st.detail = null; st.modal = null; st.live = ''; st.fieldSeq += 1; changed(); };
  function startDraft(mode, base = {}) {
    const keep = st.draft && st.draft.mode === mode && st.draft.postId === (base.postId || null);
    if (!keep) {
      st.draft = { mode, postId: base.postId || null, board: base.board || (WRITABLE.some(b => b.id === st.board) ? st.board : 'cases'),
        title: base.title || '', body: base.body || '', meta: { industry: base.meta?.industry || '', feature: base.meta?.feature || '', department: base.meta?.department || '' },
        // 고칠 때 편집기에 없는 칸(before · after · ruleSource · fileName 등)은 지우지 않고 그대로 보낸다
        keepMeta: mode === 'edit' ? keptMeta(base.meta) : {}, error: null, bountyPick: '0', bountyCustom: '', requestId: null, requestFor: null };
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
    if (typeof f['cm-bounty-custom'] === 'string') d.bountyCustom = f['cm-bounty-custom'];
  }
  /* 1차 진단 칸을 받는다. 미리보기를 만든 뒤 내용이 바뀌면 미리보기와 동의를 거둔다(보낼 글과 동의한 글이 같아야 한다) */
  function takeDiag(f) {
    const d = st.diag;
    if (!d) return false;
    const map = d.step === 'result'
      ? [['dg-title', 'title'], ['dg-feature', 'card.feature'], ['dg-symptom', 'card.symptom'], ['dg-tried', 'card.tried'], ['dg-causes', 'card.causes'], ['dg-ask', 'card.ask'], ['cm-bounty-custom', 'bountyCustom']]
      : [['dg-in-feature', 'feature'], ['dg-in-symptom', 'symptom'], ['dg-in-tried', 'tried']];
    let moved = false;
    for (const [name, path] of map) {
      if (typeof f[name] !== 'string') continue;
      const [a, b] = path.split('.'), box = b ? d[a] : d, key = b || a;
      if (!box || box[key] === f[name]) continue;
      box[key] = f[name]; moved = true;
    }
    if (moved && d.consent) { d.consent = null; d.agree = false; return true; }
    return false;
  }
  /* 공유 창의 제목과 본문. 바뀌면 미리보기와 동의를 거두고 미리보기 가능 상태도 즉시 갱신한다 */
  function takePublish(f) {
    const m = st.modal;
    if (m?.kind !== 'publish') return false;
    const beforeReady = !!m.title.trim() && !!m.body.trim();
    let moved = false;
    for (const [name, key] of [['cm-pub-title', 'title'], ['cm-pub-body', 'body']]) if (typeof f[name] === 'string' && m[key] !== f[name]) { m[key] = f[name]; moved = true; }
    if (!moved) return false;
    const afterReady = !!m.title.trim() && !!m.body.trim();
    if (m.consent) { m.consent = null; m.agree = false; return true; }
    return beforeReady !== afterReady;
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
    // 해결 감사 크레딧은 질문과 답변 게시판의 새 글에만 건다. 바운티 글은 전송 내용별 영구 requestId를 유지한다
    const amount = d.mode === 'new' && d.board === 'qna' ? bountyAmount(d.bountyPick, d.bountyCustom) : 0;
    if (amount === null) { d.error = 'BOUNTY_RANGE'; changed(); return true; }
    let bountyExtra = {};
    if (d.mode === 'new' && amount > 0) {
      const sig = JSON.stringify({ board: d.board, ...out, bountyCredits: amount });
      if (!d.requestId || d.requestFor !== sig) { d.requestId = makeId(); d.requestFor = sig; }
      bountyExtra = { bountyCredits: amount, requestId: d.requestId };
    }
    const r = d.mode === 'edit' ? await send('editPost', { postId: d.postId, ...out }, 'compose') : await send('createPost', { board: d.board, ...out, ...bountyExtra }, 'compose');
    if (!r) return true;
    if (r.ok === false) {
      if (st.draft === d) {
        d.error = r.code;
        if (['ALREADY_PROCESSED', 'CONFLICT'].includes(r.code)) { d.requestId = null; d.requestFor = null; }
      }
      changed(); return true;
    }
    const id = d.mode === 'edit' ? d.postId : (typeof r.id === 'string' ? r.id : null);
    const masked = r.masked === true || pv.maskTotal > 0;
    st.draft = null;
    st.feed.loaded = false; st.mine.loaded = false;
    if (amount > 0) void loadWallet();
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
  const reloadView = () => (st.view === 'post' && st.post?.id ? loadPost(st.post.id, { keepLive: true }) : st.view === 'mine' ? loadMine()
    : st.view === 'diagnostic' && st.detail?.id ? loadDetail(st.detail.id, { keepLive: true }) : st.view === 'diagnostics' ? loadDiags() : loadFeed());

  /* ── 1차 진단: 입력 → 본체 diagnoseLocal(개인정보 가림 · 도구 없으면 기본 점검 초안) → 결과와 진단서 다듬기 → prepareConsent 미리보기 → 동의 → 전송 ── */
  const freshDiag = () => ({ step: 'input', feature: '', symptom: '', tried: '', error: null, byokRun: false, result: null, card: null, route: 'public', bountyPick: '0', bountyCustom: '',
    title: '', consent: null, agree: false, requestId: null, requestFor: null });
  async function runDiagnose(useByok = false) {
    const d = st.diag;
    if (!d) return true;
    const feature = d.feature.trim(), symptom = d.symptom.trim(), tried = d.tried.trim();
    if (!feature || !symptom) { d.error = 'DIAG_EMPTY'; changed(); return true; }
    // 본체가 한 번 더 보지만, 비밀값은 화면에서부터 내보내지 않는다
    if ([feature, symptom, tried].some(t => t && scanText(t).blocked)) { d.error = 'SECRET_DETECTED'; changed(); return true; }
    if (charLength(symptom) < 10) { d.error = 'DIAG_SHORT'; changed(); return true; }
    if (st.busy) { st.live = communitySay('BUSY'); changed(); return true; }
    const my = gen, seq = ++diagSeq, was = d.step;
    st.busy = 'diagnose'; d.step = 'running'; d.byokRun = useByok; d.error = null; changed();
    const r = await call('diagnoseLocal', { feature, symptom, ...(tried ? { triedNote: tried } : {}), ...(useByok ? { useByok: true } : {}) });
    if (my !== gen || seq !== diagSeq) return true;
    st.busy = null;
    if (st.diag !== d) { changed(); return true; }
    const dg = r?.draftDiagnostic;
    const code = fail(r) || (!dg || typeof dg !== 'object' ? 'UNKNOWN' : null);
    if (code) { loginLost(code); if (useByok) d.byokRun = false; d.step = was === 'result' ? 'result' : 'input'; d.error = code; changed(); return true; }
    d.result = { source: strOf(r.diagnosticSource) || strOf(dg.diagnosticSource) || 'local_fallback', fallbackReason: r.fallbackReason === 'no_tool' || r.fallbackReason === 'ai_error' ? r.fallbackReason : null,
      byokAvailable: r.byokAvailable === true, preMasked: r.preMasked === true, selfChecks: listOf(dg.selfChecks), environment: envOf(dg.environment) };
    d.card = { feature: strOf(dg.feature) || feature, symptom: strOf(dg.symptom) || symptom, tried: listOf(dg.triedSteps).join('\n'), causes: listOf(dg.suspectedCauses).join('\n'), ask: strOf(dg.humanAsk) };
    d.title = firstLine(d.card.symptom, 80);
    d.consent = null; d.agree = false; d.step = 'result';
    if (st.view === 'diagnose') st.fieldSeq += 1;
    changed();
    return true;
  }
  /* 다듬은 진단서(보낼 꼴). 줄마다 한 항목이고 10개, 300자까지 */
  const diagPayload = d => ({ feature: d.card.feature.trim(), symptom: d.card.symptom.trim(), ...(d.result.environment ? { environment: d.result.environment } : {}),
    triedSteps: lines(d.card.tried), suspectedCauses: lines(d.card.causes), humanAsk: d.card.ask.trim(), selfChecks: d.result.selfChecks.slice(0, 10), diagnosticSource: d.result.source });
  async function diagPreview() {
    const d = st.diag;
    if (!d || d.step !== 'result' || !d.card) return true;
    const amount = bountyAmount(d.bountyPick, d.bountyCustom);
    if (amount === null) { d.error = 'BOUNTY_RANGE'; changed(); return true; }
    const diagnostic = diagPayload(d);
    if (!diagnostic.feature || !diagnostic.symptom) { d.error = 'DIAG_EMPTY'; changed(); return true; }
    const route = d.route;
    const payload = route === 'public'
      ? { kind: 'public_post_diagnostic', title: d.title.trim() || firstLine(diagnostic.symptom, 80), body: diagnostic.humanAsk || diagnostic.symptom, meta: null, bountyCredits: amount, diagnostic }
      : { kind: 'private_diagnostic', bountyCredits: amount, diagnostic };
    d.error = null;
    const r = await send('prepareConsent', payload, 'consent');
    if (!r || st.diag !== d) return true;
    if (r.ok === false || typeof r.consentHash !== 'string') { d.error = r.code || 'UNKNOWN'; changed(); return true; }
    // 미리보기를 만드는 사이 전달 방식이 바뀌었으면 쓰지 않는다
    if (d.route !== route) { changed(); return true; }
    d.consent = { route, consentHash: r.consentHash, masked: r.masked === true, diagnostic: r.diagnostic, bountyCredits: Number(r.bountyCredits) || 0, title: strOf(r.title), body: strOf(r.body), meta: r.meta ?? null };
    d.agree = false;
    changed();
    return true;
  }
  async function diagSend() {
    const d = st.diag, c = d?.consent;
    if (!d || !c || !d.agree) return true;
    // 같은 동의(같은 해시)를 다시 보낼 때는 같은 요청 번호를 쓴다. 내용이 바뀌면 새 번호다
    if (!d.requestId || d.requestFor !== c.consentHash) { d.requestId = makeId(); d.requestFor = c.consentHash; }
    const r = c.route === 'public'
      ? await send('createPost', { board: 'qna', title: c.title, body: c.body, ...(c.meta ? { meta: c.meta } : {}), bountyCredits: c.bountyCredits, diagnostic: c.diagnostic, consentHash: c.consentHash, requestId: d.requestId }, 'diag-send')
      : await send('createDiagnostic', { diagnostic: c.diagnostic, consentHash: c.consentHash, bountyCredits: c.bountyCredits, requestId: d.requestId }, 'diag-send');
    if (!r) return true;
    if (r.ok === false) {
      if (st.diag === d) {
        d.error = r.code;
        if (r.code === 'HASH_MISMATCH') { d.consent = null; d.agree = false; }
        if (['HASH_MISMATCH', 'ALREADY_PROCESSED', 'CONFLICT'].includes(r.code)) { d.requestId = null; d.requestFor = null; }
      }
      changed();
      return true;
    }
    st.diag = null; st.feed.loaded = false; st.mine.loaded = false; st.diags.loaded = false;
    if (c.bountyCredits > 0) void loadWallet();
    st.modal = null; st.fieldSeq += 1;
    if (c.route === 'public') {
      if (r.pendingReview === true) { st.tab = 'mine'; st.view = 'mine'; st.post = null; st.live = PENDING_MESSAGE; await loadMine(); return true; }
      st.live = '진단서를 커뮤니티에 올렸습니다.' + (c.masked ? ' 개인정보로 보이는 부분은 가린 채로 올렸습니다.' : '');
      const id = typeof r.id === 'string' ? r.id : typeof r.postId === 'string' ? r.postId : null;
      st.tab = 'feed';
      if (id) { st.view = 'post'; await loadPost(id, { keepLive: true }); } else { st.view = 'list'; void loadFeed(); }
      return true;
    }
    st.tab = 'diagnostics'; st.post = null;
    st.live = '진단서를 멘토와 운영팀에게 비공개로 보냈습니다.';
    const id = typeof r.diagnostic?.id === 'string' ? r.diagnostic.id : null;
    if (id) { st.view = 'diagnostic'; await loadDetail(id, { keepLive: true }); } else { st.view = 'diagnostics'; await loadDiags(); }
    return true;
  }
  /* 비공개 진단 요청 상세에서 쓰는 값 */
  const staffReplies = () => (st.detail?.replies || []).filter(x => x.authorRole === 'mentor' || x.authorRole === 'admin');
  const detailUnsettled = dg => (Number(dg?.bountyAmount) || 0) > 0 && PRIVATE_UNSETTLED.includes(dg?.bountyStatus);
  const resolveAmount = dg => { const last = staffReplies().at(-1); return detailUnsettled(dg) && !last?.waiveBounty ? Number(dg.bountyAmount) || 0 : 0; };
  async function diagResolve() {
    const dg = st.detail?.data;
    if (!dg || dg.state !== 'answered') return true;
    const id = dg.id || st.detail.id, last = staffReplies().at(-1);
    const r = await send('resolveDiagnostic', { diagnosticId: id, ...(last?.id ? { replyId: last.id } : {}) }, 'diag-resolve');
    if (!r) return true;
    if (r.ok === false) { if (st.modal) st.modal.error = r.code; else st.live = communitySay(r.code); changed(); return true; }
    st.modal = null; st.diags.loaded = false;
    const n = Number(r.awardedAmount) || 0;
    st.live = r.bountyOutcome === 'awarded' ? `해결 확인과 함께 ${n || resolveAmount(dg)} 크레딧을 전달했습니다.` : r.bountyOutcome === 'refunded' ? '해결 확인을 마쳤고 걸어 둔 크레딧은 돌려드렸습니다.'
      : r.bountyOutcome === 'review_requested' ? CREDIT_COPY.autoReview : '해결 확인을 마쳤습니다.';
    if (r.bountyOutcome && r.bountyOutcome !== 'none') void loadWallet();
    await loadDetail(id, { keepLive: true });
    return true;
  }

  return {
    isOpen: () => st.open,
    isImportBusy: () => st.open && st.busy === 'import',
    /* 연다. postId가 있으면 그 글로 바로 간다(직원 규칙의 「커뮤니티에서 보기」) */
    open({ postId = null } = {}) {
      if (!st.open) { gen += 1; st = { ...fresh(), open: true }; void loadFeed(); }
      if (typeof postId === 'string' && postId) { st.tab = 'feed'; void goPost(postId); }
      changed();
      return true;
    },
    /* force: false는 상단 「커뮤니티」 · 「돌아가기」처럼 사용자가 닫는 경로다. 내 부서에 저장 응답을 기다리는 중이면 닫지 않고 안내한다.
       계정 전환 · 로그아웃 · 화면 정리는 force: true(기본값)로 즉시 닫는다 */
    close({ force = true } = {}) {
      if (!st.open) return false;
      if (!force && st.busy === 'import') { st.live = '내 부서에 넣는 중입니다. 끝나면 결과를 보여 드립니다.'; changed(); return false; }
      gen += 1; st = fresh(); changed(); return true;
    },
    /* Esc: 모달 → 글 · 글쓰기 → 목록 순서로 한 걸음씩. 더 갈 곳이 없으면 false(방을 닫는다) */
    escape() {
      if (!st.open) return false;
      // 내 부서에 저장하는 동안은 창을 닫지 않는다(답이 오면 결과를 보인다)
      if (st.modal && st.busy === 'import') return true;
      if (st.modal) { if (importing()) importSeq += 1; st.modal = null; changed(); return true; }
      if (st.view === 'compose') { st.view = st.from === 'post' && st.post ? 'post' : tabView(); st.fieldSeq += 1; changed(); return true; }
      if (st.view === 'diagnose') { st.view = st.from === 'post' && st.post ? 'post' : st.from === 'diagnostic' && st.detail ? 'diagnostic' : tabView(); st.fieldSeq += 1; changed(); if (st.view === 'list' && !st.feed.loaded) void loadFeed(); return true; }
      if (st.view === 'post') { backToList(); if (!st.feed.loaded && st.view === 'list') void loadFeed(); return true; }
      if (st.view === 'diagnostic') { st.tab = 'diagnostics'; backToList(); if (!st.diags.loaded) void loadDiags(); return true; }
      return false;
    },
    async handle(p) {
      const a = String(p?.act || ''), arg = p?.arg == null ? '' : String(p.arg), f = p?.fields && typeof p.fields === 'object' ? p.fields : {};
      if (!st.open) return false;
      const my = gen;
      // 내 부서에 저장 응답을 기다리는 동안 뒤쪽 탭 · 목록 · 글 전환이 모달을 지우지 못하게 막는다
      if (st.busy === 'import' && importing() && !a.startsWith('cm-import') && a !== 'cm-modal-close') {
        st.live = '내 부서에 넣는 중입니다. 끝나면 결과를 보여 드립니다.';
        changed();
        return true;
      }
      switch (a) {
        case 'cm-input': {
          if (st.view === 'compose') takeDraft(f);
          if (st.modal && typeof f['cm-modal-text'] === 'string') st.modal.reason = f['cm-modal-text'];
          if (st.detail && typeof f['cm-diag-followup'] === 'string') st.detail.followupDraft = f['cm-diag-followup'];
          const a1 = st.view === 'diagnose' ? takeDiag(f) : false, a2 = takePublish(f);
          if (a1 || a2) changed();
          return true;
        }
        case 'cm-tab':
          if (arg === 'mine') { st.tab = 'mine'; st.view = 'mine'; st.post = null; st.detail = null; st.modal = null; st.live = ''; st.fieldSeq += 1; void loadMine(); return true; }
          if (arg === 'diagnostics') { st.tab = 'diagnostics'; st.view = 'diagnostics'; st.post = null; st.detail = null; st.modal = null; st.live = ''; st.fieldSeq += 1; void loadDiags(); return true; }
          if (arg === 'feed') { st.tab = 'feed'; backToList(); if (!st.feed.loaded) void loadFeed(); return true; }
          return true;
        case 'cm-board': if (COMMUNITY_BOARDS.some(b => b.id === arg)) { st.board = arg; st.tab = 'feed'; st.view = 'list'; st.post = null; st.fieldSeq += 1; void loadFeed(); } return true;
        case 'cm-sort': if (COMMUNITY_SORTS.some(s => s.id === arg)) { st.sort = arg; st.view = 'list'; void loadFeed(); } return true;
        case 'cm-filter-diag': st.hasDiagnostic = !st.hasDiagnostic; st.tab = 'feed'; st.view = 'list'; st.post = null; void loadFeed(); return true;
        case 'cm-wallet':
          if (st.feed.signedIn !== true) return true;
          if (!st.wallet.loading) void loadWallet();
          return openModal('wallet', { targetType: 'wallet', targetId: 'me' });
        /* ── 1차 진단 ── */
        case 'cm-diagnose':
          if (st.feed.signedIn === false) { st.live = communitySay('SIGN_IN_REQUIRED'); changed(); return true; }
          if (!st.diag) st.diag = freshDiag();
          if (st.view !== 'diagnose') st.from = st.view;
          st.view = 'diagnose'; st.modal = null; st.live = ''; st.fieldSeq += 1; changed();
          return true;
        case 'cm-diag-start': if (st.diag && st.diag.step === 'input') { takeDiag(f); return runDiagnose(false); } return true;
        case 'cm-diag-byok': {
          const d = st.diag;
          if (!d || d.step !== 'result' || !d.result?.byokAvailable) return true;
          return runDiagnose(true);
        }
        case 'cm-diag-solved':
          if (!st.diag || st.busy) return true;
          st.diag = null; st.tab = 'feed'; st.view = 'list'; st.fieldSeq += 1;
          st.live = '해결되셨다니 다행입니다. 다음에 막히면 언제든 다시 진단받아 보세요.';
          changed(); if (!st.feed.loaded) void loadFeed();
          return true;
        case 'cm-diag-reset':
          if (st.busy) return true;
          st.diag = freshDiag(); st.view = 'diagnose'; st.live = ''; st.fieldSeq += 1; changed();
          return true;
        case 'cm-diag-route': {
          const d = st.diag;
          if (!d || d.step !== 'result' || st.busy || (arg !== 'public' && arg !== 'private') || d.route === arg) return true;
          takeDiag(f); d.route = arg; d.consent = null; d.agree = false; d.error = null; changed();
          return true;
        }
        case 'cm-bounty': {
          if (!BOUNTY_PRESETS.some(p => p[1] === arg) || st.busy) return true;
          if (st.view === 'compose' && st.draft) { takeDraft(f); st.draft.bountyPick = arg; st.draft.error = null; changed(); return true; }
          const d = st.diag;
          if (st.view === 'diagnose' && d?.step === 'result') { takeDiag(f); d.bountyPick = arg; d.consent = null; d.agree = false; d.error = null; changed(); }
          return true;
        }
        case 'cm-diag-preview': if (st.diag) { takeDiag(f); return diagPreview(); } return true;
        case 'cm-diag-agree': if (st.diag?.consent && !st.busy) { st.diag.agree = !st.diag.agree; changed(); } return true;
        case 'cm-diag-send': return diagSend();
        /* ── 내 비공개 진단 요청 ── */
        case 'cm-diag-open': if (arg) { st.tab = 'diagnostics'; st.view = 'diagnostic'; st.modal = null; st.fieldSeq += 1; void loadDetail(arg); } return true;
        case 'cm-diag-followup': {
          const dg = st.detail?.data;
          if (!dg) return true;
          const rawMsg = typeof f['cm-diag-followup'] === 'string' ? f['cm-diag-followup'] : (st.detail.followupDraft || '');
          st.detail.followupDraft = rawMsg;
          const message = rawMsg.trim();
          if (!message) { st.live = '보충 설명을 적어 주세요.'; changed(); return true; }
          const scan = scanText(message);
          if (scan.blocked) { st.live = communitySay('SECRET_DETECTED'); changed(); return true; }
          const id = dg.id || st.detail.id;
          const r = await send('followupDiagnostic', { diagnosticId: id, message: scan.masked }, 'diag-followup');
          if (!r) return true;
          if (r.ok === false) { st.live = communitySay(r.code); changed(); return true; }
          if (st.detail?.id === id) st.detail.followupDraft = '';
          st.clearSeq += 1; st.clearNames = ['cm-diag-followup'];
          st.live = '보충 설명을 보냈습니다.' + (scan.maskTotal || r.masked === true ? ' 개인정보로 보이는 부분은 가린 채로 보냈습니다.' : '');
          await loadDetail(id, { keepLive: true });
          return true;
        }
        case 'cm-diag-resolve': return diagResolve();
        case 'cm-diag-delete': {
          const dg = st.detail?.data;
          if (!dg || dg.state === 'deleted' || dg.state === 'purged') return true;
          return openModal('diag-delete', { targetType: 'diagnostic', targetId: dg.id || st.detail.id }, { unsettled: staffReplies().length > 0 && detailUnsettled(dg) });
        }
        case 'cm-diag-delete-yes': {
          const m = st.modal;
          if (!m || m.kind !== 'diag-delete') return true;
          const withReview = arg === 'review';
          if (m.unsettled && !withReview) return true;
          const r = await send('deleteDiagnostic', { diagnosticId: m.targetId, ...(withReview ? { deleteWithReview: true } : {}) }, 'diag-delete');
          if (!r) return true;
          if (r.ok === false) { if (st.modal === m) { m.error = r.code; if (r.code === 'HAS_UNSETTLED_BOUNTY') m.unsettled = true; } changed(); return true; }
          st.modal = null; st.diags.loaded = false;
          const back = Number(r.refunded) || 0;
          st.tab = 'diagnostics'; st.view = 'diagnostics'; st.detail = null; st.fieldSeq += 1;
          await loadDiags();
          st.live = '진단 요청을 지웠습니다.' + (back > 0 ? ` 걸어 둔 ${back} 크레딧을 돌려드렸습니다.` : '') + (r.reviewQueued ? ' 크레딧 정산은 운영팀이 검토합니다.' : '');
          if (back > 0 || r.reviewQueued) void loadWallet();
          changed();
          return true;
        }
        case 'cm-diag-delete-resolve': if (st.modal?.kind === 'diag-delete') return diagResolve(); return true;
        case 'cm-diag-publish': {
          const dg = st.detail?.data;
          if (!dg || dg.state !== 'resolved' || dg.publishedOnce) return true;
          const share = staffReplies().filter(x => x.allowPublicShare === true).at(-1) || null;
          return openModal('publish', { targetType: 'diagnostic', targetId: dg.id || st.detail.id }, { title: firstLine(dg.symptom, 80), body: strOf(dg.humanAsk) || strOf(dg.symptom),
            shareReply: share, includeReply: false, consent: null, agree: false });
        }
        case 'cm-pub-include': { const m = st.modal; if (m?.kind === 'publish' && m.shareReply && !st.busy) { takePublish(f); m.includeReply = !m.includeReply; m.consent = null; m.agree = false; changed(); } return true; }
        case 'cm-pub-preview': {
          const m = st.modal;
          if (m?.kind !== 'publish') return true;
          takePublish(f);
          const dg = st.detail?.data, title = m.title.trim(), body = m.body.trim();
          if (!dg || !title || !body) { m.error = 'VALUE'; changed(); return true; }
          const inc = m.includeReply && !!m.shareReply;
          const r = await send('prepareConsent', { kind: 'publish_diagnostic_to_qna', diagnosticId: m.targetId, title, body, diagnostic: diagnosticOf(dg), includeReply: inc,
            ...(inc ? { replyId: m.shareReply.id, reply: { summary: m.shareReply.summary, steps: m.shareReply.steps, prevention: m.shareReply.prevention, suggestedRule: m.shareReply.suggestedRule } } : {}) }, 'consent');
          if (!r || st.modal !== m) return true;
          if (r.ok === false || typeof r.consentHash !== 'string') { m.error = r.code || 'UNKNOWN'; changed(); return true; }
          m.error = null; m.agree = false;
          m.consent = { consentHash: r.consentHash, title: strOf(r.title), body: strOf(r.body), diagnostic: r.diagnostic, includeReply: r.includeReply === true, replyId: r.replyId || null, replyBody: strOf(r.replyBody), masked: r.masked === true };
          changed();
          return true;
        }
        case 'cm-pub-agree': { const m = st.modal; if (m?.kind === 'publish' && m.consent && !st.busy) { m.agree = !m.agree; changed(); } return true; }
        case 'cm-pub-send': {
          const m = st.modal, c = m?.consent;
          if (m?.kind !== 'publish' || !c || !m.agree) return true;
          const r = await send('publishDiagnosticToQna', { diagnosticId: m.targetId, title: c.title, body: c.body, includeReply: c.includeReply, ...(c.includeReply && c.replyId ? { replyId: c.replyId } : {}), consentHash: c.consentHash }, 'publish');
          if (!r) return true;
          if (r.ok === false) { if (st.modal === m) { m.error = r.code; if (r.code === 'HASH_MISMATCH' || r.code === 'REPLY_NOT_SHAREABLE') { m.consent = null; m.agree = false; if (r.code === 'REPLY_NOT_SHAREABLE') { m.includeReply = false; m.shareReply = null; } } } changed(); return true; }
          st.modal = null; st.feed.loaded = false; st.diags.loaded = false;
          st.live = '커뮤니티 질문과 답변 게시판에 공유했습니다.';
          if (typeof r.postId === 'string' && r.postId) { st.tab = 'feed'; st.view = 'post'; st.detail = null; st.fieldSeq += 1; await loadPost(r.postId, { keepLive: true }); }
          else { await loadDetail(m.targetId, { keepLive: true }); }
          return true;
        }
        /* ── 크레딧 의뢰(공개 글) ── */
        case 'cm-bounty-cancel': {
          const post = st.post?.data;
          if (!post || !post.isAuthor) return true;
          const postId = st.post.id;
          const r = await send('cancelBounty', { postId }, 'bounty-cancel');
          if (!r) return true;
          if (!st.post || st.post.id !== postId) return true;
          if (r.ok === false) { st.live = communitySay(r.code); changed(); return true; }
          st.live = `크레딧 의뢰를 취소하고 ${Number(r.refunded) || 0} 크레딧을 돌려받았습니다.`;
          if (st.wallet.data && Number.isFinite(r.available)) st.wallet.data = { ...st.wallet.data, available: r.available, escrowed: Number(r.escrowed) || 0 };
          st.feed.loaded = false; void loadWallet();
          await loadPost(postId, { keepLive: true });
          return true;
        }
        case 'cm-bounty-review': { const post = st.post?.data; return post ? openModal('review', { targetType: 'post', targetId: st.post.id }) : true; }
        case 'cm-bounty-review-send': {
          const m = st.modal;
          if (!m || m.kind !== 'review') return true;
          const note = String(f['cm-modal-text'] ?? m.reason ?? '').trim().slice(0, 1000), scan = scanText(note);
          if (scan.blocked) { m.error = 'SECRET_DETECTED'; changed(); return true; }
          const reason = scan.masked || '답변을 달고 72시간이 지나도록 채택 응답이 없습니다.';
          const r = await send('requestBountyReview', { postId: m.targetId, reason }, 'bounty-review');
          if (!r) return true;
          if (r.ok === false) { if (st.modal === m) m.error = r.code; changed(); return true; }
          st.modal = null; st.live = '운영팀에 지급 검토를 요청했습니다.';
          if (st.post?.id === m.targetId) await loadPost(m.targetId, { keepLive: true }); else changed();
          return true;
        }
        case 'cm-accept-yes': {
          const m = st.modal;
          if (!m || m.kind !== 'accept' || !st.post) return true;
          const postId = st.post.id;
          const r = await send('acceptComment', m.targetId, 'accept');
          if (!r) return true;
          if (!st.post || st.post.id !== postId) return true;
          if (r.ok === false) { if (st.modal === m) m.error = r.code; changed(); return true; }
          st.modal = null;
          st.live = r.bountyStatus === 'review_requested' ? CREDIT_COPY.autoReview : `해결로 채택하고 ${Number(r.awardedAmount) || m.amount} 크레딧을 전달했습니다.`;
          st.feed.loaded = false; void loadWallet();
          await loadPost(postId, { keepLive: true });
          return true;
        }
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
        case 'cm-back':
          // 진단 화면에서 물러날 때는 쓰던 진단을 지킨 채 온 곳으로 돌아간다. 비공개 진단 상세는 그 목록으로
          if (st.view === 'diagnose') { st.view = st.from === 'post' && st.post ? 'post' : st.from === 'diagnostic' && st.detail ? 'diagnostic' : tabView(); st.modal = null; st.fieldSeq += 1; changed(); if (st.view === 'list' && !st.feed.loaded) void loadFeed(); return true; }
          if (st.view === 'diagnostic') { st.tab = 'diagnostics'; backToList(); if (!st.diags.loaded) void loadDiags(); return true; }
          backToList(); if (st.view === 'list' && !st.feed.loaded) void loadFeed(); return true;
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
        case 'cm-draft-cancel': st.draft = null; st.view = st.from === 'post' && st.post ? 'post' : tabView(); st.fieldSeq += 1; changed(); if (st.view === 'list' && !st.feed.loaded) void loadFeed(); return true;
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
          // 크레딧이 걸린 질문은 되돌릴 수 없으니 확인 창을 먼저 띄운다
          const held = openBounty(st.post.data);
          if (held) return openModal('accept', { targetType: 'comment', targetId: arg }, { amount: held });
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
        case 'cm-modal-close':
          if (st.busy === 'import' && importing()) { st.live = '내 부서에 넣는 중입니다. 끝나면 결과를 보여 드립니다.'; changed(); return true; }
          if (importing()) importSeq += 1;
          st.modal = null; changed(); return true;
        /* ── 「내 부서에 넣기」(규칙과 지시문 공유 글의 원문) ── */
        case 'cm-import': {
          const post = st.post?.data;
          if (!canImport || !post || post.boardSlug !== 'rules' || post.deletedPlaceholder || post.state === 'deleted') return true;
          const i = Number(arg), block = Number.isInteger(i) && i >= 0 ? codeBlocks(post)[i] : null;
          if (!block) return true;
          if (st.feed.signedIn === false) { st.live = communitySay('SIGN_IN_REQUIRED'); changed(); return true; }
          const m = { kind: 'import', modalId: ++importModalSeq, targetType: 'post', targetId: post.id, blockIndex: i, rawText: block.text, postTitle: post.title || '', postBody: post.body || '', postMeta: post.meta && typeof post.meta === 'object' && !Array.isArray(post.meta) ? { ...post.meta } : {},
            departments: [], deptsLoading: true, deptsError: null, deptId: '', target: 'role', targetManual: false, mode: 'append', snap: null, snapLoading: false, snapError: null, error: null, conflict: false, done: null };
          st.modal = m; st.fieldSeq += 1; changed();
          await importStart(m);
          return true;
        }
        case 'cm-import-dept': {
          const m = importing();
          const id = typeof f['cm-import-dept'] === 'string' && f['cm-import-dept'] ? f['cm-import-dept'] : arg;
          if (!m || m.done || st.busy || !m.departments.some(d => d.id === id)) return true;
          if (id === m.deptId && (m.snap || m.snapLoading)) return true;
          m.deptId = id; m.snapError = null; m.error = null; m.conflict = false;
          await importSnap(m);
          return true;
        }
        case 'cm-import-target': {
          const m = importing();
          if (!m || m.done || st.busy || !IMPORT_TARGETS.some(t => t[1] === arg)) return true;
          m.target = arg; m.targetManual = true; m.error = null; m.conflict = false; changed();
          return true;
        }
        case 'cm-import-mode': {
          const m = importing();
          if (!m || m.done || st.busy || !IMPORT_MODES.some(x => x[1] === arg)) return true;
          m.mode = arg; m.error = null; changed();
          return true;
        }
        case 'cm-import-reload': {
          const m = importing();
          if (!m || m.done || st.busy) return true;
          if (m.deptsError || !m.deptId) { m.deptsError = null; changed(); await importStart(m); return true; }
          m.conflict = false; m.error = null;
          await importSnap(m, { keep: true });
          return true;
        }
        case 'cm-import-apply': { const m = importing(); return m ? importApply(m) : true; }
        case 'cm-import-open-rules': {
          const m = importing();
          if (!m?.done || st.busy) return true;
          st.busy = 'open-rules'; m.error = null; changed();
          let ok = false;
          try { ok = typeof openRules === 'function' && (await openRules(m.done.deptId, { tab: m.done.tab, file: m.done.file })) !== false; } catch { ok = false; }
          if (my !== gen) return true;
          st.busy = null;
          if (!ok && st.open) {
            const msg = '부서 규칙 화면을 열지 못했습니다. AI 직원에서 그 부서를 골라 열어 주세요.';
            st.live = msg;
            if (st.modal === m) m.error = msg;
          }
          changed();
          return true;
        }
        case 'cm-import-add-dept': {
          const m = importing();
          if (!m || st.busy) return true;
          st.busy = 'open-add'; m.error = null; changed();
          let ok = false;
          try { ok = typeof openAddDepartment === 'function' && (await openAddDepartment()) !== false; } catch { ok = false; }
          if (my !== gen) return true;
          st.busy = null;
          if (ok) {
            if (st.modal === m) { importSeq += 1; st.modal = null; }
          } else if (st.open) {
            const msg = '부서 만들기 화면을 열지 못했습니다. AI 직원에서 직접 부서를 만들어 주세요.';
            st.live = msg;
            if (st.modal === m) m.error = msg;
          }
          changed();
          return true;
        }
        default: return false;
      }
    },
    scene() {
      if (!st.open) return null;
      const t = now();
      const wd = st.wallet.data, cb = st.viewer?.creditBalance && typeof st.viewer.creditBalance === 'object' ? st.viewer.creditBalance : null;
      const wallet = st.feed.signedIn === true && (wd || cb) ? { available: Number(wd?.available ?? cb?.available) || 0, escrowed: Number(wd?.escrowed ?? cb?.escrowed) || 0, welcome: st.wallet.welcome, frozen: wd?.frozen === true } : null;
      const base = { kind: 'solio-community', tab: st.tab, view: st.view, board: st.board, sort: st.sort, q: st.q, busy: st.busy, live: st.live, fieldSeq: st.fieldSeq,
        clear: { seq: st.clearSeq, names: st.clearNames }, signedIn: st.feed.signedIn, boards: COMMUNITY_BOARDS.map(b => [b.name, b.id]), sorts: COMMUNITY_SORTS.map(s => [s.name, s.id]),
        hasDiagnostic: st.hasDiagnostic, wallet };
      let modal = null;
      if (st.modal?.kind === 'import') modal = importScene(st.modal);
      else if (st.modal) {
        const m = st.modal;
        const err = m.error === 'PICK' ? '신고 사유를 하나 골라 주세요.' : m.error === 'EMPTY' ? '이의 내용을 적어 주세요.' : m.error ? communitySay(m.error) : '';
        if (m.kind === 'wallet') {
          const w = st.wallet;
          modal = { kind: 'wallet', title: '내 솔리오 크레딧', about: CREDIT_COPY.about, loading: w.loading && !w.data, error: w.error && !w.data ? communitySay(w.error) : '',
            available: Number(w.data?.available ?? cb?.available) || 0, escrowed: Number(w.data?.escrowed ?? cb?.escrowed) || 0,
            earned: Number(w.data?.lifetimeEarned) || 0, spent: Number(w.data?.lifetimeSpent) || 0, frozen: w.data?.frozen === true ? communitySay('WALLET_FROZEN') : '',
            ledger: w.ledger.slice(0, 30).map(e => {
              const da = Number(e.deltaAvailable ?? e.delta_available) || 0, de = Number(e.deltaEscrowed ?? e.delta_escrowed) || 0;
              return { label: LEDGER_LABELS[e.kind] || '크레딧 변동', delta: da ? (da > 0 ? '+' : '') + da : de ? `예치 ${de > 0 ? '+' : ''}${de}` : '0', plus: da > 0, when: formatWhen(e.createdAt ?? e.created_at, t) };
            }) };
        } else if (m.kind === 'accept') {
          modal = { kind: 'accept', title: acceptConfirmText(m.amount), confirm: acceptBountyLabel(m.amount), error: err };
        } else if (m.kind === 'review') {
          modal = { kind: 'review', title: CREDIT_COPY.requestReview, note: '답변을 달고 72시간이 지나도록 채택이 없을 때 운영팀이 대신 살펴보고 지급을 판단합니다. 한 번만 요청할 수 있습니다.', reason: m.reason || '', error: err };
        } else if (m.kind === 'diag-delete') {
          const dg = st.detail?.data;
          const amount = resolveAmount(dg);
          const hasRefundable = detailUnsettled(dg);
          modal = { kind: 'diag-delete', title: '이 진단 요청을 지울까요?', unsettled: !!m.unsettled, note: m.unsettled ? CREDIT_COPY.unsettledDelete : (hasRefundable ? '지운 진단 요청은 되살릴 수 없습니다. 걸어 둔 크레딧은 전액 돌려드립니다.' : '지운 진단 요청은 되살릴 수 없습니다.'),
            resolveLabel: resolveLabel(amount), canResolve: !!m.unsettled && dg?.state === 'answered', error: err };
        } else if (m.kind === 'publish') {
          const c = m.consent;
          modal = { kind: 'publish', title: CREDIT_COPY.share, postTitle: m.title, body: m.body, canInclude: !!m.shareReply, includeReply: !!m.includeReply && !!m.shareReply,
            notShareable: !m.shareReply && staffReplies().length > 0, error: err, agree: !!m.agree, agreeText: CREDIT_COPY.shareAgree,
            preview: c ? { title: c.title, body: c.body, rows: diagnosticRows(c.diagnostic), replyBody: c.includeReply ? c.replyBody : '', masked: c.masked } : null,
            canPreview: !st.busy && !!m.title.trim() && !!m.body.trim(), canSend: !!c && !!m.agree && !st.busy };
        } else {
          modal = m.kind === 'report' ? { kind: 'report', title: m.targetType === 'comment' ? '이 댓글을 신고합니다' : '이 글을 신고합니다', reasons: REPORT_REASONS.map(r => [r.name, r.id]), pick: m.pick || '', note: m.note || '', error: err }
            : m.kind === 'appeal' ? { kind: 'appeal', title: '운영자 삭제에 이의를 신청합니다', reasonLabel: m.reasonLabel, error: err }
              : { kind: 'delete', title: m.targetType === 'comment' ? '이 댓글을 지울까요?' : '이 글을 지울까요?', note: m.targetType === 'comment' ? '지운 댓글은 되살릴 수 없습니다.' : '목록과 검색에서 바로 빠집니다. 댓글이 달린 글은 「작성자가 지운 글입니다」로 남습니다.', error: err };
        }
        modal.target = m.targetType + ':' + m.targetId;
      }
      const bountyPicker = (pick, custom) => ({ label: CREDIT_COPY.bountyLabel, note: CREDIT_COPY.bountyNote, presets: BOUNTY_PRESETS.map(p => [...p]), pick, custom, available: wallet ? wallet.available : null });
      if (st.view === 'compose' && st.draft) {
        const d = st.draft;
        return { ...base, modal, compose: { mode: d.mode, board: d.board, boardName: boardName(d.board), boards: WRITABLE.map(b => [b.name, b.id]), hint: WRITABLE.find(b => b.id === d.board)?.hint || '',
          title: d.title, body: d.body, meta: { ...d.meta }, industries: INDUSTRIES, features: FEATURES, error: d.error ? communitySay(d.error) : '',
          bounty: d.mode === 'new' && d.board === 'qna' ? bountyPicker(d.bountyPick, d.bountyCustom) : null,
          preview: composePreview({ title: d.title, body: d.body, meta: draftMeta(d) }) } };
      }
      if (st.view === 'diagnose' && st.diag) {
        const d = st.diag, busy = !!st.busy;
        const out = { step: d.step, features: [...DIAG_FEATURES], feature: d.feature, symptom: d.symptom, tried: d.tried, error: d.error ? communitySay(d.error) : '', byokRun: d.byokRun, result: null };
        if (d.step === 'result' && d.result && d.card) {
          const r = d.result, c = d.consent;
          out.result = {
            notice: r.fallbackReason === 'no_tool' ? CREDIT_COPY.noTool : r.fallbackReason === 'ai_error' ? CREDIT_COPY.aiError : '',
            byok: r.byokAvailable && r.fallbackReason === 'no_tool' && !d.byokRun, preMasked: r.preMasked,
            selfChecks: r.selfChecks.slice(0, 3), environment: environmentText(r.environment), card: { ...d.card }, features: DIAG_FEATURES.includes(d.card.feature) ? [...DIAG_FEATURES] : [d.card.feature, ...DIAG_FEATURES],
            route: d.route, title: d.title, bounty: bountyPicker(d.bountyPick, d.bountyCustom),
            consent: c ? { route: c.route, title: c.title, body: c.body, rows: diagnosticRows(c.diagnostic), bountyCredits: c.bountyCredits, masked: c.masked } : null,
            agree: d.agree, agreeText: d.route === 'private' ? `${CREDIT_COPY.agree} ${CREDIT_COPY.agreePrivate}` : CREDIT_COPY.agree,
            canPreview: !busy, canSend: !!c && d.agree && !busy, sending: st.busy === 'diag-send',
          };
        }
        return { ...base, modal, diagnose: out };
      }
      if (st.view === 'post' && st.post) {
        const p = st.post, d = p.data;
        if (!d) return { ...base, modal, post: { id: p.id, loading: p.loading, error: p.error ? communitySay(p.error) : '' } };
        const mine = d.isAuthor === true, placeholder = !!d.deletedPlaceholder || d.state === 'deleted';
        const reacted = d.myReacted === true;
        const visible = !placeholder && d.state !== 'blinded';
        const held = visible ? openBounty(d) : 0, b = visible ? d.bounty : null;
        const others = p.comments.filter(c => c.isAuthor !== true).length;
        const post = placeholder
          ? { id: d.id, placeholder: true, board: d.boardSlug, boardName: boardName(d.boardSlug) }
          : { id: d.id, placeholder: false, board: d.boardSlug, boardName: boardName(d.boardSlug), title: d.title || '', authorName: d.authorName || '이름 없음', when: formatWhen(d.createdAt, t), edited: !!d.editedAt,
            meta: Object.entries(d.meta || {}).filter(([k, v]) => META_LABELS[k] && typeof v === 'string' && v).map(([k, v]) => [META_LABELS[k], v]),
            blocks: splitBody(d.body, d.boardSlug), reactionCount: Number(d.reactionCount) || 0, reacted, mine, canWeb: UUID.test(d.id), canImport: canImport && d.boardSlug === 'rules',
            bounty: visible ? bountyBadge(b) : null, diagnostic: visible && d.diagnostic ? diagnosticRows(d.diagnostic) : null,
            canCancelBounty: mine && visible && Number(b?.amount) > 0 && BOUNTY_UNSETTLED.includes(b?.status) && !b?.winnerCommentId && others === 0 };
        const qnaOwner = mine && d.boardSlug === 'qna' && !placeholder;
        // 크레딧이 지급됐거나 지급 검토로 넘어간 채택은 바꿀 수 없다
        const locked = !!b && (b.status === 'awarded' || !!b.winnerCommentId);
        const reviewOpen = !mine && visible && b?.status === 'open' && Number(b?.amount) > 0;
        let reviewShown = false;
        const comments = p.comments.map(c => {
          const own = c.isAuthor === true;
          const waited = reviewOpen && own && !reviewShown && t - Date.parse(c.createdAt) >= 72 * HOUR;
          if (waited) reviewShown = true;
          return { id: c.id, body: c.body || '', authorName: c.authorName || '이름 없음', when: formatWhen(c.createdAt, t), accepted: !!c.accepted,
            mine: own, reactionCount: Number(c.reactionCount) || 0, reacted: c.myReacted === true, canAccept: qnaOwner && !own && !locked,
            acceptLabel: held && !c.accepted ? acceptBountyLabel(held) : c.accepted ? '도움된 답 거두기' : CREDIT_COPY.freeAccept, badge: AUTHOR_BADGES[c.authorBadge] || '', canRequestReview: waited };
        });
        return { ...base, modal, post: { ...post, loading: false, error: '' }, comments, canComment: !placeholder && st.feed.signedIn !== false };
      }
      if (st.view === 'mine') {
        const m = st.mine;
        return { ...base, modal, mine: { loading: m.loading, error: m.error ? communitySay(m.error) : '', items: m.items.map(i => ({ id: i.id, targetType: i.targetType || 'post', kindName: (i.targetType || 'post') === 'comment' ? '댓글' : '글',
          state: i.state, stateLabel: STATE_LABELS[i.state] || '확인 중', reason: i.blind_reason && i.state !== 'visible' && i.state !== 'deleted' ? REASON_LABELS[i.blind_reason] || '운영 규칙 확인' : '',
          when: formatWhen(i.created_at, t), canOpen: i.state === 'visible' && (i.targetType || 'post') === 'post', appealable: appealable(i, t), appealed: !!i.appealed })) } };
      }
      if (st.view === 'diagnostics') {
        const g = st.diags;
        return { ...base, modal, diagnostics: { title: CREDIT_COPY.diagsTitle, loading: g.loading, error: g.error ? communitySay(g.error) : '', empty: !g.loading && !g.error && g.loaded && !g.items.length ? '아직 보낸 비공개 진단 요청이 없습니다.' : '',
          items: g.items.map(i => ({ id: i.id, state: i.state, stateLabel: DIAG_STATE_LABELS[i.state] || '확인 중', feature: strOf(i.feature), summary: strOf(i.symptomExcerpt) || strOf(i.symptomSummary), when: formatWhen(i.createdAt, t),
            bounty: privateBountyBadge(i.bountyAmount, i.bountyStatus), purge: i.state !== 'purged' && formatDay(i.purgeAt) ? `${formatDay(i.purgeAt)} 자동 파기 예정` : '', canOpen: i.state !== 'purged' && i.state !== 'deleted' })) } };
      }
      if (st.view === 'diagnostic' && st.detail) {
        const x = st.detail, dg = x.data;
        if (!dg) return { ...base, modal, diagnostic: { id: x.id, loading: x.loading, error: x.error ? communitySay(x.error) : '' } };
        const followups = x.replies.filter(r => r.authorRole === 'requester').length, staff = staffReplies(), gone = dg.state === 'deleted' || dg.state === 'purged';
        const amount = resolveAmount(dg);
        return { ...base, modal, diagnostic: { id: x.id, loading: false, error: '', state: dg.state, stateLabel: DIAG_STATE_LABELS[dg.state] || '확인 중', when: formatWhen(dg.createdAt, t),
          bounty: privateBountyBadge(dg.bountyAmount, dg.bountyStatus), purge: !gone && formatDay(dg.purgeAt) ? `${formatDay(dg.purgeAt)} 자동 파기 예정` : '',
          mentor: strOf(dg.assignedMentorAlias), rows: diagnosticRows(dg),
          replies: x.replies.map(r => ({ id: strOf(r.id), role: r.authorRole === 'requester' ? '내 보충 설명' : AUTHOR_BADGES[r.authorRole] || '답변', alias: r.authorRole === 'requester' ? '' : strOf(r.authorAlias), staff: r.authorRole !== 'requester',
            summary: strOf(r.summary), steps: listOf(r.steps), prevention: strOf(r.prevention), suggestedRule: strOf(r.suggestedRule), when: formatWhen(r.createdAt, t) })),
          canFollowup: ['open', 'assigned', 'answered'].includes(dg.state) && followups < 3, followupLeft: Math.max(0, 3 - followups), followupDraft: x.followupDraft || '',
          canResolve: dg.state === 'answered' && staff.length > 0, resolveLabel: resolveLabel(amount), canDelete: !gone, canPublish: dg.state === 'resolved' && dg.publishedOnce !== true } };
      }
      const fd = st.feed;
      return { ...base, modal, feed: { loading: fd.loading, error: fd.error ? communitySay(fd.error) : '', more: fd.next != null, welcome: wallet?.welcome ? CREDIT_COPY.welcome : '',
        empty: !fd.loading && !fd.error && fd.loaded && !fd.items.length ? (st.q ? `「${st.q}」에 맞는 글을 찾지 못했습니다.` : st.hasDiagnostic ? '솔리오 진단서가 포함된 글이 아직 없습니다.' : st.sort === 'unanswered' ? '답을 기다리는 질문이 없습니다.' : st.sort === 'bounty' ? '크레딧이 걸린 질문이 아직 없습니다.' : '아직 글이 없습니다. 첫 글을 남겨 주세요.') : '',
        items: fd.items.map(i => ({ id: i.id, board: i.boardSlug, boardName: boardName(i.boardSlug), title: i.title || '', excerpt: i.bodyExcerpt || '', authorName: i.authorName || '이름 없음', when: formatWhen(i.createdAt, t),
          reactionCount: Number(i.reactionCount) || 0, reacted: i.myReacted === true, commentCount: Number(i.commentCount) || 0, answered: !!i.acceptedCommentId,
          bounty: bountyBadge(i.bounty), hasDiagnostic: !!(i.diagnosticSummary && typeof i.diagnosticSummary === 'object') })) } };
    },
  };
}
