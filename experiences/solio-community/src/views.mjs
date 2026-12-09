// 화면 조각과 문구. 상태를 갖지 않는 함수만 둔다(시험에서 가짜 문서로 바로 그려 볼 수 있게).

export const BOARDS = Object.freeze([
  { id: 'all', name: '전체' },
  { id: 'cases', name: 'AI 활용 사례', hint: '맡긴 일, 쓴 기능, 전과 후, 한 줄 팁 순서로 적어 주시면 읽는 분이 바로 따라 할 수 있습니다.' },
  { id: 'qna', name: '질문과 답변', hint: '막힌 곳, 쓰는 기능, 시도해 본 것을 적어 주시면 더 빨리 답을 받습니다.' },
  { id: 'rules', name: '규칙과 지시문 공유', hint: '규칙이나 지시문 원문은 ``` 줄 사이에 넣어 주시면 읽는 분이 한 번에 복사할 수 있습니다. 아래에 쓰는 법을 한두 줄 적어 주세요.' },
]);
export const WRITABLE_BOARDS = BOARDS.filter(b => b.id !== 'all');
export const boardName = id => BOARDS.find(b => b.id === id)?.name || '';

export const SORTS = Object.freeze([
  { id: 'latest', name: '최신순' },
  { id: 'bounty', name: '크레딧 의뢰순' },
  { id: 'reactions', name: '공감순' },
  { id: 'unanswered', name: '답변 기다림' },
]);

export const BOUNTY_PRESETS = Object.freeze([0, 50, 100, 300, 500]);
export const UNSETTLED_BOUNTY_STATUSES = Object.freeze(['open', 'review_requested', 'review_expired']);

export function bountyBadgeInfo(bounty) {
  if (!bounty || !Number(bounty.amount)) return null;
  const amount = Number(bounty.amount);
  if (bounty.status === 'open') return { text: `${amount} 크레딧 예치됨`, cls: 'badge bounty-open' };
  if (bounty.status === 'awarded') return { text: `해결 완료 (${amount} 크레딧 지급)`, cls: 'badge bounty-awarded' };
  if (bounty.status === 'review_requested' || bounty.status === 'review_expired') return { text: '크레딧 정산 검토 중', cls: 'badge bounty-review' };
  return { text: '크레딧 의뢰 종료됨', cls: 'badge bounty-closed' };
}

export function authorBadgeLabel(badge) {
  if (badge === 'mentor') return '공식 멘토';
  if (badge === 'admin') return 'SYNK 팀';
  return null;
}

const AI_TOOL_LABELS = Object.freeze({ byok: '직접 연결 키', none: '연결된 AI 도구 없음' });
function formatAiToolLabel(raw) {
  if (!raw || typeof raw !== 'string') return '';
  if (raw.startsWith('cli_')) return '구독 AI 도구';
  return AI_TOOL_LABELS[raw] || raw;
}
export function diagnosticCard(h, diag) {
  if (!diag || typeof diag !== 'object') return null;
  const env = diag.environment && typeof diag.environment === 'object' ? diag.environment : {};
  const toolLabel = formatAiToolLabel(env.aiTool);
  const envParts = [
    env.appVersion ? `앱 ${env.appVersion}` : '',
    env.platform ? `${env.platform}${env.arch ? '/' + env.arch : ''}` : '',
    toolLabel,
  ].filter(Boolean);
  if (Array.isArray(env.recentErrorCodes) && env.recentErrorCodes.length) {
    envParts.push(`오류 코드: ${env.recentErrorCodes.join(', ')}`);
  }
  const listOrText = arr => (Array.isArray(arr) && arr.length
    ? h('ul', { class: 'diag-list' }, arr.map(item => h('li', {}, item)))
    : h('span', { class: 'sub' }, '없음'));
  const row = (label, valueNode) => h('div', { class: 'diag-row' },
    h('dt', { class: 'diag-key' }, label),
    h('dd', { class: 'diag-val' }, valueNode));
  return h('section', { class: 'diag-card', 'aria-label': '솔리오 1차 진단서' },
    h('p', { class: 'diag-head' }, '솔리오 1차 진단서'),
    h('dl', { class: 'diag-dl' },
      row('관련 기능', diag.feature || '기타'),
      row('증상 요약', diag.symptom || ''),
      row('확인된 환경', envParts.join(' / ') || '없음'),
      row('시도해 본 조치', listOrText(diag.triedSteps)),
      row('의심되는 원인', listOrText(diag.suspectedCauses)),
      row('사람에게 확인할 질문', diag.humanAsk || '없음')));
}

export const REPORT_REASONS = Object.freeze([
  { id: 'spam', name: '스팸이나 광고' },
  { id: 'pii', name: '개인정보나 비밀번호, 로그인 키 노출' },
  { id: 'abuse', name: '욕설이나 비방' },
  { id: 'copyright', name: '저작권 침해' },
  { id: 'illegal', name: '불법이거나 위험한 내용' },
  { id: 'other', name: '기타' },
]);

export const STATE_LABELS = Object.freeze({ visible: '공개 중', blinded: '검토 중', deleted: '작성자 삭제', deleted_by_admin: '운영자 삭제' });
// 서버 blind_reason: 신고 사유(report_<사유>), 신고 셋(reports_threshold), 새 계정 링크 검토, 운영자 삭제 사유(pii, secret, 적은 글)
export const REASON_LABELS = Object.freeze({
  ...Object.fromEntries(REPORT_REASONS.flatMap(r => [[r.id, r.name], ['report_' + r.id, r.name]])),
  secret: '비밀번호나 로그인 키 노출', pii: '개인정보 노출', policy: '운영 규칙 위반', reports_threshold: '여러 분의 신고', new_account_link_review: '새 계정의 링크 확인',
});

export const INDUSTRIES = ['음식점', '카페', '미용', '학원과 교육', '쇼핑몰', '병원과 약국', '1인 사업', '기타'];
export const FEATURES = ['자동 답장', '부서 규칙', '사업계획서', '홈페이지 제작', '브랜딩', '경쟁사 살피기', '예약 작업', '기타'];
export const META_LABELS = Object.freeze({ industry: '업종', feature: '관련 기능', department: '쓰는 부서', before: '전', after: '후' });

const SECRET_LABELS = { 'api-key': '로그인 키로 보이는 글자', jwt: '접속 토큰으로 보이는 글자', 'private-key': '개인 키', password: '비밀번호나 키 값', 'random-token': '긴 무작위 글자' };
const FIELD_LABELS = { title: '제목', body: '본문', memo: '메모' };
const MASK_LABELS = { email: '메일 주소', phone: '전화번호', bizno: '사업자 번호', rrn: '주민등록번호', path: '내 컴퓨터 사용자 이름' };

export const DAY = 24 * 3600_000;

export function formatDate(iso, now = Date.now()) {
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return '';
  const diff = now - t;
  if (diff < 60_000) return '방금';
  if (diff < 3600_000) return Math.floor(diff / 60_000) + '분 전';
  if (diff < DAY) return Math.floor(diff / 3600_000) + '시간 전';
  const d = new Date(t);
  return `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')}`;
}

/** 운영자 삭제(deleted_at) 뒤 30일 안이고 아직 신청하지 않은 건만 이의 신청을 받는다(서버 store.appeal과 같다). */
export function appealable(item, now = Date.now()) {
  if (item?.state !== 'deleted_by_admin' || item.appealed) return false;
  if (typeof item.appealable === 'boolean') return item.appealable;
  const since = Date.parse(item.deleted_at);
  return Number.isFinite(since) && now - since <= 30 * DAY;
}

export function secretMessages(secrets) {
  return secrets.map(s => {
    const where = FIELD_LABELS[s.field] || (s.field?.startsWith('meta.') ? '태그' : '본문');
    return `${where} ${s.line}번째 줄에 ${SECRET_LABELS[s.kind] || '비밀번호나 로그인 키로 보이는 글자'}가 있습니다.`;
  });
}

export function maskSummary(counts) {
  const parts = Object.entries(counts).filter(([, n]) => n).map(([k, n]) => `${MASK_LABELS[k] || '개인정보'} ${n}곳`);
  return parts.length ? parts.join(', ') + '을 ●●●로 바꿉니다.' : '';
}

/**
 * 본문을 문단과 원문 블록으로 나눈다. ``` 또는 ~~~ 줄 사이는 원문 블록이다.
 * 여는 펜스의 글자와 길이를 기억해, 같은 글자로 그 길이 이상인 줄에서만 닫는다(안쪽 ``` 코드 블록을 감싼 ```` 원문이 잘리지 않게).
 */
export function splitBody(text, board) {
  const source = String(text ?? '');
  const blocks = [];
  const pushText = chunk => {
    const trimmed = chunk.replace(/^\n+|\n+$/g, '');
    if (trimmed) for (const para of trimmed.split(/\n{2,}/)) if (para.trim()) blocks.push({ type: 'p', text: para });
  };
  const pushCode = chunk => {
    const trimmed = chunk.replace(/^\n+|\n+$/g, '');
    if (trimmed) blocks.push({ type: 'code', text: trimmed });
  };
  let fence = null, buffer = [];
  for (const line of source.split('\n')) {
    const m = line.match(/^ {0,3}(`{3,}|~{3,})(.*)$/);
    if (!fence) {
      // 백틱 펜스의 꼬리말(언어 이름)에는 백틱이 없어야 한다(CommonMark).
      if (m && !(m[1][0] === '`' && m[2].includes('`'))) { pushText(buffer.join('\n')); buffer = []; fence = m[1]; }
      else buffer.push(line);
    } else if (m && m[1][0] === fence[0] && m[1].length >= fence.length && !m[2].trim()) {
      pushCode(buffer.join('\n')); buffer = []; fence = null;
    } else buffer.push(line);
  }
  // 닫히지 않은 펜스는 끝까지 원문으로 본다.
  if (fence) pushCode(buffer.join('\n')); else pushText(buffer.join('\n'));
  // 규칙 게시판의 글에 원문 블록 표시가 없으면 본문 전체를 원문으로 본다.
  if (board === 'rules' && !blocks.some(b => b.type === 'code') && source.trim()) return [{ type: 'code', text: source.trim() }];
  return blocks;
}

/** 목록 요약. 줄바꿈을 한 칸으로 모으고, 자를 때는 끝 마침표와 쉼표를 지운 뒤 말줄임표를 붙인다(「답합니다.…」가 되지 않게). */
export const EXCERPT_MAX = 80;
export function excerptText(text, max = EXCERPT_MAX, { truncated = false } = {}) {
  // 목록에서는 마크다운 머리표(#), 목록표(-, *, 1.)와 펜스를 떼고 글만 보인다.
  const flat = String(text ?? '').replace(/```+|~~~+/g, ' ').replace(/^[ \t]*(?:#{1,6}|[-*+]|\d+[.)])[ \t]+/gm, '').replace(/\s+/g, ' ').trim();
  if (!flat) return '';
  const chars = [...flat];
  if (chars.length <= max && !truncated) return flat;
  const cut = chars.slice(0, max).join('').replace(/[\s.,。、…!?！？:;]+$/u, '');
  return cut + '…';
}

/** 글 정보(업종, 관련 기능, 쓰는 부서 등)는 누르는 단추와 헷갈리지 않게 테두리 없는 키와 값의 띠로 그린다. */
export function metaEntries(meta) {
  return Object.entries(meta || {}).filter(([k, v]) => META_LABELS[k] && typeof v === 'string' && v);
}
export function metaChips(h, meta) {
  const entries = metaEntries(meta);
  if (!entries.length) return null;
  return h('dl', { class: 'meta-band', 'aria-label': '글 정보' }, entries.map(([k, v]) => h('div', { class: 'meta-pair' },
    h('dt', { class: 'meta-key' }, META_LABELS[k]), h('dd', { class: 'meta-value' }, v))));
}

export function postRow(h, item, now = Date.now()) {
  const bounty = bountyBadgeInfo(item.bounty);
  return h('li', { class: 'row', dataset: { board: item.board } },
    h('a', { class: 'row-link', href: '#/p/' + encodeURIComponent(item.id) },
      h('span', { class: 'row-main' },
        h('span', { class: 'row-board' },
          h('span', { class: 'board-dot', 'aria-hidden': 'true' }),
          boardName(item.board),
          bounty ? h('span', { class: bounty.cls }, bounty.text) : null,
          item.diagnosticSummary ? h('span', { class: 'badge diag-tag' }, '솔리오 진단서') : null),
        h('span', { class: 'row-title' }, item.title || ''),
        item.excerpt ? h('span', { class: 'row-excerpt' }, excerptText(item.excerpt, EXCERPT_MAX, { truncated: [...String(item.excerpt)].length >= 200 })) : null,
        h('span', { class: 'row-meta' },
          h('span', { class: 'row-author' }, item.authorName || ''),
          h('time', { class: 'num', datetime: item.createdAt }, formatDate(item.createdAt, now)),
          item.board === 'qna' && item.answered ? h('span', { class: 'badge accepted' }, '도움된 답 있음') : null,
          // 좁은 화면(640px 이하)에서는 오른쪽 숫자 두 칸 대신 이 메타 줄 오른쪽 끝에 공감과 댓글을 적는다.
          h('span', { class: 'row-meta-nums' },
            h('span', { class: 'row-meta-num' }, `공감 ${item.reactionCount || 0}`),
            h('span', { class: 'row-meta-num' }, `댓글 ${item.commentCount || 0}`)))),
      h('span', { class: 'row-nums', 'aria-label': `공감 ${item.reactionCount || 0}개, 댓글 ${item.commentCount || 0}개` },
        h('span', { class: 'num-cell' }, h('span', { class: 'num' }, String(item.reactionCount || 0)), h('span', { class: 'num-label' }, '공감')),
        h('span', { class: 'num-cell' }, h('span', { class: 'num' }, String(item.commentCount || 0)), h('span', { class: 'num-label' }, '댓글')))));
}
