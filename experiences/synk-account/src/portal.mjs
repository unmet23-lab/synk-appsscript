import { createAccountClient } from './generated/account-client.cjs';
import { PRODUCTS, authorizationProduct, firstPartyAuthorization, trustedConsentRedirect } from './core.mjs';
import { mongleTrip } from './mongle-login.mjs';
import { createPortalAccount } from './portal-account.mjs';
import { createGoogleAccess } from './google-auth.mjs';
import { createSignupConversion } from './social-signup-conversion.mjs';
import { createPortalSecurity, passwordProblem, signInMethods } from './portal-security.mjs';
import { readRecentLogin, writeRecentLogin, forgetRecentLogin, recentMethodName } from './recent-login.mjs';
import { written } from './overlay.mjs';
import {
  PLATFORM_LOGIN_INTENT,
  PLATFORM_LOGIN_TTL_MS,
  PLATFORM_RESUME_METHOD,
  buildPlatformCancelUrl,
  clearPlatformAutoLoginPause,
  markPlatformResumeAccountSwitch,
  matchPlatformPreauthorizedRedirect,
  matchPlatformAuthorizationDetails,
  pausePlatformAutoLogin,
  readBoundPlatformLoginIntent,
  resolvePlatformPortalEntryHint,
} from './platform-login-return.mjs';
import { createPortalOrb } from '../../../desktop/renderer/portal-orb.mjs';
const $ = id => document.getElementById(id);
// PATH's fixed public entrance: a plain page link that starts a new connection there, never a callback.
const PATH_ENTRY = 'https://synk.im/path/app/', PATH_HINT_WINDOW = 7200000;
// Only the observed "app request is gone" answer gets the restart card; every other failure keeps its own notice.
const staleAuthorization = error => error?.status === 404 && error?.code === 'oauth_authorization_not_found';
// RFC 8252 §8.6: an app's address on this device (loopback or any non-web scheme) could be answered by another
// program on the device, so a sign-in that ends there is handed over only after the person's click.
// An address that cannot be read counts as one of these.
const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);
// A SYNK PC app's own sign-in address (desktop/src/auth-config.cjs) closes five minutes after the app opened this
// sign-in (auth-service.cjs loginTimeoutMs). 30 seconds before that its card gives way to the restart card, so no press lands on a closed address.
// Other addresses on this device (local preview pages) keep no such clock.
const DEVICE_WAIT = 270000, CONNECT_SEEN_KEY = 'synk.id.connect-seen.v1', CONNECT_SEEN_KEPT = 4, CONNECT_SEEN_AGE = 3600000;
const pcAppCallback = value => {
  try { const url = new URL(value), [, synk, oauth, app, callback, ...rest] = url.pathname.split('/');return url.protocol === 'http:' && url.hostname === '127.0.0.1' && synk === 'synk' && oauth === 'oauth' && /^[a-z][a-z0-9-]*$/.test(app || '') && callback === 'callback' && !rest.length; } catch { return false; }
};
function deviceDestination(value) {
  try { const url = new URL(value);return !['http:', 'https:'].includes(url.protocol) || LOOPBACK_HOSTS.has(url.hostname); } catch { return true; }
}
// The registered product whose arrival address this is (an earlier-approved request carries only that address).
function destinationProduct(value, config) {
  const clients = [...Object.entries(config.clients).map(([product, client]) => ({ product, clientId: client.clientId })), ...config.authorizationClients.map(client => ({ product: client.product, clientId: client.clientId }))];
  return clients.find(({ clientId }) => { if (!clientId) return false;try { trustedConsentRedirect(value, config, clientId);return true; } catch { return false; } })?.product || null;
}
const NATIVE_CONSENT_NOTE = '이 PC에서 방금 SYNK 앱을 열었거나 로그인을 시작했을 때만 「연결하기」를 눌러 주세요. 그런 적이 없다면 「취소」를 눌러 주세요.';
const WEB_PLATFORM_CONSENT_NOTE = '방금 웹에서 SYNK 로그인을 시작했어요. 지금 로그인된 계정으로 계속할지 확인해 주세요. 다른 계정으로 들어가려면 「다른 계정으로 로그인」을 눌러 주세요.';
const WEB_PLATFORM_FALLBACK_NOTE = '방금 웹에서 SYNK 로그인을 시작했어요. 지금 로그인된 계정으로 계속할지 확인하고 「연결하기」나 「취소」를 눌러 주세요.';
const WEB_PLATFORM_CONSENT_NOTICE = '로그인한 계정을 확인하고 「연결하기」, 「취소」, 「다른 계정으로 로그인」 가운데 하나를 눌러 주세요.';
const WEB_PLATFORM_SWITCH_RETRY_TEXT = '이 브라우저에서 로그아웃하지 못해 다른 계정으로 바꾸지 않았어요. 「다른 계정으로 로그인」을 다시 눌러 시도해 주세요.';
const WEB_PLATFORM_SWITCH_TIMEOUT_TEXT = '이 브라우저에서 로그아웃이 끝났는지 계속 확인하고 있어요. 확인이 끝나면 플랫폼으로 돌아가요.';
const WEB_PLATFORM_SWITCH_UNCERTAIN_TEXT = '이 브라우저에서 로그아웃됐는지 아직 확인하지 못했어요. 「다른 계정으로 로그인」을 눌러 다시 확인해 주세요.';
const WEB_PLATFORM_SWITCH_FALLBACK_TEXT = '이 브라우저에서 로그아웃했어요. 플랫폼으로 돌아가 로그인 방법을 다시 골라 주세요.';
const WEB_PLATFORM_SWITCH_EXPIRED_CANCEL_TEXT = '연결 요청 시간이 지났어요. 플랫폼으로 돌아가 로그인 방법을 다시 골라 주세요.';
const SIGNUP_CONFIRM_KEY = 'synk.id.signup-confirm.v1', SIGNUP_CONFIRM_TTL = 600000;
// Workspace's 「SYNK ID로 다시 로그인」 (관리자 직접 부여 설계 2절 「최근 대화형 로그인 15분」): its server sends the browser to
// ?reauth=1&next=<authorize address>. The central counts only a real sign-in, and Auth's authorize hands this page nothing but an
// authorization_id, so this page signs this browser out first and follows next only when it is Workspace's own authorize request.
// SYNK HANGUL 365 borrows the WORLD web client and takes the same trip after a sign-out on its device (계정 잇기 설계 D3), so a WORLD
// request to a registered web address is followed too. The trip opens nothing new: it only signs this browser out before sign-in.
export const REAUTH_KEY = 'synk.id.reauth.v1', REAUTH_TTL = 300000, ADMIN_REAUTH_MARK_WAIT = 4000;
const REAUTH_FIELDS = new Set(['client_id', 'redirect_uri', 'response_type', 'state', 'code_challenge', 'code_challenge_method', 'scope']);
const REAUTH_PRODUCTS = new Set(['messenger', 'world']);
// The service that asked, for its lines: Workspace, or SYNK HANGUL 365 when this tab is on that app's sign-in trip (its intent names
// the client and, given the state of the authorize address being followed, that very request). Any other WORLD request is named as
// the registered product.
export function reauthService(clientId, config, store, now = Date.now(), state = null) {
  const product = authorizationProduct(clientId, config);
  if (product === 'messenger') return { name: 'Workspace', button: '「SYNK ID로 다시 로그인」을' };
  if (product === 'world' && mongleTrip(store, clientId, now, state)) return { name: 'SYNK HANGUL 365', button: '「SYNK ID로 이어서 하기」를' };
  return { name: PRODUCTS[product] || 'SYNK 서비스', button: '「SYNK ID로 로그인」을' };
}
const reauthLine = ({ name }) => `${name}에서 다시 확인을 요청했어요. SYNK ID로 한 번 더 로그인해 주세요.`;
const reauthLeavingText = ({ name }) => `${name}에서 다시 확인을 요청했어요. 로그인 화면으로 옮기고 있어요…`;
const REAUTH_REFUSED_TEXT = '이 다시 로그인 요청이 등록된 SYNK 서비스에서 왔는지 확인하지 못해 따르지 않았어요. 사용하던 화면에서 다시 시작해 주세요.';
const reauthSignoutText = ({ name, button }) => `이 브라우저에서 로그아웃하지 못해 다시 로그인을 시작하지 못했어요. ${name}로 돌아가 ${button} 한 번 더 눌러 주세요.`;
// The authorize address to leave for, or null. next was decoded once (by URLSearchParams) and is never decoded again: a doubly encoded,
// relative or javascript: value is not an https address of this project's Auth.
export function reauthTarget(value, config) {
  try {
    if (typeof value !== 'string' || !value || /[#\\\s\u0000-\u001f\u007f]/.test(value)) return null;
    const url = new URL(value), params = url.searchParams, one = key => params.getAll(key).length === 1 ? params.get(key) : null;
    if (url.protocol !== 'https:' || url.username || url.password || url.hash || url.origin !== new URL(config.supabaseUrl).origin || url.pathname !== '/auth/v1/oauth/authorize') return null;
    if ([...params.keys()].some(key => !REAUTH_FIELDS.has(key) || params.getAll(key).length !== 1)) return null;
    const clientId = one('client_id'), scopes = (one('scope') || '').split(' ');
    if (!clientId || !REAUTH_PRODUCTS.has(authorizationProduct(clientId, config)) || one('response_type') !== 'code' || !one('state') || !one('code_challenge') || one('code_challenge_method') !== 'S256') return null;
    if (!scopes.includes('openid') || new Set(scopes).size !== scopes.length || scopes.some(scope => !['openid', 'email', 'profile'].includes(scope))) return null;
    // Exactly one of the addresses registered for this client, as the consent card will check after sign-in, and only a web one:
    // an address on this device (a local company server or the PC app) is never the end of this trip.
    const destination = trustedConsentRedirect(one('redirect_uri'), config, clientId);
    if (new URL(destination).protocol !== 'https:' || deviceDestination(destination)) return null;
    const registered = [...Object.values(config.clients || {}), ...(config.authorizationClients || [])].filter(client => client.clientId === clientId).flatMap(client => [client.redirectUri, ...(client.redirectUris || [])]).filter(Boolean);
    return registered.some(uri => new URL(uri).href === destination) ? Object.freeze({ href: url.href, clientId }) : null;
  } catch { return null; }
}
// True once this browser holds no SYNK ID session. A session that cannot be confirmed gone counts as still there: following next with it
// would approve with the old sign-in, and Workspace would send the browser straight back here.
async function signedOutForReauth(sdk, clock) {
  const within = promise => { let timer;return Promise.race([promise, new Promise((_, reject) => { timer = clock.setTimeout(() => reject(new Error('timeout')), 12000); })]).finally(() => clock.clearTimeout(timer)); };
  const remains = async () => { try { const result = await within(Promise.resolve().then(() => sdk.auth.getSession()));return !!result?.error || !!result?.data?.session; } catch { return true; } };
  if (!await remains()) return true;
  try { await within(Promise.resolve().then(() => sdk.auth.signOut({ scope: 'local' }))); } catch { /* the check below decides */ }
  return !await remains();
}
// The mark the trip leaves in this tab. Auth sends the browser from next straight back here, so the first app request that arrives is the
// one the trip started: the mark binds to it, a reload or a Google round trip of that request still finds it, and any other request drops it.
// Before sign-in this page cannot read which app a request is for (Auth tells only a signed-in account), so binding stands in for the client.
export function takeReauthMark(store, authorizationId, now) {
  if (!store || typeof authorizationId !== 'string' || !authorizationId) return null;
  let mark;
  try { const raw = store.getItem(REAUTH_KEY);if (raw === null) return null;mark = JSON.parse(raw); } catch { mark = null; }
  const live = !!mark && mark.v === 1 && typeof mark.clientId === 'string' && !!mark.clientId && Number.isFinite(mark.until) && mark.until > now && mark.until - now <= REAUTH_TTL
    && (mark.authorizationId === null || mark.authorizationId === authorizationId);
  try {
    if (!live) store.removeItem(REAUTH_KEY);
    else if (mark.authorizationId === null) store.setItem(REAUTH_KEY, JSON.stringify({ ...mark, authorizationId }));
  } catch { /* the line is a courtesy */ }
  return live ? Object.freeze({ clientId: mark.clientId, until: mark.until }) : null;
}
function isRegisteredPlatformCallbackTarget(value, config) {
  const redirectUri = config?.clients?.platform?.redirectUri;
  if (typeof redirectUri !== 'string' || !redirectUri || typeof value !== 'string' || !value) return false;
  try {
    const expected = new URL(redirectUri), actual = new URL(value);
    return actual.origin === expected.origin && actual.pathname === expected.pathname
      && expected.searchParams.get('product') === 'platform'
      && actual.searchParams.getAll('product').length === 1
      && actual.searchParams.get('product') === 'platform';
  } catch { return false; }
}
function hasStoredPlatformIntentRecord(store) {
  if (!store || typeof store.getItem !== 'function') return false;
  try { return store.getItem(PLATFORM_LOGIN_INTENT) !== null; } catch { return false; }
}
const normalizeEmail = value => typeof value === 'string' ? value.trim().toLowerCase() : '';
function makeSignupSalt() {
  if (globalThis.crypto?.getRandomValues) {
    const bytes = new Uint8Array(16);globalThis.crypto.getRandomValues(bytes);
    return Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}
async function digestSignupEmail(salt, email) {
  const input = `${salt}:${email}`;
  if (globalThis.crypto?.subtle && typeof TextEncoder === 'function') {
    try {
      const bytes = new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(input)));
      return Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
    } catch { /* fallback below */ }
  }
  let h1 = 0x811c9dc5, h2 = 0x01000193;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ (ch + i), 0x85ebca6b) >>> 0;
  }
  return `${h1.toString(16).padStart(8, '0')}${h2.toString(16).padStart(8, '0')}`;
}
const AUTH_LABELS = { login: '로그인', signup: '가입하기', recover: '재설정 메일 보내기', reset: '새 비밀번호 저장', 'email-change': '이메일 변경 확인하기' };
// After a mail went out, the same button sends it again for the same address.
const RESEND_LABELS = { recover: '메일 다시 보내기' };
const RATE_ACTIONS = { login: '로그인', signup: '가입 메일', recover: '비밀번호 재설정 메일', reset: '비밀번호 변경', 'email-change': '이메일 변경 확인', consent: '계정 연결', resend: '확인 메일' };
// The words above the form for each step; the login step greets a returning browser differently. A returning browser
// gets the heading only: the line under it already says which way it was (A 한 칸, 2026-11-11 — one sentence, not four layers).
const MODE_COPY = {
  login: ['로그인 방법을 골라 주세요.', '가입할 때 쓴 방법 그대로 로그인해요.'],
  'login-no-google': ['이메일로 로그인해요.', '이메일과 비밀번호로 로그인해요. 처음이면 아래 「가입하기」를 눌러 주세요.'],
  recent: ['다시 오셨네요.', ''],
  signup: ['가입 방법을 골라 주세요.', 'Google로 가입하면 비밀번호를 따로 만들지 않아요. 이메일로 가입하면 비밀번호(8자 이상)를 직접 정해요.'],
  'signup-no-google': ['이메일로 가입해요.', '이메일과 비밀번호로 가입해요. 비밀번호는 8자 이상이에요.'],
  recover: ['비밀번호를 다시 정해요.', '가입한 이메일로 새 비밀번호를 정하는 링크를 보내 드려요. Google로 가입했다면 비밀번호가 필요 없어요 — 아래 「로그인하기」로 돌아가 「Google로 로그인」을 눌러 주세요.'],
};
const PLATFORM_EMAIL_MODE_COPY = {
  login: ['이메일로 로그인해요.', '가입한 이메일과 비밀번호를 입력해 주세요.'],
  signup: ['이메일로 가입해요.', '이메일과 비밀번호(8자 이상)를 입력해 주세요.'],
};
const PLATFORM_RECOVER_COPY = '가입한 이메일로 새 비밀번호를 정하는 링크를 보내 드려요.';
const FOREIGN_PENDING_KEYS = ['world', 'messenger', 'care', 'path', 'path-travel', 'path-app'].map(name => `synk.oauth.pending.${name}`);
// Sign-in and sign-up choose between the same two ways; every other step is an e-mail step.
const CHOICE_MODES = new Set(['login', 'signup']);
const SWITCH_COPY = { login: '처음이세요?', signup: '이미 계정이 있나요?', recover: '비밀번호가 생각났나요?', reset: '' };
const RATE_CODES = new Set(['over_email_send_rate_limit', 'over_sms_send_rate_limit', 'over_request_rate_limit', 'rate_limit_exceeded']);
export function authErrorMessage(error) {
  // Adding a Google that another login owner holds. Auth says which (supabase/auth internal/api/identity.go linkIdentityToUser, read 11-12):
  // 「Identity is already linked to another user」 or, for this account's own Google, 「Identity is already linked」. No wording → another owner.
  // Another owner is often a Google sign-up left unfinished — its own 「기존 SYNK ID로 로그인」 frees it (2026-11-12).
  if (error?.code === 'GOOGLE_CALLBACK_INCOMPLETE' && error.reason === 'identity_already_exists')
    return /\balready linked\b/i.test(error.description || '') && !/\banother\b/i.test(error.description || '') ?'이 Google 계정은 이미 이 SYNK 계정에 연결돼 있어요. 다른 주소의 Google을 더하려면 Google 계정을 고를 때 그 주소를 골라 주세요.'
      : '이 Google 계정은 다른 SYNK 계정이나 끝내지 않은 가입에 묶여 있어요. 끝내지 않은 가입이면 로그아웃하고 그 Google로 로그인해 「기존 SYNK ID로 로그인」을 누른 뒤, 여기서 다시 더해 주세요. 아니면 hello@synk.im으로 문의해 주세요.';
  const messages = {
    // Never says whether the address has an account; it only names the other way in.
    invalid_credentials: '이메일 또는 비밀번호가 맞지 않아요. 다시 입력해 주세요. Google로 가입했다면 「Google로 로그인」을 눌러 주세요.',
    email_not_confirmed: '이메일 확인이 아직 끝나지 않았어요. 받은 메일의 확인 버튼을 누른 뒤 다시 로그인해 주세요. 메일이 없으면 아래 「확인 메일 다시 받기」를 눌러 주세요.',
    weak_password: '비밀번호가 너무 단순해요. 8자 이상으로 영문·숫자·기호를 섞어 주세요.',
    same_password: '현재 비밀번호와 다른 새 비밀번호를 입력해 주세요.',
    email_address_invalid: '이메일 주소 형식이 맞지 않아요. 다시 입력해 주세요.',
    user_already_exists: '이미 가입한 이메일이에요. 아래 「로그인하기」로 돌아가 로그인해 주세요. 비밀번호가 생각나지 않으면 그 화면의 「비밀번호를 잊었어요」를 눌러 주세요.',
    email_exists: '이미 가입한 이메일이에요. 아래 「로그인하기」로 돌아가 로그인해 주세요. 비밀번호가 생각나지 않으면 그 화면의 「비밀번호를 잊었어요」를 눌러 주세요.',
    signup_disabled: '지금은 새 가입을 받지 않아요. 잠시 뒤 다시 시도해 주세요.',
    AUTH_RECOVERY_REQUIRED: '비밀번호 재설정 링크를 먼저 열어 주세요. 새 링크가 필요하면 가입한 이메일로 요청해 주세요.',
    AUTH_RECOVERY_CALLBACK: '이 재설정 링크는 만료됐거나 이 브라우저에서 열 수 없어요. 아래에서 재설정 메일을 다시 요청해 주세요.',
    GOOGLE_CALLBACK_INCOMPLETE: 'Google 로그인을 마치지 못했어요. 취소했다면 원할 때 「Google로 로그인」을 다시 눌러 주세요.',
  };
  if (messages[error?.code]) return messages[error.code];
  if (['otp_expired', 'flow_state_expired', 'flow_state_not_found', 'bad_code_verifier', 'AUTH_CALLBACK_INCOMPLETE'].includes(error?.code))
    return '확인 링크가 만료됐거나 이 브라우저에서 열 수 없어요. 가입을 시작한 브라우저에서 메일을 열어 주세요. 이메일 확인을 이미 마쳤다면 이메일과 비밀번호로 로그인해 주세요.';
  const message = typeof error?.message === 'string' ? error.message : '';
  if (/invalid login credentials/i.test(message)) return messages.invalid_credentials;
  if (/email not confirmed/i.test(message)) return messages.email_not_confirmed;
  if (/fetch|network|timeout|timed out/i.test(message)) return '인터넷 연결이 불안정해 응답을 못 받았어요. 연결되면 다시 시도해 주세요.';
  if (error?.status >= 500) return '계정 서버가 잠시 응답하지 않아요. 잠시 뒤 다시 시도해 주세요.';
  return /[가-힣]/.test(message) ? message : '요청을 마치지 못했어요. 입력 내용을 확인하고 다시 시도해 주세요.';
}
export function cleanAuthCallbackUrl(value) {
  const url = new URL(value);
  for (const key of ['code', 'sb_flow_id', 'error', 'error_code', 'error_description', 'google_flow', 'message']) url.searchParams.delete(key);
  const fragment = new URLSearchParams(url.hash.slice(1));
  if (['error', 'error_code', 'error_description', 'access_token', 'refresh_token', 'message'].some(key => fragment.has(key))) url.hash = '';
  return url.href;
}
export function authRateLimit(error) {
  const message = typeof error?.message === 'string' ? error.message : '';
  const seconds = message.match(/(?:request this after|try again (?:after|in)|retry (?:after|in))\s+(\d+)\s+seconds?\b/i)?.[1];
  if (!RATE_CODES.has(error?.code) && error?.status !== 429 && !/rate.?limit|too many requests/i.test(message)
    && !/for security purposes, you can only request this after \d+ seconds?/i.test(message)) return null;
  const value = error?.retryAfter ?? error?.retry_after ?? seconds;
  const wait = typeof value === 'number' || typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : NaN;
  return { waitSeconds: Number.isSafeInteger(wait) && wait > 0 && wait <= 86400 ? wait : null };
}
export async function mountPortal({ config, sdk, accountFactory = createAccountClient, preview = false, loginSettings = { google: false, phone: false }, googleStorage, deviceWait = DEVICE_WAIT,
  cooldownClock = { now: () => Date.now(), setTimeout: (fn, ms) => setTimeout(fn, ms), clearTimeout: id => clearTimeout(id) } }) {
  let noticeScope = null;
  const signupConversion = preview ? null : createSignupConversion();
  const setText = (node, text) => { if (written(node) !== text) node.textContent = text; };
  // The page line (#notice) and the copy beside a button (feedback) may say the same thing. While that copy shows, the page
  // line is folded (data-folded="true": kept for screen readers, not drawn) and the keyboard goes to the copy — one message, once.
  let renderCopies = () => null;
  const initialHtmlBootMarked = !preview && window.top === window.self && document.documentElement?.dataset?.platformPortalBoot === 'true';
  let currentPlatformStage = 'none', platformOrb = null, platformRedirecting = false, platformAutoApproving = false, platformVisualReleased = false, platformSyncReady = false;
  const disposePlatformOrb = () => {
    if (!platformOrb) return;
    try { platformOrb.dispose(); } catch {}
    platformOrb = null;
  };
  const syncPlatformOrb = stage => {
    if (closed || preview || stage !== 'boot') {
      disposePlatformOrb();
      return;
    }
    const orbHost = $('platform-portal-orb');
    if (!orbHost) return;
    if (!platformOrb) {
      try {
        platformOrb = createPortalOrb(orbHost, {
          documentObj: document,
          windowObj: window,
          getReducedMotion: () => {
            try { return window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches === true; }
            catch { return false; }
          },
        });
      } catch {
        platformOrb = null;
      }
    }
    platformOrb?.setScene?.({ portal: 0, interior: 0, hover: 0, pointerX: 0, pointerY: 0, active: true });
    if (!document.hidden) platformOrb?.resume?.();
  };
  const notice = (text, error = false, reveal = false, kind = error ? 'error' : 'info') => {
    noticeScope = null;const node = $('notice');setText(node, text);node.className = `notice${error ? ' error' : ''}`;node.setAttribute('data-kind', kind);
    if (error || kind === 'error') {
      platformRedirecting = false;
      platformAutoApproving = false;
      if (platformSyncReady && currentPlatformStage === 'boot') syncPlatformVisualContext();
    }
    const copy = renderCopies(), target = copy || node;
    if (reveal) { target.setAttribute('tabindex', '-1');target.focus?.({ preventScroll: true });target.scrollIntoView?.({ block: 'center' }); }
  };
  const clearPlatformBootMark = () => {
    try { delete document.documentElement?.dataset?.platformPortalBoot; } catch {}
  };
  const resetPlatformBodyAttrs = () => {
    platformRedirecting = false;
    platformAutoApproving = false;
    disposePlatformOrb();
    clearPlatformBootMark();
    document.body?.classList?.remove('sid-platform-context');
    if (document.body?.dataset) {
      delete document.body.dataset.platformContext;
      delete document.body.dataset.platformEmailPrimary;
    }
    $('auth-panel')?.removeAttribute?.('data-platform-motion');
    $('consent')?.removeAttribute?.('data-platform-motion');
    if ($('consent-switch')) $('consent-switch').hidden = true;
    if ($('consent-switch-note')) $('consent-switch-note').hidden = true;
  };
  if (preview) { resetPlatformBodyAttrs();$('preview-banner').hidden = false; }
  $('learning-link').href = config.learningUrl;
  if (!config.configured) { resetPlatformBodyAttrs();$('setup').hidden = false;notice('지금은 로그인할 수 없어요. 기본 학습은 로그인 없이 할 수 있어요.');return; }
  // Workspace's 「SYNK ID로 다시 로그인」 (see reauthTarget): leave for its authorize address signed out here, or say on the usual screen why not.
  // Either way reauth and next leave the address bar first. Only a top-level page that carries nothing else follows it.
  let reauthProblem = null;
  if (!preview && new URL(location.href).searchParams.has('reauth')) {
    const entry = new URL(location.href), flags = entry.searchParams.getAll('reauth'), nexts = entry.searchParams.getAll('next');
    entry.searchParams.delete('reauth');entry.searchParams.delete('next');window.history?.replaceState(window.history.state, '', entry.href);
    const target = window.top === window.self && flags.length === 1 && flags[0] === '1' && nexts.length === 1 && !entry.search ? reauthTarget(nexts[0], config) : null;
    if (!target) reauthProblem = REAUTH_REFUSED_TEXT;
    else {
      let tabStore = null;try { tabStore = window.sessionStorage; } catch { /* named as the registered product */ }
      const service = reauthService(target.clientId, config, tabStore, cooldownClock.now(), new URL(target.href).searchParams.get('state'));
      notice(reauthLeavingText(service), false, false, 'pending');
      if (await signedOutForReauth(sdk, cooldownClock)) {
        try { window.sessionStorage?.setItem(REAUTH_KEY, JSON.stringify({ v: 1, clientId: target.clientId, until: cooldownClock.now() + REAUTH_TTL, authorizationId: null })); } catch { /* the line is a courtesy; the trip still goes */ }
        location.replace(target.href);return;
      }
      reauthProblem = reauthSignoutText(service);
    }
  }
  const requestedView = new URL(location.href).searchParams.get('view');
  // ?view=recover is the PC app's 「비밀번호를 잊었어요」 (and any 「비밀번호 찾기」 link): the mail form straight away.
  let mode = requestedView === 'reset' ? 'reset' : requestedView === 'signup' ? 'signup' : requestedView === 'recover' ? 'recover' : 'login', session = null, generation = 0, entryId = 0, authOperation = false, consentOperation = null, view = null, details = null, subject = null, closed = false, initializing = true, authVersion = 0, callbackBlocked = false;
  // A reset mail's token-hash link works in any browser or device. Its one-time token is used only after a
  // tap here, so a mail scanner that opens links cannot use it up. The new-password form opens only after
  // such a link (or the SDK's own PASSWORD_RECOVERY) on this page; a plain signed-in ?view=reset gets the
  // 「로그인과 보안」 card, which asks for the current password.
  const linkParams = new URL(location.href).searchParams;
  let recoveryLink = mode === 'reset' && linkParams.get('type') === 'recovery' && /^[A-Za-z0-9_-]{16,200}$/.test(linkParams.get('token_hash') || '') ? linkParams.get('token_hash') : null;
  // An e-mail-change mail links here the same way (?view=security&token_hash=…&type=email_change), one link per address.
  // A tap confirms that address; once both are confirmed Auth changes the login e-mail and signs this browser in.
  let emailChangeLink = requestedView === 'security' && linkParams.get('type') === 'email_change' && /^[A-Za-z0-9_-]{16,200}$/.test(linkParams.get('token_hash') || '') ? linkParams.get('token_hash') : null;
  if (emailChangeLink) mode = 'email-change';
  // The token stays in memory only: off the address bar, history and anything shared from this page.
  if (linkParams.has('token_hash')) { const clean = new URL(location.href);clean.searchParams.delete('token_hash');clean.searchParams.delete('type');window.history?.replaceState(window.history.state, '', clean.href); }
  // Mails sent before the token-hash link (Auth's own verify link) return here: the first confirmation with only
  // a message (query or fragment), the second with a code for this browser.
  const linkFragment = new URLSearchParams(new URL(location.href).hash.slice(1)), emailChangeHalf = requestedView === 'security' && (linkParams.has('message') || linkFragment.has('message')) && !linkParams.has('code');
  if (emailChangeHalf) { const clean = cleanAuthCallbackUrl(location.href);if (clean !== location.href) window.history?.replaceState(window.history.state, '', clean); }
  let recoveryReady = false, recoveredOver = null, focusSecurity = requestedView === 'security';
  // ?view=recover counts once: until a signed-out page is drawn or the signed-in landing is shown (see enter()).
  let recoverLanding = requestedView === 'recover';
  // ?view=security&focus=password|email|google opens that line of 「로그인과 보안」 (the PC app's three buttons).
  const securitySection = focusSecurity && ['password', 'email', 'google'].includes(linkParams.get('focus')) ? linkParams.get('focus') : null;
  // 「지난번 이 기기 로그인」 (recent-login.mjs): only this browser, never in the synthetic preview.
  let recentStore = null;if (!preview) { try { recentStore = window.localStorage || null; } catch { /* no hint */ } }
  const recentRealm = (() => { try { return new URL(config.portalUrl).pathname; } catch { return undefined; } })();
  const recent = () => readRecentLogin({ storage: recentStore, realm: recentRealm });
  // The way this tab is signing in, set by the step that started it and written once the account is verified.
  let pendingMethod = null, sent = null, googleAvailable = typeof loginSettings?.then === 'function' ? null : !preview && loginSettings?.google === true;
  let landingNotice = emailChangeHalf ? { text: '한 주소의 확인이 끝났어요. 다른 주소로 간 메일의 「변경 확인하기」도 눌러 주세요. 둘 다 누르면 로그인 이메일이 바뀌어요.', error: false } : null;
  if (reauthProblem && !landingNotice) landingNotice = { text: reauthProblem, error: true };
  const resetLinkStep = () => mode === 'reset' && !!recoveryLink && !recoveryReady;
  const emailChangeStep = () => mode === 'email-change' && !!emailChangeLink;
  // After a confirmed reset link a reload keeps the new-password form for ten minutes, for that account only.
  const RECOVERY_KEY = 'synk.id.recovery.v1', RECOVERY_GRACE = 600000;
  let recoveryStorage = null;try { recoveryStorage = window.sessionStorage; } catch { /* The form then needs the link again. */ }
  let pendingGoogleStorage = googleStorage;
  if (pendingGoogleStorage === undefined) { try { pendingGoogleStorage = window.sessionStorage; } catch { /* Google fails closed; email stays usable. */ } }
  const resolvePlatformStore = () => {
    if (pendingGoogleStorage) {
      try { if (pendingGoogleStorage.getItem(PLATFORM_LOGIN_INTENT) !== null) return pendingGoogleStorage; } catch {}
    }
    if (recoveryStorage && recoveryStorage !== pendingGoogleStorage) {
      try { if (recoveryStorage.getItem(PLATFORM_LOGIN_INTENT) !== null) return recoveryStorage; } catch {}
    }
    return pendingGoogleStorage || recoveryStorage || null;
  };
  const rememberRecovery = userId => { try { if (userId) recoveryStorage?.setItem(RECOVERY_KEY, JSON.stringify({ userId, until: Date.now() + RECOVERY_GRACE }));else recoveryStorage?.removeItem(RECOVERY_KEY); } catch { /* best effort */ } };
  const recoveryGrace = userId => { try { const value = JSON.parse(recoveryStorage?.getItem(RECOVERY_KEY) || 'null');return !!userId && value?.userId === userId && Number.isFinite(value.until) && value.until > Date.now(); } catch { return false; } };
  const cooldowns = new Map(), feedbacks = new Map();let cooldownTimer = null, logoutPending = null, signedOutSubject = null;
  let automaticAuthorizationAttempted = false;
  // An app on this device that was approved before: its arrival address, opened only by 「연결하기」.
  let consentTarget = null;
  let platformConsent = null, accountSwitch = null, switchAbandonedSubject = null, abandonedAuthorization = false, switchUiTimer = null;
  const isAuthAbandoned = () => Boolean(abandonedAuthorization || switchAbandonedSubject);
  let freshSessionUserId = null, signupPending = null, userTouchedAuth = false, initialEntrySettled = false, portalEntryHintHandled = false;
  if ($('consent-switch')) $('consent-switch').hidden = true;
  if ($('consent-switch-note')) $('consent-switch-note').hidden = true;
  // The pending end of a PC app's five-minute wait (see armDeviceWait).
  let deviceTimer = null;
  // The verified account whose app request was gone, and whether that request was PATH's.
  let staleRecovery = null;
  let google = null;
  // This copy keeps the instruction beside its button without another live region.
  const feedback = target => { const node = document.createElement('p');node.className = 'notice error';node.hidden = true;node.setAttribute('tabindex', '-1');target.before(node);return node; };
  const authFeedback = feedback($('auth-submit')), consentFeedback = feedback($('approve').closest('.actions'));
  // Draws the copies beside the buttons, then folds the page line while a shown copy says the same words; returns that copy.
  renderCopies = () => {
    for (const [scope, node] of [[mode, authFeedback], ['consent', consentFeedback]]) {
      const record = cooldowns.get(scope), feedback = feedbacks.get(scope);node.hidden = !(record || feedback) || !scopeVisible(scope);
      if (record || feedback) { setText(node, record ? cooldownMessage(scope) : feedback.text);node.setAttribute('data-kind', record ? 'error' : feedback.kind);node.className = `notice${record || feedback.kind === 'error' ? ' error' : ''}`; }
    }
    const page = $('notice'), text = written(page);
    // A copy inside a folded part of the page (the e-mail fields while Google is the way) is not seen, so it does not count.
    const copy = text ? [authFeedback, consentFeedback].find(node => !node.hidden && !node.parentElement?.closest?.('[hidden]') && written(node) === text) || null : null;
    page.setAttribute('data-folded', String(!!copy));
    return copy;
  };
  const remaining = scope => Math.max(0, Math.ceil(((cooldowns.get(scope)?.until || 0) - cooldownClock.now()) / 1000));
  const scopeVisible = scope => scope === 'consent' ? !$('consent').hidden : scope === 'resend' ? !$('auth-panel').hidden && ['login', 'signup'].includes(mode) : !$('auth-panel').hidden && scope === mode;
  const cooldownText = (scope, waiting) => waiting
    ? `${RATE_ACTIONS[scope]} 요청이 잠시 제한됐어요. 버튼의 남은 시간이 지나면 다시 눌러 주세요. 자동으로 다시 보내지 않아요.`
    : '대기 시간이 지났어요. 입력 내용을 확인한 뒤 버튼을 눌러 다시 요청해 주세요. 자동으로 다시 보내지 않아요.';
  const cooldownMessage = scope => { const record = cooldowns.get(scope);return record.until ? cooldownText(scope, remaining(scope) > 0) : record.message; };
  function renderControls() {
    const authSeconds = remaining(mode), consentSeconds = remaining('consent'), callbackWaiting = hadCallback && !initializationFinished, authLocked = isAuthAbandoned();
    $('auth-submit').disabled = authLocked || callbackWaiting || authOperation || authSeconds > 0;
    if ($('email-method')) $('email-method').disabled = authLocked || callbackWaiting || authOperation;
    const resend = sent?.mode === mode && sent.email === $('email').value.trim() ? RESEND_LABELS[mode] : null;
    setText($('auth-submit'), callbackWaiting ? '확인 링크 처리 중…' : authOperation ? '요청을 보내고 있어요…' : authSeconds ? `${authSeconds}초 뒤 다시 요청` : resetLinkStep() ? '링크 확인하고 계속' : resend || AUTH_LABELS[mode]);
    document.querySelectorAll('[data-view]').forEach(button => { button.disabled = authLocked || authOperation; });
    const resendSeconds = remaining('resend');
    if ($('resend-confirm')) { $('resend-confirm').disabled = authLocked || authOperation || resendSeconds > 0;setText($('resend-confirm'), resendSeconds ? `${resendSeconds}초 뒤 다시 요청` : '확인 메일 다시 받기'); }
    $('approve').disabled = !!consentOperation || !!accountSwitch || consentSeconds > 0;
    $('deny').disabled = !!consentOperation || !!accountSwitch?.redirecting || (!accountSwitch && consentSeconds > 0);
    setText($('approve'), consentSeconds ? `${consentSeconds}초 뒤 다시 요청` : '연결하기');
    if ($('consent-switch')) {
      $('consent-switch').disabled = !!consentOperation || !!accountSwitch?.busy || !!accountSwitch?.redirecting || authOperation;
      setText($('consent-switch'), accountSwitch?.redirecting ? '플랫폼으로 이동 중…' : accountSwitch?.busy ? '로그아웃 확인 중…' : '다른 계정으로 로그인');
    }
    renderCopies();
    google?.refreshControls();
  }
  function tickCooldowns() {
    if (cooldownTimer !== null) cooldownClock.clearTimeout(cooldownTimer);cooldownTimer = null;if (closed) return;
    renderControls();
    if (noticeScope && scopeVisible(noticeScope) && cooldowns.has(noticeScope)) { setText($('notice'), cooldownMessage(noticeScope));renderCopies(); }
    if ([...cooldowns.keys()].some(scope => remaining(scope) > 0)) cooldownTimer = cooldownClock.setTimeout(tickCooldowns, 1000);
  }
  function clearCooldowns() { if (cooldownTimer !== null) cooldownClock.clearTimeout(cooldownTimer);cooldownTimer = null;cooldowns.clear();feedbacks.clear();noticeScope = null;authFeedback.hidden = consentFeedback.hidden = true;renderControls(); }
  const bounded = async promise => { let timer;try { return await Promise.race([promise, new Promise((_, reject) => { timer = cooldownClock.setTimeout(() => reject(Object.assign(new Error('연결을 확인하는 데 시간이 걸려요. 페이지를 새로 고친 뒤 다시 시도해 주세요.'), { code: 'AUTH_TIMEOUT' })), 12000); })]); } finally { cooldownClock.clearTimeout(timer); } };
  const report = (error, scope = mode) => {
    if (closed || error?.code === 'ACCOUNT_CHANGED') return;
    const limited = authRateLimit(error);
    // The copy beside the button is drawn first, so the page line folds into it and the keyboard lands there.
    if (!limited) { const text = authErrorMessage(error);feedbacks.set(scope, { text, kind: 'error' });renderControls();notice(text, true, true);return; }
    const message = `${RATE_ACTIONS[scope]} 요청이 잠시 제한됐어요. 서버가 대기 시간을 알려 주지 않았어요. 잠시 후 직접 다시 시도해 주세요.`;
    cooldowns.set(scope, { until: limited.waitSeconds ? cooldownClock.now() + limited.waitSeconds * 1000 : null, message });
    feedbacks.delete(scope);renderControls();notice(cooldownMessage(scope), true, true);noticeScope = scope;
    if (cooldownTimer !== null) cooldownClock.clearTimeout(cooldownTimer);tickCooldowns();
  };
  const authorizationId = new URL(location.href).searchParams.get('authorization_id');
  // Left by the reauth trip in this tab (takeReauthMark): the login step says why it asks again, for that one app request, until sign-in uses it.
  let reauthPrompt = !preview && authorizationId ? takeReauthMark(recoveryStorage, authorizationId, cooldownClock.now()) : null;
  const useReauthPrompt = () => { if (!reauthPrompt) return;reauthPrompt = null;try { recoveryStorage?.removeItem(REAUTH_KEY); } catch { /* it ends in five minutes */ } };
  // Workspace's admin writes count a sign-in only through this note (관리자 직접 부여, Fable 설계 검토 P1-1): once this page's own call is
  // answered with a Workspace (Messenger) app's arrival address, and before going there, the central notes that this signed-in browser
  // approved this request (admin-reauth-mark). The company server claims the note with the code and its verifier after the exchange.
  // Every Messenger approval is noted, with or without the reauth trip. At most four seconds; a slow or failed note never stops the sign-in.
  async function markMessengerApproval() {
    const token = session?.access_token;
    if (preview || !authorizationId || !token) return;
    const abort = typeof AbortController === 'function' ? new AbortController() : null;let timer = null;
    try {
      await Promise.race([
        Promise.resolve().then(() => fetch(`${config.accountApiUrl.replace(/\/$/, '')}/functions/v1/synk-account`, { method: 'POST', signal: abort?.signal, credentials: 'omit', cache: 'no-store',
          headers: { apikey: config.supabasePublishableKey, Authorization: `Bearer ${token}`, 'X-SYNK-Product': 'platform', 'X-SYNK-Contract': '1', 'X-SYNK-App-Version': '0.2.0', 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'admin-reauth-mark', authorizationId }) })).then(response => response.json()),
        new Promise(resolve => { timer = cooldownClock.setTimeout(resolve, ADMIN_REAUTH_MARK_WAIT); }),
      ]);
    } catch { /* the sign-in goes on; Workspace asks again before a write */ }
    finally { if (timer !== null) cooldownClock.clearTimeout(timer);abort?.abort(); }
  }
  function abandonAuthorizationInUrl() {
    abandonedAuthorization = true;
    try {
      const clean = new URL(location.href);
      if (clean.searchParams.has('authorization_id')) {
        clean.searchParams.delete('authorization_id');
        window.history?.replaceState(window.history.state, '', clean.href);
      }
    } catch {}
  }
  function disarmSwitchUiTimer() {
    if (switchUiTimer !== null) cooldownClock.clearTimeout(switchUiTimer);
    switchUiTimer = null;
  }
  // When this browser first saw this app request: the closest known moment the app on this PC started waiting.
  // This tab keeps its own record (a reload and the Google round trip come back to it), and the browser's other tabs
  // read a short list of the last few requests, so a mail link that returns in a new tab keeps the same clock. The
  // earliest time known for this request counts. Only request IDs and times are kept; the list holds four requests
  // and drops the others once they are an hour old. The synthetic preview keeps none.
  let priorSeenRequests = [];
  const requestSeen = (() => {
    const now = cooldownClock.now();if (preview) return now;
    const known = entry => !!entry && typeof entry.id === 'string' && Number.isFinite(entry.at) && entry.at <= now;
    // A storage holds one record (this tab) or a list (other tabs); what cannot be read counts as nothing and is replaced.
    const load = store => { let raw = null, list = [];try { raw = store.getItem(CONNECT_SEEN_KEY);const value = JSON.parse(raw || 'null');list = (Array.isArray(value) ? value : [value]).filter(known); } catch { /* nothing known */ }return { raw, list }; };
    const save = (store, text) => { try { if (text) store.setItem(CONNECT_SEEN_KEY, text);else store.removeItem(CONNECT_SEEN_KEY); } catch { /* the other record still counts */ } };
    const tabStore = recoveryStorage || pendingGoogleStorage;
    const tab = tabStore ? load(tabStore) : { raw: null, list: [] }, shared = recentStore ? load(recentStore) : { raw: null, list: [] };
    priorSeenRequests = [...tab.list, ...shared.list];
    const seen = authorizationId ? Math.min(now, ...priorSeenRequests.filter(entry => entry.id === authorizationId).map(entry => entry.at)) : now;
    if (authorizationId && tabStore) save(tabStore, JSON.stringify({ id: authorizationId, at: seen }));
    if (recentStore) {
      const kept = shared.list.filter(entry => entry.id !== authorizationId && now - entry.at < CONNECT_SEEN_AGE).map(({ id, at }) => ({ id, at }));
      if (authorizationId) kept.push({ id: authorizationId, at: seen });
      // Written only when it changes: a visit with nothing to add or drop leaves the storage alone.
      const next = kept.length ? JSON.stringify(kept.slice(-CONNECT_SEEN_KEPT)) : null;if (next !== shared.raw) save(recentStore, next);
    }
    return seen;
  })();
  const initialUrl = new URL(location.href), initialFragment = new URLSearchParams(initialUrl.hash.slice(1));
  const recoveryRequested = initialUrl.searchParams.get('view') === 'reset';
  const hadCallback = initialUrl.searchParams.has('code') || initialUrl.searchParams.has('error') || initialFragment.has('error') || initialUrl.searchParams.has('google_flow');
  let initializationPromise, initializationFinished = false, callbackError = null, callbackEntryPending = false, startupError = null;
  // Both ways in are the same pair of buttons; the e-mail fields open under them once e-mail is the way — pressed here,
  // used last time on this device, the only way on offer, or the way a mail link just came back by. null follows those.
  let emailPanel = hadCallback && !initialUrl.searchParams.has('google_flow') ? true : null;
  const initialPortalHint = !preview && window.top === window.self ? resolvePlatformPortalEntryHint({
    storage: resolvePlatformStore(),
    config,
    authorizationId,
    requestSeen,
    hadCallback,
    url: initialUrl.href,
    now: cooldownClock.now(),
  }) : null;
  let activePlatformAuthHint = initialPortalHint ? { ...initialPortalHint, expiresAt: initialPortalHint.createdAt + PLATFORM_LOGIN_TTL_MS } : null;
  let emailOpenedByPlatformHint = false, platformAuthExpiryTimer = null, platformMotionToggle = false;
  if (initialPortalHint && !hadCallback && !recoveryLink && !emailChangeLink) {
    if (initialPortalHint.method === 'email' && emailPanel === null) {
      emailPanel = true;
      emailOpenedByPlatformHint = true;
    } else if (initialPortalHint.method === 'signup' && !requestedView) {
      mode = 'signup';
    }
  }
  const emailOpen = () => !CHOICE_MODES.has(mode) || googleAvailable === false || (emailPanel ?? (mode === 'login' && recent()?.method === 'email'));
  google = createGoogleAccess({ config, sdk, enabled: !preview && loginSettings.google, phoneEnabled: !preview && loginSettings.phone, settled: typeof loginSettings?.then !== 'function',
    storage: pendingGoogleStorage, getSession: () => session, generation: () => generation, onUserStart: () => { userTouchedAuth = true; },
    setBusy: value => { authOperation = value;renderControls(); }, hostBusy: () => authOperation || isAuthAbandoned() || hadCallback && !initializationFinished, notice, bounded, authorizationId,
    continuePortal: () => enter(), registrationHeaders: () => signupConversion?.registrationHeaders() || {}, onRegistrationCompleted: result => signupConversion?.googleCompleted(result), endSession: async () => { authOperation = false;await leaveSignUp('가입을 완료하지 않고 이 브라우저에서 로그아웃했어요.'); },
    // 「기존 SYNK ID로 로그인」 on the Google sign-up step: the unfinished sign-up is gone, or its login had already ended — then nobody knows whether
    // it is gone (another tab removed it, or the session simply ran out), so the login screen also names the way back if adding the Google is refused.
    existingAccount: async removed => { authOperation = false;await leaveSignUp(removed ? '이 Google로 시작한 가입을 지웠어요. 기존 SYNK ID로 로그인한 뒤 「로그인과 보안」에서 이 Google을 더해 주세요.'
      : '로그인이 끝나 있어 이 Google로 시작한 가입을 지웠는지 확인하지 못했어요. 기존 SYNK ID로 로그인해 「로그인과 보안」에서 이 Google을 더해 보고, 막히면 이 Google로 다시 로그인해 「기존 SYNK ID로 로그인」을 눌러 주세요.'); } });
  // Leaving the Google sign-up step (「나중에 하기」 · 「기존 SYNK ID로 로그인」): sign out here, then the keyboard goes to what the login screen
  // says — the step that held it is gone (Fable 11-12). Another account or a newer sign-in owns its own notice, so only this one is revealed.
  async function leaveSignUp(text) {
    await logout(text, {}, guarded(generation));
    if (!closed && written($('notice')) === text) notice(text, false, true);
  }
  const security = createPortalSecurity({ config, sdk, bounded, notice, preview, errorMessage: authErrorMessage, rateLimit: authRateLimit,
    setBusy: value => { authOperation = value;renderControls(); }, hostBusy: () => authOperation || hadCallback && !initializationFinished,
    onPasswordChanged: () => tidySessions(generation) });
  // Auth ends every other session when a password changes; the account server's list learns it here.
  async function tidySessions(token) {
    const stale = (view?.sessions?.() || []).filter(row => !row.current && !row.revoked);
    if (preview || !stale.length) return;
    try {
      const check = guarded(token), client = accountFactory({ url: config.accountApiUrl, anonKey: config.supabasePublishableKey, product: 'platform', guard: check, getAccessToken: () => session?.access_token });
      for (const row of stale) { try { await client.revokeSession(row.id);check(); } catch (error) { if (error?.code === 'ACCOUNT_CHANGED') throw error; } }
      await view?.load({ preserveWorld: true });
    } catch { /* The list catches up on the next visit. */ }
  }
  // A used or expired reset link: a signed-in browser gets the card's own reset mail, anyone else the recover form.
  async function recoveryLinkFailed() {
    recoveryLink = null;feedbacks.delete('reset');
    if (session) { mode = 'login';focusSecurity = true;landingNotice = { text: `이 재설정 링크는 이미 썼거나 만료됐어요. 이 브라우저에는 ${session.user?.email || '다른'} 계정이 로그인돼 있어요 — 이 계정이면 아래 「로그인과 보안」에서 재설정 메일을 다시 받고, 다른 계정이면 로그아웃한 뒤 「비밀번호를 잊었어요」로 새 메일을 받아 주세요.`, error: true };await enter();return; }
    setMode('recover');const text = '이 재설정 링크는 이미 썼거나 만료됐어요. 가입한 이메일을 넣으면 새 링크를 보내 드려요.';
    feedbacks.set('recover', { text, kind: 'error' });notice(text, true, true);renderControls();
  }
  // A used or expired e-mail-change link: the same link tapped twice also ends here, so the other mail comes first.
  async function emailChangeLinkFailed() {
    emailChangeLink = null;feedbacks.delete('email-change');mode = 'login';focusSecurity = true;
    const used = '이 이메일 변경 확인 링크는 이미 썼거나 만료됐어요. 이 링크를 이미 눌렀다면 다른 주소로 간 메일의 「변경 확인하기」를 눌러 주세요.';
    // A signed-in browser may hold another account than the link's, so the card below is named before it is offered.
    landingNotice = { text: session ? `${used} 처음부터 다시 하려면 — 이 브라우저에는 ${session.user?.email || '다른'} 계정이 로그인돼 있어요. 이 계정의 변경이면 아래 「로그인과 보안」에서 새 이메일을 다시 넣고, 다른 계정이면 로그아웃한 뒤 그 계정으로 로그인해 주세요.`
      : `${used} 처음부터 다시 하려면 로그인한 뒤 「로그인과 보안」에서 새 이메일을 다시 넣어 주세요.`, error: true };
    await enter();
  }
  // Provider discovery must not hold up email login or the SDK's PKCE callback.
  if (typeof loginSettings?.then === 'function') void Promise.resolve(loginSettings).then(
    value => { if (!closed) { google.settings(preview ? { google: false, phone: false } : value);googleAvailable = !preview && value?.google === true;syncPlatformVisualContext({ refreshAuth: true });void maybeApplyPlatformEntryHint().catch(report); } },
    () => { if (!closed) { google.settings({ google: false, phone: false });googleAvailable = false;syncPlatformVisualContext({ refreshAuth: true });void maybeApplyPlatformEntryHint().catch(report); } });
  const callbackWaitText = '확인 링크 처리 중… 잠시 기다려 주세요. 계속 같으면 페이지를 새로고침해 주세요.';
  const showCallbackWaiting = (reveal = false) => {
    feedbacks.set(mode, { text: callbackWaitText, kind: 'pending' });notice(callbackWaitText, false, reveal, 'pending');renderControls();
  };
  const resetCopy = () => {
    if (resetLinkStep()) return '메일에서 연 재설정 링크예요. 아래 단추를 누르면 링크를 확인하고 새 비밀번호 칸이 열려요.';
    const email = session?.user?.email;
    return `${email ? `${email} 계정의 새 비밀번호예요. ` : ''}${recoveredOver ? `이 브라우저에 로그인돼 있던 ${recoveredOver} 계정은 로그아웃했어요. ` : ''}저장하면 이 브라우저를 뺀 다른 기기와 앱에서는 로그아웃돼요.`;
  };
  // The last way this browser signed in: a line above the buttons, 「최근 사용」 on that way, the address filled in for e-mail.
  // The line is a sentence and, for Google, the masked address on its own (an e-mail sign-in shows its address in the field below).
  function renderRecent() {
    const last = mode === 'login' ? recent() : null;
    $('recent-login').hidden = !last;
    const say = last ? `이 기기에서 지난번에 ${recentMethodName(last.method)}로 로그인했어요` : '', who = last && !(last.method === 'email' && last.email) ? last.masked || '' : '';
    const line = $('recent-login-text');
    if (line.dataset.say !== say || line.dataset.who !== who) {
      line.dataset.say = say;line.dataset.who = who;
      const part = (className, text) => Object.assign(document.createElement('span'), { className, textContent: text });
      line.replaceChildren(...(say ? [part('rl-say', say)] : []), ...(who ? [' ', part('rl-who', who)] : []));
    }
    $('google-recent').hidden = last?.method !== 'google';$('email-recent').hidden = last?.method !== 'email';
    if (last?.email && !$('email').value) $('email').value = last.email;
  }
  function hasLiveForeignPending(store, intentCreatedAt) {
    if (!store || typeof store.getItem !== 'function') return false;
    const keys = new Set(FOREIGN_PENDING_KEYS);
    if (typeof store.length === 'number' && typeof store.key === 'function') {
      try {
        for (let i = 0; i < store.length; i++) {
          const key = store.key(i);
          if (typeof key === 'string' && key.startsWith('synk.oauth.pending.') && key !== 'synk.oauth.pending.platform') keys.add(key);
        }
      } catch {}
    }
    for (const key of keys) {
      let raw = null;
      try { raw = store.getItem(key); } catch { continue; }
      if (!raw) continue;
      try {
        const parsed = JSON.parse(raw);
        if (!Number.isFinite(parsed?.createdAt) || parsed.createdAt >= intentCreatedAt) return true;
      } catch { return true; }
    }
    return false;
  }
  const PLATFORM_VISUAL_BOOT_WINDOW_MS = 120000;
  function derivePlatformVisualConfig(store) {
    const existing = config?.clients?.platform;
    if (typeof existing?.clientId === 'string' && existing.clientId && typeof existing?.redirectUri === 'string' && existing.redirectUri) {
      return config;
    }
    if (!config?.configured || !Array.isArray(config.authorizationClients) || !store || typeof store.getItem !== 'function') {
      return config;
    }
    let rawIntent = null;
    try { rawIntent = store.getItem(PLATFORM_LOGIN_INTENT); } catch { return config; }
    if (typeof rawIntent !== 'string' || !rawIntent) return config;
    let parsedIntent = null;
    try { parsedIntent = JSON.parse(rawIntent); } catch { return config; }
    const clientId = typeof parsedIntent?.clientId === 'string' ? parsedIntent.clientId.trim() : '';
    const redirectUri = typeof parsedIntent?.redirectUri === 'string' ? parsedIntent.redirectUri.trim() : '';
    if (!clientId || !redirectUri || deviceDestination(redirectUri)) return config;
    try {
      const url = new URL(redirectUri);
      if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password || url.hash) return config;
      if (url.searchParams.getAll('product').length !== 1 || url.searchParams.get('product') !== 'platform') return config;
    } catch {
      return config;
    }
    const registered = config.authorizationClients.find(entry =>
      entry
      && typeof entry.clientId === 'string'
      && entry.clientId === clientId
      && (!entry.product || entry.product === 'platform')
      && Array.isArray(entry.redirectUris)
      && entry.redirectUris.includes(redirectUri)
    );
    if (!registered) return config;
    return {
      ...config,
      clients: {
        ...config.clients,
        platform: {
          ...config.clients?.platform,
          clientId: registered.clientId,
          redirectUri,
        },
      },
    };
  }
  function readVisualPlatformBootBound(now = cooldownClock.now()) {
    if (closed || preview || !config.configured || window.top !== window.self || !authorizationId || abandonedAuthorization || platformVisualReleased) return null;
    if (hadCallback || recoveryLink || emailChangeLink || emailChangeHalf || userTouchedAuth) return null;
    if (requestedView && !['login', 'signup'].includes(requestedView)) return null;
    const store = resolvePlatformStore();
    if (!store) return null;
    const directBound = readBoundPlatformLoginIntent({ storage: store, config, now });
    if (directBound) {
      return hasLiveForeignPending(store, directBound.intent.createdAt) ? null : directBound;
    }
    const visualConfig = derivePlatformVisualConfig(store);
    if (visualConfig === config) return null;
    const bound = readBoundPlatformLoginIntent({ storage: store, config: visualConfig, now });
    if (!bound || hasLiveForeignPending(store, bound.intent.createdAt)) return null;
    if (Number.isFinite(requestSeen) && requestSeen < bound.intent.createdAt) return null;
    const withinRecentWindow = initialHtmlBootMarked
      || (Number.isFinite(requestSeen) && requestSeen <= now && requestSeen - bound.intent.createdAt <= PLATFORM_VISUAL_BOOT_WINDOW_MS);
    if (!withinRecentWindow) return null;
    if (priorSeenRequests.some(entry => entry && entry.id === authorizationId && Number.isFinite(entry.at) && entry.at < bound.intent.createdAt)) return null;
    if (priorSeenRequests.some(entry => entry && entry.id !== authorizationId && Number.isFinite(entry.at) && entry.at >= bound.intent.createdAt)) return null;
    return bound;
  }
  function matchesVisualPlatformRedirect(targetUrl, bound) {
    if (typeof targetUrl !== 'string' || !targetUrl || !bound || deviceDestination(targetUrl)) return false;
    try {
      const expected = bound.client.expectedUrl;
      const actual = new URL(targetUrl);
      if (actual.origin !== expected.origin || actual.pathname !== expected.pathname) return false;
      if (actual.searchParams.getAll('product').length !== 1 || actual.searchParams.get('product') !== 'platform') return false;
      const states = actual.searchParams.getAll('state');
      return states.length === 1 && states[0] === bound.intent.state;
    } catch {
      return false;
    }
  }
  function matchesVisualPlatformDetails(detailsObj, bound, authorization = null) {
    if (!detailsObj || typeof detailsObj !== 'object' || !bound) return false;
    const clientId = authorization?.clientId
      || (typeof detailsObj.client?.id === 'string' && detailsObj.client.id)
      || (typeof detailsObj.client_id === 'string' && detailsObj.client_id)
      || '';
    const redirectUri = typeof detailsObj.redirect_uri === 'string' && detailsObj.redirect_uri
      ? detailsObj.redirect_uri
      : authorization?.destination || '';
    if (authorization?.product && authorization.product !== 'platform') return false;
    if (!clientId || clientId !== bound.intent.clientId) return false;
    if (redirectUri !== bound.intent.redirectUri) return false;
    if (typeof detailsObj.state === 'string' && detailsObj.state && detailsObj.state !== bound.intent.state) return false;
    return true;
  }
  function isBoundPlatformStateLive(expectedState) {
    if (typeof expectedState !== 'string' || !expectedState) return false;
    const store = resolvePlatformStore(), now = cooldownClock.now();
    const bound = readBoundPlatformLoginIntent({ storage: store, config, now });
    if (!bound || bound.intent.state !== expectedState) return false;
    return !hasLiveForeignPending(store, bound.intent.createdAt);
  }
  function disarmPlatformAuthExpiry() {
    if (platformAuthExpiryTimer !== null) cooldownClock.clearTimeout(platformAuthExpiryTimer);
    platformAuthExpiryTimer = null;
  }
  function armPlatformAuthExpiry(expiresAt) {
    disarmPlatformAuthExpiry();
    if (!Number.isFinite(expiresAt)) return;
    const left = expiresAt - cooldownClock.now();
    if (left <= 0) {
      activePlatformAuthHint = null;
      syncPlatformVisualContext({ refreshAuth: true });
      return;
    }
    platformAuthExpiryTimer = cooldownClock.setTimeout(() => {
      platformAuthExpiryTimer = null;
      if (!closed) syncPlatformVisualContext({ refreshAuth: true });
    }, Math.min(left + 20, 2147483647));
  }
  function computePlatformContextStage() {
    if (closed || preview || !config.configured || window.top !== window.self || !authorizationId || abandonedAuthorization || staleRecovery) return 'none';
    for (const id of ['setup', 'connection-restart', 'google-onboarding', 'account-profile', 'account', 'account-security']) {
      const section = $(id);
      if (section && !section.hidden) return 'none';
    }
    if (callbackBlocked || callbackError || startupError) return 'none';
    if ($('notice')?.getAttribute?.('data-kind') === 'error') return 'none';
    if (platformRedirecting) return 'boot';
    if (!$('consent')?.hidden) {
      const consentState = platformConsent?.intent?.state || (consentTarget?.kind === 'platform-web' ? consentTarget.state : null);
      if (platformAutoApproving) {
        if (consentState && isBoundPlatformStateLive(consentState)) return 'boot';
        const visualBound = readVisualPlatformBootBound();
        if (visualBound && details && matchesVisualPlatformDetails(details, visualBound)) return 'boot';
      }
      return consentState && isBoundPlatformStateLive(consentState) ? 'consent' : 'none';
    }
    if (!$('auth-panel')?.hidden) {
      if (!['login', 'signup', 'recover'].includes(mode) || !activePlatformAuthHint) return 'none';
      if (!isBoundPlatformStateLive(activePlatformAuthHint.state)) {
        activePlatformAuthHint = null;
        return 'none';
      }
      return 'auth';
    }
    if (activePlatformAuthHint && isBoundPlatformStateLive(activePlatformAuthHint.state)) return 'boot';
    if (readVisualPlatformBootBound()) return 'boot';
    activePlatformAuthHint = null;
    return 'none';
  }
  // The words above the card; the login step follows a returning browser and whether Google sign-in is on.
  function renderCopy() {
    if (document.body?.dataset?.platformEmailPrimary === 'true' && PLATFORM_EMAIL_MODE_COPY[mode]) {
      const [heading, copy] = PLATFORM_EMAIL_MODE_COPY[mode];
      $('auth-heading').textContent = heading;
      $('auth-copy').textContent = mode === 'login' && recent() ? '' : copy;
      return;
    }
    if (document.body?.dataset?.platformContext === 'auth' && mode === 'recover') {
      $('auth-heading').textContent = MODE_COPY.recover[0];
      $('auth-copy').textContent = PLATFORM_RECOVER_COPY;
      return;
    }
    const key = mode === 'login' ? recent() ? 'recent' : googleAvailable === false ? 'login-no-google' : 'login' : mode === 'signup' && googleAvailable === false ? 'signup-no-google' : mode;
    const [heading, copy] = MODE_COPY[key] || [];
    $('auth-heading').textContent = heading || ({ reset: '새 비밀번호를 정해 주세요.', 'email-change': '이메일 변경을 확인해요.' })[mode];
    $('auth-copy').textContent = mode === 'reset' ? resetCopy()
      : mode === 'email-change' ? '메일에서 연 이메일 변경 확인 링크예요. 아래 단추를 누르면 이 주소를 확인해요. 두 주소로 간 메일을 모두 확인하면 로그인 이메일이 바뀌어요.'
      : mode === 'login' && reauthPrompt ? reauthLine(reauthService(reauthPrompt.clientId, config, recoveryStorage, cooldownClock.now())) : copy;
  }
  // The pair of buttons and the e-mail fields under them. The e-mail button says the same thing as the Google one
  // (「○○로 로그인」 / 「○○로 가입」) and tells whether its fields are open.
  function renderMethods() {
    const choosing = CHOICE_MODES.has(mode), open = emailOpen();
    const emailPrimary = document.body?.dataset?.platformEmailPrimary === 'true' && choosing && open;
    const recentRow = $('recent-login'), choices = $('method-choices'), fields = $('email-fields'), note = $('google-privacy-note'), emailBtn = $('email-method');
    if (fields) fields.hidden = !open;
    if (emailPrimary) {
      if (fields && choices && fields.nextElementSibling !== choices) fields.after?.(choices);
      if (choices && note && choices.nextElementSibling !== note) choices.after?.(note);
      choices?.setAttribute('aria-label', mode === 'signup' ? '다른 가입 방법' : '다른 로그인 방법');
      if (emailBtn) {
        emailBtn.hidden = true;
        emailBtn.setAttribute('aria-expanded', 'true');
        setText($('email-method-label'), mode === 'signup' ? '이메일로 가입' : '이메일로 로그인');
      }
      renderCopies();
      return;
    }
    if (recentRow && choices && recentRow.nextElementSibling !== choices) recentRow.after?.(choices);
    // The Google note follows the pair while the pair is the choice; with the e-mail fields open it goes below them, so it does
    // not cut between the e-mail button and its fields (blind review 11-11, round 2). Moved in the document: Tab follows the eye.
    const anchor = open ? fields : choices;
    if (note && anchor && anchor.nextElementSibling !== note) anchor.after?.(note);
    // The pair is named for what it chooses (the card's heading already names the card and the form).
    choices?.setAttribute('aria-label', mode === 'signup' ? '가입 방법' : '로그인 방법');
    if (!emailBtn) return;
    emailBtn.hidden = false;
    emailBtn.setAttribute('aria-expanded', String(choosing && open));
    setText($('email-method-label'), mode === 'signup' ? '이메일로 가입' : '이메일로 로그인');
    renderCopies();
  }
  function syncPlatformVisualContext({ animate = false, refreshAuth = false } = {}) {
    const prevStage = currentPlatformStage;
    const prevEmailPrimary = document.body?.dataset?.platformEmailPrimary === 'true';
    const nextStage = computePlatformContextStage();
    if (nextStage === 'none') activePlatformAuthHint = null;
    if (prevStage !== 'none' && nextStage === 'none' && emailOpenedByPlatformHint) {
      emailOpenedByPlatformHint = false;
      if (!userTouchedAuth && !$('email')?.value && !$('password')?.value) emailPanel = null;
    }
    const nextEmailPrimary = nextStage === 'auth'
      && CHOICE_MODES.has(mode)
      && emailOpen()
      && (activePlatformAuthHint?.method === 'email' || googleAvailable === false);
    currentPlatformStage = nextStage;
    syncPlatformOrb(nextStage);
    clearPlatformBootMark();
    if (document.body) {
      document.body.classList?.toggle('sid-platform-context', nextStage !== 'none');
      if (document.body.dataset) {
        if (nextStage === 'none') {
          delete document.body.dataset.platformContext;
          delete document.body.dataset.platformEmailPrimary;
        } else {
          document.body.dataset.platformContext = nextStage;
          if (nextEmailPrimary) document.body.dataset.platformEmailPrimary = 'true';
          else delete document.body.dataset.platformEmailPrimary;
        }
      }
    }
    const authNode = $('auth-panel'), consentNode = $('consent');
    const showConsentSwitch = nextStage === 'consent';
    if ($('consent-switch')) $('consent-switch').hidden = !showConsentSwitch;
    if ($('consent-switch-note')) $('consent-switch-note').hidden = !showConsentSwitch;
    if (!showConsentSwitch && !consentNode?.hidden && !$('consent-native')?.hidden && written($('consent-native')) === WEB_PLATFORM_CONSENT_NOTE) {
      setText($('consent-native'), WEB_PLATFORM_FALLBACK_NOTE);
    }
    if (nextStage !== 'auth') authNode?.removeAttribute?.('data-platform-motion');
    else if (animate || prevStage !== 'auth') {
      platformMotionToggle = !platformMotionToggle;
      authNode?.setAttribute?.('data-platform-motion', platformMotionToggle ? 'a' : 'b');
    }
    if (nextStage !== 'consent') consentNode?.removeAttribute?.('data-platform-motion');
    else if (prevStage !== 'consent') consentNode?.setAttribute?.('data-platform-motion', 'enter');
    const bootVisualBound = nextStage === 'boot' && !activePlatformAuthHint?.expiresAt ? readVisualPlatformBootBound() : null;
    const stageExpiresAt = activePlatformAuthHint?.expiresAt ?? (bootVisualBound ? bootVisualBound.intent.createdAt + PLATFORM_LOGIN_TTL_MS : null);
    if ((nextStage === 'auth' || nextStage === 'boot') && Number.isFinite(stageExpiresAt)) {
      armPlatformAuthExpiry(stageExpiresAt);
    } else {
      disarmPlatformAuthExpiry();
    }
    if (refreshAuth || prevEmailPrimary !== nextEmailPrimary || (prevStage !== nextStage && !authNode?.hidden)) {
      renderCopy();
      renderMethods();
    }
  }
  platformSyncReady = true;
  syncPlatformVisualContext();
  const setMode = value => {
    mode = value;
    const linkStep = resetLinkStep() || mode === 'email-change', newPassword = mode === 'reset' && !linkStep;
    $('password-label').hidden = mode === 'recover' || linkStep;$('password').required = mode !== 'recover' && !linkStep;$('password').autocomplete = mode === 'login' ? 'current-password' : 'new-password';
    // Password managers pair 「username」 with the current password; a new account's address is just an e-mail.
    $('email').autocomplete = mode === 'signup' ? 'email' : 'username';
    $('forgot-row').hidden = mode !== 'login';$('caps-warning').hidden = true;
    // The new-password step finishes on its own button: switching away there would leave the recovery half done.
    $('switch-row').hidden = mode === 'email-change' || mode === 'reset';setText($('switch-copy'), SWITCH_COPY[mode] || '');
    if (mode !== 'login' && mode !== 'signup') $('resend-confirm').hidden = true;
    for (const id of ['password', 'password-confirm']) { $(id).type = 'password';$(`${id}-toggle`)?.setAttribute('aria-pressed', 'false'); }
    renderRecent();
    setText($('password-label-text'), newPassword ? '새 비밀번호' : '비밀번호');
    $('password-confirm-label').hidden = !newPassword;$('password-confirm').required = newPassword;if (!newPassword) $('password-confirm').value = '';
    const noEmail = mode === 'reset' || mode === 'email-change';
    $('email').closest('label').hidden = noEmail;$('email').required = !noEmail;$('signup-choices').hidden = mode !== 'signup';
    google?.authMode(mode);
    // The e-mail-change step is a single tap with no other form beside it; finding a password does not offer sign-up.
    document.querySelectorAll('[data-view]').forEach(button => { button.hidden = mode === 'email-change' || button.dataset.view === mode || mode === 'login' && button.dataset.view === 'login'
      || ['recover', 'reset'].includes(mode) && button.dataset.view === 'signup'; });
    syncPlatformVisualContext({ animate: userTouchedAuth && !$('auth-panel')?.hidden, refreshAuth: true });
    renderControls();
  };
  const guarded = token => () => { if (token !== generation || !session) throw Object.assign(new Error('로그인 상태가 바뀌었어요.'), { code: 'ACCOUNT_CHANGED' }); };
  // One card for every connect request. An app on this device or a paused web platform session names the signed-in account and says when to press.
  function showConsent({ product, destination, scopes, native, webConfirm = false, expiresAt = null }) {
    let address = null;try { address = new URL(destination); } catch { /* shown as text only */ }
    // The production Care client was registered under the shared platform product.
    // SYNK HANGUL 365 borrows the WORLD client (계정 잇기 설계 D2): on that app's sign-in trip in this tab the card names the app.
    $('consent-name').textContent = address?.origin === 'https://synk.im' && address.pathname === '/care/' ? 'SYNK 플레저'
      : product === 'world' && mongleTrip(recoveryStorage, null, cooldownClock.now()) ? 'SYNK HANGUL 365' : PRODUCTS[product] || 'SYNK 서비스';
    $('consent-destination').textContent = destination;
    $('scopes').replaceChildren(...scopes.map(scope => { const li = document.createElement('li');li.textContent = ({ openid: '계정을 구분하는 정보', email: '이메일 주소', profile: '기본 프로필' })[scope] || scope;return li; }));
    const showAccountConfirm = Boolean(native || webConfirm);
    const account = $('consent-account'), email = session?.user?.email;
    if (account) { account.hidden = !showAccountConfirm || !email;setText(account, showAccountConfirm && email ? `로그인한 계정: ${email}` : ''); }
    const deviceNote = $('consent-native');
    if (deviceNote) deviceNote.hidden = !showAccountConfirm;
    $('consent').hidden = false;
    syncPlatformVisualContext();
    const showPlatformSwitch = currentPlatformStage === 'consent';
    if (deviceNote && showAccountConfirm) {
      setText(deviceNote, native ? NATIVE_CONSENT_NOTE : showPlatformSwitch ? WEB_PLATFORM_CONSENT_NOTE : WEB_PLATFORM_FALLBACK_NOTE);
    }
    // The device line comes first so the synthetic preview shows the very notice people will see.
    notice(native ? '이 PC에서 방금 SYNK 앱을 열었거나 로그인을 시작했다면, 계정을 확인하고 「연결하기」를 눌러 주세요.'
      : showPlatformSwitch ? WEB_PLATFORM_CONSENT_NOTICE
      : webConfirm ? '로그인한 계정을 확인하고 「연결하기」나 「취소」를 눌러 주세요.'
      : preview ? '제품과 연결할 정보를 확인한 뒤 선택해 주세요.'
      : automaticAuthorizationAttempted ? '연결할 앱을 보고 「연결하기」나 「취소」를 눌러 주세요.' : '로그인한 계정으로 앱에 연결하고 있어요…');
    if (native && pcAppCallback(destination)) armDeviceWait();
    else if (!native && webConfirm && Number.isFinite(expiresAt)) armWebIntentWait(expiresAt);
    else disarmDeviceWait();
  }
  // A PC app stops waiting five minutes after it opened this sign-in: then its card gives way to the restart card.
  function disarmDeviceWait() { if (deviceTimer !== null) cooldownClock.clearTimeout(deviceTimer);deviceTimer = null; }
  function armDeviceWait() {
    disarmDeviceWait();const left = requestSeen + deviceWait - cooldownClock.now();
    // A timer's delay tops out below 2^31 ms (a longer one would fire at once): a longer wait (the synthetic
    // preview's) is taken in steps, and each step measures what is left again.
    if (left <= 0) expireDeviceWait();else deviceTimer = cooldownClock.setTimeout(left > 2147483647 ? armDeviceWait : expireDeviceWait, Math.min(left, 2147483647));
  }
  function expireDeviceWait() {
    deviceTimer = null;if (closed || $('consent').hidden) return;
    // A press made before the lock finishes first (the address stays open 30 seconds longer).
    if (consentOperation) { deviceTimer = cooldownClock.setTimeout(expireDeviceWait, 1000);return; }
    showStaleAuthorization(false, true);
  }
  function armWebIntentWait(expiresAt) {
    disarmDeviceWait();const left = expiresAt - cooldownClock.now();
    if (left <= 0) expireWebIntentWait();
    else deviceTimer = cooldownClock.setTimeout(left > 2147483647 ? () => armWebIntentWait(expiresAt) : expireWebIntentWait, Math.min(left, 2147483647));
  }
  function expireWebIntentWait() {
    deviceTimer = null;if (closed || $('consent').hidden) return;
    if (consentOperation || accountSwitch) {
      if (consentOperation) deviceTimer = cooldownClock.setTimeout(expireWebIntentWait, 1000);
      return;
    }
    showStaleAuthorization(false, false);
  }
  async function loadConsent(check) {
    // An app connection is answered only in a top-level window — no other page can frame this card and borrow the click.
    if (window.top !== window.self) { details = null;consentTarget = null;platformConsent = null;$('consent').hidden = true;syncPlatformVisualContext({ refreshAuth: true });notice('앱 연결은 SYNK ID를 새 창에서 연 상태에서만 할 수 있어요. 사용하던 앱에서 로그인을 다시 시작해 주세요.', true);return; }
    const result = await bounded(sdk.auth.oauth.getAuthorizationDetails(authorizationId));check();
    // The account is verified but this app's request is gone: offer a restart, not the sign-in form.
    if (result.error && staleAuthorization(result.error)) { showStaleAuthorization(pathEntryHint());return; }
    if (result.error) throw result.error;
    // The card is shown only for the account this page checked: a request answered for another account (this tab's SDK session
    // moved under it) closes like a failed check (11-12).
    const owner = result.data?.user?.id;if (owner && owner !== session?.user?.id) throw new Error('로그인 상태를 확인하지 못했어요. 다시 로그인해 주세요.');
    const platformStore = resolvePlatformStore();
    if (result.data?.redirect_url) {
      const target = trustedConsentRedirect(result.data.redirect_url, config);
      // Approved before: Auth approved this request just now, in this call (see markMessengerApproval).
      if (destinationProduct(target, config) === 'messenger') { await markMessengerApproval();check(); }
      if (!deviceDestination(target)) {
        if (!preview && isRegisteredPlatformCallbackTarget(target, config)) {
          const matchedRedirect = matchPlatformPreauthorizedRedirect({ targetUrl: target, storage: platformStore, config, now: cooldownClock.now() });
          if (matchedRedirect) {
            const autoApprovedResume = matchedRedirect.intent.method === PLATFORM_RESUME_METHOD
              && typeof session?.user?.id === 'string'
              && matchedRedirect.resumeSubject === session.user.id;
            if (freshSessionUserId === session?.user?.id || autoApprovedResume) {
              platformRedirecting = true;
              syncPlatformVisualContext();
              location.assign(matchedRedirect.approveUrl);
              return;
            }
            details = null;platformConsent = null;
            consentTarget = { kind: 'platform-web', method: matchedRedirect.intent.method, state: matchedRedirect.intent.state, approveUrl: matchedRedirect.approveUrl, cancelUrl: matchedRedirect.cancelUrl };
            automaticAuthorizationAttempted = true;
            showConsent({ product: 'platform', destination: matchedRedirect.shownDestination, scopes: ['openid', 'email', 'profile'], native: false, webConfirm: true, expiresAt: matchedRedirect.expiresAt });
            return;
          }
          const targetState = new URL(target).searchParams.get('state');
          let mismatchedPending = false;
          try {
            const pending = JSON.parse(platformStore?.getItem('synk.oauth.pending.platform') || 'null');
            if (pending && typeof pending.state === 'string' && pending.state !== targetState) mismatchedPending = true;
          } catch { mismatchedPending = true; }
          if (hasStoredPlatformIntentRecord(platformStore) || mismatchedPending) { showStaleAuthorization(false, false);return; }
        }
        if (matchesVisualPlatformRedirect(target, readVisualPlatformBootBound())) {
          platformRedirecting = true;
          syncPlatformVisualContext();
        } else if (currentPlatformStage === 'boot') {
          platformVisualReleased = true;
          syncPlatformVisualContext();
        }
        location.assign(target);return;
      }
      // Approved before, but its address is on this device: it still waits for this click.
      platformVisualReleased = true;
      details = null;platformConsent = null;consentTarget = target;
      // Shown without the one-time code and state the address carries.
      const shown = new URL(target);shown.search = '';shown.hash = '';
      showConsent({ product: destinationProduct(target, config), destination: shown.href, scopes: ['openid', 'email', 'profile'], native: true });
      return;
    }
    details = result.data;consentTarget = null;platformConsent = null;
    const authorization = firstPartyAuthorization(details, config), native = deviceDestination(authorization.destination);
    const scopes = (details.scope || '').split(' ').filter(Boolean);
    if (!preview && !native && authorization.product === 'platform' && isRegisteredPlatformCallbackTarget(details.redirect_uri, config)) {
      const matchedDetails = matchPlatformAuthorizationDetails({ details, storage: platformStore, config, now: cooldownClock.now() });
      if (matchedDetails) {
        platformConsent = matchedDetails;
        const needsAccountConfirm = freshSessionUserId !== session?.user?.id;
        if (needsAccountConfirm) {
          automaticAuthorizationAttempted = true;
          showConsent({ product: authorization.product, destination: matchedDetails.shownDestination, scopes, native: false, webConfirm: true, expiresAt: matchedDetails.expiresAt });
          return;
        }
      } else if (hasStoredPlatformIntentRecord(platformStore)) {
        showStaleAuthorization(false, false);
        return;
      }
    }
    const visualBound = readVisualPlatformBootBound();
    const visualPlatformDetailsMatch = Boolean(
      !preview
      && !native
      && authorization.product === 'platform'
      && visualBound
      && matchesVisualPlatformDetails(details, visualBound, authorization)
    );
    if (visualBound && !visualPlatformDetailsMatch) platformVisualReleased = true;
    const holdAutoApproveOrb = Boolean((platformConsent || visualPlatformDetailsMatch) && !preview && !native && !automaticAuthorizationAttempted);
    if (holdAutoApproveOrb) platformAutoApproving = true;
    showConsent({ product: authorization.product, destination: details.redirect_uri, scopes, native });
    // Only a registered first-party request that returns to a web address may proceed without a second click.
    // An app on this device always waits for 「연결하기」. A failure, account change or duplicate SDK event never starts an auto-retry.
    if (!preview && !native && !automaticAuthorizationAttempted) {
      automaticAuthorizationAttempted = true;
      try {
        await respondToAuthorization('approveAuthorization', check);
      } finally {
        if (!platformRedirecting && platformAutoApproving) {
          platformAutoApproving = false;
          syncPlatformVisualContext();
        }
      }
    }
  }
  // Before the details arrive, only this tab's own recent PATH start whose client ID and fixed entrance are registered counts.
  // Only product, client, entrance and start time are read; the link itself is always the fixed public entrance.
  function pathEntryHint() {
    try {
      const { product, clientId, redirectUri, createdAt } = JSON.parse(recoveryStorage?.getItem('synk.oauth.pending.path-app') || 'null') || {}, now = Date.now();
      if (product !== 'path-app' || typeof clientId !== 'string' || !clientId || redirectUri !== PATH_ENTRY
        || !Number.isFinite(createdAt) || createdAt <= 0 || createdAt > now || now - createdAt > PATH_HINT_WINDOW) return false;
      return (config.authorizationClients || []).some(entry => entry.clientId === clientId && Array.isArray(entry.redirectUris) && entry.redirectUris.includes(PATH_ENTRY))
        || Object.values(config.clients || {}).some(client => client.clientId === clientId && client.redirectUri === PATH_ENTRY);
    } catch { return false; }
  }
  // Signed in, only the app connection must start again: no form, no old connect card, no new sign-up.
  // device: a PC app's request whose five-minute wait ended (the app no longer listens), named as such.
  function showStaleAuthorization(path, device = false) {
    staleRecovery = { subject: session?.user?.id || null, path: path === true, device: device === true };details = null;consentTarget = null;platformConsent = null;activePlatformAuthHint = null;disarmDeviceWait();
    $('consent').hidden = true;$('auth-panel').hidden = true;if ($('account-next')) $('account-next').hidden = true;
    setText($('consent-name'), '');setText($('consent-destination'), '');$('scopes').replaceChildren();
    cooldowns.delete('consent');feedbacks.delete('consent');renderControls();
    const next = staleRecovery.path ? '아래 「PATH로 돌아가기」를 누른 뒤 PATH에서 「가입·로그인」을 다시 눌러 주세요.'
      : staleRecovery.device ? 'SYNK 앱은 로그인을 시작하고 5분 동안만 연결을 기다려요. SYNK 앱으로 돌아가 로그인을 다시 시작해 주세요. 계정은 아래 「내 SYNK 계정 보기」에서 볼 수 있어요.'
      : '사용하던 앱으로 돌아가 거기서 로그인을 다시 시작해 주세요. 계정은 아래 「내 SYNK 계정 보기」에서 볼 수 있어요.';
    const en = staleRecovery.path ? 'You are signed in. The app request expired or was already used. No new sign-up needed: tap Back to PATH, then sign in again there.'
      : staleRecovery.device ? 'You are signed in. The SYNK app waits only five minutes after you start signing in. No new sign-up needed: go back to the SYNK app and sign in again there.'
      : 'You are signed in. The app request expired or was already used. No new sign-up needed: go back to your app and sign in again there.';
    const card = $('connection-restart');
    if (!card) { syncPlatformVisualContext({ refreshAuth: true });notice(staleRecovery.device ? 'SYNK 앱이 연결을 기다리는 5분이 지났어요. SYNK ID 로그인은 그대로라 새로 가입하지 않아도 돼요. SYNK 앱에서 로그인을 다시 시작해 주세요.' : '앱과 이어 주던 요청이 만료됐거나 이미 사용됐어요. SYNK ID 로그인은 그대로라 새로 가입하지 않아도 돼요. 사용하던 앱에서 로그인을 다시 시작해 주세요.', false, true);return; }
    setText($('connection-restart-next'), next);setText($('connection-restart-en'), en);
    const pathLink = $('connection-restart-path');pathLink.hidden = !staleRecovery.path;if (pathLink.style) pathLink.style.display = staleRecovery.path ? '' : 'none';
    // 「내 SYNK 계정 보기」 is a side way on every version of this card (a line pill): what to do is go back to the app.
    $('connection-restart-home').classList?.add('soft');
    card.hidden = false;syncPlatformVisualContext({ refreshAuth: true });notice('', false, false, 'idle');
    const heading = $('connection-restart-heading');heading?.focus?.({ preventScroll: true });heading?.scrollIntoView?.({ block: 'center' });
  }
  async function respondToAuthorization(method, check = () => {}) {
    // After the restart card nothing answers the gone request again, not a duplicate auth event nor an old button.
    if (closed || staleRecovery || consentOperation) return;
    if (accountSwitch) {
      if (accountSwitch.redirecting || method !== 'denyAuthorization') return;
      cancelAccountSwitchExplicitly(accountSwitch);
      return;
    }
    if (remaining('consent') > 0) return;
    if (abandonedAuthorization || switchAbandonedSubject && (session?.user?.id || subject || null) !== switchAbandonedSubject) return;
    check();
    if (consentTarget) {
      // Approved before: 「연결하기」 opens the app's address with its one-time code; 「취소」 sends the app only
      // the standard refusal with its own state (never the code), so the app stops waiting at once.
      const target = consentTarget;consentTarget = null;
      if (target && typeof target === 'object' && target.kind === 'platform-web') {
        if (method === 'approveAuthorization') {
          const liveMatch = matchPlatformPreauthorizedRedirect({ targetUrl: target.approveUrl, storage: resolvePlatformStore(), config, now: cooldownClock.now() });
          if (!liveMatch) { showStaleAuthorization(false, false);return; }
          feedbacks.delete('consent');consentOperation = { redirecting: true };renderControls();
          location.assign(liveMatch.approveUrl);return;
        }
        if (target.method === PLATFORM_RESUME_METHOD) pausePlatformAutoLogin(recentStore);
        feedbacks.delete('consent');consentOperation = { redirecting: true };renderControls();
        location.assign(target.cancelUrl);return;
      }
      feedbacks.delete('consent');consentOperation = { redirecting: true };renderControls();
      if (method === 'approveAuthorization') { location.assign(target);return; }
      const cancel = new URL(target), state = cancel.searchParams.get('state');cancel.search = '';cancel.searchParams.set('error', 'access_denied');if (state) cancel.searchParams.set('state', state);
      location.assign(cancel.href);return;
    }
    // Nothing is waiting once a card was answered or closed (a stray press does nothing).
    if (!details) return;
    const authorization = firstPartyAuthorization(details, config);
    const activePlatformConsent = platformConsent;
    if (activePlatformConsent && method === 'approveAuthorization') {
      const liveDetails = matchPlatformAuthorizationDetails({ details, storage: resolvePlatformStore(), config, now: cooldownClock.now() });
      if (!liveDetails || liveDetails.intent.state !== activePlatformConsent.intent.state) {
        showStaleAuthorization(false, false);return;
      }
    }
    const operation = { redirecting: false }, token = generation, entry = entryId;
    // Only the answer for this screen, account and press may redirect, report or show the restart card.
    const current = () => !closed && token === generation && entry === entryId && consentOperation === operation;
    consentOperation = operation;cooldowns.delete('consent');feedbacks.delete('consent');renderControls();
    try {
      const result = await bounded(sdk.auth.oauth[method](authorizationId, { skipBrowserRedirect: true }));
      guarded(token)();check();if (!current()) return;
      if (result.error) throw result.error;
      const target = trustedConsentRedirect(result.data.redirect_url, config, authorization.clientId);
      if (method === 'approveAuthorization' && authorization.product === 'messenger') { await markMessengerApproval();guarded(token)();check();if (!current()) return; }
      if (activePlatformConsent) {
        if (method === 'denyAuthorization') {
          if (activePlatformConsent.intent.method === PLATFORM_RESUME_METHOD) pausePlatformAutoLogin(recentStore);
          const serverState = new URL(target).searchParams.get('state');
          const safeCancel = buildPlatformCancelUrl({ config, state: serverState || activePlatformConsent.intent.state });
          if (!safeCancel) throw new Error('취소 주소를 확인하지 못했어요.');
          operation.redirecting = true;location.assign(safeCancel);return;
        }
        const verifiedApprove = matchPlatformPreauthorizedRedirect({ targetUrl: target, storage: resolvePlatformStore(), config, now: cooldownClock.now() });
        if (!verifiedApprove || verifiedApprove.intent.state !== activePlatformConsent.intent.state) {
          platformAutoApproving = false;
          showStaleAuthorization(false, false);return;
        }
        operation.redirecting = true;platformRedirecting = true;syncPlatformVisualContext();location.assign(verifiedApprove.approveUrl);return;
      }
      if (method === 'approveAuthorization' && matchesVisualPlatformRedirect(target, readVisualPlatformBootBound())) {
        operation.redirecting = true;platformRedirecting = true;syncPlatformVisualContext();location.assign(target);return;
      }
      if (currentPlatformStage === 'boot') {
        platformVisualReleased = true;
        platformAutoApproving = false;
        syncPlatformVisualContext();
      }
      operation.redirecting = true;location.assign(target);
    } catch (error) {
      operation.redirecting = false;
      if (current()) { if (session && staleAuthorization(error)) showStaleAuthorization(authorization.destination === PATH_ENTRY);else report(error, 'consent'); }
    }
    finally { if (consentOperation === operation && !operation.redirecting) { consentOperation = null;renderControls(); } }
  }
  function closeSwitchWithoutForm(text, kind = 'success') {
    abandonAuthorizationInUrl();
    details = null;
    consentTarget = null;
    platformConsent = null;
    activePlatformAuthHint = null;
    disarmDeviceWait();
    disarmPlatformAuthExpiry();
    view?.stop();
    view = null;
    security.hide();
    google?.reset();
    google?.showAccount(false);
    $('consent').hidden = true;
    $('auth-panel').hidden = true;
    $('account').hidden = true;
    $('account-profile').hidden = true;
    if ($('connection-restart')) $('connection-restart').hidden = true;
    if ($('account-next')) $('account-next').hidden = true;
    setText($('consent-name'), '');
    setText($('consent-destination'), '');
    $('scopes').replaceChildren();
    clearCooldowns();
    syncPlatformVisualContext({ refreshAuth: true });
    renderControls();
    notice(text, false, true, kind);
  }
  function cancelAccountSwitchExplicitly(sw) {
    disarmSwitchUiTimer();
    sw.cancelled = true;
    sw.busy = false;
    sw.uncertain = false;
    generation++;
    const cancelUrl = isBoundPlatformStateLive(sw.expectedState) ? buildPlatformCancelUrl({ config, state: sw.expectedState }) : null;
    if (cancelUrl) {
      details = null;
      consentTarget = null;
      platformConsent = null;
      activePlatformAuthHint = null;
      disarmDeviceWait();
      disarmPlatformAuthExpiry();
      feedbacks.delete('consent');
      sw.redirecting = true;
      renderControls();
      location.assign(cancelUrl);
      return;
    }
    signedOutSubject = sw.subject;
    session = null;
    subject = null;
    freshSessionUserId = null;
    signupPending = null;
    google?.reset();
    accountSwitch = null;
    closeSwitchWithoutForm(WEB_PLATFORM_SWITCH_EXPIRED_CANCEL_TEXT, 'info');
  }
  function showSwitchFailureNotice(text) {
    if (remaining('consent') === 0) cooldowns.delete('consent');
    feedbacks.set('consent', { text, kind: 'error' });
    renderControls();
    notice(text, true, true);
  }
  function armSwitchSignOutTimer(sw) {
    disarmSwitchUiTimer();
    switchUiTimer = cooldownClock.setTimeout(() => {
      switchUiTimer = null;
      if (closed || sw.cancelled || accountSwitch !== sw || sw.redirecting || !sw.signOutPromise) return;
      sw.busy = false;
      showSwitchFailureNotice(WEB_PLATFORM_SWITCH_TIMEOUT_TEXT);
    }, 12000);
  }
  function completeConfirmedSwitchSignOut(sw) {
    disarmSwitchUiTimer();
    const afterSignOutToken = ++generation;
    sw.token = afterSignOutToken;
    signedOutSubject = sw.subject;
    session = null;
    subject = null;
    freshSessionUserId = null;
    signupPending = null;
    details = null;
    consentTarget = null;
    platformConsent = null;
    activePlatformAuthHint = null;
    disarmDeviceWait();
    disarmPlatformAuthExpiry();
    google?.reset();
    const cancelUrl = isBoundPlatformStateLive(sw.expectedState) ? buildPlatformCancelUrl({ config, state: sw.expectedState }) : null;
    if (cancelUrl) {
      sw.busy = false;
      sw.uncertain = false;
      sw.redirecting = true;
      renderControls();
      location.assign(cancelUrl);
      return;
    }
    sw.cancelled = true;
    accountSwitch = null;
    if (!closed && generation === afterSignOutToken) {
      closeSwitchWithoutForm(WEB_PLATFORM_SWITCH_FALLBACK_TEXT, 'success');
    }
  }
  async function verifySwitchedSession(sw) {
    const isCurrent = () => !closed && !sw.cancelled && accountSwitch === sw && sw.token === generation && sw.entry === entryId && !sw.redirecting;
    if (!isCurrent()) return;
    if (sw.activeCheckPromise) return sw.activeCheckPromise;
    const seq = ++sw.checkSeq;
    sw.busy = true;
    sw.uncertain = false;
    if (remaining('consent') === 0) cooldowns.delete('consent');
    feedbacks.delete('consent');
    renderControls();
    notice('이 브라우저에서 현재 계정을 로그아웃하고 있어요…', false, false, 'pending');
    const rawCheck = Promise.resolve()
      .then(() => sdk.auth.getSession())
      .then(result => ({ ok: true, result }), error => ({ ok: false, error }));
    const applyOutcome = async outcome => {
      if (!isCurrent() || seq !== sw.checkSeq) return;
      if (!outcome.ok || outcome.result?.error) {
        sw.busy = false;
        sw.uncertain = true;
        showSwitchFailureNotice(WEB_PLATFORM_SWITCH_UNCERTAIN_TEXT);
        return;
      }
      const currentSession = outcome.result?.data?.session ?? null;
      if (currentSession === null) {
        completeConfirmedSwitchSignOut(sw);
        return;
      }
      const currentUserId = currentSession?.user?.id || null;
      if (currentUserId && sw.subject && currentUserId !== sw.subject) {
        sw.cancelled = true;
        accountSwitch = null;
        abandonAuthorizationInUrl();
        renderControls();
        if (subject !== currentUserId) await applyAuthEvent('SIGNED_IN', currentSession);
        return;
      }
      sw.cancelled = true;
      accountSwitch = null;
      if (!isBoundPlatformStateLive(sw.expectedState) || !buildPlatformCancelUrl({ config, state: sw.expectedState })) {
        abandonAuthorizationInUrl();
        showStaleAuthorization(false, false);
        return;
      }
      showSwitchFailureNotice(WEB_PLATFORM_SWITCH_RETRY_TEXT);
    };
    const run = (async () => {
      let timer = null, timedOut = false;
      const raceResult = await Promise.race([
        rawCheck,
        new Promise(resolve => {
          timer = cooldownClock.setTimeout(() => {
            timedOut = true;
            resolve(null);
          }, 12000);
        }),
      ]);
      cooldownClock.clearTimeout(timer);
      if (timedOut) {
        if (!isCurrent() || seq !== sw.checkSeq) return;
        sw.busy = false;
        sw.uncertain = true;
        showSwitchFailureNotice(WEB_PLATFORM_SWITCH_UNCERTAIN_TEXT);
        void rawCheck.then(outcome => applyOutcome(outcome));
        return;
      }
      await applyOutcome(raceResult);
    })();
    sw.activeCheckPromise = run;
    try {
      await run;
    } finally {
      if (sw.activeCheckPromise === run) sw.activeCheckPromise = null;
    }
  }
  async function switchConsentAccount() {
    if (closed || preview || staleRecovery || abandonedAuthorization || consentOperation || authOperation || $('consent')?.hidden) return;
    if (window.top !== window.self) return;
    if (accountSwitch) {
      if (accountSwitch.redirecting) return;
      if (accountSwitch.signOutPromise) {
        if (!accountSwitch.busy) {
          accountSwitch.busy = true;
          if (remaining('consent') === 0) cooldowns.delete('consent');
          feedbacks.delete('consent');
          renderControls();
          notice('이 브라우저에서 현재 계정을 로그아웃하고 있어요…', false, false, 'pending');
          armSwitchSignOutTimer(accountSwitch);
        }
        return accountSwitch.signOutPromise;
      }
      return verifySwitchedSession(accountSwitch);
    }
    const activePreauthorized = consentTarget && typeof consentTarget === 'object' && consentTarget.kind === 'platform-web' ? consentTarget : null;
    const activeDetailsConsent = !activePreauthorized && details && platformConsent ? platformConsent : null;
    const expectedState = activePreauthorized?.state || activeDetailsConsent?.intent?.state || null;
    if (!expectedState) return;
    const switchingSubject = session?.user?.id || subject || null;
    switchAbandonedSubject = switchingSubject || '__unknown__';
    if (!isBoundPlatformStateLive(expectedState) || !buildPlatformCancelUrl({ config, state: expectedState })) {
      abandonAuthorizationInUrl();
      showStaleAuthorization(false, false);
      return;
    }
    markPlatformResumeAccountSwitch(resolvePlatformStore(), expectedState, { now: cooldownClock.now() });
    const sw = {
      subject: switchingSubject,
      expectedState,
      token: generation,
      entry: entryId,
      signOutPromise: null,
      activeCheckPromise: null,
      busy: true,
      uncertain: false,
      redirecting: false,
      cancelled: false,
      checkSeq: 0,
    };
    accountSwitch = sw;
    if (remaining('consent') === 0) cooldowns.delete('consent');
    feedbacks.delete('consent');
    renderControls();
    notice('이 브라우저에서 현재 계정을 로그아웃하고 있어요…', false, false, 'pending');
    armSwitchSignOutTimer(sw);
    const pipeline = Promise.resolve()
      .then(() => sdk.auth.signOut({ scope: 'local' }))
      .then(() => {}, () => {})
      .then(async () => {
        disarmSwitchUiTimer();
        sw.signOutPromise = null;
        await verifySwitchedSession(sw);
      });
    sw.signOutPromise = pipeline;
    return pipeline;
  }
  async function enter() {
    if (closed) return;
    if (switchAbandonedSubject && (!session || session.user?.id !== switchAbandonedSubject)) {
      abandonAuthorizationInUrl();
    }
    if (!session && isAuthAbandoned()) {
      closeSwitchWithoutForm(WEB_PLATFORM_SWITCH_FALLBACK_TEXT, 'info');
      return;
    }
    view?.stop();view = null;consentTarget = null;platformConsent = null;disarmDeviceWait();$('consent').hidden = true;$('account').hidden = true;$('account-profile').hidden = true;
    // The restart card belongs to one signed-in account; sign-out or another account starts clean.
    if (staleRecovery && staleRecovery.subject !== (session?.user?.id || null)) staleRecovery = null;
    const restartCard = $('connection-restart');if (restartCard) restartCard.hidden = true;
    google?.showAccount(false);security?.hide();
    if ($('account-next')) $('account-next').hidden = true;
    const token = generation, entry = ++entryId;
    const check = () => { guarded(token)();if (entry !== entryId) throw Object.assign(new Error('로그인 화면이 바뀌었어요.'), { code: 'ACCOUNT_CHANGED' }); };
    if (isAuthAbandoned()) {
      recoveryLink = null;emailChangeLink = null;recoveryReady = false;
      if (mode === 'reset' || mode === 'email-change') mode = 'login';
    }
    // An old stored session cannot authorize a callback whose exchange is still unresolved.
    if (hadCallback && !initializationFinished) { callbackEntryPending = true;$('auth-panel').hidden = false;setMode(mode);return; }
    callbackEntryPending = false;
    if (mode === 'reset' && session && !recoveryLink && !recoveryReady) {
      if (recoveryGrace(session.user?.id)) recoveryReady = true;
      else { mode = 'login';focusSecurity = true; }
    }
    // A signed-in browser that opens ?view=recover (a security mail's 「비밀번호 다시 정하기」, the PC app's 「비밀번호를 잊었어요」)
    // has nothing to fill in the mail form: once Auth confirms the session it lands on 「로그인과 보안」 (below, at security.show).
    // A stored session Auth has already ended signs out and falls back to the mail form. Only the address this page opened with
    // counts, until a signed-out page is drawn or the landing is shown: a mail form opened by a tap and then signed in from another tab stays quiet.
    const recoverSignedIn = recoverLanding && mode === 'recover' && Boolean(session);
    if (!session || mode === 'reset' || mode === 'email-change') {
      if (!session) recoverLanding = false;
      if (!session && mode === 'login' && !preview && window.top === window.self && authorizationId && !abandonedAuthorization && !callbackBlocked && !hadCallback && !startupError) {
        const platformStore = resolvePlatformStore();
        const boundResume = readBoundPlatformLoginIntent({ storage: platformStore, config, now: cooldownClock.now() });
        if (boundResume?.intent?.method === PLATFORM_RESUME_METHOD && !hasLiveForeignPending(platformStore, boundResume.intent.createdAt)) {
          const cancelUrl = buildPlatformCancelUrl({ config, state: boundResume.intent.state });
          if (cancelUrl) {
            platformRedirecting = true;
            syncPlatformVisualContext();
            location.assign(cancelUrl);
            return;
          }
        }
      }
      $('auth-panel').hidden = false;setMode(mode);
      if (mode !== 'reset' && mode !== 'email-change' && landingNotice) { const { text, error } = landingNotice;landingNotice = null;notice(error ? text : text + ' 이 기기에서 로그인하지 않아도 돼요.', error, true, error ? 'error' : 'success');return; }
      // Every step's form says what to do itself (the heading and the line under it — for the mail-link steps, the one tap and
      // the two new-password fields too): the status line stays quiet until there is news, so nothing is said twice (A 한 칸).
      notice('', false, false, 'idle');
      return;
    }
    $('auth-panel').hidden = true;
    syncPlatformVisualContext();
    if (abandonedAuthorization) renderControls();
    notice('로그인 정보를 확인하고 내 계정을 불러오고 있어요…', false, false, 'pending');
    try {
      // Auth answers for this tab's own SDK session, and only that session can open the account: every later request (password,
      // e-mail, app connection) goes with it. A sign-in in another tab of this browser arrives here as an event a moment before the
      // session stored here follows (none yet, or the one stored before), so the SDK is asked again a few times while it catches up
      // (0.1 · 0.2 · 0.4 · 0.8 s); if it never becomes the event's account (a browser whose tabs keep their own session), the tab
      // closes as before. The event's own token is never used to ask (11-12 — Fable r2 P1 · P2).
      const mine = reply => !reply?.error && typeof reply?.data?.user?.id === 'string' && !!reply.data.user.id && reply.data.user.id === session?.user?.id;
      let checked = await bounded(sdk.auth.getUser());check();
      for (const wait of [100, 200, 400, 800]) {
        if (mine(checked)) break;
        await new Promise(resolve => cooldownClock.setTimeout(resolve, wait));check();
        checked = await bounded(sdk.auth.getUser());check();
      }
      if (!mine(checked)) throw new Error('로그인 상태를 확인하지 못했어요. 다시 로그인해 주세요.');
      const verified = checked.data.user;
      if (abandonedAuthorization || authorizationId && !callbackBlocked && switchAbandonedSubject && verified.id !== switchAbandonedSubject) {
        abandonAuthorizationInUrl();
        showStaleAuthorization(false, false);
        return;
      }
      if (!await google.check(verified, check)) { $('auth-panel').hidden = true;activePlatformAuthHint = null;syncPlatformVisualContext({ refreshAuth: true });return; }check();
      // Only a sign-in that reached the account counts: a Google sign-in that just came back (not a link to an account
      // already signed in) and finished any sign-up step, or this tab's password sign-in. A first Google visit that
      // stops at the sign-up step records nothing until that step is done (the flag waits in google-auth until then).
      if (google.takeSignedIn?.()) { pendingMethod = 'google';freshSessionUserId = verified.id;clearPlatformAutoLoginPause(recentStore); }
      const verifiedEmail = normalizeEmail(verified.email);
      if (signupPending && (!signupPending.authorizationId || signupPending.authorizationId !== authorizationId || cooldownClock.now() > signupPending.until)) signupPending = null;
      if (signupPending && verifiedEmail && verifiedEmail === signupPending.email) {
        freshSessionUserId = verified.id;
        pendingMethod ||= 'email';
        signupPending = null;
        clearPlatformAutoLoginPause(recentStore);
        try { resolvePlatformStore()?.removeItem(SIGNUP_CONFIRM_KEY); } catch {}
      } else {
        if (signupPending) signupPending = null;
        if (hadCallback && !callbackBlocked && !initialUrl.searchParams.has('google_flow') && !recoveryRequested && requestedView !== 'security' && authorizationId && verifiedEmail) {
          let matchedConfirm = false;
          try {
            const store = resolvePlatformStore(), rawConfirm = store?.getItem(SIGNUP_CONFIRM_KEY);
            if (rawConfirm) {
              const parsedConfirm = JSON.parse(rawConfirm);
              if (parsedConfirm?.v === 1 && parsedConfirm.authorizationId === authorizationId && typeof parsedConfirm.salt === 'string' && typeof parsedConfirm.digest === 'string' && Number.isFinite(parsedConfirm.until) && parsedConfirm.until >= cooldownClock.now()) {
                const computed = await digestSignupEmail(parsedConfirm.salt, verifiedEmail);check();
                matchedConfirm = computed === parsedConfirm.digest;
              }
              if (matchedConfirm || !Number.isFinite(parsedConfirm?.until) || parsedConfirm.until < cooldownClock.now()) store?.removeItem(SIGNUP_CONFIRM_KEY);
            }
          } catch {}
          if (matchedConfirm) {
            freshSessionUserId = verified.id;
            pendingMethod ||= 'email';
            clearPlatformAutoLoginPause(recentStore);
          }
        }
      }
      // A Google added from 「로그인과 보안」 came back on this account: say so once the account is drawn (the ways-in row now names its
      // address, 2026-11-12). Held here, not in landingNotice, so an account load that fails drops it with this entry (Fable FA1).
      const addedGoogle = google.takeLinked?.() === true;
      if (pendingMethod) { writeRecentLogin(pendingMethod, verified.email, { storage: recentStore, realm: recentRealm });pendingMethod = null; }
      else if (!recent()) { const ways = signInMethods(verified);if (ways.email !== ways.google) writeRecentLogin(ways.google ? 'google' : 'email', verified.email, { storage: recentStore, realm: recentRealm }); }
      // Only local pending-owner validation is awaited. Tracking never adds an authentication request.
      const conversionHeaders=await signupConversion?.confirmedHeaders(checked.data.user)||{};check();
      void signupConversion?.confirmedUser(checked.data.user);
      // The sign-in Workspace asked for is done: the app request goes on as before, and the line is not shown again.
      useReauthPrompt();
      if (authorizationId && !callbackBlocked) {
        // A repeated auth event for the same account shows the restart card again; the gone request is never retried.
        if (staleRecovery?.subject === verified.id) { showStaleAuthorization(staleRecovery.path, staleRecovery.device);return; }
        await loadConsent(check);return;
      }
      activePlatformAuthHint = null;syncPlatformVisualContext({ refreshAuth: true });
      const client = accountFactory({ url: config.accountApiUrl, anonKey: config.supabasePublishableKey, product: 'platform', guard: check,
        getAccessToken: () => session?.access_token, refresh: async () => { const result = await bounded(sdk.auth.refreshSession());check();session = result.data?.session;return session?.access_token; },
        fetch: (url,options) => {
          const target=new URL(url),expected=new URL(config.accountApiUrl);
          const accountGet=target.origin===expected.origin&&target.pathname==='/functions/v1/synk-account'&&!target.search&&(!options.method||options.method==='GET');
          return fetch(url,accountGet?{...options,headers:{...options.headers,...conversionHeaders}}:options);
        } });
      view = createPortalAccount({ client, user: verified, guard: check, notice, preview, logout: (note, request) => logout(note, request, check) });await view.load();check();
      syncPlatformVisualContext({ refreshAuth: true });
      notice(preview ? '합성 계정 화면 예시 · 실제 로그인이나 서버 연결이 아니에요.' : '로그인됐어요. 아래에서 내 계정을 보고 바꿀 수 있어요.', false, false, 'success');
      if ($('account-next')) $('account-next').hidden = preview || callbackBlocked;
      google.showAccount(!preview);
      if (recoverSignedIn) { recoverLanding = false;mode = 'login';landingNotice ??= { text: `이 브라우저는 ${verified.email || '다른'} 계정에 로그인돼 있어요. 이 계정이면 아래 「로그인과 보안」에서 비밀번호를 바꾸거나 재설정 메일을 받고, 다른 계정이면 로그아웃한 뒤 「비밀번호를 잊었어요」로 메일을 받아 주세요.`, error: false }; }
      security.show(verified, { focus: focusSecurity || recoverSignedIn, section: securitySection });focusSecurity = false;
      if (landingNotice) { const { text, error } = landingNotice;landingNotice = null;notice(text, error, true, error ? 'error' : 'success'); }
      else if (addedGoogle) notice('Google 계정을 더했어요. 이제 그 Google로도 로그인할 수 있어요.', false, true, 'success');
    } catch (error) {
      if (token !== generation || entry !== entryId || error.code === 'ACCOUNT_CHANGED') return;
      if (isAuthAbandoned()) {
        session = null;
        subject = null;
        closeSwitchWithoutForm(WEB_PLATFORM_SWITCH_FALLBACK_TEXT, 'info');
        return;
      }
      view?.stop();view = null;security.hide();mode = 'login';$('auth-panel').hidden = false;setMode(mode);report(error);
    }
  }
  async function logout(note, request = {}, check) {
    check();if (authOperation || closed) return;
    const serverTerminationRequested = request.scope === 'all' || !!request.sessionId;
    let accessToken = session?.access_token;
    const operation = { generation: ++generation };
    logoutPending = operation;signedOutSubject = subject;authOperation = true;
    const current = () => !closed && operation.generation === generation;
    // Fence ordinary requests before either remote revocation or SDK storage cleanup can await.
    if (accountSwitch) { disarmSwitchUiTimer();accountSwitch.cancelled = true;accountSwitch = null; }
    view?.stop();view = null;session = null;subject = null;freshSessionUserId = null;signupPending = null;platformConsent = null;activePlatformAuthHint = null;emailOpenedByPlatformHint = false;emailPanel = null;userTouchedAuth = true;consentOperation = null;clearCooldowns();disarmDeviceWait();disarmPlatformAuthExpiry();syncPlatformVisualContext({ refreshAuth: true });
    google?.reset();
    // Leaving every SYNK app means leaving this device too: the 「지난번 로그인」 hint goes with it.
    if (request.scope === 'all') forgetRecentLogin({ storage: recentStore, realm: recentRealm });
    clearPlatformAutoLoginPause(recentStore);
    authOperation = true;
    mode = 'login';void enter();
    notice('현재 계정 화면을 닫았어요. 브라우저 로그인 저장과 서버의 연결 종료를 확인하고 있어요…', false, false, 'pending');
    const revoke = (async () => {
      try {
        const revoker = accountFactory({ url: config.accountApiUrl, anonKey: config.supabasePublishableKey, product: 'platform',
          guard: () => { if (!current() || !accessToken) throw Object.assign(new Error('로그인 상태가 바뀌었어요.'), { code: 'ACCOUNT_CHANGED' }); },
          getAccessToken: () => accessToken });
        // Never refresh the SDK session while signing it out.
        if (request.scope === 'all') { const result = await revoker.revokeAll();return result.refreshRevoked === true && result.legacyAccessGuard === true; }
        if (request.sessionId) { const result = await revoker.revokeSession(request.sessionId);return result.refreshRevoked === true; }
      } catch { /* Local cleanup is independent of the server result. */ }
      finally { accessToken = null; }
      return false;
    })();
    let cleared = false, complete = false;
    try {
      // Preserve the credential until the central fence and provider revocation have a result.
      // A failed or stalled server request must still proceed to this browser's SDK cleanup.
      try { complete = await bounded(revoke); } catch { /* Report incomplete server revocation below. */ }
      if (!current()) return;
      let sdkSettled = false;
      const sdkCleanup = (async () => sdk.auth.signOut({ scope: 'local' }))().then(
        result => { sdkSettled = true;return result; }, error => { sdkSettled = true;throw error; });
      // Keep this tab's sign-in locked until the actual SDK promise settles, even after a timeout.
      try { await bounded(sdkCleanup); } catch {
        if (!sdkSettled && current()) notice('현재 화면은 닫았지만 브라우저의 로그인 종료가 아직 끝나지 않았어요. 이 창을 닫았다가 다시 열어 로그아웃됐는지 봐 주세요.', true);
        await sdkCleanup.catch(() => {});
      }
      if (current()) {
        const version = authVersion;
        try { const result = await bounded(sdk.auth.getSession());if (current() && version === authVersion) cleared = !result.error && result.data?.session === null; } catch {}
      }
    } finally {
      if (logoutPending === operation) {
        logoutPending = null;authOperation = false;
        if (!closed) { if (!current()) await enter();renderControls(); }
      }
    }
    // A different account or a new login intent owns its own screen and notice.
    if (!current()) return;
    notice(!cleared ? '현재 화면은 닫았지만 브라우저의 로그인 저장이 지워졌는지 확인하지 못했어요. 창을 닫고 연결 후 다시 확인해 주세요.'
      : note || (preview ? '예시 계정을 닫았어요. 실제 다른 제품의 로그인은 종료하지 않았어요.'
        : serverTerminationRequested && !complete ? '이 브라우저에서 로그아웃했어요. 서버의 로그인 종료는 연결 후 다시 확인해 주세요.'
        : request.scope === 'all' ? '모든 제품에 로그인 종료를 요청하고 이 브라우저에서 로그아웃했어요.' : '이 브라우저에서 로그아웃했어요.'), !cleared || !preview && serverTerminationRequested && !complete);
  }
  document.querySelectorAll('[data-view]').forEach(button => { button.onclick = () => {
    if (closed || authOperation || isAuthAbandoned()) return;
    userTouchedAuth = true;
    // Coming back from the password steps is still the e-mail way.
    if (!CHOICE_MODES.has(mode) && button.dataset.view === 'login') emailPanel = true;
    setMode(button.dataset.view);
    // The pressed link hides in its own step; the keyboard moves to the step's first control.
    if (!emailOpen()) ($('google-login')?.disabled ? $('email-method') : $('google-login'))?.focus?.();
    else if (!$('email').closest('label')?.hidden) $('email').focus?.();else $('password').focus?.();
    if (hadCallback && !initializationFinished) { showCallbackWaiting();return; }
    if (cooldowns.has(mode)) { notice(cooldownMessage(mode), true);noticeScope = mode;tickCooldowns(); }
    // The step's own heading already says what to fill in.
    else notice('', false, false, 'idle');
  }; });
  // Small helps on the form: show what was typed, warn about Caps Lock, forget this device's hint, resend a sign-up mail.
  for (const id of ['password', 'password-confirm']) {
    const toggle = $(`${id}-toggle`);
    if (toggle) toggle.onclick = () => { userTouchedAuth = true;const shown = $(id).type === 'password';$(id).type = shown ? 'text' : 'password';toggle.setAttribute('aria-pressed', String(shown)); };
    const caps = on => { $('caps-warning').hidden = !on;if (on) $(id).setAttribute('aria-describedby', 'caps-warning');else $(id).removeAttribute?.('aria-describedby'); };
    $(id).onkeyup = $(id).onkeydown = event => { if (typeof event?.getModifierState === 'function') caps(event.getModifierState('CapsLock')); };
    $(id).oninput = () => { userTouchedAuth = true; };
    $(id).onblur = () => caps(false);
  }
  $('email').oninput = () => { userTouchedAuth = true;renderControls(); };
  if ($('email-method')) $('email-method').onclick = () => {
    if (closed || authOperation || isAuthAbandoned() || !CHOICE_MODES.has(mode)) return;
    userTouchedAuth = true;
    emailPanel = !emailOpen();syncPlatformVisualContext({ refreshAuth: true });
    if (emailOpen()) ($('email').value && mode === 'login' ? $('password') : $('email')).focus?.();
  };
  $('recent-login-forget').onclick = () => {
    userTouchedAuth = true;
    // The fields stay as they are; only the hint goes.
    if (emailPanel === null) emailPanel = emailOpen();
    const last = recent();forgetRecentLogin({ storage: recentStore, realm: recentRealm });
    if (last?.email && $('email').value.trim() === last.email) $('email').value = '';
    setMode(mode);notice('이 기기에 남은 지난번 로그인 기록을 지웠어요.', false, false, 'success');(emailOpen() ? $('email') : $('email-method'))?.focus?.();
  };
  $('resend-confirm').onclick = async () => {
    if (closed || authOperation || isAuthAbandoned() || remaining('resend') > 0 || !['login', 'signup'].includes(mode)) return;
    userTouchedAuth = true;
    const email = $('email').value.trim(), token = generation;if (!email) { notice('확인 메일을 받을 이메일을 넣어 주세요.', true, true);return; }
    authOperation = true;renderControls();notice('확인 메일을 다시 요청하고 있어요…', false, false, 'pending');
    try {
      const callback = new URL(config.portalUrl);if (authorizationId && !abandonedAuthorization) callback.searchParams.set('authorization_id', authorizationId);
      const result = await bounded(sdk.auth.resend({ type: 'signup', email, options: { emailRedirectTo: callback.href } }));
      if (closed || token !== generation) return;if (result?.error) throw result.error;
      feedbacks.delete(mode);notice('확인 메일을 다시 요청했어요. 메일함에서 메일을 열고 안의 단추를 눌러 주세요. 안 보이면 스팸함도 봐 주세요.', false, true, 'success');
    } catch (error) { if (!closed && token === generation) report(error, 'resend'); }
    finally { authOperation = false;renderControls(); }
  };
  $('auth-form').onsubmit = async event => {
    event.preventDefault();if (closed || authOperation || isAuthAbandoned() || remaining(mode) > 0) return;
    userTouchedAuth = true;
    if (hadCallback && !initializationFinished) { showCallbackWaiting(true);return; }
    const requestMode = mode, token = ++generation, requestStartedAt = Date.now(), verifying = resetLinkStep(), confirmingEmail = emailChangeStep(), previous = session?.user || null;
    authOperation = true;cooldowns.delete(requestMode);$('resend-confirm').hidden = true;feedbacks.set(requestMode, { text: '요청을 보내고 있어요. 잠시만 기다려 주세요.', kind: 'pending' });renderControls();notice('요청을 보내고 있어요. 잠시만 기다려 주세요.', false, false, 'pending');
    try {
      let result;
      const email = $('email').value.trim(), password = $('password').value;
      const resetProblem = requestMode === 'reset' && !verifying ? passwordProblem({ next: password, confirm: $('password-confirm').value, needsCurrent: false }) : null;
      if (resetProblem) throw new Error(resetProblem);
      const callback = new URL(config.portalUrl);if (authorizationId && !abandonedAuthorization) callback.searchParams.set('authorization_id', authorizationId);
      // The sign-up choices travel with the account (user_metadata.synk_signup): the account server starts
      // learning storage on the first sign-in only when the person ticked it here (SYNK-talk synk-auth.js).
      if (requestMode === 'signup' && !$('signup-age').checked) throw new Error('만 14세 이상만 가입할 수 있어요. 확인란을 선택해 주세요.');
      if (requestMode === 'signup') result = await sdk.auth.signUp({ email, password, options: { emailRedirectTo: callback.href,
        data: { synk_signup: { version: 'synk-signup-1', learning: $('signup-learning').checked, age14: true } } } });
      else if (requestMode === 'recover') { callback.searchParams.set('view', 'reset');result = await sdk.auth.resetPasswordForEmail(email, { redirectTo: callback.href }); }
      // This tab may have just signed this account out; its recovery link still opens it.
      else if (verifying) { signedOutSubject = null;result = await sdk.auth.verifyOtp({ type: 'recovery', token_hash: recoveryLink }); }
      else if (confirmingEmail) { signedOutSubject = null;result = await sdk.auth.verifyOtp({ type: 'email_change', token_hash: emailChangeLink }); }
      else if (requestMode === 'reset') result = await sdk.auth.updateUser({ password });
      else result = await sdk.auth.signInWithPassword({ email, password });
      if (closed) return;
      if (mode !== requestMode || token !== generation && (!result.data?.session?.user?.id || result.data.session.user.id !== subject)) { await enter();return; }
      // An expired or used link ends here; a network failure keeps the link for another tap.
      if (verifying && result.error && !authRateLimit(result.error) && result.error.status >= 400 && result.error.status < 500) { await recoveryLinkFailed();return; }
      if (confirmingEmail && result.error && !authRateLimit(result.error) && result.error.status >= 400 && result.error.status < 500) { await emailChangeLinkFailed();return; }
      if (result.error) throw result.error;
      callbackBlocked = false;callbackError = null;google?.clearCallback();
      if (requestMode === 'signup') void signupConversion?.rememberEmail(result, requestStartedAt);
      $('password').value = '';$('password-confirm').value = '';
      if (verifying) {
        const recovered = result.data?.session?.user;
        if (result.data?.session?.access_token) { if (recovered?.id !== subject) generation++;session = result.data.session;subject = recovered?.id || null; }
        recoveryReady = true;recoveryLink = null;rememberRecovery(recovered?.id);feedbacks.delete('reset');
        recoveredOver = previous?.id && previous.id !== recovered?.id ? previous.email || '다른' : null;
        mode = 'reset';await enter();$('password').focus?.();
      }
      // The first address answers with a message only; the second changes the e-mail and returns a session for it.
      else if (confirmingEmail) {
        const changed = result.data?.session?.access_token ? result.data.session.user : null;
        emailChangeLink = null;feedbacks.delete('email-change');mode = 'login';focusSecurity = true;
        if (changed) {
          if (changed.id !== subject) generation++;session = result.data.session;subject = changed.id || null;
          const over = previous?.id && previous.id !== changed.id ? previous.email || '다른' : null;
          landingNotice = { text: `이메일 변경을 마쳤어요. 앞으로는 ${changed.email || '새'} 주소로 로그인해요.${over ? ` 이 브라우저에 로그인돼 있던 ${over} 계정 대신 이 계정으로 로그인했어요.` : ''}`, error: false };
        }
        else landingNotice = { text: '이 주소를 확인했어요. 다른 주소로 간 메일의 「변경 확인하기」도 눌러 주세요. 둘 다 누르면 로그인 이메일이 바뀌어요.', error: false };
        await enter();
      }
      else if (requestMode === 'recover' || requestMode === 'signup' && !result.data?.session) {
        if (requestMode === 'signup') {
          const normalizedSignupEmail = normalizeEmail(email);
          signupPending = normalizedSignupEmail && authorizationId && !abandonedAuthorization ? { email: normalizedSignupEmail, authorizationId, until: cooldownClock.now() + SIGNUP_CONFIRM_TTL } : null;
          if (signupPending) {
            try {
              const salt = makeSignupSalt(), digest = await digestSignupEmail(salt, normalizedSignupEmail);
              if (closed) return;
              resolvePlatformStore()?.setItem(SIGNUP_CONFIRM_KEY, JSON.stringify({ v: 1, authorizationId, salt, digest, until: signupPending.until }));
            } catch { /* in-memory confirmation still holds in this tab */ }
          }
        }
        const text = `${requestMode === 'signup' ? '가입 확인 메일을 요청했어요.' : '비밀번호 재설정 메일을 요청했어요.'} 메일함에서 메일을 열고 안에 있는 단추를 눌러 주세요. 안 보이면 스팸함도 보고, 그래도 없으면 아래 단추로 다시 보내 주세요.`;
        sent = { mode: requestMode, email };feedbacks.set(requestMode, { text, kind: 'success' });notice(text, false, true, 'success');
        // A sign-up mail is sent again by address alone (the password field was just emptied).
        if (requestMode === 'signup') $('resend-confirm').hidden = false;
      }
      else if (requestMode === 'reset') {
        // A new password is the way back in next time.
        if (session?.user?.email) writeRecentLogin('email', session.user.email, { storage: recentStore, realm: recentRealm });
        mode = 'login';feedbacks.delete('reset');recoveryReady = false;recoveredOver = null;rememberRecovery(null);
        const clean = new URL(location.href);clean.searchParams.delete('view');window.history?.replaceState(window.history.state, '', clean.href);
        await enter();if (!$('account').hidden) notice('새 비밀번호를 저장했어요. 다른 기기와 앱(PC 앱·SYNK LEVEL 포함)에서는 새 비밀번호로 다시 로그인해 주세요.', false, true, 'success');
        void tidySessions(generation);
      }
      else { signedOutSubject = null;session = result.data.session;generation++;subject = session?.user?.id;freshSessionUserId = subject || null;signupPending = null;clearPlatformAutoLoginPause(recentStore);clearCooldowns();pendingMethod = 'email';await enter(); }
    } catch (error) {
      if (token === generation && mode === requestMode) {
        report(error, requestMode);
        // An unconfirmed sign-up can ask for its mail again from here.
        if (requestMode === 'login' && (error?.code === 'email_not_confirmed' || /email not confirmed/i.test(error?.message || ''))) $('resend-confirm').hidden = false;
      } else if (!closed) await enter();
    }
    finally { authOperation = false;renderControls(); }
  };
  for (const [id, method] of [['approve', 'approveAuthorization'], ['deny', 'denyAuthorization']]) $(id).onclick = () => respondToAuthorization(method);
  if ($('consent-switch')) $('consent-switch').onclick = () => switchConsentAccount();
  const onPlatformWindowSync = event => {
    if (closed) return;
    if (event?.type === 'visibilitychange' && document.hidden) {
      platformOrb?.pause?.();
      return;
    }
    syncPlatformVisualContext();
  };
  window.addEventListener('storage', onPlatformWindowSync);
  window.addEventListener('focus', onPlatformWindowSync);
  window.addEventListener('visibilitychange', onPlatformWindowSync);
  window.addEventListener('pagehide', () => {
    closed = true;generation++;platformOrb?.pause?.();google?.stop();security.stop();view?.stop();
    disarmSwitchUiTimer();if (accountSwitch) { accountSwitch.cancelled = true;accountSwitch = null; }
    consentOperation = null;clearCooldowns();disarmDeviceWait();disarmPlatformAuthExpiry();
    window.removeEventListener('storage', onPlatformWindowSync);
    window.removeEventListener('focus', onPlatformWindowSync);
    window.removeEventListener('visibilitychange', onPlatformWindowSync);
  });
  window.addEventListener('pageshow', event => { if(event.persisted) location.reload(); });
  const showStartupError = error => {
    if (hadCallback && !initializationFinished) { showCallbackWaiting(true);return; }
    activePlatformAuthHint = null;syncPlatformVisualContext({ refreshAuth: true });
    if ($('account-next')) $('account-next').hidden = true;
    const retained = !$('account').hidden;
    const text = error?.code === 'GOOGLE_CALLBACK_INCOMPLETE'
      ? authErrorMessage(error) + (retained ? ' 현재 로그인된 SYNK 계정은 유지했어요.' : '')
      : error?.code === 'AUTH_RECOVERY_CALLBACK' && retained
      ? '이 재설정 링크는 만료됐거나 다른 브라우저에서 요청한 링크예요. 아래 「로그인과 보안」에서 재설정 메일을 다시 받아 주세요.'
      : requestedView === 'security' && hadCallback
      ? '이메일 변경 확인 링크를 이 브라우저에서 마무리하지 못했어요. 두 메일의 단추를 모두 눌렀다면 변경은 이미 끝났을 수 있어요. 로그인해서 「로그인과 보안」의 이메일을 확인해 주세요.'
      : hadCallback && retained
      ? '확인 링크가 만료되었거나 이 브라우저에서 처리할 수 없어요. 현재 로그인된 계정을 확인해 주세요. 다른 계정으로 로그인하려면 아래에서 먼저 로그아웃해 주세요.'
      : authErrorMessage(error) + (retained ? ' 현재 로그인된 계정은 유지했어요.' : '');
    if (error?.code !== 'GOOGLE_CALLBACK_INCOMPLETE') feedbacks.set(mode, { text, kind: 'error' });
    notice(text, true, true);renderControls();
  };
  async function applyAuthEvent(event, value) {
    if (closed || accountSwitch?.redirecting) return;
    if (accountSwitch && !accountSwitch.cancelled && (!value?.user?.id || value.user.id === accountSwitch.subject)) return;
    // Even when storage cleanup fails, focus/refresh cannot undo this tab's explicit logout.
    // A successful new sign-in request can authorize this account again.
    if (signedOutSubject && value?.user?.id === signedOutSubject) return;
    authVersion++;const next = value?.user?.id || null, changed = next !== subject;
    if (changed) {
      generation++;subject = next;if (next !== freshSessionUserId) freshSessionUserId = null;
      if (accountSwitch) { disarmSwitchUiTimer();accountSwitch.cancelled = true;accountSwitch = null; }
      if (switchAbandonedSubject && (!next || next !== switchAbandonedSubject)) abandonAuthorizationInUrl();
      google?.reset();security.hide();view?.stop();consentOperation = null;consentTarget = null;platformConsent = null;clearCooldowns();disarmDeviceWait();staleRecovery = null;const restartCard = $('connection-restart');if (restartCard) restartCard.hidden = true;
    }
    session = value;
    const allowRecovery = event === 'PASSWORD_RECOVERY' && !isAuthAbandoned();
    if (allowRecovery) { mode = 'reset';recoveryReady = true;rememberRecovery(next); }
    const version = authVersion, token = generation, awaitingCallback = hadCallback && !initializationFinished;
    // SIGNED_IN may precede the SDK's URL cleanup. Judge only its final initialize result.
    if (awaitingCallback) await initializationPromise;
    if (closed || version !== authVersion || token !== generation) return;
    // SIGNED_IN also fires when a signed-in tab regains focus. Keep the current screen and notice.
    if (!initializing && !authOperation && (changed || allowRecovery || awaitingCallback || callbackEntryPending)) {
      if (callbackError) setMode(recoveryRequested && !session ? 'recover' : 'login');
      await enter();
      if (!closed && token === generation && callbackError) showStartupError(callbackError);
    }
  }
  async function maybeApplyPlatformEntryHint() {
    if (closed || preview || isAuthAbandoned() || portalEntryHintHandled || !initialEntrySettled || initializing || userTouchedAuth || session || startupError || callbackBlocked || callbackError || hadCallback) return;
    if (window.top !== window.self || !CHOICE_MODES.has(mode) || feedbacks.has(mode) || cooldowns.has(mode)) return;
    const hint = resolvePlatformPortalEntryHint({
      storage: resolvePlatformStore(),
      config,
      authorizationId,
      requestSeen,
      hadCallback,
      url: initialUrl.href,
      now: cooldownClock.now(),
    });
    if (!hint || hint.method === PLATFORM_RESUME_METHOD) { activePlatformAuthHint = null;syncPlatformVisualContext({ refreshAuth: true });portalEntryHintHandled = true;return; }
    if (hint.method === 'email') {
      portalEntryHintHandled = true;
      emailPanel = true;
      if (!requestedView && mode !== 'login') setMode('login');
      else syncPlatformVisualContext({ refreshAuth: true });
      ($('email')?.value && mode === 'login' ? $('password') : $('email'))?.focus?.();
      return;
    }
    if (hint.method === 'signup') {
      if (!requestedView && mode !== 'signup') setMode('signup');
      if (googleAvailable === null && !emailOpen()) return;
      portalEntryHintHandled = true;
      if (emailOpen()) $('email')?.focus?.();
      else ($('google-login')?.disabled ? $('email-method') : $('google-login'))?.focus?.();
      return;
    }
    if (hint.method === 'google') {
      if (!requestedView && mode !== 'login') setMode('login');
      const seenDifferentAuthorization = priorSeenRequests.some(entry => entry.id !== authorizationId && entry.at >= hint.createdAt);
      const outcome = await google.autoStart({ state: hint.state, seenDifferentAuthorization });
      if (outcome.reason !== 'pending-settings') portalEntryHintHandled = true;
    }
  }
  sdk.auth.onAuthStateChange((event, value) => { queueMicrotask(() => { void applyAuthEvent(event, value).catch(report); }); });
  initializationPromise = Promise.resolve().then(() => sdk.auth.initialize?.()).then(result => result, error => ({ error })).then(result => {
    if (closed) return result;
    initializationFinished = true;
    if (hadCallback && (result?.error || new URL(location.href).searchParams.has('code') || initialUrl.searchParams.has('error') || initialFragment.has('error'))) {
      callbackBlocked = true;callbackError = { code: initialUrl.searchParams.has('google_flow') ? 'GOOGLE_CALLBACK_INCOMPLETE' : recoveryRequested ? 'AUTH_RECOVERY_CALLBACK' : 'AUTH_CALLBACK_INCOMPLETE',
        reason: initialUrl.searchParams.get('error_code') || initialFragment.get('error_code') || result?.error?.code,
        description: initialUrl.searchParams.get('error_description') || initialFragment.get('error_description') || '' };
      // An explicit failed exchange cannot authorize an app. Keep a separately
      // verified existing session usable; successful callbacks still validate the nonce/owner.
      if (callbackError.code === 'GOOGLE_CALLBACK_INCOMPLETE') google.clearCallback();
      if (callbackError.code === 'AUTH_RECOVERY_CALLBACK' || requestedView === 'security') focusSecurity = true;
      activePlatformAuthHint = null;syncPlatformVisualContext({ refreshAuth: true });
    }
    // The second e-mail-change confirmation returns here and signs this browser in with the changed address.
    else if (hadCallback && requestedView === 'security') landingNotice = { text: '이메일 변경 확인을 마쳤어요. 아래 「로그인과 보안」에서 지금 로그인 이메일을 확인해 주세요.', error: false };
    if (hadCallback) {
      const clean = cleanAuthCallbackUrl(location.href);if (clean !== location.href) window.history?.replaceState(window.history.state, '', clean);
      for (const [scope, feedback] of feedbacks) if (feedback.text === callbackWaitText) feedbacks.delete(scope);
    }
    renderControls();
    return callbackError ? { ...result, error: callbackError } : result;
  });
  if (hadCallback) showCallbackWaiting();
  startupError = null;
  try {
    const initialized = await bounded(initializationPromise);
    startupError = initialized?.error || null;
    const version = authVersion, result = await bounded(sdk.auth.getSession());
    if (version === authVersion) { session = result.data?.session;subject = session?.user?.id || null; }
    startupError ||= result.error;
  } catch (error) { startupError = error; }
  if (closed) return;
  if (startupError) mode = emailChangeLink ? 'email-change' : recoveryRequested && callbackBlocked && !session ? 'recover' : 'login';
  else if (mode === 'reset' && !session && !recoveryLink) { mode = 'recover';startupError = { code: 'AUTH_RECOVERY_REQUIRED' }; }
  initializing = false;setMode(mode);
  await enter().catch(report);
  initialEntrySettled = true;
  if (startupError) showStartupError(startupError);
  else if (!platformRedirecting) await maybeApplyPlatformEntryHint().catch(report);
}
