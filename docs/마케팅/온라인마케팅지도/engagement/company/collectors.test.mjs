import test from 'node:test';
import assert from 'node:assert/strict';
import { PLATFORM_CAPABILITIES, CollectorError, normalizeChannelUrl, collectChannel, collectYoutubeWindows, createYoutubeOwnerCache, YOUTUBE_OWNER_CACHE_MS } from './collectors.mjs';

const CHANNEL_ID = 'UCabcdefghijklmnopqrstuv';
const OTHER_CHANNEL = 'UCzyxwvutsrqponmlkjihgfe';
const VIDEO_A = 'abcdefghijk';
const VIDEO_B = 'lmnopqrstuv';
const ok = value => ({ ok: true, status: 200, json: async () => value });
const fail = (status, value) => ({ ok: false, status, json: async () => value });
const youTubeChannel = (extra = {}) => ({ id: CHANNEL_ID, snippet: { title: 'SYNK 테스트' }, statistics: { subscriberCount: '0', viewCount: '300', videoCount: '2' }, contentDetails: { relatedPlaylists: { uploads: 'UPLOADS' } }, ...extra });
const video = (id, stats = {}) => ({ id, snippet: { channelId: CHANNEL_ID, title: id, publishedAt: '2026-09-01T10:00:00Z', thumbnails: { medium: { url: 'https://i.ytimg.com/test.jpg' } } }, statistics: { viewCount: '100', likeCount: '0', ...stats } });

test('normalizes known channel URLs and strips tracking data', () => {
  assert.deepEqual(normalizeChannelUrl('http://m.youtube.com/@Synk/shorts?feature=shared#x'), { platform: 'youtube', canonicalUrl: 'https://www.youtube.com/@Synk', externalId: null, handle: 'Synk', label: 'Synk' });
  assert.equal(normalizeChannelUrl(`https://www.youtube.com/channel/${CHANNEL_ID}/videos`).externalId, CHANNEL_ID);
  assert.equal(normalizeChannelUrl('instagram.com/Synk.MN/?igsh=abc').canonicalUrl, 'https://www.instagram.com/synk.mn/');
  assert.equal(normalizeChannelUrl('https://m.facebook.com/profile.php?id=12345&x=y').externalId, '12345');
  assert.equal(normalizeChannelUrl('https://www.facebook.com/pages/Example/12345').canonicalUrl, 'https://www.facebook.com/profile.php?id=12345');
  assert.equal(normalizeChannelUrl('https://www.tiktok.com/@Synk.MN').handle, 'synk.mn');
  assert.equal(normalizeChannelUrl('https://www.youtube.com/@싱크').handle, '싱크');
  assert.equal(normalizeChannelUrl('https://twitter.com/SYNK').platform, 'x');
  assert.equal(normalizeChannelUrl('https://vk.ru/synk').canonicalUrl, 'https://vk.com/synk');
});

test('rejects arbitrary hosts, credentials, local hosts, ports, media URLs and unsafe paths', () => {
  for (const value of ['https://127.0.0.1/channel', 'http://localhost:9000', 'https://instagram.com.evil.test/synk', 'https://instagram.com@evil.test/synk', 'https://user:pass@instagram.com/synk', 'file:///etc/passwd', 'https://instagram.com:8443/synk', 'https://www.instagram.com/p/abc', 'https://www.tiktok.com/@synk/video/123', 'https://youtube.com/watch?v=abcdefghijk', 'https://youtube.com/@a%2Fb', 'https://youtu.be/abcdefghijk', 'https://www.instagram.com/accounts', 'https://instagram.com/synk\\foo', 'https://example.org/']) {
    assert.throws(() => normalizeChannelUrl(value), error => error.code === 'INVALID_CHANNEL_URL', value);
  }
});

test('manual-only and missing credentials fail before any network call', async () => {
  let requests = 0;
  const fetchImpl = async () => { requests++; throw new Error('unexpected'); };
  await assert.rejects(collectChannel('https://vk.com/synk', {}, { fetchImpl }), error => error.code === 'MANUAL_ONLY');
  await assert.rejects(collectChannel('https://youtube.com/@synk', {}, { fetchImpl }), error => error.code === 'CONNECTION_REQUIRED');
  await assert.rejects(collectChannel({ platform: 'youtube', url: 'https://www.instagram.com/synk' }, {}, { fetchImpl }), error => error.code === 'ACCOUNT_MISMATCH');
  assert.equal(requests, 0);
  assert.equal(PLATFORM_CAPABILITIES.find(platform => platform.id === 'vk').mode, 'manual');
});

test('YouTube follows upload pagination, resolves handles, and distinguishes zero from unavailable metrics', async () => {
  const calls = [];
  const fetchImpl = async (raw, options) => {
    const url = new URL(raw); calls.push(url);
    assert.equal(url.origin, 'https://www.googleapis.com');
    assert.equal(options.redirect, 'error');
    if (url.pathname.endsWith('/channels')) { assert.equal(url.searchParams.get('forHandle'), 'synk'); return ok({ items: [youTubeChannel()] }); }
    if (url.pathname.endsWith('/playlistItems')) return ok(url.searchParams.has('pageToken') ? { items: [{ contentDetails: { videoId: VIDEO_B } }] } : { items: [{ contentDetails: { videoId: VIDEO_A } }], nextPageToken: 'next-page' });
    if (url.pathname.endsWith('/videos')) return ok({ items: [video(VIDEO_A), video(VIDEO_B, { commentCount: '0' })] });
    throw new Error('unexpected');
  };
  const result = await collectChannel('https://youtube.com/@synk', { apiKey: 'TEST_ONLY_KEY' }, { fetchImpl });
  assert.equal(result.channel.followers, 0);
  assert.equal(result.channel.views, 300);
  assert.equal(result.posts.length, 2);
  assert.deepEqual(result.posts[0].metrics, { views: 100, likes: 0, comments: null, shares: null, saves: null, reach: null });
  assert.equal(result.posts[1].metrics.comments, 0);
  assert.equal(result.coverage.status, 'complete');
  assert.equal(result.coverage.pagesFetched, 2);
  assert.equal(result.coverage.ownerAuthorized, false);
  assert.equal(result.coverage.period, 'lifetime');
  assert.equal(calls.length, 4);
  assert.ok(!JSON.stringify(result).includes('TEST_ONLY_KEY'));
});

test('YouTube video details are batched at 50 without silently dropping the remainder', async () => {
  const ids = Array.from({ length: 51 }, (_, i) => `v${String(i).padStart(10, '0')}`);
  const detailBatches = [];
  const fetchImpl = async raw => {
    const url = new URL(raw);
    if (url.pathname.endsWith('/channels')) return ok({ items: [youTubeChannel()] });
    if (url.pathname.endsWith('/playlistItems')) return ok(url.searchParams.has('pageToken') ? { items: [{ contentDetails: { videoId: ids[50] } }] } : { items: ids.slice(0, 50).map(videoId => ({ contentDetails: { videoId } })), nextPageToken: '2' });
    const batch = url.searchParams.get('id').split(','); detailBatches.push(batch);
    return ok({ items: batch.map(id => video(id)) });
  };
  const result = await collectChannel(`https://youtube.com/channel/${CHANNEL_ID}`, { apiKey: 'fixture' }, { fetchImpl });
  assert.equal(result.posts.length, 51);
  assert.deepEqual(detailBatches.map(batch => batch.length), [50, 1]);
});

test('YouTube configured cap and inaccessible videos are explicit partial coverage', async () => {
  let playlistCalls = 0;
  const fetchImpl = async raw => {
    const url = new URL(raw);
    if (url.pathname.endsWith('/channels')) return ok({ items: [youTubeChannel({ statistics: { hiddenSubscriberCount: true, subscriberCount: '999', viewCount: '0' } })] });
    if (url.pathname.endsWith('/playlistItems')) { playlistCalls++; return ok({ items: [{ contentDetails: { videoId: VIDEO_A } }, { contentDetails: { videoId: VIDEO_B } }], nextPageToken: 'more' }); }
    return ok({ items: [] });
  };
  const result = await collectChannel('https://youtube.com/@synk', { apiKey: 'fixture', maxPosts: 1 }, { fetchImpl });
  assert.equal(result.coverage.status, 'partial');
  assert.equal(result.coverage.hasMore, true);
  assert.equal(result.coverage.omittedPosts, 1);
  assert.equal(result.channel.followers, null);
  assert.equal(result.channel.views, 0);
  assert.equal(playlistCalls, 1);
  assert.ok(result.warnings.some(warning => warning.includes('한 번에 모으는 한도')));
});

test('YouTube refuses mismatched owner OAuth before collecting any uploads', async () => {
  let calls = 0;
  await assert.rejects(collectChannel('https://youtube.com/@synk', { accessToken: 'FIXTURE_TOKEN' }, { fetchImpl: async raw => {
    calls++;
    const url = new URL(raw);
    return ok({ items: url.searchParams.has('mine') ? [{ id: OTHER_CHANNEL }] : [youTubeChannel()] });
  } }), error => error.code === 'ACCOUNT_MISMATCH');
  assert.equal(calls, 2);
});

test('YouTube owner OAuth adds Analytics shares and marks the delayed report period', async () => {
  const fetchImpl = async (raw, options) => {
    const url = new URL(raw);
    assert.equal(options.headers.Authorization, 'Bearer fixture-token');
    if (url.origin === 'https://youtubeanalytics.googleapis.com') {
      assert.equal(url.searchParams.get('filters'), `video==${VIDEO_A},${VIDEO_B}`);
      return ok({ columnHeaders: [{ name: 'video' }, { name: 'shares' }], rows: [[VIDEO_A, 0], [VIDEO_B, 12]] });
    }
    if (url.pathname.endsWith('/channels')) return ok({ items: url.searchParams.has('mine') ? [{ id: CHANNEL_ID }] : [youTubeChannel()] });
    if (url.pathname.endsWith('/playlistItems')) return ok({ items: [{ contentDetails: { videoId: VIDEO_A } }, { contentDetails: { videoId: VIDEO_B } }] });
    return ok({ items: [video(VIDEO_A), video(VIDEO_B)] });
  };
  const result = await collectChannel('https://youtube.com/@synk', { accessToken: 'fixture-token', accountId: CHANNEL_ID }, { fetchImpl });
  assert.equal(result.coverage.ownerAuthorized, true);
  assert.equal(result.posts[0].metrics.shares, 0);
  assert.equal(result.posts[1].metrics.shares, 12);
  assert.equal(result.coverage.metricPeriods.shares.lagged, true);
  assert.ok(!result.coverage.unavailableMetrics.includes('shares'));
});

test('missing YouTube Analytics scope retains base metrics with visible partial coverage', async () => {
  const fetchImpl = async raw => {
    const url = new URL(raw);
    if (url.origin === 'https://youtubeanalytics.googleapis.com') return fail(403, { error: { code: 403, message: 'SECRET_TOKEN' } });
    if (url.pathname.endsWith('/channels')) return ok({ items: url.searchParams.has('mine') ? [{ id: CHANNEL_ID }] : [youTubeChannel()] });
    if (url.pathname.endsWith('/playlistItems')) return ok({ items: [{ contentDetails: { videoId: VIDEO_A } }] });
    return ok({ items: [video(VIDEO_A)] });
  };
  const result = await collectChannel('https://youtube.com/@synk', { accessToken: 'fixture-token' }, { fetchImpl });
  assert.equal(result.posts[0].metrics.views, 100);
  assert.equal(result.posts[0].metrics.shares, null);
  assert.equal(result.coverage.status, 'partial');
  assert.ok(!JSON.stringify(result).includes('SECRET_TOKEN'));
});

test('YouTube readonly owner scope fetches Analytics shares with the report period', async () => {
  const calls = [];
  const fetchImpl = async (raw, options) => {
    const url = new URL(raw); calls.push(url);
    assert.equal(options.headers.Authorization, 'Bearer fixture-token');
    if (url.origin === 'https://youtubeanalytics.googleapis.com') {
      assert.ok(calls.some(call => call.searchParams.get('mine') === 'true'));
      assert.equal(url.searchParams.get('ids'), `channel==${CHANNEL_ID}`);
      assert.equal(url.searchParams.get('metrics'), 'shares');
      assert.equal(url.searchParams.get('filters'), `video==${VIDEO_A}`);
      return ok({ columnHeaders: [{ name: 'shares' }], rows: [[7]] });
    }
    if (url.pathname.endsWith('/channels')) return ok({ items: url.searchParams.has('mine') ? [{ id: CHANNEL_ID }] : [youTubeChannel()] });
    if (url.pathname.endsWith('/playlistItems')) return ok({ items: [{ contentDetails: { videoId: VIDEO_A } }] });
    return ok({ items: [video(VIDEO_A)] });
  };
  const result = await collectChannel('https://youtube.com/@synk', { accessToken: 'fixture-token', accountId: CHANNEL_ID, scope: 'https://www.googleapis.com/auth/youtube.readonly https://www.googleapis.com/auth/youtube.upload' }, { fetchImpl });
  assert.equal(calls.filter(url => url.origin === 'https://youtubeanalytics.googleapis.com').length, 1);
  assert.equal(result.coverage.ownerAuthorized, true);
  assert.equal(result.posts[0].metrics.shares, 7);
  assert.deepEqual(result.coverage.metricPeriods.shares, { source: 'youtube-analytics-api-v2', startDate: '2005-01-01', requestedEndDate: calls.at(-1).searchParams.get('endDate'), lagged: true });
  assert.ok(!result.coverage.unavailableMetrics.includes('shares'));
});

test('YouTube public readers still skip owner Analytics despite an accepted token scope', async () => {
  const calls = [];
  const fetchImpl = async raw => {
    const url = new URL(raw); calls.push(url);
    assert.equal(url.origin, 'https://www.googleapis.com');
    assert.equal(url.searchParams.has('mine'), false);
    if (url.pathname.endsWith('/channels')) return ok({ items: [youTubeChannel()] });
    if (url.pathname.endsWith('/playlistItems')) return ok({ items: [{ contentDetails: { videoId: VIDEO_A } }] });
    return ok({ items: [{ ...video(VIDEO_A), status: { privacyStatus: 'public' } }] });
  };
  const result = await collectChannel('https://youtube.com/@synk', { accessToken: 'fixture-token', scope: 'https://www.googleapis.com/auth/youtube.readonly', publicOnly: true }, { fetchImpl });
  assert.equal(calls.length, 3);
  assert.equal(result.posts.length, 1);
  assert.equal(result.coverage.ownerAuthorized, false);
  assert.equal(result.posts[0].metrics.shares, null);
  assert.deepEqual(result.coverage.metricPeriods, {});
  assert.ok(result.coverage.unavailableMetrics.includes('shares'));
});

test('YouTube upload-only owner scope does not claim Analytics report access', async () => {
  const calls = [];
  const fetchImpl = async raw => {
    const url = new URL(raw); calls.push(url);
    assert.equal(url.origin, 'https://www.googleapis.com');
    if (url.pathname.endsWith('/channels')) return ok({ items: url.searchParams.has('mine') ? [{ id: CHANNEL_ID }] : [youTubeChannel()] });
    if (url.pathname.endsWith('/playlistItems')) return ok({ items: [{ contentDetails: { videoId: VIDEO_A } }] });
    return ok({ items: [video(VIDEO_A)] });
  };
  const result = await collectChannel('https://youtube.com/@synk', { accessToken: 'fixture-token', scope: 'https://www.googleapis.com/auth/youtube.upload' }, { fetchImpl });
  assert.equal(calls.length, 4);
  assert.equal(result.coverage.ownerAuthorized, true);
  assert.equal(result.posts[0].metrics.shares, null);
  assert.deepEqual(result.coverage.metricPeriods, {});
  assert.ok(result.coverage.unavailableMetrics.includes('shares'));
});

test('a single YouTube video uses the basic filtered Analytics report without top-video dimensions', async () => {
  const result = await collectChannel('https://youtube.com/@synk', { accessToken: 'fixture' }, { fetchImpl: async raw => {
    const url = new URL(raw);
    if (url.origin === 'https://youtubeanalytics.googleapis.com') {
      assert.equal(url.searchParams.has('dimensions'), false);
      assert.equal(url.searchParams.get('filters'), `video==${VIDEO_A}`);
      return ok({ columnHeaders: [{ name: 'shares' }], rows: [[7]] });
    }
    if (url.pathname.endsWith('/channels')) return ok({ items: url.searchParams.has('mine') ? [{ id: CHANNEL_ID }] : [youTubeChannel()] });
    if (url.pathname.endsWith('/playlistItems')) return ok({ items: [{ contentDetails: { videoId: VIDEO_A } }] });
    return ok({ items: [video(VIDEO_A)] });
  } });
  assert.equal(result.posts[0].metrics.shares, 7);
  assert.equal(result.coverage.status, 'complete');
});

test('API and network errors never expose raw tokens or request URLs and do not retry', async () => {
  let count = 0;
  const collect = fetchImpl => collectChannel('https://youtube.com/@synk', { apiKey: 'TOP_SECRET_TOKEN' }, { fetchImpl });
  await assert.rejects(collect(async () => { count++; return fail(403, { error: { errors: [{ reason: 'quotaExceeded' }], message: 'TOP_SECRET_TOKEN' } }); }), error => error instanceof CollectorError && error.code === 'RATE_LIMITED' && !String(error).includes('TOP_SECRET_TOKEN'));
  await assert.rejects(collect(async () => { count++; throw new Error('https://example.test/?key=TOP_SECRET_TOKEN'); }), error => error.code === 'NETWORK_ERROR' && !JSON.stringify(error).includes('TOP_SECRET_TOKEN') && !String(error).includes('example.test'));
  assert.equal(count, 2);
});

test('pre-cancelled collections make no external request', async () => {
  const controller = new AbortController(); controller.abort();
  let calls = 0;
  await assert.rejects(collectChannel('https://youtube.com/@synk', { apiKey: 'fixture' }, { signal: controller.signal, fetchImpl: async () => { calls++; return ok({}); } }), error => error.code === 'CANCELLED');
  assert.equal(calls, 0);
});

test('TikTok validates username and follows numeric cursor pagination', async () => {
  const cursors = [];
  const fetchImpl = async (raw, options) => {
    const url = new URL(raw);
    assert.equal(url.origin, 'https://open.tiktokapis.com');
    assert.equal(options.headers.Authorization, 'Bearer fixture-token');
    if (url.pathname === '/v2/user/info/') return ok({ data: { user: { open_id: 'fixture-openid', username: 'Synk.MN', display_name: 'SYNK', follower_count: 0, likes_count: 5, video_count: 2 } }, error: { code: 'ok' } });
    const body = JSON.parse(options.body); cursors.push(body.cursor);
    return ok({ data: { videos: [{ id: body.cursor ? '2' : '1', create_time: 1750000000, title: 'Test', view_count: 0, like_count: 0, comment_count: 1, share_count: 2 }], has_more: !body.cursor, cursor: 123 }, error: { code: 'ok' } });
  };
  const result = await collectChannel('https://tiktok.com/@synk.mn', { accessToken: 'fixture-token' }, { fetchImpl });
  assert.deepEqual(cursors, [undefined, 123]);
  assert.equal(result.channel.followers, 0);
  assert.equal(result.channel.views, null);
  assert.equal(result.posts.length, 2);
  assert.equal(result.posts[0].metrics.shares, 2);
  assert.equal(result.posts[0].metrics.saves, null);
  assert.equal(result.coverage.status, 'complete');
});

test('TikTok account mismatch and missing profile scope do not collect another account', async () => {
  for (const user of [{ open_id: 'other', username: 'other' }, { open_id: 'same' }]) {
    let calls = 0;
    await assert.rejects(collectChannel('https://tiktok.com/@synk', { accessToken: 'fixture' }, { fetchImpl: async () => { calls++; return ok({ data: { user } }); } }), error => ['ACCOUNT_MISMATCH', 'AUTH_REQUIRED'].includes(error.code));
    assert.equal(calls, 1);
  }
});

test('TikTok cap and repeated cursor mark partial instead of looping', async () => {
  let calls = 0;
  const result = await collectChannel('https://tiktok.com/@synk', { accessToken: 'fixture', maxPosts: 1 }, { fetchImpl: async raw => {
    calls++;
    if (new URL(raw).pathname.includes('/user/')) return ok({ data: { user: { open_id: 'fixture', username: 'synk' } } });
    return ok({ data: { videos: [{ id: '1', create_time: 0 }], cursor: 1, has_more: true } });
  } });
  assert.equal(calls, 2);
  assert.equal(result.coverage.hasMore, true);
  assert.equal(result.coverage.status, 'partial');
});

test('Instagram direct login uses fixed graph host, binds identity, and retains missing insight values', async () => {
  const hosts = [];
  const fetchImpl = async raw => {
    const url = new URL(raw); hosts.push(url.origin);
    if (url.pathname.endsWith('/me')) return ok({ id: '1234', username: 'Synk', name: 'SYNK', followers_count: 0, media_count: 1 });
    if (url.pathname.endsWith('/media')) return ok({ data: [{ id: '9999', caption: 'First', timestamp: '2026-09-20T00:00:00Z', like_count: 0, comments_count: 1, permalink: 'https://www.instagram.com/p/test/' }] });
    return ok({ data: [{ name: 'views', values: [{ value: 0 }] }, { name: 'shares', total_value: { value: 3 } }, { name: 'saved', values: [{ value: 0 }] }] });
  };
  const result = await collectChannel('https://instagram.com/synk', { accessToken: 'fixture', authType: 'instagram-login', graphHost: 'http://127.0.0.1', accountId: '1234' }, { fetchImpl });
  assert.ok(hosts.every(host => host === 'https://graph.instagram.com'));
  assert.equal(result.channel.followers, 0);
  assert.deepEqual(result.posts[0].metrics, { views: 0, likes: 0, comments: 1, shares: 3, saves: 0, reach: null });
  assert.equal(result.coverage.status, 'partial');
  assert.equal(result.coverage.ownerAuthorized, true);
});

test('Instagram direct login distinguishes canonical user_id from the app-scoped id',async()=>{
  const calls=[],result=await collectChannel('https://instagram.com/synk',{accessToken:'synthetic',authType:'instagram-login',accountId:'100',appScopedId:'900',metaIdentityVersion:1},{fetchImpl:async raw=>{const url=new URL(raw);calls.push(url.pathname);return url.pathname.endsWith('/me')?ok({id:'900',user_id:'100',username:'synk'}):ok({data:[]});}});
  assert.equal(result.channel.externalId,'100');assert.ok(calls.includes('/v26.0/100/media'));
});

test('Instagram unsupported combined insights falls back by metric, without guessing zero', async () => {
  const requestedMetrics = [];
  const result = await collectChannel('https://instagram.com/synk', { accessToken: 'fixture', accountId: '1234' }, { fetchImpl: async raw => {
    const url = new URL(raw);
    assert.equal(url.origin, 'https://graph.facebook.com');
    if (url.pathname.endsWith('/1234')) return ok({ id: '1234', username: 'synk' });
    if (url.pathname.endsWith('/media')) return ok({ data: [{ id: '9999' }] });
    const name = url.searchParams.get('metric'); requestedMetrics.push(name);
    if (name.includes(',') || name === 'saved') return fail(400, { error: { code: 100 } });
    return ok({ data: [{ name, values: [{ value: 0 }] }] });
  } });
  assert.equal(requestedMetrics.length, 5);
  assert.equal(result.posts[0].metrics.views, 0);
  assert.equal(result.posts[0].metrics.saves, null);
  assert.equal(result.posts[0].publishedAt, null);
});

test('Meta pagination uses only returned cursors and never fetches a returned next URL', async () => {
  const urls = [];
  const result = await collectChannel('https://instagram.com/synk', { accessToken: 'fixture', accountId: '1234' }, { fetchImpl: async raw => {
    const url = new URL(raw); urls.push(url);
    if (url.pathname.endsWith('/1234')) return ok({ id: '1234', username: 'synk' });
    if (url.pathname.endsWith('/media')) return ok(url.searchParams.has('after') ? { data: [] } : { data: [], paging: { next: 'http://127.0.0.1/private', cursors: { after: 'http://127.0.0.1/private' } } });
    throw new Error('unexpected');
  } });
  assert.ok(urls.every(url => url.origin === 'https://graph.facebook.com'));
  assert.equal(urls.at(-1).searchParams.get('after'), 'http://127.0.0.1/private');
  assert.equal(result.coverage.pagesFetched, 2);
});

test('Facebook user login selects owned page across pages and keeps page tokens private', async () => {
  const tokens = [];
  const result = await collectChannel('https://facebook.com/synk', { accessToken: 'FIXTURE_USER_TOKEN', authType: 'facebook-user' }, { fetchImpl: async (raw, options) => {
    const url = new URL(raw); tokens.push(options.headers.Authorization);
    if (url.pathname.endsWith('/me/accounts')) return ok(url.searchParams.has('after') ? { data: [{ id: '123', username: 'SYNK', link: 'https://facebook.com/profile.php?id=123', access_token: 'FIXTURE_PAGE_TOKEN' }] } : { data: [{ id: '456', username: 'else', access_token: 'OTHER_PAGE_TOKEN' }], paging: { next: 'https://graph.facebook.com/ignored', cursors: { after: 'next' } } });
    if (url.pathname.endsWith('/me')) return ok({ id: '123', username: 'synk', name: 'SYNK', followers_count: 20, fan_count: 12, link: 'https://facebook.com/profile.php?id=123' });
    if(url.pathname.endsWith('/videos'))return ok({data:[]});
    assert.ok(url.searchParams.get('fields').includes('reactions.type(LIKE)'));
    return ok({ data: [{ id: '123_999', message: 'First', created_time: '2026-09-20T00:00:00Z', reactions: { summary: { total_count: 0 } }, comments: { summary: { total_count: 2 } }, shares: { count: 0 } }] });
  } });
  assert.deepEqual(tokens, ['Bearer FIXTURE_USER_TOKEN', 'Bearer FIXTURE_USER_TOKEN', 'Bearer FIXTURE_PAGE_TOKEN', 'Bearer FIXTURE_PAGE_TOKEN','Bearer FIXTURE_PAGE_TOKEN']);
  assert.deepEqual(result.posts[0].metrics, { views: null, likes: 0, comments: 2, shares: 0, saves: null, reach: null });
  assert.equal(result.channel.followers, 20);
  assert.ok(!JSON.stringify(result).includes('TOKEN'));
});

test('Facebook numeric URL requires the matching page and does not infer absent shares', async () => {
  const result = await collectChannel('https://facebook.com/profile.php?id=123', { accessToken: 'fixture' }, { fetchImpl: async raw => new URL(raw).pathname.endsWith('/me') ? ok({ id: '123', followers_count: 0 }) : ok({ data: [{ id: '123_456' }] }) });
  assert.equal(result.posts[0].metrics.shares, null);
  assert.equal(result.channel.followers, 0);
  await assert.rejects(collectChannel('https://facebook.com/profile.php?id=123', { accessToken: 'fixture' }, { fetchImpl: async () => ok({ id: '456' }) }), error => error.code === 'ACCOUNT_MISMATCH');
});

// 10-31 운영: Business Suite로 예약한 릴스는 공개 전부터 /videos에 업로드 시각으로 나오고(published:false), 공개 때 다른 번호의 릴스가 피드에 생긴다.
// 그 예약 번호를 게시물로 세어 성과에 자동 등록했다가 매번 POST_NOT_IN_RESPONSE로 놓쳤다.
test('Facebook leaves scheduled and draft videos out of posts and keeps the recent inventory complete', async () => {
  const videoFields = [];
  const result = await collectChannel('https://facebook.com/profile.php?id=123', { accessToken: 'fixture' }, { recentSince: '2026-10-29T00:00:00Z', now: '2026-10-30T13:00:00Z', fetchImpl: async raw => {
    const url = new URL(raw);
    if (url.pathname.endsWith('/me')) return ok({ id: '123', followers_count: 5 });
    if (url.pathname.endsWith('/posts')) return ok({ data: [{ id: '123_700', created_time: '2026-10-29T12:00:47Z', permalink_url: 'https://www.facebook.com/reel/1855123958997265/', reactions: { summary: { total_count: 3 } }, comments: { summary: { total_count: 1 } } }] });
    if (url.pathname.endsWith('/videos')) {
      videoFields.push(url.searchParams.get('fields').split(',').includes('published'));
      return ok({ data: [
        { id: '1855123958997265', created_time: '2026-10-29T12:00:47Z', permalink_url: '/reel/1855123958997265/', views: 420, published: true },
        { id: '1150238227804970', created_time: '2026-10-29T10:33:42Z', permalink_url: '/reel/1150238227804970/', views: 0, published: false },
        { id: '1636019544649958', created_time: '2026-10-30T11:27:39Z', permalink_url: '/reel/1636019544649958/', published: false },
      ] });
    }
    throw new Error('unexpected ' + url.pathname);
  } });
  assert.deepEqual(videoFields, [true]);
  assert.deepEqual(result.posts.map(post => [post.externalId, post.url, post.metrics.views]), [['123_700', 'https://www.facebook.com/reel/1855123958997265/', 420]]);
  assert.ok(result.warnings.some(warning => /아직 공개하지 않은 영상 2개/.test(warning)));
  assert.equal(result.coverage.inventoryComplete, true, 'leaving out unpublished videos does not make the list look cut short');
  assert.equal(result.coverage.recent.uncertainOrder, false);
});

test('Facebook reads videos once more without the published field only when Meta rejects that query', async () => {
  const videoFields = [];
  const result = await collectChannel('https://facebook.com/profile.php?id=123', { accessToken: 'fixture' }, { fetchImpl: async raw => {
    const url = new URL(raw);
    if (url.pathname.endsWith('/me')) return ok({ id: '123' });
    if (url.pathname.endsWith('/posts')) return ok({ data: [] });
    if (url.pathname.endsWith('/videos')) {
      const fields = url.searchParams.get('fields').split(','), asked = fields.includes('published'); videoFields.push([asked, fields.includes('post_id')]);
      return asked ? fail(400, { error: { code: 100, message: 'FIXTURE_SECRET (#100) nonexisting field (published)' } }) : ok({ data: [{ id: '900', created_time: '2026-10-29T12:00:00Z', permalink_url: '/reel/900/', views: 7 }] });
    }
    throw new Error('unexpected');
  } });
  // Meta가 「없는 칸」으로 가리킨 칸(published)만 빼고 다시 묻는다. 페이지 게시물 번호 칸(post_id)은 그대로 묻는다.
  assert.deepEqual(videoFields, [[true, true], [false, true]]);
  assert.deepEqual(result.posts.map(post => [post.externalId, post.metrics.views]), [['900', 7]]);
  assert.ok(result.warnings.some(warning => /공개 여부를 알려 주지 않아/.test(warning)));
  assert.equal(result.coverage.status, 'complete');
  assert.ok(!JSON.stringify(result).includes('FIXTURE_SECRET'));
  // 한도·권한 오류는 칸을 빼고 다시 묻지 않는다.
  let limited = 0;
  const halted = await collectChannel('https://facebook.com/profile.php?id=123', { accessToken: 'fixture' }, { fetchImpl: async raw => {
    const url = new URL(raw);
    if (url.pathname.endsWith('/me')) return ok({ id: '123' });
    if (url.pathname.endsWith('/posts')) return ok({ data: [] });
    limited++; return fail(400, { error: { code: 4, message: 'limit' } });
  } });
  assert.equal(limited, 1); assert.equal(halted.coverage.inventoryComplete, false);
});

// 11-19: 게시결과에는 페이스북 페이지 게시물 번호가 적힌다. /videos에서만 찾은 릴스는 그 번호를 영상의 post_id로 남긴다.
// 영상 목록만의 릴스의 externalId는 영상 번호다. 이 페이지의 번호만 쓰고, 다른 페이지 번호 · 빈 값이면 게시물 번호 없이 적는다.
test('Facebook keeps the page post id of feed posts and of reels found only in the video list', async () => {
  const videoFields = [];
  const result = await collectChannel('https://facebook.com/profile.php?id=123', { accessToken: 'fixture' }, { fetchImpl: async raw => {
    const url = new URL(raw);
    if (url.pathname.endsWith('/me')) return ok({ id: '123' });
    if (url.pathname.endsWith('/posts')) return ok({ data: [{ id: '123_700', created_time: '2026-10-29T12:00:00Z', permalink_url: 'https://www.facebook.com/reel/555/', attachments: { data: [{ target: { id: '555' } }] } }] });
    if (url.pathname.endsWith('/videos')) {
      videoFields.push(url.searchParams.get('fields').split(',').filter(field => ['published', 'post_id'].includes(field)));
      return ok({ data: [
        { id: '555', post_id: '700', views: 5, published: true, created_time: '2026-10-29T12:00:00Z' },
        { id: '556', post_id: '801', permalink_url: '/reel/556/', views: 6, published: true, created_time: '2026-10-29T13:00:00Z' },
        { id: '557', post_id: '123_802', permalink_url: '/reel/557/', published: true, created_time: '2026-10-29T14:00:00Z' },
        { id: '558', permalink_url: '/reel/558/', published: true, created_time: '2026-10-29T15:00:00Z' },
        { id: '559', post_id: '80_3', permalink_url: '/reel/559/', published: true, created_time: '2026-10-29T16:00:00Z' },
        { id: '560', post_id: 'x803', permalink_url: '/reel/560/', published: true, created_time: '2026-10-29T17:00:00Z' },
        { id: '561', post_id: 804, permalink_url: '/reel/561/', published: true, created_time: '2026-10-29T18:00:00Z' },
        { id: '562', post_id: '805', permalink_url: '/reel/562/', published: false, created_time: '2026-10-29T19:00:00Z' },
      ] });
    }
    throw new Error('unexpected ' + url.pathname);
  } });
  assert.deepEqual(videoFields, [['published', 'post_id']]);
  assert.deepEqual(result.posts.map(post => [post.externalId, post.pagePostId, post.metrics.views, post.url]), [
    ['123_700', '123_700', 5, 'https://www.facebook.com/reel/555/'], ['556', '123_801', 6, 'https://www.facebook.com/reel/556/'], ['557', '123_802', null, 'https://www.facebook.com/reel/557/'],
    ['558', undefined, null, 'https://www.facebook.com/reel/558/'], ['559', undefined, null, 'https://www.facebook.com/reel/559/'], ['560', undefined, null, 'https://www.facebook.com/reel/560/'], ['561', undefined, null, 'https://www.facebook.com/reel/561/'],
  ]);
  assert.ok(result.posts.slice(1).every(post => post.externalId === post.videoId), 'a reel found only in the video list keeps its video id as externalId');
  assert.deepEqual(result.coverage.videoPostIds, { asked: true, videos: 7, withPostId: 3, matched: 1, agreed: 1, conflicts: 0 }, 'a bare post_id 700 becomes the feed id 123_700 once the page id is added');
  // 칸을 받았어도 번호가 빈(또는 다른 페이지 번호인) 영상 목록만의 릴스는 알린다(검수 GA4).
  assert.ok(result.warnings.some(warning => /영상 목록에서만 찾은 4개는 게시물 번호 없이/.test(warning)));
});

// 11-19 유호님 결정(8회차 GA2): post_id만으로는 영상을 게시물 줄에 붙이지 않는다 — 첨부 칸이 빠진 회차에 게시물 줄의 영상이 다른 영상으로 바뀌지 않게.
// 영상은 자기 주소 · 조회수의 영상 번호 줄이고, 그 게시물이 첨부 대상이나 주소로 영상을 밝히지 않았으면 같은 post_id의 영상 하나에 게시물 번호를 단다.
test('Facebook does not attach a video to a feed post by post_id alone, and the video row carries the page post id', async () => {
  const result = await collectChannel('https://facebook.com/profile.php?id=123', { accessToken: 'fixture' }, { fetchImpl: async raw => {
    const url = new URL(raw);
    if (url.pathname.endsWith('/me')) return ok({ id: '123' });
    if (url.pathname.endsWith('/posts')) return ok({ data: [{ id: '123_700', created_time: '2026-10-29T12:00:00Z', permalink_url: 'https://www.facebook.com/synk/posts/700', reactions: { summary: { total_count: 3 } } }] });
    if (url.pathname.endsWith('/videos')) return ok({ data: [
      { id: '555', post_id: '700', views: 9, published: true, created_time: '2026-10-29T12:00:00Z' },
      { id: '556', post_id: '123_701', permalink_url: '/reel/556/', views: 4, published: true, created_time: '2026-10-29T13:00:00Z' },
      { id: '557', post_id: '701', permalink_url: '/reel/557/', views: 8, published: true, created_time: '2026-10-29T13:00:00Z' },
    ] });
    throw new Error('unexpected');
  } });
  // 게시물 줄은 자기 수치만 갖는다. 같은 게시물의 둘째 영상(557)은 자기 조회수를 가진 영상 번호 줄이고 게시물 번호는 달지 않는다
  // (post-performance 검수 GA1 — 한 줄에 다른 영상을 별칭으로 달면 그 주소의 기록이 첫 영상 조회수를 받는다).
  assert.deepEqual(result.posts.map(post => [post.externalId, post.pagePostId, post.videoId, post.metrics.views, post.metrics.likes]),
    [['123_700', '123_700', null, null, 3], ['555', '123_700', '555', 9, null], ['556', '123_701', '556', 4, null], ['557', null, '557', 8, null]]);
  assert.deepEqual(result.coverage.videoPostIds, { asked: true, videos: 3, withPostId: 3, matched: 0, agreed: 0, conflicts: 0 });
  assert.ok(!result.warnings.some(warning => /게시물 번호 없이/.test(warning)), 'a second video of a numbered post is not a numberless reel');
  // 주소가 빈 게시물에도 붙이지 않는다. 영상 줄은 자기 주소와 게시물 번호를 갖는다.
  const urlless = await collectChannel('https://facebook.com/profile.php?id=123', { accessToken: 'fixture' }, { fetchImpl: async raw => {
    const url = new URL(raw);
    if (url.pathname.endsWith('/me')) return ok({ id: '123' });
    if (url.pathname.endsWith('/posts')) return ok({ data: [{ id: '123_700' }] });
    if (url.pathname.endsWith('/videos')) return ok({ data: [{ id: '555', post_id: '700', permalink_url: '/reel/555/', views: 9, published: true, created_time: '2026-10-29T12:00:00Z' }] });
    throw new Error('unexpected');
  } });
  assert.deepEqual(urlless.posts.map(post => [post.externalId, post.url, post.publishedAt, post.pagePostId, post.metrics.views]),
    [['123_700', null, null, '123_700', null], ['555', 'https://www.facebook.com/reel/555/', '2026-10-29T12:00:00.000Z', '123_700', 9]]);
});

// 설계 검토 2 장면 5 · 7 · 8: 합친 줄의 주소와 별칭, 영상 번호.
// - 영상 대상 없는 게시물 줄에는 post_id로 붙이지 않는다(8회차 GA2) — 영상은 자기 줄이다.
// - 영상과 짝지은 게시물 줄(첨부 대상)은 주 주소를 그대로 두고 영상 주소를 별칭으로 단다.
// - 깨진 영상 주소는 주소 없음으로 보고 뒤 영상을 막지 않는다.
test('Facebook merged rows keep the other address as an alias with its own time and carry the confirmed video id', async () => {
  const collect = (posts, videos) => collectChannel('https://facebook.com/profile.php?id=123', { accessToken: 'fixture' }, { fetchImpl: async raw => {
    const url = new URL(raw);
    if (url.pathname.endsWith('/me')) return ok({ id: '123' });
    if (url.pathname.endsWith('/posts')) return ok({ data: posts });
    if (url.pathname.endsWith('/videos')) return ok({ data: videos });
    throw new Error('unexpected');
  } });
  const feedAt = '2026-10-29T12:00:00Z', videoAt = '2026-10-29T12:10:00Z';
  const byPostId = await collect([{ id: '123_700', created_time: feedAt, permalink_url: 'https://www.facebook.com/synk/posts/700' }],
    [{ id: '555', post_id: '700', permalink_url: '/reel/555/', views: 9, published: true, created_time: videoAt }]);
  assert.deepEqual(byPostId.posts.map(post => [post.externalId, post.url, post.publishedAt, post.pagePostId, post.videoId, post.aliasUrls]),
    [['123_700', 'https://www.facebook.com/synk/posts/700', '2026-10-29T12:00:00.000Z', '123_700', null, undefined], ['555', 'https://www.facebook.com/reel/555/', '2026-10-29T12:10:00.000Z', '123_700', '555', undefined]], 'post_id alone does not attach the video');
  const byTarget = await collect([{ id: '123_700', created_time: feedAt, permalink_url: 'https://www.facebook.com/synk/posts/700', attachments: { data: [{ target: { id: '555' } }] } }],
    [{ id: '555', post_id: '700', permalink_url: '/reel/555/', views: 9, published: true, created_time: videoAt }]);
  assert.deepEqual(byTarget.posts.map(post => [post.externalId, post.url, post.publishedAt, post.videoId, post.aliasUrls]),
    [['123_700', 'https://www.facebook.com/synk/posts/700', '2026-10-29T12:00:00.000Z', '555', [{ url: 'https://www.facebook.com/reel/555/', publishedAt: '2026-10-29T12:10:00.000Z' }]]]);
  // 한 게시물에 영상 둘: 첫 영상만 게시물 줄을 차지하고(조회수 · 별칭), 둘째 영상은 자기 주소 · 조회수의 따로 줄이다.
  const twoTargets = await collect([{ id: '123_700', created_time: feedAt, permalink_url: 'https://www.facebook.com/synk/posts/700', attachments: { data: [{ target: { id: '555' } }, { target: { id: '556' } }] } }],
    [{ id: '555', permalink_url: '/reel/555/', views: 9, published: true, created_time: videoAt }, { id: '556', permalink_url: '/reel/556/', views: 90, published: true, created_time: videoAt }]);
  assert.deepEqual(twoTargets.posts.map(post => [post.externalId, post.url, post.videoId, post.metrics.views, (post.aliasUrls || []).map(a => a.url)]),
    [['123_700', 'https://www.facebook.com/synk/posts/700', '555', 9, ['https://www.facebook.com/reel/555/']], ['556', 'https://www.facebook.com/reel/556/', '556', 90, []]]);
  const twoByPostId = await collect([{ id: '123_700', created_time: feedAt, permalink_url: 'https://www.facebook.com/synk/posts/700' }],
    [{ id: '555', post_id: '700', permalink_url: '/reel/555/', views: 9, published: true, created_time: videoAt }, { id: '556', post_id: '700', permalink_url: '/reel/556/', views: 90, published: true, created_time: videoAt }]);
  assert.deepEqual(twoByPostId.posts.map(post => [post.externalId, post.url, post.pagePostId, post.videoId, post.metrics.views]),
    [['123_700', 'https://www.facebook.com/synk/posts/700', '123_700', null, null], ['555', 'https://www.facebook.com/reel/555/', '123_700', '555', 9], ['556', 'https://www.facebook.com/reel/556/', null, '556', 90]], 'only the earlier video of the post carries its number');
  const targetOnly = await collect([{ id: '123_700', created_time: feedAt, permalink_url: 'https://www.facebook.com/synk/posts/700', attachments: { data: [{ target: { id: '901' } }] } }], []);
  assert.equal(targetOnly.posts[0].videoId, null, 'an attachment target alone is not a video id');
  const sameAddress = await collect([{ id: '123_700', created_time: feedAt, permalink_url: 'https://www.facebook.com/reel/555/' }],
    [{ id: '555', post_id: '700', permalink_url: '/reel/555', views: 9, published: true, created_time: feedAt }]);
  assert.equal(sameAddress.posts[0].aliasUrls, undefined, 'an address of the same identity is not an alias');
  const broken = await collect([{ id: '123_700', created_time: feedAt, permalink_url: 'https://www.facebook.com/synk/posts/700' }],
    [{ id: '555', post_id: '700', permalink_url: 'https://[', views: 9, published: true, created_time: videoAt }, { id: '556', permalink_url: 'https://[', views: 2, published: true, created_time: videoAt }, { id: '557', permalink_url: '/reel/557/', views: 3, published: true, created_time: videoAt }]);
  assert.deepEqual(broken.posts.map(post => [post.externalId, post.url, post.metrics.views]), [['123_700', 'https://www.facebook.com/synk/posts/700', null], ['555', null, 9], ['556', null, 2], ['557', 'https://www.facebook.com/reel/557/', 3]]);
  // 5회차 GA4: 주소를 못 읽은 영상이 있으면 목록은 다 본 것이 아니다. 주 주소가 그 영상 주소인 게시물 줄이면 상관없다.
  assert.equal(broken.coverage.inventoryComplete, false, 'a video without a readable address leaves the list incomplete');
  assert.ok(broken.warnings.some(warning => /영상 2개의 주소를 읽지 못해/.test(warning)));
  const brokenOwn = await collect([{ id: '123_700', created_time: feedAt, permalink_url: 'https://www.facebook.com/reel/555/' }],
    [{ id: '555', post_id: '700', permalink_url: 'https://[', views: 9, published: true, created_time: videoAt }]);
  assert.deepEqual(brokenOwn.posts.map(post => [post.externalId, post.url, post.metrics.views]), [['123_700', 'https://www.facebook.com/reel/555/', 9]]);
  assert.equal(brokenOwn.coverage.inventoryComplete, true, 'the primary address already names that video');
  // 설계 검토 3 조건 4: 영상 목록만의 줄도 주소를 못 읽으면 목록은 다 본 것이 아니다(그 영상 주소로 등록한 기록을 이번 결과에서 못 찾는다).
  const brokenAlone = await collect([], [{ id: '555', post_id: '700', permalink_url: 'https://[', views: 9, published: true, created_time: videoAt }]);
  assert.deepEqual(brokenAlone.posts.map(post => [post.externalId, post.url]), [['555', null]]);
  assert.equal(brokenAlone.coverage.inventoryComplete, false);
  assert.ok(brokenAlone.warnings.some(warning => /영상 1개의 주소를 읽지 못해/.test(warning)));
});

// 11-20 게시 성과 P1: 자기 주소가 없는 게시물 줄을 첨부 영상(릴스)의 주소로 채우면 그 줄에만 urlFromAttachment: true를 단다.
test('Facebook marks only a feed row whose address was filled from its attached reel', async () => {
  const collect = (posts, videos) => collectChannel('https://facebook.com/profile.php?id=123', { accessToken: 'fixture' }, { fetchImpl: async raw => {
    const url = new URL(raw);
    if (url.pathname.endsWith('/me')) return ok({ id: '123' });
    if (url.pathname.endsWith('/posts')) return ok({ data: posts });
    if (url.pathname.endsWith('/videos')) return ok({ data: videos });
    throw new Error('unexpected');
  } });
  const at = '2026-10-29T12:00:00Z', video = { id: '555', post_id: '700', permalink_url: '/reel/555/', views: 9, published: true, created_time: '2026-10-29T12:10:00Z' };
  const filled = await collect([{ id: '123_700', created_time: at, attachments: { data: [{ target: { id: '555' } }] } }, { id: '123_701', created_time: at, permalink_url: 'https://www.facebook.com/synk/posts/701' }],
    [video, { id: '556', post_id: '702', permalink_url: '/reel/556/', views: 4, published: true, created_time: at }]);
  assert.deepEqual(filled.posts.map(post => [post.externalId, post.url, post.urlFromAttachment]),
    [['123_700', 'https://www.facebook.com/reel/555/', true], ['123_701', 'https://www.facebook.com/synk/posts/701', undefined], ['556', 'https://www.facebook.com/reel/556/', undefined]]);
  const own = await collect([{ id: '123_700', created_time: at, permalink_url: 'https://www.facebook.com/synk/posts/700', attachments: { data: [{ target: { id: '555' } }] } }], [video]);
  assert.deepEqual(own.posts.map(post => [post.externalId, post.url, post.urlFromAttachment]), [['123_700', 'https://www.facebook.com/synk/posts/700', undefined]], 'a row with its own address keeps it and is not marked');
  const contradicting = await collect([{ id: '123_701', created_time: at, attachments: { data: [{ target: { id: '555' } }] } }], [video]);
  assert.deepEqual(contradicting.posts.map(post => [post.externalId, post.url, post.urlFromAttachment, post.videoId]), [['123_701', 'https://www.facebook.com/reel/555/', true, null]], 'a contradicting attachment still fills and marks the address');
  const unreadable = await collect([{ id: '123_700', created_time: at, attachments: { data: [{ target: { id: '555' } }] } }], [{ ...video, permalink_url: 'https://[' }]);
  assert.deepEqual(unreadable.posts.map(post => [post.externalId, post.url, post.urlFromAttachment]), [['123_700', null, undefined]], 'no address, no mark');
});

// 다시 검수 GA4: 칸 거절은 첫 요청에서 난다. 둘째 쪽에서 난 400 · 100(커서 따위)으로 처음부터 다시 받지 않는다.
test('Facebook does not refetch videos with fewer fields when a later page fails with code 100', async () => {
  let videoCalls = 0;
  const result = await collectChannel('https://facebook.com/profile.php?id=123', { accessToken: 'fixture' }, { fetchImpl: async raw => {
    const url = new URL(raw);
    if (url.pathname.endsWith('/me')) return ok({ id: '123' });
    if (url.pathname.endsWith('/posts')) return ok({ data: [] });
    if (url.pathname.endsWith('/videos')) {
      videoCalls++;
      return url.searchParams.has('after') ? fail(400, { error: { code: 100, message: 'FIXTURE_SECRET invalid cursor' } })
        : ok({ data: [{ id: '555', post_id: '700', permalink_url: '/reel/555/', published: true, created_time: '2026-10-29T12:00:00Z' }], paging: { next: 'https://graph.facebook.com/next', cursors: { after: 'next' } } });
    }
    throw new Error('unexpected');
  } });
  assert.equal(videoCalls, 2);
  assert.equal(result.coverage.inventoryComplete, false);
  assert.ok(!JSON.stringify(result).includes('FIXTURE_SECRET'));
});

// 셋째 검수 GA3: 첫 요청의 400 · 100이라도 Meta가 더 받으려던 칸을 「없는 칸」으로 가리키지 않으면 칸을 빼고 다시 묻지 않는다.
// 셋째 검수 GA1: 빈 permalink_url은 주소 없음이다(첫 화면 주소로 풀지 않는다).
test('Facebook refetches videos only for the optional field Meta names, and an empty permalink is no address', async () => {
  for (const message of ['(#100) Unsupported get request.', '(#100) Tried accessing nonexisting field (thumbnails) on node type (Video)', 'FIXTURE_SECRET']) {
    let videoCalls = 0;
    const result = await collectChannel('https://facebook.com/profile.php?id=123', { accessToken: 'fixture' }, { fetchImpl: async raw => {
      const url = new URL(raw);
      if (url.pathname.endsWith('/me')) return ok({ id: '123' });
      if (url.pathname.endsWith('/posts')) return ok({ data: [] });
      if (url.pathname.endsWith('/videos')) { videoCalls++; return fail(400, { error: { code: 100, message } }); }
      throw new Error('unexpected');
    } });
    assert.equal(videoCalls, 1, message);
    assert.equal(result.coverage.inventoryComplete, false);
    assert.ok(!JSON.stringify(result).includes('nonexisting') && !JSON.stringify(result).includes('FIXTURE_SECRET'));
  }
  // 문구가 달라도 더해 묻은 칸 이름이 낱말로 있으면 그 칸만 빼고 한 번 더 묻는다(설계 검토).
  const asked = [];
  const reworded = await collectChannel('https://facebook.com/profile.php?id=123', { accessToken: 'fixture' }, { fetchImpl: async raw => {
    const url = new URL(raw);
    if (url.pathname.endsWith('/me')) return ok({ id: '123' });
    if (url.pathname.endsWith('/posts')) return ok({ data: [] });
    if (url.pathname.endsWith('/videos')) {
      const fields = url.searchParams.get('fields').split(','); asked.push(fields.filter(field => ['published', 'post_id'].includes(field)));
      return fields.includes('post_id') ? fail(400, { error: { code: 100, message: '(#100) Unknown fields: post_id.' } }) : ok({ data: [] });
    }
    throw new Error('unexpected');
  } });
  assert.deepEqual(asked, [['published', 'post_id'], ['published']]);
  assert.equal(reworded.coverage.videoPostIds.asked, false);
  const empty = await collectChannel('https://facebook.com/profile.php?id=123', { accessToken: 'fixture' }, { fetchImpl: async raw => {
    const url = new URL(raw);
    if (url.pathname.endsWith('/me')) return ok({ id: '123' });
    if (url.pathname.endsWith('/posts')) return ok({ data: [{ id: '123_700', created_time: '2026-10-29T12:00:00Z' }] });
    if (url.pathname.endsWith('/videos')) return ok({ data: [{ id: '555', post_id: '700', permalink_url: ' ', views: 9, published: true, created_time: '2026-10-29T12:00:00Z' }] });
    throw new Error('unexpected');
  } });
  assert.deepEqual(empty.posts.map(post => [post.externalId, post.url]), [['123_700', null], ['555', null]], 'no row takes the home page address');
});

// 검수 GA3: 칸을 빼고 다시 묻는 것은 Meta 100(없는 칸)일 때만이다. 권한(10) · 앱 한도(341)는 한 번만 묻고, 341은 한도로 읽는다.
test('Facebook asks for videos once on a permission or app-limit 400 and reads 341 as a rate limit', async () => {
  for (const code of [10, 341]) {
    let videoCalls = 0;
    const result = await collectChannel('https://facebook.com/profile.php?id=123', { accessToken: 'fixture' }, { recentSince: '2026-10-29T00:00:00Z', now: '2026-10-30T13:00:00Z', fetchImpl: async raw => {
      const url = new URL(raw);
      if (url.pathname.endsWith('/me')) return ok({ id: '123' });
      if (url.pathname.endsWith('/posts')) return ok({ data: [] });
      if (url.pathname.endsWith('/videos')) { videoCalls++; return fail(400, { error: { code, message: 'FIXTURE_SECRET' } }); }
      throw new Error('unexpected');
    } });
    assert.equal(videoCalls, 1, `code ${code}`);
    assert.equal(result.coverage.inventoryComplete, false);
    assert.equal(result.coverage.collectionError?.code, code === 341 ? 'RATE_LIMITED' : undefined);
    assert.ok(!JSON.stringify(result).includes('FIXTURE_SECRET'));
  }
});

test('Facebook counts a video whose post_id names the feed post it was matched to', async () => {
  const result = await collectChannel('https://facebook.com/profile.php?id=123', { accessToken: 'fixture' }, { fetchImpl: async raw => {
    const url = new URL(raw);
    if (url.pathname.endsWith('/me')) return ok({ id: '123' });
    if (url.pathname.endsWith('/posts')) return ok({ data: [{ id: '123_700', created_time: '2026-10-29T12:00:00Z', permalink_url: 'https://www.facebook.com/reel/555/' }, { id: '123_701', created_time: '2026-10-29T11:00:00Z', permalink_url: 'https://www.facebook.com/reel/554/' }] });
    if (url.pathname.endsWith('/videos')) return ok({ data: [{ id: '555', post_id: '123_700', views: 5, published: true }, { id: '554', views: 1, published: true }] });
    throw new Error('unexpected');
  } });
  assert.deepEqual(result.posts.map(post => [post.externalId, post.pagePostId, post.metrics.views]), [['123_700', '123_700', 5], ['123_701', '123_701', 1]]);
  assert.deepEqual(result.coverage.videoPostIds, { asked: true, videos: 2, withPostId: 1, matched: 2, agreed: 1, conflicts: 0 });
});

// 5회차 GA2 · 설계 검토 3 조건 2: 첨부 대상으로 짝지은 게시물이 영상의 post_id와 다르면 어느 쪽이 맞는지 몰라, 첨부 대상 게시물에 조회수와 영상 주소 별칭만 주고
// (영상 번호는 달지 않는다) 충돌로 센다. post_id의 게시물이 이번 목록에 있어도 post_id로는 붙이지 않는다(8회차 GA2). 게시물 주소가 그 영상 주소인 짝은 그대로 믿어 한 줄이다.
test('Facebook keeps a contradicting attachment to views and address only, never follows post_id alone, and trusts a match by the post address', async () => {
  const collect = (posts, videos) => collectChannel('https://facebook.com/profile.php?id=123', { accessToken: 'fixture' }, { fetchImpl: async raw => {
    const url = new URL(raw);
    if (url.pathname.endsWith('/me')) return ok({ id: '123' });
    if (url.pathname.endsWith('/posts')) return ok({ data: posts });
    if (url.pathname.endsWith('/videos')) return ok({ data: videos });
    throw new Error('unexpected');
  } });
  const video = { id: '555', post_id: '700', permalink_url: '/reel/555/', views: 9, published: true, created_time: '2026-10-29T12:10:00Z' };
  const byTarget = await collect([{ id: '123_700', created_time: '2026-10-29T12:00:00Z', permalink_url: 'https://www.facebook.com/synk/posts/700' }, { id: '123_701', created_time: '2026-10-29T11:00:00Z', permalink_url: 'https://www.facebook.com/synk/posts/701', attachments: { data: [{ target: { id: '555' } }] } }], [video]);
  assert.deepEqual(byTarget.posts.map(post => [post.externalId, post.videoId, post.metrics.views, (post.aliasUrls || []).map(a => a.url)]),
    [['123_700', null, null, []], ['123_701', null, 9, ['https://www.facebook.com/reel/555/']]], 'the listed post the post_id names does not take the video');
  assert.deepEqual(byTarget.coverage.videoPostIds, { asked: true, videos: 1, withPostId: 1, matched: 1, agreed: 0, conflicts: 1 });
  const notListed = await collect([{ id: '123_701', created_time: '2026-10-29T11:00:00Z', permalink_url: 'https://www.facebook.com/synk/posts/701', attachments: { data: [{ target: { id: '555' } }] } }], [video]);
  assert.deepEqual(notListed.posts.map(post => [post.externalId, post.videoId, post.metrics.views, (post.aliasUrls || []).map(a => a.url)]),
    [['123_701', null, 9, ['https://www.facebook.com/reel/555/']]], 'the conflicting video keeps its address as an alias, without a video id');
  assert.deepEqual(notListed.coverage.videoPostIds, { asked: true, videos: 1, withPostId: 1, matched: 1, agreed: 0, conflicts: 1 });
  // 7회차 GA6: 어긋난 짝이 게시물 줄을 차지하지 못해도(같은 게시물의 더 이른 첨부 영상이 차지) 충돌로 센다.
  const losing = await collect([{ id: '123_701', created_time: '2026-10-29T11:00:00Z', permalink_url: 'https://www.facebook.com/synk/posts/701', attachments: { data: [{ target: { id: '555' } }, { target: { id: '556' } }] } }],
    [video, { id: '556', permalink_url: '/reel/556/', views: 4, published: true, created_time: '2026-10-29T12:00:00Z' }]);
  assert.deepEqual(losing.posts.map(post => [post.externalId, post.pagePostId, post.videoId, post.metrics.views]), [['123_701', '123_701', '556', 4], ['555', null, '555', 9]]);
  assert.equal(losing.coverage.videoPostIds.conflicts, 1);
  const byAddress = await collect([{ id: '123_701', created_time: '2026-10-29T11:00:00Z', permalink_url: 'https://www.facebook.com/reel/555/', attachments: { data: [{ target: { id: '555' } }] } }], [video]);
  assert.deepEqual(byAddress.posts.map(post => [post.externalId, post.url, post.videoId, post.metrics.views]), [['123_701', 'https://www.facebook.com/reel/555/', '555', 9]], 'one row for one reel address');
  assert.deepEqual(byAddress.coverage.videoPostIds, { asked: true, videos: 1, withPostId: 1, matched: 1, agreed: 0, conflicts: 0 });
  // 6회차 GA9: 충돌한 짝의 영상 주소를 못 읽으면 목록을 다 본 것으로 치지 않는다.
  const brokenConflict = await collect([{ id: '123_701', created_time: '2026-10-29T11:00:00Z', permalink_url: 'https://www.facebook.com/synk/posts/701', attachments: { data: [{ target: { id: '555' } }] } }], [{ ...video, permalink_url: 'https://[' }]);
  assert.equal(brokenConflict.coverage.inventoryComplete, false);
  // 충돌한 짝도 그 줄을 차지한다 — 같은 게시물을 post_id로 가리키는 다른 영상은 따로 줄이다.
  const second = await collect([{ id: '123_701', created_time: '2026-10-29T11:00:00Z', permalink_url: 'https://www.facebook.com/synk/posts/701', attachments: { data: [{ target: { id: '555' } }] } }],
    [video, { id: '556', post_id: '701', permalink_url: '/reel/556/', views: 90, published: true, created_time: '2026-10-29T12:20:00Z' }]);
  assert.deepEqual(second.posts.map(post => [post.externalId, post.videoId, post.metrics.views, (post.aliasUrls || []).map(a => a.url)]),
    [['123_701', null, 9, ['https://www.facebook.com/reel/555/']], ['556', '556', 90, []]]);
});

// 게시물 줄을 차지하는 영상은 회차와 목록 순서로 바뀌지 않는다(6회차 자체 불변식 시험). 첨부 대상이 있는 게시물은 첨부 대상 영상만 차지하고, 그 영상이 목록에
// 없으면 이번에는 아무도 차지하지 않는다. 게시물 목록에 없는 게시물은 같은 post_id의 영상 가운데 가장 먼저 올린 영상의 줄에만 게시물 번호를 단다.
// 차지하지 못한 영상 줄에는 게시물 번호를 달지 않는다. 게시물 주소가 릴스 주소면 그 게시물 줄의 영상 번호는 그 릴스다.
test('Facebook decides which video holds a post the same way whatever the run and the list order', async () => {
  const collect = (posts, videos) => collectChannel('https://facebook.com/profile.php?id=123', { accessToken: 'fixture' }, { fetchImpl: async raw => {
    const url = new URL(raw);
    if (url.pathname.endsWith('/me')) return ok({ id: '123' });
    if (url.pathname.endsWith('/posts')) return ok({ data: posts });
    if (url.pathname.endsWith('/videos')) return ok({ data: videos });
    throw new Error('unexpected');
  } });
  const v555 = { id: '555', post_id: '700', permalink_url: '/reel/555/', views: 4, published: true, created_time: '2026-10-29T12:00:00Z' };
  const v556 = { id: '556', post_id: '700', permalink_url: '/reel/556/', views: 8, published: true, created_time: '2026-10-29T12:05:00Z' };
  const feed = { id: '123_700', created_time: '2026-10-29T12:00:00Z', permalink_url: 'https://www.facebook.com/synk/posts/700', attachments: { data: [{ target: { id: '555' } }] } };
  const absent = await collect([feed], [v556]);
  assert.deepEqual(absent.posts.map(post => [post.externalId, post.videoId, post.metrics.views, post.pagePostId]), [['123_700', null, null, '123_700'], ['556', '556', 8, null]], 'the attached video is absent, so nobody holds the post');
  for (const videos of [[v555, v556], [v556, v555]]) {
    const alone = await collect([], videos);
    assert.deepEqual(alone.posts.map(post => [post.externalId, post.pagePostId, post.videoId]).sort(), [['555', '123_700', '555'], ['556', null, '556']], 'the earlier video holds the post in either order');
  }
  // 게시물 목록에 없는 게시물은 주소를 읽은 영상이 먼저 차지한다 — 주소 없는 줄은 서버가 빼므로 게시물 번호는 저장되는 줄에 단다.
  const unreadable = await collect([], [{ ...v555, permalink_url: 'https://[' }, v556]);
  assert.deepEqual(unreadable.posts.map(post => [post.externalId, post.pagePostId, post.videoId]).sort(), [['555', null, '555'], ['556', '123_700', '556']]);
  const reel = await collect([{ id: '123_700', created_time: '2026-10-29T12:00:00Z', permalink_url: 'https://www.facebook.com/reel/555/' }], [v556]);
  assert.deepEqual(reel.posts.map(post => [post.externalId, post.videoId, post.pagePostId]), [['123_700', '555', '123_700'], ['556', '556', null]], 'a reel address names the video of its post');
});

// 6회차 GA1 · GA8: 게시물 주소가 영상 주소면 그 영상이 그 게시물 줄의 영상이다. 같은 게시물의 다른 영상이 /videos 순서로 먼저 와도 따로 줄이다.
test('Facebook gives a post row to the video its own address names, whatever order the video list returns', async () => {
  const result = await collectChannel('https://facebook.com/profile.php?id=123', { accessToken: 'fixture' }, { fetchImpl: async raw => {
    const url = new URL(raw);
    if (url.pathname.endsWith('/me')) return ok({ id: '123' });
    if (url.pathname.endsWith('/posts')) return ok({ data: [{ id: '123_700', created_time: '2026-10-29T12:00:00Z', permalink_url: 'https://www.facebook.com/reel/555/' }] });
    if (url.pathname.endsWith('/videos')) return ok({ data: [{ id: '556', post_id: '700', permalink_url: '/reel/556/', views: 8, published: true, created_time: '2026-10-29T12:05:00Z' }, { id: '555', post_id: '700', permalink_url: '/reel/555/', views: 4, published: true, created_time: '2026-10-29T12:00:00Z' }] });
    throw new Error('unexpected');
  } });
  assert.deepEqual(result.posts.map(post => [post.externalId, post.url, post.pagePostId, post.videoId, post.metrics.views]),
    [['123_700', 'https://www.facebook.com/reel/555/', '123_700', '555', 4], ['556', 'https://www.facebook.com/reel/556/', null, '556', 8]]);
});

test('Facebook reads videos again without post_id only when Meta rejects that field, and says so only when a reel lost its number', async () => {
  const videoFields = [];
  const collect = data => collectChannel('https://facebook.com/profile.php?id=123', { accessToken: 'fixture' }, { fetchImpl: async raw => {
    const url = new URL(raw);
    if (url.pathname.endsWith('/me')) return ok({ id: '123' });
    if (url.pathname.endsWith('/posts')) return ok({ data: [{ id: '123_700', created_time: '2026-10-29T12:00:00Z', permalink_url: 'https://www.facebook.com/reel/555/' }] });
    if (url.pathname.endsWith('/videos')) {
      const fields = url.searchParams.get('fields').split(','); videoFields.push([fields.includes('published'), fields.includes('post_id')]);
      return fields.includes('post_id') ? fail(400, { error: { code: 100, message: 'FIXTURE_SECRET (#100) nonexisting field (post_id)' } }) : ok({ data });
    }
    throw new Error('unexpected');
  } });
  const result = await collect([{ id: '555', views: 5, published: true }, { id: '556', post_id: '801', permalink_url: '/reel/556/', published: true, created_time: '2026-10-29T13:00:00Z' }, { id: '557', permalink_url: '/reel/557/', published: false, created_time: '2026-10-29T14:00:00Z' }]);
  assert.deepEqual(videoFields, [[true, true], [true, false]]);
  assert.deepEqual(result.posts.map(post => [post.externalId, post.pagePostId, post.metrics.views]), [['123_700', '123_700', 5], ['556', undefined, null]], 'a post_id the request did not ask for is not trusted, and the row does not say it has no number');
  assert.ok(result.warnings.some(warning => /영상 목록에서만 찾은 1개는 게시물 번호 없이/.test(warning)));
  assert.ok(!result.warnings.some(warning => /공개 여부를 알려 주지 않아/.test(warning)));
  assert.deepEqual(result.coverage.videoPostIds, { asked: false, videos: 2, withPostId: 0, matched: 1, agreed: 0, conflicts: 0 });
  assert.equal(result.coverage.status, 'complete');
  assert.ok(!JSON.stringify(result).includes('FIXTURE_SECRET'));
  videoFields.length = 0;
  const feedOnly = await collect([{ id: '555', views: 5, published: true }]);
  assert.deepEqual(videoFields, [[true, true], [true, false]]);
  assert.ok(!feedOnly.warnings.some(warning => /게시물 번호/.test(warning)), 'no reel lost its number');
});

test('Meta rate limit halts optional insights without request storm or exposing error payloads', async () => {
  let insightCalls = 0;
  const result = await collectChannel('https://instagram.com/synk', { accessToken: 'fixture', accountId: '1234' }, { fetchImpl: async raw => {
    const url = new URL(raw);
    if (url.pathname.endsWith('/1234')) return ok({ id: '1234', username: 'synk' });
    if (url.pathname.endsWith('/media')) return ok({ data: [{ id: '1' }, { id: '2' }] });
    insightCalls++;
    return fail(400, { error: { code: 4, message: 'FIXTURE_SECRET' } });
  } });
  assert.equal(insightCalls, 1);
  assert.equal(result.posts.length, 2);
  assert.equal(result.coverage.status, 'partial');
  assert.ok(!JSON.stringify(result).includes('FIXTURE_SECRET'));
});

test('Facebook post performance keeps video views; channel and post-only metric lists stay separate', () => {
  const capability = id => PLATFORM_CAPABILITIES.find(platform => platform.id === id);
  assert.ok(capability('facebook').metrics.includes('views'));
  assert.deepEqual(capability('youtube').metrics, ['followers', 'views', 'likes', 'comments', 'shares'], 'the channel screen still lists only channel collection metrics');
  assert.deepEqual(capability('youtube').laggedMetrics, ['shares', 'averageWatchSeconds', 'averageViewPct', 'subscribersGained', 'subscribersLost']);
  assert.deepEqual(capability('instagram').postMetrics, ['earlyRetention3sPct', 'averageWatchSeconds']);
});

const reelFetch = (insights, seen = []) => async raw => {
  const url = new URL(raw);
  if (url.pathname.endsWith('/1234')) return ok({ id: '1234', username: 'synk' });
  if (url.pathname.endsWith('/media')) return ok({ data: [{ id: '501', media_product_type: 'REELS', timestamp: '2026-10-18T07:00:00Z', permalink: 'https://www.instagram.com/reel/AAA111/' }, { id: '502', media_product_type: 'FEED', timestamp: '2026-10-18T08:00:00Z', permalink: 'https://www.instagram.com/p/BBB222/' }, { id: '503', media_product_type: 'REELS', timestamp: '2026-10-18T09:00:00Z', permalink: 'https://www.instagram.com/reel/CCC333/' }] });
  const id = url.pathname.split('/').at(-2), metric = url.searchParams.get('metric'); seen.push([id, metric]);
  return insights(id, metric.split(','));
};

test('Instagram reels add the estimated 3-second retention and millisecond watch time only for reels', async () => {
  const seen = [], value = { views: 900, reach: 700, shares: 3, saved: 4, reels_skip_rate: 38.2, ig_reels_avg_watch_time: 7530 };
  const result = await collectChannel('https://instagram.com/synk', { accessToken: 'fixture', accountId: '1234' }, { fetchImpl: reelFetch((id, names) => ok({ data: names.filter(name => !(id === '503' && name === 'reels_skip_rate')).map(name => ({ name, values: [{ value: value[name] }] })) }), seen) });
  assert.deepEqual(seen.map(([id, metric]) => [id, metric.split(',').length]), [['501', 6], ['502', 4], ['503', 6]], 'feed posts never ask for reel-only metrics');
  const [reel, feed, reelWithoutSkip] = result.posts;
  assert.equal(reel.metrics.earlyRetention3sPct, 61.8); assert.equal(reel.metrics.averageWatchSeconds, 7.53);
  assert.deepEqual(reel.metricDetails, { earlyRetention3sPct: { derivedFrom: 'reels_skip_rate', rawValue: 38.2, rawUnit: 'percent', estimated: true }, averageWatchSeconds: { derivedFrom: 'ig_reels_avg_watch_time', rawValue: 7530, rawUnit: 'milliseconds' } });
  assert.deepEqual(feed.metrics, { views: 900, likes: null, comments: null, shares: 3, saves: 4, reach: 700 }); assert.equal(feed.metricDetails, undefined);
  assert.equal(reelWithoutSkip.metrics.earlyRetention3sPct, null, 'an empty insight is unknown, not 100% retention');
  assert.equal(reelWithoutSkip.metrics.averageWatchSeconds, 7.53); assert.deepEqual(Object.keys(reelWithoutSkip.metricDetails), ['averageWatchSeconds']);
});

test('a rejected reel-only metric query keeps the basic insights and stops asking for reel metrics in that collection', async () => {
  const seen = [];
  const result = await collectChannel('https://instagram.com/synk', { accessToken: 'fixture', accountId: '1234' }, { recentSince: '2026-10-18T00:00:00Z', now: '2026-10-19T00:00:00Z', fetchImpl: reelFetch((id, names) => names.includes('reels_skip_rate') ? fail(400, { error: { code: 100, message: 'FIXTURE_SECRET metric' } }) : ok({ data: names.map(name => ({ name, values: [{ value: 5 }] })) }), seen) });
  assert.deepEqual(seen.map(([id, metric]) => [id, metric.split(',').length]), [['501', 6], ['501', 4], ['502', 4], ['503', 4]]);
  assert.equal(result.posts[0].metrics.views, 5); assert.equal(result.posts[0].metrics.earlyRetention3sPct, null); assert.equal(result.posts[2].metrics.averageWatchSeconds, null);
  assert.ok(result.warnings.some(warning => warning.includes('릴스 건너뛴 비율')));
  assert.ok(!JSON.stringify(result).includes('FIXTURE_SECRET'));
});

test('an impossible reel skip rate is never turned into retention', async () => {
  const result = await collectChannel('https://instagram.com/synk', { accessToken: 'fixture', accountId: '1234' }, { fetchImpl: reelFetch(() => ok({ data: [{ name: 'views', values: [{ value: 1 }] }, { name: 'reels_skip_rate', values: [{ value: 140 }] }] })) });
  assert.equal(result.posts[0].metrics.earlyRetention3sPct, null); assert.equal(result.posts[0].metricDetails, undefined);
});

const windowFetch = (reports, calls = []) => async (raw, options) => {
  const url = new URL(raw); calls.push(url);
  assert.equal(options.headers.Authorization, 'Bearer window-token'); assert.equal(options.redirect, 'error');
  if (url.origin === 'https://youtubeanalytics.googleapis.com') return reports(url);
  if (url.pathname.endsWith('/channels')) return ok({ items: [{ id: CHANNEL_ID }] });
  throw new Error('unexpected ' + url.pathname);
};
const windowVideos = [{ externalId: VIDEO_A, startDate: '2026-10-17', endDate: '2026-10-19' }, { externalId: VIDEO_B, startDate: '2026-10-18', endDate: '2026-10-20' }];
const windowHeaders = ['views', 'averageViewDuration', 'averageViewPercentage', 'shares', 'subscribersGained', 'subscribersLost'].map(name => ({ name, columnType: 'METRIC', dataType: name === 'averageViewPercentage' ? 'FLOAT' : 'INTEGER' }));

test('YouTube window reports read fixed Pacific dates per owned video and keep looping averages above 100%', async () => {
  const calls = [];
  const result = await collectYoutubeWindows(`https://youtube.com/channel/${CHANNEL_ID}`, { accessToken: 'window-token', accountId: CHANNEL_ID, scope: 'https://www.googleapis.com/auth/yt-analytics.readonly https://www.googleapis.com/auth/youtube.readonly' }, { videos: windowVideos, fetchImpl: windowFetch(url => {
    assert.equal(url.searchParams.get('ids'), `channel==${CHANNEL_ID}`); assert.equal(url.searchParams.has('dimensions'), false);
    assert.equal(url.searchParams.get('metrics'), 'views,averageViewDuration,averageViewPercentage,shares,subscribersGained,subscribersLost');
    return url.searchParams.get('filters') === `video==${VIDEO_A}` ? ok({ kind: 'youtubeAnalytics#resultTable', columnHeaders: windowHeaders, rows: [[629, 24, 112.4, 7, 3, 0]] }) : ok({ kind: 'youtubeAnalytics#resultTable', columnHeaders: windowHeaders, rows: [[40, 11, 35.5, 0, 0, 1]] });
  }, calls) });
  assert.ok(calls.some(url => url.searchParams.get('mine') === 'true'), 'ownership is checked before any report');
  assert.deepEqual(calls.filter(url => url.origin === 'https://youtubeanalytics.googleapis.com').map(url => [url.searchParams.get('startDate'), url.searchParams.get('endDate')]), [['2026-10-17', '2026-10-19'], ['2026-10-18', '2026-10-20']]);
  assert.equal(result.source, 'youtube-analytics-api-v2'); assert.equal(result.timeZone, 'America/Los_Angeles');
  assert.deepEqual(result.videos[0], { externalId: VIDEO_A, startDate: '2026-10-17', endDate: '2026-10-19', status: 'ready', views: 629, metrics: { averageWatchSeconds: 24, averageViewPct: 112.4, shares: 7, subscribersGained: 3, subscribersLost: 0 } });
  assert.equal(result.videos[1].metrics.subscribersLost, 1); assert.ok(!JSON.stringify(result).includes('window-token'));
});

test('an unprocessed or empty window report is empty, never zeros, and one rejected video does not stop the others', async () => {
  let call = 0;
  const result = await collectYoutubeWindows(`https://youtube.com/channel/${CHANNEL_ID}`, { accessToken: 'window-token' }, { videos: [...windowVideos, { externalId: 'cdefghijklm', startDate: '2026-10-18', endDate: '2026-10-20' }], fetchImpl: windowFetch(() => {
    call++;
    if (call === 1) return ok({ kind: 'youtubeAnalytics#resultTable', columnHeaders: windowHeaders });
    if (call === 2) return ok({ kind: 'youtubeAnalytics#resultTable', columnHeaders: windowHeaders, rows: [[0, 0, 0, 0, 0, 0]] });
    return fail(400, { error: { code: 400, errors: [{ reason: 'badRequest' }], message: 'FIXTURE_SECRET' } });
  }) });
  assert.deepEqual(result.videos.map(video => [video.status, video.metrics]), [['empty', undefined], ['empty', undefined], ['error', undefined]]);
  assert.equal(result.videos[1].views, 0); assert.ok(!JSON.stringify(result).includes('FIXTURE_SECRET'));
});

test('window reports need an owner Analytics grant: API keys, public readers and upload-only tokens make no request', async () => {
  for (const credentials of [{ apiKey: 'fixture' }, { accessToken: 'window-token', publicOnly: true }, { accessToken: 'window-token', scope: 'https://www.googleapis.com/auth/youtube.upload' }, { accessToken: 'window-token', scope: 'https://www.googleapis.com/auth/youtube.force-ssl' }]) {
    let calls = 0;
    await assert.rejects(collectYoutubeWindows('https://youtube.com/@synk', credentials, { videos: windowVideos, fetchImpl: async () => { calls++; return ok({}); } }), error => error.code === 'AUTH_REQUIRED' && /YouTube 분석/.test(error.message));
    assert.equal(calls, 0);
  }
  await assert.rejects(collectYoutubeWindows('https://instagram.com/synk', { accessToken: 'window-token' }, { videos: windowVideos, fetchImpl: async () => ok({}) }), error => error.code === 'MANUAL_ONLY');
});

test('the actual insufficient-scope 403 from YouTube Analytics on every video is missing permission and leaks nothing', async () => {
  // 10-20 LAB 채널(youtube.force-ssl 자격)에서 받은 응답 모양 그대로다.
  const denied = { error: { code: 403, message: 'Request had insufficient authentication scopes. FIXTURE_SECRET', errors: [{ message: 'Insufficient Permission', domain: 'global', reason: 'insufficientPermissions' }], status: 'PERMISSION_DENIED' } };
  let reports = 0;
  await assert.rejects(collectYoutubeWindows(`https://youtube.com/channel/${CHANNEL_ID}`, { accessToken: 'window-token' }, { videos: windowVideos, fetchImpl: windowFetch(() => { reports++; return fail(403, denied); }) }), error => error.code === 'AUTH_REQUIRED' && error.status === 403 && !JSON.stringify(error).includes('FIXTURE_SECRET') && !String(error).includes('window-token'));
  assert.equal(reports, 2, 'every video is asked before calling it a missing grant');
});

test('window reports refuse a token that does not own the registered channel and drop malformed requests before fetching', async () => {
  await assert.rejects(collectYoutubeWindows(`https://youtube.com/channel/${CHANNEL_ID}`, { accessToken: 'window-token' }, { videos: windowVideos, fetchImpl: async raw => { const url = new URL(raw); return ok({ items: url.searchParams.has('mine') ? [{ id: OTHER_CHANNEL }] : [{ id: CHANNEL_ID }] }); } }), error => error.code === 'ACCOUNT_MISMATCH');
  let calls = 0;
  const result = await collectYoutubeWindows(`https://youtube.com/channel/${CHANNEL_ID}`, { accessToken: 'window-token' }, { videos: [{ externalId: 'bad id', startDate: '2026-10-17', endDate: '2026-10-19' }, { externalId: VIDEO_A, startDate: '2026-10-19', endDate: '2026-10-17' }, { externalId: VIDEO_B, startDate: '10/17', endDate: '2026-10-19' }], fetchImpl: async () => { calls++; return ok({}); } });
  assert.deepEqual(result.videos, []); assert.equal(calls, 0);
});

test('a 403 for one video after Analytics answered another is that video\'s error, not a missing grant', async () => {
  let call = 0;
  const result = await collectYoutubeWindows(`https://youtube.com/channel/${CHANNEL_ID}`, { accessToken: 'window-token' }, { videos: [...windowVideos, { externalId: 'cdefghijklm', startDate: '2026-10-18', endDate: '2026-10-20' }], fetchImpl: windowFetch(() => {
    call++;
    return call === 2 ? fail(403, { error: { code: 403, errors: [{ reason: 'forbidden' }], message: 'FIXTURE_SECRET' } }) : ok({ kind: 'youtubeAnalytics#resultTable', columnHeaders: windowHeaders, rows: [[50, 10, 40, 1, 0, 0]] });
  }) });
  assert.deepEqual(result.videos.map(video => [video.status, video.errorCode]), [['ready', undefined], ['error', 'AUTH_REQUIRED'], ['ready', undefined]]);
  assert.ok(!JSON.stringify(result).includes('FIXTURE_SECRET'));
});

test('a basic-metric 400 never turns off reel metrics for the rest of the collection', async () => {
  const seen = [];
  const result = await collectChannel('https://instagram.com/synk', { accessToken: 'fixture', accountId: '1234' }, { recentSince: '2026-10-18T00:00:00Z', now: '2026-10-19T00:00:00Z', fetchImpl: reelFetch((id, names) => id === '501' ? fail(400, { error: { code: 100 } }) : ok({ data: names.map(name => ({ name, values: [{ value: name === 'reels_skip_rate' ? 20 : 5 }] })) }), seen) });
  assert.deepEqual(seen.map(([id, metric]) => [id, metric.split(',').length]), [['501', 6], ['501', 4], ['502', 4], ['503', 6]]);
  assert.equal(result.posts[0].metrics.views, null); assert.equal(result.posts[2].metrics.earlyRetention3sPct, 80);
  assert.ok(!result.warnings.some(warning => warning.includes('릴스 건너뛴 비율')));
});

// 2026-12-14: channels.list was the largest YouTube consumer of the shared 10,000 daily units. A passed owner check is reused per connection.
const ownerFetch = (calls, mineIds = () => [CHANNEL_ID]) => async raw => {
  const url = new URL(raw); calls.push(url);
  if (url.origin === 'https://youtubeanalytics.googleapis.com') return ok({ columnHeaders: [{ name: 'shares' }], rows: [[1]] });
  if (url.pathname.endsWith('/channels')) return ok({ items: url.searchParams.has('mine') ? mineIds().map(id => ({ id })) : [youTubeChannel()] });
  if (url.pathname.endsWith('/playlistItems')) return ok({ items: [{ contentDetails: { videoId: VIDEO_A } }] });
  return ok({ items: [video(VIDEO_A)] });
};
const mineCalls = calls => calls.filter(url => url.pathname.endsWith('/channels') && url.searchParams.get('mine') === 'true').length;

test('a YouTube owner check is reused per connection for a few hours and checked again for a new token, reconnect or expiry', async () => {
  let at = Date.parse('2026-12-14T12:00:00Z');
  const cache = createYoutubeOwnerCache({ now: () => at }), calls = [];
  const connection = { id: 'yt-1', platform: 'youtube', url: `https://youtube.com/channel/${CHANNEL_ID}`, connectionVersion: 3 };
  const credentials = { accessToken: 'token-a', refreshToken: 'grant-1', accountId: CHANNEL_ID };
  const collect = (input, creds) => collectChannel(input, creds, { fetchImpl: ownerFetch(calls), youtubeOwnerCache: cache });
  await collect(connection, credentials); assert.equal(mineCalls(calls), 1);
  await collect(connection, credentials); assert.equal(mineCalls(calls), 1, 'the same connection is not asked again');
  await collect(connection, { ...credentials, accessToken: 'token-b' }); assert.equal(mineCalls(calls), 1, 'a refreshed access token of the same grant keeps the check');
  await collect(connection, { ...credentials, refreshToken: 'grant-2' }); assert.equal(mineCalls(calls), 2, 'a new grant is checked');
  await collect({ ...connection, connectionVersion: 4 }, credentials); assert.equal(mineCalls(calls), 3, 'a reconnect is checked');
  at += YOUTUBE_OWNER_CACHE_MS; await collect(connection, credentials); assert.equal(mineCalls(calls), 4, 'an expired check is asked again');
  const plain = []; await collectChannel(connection, credentials, { fetchImpl: ownerFetch(plain) }); await collectChannel(connection, credentials, { fetchImpl: ownerFetch(plain) });
  assert.equal(mineCalls(plain), 2, 'without a cache every collection checks');
});

test('a failed YouTube owner check is never cached and a recorded account mismatch fails before asking YouTube', async () => {
  const cache = createYoutubeOwnerCache(), calls = [];
  const connection = { id: 'yt-1', platform: 'youtube', url: `https://youtube.com/channel/${CHANNEL_ID}` };
  const credentials = { accessToken: 'token-a', refreshToken: 'grant-1' };
  let owned = [OTHER_CHANNEL];
  await assert.rejects(collectChannel(connection, credentials, { fetchImpl: ownerFetch(calls, () => owned), youtubeOwnerCache: cache }), error => error.code === 'ACCOUNT_MISMATCH');
  owned = [CHANNEL_ID];
  await collectChannel(connection, credentials, { fetchImpl: ownerFetch(calls, () => owned), youtubeOwnerCache: cache });
  assert.equal(mineCalls(calls), 2, 'the rejected check was asked again');
  const before = calls.length, recorded = { ...credentials, accountId: OTHER_CHANNEL, scope: 'https://www.googleapis.com/auth/yt-analytics.readonly' };
  await assert.rejects(collectChannel(connection, recorded, { fetchImpl: ownerFetch(calls), youtubeOwnerCache: cache }), error => error.code === 'ACCOUNT_MISMATCH');
  await assert.rejects(collectYoutubeWindows(connection, recorded, { videos: windowVideos.slice(0, 1), fetchImpl: ownerFetch(calls), youtubeOwnerCache: cache }), error => error.code === 'ACCOUNT_MISMATCH');
  assert.equal(calls.length, before, 'a connection recorded for another channel is refused without any YouTube request');
});

test('a fresh owner check that fails drops the earlier pass for every reader of the shared cache', async () => {
  const cache = createYoutubeOwnerCache(), calls = [];
  const connection = { id: 'yt-1', platform: 'youtube', url: 'https://youtube.com/@synk', connectionVersion: 1 };
  const credentials = { accessToken: 'window-token', refreshToken: 'grant-1', scope: 'https://www.googleapis.com/auth/yt-analytics.readonly' };
  let owned = [CHANNEL_ID];
  const fetchImpl = async raw => {
    const url = new URL(raw); calls.push(url);
    if (url.origin === 'https://youtubeanalytics.googleapis.com') return ok({ kind: 'youtubeAnalytics#resultTable', columnHeaders: windowHeaders, rows: [[10, 5, 50, 1, 0, 0]] });
    if (url.pathname.endsWith('/channels')) return ok({ items: url.searchParams.has('mine') ? owned.map(id => ({ id })) : url.searchParams.get('part') === 'id' ? [{ id: CHANNEL_ID }] : [youTubeChannel()] });
    if (url.pathname.endsWith('/playlistItems')) return ok({ items: [{ contentDetails: { videoId: VIDEO_A } }] });
    return ok({ items: [video(VIDEO_A)] });
  };
  await collectChannel(connection, credentials, { fetchImpl, youtubeOwnerCache: cache });
  await collectChannel(connection, credentials, { fetchImpl, youtubeOwnerCache: cache });
  assert.equal(mineCalls(calls), 1, 'the pass is reused');
  owned = [OTHER_CHANNEL];
  await assert.rejects(collectYoutubeWindows(connection, credentials, { videos: windowVideos.slice(0, 1), fetchImpl, youtubeOwnerCache: cache }), error => error.code === 'ACCOUNT_MISMATCH');
  assert.equal(mineCalls(calls), 2, 'the handle-only window report asked YouTube and saw the channel is no longer owned');
  await assert.rejects(collectChannel(connection, credentials, { fetchImpl, youtubeOwnerCache: cache }), error => error.code === 'ACCOUNT_MISMATCH');
  assert.equal(mineCalls(calls), 3, 'channel collection does not reuse the dropped pass');
});

test('a pass is stored under the identity a reader started with and never revives after a later failed check', async () => {
  const cache = createYoutubeOwnerCache(), calls = [];
  const connection = { id: 'yt-1', platform: 'youtube', url: `https://youtube.com/channel/${CHANNEL_ID}` };
  const credentials = { accessToken: 'token-a' };
  const swapping = async raw => { credentials.accessToken = 'token-b'; connection.connectionVersion = 2; return ownerFetch(calls)(raw); };
  await collectChannel(connection, credentials, { fetchImpl: swapping, youtubeOwnerCache: cache });
  assert.equal(cache.start({ id: 'yt-1' }, { accessToken: 'token-b' }).verified(CHANNEL_ID), false, 'the token swapped in mid-flight gets no pass');
  assert.equal(cache.start({ id: 'yt-1', connectionVersion: 2 }, { accessToken: 'token-b' }).verified(CHANNEL_ID), false);
  assert.equal(cache.start({ id: 'yt-1' }, { accessToken: 'token-a' }).verified(CHANNEL_ID), true, 'the pass belongs to the token that was checked');
  const slow = cache.start(connection, credentials), quick = cache.start(connection, credentials);
  quick.failed(CHANNEL_ID);
  slow.passed(CHANNEL_ID);
  assert.equal(cache.start(connection, credentials).verified(CHANNEL_ID), false, 'a good answer that started before the failure does not bring the pass back');
  const after = cache.start(connection, credentials);
  after.passed(CHANNEL_ID);
  assert.equal(cache.start(connection, credentials).verified(CHANNEL_ID), true, 'a check started after the failure can pass again');
});

test('an owner-checked YouTube read holds to the registered channel id even when the address is a handle', async () => {
  const cache = createYoutubeOwnerCache(), calls = [];
  const connection = { id: 'yt-1', platform: 'youtube', url: 'https://youtube.com/@synk', externalId: CHANNEL_ID };
  const moved = async raw => {
    const url = new URL(raw); calls.push(url);
    if (url.pathname.endsWith('/channels')) return ok({ items: url.searchParams.has('mine') ? [{ id: OTHER_CHANNEL }] : url.searchParams.get('part') === 'id' ? [{ id: OTHER_CHANNEL }] : [youTubeChannel({ id: OTHER_CHANNEL })] });
    return ok({ items: [] });
  };
  const scoped = { accessToken: 'token-a', refreshToken: 'grant-1', scope: 'https://www.googleapis.com/auth/yt-analytics.readonly' };
  await assert.rejects(collectChannel(connection, { ...scoped, accountId: OTHER_CHANNEL }, { fetchImpl: moved, youtubeOwnerCache: cache }), error => error.code === 'ACCOUNT_MISMATCH');
  await assert.rejects(collectYoutubeWindows(connection, { ...scoped, accountId: OTHER_CHANNEL }, { videos: windowVideos.slice(0, 1), fetchImpl: moved, youtubeOwnerCache: cache }), error => error.code === 'ACCOUNT_MISMATCH');
  assert.equal(calls.length, 0, 'a recorded account for another channel is refused before any request');
  await assert.rejects(collectChannel(connection, scoped, { fetchImpl: moved, youtubeOwnerCache: cache }), error => error.code === 'ACCOUNT_MISMATCH');
  await assert.rejects(collectYoutubeWindows(connection, scoped, { videos: windowVideos.slice(0, 1), fetchImpl: moved, youtubeOwnerCache: cache }), error => error.code === 'ACCOUNT_MISMATCH');
  assert.equal(mineCalls(calls), 0, 'a handle that now points at another channel is refused before the owner check');
  assert.equal(cache.start(connection, scoped).verified(OTHER_CHANNEL), false, 'no pass is stored for the other channel');
});

test('an owner check that ends in an error drops the earlier pass too', async () => {
  const cache = createYoutubeOwnerCache(), calls = [];
  const connection = { id: 'yt-1', platform: 'youtube', url: 'https://youtube.com/@synk' };
  const credentials = { accessToken: 'window-token', refreshToken: 'grant-1', scope: 'https://www.googleapis.com/auth/yt-analytics.readonly' };
  let broken = false;
  const fetchImpl = async raw => {
    const url = new URL(raw); calls.push(url);
    if (broken && url.searchParams.has('mine')) return { ok: false, status: 500, json: async () => ({ error: { message: 'backend' } }) };
    if (url.pathname.endsWith('/channels')) return ok({ items: url.searchParams.has('mine') ? [{ id: CHANNEL_ID }] : url.searchParams.get('part') === 'id' ? [{ id: CHANNEL_ID }] : [youTubeChannel()] });
    if (url.pathname.endsWith('/playlistItems')) return ok({ items: [{ contentDetails: { videoId: VIDEO_A } }] });
    return ok({ items: [video(VIDEO_A)] });
  };
  await collectChannel(connection, credentials, { fetchImpl, youtubeOwnerCache: cache });
  assert.equal(cache.start(connection, credentials).verified(CHANNEL_ID), true);
  broken = true;
  await assert.rejects(collectYoutubeWindows(connection, credentials, { videos: windowVideos.slice(0, 1), fetchImpl, youtubeOwnerCache: cache }));
  assert.equal(cache.start(connection, credentials).verified(CHANNEL_ID), false, 'the failed request dropped the pass');
  broken = false;
  const before = mineCalls(calls);
  await collectChannel(connection, credentials, { fetchImpl, youtubeOwnerCache: cache });
  assert.equal(mineCalls(calls), before + 1, 'channel collection asks again');
});

test('a handle address is looked up again for window reports even while the registered channel has a pass', async () => {
  const cache = createYoutubeOwnerCache(), calls = [];
  const connection = { id: 'yt-1', platform: 'youtube', url: 'https://youtube.com/@synk', externalId: CHANNEL_ID };
  const credentials = { accessToken: 'window-token', refreshToken: 'grant-1', scope: 'https://www.googleapis.com/auth/yt-analytics.readonly' };
  let handleOwner = CHANNEL_ID;
  const fetchImpl = async raw => {
    const url = new URL(raw); calls.push(url);
    if (url.origin === 'https://youtubeanalytics.googleapis.com') return ok({ kind: 'youtubeAnalytics#resultTable', columnHeaders: windowHeaders, rows: [[10, 5, 50, 1, 0, 0]] });
    if (url.pathname.endsWith('/channels')) return ok({ items: url.searchParams.has('mine') ? [{ id: CHANNEL_ID }] : url.searchParams.get('part') === 'id' ? [{ id: handleOwner }] : [youTubeChannel({ id: handleOwner })] });
    if (url.pathname.endsWith('/playlistItems')) return ok({ items: [{ contentDetails: { videoId: VIDEO_A } }] });
    return ok({ items: [video(VIDEO_A)] });
  };
  await collectChannel(connection, credentials, { fetchImpl, youtubeOwnerCache: cache });
  assert.equal(cache.start(connection, credentials).verified(CHANNEL_ID), true);
  handleOwner = OTHER_CHANNEL;
  const analyticsBefore = calls.filter(url => url.origin === 'https://youtubeanalytics.googleapis.com').length;
  await assert.rejects(collectYoutubeWindows(connection, credentials, { videos: windowVideos.slice(0, 1), fetchImpl, youtubeOwnerCache: cache }), error => error.code === 'ACCOUNT_MISMATCH');
  assert.equal(calls.filter(url => url.origin === 'https://youtubeanalytics.googleapis.com').length, analyticsBefore, 'no analytics report is asked for a handle that moved');
});

test('a record and an address naming different channels are refused before any owner-checked request', async () => {
  const calls = [], connection = { id: 'yt-1', platform: 'youtube', url: `https://youtube.com/channel/${OTHER_CHANNEL}`, externalId: CHANNEL_ID };
  const credentials = { accessToken: 'token-a', refreshToken: 'grant-1', accountId: OTHER_CHANNEL, scope: 'https://www.googleapis.com/auth/yt-analytics.readonly' };
  const fetchImpl = ownerFetch(calls, () => [OTHER_CHANNEL]);
  await assert.rejects(collectChannel(connection, credentials, { fetchImpl, youtubeOwnerCache: createYoutubeOwnerCache() }), error => error.code === 'ACCOUNT_MISMATCH');
  await assert.rejects(collectYoutubeWindows(connection, credentials, { videos: windowVideos.slice(0, 1), fetchImpl, youtubeOwnerCache: createYoutubeOwnerCache() }), error => error.code === 'ACCOUNT_MISMATCH');
  assert.equal(calls.length, 0);
});

test('the recorded account a YouTube read started with is the one it compares, even if the object changes mid-flight', async () => {
  const connection = { id: 'yt-1', platform: 'youtube', url: 'https://youtube.com/@synk' };
  for (const read of [
    (credentials, fetchImpl, cache) => collectChannel(connection, credentials, { fetchImpl, youtubeOwnerCache: cache }),
    (credentials, fetchImpl, cache) => collectYoutubeWindows(connection, credentials, { videos: windowVideos.slice(0, 1), fetchImpl, youtubeOwnerCache: cache }),
  ]) {
    const calls = [], cache = createYoutubeOwnerCache();
    const credentials = { accessToken: 'token-a', refreshToken: 'grant-1', accountId: OTHER_CHANNEL, scope: 'https://www.googleapis.com/auth/yt-analytics.readonly' };
    const fetchImpl = async raw => { credentials.accountId = CHANNEL_ID; const url = new URL(raw); calls.push(url); return ok({ items: url.searchParams.has('mine') ? [{ id: CHANNEL_ID }] : url.searchParams.get('part') === 'id' ? [{ id: CHANNEL_ID }] : [youTubeChannel()] }); };
    await assert.rejects(read(credentials, fetchImpl, cache), error => error.code === 'ACCOUNT_MISMATCH');
    assert.equal(mineCalls(calls), 0);
    assert.equal(cache.start(connection, { ...credentials, accountId: OTHER_CHANNEL }).verified(CHANNEL_ID), false);
    assert.equal(cache.start(connection, credentials).verified(CHANNEL_ID), false);
  }
});

test('letting an old failure go from a full cache still keeps every check that started before it from storing a pass', async () => {
  const cache = createYoutubeOwnerCache({ max: 1 }), a = { id: 'yt-a' }, b = { id: 'yt-b' }, token = { accessToken: 'token-a' };
  const slow = cache.start(a, token);
  cache.start(a, token).failed(CHANNEL_ID);
  cache.start(b, token).failed(CHANNEL_ID);
  slow.passed(CHANNEL_ID);
  assert.equal(cache.start(a, token).verified(CHANNEL_ID), false, 'the slow good answer does not come back');
  const fresh = cache.start(a, token);
  fresh.passed(CHANNEL_ID);
  assert.equal(cache.start(a, token).verified(CHANNEL_ID), true, 'a check started afterwards can pass');
});

test('YouTube window reports skip both channel reads once this connection passed the owner check for the registered id', async () => {
  const cache = createYoutubeOwnerCache(), calls = [];
  const connection = { id: 'yt-1', platform: 'youtube', url: `https://youtube.com/channel/${CHANNEL_ID}`, connectionVersion: 1 };
  const credentials = { accessToken: 'window-token', refreshToken: 'grant-1', accountId: CHANNEL_ID, scope: 'https://www.googleapis.com/auth/yt-analytics.readonly' };
  const reports = () => ok({ kind: 'youtubeAnalytics#resultTable', columnHeaders: windowHeaders, rows: [[10, 5, 50, 1, 0, 0]] });
  await collectYoutubeWindows(connection, credentials, { videos: windowVideos.slice(0, 1), fetchImpl: windowFetch(reports, calls), youtubeOwnerCache: cache });
  const channelReads = () => calls.filter(url => url.pathname.endsWith('/channels')).length;
  assert.equal(channelReads(), 2);
  const second = await collectYoutubeWindows(connection, credentials, { videos: windowVideos.slice(0, 1), fetchImpl: windowFetch(reports, calls), youtubeOwnerCache: cache });
  assert.equal(channelReads(), 2, 'no channels.list after the owner check passed'); assert.equal(second.videos[0].status, 'ready');
  await collectChannel(connection, credentials, { fetchImpl: ownerFetch(calls), youtubeOwnerCache: cache });
  assert.equal(mineCalls(calls), 1, 'channel collection reuses the window report owner check');
  await collectYoutubeWindows({ ...connection, url: 'https://youtube.com/@synk' }, credentials, { videos: windowVideos.slice(0, 1), fetchImpl: windowFetch(reports, calls), youtubeOwnerCache: cache });
  assert.equal(channelReads(), 5, 'a handle-only address still resolves the channel id first');
});
