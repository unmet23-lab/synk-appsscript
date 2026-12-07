// 솔리오 「SYNK 서재」. DOM이 없다. 화면은 solio-books-view.mjs가 그린다.
// · 장면은 셋이다: 서재(보유하면 여는 곳, 아니면 결제 폼) / 홈페이지 주문 연결 / 주문 접수 · 결제 완료 영수증.
// · 금액은 화면이 정하지 않는다. 보이는 값은 서버 가격표(없으면 정가표)이고, 주문에는 상품 번호만 실린다.
// · 계정 번호와 토큰은 본체(solio-books.cjs)가 다시 확인한다. 전용 웹북 비밀번호는 이 창이 열려 있는 동안만 기억한다(이 PC에 적지 않는다).
// 시험: desktop/tests/solio-books.test.mjs
export const BOOK_ID = 'ai-manual-v1';
export const BOOKS_TITLE = '실전 AI & 바이브 코딩 매뉴얼';
export const BOOKS_ENTRY = 'SYNK 서재';
export const BOOKS_WEBBOOK = 'https://synk.im/ai/manual/';
// 산호색 책 그림. index.html 기준 상대 주소다(앱 프로토콜은 /assets/를 desktop/assets/에서 읽는다, src/native-content.cjs)
export const BOOKS_COVER = './assets/book_obsidian.webp';
export const BOOKS_DOWNLOAD_BASE = 'https://workspace.synk.im/api/store/downloads/';
export const BOOKS_COMMON = '공통 포함: 84쪽 전자책 PDF, 바로 쓰는 AI 작업 폴더 11종';
export const BOOKS_LEAD_BUY = '결제하면 이 서재에서 바로 열립니다. 개정 1.3판 정식 출시.';
export const BOOKS_LEAD_OWNED = '전자책 PDF, 바로 쓰는 작업 폴더 11종, 매주 갱신되는 웹북을 이 자리에서 엽니다.';
export const BOOKS_CONSENT = Object.freeze(['PDF를 내려받거나 전용 웹북 비밀번호로 로그인하면 환불이 제한됩니다.', '결제와 발송을 위한 개인정보 수집에 동의합니다.']);
export const BOOKS_PLANS = Object.freeze([
  Object.freeze({ productId: 'ai-manual-12w', name: '12주 주간 업데이트 포함', subtitle: '매주 월요일 AI 도구 추천 웹북 12주간 열람', weeks: 12, price: 39000, supplyPrice: 35455, vat: 3545 }),
  Object.freeze({ productId: 'ai-manual-24w', name: '24주 주간 업데이트 포함', subtitle: '매주 월요일 AI 도구 추천 웹북 24주간 열람 (12주 추가, 19,000원 절약)', weeks: 24, price: 59000, supplyPrice: 53636, vat: 5364 }),
]);
export const BOOKS_METHODS = Object.freeze([
  Object.freeze({ id: 'card', label: '신용·체크카드' }),
  Object.freeze({ id: 'tosspay', label: '토스페이' }),
  Object.freeze({ id: 'kakaopay', label: '카카오페이' }),
  Object.freeze({ id: 'naverpay', label: '네이버페이' }),
  Object.freeze({ id: 'transfer', label: '계좌이체' }),
]);
export const BOOKS_CLAIM_LINK = '홈페이지에서 이미 구매하셨나요? 주문번호로 서재 연결';
export const BOOKS_CLAIM_MORE = '다른 주문번호로 서재 연결';
export const BOOKS_CHECKOUT = 'https://synk.im/ai/book/';
const EMAIL = /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$/;
const ORDER_ID = /^SYNK-\d{6}-[A-Z0-9]{6}$/;
const DOWNLOAD_TOKEN = /^[A-Za-z0-9_-]{8,400}\.[0-9a-f]{32,128}$/;
const RECEIPT_TOKEN = /^[A-Za-z0-9._~-]{8,512}$/;
const NOTICES = Object.freeze({
  LOADING: '서재를 불러오는 중입니다.',
  OFFLINE: '서재를 불러오지 못했습니다. 인터넷 연결을 확인한 뒤 다시 불러오기를 눌러 주세요. 연결되기 전에는 주문과 연결을 보내지 않습니다.',
  NETWORK: '서버에 닿지 못했습니다. 인터넷 연결을 확인하고 다시 눌러 주세요.',
  LOGIN: '로그인을 확인하지 못했습니다. 창을 닫고 다시 로그인한 뒤 열어 주세요.',
  ACCOUNT_CHANGED: '로그인한 계정이 바뀌었습니다. 이 창을 닫고 다시 열어 주세요.',
  EMAIL: '받을 이메일 주소를 확인해 주세요.',
  CONSENT: '아래 두 가지에 동의해야 주문할 수 있습니다.',
  VALUE: '주문 내용을 확인해 주세요.',
  CODE: '주문번호와 전용 웹북 비밀번호를 확인해 주세요.',
  ALREADY_CLAIMED: '이미 다른 계정 서재에 연결된 주문입니다. hello@synk.im으로 알려 주세요.',
  CONFLICT: '같은 주문이 이미 접수되어 있습니다. 창을 닫고 다시 열어 주세요.',
  RATE_LIMITED: '요청이 많습니다. 잠시 뒤 다시 눌러 주세요.',
  BUSY: '앞서 누른 일이 아직 끝나지 않았습니다. 잠시 기다려 주세요.',
  CLOSED: '이 창에서는 서재를 열 수 없습니다.',
  COPIED: '전용 웹북 비밀번호를 복사했습니다.',
  COPY_FAILED: '복사하지 못했습니다. 비밀번호를 직접 골라 복사해 주세요.',
  NO_CODE: '전용 웹북 비밀번호는 결제 완료 메일에 있습니다. 메일에서 확인해 주세요.',
  NO_DOWNLOAD: '내려받기 주소를 아직 받지 못했습니다. 창을 닫고 다시 열어 주세요.',
  OPEN_FAILED: '브라우저를 열지 못했습니다. 잠시 뒤 다시 눌러 주세요.',
  CHECKOUT_OPENED: '브라우저에서 결제창을 열었습니다. 결제를 마치면 이 서재에 바로 열립니다.',
  CLAIMED: '서재에 연결했습니다.',
  PAID_DONE: '결제를 확인했습니다. 서재에서 바로 열 수 있습니다.',
  NOT_PAID_YET: '아직 결제가 확인되지 않았습니다. 브라우저 결제창에서 결제를 마친 뒤 다시 눌러 주세요.',
});
const CODES = Object.freeze({ SIGN_IN_REQUIRED: 'LOGIN', LAUNCHER_ONLY: 'CLOSED' });
export const booksNotice = code => NOTICES[CODES[code] || code] || NOTICES.NETWORK;
export const won = n => `${Number(n || 0).toLocaleString('ko-KR')}원`;
export const booksEmailOk = v => typeof v === 'string' && v.trim().length <= 254 && EMAIL.test(v.trim());
export function booksAccessCode(value) {
  if (typeof value !== 'string' || value.length > 40) return null;
  const c = value.toUpperCase().replace(/[\s-]/g, '');
  return /^[A-Z0-9]{12}$/.test(c) && c.startsWith('SYNK') ? `SYNK-${c.slice(4, 8)}-${c.slice(8)}` : null;
}
export const booksOrderId = v => { const id = typeof v === 'string' ? v.trim().toUpperCase() : ''; return ORDER_ID.test(id) ? id : null; };
/* 내려받기 주소: 서버가 준 서명값만 싣는다 */
export function booksDownloadUrl(kind, token) {
  if ((kind !== 'pdf' && kind !== 'kit') || typeof token !== 'string' || !DOWNLOAD_TOKEN.test(token)) return null;
  return `${BOOKS_DOWNLOAD_BASE}${kind}?token=${encodeURIComponent(token)}`;
}
/* 서버 가격표가 있으면 그 값을, 없으면 정가표를 쓴다. 이름과 설명은 늘 정한 문구다 */
export function booksPlans(snap) {
  const plans = snap?.catalog?.find?.(b => b?.bookId === BOOK_ID)?.plans;
  return BOOKS_PLANS.map(p => {
    const s = Array.isArray(plans) ? plans.find(x => x?.productId === p.productId) : null;
    const ok = s && Number.isSafeInteger(s.price) && Number.isSafeInteger(s.supplyPrice) && Number.isSafeInteger(s.vat) && s.supplyPrice + s.vat === s.price;
    return ok ? { ...p, price: s.price, supplyPrice: s.supplyPrice, vat: s.vat } : { ...p };
  });
}
export const booksOwned = snap => (Array.isArray(snap?.owned) ? snap.owned.filter(o => o?.bookId === BOOK_ID) : []);
/* 여러 이용권이면 활성(updatesActive) → 만료일이 늦은 것 → 최근 결제 순으로 앞에 둔다. 비밀번호와 내려받기는 앞의 것부터 쓴다 */
const when = v => { const t = typeof v === 'string' ? Date.parse(v) : NaN; return Number.isFinite(t) ? t : 0; };
export function booksRanked(snap) {
  return booksOwned(snap).map((o, i) => [o, i]).sort(([a, i], [b, j]) => (b.updatesActive === true) - (a.updatesActive === true)
    || when(b.updatesUntil) - when(a.updatesUntil) || when(b.paidAt || b.grantedAt) - when(a.paidAt || a.grantedAt) || i - j).map(([o]) => o);
}
export const booksPrimary = snap => booksRanked(snap)[0] || null;
/* 결제창 다시 열기: 주문 번호만 주소에 싣고, 영수증 확인값은 서버로 가지 않는 # 뒤에 둔다(본체 checkoutLink와 같은 꼴) */
export function booksCheckoutUrl(orderId, receiptToken) {
  if (typeof orderId !== 'string' || !ORDER_ID.test(orderId)) return null;
  const u = new URL(BOOKS_CHECKOUT); u.searchParams.set('orderId', orderId);
  if (typeof receiptToken === 'string' && RECEIPT_TOKEN.test(receiptToken)) u.hash = 'receipt=' + encodeURIComponent(receiptToken);
  return u.href;
}
const pendingOf = snap => (Array.isArray(snap?.pendingOrders) ? snap.pendingOrders.filter(o => o && (o.status === 'RESERVED' || o.status === 'PENDING_PAYMENT')) : []);
const payableOf = snap => pendingOf(snap).find(o => o.status === 'PENDING_PAYMENT') || null;
const planOf = (plans, id) => plans.find(p => p.productId === id) || plans[0];
const methodOf = id => BOOKS_METHODS.find(m => m.id === id) || BOOKS_METHODS[0];

/* 장면. state는 아래 모델이 가진 값이다 */
export function booksScene(s) {
  const snap = s.snap, plans = booksPlans(snap), plan = planOf(plans, s.productId), live = snap?.mode === 'pg_live';
  const busy = s.phase === 'sending', loading = s.phase === 'loading', offline = snap?.offline === true;
  const base = { meta: BOOKS_ENTRY, title: BOOKS_TITLE, cover: BOOKS_COVER, busy, loading, offline, extra: [] };
  // 서버에 닿지 못한 채 보이는 정가표 화면에서는 주문 · 연결을 막고, 다시 불러오기를 둔다
  const reload = offline && !loading ? [{ id: 'reload', label: '다시 불러오기' }] : [];
  const notice = s.notice ? booksNotice(s.notice) : loading ? NOTICES.LOADING : snap?.offline ? NOTICES.OFFLINE : '';
  const alert = !!s.notice && !['COPIED', 'CHECKOUT_OPENED', 'CLAIMED', 'PAID_DONE'].includes(s.notice);
  if (s.view === 'receipt' && s.receipt) {
    const o = s.receipt, paid = o.status === 'PAID', p = planOf(plans, o.productId), waiting = o.status === 'PENDING_PAYMENT';
    // 브라우저 결제창에서 돌아오면 결제 완료 확인으로 서재를 다시 읽는다. 결제창이 열리지 않았으면 다시 열 수 있다
    const extra = waiting ? [{ id: 'refresh', label: loading ? '결제를 확인하고 있습니다' : '결제 완료 확인' },
      ...(s.opened === false && (s.checkoutUrl || booksCheckoutUrl(o.orderId, o.receiptToken)) ? [{ id: 'reopen-checkout', label: '결제창 다시 열기' }] : [])] : [];
    return {
      ...base, view: 'receipt', lead: paid ? '결제가 끝났습니다. 서재에서 바로 열 수 있습니다.' : live ? '주문을 접수했습니다. 브라우저 결제창에서 결제를 마쳐 주세요.' : '주문을 접수했습니다. 결제가 열리면 적어 주신 이메일로 안내해 드립니다.',
      say: paid ? '결제 완료' : '주문 접수',
      facts: [{ k: '주문번호', v: o.orderId }, { k: '구성', v: p.name }, { k: '금액', v: won(o.amount ?? p.price) }, { k: '결제 수단', v: methodOf(o.paymentMethod).label },
        ...(paid && o.accessCode ? [{ k: '전용 웹북 비밀번호', v: o.accessCode, code: true }] : [])],
      copy: paid && o.accessCode ? { id: 'copy-code', label: '전용 웹북 비밀번호 복사' } : null,
      notice, alert, extra, main: { id: paid ? 'to-shelf' : 'close', label: paid ? '서재로' : '닫기' }, alt: paid ? { id: 'close', label: '닫기' } : null,
    };
  }
  if (s.view === 'claim') {
    const ready = !!booksOrderId(s.claimId) && !!booksAccessCode(s.claimCode);
    return {
      ...base, view: 'claim', lead: '홈페이지 주문 메일에 있는 주문번호와 전용 웹북 비밀번호를 넣으면 이 계정 서재에 연결됩니다.',
      fields: [{ id: 'claimId', label: '주문번호', value: s.claimId, placeholder: 'SYNK-000000-XXXXXX' }, { id: 'claimCode', label: '전용 웹북 비밀번호', value: s.claimCode, placeholder: 'SYNK-XXXX-XXXX' }],
      notice, alert, ready, extra: reload, main: { id: 'claim', label: busy ? '연결하고 있습니다' : '서재에 연결하기', busy, off: offline }, alt: { id: 'to-shelf', label: '돌아가기' },
    };
  }
  const owned = booksRanked(snap);
  if (owned.length) {
    const weeks = [...new Set(owned.map(o => (o.weeks === 24 ? 24 : 12)))].sort((a, b) => a - b);
    const best = owned.find(o => o.downloads) || owned[0], code = owned.map(o => o.accessCode).find(Boolean) || s.code || '';
    return {
      ...base, view: 'owned', lead: BOOKS_LEAD_OWNED, badges: weeks.map(w => `${w}주`), notice, alert,
      acts: [
        { id: 'open-webbook', label: '독자 웹북 열기', main: true },
        { id: 'copy-code', label: '전용 웹북 비밀번호 복사', ready: !!code },
        { id: 'download-pdf', label: '전자책 PDF 내려받기', ready: !!booksDownloadUrl('pdf', best.downloads?.pdf) },
        { id: 'download-kit', label: '작업 폴더 11종 내려받기', ready: !!booksDownloadUrl('kit', best.downloads?.kit) },
      ],
      extra: reload,
      // 12주를 가진 사람이 홈페이지에서 24주를 더 사도 이 서재에 잇는다
      claimLink: { id: 'open-claim', label: BOOKS_CLAIM_MORE }, alt: { id: 'close', label: '닫기' },
    };
  }
  const payable = payableOf(snap), pending = payable || pendingOf(snap)[0] || null;
  const emailBad = s.emailTouched && !!s.email.trim() && !booksEmailOk(s.email);
  return {
    ...base, view: 'buy', lead: BOOKS_LEAD_BUY, common: BOOKS_COMMON,
    plans: plans.map(p => ({ id: p.productId, name: p.name, sub: p.subtitle, price: won(p.price), on: p.productId === plan.productId })),
    methods: BOOKS_METHODS.map(m => ({ id: m.id, label: m.label, on: m.id === s.method })),
    email: { value: s.email, label: '받을 이메일', bad: emailBad },
    sum: [{ k: '공급가액', v: won(plan.supplyPrice) }, { k: '부가세', v: won(plan.vat) }, { k: '합계', v: won(plan.price), total: true }],
    consent: { on: s.consent, lines: [...BOOKS_CONSENT] },
    pending: pending ? (payable ? `결제를 기다리는 주문 ${payable.orderId}이 있습니다. 새로 주문하지 말고 이어서 결제해 주세요.` : `접수된 주문 ${pending.orderId}이 있습니다.`) : '',
    // 이미 결제를 기다리는 주문이 있으면 새 주문 대신 그 주문의 결제창을 다시 연다(중복 주문 · 이중 과금을 막는다)
    extra: [...reload, ...(payable ? [{ id: 'resume-checkout', label: '기존 주문 결제 이어하기' }, { id: 'refresh', label: loading ? '결제를 확인하고 있습니다' : '결제 완료 확인' }] : [])],
    notice, alert, main: { id: 'order', label: busy ? '주문을 보내고 있습니다' : `${won(plan.price)} ${live ? '결제하기' : '주문 예약하기'}`, busy, off: offline },
    claimLink: { id: 'to-claim', label: BOOKS_CLAIM_LINK }, alt: { id: 'close', label: '닫기' },
  };
}

/* api: 본체 다리 { snapshot, createOrder, claimOrder, openLink }. copy: 글을 클립보드에 넣는 함수(Promise<boolean>). changed: 장면이 바뀌면 부른다 */
export function createSolioBooks({ api = null, copy = null, uuid = () => globalThis.crypto.randomUUID(), changed = () => {} } = {}) {
  const fresh = () => ({ phase: 'loading', view: 'shelf', snap: null, productId: BOOKS_PLANS[0].productId, method: 'card', email: '', emailTouched: false, consent: false,
    requestId: null, notice: '', claimId: '', claimCode: '', receipt: null, code: '', checkoutUrl: null, opened: null });
  let s = fresh(), open = false, turn = 0;
  const account = () => (typeof s.snap?.account === 'string' && s.snap.account ? s.snap.account : null);
  const set = patch => { s = { ...s, ...patch }; changed(); };
  async function read() {
    let value = null;
    try { value = typeof api?.snapshot === 'function' ? await api.snapshot() : { ok: false, code: 'LAUNCHER_ONLY' }; } catch { value = { ok: false, code: 'NETWORK', offline: true }; }
    const v = value && typeof value === 'object' ? value : { ok: false, code: 'NETWORK' };
    return { ok: v.ok === true, offline: v.offline === true || v.code === 'NETWORK', account: typeof v.account === 'string' ? v.account : null, mode: v.mode === 'pg_live' ? 'pg_live' : 'preorder_ready',
      catalog: Array.isArray(v.catalog) ? v.catalog : null, owned: Array.isArray(v.owned) ? v.owned : [], pendingOrders: Array.isArray(v.pendingOrders) ? v.pendingOrders : [], code: v.code || '' };
  }
  async function load(my) {
    const snap = await read();
    if (my !== turn || !open) return;
    // 오프라인이면 장면이 OFFLINE 안내를 낸다. 그 밖의 실패는 까닭을 그대로 보인다
    set({ snap, phase: 'ready', notice: !snap.ok && !snap.offline ? String(snap.code || 'NETWORK') : '' });
  }
  /* 서재를 다시 읽는다. 이미 보인 계정과 다른 답이 오면 쓰지 않는다. 결제 대기 주문이 보유로 바뀌었으면 서재로 넘어간다 */
  async function refresh({ quiet = false } = {}) {
    if (!open || s.phase === 'sending' || s.phase === 'loading') return false;
    const my = ++turn, before = account(), had = new Set(booksOwned(s.snap).map(o => o.orderId)), waitingId = s.receipt?.status === 'PENDING_PAYMENT' ? s.receipt.orderId : null;
    set({ phase: 'loading', notice: quiet ? s.notice : '' });
    const snap = await read();
    if (my !== turn || !open) return false;
    if (before && snap.account && snap.account.toLowerCase() !== before.toLowerCase()) { set({ phase: 'ready', notice: 'ACCOUNT_CHANGED' }); return false; }
    if (!snap.ok || snap.offline) {
      // 정가표 화면(오프라인)에서 다시 불러오기면 새 답을 그대로 쓴다. 이미 서재를 읽은 뒤라면 읽은 서재를 지킨다
      if (!s.snap || s.snap.offline) { set({ snap, phase: 'ready', notice: !snap.ok && !snap.offline ? String(snap.code || 'NETWORK') : '' }); return false; }
      set({ phase: 'ready', notice: quiet ? s.notice : String(snap.offline ? 'NETWORK' : snap.code || 'NETWORK') });
      return false;
    }
    const gained = booksOwned(snap).some(o => !had.has(o.orderId)), paidNow = waitingId && booksOwned(snap).some(o => o.orderId === waitingId);
    if (paidNow || (gained && s.view === 'receipt')) { set({ snap, phase: 'ready', view: 'shelf', receipt: null, checkoutUrl: null, opened: null, notice: 'PAID_DONE' }); return true; }
    if (gained) { set({ snap, phase: 'ready', notice: 'PAID_DONE' }); return true; }
    const still = waitingId ? snap.pendingOrders.find(o => o?.orderId === waitingId) : null;
    set({ snap, phase: 'ready', receipt: still && s.receipt ? { ...s.receipt, ...still, receiptToken: still.receiptToken || s.receipt.receiptToken } : s.receipt,
      notice: quiet ? (s.notice === 'NOT_PAID_YET' ? '' : s.notice) : (waitingId || payableOf(snap) ? 'NOT_PAID_YET' : '') });
    return false;
  }
  // 고르기와 글 칸은 서재를 읽는 동안에도 받는다(보내는 동안만 멈춘다). 주문과 연결은 읽은 뒤에만 나간다
  const editable = () => open && s.phase !== 'sending';
  // 정가표만 보이는 오프라인 화면에서는 주문 · 연결을 보내지 않는다(다시 불러오기로 서버 값을 먼저 읽는다)
  const sendable = () => open && s.phase === 'ready' && s.snap?.offline !== true;
  const offlineStop = () => { if (open && s.phase === 'ready' && s.snap?.offline === true) set({ notice: 'OFFLINE' }); return false; };
  async function link(kind, url) {
    let res = null;
    try { res = typeof api?.openLink === 'function' ? await api.openLink(kind, url) : { ok: false, code: 'CLOSED' }; } catch { res = { ok: false }; }
    if (open && res?.ok !== true) set({ notice: res?.code === 'CLOSED' ? 'CLOSED' : 'OPEN_FAILED' });
    return res?.ok === true;
  }
  async function copyCode() {
    const owned = booksRanked(s.snap), code = s.receipt?.accessCode || owned.map(o => o.accessCode).find(Boolean) || s.code;
    if (!code) { set({ notice: 'NO_CODE' }); return false; }
    let ok = false;
    try { ok = typeof copy === 'function' ? (await copy(code)) === true : false; } catch { ok = false; }
    if (open) set({ notice: ok ? 'COPIED' : 'COPY_FAILED' });
    return ok;
  }
  return {
    scene: () => booksScene(s),
    isOpen: () => open,
    account,
    state: () => ({ ...s }),
    /* 브라우저 결제를 기다리는 중인가: 결제 대기 영수증이거나 서재에 결제 대기 주문이 있다 */
    awaitingPayment: () => open && (s.receipt?.status === 'PENDING_PAYMENT' && s.view === 'receipt' || pendingOf(s.snap).length > 0),
    refresh,
    reload() { if (!open || s.phase === 'sending' || s.phase === 'loading') return Promise.resolve(false); return refresh(); },
    open() { turn += 1; s = fresh(); open = true; changed(); return load(turn); },
    close() { if (!open) return; open = false; turn += 1; s = fresh(); changed(); },
    setPlan(id) { if (!editable() || !BOOKS_PLANS.some(p => p.productId === id) || id === s.productId) return; set({ productId: id, requestId: null, notice: '' }); },
    setMethod(id) { if (!editable() || !BOOKS_METHODS.some(m => m.id === id) || id === s.method) return; set({ method: id, requestId: null, notice: '' }); },
    setEmail(v) { const email = String(v ?? '').slice(0, 254); if (!editable() || email === s.email) return; set({ email, requestId: null, notice: s.notice === 'EMAIL' ? '' : s.notice }); },
    touchEmail() { if (!s.emailTouched && open) set({ emailTouched: true }); },
    setConsent(on) { if (!editable()) return; set({ consent: on === true, notice: s.notice === 'CONSENT' && on === true ? '' : s.notice }); },
    setClaim(field, v) { if (!editable() || (field !== 'claimId' && field !== 'claimCode')) return; const value = String(v ?? '').slice(0, 40); if (value === s[field]) return; set({ [field]: value, notice: s.notice === 'CODE' ? '' : s.notice }); },
    go(view) { if (!open || s.phase === 'sending' || !['shelf', 'claim'].includes(view)) return; set({ view, notice: '', receipt: view === 'shelf' ? null : s.receipt }); },
    async order() {
      if (open && s.view === 'shelf' && !booksOwned(s.snap).length && s.snap?.offline === true) return offlineStop();
      if (!sendable() || s.view !== 'shelf' || booksOwned(s.snap).length) return false;
      if (!booksEmailOk(s.email)) { set({ notice: 'EMAIL', emailTouched: true }); return false; }
      if (!s.consent) { set({ notice: 'CONSENT' }); return false; }
      const who = account();
      if (!who) { set({ notice: s.snap?.code && s.snap.code !== 'NETWORK' ? s.snap.code : 'NETWORK' }); return false; }
      const my = turn, requestId = s.requestId || uuid();
      set({ phase: 'sending', requestId, notice: '' });
      let res = null;
      try { res = await api.createOrder({ productId: s.productId, paymentMethod: s.method, email: s.email.trim(), receiptType: 'cash', receiptNumber: '', consentAccepted: true, requestId, account: who }); } catch { res = { ok: false, code: 'NETWORK' }; }
      if (my !== turn || !open) return res?.ok === true;
      if (res?.ok === true && res.order && typeof res.order.orderId === 'string') {
        const token = typeof res.receiptToken === 'string' && RECEIPT_TOKEN.test(res.receiptToken) ? res.receiptToken : null;
        const o = token && res.order.status === 'PENDING_PAYMENT' ? { ...res.order, receiptToken: token } : res.order, pend = (s.snap?.pendingOrders || []).filter(x => x?.orderId !== o.orderId);
        // 바로 결제가 끝난 주문은 서재에 곧장 올린다. 아직이면 접수된 주문으로 둔다
        const snap = o.status === 'PAID'
          ? { ...s.snap, pendingOrders: pend, owned: [{ orderId: o.orderId, bookId: BOOK_ID, productId: o.productId, weeks: o.weeks === 24 ? 24 : 12, webbookUrl: o.webbookUrl || BOOKS_WEBBOOK, downloads: o.downloads || null, accessCode: o.accessCode || null,
            updatesActive: true, updatesUntil: o.updatesUntil || null, paidAt: o.paidAt || new Date().toISOString() }, ...booksOwned(s.snap)] }
          : { ...s.snap, pendingOrders: [o, ...pend] };
        const checkoutUrl = typeof res.checkoutUrl === 'string' && res.checkoutUrl.startsWith(BOOKS_CHECKOUT) ? res.checkoutUrl : (o.status === 'PENDING_PAYMENT' && o.mode === 'pg_live' ? booksCheckoutUrl(o.orderId, token) : null);
        set({ phase: 'ready', view: 'receipt', receipt: o, snap, code: o.accessCode || s.code, requestId: null, checkoutUrl, opened: o.status === 'PENDING_PAYMENT' ? res.opened === true : null, notice: res.opened ? 'CHECKOUT_OPENED' : '' });
        return true;
      }
      // 같은 번호로 다시 보내면 서버가 한 번만 받는다. 값이 엇갈린 번호(CONFLICT)만 새로 만든다
      set({ phase: 'ready', notice: String(res?.code || 'NETWORK'), requestId: res?.code === 'CONFLICT' ? null : requestId });
      return false;
    },
    async claim() {
      if (open && s.view === 'claim' && s.snap?.offline === true) return offlineStop();
      if (!sendable() || s.view !== 'claim') return false;
      const orderId = booksOrderId(s.claimId), accessCode = booksAccessCode(s.claimCode), who = account();
      if (!orderId || !accessCode) { set({ notice: 'CODE' }); return false; }
      if (!who) { set({ notice: 'LOGIN' }); return false; }
      const my = turn;
      set({ phase: 'sending', notice: '' });
      let res = null;
      try { res = await api.claimOrder({ orderId, accessCode, account: who }); } catch { res = { ok: false, code: 'NETWORK' }; }
      if (my !== turn || !open) return res?.ok === true;
      if (res?.ok === true && res.owned && res.owned.bookId === BOOK_ID) {
        const owned = [{ ...res.owned, accessCode: res.owned.accessCode || accessCode }, ...booksOwned(s.snap).filter(o => o.orderId !== res.owned.orderId)];
        set({ phase: 'ready', view: 'shelf', snap: { ...s.snap, owned }, code: accessCode, claimId: '', claimCode: '', notice: 'CLAIMED' });
        return true;
      }
      set({ phase: 'ready', notice: String(res?.code || 'NETWORK') });
      return false;
    },
    async act(id) {
      if (!open) return false;
      const ranked = booksRanked(s.snap), best = ranked.find(o => o.downloads) || ranked[0];
      if (id === 'refresh') return refresh();
      if (id === 'reload') return refresh();
      if (id === 'reopen-checkout' || id === 'resume-checkout') {
        const o = id === 'reopen-checkout' ? s.receipt : payableOf(s.snap);
        if (!o || o.status !== 'PENDING_PAYMENT') return false;
        const url = (id === 'reopen-checkout' && s.checkoutUrl) || booksCheckoutUrl(o.orderId, o.receiptToken);
        if (!url) { set({ notice: 'OPEN_FAILED' }); return false; }
        const ok = await link('checkout', url);
        if (ok && open) set({ notice: 'CHECKOUT_OPENED', ...(id === 'reopen-checkout' ? { opened: true } : {}) });
        return ok;
      }
      if (id === 'open-webbook') return link('webbook', best?.webbookUrl || BOOKS_WEBBOOK);
      if (id === 'copy-code') return copyCode();
      if (id === 'download-pdf' || id === 'download-kit') {
        const kind = id === 'download-pdf' ? 'pdf' : 'kit', url = booksDownloadUrl(kind, best?.downloads?.[kind]);
        if (!url) { set({ notice: 'NO_DOWNLOAD' }); return false; }
        return link(kind, url);
      }
      return false;
    },
  };
}
