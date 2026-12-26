'use strict';
// 오리진 직통 지시창과 진행 현황판(2026-12-07, 설계_워크스페이스_5대생산성 3절).
// 어디서든 「오리진에 바로 지시하기」 창으로 대표 지시를 오리진 요청함에 올리고, ?tab=origin-board에서 지시와 오리진 판의
// 기획, 설계, 구현, 검수, 반영 상태를 보며 「유호님께」 장을 바로 승인, 보류, 수정 의견으로 돌려보낸다.
// 관리자이고 체험 화면이 아닐 때만 보이고 부른다. 자료는 GET /api/origin-board 한 벌(1분 캐시)이다.
// 실제 반영은 PC 동기화(tools/오리진워크스페이스동기.js)가 받아 간 뒤에 한다. 받아 가기 전까지만 취소와 되돌리기를 둔다(CA3).
// CSP(style-src 'self') 때문에 인라인 style과 onclick을 쓰지 않는다. 화면 문구에는 가운뎃점과 줄표를 쓰지 않는다.

const OB_REFRESH_MS = 60000;
const OB_DEPTS = ['전체', 'LAB', 'SHIFT', 'PULSE', 'PATH', 'ARTIST', 'CONTENTS', 'ACADEMY', 'LIFE', 'MARKETING'];
const OB_PRIORITIES = ['보통', '높음', '긴급'];
const OB_TITLE_MAX = 140;
const OB_BODY_MAX = 2000;
const OB_NOTE_MAX = 600;
const OB_TITLE_PLACEHOLDER = '예: ACADEMY 강의 페이지에 1분 견적 계산기 추가 검토해 줘';
const OB_LANES = [
  ['mine', '내 지시'],
  ['review', '확인 대기'],
  ['design', '기획과 설계'],
  ['build', '구현과 검수'],
  ['done', '반영 완료'],
];
const OB_LANE_STATUSES = {
  review: ['유호님께'],
  design: ['설계중', '기획됨', '보류'],
  build: ['만드는중', '검수중'],
  done: ['반영됨', '닫음'],
};
const OB_DIRECTIVE_STATUS = {
  queued: ['PC 동기화 대기', 'is-wait'],
  synced: ['오리진 접수됨', 'is-info'],
  planned: ['기획됨', 'is-info'],
  building: ['만드는 중', 'is-accent'],
  reviewing: ['검수 중', 'is-accent'],
  done: ['반영 완료', 'is-ok'],
  cancelled: ['취소됨', 'is-muted'],
};
const OB_CARD_STATUS = {
  설계중: ['설계 중', 'is-info'],
  유호님께: ['유호님께', 'is-wait'],
  기획됨: ['기획됨', 'is-info'],
  만드는중: ['만드는 중', 'is-accent'],
  검수중: ['검수 중', 'is-accent'],
  반영됨: ['반영됨', 'is-ok'],
  닫음: ['닫음', 'is-muted'],
  보류: ['보류', 'is-muted'],
  버림: ['버림', 'is-muted'],
};
const OB_DECISION_LABELS = { approve: '설계 승인, 구현 진행', hold: '보류', revise: '수정 의견 남기기' };
const OB_APPLIED = {
  applied: ['반영됨', 'is-ok'],
  stale_fingerprint: ['설계가 바뀌어 반영하지 않음', 'is-warn'],
  failed: ['반영 실패', 'is-danger'],
};

const obState = {
  identity: '',
  data: null,
  loading: false,
  refreshing: false,
  inflight: null,
  error: '',
  request: 0,
  loadedAt: 0,
  triedAt: 0,
  lane: '',
  busy: '',
  submitting: false,
  submittingForm: '',
  reviseOpen: '',
  reviseText: '',
  focus: '',
  queuedForce: false,
  expanded: new Set(),
  bar: { dept: '전체', priority: '보통', title: '' },
};

/* ── 작은 도우미 ── */
const obList = value => (Array.isArray(value) ? value : []);
const obObj = value => (value && typeof value === 'object' && !Array.isArray(value) ? value : {});
function obText(value) {
  return String(value ?? '').replace(/\s*[\u00b7\u2014]\s*/g, ', ').replace(/^,\s*|,\s*$/g, '').trim();
}
function obEsc(value) {
  return escape(obText(value));
}
function obPick(row, ...keys) {
  for (const key of keys) {
    const value = row?.[key];
    if (value !== undefined && value !== null && value !== '') return value;
  }
  return '';
}
function obCount(value) {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? Math.floor(n).toLocaleString('ko-KR') : '0';
}
function obTime(value) {
  const at = Date.parse(String(value || ''));
  if (!Number.isFinite(at)) return '';
  try {
    return new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(at));
  } catch {
    return '';
  }
}
function obCssEscape(value) {
  return typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(value) : String(value).replace(/["\\]/g, '');
}

/* ── 권한과 계정 ── */
function obIdentity() {
  return typeof state !== 'undefined' && state.user ? state.user?.id + ':' + state.user?.role : '';
}
function obAllowed() {
  return typeof state !== 'undefined' && Boolean(state.user) && typeof isAdmin === 'function' && isAdmin() && !(typeof isDemoMode === 'function' && isDemoMode());
}
function originBoardReset() {
  Object.assign(obState, {
    identity: obIdentity(),
    data: null,
    loading: false,
    refreshing: false,
    inflight: null,
    error: '',
    request: obState.request + 1,
    loadedAt: 0,
    triedAt: 0,
    lane: '',
    busy: '',
    submitting: false,
    submittingForm: '',
    reviseOpen: '',
    reviseText: '',
    focus: '',
    queuedForce: false,
    expanded: new Set(),
    bar: { dept: '전체', priority: '보통', title: '' },
  });
}
function obSyncIdentity() {
  const id = obIdentity();
  if (obState.identity !== id) originBoardReset();
}

/* ── 자료 ── */
function obCards() {
  const snapshot = obObj(obState.data?.snapshot);
  const rows = obList(snapshot.cards).length ? snapshot.cards : obList(obState.data?.cards);
  return obList(rows).map(obObj).map(card => ({
    id: String(obPick(card, 'id', 'cardId', '아이디')),
    title: obPick(card, 'title', '제목'),
    status: String(obPick(card, 'status', '상태')),
    dept: obPick(card, 'dept', '부서'),
    size: obPick(card, 'size', '크기'),
    order: obPick(card, 'order', 'turn', '차례'),
    summary: obPick(card, 'summary', 'oneLine', '한문장', '한 문장'),
    result: obPick(card, 'result', '결과'),
    feedback: obPick(card, 'ownerNote', 'feedback', 'review', '유호님', '검수'),
    fingerprint: String(obPick(card, 'designFingerprint', 'fingerprint', '설계지문')),
    updatedAt: obPick(card, 'updatedAt', '고친날', '만든날'),
  })).filter(card => card.id);
}
function obDirectives() {
  return obList(obState.data?.directives).map(obObj).filter(row => row.id)
    .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
}
function obActions() {
  const map = new Map();
  const rows = obList(obState.data?.cardActions).length ? obState.data.cardActions : obList(obState.data?.actions);
  for (const row of obList(rows).map(obObj)) if (row.cardId) map.set(String(row.cardId), row);
  return map;
}
function obActionOpen(action) {
  return Boolean(action) && !action.appliedStatus;
}
// 수정 의견이 반영된 뒤 오리진이 새 설계를 올리면 지문이 바뀐다. 그때 지난 결정은 새 설계의 결재를 막지 않는다.
function obActionSuperseded(card, action) {
  if (!action || action.appliedStatus !== 'applied') return false;
  const done = String(action.designFingerprint || '');
  const now = String(card?.fingerprint || '');
  return Boolean(done && now && done !== now);
}
// 결재 단추를 보일 수 있는지. 배지(originBoardPendingCount)와 화면이 같은 판단을 쓴다.
function obCardDecidable(card, action) {
  if (!action) return true;
  if (obActionSuperseded(card, action)) return true;
  if (!action.appliedStatus) return false;
  return action.appliedStatus !== 'applied';
}
function obLaneItems(lane) {
  if (lane === 'mine') return obDirectives();
  const statuses = OB_LANE_STATUSES[lane] || [];
  return obCards().filter(card => statuses.includes(card.status));
}
function originBoardPendingCount() {
  obSyncIdentity();
  if (!obAllowed() || !obState.data) return 0;
  const actions = obActions();
  return obCards().filter(card => card.status === '유호님께' && obCardDecidable(card, actions.get(card.id))).length;
}
function obDefaultLane() {
  return originBoardPendingCount() > 0 ? 'review' : 'mine';
}

/* ── 읽기 ── */
async function obLoad() {
  obSyncIdentity();
  if (!obAllowed()) {
    obState.refreshing = false;
    return;
  }
  const request = ++obState.request;
  const identity = obState.identity;
  obState.loading = true;
  obState.triedAt = Date.now();
  obPaint();
  try {
    const data = await api('/api/origin-board');
    if (request !== obState.request || identity !== obIdentity()) return;
    obState.data = obObj(data);
    obState.loadedAt = Date.now();
    obState.error = '';
    if (obState.reviseOpen && !obCards().some(card => card.id === obState.reviseOpen)) {
      obState.reviseOpen = '';
      obState.reviseText = '';
    }
  } catch (error) {
    if (request !== obState.request || identity !== obIdentity()) return;
    obState.error = error?.message || '오리진 현황판을 불러오지 못했어요.';
  } finally {
    if (request === obState.request) {
      obState.loading = false;
      obState.inflight = null;
      if (obState.queuedForce && identity === obIdentity()) {
        // 읽는 사이 쓰기가 있었다. 옛 응답이 방금 남긴 지시나 결정을 덮지 않게 바로 한 번 더 읽는다.
        obState.queuedForce = false;
        void ensureOriginBoard({ force: true });
      } else {
        obState.queuedForce = false;
        obState.refreshing = false;
        obPaint();
      }
    }
  }
}
function ensureOriginBoard({ force = false, fromRefresh = false } = {}) {
  obSyncIdentity();
  if (!obAllowed()) return Promise.resolve();
  if (fromRefresh) obState.refreshing = true;
  if (obState.inflight) {
    if (!force) return obState.inflight;
    obState.queuedForce = true;
    return obState.inflight.then(() => obState.inflight || undefined);
  }
  const now = Date.now();
  if (!force) {
    if (obState.data && now - obState.loadedAt < OB_REFRESH_MS) return Promise.resolve();
    if (!obState.data && obState.error && now - obState.triedAt < OB_REFRESH_MS) return Promise.resolve();
  }
  const identity = obState.identity;
  obState.inflight = new Promise(resolve => {
    queueMicrotask(() => {
      if (identity !== obIdentity()) {
        resolve();
        return;
      }
      obLoad().then(resolve, resolve);
    });
  });
  return obState.inflight;
}

/* ── 메뉴 표시 ── */
function obBadgeInner() {
  const n = originBoardPendingCount();
  return n > 0 ? `<b class="nav-badge"><span aria-hidden="true">${obCount(n)}</span><span class="ob-sr">확인을 기다리는 설계 ${obCount(n)}건</span></b>` : '';
}
function originBoardBadge() {
  obSyncIdentity();
  if (!obAllowed()) return '';
  const stale = Date.now() - Math.max(obState.loadedAt, obState.triedAt) > 5 * OB_REFRESH_MS;
  if (stale) void ensureOriginBoard();
  return `<span class="ob-nav-badge" data-ob-badge>${obBadgeInner()}</span>`;
}
function obPaintBadges() {
  const inner = obAllowed() ? obBadgeInner() : '';
  for (const host of document.querySelectorAll?.('[data-ob-badge]') || []) if (host.innerHTML !== inner) host.innerHTML = inner;
}

/* ── 지시 입력 부품 ── */
function obDeptOptions(selected = '전체') {
  return OB_DEPTS.map(dept => `<option value="${escape(dept)}"${dept === selected ? ' selected' : ''}>${escape(dept)}</option>`).join('');
}
function obPriorityOptions(selected = '보통') {
  return OB_PRIORITIES.map(priority => `<option value="${escape(priority)}"${priority === selected ? ' selected' : ''}>${escape(priority)}</option>`).join('');
}
function obChips(name, values, selected, label) {
  return `<fieldset class="ob-chips" aria-label="${escape(label)}"><legend class="ob-chips-legend">${escape(label)}</legend><div class="ob-chips-row">${values.map(value => `<label class="ob-chip"><input type="radio" name="${name}" value="${escape(value)}"${value === selected ? ' checked' : ''}><span>${escape(value)}</span></label>`).join('')}</div></fieldset>`;
}
function openOriginDirectiveModal() {
  obSyncIdentity();
  if (!obAllowed() || typeof modal !== 'function') return;
  const body = `<form class="ob-modal-form" data-ob-form="modal" novalidate>
      <div class="form-error ob-form-error" role="alert" data-ob-form-error></div>
      ${obChips('dept', OB_DEPTS, '전체', '부서')}
      ${obChips('priority', OB_PRIORITIES, '보통', '우선순위')}
      <label class="ob-field"><span class="ob-field-label">제목</span>
        <input class="ob-input" name="title" type="text" required maxlength="${OB_TITLE_MAX}" autocomplete="off" placeholder="${escape(OB_TITLE_PLACEHOLDER)}">
      </label>
      <label class="ob-field"><span class="ob-field-label">상세 메모 <small>(선택)</small></span>
        <textarea class="ob-textarea" name="body" rows="4" maxlength="${OB_BODY_MAX}"></textarea>
      </label>
      <div class="ob-modal-actions">
        <button type="submit" class="ob-btn ob-btn-primary" data-ob-submit${obState.submitting ? ' disabled' : ''}${obState.submitting && obState.submittingForm === 'modal' ? ' aria-busy="true"' : ''}>오리진에 등록</button>
        <a class="ob-link" href="/?tab=origin-board" data-ob-action="go-board">진행 현황판 보기</a>
      </div>
    </form>`;
  modal('오리진에 바로 지시하기', '', body);
  document.getElementById('overlay')?.querySelector?.('.modal')?.classList?.add('ob-modal');
}

/* ── 현황판 그리기 ── */
function obIsLong(text) {
  return text.length > 180 || text.split('\n').length >= 4;
}
// 긴 지시 메모와 카드 요약은 다섯 줄로 접어 두고, 전문 펼치기로 끝까지 읽게 한다.
function obLongText(text, key) {
  if (!text) return '';
  if (!obIsLong(text)) return `<p class="ob-card-body">${escape(text)}</p>`;
  const open = obState.expanded.has(key);
  const id = `ob-text-${key.replace(/[^A-Za-z0-9_-]/g, '_')}`;
  return `<p class="ob-card-body${open ? ' is-expanded' : ''}" id="${escape(id)}">${escape(text)}</p>
      <button type="button" class="ob-more" data-ob-action="expand" data-ob-expand="${escape(key)}" data-ob-focus="expand:${escape(key)}" aria-expanded="${open}" aria-controls="${escape(id)}">${open ? '접기' : '전문 펼치기'}</button>`;
}
function obStatusBadge([label, tone]) {
  return `<span class="ob-badge ${tone}">${escape(label)}</span>`;
}
function obLaneTabs() {
  return `<div class="ob-lanes" role="tablist" aria-label="진행 단계">${OB_LANES.map(([id, label]) => {
    const on = obState.lane === id;
    const n = obLaneItems(id).length;
    return `<button type="button" class="ob-lane${on ? ' is-on' : ''}" role="tab" aria-selected="${on}" data-ob-action="lane" data-ob-lane="${id}" data-ob-focus="lane:${id}">${escape(label)}${n ? ` <span class="ob-lane-n">${obCount(n)}</span>` : ''}</button>`;
  }).join('')}</div>`;
}
const obBtnBusy = key => (obState.busy === key ? ' aria-busy="true"' : '');
function obDirectiveCard(row) {
  const status = OB_DIRECTIVE_STATUS[row.status] || ['확인 중', 'is-muted'];
  const busy = obState.busy === `directive:${row.id}`;
  const canCancel = row.status === 'queued' && !row.dispatchedAt;
  const body = obText(row.body);
  const note = obText(row.resultNote);
  const meta = [obTime(row.createdAt) && `${obTime(row.createdAt)} 등록`, row.linkedCardId && `연결된 판 ${obText(row.linkedCardId)}`].filter(Boolean);
  return `<article class="ob-card is-directive">
      <div class="ob-card-top">
        ${obStatusBadge(status)}
        <span class="ob-badge is-soft">${obEsc(row.dept || '전체')}</span>
        ${row.priority && row.priority !== '보통' ? `<span class="ob-badge ${row.priority === '긴급' ? 'is-danger' : 'is-warn'}">${obEsc(row.priority)}</span>` : ''}
      </div>
      <h3 class="ob-card-title">${obEsc(row.title) || '제목 없는 지시'}</h3>
      ${obLongText(body, `directive:${row.id}`)}
      ${note ? `<p class="ob-card-note">${escape(note)}</p>` : ''}
      <div class="ob-card-foot">
        ${meta.length ? `<span class="ob-meta">${escape(meta.join(', '))}</span>` : '<span></span>'}
        ${canCancel ? `<button type="button" class="ob-btn ob-btn-ghost" data-ob-action="cancel-directive" data-ob-id="${escape(row.id)}" data-ob-focus="cancel-directive:${escape(row.id)}"${busy || obState.busy ? ' disabled' : ''}${obBtnBusy(`directive:${row.id}`)}>취소</button>` : ''}
      </div>
    </article>`;
}
function obDecisionButtons(card) {
  const disabled = obState.busy ? ' disabled' : '';
  const id = escape(card.id);
  const approve = card.status === '유호님께'
    ? `<button type="button" class="ob-btn ob-btn-primary" data-ob-action="decide" data-ob-decision="approve" data-ob-card="${id}" data-ob-focus="approve:${id}"${disabled}${obBtnBusy(`card:${card.id}:approve`)}>${OB_DECISION_LABELS.approve}</button>`
    : '';
  const revising = obState.reviseOpen === card.id;
  const revise = revising
    ? `<div class="ob-revise">
        <label class="ob-sr" for="ob-revise-${id}">수정 의견</label>
        <textarea id="ob-revise-${id}" class="ob-textarea" rows="3" maxlength="${OB_NOTE_MAX}" data-ob-revise-input data-ob-focus="revise-input:${id}">${escape(obState.reviseText)}</textarea>
        <div class="ob-row">
          <button type="button" class="ob-btn ob-btn-primary" data-ob-action="revise-send" data-ob-card="${id}" data-ob-focus="revise-send:${id}"${disabled}${obBtnBusy(`card:${card.id}:revise`)}>의견 보내기</button>
          <button type="button" class="ob-btn ob-btn-ghost" data-ob-action="revise-cancel" data-ob-card="${id}" data-ob-focus="revise-cancel:${id}"${disabled}>그만두기</button>
        </div>
      </div>`
    : '';
  return `<div class="ob-row">
      ${approve}
      <button type="button" class="ob-btn" data-ob-action="decide" data-ob-decision="hold" data-ob-card="${id}" data-ob-focus="hold:${id}"${disabled}${obBtnBusy(`card:${card.id}:hold`)}>${OB_DECISION_LABELS.hold}</button>
      <button type="button" class="ob-btn" data-ob-action="revise-open" data-ob-card="${id}" data-ob-focus="revise-open:${id}" aria-expanded="${revising}"${disabled}>${OB_DECISION_LABELS.revise}</button>
    </div>${revise}`;
}
function obActionBlock(card, action) {
  const decidable = card.status === '유호님께' || card.status === '설계중';
  if (!action || obActionSuperseded(card, action)) return decidable ? obDecisionButtons(card) : '';
  const label = OB_DECISION_LABELS[action.decision] || '결정';
  const note = obText(action.note);
  if (action.appliedStatus) {
    const result = OB_APPLIED[action.appliedStatus] || ['처리됨', 'is-muted'];
    const resultNote = obText(action.resultNote);
    const again = action.appliedStatus !== 'applied' && decidable ? obDecisionButtons(card) : '';
    return `<div class="ob-decision is-done">
        <div class="ob-row">${obStatusBadge(result)}<span class="ob-decision-label">${escape(label)}</span></div>
        ${resultNote ? `<p class="ob-card-note">${escape(resultNote)}</p>` : ''}
      </div>${again}`;
  }
  const dispatched = Boolean(action.dispatchedAt);
  const busy = obState.busy ? ' disabled' : '';
  return `<div class="ob-decision is-pending">
      <div class="ob-row">
        ${obStatusBadge(dispatched ? ['PC가 받아 감', 'is-info'] : ['PC 동기화 대기', 'is-wait'])}
        <span class="ob-decision-label">${escape(label)}</span>
        ${dispatched ? '' : `<button type="button" class="ob-btn ob-btn-ghost" data-ob-action="cancel-card" data-ob-card="${escape(card.id)}" data-ob-focus="cancel-card:${escape(card.id)}"${busy}${obBtnBusy(`cancel-card:${card.id}`)}>되돌리기</button>`}
      </div>
      ${note ? `<p class="ob-card-note">${escape(note)}</p>` : ''}
    </div>`;
}
function obBoardCard(card, actions) {
  const status = OB_CARD_STATUS[card.status] || [obText(card.status) || '확인 중', 'is-muted'];
  const summary = obText(card.summary);
  const result = obText(card.result);
  const feedback = obText(card.feedback);
  const meta = [card.id, obTime(card.updatedAt)].filter(Boolean).map(obText);
  return `<article class="ob-card is-board" data-ob-card-id="${escape(card.id)}">
      <div class="ob-card-top">
        ${obStatusBadge(status)}
        ${card.dept ? `<span class="ob-badge is-soft">${obEsc(card.dept)}</span>` : ''}
        ${card.size ? `<span class="ob-badge is-soft">${obEsc(card.size)}</span>` : ''}
        ${card.order !== '' && card.order != null ? `<span class="ob-badge is-soft">차례 ${obEsc(card.order)}</span>` : ''}
      </div>
      <h3 class="ob-card-title">${obEsc(card.title) || obEsc(card.id)}</h3>
      ${obLongText(summary, `card:${card.id}`)}
      ${result ? `<p class="ob-card-kv"><span>결과</span>${escape(result)}</p>` : ''}
      ${feedback ? `<p class="ob-card-kv"><span>피드백</span>${escape(feedback)}</p>` : ''}
      ${obActionBlock(card, actions.get(card.id))}
      ${meta.length ? `<p class="ob-meta">${escape(meta.join(', '))}</p>` : ''}
    </article>`;
}
function obBody() {
  if (!obState.data) {
    if (obState.error) return `<div class="ob-empty is-error" role="alert"><p>${obEsc(obState.error)}</p><button type="button" class="ob-btn" data-ob-action="refresh" data-ob-focus="retry">다시 시도</button></div>`;
    return `<div class="ob-empty" aria-busy="true"><p>현황판을 불러오고 있어요.</p></div>`;
  }
  if (!obState.lane) obState.lane = obDefaultLane();
  const items = obLaneItems(obState.lane);
  // 서버(origin-board.mjs workspace)는 syncedAt, generatedAt을 응답 맨 위에 싣는다.
  const snapshot = obObj(obState.data.snapshot);
  const synced = obTime(snapshot.syncedAt || snapshot.generatedAt || obState.data.syncedAt || obState.data.generatedAt);
  const actions = obActions();
  const list = items.length
    ? `<div class="ob-grid">${items.map(row => (obState.lane === 'mine' ? obDirectiveCard(row) : obBoardCard(row, actions))).join('')}</div>`
    : `<div class="ob-empty"><p>${obState.lane === 'mine' ? '아직 보낸 지시가 없어요. 위 칸에 한 줄로 적어 보세요.' : '이 단계에 있는 장이 없어요.'}</p></div>`;
  return `${obLaneTabs()}
    ${obState.error ? `<p class="ob-inline-error" role="alert">${obEsc(obState.error)}</p>` : ''}
    <p class="ob-sync">${synced ? `오리진 판 마지막 동기화 ${escape(synced)}` : '아직 PC에서 오리진 판을 올리지 않았어요.'}</p>
    ${list}`;
}
function originBoardPage() {
  obSyncIdentity();
  if (!obAllowed()) return '';
  void ensureOriginBoard();
  return `<section class="origin-board" aria-labelledby="ob-title" data-ob-root>
      <header class="ob-head">
        <div class="ob-head-copy">
          <p class="ob-eyebrow">관리자 전용</p>
          <h1 id="ob-title">오리진 현황판</h1>
          <p class="ob-desc">모바일과 웹에서 보낸 지시와 오리진 기획, 구현, 검수 진행 상황을 한눈에 봐요.</p>
        </div>
        <div class="ob-head-actions">
          <button type="button" class="ob-btn" data-ob-action="refresh" data-ob-focus="refresh"${obState.loading ? ' disabled' : ''}${obState.loading && obState.refreshing ? ' aria-busy="true"' : ''}>새로고침</button>
        </div>
      </header>
      <form class="ob-bar" data-ob-form="bar" novalidate>
        <label class="ob-sr" for="ob-bar-dept">부서</label>
        <select id="ob-bar-dept" class="ob-select" name="dept">${obDeptOptions(obState.bar.dept)}</select>
        <label class="ob-sr" for="ob-bar-priority">우선순위</label>
        <select id="ob-bar-priority" class="ob-select" name="priority">${obPriorityOptions(obState.bar.priority)}</select>
        <label class="ob-sr" for="ob-bar-title">제목</label>
        <input id="ob-bar-title" class="ob-input ob-bar-title" name="title" type="text" required maxlength="${OB_TITLE_MAX}" autocomplete="off" placeholder="${escape(OB_TITLE_PLACEHOLDER)}" value="${escape(obState.bar.title)}">
        <button type="submit" class="ob-btn ob-btn-primary" data-ob-submit${obState.submitting ? ' disabled' : ''}${obState.submitting && obState.submittingForm !== 'modal' ? ' aria-busy="true"' : ''}>오리진에 등록</button>
      </form>
      <div class="ob-body" data-ob-body>${obBody()}</div>
    </section>`;
}
function obSyncSubmitButtons(root = null, extraForm = null) {
  const buttons = new Set();
  if (typeof document !== 'undefined') {
    for (const button of document.querySelectorAll?.('[data-ob-form] [data-ob-submit]') || []) buttons.add(button);
  }
  for (const button of root?.querySelectorAll?.('[data-ob-form="bar"] [data-ob-submit]') || []) buttons.add(button);
  for (const button of extraForm?.querySelectorAll?.('[data-ob-submit]') || []) buttons.add(button);
  for (const button of buttons) {
    button.disabled = obState.submitting;
    const formKind = button.closest?.('[data-ob-form]')?.dataset?.obForm || (extraForm?.contains?.(button) ? extraForm.dataset?.obForm : '') || 'bar';
    const busyHere = obState.submitting && (formKind === 'modal' ? obState.submittingForm === 'modal' : obState.submittingForm !== 'modal');
    if (busyHere) button.setAttribute('aria-busy', 'true');
    else button.removeAttribute('aria-busy');
  }
}
function obPaint() {
  obPaintBadges();
  const root = typeof document !== 'undefined' ? document.querySelector?.('[data-ob-root]') : null;
  obSyncSubmitButtons(root);
  if (!root) return;
  if (!obAllowed()) {
    root.innerHTML = '';
    return;
  }
  const refresh = root.querySelector('.ob-head-actions [data-ob-action="refresh"]');
  if (refresh) {
    refresh.disabled = obState.loading;
    if (obState.loading && obState.refreshing) refresh.setAttribute('aria-busy', 'true');
    else refresh.removeAttribute('aria-busy');
  }
  const body = root.querySelector('[data-ob-body]');
  if (!body) return;
  const active = document.activeElement;
  const activeKey = body.contains?.(active) ? active?.dataset?.obFocus || '' : '';
  // 판은 화면 틀을 거치지 않고 제 칸만 다시 그린다. 좁은 화면에서 밀어 둔 단계 줄과 방금 고른 단계를 화면 틀과 같은 규칙으로 지킨다
  const tabRows = typeof workspaceTabRowsKeep === 'function' ? workspaceTabRowsKeep(body) : [];
  body.innerHTML = obBody();
  if (typeof workspaceTabRowsShow === 'function') workspaceTabRowsShow(body, tabRows);
  const asked = obState.focus;
  const want = asked || activeKey;
  obState.focus = '';
  if (!want) return;
  let target = root.querySelector(`[data-ob-focus="${obCssEscape(want)}"]`);
  // 맡긴 자리가 사라졌으면(장이 다른 단계로 옮겨 감) 지금 단계 탭으로 초점을 옮겨 키보드 위치를 잃지 않게 한다.
  if ((!target || target.disabled) && asked && obState.lane) target = root.querySelector(`[data-ob-focus="lane:${obCssEscape(obState.lane)}"]`);
  if (target && !target.disabled) {
    target.focus?.({ preventScroll: true });
    if (target.matches?.('textarea') && typeof target.setSelectionRange === 'function') target.setSelectionRange(target.value.length, target.value.length);
  }
}

/* ── 쓰기 ── */
async function obSubmitDirective(form) {
  if (obState.submitting || !obAllowed()) return;
  const kind = form.dataset.obForm;
  const values = new FormData(form);
  const dept = OB_DEPTS.includes(String(values.get('dept'))) ? String(values.get('dept')) : '전체';
  const priority = OB_PRIORITIES.includes(String(values.get('priority'))) ? String(values.get('priority')) : '보통';
  const title = String(values.get('title') || '').trim().slice(0, OB_TITLE_MAX);
  const body = String(values.get('body') || '').trim().slice(0, OB_BODY_MAX);
  const errorBox = form.querySelector('[data-ob-form-error]');
  if (!title) {
    if (errorBox) errorBox.textContent = '제목을 한 줄로 적어 주세요.';
    else if (typeof notify === 'function') notify('제목을 한 줄로 적어 주세요.');
    form.querySelector('[name="title"]')?.focus();
    return;
  }
  const identity = obState.identity;
  obState.submitting = true;
  obState.submittingForm = kind === 'modal' ? 'modal' : 'bar';
  obSyncSubmitButtons(null, form);
  if (errorBox) errorBox.textContent = '';
  try {
    await api('/api/origin-board/directives', { dept, priority, title, ...(body ? { body } : {}) });
    if (identity !== obIdentity()) return;
    if (typeof notify === 'function') notify('오리진에 등록했어요. 다음 PC 동기화에서 요청함에 들어가요.');
    if (kind === 'modal') {
      if (typeof closeModal === 'function') closeModal();
    } else {
      const field = form.querySelector('[name="title"]');
      if (field) field.value = '';
      obState.bar.title = '';
    }
    obState.lane = 'mine';
    void ensureOriginBoard({ force: true });
  } catch (error) {
    if (identity !== obIdentity()) return;
    const message = error?.message || '등록하지 못했어요. 잠시 뒤 다시 해 주세요.';
    if (errorBox && errorBox.isConnected) errorBox.textContent = message;
    else if (typeof notify === 'function') notify(message);
  } finally {
    if (identity === obIdentity()) {
      obState.submitting = false;
      obState.submittingForm = '';
      obSyncSubmitButtons(null, form);
      obPaint();
    }
  }
}
// 다시 읽기가 끝난 뒤 초점을 맡긴 자리로 돌린다. 그 사이 사용자가 다른 곳으로 옮겼으면 건드리지 않는다.
function obFocusAfter(key) {
  if (!key || typeof document === 'undefined') return;
  const active = document.activeElement;
  const root = document.querySelector?.('[data-ob-root]');
  if (active && active !== document.body && !root?.contains?.(active)) return;
  obState.focus = key;
  obPaint();
}
async function obWrite(busyKey, path, body, success, pendingFocus) {
  if (obState.busy || !obAllowed()) return;
  const identity = obState.identity;
  const origin = typeof document !== 'undefined' ? document.activeElement?.dataset?.obFocus || '' : '';
  obState.busy = busyKey;
  obPaint();
  let ok;
  try {
    await api(path, body);
    if (identity !== obIdentity()) return;
    if (success && typeof notify === 'function') notify(success);
    ok = true;
    return true;
  } catch (error) {
    if (identity !== obIdentity()) return;
    if (typeof notify === 'function') notify(error?.message || '처리하지 못했어요. 새로고침한 뒤 다시 해 주세요.');
    ok = false;
    return false;
  } finally {
    if (identity === obIdentity()) {
      obState.busy = '';
      if (ok) {
        // 성공하면 새 판을 읽은 뒤에 다음 조작 자리로 초점을 옮긴다(먼저 그리면 그 자리가 아직 없다).
        obPaint();
        void ensureOriginBoard({ force: true }).then(() => {
          if (identity === obIdentity()) obFocusAfter(pendingFocus || origin);
        });
      } else {
        // 실패하면 누른 단추로 바로 돌려보낸다.
        if (origin) obState.focus = origin;
        obPaint();
        void ensureOriginBoard({ force: true });
      }
    }
  }
}
async function obDecide(card, decision, note) {
  if (decision === 'approve' && card.status !== '유호님께') return;
  if (!['approve', 'hold', 'revise'].includes(decision) || !['유호님께', '설계중'].includes(card.status)) return;
  const body = { cardId: card.id, designFingerprint: card.fingerprint, decision };
  if (note) body.note = note;
  const ok = await obWrite(`card:${card.id}:${decision}`, '/api/origin-board/cards/decide', body, '결정을 남겼어요. 다음 PC 동기화에서 오리진 판에 반영돼요.', `cancel-card:${card.id}`);
  if (ok && decision === 'revise') {
    obState.reviseOpen = '';
    obState.reviseText = '';
    obPaint();
  }
}

/* ── 손 입력 ── */
document.addEventListener('submit', event => {
  const form = event.target?.closest?.('[data-ob-form]');
  if (!form) return;
  event.preventDefault();
  obSyncIdentity();
  if (!obAllowed()) return;
  void obSubmitDirective(form);
});
document.addEventListener('click', event => {
  const target = event.target?.closest?.('[data-ob-action]');
  if (!target || target.disabled) return;
  obSyncIdentity();
  if (!obAllowed()) return;
  const action = target.dataset.obAction;
  if (action === 'go-board') {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || event.button) return;
    if (typeof selectWorkspaceView !== 'function' || typeof render !== 'function') return;
    event.preventDefault();
    if (typeof closeModal === 'function') closeModal();
    selectWorkspaceView('origin-board');
    state.error = '';
    render();
    window.scrollTo?.(0, 0);
    return;
  }
  if (!target.closest('[data-ob-root]')) return;
  if (action === 'refresh') {
    obState.error = '';
    obState.focus = target.dataset.obFocus || 'refresh';
    void ensureOriginBoard({ force: true, fromRefresh: target.dataset.obFocus === 'refresh' });
    return;
  }
  if (action === 'lane') {
    const lane = OB_LANES.some(([id]) => id === target.dataset.obLane) ? target.dataset.obLane : 'mine';
    obState.lane = lane;
    obState.reviseOpen = '';
    obState.reviseText = '';
    obState.focus = `lane:${lane}`;
    obPaint();
    return;
  }
  if (action === 'expand') {
    const key = String(target.dataset.obExpand || '');
    if (!key) return;
    if (obState.expanded.has(key)) obState.expanded.delete(key);
    else obState.expanded.add(key);
    obState.focus = `expand:${key}`;
    obPaint();
    return;
  }
  if (action === 'cancel-directive') {
    const row = obDirectives().find(item => item.id === target.dataset.obId);
    if (!row || row.status !== 'queued' || row.dispatchedAt) return;
    void obWrite(`directive:${row.id}`, '/api/origin-board/directives/cancel', { id: row.id }, '지시를 취소했어요.', 'lane:mine');
    return;
  }
  const card = obCards().find(item => item.id === target.dataset.obCard);
  if (!card) return;
  if (action === 'decide') {
    const decision = target.dataset.obDecision;
    void obDecide(card, decision);
    return;
  }
  if (action === 'revise-open') {
    if (obState.reviseOpen !== card.id) {
      obState.reviseOpen = card.id;
      obState.reviseText = '';
      obState.focus = `revise-input:${card.id}`;
    } else {
      obState.reviseOpen = '';
      obState.focus = `revise-open:${card.id}`;
    }
    obPaint();
    return;
  }
  if (action === 'revise-cancel') {
    obState.reviseOpen = '';
    obState.reviseText = '';
    obState.focus = `revise-open:${card.id}`;
    obPaint();
    return;
  }
  if (action === 'revise-send') {
    const note = obText(obState.reviseText).slice(0, OB_NOTE_MAX);
    if (!note) {
      if (typeof notify === 'function') notify('수정 의견을 한 줄이라도 적어 주세요.');
      obState.focus = `revise-input:${card.id}`;
      obPaint();
      return;
    }
    void obDecide(card, 'revise', note);
    return;
  }
  if (action === 'cancel-card') {
    const pending = obActions().get(card.id);
    if (!pending || pending.appliedStatus || pending.dispatchedAt) return;
    void obWrite(`cancel-card:${card.id}`, '/api/origin-board/cards/cancel', { cardId: card.id, ...(pending.actionId ? { actionId: pending.actionId } : {}) }, '결정을 되돌렸어요.', `hold:${card.id}`);
  }
});
// 수정 의견은 화면을 다시 그리지 않고 글만 적어 둔다(커서를 잃지 않게).
document.addEventListener('input', event => {
  const field = event.target;
  if (obRememberBar(field)) return;
  if (!field?.matches?.('[data-ob-revise-input]')) return;
  obState.reviseText = String(field.value || '').slice(0, OB_NOTE_MAX);
});
// 지시 바의 부서, 우선순위, 제목을 적어 두어 다른 갱신으로 화면을 다시 그려도 작성 중인 값이 남게 한다.
function obRememberBar(field) {
  if (!field?.closest?.('[data-ob-form="bar"]')) return false;
  const name = field.name;
  const value = String(field.value || '');
  if (name === 'dept') obState.bar.dept = OB_DEPTS.includes(value) ? value : '전체';
  else if (name === 'priority') obState.bar.priority = OB_PRIORITIES.includes(value) ? value : '보통';
  else if (name === 'title') obState.bar.title = value.slice(0, OB_TITLE_MAX);
  else return false;
  return true;
}
document.addEventListener('change', event => {
  obRememberBar(event.target);
});
// 창이 다시 보이면 현황판 탭에서 1분보다 오래된 판을 조용히 다시 읽는다.
document.addEventListener('visibilitychange', () => {
  if (document.hidden || typeof state === 'undefined' || state.tab !== 'origin-board' || !obAllowed()) return;
  void ensureOriginBoard();
});
