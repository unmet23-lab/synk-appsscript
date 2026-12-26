export const PRODUCTS = Object.freeze({ platform: 'SYNK 플랫폼', world: 'SYNK LEVEL', messenger: 'SYNK Workspace', care: 'SYNK 플레저', path: 'SYNK PATH', 'path-travel': 'SYNK PATH 여행', 'path-app': 'SYNK PATH' });
const nativeSchemes = new Set(['synktalk:', 'im.synk.platform:', 'im.synk.world:', 'im.synk.messenger:', 'im.synk.care:']);
function callbackUrl(value) {
  const url = new URL(value);
  if (!nativeSchemes.has(url.protocol)) publicUrl(value);
  if (url.username || url.password || url.hash || [...url.searchParams.keys()].some(key => url.searchParams.getAll(key).length !== 1)
    || ['code', 'state', 'error', 'error_description', 'access_token', 'refresh_token'].some(key => url.searchParams.has(key))) throw new Error('로그인 도착 주소의 형식을 확인해 주세요.');
  return url;
}
function callbackMatches(actual, expected) {
  if (actual.username || actual.password || actual.hash || actual.protocol !== expected.protocol || actual.host !== expected.host || actual.pathname !== expected.pathname) return false;
  const allowed = new Set([...expected.searchParams.keys(), 'code', 'state', 'error', 'error_description']);
  return [...actual.searchParams.keys()].every(key => allowed.has(key) && actual.searchParams.getAll(key).length === 1)
    && [...expected.searchParams].every(([key, value]) => actual.searchParams.get(key) === value)
    && !(actual.searchParams.has('code') && actual.searchParams.has('error'));
}
export const isLoopback = hostname => ['localhost', '127.0.0.1', '[::1]'].includes(hostname);
export function publicUrl(value, { relative = false, base } = {}) {
  const url = relative ? new URL(value, base) : new URL(value);
  if (url.username || url.password || !['https:', 'http:'].includes(url.protocol)
    || url.protocol === 'http:' && !isLoopback(url.hostname)) throw new Error('HTTPS 또는 로컬 개발 주소만 사용할 수 있어요.');
  return url;
}
export function readConfig(value, base) {
  const allowed = ['version', 'supabaseUrl', 'supabasePublishableKey', 'accountApiUrl', 'portalUrl', 'learningUrl', 'messengerUrl', 'clients', 'authorizationClients'];
  if (!value || value.version !== 1 || Object.keys(value).some(key => !allowed.includes(key))) throw new Error('공개 설정 파일의 형식을 확인해 주세요.');
  const key = value.supabasePublishableKey || '';
  if (typeof key !== 'string' || key.startsWith('sb_secret_')) throw new Error('서버 비밀 키를 브라우저 설정에 넣을 수 없어요.');
  if (key.split('.').length === 3) {
    try { if (JSON.parse(atob(key.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).role !== 'anon') throw new Error('role'); }
    catch { throw new Error('브라우저에는 공개 publishable 또는 anon 키만 사용할 수 있어요.'); }
  }
  const config = { ...value, clients: {}, configured: !!value.supabaseUrl && !!key && !!value.portalUrl };
  for (const field of ['supabaseUrl', 'accountApiUrl', 'portalUrl']) if (value[field]) publicUrl(value[field]);
  for (const product of Object.keys(PRODUCTS)) {
    const client = value.clients?.[product] || {};
    if (Object.keys(client).some(key => !['clientId', 'redirectUri'].includes(key))) throw new Error('공개 OAuth 클라이언트에는 비밀 키를 넣지 않아요.');
    if (client.redirectUri) { publicUrl(client.redirectUri);callbackUrl(client.redirectUri); }
    config.clients[product] = { clientId: client.clientId || '', redirectUri: client.redirectUri || '' };
  }
  config.authorizationClients = (value.authorizationClients || []).map(client => {
    if (!PRODUCTS[client.product] || typeof client.clientId !== 'string' || !Array.isArray(client.redirectUris)
      || Object.keys(client).some(key => !['product', 'clientId', 'redirectUris'].includes(key))) throw new Error('제품별 로그인 도착 주소 설정을 확인해 주세요.');
    for (const value of client.redirectUris) callbackUrl(value);
    return { ...client };
  });
  config.accountApiUrl ||= config.supabaseUrl;
  config.learningUrl = publicUrl(value.learningUrl || '../learning-hub/', { relative: true, base }).href;
  return config;
}
export const base64url = bytes => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export async function createPKCE(cryptoAPI = globalThis.crypto) {
  const verifier = base64url(cryptoAPI.getRandomValues(new Uint8Array(32)));
  const state = base64url(cryptoAPI.getRandomValues(new Uint8Array(32)));
  const challenge = base64url(new Uint8Array(await cryptoAPI.subtle.digest('SHA-256', new TextEncoder().encode(verifier))));
  return { verifier, state, challenge };
}
// 로그인 화면이 앱과 같은 말로 열리게, 로그인을 누른 화면의 말(<html lang>)을 이 탭의 요청에 함께 적어 둔다(account-language.mjs가 읽는다).
// 서버에는 보내지 않고, 요청을 지울 때 함께 지워진다.
function screenLanguage() {
  const lang = String(globalThis.document?.documentElement?.lang || '').slice(0, 2).toLowerCase();
  return ['ko', 'en', 'mn'].includes(lang) ? { lang } : {};
}
export async function beginOAuth({ config, product, storage, now = Date.now(), cryptoAPI }) {
  const client = config.clients[product];
  if (!config.configured || !client?.clientId || !client.redirectUri) throw new Error('이 화면의 로그인 설정이 아직 없어요.');
  const pkce = await createPKCE(cryptoAPI), transaction = { ...pkce, product, clientId: client.clientId, redirectUri: client.redirectUri, createdAt: now, ...screenLanguage() };
  storage.setItem(`synk.oauth.pending.${product}`, JSON.stringify(transaction));
  const url = new URL('/auth/v1/oauth/authorize', config.supabaseUrl);
  url.search = new URLSearchParams({ response_type: 'code', client_id: client.clientId, redirect_uri: client.redirectUri,
    state: pkce.state, code_challenge: pkce.challenge, code_challenge_method: 'S256', scope: 'openid email profile' });
  return url.href;
}
export function consumeCallback({ config, product, url, storage, now = Date.now() }) {
  const params = new URL(url).searchParams, key = `synk.oauth.pending.${product}`, raw = storage.getItem(key);
  if (!raw) throw new Error('이 브라우저에서 시작한 로그인 요청이 아니에요. 다시 시작해 주세요.');
  const pending = JSON.parse(raw), client = config.clients[product];
  if (!pending || pending.product !== product || pending.clientId !== client?.clientId || pending.redirectUri !== client?.redirectUri
    || params.get('state') !== pending.state || now - pending.createdAt > 600000 || now < pending.createdAt) throw new Error('로그인 요청이 만료되었거나 상태가 달라졌어요. 다시 시작해 주세요.');
  const actual = new URL(url), expected = new URL(client.redirectUri);
  if (!callbackMatches(actual, expected)) throw new Error('로그인 뒤 돌아온 주소가 달라요. 다시 로그인해 주세요.');
  storage.removeItem(key);
  if (params.has('error')) throw new Error(params.get('error') === 'access_denied' ? '제품 연결을 취소했어요.' : '로그인을 마치지 못했어요. 다시 시작해 주세요.');
  const code = params.get('code');if (!code) throw new Error('로그인 응답이 비어 있어요. 다시 로그인해 주세요.');
  return { grant_type: 'authorization_code', client_id: client.clientId, redirect_uri: client.redirectUri, code, code_verifier: pending.verifier };
}
export async function tokenRequest(config, fields, fetcher = fetch) {
  const abort = new AbortController(), timer = setTimeout(() => abort.abort(), 12000);
  try {
    let response;
    try { response = await fetcher(new URL('/auth/v1/oauth/token', config.supabaseUrl), { method: 'POST', signal: abort.signal,
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(fields), credentials: 'omit', cache: 'no-store' }); }
    catch { throw Object.assign(new Error('인터넷 연결이 끊겨 로그인 서버에 닿지 못했어요. 연결되면 다시 시도해 주세요.'), { code: 'NETWORK', retryable: true }); }
    let data;
    try { data = await response.json(); }
    catch (error) {
      // A response body can still lose its connection after successful headers.
      // Only a completed but malformed JSON document is an invalid response.
      if (response.ok && error?.name !== 'SyntaxError') throw Object.assign(new Error('로그인 응답을 끝까지 받지 못했어요. 연결되면 다시 시도해 주세요.'), { code: 'NETWORK', retryable: true });
      data = null;
    }
    if (!response.ok) {
      const retryable = response.status === 429 || response.status >= 500;
      throw Object.assign(new Error(retryable ? '로그인 서버가 잠시 응답하지 않아요. 잠시 뒤 다시 시도해 주세요.' : '로그인 연결을 마치지 못했어요. 다시 로그인해 주세요.'), { code: retryable ? 'AUTH_UNAVAILABLE' : 'AUTH_REQUIRED', status: response.status, retryable });
    }
    if (!data || typeof data.access_token !== 'string' || !data.access_token) throw Object.assign(new Error('로그인 응답을 확인하지 못했어요. 다시 로그인해 주세요.'), { code: 'INVALID_RESPONSE' });
    return { access_token: data.access_token, refresh_token: data.refresh_token || null, expires_at: Date.now() + Number(data.expires_in || 3600) * 1000 };
  } finally { clearTimeout(timer); }
}
export function trustedConsentRedirect(value, config, clientId) {
  const target = new URL(value);
  if (target.username || target.password || target.hash) throw new Error('등록한 SYNK 제품의 도착 주소를 확인하지 못했어요.');
  const matchesClient = c => c.clientId && (!clientId || c.clientId === clientId);
  const redirects = [...Object.values(config.clients).filter(matchesClient).map(c => c.redirectUri), ...config.authorizationClients.filter(matchesClient).flatMap(c => c.redirectUris)];
  const match = redirects.some(uri => {
    if (!uri) return false;
    const allowed = new URL(uri);
    return callbackMatches(target, allowed);
  });
  if (!match) throw new Error('등록한 SYNK 제품의 도착 주소를 확인하지 못했어요.');
  return target.href;
}
export function authorizationProduct(clientId, config) {
  return Object.entries(config.clients).find(([, client]) => client.clientId && client.clientId === clientId)?.[0]
    || config.authorizationClients.find(client => client.clientId && client.clientId === clientId)?.product || null;
}
export function firstPartyAuthorization(details, config) {
  const clientId = details?.client?.id;
  const product = typeof clientId === 'string' && clientId ? authorizationProduct(clientId, config) : null;
  if (!product) throw new Error('등록된 SYNK 서비스의 로그인 요청인지 확인하지 못했어요.');
  const destination = trustedConsentRedirect(details.redirect_uri, config, clientId);
  const clients = [...Object.values(config.clients), ...config.authorizationClients].filter(client => client.clientId === clientId);
  if (!clients.some(client => [client.redirectUri, ...(client.redirectUris || [])].filter(Boolean).some(uri => new URL(uri).href === destination)))
    throw new Error('등록한 SYNK 서비스의 로그인 도착 주소와 달라요.');
  const scopes = typeof details.scope === 'string' ? details.scope.trim().split(/\s+/) : [];
  if (!scopes.includes('openid') || new Set(scopes).size !== scopes.length || scopes.some(scope => !['openid', 'email', 'profile'].includes(scope)))
    throw new Error('SYNK 로그인에 필요한 기본 계정 정보만 연결할 수 있어요.');
  return Object.freeze({ clientId, product, destination, scopes: Object.freeze(scopes) });
}
export function scopedStorage(storage, accountKey, revision, guard) {
  const prefix = `synk.account.${accountKey}.r${revision}.`;
  let enumeration=null;
  const scoped=Object.fromEntries(['getItem','setItem','removeItem'].map(method=>[method,(key,...args)=>{
    guard();try{return storage[method](prefix+key,...args);}finally{if(method!=='getItem')enumeration=null;}
  }]));
  if(storage&&typeof storage.key==='function'&&'length' in storage){
    const scan=()=>{
      guard();const count=storage.length,names=[];
      if(!Number.isSafeInteger(count)||count<0)throw Error('Storage enumeration unavailable');
      for(let index=0;index<count;index++){const name=storage.key(index);if(typeof name==='string'&&name.startsWith(prefix))names.push(name.slice(prefix.length));}
      guard();return names;
    };
    // One length/key pass shares a scoped snapshot, avoiding an origin-wide
    // rescan for every page. Each new pass and every write refreshes it.
    Object.defineProperty(scoped,'length',{enumerable:true,get(){enumeration=scan();return enumeration.length;}});
    scoped.key=index=>{
      guard();if(!Number.isSafeInteger(index)||index<0){enumeration=null;return null;}
      const names=enumeration||scan(),name=names[index]??null;
      enumeration=index>=names.length-1?null:names;return name;
    };
  }
  return Object.freeze(scoped);
}
