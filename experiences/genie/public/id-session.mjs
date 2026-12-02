import { trustedGenieApiBase } from './cloud-adapter.mjs';

const unavailable = () => new Error('SYNK_ID_SESSION_UNAVAILABLE');
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const linkRetryMs = [300, 600, 1200, 2400];

function waitForLink(ms, signal) {
  signal.throwIfAborted();
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', stop);
      resolve();
    }, ms);
    function stop() {
      clearTimeout(timer);
      reject(signal.reason);
    }
    signal.addEventListener('abort', stop, { once: true });
  });
}

/** 같은 출처의 /id/와 SDK가 관리하는 세션을 공유한다. 토큰을 따로 읽거나 쓰지 않는다. */
export function createIdSession({ apiBase, authUrl, apikey }, {
  createClient = globalThis.supabase?.createClient, fetcher = globalThis.fetch,
  storage = globalThis.localStorage, timeoutMs = 8000,
} = {}) {
  const base = trustedGenieApiBase(apiBase);
  const auth = new URL(trustedGenieApiBase(authUrl));
  if (!apikey || !createClient || auth.pathname !== '/') throw unavailable();
  // SDK는 저장 공간이 막히면 메모리 세션을 만든다. 이때 기존 계정을 게스트로 오인하지 않는다.
  const probe = 'synk-genie:auth-check:' + crypto.randomUUID();
  storage.setItem(probe, '1');
  storage.removeItem(probe);
  const sdk = createClient(auth.origin, apikey, { auth: {
    flowType: 'pkce', detectSessionInUrl: false, persistSession: true, autoRefreshToken: true, storage,
  } });
  let phase = 'opening', binding = null, currentToken = undefined, subject = null;
  let version = 0, controller, pending, subscription, active = true;
  const listeners = new Set();
  const changed = () => { for (const fn of listeners) fn(); };
  const transition = (state, value) => {
    const notify = phase !== state || binding?.owner !== value?.owner;
    phase = state;
    binding = value;
    if (notify) changed();
  };
  function check(session) {
    if (!active) throw unavailable();
    if (session === null) {
      version++;
      controller?.abort();
      currentToken = null;
      subject = null;
      transition('guest', null);
      return;
    }
    const token = session?.access_token, user = session?.user?.id;
    if (typeof token !== 'string' || !token || typeof user !== 'string' || !user) {
      version++;
      controller?.abort();
      currentToken = undefined;
      transition('error', null);
      throw unavailable();
    }
    if (token === currentToken && phase !== 'error' && phase !== 'offline') return pending;
    const capture = ++version;
    controller?.abort();
    controller = new AbortController();
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(timeoutMs)]);
    currentToken = token;
    const refresh = Boolean(binding) && subject === user;
    subject = user;
    // 같은 로그인 주인의 자동 갱신은 기존 검증된 토큰을 유지하고, 새 계정이면 바로 이전 계정 접근을 닫는다.
    if (refresh) phase = 'refreshing';
    else transition('checking', null);
    pending = (async () => {
      try {
        const request = {
          cache: 'no-store', credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer', signal,
          headers: { Authorization: 'Bearer ' + token, apikey },
        };
        let res = await fetcher(base + '/session', request);
        // The portal can publish its Auth session before its first account request links the SYNK ID.
        // Keep that token unverified while the portal finishes. Rejections of an existing owner stay final.
        if (!refresh) {
          for (const ms of linkRetryMs) {
            if (res.status !== 403 || (await res.json().catch(() => null))?.error !== 'SYNK_ID_REQUIRED') break;
            await waitForLink(ms, signal);
            res = await fetcher(base + '/session', request);
          }
        }
        if (!res.ok) throw Object.assign(unavailable(), { status: res.status });
        const reply = await res.json();
        signal.throwIfAborted();
        const owner = reply?.owner;
        if (typeof owner !== 'string' || !uuid.test(owner)) throw Object.assign(unavailable(), { status: 400 });
        if (capture === version && active) {
          // 정상적인 같은 주인 갱신은 열린 화면과 입력 위치를 보존한다.
          if (refresh && binding?.owner === owner) phase = 'authenticated';
          transition('authenticated', { owner, accessToken: token });
        }
      } catch (error) {
        if (active && capture === version) {
          const temporary = error instanceof TypeError || signal.aborted || [408, 429].includes(error.status) || error.status >= 500;
          transition(refresh && temporary ? 'offline' : 'error', refresh && temporary ? binding : null);
        }
      }
    })();
    return pending;
  }
  async function open() {
    // SDK 알림 콜백 안에서 또 다른 auth API를 기다리면 SDK 자체 잠금을 잡고 멈출 수 있다.
    let eventCount = 0;
    subscription = sdk.auth.onAuthStateChange((event, session) => {
      // 초기 읽기 실패도 SDK가 INITIAL_SESSION(null)로 알릴 수 있어 오류를 보존하는 getSession 결과로 결정한다.
      if (event === 'INITIAL_SESSION') return;
      eventCount++;
      try { void Promise.resolve(check(session)).catch(() => {}); } catch { /* phase가 error로 바뀐다. */ }
    }).data.subscription;
    const before = eventCount;
    let timer;
    try {
      const result = await Promise.race([
        sdk.auth.getSession(),
        new Promise((_, reject) => { timer = setTimeout(() => reject(unavailable()), timeoutMs); }),
      ]);
      if (before === eventCount) {
        if (result?.error || !Object.hasOwn(result?.data ?? {}, 'session')) throw unavailable();
        await check(result.data.session);
      }
      // 초기 검증 중 계정이 다시 바뀌어도 마지막 검증이 끝난 상태만 게시한다.
      while (phase === 'opening' || phase === 'checking') {
        if (!pending) throw unavailable();
        await pending;
      }
      if (phase === 'error') throw unavailable();
    } finally { clearTimeout(timer); }
    return provider;
  }
  const provider = {
    apiBase: base, apikey, channel: 'web',
    getSession() {
      if (phase === 'guest') return null;
      if (!binding) throw unavailable();
      return { ...binding };
    },
    async sessionForRequest() {
      if (phase === 'offline') await check({ access_token: currentToken, user: { id: subject } });
      while (phase === 'refreshing') await pending;
      if (phase !== 'authenticated') throw unavailable();
      return { ...binding };
    },
    superseded(token) { return Boolean(binding) && currentToken !== token; },
    subscribeSession(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    get status() { return phase; },
    open,
    dispose() {
      active = false;
      version++;
      controller?.abort();
      binding = null;
      currentToken = undefined;
      phase = 'closed';
      listeners.clear();
      subscription?.unsubscribe();
      sdk.auth.stopAutoRefresh?.();
    },
  };
  return provider;
}

/** 앱에 세 메타가 모두 없으면 로컬 시제품이다. 불완전한 운영 설정은 화면에 오류로 알린다. */
export function pageIdSession(doc = document, options) {
  const value = name => doc.querySelector('meta[name="' + name + '"]')?.content?.trim() || '';
  const apiBase = value('genie-api-base'), authUrl = value('genie-auth-url'), apikey = value('genie-auth-key');
  if (!apiBase && !authUrl && !apikey) return null;
  if (!apiBase || !authUrl || !apikey) throw unavailable();
  return createIdSession({ apiBase, authUrl, apikey }, options);
}
