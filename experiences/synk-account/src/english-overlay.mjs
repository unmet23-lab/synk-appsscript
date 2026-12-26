// 플랫폼 홈(platform.html)의 영어 판(2026-11-28). 화면에 그려진 한국어 글 가운데 사전에 맞는 것만 영어로 바꿔 보인다(바꾸는 틀은 overlay.mjs).
// 사전에 없는 글(드문 오류 안내 등)은 한국어로 남는다. SYNK ID 로그인 화면의 글은 세 말로 sign-in-words.mjs에 있다.
import { accountLanguage } from './account-language.mjs';
import { startOverlay } from './overlay.mjs';
export { accountLanguage };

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
  // 플랫폼과 로그인 화면이 함께 쓰는 낱말. 영어는 sign-in-words.mjs와 같아야 한다(시험이 견준다). 뒤의 넷은 로그인 화면의 내 계정 구역에서 전부터 영어로 보이던 글이다
  '이메일': 'Email', '보기': 'Show', '로그인': 'Sign in', '로그인하기': 'Sign in', 'SYNK ID 로그인 상태': 'SYNK ID sign-in status',
  '로그인 방법': 'Sign-in method', '비밀번호': 'Password', '재설정 메일 보내기': 'Send reset email', 'SYNK 홈': 'SYNK home',
}));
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
];
const HANGUL = /[가-힣]/;

export function englishFor(text) {
  if (typeof text !== 'string' || !HANGUL.test(text)) return null;
  const core = text.replace(/\s+/g, ' ').trim();
  if (WORDS.has(core)) return WORDS.get(core);
  for (const [pattern, write] of RULES) { const hit = pattern.exec(core); if (hit) return write(...hit); }
  return null;
}

export const startEnglishOverlay = (doc = globalThis.document) => startOverlay({ doc, lang: 'en', find: englishFor });
