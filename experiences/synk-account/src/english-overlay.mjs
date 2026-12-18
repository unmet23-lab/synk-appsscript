// 계정 화면의 영어 판(2026-11-28). 계정 화면에는 언어 틀이 없어서, 화면에 그려진 한국어 글을 사전에 맞는 것만 영어로 바꿔 보인다.
// 범위는 웹 입구 · 내 홈 · SYNK ID 로그인/가입/비밀번호 찾기의 첫 화면에 보이는 글이다. 사전에 없는 글(드문 오류 안내 등)은 한국어로 남는다.
// 글만 바꾼다. 주소 · 단추의 동작 · 보내는 값은 건드리지 않고, 사용자가 적은 글(입력 칸 · 이름)은 바꾸지 않는다.
// 언어는 ① 주소의 ?lang=en|ko ② 이 브라우저에 남긴 고름 ③ synk.im 영어 쪽(/en/…)에서 넘어옴 순으로 정하고, 없으면 한국어다.
const KEY = 'synk.account.lang';

export function accountLanguage(win = globalThis) {
  try {
    const asked = new URLSearchParams(win.location?.search || '').get('lang');
    if (asked === 'en' || asked === 'ko') { try { win.localStorage?.setItem(KEY, asked); } catch { /* 저장을 막은 브라우저에서는 이번 화면에만 쓴다 */ } return asked; }
    let saved = null; try { saved = win.localStorage?.getItem(KEY); } catch { saved = null; }
    if (saved === 'en' || saved === 'ko') return saved;
    const from = win.document?.referrer;
    if (from) { const url = new URL(from); if (url.origin === win.location.origin && /^\/en(\/|$)/.test(url.pathname)) { try { win.localStorage?.setItem(KEY, 'en'); } catch { /* 위와 같다 */ } return 'en'; } }
  } catch { /* 주소를 못 읽으면 한국어 */ }
  return 'ko';
}

// 언어 고르기(「한국어 / English」): 지금 주소에 ?lang=만 바꿔 다시 연다. 고름은 이 브라우저에 남아 SYNK ID 화면에도 이어진다.
export function mountLanguageLinks(hosts, { doc = globalThis.document, win = globalThis } = {}) {
  const now = accountLanguage(win);
  for (const host of hosts) {
    if (!host || host.querySelector(':scope > .lang-links')) continue;
    const nav = doc.createElement('nav'); nav.className = 'lang-links'; nav.setAttribute('aria-label', 'Language'); nav.setAttribute('data-keep-language', '');
    for (const [code, label] of [['ko', '한국어'], ['en', 'English']]) {
      // 주소는 누르는 때의 것을 쓴다: 처음 연 뒤 #discover처럼 화면을 옮겨도 보던 화면에서 언어만 바뀐다
      const link = doc.createElement('a'), aim = () => { const url = new URL(win.location.href); url.searchParams.set('lang', code); link.href = url.pathname + url.search + url.hash; };
      aim(); for (const type of ['pointerenter', 'pointerdown', 'focus', 'click']) link.addEventListener(type, aim); win.addEventListener?.('hashchange', aim);
      link.lang = code; link.hreflang = code; link.textContent = label; if (code === now) link.setAttribute('aria-current', 'true');
      nav.append(link);
    }
    host.append(nav);
  }
}

const WORDS = new Map(Object.entries({
  // 머리 막대 · 아래 막대 · 꼬리
  '본문으로 건너뛰기': 'Skip to content', '내 홈': 'Home', '둘러보기': 'Discover', '솔리오': 'Solio', '내 라이브러리': 'My library', '라이브러리': 'Library', '새소식': 'News', '다운로드': 'Downloads', '더 보기': 'More',
  '앱과 콘텐츠 검색': 'Search apps and content', '검색 (Ctrl+K)': 'Search (Ctrl+K)', '검색': 'Search', 'SYNK ID 로그인': 'Sign in', 'SYNK ID 확인': 'Check SYNK ID', '확인 중': 'Checking', '내 SYNK ID': 'My SYNK ID',
  '내 계정': 'My account', '내 계정 메뉴': 'Account menu', '회원 혜택': 'Member benefits', '설정': 'Settings', '플랫폼 설정': 'Platform settings', '도움말': 'Help', 'SYNK ID 관리 ↗': 'Manage SYNK ID ↗', 'SYNK ID 관리': 'Manage SYNK ID',
  '웹': 'Web', '같은 SYNK ID로 웹과 PC 앱에서 써요': 'One SYNK ID for the web and the PC app', 'SYNK 플랫폼 홈': 'SYNK Platform home', '플랫폼 메뉴': 'Platform menu', '플랫폼 메뉴(아래)': 'Platform menu (bottom)', 'SYNK 플랫폼': 'SYNK Platform',
  // 계정 라이브러리 띠
  '계정 라이브러리': 'Account library', '계정 라이브러리 연결': 'Connect account library', 'SYNK ID로 로그인': 'Sign in with SYNK ID', 'SYNK ID로 로그인했어요': 'Signed in with SYNK ID',
  '로그인하면 즐겨찾기와 할 일 메모를 계정에 저장해 다른 기기에서도 봐요.': 'Sign in to keep favorites and to-do notes in your account and see them on other devices.',
  '「계정 라이브러리 연결」을 누르면 즐겨찾기와 할 일 메모를 계정에 저장해 다른 기기에서도 봐요.': 'Connect the account library to keep favorites and to-do notes in your account and see them on other devices.',
  // 내 홈 카드 한 벌
  '맨 앞 장이 지금 열 곳이에요. 다른 장을 누르면 앞으로 와요.': 'The front card is where you go next. Tap another card to bring it forward.', '내가 가는 곳': 'My places', '홈에 고정했어요. 내 홈 카드에 나와요.': 'Pinned. It shows on your Home cards.',
  '로그인 상태를 확인하고 있어요.': 'Checking your sign-in.', '로그인 상태를 못 불러왔어요': 'Could not load your sign-in', '다시 시도': 'Try again',
  '· 업무': '· Work', '· 한국 유학 준비': '· Study in Korea', '· 한국어 학습': '· Learn Korean', '· 업무 · 대화': '· Work and chat', '· 회원 혜택': '· Member benefit', '· Workspace · PULSE': '· Workspace · PULSE',
  'PC 앱 · 웹': 'PC app · Web', '웹에서 열림': 'Opens on the web', '휴대폰': 'Phone', '설치됨': 'Installed', '설치 안 됨': 'Not installed', '웹 · PC 앱': 'Web · PC app', '배정됨': 'Assigned', '회사 공간': 'Company space',
  'AI 1인기업을 위한 통합 업무 앱': 'The all-in-one work app for a one-person AI business', '혼자 하는 사업에 필요한 도구를 한곳에 모아요.': 'The tools a solo business needs, in one place.', '솔리오 보기 →': 'See Solio →', '솔리오 소개': 'About Solio',
  '대학 비교부터 서류, 입학 면접까지 챙기는 한국 유학 준비 앱': 'Compare universities, prepare documents and practice the admission interview for studying in Korea.', 'PATH 열기 ↗': 'Open PATH ↗', 'SYNK PATH 소개': 'About SYNK PATH',
  'SYNK LEVEL은 휴대폰에서': 'SYNK LEVEL runs on your phone', '한국어 공부 앱 SYNK LEVEL은 설치 없이 휴대폰 브라우저에서 열려요.': 'SYNK LEVEL, the Korean learning app, opens in your phone browser with nothing to install.',
  '휴대폰 카메라로 QR을 찍으면 바로 시작해요.': 'Scan the QR code with your phone camera to start.', '주소': 'Address', '이 브라우저로 열기': 'Open in this browser', 'synk.im/world로 가는 QR 코드': 'QR code to synk.im/world',
  '여는 중…': 'Opening…', '다시 열기 ↗': 'Open again ↗', '앱 열기 ↗': 'Open app ↗', '웹에서 열기 ↗': 'Open on the web ↗',
  // 웹 입구
  'SYNK 시작': 'Start SYNK', '첫 화면': 'Back', 'SYNK에 입장': 'Enter SYNK', 'Google로 계속': 'Continue with Google', 'Google 또는 이메일로 로그인': 'Sign in with Google or email', '이메일로 계속': 'Continue with email',
  '초대코드로 입장': 'Enter with an invite code', '회원가입': 'Sign up', '로그인 없이 둘러보기': 'Look around without signing in', '다른 입장 방법': 'Other ways in',
  '초대코드 또는 초대 링크': 'Invite code or invite link', '코드로 입장': 'Enter with code', '전달받은 코드 또는 링크 입력': 'Enter the code or link you received', '전달받은 초대코드나 초대 링크를 입력해 주세요.': 'Enter the invite code or invite link you received.',
  '시작할 서비스 선택': 'Choose where to start', 'AI 강의': 'AI courses', '한국어 학습과 게임, TOPIK 연습': 'Korean lessons, games and TOPIK practice', '한국 유학 준비': 'Study in Korea', '플랫폼 홈으로 가기': 'Go to Platform home', '닫기': 'Close',
  '새로 로그인': 'Sign in again', '다른 계정으로 로그인': 'Use another account', '로그인 취소': 'Cancel sign-in', '저장된 로그인 다시 확인': 'Check saved sign-in again',
  '입장 방법': 'Ways in', '초대코드': 'Invite code', 'Google 계정으로 바로 들어가요.': 'Go straight in with your Google account.', 'Google이나 이메일로 들어가요.': 'Go in with Google or email.', '이메일과 비밀번호는 다음 화면에서 적어요.': 'You enter your email and password on the next screen.', '받은 초대코드나 링크로 들어가요.': 'Go in with the invite code or link you received.',
  '로그인을 확인하고 있어요.': 'Checking your sign-in.', '들어가고 있어요.': 'Going in.', '어서 오세요.': 'Welcome.', '내 홈으로 가요.': 'Taking you home.', '로그인 설정 확인 필요': 'Sign-in setup needed',
  // SYNK ID 양식
  'SYNK ID 처음 화면': 'SYNK ID start', '이메일로 로그인해요.': 'Sign in with email.', '이메일과 비밀번호로 로그인해요. 처음이면 아래 「가입하기」를 눌러 주세요.': 'Sign in with your email and password. New here? Choose “Sign up” below.',
  'Google로 로그인': 'Sign in with Google', '이메일로 로그인': 'Sign in with email', '지금은 Google 로그인을 쓸 수 없어요. 이메일로 로그인해 주세요.': 'Google sign-in is not available right now. Please sign in with email.',
  '이메일': 'Email', '비밀번호': 'Password', '보기': 'Show', '가리기': 'Hide', '비밀번호 보기': 'Show password', '비밀번호를 잊었어요': 'Forgot password', '로그인': 'Sign in', '처음이세요?': 'New here?', '가입하기': 'Sign up',
  'SYNK 홈': 'SYNK home', '개인정보 처리 안내': 'Privacy notice', '문의 hello@synk.im': 'Contact hello@synk.im', '로그인 방법': 'Sign-in method', '가입 방법': 'Sign-up method', '최근 사용': 'Last used',
  '이메일로 가입해요.': 'Sign up with email.', '이메일과 비밀번호로 가입해요. 비밀번호는 8자 이상이에요.': 'Sign up with your email and a password of at least 8 characters.', 'Google로 가입': 'Sign up with Google', '이메일로 가입': 'Sign up with email',
  '지금은 Google로 가입할 수 없어요. 이메일로 가입해 주세요.': 'Google sign-up is not available right now. Please sign up with email.', '만 14세 이상이에요': 'I am 14 or older', '(필수)': '(required)', '(선택)': '(optional)',
  '학습 기록을 계정에 저장할게요': 'Save my learning records to my account', '선택하면 연습 기록·도움 방식·화면 설정·게임 난도를 계정에 저장해요. 언제든 저장을 끄거나 삭제를 요청할 수 있어요.': 'If you choose this, practice records, help style, display settings and game difficulty are saved to your account. You can turn it off or ask for deletion at any time.',
  '학습 기록 저장 안내': 'About saving learning records',
  '저장하면 연습 기록, 직접 고른 도움 방식과 화면 설정, 게임마다 맞춰진 난도가 계정에 남아 어느 기기와 SYNK 앱에서든 이어져요. 나이·성별이나 성격은 짐작해 저장하지 않아요. 계정 화면에서 언제든 끄고, 내려받고, 삭제를 요청할 수 있어요.': 'When saved, your practice records, the help style and display settings you chose, and the difficulty tuned for each game stay in your account and carry over to any device and SYNK app. We do not guess or store your age, gender or personality. You can turn it off, download it or ask for deletion from the account screen at any time.',
  '가입하면 이메일과 비밀번호(암호화해 보관)를 로그인과 SYNK 서비스 제공에 쓰고, 계정 삭제 요청을 처리할 때까지 보관해요. 자세한 내용은': 'When you sign up, your email and password (stored encrypted) are used for sign-in and SYNK services and kept until your account deletion request is handled. See the',
  '에 있어요.': ' for details.', '이미 계정이 있나요?': 'Already have an account?', '로그인하기': 'Sign in',
  '비밀번호를 다시 정해요.': 'Reset your password.', '가입한 이메일로 새 비밀번호를 정하는 링크를 보내 드려요. Google로 가입했다면 비밀번호가 필요 없어요 — 아래 「로그인하기」로 돌아가 「Google로 로그인」을 눌러 주세요.': 'We will send a link to set a new password to the email you signed up with. If you signed up with Google you do not need a password — go back to “Sign in” below and choose “Sign in with Google”.',
  '재설정 메일 보내기': 'Send reset email', '비밀번호가 생각났나요?': 'Remembered your password?',
  // 제품 연결 화면
  'SYNK ID로 로그인하고 기록을 이어 가요.': 'Sign in with SYNK ID and pick up where you left off.', '로그인하면 내 소속과 이용 권한, 로그인한 기기를 볼 수 있어요.': 'Sign in to see your membership, access and signed-in devices.',
  'SYNK ID로 로그인하면 이 화면으로 돌아와요.': 'After you sign in with SYNK ID you come back to this screen.', '기본 학습': 'Basic learning', 'SYNK LEVEL로 돌아가기': 'Back to SYNK LEVEL', '로그인과 학습 기록 연결은 따로 정해요.': 'Sign-in and linking learning records are chosen separately.',
  'SYNK 내 홈': 'SYNK home', 'SYNK ID 로그인 상태': 'SYNK ID sign-in status',
  // SYNK HANGUL 365가 빌린 WORLD 클라이언트의 갈래(계정 잇기 설계 D2 · D3)
  '로그인을 마치면 SYNK HANGUL 365로 돌아가요.': 'When you finish signing in, you go back to SYNK HANGUL 365.',
  'SYNK HANGUL 365로 돌아가려면 SYNK ID로 다시 로그인해 주세요.': 'To go back to SYNK HANGUL 365, sign in with SYNK ID again.',
}));
// 포털의 「SYNK ID로 다시 로그인」 길이 부르는 단추 이름(portal.mjs reauthService)
const REAUTH_BUTTON = { 'SYNK ID로 다시 로그인': 'Sign in again with SYNK ID', 'SYNK ID로 이어서 하기': 'Continue with SYNK ID', 'SYNK ID로 로그인': 'Sign in with SYNK ID' };
const PLACE = { '웹': 'the web', 'PC 앱': 'the PC app' }, THEME = { '낮': 'light', '밤': 'dark', '기기 설정': 'system' };
const RULES = [
  [/^(.+) 님$/, (_, name) => name],
  [/^(.+) · 즐겨찾는 앱$/, (_, state) => `${WORDS.get(state) || state} · Favorite`],
  [/^어서 오세요, (.+)님\.$/, (_, name) => `Welcome, ${name}.`],
  [/^입장 (\d\d\.\d\d)$/, (_, date) => `IN ${date}`],
  [/^(웹|PC 앱)에서 열었어요 · (.+)$/, (_, where, date) => `Opened on ${PLACE[where]} · ${date}`],
  [/^화면 테마: (낮|밤|기기 설정)\. 누르면 (낮|밤|기기 설정)\(으\)로 바꿔요$/, (_, now, next) => `Theme: ${THEME[now]}. Press to switch to ${THEME[next]}`],
  [/^화면 테마: (낮|밤|기기 설정)$/, (_, now) => `Theme: ${THEME[now]}`],
  [/^(.+) · SYNK 플랫폼$/, (_, page) => `${WORDS.get(page) || page} · SYNK Platform`],
  // 포털의 다시 로그인 길 — 앞의 이름은 그 길을 부른 서비스다(Workspace, SYNK HANGUL 365, 등록된 제품 이름)
  [/^(.+)에서 다시 확인을 요청했어요\. SYNK ID로 한 번 더 로그인해 주세요\.$/, (_, name) => `${name} asked to confirm it is you. Sign in with SYNK ID once more.`],
  [/^(.+)에서 다시 확인을 요청했어요\. 로그인 화면으로 옮기고 있어요…$/, (_, name) => `${name} asked to confirm it is you. Taking you to sign-in…`],
  [/^이 브라우저에서 로그아웃하지 못해 다시 로그인을 시작하지 못했어요\. (.+)로 돌아가 「(.+)」(?:을|를) 한 번 더 눌러 주세요\.$/,
    (_, name, button) => `This browser could not sign out, so signing in again did not start. Go back to ${name} and press “${REAUTH_BUTTON[button] || button}” once more.`],
];
const HANGUL = /[가-힣]/, ATTRS = ['aria-label', 'placeholder', 'title', 'alt'];

export function englishFor(text) {
  if (typeof text !== 'string' || !HANGUL.test(text)) return null;
  const core = text.replace(/\s+/g, ' ').trim();
  if (WORDS.has(core)) return WORDS.get(core);
  for (const [pattern, write] of RULES) { const hit = pattern.exec(core); if (hit) return write(...hit); }
  return null;
}

export function startEnglishOverlay(doc = globalThis.document) {
  if (!doc?.body || doc.documentElement.dataset.accountEnglish === 'true') return;
  doc.documentElement.dataset.accountEnglish = 'true'; doc.documentElement.lang = 'en';
  const skip = node => { const el = node.nodeType === 1 ? node : node.parentElement; return !el || !!el.closest('script,style,textarea,[contenteditable="true"],[data-keep-language]'); };
  const text = node => { if (skip(node)) return; const next = englishFor(node.nodeValue); if (next !== null) { const raw = node.nodeValue; node.nodeValue = (/^\s/.test(raw) ? ' ' : '') + next + (/\s$/.test(raw) ? ' ' : ''); } };
  const attrs = el => { if (skip(el)) return; for (const name of ATTRS) { const next = englishFor(el.getAttribute(name)); if (next !== null) el.setAttribute(name, next); } };
  const sweep = root => {
    if (root.nodeType === 3) return text(root);
    if (root.nodeType !== 1) return;
    attrs(root); for (const el of root.querySelectorAll('[aria-label],[placeholder],[title],[alt]')) attrs(el);
    const walker = doc.createTreeWalker(root, 4); for (let node; (node = walker.nextNode());) text(node);
  };
  const title = () => { const next = englishFor(doc.title); if (next !== null) doc.title = next; };
  sweep(doc.body); title();
  new MutationObserver(records => {
    for (const record of records) {
      if (record.type === 'characterData') text(record.target);
      else if (record.type === 'attributes') attrs(record.target);
      else for (const node of record.addedNodes) sweep(node);
    }
    title();
  }).observe(doc.documentElement, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS });
}
