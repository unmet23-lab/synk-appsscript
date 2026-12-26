// 보낸 답이 분명한 거절인 넷과 우리 설정 탓인 넷(8-1). 그 밖의 답은 조회로 결과가 정해질 때까지 모름이다.
// 포트원은 오류의 종류마다 HTTP 상태가 정해져 있다(명세 v2): 이미 지운 빌링키와 이미 결제됨은 409, 결제사 거절은 502다.
// 그래서 409와 502도 본문의 type을 읽는다. 같은 열쇠의 요청이 아직 처리 중인 409와 그 밖의 5xx는 모름이다.
const refusal = new Set(['PG_PROVIDER', 'BILLING_KEY_NOT_FOUND', 'BILLING_KEY_ALREADY_DELETED', 'MAX_TRANSACTION_COUNT_REACHED']);
const setting = new Set(['UNAUTHORIZED', 'FORBIDDEN', 'INVALID_REQUEST', 'CHANNEL_NOT_FOUND']);
const gone = code => ['BILLING_KEY_NOT_FOUND', 'BILLING_KEY_ALREADY_DELETED'].includes(code);
// 환불의 분명한 거절은 명세 v2가 결제 취소에 정한 오류 종류뿐이다(8-8). 그 밖의 종류(새로 생긴 종류, 꼴이 틀린 종류)는
// 결과를 모르는 것으로 보고 같은 열쇠로 조회해 정한다.
const cancelRefusal = new Set(['CANCELLABLE_AMOUNT_CONSISTENCY_BROKEN', 'CANCEL_AMOUNT_EXCEEDS_CANCELLABLE_AMOUNT',
  'CANCEL_TAX_AMOUNT_EXCEEDS_CANCELLABLE_TAX_AMOUNT', 'CANCEL_TAX_FREE_AMOUNT_EXCEEDS_CANCELLABLE_TAX_FREE_AMOUNT', 'FORBIDDEN',
  'INVALID_REQUEST', 'MAX_CANCEL_COUNT_REACHED', 'NEGATIVE_PROMOTION_ADJUSTED_CANCEL_AMOUNT', 'PAYMENT_ALREADY_CANCELLED',
  'PAYMENT_NOT_FOUND', 'PAYMENT_NOT_PAID', 'PG_PROVIDER', 'PROMOTION_DISCOUNT_RETAIN_OPTION_SHOULD_NOT_BE_CHANGED',
  'SUM_OF_PARTS_EXCEEDS_CANCEL_AMOUNT', 'UNAUTHORIZED']);
// 명세(x-portone-status-code)가 오류 종류마다 정한 HTTP 상태. 아는 종류가 다른 상태로 오면(인증 실패 401에 「빌링키 없음」 따위)
// 앞단이나 다른 층의 답일 수 있으니 그 종류로 확정하지 않고 모름으로 둔다
const STATUS = {
  PG_PROVIDER: 502, CHANNEL_SPECIFIC: 502, BILLING_KEY_NOT_FOUND: 404, BILLING_KEY_ALREADY_DELETED: 409, BILLING_KEY_NOT_ISSUED: 404,
  MAX_TRANSACTION_COUNT_REACHED: 400, UNAUTHORIZED: 401, FORBIDDEN: 403, INVALID_REQUEST: 400, CHANNEL_NOT_FOUND: 404, ALREADY_PAID: 409,
  PAYMENT_SCHEDULE_ALREADY_EXISTS: 409, PAYMENT_NOT_FOUND: 404, PAYMENT_NOT_PAID: 409, PAYMENT_ALREADY_CANCELLED: 409,
  CANCELLABLE_AMOUNT_CONSISTENCY_BROKEN: 409, CANCEL_AMOUNT_EXCEEDS_CANCELLABLE_AMOUNT: 409, CANCEL_TAX_AMOUNT_EXCEEDS_CANCELLABLE_TAX_AMOUNT: 409,
  CANCEL_TAX_FREE_AMOUNT_EXCEEDS_CANCELLABLE_TAX_FREE_AMOUNT: 409, MAX_CANCEL_COUNT_REACHED: 409, NEGATIVE_PROMOTION_ADJUSTED_CANCEL_AMOUNT: 400,
  PROMOTION_DISCOUNT_RETAIN_OPTION_SHOULD_NOT_BE_CHANGED: 400, SUM_OF_PARTS_EXCEEDS_CANCEL_AMOUNT: 409,
};
const unknown = () => ({ kind: 'unknown' });
const money = n => Number.isSafeInteger(n) && n >= 0;
// 결제사가 준 시각. 명세의 꼴(RFC 3339 글)만 읽는다. 숫자나 다른 꼴의 글, 1970년 이전 시각은 읽지 못한 것으로 본다.
// 없는 날짜(2월 30일)나 범위 밖의 시각(24시, 60분)은 다른 날로 넘기지 않고 읽지 못한 것으로 본다.
// Date.parse는 2월 30일과 24시를 다음 날로 넘기므로 직접 보고, 범위 밖의 시차와 60초는 Date.parse가 이미 거른다
const STAMP = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(\.\d+)?(Z|[+-]\d{2}:\d{2})$/;
const stamp = value => {
  const m = typeof value === 'string' && STAMP.exec(value);
  if (!m) return null;
  const [y, mo, d, h, mi, s] = m.slice(1, 7).map(Number), day = new Date(Date.UTC(y, mo - 1, d));
  if (day.getUTCFullYear() !== y || day.getUTCMonth() !== mo - 1 || day.getUTCDate() !== d || h > 23 || mi > 59 || s > 59) return null;
  const t = Date.parse(value);
  return Number.isFinite(t) && t > 0 ? t : null;
};
// 빌링키 칸. 없으면 null(실패한 결제에는 없을 수 있다), 있는데 글이 아니거나 비었으면 undefined(서로 맞지 않는 답)
const keyOf = value => value == null ? null : typeof value === 'string' && value ? value : undefined;
// 결제 취소 항목의 상태는 명세(PaymentCancellation)의 셋뿐이다
const CANCEL_STATES = ['SUCCEEDED', 'REQUESTED', 'FAILED'];
const codeOf = value => typeof value === 'string' && /^[A-Z][A-Z0-9_]{0,79}$/.test(value) ? value : '';
// 결제사(PG)의 실패 코드는 숫자로 시작하는 것도 있다(카드사 거절 번호). 포트원 오류 종류와 따로 거른다
const pgCodeOf = value => typeof value === 'string' && /^[\w-]{1,40}$/.test(value) ? value : '';

export function createPortone({ storeId, channelKey, secret, mode, fetcher = globalThis.fetch, timeoutMs = 60000 }) {
  const query = '?storeId=' + encodeURIComponent(storeId);
  const path = id => '/payments/' + encodeURIComponent(id);
  const cardPath = key => '/billing-keys/' + encodeURIComponent(key) + query;

  async function request(method, url, body, key) {
    const headers = { Authorization: 'PortOne ' + secret };
    if (body) headers['Content-Type'] = 'application/json';
    if (key) headers['Idempotency-Key'] = JSON.stringify(key);
    const controller = new AbortController();
    let timer;
    async function read() {
      const res = await fetcher('https://api.portone.io' + url, {
        method, headers, body: body && JSON.stringify(body), signal: controller.signal, redirect: 'error',
      });
      // 요청 시간 초과(408)와 속도 제한(429)은 거절이 아니다. 같은 열쇠로 다시 묻는다.
      // 본문을 읽지 않는 답은 본문을 끊어 연결을 바로 놓아준다(본문이 멈춰도 기다리지 않는다).
      if (res.status >= 500 && res.status !== 502 || res.status === 408 || res.status === 429) {
        res.body?.cancel().catch(() => {});
        return null;
      }
      const data = await res.json();
      if (!data || typeof data !== 'object' || Array.isArray(data)) return null;
      if (res.status >= 200 && res.status < 300) return { data, status: res.status };
      const code = codeOf(data.type) || (typeof data.type === 'string' && data.type ? 'OTHER' : '');
      if (!code || code === 'IDEMPOTENCY_OUTSTANDING_REQUEST') return null;
      // 아는 종류는 명세가 정한 상태로 왔을 때만 그 종류로 읽는다(결제사 거절은 502뿐이다)
      if (Object.hasOwn(STATUS, code)) return res.status === STATUS[code] ? { code, status: res.status } : null;
      // 명세에 없는 종류는 4xx일 때만 돌려준다(부르는 쪽은 확정하지 않는다). 다른 502는 앞단의 답이라 모름이다
      return res.status >= 400 && res.status < 500 ? { code, status: res.status } : null;
    }
    try {
      return await Promise.race([read(), new Promise(resolve => {
        timer = setTimeout(() => { controller.abort(); resolve(null); }, timeoutMs);
      })]);
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  }

  async function charge({ id, key, won, name, customer }) {
    const result = await request('POST', path(id) + '/billing-key', {
      storeId, billingKey: key, channelKey, orderName: name, customer: { id: customer }, amount: { total: won }, currency: 'KRW',
    }, id);
    if (!result) return unknown();
    if (!result.code) return { kind: 'sent' };
    if (refusal.has(result.code)) return { kind: 'refused', code: result.code };
    return setting.has(result.code) ? { kind: 'ours', code: result.code } : unknown();
  }

  async function payment(id) {
    const result = await request('GET', path(id) + query);
    if (result?.status === 404 && result.code === 'PAYMENT_NOT_FOUND') return { kind: 'none' };
    const p = result?.data;
    if (!p) return unknown();
    if (p.id !== id || p.storeId !== storeId || p.currency !== 'KRW') return { kind: 'mismatch' };
    const channel = p.channel?.key === channelKey && p.channel.type === mode;
    // 실패했거나 아직 끝나지 않은 결제는 채널 칸이 없을 수 있다. 칸이 있는데 다를 때만 어긋난 것으로 본다.
    if (['FAILED', 'READY', 'PAY_PENDING'].includes(p.status) && (p.channel == null || channel)) {
      // 금액 칸(총액, 실제 결제액, 할인, 취소 누계)은 명세의 필수 칸이다. 읽을 수 없거나 취소 내역의 꼴이 틀리면 모름이다.
      const a = p.amount, list = p.cancellations;
      // 취소된 면세액은 취소 누계에 든다. 칸이 없으면 0으로 보고, 있는데 읽을 수 없으면 모름이다
      const taxFree = a?.cancelledTaxFree ?? 0;
      if (![a?.total, a?.paid, a?.discount, a?.cancelled, taxFree].every(money) || (list != null && !Array.isArray(list))) return unknown();
      // 그런 결제에 돈이 나간 흔적(실제 결제액, 할인, 결제 시각, 취소 누계나 취소된 면세액, 취소 내역)이 보이면 서로 맞지 않는 답이라 거절이나 기다림으로 읽지 않는다.
      if (a.paid || a.discount || a.cancelled || taxFree || list?.length || p.paidAt != null) return { kind: 'mismatch' };
      // 금액과 빌링키(실패한 결제에는 없을 수 있다)는 부르는 쪽이 장부와 대조한다. 빌링키 칸이 있는데 꼴이 틀리면 없는 것으로 치지 않는다
      const key = keyOf(p.billingKey);
      if (key === undefined) return { kind: 'mismatch' };
      const seen = { won: a.total, key };
      return p.status === 'FAILED' ? { kind: 'failed', code: pgCodeOf(p.failure?.pgCode) || 'FAILED', ...seen } : { kind: 'waiting', ...seen };
    }
    if (!channel) return { kind: 'mismatch' };
    if (!['PAID', 'CANCELLED', 'PARTIAL_CANCELLED'].includes(p.status) || !money(p.amount?.total)) return unknown();
    // 실제 결제액과 할인액도 명세의 필수 칸이다. 솔리오는 할인 없이 거두므로 할인이 있거나 실제 결제액이 총액과 다르면 사람이 본다.
    if (!money(p.amount.paid) || !money(p.amount.discount)) return unknown();
    if (p.amount.discount !== 0 || p.amount.paid !== p.amount.total) return { kind: 'mismatch' };
    // 결제 시각은 결제됨(PAID)의 필수 칸이다(취소된 결제에는 없을 수 있다). 장부는 이 시각으로 결제 기간을 세니,
    // 있는데 읽지 못하거나 결제됨에 없으면 다른 날로 세지 않고 모름이다.
    const paidAt = stamp(p.paidAt);
    if (paidAt === null && (p.paidAt != null || p.status === 'PAID')) return unknown();
    const list = p.cancellations ?? [];
    // 취소 항목의 상태가 명세의 셋 밖이거나 항목의 면세액(칸이 없으면 0)을 읽을 수 없으면 0원으로 치지 않고 모름이다.
    if (!Array.isArray(list) || list.some(c => !c || !money(c.totalAmount) || !CANCEL_STATES.includes(c.status) || !money(c.taxFreeAmount ?? 0))) return unknown();
    // 취소 내역 번호가 없거나 겹치면(같은 취소를 두 번 세게 되면) 자동으로 처리하지 않는다.
    if (list.some(c => typeof c.id !== 'string' || !c.id) || new Set(list.map(c => c.id)).size !== list.length) return { kind: 'mismatch' };
    // 사유는 명세의 필수 칸이고 우리 환불(환불 번호와 시도)과 바깥 취소를 가르는 칸이다. 글이 아니면 가를 수 없으니 사람이 본다
    if (list.some(c => typeof c.reason !== 'string')) return { kind: 'mismatch' };
    const cancelled = list.map(c => ({
      id: c.id, won: c.totalAmount, reason: c.reason,
      status: c.status, at: stamp(c.cancelledAt ?? c.requestedAt),
    }));
    const total = cancelled.reduce((n, c) => n + (c.status === 'SUCCEEDED' ? c.won : 0), 0);
    // 취소 누계(amount.cancelled)는 명세의 필수 칸이다. 없거나 읽을 수 없으면 0으로 치지 않고 모름이다.
    const cancelledWon = p.amount.cancelled, taxFree = p.amount.cancelledTaxFree ?? 0, key = keyOf(p.billingKey);
    if (!money(cancelledWon) || !money(taxFree)) return unknown();
    // 취소된 면세액이 취소 누계보다 많거나 빌링키 칸의 꼴이 틀린 답은 자동으로 처리하지 않는다.
    // 항목마다 면세액은 그 항목의 취소액을 넘지 않고, 성공한 항목의 면세액 합은 취소된 면세액과 같아야 한다
    const itemFree = list.reduce((n, c) => n + (c.status === 'SUCCEEDED' ? c.taxFreeAmount ?? 0 : 0), 0);
    if (taxFree > cancelledWon || key === undefined || list.some(c => (c.taxFreeAmount ?? 0) > c.totalAmount) || itemFree !== taxFree) return { kind: 'mismatch' };
    // 취소 누계와 성공한 취소의 합, 상태와 누계가 서로 맞지 않거나 결제액보다 많이 취소된 답은 자동으로 처리하지 않고 사람이 본다.
    const full = cancelledWon === p.amount.total && cancelledWon > 0;
    const fits = p.status === 'PAID' ? cancelledWon === 0 : p.status === 'CANCELLED' ? full : cancelledWon > 0 && !full;
    if (cancelledWon !== total || cancelledWon > p.amount.total || !fits) return { kind: 'mismatch' };
    return { kind: 'paid', won: p.amount.total, paidAt, key, cancelled, cancelledWon };
  }

  async function cancel({ id, won, remain, reason, key }) {
    // 금액이 빠지면 포트원은 남은 금액 전부를 취소한다. 돌려줄 금액이 1원 이상이고 남은 금액을 넘지 않을 때만 보내고,
    // 아니면 보내지 않고 거절로 돌려준다(장부는 다음 날 다시 해 보고 세 번이면 사람이 본다)
    if (!money(won) || !won || !money(remain) || won > remain) return { kind: 'refused', code: 'AMOUNT' };
    const result = await request('POST', path(id) + '/cancel', {
      storeId, amount: won, reason, requester: 'CUSTOMER', currentCancellableAmount: remain,
    }, key);
    if (!result) return unknown();
    if (result.code) return cancelRefusal.has(result.code) ? { kind: 'refused', code: result.code } : unknown();
    // 답의 취소 항목이 이번에 보낸 금액과 사유(환불 번호와 시도)와 같을 때만 그 결과로 읽는다. 다르면 조회로 정한다.
    // 취소 내역 번호(명세의 필수 칸)가 없는 답도 조회는 어긋남으로 보니, 여기서도 결과로 읽지 않고 조회로 정한다
    // 항목의 면세액(칸이 없으면 0)도 조회와 같이 읽을 수 있고 그 항목의 취소액을 넘지 않아야 한다. 어긋난 답은 결과로 읽지 않고 조회로 정한다
    const c = result.data.cancellation, status = c?.status;
    if (c?.totalAmount !== won || c?.reason !== reason || typeof c.id !== 'string' || !c.id || !money(c.taxFreeAmount ?? 0) || (c.taxFreeAmount ?? 0) > c.totalAmount) return unknown();
    if (status === 'SUCCEEDED') return { kind: 'done' };
    if (status === 'REQUESTED') return { kind: 'asked' };
    return status === 'FAILED' ? { kind: 'refused', code: status } : unknown();
  }

  async function card(key) {
    const result = await request('GET', cardPath(key));
    if (gone(result?.code)) return { kind: 'gone' };
    const data = result?.data;
    if (!data) return unknown();
    if (data.status === 'DELETED') return { kind: 'gone' };
    // 같은 채널 열쇠의 항목 가운데 종류를 LIVE나 TEST로 읽을 수 없는 것이 하나라도 섞이면 앞뒤가 맞지 않는 답이다.
    // 맞는 종류의 항목이 함께 있어도 받지 않고, 그 답으로 벌을 닫지도 않는다(까닭 없는 어긋남)
    const same = Array.isArray(data.channels) ? data.channels.filter(c => c?.key === channelKey) : [];
    if (same.some(c => !['LIVE', 'TEST'].includes(c.type))) return { kind: 'mismatch' };
    // 발급이 끝난 우리 상점의 이 빌링키인데 같은 채널 열쇠의 종류가 MODE와 다르면 설정이 틀린 것이다.
    // 그 벌을 닫도록 까닭을, 누구의 카드인지 가리도록 고객 번호를 함께 돌려준다. 발급 전이면 까닭 없는 어긋남이다
    if (data.status === 'ISSUED' && data.storeId === storeId && data.billingKey === key && same.some(c => c.type !== mode)) {
      return { kind: 'mismatch', why: 'type', customerId: typeof data.customer?.id === 'string' ? data.customer.id : '' };
    }
    const match = same.some(c => c.type === mode);
    // 고객 번호는 글이어야 한다(숫자나 객체로 오면 누구의 카드인지 가릴 수 없다)
    if (data.status !== 'ISSUED' || data.storeId !== storeId || !match || typeof data.customer?.id !== 'string' || !data.customer.id || data.billingKey !== key) return { kind: 'mismatch' };
    // 카드만 받는다. 수단 목록이 있는데 카드가 없으면(휴대폰, 계좌 같은 다른 수단) 등록으로 보지 않는다.
    // 수단 칸은 고를 수 있는 칸이다. 없으면 받고, 있는데 목록이 아니면 어떤 수단인지 알 수 없어 받지 않는다
    if (data.methods != null && !Array.isArray(data.methods)) return { kind: 'mismatch' };
    const methods = data.methods ?? [];
    const method = methods.find(m => m?.type === 'BillingKeyPaymentMethodCard');
    if (methods.length && !method) return { kind: 'mismatch' };
    const info = method?.card;
    const name = typeof info?.name === 'string' && info.name.replace(/\D/g, '').length < 5 ? info.name.slice(0, 60) : '';
    const last4 = typeof info?.number === 'string' ? info.number.match(/\d{4}$/)?.[0] || '' : '';
    return { kind: 'ok', customerId: data.customer.id, name, last4, channelType: mode, channelKey };
  }

  // 지우기는 명세의 성공 답(200과 지운 시각)일 때만 끝난 것으로 친다. 이미 지웠거나 없는 키도 끝난 것이다.
  // 다른 2xx나 지운 시각이 없는 답은 처리를 확인할 수 없으니 모름으로 두고 다음 차례에 다시 지운다
  async function drop(key) {
    const result = await request('DELETE', cardPath(key));
    if (!result) return unknown();
    if (result.data) return result.status === 200 && stamp(result.data.deletedAt) !== null ? { kind: 'done' } : unknown();
    return { kind: gone(result.code) ? 'done' : 'refused' };
  }

  return { charge, payment, cancel, card, drop };
}
