'use strict';
// 오늘 1분 결재판(2026-12-07, 설계_워크스페이스_5대생산성 2절): 운영 승인, 공유 팁, 수집 자료, 시스템 제안의 대기 건을
// 사무실 첫 화면 상단에서 한 장씩 Y/N/S 키로 끝낸다. 관리자이고 체험 화면이 아니고 방을 고르지 않았을 때만 보인다.
// 자료는 GET /api/ops-quick-decisions 한 벌(1분 캐시)이고, 결정 저장은 각 기능의 정본 POST API를 그대로 부른다(쓰기 로직 중복 0건).
// CSP(style-src 'self') 때문에 인라인 style과 onclick을 쓰지 않는다. 진행 게이지는 SVG rect의 width 속성으로 그린다.
// 화면 문구에는 가운뎃점과 줄표를 쓰지 않는다. 서버에서 온 글도 쉼표로 바꾸고 모두 이스케이프한다.

const QD_REFRESH_MS = 60000;
const QD_FEEDBACK_MAX = 600;
const QD_SOURCES = [
  ['all', '전체'],
  ['ops-approvals', '운영 승인'],
  ['tip-shares', '공유 팁'],
  ['collected', '수집 자료'],
  ['rsi-health', '시스템 제안'],
];
const QD_SOURCE_LABELS = Object.fromEntries(QD_SOURCES.slice(1));
const QD_BY_SOURCE_KEYS = { 'ops-approvals': 'opsApprovals', 'tip-shares': 'tipShares', collected: 'collected', 'rsi-health': 'rsiHealth' };
// 서버(quick-decisions.mjs)는 출처를 opsApprovals, tipShares, collected, rsiHealth로 싣는다. 화면 안에서는 위의 짧은 이름으로 맞춘다.
const QD_SOURCE_FROM_SERVER = Object.fromEntries(Object.entries(QD_BY_SOURCE_KEYS).map(([id, server]) => [server, id]));
const qdSourceOf = source => QD_SOURCE_FROM_SERVER[source] || String(source || '');
const QD_FEEDBACK_PLACEHOLDER = '고칠 점을 한 줄로 적어 주세요. 예: 3초 자막이 너무 빨라요';

const qdState = {
  identity: '',
  data: null,
  loading: false,
  queued: false,
  inflight: null,
  error: '',
  request: 0,
  loadedAt: 0,
  triedAt: 0,
  busy: false,
  filter: 'all',
  collapsed: false,
  index: 0,
  doneCount: 0,
  feedbackOpen: '',
  feedbackText: '',
  focus: '',
  live: '',
};

/* ── 작은 도우미 ── */
const qdList = value => (Array.isArray(value) ? value : []);
const qdObj = value => (value && typeof value === 'object' && !Array.isArray(value) ? value : {});
function qdText(value) {
  return String(value ?? '').replace(/\s*[\u00b7\u2014]\s*/g, ', ').replace(/^,\s*|,\s*$/g, '').trim();
}
function qdEsc(value) {
  return escape(qdText(value));
}
function qdCount(value) {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? Math.floor(n).toLocaleString('ko-KR') : '0';
}
// http:/https: 절대 주소(계정 정보 없이) 또는 / 로 시작하는 같은 사이트 상대 경로만 받는다.
function qdSafeUrl(value) {
  const raw = String(value ?? '').trim();
  if (!raw) return '';
  if (raw.startsWith('/')) {
    if (raw.startsWith('//') || raw.startsWith('/\\') || /[\u0000-\u001f\s\\]/.test(raw)) return '';
    return raw;
  }
  try {
    const url = new URL(raw);
    if (!['http:', 'https:'].includes(url.protocol) || !url.hostname || url.username || url.password) return '';
    return url.href;
  } catch {
    return '';
  }
}
function qdIsUuid(value) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(value ?? ''));
}
function qdKstDate(now = Date.now()) {
  try {
    return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(now));
  } catch {
    return new Date(now + 9 * 3600000).toISOString().slice(0, 10);
  }
}

/* ── 권한과 계정 ── */
function qdIdentity() {
  return typeof state !== 'undefined' && state.user ? state.user?.id + ':' + state.user?.role : '';
}
function qdAllowed() {
  return typeof state !== 'undefined' && Boolean(state.user) && typeof isAdmin === 'function' && isAdmin() && !(typeof isDemoMode === 'function' && isDemoMode());
}
function qdRoomFree() {
  return !(typeof wsOfficeRoom === 'function' && wsOfficeRoom());
}
function quickDecisionsReset() {
  Object.assign(qdState, {
    identity: qdIdentity(),
    data: null,
    loading: false,
    queued: false,
    inflight: null,
    error: '',
    request: qdState.request + 1,
    loadedAt: 0,
    triedAt: 0,
    busy: false,
    filter: 'all',
    collapsed: false,
    index: 0,
    doneCount: 0,
    feedbackOpen: '',
    feedbackText: '',
    focus: '',
    live: '',
  });
}
// 계정이나 권한이 바뀌면 이전 계정의 카드, 입력 중 피드백, 진행 중 요청 결과를 모두 버린다.
function qdSyncIdentity() {
  const id = qdIdentity();
  if (qdState.identity !== id) quickDecisionsReset();
}

/* ── 나중에(S): 세션 저장소에 오늘 날짜 키로 남긴다(비파괴) ── */
function qdSnoozeKey() {
  return `synk-qd-snooze:${state.user?.id || ''}:${qdKstDate()}`;
}
function qdSnoozed() {
  try {
    const raw = sessionStorage.getItem(qdSnoozeKey());
    const list = JSON.parse(raw || '[]');
    return Array.isArray(list) ? list.filter(key => typeof key === 'string').slice(-200) : [];
  } catch {
    return [];
  }
}
function qdSaveSnoozed(list) {
  try {
    sessionStorage.setItem(qdSnoozeKey(), JSON.stringify(list.slice(-200)));
  } catch {
    /* 저장소를 못 쓰면 이번 화면에서만 뒤로 보낸다 */
  }
}
function qdSnoozeAdd(key) {
  const list = qdSnoozed().filter(row => row !== key);
  list.push(key);
  qdSaveSnoozed(list);
}
function qdSnoozeRemove(key) {
  const list = qdSnoozed();
  if (list.includes(key)) qdSaveSnoozed(list.filter(row => row !== key));
}

/* ── 덱 ── */
function qdItemKey(item) {
  return String(item?.key || `${item?.source || ''}:${item?.id || ''}`);
}
function qdItems() {
  return qdList(qdState.data?.items).map(qdObj).map(item => (QD_SOURCE_FROM_SERVER[item.source] ? { ...item, source: qdSourceOf(item.source) } : item))
    .filter(item => QD_SOURCE_LABELS[item.source] && (item.key || item.id));
}
// 나중에로 미룬 카드는 미룬 차례대로 덱 맨 뒤에 선다.
function qdDeck() {
  const snoozed = qdSnoozed();
  const order = new Map(snoozed.map((key, at) => [key, at]));
  const items = qdItems().filter(item => qdState.filter === 'all' || item.source === qdState.filter);
  const fresh = items.filter(item => !order.has(qdItemKey(item)));
  const later = items.filter(item => order.has(qdItemKey(item))).sort((a, b) => order.get(qdItemKey(a)) - order.get(qdItemKey(b)));
  return fresh.concat(later);
}
function qdCurrent(deck = qdDeck()) {
  if (!deck.length) return null;
  if (qdState.index >= deck.length || qdState.index < 0) qdState.index = 0;
  return deck[qdState.index];
}
function qdRemaining() {
  const total = Number(qdState.data?.totalRemaining);
  return Number.isFinite(total) && total > 0 ? Math.floor(total) : 0;
}
function qdSourceCount(source) {
  if (source === 'all') return qdItems().length;
  const n = Number(qdObj(qdState.data?.bySource)[QD_BY_SOURCE_KEYS[source]]);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : qdItems().filter(item => item.source === source).length;
}

/* ── 읽기 ── */
async function qdLoad() {
  qdSyncIdentity();
  if (!qdAllowed()) return;
  const request = ++qdState.request;
  const identity = qdState.identity;
  qdState.loading = true;
  qdState.triedAt = Date.now();
  qdPaint();
  try {
    const data = await api('/api/ops-quick-decisions');
    if (request !== qdState.request || identity !== qdIdentity()) return;
    qdState.data = qdObj(data);
    qdState.loadedAt = Date.now();
    qdState.error = '';
    const keys = new Set(qdItems().map(qdItemKey));
    if (qdState.feedbackOpen && !keys.has(qdState.feedbackOpen)) {
      qdState.feedbackOpen = '';
      qdState.feedbackText = '';
    }
  } catch (error) {
    if (request !== qdState.request || identity !== qdIdentity()) return;
    qdState.error = error?.message || '결재판을 불러오지 못했어요.';
  } finally {
    if (request === qdState.request) {
      qdState.loading = false;
      qdState.inflight = null;
      qdPaint();
    }
  }
}
// 1분 안에 읽은 판이 있으면 다시 읽지 않는다. 같은 요청이 진행 중이면 그 요청을 함께 기다린다.
function ensureQuickDecisions({ force = false } = {}) {
  qdSyncIdentity();
  if (!qdAllowed()) return Promise.resolve();
  if (qdState.inflight) return qdState.inflight;
  const now = Date.now();
  if (!force) {
    if (qdState.data && now - qdState.loadedAt < QD_REFRESH_MS) return Promise.resolve();
    if (!qdState.data && qdState.error && now - qdState.triedAt < QD_REFRESH_MS) return Promise.resolve();
  }
  const identity = qdState.identity;
  qdState.inflight = new Promise(resolve => {
    queueMicrotask(() => {
      if (identity !== qdIdentity()) {
        resolve();
        return;
      }
      qdLoad().then(resolve, resolve);
    });
  });
  return qdState.inflight;
}

/* ── 그리기 ── */
function qdGauge(done, remaining) {
  const total = done + remaining;
  const pct = total > 0 ? Math.max(0, Math.min(100, Math.round((done / total) * 100))) : 100;
  return `<svg class="qd-gauge" viewBox="0 0 100 8" preserveAspectRatio="none" role="img" aria-label="진행 ${pct}%" focusable="false"><rect class="qd-gauge-track" width="100" height="8" rx="4"/><rect class="qd-gauge-fill" width="${pct}" height="8" rx="4"/></svg>`;
}
function qdFilters() {
  return `<div class="qd-filters" role="group" aria-label="출처 고르기">${QD_SOURCES.map(([id, label]) => {
    const on = qdState.filter === id;
    const n = qdSourceCount(id);
    return `<button type="button" class="qd-pill${on ? ' is-on' : ''}" data-qd-filter="${id}" aria-pressed="${on}" data-qd-focus="filter:${id}">${escape(label)}${n ? ` <span class="qd-pill-n">${qdCount(n)}</span>` : ''}</button>`;
  }).join('')}</div>`;
}
function qdMedia(item) {
  const media = qdList(item.media).map(qdObj).slice(0, 4);
  const tiles = media.map((row, at) => {
    const url = qdSafeUrl(row.url) || (qdIsUuid(row.id) ? `/api/ops-approvals/media/${row.id}` : '');
    if (!url) return '';
    const label = qdText(row.label) || `시안 ${at + 1}`;
    const kind = row.kind === 'video' || String(row.mimeType || '').startsWith('video/') ? 'video' : 'image';
    const body = kind === 'video'
      ? `<video class="qd-media-el" src="${escape(url)}" controls playsinline preload="metadata" aria-label="${escape(label)}"></video>`
      : `<img class="qd-media-el" src="${escape(url)}" alt="${escape(label)}" loading="lazy" decoding="async">`;
    return `<figure class="qd-media-tile is-${kind}">${body}<figcaption>${escape(label)}</figcaption></figure>`;
  }).filter(Boolean);
  return tiles.length ? `<div class="qd-media" aria-label="시안 미리보기">${tiles.join('')}</div>` : '';
}
function qdChoices(item) {
  const choices = qdList(item.choices).map(qdObj).map((choice, at) => ({
    index: Number.isSafeInteger(choice.index) ? choice.index : at,
    name: qdText(choice.name || choice.label || choice.title) || `후보 ${at + 1}`,
  }));
  const buttons = choices.map(choice => `<button type="button" class="qd-btn qd-choice" data-qd-choice="${choice.index}" data-qd-focus="choice:${choice.index}"${qdState.busy ? ' disabled' : ''}>${escape(choice.name)}</button>`).join('');
  const goto = `<button type="button" class="qd-btn qd-btn-ghost" data-qd-action="pick-in-approvals" data-qd-focus="pick">운영 승인함에서 후보 고르기</button>`;
  return `<div class="qd-choices" role="group" aria-label="후보 고르기">${buttons}${goto}</div>`;
}
function qdFeedback(item) {
  const key = qdItemKey(item);
  if (qdState.feedbackOpen !== key) return '';
  return `<div class="qd-feedback">
      <label class="qd-sr" for="qd-feedback-input">다시 요청 의견</label>
      <input id="qd-feedback-input" class="qd-input" type="text" maxlength="${QD_FEEDBACK_MAX}" autocomplete="off" placeholder="${escape(QD_FEEDBACK_PLACEHOLDER)}" value="${escape(qdState.feedbackText)}" data-qd-feedback-input data-qd-focus="feedback">
      <div class="qd-feedback-actions">
        <button type="button" class="qd-btn qd-btn-primary" data-qd-action="feedback-send" data-qd-focus="feedback-send"${qdState.busy ? ' disabled' : ''}>다시 요청 보내기</button>
        <button type="button" class="qd-btn qd-btn-ghost" data-qd-action="feedback-cancel" data-qd-focus="feedback-cancel">그만두기</button>
      </div>
    </div>`;
}
function qdOpenLink(item) {
  const url = qdSafeUrl(item.href);
  if (!url) return '';
  const external = !url.startsWith('/');
  return `<a class="qd-open" href="${escape(url)}"${external ? ' target="_blank" rel="noopener noreferrer"' : ' data-qd-action="open"'} data-qd-focus="open">원본 화면 열기</a>`;
}
function qdActions(item) {
  const busy = qdState.busy ? ' disabled' : '';
  const preview = item.kind === 'preview-approval';
  const ok = qdText(item.okLabel) || '승인';
  const no = qdText(item.noLabel) || '반려';
  const approve = item.multiChoice
    ? ''
    : `<button type="button" class="qd-btn qd-btn-primary" data-qd-action="approve" data-qd-focus="approve"${busy}>${escape(ok)} (Y)</button>`;
  const reject = preview
    ? `<button type="button" class="qd-btn" data-qd-action="reject" data-qd-focus="reject" aria-expanded="${qdState.feedbackOpen === qdItemKey(item)}"${busy}>다시 요청 (N)</button>`
    : `<button type="button" class="qd-btn" data-qd-action="reject" data-qd-focus="reject"${busy}>${escape(no)} (N)</button>`;
  const snooze = `<button type="button" class="qd-btn qd-btn-ghost" data-qd-action="snooze" data-qd-focus="snooze"${busy}>나중에 (S)</button>`;
  return `<div class="qd-actions">${approve}${reject}${snooze}</div>`;
}
function qdCard(item, deck) {
  const source = QD_SOURCE_LABELS[item.source] || '';
  const badge = qdText(item.badge);
  const summary = qdText(item.summary);
  const detail = qdText(item.detail);
  const at = deck.indexOf(item);
  return `<article class="qd-card" aria-labelledby="qd-card-title" data-qd-key="${escape(qdItemKey(item))}">
      <div class="qd-card-top">
        <span class="qd-badge is-${escape(item.source)}">${escape(source)}</span>
        ${badge && badge !== source ? `<span class="qd-badge is-soft">${escape(badge)}</span>` : ''}
        <span class="qd-card-pos" aria-label="${at + 1}번째 카드, 모두 ${deck.length}장">${at + 1} / ${deck.length}</span>
      </div>
      <h3 id="qd-card-title" class="qd-card-title">${escape(qdText(item.title) || '제목 없는 안건')}</h3>
      ${summary ? `<p class="qd-card-summary">${escape(summary)}</p>` : ''}
      ${detail ? `<p class="qd-card-detail">${escape(detail)}</p>` : ''}
      ${qdMedia(item)}
      ${item.multiChoice ? qdChoices(item) : ''}
      ${qdActions(item)}
      ${qdFeedback(item)}
      <div class="qd-card-foot">
        <div class="qd-nav" role="group" aria-label="카드 넘기기">
          <button type="button" class="qd-icon-btn" data-qd-action="prev" data-qd-focus="prev" aria-label="이전 카드"${deck.length > 1 ? '' : ' disabled'}>&#8592;</button>
          <button type="button" class="qd-icon-btn" data-qd-action="next" data-qd-focus="next" aria-label="다음 카드"${deck.length > 1 ? '' : ' disabled'}>&#8594;</button>
        </div>
        ${qdOpenLink(item)}
      </div>
    </article>`;
}
function qdInner() {
  if (!qdState.data) {
    if (qdState.error) {
      return `<div class="qd-line is-error"><span class="qd-line-text">${escape(qdText(qdState.error))}</span><button type="button" class="qd-btn qd-btn-ghost" data-qd-action="retry" data-qd-focus="retry">다시 시도</button></div>`;
    }
    return `<div class="qd-line is-loading" aria-busy="true"><span class="qd-line-title">오늘 1분 결재판</span><span class="qd-skeleton" aria-hidden="true"></span></div>`;
  }
  const remaining = qdRemaining();
  const deck = qdDeck();
  if (remaining === 0 || (!qdItems().length && !qdState.data?.hasMore)) {
    return `<div class="qd-line is-done" role="status"><span class="qd-done-mark" aria-hidden="true">&#10003;</span><span class="qd-line-text">오늘 결재할 안건을 모두 마쳤어요.</span></div>`;
  }
  const current = qdCurrent(deck);
  const head = `<header class="qd-head">
      <div class="qd-head-copy">
        <h2 class="qd-title" id="qd-title">오늘 1분 결재판</h2>
        <span class="qd-remaining">남은 ${qdCount(remaining)}건</span>
      </div>
      <div class="qd-head-gauge">${qdGauge(qdState.doneCount, remaining)}</div>
      <button type="button" class="qd-btn qd-btn-ghost qd-toggle" data-qd-action="toggle" data-qd-focus="toggle" aria-expanded="${!qdState.collapsed}" aria-controls="qd-body">${qdState.collapsed ? '펼치기' : '접기'}</button>
    </header>`;
  if (qdState.collapsed) return head;
  let body;
  if (current) body = qdCard(current, deck);
  else if (qdState.loading) body = `<p class="qd-empty" aria-busy="true">다음 안건을 불러오고 있어요.</p>`;
  else body = `<p class="qd-empty">이 출처에는 남은 안건이 없어요.</p>`;
  return `${head}
    <div class="qd-body" id="qd-body">
      <p class="qd-sub">결재가 필요한 안건만 모았어요. 키보드 Y 실행, N 반려 또는 버림, S 나중에로 빠르게 넘겨 보세요.</p>
      ${qdFilters()}
      ${body}
    </div>
    <p class="qd-sr" role="status" aria-live="polite">${escape(qdState.live)}</p>`;
}
function quickDecisionsHomeHtml() {
  qdSyncIdentity();
  if (!qdAllowed() || !qdRoomFree()) return '';
  void ensureQuickDecisions();
  return `<section id="ws-quick-decisions" class="qd-root" aria-labelledby="qd-title" data-qd-root>${qdInner()}</section>`;
}
function qdPaint() {
  const root = typeof document !== 'undefined' ? document.querySelector?.('[data-qd-root]') : null;
  if (!root) return;
  if (!qdAllowed() || !qdRoomFree()) {
    root.innerHTML = '';
    return;
  }
  const active = document.activeElement;
  const activeKey = root.contains?.(active) ? active?.dataset?.qdFocus || '' : '';
  root.innerHTML = qdInner();
  const want = qdState.focus || activeKey;
  qdState.focus = '';
  if (!want) return;
  const safe = typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(want) : want.replace(/["\\]/g, '');
  const target = root.querySelector(`[data-qd-focus="${safe}"]`) || (activeKey ? root.querySelector('[data-qd-action="snooze"],[data-qd-action="toggle"]') : null);
  if (target && !target.disabled) {
    target.focus?.({ preventScroll: true });
    if (want === 'feedback' && typeof target.setSelectionRange === 'function') {
      const end = target.value.length;
      target.setSelectionRange(end, end);
    }
  }
}

/* ── 결정 ── */
// 서버가 카드마다 실어 준 decide({ method, url, ok, no })와 후보별 choices[].body를 그대로 보낸다(쓰기 로직 중복 0건).
// ok · no · body는 각 출처의 정본 결정 API가 받는 본문 그대로다. 주소는 같은 서버의 /api/ 경로만 받는다.
function qdRequest(item, decision, { choiceIndex, feedback } = {}) {
  const decide = qdObj(item.decide);
  const url = typeof decide.url === 'string' && /^\/api\/[a-z0-9/_%-]+$/i.test(decide.url) ? decide.url : '';
  if (!url || (decide.method && decide.method !== 'POST')) return null;
  let body;
  if (decision === 'choose') {
    const choice = qdList(item.choices).map(qdObj).find(row => row.index === choiceIndex);
    body = choice ? choice.body : null;
  } else body = decision === 'approve' ? decide.ok : decision === 'reject' ? decide.no : null;
  if (!body || typeof body !== 'object' || Array.isArray(body)) return null;
  const out = { ...body };
  // 다시 요청 사유는 운영 승인함 결정만 받는다.
  if (feedback && item.source === 'ops-approvals' && out.decision === 'reject') out.feedback = String(feedback).slice(0, QD_FEEDBACK_MAX);
  return [url, out];
}
function qdDropItem(item) {
  const key = qdItemKey(item);
  const data = qdState.data;
  if (!data) return;
  data.items = qdList(data.items).filter(row => qdItemKey(row) !== key);
  data.totalRemaining = Math.max(0, qdRemaining() - 1);
  const by = qdObj(data.bySource);
  const field = QD_BY_SOURCE_KEYS[item.source];
  if (field && Number(by[field]) > 0) by[field] = Number(by[field]) - 1;
  qdSnoozeRemove(key);
  if (qdState.feedbackOpen === key) {
    qdState.feedbackOpen = '';
    qdState.feedbackText = '';
  }
}
async function qdDecide(item, decision, options = {}) {
  if (qdState.busy || !qdAllowed()) return;
  const request = qdRequest(item, decision, options);
  if (!request) return;
  const identity = qdState.identity;
  qdState.busy = true;
  qdPaint();
  let reload = false;
  try {
    await api(request[0], request[1]);
    if (identity !== qdIdentity()) return;
    qdDropItem(item);
    qdState.doneCount += 1;
    qdState.live = '결정을 남겼어요.';
    qdState.focus = 'approve';
    if (typeof refreshWorkspaceSummary === 'function') void refreshWorkspaceSummary({ force: true, coalesce: true });
  } catch (error) {
    if (identity !== qdIdentity()) return;
    if (typeof notify === 'function') notify(error?.message || '결정을 남기지 못했어요. 잠시 뒤 다시 해 주세요.');
    if (error?.status === 409 || error?.status === 404) reload = true;
  } finally {
    if (identity === qdIdentity()) {
      qdState.busy = false;
      const deck = qdDeck();
      if (qdState.index >= deck.length) qdState.index = 0;
      qdPaint();
      // 지금 묶음을 다 끝냈는데 남은 묶음이 있으면 바로 다음 묶음을 읽는다(GA7).
      if (reload || (!qdItems().length && qdState.data?.hasMore === true)) void ensureQuickDecisions({ force: true });
    }
  }
}
function qdSnooze(item) {
  qdSnoozeAdd(qdItemKey(item));
  if (qdState.feedbackOpen === qdItemKey(item)) {
    qdState.feedbackOpen = '';
    qdState.feedbackText = '';
  }
  const deck = qdDeck();
  if (qdState.index >= deck.length) qdState.index = 0;
  qdState.live = '나중에 다시 볼게요.';
  qdState.focus = 'snooze';
  qdPaint();
}
function qdMove(step) {
  const deck = qdDeck();
  if (deck.length < 2) return;
  qdState.index = (qdState.index + step + deck.length) % deck.length;
  qdState.feedbackOpen = '';
  qdState.feedbackText = '';
  qdState.focus = step < 0 ? 'prev' : 'next';
  qdPaint();
}
function qdReject(item) {
  if (item.kind === 'preview-approval') {
    const key = qdItemKey(item);
    if (qdState.feedbackOpen !== key) {
      qdState.feedbackOpen = key;
      qdState.feedbackText = '';
    }
    qdState.focus = 'feedback';
    qdPaint();
    return;
  }
  void qdDecide(item, 'reject');
}
function qdSendFeedback(item) {
  const text = qdText(qdState.feedbackText).slice(0, QD_FEEDBACK_MAX);
  void qdDecide(item, 'reject', text ? { feedback: text } : {});
}
function qdGoTab(href) {
  if (typeof selectWorkspaceView !== 'function' || typeof render !== 'function') return false;
  let url;
  try {
    url = new URL(href, location.origin);
  } catch {
    return false;
  }
  if (url.origin !== location.origin) return false;
  const params = new URLSearchParams(url.search || url.hash.replace(/^#/, ''));
  const tab = params.get('tab') || params.get('view');
  if (!tab) return false;
  selectWorkspaceView(tab, params.get('section') || '');
  if (state.tab !== tab) return false;
  state.error = '';
  render();
  window.scrollTo?.(0, 0);
  return true;
}

/* ── 손 입력 ── */
function qdVisibleCurrent() {
  if (!qdAllowed() || !qdRoomFree() || !qdState.data || qdState.collapsed) return null;
  const root = document.querySelector?.('[data-qd-root]');
  if (!root || !root.querySelector('.qd-card')) return null;
  return qdCurrent();
}
document.addEventListener('click', event => {
  const target = event.target?.closest?.('[data-qd-action],[data-qd-filter],[data-qd-choice]');
  if (!target || target.disabled || !target.closest('[data-qd-root]')) return;
  qdSyncIdentity();
  if (!qdAllowed()) return;
  if (target.dataset.qdFilter) {
    const next = QD_SOURCES.some(([id]) => id === target.dataset.qdFilter) ? target.dataset.qdFilter : 'all';
    qdState.filter = next;
    qdState.index = 0;
    qdState.feedbackOpen = '';
    qdState.feedbackText = '';
    qdState.focus = `filter:${next}`;
    qdPaint();
    return;
  }
  const action = target.dataset.qdAction || '';
  if (action === 'retry') {
    qdState.error = '';
    qdState.focus = 'retry';
    void ensureQuickDecisions({ force: true });
    return;
  }
  if (action === 'toggle') {
    qdState.collapsed = !qdState.collapsed;
    qdState.focus = 'toggle';
    qdPaint();
    return;
  }
  const current = qdCurrent();
  if (!current) return;
  if (target.dataset.qdChoice !== undefined) {
    const index = Number(target.dataset.qdChoice);
    if (!Number.isSafeInteger(index) || !current.multiChoice || current.source !== 'ops-approvals') return;
    void qdDecide(current, 'choose', { choiceIndex: index });
    return;
  }
  if (action === 'open') {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || event.button) return;
    if (qdGoTab(target.getAttribute('href') || '')) event.preventDefault();
    return;
  }
  if (action === 'pick-in-approvals') {
    if (!qdGoTab('/?tab=ops-approvals')) location.href = '/?tab=ops-approvals';
    return;
  }
  if (qdState.busy) return;
  if (action === 'approve' && !current.multiChoice) void qdDecide(current, 'approve');
  else if (action === 'reject') qdReject(current);
  else if (action === 'snooze') qdSnooze(current);
  else if (action === 'prev') qdMove(-1);
  else if (action === 'next') qdMove(1);
  else if (action === 'feedback-send') qdSendFeedback(current);
  else if (action === 'feedback-cancel') {
    qdState.feedbackOpen = '';
    qdState.feedbackText = '';
    qdState.focus = 'reject';
    qdPaint();
  }
});
// 피드백 입력은 화면을 다시 그리지 않고 글만 적어 둔다(커서를 잃지 않게).
document.addEventListener('input', event => {
  const field = event.target;
  if (!field?.matches?.('[data-qd-feedback-input]')) return;
  qdState.feedbackText = String(field.value || '').slice(0, QD_FEEDBACK_MAX);
});
document.addEventListener('keydown', event => {
  const field = event.target;
  // 피드백 칸 안: Enter 보내기, Escape 그만두기(한글 조합 중에는 손대지 않는다)
  if (field?.matches?.('[data-qd-feedback-input]')) {
    if (event.isComposing || event.keyCode === 229 || event.repeat) return;
    const current = qdVisibleCurrent();
    if (!current) return;
    if (event.key === 'Enter') {
      event.preventDefault();
      if (!qdState.busy) qdSendFeedback(current);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      qdState.feedbackOpen = '';
      qdState.feedbackText = '';
      qdState.focus = 'reject';
      qdPaint();
    }
    return;
  }
  // 단축키 가드(GA3, CA1)
  if (typeof state === 'undefined' || state.tab !== 'home') return;
  if (typeof workspaceInbox !== 'undefined' && workspaceInbox.open) return;
  if (document.getElementById('overlay')?.children?.length) return;
  if (qdState.busy || event.repeat) return;
  if (event.isComposing || event.keyCode === 229) return;
  if (event.ctrlKey || event.metaKey || event.altKey) return;
  const active = document.activeElement;
  if (active && (['INPUT', 'TEXTAREA', 'SELECT'].includes(active.tagName) || active.isContentEditable)) return;
  const current = qdVisibleCurrent();
  if (!current) return;
  const key = event.key;
  if (key === 'y' || key === 'Y') {
    if (current.multiChoice) return;
    event.preventDefault();
    void qdDecide(current, 'approve');
  } else if (key === 'n' || key === 'N') {
    event.preventDefault();
    qdReject(current);
  } else if (key === 's' || key === 'S') {
    event.preventDefault();
    qdSnooze(current);
  } else if (key === 'ArrowLeft') {
    event.preventDefault();
    qdMove(-1);
  } else if (key === 'ArrowRight') {
    event.preventDefault();
    qdMove(1);
  }
});
