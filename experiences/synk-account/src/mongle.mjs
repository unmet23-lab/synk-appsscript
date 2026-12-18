// SYNK HANGUL 365(/korean/mongle/)가 부르는 계정 입구 — dist/mongle.js(계정 잇기 설계 D2 · D3 · D6 · D7,
// docs/디자인/몽글앱_계정잇기_20261218/README.md). 앱은 엔진 로더와 같은 꼴로 `/account/dist/mongle.js`를 절대 주소로 불러
// window.SynkMongleAccount를 쓴다. 이 입구는 공개 설정 읽기, WORLD 클라이언트로 로그인 시작(돌아오는 길은 client.html의 mongle 갈래),
// 탭 세션의 토큰 갱신, 계정 API와 학습 서버를 부르는 클라이언트만 준다. 토큰은 앱이 탭(sessionStorage)에 두고, 이 입구는 저장소를 직접
// 만지지 않는다(로그인 시작이 쓰는 PKCE 요청과 쓰임은 넘겨받은 탭 저장소에 쓴다).
import { readConfig, beginOAuth, tokenRequest } from './core.mjs';
import { createAccountClient } from './generated/account-client.cjs';
import { MONGLE_HOME, MONGLE_RELOGIN, MONGLE_SESSION, mongleRelogin, rememberMongleLogin, reloginAddress } from './mongle-login.mjs';

// 앱이 계정 API와 학습 서버에 싣는 판(learningSync의 minAppVersion 0.2.0 이상, D2).
export const MONGLE_APP_VERSION = '0.2.0';

// 공개 설정(/account/config.json) → readConfig의 설정. 설정이 없거나 WORLD 클라이언트가 없으면 null(앱은 손님으로만 쓴다).
export async function loadConfig({ fetcher = globalThis.fetch, base = globalThis.location?.href } = {}) {
  let raw = null;
  try {
    const response = await fetcher(new URL('/account/config.json', base), { cache: 'no-store', credentials: 'omit' });
    raw = response.ok ? await response.json() : null;
  } catch { return null; }
  let config;
  try { config = readConfig(raw || { version: 1 }, base); } catch { return null; }
  const world = config.clients.world;
  return config.configured && world?.clientId && world.redirectUri ? config : null;
}

// 로그인 시작 → 갈 주소. 이 탭의 WORLD 로그인 요청에 이 앱의 쓰임을 묶고, 이 기기에 「다시 확인」 표시가 있으면 포털의 다시 로그인 길로 간다(D3).
// storage: 이 탭의 sessionStorage, local: 이 기기의 localStorage(주지 않으면 창의 것을 읽는다).
export async function startMongleLogin({ config, storage, local }) {
  const destination = await beginOAuth({ config, product: 'world', storage });
  const relogin = mongleRelogin(local);
  rememberMongleLogin(storage, { relogin });
  return relogin ? reloginAddress(destination, config.portalUrl) : destination;
}

// 탭 세션의 토큰 갱신 → 새 세션. 받은 시각(at)과 다시 로그인 표시(relogin)는 처음 받은 세션의 것을 그대로 둔다(D3 「세션의 나이」는 로그인한 때를 본다).
export async function refreshMongleSession(config, session, fetcher) {
  if (!session?.refresh_token) throw Object.assign(new Error('다시 로그인해 주세요.'), { code: 'AUTH_REQUIRED' });
  const renewed = await tokenRequest(config, { grant_type: 'refresh_token', client_id: config.clients.world.clientId, refresh_token: session.refresh_token }, fetcher);
  return { ...renewed, refresh_token: renewed.refresh_token || session.refresh_token, at: session.at, ...(session.relogin === true ? { relogin: true } : {}) };
}

// 계정 API와 학습 서버 클라이언트(제품 값은 WORLD와 같은 world, D2). getAccessToken · refresh · guard는 앱의 것이다.
export function mongleClient(config, { getAccessToken, refresh, guard, fetcher } = {}) {
  return createAccountClient({ url: config.accountApiUrl, anonKey: config.supabasePublishableKey, product: 'world', appVersion: MONGLE_APP_VERSION,
    getAccessToken, refresh, guard, ...(fetcher ? { fetch: fetcher } : {}) });
}

if (typeof window !== 'undefined') {
  window.SynkMongleAccount = Object.freeze({
    MONGLE_APP_VERSION, MONGLE_HOME, MONGLE_RELOGIN, MONGLE_SESSION, loadConfig, mongleClient, refreshMongleSession, startMongleLogin,
  });
}
