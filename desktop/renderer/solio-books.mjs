// 솔리오 「SYNK 서재」. DOM이 없다. 화면은 solio-books-view.mjs가 그린다.
// · 장면은 둘이다: 서재(보유하면 여는 곳, 아니면 지금 파는 구성과 판매 페이지 단추) / 서재 연결(서점 구매 코드 · 홈페이지 주문번호).
// · 이 창은 주문을 받지 않는다. 한국어판은 크몽에서만 팔아서(유호님 12-22) 단추가 synk.im/ai/book을 연다. 구성과 값(BOOKS_PLANS)은 그 쪽의 표와 같아야 하고, 시험이 둘을 대 본다.
// · 보유 서재(12-09): 작업 폴더 11종 설치(흰 알약 하나), 이번 주 업데이트(신호등 · 헛돈 경보 · 이번 주 레시피), AI 직원에게 바로 실행, 웹북과 내려받기 타일.
//   AI 직원 사무실이 아직 열려 있지 않으면 요청문을 클립보드에 넣고 그렇다고 말한다.
// · 계정 번호와 토큰은 본체(solio-books.cjs)가 다시 확인한다. 전용 웹북 비밀번호는 이 창이 열려 있는 동안만 기억한다(이 PC에 적지 않는다).
// 시험: desktop/tests/solio-books.test.mjs
export const BOOK_ID = 'ai-manual-v1';
export const BOOKS_TITLE = '실전 AI & 바이브 코딩 매뉴얼';
export const BOOKS_ENTRY = 'SYNK 서재';
export const BOOKS_WEBBOOK = 'https://synk.im/ai/manual/';
// 산호색 책 그림. index.html 기준 상대 주소다(앱 프로토콜은 /assets/를 desktop/assets/에서 읽는다, src/native-content.cjs)
export const BOOKS_COVER = './assets/book_obsidian.webp';
export const BOOKS_DOWNLOAD_BASE = 'https://workspace.synk.im/api/store/downloads/';
export const BOOKS_LEAD_BUY = '크몽에서 결제한 뒤 메시지로 받는 코드를 입력하면 이 서재에 책이 열립니다. 매주 새 글을 읽고 작업 폴더도 설치할 수 있습니다.';
export const BOOKS_COMMON = '어느 구성이든 1년 매주 새 글, PDF\u00a084쪽, 작업 폴더\u00a011종은 모두 포함되며, 직접 도와드리는 범위만 다릅니다.';
export const BOOKS_LEAD_OWNED = '주간 업데이트와 작업 폴더 11종 설치, AI 직원 바로 실행을 이 자리에서 쓸 수 있습니다.';
/* 지금 파는 세 구성. 이름, 설명, 값은 판매 쪽(experiences/synk-ai-book/src/ko)에 공개한 것 그대로다 */
export const BOOKS_PLANS = Object.freeze([
  Object.freeze({ id: 'year', name: '1년, 매주 새 글', line: '책을 보며 혼자 세팅하고 1년 동안 매주 새 글로 변화를 따라갈 분께 맞습니다.', price: 59000 }),
  Object.freeze({ id: 'help', name: '질문 3회를 더한 1년', line: '이용 기간(1년) 안에 막히는 부분이 있으면 크몽 메시지로 세 번까지 직접 물어보실 수 있습니다.', price: 99000 }),
  Object.freeze({ id: 'share', name: '1시간 화면 공유를 더한 1년', line: '1시간 동안 1:1로 화면을 함께 보며 작업 폴더를 깔고 첫\u00a0세팅을 합니다. 크몽 메시지 질문 3회도 포함됩니다.', price: 199000 }),
]);
export const BOOKS_BUY = '미리 보고 구매하러 가기';
export const BOOKS_BUY_HINT = '인터넷 창에서 본문 열 쪽과 이번 주 글을 읽고 구성을 골라 크몽에서 결제합니다.';
/* 예전에 홈페이지에서 접수한 주문이 있는 분께만 보이는 줄(카본 글). 결제가 있었는지는 이 창이 모르므로 말하지 않는다 */
export const booksPendingLine = orderId => `주문 ${orderId} 예약이 아직 남아 있습니다. 진행 방법은 hello@synk.im으로 문의해 주세요.`;
export const BOOKS_CLAIM_LINK = '이미 책을 구매하셨나요? 코드 또는 주문번호로 서재 연결';
export const BOOKS_CLAIM_MORE = '다른 주문번호나 코드로 서재 연결';
/* 코드는 손님이 받은 이름으로 부른다: 크몽 메시지는 「개인 코드」, 책 부록 2는 「열람 코드」(웹북 입구와 같다) */
export const BOOKS_CLAIM_TABS = Object.freeze([Object.freeze({ id: 'reader', label: '서점 구매 코드' }), Object.freeze({ id: 'order', label: '홈페이지 주문번호' })]);
export const BOOKS_READER_LEAD = '크몽 구매 메시지로 받은 개인 코드를 입력하면 1년 기간이 그대로 적용됩니다. 다른 서점에서 구매해 개인 코드가 없는 분은 책 부록 2의 열람 코드를 넣으시면 됩니다.';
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
/* 판매 페이지 */
export const BOOKS_SALE = 'https://synk.im/ai/book/';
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
const ORDER_ID = /^SYNK-\d{6}-[A-Z0-9]{6}$/;
const DOWNLOAD_TOKEN = /^[A-Za-z0-9_-]{8,400}\.[0-9a-f]{32,128}$/;
const NOTICES = Object.freeze({
  LOADING: '서재를 불러오는 중입니다.',
  OFFLINE: '서재를 불러오지 못했습니다. 인터넷 연결을 확인한 뒤 다시 불러오기를 눌러 주세요.',
  NETWORK: '서버에 닿지 못했습니다. 인터넷 연결을 확인하고 다시 눌러 주세요.',
  LOGIN: '로그인을 확인하지 못했습니다. 창을 닫고 다시 로그인한 뒤 열어 주세요.',
  ACCOUNT_CHANGED: '로그인한 계정이 바뀌었습니다. 이 창을 닫고 다시 열어 주세요.',
  VALUE: '입력한 내용을 확인해 주세요.',
  CODE: '주문번호와 전용 웹북 비밀번호를 확인해 주세요.',
  ALREADY_CLAIMED: '이미 다른 계정 서재에 연결된 주문입니다. hello@synk.im으로 알려 주세요.',
  RATE_LIMITED: '요청이 많습니다. 잠시 뒤 다시 눌러 주세요.',
  BUSY: '앞서 누른 일이 아직 끝나지 않았습니다. 잠시 기다려 주세요.',
  CLOSED: '이 창에서는 서재를 열 수 없습니다.',
  COPIED: '전용 웹북 비밀번호를 복사했습니다.',
  COPY_FAILED: '복사하지 못했습니다. 비밀번호를 직접 골라 복사해 주세요.',
  NO_CODE: '전용 웹북 비밀번호는 결제 완료 메일에 있습니다. 메일에서 확인해 주세요.',
  NO_DOWNLOAD: '내려받기 주소를 아직 받지 못했습니다. 창을 닫고 다시 열어 주세요.',
  OPEN_FAILED: '브라우저를 열지 못했습니다. 잠시 뒤 다시 눌러 주세요.',
  CLAIMED: '서재에 연결했습니다.',
  // 12-09 서재 고도화(네온 확정 문구)
  READER_CLAIMED: '서재에 연결했습니다. 작업 폴더 11종 바로 설치와 독자 특전 30일이 열렸습니다.',
  READER_CLAIMED_PLAIN: '서재에 연결했습니다. 작업 폴더 11종 바로 설치와 주간 업데이트를 바로 쓸 수 있습니다.',
  READER_SWITCHED: '같은 코드는 한 판본에만 연결됩니다. 선택한 판본으로 바꿨습니다. 남은 기간과 독자 특전은 그대로 유지됩니다.',
  READER_SWITCHED_PLAIN: '같은 코드는 한 판본에만 연결됩니다. 선택한 판본으로 바꿨으며 남은 업데이트 기간은 그대로 유지됩니다.',
  READER_CODE: '입력하신 코드가 맞지 않습니다. 크몽 메시지나 책 부록 2의 영문과 숫자 12자리에 오타가 없는지 다시 확인해 보시기 바랍니다.',
  READER_USED: '이미 다른 계정에 연결된 코드입니다. hello@synk.im으로 알려 주세요.',
  INSTALLED: '작업 폴더 11종을 설치했습니다. 바로 열어 확인해 보세요.',
  INSTALL_CONFLICT: '선택한 폴더에 같은 이름의 파일이 이미 있습니다. 기존 파일을 보호하려고 설치를 멈췄습니다. 빈 폴더를 골라 다시 시도해 주세요.',
  INSTALL_CANCELLED: '폴더 선택을 취소했습니다.',
  INSTALL_WRITE: '선택한 폴더에 파일을 만들지 못했습니다. 쓰기 권한이 있는 다른 폴더를 골라 주세요.',
  RECIPE_SENT: 'AI 직원 입력칸에 이번 주 레시피를 채워 두었습니다.',
  RECIPE_SENT_PAST: 'AI 직원 입력칸에 선택한 주 레시피를 채워 두었습니다.',
  RECIPE_FALLBACK: 'AI 직원을 아직 쓸 수 없어 프롬프트를 클립보드에 복사해 두었습니다.',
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
  VALUE: 'Please check your order details.',
  CODE: 'Please check your order number and live webbook password.',
  ALREADY_CLAIMED: 'This order is already linked to another account. Contact hello@synk.im for help.',
  RATE_LIMITED: 'Too many requests. Please try again in a moment.',
  BUSY: 'A previous action is still running. Please wait a moment.',
  CLOSED: 'Your library cannot be opened from this window.',
  COPIED: 'Live webbook password copied.',
  COPY_FAILED: 'Could not copy automatically. Please select and copy the password manually.',
  NO_CODE: 'Your live webbook password is in your purchase confirmation email.',
  NO_DOWNLOAD: 'Download link is not ready yet. Close this window and reopen it.',
  OPEN_FAILED: 'Could not open your browser. Please try again in a moment.',
  CLAIMED: 'Linked to your library.',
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
const QUIET = Object.freeze(['COPIED', 'CLAIMED', 'READER_CLAIMED', 'READER_CLAIMED_PLAIN', 'READER_SWITCHED', 'READER_SWITCHED_PLAIN', 'INSTALLED', 'INSTALL_CANCELLED', 'RECIPE_SENT', 'RECIPE_SENT_PAST', 'RECIPE_FALLBACK', 'RECIPE_COPIED', 'RECIPE_COPIED_PAST']);
const CODES = Object.freeze({ SIGN_IN_REQUIRED: 'LOGIN', LAUNCHER_ONLY: 'CLOSED', CONFLICT_INSTALL: 'INSTALL_CONFLICT' });
export const booksNotice = (code, lang) => {
  const key = CODES[code] || code;
  if (lang === 'en') return NOTICES_EN[key] || NOTICES_EN.NETWORK;
  return NOTICES[key] || NOTICES.NETWORK;
};
export const won = n => `${Number(n || 0).toLocaleString('ko-KR')}원`;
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
/* 예전에 홈페이지에서 접수한 주문. 결제는 이 창에서 잇지 않는다(한국어판 결제는 크몽에서만 받는다) */
const pendingOf = snap => (Array.isArray(snap?.pendingOrders) ? snap.pendingOrders.filter(o => o && (o.status === 'RESERVED' || o.status === 'PENDING_PAYMENT')) : []);

/* 장면. state는 아래 모델이 가진 값이다 */
export function booksScene(s) {
  const snap = s.snap;
  const busy = s.phase === 'sending', loading = s.phase === 'loading', offline = snap?.offline === true;
  const base = { meta: BOOKS_ENTRY, title: BOOKS_TITLE, cover: BOOKS_COVER, busy, loading, offline, extra: [] };
  // 서버에 닿지 못했으면 연결을 막고 다시 불러오기를 둔다
  const reload = offline && !loading ? [{ id: 'reload', label: '다시 불러오기' }] : [];
  const notice = s.notice ? booksNotice(s.notice) : loading ? NOTICES.LOADING : snap?.offline ? NOTICES.OFFLINE : '';
  const alert = !!s.notice && !QUIET.includes(s.notice);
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
        fields: [{ id: 'readerCode', label: '열람 코드 또는 개인 코드', value: s.readerCode, placeholder: '영문과 숫자를 합친 12자리 코드' }],
        notice, alert, ready, extra: reload, main: { id: 'claim', label: busy ? '연결하고 있습니다' : '서재에 연결하기', busy, off: offline }, alt: { id: 'to-shelf', label: '돌아가기' },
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
      // 예전에 홈페이지에서 산 사람이 서점에서 산 책을 더해도 이 서재에 잇는다
      claimLink: { id: 'open-claim', label: BOOKS_CLAIM_MORE }, alt: { id: 'close', label: '닫기' },
    };
  }
  const pending = pendingOf(snap)[0];
  return {
    ...base, view: 'buy', lead: BOOKS_LEAD_BUY, common: BOOKS_COMMON,
    plans: BOOKS_PLANS.map(p => ({ id: p.id, name: p.name, line: p.line, price: won(p.price) })),
    // 예전에 접수한 주문이 있으면 남아 있다는 것과 물어볼 곳을 알린다
    pending: pending ? booksPendingLine(pending.orderId) : '',
    extra: reload,
    notice, alert, main: { id: 'open-book', label: BOOKS_BUY, busy: false, off: false }, hint: BOOKS_BUY_HINT,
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

/* api: 본체 다리 { snapshot, claimOrder, openLink, claimReaderCode, readUpdates, installKit, openFolder }.
   copy: 글을 클립보드에 넣는 함수(Promise<boolean>). changed: 장면이 바뀌면 부른다.
   runRecipe({ title, prompt }): AI 직원 입력칸에 레시피를 채운다. { ok: true }가 아니면 클립보드로 넘어간다 */
export function createSolioBooks({ api = null, copy = null, changed = () => {}, runRecipe = null } = {}) {
  const fresh = () => ({ phase: 'loading', view: 'shelf', snap: null, notice: '', claimId: '', claimCode: '', code: '', codes: {},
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
    return { ok: v.ok === true, offline: v.offline === true || v.code === 'NETWORK', account: typeof v.account === 'string' ? v.account : null,
      owned: Array.isArray(v.owned) ? v.owned : [], pendingOrders: Array.isArray(v.pendingOrders) ? v.pendingOrders : [],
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
  /* 서재를 다시 읽는다. 이미 보인 계정과 다른 답이 오면 쓰지 않는다. 새로 읽었으면 true */
  async function refresh() {
    if (!open || s.phase === 'sending' || s.phase === 'loading') return false;
    const my = ++turn, before = account(), had = new Set(booksOwned(s.snap).map(o => o.orderId));
    set({ phase: 'loading', notice: '' });
    const snap = await read();
    if (my !== turn || !open) return false;
    if (before && snap.account && snap.account.toLowerCase() !== before.toLowerCase()) { set({ phase: 'ready', notice: 'ACCOUNT_CHANGED' }); return false; }
    if (!snap.ok || snap.offline) {
      // 서재를 아직 못 읽은 화면에서 다시 불러오기면 새 답을 그대로 쓴다. 이미 읽은 뒤라면 읽은 서재를 지킨다
      if (!s.snap || s.snap.offline) { set({ snap, phase: 'ready', notice: !snap.ok && !snap.offline ? String(snap.code || 'NETWORK') : '' }); return false; }
      set({ phase: 'ready', notice: String(snap.offline ? 'NETWORK' : snap.code || 'NETWORK') });
      return false;
    }
    const gainedRow = booksOwned(snap).find(o => !had.has(o.orderId)) || null;
    const prevBook = booksEditions(s.snap).length ? activeOf(s) : null;
    const nextEditions = booksEditions(snap);
    const nextBook = gainedRow && nextEditions.includes(gainedRow.bookId)
      ? gainedRow.bookId
      : (nextEditions.length ? (nextEditions.includes(s.activeBookId) ? s.activeBookId : nextEditions[0]) : null);
    const bookChanged = prevBook !== nextBook;
    if (bookChanged) updTurn += 1;
    const resetUpd = bookChanged ? { updates: { phase: 'idle', weeks: [], index: 0, source: null, code: '' } } : {};
    set({ snap, activeBookId: nextBook, perk: null, perkBookId: null, phase: 'ready', notice: '', ...resetUpd });
    if (bookChanged || s.updates.phase !== 'ready') void loadUpdates();
    return true;
  }
  // 고르기와 글 칸은 서재를 읽는 동안에도 받는다(보내는 동안만 멈춘다). 연결은 읽은 뒤에만 나간다
  const editable = () => open && s.phase !== 'sending';
  // 서버에 닿지 못한 화면에서는 연결을 보내지 않는다(다시 불러오기로 서재를 먼저 읽는다)
  const sendable = () => open && s.phase === 'ready' && s.snap?.offline !== true;
  const offlineStop = () => { if (open && s.phase === 'ready' && s.snap?.offline === true) set({ notice: 'OFFLINE' }); return false; };
  async function link(kind, url) {
    let res = null;
    try { res = typeof api?.openLink === 'function' ? await api.openLink(kind, url) : { ok: false, code: 'CLOSED' }; } catch { res = { ok: false }; }
    if (open && res?.ok !== true) set({ notice: res?.code === 'CLOSED' ? 'CLOSED' : 'OPEN_FAILED' });
    else if (open && s.notice === 'OPEN_FAILED') set({ notice: '' });
    return res?.ok === true;
  }
  async function copyCode() {
    const book = activeOf(s), owned = booksRanked(s.snap, book), code = owned.map(o => o.accessCode).find(Boolean) || s.codes?.[book] || (book === BOOK_ID ? s.code : '');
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
    refresh,
    reload() { if (!open || s.phase === 'sending' || s.phase === 'loading') return Promise.resolve(false); return refresh(); },
    open() { turn += 1; sessionTurn += 1; s = fresh(); open = true; changed(); return load(turn); },
    close() { if (!open) return; open = false; turn += 1; sessionTurn += 1; s = fresh(); changed(); },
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
      set({ view, notice: '', ...(view === 'claim' ? { claimTab: 'reader' } : {}) });
      if (view === 'shelf' && booksOwned(s.snap).length && s.updates.phase === 'idle') void loadUpdates();
    },
    loadUpdates,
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
      if (id === 'reload') return refresh();
      // 판매 페이지는 기본 브라우저로 연다. 서재를 읽는 동안에는 이미 가진 책인지 모르므로 기다린다
      if (id === 'open-book') return s.phase === 'ready' ? link('book', BOOKS_SALE) : false;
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
