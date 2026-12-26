// 계정 화면이 열릴 말을 정한다. 어느 쪽이든 주소의 ?lang=이 늘 먼저다.
//   accountLanguage  플랫폼 홈과 그 입구(platform.html). 한국어와 영어
//   signInLanguage   SYNK ID 로그인 화면(index.html)과 돌아오는 화면(client.html). 한국어, 영어, 몽골어
import { saidLang } from '../../play-common/me/said.mjs';

const KEY = 'synk.account.lang', TRIP = 'synk.id.lang.v1', PENDING = 'synk.oauth.pending.', REQUEST = 600000, DAY = 86400000;
const SIGN_IN = ['ko', 'en', 'mn'];

// ① 주소의 ?lang=en|ko ② 이 브라우저에 남긴 고름 ③ synk.im 영어 쪽(/en/…)에서 넘어옴 순으로 정하고, 없으면 한국어다.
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

// 로그인 화면에는 말 고르는 단추가 없다. 로그인을 누른 화면의 말을 그대로 잇는다.
//   ① 주소의 ?lang=
//   ② 하고 있던 로그인의 말. 시작한 뒤에 앱에서 말을 바꾸셨으면 바꾸신 말이다. 두 곳에 적혀 있다
//      이 탭의 로그인 요청: core.mjs의 beginOAuth가 로그인을 누른 화면의 말을 적는다. 요청과 함께 10분이면 끝난다
//      TRIP: 이 화면을 열 때마다 그 말을 하루만 적어 둔다. 메일의 확인 링크는 새 탭에서 열려 요청을 볼 수 없다.
//        새로 시작한 다른 로그인이 앞 로그인의 말을 물려받지 않게, 주소의 authorization_id가 같거나 번호 없이 돌아온 주소(BACK)일 때만 믿는다
//   ③ 이 화면들에 남긴 고름, 상자에서 고르신 말, 영어 쪽에서 넘어옴
//   ④ 이 탭에서 하루 안에 하던 로그인의 말(요청이 끝나 주소에서 번호를 지운 화면을 새로 고치신 때), 한국어
// 무엇이 깨져 있어도 던지지 않는다. 말 때문에 로그인이 멈추면 안 된다.
export function signInLanguage(win = globalThis, now = Date.now()) {
  try {
    const params = new URLSearchParams(win.location?.search || ''), id = params.get('authorization_id') ?? '', asked = known(params.get('lang'));
    const local = opened(win, 'localStorage'), said = saidLang(local), begun = lastRequest(opened(win, 'sessionStorage'), now), trip = read(local, TRIP);
    const going = begun && now - begun.at <= REQUEST ? begun : known(trip?.lang) && recent(trip.at, now) && (id ? trip.id === id : cameBack(win, params)) ? trip : null;
    const lang = asked ?? (going ? (said?.at > going.at ? said : going).lang : chosen(win, local, said) ?? begun?.lang ?? 'ko');
    try { local?.setItem(TRIP, JSON.stringify({ lang, at: now, id })); } catch { /* 저장을 막은 브라우저에서는 이 탭에서만 잇는다 */ }
    if (asked === 'ko' || asked === 'en') accountLanguage(win); // 이 둘은 전부터 이 화면들에 남긴 고름으로도 적힌다
    return lang;
  } catch { return 'ko'; }
}

// 한 화면의 말은 한 번만 정한다. 먼저 뜨는 작은 판(early.mjs)과 전체 묶음이 따로 정하면, 그사이 다른 탭에서 말을 바꾸셨을 때 한 화면에 두 말이 섞인다.
const SET = Symbol.for('synk.id.lang');
export const pageLanguage = (win = globalThis) => win[SET] ??= signInLanguage(win);

const known = lang => SIGN_IN.includes(lang) ? lang : null;
const recent = (at, now) => Number.isFinite(at) && at <= now && now - at < DAY;
const opened = (win, name) => { try { return win[name] ?? null; } catch { return null; } }; // 저장을 막은 브라우저는 저장소를 열기만 해도 던진다
const read = (store, key) => { try { return JSON.parse(store?.getItem(key) ?? 'null'); } catch { return null; } };
const BACK = ['code', 'token_hash', 'access_token', 'google_flow', 'sb_flow_id', 'error', 'error_code', 'message']; // 메일의 링크나 Google에서 돌아온 주소에 붙는 것
const cameBack = (win, params) => [params, new URLSearchParams(String(win.location?.hash || '').slice(1))].some(part => BACK.some(name => part.has(name)));
function chosen(win, local, said) {
  let saved = null; try { saved = local?.getItem(KEY); } catch { saved = null; }
  return saved === 'ko' || saved === 'en' ? saved : said?.lang ?? (accountLanguage(win) === 'en' ? 'en' : null);
}
/** 이 탭에서 하루 안에 가장 나중에 시작한 로그인의 말과 그때. 그 요청에 말이 없으면(말을 적지 않던 때의 앱) null */
function lastRequest(store, now) {
  let last = null;
  try {
    for (let i = 0; i < store.length; i++) {
      const key = store.key(i), one = key?.startsWith(PENDING) ? read(store, key) : null;
      if (recent(one?.createdAt, now) && !(last?.createdAt >= one.createdAt)) last = one;
    }
  } catch { return null; }
  return known(last?.lang) ? { lang: last.lang, at: last.createdAt } : null;
}
