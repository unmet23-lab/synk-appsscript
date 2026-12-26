'use strict';
// AI 연료통과 서버 조종석(2026-12-07, 설계_워크스페이스_5대생산성 5절): ?tab=ops-health 개요 맨 위 패널.
// Claude, GPT, Gemini 남은 한도와 만료 임박 무료 크레딧, 24시간 자동화 서버(synk-auto-1)와 32코어 작업 서버(synk-worker-1) 상태를 보고
// 닫힌 7종 원격 명령만 보낸다. 실제 실행은 PC 동기화(tools/워크스페이스조종석동기.js)가 받아 간 뒤에 한다.
// 관리자이고 체험 화면이 아닐 때만 보이고 부른다. 자료는 GET /api/ops-cockpit 한 벌(1분 캐시)이다.
// CSP(style-src 'self') 때문에 인라인 style과 onclick을 쓰지 않는다. 잔여율 막대는 SVG rect의 width 속성으로 그린다.
// 화면 문구에는 가운뎃점과 줄표를 쓰지 않는다. 서버에서 온 글(이미 마스킹됨)도 쉼표로 바꾸고 모두 이스케이프한다.

const OC_REFRESH_MS = 60000;
const OC_POLL_MS = 15000;
const OC_ACTIONS = {
  'auto-check-health': '상태 점검',
  'auto-run-collect': '수집 1회 실행',
  'auto-restart-timers': '타이머 재시작',
  'worker-check-health': '상태 점검',
  'worker-wake': '서버 켜기',
  'worker-stop': '유휴 서버 끄기',
  'refresh-fuel': '연료통 새로고침',
};
const OC_ACTION_TARGET = {
  'auto-check-health': '24시간 자동화 서버',
  'auto-run-collect': '24시간 자동화 서버',
  'auto-restart-timers': '24시간 자동화 서버',
  'worker-check-health': '32코어 작업 서버',
  'worker-wake': '32코어 작업 서버',
  'worker-stop': '32코어 작업 서버',
  'refresh-fuel': 'AI 연료통',
};
const OC_PROVIDERS = [
  ['claude', 'Claude'],
  ['gpt', 'GPT'],
  ['gemini', 'Gemini'],
];
const OC_FUEL_STATUS = { ok: ['정상', 'is-ok'], warn: ['주의', 'is-warn'], low: ['부족', 'is-low'], empty: ['소진', 'is-danger'], error: ['다시 로그인 필요', 'is-danger'] };
const OC_FUEL_ALIASES = {
  ok: 'ok', normal: 'ok', healthy: 'ok', 정상: 'ok',
  warn: 'warn', warning: 'warn', caution: 'warn', 주의: 'warn',
  low: 'low', short: 'low', 부족: 'low',
  empty: 'empty', exhausted: 'empty', depleted: 'empty', 소진: 'empty',
  error: 'error', failed: 'error',
};
const OC_SERVER_STATUS = {
  ok: ['정상', 'is-ok'],
  warn: ['주의', 'is-warn'],
  down: ['응답 없음', 'is-danger'],
  off: ['꺼짐', 'is-muted'],
  unknown: ['확인 전', 'is-muted'],
};
const OC_SERVER_ALIASES = {
  ok: 'ok', online: 'ok', running: 'ok', healthy: 'ok', up: 'ok', active: 'ok', 정상: 'ok',
  warn: 'warn', warning: 'warn', degraded: 'warn', 주의: 'warn',
  down: 'down', offline: 'down', error: 'down', failed: 'down', unreachable: 'down',
  off: 'off', stopped: 'off', terminated: 'off', sleeping: 'off', 꺼짐: 'off',
  idle: 'ok', busy: 'ok', starting: 'warn', stopping: 'warn', unknown: 'unknown',
};
const OC_COMMAND_STATUS = {
  queued: ['대기 중', 'is-wait'],
  running: ['실행 중', 'is-info'],
  done: ['완료', 'is-ok'],
  failed: ['실패', 'is-danger'],
  timed_out: ['시간 초과', 'is-warn'],
  expired: ['만료됨', 'is-muted'],
  cancelled: ['취소됨', 'is-muted'],
};

const ocState = {
  identity: '',
  data: null,
  loading: false,
  inflight: null,
  error: '',
  request: 0,
  loadedAt: 0,
  triedAt: 0,
  busy: '',
  focus: '',
  pollTimer: null,
  queuedForce: false,
};

/* ── 작은 도우미 ── */
const ocList = value => (Array.isArray(value) ? value : []);
const ocObj = value => (value && typeof value === 'object' && !Array.isArray(value) ? value : {});
function ocText(value) {
  return String(value ?? '').replace(/\s*[\u00b7\u2014]\s*/g, ', ').replace(/^,\s*|,\s*$/g, '').trim();
}
function ocEsc(value) {
  return escape(ocText(value));
}
function ocPick(row, ...keys) {
  for (const key of keys) {
    const value = row?.[key];
    if (value !== undefined && value !== null && value !== '') return value;
  }
  return undefined;
}
function ocNum(value) {
  const n = Number(value);
  return value !== undefined && value !== null && value !== '' && Number.isFinite(n) ? n : null;
}
function ocTime(value) {
  const at = Date.parse(String(value || ''));
  if (!Number.isFinite(at)) return '';
  try {
    return new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(at));
  } catch {
    return '';
  }
}
function ocBadge([label, tone]) {
  return `<span class="oc-badge ${tone}">${escape(label)}</span>`;
}
// 막대 옆에 같은 수치와 상태 글자가 있으므로 막대는 보조 그림으로만 둔다(확인 전 값을 0%로 잘못 읽히지 않게).
function ocBar(pct, tone) {
  const width = Math.max(0, Math.min(100, Math.round(pct)));
  return `<svg class="oc-bar ${tone}" viewBox="0 0 100 8" preserveAspectRatio="none" aria-hidden="true" focusable="false"><rect class="oc-bar-track" width="100" height="8" rx="4"/><rect class="oc-bar-fill" width="${width}" height="8" rx="4"/></svg>`;
}

/* ── 권한과 계정 ── */
function ocIdentity() {
  return typeof state !== 'undefined' && state.user ? state.user?.id + ':' + state.user?.role : '';
}
function ocAllowed() {
  return typeof state !== 'undefined' && Boolean(state.user) && typeof isAdmin === 'function' && isAdmin() && !(typeof isDemoMode === 'function' && isDemoMode());
}
function ocClearPoll() {
  if (ocState.pollTimer) {
    clearTimeout(ocState.pollTimer);
    ocState.pollTimer = null;
  }
}
function opsCockpitReset() {
  ocClearPoll();
  Object.assign(ocState, {
    identity: ocIdentity(),
    data: null,
    loading: false,
    inflight: null,
    error: '',
    request: ocState.request + 1,
    loadedAt: 0,
    triedAt: 0,
    busy: '',
    focus: '',
    pollTimer: null,
    queuedForce: false,
  });
}
function ocSyncIdentity() {
  const id = ocIdentity();
  if (ocState.identity !== id) opsCockpitReset();
}

/* ── 자료 ── */
// 서버(ops-cockpit.mjs workspace)는 fuel, servers, syncedAt, generatedAt을 응답 맨 위에 싣는다. 예전 꼴(snapshot 안)도 읽는다.
function ocSnapshot() {
  const data = ocObj(ocState.data);
  return data.snapshot && typeof data.snapshot === 'object' ? ocObj(data.snapshot) : data;
}
function ocCommands() {
  return ocList(ocState.data?.commands).map(ocObj).filter(row => row.id && OC_ACTIONS[row.action])
    .sort((a, b) => String(b.requestedAt || '').localeCompare(String(a.requestedAt || '')));
}
function ocActiveCommand(action) {
  return ocCommands().find(row => row.action === action && (row.status === 'queued' || row.status === 'running')) || null;
}
function ocServer(id) {
  return ocList(ocSnapshot().servers).map(ocObj).find(row => String(ocPick(row, 'id', 'name', 'host') || '') === id) || null;
}
function ocProvider(key) {
  return ocList(ocObj(ocSnapshot().fuel).providers).map(ocObj).find(row => String(ocPick(row, 'provider', 'id', 'key', 'name') || '').toLowerCase() === key) || null;
}
function ocFuelStatus(row, pct) {
  const given = OC_FUEL_ALIASES[String(ocPick(row, 'status', 'level') ?? '').toLowerCase()];
  if (given) return given;
  if (pct === null) return '';
  if (pct <= 0) return 'empty';
  if (pct < 15) return 'low';
  if (pct < 40) return 'warn';
  return 'ok';
}

/* ── 읽기 ── */
async function ocLoad() {
  ocSyncIdentity();
  if (!ocAllowed()) return;
  const request = ++ocState.request;
  const identity = ocState.identity;
  ocState.loading = true;
  ocState.triedAt = Date.now();
  ocPaint();
  try {
    const data = await api('/api/ops-cockpit');
    if (request !== ocState.request || identity !== ocIdentity()) return;
    ocState.data = ocObj(data);
    ocState.loadedAt = Date.now();
    ocState.error = '';
  } catch (error) {
    if (request !== ocState.request || identity !== ocIdentity()) return;
    ocState.error = error?.message || '조종석 상태를 불러오지 못했어요.';
  } finally {
    if (request === ocState.request) {
      ocState.loading = false;
      ocState.inflight = null;
      if (ocState.queuedForce && identity === ocIdentity()) {
        // 읽는 사이 명령을 보내거나 취소했다. 옛 응답 대신 최신 상태를 한 번 더 읽는다.
        ocState.queuedForce = false;
        void ensureOpsCockpit({ force: true });
      } else {
        ocState.queuedForce = false;
        ocPaint();
        ocSchedulePoll();
      }
    }
  }
}
function ensureOpsCockpit({ force = false } = {}) {
  ocSyncIdentity();
  if (!ocAllowed()) return Promise.resolve();
  if (ocState.inflight) {
    if (!force) return ocState.inflight;
    ocState.queuedForce = true;
    return ocState.inflight.then(() => ocState.inflight || undefined);
  }
  const now = Date.now();
  if (!force) {
    if (ocState.data && now - ocState.loadedAt < OC_REFRESH_MS) return Promise.resolve();
    if (!ocState.data && ocState.error && now - ocState.triedAt < OC_REFRESH_MS) return Promise.resolve();
  }
  const identity = ocState.identity;
  ocState.inflight = new Promise(resolve => {
    queueMicrotask(() => {
      if (identity !== ocIdentity()) {
        resolve();
        return;
      }
      ocLoad().then(resolve, resolve);
    });
  });
  return ocState.inflight;
}
// 대기 중이거나 실행 중인 명령이 있고 조종석이 화면에 있으면 15초 뒤 조용히 다시 읽어 결과를 맞춘다.
function ocSchedulePoll() {
  ocClearPoll();
  if (!ocAllowed() || typeof state === 'undefined' || state.tab !== 'ops-health') return;
  if (!ocCommands().some(row => row.status === 'queued' || row.status === 'running')) return;
  const identity = ocState.identity;
  ocState.pollTimer = setTimeout(() => {
    ocState.pollTimer = null;
    if (identity !== ocIdentity() || state.tab !== 'ops-health' || document.hidden) return;
    if (!document.querySelector?.('[data-oc-root]')) return;
    void ensureOpsCockpit({ force: true });
  }, OC_POLL_MS);
}
// 1분 캐시 때문에 다시 읽지 않고 돌아온 경우에도, 대기나 실행 중인 명령이 있으면 15초 확인을 다시 건다.
function ocResumePoll() {
  if (ocState.inflight || ocState.pollTimer || !ocState.data) return;
  ocSchedulePoll();
}

/* ── 그리기 ── */
function ocActionButton(action, extraClass = '') {
  const active = ocActiveCommand(action);
  const disabled = Boolean(active) || Boolean(ocState.busy);
  const progress = active ? ocBadge(OC_COMMAND_STATUS[active.status]) : '';
  return `<span class="oc-action">
      <button type="button" class="oc-btn${extraClass}" data-oc-action="command" data-oc-command="${escape(action)}" data-oc-focus="command:${escape(action)}"${disabled ? ' disabled' : ''}${ocState.busy === action ? ' aria-busy="true"' : ''}>${escape(OC_ACTIONS[action])}</button>
      ${progress}
    </span>`;
}
function ocFuelCard([key, name]) {
  const row = ocProvider(key);
  if (!row) {
    return `<article class="oc-fuel-card is-empty"><div class="oc-card-head"><h4>${escape(name)}</h4>${ocBadge(['확인 전', 'is-muted'])}</div><p class="oc-muted">아직 PC에서 올린 값이 없어요.</p></article>`;
  }
  const accounts = ocNum(ocPick(row, 'totalAccounts', 'accounts', 'accountCount', 'count'));
  const activeAccounts = ocNum(ocPick(row, 'activeAccounts'));
  const pct = ocNum(ocPick(row, 'activeRemainingPct', 'remainingPct', 'remaining', 'pct'));
  const status = ocFuelStatus(row, pct);
  const badge = status ? OC_FUEL_STATUS[status] : ['확인 전', 'is-muted'];
  const rawLabel = ocText(ocPick(row, 'note', 'plan')) || '';
  const redundantCount = accounts !== null && activeAccounts !== null && rawLabel === `구독 ${Math.max(0, Math.floor(accounts))}개 중 ${Math.max(0, Math.floor(activeAccounts))}개 사용 가능`;
  const label = redundantCount ? '' : rawLabel;
  const reset = ocTime(ocPick(row, 'resetsAt', 'resetAt'));
  const meta = accounts !== null
    ? (activeAccounts !== null
      ? `계정 ${Math.max(0, Math.floor(accounts)).toLocaleString('ko-KR')}개 중 ${Math.max(0, Math.floor(activeAccounts)).toLocaleString('ko-KR')}개 사용 가능`
      : `계정 ${Math.max(0, Math.floor(accounts)).toLocaleString('ko-KR')}개`)
    : '계정 수 확인 전';
  return `<article class="oc-fuel-card">
      <div class="oc-card-head"><h4>${escape(name)}</h4>${ocBadge(badge)}</div>
      <p class="oc-fuel-meta">${escape(meta)}</p>
      <div class="oc-fuel-gauge">
        ${ocBar(pct ?? 0, `is-${status || 'unknown'}`)}
        <span class="oc-fuel-pct">${pct !== null ? `${Math.max(0, Math.min(100, Math.round(pct)))}%` : '확인 전'}</span>
      </div>
      ${label ? `<p class="oc-muted">${escape(label)}</p>` : ''}
      ${reset ? `<p class="oc-muted">${escape(reset)} 다시 채워져요</p>` : ''}
    </article>`;
}
function ocCredits() {
  const credits = ocList(ocObj(ocSnapshot().fuel).expiringCredits).map(ocObj).slice(0, 24);
  const pills = credits.map((row, at) => {
    const alias = ocText(ocPick(row, 'alias', 'label', 'name')) || `무료 크레딧 #${at + 1}`;
    const days = ocNum(ocPick(row, 'daysLeft', 'dDay', 'days'));
    const tone = days === null ? '' : days <= 3 ? ' is-urgent' : days <= 7 ? ' is-soon' : '';
    return `<li class="oc-credit${tone}"><span class="oc-credit-name">${escape(alias)}</span>${days !== null ? `<b class="oc-dday">D-${Math.max(0, Math.floor(days))}</b>` : ''}</li>`;
  });
  return `<div class="oc-credits">
      <h4 class="oc-sub-title">만료 임박 무료 크레딧</h4>
      ${pills.length ? `<ul class="oc-credit-list">${pills.join('')}</ul>` : '<p class="oc-muted">곧 끝나는 무료 크레딧이 없어요.</p>'}
    </div>`;
}
function ocServerStatus(row) {
  if (!row) return OC_SERVER_STATUS.unknown;
  const key = OC_SERVER_ALIASES[String(ocPick(row, 'status', 'state') ?? '').toLowerCase()] || 'unknown';
  return OC_SERVER_STATUS[key];
}
function ocAutoCard() {
  const row = ocServer('synk-auto-1');
  // 서버는 타이머를 [{ name, state, lastRunAt, nextRunAt }] 목록으로 싣는다. 목록이 비어 있으면 0/0개 대신 확인 시각과 요약만 보여 준다.
  const timers = Array.isArray(row?.timers) && row.timers.length ? row.timers.map(ocObj) : null;
  const active = timers ? timers.filter(t => /^(active|running|waiting|ok|enabled)$/i.test(String(t.state || ''))).length : ocNum(ocPick(row, 'timersActive', 'activeTimers'));
  const total = timers ? timers.length : ocNum(ocPick(row, 'timersTotal', 'totalTimers'));
  const checked = ocTime(ocPick(row, 'checkedAt', 'lastCheckedAt', 'updatedAt'));
  const note = ocText(ocPick(row, 'message', 'summary', 'note'));
  return `<article class="oc-server">
      <div class="oc-card-head"><h4>24시간 자동화 서버 (synk-auto-1)</h4>${ocBadge(ocServerStatus(row))}</div>
      <dl class="oc-facts">
        ${active !== null ? `<div><dt>타이머 가동</dt><dd>${Math.floor(active)}${total !== null ? ` / ${Math.floor(total)}` : ''}개</dd></div>` : ''}
        <div><dt>최근 확인</dt><dd>${checked ? escape(checked) : '확인 전'}</dd></div>
      </dl>
      ${note ? `<p class="oc-muted">${escape(note)}</p>` : ''}
      <div class="oc-actions">${ocActionButton('auto-check-health')}${ocActionButton('auto-run-collect')}${ocActionButton('auto-restart-timers')}</div>
    </article>`;
}
function ocWorkerCard() {
  const row = ocServer('synk-worker-1');
  const slots = ocNum(ocPick(row, 'slotsBusy', 'activeSlots', 'slotsActive', 'busySlots'));
  const total = ocNum(ocPick(row, 'totalSlots', 'slotsTotal')) ?? 8;
  const keep = ocTime(ocPick(row, 'keepAliveUntil', 'keepUntil', 'keepAlive'));
  const checked = ocTime(ocPick(row, 'checkedAt', 'lastCheckedAt', 'updatedAt'));
  const note = ocText(ocPick(row, 'message', 'summary', 'note'));
  const pct = slots !== null && total > 0 ? (slots / total) * 100 : 0;
  return `<article class="oc-server">
      <div class="oc-card-head"><h4>32코어 작업 서버 (synk-worker-1)</h4>${ocBadge(ocServerStatus(row))}</div>
      <div class="oc-slot-line">
        <span class="oc-slot-text">${slots !== null ? `${Math.floor(slots)} / ${Math.floor(total)} 슬롯 사용 중` : '슬롯 확인 전'}</span>
        ${ocBar(pct, 'is-slots')}
      </div>
      <dl class="oc-facts">
        <div><dt>상시 유지 기한</dt><dd>${keep ? escape(keep) : '없음'}</dd></div>
        <div><dt>최근 확인</dt><dd>${checked ? escape(checked) : '확인 전'}</dd></div>
      </dl>
      ${note ? `<p class="oc-muted">${escape(note)}</p>` : ''}
      <div class="oc-actions">${ocActionButton('worker-check-health')}${ocActionButton('worker-wake')}${ocActionButton('worker-stop', ' oc-btn-caution')}</div>
    </article>`;
}
function ocHistory() {
  const rows = ocCommands().slice(0, 10);
  if (!rows.length) return '<p class="oc-muted oc-history-empty">아직 보낸 원격 명령이 없어요.</p>';
  return `<ol class="oc-history">${rows.map(row => {
    const status = OC_COMMAND_STATUS[row.status] || ['확인 중', 'is-muted'];
    const canCancel = row.status === 'queued' && !row.dispatchedAt;
    const result = ocText(row.resultSummary);
    const error = ocText(row.errorSummary);
    const at = ocTime(row.finishedAt || row.startedAt || row.requestedAt);
    return `<li class="oc-history-row">
        <div class="oc-history-main">
          ${ocBadge(status)}
          <span class="oc-history-title">${escape(OC_ACTION_TARGET[row.action])}, ${escape(OC_ACTIONS[row.action])}</span>
          ${at ? `<span class="oc-history-time">${escape(at)}</span>` : ''}
          ${canCancel ? `<button type="button" class="oc-btn oc-btn-ghost oc-btn-small" data-oc-action="cancel" data-oc-id="${escape(row.id)}" data-oc-focus="cancel:${escape(row.id)}"${ocState.busy ? ' disabled' : ''}${ocState.busy === `cancel:${row.id}` ? ' aria-busy="true"' : ''}>취소</button>` : ''}
        </div>
        ${result ? `<p class="oc-history-note">${escape(result)}</p>` : ''}
        ${error ? `<p class="oc-history-note is-error">${escape(error)}</p>` : ''}
      </li>`;
  }).join('')}</ol>`;
}
function ocInner() {
  const snapshot = ocSnapshot();
  const synced = ocTime(snapshot.syncedAt || snapshot.generatedAt);
  const stale = Boolean(ocState.data?.stale);
  const head = `<header class="oc-head">
      <div class="oc-head-copy">
        <h2 id="oc-title">AI 연료통과 서버 조종석</h2>
        <p class="oc-desc">구독 한도와 만료 임박 크레딧, 24시간 자동화 서버와 32코어 작업 서버를 한곳에서 제어해요.</p>
      </div>
      <div class="oc-head-side">
        <span class="oc-sync">${synced ? `마지막 PC 동기화 ${escape(synced)}` : '아직 PC 동기화 기록이 없어요'}</span>
        ${stale ? ocBadge(['1시간 넘게 동기화 없음', 'is-warn']) : ''}
        ${ocActionButton('refresh-fuel')}
      </div>
    </header>`;
  if (!ocState.data) {
    if (ocState.error) return `${head}<div class="oc-empty is-error" role="alert"><p>${ocEsc(ocState.error)}</p><button type="button" class="oc-btn" data-oc-action="reload" data-oc-focus="reload">다시 시도</button></div>`;
    return `${head}<div class="oc-empty" aria-busy="true"><p>조종석 상태를 불러오고 있어요.</p></div>`;
  }
  return `${head}
    ${ocState.error ? `<p class="oc-inline-error" role="alert">${ocEsc(ocState.error)}</p>` : ''}
    <div class="oc-grid">
      <section class="oc-panel" aria-labelledby="oc-fuel-title">
        <h3 class="oc-panel-title" id="oc-fuel-title">AI 연료통</h3>
        <div class="oc-fuel-grid">${OC_PROVIDERS.map(ocFuelCard).join('')}</div>
        ${ocCredits()}
      </section>
      <section class="oc-panel" aria-labelledby="oc-server-title">
        <h3 class="oc-panel-title" id="oc-server-title">24시간, 32코어 서버 조종석</h3>
        <div class="oc-server-grid">${ocAutoCard()}${ocWorkerCard()}</div>
      </section>
    </div>
    <section class="oc-panel oc-history-panel" aria-labelledby="oc-history-title">
      <h3 class="oc-panel-title" id="oc-history-title">최근 원격 제어 기록</h3>
      ${ocHistory()}
    </section>`;
}
function opsCockpitPanelHtml() {
  ocSyncIdentity();
  if (!ocAllowed()) return '';
  void ensureOpsCockpit();
  ocResumePoll();
  return `<section class="ops-cockpit" aria-labelledby="oc-title" data-oc-root>${ocInner()}</section>`;
}
function ocPaint() {
  const root = typeof document !== 'undefined' ? document.querySelector?.('[data-oc-root]') : null;
  if (!root) return;
  if (!ocAllowed()) {
    root.innerHTML = '';
    return;
  }
  const active = document.activeElement;
  const activeKey = root.contains?.(active) ? active?.dataset?.ocFocus || '' : '';
  root.innerHTML = ocInner();
  const want = ocState.focus || activeKey;
  ocState.focus = '';
  if (!want) return;
  ocFocusKey(root, want);
}
function ocFocusSelector(key) {
  const safe = typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(key) : key.replace(/["\\]/g, '');
  return `[data-oc-focus="${safe}"]`;
}
// 초점 자리를 찾는다. 「cancelled:<명령>」은 취소를 마친 뒤의 자리로, 기록에 남은 다른 취소 단추나 그 명령 단추로 돌아간다.
function ocFocusKey(root, want) {
  let target = null;
  if (want.startsWith('cancelled:')) {
    target = root.querySelector('.oc-history-panel [data-oc-action="cancel"]:not(:disabled)')
      || root.querySelector(ocFocusSelector(`command:${want.slice('cancelled:'.length)}`));
  } else target = root.querySelector(ocFocusSelector(want));
  if (!target) return;
  // 방금 누른 단추가 진행 중이라 잠겼으면 같은 패널의 첫 단추로 손을 둔다.
  const focusable = target.disabled
    ? target.closest?.('.oc-server, .oc-panel, .oc-head')?.querySelector?.('.oc-btn:not(:disabled)') || root.querySelector('.oc-btn:not(:disabled)')
    : target;
  focusable?.focus?.({ preventScroll: true });
}

/* ── 쓰기 ── */
// 초점은 잠금이 풀리고 새 상태를 읽은 뒤에 돌린다. 그 사이 사용자가 다른 곳으로 옮겼으면 건드리지 않는다.
function ocFocusAfter(key) {
  if (!key || typeof document === 'undefined') return;
  const root = document.querySelector?.('[data-oc-root]');
  if (!root) return;
  const active = document.activeElement;
  if (active && active !== document.body && !root.contains?.(active)) return;
  ocFocusKey(root, key);
}
async function ocWrite(busyKey, path, body, success, pendingFocus) {
  if (ocState.busy || !ocAllowed()) return;
  const identity = ocState.identity;
  const origin = typeof document !== 'undefined' ? document.activeElement?.dataset?.ocFocus || '' : '';
  const focusKey = pendingFocus || origin;
  ocState.busy = busyKey;
  ocPaint();
  try {
    await api(path, body);
    if (identity !== ocIdentity()) return;
    if (success && typeof notify === 'function') notify(success);
  } catch (error) {
    if (identity !== ocIdentity()) return;
    if (typeof notify === 'function') notify(error?.message || '명령을 보내지 못했어요. 잠시 뒤 다시 해 주세요.');
  } finally {
    if (identity === ocIdentity()) {
      ocState.busy = '';
      ocPaint();
      void ensureOpsCockpit({ force: true }).then(() => {
        if (identity === ocIdentity()) ocFocusAfter(focusKey);
      });
    }
  }
}

/* ── 손 입력 ── */
document.addEventListener('click', event => {
  const target = event.target?.closest?.('[data-oc-action]');
  if (!target || target.disabled || !target.closest('[data-oc-root]')) return;
  ocSyncIdentity();
  if (!ocAllowed()) return;
  const action = target.dataset.ocAction;
  if (action === 'reload') {
    ocState.error = '';
    ocState.focus = 'reload';
    void ensureOpsCockpit({ force: true });
    return;
  }
  if (action === 'command') {
    const command = target.dataset.ocCommand;
    if (!Object.hasOwn(OC_ACTIONS, command) || ocActiveCommand(command)) return;
    void ocWrite(command, '/api/ops-cockpit/command', { action: command }, `${OC_ACTION_TARGET[command]}에 「${OC_ACTIONS[command]}」 명령을 보냈어요. 다음 PC 동기화에서 실행돼요.`, `command:${command}`);
    return;
  }
  if (action === 'cancel') {
    const row = ocCommands().find(item => item.id === target.dataset.ocId);
    if (!row || row.status !== 'queued' || row.dispatchedAt) return;
    void ocWrite(`cancel:${row.id}`, '/api/ops-cockpit/command/cancel', { id: row.id }, '명령을 취소했어요.', `cancelled:${row.action}`);
  }
});
// 창이 다시 보이면 운영 현황 탭에서 1분보다 오래된 상태를 조용히 다시 읽는다.
document.addEventListener('visibilitychange', () => {
  if (document.hidden || typeof state === 'undefined' || state.tab !== 'ops-health' || !ocAllowed()) return;
  if (!document.querySelector?.('[data-oc-root]')) return;
  void ensureOpsCockpit();
  ocResumePoll();
});
