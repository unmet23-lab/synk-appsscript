// 로그인 길을 눌러 볼 때 쓰는 가짜 서버. 로그인(GoTrue 꼴), 계정, 선생님이 한 주소에서 답하고 계정 화면의 파일은 이 작업본의 것을 그대로 내준다.
// 요청은 모두 이 안에서 끝나 바깥으로는 아무것도 나가지 않는다. 사람과 비밀번호는 지어낸 것이고 주소는 example.com이다.
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';

export const SITE = 'https://synk.im', AUTH = 'https://auth.example.test', RESET = `pkce_${'a1'.repeat(28)}`;
export const CONFIG = { version: 1, supabaseUrl: AUTH, supabasePublishableKey: 'sb_publishable_synthetic', portalUrl: `${SITE}/id/`,
  clients: { world: { clientId: 'world-web', redirectUri: `${SITE}/account/client.html?product=world` } },
  authorizationClients: [{ product: 'world', clientId: 'world-web', redirectUris: [`${SITE}/world/`] }, { product: 'world', clientId: 'world-pc', redirectUris: ['http://127.0.0.1:43999/synk/oauth/world/callback'] }] };
/** PC 앱이 여는 로그인 주소. 이 PC로 돌아가는 요청이라 웹 앱과 달리 늘 「연결하기」를 기다린다 */
export const PC = `${SITE}/id/?authorization_id=pc-1`;
/** a는 이메일로 가입한 사람, u는 가입 메일을 아직 누르지 않은 사람, o는 구글로 막 처음 들어온 사람 */
export const PEOPLE = {
  a: { id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', email: 'bat.erdene@example.com', password: 'example-pass-1', way: 'email' },
  u: { id: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd', email: 'not.yet@example.com', password: 'example-pass-4', way: 'email', waiting: true },
  o: { id: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee', email: 'new.member@example.com', password: 'example-pass-3', way: 'google', joining: true },
};
/** 회원 이름. 플랫폼의 영어 사전에 있는 낱말과 일부러 같게 두었다. 화면의 말이 무엇이든 이름은 적으신 그대로여야 한다 */
export const NAME = '솔리오';
const ACCOUNT = path.join(import.meta.dirname, '../..'), GIVEN = process.argv.find((x) => x.startsWith('--site='))?.slice(7); // 공개 후보(patch-live.mjs가 지은 id/와 account/)를 먼저 내주고, 거기 없는 것은 이 작업본의 것이다
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.webmanifest': 'application/json' };
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': '*', 'Access-Control-Expose-Headers': '*' };

/**
 * now는 화면의 시계가 가리키는 때(ms). teacher(body, session)는 AI 선생님의 답이고 world(route, url)는 /world/와 거기서 부르는 나머지 파일을 내주는 길이다.
 * 답의 seen에는 화면이 보낸 것이 쌓인다. refuse를 켜면 다음 연결 허락 하나를 서버가 받지 못하고, cut을 켜면 다음 토큰 요청 하나가 끊기고, down을 켜 둔 동안은 계정을 불러오지 못하고('반'이면 반 목록만 깨진 답이 온다), end()는 지금까지의 로그인을 모두 끝낸다
 */
export async function serve(context, { now, teacher = null, world = null }) {
  const seen = { sent: [], authorize: 0, token: 0 }, sessions = new Map(), asks = new Map(), phones = new Map(), joined = new Set(), state = { cut: false, refuse: false, down: false, seen };
  const sec = Math.floor(now / 1000);
  asks.set('pc-1', { client: { id: 'world-pc', name: 'SYNK LEVEL' }, back: 'http://127.0.0.1:43999/synk/oauth/world/callback', state: 'pc' });
  sessions.set('example-old', { p: PEOPLE.a, live: true }); // 앱에 이미 있던 로그인. end()를 부르면 끝난다
  state.end = () => { for (const s of sessions.values()) s.live = false; };
  const user = (p) => ({ id: p.id, aud: 'authenticated', role: 'authenticated', email: p.email, created_at: '2026-10-01T00:00:00Z', user_metadata: {}, ...phones.get(p.id), app_metadata: { provider: p.way, providers: [p.way] },
    identities: [{ id: p.id + p.way, user_id: p.id, provider: p.way, identity_data: { email: p.email, sub: p.id }, created_at: '2026-10-01T00:00:00Z' }] });
  const issue = (p) => { const access = `example-access-${randomUUID()}`, refresh = `example-refresh-${randomUUID()}`; sessions.set(access, { p, refresh, live: true }); return { access_token: access, refresh_token: refresh, token_type: 'bearer', expires_in: 3600, expires_at: sec + 3600, user: user(p) }; };
  await context.route((url) => url.origin === AUTH || (url.origin === SITE && (world || /^\/(id|account|learning-hub|try)\//.test(url.pathname))), async (route) => {
    const request = route.request(), url = new URL(request.url()), at = url.pathname;
    const json = (status, body) => route.fulfill({ status, contentType: 'application/json', headers: { ...CORS, 'x-supabase-api-version': '2024-01-01' }, body: body === undefined ? '' : JSON.stringify(body) });
    const fail = (status, code, message) => json(status, { code, error_code: code, msg: message, message });
    const file = (name) => { const given = GIVEN && path.join(GIVEN, at.endsWith('/') ? `${at}index.html` : at), where = given && fs.existsSync(given) ? given : path.join(ACCOUNT, name || 'index.html'); return fs.existsSync(where) && fs.statSync(where).isFile() ? route.fulfill({ contentType: MIME[path.extname(where)] ?? 'application/octet-stream', body: fs.readFileSync(where) }) : route.fulfill({ status: 404, body: '' }); };
    if (url.origin === SITE) {
      if (at === '/id/config.json' || at === '/account/config.json') return json(200, CONFIG);
      if (/^\/(try\/)?learning-hub\/|^\/id\/vendor\//.test(at)) return route.fulfill({ contentType: 'text/javascript', body: '' });
      return /^\/(id|account)\//.test(at) ? file(at.replace(/^\/(id|account)\//, '')) : world(route, url);
    }
    if (request.method() === 'OPTIONS') return json(204);
    const form = request.headers()['content-type']?.includes('x-www-form-urlencoded'), raw = request.postData() ?? '';
    const data = form ? Object.fromEntries(new URLSearchParams(raw)) : raw ? JSON.parse(raw) : {}, session = sessions.get((request.headers().authorization ?? '').replace(/^Bearer /, ''));
    seen.sent.push({ method: request.method(), url: url.href, body: raw });

    if (at === '/auth/v1/settings') return json(200, { external: { email: true, google: true }, disable_signup: false });
    if (at === '/auth/v1/oauth/authorize') {
      seen.authorize += 1;
      const id = `ask-${seen.authorize}`; asks.set(id, { back: url.searchParams.get('redirect_uri'), state: url.searchParams.get('state') });
      return route.fulfill({ contentType: 'text/html', body: `<!doctype html><title>-</title><script>location.replace(${JSON.stringify(`${CONFIG.portalUrl}?authorization_id=${id}`)})</script>` });
    }
    const connect = at.match(/^\/auth\/v1\/oauth\/authorizations\/([\w-]+)(\/consent)?$/);
    if (connect) {
      const ask = asks.get(connect[1]);
      if (!session?.live) return fail(401, 'session_not_found', 'Session not found');
      if (!ask) return fail(404, 'oauth_authorization_not_found', 'authorization not found');
      if (!connect[2]) return json(200, { authorization_id: connect[1], client: ask.client ?? { id: 'world-web', name: 'SYNK LEVEL' }, redirect_uri: ask.back, scope: 'openid email profile', user: { id: session.p.id, email: session.p.email } });
      if (state.refuse) { state.refuse = false; return fail(500, 'unexpected_failure', 'synthetic'); }
      const back = new URL(ask.back); back.searchParams.set('state', ask.state); back.searchParams.set(...(data.action === 'approve' ? ['code', `code-${randomUUID()}`] : ['error', 'access_denied']));
      return json(200, { redirect_url: back.href });
    }
    if (at === '/auth/v1/oauth/token') {
      if (data.grant_type === 'refresh_token') return json(400, { error: 'invalid_grant' });
      seen.token += 1;
      if (state.cut) { state.cut = false; return route.abort(); }
      return json(200, { ...issue(PEOPLE.a), scope: 'openid email profile' });
    }
    if (at === '/auth/v1/token' && url.searchParams.get('grant_type') === 'password') {
      const p = Object.values(PEOPLE).find((x) => x.email === data.email && x.password === data.password);
      return !p ? fail(400, 'invalid_credentials', 'Invalid login credentials') : p.waiting ? fail(400, 'email_not_confirmed', 'Email not confirmed') : json(200, issue(p));
    }
    if (at === '/auth/v1/token') { const old = [...sessions.values()].find((s) => s.refresh === data.refresh_token && s.live); if (!old) return fail(400, 'refresh_token_not_found', 'Invalid Refresh Token'); old.live = false; return json(200, issue(old.p)); }
    if (at === '/auth/v1/verify' && data.type === 'phone_change') { // 이 요청에는 로그인 표시가 없어 번호로 사람을 찾는다
      const phone = data.phone.replace('+', ''), p = Object.values(PEOPLE).find((x) => phones.get(x.id)?.new_phone === phone);
      if (!p || data.token !== '123456') return fail(403, 'otp_expired', 'Token has expired or is invalid');
      phones.set(p.id, { phone, phone_confirmed_at: new Date(now).toISOString() }); return json(200, issue(p));
    }
    if (at === '/auth/v1/verify') return data.token_hash === RESET ? json(200, issue(PEOPLE.a)) : fail(403, 'otp_expired', 'Token has expired or is invalid');
    if (at === '/auth/v1/signup') return json(200, { id: randomUUID(), email: data.email, confirmation_sent_at: new Date(now).toISOString(), identities: [{ provider: 'email' }] });
    if (['/auth/v1/recover', '/auth/v1/resend'].includes(at)) return json(200, {});
    if (at === '/auth/v1/logout') { if (session) session.live = false; return json(204); }
    if (at === '/auth/v1/user' && session?.live && data.phone) phones.set(session.p.id, { phone: '', new_phone: data.phone.replace('+', '') });
    if (at === '/auth/v1/user') return session?.live ? json(200, user(session.p)) : fail(401, 'session_not_found', 'Session not found');

    if (at.startsWith('/functions/v1/world-') && teacher) { const reply = teacher(data, session); return json(reply.status, reply.body); }
    if (!at.startsWith('/functions/v1/')) return json(404, { code: 'not_found' });
    if (at.endsWith('/synk-classroom/api/classes')) return state.down === true ? route.abort() : json(200, state.down ? { ok: true } : { ok: true, classes: [] });
    if (state.down === true) return route.abort();
    if (!session?.live) return json(401, { ok: false, error: { code: 'AUTH_REQUIRED' } });
    const { p } = session, view = url.searchParams.get('view');
    if (view === 'registration') return json(200, { ok: true, registration: p.joining && !joined.has(p.id) ? { required: true, completed: false, phoneVerificationRequired: true } : { required: false, completed: true, phoneVerificationRequired: false } });
    if (data.action === 'complete-google-registration') { joined.add(p.id); return json(200, { ok: true }); }
    if (data.action === 'abandon-google-signup') { session.live = false; return json(200, { ok: true, abandoned: true }); }
    if (at.endsWith('/synk-account') && request.method() === 'GET') return json(200, { ok: true, account: { synk_user_id: p.id, status: 'active', profile: { display_name: NAME }, profile_revision: 1, providers: [p.way] }, memberships: [], entitlements: [], learning: { enabled: false, revision: 1 }, capabilities: { learningSync: true },
      sessions: [{ id: 'here', product: 'world', label: '', current: true, revoked: false, last_seen: new Date(now).toISOString() }], dataRequests: [] });
    return json(200, { ok: true });
  });
  return state;
}
