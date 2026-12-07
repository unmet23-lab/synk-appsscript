// Official protocols: Google identity/protocols/oauth2/web-server;
// TikTok docs/en/login-kit-web and docs/en/oauth-user-access-token-management;
// Meta instagram-platform/reference/{access_token,refresh_access_token} and
// facebook-login/guides/access-tokens/get-long-lived. No credentials are logged.
const GRAPH_VERSION = 'v26.0';
const DAY = 86_400_000;
// YouTube comments need force-ssl with OAuth: commentThreads.list / comments.list answer 403 insufficientPermissions
// to youtube.readonly alone, and comments.insert needs it too.
// Upload connections keep readonly+upload unchanged; force-ssl is only asked for when comments are requested.
export const YOUTUBE_COMMENT_SCOPE = 'https://www.googleapis.com/auth/youtube.force-ssl';
export const YOUTUBE_UPLOAD_SCOPE = 'https://www.googleapis.com/auth/youtube.upload';
export const YOUTUBE_ANALYTICS_SCOPE = 'https://www.googleapis.com/auth/yt-analytics.readonly';
export const YOUTUBE_READONLY_SCOPE = 'https://www.googleapis.com/auth/youtube.readonly';
const YOUTUBE_PUBLISH_SCOPES = [YOUTUBE_READONLY_SCOPE, YOUTUBE_UPLOAD_SCOPE];
// YouTube Analytics reports.query needs yt-analytics.readonly together with youtube.readonly.
const YOUTUBE_ANALYTICS_REQUIRED = [YOUTUBE_ANALYTICS_SCOPE, YOUTUBE_READONLY_SCOPE];
const DEFINITIONS = Object.freeze({
  youtube: {
    name: 'YouTube', requiresHttps: false, refreshMode: 'refresh-token',
    scopes: ['https://www.googleapis.com/auth/youtube.readonly', 'https://www.googleapis.com/auth/yt-analytics.readonly'],
  },
  instagram: {
    name: 'Instagram', requiresHttps: true, refreshMode: 'long-lived-token',
    scopes: ['instagram_business_basic', 'instagram_business_manage_insights'],
  },
  facebook: {
    name: 'Facebook', requiresHttps: false, refreshMode: 'reconnect',
    // 통계 연결은 수집기(collectors.mjs facebook)가 읽는 me/accounts·me·posts·videos에 필요한 최소 권한만 묻는다.
    // read_insights는 Meta 문서에 남아 있지만, 이 앱의 v26 OAuth에서 Invalid Scopes로 연결 전체를 막았고(2026-11-14 실연결)
    // 수집기는 /insights를 부르지 않는다. 예전에 받은 read_insights가 저장된 scope에 남아 있어도 아래 allowed에 없으므로 다시 요청하지 않는다.
    scopes: ['pages_show_list', 'pages_read_engagement'],
  },
  tiktok: {
    name: 'TikTok', requiresHttps: true, refreshMode: 'refresh-token',
    scopes: ['user.info.basic', 'user.info.profile', 'user.info.stats', 'video.list'],
  },
});

export class OAuthError extends Error {
  constructor(code, message, status = 400) {
    super(message);
    this.name = 'OAuthError';
    this.code = code;
    this.status = status;
  }
}

function definition(platform) {
  const result = Object.hasOwn(DEFINITIONS, platform) ? DEFINITIONS[platform] : null;
  if (!result) throw new OAuthError('unsupported_provider', '이 플랫폼은 아직 계정 연결이 안 돼요.');
  return result;
}

function configFrom(settings, platform) {
  if (settings instanceof Map) return settings.get(`provider:${platform}`) || settings.get(platform) || {};
  return settings?.[`provider:${platform}`] || settings?.[platform] || settings?.providers?.[platform] || {};
}

// Safe for a browser response: deliberately excludes all configuration values.
export function providers(settings = {}) {
  return Object.entries(DEFINITIONS).map(([id, value]) => {
    const config = configFrom(settings, id);
    return {
      id, platform: id, name: value.name, label: value.name,
      configured: Boolean(config.clientId && config.clientSecret),
      requiresHttps: value.requiresHttps, refreshMode: value.refreshMode,
      scopes: [...value.scopes],
    };
  });
}

function required(value, code, message) {
  if (typeof value !== 'string' || !value.trim()) throw new OAuthError(code, message);
  return value.trim();
}

function version(value = GRAPH_VERSION) {
  if (!/^v\d{1,3}\.\d{1,2}$/.test(value)) throw new OAuthError('invalid_api_version', 'Meta API 버전 설정을 확인해 주세요.');
  return value;
}

function checkedRedirect(platform, value) {
  let url;
  try { url = new URL(value); } catch { throw new OAuthError('invalid_redirect', '계정 연결 주소 설정을 확인해 주세요.'); }
  const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if (url.username || url.password || url.hash || (url.protocol !== 'https:' && !(url.protocol === 'http:' && loopback && !definition(platform).requiresHttps))) {
    throw new OAuthError('https_required', '계정을 연결하려면 회사 주소(https)가 먼저 등록돼 있어야 해요.');
  }
  return url.href;
}

export function createAuthorization(platform, { clientId, redirectUri, state, challenge, apiVersion, comments = false, publishing = false, existingGrantedScopes = [] } = {}) {
  const provider = definition(platform);
  const commentScopes=platform==='youtube'?[YOUTUBE_COMMENT_SCOPE]:platform==='instagram'?['instagram_business_basic','instagram_business_manage_comments']:['pages_show_list','pages_read_engagement','pages_read_user_content','pages_manage_engagement'];
  const publishScopes=platform==='youtube'?YOUTUBE_PUBLISH_SCOPES:platform==='instagram'?['instagram_business_basic','instagram_business_content_publish']:['pages_show_list','pages_read_engagement','pages_manage_posts'];
  const meta=['instagram','facebook'].includes(platform),allowed=new Set([...provider.scopes,...((meta||platform==='youtube')?[...commentScopes,...publishScopes]:[])]);
  // Preserve already verified grants when a user adds a second capability.
  // Requested scopes are still checked against the token response after OAuth.
  // YouTube comments without publishing keep the statistics scopes, so a comment reconnect never drops collection.
  const requested=meta&&(comments||publishing)?[...(comments?commentScopes:[]),...(publishing?publishScopes:[])]:platform==='youtube'&&(comments||publishing)?[...(publishing?publishScopes:provider.scopes),...(comments?commentScopes:[])]:provider.scopes;
  const scopes=[...new Set([...requested,...(Array.isArray(existingGrantedScopes)?existingGrantedScopes.filter(scope=>allowed.has(scope)):[])])];
  required(clientId, 'provider_not_configured', '관리자가 플랫폼 연결을 먼저 준비해야 해요.');
  required(state, 'invalid_state', '계정 연결 요청을 다시 시작해 주세요.');
  if (state.length < 16) throw new OAuthError('invalid_state', '계정 연결 요청을 다시 시작해 주세요.');
  const redirect = checkedRedirect(platform, redirectUri);
  let endpoint;
  const params = new URLSearchParams({ client_id: clientId, redirect_uri: redirect, state, response_type: 'code' });
  if (platform === 'youtube') {
    endpoint = 'https://accounts.google.com/o/oauth2/v2/auth';
    params.set('scope', scopes.join(' '));
    params.set('access_type', 'offline');
    params.set('prompt', 'consent select_account');
    // Brand-account consent rejects inherited Drive grants. The explicitly
    // allowlisted YouTube grants above preserve this channel's capabilities.
    params.set('include_granted_scopes', 'false');
  } else if (platform === 'instagram') {
    endpoint = 'https://www.instagram.com/oauth/authorize';
    params.set('scope', scopes.join(','));
    params.set('enable_fb_login', '0');
    params.set('force_authentication', '1');
  } else if (platform === 'facebook') {
    endpoint = `https://www.facebook.com/${version(apiVersion)}/dialog/oauth`;
    params.set('scope', scopes.join(','));
    params.set('auth_type', 'rerequest');
  } else {
    endpoint = 'https://www.tiktok.com/v2/auth/authorize/';
    params.delete('client_id');
    params.set('client_key', clientId);
    params.set('scope', provider.scopes.join(','));
  }
  // TikTok Web uses the confidential-client flow by default. PKCE is passed
  // only when the caller explicitly starts a mobile/desktop-compatible flow.
  if (challenge && ['youtube', 'tiktok'].includes(platform)) {
    if (!/^[A-Za-z0-9_-]{43,128}$/.test(challenge)) throw new OAuthError('invalid_pkce', '계정 연결 요청을 다시 시작해 주세요.');
    params.set('code_challenge', challenge);
    params.set('code_challenge_method', 'S256');
  }
  return `${endpoint}?${params}`;
}

async function requestToken(platform, endpoint, values, { fetchImpl = fetch, method = 'POST', multipart = false, timeoutMs = 15_000 } = {}) {
  definition(platform);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  let response;
  try {
    const url = new URL(endpoint);
    const headers = { Accept: 'application/json', 'Cache-Control': 'no-store' };
    let body;
    if (method === 'GET') {
      for (const [key, value] of Object.entries(values)) if (value !== undefined && value !== null) url.searchParams.set(key, String(value));
    } else if (multipart) {
      body = new FormData();
      for (const [key, value] of Object.entries(values)) if (value !== undefined && value !== null) body.append(key, String(value));
    } else {
      headers['Content-Type'] = 'application/x-www-form-urlencoded';
      body = new URLSearchParams(Object.entries(values).filter(([, value]) => value !== undefined && value !== null));
    }
    // Refuse redirects so a token/secret cannot leave the hardcoded provider.
    response = await fetchImpl(url.href, { method, headers, body, redirect: 'error', signal: controller.signal });
    // Classify temporary HTTP failures before reading the body. Provider outages
    // often return HTML; parsing them must not turn an outage into expired auth.
    if (response.status === 429) {
      throw Object.assign(new OAuthError('rate_limited', '플랫폼 로그인 서버 호출 한도에 걸렸어요. 잠시 기다렸다가 다시 연결해 주세요.', 429), { retryable: true });
    }
    if (response.status >= 500 && response.status <= 599) {
      throw Object.assign(new OAuthError('oauth_unavailable', '플랫폼 로그인 서버가 잠깐 답하지 않아요. 잠시 뒤에 다시 연결해 주세요.', response.status), { retryable: true });
    }
    const payload = await response.json();
    const data = Array.isArray(payload?.data) ? payload.data[0] : payload;
    const providerError = payload?.error ?? data?.error;
    const providerCode = typeof providerError === 'string' ? providerError.toLowerCase() : typeof providerError?.code === 'string' ? providerError.code.toLowerCase() : '';
    if (['temporarily_unavailable', 'server_error'].includes(providerCode)) {
      throw Object.assign(new OAuthError('oauth_unavailable', '플랫폼 로그인 서버가 잠깐 답하지 않아요. 잠시 뒤에 다시 연결해 주세요.', 503), { retryable: true });
    }
    if (['rate_limited', 'rate_limit_exceeded', 'too_many_requests'].includes(providerCode)) {
      throw Object.assign(new OAuthError('rate_limited', '플랫폼 로그인 서버 호출 한도에 걸렸어요. 잠시 기다렸다가 다시 연결해 주세요.', 429), { retryable: true });
    }
    if (!response.ok || payload?.error || !data || typeof data.access_token !== 'string' || !data.access_token) {
      throw new OAuthError('token_exchange_failed', `${DEFINITIONS[platform].name} 연결을 끝내지 못했어요. 앱 권한과 연결 준비를 확인하고 다시 연결해 주세요.`, 502);
    }
    return data;
  } catch (error) {
    if (error instanceof OAuthError) throw error;
    // Never propagate fetch URLs, provider messages, response bodies or causes.
    if (controller.signal.aborted) throw Object.assign(new OAuthError('oauth_timeout', '플랫폼이 제때 답하지 않았어요. 잠시 뒤에 다시 연결해 주세요.', 504),{retryable:true});
    throw Object.assign(new OAuthError('oauth_unavailable', '플랫폼 로그인 서버에 닿지 못했어요. 잠시 뒤에 다시 해 주세요.', 502),{retryable:true});
  } finally {
    clearTimeout(timer);
  }
}

function expiry(seconds, now) {
  const value = Number(seconds);
  return Number.isFinite(value) && value > 0 && value < 10 * 366 * 86400 ? new Date(now + value * 1000).toISOString() : null;
}

function grantedScope(data, previous = '') {
  if (typeof data.scope === 'string') return data.scope;
  if (Array.isArray(data.permissions) && data.permissions.every(item => typeof item === 'string')) return data.permissions.join(',');
  return previous;
}

function credentials(platform, data, previous = {}, extra = {}, now = Date.now()) {
  const rawAccountId = data.open_id || data.user_id;
  const accountId = typeof rawAccountId === 'string' || (typeof rawAccountId === 'number' && Number.isSafeInteger(rawAccountId)) ? String(rawAccountId) : null;
  const refreshExpiryKey=platform==='youtube'?'refresh_token_expires_in':'refresh_expires_in',refreshExpiresAt=expiry(data[refreshExpiryKey],now);
  if(Object.hasOwn(data,refreshExpiryKey)&&!refreshExpiresAt)throw new OAuthError('token_exchange_failed','갱신 권한의 유효 기간을 확인하지 못했어요. 다시 연결해 주세요.',502);
  return {
    ...previous, ...extra,
    accessToken: data.access_token,
    refreshToken: data.refresh_token || previous.refreshToken || null,
    expiresAt: expiry(data.expires_in ?? data.expires, now),
    refreshExpiresAt: refreshExpiresAt || previous.refreshExpiresAt || null,
    issuedAt: new Date(now).toISOString(),
    scope: grantedScope(data, previous.scope || ''),
    tokenType: data.token_type || 'Bearer',
    ...(accountId ? { accountId } : {}),
  };
}

// Only call with the server's OAuth exchange result, never browser-supplied grants.
// requirePublishing needs readonly+upload, requireComments needs force-ssl; both prove channel ownership with channels.list(mine=true).
// requireAnalytics keeps an already granted yt-analytics.readonly and the youtube.readonly that reports.query needs with it:
// a partial Google consent that drops either never replaces the stored token, so a reconnect cannot stop channel statistics.
export async function verifyYouTubePublishingConnection({channel,credentials={},fetchImpl=fetch,clock=()=>new Date().toISOString(),signal,authorize,requireComments=false,requirePublishing=true,requireAnalytics=false,requireReadonly=false}={}) {
  // requireReadonly keeps an already granted youtube.readonly (channel statistics reads): a comment reconnect whose consent
  // returns only force-ssl is refused, so the stored token never loses it.
  const scopes=String(credentials.scope||'').split(/[ ,]+/),needed=[...new Set([...(requirePublishing?YOUTUBE_PUBLISH_SCOPES:[]),...(requireComments?[YOUTUBE_COMMENT_SCOPE]:[]),...(requireReadonly?[YOUTUBE_READONLY_SCOPE]:[])])];
  if(!needed.length&&!requireAnalytics)throw new OAuthError('YOUTUBE_SCOPES_REQUIRED','확인할 YouTube 권한을 고르지 않았어요.',409);
  if(requireAnalytics&&credentials.accessToken&&YOUTUBE_ANALYTICS_REQUIRED.some(scope=>!scopes.includes(scope)))throw new OAuthError('YOUTUBE_SCOPES_REQUIRED','기존 YouTube 통계(Analytics) 조회 권한도 함께 허용해 주세요. 통계 권한이 빠진 연결로는 바꾸지 않았어요.',409);
  if(!credentials.accessToken||needed.some(scope=>!scopes.includes(scope)))throw new OAuthError('YOUTUBE_SCOPES_REQUIRED',requirePublishing&&requireComments?'Google 로그인에서 YouTube 조회·업로드·댓글 관리 권한을 모두 허용해 주세요.':requireComments&&requireReadonly?'Google 로그인에서 YouTube 조회·댓글 관리 권한을 모두 허용해 주세요. 조회 권한이 빠진 연결로는 바꾸지 않았어요.':requireComments?'Google 로그인에서 YouTube 댓글 관리 권한을 허용해 주세요.':requireReadonly&&!requirePublishing?'Google 로그인에서 YouTube 조회 권한을 허용해 주세요.':'Google 로그인에서 YouTube 조회·업로드 권한을 모두 허용해 주세요.',409);
  if(!Number.isFinite(Date.parse(credentials.expiresAt))||Date.parse(credentials.expiresAt)<=Date.parse(clock()))throw new OAuthError('YOUTUBE_TOKEN_EXPIRED','YouTube 로그인 유효 기간을 확인하지 못했어요. 다시 연결해 주세요.',409);
  const combined=signal?AbortSignal.any([signal,AbortSignal.timeout(15000)]):AbortSignal.timeout(15000);
  const read=async query=>{
    authorize?.();if(combined.aborted)throw new OAuthError('YOUTUBE_CONNECTION_STOPPED','YouTube 연결 확인이 중단됐어요.',409);
    try{
      const url=new URL('https://www.googleapis.com/youtube/v3/channels');for(const [key,value]of Object.entries({part:'id',maxResults:'50',...query}))url.searchParams.set(key,value);
      const response=await fetchImpl(url.href,{method:'GET',headers:{Authorization:'Bearer '+credentials.accessToken,Accept:'application/json'},redirect:'error',signal:combined});
      if(!response.ok)throw new OAuthError('YOUTUBE_CONNECTION_FAILED','YouTube 계정 정보를 확인하지 못했어요. 권한을 확인한 뒤 다시 연결해 주세요.',502);
      const data=await response.json();authorize?.();if(!Array.isArray(data.items))throw new OAuthError('YOUTUBE_CONNECTION_FAILED','YouTube 계정 응답을 확인하지 못했어요.',502);return data;
    }catch(error){if(error instanceof OAuthError)throw error;throw new OAuthError('YOUTUBE_CONNECTION_FAILED','YouTube 계정 연결을 확인하지 못했어요. 다시 시도해 주세요.',502);}
  };
  if(!channel?.externalId&&!channel?.handle)throw new OAuthError('YOUTUBE_ACCOUNT_REQUIRED','먼저 게시할 YouTube 채널 주소를 등록해 주세요.',409);
  const target=await read(channel.externalId?{id:channel.externalId}:{forHandle:channel.handle}),id=target.items.length===1?target.items[0]?.id:null;
  if(!/^UC[A-Za-z0-9_-]{22}$/.test(id||'')||channel.externalId&&channel.externalId!==id)throw new OAuthError('YOUTUBE_ACCOUNT_MISMATCH','등록한 YouTube 채널을 확인하지 못했어요.',409);
  const mine=await read({mine:'true'});if(!mine.items.some(item=>item.id===id)||credentials.accountId&&credentials.accountId!==id)throw new OAuthError('YOUTUBE_ACCOUNT_MISMATCH','등록한 YouTube 채널의 소유자 계정으로 로그인해 주세요.',409);
  authorize?.();return {identity:{id},credentials:{...credentials,accountId:id,authType:'google-oauth',permissionsVerifiedAt:new Date(clock()).toISOString()}};
}

export const verifyYouTubeCommentConnection=(options={})=>verifyYouTubePublishingConnection({...options,requireComments:true,requirePublishing:options.requirePublishing===true});

export async function exchangeCode(platform, { clientId, clientSecret, redirectUri, code, verifier, apiVersion } = {}, { fetchImpl = fetch } = {}) {
  definition(platform);
  required(clientId, 'provider_not_configured', '관리자가 플랫폼 연결을 먼저 준비해야 해요.');
  required(clientSecret, 'provider_not_configured', '관리자가 플랫폼 연결을 먼저 준비해야 해요.');
  required(code, 'missing_code', '플랫폼에서 연결을 허락해 주세요.');
  const redirect = checkedRedirect(platform, redirectUri);
  const base = { client_id: clientId, client_secret: clientSecret, redirect_uri: redirect, code, grant_type: 'authorization_code' };
  if (platform === 'youtube') {
    const data = await requestToken(platform, 'https://oauth2.googleapis.com/token', { ...base, ...(verifier ? { code_verifier: verifier } : {}) }, { fetchImpl });
    return credentials(platform, data, {}, { authType: 'google-oauth', authorized: true });
  }
  if (platform === 'tiktok') {
    const { client_id, ...values } = base;
    const data = await requestToken(platform, 'https://open.tiktokapis.com/v2/oauth/token/', { ...values, client_key: client_id, ...(verifier ? { code_verifier: verifier } : {}) }, { fetchImpl });
    return credentials(platform, data, {}, { authType: 'tiktok-login', authorized: true });
  }
  if (platform === 'instagram') {
    const short = await requestToken(platform, 'https://api.instagram.com/oauth/access_token', base, { fetchImpl, multipart: true });
    const long = await requestToken(platform, 'https://graph.instagram.com/access_token', { grant_type: 'ig_exchange_token', client_secret: clientSecret, access_token: short.access_token }, { fetchImpl, method: 'GET' });
    return credentials(platform, { ...short, ...long }, {}, { authType: 'instagram-login', graphHost: 'graph.instagram.com', apiVersion: version(apiVersion), authorized: true, longLived: true });
  }
  const endpoint = `https://graph.facebook.com/${version(apiVersion)}/oauth/access_token`;
  const { grant_type, ...fbValues } = base;
  const short = await requestToken(platform, endpoint, fbValues, { fetchImpl, method: 'GET' });
  const long = await requestToken(platform, endpoint, { client_id: clientId, client_secret: clientSecret, grant_type: 'fb_exchange_token', fb_exchange_token: short.access_token }, { fetchImpl, method: 'GET' });
  // This is a User token. Bind /me/accounts to the requested Page before use.
  return credentials(platform, { ...short, ...long }, {}, { authType: 'facebook-user', graphHost: 'graph.facebook.com', apiVersion: version(apiVersion), authorized: true, longLived: true });
}

export async function refreshCredentials(platform, current, clientConfig = {}, { fetchImpl = fetch, clock = Date.now } = {}) {
  definition(platform);
  required(current?.accessToken, 'connection_required', '이 페이지의 계정을 먼저 연결해 주세요.');
  const now = new Date(clock()).getTime();
  const renewed = data => {
    const value=credentials(platform,data,current,{},now);
    if(!value.expiresAt||current.accountId&&value.accountId!==current.accountId)throw new OAuthError('token_exchange_failed','갱신한 인증 정보의 계정과 유효 기간을 확인하지 못했어요. 다시 연결해 주세요.',502);
    return value;
  };
  const expiration = Date.parse(current.expiresAt || '');
  const refreshWindow = platform === 'instagram' ? 7 * DAY : 5 * 60_000;
  if (!clientConfig.force && Number.isFinite(expiration) && expiration > now + refreshWindow) return { ...current };
  if (platform === 'facebook') {
    if (Number.isFinite(expiration) && expiration <= now) throw new OAuthError('reconnect_required', 'Facebook 연결이 만료됐어요. 다시 연결해 주세요.', 401);
    // Facebook has no refresh-token grant. A Page token may have no expiry.
    return { ...current };
  }
  if (platform === 'instagram') {
    if (Number.isFinite(expiration) && expiration <= now) throw new OAuthError('reconnect_required', 'Instagram 연결이 만료됐어요. 다시 연결해 주세요.', 401);
    // A manually verified token has no invented issue date or expiry. The IG
    // refresh endpoint is only valid for proven long-lived Instagram Login tokens.
    if(current.refreshMode==='external-manual'||current.authType&&current.authType!=='instagram-login'||current.metaIdentityVersion===1&&current.longLived!==true)return {...current};
    const issued = Date.parse(current.issuedAt || '');
    if (Number.isFinite(issued) && now - issued < DAY) return { ...current };
    const data = await requestToken(platform, 'https://graph.instagram.com/refresh_access_token', { grant_type: 'ig_refresh_token', access_token: current.accessToken }, { fetchImpl, method: 'GET' });
    return renewed(data);
  }
  required(current.refreshToken, 'reconnect_required', '연결을 자동으로 이어 갈 권한이 없어요. 계정을 다시 연결해 주세요.');
  const refreshExpiration = Date.parse(current.refreshExpiresAt || '');
  if (Number.isFinite(refreshExpiration) && refreshExpiration <= now) throw new OAuthError('reconnect_required', '계정 연결이 만료됐어요. 다시 연결해 주세요.', 401);
  const { clientId, clientSecret } = clientConfig;
  required(clientId, 'provider_not_configured', '관리자가 플랫폼 연결을 먼저 준비해야 해요.');
  required(clientSecret, 'provider_not_configured', '관리자가 플랫폼 연결을 먼저 준비해야 해요.');
  const values = { client_secret: clientSecret, grant_type: 'refresh_token', refresh_token: current.refreshToken };
  const endpoint = platform === 'youtube' ? 'https://oauth2.googleapis.com/token' : 'https://open.tiktokapis.com/v2/oauth/token/';
  values[platform === 'youtube' ? 'client_id' : 'client_key'] = clientId;
  const data = await requestToken(platform, endpoint, values, { fetchImpl });
  return renewed(data);
}
