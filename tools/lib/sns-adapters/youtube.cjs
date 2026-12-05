'use strict';
// Provider contract: credential fields, connection check and publish implementation.
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const crypto = require('node:crypto');
module.exports = function createAdapter({ apiMessage, fetchWithRetry, mimeFor, resolveRepoPath, responseJson }) {
const fields = {"youtube": []};
async function googleAccessToken(credential, fetchImpl = fetch) {
  const response = await fetchWithRetry('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: credential.clientId,
      client_secret: credential.clientSecret,
      refresh_token: credential.refreshToken,
      grant_type: 'refresh_token',
    }),
  }, { fetchImpl });
  const body = await responseJson(response);
  if (!response.ok || !body.access_token) throw new Error(`Google 인증 갱신 실패 ${response.status}: ${apiMessage(body)}`);
  return { accessToken: body.access_token, scope: body.scope || '' };
}

async function youtubeChannel(credential, fetchImpl = fetch) {
  const token = await googleAccessToken(credential, fetchImpl);
  const response = await fetchWithRetry('https://www.googleapis.com/youtube/v3/channels?part=id,snippet&mine=true', {
    headers: { authorization: `Bearer ${token.accessToken}` },
  }, { fetchImpl });
  const body = await responseJson(response);
  if (!response.ok) throw new Error(`YouTube 채널 확인 실패 ${response.status}: ${apiMessage(body)}`);
  const channel = body.items?.[0];
  if (!channel) throw new Error('YouTube 인증에서 채널이 보이지 않습니다.');
  return { token, channel };
}

function matchesYoutubeAccount(channel, account) {
  if (account.expectedChannelId) return channel.id === account.expectedChannelId;
  const wanted = String(account.expectedHandle || account.handle || '').replace(/^@/, '').toLowerCase();
  const custom = String(channel.snippet?.customUrl || '').replace(/^@/, '').toLowerCase();
  if (wanted && custom) return wanted === custom;
  return !account.expectedChannelTitle || channel.snippet?.title === account.expectedChannelTitle;
}

// 올린 영상을 재생목록에 넣는다. 같은 제목의 재생목록이 채널에 있으면 그것을 쓰고, 없으면 playlist.visibility(기본 비공개)로 만든다.
// 이미 들어 있는 영상은 다시 넣지 않는다. 방금 만든 재생목록은 몇 초 동안 조회·넣기에 「없다」(404)고 답한다(2026-10-08 실제 발행에서
// 겪음) — 그래서 새 목록은 조회를 건너뛰고(비어 있으니), 넣기가 404면 잠시 뒤 다시 한다.
async function youtubeAddToPlaylist(videoId, playlist, token, fetchImpl = fetch, { retryDelayMs = 3000, retries = 6 } = {}) {
  const auth = { authorization: `Bearer ${token.accessToken}` };
  let id = null;
  let created = false;
  let pageToken = '';
  do {
    const response = await fetchWithRetry(`https://www.googleapis.com/youtube/v3/playlists?part=snippet&mine=true&maxResults=50${pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : ''}`, { headers: auth }, { fetchImpl });
    const body = await responseJson(response);
    if (!response.ok) throw new Error(`YouTube 재생목록 조회 실패 ${response.status}: ${apiMessage(body)}`);
    id = (body.items || []).find((p) => p.snippet?.title === playlist.title)?.id || null;
    pageToken = body.nextPageToken || '';
  } while (!id && pageToken);
  if (!id) {
    const response = await fetchWithRetry('https://www.googleapis.com/youtube/v3/playlists?part=snippet,status', {
      method: 'POST',
      headers: { ...auth, 'content-type': 'application/json; charset=UTF-8' },
      body: JSON.stringify({
        snippet: { title: playlist.title.slice(0, 150), description: String(playlist.description || '').slice(0, 5000), ...(playlist.language ? { defaultLanguage: playlist.language } : {}) },
        status: { privacyStatus: playlist.visibility || 'private' },
      }),
    }, { fetchImpl });
    const body = await responseJson(response);
    if (!response.ok || !body.id) throw new Error(`YouTube 재생목록 만들기 실패 ${response.status}: ${apiMessage(body)}`);
    id = body.id;
    created = true;
  }
  let itemId = null;
  if (!created) {
    const listed = await fetchWithRetry(`https://www.googleapis.com/youtube/v3/playlistItems?part=id&playlistId=${encodeURIComponent(id)}&videoId=${encodeURIComponent(videoId)}`, { headers: auth }, { fetchImpl });
    const listedBody = await responseJson(listed);
    if (!listed.ok) throw new Error(`YouTube 재생목록 항목 조회 실패 ${listed.status}: ${apiMessage(listedBody)}`);
    itemId = listedBody.items?.[0]?.id || null;
  }
  for (let attempt = 0; !itemId; attempt += 1) {
    const response = await fetchWithRetry('https://www.googleapis.com/youtube/v3/playlistItems?part=snippet', {
      method: 'POST',
      headers: { ...auth, 'content-type': 'application/json; charset=UTF-8' },
      body: JSON.stringify({ snippet: { playlistId: id, resourceId: { kind: 'youtube#video', videoId } } }),
    }, { fetchImpl });
    const body = await responseJson(response);
    if (response.ok) { itemId = body.id || 'added'; break; }
    if (response.status === 404 && created && attempt < retries) {
      await new Promise((resolve) => setTimeout(resolve, retryDelayMs));
      continue;
    }
    throw new Error(`YouTube 재생목록에 넣기 실패 ${response.status}: ${apiMessage(body)}`);
  }
  return { id, title: playlist.title, created, itemId, url: `https://www.youtube.com/playlist?list=${id}` };
}

// 2026-10-08 구글 인증이 같은 토큰에 무작위로 401을 돌려줬다(공개 전환, 그 아 가 업로드 시작·자막·재생목록 단계).
// 401은 요청을 받아들이지 않았다는 뜻이라 같은 요청을 잠시 뒤 다시 보내도 겹쳐 만들어지지 않는다 → YouTube API(업로드 주소 포함)의 401만 다시 묻는다.
function retryYoutube401(fetchImpl, { retries = 5, delayMs = 2000 } = {}) {
  const retrying = async (url, options) => {
    for (let attempt = 0; ; attempt += 1) {
      const response = await fetchImpl(url, options);
      if (response.status !== 401 || attempt >= retries || !/^https:\/\/www\.googleapis\.com\/(upload\/)?youtube\//.test(String(url))) return response;
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  };
  // 보낼 때마다(401 · 5xx 재시도 포함) 먼저 guard를 부르는 같은 통로.
  retrying.withGuard = (guard) => retryYoutube401(async (url, options) => { await guard(); return fetchImpl(url, options); }, { retries, delayMs });
  return retrying;
}

// 자막 언어는 파일 이름(subtitles-<언어>.srt)에서, 없으면 항목 언어. 올리기·이어 올리기(tools/유튜브이어올리기.cjs)가 같은 셈을 쓴다.
// 시작 앵커 없이 BCP-47 꼴만 읽는다: es-419 같은 숫자 지역 태그와 episode-subtitles-en.srt 같은 접두 파일명을 함께 받는다(라디오 설계 v4 §5-2).
const SUBTITLE_FILE_RE = /subtitles-([a-z]{2,3}(?:-[A-Za-z0-9]{1,8})*)\.srt$/i;
// strict가 아니면 예전 항목의 파일명(subtitles-english.srt)도 예전처럼 글자 그대로 읽는다.
function parseSubtitleLanguage(subtitlePath, { strict = false } = {}) {
  const name = path.basename(String(subtitlePath || ''));
  return (SUBTITLE_FILE_RE.exec(name) || (strict ? null : /subtitles-([a-z][a-z-]*)\.srt$/i.exec(name)))?.[1] || null;
}
function subtitleLanguage(item, subtitlePath) {
  return parseSubtitleLanguage(subtitlePath) || item.language || 'ko';
}

// ── 다국어 항목(item.localizations) 전용 보호 경로(라디오 설계 v4 §6-1) ─────────────────────────────
// localizations가 없는 기존 항목은 아래 어느 것도 부르지 않는다(업로드 순서·공개 범위·스코프 검사 불변).
const FORCE_SSL_SCOPE = 'https://www.googleapis.com/auth/youtube.force-ssl';
const hasLocalizations = (item) => !!item && item.localizations !== undefined && item.localizations !== null;
function hasForceSslScope(token) {
  return String(token?.scope || '').split(/\s+/).includes(FORCE_SSL_SCOPE);
}
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const API = 'https://www.googleapis.com/youtube/v3';

// 긴 대기 동안 액세스 토큰(수명 약 1시간)이 끊기지 않게: 45분이 지났거나 401이면 새로 받아 같은 token 객체에 덮어쓴다(다국어 경로 전용).
function youtubeTokenRefresher(credential, fetchImpl = fetch, { maxAgeMs = 45 * 60 * 1000, clock = () => Date.now() } = {}) {
  let issuedAt = clock();
  const refresh = async () => {
    const fresh = await googleAccessToken(credential, fetchImpl);
    issuedAt = clock();
    return fresh;
  };
  refresh.due = () => clock() - issuedAt >= maxAgeMs;
  return refresh;
}
async function renewToken(token, refreshToken) {
  const fresh = await refreshToken();
  const accessToken = typeof fresh === 'string' ? fresh : fresh?.accessToken;
  if (!accessToken) throw new Error('YouTube 액세스 토큰을 새로 받지 못했습니다.');
  token.accessToken = accessToken;
  if (fresh.scope) token.scope = fresh.scope;
}
async function keepTokenFresh(token, refreshToken) {
  if (refreshToken?.due?.()) await renewToken(token, refreshToken);
}
// 인증 머리를 붙여 보내고, refreshToken이 있으면 401에 한해 새 토큰으로 한 번 다시 보낸다.
async function ytFetch(url, options, token, fetchImpl, refreshToken) {
  await keepTokenFresh(token, refreshToken);
  const send = () => fetchWithRetry(url, { ...options, headers: { authorization: `Bearer ${token.accessToken}`, ...(options.headers || {}) } }, { fetchImpl });
  const response = await send();
  if (response.status !== 401 || !refreshToken) return response;
  await renewToken(token, refreshToken);
  return send();
}

async function ytJson(url, token, fetchImpl, what, { method = 'GET', body, refreshToken } = {}) {
  const headers = body !== undefined ? { 'content-type': 'application/json; charset=UTF-8' } : {};
  const response = await ytFetch(url, { method, headers, ...(body !== undefined ? { body: JSON.stringify(body) } : {}) }, token, fetchImpl, refreshToken);
  const parsed = await responseJson(response);
  if (!response.ok) throw new Error(`YouTube ${what} 실패 ${response.status}: ${apiMessage(parsed)}`);
  return parsed;
}

function normalizedLocalizations(item) {
  return Object.fromEntries(Object.keys(item.localizations || {}).sort().map((lang) => [lang, {
    title: String(item.localizations[lang]?.title || '').slice(0, 100),
    description: String(item.localizations[lang]?.description || '').slice(0, 5000),
  }]));
}

// 같은 영상의 「읽기 → 병합 → 쓰기」는 한 번에 하나만: 프로세스 안은 Promise 줄, 프로세스 사이는 임시 폴더의 파일 잠금.
const localizationQueue = new Map();
async function withVideoLock(videoId, fn) {
  const { withFileLock } = await import('../../라디오제작/lib/공용.mjs');
  const lock = path.join(os.tmpdir(), `yt-loc-${String(videoId).replace(/[^\w-]/g, '_')}.lock`);
  const run = (localizationQueue.get(videoId) || Promise.resolve()).catch(() => {})
    .then(() => withFileLock(lock, 'youtube-localizations', fn, { retryMs: 50, maxWaitMs: 2 * 60 * 1000, checkPid: true }));
  localizationQueue.set(videoId, run);
  try { return await run; } finally { if (localizationQueue.get(videoId) === run) localizationQueue.delete(videoId); }
}
// 원격 snippet·localizations를 먼저 읽고 새 언어만 병합한다. defaultLanguage가 이미 있으면 snippet을 건드리지 않는다.
const youtubeUpdateLocalizations = (videoId, ...rest) => withVideoLock(videoId, () => updateLocalizations(videoId, ...rest));
async function updateLocalizations(videoId, item, account, token, fetchImpl = fetch, { refreshToken } = {}) {
  const body = await ytJson(`${API}/videos?part=snippet,localizations&id=${encodeURIComponent(videoId)}`, token, fetchImpl, '영상 다국어 조회', { refreshToken });
  const remote = body.items?.[0];
  if (!remote) throw new Error(`YouTube 영상 ${videoId}을(를) 찾지 못해 다국어 제목·설명을 넣지 못했습니다.`);
  const wanted = normalizedLocalizations(item);
  const current = remote.localizations || {};
  const languages = Object.keys(wanted);
  const same = languages.every((lang) => current[lang]?.title === wanted[lang].title && (current[lang]?.description || '') === wanted[lang].description);
  const snippet = remote.snippet || {};
  if (same && snippet.defaultLanguage) return { changed: false, languages, part: null };
  const localizations = { ...current, ...wanted };
  if (snippet.defaultLanguage) {
    await ytJson(`${API}/videos?part=localizations`, token, fetchImpl, '영상 다국어 갱신', { method: 'PUT', body: { id: videoId, localizations }, refreshToken });
    return { changed: true, languages, part: 'localizations' };
  }
  // defaultLanguage가 비었을 때만 원격 snippet 전체를 보존해 함께 보낸다(part=snippet PUT은 빠진 값을 지운다).
  const merged = {
    title: snippet.title ?? String(item.title || '').slice(0, 100),
    description: snippet.description ?? String(item.text || '').slice(0, 5000),
    categoryId: snippet.categoryId || account?.categoryId || '22',
    defaultLanguage: item.language,
    defaultAudioLanguage: snippet.defaultAudioLanguage || item.audioLanguage || item.language,
    ...(snippet.tags !== undefined ? { tags: snippet.tags } : {}),
  };
  await ytJson(`${API}/videos?part=snippet,localizations`, token, fetchImpl, '영상 다국어 갱신', { method: 'PUT', body: { id: videoId, snippet: merged, localizations }, refreshToken });
  return { changed: true, languages, part: 'snippet,localizations' };
}

async function listCaptions(videoId, token, fetchImpl, refreshToken) {
  return (await ytJson(`${API}/captions?part=snippet&videoId=${encodeURIComponent(videoId)}`, token, fetchImpl, '자막 목록 조회', { refreshToken })).items || [];
}
async function deleteCaption(id, token, fetchImpl, refreshToken) {
  const response = await ytFetch(`${API}/captions?id=${encodeURIComponent(id)}`, { method: 'DELETE' }, token, fetchImpl, refreshToken);
  if (!response.ok && response.status !== 404) throw new Error(`YouTube 자막 ${id} 지우기 실패 ${response.status}: ${apiMessage(await responseJson(response))}`);
}
// 언어 코드는 대소문자를 가리지 않는다(en-us = en-US). 우리는 언제나 이름에 언어 코드를 넣어 올리므로 이름이 빈 트랙과 자동 생성(ASR) 트랙은 남의 것이다.
const normLang = (x) => String(x || '').trim().toLowerCase();
const sameTrack = (track, language) => normLang(track.snippet?.trackKind) !== 'asr'
  && normLang(track.snippet?.language) === normLang(language) && normLang(track.snippet?.name) === normLang(language);
const isServing = (track) => !track.snippet?.isDraft && track.snippet?.status === 'serving';
const isSyncing = (track) => !track.snippet?.isDraft && track.snippet?.status === 'syncing';

// 자막 인자는 경로나 이미 읽은 Buffer.
const srtBytes = (source) => (Buffer.isBuffer(source) ? source : fs.readFileSync(source));
// 이미 붙은 자막 트랙의 내용을 로컬 파일로 덮어쓴다(captions.update).
async function youtubeUpdateCaption(id, subtitleFile, language, token, fetchImpl = fetch, { refreshToken } = {}) {
  const { contentType, body: payload } = captionMultipart({ id, snippet: { isDraft: false } }, srtBytes(subtitleFile));
  const response = await ytFetch('https://www.googleapis.com/upload/youtube/v3/captions?part=snippet&uploadType=multipart', {
    method: 'PUT', headers: { 'content-type': contentType }, body: payload,
  }, token, fetchImpl, refreshToken);
  const body = await responseJson(response);
  if (!response.ok) throw new Error(`YouTube ${language} 자막 교체 실패 ${response.status}: ${apiMessage(body)}`);
  return { language, id: body.id || id };
}

// 자막 멱등 올리기: serving이면 건너뛰되(내용이 바뀌었으면 captions.update), syncing이면 다시 넣지 않고 기다리며,
// 초안 · failed · 시간 초과 syncing만 지우고 다시 올린다. serving 트랙은 절대 지우지 않는다. 409(captionExists)면 한 번만 처음부터 다시 본다.
async function youtubeEnsureCaption(videoId, subtitleFile, language, token, fetchImpl = fetch, { captionPoll = {}, forceUpdate = false, previousSha256 = null, expectedSha256 = null, expectedId = null, refreshToken } = {}) {
  const intervalMs = captionPoll.intervalMs ?? 15000;
  const timeoutMs = captionPoll.timeoutMs ?? 10 * 60 * 1000;
  if (!fs.existsSync(subtitleFile)) throw new Error(`${language} 자막 파일이 없습니다: ${path.basename(subtitleFile)}`);
  const buffer = fs.readFileSync(subtitleFile);
  if (!buffer.toString('utf8').trim()) throw new Error(`${language} 자막 파일이 비었습니다: ${path.basename(subtitleFile)}`);
  const localSha256 = crypto.createHash('sha256').update(buffer).digest('hex');
  // 파일은 위에서 한 번만 읽고, 검증한 그 바이트를 보낸다.
  if (expectedSha256 && localSha256 !== expectedSha256) throw new Error(`승인 뒤 자막 파일이 바뀌었습니다: ${path.basename(subtitleFile)}`);
  const needsReplace = Boolean(forceUpdate || (previousSha256 && previousSha256 !== localSha256));
  const list = async () => (await listCaptions(videoId, token, fetchImpl, refreshToken)).filter((t) => sameTrack(t, language));
  const settle = async (track, label) => {
    // 기록한 트랙이 아니면 내용을 알 수 없으므로 승인한 자막으로 덮어쓴다.
    if (!needsReplace && (!expectedId || expectedId === track.id)) return { language, id: track.id, sha256: localSha256, skipped: label };
    const updated = await youtubeUpdateCaption(track.id, buffer, language, token, fetchImpl, { refreshToken });
    return { language, id: updated.id || track.id, sha256: localSha256, updated: true };
  };
  const attempt = async (retryConflict) => {
    let tracks = await list();
    const findServing = (list) => list.find((t) => t.id === expectedId && isServing(t)) || list.find(isServing);
    const serving = findServing(tracks);
    if (serving) return settle(serving, 'serving');
    let waiting = tracks.find(isSyncing);
    let timedOut = false;
    const started = Date.now();
    while (waiting) {
      if (Date.now() - started >= timeoutMs) { timedOut = true; break; }
      await sleep(intervalMs);
      tracks = await list();
      // 기다리던 트랙이 사라졌어도 다른 실행이 새 serving 트랙을 붙였으면 그것을 쓴다.
      const ready = findServing(tracks);
      if (ready) return settle(ready, 'waited-serving');
      waiting = tracks.find((t) => t.id === waiting.id && isSyncing(t)) || tracks.find(isSyncing);
    }
    const removable = tracks.filter((t) => t.snippet?.isDraft || t.snippet?.status === 'failed' || (timedOut && isSyncing(t)));
    for (const track of removable) await deleteCaption(track.id, token, fetchImpl, refreshToken);
    try {
      const made = await youtubeUploadCaption(videoId, buffer, language, token, fetchImpl, { refreshToken });
      return { ...made, sha256: localSha256, ...(removable.length ? { replaced: removable.map((t) => t.id) } : {}) };
    } catch (error) {
      if (error.status === 409 && retryConflict) return attempt(false);
      throw error;
    }
  };
  return attempt(true);
}

// 승인한 묶음에 적힌 파일 지문(없으면 null).
const approvedSha256 = (item, file) => (item.dependencies || []).find((d) => d.path === file)?.sha256 || null;
function requiredCaptionLanguages(item) {
  return [...new Set([item.language, ...Object.keys(item.localizations || {})].filter(Boolean))].sort();
}

// 과거·임박(5분 안) 예약이면 멈출 오류를, 아니면 null을 돌려준다. 원격 상태는 알 수 없으므로 문구에서 단정하지 않는다.
function pastPublishError(publishAt, nowMs, where) {
  if (!publishAt || Date.parse(publishAt) > nowMs + 5 * 60 * 1000) return null;
  return Object.assign(new Error(`과거 또는 임박한 예약 시각(${publishAt})이라 ${where}`), { code: 'PAST_PUBLISH_AT' });
}

// 예약·공개 전환: 이미 공개된 영상은 되돌리지 않고(ALREADY_PUBLISHED), 이미 목표와 같으면 확인만 한다. PUT이 필요할 때만
// 과거·임박(5분 안) 예약을 막는다(대기 전과 PUT 직전 두 번 본다). 영상 처리와 필수 자막 serving을 확인한 뒤
// 원격 status를 새로 읽어 보존 병합하고 privacyStatus/publishAt만 바꾼다. expectedCaptionIds { <소문자 언어>: 트랙 ID }가 있으면 그 트랙이어야 한다.
// verifyReady면 목표가 비공개여도 처리·자막을 확인한다(상태는 안 바꿈). keepRemoteSchedule이면 원격 예약 시각이 계획과 다르거나
// 처음 본 예약(remotePublishAt)이 사라졌을 때 덮지 않고 멈춘다. PUT을 다시 보내야 하면 그 전에 원격 상태를 새로 읽어 그사이 바뀌었으면 멈춘다.
async function youtubeFinalizeStatus(videoId, item, account, token, fetchImpl = fetch, { now = () => Date.now(), videoPoll = {}, captionPoll = {}, expectedCaptionIds = null, refreshToken, verifyReady = false, keepRemoteSchedule = false, remotePublishAt = null, syntheticMedia = false } = {}) {
  const publishAt = item.publish?.publishAt ? new Date(item.publish.publishAt).toISOString() : null;
  const target = publishAt ? 'private' : (item.publish?.visibility || 'private');
  const stayPrivate = !publishAt && target === 'private';
  if (stayPrivate && !verifyReady) return { changed: false, state: 'private' };
  const assertFuture = () => {
    const error = pastPublishError(publishAt, Number(now()), `영상 ${videoId}의 공개 상태를 바꾸지 않았습니다. 스튜디오에서 지금 상태를 확인하고 새 예약 시각으로 다시 승인한 뒤, partial이면 node tools/유튜브이어올리기.cjs … --한도무관으로 이어 올리세요.`);
    if (error) throw error;
  };
  const state = publishAt ? 'scheduled' : target;
  // 공개 범위를 낮추는 전환(공개된 영상에 예약을 거는 것 포함)은 PUT 없이 멈춘다.
  const assertNoDowngrade = (s) => {
    const rank = { private: 0, unlisted: 1, public: 2 };
    if (publishAt ? s.privacyStatus === 'private' : !(rank[s.privacyStatus] > rank[target])) return;
    throw Object.assign(new Error(`이미 ${s.privacyStatus} 상태인 영상 ${videoId}은(는) ${publishAt ? '예약' : target}으로 되돌리지 않습니다. 기록을 맞추려면 현재 공개 상태로 다시 승인하세요`), { code: 'ALREADY_PUBLISHED' });
  };
  const alreadyTarget = (s) => !(syntheticMedia && s.containsSyntheticMedia !== true)
    && s.privacyStatus === target && (publishAt ? Date.parse(s.publishAt || '') === Date.parse(publishAt) : !s.publishAt);
  let baseline = remotePublishAt;
  const assertSchedule = (s) => {
    if (!keepRemoteSchedule || s.privacyStatus !== 'private') return;
    if (baseline && !s.publishAt) throw Object.assign(new Error(`YouTube 영상 ${videoId}의 예약(${baseline})이 원격에서 취소되어 되살리지 않고 멈춥니다. 새 예약 시각으로 다시 승인하세요.`), { code: 'REMOTE_SCHEDULE_CHANGED' });
    if (s.publishAt && Date.parse(s.publishAt) !== Date.parse(publishAt || '')) throw Object.assign(new Error(`YouTube 영상 ${videoId}의 예약 시각이 원격에서 ${s.publishAt}(으)로 바뀌어 덮어쓰지 않고 멈춥니다.`), { code: 'REMOTE_SCHEDULE_CHANGED' });
    if (s.publishAt) baseline = s.publishAt;
  };
  const shown = (s) => (s.containsSyntheticMedia !== undefined ? { containsSyntheticMedia: s.containsSyntheticMedia } : {});
  const STATUS_KEYS = ['containsSyntheticMedia', 'embeddable', 'license', 'publicStatsViewable'];
  const snapshot = (s) => JSON.stringify([s.privacyStatus, s.publishAt ? Date.parse(s.publishAt) : null, s.selfDeclaredMadeForKids ?? null, ...STATUS_KEYS.map((key) => s[key] ?? null)]);
  const readVideo = async () => {
    const video = (await ytJson(`${API}/videos?part=status,processingDetails&id=${encodeURIComponent(videoId)}`, token, fetchImpl, '영상 처리 상태 조회', { refreshToken })).items?.[0];
    if (!video) throw new Error(`YouTube 영상 ${videoId}을(를) 찾지 못했습니다(비공개 유지).`);
    const upload = video.status?.uploadStatus;
    const processing = video.processingDetails?.processingStatus;
    if (['failed', 'rejected', 'deleted'].includes(upload) || ['failed', 'terminated'].includes(processing)) {
      throw new Error(`YouTube 영상 ${videoId} 처리 실패(uploadStatus=${upload}, processingStatus=${processing}) — 비공개로 보류합니다.`);
    }
    return { status: video.status || {}, upload, processing };
  };
  const vInterval = videoPoll.intervalMs ?? 30000;
  const vTimeout = videoPoll.timeoutMs ?? 30 * 60 * 1000;
  const started = Date.now();
  for (let first = true; ; first = false) {
    const { status, upload, processing } = await readVideo();
    if (first) {
      assertNoDowngrade(status);
      assertSchedule(status);
      if (!alreadyTarget(status)) assertFuture();
    }
    if (upload === 'processed' && processing === 'succeeded') break;
    if (Date.now() - started + vInterval > vTimeout) throw new Error(`YouTube 영상 ${videoId} 처리 대기 시간 초과(uploadStatus=${upload}, processingStatus=${processing}) — 비공개로 보류합니다.`);
    await sleep(vInterval);
  }
  const required = requiredCaptionLanguages(item);
  const expected = new Map(Object.entries(expectedCaptionIds || {}).map(([lang, id]) => [normLang(lang), id]));
  const isExpected = (track, lang) => sameTrack(track, lang) && (!expected.get(normLang(lang)) || expected.get(normLang(lang)) === track.id);
  const cInterval = captionPoll.intervalMs ?? 15000;
  const cTimeout = captionPoll.timeoutMs ?? 10 * 60 * 1000;
  const cStarted = Date.now();
  for (;;) {
    const tracks = await listCaptions(videoId, token, fetchImpl, refreshToken);
    const missing = required.filter((lang) => !tracks.some((t) => isExpected(t, lang) && t.snippet.isDraft === false && t.snippet.status === 'serving'));
    if (!missing.length) break;
    if (tracks.some((t) => t.snippet?.status === 'failed' && missing.some((lang) => isExpected(t, lang)))) throw new Error(`YouTube 필수 자막 처리 실패(${missing.join(', ')}) — 비공개로 보류합니다.`);
    if (Date.now() - cStarted + cInterval > cTimeout) throw new Error(`YouTube 필수 자막이 아직 serving이 아닙니다(${missing.join(', ')}) — 비공개로 보류합니다.`);
    await sleep(cInterval);
  }
  // 기다리는 동안 운영자가 바꾼 값을 되돌리지 않도록 PUT 직전에 원격 상태를 다시 읽는다.
  const { status: s, upload, processing } = await readVideo();
  if (upload !== 'processed' || processing !== 'succeeded') throw new Error(`YouTube 영상 ${videoId} 처리 상태가 바뀌었습니다(uploadStatus=${upload}, processingStatus=${processing}) — 비공개로 보류합니다.`);
  assertNoDowngrade(s);
  if (stayPrivate) return { changed: false, state: 'private', ...shown(s) };
  assertSchedule(s);
  if (alreadyTarget(s)) return { changed: false, state, ...shown(s) };
  const status = { privacyStatus: target, ...(publishAt ? { publishAt } : {}), selfDeclaredMadeForKids: s.selfDeclaredMadeForKids ?? Boolean(account?.madeForKids) };
  for (const key of STATUS_KEYS) if (s[key] !== undefined) status[key] = s[key];
  if (syntheticMedia) status.containsSyntheticMedia = true;
  // PUT을 보낼 때마다(토큰 갱신 · 401 · 5xx 재전송 포함) 바로 앞에서 예약 시각을 다시 보고,
  // 두 번째부터는 그사이 원격이 바뀌지 않았는지도 새로 읽어 본다. 한 번 막히면 안쪽 재시도도 계속 막힌다.
  let sent = 0, blocked = null;
  const guard = async () => {
    if (blocked) throw blocked;
    try {
      assertFuture();
      if (sent > 0) {
        const latest = (await readVideo()).status;
        // 앞서 보낸 PUT이 응답만 잃고 이미 적용된 경우
        if (alreadyTarget(latest)) throw Object.assign(new Error('이미 적용됨'), { code: 'STATUS_APPLIED', status: latest });
        assertNoDowngrade(latest);
        assertSchedule(latest);
        if (snapshot(latest) !== snapshot(s)) throw Object.assign(new Error(`YouTube 영상 ${videoId}의 원격 상태가 그사이 바뀌어 다시 보내지 않고 멈춥니다.`), { code: 'REMOTE_STATUS_CHANGED' });
        assertFuture();
      }
    } catch (error) { blocked = error; throw error; }
    sent += 1;
  };
  const guarded = fetchImpl.withGuard ? fetchImpl.withGuard(guard) : async (url, options) => { await guard(); return fetchImpl(url, options); };
  try {
    await ytJson(`${API}/videos?part=status`, token, guarded, '영상 공개 상태 전환', { method: 'PUT', body: { id: videoId, status }, refreshToken });
  } catch (error) {
    if (error.code !== 'STATUS_APPLIED') throw error;
    return { changed: true, state, ...shown(error.status) };
  }
  return { changed: true, state, ...shown(status) };
}

async function youtubeSetThumbnail(videoId, thumbnailFile, token, fetchImpl = fetch) {
  const response = await fetchWithRetry(`https://www.googleapis.com/upload/youtube/v3/thumbnails/set?videoId=${encodeURIComponent(videoId)}&uploadType=media`, {
    method: 'POST',
    headers: { authorization: `Bearer ${token.accessToken}`, 'content-type': mimeFor(thumbnailFile) },
    body: fs.readFileSync(thumbnailFile),
  }, { fetchImpl });
  const body = await responseJson(response);
  if (!response.ok) throw new Error(`YouTube 썸네일 업로드 실패 ${response.status}: ${apiMessage(body)}`);
  return true;
}

function captionMultipart(metadata, media) {
  const boundary = `synk-${crypto.randomBytes(12).toString('hex')}`;
  const metadataPart = Buffer.from(`--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(metadata)}\r\n`);
  const mediaHead = Buffer.from(`--${boundary}\r\nContent-Type: application/x-subrip\r\n\r\n`);
  const tail = Buffer.from(`\r\n--${boundary}--\r\n`);
  return { contentType: `multipart/related; boundary=${boundary}`, body: Buffer.concat([metadataPart, mediaHead, media, tail]) };
}

async function youtubeUploadCaption(videoId, subtitleFile, language, token, fetchImpl = fetch, { refreshToken } = {}) {
  const { contentType, body: payload } = captionMultipart({ snippet: { videoId, language, name: language, isDraft: false } }, srtBytes(subtitleFile));
  const response = await ytFetch('https://www.googleapis.com/upload/youtube/v3/captions?part=snippet&uploadType=multipart', {
    method: 'POST', headers: { 'content-type': contentType }, body: payload,
  }, token, fetchImpl, refreshToken);
  const body = await responseJson(response);
  if (!response.ok) throw Object.assign(new Error(`YouTube ${language} 자막 업로드 실패 ${response.status}: ${apiMessage(body)}`), { status: response.status });
  return { language, id: body.id || null };
}

async function youtubeUpload(item, account, credential, options = {}) {
  const fetchImpl = retryYoutube401(options.fetchImpl || fetch, options.retry401);
  const { token, channel } = await youtubeChannel(credential, fetchImpl);
  if (!matchesYoutubeAccount(channel, account)) throw new Error(`${item.id}: YouTube 인증 채널이 다릅니다.`);
  const multilingual = hasLocalizations(item);
  const refreshToken = multilingual ? youtubeTokenRefresher(credential, fetchImpl, options.tokenRefresh) : undefined;
  if (multilingual && !hasForceSslScope(token)) {
    throw new Error(`${item.id}: 다국어 항목은 ${FORCE_SSL_SCOPE} 권한이 필요합니다(지금 토큰 범위: ${token.scope || '없음'}). 영상을 올리기 전에 멈춥니다 — node tools/sns-발행.js --연결로 다시 인증하세요.`);
  }
  const past = multilingual && pastPublishError(item.publish?.publishAt, Number((options.now || Date.now)()), '영상을 올리지 않았습니다. 새 예약 시각으로 다시 승인한 뒤 발행하세요.');
  if (past) throw past;
  const file = resolveRepoPath(item.video);
  const size = fs.statSync(file).size;
  const mime = mimeFor(file);
  const visibility = item.publish?.publishAt ? 'private' : (item.publish?.visibility || 'private');
  const metadata = multilingual ? {
    // 다국어 항목은 언제나 비공개로 먼저 올리고(publishAt 없음), 처리·자막 확인 뒤 youtubeFinalizeStatus가 전환한다.
    snippet: {
      title: item.title.slice(0, 100),
      description: item.text.slice(0, 5000),
      categoryId: account.categoryId || '22',
      defaultLanguage: item.language,
      defaultAudioLanguage: item.audioLanguage || item.language,
      ...(Array.isArray(item.tags) && item.tags.length ? { tags: item.tags } : {}),
    },
    status: {
      privacyStatus: 'private',
      selfDeclaredMadeForKids: Boolean(account.madeForKids),
      ...(item.containsSyntheticMedia === true ? { containsSyntheticMedia: true } : {}),
    },
  } : {
    snippet: {
      title: item.title.slice(0, 100),
      description: item.text.slice(0, 5000),
      categoryId: account.categoryId || '22',
      defaultLanguage: item.language || undefined,
      defaultAudioLanguage: item.audioLanguage || undefined,
      // 라디오 쇼츠(radio-short)만 태그를 함께 보낸다. 다른 비다국어 항목의 요청은 그대로다.
      ...(item.format === 'radio-short' && Array.isArray(item.tags) && item.tags.length ? { tags: item.tags } : {}),
    },
    status: {
      privacyStatus: visibility,
      selfDeclaredMadeForKids: Boolean(account.madeForKids),
      ...(item.publish?.publishAt ? { publishAt: new Date(item.publish.publishAt).toISOString() } : {}),
      ...(item.format === 'radio-short' && item.containsSyntheticMedia === true ? { containsSyntheticMedia: true } : {}),
    },
  };
  const start = await fetchWithRetry(`https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status&notifySubscribers=${item.publish?.notifySubscribers ? 'true' : 'false'}`, {
    method: 'POST',
    headers: {
      authorization: `Bearer ${token.accessToken}`,
      'content-type': 'application/json; charset=UTF-8',
      'x-upload-content-length': String(size),
      'x-upload-content-type': mime,
    },
    body: JSON.stringify(metadata),
  }, { fetchImpl });
  if (!start.ok) {
    const body = await responseJson(start);
    throw new Error(`YouTube 업로드 시작 실패 ${start.status}: ${apiMessage(body)}`);
  }
  const uploadUrl = start.headers.get('location');
  if (!uploadUrl) throw new Error('YouTube 재개 가능 업로드 URL이 없습니다.');

  const chunkSize = 8 * 1024 * 1024;
  const fd = fs.openSync(file, 'r');
  let offset = 0;
  let video;
  try {
    while (offset < size) {
      const length = Math.min(chunkSize, size - offset);
      const buffer = Buffer.allocUnsafe(length);
      fs.readSync(fd, buffer, 0, length, offset);
      const end = offset + length - 1;
      await keepTokenFresh(token, refreshToken);
      const response = await fetchWithRetry(uploadUrl, {
        method: 'PUT',
        headers: {
          authorization: `Bearer ${token.accessToken}`,
          'content-type': mime,
          'content-length': String(length),
          'content-range': `bytes ${offset}-${end}/${size}`,
        },
        body: buffer,
      }, { fetchImpl });
      if (response.status === 308) {
        const range = response.headers.get('range');
        const match = range && range.match(/(\d+)-(\d+)$/);
        offset = match ? Number(match[2]) + 1 : end + 1;
        continue;
      }
      const body = await responseJson(response);
      if (!response.ok) throw new Error(`YouTube 영상 업로드 실패 ${response.status}: ${apiMessage(body)}`);
      video = body;
      offset = size;
    }
  } finally {
    fs.closeSync(fd);
  }
  if (!video?.id) throw new Error('YouTube가 영상 ID를 돌려주지 않았습니다.');

  const partial = { state: 'partial', id: video.id, url: `https://www.youtube.com/watch?v=${video.id}`, thumbnail: null, captions: [], ...(item.playlist ? { playlist: null } : {}),
    ...(multilingual ? { localizations: null, finalized: false, publish: item.publish } : {}) };
  const snapshot = () => ({ ...partial, captions: [...partial.captions] });
  const checkpoint = async () => { await options.onProgress?.(snapshot()); };
  try {
    // Persist the remote ID before any request that can fail after video creation.
    await checkpoint();
    if (item.thumbnail) {
      await keepTokenFresh(token, refreshToken);
      await youtubeSetThumbnail(video.id, resolveRepoPath(item.thumbnail), token, fetchImpl);
      partial.thumbnail = true;
      await checkpoint();
    }

    if (multilingual) {
      partial.localizations = (await youtubeUpdateLocalizations(video.id, item, account, token, fetchImpl, { refreshToken })).languages;
      await checkpoint();
    }
    for (const subtitlePath of item.subtitles || []) {
      const language = subtitleLanguage(item, subtitlePath);
      partial.captions.push(multilingual
        ? await youtubeEnsureCaption(video.id, resolveRepoPath(subtitlePath), language, token, fetchImpl, { captionPoll: options.captionPoll, refreshToken, expectedSha256: approvedSha256(item, subtitlePath) })
        : await youtubeUploadCaption(video.id, resolveRepoPath(subtitlePath), language, token, fetchImpl));
      await checkpoint();
    }
    if (item.playlist?.title) {
      await keepTokenFresh(token, refreshToken);
      partial.playlist = await youtubeAddToPlaylist(video.id, item.playlist, token, fetchImpl, options.playlistRetry);
      await checkpoint();
    }
    if (multilingual) {
      const finalized = await youtubeFinalizeStatus(video.id, item, account, token, fetchImpl, {
        now: options.now, videoPoll: options.videoPoll, captionPoll: options.captionPoll, refreshToken, verifyReady: true,
        expectedCaptionIds: Object.fromEntries(partial.captions.filter((c) => c.id).map((c) => [normLang(c.language), c.id])),
      });
      partial.finalized = true;
      return { ...snapshot(), state: finalized.state };
    }
    return { ...snapshot(), state: item.publish?.publishAt ? 'scheduled' : visibility };
  } catch (error) {
    error.partialResult = snapshot();
    error.message += ` (기존 YouTube 영상 ${video.id}; 새로 업로드하지 말고 기존 영상 확인 필요)`;
    throw error;
  }
}

async function check(account, credential, fetchImpl) {
    const { token, channel } = await youtubeChannel(credential, fetchImpl);
    return {
      state: matchesYoutubeAccount(channel, account) ? 'connected' : 'wrong-account',
      detail: channel.snippet?.title || channel.id,
      channelId: channel.id,
      handle: channel.snippet?.customUrl || null,
      scopes: String(token.scope).split(/\s+/).filter(Boolean),
    };
  
}
return { fields: fields.youtube, check, publish: youtubeUpload, googleAccessToken, youtubeChannel, matchesYoutubeAccount, youtubeAddToPlaylist, retryYoutube401, subtitleLanguage, parseSubtitleLanguage, SUBTITLE_FILE_RE, FORCE_SSL_SCOPE, hasForceSslScope, hasLocalizations, requiredCaptionLanguages, approvedSha256, youtubeUpdateLocalizations, youtubeTokenRefresher, normLang, youtubeUpdateCaption, youtubeEnsureCaption, youtubeFinalizeStatus, youtubeSetThumbnail, youtubeUploadCaption, youtubeUpload };
};
