'use strict';

// 관리자 화면 「커뮤니티 신고」 칸(커뮤니티 · 사람 멘토 설계 1.3 · 1.4 · 1.5절).
// 서버 계약은 회사 서버 /api/admin/community-moderation이다(회사 서버가 관리자 본인 SYNK ID 토큰으로 Supabase 운영자 함수에 넘긴다).
// 손님이 쓴 제목 · 본문 미리보기 · 사유는 모두 escape()를 거쳐 그린다. 쓰기는 확인 창을 거치고, 즉시 파기는 되돌릴 수 없다는 확인란을 한 번 더 받는다.

const COMMUNITY_OVERDUE_MS = 72 * 3600 * 1000;
const COMMUNITY_RESTORE_KEY = 'synk.admin.community.pending';
const COMMUNITY_RESTORE_MS = 10 * 60 * 1000;
// 신고 사유 여섯 가지(기타 포함)는 Supabase community-report 정본과 같다(community-moderation.mjs REPORT_REASONS).
const COMMUNITY_REASONS = { spam: '스팸, 광고', pii: '개인정보', abuse: '비방, 혐오', copyright: '저작권 침해', illegal: '불법, 위험', other: '기타' };
// 되살리기와 일반 삭제 사유는 Supabase가 200자까지, 제재 사유는 500자까지 받는다.
const COMMUNITY_REASON_MAX = { restore: 200, delete: 200, dismiss_reports: 200, sanction: 500 };
const COMMUNITY_STATES = { visible: '보이는 중', blinded: '블라인드', deleted: '작성자가 지움', deleted_by_admin: '운영자가 지움' };
const COMMUNITY_LEVELS = [['warn', '경고'], ['suspend_7d', '7일 쓰기 정지'], ['ban_permanent', '영구 쓰기 정지']];
const COMMUNITY_AUDIT_ACTIONS = {
  blind: '블라인드', auto_blind: '자동 블라인드', restore: '되살리기', delete: '운영자 삭제', admin_delete: '운영자 삭제', author_delete: '작성자가 지움',
  takedown: '개인정보, 비밀값 즉시 파기', takedown_pii: '개인정보, 비밀값 즉시 파기', purge: '본문 파기', sanction: '작성자 제재', resolve_appeal: '이의 신청 처리',
  appeal_open: '이의 신청 접수', appeal_accepted: '이의 받아들임', appeal_rejected: '이의 기각', edit: '글 고침', edit_post: '글 고침', report: '신고 접수',
  dismiss_reports: '남은 신고 닫기'
};
const COMMUNITY_BOARDS = { cases: 'AI 활용 사례', qna: '질문과 답변', rules: '규칙과 지시문 공유' };
const COMMUNITY_APPEAL_STATES = { open: '열림', accepted: '받아들임', rejected: '기각' };
// 즉시 파기 영수증: 덮어쓴 시각과 지운 본문의 SHA-256 해시. 브라우저에서도 한 번 더 확인한다(회사 서버를 믿고 끝내지 않는다).
function communityValidReceipt(result) {
  if (result?.ok !== true || typeof result.purgedAt !== 'string' || !result.purgedAt) return false;
  if (/^[0-9a-f]{64}$/i.test(result.bodySha256 || '')) return true;
  // 해시를 남기지 않은 옛 예약 파기 건만, 「이미 파기됨」(alreadyPurged)일 때 해시 없이 받는다. 이때는 「원문을 파기했어요」라고 하지 않는다.
  return result.alreadyPurged === true && result.bodySha256 === null;
}
const COMMUNITY_FORBIDDEN_TEXT = '이 SYNK ID에는 커뮤니티 운영 권한이 없어요.';
const COMMUNITY_LOGIN_TEXT = '커뮤니티 신고는 SYNK ID로 로그인했을 때만 볼 수 있어요. 로그아웃한 뒤 「SYNK ID로 로그인」으로 다시 들어와 주세요.';
const COMMUNITY_UNCERTAIN_TEXT = '처리됐는지 확인하지 못했어요. 이미 반영됐을 수도 있어요. 대기열을 새로 불러와 결과를 먼저 확인해 주세요.';
const COMMUNITY_LOCKING_CODES = ['REAUTH_REQUIRED', 'COMMUNITY_FORBIDDEN', 'SYNK_LOGIN_REQUIRED'];
// 그사이 대상이 바뀌었거나 다른 운영자가 먼저 처리한 실패는 같은 창에서 다시 보내지 않고 대기열을 새로 읽게 한다.
const COMMUNITY_STALE_CODES = ['STATE_CHANGED', 'NOT_ELIGIBLE', 'ALREADY_RESOLVED', 'NOT_RESTORABLE', 'NOT_FOUND'];
const COMMUNITY_STALE_TEXT = '그사이 글의 상태가 바뀌었어요. 「대기열 새로 불러오기」를 눌러 지금 상태를 확인한 뒤 다시 해 주세요.';
const COMMUNITY_PRECONDITION_TEXT = '글의 상태와 고친 시각을 확인하지 못했어요. 대기열을 새로 불러온 뒤 다시 해 주세요.';
// 파기 사유(pii, secret, illegal)를 단정하지 않는다(GA6).
const COMMUNITY_APPEAL_KEPT_PURGED_TEXT = '이의를 받아들였지만 이미 영구 파기된 글이라 본문은 복구되지 않았어요.';
const COMMUNITY_ALREADY_PURGED_TEXT = '이미 파기된 글이에요.';
// 해시를 남기지 않은 옛 예약 파기 건(alreadyPurged + 해시 없음)은 해시를 「다시 보여 준다」고 하지 않는다(GPT 검수 GA4).
// 파기 시각(purgedAt)이 있으면 그대로 보여 주고 해시만 남지 않았다고 알린다. 시각도 없을 때만 둘 다 없다고 한다(GA5).
const COMMUNITY_ALREADY_PURGED_NO_HASH_TEXT = '이미 파기된 글이에요. 예약 파기로 정리된 건이라 본문 해시는 남지 않았어요.';
const COMMUNITY_ALREADY_PURGED_NO_TIME_TEXT = '이미 파기된 글이에요. 예약 파기로 정리된 건이라 파기 시각과 본문 해시가 남지 않았어요.';
// 즉시 파기 사유: SYNK-talk community-admin-takedown-pii와 같은 셋(GA2).
const COMMUNITY_TAKEDOWN_REASONS = [
  ['pii', '개인정보가 드러났어요(전화번호, 주소, 주민번호 등)'],
  ['secret', '비밀값이 드러났어요(API 키, 비밀번호, 토큰 등)'],
  ['illegal', '불법이나 위험한 내용이에요(범죄 안내, 위험한 방법 등)']
];
// 운영자 함수에 닿았는지, 처리됐는지 모르는 실패. 같은 창에서 다시 보내지 않고 대기열부터 새로 읽게 잠근다.
const COMMUNITY_UNKNOWN_CODES = ['COMMUNITY_UNAVAILABLE', 'COMMUNITY_UNCONFIRMED', 'COMMUNITY_RESULT_UNCERTAIN'];

function newAdminCommunityState() {
  return {
    view: 'reports', forbidden: false, forbiddenText: '',
    queue: { data: null, error: '', busy: false, seq: 0 },
    // summary.data는 대기열 응답과 요약 응답 가운데 더 최신 판의 요약이다(GA3, GA10).
    // generatedAt은 서버가 집계한 시각(밀리초, 모르면 null), requestSeq는 그 요청을 보내기 직전에 받은 순번이다.
    summary: { data: null, error: '', seq: 0, generatedAt: null, requestSeq: 0 },
    pending: null,
    inspect: null,
    // 다시 로그인에서 돌아와 되살릴 확인 창. 대기열을 처음 성공적으로 읽을 때 쓴다(GB6). 계정이 바뀌거나 로그아웃하면 상태째 지워진다.
    pendingRestore: null
  };
}
let adminCommunity = newAdminCommunityState();
// 다시 로그인 뒤 확인 창을 되살리려고 잠깐 남겨 둔 값(비민감 식별자만)을 지운다.
function communityForgetSaved() { try { sessionStorage.removeItem(COMMUNITY_RESTORE_KEY); } catch {} }
// 로그아웃, 계정 바꾸기, 세션 지우기에서 불린다. 그때 남은 저장본도 바로 비운다.
// 다만 페이지를 처음 띄울 때(아직 로그인한 회사 사용자가 없을 때)도 같은 함수가 불리므로, 그때는 다시 로그인에서 돌아온 저장본을 지우지 않는다.
// 그 저장본은 같은 회사 사용자와 같은 SYNK ID, 10분 안일 때만 한 번 읽히고 읽는 즉시 지워진다.
function resetAdminCommunity() {
  adminCommunity = newAdminCommunityState();
  if (typeof state === 'undefined' || state.user?.id) communityForgetSaved();
}

function adminCommunityVisible() {
  return Boolean(typeof state !== 'undefined' && state.synkUserId && typeof adminCanUse === 'function' && adminCanUse());
}
function communityStamp() { return typeof companyAuthSnapshot === 'function' ? companyAuthSnapshot() : { userId: state.user?.id || null }; }
function communityCurrent(stamp) { return typeof companyAuthCurrent === 'function' ? companyAuthCurrent(stamp) : state.user?.id === stamp.userId; }
function communityCall(body, options = {}) { return api('/api/admin/community-moderation', body, 'POST', options); }
function communityTime(value) { return value ? adminFormatDateTime(value) : '없음'; }
function communityCount(value) { return typeof adminInt === 'function' ? adminInt(value) : String(Number(value) || 0); }
function communityShortId(value) { return typeof value === 'string' && value ? value.slice(0, 8) : ''; }
function communitySince(row) { return row?.blindedAt || row?.firstReportedAt || null; }
function communityElapsedMs(row, now = Date.now()) { const at = Date.parse(communitySince(row) || ''); return Number.isFinite(at) ? Math.max(0, now - at) : 0; }
function communityOverdue(row, now = Date.now()) { return ['blinded', 'visible'].includes(row?.state) && communityElapsedMs(row, now) >= COMMUNITY_OVERDUE_MS; }
function communityElapsedLabel(row, now = Date.now()) {
  const hours = Math.floor(communityElapsedMs(row, now) / 3600000);
  if (hours < 1) return '1시간 안';
  if (hours < 48) return `${hours}시간 지남`;
  return `${Math.floor(hours / 24)}일 ${hours % 24}시간 지남`;
}
function communityTargetLabel(type) { return type === 'comment' ? '댓글' : '글'; }
function communityReasonLabel(reason) { return COMMUNITY_REASONS[reason] || '그 밖의 사유'; }

// 서버나 운영자 함수가 이 SYNK ID를 거절하면 처리 단추를 모두 숨긴다.
function communityNoteForbidden(err) {
  if (!err || err.status !== 403 || !['COMMUNITY_FORBIDDEN', 'SYNK_LOGIN_REQUIRED'].includes(err.code)) return false;
  adminCommunity.forbidden = true;
  adminCommunity.forbiddenText = err.code === 'SYNK_LOGIN_REQUIRED' ? COMMUNITY_LOGIN_TEXT : COMMUNITY_FORBIDDEN_TEXT;
  return true;
}

/* 맨 위 72시간 경고 */
// 대기열과 요약 가운데 더 최신 판의 요약을 쓴다(GA3, GA10, r3 GA1, GA4, GA6). 도착 순서는 보지 않는다.
// 서버 집계 시각(generatedAt, 시간대가 붙은 ISO)이 꼭 있어야 받는다. 더 이르게 집계된 요약은 요청 순서와 상관없이 버리고,
// 나노초까지 같을 때만 나중에 보낸 요청(requestSeq)을 쓴다. 집계 시각이 없거나 꼴이 틀린 요약은 지금 요약을 덮지 않는다.
// 시각은 Date.parse(밀리초) 대신 BigInt 나노초로 읽는다. .123100Z와 .123900Z를 같게 보지 않고, +09:00과 Z는 같은 UTC 순간으로 맞춘다(r4 GA5, GA6, GA7).
// 달력에 없는 날(2026-02-30)과 틀린 시간대(+25:00)는 받지 않는다. 회사 서버(community-moderation.mjs time)와 같은 기준이다.
const COMMUNITY_ISO_TIME = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,9}))?(Z|([+-])(\d{2}):(\d{2}))$/;
function communityIsoNanos(value) {
  if (typeof value !== 'string' || value.length > 40) return null;
  const m = COMMUNITY_ISO_TIME.exec(value);
  if (!m) return null;
  const year = Number(m[1]), month = Number(m[2]), day = Number(m[3]);
  const hour = Number(m[4]), minute = Number(m[5]), second = Number(m[6]);
  if (month < 1 || month > 12 || day < 1 || day > 31 || hour > 23 || minute > 59 || second > 59) return null;
  const check = new Date(0);
  check.setUTCFullYear(year, month - 1, day);
  check.setUTCHours(hour, minute, second, 0);
  if (check.getUTCFullYear() !== year || check.getUTCMonth() + 1 !== month || check.getUTCDate() !== day) return null;
  const baseMs = check.getTime();
  let offsetSec = 0;
  if (m[8] !== 'Z') {
    const oh = Number(m[10]), om = Number(m[11]);
    if (oh > 23 || om > 59) return null;
    offsetSec = (oh * 3600 + om * 60) * (m[9] === '+' ? 1 : -1);
  }
  const epochSec = Math.floor(baseMs / 1000) - offsetSec;
  const nanos = BigInt((m[7] || '').padEnd(9, '0'));
  return BigInt(epochSec) * 1_000_000_000n + nanos;
}
// 두 고친 시각(null 또는 ISO)이 같은 순간인지 본다. null은 null과만 같다.
function communitySameInstant(a, b) {
  if (a === b) return true;
  if (a === null || b === null) return false;
  const na = communityIsoNanos(a), nb = communityIsoNanos(b);
  return na !== null && nb !== null && na === nb;
}
let communityRequestClock = 0;
function communityNextRequest() { return ++communityRequestClock; }
function communityNoteSummary(summary, { generatedAt = null, requestSeq = 0 } = {}) {
  if (!summary || typeof summary !== 'object') return false;
  const at = communityIsoNanos(generatedAt);
  if (at === null) return false;
  const s = adminCommunity.summary;
  if (s.data) {
    if (at < s.generatedAt) return false;
    if (at === s.generatedAt && requestSeq < s.requestSeq) return false;
  }
  s.data = summary; s.generatedAt = at; s.requestSeq = requestSeq;
  return true;
}
// 요약의 정본은 adminCommunity.summary.data 하나다. 대기열을 읽을 때도 communityNoteSummary를 거친다(r3 GA6).
function communityCurrentSummary() { return adminCommunity.summary.data || null; }
function adminCommunityOverdueCount() {
  const summary = communityCurrentSummary();
  return Number.isSafeInteger(summary?.overdue) ? summary.overdue : 0;
}
function adminCommunityAlertMarkup() {
  if (!adminCommunityVisible() || adminCommunity.forbidden) return '';
  const count = adminCommunityOverdueCount();
  if (count < 1) return '';
  return `<div class="community-alert" role="alert">
    <span class="community-badge is-danger">72시간 넘음 ${communityCount(count)}건</span>
    <p>72시간 안에 처리하지 못한 커뮤니티 신고가 <strong>${communityCount(count)}건</strong> 있어요. 블라인드된 글은 처리할 때까지 숨긴 채로 있어요.</p>
    <button type="button" class="btn small danger" data-community-action="open-tab">커뮤니티 신고 열기</button>
  </div>`;
}
function adminCommunityTabLabel() {
  const count = adminCommunityVisible() && !adminCommunity.forbidden ? adminCommunityOverdueCount() : 0;
  return `커뮤니티 신고${count > 0 ? ` <span class="community-badge is-danger" aria-label="72시간 넘은 신고 ${communityCount(count)}건">${communityCount(count)}</span>` : ''}`;
}

/* 칸 */
function communitySummaryMarkup() {
  const summary = communityCurrentSummary();
  const cell = (label, value, extra = '') => `<div class="community-stat ${extra}"><span>${label}</span><strong>${summary ? communityCount(value) : '–'}</strong></div>`;
  return `<div class="community-summary" aria-label="커뮤니티 신고 요약">
    ${cell('미처리 신고', summary?.openReports)}
    ${cell('72시간 넘은 미처리', summary?.overdue, summary?.overdue > 0 ? 'is-danger' : '')}
    ${cell('열린 이의 신청', summary?.openAppeals)}
    <button type="button" class="btn small quiet" data-community-action="refresh" ${adminCommunity.queue.busy ? 'disabled' : ''}>${typeof icon === 'function' ? icon('refresh') : ''}새로고침</button>
  </div>`;
}
function communityReportsMarkup() {
  const rows = adminCommunity.queue.data.reports, now = Date.now();
  if (!rows.length) return '<p class="community-feedback">처리할 신고가 없어요.</p>';
  const sorted = [...rows].sort((a, b) => communityElapsedMs(b, now) - communityElapsedMs(a, now));
  return `<ul class="community-list">${sorted.map(row => {
    const overdue = communityOverdue(row, now), key = `${row.targetType}:${row.targetId}`;
    const reasons = row.reasons.map(item => `<span class="admin-chip">${escape(communityReasonLabel(item.reason))} ${communityCount(item.count)}</span>`).join(' ');
    const title = row.targetType === 'post' ? (row.title || '제목 없음') : '댓글';
    return `<li class="community-item ${overdue ? 'is-overdue' : ''}">
      <div class="community-item-head">
        <span class="admin-chip">${communityTargetLabel(row.targetType)}</span>
        <span class="admin-chip ${row.state === 'blinded' ? 'stopped' : row.state === 'visible' ? 'active' : ''}">${escape(COMMUNITY_STATES[row.state] || row.state)}</span>
        ${overdue ? '<span class="community-badge is-danger">72시간 넘음</span>' : ''}
        <time datetime="${escape(communitySince(row) || '')}" class="community-elapsed ${overdue ? 'is-danger' : ''}">${escape(communityElapsedLabel(row, now))}</time>
      </div>
      <strong class="community-title">${escape(title)}</strong>
      ${row.preview ? `<p class="community-preview">${escape(row.preview)}</p>` : '<p class="community-preview is-empty">본문을 볼 수 없어요(이미 비웠거나 파기됨).</p>'}
      <div class="community-meta">신고 ${communityCount(row.reportCount)}건 ${reasons}${row.blindReason ? `, 블라인드 사유: ${escape(row.blindReason)}` : ''}<span class="grants-sub">처음 신고 ${escape(communityTime(row.firstReportedAt))}${row.authorId ? `, 작성자 ${escape(communityShortId(row.authorId))}` : ''}</span></div>
      ${adminCommunity.forbidden ? '' : communityRowActionsMarkup(row, key)}
    </li>`;
  }).join('')}</ul>`;
}
// 즉시 파기 창에서 처음 골라 둘 사유. 개인정보 신고가 있으면 개인정보, 불법 신고가 있거나 작성자가 지운 글이면 불법이나 위험한 내용이다(GA2).
function communityDefaultTakedownReason(row) {
  const reasons = Array.isArray(row?.reasons) ? row.reasons.map(item => item?.reason) : [];
  if (reasons.includes('pii')) return 'pii';
  if (reasons.includes('illegal') || row?.state === 'deleted') return 'illegal';
  return 'pii';
}
// 신고 줄과 원문 전체 보기 창이 같은 처리 단추를 쓴다. inspect=false면 「원문 전체 보기」 단추를 빼고(이미 그 창 안이다) 나머지만 그린다.
// 원문 전체 보기 창에서는 대기열의 옛 줄이 아니라 그 창이 새로 읽은 대상 상태(communityInspectRow)를 넘긴다(GB1). 그 단추는 data-source="inspect"로 표시한다.
function communityRowActionsMarkup(row, key, { inspect = true } = {}) {
  const open = ['visible', 'blinded'].includes(row.state);
  const source = inspect ? '' : ' data-source="inspect"';
  const attrs = `data-key="${escape(key)}"${source}`;
  // 원문이 남아 있거나 작성자가 지운 글(개인정보나 불법 신고가 남으면 닫기 전에 파기해야 한다)이면 즉시 파기를 연다.
  const takedown = row.preview !== null || row.title || row.state === 'deleted';
  const takedownLabel = communityDefaultTakedownReason(row) === 'illegal' ? '불법 내용 즉시 파기' : '개인정보, 비밀값 즉시 파기';
  return `<div class="admin-row-actions community-actions">
        ${inspect ? `<button type="button" class="btn small quiet" data-community-action="inspect" data-key="${escape(key)}">원문 전체 보기</button>` : ''}
        ${row.state === 'visible' ? `<button type="button" class="btn small" data-community-action="dismiss" ${attrs}>신고 기각 (공개 유지)</button>` : ''}
        ${row.state !== 'visible' && row.state !== 'deleted' ? `<button type="button" class="btn small" data-community-action="restore" ${attrs}>복구 (공개로 되돌리기)</button>` : ''}
        ${open ? `<button type="button" class="btn small quiet" data-community-action="delete" ${attrs}>일반 정책 삭제</button>` : ''}
        ${takedown ? `<button type="button" class="btn small danger" data-community-action="takedown" ${attrs}>${takedownLabel}</button>` : ''}
        ${row.state === 'deleted' ? `<button type="button" class="btn small" data-community-action="dismiss" ${attrs}>남은 신고 닫기</button>` : ''}
        ${row.authorId ? `<button type="button" class="btn small quiet" data-community-action="sanction" ${attrs}>작성자 제재</button>` : ''}
      </div>`;
}
function communityAppealsMarkup() {
  const rows = adminCommunity.queue.data.appeals.filter(row => row.status === 'open');
  if (!rows.length) return '<p class="community-feedback">열린 이의 신청이 없어요.</p>';
  return `<div class="admin-table-wrap"><table class="admin-table community-table"><thead><tr><th scope="col">대상</th><th scope="col">이의 내용</th><th scope="col">원문</th><th scope="col">받은 때</th><th scope="col"><span class="admin-sr">처리</span></th></tr></thead><tbody>${rows.map(row => `<tr>
    <td data-label="대상"><span class="admin-chip">${communityTargetLabel(row.targetType)}</span>${row.title ? `<small class="grants-sub">${escape(row.title)}</small>` : ''}</td>
    <td data-label="이의 내용">${escape(row.reason || '내용 없음')}</td>
    <td data-label="원문">${row.purged ? '<span class="community-badge is-danger">파기됨, 복구 불가</span>' : '<span class="admin-chip">보관 중</span>'}</td>
    <td data-label="받은 때">${escape(communityTime(row.createdAt))}</td>
    <td data-label="처리">${adminCommunity.forbidden ? '' : `<div class="admin-row-actions"><button type="button" class="btn small quiet" data-community-action="inspect" data-key="${escape(row.targetType + ':' + row.targetId)}">원문 전체 보기</button><button type="button" class="btn small" data-community-action="appeal-accept" data-appeal-id="${escape(row.id)}">받아들이기</button><button type="button" class="btn small quiet" data-community-action="appeal-reject" data-appeal-id="${escape(row.id)}">기각</button></div>`}</td></tr>`).join('')}</tbody></table></div>`;
}
function communityAuditMarkup() {
  const rows = adminCommunity.queue.data.audit;
  if (!rows.length) return '<p class="community-feedback">최근 처리 이력이 없어요.</p>';
  return `<div class="admin-table-wrap"><table class="admin-table community-table"><thead><tr><th scope="col">시각</th><th scope="col">한 일</th><th scope="col">대상</th><th scope="col">처리한 사람</th><th scope="col">메모</th></tr></thead><tbody>${rows.map(row => `<tr>
    <td data-label="시각"><time datetime="${escape(row.at)}">${escape(communityTime(row.at))}</time></td>
    <td data-label="한 일">${escape(COMMUNITY_AUDIT_ACTIONS[row.action] || row.action)}</td>
    <td data-label="대상">${escape(row.target || '')}</td>
    <td data-label="처리한 사람">${row.actorId ? escape(communityShortId(row.actorId)) : '자동'}</td>
    <td data-label="메모">${escape(row.note || '')}${row.bodySha256 ? `<small class="grants-sub community-hash">해시 ${escape(row.bodySha256)}</small>` : ''}</td></tr>`).join('')}</tbody></table></div>
    <p class="grants-note">처리 이력은 지우거나 고칠 수 없고 덧붙이기만 해요. 원문 대신 해시와 시각만 남아요.</p>`;
}
function communityBodyMarkup() {
  const q = adminCommunity.queue;
  if (q.error) return `<p class="community-feedback" role="alert">${escape(q.error)} <button type="button" class="btn small" data-community-action="refresh">다시 시도</button></p>`;
  if (q.busy && !q.data || !q.data) return '<p class="community-feedback" role="status">커뮤니티 신고를 불러오는 중이에요.</p>';
  if (adminCommunity.view === 'appeals') return communityAppealsMarkup();
  if (adminCommunity.view === 'audit') return communityAuditMarkup();
  return communityReportsMarkup();
}
function adminCommunityPanelMarkup() {
  const heading = '<div class="directory-heading"><h2>커뮤니티 신고</h2><p>솔리오 커뮤니티에 들어온 신고를 72시간 안에 되살리거나 지워요. 개인정보나 비밀값이 드러난 글은 바로 파기해요.</p></div>';
  if (!adminCommunityVisible()) return `<section class="community-panel">${heading}<p class="community-feedback">${COMMUNITY_LOGIN_TEXT}</p></section>`;
  if (adminCommunity.forbidden) return `<section class="community-panel">${heading}<p class="community-feedback" role="alert">${escape(adminCommunity.forbiddenText || COMMUNITY_FORBIDDEN_TEXT)}</p></section>`;
  const views = [['reports', '신고 대기열'], ['appeals', '이의 신청'], ['audit', '감사 기록']];
  const openAppeals = (adminCommunity.queue.data?.appeals || []).filter(row => row.status === 'open').length;
  return `<section class="community-panel" aria-labelledby="community-panel-title">
    <h2 class="admin-sr" id="community-panel-title">커뮤니티 신고</h2>
    ${heading}
    ${communitySummaryMarkup()}
    <nav class="community-views" aria-label="커뮤니티 신고 보기">${views.map(([value, label]) => `<button type="button" class="admin-tab-btn ${adminCommunity.view === value ? 'is-active' : ''}" data-community-view="${value}" aria-pressed="${adminCommunity.view === value}">${label}${value === 'appeals' && openAppeals ? ` ${communityCount(openAppeals)}` : ''}</button>`).join('')}</nav>
    <div class="community-body" data-community-body aria-live="polite">${communityBodyMarkup()}</div>
  </section>`;
}
function communityPaint() {
  const alert = document.querySelector('.admin-workspace [data-community-alert]');
  if (alert) alert.innerHTML = adminCommunityAlertMarkup();
  const tab = document.querySelector('.admin-workspace [data-admin-tab="community"]');
  if (tab) tab.innerHTML = adminCommunityTabLabel();
  const hubBody = document.querySelector('.admin-hub [data-hub-community-body]');
  if (hubBody && typeof adminHub !== 'undefined' && adminHub.section === 'ops') {
    hubBody.innerHTML = adminCommunityPanelMarkup();
  }
  if (typeof adminState === 'undefined' || adminState.tab !== 'community') return;
  const panel = document.querySelector('.admin-workspace [data-admin-panel]');
  if (panel) panel.innerHTML = adminCommunityPanelMarkup();
}

/* 읽기 */
async function adminCommunityLoad() {
  if (!adminCommunityVisible() || adminCommunity.forbidden) { communityPaint(); return; }
  const q = adminCommunity.queue, seq = ++q.seq, stamp = communityStamp();
  q.busy = true; q.error = ''; communityPaint();
  try {
    const requestSeq = communityNextRequest();
    const result = await communityCall({ op: 'queue' });
    if (seq !== q.seq || !communityCurrent(stamp)) return;
    q.data = result; communityNoteSummary(result.summary, { generatedAt: result.generatedAt, requestSeq });
    communityConsumeRestore();
  } catch (err) {
    if (seq !== q.seq || !communityCurrent(stamp) || err?.code === 'SESSION_CHANGED') return;
    if (communityNoteForbidden(err)) adminCommunity.pendingRestore = null;
    else q.error = err?.message || '커뮤니티 신고를 불러오지 못했어요.';
  } finally {
    if (seq === q.seq) { q.busy = false; communityPaint(); }
  }
}
// 관리자 화면에 들어올 때 요약만 먼저 읽어 맨 위 72시간 경고를 띄운다. 실패해도 다른 칸은 그대로 둔다.
async function adminCommunityLoadSummary() {
  if (!adminCommunityVisible() || adminCommunity.forbidden) return;
  const s = adminCommunity.summary, seq = ++s.seq, stamp = communityStamp();
  try {
    const requestSeq = communityNextRequest();
    const result = await communityCall({ op: 'overdue_summary' });
    if (seq !== s.seq || !communityCurrent(stamp)) return;
    communityNoteSummary(result.summary, { generatedAt: result.generatedAt, requestSeq }); s.error = '';
  } catch (err) {
    if (seq !== s.seq || !communityCurrent(stamp)) return;
    if (!communityNoteForbidden(err)) s.error = err?.message || '';
  } finally {
    if (seq === s.seq) communityPaint();
  }
}
function adminCommunityEnter() {
  if (!adminCommunityVisible()) return false;
  if (adminCommunityRestore()) return true;
  void adminCommunityLoadSummary();
  if (typeof adminState !== 'undefined' && adminState.tab === 'community') void adminCommunityLoad();
  return false;
}
function adminCommunityShow() {
  if (typeof adminHub !== 'undefined' && typeof hubSwitchSection === 'function' && document.querySelector('.admin-workspace.admin-hub')) {
    hubSwitchSection('ops');
    return;
  }
  if (typeof adminState === 'undefined') return;
  adminState.tab = 'community';
  // 관리자 보기 단추는 「직원」 범위 안에 있다. 다른 범위(전체 SYNK ID, 반 등)에서 맨 위 경고를 눌렀으면 직원 범위로 옮긴다.
  if (typeof memberDirectory !== 'undefined' && memberDirectory.mode !== 'staff' && typeof showDirectoryMode === 'function') showDirectoryMode('staff');
  if (typeof adminPaint === 'function') adminPaint();
  if (!adminCommunity.queue.data && !adminCommunity.queue.busy) void adminCommunityLoad();
}

/* 확인 창 */
function communityFindReport(key) {
  return (adminCommunity.queue.data?.reports || []).find(row => `${row.targetType}:${row.targetId}` === key) || null;
}
function communityFindAppeal(id) {
  return (adminCommunity.queue.data?.appeals || []).find(row => row.id === id) || null;
}
// options.row: 원문 전체 보기 창이 새로 읽은 대상(communityInspectRow). 없으면 대기열 줄을 쓴다.
// options.values: 처음 채워 둘 입력값(예: 남은 신고 닫기에서 즉시 파기로 넘어올 때의 사유).
// 쓰기 요청이 진행 중이면(pending.busy) 다른 확인 창을 열지 않는다. 진행 중인 창과 그 영수증이 덮이지 않게 한다(GA9).
function communityOpen(kind, source, options = {}) {
  if (adminCommunity.pending?.busy) return;
  const base = { kind, busy: false, error: '', code: null, uncertain: false, stale: false, receipt: null, values: { ...(options.values || {}) } };
  if (kind === 'appeal-accept' || kind === 'appeal-reject') {
    const appeal = communityFindAppeal(source); if (!appeal) return;
    adminCommunity.pending = { ...base, op: 'resolve_appeal', appeal, payload: { appealId: appeal.id, decision: kind === 'appeal-accept' ? 'accepted' : 'rejected' } };
  } else {
    const row = options.row || communityFindReport(source); if (!row) return;
    let op = { restore: 'restore', delete: 'delete', takedown: 'takedown_pii', sanction: 'sanction', dismiss: 'dismiss_reports' }[kind]; if (!op) return;
    // 공개 중인 글의 신고 기각은 restore가 아니라 dismiss_reports로 보낸다. 그사이 블라인드됐으면 커뮤니티 서버가 409로 막아 다시 공개되지 않는다(GA8).
    if (op === 'restore' && row.state === 'visible') op = 'dismiss_reports';
    if (op === 'dismiss_reports' && row.state === 'visible' && !base.values.reason) base.values.reason = '문제없음';
    if (op === 'takedown_pii' && !base.values.reason) base.values.reason = communityDefaultTakedownReason(row);
    adminCommunity.pending = { ...base, op, row, payload: communityTargetPayload(op, row) };
  }
  const pending = adminCommunity.pending;
  // 판 확인 값을 읽기 시작해(checkingEditedAt) 처음 그리는 창부터 보내기 단추를 잠근다.
  if (communityNeedsEditedAt(pending)) void communityEnsureEditedAt(pending);
  communityRenderConfirm();
  void communityCheckReauth(pending);
}
// 즉시 파기, 되살리기, 남은 신고 닫기는 화면에 열려 있던 대상의 고친 시각(editedAt)을 꼭 함께 보내 그사이 고친 글을 잘못 처리하지 않게 한다(GA1, r3 GA2, GA5).
// 되살리기와 남은 신고 닫기는 열려 있던 상태(expectedState)도 함께 보낸다.
// 대상의 고친 시각을 모르면(대기열이 칸을 주지 않았으면) expectedEditedAt을 비워 두고, 보내기 전에 원문 전체 보기로 확인한다.
function communityNeedsPrecondition(op) { return ['takedown_pii', 'restore', 'dismiss_reports'].includes(op); }
function communityNeedsState(op) { return op === 'restore' || op === 'dismiss_reports'; }
function communityTargetPayload(op, row, expectedEditedAt, expectedState) {
  if (op === 'sanction') return { memberId: row.authorId };
  const payload = { targetType: row.targetType, targetId: row.targetId };
  if (communityNeedsState(op)) {
    const value = typeof expectedState === 'string' && expectedState ? expectedState : (typeof row.state === 'string' && row.state ? row.state : undefined);
    if (value !== undefined) payload.expectedState = value;
  }
  if (communityNeedsPrecondition(op)) {
    const value = expectedEditedAt === null || typeof expectedEditedAt === 'string'
      ? expectedEditedAt
      : (Object.hasOwn(row, 'editedAt') && row.editedAt !== undefined ? (row.editedAt ?? null) : undefined);
    if (value !== undefined) payload.expectedEditedAt = value;
  }
  return payload;
}
function communityNeedsEditedAt(p) {
  if (!communityNeedsPrecondition(p?.op)) return false;
  const value = p.payload?.expectedEditedAt;
  return !(value === null || typeof value === 'string');
}
// 원문 전체 보기(inspect)로 대상의 지금 고친 시각을 읽어 판 확인 값을 채운다. 성공하면 true다.
// 되살리기와 남은 신고 닫기는 방금 읽은 상태가 창을 열 때의 상태(expectedState)와 다르면 몰래 바꾸지 않고 창을 잠근다(r3 GA2, GA5).
async function communityEnsureEditedAt(p) {
  if (!communityNeedsEditedAt(p)) return true;
  if (p.editedAtTask) return p.editedAtTask;
  const stamp = communityStamp();
  p.checkingEditedAt = true; p.error = '';
  p.editedAtTask = (async () => {
    try {
      const result = await communityCall({ op: 'inspect', targetType: p.payload.targetType, targetId: p.payload.targetId });
      if (!communityCurrent(stamp)) return false;
      const target = result?.ok === true ? result.target : null;
      const editedAt = target?.editedAt ?? null;
      if (!target || target.id !== p.payload.targetId || !(editedAt === null || typeof editedAt === 'string')) throw new Error('원문 상태를 확인하지 못했어요. 잠시 뒤 다시 해 주세요.');
      if (communityNeedsState(p.op) && target.state !== p.payload.expectedState) {
        // 예: 공개 유지 창을 열었는데 그사이 지워졌거나 블라인드됐다, 블라인드 복구 창을 열었는데 그사이 삭제됐다.
        p.stale = true; p.code = 'STATE_CHANGED'; p.error = COMMUNITY_STALE_TEXT;
        p.checkingEditedAt = false; p.editedAtError = '';
        return false;
      }
      // 고친 시각만 몰래 받아 처리하지 않는다. 방금 읽은 최신 원문을 확인 창에 보여 주고, 운영자가 그 원문을 본 뒤 직접 다시 누르게 한다(GA1, GA2).
      p.inspectedBody = target.bodyPurged === true ? null : (typeof target.body === 'string' ? target.body : null);
      p.inspectedTitle = typeof target.title === 'string' ? target.title : null;
      p.inspectedState = typeof target.state === 'string' ? target.state : null;
      p.inspected = true;
      if (p.op === 'takedown_pii') p.values = { ...p.values, acknowledgeIrreversible: false };
      p.payload = { ...p.payload, expectedEditedAt: editedAt };
      p.checkingEditedAt = false; p.editedAtError = '';
      return true;
    } catch (err) {
      if (!communityCurrent(stamp) || err?.code === 'SESSION_CHANGED') return false;
      p.checkingEditedAt = false;
      if (communityNoteForbidden(err)) { p.code = err.code; p.editedAtError = adminCommunity.forbiddenText; communityPaint(); }
      else p.editedAtError = err?.message || '원문 상태를 확인하지 못했어요. 잠시 뒤 다시 해 주세요.';
      return false;
    } finally {
      p.editedAtTask = null;
      if (adminCommunity.pending === p && !p.busy) communityRenderConfirm();
    }
  })();
  return p.editedAtTask;
}
// 공개 중인 글의 「신고 기각 (공개 유지)」. dismiss_reports로 신고만 닫는다(GA8).
function communityDismiss(p) { return p?.op === 'dismiss_reports' && (p.payload?.expectedState || p.row?.state) === 'visible'; }
async function communityCheckReauth(pending) {
  try {
    const response = await fetch('/api/synk-id/status', { credentials: 'same-origin' });
    const status = await response.json();
    if (adminCommunity.pending !== pending || pending.busy || pending.code || pending.receipt) return;
    if (status?.reauthNeeded === true) { pending.code = 'REAUTH_REQUIRED'; pending.error = '15분 안에 SYNK ID로 다시 로그인해야 이 일을 할 수 있어요.'; communityRenderConfirm(); }
  } catch { /* 서버가 쓰기 때 다시 본다. */ }
}
function communityLocked(p) { return Boolean(p.busy || p.uncertain || p.stale || COMMUNITY_LOCKING_CODES.includes(p.code)); }
// 판 확인 값(expectedEditedAt)을 확보하는 중에는 보내지 않는다. 즉시 파기는 되돌릴 수 없다는 확인란도 눌려 있어야 한다.
function communitySubmitBlocked(p) {
  return communityLocked(p) || (communityNeedsPrecondition(p.op) && p.checkingEditedAt === true) || (p.op === 'takedown_pii' && !p.values?.acknowledgeIrreversible);
}
const COMMUNITY_TITLES = {
  restore: ['복구 (공개로 되돌리기)', '블라인드나 운영자 삭제를 풀고 다시 보이게 해요.'],
  delete: ['일반 정책 삭제', '규칙 위반으로 지우고 작성자에게 알려요.'],
  takedown_pii: ['즉시 파기', '개인정보, 비밀값, 불법이나 위험한 내용이 담긴 원문을 지금 바로 덮어써요. 되돌릴 수 없어요.'],
  sanction: ['작성자 제재', '읽기는 막지 않고 쓰기만 막아요.'],
  dismiss_reports: ['남은 신고 닫기', '작성자가 이미 지운 글에 남은 신고를 처리 끝으로 닫아요.'],
  resolve_appeal: ['이의 신청 처리', '']
};
// 판 확인 값을 읽는 중, 읽지 못함, 방금 읽은 최신 원문. 즉시 파기, 되살리기, 남은 신고 닫기가 함께 쓴다(r3 GA2, GA5).
function communityCheckingMarkup(p) {
  return p.checkingEditedAt ? '<p class="grants-note" role="status">원문이 그사이 고쳐졌는지 확인하는 중이에요.</p>' : '';
}
function communityEditedErrorMarkup(p) {
  if (!p.editedAtError) return '';
  const again = p.op === 'takedown_pii' ? '「지금 파기」를 다시 누르면 한 번 더 확인해요.' : '확인 단추를 다시 누르면 한 번 더 확인해요.';
  return `<p class="form-error grants-error" role="alert">${escape(p.editedAtError)} ${again}</p>`;
}
function communityInspectedMarkup(p) {
  if (!p.inspected) return '';
  const note = p.op === 'takedown_pii'
    ? '파기하기 전에 아래 원문이 지우려는 글이 맞는지 확인한 뒤 확인란을 눌러 주세요.'
    : '처리하기 전에 아래 원문이 처리하려는 글이 맞는지 확인해 주세요.';
  return `<div class="community-inspected"><strong>방금 다시 읽은 최신 원문</strong><p class="grants-note">${note}</p>
      ${p.inspectedState ? `<p class="grants-sub">지금 상태: ${escape(COMMUNITY_STATES[p.inspectedState] || p.inspectedState)}</p>` : ''}
      ${p.inspectedTitle ? `<p class="community-inspect-title">${escape(p.inspectedTitle)}</p>` : ''}
      ${p.inspectedBody !== null && p.inspectedBody !== undefined ? `<pre class="community-full-body">${escape(p.inspectedBody)}</pre>` : '<p class="community-preview is-empty">원문이 이미 파기돼 볼 수 없어요.</p>'}</div>`;
}
function communityPreconditionMarkup(p) { return `${communityInspectedMarkup(p)}${communityCheckingMarkup(p)}${communityEditedErrorMarkup(p)}`; }
function communityFieldsMarkup(p) {
  const v = p.values || {};
  const max = COMMUNITY_REASON_MAX[p.op] || 500;
  const reason = (label = '처리 사유') => `<label class="field"><span>${label} (2자 이상 ${max}자 안, 작성자에게 알릴 수 있어요)</span><input name="reason" maxlength="${max}" minlength="2" required autocomplete="off" value="${escape(v.reason || '')}"></label>`;
  if (communityDismiss(p)) return `${reason('기각하는 이유')}<p class="grants-note">글은 지금처럼 공개된 채로 두고, 이 글에 쌓인 신고만 처리 끝으로 닫아요. 72시간 넘은 신고 수에서도 빠져요.</p>${communityPreconditionMarkup(p)}`;
  if (p.op === 'restore') return `${reason('되살리는 이유')}${communityPreconditionMarkup(p)}`;
  if (p.op === 'dismiss_reports') return `${reason('닫는 이유')}<p class="grants-note">글은 작성자가 이미 지웠어요. 남은 신고만 처리 끝으로 닫고 72시간 넘은 신고 수에서도 빠져요. 개인정보나 불법 신고가 남아 있으면 먼저 원문을 확인하고 즉시 파기해 주세요.</p>${communityPreconditionMarkup(p)}`;
  if (p.op === 'delete') return `${reason('지우는 이유')}<p class="grants-warning">지운 글은 바로 목록에서 빠지고, 본문은 이의 기간 30일 동안 운영자만 볼 수 있게 둔 뒤 자동으로 파기돼요. 작성자는 30일 안에 한 번 이의를 낼 수 있어요.</p>`;
  if (p.op === 'takedown_pii') {
    const chosen = COMMUNITY_TAKEDOWN_REASONS.some(([key]) => key === v.reason) ? v.reason : 'pii';
    const checking = communityCheckingMarkup(p);
    const editedError = communityEditedErrorMarkup(p);
    // 원문을 다시 읽는 중이거나 보내는 중에는 확인란을 잠근다(GA7).
    const ackLocked = p.checkingEditedAt === true || p.busy === true;
    const inspected = communityInspectedMarkup(p);
    return `<fieldset class="community-choice"><legend>파기하는 이유</legend>
      ${COMMUNITY_TAKEDOWN_REASONS.map(([key, label]) => `<label class="grants-check"><input type="radio" name="reason" value="${key}" ${chosen === key ? 'checked' : ''}><span>${label}</span></label>`).join('\n      ')}</fieldset>
    <div class="community-danger-box" role="alert"><strong>원문을 즉시 덮어써요. 되살릴 수 없어요.</strong><p>제목, 본문, 부가 정보가 지금 바로 비워지고 운영자 삭제 상태가 돼요. 작성자가 이의를 내서 받아들여도 원문은 돌아오지 않아요. 감사 기록에는 지운 본문의 해시와 시각만 남아요.</p></div>
    ${inspected}
    <label class="grants-check"><input type="checkbox" name="acknowledgeIrreversible" data-community-ack ${v.acknowledgeIrreversible ? 'checked' : ''} ${ackLocked ? 'disabled aria-disabled="true"' : ''}><span>원문을 되살릴 수 없다는 것을 확인했어요.</span></label>${checking}${editedError}`;
  }
  if (p.op === 'sanction') return `<label class="field"><span>제재 단계</span><select name="level" required>${COMMUNITY_LEVELS.map(([key, label]) => `<option value="${key}" ${v.level === key ? 'selected' : ''}>${label}</option>`).join('')}</select></label>${reason('제재 사유')}<p class="grants-note">읽기는 막지 않아요. 단계와 사유는 제재 기록에 남아요.</p>`;
  if (p.op === 'resolve_appeal') {
    const accept = p.payload.decision === 'accepted';
    return `<label class="field"><span>메모 (고르면 적어요, 500자 안)</span><input name="note" maxlength="500" autocomplete="off" value="${escape(v.note || '')}"></label>
      ${accept && p.appeal.purged ? '<p class="grants-warning">이 글은 이미 영구 파기됐어요. 받아들여도 본문은 복구되지 않아요.</p>' : ''}
      ${accept ? '' : '<p class="grants-note">기각하면 30일 보관 뒤 본문을 영구 파기해요.</p>'}`;
  }
  return '';
}
function communityLinesMarkup(p) {
  const lines = [];
  if (p.row) {
    lines.push(['대상', `${communityTargetLabel(p.row.targetType)} ${communityShortId(p.row.targetId)}`]);
    if (p.row.title) lines.push(['제목', p.row.title]);
    lines.push(['상태', COMMUNITY_STATES[p.row.state] || p.row.state], ['신고', `${communityCount(p.row.reportCount)}건`]);
    if (p.op === 'sanction') lines.push(['작성자', communityShortId(p.row.authorId)]);
  }
  if (p.appeal) lines.push(['대상', `${communityTargetLabel(p.appeal.targetType)} ${communityShortId(p.appeal.targetId)}`], ['결정', p.payload.decision === 'accepted' ? '받아들이기' : '기각'], ['원문', p.appeal.purged ? '파기됨, 복구 불가' : '보관 중']);
  return lines.length ? `<dl class="grants-lines">${lines.map(([label, value]) => `<div><dt>${escape(label)}</dt><dd>${escape(value)}</dd></div>`).join('')}</dl>` : '';
}
// 파기 영수증에는 파기 시각(purgedAt)과 본문 해시(bodySha256)를 있는 대로 빠짐없이 보인다(GA5, GA9).
function communityReceiptHeadline(receipt) {
  if (receipt?.alreadyPurged !== true) return '원문을 파기했어요.';
  if (receipt.bodySha256) return COMMUNITY_ALREADY_PURGED_TEXT;
  return receipt.purgedAt ? COMMUNITY_ALREADY_PURGED_NO_HASH_TEXT : COMMUNITY_ALREADY_PURGED_NO_TIME_TEXT;
}
function communityReceiptMarkup(p) {
  const receipt = p.receipt, already = receipt.alreadyPurged === true;
  const close = '<div class="modal-actions"><button type="button" class="btn primary" data-action="close-modal">닫기</button></div>';
  const note = already
    ? (receipt.bodySha256 ? '앞서 파기했을 때의 시각과 해시를 그대로 보여 드려요. 이번에 새로 지운 것은 없어요.' : '이번에 새로 지운 것은 없어요. 원문은 남지 않아요.')
    : '';
  const time = receipt.purgedAt ? escape(communityTime(receipt.purgedAt)) : '남지 않았어요';
  const hash = receipt.bodySha256 ? `<dd class="community-hash">${escape(receipt.bodySha256)}</dd>` : '<dd>남지 않았어요</dd>';
  return `<div class="community-receipt" role="status"><strong>${communityReceiptHeadline(receipt)}</strong>
    ${note ? `<p class="grants-note">${note}</p>` : ''}
    <dl class="grants-lines"><div><dt>파기한 시각</dt><dd>${time}</dd></div><div><dt>지운 본문의 SHA-256 해시</dt>${hash}</div></dl>
    <p class="grants-note">${receipt.bodySha256 ? '이 해시와 시각이 영수증이에요.' : '이 시각이 영수증이에요.'} 원문은 남지 않아요.</p></div>
    ${close}`;
}
// 파기 성공 알림에 붙일 영수증 한 줄: 파기 시각과 해시(GA9).
function communityReceiptNote(receipt) {
  if (!receipt) return '';
  return ` 파기 시각 ${receipt.purgedAt ? communityTime(receipt.purgedAt) : '없음'}, 해시 ${receipt.bodySha256 || '없음'}`;
}
// 쓰기 요청이 진행 중이면(pending.busy) 확인 창의 닫기 단추를 모두 막는다. 배경 누르기와 Esc는 아래 붙잡기 처리기가 막는다(GB2).
function communityModalBusy() { return Boolean(adminCommunity.pending?.busy); }
function communityLockCloseButtons() {
  if (typeof document === 'undefined' || typeof document.querySelectorAll !== 'function') return;
  const busy = communityModalBusy();
  for (const button of document.querySelectorAll('#overlay [data-action="close-modal"]')) {
    button.disabled = busy;
    if (busy) button.setAttribute?.('aria-disabled', 'true'); else button.removeAttribute?.('aria-disabled');
  }
}
function communityRenderConfirm() {
  const p = adminCommunity.pending; if (!p) return;
  const [title, subtitle] = communityDismiss(p) ? ['신고 기각 (공개 유지)', '신고가 맞지 않으면 글은 그대로 두고 신고만 닫아요.'] : COMMUNITY_TITLES[p.op] || ['커뮤니티 신고 처리', ''];
  if (p.receipt) { modal(escape(title), '처리 영수증', communityReceiptMarkup(p)); communityLockCloseButtons(); return; }
  const desktop = typeof getSynkDesktopBridge === 'function' && getSynkDesktopBridge();
  const reauth = p.code === 'REAUTH_REQUIRED'
    ? `<div class="grants-reauth" role="alert"><p>${escape(p.error || '15분 안에 SYNK ID로 다시 로그인해야 이 일을 할 수 있어요.')}</p>${desktop ? '<p>데스크톱 앱 안에서는 SYNK ID로 다시 로그인할 수 없어요. 브라우저에서 Workspace를 열어 해 주세요.</p>' : '<button type="button" class="btn primary synk-id-button" data-community-action="reauth">SYNK ID로 다시 로그인</button><p class="grants-sub">마치면 이 확인 창으로 돌아와요.</p>'}</div>`
    : (p.error || p.uncertain || p.stale) ? `<p class="form-error grants-error" role="alert">${escape(p.error || (p.stale ? COMMUNITY_STALE_TEXT : COMMUNITY_UNCERTAIN_TEXT))}</p>` : '';
  // 작성자가 지운 글에 개인정보나 불법 신고가 남아 닫을 수 없으면 같은 대상의 즉시 파기로 바로 넘어간다(GA2).
  const toTakedown = p.op === 'dismiss_reports' && p.code === 'TAKEDOWN_REQUIRED' && p.row
    ? `<button type="button" class="btn danger" data-community-action="takedown-instead">즉시 파기로 처리하기</button>` : '';
  const danger = p.op === 'takedown_pii' || p.op === 'delete' || (p.op === 'sanction' && p.values?.level === 'ban_permanent');
  const label = p.op === 'takedown_pii' ? '지금 파기' : communityDismiss(p) ? '신고 기각' : p.op === 'resolve_appeal' ? (p.payload.decision === 'accepted' ? '받아들이기' : '기각') : (COMMUNITY_TITLES[p.op]?.[0] || '확인');
  const fields = p.uncertain || p.busy ? `<fieldset class="grants-fields" disabled>${communityFieldsMarkup(p)}</fieldset>` : communityFieldsMarkup(p);
  modal(escape(title), subtitle ? escape(subtitle) : '', `<form data-community-form="confirm" class="form-stack grants-confirm community-confirm">
    ${communityLinesMarkup(p)}
    ${fields}
    ${reauth}
    <div class="modal-actions"><button type="button" class="btn quiet" data-action="close-modal" ${p.busy ? 'disabled aria-disabled="true"' : ''}>닫기</button>${p.uncertain || p.stale ? '<button type="button" class="btn" data-community-action="refresh-close">대기열 새로 불러오기</button>' : ''}${toTakedown}<button type="submit" class="btn ${danger ? 'danger' : 'primary'}" data-community-submit ${communitySubmitBlocked(p) ? 'disabled' : ''}>${p.busy ? '처리 중' : escape(label)}</button></div>
  </form>`);
  communityLockCloseButtons();
}
const COMMUNITY_CONTROL = /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u2069\ufeff]/;
// 확인 창에 지금 적혀 있는 입력값을 읽는다(사유, 제재 단계, 메모, 되돌릴 수 없다는 확인).
function communityReadForm(p, form) {
  const data = new FormData(form);
  return { reason: String(data.get('reason') || ''), level: String(data.get('level') || p.values?.level || 'warn'), note: String(data.get('note') || ''), acknowledgeIrreversible: data.get('acknowledgeIrreversible') === 'on' };
}
function communityCollect(p, form) {
  p.values = communityReadForm(p, form);
  const payload = { ...p.payload };
  if (p.op === 'takedown_pii') {
    if (!COMMUNITY_TAKEDOWN_REASONS.some(([key]) => key === p.values.reason)) return '파기하는 이유를 골라 주세요.';
    if (!p.values.acknowledgeIrreversible) return '원문을 되살릴 수 없다는 것을 확인해 주세요.';
    payload.reason = p.values.reason;
  } else if (p.op === 'resolve_appeal') {
    const note = p.values.note.trim();
    if (note.length > 500 || COMMUNITY_CONTROL.test(note)) return '메모는 500자 안으로, 보이지 않는 글자 없이 적어 주세요.';
    if (note) payload.note = note;
  } else {
    const reason = p.values.reason.trim();
    const max = COMMUNITY_REASON_MAX[p.op] || 500;
    if (reason.length < 2 || reason.length > max || COMMUNITY_CONTROL.test(reason)) return `사유를 2자 이상 ${max}자 안으로 적어 주세요.`;
    payload.reason = reason;
    if (p.op === 'sanction') {
      if (!COMMUNITY_LEVELS.some(([key]) => key === p.values.level)) return '제재 단계를 골라 주세요.';
      payload.level = p.values.level;
    }
  }
  p.payload = payload;
  return '';
}
const COMMUNITY_DONE = {
  restore: '다시 보이게 했어요.', delete: '지웠어요. 본문은 30일 뒤 자동으로 파기돼요.',
  sanction: '작성자를 제재했어요.', takedown_pii: '원문을 파기했어요.', dismiss_reports: '남은 신고를 닫았어요.'
};
function communityDoneText(p, result) {
  if (p.op === 'takedown_pii') {
    return communityReceiptHeadline(result);
  }
  if (p.op === 'resolve_appeal') {
    if (p.payload.decision !== 'accepted') return '이의를 기각했어요.';
    return result?.restored === false ? COMMUNITY_APPEAL_KEPT_PURGED_TEXT : '이의를 받아들였어요.';
  }
  // 남은 신고 닫기는 창을 열 때의 상태가 아니라 서버가 실제로 한 일(resolution)로 알린다. 모르는 값이면 공개 유지라고 말하지 않는다(r3 GA2).
  if (p.op === 'dismiss_reports') {
    if (result?.resolution === 'dismissed') return '신고를 기각했어요. 글은 공개된 채로 둬요.';
    if (result?.resolution === 'author_deleted') return '작성자가 지운 글의 남은 신고를 닫았어요.';
    return COMMUNITY_DONE.dismiss_reports;
  }
  return COMMUNITY_DONE[p.op] || '처리했어요.';
}
// 지금 확인 창의 확인란이 실제로 눌려 있는지 본다. 화면에 확인란이 있으면 그 상태도 함께 본다(GA7).
function communityAcknowledged(p) {
  if (p?.values?.acknowledgeIrreversible !== true) return false;
  const box = typeof document !== 'undefined' && typeof document.querySelector === 'function' ? document.querySelector('form[data-community-form="confirm"] [data-community-ack]') : null;
  return box ? box.checked === true : true;
}
async function communitySubmit(form) {
  const p = adminCommunity.pending; if (!p || communityLocked(p) || p.receipt || p.checkingEditedAt) return;
  const invalid = communityCollect(p, form);
  if (invalid) { p.error = invalid; p.code = null; communityRenderConfirm(); return; }
  // 판 확인 값을 아직 모르면 원문 전체 보기로 먼저 확인한다. 확인하지 못했거나 그사이 상태가 바뀌었으면 보내지 않는다(GA1, r3 GA2, GA5).
  if (communityNeedsEditedAt(p)) {
    const seen = p.inspected === true;
    const known = await communityEnsureEditedAt(p);
    if (adminCommunity.pending !== p) return;
    if (!known || p.stale || communityNeedsEditedAt(p)) { communityRenderConfirm(); return; }
    // 방금 읽은 최신 원문을 처음 보여 주게 됐으면, 운영자가 그 원문을 눈으로 확인한 뒤 다시 누르게 한 번 멈춘다.
    // 즉시 파기는 아래에서 확인란이 풀린 것으로 멈춘다.
    if (!seen && p.inspected === true && communityNeedsState(p.op)) {
      p.error = '방금 다시 읽은 원문을 확인한 뒤 한 번 더 눌러 주세요.'; p.code = null;
      communityRenderConfirm(); return;
    }
  }
  // 되살리기와 남은 신고 닫기는 열려 있던 상태와 고친 시각 없이 보내지 않는다(r3 GA2, GA5).
  if (communityNeedsState(p.op) && (typeof p.payload?.expectedState !== 'string' || !p.payload.expectedState || p.payload?.expectedEditedAt === undefined)) {
    p.error = COMMUNITY_PRECONDITION_TEXT; p.code = null;
    communityRenderConfirm(); return;
  }
  // 기다리는 사이 확인란이 풀렸거나(원문을 새로 읽으면 일부러 풀린다) 판 확인 값이 없으면 보내지 않는다(GA7).
  if (p.op === 'takedown_pii' && (!communityAcknowledged(p) || p.payload?.expectedEditedAt === undefined)) {
    if (!p.editedAtError) p.error = p.inspected ? '방금 다시 읽은 원문을 확인한 뒤 확인란을 눌러 주세요.' : '원문을 되살릴 수 없다는 것을 확인해 주세요.';
    communityRenderConfirm(); return;
  }
  const stamp = communityStamp();
  p.busy = true; p.error = ''; p.code = null; communityRenderConfirm();
  try {
    const body = { op: p.op, ...p.payload, confirm: true, ...(p.op === 'takedown_pii' ? { acknowledgeIrreversible: true } : {}) };
    const result = await communityCall(body);
    p.busy = false;
    if (!communityCurrent(stamp)) return;
    // 그사이 창이 바뀌었어도(다른 확인 창, 원문 전체 보기 등) 처리된 결과는 버리지 않는다. 알림과 대기열 새로고침은 언제나 한다(GB2).
    const shown = adminCommunity.pending === p;
    if (p.op === 'takedown_pii') {
      // 영수증(덮어쓴 시각 + 64자리 해시)이 없으면 「원문을 파기했어요」를 띄우지 않고, 다시 보내지 않게 잠근 채 대기열부터 새로 읽게 한다.
      if (!communityValidReceipt(result)) {
        p.uncertain = true; p.error = COMMUNITY_UNCERTAIN_TEXT;
        if (shown) communityRenderConfirm(); else notify(COMMUNITY_UNCERTAIN_TEXT);
        void adminCommunityLoad(); return;
      }
      p.receipt = { purgedAt: result.purgedAt || null, bodySha256: result.bodySha256 ? String(result.bodySha256).toLowerCase() : null, alreadyPurged: result.alreadyPurged === true };
      // 파기 영수증은 되돌릴 수 없는 일의 유일한 확인이라, 다른 확인 창이 열려 있지 않으면 다시 띄운다.
      if (shown || !adminCommunity.pending) { adminCommunity.pending = p; adminCommunity.inspect = null; communityRenderConfirm(); }
    } else if (shown) { adminCommunity.pending = null; closeModal(); }
    const done = communityDoneText(p, result);
    notify(p.op === 'takedown_pii' ? `${done}${communityReceiptNote(p.receipt)}` : done);
    void adminCommunityLoad();
  } catch (err) {
    p.busy = false;
    if (!communityCurrent(stamp) || err?.code === 'SESSION_CHANGED') return;
    if (adminCommunity.pending !== p) {
      // 창이 바뀐 뒤 돌아온 실패도 알리고, 결과를 모르는 실패면 대기열을 새로 읽는다.
      notify(COMMUNITY_UNKNOWN_CODES.includes(err?.code) ? COMMUNITY_UNCERTAIN_TEXT : (err?.message || '처리하지 못했어요.'));
      void adminCommunityLoad(); return;
    }
    p.code = err?.code || null;
    // 운영자 함수에 닿았는지 모르는 실패는 같은 창에서 다시 보내지 않고 대기열을 먼저 새로 읽게 한다. STORAGE는 확정하지 않았다는 뜻이라 다시 눌러도 된다.
    const unknown = COMMUNITY_UNKNOWN_CODES.includes(err?.code) || (!err?.status && !err?.code && err?.name !== 'AbortError');
    p.uncertain = unknown;
    p.stale = !unknown && COMMUNITY_STALE_CODES.includes(err?.code);
    p.error = unknown ? COMMUNITY_UNCERTAIN_TEXT : p.stale && err?.code === 'STATE_CHANGED' ? COMMUNITY_STALE_TEXT : (err?.message || '처리하지 못했어요.');
    if (communityNoteForbidden(err)) { p.error = adminCommunity.forbiddenText; communityPaint(); }
    communityRenderConfirm();
  }
}

/* 다시 로그인: 반 · 이용 권한과 같이 SYNK ID 포털에서 같은 SYNK ID로 실제 로그인을 다시 받고 이 확인 창으로 돌아온다. */
function communityConfirmForm(button) {
  const form = button?.closest?.('form[data-community-form="confirm"]');
  if (form) return form;
  return typeof document !== 'undefined' && typeof document.querySelector === 'function' ? document.querySelector('form[data-community-form="confirm"]') : null;
}
async function communityReauth(button) {
  const p = adminCommunity.pending; if (!p || !state.synkUserId || !state.user) return;
  if (button) button.disabled = true;
  try {
    // 나가기 직전에 창에 적어 둔 사유, 메모, 고른 값을 읽어 둔다(GB3). 손님이 쓴 글은 담지 않는다.
    const form = communityConfirmForm(button);
    if (form && typeof FormData === 'function') { try { p.values = { ...p.values, ...communityReadForm(p, form) }; } catch { /* 읽지 못하면 이미 담긴 값을 쓴다. */ } }
    const saved = { version: 2, userId: state.user.id, synkUserId: state.synkUserId, savedAt: Date.now(), view: adminCommunity.view, pending: communitySavedPending(p) };
    sessionStorage.setItem(COMMUNITY_RESTORE_KEY, JSON.stringify(saved));
    const response = await fetch('/api/synk-id/start', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'login', expectedAccountId: state.synkUserId, returnTo: 'admin', reauth: true }) });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || typeof data.authorizationUrl !== 'string') throw new Error(data.error || 'SYNK ID 확인을 시작하지 못했어요.');
    const url = new URL(data.authorizationUrl);
    if (url.protocol !== 'https:' || url.username || url.password) throw new Error('SYNK ID 확인 주소를 확인하지 못했어요.');
    try { sessionStorage.setItem('synk.workspace.synkAction', 'login'); } catch {}
    location.assign(url.href);
  } catch (err) {
    try { sessionStorage.removeItem(COMMUNITY_RESTORE_KEY); } catch {}
    if (button?.isConnected) button.disabled = false;
    p.error = err?.message || 'SYNK ID 확인을 시작하지 못했어요.'; communityRenderConfirm();
  }
}
// 다시 로그인하러 나갈 때 남기는 값. 손님이 쓴 제목, 본문 미리보기, 이의 내용은 담지 않고 다시 찾는 데 필요한 식별자와 운영자가 고른 값만 담는다.
// 즉시 파기는 되돌릴 수 없다는 확인란을 눌렀는지도 함께 담는다(그 밖의 일에는 담지 않는다).
// 돌아오면 대기열을 새로 읽어 같은 식별자의 줄을 다시 찾아 확인 창을 연다(못 찾으면 그사이 처리된 것으로 알린다).
// 되살리기와 남은 신고 닫기는 창을 열 때의 상태(expectedState)와 고친 시각(expectedEditedAt)도 담아, 돌아왔을 때 새 줄 값으로 몰래 덮지 않는다(r3 GA2, GA5).
const COMMUNITY_SAVED_KEYS = ['op', 'decision', 'targetType', 'targetId', 'appealId', 'memberId', 'expectedState', 'expectedEditedAt', 'reason', 'level', 'note'];
function communitySavedPending(p) {
  const source = { op: p.op, ...(p.row ? { targetType: p.row.targetType, targetId: p.row.targetId } : {}), ...p.payload, reason: p.values?.reason, level: p.values?.level, note: p.values?.note };
  const saved = {};
  for (const key of COMMUNITY_SAVED_KEYS) if (source[key] !== undefined && (source[key] === null || typeof source[key] === 'string')) saved[key] = source[key];
  if (p.op === 'takedown_pii' && p.values?.acknowledgeIrreversible === true) saved.acknowledgeIrreversible = true;
  return saved;
}
function adminCommunityRestore() {
  let saved = null;
  try { saved = JSON.parse(sessionStorage.getItem(COMMUNITY_RESTORE_KEY) || 'null'); } catch { saved = null; }
  communityForgetSaved();
  if (!saved || saved.version !== 2 || !saved.pending || typeof saved.pending !== 'object' || saved.userId !== state.user?.id || saved.synkUserId !== state.synkUserId || !(Date.now() - saved.savedAt < COMMUNITY_RESTORE_MS)) return false;
  const pending = {};
  for (const key of COMMUNITY_SAVED_KEYS) if (Object.hasOwn(saved.pending, key) && (saved.pending[key] === null || typeof saved.pending[key] === 'string')) pending[key] = saved.pending[key];
  if (pending.op === 'takedown_pii' && saved.pending.acknowledgeIrreversible === true) pending.acknowledgeIrreversible = true;
  if (!['restore', 'delete', 'takedown_pii', 'sanction', 'resolve_appeal', 'dismiss_reports'].includes(pending.op)) return false;
  adminCommunity.view = ['reports', 'appeals', 'audit'].includes(saved.view) ? saved.view : 'reports';
  if (typeof adminState !== 'undefined') adminState.tab = 'community';
  if (typeof memberDirectory !== 'undefined' && memberDirectory.mode !== 'staff' && typeof showDirectoryMode === 'function') showDirectoryMode('staff');
  if (typeof adminPaint === 'function') adminPaint();
  void communityResume(pending, saved.savedAt);
  return true;
}
// 되살릴 값은 메모리(pendingRestore)에 두고, 대기열을 성공적으로 읽었을 때 쓴다(GB6). 첫 읽기가 실패해도 「다시 시도」로 성공하면 그때 되살린다.
async function communityResume(saved, savedAt = Date.now()) {
  adminCommunity.pendingRestore = { saved, savedAt, userId: state.user?.id || null, synkUserId: state.synkUserId || null };
  void adminCommunityLoadSummary();
  await adminCommunityLoad();
}
function communityConsumeRestore() {
  const restore = adminCommunity.pendingRestore; if (!restore) return;
  adminCommunity.pendingRestore = null;
  if (restore.userId !== (state.user?.id || null) || restore.synkUserId !== (state.synkUserId || null) || !(Date.now() - restore.savedAt < COMMUNITY_RESTORE_MS)) return;
  if (adminCommunity.pending || adminCommunity.forbidden || !adminCommunity.queue.data) return;
  const saved = restore.saved;
  const base = { busy: false, error: '', code: null, uncertain: false, stale: false, receipt: null, values: { reason: saved.reason || '', level: saved.level || 'warn', note: saved.note || '', acknowledgeIrreversible: saved.op === 'takedown_pii' && saved.acknowledgeIrreversible === true } };
  if (saved.op === 'resolve_appeal') {
    const appeal = communityFindAppeal(saved.appealId);
    if (!appeal || appeal.status !== 'open' || !['accepted', 'rejected'].includes(saved.decision)) { notify('다시 로그인하는 사이 그 이의 신청이 이미 처리됐어요. 목록을 확인해 주세요.'); return; }
    adminCommunity.pending = { ...base, kind: saved.decision === 'accepted' ? 'appeal-accept' : 'appeal-reject', op: 'resolve_appeal', appeal, payload: { appealId: appeal.id, decision: saved.decision } };
  } else {
    const row = communityFindReport(`${saved.targetType}:${saved.targetId}`);
    if (!row || (saved.op === 'sanction' && row.authorId !== saved.memberId)) { notify('다시 로그인하는 사이 그 글의 신고가 이미 처리됐어요. 대기열을 확인해 주세요.'); return; }
    const kind = { restore: 'restore', delete: 'delete', takedown_pii: 'takedown', sanction: 'sanction', dismiss_reports: 'dismiss' }[saved.op];
    if (saved.op === 'takedown_pii' && !COMMUNITY_TAKEDOWN_REASONS.some(([key]) => key === base.values.reason)) base.values.reason = communityDefaultTakedownReason(row);
    const savedEditedAt = Object.hasOwn(saved, 'expectedEditedAt') ? saved.expectedEditedAt : undefined;
    adminCommunity.pending = { ...base, kind, op: saved.op, row, payload: communityTargetPayload(saved.op, row, savedEditedAt, saved.expectedState) };
    // 다시 로그인하는 사이 상태나 고친 시각이 바뀌었으면 보내지 않고 대기열부터 확인하게 잠근다.
    if (communityNeedsState(saved.op) && (row.state !== saved.expectedState || (savedEditedAt !== undefined && Object.hasOwn(row, 'editedAt') && !communitySameInstant(row.editedAt ?? null, savedEditedAt)))) {
      const pending = adminCommunity.pending;
      pending.stale = true; pending.code = 'STATE_CHANGED'; pending.error = COMMUNITY_STALE_TEXT;
    }
  }
  const pending = adminCommunity.pending;
  if (!pending.stale && communityNeedsEditedAt(pending)) void communityEnsureEditedAt(pending);
  communityRenderConfirm();
}

/* 원문 전체 보기: 대기열의 400자 미리보기로는 판단하기 어려울 때 본문 전체, 부가 정보(meta), 신고 메모, 이의, 처리 이력을 한 창에서 본다(읽기 전용).
   손님이 쓴 글과 메모는 모두 escape()를 거친다. 창 아래의 처리 단추는 신고 줄과 같은 확인 창으로 이어진다. */
function communityMetaValue(value) {
  if (Array.isArray(value)) return value.map(item => String(item)).join(', ');
  if (typeof value === 'boolean') return value ? '예' : '아니요';
  return String(value);
}
function communityInspectMarkup(view) {
  if (view.error) return `<p class="form-error grants-error" role="alert">${escape(view.error)}</p><div class="modal-actions"><button type="button" class="btn quiet" data-action="close-modal">닫기</button><button type="button" class="btn" data-community-action="inspect" data-key="${escape(view.key)}">다시 시도</button></div>`;
  if (!view.data) return '<p class="community-feedback" role="status">원문을 불러오는 중이에요.</p>';
  const { target, reports, appeals, audit } = view.data;
  const lines = [['대상', `${communityTargetLabel(target.targetType)} ${communityShortId(target.id)}`]];
  if (target.boardSlug) lines.push(['게시판', COMMUNITY_BOARDS[target.boardSlug] || target.boardSlug]);
  lines.push(['상태', COMMUNITY_STATES[target.state] || target.state], ['신고', `${communityCount(target.reportCount)}건`], ['쓴 때', communityTime(target.createdAt)]);
  if (target.editedAt) lines.push(['고친 때', communityTime(target.editedAt)]);
  if (target.deletedAt) lines.push(['지운 때', communityTime(target.deletedAt)]);
  if (target.purgeAt) lines.push(['본문 파기 예정', communityTime(target.purgeAt)]);
  if (target.authorId) lines.push(['작성자', communityShortId(target.authorId)]);
  if (target.blindReason) lines.push(['블라인드 사유', target.blindReason]);
  const meta = target.meta && Object.keys(target.meta).length
    ? `<h3 class="community-inspect-head">부가 정보</h3><dl class="grants-lines community-inspect-meta">${Object.entries(target.meta).map(([key, value]) => `<div><dt>${escape(key)}</dt><dd>${escape(communityMetaValue(value))}</dd></div>`).join('')}</dl>` : '';
  const body = target.bodyPurged
    ? '<p class="community-preview is-empty">원문이 이미 파기돼 볼 수 없어요.</p>'
    : `<pre class="community-full-body">${escape(target.body || '')}</pre>`;
  const reportRows = reports.length
    ? `<ul class="community-inspect-list">${reports.map(item => `<li><span class="admin-chip">${escape(communityReasonLabel(item.reason))}</span> <time datetime="${escape(item.createdAt)}">${escape(communityTime(item.createdAt))}</time>${item.resolvedAt ? ` <span class="grants-sub">처리 끝 ${escape(communityTime(item.resolvedAt))}${item.resolution ? `, ${escape(item.resolution)}` : ''}</span>` : ' <span class="community-badge">미처리</span>'}${item.note ? `<p class="community-inspect-note">${escape(item.note)}</p>` : ''}</li>`).join('')}</ul>`
    : '<p class="community-feedback">신고가 없어요.</p>';
  const appealRows = appeals.length
    ? `<h3 class="community-inspect-head">이의 신청</h3><ul class="community-inspect-list">${appeals.map(item => `<li><span class="admin-chip">${escape(COMMUNITY_APPEAL_STATES[item.status] || item.status)}</span> <time datetime="${escape(item.createdAt)}">${escape(communityTime(item.createdAt))}</time><p class="community-inspect-note">${escape(item.reason || '')}</p>${item.note ? `<p class="grants-sub">운영자 메모: ${escape(item.note)}</p>` : ''}</li>`).join('')}</ul>` : '';
  const auditRows = audit.length
    ? `<h3 class="community-inspect-head">처리 이력</h3><ul class="community-inspect-list">${audit.map(item => `<li><time datetime="${escape(item.at)}">${escape(communityTime(item.at))}</time> ${escape(COMMUNITY_AUDIT_ACTIONS[item.action] || item.action)}${item.note ? `, ${escape(item.note)}` : ''}${item.bodySha256 ? `<small class="grants-sub community-hash">해시 ${escape(item.bodySha256)}</small>` : ''}</li>`).join('')}</ul>` : '';
  // 처리 단추는 대기열의 옛 줄이 아니라 이 창이 방금 읽은 대상 상태로 그린다(GB1).
  const row = communityInspectRow(view);
  const actions = row && !adminCommunity.forbidden ? communityRowActionsMarkup(row, view.key, { inspect: false }) : '';
  return `<div class="community-inspect">
    <dl class="grants-lines">${lines.map(([label, value]) => `<div><dt>${escape(label)}</dt><dd>${escape(value)}</dd></div>`).join('')}</dl>
    ${target.title !== null ? `<h3 class="community-inspect-title">${escape(target.title || '제목 없음')}</h3>` : ''}
    ${body}
    ${meta}
    <h3 class="community-inspect-head">신고 ${communityCount(reports.length)}건</h3>
    ${reportRows}
    ${appealRows}
    ${auditRows}
    ${actions}
  </div>
  <div class="modal-actions"><button type="button" class="btn quiet" data-action="close-modal">닫기</button></div>`;
}
// 원문 전체 보기 응답의 최신 대상(target)을 확인 창이 쓰는 줄 꼴로 바꾼다. 신고 사유와 수는 이 창이 읽은 미처리 신고로 센다.
function communityInspectRow(view) {
  const target = view?.data?.target; if (!target) return null;
  const queued = communityFindReport(view.key);
  const open = (view.data.reports || []).filter(item => !item.resolvedAt);
  const counts = new Map(); for (const item of open) counts.set(item.reason, (counts.get(item.reason) || 0) + 1);
  return {
    targetType: target.targetType, targetId: target.id, state: target.state,
    editedAt: target.editedAt ?? null,
    title: target.title ?? null,
    preview: target.bodyPurged ? null : (target.body ?? null),
    authorId: target.authorId ?? null,
    reportCount: Number.isSafeInteger(target.reportCount) ? target.reportCount : (queued?.reportCount ?? open.length),
    reasons: counts.size ? [...counts].map(([reason, count]) => ({ reason, count })) : (queued?.reasons || []),
    firstReportedAt: queued?.firstReportedAt ?? null, blindedAt: queued?.blindedAt ?? null, blindReason: target.blindReason ?? null
  };
}
// 원문 전체 보기 창 안의 처리 단추: 그 창이 읽은 최신 대상으로 확인 창을 연다.
function communityOpenFromInspect(kind, key) {
  if (communityModalBusy()) return;
  const view = adminCommunity.inspect;
  const row = view && view.key === key ? communityInspectRow(view) : null;
  adminCommunity.inspect = null;
  return communityOpen(kind, key, row ? { row } : {});
}
function communityRenderInspect() {
  const view = adminCommunity.inspect; if (!view) return;
  modal('원문 전체 보기', '복구, 파기, 이의 처리를 정하기 전에 본문과 신고 메모를 끝까지 확인해요.', communityInspectMarkup(view));
}
async function communityInspect(key) {
  const match = /^(post|comment):([0-9a-f-]{36})$/i.exec(String(key || ''));
  if (!match || adminCommunity.forbidden || communityModalBusy()) return;
  const previous = adminCommunity.inspect;
  const view = { key, data: null, error: '', seq: (previous?.seq || 0) + 1 };
  adminCommunity.inspect = view; adminCommunity.pending = null;
  const stamp = communityStamp();
  communityRenderInspect();
  try {
    const result = await communityCall({ op: 'inspect', targetType: match[1].toLowerCase(), targetId: match[2].toLowerCase() });
    if (adminCommunity.inspect !== view || !communityCurrent(stamp)) return;
    if (result?.ok !== true || !result.target || !Array.isArray(result.reports) || !Array.isArray(result.appeals) || !Array.isArray(result.audit)) throw new Error('원문을 확인하지 못했어요. 잠시 뒤 다시 해 주세요.');
    view.data = { target: result.target, reports: result.reports, appeals: result.appeals, audit: result.audit };
  } catch (err) {
    if (adminCommunity.inspect !== view || !communityCurrent(stamp) || err?.code === 'SESSION_CHANGED') return;
    if (communityNoteForbidden(err)) { view.error = adminCommunity.forbiddenText; communityPaint(); }
    else view.error = err?.message || '원문을 불러오지 못했어요.';
  }
  communityRenderInspect();
}

// 쓰기 요청이 진행 중인 확인 창은 배경 누르기와 Esc로 닫지 않는다(GB2). 다른 처리기보다 먼저 받도록 window의 붙잡기 단계에 단다.
function communityGuardClose(event) {
  if (!communityModalBusy()) return;
  const target = event.target;
  const closing = event.type === 'keydown'
    ? event.key === 'Escape'
    : Boolean(target?.classList?.contains?.('modal-backdrop') || target?.closest?.('[data-action="close-modal"]'));
  if (!closing) return;
  event.preventDefault?.(); event.stopImmediatePropagation?.(); event.stopPropagation?.();
}
if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
  window.addEventListener('click', communityGuardClose, true);
  window.addEventListener('keydown', communityGuardClose, true);
}
document.addEventListener('submit', event => {
  const form = event.target?.closest?.('[data-community-form]'); if (!form) return;
  event.preventDefault();
  if (form.dataset.communityForm === 'confirm') void communitySubmit(form);
});
document.addEventListener('change', event => {
  const form = event.target?.closest?.('[data-community-form="confirm"]'); const p = adminCommunity.pending;
  if (!form || !p || p.busy || p.receipt) return;
  if (event.target.matches('[data-community-ack]')) {
    p.values = { ...p.values, acknowledgeIrreversible: event.target.checked };
    const submit = form.querySelector('[data-community-submit]'); if (submit) submit.disabled = communitySubmitBlocked(p);
  } else if (event.target.matches('select[name="level"]')) {
    p.values = { ...p.values, level: event.target.value };
    const submit = form.querySelector('[data-community-submit]'); if (submit) submit.classList.toggle('danger', event.target.value === 'ban_permanent');
  } else if (event.target.matches('input[type="radio"][name="reason"]')) p.values = { ...p.values, reason: event.target.value };
  else if (event.target.matches('input[name="reason"], input[name="note"]')) p.values = { ...p.values, [event.target.name]: event.target.value };
});
document.addEventListener('click', event => {
  const viewButton = event.target.closest?.('[data-community-view]');
  if (viewButton && !viewButton.disabled) { adminCommunity.view = viewButton.dataset.communityView; communityPaint(); return; }
  const button = event.target.closest?.('[data-community-action]'); if (!button || button.disabled) return;
  const action = button.dataset.communityAction;
  if (action === 'refresh') return void adminCommunityLoad();
  if (action === 'open-tab') return void adminCommunityShow();
  if (action === 'refresh-close') { if (communityModalBusy()) return; adminCommunity.pending = null; closeModal(); return void adminCommunityLoad(); }
  if (action === 'reauth') return void communityReauth(button);
  if (action === 'inspect') return void communityInspect(button.dataset.key);
  if (action === 'takedown-instead') {
    const p = adminCommunity.pending; if (!p?.row || p.busy) return;
    const key = `${p.row.targetType}:${p.row.targetId}`;
    adminCommunity.pending = null;
    return void communityOpen('takedown', key, { row: p.row, values: { reason: communityDefaultTakedownReason(p.row) === 'pii' ? 'pii' : 'illegal' } });
  }
  if (['restore', 'delete', 'takedown', 'sanction', 'dismiss'].includes(action)) {
    if (button.dataset.source === 'inspect') return void communityOpenFromInspect(action, button.dataset.key);
    if (communityModalBusy()) return;
    adminCommunity.inspect = null; return void communityOpen(action, button.dataset.key);
  }
  if (action === 'appeal-accept' || action === 'appeal-reject') return void communityOpen(action, button.dataset.appealId);
});
