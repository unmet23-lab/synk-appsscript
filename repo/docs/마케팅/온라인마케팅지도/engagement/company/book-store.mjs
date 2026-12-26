import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createBookReleases, isCalendarDay } from './book-releases.mjs';

// SYNK 1호 도서 자체결제(홈페이지 + 솔리오 PC 앱 공용).
// - 값은 서버 원장(BOOK_CATALOG)만 믿는다. 클라이언트가 보낸 가격 · 금액 칸은 받지 않는다.
// - 구매자 이메일 · 증빙 번호 · 원문 열람 코드는 store.encrypt 안에만 둔다. 줄 밖에는 HMAC(찾기 열쇠)과 sha256(코드 해시)만 남긴다.
// - 계정은 HMAC(accountKey)로만 찾는다. 계정 번호 원문은 암호화 칸 안에 있다.
// - PG(포트원 v2 · 토스페이먼츠) 키가 모두 있을 때만 pg_live, 아니면 preorder_ready(예약 접수)다. 공개 응답에는 공개 키만 나간다.
// - 통화 격리: 포트원 · 토스는 KRW 주문만 연다. USD · MNT 주문은 국내 PG가 켜져 있어도 언제나 예약 접수(preorder_ready)다.
// - 한국어판은 크몽에서만 판다(유호님 12-22). 예전 두 구성은 retired로 남겨 새 주문과 상품표에서 빼고, 이미 받은 주문과 독자 코드를 읽을 때만 쓴다.

export const BOOK_KINDS = Object.freeze({ orders: 'bookOrders', requests: 'bookOrderRequests', entitlements: 'bookEntitlements', codes: 'bookAccessCodes', readerCodes: 'bookReaderCodes', releases: 'bookReleases' });
// 외부 판매처(크몽 · 탈잉 · KDP · 검로드 등)에서 책을 산 독자가 부록 2 코드로 서재를 연결할 때 고르는 판매처
export const READER_CHANNELS = Object.freeze(['kmong', 'taling', 'kdp', 'gumroad', 'whop', 'mbook', 'polar', 'ridi', 'direct', 'external']);
// 독자 전용 솔리오 체험 특전 기본 기간(일)
export const READER_PERK_DAYS = 30;
export const PAYMENT_METHODS = Object.freeze(['card', 'tosspay', 'kakaopay', 'naverpay', 'transfer', 'polar']);
// 국내 PG(포트원 · 토스)는 원화 결제만 받는다. 다른 통화 주문을 국내 PG 결제창으로 열면 오청구가 된다
export const DOMESTIC_PG_PROVIDERS = Object.freeze(['portone-v2', 'toss']);
// 실제 돈이 들어왔다는 증거. 결제사마다 하나다(포트원 LIVE 채널, 토스 실제 키로 한 승인, 관리자의 입금 확인). 솔리오 독자 특전은 이 증거가 적힌 주문만 센다
export const PAY_PROOF = Object.freeze({ 'portone-v2': 'portone-live', toss: 'toss-live', manual: 'manual' });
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
      'ai-manual-12w': { productId: 'ai-manual-12w', name: '12주 주간 업데이트 포함', subtitle: '매주 월요일 AI 도구 추천 웹북 12주간 열람', weeks: 12, price: 39000, supplyPrice: 35455, vat: 3545, retired: true },
      'ai-manual-24w': { productId: 'ai-manual-24w', name: '24주 주간 업데이트 포함', subtitle: '매주 월요일 AI 도구 추천 웹북 24주간 열람 (12주 추가, 19,000원 절약)', weeks: 24, price: 59000, supplyPrice: 53636, vat: 5364, retired: true },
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

/* 지금 새 주문을 받는 구성인가. 거둔 구성은 SYNK_BOOK_SELL_RETIRED_PLANS=1일 때만 다시 판다(결제와 환불 시험이 쓴다) */
const planOnSale = plan => plan.retired !== true;
const saleRule = env => text(env?.SYNK_BOOK_SELL_RETIRED_PLANS) === '1' ? () => true : planOnSale;

/* 공개 원장. 지금 파는 구성만, 클라이언트에 그대로 내보내도 되는 칸만 */
export function publicCatalog(onSale = planOnSale) {
  return Object.values(BOOK_CATALOG).map(book => ({
    bookId: book.bookId, lang: book.lang, title: book.title, edition: book.edition, author: book.author, pages: book.pages, kitCount: book.kitCount, webbookUrl: book.webbookUrl, currency: book.currency,
    plans: Object.values(book.plans).filter(plan => onSale(plan)).map(({ retired, ...plan }) => plan),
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

/* 부록 2 독자 코드(웹북 experiences/synk-ai-manual/src/copy.js의 READER와 같은 규칙).
   평문은 공개 저장소에 두지 않는다. 해시 = SHA-256(salt + 대문자로 바꾸고 0-9A-Z 밖 글자를 뺀 코드) */
export const READER_CODE_SALT = 'synk-ai-manual-v1:';
export const READER_CODE_HASHES = Object.freeze(['a0f820ca2e314e85abec78342b1f3df5481fbed6bc4fbc497c3dfab27895bc4e']);
/* 공용 코드는 SYNK 접두어를 강제하지 않는다(XXXX-XXXX-XXXX · SYNK-XXXX-XXXX 모두). 12자 영숫자면 붙여 쓴 모양(compact)을 돌려준다 */
export function normalizeReaderCode(value) {
  if (typeof value !== 'string' || value.length > 40) return null;
  const compact = value.normalize('NFKC').toUpperCase().replace(/[^0-9A-Z]/g, '');
  return /^[0-9A-Z]{12}$/.test(compact) ? compact : null;
}
export const hashReaderCode = (compact, salt = READER_CODE_SALT) => createHash('sha256').update(String(salt) + String(compact)).digest('hex');
/* 공용 코드 하나를 소금과 상관없이 가리키는 열쇠. 소금을 바꿔 해시를 다시 등록해도 이미 연결한 계정의 같은 행을 찾는 데만 쓴다 */
const readerEditionKey = compact => createHash('sha256').update('synk-reader-edition:' + String(compact)).digest('hex').slice(0, 16);
/* 환경 변수로 더한 해시 · salt.
   - 출간된 Rev 1.3 한국어판 · 영어판(Direct · KDP) PDF 부록 2에 물리적으로 같은 코드가 인쇄돼 있어 내장 해시(builtinHashes)만 한·영 2개 판본을 허용한다(몽골어판 차단, 한 계정 한 행으로 동시 보유 · 기간 리셋 방지).
   - 환경 변수 SYNK_BOOK_READER_CODE_HASHES의 접두사 없는 64자리 hex는 내장 해시 중복을 제외하면 기본 한국어판(ai-manual-v1) 전용으로 고정하며, 영어판 등 다른 판본은 <bookId>:<64자리 hex> 또는 전용 변수(_KO · _EN)로 명시한다.
   - 같은 해시에 서로 다른 판본이 중복 지정되면 설정 충돌(conflicts)로 간주하고 해당 해시의 권한 발급을 차단한다(fail-closed).
   - SYNK_BOOK_READER_CODE_SALT를 바꿀 때는 앞서 쓴 소금을 SYNK_BOOK_READER_CODE_SALT_PREVIOUS에 남긴다. 하나면 그대로 적고(쉼표가 들어 있어도 된다),
     여럿이면 쉼표로 잇는다. 쉼표가 든 소금이 여럿 가운데 있으면 JSON 배열(["…", "…"])로 적는다.
     앞 소금으로 연결해 소금과 상관없는 열쇠(codeKey)가 없는 옛 행도 같은 코드로 찾아, 특전과 기간이 다시 시작되지 않는다. */
const HEX64 = /^[0-9a-f]{64}$/;
const REV13_SHARED_BOOKS = Object.freeze(['ai-manual-v1', 'ai-manual-en-v1']);
const DEFAULT_BARE_BOOK = 'ai-manual-v1';
/* 앞서 쓴 소금 칸을 읽는다. 소금에도 쉼표가 들 수 있으니 적은 값 전체, 쉼표로 나눈 조각, JSON 배열의 글을 모두 후보로 본다.
   맞지 않는 후보로는 찾는 행이 없을 뿐이다(찾는 행은 같은 계정과 같은 코드의 해시여야 한다) */
const saltsBefore = value => {
  const whole = text(value);
  let listed = [];
  if (whole.startsWith('[')) {
    try {
      const parsed = JSON.parse(whole);
      if (Array.isArray(parsed)) listed = parsed.map(text);
    } catch { /* 배열이 아니면 값 전체와 쉼표 조각으로 본다 */ }
  }
  return [...new Set([...listed, whole, ...whole.split(',').map(part => part.trim())].filter(Boolean))];
};
export function resolveReaderCodeConfig(env = {}, { builtinHashes = READER_CODE_HASHES } = {}) {
  const salt = text(env.SYNK_BOOK_READER_CODE_SALT) || READER_CODE_SALT;
  // 앞서 쓴 소금들. 지금 소금과 기본 소금은 늘 보니 따로 적지 않아도 된다
  const previous = Object.freeze(saltsBefore(env.SYNK_BOOK_READER_CODE_SALT_PREVIOUS));
  const byHash = new Map();
  const explicit = new Map();
  const conflicts = new Set();
  const ignored = [];
  const builtinSet = new Set();
  for (const raw of Array.isArray(builtinHashes) ? builtinHashes : []) {
    const lower = String(raw || '').trim().toLowerCase();
    if (!HEX64.test(lower)) continue;
    builtinSet.add(lower);
    byHash.set(lower, REV13_SHARED_BOOKS);
  }
  const bindExplicit = (lower, bid) => {
    if (!HEX64.test(lower) || !Object.hasOwn(BOOK_CATALOG, bid)) { ignored.push(`${bid}:${lower}`); return; }
    if (conflicts.has(lower)) return;
    if (explicit.has(lower) && explicit.get(lower) !== bid) {
      explicit.delete(lower);
      byHash.delete(lower);
      conflicts.add(lower);
      return;
    }
    explicit.set(lower, bid);
    byHash.set(lower, Object.freeze([bid]));
  };
  const parseList = (raw, fixedBookId = null) => {
    for (const part of text(raw).split(',')) {
      const token = part.trim();
      if (!token) continue;
      if (fixedBookId) {
        bindExplicit(token.toLowerCase(), fixedBookId);
        continue;
      }
      const colon = token.indexOf(':');
      if (colon > 0) {
        bindExplicit(token.slice(colon + 1).trim().toLowerCase(), token.slice(0, colon).trim());
      } else {
        const lower = token.toLowerCase();
        // 내장 Rev 1.3 해시가 판본 접두사 없이 SYNK_BOOK_READER_CODE_HASHES에 중복 기재돼도 한·영 공유를 망가뜨리지 않는다(좁히려면 _KO · _EN · <bookId>:<hash> 사용)
        if (builtinSet.has(lower)) continue;
        bindExplicit(lower, DEFAULT_BARE_BOOK);
      }
    }
  };
  parseList(env.SYNK_BOOK_READER_CODE_HASHES, null);
  parseList(env.SYNK_BOOK_READER_CODE_HASHES_KO, 'ai-manual-v1');
  parseList(env.SYNK_BOOK_READER_CODE_HASHES_EN, 'ai-manual-en-v1');
  const entries = Object.freeze([...byHash.entries()].map(([hash, allowedBookIds]) => Object.freeze({ hash, allowedBookIds })));
  return Object.freeze({ salt, previous, hashes: Object.freeze(entries.map(e => e.hash)), entries, conflicts: Object.freeze([...conflicts]), ignored: Object.freeze(ignored) });
}
const READER_CODE_ID = /^rc_[0-9a-f]{24}$/;
function readerProductId(book, weeks = 12, previous) {
  const plans = Object.values(book.plans);
  // 카탈로그에 없는 기간(52주)은 그보다 짧은 것 가운데 가장 긴 상품으로 보여 준다
  const nearest = plans.filter(plan => plan.weeks < weeks).sort((a, b) => b.weeks - a.weeks)[0];
  return (plans.find(plan => plan.weeks === weeks)?.productId) || previous || (nearest || plans.find(plan => plan.weeks === 12)).productId;
}

export function normalizeReaderOrder(value) {
  if (typeof value !== 'string' || /\p{Cc}/u.test(value)) return null;
  const order = value.trim();
  return order && [...order].length <= 80 ? order.toUpperCase() : null;
}
const DEFAULT_PATCHNOTES_PATH = path.resolve(fileURLToPath(import.meta.url), '../../../../../../experiences/synk-ai-manual/src/data/patchnotes.json');
const PACKAGED_PATCHNOTES_PATH = path.resolve(fileURLToPath(import.meta.url), '../book-patchnotes.json');
const DEFAULT_PATCHNOTES_EN_PATH = path.resolve(fileURLToPath(import.meta.url), '../../../../../../experiences/synk-ai-manual/src/data/patchnotes.en.json');
const PACKAGED_PATCHNOTES_EN_PATH = path.resolve(fileURLToPath(import.meta.url), '../book-patchnotes.en.json');
const UPDATE_BOOK_IDS = Object.freeze(['ai-manual-v1', 'ai-manual-en-v1']);
const READER_CODE_FAULT = () => fault(400, 'INVALID_CODE', '독자 코드를 확인해 주세요. 책 부록 2에 적힌 코드를 그대로 입력해 주세요.');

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

/* 결제사 쪽 일시 오류(시간 초과 · 처리 중 · 요청 제한 · 5xx)는 결제 실패가 아니다. 402(재시도 불가)가 아니라 재시도 가능한 503으로 둔다 */
function throwIfTransient(response) {
  if (response.status === 408 || response.status === 409 || response.status === 429 || response.status >= 500) {
    throw fault(503, 'PG_UNAVAILABLE', '결제사 조회가 일시적으로 지연되고 있어요. 잠시 후 다시 시도해 주세요.', true);
  }
}

/* 포트원 v2 단건 조회. 하위 상점에서도 조회되게 storeId를 쿼리에 싣는다 */
async function fetchPortonePayment(id, { fetcher, pgConfig, timeoutMs = 10000 }) {
  let response, data;
  try {
    response = await fetcher(`https://api.portone.io/payments/${encodeURIComponent(id)}?storeId=${encodeURIComponent(portoneStoreIdOf(pgConfig))}`, { method: 'GET', headers: { Authorization: portoneAuth(pgConfig) }, redirect: 'error', signal: AbortSignal.timeout(timeoutMs) });
    data = await response.json();
  } catch { throw fault(503, 'PG_UNAVAILABLE', '결제사를 확인하지 못했어요. 잠시 후 다시 시도해 주세요.', true); }
  throwIfTransient(response);
  if (!response.ok) throw fault(402, 'PAYMENT_NOT_CONFIRMED', '결제가 확인되지 않았어요.');
  if (data?.id !== undefined && data.id !== id) throw fault(400, 'PAYMENT_MISMATCH', '결제 번호가 주문과 맞지 않아요.');
  return data;
}

/* 토스페이먼츠 단건 조회(paymentKey). 승인 응답 유실 · 취소 응답 유실 뒤 실제 상태를 대조할 때 쓴다 */
export async function fetchTossPayment(paymentKey, { fetcher = globalThis.fetch, pgConfig, timeoutMs = 10000 } = {}) {
  let response, data;
  try {
    response = await fetcher(`https://api.tosspayments.com/v1/payments/${encodeURIComponent(paymentKey)}`, { method: 'GET', headers: { Authorization: tossAuth(pgConfig) }, redirect: 'error', signal: AbortSignal.timeout(timeoutMs) });
    data = await response.json();
  } catch { throw fault(503, 'PG_UNAVAILABLE', '결제사를 확인하지 못했어요. 잠시 후 다시 시도해 주세요.', true); }
  throwIfTransient(response);
  if (!response.ok) throw fault(402, 'PAYMENT_NOT_CONFIRMED', '결제가 확인되지 않았어요.');
  if (data?.paymentKey !== undefined && data.paymentKey !== paymentKey) throw fault(400, 'PAYMENT_MISMATCH', '결제 번호가 주문과 맞지 않아요.');
  return data;
}

/* 결제사 통화가 주문 통화와 다르다. 관리자가 대조 · 취소할 수 있게 결제사 값을 실어 보낸다 */
const currencyMismatch = pgMismatch => Object.assign(fault(400, 'CURRENCY_MISMATCH', '결제 통화가 주문 통화와 달라요.'), { pgMismatch });
/* 토스 결제 객체(승인 응답 · 단건 조회)를 주문과 맞춘다. proof는 확인하는 쪽이 정한 실제 돈의 증거('toss-live'나 null)다 */
function checkTossPayment(order, data, paymentKey, proof) {
  if (data.orderId !== undefined && data.orderId !== order.id) throw fault(400, 'PAYMENT_MISMATCH', '결제 번호가 주문과 맞지 않아요.');
  const pgPaymentId = typeof data.paymentKey === 'string' ? data.paymentKey : paymentKey;
  if (data.currency !== currencyOf(order)) throw currencyMismatch({ pgProvider: 'toss', pgPaymentId, pgCurrency: data.currency ?? null, pgAmount: data.totalAmount ?? null });
  if (data.totalAmount !== order.amount) throw fault(400, 'AMOUNT_MISMATCH', '결제 금액이 주문 금액과 달라요.');
  return { pgProvider: 'toss', pgPaymentId, paidAmount: data.totalAmount, payProof: proof };
}

/* 토스 승인 기본 대기 시간(토스 권장 60초). 더 짧게 끊으면 승인이 끝났는데 결과를 모르는 일이 잦아진다 */
export const TOSS_CONFIRM_TIMEOUT_MS = 60000;
const confirmProcessing = () => fault(503, 'PG_CONFIRM_PROCESSING', '결제 승인을 처리하고 있어요. 잠시 후 다시 확인해 주세요.', true);

/* PG에 실제로 결제됐는지 묻는다. 금액은 주문(서버 원장)의 값과만 맞춘다. 돌려주는 paidAmount는 PG가 말한 값이다 */
export async function verifyPgPayment(order, { paymentId, paymentKey, amount } = {}, { fetcher = globalThis.fetch, pgConfig, confirmTimeoutMs = TOSS_CONFIRM_TIMEOUT_MS, lookupTimeoutMs = 10000 } = {}) {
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
    data = await fetchPortonePayment(id, { fetcher, pgConfig, timeoutMs: lookupTimeoutMs });
    if (data?.status !== 'PAID') throw fault(402, 'PAYMENT_NOT_CONFIRMED', '결제가 끝나지 않았어요.');
    // 결제됨이어도 취소가 접수됐거나(요청 중) 이미 취소된 금액이 있으면 확정하지 않는다(환불 중인 주문이 특전을 받지 않게 한다).
    // 취소가 끝나면 웹훅이 환불로 닫고, 결제사가 취소를 거절하면(FAILED) 다음 확인 때 그대로 확정된다. 취소 내역을 읽을 수 없어도 확정하지 않는다.
    // 취소 누계(amount.cancelled)는 명세의 필수 칸이라 0으로 읽힐 때만 확정하고, 취소된 면세액(cancelledTaxFree, 칸이 없으면 0)이 있어도 확정하지 않는다
    const cancels = data.cancellations;
    if ((cancels != null && !Array.isArray(cancels)) || (Array.isArray(cancels) && cancels.some(c => c?.status !== 'FAILED')) || data.amount?.cancelled !== 0 || (data.amount?.cancelledTaxFree ?? 0) !== 0) {
      throw fault(409, 'PAYMENT_CANCELLING', '결제를 취소하는 중이에요. 잠시 후 다시 확인해 주세요.');
    }
    // 테스트 채널 결제는 돈이 오가지 않는다. 명시적으로 허용한 환경에서만 받는다
    if (data.channel?.type === 'TEST' && pgConfig.allowTestChannel !== true) throw fault(402, 'TEST_PAYMENT_REJECTED', '테스트 결제는 구매로 인정되지 않아요.');
    const total = data.amount?.total;
    // 통화 칸이 없거나 원화가 아니면 받지 않는다(금액 숫자가 같아도 다른 통화일 수 있다)
    if (data.currency !== 'KRW') throw currencyMismatch({ pgProvider: 'portone-v2', pgPaymentId: id, pgCurrency: data.currency ?? null, pgAmount: total ?? null });
    if (total !== order.amount) throw fault(400, 'AMOUNT_MISMATCH', '결제 금액이 주문 금액과 달라요.');
    // 실제 돈의 증거는 채널 종류가 LIVE로 보일 때뿐이다. 시험 채널(시험 설정으로 받은 것)이나 칸이 없거나 모르는 종류면 증거가 없다(null).
    // 결제는 받되 솔리오 독자 특전으로 세지 않는다
    return { pgProvider: 'portone-v2', pgPaymentId: id, paidAmount: total, payProof: data.channel?.type === 'LIVE' ? PAY_PROOF['portone-v2'] : null };
  }
  if (provider === 'toss') {
    if (typeof paymentKey !== 'string' || !paymentKey || paymentKey.length > 200 || CONTROL.test(paymentKey)) throw fault(400, 'INVALID_INPUT', '결제 정보를 확인해 주세요.');
    // 실제 돈의 증거는 이 승인을 실제 키(live_)로 했을 때뿐이다. 시험 키(test_)나 모르는 꼴의 키면 증거가 없다(null). 아래 세 길(승인 응답, 이미 처리됨, 결과 모름)이 같은 값을 쓴다
    const proof = String(pgSecrets(pgConfig).tossSecretKey || '').startsWith('live_') ? PAY_PROOF.toss : null;
    // 승인 결과를 모를 때(시간 초과 · 연결 끊김 · 처리 중 · 요청 제한 · 5xx · 본문 손상) 단건 조회로 한 번 대조한다.
    // DONE이면 주문과 맞춘 뒤 바로 정산하고, 아직 끝나지 않았거나(READY · IN_PROGRESS · 404) 조회도 일시 오류면 재시도 가능한 503이다
    const recoverByLookup = async () => {
      let found;
      try { found = await fetchTossPayment(paymentKey, { fetcher, pgConfig, timeoutMs: lookupTimeoutMs }); } catch (error) {
        if (error?.status === 400) throw error;
        throw confirmProcessing();
      }
      if (found?.status !== 'DONE') throw confirmProcessing();
      if (found.orderId !== order.id) throw fault(400, 'PAYMENT_MISMATCH', '결제 번호가 주문과 맞지 않아요.');
      return checkTossPayment(order, found, paymentKey, proof);
    };
    try {
      // 승인 실패 뒤 다른 카드(새 paymentKey)로 다시 내면 새 승인 요청이다. 같은 paymentKey 재전송만 멱등으로 묶는다
      response = await fetcher('https://api.tosspayments.com/v1/payments/confirm', { method: 'POST', headers: { Authorization: tossAuth(pgConfig), 'Content-Type': 'application/json', 'Idempotency-Key': `${order.id}:${sha256(paymentKey).slice(0, 24)}` },
        body: JSON.stringify({ paymentKey, orderId: order.id, amount: order.amount }), redirect: 'error', signal: AbortSignal.timeout(confirmTimeoutMs) });
      data = await response.json().catch(() => null);
    } catch { return recoverByLookup(); }
    // 같은 승인 요청을 아직 처리 중 · 요청 제한 · 결제사 오류 · 본문을 못 읽은 성공 응답은 결과를 모른다. 거절로 확정하지 않고 조회로 대조한다
    if ((response.status === 409 && data?.code === 'IDEMPOTENT_REQUEST_PROCESSING') || response.status === 429 || response.status >= 500 || (response.ok && !data))
      return recoverByLookup();
    // 앞선 승인이 이미 끝났다(응답 유실 뒤 재시도). 단건 조회로 실제 결제를 확인한다(조회 일시 오류는 503 · 재시도 가능으로 그대로 올라간다)
    if (!response.ok && data?.code === 'ALREADY_PROCESSED_PAYMENT') {
      const found = await fetchTossPayment(paymentKey, { fetcher, pgConfig, timeoutMs: lookupTimeoutMs });
      if (found?.status !== 'DONE') throw fault(402, 'PAYMENT_NOT_CONFIRMED', '결제가 확인되지 않았어요.');
      if (found.orderId !== order.id) throw fault(400, 'PAYMENT_MISMATCH', '결제 번호가 주문과 맞지 않아요.');
      return checkTossPayment(order, found, paymentKey, proof);
    }
    if (!response.ok || data?.status !== 'DONE') throw fault(402, 'PAYMENT_NOT_CONFIRMED', '결제가 확인되지 않았어요.');
    return checkTossPayment(order, data, paymentKey, proof);
  }
  throw fault(409, 'PG_NOT_READY', '아직 온라인 결제를 받을 수 없어요.');
}

/* 결제사 결제 취소 요청. 결과를 네 갈래로 나눠 돌려준다(키 · 결제 번호가 없어 부르지도 못한 경우만 던진다)
   - SUCCEEDED: 전액 취소 확정 · REQUESTED: 결제사가 접수만 함(포트원 비동기 취소 · 토스 409 IDEMPOTENT_REQUEST_PROCESSING)
   - 토스 Idempotency-Key는 환불 시도마다 다르다(pendingRefund.idempotencyKey). 같은 시도의 결과를 다시 물을 때는 같은 키로 보낸다
   - FAILED: 결제사가 거절한 것이 확실함 · UNKNOWN: 시간 초과 · 연결 끊김 · 5xx · 408/409/429 · 알 수 없는 응답(돈이 돌아갔을 수도 있다) */
const UNCERTAIN_4XX = [408, 409, 429];
export async function requestPgCancel(order, reason, { fetcher = globalThis.fetch, pgConfig, timeoutMs = 30000 } = {}) {
  const provider = order?.pgProvider;
  const cancelReason = (typeof reason === 'string' && reason.trim()) ? reason.trim().slice(0, 200) : '구매자 요청 환불';
  if (!pgConfig || !pgProviderReady(provider, pgConfig)) throw fault(503, 'PG_CANCEL_FAILED', '결제사 키가 없어 결제를 취소하지 못했어요. 결제사 화면에서 먼저 취소해 주세요.', true);
  if (typeof order.pgPaymentId !== 'string' || !order.pgPaymentId) throw fault(502, 'PG_CANCEL_FAILED', '결제 번호가 없어 결제를 취소하지 못했어요.');
  let response, data = null, url, init;
  if (provider === 'portone-v2') {
    url = `https://api.portone.io/payments/${encodeURIComponent(order.pgPaymentId)}/cancel`;
    init = { method: 'POST', headers: { Authorization: portoneAuth(pgConfig), 'Content-Type': 'application/json' }, body: JSON.stringify({ storeId: portoneStoreIdOf(pgConfig), reason: cancelReason }) };
  } else {
    url = `https://api.tosspayments.com/v1/payments/${encodeURIComponent(order.pgPaymentId)}/cancel`;
    init = { method: 'POST', headers: { Authorization: tossAuth(pgConfig), 'Content-Type': 'application/json', 'Idempotency-Key': order.pendingRefund?.idempotencyKey || `${order.id}:cancel` }, body: JSON.stringify({ cancelReason }) };
  }
  try {
    response = await fetcher(url, { ...init, redirect: 'error', signal: AbortSignal.timeout(timeoutMs) });
    data = await response.json().catch(() => null);
  } catch { return { outcome: 'UNKNOWN', status: response?.status ?? null, code: null }; }
  const definiteReject = response.status >= 400 && response.status < 500 && !UNCERTAIN_4XX.includes(response.status);
  if (provider === 'portone-v2') {
    const code = data?.type || data?.code || null, cancelId = data?.cancellation?.id || null;
    if (response.ok && data?.cancellation?.status === 'SUCCEEDED') return { outcome: 'SUCCEEDED', pgProvider: provider, pgPaymentId: order.pgPaymentId, cancelId };
    if (response.ok && data?.cancellation?.status === 'REQUESTED') return { outcome: 'REQUESTED', pgProvider: provider, pgPaymentId: order.pgPaymentId, cancelId };
    if ((response.ok && data?.cancellation?.status === 'FAILED') || definiteReject) return { outcome: 'FAILED', status: response.status, code };
    return { outcome: 'UNKNOWN', status: response.status ?? null, code };
  }
  const code = data?.code || null;
  // 전액 취소(CANCELED)만 환불 확정이다. PARTIAL_CANCELED는 전액 환불이 아니다
  if (response.ok && data?.status === 'CANCELED') return { outcome: 'SUCCEEDED', pgProvider: provider, pgPaymentId: order.pgPaymentId };
  // 같은 멱등키의 취소를 토스가 아직 처리 중이다: 접수로 보고 잠금을 유지한다(그동안 단건 조회는 DONE을 돌려준다)
  if (response.status === 409 && code === 'IDEMPOTENT_REQUEST_PROCESSING') return { outcome: 'REQUESTED', pgProvider: provider, pgPaymentId: order.pgPaymentId };
  // ALREADY_CANCELED_PAYMENT는 이미 취소됐다는 뜻일 수 있다. 거절로 보지 않고 조회로 대조한다
  if (!response.ok && definiteReject && code !== 'ALREADY_CANCELED_PAYMENT') return { outcome: 'FAILED', status: response.status, code };
  return { outcome: 'UNKNOWN', status: response.status ?? null, code };
}

/* 공개 계약(예전 호출 호환): 성공 · 접수는 돌려주고(status: SUCCEEDED | REQUESTED), 거절은 502, 결과 모름은 503(재시도)으로 던진다 */
export async function cancelPgPayment(order, reason, options = {}) {
  const result = await requestPgCancel(order, reason, options);
  if (result.outcome === 'SUCCEEDED' || result.outcome === 'REQUESTED') return { ...result, status: result.outcome };
  if (result.outcome === 'FAILED') throw fault(502, 'PG_CANCEL_FAILED', '결제사가 결제 취소를 받지 않았어요. 결제사 화면에서 확인해 주세요.');
  throw fault(503, 'PG_CANCEL_UNKNOWN', '결제사 취소 결과를 확인하지 못했어요. 잠시 후 다시 확인해 주세요.', true);
}

/* 결제사에 지금 이 결제가 어떤 상태인지 묻는다.
   - 포트원: CANCELLED(전액 취소됨) · REQUESTED(취소 진행 중) · PAID(이 취소가 실패했거나 취소 안 됨, 잔액 있음) · UNKNOWN(조회 실패 · 그 밖)
   - 토스: CANCELLED(전액 취소됨) · OPEN(잔액 있음) · UNKNOWN. 토스는 취소를 처리하는 중에도 DONE을 돌려주므로
     OPEN은 "취소 안 됨"이 아니라 "조회만으로는 모름"이다. OPEN만 보고 환불 잠금을 풀지 않는다 */
export async function lookupPgCancelStatus(order, { fetcher = globalThis.fetch, pgConfig, timeoutMs = 10000 } = {}) {
  try {
    if (!pgConfig || !pgProviderReady(order?.pgProvider, pgConfig)) return 'UNKNOWN';
    if (order.pgProvider === 'portone-v2') {
      const data = await fetchPortonePayment(order.pgPaymentId || order.id, { fetcher, pgConfig, timeoutMs });
      if (data?.status === 'CANCELLED') return 'CANCELLED';
      if (data?.status === 'PAID' || data?.status === 'PARTIAL_CANCELLED') {
        const list = Array.isArray(data.cancellations) ? data.cancellations : [];
        const mine = order.pgCancelRequestedId ? list.find(item => item?.id === order.pgCancelRequestedId) : undefined;
        if (mine?.status === 'REQUESTED') return 'REQUESTED';
        // 이 취소가 명시적으로 실패했다: 잠금을 풀고 잔액 취소를 다시 보낼 수 있다
        if (mine?.status === 'FAILED') return 'PAID';
        if (mine?.status === 'SUCCEEDED') {
          const full = typeof data.amount?.total === 'number' && typeof data.amount?.cancelled === 'number' && data.amount.cancelled >= data.amount.total;
          return full ? 'CANCELLED' : 'PAID';
        }
        return list.some(item => item?.status === 'REQUESTED') ? 'REQUESTED' : 'PAID';
      }
      return 'UNKNOWN';
    }
    if (order.pgProvider === 'toss' && typeof order.pgPaymentId === 'string' && order.pgPaymentId) {
      const data = await fetchTossPayment(order.pgPaymentId, { fetcher, pgConfig, timeoutMs });
      if (data?.status === 'CANCELED' || (data?.status === 'PARTIAL_CANCELED' && data?.balanceAmount === 0)) return 'CANCELLED';
      if (data?.status === 'DONE' || data?.status === 'PARTIAL_CANCELED') return 'OPEN';
    }
  } catch { /* 조회 실패는 모름이다 */ }
  return 'UNKNOWN';
}

export function createBookStore({ store, env = process.env, pgConfig = resolvePgConfig(env), fetcher = globalThis.fetch, clock = () => new Date().toISOString(), downloadTtlDays = 30,
  confirmTimeoutMs = TOSS_CONFIRM_TIMEOUT_MS, cancelTimeoutMs = 30000, lookupTimeoutMs = 10000, patchnotesPath, readPatchnotes, patchnotesEnPath, readPatchnotesEn,
  readerCodeBuiltinHashes, warn = console.warn } = {}) {
  if (!store) throw new Error('store가 필요합니다.');
  const K = BOOK_KINDS, onSale = saleRule(env);
  const releases = createBookReleases({ store, env, kind: K.releases, fault });
  const readerCodes = resolveReaderCodeConfig(env || {}, readerCodeBuiltinHashes ? { builtinHashes: readerCodeBuiltinHashes } : undefined);
  if (readerCodes.conflicts.length && typeof warn === 'function') {
    warn(`[book-store] conflicting reader code hash bindings disabled (${readerCodes.conflicts.length})`);
  }
  const explicitPatchnotesFile = patchnotesPath || text(env?.SYNK_BOOK_PATCHNOTES_PATH) || '';
  const explicitPatchnotesEnFile = patchnotesEnPath || text(env?.SYNK_BOOK_PATCHNOTES_EN_PATH) || '';
  const loadPatchnotes = readPatchnotes || (() => {
    const file = explicitPatchnotesFile || (fs.existsSync(DEFAULT_PATCHNOTES_PATH) ? DEFAULT_PATCHNOTES_PATH : PACKAGED_PATCHNOTES_PATH);
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  });
  const loadPatchnotesEn = readPatchnotesEn || (() => {
    const file = explicitPatchnotesEnFile || (fs.existsSync(DEFAULT_PATCHNOTES_EN_PATH) ? DEFAULT_PATCHNOTES_EN_PATH : PACKAGED_PATCHNOTES_EN_PATH);
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  });
  const loadPatchnotesFor = bookId => (bookId === 'ai-manual-en-v1' ? loadPatchnotesEn() : loadPatchnotes());
  // 이 프로세스 안에서 진행 중인 일: 결제 확인(confirmOrder) · 환불(refundOrder · reconcileOrder) · 파일 전송(내려받기)
  const confirming = new Map(), refunding = new Set(), activeDownloads = new Map();
  const bump = (map, key, delta) => { const next = (map.get(key) || 0) + delta; if (next > 0) map.set(key, next); else map.delete(key); };
  // 파일을 끝까지 보냈는데 원장 기록(downloadedAt)이 실패한 주문(orderId → 전송 완료 시각). 기록될 때까지 일반 환불을 막고 다시 기록한다
  const pendingDownloadUsage = new Map();
  /* 보류된 내려받기 완료 기록을 원장에 다시 쓴다(best-effort). 다른 트랜잭션 안에서는 부르지 않는다(중첩 BEGIN 금지) */
  function flushPendingDownload(orderId) {
    if (!pendingDownloadUsage.has(orderId) || store.db?.isTransaction) return false;
    const pendingStamp = pendingDownloadUsage.get(orderId);
    try {
      store.transaction(() => {
        const order = store.get(K.orders, orderId);
        if (order) store.put(K.orders, orderId, { ...order, downloadedAt: order.downloadedAt || pendingStamp, downloadPendingAt: null, updatedAt: pendingStamp });
      });
    } catch { return false; }
    pendingDownloadUsage.delete(orderId);
    return true;
  }
  const flushAllPendingDownloads = () => { for (const orderId of [...pendingDownloadUsage.keys()]) flushPendingDownload(orderId); };
  const pgOptions = { fetcher, pgConfig };
  const lookupStatus = order => lookupPgCancelStatus(order, { ...pgOptions, timeoutMs: lookupTimeoutMs });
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
  /* 서명 · 만료만 본 토큰 내용 */
  function parseDownloadToken(token, now) {
    if (typeof token !== 'string' || token.length > 512) return null;
    const [payload, signature, extra] = token.split('.');
    if (!payload || extra !== undefined || !safeEqualHex(keyed('book-download', payload), signature || '')) return null;
    let data; try { data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')); } catch { return null; }
    if (!DOWNLOAD_KINDS.includes(data?.k) || !ORDER_ID.test(data?.o || '') || !(Date.parse(data.e) > Date.parse(at(now)))) return null;
    return { orderId: data.o, kind: data.k, expiresAt: data.e };
  }
  function verifyDownloadToken(token, { now } = {}) {
    const parsed = parseDownloadToken(token, now);
    if (!parsed) return null;
    const order = store.get(K.orders, parsed.orderId);
    // 환불 진행 중(결제사 취소 응답 대기)이면 내려받기를 막는다
    if (!order || order.status !== ORDER_STATUS.paid || order.refundingAt) return null;
    return { ...parsed, lang: langOf(order) };
  }
  /* 서명 · 만료가 맞는 토큰의 주문 상태. staleRefund: 디스크에 환불 잠금이 남았는데 이 프로세스가 환불 중이 아님(재시작 · 응답 유실 뒤) */
  function inspectDownloadToken(token, { now } = {}) {
    const parsed = parseDownloadToken(token, now);
    if (!parsed) return null;
    const order = store.get(K.orders, parsed.orderId);
    if (!order) return null;
    return { ...parsed, status: order.status, refundingAt: order.refundingAt || null,
      staleRefund: Boolean(order.status === ORDER_STATUS.paid && order.refundingAt && PG_CANCEL_PROVIDERS.includes(order.pgProvider) && !refunding.has(order.id)) };
  }

  function newOrderId(now) {
    const month = kstMonth(now);
    for (let i = 0; i < 16; i++) { const id = `SYNK-${month}-${randomText(ORDER_ALPHABET, 6)}`; if (!store.get(K.orders, id)) return id; }
    throw fault(503, 'TEMPORARY_UNAVAILABLE', '잠시 후 다시 시도해 주세요.', true);
  }
  function newAccessCode() {
    for (let i = 0; i < 16; i++) {
      const code = `SYNK-${randomText(CODE_ALPHABET, 4)}-${randomText(CODE_ALPHABET, 4)}`;
      const compact = normalizeReaderCode(code);
      const editionHash = hashReaderCode(compact, readerCodes.salt);
      if (!store.get(K.codes, sha256(code)) && !store.get(K.readerCodes, singleCodeKey(compact)) && !readerCodes.hashes.some(allowed => safeEqualHex(allowed, editionHash)) && !readerCodes.conflicts.some(blocked => safeEqualHex(blocked, editionHash))) return code;
    }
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
      // 이미 받은 주문의 재시도는 위에서 돌려줬다. 새 주문은 지금 파는 구성만 받는다
      if (!onSale(value.plan)) throw fault(400, 'INVALID_INPUT', '지금은 팔지 않는 상품이에요.');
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
    flushPendingDownload(orderId);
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

  function settleOrderPaid(orderId, { pgProvider, pgPaymentId = null, paidAmount, payProof, now, actor = 'system' } = {}) {
    const stamp = at(now);
    const result = store.transaction(() => {
      const order = getOrder(orderId);
      if (order.status === ORDER_STATUS.refunded) throw fault(409, 'ORDER_REFUNDED', '환불된 주문이에요.');
      if (order.status === ORDER_STATUS.paid) {
        // 이미 다른 결제(수동 입금 확인 · 다른 결제 번호)로 확정된 주문에 실제 온라인 결제가 또 들어왔다: 이중 결제일 수 있다. 조용히 넘기지 않고 대조 기록을 남긴다
        if (DOMESTIC_PG_PROVIDERS.includes(pgProvider) && (order.pgProvider !== pgProvider || (order.pgPaymentId ?? null) !== (pgPaymentId ?? null))) {
          const conflict = { pgProvider, pgPaymentId: typeof pgPaymentId === 'string' ? pgPaymentId.slice(0, 200) : null, paidAmount: Number.isSafeInteger(paidAmount) ? paidAmount : null, detectedAt: stamp };
          store.put(K.orders, order.id, { ...order, pgConflicts: [...(Array.isArray(order.pgConflicts) ? order.pgConflicts : []), conflict], updatedAt: stamp });
          return { conflict: true };
        }
        // 다시 불러도 최초 정산과 같은 모양(accessCode · entitled)으로 돌려준다
        const shown = publicOrder(order, { now: stamp, withCode: true }), entitlement = store.get(K.entitlements, order.id);
        return { order: shown, receiptToken: receiptToken(order.id), accessCode: shown.accessCode ?? null, entitled: Boolean(entitlement && !entitlement.revokedAt), duplicate: true };
      }
      if (pgProvider === 'manual') {
        // 온라인 결제 확인이 진행 중인 주문을 관리자가 동시에 수동 확정하지 못한다
        if (confirming.has(order.id)) throw fault(409, 'PAYMENT_IN_PROGRESS', '이 주문의 온라인 결제를 확인하고 있어요. 잠시 후 다시 확인해 주세요.', true);
        // 온라인 결제창으로 연 주문은 결제사 확인으로만 확정한다(예약 접수 주문만 수동 입금 확인)
        if (order.status === ORDER_STATUS.pending && DOMESTIC_PG_PROVIDERS.includes(order.pgProvider)) throw fault(409, 'ONLINE_PG_ORDER_MANUAL_FORBIDDEN', '온라인 결제 대기 주문은 수동 입금 확인으로 확정할 수 없어요.');
      }
      if (!Number.isSafeInteger(paidAmount) || paidAmount !== order.amount) throw fault(400, 'AMOUNT_MISMATCH', '결제 금액이 주문 금액과 달라요.');
      if (typeof pgProvider !== 'string' || !/^[a-z0-9-]{1,20}$/.test(pgProvider)) throw fault(400, 'INVALID_INPUT');
      // 실제 돈의 증거는 확정하는 이 자리에서 한 번만 적고 뒤에 바꾸지 않는다. 결제사 이름과 증거는 부르는 쪽이 늘 준다(기본값이 없다).
      // 관리자의 입금 확인(manual)은 그 자체가 증거다. 결제사 확인은 그 결제사의 증거나 null(증거 없음: 시험이나 모름)만 받고, 빠졌거나 짝이 맞지 않으면 받지 않는다
      const proof = pgProvider === 'manual' ? PAY_PROOF.manual : payProof;
      if ((payProof !== undefined && payProof !== proof) || !(proof === null || (Object.hasOwn(PAY_PROOF, pgProvider) && proof === PAY_PROOF[pgProvider]))) throw fault(400, 'INVALID_INPUT', '결제 증거를 확인해 주세요.');
      if (pgPaymentId !== null && (typeof pgPaymentId !== 'string' || pgPaymentId.length > 200 || CONTROL.test(pgPaymentId))) throw fault(400, 'INVALID_INPUT');
      if (pgPaymentId) {
        const reused = store.db.prepare("SELECT id FROM documents WHERE kind=? AND json_extract(body,'$.pgProvider')=? AND json_extract(body,'$.pgPaymentId')=? AND id<>?").get(K.orders, pgProvider, pgPaymentId, order.id);
        if (reused) throw fault(409, 'PAYMENT_REUSED', '이미 다른 주문에 쓰인 결제예요.');
      }
      const code = newAccessCode(), codeHash = sha256(code);
      store.put(K.codes, codeHash, { id: codeHash, orderId: order.id, codeHash, createdAt: stamp, revokedAt: null });
      const paid = { ...order, status: ORDER_STATUS.paid, pgProvider, pgPaymentId, paidAmount, payProof: proof, settledCurrency: currencyOf(order), settledAmount: paidAmount ?? order.amount, paidAt: stamp, paidBy: typeof actor === 'string' ? actor.slice(0, 80) : 'system',
        accessCodeHash: codeHash, accessCodeSecret: store.encrypt({ code }), updatesUntil: addDays(stamp, order.weeks * 7), updatedAt: stamp };
      store.put(K.orders, order.id, paid);
      let entitlement = null;
      if (paid.accountKey) entitlement = grantEntitlement(paid, paid.accountKey, stamp, 'purchase').entitlement;
      return { order: publicOrder(paid, { now: stamp, withCode: true }), receiptToken: receiptToken(order.id), accessCode: code, entitled: Boolean(entitlement), duplicate: false };
    });
    // 대조 기록은 남기고(트랜잭션 확정 뒤) 충돌로 끝낸다
    if (result.conflict) throw fault(409, 'PAYMENT_CONFLICT', '이미 다른 결제로 확정된 주문이에요. 관리자 화면에서 결제를 대조해 주세요.');
    return result;
  }

  async function confirmOrder(orderId, token, payment = {}, { now } = {}) {
    if (!verifyReceiptToken(orderId, token)) throw fault(403, 'INVALID_RECEIPT_TOKEN', '주문 확인 정보가 맞지 않아요.');
    bump(confirming, orderId, 1);
    try {
      const order = getOrder(orderId);
      // 이미 확정된 주문 재확인: 같은 결제사 · 같은 결제 번호로 다시 묻는다(최초와 같은 모양으로 돌려준다)
      if (order.status === ORDER_STATUS.paid) return settleOrderPaid(orderId, { pgProvider: order.pgProvider || 'manual', pgPaymentId: order.pgPaymentId ?? null, now });
      if (order.status === ORDER_STATUS.refunded) throw fault(409, 'ORDER_REFUNDED', '환불된 주문이에요.');
      // 기본 결제사가 바뀌어도 이 주문을 연 결제사의 키가 남아 있으면 확인한다
      if (order.status !== ORDER_STATUS.pending || !pgProviderReady(order.pgProvider, pgConfig)) throw fault(409, 'PG_NOT_READY', '아직 온라인 결제를 받을 수 없어요.');
      let verified;
      try { verified = await verifyPgPayment(order, payment, { fetcher, pgConfig, confirmTimeoutMs, lookupTimeoutMs }); } catch (error) {
        // 결제사가 다른 통화로 결제됐다고 답했다: 주문은 결제 대기 그대로 두고, 관리자가 대조 · 취소할 수 있게 기록한다
        if (error?.pgMismatch) {
          const stamp = at(now);
          try {
            store.transaction(() => {
              const latest = store.get(K.orders, orderId);
              if (latest && latest.status === ORDER_STATUS.pending) store.put(K.orders, orderId, { ...latest, pgMismatch: { ...error.pgMismatch, detectedAt: stamp }, updatedAt: stamp });
            });
          } catch { /* 기록 실패가 원래 오류를 가리지 않는다 */ }
        }
        throw error;
      }
      return settleOrderPaid(orderId, { ...verified, now, actor: 'pg:' + verified.pgProvider });
    } finally { bump(confirming, orderId, -1); }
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
    const verified = await verifyPgPayment(order, { paymentId }, { fetcher, pgConfig, confirmTimeoutMs, lookupTimeoutMs });
    const result = settleOrderPaid(order.id, { ...verified, now, actor: 'pg:webhook' });
    return { received: true, orderId: order.id, status: result.order.status, duplicate: result.duplicate };
  }

  /* 관리자 환불 요청(pendingRefund)이 남아 있으면 그 사유 · 강제 여부 · 요청 시각 · 관리자를 환불 기록으로 옮긴다 */
  const pendingRefundFields = (order, fallbackVia) => {
    const pending = order.pendingRefund;
    if (!pending) return { refundForced: false, refundReason: null, refundVia: fallbackVia, pgCancelRequired: false };
    return { refundForced: Boolean(pending.forced), refundReason: pending.reasonEnc ?? null, refundVia: pending.via || 'admin', refundRequestStamp: pending.requestedAt || null,
      ...(pending.actor ? { refundedBy: pending.actor } : {}), pgCancelRequired: true };
  };

  /* 포트원 콘솔 · 결제사 쪽에서 취소된 결제: 단건 조회로 CANCELLED를 확인한 뒤에만 환불로 옮기고 코드 · 서재 권한을 거둔다.
     결제 대기(PENDING_PAYMENT) 주문에 취소 웹훅이 승인 확인보다 먼저 와도 환불로 닫는다(뒤이은 승인 확인은 ORDER_REFUNDED로 막힌다) */
  async function portoneCancelled(order, { now }) {
    if (order.status === ORDER_STATUS.refunded) return { received: true, orderId: order.id, status: order.status, duplicate: true };
    if (order.pgProvider !== 'portone-v2') return { received: true, ignored: true };
    if (order.status === ORDER_STATUS.paid ? order.pgPaymentId !== order.id : order.status !== ORDER_STATUS.pending) return { received: true, ignored: true };
    const data = await fetchPortonePayment(order.id, { fetcher, pgConfig, timeoutMs: lookupTimeoutMs });
    if (data?.status !== 'CANCELLED') return { received: true, orderId: order.id, status: order.status, ignored: true };
    const stamp = at(now);
    return store.transaction(() => {
      const latest = getOrder(order.id);
      if (latest.status === ORDER_STATUS.refunded) return { received: true, orderId: latest.id, status: latest.status, duplicate: true };
      if (latest.status !== ORDER_STATUS.paid && latest.status !== ORDER_STATUS.pending) return { received: true, ignored: true };
      const next = applyRefund(latest, stamp, { ...pendingRefundFields(latest, 'pg:webhook'), pgPaymentId: latest.pgPaymentId || order.id, pgCancelledAt: stamp });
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
    // 보류된 내려받기 완료 기록이 있으면 먼저 원장에 다시 써 본다(트랜잭션 밖에서만). 썼으면 최신 줄로 따진다
    const latest = flushPendingDownload(order.id) ? (store.get(K.orders, order.id) || order) : order;
    const reasons = [];
    // 파일을 끝까지 보냈는데 원장 기록만 실패했어도 내려받은 것이다
    if (latest.downloadedAt || pendingDownloadUsage.has(order.id)) reasons.push('DOWNLOADED');
    // 전송을 시작했는데 끝났는지 확인되지 않았다(기록 실패 뒤 재시작 등). 강제 옵션 없는 일반 환불은 보류한다
    if (latest.downloadPendingAt && !((activeDownloads.get(order.id) || 0) > 0)) reasons.push('DOWNLOAD_PENDING_VERIFICATION');
    if (latest.codeActivatedAt) reasons.push('CODE_ACTIVATED');
    if (latest.paidAt && Date.parse(at(now)) - Date.parse(latest.paidAt) > REFUND_WINDOW_DAYS * DAY) reasons.push('WINDOW_EXPIRED');
    return { canRefund: latest.status === ORDER_STATUS.paid && reasons.length === 0, reasons };
  }

  /* 환불 반영(트랜잭션 안에서만 부른다): 코드 · 서재 권한 회수, 주문을 REFUNDED로 */
  function applyRefund(order, stamp, extra) {
    if (order.accessCodeHash) { const row = store.get(K.codes, order.accessCodeHash); if (row && !row.revokedAt) store.put(K.codes, row.id, { ...row, revokedAt: stamp }); }
    const entitlement = store.get(K.entitlements, order.id);
    if (entitlement && !entitlement.revokedAt) store.put(K.entitlements, order.id, { ...entitlement, revokedAt: stamp });
    const next = { ...order, status: ORDER_STATUS.refunded, refundedAt: stamp, accessCodeSecret: null, ...extra, refundingAt: null, pendingRefund: null, updatedAt: stamp };
    store.put(K.orders, order.id, next);
    return next;
  }
  // 결제사 취소 API를 부르는 곳(포트원 · 토스). 이 결제사 주문은 환불 때 결제사 쪽 취소도 있어야 한다
  const PG_CANCEL_PROVIDERS = ['portone-v2', 'toss'];
  const refundedView = (order, stamp) => ({ order: publicOrder(order, { now: stamp }), canRefund: false, reasons: [], forced: Boolean(order.refundForced),
    pgCancelRequired: order.pgCancelRequired ?? Boolean(order.pgProvider && order.pgProvider !== 'manual'), pgCancelled: Boolean(order.pgCancelledAt), duplicate: true });
  /* 환불 잠금 · 요청 기록을 걷는다(결제사가 취소하지 않은 것이 확실할 때만). lockStamp가 지금 잠금과 같을 때만.
     { order: 트랜잭션 뒤 주문, cleared: 이 트랜잭션이 실제로 잠금을 걷었는지 }. 웹훅이 먼저 REFUNDED로 바꾼 주문은 건드리지 않는다 */
  function clearRefundLock(orderId, lockStamp, stamp) {
    return store.transaction(() => {
      const current = store.get(K.orders, orderId);
      if (!current || current.status !== ORDER_STATUS.paid || !current.refundingAt || (lockStamp !== undefined && current.refundingAt !== lockStamp)) return { order: current || null, cleared: false };
      const next = { ...current, refundingAt: null, pendingRefund: null, pgCancelRequestedId: null, updatedAt: stamp };
      store.put(K.orders, orderId, next);
      return { order: next, cleared: true };
    });
  }
  /* 결제사가 전액 취소를 확인했다: 자격을 다시 따지지 않고 REFUNDED로 마감한다(pendingRefund의 사유 · 강제 여부 · 관리자를 보존).
     웹훅이 먼저 닫았으면, 이 관리자 호출이 시작한 환불(refundRequestStamp가 같음)일 때 duplicate:false로 돌려 감사 기록이 빠지지 않게 한다 */
  function finalizePgRefund(orderId, stamp, { requestStamp, eligibility }) {
    return store.transaction(() => {
      const latest = getOrder(orderId);
      if (latest.status === ORDER_STATUS.refunded) {
        const view = refundedView(latest, stamp);
        return requestStamp && latest.refundRequestStamp === requestStamp ? { ...view, duplicate: false } : view;
      }
      if (latest.status !== ORDER_STATUS.paid) throw fault(409, 'ORDER_NOT_PAID', '결제가 끝난 주문만 환불할 수 있어요.');
      const fields = latest.pendingRefund ? pendingRefundFields(latest, 'admin') : { refundForced: false, refundReason: null, refundVia: 'admin', refundRequestStamp: requestStamp || null };
      const next = applyRefund(latest, stamp, { ...fields, pgCancelRequired: true, pgCancelledAt: stamp });
      const shown = eligibility || { canRefund: !next.refundForced, reasons: [] };
      return { order: publicOrder(next, { now: stamp }), canRefund: shown.canRefund, reasons: shown.reasons, forced: Boolean(next.refundForced), pgCancelRequired: true, pgCancelled: true, duplicate: false };
    });
  }
  /* 결제사가 취소를 접수만 했다(비동기). 주문은 PAID 그대로, 열람 코드 · 서재 권한도 그대로, 내려받기만 refundingAt으로 잠근다.
     duplicate: 이미 접수된 취소를 다시 확인한 것(감사 기록은 최초 접수 때 한 번만) */
  function pendingRefundView(orderId, stamp, { cancelId = null, eligibility, forced, duplicate = false } = {}) {
    return store.transaction(() => {
      const latest = getOrder(orderId);
      if (latest.status !== ORDER_STATUS.paid) return null;
      const next = { ...latest, pgCancelRequestedId: cancelId || latest.pgCancelRequestedId || null, updatedAt: stamp };
      store.put(K.orders, orderId, next);
      const shown = eligibility || refundEligibility(next, stamp);
      return { order: publicOrder(next, { now: stamp }), pending: true, pgCancelStatus: 'REQUESTED', pgCancelId: next.pgCancelRequestedId, canRefund: shown.canRefund, reasons: shown.reasons,
        forced: forced ?? Boolean(next.pendingRefund?.forced), pgCancelRequired: true, pgCancelled: false, duplicate: Boolean(duplicate) };
    });
  }
  const cancelUnknown = () => fault(503, 'PG_CANCEL_UNKNOWN', '결제사 취소 결과를 확인하지 못했어요. 환불 잠금을 유지하니 잠시 후 다시 확인해 주세요.', true);
  const cancelFailed = retryable => fault(502, 'PG_CANCEL_FAILED', '결제사가 결제 취소를 받지 않았어요. 결제사 화면에서 확인해 주세요.', retryable);
  /* 같은 취소 시도를 다시 보낼 때 쓸 사유. 처음 보낸 사유(암호화해 둔 pendingRefund.reasonEnc)를 그대로 복원해 같은 본문 · 같은 멱등키로 보낸다 */
  const pendingCancelReason = order => { try { return order.pendingRefund?.reasonEnc ? store.decrypt(order.pendingRefund.reasonEnc).reason || '' : ''; } catch { return ''; } };
  /* 잠금 해제 결과(clearRefundLock)를 응답으로. state · cleared · order는 모두 트랜잭션 뒤 원장에서 계산한다(웹훅이 먼저 REFUNDED로 바꿨어도 서로 맞는다) */
  const clearedView = (orderId, { order: after, cleared }, stamp) => {
    const finalOrder = after || getOrder(orderId);
    const state = finalOrder.status === ORDER_STATUS.refunded ? 'REFUNDED' : finalOrder.status;
    return { state, reconciled: cleared, cleared, order: publicOrder(finalOrder, { now: stamp }) };
  };

  /* 토스 낡은 잠금 대조(refundOrder의 stale · reconcileOrder 공통). 토스는 취소를 처리하는 중에도 조회가 DONE이라 조회만으로는 잠금을 풀지 않는다.
     1) 조회 CANCELLED → REFUNDED, UNKNOWN → 잠금 유지
     2) 조회 OPEN → 저장된 같은 멱등키로 같은 취소를 다시 보내 그 시도의 확정 결과를 본다
        SUCCEEDED → REFUNDED · REQUESTED(409 처리 중) → 잠금 유지 · FAILED(명시적 4xx 거절) → 이때만 잠금 해제 · UNKNOWN → 한 번 더 조회해 CANCELLED면 REFUNDED, 아니면 잠금 유지
     돌려주는 값: { state: 'REFUNDED', done } | { state: 'REQUESTED' } | { state: 'PAID', order, cleared } | { state: 'UNKNOWN' } */
  async function reconcileToss(order, stamp) {
    const requestStamp = order.pendingRefund?.requestedAt || order.refundingAt;
    const refunded = () => ({ state: 'REFUNDED', done: finalizePgRefund(order.id, stamp, { requestStamp }) });
    const first = await lookupStatus(order);
    if (first === 'CANCELLED') return refunded();
    if (first !== 'OPEN') return { state: 'UNKNOWN' };
    let result;
    try { result = await requestPgCancel(order, pendingCancelReason(order), { ...pgOptions, timeoutMs: cancelTimeoutMs }); } catch { result = { outcome: 'UNKNOWN' }; }
    if (result.outcome === 'SUCCEEDED') return refunded();
    if (result.outcome === 'REQUESTED') return { state: 'REQUESTED' };
    if (result.outcome === 'FAILED') return { state: 'PAID', ...clearRefundLock(order.id, order.refundingAt, stamp) };
    if (await lookupStatus(order) === 'CANCELLED') return refunded();
    return { state: 'UNKNOWN' };
  }

  /* 관리자 환불. 포트원 · 토스 결제는 결제사 취소가 확인돼야만 REFUNDED가 된다.
     skipPgCancel(관리자가 결제사 화면에서 이미 취소함)이나 manual 정산만 외부 호출을 건너뛴다 */
  async function refundOrder(orderId, { force = false, reason = '', skipPgCancel = false, now, actor = 'admin' } = {}) {
    const stamp = at(now);
    if (typeof reason !== 'string' || reason.length > 500 || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(reason)) throw fault(400, 'INVALID_INPUT', '환불 사유를 확인해 주세요.');
    if (typeof skipPgCancel !== 'boolean') throw fault(400, 'INVALID_INPUT');
    if (refunding.has(orderId)) throw fault(409, 'REFUND_IN_PROGRESS', '이 주문의 환불을 처리하고 있어요. 잠시 후 다시 확인해 주세요.', true);
    refunding.add(orderId);
    try {
      const refundReason = reason.trim() ? store.encrypt({ reason: reason.trim() }) : null;
      const refundActor = typeof actor === 'string' && actor ? actor.slice(0, 80) : 'admin';
      const finish = (order, eligibility) => {
        const next = applyRefund(order, stamp, { refundForced: !eligibility.canRefund, refundReason, refundVia: 'admin', refundedBy: refundActor, refundRequestStamp: stamp,
          pgCancelRequired: !skipPgCancel && PG_CANCEL_PROVIDERS.includes(order.pgProvider), ...(skipPgCancel ? { pgCancelSkipped: true } : {}) });
        return { order: publicOrder(next, { now: stamp }), canRefund: eligibility.canRefund, reasons: eligibility.reasons, forced: !eligibility.canRefund, pgCancelRequired: next.pgCancelRequired, pgCancelled: false, duplicate: false };
      };
      // 1단계(원자적): 상태 · 자격 확인. 결제사 취소가 필요하면 refundingAt · pendingRefund를 디스크에 남겨 그동안 내려받기 · 코드 사용을 막는다
      const prepare = () => {
        // 보류된 내려받기 완료 기록부터 원장에 다시 쓴다(SQLite가 돌아왔으면 여기서 downloadedAt이 확정돼 일반 환불이 막힌다)
        flushPendingDownload(orderId);
        return store.transaction(() => {
          const order = getOrder(orderId);
          if (order.status === ORDER_STATUS.refunded) return { done: refundedView(order, stamp) };
          if (order.status !== ORDER_STATUS.paid) throw fault(409, 'ORDER_NOT_PAID', '결제가 끝난 주문만 환불할 수 있어요.');
          // 파일을 보내는 중에는 환불하지 않는다(전송이 끝나면 내려받음으로 기록돼 환불 자격이 바뀐다)
          if ((activeDownloads.get(orderId) || 0) > 0) throw fault(409, 'DOWNLOAD_IN_PROGRESS', '이 주문의 파일을 내려받는 중이에요. 잠시 후 다시 시도해 주세요.', true);
          const callPg = !skipPgCancel && PG_CANCEL_PROVIDERS.includes(order.pgProvider);
          // 앞선 요청(재시작 전 · 접수만 된 취소 · 결과 모름)이 남긴 잠금: 새 취소를 부르기 전에 결제사 상태부터 대조한다
          if (callPg && order.refundingAt) return { stale: order };
          const eligibility = refundEligibility(order, stamp);
          if (!eligibility.canRefund && force !== true) throw Object.assign(fault(409, 'REFUND_RESTRICTED', '이미 내려받았거나 웹북 코드를 썼거나 7일이 지나 환불이 제한돼요.'), { reasons: eligibility.reasons });
          // 수동 정산 · skipPgCancel은 외부 호출이 없으니 이 트랜잭션에서 바로 끝낸다
          if (!callPg) return { done: finish(order, eligibility) };
          // 결제사 취소 시도마다 새 번호 · 새 멱등키(토스). 같은 시도의 결과를 다시 물을 때만 같은 키를 쓴다
          const cancelAttemptCount = (order.cancelAttemptCount || 0) + 1;
          const marked = { ...order, refundingAt: stamp, pgCancelRequestedId: null, cancelAttemptCount, updatedAt: stamp,
            pendingRefund: { forced: !eligibility.canRefund, reasonEnc: refundReason, actor: refundActor, via: 'admin', requestedAt: stamp, idempotencyKey: `${order.id}:cancel:${cancelAttemptCount}` } };
          store.put(K.orders, order.id, marked);
          return { order: marked, eligibility };
        });
      };
      let prepared = prepare();
      if (prepared.stale) {
        const stale = prepared.stale, staleRequest = stale.pendingRefund?.requestedAt || stale.refundingAt;
        if (stale.pgProvider === 'toss') {
          const settled = await reconcileToss(stale, stamp);
          if (settled.state === 'REFUNDED') return settled.done;
          if (settled.state === 'REQUESTED') return pendingRefundView(orderId, stamp, { duplicate: true }) || refundedView(getOrder(orderId), stamp);
          // 토스가 앞선 취소 시도를 명시적으로 거절했을 때만 잠금이 풀린다. 그 밖(처리 중인지 모름)은 잠금 유지
          if (settled.state !== 'PAID') throw cancelUnknown();
        } else {
          const status = await lookupStatus(stale);
          if (status === 'CANCELLED') return finalizePgRefund(orderId, stamp, { requestStamp: staleRequest });
          if (status === 'REQUESTED') return pendingRefundView(orderId, stamp, { duplicate: true }) || refundedView(getOrder(orderId), stamp);
          if (status !== 'PAID') throw cancelUnknown();
          // 결제사는 취소하지 않았다(또는 이 취소가 실패했다): 낡은 잠금을 걷고 처음부터(자격 확인 → 새 취소) 다시 한다
          clearRefundLock(orderId, stale.refundingAt, stamp);
        }
        prepared = prepare();
        if (prepared.stale) throw cancelUnknown();
      }
      if (prepared.done) return prepared.done;
      const { eligibility } = prepared, context = { requestStamp: stamp, eligibility };
      let result;
      try { result = await requestPgCancel(prepared.order, reason, { ...pgOptions, timeoutMs: cancelTimeoutMs }); } catch (error) {
        // 키 · 결제 번호가 없어 결제사를 부르지도 못했다: 주문은 PAID 그대로, 이 요청이 남긴 잠금만 걷는다
        clearRefundLock(orderId, stamp, stamp);
        throw error;
      }
      const forced = !eligibility.canRefund;
      if (result.outcome === 'SUCCEEDED') return finalizePgRefund(orderId, stamp, context);
      // 결제사 접수(포트원 비동기 · 토스 409 처리 중): 잠금을 유지하고 202 pending
      if (result.outcome === 'REQUESTED') return pendingRefundView(orderId, stamp, { cancelId: result.cancelId, eligibility, forced }) || finalizePgRefund(orderId, stamp, context);
      // 결제사가 이 취소를 명시적으로 거절했을 때만 잠금을 걷는다
      if (result.outcome === 'FAILED') { clearRefundLock(orderId, stamp, stamp); throw cancelFailed(false); }
      // 결과 모름(시간 초과 · 연결 끊김 · 5xx · 409): 잠금을 함부로 걷지 않고 결제사 실제 상태를 조회해 대조한다
      const status = await lookupStatus(prepared.order);
      if (status === 'CANCELLED') return finalizePgRefund(orderId, stamp, context);
      // 토스 조회 DONE · 잔액 있는 PARTIAL_CANCELED(OPEN)는 취소 처리 중일 수 있다: 잠금을 유지한다(재시도 · 대조가 같은 멱등키로 확정한다)
      if (prepared.order.pgProvider === 'toss') throw cancelUnknown();
      if (status === 'REQUESTED') return pendingRefundView(orderId, stamp, { eligibility, forced }) || finalizePgRefund(orderId, stamp, context);
      if (status === 'PAID') { clearRefundLock(orderId, stamp, stamp); throw cancelFailed(true); }
      // 조회까지 실패: 돈이 돌아갔을 수 있으니 잠금을 유지한다(내려받기 토큰이 통과하지 못한다)
      throw cancelUnknown();
    } finally { refunding.delete(orderId); }
  }

  /* 디스크에 남은 환불 잠금(재시작 · 응답 유실 · 비동기 취소 접수 뒤)을 결제사 상태와 대조한다.
     CANCELLED면 REFUNDED로 마감, 취소 안 됨(포트원 PAID · 토스 명시적 거절)이 확인될 때만 잠금을 걷고, 그 밖(REQUESTED · UNKNOWN)은 잠금을 유지한다 */
  async function reconcileOrder(orderId, { now } = {}) {
    const stamp = at(now);
    const order = getOrder(orderId);
    if (order.status !== ORDER_STATUS.paid || !order.refundingAt || !PG_CANCEL_PROVIDERS.includes(order.pgProvider)) return { state: order.status, reconciled: false };
    if (refunding.has(orderId)) return { state: 'REFUNDING', reconciled: false };
    refunding.add(orderId);
    try {
      if (order.pgProvider === 'toss') {
        const settled = await reconcileToss(order, stamp);
        if (settled.state === 'REFUNDED') return { state: 'REFUNDED', reconciled: true, order: settled.done.order };
        if (settled.state === 'REQUESTED') return { state: 'REQUESTED', reconciled: false, pending: true, duplicate: true };
        if (settled.state === 'PAID') return clearedView(orderId, settled, stamp);
        return { state: 'UNKNOWN', reconciled: false };
      }
      const status = await lookupStatus(order);
      if (status === 'CANCELLED') {
        const done = finalizePgRefund(orderId, stamp, { requestStamp: order.pendingRefund?.requestedAt || order.refundingAt });
        return { state: 'REFUNDED', reconciled: true, order: done.order };
      }
      if (status === 'PAID') return clearedView(orderId, clearRefundLock(orderId, order.refundingAt, stamp), stamp);
      return { state: status, reconciled: false };
    } finally { refunding.delete(orderId); }
  }

  /* 파일 전송 시작. 전송 중에는 환불을 막고(DOWNLOAD_IN_PROGRESS), 원장에 downloadPendingAt(전송 시도)을 남긴다.
     돌려주는 함수(= release)와 메서드:
     - complete(now): 파일을 끝까지 보냈다. downloadedAt을 기록하고 downloadPendingAt을 걷는다. 기록이 실패하면(SQLITE_BUSY 등)
       pendingDownloadUsage에 보관하고 downloadPendingAt을 남겨 일반 환불을 막는다(다음 환불 · 조회 때 다시 기록한다)
     - release(): 전송 종료(finally)에서 한 번. 끝까지 보내지 못했고 다른 전송 · 보류 기록이 없으면 downloadPendingAt을 걷는다 */
  function beginDownload(orderId, now) {
    const stamp = at(now);
    const order = store.transaction(() => {
      const current = getOrder(orderId);
      if (current.status !== ORDER_STATUS.paid) throw fault(409, 'ORDER_NOT_PAID', '결제가 끝난 주문이 아니에요.');
      if (current.refundingAt || refunding.has(current.id)) throw fault(409, 'REFUND_IN_PROGRESS', '이 주문의 환불을 처리하고 있어요.', true);
      // 이미 내려받은 주문은 전송 시도를 따로 남길 필요가 없다(이미 환불 제한)
      if (!current.downloadedAt && !current.downloadPendingAt) store.put(K.orders, current.id, { ...current, downloadPendingAt: stamp });
      return current;
    });
    bump(activeDownloads, order.id, 1);
    let completed = false, released = false;
    const complete = doneNow => {
      if (completed) return;
      completed = true;
      const doneStamp = at(doneNow);
      try {
        store.transaction(() => {
          const current = store.get(K.orders, order.id);
          if (current) store.put(K.orders, order.id, { ...current, downloadedAt: current.downloadedAt || doneStamp, downloadPendingAt: null, updatedAt: doneStamp });
        });
      } catch {
        // 기록 실패가 전송을 깨지 않는다. 대신 완료 사실을 보관하고 downloadPendingAt을 남겨 일반 환불을 막는다
        if (!pendingDownloadUsage.has(order.id)) pendingDownloadUsage.set(order.id, doneStamp);
      }
    };
    const release = () => {
      if (released) return;
      released = true;
      bump(activeDownloads, order.id, -1);
      if (completed || (activeDownloads.get(order.id) || 0) > 0 || pendingDownloadUsage.has(order.id)) return;
      // 끝까지 보내지 못했다(중도 끊김 · 오류): 전송 시도 표시만 걷는다(실패하면 남아 일반 환불이 보류된다 · 강제 환불은 된다)
      try {
        store.transaction(() => {
          const current = store.get(K.orders, order.id);
          if (current?.downloadPendingAt && !current.downloadedAt) store.put(K.orders, order.id, { ...current, downloadPendingAt: null });
        });
      } catch { /* 표시가 남으면 DOWNLOAD_PENDING_VERIFICATION으로 일반 환불만 보류된다 */ }
    };
    return Object.assign(() => release(), { complete, release, abort: release });
  }

  // 요금제 특전으로 세는 직접 구매인가. 서재 줄의 특전 표시, 서재의 대표 특전, 요금제(perkUntil)가 모두 이 조건을 쓴다.
  // 실제 돈의 증거(포트원 LIVE 채널, 토스 실제 키로 한 승인, 관리자의 입금 확인)가 그 결제사의 것으로 적힌 주문만 센다. 증거가 없으면(시험, 모름, 모르는 결제사) 세지 않는다.
  // 증거 칸이 생기기 전에 확정한 옛 주문은 관리자의 입금 확인만 센다(옛 온라인 결제는 실제 돈인지 알 수 없어 세지 않는다)
  const perkOrder = order => order?.status === ORDER_STATUS.paid && !order.refundingAt
    && (Object.hasOwn(order, 'payProof') ? Object.hasOwn(PAY_PROOF, order.pgProvider) && order.payProof === PAY_PROOF[order.pgProvider] : order.pgProvider === 'manual');

  function ownedRow(order, entitlement, stamp) {
    const book = BOOK_CATALOG[order.bookId];
    let accessCode = null;
    if (order.status === ORDER_STATUS.paid && order.accessCodeSecret) { try { accessCode = store.decrypt(order.accessCodeSecret).code || null; } catch { accessCode = null; } }
    const perkExpiresAt = addDays(entitlement.grantedAt, READER_PERK_DAYS);
    const updatesActivated = Boolean(order.codeActivatedAt || order.downloadedAt || (order.paidAt && Date.parse(stamp) - Date.parse(order.paidAt) > REFUND_WINDOW_DAYS * DAY));
    return { orderId: order.id, bookId: order.bookId, lang: langOf(order), currency: currencyOf(order), productId: order.productId, title: book?.title || order.title, edition: book?.edition || null, planName: order.planName, weeks: order.weeks,
      grantedAt: entitlement.grantedAt, paidAt: order.paidAt, updatesUntil: order.updatesUntil, updatesActive: !order.refundingAt && Date.parse(order.updatesUntil) > Date.parse(stamp), updatesActivated,
      webbookUrl: book?.webbookUrl || null, downloads: downloadTokens(order, stamp), ...(accessCode ? { accessCode } : {}),
      source: 'direct', perk: { kind: 'solio_reader_trial', days: READER_PERK_DAYS, grantedAt: entitlement.grantedAt, expiresAt: perkExpiresAt,
        // 요금제(perkUntil)처럼 받은 시각부터 끝나는 시각 전까지만 켜져 있다
        active: perkOrder(order) && Date.parse(entitlement.grantedAt) <= Date.parse(stamp) && Date.parse(perkExpiresAt) > Date.parse(stamp) } };
  }
  /* 외부 판매처 독자 코드로 연결한 권한(kind: 'reader'). 주문 · 결제 원장과 무관하고 내려받기 토큰을 내지 않는다 */
  function readerOwnedRow(entitlement, stamp) {
    const book = BOOK_CATALOG[entitlement.bookId] || BOOK_CATALOG['ai-manual-v1'];
    const perk = entitlement.perk ? { ...entitlement.perk, active: Date.parse(entitlement.grantedAt) <= Date.parse(stamp) && Date.parse(entitlement.perk.expiresAt) > Date.parse(stamp) } : null;
    // 예전에 12주 상품으로 일괄 기록한 개인 권한도 실제 기간에 맞춰 보여 준다.
    const productId = entitlement.codeType === 'single' ? readerProductId(book, entitlement.weeks, entitlement.productId) : entitlement.productId;
    return { orderId: entitlement.id, source: 'reader_code', channel: entitlement.channel || 'external', bookId: entitlement.bookId, lang: book.lang, currency: book.currency, productId,
      title: book.title, edition: book.edition, planName: '서점 구매 독자 인증', weeks: entitlement.weeks || 12, grantedAt: entitlement.grantedAt, paidAt: null,
      updatesUntil: entitlement.updatesUntil, updatesActive: Date.parse(entitlement.updatesUntil) > Date.parse(stamp), updatesActivated: true, webbookUrl: book.webbookUrl, downloads: null, perk };
  }
  const rowsBy = (kind, field, value) => store.db.prepare(`SELECT body FROM documents WHERE kind=? AND json_extract(body,'$.${field}')=? ORDER BY rowid`).all(kind, value).map(row => JSON.parse(row.body));

  /* 기존 공용 해시가 환경 변수로 단일 판본에 고정된 경우, 예전 방식으로 저장된 다른 판본 권한을 조회 시에도 고정 판본으로 정정해 해석한다 */
  function resolveEditionEntitlement(entitlement) {
    if (entitlement?.kind !== 'reader' || entitlement.codeType !== 'edition' || typeof entitlement.id !== 'string') return entitlement;
    const match = /^reader:edition:([0-9a-f]{16}):/.exec(entitlement.id);
    if (!match) return entitlement;
    const matched = readerCodes.entries.filter(entry => entry.hash.startsWith(match[1]));
    if (matched.length !== 1 || matched[0].allowedBookIds.length !== 1) return entitlement;
    const fixedBookId = matched[0].allowedBookIds[0];
    if (entitlement.bookId === fixedBookId) return entitlement;
    const fixedBook = BOOK_CATALOG[fixedBookId];
    return fixedBook ? { ...entitlement, bookId: fixedBookId, productId: readerProductId(fixedBook) } : entitlement;
  }

  // 요금제를 확인할 때는 내려받기 표를 발급하거나 대기 중인 주문을 바꾸지 않는다.
  function perkUntil(accountId, now) {
    if (!UUID.test(String(accountId || ''))) throw fault(401, 'AUTH_REQUIRED');
    const time = Date.parse(at(now));
    let latest = null;
    for (const row of rowsBy(K.entitlements, 'accountKey', accountKey(accountId))) {
      // 그 시각에 살아 있는 특전만 본다. 아직 계정에 들어오지 않은(그 시각 뒤에 받은) 특전은 세지 않는다.
      if (row.revokedAt || !(Date.parse(row.grantedAt) <= time)) continue;
      let expires;
      if (row.kind === 'reader') {
        if (!Object.hasOwn(BOOK_CATALOG, resolveEditionEntitlement(row).bookId || '')) continue;
        expires = row.perk?.expiresAt;
      } else {
        const order = store.get(K.orders, row.orderId);
        // 시험 결제와 시험 여부를 모르는 온라인 결제의 주문은 서재에는 들어가도 요금제 특전으로 세지 않는다(서재의 특전 표시와 같은 조건)
        if (!perkOrder(order)) continue;
        expires = addDays(row.grantedAt, READER_PERK_DAYS);
      }
      if (Date.parse(expires) > time && (!latest || Date.parse(expires) > Date.parse(latest))) latest = expires;
    }
    return latest;
  }

  function library(accountId, { now } = {}) {
    const stamp = at(now);
    if (!UUID.test(String(accountId || ''))) throw fault(401, 'AUTH_REQUIRED');
    flushAllPendingDownloads();
    const owner = accountKey(accountId);
    const owned = [];
    for (const entitlement of rowsBy(K.entitlements, 'accountKey', owner)) {
      if (entitlement.revokedAt) continue;
      if (entitlement.kind === 'reader') {
        const normalized = resolveEditionEntitlement(entitlement);
        if (Object.hasOwn(BOOK_CATALOG, normalized.bookId || '')) owned.push(readerOwnedRow(normalized, stamp));
        continue;
      }
      const order = store.get(K.orders, entitlement.orderId);
      if (order?.status === ORDER_STATUS.paid) owned.push(ownedRow(order, entitlement, stamp));
    }
    // 대표 특전은 살아 있는 특전 가운데 가장 늦게 끝나는 것이다(요금제의 perkUntil과 같은 날). 살아 있는 것이 없을 때만 꺼진 것 가운데 가장 늦은 것을 보인다.
    // 꺼진 특전(증거 없는 결제, 환불 중)이 살아 있는 것보다 늦게 끝날 수 있어, 가장 늦은 하나만 고르면 요금제와 다른 답이 된다
    const perks = owned.map(row => row.perk).filter(perk => perk?.expiresAt).sort((a, b) => Date.parse(b.expiresAt) - Date.parse(a.expiresAt));
    const readerPerk = perks.find(perk => perk.active) || perks[0] || null;
    const pendingOrders = rowsBy(K.orders, 'accountKey', owner).filter(order => order.status === ORDER_STATUS.reserved || order.status === ORDER_STATUS.pending)
      .map(order => ({ ...publicOrder(order, { now: stamp }), receiptToken: receiptToken(order.id) }));
    return { version: 1, mode: pgConfig.mode, pg: publicPg(pgConfig), globalPg: publicGlobalPg(), catalog: publicCatalog(onSale), owned, pendingOrders, readerPerk };
  }

  /* ---- 외부 판매처 독자 코드 ---- */
  // 1회용 초대코드 찾기 열쇠. 서버 비밀 키로 HMAC을 걸어 DB가 새어도 코드 공간을 밖에서 대입해 볼 수 없게 한다
  const singleCodeKey = compact => keyed('book-reader-single', compact);
  const readerEntitlementView = (entitlement, stamp) => { const owned = readerOwnedRow(entitlement, stamp); return { owned, perk: owned.perk }; };
  // 처음 연 곳에서만 기간을 정한다. 예전에 앱에 연결한 코드에는 당시 권한의 기간을 옮긴다.
  function startReaderCode(row, stamp) {
    if (row.startedAt && row.updatesUntil) return row;
    const granted = row.entitlementId && store.get(K.entitlements, row.entitlementId);
    const startedAt = row.startedAt || granted?.grantedAt || stamp;
    return { ...row, startedAt, updatesUntil: row.updatesUntil || granted?.updatesUntil || addDays(startedAt, row.weeks * 7) };
  }
  function readerEntitlementRow({ id, bookId, owner, channel, codeType, weeks, perkDays, stamp, updatesUntil = addDays(stamp, weeks * 7), extra = {} }) {
    const book = BOOK_CATALOG[bookId];
    return { id, kind: 'reader', orderId: null, bookId, productId: readerProductId(book, weeks), accountKey: owner, via: 'reader_code', channel, codeType, weeks, grantedAt: stamp, updatesUntil,
      perk: { kind: 'solio_reader_trial', days: perkDays, grantedAt: stamp, expiresAt: addDays(stamp, perkDays) }, revokedAt: null, ...extra };
  }
  function readerChannel(value, fallback = 'external') {
    if (value == null) return fallback;
    if (typeof value !== 'string') throw fault(400, 'INVALID_INPUT', '판매처를 확인해 주세요.');
    const channel = value.trim().toLowerCase() || fallback;
    if (!READER_CHANNELS.includes(channel)) throw fault(400, 'INVALID_INPUT', '판매처를 확인해 주세요.');
    return channel;
  }
  function readerBook(value) {
    const bookId = value == null ? 'ai-manual-v1' : value;
    if (typeof bookId !== 'string' || !Object.hasOwn(BOOK_CATALOG, bookId)) throw fault(400, 'INVALID_INPUT', '도서를 확인해 주세요.');
    return bookId;
  }

  /* 외부 판매처에서 산 독자가 부록 2 코드(공용) · 1회용 초대코드 · 자체결제 열람 코드(주문 번호 없이)로 서재를 연결한다.
     주문 · 결제 원장은 자체결제 코드일 때 accountKey만 붙이고, codeActivatedAt(7일 환불 제한)은 쓰지 않는다 */
  function claimReaderCodeForAccount(accountId, { accessCode, channel = 'external', bookId = 'ai-manual-v1' } = {}, now) {
    const stamp = at(now);
    if (!UUID.test(String(accountId || ''))) throw fault(401, 'AUTH_REQUIRED');
    const book = readerBook(bookId), via = readerChannel(channel);
    const compact = normalizeReaderCode(accessCode);
    if (!compact) throw READER_CODE_FAULT();
    const owner = accountKey(accountId);
    return store.transaction(() => {
      // 1. 관리자가 판매처별로 낸 1회용 초대코드
      const single = store.get(K.readerCodes, singleCodeKey(compact));
      if (single) {
        if (single.revokedAt) throw READER_CODE_FAULT();
        if (single.claimedBy && single.claimedBy !== owner) throw fault(409, 'ALREADY_CLAIMED', '이미 다른 계정에 연결된 초대코드입니다. hello@synk.im으로 알려 주세요.');
        const existing = single.entitlementId ? store.get(K.entitlements, single.entitlementId) : null;
        const started = startReaderCode(single, stamp);
        if (single.claimedBy === owner && existing && !existing.revokedAt) {
          if (started !== single) store.put(K.readerCodes, single.id, started);
          return { duplicate: true, ...readerEntitlementView(existing, stamp) };
        }
        const entitlement = readerEntitlementRow({ id: 'reader:single:' + single.codeId, bookId: single.bookId, owner, channel: single.channel, codeType: 'single', weeks: single.weeks,
          perkDays: single.perkDays, stamp, updatesUntil: started.updatesUntil, extra: { readerCodeId: single.codeId } });
        store.put(K.entitlements, entitlement.id, entitlement);
        store.put(K.readerCodes, single.id, { ...started, claimedBy: owner, claimedAt: single.claimedAt || stamp, entitlementId: entitlement.id });
        return { duplicate: false, ...readerEntitlementView(entitlement, stamp) };
      }
      // 2. 부록 2 공용 코드. 허용된 판본 목록(allowedBookIds)으로만 등록되며, 같은 공용 코드는 한 계정 한 행(reader:edition:<해시16>:<계정>)으로 동시 보유와 기간·특전 리셋을 막는다.
      //    허용된 다른 판본으로 다시 등록하면 기존 행의 bookId·productId만 정정하고 원판 기록(bookIdCorrectedFrom·correctedAt)을 남기되 기간·특전은 유지한다
      const hash = hashReaderCode(compact, readerCodes.salt);
      let matchedEntry = null;
      for (const entry of readerCodes.entries) if (safeEqualHex(entry.hash, hash)) matchedEntry = entry;
      if (matchedEntry) {
        if (!matchedEntry.allowedBookIds.includes(book)) throw READER_CODE_FAULT();
        const entitlementId = 'reader:edition:' + matchedEntry.hash.slice(0, 16) + ':' + owner, codeKey = readerEditionKey(compact);
        const live = row => !!row && !row.revokedAt;
        const owned = rowsBy(K.entitlements, 'accountKey', owner);
        const personal = owned.findLast(row => row.kind === 'reader' && row.codeType === 'single' && row.bookId === book && live(row));
        if (personal) return { duplicate: true, ...readerEntitlementView(personal, stamp) };
        let existing = store.get(K.entitlements, entitlementId);
        // 소금을 바꿔 해시가 달라져도 같은 코드의 살아 있는 행을 찾는다. 소금과 상관없는 열쇠(codeKey)로 찾고,
        // 그 열쇠가 없는 옛 행은 기본 소금과 앞서 쓴 소금들의 해시 앞 16자로 찾는다. 찾으면 특전과 기간을 다시 시작하지 않는다
        if (!live(existing)) {
          const legacy = new Set([READER_CODE_SALT, ...(readerCodes.previous || [])].map(salt => 'reader:edition:' + hashReaderCode(compact, salt).slice(0, 16) + ':' + owner));
          existing = owned.find(row => row.kind === 'reader' && row.codeType === 'edition' && live(row)
            && (row.codeKey === codeKey || legacy.has(row.id))) || existing;
        }
        if (live(existing)) {
          // 열쇠가 없는 옛 행에는 찾은 김에 열쇠를 적는다. 다음에 소금을 바꿀 때는 앞 소금을 남기지 않아도 이 행을 찾는다
          if (!existing.codeKey) {
            existing = { ...existing, codeKey };
            store.put(K.entitlements, existing.id, existing);
          }
          if (existing.bookId === book) return { duplicate: true, ...readerEntitlementView(existing, stamp) };
          const corrected = { ...existing, bookId: book, productId: readerProductId(BOOK_CATALOG[book]), bookIdCorrectedFrom: existing.bookId, correctedAt: stamp };
          store.put(K.entitlements, existing.id, corrected);
          return { duplicate: true, ...readerEntitlementView(corrected, stamp) };
        }
        const entitlement = readerEntitlementRow({ id: entitlementId, bookId: book, owner, channel: via, codeType: 'edition', weeks: 12, perkDays: READER_PERK_DAYS, stamp, extra: { codeKey } });
        store.put(K.entitlements, entitlementId, entitlement);
        return { duplicate: false, ...readerEntitlementView(entitlement, stamp) };
      }
      // 3. 자체결제 주문의 열람 코드를 주문 번호 없이 넣은 경우
      const orderCode = normalizeAccessCode(accessCode);
      const codeRow = orderCode ? store.get(K.codes, sha256(orderCode)) : null;
      const order = codeRow && !codeRow.revokedAt ? store.get(K.orders, codeRow.orderId) : null;
      if (order && order.status === ORDER_STATUS.paid && safeEqualHex(order.accessCodeHash || '0'.repeat(64), sha256(orderCode))) {
        if (order.accountKey && order.accountKey !== owner) throw fault(409, 'ALREADY_CLAIMED', '이미 다른 계정 서재에 연결된 주문이에요.');
        const { entitlement, duplicate } = grantEntitlement(order, owner, stamp, 'code');
        const next = order.accountKey === owner ? order : { ...order, accountKey: owner, updatedAt: stamp };
        if (next !== order) store.put(K.orders, order.id, next);
        const owned = ownedRow(next, entitlement, stamp);
        return { duplicate, owned, perk: owned.perk };
      }
      throw READER_CODE_FAULT();
    });
  }

  function readerOrderKey(channel, order, note) {
    const normalized = normalizeReaderOrder(order);
    if (!normalized) throw fault(400, 'INVALID_INPUT', '주문 번호를 확인해 주세요.');
    if (note?.toUpperCase().includes(normalized)) throw fault(400, 'INVALID_INPUT', '메모에서 주문 번호를 빼 주세요.');
    return keyed('book-reader-order', channel, normalized);
  }

  /* 판매처의 같은 주문은 발급 응답을 잃어도 원래 코드를 돌려준다. 회수한 뒤에만 새로 발급한다. */
  function issueReaderCode({ bookId = 'ai-manual-v1', channel = 'kmong', weeks = 12, perkDays = READER_PERK_DAYS, note = '', order } = {}, { now, actor = 'admin', onCommit = null } = {}) {
    const stamp = at(now);
    const book = readerBook(bookId), via = readerChannel(channel, 'kmong');
    if (!Number.isSafeInteger(weeks) || weeks < 1 || weeks > 104) throw fault(400, 'INVALID_INPUT', '업데이트 주 수를 확인해 주세요.');
    if (!Number.isSafeInteger(perkDays) || perkDays < 0 || perkDays > 365) throw fault(400, 'INVALID_INPUT', '특전 기간을 확인해 주세요.');
    if (note != null && (typeof note !== 'string' || note.length > 200 || CONTROL.test(note))) throw fault(400, 'INVALID_INPUT', '메모를 확인해 주세요.');
    const orderKey = order === undefined ? null : readerOrderKey(via, order, note);
    return store.transaction(() => {
      const existing = orderKey && rowsBy(K.readerCodes, 'orderKey', orderKey).find(row => !row.revokedAt);
      if (existing) {
        if (existing.bookId !== book || existing.weeks !== weeks) throw fault(409, 'READER_ORDER_MISMATCH', '이 주문에 발급한 책과 기간을 확인해 주세요.');
        const again = { codeId: existing.codeId, accessCode: store.decrypt(existing.codeSecret).code, bookId: book, channel: via,
          weeks, perkDays: existing.perkDays, createdAt: existing.createdAt, duplicate: true };
        if (onCommit) onCommit({ codeId: again.codeId, duplicate: true });
        return again;
      }
      let code = null, key = null;
      for (let i = 0; i < 16 && !code; i++) {
        const candidate = `SYNK-${randomText(CODE_ALPHABET, 4)}-${randomText(CODE_ALPHABET, 4)}`;
        const compact = normalizeReaderCode(candidate), candidateKey = singleCodeKey(compact), editionHash = hashReaderCode(compact, readerCodes.salt);
        if (!store.get(K.readerCodes, candidateKey) && !store.get(K.codes, sha256(candidate)) && !readerCodes.hashes.some(allowed => safeEqualHex(allowed, editionHash)) && !readerCodes.conflicts.some(blocked => safeEqualHex(blocked, editionHash))) { code = candidate; key = candidateKey; }
      }
      if (!code) throw fault(503, 'TEMPORARY_UNAVAILABLE', '초대코드를 만들지 못했어요. 다시 시도해 주세요.', true);
      const codeId = 'rc_' + randomBytes(12).toString('hex');
      store.put(K.readerCodes, key, { id: key, codeId, codeSecret: store.encrypt({ code }), bookId: book, channel: via, weeks, perkDays, note: (note || '').trim(),
        orderKey, startedAt: null, updatesUntil: null, webOpenedAt: null,
        createdAt: stamp, createdBy: typeof actor === 'string' ? actor.slice(0, 80) : 'admin', claimedBy: null, claimedAt: null, entitlementId: null, revokedAt: null });
      const result = { codeId, accessCode: code, bookId: book, channel: via, weeks, perkDays, createdAt: stamp, ...(orderKey ? { duplicate: false } : {}) };
      if (typeof onCommit === 'function') onCommit({ codeId });
      return result;
    });
  }
  const readerCodeStatus = row => row.revokedAt ? 'revoked' : row.claimedBy ? 'claimed' : row.webOpenedAt ? 'opened' : 'available';
  function maskedReaderCode(row) {
    try { const code = store.decrypt(row.codeSecret).code; if (typeof code === 'string' && code.length >= 4) return 'SYNK-****-' + code.slice(-4); } catch { /* 복호화 실패면 전부 가린다 */ }
    return 'SYNK-****-****';
  }
  /* 관리자 목록: 코드는 끝 네 자리만 보인다. 연결한 계정 열쇠는 내보내지 않는다 */
  function listReaderCodes({ now } = {}) {
    at(now);
    return store.all(K.readerCodes).reverse().map(row => ({ codeId: row.codeId, code: maskedReaderCode(row), status: readerCodeStatus(row), bookId: row.bookId, channel: row.channel, weeks: row.weeks, perkDays: row.perkDays,
      startedAt: row.startedAt || null, updatesUntil: row.updatesUntil || null, hasOrder: Boolean(row.orderKey),
      note: row.note || '', createdAt: row.createdAt, claimedAt: row.claimedAt || null, revokedAt: row.revokedAt || null }));
  }
  /* 관리자 회수: 코드와, 이미 연결된 계정의 독자 권한을 같이 거둔다 */
  function revokeReaderCode(codeId, options) {
    if (typeof codeId !== 'string' || !READER_CODE_ID.test(codeId)) throw fault(404, 'READER_CODE_NOT_FOUND', '초대코드를 찾을 수 없어요.');
    return revokeMatchingCode('codeId', codeId, options);
  }
  function revokeReaderCodeByOrder({ channel, order }, options) {
    if (!text(channel)) throw fault(400, 'INVALID_INPUT');
    return revokeMatchingCode('orderKey', readerOrderKey(readerChannel(channel), order), options);
  }
  function revokeMatchingCode(field, value, { now, actor = 'admin', onCommit = null } = {}) {
    const stamp = at(now);
    return store.transaction(() => {
      const row = rowsBy(K.readerCodes, field, value).at(-1);
      if (!row) throw fault(404, 'READER_CODE_NOT_FOUND', '초대코드를 찾을 수 없어요.');
      const { codeId } = row;
      if (row.revokedAt) return { codeId, status: 'revoked', revokedAt: row.revokedAt, entitlementRevoked: false, duplicate: true };
      store.put(K.readerCodes, row.id, { ...row, revokedAt: stamp, revokedBy: typeof actor === 'string' ? actor.slice(0, 80) : 'admin' });
      const entitlement = row.entitlementId ? store.get(K.entitlements, row.entitlementId) : null;
      const entitlementRevoked = Boolean(entitlement && !entitlement.revokedAt);
      if (entitlementRevoked) store.put(K.entitlements, entitlement.id, { ...entitlement, revokedAt: stamp });
      const result = { codeId, status: 'revoked', revokedAt: stamp, entitlementRevoked, duplicate: false };
      if (typeof onCommit === 'function') onCommit(result);
      return result;
    });
  }

  // 웹에서는 개인 코드만 받는다. 서명이 맞는 표에만 회수 사실을 알려 준다.
  const readerSession = codeId => codeId + '.' + keyed('book-reader-session', codeId);
  function readerFromSession(session) {
    const invalid = () => fault(401, 'READER_SESSION_INVALID');
    if (typeof session !== 'string') throw invalid();
    const [codeId, signature, extra] = session.split('.');
    if (extra !== undefined || !READER_CODE_ID.test(codeId) || !safeEqualHex(keyed('book-reader-session', codeId), signature)) throw invalid();
    const row = rowsBy(K.readerCodes, 'codeId', codeId)[0];
    if (!row) throw invalid();
    if (row.revokedAt) throw fault(410, 'READER_CODE_REVOKED');
    return row;
  }
  function openReaderCode(input, stamp) {
    return store.transaction(() => {
      let row;
      if (Object.hasOwn(input, 'code')) {
        const compact = normalizeReaderCode(input.code);
        row = compact && store.get(K.readerCodes, singleCodeKey(compact));
        if (!row || row.revokedAt) throw fault(404, 'READER_CODE_INVALID');
      } else {
        row = readerFromSession(input.session);
      }
      const started = startReaderCode(row, stamp);
      if (row.webOpenedAt && started === row) return row;
      const opened = { ...started, webOpenedAt: row.webOpenedAt || stamp };
      store.put(K.readerCodes, row.id, opened);
      return opened;
    });
  }
  function openReader(input, { now } = {}) {
    const keys = Object.keys(input);
    if (keys.length !== 1 || !['session', 'code'].includes(keys[0])) throw fault(400, 'INVALID_INPUT');
    const stamp = at(now), row = openReaderCode(input, stamp);
    const { bookId, channel, weeks, startedAt, updatesUntil } = row, lang = langOf(row);
    return { version: 1, bookId, lang, channel, weeks, startedAt, updatesUntil, active: Date.parse(updatesUntil) > Date.parse(stamp),
      session: readerSession(row.codeId), ...releases.view(lang, updatesUntil) };
  }
  function readerDownload({ session, kind }, { now, origin } = {}) {
    if (!DOWNLOAD_KINDS.includes(kind)) throw fault(400, 'INVALID_INPUT');
    const stamp = at(now), row = openReaderCode({ session }, stamp);
    const { id, fileName, size, releaseVersion } = releases.file(langOf(row), row.updatesUntil, kind);
    const expiresAt = new Date(Date.parse(stamp) + 10 * 60_000).toISOString();
    const payload = Buffer.from(JSON.stringify({ c: row.codeId, r: id, k: kind, e: expiresAt })).toString('base64url');
    const token = payload + '.' + keyed('book-reader-download', payload);
    const url = new URL('/api/store/reader/files/' + kind + '?token=' + token, origin);
    return { version: 1, url: url.href, fileName, size, releaseVersion, expiresAt };
  }
  function verifyReaderDownload(token, kind, { now } = {}) {
    const invalid = () => fault(403, 'INVALID_DOWNLOAD_TOKEN');
    if (typeof token !== 'string' || token.length > 512) throw invalid();
    const [payload, signature, extra] = token.split('.');
    if (!payload || extra !== undefined || !safeEqualHex(keyed('book-reader-download', payload), signature)) throw invalid();
    let data;
    try { data = JSON.parse(Buffer.from(payload, 'base64url')); } catch { throw invalid(); }
    if (typeof data?.c !== 'string' || !READER_CODE_ID.test(data.c) || typeof data.r !== 'string' || !DOWNLOAD_KINDS.includes(kind)
      || data.k !== kind || typeof data.e !== 'string' || !(Date.parse(data.e) > Date.parse(at(now)))) throw invalid();
    const row = rowsBy(K.readerCodes, 'codeId', data.c)[0];
    if (!row?.updatesUntil || !data.r.startsWith(langOf(row) + ':')) throw invalid();
    if (row.revokedAt) throw fault(410, 'READER_CODE_REVOKED');
    return releases.file(langOf(row), row.updatesUntil, kind, data.r);
  }

  /* 인앱 주간 업데이트: 책을 가진 계정(업데이트 기간 안)에만 웹북 패치노트를 내준다.
     자체결제 권한으로만 본문을 받을 때는 codeActivatedAt을 기록해 유료 본문 열람 뒤 7일 일반 환불 우회를 막는다 */
  const nonEmpty = value => typeof value === 'string' && value.trim().length > 0;
  const PATCH_LIGHTS = new Set(['keep', 'watch', 'change']);
  const isWeek = week => week && typeof week === 'object' && isCalendarDay(week.week) && isCalendarDay(week.published)
    && week.verdict && typeof week.verdict === 'object' && PATCH_LIGHTS.has(week.verdict.light) && nonEmpty(week.verdict.headline) && nonEmpty(week.verdict.body)
    && week.waste && typeof week.waste === 'object' && nonEmpty(week.waste.name) && nonEmpty(week.waste.why) && nonEmpty(week.waste.instead)
    && week.recipe && typeof week.recipe === 'object' && nonEmpty(week.recipe.title) && nonEmpty(week.recipe.when) && nonEmpty(week.recipe.prompt)
    && Array.isArray(week.summary) && week.summary.length > 0 && week.summary.every(nonEmpty);
  function readUpdatesForAccount(accountId, { now, bookId } = {}) {
    const stamp = at(now);
    if (!UUID.test(String(accountId || ''))) throw fault(401, 'AUTH_REQUIRED');
    if (bookId != null && (typeof bookId !== 'string' || !UPDATE_BOOK_IDS.includes(bookId))) {
      throw fault(400, 'INVALID_INPUT', '도서를 확인해 주세요.');
    }
    const { owned } = library(accountId, { now: stamp });
    const hasRefundLock = rows => rows.some(row => row.source === 'direct' && Date.parse(row.updatesUntil) > Date.parse(stamp) && store.get(K.orders, row.orderId)?.refundingAt);
    let targetBookId, active;
    if (bookId != null) {
      const bookOwned = owned.filter(row => row.bookId === bookId);
      if (!bookOwned.length) throw fault(403, 'BOOK_REQUIRED', '보유한 도서가 확인된 계정에서만 주간 업데이트를 볼 수 있어요.');
      active = bookOwned.filter(row => row.updatesActive);
      if (!active.length) {
        if (hasRefundLock(bookOwned)) throw fault(409, 'REFUND_IN_PROGRESS', '이 주문의 환불을 처리하고 있어요.', true);
        throw fault(403, 'UPDATES_EXPIRED', '주간 업데이트 열람 기간이 끝났어요.');
      }
      targetBookId = bookId;
    } else {
      const supportedOwned = owned.filter(row => UPDATE_BOOK_IDS.includes(row.bookId));
      if (!supportedOwned.length) throw fault(403, 'BOOK_REQUIRED', '보유한 도서가 확인된 계정에서만 주간 업데이트를 볼 수 있어요.');
      const koActive = supportedOwned.filter(row => row.bookId === 'ai-manual-v1' && row.updatesActive);
      const enActive = supportedOwned.filter(row => row.bookId === 'ai-manual-en-v1' && row.updatesActive);
      if (koActive.length) { targetBookId = 'ai-manual-v1'; active = koActive; }
      else if (enActive.length) { targetBookId = 'ai-manual-en-v1'; active = enActive; }
      else {
        if (hasRefundLock(supportedOwned)) throw fault(409, 'REFUND_IN_PROGRESS', '이 주문의 환불을 처리하고 있어요.', true);
        throw fault(403, 'UPDATES_EXPIRED', '주간 업데이트 열람 기간이 끝났어요.');
      }
    }
    let data;
    try { data = loadPatchnotesFor(targetBookId); } catch { data = null; }
    if (!data || typeof data !== 'object' || data.version !== 1 || !Array.isArray(data.weeks) || data.weeks.length === 0 || !data.weeks.every(isWeek)) throw fault(503, 'UPDATES_UNAVAILABLE', '주간 업데이트를 불러오지 못했어요. 잠시 후 다시 시도해 주세요.', true);
    // 외부 독자 코드 활성 권한 없이 자체결제 주문으로만 열람할 때, 이미 사용된 활성 주문이 없을 때만 해당 판본의 가장 빨리 만료되는 주문 하나에 codeActivatedAt을 기록한다(미사용 추가 주문 · 타 판본의 환불 보호)
    if (!active.some(row => row.source === 'reader_code')) {
      const directs = active.filter(row => row.source === 'direct').sort((a, b) => Date.parse(a.updatesUntil) - Date.parse(b.updatesUntil));
      if (directs.length) {
        store.transaction(() => {
          const live = directs.map(row => store.get(K.orders, row.orderId)).filter(o => o && o.status === ORDER_STATUS.paid && !o.refundingAt);
          if (!live.length) {
            const locked = directs.some(row => store.get(K.orders, row.orderId)?.refundingAt);
            if (locked) throw fault(409, 'REFUND_IN_PROGRESS', '이 주문의 환불을 처리하고 있어요.', true);
            throw fault(403, 'BOOK_REQUIRED', '보유한 도서가 확인된 계정에서만 주간 업데이트를 볼 수 있어요.');
          }
          if (live.some(o => o.codeActivatedAt || o.downloadedAt || (o.paidAt && Date.parse(stamp) - Date.parse(o.paidAt) > REFUND_WINDOW_DAYS * DAY))) return;
          const target = live[0];
          store.put(K.orders, target.id, { ...target, codeActivatedAt: stamp, updatedAt: stamp });
        });
      }
    }
    return { version: 1, bookId: targetBookId, season: data.season || null, weeks: data.weeks, latestWeek: data.weeks[0].week };
  }

  function catalogView() { return { version: 1, mode: pgConfig.mode, pg: publicPg(pgConfig), globalPg: publicGlobalPg(), refundPolicy: { windowDays: REFUND_WINDOW_DAYS, restrictedAfter: ['download', 'code_activate'] }, books: publicCatalog(onSale) }; }

  function adminList({ now, status } = {}) {
    const stamp = at(now);
    flushAllPendingDownloads();
    const rows = store.all(K.orders).filter(order => !status || order.status === status).reverse();
    const orders = rows.map(order => {
      const secret = secretOf(order);
      return { ...publicOrder(order, { now: stamp }), email: secret.email || null, receiptNumber: secret.receiptNumber || null, pgProvider: order.pgProvider, pgPaymentId: order.pgPaymentId || null,
        paidBy: order.paidBy || null, pgCancelRequired: order.status === ORDER_STATUS.refunded ? (order.pgCancelRequired ?? null) : null, pgCancelledAt: order.pgCancelledAt || null, downloadedAt: order.downloadedAt || null, downloadPendingAt: order.downloadPendingAt || null, codeActivatedAt: order.codeActivatedAt || null, refundingAt: order.refundingAt || null, refundForced: Boolean(order.refundForced),
        ...(order.settledCurrency ? { settledCurrency: order.settledCurrency, settledAmount: order.settledAmount ?? null } : {}),
        // 결제사 대조가 필요한 기록: 통화 불일치(pgMismatch) · 이미 확정된 주문에 들어온 다른 결제(pgConflicts) · 비동기 취소 접수 번호
        ...(order.pgMismatch ? { pgMismatch: order.pgMismatch } : {}), ...(Array.isArray(order.pgConflicts) && order.pgConflicts.length ? { pgConflicts: order.pgConflicts } : {}),
        ...(order.pgCancelRequestedId ? { pgCancelRequestedId: order.pgCancelRequestedId } : {}),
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

  return { pgConfig, catalogView, createOrder, readOrder, confirmOrder, settleOrderPaid, handlePortoneWebhook, verifyPgPayment: (order, payment) => verifyPgPayment(order, payment, { fetcher, pgConfig, confirmTimeoutMs, lookupTimeoutMs }),
    claimOrderForAccount, claimReaderCodeForAccount, issueReaderCode, listReaderCodes, revokeReaderCode, revokeReaderCodeByOrder,
    openReader, readerDownload, verifyReaderDownload, releases,
    readUpdatesForAccount, recordUsage, refundOrder, reconcileOrder, beginDownload, refundEligibility, library, perkUntil, adminList, verifyReceiptToken, receiptToken, verifyDownloadToken, inspectDownloadToken, getOrder };
}
