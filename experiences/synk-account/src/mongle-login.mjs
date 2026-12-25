// SYNK HANGUL 365(/korean/mongle/)의 SYNK ID 로그인(계정 잇기 설계 D2 · D3, docs/디자인/몽글앱_계정잇기_20261218/README.md).
// WORLD(SYNK LEVEL)에 등록된 OAuth 클라이언트를 /study/처럼 빌리고, 돌아갈 주소는 입력받지 않고 /korean/mongle/로 고정한다.
// 쓰임(intent)은 같은 탭의 PKCE state와 만료 시각에 묶는다(결속과 콜백 셈은 login-intent.mjs). study와 다른 점은 셋이다.
//   - 받은 세션을 받은 시각(at)과 함께 둔다. 앱은 이 시각을 이 기기의 마지막 로그아웃 시각과 견주어 로그아웃 앞의 세션을 버린다(D3 「세션의 나이」).
//   - 콜백이 취소나 오류로 끝나도 쓰임을 지우지 않는다(5-A8). 그 화면의 「SYNK ID로 로그인」과 「연결 다시 확인」이 같은 쓰임을 새 state에 다시
//     묶어 이 앱으로 돌아간다(주소를 비운 뒤의 다시 시작은 client.mjs가 그 문서 동안 기억한다). 다른 로그인의 콜백(state가 다름)이 오면 그때 지운다.
//     콜백이 아닌 주소로 새로 연 화면(같은 탭의 SYNK LEVEL 로그인 등)은 남은 쓰임을 가로채지 않는다(카본 화면 B2).
//   - 이 기기에 「다시 확인」 표시(앱이 로그아웃할 때 적는 localStorage)가 있으면 이 화면의 로그인도 포털의 「SYNK ID로 다시 로그인」 길로 간다
//     (D3). 그 길로 간 쓰임에는 relogin을 적고, 받은 세션에도 relogin을 남긴다. 표시는 앱이 적고, relogin이 붙은 새 세션이 앱으로 돌아온 것을
//     앱이 확인한 뒤에 지운다(5-A8).
import { callbackIntent, fresh, PENDING, read, rememberIntent, settledIntent, shaped } from './login-intent.mjs';

export const MONGLE_INTENT = 'synk.mongle.login.intent';
export const MONGLE_SESSION = 'synk.oauth.session.mongle';
export const MONGLE_HOME = '/korean/mongle/';
export const MONGLE_RELOGIN = 'synk.miri-week.relogin';

// 지금 탭의 WORLD 로그인 요청(beginOAuth가 적은 PKCE 요청)에 이 앱의 쓰임을 묶는다. 앱이 로그인을 시작할 때와 이 화면의 로그인 단추가 부른다.
// relogin: 이 로그인이 포털의 다시 로그인 길로 가는지(「다시 확인」 표시가 있을 때).
export function rememberMongleLogin(storage, { now = Date.now(), relogin = false } = {}) {
  return rememberIntent(storage, MONGLE_INTENT, { now, extra: relogin ? { relogin: true } : {} });
}

// 이 탭의 이 앱 쓰임 → 쓰임이나 null(콜백이 실린 주소에서만)
export const mongleIntent = (input) => callbackIntent({ ...input, key: MONGLE_INTENT });

// 코드를 바꾼 세션을 받은 시각(그리고 다시 로그인 길을 거쳤으면 relogin)과 함께 이 앱의 탭 세션 칸에 두고 쓰임을 지운다 → 돌아갈 주소.
export function finishMongleLogin(storage, session, intent, { now = Date.now() } = {}) {
  const live = settledIntent(storage, MONGLE_INTENT, session, intent);
  storage.setItem(MONGLE_SESSION, JSON.stringify({ ...session, at: now, ...(live.relogin === true ? { relogin: true } : {}) }));
  storage.removeItem(MONGLE_INTENT);
  return MONGLE_HOME;
}

// 이 기기에 「다시 확인」 표시가 있는지(D3). 표시 꼴은 앱의 것 { at }이다. 저장소를 주지 않으면 이 창의 localStorage를 읽는다. 읽지 못하면 없는 것으로 친다.
export function mongleRelogin(local) {
  try {
    const store = local === undefined ? globalThis.localStorage : local;
    const mark = JSON.parse(store?.getItem(MONGLE_RELOGIN) || 'null');
    return Number.isFinite(mark?.at);
  } catch { return false; }
}

// 이 탭이 SYNK HANGUL 365의 로그인 길에 있는지 — 포털이 다시 로그인 안내 글과 승인 카드의 이름을 고를 때 쓴다. WORLD 웹 클라이언트는 SYNK LEVEL도
// 쓰니, 이 탭의 쓰임이 살아 있고 지금 진행 중인 WORLD 로그인 요청(같은 state)에 묶여 있을 때만 그 이름으로 부른다. 쓰임을 남긴 채 같은 탭에서
// SYNK LEVEL 로그인을 새로 시작하면 요청의 state가 바뀌어 이 길이 아니다. clientId를 주면 그 클라이언트의 쓰임이어야 하고, state(포털이 따라갈
// authorize 주소의 state)를 주면 그 주소도 같은 요청이어야 한다(GPT 화면 GC7).
export function mongleTrip(store, clientId = null, now = Date.now(), state = null) {
  const intent = read(store, MONGLE_INTENT), pending = read(store, PENDING);
  return shaped(intent) && fresh(intent.createdAt, now) && pending?.state === intent.state && (clientId === null || intent.clientId === clientId)
    && (state === null || intent.state === state);
}

// 포털의 「SYNK ID로 다시 로그인」 길 — 이 브라우저의 SYNK ID 로그인을 먼저 끊고 authorize 주소로 간다(portal.mjs reauthTarget).
// portalUrl은 공개 설정의 포털 주소다(Workspace 서버가 쓰는 것과 같은 자리). 포털은 다른 인자가 붙은 주소를 받지 않으니 인자와 # 뒤를 비운다.
export function reloginAddress(authorizeHref, portalUrl) {
  const url = new URL(portalUrl);
  url.search = new URLSearchParams({ reauth: '1', next: authorizeHref }).toString();
  url.hash = '';
  return url.href;
}
