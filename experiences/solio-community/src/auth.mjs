// SYNK ID 세션 연결. 같은 출처 /id/가 SDK로 저장한 세션을 그대로 함께 쓴다.
// 토큰을 따로 읽거나 저장하지 않고, 요청 직전에 SDK에 현재 토큰을 묻는다.

const unavailable = () => new Error('SYNK_ID_SESSION_UNAVAILABLE');

export function createCommunityAuth({ authUrl, apikey, portalUrl = '/id/' }, {
  createClient = globalThis.supabase?.createClient, storage = globalThis.localStorage, timeoutMs = 8000,
} = {}) {
  const auth = new URL(authUrl);
  if (!apikey || typeof createClient !== 'function' || auth.pathname !== '/') throw unavailable();
  let storageOk = true;
  try {
    const probe = 'synk-community:auth-check:' + Math.random().toString(36).slice(2);
    storage.setItem(probe, '1');
    storage.removeItem(probe);
  } catch { storageOk = false; }
  const sdk = createClient(auth.origin, apikey, { auth: {
    flowType: 'pkce', detectSessionInUrl: false, persistSession: true, autoRefreshToken: true,
    ...(storageOk ? { storage } : {}),
  } });
  let phase = 'checking', userId = null, subscription = null;
  const listeners = new Set();
  const set = (next, user) => {
    const changed = next !== phase || user !== userId;
    phase = next;
    userId = user;
    if (changed) for (const fn of listeners) fn();
  };
  const apply = session => {
    const id = session?.user?.id;
    if (session && typeof session.access_token === 'string' && typeof id === 'string') set('authenticated', id);
    else set('guest', null);
  };
  const provider = {
    get status() { return phase; },
    get userId() { return userId; },
    get storageBlocked() { return !storageOk; },
    portalUrl,
    async open() {
      subscription = sdk.auth.onAuthStateChange((event, session) => {
        if (event === 'INITIAL_SESSION') return;
        apply(session);
      }).data.subscription;
      let timer;
      try {
        const result = await Promise.race([
          sdk.auth.getSession(),
          new Promise((_, reject) => { timer = setTimeout(() => reject(unavailable()), timeoutMs); }),
        ]);
        if (result?.error) throw unavailable();
        apply(result?.data?.session ?? null);
      } catch {
        // 읽기는 로그인 없이도 되므로 세션 확인 실패는 손님 상태로 둔다.
        set('guest', null);
      } finally { clearTimeout(timer); }
      return provider;
    },
    /** 다른 탭에서 /id/ 로그인을 마치고 돌아왔을 때 다시 확인한다. */
    async refresh() {
      try { apply((await sdk.auth.getSession())?.data?.session ?? null); } catch { /* 그대로 둔다 */ }
    },
    /** expectedOwner를 주면 SDK가 지금 쥔 세션의 계정이 그와 다를 때 토큰을 내주지 않고 ACCOUNT_CHANGED를 던진다(탭 사이 계정 전환). */
    async accessToken(expectedOwner) {
      if (phase !== 'authenticated') return null;
      const { data } = await sdk.auth.getSession();
      const session = data?.session;
      if (!session?.access_token) { apply(null); return null; }
      if (expectedOwner && session.user?.id !== expectedOwner) { apply(session); throw new Error('ACCOUNT_CHANGED'); }
      return session.access_token;
    },
    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    signIn() { globalThis.open?.(portalUrl, '_blank', 'noopener'); },
    dispose() { subscription?.unsubscribe(); listeners.clear(); sdk.auth.stopAutoRefresh?.(); },
  };
  return provider;
}

/** 오프라인 QA용 흉내 세션. 로그인 단추를 누르면 곧바로 로그인한 상태가 된다. */
export function createMockAuth({ signedIn = false, userId = 'mock-me' } = {}) {
  let phase = signedIn ? 'authenticated' : 'guest';
  const listeners = new Set();
  return {
    get status() { return phase; },
    get userId() { return phase === 'authenticated' ? userId : null; },
    storageBlocked: false,
    portalUrl: '/id/',
    mock: true,
    async open() { return this; },
    async refresh() {},
    async accessToken(expectedOwner) {
      if (phase !== 'authenticated') return null;
      if (expectedOwner && expectedOwner !== userId) throw new Error('ACCOUNT_CHANGED');
      return 'mock-token:' + userId;
    },
    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    signIn() { phase = 'authenticated'; for (const fn of listeners) fn(); },
    signOut() { phase = 'guest'; for (const fn of listeners) fn(); },
    dispose() { listeners.clear(); },
  };
}
