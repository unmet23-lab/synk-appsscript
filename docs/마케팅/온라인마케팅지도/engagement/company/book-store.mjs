import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';

// SYNK 1호 도서 자체결제(홈페이지 + 솔리오 PC 앱 공용).
// - 값은 서버 원장(BOOK_CATALOG)만 믿는다. 클라이언트가 보낸 가격 · 금액 칸은 받지 않는다.
// - 구매자 이메일 · 증빙 번호 · 원문 열람 코드는 store.encrypt 안에만 둔다. 줄 밖에는 HMAC(찾기 열쇠)과 sha256(코드 해시)만 남긴다.
// - 계정은 HMAC(accountKey)로만 찾는다. 계정 번호 원문은 암호화 칸 안에 있다.
// - PG(포트원 v2 · 토스페이먼츠) 키가 모두 있을 때만 pg_live, 아니면 preorder_ready(예약 접수)다. 공개 응답에는 공개 키만 나간다.
// - 통화 격리: 포트원 · 토스는 KRW 주문만 연다. USD · MNT 주문은 국내 PG가 켜져 있어도 언제나 예약 접수(preorder_ready)다.

export const BOOK_KINDS = Object.freeze({ orders: 'bookOrders', requests: 'bookOrderRequests', entitlements: 'bookEntitlements', codes: 'bookAccessCodes' });
export const PAYMENT_METHODS = Object.freeze(['card', 'tosspay', 'kakaopay', 'naverpay', 'transfer', 'polar']);
// 국내 PG(포트원 · 토스)는 원화 결제만 받는다. 다른 통화 주문을 국내 PG 결제창으로 열면 오청구가 된다
export const DOMESTIC_PG_PROVIDERS = Object.freeze(['portone-v2', 'toss']);
// 통화별 허용 결제 수단(예약 접수 때 받을 희망 결제 수단). USD는 해외 카드 · Polar만, MNT는 해외/재한/현지(카드 · Polar · 토스페이 · 계좌/QPay)
const USD_PAYMENT_METHODS = Object.freeze(['card', 'polar']);
const MNT_PAYMENT_METHODS = Object.freeze(['card', 'polar', 'tosspay', 'transfer']);
export const BOOK_LANGS = Object.freeze(['ko', 'en', 'mn']);
export const RECEIPT_TYPES = Object.freeze(['cash', 'biz', 'none']);
export const ORDER_SOURCES = Object.freeze(['web', 'solio-app']);
export const ORDER_STATUS = Object.freeze({ reserved: 'RESERVED', pending: 'PENDING_PAYMENT', paid: 'PAID', refunded: 'REFUNDED' });
export const REFUND_WINDOW_DAYS = 7;
export const DOWNLOAD_KINDS = Object.freeze(['pdf', 'kit']);

const deepFreeze = value => { for (const item of Object.values(value)) if (item && typeof item === 'object') deepFreeze(item); return Object.freeze(value); };
export const BOOK_CATALOG = deepFreeze({
  'ai-manual-v1': {
    bookId: 'ai-manual-v1', lang: 'ko', title: '실전 AI & 바이브 코딩 매뉴얼', edition: '개정 1.3판', author: '유호',
    pages: 84, kitCount: 11, webbookUrl: 'https://synk.im/ai/manual/', currency: 'KRW',
    plans: {
      'ai-manual-12w': { productId: 'ai-manual-12w', name: '12주 주간 업데이트 포함', subtitle: '매주 월요일 AI 도구 추천 웹북 12주간 열람', weeks: 12, price: 39000, supplyPrice: 35455, vat: 3545 },
      'ai-manual-24w': { productId: 'ai-manual-24w', name: '24주 주간 업데이트 포함', subtitle: '매주 월요일 AI 도구 추천 웹북 24주간 열람 (12주 추가, 19,000원 절약)', weeks: 24, price: 59000, supplyPrice: 53636, vat: 5364 },
    },
  },
  'ai-manual-en-v1': {
    bookId: 'ai-manual-en-v1', lang: 'en', title: 'Practical AI & Vibe Coding Manual', edition: 'English Edition Rev 1.3', author: 'Yuho',
    pages: 84, kitCount: 11, webbookUrl: 'https://synk.im/ai/manual/', currency: 'USD',
    plans: {
      'ai-manual-en-12w': { productId: 'ai-manual-en-12w', name: '12 Weeks of Live Updates', subtitle: 'Monday AI Tool Radar & Live Webbook for 12 weeks', weeks: 12, price: 29, supplyPrice: 29, vat: 0 },
      'ai-manual-en-24w': { productId: 'ai-manual-en-24w', name: '24 Weeks of Live Updates', subtitle: 'Monday AI Tool Radar & Live Webbook for 24 weeks (+12 weeks, save $9)', weeks: 24, price: 49, supplyPrice: 49, vat: 0 },
    },
  },
  'ai-manual-mn-v1': {
    bookId: 'ai-manual-mn-v1', lang: 'mn', title: 'Практик AI & Вайб Кодинг Гарын Авлага', edition: 'Монгол хэвлэл 1.3', author: 'Юүхо (Yuho)',
    pages: 84, kitCount: 11, webbookUrl: 'https://synk.im/ai/manual/', currency: 'MNT',
    plans: {
      'ai-manual-mn-12w': { productId: 'ai-manual-mn-12w', name: '12 долоо хоногийн шинэчлэлтэй', subtitle: 'Даваа гараг бүр AI хэрэгслийн зөвлөмжийн вэб ном 12 долоо хоног (₩22,000 / $15)', weeks: 12, price: 49000, supplyPrice: 49000, vat: 0, krwEquivalent: 22000, usdEquivalent: 15 },
      'ai-manual-mn-24w': { productId: 'ai-manual-mn-24w', name: '24 долоо хоногийн шинэчлэлтэй', subtitle: 'Даваа гараг бүр AI зөвлөмжийн вэб ном 24 долоо хоног (+12 долоо хоног, ₮19,000 хэмнэнэ)', weeks: 24, price: 79000, supplyPrice: 79000, vat: 0, krwEquivalent: 35000, usdEquivalent: 25 },
    },
  },
});

export class BookFault extends Error {
  constructor(status, code, message = code, retryable = false) { super(message); this.status = status; this.code = code; this.retryable = retryable; }
}
const fault = (status, code, message, retryable) => new BookFault(status, code, message, retryable);

const DAY = 86400000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const CONTROL = /[\u0000-\u001f\u007f]/;
const EMAIL = /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$/;
const ORDER_ID = /^SYNK-\d{6}-[A-Z0-9]{6}$/;
// 혼동 문자 O · 0 · I · 1 제외
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const ORDER_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const ORDER_FIELDS = new Set(['bookId', 'productId', 'paymentMethod', 'email', 'receiptType', 'receiptNumber', 'consentAccepted', 'consentVersion', 'source', 'requestId']);

export function findPlan(productId) {
  for (const book of Object.values(BOOK_CATALOG)) if (typeof productId === 'string' && Object.hasOwn(book.plans, productId)) return { book, plan: book.plans[productId] };
  return null;
}

/* 공개 원장. 클라이언트에 그대로 내보내도 되는 칸만 */
export function publicCatalog() {
  return Object.values(BOOK_CATALOG).map(book => ({
    bookId: book.bookId, lang: book.lang, title: book.title, edition: book.edition, author: book.author, pages: book.pages, kitCount: book.kitCount, webbookUrl: book.webbookUrl, currency: book.currency,
    plans: Object.values(book.plans).map(plan => ({ ...plan })),
  }));
}

const text = value => typeof value === 'string' ? value.trim() : '';

/* 주문 통화 · 판본 언어. 다국어 이전 주문 줄에는 칸이 없으므로 원장 → 원화 · 한국어 순으로 본다 */
export const currencyOf = order => order?.currency || BOOK_CATALOG[order?.bookId]?.currency || 'KRW';
export const langOf = order => order?.lang || BOOK_CATALOG[order?.bookId]?.lang || 'ko';

/* PG 모드 판별. 시크릿은 이 객체 안에만 있고 publicPg()가 공개 칸만 꺼낸다 */
export function resolvePgConfig(env = {}) {
  const asked = text(env.SYNK_BOOK_PG_PROVIDER).toLowerCase();
  const portone = { apiSecret: text(env.PORTONE_API_SECRET), storeId: text(env.PORTONE_STORE_ID), channelKey: text(env.PORTONE_CHANNEL_KEY), webhookSecret: text(env.PORTONE_WEBHOOK_SECRET) };
  const toss = { secretKey: text(env.TOSS_SECRET_KEY), clientKey: text(env.TOSS_CLIENT_KEY) };
  // 웹훅 시크릿까지 있어야 pg_live다. 웹훅 없이 열면 결제창을 닫은 고객의 결제가 확정되지 않는다
  const portoneReady = Boolean(portone.apiSecret && portone.storeId && portone.channelKey && portone.webhookSecret);
  const tossReady = Boolean(toss.secretKey && toss.clientKey);
  let provider = 'none';
  if (asked === 'portone-v2') provider = portoneReady ? 'portone-v2' : 'none';
  else if (asked === 'toss') provider = tossReady ? 'toss' : 'none';
  else if (asked === '' || asked === 'auto') provider = portoneReady ? 'portone-v2' : tossReady ? 'toss' : 'none';
  // 포트원 TEST 채널 결제는 SYNK_BOOK_ALLOW_TEST_CHANNEL=1일 때만 실구매로 인정한다
  // mode · provider는 원화(KRW) 주문 기준이다. 원화가 아닌 주문은 pgForCurrency가 언제나 예약 접수로 돌린다
  const config = { mode: provider === 'none' ? 'preorder_ready' : 'pg_live', provider, requested: asked || 'auto', allowTestChannel: text(env.SYNK_BOOK_ALLOW_TEST_CHANNEL) === '1' };
  if (provider === 'portone-v2') Object.assign(config, { storeId: portone.storeId, channelKey: portone.channelKey });
  if (provider === 'toss') Object.assign(config, { clientKey: toss.clientKey });
  // 시크릿은 열거되지 않는 칸에 둔다. JSON.stringify나 펼치기로 새어 나가지 않는다
  // 결제사를 바꾸는 중에도 앞 결제사로 연 주문을 확인 · 취소할 수 있게 상점 번호도 함께 둔다
  Object.defineProperty(config, 'secrets', { value: Object.freeze({ portoneApiSecret: portone.apiSecret, portoneStoreId: portone.storeId, portoneWebhookSecret: portone.webhookSecret, tossSecretKey: toss.secretKey }), enumerable: false });
  return Object.freeze(config);
}

export function publicPg(config) {
  const out = { mode: config.mode, provider: config.provider };
  if (config.provider === 'portone-v2') Object.assign(out, { storeId: config.storeId, channelKey: config.channelKey });
  if (config.provider === 'toss') Object.assign(out, { clientKey: config.clientKey });
  return out;
}

/* 원화가 아닌 주문(USD · MNT)의 결제 설정. 해외 결제사를 붙이기 전까지는 언제나 예약 접수다 */
const GLOBAL_PG = Object.freeze({ mode: 'preorder_ready', provider: 'none' });
/* 주문 통화로 어느 결제 설정을 쓰는지. KRW만 국내 PG, 그 밖의 통화는 예약 접수다 */
export function pgForCurrency(config, currency) {
  return currency === 'KRW' ? { mode: config.mode, provider: config.provider } : { ...GLOBAL_PG };
}
export const publicGlobalPg = () => ({ ...GLOBAL_PG });

const sha256 = value => createHash('sha256').update(value).digest('hex');
const safeEqualHex = (a, b) => {
  if (typeof a !== 'string' || typeof b !== 'string' || !/^[0-9a-f]+$/i.test(a) || !/^[0-9a-f]+$/i.test(b) || a.length !== b.length) return false;
  return timingSafeEqual(Buffer.from(a, 'hex'), Buffer.from(b, 'hex'));
};
const randomText = (alphabet, length) => { let out = ''; for (let i = 0; i < length; i++) out += alphabet[randomInt(alphabet.length)]; return out; };
const kstMonth = iso => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit' }).format(new Date(iso)).replace('-', '');
const isoOf = value => { const time = value == null ? Date.now() : typeof value === 'number' ? value : Date.parse(value); if (!Number.isFinite(time)) throw fault(400, 'INVALID_INPUT'); return new Date(time).toISOString(); };
const addDays = (iso, days) => new Date(Date.parse(iso) + days * DAY).toISOString();

export function normalizeAccessCode(value) {
  if (typeof value !== 'string' || value.length > 40) return null;
  const compact = value.toUpperCase().replace(/[\s-]/g, '');
  if (!/^[A-Z0-9]{12}$/.test(compact) || !compact.startsWith('SYNK')) return null;
  return `SYNK-${compact.slice(4, 8)}-${compact.slice(8)}`;
}

/* Standard Webhooks 서명 확인(포트원 v2). webhook-id · webhook-timestamp · webhook-signature(v1,<base64> 여러 개)
   whsec_<base64> 시크릿은 base64를 풀어 키로, 그 밖의 시크릿은 UTF-8 바이트 그대로 키로 쓴다 */
function verifyStandardWebhook(rawBody, headers, secret, { now = Date.now(), toleranceSeconds = 300 } = {}) {
  if (typeof secret !== 'string' || !secret) return false;
  const header = name => { const value = headers?.[name] ?? headers?.[name.toLowerCase()]; return Array.isArray(value) ? value[0] : value; };
  const id = header('webhook-id'), timestamp = header('webhook-timestamp'), signatures = header('webhook-signature');
  if (typeof id !== 'string' || !id || id.length > 256 || typeof timestamp !== 'string' || !/^\d{1,12}$/.test(timestamp) || typeof signatures !== 'string' || signatures.length > 4096) return false;
  const stamp = typeof now === 'number' ? now : Date.parse(now);
  if (Math.abs(Math.floor(stamp / 1000) - Number(timestamp)) > toleranceSeconds) return false;
  const raw = Buffer.isBuffer(rawBody) ? rawBody : Buffer.from(String(rawBody ?? ''), 'utf8');
  const keys = [secret.startsWith('whsec_') ? Buffer.from(secret.slice(6), 'base64') : Buffer.from(secret, 'utf8')];
  const signed = Buffer.concat([Buffer.from(`${id}.${timestamp}.`), raw]);
  const expectedList = keys.filter(key => key.length).map(key => createHmac('sha256', key).update(signed).digest());
  if (!expectedList.length) return false;
  let valid = false;
  for (const part of signatures.split(' ')) {
    const [version, value] = part.split(',');
    if (version !== 'v1' || !value) continue;
    const given = Buffer.from(value, 'base64');
    for (const expected of expectedList) if (given.length === expected.length && timingSafeEqual(given, expected)) valid = true;
  }
  return valid;
}
export function verifyPortoneWebhook(rawBody, headers, secret, opts) { return verifyStandardWebhook(rawBody, headers, secret, opts); }

const pgSecrets = pgConfig => pgConfig?.secrets || {};
const portoneStoreIdOf = pgConfig => pgConfig?.storeId || pgSecrets(pgConfig).portoneStoreId || '';
/* 이 주문의 결제사 자격 증명이 있는지. 기본 결제사(pgConfig.provider)가 바뀌어도 주문을 연 결제사 키가 남아 있으면 확인한다 */
export function pgProviderReady(provider, pgConfig) {
  const secrets = pgSecrets(pgConfig);
  if (provider === 'portone-v2') return Boolean(secrets.portoneApiSecret && portoneStoreIdOf(pgConfig));
  if (provider === 'toss') return Boolean(secrets.tossSecretKey);
  return false;
}
const tossAuth = pgConfig => `Basic ${Buffer.from(pgSecrets(pgConfig).tossSecretKey + ':').toString('base64')}`;
const portoneAuth = pgConfig => `PortOne ${pgSecrets(pgConfig).portoneApiSecret}`;

/* 포트원 v2 단건 조회. 하위 상점에서도 조회되게 storeId를 쿼리에 싣는다 */
async function fetchPortonePayment(id, { fetcher, pgConfig }) {
  let response, data;
  try {
    response = await fetcher(`https://api.portone.io/payments/${encodeURIComponent(id)}?storeId=${encodeURIComponent(portoneStoreIdOf(pgConfig))}`, { method: 'GET', headers: { Authorization: portoneAuth(pgConfig) }, redirect: 'error', signal: AbortSignal.timeout(10000) });
    data = await response.json();
  } catch { throw fault(503, 'PG_UNAVAILABLE', '결제사를 확인하지 못했어요. 잠시 후 다시 시도해 주세요.', true); }
  if (!response.ok) throw fault(402, 'PAYMENT_NOT_CONFIRMED', '결제가 확인되지 않았어요.');
  if (data?.id !== undefined && data.id !== id) throw fault(400, 'PAYMENT_MISMATCH', '결제 번호가 주문과 맞지 않아요.');
  return data;
}

/* PG에 실제로 결제됐는지 묻는다. 금액은 주문(서버 원장)의 값과만 맞춘다. 돌려주는 paidAmount는 PG가 말한 값이다 */
export async function verifyPgPayment(order, { paymentId, paymentKey, amount } = {}, { fetcher = globalThis.fetch, pgConfig } = {}) {
  // 주문을 연 결제사로 확인한다. 결제사 기록이 없는 주문(직접 부른 경우)만 현재 기본 결제사를 쓴다
  const provider = order?.pgProvider || (pgConfig?.mode === 'pg_live' ? pgConfig.provider : null);
  // 국내 PG는 원화 주문만 확인한다. 달러 · 투그릭 주문이 원화 결제로 확정되면 안 된다
  if (DOMESTIC_PG_PROVIDERS.includes(provider) && currencyOf(order) !== 'KRW') throw fault(400, 'CURRENCY_MISMATCH', '이 주문 통화는 국내 결제사로 결제할 수 없어요.');
  if (!pgConfig || !pgProviderReady(provider, pgConfig)) throw fault(409, 'PG_NOT_READY', '아직 온라인 결제를 받을 수 없어요.');
  if (amount !== undefined && amount !== order.amount) throw fault(400, 'AMOUNT_MISMATCH', '결제 금액이 주문 금액과 달라요.');
  let response, data;
  if (provider === 'portone-v2') {
    const id = paymentId ?? order.id;
    // 결제 번호는 주문 번호와 같아야 한다. 다른 주문에서 낸 결제를 이 주문에 붙이지 못한다
    if (id !== order.id) throw fault(400, 'PAYMENT_MISMATCH', '결제 번호가 주문과 맞지 않아요.');
    data = await fetchPortonePayment(id, { fetcher, pgConfig });
    if (data?.status !== 'PAID') throw fault(402, 'PAYMENT_NOT_CONFIRMED', '결제가 끝나지 않았어요.');
    // 테스트 채널 결제는 돈이 오가지 않는다. 명시적으로 허용한 환경에서만 받는다
    if (data.channel?.type === 'TEST' && pgConfig.allowTestChannel !== true) throw fault(402, 'TEST_PAYMENT_REJECTED', '테스트 결제는 구매로 인정되지 않아요.');
    if (data.currency !== undefined && data.currency !== 'KRW') throw fault(400, 'AMOUNT_MISMATCH', '결제 통화가 달라요.');
    const total = data.amount?.total;
    if (total !== order.amount) throw fault(400, 'AMOUNT_MISMATCH', '결제 금액이 주문 금액과 달라요.');
    return { pgProvider: 'portone-v2', pgPaymentId: id, paidAmount: total };
  }
  if (provider === 'toss') {
    if (typeof paymentKey !== 'string' || !paymentKey || paymentKey.length > 200 || CONTROL.test(paymentKey)) throw fault(400, 'INVALID_INPUT', '결제 정보를 확인해 주세요.');
    try {
      // 승인 실패 뒤 다른 카드(새 paymentKey)로 다시 내면 새 승인 요청이다. 같은 paymentKey 재전송만 멱등으로 묶는다
      response = await fetcher('https://api.tosspayments.com/v1/payments/confirm', { method: 'POST', headers: { Authorization: tossAuth(pgConfig), 'Content-Type': 'application/json', 'Idempotency-Key': `${order.id}:${sha256(paymentKey).slice(0, 24)}` },
        body: JSON.stringify({ paymentKey, orderId: order.id, amount: order.amount }), redirect: 'error', signal: AbortSignal.timeout(10000) });
      data = await response.json();
    } catch { throw fault(503, 'PG_UNAVAILABLE', '결제사를 확인하지 못했어요. 잠시 후 다시 시도해 주세요.', true); }
    if (!response.ok || data?.status !== 'DONE') throw fault(402, 'PAYMENT_NOT_CONFIRMED', '결제가 확인되지 않았어요.');
    if (data.orderId !== undefined && data.orderId !== order.id) throw fault(400, 'PAYMENT_MISMATCH', '결제 번호가 주문과 맞지 않아요.');
    if (data.totalAmount !== order.amount) throw fault(400, 'AMOUNT_MISMATCH', '결제 금액이 주문 금액과 달라요.');
    return { pgProvider: 'toss', pgPaymentId: typeof data.paymentKey === 'string' ? data.paymentKey : paymentKey, paidAmount: data.totalAmount };
  }
  throw fault(409, 'PG_NOT_READY', '아직 온라인 결제를 받을 수 없어요.');
}

/* 결제사 결제 취소(환불). 실패하면 PG_CANCEL_FAILED(502 결제사 거절 · 503 연결 실패)로 던지고, 호출자는 주문을 환불 상태로 바꾸지 않는다 */
export async function cancelPgPayment(order, reason, { fetcher = globalThis.fetch, pgConfig } = {}) {
  const provider = order?.pgProvider;
  const cancelReason = (typeof reason === 'string' && reason.trim()) ? reason.trim().slice(0, 200) : '구매자 요청 환불';
  if (!pgConfig || !pgProviderReady(provider, pgConfig)) throw fault(503, 'PG_CANCEL_FAILED', '결제사 키가 없어 결제를 취소하지 못했어요. 결제사 화면에서 먼저 취소해 주세요.', true);
  if (typeof order.pgPaymentId !== 'string' || !order.pgPaymentId) throw fault(502, 'PG_CANCEL_FAILED', '결제 번호가 없어 결제를 취소하지 못했어요.');
  let response, data, url, init;
  if (provider === 'portone-v2') {
    url = `https://api.portone.io/payments/${encodeURIComponent(order.pgPaymentId)}/cancel`;
    init = { method: 'POST', headers: { Authorization: portoneAuth(pgConfig), 'Content-Type': 'application/json' }, body: JSON.stringify({ storeId: portoneStoreIdOf(pgConfig), reason: cancelReason }) };
  } else {
    url = `https://api.tosspayments.com/v1/payments/${encodeURIComponent(order.pgPaymentId)}/cancel`;
    init = { method: 'POST', headers: { Authorization: tossAuth(pgConfig), 'Content-Type': 'application/json', 'Idempotency-Key': `${order.id}:cancel` }, body: JSON.stringify({ cancelReason }) };
  }
  try {
    response = await fetcher(url, { ...init, redirect: 'error', signal: AbortSignal.timeout(10000) });
    data = await response.json().catch(() => null);
  } catch { throw fault(503, 'PG_CANCEL_FAILED', '결제사에 연결하지 못해 결제를 취소하지 못했어요. 잠시 후 다시 시도해 주세요.', true); }
  const refused = provider === 'portone-v2' ? data?.cancellation?.status === 'FAILED' : (data?.status !== undefined && !['CANCELED', 'PARTIAL_CANCELED'].includes(data.status));
  if (!response.ok || refused) throw fault(502, 'PG_CANCEL_FAILED', '결제사가 결제 취소를 받지 않았어요. 결제사 화면에서 확인해 주세요.');
  return { pgProvider: provider, pgPaymentId: order.pgPaymentId };
}

export function createBookStore({ store, env = process.env, pgConfig = resolvePgConfig(env), fetcher = globalThis.fetch, clock = () => new Date().toISOString(), downloadTtlDays = 30 } = {}) {
  if (!store) throw new Error('store가 필요합니다.');
  const K = BOOK_KINDS;
  const keyed = (...parts) => createHmac('sha256', store.key).update(parts.join('\0')).digest('hex');
  const accountKey = accountId => keyed('book-account', String(accountId).toLowerCase());
  const receiptToken = orderId => createHmac('sha256', store.key).update('book-receipt\0' + orderId).digest('hex');
  const at = value => isoOf(value ?? clock());

  function verifyReceiptToken(orderId, token) {
    if (typeof orderId !== 'string' || !ORDER_ID.test(orderId) || typeof token !== 'string' || token.length !== 64) return false;
    return safeEqualHex(receiptToken(orderId), token);
  }

  /* 내려받기 토큰: base64url({o,k,e}).HMAC. 저장하지 않고 다시 부를 때마다 새로 낸다(갱신) */
  function downloadToken(orderId, kind, now) {
    const payload = Buffer.from(JSON.stringify({ o: orderId, k: kind, e: addDays(now, downloadTtlDays) })).toString('base64url');
    return `${payload}.${keyed('book-download', payload)}`;
  }
  function downloadTokens(order, now) {
    if (order.status !== ORDER_STATUS.paid) return null;
    const out = { expiresAt: addDays(now, downloadTtlDays) };
    for (const kind of DOWNLOAD_KINDS) out[kind] = downloadToken(order.id, kind, now);
    return out;
  }
  function verifyDownloadToken(token, { now } = {}) {
    if (typeof token !== 'string' || token.length > 512) return null;
    const [payload, signature, extra] = token.split('.');
    if (!payload || extra !== undefined || !safeEqualHex(keyed('book-download', payload), signature || '')) return null;
    let data; try { data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')); } catch { return null; }
    if (!DOWNLOAD_KINDS.includes(data?.k) || !ORDER_ID.test(data?.o || '') || !(Date.parse(data.e) > Date.parse(at(now)))) return null;
    const order = store.get(K.orders, data.o);
    // 환불 진행 중(결제사 취소 응답 대기)이면 내려받기를 막는다
    if (!order || order.status !== ORDER_STATUS.paid || order.refundingAt) return null;
    return { orderId: data.o, kind: data.k, expiresAt: data.e, lang: langOf(order) };
  }

  function newOrderId(now) {
    const month = kstMonth(now);
    for (let i = 0; i < 16; i++) { const id = `SYNK-${month}-${randomText(ORDER_ALPHABET, 6)}`; if (!store.get(K.orders, id)) return id; }
    throw fault(503, 'TEMPORARY_UNAVAILABLE', '잠시 후 다시 시도해 주세요.', true);
  }
  function newAccessCode() {
    for (let i = 0; i < 16; i++) { const code = `SYNK-${randomText(CODE_ALPHABET, 4)}-${randomText(CODE_ALPHABET, 4)}`; if (!store.get(K.codes, sha256(code))) return code; }
    throw fault(503, 'TEMPORARY_UNAVAILABLE', '잠시 후 다시 시도해 주세요.', true);
  }

  function validateOrder(input) {
    if (!input || typeof input !== 'object' || Array.isArray(input)) throw fault(400, 'INVALID_INPUT', '주문 내용을 확인해 주세요.');
    // 가격 · 금액을 포함해 정해진 칸 말고는 받지 않는다
    for (const key of Object.keys(input)) if (!ORDER_FIELDS.has(key)) throw fault(400, 'INVALID_INPUT', '주문 내용을 확인해 주세요.');
    const found = findPlan(input.productId);
    if (!found || (input.bookId !== undefined && input.bookId !== found.book.bookId)) throw fault(400, 'INVALID_INPUT', '상품을 확인해 주세요.');
    if (!PAYMENT_METHODS.includes(input.paymentMethod)) throw fault(400, 'INVALID_INPUT', '결제 수단을 확인해 주세요.');
    const currency = found.book.currency;
    // 통화별 허용 결제 수단(원화는 polar 제외, USD는 card·polar, MNT는 card·polar·tosspay·transfer)
    const allowedMethods = currency === 'KRW' ? null : currency === 'MNT' ? MNT_PAYMENT_METHODS : USD_PAYMENT_METHODS;
    if (currency === 'KRW' ? input.paymentMethod === 'polar' : !allowedMethods.includes(input.paymentMethod)) throw fault(400, 'INVALID_INPUT', '결제 수단을 확인해 주세요.');
    if (input.consentAccepted !== true) throw fault(400, 'CONSENT_REQUIRED', '구매 조건과 환불 규정에 동의해 주세요.');
    const email = typeof input.email === 'string' ? input.email.trim() : '';
    if (!email || email.length > 254 || CONTROL.test(input.email) || !EMAIL.test(email) || email.split('@')[0].length > 64) throw fault(400, 'INVALID_EMAIL', '이메일 주소를 확인해 주세요.');
    // 현금영수증은 원화 주문에만 해당한다. 다른 통화 주문은 증빙 없음이 기본이다
    const receiptType = input.receiptType ?? (currency === 'KRW' ? 'cash' : 'none');
    if (!RECEIPT_TYPES.includes(receiptType)) throw fault(400, 'INVALID_INPUT', '증빙 종류를 확인해 주세요.');
    const receiptNumber = input.receiptNumber ?? '';
    if (typeof receiptNumber !== 'string' || receiptNumber.length > 32 || !/^[0-9-]*$/.test(receiptNumber) || (receiptType === 'none' && receiptNumber)) throw fault(400, 'INVALID_INPUT', '증빙 번호를 확인해 주세요.');
    const source = input.source ?? 'web';
    if (!ORDER_SOURCES.includes(source)) throw fault(400, 'INVALID_INPUT', '주문 경로를 확인해 주세요.');
    const requestId = input.requestId ?? null;
    if (requestId !== null && (typeof requestId !== 'string' || !UUID.test(requestId))) throw fault(400, 'INVALID_INPUT', '요청 번호를 확인해 주세요.');
    const consentVersion = input.consentVersion ?? null;
    if (consentVersion !== null && (typeof consentVersion !== 'string' || !consentVersion.trim() || consentVersion.length > 40 || CONTROL.test(consentVersion))) throw fault(400, 'INVALID_INPUT', '동의 버전을 확인해 주세요.');
    return { ...found, paymentMethod: input.paymentMethod, email: email.toLowerCase(), receiptType, receiptNumber, source, requestId: requestId && requestId.toLowerCase(), consentVersion: consentVersion ? consentVersion.trim() : null };
  }

  function secretOf(order) { try { return store.decrypt(order.secret); } catch { return {}; } }
  function paymentParams(order) {
    if (order.status === ORDER_STATUS.reserved) return { provider: 'none', mode: 'preorder_ready', message: '지금은 예약 접수만 받아요. 결제 창이 열리면 적어 주신 이메일로 안내해 드려요.' };
    if (order.status !== ORDER_STATUS.pending) return null;
    const currency = currencyOf(order);
    const base = { mode: 'pg_live', orderId: order.id, orderName: order.orderName, amount: order.amount, currency, paymentMethod: order.paymentMethod };
    // 국내 PG 결제창은 원화 주문에만 연다
    if (currency !== 'KRW') return null;
    if (order.pgProvider === 'portone-v2' && pgConfig.provider === 'portone-v2') return { ...base, provider: 'portone-v2', storeId: pgConfig.storeId, channelKey: pgConfig.channelKey, paymentId: order.id };
    if (order.pgProvider === 'toss' && pgConfig.provider === 'toss') return { ...base, provider: 'toss', clientKey: pgConfig.clientKey };
    return null;
  }
  function publicOrder(order, { now, withCode = false } = {}) {
    const out = { orderId: order.id, status: order.status, bookId: order.bookId, productId: order.productId, title: order.title, planName: order.planName, weeks: order.weeks,
      amount: order.amount, supplyPrice: order.supplyPrice, vat: order.vat, currency: currencyOf(order), lang: langOf(order), paymentMethod: order.paymentMethod, receiptType: order.receiptType, source: order.source,
      mode: order.mode, createdAt: order.createdAt, paidAt: order.paidAt || null, refundedAt: order.refundedAt || null, updatesUntil: order.updatesUntil || null,
      linkedToAccount: Boolean(order.accountKey), webbookUrl: BOOK_CATALOG[order.bookId]?.webbookUrl || null };
    if (order.status === ORDER_STATUS.paid) {
      out.downloads = downloadTokens(order, now);
      if (withCode && order.accessCodeSecret) { try { out.accessCode = store.decrypt(order.accessCodeSecret).code; } catch { /* 키가 바뀐 줄은 코드를 보이지 않는다 */ } }
    }
    const payment = paymentParams(order);
    if (payment) out.payment = payment;
    return out;
  }

  function createOrder(input, { accountId = null, now } = {}) {
    const stamp = at(now);
    if (accountId !== null && !UUID.test(String(accountId))) throw fault(400, 'INVALID_INPUT');
    const value = validateOrder(input);
    const owner = accountId ? accountKey(accountId) : null;
    return store.transaction(() => {
      const requestKey = value.requestId ? keyed('book-request', owner || ('email:' + value.email), value.requestId) : null;
      if (requestKey) {
        const prior = store.get(K.requests, requestKey), existing = prior && store.get(K.orders, prior.orderId);
        if (existing) {
          // 같은 요청 번호면 상품 · 결제 수단 · 이메일 · 증빙까지 모두 같아야 같은 주문이다
          const secret = secretOf(existing);
          if (existing.productId !== value.plan.productId || existing.paymentMethod !== value.paymentMethod || secret.email !== value.email
            || existing.receiptType !== value.receiptType || (secret.receiptNumber ?? '') !== value.receiptNumber) throw fault(409, 'REQUEST_CONFLICT', '같은 요청 번호로 다른 주문을 보냈어요.');
          return { order: publicOrder(existing, { now: stamp, withCode: true }), receiptToken: receiptToken(existing.id), duplicate: true };
        }
      }
      // 통화별 결제 설정. 원화가 아닌 주문은 국내 PG가 켜져 있어도 예약 접수다
      const currency = value.book.currency, route = pgForCurrency(pgConfig, currency);
      const id = newOrderId(stamp), live = route.mode === 'pg_live' && route.provider !== 'none';
      const order = { id, bookId: value.book.bookId, lang: value.book.lang, currency, productId: value.plan.productId, title: value.book.title, planName: value.plan.name, orderName: `${value.book.title} (${value.plan.name})`,
        weeks: value.plan.weeks, amount: value.plan.price, supplyPrice: value.plan.supplyPrice, vat: value.plan.vat, paymentMethod: value.paymentMethod, receiptType: value.receiptType,
        ...(Number.isSafeInteger(value.plan.usdEquivalent) ? { usdEquivalent: value.plan.usdEquivalent } : {}), ...(Number.isSafeInteger(value.plan.krwEquivalent) ? { krwEquivalent: value.plan.krwEquivalent } : {}),
        source: value.source, status: live ? ORDER_STATUS.pending : ORDER_STATUS.reserved, mode: live ? 'pg_live' : 'preorder_ready', pgProvider: live ? route.provider : null,
        accountKey: owner, emailKey: keyed('book-email', value.email), requestKey,
        secret: store.encrypt({ email: value.email, receiptNumber: value.receiptNumber, accountId: accountId ? String(accountId).toLowerCase() : null }),
        consentAt: stamp, ...(value.consentVersion ? { consentVersion: value.consentVersion } : {}), createdAt: stamp, updatedAt: stamp };
      store.put(K.orders, id, order);
      if (requestKey) store.put(K.requests, requestKey, { orderId: id, createdAt: stamp });
      return { order: publicOrder(order, { now: stamp }), receiptToken: receiptToken(id), duplicate: false };
    });
  }

  function getOrder(orderId) { const order = typeof orderId === 'string' && ORDER_ID.test(orderId) ? store.get(K.orders, orderId) : null; if (!order) throw fault(404, 'ORDER_NOT_FOUND', '주문을 찾을 수 없어요.'); return order; }
  function readOrder(orderId, token, { now } = {}) {
    if (!verifyReceiptToken(orderId, token)) throw fault(403, 'INVALID_RECEIPT_TOKEN', '주문 확인 정보가 맞지 않아요.');
    return publicOrder(getOrder(orderId), { now: at(now), withCode: true });
  }

  function grantEntitlement(order, owner, stamp, via) {
    const existing = store.get(K.entitlements, order.id);
    if (existing && !existing.revokedAt) {
      if (existing.accountKey !== owner) throw fault(409, 'ALREADY_CLAIMED', '이미 다른 계정 서재에 연결된 주문이에요.');
      return { entitlement: existing, duplicate: true };
    }
    const row = { id: order.id, orderId: order.id, accountKey: owner, bookId: order.bookId, productId: order.productId, weeks: order.weeks, via, grantedAt: stamp, updatesUntil: order.updatesUntil, revokedAt: null };
    store.put(K.entitlements, order.id, row);
    return { entitlement: row, duplicate: false };
  }

  function settleOrderPaid(orderId, { pgProvider = 'manual', pgPaymentId = null, paidAmount, now, actor = 'system' } = {}) {
    const stamp = at(now);
    return store.transaction(() => {
      const order = getOrder(orderId);
      if (order.status === ORDER_STATUS.refunded) throw fault(409, 'ORDER_REFUNDED', '환불된 주문이에요.');
      if (order.status === ORDER_STATUS.paid) {
        // 다시 불러도 최초 정산과 같은 모양(accessCode · entitled)으로 돌려준다
        const shown = publicOrder(order, { now: stamp, withCode: true }), entitlement = store.get(K.entitlements, order.id);
        return { order: shown, receiptToken: receiptToken(order.id), accessCode: shown.accessCode ?? null, entitled: Boolean(entitlement && !entitlement.revokedAt), duplicate: true };
      }
      if (!Number.isSafeInteger(paidAmount) || paidAmount !== order.amount) throw fault(400, 'AMOUNT_MISMATCH', '결제 금액이 주문 금액과 달라요.');
      if (typeof pgProvider !== 'string' || !/^[a-z0-9-]{1,20}$/.test(pgProvider)) throw fault(400, 'INVALID_INPUT');
      if (pgPaymentId !== null && (typeof pgPaymentId !== 'string' || pgPaymentId.length > 200 || CONTROL.test(pgPaymentId))) throw fault(400, 'INVALID_INPUT');
      if (pgPaymentId) {
        const reused = store.db.prepare("SELECT id FROM documents WHERE kind=? AND json_extract(body,'$.pgProvider')=? AND json_extract(body,'$.pgPaymentId')=? AND id<>?").get(K.orders, pgProvider, pgPaymentId, order.id);
        if (reused) throw fault(409, 'PAYMENT_REUSED', '이미 다른 주문에 쓰인 결제예요.');
      }
      const code = newAccessCode(), codeHash = sha256(code);
      store.put(K.codes, codeHash, { id: codeHash, orderId: order.id, codeHash, createdAt: stamp, revokedAt: null });
      const paid = { ...order, status: ORDER_STATUS.paid, pgProvider, pgPaymentId, paidAmount, settledCurrency: currencyOf(order), settledAmount: paidAmount ?? order.amount, paidAt: stamp, paidBy: typeof actor === 'string' ? actor.slice(0, 80) : 'system',
        accessCodeHash: codeHash, accessCodeSecret: store.encrypt({ code }), updatesUntil: addDays(stamp, order.weeks * 7), updatedAt: stamp };
      store.put(K.orders, order.id, paid);
      let entitlement = null;
      if (paid.accountKey) entitlement = grantEntitlement(paid, paid.accountKey, stamp, 'purchase').entitlement;
      return { order: publicOrder(paid, { now: stamp, withCode: true }), receiptToken: receiptToken(order.id), accessCode: code, entitled: Boolean(entitlement), duplicate: false };
    });
  }

  async function confirmOrder(orderId, token, payment = {}, { now } = {}) {
    if (!verifyReceiptToken(orderId, token)) throw fault(403, 'INVALID_RECEIPT_TOKEN', '주문 확인 정보가 맞지 않아요.');
    const order = getOrder(orderId);
    if (order.status === ORDER_STATUS.paid) return settleOrderPaid(orderId, { now });
    if (order.status === ORDER_STATUS.refunded) throw fault(409, 'ORDER_REFUNDED', '환불된 주문이에요.');
    // 기본 결제사가 바뀌어도 이 주문을 연 결제사의 키가 남아 있으면 확인한다
    if (order.status !== ORDER_STATUS.pending || !pgProviderReady(order.pgProvider, pgConfig)) throw fault(409, 'PG_NOT_READY', '아직 온라인 결제를 받을 수 없어요.');
    const verified = await verifyPgPayment(order, payment, { fetcher, pgConfig });
    return settleOrderPaid(orderId, { ...verified, now, actor: 'pg:' + verified.pgProvider });
  }

  /* 포트원 웹훅: 서명 확인 → 결제 조회 → 정산(Paid) 또는 환불 반영(Cancelled). 같은 웹훅이 여러 번 와도 한 번만 반영한다 */
  async function handlePortoneWebhook(rawBody, headers, { now } = {}) {
    const secret = pgConfig.secrets.portoneWebhookSecret;
    // 기본 결제사를 토스로 바꾼 뒤에도 포트원으로 연 주문의 웹훅은 받는다(키가 남아 있을 때)
    if (!secret || !pgProviderReady('portone-v2', pgConfig)) throw fault(503, 'WEBHOOK_DISABLED', '웹훅을 받지 않아요.');
    if (!verifyPortoneWebhook(rawBody, headers, secret, { now: Date.parse(at(now)) })) throw fault(401, 'INVALID_SIGNATURE', '서명이 맞지 않아요.');
    let event; try { event = JSON.parse(Buffer.isBuffer(rawBody) ? rawBody.toString('utf8') : String(rawBody)); } catch { throw fault(400, 'INVALID_INPUT'); }
    const paymentId = event?.data?.paymentId;
    if ((event?.type !== 'Transaction.Paid' && event?.type !== 'Transaction.Cancelled') || typeof paymentId !== 'string') return { received: true, ignored: true };
    if (event.data.storeId !== undefined && event.data.storeId !== portoneStoreIdOf(pgConfig)) return { received: true, ignored: true };
    const order = ORDER_ID.test(paymentId) ? store.get(K.orders, paymentId) : null;
    if (!order) return { received: true, ignored: true };
    if (event.type === 'Transaction.Cancelled') return portoneCancelled(order, { now });
    if (order.status === ORDER_STATUS.paid) return { received: true, orderId: order.id, status: order.status, duplicate: true };
    if (order.status !== ORDER_STATUS.pending) return { received: true, ignored: true };
    const verified = await verifyPgPayment(order, { paymentId }, { fetcher, pgConfig });
    const result = settleOrderPaid(order.id, { ...verified, now, actor: 'pg:webhook' });
    return { received: true, orderId: order.id, status: result.order.status, duplicate: result.duplicate };
  }

  /* 포트원 콘솔 · 결제사 쪽에서 취소된 결제: 단건 조회로 CANCELLED를 확인한 뒤에만 환불로 옮기고 코드 · 서재 권한을 거둔다 */
  async function portoneCancelled(order, { now }) {
    if (order.status === ORDER_STATUS.refunded) return { received: true, orderId: order.id, status: order.status, duplicate: true };
    if (order.status !== ORDER_STATUS.paid || order.pgProvider !== 'portone-v2' || order.pgPaymentId !== order.id) return { received: true, ignored: true };
    const data = await fetchPortonePayment(order.id, { fetcher, pgConfig });
    if (data?.status !== 'CANCELLED') return { received: true, orderId: order.id, status: order.status, ignored: true };
    const stamp = at(now);
    return store.transaction(() => {
      const latest = getOrder(order.id);
      if (latest.status === ORDER_STATUS.refunded) return { received: true, orderId: latest.id, status: latest.status, duplicate: true };
      if (latest.status !== ORDER_STATUS.paid) return { received: true, ignored: true };
      const next = applyRefund(latest, stamp, { refundForced: false, refundReason: null, refundVia: 'pg:webhook', pgCancelRequired: false, pgCancelledAt: stamp });
      return { received: true, orderId: next.id, status: next.status, duplicate: false };
    });
  }

  function claimOrderForAccount(accountId, { orderId, accessCode } = {}, now) {
    const stamp = at(now);
    if (!UUID.test(String(accountId || ''))) throw fault(401, 'AUTH_REQUIRED');
    const code = normalizeAccessCode(accessCode);
    if (typeof orderId !== 'string' || !ORDER_ID.test(orderId.toUpperCase()) || !code) throw fault(400, 'INVALID_CODE', '주문 번호와 열람 코드를 확인해 주세요.');
    const owner = accountKey(accountId);
    return store.transaction(() => {
      const order = store.get(K.orders, orderId.toUpperCase());
      // 없는 주문 · 미결제 · 틀린 코드는 같은 답이다(주문 번호 존재 여부를 알려 주지 않는다)
      const valid = order && order.status === ORDER_STATUS.paid && safeEqualHex(order.accessCodeHash || '0'.repeat(64), sha256(code)) && !store.get(K.codes, order.accessCodeHash)?.revokedAt;
      if (!valid) throw fault(400, 'INVALID_CODE', '주문 번호와 열람 코드를 확인해 주세요.');
      if (order.accountKey && order.accountKey !== owner) throw fault(409, 'ALREADY_CLAIMED', '이미 다른 계정 서재에 연결된 주문이에요.');
      const { entitlement, duplicate } = grantEntitlement(order, owner, stamp, 'code');
      // 서재 연결만 한다. 웹북 로그인 · 파일 내려받기 전까지는 7일 환불 가능 상태를 그대로 둔다(codeActivatedAt을 쓰지 않는다)
      const next = { ...order, accountKey: owner, updatedAt: stamp };
      store.put(K.orders, order.id, next);
      return { orderId: order.id, duplicate, owned: ownedRow(next, entitlement, stamp) };
    });
  }

  function recordUsage(orderId, kind, now) {
    if (kind !== 'download' && kind !== 'code_activate') throw fault(400, 'INVALID_INPUT');
    const stamp = at(now), field = kind === 'download' ? 'downloadedAt' : 'codeActivatedAt';
    return store.transaction(() => {
      const order = getOrder(orderId);
      if (order.status !== ORDER_STATUS.paid) throw fault(409, 'ORDER_NOT_PAID', '결제가 끝난 주문이 아니에요.');
      if (order.refundingAt) throw fault(409, 'REFUND_IN_PROGRESS', '이 주문의 환불을 처리하고 있어요.', true);
      if (order[field]) return { orderId: order.id, [field]: order[field], first: false };
      store.put(K.orders, order.id, { ...order, [field]: stamp, updatedAt: stamp });
      return { orderId: order.id, [field]: stamp, first: true };
    });
  }

  function refundEligibility(order, now) {
    const reasons = [];
    if (order.downloadedAt) reasons.push('DOWNLOADED');
    if (order.codeActivatedAt) reasons.push('CODE_ACTIVATED');
    if (order.paidAt && Date.parse(at(now)) - Date.parse(order.paidAt) > REFUND_WINDOW_DAYS * DAY) reasons.push('WINDOW_EXPIRED');
    return { canRefund: order.status === ORDER_STATUS.paid && reasons.length === 0, reasons };
  }

  /* 환불 반영(트랜잭션 안에서만 부른다): 코드 · 서재 권한 회수, 주문을 REFUNDED로 */
  function applyRefund(order, stamp, extra) {
    if (order.accessCodeHash) { const row = store.get(K.codes, order.accessCodeHash); if (row && !row.revokedAt) store.put(K.codes, row.id, { ...row, revokedAt: stamp }); }
    const entitlement = store.get(K.entitlements, order.id);
    if (entitlement && !entitlement.revokedAt) store.put(K.entitlements, order.id, { ...entitlement, revokedAt: stamp });
    const next = { ...order, status: ORDER_STATUS.refunded, refundedAt: stamp, accessCodeSecret: null, ...extra, refundingAt: null, updatedAt: stamp };
    store.put(K.orders, order.id, next);
    return next;
  }
  // 결제사 취소 API를 부르는 곳(포트원 · 토스). 이 결제사 주문은 환불 때 결제사 쪽 취소도 있어야 한다
  const PG_CANCEL_PROVIDERS = ['portone-v2', 'toss'];
  const refunding = new Set();
  const refundedView = (order, stamp) => ({ order: publicOrder(order, { now: stamp }), canRefund: false, reasons: [], forced: Boolean(order.refundForced),
    pgCancelRequired: order.pgCancelRequired ?? Boolean(order.pgProvider && order.pgProvider !== 'manual'), pgCancelled: Boolean(order.pgCancelledAt), duplicate: true });

  /* 관리자 환불. 포트원 · 토스 결제는 결제사 취소가 성공해야만 REFUNDED가 된다.
     skipPgCancel(관리자가 결제사 화면에서 이미 취소함)이나 manual 정산만 외부 호출을 건너뛴다 */
  async function refundOrder(orderId, { force = false, reason = '', skipPgCancel = false, now } = {}) {
    const stamp = at(now);
    if (typeof reason !== 'string' || reason.length > 500 || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(reason)) throw fault(400, 'INVALID_INPUT', '환불 사유를 확인해 주세요.');
    if (typeof skipPgCancel !== 'boolean') throw fault(400, 'INVALID_INPUT');
    if (refunding.has(orderId)) throw fault(409, 'REFUND_IN_PROGRESS', '이 주문의 환불을 처리하고 있어요. 잠시 후 다시 확인해 주세요.', true);
    refunding.add(orderId);
    try {
      const refundReason = reason.trim() ? store.encrypt({ reason: reason.trim() }) : null;
      const finish = (order, eligibility, callPg) => {
        const next = applyRefund(order, stamp, { refundForced: !eligibility.canRefund, refundReason, refundVia: 'admin',
          pgCancelRequired: !skipPgCancel && PG_CANCEL_PROVIDERS.includes(order.pgProvider), ...(callPg ? { pgCancelledAt: stamp } : {}), ...(skipPgCancel ? { pgCancelSkipped: true } : {}) });
        return { order: publicOrder(next, { now: stamp }), canRefund: eligibility.canRefund, reasons: eligibility.reasons, forced: !eligibility.canRefund, pgCancelRequired: next.pgCancelRequired, pgCancelled: callPg, duplicate: false };
      };
      // 1단계(원자적): 상태 · 자격 확인. 결제사 취소가 필요하면 refundingAt 표식을 디스크에 남겨 그동안 내려받기 · 코드 사용을 막는다
      const prepared = store.transaction(() => {
        const order = getOrder(orderId);
        if (order.status === ORDER_STATUS.refunded) return { done: refundedView(order, stamp) };
        if (order.status !== ORDER_STATUS.paid) throw fault(409, 'ORDER_NOT_PAID', '결제가 끝난 주문만 환불할 수 있어요.');
        const eligibility = refundEligibility(order, stamp);
        if (!eligibility.canRefund && force !== true) throw Object.assign(fault(409, 'REFUND_RESTRICTED', '이미 내려받았거나 웹북 코드를 썼거나 7일이 지나 환불이 제한돼요.'), { reasons: eligibility.reasons });
        const callPg = !skipPgCancel && PG_CANCEL_PROVIDERS.includes(order.pgProvider);
        // 수동 정산 · skipPgCancel은 외부 호출이 없으니 이 트랜잭션에서 바로 끝낸다
        if (!callPg) return { done: finish(order, eligibility, false) };
        const marked = { ...order, refundingAt: stamp, updatedAt: stamp };
        store.put(K.orders, order.id, marked);
        return { order: marked, eligibility };
      });
      if (prepared.done) return prepared.done;
      try {
        await cancelPgPayment(prepared.order, reason, { fetcher, pgConfig });
      } catch (error) {
        // 결제사 취소 실패: 주문은 PAID 그대로, 이 요청이 남긴 표식만 걷는다
        store.transaction(() => {
          const current = store.get(K.orders, prepared.order.id);
          if (current && current.status === ORDER_STATUS.paid && current.refundingAt === stamp) store.put(K.orders, current.id, { ...current, refundingAt: null, updatedAt: stamp });
        });
        throw error;
      }
      // 2단계: 돈은 이미 돌려줬다. 자격을 다시 따지지 않고 반드시 REFUNDED로 마무리한다
      return store.transaction(() => {
        const latest = getOrder(orderId);
        if (latest.status === ORDER_STATUS.refunded) return refundedView(latest, stamp);
        return finish(latest, prepared.eligibility, true);
      });
    } finally { refunding.delete(orderId); }
  }

  function ownedRow(order, entitlement, stamp) {
    const book = BOOK_CATALOG[order.bookId];
    let accessCode = null;
    if (order.status === ORDER_STATUS.paid && order.accessCodeSecret) { try { accessCode = store.decrypt(order.accessCodeSecret).code || null; } catch { accessCode = null; } }
    return { orderId: order.id, bookId: order.bookId, lang: langOf(order), currency: currencyOf(order), productId: order.productId, title: book?.title || order.title, edition: book?.edition || null, planName: order.planName, weeks: order.weeks,
      grantedAt: entitlement.grantedAt, paidAt: order.paidAt, updatesUntil: order.updatesUntil, updatesActive: Date.parse(order.updatesUntil) > Date.parse(stamp),
      webbookUrl: book?.webbookUrl || null, downloads: downloadTokens(order, stamp), ...(accessCode ? { accessCode } : {}) };
  }
  const rowsBy = (kind, field, value) => store.db.prepare(`SELECT body FROM documents WHERE kind=? AND json_extract(body,'$.${field}')=? ORDER BY rowid`).all(kind, value).map(row => JSON.parse(row.body));

  function library(accountId, { now } = {}) {
    const stamp = at(now);
    if (!UUID.test(String(accountId || ''))) throw fault(401, 'AUTH_REQUIRED');
    const owner = accountKey(accountId);
    const owned = [];
    for (const entitlement of rowsBy(K.entitlements, 'accountKey', owner)) {
      if (entitlement.revokedAt) continue;
      const order = store.get(K.orders, entitlement.orderId);
      if (order?.status === ORDER_STATUS.paid) owned.push(ownedRow(order, entitlement, stamp));
    }
    const pendingOrders = rowsBy(K.orders, 'accountKey', owner).filter(order => order.status === ORDER_STATUS.reserved || order.status === ORDER_STATUS.pending)
      .map(order => ({ ...publicOrder(order, { now: stamp }), receiptToken: receiptToken(order.id) }));
    return { version: 1, mode: pgConfig.mode, pg: publicPg(pgConfig), globalPg: publicGlobalPg(), catalog: publicCatalog(), owned, pendingOrders };
  }

  function catalogView() { return { version: 1, mode: pgConfig.mode, pg: publicPg(pgConfig), globalPg: publicGlobalPg(), refundPolicy: { windowDays: REFUND_WINDOW_DAYS, restrictedAfter: ['download', 'code_activate'] }, books: publicCatalog() }; }

  function adminList({ now, status } = {}) {
    const stamp = at(now);
    const rows = store.all(K.orders).filter(order => !status || order.status === status).reverse();
    const orders = rows.map(order => {
      const secret = secretOf(order);
      return { ...publicOrder(order, { now: stamp }), email: secret.email || null, receiptNumber: secret.receiptNumber || null, pgProvider: order.pgProvider, pgPaymentId: order.pgPaymentId || null,
        paidBy: order.paidBy || null, pgCancelRequired: order.status === ORDER_STATUS.refunded ? (order.pgCancelRequired ?? null) : null, pgCancelledAt: order.pgCancelledAt || null, downloadedAt: order.downloadedAt || null, codeActivatedAt: order.codeActivatedAt || null, refundingAt: order.refundingAt || null, refundForced: Boolean(order.refundForced),
        ...(order.settledCurrency ? { settledCurrency: order.settledCurrency, settledAmount: order.settledAmount ?? null } : {}),
        refund: order.status === ORDER_STATUS.paid ? refundEligibility(order, stamp) : null };
    });
    const totals = { orders: orders.length };
    for (const value of Object.values(ORDER_STATUS)) totals[value] = orders.filter(order => order.status === value).length;
    // 통화가 다른 금액은 더하지 않는다. paidAmount는 예전처럼 원화 주문 합계, 통화별 합계는 주문 통화 · 결제 금액 기준 paidAmountByCurrency
    const paidRows = rows.filter(order => order.status === ORDER_STATUS.paid);
    totals.paidAmount = paidRows.filter(order => currencyOf(order) === 'KRW').reduce((sum, order) => sum + order.amount, 0);
    totals.paidAmountByCurrency = {};
    for (const order of paidRows) {
      const currency = currencyOf(order), amount = order.paidAmount ?? order.amount;
      totals.paidAmountByCurrency[currency] = (totals.paidAmountByCurrency[currency] || 0) + amount;
    }
    return { version: 1, mode: pgConfig.mode, pg: publicPg(pgConfig), globalPg: publicGlobalPg(), totals, orders };
  }

  return { pgConfig, catalogView, createOrder, readOrder, confirmOrder, settleOrderPaid, handlePortoneWebhook, verifyPgPayment: (order, payment) => verifyPgPayment(order, payment, { fetcher, pgConfig }),
    claimOrderForAccount, recordUsage, refundOrder, refundEligibility, library, adminList, verifyReceiptToken, receiptToken, verifyDownloadToken, getOrder };
}
