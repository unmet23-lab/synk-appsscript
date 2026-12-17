import { mountRevenue } from './revenue-view.mjs';

// Use the same four minor units as the local ledger and reuse these formatters across rows.
const moneyFormats = new Map(['KRW', 'JPY', 'USD', 'EUR'].map(currency => [
  currency, new Intl.NumberFormat('ko-KR', {style:'currency', currency})
]));
const STATUS_KO = { active: '이용 중', trial: '체험 중', trial_expired: '체험 만료', past_due: '미납', ended: '종료됨' };
const CYCLE_KO = { monthly: '월간', yearly: '연간', quarterly: '분기', once: '1회성' };
const CURRENCY_KO = { KRW: '원화', USD: '달러', JPY: '엔화', EUR: '유로' };
const ERROR_KO = {
  SIGN_IN_REQUIRED: '로그인이 필요합니다. 로그인한 뒤 다시 시도하세요.',
  AUTH_CHANGED: '계정 상태가 변경되었습니다. 계정을 다시 확인하세요.',
  IMPORT_BUSY: '이미 메일 파일을 가져오는 중입니다. 잠시 후 다시 시도하세요.',
  FILE_TOO_LARGE: '파일이 너무 큽니다. 더 작은 메일 파일을 선택하세요.',
  INVALID_FILE: '메일 파일이 아닙니다. 확장자가 .eml인 파일을 선택하세요.',
  FILE_CHANGED: '저장 전에 선택한 파일이 변경되었습니다. 파일을 다시 선택하세요.',
  IMPORT_CONFLICT: '가져오기 작업이 충돌했습니다. 다시 읽은 뒤 재시도하세요.',
  FILE_NOT_FOUND: '선택한 메일 파일을 찾을 수 없습니다. 다시 선택하세요.',
  PERMISSION_DENIED: '파일 읽기 권한이 없습니다. 권한을 확인한 뒤 다시 시도하세요.',
};

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const fmtDate = (v) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}/.test(v.trim()) ? v.trim().slice(0, 10) : typeof v === 'string' ? v.trim() : '');
const errorText = (code) => (code && ERROR_KO[code]) || '요청을 처리하지 못했습니다. 잠시 후 다시 시도하세요.';
const sessionChanged = code => code === 'SIGN_IN_REQUIRED' || code === 'AUTH_CHANGED';

function ownerKey(v) {
  if (!v) return '';
  if (typeof v === 'object') return String(v.id ?? v.userId ?? v.accountId ?? v.ownerId ?? v.email ?? '').trim();
  return String(v).trim();
}

function fmtMoney(minor, currency, signed = false) {
  if (!isNum(minor)) return '금액 미상';
  const formatter = moneyFormats.get(currency);
  if (!formatter) return '통화 미상';
  const amount = currency === 'USD' || currency === 'EUR' ? minor / 100 : minor;
  return (signed && minor > 0 ? '+' : '') + formatter.format(amount);
}

function fmtTotal(t) {
  const code = (typeof t?.currency === 'string' && t.currency.trim().toUpperCase()) || '통화 미상';
  return `${CURRENCY_KO[code] || code} 합계 · 월간 ${fmtMoney(t?.monthlyMinor, code)} · 연간 ${fmtMoney(t?.yearlyMinor, code)}`;
}

function localDay(now) {
  return [now.getFullYear(), String(now.getMonth() + 1).padStart(2, '0'),
    String(now.getDate()).padStart(2, '0')].join('-');
}

function fmtSub(today, s) {
  const svc = (typeof s?.service === 'string' && s.service.trim()) || '서비스 미상';
  const next = fmtDate(s?.nextBillingDate);
  const currentPrice = fmtMoney(s?.amountMinor, s?.currency);
  const recorded = isNum(s?.amountMinor) && moneyFormats.has(s?.currency) ? '기록된 요금 ' + currentPrice : currentPrice;
  let schedule = '';
  let forecast = '';
  if (next) {
    const past = next < today;
    schedule = (past ? '지난 결제 예정일' : '다음 결제일') + ' ' + next;
    if (!past && isNum(s.nextAmountMinor) && moneyFormats.has(s.nextCurrency) &&
        (s.nextAmountMinor !== s.amountMinor || s.nextCurrency !== s.currency)) {
      forecast = '예정 금액 ' + fmtMoney(s.nextAmountMinor, s.nextCurrency);
    }
  } else if (s?.status !== 'ended' && s?.cycle !== 'once') {
    schedule = '다음 결제일 미상';
  }
  return [svc, STATUS_KO[s?.status] || '상태 확인 필요', CYCLE_KO[s?.cycle] || '', recorded, schedule, forecast]
    .filter(Boolean)
    .join(' · ');
}

function isUpcoming(alert) {
  return alert?.type === 'trial_ending' || alert?.type === 'high_renewal';
}

function compareAlerts(a, b) {
  const upcoming = isUpcoming(a);
  if (upcoming !== isUpcoming(b)) return upcoming ? -1 : 1;
  // ISO dates sort lexically. Stable ties retain the ledger's order.
  const first = (upcoming ? a?.dueDate : b?.date) || '';
  const second = (upcoming ? b?.dueDate : a?.date) || '';
  return first < second ? -1 : first > second ? 1 : 0;
}

function fmtAlert(a) {
  const svc = typeof a?.service === 'string' ? a.service.trim() : '';
  const amt = isNum(a?.amountMinor) ? fmtMoney(a.amountMinor, a.currency) : '';
  const delta = isNum(a?.deltaMinor) ? `${fmtMoney(a.deltaMinor, a.currency, true)} 변동` : '';
  const date = fmtDate(a?.date);
  const due = fmtDate(a?.dueDate);
  const when = [date && date !== due && `날짜 ${date}`, due && `예정일 ${due}`].filter(Boolean).join(' / ');
  const days = isNum(a?.daysUntil) ? (a.daysUntil === 0 ? '오늘 예정' : `${a.daysUntil}일 남음`) : '';
  const accts = Array.isArray(a?.accountKeys) && a.accountKeys.length > 0 ? `${a.accountKeys.length}개 계정` : '';
  const rows = {
    price_increase: ['요금 인상', svc || '서비스 미상', amt, delta, when],
    duplicate_accounts: ['중복 계정', svc || '서비스 미상', accts, amt, when],
    double_charge: ['중복 결제', svc || '서비스 미상', amt, when],
    trial_ending: ['체험 종료 임박', svc || '서비스 미상', days, when, amt && `예정 요금 ${amt}`],
    high_renewal: ['고액 갱신 예정', svc || '서비스 미상', amt, days, when],
    refund_review: ['찾지 못한 환불 연결', svc, amt, when, '어느 결제의 환불인지 원래 영수증을 확인하세요'],
  };
  return (rows[a?.type] || ['결제 알림', svc || '서비스 미상', amt, when]).filter(Boolean).join(' · ');
}

export function mountBillingAssistant(host, api) {
  if (!host) return { show() {}, dispose() {} };
  const doc = host.ownerDocument || document;
  if (!host.hasAttribute('data-billing-assistant')) host.setAttribute('data-billing-assistant', '');
  host.setAttribute('role', 'region');
  host.setAttribute('aria-label', '결제 비서');

  const heading = doc.createElement('h3');
  heading.textContent = '결제 비서';
  const guide = doc.createElement('p');
  guide.className = 'billing-guide';
  guide.textContent = '영수증이나 결제 안내 메일(.eml)을 선택한 뒤, 내역을 확인하고 저장하세요.';
  const actions = doc.createElement('div');
  actions.className = 'billing-actions';
  const importBtn = doc.createElement('button');
  importBtn.type = 'button';
  importBtn.className = 'import-mail-button';
  importBtn.textContent = '메일 파일 가져오기';
  const rereadBtn = doc.createElement('button');
  rereadBtn.type = 'button';
  rereadBtn.className = 'reread-button';
  rereadBtn.textContent = '결제 내역 다시 읽기';
  actions.append(importBtn, rereadBtn);

  const statusEl = doc.createElement('p');
  statusEl.className = 'billing-status';
  statusEl.setAttribute('role', 'status');
  statusEl.setAttribute('aria-live', 'polite');
  const detailsEl = doc.createElement('div');
  detailsEl.className = 'billing-details';

  let activeOwner = '';
  let gen = 0;
  let busy = false;
  let disposed = false;
  const win = doc.defaultView;
  const Clock = win?.Date ?? Date;
  let readDay = '';
  let refreshTimer = null;
  let rolloverNotice = '';
  let cursor = null;
  let pendingCheck = null;
  let watchedSession = null;
  let watchGeneration = 0;
  let watchHealthy = false;
  let stopWatching = null;
  let diskHint = false;
  let suspended = false;
  let lastLedgerStatus = '';
  let statusBeforeCheckError = null;
  let revenueHost = null;
  let revenueView = null;

  const hasRevenue = () => Boolean(api && typeof api.revenue === 'function');

  function ensureRevenueView() {
    if (!revenueView && hasRevenue()) {
      revenueHost = doc.createElement('div');
      revenueHost.className = 'revenue-assistant-slot';
      revenueView = mountRevenue(revenueHost, api);
    }
    return revenueView;
  }

  function clearRefreshTimer() {
    if (refreshTimer !== null) win.clearTimeout(refreshTimer);
    refreshTimer = null;
  }

  function suspendSession(code = 'AUTH_CHANGED') {
    // The next manual read must verify the displayed owner and acquire a fresh cursor.
    suspended = true;
    cursor = null;
    syncWatcher();
    clearRefreshTimer();
    detailsEl.replaceChildren();
    revenueView?.clearForAuthChange?.(code || 'AUTH_CHANGED');
  }

  function syncWatcher() {
    const session = activeOwner && !disposed && !doc.hidden && !suspended ? cursor?.session : null;
    if ((session || null) === watchedSession) return;
    const generation = ++watchGeneration;
    watchHealthy = false;
    stopWatching?.();
    stopWatching = null;
    diskHint = false;
    watchedSession = session || null;
    if (session && typeof api.onChanged === 'function') {
      stopWatching = api.onChanged(session, () => {
        if (generation !== watchGeneration || doc.hidden) return;
        diskHint = true;
        if (!busy && pendingCheck !== gen) void checkForUpdates();
      }, available => {
        if (generation !== watchGeneration || doc.hidden || watchHealthy === available) return;
        watchHealthy = available === true;
        scheduleCheck();
      });
    }
  }

  function scheduleCheck() {
    syncWatcher();
    clearRefreshTimer();
    if (!win || disposed || !activeOwner || doc.hidden || suspended) return;
    const now = new Clock();
    const midnight = new Clock(now.getTime());
    midnight.setHours(24, 0, 0, 0);
    const interval = watchHealthy ? 2000 : 500;
    const delay = cursor && typeof api.checkChanges === 'function' ? Math.min(interval, midnight - now) : midnight - now;
    refreshTimer = win.setTimeout(checkForUpdates, delay);
  }

  async function checkForUpdates() {
    scheduleCheck();
    if (!win || disposed || !activeOwner || doc.hidden || suspended || busy) return;
    if (readDay !== localDay(new Clock())) return loadSnapshot(rolloverNotice, cursor);
    if (pendingCheck === gen || !cursor || typeof api.checkChanges !== 'function') return;
    const request = gen;
    diskHint = false;
    pendingCheck = request;
    let res;
    try { res = await api.checkChanges(cursor); }
    catch { res = {ok:false}; }
    if (pendingCheck === request) pendingCheck = null;
    if (request !== gen || disposed || doc.hidden || busy) return;
    if (res?.ok && !res.unchanged) renderSnapshot(res);
    else if (sessionChanged(res?.code)) {
      suspendSession(res?.code);
      statusEl.textContent = errorText(res.code);
    } else if (!res?.ok && statusBeforeCheckError === null) {
      statusBeforeCheckError = statusEl.textContent;
      statusEl.textContent = '새 결제 내역을 확인하지 못했습니다. 다시 확인하고 있습니다.';
    } else if (res?.ok && statusBeforeCheckError !== null) {
      statusEl.textContent = statusBeforeCheckError;
      statusBeforeCheckError = null;
    }
    // A second commit can arrive while the preceding check is in flight.
    if (diskHint && !suspended) queueMicrotask(checkForUpdates);
  }

  const hasBridge = () => Boolean(api && typeof api.snapshot === 'function');
  const setBusy = (next, notice = '', {skipRollover = false} = {}) => {
    busy = next;
    if (!busy && diskHint && !suspended) queueMicrotask(checkForUpdates);
    if (next) statusBeforeCheckError = null;
    // The handlers reject repeat activation while the focused button stays in place.
    for (const button of [importBtn, rereadBtn]) {
      if (next) button.setAttribute('aria-disabled', 'true');
      else button.removeAttribute('aria-disabled');
    }
    if (next) host.setAttribute('aria-busy', 'true');
    else host.removeAttribute('aria-busy');
    // A file dialog can span midnight or keep the room hidden until it closes.
    // Carry its outcome through the next day's automatic read for this owner.
    if (!next && activeOwner && readDay !== localDay(new Clock())) {
      if (skipRollover) {
        // Without a sign-in the new day's read would fail the same way, so count the day as read.
        readDay = localDay(new Clock());
        rolloverNotice = '';
      } else {
        rolloverNotice = notice;
        queueMicrotask(checkForUpdates);
      }
    }
  };

  function hideAndClear() {
    gen += 1;
    activeOwner = '';
    cursor = null;
    suspended = false;
    syncWatcher();
    clearRefreshTimer();
    rolloverNotice = '';
    setBusy(false);
    statusEl.textContent = '';
    detailsEl.replaceChildren();
    revenueView?.hideAndClear?.();
    host.replaceChildren();
    host.hidden = true;
  }

  function addSection(title, items, fmt) {
    if (!items.length) return;
    const h4 = doc.createElement('h4');
    h4.textContent = title;
    const ul = doc.createElement('ul');
    for (const item of items) {
      const li = doc.createElement('li');
      li.textContent = fmt(item);
      ul.appendChild(li);
    }
    detailsEl.append(h4, ul);
  }

  async function loadSnapshot(prefix = '', lastCursor = null) {
    const reqGen = ++gen;
    // This read covers earlier disk hints. A commit during the read still
    // schedules a follow-up against the returned revision.
    diskHint = false;
    readDay = localDay(new Clock());
    rolloverNotice = '';
    setBusy(true);
    statusEl.textContent = prefix ? `${prefix} 최신 내역을 불러오는 중…` : '결제 및 구독 내역을 불러오는 중…';
    let res;
    try {
      res = lastCursor && typeof api.checkChanges === 'function' ? await api.checkChanges(lastCursor) : await api.snapshot(activeOwner);
    } catch (err) {
      res = { ok: false, code: err?.code };
    }
    if (disposed || reqGen !== gen) return;
    const signedOut = !res?.ok && sessionChanged(res?.code);
    suspended = signedOut;
    setBusy(false, prefix, {skipRollover: signedOut});
    if (!res?.ok) {
      if (signedOut) suspendSession(res?.code);
      else if (!cursor && res?.retryCursor) cursor = res.retryCursor;
      if (!signedOut && cursor) statusBeforeCheckError = prefix || lastLedgerStatus;
      const msg = errorText(res?.code);
      statusEl.textContent = prefix && prefix !== msg ? `${prefix} ${msg}` : msg;
      scheduleCheck();
      return;
    }
    if (res.unchanged) statusEl.textContent = prefix || lastLedgerStatus;
    else renderSnapshot(res, prefix);
    scheduleCheck();
  }

  function renderSnapshot(res, prefix = '') {
    statusBeforeCheckError = null;
    cursor = res.cursor ?? null;
    detailsEl.replaceChildren();
    const totals = Array.isArray(res.totals) ? res.totals : [];
    const alerts = Array.isArray(res.alerts) ? res.alerts : [];
    const subs = Array.isArray(res.subscriptions) ? res.subscriptions : [];
    lastLedgerStatus = `구독 ${subs.length}건 · 알림 ${alerts.length}건을 불러왔습니다.`;
    if (!totals.length && !alerts.length && !subs.length) {
      lastLedgerStatus = '';
      const empty = doc.createElement('p');
      empty.textContent = '표시할 구독이나 알림이 없습니다.';
      detailsEl.appendChild(empty);
      statusEl.textContent = prefix;
      return;
    }
    addSection('월간·연간 합계', totals, fmtTotal);
    addSection('주의 알림', alerts.slice().sort(compareAlerts), fmtAlert);
    const displayedDay = localDay(new Clock());
    addSection('구독 목록', subs, row => fmtSub(displayedDay, row));
    statusEl.textContent = prefix || lastLedgerStatus;
  }

  async function onImport() {
    if (disposed || busy || !activeOwner) return;
    if (!hasBridge() || typeof api.importMail !== 'function') return hideAndClear();
    const reqGen = ++gen;
    const importCursor = cursor;
    setBusy(true);
    statusEl.textContent = '메일 파일을 확인하고 가져오는 중…';
    let res;
    try {
      res = await api.importMail(importCursor?.session ?? null);
    } catch (err) {
      res = { ok: false, code: err?.code };
    }
    if (disposed || reqGen !== gen) return;
    if (res?.cancelled || res?.code === 'CANCELLED' || res?.code === 'USER_CANCELLED') {
      statusEl.textContent = '메일 파일 가져오기를 취소했습니다.';
      setBusy(false, statusEl.textContent);
      return;
    }
    if (!res?.ok) {
      const signedOut = sessionChanged(res?.code);
      if (signedOut) suspendSession(res?.code);
      statusEl.textContent = errorText(res?.code);
      setBusy(false, statusEl.textContent, {skipRollover: signedOut});
      return;
    }
    const [added, duplicates, ignored] = [res.inserted, res.duplicates, res.ignored].map(n => (isNum(n) ? n : 0));
    // A file with no receipt in it is not a finished import. Say why nothing was added.
    const summary = added === 0 && duplicates === 0 && ignored > 0
      ? `선택한 메일에서 결제 내역을 찾지 못했습니다 (제외 ${ignored}건).`
      : `메일 가져오기 완료 (추가 ${added}건 · 중복 ${duplicates}건 · 제외 ${ignored}건).`;
    await loadSnapshot(summary, importCursor);
  }

  const onReread = () => {
    if (!disposed && !busy && activeOwner && hasBridge()) loadSnapshot('', cursor);
  };

  importBtn.addEventListener('click', onImport);
  rereadBtn.addEventListener('click', onReread);
  doc.addEventListener?.('visibilitychange', checkForUpdates);
  win?.addEventListener('focus', checkForUpdates);
  hideAndClear();

  return {
    show(ownerOrNull) {
      if (disposed) return Promise.resolve();
      const key = ownerKey(ownerOrNull);
      const bridgeOn = hasBridge();
      const revenueOn = hasRevenue();
      if ((!bridgeOn && !revenueOn) || !key) {
        if (!host.hidden || activeOwner) hideAndClear();
        return Promise.resolve();
      }
      if (!host.hidden && activeOwner === key) return Promise.resolve();
      activeOwner = key;
      lastLedgerStatus = '';
      cursor = null;
      suspended = false;
      const rev = revenueOn ? ensureRevenueView() : null;
      if (!revenueOn) revenueView?.hideAndClear?.();
      if (bridgeOn && rev) {
        host.replaceChildren(revenueHost, heading, guide, actions, statusEl, detailsEl);
      } else if (bridgeOn) {
        if (host.firstChild !== heading) host.replaceChildren(heading, guide, actions, statusEl, detailsEl);
      } else if (rev) {
        host.replaceChildren(revenueHost);
      }
      host.hidden = false;
      detailsEl.replaceChildren();
      const revShown = rev ? rev.show(key) : Promise.resolve();
      if (!bridgeOn) return revShown;
      const loaded = loadSnapshot();
      checkForUpdates();
      return loaded;
    },
    /* 오늘 목록의 돈 줄에서 매출 관리 창을 바로 연다. 이 방이 이 회원에게 서 있을 때만 열린다 */
    openRevenue() {
      if (disposed || host.hidden || !activeOwner || typeof revenueView?.open !== 'function') return false;
      void revenueView.open();
      return true;
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      importBtn.removeEventListener('click', onImport);
      rereadBtn.removeEventListener('click', onReread);
      doc.removeEventListener?.('visibilitychange', checkForUpdates);
      win?.removeEventListener('focus', checkForUpdates);
      revenueView?.dispose?.();
      hideAndClear();
    },
  };
}
