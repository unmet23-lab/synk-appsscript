// 솔리오 「SYNK 서재」. DOM이 없다. 화면은 solio-books-view.mjs가 그린다.
// · 장면은 셋이다: 서재(보유하면 여는 곳, 아니면 결제 폼) / 서재 연결(서점 구매 독자 코드 · 홈페이지 주문번호) / 주문 접수 · 결제 완료 영수증.
// · 보유 서재(12-09): 작업 폴더 11종 설치(흰 알약 하나), 이번 주 업데이트(신호등 · 헛돈 경보 · 이번 주 레시피), AI 직원에게 바로 실행, 웹북과 내려받기 타일.
//   AI 직원 사무실이 아직 열려 있지 않으면 요청문을 클립보드에 넣고 그렇다고 말한다.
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
export const BOOKS_LEAD_OWNED = '주간 업데이트와 작업 폴더 11종 설치, AI 직원 바로 실행을 이 자리에서 쓸 수 있습니다.';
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
export const BOOKS_CLAIM_LINK = '이미 책을 구매하셨나요? 독자 코드 또는 주문번호로 서재 연결';
export const BOOKS_CLAIM_MORE = '다른 주문번호나 독자 코드로 서재 연결';
export const BOOKS_CLAIM_TABS = Object.freeze([Object.freeze({ id: 'reader', label: '서점 구매 독자 코드' }), Object.freeze({ id: 'order', label: '홈페이지 주문번호' })]);
export const BOOKS_READER_LEAD = '크몽, 탈잉, 아마존 KDP, 검로드 등 외부 서점에서 책을 구매하셨다면 책 부록 2의 독자 코드만으로 서재와 독자 특전을 바로 연결할 수 있습니다.';
export const BOOKS_ORDER_LEAD = '홈페이지 주문 메일에 있는 주문번호와 전용 웹북 비밀번호를 넣으면 이 계정 서재에 연결됩니다.';
export const BOOKS_READER_CHANNELS = Object.freeze([
  Object.freeze({ id: 'kmong', label: '크몽' }),
  Object.freeze({ id: 'taling', label: '탈잉' }),
  Object.freeze({ id: 'kdp', label: '아마존 KDP' }),
  Object.freeze({ id: 'gumroad', label: '검로드 (Gumroad)' }),
  Object.freeze({ id: 'whop', label: '웝 (Whop)' }),
  Object.freeze({ id: 'mbook', label: '엠북 (Mbook)' }),
  Object.freeze({ id: 'ridi', label: '리디북스' }),
  Object.freeze({ id: 'external', label: '기타 서점' }),
]);
export const BOOKS_LIGHTS = Object.freeze({ change: '바꾸세요', watch: '지켜보세요', keep: '그대로 두세요' });
export const BOOKS_UPDATES_TITLE = '이번 주 업데이트';
export const BOOKS_INSTALL = '내 컴퓨터에 작업 폴더 11종 바로 설치';
export const BOOKS_INSTALLING = '작업 폴더를 설치하고 있습니다';
export const BOOKS_CHECKOUT = 'https://synk.im/ai/book/';
// 12-09 영어판(네온 확정 문구). 한국어판 문구는 위 그대로 두고, 영어판이 활성일 때만 아래를 쓴다
export const EN_BOOK_ID = 'ai-manual-en-v1';
export const BOOKS_TITLE_EN = 'Practical AI & Vibe Coding Manual';
export const BOOKS_COVER_EN = './assets/book_obsidian_en.webp';
export const BOOKS_EDITIONS = Object.freeze([Object.freeze({ id: 'ai-manual-v1', label: '한국어판' }), Object.freeze({ id: 'ai-manual-en-v1', label: 'English Edition' })]);
export const BOOKS_LIGHTS_EN = Object.freeze({ change: 'Switch Now', watch: 'Watch Closely', keep: 'Keep As Is' });
const BOOK_IDS = Object.freeze([BOOK_ID, EN_BOOK_ID]);
// 영어 서점은 영어판, 한국 서점은 한국어판을 먼저 고른다. 엠북 · 기타 서점은 고른 판본을 그대로 둔다
const CHANNEL_BOOK = Object.freeze({ kdp: EN_BOOK_ID, gumroad: EN_BOOK_ID, whop: EN_BOOK_ID, kmong: BOOK_ID, taling: BOOK_ID, ridi: BOOK_ID });
const EN = Object.freeze({
  meta: 'SYNK Library',
  lead: 'Weekly updates, 11-file Workspace Kit install, and instant AI Staff recipes are ready here.',
  edition: 'English Edition',
  install: 'Install 11-File Workspace Kit (EN)',
  installing: 'Installing Workspace Kit',
  openFolder: 'Open Installed Folder',
  updatesTitle: 'This Week’s Update',
  updatesPast: 'Previous Week’s Update',
  togglePast: 'View Previous Week',
  toggleNow: 'View This Week',
  waste: 'Waste Alert',
  recipe: 'This Week’s Recipe',
  recipePast: 'Selected Week’s Recipe',
  run: 'Run with AI Staff',
  copy: 'Copy Prompt',
  confirm: 'Opening the weekly update begins digital book usage and limits the 7-day standard refund.',
  open: 'Open This Week’s Update',
  loading: 'Loading this week’s update.',
  expired: 'Your weekly update access period has ended.',
  refund: 'Updates are unavailable while a refund is in progress for this order.',
  failed: 'Could not load the latest update. Please try reloading in a moment.',
  reload: 'Reload',
  webbook: 'Open Live Webbook',
  pdf: 'Download eBook PDF (EN)',
  code: 'Copy Webbook Password',
  claimMore: 'Link another order or reader code',
  close: 'Close',
});
const EN_READERS = Object.freeze({ gumroad: 'Gumroad Reader', whop: 'Whop Reader', kdp: 'Amazon KDP Reader', kmong: 'Kmong Reader', taling: 'Taling Reader', ridi: 'Ridibooks Reader', mbook: 'Mbook Reader' });
const EN_MONTHS = Object.freeze(['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']);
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
  // 12-09 서재 고도화(네온 확정 문구)
  READER_CLAIMED: '서재에 연결했습니다. 작업 폴더 11종 바로 설치와 독자 특전 30일이 열렸습니다.',
  READER_CLAIMED_PLAIN: '서재에 연결했습니다. 작업 폴더 11종 바로 설치와 주간 업데이트를 바로 쓸 수 있습니다.',
  READER_SWITCHED: '같은 독자 코드는 한 판본에만 연결됩니다. 선택한 판본으로 바꿨습니다. 남은 기간과 독자 특전은 그대로 유지됩니다.',
  READER_SWITCHED_PLAIN: '같은 독자 코드는 한 판본에만 연결됩니다. 선택한 판본으로 바꿨으며 남은 업데이트 기간은 그대로 유지됩니다.',
  READER_CODE: '독자 코드를 확인해 주세요. 책 부록 2에 적힌 코드를 그대로 입력해 주세요.',
  READER_USED: '이미 다른 계정에 연결된 독자 코드입니다. hello@synk.im으로 알려 주세요.',
  INSTALLED: '작업 폴더 11종을 설치했습니다. 바로 열어 확인해 보세요.',
  INSTALL_CONFLICT: '선택한 폴더에 같은 이름의 파일이 이미 있습니다. 기존 파일을 보호하려고 설치를 멈췄습니다. 빈 폴더를 골라 다시 시도해 주세요.',
  INSTALL_CANCELLED: '폴더 선택을 취소했습니다.',
  INSTALL_WRITE: '선택한 폴더에 파일을 만들지 못했습니다. 쓰기 권한이 있는 다른 폴더를 골라 주세요.',
  RECIPE_SENT: 'AI 직원 입력칸에 이번 주 레시피를 채워 두었습니다.',
  RECIPE_SENT_PAST: 'AI 직원 입력칸에 선택한 주 레시피를 채워 두었습니다.',
  RECIPE_FALLBACK: '아직 AI 직원 사무실이 열려 있지 않아 프롬프트를 클립보드에 복사해 두었습니다.',
  RECIPE_COPIED: '이번 주 레시피를 복사했습니다.',
  RECIPE_COPIED_PAST: '선택한 주 레시피를 복사했습니다.',
  UPDATES_LOADING: '이번 주 업데이트를 불러오고 있습니다.',
  UPDATES_CONFIRM: '업데이트 본문을 열면 전자책 이용이 시작되어 7일 일반 환불이 제한됩니다.',
  UPDATES_FAILED: '최신 업데이트를 불러오지 못했습니다. 잠시 뒤 다시 불러오기를 눌러 주세요.',
  REFUND_IN_PROGRESS: '이 주문의 환불을 처리하고 있어 업데이트를 열 수 없습니다.',
  // 확정 문구표에 없는 드문 실패(네온 확인 전 임시 문구)
  BOOK_REQUIRED: '이 계정 서재에서 책을 확인하지 못했습니다. 창을 닫고 다시 열어 주세요.',
  UPDATES_EXPIRED: '주간 업데이트 열람 기간이 끝났습니다.',
  KIT_MISSING: '앱 안의 작업 폴더 파일을 찾지 못했습니다. 앱을 다시 설치한 뒤 시도해 주세요.',
  RECIPE_COPY_FAILED: '복사하지 못했습니다. 프롬프트를 직접 골라 복사해 주세요.',
  FOLDER_OPEN_FAILED: '폴더를 열지 못했습니다. 설치한 위치를 직접 열어 주세요.',
});
const NOTICES_EN = Object.freeze({
  LOADING: 'Loading your library.',
  OFFLINE: 'Could not load your library. Check your internet connection and click Reload.',
  NETWORK: 'Could not reach the server. Check your internet connection and try again.',
  LOGIN: 'Could not verify your sign-in. Close this window, sign in again, and reopen.',
  ACCOUNT_CHANGED: 'Your signed-in account changed. Close this window and reopen it.',
  EMAIL: 'Please check your email address.',
  CONSENT: 'Please agree to both items below before placing an order.',
  VALUE: 'Please check your order details.',
  CODE: 'Please check your order number and live webbook password.',
  ALREADY_CLAIMED: 'This order is already linked to another account. Contact hello@synk.im for help.',
  CONFLICT: 'This order is already registered. Close this window and reopen it.',
  RATE_LIMITED: 'Too many requests. Please try again in a moment.',
  BUSY: 'A previous action is still running. Please wait a moment.',
  CLOSED: 'Your library cannot be opened from this window.',
  COPIED: 'Live webbook password copied.',
  COPY_FAILED: 'Could not copy automatically. Please select and copy the password manually.',
  NO_CODE: 'Your live webbook password is in your purchase confirmation email.',
  NO_DOWNLOAD: 'Download link is not ready yet. Close this window and reopen it.',
  OPEN_FAILED: 'Could not open your browser. Please try again in a moment.',
  CHECKOUT_OPENED: 'Opened the checkout page in your browser. Once payment finishes, your book unlocks here.',
  CLAIMED: 'Linked to your library.',
  PAID_DONE: 'Payment verified. Your edition is ready in your library.',
  NOT_PAID_YET: 'Payment is not confirmed yet. Finish checkout in your browser, then check again.',
  READER_CLAIMED: 'Linked to your library. 11-file Workspace Kit install and your 30-day Solio Reader Pass are unlocked.',
  READER_CLAIMED_PLAIN: 'Linked to your library. 11-file Workspace Kit install and weekly updates are ready.',
  READER_SWITCHED: 'Each reader code links to one edition at a time. Switched to the English Edition while keeping your remaining updates and Solio Reader Pass.',
  READER_SWITCHED_PLAIN: 'Each reader code links to one edition at a time. Switched to the English Edition while keeping your remaining updates.',
  READER_CODE: 'Please check your reader code. Enter the 12-character code from Appendix 2 of the book.',
  READER_USED: 'This reader code is already linked to another account. Contact hello@synk.im for help.',
  INSTALLED: '11-file Workspace Kit installed. Open the folder to get started.',
  INSTALL_CONFLICT: 'A file with the same name already exists in the selected folder. Installation stopped to protect your files. Please choose an empty folder.',
  INSTALL_CANCELLED: 'Folder selection canceled.',
  INSTALL_WRITE: 'Could not write files to the selected folder. Please choose another writable folder.',
  RECIPE_SENT: 'Loaded this week’s recipe into your AI Staff input.',
  RECIPE_SENT_PAST: 'Loaded the selected week’s recipe into your AI Staff input.',
  RECIPE_FALLBACK: 'AI Staff Office is not open yet, so the prompt was copied to your clipboard.',
  RECIPE_COPIED: 'Copied this week’s recipe.',
  RECIPE_COPIED_PAST: 'Copied the selected week’s recipe.',
  UPDATES_LOADING: 'Loading this week’s update.',
  UPDATES_CONFIRM: 'Opening the weekly update begins digital book usage and limits the 7-day standard refund.',
  UPDATES_FAILED: 'Could not load the latest update. Please try reloading in a moment.',
  REFUND_IN_PROGRESS: 'Updates are unavailable while a refund is in progress for this order.',
  BOOK_REQUIRED: 'Could not confirm this edition in your account library. Close and reopen this window.',
  UPDATES_EXPIRED: 'Your weekly update access period has ended.',
  KIT_MISSING: 'Workspace Kit files were not found in the app bundle. Please reinstall the app and try again.',
  RECIPE_COPY_FAILED: 'Could not copy automatically. Please select and copy the prompt manually.',
  FOLDER_OPEN_FAILED: 'Could not open the folder. Please open the installed location directly.',
});
const QUIET = Object.freeze(['COPIED', 'CHECKOUT_OPENED', 'CLAIMED', 'PAID_DONE', 'READER_CLAIMED', 'READER_CLAIMED_PLAIN', 'READER_SWITCHED', 'READER_SWITCHED_PLAIN', 'INSTALLED', 'INSTALL_CANCELLED', 'RECIPE_SENT', 'RECIPE_SENT_PAST', 'RECIPE_FALLBACK', 'RECIPE_COPIED', 'RECIPE_COPIED_PAST']);
const CODES = Object.freeze({ SIGN_IN_REQUIRED: 'LOGIN', LAUNCHER_ONLY: 'CLOSED', CONFLICT_INSTALL: 'INSTALL_CONFLICT' });
export const booksNotice = (code, lang) => {
  const key = CODES[code] || code;
  if (lang === 'en') return NOTICES_EN[key] || NOTICES_EN.NETWORK;
  return NOTICES[key] || NOTICES.NETWORK;
};
export const won = n => `${Number(n || 0).toLocaleString('ko-KR')}원`;
export const booksEmailOk = v => typeof v === 'string' && v.trim().length <= 254 && EMAIL.test(v.trim());
export function booksAccessCode(value) {
  if (typeof value !== 'string' || value.length > 40) return null;
  const c = value.toUpperCase().replace(/[\s-]/g, '');
  return /^[A-Z0-9]{12}$/.test(c) && c.startsWith('SYNK') ? `SYNK-${c.slice(4, 8)}-${c.slice(8)}` : null;
}
/* 서점 구매 독자 코드: 본체 normalizeReaderCode와 같은 꼴(NFKC, 대문자 영숫자 12자) */
export function booksReaderCode(value) {
  if (typeof value !== 'string' || value.length > 40) return null;
  const c = value.normalize('NFKC').toUpperCase().replace(/[\s-]/g, '');
  return /^[A-Z0-9]{12}$/.test(c) ? c : null;
}
/* 주차 제목: 2026-12-07 → 12월 1주차 업데이트(웹북과 같은 셈). lang 'en'이면 Dec Week 1 Update */
export function booksWeekTitle(week, lang) {
  const m = typeof week === 'string' ? week.match(/^(\d{4})-(\d{2})-(\d{2})$/) : null;
  if (!m) return '';
  if (lang === 'en') return EN_MONTHS[Number(m[2]) - 1] ? `${EN_MONTHS[Number(m[2]) - 1]} Week ${Math.ceil(Number(m[3]) / 7)} Update` : '';
  return `${Number(m[2])}월 ${Math.ceil(Number(m[3]) / 7)}주차 업데이트`;
}
/* 독자 특전 배지: 비활성(active === false) 특전은 보이지 않는다. 만료일이 있으면 ~YYYY.MM.DD, 없으면 30일 적용. lang 'en'이면 Reader Pass(만료일은 until Mon D, YYYY) */
export function booksPerkLabel(perk, lang) {
  if (!perk || typeof perk !== 'object' || perk.active === false) return '';
  const en = lang === 'en';
  const t = typeof perk.expiresAt === 'string' ? Date.parse(perk.expiresAt) : NaN;
  if (Number.isFinite(t)) {
    if (t < Date.now()) return '';
    const d = new Date(t), p = n => String(n).padStart(2, '0');
    const day = `${d.getFullYear()}.${p(d.getMonth() + 1)}.${p(d.getDate())}`;
    return en ? `Reader Pass until ${EN_MONTHS[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}` : `독자 특전 ~${day}`;
  }
  if (perk.active !== true) return '';
  const days = Number.isSafeInteger(perk.days) && perk.days > 0 ? perk.days : 30;
  return en ? `Reader Pass ${days} Days` : `독자 특전 ${days}일 적용`;
}
const channelName = id => (BOOKS_READER_CHANNELS.find(c => c.id === id)?.label || '기타 서점').replace(/\s*\(.*\)$/, '');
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
/* 보유 줄. bookId를 주지 않으면 지원 판본(한국어판 · 영어판) 모두, 주면 그 판본만 */
export const booksOwned = (snap, bookId) => (Array.isArray(snap?.owned) ? snap.owned.filter(o => (bookId === undefined ? BOOK_IDS.includes(o?.bookId) : o?.bookId === bookId)) : []);
/* 보유한 지원 판본 id(한국어판 먼저, 그다음 영어판) */
export const booksEditions = snap => BOOK_IDS.filter(id => booksOwned(snap, id).length > 0);
/* 지금 보는 판본: 고른 판본을 보유하고 있으면 그것, 아니면 보유 판본 첫 번째 */
const activeOf = s => { const eds = booksEditions(s.snap); return eds.includes(s.activeBookId) ? s.activeBookId : eds[0] || BOOK_ID; };
/* 여러 이용권이면 활성(updatesActive) → 만료일이 늦은 것 → 최근 결제 순으로 앞에 둔다. 비밀번호와 내려받기는 앞의 것부터 쓴다 */
const when = v => { const t = typeof v === 'string' ? Date.parse(v) : NaN; return Number.isFinite(t) ? t : 0; };
export function booksRanked(snap, bookId) {
  return booksOwned(snap, bookId).map((o, i) => [o, i]).sort(([a, i], [b, j]) => (b.updatesActive === true) - (a.updatesActive === true)
    || when(b.updatesUntil) - when(a.updatesUntil) || when(b.paidAt || b.grantedAt) - when(a.paidAt || a.grantedAt) || i - j).map(([o]) => o);
}
export const booksPrimary = (snap, bookId) => booksRanked(snap, bookId)[0] || null;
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
  const alert = !!s.notice && !QUIET.includes(s.notice);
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
    const tab = s.claimTab === 'order' ? 'order' : 'reader';
    const tabs = BOOKS_CLAIM_TABS.map(t => ({ id: t.id, label: t.label, on: t.id === tab }));
    if (tab === 'reader') {
      const ready = !!booksReaderCode(s.readerCode) && BOOKS_READER_CHANNELS.some(c => c.id === s.readerChannel);
      const enPick = s.readerBookId === EN_BOOK_ID;
      return {
        ...base, ...(enPick ? { title: BOOKS_TITLE_EN, cover: BOOKS_COVER_EN } : {}), view: 'claim', tab, tabs, lead: BOOKS_READER_LEAD,
        channels: { label: '구매한 서점', list: BOOKS_READER_CHANNELS.map(c => ({ id: c.id, label: c.label, on: c.id === s.readerChannel })) },
        editions: { label: '도서 판본', list: BOOKS_EDITIONS.map(e => ({ id: e.id, label: e.label, on: e.id === (enPick ? EN_BOOK_ID : BOOK_ID) })) },
        fields: [{ id: 'readerCode', label: '독자 코드', value: s.readerCode, placeholder: '부록 2 독자 코드 12자리' }],
        notice, alert, ready, extra: reload, main: { id: 'claim', label: busy ? '연결하고 있습니다' : '독자 코드로 서재 연결', busy, off: offline }, alt: { id: 'to-shelf', label: '돌아가기' },
      };
    }
    const ready = !!booksOrderId(s.claimId) && !!booksAccessCode(s.claimCode);
    return {
      ...base, view: 'claim', tab, tabs, lead: BOOKS_ORDER_LEAD, channels: null, editions: null,
      fields: [{ id: 'claimId', label: '주문번호', value: s.claimId, placeholder: 'SYNK-000000-XXXXXX' }, { id: 'claimCode', label: '전용 웹북 비밀번호', value: s.claimCode, placeholder: 'SYNK-XXXX-XXXX' }],
      notice, alert, ready, extra: reload, main: { id: 'claim', label: busy ? '연결하고 있습니다' : '서재에 연결하기', busy, off: offline }, alt: { id: 'to-shelf', label: '돌아가기' },
    };
  }
  const editions = booksEditions(snap);
  if (editions.length) {
    const bookId = activeOf(s), en = bookId === EN_BOOK_ID, owned = booksRanked(snap, bookId);
    // 한국어판과 영어판을 둘 다 가졌을 때만 판본 전환을 단다
    const switcher = editions.length > 1 ? BOOKS_EDITIONS.filter(e => editions.includes(e.id)).map(e => ({ id: e.id, label: e.label, on: e.id === bookId })) : null;
    const updates = updatesScene(s.updates || { phase: 'idle', weeks: [], index: 0 }, { needsConfirm: updatesNeedsConfirm(snap, bookId), en });
    const inst = s.install || { phase: 'idle', targetDir: null }, installing = inst.phase === 'sending';
    const dir = installedDir(inst, bookId);
    const hasRowPerk = booksOwned(snap).some(o => o.perk && typeof o.perk === 'object');
    const sharedPerk = !hasRowPerk && (editions.length === 1 || owned.some(o => o.source === 'reader_code')) ? snap?.readerPerk : null;
    const perk = [s.perkBookId === bookId ? s.perk : null, ...owned.map(o => o.perk), sharedPerk].find(p => p && typeof p === 'object' && p.active !== false && !(Date.parse(p.expiresAt) < Date.now())) || null;
    if (en) {
      const weeks = [...new Set(owned.filter(o => o.source !== 'reader_code').map(o => (o.weeks === 24 ? 24 : 12)))].sort((a, b) => a - b);
      const readers = [...new Set(owned.filter(o => o.source === 'reader_code').map(o => EN_READERS[o.channel] || 'Partner Store Reader'))];
      const best = owned.find(o => o.downloads) || owned[0], code = owned.map(o => o.accessCode).find(Boolean) || s.codes?.[EN_BOOK_ID] || '';
      const noticeEn = s.notice ? booksNotice(s.notice, 'en') : loading ? NOTICES_EN.LOADING : snap?.offline ? NOTICES_EN.OFFLINE : '';
      const reloadEn = offline && !loading ? [{ id: 'reload', label: EN.reload }] : [];
      return {
        ...base, meta: EN.meta, title: BOOKS_TITLE_EN, cover: BOOKS_COVER_EN, view: 'owned', bookId, editions: switcher, lead: EN.lead,
        badges: [EN.edition, ...weeks.map(w => `${w} Weeks`), ...readers], perk: booksPerkLabel(perk, 'en'), notice: noticeEn, alert,
        main: { id: 'install-kit', label: installing ? EN.installing : EN.install, busy: installing, off: false },
        installed: dir ? { path: dir, open: { id: 'open-folder', label: EN.openFolder } } : null,
        updates,
        acts: [
          { id: 'open-webbook', label: EN.webbook, ready: true },
          ...(booksDownloadUrl('pdf', best.downloads?.pdf) ? [{ id: 'download-pdf', label: EN.pdf, ready: true }] : []),
          ...(code ? [{ id: 'copy-code', label: EN.code, ready: true }] : []),
        ],
        extra: reloadEn,
        claimLink: { id: 'open-claim', label: EN.claimMore }, alt: { id: 'close', label: EN.close },
      };
    }
    // 홈페이지 주문은 구성(12주 · 24주), 외부 서점 독자 코드는 서점 이름으로 배지를 단다
    const weeks = [...new Set(owned.filter(o => o.source !== 'reader_code').map(o => (o.weeks === 24 ? 24 : 12)))].sort((a, b) => a - b);
    const readers = [...new Set(owned.filter(o => o.source === 'reader_code').map(o => `${channelName(o.channel)} 독자`))];
    const best = owned.find(o => o.downloads) || owned[0], code = owned.map(o => o.accessCode).find(Boolean) || s.codes?.[BOOK_ID] || s.code || '';
    return {
      ...base, view: 'owned', bookId, editions: switcher, lead: BOOKS_LEAD_OWNED, badges: [...weeks.map(w => `${w}주`), ...readers], perk: booksPerkLabel(perk), notice, alert,
      main: { id: 'install-kit', label: installing ? BOOKS_INSTALLING : BOOKS_INSTALL, busy: installing, off: false },
      installed: dir ? { path: dir, open: { id: 'open-folder', label: '설치한 폴더 열기' } } : null,
      updates,
      acts: [
        { id: 'open-webbook', label: '웹북으로 보기', ready: true },
        ...(booksDownloadUrl('pdf', best.downloads?.pdf) ? [{ id: 'download-pdf', label: '전자책 PDF 내려받기', ready: true }] : []),
        ...(code ? [{ id: 'copy-code', label: '전용 웹북 비밀번호 복사', ready: true }] : []),
      ],
      extra: reload,
      // 12주를 가진 사람이 홈페이지에서 24주를 더 사거나 서점에서 산 책을 더해도 이 서재에 잇는다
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

/* 미사용 7일 이내 자체결제 주문만 활성 상태인 계정은 서재를 열기만 해서는 서버 업데이트를 자동 호출하지 않는다(7일 일반 환불 권리 보호).
   만료된 옛 권한(updatesActive !== true)은 서버와 동일하게 제외하고 활성 이용권만 본다. 판본마다 따로 본다(지금 보는 판본의 활성 이용권만) */
function updatesNeedsConfirm(snap, bookId = BOOK_ID) {
  const active = booksOwned(snap, bookId).filter(o => o.updatesActive === true);
  return active.length > 0 && active.every(o => o.source !== 'reader_code' && o.updatesActivated === false);
}
/* 설치한 폴더는 판본마다 따로 기억한다(dirs[bookId]) */
const installedDir = (inst, bookId) => (inst?.dirs && typeof inst.dirs[bookId] === 'string' && inst.dirs[bookId] ? inst.dirs[bookId] : null);
/* 영어판 이번 주 업데이트 구역(네온 확정 문구). 구조는 한국어판과 같다 */
function updatesSceneEn(u, needsConfirm) {
  const head = { title: EN.updatesTitle, phase: u.phase };
  if (u.phase === 'idle' && needsConfirm) return { ...head, phase: 'confirm', message: EN.confirm, week: null, toggle: null, reload: { id: 'updates-open', label: EN.open } };
  if (u.phase === 'loading' || u.phase === 'idle') return { ...head, message: EN.loading, week: null, toggle: null, reload: null };
  if (u.phase === 'error' || !u.weeks.length) {
    const quiet = u.code === 'UPDATES_EXPIRED' || u.code === 'REFUND_IN_PROGRESS';
    return { ...head, phase: 'error', message: u.code === 'UPDATES_EXPIRED' ? EN.expired : u.code === 'REFUND_IN_PROGRESS' ? EN.refund : EN.failed, week: null, toggle: null,
      reload: quiet ? null : { id: 'updates-reload', label: EN.reload } };
  }
  const i = Math.min(u.index, u.weeks.length - 1), w = u.weeks[i], past = i > 0;
  return {
    ...head, title: past ? EN.updatesPast : EN.updatesTitle, phase: 'ready', message: '', index: i,
    toggle: u.weeks.length > 1 ? { id: 'updates-toggle', label: i === 0 ? EN.togglePast : EN.toggleNow } : null, reload: null,
    week: {
      key: w.week, title: booksWeekTitle(w.week, 'en'), light: w.verdict.light, lightLabel: BOOKS_LIGHTS_EN[w.verdict.light] || '', headline: w.verdict.headline, body: w.verdict.body || '',
      waste: w.waste ? { label: EN.waste, name: w.waste.name, why: w.waste.why || '', instead: w.waste.instead || '' } : null,
      recipe: w.recipe ? { label: past ? EN.recipePast : EN.recipe, title: w.recipe.title || '', when: w.recipe.when || '', prompt: w.recipe.prompt,
        run: { id: 'recipe-run', label: EN.run }, copy: { id: 'recipe-copy', label: EN.copy } } : null,
    },
  };
}
/* 이번 주 업데이트 구역. index 0이 이번 주, 1이 이전 주다 */
function updatesScene(u, { needsConfirm = false, en = false } = {}) {
  if (en) return updatesSceneEn(u, needsConfirm);
  const head = { title: BOOKS_UPDATES_TITLE, phase: u.phase };
  if (u.phase === 'idle' && needsConfirm) return { ...head, phase: 'confirm', message: NOTICES.UPDATES_CONFIRM, week: null, toggle: null, reload: { id: 'updates-open', label: '이번 주 업데이트 열기' } };
  if (u.phase === 'loading' || u.phase === 'idle') return { ...head, message: NOTICES.UPDATES_LOADING, week: null, toggle: null, reload: null };
  if (u.phase === 'error' || !u.weeks.length) {
    const code = u.code === 'UPDATES_EXPIRED' || u.code === 'REFUND_IN_PROGRESS' ? u.code : 'UPDATES_FAILED';
    return { ...head, phase: 'error', message: booksNotice(code), week: null, toggle: null,
      reload: code === 'UPDATES_EXPIRED' || code === 'REFUND_IN_PROGRESS' ? null : { id: 'updates-reload', label: '다시 불러오기' } };
  }
  const i = Math.min(u.index, u.weeks.length - 1), w = u.weeks[i], past = i > 0;
  return {
    ...head, title: past ? '지난 주 업데이트' : BOOKS_UPDATES_TITLE, phase: 'ready', message: '', index: i,
    toggle: u.weeks.length > 1 ? { id: 'updates-toggle', label: i === 0 ? '이전 주 보기' : '이번 주 보기' } : null, reload: null,
    week: {
      key: w.week, title: booksWeekTitle(w.week), light: w.verdict.light, lightLabel: BOOKS_LIGHTS[w.verdict.light] || '', headline: w.verdict.headline, body: w.verdict.body || '',
      waste: w.waste ? { label: '헛돈 경보', name: w.waste.name, why: w.waste.why || '', instead: w.waste.instead || '' } : null,
      recipe: w.recipe ? { label: past ? '해당 주 레시피' : '이번 주 레시피', title: w.recipe.title || '', when: w.recipe.when || '', prompt: w.recipe.prompt,
        run: { id: 'recipe-run', label: 'AI 직원에게 바로 실행' }, copy: { id: 'recipe-copy', label: '프롬프트 복사' } } : null,
    },
  };
}
/* 다리가 건넨 주간 업데이트를 화면이 쓰는 꼴로 한 번 더 거른다 */
function cleanWeeks(list) {
  return (Array.isArray(list) ? list : []).filter(w => w && typeof w.week === 'string' && w.verdict && typeof w.verdict.headline === 'string' && Object.hasOwn(BOOKS_LIGHTS, w.verdict.light))
    .map(w => ({ week: w.week, verdict: { light: w.verdict.light, headline: w.verdict.headline, body: typeof w.verdict.body === 'string' ? w.verdict.body : '' },
      waste: w.waste && typeof w.waste.name === 'string' ? { name: w.waste.name, why: String(w.waste.why || ''), instead: String(w.waste.instead || '') } : null,
      recipe: w.recipe && typeof w.recipe.prompt === 'string' && w.recipe.prompt.trim() ? { title: String(w.recipe.title || ''), when: String(w.recipe.when || ''), prompt: w.recipe.prompt.slice(0, 8000) } : null }))
    .slice(0, 60);
}

/* api: 본체 다리 { snapshot, createOrder, claimOrder, openLink, claimReaderCode, readUpdates, installKit, openFolder }.
   copy: 글을 클립보드에 넣는 함수(Promise<boolean>). changed: 장면이 바뀌면 부른다.
   runRecipe({ title, prompt }): AI 직원 입력칸에 레시피를 채운다. { ok: true }가 아니면 클립보드로 넘어간다 */
export function createSolioBooks({ api = null, copy = null, uuid = () => globalThis.crypto.randomUUID(), changed = () => {}, runRecipe = null } = {}) {
  const fresh = () => ({ phase: 'loading', view: 'shelf', snap: null, productId: BOOKS_PLANS[0].productId, method: 'card', email: '', emailTouched: false, consent: false,
    requestId: null, notice: '', claimId: '', claimCode: '', receipt: null, code: '', codes: {}, checkoutUrl: null, opened: null,
    claimTab: 'reader', readerChannel: BOOKS_READER_CHANNELS[0].id, readerCode: '', perk: null, perkBookId: null, readerBookId: BOOK_ID, activeBookId: null,
    install: { phase: 'idle', targetDir: null, count: 0, dirs: {} }, updates: { phase: 'idle', weeks: [], index: 0, source: null, code: '' } });
  let s = fresh(), open = false, turn = 0, sessionTurn = 0;
  const account = () => (typeof s.snap?.account === 'string' && s.snap.account ? s.snap.account : null);
  /* 한국어판만 가졌으면 예전과 같이 bookId 없이 묻는다. 영어판을 가졌으면 판본을 밝혀 묻는다 */
  const bookArg = (who, book) => (booksEditions(s.snap).includes(EN_BOOK_ID) ? { account: who, bookId: book } : { account: who });
  const set = patch => { s = { ...s, ...patch }; changed(); };
  async function read() {
    let value = null;
    try { value = typeof api?.snapshot === 'function' ? await api.snapshot() : { ok: false, code: 'LAUNCHER_ONLY' }; } catch { value = { ok: false, code: 'NETWORK', offline: true }; }
    const v = value && typeof value === 'object' ? value : { ok: false, code: 'NETWORK' };
    return { ok: v.ok === true, offline: v.offline === true || v.code === 'NETWORK', account: typeof v.account === 'string' ? v.account : null, mode: v.mode === 'pg_live' ? 'pg_live' : 'preorder_ready',
      catalog: Array.isArray(v.catalog) ? v.catalog : null, owned: Array.isArray(v.owned) ? v.owned : [], pendingOrders: Array.isArray(v.pendingOrders) ? v.pendingOrders : [],
      readerPerk: v.readerPerk && typeof v.readerPerk === 'object' ? v.readerPerk : null, code: v.code || '' };
  }
  async function load(my) {
    const snap = await read();
    if (my !== turn || !open) return;
    // 오프라인이면 장면이 OFFLINE 안내를 낸다. 그 밖의 실패는 까닭을 그대로 보인다
    set({ snap, phase: 'ready', notice: !snap.ok && !snap.offline ? String(snap.code || 'NETWORK') : '' });
    void loadUpdates();
  }
  /* 보유자면 이번 주 업데이트를 읽는다. 미사용 자체결제 주문만 있으면 explicit(단추 클릭)일 때만 부른다. refresh() 중에도 진행 중인 읽기가 교착되지 않게 sessionTurn으로 묶는다 */
  let updTurn = 0;
  async function loadUpdates({ force = false, explicit = false } = {}) {
    if (!open || !booksOwned(s.snap).length || typeof api?.readUpdates !== 'function') return false;
    const book = activeOf(s);
    if (!explicit && updatesNeedsConfirm(s.snap, book)) return false;
    if (s.updates.phase === 'loading' || (!force && s.updates.phase === 'ready')) return false;
    const who = account();
    if (!who) return false;
    const sess = sessionTurn, mine = ++updTurn;
    set({ updates: { ...s.updates, phase: 'loading', code: '' } });
    let res = null;
    try { res = await api.readUpdates(bookArg(who, book)); } catch { res = { ok: false, code: 'NETWORK' }; }
    if (sess !== sessionTurn || mine !== updTurn || !open || activeOf(s) !== book) return false;
    if (account() !== who || (typeof res?.account === 'string' && res.account.toLowerCase() !== who.toLowerCase())) { set({ updates: { ...s.updates, phase: 'error', code: 'ACCOUNT_CHANGED' } }); return false; }
    const weeks = res?.ok === true ? cleanWeeks(res.weeks) : [];
    if (!weeks.length) { set({ updates: { phase: 'error', weeks: [], index: 0, source: null, code: String(res?.code || 'NETWORK') } }); return false; }
    set({ updates: { phase: 'ready', weeks, index: 0, source: res.source === 'local' ? 'local' : 'server', code: '' } });
    return true;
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
    const gainedRow = booksOwned(snap).find(o => !had.has(o.orderId)) || null, gained = Boolean(gainedRow), paidNow = waitingId && booksOwned(snap).some(o => o.orderId === waitingId);
    const prevBook = booksEditions(s.snap).length ? activeOf(s) : null;
    const nextEditions = booksEditions(snap);
    const nextBook = (paidNow || gained) && gainedRow && nextEditions.includes(gainedRow.bookId)
      ? gainedRow.bookId
      : (nextEditions.length ? (nextEditions.includes(s.activeBookId) ? s.activeBookId : nextEditions[0]) : null);
    const bookChanged = prevBook !== nextBook;
    if (bookChanged) updTurn += 1;
    const resetUpd = bookChanged ? { updates: { phase: 'idle', weeks: [], index: 0, source: null, code: '' } } : {};
    if (paidNow || (gained && s.view === 'receipt')) { set({ snap, activeBookId: nextBook, perk: null, perkBookId: null, phase: 'ready', view: 'shelf', receipt: null, checkoutUrl: null, opened: null, notice: 'PAID_DONE', ...resetUpd }); void loadUpdates(); return true; }
    if (gained) { set({ snap, activeBookId: nextBook, perk: null, perkBookId: null, phase: 'ready', notice: 'PAID_DONE', ...resetUpd }); void loadUpdates(); return true; }
    const still = waitingId ? snap.pendingOrders.find(o => o?.orderId === waitingId) : null;
    const awaitingHere = s.view === 'receipt' ? Boolean(waitingId) : (!nextEditions.length && Boolean(payableOf(snap)));
    set({ snap, activeBookId: nextBook, perk: null, perkBookId: null, phase: 'ready', receipt: still && s.receipt ? { ...s.receipt, ...still, receiptToken: still.receiptToken || s.receipt.receiptToken } : s.receipt,
      notice: quiet ? (s.notice === 'NOT_PAID_YET' ? '' : s.notice) : (awaitingHere ? 'NOT_PAID_YET' : ''), ...resetUpd });
    if (bookChanged || s.updates.phase !== 'ready') void loadUpdates();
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
    const book = activeOf(s), owned = booksRanked(s.snap, book), code = s.receipt?.accessCode || owned.map(o => o.accessCode).find(Boolean) || s.codes?.[book] || (book === BOOK_ID ? s.code : '');
    if (!code) { set({ notice: 'NO_CODE' }); return false; }
    let ok = false;
    try { ok = typeof copy === 'function' ? (await copy(code)) === true : false; } catch { ok = false; }
    if (open) set({ notice: ok ? 'COPIED' : 'COPY_FAILED' });
    return ok;
  }
  async function clip(text) {
    try { return typeof copy === 'function' ? (await copy(text)) === true : false; } catch { return false; }
  }
  const recipeNow = () => { const u = s.updates; return u.phase === 'ready' ? u.weeks[Math.min(u.index, u.weeks.length - 1)]?.recipe || null : null; };
  async function installKit() {
    if (s.view !== 'shelf' || !booksOwned(s.snap).length || s.install.phase === 'sending') return false;
    if (typeof api?.installKit !== 'function') { set({ notice: 'CLOSED' }); return false; }
    const who = account();
    if (!who) { set({ notice: 'LOGIN' }); return false; }
    const sess = sessionTurn, book = activeOf(s);
    set({ install: { ...s.install, phase: 'sending' }, notice: '' });
    let res = null;
    try { res = await api.installKit({ ...bookArg(who, book), createSubfolder: true }); } catch { res = { ok: false, code: 'WRITE' }; }
    if (sess !== sessionTurn || !open) return res?.ok === true;
    if (account() !== who) { set({ install: { ...s.install, phase: 'idle' }, notice: 'ACCOUNT_CHANGED' }); return false; }
    if (res?.ok === true && typeof res.targetDir === 'string' && res.targetDir) {
      set({ install: { phase: 'idle', targetDir: res.targetDir, count: Number(res.count) || 0, dirs: { ...(s.install.dirs || {}), [book]: res.targetDir } }, notice: 'INSTALLED' });
      return true;
    }
    const code = String(res?.code || 'WRITE');
    set({ install: { ...s.install, phase: 'idle' }, notice: code === 'CONFLICT' ? 'INSTALL_CONFLICT' : code === 'CANCELLED' ? 'INSTALL_CANCELLED' : code === 'WRITE' ? 'INSTALL_WRITE' : code });
    return false;
  }
  async function openFolder() {
    const dir = installedDir(s.install, activeOf(s)), who = account();
    if (!dir || !who) return false;
    let res = null;
    try { res = typeof api?.openFolder === 'function' ? await api.openFolder(dir, { account: who }) : { ok: false }; } catch { res = { ok: false }; }
    if (open && res?.ok !== true) set({ notice: 'FOLDER_OPEN_FAILED' });
    return res?.ok === true;
  }
  async function runRecipeNow() {
    const r = recipeNow();
    if (!r) return false;
    const sess = sessionTurn, past = s.updates.index > 0;
    let res = null;
    try { res = typeof runRecipe === 'function' ? await runRecipe({ title: r.title, prompt: r.prompt, past }) : null; } catch { res = null; }
    if (res?.ok === true) { if (open && sess === sessionTurn) set({ notice: past ? 'RECIPE_SENT_PAST' : 'RECIPE_SENT' }); return true; }
    // 사무실을 아직 쓸 수 없으면 요청문을 클립보드에 넣는다
    const ok = await clip(r.prompt);
    if (open && sess === sessionTurn) set({ notice: ok ? 'RECIPE_FALLBACK' : 'RECIPE_COPY_FAILED' });
    return false;
  }
  async function copyRecipe() {
    const r = recipeNow();
    if (!r) return false;
    const past = s.updates.index > 0;
    const ok = await clip(r.prompt);
    if (open) set({ notice: ok ? (past ? 'RECIPE_COPIED_PAST' : 'RECIPE_COPIED') : 'RECIPE_COPY_FAILED' });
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
    open() { turn += 1; sessionTurn += 1; s = fresh(); open = true; changed(); return load(turn); },
    close() { if (!open) return; open = false; turn += 1; sessionTurn += 1; s = fresh(); changed(); },
    setPlan(id) { if (!editable() || !BOOKS_PLANS.some(p => p.productId === id) || id === s.productId) return; set({ productId: id, requestId: null, notice: '' }); },
    setMethod(id) { if (!editable() || !BOOKS_METHODS.some(m => m.id === id) || id === s.method) return; set({ method: id, requestId: null, notice: '' }); },
    setEmail(v) { const email = String(v ?? '').slice(0, 254); if (!editable() || email === s.email) return; set({ email, requestId: null, notice: s.notice === 'EMAIL' ? '' : s.notice }); },
    touchEmail() { if (!s.emailTouched && open) set({ emailTouched: true }); },
    setConsent(on) { if (!editable()) return; set({ consent: on === true, notice: s.notice === 'CONSENT' && on === true ? '' : s.notice }); },
    setClaim(field, v) { if (!editable() || !['claimId', 'claimCode', 'readerCode'].includes(field)) return; const value = String(v ?? '').slice(0, 40); if (value === s[field]) return; set({ [field]: value, notice: s.notice === 'CODE' || s.notice === 'READER_CODE' ? '' : s.notice }); },
    setClaimTab(id) { if (!editable() || !BOOKS_CLAIM_TABS.some(t => t.id === id) || id === s.claimTab) return; set({ claimTab: id, notice: '' }); },
    setReaderChannel(id) { if (!editable() || !BOOKS_READER_CHANNELS.some(c => c.id === id) || id === s.readerChannel) return; set({ readerChannel: id, readerBookId: CHANNEL_BOOK[id] || s.readerBookId, notice: s.notice === 'READER_CODE' ? '' : s.notice }); },
    setReaderBook(id) { if (!editable() || !BOOKS_EDITIONS.some(e => e.id === id) || id === s.readerBookId) return; set({ readerBookId: id }); },
    /* 보유 서재의 판본 전환: 업데이트와 이전 판본 알림을 비우고 새 판본 업데이트를 부른다(환불 보호는 새 판본의 활성 이용권만 본다) */
    setActiveBook(id) {
      if (!open || s.view !== 'shelf' || !booksEditions(s.snap).includes(id) || id === activeOf(s)) return;
      updTurn += 1;
      set({ activeBookId: id, notice: '', updates: { phase: 'idle', weeks: [], index: 0, source: null, code: '' } });
      void loadUpdates();
    },
    go(view) {
      if (!open || s.phase === 'sending' || !['shelf', 'claim'].includes(view)) return;
      set({ view, notice: '', receipt: view === 'shelf' ? null : s.receipt, ...(view === 'claim' ? { claimTab: 'reader' } : {}) });
      if (view === 'shelf' && booksOwned(s.snap).length && s.updates.phase === 'idle') void loadUpdates();
    },
    loadUpdates,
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
        // 바로 결제가 끝난 주문은 서재에 곧장 올린다. 방금 결제한 미사용 주문이므로 updatesActivated: false를 명시해 7일 환불 보호를 유지한다
        const snap = o.status === 'PAID'
          ? { ...s.snap, pendingOrders: pend, owned: [{ orderId: o.orderId, bookId: BOOK_ID, productId: o.productId, weeks: o.weeks === 24 ? 24 : 12, source: 'direct', webbookUrl: o.webbookUrl || BOOKS_WEBBOOK, downloads: o.downloads || null, accessCode: o.accessCode || null,
            updatesActive: true, updatesActivated: false, updatesUntil: o.updatesUntil || null, paidAt: o.paidAt || new Date().toISOString() }, ...booksOwned(s.snap)] }
          : { ...s.snap, pendingOrders: [o, ...pend] };
        const checkoutUrl = typeof res.checkoutUrl === 'string' && res.checkoutUrl.startsWith(BOOKS_CHECKOUT) ? res.checkoutUrl : (o.status === 'PENDING_PAYMENT' && o.mode === 'pg_live' ? booksCheckoutUrl(o.orderId, token) : null);
        set({ phase: 'ready', view: 'receipt', receipt: o, snap, code: o.accessCode || s.code, codes: o.accessCode ? { ...(s.codes || {}), [BOOK_ID]: o.accessCode } : s.codes, requestId: null, checkoutUrl, opened: o.status === 'PENDING_PAYMENT' ? res.opened === true : null, notice: res.opened ? 'CHECKOUT_OPENED' : '' });
        return true;
      }
      // 같은 번호로 다시 보내면 서버가 한 번만 받는다. 값이 엇갈린 번호(CONFLICT)만 새로 만든다
      set({ phase: 'ready', notice: String(res?.code || 'NETWORK'), requestId: res?.code === 'CONFLICT' ? null : requestId });
      return false;
    },
    async claim() {
      if (open && s.view === 'claim' && s.snap?.offline === true) return offlineStop();
      if (!sendable() || s.view !== 'claim') return false;
      if (s.claimTab !== 'order') {
        const accessCode = booksReaderCode(s.readerCode), channel = s.readerChannel, who = account();
        if (!accessCode) { set({ notice: 'READER_CODE' }); return false; }
        if (!BOOKS_READER_CHANNELS.some(c => c.id === channel)) { set({ notice: 'READER_CODE' }); return false; }
        if (!who) { set({ notice: 'LOGIN' }); return false; }
        if (typeof api?.claimReaderCode !== 'function') { set({ notice: 'CLOSED' }); return false; }
        const my = turn;
        set({ phase: 'sending', notice: '' });
        let res = null;
        const bookId = BOOK_IDS.includes(s.readerBookId) ? s.readerBookId : BOOK_ID;
        try { res = await api.claimReaderCode({ accessCode, channel, bookId, account: who }); } catch { res = { ok: false, code: 'NETWORK' }; }
        if (my !== turn || !open) return res?.ok === true;
        if (res?.ok === true && res.owned && BOOK_IDS.includes(res.owned.bookId)) {
          // 본체 cleanOwned가 돌려준 source와 updatesActivated를 보존한다(독자 코드 탭에 자체결제 비밀번호를 넣은 경우 환불 보호와 배지를 유지)
          const isDirect = res.owned.source === 'direct';
          const row = isDirect
            ? { ...res.owned, source: 'direct', channel: res.owned.channel || 'direct', updatesActivated: res.owned.updatesActivated === true }
            : { ...res.owned, source: 'reader_code', channel: res.owned.channel || channel, updatesActivated: true };
          // 같은 독자 코드(orderId)를 다른 판본으로 옮겨 연결하면 판본 교체 안내를 띄운다. 같은 판본 재연결은 기존 안내를 유지한다
          const prevSame = booksOwned(s.snap).find(o => o.orderId === row.orderId);
          const switched = !isDirect && !!prevSame && prevSame.bookId !== row.bookId;
          const owned = [row, ...booksOwned(s.snap).filter(o => o.orderId !== row.orderId)];
          const hasPerk = Boolean(booksPerkLabel(res.perk)), gotPerk = res.perk && typeof res.perk === 'object';
          // 연결한 판본으로 서재를 연다. 판본이 바뀌면 업데이트를 비우고 그 판본 것을 새로 부른다
          const same = booksEditions(s.snap).length > 0 && activeOf(s) === row.bookId;
          if (!same) updTurn += 1;
          set({ phase: 'ready', view: 'shelf', snap: { ...s.snap, owned }, activeBookId: row.bookId, perk: gotPerk ? res.perk : s.perk, perkBookId: gotPerk ? row.bookId : s.perkBookId, readerCode: '', notice: isDirect ? 'CLAIMED' : switched ? (hasPerk ? 'READER_SWITCHED' : 'READER_SWITCHED_PLAIN') : (hasPerk ? 'READER_CLAIMED' : 'READER_CLAIMED_PLAIN'),
            updates: same && s.updates.phase === 'ready' ? s.updates : { phase: 'idle', weeks: [], index: 0, source: null, code: '' } });
          void loadUpdates();
          return true;
        }
        const code = String(res?.code || 'NETWORK');
        set({ phase: 'ready', notice: code === 'CODE' || code === 'VALUE' ? 'READER_CODE' : code === 'ALREADY_CLAIMED' ? 'READER_USED' : code });
        return false;
      }
      const orderId = booksOrderId(s.claimId), accessCode = booksAccessCode(s.claimCode), who = account();
      if (!orderId || !accessCode) { set({ notice: 'CODE' }); return false; }
      if (!who) { set({ notice: 'LOGIN' }); return false; }
      const my = turn;
      set({ phase: 'sending', notice: '' });
      let res = null;
      try { res = await api.claimOrder({ orderId, accessCode, account: who }); } catch { res = { ok: false, code: 'NETWORK' }; }
      if (my !== turn || !open) return res?.ok === true;
      if (res?.ok === true && res.owned && BOOK_IDS.includes(res.owned.bookId)) {
        const owned = [{ ...res.owned, accessCode: res.owned.accessCode || accessCode }, ...booksOwned(s.snap).filter(o => o.orderId !== res.owned.orderId)];
        const same = booksEditions(s.snap).length > 0 && activeOf(s) === res.owned.bookId;
        if (!same) updTurn += 1;
        set({ phase: 'ready', view: 'shelf', snap: { ...s.snap, owned }, activeBookId: res.owned.bookId, code: res.owned.bookId === BOOK_ID ? accessCode : s.code,
          codes: { ...(s.codes || {}), [res.owned.bookId]: accessCode }, claimId: '', claimCode: '', notice: 'CLAIMED',
          ...(same ? {} : { updates: { phase: 'idle', weeks: [], index: 0, source: null, code: '' } }) });
        void loadUpdates();
        return true;
      }
      set({ phase: 'ready', notice: String(res?.code || 'NETWORK') });
      return false;
    },
    async act(id) {
      if (!open) return false;
      const ranked = booksRanked(s.snap, activeOf(s)), best = ranked.find(o => o.downloads) || ranked[0];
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
      if (id === 'install-kit') return installKit();
      if (id === 'open-folder') return openFolder();
      if (id === 'recipe-run') return runRecipeNow();
      if (id === 'recipe-copy') return copyRecipe();
      if (id === 'updates-open') return loadUpdates({ force: true, explicit: true });
      if (id === 'updates-reload') return loadUpdates({ force: true, explicit: true });
      if (id === 'updates-toggle') {
        if (s.updates.phase !== 'ready' || s.updates.weeks.length < 2) return false;
        set({ updates: { ...s.updates, index: s.updates.index === 0 ? 1 : 0 } });
        return true;
      }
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
