import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';

// SYNK 1호 도서 자체결제(홈페이지 + 솔리오 PC 앱 공용).
// - 값은 서버 원장(BOOK_CATALOG)만 믿는다. 클라이언트가 보낸 가격 · 금액 칸은 받지 않는다.
// - 구매자 이메일 · 증빙 번호 · 원문 열람 코드는 store.encrypt 안에만 둔다. 줄 밖에는 HMAC(찾기 열쇠)과 sha256(코드 해시)만 남긴다.
// - 계정은 HMAC(accountKey)로만 찾는다. 계정 번호 원문은 암호화 칸 안에 있다.
// - PG(포트원 v2 · 토스페이먼츠) 키가 모두 있을 때만 pg_live, 아니면 preorder_ready(예약 접수)다. 공개 응답에는 공개 키만 나간다.
// - 통화 격리: 포트원 · 토스는 KRW 주문만 연다. USD · MNT 주문은 Polar.sh(글로벌 MoR) 웹훅 시크릿과 그 상품의 https 체크아웃 링크가 있고 카드 · Polar 결제일 때만 pg_live, 아니면 예약 접수다.

export const BOOK_KINDS = Object.freeze({ orders: 'bookOrders', requests: 'bookOrderRequests', entitlements: 'bookEntitlements', codes: 'bookAccessCodes' });
export const PAYMENT_METHODS = Object.freeze(['card', 'tosspay', 'kakaopay', 'naverpay', 'transfer', 'polar']);
// 국내 PG(포트원 · 토스)는 원화 결제만 받는다. 다른 통화 주문을 국내 PG 결제창으로 열면 오청구가 된다
export const DOMESTIC_PG_PROVIDERS = Object.freeze(['portone-v2', 'toss']);
// 통화별 허용 결제 수단. USD는 해외 카드 · Polar만, MNT는 해외/재한/현지 예약(카드 · Polar · 토스페이 · 계좌/QPay) 허용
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
// Polar 결제창 주소는 https만 받는다. 형식이 틀리면 없는 것으로 본다
const httpsUrl = value => { const raw = text(value); if (!raw) return ''; try { return new URL(raw).protocol === 'https:' ? raw : ''; } catch { return ''; } };
// 상품별 Polar 체크아웃 링크 환경 변수. 상품마다 Polar 쪽 상품 · 가격이 달라 링크 하나로 모든 상품을 열 수 없다
export const POLAR_CHECKOUT_ENV = Object.freeze({ 'ai-manual-en-12w': 'POLAR_CHECKOUT_URL_EN_12W', 'ai-manual-en-24w': 'POLAR_CHECKOUT_URL_EN_24W', 'ai-manual-mn-12w': 'POLAR_CHECKOUT_URL_MN_12W', 'ai-manual-mn-24w': 'POLAR_CHECKOUT_URL_MN_24W' });
/* 상품별 https 체크아웃 링크 맵. POLAR_CHECKOUT_URLS(JSON)를 먼저 읽고 개별 키가 덮어쓴다. https가 아니거나 Polar 판매 상품이 아니면 버린다 */
function polarCheckoutUrlsOf(env) {
  const out = {};
  let fromJson = null;
  try { const raw = text(env.POLAR_CHECKOUT_URLS); fromJson = raw ? JSON.parse(raw) : null; } catch { fromJson = null; }
  if (fromJson && typeof fromJson === 'object' && !Array.isArray(fromJson)) {
    for (const productId of Object.keys(POLAR_CHECKOUT_ENV)) if (Object.hasOwn(fromJson, productId)) { const url = httpsUrl(fromJson[productId]); if (url) out[productId] = url; }
  }
  for (const [productId, envName] of Object.entries(POLAR_CHECKOUT_ENV)) { const url = httpsUrl(env[envName]); if (url) out[productId] = url; }
  return out;
}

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
  const polar = { webhookSecret: text(env.POLAR_WEBHOOK_SECRET) };
  const polarCheckoutUrls = Object.freeze(polarCheckoutUrlsOf(env));
  // 웹훅 시크릿과 상품별 https 체크아웃 링크가 최소 하나 있어야 pg_live다. API 토큰만으로는 결제창을 열지 않는다
  const polarReady = Boolean(polar.webhookSecret && Object.keys(polarCheckoutUrls).length > 0);
  let provider = 'none';
  if (asked === 'portone-v2') provider = portoneReady ? 'portone-v2' : 'none';
  else if (asked === 'toss') provider = tossReady ? 'toss' : 'none';
  else if (asked === '' || asked === 'auto') provider = portoneReady ? 'portone-v2' : tossReady ? 'toss' : 'none';
  // 포트원 TEST 채널 결제는 SYNK_BOOK_ALLOW_TEST_CHANNEL=1일 때만 실구매로 인정한다
  // mode · provider는 원화(KRW) 주문 기준 그대로다. 원화가 아닌 주문은 globalPg(Polar)만 본다
  const config = { mode: provider === 'none' ? 'preorder_ready' : 'pg_live', provider, requested: asked || 'auto', allowTestChannel: text(env.SYNK_BOOK_ALLOW_TEST_CHANNEL) === '1',
    globalPg: Object.freeze({ mode: polarReady ? 'pg_live' : 'preorder_ready', provider: polarReady ? 'polar' : 'none', liveProducts: Object.freeze(polarReady ? Object.keys(polarCheckoutUrls).sort() : []) }) };
  if (provider === 'portone-v2') Object.assign(config, { storeId: portone.storeId, channelKey: portone.channelKey });
  if (provider === 'toss') Object.assign(config, { clientKey: toss.clientKey });
  // 시크릿은 열거되지 않는 칸에 둔다. JSON.stringify나 펼치기로 새어 나가지 않는다
  // 결제사를 바꾸는 중에도 앞 결제사로 연 주문을 확인 · 취소할 수 있게 상점 번호도 함께 둔다
  Object.defineProperty(config, 'secrets', { value: Object.freeze({ portoneApiSecret: portone.apiSecret, portoneStoreId: portone.storeId, portoneWebhookSecret: portone.webhookSecret, tossSecretKey: toss.secretKey,
    polarWebhookSecret: polar.webhookSecret, polarCheckoutUrls }), enumerable: false });
  return Object.freeze(config);
}

export function publicPg(config) {
  const out = { mode: config.mode, provider: config.provider };
  if (config.provider === 'portone-v2') Object.assign(out, { storeId: config.storeId, channelKey: config.channelKey });
  if (config.provider === 'toss') Object.assign(out, { clientKey: config.clientKey });
  return out;
}

/* 주문 통화로 어느 결제 설정을 쓰는지. KRW는 국내 PG, 그 밖의 통화는 Polar뿐이다 */
export function pgForCurrency(config, currency) {
  if (currency === 'KRW') return { mode: config.mode, provider: config.provider };
  const global = config.globalPg || { mode: 'preorder_ready', provider: 'none' };
  return { mode: global.mode, provider: global.provider };
}
export const publicGlobalPg = config => ({ mode: config.globalPg?.mode || 'preorder_ready', provider: config.globalPg?.provider || 'none', liveProducts: [...(config.globalPg?.liveProducts || [])] });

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

/* Standard Webhooks 서명 확인(포트원 v2 · Polar.sh 공용). webhook-id · webhook-timestamp · webhook-signature(v1,<base64> 여러 개)
   whsec_<base64> 시크릿은 base64를 풀어 키로, 그 밖의 시크릿(Polar 원문 시크릿 등)은 UTF-8 바이트 그대로 키로 쓴다.
   rawWhsecKey: Polar 기존 엔드포인트는 whsec_... 문자열 전체를 UTF-8 키로 서명하므로 그 키도 후보로 함께 대조한다 */
function verifyStandardWebhook(rawBody, headers, secret, { now = Date.now(), toleranceSeconds = 300, rawWhsecKey = false } = {}) {
  if (typeof secret !== 'string' || !secret) return false;
  const header = name => { const value = headers?.[name] ?? headers?.[name.toLowerCase()]; return Array.isArray(value) ? value[0] : value; };
  const id = header('webhook-id'), timestamp = header('webhook-timestamp'), signatures = header('webhook-signature');
  if (typeof id !== 'string' || !id || id.length > 256 || typeof timestamp !== 'string' || !/^\d{1,12}$/.test(timestamp) || typeof signatures !== 'string' || signatures.length > 4096) return false;
  const stamp = typeof now === 'number' ? now : Date.parse(now);
  if (Math.abs(Math.floor(stamp / 1000) - Number(timestamp)) > toleranceSeconds) return false;
  const raw = Buffer.isBuffer(rawBody) ? rawBody : Buffer.from(String(rawBody ?? ''), 'utf8');
  const keys = secret.startsWith('whsec_') ? [Buffer.from(secret.slice(6), 'base64'), ...(rawWhsecKey ? [Buffer.from(secret, 'utf8')] : [])] : [Buffer.from(secret, 'utf8')];
  const signed = Buffer.concat([Buffer.from(`${id}.${timestamp}.`), raw]);
  const expectedList = keys.filter(key => key.length).map(key => createHmac('sha256', key).update(signed).digest());
  if (!expectedList.length) return false;
  let valid = false;
  for (const part of signatures.split(' ')) {
    const [version, value] = part.split(',');
    if (version !== 'v1' || !value) continue;
    const given = Buffer.from(value, 'base64');
    // 후보 키를 모두 끝까지 대조한다
    for (const expected of expectedList) if (given.length === expected.length && timingSafeEqual(given, expected)) valid = true;
  }
  return valid;
}
export function verifyPortoneWebhook(rawBody, headers, secret, opts) { return verifyStandardWebhook(rawBody, headers, secret, opts); }
// Polar: whsec_ 시크릿은 Base64 디코딩 키(Standard Webhooks)와 원문 UTF-8 키(기존 엔드포인트) 어느 쪽 서명이든 받는다
export function verifyPolarWebhook(rawBody, headers, secret, opts = {}) { return verifyStandardWebhook(rawBody, headers, secret, { ...opts, rawWhsecKey: true }); }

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
    if (!order || order.status !== ORDER_STATUS.paid) return null;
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
    if (order.pgProvider === 'polar' && currency !== 'KRW' && pgConfig.globalPg?.provider === 'polar') {
      const checkoutUrls = pgConfig.secrets?.polarCheckoutUrls || {};
      const checkoutBase = Object.hasOwn(checkoutUrls, order.productId) ? checkoutUrls[order.productId] : '';
      let checkoutUrl = null;
      // Polar 커스텀 필드 키는 소문자 slug(order_id)다
      if (checkoutBase) { const url = new URL(checkoutBase); url.searchParams.set('custom_field_data.order_id', order.id); checkoutUrl = url.toString(); }
      return { ...base, provider: 'polar', ...(checkoutUrl ? { checkoutUrl } : {}) };
    }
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
      // 통화별 결제 설정. 원화가 아닌 주문은 국내 PG가 켜져 있어도 Polar가 없으면 예약 접수다
      const currency = value.book.currency, route = pgForCurrency(pgConfig, currency);
      // 원화가 아닌 주문은 그 상품의 Polar 체크아웃 링크가 있고 카드 · Polar 결제일 때만 결제창을 연다. MNT 토스페이 · 계좌이체는 예약 접수다
      const polarLink = currency === 'KRW' || Object.hasOwn(pgConfig.secrets?.polarCheckoutUrls || {}, value.plan.productId);
      const polarMethod = currency === 'KRW' || value.paymentMethod === 'card' || value.paymentMethod === 'polar';
      const id = newOrderId(stamp), live = route.mode === 'pg_live' && route.provider !== 'none' && polarLink && polarMethod;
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

  function settleOrderPaid(orderId, { pgProvider = 'manual', pgPaymentId = null, paidAmount, settledCurrency, settledAmount, now, actor = 'system' } = {}) {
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
      // 실제 정산 통화 · 금액(MNT 주문을 Polar에서 USD로 받은 경우 등). 없으면 주문 통화 · 결제 금액
      const settled = { currency: settledCurrency ?? currencyOf(order), amount: settledAmount ?? paidAmount ?? order.amount };
      if (typeof settled.currency !== 'string' || !/^[A-Z]{3}$/.test(settled.currency) || typeof settled.amount !== 'number' || !Number.isFinite(settled.amount) || settled.amount < 0) throw fault(400, 'INVALID_INPUT');
      if (pgPaymentId) {
        const reused = store.db.prepare("SELECT id FROM documents WHERE kind=? AND json_extract(body,'$.pgProvider')=? AND json_extract(body,'$.pgPaymentId')=? AND id<>?").get(K.orders, pgProvider, pgPaymentId, order.id);
        if (reused) throw fault(409, 'PAYMENT_REUSED', '이미 다른 주문에 쓰인 결제예요.');
      }
      const code = newAccessCode(), codeHash = sha256(code);
      store.put(K.codes, codeHash, { id: codeHash, orderId: order.id, codeHash, createdAt: stamp, revokedAt: null });
      const paid = { ...order, status: ORDER_STATUS.paid, pgProvider, pgPaymentId, paidAmount, settledCurrency: settled.currency, settledAmount: settled.amount, paidAt: stamp, paidBy: typeof actor === 'string' ? actor.slice(0, 80) : 'system',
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
    // Polar 결제는 서명된 웹훅(order.paid)으로만 확정한다
    if (order.status === ORDER_STATUS.pending && order.pgProvider === 'polar') throw fault(409, 'AWAITING_PG_WEBHOOK', '결제사 확인을 기다리고 있어요. 잠시 후 다시 확인해 주세요.', true);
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

  /* Polar가 말한 결제 금액(최소 단위 cents)이 이 주문과 맞는지. USD 주문은 amount×100, MNT 주문은 MNT×100 또는 USD 환산가×100 */
  function polarExpectedAmount(order, polarCurrency) {
    const currency = currencyOf(order);
    if (currency === 'KRW') return null;
    if (polarCurrency === currency) return order.amount * 100;
    const usd = order.usdEquivalent ?? findPlan(order.productId)?.plan.usdEquivalent;
    if (polarCurrency === 'USD' && currency === 'MNT' && Number.isSafeInteger(usd)) return usd * 100;
    return null;
  }

  /* Polar.sh(글로벌 MoR) 웹훅: 서명 확인 → order.paid는 통화 · 금액 확인 뒤 정산, order.refunded(전액)는 환불 반영. 같은 웹훅이 여러 번 와도 한 번만 반영한다 */
  async function handlePolarWebhook(rawBody, headers, { now } = {}) {
    const secret = pgConfig.secrets?.polarWebhookSecret;
    if (!secret) throw fault(503, 'WEBHOOK_DISABLED', '웹훅을 받지 않아요.');
    if (!verifyPolarWebhook(rawBody, headers, secret, { now: Date.parse(at(now)) })) throw fault(401, 'INVALID_SIGNATURE', '서명이 맞지 않아요.');
    let event; try { event = JSON.parse(Buffer.isBuffer(rawBody) ? rawBody.toString('utf8') : String(rawBody)); } catch { throw fault(400, 'INVALID_INPUT'); }
    const type = event?.type, data = event?.data;
    if ((type !== 'order.paid' && type !== 'order.refunded') || !data || typeof data !== 'object') return { ok: true, ignored: true };
    // Polar 커스텀 필드 slug는 소문자 order_id다. 예전 표기(orderId)도 함께 읽는다
    const orderId = data.metadata?.order_id || data.metadata?.orderId || data.custom_field_data?.order_id || data.custom_field_data?.orderId;
    const order = typeof orderId === 'string' && ORDER_ID.test(orderId) ? store.get(K.orders, orderId) : null;
    if (!order) return { ok: true, ignored: true };
    const polarId = typeof data.id === 'string' && data.id && data.id.length <= 200 && !CONTROL.test(data.id) ? data.id : null;
    const stamp = at(now);
    if (type === 'order.refunded') {
      if (order.pgProvider !== 'polar' || (order.pgPaymentId && polarId !== order.pgPaymentId)) return { ok: true, ignored: true };
      const fullRefund = data.status === undefined || data.status === 'refunded';
      if (order.status === ORDER_STATUS.refunded) {
        // 관리자가 Polar 대시보드 환불 뒤 skipPgCancel로 먼저 마감한 주문: 결제사 환불 확인 시각 · 결제 번호를 채워 대사 이력을 완성한다
        if (fullRefund && !order.pgCancelledAt) {
          store.transaction(() => {
            const latest = getOrder(order.id);
            if (latest.status === ORDER_STATUS.refunded && !latest.pgCancelledAt) store.put(K.orders, latest.id, { ...latest, pgCancelledAt: stamp, pgPaymentId: latest.pgPaymentId || polarId, updatedAt: stamp });
          });
        }
        return { ok: true, received: true, orderId: order.id, status: order.status, duplicate: true };
      }
      // 부분 환불은 열람 권한을 거두지 않는다. 관리자가 판단한다
      if (!fullRefund) return { ok: true, ignored: true };
      if (order.status === ORDER_STATUS.pending) {
        // 결제 웹훅(order.paid)보다 환불 웹훅이 먼저 왔다. 바로 환불로 닫아 늦게 온 결제 웹훅이 권한을 열지 못하게 한다
        return store.transaction(() => {
          const latest = getOrder(order.id);
          if (latest.status !== ORDER_STATUS.pending || latest.pgProvider !== 'polar') return { ok: true, ignored: true };
          const next = applyRefund(latest, stamp, { refundForced: false, refundReason: 'Polar 전액 환불 웹훅(결제 웹훅 선행 도착)', refundVia: 'pg:polar-webhook',
            pgPaymentId: latest.pgPaymentId || polarId, pgCancelRequired: false, pgCancelledAt: stamp });
          return { ok: true, received: true, orderId: next.id, status: ORDER_STATUS.refunded, duplicate: false };
        });
      }
      if (order.status !== ORDER_STATUS.paid) return { ok: true, ignored: true };
      const result = await refundOrder(order.id, { force: true, skipPgCancel: true, reason: 'Polar 환불(order.refunded)', now });
      if (!result.duplicate) {
        // 결제사에서 실제로 환불된 것이므로 결제사 취소 시각을 남긴다
        store.transaction(() => { const latest = getOrder(order.id); if (latest.status === ORDER_STATUS.refunded && !latest.pgCancelledAt) store.put(K.orders, latest.id, { ...latest, pgCancelledAt: stamp, updatedAt: stamp }); });
      }
      return { ok: true, received: true, orderId: order.id, status: result.order.status, duplicate: result.duplicate };
    }
    // 환불로 닫힌 주문은 늦게 온 결제 웹훅으로 다시 열지 않는다
    if (order.status === ORDER_STATUS.refunded) return { ok: true, received: true, orderId: order.id, status: ORDER_STATUS.refunded, ignored: true, alreadyRefunded: true };
    if (order.status === ORDER_STATUS.paid) {
      // 같은 SYNK 주문에 다른 Polar 결제가 또 들어왔다: 이중 청구다. 삼키지 않고 기록해 관리자가 환불하게 한다
      if (polarId && order.pgPaymentId && polarId !== order.pgPaymentId) {
        store.transaction(() => {
          const latest = getOrder(order.id), seen = Array.isArray(latest.duplicatePolarPaymentIds) ? latest.duplicatePolarPaymentIds : [];
          if (!seen.includes(polarId)) store.put(K.orders, latest.id, { ...latest, duplicatePolarPaymentIds: [...seen, polarId], updatedAt: stamp });
        });
        return { ok: true, received: true, orderId: order.id, status: order.status, duplicate: false, duplicatePaymentDetected: true, duplicatePolarPaymentId: polarId };
      }
      return { ok: true, received: true, orderId: order.id, status: order.status, duplicate: true };
    }
    if (order.status !== ORDER_STATUS.pending || order.pgProvider !== 'polar') return { ok: true, ignored: true };
    if (data.status !== undefined && data.status !== 'paid') throw fault(402, 'PAYMENT_NOT_CONFIRMED', '결제가 끝나지 않았어요.');
    const polarCurrency = typeof data.currency === 'string' ? data.currency.toUpperCase() : '';
    const expected = polarExpectedAmount(order, polarCurrency);
    if (expected === null) throw fault(400, 'CURRENCY_MISMATCH', '결제 통화가 주문 통화와 달라요.');
    // 세금 포함 가격이면 total_amount가 고객이 낸 금액이다(net_amount는 세전)
    const paid = data.total_amount ?? data.amount ?? data.net_amount;
    if (!Number.isSafeInteger(paid) || paid !== expected) throw fault(400, 'AMOUNT_MISMATCH', '결제 금액이 주문 금액과 달라요.');
    if (!polarId) throw fault(400, 'INVALID_INPUT');
    // 금액은 Polar 최소 단위(cents)로 맞췄다. 원장 paidAmount는 주문 통화 금액, 실제 정산 통화 · 금액은 settled*에 남긴다
    const result = settleOrderPaid(order.id, { pgProvider: 'polar', pgPaymentId: polarId, paidAmount: order.amount, settledCurrency: polarCurrency, settledAmount: paid / 100, now, actor: 'pg:polar-webhook' });
    return { ok: true, received: true, orderId: order.id, status: result.order.status, duplicate: result.duplicate };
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
    const next = { ...order, status: ORDER_STATUS.refunded, refundedAt: stamp, accessCodeSecret: null, ...extra, updatedAt: stamp };
    store.put(K.orders, order.id, next);
    return next;
  }
  // 결제사 취소 API를 부르는 곳(포트원 · 토스)과, 결제사 쪽 취소가 있어야 하는 곳(Polar 포함)
  const PG_CANCEL_PROVIDERS = ['portone-v2', 'toss'];
  const PG_CANCEL_REQUIRED_PROVIDERS = ['portone-v2', 'toss', 'polar'];
  const refunding = new Set();
  const refundedView = (order, stamp) => ({ order: publicOrder(order, { now: stamp }), canRefund: false, reasons: [], forced: Boolean(order.refundForced),
    pgCancelRequired: order.pgCancelRequired ?? Boolean(order.pgProvider && order.pgProvider !== 'manual'), pgCancelled: Boolean(order.pgCancelledAt), duplicate: true });

  /* 관리자 환불. 포트원 · 토스 결제는 결제사 취소가 성공해야만 REFUNDED가 된다.
     skipPgCancel(관리자가 결제사 화면에서 이미 취소함)이나 manual 정산만 외부 호출을 건너뛴다 */
  async function refundOrder(orderId, { force = false, reason = '', skipPgCancel = false, now } = {}) {
    const stamp = at(now);
    if (typeof reason !== 'string' || reason.length > 500 || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(reason)) throw fault(400, 'INVALID_INPUT', '환불 사유를 확인해 주세요.');
    if (typeof skipPgCancel !== 'boolean') throw fault(400, 'INVALID_INPUT');
    const check = () => {
      const order = getOrder(orderId);
      if (order.status === ORDER_STATUS.refunded) return { order, done: refundedView(order, stamp) };
      if (order.status !== ORDER_STATUS.paid) throw fault(409, 'ORDER_NOT_PAID', '결제가 끝난 주문만 환불할 수 있어요.');
      const eligibility = refundEligibility(order, stamp);
      if (!eligibility.canRefund && force !== true) throw Object.assign(fault(409, 'REFUND_RESTRICTED', '이미 내려받았거나 웹북 코드를 썼거나 7일이 지나 환불이 제한돼요.'), { reasons: eligibility.reasons });
      return { order, eligibility };
    };
    const first = check();
    if (first.done) return first.done;
    // Polar는 자동 취소 API를 쓰지 않는다. 결제가 남은 채 권한만 거두지 않도록 대시보드 환불 뒤 skipPgCancel로만 마감한다
    if (first.order.pgProvider === 'polar' && skipPgCancel !== true) throw fault(503, 'PG_CANCEL_FAILED', 'Polar 대시보드에서 먼저 환불한 뒤 skipPgCancel로 마감해 주세요.');
    if (refunding.has(orderId)) throw fault(409, 'REFUND_IN_PROGRESS', '이 주문의 환불을 처리하고 있어요. 잠시 후 다시 확인해 주세요.', true);
    refunding.add(orderId);
    try {
      const callPg = !skipPgCancel && PG_CANCEL_PROVIDERS.includes(first.order.pgProvider);
      // 결제사 취소가 실패하면 여기서 던지고 주문은 PAID 그대로 남는다
      if (callPg) await cancelPgPayment(first.order, reason, { fetcher, pgConfig });
      return store.transaction(() => {
        const latest = check();
        if (latest.done) return latest.done;
        const { order, eligibility } = latest;
        const next = applyRefund(order, stamp, { refundForced: !eligibility.canRefund, refundReason: reason.trim() ? store.encrypt({ reason: reason.trim() }) : null, refundVia: 'admin',
          pgCancelRequired: !skipPgCancel && PG_CANCEL_REQUIRED_PROVIDERS.includes(order.pgProvider),...(callPg ? { pgCancelledAt: stamp } : {}), ...(skipPgCancel ? { pgCancelSkipped: true } : {}) });
        return { order: publicOrder(next, { now: stamp }), canRefund: eligibility.canRefund, reasons: eligibility.reasons, forced: !eligibility.canRefund, pgCancelRequired: next.pgCancelRequired, pgCancelled: callPg, duplicate: false };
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
    return { version: 1, mode: pgConfig.mode, pg: publicPg(pgConfig), globalPg: publicGlobalPg(pgConfig), catalog: publicCatalog(), owned, pendingOrders };
  }

  function catalogView() { return { version: 1, mode: pgConfig.mode, pg: publicPg(pgConfig), globalPg: publicGlobalPg(pgConfig), refundPolicy: { windowDays: REFUND_WINDOW_DAYS, restrictedAfter: ['download', 'code_activate'] }, books: publicCatalog() }; }

  function adminList({ now, status } = {}) {
    const stamp = at(now);
    const rows = store.all(K.orders).filter(order => !status || order.status === status).reverse();
    const orders = rows.map(order => {
      const secret = secretOf(order);
      return { ...publicOrder(order, { now: stamp }), email: secret.email || null, receiptNumber: secret.receiptNumber || null, pgProvider: order.pgProvider, pgPaymentId: order.pgPaymentId || null,
        paidBy: order.paidBy || null, pgCancelRequired: order.status === ORDER_STATUS.refunded ? (order.pgCancelRequired ?? null) : null, pgCancelledAt: order.pgCancelledAt || null, downloadedAt: order.downloadedAt || null, codeActivatedAt: order.codeActivatedAt || null, refundForced: Boolean(order.refundForced),
        ...(order.settledCurrency ? { settledCurrency: order.settledCurrency, settledAmount: order.settledAmount ?? null } : {}),
        ...(Array.isArray(order.duplicatePolarPaymentIds) && order.duplicatePolarPaymentIds.length ? { duplicatePolarPaymentIds: [...order.duplicatePolarPaymentIds] } : {}),
        refund: order.status === ORDER_STATUS.paid ? refundEligibility(order, stamp) : null };
    });
    const totals = { orders: orders.length };
    for (const value of Object.values(ORDER_STATUS)) totals[value] = orders.filter(order => order.status === value).length;
    // 통화가 다른 금액은 더하지 않는다. paidAmount는 예전처럼 원화 주문 합계, 통화별 합계는 실제 정산 통화 · 금액 기준 paidAmountByCurrency
    const paidRows = rows.filter(order => order.status === ORDER_STATUS.paid);
    totals.paidAmount = paidRows.filter(order => currencyOf(order) === 'KRW').reduce((sum, order) => sum + order.amount, 0);
    totals.paidAmountByCurrency = {};
    for (const order of paidRows) {
      const currency = order.settledCurrency || currencyOf(order), amount = order.settledAmount ?? order.paidAmount ?? order.amount;
      totals.paidAmountByCurrency[currency] = (totals.paidAmountByCurrency[currency] || 0) + amount;
    }
    return { version: 1, mode: pgConfig.mode, pg: publicPg(pgConfig), globalPg: publicGlobalPg(pgConfig), totals, orders };
  }

  return { pgConfig, catalogView, createOrder, readOrder, confirmOrder, settleOrderPaid, handlePortoneWebhook, handlePolarWebhook, verifyPgPayment: (order, payment) => verifyPgPayment(order, payment, { fetcher, pgConfig }),
    claimOrderForAccount, recordUsage, refundOrder, refundEligibility, library, adminList, verifyReceiptToken, receiptToken, verifyDownloadToken, getOrder };
}
