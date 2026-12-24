// 작업실 예약 등록(10-21)을 실제 회사 서버 코드(createCompanyApp, 임시 SQLite, 이 PC 안에서만)에 끝까지 돌린다.
// SNS로는 아무것도 나가지 않는다 — 게시는 시험 안의 가짜 공급자가 받는다. 확인하는 것:
// 기본(12-04 눈검수 생략): 원본 업로드 → 원고 → 사내 승인 → 예약(검토 대기 아님, 검토 링크 없음) → 시각이 되면 승인 클릭 없이 보냄 → 상태가 게시결과.json으로.
// --검토링크(옵트인): 잠금 링크 → 사내 승인 → 예약이 모두 「검토 대기」 → 유호님 링크 하나만 필수 → 링크 승인 전에는 시각이 돼도 안 보냄 → 승인 뒤에만 보냄.
// 서버가 언어 칸을 모르면 유튜브 판을 등록하지 않는 것도 본다.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const here = path.dirname(fileURLToPath(import.meta.url));
const { createCompanyApp } = await import(new URL('../docs/마케팅/온라인마케팅지도/engagement/company/server.mjs', import.meta.url));
const 묶음 = require('../tools/lib/게시묶음.js');

const ALL_OPTIONS = ['privacy', 'madeForKids', 'hashtags', 'madeWithAi', 'notifySubscribers', 'language', 'audioLanguage', 'categoryId', 'shareToFeed', 'thumbnailTimestamp'];

async function freePort() {
  const probe = net.createServer();
  await new Promise((resolve) => probe.listen(0, '127.0.0.1', resolve));
  const { port } = probe.address();
  await new Promise((resolve) => probe.close(resolve));
  return port;
}

async function fixture(t, { options = ALL_OPTIONS, brand = 'yuhobuilds', folder = 'yuhobuilds_시험_20261021', coverMediaTypes } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), '작업실예약-'));
  const linkDir = path.join(root, '.링크');
  process.env.SYNK_WORKSPACE_LINK_DIR = linkDir;
  delete require.cache[require.resolve('../tools/작업실예약.js')];
  const 예약 = require('../tools/작업실예약.js');
  fs.mkdirSync(path.join(root, 'tools'));
  fs.mkdirSync(path.join(root, 'docs', '마케팅'), { recursive: true });
  fs.writeFileSync(path.join(root, 'docs', '마케팅', 'sns-계정.json'), JSON.stringify({ accounts: {
    'yuhobuilds-instagram': { platform: 'instagram', handle: '@yuhobuilds' },
    'yuhobuilds-youtube': { platform: 'youtube', handle: '@yuhobuilds', categoryId: '22', madeForKids: false },
    'shift-tistory': { platform: 'tistory', handle: 'yuhobuilds.tistory.com' } } }));
  const dir = path.join(root, 'docs', '마케팅', folder);
  fs.mkdirSync(path.join(dir, '게시', '01-ig'), { recursive: true });
  fs.mkdirSync(path.join(dir, '게시', '02-yt'), { recursive: true });
  const video = path.join(dir, 'remotion', 'out', 'a_final.mp4');
  fs.mkdirSync(path.dirname(video), { recursive: true });
  execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=0x355f52:s=1080x1920:d=4:r=30', '-f', 'lavfi', '-i', 'anoisesrc=r=48000:amplitude=0.1:seed=7',
    '-t', '4', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '192k', '-shortest', '-movflags', '+faststart', video]);
  fs.writeFileSync(path.join(dir, '게시', '01-ig', '원고.json'), JSON.stringify({ caption: '42초 쇼츠를 재 보니 24초가 멈춰 있었어요.\n\n#쇼츠만들기', alteredContent: true }));
  fs.writeFileSync(path.join(dir, '게시', '02-yt', '원고.json'), JSON.stringify({ title: '42초 쇼츠, 재 보니 24초가 멈춰 있었어요', caption: '설명란 첫 줄', pinnedComment: '몇 %였어요?', language: 'ko', audioLanguage: 'ko', alteredContent: true, madeForKids: false }));
  fs.writeFileSync(path.join(dir, '게시', '티스토리.md'), '**제목**\n\n글');
  const slot = new Date(Date.now() + 2 * 86400000);
  const day = new Date(slot.getTime() + 9 * 3600000).toISOString().slice(0, 10);
  const stat = fs.statSync(video);
  const rel = path.relative(root, video).split(path.sep).join('/');
  fs.writeFileSync(path.join(dir, '게시', '준비.json'), JSON.stringify({ 브랜드: brand, 슬롯: day, 상태: '올릴 준비', 제목: '멈춘 시간 재기', 역할: '권위',
    판: [
      { 계정: 'yuhobuilds-instagram', 파일: rel, 원고: '게시/01-ig/원고.json', 시각: `${day}T21:00:00+09:00` },
      { 계정: 'yuhobuilds-youtube', 파일: rel, 원고: '게시/02-yt/원고.json', 시각: `${day}T21:00:00+09:00` },
      { 계정: 'shift-tistory', 파일: '게시/티스토리.md', 시각: `${day}T21:30:00+09:00` },
    ],
    검사: { 결과: '확인할 것', 파일: [{ 경로: rel, 바이트: stat.size, 수정: new Date(stat.mtimeMs).toISOString(), sha256: createHash('sha256').update(fs.readFileSync(video)).digest('hex') }] } }, null, 2));

  // 예약·오디오 시험의 정상 입력도 현재 미학 관문을 만족해야 한다. 실제 편의 검수 기록은 쓰지 않는다.
  fs.writeFileSync(path.join(dir, '게시', '미학맹검.json'), JSON.stringify({ 만든때: new Date().toISOString(),
    낱장: [{ 번호: '01', 판정: '그대로 냄', 점수: 8 }], 빠짐: [] }));
  // 11-13 최종 확인(컷 전수) 관문 — 정상 입력은 통과 기록이 있는 편이다(막힘은 아래 시험이 따로 본다)
  require('../tools/lib/최종확인.js').write(묶음.load(dir), '통과', '시험 — 컷 전수 통과', { 독립검수: '시험 — 맥락 없는 눈 통과' });

  const port = await freePort(), origin = `http://127.0.0.1:${port}`;
  let at = new Date().toISOString();
  const sent = [], server = { coverMediaTypes, answer: {} };
  const socialProvider = {
    settings: () => ({ configured: true, integrations: [] }),
    capability: (channel) => ({ mode: 'automatic', canPublish: true, formats: ['reel', 'shorts', 'video'], maxTextLength: 5000, maxMediaCount: 1, options,
      ...(channel.platform === 'instagram' && server.coverMediaTypes ? { coverMediaTypes: server.coverMediaTypes } : {}),
      connection: { status: 'connected', integrationId: channel.externalId, profile: channel.handle } }),
    publish: async ({ channel, variant, job }) => { sent.push({ channel: channel.id, options: variant.options, title: variant.title, cover: variant.cover }); return { status: 'published', url: `https://example.test/${channel.id}/${job.id}`, publishedAt: at, ...(channel.platform === 'instagram' ? server.answer : {}) }; },
    status: async () => ({ status: 'unknown' }),
  };
  const dataDir = path.join(root, '.company');
  const app = createCompanyApp({ dataDir, port, origin, schedule: false, socialProvider, clock: () => at, synkIdentityConfig: null, teachingConfig: null,
    synkCustomerIdentityConfig: null, workNotificationsEnabled: false, webPushEnabled: false, messengerDriveStorage: { active: async () => null, status: async () => ({ provider: 'local' }) } });
  const bot = app.store.createUser({ email: 'automation@company.test', name: '제작 자동화', role: 'admin', password: '시험용-비밀번호-0123456789' });
  for (const [id, platform] of [['ig', 'instagram'], ['yt', 'youtube']]) {
    app.store.put('channels', id, { id, displayName: `유호빌드 ${platform}`, platform, handle: '@yuhobuilds', externalId: `ext-${id}`, active: true, ownerIds: [bot.id], connectionVersion: 1 });
  }
  await app.start();
  t.after(async () => { await app.stop(); delete process.env.SYNK_WORKSPACE_LINK_DIR; fs.rmSync(root, { recursive: true, force: true }); });
  const ws = new 예약.Workspace(origin);
  await ws.login({ email: 'automation@company.test', password: '시험용-비밀번호-0123456789' });
  return { 예약, root, dir, linkDir, app, ws, sent, server, slot, origin, setTime: (iso) => { at = iso; } };
}

test('작업실 기본 등록 → 검토 링크 없이 예약됨(reviewWaiting: false), 슬롯 시각이 되면 승인 클릭 없이 자동 게시된다(12-04)', async (t) => {
  const f = await fixture(t);
  const bundle = 묶음.load(f.dir);
  const rows = f.예약.planBundle(bundle, await f.ws.get('/api/social/workspace'), {});
  assert.deepEqual(rows.map((r) => [r.account, r.eligible]), [['yuhobuilds-instagram', true], ['yuhobuilds-youtube', true], ['shift-tistory', false]]);
  const done = await f.예약.register(bundle, f.ws, rows, {});
  assert.equal(done.autoPublish, true);
  assert.equal(done.url, null);
  assert.equal(done.expiresAt, null);
  const jobs = f.app.store.all('socialPublishJobs');
  assert.equal(jobs.length, 2);
  assert.ok(jobs.every((j) => j.status === 'scheduled' && j.reviewWaiting !== true), '예약은 검토를 기다리지 않는다');
  assert.equal(f.app.store.all('socialReviewLinks').length, 0, '검토 링크를 만들지 않는다');
  assert.equal(f.app.store.get('socialReviewRequirements', done.post.id), null, '필수 검토 요건이 없다');
  assert.equal(fs.existsSync(path.join(f.linkDir, `${bundle.name}.json`)), false, '이 PC에 링크 파일을 쓰지 않는다');
  const state = JSON.parse(fs.readFileSync(path.join(f.dir, '게시', '작업실.json'), 'utf8'));
  assert.equal(state.postId, done.post.id);
  assert.equal(state.자동게시, true);
  assert.equal('링크' in state, false);
  const result = JSON.parse(fs.readFileSync(path.join(f.dir, '게시', '게시결과.json'), 'utf8'));
  assert.deepEqual(result.판.map((p) => [p.계정, p.상태, p.방법, p.승인]), [['yuhobuilds-instagram', '예약됨', '작업실', '자동 게시(눈검수 생략 · 올리기 전 검사·최종 확인 통과)'], ['yuhobuilds-youtube', '예약됨', '작업실', '자동 게시(눈검수 생략 · 올리기 전 검사·최종 확인 통과)']]);
  // 슬롯 전에는 보내지 않고, 시각이 되면 승인 없이 보낸다
  await f.app.scanSocialPublishing();
  assert.equal(f.sent.length, 0, '시각 전에는 안 보낸다');
  f.setTime(new Date(Date.parse(jobs[0].scheduledAt) + 30000).toISOString());
  await f.app.scanSocialPublishing();
  assert.equal(f.sent.length, 2, '시각이 되면 승인 클릭 없이 두 판을 보낸다');
  assert.deepEqual(f.sent.find((s) => s.channel === 'yt').options.language, 'ko');
  const after = await f.예약.status(bundle, f.ws);
  assert.deepEqual(after.rows.map((r) => r.상태), ['게시됨', '게시됨']);
  await assert.rejects(() => f.예약.register(묶음.load(f.dir), f.ws, rows, {}), (e) => e.code === 'ALREADY', '같은 편을 두 번 등록하지 않는다');
});

// 작업실 응답을 가로채 고장을 흉내 낸다(실제 서버 호출은 그대로 하고, 받은 응답만 바꾸거나 던진다)
function wrapWs(base, { get, post } = {}) {
  const ws = Object.create(base);
  ws.uploads = 0;
  ws.get = async (p, o) => { const r = await base.get(p, o); return get ? get(p, r) : r; };
  ws.post = async (p, body, o) => { const r = await base.post(p, body, o); return post ? post(p, body, r) : r; };
  ws.upload = async (...a) => { ws.uploads += 1; return base.upload(...a); };
  return ws;
}
const isDetail = (p) => /^\/api\/social\/posts\/[^/]+$/.test(p);
const isReview = (p) => /^\/api\/social\/posts\/[^/]+\/review$/.test(p);

// fail-closed: 확인이 하나라도 어긋나면 원고째 취소하고 작업실.json에 실패를 남기며, 게시결과.json은 쓰지 않는다
async function expectClosed(f, ws, pattern) {
  const bundle = 묶음.load(f.dir);
  const rows = f.예약.planBundle(bundle, await f.ws.get('/api/social/workspace'), {});
  await assert.rejects(() => f.예약.register(bundle, ws, rows, {}), (e) => e.code !== 'UNCERTAIN' && pattern.test(e.message));
  const state = JSON.parse(fs.readFileSync(path.join(f.dir, '게시', '작업실.json'), 'utf8'));
  assert.ok(state.실패 && pattern.test(state.실패.이유), '작업실.json에 실패를 남긴다');
  assert.equal('취소실패' in state.실패, false);
  const posted = f.app.store.get('socialPosts', state.postId);
  assert.equal(posted?.status, 'draft', '원고째 취소한다(작업실 cancel은 원고를 초안으로 되돌린다)');
  assert.equal(posted?.approval, null, '사내 승인이 남지 않는다');
  assert.ok(f.app.store.all('socialPublishJobs').every((j) => j.status === 'cancelled'), '살아 있는 예약이 없다');
  assert.equal(fs.existsSync(path.join(f.dir, '게시', '게시결과.json')), false, '게시결과.json을 쓰지 않는다');
  f.setTime(new Date(Date.parse(rows[0].time) + 60000).toISOString());
  await f.app.scanSocialPublishing();
  assert.equal(f.sent.length, 0, '시각이 돼도 보내지 않는다');
}

test('register를 { queue: true, reviewLink: true }로 직접 불러도 업로드 전에 USAGE로 거절한다', async (t) => {
  const f = await fixture(t);
  const ws = wrapWs(f.ws);
  const bundle = 묶음.load(f.dir);
  const rows = f.예약.planBundle(bundle, await f.ws.get('/api/social/workspace'), {});
  await assert.rejects(() => f.예약.register(bundle, ws, rows, { queue: true, reviewLink: true }), (e) => e.code === 'USAGE');
  assert.equal(ws.uploads, 0, '영상을 올리지 않는다');
  assert.equal(fs.existsSync(path.join(f.dir, '게시', '작업실.json')), false);
  assert.equal(f.app.store.all('socialPosts').length, 0);
});

test('fail-closed (a) 예약 전 /review에 필수 검토 요건이 있으면(ready: true여도) 예약을 만들지 않고 원고를 취소한다', async (t) => {
  const f = await fixture(t);
  const ws = wrapWs(f.ws, { get: (p, r) => (isReview(p) ? { ...r, requirement: { required: true, ready: true } } : r) });
  await expectClosed(f, ws, /필수 검토 요건이 걸려 있어/);
  assert.equal(f.app.store.all('socialPublishJobs').length, 0, '예약 작업을 만들기 전에 멈춘다');
});

test('fail-closed (a) 예약 뒤 /review에 필수 검토 요건이 생기면(ready: true여도) 원고째 취소한다', async (t) => {
  const f = await fixture(t);
  let n = 0;
  const ws = wrapWs(f.ws, { get: (p, r) => (isReview(p) && ++n === 2 ? { ...r, requirement: { required: true, ready: true } } : r) });
  await expectClosed(f, ws, /필수 검토 요건이 걸려 있어/);
  assert.equal(n, 2);
  assert.equal(f.app.store.all('socialPublishJobs').length, 2);
});

test('fail-closed (b) schedule 응답에 reviewWaiting: true가 있으면 원고째 취소한다', async (t) => {
  const f = await fixture(t);
  const ws = wrapWs(f.ws, { post: (p, body, r) => (body?.action === 'schedule' ? { ...r, jobs: r.jobs.map((j, i) => (i === 0 ? { ...j, reviewWaiting: true } : j)) } : r) });
  await expectClosed(f, ws, /검토를 기다리는 예약이 있다/);
});

test('fail-closed (c) 상세 조회에서 예약이 보낼 판보다 적거나 취소됨이면 원고째 취소한다', async (t) => {
  for (const [name, change] of [['빠짐', (jobs) => jobs.slice(1)], ['취소됨', (jobs) => jobs.map((j, i) => (i === 1 ? { ...j, status: 'cancelled' } : j))]]) {
    await t.test(name, async (tt) => {
      const f = await fixture(tt);
      let once = false;
      const ws = wrapWs(f.ws, { get: (p, r) => (isDetail(p) && !once && (once = true) ? { ...r, jobs: change(r.jobs || []) } : r) });
      await expectClosed(f, ws, /예약 작업이 살아 있지 않다/);
    });
  }
});

test('fail-closed (d) 확인 실패 뒤 원고 취소까지 실패하면 작업실.json 「실패.취소실패」를 남기고 UNCERTAIN으로 던진다', async (t) => {
  const f = await fixture(t);
  let once = false;
  const ws = wrapWs(f.ws, {
    get: (p, r) => (isDetail(p) && !once && (once = true) ? { ...r, jobs: [] } : r),
    post: (p, body, r) => { if (body?.action === 'cancel') throw new Error('작업실 응답 없음(시험)'); return r; },
  });
  const bundle = 묶음.load(f.dir);
  const rows = f.예약.planBundle(bundle, await f.ws.get('/api/social/workspace'), {});
  await assert.rejects(() => f.예약.register(bundle, ws, rows, {}), (e) => e.code === 'UNCERTAIN' && /자동 취소도 실패/.test(e.message) && /작업실 응답 없음/.test(e.message) && /살아 있지 않다/.test(e.cause?.message));
  const state = JSON.parse(fs.readFileSync(path.join(f.dir, '게시', '작업실.json'), 'utf8'));
  assert.match(state.실패.이유, /예약 작업이 살아 있지 않다/);
  assert.match(state.실패.취소실패, /작업실 응답 없음/);
  assert.equal(fs.existsSync(path.join(f.dir, '게시', '게시결과.json')), false);
  await assert.rejects(() => f.예약.register(묶음.load(f.dir), f.ws, rows, { queue: true }), (e) => e.code === 'ALREADY', '대기열은 다시 등록하지 않는다');
});

test('fail-closed (GA1): 상세 응답에 보낼 판 밖 여분 예약 작업이 있으면 원고째 취소한다', async (t) => {
  const f = await fixture(t);
  let once = false;
  const ws = wrapWs(f.ws, { get: (p, r) => (isDetail(p) && !once && (once = true)
    ? { ...r, jobs: [...(r.jobs || []), { id: 'extra-job', channelId: 'ig', status: 'scheduled', reviewWaiting: false }] } : r) });
  await expectClosed(f, ws, /살아 있는 예약 작업이 3개로 보낼 판 2개와 다르다/);
});

test('fail-closed (GA2-리드타임): 예약 직전 슬롯 시각이 10분 안으로 임박했으면(로컬·서버 시각) 예약을 만들지 않고 원고를 취소한다', async (t) => {
  const check = async (f, ws, rows) => {
    const bundle = 묶음.load(f.dir);
    await assert.rejects(() => f.예약.register(bundle, ws, rows, {}), (e) => e.code !== 'UNCERTAIN' && /예약 직전 시각이 10분 안이거나 지났다/.test(e.message));
    assert.equal(f.app.store.all('socialPublishJobs').length, 0, 'schedule을 부르기 전에 멈춘다');
    const state = JSON.parse(fs.readFileSync(path.join(f.dir, '게시', '작업실.json'), 'utf8'));
    assert.match(state.실패.이유, /예약 직전 시각이/);
    assert.equal('취소실패' in state.실패, false);
    const posted = f.app.store.get('socialPosts', state.postId);
    assert.equal(posted?.status, 'draft', '원고를 초안으로 취소한다');
    assert.equal(posted?.approval, null);
    assert.equal(fs.existsSync(path.join(f.dir, '게시', '게시결과.json')), false);
  };
  await t.test('(a) 로컬 시각으로 5분 뒤 슬롯', async (tt) => {
    const f = await fixture(tt);
    const rows = f.예약.planBundle(묶음.load(f.dir), await f.ws.get('/api/social/workspace'), {});
    rows[0].time = new Date(Date.now() + 5 * 60000).toISOString(); // 계획 뒤 업로드가 오래 걸려 슬롯이 다가온 상황
    await check(f, wrapWs(f.ws), rows);
  });
  await t.test('(b) 로컬로는 2일 뒤지만 서버 시각(approve 응답 updatedAt)이 슬롯 5분 전', async (tt) => {
    const f = await fixture(tt);
    const rows = f.예약.planBundle(묶음.load(f.dir), await f.ws.get('/api/social/workspace'), {});
    const serverAt = new Date(Date.parse(rows[0].time) - 5 * 60000).toISOString();
    const ws = wrapWs(f.ws, { post: (p, body, r) => (body?.action === 'approve' ? { ...r, post: { ...r.post, updatedAt: serverAt } } : r) });
    await check(f, ws, rows);
  });
});

test('fail-closed (GA2-부분게시): 확인 실패 뒤 원고 취소가 200이어도 이미 게시됨(published) 작업이 남았으면 실패.취소실패와 UNCERTAIN으로 던진다', async (t) => {
  const f = await fixture(t);
  const bundle = 묶음.load(f.dir);
  const rows = f.예약.planBundle(bundle, await f.ws.get('/api/social/workspace'), {});
  const igAt = rows[0].time;
  rows[1].time = new Date(Date.parse(igAt) + 3600000).toISOString(); // yt는 한 시간 뒤 — ig만 실제로 게시된다
  let once = false;
  const ws = wrapWs(f.ws, { get: async (p, r) => {
    if (!isDetail(p) || once) return r;
    once = true;
    f.setTime(new Date(Date.parse(igAt) + 30000).toISOString());
    await f.app.scanSocialPublishing();
    const fresh = await f.ws.get(p);
    return { ...fresh, jobs: (fresh.jobs || []).map((j) => (j.channelId === 'yt' ? { ...j, status: 'cancelled' } : j)) };
  } });
  await assert.rejects(() => f.예약.register(bundle, ws, rows, {}),
    (e) => e.code === 'UNCERTAIN' && /자동 취소도 실패/.test(e.message) && /살아 있지 않다/.test(e.cause?.message));
  const jobs = f.app.store.all('socialPublishJobs');
  assert.equal(jobs.find((j) => j.channelId === 'ig').status, 'published', 'ig는 실제로 게시됐다');
  assert.equal(jobs.find((j) => j.channelId === 'yt').status, 'cancelled', '서버 cancel은 yt만 거두고 200을 준다');
  const state = JSON.parse(fs.readFileSync(path.join(f.dir, '게시', '작업실.json'), 'utf8'));
  assert.match(state.실패.이유, /예약 작업이 살아 있지 않다/);
  assert.match(state.실패.취소실패, /이미 게시된 작업이 남았다/);
  assert.match(state.실패.취소실패, /게시됨\(published\)/);
  assert.match(state.실패.취소실패, /yuhobuilds-instagram/);
  assert.equal(fs.existsSync(path.join(f.dir, '게시', '게시결과.json')), false, '게시결과.json을 쓰지 않는다');
});

test('슬롯이 임박해 상세 조회 전에 한 판이 이미 게시됨으로 넘어가도 취소하지 않고 게시결과에 「게시됨」을 적는다', async (t) => {
  const f = await fixture(t);
  let once = false;
  const ws = wrapWs(f.ws, { get: (p, r) => (isDetail(p) && !once && (once = true) ? { ...r, jobs: (r.jobs || []).map((j) => (j.channelId === 'ig' ? { ...j, status: 'published', reviewWaiting: false, coverDropped: true } : j)) } : r) });
  const bundle = 묶음.load(f.dir);
  const rows = f.예약.planBundle(bundle, await f.ws.get('/api/social/workspace'), {});
  const done = await f.예약.register(bundle, ws, rows, {});
  assert.equal(done.autoPublish, true);
  const state = JSON.parse(fs.readFileSync(path.join(f.dir, '게시', '작업실.json'), 'utf8'));
  assert.equal('실패' in state, false);
  assert.ok(f.app.store.all('socialPublishJobs').every((j) => j.status === 'scheduled'), '헛실패로 취소하지 않는다');
  const result = JSON.parse(fs.readFileSync(path.join(f.dir, '게시', '게시결과.json'), 'utf8'));
  assert.deepEqual(result.판.map((p) => [p.계정, p.상태]), [['yuhobuilds-instagram', '게시됨'], ['yuhobuilds-youtube', '예약됨']]);
  // 그사이 인스타그램이 표지를 받지 않아 빼고 나갔으면 그 사실도 첫 줄부터 남는다. 게시 시각을 아직 모르면 예약 시각을 쓴다.
  assert.equal(result.판[0].표지빠짐.까닭, '인스타그램이 표지 그림을 받지 않음');
  assert.equal(Date.parse(result.판[0].표지빠짐.때), Date.parse(rows[0].time));
  assert.equal('표지빠짐' in result.판[1], false);
});

test('최종 확인 대상이 아닌 편(LAB 12-04 이전 편)은 게시결과 「승인」에 최종 확인 통과라고 적지 않는다', async (t) => {
  const f = await fixture(t, { brand: 'LAB', folder: 'LAB_시험_20261021' });
  const bundle = 묶음.load(f.dir);
  assert.equal(require('../tools/lib/최종확인.js').required(bundle.prep, bundle.dir), false);
  const rows = f.예약.planBundle(bundle, await f.ws.get('/api/social/workspace'), {});
  const done = await f.예약.register(bundle, f.ws, rows, {});
  assert.equal(done.autoPublish, true);
  const result = JSON.parse(fs.readFileSync(path.join(f.dir, '게시', '게시결과.json'), 'utf8'));
  assert.ok(result.판.length > 0);
  for (const p of result.판) {
    assert.equal(p.승인, '자동 게시(눈검수 생략 · 올리기 전 검사 통과)');
    assert.doesNotMatch(p.승인, /최종 확인/);
  }
});

test('--검토링크(옵트인) 등록 → 예약은 모두 검토 대기, 유호님 링크 승인 전에는 시각이 돼도 안 보내고 승인 뒤에만 보낸다', async (t) => {
  const f = await fixture(t);
  const bundle = 묶음.load(f.dir);
  const rows = f.예약.planBundle(bundle, await f.ws.get('/api/social/workspace'), {});
  assert.deepEqual(rows.map((r) => [r.account, r.eligible]), [['yuhobuilds-instagram', true], ['yuhobuilds-youtube', true], ['shift-tistory', false]]);
  assert.deepEqual(rows[1].variant.options, { privacy: 'public', madeForKids: false, notifySubscribers: true, madeWithAi: true, language: 'ko', audioLanguage: 'ko', categoryId: '22' });
  assert.deepEqual(rows[0].variant.options, { shareToFeed: true, madeWithAi: true });
  assert.ok(rows[1].notes.some((n) => /고정 댓글/.test(n)), '유튜브 고정 댓글은 후속으로 남긴다');

  const done = await f.예약.register(bundle, f.ws, rows, { reviewLink: true });
  assert.equal(done.autoPublish, false);
  const jobs = f.app.store.all('socialPublishJobs');
  assert.equal(jobs.length, 2);
  assert.ok(jobs.every((j) => j.status === 'scheduled' && j.reviewWaiting === true), '예약은 모두 검토 대기');
  assert.equal(f.app.store.all('socialMedia').length, 1, '같은 영상은 한 번만 올린다');
  const requirement = f.app.store.get('socialReviewRequirements', done.post.id);
  const links = f.app.store.all('socialReviewLinks');
  assert.equal(links.length, 2);
  const lock = links.find((l) => l.label.startsWith('잠금')), mine = links.find((l) => l.label === '유호님 승인');
  assert.ok(lock.revokedAt, '잠금 링크는 폐기');
  assert.deepEqual(requirement.linkIds, [mine.id], '필수 링크는 유호님 링크 하나');
  // 링크 기록에 승인 하나로 함께 거는 판(같은 영상 페북 · 틱톡 · 텔레그램)과 따로 「올려」를 받는 판을 적는다(10-26) — 이 편은 티스토리 글만 따로
  const linkRecord = JSON.parse(fs.readFileSync(path.join(process.env.SYNK_WORKSPACE_LINK_DIR, `${bundle.name}.json`), 'utf8'));
  assert.deepEqual([linkRecord.함께, linkRecord.따로.map((p) => p.계정)], [[], ['shift-tistory']]);
  // 저장소에 남는 기록에는 링크 열쇠가 없다
  const state = JSON.parse(fs.readFileSync(path.join(f.dir, '게시', '작업실.json'), 'utf8'));
  assert.equal(state.postId, done.post.id);
  assert.doesNotMatch(JSON.stringify(state), /token=/);
  const result = JSON.parse(fs.readFileSync(path.join(f.dir, '게시', '게시결과.json'), 'utf8'));
  assert.deepEqual(result.판.map((p) => [p.계정, p.상태, p.방법]), [['yuhobuilds-instagram', '승인 대기', '작업실'], ['yuhobuilds-youtube', '승인 대기', '작업실']]);
  const local = JSON.parse(fs.readFileSync(path.join(f.linkDir, 'yuhobuilds_시험_20261021.json'), 'utf8'));
  assert.equal(local.링크, done.url);

  // 슬롯 시각 30초 뒤 — 승인 전이라 보내지 않는다
  const due = jobs[0].scheduledAt;
  f.setTime(new Date(Date.parse(due) + 30000).toISOString());
  await f.app.scanSocialPublishing();
  assert.equal(f.sent.length, 0, '승인 전에는 안 보낸다');
  // 유호님이 링크에서 승인한다(공개 검토 API — 휴대폰 화면이 부르는 것과 같다)
  const token = new URL(done.url).hash.split('=')[1];
  const headers = { 'content-type': 'application/json', origin: f.origin, authorization: 'Bearer ' + token };
  const opened = await (await fetch(f.origin + '/api/social-review/open', { method: 'POST', headers, body: '{}' })).json();
  assert.equal(opened.review.snapshot.variants.length, 2, '링크 화면에 두 판이 다 보인다');
  const approved = await fetch(f.origin + '/api/social-review/respond', { method: 'POST', headers, body: JSON.stringify({ revision: opened.review.revision, requestId: 'yuho-approve-1', decision: 'approve', name: '유호' }) });
  assert.equal(approved.status, 200, await approved.text());
  f.setTime(new Date(Date.parse(due) + 60000).toISOString());
  await f.app.scanSocialPublishing();
  assert.equal(f.sent.length, 2, '승인 뒤에는 두 판을 보낸다');
  assert.deepEqual(f.sent.find((s) => s.channel === 'yt').options.language, 'ko');
  const after = await f.예약.status(bundle, f.ws);
  assert.deepEqual(after.rows.map((r) => r.상태), ['게시됨', '게시됨']);
  assert.ok(after.rows.every((r) => r.주소?.startsWith('https://example.test/')));
  await assert.rejects(() => f.예약.register(묶음.load(f.dir), f.ws, rows, {}), (e) => e.code === 'ALREADY', '같은 편을 두 번 등록하지 않는다');
  // 캐시로 맞추기 — 서버에 묻지 않고 예약큐 캐시의 작업 목록만 쓴다
  const cached = await f.예약.status(묶음.load(f.dir), null, { save: false, jobs: f.app.store.all('socialPublishJobs').map((j) => ({ ...j, id: j.id })) });
  assert.deepEqual(cached.rows.map((r) => r.상태), ['게시됨', '게시됨']);
});

test('앞선 등록이 끝난 편은 남은 판을 새 등록으로 받는다 — 끝나기 전에는 막고, 끝난 기록은 작업실_끝_으로 옮기며, 나간 판은 다시 보내지 않고, 줄에 영상 지문을 적는다(11-20)', async (t) => {
  const f = await fixture(t);
  const video = path.join(f.dir, 'remotion', 'out', 'a_final.mp4');
  const sha = createHash('sha256').update(fs.readFileSync(video)).digest('hex');
  const resultFile = path.join(f.dir, '게시', '게시결과.json'), stateFile = path.join(f.dir, '게시', '작업실.json');
  const read = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));
  // 첫 등록은 인스타 판만(유튜브 판은 그때 아직 못 건 판이라 치고 뺀다 — 화날때 편의 우즈베키스탄 인스타 판처럼 뒤에 더한다)
  const first = f.예약.planBundle(묶음.load(f.dir), await f.ws.get('/api/social/workspace'), {}).map((r) => (r.account === 'yuhobuilds-youtube' ? { ...r, eligible: false } : r));
  const done = await f.예약.register(묶음.load(f.dir), f.ws, first, {});
  assert.equal(done.archived, null);
  assert.deepEqual(read(resultFile).판.map((p) => [p.계정, p.상태, p.지문]), [['yuhobuilds-instagram', '예약됨', sha]], '게시결과 줄에 올린 영상 SHA-256');
  assert.equal(read(stateFile).판[0].지문, sha);
  // 아직 예약됨(시각 전) — 끝나지 않은 등록이라 새 판을 받지 않는다
  const before = f.app.store.all('socialPublishJobs').length;
  let rows = f.예약.planBundle(묶음.load(f.dir), await f.ws.get('/api/social/workspace'), {});
  assert.deepEqual(rows.filter((r) => r.eligible).map((r) => r.account), ['yuhobuilds-youtube'], '걸린 인스타 판은 계획에서 빠진다');
  assert.ok(rows.find((r) => r.account === 'yuhobuilds-instagram').reasons.some((w) => /이미 「예약됨」/.test(w)));
  await assert.rejects(() => f.예약.register(묶음.load(f.dir), f.ws, rows, {}), (e) => e.code === 'ALREADY' && /끝나지 않은 작업이 있다\(yuhobuilds-instagram 예약됨\)/.test(e.message));
  await assert.rejects(() => f.예약.register(묶음.load(f.dir), f.ws, rows, { queue: true }), (e) => e.code === 'ALREADY', '대기열은 다시 등록하지 않는다');
  assert.equal(f.app.store.all('socialPublishJobs').length, before);
  assert.equal(read(stateFile).postId, done.post.id);
  // 시각이 되면 승인 없이 나감 → 상태 맞춤(게시됨). 이제 끝난 등록이다
  f.setTime(new Date(Date.parse(f.app.store.all('socialPublishJobs')[0].scheduledAt) + 60000).toISOString());
  await f.app.scanSocialPublishing();
  assert.equal(f.sent.length, 1);
  await f.예약.status(묶음.load(f.dir), f.ws);
  assert.equal(read(resultFile).판[0].상태, '게시됨');
  assert.equal(read(resultFile).판[0].지문, sha, '상태 맞춤이 지문을 지우지 않는다');
  f.setTime(new Date().toISOString());
  // 나간 인스타 판을 그대로 다시 넘겨도 보내지 않는다(계획을 짠 뒤 게시결과가 바뀐 것과 같다)
  await assert.rejects(() => f.예약.register(묶음.load(f.dir), f.ws, first.map((r) => ({ ...r, variant: { ...r.variant } })), {}), (e) => e.code === 'ALREADY' && /yuhobuilds-instagram 게시됨/.test(e.message));
  // 남은 유튜브 판을 새로 등록한다 — 끝난 앞 등록은 작업실_끝_으로 옮기고 새 작업실.json을 쓴다
  rows = f.예약.planBundle(묶음.load(f.dir), await f.ws.get('/api/social/workspace'), {});
  assert.deepEqual(rows.filter((r) => r.eligible).map((r) => r.account), ['yuhobuilds-youtube']);
  const again = await f.예약.register(묶음.load(f.dir), f.ws, rows, {});
  assert.match(again.archived, /^작업실_끝_\d{4}-\d{2}-\d{2}T\d{9}Z\.json$/, '취소 기록(작업실_취소_<시각>)과 같은 꼴');
  assert.equal(read(path.join(f.dir, '게시', again.archived)).postId, done.post.id, '앞 등록 기록은 그대로 옮긴다');
  const now = read(stateFile);
  assert.notEqual(now.postId, done.post.id);
  assert.deepEqual(now.판.map((p) => [p.계정, p.지문]), [['yuhobuilds-youtube', sha]]);
  assert.deepEqual(read(resultFile).판.map((p) => [p.계정, p.상태, p.지문]), [['yuhobuilds-instagram', '게시됨', sha], ['yuhobuilds-youtube', '예약됨', sha]]);
  const jobs = f.app.store.all('socialPublishJobs').filter((j) => j.postId === again.post.id);
  assert.deepEqual(jobs.map((j) => [j.channelId, j.status, j.reviewWaiting === true]), [['yt', 'scheduled', false]], '새 원고에는 유튜브 판 하나 — 자동 게시 예약');
  // 상태 · 취소는 새 등록을 본다
  assert.deepEqual((await f.예약.status(묶음.load(f.dir), f.ws, { save: false })).rows.map((r) => [r.계정, r.상태]), [['yuhobuilds-youtube', '예약됨']]);
});

test('상태 맞추기는 「승인」을 적은 예약됨을 승인 대기로, 게시물 ID까지 적은 게시됨을 확인 필요로 내리지 않는다(10-28 B8)', async (t) => {
  const f = await fixture(t);
  const bundle = 묶음.load(f.dir);
  await f.예약.register(bundle, f.ws, f.예약.planBundle(bundle, await f.ws.get('/api/social/workspace'), {}), { reviewLink: true });
  const file = path.join(f.dir, '게시', '게시결과.json');
  const result = JSON.parse(fs.readFileSync(file, 'utf8'));
  result.판[0] = { ...result.판[0], 상태: '예약됨', 승인: '검토 링크 승인' };
  result.판[1] = { ...result.판[1], 상태: '게시됨', 게시물ID: 'abc123', 주소: 'https://www.youtube.com/watch?v=abc123' };
  fs.writeFileSync(file, JSON.stringify(result, null, 2) + '\n');
  // 서버는 승인 뒤에도 내보내기 전까지 reviewWaiting을 남기고, 공개를 본 판은 AI 표시 비교로 unknown을 낼 수 있다
  const jobs = f.app.store.all('socialPublishJobs').map((j) => (j.channelId === 'yt' ? { ...j, status: 'unknown', reviewWaiting: false, publicationUrl: 'https://www.youtube.com/watch?v=abc123' } : { ...j }));
  await f.예약.status(묶음.load(f.dir), null, { jobs });
  const after = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.deepEqual(after.판.map((p) => [p.계정, p.상태]), [['yuhobuilds-instagram', '예약됨'], ['yuhobuilds-youtube', '게시됨']]);
  // 거두기(취소됨)는 그대로 덮는다
  await f.예약.status(묶음.load(f.dir), null, { jobs: jobs.map((j) => ({ ...j, status: j.channelId === 'yt' ? 'unknown' : 'cancelled' })) });
  assert.equal(JSON.parse(fs.readFileSync(file, 'utf8')).판[0].상태, '취소됨');
});

test('GA11 — 상태 맞춤(상태 · 상태 --캐시)은 서버 조회를 잠금 밖에서 끝내고 게시결과 병합만 편 잠금 안에서 한다 — 릴스 DM 흔적 기록과 겹치면 쓰지 않고, 후속 칸은 보존한다', async (t) => {
  const f = await fixture(t);
  const bundle = 묶음.load(f.dir);
  await f.예약.register(bundle, f.ws, f.예약.planBundle(bundle, await f.ws.get('/api/social/workspace'), {}), {});
  const file = path.join(f.dir, '게시', '게시결과.json');
  const lock = path.join(f.dir, '게시', '작업실_처리중.lock');
  // 다른 도구(릴스 DM 흔적 기록)가 같은 줄에 적은 후속 칸
  const result = JSON.parse(fs.readFileSync(file, 'utf8'));
  result.판[0].후속 = ['DM 등록 완료: D0123 · registered · catchup_verified=true · https://www.instagram.com/p/X/'];
  fs.writeFileSync(file, JSON.stringify(result, null, 2) + '\n');
  const jobs = f.app.store.all('socialPublishJobs').map((j) => ({ ...j, status: 'published', publishedAt: '2026-12-06T00:00:00.000Z' }));
  // ① 릴스 DM 자동 연결이 같은 편 잠금(작업실_처리중.lock)을 쥐고 있으면 상태 --캐시는 쓰지 않고 BUSY로 멈춘다
  const 자동 = require('../tools/릴스DM자동연결.js');
  const repo = f.root, episode = path.basename(f.dir);
  const 쥠 = 자동.작업실잠금잡기(repo, episode);
  const before = fs.readFileSync(file, 'utf8');
  await assert.rejects(() => f.예약.status(묶음.load(f.dir), null, { jobs }), (e) => e.code === 'BUSY');
  assert.equal(fs.readFileSync(file, 'utf8'), before, '잠금이 잡혀 있으면 게시결과를 쓰지 않는다');
  assert.equal(JSON.parse(fs.readFileSync(lock, 'utf8')).주인, '릴스DM자동연결', '남의 잠금을 지우지 않는다');
  쥠.풀기();
  assert.equal(fs.existsSync(lock), false);
  // ② 서버 조회(ws.get)는 잠금 밖에서 — 조회하는 동안 잠금 파일이 없다 · 병합 뒤 잠금을 남기지 않는다
  let 조회 = 0;
  const ws = { get: async (u) => { 조회++; assert.equal(fs.existsSync(lock), false, '네트워크 조회 중에는 편 잠금을 잡지 않는다'); return f.ws.get(u); } };
  await f.예약.status(묶음.load(f.dir), ws);
  assert.equal(조회, 1);
  assert.equal(fs.existsSync(lock), false);
  // ③ 캐시 길 — 병합 중에는 편 잠금이 잡혀 있고(그동안 릴스 DM 흔적 기록은 양보), 후속 칸은 그대로 남는다
  const 진짜쓰기 = fs.renameSync;
  let 병합중잠금 = null, 흔적막힘 = null;
  t.mock.method(fs, 'renameSync', function (from, to, ...rest) {
    if (path.basename(String(to)) === '게시결과.json' && 병합중잠금 === null) {
      병합중잠금 = fs.existsSync(lock);
      try { 자동.작업실잠금잡기(repo, episode).풀기(); 흔적막힘 = false; } catch (e) { 흔적막힘 = /작업실 예약/.test(e.message); }
    }
    return 진짜쓰기.call(fs, from, to, ...rest);
  });
  await f.예약.status(묶음.load(f.dir), null, { jobs });
  fs.renameSync.mock.restore();
  assert.equal(병합중잠금, true, '게시결과 병합은 편 잠금 안에서 쓴다');
  assert.equal(흔적막힘, true, '병합하는 동안 릴스 DM 흔적 기록은 같은 편 잠금을 잡지 못한다');
  const after = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.deepEqual(after.판[0].후속, result.판[0].후속, '상태 맞춤이 다른 도구의 후속 칸을 지우지 않는다');
  assert.equal(after.판[0].상태, '게시됨');
  assert.equal(fs.existsSync(lock), false);
});

test('자동 게시 예약을 거두면 예약 작업이 취소돼 시각이 돼도 보내지 않는다(12-04)', async (t) => {
  const f = await fixture(t);
  const bundle = 묶음.load(f.dir);
  const done = await f.예약.register(bundle, f.ws, f.예약.planBundle(bundle, await f.ws.get('/api/social/workspace'), {}), {});
  assert.equal(done.autoPublish, true);
  const gone = await f.예약.cancel(묶음.load(f.dir), f.ws);
  assert.equal(gone.postId, done.post.id);
  assert.ok(f.app.store.all('socialPublishJobs').every((j) => j.status === 'cancelled'));
  f.setTime(new Date(Date.parse(f.app.store.all('socialPublishJobs')[0].scheduledAt) + 60000).toISOString());
  await f.app.scanSocialPublishing();
  assert.equal(f.sent.length, 0);
  const result = JSON.parse(fs.readFileSync(path.join(f.dir, '게시', '게시결과.json'), 'utf8'));
  assert.deepEqual(result.판.map((p) => p.상태), ['취소됨', '취소됨']);
});

test('--검토링크 등록을 거두면 예약 작업이 취소되고 링크가 폐기돼, 그 링크를 눌러도 보내지 않는다', async (t) => {
  const f = await fixture(t);
  const bundle = 묶음.load(f.dir);
  const done = await f.예약.register(bundle, f.ws, f.예약.planBundle(bundle, await f.ws.get('/api/social/workspace'), {}), { reviewLink: true });
  const gone = await f.예약.cancel(묶음.load(f.dir), f.ws);
  assert.equal(gone.postId, done.post.id);
  assert.ok(f.app.store.all('socialPublishJobs').every((j) => j.status === 'cancelled'));
  assert.ok(f.app.store.all('socialReviewLinks').every((l) => l.revokedAt));
  assert.equal(fs.existsSync(path.join(f.dir, '게시', '작업실.json')), false, '다시 등록할 수 있게 기록을 옮긴다');
  const token = new URL(done.url).hash.split('=')[1];
  const opened = await fetch(f.origin + '/api/social-review/open', { method: 'POST', headers: { 'content-type': 'application/json', origin: f.origin, authorization: 'Bearer ' + token }, body: '{}' });
  assert.notEqual(opened.status, 200, '폐기한 링크는 열리지 않는다');
  f.setTime(new Date(Date.parse(f.app.store.all('socialPublishJobs')[0].scheduledAt) + 60000).toISOString());
  await f.app.scanSocialPublishing();
  assert.equal(f.sent.length, 0);
  const result = JSON.parse(fs.readFileSync(path.join(f.dir, '게시', '게시결과.json'), 'utf8'));
  assert.deepEqual(result.판.map((p) => p.상태), ['취소됨', '취소됨']);
});

test('실제 등록 흐름이 성공하면 이전 실패 알림이 지워져 새 실패를 알릴 수 있다', async (t) => {
  const f = await fixture(t); let sent = 0;
  await f.예약.notifyFailureOnce(f.dir, Error('먼저 실패'), async () => { sent++; });
  await f.예약.notifyFailureOnce(f.dir, Object.assign(Error('확인 필요'), { code: 'UNCERTAIN' }), async () => { sent++; });
  const ledger = require('../tools/lib/장부올리기.js'), before = ledger.장부올리기;
  ledger.장부올리기 = async () => null;
  try {
    const result = await f.예약.handleOne(f.dir, f.ws, { run: true, json: true, telegram: false });
    assert.equal(result.registered, true);
  } finally { ledger.장부올리기 = before; }
  const { DatabaseSync } = require('node:sqlite');
  const noticeDir = path.join(f.linkDir, '등록실패알림');
  const files = fs.readdirSync(noticeDir).filter(name => name.endsWith('.sqlite'));
  assert.equal(files.length, 2);
  for (const file of files) {
    const db = new DatabaseSync(path.join(noticeDir, file));
    try { assert.equal(db.prepare('SELECT count(*) AS n FROM notice').get().n, 0); } finally { db.close(); }
  }
  assert.equal(await f.예약.notifyFailureOnce(f.dir, Error('다시 실패'), async () => { sent++; }), true);
  assert.equal(sent, 3);
});

test('자동 등록은 모든 판이 5분 뒤면 조회를 건너뛰고, 한 판이라도 15분 뒤면 정상 계획을 읽는다', async (t) => {
  const f = await fixture(t);
  const file = path.join(f.dir, '게시', '준비.json');
  const prep = JSON.parse(fs.readFileSync(file, 'utf8'));
  const now = Date.parse('2026-12-02T21:00:00+09:00');
  t.mock.method(Date, 'now', () => now);
  const ws = { get: async () => { throw Error('채널 조회'); } };
  const options = { run: true, queue: true, json: true };
  for (const minutes of [-5, 5]) {
    for (const row of prep.판) row.시각 = new Date(now + minutes * 60000).toISOString();
    fs.writeFileSync(file, JSON.stringify(prep));
    const result = await f.예약.handleOne(f.dir, ws, options);
    assert.equal(result.registered, false);
  }
  prep.판[0].시각 = new Date(now + 15 * 60000).toISOString();
  fs.writeFileSync(file, JSON.stringify(prep));
  await assert.rejects(f.예약.handleOne(f.dir, ws, options), /채널 조회/);
});

// Windows에서는 실제 Job Object · 읽기 공유 잠금(_winapi)으로, 그 밖에서는 같은 실행기 코드를 이식 가능한 대역(Job · 잠긴 로그의 PermissionError)으로 돌린다.
// 어느 쪽에서도 건너뛰지 않는다 — 실행기의 「잠긴 이전 로그는 두고 옆에 쓴다 · 시간 초과(124) 보존 · 다음 단계 계속」을 본다.
test('Windows 실행기는 이전 로그가 잠겨도 다음 단계까지 실행하고 시간 초과를 보존한다', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-queue-launcher-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const tools = path.resolve(here, '../tools');
  fs.mkdirSync(path.join(root, 'tools'));
  const windows = process.platform === 'win32';
  if (windows) fs.copyFileSync(path.join(tools, 'backup-command.py'), path.join(root, 'tools', 'backup-command.py'));
  else {
    // Job Object가 없는 OS의 대역 — 자식을 그대로 두고, 시간 초과 때 프로세스를 끝낸다(실행기가 부르는 이름만 같다)
    fs.writeFileSync(path.join(root, 'tools', 'backup-command.py'), [
      'CREATE_SUSPENDED = 0',
      'class Job:',
      '    def start(self, child):',
      '        return True',
      'def stop(process, job):',
      '    process.kill()',
      '    process.wait()',
      '',
    ].join('\n'));
  }
  const logDir = path.join(root, 'output', '예약큐');
  fs.mkdirSync(logDir, { recursive: true });
  const previous = path.join(logDir, '예약실행.log');
  fs.writeFileSync(previous, '이전 회차');
  fs.writeFileSync(path.join(root, 'slow.py'), 'import time\ntime.sleep(60)\n');
  fs.writeFileSync(path.join(root, 'ok.py'), 'print("next-step-ok")\n');
  const script = windows ? `
import _winapi, pathlib, runpy, sys
main = runpy.run_path(sys.argv[1])["main"]
main.__globals__.update(ROOT=pathlib.Path(sys.argv[2]), NODE=sys.executable,
                        STEPS=[("slow", 0.01, ["slow.py"]), ("next", 1, ["ok.py"])])
# FILE_SHARE_READ만 허용하는 로그 뷰어
handle = _winapi.CreateFile(sys.argv[3], 0x80000000, 1, 0, 3, 0, 0)
try:
    sys.exit(main())
finally:
    _winapi.CloseHandle(handle)
` : `
import pathlib, runpy, subprocess, sys
subprocess.CREATE_NO_WINDOW = 0
main = runpy.run_path(sys.argv[1])["main"]
main.__globals__.update(ROOT=pathlib.Path(sys.argv[2]), NODE=sys.executable,
                        STEPS=[("slow", 0.01, ["slow.py"]), ("next", 1, ["ok.py"])])
# 로그 뷰어가 이전 로그를 쓰기 금지로 쥐고 있는 상태 — 그 파일을 쓰기로 열면 Windows처럼 PermissionError
locked = pathlib.Path(sys.argv[3]).resolve()
real_open = pathlib.Path.open
def guarded(self, mode="r", *args, **kwargs):
    if "w" in mode and self.resolve() == locked:
        raise PermissionError(13, "locked by viewer", str(self))
    return real_open(self, mode, *args, **kwargs)
pathlib.Path.open = guarded
sys.exit(main())
`;
  const result = spawnSync(windows ? 'python' : 'python3', ['-B', '-c', script, path.join(tools, '예약큐예약', 'run-hidden.py'), root, previous],
    { encoding: 'utf8', timeout: 30000, windowsHide: true });
  assert.equal(result.status, 124, result.error?.message || result.stderr);
  assert.equal(fs.readFileSync(previous, 'utf8'), '이전 회차');
  const alternate = fs.readdirSync(logDir).filter(name => name.startsWith('예약실행-'));
  assert.equal(alternate.length, 1);
  const log = fs.readFileSync(path.join(logDir, alternate[0]), 'utf8');
  assert.match(log, /slow \(종료 124\)/);
  assert.match(log, /next-step-ok[\s\S]*next \(종료 0\)/);
});

test('대기열은 07시 작업이 「작업실등록」을 단 편만 집는다', async (t) => {
  const f = await fixture(t);
  const root = path.join(f.root, 'docs', '마케팅');
  assert.deepEqual(f.예약.readyFolders(root), []);
  const prepFile = path.join(f.dir, '게시', '준비.json');
  fs.writeFileSync(prepFile, JSON.stringify({ ...JSON.parse(fs.readFileSync(prepFile, 'utf8')), 작업실등록: true }));
  assert.deepEqual(f.예약.readyFolders(root).map((d) => path.basename(d)), ['yuhobuilds_시험_20261021']);
});

test('서버가 아직 유튜브 언어 칸·인스타 AI 표시를 못 보내면 그 판은 등록하지 않는다(넘김 플래그는 따로)', async (t) => {
  const f = await fixture(t, { options: ['privacy', 'madeForKids', 'hashtags', 'notifySubscribers', 'shareToFeed', 'thumbnailTimestamp'] });
  const bundle = 묶음.load(f.dir);
  const workspace = await f.ws.get('/api/social/workspace');
  const rows = f.예약.planBundle(bundle, workspace, {});
  assert.deepEqual(rows.map((r) => r.eligible), [false, false, false]);
  assert.match(rows[0].reasons.join(' '), /AI 정보 표시/);
  assert.match(rows[1].reasons.join(' '), /언어 칸/);
  const loose = f.예약.planBundle(bundle, workspace, { withoutLanguage: true, withoutAiLabel: true });
  assert.deepEqual(loose.map((r) => r.eligible), [true, true, false]);
  assert.equal('language' in loose[1].variant.options, false);
  assert.equal('madeWithAi' in loose[0].variant.options, false);
});

test('SNS 두 브랜드 편은 최종 확인(컷 전수) 통과 기록이 없거나 미흡이거나 그 뒤 영상이 바뀌면 등록하지 않는다(11-13)', async (t) => {
  const f = await fixture(t);
  const 확인 = require('../tools/lib/최종확인.js');
  const workspace = await f.ws.get('/api/social/workspace');
  const reasons = () => f.예약.planBundle(묶음.load(f.dir), workspace, {}).filter((r) => r.channel).map((r) => r.reasons.join(' '));
  assert.ok(reasons().every((r) => !/최종 확인/.test(r)), '통과 기록이 있으면 막지 않는다');
  const prepFile = path.join(f.dir, '게시', '준비.json');
  fs.writeFileSync(prepFile, JSON.stringify({ ...JSON.parse(fs.readFileSync(prepFile, 'utf8')), 작업실등록: true }));
  const root = path.join(f.root, 'docs', '마케팅');
  assert.deepEqual(f.예약.readyFolders(root).map((d) => path.basename(d)), ['yuhobuilds_시험_20261021']);
  fs.rmSync(확인.recordFile({ dir: f.dir }));
  assert.ok(reasons().every((r) => /최종 확인\(컷 전수\) 통과 기록이 없다/.test(r)));
  assert.deepEqual(f.예약.readyFolders(root), [], '최종 확인 전 편은 대기열에 넣지 않는다');
  assert.throws(() => 확인.write(묶음.load(f.dir), '미흡', '끝 3초 약함'), /--갈래가 있어야/);
  assert.throws(() => 확인.write(묶음.load(f.dir), '미흡', '끝 3초 약함', { 갈래: '없는갈래' }), /모르는 갈래/);
  확인.write(묶음.load(f.dir), '미흡', '끝 3초 약함', { 갈래: '끝약함' });
  assert.ok(reasons().every((r) => /「미흡」/.test(r) && /끝 3초 약함/.test(r)));
  assert.deepEqual(f.예약.readyFolders(root), []);
  // 11-15 「작은 흠은 올리기」 — 작은 흠만 남은 편은 등록된다. 독립 검수와 남은 흠 메모가 있어야 쓴다
  assert.throws(() => 확인.write(묶음.load(f.dir), '작은 흠', '넥타이 매듭이 컷마다 다름', { 갈래: '소품튐' }), /독립검수/);
  assert.throws(() => 확인.write(묶음.load(f.dir), '작은 흠', '흠', { 독립검수: 'Fable 5.2 — 한 번 봐서는 안 보임', 갈래: '소품튐' }), /남은 흠을 메모에/);
  확인.write(묶음.load(f.dir), '작은 흠', '넥타이 매듭이 컷마다 다름 — 다음 편 컷표 소품 칸으로', { 독립검수: 'Fable 5.2 — 한 번 봐서는 안 보임', 갈래: '소품튐,점프컷' });
  const 이력 = fs.readFileSync(확인.historyFile({ dir: f.dir }), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  assert.deepEqual(이력.slice(-2).map((x) => [x.결과, x.갈래.join('+')]), [['미흡', '끝약함'], ['작은 흠', '소품튐+점프컷']], '판정마다 이력 한 줄이 쌓인다');
  assert.ok(reasons().every((r) => !/최종 확인/.test(r)), '작은 흠 기록이면 막지 않는다');
  assert.deepEqual(f.예약.readyFolders(root).map((d) => path.basename(d)), ['yuhobuilds_시험_20261021']);
  확인.write(묶음.load(f.dir), '통과', '다시 봄', { 독립검수: 'Fable 5.2 — 다시 구울 컷 없음' });
  const video = path.join(f.dir, 'remotion', 'out', 'a_final.mp4');
  fs.appendFileSync(video, Buffer.from([0]));
  assert.ok(reasons().every((r) => /최종 확인 뒤 영상이 바뀌었다/.test(r)));
  // 통과에는 맥락 없는 독립 검수가 꼭 — 쓰기에서 막고, 손으로 쓴 옛 꼴 기록(독립검수 없음)도 등록을 막는다
  assert.throws(() => 확인.write(묶음.load(f.dir), '통과', '봄'), /독립검수/);
  fs.writeFileSync(확인.recordFile({ dir: f.dir }), JSON.stringify({ 결과: '통과', 메모: '봄', 파일: [] }));
  assert.ok(reasons().every((r) => /독립 검수가 없다/.test(r)));
  // 관문 밖: LAB 편 · 슬롯이 관문 시작 전인 편
  const prep = JSON.parse(fs.readFileSync(prepFile, 'utf8'));
  assert.equal(확인.problem({ ...묶음.load(f.dir), prep: { ...prep, 브랜드: 'LAB' } }), null);
  const before = { ...prep, 슬롯: '2026-11-13', 판: prep.판.map((p) => ({ ...p, 시각: '2026-11-13T21:00:00+09:00' })) };
  assert.equal(확인.problem({ ...묶음.load(f.dir), prep: before }), null);
  // 슬롯은 그대로 두고 판 시각만 관문 뒤로 옮긴 편은 관문에 든다
  assert.notEqual(확인.problem({ ...묶음.load(f.dir), prep: { ...prep, 슬롯: '2026-11-13' } }), null);
});

test('검사 뒤 영상이 바뀌거나 「고칠 것」이 남으면 등록하지 않는다', async (t) => {
  const f = await fixture(t);
  const prepFile = path.join(f.dir, '게시', '준비.json');
  const prep = JSON.parse(fs.readFileSync(prepFile, 'utf8'));
  fs.writeFileSync(prepFile, JSON.stringify({ ...prep, 검사: { ...prep.검사, 결과: '고칠 것' } }));
  const workspace = await f.ws.get('/api/social/workspace');
  assert.match(f.예약.planBundle(묶음.load(f.dir), workspace, {})[0].reasons.join(' '), /고칠 것/);
  fs.writeFileSync(prepFile, JSON.stringify({ ...prep, 검사: { ...prep.검사, 파일: [{ ...prep.검사.파일[0], 바이트: 1 }] } }));
  assert.match(f.예약.planBundle(묶음.load(f.dir), workspace, {})[0].reasons.join(' '), /다시 검사/);
});

test('옛 경고 기록과 이미 만든 예약 계획도 두 번째 오디오가 미달이면 원고·예약을 만들지 않는다', async t => {
  const f = await fixture(t), bundle = 묶음.load(f.dir), workspace = await f.ws.get('/api/social/workspace');
  const rows = f.예약.planBundle(bundle, workspace);
  const { path: file, rel } = rows.find(row => row.eligible).video;
  const queueFixes = () => JSON.parse(execFileSync(process.execPath, [path.join(here, '../tools/예약큐.js'), '--폴더', path.join(f.root, 'docs', '마케팅'), '--json'], { encoding: 'utf8' })).fix;
  assert.equal(queueFixes().some(item => item.folder === bundle.name), false);
  const oldRecord = structuredClone(bundle.prep);
  delete oldRecord.검사.파일[0].sha256;
  assert.match(f.예약.checkedFile(oldRecord, rel, file), /SHA-256.*다시 검사/);
  const stale = structuredClone(bundle.prep);
  stale.검사.결과 = '고칠 것';
  Object.assign(stale.검사.파일[0], { 바이트: 1, 오디오비트레이트: [{ channels: 2, actualBps: 308462 }] });
  assert.match(f.예약.checkedFile(stale, rel, file), /파일|영상이 바뀌었다/);
  const wrongReceipt = new f.예약.Workspace(f.origin, { fetchImpl: async (_url, options) => {
    for await (const chunk of options.body) assert.ok(chunk.length);
    return Response.json({ asset: { id: 'mismatch', sha256: '0'.repeat(64) } });
  } });
  await assert.rejects(wrongReceipt.upload(file, '검사'), /작업실이 받은 영상/);
  await assert.rejects(f.ws.upload(file, '검사', '0'.repeat(64)), /검사 뒤 영상/);
  const other = path.join(f.root, '두트랙.mp4');
  execFileSync('ffmpeg', ['-v', 'error', '-nostdin', '-i', file, '-map', '0:v', '-map', '0:a:0', '-map', '0:a:0',
    '-c', 'copy', '-c:a:1', 'aac', '-b:a:1', '32k', other]);
  fs.copyFileSync(other, file);
  const stat = fs.statSync(file);
  Object.assign(bundle.prep.검사.파일[0], { 바이트: stat.size, 수정: new Date(stat.mtimeMs).toISOString() });
  fs.writeFileSync(bundle.file, JSON.stringify(bundle.prep));
  assert.equal(queueFixes().find(item => item.folder === bundle.name)?.check, '고칠 것');
  assert.match(f.예약.checkedFile(bundle.prep, rel, file), /오디오 2.*모노 128kbps/);
  assert.equal(f.예약.planBundle(bundle, workspace).some(row => row.eligible), false);
  await assert.rejects(f.예약.register(bundle, f.ws, rows), /오디오 2.*모노 128kbps/);
  for (const table of ['socialMedia', 'socialPosts', 'socialPublishJobs']) assert.equal(f.app.store.all(table).length, 0);
});

test('첫 인자(명령·편 폴더)가 빠지지 않고, 명령 이름은 NFC·영어 이름도 받으며, 명령도 폴더도 아니면 자격을 읽기 전에 멈춘다(10-22 「자격」이 사라짐)', () => {
  const { 명령이름 } = require('../tools/작업실예약.js');
  assert.equal(명령이름('자격'.normalize('NFD')), '자격');
  assert.equal(명령이름('credential'), '자격');
  assert.equal(명령이름('Status'), '상태');
  assert.equal(명령이름('cancel'), '취소');
  assert.equal(명령이름('docs/마케팅/어느편'), 'docs/마케팅/어느편');
  const tool = path.join(here, '..', 'tools', '작업실예약.js');
  let out = '';
  try { execFileSync(process.execPath, [tool, '없는편_시험_20261022'], { encoding: 'utf8', stdio: 'pipe' }); assert.fail('멈춰야 한다'); } catch (error) {
    assert.equal(error.status, 2);
    out = String(error.stderr);
  }
  assert.match(out, /모르는 명령이거나 없는 편 폴더다/);
  assert.match(out, /credential/);
  assert.doesNotMatch(out, /자격이 없습니다/);
});

function queueCli(t, { records = {}, ready = false } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'workspace-queue-cli-'));
  const linkDir = path.join(root, 'links'), callsFile = path.join(root, 'calls.jsonl');
  fs.mkdirSync(path.join(root, 'tools'));
  fs.mkdirSync(path.join(root, 'docs', '마케팅'), { recursive: true });
  fs.mkdirSync(linkDir);
  for (const [name, record] of Object.entries(records)) fs.writeFileSync(path.join(linkDir, name + '.json'), JSON.stringify(record));
  if (ready) {
    const posting = path.join(root, 'docs', '마케팅', 'ready', '게시');
    fs.mkdirSync(posting, { recursive: true });
    fs.writeFileSync(path.join(posting, '준비.json'), JSON.stringify({ 작업실등록: true, 상태: '올릴 준비', 검사: { 결과: '확인할 것' } }));
  }
  // 자격 보관소·네트워크·실제 텔레그램에 닿기 전에 모두 대역으로 바꾼다.
  const preload = path.join(root, 'guards.cjs');
  fs.writeFileSync(preload, `
    const fs = require('node:fs');
    const record = (kind) => fs.appendFileSync(${JSON.stringify(callsFile)}, JSON.stringify({ kind }) + '\\n');
    require('node:child_process').spawnSync = () => { record('credential'); return { status: 1, stderr: 'CREDENTIAL_BLOCKED_BY_TEST' }; };
    global.fetch = async () => { record('fetch'); throw new Error('NETWORK_BLOCKED_BY_TEST'); };
    require(${JSON.stringify(path.join(here, '..', 'tools', 'lib', '헤르메스보내기.js'))}).보내기 = () => { record('telegram'); return { ok: true }; };
  `);
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  return {
    linkDir,
    run: (argv) => spawnSync(process.execPath, ['--require', preload, path.join(here, '..', 'tools', '작업실예약.js'), ...argv], {
      cwd: root, encoding: 'utf8', timeout: 10000, windowsHide: true,
      env: { ...process.env, SYNK_WORKSPACE_SESSION: '', SYNK_WORKSPACE_LINK_DIR: linkDir },
    }),
    calls: () => fs.existsSync(callsFile) ? fs.readFileSync(callsFile, 'utf8').trim().split('\n').map((line) => JSON.parse(line).kind) : [],
  };
}

const pendingLink = (extra = {}) => ({ 편: 'fixture', 링크: 'https://example.test/review', 판: [], 만료: new Date(Date.now() + 86400000).toISOString(), 보냄: false, ...extra });

test('빈 대기열은 자격을 읽거나 서버에 로그인하지 않고 정상 종료한다', (t) => {
  const f = queueCli(t);
  const r = f.run(['--대기열', '--실행', '--텔레그램']);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /등록할 편이 없다/);
  assert.deepEqual(f.calls(), []);
});

test('대기열 --실행 --텔레그램은 예전에 쌓인 미발송 검토 링크를 텔레그램으로 보내지 않는다(12-04 눈검수 생략)', (t) => {
  const f = queueCli(t, { records: { pending: pendingLink(), sent: pendingLink({ 보냄: true }), expired: pendingLink({ 만료: '2000-01-01T00:00:00Z' }) } });
  const file = path.join(f.linkDir, 'pending.json'), before = fs.readFileSync(file);
  for (let i = 0; i < 2; i++) {
    const r = f.run(['--대기열', '--실행', '--텔레그램']);
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /등록할 편이 없다/);
  }
  assert.equal(f.calls().includes('telegram'), false, '승인 요청 텔레그램이 나가지 않는다');
  assert.deepEqual(fs.readFileSync(file), before, '링크 기록을 고치지 않는다');
});

test('--대기열과 --검토링크를 함께 주면 USAGE(종료 2)로 거절한다 — 대기열은 언제나 자동 게시', (t) => {
  const f = queueCli(t);
  const r = f.run(['--대기열', '--실행', '--검토링크']);
  assert.equal(r.status, 2, r.stderr);
  assert.match(r.stderr, /--대기열은 언제나 자동 게시 예약이다/);
  assert.deepEqual(f.calls(), []);
});

test('빈 대기열 미리보기는 미발송 링크도 보내거나 고치지 않는다', (t) => {
  const f = queueCli(t, { records: { pending: pendingLink() } });
  const file = path.join(f.linkDir, 'pending.json'), before = fs.readFileSync(file);
  const r = f.run(['--대기열', '--텔레그램']);
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(f.calls(), []);
  assert.deepEqual(fs.readFileSync(file), before);
});

test('등록할 편이 있으면 인증 실패를 빈 대기열 성공으로 숨기지 않는다', (t) => {
  const f = queueCli(t, { ready: true, records: { pending: pendingLink() } });
  const r = f.run(['--대기열', '--실행', '--텔레그램']);
  assert.equal(r.status, process.platform === 'win32' ? 1 : 3, r.stderr);
  assert.doesNotMatch(r.stdout, /등록할 편이 없다/);
  assert.deepEqual(f.calls(), process.platform === 'win32' ? ['credential'] : []);
  if (process.platform === 'win32') assert.match(r.stderr, /CREDENTIAL_BLOCKED_BY_TEST/);
  assert.equal(JSON.parse(fs.readFileSync(path.join(f.linkDir, 'pending.json'), 'utf8')).보냄, false);
});

test('승인 하나로 함께 거는 판(10-26 유호님) — 작업실 판과 같은 원본 영상의 페북 · 틱톡 · 텔레그램만, 다른 렌더 · 글 판은 따로, 텔레그램 승인 요청에 두 줄', async (t) => {
  const 예약 = require('../tools/작업실예약.js');
  const row = (account, platform, file, eligible = false) => ({ account, platform, time: '2026-10-30T12:00:00Z', eligible, plate: { video: file ? { path: file } : null }, ...(eligible ? { video: { path: file } } : {}) });
  const rows = [row('lab-instagram', 'instagram', '/v/mn.mp4', true), row('lab-facebook', 'facebook', '/v/mn.mp4'), row('lab-tiktok', 'tiktok', '/v/mn.mp4'),
    row('lab-telegram', 'telegram', '/v/mn.mp4'), row('lab-mm-tiktok', 'tiktok', '/v/mm.mp4'), row('lab-cn-xiaohongshu', 'xiaohongshu', '/v/mn.mp4'),
    row('yuhobuilds-x', 'x', '/v/mn.mp4'), row('shift-tistory', 'tistory', null)];
  const c = 예약.companions(rows);
  assert.deepEqual(c.함께.map((p) => p.계정), ['lab-facebook', 'lab-tiktok', 'lab-telegram']);
  assert.deepEqual(c.따로.map((p) => p.계정), ['lab-mm-tiktok', 'lab-cn-xiaohongshu', 'yuhobuilds-x', 'shift-tistory']);

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), '작업실예약-함께-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'a.json');
  fs.writeFileSync(file, JSON.stringify({ ...pendingLink(), 제목: '시험 편', 판: [{ 계정: 'lab-instagram', 시각: '2026-10-30T12:00:00Z' }], ...c }));
  const 헤르메스 = require('../tools/lib/헤르메스보내기.js');
  const original = 헤르메스.보내기;
  let text = null;
  헤르메스.보내기 = (_exe, _to, body) => { text = body; return { ok: true }; };
  t.after(() => { 헤르메스.보내기 = original; });
  // 기본 호출은 눈검수 생략(12-04)으로 보내지 않고 기록도 고치지 않는다
  assert.equal(await 예약.sendLink(file), false);
  assert.equal(text, null);
  assert.equal(JSON.parse(fs.readFileSync(file, 'utf8')).보냄, false);
  assert.equal(await 예약.resendPending(), 0);
  assert.equal(text, null);
  // --검토링크 손 등록만 allowReviewAlert로 보낸다
  assert.equal(await 예약.sendLink(file, { allowReviewAlert: true }), true);
  assert.equal(JSON.parse(fs.readFileSync(file, 'utf8')).보냄, true);
  assert.match(text, /^승인하시면 같은 영상으로 함께 걸어요: lab-facebook 10-30 21:00 · lab-tiktok 10-30 21:00 · lab-telegram 10-30 21:00$/m);
  assert.match(text, /^「올려」를 따로 받는 판: lab-mm-tiktok 10-30 21:00 · lab-cn-xiaohongshu 10-30 21:00 · yuhobuilds-x 10-30 21:00 · shift-tistory 10-30 21:00$/m);
});

test('핸들 없이 /channel/UC… 주소로 등록한 유튜브도 직접 게시 연결의 외부 채널 ID로 작업실 채널을 찾는다(12-03)', () => {
  const { matchChannel } = require('../tools/작업실예약.js');
  const ID = 'UCgVd9xnRPn28UaaRFxR0ARQ';
  const account = { platform: 'youtube', expectedChannelId: ID };
  // 회사 서버 capability: integrationId = provider:accountId:version, profile = handle || accountId
  const yt = (id, extra = {}) => ({ id, platform: 'youtube', name: '', url: '', capability: { connection: { integrationId: `youtube-direct:${ID}:ver-1`, profile: ID } }, ...extra });
  const hit = yt('ch-mx');
  assert.deepEqual(matchChannel(account, 'youtube', [hit]), { channel: hit });
  // profile 없이 integrationId 가운데 조각만 맞아도, 옛 시험처럼 integrationId 전체가 ID여도 찾는다
  const middleOnly = yt('ch-mid', { capability: { connection: { integrationId: `youtube-direct:${ID}:ver-2` } } });
  assert.equal(matchChannel(account, 'youtube', [middleOnly]).channel, middleOnly);
  const legacy = yt('ch-old', { capability: { connection: { integrationId: ID } } });
  assert.equal(matchChannel(account, 'youtube', [legacy]).channel, legacy);
  // 다른 공급자 이름이나 조각 수가 다른 integrationId는 가운데 조각이 같아도 잡지 않는다
  assert.equal(matchChannel(account, 'youtube', [yt('ch-x', { capability: { connection: { integrationId: `postiz:${ID}:ver-1` } } })]).channel, null);
  assert.equal(matchChannel(account, 'youtube', [yt('ch-y', { capability: { connection: { integrationId: `youtube-direct:${ID}` } } })]).channel, null);

  const none = (channels, label) => {
    const r = matchChannel(account, 'youtube', channels);
    assert.equal(r.channel, null, label);
    assert.equal(r.reason, `작업실에 ${ID} 채널이 없다`, label);
  };
  none([yt('ch-other', { capability: { connection: { integrationId: 'youtube-direct:UCotherChannelId000000000:ver-1', profile: 'UCotherChannelId000000000' } } })], '다른 채널 ID');
  none([yt('ch-ig', { platform: 'instagram' })], '다른 플랫폼');
  none([yt('ch-off', { active: false })], '꺼진 채널');
  none([], '빈 목록');

  const dup = matchChannel(account, 'youtube', [yt('ch-a'), yt('ch-b')]);
  assert.equal(dup.channel, null);
  assert.equal(dup.reason, `작업실에 ${ID} 채널이 2개 있다`);
  // 핸들이 있는 계정은 사유에도 핸들을 쓴다
  assert.equal(matchChannel({ ...account, handle: '@lab_mx' }, 'youtube', [yt('ch-a'), yt('ch-b')]).reason, '작업실에 @lab_mx 채널이 2개 있다');
});

test('GB2 — status()가 서버 응답을 기다리는 사이 끼어든 취소(취소됨)는 늦게 도착한 응답(예약됨 · 승인 대기 · 보내는 중 · 확인 필요 · 작업 없음)이 덮지 못한다', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), '작업실예약-취소-'));
  try {
    const { mergeResults, status } = require('../tools/작업실예약.js');
    const dir = path.join(root, '편');
    fs.mkdirSync(path.join(dir, '게시'), { recursive: true });
    const file = path.join(dir, '게시', '게시결과.json');
    const bundle = { dir, name: '편' };
    fs.writeFileSync(path.join(dir, '게시', '작업실.json'), JSON.stringify({ postId: 'P1', 판: [{ 계정: 'a-youtube', 채널: 'ch1', 작업: 'job-1', 시각: '2026-12-07T00:00:00.000Z' }] }));
    const 읽기 = () => JSON.parse(fs.readFileSync(file, 'utf8')).판.find((p) => p.작업 === 'job-1');
    const 서버 = { '예약됨': { status: 'scheduled' }, '승인 대기': { status: 'scheduled', reviewWaiting: true }, '보내는 중': { status: 'publishing' },
      '확인 필요': { status: 'unknown' }, '작업 없음': null };
    for (const [늦은상태, job] of Object.entries(서버)) {
      fs.writeFileSync(file, JSON.stringify({ 판: [{ 계정: 'a-youtube', 상태: '예약됨', 방법: '작업실', 작업: 'job-1' }] }, null, 2) + '\n');
      // status()가 서버 응답을 기다리는 동안 cancel()이 먼저 취소됨으로 마감한다
      const ws = { get: async () => {
        mergeResults(bundle, [{ 계정: 'a-youtube', 상태: '취소됨', 방법: '작업실', 작업: 'job-1' }]);
        return { jobs: job ? [{ id: 'job-1', channelId: 'ch1', ...job }] : [] };
      } };
      const r = await status(bundle, ws);
      assert.equal(r.rows[0].상태, 늦은상태, '서버 응답 자체는 그 상태다');
      assert.equal(읽기().상태, '취소됨', 늦은상태);
      assert.equal(JSON.parse(fs.readFileSync(file, 'utf8')).판.length, 1);
    }
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

test('GA2 · CA1 — 요청 전부터 취소됨이던 줄의 재예약(예약됨)과 실제 공개(게시됨) 응답은 정상 반영하고, 끼어든 취소 뒤의 게시됨도 반영한다', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), '작업실예약-재예약-'));
  try {
    const { mergeResults, status } = require('../tools/작업실예약.js');
    const dir = path.join(root, '편');
    fs.mkdirSync(path.join(dir, '게시'), { recursive: true });
    const file = path.join(dir, '게시', '게시결과.json');
    const bundle = { dir, name: '편' };
    fs.writeFileSync(path.join(dir, '게시', '작업실.json'), JSON.stringify({ postId: 'P1', 판: [{ 계정: 'a-youtube', 채널: 'ch1', 작업: 'job-1', 시각: '2026-12-07T00:00:00.000Z' }] }));
    const 읽기 = () => JSON.parse(fs.readFileSync(file, 'utf8')).판.find((p) => p.작업 === 'job-1');
    const 취소된줄 = () => fs.writeFileSync(file, JSON.stringify({ 판: [{ 계정: 'a-youtube', 상태: '취소됨', 방법: '작업실', 작업: 'job-1' }] }, null, 2) + '\n');
    // CA1 — mergeResults 자체는 취소됨을 무조건 지키지 않는다(같은 작업ID 재예약)
    취소된줄();
    mergeResults(bundle, [{ 계정: 'a-youtube', 상태: '예약됨', 방법: '작업실', 작업: 'job-1' }]);
    assert.equal(읽기().상태, '예약됨');
    // GA2 — 이미 취소됨이 된 뒤 status()가 본 재예약 · 실제 공개는 반영한다
    for (const [job, 기대] of [[{ status: 'scheduled' }, '예약됨'], [{ status: 'scheduled', reviewWaiting: true }, '승인 대기'], [{ status: 'published', publishedAt: '2026-12-07T00:00:05.000Z' }, '게시됨']]) {
      취소된줄();
      await status(bundle, { get: async () => ({ jobs: [{ id: 'job-1', channelId: 'ch1', ...job }] }) });
      assert.equal(읽기().상태, 기대, 기대);
    }
    // 요청 중에 취소가 끼어들었어도 실제 공개(게시됨)는 반영한다
    fs.writeFileSync(file, JSON.stringify({ 판: [{ 계정: 'a-youtube', 상태: '예약됨', 방법: '작업실', 작업: 'job-1' }] }, null, 2) + '\n');
    await status(bundle, { get: async () => {
      mergeResults(bundle, [{ 계정: 'a-youtube', 상태: '취소됨', 방법: '작업실', 작업: 'job-1' }]);
      return { jobs: [{ id: 'job-1', channelId: 'ch1', status: 'published' }] };
    } });
    assert.equal(읽기().상태, '게시됨');
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

test('GA4(r2) — 상태 --캐시(jobs)는 지금 취소됨인 줄을 취소 전에 읽어 둔 오래된 캐시의 예약됨 · 승인 대기 등으로 되돌리지 않는다(게시됨은 반영)', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), '작업실예약-캐시취소-'));
  try {
    const { status } = require('../tools/작업실예약.js');
    const dir = path.join(root, '편');
    fs.mkdirSync(path.join(dir, '게시'), { recursive: true });
    const file = path.join(dir, '게시', '게시결과.json');
    const bundle = { dir, name: '편' };
    fs.writeFileSync(path.join(dir, '게시', '작업실.json'), JSON.stringify({ postId: 'P1', 판: [{ 계정: 'a-youtube', 채널: 'ch1', 작업: 'job-1', 시각: '2026-12-07T00:00:00.000Z' }] }));
    const 읽기 = () => JSON.parse(fs.readFileSync(file, 'utf8')).판.find((p) => p.작업 === 'job-1');
    for (const [job, 기대] of [[{ status: 'scheduled' }, '취소됨'], [{ status: 'scheduled', reviewWaiting: true }, '취소됨'], [{ status: 'publishing' }, '취소됨'],
      [{ status: 'scheduled', updatedAt: '2099-01-01T00:00:00.000Z' }, '취소됨'], [{ status: 'published', publishedAt: '2026-12-07T00:00:05.000Z' }, '게시됨']]) {
      // 요청 전부터 취소됨이던 줄(취소 전에 받아 둔 캐시)
      fs.writeFileSync(file, JSON.stringify({ 판: [{ 계정: 'a-youtube', 상태: '취소됨', 방법: '작업실', 작업: 'job-1', 취소시각: '2026-12-06T00:00:00.000Z' }] }, null, 2) + '\n');
      await status(bundle, null, { jobs: [{ id: 'job-1', postId: 'P1', channelId: 'ch1', ...job }] });
      assert.equal(읽기().상태, 기대, JSON.stringify(job));
    }
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

test('GA7(r2) — 실시간 조회 중 끼어든 취소 뒤에는 서버 갱신 시각이 취소 시각보다 분명히 늦은 재예약만 반영하고, 시각 근거가 없거나 이전이면 거른다', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), '작업실예약-취소시각-'));
  try {
    const { mergeResults, status } = require('../tools/작업실예약.js');
    const dir = path.join(root, '편');
    fs.mkdirSync(path.join(dir, '게시'), { recursive: true });
    const file = path.join(dir, '게시', '게시결과.json');
    const bundle = { dir, name: '편' };
    fs.writeFileSync(path.join(dir, '게시', '작업실.json'), JSON.stringify({ postId: 'P1', 판: [{ 계정: 'a-youtube', 채널: 'ch1', 작업: 'job-1', 시각: '2026-12-07T00:00:00.000Z' }] }));
    const 읽기 = () => JSON.parse(fs.readFileSync(file, 'utf8')).판.find((p) => p.작업 === 'job-1');
    const 취소시각 = '2026-12-06T10:00:00.000Z';
    const 경우 = [
      [{ 취소시각 }, '2026-12-06T10:00:01.000Z', '예약됨'],   // 취소 뒤 서버 재예약
      [{ 취소시각 }, '2026-12-06T09:59:59.000Z', '취소됨'],   // 취소 전 갱신 — 지연 응답
      [{ 취소시각 }, 취소시각, '취소됨'],                      // 같은 시각은 분명히 늦지 않다
      [{ 취소시각 }, null, '취소됨'],                          // 서버 시각 근거 없음
      [{}, '2026-12-06T10:00:01.000Z', '취소됨'],              // 로컬 취소 시각 근거 없음
    ];
    for (const [취소칸, updatedAt, 기대] of 경우) {
      fs.writeFileSync(file, JSON.stringify({ 판: [{ 계정: 'a-youtube', 상태: '예약됨', 방법: '작업실', 작업: 'job-1' }] }, null, 2) + '\n');
      const ws = { get: async () => {
        mergeResults(bundle, [{ 계정: 'a-youtube', 상태: '취소됨', 방법: '작업실', 작업: 'job-1', ...취소칸 }]);
        return { jobs: [{ id: 'job-1', channelId: 'ch1', status: 'scheduled', ...(updatedAt ? { updatedAt } : {}) }] };
      } };
      await status(bundle, ws);
      assert.equal(읽기().상태, 기대, `${JSON.stringify(취소칸)} ${updatedAt}`);
    }
    // 게시결과에 취소시각이 없는 옛 취소 줄은 cancel()이 남긴 작업실_취소_<시각>.json 이름의 시각을 쓴다
    fs.writeFileSync(path.join(dir, '게시', '작업실_취소_2026-12-06T100000000Z.json'), '{}');
    for (const [updatedAt, 기대] of [['2026-12-06T10:00:01.000Z', '예약됨'], ['2026-12-06T09:00:00.000Z', '취소됨']]) {
      fs.writeFileSync(file, JSON.stringify({ 판: [{ 계정: 'a-youtube', 상태: '예약됨', 방법: '작업실', 작업: 'job-1' }] }, null, 2) + '\n');
      await status(bundle, { get: async () => {
        mergeResults(bundle, [{ 계정: 'a-youtube', 상태: '취소됨', 방법: '작업실', 작업: 'job-1' }]);
        return { jobs: [{ id: 'job-1', channelId: 'ch1', status: 'scheduled', updatedAt }] };
      } });
      assert.equal(읽기().상태, 기대, updatedAt);
    }
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

test('Phase 2: 손글씨이름 편은 nameRequestPost: true를 게시물 등록에 실어 보내고 일반 편은 필드를 생략한다', async (t) => {
  const f = await fixture(t);
  const { isNameRequestBundle, explicitNameRequestField } = f.예약;
  assert.deepEqual(explicitNameRequestField({ name: '일반편', prep: { 형식: '이야기' } }), {});
  assert.deepEqual(explicitNameRequestField({ name: '일반편', prep: { 댓글이름요청: true } }), { nameRequestPost: true });
  assert.deepEqual(explicitNameRequestField({ name: 'LAB_손글씨이름_아누진_mn_20261209', prep: { 댓글이름요청: false } }), { nameRequestPost: false }, '명시 false가 폴더/형식 추론보다 우선');
  assert.equal(isNameRequestBundle({ name: 'LAB_손글씨이름_아누진_mn_20261209', prep: {} }), true);
  assert.equal(isNameRequestBundle({ name: '일반편', prep: { 형식: '손글씨이름' } }), true);
  assert.equal(isNameRequestBundle({ name: '일반편', prep: { 손글씨이름: { 이름: 'Анужин' } } }), true);
  assert.equal(isNameRequestBundle({ name: '일반편', prep: {} }), false);
  // 1) 일반 편 등록: socialPosts에 nameRequestPost 키가 없다
  const normalDone = await f.예약.register(묶음.load(f.dir), f.ws, f.예약.planBundle(묶음.load(f.dir), await f.ws.get('/api/social/workspace'), {}), {});
  assert.equal('nameRequestPost' in f.app.store.get('socialPosts', normalDone.post.id), false);
  // 2) 손글씨이름 편 등록: 댓글이름요청: true -> socialPosts · job.snapshot.post 모두 nameRequestPost: true
  const f2 = await fixture(t, { brand: 'LAB', folder: 'LAB_손글씨이름_아누진_mn_20261209' });
  const prepFile = path.join(f2.dir, '게시', '준비.json');
  const prep = JSON.parse(fs.readFileSync(prepFile, 'utf8'));
  prep.형식 = '손글씨이름';
  prep.댓글이름요청 = true;
  fs.writeFileSync(prepFile, JSON.stringify(prep, null, 2));
  const namedBundle = 묶음.load(f2.dir);
  const namedDone = await f2.예약.register(namedBundle, f2.ws, f2.예약.planBundle(namedBundle, await f2.ws.get('/api/social/workspace'), {}), {});
  assert.equal(f2.app.store.get('socialPosts', namedDone.post.id).nameRequestPost, true);
  const namedJobs = f2.app.store.all('socialPublishJobs').filter((j) => j.postId === namedDone.post.id);
  assert.ok(namedJobs.length > 0 && namedJobs.every((j) => j.snapshot?.post?.nameRequestPost === true));
  // GB6 / B5 / GC5: 비불리언 댓글이름요청/nameRequestPost(null 포함)은 planBundle 미리보기에서 eligible: false로 막고 register 전에 INVALID_PREP으로 거절한다
  for (const field of ['댓글이름요청', 'nameRequestPost']) {
    for (const bad of [null, 'true', 'false', 1, 0, {}]) {
      assert.throws(() => explicitNameRequestField({ name: 'LAB_손글씨이름_오류_mn_20261209', prep: { [field]: bad } }), { code: 'INVALID_PREP' }, `${field}=${JSON.stringify(bad)}`);
    }
    for (const badVal of [null, 'false']) {
      const fBad = await fixture(t, { brand: 'LAB', folder: `LAB_손글씨이름_오류_${field}_${String(badVal)}_20261209` });
      const badPrepFile = path.join(fBad.dir, '게시', '준비.json');
      const badPrep = JSON.parse(fs.readFileSync(badPrepFile, 'utf8'));
      badPrep[field] = badVal;
      fs.writeFileSync(badPrepFile, JSON.stringify(badPrep, null, 2));
      const badBundle = 묶음.load(fBad.dir);
      const badRows = fBad.예약.planBundle(badBundle, await fBad.ws.get('/api/social/workspace'), {});
      assert.ok(badRows.length > 0 && badRows.every((r) => r.eligible === false && r.reasons.some((m) => m.includes('불리언'))), `GC5: planBundle blocks ${field}=${JSON.stringify(badVal)}`);
      await assert.rejects(() => fBad.예약.register(badBundle, fBad.ws, badRows, {}), { code: 'INVALID_PREP' });
      assert.equal(fBad.app.store.all('socialPosts').length, 0, `${field}: socialPosts 생성 없음`);
      assert.equal(fBad.app.store.all('socialMedia').length, 0, `${field}: 미디어 업로드 없음`);
      assert.equal(fs.existsSync(path.join(fBad.dir, '게시', '작업실.json')), false, `${field}: 작업실.json 미생성`);
    }
  }
});

test('예약 도구는 서버를 불러오지 않고 월별 이름과 날짜별 이름의 범위를 검증한다', () => {
  const tool = require.resolve('../tools/작업실예약.js');
  const { parseBirthdayKoreanNameTableFromBundle: parse } = require(tool);
  assert.equal(require.cache[tool].children.some(m => m.filename.endsWith('social-publishing.mjs')), false);
  const cells = (start, size) => Object.fromEntries(Array.from({ length: size }, (_, i) => [start + i, { ko: '김', mn: 'ӨүЁ' }]));
  const months = cells(1, 12), days = cells(1, 31), lastDigits = cells(0, 10);
  const read = birthdayKoreanNameTable => parse(null, { birthdayKoreanNameTable });
  for (const table of [{ months, days }, { months, lastDigits }]) {
    const result = read(table);
    assert.deepEqual(result, table);
    assert.notEqual(result.months[1], months[1]);
  }
  for (const bad of [
    { months }, { months, days, lastDigits }, { months, days, extra: 1 }, { months, days: cells(0, 31) },
    { months, lastDigits: cells(1, 10) }, { months: cells(0, 12), days }, { months: cells(1, 11), days },
    ...[{ ko: '김지안' }, { ko: 'A' }, { ko: '김', mn: 'Kim' }, { ko: '김', mn: 'ө'.repeat(17) }, { ko: '김', extra: 1 }]
      .map(cell => ({ months: { ...months, 1: cell }, days })),
  ]) assert.throws(() => read(bad), { code: 'INVALID_PREP' });
});

test('생일 편은 원고와 같은 표만 등록하고 빠진 칸이나 모순이 있으면 업로드 전에 멈춘다', async t => {
  const f = await fixture(t, { brand: 'LAB', folder: 'LAB_참여그래픽_생일한국이름_mn_20261210' });
  const { explicitPostMetaFields: meta, planBundle, register } = f.예약;
  const bundle = 묶음.load(f.dir), workspace = await f.ws.get('/api/social/workspace');
  const play = path.join(f.dir, 'remotion', 'src', 'play');
  fs.mkdirSync(play, { recursive: true });
  const months = Array.from({ length: 6 }, (_, i) => ({ label: [i + 1, i + 7].map(n => String(n).padStart(2, '0')).join(' · '), ko: '한', cyrl: 'Хан' }));
  const digits = Array.from({ length: 10 }, (_, i) => ({ digit: String(i), ko: '지우', cyrl: 'Жиү' }));
  const caption = 'const caption = `https://example.org/x /* 설명 */`; /* 표시 문구 */ ';
  const config = (reading, count = 6) => {
    const rows = arr => JSON.stringify(arr.map(({ cyrl, ...r }) => ({ ...r, reading: reading || cyrl })));
    fs.writeFileSync(path.join(play, 'config.ts'), caption + `export const DATA = { monthPairs: ${rows(months.slice(0, count))}, dayDigits: ${rows(digits)} };`);
  };
  const invalid = { code: 'INVALID_PREP' };
  for (const key of ['nameRequestPost', '댓글이름요청', 'dateRequestPost', 'koreanNamePost']) {
    for (const bad of [null, 'false', 1]) assert.throws(() => meta({ [key]: bad }), invalid);
  }
  for (const key of ['dateRequestPost', 'nameRequestPost', '댓글이름요청'])
    assert.throws(() => meta({ ...bundle, prep: { [key]: true } }), invalid);
  assert.throws(() => meta({ nameRequestPost: true, dateRequestPost: true }), invalid);
  assert.throws(() => meta({ birthdayKoreanNameTable: {} }), invalid);
  assert.deepEqual(meta({ ...bundle, prep: { koreanNamePost: false, dateRequestPost: true } }), { koreanNamePost: false, dateRequestPost: true });
  for (const missing of [true, false]) {
    if (!missing) config('', 5);
    const rows = planBundle(bundle, workspace);
    assert.ok(rows.length && rows.every(r => !r.eligible && r.reasons.some(reason => reason.includes('생일 이름표'))));
    await assert.rejects(() => register(bundle, f.ws, rows), invalid);
    assert.equal(f.app.store.all('socialMedia').length, 0);
  }
  fs.writeFileSync(path.join(play, 'copy.ts'), caption + `export const MONTHS: MonthCell[] = ${JSON.stringify(months)}; export const DAYS = ${JSON.stringify(digits)};`);
  fs.writeFileSync(path.join(play, 'config.ts'), '// 옛 편');
  const table = meta(bundle).birthdayKoreanNameTable;
  assert.deepEqual(table.months[7], { ko: '한', mn: 'Хан' });
  assert.deepEqual(table.lastDigits[0], { ko: '지우', mn: 'Жиү' });
  config('', 4);
  assert.throws(() => meta(bundle), invalid, '깨진 config.ts 대신 다른 표를 쓰지 않는다');
  const prepPath = path.join(f.dir, '게시', '준비.json');
  fs.writeFileSync(prepPath, JSON.stringify({ ...bundle.prep, birthdayKoreanNameTable: table }));
  assert.deepEqual(f.예약.parseBirthdayKoreanNameTableFromBundle(f.dir), table);
  fs.writeFileSync(prepPath, JSON.stringify(bundle.prep));
  config('Han');
  assert.deepEqual(meta(bundle).birthdayKoreanNameTable.months[1], { ko: '한' });
  for (const flag of [{ 포맷: '생일한국이름' }, { 참여포맷: '생일한국이름' }, { koreanNamePost: true }])
    assert.deepEqual(meta({ ...flag, birthdayKoreanNameTable: table, 댓글이름요청: false }),
      { koreanNamePost: true, dateRequestPost: false, birthdayKoreanNameTable: table, nameRequestPost: false });
  config('');
  const result = await register(bundle, f.ws, planBundle(bundle, workspace));
  const post = f.app.store.get('socialPosts', result.post.id);
  assert.equal(post.koreanNamePost, true);
  assert.equal(post.dateRequestPost, false);
  assert.deepEqual(post.birthdayKoreanNameTable, table);
  assert.deepEqual(f.app.store.all('socialPublishJobs')[0].snapshot.post.birthdayKoreanNameTable, table);
});

// ── 인스타 표지 그림(12-25) ──
// 편의 표지는 PNG가 많다. 서버로는 JPEG로 바뀐 그림이 영상과 함께 가고, 못 실으면 표지 없이 걸되 까닭을 남겨 아침 점검이 알린다.
function withCover(f, make = (file) => execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc2=s=1080x1920', '-frames:v', '1', file]), 덧 = {}) {
  const file = path.join(f.dir, '게시', '01-ig', 'cover.png');
  fs.rmSync(file, { force: true });
  make(file);
  const prepFile = path.join(f.dir, '게시', '준비.json');
  const prep = JSON.parse(fs.readFileSync(prepFile, 'utf8'));
  Object.assign(prep.판[0], { 표지: '게시/01-ig/cover.png', ...덧 });
  fs.writeFileSync(prepFile, JSON.stringify(prep, null, 2));
  const bundle = 묶음.load(f.dir);
  require('../tools/lib/최종확인.js').write(bundle, '통과', '시험 — 표지를 넣고 다시 통과', { 독립검수: '시험 — 맥락 없는 눈 통과' });
  return bundle;
}
const resultRows = (f, 계정 = 'yuhobuilds-instagram') => JSON.parse(fs.readFileSync(path.join(f.dir, '게시', '게시결과.json'), 'utf8')).판.filter((p) => p.계정 === 계정);

test('인스타 표지 그림은 JPEG로 바뀌어 릴스와 함께 나가고, 인스타그램이 받지 않은 때만 게시결과에 빠짐으로 남는다(12-25)', async (t) => {
  const f = await fixture(t, { coverMediaTypes: ['image/jpeg'] });
  const bundle = withCover(f, undefined, { 표지시각: 1.5 });
  const rows = f.예약.planBundle(bundle, await f.ws.get('/api/social/workspace'), {});
  assert.equal(rows[0].cover.rel, 'docs/마케팅/yuhobuilds_시험_20261021/게시/01-ig/cover.png');
  assert.equal(rows[0].coverMissed, undefined);
  assert.equal('cover' in rows[1], false, '유튜브 판에는 싣지 않는다');
  assert.equal(rows[0].notes.some((n) => /표지/.test(n)), false);
  await f.예약.register(bundle, f.ws, rows, {});
  const [row] = resultRows(f);
  assert.equal('coverSkipped' in row || '표지빠짐' in row, false);
  const state = JSON.parse(fs.readFileSync(path.join(f.dir, '게시', '작업실.json'), 'utf8'));
  assert.deepEqual(Object.keys(state.자산), ['docs/마케팅/yuhobuilds_시험_20261021/remotion/out/a_final.mp4', '표지 ' + rows[0].cover.rel]);
  const asset = f.app.store.get('socialMedia', state.자산['표지 ' + rows[0].cover.rel]);
  assert.deepEqual([asset.mimeType, asset.fileName, asset.width, asset.height], ['image/jpeg', 'cover.jpg', 1080, 1920]);

  f.server.answer = { coverDropped: true };
  f.setTime(new Date(Date.parse(rows[0].time) + 30000).toISOString());
  await f.app.scanSocialPublishing();
  const ig = f.sent.find((s) => s.channel === 'ig');
  assert.equal(ig.cover.sha256, asset.sha256);
  assert.equal(ig.options.thumbnailTimestamp, 1500, '그림이 빠졌을 때 쓸 장면도 함께 간다');
  assert.equal(f.sent.find((s) => s.channel === 'yt').cover, undefined);
  await f.예약.status(bundle, f.ws);
  const [after] = resultRows(f);
  assert.equal(after.상태, '게시됨');
  assert.equal(after.coverSkipped, true);
  assert.deepEqual(after.표지빠짐, { 때: after.게시관측시각, 까닭: '인스타그램이 표지 그림을 받지 않음' });
  assert.equal('표지빠짐' in resultRows(f, 'yuhobuilds-youtube')[0], false);
});

test('표지 그림을 실을 수 없으면 표지 없이 예약하고 까닭을 남기며, 다시 걸어 실으면 새 줄에는 남지 않는다(12-25)', async (t) => {
  const f = await fixture(t);
  const 연결 = (덧 = {}) => Object.assign(Object.create(f.ws), 덧);
  let 영상; // 영상 올리기는 위 시험이 본다. 여기서는 한 번 올린 영상을 다시 쓴다.
  const upload = async (...a) => (영상 ??= await f.ws.upload(...a));
  const 걸기 = async (bundle, ws = 연결()) => {
    ws.upload = upload;
    await f.예약.register(bundle, ws, f.예약.planBundle(bundle, await f.ws.get('/api/social/workspace'), {}), {});
    const live = f.app.store.all('socialPublishJobs').filter((j) => j.channelId === 'ig' && j.status === 'scheduled');
    assert.equal(live.length, 1, '표지가 없어도 예약은 걸린다');
    const row = resultRows(f).at(-1);
    assert.equal(row.작업, live[0].id);
    await f.예약.cancel(bundle, f.ws);
    return { row, cover: live[0].snapshot.variant.cover };
  };
  const 빠짐 = ({ row, cover }, 까닭) => {
    assert.equal(cover, undefined);
    assert.equal(row.coverSkipped, true);
    assert.match(row.표지빠짐.까닭, 까닭);
    assert.ok(Math.abs(Date.parse(row.표지빠짐.때) - Date.now()) < 120000);
  };
  const 글파일 = (file) => fs.writeFileSync(file, '그림이 아닌 글');
  빠짐(await 걸기(withCover(f, 글파일)), /^작업실 서버가 표지 그림을 함께 보내지 못함$/); // 표지를 모르는 옛 서버
  f.server.coverMediaTypes = ['image/jpeg'];
  빠짐(await 걸기(withCover(f, 글파일)), /^표지 그림을 JPEG로 바꾸지 못함$/);
  빠짐(await 걸기(withCover(f, () => {})), /^표지 파일이 없음$/);

  const bundle = withCover(f);
  const 가로챔 = (answer) => 연결({ fetch: (url, init) => (init?.headers?.['content-type'] === 'image/jpeg' ? answer() : fetch(url, init)) });
  빠짐(await 걸기(bundle, 가로챔(async () => new Response(JSON.stringify({ error: '파일 형식이 달라요.' }), { status: 415 }))), /^표지 올리기 실패\(415\): 파일 형식이 달라요\.$/);

  // 연결이 끊긴 것이면 원고를 만들지 않고 멈춘다. 기록도 거두어 다음 회차가 처음부터 다시 한다.
  const posts = f.app.store.all('socialPosts').length;
  await assert.rejects(걸기(bundle, 가로챔(async () => { throw new TypeError('fetch failed'); })), /fetch failed/);
  assert.equal(f.app.store.all('socialPosts').length, posts);
  assert.equal(fs.existsSync(path.join(f.dir, '게시', '작업실.json')), false);
  // 변환 도구가 돌지 않는 것도, 계획(최종 확인 대조) 뒤에 표지가 바뀐 것도 표지만 빼고 넘어가지 않고 멈춘다.
  const 쓰던것 = process.env.SYNK_FFMPEG_EXE;
  process.env.SYNK_FFMPEG_EXE = path.join(f.root, '없는-ffmpeg');
  try { await assert.rejects(걸기(bundle), /표지 변환을 돌리지 못함\(ENOENT\)/); } finally {
    if (쓰던것 === undefined) delete process.env.SYNK_FFMPEG_EXE; else process.env.SYNK_FFMPEG_EXE = 쓰던것;
  }
  const 계획 = f.예약.planBundle(bundle, await f.ws.get('/api/social/workspace'), {}), 원본 = fs.readFileSync(계획[0].cover.path);
  fs.appendFileSync(계획[0].cover.path, '바뀐 표지');
  await assert.rejects(f.예약.register(bundle, 연결({ upload }), 계획, {}), /검사 뒤 표지가 바뀌었다/);
  fs.writeFileSync(계획[0].cover.path, 원본);
  assert.equal(f.app.store.all('socialPosts').length, posts);
  assert.equal(fs.existsSync(path.join(f.dir, '게시', '작업실.json')), false);
  const { row, cover } = await 걸기(bundle);
  assert.equal(cover.mimeType, 'image/jpeg');
  assert.equal('coverSkipped' in row || '표지빠짐' in row, false);
  // 표지 칸이 영상 파일을 가리키면 첫 장면을 JPEG로 따로 올린다(영상 자산을 표지로 잘못 쓰지 않는다).
  assert.equal((await 걸기(withCover(f, undefined, { 표지: 'docs/마케팅/yuhobuilds_시험_20261021/remotion/out/a_final.mp4' }))).cover.mimeType, 'image/jpeg');
});
