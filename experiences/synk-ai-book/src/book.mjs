// SYNK 1호 도서 상점(synk.im/ai/book/) 결제 논리.
// - 위쪽은 DOM 없이 도는 순수 함수(app.test.js가 node에서 바로 부른다), 맨 아래 boot()만 브라우저에서 돈다.
// - 금액은 서버 원장만 믿는다. 주문 요청에 가격 · 금액 칸을 보내지 않고, PG 결제창에 넘기는 금액도 서버 응답의 값이다.
// - 서버에 닿지 못하면 정가로 화면은 그대로 돌고, 주문 단계에서만 오류와 다시 시도를 보인다. 결제 완료를 지어내지 않는다.
// - 한 벌의 스크립트가 세 언어판(ko /ai/book/ · en /ai/book/en/ · mn /ai/book/mn/)을 맡는다. 브라우저에서는 <html lang>에 맞는
//   문구 묶음(copy_en.mjs · copy_mn.mjs)을 불러 useLocale로 바꾸고, node(시험 · 빌드)는 useLocale을 직접 부른다. 기본은 한국어판.
// 서버 계약: workspace.synk.im /api/store/* (docs/마케팅/온라인마케팅지도/engagement/company/book-store-routes.mjs)
import * as KO from './copy.mjs';

/** 지금 언어판의 문구 · 설정(live binding). useLocale만 바꾼다. */
export let COPY, UI, KEEP, LOCALE, BOOK_ID;
/** 언어판 문구 묶음 { COPY, UI, KEEP, LOCALE }으로 바꾼다. */
export function useLocale(pack) {
  if (!pack || !pack.COPY || !pack.UI || !pack.LOCALE) throw new Error('useLocale: COPY · UI · LOCALE이 모두 있어야 한다');
  COPY = pack.COPY; UI = pack.UI; KEEP = pack.KEEP || []; LOCALE = pack.LOCALE; BOOK_ID = LOCALE.bookId;
  return LOCALE;
}
useLocale(KO);
/** <html lang> → 문구 묶음(같은 폴더의 공용 파일. 빌드가 ?v= 지문을 붙인다) */
export const LOCALE_PACKS = Object.freeze({ en: './copy_en.mjs', mn: './copy_mn.mjs' });

export const DEFAULT_API = 'https://workspace.synk.im';
export const CONSENT_VERSION = '2026-12-v1';
export const PORTONE_SDK = 'https://cdn.portone.io/v2/browser-sdk.js';
export const TOSS_SDK = 'https://js.tosspayments.com/v2/standard';
export const MODES = Object.freeze({ live: 'pg_live', preorder: 'preorder_ready' });
const LOCAL_HOST = /^(?:localhost|127\.0\.0\.1|\[::1\])$/;
const EMAIL = /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$/;
const ORDER_ID = /^SYNK-\d{6}-[A-Z0-9]{6}$/;

/* ---------- 글자 ---------- */
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
/** 화면에 그릴 글: 이스케이프한 뒤 KEEP 말의 띄어쓰기만 &nbsp;로 묶는다(글자는 그대로). */
export const rich = (s) => KEEP.reduce((out, w) => out.split(esc(w)).join(esc(w).replace(/ /g, '&nbsp;')), esc(s));
export const won = (n) => Number(n).toLocaleString('ko-KR') + '원';
/** 통화별 가격 글: KRW 39,000원 · USD $29 · MNT ₮49,000 (통화를 빼면 지금 언어판 통화) */
export function formatPrice(amount, currency = LOCALE.currency) {
  if (currency === 'USD') return '$' + Number(amount).toLocaleString('en-US', { maximumFractionDigits: 2 });
  if (currency === 'MNT') return '₮' + Number(amount).toLocaleString('en-US', { maximumFractionDigits: 0 });
  return won(amount);
}
/** 공급가액 = round(가격 / 1.1), 부가세 = 나머지(서버 원장 BOOK_CATALOG와 같은 셈) */
export const split = (price) => { const supply = Math.round(price / 1.1); return { supply, vat: price - supply }; };
export const payLabel = (price, mode) => (mode === MODES.live ? COPY.payLive : COPY.payPreorder).replace('{금액}', formatPrice(price));
export const planOf = (productId) => COPY.plans.find((p) => p.productId === productId) || COPY.plans[0];
export const methodName = (v) => (COPY.methods.find((m) => m.v === v) || {}).name || '';

/* ---------- API 주소 ---------- */
/** 기본은 workspace.synk.im. 페이지가 심은 window.SYNK_BOOK_API_BASE를 따르고,
 *  ?api= 쿼리는 로컬(localhost · 127.0.0.1)에서 연 페이지에서만 받는다 — 공개 주소에서 받으면 남이 만든 링크로 결제 서버를 바꿔치기할 수 있다. */
export function resolveApiBase({ global, search = '', hostname = '' } = {}) {
  const q = new URLSearchParams(search).get('api');
  if (q && LOCAL_HOST.test(hostname)) {
    try { const u = new URL(q); if (u.protocol === 'http:' || u.protocol === 'https:') return (u.origin + u.pathname).replace(/\/+$/, ''); } catch { /* 아래 */ }
  }
  if (typeof global === 'string' && /^https?:\/\/[^\s]+$/i.test(global)) return global.replace(/\/+$/, '');
  return DEFAULT_API;
}

/** PG 복귀 주소. 로컬(localhost · 127.0.0.1)에서 ?api=로 시험 서버를 지정했으면 그 쿼리를 이어 붙이고, params를 더한다. */
export function returnUrl(pageUrl, { search = '', hostname = '' } = {}, params = {}) {
  let u;
  try { u = new URL(pageUrl); } catch { return pageUrl; }
  const api = new URLSearchParams(search).get('api');
  if (api && LOCAL_HOST.test(hostname)) u.searchParams.set('api', api);
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== '') u.searchParams.set(k, String(v));
  return u.toString();
}

/** 언어 전환 링크(.b-lang a)에 로컬 ?api=를 이어 붙인다 — 로컬에서 KR ↔ EN ↔ MN을 오가도 시험 서버 지정이 남게.
 *  localhost · 127.0.0.1에서, http: · https: 주소인 api 쿼리가 있을 때만 붙인다. 공개 주소(synk.im)에서는 절대 붙이지 않는다.
 *  고친 링크 수를 돌려준다. */
export function preserveLocalApiOnLangLinks(doc, { search = '', hostname = '' } = {}) {
  if (!doc || !LOCAL_HOST.test(hostname)) return 0;
  const api = new URLSearchParams(search).get('api');
  if (!api) return 0;
  try { const u = new URL(api); if (u.protocol !== 'http:' && u.protocol !== 'https:') return 0; } catch { return 0; }
  let n = 0;
  for (const a of doc.querySelectorAll('.b-lang a[href]')) {
    const href = a.getAttribute('href');
    if (!href || /^[a-z][a-z0-9+.-]*:|^\/\//i.test(href)) continue; // 바깥 주소는 건드리지 않는다
    const [rest, hash = ''] = href.split('#');
    const [path, query = ''] = rest.split('?');
    const q = new URLSearchParams(query);
    q.set('api', api);
    a.setAttribute('href', `${path}?${q.toString()}${hash ? `#${hash}` : ''}`);
    n++;
  }
  return n;
}

/* ---------- 언어판 문구 묶음을 못 불러왔을 때 ---------- */
/** 언어판(en · mn) 문구 묶음 적재 실패 안내 — 문구 파일을 못 불렀으니 여기 고정해 둔다. */
export const LOCALE_LOAD_FAIL = Object.freeze({
  en: Object.freeze({ text: 'Could not load checkout module. Please reload the page.', reload: 'Reload' }),
  mn: Object.freeze({ text: 'Төлбөрийн модулийг ачаалж чадсангүй. Хуудсыг дахин ачаална уу.', reload: 'Дахин ачаалах' }),
});

/**
 * en · mn 페이지에서 문구 묶음을 못 불러왔을 때: boot() 대신 이것만 돈다.
 *  - 결제 시트 열기 · 닫기만 잇고, 폼(.ck)을 data-locked="1"로 잠가 모든 입력 · 결제 단추(.ck-pay)를 막는다.
 *  - .ck-alert에 그 언어 고정 안내와 「Reload / Дахин ачаалах」(location.reload)만 연다.
 *  - 가격 · 합계 · 결제 단추 글은 HTML에 그려진 그 언어판 값을 그대로 둔다(한국어 39,000원으로 덮지 않는다). 주문도 보내지 않는다.
 */
export function lockLocaleLoadFailure(lang, doc = globalThis.document, reload = () => globalThis.location.reload()) {
  const msg = LOCALE_LOAD_FAIL[lang] || LOCALE_LOAD_FAIL.en;
  const html = doc.documentElement;
  const sheet = doc.querySelector('#checkout');
  const form = doc.querySelector('.ck');
  const alertBox = doc.querySelector('.ck-alert');
  const reloadBtn = doc.querySelector('[data-qa=retry]');
  html.dataset.localeError = '1';
  if (form) {
    form.dataset.locked = '1';
    for (const el of form.querySelectorAll('input,button,select,textarea')) el.disabled = true;
    form.addEventListener('submit', (e) => e.preventDefault()); // 혹시 제출돼도 주문을 보내지 않는다
  }
  for (const b of doc.querySelectorAll('.ck-pay')) { b.disabled = true; b.setAttribute('aria-disabled', 'true'); }
  if (alertBox) {
    alertBox.hidden = false;
    const t = doc.querySelector('[data-qa=alert-text]');
    if (t) t.textContent = msg.text;
  }
  if (reloadBtn) {
    reloadBtn.textContent = msg.reload;
    reloadBtn.hidden = false;
    reloadBtn.disabled = false;
    reloadBtn.addEventListener('click', (e) => { e.preventDefault(); reload(); });
  }
  // 시트 열기 · 닫기 최소 동작(안내를 볼 수 있게)
  const open = () => { if (!sheet) return; html.dataset.sheet = '1'; sheet.inert = false; sheet.removeAttribute('inert'); reloadBtn?.focus?.({ preventScroll: true }); };
  const close = () => { if (!sheet || html.dataset.sheet !== '1') return; html.dataset.sheet = '0'; sheet.inert = true; sheet.setAttribute('inert', ''); };
  for (const b of doc.querySelectorAll('[data-open-checkout]')) b.addEventListener('click', (e) => { e.preventDefault(); open(); });
  for (const b of doc.querySelectorAll('[data-close-checkout]')) b.addEventListener('click', close);
  doc.addEventListener('keydown', (e) => { if (e.key === 'Escape' && html.dataset.sheet === '1') { e.preventDefault(); close(); } });
  return { lang: msg === LOCALE_LOAD_FAIL[lang] ? lang : 'en', text: msg.text, reload: msg.reload };
}

/**
 * 페이지 시작. <html lang>에 맞는 문구 묶음을 불러 바꾼 뒤 start()(= boot)를 부른다.
 * en · mn에서 묶음을 못 불러오거나 묶음이 깨졌으면 start()를 절대 부르지 않고 onFail(lang, err)만 부른다
 * (한국어 기본값 — ai-manual-v1 · KRW · 39,000원 — 으로 영문 · 몽골어 화면을 덮거나 한국어 주문을 보내지 않게). 'boot' | 'locked'를 돌려준다.
 */
export async function startPage({ lang, importPack, start, onFail }) {
  const pack = LOCALE_PACKS[lang];
  if (pack) {
    try {
      const mod = await importPack(pack);
      if (mod?.LOCALE?.lang !== lang) throw new Error(`문구 묶음 언어(${mod?.LOCALE?.lang})가 페이지(${lang})와 다르다`);
      useLocale(mod);
    } catch (err) {
      onFail(lang, err);
      return 'locked';
    }
  }
  start();
  return 'boot';
}

/* ---------- 입력 검사 ---------- */
export const validEmail = (s) => { const v = String(s ?? '').trim(); return v.length > 0 && v.length <= 100 && EMAIL.test(v) && v.split('@')[0].length <= 64; };
export const cleanProofNo = (s) => String(s ?? '').replace(/\s+/g, '');
/** 결제 전 검사. 틀린 칸만 { email, agree, proof } 키로 돌려준다(빈 객체면 통과). */
export function validate(state) {
  const errors = {};
  if (!validEmail(state.email)) errors.email = UI.errEmail;
  if (LOCALE.showProof && state.proof !== 'none') {
    const no = cleanProofNo(state.proofNo);
    if (no.length > 32 || !/^[0-9-]*$/.test(no)) errors.proof = UI.errProof;
  }
  if (state.agree !== true) errors.agree = UI.errAgree;
  return errors;
}

/** 주문 요청 본문. 금액 · 가격 칸은 절대 넣지 않는다(서버가 원장으로 정한다). */
export function orderBody(state, requestId) {
  const proof = LOCALE.showProof ? state.proof : 'none'; // 증빙(현금영수증 · 지출증빙)은 한국어판만
  return {
    productId: planOf(state.productId).productId,
    paymentMethod: state.method,
    email: String(state.email).trim(),
    receiptType: proof,
    receiptNumber: proof === 'none' ? '' : cleanProofNo(state.proofNo),
    consentAccepted: true,
    consentVersion: CONSENT_VERSION,
    source: 'web',
    requestId,
  };
}

export function newRequestId(cryptoImpl = globalThis.crypto) {
  if (cryptoImpl?.randomUUID) return cryptoImpl.randomUUID();
  const b = cryptoImpl.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40; b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

/* ---------- 서버 응답 읽기 ---------- */
/** GET /api/store/books → { mode, pg, prices: { productId: { price, supplyPrice, vat } } }
 *  지금 언어판의 책(LOCALE.bookId)만 본다. 국내 PG(포트원 · 토스)는 원화만 받으므로, 원화가 아닌 판은 서버가 pg_live여도
 *  preorder_ready(예약 접수)로 둔다(서버 book-store.mjs와 같은 규칙). 통화가 언어판과 다른 가격은 받지 않는다. */
export function parseCatalog(json) {
  const out = { mode: MODES.preorder, pg: null, prices: {} };
  if (!json || typeof json !== 'object') return out;
  if (json.mode === MODES.live || json.mode === MODES.preorder) out.mode = json.mode;
  if (json.pg && typeof json.pg === 'object') out.pg = json.pg;
  const book = (Array.isArray(json.books) ? json.books : []).find((b) => b && b.bookId === BOOK_ID);
  const currency = book && typeof book.currency === 'string' ? book.currency : LOCALE.currency;
  if (currency !== 'KRW' || LOCALE.currency !== 'KRW') out.mode = MODES.preorder;
  if (currency !== LOCALE.currency) return out;
  for (const p of (book && Array.isArray(book.plans) ? book.plans : [])) {
    if (!COPY.plans.some((c) => c.productId === p.productId)) continue;
    if (!Number.isSafeInteger(p.price) || p.price <= 0) continue;
    const s = split(p.price);
    out.prices[p.productId] = { price: p.price, supplyPrice: Number.isSafeInteger(p.supplyPrice) ? p.supplyPrice : s.supply, vat: Number.isSafeInteger(p.vat) ? p.vat : s.vat };
  }
  return out;
}

/** POST /api/store/orders 응답 → { mode, provider, orderId, order, payment, receiptToken }
 *  서버는 { order: { orderId, payment: { mode, provider, … } }, receiptToken }을 돌려준다. 위쪽 mode · pg 칸도 받아 준다. */
export function parseOrderResponse(json) {
  const order = (json && json.order) || {};
  const payment = order.payment || json?.payment || null;
  const mode = json?.mode || payment?.mode || order.mode || null;
  const provider = payment?.provider || json?.pg?.provider || null;
  return { mode, provider, orderId: order.orderId || json?.orderId || null, order, payment, receiptToken: json?.receiptToken || null };
}

export class StoreError extends Error {
  constructor(kind, { status = 0, code = '', message = '', retryable = false } = {}) {
    super(message || kind);
    this.kind = kind; this.status = status; this.code = code; this.retryable = retryable;
  }
}

/** 사람이 읽는 오류 문구. 네트워크면 다시 시도 안내, 서버가 한국어 문구를 주면 그것을 쓴다. */
export function errorText(err) {
  if (!(err instanceof StoreError) || err.kind === 'network') return UI.errNetwork;
  if (err.kind === 'pg-init') return UI.errPgInit;
  if (err.kind === 'pg' && err.code === 'PAY_PROCESS_CANCELED') return UI.errPgCanceled;
  if (err.kind === 'pg') return err.message && err.message !== 'pg' ? `${UI.errPg} (${err.message})` : UI.errPg;
  if (err.kind === 'server' && LOCALE.lang === 'ko' && err.message && /[가-힣]/.test(err.message)) return err.message;
  return UI.errServer;
}

/* ---------- 서버 부르기 ---------- */
export function createClient({ base = DEFAULT_API, fetchImpl = globalThis.fetch, timeoutMs = 15000 } = {}) {
  async function call(path, { method = 'GET', body } = {}) {
    let res;
    try {
      const init = { method, headers: { Accept: 'application/json' }, credentials: 'omit', cache: 'no-store' };
      if (body !== undefined) { init.headers['Content-Type'] = 'application/json'; init.body = JSON.stringify(body); }
      if (typeof AbortSignal !== 'undefined' && AbortSignal.timeout) init.signal = AbortSignal.timeout(timeoutMs);
      res = await fetchImpl(base + path, init);
    } catch {
      throw new StoreError('network', { retryable: true });
    }
    let data = null;
    try { data = await res.json(); } catch { data = null; }
    if (!res.ok) {
      const e = (data && data.error) || {};
      throw new StoreError('server', { status: res.status, code: e.code || '', message: e.message || '', retryable: Boolean(e.retryable) || res.status >= 500 });
    }
    if (!data || typeof data !== 'object') throw new StoreError('server', { status: res.status, retryable: true });
    return data;
  }
  return {
    base,
    catalog: () => call('/api/store/books'),
    createOrder: (body) => call('/api/store/orders', { method: 'POST', body }),
    confirmOrder: (orderId, body) => call(`/api/store/orders/${encodeURIComponent(orderId)}/confirm`, { method: 'POST', body }),
    readOrder: (orderId, token) => call(`/api/store/orders/${encodeURIComponent(orderId)}?token=${encodeURIComponent(token)}`),
  };
}

/** 내려받기 주소. 서버가 주소(https://…, 상점 서버와 같은 출처의 http://…, /로 시작하는 상대 경로)를 주면 그대로 쓰고,
 *  서명 토큰을 주면 상점 서버의 내려받기 길에 붙인다. 다른 출처의 http:// 주소는 받지 않는다. */
export function downloadHref(base, kind, token) {
  if (typeof token !== 'string' || !token) return null;
  if (/^https:\/\//i.test(token)) return token;
  if (/^http:\/\//i.test(token)) {
    try { return new URL(token).origin === new URL(base).origin ? token : null; } catch { return null; }
  }
  if (/^\/(?![/\\])/.test(token)) {
    try { return new URL(token, base).href; } catch { return null; }
  }
  return `${base}/api/store/downloads/${encodeURIComponent(kind)}?token=${encodeURIComponent(token)}`;
}

/* ---------- PG 결제창 ---------- */
const EASY = { tosspay: 'TOSSPAY', kakaopay: 'KAKAOPAY', naverpay: 'NAVERPAY' };
/** 포트원 v2 requestPayment 인자. 금액 · 결제 번호 · 주문 이름은 서버가 준 payment에서만 가져온다. */
export function portoneRequest(payment, { method, email, redirectUrl }) {
  const req = {
    storeId: payment.storeId, channelKey: payment.channelKey, paymentId: payment.paymentId || payment.orderId,
    orderName: payment.orderName, totalAmount: payment.amount, currency: 'CURRENCY_KRW',
    payMethod: method === 'transfer' ? 'TRANSFER' : EASY[method] ? 'EASY_PAY' : 'CARD',
    customer: { email }, redirectUrl,
  };
  if (EASY[method]) req.easyPay = { easyPayProvider: EASY[method] };
  return req;
}
/** 토스페이먼츠 v2 결제창 인자(리다이렉트 방식).
 *  카드 · 간편결제 모두 표준 결제창(flowMode DEFAULT)을 연다 — 자체창 직접 호출(DIRECT)은 토스의 필수 약관 동의 화면을 건너뛴다. */
export function tossRequest(payment, { method, email, successUrl, failUrl }) {
  const req = { amount: { currency: 'KRW', value: payment.amount }, orderId: payment.orderId, orderName: payment.orderName, successUrl, failUrl, customerEmail: email };
  if (method === 'transfer') return { ...req, method: 'TRANSFER', transfer: { useEscrow: false } };
  return { ...req, method: 'CARD', card: { flowMode: 'DEFAULT', useEscrow: false } };
}

/* ---------- 탭 안 임시 보관(sessionStorage) ---------- */
export const pendingKey = (orderId) => `synk-book:pending:${orderId}`;
export const receiptKey = (orderId) => `synk-book:receipt:${orderId}`;
export const FORM_KEY = 'synk-book:form';
export const CONFIRM_KEY = 'synk-book:confirm';
const put = (storage, key, value) => { try { if (!storage) return false; storage.setItem(key, JSON.stringify(value)); return storage.getItem(key) !== null; } catch { return false; } };
const get = (storage, key) => { try { return JSON.parse(storage?.getItem(key) || 'null'); } catch { return null; } };
const drop = (storage, key) => { try { storage?.removeItem(key); } catch { /* 저장소가 막힌 창 */ } };
/** 리다이렉트 결제에서 돌아와 확인할 값(영수증 열쇠 · 이메일 · 결제 수단). 실제로 써졌으면 true. */
export function remember(storage, orderId, value) { return put(storage, pendingKey(orderId), value); }
export function recall(storage, orderId) { return get(storage, pendingKey(orderId)); }
function forget(storage, orderId) { drop(storage, pendingKey(orderId)); }
/** 영수증 열쇠는 주소창 대신 탭 저장소에 둔다(주소창 · Referer로 새지 않게). 써졌으면 true. */
export const rememberReceipt = (storage, orderId, token) => put(storage, receiptKey(orderId), token);
export const recallReceipt = (storage, orderId) => { const t = get(storage, receiptKey(orderId)); return typeof t === 'string' ? t : ''; };
/** 리다이렉트 결제 전에 고른 값(실패해 돌아오면 폼을 되살린다). 금액 · 영수증 열쇠는 넣지 않는다. */
export const rememberForm = (storage, body) => put(storage, FORM_KEY, { productId: body.productId, paymentMethod: body.paymentMethod, email: body.email, receiptType: body.receiptType, receiptNumber: body.receiptNumber || '' });
export const recallForm = (storage) => get(storage, FORM_KEY);
/** PG 결제는 끝났는데 /confirm만 실패한 주문. 새로고침해도 「결제 확인 다시 시도」만 보이게 남긴다. */
export const savePendingConfirm = (storage, p) => put(storage, CONFIRM_KEY, p);
export function loadPendingConfirm(storage) {
  const p = get(storage, CONFIRM_KEY);
  return p && typeof p === 'object' && ORDER_ID.test(p.orderId || '') && p.receiptToken && (p.paymentId || p.paymentKey) ? p : null;
}
export const clearPendingConfirm = (storage) => drop(storage, CONFIRM_KEY);
/** 보관한 확인 대기 → /confirm 본문(포트원은 paymentId, 토스는 paymentKey + amount) */
export function confirmBodyOf(p) {
  return p.paymentKey ? { receiptToken: p.receiptToken, paymentKey: p.paymentKey, amount: p.amount } : { receiptToken: p.receiptToken, paymentId: p.paymentId };
}

/** 결제 확인 응답 → 영수증에 쓸 값 */
export function parsePaid(json, extra = {}) {
  const order = (json && json.order) || {};
  return {
    kind: 'paid', orderId: order.orderId, order, receiptToken: json?.receiptToken || extra.receiptToken || null,
    accessCode: json?.accessCode || order.accessCode || null, email: extra.email || '', method: order.paymentMethod || extra.method || '',
  };
}

/** 결제 확인(서버가 PG에 다시 묻고 금액을 원장과 맞춘다).
 *  실패하면 확인 대기를 탭 저장소에 남기고 confirm-failed로 돌린다 — 화면은 폼을 잠그고 「결제 확인 다시 시도」만 연다(이중 결제 막기). */
async function confirm(deps, orderId, body, extra) {
  try {
    const json = await deps.client.confirmOrder(orderId, body);
    forget(deps.storage, orderId);
    clearPendingConfirm(deps.storage);
    drop(deps.storage, FORM_KEY);
    return parsePaid(json, extra);
  } catch (err) {
    const pending = { orderId, receiptToken: body.receiptToken, paymentId: body.paymentId || '', paymentKey: body.paymentKey || '', amount: body.amount ?? null, email: extra?.email || '', method: extra?.method || '' };
    const saved = savePendingConfirm(deps.storage, pending);
    return { kind: 'confirm-failed', orderId, body, extra, pending, saved, error: err };
  }
}

/** 보관해 둔(또는 방금 실패한) 확인 대기를 다시 확인한다. */
export function retryPendingConfirm(deps, pending) {
  return confirm(deps, pending.orderId, confirmBodyOf(pending), { email: pending.email || '', method: pending.method || '', receiptToken: pending.receiptToken });
}

const pgInitFailed = (orderId) => ({ kind: 'pg-failed', orderId, error: new StoreError('pg-init') });

/**
 * 결제 단추 한 번의 흐름.
 *   deps = { client, storage, loadPortOne(), loadToss(), pageUrl }
 *   state.expect = { amount, mode } — 사용자가 화면에서 보고 누른 값. 서버 응답과 다르면 결제창을 열지 않는다.
 * 돌려주는 kind: reserved(예약 접수) · paid(결제 완료) · redirect(토스 결제창으로 떠남) · changed(가격 · 방식 바뀜) · pg-failed · confirm-failed
 * 주문 생성이 실패하면 StoreError를 던진다(화면이 오류와 다시 시도를 그린다).
 */
export async function runCheckout(state, deps) {
  const body = orderBody(state, state.requestId);
  const made = parseOrderResponse(await deps.client.createOrder(body));
  if (!made.orderId || !ORDER_ID.test(made.orderId)) throw new StoreError('server', { retryable: true });
  const extra = { email: body.email, method: body.paymentMethod, receiptToken: made.receiptToken };
  const amount = Number.isSafeInteger(made.order.amount) ? made.order.amount : made.payment?.amount;
  // 원화가 아닌 판은 국내 PG 결제창을 열지 않는다(서버가 pg_live를 돌려줘도 결제로 넘기지 않는다)
  if (LOCALE.currency !== 'KRW' && made.mode === MODES.live) throw new StoreError('server', { retryable: false });
  if (state.expect && (made.mode !== state.expect.mode || (Number.isSafeInteger(amount) && amount !== state.expect.amount))) {
    return { kind: 'changed', orderId: made.orderId, productId: made.order.productId || body.productId, mode: made.mode, amount, order: made.order };
  }
  if (made.mode === MODES.preorder) return { kind: 'reserved', orderId: made.orderId, order: made.order, receiptToken: made.receiptToken, email: body.email };
  if (made.mode !== MODES.live || !made.payment) throw new StoreError('server', { retryable: false });
  if (made.order.status === 'PAID') return parsePaid({ order: made.order, receiptToken: made.receiptToken }, extra);
  const payment = { ...made.payment, orderId: made.payment.orderId || made.orderId };
  // 리다이렉트로 떠났다 돌아와도 영수증 열쇠를 잃지 않게: 탭 저장소에 남기고, 복귀 주소에도 rt로 싣는다(도착 즉시 주소에서 지운다).
  const stored = remember(deps.storage, made.orderId, { receiptToken: made.receiptToken, email: body.email, method: body.paymentMethod });
  rememberForm(deps.storage, body);

  if (made.provider === 'portone-v2') {
    let PortOne;
    try { PortOne = await deps.loadPortOne(); if (!PortOne?.requestPayment) throw new Error('portone'); } catch { return pgInitFailed(made.orderId); }
    let res;
    try { res = await PortOne.requestPayment(portoneRequest(payment, { method: body.paymentMethod, email: body.email, redirectUrl: returnUrl(deps.pageUrl, {}, { rt: made.receiptToken }) })); } catch (err) {
      return { kind: 'pg-failed', orderId: made.orderId, error: new StoreError('pg', { message: err?.message || '' }) };
    }
    if (!res || res.code !== undefined) return { kind: 'pg-failed', orderId: made.orderId, error: new StoreError('pg', { code: res?.code || '', message: res?.message || '' }) };
    return confirm(deps, made.orderId, { receiptToken: made.receiptToken, paymentId: res.paymentId || payment.paymentId }, extra);
  }
  if (made.provider === 'toss') {
    let widget;
    try {
      const TossPayments = await deps.loadToss();
      widget = TossPayments(payment.clientKey).payment({ customerKey: TossPayments.ANONYMOUS });
    } catch { return pgInitFailed(made.orderId); }
    try {
      await widget.requestPayment(tossRequest(payment, {
        method: body.paymentMethod, email: body.email,
        successUrl: returnUrl(deps.pageUrl, {}, { pg: 'toss', rt: made.receiptToken }),
        failUrl: returnUrl(deps.pageUrl, {}, { pg: 'toss-fail' }),
      }));
    } catch (err) {
      return { kind: 'pg-failed', orderId: made.orderId, error: new StoreError('pg', { code: err?.code || '', message: err?.message || '' }) };
    }
    return { kind: 'redirect', orderId: made.orderId, stored };
  }
  throw new StoreError('server', { retryable: false });
}

/** 주소 쿼리가 결제 복귀 · 영수증 조회인지(시트를 열고 resumeFromUrl을 부를지) */
export function isResumeQuery(search) {
  const q = new URLSearchParams(search || '');
  return q.has('orderId') || q.has('paymentId') || q.has('pg') || q.has('code');
}
/** 주소창에 남기면 안 되는 쿼리(영수증 열쇠 · PG 결제 키)를 걷은 search. 나머지는 그대로. */
export function stripSensitive(search, keys = ['rt', 'token', 'paymentKey']) {
  const q = new URLSearchParams(search || '');
  for (const k of keys) q.delete(k);
  const s = q.toString();
  return s ? `?${s}` : '';
}

/**
 * 주소 쿼리로 돌아온 경우.
 *   토스 성공 ?pg=toss&rt&orderId&paymentKey&amount · 토스 실패 ?pg=toss-fail&code&message[&orderId](취소면 orderId 없음)
 *   포트원 리다이렉트 ?rt&paymentId[&code&message] · 영수증 조회 ?orderId&token(또는 탭 저장소의 열쇠)
 * 해당이 없으면 null.
 */
export async function resumeFromUrl(search, deps) {
  const q = new URLSearchParams(search || '');
  const orderId = q.get('orderId') || q.get('paymentId') || '';
  const failed = q.get('pg') === 'toss-fail' || (q.has('code') && !q.has('paymentKey'));
  const pgError = () => new StoreError('pg', { code: q.get('code') || '', message: q.get('message') || '' });
  if (failed && !ORDER_ID.test(orderId)) return { kind: 'pg-failed', orderId: '', error: pgError(), form: recallForm(deps.storage) };
  if (!orderId) return null;
  if (!ORDER_ID.test(orderId)) return { kind: 'receipt-failed', orderId: '' };
  const saved = recall(deps.storage, orderId) || {};
  const token = q.get('token') || q.get('rt') || saved.receiptToken || recallReceipt(deps.storage, orderId) || '';
  const extra = { email: saved.email || '', method: saved.method || '', receiptToken: token };
  if (failed) return { kind: 'pg-failed', orderId, error: pgError(), form: recallForm(deps.storage) };
  if (q.has('paymentKey')) {
    const amount = Number(q.get('amount'));
    if (!token || !Number.isSafeInteger(amount)) return { kind: 'receipt-failed', orderId };
    return confirm(deps, orderId, { receiptToken: token, paymentKey: q.get('paymentKey'), amount }, extra);
  }
  if (q.has('paymentId')) {
    if (!token) return { kind: 'receipt-failed', orderId };
    return confirm(deps, orderId, { receiptToken: token, paymentId: orderId }, extra);
  }
  if (!token) return null;
  try {
    const json = await deps.client.readOrder(orderId, token);
    const order = json.order || {};
    if (order.status === 'PAID') {
      const p = loadPendingConfirm(deps.storage);
      if (p && p.orderId === orderId) clearPendingConfirm(deps.storage);
      return parsePaid({ order, receiptToken: token }, extra);
    }
    if (order.status === 'RESERVED') return { kind: 'reserved', orderId, order, receiptToken: token, email: extra.email };
    if (order.status === 'PENDING_PAYMENT') return { kind: 'pending', orderId, order };
    return { kind: 'receipt-failed', orderId };
  } catch (err) {
    // 네트워크 · 서버 일시 오류면 주소를 지우지 않고 「다시 불러오기」를 보인다
    const retryable = !(err instanceof StoreError) || err.kind === 'network' || err.retryable;
    return { kind: 'receipt-failed', orderId, error: err, retryable };
  }
}

/* ---------- 결과 화면 ---------- */
const row = (dt, dd, cls = '', qa = '') => `<div${cls ? ` class="${cls}"` : ''}><dt>${esc(dt)}</dt><dd${qa ? ` data-qa="${qa}"` : ''}>${dd}</dd></div>`;

export function reservedHTML({ orderId, order = {}, email = '' }) {
  const plan = planOf(order.productId);
  const amount = Number.isSafeInteger(order.amount) ? order.amount : plan.price;
  return `
  <p class="rc-kick"><i aria-hidden="true"></i>${esc(COPY.eyebrow)}</p>
  <h3 class="rc-title" data-qa="reserved-title">${esc(COPY.reservedTitle)}</h3>
  <p class="rc-body">${rich(COPY.reservedBody)}</p>
  <div class="rc-order">
    <span class="rc-order-lab">${esc(UI.orderNo)}</span>
    <code class="mono" data-qa="order-id">${esc(orderId)}</code>
    <button type="button" class="rc-copy" data-copy="${esc(orderId)}" data-label="${esc(UI.copy)}" data-qa="copy-order">${esc(UI.copy)}</button>
  </div>
  <dl class="rc-rows">
    ${row(UI.plan, esc(order.planName || plan.name))}
    ${row(UI.price, esc(formatPrice(amount)), 'rc-total', 'reserved-price')}
    ${email ? row(UI.mail, esc(email), '', 'reserved-email') : ''}
  </dl>
  <button type="button" class="rc-back" data-qa="back">${esc(UI.back)}</button>`;
}

export function paidHTML({ orderId, order = {}, accessCode, email = '', method = '' }, { base = DEFAULT_API } = {}) {
  const plan = planOf(order.productId);
  const amount = Number.isSafeInteger(order.amount) ? order.amount : plan.price;
  const s = split(amount);
  const supply = Number.isSafeInteger(order.supplyPrice) ? order.supplyPrice : s.supply;
  const vat = Number.isSafeInteger(order.vat) ? order.vat : s.vat;
  const dl = order.downloads || {};
  const pdf = downloadHref(base, 'pdf', dl.pdfUrl || dl.pdf);
  const kit = downloadHref(base, 'kit', dl.kitUrl || dl.kit);
  const webbook = typeof order.webbookUrl === 'string' && /^https:\/\/synk\.im\//.test(order.webbookUrl) ? order.webbookUrl : UI.webbookUrl;
  return `
  <p class="rc-kick"><i aria-hidden="true"></i>${esc(UI.bookTitle)}</p>
  <h3 class="rc-title" data-qa="paid-title">${esc(COPY.paidTitle)}</h3>
  <p class="rc-body">${rich(COPY.paidBody)}</p>
  ${accessCode ? `<div class="rc-order">
    <span class="rc-order-lab">${esc(UI.codeLabel)}</span>
    <code class="mono" data-qa="access-code">${esc(accessCode)}</code>
    <button type="button" class="rc-copy" data-copy="${esc(accessCode)}" data-label="${esc(UI.copyCode)}" data-qa="copy-code">${esc(UI.copyCode)}</button>
  </div>` : ''}
  <dl class="rc-rows">
    ${row(UI.orderNo, `<span class="mono">${esc(orderId)}</span>`, '', 'order-id')}
    ${row(UI.plan, esc(order.planName || plan.name))}
    ${method ? row(UI.method, esc(methodName(order.paymentMethod || method))) : ''}
    ${LOCALE.showTaxSplit ? row(UI.supply, `<span class="num">${esc(formatPrice(supply))}</span>`) : ''}
    ${LOCALE.showTaxSplit ? row(UI.vat, `<span class="num">${esc(formatPrice(vat))}</span>`) : ''}
    ${row(UI.paidAmount, esc(formatPrice(amount)), 'rc-total', 'paid-amount')}
    ${email ? row(UI.mail, esc(email)) : ''}
  </dl>
  <div class="rc-get">
    ${pdf ? `<a class="rc-dl" data-qa="dl-pdf" href="${esc(pdf)}" rel="noopener noreferrer"><span>${esc(UI.dlPdf)}</span><span class="rc-arrow" aria-hidden="true">↓</span></a>` : ''}
    ${kit ? `<a class="rc-dl" data-qa="dl-kit" href="${esc(kit)}" rel="noopener noreferrer"><span>${esc(UI.dlKit)}</span><span class="rc-arrow" aria-hidden="true">↓</span></a>` : ''}
    <a class="rc-dl" data-qa="open-webbook" href="${esc(webbook)}" rel="noopener noreferrer"><span>${esc(UI.openWebbook)}</span><span class="rc-arrow" aria-hidden="true">→</span></a>
  </div>
  <p class="rc-fine">${esc(COPY.refund)}</p>
  <button type="button" class="rc-back" data-qa="back">${esc(UI.back)}</button>`;
}

/* ====================================================================
   브라우저
   ==================================================================== */
function loadScript(src, globalName) {
  if (window[globalName]) return Promise.resolve(window[globalName]);
  return new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = src; s.async = true;
    s.onload = () => (window[globalName] ? resolve(window[globalName]) : reject(new StoreError('pg', { message: '' })));
    s.onerror = () => reject(new StoreError('network', { retryable: true }));
    document.head.append(s);
  });
}

function boot() {
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
  const html = document.documentElement;
  const sheet = $('#checkout');
  const body = $('[data-qa=sheet-body]', sheet);
  const form = $('#ck');
  const result = $('[data-qa=result]');
  const alertBox = $('[data-qa=alert]');
  const retryBtn = $('[data-qa=retry]');
  const payBtn = $('[data-qa=pay]');
  const emailIn = $('[data-qa=email]');
  const proofIn = $('[data-qa=proof-no]');
  const agreeIn = $('[data-qa=agree]');
  const loc = { search: location.search, hostname: location.hostname };
  const entrySearch = location.search;
  // 복귀 주소 · 정리한 주소 모두 로컬 ?api=를 이어 간다
  const pageUrl = returnUrl(location.origin + location.pathname, loc);

  const base = resolveApiBase({ global: window.SYNK_BOOK_API_BASE, search: location.search, hostname: location.hostname });
  const client = createClient({ base });
  let storage = null;
  try { storage = window.sessionStorage; } catch { storage = null; }
  const pendingConfirm = loadPendingConfirm(storage);
  const resume = isResumeQuery(entrySearch);
  // 크몽에서만 파는 1년판에는 홈페이지 상품이 없어 주문서를 싣지 않는다. 이미 주문한 분의 영수증과 결제 확인만 연다.
  const receiptOnly = document.body.dataset.pack === 'year' && document.body.dataset.route === 'kmong';
  if (receiptOnly && !resume && !pendingConfirm) {
    html.dataset.ready = '1';
    return;
  }
  const deps = { client, storage, pageUrl, loadPortOne: () => loadScript(PORTONE_SDK, 'PortOne'), loadToss: () => loadScript(TOSS_SDK, 'TossPayments') };

  const prices = Object.fromEntries(COPY.plans.map((p) => { const s = split(p.price); return [p.productId, { price: p.price, supplyPrice: s.supply, vat: s.vat }]; }));
  const state = { productId: COPY.plans[0].productId, method: COPY.methods[0].v, proof: LOCALE.showProof ? COPY.proofs[0].v : 'none', email: '', proofNo: '', agree: false, requestId: null, reqKey: '' };
  let mode = MODES.preorder;
  let busy = false;
  let catalogReady = false; // 서버 가격 · 방식을 받기 전(또는 닿지 않음을 알기 전)에는 결제 단추를 막는다
  let locked = null; // 결제는 됐는데 확인만 실패한 주문(확인 대기). 있으면 폼을 잠근다
  let redirecting = false;
  let retry = null;
  let lastFocus = null;
  html.dataset.mode = mode;

  /* --- 화면 갱신 --- */
  function syncPay() {
    if (receiptOnly) return;
    payBtn.disabled = busy || !catalogReady || Boolean(locked);
    payBtn.setAttribute('aria-busy', String(busy || !catalogReady));
  }
  function paint() {
    if (receiptOnly) return;
    const p = prices[state.productId];
    const supplyEl = $('[data-qa=supply]'), vatEl = $('[data-qa=vat]'); // 공급가액 · 부가세 줄은 한국어판만 있다
    if (supplyEl) supplyEl.textContent = formatPrice(p.supplyPrice);
    if (vatEl) vatEl.textContent = formatPrice(p.vat);
    $('[data-qa=price]').textContent = formatPrice(p.price);
    if (!busy) $('[data-qa=pay-label]').textContent = catalogReady ? payLabel(p.price, mode) : UI.priceChecking;
    $$('[data-qa=opt]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.v === state.productId)));
    $$('[data-qa=method]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.v === state.method)));
    $$('[data-qa=proof]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.v === state.proof)));
    proofIn.hidden = state.proof === 'none';
    for (const [id, v] of Object.entries(prices)) $$(`[data-price="${id}"]`).forEach((el) => { el.textContent = formatPrice(v.price); });
    syncPay();
  }
  function showErrors(errors) {
    const set = (qa, input, msg) => {
      const el = $(`[data-qa=${qa}]`);
      el.hidden = !msg;
      if (msg) el.textContent = msg;
      if (input) input.setAttribute('aria-invalid', String(Boolean(msg)));
    };
    set('err-email', emailIn, errors.email);
    set('err-proof', proofIn, errors.proof);
    set('err-agree', null, errors.agree);
  }
  function showAlert(text, onRetry, label = UI.retry) {
    retry = onRetry || null;
    alertBox.hidden = !text;
    $('[data-qa=alert-text]').textContent = text || '';
    retryBtn.hidden = !onRetry;
    retryBtn.textContent = label;
  }
  function setBusy(on, label) {
    busy = on;
    form.dataset.paying = on ? '1' : '0';
    sheet.dataset.swipe = on ? '1' : '0';
    if (receiptOnly) { alertBox.dataset.busy = on ? '1' : '0'; showAlert(on ? label : ''); return; }
    if (on) { $('[data-qa=pay-label]').textContent = label; syncPay(); } else paint();
  }
  /** 확인 대기 잠금: 결제 단추 · 입력을 모두 막고 「결제 확인 다시 시도」만 남긴다(다시 결제창을 여는 길이 없다). */
  function lockForm(pending) {
    locked = pending || null;
    const on = Boolean(locked);
    form.dataset.locked = on ? '1' : '0';
    if (receiptOnly) return;
    $$('[data-qa=opt],[data-qa=method],[data-qa=proof]', form).forEach((b) => { b.disabled = on; });
    emailIn.disabled = on; proofIn.disabled = on; agreeIn.disabled = on;
    syncPay();
  }

  /* --- 주소창 --- */
  /** 영수증 열쇠는 탭 저장소에 두고 주소창엔 주문번호만 남긴다. 저장소가 막힌 창에서만 열쇠를 주소에 남긴다(no-referrer라 밖으로 새지 않음). */
  function keepUrl(orderId, token) {
    let params = {};
    if (orderId) params = rememberReceipt(storage, orderId, token) || !token ? { orderId } : { orderId, token };
    try { history.replaceState(null, '', returnUrl(pageUrl, {}, params).replace(location.origin, '')); } catch { /* 파일로 연 쪽 */ }
  }
  function scrubUrl(keys) {
    const next = stripSensitive(location.search, keys);
    if (next === location.search) return;
    try { history.replaceState(null, '', location.pathname + next); } catch { /* 파일로 연 쪽 */ }
  }

  /* --- 시트 열고 닫기 --- */
  const focusables = () => $$('button,[href],input,select,textarea,[tabindex]:not([tabindex="-1"])', sheet).filter((el) => !el.disabled && !el.closest('[hidden]') && el.offsetParent !== null);
  let openedAt = 0;
  /** 구매 단추를 두 번 누르면 두 번째 누름이 바탕이나 닫기, 결제 단추에 떨어진다. 연 뒤 0.6초는 넘긴다. */
  const justOpened = () => Date.now() - openedAt < 600;
  function open() {
    if (html.dataset.sheet === '1') return;
    openedAt = Date.now();
    lastFocus = document.activeElement;
    html.dataset.sheet = '1';
    sheet.inert = false;
    sheet.removeAttribute('inert');
    requestAnimationFrame(() => (!result.hidden ? result : locked && !retryBtn.hidden ? retryBtn : $('[data-qa=opt][aria-pressed=true]') || $('[data-qa=sheet-x]')).focus({ preventScroll: true }));
  }
  function close() {
    // 결제 · 확인 중에는 닫지 않는다(영수증이나 확인 경고가 닫힌 시트 안에 묻히지 않게)
    if (html.dataset.sheet !== '1' || busy) return;
    html.dataset.sheet = '0';
    sheet.inert = true;
    sheet.setAttribute('inert', '');
    if (lastFocus && lastFocus.focus) lastFocus.focus({ preventScroll: true });
  }
  $$('[data-open-checkout]').forEach((b) => b.addEventListener('click', (e) => { e.preventDefault(); open(); }));
  $$('[data-close-checkout]').forEach((b) => b.addEventListener('click', () => { if (!justOpened()) close(); }));
  document.addEventListener('keydown', (e) => {
    if (html.dataset.sheet !== '1') return;
    if (e.key === 'Escape') { e.preventDefault(); close(); return; }
    if (e.key === 'Tab') {
      const f = focusables();
      if (!f.length) return;
      const first = f[0], last = f[f.length - 1];
      if (e.shiftKey && (document.activeElement === first || !sheet.contains(document.activeElement))) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && (document.activeElement === last || !sheet.contains(document.activeElement))) { e.preventDefault(); first.focus(); }
    }
  });

  /* --- 입력 --- */
  form.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-qa]');
    if (!b) return;
    if (b.dataset.qa === 'retry') { if (busy) return; const r = retry; showAlert(''); r?.(); return; }
    if (busy || locked) return;
    if (b.dataset.qa === 'opt') state.productId = b.dataset.v;
    else if (b.dataset.qa === 'method') state.method = b.dataset.v;
    else if (b.dataset.qa === 'proof') { state.proof = b.dataset.v; if (state.proof === 'none') { state.proofNo = ''; proofIn.value = ''; showErrors({ ...currentErrors(), proof: undefined }); } }
    else return;
    paint();
  });
  const currentErrors = () => ({
    email: $('[data-qa=err-email]').hidden ? undefined : UI.errEmail,
    proof: $('[data-qa=err-proof]').hidden ? undefined : UI.errProof,
    agree: $('[data-qa=err-agree]').hidden ? undefined : UI.errAgree,
  });
  if (!receiptOnly) emailIn.addEventListener('input', () => { state.email = emailIn.value; if (!$('[data-qa=err-email]').hidden && validEmail(state.email)) showErrors({ ...currentErrors(), email: undefined }); });
  if (!receiptOnly) emailIn.addEventListener('blur', () => { if (state.email.trim() && !validEmail(state.email)) showErrors({ ...currentErrors(), email: UI.errEmail }); });
  if (!receiptOnly) proofIn.addEventListener('input', () => { state.proofNo = proofIn.value; });
  if (!receiptOnly) agreeIn.addEventListener('change', () => { state.agree = agreeIn.checked; if (state.agree) showErrors({ ...currentErrors(), agree: undefined }); });

  /** 리다이렉트 결제 전에 남긴 선택값으로 폼을 되살린다(동의는 다시 받는다). */
  function restoreForm(saved) {
    if (!saved || typeof saved !== 'object') return;
    if (COPY.plans.some((p) => p.productId === saved.productId)) state.productId = saved.productId;
    if (COPY.methods.some((m) => m.v === saved.paymentMethod)) state.method = saved.paymentMethod;
    if (LOCALE.showProof && COPY.proofs.some((m) => m.v === saved.receiptType)) state.proof = saved.receiptType;
    if (typeof saved.email === 'string') { state.email = saved.email; emailIn.value = saved.email; }
    state.proofNo = state.proof === 'none' ? '' : String(saved.receiptNumber || ''); proofIn.value = state.proofNo;
    paint();
  }

  /* --- 결과 그리기 --- */
  function showResult(htmlText) {
    form.hidden = true;
    result.innerHTML = htmlText;
    result.hidden = false;
    body.scrollTop = 0;
    result.focus({ preventScroll: true });
  }
  function backToForm() {
    if (receiptOnly) { keepUrl('', ''); close(); return; }
    result.hidden = true; result.innerHTML = ''; form.hidden = false;
    state.requestId = null; state.reqKey = '';
    delete html.dataset.step;
    keepUrl('', '');
    showAlert('');
    paint();
  }
  function render(out, { resumed = false } = {}) {
    if (!out) return;
    if (out.kind === 'reserved') { showResult(reservedHTML(out)); keepUrl(out.orderId, out.receiptToken); html.dataset.step = 'reserved'; return; }
    if (out.kind === 'paid') { lockForm(null); showResult(paidHTML(out, { base })); keepUrl(out.orderId, out.receiptToken); html.dataset.step = 'paid'; return; }
    if (out.kind === 'redirect') { redirecting = true; setBusy(true, UI.busyLive); return; }
    if (out.kind === 'changed') {
      // 서버가 정한 가격 · 방식으로 화면을 고치고 결제창은 열지 않는다. 다시 누르면 같은 요청 번호로 같은 주문이 돌아온다.
      if (out.mode === MODES.live || out.mode === MODES.preorder) { mode = out.mode; html.dataset.mode = mode; }
      if (Number.isSafeInteger(out.amount) && prices[out.productId]) {
        const s = split(out.amount);
        prices[out.productId] = { price: out.amount, supplyPrice: Number.isSafeInteger(out.order?.supplyPrice) ? out.order.supplyPrice : s.supply, vat: Number.isSafeInteger(out.order?.vat) ? out.order.vat : s.vat };
      }
      paint();
      showAlert(UI.errChanged);
      return;
    }
    if (out.kind === 'pg-failed') {
      keepUrl('', '');
      if (receiptOnly) { showAlert(errorText(out.error)); return; }
      if (resumed) {
        // 리다이렉트에서 돌아온 실패: 폼이 비어 있으니 저장해 둔 선택값을 되살리고, 다시 시도는 이메일 칸으로 돌려보낸다
        restoreForm(out.form);
        showAlert(errorText(out.error), () => emailIn.focus());
      } else {
        showAlert(errorText(out.error), () => form.requestSubmit());
      }
      return;
    }
    if (out.kind === 'confirm-failed') {
      const pending = out.pending || out;
      lockForm(pending);
      const again = async () => {
        setBusy(true, UI.busyLive);
        const next = await retryPendingConfirm(deps, pending);
        setBusy(false);
        render(next);
      };
      showAlert(`${UI.errConfirm} ${UI.orderNo} ${out.orderId}`, again, UI.retryConfirm);
      return;
    }
    if (out.kind === 'pending') { keepUrl('', ''); showAlert(UI.errPg); return; }
    if (out.kind === 'receipt-failed') {
      if (out.retryable) {
        // 주소의 ?orderId&token을 그대로 두고 다시 불러오기를 보인다(새로 고쳐도 된다)
        const reload = async () => { setBusy(true, UI.busyLive); const next = await resumeFromUrl(entrySearch, deps); setBusy(false); finishResume(next); };
        showAlert(UI.errReceiptNet, reload, UI.reload);
        return;
      }
      keepUrl('', ''); showAlert(UI.errReceipt);
    }
  }
  function finishResume(out) {
    // 다시 불러오기가 필요하면 주소의 열쇠를 남기고, 그 밖에는 바로 정리한다(결과 쪽 keepUrl이 주문번호만 남긴다)
    if (!(out && out.kind === 'receipt-failed' && out.retryable)) scrubUrl(['token']);
    render(out, { resumed: true });
  }
  result.addEventListener('click', async (e) => {
    const copyBtn = e.target.closest('[data-copy]');
    if (copyBtn) {
      const text = copyBtn.dataset.copy;
      try { await navigator.clipboard.writeText(text); } catch {
        const t = document.createElement('textarea'); t.value = text; t.setAttribute('readonly', ''); t.style.position = 'fixed'; t.style.opacity = '0';
        document.body.append(t); t.select(); try { document.execCommand('copy'); } catch { /* 복사를 막은 창 */ } t.remove();
      }
      copyBtn.textContent = UI.copied; copyBtn.dataset.done = '1';
      clearTimeout(copyBtn._t);
      copyBtn._t = setTimeout(() => { copyBtn.textContent = copyBtn.dataset.label; copyBtn.dataset.done = '0'; }, 1600);
      return;
    }
    if (e.target.closest('[data-qa=back]')) backToForm();
  });

  /* --- 결제 --- */
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (busy || !catalogReady || locked) return;
    if (justOpened()) return;
    state.email = emailIn.value; state.proofNo = proofIn.value; state.agree = agreeIn.checked;
    const errors = validate(state);
    showErrors(errors);
    if (Object.keys(errors).length) {
      showAlert('');
      (errors.email ? emailIn : errors.proof ? proofIn : agreeIn).focus();
      return;
    }
    // 같은 내용으로 다시 누르면 같은 요청 번호를 보낸다(서버가 같은 주문을 돌려준다 — 두 번 주문되지 않는다)
    const key = [state.productId, state.method, state.email.trim().toLowerCase(), state.proof, cleanProofNo(state.proofNo)].join('|');
    if (state.reqKey !== key || !state.requestId) { state.requestId = newRequestId(); state.reqKey = key; }
    state.expect = { amount: prices[state.productId].price, mode };
    showAlert('');
    setBusy(true, mode === MODES.live ? UI.busyLive : UI.busyPreorder);
    let out;
    try { out = await runCheckout(state, deps); } catch (err) {
      setBusy(false);
      if (err instanceof StoreError && err.code === 'INVALID_EMAIL') { showErrors({ ...currentErrors(), email: UI.errEmail }); emailIn.focus(); return; }
      showAlert(errorText(err), err instanceof StoreError && err.kind === 'server' && !err.retryable ? null : () => form.requestSubmit());
      return;
    }
    if (out.kind !== 'redirect') setBusy(false);
    render(out);
  });
  // 결제창에서 뒤로 가기로 돌아와 페이지가 그대로 되살아나면(bfcache) 결제 중 잠금을 푼다
  window.addEventListener('pageshow', (e) => { if (e.persisted && redirecting) { redirecting = false; setBusy(false); } });

  /* --- 시작 --- */
  paint();
  if (!receiptOnly) client.catalog().then((json) => {
    const c = parseCatalog(json);
    mode = c.mode;
    html.dataset.mode = mode;
    Object.assign(prices, c.prices);
  }).catch(() => { /* 서버에 닿지 않아도 정가로 그대로 돈다 */ }).finally(() => {
    catalogReady = true;
    html.dataset.catalog = '1';
    paint();
  });

  const q = new URLSearchParams(entrySearch);
  if (resume) {
    // 복귀 주소의 rt(영수증 열쇠)는 도착 즉시 주소창에서 지운다 — 값은 entrySearch로 들고 간다
    scrubUrl(['rt']);
    open();
    setBusy(true, UI.busyLive);
    resumeFromUrl(entrySearch, deps).then((out) => { setBusy(false); finishResume(out); });
  } else if (pendingConfirm) {
    // 결제는 됐는데 확인만 못 마친 주문이 이 탭에 남아 있다: 폼을 잠그고 확인을 한 번 더 자동으로 시도한다
    open();
    lockForm(pendingConfirm);
    setBusy(true, UI.busyLive);
    retryPendingConfirm(deps, pendingConfirm).then((out) => { setBusy(false); render(out); });
  } else if (!receiptOnly && q.get('open') === 'checkout') {
    open();
  }
  html.dataset.ready = '1';
}

if (typeof window !== 'undefined' && typeof document !== 'undefined') {
  // 로컬 시험(?api=)이면 언어 전환 링크도 같은 시험 서버를 이어 간다(공개 주소에선 아무것도 안 붙인다)
  preserveLocalApiOnLangLinks(document, { search: location.search, hostname: location.hostname });
  // en · mn 페이지: 그 언어 문구 묶음을 먼저 불러 바꾼 뒤 시작한다.
  // 못 불러오면 boot()를 돌리지 않고 결제를 잠근다 — 한국어 기본값(원화 · 한국어 주문)으로 떨어지지 않게.
  await startPage({
    lang: document.documentElement.lang,
    importPack: (p) => import(p),
    start: boot,
    onFail: (lang, err) => { console.warn('[synk-book] 언어판 문구를 불러오지 못해 결제를 잠급니다', err); lockLocaleLoadFailure(lang); },
  });
}
