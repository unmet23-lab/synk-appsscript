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
  busyKey: '',
  filter: 'all',
  collapsed: false,
  index: 0,
  doneCount: 0,
  feedbackOpen: '',
  feedbackText: '',
  focus: '',
  live: '',
  sourceTried: new Set(),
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
    busyKey: '',
    filter: 'all',
    collapsed: false,
    index: 0,
    doneCount: 0,
    feedbackOpen: '',
    feedbackText: '',
    focus: '',
    live: '',
    sourceTried: new Set(),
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
// 서버 원본 줄(opsApprovals)과 화면에서 고친 줄(ops-approvals)이 같은 열쇠가 되도록 출처 이름을 맞춰서 만든다.
function qdItemKey(item) {
  return String(item?.key || `${qdSourceOf(item?.source)}:${item?.id || ''}`);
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
// 전체 알약은 머리글의 남은 건수와 같은 서버 합계를 쓴다(받아 둔 묶음이 일부여도 숫자가 어긋나지 않게).
function qdSourceCount(source) {
  if (source === 'all') return qdRemaining();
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
    qdState.error = error?.message || '결재판을 불러오지 못했습니다.';
  } finally {
    if (request === qdState.request) {
      qdState.loading = false;
      qdState.inflight = null;
      if (qdState.queued && identity === qdIdentity()) {
        // 읽는 사이 다시 읽어 달라는 요청이 있었다. 옛 응답 대신 최신 판을 한 번 더 읽는다.
        qdState.queued = false;
        void ensureQuickDecisions({ force: true });
      } else {
        qdState.queued = false;
        qdPaint();
      }
    }
  }
}
// 1분 안에 읽은 판이 있으면 다시 읽지 않는다. 같은 요청이 진행 중이면 그 요청을 함께 기다린다.
function ensureQuickDecisions({ force = false } = {}) {
  qdSyncIdentity();
  if (!qdAllowed()) return Promise.resolve();
  if (qdState.inflight) {
    if (!force) return qdState.inflight;
    qdState.queued = true;
    return qdState.inflight.then(() => qdState.inflight || undefined);
  }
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
const qdBtnBusy = (item, key) => (qdState.busy && qdState.busyKey === `${qdItemKey(item)}:${key}` ? ' aria-busy="true"' : '');
function qdChoices(item) {
  const choices = qdList(item.choices).map(qdObj).map((choice, at) => ({
    index: Number.isSafeInteger(choice.index) ? choice.index : at,
    name: qdText(choice.name || choice.label || choice.title) || `후보 ${at + 1}`,
  }));
  const buttons = choices.map(choice => `<button type="button" class="qd-btn qd-choice" data-qd-choice="${choice.index}" data-qd-focus="choice:${choice.index}"${qdState.busy ? ' disabled' : ''}${qdBtnBusy(item, `choice:${choice.index}`)}>${escape(choice.name)}</button>`).join('');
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
        <button type="button" class="qd-btn qd-btn-primary" data-qd-action="feedback-send" data-qd-focus="feedback-send"${qdState.busy ? ' disabled' : ''}${qdBtnBusy(item, 'feedback-send')}>다시 요청 보내기</button>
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
    : `<button type="button" class="qd-btn qd-btn-primary" data-qd-action="approve" data-qd-focus="approve" data-v6key="Y" aria-keyshortcuts="Y" data-kbd="Y"${busy}${qdBtnBusy(item, 'approve')}>${escape(ok)}</button>`;
  const reject = preview
    ? `<button type="button" class="qd-btn" data-qd-action="reject" data-qd-focus="reject" aria-expanded="${qdState.feedbackOpen === qdItemKey(item)}" data-v6key="N" aria-keyshortcuts="N" data-kbd="N"${busy}${qdBtnBusy(item, 'reject')}>다시 요청</button>`
    : `<button type="button" class="qd-btn" data-qd-action="reject" data-qd-focus="reject" data-v6key="N" aria-keyshortcuts="N" data-kbd="N"${busy}${qdBtnBusy(item, 'reject')}>${escape(no)}</button>`;
  const snooze = `<button type="button" class="qd-btn qd-btn-ghost" data-qd-action="snooze" data-qd-focus="snooze" data-v6key="S" aria-keyshortcuts="S" data-kbd="S"${busy}>나중에</button>`;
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
      return `<div class="qd-line is-error"><span class="qd-sr" id="qd-title">오늘 1분 결재판</span><span class="qd-line-text">${escape(qdText(qdState.error))}</span><button type="button" class="qd-btn qd-btn-ghost" data-qd-action="retry" data-qd-focus="retry">다시 시도</button></div>`;
    }
    return `<div class="qd-line is-loading" aria-busy="true"><span class="qd-line-title" id="qd-title">오늘 1분 결재판</span><span class="qd-skeleton" aria-hidden="true"></span></div>`;
  }
  const remaining = qdRemaining();
  const deck = qdDeck();
  const partial = Boolean(qdState.data?.partial);
  if (!partial && (remaining === 0 || (!qdItems().length && !qdState.data?.hasMore))) {
    return `<div class="qd-line is-done" role="status"><span class="qd-sr" id="qd-title">오늘 1분 결재판</span><span class="qd-done-mark" aria-hidden="true">&#10003;</span><span class="qd-line-text">오늘 결재할 안건을 모두 마쳤습니다.</span></div>`;
  }
  if (partial && !qdItems().length && remaining === 0) {
    return `<div class="qd-line is-error" role="alert"><span class="qd-sr" id="qd-title">오늘 1분 결재판</span><span class="qd-line-text">일부 출처를 읽지 못했습니다.</span><button type="button" class="qd-btn qd-btn-ghost" data-qd-action="retry" data-qd-focus="retry">다시 시도</button></div>`;
  }
  const current = qdCurrent(deck);
  const head = `<header class="qd-head">
      <div class="qd-head-copy">
        <h2 class="qd-title" id="qd-title">오늘 1분 결재판</h2>
        <span class="qd-remaining">남은 ${qdCount(remaining)}건</span>
      </div>
      <div class="qd-head-gauge">${qdGauge(qdState.doneCount, remaining)}</div>
      <button type="button" class="qd-btn qd-btn-ghost qd-toggle" data-qd-action="toggle" data-qd-focus="toggle" aria-expanded="${!qdState.collapsed}"${qdState.collapsed ? '' : ' aria-controls="qd-body"'}>${qdState.collapsed ? '펼치기' : '접기'}</button>
    </header>`;
  if (qdState.collapsed) return head;
  let body;
  if (current) body = qdCard(current, deck);
  else if (qdState.loading) body = `<p class="qd-empty" aria-busy="true">다음 안건을 불러오고 있습니다.</p>`;
  else if (qdState.filter !== 'all' && qdSourceCount(qdState.filter) > 0) body = `<p class="qd-empty">이 출처 안건은 앞에 받은 안건을 끝내면 이어서 보입니다. 원본 화면에서 바로 처리할 수도 있습니다.</p>`;
  else body = `<p class="qd-empty">이 출처에는 남은 안건이 없습니다.</p>`;
  // 판이 있는데 다음 묶음이나 충돌 뒤 다시 읽기가 실패했거나, 일부 출처가 빠졌으면 덱 위에 알리고 새로고침 없이 다시 시도하게 한다.
  const failed = qdState.error && !qdState.loading
    ? `<div class="qd-inline-error" role="alert"><span class="qd-line-text">${escape(qdText(qdState.error))}</span><button type="button" class="qd-btn qd-btn-ghost" data-qd-action="retry" data-qd-focus="retry">다시 시도</button></div>`
    : partial && !qdState.loading
      ? `<div class="qd-inline-error" role="alert"><span class="qd-line-text">일부 출처를 읽지 못했습니다. 빠진 안건이 있을 수 있습니다.</span><button type="button" class="qd-btn qd-btn-ghost" data-qd-action="retry" data-qd-focus="retry">다시 시도</button></div>`
      : '';
  return `${head}
    <div class="qd-body" id="qd-body">
      <p class="qd-sub">결재가 필요한 안건만 모았습니다.</p>
      ${failed}
      ${qdFilters()}
      ${body}
    </div>`;
}
// 알림 영역은 그리기와 따로 둔 고정 노드라서 화면을 다시 그려도 스크린리더가 끝까지 읽는다.
function quickDecisionsHomeHtml() {
  qdSyncIdentity();
  if (!qdAllowed() || !qdRoomFree()) return '';
  void ensureQuickDecisions();
  return `<section id="ws-quick-decisions" class="qd-root" aria-labelledby="qd-title" data-qd-root><div class="qd-inner" data-qd-inner>${qdInner()}</div><p class="qd-sr" role="status" aria-live="polite" data-qd-live></p></section>`;
}
function qdAnnounce(text) {
  qdState.live = String(text || '');
  const node = typeof document !== 'undefined' ? document.querySelector?.('[data-qd-root] [data-qd-live]') : null;
  if (node && node.textContent !== qdState.live) node.textContent = qdState.live;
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
  const host = root.querySelector?.('[data-qd-inner]');
  if (host) host.innerHTML = qdInner();
  else root.innerHTML = qdInner();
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
    // 화면(qdChoices)과 같은 규칙으로 찾는다: index가 없거나 잘못된 후보는 배열 순번을 쓴다.
    const choice = qdList(item.choices).map(qdObj).find((row, at) => (Number.isSafeInteger(row.index) ? row.index : at) === choiceIndex);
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
  if (!request) {
    if (typeof notify === 'function') notify('이 안건은 원본 화면에서 처리해 주세요.');
    return;
  }
  const identity = qdState.identity;
  // 결정 전에 출발한 읽기 응답이 결정 결과를 덮지 않게 무효로 하고, 결정이 끝난 뒤 다시 읽는다.
  const staleLoad = Boolean(qdState.inflight);
  qdState.request += 1;
  qdState.inflight = null;
  qdState.loading = false;
  qdState.queued = false;
  qdState.busy = true;
  const actionKey = decision === 'choose'
    ? `choice:${options.choiceIndex}`
    : decision === 'reject' && options.feedback !== undefined
      ? 'feedback-send'
      : decision === 'approve' ? 'approve' : decision === 'reject' ? 'reject' : '';
  qdState.busyKey = actionKey ? `${qdItemKey(item)}:${actionKey}` : '';
  qdPaint();
  let reload = staleLoad;
  try {
    await api(request[0], request[1]);
    if (identity !== qdIdentity()) return;
    qdDropItem(item);
    qdState.doneCount += 1;
    qdAnnounce('결정을 남겼습니다.');
    qdState.focus = 'approve';
    if (typeof refreshWorkspaceSummary === 'function') void refreshWorkspaceSummary({ force: true, coalesce: true });
  } catch (error) {
    if (identity !== qdIdentity()) return;
    if (typeof notify === 'function') notify(error?.message || '결정을 남기지 못했습니다. 잠시 뒤 다시 해 주세요.');
    if (error?.status === 409 || error?.status === 404) reload = true;
  } finally {
    if (identity === qdIdentity()) {
      qdState.busy = false;
      qdState.busyKey = '';
      const deck = qdDeck();
      if (qdState.index >= deck.length) qdState.index = 0;
      qdPaint();
      // 지금 묶음이나 고른 출처 묶음을 다 끝냈는데 남은 안건이 있으면 바로 다음 묶음을 읽는다(GA7, F2).
      const filterEmptyMore = qdState.filter !== 'all' && !deck.length && qdSourceCount(qdState.filter) > 0;
      if (reload || filterEmptyMore || (!qdItems().length && qdState.data?.hasMore === true)) {
        qdState.sourceTried.clear();
        const activeFilter = qdState.filter;
        void ensureQuickDecisions({ force: true }).then(() => {
          if (filterEmptyMore && activeFilter === qdState.filter) void qdFetchSource(activeFilter);
        });
      }
    }
  }
}
function qdSnooze(item) {
  if (qdState.feedbackOpen === qdItemKey(item)) {
    qdState.feedbackOpen = '';
    qdState.feedbackText = '';
  }
  // 미룬 카드는 덱 맨 뒤로 간다. 마지막 카드를 미뤘으면 같은 카드에 멈추지 않게 맨 앞으로 돌아간다.
  const wasLast = qdState.index >= qdDeck().length - 1;
  qdSnoozeAdd(qdItemKey(item));
  const deck = qdDeck();
  if (wasLast || qdState.index >= deck.length) qdState.index = 0;
  qdAnnounce('나중에 다시 보도록 미뤘습니다.');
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
  if (!text) {
    if (typeof notify === 'function') notify('고칠 점을 한 줄이라도 적어 주세요.');
    qdState.focus = 'feedback';
    qdPaint();
    return;
  }
  void qdDecide(item, 'reject', { feedback: text });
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

// 고른 출처의 카드가 받아 둔 묶음에 없거나 덜 들어왔는데(서버의 출처별 남은 수가 더 많고) 서버에 남은 묶음이 있으면
// 그 출처 카드만 GET /api/ops-quick-decisions?source= 로 받아 지금 묶음에 합친다. 출처마다 한 번만 부른다(무한 요청 방지).
async function qdFetchSource(source) {
  if (source === 'all' || !qdState.data || qdState.sourceTried.has(source)) return;
  if (!QD_BY_SOURCE_KEYS[source]) return;
  const loaded = qdItems().filter(item => item.source === source).length;
  if (!(qdSourceCount(source) > loaded && qdState.data.hasMore === true)) return;
  qdState.sourceTried.add(source);
  const identity = qdState.identity;
  const request = qdState.request;
  try {
    const data = qdObj(await api(`/api/ops-quick-decisions?source=${encodeURIComponent(source)}`));
    if (identity !== qdIdentity() || request !== qdState.request || !qdState.data) return;
    const have = new Set(qdList(qdState.data.items).map(qdItemKey));
    const extra = qdList(data.items).map(qdObj).filter(row => (row.key || row.id) && !have.has(qdItemKey(row)));
    qdState.data.items = [...qdList(qdState.data.items), ...extra];
    if (data.bySource && typeof data.bySource === 'object') qdState.data.bySource = data.bySource;
    if (Number.isFinite(Number(data.totalRemaining))) qdState.data.totalRemaining = Number(data.totalRemaining);
    qdState.data.hasMore = Number(qdState.data.totalRemaining) > qdList(qdState.data.items).length;
    qdPaint();
  } catch (error) {
    if (identity !== qdIdentity()) return;
    if (typeof notify === 'function') notify(error?.message || '이 출처 안건을 불러오지 못했습니다.');
  }
}
// 문서 안에 열린 모달이나 대화상자가 있으면 뒤에 가려진 결재 카드를 단축키로 건드리지 않는다.
function qdModalOpen() {
  if (typeof document === 'undefined') return false;
  if (document.getElementById?.('overlay')?.children?.length) return true;
  if (typeof workspaceInbox !== 'undefined' && workspaceInbox.open) return true;
  const drawer = document.getElementById?.('ws-tools-drawer');
  if (drawer && !drawer.hidden) return true;
  return Boolean(document.querySelector?.('dialog[open], [role="dialog"]:not([hidden]), [role="alertdialog"]:not([hidden]), [aria-modal="true"]:not([hidden])'));
}

/* ── 손 입력 ── */
// 화면에 그려진 카드(data-qd-key)와 지금 계산한 카드가 다르면(예: 자정이 지나 미룬 목록이 비었으나 화면이 안 다시 그려진 상태)
// 보지 않은 다른 안건에 결정을 보내지 않고 화면만 최신 순서로 다시 그린다(F1).
function qdRenderedCurrent(cardEl = null) {
  const root = document.querySelector?.('[data-qd-root]');
  const card = cardEl || root?.querySelector?.('.qd-card');
  if (!card) return null;
  const current = qdCurrent();
  if (!current) return null;
  const renderedKey = card.dataset?.qdKey || '';
  if (renderedKey && qdItemKey(current) !== renderedKey) {
    qdState.index = 0;
    qdState.feedbackOpen = '';
    qdState.feedbackText = '';
    qdPaint();
    if (typeof notify === 'function') notify('카드 순서가 바뀌어 화면을 새로 맞췄습니다. 안건을 확인한 뒤 다시 눌러 주세요.');
    return null;
  }
  return current;
}
function qdVisibleCurrent() {
  if (!qdAllowed() || !qdRoomFree() || !qdState.data || qdState.collapsed) return null;
  return qdRenderedCurrent();
}
document.addEventListener('click', event => {
  const target = event.target?.closest?.('[data-qd-action],[data-qd-filter],[data-qd-choice]');
  if (!target || target.disabled || !target.closest('[data-qd-root]')) return;
  qdSyncIdentity();
  if (!qdAllowed()) return;
  qdAnnounce('');
  if (target.dataset.qdFilter) {
    const next = QD_SOURCES.some(([id]) => id === target.dataset.qdFilter) ? target.dataset.qdFilter : 'all';
    qdState.filter = next;
    qdState.index = 0;
    qdState.feedbackOpen = '';
    qdState.feedbackText = '';
    qdState.focus = `filter:${next}`;
    qdPaint();
    void qdFetchSource(next);
    return;
  }
  const action = target.dataset.qdAction || '';
  if (action === 'retry') {
    qdState.error = '';
    qdState.sourceTried.clear();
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
  const current = qdRenderedCurrent(target.closest('.qd-card'));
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
  // 단축키 가드(GA3, CA1, F6)
  if (event.defaultPrevented) return;
  if (typeof state === 'undefined' || state.tab !== 'home') return;
  if (qdModalOpen()) return;
  if (qdState.busy || event.repeat) return;
  if (event.isComposing || event.keyCode === 229) return;
  if (event.ctrlKey || event.metaKey || event.altKey) return;
  const active = document.activeElement;
  // 동영상과 소리 시안을 조작하는 중에는 방향키와 글쇠가 재생기 몫이다.
  if (active && (['INPUT', 'TEXTAREA', 'SELECT', 'VIDEO', 'AUDIO'].includes(active.tagName) || active.isContentEditable)) return;
  const current = qdVisibleCurrent();
  if (!current) return;
  // 한글 두벌식 상태에서도 같은 자리의 글쇠(KeyY, KeyN, KeyS)를 알아듣는다.
  const key = event.key;
  const code = event.code;
  const is = (letter, keyCode) => key === letter || key === letter.toUpperCase() || code === keyCode;
  if (is('y', 'KeyY')) {
    if (current.multiChoice) return;
    event.preventDefault();
    qdAnnounce('');
    void qdDecide(current, 'approve');
  } else if (is('n', 'KeyN')) {
    event.preventDefault();
    qdAnnounce('');
    qdReject(current);
  } else if (is('s', 'KeyS')) {
    event.preventDefault();
    qdSnooze(current);
  } else if (key === 'ArrowLeft' || key === 'ArrowRight') {
    // 라디오, 탭, 슬라이더, 바탕 고르기 등 화살표를 스스로 쓰는 위젯 안에서는 카드를 넘기지 않는다(F6).
    if (active && active !== document.body && !active.closest?.('[data-qd-root]') && active.closest?.('[role="radiogroup"], [role="tablist"], [role="slider"], .ws-side-foot')) return;
    if (qdDeck().length < 2) return;
    event.preventDefault();
    qdAnnounce('');
    qdMove(key === 'ArrowLeft' ? -1 : 1);
  }
});
// 창이 다시 보이면 자정이 지나 바뀐 미룬 목록이나 1분 지난 안건을 조용히 다시 맞춘다(F1).
document.addEventListener('visibilitychange', () => {
  if (document.hidden || typeof state === 'undefined' || state.tab !== 'home' || !qdAllowed() || !qdRoomFree()) return;
  if (!document.querySelector?.('[data-qd-root]')) return;
  qdPaint();
  void ensureQuickDecisions();
});
