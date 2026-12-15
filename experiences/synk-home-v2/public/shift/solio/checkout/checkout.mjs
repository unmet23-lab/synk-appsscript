const TICKET_REGEX = /^solio_[a-f0-9]{32}\.[a-f0-9]{64}$/;

const initialHash = window.location.hash;
let memoryTicket = initialHash.startsWith('#') ? initialHash.slice(1) : '';
window.history.replaceState(null, '', window.location.pathname);

const CHECKOUT_API_URL = 'https://workspace.synk.im/api/store/solio-starter/checkout';
const PORTONE_SDK_URL = 'https://cdn.portone.io/v2/browser-sdk.js';
const EXPECTED_ORDER_NAME = '솔리오 AI 업무 환경 세팅';
const EXPECTED_AMOUNT = 490000;
const EXPECTED_CURRENCY = 'KRW';
const EXPECTED_PAY_METHOD = 'CARD';
const API_TIMEOUT_MS = 15000;
const SDK_TIMEOUT_MS = 15000;
const MAX_VALIDITY_MS = 15 * 60 * 1000;

const COPY = Object.freeze({
  product: '솔리오 AI 업무 환경 세팅은 490,000원 일회성 결제 상품이며 별도 구독이나 월 결제가 없습니다. 로그인한 사업 정보 화면에서 바로 신청할 수 있습니다.',
  scope: '업종과 상품에 맞춘 5가지 사업 정보 초기 설정, 최근 공고 일부 확인과 손익 계산, 신청 초안과 기기 내 저장, 공고 검토용 맞춤 업무 지침과 준비 목록을 제공합니다. 다시 쓸 수 있는 업무 자료 복사와 첫날, 7일, 30일 방문 시 셀프 점검도 포함됩니다. 제공 내용은 앱에서 텍스트로 복사해 바로 활용할 수 있으며 실제 파일 제공이나 별도 구독은 없습니다.',
  preserve: '기존 무료 정보와 공고 대조 기능, 독자 혜택은 그대로 유지됩니다. 기존에 입력한 정보는 덮어쓰지 않습니다.',
  account: '기기별 정보는 이 PC에만 저장되고 결제는 로그인한 계정에 연결됩니다.',
  excluded: '실제 파일 제공, 별도 구독, 자동 접수, 심사 결과 보장, 외부 AI 사용료, 별도 연동 작업, 지속 대행은 제공하지 않습니다.',
  sales_closed: '현재 정식 판매가 열려 있지 않아 실제 결제를 진행할 수 없습니다.',
  test_only: '테스트 전용 화면입니다. 실제 결제는 이루어지지 않습니다.',
  consent: '결제 전 제공 범위와 이용, 취소, 환불 안내를 모두 확인했으며 이에 동의합니다.',
  delayed: '결제 연결이 지연되고 있습니다. 잠시 후 다시 확인해 주세요.',
  declined: '결제창이 닫혔거나 결제사 오류 응답이 전달되었습니다. 브라우저 응답만으로는 승인 여부를 확정할 수 없으니 SYNK 앱의 사업 정보 화면에서 재조회해 상태를 확인해 주세요. 다시 결제해야 하는 경우에는 앱에서 재조회 후 다시 동의해 결제창을 새로 열어 주세요.',
  checked: '결제 상태 점검이 완료되었습니다. 화면 안내에 따라 진행해 주세요.',
  canceled: '취소되었거나 부분 취소된 결제 내역이 있어 다시 구매할 수 없습니다.',
  completed: '솔리오 AI 업무 환경 세팅 결제가 이미 완료되었습니다. SYNK 앱의 사업 정보 화면에서 제공 내용을 확인해 주세요.',
  requery: '결제 결과가 바로 보이지 않으면 앱에서 재조회를 눌러 최신 상태를 확인해 주세요.',
  aftercare: '제공 내용은 별도 파일이 아니라 앱에서 텍스트로 복사해 다시 쓸 수 있습니다. 적용 후 앱 내 첫날, 7일, 30일 셀프 점검으로 사후 관리를 이어가 주세요.',
});

let phase = 'boot';
let isSubmitting = false;
let paymentConfig = null;
let isTestChannel = false;
let deadlineWallMs = 0;
let startPerfMs = 0;
let grantedValidityMs = 0;
let expiryTimeoutId = 0;
let countdownIntervalId = 0;

function nowPerf() {
  return typeof performance !== 'undefined' && typeof performance.now === 'function'
    ? performance.now()
    : Date.now();
}

function isCleanToken(value) {
  if (typeof value !== 'string') return false;
  if (value.length === 0 || value.length > 200) return false;
  if (value.trim() !== value) return false;
  return (
    !value.includes(' ') &&
    !value.includes('\t') &&
    !value.includes('\n') &&
    !value.includes('\r')
  );
}

function extractValidityMs(data) {
  if (
    !data ||
    typeof data.remainingMs !== 'number' ||
    !Number.isFinite(data.remainingMs) ||
    data.remainingMs < 1 ||
    data.remainingMs > MAX_VALIDITY_MS
  ) {
    return null;
  }
  return Math.floor(data.remainingMs);
}

function getRemainingMs() {
  if (grantedValidityMs <= 0 || deadlineWallMs <= 0) return 0;
  const wallLeft = deadlineWallMs - Date.now();
  const perfLeft = grantedValidityMs - (nowPerf() - startPerfMs);
  return Math.max(0, Math.min(wallLeft, perfLeft));
}

function formatRemaining(ms) {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const min = String(Math.floor(totalSec / 60)).padStart(2, '0');
  const sec = String(totalSec % 60).padStart(2, '0');
  return `유효시간 ${min}:${sec}`;
}

function clearTimers() {
  if (expiryTimeoutId) {
    window.clearTimeout(expiryTimeoutId);
    expiryTimeoutId = 0;
  }
  if (countdownIntervalId) {
    window.clearInterval(countdownIntervalId);
    countdownIntervalId = 0;
  }
}

function classifyServerFailure(status, data) {
  let tag = '';
  if (data && typeof data === 'object' && !Array.isArray(data)) {
    if (data.salesClosed === true) {
      return `${COPY.sales_closed} SYNK 앱의 사업 정보 화면에서 안내를 확인해 주세요.`;
    }
    const rawCode = [
      typeof data.code === 'string' ? data.code : '',
      typeof data.reason === 'string' ? data.reason : '',
      typeof data.status === 'string' ? data.status : '',
      typeof data.error === 'string' ? data.error : '',
    ]
      .join(' ')
      .trim()
      .toLowerCase();
    tag = rawCode;
  }

  if (/\b(sales_closed|sale_closed|closed)\b/.test(tag)) {
    return `${COPY.sales_closed} SYNK 앱의 사업 정보 화면에서 안내를 확인해 주세요.`;
  }
  if (/\b((order|payment)_)?(partial(ly)?_)?cancel(l)?ed\b/.test(tag)) {
    return `${COPY.canceled} SYNK 앱의 사업 정보 화면에서 안내를 확인해 주세요.`;
  }
  if (/\b(completed|paid|already_paid|already_completed)\b/.test(tag)) {
    return `${COPY.completed} ${COPY.requery}`;
  }
  if (/\b(expired|ticket_expired)\b/.test(tag) || status === 410) {
    return `결제 연결 유효시간 15분이 지났습니다. SYNK 앱의 사업 정보 화면에서 재조회한 뒤 다시 동의해 결제창을 새로 열어 주세요. ${COPY.requery}`;
  }
  if (status >= 500 || status === 408 || status === 429) {
    return `${COPY.delayed} SYNK 앱의 사업 정보 화면에서 재조회한 뒤 결제창을 다시 열어 주세요.`;
  }
  return `유효하지 않거나 만료된 결제 연결입니다. SYNK 앱의 사업 정보 화면에서 재조회한 뒤 다시 동의해 결제창을 새로 열어 주세요. ${COPY.requery}`;
}

function loadPortOneSdk() {
  return new Promise((resolve, reject) => {
    const existing = document.querySelector(`script[src="${PORTONE_SDK_URL}"]`);
    const script = existing || document.createElement('script');

    let settled = false;
    const timeoutId = window.setTimeout(() => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new Error('SDK_TIMEOUT'));
    }, SDK_TIMEOUT_MS);

    function cleanup() {
      window.clearTimeout(timeoutId);
      script.removeEventListener('load', onLoad);
      script.removeEventListener('error', onError);
    }

    function onLoad() {
      if (settled) return;
      settled = true;
      cleanup();
      if (window.PortOne && typeof window.PortOne.requestPayment === 'function') {
        resolve(window.PortOne);
      } else {
        reject(new Error('SDK_UNAVAILABLE'));
      }
    }

    function onError() {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new Error('SDK_ERROR'));
    }

    script.addEventListener('load', onLoad);
    script.addEventListener('error', onError);

    if (!existing) {
      script.src = PORTONE_SDK_URL;
      script.async = true;
      script.referrerPolicy = 'no-referrer';
      document.head.appendChild(script);
    }

    if (window.PortOne && typeof window.PortOne.requestPayment === 'function') {
      settled = true;
      cleanup();
      resolve(window.PortOne);
    }
  });
}

function runCheckout() {
  const agreeEl = document.getElementById('agree');
  const payEl = document.getElementById('pay');
  const statusEl = document.getElementById('status');
  const testBannerEl = document.getElementById('test-banner');
  const modeBadgeEl = document.getElementById('mode-badge');
  const timerBadgeEl = document.getElementById('timer-badge');
  const payModeNoteEl = document.getElementById('pay-mode-note');

  if (!agreeEl || !payEl || !statusEl) {
    return;
  }

  function setStatus(text, tone = 'neutral') {
    statusEl.textContent = text;
    statusEl.dataset.tone = tone;
  }

  function setModeBadge(text, mode) {
    if (!modeBadgeEl) return;
    modeBadgeEl.textContent = text;
    modeBadgeEl.dataset.mode = mode;
  }

  function syncControls() {
    const canInteract =
      phase === 'ready' &&
      !isSubmitting &&
      paymentConfig !== null &&
      getRemainingMs() > 0;
    agreeEl.disabled = !canInteract;
    payEl.disabled = !(canInteract && agreeEl.checked);
  }

  function expireSession() {
    if (isSubmitting || phase === 'submitting' || phase === 'finished') {
      clearTimers();
      return;
    }
    clearTimers();
    phase = 'expired';
    paymentConfig = null;
    agreeEl.checked = false;
    agreeEl.disabled = true;
    payEl.disabled = true;
    payEl.removeAttribute('aria-busy');
    if (timerBadgeEl) {
      timerBadgeEl.hidden = false;
      timerBadgeEl.dataset.expired = 'true';
      timerBadgeEl.textContent = '유효시간 만료';
    }
    setStatus(
      `결제 연결 유효시간 15분이 만료되었습니다. SYNK 앱의 사업 정보 화면에서 재조회한 뒤 다시 동의해 결제창을 새로 열어 주세요. ${COPY.requery}`,
      'error'
    );
  }

  function startValidityTimers(validityMs) {
    clearTimers();
    grantedValidityMs = validityMs;
    startPerfMs = nowPerf();
    deadlineWallMs = Date.now() + validityMs;

    if (timerBadgeEl) {
      timerBadgeEl.hidden = false;
      delete timerBadgeEl.dataset.expired;
      timerBadgeEl.textContent = formatRemaining(validityMs);
    }

    expiryTimeoutId = window.setTimeout(() => {
      if (isSubmitting || phase === 'submitting' || phase === 'finished') {
        clearTimers();
        return;
      }
      expireSession();
    }, validityMs);

    countdownIntervalId = window.setInterval(() => {
      if (isSubmitting || phase === 'submitting' || phase === 'finished') {
        clearTimers();
        return;
      }
      const left = getRemainingMs();
      if (left <= 0) {
        expireSession();
        return;
      }
      if (timerBadgeEl) {
        timerBadgeEl.textContent = formatRemaining(left);
      }
    }, 1000);
  }

  agreeEl.disabled = true;
  agreeEl.checked = false;
  payEl.disabled = true;

  agreeEl.addEventListener('change', () => {
    if (phase === 'ready' && getRemainingMs() <= 0) {
      expireSession();
      return;
    }
    syncControls();
  });

  payEl.addEventListener('click', async () => {
    if (isSubmitting || phase !== 'ready' || !paymentConfig) {
      return;
    }
    if (getRemainingMs() <= 0) {
      expireSession();
      return;
    }
    if (!agreeEl.checked) {
      syncControls();
      return;
    }
    if (!window.PortOne || typeof window.PortOne.requestPayment !== 'function') {
      phase = 'error';
      paymentConfig = null;
      clearTimers();
      syncControls();
      setStatus(
        `${COPY.delayed} SYNK 앱의 사업 정보 화면에서 재조회한 뒤 결제창을 다시 열어 주세요.`,
        'error'
      );
      return;
    }

    isSubmitting = true;
    phase = 'submitting';
    clearTimers();
    if (timerBadgeEl) {
      delete timerBadgeEl.dataset.expired;
      timerBadgeEl.hidden = true;
    }
    payEl.disabled = true;
    agreeEl.disabled = true;
    payEl.setAttribute('aria-busy', 'true');
    setStatus(
      '카드 결제창을 열었습니다. 결제 완료 여부는 브라우저가 아닌 SYNK 앱의 사업 정보 화면에서 확인합니다.',
      isTestChannel ? 'test' : 'neutral'
    );

    let sdkResponse;
    try {
      sdkResponse = await window.PortOne.requestPayment({
        storeId: paymentConfig.storeId,
        channelKey: paymentConfig.channelKey,
        paymentId: paymentConfig.paymentId,
        orderName: paymentConfig.orderName,
        totalAmount: EXPECTED_AMOUNT,
        currency: EXPECTED_CURRENCY,
        payMethod: EXPECTED_PAY_METHOD,
      });
    } catch {
      paymentConfig = null;
      isSubmitting = false;
      phase = 'finished';
      clearTimers();
      payEl.removeAttribute('aria-busy');
      agreeEl.checked = false;
      agreeEl.disabled = true;
      payEl.disabled = true;
      setStatus(
        `결제창 응답 확인 중 연결이 종료되었습니다. 브라우저 응답만으로는 승인 여부를 확정할 수 없으니 SYNK 앱의 사업 정보 화면에서 재조회해 상태를 확인해 주세요. 다시 결제해야 하는 경우에는 앱에서 재조회 후 다시 동의해 결제창을 새로 열어 주세요. ${COPY.requery}`,
        'error'
      );
      return;
    }

    paymentConfig = null;
    isSubmitting = false;
    phase = 'finished';
    clearTimers();
    payEl.removeAttribute('aria-busy');
    agreeEl.checked = false;
    agreeEl.disabled = true;
    payEl.disabled = true;

    if (
      sdkResponse &&
      typeof sdkResponse === 'object' &&
      typeof sdkResponse.code === 'string' &&
      sdkResponse.code.length > 0
    ) {
      setStatus(`${COPY.declined} ${COPY.requery}`, 'error');
      return;
    }

    setStatus(
      `결제창 진행이 종료되었습니다. 브라우저 응답만으로는 승인 여부를 확정할 수 없으니 SYNK 앱의 사업 정보 화면에서 재조회해 최종 결과를 확인해 주세요. 다시 결제해야 하는 경우에는 앱에서 재조회 후 다시 동의해 결제창을 새로 열어 주세요. ${COPY.requery}`,
      isTestChannel ? 'test' : 'ready'
    );
  });

  const ticket = memoryTicket;
  memoryTicket = '';

  if (!TICKET_REGEX.test(ticket)) {
    phase = 'invalid';
    setModeBadge('앱에서 다시 열기', 'checking');
    setStatus(
      '유효한 결제 연결 정보가 없습니다. SYNK 앱의 사업 정보 화면에서 결제를 다시 열어 주세요. 결제 결과 확인은 앱에서 직접 진행합니다.',
      'error'
    );
    return;
  }

  const dotIndex = ticket.indexOf('.');
  const expectedPaymentId = ticket.slice(0, dotIndex);
  const requestBody = JSON.stringify({ ticket });

  (async () => {
    phase = 'verifying';
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => {
      controller.abort();
    }, API_TIMEOUT_MS);

    let res;
    let data = null;
    try {
      res = await window.fetch(CHECKOUT_API_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: requestBody,
        credentials: 'omit',
        redirect: 'error',
        cache: 'no-store',
        referrerPolicy: 'no-referrer',
        signal: controller.signal,
      });
      try {
        data = await res.json();
      } catch {
        data = null;
      }
    } catch {
      phase = 'error';
      setModeBadge('연결 지연', 'checking');
      setStatus(
        `${COPY.delayed} SYNK 앱의 사업 정보 화면에서 재조회한 뒤 결제창을 다시 열어 주세요.`,
        'error'
      );
      return;
    } finally {
      window.clearTimeout(timeoutId);
    }

    if (!res.ok || !data || typeof data !== 'object' || Array.isArray(data) || data.ok !== true) {
      phase = 'error';
      setModeBadge('확인 필요', 'checking');
      setStatus(classifyServerFailure(res.status, data), 'error');
      return;
    }

    const p = data.payment;
    const hasValidSchema =
      typeof data.test === 'boolean' &&
      p !== null &&
      typeof p === 'object' &&
      !Array.isArray(p) &&
      isCleanToken(p.storeId) &&
      isCleanToken(p.channelKey) &&
      p.paymentId === expectedPaymentId &&
      p.orderName === EXPECTED_ORDER_NAME &&
      typeof p.totalAmount === 'number' &&
      Number.isInteger(p.totalAmount) &&
      p.totalAmount === EXPECTED_AMOUNT &&
      p.currency === EXPECTED_CURRENCY &&
      p.payMethod === EXPECTED_PAY_METHOD;

    const validityMs = hasValidSchema ? extractValidityMs(data) : null;

    if (!hasValidSchema || validityMs === null) {
      phase = 'error';
      setModeBadge('확인 필요', 'checking');
      setStatus(
        `결제 확인 정보가 유효하지 않아 결제를 진행할 수 없습니다. SYNK 앱의 사업 정보 화면에서 재조회한 뒤 결제창을 다시 열어 주세요. ${COPY.requery}`,
        'error'
      );
      return;
    }

    isTestChannel = data.test;
    paymentConfig = Object.freeze({
      storeId: p.storeId,
      channelKey: p.channelKey,
      paymentId: p.paymentId,
      orderName: EXPECTED_ORDER_NAME,
      totalAmount: EXPECTED_AMOUNT,
      currency: EXPECTED_CURRENCY,
      payMethod: EXPECTED_PAY_METHOD,
    });

    if (isTestChannel) {
      if (testBannerEl) testBannerEl.hidden = false;
      setModeBadge('테스트 결제 (실제 청구 없음)', 'test');
      if (payModeNoteEl) {
        payModeNoteEl.hidden = false;
        payModeNoteEl.textContent = '테스트 결제 상태입니다. 실제 카드 청구가 발생하지 않습니다.';
      }
      payEl.textContent = '테스트 결제 진행하기 (실제 청구 없음)';
    } else {
      if (testBannerEl) testBannerEl.hidden = true;
      setModeBadge('실제 카드 결제', 'live');
      if (payModeNoteEl) {
        payModeNoteEl.hidden = false;
        payModeNoteEl.textContent = '실제 카드 결제로 진행되며 승인 시 490,000원이 청구됩니다.';
      }
      payEl.textContent = '490,000원 실제 카드 결제하기';
    }

    startValidityTimers(validityMs);

    try {
      await loadPortOneSdk();
    } catch {
      clearTimers();
      phase = 'error';
      paymentConfig = null;
      syncControls();
      setStatus(
        `${COPY.delayed} SYNK 앱의 사업 정보 화면에서 재조회한 뒤 결제창을 다시 열어 주세요.`,
        'error'
      );
      return;
    }

    if (getRemainingMs() <= 0) {
      expireSession();
      return;
    }

    phase = 'ready';
    document.querySelector('.pre-agreed-note')?.removeAttribute('hidden');
    syncControls();
    setStatus(
      isTestChannel ? `${COPY.checked} ${COPY.test_only}` : COPY.checked,
      isTestChannel ? 'test' : 'ready'
    );
  })();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', runCheckout, { once: true });
} else {
  runCheckout();
}
