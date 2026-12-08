import test from 'node:test';
import assert from 'node:assert/strict';
import { providers, createAuthorization, exchangeCode, refreshCredentials, verifyYouTubePublishingConnection, OAuthError } from './oauth.mjs';
import { verifyThreadsConnection, threadsAuthorizationScopes, readLimitedText, threadsRegisteredHandle, THREADS_BASIC_SCOPE, THREADS_READ_REPLIES_SCOPE, THREADS_MANAGE_REPLIES_SCOPE, THREADS_PUBLISH_SCOPE, THREADS_INSIGHTS_SCOPE } from './oauth.mjs';

const DAY = 86_400_000;
const config = { clientId: 'fixture-client', clientSecret: 'fixture-secret', redirectUri: 'https://sns.example.test/api/oauth/youtube/callback' };
const flow = { ...config, code: 'fixture-code', state: 'fixture-state-01234567890123456789' };
const date = offset => new Date(Date.now() + offset).toISOString();
const failNetwork = async () => { assert.fail('This path must not call the provider'); };

test('comment OAuth is an explicit addition and verified unknown-expiry IG tokens do not refresh on first read',async()=>{
  const ig=new URL(createAuthorization('instagram',{...flow,comments:true})),fb=new URL(createAuthorization('facebook',{...flow,comments:true}));
  assert.ok(ig.searchParams.get('scope').includes('instagram_business_manage_comments'));assert.ok(fb.searchParams.get('scope').includes('pages_manage_engagement'));
  assert.ok(!ig.searchParams.get('scope').includes('manage_insights'));assert.ok(!fb.searchParams.get('scope').includes('read_insights'));
  assert.ok(new URL(createAuthorization('instagram',{...flow,comments:true,existingGrantedScopes:['instagram_business_manage_insights','forged']})).searchParams.get('scope').includes('manage_insights'));
  const token={accessToken:'synthetic-existing',authType:'instagram-login',metaIdentityVersion:1,expiresAt:null,expiryStatus:'not-provided'};
  assert.deepEqual(await refreshCredentials('instagram',token,{}, {fetchImpl:failNetwork}),token);
});

test('publishing OAuth requests the correct capability and preserves only allowlisted existing grants',()=>{
  const scopes=(platform,options)=>new URL(createAuthorization(platform,{...flow,...options})).searchParams.get('scope').split(/[ ,]+/);
  assert.deepEqual(scopes('instagram',{publishing:true}),['instagram_business_basic','instagram_business_content_publish']);
  assert.deepEqual(scopes('facebook',{publishing:true}),['pages_show_list','pages_read_engagement','pages_manage_posts']);
  assert.ok(!scopes('instagram',{publishing:true}).some(scope=>scope.includes('insights')));assert.ok(!scopes('facebook',{publishing:true}).includes('read_insights'));
  const combined=scopes('instagram',{publishing:true,comments:true,existingGrantedScopes:['instagram_business_manage_insights','forged_scope','pages_manage_posts']});
  for(const scope of ['instagram_business_basic','instagram_business_manage_comments','instagram_business_content_publish','instagram_business_manage_insights'])assert.ok(combined.includes(scope));
  assert.ok(!combined.includes('forged_scope'));assert.ok(!combined.includes('pages_manage_posts'));assert.equal(combined.length,new Set(combined).size);
  assert.ok(scopes('instagram',{comments:true,existingGrantedScopes:['instagram_business_content_publish']}).includes('instagram_business_content_publish'));
  const youtube=scopes('youtube',{publishing:true});assert.ok(youtube.includes('https://www.googleapis.com/auth/youtube.upload'));assert.ok(youtube.includes('https://www.googleapis.com/auth/youtube.readonly'));assert.ok(!youtube.includes('https://www.googleapis.com/auth/yt-analytics.readonly'));
  assert.ok(!scopes('youtube',{}).includes('https://www.googleapis.com/auth/youtube.upload'));assert.ok(!scopes('tiktok',{publishing:true}).includes('video.publish'));
});

const ytId='UC'+'A'.repeat(22),ytOther='UC'+'B'.repeat(22),ytClock=()=> '2026-10-14T00:00:00.000Z';
const ytCredentials={accessToken:'synthetic-google-private',refreshToken:'synthetic-refresh-private',authType:'google-oauth',scope:'https://www.googleapis.com/auth/youtube.readonly https://www.googleapis.com/auth/youtube.upload',expiresAt:'2026-10-14T01:00:00.000Z'};
test('YouTube publishing proof uses server-observed target and ownership with a header token',async()=>{
  const calls=[],fetchImpl=async(raw,options)=>{const url=new URL(raw);calls.push({url,options});return {ok:true,json:async()=>({items:[{id:ytId}]})};};let authorized=0;
  const result=await verifyYouTubePublishingConnection({channel:{handle:'@synk'},credentials:ytCredentials,clock:ytClock,fetchImpl,authorize:()=>authorized++});
  assert.deepEqual(result.identity,{id:ytId});assert.equal(result.credentials.accountId,ytId);assert.equal(result.credentials.permissionsVerifiedAt,ytClock());assert.equal(result.credentials.refreshToken,ytCredentials.refreshToken);assert.equal(ytCredentials.accountId,undefined);
  assert.equal(calls.length,2);assert.equal(calls[0].url.searchParams.get('forHandle'),'@synk');assert.equal(calls[1].url.searchParams.get('mine'),'true');assert.ok(authorized>=4);
  for(const {url,options} of calls){assert.equal(url.origin,'https://www.googleapis.com');assert.ok(!url.href.includes(ytCredentials.accessToken));assert.equal(options.headers.Authorization,'Bearer '+ytCredentials.accessToken);assert.equal(options.method,'GET');assert.equal(options.redirect,'error');}
});

test('YouTube publishing refuses missing grants or invalid expiry before a network request',async()=>{
  for(const credentials of [{...ytCredentials,scope:'https://www.googleapis.com/auth/youtube.readonly'},{...ytCredentials,scope:'https://www.googleapis.com/auth/youtube.upload'},{...ytCredentials,accessToken:''},{...ytCredentials,expiresAt:null},{...ytCredentials,expiresAt:'2026-10-14T00:00:00.000Z'}])await assert.rejects(verifyYouTubePublishingConnection({channel:{externalId:ytId},credentials,clock:ytClock,fetchImpl:failNetwork}),OAuthError);
});

test('YouTube publishing rejects unrelated ownership, exchanged account mismatch and malformed targets',async()=>{
  for(const [target,owned,credentials] of [[ytOther,ytOther,ytCredentials],[ytId,ytOther,ytCredentials],[ytId,ytId,{...ytCredentials,accountId:ytOther}],['invalid-id','invalid-id',ytCredentials]]){
    let reads=0;const fetchImpl=async()=>({ok:true,json:async()=>({items:[{id:++reads===1?target:owned}]})});
    await assert.rejects(verifyYouTubePublishingConnection({channel:{externalId:ytId},credentials,clock:ytClock,fetchImpl}),{code:'YOUTUBE_ACCOUNT_MISMATCH'});
  }
});

test('YouTube proof honors authorization changes and never exposes provider error details',async()=>{
  let allowed=true,calls=0;const fetchImpl=async()=>{calls++;allowed=false;return {ok:true,json:async()=>({items:[{id:ytId}]})};};
  await assert.rejects(verifyYouTubePublishingConnection({channel:{externalId:ytId},credentials:ytCredentials,clock:ytClock,fetchImpl,authorize:()=>{if(!allowed)throw Error('synthetic-secret-detail');}}),error=>error instanceof OAuthError&&!error.message.includes('synthetic-secret-detail'));assert.equal(calls,1);
  for(const fetchImpl of [async()=>{throw Error('synthetic-google-private');},async()=>({ok:false,json:async()=>({error:'synthetic-google-private'})}),async()=>({ok:true,json:async()=>({items:null})})])await assert.rejects(verifyYouTubePublishingConnection({channel:{externalId:ytId},credentials:ytCredentials,clock:ytClock,fetchImpl}),error=>error instanceof OAuthError&&!error.message.includes('synthetic-google-private'));
  const controller=new AbortController();controller.abort();await assert.rejects(verifyYouTubePublishingConnection({channel:{externalId:ytId},credentials:ytCredentials,clock:ytClock,signal:controller.signal,fetchImpl:failNetwork}),{code:'YOUTUBE_CONNECTION_STOPPED'});
});
function fakeProvider(responses) {
  const calls = [];
  const fetchImpl = async (url, options) => {
    calls.push({ url: new URL(url), options });
    const payload = responses[calls.length - 1];
    assert.notEqual(payload, undefined, 'Unexpected provider request');
    return { ok: true, json: async () => payload };
  };
  return { calls, fetchImpl };
}

test('provider readiness requires both client values and never exposes credentials', async () => {
  assert(providers().every(provider => provider.configured === false));
  const states = providers({ youtube: config, instagram: { clientId: 'id-only' }, tiktok: { clientSecret: 'secret-only' } });
  assert.equal(states.find(provider => provider.id === 'youtube').configured, true);
  assert.equal(states.find(provider => provider.id === 'instagram').configured, false);
  assert.equal(states.find(provider => provider.id === 'tiktok').configured, false);
  assert(!JSON.stringify(states).includes(config.clientId));
  assert(!JSON.stringify(states).includes(config.clientSecret));
  assert.equal(providers(new Map([['provider:facebook', config]])).find(provider => provider.id === 'facebook').configured, true);
  assert.throws(() => createAuthorization('youtube', { ...flow, clientId: '' }), { code: 'provider_not_configured' });
  await assert.rejects(() => exchangeCode('youtube', { ...flow, clientSecret: '' }, { fetchImpl: failNetwork }), { code: 'provider_not_configured' });
});

test('read-only OAuth scopes and provider parameter families stay separate', () => {
  const expected = {
    youtube: ['https://www.googleapis.com/auth/youtube.readonly', 'https://www.googleapis.com/auth/yt-analytics.readonly'],
    instagram: ['instagram_business_basic', 'instagram_business_manage_insights'],
    facebook: ['pages_show_list', 'pages_read_engagement'],
    tiktok: ['user.info.basic', 'user.info.profile', 'user.info.stats', 'video.list'],
  };
  for (const [platform, scopes] of Object.entries(expected)) {
    const url = new URL(createAuthorization(platform, flow));
    assert.deepEqual(url.searchParams.get('scope').split(platform === 'youtube' ? ' ' : ','), scopes);
    assert.equal(url.searchParams.get('state'), flow.state);
    assert.equal(url.searchParams.get('redirect_uri'), flow.redirectUri);
    assert.equal(url.searchParams.get('response_type'), 'code');
    assert.equal(url.searchParams.get(platform === 'tiktok' ? 'client_key' : 'client_id'), flow.clientId);
    assert.equal(url.searchParams.has('client_secret'), false);
    assert.equal(url.searchParams.has('code_challenge'), false);
  }
  const google = new URL(createAuthorization('youtube', flow));
  assert.equal(google.searchParams.get('access_type'), 'offline');
  assert(google.searchParams.get('prompt').includes('consent'));
  const instagram = new URL(createAuthorization('instagram', flow));
  assert.equal(instagram.hostname, 'www.instagram.com');
  assert.equal(instagram.searchParams.get('enable_fb_login'), '0');
});

test('Facebook statistics consent asks only page list and engagement read; legacy read_insights is never re-requested while other verified grants stay',()=>{
  const scopes=options=>new URL(createAuthorization('facebook',{...flow,...options})).searchParams.get('scope').split(',');
  assert.deepEqual(scopes({}),['pages_show_list','pages_read_engagement']);
  const legacy=scopes({existingGrantedScopes:['pages_show_list','pages_read_engagement','read_insights','pages_manage_posts','pages_read_user_content','pages_manage_engagement','forged_scope']});
  assert.deepEqual(legacy,['pages_show_list','pages_read_engagement','pages_manage_posts','pages_read_user_content','pages_manage_engagement']);
  for(const options of [{comments:true,existingGrantedScopes:['read_insights']},{publishing:true,existingGrantedScopes:['read_insights']},{comments:true,publishing:true,existingGrantedScopes:['read_insights']}])assert.ok(!scopes(options).includes('read_insights'));
  assert.deepEqual(providers().find(provider=>provider.id==='facebook').scopes,['pages_show_list','pages_read_engagement']);
});

test('YouTube consent excludes inherited Drive grants while retaining explicit verified YouTube capabilities',()=>{
  for(const options of [{},{publishing:true},{existingGrantedScopes:['https://www.googleapis.com/auth/youtube.upload','https://www.googleapis.com/auth/drive.file']}]){
    const url=new URL(createAuthorization('youtube',{...flow,...options})),scope=url.searchParams.get('scope').split(' ');
    assert.equal(url.searchParams.get('include_granted_scopes'),'false');
    assert.ok(scope.every(value=>value.startsWith('https://www.googleapis.com/auth/youtube.')||value==='https://www.googleapis.com/auth/yt-analytics.readonly'));
    assert.equal(scope.includes('https://www.googleapis.com/auth/drive.file'),false);
    assert.ok(scope.includes('https://www.googleapis.com/auth/youtube.readonly'));
    if(options.publishing||options.existingGrantedScopes)assert.ok(scope.includes('https://www.googleapis.com/auth/youtube.upload'));
    assert.equal(url.searchParams.get('state'),flow.state);
    assert.equal(url.searchParams.get('redirect_uri'),flow.redirectUri);
  }
});

test('callback URLs reject remote HTTP, credentials, fragments and malformed URLs', () => {
  for (const redirectUri of ['not a URL', 'http://sns.example.test/callback', 'https://user:password@sns.example.test/callback', 'https://sns.example.test/callback#fragment', 'javascript:alert(1)']) {
    assert.throws(() => createAuthorization('youtube', { ...flow, redirectUri }), OAuthError);
  }
  for (const platform of ['youtube', 'facebook']) {
    assert.doesNotThrow(() => createAuthorization(platform, { ...flow, redirectUri: `http://127.0.0.1:4191/api/oauth/${platform}/callback` }));
  }
  for (const platform of ['instagram', 'tiktok']) {
    assert.throws(() => createAuthorization(platform, { ...flow, redirectUri: `http://localhost:4191/api/oauth/${platform}/callback` }), { code: 'https_required' });
  }
  for (const platform of ['unknown', '__proto__', 'constructor']) assert.throws(() => createAuthorization(platform, flow), { code: 'unsupported_provider' });
  assert.throws(() => createAuthorization('youtube', { ...flow, state: 'short' }), { code: 'invalid_state' });
});

test('optional PKCE is encoded, while invalid challenge and API version are rejected', () => {
  const challenge = 'a'.repeat(43);
  for (const platform of ['youtube', 'tiktok']) {
    const url = new URL(createAuthorization(platform, { ...flow, challenge }));
    assert.equal(url.searchParams.get('code_challenge'), challenge);
    assert.equal(url.searchParams.get('code_challenge_method'), 'S256');
  }
  assert.throws(() => createAuthorization('tiktok', { ...flow, challenge: '<invalid>' }), { code: 'invalid_pkce' });
  assert.throws(() => createAuthorization('facebook', { ...flow, apiVersion: '../other' }), { code: 'invalid_api_version' });
});

test('Google code exchange uses form encoding, offline token and optional verifier', async () => {
  const mock = fakeProvider([{ access_token: 'google-access', refresh_token: 'google-refresh', expires_in: 3600, scope: 'https://www.googleapis.com/auth/youtube.readonly' }]);
  const result = await exchangeCode('youtube', { ...flow, verifier: 'verifier-value' }, mock);
  const call = mock.calls[0];
  assert.equal(call.url.href, 'https://oauth2.googleapis.com/token');
  assert.equal(call.options.method, 'POST');
  assert.equal(call.options.redirect, 'error');
  assert.equal(call.options.headers['Content-Type'], 'application/x-www-form-urlencoded');
  assert.equal(call.options.body.get('grant_type'), 'authorization_code');
  assert.equal(call.options.body.get('code_verifier'), 'verifier-value');
  assert.equal(result.authType, 'google-oauth');
  assert.equal(result.refreshToken, 'google-refresh');
  assert(Date.parse(result.expiresAt) > Date.now() + 3_500_000);
  assert.equal(result.scope, 'https://www.googleapis.com/auth/youtube.readonly');
});

test('Google refresh keeps old refresh token and granted scope when provider omits them', async () => {
  const current = { accessToken: 'old', refreshToken: 'retained-refresh', scope: 'granted', expiresAt: date(-1000), accountId: 'UC-fixture' };
  const mock = fakeProvider([{ access_token: 'new-google', expires_in: 3600 }]);
  const updated = await refreshCredentials('youtube', current, config, mock);
  assert.equal(mock.calls[0].options.body.get('grant_type'), 'refresh_token');
  assert.equal(mock.calls[0].options.body.get('refresh_token'), current.refreshToken);
  assert.equal(updated.refreshToken, current.refreshToken);
  assert.equal(updated.scope, 'granted');
  assert.equal(updated.accountId, 'UC-fixture');
  assert.equal(current.accessToken, 'old');
  await assert.rejects(() => refreshCredentials('youtube', { ...current, refreshToken: null }, config, { fetchImpl: failNetwork }), { code: 'reconnect_required' });
});

test('healthy tokens do not produce unnecessary token requests', async () => {
  const current = { accessToken: 'healthy', expiresAt: date(30 * DAY), issuedAt: date(-DAY) };
  for (const platform of ['youtube', 'instagram', 'facebook', 'tiktok']) {
    assert.deepEqual(await refreshCredentials(platform, current, {}, { fetchImpl: failNetwork }), current);
  }
});

test('Instagram exchanges short token with multipart then uses the long-lived token', async () => {
  const mock = fakeProvider([{ data: [{ access_token: 'short-instagram', user_id: '12345678901234567', permissions: ['instagram_business_basic'] }] }, { access_token: 'long-instagram', expires_in: 5_184_000 }]);
  const result = await exchangeCode('instagram', flow, mock);
  assert(mock.calls[0].options.body instanceof FormData);
  assert.equal(mock.calls[0].url.href, 'https://api.instagram.com/oauth/access_token');
  assert.equal(mock.calls[1].url.origin, 'https://graph.instagram.com');
  assert.equal(mock.calls[1].url.searchParams.get('grant_type'), 'ig_exchange_token');
  assert.equal(mock.calls[1].url.searchParams.get('access_token'), 'short-instagram');
  assert.equal(result.accessToken, 'long-instagram');
  assert.equal(result.refreshToken, null);
  assert.equal(result.accountId, '12345678901234567');
  assert.equal(result.authType, 'instagram-login');
  assert.equal(result.graphHost, 'graph.instagram.com');
});

test('Instagram refresh works without refreshToken and respects age/expiry', async () => {
  const current = { accessToken: 'old-instagram', issuedAt: date(-2 * DAY), expiresAt: date(2 * DAY), authType: 'instagram-login' };
  const mock = fakeProvider([{ access_token: 'refreshed-instagram', expires_in: 5_184_000 }]);
  const updated = await refreshCredentials('instagram', current, {}, mock);
  assert.equal(mock.calls[0].url.pathname, '/refresh_access_token');
  assert.equal(mock.calls[0].url.searchParams.get('grant_type'), 'ig_refresh_token');
  assert.equal(mock.calls[0].url.searchParams.get('access_token'), current.accessToken);
  assert.equal(updated.accessToken, 'refreshed-instagram');
  assert.equal(updated.refreshToken, null);
  const fresh = { ...current, issuedAt: date(-60_000) };
  assert.deepEqual(await refreshCredentials('instagram', fresh, { force: true }, { fetchImpl: failNetwork }), fresh);
  await assert.rejects(() => refreshCredentials('instagram', { ...current, expiresAt: date(-1000) }, {}, { fetchImpl: failNetwork }), { code: 'reconnect_required' });
});

test('Facebook returns a user token, exchanges long-lived token, and requires reconnect on expiry', async () => {
  const mock = fakeProvider([{ access_token: 'short-facebook', expires_in: 3600 }, { access_token: 'long-facebook', expires_in: 5_184_000 }]);
  const result = await exchangeCode('facebook', flow, mock);
  assert.equal(mock.calls[1].url.searchParams.get('grant_type'), 'fb_exchange_token');
  assert.equal(mock.calls[1].url.searchParams.get('fb_exchange_token'), 'short-facebook');
  assert.equal(result.authType, 'facebook-user');
  assert.equal(result.refreshToken, null);
  await assert.rejects(() => refreshCredentials('facebook', { ...result, expiresAt: date(-1000) }, config, { fetchImpl: failNetwork }), { code: 'reconnect_required' });
});

test('TikTok exchanges client_key and saves rotating refresh token and expiry', async () => {
  const mock = fakeProvider([
    { access_token: 'tiktok-access', refresh_token: 'old-refresh', expires_in: 86400, refresh_expires_in: 31_536_000, open_id: 'tiktok-user', scope: 'user.info.basic,video.list' },
    { access_token: 'new-tiktok-access', refresh_token: 'rotated-refresh', expires_in: 86400, refresh_expires_in: 30_000_000, open_id: 'tiktok-user' },
  ]);
  const result = await exchangeCode('tiktok', flow, mock);
  assert.equal(mock.calls[0].options.body.get('client_key'), config.clientId);
  assert.equal(mock.calls[0].options.body.has('client_id'), false);
  assert.equal(result.accountId, 'tiktok-user');
  const updated = await refreshCredentials('tiktok', { ...result, expiresAt: date(-1000) }, config, mock);
  assert.equal(mock.calls[1].options.body.get('refresh_token'), 'old-refresh');
  assert.equal(updated.refreshToken, 'rotated-refresh');
  assert(Date.parse(updated.refreshExpiresAt) > Date.now() + 29_999_000_000);
  await assert.rejects(() => refreshCredentials('tiktok', { ...updated, expiresAt: date(-1000), refreshExpiresAt: date(-1000) }, config, { fetchImpl: failNetwork }), { code: 'reconnect_required' });
});

test('provider HTTP errors, invalid JSON and fetch failures never expose secrets or URLs', async () => {
  const secretText = `${config.clientSecret} access_token=fixture-token https://example.invalid/?code=fixture-code`;
  const failures = [
    async () => { throw new Error(secretText); },
    async () => ({ ok: false, json: async () => ({ error: 'invalid_grant', error_description: secretText }) }),
    async () => ({ ok: true, json: async () => { throw new Error(secretText); } }),
    async () => ({ ok: true, json: async () => ({ message: secretText }) }),
  ];
  for (const fetchImpl of failures) {
    await assert.rejects(() => exchangeCode('youtube', flow, { fetchImpl }), error => {
      assert(error instanceof OAuthError);
      assert.equal(error.cause, undefined);
      assert(!error.stack.includes(config.clientSecret));
      assert(!error.message.includes('fixture-token'));
      assert(!error.message.includes('example.invalid'));
      return true;
    });
  }
});

test('HTTP 429 is retryable rate limiting before any provider response body is read', async () => {
  let jsonCalls = 0;
  await assert.rejects(() => exchangeCode('youtube', flow, { fetchImpl: async () => ({
    ok: false, status: 429,
    json: async () => { jsonCalls++; throw new Error('HTML fixture-secret'); },
  }) }), error => {
    assert.equal(error.code, 'rate_limited');
    assert.equal(error.retryable, true);
    assert.equal(error.status, 429);
    assert(!error.message.includes('fixture-secret'));
    return true;
  });
  assert.equal(jsonCalls, 0);
});

test('HTTP 5xx token refresh outages remain retryable even when the response would be HTML', async () => {
  for (const status of [500, 502, 503, 504, 599]) {
    let jsonCalls = 0;
    await assert.rejects(() => refreshCredentials('youtube', { accessToken: 'old-fixture', refreshToken: 'refresh-fixture', expiresAt: date(-1000) }, config, { fetchImpl: async () => ({
      ok: false, status,
      json: async () => { jsonCalls++; throw new Error('<html>fixture-secret</html>'); },
    }) }), error => {
      assert.equal(error.code, 'oauth_unavailable');
      assert.equal(error.retryable, true);
      assert.equal(error.status, status);
      assert.equal(error.cause, undefined);
      assert(!error.stack.includes('fixture-secret'));
      return true;
    });
    assert.equal(jsonCalls, 0);
  }
});

test('explicit temporary provider payload errors do not incorrectly require account reconnection', async () => {
  for (const status of [200, 400]) {
    for (const errorPayload of ['temporarily_unavailable', 'server_error', { code: 'temporarily_unavailable', message: 'fixture-secret' }]) {
      await assert.rejects(() => exchangeCode('youtube', flow, { fetchImpl: async () => ({ ok: status === 200, status, json: async () => ({ error: errorPayload, error_description: 'fixture-secret' }) }) }), error => {
        assert.equal(error.code, 'oauth_unavailable');
        assert.equal(error.retryable, true);
        assert(!error.message.includes('fixture-secret'));
        return true;
      });
    }
  }
});

test('explicit provider rate-limit payloads use the same cooldown code as HTTP 429', async () => {
  for (const errorPayload of ['rate_limit_exceeded', 'too_many_requests', { code: 'rate_limited' }]) {
    await assert.rejects(() => exchangeCode('tiktok', flow, { fetchImpl: async () => ({ ok: false, status: 400, json: async () => ({ error: errorPayload }) }) }), error => {
      assert.equal(error.code, 'rate_limited');
      assert.equal(error.retryable, true);
      return true;
    });
  }
});

test('invalid grant, invalid client and permission failures keep the nonretrying auth result', async () => {
  for (const [status, providerError] of [[400, 'invalid_grant'], [401, 'invalid_client'], [403, 'access_denied'], [400, { code: 190, message: 'fixture-secret' }]]) {
    await assert.rejects(() => refreshCredentials('youtube', { accessToken: 'old-fixture', refreshToken: 'revoked-fixture', expiresAt: date(-1000) }, config, { fetchImpl: async () => ({ ok: false, status, json: async () => ({ error: providerError, error_description: 'fixture-secret' }) }) }), error => {
      assert.equal(error.code, 'token_exchange_failed');
      assert.notEqual(error.retryable, true);
      assert(!error.message.includes('fixture-secret'));
      return true;
    });
  }
});

// ───────── 2026-12-07: YouTube comment scope (force-ssl) is an explicit addition ─────────
const YT_FORCE='https://www.googleapis.com/auth/youtube.force-ssl',YT_READ='https://www.googleapis.com/auth/youtube.readonly',YT_UPLOAD='https://www.googleapis.com/auth/youtube.upload',YT_ANALYTICS='https://www.googleapis.com/auth/yt-analytics.readonly';
const ytScopes=options=>new URL(createAuthorization('youtube',{...flow,...options})).searchParams.get('scope').split(' ');
test('YouTube upload consent is unchanged; force-ssl is asked only for comments and kept once granted',()=>{
  assert.deepEqual(ytScopes({publishing:true}),[YT_READ,YT_UPLOAD],'the default upload scopes of the nine connected channels stay exactly the same');
  assert.deepEqual(ytScopes({}),[YT_READ,YT_ANALYTICS]);
  const comments=ytScopes({comments:true});assert.ok(comments.includes(YT_FORCE));assert.ok(comments.includes(YT_READ),'a comment reconnect keeps statistics reads');assert.ok(!comments.includes(YT_UPLOAD));
  const both=ytScopes({comments:true,publishing:true,existingGrantedScopes:[YT_READ,YT_UPLOAD,'https://www.googleapis.com/auth/drive.file']});
  assert.deepEqual([...both].sort(),[YT_FORCE,YT_READ,YT_UPLOAD].sort());
  assert.ok(ytScopes({publishing:true,existingGrantedScopes:[YT_FORCE]}).includes(YT_FORCE),'an upload reconnect keeps an already granted reply scope');
  assert.ok(ytScopes({comments:true,existingGrantedScopes:[YT_UPLOAD]}).includes(YT_UPLOAD),'a comment reconnect keeps an already granted upload scope');
  assert.ok(!ytScopes({comments:true}).some(scope=>scope.includes('drive')));
});

test('YouTube comment proof requires force-ssl and channel ownership; publishing proof alone never needs it',async()=>{
  const fetchImpl=async()=>({ok:true,json:async()=>({items:[{id:ytId}]})});
  await assert.rejects(verifyYouTubePublishingConnection({channel:{externalId:ytId},credentials:ytCredentials,clock:ytClock,fetchImpl:failNetwork,requireComments:true}),{code:'YOUTUBE_SCOPES_REQUIRED'});
  const commentsOnly={...ytCredentials,scope:YT_READ+' '+YT_FORCE};
  const verified=await verifyYouTubePublishingConnection({channel:{externalId:ytId},credentials:commentsOnly,clock:ytClock,fetchImpl,requireComments:true,requirePublishing:false});assert.equal(verified.identity.id,ytId);
  await assert.rejects(verifyYouTubePublishingConnection({channel:{externalId:ytId},credentials:commentsOnly,clock:ytClock,fetchImpl:failNetwork,requireComments:true}),{code:'YOUTUBE_SCOPES_REQUIRED'},'publishing is still required by default');
  assert.equal((await verifyYouTubePublishingConnection({channel:{externalId:ytId},credentials:ytCredentials,clock:ytClock,fetchImpl})).identity.id,ytId);
  const other=async raw=>({ok:true,json:async()=>({items:[{id:new URL(raw).searchParams.get('mine')?ytOther:ytId}]})});
  await assert.rejects(verifyYouTubePublishingConnection({channel:{externalId:ytId},credentials:commentsOnly,clock:ytClock,fetchImpl:other,requireComments:true,requirePublishing:false}),{code:'YOUTUBE_ACCOUNT_MISMATCH'});
});

test('a YouTube reconnect that already had Analytics keeps it: a partial consent without yt-analytics is refused',async()=>{
  const fetchImpl=async()=>({ok:true,json:async()=>({items:[{id:ytId}]})});
  assert.ok(ytScopes({comments:true,existingGrantedScopes:[YT_READ,YT_ANALYTICS]}).includes(YT_ANALYTICS),'the existing statistics grant is asked again');
  assert.ok(ytScopes({publishing:true,existingGrantedScopes:[YT_ANALYTICS]}).includes(YT_ANALYTICS));
  const partial={...ytCredentials,scope:YT_READ+' '+YT_FORCE};
  await assert.rejects(verifyYouTubePublishingConnection({channel:{externalId:ytId},credentials:partial,clock:ytClock,fetchImpl:failNetwork,requireComments:true,requirePublishing:false,requireAnalytics:true}),{code:'YOUTUBE_SCOPES_REQUIRED'});
  await assert.rejects(verifyYouTubePublishingConnection({channel:{externalId:ytId},credentials:ytCredentials,clock:ytClock,fetchImpl:failNetwork,requireAnalytics:true}),{code:'YOUTUBE_SCOPES_REQUIRED'},'an upload reconnect cannot drop statistics either');
  const full={...partial,scope:partial.scope+' '+YT_ANALYTICS};
  assert.equal((await verifyYouTubePublishingConnection({channel:{externalId:ytId},credentials:full,clock:ytClock,fetchImpl,requireComments:true,requirePublishing:false,requireAnalytics:true})).identity.id,ytId);
  assert.equal((await verifyYouTubePublishingConnection({channel:{externalId:ytId},credentials:partial,clock:ytClock,fetchImpl,requireComments:true,requirePublishing:false})).identity.id,ytId,'without a prior Analytics grant nothing extra is required');
});

test('a YouTube reconnect that keeps Analytics also needs youtube.readonly, which reports.query reads with it',async()=>{
  const fetchImpl=async()=>({ok:true,json:async()=>({items:[{id:ytId}]})});
  const noReadonly={...ytCredentials,scope:YT_ANALYTICS+' '+YT_FORCE};
  await assert.rejects(verifyYouTubePublishingConnection({channel:{externalId:ytId},credentials:noReadonly,clock:ytClock,fetchImpl:failNetwork,requireComments:true,requirePublishing:false,requireAnalytics:true}),{code:'YOUTUBE_SCOPES_REQUIRED'},'a consent that drops youtube.readonly never replaces the token');
  assert.equal((await verifyYouTubePublishingConnection({channel:{externalId:ytId},credentials:noReadonly,clock:ytClock,fetchImpl,requireComments:true,requirePublishing:false})).identity.id,ytId,'comments alone still only need force-ssl');
  const full={...noReadonly,scope:noReadonly.scope+' '+YT_READ};
  assert.equal((await verifyYouTubePublishingConnection({channel:{externalId:ytId},credentials:full,clock:ytClock,fetchImpl,requireComments:true,requirePublishing:false,requireAnalytics:true})).identity.id,ytId);
});

test('GA1: a YouTube statistics reconnect can prove only the kept Analytics grant and refuses a consent without it',async()=>{
  const fetchImpl=async()=>({ok:true,json:async()=>({items:[{id:ytId}]})}),analytics='https://www.googleapis.com/auth/yt-analytics.readonly';
  const stats={...ytCredentials,scope:'https://www.googleapis.com/auth/youtube.readonly '+analytics};
  const verified=await verifyYouTubePublishingConnection({channel:{externalId:ytId},credentials:stats,clock:ytClock,fetchImpl,requirePublishing:false,requireAnalytics:true});assert.equal(verified.identity.id,ytId);
  await assert.rejects(verifyYouTubePublishingConnection({channel:{externalId:ytId},credentials:{...stats,scope:'https://www.googleapis.com/auth/youtube.readonly'},clock:ytClock,fetchImpl:failNetwork,requirePublishing:false,requireAnalytics:true}),{code:'YOUTUBE_SCOPES_REQUIRED'});
  await assert.rejects(verifyYouTubePublishingConnection({channel:{externalId:ytId},credentials:stats,clock:ytClock,fetchImpl:failNetwork,requirePublishing:false}),{code:'YOUTUBE_SCOPES_REQUIRED'},'nothing to prove is still refused');
});

test('GPT-GA1: a comment reconnect that must keep youtube.readonly refuses a consent that returns only force-ssl',async()=>{
  const fetchImpl=async()=>({ok:true,json:async()=>({items:[{id:ytId}]})});
  const forceOnly={...ytCredentials,scope:YT_FORCE};
  await assert.rejects(verifyYouTubePublishingConnection({channel:{externalId:ytId},credentials:forceOnly,clock:ytClock,fetchImpl:failNetwork,requireComments:true,requirePublishing:false,requireReadonly:true}),{code:'YOUTUBE_SCOPES_REQUIRED',status:409},'a consent that drops youtube.readonly never replaces the token');
  assert.equal((await verifyYouTubePublishingConnection({channel:{externalId:ytId},credentials:forceOnly,clock:ytClock,fetchImpl,requireComments:true,requirePublishing:false})).identity.id,ytId,'without a kept readonly grant force-ssl alone is enough');
  const kept={...forceOnly,scope:YT_READ+' '+YT_FORCE};
  assert.equal((await verifyYouTubePublishingConnection({channel:{externalId:ytId},credentials:kept,clock:ytClock,fetchImpl,requireComments:true,requirePublishing:false,requireReadonly:true})).identity.id,ytId);
  assert.equal((await verifyYouTubePublishingConnection({channel:{externalId:ytId},credentials:{...ytCredentials,scope:YT_READ},clock:ytClock,fetchImpl,requirePublishing:false,requireReadonly:true})).identity.id,ytId,'readonly alone is a provable grant');
});

test('GA5 (r2): a statistics reconnect that loses only youtube.readonly asks for the read grant, never for upload',async()=>{
  const analytics='https://www.googleapis.com/auth/yt-analytics.readonly';
  await assert.rejects(verifyYouTubePublishingConnection({channel:{externalId:ytId},credentials:{...ytCredentials,scope:analytics},clock:ytClock,fetchImpl:failNetwork,requireReadonly:true,requirePublishing:false,requireComments:false}),
    error=>error.code==='YOUTUBE_SCOPES_REQUIRED'&&error.message.includes('조회')&&!error.message.includes('업로드'));
});

// ───────── Threads (graph.threads.net v1.0) ─────────
const threadsFlow = { ...flow, redirectUri: 'https://workspace.example.test/api/oauth/threads/callback' };
const threadsJson = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const threadsScopes = options => new URL(createAuthorization('threads', { ...threadsFlow, ...options })).searchParams.get('scope').split(',');

test('Threads provider and authorization: exact scope sets, threads.net endpoint, comments always include threads_content_publish', () => {
  assert.equal(THREADS_BASIC_SCOPE, 'threads_basic'); assert.equal(THREADS_READ_REPLIES_SCOPE, 'threads_read_replies'); assert.equal(THREADS_MANAGE_REPLIES_SCOPE, 'threads_manage_replies'); assert.equal(THREADS_PUBLISH_SCOPE, 'threads_content_publish'); assert.equal(THREADS_INSIGHTS_SCOPE, 'threads_manage_insights');
  const provider = providers({}).find(item => item.id === 'threads');
  assert.deepEqual({ name: provider.name, requiresHttps: provider.requiresHttps, refreshMode: provider.refreshMode, scopes: provider.scopes }, { name: 'Threads', requiresHttps: true, refreshMode: 'long-lived-token', scopes: ['threads_basic', 'threads_read_replies', 'threads_manage_replies', 'threads_content_publish'] });
  const url = new URL(createAuthorization('threads', { ...threadsFlow, comments: true }));
  assert.equal(url.origin + url.pathname, 'https://threads.net/oauth/authorize'); assert.equal(url.searchParams.get('response_type'), 'code'); assert.equal(url.searchParams.get('client_id'), 'fixture-client');
  // P0-1: answering a comment publishes a reply container, so threads_content_publish is part of every comment request.
  assert.deepEqual(threadsScopes({ comments: true }), ['threads_basic', 'threads_read_replies', 'threads_manage_replies', 'threads_content_publish']);
  // GA4: only comment connections are supported; statistics (threads_manage_insights) or publishing alone is refused.
  for (const options of [{}, { publishing: true }]) {
    assert.throws(() => threadsScopes(options), { code: 'THREADS_COMMENTS_REQUIRED', status: 400, message: 'Threads는 현재 댓글 수집(comments=1) 연결만 지원해요.' });
    assert.throws(() => threadsAuthorizationScopes(options), { code: 'THREADS_COMMENTS_REQUIRED' });
  }
  assert.deepEqual(threadsScopes({ comments: true, publishing: true }), threadsAuthorizationScopes({ comments: true, publishing: true }));
  // P0-2: earlier unverified grants are never inherited, even allowlisted ones.
  assert.deepEqual(threadsScopes({ comments: true, existingGrantedScopes: ['threads_manage_insights', 'forged', 'threads_delete'] }), ['threads_basic', 'threads_read_replies', 'threads_manage_replies', 'threads_content_publish']);
  assert.throws(() => createAuthorization('threads', { ...threadsFlow, comments: true, redirectUri: 'http://localhost/api/oauth/threads/callback' }), { code: 'https_required' });
  assert.equal(url.searchParams.get('code_challenge'), null);
});

test('Threads code exchange strips only a trailing #_, swaps for a 60-day token and never trusts a numeric user_id', async () => {
  for (const [code, sent] of [['abc#_', 'abc'], ['a#_b', 'a#_b'], ['abc#', 'abc#']]) {
    const calls = [];
    const fetchImpl = async (raw, init) => { calls.push({ url: new URL(raw), init }); return calls.length === 1 ? threadsJson({ access_token: 'short-synthetic', user_id: 17841400000000001 }) : threadsJson({ access_token: 'long-synthetic', token_type: 'bearer', expires_in: 5184000 }); };
    const value = await exchangeCode('threads', { ...threadsFlow, code }, { fetchImpl });
    const [short, long] = calls;
    assert.equal(short.url.href, 'https://graph.threads.net/oauth/access_token'); assert.equal(short.init.method, 'POST'); assert.equal(short.init.redirect, 'error');
    assert.equal(short.init.headers['Content-Type'], 'application/x-www-form-urlencoded');
    const body = new URLSearchParams(short.init.body); assert.equal(body.get('code'), sent); assert.equal(body.get('grant_type'), 'authorization_code'); assert.equal(body.get('client_id'), 'fixture-client'); assert.equal(body.get('client_secret'), 'fixture-secret'); assert.equal(body.get('redirect_uri'), threadsFlow.redirectUri);
    assert.equal(long.url.origin + long.url.pathname, 'https://graph.threads.net/access_token'); assert.equal(long.init.method, 'GET'); assert.equal(long.init.redirect, 'error');
    assert.equal(long.url.searchParams.get('grant_type'), 'th_exchange_token'); assert.equal(long.url.searchParams.get('access_token'), 'short-synthetic');
    assert.equal(value.accessToken, 'long-synthetic'); assert.equal(value.authType, 'threads-login'); assert.equal(value.graphHost, 'graph.threads.net'); assert.equal(value.apiVersion, 'v1.0'); assert.equal(value.longLived, true); assert.equal(value.authorized, true);
    assert.equal(value.scope, ''); assert.ok(Date.parse(value.expiresAt) > Date.now() + 59 * DAY);
    // P1 (64-bit precision): a number user_id is dropped entirely, never turned into accountId.
    assert.equal(value.accountId, undefined); assert.equal(value.unverifiedUserId, undefined);
  }
  let step = 0;
  const kept = await exchangeCode('threads', { ...threadsFlow, code: 'c' }, { fetchImpl: async () => ++step === 1 ? threadsJson({ access_token: 's', user_id: '17841400000000001' }) : threadsJson({ access_token: 'l', expires_in: 5184000 }) });
  assert.equal(kept.unverifiedUserId, '17841400000000001'); assert.equal(kept.accountId, undefined);
});

test('Threads exchange errors never expose the URL, code, secret or token', async () => {
  for (const respond of [() => threadsJson({ error: { message: 'bad code fixture-secret' } }, 400), () => { throw new TypeError('fetch failed https://graph.threads.net/access_token?access_token=short-synthetic'); }, () => new Response('<html>', { status: 503 })]) {
    let step = 0;
    const error = await exchangeCode('threads', { ...threadsFlow, code: 'secret-code#_' }, { fetchImpl: async () => { step++; if (step === 1) return threadsJson({ access_token: 'short-synthetic' }); return respond(); } }).catch(e => e);
    assert.ok(error instanceof OAuthError); for (const secret of ['short-synthetic', 'fixture-secret', 'secret-code', 'graph.threads.net', 'access_token=']) assert.ok(!error.message.includes(secret), secret);
  }
});

test('Threads refresh: 30-day window, 24-hour cool-down, th_refresh_token only for long-lived threads-login, expired asks to reconnect', async () => {
  const base = { accessToken: 'long-synthetic', authType: 'threads-login', longLived: true, accountId: '17841400000000001', scope: 'threads_basic,threads_read_replies', capabilityVerification: { comments: { verifiedRead: true, writeStatus: 'verified' } } };
  // GA8: the same fixed instants feed the input and the expectation (no millisecond drift between two date() calls).
  const expiresAt = date(31 * DAY), issuedAt = date(-29 * DAY);
  assert.deepEqual(await refreshCredentials('threads', { ...base, expiresAt, issuedAt }, {}, { fetchImpl: failNetwork }), { ...base, expiresAt, issuedAt });
  const young = { ...base, expiresAt: date(29 * DAY), issuedAt: date(-12 * 3_600_000) };
  assert.deepEqual(await refreshCredentials('threads', young, {}, { fetchImpl: failNetwork }), young);
  for (const other of [{ authType: 'manual' }, { longLived: false }]) { const value = { ...base, ...other, expiresAt: date(DAY), issuedAt: date(-40 * DAY) }; assert.deepEqual(await refreshCredentials('threads', value, {}, { fetchImpl: failNetwork }), value); }
  await assert.rejects(refreshCredentials('threads', { ...base, expiresAt: date(-1000), issuedAt: date(-61 * DAY) }, {}, { fetchImpl: failNetwork }), error => error.code === 'reconnect_required' && error.status === 401);
  const calls = [];
  const renewed = await refreshCredentials('threads', { ...base, expiresAt: date(29 * DAY), issuedAt: date(-31 * DAY) }, {}, { fetchImpl: async (raw, init) => { calls.push({ url: new URL(raw), init }); return threadsJson({ access_token: 'renewed-synthetic', token_type: 'bearer', expires_in: 5184000, user_id: 1 }); } });
  assert.equal(calls.length, 1); assert.equal(calls[0].url.origin + calls[0].url.pathname, 'https://graph.threads.net/refresh_access_token'); assert.equal(calls[0].url.searchParams.get('grant_type'), 'th_refresh_token'); assert.equal(calls[0].init.redirect, 'error');
  assert.equal(renewed.accessToken, 'renewed-synthetic'); assert.equal(renewed.accountId, '17841400000000001'); assert.equal(renewed.scope, base.scope); assert.deepEqual(renewed.capabilityVerification, base.capabilityVerification); assert.ok(Date.parse(renewed.expiresAt) > Date.now() + 59 * DAY);
});

const publishingLimit = { data: [{ quota_usage: 0, config: { quota_total: 250, quota_duration: 86400 }, reply_quota_usage: 0, reply_config: { quota_total: 1000, quota_duration: 86400 } }] };
function threadsVerifyFetch({ me = { id: '17841400000000001', username: 'Synk', name: 'SYNK' }, threads = { data: [] }, replies = { data: [] }, limits = publishingLimit, status = {} } = {}) {
  const calls = [];
  const fetchImpl = async (raw, init) => {
    const url = new URL(raw); calls.push({ url, init }); const path = url.pathname.replace(/^\/v1\.0\//, '');
    if (path === 'me') return threadsJson(me, status.me || 200);
    if (path.endsWith('/threads')) return threadsJson(threads, status.threads || 200);
    if (path.endsWith('/threads_publishing_limit')) return threadsJson(limits, status.limits || 200);
    if (path.endsWith('/replies')) return threadsJson(replies, status.replies || 200);
    throw Error('unexpected ' + path);
  };
  return { calls, fetchImpl };
}
const threadsCredentials = { accessToken: 'long-synthetic', authType: 'threads-login', expiresAt: date(60 * DAY), scope: '', longLived: true };
const allThreadsScopes = threadsAuthorizationScopes({ comments: true });

test('verifyThreadsConnection proves the /me string id, the read probes and the write grants through threads_publishing_limit', async () => {
  const { calls, fetchImpl } = threadsVerifyFetch();
  const result = await verifyThreadsConnection({ channel: { handle: '@synk' }, credentials: { ...threadsCredentials, unverifiedUserId: '17841400000000001' }, fetchImpl, requireComments: true, requestedScopes: allThreadsScopes });
  assert.deepEqual(calls.map(call => call.url.pathname), ['/v1.0/me', '/v1.0/17841400000000001/threads', '/v1.0/17841400000000001/replies', '/v1.0/17841400000000001/threads_publishing_limit']);
  assert.equal(calls[3].url.searchParams.get('fields'), 'quota_usage,config,reply_quota_usage,reply_config'); assert.equal(calls[3].init.method, 'GET');
  for (const call of calls) { assert.equal(call.url.origin, 'https://graph.threads.net'); assert.equal(call.init.headers.Authorization, 'Bearer long-synthetic'); assert.equal(call.init.redirect, 'error'); assert.equal(call.url.searchParams.get('access_token'), null); }
  assert.equal(calls[0].url.searchParams.get('fields'), 'id,username,name'); assert.equal(calls[1].url.searchParams.get('limit'), '1');
  assert.deepEqual(result.identity, { id: '17841400000000001', username: 'Synk' }); assert.equal(result.credentials.accountId, '17841400000000001'); assert.equal(result.credentials.unverifiedUserId, undefined);
  assert.deepEqual(result.credentials.verifiedScopes, ['threads_basic', 'threads_read_replies', 'threads_content_publish', 'threads_manage_replies']); assert.deepEqual(result.credentials.requestedWriteScopes, ['threads_manage_replies', 'threads_content_publish']);
  assert.equal(result.credentials.scope, result.credentials.verifiedScopes.join(','));
  assert.equal(result.credentials.capabilityVerification.comments.method, 'threads-replies-probe'); assert.equal(result.credentials.capabilityVerification.comments.verifiedRead, true); assert.equal(result.credentials.capabilityVerification.comments.writeStatus, 'verified'); assert.equal(result.credentials.capabilityVerification.comments.writeMethod, 'threads-publishing-limit');
  // Usage numbers alone (no config objects) prove the grants as well.
  const numbers = threadsVerifyFetch({ limits: { data: [{ quota_usage: 3, reply_quota_usage: 7 }] } });
  assert.equal((await verifyThreadsConnection({ channel: { handle: 'synk' }, credentials: threadsCredentials, fetchImpl: numbers.fetchImpl, requestedScopes: allThreadsScopes })).credentials.capabilityVerification.comments.writeStatus, 'verified');
  // GA4: statistics only is refused before any request.
  const plain = threadsVerifyFetch();
  await assert.rejects(verifyThreadsConnection({ channel: { externalId: '17841400000000001' }, credentials: threadsCredentials, fetchImpl: plain.fetchImpl, requireComments: false, requestedScopes: ['threads_basic', 'threads_manage_insights'] }), { code: 'THREADS_COMMENTS_REQUIRED', status: 400 });
  assert.equal(plain.calls.length, 0);
});

test('GA1: verifyThreadsConnection refuses a read-only token whose publishing limit is refused or lacks the write fields', async () => {
  const refused = [[403, { error: { code: 10 } }], [401, { error: { code: 190 } }], [400, { error: { code: 200 } }], [400, { error: { code: 10 } }]];
  for (const [status, body] of refused) {
    const { fetchImpl } = threadsVerifyFetch({ limits: body, status: { limits: status } });
    const error = await verifyThreadsConnection({ channel: { handle: 'synk' }, credentials: threadsCredentials, fetchImpl, requestedScopes: allThreadsScopes }).catch(e => e);
    assert.equal(error.code, 'THREADS_SCOPES_REQUIRED', String(status)); assert.equal(error.status, 409);
    assert.equal(error.message, 'Threads 로그인에서 답글 게시·관리(threads_content_publish, threads_manage_replies) 권한을 모두 허용해 주세요. 권한이 빠진 연결로는 바꾸지 않았어요.');
  }
  // Publishing proven but the reply fields missing (no threads_manage_replies), the reverse, or an empty answer.
  for (const limits of [{ data: [{ quota_usage: 0, config: { quota_total: 250 } }] }, { data: [{ reply_quota_usage: 0, reply_config: { quota_total: 1000 } }] }, { data: [] }, { data: [{}] }, {}]) {
    const { fetchImpl } = threadsVerifyFetch({ limits });
    await assert.rejects(verifyThreadsConnection({ channel: { handle: 'synk' }, credentials: threadsCredentials, fetchImpl, requestedScopes: allThreadsScopes }), { code: 'THREADS_SCOPES_REQUIRED' }, JSON.stringify(limits));
  }
});

test('GA5: a registered handle (channel.handle or the profile URL) must match /me.username even when the numeric id matches', async () => {
  assert.equal(threadsRegisteredHandle({ handle: '@SYNK' }), 'synk'); assert.equal(threadsRegisteredHandle({ url: 'https://www.threads.com/@Synk/post/ABC' }), 'synk'); assert.equal(threadsRegisteredHandle({ url: 'https://threads.net/@synk?x=1' }), 'synk'); assert.equal(threadsRegisteredHandle({}), '');
  const renamed = threadsVerifyFetch({ me: { id: '17841400000000001', username: 'synk_new' } });
  for (const channel of [{ externalId: '17841400000000001', handle: '@synk' }, { externalId: '17841400000000001', url: 'https://www.threads.com/@synk' }, { handle: 'synk' }]) {
    await assert.rejects(verifyThreadsConnection({ channel, credentials: threadsCredentials, fetchImpl: renamed.fetchImpl, requestedScopes: allThreadsScopes }), { code: 'THREADS_ACCOUNT_MISMATCH' }, JSON.stringify(channel));
  }
  // The id alone (no registered handle) still connects, and a matching handle passes with any letter case.
  const same = threadsVerifyFetch();
  assert.equal((await verifyThreadsConnection({ channel: { externalId: '17841400000000001' }, credentials: threadsCredentials, fetchImpl: same.fetchImpl, requestedScopes: allThreadsScopes })).identity.id, '17841400000000001');
  assert.equal((await verifyThreadsConnection({ channel: { externalId: '17841400000000001', url: 'https://www.threads.net/@SYNK' }, credentials: threadsCredentials, fetchImpl: same.fetchImpl, requestedScopes: allThreadsScopes })).identity.username, 'Synk');
});

test('GA6: readLimitedText cancels a stream without Content-Length as soon as it passes 2 MiB', async () => {
  let pulled = 0, cancelled = false;
  const chunk = new Uint8Array(512 * 1024).fill(97);
  const body = new ReadableStream({ pull(controller) { pulled++; if (pulled > 64) { controller.close(); return; } controller.enqueue(chunk); }, cancel() { cancelled = true; } });
  const response = new Response(body, { status: 200 });
  assert.equal(response.headers.get('content-length'), null);
  await assert.rejects(readLimitedText(response), { code: 'RESPONSE_TOO_LARGE' });
  assert.equal(cancelled, true); assert.ok(pulled <= 7, `read ${pulled} chunks`);
  // A declared Content-Length over the limit is refused before reading; a small stream and a body-less mock are read.
  await assert.rejects(readLimitedText({ headers: new Headers({ 'content-length': String(3 * 1024 * 1024) }), text: async () => { throw Error('must not read'); } }), { code: 'RESPONSE_TOO_LARGE' });
  assert.equal(await readLimitedText(new Response('{"한":1}')), '{"한":1}');
  assert.equal(await readLimitedText({ headers: new Headers(), text: async () => '{}' }), '{}');
  await assert.rejects(readLimitedText({ headers: new Headers(), text: async () => 'x'.repeat(2 * 1024 * 1024 + 1) }), { code: 'RESPONSE_TOO_LARGE' });
  // verifyThreadsConnection uses it: an oversized streamed /me answer is a connection failure, never parsed.
  let streamCancelled = false;
  const big = () => new Response(new ReadableStream({ pull(controller) { controller.enqueue(chunk); }, cancel() { streamCancelled = true; } }), { status: 200 });
  await assert.rejects(verifyThreadsConnection({ channel: { handle: 'synk' }, credentials: threadsCredentials, fetchImpl: async () => big(), requestedScopes: allThreadsScopes }), { code: 'THREADS_CONNECTION_FAILED' });
  assert.equal(streamCancelled, true);
});

test('verifyThreadsConnection pins a known externalId (a matching handle never overrides it) and needs an account to compare', async () => {
  const { fetchImpl } = threadsVerifyFetch({ me: { id: '17841400000000002', username: 'synk' } });
  await assert.rejects(verifyThreadsConnection({ channel: { externalId: '17841400000000001', handle: 'synk' }, credentials: threadsCredentials, fetchImpl, requestedScopes: allThreadsScopes }), { code: 'THREADS_ACCOUNT_MISMATCH' });
  await assert.rejects(verifyThreadsConnection({ channel: { handle: 'other' }, credentials: threadsCredentials, fetchImpl, requestedScopes: allThreadsScopes }), { code: 'THREADS_ACCOUNT_MISMATCH' });
  await assert.rejects(verifyThreadsConnection({ channel: {}, credentials: threadsCredentials, fetchImpl, requestedScopes: allThreadsScopes }), { code: 'THREADS_ACCOUNT_REQUIRED' });
  await assert.rejects(verifyThreadsConnection({ channel: { handle: 'synk' }, credentials: { ...threadsCredentials, unverifiedUserId: '17841400000000009' }, fetchImpl, requestedScopes: allThreadsScopes }), { code: 'THREADS_ACCOUNT_MISMATCH' });
  // A numeric /me id (precision already lost) is never accepted.
  const numeric = threadsVerifyFetch({ me: { id: 17841400000000001, username: 'synk' } });
  await assert.rejects(verifyThreadsConnection({ channel: { handle: 'synk' }, credentials: threadsCredentials, fetchImpl: numeric.fetchImpl, requestedScopes: allThreadsScopes }), { code: 'THREADS_CONNECTION_FAILED' });
  await assert.rejects(verifyThreadsConnection({ channel: { handle: 'synk' }, credentials: { ...threadsCredentials, expiresAt: date(-1) }, fetchImpl: failNetwork }), { code: 'THREADS_TOKEN_EXPIRED' });
});

test('verifyThreadsConnection refuses a token without threads_read_replies (401/403 or Meta code 10/190/200) and a publish request without its scope', async () => {
  for (const [status, body] of [[403, { error: { code: 10 } }], [401, { error: { code: 190 } }], [400, { error: { code: 200 } }], [400, { error: { code: 10, message: 'Application does not have permission' } }]]) {
    const { fetchImpl } = threadsVerifyFetch({ replies: body, status: { replies: status } });
    const error = await verifyThreadsConnection({ channel: { handle: 'synk' }, credentials: threadsCredentials, fetchImpl, requestedScopes: allThreadsScopes }).catch(e => e);
    assert.equal(error.code, 'THREADS_SCOPES_REQUIRED'); assert.equal(error.status, 409); assert.ok(!error.message.includes('long-synthetic'));
  }
  const { fetchImpl } = threadsVerifyFetch({ replies: { error: { code: 1 } }, status: { replies: 500 } });
  await assert.rejects(verifyThreadsConnection({ channel: { handle: 'synk' }, credentials: threadsCredentials, fetchImpl, requestedScopes: allThreadsScopes }), { code: 'THREADS_CONNECTION_FAILED' });
  await assert.rejects(verifyThreadsConnection({ channel: { handle: 'synk' }, credentials: threadsCredentials, fetchImpl: failNetwork, requireComments: true, requirePublishing: true, requestedScopes: ['threads_basic'] }), { code: 'THREADS_SCOPES_REQUIRED' });
  const ok = threadsVerifyFetch(), published = await verifyThreadsConnection({ channel: { handle: 'synk' }, credentials: threadsCredentials, fetchImpl: ok.fetchImpl, requireComments: true, requirePublishing: true, requestedScopes: threadsAuthorizationScopes({ comments: true, publishing: true }) });
  assert.equal(published.credentials.scope, 'threads_basic,threads_read_replies,threads_content_publish,threads_manage_replies');
});
