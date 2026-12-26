// 솔리오 멘토 피드백 화면(/mentor-review). 서버 몫은 solio-mentor-ops.mjs.
// - SYNK ID 고객 로그인 세션으로 들어온다. 의뢰 자료는 /api/mentor-portal/packet(서버가 get-mentor-packet 한 길로만 받아 줌)에서 글로만 받는다.
// - 다운로드 단추가 없다. 자료 칸은 고를 수 없고 복사 · 오른쪽 단추 · 끌기를 막는다(입력칸은 그대로). 인쇄하면 비어 나온다.
// - 화면 전체에 멘토 별칭과 열람 시각의 옅은 대각 워터마크를 깐다. 완벽한 막기가 아니라 재공유를 억제하고 추적하는 장치다.
// - 모든 글은 textContent와 만든 요소로만 넣는다(HTML 글을 그대로 끼우지 않는다).
const main = document.getElementById('mr-main'), who = document.getElementById('mr-who'), mark = document.getElementById('mr-mark'), tabsNav = document.getElementById('mr-tabs');
let csrf = '', adminCsrf = '', me = null, cap = null, activeTab = 'bizplan';
// GA7 · CA11: 처음 로그인한 SYNK 계정. 토큰을 다시 받을 때 다른 계정의 토큰을 채택하지 않게 대 본다
let signedUserId = null;
// 열기 · 목록 요청의 차례 번호. 늦게 도착한 앞선 응답이 지금 화면(다른 의뢰와 작성 중인 피드백)을 덮지 않게 한다
let openSeq = 0;
// GF5: 지금 화면이 목록인지 의뢰 화면인지. 열기 · 목록을 누른 순간 바꾼다(응답을 기다리는 동안에도 사용자의 뜻을 따른다)
let mode = 'list';

function el(tag, attrs = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === 'class') e.className = v; else if (k === 'value') e.value = v; else if (k === 'onclick') e.addEventListener('click', v); else e.setAttribute(k, v === true ? '' : String(v));
  }
  for (const kid of kids.flat()) if (kid != null && kid !== false) e.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
  return e;
}
const show = (...nodes) => main.replaceChildren(...nodes.filter(Boolean));
const say = message => el('p', { class: 'mr-notice', role: 'status' }, message);

/* GF9: 응답이 영영 오지 않아도 30초 뒤 끊어 제출 단추 잠금이 풀리게 한다(지원하는 브라우저에서) */
const timeoutSignal = () => (typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function' ? AbortSignal.timeout(30000) : undefined);
/* GF8: 200이어도 평범한 객체가 아니거나(null · [] · HTML) ok: false면 성공으로 보지 않는다 */
const plainObject = v => v !== null && typeof v === 'object' && !Array.isArray(v);
async function api(path, { method = 'GET', body, token } = {}) {
  const signal = timeoutSignal();
  const csrfVal = token !== undefined ? token : csrf;
  let res;
  try {
    res = await fetch(path, { method, credentials: 'same-origin', headers: method === 'GET' ? {} : { 'Content-Type': 'application/json', 'X-CSRF-Token': csrfVal }, ...(body ? { body: JSON.stringify(body) } : {}), ...(signal ? { signal } : {}) });
  } catch { throw Object.assign(new Error('NETWORK'), { code: 'NETWORK', status: 0 }); }
  let data = null;
  try { data = await res.json(); } catch { data = null; }
  if (!res.ok) throw Object.assign(new Error(data?.code || 'NETWORK'), { code: data?.code || 'NETWORK', status: res.status });
  if (!plainObject(data) || data.ok === false) throw Object.assign(new Error((plainObject(data) && data.code) || 'BAD_REPLY'), { code: (plainObject(data) && data.code) || 'BAD_REPLY', status: res.status });
  return data;
}
const diagToken = () => (cap?.isAdmin && adminCsrf ? adminCsrf : csrf);
const diagApi = (path, opts = {}) => api(path, { ...opts, token: diagToken() });
async function refreshDiagCsrf() {
  if (cap?.isAdmin) {
    try {
      const next = await api('/api/mentor-portal/capabilities');
      if (typeof next?.adminCsrfToken === 'string' && next.adminCsrfToken) {
        adminCsrf = next.adminCsrfToken;
        return { ok: true };
      }
      return { ok: false, code: 'CSRF_STALE' };
    } catch (e) {
      return { ok: false, code: e?.code === 'SIGN_IN_REQUIRED' || e?.status === 401 ? 'SIGN_IN_REQUIRED' : 'CSRF_STALE' };
    }
  }
  return refreshCsrf();
}
/* GF3 · CF1 · GA7 · CA11: 쓰던 양식은 그대로 두고 /api/customer/me에서 새 토큰을 받는다.
   같은 SYNK 계정이고 /api/mentor-portal/me가 같은 활성 멘토(현재 서약 유지)일 때만 토큰을 채택한다.
   로그아웃은 SIGN_IN_REQUIRED, 다른 계정 · 다른 멘토는 ACCOUNT_CHANGED, 활동 꺼짐은 NOT_ACTIVE, 서약 만료는 NDA_REQUIRED.
   네트워크 등 잠깐의 실패는 CSRF_STALE(토큰은 그대로 두고 양식도 남긴다) */
const REFRESH_STOP = ['SIGN_IN_REQUIRED', 'CANCELLED', 'PURGED', 'NOT_ASSIGNED', 'NOT_FOUND', 'NOT_ACTIVE', 'NOT_MENTOR', 'NDA_REQUIRED', 'FORBIDDEN'];
async function refreshCsrf() {
  let c, m;
  // GA24: /api/customer/me가 직접 401 · SIGN_IN_REQUIRED로 거절하면 잠깐의 실패(CSRF_STALE)가 아니라 로그인 만료로 본다
  try { c = await api('/api/customer/me'); } catch (e) { return { ok: false, code: e?.code === 'SIGN_IN_REQUIRED' || e?.status === 401 ? 'SIGN_IN_REQUIRED' : 'CSRF_STALE' }; }
  if (!c?.authenticated) return { ok: false, code: 'SIGN_IN_REQUIRED' };
  try { m = await api('/api/mentor-portal/me'); } catch (e) { return { ok: false, code: REFRESH_STOP.includes(e?.code) ? e.code : 'CSRF_STALE' }; }
  if ((signedUserId && c?.user?.id !== signedUserId) || !m || m.mentorId !== me?.mentorId) return { ok: false, code: 'ACCOUNT_CHANGED' };
  if (m.active === false) return { ok: false, code: 'NOT_ACTIVE' };
  if (!m.ndaCurrent) return { ok: false, code: 'NDA_REQUIRED' };
  if (typeof c.csrfToken !== 'string' || !c.csrfToken) return { ok: false, code: 'CSRF_STALE' };
  csrf = c.csrfToken;
  return { ok: true };
}
const CODE_TEXT = {
  SIGN_IN_REQUIRED: 'SYNK ID로 로그인해 주세요.', NOT_MENTOR: '등록된 멘토 계정이 아닙니다. 운영자에게 문의해 주세요.', NDA_REQUIRED: '비밀유지 서약을 먼저 해 주세요.',
  NOT_ASSIGNED: '지금 배정된 의뢰가 아닙니다.', PURGED: '보관 기간(30일)이 지났거나 손님이 지운 의뢰라 열 수 없습니다.', CANCELLED: '취소된 의뢰입니다.', LATE: '제출 기한이 지났습니다.',
  STRENGTHS: '강점 세 칸을 모두 채워 주세요(칸마다 400자까지).', IMPROVEMENTS: '보완점 세 칸 모두 칸 이름과 고칠 방향을 채워 주세요.', JUDGE_VIEW: '예상 점수(0~100)와 이유를 적어 주세요.',
  SUMMARY: '한 줄 총평을 120자 안의 한 줄로 적어 주세요.', NOT_CONFIGURED: '아직 의뢰 자료를 열 수 없습니다. 운영자에게 알려 주세요.',
  SCORE: '예상 점수는 0부터 100까지의 정수로만 적어 주세요(예: 72).', NOT_ACTIVE: '서약을 마쳤습니다. 운영자가 멘토 활동을 켜면 의뢰를 받을 수 있습니다.',
  NOT_FOUND: '이 의뢰를 더 이상 찾을 수 없습니다.', FORBIDDEN: '이 의뢰를 볼 권한이 없습니다.',
  CONTROL: '눈에 보이지 않는 특수 문자가 섞여 있습니다. 붙여 넣은 칸을 지우고 다시 적어 주세요.',
  CSRF: '보안 확인을 갱신했습니다. 다시 「피드백 내기」를 눌러 주세요.',
  CSRF_STALE: '보안 확인이 만료됐습니다. 쓰던 내용은 그대로 두었으니 잠시 뒤 다시 내 주세요.',
  ACCOUNT_CHANGED: '다른 계정으로 로그인이 바뀌어 의뢰 자료와 쓰던 양식을 닫았습니다. 원래 멘토 계정으로 다시 열어 주세요.',
  SIGNED_OUT: '세션이 만료돼 의뢰 자료를 숨겼습니다. 새 탭에서 같은 계정으로 로그인한 뒤 다시 제출해 주세요.',
  SELF_ASSIGN_NOT_ALLOWED: '본인이 올린 진단 요청은 직접 수락하거나 답변할 수 없습니다.',
  SELF_ACCEPT_NOT_ALLOWED: '의뢰자 본인의 답변에는 크레딧을 전달할 수 없습니다.',
  SECRET_DETECTED: '비밀값으로 보이는 글자가 있어 보내지 않았습니다. 그 부분을 지운 뒤 다시 보내 주세요.',
  ALREADY_SETTLED: '이미 정산이 끝난 의뢰입니다.',
  ALREADY_PROCESSED: '이미 처리되었거나 파기된 요청입니다.',
  CONFLICT: '같은 요청 번호로 다른 내용이 들어왔습니다. 새로고침한 뒤 다시 시도해 주세요.',
  WALLET_FROZEN: '대상 회원의 크레딧 지갑이 제한된 상태입니다.',
  INVALID_WINNER: '탈퇴했거나 활동이 제한된 회원, 또는 무료 처리 답변에는 크레딧을 지급할 수 없습니다.',
  SYNK_LINK_REQUIRED: '관리자 계정에 SYNK ID를 먼저 연결해 주세요.',
  MENTOR_ONLY: '공식 멘토 계정에서만 수락할 수 있습니다.',
  DIAG_FIELDS: '핵심 원인 한 줄, 따라 할 해결 순서, 다시 막히지 않는 팁을 모두 채워 주세요.',
  DIAG_STEPS_MAX: '해결 순서는 최대 10단계까지 적어 주세요.',
  DIAG_STEP_LEN: '따라 할 해결 순서는 한 줄당 400자까지 적어 주세요.',
  VALUE: '입력 길이 또는 형식을 다시 확인해 주세요.',
  DIAG_CSRF: '보안 확인을 갱신했습니다. 방금 누르신 동작을 한 번 더 눌러 주세요.',
};
const DIAG_STATE_LABELS = { open: '접수됨', assigned: '담당자 확인 중', answered: '답변 도착', resolved: '해결 완료', closed: '종료 및 환불됨', deleted: '삭제됨', purged: '파기됨' };
const REVIEW_REASON_LABELS = {
  'auto_limit_review:PAIR_LIMIT': '같은 회원과 30일 자동 정산 한도 초과',
  'auto_limit_review:NEWBIE_RECEIVER_LIMIT': '신규 회원 30일 자동 정산 한도 초과',
  customer_deleted_with_review: '고객이 본문을 먼저 지우고 정산 검토 요청',
};
const reviewReasonText = raw => (raw && REVIEW_REASON_LABELS[raw]) || raw || '운영 검토 대기';
function diagBountyLabel(amount, status) {
  const n = Number(amount) || 0;
  if (!n || status === 'none') return '';
  if (status === 'escrowed') return `${n} 크레딧 예치됨`;
  if (status === 'awarded') return `해결 완료 (${n} 크레딧 지급)`;
  if (status === 'review_requested' || status === 'review_expired') return '크레딧 정산 검토 중';
  return '크레딧 의뢰 종료됨';
}
const textOf = code => CODE_TEXT[code] || '지금은 처리하지 못했습니다. 잠시 뒤 다시 해 주세요.';

/* 복사 · 오른쪽 단추 · 끌기 억제(입력칸은 쓸 수 있게 둔다) */
const editable = t => t instanceof HTMLElement && (t.closest('textarea,input,select') !== null);
for (const type of ['copy', 'cut', 'contextmenu', 'dragstart', 'selectstart']) document.addEventListener(type, e => { if (!editable(e.target)) e.preventDefault(); });
document.addEventListener('keydown', e => { if ((e.ctrlKey || e.metaKey) && ['p', 's'].includes(e.key.toLowerCase())) e.preventDefault(); });

function watermark(alias, at) {
  const label = `${alias} · ${new Date(at).toLocaleString('ko-KR')}`;
  // GF10: 큰 화면(4K)에서도 가운데가 비지 않게 창 넓이에 비례해 타일 수를 늘린다
  const w = Number(globalThis.innerWidth) || 0, h = Number(globalThis.innerHeight) || 0;
  const count = Math.max(120, Math.ceil((w * h) / 30000));
  mark.replaceChildren(...Array.from({ length: count }, () => el('span', {}, label)));
}

/* 점수는 입력 글 그대로 0~100 정수만 받는다(1e2 · 85.5 · 85abc · 빈칸 거절) */
const SCORE = /^(?:100|[1-9]?\d)$/;
const scoreOf = raw => (typeof raw === 'string' && SCORE.test(raw) ? Number(raw) : null);
/* 의뢰 권한이 끝났다는 응답: 자료를 화면에 더 남기지 않는다.
   상태 번호(403 · 404 · 409)가 아니라 코드로만 가른다(CE4). 403 CSRF처럼 다시 내면 되는 거절에 쓰던 양식이 날아가지 않게 한다 */
// GF2: 서약 · 권한이 끝난 응답(NDA_REQUIRED · FORBIDDEN)과 다른 계정으로 바뀜(ACCOUNT_CHANGED)은 자료와 양식을 바로 걷는다.
// GA28: 로그인 만료(SIGN_IN_REQUIRED)는 여기 넣지 않는다. 가림을 푼 자료만 걷고 쓰던 양식은 남긴다(form의 signedOut)
const REVOKED = ['CANCELLED', 'PURGED', 'NOT_ASSIGNED', 'NOT_FOUND', 'NOT_ACTIVE', 'NOT_MENTOR', 'NDA_REQUIRED', 'FORBIDDEN', 'ACCOUNT_CHANGED'];
const revoked = code => REVOKED.includes(code);
/* 서버(CONTROL)와 같은 제어 문자: 줄바꿈 · 탭은 여기서 보지 않고 칸마다 따로 본다 */
const CONTROL = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/;

/* 로그인 시작이 실패해도 버튼은 그대로 두고 카드 안 안내 칸만 바꾼다(바로 다시 누를 수 있게) */
async function login(slot) {
  try {
    const r = await api('/api/customer/synk-id/start', { method: 'POST', body: {} });
    if (typeof r?.authorizationUrl === 'string' && r.authorizationUrl.startsWith('https://')) { location.href = r.authorizationUrl; return; }
    slot.replaceChildren(say(textOf('')));
  } catch (e) { slot.replaceChildren(say(textOf(e.code))); }
}
function loginCard() {
  const slot = el('div', { class: 'mr-slot', 'aria-live': 'polite' });
  return show(el('h1', { class: 'mr-h' }, 'SYNK ID로 로그인해 주세요.'), el('p', { class: 'mr-sub' }, '로그인한 뒤 이 주소(/mentor-review)로 다시 와 주세요.'),
    el('section', { class: 'mr-card mr-login' }, el('div', { class: 'mr-row' }, el('button', { class: 'mr-pill', type: 'button', onclick: () => login(slot) }, 'SYNK ID로 로그인')), slot));
}
/* 신규 멘토: 서약은 마쳤지만 운영자가 아직 활동을 켜지 않았을 때 */
function waiting() {
  return show(el('h1', { class: 'mr-h' }, '활성화를 기다리고 있습니다'), el('p', { class: 'mr-sub' }, textOf('NOT_ACTIVE')));
}
function renderTabs() {
  if (!tabsNav) return;
  const showBiz = Boolean(cap?.bizplanMentor);
  const showDiag = Boolean(cap?.diagnostics);
  if (!showBiz && !showDiag) { tabsNav.hidden = true; tabsNav.replaceChildren(); return; }
  tabsNav.hidden = false;
  const kids = [];
  if (showBiz) kids.push(el('button', { type: 'button', role: 'tab', class: 'mr-tab', 'aria-selected': String(activeTab === 'bizplan'), onclick: () => { if (activeTab !== 'bizplan') { activeTab = 'bizplan'; renderTabs(); list(); } } }, '사업계획서 멘토'));
  if (showDiag) kids.push(el('button', { type: 'button', role: 'tab', class: 'mr-tab', 'aria-selected': String(activeTab === 'diagnostics'), onclick: () => { if (activeTab !== 'diagnostics') { activeTab = 'diagnostics'; renderTabs(); diagList(); } } }, '커뮤니티 진단 요청'));
  const tablist = el('div', { role: 'tablist', class: 'mr-tablist', 'aria-label': '멘토 작업 탭' }, ...kids);
  tablist.addEventListener('keydown', e => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    if (kids.length < 2) return;
    e.preventDefault();
    const nextIdx = activeTab === 'bizplan' ? 1 : 0;
    kids[nextIdx]?.click();
    kids[nextIdx]?.focus();
  });
  tabsNav.replaceChildren(tablist);
}
async function bootLegacy() {
  try {
    const c = await api('/api/customer/me'); csrf = c?.csrfToken || '';
    if (!c?.authenticated) return loginCard();
    signedUserId = typeof c.user?.id === 'string' && c.user.id ? c.user.id : null;
  }
  catch { return show(say('로그인 상태를 확인하지 못했습니다. 잠시 뒤 다시 열어 주세요.')); }
  try { me = await api('/api/mentor-portal/me'); } catch (e) { return show(say(textOf(e.code))); }
  who.textContent = `${me.alias} 멘토`;
  watermark(me.alias, Date.now());
  if (!me.ndaCurrent) return nda();
  if (me.active === false) return waiting();
  return list();
}
async function boot() {
  let cRes = null;
  try { cRes = await api('/api/mentor-portal/capabilities'); }
  catch (e) {
    if (e?.status === 404) return bootLegacy();
    if (e?.code === 'SIGN_IN_REQUIRED' || e?.status === 401) return loginCard();
    return show(say(textOf(e?.code)));
  }
  cap = cRes;
  adminCsrf = typeof cap.adminCsrfToken === 'string' ? cap.adminCsrfToken : '';
  if (cap.mentorRegistered || cap.bizplanMentor) {
    try {
      const c = await api('/api/customer/me');
      csrf = c?.csrfToken || '';
      signedUserId = typeof c?.user?.id === 'string' && c.user.id ? c.user.id : null;
    } catch { /* 관리자 전용 세션이면 고객 세션이 없을 수 있다 */ }
    try { me = await api('/api/mentor-portal/me'); } catch { me = null; }
  }
  who.textContent = cap.isAdmin && !cap.bizplanMentor ? `${cap.alias} (SYNK 팀)` : `${cap.alias} 멘토`;
  watermark(cap.alias, Date.now());
  if (!cap.isAdmin && cap.mentorRegistered) {
    if (!cap.ndaCurrent) return nda();
    if (cap.active === false) return waiting();
  }
  activeTab = cap.bizplanMentor ? 'bizplan' : 'diagnostics';
  renderTabs();
  return activeTab === 'bizplan' ? list() : diagList();
}
function nda() {
  const box = el('input', { type: 'checkbox', id: 'mr-nda' });
  show(el('h1', { class: 'mr-h' }, '비밀유지 서약'),
    el('section', { class: 'mr-card' }, ...[
      '열람한 의뢰서의 내용을 외부에 쓰거나 AI 학습에 넣지 않습니다.', '손님을 따로 찾거나 연락하지 않습니다.',
      '의뢰 자료를 저장 · 촬영 · 복사해 다른 사람에게 주지 않습니다.', '위반하면 정산이 보류되고 등록이 해지됩니다.'].map(t => el('p', { class: 'mr-detail' }, t))),
    el('label', { class: 'mr-label', for: 'mr-nda' }, box, ' 위 내용을 읽었고 지키겠습니다.'),
    el('div', { class: 'mr-row' }, el('button', { class: 'mr-pill', type: 'button', onclick: async () => {
      if (!box.checked) return main.append(say('서약 칸에 체크해 주세요.'));
      try { await api('/api/mentor-portal/nda', { method: 'POST', body: { version: me.ndaVersion, agree: true } }); me.ndaCurrent = true; await boot(); } catch (e) { main.append(say(textOf(e.code))); }
    } }, '서약하기')));
}
async function list() {
  const seq = ++openSeq;
  mode = 'list';
  let rows = [];
  try { rows = (await api('/api/mentor-portal/assignments')).assignments || []; } catch (e) { if (seq === openSeq) show(say(textOf(e.code))); return; }
  if (seq !== openSeq) return;
  show(el('h1', { class: 'mr-h' }, '맡은 의뢰'), el('p', { class: 'mr-sub' }, '수락하면 72시간 안에 피드백을 내 주세요.'),
    rows.length ? el('ul', { class: 'mr-list' }, ...rows.map(a => el('li', {}, el('span', {}, `${a.state === 'offered' ? '수락 대기' : '진행 중'} · ${a.dueAt ? '마감 ' + new Date(a.dueAt).toLocaleString('ko-KR') : ''}`),
      a.state === 'offered' ? el('button', { class: 'mr-ghost', type: 'button', onclick: () => accept(a.requestId) }, '수락하기')
        : el('button', { class: 'mr-pill', type: 'button', onclick: () => open(a.requestId) }, '열기')))) : el('p', { class: 'mr-detail' }, '지금 맡은 의뢰가 없습니다.'));
}
/* 수락 응답도 차례 번호로 지킨다(GE8): 그 사이 다른 의뢰를 열었으면 늦은 응답이 그 화면을 목록으로 덮지 않는다 */
async function accept(requestId) {
  const seq = openSeq;
  try { await api('/api/mentor-portal/accept', { method: 'POST', body: { requestId } }); }
  catch (e) { if (seq === openSeq) main.append(say(textOf(e.code))); return; }
  // GF5: 목록 화면이면(다른 수락이 그 사이 목록을 한 번 갱신해 차례 번호가 바뀌었어도) 최신 목록을 다시 받는다
  if (seq === openSeq || mode === 'list') list();
}
async function open(requestId) {
  const seq = ++openSeq;
  mode = 'detail';
  let p;
  try { p = await api('/api/mentor-portal/packet', { method: 'POST', body: { requestId } }); } catch (e) { if (seq === openSeq) main.append(say(textOf(e.code))); return; }
  if (seq !== openSeq) return;
  watermark(p.watermark?.alias || me.alias, Date.parse(p.watermark?.viewedAt) || Date.now());
  const packet = el('section', { class: 'mr-card mr-packet', 'aria-label': '의뢰 자료' },
    el('p', { class: 'mr-label' }, '의뢰 제목'), el('p', {}, p.title),
    el('p', { class: 'mr-label' }, '손님 질문'), ...p.question.split('\n').map(l => el('p', {}, l)),
    p.unmasked_fields.length ? [el('p', { class: 'mr-label' }, '손님이 가림을 푼 칸'), el('div', { class: 'mr-grid' }, ...p.unmasked_fields.flatMap(f => [el('span', {}, f.field), el('span', {}, f.value)]))] : null,
    el('p', { class: 'mr-label' }, '익명화 요약'), el('div', { class: 'mr-serif' }, ...p.packet.split('\n').map(l => el('p', {}, l || ' '))));
  // GF4: 이 화면의 차례 번호를 양식에 고정한다. 「목록으로」를 누르면 제출 단추를 바로 잠근다
  // GA7: 상단 제목(비공개 사업명)도 양식에 넘겨 로그인 만료 때 함께 가린다
  const titleEl = el('h1', { class: 'mr-h' }, p.title);
  const f = form(requestId, seq, packet, titleEl);
  const back = () => { f.send.disabled = true; return list(); };
  show(el('div', { class: 'mr-row' }, el('button', { class: 'mr-ghost', type: 'button', onclick: back }, '목록으로')), titleEl, packet, f.box);
}
function form(requestId, viewSeq, packet, titleEl) {
  const ta = (id, label, max) => [el('label', { class: 'mr-label', for: id }, label), el('textarea', { id, class: 'mr-input', maxlength: max, rows: 3 })];
  const inp = (id, label, max, type = 'text', inputmode = null) => [el('label', { class: 'mr-label', for: id }, label), el('input', { id, class: 'mr-input', type, maxlength: max, inputmode })];
  const send = el('button', { class: 'mr-pill', type: 'submit' }, '피드백 내기');
  const box = el('form', { class: 'mr-card', 'aria-label': '피드백 양식' },
    el('p', { class: 'mr-label' }, '강점 세 가지'), ...[0, 1, 2].flatMap(i => ta('mr-s' + i, `강점 ${i + 1}`, 400)),
    el('p', { class: 'mr-label' }, '보완점 세 가지 (어느 칸을 어떻게)'), ...[0, 1, 2].flatMap(i => [...inp('mr-is' + i, `보완점 ${i + 1} · 칸 이름`, 60), ...ta('mr-id' + i, `보완점 ${i + 1} · 고칠 방향`, 600)]),
    ...inp('mr-score', '심사위원이라면: 예상 점수 (0~100 정수)', 3, 'text', 'numeric'), ...ta('mr-reason', '그 점수의 이유', 600),
    ...inp('mr-sum', '한 줄 총평', 120),
    el('div', { class: 'mr-row' }, send));
  let busy = false;
  // GA28: 로그인이 만료된 뒤에는 다음 제출 전에 refreshCsrf()로 같은 계정 · 같은 활성 멘토인지 먼저 확인한다
  let recheck = false;
  const toList = () => el('div', { class: 'mr-row' }, el('button', { class: 'mr-ghost', type: 'button', onclick: list }, '목록으로'));
  // 손님이 지웠거나 배정 · 권한이 끝났거나 계정이 바뀌었다: 자료와 작성칸을 즉시 통째로 걷고 안내와 「목록으로」만 남긴다
  const closeAll = code => { openSeq += 1; mode = 'done'; show(say(textOf(code)), toList()); };
  // GA28: 로그인 만료는 가림을 푼 의뢰 자료만 걷고, 쓰던 양식은 남겨 새 탭에서 다시 로그인한 뒤 낼 수 있게 한다
  const signedOut = () => {
    if (titleEl) titleEl.textContent = '세션 만료';
    packet?.replaceChildren(say(textOf('SIGNED_OUT')),
      el('div', { class: 'mr-row' }, el('a', { class: 'mr-pill', href: '/mentor-review', target: '_blank', rel: 'noopener' }, '새 탭에서 로그인하기')));
    recheck = true; busy = false; send.disabled = false;
  };
  const stop = code => {
    if (code === 'SIGN_IN_REQUIRED') return signedOut();
    if (revoked(code)) return closeAll(code);
    busy = false; send.disabled = false;
    box.append(say(textOf(code)));
  };
  box.addEventListener('submit', async e => {
    e.preventDefault();
    // CE7: 내는 중에는 단추를 잠그고 두 번째 제출을 받지 않는다
    if (busy) return;
    // GF4: 이 양식을 연 화면이 더 이상 지금 화면이 아니면 내지 않는다
    if (viewSeq !== openSeq) return;
    const v = id => document.getElementById(id).value;
    const raw = ['mr-s0', 'mr-s1', 'mr-s2', 'mr-is0', 'mr-is1', 'mr-is2', 'mr-id0', 'mr-id1', 'mr-id2', 'mr-score', 'mr-reason', 'mr-sum'].map(v);
    if (raw.some(x => CONTROL.test(x))) return box.append(say(textOf('CONTROL')));
    const score = scoreOf(v('mr-score'));
    if (score === null) return box.append(say(textOf('SCORE')));
    const feedback = { strengths: [0, 1, 2].map(i => v('mr-s' + i).trim()), improvements: [0, 1, 2].map(i => ({ section: v('mr-is' + i).trim(), direction: v('mr-id' + i).trim() })),
      judgeView: { score, reason: v('mr-reason').trim() }, summary: v('mr-sum').trim() };
    const problem = check(feedback);
    if (problem) return box.append(say(textOf(problem)));
    // GE8 · GF4: 이 양식을 연 화면의 차례 번호(viewSeq). 응답이 오기 전에 목록으로 가거나 다른 의뢰를 열었으면 늦은 응답으로 그 화면을 바꾸지 않는다
    const seq = viewSeq;
    busy = true; send.disabled = true;
    if (recheck) {
      const r = await refreshCsrf();
      if (seq !== openSeq) return;
      if (!r.ok) return stop(r.code);
      recheck = false;
    }
    try {
      await api('/api/mentor-portal/submit', { method: 'POST', body: { requestId, feedback } });
      if (seq !== openSeq) return;
      openSeq += 1; mode = 'done';
      show(el('h1', { class: 'mr-h' }, '피드백을 냈습니다.'), el('p', { class: 'mr-sub' }, '손님 앱에 바로 전해집니다. 고맙습니다.'), el('div', { class: 'mr-row' }, el('button', { class: 'mr-ghost', type: 'button', onclick: list }, '목록으로')));
    } catch (err) {
      if (seq !== openSeq) return;
      if (err.code === 'CSRF') {
        // GF3 · CF1 · GA7: 같은 계정 · 같은 활성 멘토일 때만 새 토큰을 받아 두고 다시 누르면 바로 통하게 한다.
        // 로그아웃이면 자료만 걷고, 다른 계정 · 권한 종료면 자료와 양식을 모두 걷는다
        const r = await refreshCsrf();
        if (seq !== openSeq) return;
        if (!r.ok) return stop(r.code);
        busy = false; send.disabled = false;
        return box.append(say(textOf('CSRF')));
      }
      stop(err.code);
    }
  });
  return { box, send };
}
/* 서버(checkMentorFeedback)와 같은 규칙 */
function check(f) {
  const ok = (s, max) => typeof s === 'string' && s.length > 0 && s.length <= max;
  if (!f.strengths.every(s => ok(s, 400))) return 'STRENGTHS';
  if (!f.improvements.every(i => ok(i.section, 60) && ok(i.direction, 600))) return 'IMPROVEMENTS';
  if (!Number.isInteger(f.judgeView.score) || f.judgeView.score < 0 || f.judgeView.score > 100 || !ok(f.judgeView.reason, 600)) return 'JUDGE_VIEW';
  if (!f.improvements.every(i => !/\r|\n/.test(i.section))) return 'IMPROVEMENTS';
  if (!ok(f.summary, 120) || /\r|\n/.test(f.summary)) return 'SUMMARY';
  return null;
}

// ───────────── 커뮤니티 진단 요청 탭(3단계) ─────────────
async function diagList() {
  const seq = ++openSeq;
  mode = 'diag-list';
  let data, unsettled = [];
  try {
    data = await diagApi('/api/mentor-portal/diagnostics');
    if (cap?.isAdmin) {
      try { unsettled = (await diagApi('/api/admin/solio-mentor/diagnostics/unsettled-bounties')).items || []; } catch { unsettled = []; }
    }
  } catch (e) { if (seq === openSeq) show(say(textOf(e.code))); return; }
  if (seq !== openSeq) return;
  const items = Array.isArray(data.items) ? data.items : [];
  const mentors = Array.isArray(data.mentors) ? data.mentors : [];
  const role = data.actorRole || (cap?.isAdmin ? 'admin' : 'mentor');
  const nodes = [
    el('h1', { class: 'mr-h' }, '커뮤니티 진단 요청'),
    el('p', { class: 'mr-sub' }, '솔리오가 1차로 정리한 진단서입니다. 핵심 원인과 따라 할 해결 순서를 적어 보내 주세요.'),
  ];
  if (items.length) {
    nodes.push(el('ul', { class: 'mr-list' }, ...items.map(item => {
      const stateText = DIAG_STATE_LABELS[item.state] || item.state;
      const bountyText = diagBountyLabel(item.bountyAmount, item.bountyStatus);
      const when = item.createdAt ? new Date(item.createdAt).toLocaleString('ko-KR') : '';
      const badges = [el('span', { class: 'mr-badge' }, stateText)];
      if (bountyText) badges.push(el('span', { class: 'mr-badge mr-badge-strong' }, bountyText));
      if (item.assignedMentorAlias) badges.push(el('span', { class: 'mr-badge' }, `담당 ${item.assignedMentorAlias}`));
      const acts = [];
      if (role === 'mentor' && item.state === 'open') {
        acts.push(el('button', { class: 'mr-ghost', type: 'button', onclick: () => diagClaim(item.id) }, '수락하기'));
      } else {
        acts.push(el('button', { class: 'mr-pill', type: 'button', onclick: () => diagOpen(item.id) }, '열기'));
      }
      if (role === 'admin' && mentors.length && !['resolved', 'closed', 'deleted', 'purged'].includes(item.state)) {
        const sel = el('select', { class: 'mr-select', 'aria-label': '배정할 멘토 선택' },
          el('option', { value: '' }, '멘토 선택'),
          ...mentors.map(m => el('option', { value: m.mentorId }, m.alias)));
        acts.push(sel, el('button', { class: 'mr-ghost', type: 'button', onclick: async () => {
          if (!sel.value) return main.append(say('배정할 멘토를 먼저 골라 주세요.'));
          const reqSeq = openSeq;
          try {
            await diagApi('/api/admin/solio-mentor/diagnostics/assign', { method: 'POST', body: { diagnosticId: item.id, mentorId: sel.value } });
            if (reqSeq !== openSeq || activeTab !== 'diagnostics') return;
            diagList();
          } catch (e) {
            if (reqSeq !== openSeq || activeTab !== 'diagnostics') return;
            if (e.code === 'CSRF') { const r = await refreshDiagCsrf(); if (reqSeq !== openSeq || activeTab !== 'diagnostics') return; main.append(say(textOf(r.ok ? 'DIAG_CSRF' : r.code))); return; }
            main.append(say(textOf(e.code)));
          }
        } }, '멘토 배정'));
      }
      return el('li', {},
        el('div', { class: 'mr-item-main' },
          el('span', { class: 'mr-item-title' }, `[${item.feature || '기타'}] ${item.symptomExcerpt || item.symptomSummary || ''}`),
          el('div', { class: 'mr-badges' }, ...badges),
          when ? el('span', { class: 'mr-item-meta' }, when) : null),
        el('div', { class: 'mr-item-acts' }, ...acts));
    })));
  } else {
    nodes.push(el('p', { class: 'mr-detail' }, '지금 처리할 커뮤니티 진단 요청이 없습니다.'));
  }
  if (cap?.isAdmin && unsettled.length) {
    nodes.push(el('section', { class: 'mr-divider', 'aria-label': '미정산 크레딧 검토' },
      el('h2', { class: 'mr-h' }, '미정산 크레딧 검토'),
      el('ul', { class: 'mr-list' }, ...unsettled.map(item => {
        const refs = Array.isArray(item.answerRefs) ? item.answerRefs.filter(r => r && r.id && r.authorUserId && r.waiveBounty !== true) : [];
        const preferred = (item.winnerReplyId && refs.find(r => r.id === item.winnerReplyId)) || refs[0] || null;
        const canOpen = !['deleted', 'purged'].includes(item.state);
        const labelText = item.symptomExcerpt || item.symptomSummary || (canOpen ? `[${item.feature || '기타'}]` : '본문 파기됨');
        const rowActs = [];
        if (canOpen) rowActs.push(el('button', { class: 'mr-ghost', type: 'button', onclick: () => diagOpen(item.id) }, '열기'));
        if (preferred) rowActs.push(el('button', { class: 'mr-pill', type: 'button', onclick: () => diagConfirmAction({ title: '답변자에게 크레딧 지급', defaultReason: '답변 해결 확인 정산', confirmLabel: '지급 확정', onConfirm: reason => diagAdminSettle(item.id, 'award', preferred.id, reason) }) }, '답변자에게 지급'));
        rowActs.push(
          el('button', { class: 'mr-ghost', type: 'button', onclick: () => diagConfirmAction({ title: '전액 환불 확인', defaultReason: '운영 확인 환불', confirmLabel: '환불 확정', onConfirm: reason => diagAdminSettle(item.id, 'refund', null, reason) }) }, '전액 환불'),
          el('button', { class: 'mr-ghost', type: 'button', onclick: () => diagConfirmAction({ title: '크레딧 회수 확인', defaultReason: '운영 확인 회수', confirmLabel: '회수 확정', onConfirm: reason => diagAdminSettle(item.id, 'forfeit', null, reason) }) }, '크레딧 회수'),
        );
        return el('li', {},
          el('div', { class: 'mr-item-main' },
            el('span', { class: 'mr-item-title' }, `[${item.feature || '기타'}] ${DIAG_STATE_LABELS[item.state] || item.state} (${item.bountyAmount} 크레딧)`),
            el('span', { class: 'mr-item-meta' }, `${labelText} / ${reviewReasonText(item.reviewReason)}`)),
          el('div', { class: 'mr-item-acts' }, ...rowActs));
      }))));
  }
  show(...nodes);
}

function diagConfirmAction({ title, defaultReason, confirmLabel, onConfirm }) {
  const host = main.querySelector('.mr-confirm-slot') || (() => {
    const box = el('div', { class: 'mr-confirm-slot', 'aria-live': 'polite' });
    main.prepend(box);
    return box;
  })();
  const reasonIn = el('input', { class: 'mr-input', type: 'text', maxlength: 200, value: defaultReason, 'aria-label': '처리 사유' });
  const errSlot = el('div', { class: 'mr-slot', 'aria-live': 'polite' });
  const okBtn = el('button', { class: 'mr-pill', type: 'submit' }, confirmLabel);
  const cancelBtn = el('button', { class: 'mr-ghost', type: 'button', onclick: () => host.replaceChildren() }, '취소');
  const form = el('form', { class: 'mr-card', 'aria-label': title },
    el('h3', { class: 'mr-item-title' }, title),
    el('p', { class: 'mr-detail' }, '한 번 확정한 크레딧 정산과 종료는 되돌릴 수 없습니다. 처리 사유를 확인한 뒤 진행해 주세요.'),
    el('label', { class: 'mr-label' }, '처리 사유', reasonIn),
    errSlot,
    el('div', { class: 'mr-row' }, okBtn, cancelBtn));
  form.addEventListener('submit', async e => {
    e.preventDefault();
    const reason = reasonIn.value.trim();
    if (!reason || CONTROL.test(reason)) return errSlot.replaceChildren(say('처리 사유를 바르게 적어 주세요.'));
    okBtn.disabled = true;
    const ok = await onConfirm(reason);
    if (ok) host.replaceChildren();
    else okBtn.disabled = false;
  });
  host.replaceChildren(form);
  reasonIn.focus();
}

async function diagAdminSettle(diagnosticId, outcome, replyId = null, reason = '') {
  const seq = openSeq;
  try {
    await diagApi('/api/admin/solio-mentor/diagnostics/resolve-bounty', {
      method: 'POST',
      body: { diagnosticId, outcome, ...(replyId ? { replyId } : {}), reason: reason || (outcome === 'award' ? '답변 해결 확인 정산' : outcome === 'refund' ? '운영 확인 환불' : '운영 확인 회수') },
    });
    if (seq !== openSeq || activeTab !== 'diagnostics') return true;
    diagList();
    return true;
  } catch (e) {
    if (seq !== openSeq || activeTab !== 'diagnostics') return false;
    if (e.code === 'CSRF') { const r = await refreshDiagCsrf(); if (seq !== openSeq || activeTab !== 'diagnostics') return false; main.append(say(textOf(r.ok ? 'DIAG_CSRF' : r.code))); return false; }
    main.append(say(textOf(e.code)));
    return false;
  }
}

async function diagClaim(diagnosticId) {
  const seq = openSeq;
  try { await diagApi('/api/mentor-portal/diagnostics/claim', { method: 'POST', body: { diagnosticId } }); }
  catch (e) {
    if (seq !== openSeq) return;
    if (e.code === 'CSRF') { const r = await refreshDiagCsrf(); main.append(say(textOf(r.ok ? 'DIAG_CSRF' : r.code))); return; }
    main.append(say(textOf(e.code))); return;
  }
  if (seq === openSeq) diagOpen(diagnosticId);
}

const DIAG_TOOL_LABELS = { cli_claude: 'Claude 구독 도구', cli_codex: 'Codex 구독 도구', byok: '직접 연결 키', none: '연결된 AI 도구 없음' };
function diagCardNode(d) {
  const env = d.environment && typeof d.environment === 'object' ? d.environment : {};
  const toolLabel = env.aiTool ? (DIAG_TOOL_LABELS[env.aiTool] || env.aiTool) : '';
  const envParts = [env.appVersion ? `앱 ${env.appVersion}` : '', env.platform ? `${env.platform}/${env.arch || ''}` : '', toolLabel].filter(Boolean);
  if (Array.isArray(env.recentErrorCodes) && env.recentErrorCodes.length) envParts.push(`오류 코드: ${env.recentErrorCodes.join(', ')}`);
  const row = (label, content) => el('div', { class: 'mr-dl-row' }, el('span', { class: 'mr-dl-k' }, label), content);
  const listOrNone = arr => (Array.isArray(arr) && arr.length ? el('ul', { class: 'mr-steps-ul' }, ...arr.map(x => el('li', {}, x))) : el('span', { class: 'mr-dl-v' }, '없음'));
  return el('section', { class: 'mr-card mr-packet', 'aria-label': '솔리오 1차 진단서' },
    el('div', { class: 'mr-dl' },
      row('관련 기능', el('span', { class: 'mr-dl-v' }, d.feature || '기타')),
      row('증상 요약', el('span', { class: 'mr-dl-v' }, d.symptom || '')),
      row('확인된 환경', el('span', { class: 'mr-dl-v' }, envParts.join(' / ') || '없음')),
      row('시도해 본 조치', listOrNone(d.triedSteps)),
      row('의심되는 원인', listOrNone(d.suspectedCauses)),
      row('사람에게 확인할 질문', el('span', { class: 'mr-dl-v' }, d.humanAsk || '없음'))));
}

async function diagOpen(diagnosticId) {
  const seq = ++openSeq;
  mode = 'diag-detail';
  let data;
  try { data = await diagApi('/api/mentor-portal/diagnostics/detail', { method: 'POST', body: { diagnosticId } }); }
  catch (e) { if (seq === openSeq) show(el('div', { class: 'mr-row' }, el('button', { class: 'mr-ghost', type: 'button', onclick: diagList }, '목록으로')), say(textOf(e.code))); return; }
  if (seq !== openSeq) return;
  const d = data.diagnostic || {};
  const replies = Array.isArray(data.replies) ? data.replies : [];
  watermark(data.watermark?.alias || cap?.alias || me?.alias || 'SYNK', Date.parse(data.watermark?.viewedAt) || Date.now());
  const stateLabel = DIAG_STATE_LABELS[d.state] || d.state || '';
  const bountyText = diagBountyLabel(d.bountyAmount, d.bountyStatus);
  const badges = [el('span', { class: 'mr-badge' }, stateLabel)];
  if (bountyText) badges.push(el('span', { class: 'mr-badge mr-badge-strong' }, bountyText));
  const nodes = [
    el('div', { class: 'mr-row' }, el('button', { class: 'mr-ghost', type: 'button', onclick: diagList }, '목록으로')),
    el('h1', { class: 'mr-h' }, d.feature || '커뮤니티 진단 요청'),
    el('div', { class: 'mr-badges' }, ...badges),
    el('p', { class: 'mr-sub' }, '솔리오가 1차로 정리한 진단서입니다. 핵심 원인과 따라 할 해결 순서를 적어 보내 주세요.'),
    diagCardNode(d),
  ];
  if (replies.length) {
    nodes.push(el('section', { class: 'mr-card', 'aria-label': '주고받은 답변' },
      ...replies.map(r => el('div', { class: 'mr-reply-item' },
        el('div', { class: 'mr-badges' },
          el('span', { class: 'mr-badge' }, r.authorAlias || (r.authorRole === 'requester' ? '요청 회원' : '담당자')),
          r.allowPublicShare ? el('span', { class: 'mr-badge' }, '공개 공유 동의') : null,
          r.waiveBounty ? el('span', { class: 'mr-badge' }, '무료 도움') : null),
        el('p', { class: 'mr-detail' }, r.summary || ''),
        Array.isArray(r.steps) && r.steps.length ? el('ol', { class: 'mr-steps-ul' }, ...r.steps.map(s => el('li', {}, s))) : null,
        r.prevention ? el('p', { class: 'mr-detail' }, `다시 막히지 않는 팁: ${r.prevention}`) : null,
        r.suggestedRule ? el('pre', { class: 'mr-code' }, r.suggestedRule) : null,
        cap?.isAdmin && r.authorRole !== 'requester' && ['escrowed', 'review_requested', 'review_expired'].includes(d.bountyStatus) && Number(d.bountyAmount) > 0
          ? el('div', { class: 'mr-row' }, el('button', { class: 'mr-ghost', type: 'button', onclick: () => diagConfirmAction({ title: '이 답변으로 크레딧 지급', defaultReason: '답변 해결 확인 정산', confirmLabel: '지급 확정', onConfirm: reason => diagAdminSettle(d.id, 'award', r.id, reason) }) }, '이 답변으로 크레딧 지급')) : null))));
  }
  const canReply = !['resolved', 'closed', 'deleted', 'purged'].includes(d.state);
  if (canReply) {
    const sumIn = el('input', { id: 'mr-diag-sum', class: 'mr-input', type: 'text', maxlength: 400 });
    const stepsIn = el('textarea', { id: 'mr-diag-steps', class: 'mr-input', rows: 4, maxlength: 4000, placeholder: '한 줄에 한 단계씩 적어 주세요.' });
    const prevIn = el('textarea', { id: 'mr-diag-prev', class: 'mr-input', rows: 3, maxlength: 600 });
    const ruleIn = el('textarea', { id: 'mr-diag-rule', class: 'mr-input', rows: 3, maxlength: 2000 });
    const shareChk = el('input', { id: 'mr-diag-share', type: 'checkbox' });
    shareChk.checked = false;
    const waiveChk = el('input', { id: 'mr-diag-waive', type: 'checkbox' });
    waiveChk.checked = false;
    const submitBtn = el('button', { class: 'mr-pill', type: 'submit' }, '해결 답변 보내기');
    const errSlot = el('div', { class: 'mr-slot', 'aria-live': 'polite' });
    const showErr = msg => errSlot.replaceChildren(say(msg));
    const replyForm = el('form', { class: 'mr-card', 'aria-label': '진단 해결 답변 양식' },
      el('label', { class: 'mr-label', for: 'mr-diag-sum' }, '핵심 원인 한 줄'), sumIn,
      el('label', { class: 'mr-label', for: 'mr-diag-steps' }, '따라 할 해결 순서 (최대 10단계)'), stepsIn,
      el('label', { class: 'mr-label', for: 'mr-diag-prev' }, '다시 막히지 않는 팁'), prevIn,
      el('label', { class: 'mr-label', for: 'mr-diag-rule' }, '부서 규칙 보완안 (선택)'), ruleIn,
      el('label', { class: 'mr-check-row', for: 'mr-diag-share' }, shareChk, el('span', {}, '고객이 원하면 이 답변을 커뮤니티에 함께 공유하는 데 동의합니다.')),
      Number(d.bountyAmount) > 0 ? el('label', { class: 'mr-check-row', for: 'mr-diag-waive' }, waiveChk, el('span', {}, '크레딧을 받지 않고 무료로 도와드리기')) : null,
      errSlot,
      el('div', { class: 'mr-row' }, submitBtn));
    let busy = false;
    replyForm.addEventListener('submit', async e => {
      e.preventDefault();
      if (busy || seq !== openSeq) return;
      errSlot.replaceChildren();
      const summary = sumIn.value.trim();
      const steps = stepsIn.value.split(/\r?\n/).map(s => s.trim()).filter(Boolean);
      const prevention = prevIn.value.trim();
      const suggestedRule = ruleIn.value.trim();
      if ([summary, prevention, suggestedRule, ...steps].some(x => CONTROL.test(x))) return showErr(textOf('CONTROL'));
      if (!summary || !steps.length || !prevention) return showErr(textOf('DIAG_FIELDS'));
      if (steps.length > 10) return showErr(textOf('DIAG_STEPS_MAX'));
      if (steps.some(s => [...s].length > 400)) return showErr(textOf('DIAG_STEP_LEN'));
      busy = true; submitBtn.disabled = true;
      try {
        await diagApi('/api/mentor-portal/diagnostics/reply', {
          method: 'POST',
          body: {
            diagnosticId: d.id, summary, steps, prevention,
            ...(suggestedRule ? { suggestedRule } : {}),
            allowPublicShare: shareChk.checked === true,
            waiveBounty: waiveChk.checked === true,
          },
        });
        if (seq !== openSeq) return;
        diagOpen(d.id);
      } catch (err) {
        if (seq !== openSeq) return;
        if (err.code === 'CSRF') {
          const r = await refreshDiagCsrf();
          if (seq !== openSeq) return;
          busy = false; submitBtn.disabled = false;
          return showErr(textOf(r.ok ? 'DIAG_CSRF' : r.code));
        }
        busy = false; submitBtn.disabled = false;
        showErr(textOf(err.code));
      }
    });
    nodes.push(replyForm);
  }
  // 72시간 무응답 검토 요청(멘토) 또는 종료 환불(관리자)
  const extraActs = [];
  const answeredAgeMs = d.answeredAt ? Date.now() - Date.parse(d.answeredAt) : 0;
  if (!cap?.isAdmin && d.state === 'answered' && d.bountyStatus === 'escrowed' && answeredAgeMs >= 72 * 3600_000) {
    extraActs.push(el('button', { class: 'mr-ghost', type: 'button', onclick: async () => {
      const reqSeq = openSeq;
      try {
        await diagApi('/api/mentor-portal/diagnostics/request-review', { method: 'POST', body: { diagnosticId: d.id, reason: '답변 후 72시간 이상 응답 없음' } });
        if (reqSeq !== openSeq || activeTab !== 'diagnostics') return;
        diagOpen(d.id);
      } catch (err) {
        if (reqSeq !== openSeq || activeTab !== 'diagnostics') return;
        if (err.code === 'CSRF') { const r = await refreshDiagCsrf(); if (reqSeq !== openSeq || activeTab !== 'diagnostics') return; main.append(say(textOf(r.ok ? 'DIAG_CSRF' : r.code))); return; }
        main.append(say(textOf(err.code)));
      }
    } }, '운영팀에 지급 검토 요청하기'));
  }
  if (cap?.isAdmin && !['closed', 'resolved', 'deleted', 'purged'].includes(d.state)) {
    extraActs.push(el('button', { class: 'mr-ghost', type: 'button', onclick: () => diagConfirmAction({
      title: '종료 및 환불 확인', defaultReason: '운영팀 종료 및 환불', confirmLabel: '종료 및 환불 확정',
      onConfirm: async reason => {
        const reqSeq = openSeq;
        try {
          await diagApi('/api/admin/solio-mentor/diagnostics/close', { method: 'POST', body: { diagnosticId: d.id, reason } });
          if (reqSeq !== openSeq || activeTab !== 'diagnostics') return true;
          diagList();
          return true;
        } catch (err) {
          if (reqSeq !== openSeq || activeTab !== 'diagnostics') return false;
          if (err.code === 'CSRF') { const r = await refreshDiagCsrf(); if (reqSeq !== openSeq || activeTab !== 'diagnostics') return false; main.append(say(textOf(r.ok ? 'DIAG_CSRF' : r.code))); return false; }
          main.append(say(textOf(err.code)));
          return false;
        }
      },
    }) }, '종료 및 환불하기'));
  }
  if (extraActs.length) nodes.push(el('div', { class: 'mr-row' }, ...extraActs));
  show(...nodes);
}

void boot();
