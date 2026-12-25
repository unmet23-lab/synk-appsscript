// SYNK ID로 선생님(서버)을 부르는 통로. /level/에서 로그인 토큰을 만지는 곳은 이 파일 하나다.
//   세션은 SYNK LEVEL의 것 하나라 /world/와 같은 탭 칸을 쓴다. 거기서 로그인했으면 다시 묻지 않고, 거기서 나갔으면 여기서도 나간 것이다.
//   토큰은 이 탭의 sessionStorage에만 있다. 화면과 공부 기록에는 넘기지 않고, 주소에도 싣지 않는다.
//   로그인은 계정 화면(/account/)에서 마치고 /level/로 돌아온다(experiences/synk-account/src/level-login.mjs).
import { beginOAuth, readConfig, tokenRequest } from '../../synk-account/src/core.mjs';
import { LEVEL_SESSION, rememberLevelLogin } from '../../synk-account/src/level-login.mjs';

const EARLY = 30000;   // 끝나기 30초 전이면 먼저 새 토큰을 받는다(/world/와 같다)
const CONFIG_WAIT = 8000;
const OUT = Object.freeze({ status: 401, data: null });
const FUNCTIONS = new Map([['world-teacher', 'world-teacher'], ['world-writing', 'world-writing/feedback']]);
const LEAVING = 2000;
const text = (v) => typeof v === 'string' && v.length > 0;

/**
 * 답은 { post, login, signedIn }
 *   post(where, body, { signal, story })  { status, data, now }를 돌려준다. 로그인하지 않았거나 로그인이 끝났으면 status가 401이다. 연결이 없으면 던진다
 *                now는 지금 이 탭에 있는 로그인의 번호다. 로그인이 없으면 0이고, 다른 로그인으로 바뀌면 달라진다. post.seat()으로 언제든 볼 수 있다
 *                story는 여러 번에 나눠 보내는 이야기의 표(아무 객체)다. 같은 표로는 처음 보낸 로그인으로만 나가고, 그 로그인이 아니면 보내지 않고 401을 준다
 *   login()      로그인 화면으로 간다. 갈 수 없으면(연결이 없거나 저장이 막힘) false를 돌려주고 이 화면에 그대로 있는다
 *   signedIn()   이 탭에 로그인이 있는지. 서버에 묻지 않으니 이미 끝난 로그인일 수도 있다
 */
export function createLink({ tab = () => globalThis.sessionStorage, fetcher = (...a) => globalThis.fetch(...a), base = () => globalThis.location.href, go = (url) => globalThis.location.assign(url), now = Date.now } = {}) {
  let ready = null, renewing = null, leaving = null, left = 0, seen = null, count = 0;
  const begun = new WeakMap();   // 이야기의 표 → 그 이야기를 처음 보낸 로그인의 번호

  async function load() {
    const stop = new AbortController(), timer = setTimeout(() => stop.abort(), CONFIG_WAIT);
    try {
      const response = await fetcher(new URL('/account/config.json', base()).href, { cache: 'no-store', credentials: 'omit', signal: stop.signal });
      const config = readConfig(response.ok ? await response.json() : null, base()), { clientId, redirectUri } = config.clients.world;
      if (!config.configured || !clientId || !redirectUri) throw new Error('CONFIG');
      return config;
    } finally { clearTimeout(timer); }
  }
  // 못 읽은 설정은 담아 두지 않는다. 다음에 부를 때 다시 읽는다
  const config = () => (ready ??= load().catch((error) => { ready = null; throw error; }));
  // 세션에 붙은 표(configKey)에는 돌아올 주소도 들어 있다. /world/의 설정과 계정 화면의 설정은 그 주소가 서로 달라서 서버와 앱 번호만 견준다
  const ours = (c, key) => { const [server, , id] = String(key).split('|'); return server === c.supabaseUrl && id === c.clients.world.clientId; };

  /** 이 탭의 세션 → { raw, access_token, refresh_token, expires_at }이나 null. 꼴이 다르거나 다른 서버의 것이면 없는 것으로 본다 */
  function session(c = null) {
    try {
      const raw = tab().getItem(LEVEL_SESSION), s = JSON.parse(raw || 'null');
      if (!text(s?.access_token) || !Number.isFinite(s.expires_at) || (s.refresh_token !== null && !text(s.refresh_token))) return null;
      if (c && s.configKey !== undefined && !ours(c, s.configKey)) return null;
      return { raw, access_token: s.access_token, refresh_token: s.refresh_token, expires_at: s.expires_at, configKey: s.configKey };
    } catch { return null; }
  }
  // 그사이 로그아웃했거나 다른 계정으로 바뀐 칸은 건드리지 않는다
  const same = (old) => tab().getItem(LEVEL_SESSION) === old.raw;
  const drop = (old) => { if (same(old)) tab().removeItem(LEVEL_SESSION); return null; };
  /** 이 탭의 로그인에 붙인 번호. 로그인이 없으면 0이고, 바뀔 때마다 하나씩 는다. 우리가 새 토큰으로 바꿔 적은 것은 같은 로그인이라 번호가 그대로다 */
  function mark() {
    const s = session();
    if (s && s.raw !== seen) { seen = s.raw; count += 1; }
    return s ? count : 0;
  }
  const out = () => ({ ...OUT, now: mark() });

  /** 새 토큰을 받는다 → 지금 쓸 세션이나 null(로그인이 끝남). 한꺼번에 여럿이 불러도 서버에는 한 번만 묻는다 */
  function renew(c, old) {
    if (!same(old)) return Promise.resolve(session(c));
    if (!old.refresh_token) return Promise.resolve(drop(old));
    return (renewing ??= (async () => {
      let next;
      try { next = await tokenRequest(c, { grant_type: 'refresh_token', client_id: c.clients.world.clientId, refresh_token: old.refresh_token }, fetcher); }
      catch (error) { if (error?.code === 'AUTH_REQUIRED') return drop(old); throw error; }
      // 표는 앞 세션의 것을 그대로 둔다(없었으면 없는 채로). 이 화면의 주소로 바꿔 적으면 /world/가 다른 서버의 로그인으로 보고 지운다
      if (same(old)) {
        mark();
        tab().setItem(LEVEL_SESSION, JSON.stringify({ ...next, refresh_token: next.refresh_token || old.refresh_token, configKey: old.configKey }));
        seen = tab().getItem(LEVEL_SESSION);
      }
      return session(c);
    })().finally(() => { renewing = null; }));
  }

  function address(c, where) {
    if (!FUNCTIONS.has(where)) throw new TypeError(`모르는 곳: ${where}`);
    const url = new URL(c.accountApiUrl);
    url.pathname = `${url.pathname.replace(/\/$/, '').replace(/\/functions\/v1(?:\/synk-(?:account|world-v1|town))?$/, '')}/functions/v1/${FUNCTIONS.get(where)}`;
    return url.href;
  }

  async function post(where, body, { signal, story = null } = {}) {
    const mine = mark();   // 이 글을 쓴 사람의 로그인. 보내기 전에 바뀌었으면 보내지 않고, 답을 기다리는 사이 바뀌었으면 답을 넘기지 않는다
    if (story && !begun.has(story)) begun.set(story, mine);
    if (!mine || (story && begun.get(story) !== mine)) return out();
    const c = await config(), url = address(c, where), sent = JSON.stringify(body);
    let s = session(c), tried = false;
    if (s && s.expires_at <= now() + EARLY) { s = await renew(c, s); tried = true; }
    while (s && mark() === mine) {
      const response = await fetcher(url, {
        method: 'POST', credentials: 'omit', cache: 'no-store', redirect: 'error', signal, body: sent,
        headers: { apikey: c.supabasePublishableKey, Authorization: `Bearer ${s.access_token}`, 'Content-Type': 'application/json', 'X-SYNK-Product': 'world', 'X-SYNK-Contract': '1', 'X-SYNK-App-Version': '1.0.0' },
      });
      if (response.status !== 401) {
        const data = await response.json().catch(() => null);
        return mark() === mine ? { status: response.status, data, now: mine } : out();
      }
      // 토큰이 거절되면 새로 받아 한 번만 다시 보낸다. 거절된 요청은 서버가 아무 일도 하지 않은 것이라 두 번 세지 않는다
      s = tried ? drop(s) : await renew(c, s);
      tried = true;
    }
    return out();
  }

  // 연결이 없을 때 읽어 둔 설정으로 떠나면 브라우저의 오류 화면이 뜬다. 그래서 떠날 때마다 설정을 새로 읽는다
  async function leave() {
    try {
      ready = null;
      const c = await config(), url = await beginOAuth({ config: c, product: 'world', storage: tab(), now: now() });
      rememberLevelLogin(tab(), { now: now() });
      left = now();
      go(url);
      return true;
    } catch { leaving = null; return false; }
  }
  // 두 번 이어 눌러도 요청은 하나다. 둘째 요청이 첫째의 표를 덮으면 돌아왔을 때 만료된 로그인이 된다
  // 떠난 지 2초가 지났는데 이 화면이면 뒤로 돌아온 것이라 새로 시작한다
  function login() {
    if (!leaving || now() - left > LEAVING) { left = Infinity; leaving = leave(); }
    return leaving;
  }

  post.seat = mark;
  return { post, login, signedIn: () => session() !== null };
}
