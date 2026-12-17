import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import http from 'node:http';
import { once } from 'node:events';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import capture from '../tools/lib/고유학습포집.js';
import bridge from '../tools/lib/판단모델연결.js';
import perf from '../tools/게시성과.js';
import receiver from '../tools/서버자동화/받기.cjs';
import * as drainModule from '../tools/원장드레인.mjs';
import { multiEngineExtractionSql, rehearseMultiEngine, runMultiEngineRehearsal } from '../tools/결정론리허설.mjs';
import * as scrubModule from '../tools/원장스크럽검증.mjs';
import { sovereignRefresh } from '../tools/자동화서버/jobs/sovereign-refresh.mjs';

const { callTier4ReadRpc, drain, recordToRpcCalls } = drainModule;
const { main, runAutonomousScrubAndPublish } = scrubModule;
const hash = v => createHash('sha256').update(v).digest('hex');
const nowMs = Date.parse('2026-12-17T00:00:00Z');
const day = 86400000;
const url = 'https://qiwxeddwwnzkwalpsuty.supabase.co', key = 'test-only-service';
const fetchBatch = 'system_fetch_unscrubbed_tier4_batch', snapshotRpc = 'system_read_sovereign_rehearsal_snapshot';
const apply = 'system_apply_scrub_verdict';
const tmp = t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-reward-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
};
const judgment = (post, extra) => ({ kind: '판정', point: '72h', post, at: '2026-12-14T01:00:00Z',
  multiple: { value: 0 }, verdict: '보통', format: 'youtube-shorts', ...extra });
const jsonl = rows => rows.map(x => JSON.stringify(x)).join('\r\n') + '\r\n';

test('플랫폼 칸이 빈 레거시 게시물은 전체 플랫폼명 접두사로 형식을 복원한다', () => {
  assert.deepEqual(capture.postRewardFeatures({ format: 'instagram-reels' }, 'instagram:DgLegacy123'), { platform: 'instagram', format: 'instagram-reels' });
});

test('게시 특징은 플랫폼 14개와 일치하는 형식 12개만 보존하고 레거시 분류를 읽는다', () => {
  const { postRewardFeatures: features } = capture;
  const platforms = 'instagram youtube threads facebook tiktok x twitter naver blog linkedin rutube telegram vk xiaohongshu'.split(' ');
  const formats = 'youtube-shorts youtube-video instagram-reels instagram-post facebook-reels tiktok-video rutube-video telegram-post threads-post vk-clip naver-blog-post xiaohongshu-note'.split(' ');
  for (const platform of platforms) {
    assert.deepEqual(features({ platform }), { platform });
    assert.ok(bridge.sovereignFeatureTokens.platform.includes(platform));
  }
  assert.deepEqual(bridge.sovereignFeatureTokens.format, [...formats, 'unknown', 'other']);
  for (const format of formats) {
    const platform = format.split('-')[0];
    assert.deepEqual(features({ platform, format, category: '공모' }), { platform, format, category: 'contest' });
    assert.deepEqual(features({ platform: 'linkedin', format }), { platform: 'linkedin' });
    assert.deepEqual(features({ format }), {});
    assert.ok(bridge.sovereignInput('marketing.post_perf.ad_watch_72h', { platform, format }, 'choice', ['poor','fair','good']));
  }
  for (const [prefix, platform] of Object.entries({ ru: 'rutube', tg: 'telegram', vk: 'vk', xhs: 'xiaohongshu' }))
    assert.deepEqual(features({}, prefix + ':private'), { platform });
  assert.deepEqual(features({ format: ' Naver-Blog-Post ' }, 'nv:id'), { platform: 'blog', format: 'naver-blog-post' });
  assert.deepEqual(features({ platform: 'naver-blog', format: 'naver-blog-post' }, 'naver-blog:id'),
    { platform: 'blog', format: 'naver-blog-post' });
  for (const format of ['퀴즈', '이야기', '노래', 'content']) assert.deepEqual(features({ format }), { category: 'content' });
  assert.deepEqual(features({ format: '공모' }), { category: 'contest' });
  assert.deepEqual(features({ format: 'youtube-private', category: 'constructor' }, 'unknown:id'), {});
});

test('델타는 장부를 교체하고 잠금을 푼 뒤 포집하고 동기 오류와 약속 거부를 건수로만 알린다', async t => {
  const warn = t.mock.method(console, 'warn', () => {});
  const flush = t.mock.method(capture, 'flushLearningCaptures', async () => {});
  const dir = tmp(t);
  const 자리 = { 게시장부: path.join(dir, 'ledger.jsonl'), 게시잠금: path.join(dir, 'lock'), 게시대기: path.join(dir, 'pending.json') };
  const old = judgment('yt:old', { at: '2026-12-15T01:00:00Z' });
  fs.writeFileSync(자리.게시장부, jsonl([old]));
  const calls = [];
  t.mock.method(perf, '성과보상포집', (line, options, seen) => {
    const release = receiver.게시잠금(자리.게시잠금);
    release?.();
    calls.push({ line, options, seen, unlocked: !!release, saved: fs.readFileSync(자리.게시장부, 'utf8').includes(line.post) });
    if (calls.length === 1) throw Error('sync failure');
    return Promise.reject(Error('async failure'));
  });
  const buf = Buffer.from(jsonl([old, judgment('yt:a'), judgment('yt:a'), judgment('yt:b'),
    judgment('yt:day', { point: '24h' }), judgment('yt:screen', { kind: '화면' })]));
  assert.deepEqual(receiver.장부쓰기({ 자리 }, buf), { 할일: '합침', 더함: 4 });
  assert.deepEqual(receiver.장부쓰기({ 자리 }, buf), { 할일: '그대로', 더함: 0 });
  assert.deepEqual(calls.map(c => c.line.post), ['yt:a', 'yt:b']);
  assert.ok(calls.every(c => c.saved && c.unlocked && c.seen instanceof Set && c.seen === calls[0].seen));
  assert.deepEqual(calls[0].options, {});
  assert.ok(perf.readLedger(자리.게시장부).at(-1).post === old.post);
  assert.deepEqual(await receiver.포집마무리(), { failed: 0, skipped: 0, rejected: 2 });
  assert.equal(flush.mock.callCount(), 1);
  assert.match(warn.mock.calls[0].arguments[0], /거부 2건/);
  assert.doesNotMatch(JSON.stringify(warn.mock.calls[0].arguments), /failure|yt:/);
});

test('한 델타의 최신 유효 판정 하나만 포집하고 과거 판정의 중간 병합은 무시한다', async t => {
  const dir = tmp(t);
  const 자리 = { 게시장부: path.join(dir, 'ledger.jsonl'), 게시잠금: path.join(dir, 'lock'), 게시대기: path.join(dir, 'pending.json') };
  const put = (...rows) => receiver.장부쓰기({ 자리 }, Buffer.from(jsonl(rows)));
  const old = judgment('yt:a'), latest = judgment('yt:a', { at: null, recordedAt: '2026-12-16T00:00:00Z', multiple: { value: 2 } });
  const middle = judgment('yt:a', { at: undefined, checkedAt: '2026-12-15T00:00:00Z' });
  const invalid = judgment('yt:a', { at: '2026-12-17T00:00:00Z', multiple: { value: -1 } });
  const captured = [];
  t.mock.method(perf, '성과보상포집', async line => { captured.push(line); return { ok: true }; });
  assert.deepEqual(put(old, latest, invalid), { 할일: '합침', 더함: 3 });
  assert.deepEqual(captured, [latest]);
  assert.deepEqual(put(middle), { 할일: '합침', 더함: 1 });
  assert.deepEqual(captured, [latest]);
  const correction = { ...latest, multiple: { value: 0 } };
  assert.deepEqual(put(correction), { 할일: '합침', 더함: 1 });
  assert.deepEqual(put(correction), { 할일: '그대로', 더함: 0 });
  const newer = judgment('yt:a', { at: '2026-12-18T00:00:00Z' });
  assert.deepEqual(put(newer), { 할일: '합침', 더함: 1 });
  assert.deepEqual(captured, [latest, correction, newer]);
  assert.deepEqual(await receiver.포집마무리(), { failed: 0, skipped: 0, rejected: 0 });
});

test('백필은 최신 유효 판정만 남기고 원장과 대기 스풀의 해시를 제외한다', async t => {
  const dir = tmp(t), ledgerPath = path.join(dir, 'ledger.jsonl'), spoolDir = path.join(dir, 'spool');
  const existingPostKeys = [hash('yt:known')];
  fs.writeFileSync(ledgerPath, jsonl([judgment('yt:known'), judgment('yt:new', { at: '2026-12-16T02:00:00Z',
    multiple: { value: '2' }, format: 'youtube-video', category: '퀴즈' }), judgment('yt:new'),
    judgment('tg:zero', { format: 'telegram-post' }), judgment('yt:later', { point: '7d' }),
    ...[null, -1, 'NaN', '', true].map((value, i) => judgment('yt:bad' + i, { multiple: { value } }))]));
  const opts = { ledgerPath, spoolDir, existingPostKeys };
  const formats = { 'youtube-video': 1, 'telegram-post': 1 };
  const preview = await perf.backfillRewardSpool({ ...opts, dryRun: true });
  assert.deepEqual(preview, { ok: true, dryRun: true, total72h: 3, skippedExisting: 1, spooled: 0, failed: 0, failedReasons: {}, formats });
  assert.equal(fs.existsSync(spoolDir), false);
  const result = await perf.backfillRewardSpool(opts);
  assert.deepEqual(result, { ...preview, dryRun: false, spooled: 2 });
  assert.deepEqual(await perf.backfillRewardSpool({ ...opts, existingPostKeys: new Set(existingPostKeys) }),
    { ...result, skippedExisting: 3, spooled: 0, formats: {} });
  const rows = fs.readdirSync(spoolDir).filter(f => f.endsWith('.jsonl')).map(f => JSON.parse(fs.readFileSync(path.join(spoolDir, f))));
  assert.equal(rows.length, 2);
  const record = rows.find(r => r.postKey === hash('yt:new'));
  assert.equal(record.rawOutcomeValue, 2);
  assert.equal(rows.find(r => r.postKey === hash('tg:zero')).rawOutcomeValue, 0);
  assert.deepEqual(record.meta, { platform: 'youtube', format: 'youtube-video', category: 'content' });
  assert.deepEqual(recordToRpcCalls(record)[0].args.p_state_snapshot, { source: 'post_perf', postKey: record.postKey,
    horizon: 'AD_WATCH_72H', ...record.meta });
  assert.doesNotMatch(JSON.stringify(rows), /yt:new|tg:zero/);
});

test('백필은 원장에 해시와 레거시 평문 키가 섞여 있어도 두 게시물을 다시 스풀하지 않는다', async t => {
  const ledgerPath = path.join(tmp(t), 'ledger.jsonl');
  const write = t.mock.method(capture, 'captureDelayedReward', () => ({ ok: true }));
  const legacy = 'instagram:DgLegacy123';
  fs.writeFileSync(ledgerPath, jsonl([judgment('yt:known'), judgment(legacy, { format: 'instagram-reels' })]));
  const reader = { query: async () => [{ post_keys: [` ${hash('yt:known').toUpperCase()} `, ` ${legacy} `] }] };
  const result = await perf.backfillRewardSpool({ ledgerPath, reader });
  assert.deepEqual(result, { ok: true, dryRun: false, total72h: 2, skippedExisting: 2, spooled: 0, failed: 0, failedReasons: {}, formats: {} });
  assert.equal(write.mock.callCount(), 0);
});

test('드라이런도 키가 없으면 기본 원장을 읽고 조회 실패를 신규 게시물로 오인하지 않는다', async t => {
  const dir = tmp(t), ledgerPath = path.join(dir, 'ledger.jsonl'), spoolDir = path.join(dir, 'spool');
  fs.writeFileSync(ledgerPath, jsonl([judgment('yt:known'), judgment('yt:new')]));
  for (const [name, value] of Object.entries({ SUPABASE_ACCESS_TOKEN: key, DRAMA_PILOT_PROJECT_REF: new URL(url).hostname.split('.')[0] })) {
    const previous = process.env[name];
    t.after(() => { if (previous === undefined) delete process.env[name]; else process.env[name] = previous; });
    process.env[name] = value;
  }
  const request = t.mock.method(globalThis, 'fetch', async (_, init) => {
    const body = JSON.parse(init.body);
    assert.equal(body.read_only, true);
    assert.match(body.query, /marketing\.post_perf\.ad_watch_72h/);
    return Response.json([{ post_keys: ['yt:known'] }]);
  });
  const preview = () => perf.backfillRewardSpool({ ledgerPath, spoolDir, dryRun: true });
  assert.equal((await preview()).skippedExisting, 1);
  assert.equal(request.mock.callCount(), 1);
  request.mock.mockImplementation(async () => { throw Error(key); });
  await assert.rejects(preview(), { message: 'TIER4_POST_KEYS_UNAVAILABLE' });
  assert.equal(fs.existsSync(spoolDir), false);
});

test('백필은 실패와 건너뜀을 닫힌 사유로 집계하고 마지막 게시물까지 처리한다', async t => {
  const ledgerPath = path.join(tmp(t), 'ledger.jsonl');
  fs.writeFileSync(ledgerPath, jsonl([1, 2, 3, 4, 5].map(n => judgment('yt:' + n))));
  const write = t.mock.method(capture, 'captureDelayedReward', async ({ postKey }) => {
    if (postKey === 'yt:1') return { ok: false, reason: 'SPOOL_BUSY' };
    if (postKey === 'yt:2') return { ok: false, reason: key };
    if (postKey === 'yt:3') return { ok: true, skipped: true, reason: 'switch_off' };
    if (postKey === 'yt:4') throw Error(key);
    return { ok: true };
  });
  const result = await perf.backfillRewardSpool({ ledgerPath, existingPostKeys: [] });
  assert.equal(write.mock.callCount(), 5);
  assert.deepEqual(result, { ok: false, dryRun: false, total72h: 5, skippedExisting: 0, spooled: 1,
    failed: 4, failedReasons: { SPOOL_BUSY: 1, CAPTURE_FAILED: 2, switch_off: 1 }, formats: { 'youtube-shorts': 1 } });
});

test('백필은 빈 키, 비문자열 키, 배열이나 Set이 아닌 목록을 INVALID_POST_KEYS로 거부한다', async t => {
  const dir = tmp(t), ledgerPath = path.join(dir, 'ledger.jsonl'), spoolDir = path.join(dir, 'spool');
  fs.writeFileSync(ledgerPath, jsonl([judgment('yt:new')]));
  for (const post_keys of [[''], ['  '], [null], [123], 'yt:known', {}]) {
    const reader = { query: async () => [{ post_keys }] };
    await assert.rejects(perf.backfillRewardSpool({ ledgerPath, spoolDir, reader }), { message: 'INVALID_POST_KEYS' });
    assert.equal(fs.existsSync(spoolDir), false);
  }
});

test('기본 드레인 전송기로 보낼 때도 새 플랫폼과 형식이 실제 RPC 본문에 남는다', async t => {
  const spoolDir = tmp(t), received = [];
  const server = http.createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    received.push(JSON.parse(Buffer.concat(chunks)));
    res.writeHead(204).end();
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => { server.closeAllConnections(); server.close(); });
  const reward = judgment('xhs:private', { format: 'xiaohongshu-note', category: '공모' });
  assert.ok((await perf.성과보상포집(reward, { spoolDir })).ok);
  const result = await drain({ spoolDir, url: 'http://127.0.0.1:' + server.address().port, key, allowLocalhost: true });
  assert.equal(result.sent, 1);
  assert.equal(received.length, 2);
  assert.deepEqual(received[0].p_state_snapshot, { source: 'post_perf', postKey: hash(reward.post), horizon: 'AD_WATCH_72H',
    platform: 'xiaohongshu', format: 'xiaohongshu-note', category: 'contest' });
});

test('기존 키를 읽지 못하면 중단하고 키 파일을 지정한 CLI는 오프라인에서 동작한다', async t => {
  const dir = tmp(t), ledgerPath = path.join(dir, 'ledger.jsonl'), spoolDir = path.join(dir, 'spool');
  const file = path.join(dir, 'keys.json');
  fs.writeFileSync(ledgerPath, jsonl([judgment('yt:known'), judgment('yt:new')]));
  for (const query of [async () => { throw Error(key); }, async () => []]) {
    await assert.rejects(perf.backfillRewardSpool({ ledgerPath, spoolDir, reader: { query } }), { message: 'TIER4_POST_KEYS_UNAVAILABLE' });
    assert.equal(fs.existsSync(spoolDir), false);
  }
  const result = await perf.backfillRewardSpool({ ledgerPath, spoolDir, reader: { query: async sql => {
    assert.match(sql, /marketing\.post_perf\.ad_watch_72h/);
    return [{ post_keys: [hash('yt:known')] }];
  } } });
  assert.equal(result.spooled, 1);
  fs.writeFileSync(file, JSON.stringify([hash('yt:known')]));
  const cli = spawnSync(process.execPath, [fileURLToPath(new URL('../tools/게시성과.js', import.meta.url)),
    '--원장보상백필', '--장부', ledgerPath, '--기존키파일', file, '--스풀', spoolDir, '--드라이런', '--json'], { encoding: 'utf8' });
  assert.equal(cli.status, 0, cli.stderr);
  assert.equal(JSON.parse(cli.stdout).skippedExisting, 2);
});

const comment = { task: 'fluency.sns_comment.triage', features: { platform: 'youtube', isChildReply: false },
  choices: ['auto_reply', 'deterministic_name_or_date', 'hold_review', 'ignore'], label: 'ignore',
  execution_layer: 'L0_CODE', model_provider_id: 'internal-comment-rule' };
const locale = { task: 'fluency.locale_prefilter.verdict', features: { lang: 'mn', totalLines: 12 },
  choices: ['all_pass', 'needs_review'], label: 'all_pass', execution_layer: 'L0_CODE', model_provider_id: 'l0-locale-rule' };
const locales = Array.from({ length: 169 }, (_, i) => ({ ...locale, epoch: i + 1 }));
const snapshot = (rows = locales) => ({
  verified_by_task: [{ task_signature: rows[0]?.task ?? locale.task, verified_count: rows.length }],
  observations: [], engine_observations: rows, scrubbed: rows.length, human: 0,
});
const batch = Array.from({ length: 12 }, (_, i) => ({
  kind: 'TRACE', id: String(i), canonical_payload: i ? '{}:[]:{}:' : '{"mail":"person@example.org"}:[]:{}:',
}));
const files = dir => [path.join(dir, '고유엔진_매니페스트.json'), path.join(dir, '고유엔진_정책팩.json')];
const read = file => JSON.parse(fs.readFileSync(file, 'utf8'));
const remote = (data = snapshot(), rows = []) => async (endpoint, options) => {
  const rpc = endpoint.split('/').at(-1);
  assert.equal(endpoint, url + '/functions/v1/tier4-drain/' + rpc);
  assert.equal(options.redirect, 'error');
  assert.equal(options.headers.apikey, key);
  assert.equal(options.headers.Authorization, 'Bearer ' + key);
  assert.equal(options.method, 'POST');
  if (rpc === fetchBatch) return Response.json({ ok: true, rpc, result: rows });
  if (rpc === snapshotRpc) return Response.json({ ok: true, rpc, result: data });
  if (rpc === apply) return Response.json({ ok: true, rpc });
  throw Error('unexpected rpc');
};

test('댓글 원문 선필터의 선택 편향을 막기 위해 SQL과 리허설 모두 internal-comment-rule을 뺀다', () => {
  assert.doesNotMatch(multiEngineExtractionSql, /internal-comment-rule/);
  const rows = Array.from({ length: 139 }, (_, i) => ({ ...comment, epoch: i + 1, source: 'internal_rule' }));
  const result = rehearseMultiEngine(rows, { nowMs });
  assert.deepEqual([result.eligible, result.skipped, result.activeEngines], [0, 139, []]);
});

test('언어 선검사 L0 규칙 169건을 사용하고 공급자나 계층을 바꾼 LLM 출력은 제외한다', async () => {
  assert.match(multiEngineExtractionSql, /'l0-locale-rule'/);
  const rows = [...locales, ...[
    { model_provider_id: 'claude-comment-triage', execution_layer: 'L2_SYSTEM2_LLM' },
    { model_provider_id: 'claude-comment-triage' }, { execution_layer: 'L2_SYSTEM2_LLM' },
    { frontier_assimilation_id: 'other' }, { sovereign_model_id: 'own' },
  ].map(change => ({ ...locale, ...change, epoch: 170, source: 'internal_rule' }))];
  const result = await runMultiEngineRehearsal({ snapshot: snapshot(rows), nowMs });
  assert.deepEqual([result.eligible, result.skipped, result.graduatedRules.length], [169, 5, 1]);
  assert.deepEqual(result.activeEngines, ['SYNK-Fluency-1']);
  assert.deepEqual(await runMultiEngineRehearsal({ url, key, env: {}, fetchImpl: remote(snapshot(rows)), nowMs }), result);
});

test('같은 플랫폼의 쇼츠와 일반 영상은 서로 다른 SYNK-Taste-1 규칙으로 졸업한다', async () => {
  const rows = ['youtube-shorts', 'youtube-video'].flatMap((format, i) => Array.from({ length: 50 }, (_, j) => ({
    task: 'marketing.post_perf.ad_watch_72h', source: 'delayed_reward', epoch: j + 1,
    features: { platform: 'youtube', format, horizon: 'ad_watch_72h' },
    questionType: 'choice', choices: ['poor', 'fair', 'good'], label: i ? 'fair' : 'good',
  })));
  const result = await runMultiEngineRehearsal(null, { snapshot: snapshot(rows), nowMs });
  assert.deepEqual(result.activeEngines, ['SYNK-Taste-1']);
  assert.deepEqual(result.graduatedRules.map(r => [JSON.parse(r.featureKey).format, r.label]),
    [['youtube-shorts', 'good'], ['youtube-video', 'fair']]);
});

test('원격 읽기는 두 RPC와 허용 ref만 받고 서버 오류에도 키와 본문을 숨긴다', async () => {
  const options = { url, key, env: {}, rpc: fetchBatch, args: { p_limit: 1 },
    fetchImpl: async () => { throw Error(key); } };
  await assert.rejects(callTier4ReadRpc({ ...options, rpc: apply }), /RPC_NOT_ALLOWED/);
  await assert.rejects(callTier4ReadRpc({ ...options, url: 'https://foreign.supabase.co' }), /SUPABASE_URL_REJECTED/);
  await assert.rejects(callTier4ReadRpc(options), err => err.retryable && !err.message.includes(key));
  await assert.rejects(callTier4ReadRpc({ ...options, fetchImpl: async () => new Response(key, { status: 403 }) }),
    err => !err.retryable && !err.message.includes(key));
});

test('스크럽 확정은 응답 봉투의 판정만 따르고 성공 페이로드의 모양을 제한하지 않는다', async () => {
  const call = response => drainModule.callRpc({ url, key, rpc: apply, args: {}, env: {}, fetchImpl: async () => response });
  for (const response of [Response.json({ ok: true }), Response.json({ ok: true, data: { applied: true } }),
    Response.json({ ok: true, result: 'SCRUBBED_VERIFIED' }), new Response(null, { status: 204 }), new Response('')]) {
    assert.deepEqual(await call(response), { ok: true });
  }
  for (const body of [false, null, { ok: false }, { error: key }, { ok: true, rpc: fetchBatch }]) {
    await assert.rejects(call(Response.json(body)), { message: 'TIER4_RPC_REJECTED' });
  }
});

test('원격 스크럽은 8건씩 확정한 뒤 동일한 원장의 졸업 판정과 집계만 보고한다', async t => {
  const outDir = tmp(t), calls = [], writes = [];
  let running = 0, peak = 0;
  const fetchImpl = async (endpoint, options) => {
    const rpc = endpoint.split('/').at(-1), args = JSON.parse(options.body);
    calls.push(rpc);
    if (rpc === fetchBatch) assert.deepEqual(args, { p_limit: 500 });
    if (rpc === apply) {
      writes.push(args);
      peak = Math.max(peak, ++running);
      await new Promise(resolve => setImmediate(resolve));
      running--;
    }
    if (rpc === snapshotRpc) { assert.equal(running, 0); assert.equal(writes.length, 12); }
    return remote(snapshot(), batch)(endpoint, options);
  };
  const result = await runAutonomousScrubAndPublish({ url, key, outDir, nowMs, env: {}, fetchImpl });
  assert.deepEqual([result.ok, result.scanned, result.verified, result.excluded, result.failed, peak], [true, 12, 11, 1, 0, 8]);
  assert.deepEqual(calls, [fetchBatch, ...Array(12).fill(apply), snapshotRpc]);
  assert.equal(writes[0].p_scrub_status, 'EXCLUDED_SENSITIVE');
  assert.equal(writes[0].p_expected_payload_sha256, '\\x' + hash(batch[0].canonical_payload));
  assert.doesNotMatch(JSON.stringify([result, writes]), /person@example|test-only-service|canonical_payload/);
  assert.equal(result.ledger.verifiedByEngine['SYNK-Fluency-1'], 169);
  assert.deepEqual(result.ledger.rehearsal, { status: 'REHEARSAL_ONLY', eligible: 169, skipped: 0,
    candidateRules: 1, canaryCount: 1, scrubbedTraces: 169, humanDiffs: 0, graduatedRules: 1, activeEngines: 1 });
  const [manifest, pack] = files(outDir);
  assert.equal(read(manifest).models[0].artifact_sha256, hash(fs.readFileSync(pack)));
  assert.equal(read(pack).rules[0].task, locale.task);
  if (process.platform !== 'win32') {
    assert.equal(fs.statSync(outDir).mode & 0o777, 0o755);
    for (const file of [manifest, pack]) assert.equal(fs.statSync(file).mode & 0o777, 0o644);
  }
  const logs = [];
  const code = await main(['--원격rpc', '--json'], { outDir, log: line => logs.push(JSON.parse(line)),
    env: { SYNK_SUPABASE_URL: url, SYNK_SUPABASE_SERVICE_ROLE_KEY: key }, fetchImpl: remote(snapshot([])) });
  assert.equal(code, 0);
  assert.equal(logs[0].ledger.rehearsal.activeEngines, 0);
  assert.deepEqual(read(manifest).models, []);
  assert.deepEqual(read(pack).rules, []);
});

test('드라이런, 확정 거부, 불완전한 원격 결과는 전부 기존 정책을 보존한다', async t => {
  const outDir = tmp(t), opts = { url, key, outDir, env: {}, nowMs };
  const local = files(outDir);
  local.forEach(file => fs.writeFileSync(file, 'previous'));
  const calls = [];
  const fetchImpl = async (endpoint, options) => {
    calls.push(endpoint.split('/').at(-1));
    if (endpoint.endsWith(apply)) return Response.json({ ok: false });
    return remote(snapshot(), batch)(endpoint, options);
  };
  const dry = await runAutonomousScrubAndPublish({ ...opts, fetchImpl, dryRun: true });
  assert.deepEqual([dry.verified, dry.excluded, ...calls], [11, 1, fetchBatch]);
  assert.equal((await runAutonomousScrubAndPublish({ ...opts, fetchImpl })).ok, false);
  assert.ok(!calls.includes(snapshotRpc));
  await assert.rejects(runAutonomousScrubAndPublish({ ...opts, fetchImpl: remote({ verified_by_task: [] }) }), /INVALID_INPUT/);
  for (const file of local) assert.equal(fs.readFileSync(file, 'utf8'), 'previous');
});

function refreshFixture(t) {
  const root = tmp(t), cred = path.join(root, 'cred'), dir = path.join(root, 'sovereign');
  fs.mkdirSync(cred);
  const config = path.join(cred, 'tier4-drain.json');
  fs.writeFileSync(config, JSON.stringify({ url, serviceRoleKey: key }));
  const run = (fetchImpl, time = nowMs) => sovereignRefresh({ p: { root, cred }, env: {}, now: () => time, fetchImpl });
  const [manifest, pack] = files(dir);
  return { dir, config, run, manifest, pack };
}

test('첫 행만 400으로 거절하면 나머지 11행은 확정하고 발행은 보류한다', async t => {
  const { dir, run, manifest, pack } = refreshFixture(t);
  assert.equal((await run(remote())).status, 'ok');
  const before = [manifest, pack].map(file => fs.readFileSync(file));
  const writes = [];
  const fetchImpl = async (endpoint, options) => {
    if (endpoint.endsWith(apply)) {
      const id = JSON.parse(options.body).p_target_id;
      writes.push(id);
      if (id === '0') return new Response(key, { status: 400 });
      return Response.json({ ok: true, data: { applied: true } });
    }
    return remote(snapshot(), batch)(endpoint, options);
  };
  const counts = { scanned: 12, verified: 11, excluded: 0, failed: 1 };
  const result = await runAutonomousScrubAndPublish({ url, key, outDir: dir, nowMs, env: {}, fetchImpl });
  assert.deepEqual(result, { ok: false, dryRun: false, ...counts, batches: 1 });
  assert.deepEqual(writes, batch.map(row => row.id));
  assert.deepEqual(await run(fetchImpl, nowMs + day), { status: 'failed', code: 'AUTONOMOUS_SCRUB_FAILED',
    detail: { reason: 'SCRUB_PARTIAL_FAILED', ...counts, expired: 0 } });
  assert.deepEqual([manifest, pack].map(file => fs.readFileSync(file)), before);
  assert.deepEqual((await run(fetchImpl, nowMs + 8 * day)).detail,
    { reason: 'SCRUB_PARTIAL_FAILED', ...counts, expired: 1 });
  assert.deepEqual(read(manifest).models, []);
  assert.equal(read(manifest).syncedAt, nowMs);
});

test('병렬 확정 중 503 이후에 도착한 400이 회로 차단을 해제하지 않아 기존 정책을 검증한다', async t => {
  const { run, manifest } = refreshFixture(t);
  assert.equal((await run(remote())).status, 'ok');
  const writes = [];
  const fetchImpl = async (endpoint, options) => {
    if (!endpoint.endsWith(apply)) return remote(snapshot(), batch)(endpoint, options);
    const id = JSON.parse(options.body).p_target_id;
    writes.push(id);
    if (id === '0') return new Response(key, { status: 503 });
    await new Promise(resolve => setImmediate(resolve));
    if (id === '1') return new Response(key, { status: 400 });
    return Response.json({ ok: true });
  };
  const result = await run(fetchImpl, nowMs + day);
  assert.equal(result.code, 'SOVEREIGN_VERIFIED');
  assert.deepEqual(writes, batch.slice(0, 8).map(row => row.id));
  assert.equal(read(manifest).syncedAt, nowMs + day);
});

test('401과 자격 형식 오류는 재검증 시각을 그대로 두고 8일째 만료 모델만 제거한다', async t => {
  for (const invalid of [null, '{', JSON.stringify({ url, serviceRoleKey: 'bad key' })]) {
    const { run, config, manifest, pack } = refreshFixture(t);
    assert.equal((await run(remote())).status, 'ok');
    assert.equal((await run(async () => new Response(null, { status: 503 }), nowMs + day)).status, 'ok');
    const before = read(manifest), bytes = fs.readFileSync(pack);
    if (invalid !== null) fs.writeFileSync(config, invalid);
    const denied = async () => new Response(key, { status: 401 });
    const code = invalid === null ? 'AUTONOMOUS_SCRUB_FAILED' : 'SOVEREIGN_CREDENTIAL_INVALID';
    const reason = invalid === null ? 'TIER4_HTTP_401' : code;
    for (const expired of [0, 1]) {
      const result = await run(denied, nowMs + 8 * day - 1 + expired);
      assert.deepEqual(result, { status: 'failed', code, detail: { reason, scanned: 0, verified: 0, excluded: 0, failed: 0, expired } });
      assert.deepEqual(read(manifest), expired ? { ...before, models: [] } : before);
      assert.deepEqual(fs.readFileSync(pack), bytes);
    }
    assert.equal((await run(denied, nowMs + 9 * day)).detail.expired, 0);
  }
});

test('잘못된 원격 배치가 와도 기한이 다른 두 모델 중 만료된 모델만 제거한다', async t => {
  const { run, manifest, pack } = refreshFixture(t);
  const guard = Array.from({ length: 100 }, (_, i) => ({ task: 'guard.comprehension.preflight',
    execution_layer: 'L0_CODE', model_provider_id: 'internal-comprehension-gate', epoch: i + 1,
    features: { enforce: true, defectCount: 3 }, questionType: 'yes_no', label: false }));
  const data = snapshot([...locales, ...guard]);
  data.verified_by_task = [locales, guard].map(rows => ({ task_signature: rows[0].task, verified_count: rows.length }));
  assert.equal((await run(remote(data))).detail.active, 2);
  const before = read(manifest), bytes = fs.readFileSync(pack);
  before.models[0].effective_retrain_due_at = new Date(nowMs + day).toISOString();
  fs.writeFileSync(manifest, JSON.stringify(before));
  const invalid = async () => Response.json({ ok: true, result: { rows: key } });
  const result = await run(invalid, nowMs + day);
  assert.deepEqual(result, { status: 'failed', code: 'AUTONOMOUS_SCRUB_FAILED', detail: {
    reason: 'INVALID_RESULT', scanned: 0, verified: 0, excluded: 0, failed: 0, expired: 1 } });
  assert.deepEqual(read(manifest), { ...before, models: before.models.slice(1) });
  assert.deepEqual(fs.readFileSync(pack), bytes);
});

test('발행 실패에는 이미 확정한 건수와 안전한 사유만 남기고 잘못된 정책팩은 건드리지 않는다', async t => {
  const { run, manifest, pack } = refreshFixture(t);
  const counts = { scanned: 12, verified: 11, excluded: 1, failed: 0 };
  for (const [data, reason] of [
    [{ verified_by_task: [] }, 'TIER4_INVALID_INPUT'],
    [{ ...snapshot(), verified_by_task: [{ task_signature: locale.task, verified_count: -1 }] }, 'INVALID_LEDGER_COUNT'],
    [{ ...snapshot(), verified_by_task: [null] }, 'AUTONOMOUS_SCRUB_FAILED'],
  ]) {
    const result = await run(remote(data, batch));
    assert.deepEqual(result, { status: 'failed', code: 'AUTONOMOUS_SCRUB_FAILED', detail: { reason, ...counts, expired: 0 } });
    assert.equal(fs.existsSync(manifest), false);
  }
  assert.equal((await run(remote())).status, 'ok');
  const before = fs.readFileSync(manifest);
  fs.appendFileSync(pack, ' ');
  const result = await run(async () => new Response(key, { status: 403 }), nowMs + 8 * day);
  assert.deepEqual(result.detail, { reason: 'TIER4_HTTP_403', scanned: 0, verified: 0, excluded: 0, failed: 0,
    expired: 0, evictionError: 'SOVEREIGN_HASH_MISMATCH' });
  assert.deepEqual(fs.readFileSync(manifest), before);
});

test('서버가 직접 졸업과 강등을 발행하고 일시 장애 때만 해시와 8일 상한 안에서 갱신한다', async t => {
  const { config, run, manifest, pack } = refreshFixture(t);
  assert.equal((await run(remote())).code, 'AUTONOMOUS_SCRUB_SYNCED');
  const original = read(manifest);
  const unavailable = async () => new Response('unavailable', { status: 503 });
  const timeout = async () => { throw Error('timeout'); };
  for (const fetchImpl of [unavailable, timeout]) {
    assert.equal((await run(fetchImpl, nowMs + day)).code, 'SOVEREIGN_VERIFIED');
    assert.equal(read(manifest).syncedAt, nowMs + day);
    assert.deepEqual(read(manifest).models, original.models);
  }
  assert.equal((await run(async () => new Response(key, { status: 401 }), nowMs + 2 * day)).status, 'failed');
  assert.equal(read(manifest).syncedAt, nowMs + day);
  fs.writeFileSync(manifest, JSON.stringify({ ...original, models: [{ ...original.models[0],
    effective_retrain_due_at: new Date(nowMs + 9 * day).toISOString() }] }));
  assert.equal((await run(unavailable)).code, 'SOVEREIGN_RETRAIN_CAP_EXCEEDED');
  fs.writeFileSync(manifest, JSON.stringify(original));
  fs.appendFileSync(pack, ' ');
  assert.equal((await run(timeout)).code, 'SOVEREIGN_HASH_MISMATCH');
  assert.equal((await run(remote())).code, 'AUTONOMOUS_SCRUB_SYNCED');
  assert.equal((await run(unavailable, nowMs + 8 * day)).code, 'SOVEREIGN_RETRAIN_DUE');
  assert.deepEqual(read(manifest).models, []);
  assert.equal((await run(remote(snapshot([])))).code, 'AUTONOMOUS_NO_ACTIVE_MODELS');
  assert.deepEqual(read(pack).rules, []);
  fs.unlinkSync(config);
  assert.equal((await run(remote())).code, 'NO_ACTIVE_MODELS');
});
