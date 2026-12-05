'use strict';
// YouTube 다국어 발행(라디오 설계 v4 §6-1) — 가짜 YouTube 응답으로만 돈다. 실제 자격 보관소·네트워크·업로드 없음.
//   localizations가 없는 기존 항목은 해시·업로드 순서·공개 범위가 그대로이고, 있는 항목만 스코프 선검사 · 비공개 선업로드 ·
//   원격 병합 · 자막 멱등 · 처리 완료 확인 뒤 status 보존 전환을 거친다.

const { test, afterEach, mock } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const childProcess = require('node:child_process');

mock.method(childProcess, 'spawnSync', () => { throw new Error('시험에서 자격 보관소를 읽으면 안 됨'); });
mock.method(globalThis, 'fetch', async () => { throw new Error('시험에서 실제 네트워크를 부르면 안 됨'); });
const P = require('../tools/lib/sns-publisher.js');
const R = require('../tools/유튜브이어올리기.cjs');

const FORCE = 'https://www.googleapis.com/auth/youtube.force-ssl';
const CREDENTIAL = { clientId: 'fixture-client', clientSecret: 'fixture-secret', refreshToken: 'fixture-refresh', channelId: 'golden-channel' };
const readCredentialImpl = () => CREDENTIAL;
const ACCOUNT = { brand: 'TEST', platform: 'youtube', handle: '@golden', publisher: 'direct', expectedChannelId: 'golden-channel', categoryId: '27', madeForKids: false };
const QUOTA = 'The request cannot be completed because you have exceeded your quota.';
const FAST = { videoPoll: { intervalMs: 1, timeoutMs: 2000 }, captionPoll: { intervalMs: 1, timeoutMs: 2000 } };
const NOW = Date.now();
const inMs = (ms) => new Date(NOW + ms).toISOString();
const MIN = 60 * 1000, DAY = 86400e3;
const FUTURE = inMs(7 * DAY);
const sha256 = (x) => require('node:crypto').createHash('sha256').update(x).digest('hex');
const json = (body, status = 200, headers = {}) => new Response(JSON.stringify(body), { status, headers });
const quiet = { log: () => {} };

// 발행기는 저장소 안의 파일만 받는다 → 저장소 tmp 아래에 실행마다 다른 폴더를 만들고 끝나면 그 폴더만 지운다(GA2).
const temporary = [];
afterEach(() => { for (const dir of temporary.splice(0)) fs.rmSync(dir, { recursive: true, force: true }); });

const CHAPTERS_KO = '이번 주 AI 토론 라디오\n\n00:00 1부 금주의 AI 브리핑\n07:12 2부 산업 충격 토론\n21:40 3부 정책 비교 토론\n36:05 4부 내일의 액션';
const CHAPTERS_EN = 'This week on AI debate radio\n\n00:00 Part 1 Briefing\n07:12 Part 2 Industry debate\n21:40 Part 3 Policy debate\n36:05 Part 4 Actions';

function fixture({ id = '01-golden-youtube', manuscript = {}, files = ['video.mp4', 'subtitles-ko.srt', 'subtitles-en.srt'] } = {}) {
  fs.mkdirSync(path.join(P.REPO_ROOT, 'tmp'), { recursive: true });
  const dir = fs.mkdtempSync(path.join(P.REPO_ROOT, 'tmp', 'sns-multilang-test-'));
  temporary.push(dir);
  const folder = path.join(dir, id);
  fs.mkdirSync(folder, { recursive: true });
  const accountsFile = path.join(dir, 'accounts.json');
  fs.writeFileSync(accountsFile, JSON.stringify({ accounts: { 'golden-youtube': ACCOUNT }, policy: { allowUnreviewedPublicPublishing: false } }));
  fs.writeFileSync(path.join(folder, '원고.json'), JSON.stringify({ id, platform: 'youtube', account: '@golden', title: '고정 제목', caption: '고정 본문', language: 'ko', ...manuscript }));
  for (const f of files) fs.writeFileSync(path.join(folder, f), 'golden-' + f);
  const planFile = path.join(dir, 'plan.json');
  const plan = P.buildPlan({ root: dir, accountsFile, outputFile: planFile });
  return { dir, folder, id, accountsFile, planFile, plan, item: plan.items[0] };
}

const multiManuscript = (extra = {}) => ({
  caption: CHAPTERS_KO, audioLanguage: 'ko',
  localizations: { en: { title: 'AI debate radio #1', description: CHAPTERS_EN } },
  autoDubPolicy: { targetLanguages: ['en'], manualReviewFirstEpisodes: 5 }, ...extra,
});

// 상태를 가진 가짜 YouTube. 부른 주소·방법·본문을 모두 적는다.
function fakeYoutube({
  scope = `${FORCE} https://www.googleapis.com/auth/youtube.upload`,
  remoteSnippet = { title: '원격 제목', description: '원격 설명', tags: ['ai', 'radio'], categoryId: '27', defaultLanguage: 'ko', defaultAudioLanguage: 'ko', channelId: 'golden-channel' },
  remoteLocalizations = { ja: { title: '日本語タイトル', description: '説明' } },
  processing = [{ u: 'processed', p: 'succeeded' }],
  tracks = [],
  onList = null,
  onInsert = null,
  failThumb = false, failPlaylist = false,
  insertStatus = 'serving',
  remoteStatus = { privacyStatus: 'private', selfDeclaredMadeForKids: false, containsSyntheticMedia: true, embeddable: false, license: 'creativeCommon', publicStatsViewable: false },
} = {}) {
  const calls = [];
  let lists = 0, polls = 0, captionSeq = 0;
  const state = { snippet: { ...remoteSnippet }, localizations: { ...remoteLocalizations }, tracks: tracks.map((t) => ({ ...t })), status: { ...remoteStatus } };
  const view = (t) => ({ id: t.id, snippet: { language: t.language, name: t.name ?? t.language, trackKind: t.trackKind ?? 'standard', isDraft: !!t.isDraft, status: t.status } });
  const fetchImpl = async (url, options = {}) => {
    const method = options.method || 'GET';
    const body = typeof options.body === 'string' ? JSON.parse(options.body) : options.body;
    calls.push({ url, method, body });
    if (url === 'https://oauth2.googleapis.com/token') return json({ access_token: 'mock-access', scope });
    if (url.includes('/youtube/v3/channels?')) return json({ items: [{ id: 'golden-channel', snippet: { title: 'Golden' } }] });
    if (url.includes('/upload/youtube/v3/videos?')) return new Response('', { status: 200, headers: { location: 'https://upload.invalid/session' } });
    if (url === 'https://upload.invalid/session') return json({ id: 'vid-1' }, 201);
    if (url.includes('/thumbnails/set')) return failThumb ? json({ error: { message: 'thumb' } }, 400) : json({});
    if (url.includes('/youtube/v3/playlists?')) return json({ items: [{ id: 'pl', snippet: { title: '목록' }, status: { privacyStatus: 'public' } }] });
    if (url.includes('/youtube/v3/playlistItems?')) return failPlaylist ? json({ error: { message: 'playlist' } }, 400) : json(method === 'POST' ? { id: 'pi' } : { items: [] });
    if (method === 'GET' && url.includes('/youtube/v3/videos?part=snippet,localizations')) return json({ items: [{ id: 'vid-1', snippet: state.snippet, localizations: state.localizations }] });
    if (method === 'PUT' && url.includes('/youtube/v3/videos?') && body.id !== 'vid-1') return json({ error: { message: 'id missing' } }, 400);
    if (method === 'PUT' && /\/youtube\/v3\/videos\?part=(snippet,)?localizations$/.test(url)) {
      if (body.snippet) state.snippet = body.snippet;
      state.localizations = body.localizations;
      return json({ id: 'vid-1' });
    }
    if (method === 'GET' && url.includes('/youtube/v3/videos?part=status&id=')) return json({ items: [{ id: 'vid-1', status: state.status }] });
    if (method === 'GET' && url.includes('/youtube/v3/videos?part=status,snippet')) return json({ items: [{ id: 'vid-1', status: state.status, snippet: { channelId: 'golden-channel', title: '고정 제목' } }] });
    if (method === 'GET' && url.includes('/youtube/v3/videos?part=status,processingDetails')) {
      const step = processing[Math.min(polls, processing.length - 1)]; polls += 1;
      return json({ items: [{ id: 'vid-1', status: { ...state.status, uploadStatus: step.u }, processingDetails: { processingStatus: step.p } }] });
    }
    if (method === 'PUT' && url.endsWith('/youtube/v3/videos?part=status')) { state.status = { ...body.status }; return json({ id: 'vid-1' }); }
    if (method === 'GET' && url.includes('/youtube/v3/captions?part=snippet&videoId=')) {
      lists += 1;
      if (onList) onList(lists, state.tracks);
      return json({ items: state.tracks.map(view) });
    }
    if (method === 'POST' && url.includes('/upload/youtube/v3/captions')) {
      const meta = JSON.parse(/\{"snippet".*\}/.exec(Buffer.from(options.body).toString('utf8'))[0]).snippet;
      const raw = Buffer.from(options.body).toString('utf8');
      if (meta.videoId !== 'vid-1' || !raw.includes('golden-subtitles-' + meta.language)) return json({ error: { message: 'bad caption' } }, 400); // GA2
      if (onInsert) onInsert(meta, state.tracks);
      if (state.tracks.some((t) => t.language === meta.language && (t.name ?? t.language) === meta.name)) return json({ error: { message: 'captionExists' } }, 409);
      captionSeq += 1;
      const track = { id: `cap-${meta.language}-${captionSeq}`, language: meta.language, name: meta.name, isDraft: meta.isDraft, status: insertStatus };
      state.tracks.push(track);
      return json({ id: track.id });
    }
    if (method === 'PUT' && url.includes('/upload/youtube/v3/captions')) {
      const raw = Buffer.from(options.body).toString('utf8');
      const meta = JSON.parse(/\{"id".*\}/.exec(raw)[0]);
      const track = state.tracks.find((t) => t.id === meta.id);
      if (!track) return json({ error: { message: 'not found' } }, 404);
      track.content = raw; track.isDraft = meta.snippet.isDraft;
      return json({ id: meta.id });
    }
    if (method === 'DELETE' && url.includes('/youtube/v3/captions?id=')) {
      const id = decodeURIComponent(url.split('id=')[1]);
      state.tracks = state.tracks.filter((t) => t.id !== id);
      return new Response(null, { status: 204 });
    }
    throw new Error(`예상 밖 요청 ${method} ${url}`);
  };
  return { calls, fetchImpl, state };
}
const token = (scope = FORCE) => ({ accessToken: 'mock-access', scope });
const short = (c) => `${c.method} ${c.url.replace('https://www.googleapis.com', '').replace(/\?.*/, (q) => q.split('&')[0])}`;

// ── 공용 파서 · 계획 조립 ───────────────────────────────────────────────

test('자막 파일명 공용 파서: 접두 파일명 · es-419 숫자 지역 태그 · 기존 꼴을 모두 읽는다', () => {
  const item = { language: 'ko' };
  assert.equal(P.subtitleLanguage(item, 'docs/x/episode-subtitles-en.srt'), 'en');
  assert.equal(P.subtitleLanguage(item, 'subtitles-es-419.srt'), 'es-419');
  assert.equal(P.subtitleLanguage(item, 'subtitles-zh-Hant.srt'), 'zh-Hant');
  assert.equal(P.subtitleLanguage(item, 'C:\\a\\subtitles-mn.srt'), 'mn');
  assert.equal(P.subtitleLanguage(item, 'captions.srt'), 'ko');
  // GC9 · CC4: 한 글자 하위 태그와 예전 이름은 예전처럼 읽고, 다국어 검사만 엄격하다
  for (const [f, lang] of [['episode-subtitles-en-x-synk.srt', 'en-x-synk'], ['subtitles-english.srt', 'english'], ['subtitles-korean-long.srt', 'korean-long']]) assert.equal(P.subtitleLanguage(item, f), lang);
  assert.equal(P.parseSubtitleLanguage('subtitles-english.srt', { strict: true }), null);
  assert.equal(P.parseSubtitleLanguage('subtitles-en-x-synk.srt', { strict: true }), 'en-x-synk');
  assert.equal(P.parseSubtitleLanguage('subtitles-ja.srt'), 'ja');
});

test('buildPlan: localizations는 키가 있을 때만 싣고, 없거나 비면 키 자체를 만들지 않는다', () => {
  const multi = fixture({ manuscript: multiManuscript(), files: ['video.mp4', 'subtitles-ko.srt', 'subtitles-en.srt', 'subtitles-es-419.srt'] }).item;
  assert.deepEqual(multi.localizations, { en: { title: 'AI debate radio #1', description: CHAPTERS_EN } });
  assert.deepEqual(multi.subtitles.map((f) => path.basename(f)).sort(), ['subtitles-en.srt', 'subtitles-es-419.srt', 'subtitles-ko.srt']);
  assert.deepEqual(multi.errors, []);
  assert.equal('localizations' in fixture().item, false);
  assert.equal('localizations' in fixture({ manuscript: { localizations: null } }).item, false);
  // GB7 · CB9: 꼴이 틀린 값은 조용히 버리지 않고 검사에서 막는다
  for (const bad of [{}, [], 'en', ['en'], 3, '', false]) {
    const { item } = fixture({ manuscript: { localizations: bad } });
    assert.equal('localizations' in item, true, JSON.stringify(bad));
    assert.ok(item.errors.includes('localizations는 언어별 { title, description } 객체여야 함'), JSON.stringify(bad));
  }
});

test('localizations가 없는 기존 항목의 contentHash·publicationHash·항목 키는 수정 전(HEAD)과 1바이트도 같다', () => {
  // 고정값은 다국어 기능이 들어오기 전 커밋의 tools/lib/sns-publisher.js로 같은 묶음을 계산한 결과다(커밋이 달라도 그 파일은 같다).
  // 해시에 상대 경로가 들어가므로 시스템 임시 폴더에 저장소 모양을 만들어 같은 경로로 잰다. 작업본의 tmp는 건드리지 않는다.
  const sandbox = fs.mkdtempSync(path.join(os.tmpdir(), 'sns-multilang-golden-'));
  temporary.push(sandbox);
  fs.cpSync(path.join(P.REPO_ROOT, 'tools', 'lib'), path.join(sandbox, 'tools', 'lib'), { recursive: true, filter: (src) => fs.statSync(src).isDirectory() ? ['lib', 'sns-adapters'].includes(path.basename(src)) : /.(c?js|json)$/.test(src) && (/^sns-/.test(path.basename(src)) || path.basename(path.dirname(src)) === 'sns-adapters') });
  const G = require(path.join(sandbox, 'tools', 'lib', 'sns-publisher.js'));
  // CA2: 원고에 새 칸 이름이 우연히 있어도 같은 결과여야 한다
  for (const [extra, contentHash, publicationHash] of [
    [{}, '6a5c66cb5c26a3bb3930276917bf88801fedae01b7c9604eb9681c53fa605514', '6db486b52f5e503b1c737ecee9c2723edb78e8368169049f676893dbe92fb91b'],
    [{ containsSyntheticMedia: true, durationSec: 2400, tags: ['a'], draft: true, draftReasons: ['x'], chaptersRequired: false }, 'fa7fd3f3e978f3cee5b20e033cc0194afbfcf6fbe85e5ec1236842d1cca8232e', 'f18a7fa5c13029b05f41e49becd82bb99b44babe7c51fac502d163ccce4aaf1d'],
  ]) {
  const id = '01-golden-youtube', dir = path.join(sandbox, 'tmp', 'sns-multilang-golden'), folder = path.join(dir, id), accountsFile = path.join(dir, 'accounts.json');
  fs.mkdirSync(folder, { recursive: true });
  fs.writeFileSync(accountsFile, JSON.stringify({ accounts: { 'golden-youtube': ACCOUNT }, policy: { allowUnreviewedPublicPublishing: false } }));
  fs.writeFileSync(path.join(folder, '원고.json'), JSON.stringify({ id, platform: 'youtube', account: '@golden', title: '고정 제목', caption: '고정 본문', language: 'ko', ...extra }));
  for (const f of ['video.mp4', 'subtitles-ko.srt', 'subtitles-en.srt', 'subtitles-es-419.srt'].slice(0, Object.keys(extra).length ? 4 : 3)) fs.writeFileSync(path.join(folder, f), 'golden-' + f);
  const item = G.buildPlan({ root: dir, accountsFile }).items[0];
  assert.equal(item.contentHash, contentHash);
  assert.equal(G.publicationHash(item, ACCOUNT, { channelId: 'golden-channel' }), publicationHash);
  assert.deepEqual(Object.keys(item), ['id', 'accountKey', 'brand', 'platform', 'platformName', 'account', 'format', 'language', 'title', 'text', 'alt', 'link', 'folder', 'video', 'images', 'thumbnail', 'document', 'subtitles', 'dependencies', 'contentHash', 'publisher', 'connection', 'publish', 'approval', 'errors']);
  }
});

test('다국어 항목의 해시는 번역 제목·설명이 바뀌면 달라지고, 언어 키 순서에는 흔들리지 않는다', () => {
  const { item } = fixture({ manuscript: multiManuscript({ localizations: { ja: { title: 'ja', description: '' }, en: { title: 'en', description: '' } } }), files: ['video.mp4', 'subtitles-ko.srt', 'subtitles-en.srt', 'subtitles-ja.srt'] });
  const h = P.publicationHash(item, ACCOUNT);
  const reordered = { ...item, localizations: { en: item.localizations.en, ja: item.localizations.ja } };
  assert.equal(P.publicationHash(reordered, ACCOUNT), h);
  // GA3: 설명만 바꿔도 다시 승인받아야 한다
  assert.notEqual(P.publicationHash({ ...item, localizations: { ...item.localizations, en: { ...item.localizations.en, description: '바뀐 설명' } } }, ACCOUNT), h);
  assert.notEqual(P.publicationHash({ ...item, localizations: { ...item.localizations, en: { title: 'changed', description: '' } } }, ACCOUNT), h);
  const { localizations, ...without } = item;
  assert.notEqual(P.publicationHash(without, ACCOUNT), h);
});

// ── validateItem ───────────────────────────────────────────────────────

test('validateItem: 다국어 항목의 모든 오류를 하드 오류로 낸다', () => {
  const { item } = fixture({ manuscript: multiManuscript() });
  assert.deepEqual(P.validateItem(item), []);
  const errs = (patch) => P.validateItem({ ...item, ...patch });
  assert.ok(errs({ platform: 'telegram', images: [], dependencies: [] }).includes('다국어 제목·설명(localizations)은 YouTube만 지원'));
  assert.ok(errs({ language: '' }).includes('다국어 항목에 기본 언어(language)가 없음'));
  assert.ok(errs({ localizations: { English: { title: 't', description: '' } } }).includes('다국어 언어 코드가 아님: English'));
  assert.ok(errs({ localizations: { en: { title: '  ', description: '' } } }).includes('en 제목 없음'));
  assert.ok(errs({ localizations: { en: { title: 'x'.repeat(101), description: '' } } }).includes('en 제목이 100자 초과'));
  assert.ok(errs({ localizations: { en: { title: 't', description: 3 } } }).includes('en 설명이 문자열이 아님'));
  assert.ok(errs({ localizations: { en: { title: 't', description: 'x'.repeat(5001) } } }).includes('en 설명이 5000자 초과'));
  assert.ok(errs({ localizations: [] }).includes('localizations는 언어별 { title, description } 객체여야 함'));
  const dir = path.dirname(item.subtitles[0]);
  assert.ok(errs({ subtitles: [...item.subtitles, `${dir}/captions-fr.srt`] }).includes('자막 파일명이 subtitles-<언어>.srt 꼴이 아님: captions-fr.srt'));
  assert.ok(errs({ subtitles: [...item.subtitles, `${dir}/episode-subtitles-en.srt`] }).includes('자막 언어 중복: en'));
  assert.ok(errs({ subtitles: [item.subtitles.find((f) => f.endsWith('ko.srt'))] }).includes('필수 자막 없음: subtitles-en.srt'));
  assert.ok(errs({ localizations: { ...item.localizations, ja: { title: 'ja', description: '' } } }).includes('필수 자막 없음: subtitles-ja.srt'));
});

test('validateItem: 설명란 챕터는 00:00 시작 · 3개 이상 · 오름차순 · 구간 10초 이상만 통과한다', () => {
  const { item } = fixture({ manuscript: multiManuscript() });
  const en = (description) => P.validateItem({ ...item, localizations: { en: { title: 't', description } } });
  assert.deepEqual(en('no chapters here'), ['en 설명 챕터가 3개 미만(0개)'], '다른 언어에 챕터가 있으면 이 언어에도 있어야 한다');
  assert.deepEqual(en(CHAPTERS_EN), []);
  assert.equal(P.validateItem({ ...item, text: '챕터 없음', localizations: { en: { title: 't', description: 'none' } } }).length, 2, 'GC8: 다국어는 기본으로 필요');
  assert.equal(P.validateItem({ ...item, text: '챕터 없음', chaptersRequired: false, localizations: { en: { title: 't', description: 'none' } } }).length, 2, 'GA15: 끌 수 없다');
  assert.equal(P.validateItem({ ...item, text: '챕터 없음', format: 'radio-longform', localizations: { en: { title: 't', description: 'none' } } }).length, 2, '라디오 롱폼은 언제나 필요');
  // GB8: 전체 길이를 알면 마지막 장도 10초 이상이어야 한다(GC18과 같은 셈)
  const late = '00:00 a\n20:00 b\n39:55 c';
  assert.deepEqual(P.chapterErrors(late, 'x', { totalDurationSec: 2410 }), []);
  assert.deepEqual(P.chapterErrors(late, 'x', { totalDurationSec: 2400 }), ['x 마지막 챕터 구간이 10초 미만']);
  assert.ok(P.chapterErrors(late, 'x', { totalDurationSec: 2000 }).includes('x 마지막 챕터 시각이 전체 길이를 넘음'));
  assert.ok(P.validateItem({ ...item, durationSec: 36 * 60 + 10 }).includes('en 설명 마지막 챕터 구간이 10초 미만'));
  assert.ok(en('00:05 a\n01:00 b\n02:00 c').includes('en 설명 챕터 첫 항목이 00:00이 아님'));
  assert.ok(en('00:00 a\n01:00 b').includes('en 설명 챕터가 3개 미만(2개)'));
  assert.ok(en('00:00 a\n02:00 b\n01:00 c').includes('en 설명 챕터가 오름차순이 아님(3번째)'));
  assert.ok(en('00:00 a\n00:05 b\n01:00 c').includes('en 설명 챕터 구간이 10초 미만(1번째)'));
  assert.deepEqual(en('00:00 a\n59:50 b\n1:02:00 c'), []);
  assert.ok(P.validateItem({ ...item, text: '00:00 a\n00:30 b' }).includes('ko 본문 챕터가 3개 미만(2개)'));
  // 다국어가 아닌 기존 항목은 챕터 검사를 하지 않는다(기존 결과 불변)
  const { localizations, ...plain } = item;
  assert.deepEqual(P.validateItem({ ...plain, text: '00:05 a' }), []);
});

// ── 업로드 경로 ────────────────────────────────────────────────────────

test('기존 항목(localizations 없음)은 force-ssl 없이도 예전 순서·공개 범위 그대로 올린다', async () => {
  const { item } = fixture();
  const yt = fakeYoutube({ scope: 'https://www.googleapis.com/auth/youtube.upload' });
  const scheduled = { ...item, publish: { visibility: 'private', publishAt: FUTURE, notifySubscribers: false } };
  const result = await P.youtubeUpload(scheduled, ACCOUNT, CREDENTIAL, { fetchImpl: yt.fetchImpl });
  assert.deepEqual(yt.calls.map(short), [
    'POST https://oauth2.googleapis.com/token', 'GET /youtube/v3/channels?part=id,snippet',
    'POST /upload/youtube/v3/videos?uploadType=resumable', 'PUT https://upload.invalid/session',
    'POST /upload/youtube/v3/captions?part=snippet', 'POST /upload/youtube/v3/captions?part=snippet',
  ]);
  const insert = yt.calls[2].body;
  assert.deepEqual(insert.status, { privacyStatus: 'private', selfDeclaredMadeForKids: false, publishAt: FUTURE });
  assert.equal('defaultAudioLanguage' in insert.snippet, false);
  assert.equal(result.state, 'scheduled');
  assert.equal('localizations' in result, false);
  assert.equal('finalized' in result, false);
});

test('다국어 항목은 force-ssl 스코프가 없으면 영상 업로드 전에 멈춘다', async () => {
  const { item } = fixture({ manuscript: multiManuscript() });
  const yt = fakeYoutube({ scope: 'https://www.googleapis.com/auth/youtube.upload' });
  await assert.rejects(P.youtubeUpload(item, ACCOUNT, CREDENTIAL, { fetchImpl: yt.fetchImpl, ...FAST }), /youtube\.force-ssl 권한이 필요/);
  assert.equal(yt.calls.some((c) => c.url.includes('/upload/youtube/v3/videos')), false);
  assert.equal(P.hasForceSslScope(token(`openid ${FORCE}`)), true);
  assert.equal(P.hasForceSslScope(token('https://www.googleapis.com/auth/youtube')), false);
});

test('다국어 항목: 비공개 선업로드 → 원격 병합 → 자막 → 처리·자막 확인 → status 보존 병합 예약 전환', async () => {
  const { item } = fixture({ manuscript: multiManuscript() });
  const yt = fakeYoutube({ processing: [{ u: 'uploaded', p: 'processing' }, { u: 'uploaded', p: 'processing' }, { u: 'processed', p: 'succeeded' }] });
  const scheduled = { ...item, publish: { visibility: 'private', publishAt: FUTURE, notifySubscribers: false } };
  const progress = [];
  const result = await P.youtubeUpload(scheduled, ACCOUNT, CREDENTIAL, { fetchImpl: yt.fetchImpl, now: () => NOW, onProgress: (p) => progress.push(p), ...FAST });

  const insert = yt.calls.find((c) => c.url.includes('/upload/youtube/v3/videos?')).body;
  assert.deepEqual(insert.status, { privacyStatus: 'private', selfDeclaredMadeForKids: false });
  assert.equal(insert.snippet.defaultLanguage, 'ko');
  assert.equal(insert.snippet.defaultAudioLanguage, 'ko');
  assert.equal(progress[0].id, 'vid-1', '영상 ID를 먼저 체크포인트');
  assert.equal(progress[0].finalized, false);

  const put = yt.calls.filter((c) => c.method === 'PUT' && c.url.includes('/youtube/v3/videos?part='));
  assert.deepEqual(put.map((c) => c.url.split('?')[1]), ['part=localizations', 'part=status']);
  assert.equal('snippet' in put[0].body, false, 'defaultLanguage가 있으면 snippet을 건드리지 않는다');
  assert.deepEqual(put[0].body.localizations, { ja: { title: '日本語タイトル', description: '説明' }, en: { title: 'AI debate radio #1', description: CHAPTERS_EN } });
  assert.deepEqual(put[1].body.status, { privacyStatus: 'private', publishAt: FUTURE, selfDeclaredMadeForKids: false, containsSyntheticMedia: true, embeddable: false, license: 'creativeCommon', publicStatsViewable: false });

  const order = yt.calls.map(short).filter((s) => !s.includes('oauth2') && !s.includes('channels'));
  const at = (prefix) => order.findIndex((s) => s.startsWith(prefix));
  assert.ok(at('POST /upload/youtube/v3/videos') < at('GET /youtube/v3/videos?part=snippet,localizations'));
  assert.ok(at('PUT /youtube/v3/videos?part=localizations') < at('POST /upload/youtube/v3/captions'));
  assert.equal(yt.calls.filter((c) => c.url.includes('part=status,processingDetails')).length, 4, '처리 중이면 기다렸다 다시 보고, PUT 직전에 한 번 더 읽는다');
  // GA4: 처리 성공 조회 → 필수 자막 조회 → 다시 읽기 → status PUT 순서
  const idx = (test) => yt.calls.map((c, i) => (test(c) ? i : -1)).filter((i) => i >= 0);
  const polls = idx((c) => c.url.includes('part=status,processingDetails'));
  const lists = idx((c) => c.method === 'GET' && c.url.includes('/captions?part=snippet'));
  const statusPut = idx((c) => c.method === 'PUT' && c.url.endsWith('part=status'));
  assert.equal(statusPut.length, 1);
  assert.ok(polls[2] < lists[lists.length - 1], '영상 처리가 끝난 뒤 자막을 확인한다');
  assert.ok(lists[lists.length - 1] < polls[3] && polls[3] < statusPut[0], '자막 확인 뒤 다시 읽고 바꾼다');
  assert.equal(result.state, 'scheduled');
  assert.equal(result.finalized, true);
  assert.deepEqual(result.localizations, ['en']);
  assert.deepEqual(result.captions.map((c) => c.language).sort(), ['en', 'ko']);
});

test('원격 defaultLanguage가 비었을 때만 원격 snippet 전체를 보존해 snippet,localizations로 보낸다', async () => {
  const { item } = fixture({ manuscript: multiManuscript() });
  const yt = fakeYoutube({ remoteSnippet: { title: '원격 제목', description: '원격 설명', tags: ['ai'], categoryId: '28' }, remoteLocalizations: {} });
  const out = await P.youtubeUpdateLocalizations('vid-1', item, ACCOUNT, token(), yt.fetchImpl);
  assert.equal(out.part, 'snippet,localizations');
  const put = yt.calls.find((c) => c.method === 'PUT');
  assert.match(put.url, /part=snippet,localizations$/);
  assert.deepEqual(put.body.snippet, { title: '원격 제목', description: '원격 설명', categoryId: '28', defaultLanguage: 'ko', defaultAudioLanguage: 'ko', tags: ['ai'] });
  // 이미 같은 값이면 다시 쓰지 않는다(재개 멱등)
  const again = await P.youtubeUpdateLocalizations('vid-1', item, ACCOUNT, token(), yt.fetchImpl);
  assert.equal(again.changed, false);
  assert.equal(yt.calls.filter((c) => c.method === 'PUT').length, 1);
});

// ── 자막 멱등 ─────────────────────────────────────────────────────────

const srt = (f) => path.join(f.folder, 'subtitles-en.srt');

test('자막: 같은 (언어, 이름) serving 트랙이 있으면 건너뛴다', async () => {
  const f = fixture({ manuscript: multiManuscript() });
  const yt = fakeYoutube({ tracks: [{ id: 'cap-en-old', language: 'en', status: 'serving' }] });
  const out = await P.youtubeEnsureCaption('vid-1', srt(f), 'en', token(), yt.fetchImpl, FAST);
  assert.deepEqual(out, { language: 'en', id: 'cap-en-old', sha256: sha256('golden-subtitles-en.srt'), skipped: 'serving' });
  assert.equal(yt.calls.some((c) => c.method !== 'GET'), false);
});

test('자막: syncing이면 다시 넣지 않고(409 방지) serving까지 기다린다', async () => {
  const f = fixture({ manuscript: multiManuscript() });
  const yt = fakeYoutube({ tracks: [{ id: 'cap-en-old', language: 'en', status: 'syncing' }], onList: (n, tracks) => { if (n >= 3) tracks[0].status = 'serving'; } });
  const out = await P.youtubeEnsureCaption('vid-1', srt(f), 'en', token(), yt.fetchImpl, FAST);
  assert.equal(out.skipped, 'waited-serving');
  assert.equal(yt.calls.filter((c) => c.url.includes('/upload/youtube/v3/captions')).length, 0);
  assert.equal(yt.calls.filter((c) => c.method === 'DELETE').length, 0);
});

test('자막: syncing 시간 초과 · 초안 · failed는 지운 뒤 한 번만 다시 올린다', async () => {
  const f = fixture({ manuscript: multiManuscript() });
  for (const track of [{ status: 'syncing' }, { status: 'serving', isDraft: true }, { status: 'failed' }]) {
    const yt = fakeYoutube({ tracks: [{ id: 'cap-en-old', language: 'en', ...track }, { id: 'cap-ko', language: 'ko', status: 'serving' }] });
    const out = await P.youtubeEnsureCaption('vid-1', srt(f), 'en', token(), yt.fetchImpl, { captionPoll: { intervalMs: 1, timeoutMs: 5 } });
    assert.deepEqual(yt.calls.filter((c) => c.method !== 'GET').map((c) => c.method), ['DELETE', 'POST'], JSON.stringify(track));
    assert.match(yt.calls.find((c) => c.method === 'DELETE').url, /id=cap-en-old$/);
    assert.deepEqual(out.replaced, ['cap-en-old']);
    assert.deepEqual(yt.state.tracks.map((t) => t.id).sort(), ['cap-en-1', 'cap-ko'], 'ko 트랙은 그대로');
  }
});

// ── 최종 전환 ─────────────────────────────────────────────────────────

test('과거·임박(5분 안) publishAt은 영상을 올리기 전에 막고, 올리는 사이 임박해지면 status를 바꾸지 않고 partial로 남긴다', async () => {
  const { item } = fixture({ manuscript: multiManuscript() });
  const yt = fakeYoutube();
  const soon = { ...item, publish: { visibility: 'private', publishAt: inMs(4 * MIN) } };
  const error = await P.youtubeUpload(soon, ACCOUNT, CREDENTIAL, { fetchImpl: yt.fetchImpl, now: () => NOW, ...FAST }).catch((e) => e);
  assert.match(error.message, /과거 또는 임박한 예약 시각/);
  assert.equal(error.code, 'PAST_PUBLISH_AT');
  assert.equal('partialResult' in error, false, '올린 영상이 없으니 다시 발행할 수 있다');
  assert.equal(yt.calls.some((c) => c.url.includes('/upload/')), false);
  let clock = NOW;
  const during = fakeYoutube();
  const late = await P.youtubeUpload({ ...soon, publish: { ...soon.publish, publishAt: inMs(6 * MIN) } }, ACCOUNT, CREDENTIAL, {
    fetchImpl: during.fetchImpl, now: () => clock, onProgress: () => { clock = NOW + 2 * MIN; }, ...FAST,
  }).catch((e) => e);
  assert.equal(late.code, 'PAST_PUBLISH_AT');
  assert.equal(late.partialResult.finalized, false);
  assert.match(late.message, /--한도무관/);
  assert.equal(during.calls.some((c) => c.method === 'PUT' && c.url.endsWith('part=status')), false);
  assert.equal(during.state.status.privacyStatus, 'private');
  await assert.rejects(P.youtubeFinalizeStatus('vid-1', { ...soon, publish: { publishAt: inMs(-DAY) } }, ACCOUNT, token(), yt.fetchImpl, { now: () => NOW, ...FAST }), /과거 또는 임박/);
});

test('영상 처리 실패·시간 초과 · 필수 자막 미완이면 비공개 유지 후 오류로 멈춘다', async () => {
  const { item } = fixture({ manuscript: multiManuscript() });
  const pub = { ...item, publish: { visibility: 'public', publishAt: null } };
  const ready = [{ id: 'k', language: 'ko', status: 'serving' }, { id: 'e', language: 'en', status: 'serving' }];
  for (const [processing, re] of [
    [[{ u: 'uploaded', p: 'processing' }, { u: 'failed', p: 'failed' }], /처리 실패/],
    [[{ u: 'rejected', p: 'succeeded' }], /처리 실패/],
    [[{ u: 'processed', p: 'terminated' }], /처리 실패/],
    [[{ u: 'uploaded', p: 'processing' }], /시간 초과/],
  ]) {
    const yt = fakeYoutube({ processing, tracks: ready });
    await assert.rejects(P.youtubeFinalizeStatus('vid-1', pub, ACCOUNT, token(), yt.fetchImpl, { now: () => NOW, videoPoll: { intervalMs: 1, timeoutMs: 200 } }), re);
    assert.equal(yt.calls.some((c) => c.method === 'PUT'), false);
  }
  const yt = fakeYoutube({ tracks: [ready[0], { id: 'e', language: 'en', status: 'syncing' }] });
  await assert.rejects(P.youtubeFinalizeStatus('vid-1', pub, ACCOUNT, token(), yt.fetchImpl, { now: () => NOW, captionPoll: { intervalMs: 1, timeoutMs: 50 } }), /serving이 아닙니다\(en\)/);
  assert.equal(yt.calls.some((c) => c.method === 'PUT'), false);
  // 목표가 private(예약 없음)이면 조회조차 하지 않는다
  const quietYt = fakeYoutube();
  assert.deepEqual(await P.youtubeFinalizeStatus('vid-1', item, ACCOUNT, token(), quietYt.fetchImpl), { changed: false, state: 'private' });
  assert.equal(quietYt.calls.length, 0);
});

test('GA5 · GB1 · CB2: 기다리는 동안 예약이 임박해지면 PUT을 보내지 않는다', async () => {
  const { item } = fixture({ manuscript: multiManuscript() });
  let clock = NOW;
  const yt = fakeYoutube({ tracks: [{ id: 'k', language: 'ko', status: 'serving' }, { id: 'e', language: 'en', status: 'serving' }], onList: () => { clock = NOW + 2 * MIN; } });
  const soon = { ...item, publish: { visibility: 'private', publishAt: inMs(6 * MIN) } };
  await assert.rejects(P.youtubeFinalizeStatus('vid-1', soon, ACCOUNT, token(), yt.fetchImpl, { now: () => clock, ...FAST }), (e) => e.code === 'PAST_PUBLISH_AT');
  assert.ok(yt.calls.some((c) => c.url.includes('part=status,processingDetails')), '대기 전 검사는 지났다');
  assert.equal(yt.calls.some((c) => c.method === 'PUT'), false);
});

const READY = () => [{ id: 'k', language: 'ko', status: 'serving' }, { id: 'e', language: 'en', status: 'serving' }];
const publicItem = () => ({ ...fixture({ manuscript: multiManuscript() }).item, publish: { visibility: 'public', publishAt: null } });

test('CA2: 즉시 공개 성공 — public으로 바꾸고 publishAt은 싣지 않으며 나머지 값은 지킨다', async () => {
  const yt = fakeYoutube({ tracks: READY() });
  const out = await P.youtubeFinalizeStatus('vid-1', publicItem(), ACCOUNT, token(), yt.fetchImpl, { now: () => NOW, ...FAST });
  assert.deepEqual({ changed: out.changed, state: out.state }, { changed: true, state: 'public' });
  const put = yt.calls.find((c) => c.method === 'PUT');
  assert.deepEqual(put.body, { id: 'vid-1', status: { privacyStatus: 'public', selfDeclaredMadeForKids: false, containsSyntheticMedia: true, embeddable: false, license: 'creativeCommon', publicStatsViewable: false } });
});

test('GB5: 자막을 기다리는 동안 운영자가 바꾼 값을 최종 PUT이 되돌리지 않는다', async () => {
  const yt = fakeYoutube({ tracks: READY(), remoteStatus: { privacyStatus: 'private', embeddable: true }, onList: () => { yt.state.status.embeddable = false; } });
  await P.youtubeFinalizeStatus('vid-1', publicItem(), ACCOUNT, token(), yt.fetchImpl, { now: () => NOW, ...FAST });
  assert.equal(yt.calls.find((c) => c.method === 'PUT').body.status.embeddable, false);
  const gone = fakeYoutube({ tracks: READY(), processing: [{ u: 'processed', p: 'succeeded' }, { u: 'deleted', p: 'succeeded' }] });
  await assert.rejects(P.youtubeFinalizeStatus('vid-1', publicItem(), ACCOUNT, token(), gone.fetchImpl, { now: () => NOW, ...FAST }), /처리 실패/);
  assert.equal(gone.calls.some((c) => c.method === 'PUT'), false);
});

test('GB3 · GB6 · CB11: 이름이나 ID가 다른 serving 트랙으로는 통과하지 않고, 빈 이름 트랙과 자동 생성(ASR) 트랙은 무시한다', async () => {
  const poll = { now: () => NOW, captionPoll: { intervalMs: 1, timeoutMs: 30 } };
  for (const tracks of [
    [READY()[0], { id: 'old', language: 'en', name: 'Manual-old', status: 'serving' }, { id: 'e', language: 'en', status: 'syncing' }],
    [READY()[0], { id: 'other', language: 'en', status: 'serving' }],
  ]) {
    const yt = fakeYoutube({ tracks });
    await assert.rejects(P.youtubeFinalizeStatus('vid-1', publicItem(), ACCOUNT, token(), yt.fetchImpl, { ...poll, expectedCaptionIds: { ko: 'k', en: 'e' } }), /serving이 아닙니다\(en\)/);
    assert.equal(yt.calls.some((c) => c.method === 'PUT'), false);
  }
  const item = { ...publicItem(), localizations: { 'en-us': { title: 't', description: CHAPTERS_EN } } };
  const yt = fakeYoutube({ tracks: [READY()[0], { id: 'e', language: 'en-US', status: 'serving' }] });
  assert.equal((await P.youtubeFinalizeStatus('vid-1', item, ACCOUNT, token(), yt.fetchImpl, { ...poll, expectedCaptionIds: { 'EN-us': 'e' } })).state, 'public');
  const f = fixture({ manuscript: multiManuscript() });
  const again = fakeYoutube({ tracks: [{ id: 'e', language: 'en-US', status: 'serving' }] });
  assert.equal((await P.youtubeEnsureCaption('vid-1', srt(f), 'en-us', token(), again.fetchImpl, FAST)).skipped, 'serving');
  // CA1 · CC1 · GC5: 남의 트랙(빈 이름 · ASR)은 있어도 새로 올리고, 초안이어도 지우지 않는다
  for (const other of [{ name: '' }, { name: '', trackKind: 'ASR' }, { trackKind: 'asr' }, { name: '', isDraft: true }]) {
    const theirs = { id: 'theirs', language: 'en', status: 'serving', ...other };
    const up = fakeYoutube({ tracks: [theirs] });
    if (other.trackKind !== 'asr') assert.equal((await P.youtubeEnsureCaption('vid-1', srt(f), 'en', token(), up.fetchImpl, FAST)).id, 'cap-en-1');
    assert.equal(up.calls.some((c) => c.method === 'DELETE'), false);
    const fin = fakeYoutube({ tracks: [READY()[0], theirs] });
    await assert.rejects(P.youtubeFinalizeStatus('vid-1', publicItem(), ACCOUNT, token(), fin.fetchImpl, poll), /serving이 아닙니다\(en\)/);
  }
});

test('GB2: 기다리던 syncing이 사라지고 새 serving이 붙었으면 그것을 쓰고 지우지 않는다', async () => {
  const f = fixture({ manuscript: multiManuscript() });
  const make = () => fakeYoutube({ tracks: [{ id: 'old', language: 'en', status: 'syncing' }], onList: (n, tracks) => { if (n === 2) tracks.splice(0, 1, { id: 'new', language: 'en', status: 'serving' }); } });
  const yt = make();
  const out = await P.youtubeEnsureCaption('vid-1', srt(f), 'en', token(), yt.fetchImpl, FAST);
  assert.deepEqual([out.id, out.skipped], ['new', 'waited-serving']);
  assert.equal(yt.calls.some((c) => c.method !== 'GET'), false);
  const replace = make();
  assert.deepEqual([(await P.youtubeEnsureCaption('vid-1', srt(f), 'en', token(), replace.fetchImpl, { ...FAST, forceUpdate: true })).updated, replace.calls.filter((c) => c.method !== 'GET').map((c) => c.method)], [true, ['PUT']]);
});

test('GB4: 고친 자막은 captions.update로 바꾸고, 없는 파일과 빈 파일은 건너뛰지 않고 멈춘다', async () => {
  const f = fixture({ manuscript: multiManuscript() });
  const yt = fakeYoutube({ tracks: [{ id: 'cap', language: 'en', status: 'serving' }] });
  const same = await P.youtubeEnsureCaption('vid-1', srt(f), 'en', token(), yt.fetchImpl, { ...FAST, previousSha256: sha256('golden-subtitles-en.srt') });
  assert.equal(same.skipped, 'serving');
  const out = await P.youtubeEnsureCaption('vid-1', srt(f), 'en', token(), yt.fetchImpl, { ...FAST, previousSha256: sha256('옛 자막') });
  assert.deepEqual(out, { language: 'en', id: 'cap', sha256: sha256('golden-subtitles-en.srt'), updated: true });
  assert.match(yt.state.tracks[0].content, /golden-subtitles-en\.srt/);
  await assert.rejects(P.youtubeEnsureCaption('vid-1', path.join(f.folder, '없음.srt'), 'en', token(), yt.fetchImpl, FAST), /자막 파일이 없습니다/);
  fs.writeFileSync(srt(f), ' \n');
  await assert.rejects(P.youtubeEnsureCaption('vid-1', srt(f), 'en', token(), yt.fetchImpl, FAST), /비었습니다/);
});

test('GA6: 목록 조회 직후 다른 실행이 올려 409가 나면 한 번 다시 보고 멱등하게 끝낸다', async () => {
  const f = fixture({ manuscript: multiManuscript() });
  const yt = fakeYoutube({ onInsert: (meta, tracks) => { if (!tracks.length) tracks.push({ id: 'theirs', language: meta.language, status: 'serving' }); } });
  const out = await P.youtubeEnsureCaption('vid-1', srt(f), 'en', token(), yt.fetchImpl, FAST);
  assert.deepEqual([out.id, out.skipped], ['theirs', 'serving']);
  assert.equal(yt.calls.filter((c) => c.method === 'POST').length, 1);
  // 계속 409면 끝없이 돌지 않고 멈춘다
  const hidden = fakeYoutube({ onInsert: (meta, tracks) => { tracks.push({ id: 'x', language: meta.language, name: meta.name, status: 'unknown' }); } });
  await assert.rejects(P.youtubeEnsureCaption('vid-1', srt(f), 'en', token(), hidden.fetchImpl, FAST), /409/);
  assert.equal(hidden.calls.filter((c) => c.method === 'POST').length, 2);
});

test('CB15: 대기 중 401이 나거나 45분이 지나면 토큰을 새로 받아 이어 간다', async () => {
  const yt = fakeYoutube({ tracks: READY() });
  let refreshed = 0;
  const guarded = async (url, options) => (options.headers.authorization === 'Bearer fresh' ? yt.fetchImpl(url, options) : json({ error: { message: 'expired' } }, 401));
  const out = await P.youtubeFinalizeStatus('vid-1', publicItem(), ACCOUNT, token(), guarded, { now: () => NOW, ...FAST, refreshToken: async () => { refreshed += 1; return { accessToken: 'fresh' }; } });
  assert.deepEqual([out.state, refreshed], ['public', 1]);
  let clock = 0;
  const refresher = P.youtubeTokenRefresher(CREDENTIAL, yt.fetchImpl, { clock: () => clock });
  assert.equal(refresher.due(), false);
  clock = 45 * MIN;
  assert.equal(refresher.due(), true);
  assert.equal((await refresher()).accessToken, 'mock-access');
  assert.equal(refresher.due(), false);
});

test('CB12: 다국어 업로드도 AI 합성 표시와 태그를 처음부터 싣는다', async () => {
  const { item } = fixture({ manuscript: multiManuscript({ containsSyntheticMedia: true, tags: ['ai', 'radio'], durationSec: 2400 }) });
  assert.deepEqual([item.containsSyntheticMedia, item.durationSec, item.tags], [true, 2400, ['ai', 'radio']]);
  const yt = fakeYoutube();
  await P.youtubeUpload(item, ACCOUNT, CREDENTIAL, { fetchImpl: yt.fetchImpl, now: () => NOW, ...FAST });
  const insert = yt.calls.find((c) => c.url.includes('/upload/youtube/v3/videos?')).body;
  assert.equal(insert.status.containsSyntheticMedia, true);
  assert.deepEqual(insert.snippet.tags, ['ai', 'radio']);
});

test('라디오 쇼츠(radio-short): 원고의 accountKey로 계정을 찾고, 다국어 없이 태그 · AI 합성 표시 · 영어 자막만 비공개로 올린다', async () => {
  const shortManuscript = (extra = {}) => ({ accountKey: 'golden-youtube', format: 'radio-short', caption: '쇼츠 설명', audioLanguage: 'ko', tags: ['Shorts', 'SYNK브리핑', 'AI'],
    containsSyntheticMedia: true, durationSec: 45.2, ...extra });
  const f = fixture({ id: '02-golden-youtube-hl1', manuscript: shortManuscript(), files: ['video.mp4', 'subtitles-en.srt'] });
  const { item } = f;
  assert.deepEqual([item.id, item.accountKey, item.format, item.tags, item.containsSyntheticMedia, item.durationSec, 'localizations' in item], ['02-golden-youtube-hl1', 'golden-youtube', 'radio-short', ['Shorts', 'SYNK브리핑', 'AI'], true, 45.2, false]);
  assert.deepEqual(item.errors, [], '쇼츠는 다국어 챕터 검사를 받지 않는다');
  assert.ok(P.validateItem({ ...item, durationSec: 61 }).includes('쇼츠 길이가 60초를 넘습니다'));
  assert.deepEqual(P.validateItem({ ...item, durationSec: 60 }), []);
  // 승인 해시: 쇼츠 태그 · 합성 표시가 바뀌면 다시 승인해야 한다
  const base = P.publicationHash(item, ACCOUNT, { channelId: 'golden-channel' });
  assert.notEqual(P.publicationHash({ ...item, tags: ['Shorts'] }, ACCOUNT, { channelId: 'golden-channel' }), base);
  assert.notEqual(P.publicationHash({ ...item, containsSyntheticMedia: false }, ACCOUNT, { channelId: 'golden-channel' }), base);
  const yt = fakeYoutube({ scope: 'https://www.googleapis.com/auth/youtube.upload' });
  const result = await P.youtubeUpload(item, ACCOUNT, CREDENTIAL, { fetchImpl: yt.fetchImpl });
  assert.deepEqual(yt.calls.map(short), [
    'POST https://oauth2.googleapis.com/token', 'GET /youtube/v3/channels?part=id,snippet',
    'POST /upload/youtube/v3/videos?uploadType=resumable', 'PUT https://upload.invalid/session',
    'POST /upload/youtube/v3/captions?part=snippet',
  ], '영어 자막 하나만, 썸네일 · 번역 없이');
  const insert = yt.calls[2].body;
  assert.deepEqual(insert.status, { privacyStatus: 'private', selfDeclaredMadeForKids: false, containsSyntheticMedia: true });
  assert.deepEqual(insert.snippet.tags, ['Shorts', 'SYNK브리핑', 'AI']);
  assert.deepEqual([insert.snippet.defaultLanguage, insert.snippet.defaultAudioLanguage], ['ko', 'ko']);
  assert.equal(result.state, 'private');
  // 쇼츠가 아닌 기존 비다국어 항목은 태그 · 합성 표시가 원고에 있어도 보내지 않는다(예전 요청 그대로)
  const plain = fixture({ manuscript: { tags: ['x'], containsSyntheticMedia: true } });
  assert.equal('tags' in plain.item, false);
  const yt2 = fakeYoutube({ scope: 'https://www.googleapis.com/auth/youtube.upload' });
  await P.youtubeUpload(plain.item, ACCOUNT, CREDENTIAL, { fetchImpl: yt2.fetchImpl });
  const insert2 = yt2.calls[2].body;
  assert.deepEqual(insert2.status, { privacyStatus: 'private', selfDeclaredMadeForKids: false });
  assert.equal('tags' in insert2.snippet, false);
  // accountKey가 없으면 예전처럼 묶음 이름에서 계정을 읽는다(02-golden-youtube-hl1 → 없는 계정)
  assert.throws(() => fixture({ id: '02-golden-youtube-hl1', manuscript: shortManuscript({ accountKey: undefined }), files: ['video.mp4'] }), /golden-youtube-hl1 계정이/);
});

test('CB10: 초안 묶음(draft: true)은 비공개만 되고 공개·예약은 검사와 공개 전환 모두에서 막힌다', async () => {
  const f = fixture({ manuscript: multiManuscript({ draft: true, draftReasons: ['fact_mismatch'] }) });
  const { item } = f;
  assert.equal(item.draft, true);
  assert.deepEqual(item.draftReasons, ['fact_mismatch']);
  assert.deepEqual(P.validateItem(item), []);
  const msg = '초안 묶음(draft: true)은 비공개(private)만 허용됩니다';
  for (const publish of [{ visibility: 'public', publishAt: null }, { visibility: 'unlisted' }, { visibility: 'private', publishAt: FUTURE }]) assert.ok(P.validateItem({ ...item, publish }).includes(msg), JSON.stringify(publish));
  const { draft, draftReasons, ...normal } = item;
  assert.notEqual(P.publicationHash(item, ACCOUNT), P.publicationHash(normal, ACCOUNT));
  P.writeJsonAtomic(P.resultFileFor(f.planFile), { items: { [f.id]: { state: 'private', id: 'vid-1' } } });
  const yt = fakeYoutube();
  await assert.rejects(P.youtubeMakePublic(f.planFile, f.id, '시험', { accountsFile: f.accountsFile, fetchImpl: yt.fetchImpl, readCredentialImpl }), /초안 묶음/);
  assert.equal(yt.calls.length, 0);
});

// ── 이어 올리기 ───────────────────────────────────────────────────────

function partialMulti() {
  const f = fixture({ manuscript: multiManuscript() });
  const plan = P.readJson(f.planFile);
  plan.items[0].publish.publishAt = FUTURE;
  P.writeJsonAtomic(f.planFile, plan);
  P.approvePlan(f.planFile, [f.id], '격리 fixture 승인', { readCredentialImpl, accountsFile: f.accountsFile });
  const approved = P.readJson(f.planFile).items[0];
  P.writeJsonAtomic(P.resultFileFor(f.planFile), { items: { [f.id]: {
    contentHash: approved.contentHash, publicationHash: approved.approval.publicationHash, startedAt: inMs(-2 * DAY),
    state: 'partial', id: 'vid-1', url: 'https://www.youtube.com/watch?v=vid-1', thumbnail: null,
    captions: [{ language: 'ko', id: 'cap-ko' }], localizations: null, finalized: false, failedAt: inMs(-2 * DAY), error: QUOTA,
  } } });
  return { ...f, item: approved };
}

test('이어 올리기: 기존 항목의 missingParts는 예전 세 칸 그대로다', () => {
  const { item } = fixture();
  assert.deepEqual(Object.keys(R.missingParts(item, { captions: [] })), ['thumbnail', 'captions', 'playlist']);
  assert.deepEqual(R.expectedPrivacy(item), ['private']);
});

test('이어 올리기: 다국어 partial은 localizations 병합 · 자막 멱등 · 처리 확인 뒤 예약 전환까지 채운다', async () => {
  const f = partialMulti();
  const missing = R.missingParts(f.item, P.readJson(P.resultFileFor(f.planFile)).items[f.id]);
  assert.equal(missing.localizations, true);
  assert.equal(missing.finalize, true);
  assert.deepEqual(missing.captions.map((c) => c.language), ['en']);
  assert.ok(R.unitsFor(missing) > R.unitsFor({ ...missing, localizations: false, finalize: false }));
  const yt = fakeYoutube({ tracks: [{ id: 'cap-ko', language: 'ko', status: 'serving' }] });
  const { item } = await R.resumeItem(f.planFile, f.id, '한도 걸린 다국어 partial 채우기', {
    accountsFile: f.accountsFile, fetchImpl: yt.fetchImpl, readCredentialImpl, now: () => new Date(NOW), retry401: { retries: 0 }, ...FAST, ...quiet,
  });
  assert.equal(yt.calls.filter((c) => c.url.includes('/upload/youtube/v3/videos')).length, 0, '영상은 다시 올리지 않는다');
  assert.deepEqual(yt.calls.filter((c) => c.url.includes('/upload/youtube/v3/captions')).length, 1, '빠진 en 하나만');
  assert.deepEqual(yt.calls.filter((c) => c.method === 'PUT').map((c) => c.url.split('?')[1]), ['part=localizations', 'part=status']);
  assert.equal(yt.state.status.publishAt, FUTURE);
  assert.equal(yt.state.status.containsSyntheticMedia, true);
  assert.equal(item.state, 'scheduled');
  assert.deepEqual(item.localizations, ['en']);
  assert.equal(item.finalized, true);
  assert.deepEqual(item.recovery.filled.localizations, ['en']);
  assert.equal(item.recovery.filled.finalized, true);
});

test('이어 올리기: 다국어 partial도 force-ssl이 없으면 손대지 않고 멈춘다', async () => {
  const f = partialMulti();
  const yt = fakeYoutube({ scope: 'https://www.googleapis.com/auth/youtube.upload' });
  await assert.rejects(R.resumeItem(f.planFile, f.id, '스코프 시험', {
    accountsFile: f.accountsFile, fetchImpl: yt.fetchImpl, readCredentialImpl, now: () => new Date(NOW), retry401: { retries: 0 }, ...FAST, ...quiet,
  }), /force-ssl 권한이 필요/);
  assert.equal(yt.calls.some((c) => c.method !== 'GET' && !c.url.includes('oauth2')), false);
});

test('GB4 · CC11: 올린 뒤 고친 자막은 다시 채우고, 같은 언어 기록은 겹치지 않게 바꿔 끼운다', async () => {
  const f = partialMulti();
  const resultFile = P.resultFileFor(f.planFile);
  const result = P.readJson(resultFile);
  result.items[f.id].captions = [{ language: 'KO', id: 'cap-ko', sha256: sha256('옛 자막') }, { language: 'en', id: 'cap-en' }];
  P.writeJsonAtomic(resultFile, result);
  const missing = R.missingParts(f.item, result.items[f.id]).captions;
  assert.deepEqual(missing.map((c) => [c.language, c.forceUpdate, c.previousSha256]), [['ko', true, sha256('옛 자막')]]);
  const yt = fakeYoutube({ tracks: [{ id: 'cap-ko', language: 'ko', status: 'serving' }, { id: 'cap-en', language: 'en', status: 'serving' }] });
  const { item } = await R.resumeItem(f.planFile, f.id, '고친 자막', { accountsFile: f.accountsFile, fetchImpl: yt.fetchImpl, readCredentialImpl, now: () => new Date(NOW), retry401: { retries: 0 }, ...FAST, ...quiet });
  assert.deepEqual(item.captions.map((c) => [c.language, c.id]).sort(), [['en', 'cap-en'], ['ko', 'cap-ko']]);
  assert.equal(yt.calls.filter((c) => c.method === 'PUT' && c.url.includes('/upload/youtube/v3/captions')).length, 1);
  assert.deepEqual(R.missingParts(f.item, item).captions, []);
});

test('CC11: 최종 상태가 기대와 다르면 전환 완료로 적지 않고 partial로 남긴다', async () => {
  const f = partialMulti();
  const yt = fakeYoutube({ tracks: [{ id: 'cap-ko', language: 'ko', status: 'serving' }] });
  const original = P.youtubeFinalizeStatus;
  P.youtubeFinalizeStatus = async () => ({ changed: false, state: 'private' });
  try {
    await assert.rejects(R.resumeItem(f.planFile, f.id, '상태 어긋남', { accountsFile: f.accountsFile, fetchImpl: yt.fetchImpl, readCredentialImpl, now: () => new Date(NOW), retry401: { retries: 0 }, ...FAST, ...quiet }), /전환 완료로 적지 않습니다/);
  } finally { P.youtubeFinalizeStatus = original; }
  const saved = P.readJson(P.resultFileFor(f.planFile)).items[f.id];
  assert.deepEqual([saved.state, saved.finalized], ['partial', false]);
});

test('이어 올리기: 지난 예약 시각이면 나머지는 채우되 status는 바꾸지 않고 partial로 남긴다', async () => {
  const f = partialMulti();
  const yt = fakeYoutube({ tracks: [{ id: 'cap-ko', language: 'ko', status: 'serving' }] });
  await assert.rejects(R.resumeItem(f.planFile, f.id, '지난 예약 시험', {
    accountsFile: f.accountsFile, fetchImpl: yt.fetchImpl, readCredentialImpl, now: () => new Date(NOW + 8 * DAY), retry401: { retries: 0 }, ...FAST, ...quiet,
  }), /과거 또는 임박한 예약 시각/);
  assert.equal(yt.calls.some((c) => c.method === 'PUT' && c.url.endsWith('part=status')), false);
  const saved = P.readJson(P.resultFileFor(f.planFile)).items[f.id];
  assert.equal(saved.state, 'partial');
  assert.deepEqual(saved.localizations, ['en']);
  assert.equal(saved.finalized, false);
});

// ── 2차 교차 검수 지적 회귀 ──────────────────────────────────────────────
const statusPuts = (yt) => yt.calls.filter((c) => c.method === 'PUT' && c.url.endsWith('part=status'));
const resume = (f, yt, extra = {}) => R.resumeItem(f.planFile, f.id, '회귀', { accountsFile: f.accountsFile, fetchImpl: yt.fetchImpl, readCredentialImpl, now: () => new Date(NOW), retry401: { retries: 0 }, ...FAST, ...quiet, ...extra });
const editResult = (f, fn) => { const file = P.resultFileFor(f.planFile), r = P.readJson(file); fn(r.items[f.id], r); P.writeJsonAtomic(file, r); };
const reapprove = (f, fn) => {
  const plan = P.readJson(f.planFile);
  fn(plan.items[0]);
  P.writeJsonAtomic(f.planFile, plan);
  P.approvePlan(f.planFile, [f.id], '다시 승인', { readCredentialImpl, accountsFile: f.accountsFile });
};

test('GA1 · GA5 · CA6: 즉시 공개도 비공개로 먼저 올리고 썸네일 → 번역 → 자막 → 재생목록 → 전환 순서를 지킨다', async () => {
  const { item } = fixture({ manuscript: multiManuscript({ playlist: { title: '목록' } }), files: ['video.mp4', 'thumbnail.png', 'subtitles-ko.srt', 'subtitles-en.srt'] });
  const pub = { ...item, publish: { visibility: 'public', publishAt: null } };
  const yt = fakeYoutube();
  assert.equal((await P.youtubeUpload(pub, ACCOUNT, CREDENTIAL, { fetchImpl: yt.fetchImpl, now: () => NOW, ...FAST })).state, 'public');
  assert.equal(yt.calls.find((c) => c.url.includes('/upload/youtube/v3/videos?')).body.status.privacyStatus, 'private');
  const at = ['/thumbnails/set', 'videos?part=localizations', '/upload/youtube/v3/captions', '/playlistItems?part=snippet', 'videos?part=status'].map((u) => yt.calls.findIndex((c) => c.method !== 'GET' && c.url.includes(u)));
  assert.deepEqual(at, [...at].sort((a, b) => a - b));
  assert.ok(at[0] >= 0);
  for (const bad of [{ failThumb: true }, { failPlaylist: true }]) {
    const y = fakeYoutube(bad);
    await assert.rejects(P.youtubeUpload(pub, ACCOUNT, CREDENTIAL, { fetchImpl: y.fetchImpl, now: () => NOW, ...FAST }));
    assert.deepEqual(statusPuts(y), []);
    if (bad.failThumb) assert.equal(y.calls.some((c) => c.url.includes('/captions')), false);
  }
});

test('GA3 · CA4 · GA4 · GA6: 초안 · failed · 기본 언어 누락은 막고, 처리와 자막이 모두 끝날 때까지 기다린다', async () => {
  const opt = { now: () => NOW, videoPoll: { intervalMs: 1, timeoutMs: 40 }, captionPoll: { intervalMs: 1, timeoutMs: 40 } };
  for (const [tracks, re] of [
    [[READY()[0], { ...READY()[1], isDraft: true }], /serving이 아닙니다\(en\)/], [[READY()[0], { ...READY()[1], status: 'failed' }], /처리 실패\(en\)/], [[READY()[1]], /serving이 아닙니다\(ko\)/],
  ]) {
    const yt = fakeYoutube({ tracks });
    await assert.rejects(P.youtubeFinalizeStatus('vid-1', publicItem(), ACCOUNT, token(), yt.fetchImpl, opt), re);
    assert.deepEqual(statusPuts(yt), []);
  }
  for (const step of [{ u: 'processed', p: 'processing' }, { u: 'uploaded', p: 'succeeded' }]) {
    const yt = fakeYoutube({ tracks: READY(), processing: [step] });
    await assert.rejects(P.youtubeFinalizeStatus('vid-1', publicItem(), ACCOUNT, token(), yt.fetchImpl, opt), /시간 초과/);
  }
  const item = publicItem();
  assert.ok(P.validateItem({ ...item, subtitles: item.subtitles.filter((f) => f.endsWith('en.srt')) }).includes('필수 자막 없음: subtitles-ko.srt'));
  const sync = fakeYoutube({ insertStatus: 'syncing', onList: (n, tracks) => { if (n >= 5) tracks.forEach((t) => { t.status = 'serving'; }); } });
  assert.equal((await P.youtubeUpload(item, ACCOUNT, CREDENTIAL, { fetchImpl: sync.fetchImpl, now: () => NOW, ...FAST })).state, 'public');
});

test('GA7 · GC2 · CA5: 5분 경계와 PUT 재전송 직전에 예약 시각을 다시 보고, 45분이 지나면 대기 중에도 토큰을 새로 받는다', async () => {
  const at = (ms) => ({ ...publicItem(), publish: { visibility: 'private', publishAt: inMs(ms) } });
  const run = (yt, item, extra) => P.youtubeFinalizeStatus('vid-1', item, ACCOUNT, token(), extra?.fetchImpl || yt.fetchImpl, { now: () => NOW, ...FAST, ...extra });
  const edge = fakeYoutube({ tracks: READY() });
  await assert.rejects(run(edge, at(5 * MIN)), (e) => e.code === 'PAST_PUBLISH_AT');
  assert.equal((await run(edge, at(5 * MIN + 1))).state, 'scheduled');
  // 마지막 영상 조회 뒤에 시계가 지나도 PUT을 보내지 않는다
  let clock = NOW, polls = 0;
  const late = fakeYoutube({ tracks: READY() });
  await assert.rejects(run(late, at(6 * MIN), { now: () => clock, fetchImpl: async (u, o) => { const r = await late.fetchImpl(u, o); if (u.includes('processingDetails') && (polls += 1) === 2) clock += 2 * MIN; return r; } }), (e) => e.code === 'PAST_PUBLISH_AT');
  assert.deepEqual(statusPuts(late), []);
  // 401 → 토큰 갱신(2초) → 4분 59초 남음. 안쪽 401 재시도 통로로도 보내지 않는다
  for (const wrap of [(f) => f, (f) => P.retryYoutube401(f, { retries: 3, delayMs: 1 })]) {
    clock = NOW;
    let sent = 0;
    const yt = fakeYoutube({ tracks: READY() });
    const f401 = wrap(async (u, o) => { if (o?.method === 'PUT') { sent += 1; clock = NOW + 2000; return json({ error: { message: 'expired' } }, 401); } return yt.fetchImpl(u, o); });
    await assert.rejects(run(yt, at(5 * MIN + 1000), { now: () => clock, fetchImpl: f401, refreshToken: async () => ({ accessToken: 'fresh' }) }), (e) => e.code === 'PAST_PUBLISH_AT');
    assert.equal(sent, 1);
  }
  let age = 0, issued = 0;
  const yt = fakeYoutube({ processing: [{ u: 'uploaded', p: 'processing' }, { u: 'processed', p: 'succeeded' }], tracks: READY(), onList: () => { age += 46 * MIN; } });
  const counting = async (u, o) => { if (u.includes('oauth2')) issued += 1; if (u.includes('processingDetails')) age += 46 * MIN; return yt.fetchImpl(u, o); };
  await run(yt, publicItem(), { fetchImpl: counting, refreshToken: P.youtubeTokenRefresher(CREDENTIAL, counting, { clock: () => age }) });
  assert.ok(issued >= 3, String(issued));
});

test('GC4 · GE1: 자막은 한 번만 읽어 승인 지문과 맞춰 보고, 검증한 그 바이트를 보낸다', async () => {
  const f = fixture({ manuscript: multiManuscript() });
  const file = srt(f);
  const swap = fakeYoutube({ onList: () => fs.writeFileSync(file, '바꿔치기') });
  const out = await P.youtubeEnsureCaption('vid-1', file, 'en', token(), swap.fetchImpl, FAST); // 가짜 API는 원래 본문이 아니면 거절한다
  assert.equal(out.sha256, sha256('golden-subtitles-en.srt'));
  const yt = fakeYoutube();
  await assert.rejects(P.youtubeEnsureCaption('vid-1', file, 'en', token(), yt.fetchImpl, { ...FAST, expectedSha256: out.sha256 }), /승인 뒤 자막 파일이 바뀌었습니다/);
  assert.equal(yt.calls.length, 0);
  const p = partialMulti();
  const y = fakeYoutube({ tracks: READY() });
  await assert.rejects(resume(p, y, { fetchImpl: async (u, o) => { if (u.includes('part=status,snippet')) fs.writeFileSync(srt(p), '승인 뒤 고침'); return y.fetchImpl(u, o); } }), /내용 변경|바뀌었습니다/);
  assert.equal(y.calls.some((c) => c.url.includes('/upload/youtube/v3/captions')), false);
  assert.deepEqual(statusPuts(y), []);
});

test('GC6: 같은 영상의 번역을 동시에 고쳐도 앞서 쓴 언어를 지우지 않는다', async () => {
  const { item } = fixture({ manuscript: multiManuscript() });
  const yt = fakeYoutube({ remoteLocalizations: {} });
  const slow = async (u, o) => { const r = await yt.fetchImpl(u, o); await new Promise((x) => setTimeout(x, 20)); return r; };
  await Promise.all(['en', 'ja', 'vi'].map((lang) => P.youtubeUpdateLocalizations('vid-1', { ...item, localizations: { [lang]: { title: lang, description: '' } } }, ACCOUNT, token(), slow)));
  assert.deepEqual(Object.keys(yt.state.localizations).sort(), ['en', 'ja', 'vi']);
});

test('GE2: 다국어는 비공개 목표와 --공개 모두 영상 처리와 필수 자막을 확인한 뒤에만 끝낸다', async () => {
  const f = partialMulti();
  reapprove(f, (item) => { item.publish = { visibility: 'private', publishAt: null, notifySubscribers: false }; });
  const hash = P.readJson(f.planFile).items[0].approval.publicationHash;
  editResult(f, (done) => { done.publicationHash = hash; });
  const busy = fakeYoutube({ processing: [{ u: 'uploaded', p: 'processing' }], tracks: READY() });
  await assert.rejects(resume(f, busy, { notQuota: true, videoPoll: { intervalMs: 1, timeoutMs: 20 } }), /시간 초과/);
  const ok = fakeYoutube({ tracks: READY() });
  assert.equal((await resume(f, ok, { notQuota: true, now: () => new Date(NOW + 2 * DAY) })).item.state, 'private');
  assert.deepEqual(statusPuts(ok), []);
  const open = (yt, extra) => P.youtubeMakePublic(f.planFile, f.id, '승인', { accountsFile: f.accountsFile, fetchImpl: yt.fetchImpl, readCredentialImpl, retry401: { retries: 0 }, ...FAST, captionPoll: { intervalMs: 1, timeoutMs: 20 }, ...extra });
  const notReady = fakeYoutube({ tracks: [READY()[0], { ...READY()[1], status: 'syncing' }] });
  await assert.rejects(open(notReady), /serving이 아닙니다/);
  assert.deepEqual(statusPuts(notReady), []);
  const live = fakeYoutube({ tracks: READY() });
  assert.equal((await open(live)).item.state, 'public');
  assert.deepEqual([live.state.status.privacyStatus, live.state.status.license], ['public', 'creativeCommon']);
});

test('GE3: 스튜디오에서 바꾼 예약 시각은 덮지 않고 멈춘다', async () => {
  const f = partialMulti();
  const moved = fakeYoutube({ tracks: READY(), remoteStatus: { privacyStatus: 'private', publishAt: inMs(9 * DAY) } });
  await assert.rejects(resume(f, moved), /원격 예약 시각/);
  assert.equal(moved.calls.some((c) => !['GET', 'POST'].includes(c.method)), false);
  const during = fakeYoutube({ tracks: READY(), onList: () => { during.state.status.publishAt = inMs(9 * DAY); } });
  await assert.rejects(resume(f, during), /덮어쓰지 않고 멈춥니다/);
  assert.deepEqual(statusPuts(during), []);
});

test('GE4: 기록에는 있지만 처리에 실패한 자막 트랙을 이어 올릴 때 고친다', async () => {
  const f = partialMulti();
  editResult(f, (done) => { done.captions = ['ko', 'en'].map((language) => ({ language, id: language[0], sha256: sha256(`golden-subtitles-${language}.srt`) })); });
  const yt = fakeYoutube({ tracks: [READY()[0], { ...READY()[1], status: 'failed' }] });
  const { item } = await resume(f, yt);
  assert.deepEqual([item.state, item.captions.find((c) => c.language === 'en').id], ['scheduled', 'cap-en-1']);
  assert.equal(yt.calls.filter((c) => c.url.includes('/upload/youtube/v3/captions')).length, 1, '멀쩡한 ko는 그대로');
});

test('GE5 · CE3: 예약 시각만 바꿔 다시 승인한 다국어 partial은 이어 가고, 다른 것이 바뀌면 막는다', async () => {
  const f = partialMulti();
  editResult(f, (done) => { done.publish = f.item.publish; });
  const before = P.readJson(P.resultFileFor(f.planFile)).items[f.id].publicationHash;
  const later = inMs(10 * DAY);
  reapprove(f, (item) => { item.publish.publishAt = later; });
  const yt = fakeYoutube({ tracks: READY() });
  const { item } = await resume(f, yt);
  assert.deepEqual([item.state, item.publish.publishAt, yt.state.status.publishAt], ['scheduled', later, later]);
  assert.notEqual(item.publicationHash, before);
  for (const change of [(i) => { i.publish.publishAt = later; i.title = '다른 제목'; }, (i) => { i.publish.publishAt = later; i.localizations.en.title = '다른 번역'; }]) {
    const g = partialMulti();
    editResult(g, (done) => { done.publish = g.item.publish; });
    reapprove(g, change);
    await assert.rejects(resume(g, fakeYoutube({ tracks: READY() })), /해시가 지금 승인과 다릅니다/);
  }
  const old = partialMulti(); // 옛 publish 기록이 없으면 판단할 수 없다
  reapprove(old, (i) => { i.publish.publishAt = later; });
  await assert.rejects(resume(old, fakeYoutube({ tracks: READY() })), /해시가 지금 승인과 다릅니다/);
  // 올리다 멈춘 기록에는 그때의 publish가 남는다
  const progress = [];
  await P.youtubeUpload(f.item, ACCOUNT, CREDENTIAL, { fetchImpl: fakeYoutube().fetchImpl, now: () => NOW, onProgress: (p) => progress.push(p), ...FAST });
  assert.deepEqual(progress[0].publish, f.item.publish);
});

test('GE6: 처리를 기다리는 동안 다른 항목이 적은 기록을 지우지 않는다', async () => {
  const f = partialMulti();
  const yt = fakeYoutube({ tracks: READY(), onList: () => editResult(f, (_, r) => { r.items.B = { state: 'private', id: 'vid-B' }; }) });
  await resume(f, yt);
  const items = P.readJson(P.resultFileFor(f.planFile)).items;
  assert.deepEqual([items[f.id].state, items.B?.id], ['scheduled', 'vid-B']);
});

// ── 설계 관문(3회차) 회귀 ───────────────────────────────────────────────
test('설계 P1: 이미 공개된 영상은 예약이나 더 좁은 공개 범위로 되돌리지 않는다', async () => {
  for (const [remote, publish] of [
    ['public', { visibility: 'private', publishAt: FUTURE }], ['unlisted', { visibility: 'private', publishAt: FUTURE }],
    ['public', { visibility: 'unlisted' }], ['public', { visibility: 'private' }], ['unlisted', { visibility: 'private' }],
  ]) {
    // 처음부터 공개였던 경우와, 자막을 기다리는 동안 공개된 경우
    for (const when of ['before', 'during']) {
      const yt = fakeYoutube({ tracks: READY(), remoteStatus: { privacyStatus: when === 'before' ? remote : 'private' }, onList: () => { yt.state.status.privacyStatus = remote; } });
      await assert.rejects(P.youtubeFinalizeStatus('vid-1', { ...publicItem(), publish }, ACCOUNT, token(), yt.fetchImpl, { now: () => NOW, ...FAST, verifyReady: true }),
        (e) => e.code === 'ALREADY_PUBLISHED' && e.message.includes(`이미 ${remote} 상태`), `${remote} ${when} ${JSON.stringify(publish)}`);
      assert.equal(yt.calls.some((c) => c.method === 'PUT'), false);
    }
  }
  const f = partialMulti();
  editResult(f, (done) => { Object.assign(done, { state: 'private', finalized: true }); });
  const live = fakeYoutube({ tracks: READY(), remoteStatus: { privacyStatus: 'public' } });
  await assert.rejects(P.youtubeMakePublic(f.planFile, f.id, '예약', { accountsFile: f.accountsFile, fetchImpl: live.fetchImpl, readCredentialImpl, retry401: { retries: 0 }, publishAt: FUTURE, ...FAST }), (e) => e.code === 'ALREADY_PUBLISHED');
  assert.deepEqual(statusPuts(live), []);
});

test('설계 P2: 이미 같은 시각으로 예약된 영상은 예약 3분 전에 확인해도 그대로 통과한다', async () => {
  const publishAt = inMs(3 * MIN);
  const item = { ...publicItem(), publish: { visibility: 'private', publishAt } };
  const yt = fakeYoutube({ tracks: READY(), remoteStatus: { privacyStatus: 'private', publishAt } });
  assert.deepEqual(await P.youtubeFinalizeStatus('vid-1', item, ACCOUNT, token(), yt.fetchImpl, { now: () => NOW, ...FAST }), { changed: false, state: 'scheduled' });
  assert.equal(yt.calls.some((c) => c.method === 'PUT'), false);
  // 같은 예약이어도 필수 자막이 덜 됐으면 통과하지 않는다
  const notReady = fakeYoutube({ tracks: [READY()[0]], remoteStatus: { privacyStatus: 'private', publishAt } });
  await assert.rejects(P.youtubeFinalizeStatus('vid-1', item, ACCOUNT, token(), notReady.fetchImpl, { now: () => NOW, videoPoll: FAST.videoPoll, captionPoll: { intervalMs: 1, timeoutMs: 20 } }), /serving이 아닙니다/);
});

test('설계 P1: 예약 PUT 뒤 기록 전에 멈췄다가 예약 시각이 지나 공개된 영상은, 이어 올리거나 새 예약으로 재승인해도 PUT 없이 멈춘다', async () => {
  const f = partialMulti();
  const first = fakeYoutube({ tracks: READY() });
  // 예약 PUT은 원격에 적용됐지만 응답을 받기 전에 멈춘 실행
  await assert.rejects(resume(f, first, { fetchImpl: async (u, o) => {
    const r = await first.fetchImpl(u, o);
    return o?.method === 'PUT' && u.endsWith('part=status') ? json({ error: { message: '중단' } }, 400) : r;
  } }), /중단/);
  assert.equal(first.state.status.publishAt, FUTURE);
  editResult(f, (done) => { done.publish = f.item.publish; });
  const saved = P.readJson(P.resultFileFor(f.planFile)).items[f.id];
  assert.deepEqual([saved.state, saved.finalized], ['partial', false]);
  const later = { notQuota: true, now: () => new Date(NOW + 8 * DAY) };
  const open = () => fakeYoutube({ tracks: READY(), remoteStatus: { privacyStatus: 'public' } });
  const blocked = (e) => e.code === 'ALREADY_PUBLISHED' && /--한도무관/.test(e.message);
  const again = open();
  await assert.rejects(resume(f, again, later), blocked);
  assert.equal(again.calls.some((c) => c.method === 'PUT'), false);
  reapprove(f, (item) => { item.publish.publishAt = inMs(10 * DAY); });
  const reapproved = open();
  await assert.rejects(resume(f, reapproved, later), blocked);
  assert.equal(reapproved.calls.some((c) => c.method === 'PUT'), false);
  // 안내대로 지금 상태(공개)로 다시 승인하면 PUT 없이 기록만 맞춘다
  reapprove(f, (item) => { item.publish = { ...item.publish, visibility: 'public', publishAt: null }; });
  const fixed = open();
  assert.equal((await resume(f, fixed, later)).item.state, 'public');
  assert.deepEqual(statusPuts(fixed), []);
});

// ── 3차 교차 검수 지적 회귀 ──────────────────────────────────────────────
test('GA7: 값이 빠진 싱글턴 언어 태그는 거절하고 정상 태그는 받는다', () => {
  const { item } = fixture({ manuscript: multiManuscript() });
  const codeErrors = (lang) => P.validateItem({ ...item, localizations: { [lang]: item.localizations.en }, subtitles: [item.subtitles[0], `${path.dirname(item.subtitles[0])}/subtitles-${lang}.srt`] }).filter((e) => e.includes('언어 코드가 아님'));
  for (const lang of ['en-x', 'en-u', 'zh-u']) assert.equal(codeErrors(lang).length, 1, lang);
  for (const lang of ['en', 'en-US', 'en-x-synk', 'es-419', 'zh-Hans-CN']) assert.deepEqual(codeErrors(lang), [], lang);
});

test('GA9: 다국어 공개는 전환 직전에 읽은 합성 콘텐츠 표시를 결과에 적는다', async () => {
  const f = partialMulti();
  editResult(f, (done) => { Object.assign(done, { state: 'private', finalized: true, captions: [] }); });
  const yt = fakeYoutube({ tracks: READY(), remoteStatus: { privacyStatus: 'private', containsSyntheticMedia: false }, onList: () => { yt.state.status.containsSyntheticMedia = true; } });
  const { item } = await P.youtubeMakePublic(f.planFile, f.id, '승인', { accountsFile: f.accountsFile, fetchImpl: yt.fetchImpl, readCredentialImpl, retry401: { retries: 0 }, ...FAST });
  assert.deepEqual([yt.state.status.containsSyntheticMedia, item.containsSyntheticMedia], [true, true]);
});

test('GA2: 기록한 트랙이 아닌 수동 자막은 승인한 자막으로 덮어쓴 뒤에만 공개로 간다', async () => {
  const f = partialMulti();
  editResult(f, (done) => { done.captions = ['ko', 'en'].map((language) => ({ language, id: language[0], sha256: sha256(`golden-subtitles-${language}.srt`) })); });
  const yt = fakeYoutube({ tracks: [READY()[0], { ...READY()[1], id: 'stranger' }] });
  const { item } = await resume(f, yt);
  const i = (test) => yt.calls.findIndex(test);
  assert.match(yt.state.tracks.find((t) => t.id === 'stranger').content, /golden-subtitles-en/);
  assert.equal(yt.state.tracks.find((t) => t.id === 'k').content, undefined, '기록한 트랙은 그대로');
  assert.equal(item.captions.find((c) => c.language === 'en').id, 'stranger');
  assert.ok(i((c) => c.method === 'PUT' && c.url.includes('/upload/youtube/v3/captions')) < i((c) => c.method === 'PUT' && c.url.endsWith('part=status')));
});

test('GA8: 재승인에서 구독자 알림을 바꾸면 이어 가지 않는다', async () => {
  const f = partialMulti();
  editResult(f, (done) => { done.publish = f.item.publish; });
  reapprove(f, (item) => { item.publish = { ...item.publish, publishAt: inMs(10 * DAY), notifySubscribers: true }; });
  const yt = fakeYoutube({ tracks: READY() });
  await assert.rejects(resume(f, yt), /구독자 알림/);
  assert.equal(yt.calls.length, 0);
});

test('GA28: 공개 설정 기록이 없는 옛 partial도 처음 예약 시각을 알려 주면 새 승인으로 이어 가고, 공개된 영상은 막는다', async () => {
  const later = inMs(10 * DAY);
  const make = () => { const f = partialMulti(); reapprove(f, (i) => { i.publish.publishAt = later; }); return f; };
  await assert.rejects(resume(make(), fakeYoutube({ tracks: READY() })), /--이전예약/);
  await assert.rejects(resume(make(), fakeYoutube({ tracks: READY() }), { previousPublishAt: inMs(DAY) }), /해시가 지금 승인과 다릅니다/);
  const ok = fakeYoutube({ tracks: READY() });
  const { item } = await resume(make(), ok, { previousPublishAt: FUTURE });
  assert.deepEqual([item.state, item.publish.publishAt, ok.state.status.publishAt], ['scheduled', later, later]);
  const open = fakeYoutube({ tracks: READY(), remoteStatus: { privacyStatus: 'public' } });
  await assert.rejects(resume(make(), open, { previousPublishAt: FUTURE }), /비공개일 때만/);
  assert.equal(open.calls.some((c) => c.method === 'PUT'), false);
  // 예약 없이 비공개로 승인했던 옛 기록은 묻지 않고 알아본다
  const plain = partialMulti();
  reapprove(plain, (i) => { i.publish = { visibility: 'private', publishAt: null, notifySubscribers: false }; });
  const hash = P.readJson(plain.planFile).items[0].approval.publicationHash;
  editResult(plain, (done) => { done.publicationHash = hash; });
  reapprove(plain, (i) => { i.publish.publishAt = later; });
  assert.equal((await resume(plain, fakeYoutube({ tracks: READY() }))).item.state, 'scheduled');
});

test('GA27: 취소한 예약은 되살리지 않고, 401 뒤 원격이 바뀌었으면 다시 보내지 않는다', async () => {
  // 이어 올리는 사이 취소
  const f = partialMulti();
  const yt = fakeYoutube({ tracks: READY(), remoteStatus: { privacyStatus: 'private', publishAt: FUTURE }, onList: () => { delete yt.state.status.publishAt; } });
  await assert.rejects(resume(f, yt), /취소되어/);
  assert.deepEqual(statusPuts(yt), []);
  // 다음 실행에서도 취소된 채면 멈추고, 새 시각으로 다시 승인하면 이어 간다
  const gone = fakeYoutube({ tracks: READY(), remoteStatus: { privacyStatus: 'private' } });
  await assert.rejects(resume(f, gone, { notQuota: true }), /취소되어/);
  assert.deepEqual(statusPuts(gone), []);
  const later = inMs(10 * DAY);
  reapprove(f, (i) => { i.publish.publishAt = later; });
  assert.equal((await resume(f, fakeYoutube({ tracks: READY() }), { notQuota: true })).item.state, 'scheduled');
  // 첫 PUT이 401을 받은 사이 스튜디오에서 바꾼 값(안쪽 재시도 통로 포함)
  for (const wrap of [(x) => x, (x) => P.retryYoutube401(x, { retries: 3, delayMs: 1 })]) {
    for (const [change, re] of [[(s) => { s.publishAt = inMs(9 * DAY); }, /덮어쓰지 않고/], [(s) => { s.embeddable = true; }, /그사이 바뀌어/], [(s) => { s.privacyStatus = 'public'; }, /이미 public/]]) {
      const live = fakeYoutube({ tracks: READY() });
      let puts = 0;
      const fetchImpl = wrap(async (u, o) => { if (o?.method === 'PUT') { puts += 1; change(live.state.status); return json({ error: { message: 'expired' } }, 401); } return live.fetchImpl(u, o); });
      const item = { ...publicItem(), publish: { visibility: 'private', publishAt: FUTURE } };
      await assert.rejects(P.youtubeFinalizeStatus('vid-1', item, ACCOUNT, token(), fetchImpl, { now: () => NOW, ...FAST, keepRemoteSchedule: true, refreshToken: async () => ({ accessToken: 'fresh' }) }), re);
      assert.equal(puts, 1);
    }
  }
  // 원격이 그대로면 401 뒤 다시 보낸다
  const steady = fakeYoutube({ tracks: READY() });
  let n = 0;
  const once = async (u, o) => (o?.method === 'PUT' && (n += 1) === 1 ? json({}, 401) : steady.fetchImpl(u, o));
  assert.equal((await P.youtubeFinalizeStatus('vid-1', publicItem(), ACCOUNT, token(), once, { now: () => NOW, ...FAST, refreshToken: async () => ({ accessToken: 'fresh' }) })).state, 'public');
  assert.equal(n, 2);
});

test('GA29: 여러 프로세스가 같은 결과 파일의 다른 항목을 동시에 저장해도 하나도 잃지 않는다', async () => {
  const { dir } = fixture();
  const resultFile = path.join(dir, 'r.결과.json');
  fs.writeFileSync(`${resultFile}.lock`, 'pid=999999999 dead'); // 주인이 죽은 잠금은 치운다
  const script = `const P=require(${JSON.stringify(path.join(P.REPO_ROOT, 'tools/lib/sns-publisher.js'))});for(let i=0;i<15;i++)P.saveResultItem(${JSON.stringify(resultFile)},{items:{}},process.argv[1]+'-'+i,{i});`;
  await Promise.all(['a', 'b', 'c'].map((name) => new Promise((resolve, reject) => {
    childProcess.execFile(process.execPath, ['-e', script, name], (error) => (error ? reject(error) : resolve()));
  })));
  assert.equal(Object.keys(P.readJson(resultFile).items).length, 45);
  assert.equal(fs.existsSync(`${resultFile}.lock`), false);
});
