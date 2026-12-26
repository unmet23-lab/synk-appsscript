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
// Threads API (graph.threads.net v1.0): https://developers.facebook.com/docs/threads/get-started
// A reply is published like any post (POST /{user-id}/threads with reply_to_id, then /threads_publish), so answering
// comments needs threads_content_publish next to threads_manage_replies; reading them needs threads_read_replies.
export const THREADS_BASIC_SCOPE = 'threads_basic';
export const THREADS_READ_REPLIES_SCOPE = 'threads_read_replies';
export const THREADS_MANAGE_REPLIES_SCOPE = 'threads_manage_replies';
export const THREADS_PUBLISH_SCOPE = 'threads_content_publish';
export const THREADS_INSIGHTS_SCOPE = 'threads_manage_insights';
const THREADS_COMMENT_SCOPES = [THREADS_BASIC_SCOPE, THREADS_READ_REPLIES_SCOPE, THREADS_MANAGE_REPLIES_SCOPE, THREADS_PUBLISH_SCOPE];
const THREADS_PUBLISHING_SCOPES = [THREADS_BASIC_SCOPE, THREADS_PUBLISH_SCOPE];
const THREADS_GRAPH = 'https://graph.threads.net';
export const THREADS_COMMENTS_ONLY_MESSAGE = 'Threads는 현재 댓글 수집(comments=1) 연결만 지원해요.';
export const THREADS_RESPONSE_LIMIT = 2 * 1024 * 1024;

// Reads a response body as UTF-8 text but never holds more than `limit` bytes: a declared Content-Length over the limit
// is refused before reading, and a streamed body (no or a false Content-Length, compressed or chunked) is cancelled as
// soon as the running total passes the limit. Only a mock without a body stream falls back to response.text().
export async function readLimitedText(response, limit = THREADS_RESPONSE_LIMIT) {
  const tooLarge = () => Object.assign(new Error('response too large'), { code: 'RESPONSE_TOO_LARGE' });
  if (Number(response?.headers?.get?.('content-length') || 0) > limit) {
    await response?.body?.cancel?.().catch?.(() => {});
    throw tooLarge();
  }
  if (response?.body && typeof response.body.getReader === 'function') {
    const reader = response.body.getReader(), decoder = new TextDecoder('utf-8');
    let totalBytes = 0, text = '';
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      const chunk = value instanceof Uint8Array ? value : new Uint8Array(value);
      totalBytes += chunk.byteLength;
      if (totalBytes > limit) {
        await reader.cancel().catch(() => {});
        throw tooLarge();
      }
      text += decoder.decode(chunk, { stream: true });
    }
    return text + decoder.decode();
  }
  const text = await response.text();
  if (Buffer.byteLength(text) > limit) throw tooLarge();
  return text;
}

// The handle registered on a Threads channel: channel.handle first, else the @username of a threads.com / threads.net
// profile URL. Lower case, without "@". Empty when none is registered.
export function threadsRegisteredHandle(channel) {
  const handle = typeof channel?.handle === 'string' ? channel.handle.trim().replace(/^@/, '') : '';
  if (handle) return handle.toLowerCase();
  const match = typeof channel?.url === 'string' ? channel.url.match(/threads\.(?:com|net)\/@([^/?#]+)/i) : null;
  if (!match) return '';
  let value = match[1];
  try { value = decodeURIComponent(value); } catch {}
  return value.trim().replace(/^@/, '').toLowerCase();
}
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
  // Threads only connects for comment collection (and replies); there is no Threads statistics collector, so
  // threads_manage_insights is never requested.
  threads: {
    name: 'Threads', requiresHttps: true, refreshMode: 'long-lived-token',
    scopes: THREADS_COMMENT_SCOPES,
  },
});

// The exact Threads scopes one OAuth start asks for. Earlier, unverified grants are never inherited. Only a comment
// connection is supported: a statistics or publishing-only request is refused (there is no collector for it).
export function threadsAuthorizationScopes({ comments = false, publishing = false } = {}) {
  if (!comments) throw new OAuthError('THREADS_COMMENTS_REQUIRED', THREADS_COMMENTS_ONLY_MESSAGE, 400);
  return [...new Set([...THREADS_COMMENT_SCOPES, ...(publishing ? THREADS_PUBLISHING_SCOPES : [])])];
}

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
  const requested=platform==='threads'?threadsAuthorizationScopes({comments,publishing}):meta&&(comments||publishing)?[...(comments?commentScopes:[]),...(publishing?publishScopes:[])]:platform==='youtube'&&(comments||publishing)?[...(publishing?publishScopes:provider.scopes),...(comments?commentScopes:[])]:provider.scopes;
  const scopes=platform==='threads'?requested:[...new Set([...requested,...(Array.isArray(existingGrantedScopes)?existingGrantedScopes.filter(scope=>allowed.has(scope)):[])])];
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
  } else if (platform === 'threads') {
    endpoint = 'https://threads.net/oauth/authorize';
    params.set('scope', scopes.join(','));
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

// Proves a Threads login before it replaces anything. The account comes only from /v1.0/me (a string id), pinned to an
// already known channel.externalId and, whenever a handle is registered (channel.handle or the channel URL's @username),
// to that handle as well. Reading is proven by real probes (/threads for threads_basic, /replies for
// threads_read_replies). The Threads token exchange returns no scope, so writing is proven by the non-destructive
// GET /{user-id}/threads_publishing_limit: quota_usage/config are answered only with threads_content_publish and
// reply_quota_usage/reply_config only with threads_manage_replies as well. credentials.scope holds verified scopes only.
export async function verifyThreadsConnection({ channel, credentials = {}, fetchImpl = fetch, clock = () => new Date().toISOString(), signal, authorize, requireComments = true, requirePublishing = false, requestedScopes = [] } = {}) {
  if (!requireComments) throw new OAuthError('THREADS_COMMENTS_REQUIRED', THREADS_COMMENTS_ONLY_MESSAGE, 400);
  const at = Date.parse(clock());
  if (!credentials.accessToken) throw new OAuthError('THREADS_CONNECTION_FAILED', 'Threads 로그인 결과를 받지 못했어요. 다시 연결해 주세요.', 409);
  if (!Number.isFinite(Date.parse(credentials.expiresAt)) || Date.parse(credentials.expiresAt) <= at) throw new OAuthError('THREADS_TOKEN_EXPIRED', 'Threads 로그인 유효 기간을 확인하지 못했어요. 다시 연결해 주세요.', 409);
  const requested = new Set(Array.isArray(requestedScopes) ? requestedScopes.filter(scope => typeof scope === 'string') : []);
  if (requirePublishing && !requested.has(THREADS_PUBLISH_SCOPE)) throw new OAuthError('THREADS_SCOPES_REQUIRED', 'Threads 게시 권한을 요청하지 않은 연결이에요. 다시 연결해 주세요.', 409);
  const combined = signal ? AbortSignal.any([signal, AbortSignal.timeout(15_000)]) : AbortSignal.timeout(15_000);
  const scopeDenied = (status, code) => [401, 403].includes(status) || [10, 190, 200].includes(code);
  const read = async (path, fields, { probe = null } = {}) => {
    authorize?.();
    if (combined.aborted) throw new OAuthError('THREADS_CONNECTION_STOPPED', 'Threads 연결 확인이 중단됐어요.', 409);
    let response, data;
    try {
      const url = new URL(`/v1.0/${path}`, THREADS_GRAPH);
      for (const [key, value] of Object.entries(fields)) url.searchParams.set(key, value);
      response = await fetchImpl(url.href, { method: 'GET', headers: { Authorization: 'Bearer ' + credentials.accessToken, Accept: 'application/json' }, redirect: 'error', signal: combined });
      data = JSON.parse(await readLimitedText(response));
    } catch {
      // Never propagate the URL, the token or the provider's message.
      throw new OAuthError('THREADS_CONNECTION_FAILED', 'Threads 계정 연결을 확인하지 못했어요. 다시 시도해 주세요.', 502);
    }
    authorize?.();
    const code = Number(data?.error?.code);
    if (!response.ok || data?.error) {
      if (probe && scopeDenied(response.status, code)) throw new OAuthError('THREADS_SCOPES_REQUIRED', probe, 409);
      throw new OAuthError('THREADS_CONNECTION_FAILED', 'Threads 계정 정보를 확인하지 못했어요. 권한을 확인한 뒤 다시 연결해 주세요.', 502);
    }
    return data;
  };
  const me = await read('me', { fields: 'id,username,name' }, { probe: 'Threads 로그인에서 프로필 조회(threads_basic) 권한을 허용해 주세요.' });
  const accountId = typeof me?.id === 'string' && /^\d{1,50}$/.test(me.id) ? me.id : null, username = typeof me?.username === 'string' ? me.username.trim() : '';
  if (!accountId || !username) throw new OAuthError('THREADS_CONNECTION_FAILED', 'Threads 계정 ID를 확인하지 못했어요.', 502);
  if (credentials.unverifiedUserId && credentials.unverifiedUserId !== accountId) throw new OAuthError('THREADS_ACCOUNT_MISMATCH', 'Threads 로그인 결과의 계정이 서로 달라요. 다시 연결해 주세요.', 409);
  // A known account is pinned by its id, and a registered handle must match too: the same numeric id answering with a
  // different @username is refused, whether or not the id was already known.
  const registeredHandle = threadsRegisteredHandle(channel);
  if (!channel?.externalId && !registeredHandle) throw new OAuthError('THREADS_ACCOUNT_REQUIRED', '먼저 연결할 Threads 계정 주소를 등록해 주세요.', 409);
  if (channel?.externalId && channel.externalId !== accountId) throw new OAuthError('THREADS_ACCOUNT_MISMATCH', '이 채널에 연결돼 있던 Threads 계정으로 로그인해 주세요.', 409);
  if (registeredHandle && registeredHandle !== username.replace(/^@/, '').toLowerCase()) throw new OAuthError('THREADS_ACCOUNT_MISMATCH', '등록한 Threads 계정(@핸들)으로 로그인해 주세요.', 409);
  const posts = await read(`${accountId}/threads`, { fields: 'id', limit: '1' }, { probe: 'Threads 로그인에서 프로필 조회(threads_basic) 권한을 허용해 주세요.' });
  if (!Array.isArray(posts?.data)) throw new OAuthError('THREADS_CONNECTION_FAILED', 'Threads 게시물 목록을 확인하지 못했어요.', 502);
  const verifiedScopes = [THREADS_BASIC_SCOPE], verifiedAt = new Date(at).toISOString();
  const replies = await read(`${accountId}/replies`, { fields: 'id', limit: '1' }, { probe: 'Threads 로그인에서 답글 읽기(threads_read_replies) 권한을 허용해 주세요. 권한이 빠진 연결로는 바꾸지 않았어요.' });
  if (!Array.isArray(replies?.data)) throw new OAuthError('THREADS_CONNECTION_FAILED', 'Threads 답글 목록을 확인하지 못했어요.', 502);
  verifiedScopes.push(THREADS_READ_REPLIES_SCOPE);
  // Write grants: proven by the publishing-limit fields themselves, never by what was asked for.
  const writeMissing = 'Threads 로그인에서 답글 게시·관리(threads_content_publish, threads_manage_replies) 권한을 모두 허용해 주세요. 권한이 빠진 연결로는 바꾸지 않았어요.';
  const limits = await read(`${accountId}/threads_publishing_limit`, { fields: 'quota_usage,config,reply_quota_usage,reply_config' }, { probe: writeMissing });
  const entry = Array.isArray(limits?.data) && limits.data[0] && typeof limits.data[0] === 'object' ? limits.data[0] : null;
  if (entry && (Number.isFinite(entry.quota_usage) || (entry.config && typeof entry.config === 'object'))) verifiedScopes.push(THREADS_PUBLISH_SCOPE);
  if (entry && verifiedScopes.includes(THREADS_PUBLISH_SCOPE) && (Number.isFinite(entry.reply_quota_usage) || (entry.reply_config && typeof entry.reply_config === 'object'))) verifiedScopes.push(THREADS_MANAGE_REPLIES_SCOPE);
  if (![THREADS_PUBLISH_SCOPE, THREADS_MANAGE_REPLIES_SCOPE].every(scope => verifiedScopes.includes(scope))) throw new OAuthError('THREADS_SCOPES_REQUIRED', writeMissing, 409);
  const requestedWriteScopes = [...requested].filter(scope => [THREADS_MANAGE_REPLIES_SCOPE, THREADS_PUBLISH_SCOPE].includes(scope));
  const { unverifiedUserId, ...rest } = credentials;
  const capabilityVerification = { comments: { verifiedAt, method: 'threads-replies-probe', verifiedRead: true, writeStatus: 'verified', writeMethod: 'threads-publishing-limit', writeStatusAt: verifiedAt } };
  authorize?.();
  return {
    identity: { id: accountId, username },
    credentials: { ...rest, accountId, username, authType: 'threads-login', scope: verifiedScopes.join(','), verifiedScopes, requestedWriteScopes, capabilityVerification, permissionsVerifiedAt: verifiedAt },
  };
}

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
  if (platform === 'threads') {
    // Threads appends exactly "#_" to the code it redirects with; only that suffix is removed.
    const raw = code.endsWith('#_') ? code.slice(0, -2) : code;
    required(raw, 'missing_code', '플랫폼에서 연결을 허락해 주세요.');
    const short = await requestToken(platform, `${THREADS_GRAPH}/oauth/access_token`, { ...base, code: raw }, { fetchImpl });
    // Meta's documented exception: the long-lived exchange takes the token in the query. requestToken never puts the
    // URL, the token or the provider message into an error.
    const long = await requestToken(platform, `${THREADS_GRAPH}/access_token`, { grant_type: 'th_exchange_token', client_secret: clientSecret, access_token: short.access_token }, { fetchImpl, method: 'GET' });
    // A numeric user_id may already have lost precision in JSON.parse (64-bit ids), so it is never the account id.
    // Only an all-digit string is kept, as an unverified hint; verifyThreadsConnection takes the id from /me.
    const hint = typeof short.user_id === 'string' && /^\d{1,50}$/.test(short.user_id) ? short.user_id : null;
    const value = credentials(platform, { access_token: long.access_token, token_type: long.token_type, expires_in: long.expires_in }, {}, { authType: 'threads-login', graphHost: 'graph.threads.net', apiVersion: 'v1.0', authorized: true, longLived: true });
    return { ...value, scope: '', ...(hint ? { unverifiedUserId: hint } : {}) };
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
  // Threads long-lived tokens live 60 days and are renewed in their last 30 (at most once a day).
  const refreshWindow = platform === 'instagram' ? 7 * DAY : platform === 'threads' ? 30 * DAY : 5 * 60_000;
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
  if (platform === 'threads') {
    if (Number.isFinite(expiration) && expiration <= now) throw new OAuthError('reconnect_required', 'Threads 연결이 만료됐어요. 다시 연결해 주세요.', 401);
    if (current.authType !== 'threads-login' || current.longLived !== true) return { ...current };
    const issued = Date.parse(current.issuedAt || '');
    if (Number.isFinite(issued) && now - issued < DAY) return { ...current };
    const data = await requestToken(platform, `${THREADS_GRAPH}/refresh_access_token`, { grant_type: 'th_refresh_token', access_token: current.accessToken }, { fetchImpl, method: 'GET' });
    // A refresh answer never changes the account: any user_id in it is ignored (precision, see exchangeCode).
    const { user_id, ...rest } = data;
    return renewed(rest);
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
