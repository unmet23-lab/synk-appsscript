import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import zlib from 'node:zlib';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { sha256Hex } from '../tools/lib/cortex-common.mjs';
import bridge from '../tools/lib/판단모델연결.js';
import fluency from '../tools/lib/댓글고유진단.js';
import engines from '../tools/lib/고유엔진점검.js';
import morning from '../tools/아침점검.js';
import comments from '../tools/sns댓글소통/실행.js';
import 워크 from '../tools/sns댓글소통/lib/워크스페이스.js';
import 페르소나 from '../tools/sns댓글소통/lib/페르소나.js';
import 받기모듈 from '../tools/자동화서버/받기.cjs';
import { health, 자문요약 } from '../tools/자동화서버/jobs/health.mjs';
import { collectFiles } from '../tools/자동화서버/설치.mjs';
import 동기 from '../tools/크레딧작업/자기개선동기.js';
const { OS잠금 } = createRequire(import.meta.url)('../tools/lib/OS잠금.js');

const day = 86400000;
const iso = ms => new Date(ms).toISOString();
const task = 'fluency.sns_comment.triage';
const choices = ['auto_reply', 'spam_deleted', 'escalated', 'hold_review'];
const temp = t => {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'cortex8-')));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
};
function write(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, typeof data === 'string' ? data : JSON.stringify(data));
  return file;
}

const replyFeatures = { platform: 'instagram', lang: 'ko', category: 'general', isChildReply: false };
const holdFeatures = { platform: 'youtube', lang: 'en', category: 'uncertain', isChildReply: true };
const rule = (features, label, confidence = 0.9) => ({
  ...bridge.sovereignInput(task, features, 'choice', choices), outcome: 'GRADUATED', promotable: true, label, confidence,
});
function policy(rules, { mode = 'ACTIVE' } = {}) {
  const now = new Date();
  const sovereignPack = Buffer.from(JSON.stringify({ schema: 'synk-sovereign-pack/v1', mode, promotable: true, rules }) + '\n');
  const models = [{
    model_id: 'synk-fluency-1-pack-v1', role: bridge.sovereignEngines.fluency, engine_family: bridge.sovereignFamilies.fluency,
    task_role: 'fluency', artifact_sha256: sha256Hex(sovereignPack), effective_retrain_due_at: iso(+now + 8 * day),
  }];
  return { now, sovereignPack, sovereignManifest: { schema: 'synk-sovereign-manifest/v1', syncedAt: +now, models } };
}
const activePack = () => policy([rule(replyFeatures, 'auto_reply'), rule(holdFeatures, 'hold_review', 0.8)]);

// ───────── 1. 댓글고유예측 ─────────

test('Fluency 그림자 자문은 활성 팩에서 auto_reply와 hold_review를 0토큰으로 맞히고 원문을 넘기지 않는다', async () => {
  const { sovereignPack, sovereignManifest } = activePack();
  for (const [features, verdict, confidence] of [[replyFeatures, 'auto_reply', 0.9], [holdFeatures, 'hold_review', 0.8]]) {
    const calls = [];
    const 연결 = { tryDecideChoice(input) { calls.push(input); return bridge.tryDecideChoice(input); } };
    const hit = await fluency.댓글고유예측({ ...features, sovereignPack, sovereignManifest, 연결,
      text: '원문 댓글 비밀', author: 'viewer_secret', url: 'https://instagram.com/p/secret', key: 'instagram:ig:c1', env: {} });
    assert.deepEqual(hit, { ok: true, provider: 'synk-sovereign', task, verdict, confidence, features });
    assert.equal(calls.length, 1);
    const [input] = calls;
    assert.deepEqual([input.provider, input.dataClass, input.allowPaid, input.choices], ['synk-sovereign', 'public_non_pii', false, choices]);
    assert.deepEqual(input.sovereignState, { task, ...features });
    assert.equal(typeof input.decisionFn, 'undefined', '유료 판단기를 부르지 않는다');
    const sent = JSON.stringify({ ...input, sovereignPack: undefined, sovereignManifest: undefined });
    for (const raw of ['원문 댓글 비밀', 'viewer_secret', 'secret', 'instagram:ig:c1']) assert.ok(!sent.includes(raw), raw);
  }
});

test('Fluency 자문은 미활성 팩, 잘못된 특징, 꺼진 엔진, 판단기 예외에서 조용히 물러난다', async () => {
  const active = activePack();
  const off = policy([rule(replyFeatures, 'auto_reply')], { mode: 'SHADOW' });
  const fb = { ok: false, fallback: true, reason: 'SOVEREIGN_UNAVAILABLE_LOCAL_FALLBACK' };
  assert.deepEqual(await fluency.댓글고유예측({ ...replyFeatures, sovereignPack: off.sovereignPack, sovereignManifest: off.sovereignManifest }), fb);
  assert.deepEqual(await fluency.댓글고유예측({ ...replyFeatures }), fb, '시험에서 팩을 주지 않으면 실제 PC 팩을 읽지 않는다');
  assert.deepEqual(await fluency.댓글고유예측({ ...replyFeatures, category: 'refund_billing', ...active }), fb, '규칙 없는 특징');
  assert.deepEqual(await fluency.댓글고유예측({ ...replyFeatures, ...active, env: { SYNK_SOVEREIGN_ENGINE: 'off' } }), fb);
  assert.deepEqual(await fluency.댓글고유예측({ ...replyFeatures, ...active, 연결: { tryDecideChoice() { throw Error('x'); } } }), fb);
  assert.deepEqual(await fluency.댓글고유예측({ ...replyFeatures, ...active,
    연결: { tryDecideChoice: async () => ({ ok: true, provider: 'gemini-decision', choice: 'auto_reply', confidence: 1 }) } }), fb);
  assert.deepEqual(await fluency.댓글고유예측({ ...replyFeatures, ...active,
    연결: { tryDecideChoice: async () => ({ ok: true, provider: 'synk-sovereign', choice: 'auto_reply', confidence: 0 }) } }), fb);
  const invalid = { ok: false, fallback: true, reason: 'INVALID_FEATURES' };
  assert.deepEqual(await fluency.댓글고유예측({ ...replyFeatures, platform: 'myspace', ...active }), invalid);
  assert.deepEqual(await fluency.댓글고유예측({ ...replyFeatures, lang: undefined, ...active }), invalid);
  assert.deepEqual(await fluency.댓글고유예측({ ...replyFeatures, category: 'viewer@example.com', ...active }), invalid);
});

// ───────── 2. 통계 기록과 읽기 ─────────

test('자문 통계는 24자리 지문으로 중복을 막고 적중 · 일치율을 정확히 세며 원문과 키를 남기지 않는다', async t => {
  const dir = temp(t), statsFile = path.join(dir, 'tele', 'fluency-advisory.json');
  assert.equal(fluency.읽기댓글자문통계({ statsFile }), null);
  const hit = verdict => ({ ok: true, verdict });
  const miss = { ok: false, fallback: true };
  const rows = [
    ['instagram:ig-yuho:c1 원문', 'auto_reply', hit('auto_reply')],
    ['instagram:ig-yuho:c2', 'auto_reply', hit('hold_review')],
    ['instagram:ig-yuho:c3', 'spam_deleted', miss],
    ['instagram:ig-yuho:c4', 'hold_review', hit('hold_review')],
  ];
  for (const [key, actualVerdict, advisory] of rows) {
    const r = fluency.기록댓글자문통계({ key, actualVerdict, advisory, statsFile, now: new Date('2026-12-19T01:00:00Z') });
    assert.equal(r.recorded, true);
  }
  const again = fluency.기록댓글자문통계({ key: rows[0][0], actualVerdict: 'auto_reply', advisory: hit('auto_reply'), statsFile });
  assert.equal(again.duplicate, true);
  assert.equal(again.total, 4);
  assert.deepEqual(fluency.기록댓글자문통계({ key: '', actualVerdict: 'auto_reply', statsFile }), { ok: false, skipped: true });
  assert.deepEqual(fluency.기록댓글자문통계({ key: 'k', actualVerdict: 'ignore', statsFile }), { ok: false, skipped: true });
  const stats = fluency.읽기댓글자문통계({ statsFile });
  assert.deepEqual([stats.total, stats.hits, stats.misses, stats.agreed, stats.disagreed], [4, 3, 1, 2, 1]);
  assert.deepEqual(stats.byVerdict, {
    auto_reply: { total: 2, hits: 2, agreed: 1 }, spam_deleted: { total: 1, hits: 0, agreed: 0 }, hold_review: { total: 1, hits: 1, agreed: 1 },
  });
  assert.deepEqual(stats.recordedKeys, rows.map(([key]) => sha256Hex(key).slice(0, 24)));
  assert.ok(stats.recordedKeys.every(k => /^[0-9a-f]{24}$/.test(k)));
  const summary = fluency.요약댓글자문통계(stats);
  assert.equal('recordedKeys' in summary, false);
  assert.deepEqual([summary.hitRate, summary.agreeRate], [3 / 4, 2 / 3]);
  assert.equal(summary.updatedAt, '2026-12-19T01:00:00.000Z');
  const raw = fs.readFileSync(statsFile, 'utf8');
  for (const [key] of rows) assert.ok(!raw.includes(key) && !raw.includes('원문') && !raw.includes('ig-yuho'));
  // 커널 락 DB(.lock.sqlite)는 지우지 않고 남긴다(지우면 다른 대기자가 옛 inode를 잠그는 경합이 생긴다). 임시 파일 · 옛 .lock은 남지 않는다.
  assert.deepEqual(fs.readdirSync(path.dirname(statsFile)).sort(), ['fluency-advisory.json', 'fluency-advisory.json.lock.sqlite'], '임시 파일이 남지 않는다');
  const 잠금 = OS잠금(statsFile + '.lock.sqlite');
  assert.equal(잠금.busy, undefined, '기록이 끝나면 커널 락이 풀려 있다');
  잠금.풀기();
});

test('자문 통계 지문은 256개까지만 앞에서부터 밀어내고 그 뒤에도 꼴을 지킨다', async t => {
  const statsFile = path.join(temp(t), 'fluency-advisory.json');
  for (let i = 0; i < 260; i++) fluency.기록댓글자문통계({ key: 'k' + i, actualVerdict: 'auto_reply', advisory: null, statsFile });
  const stats = fluency.읽기댓글자문통계({ statsFile });
  assert.equal(stats.total, 260);
  assert.equal(stats.recordedKeys.length, 256);
  assert.equal(stats.recordedKeys[0], sha256Hex('k4').slice(0, 24));
  assert.ok(fs.statSync(statsFile).size <= fluency.maxStatsBytes);
});

test('자문 통계는 링크 · 크기 초과 · 깨진 JSON · 틀린 셈을 거절하고 그 파일을 덮지 않는다', async t => {
  const dir = temp(t), statsFile = path.join(dir, 'fluency-advisory.json');
  const base = { schema: fluency.schema, updatedAt: '2026-12-19T00:00:00.000Z', total: 1, hits: 1, misses: 0, agreed: 1, disagreed: 0,
    byVerdict: { auto_reply: { total: 1, hits: 1, agreed: 1 } }, recordedKeys: ['a'.repeat(24)] };
  const bad = [
    '{깨짐', 'x'.repeat(fluency.maxStatsBytes + 1),
    { ...base, schema: 'synk-guard-advisory/v1' }, { ...base, total: 2 }, { ...base, agreed: 0 },
    { ...base, recordedKeys: ['zz'] }, { ...base, recordedKeys: ['a'.repeat(24), 'a'.repeat(24)] },
    { ...base, byVerdict: { ignore: { total: 1, hits: 1, agreed: 1 } } },
    { ...base, byVerdict: { auto_reply: { total: 1, hits: 0, agreed: 1 } } }, { ...base, updatedAt: 'never' },
  ];
  for (const value of bad) {
    write(statsFile, value);
    const before = fs.readFileSync(statsFile, 'utf8');
    assert.throws(() => fluency.읽기댓글자문통계({ statsFile }), { message: 'INVALID_STATS' });
    assert.deepEqual(fluency.기록댓글자문통계({ key: 'k', actualVerdict: 'auto_reply', statsFile }), { ok: false });
    assert.equal(fs.readFileSync(statsFile, 'utf8'), before);
  }
  write(statsFile, base);
  assert.equal(fluency.읽기댓글자문통계({ statsFile }).total, 1);
  const target = write(path.join(dir, 'real.json'), base), link = path.join(dir, 'link.json');
  let linked = true;
  try { fs.symlinkSync(target, link, 'file'); } catch { linked = false; }
  if (linked) {
    assert.throws(() => fluency.읽기댓글자문통계({ statsFile: link }), { message: 'INVALID_STATS' });
    assert.deepEqual(fluency.기록댓글자문통계({ key: 'k', actualVerdict: 'auto_reply', statsFile: link }), { ok: false });
    assert.deepEqual(JSON.parse(fs.readFileSync(target, 'utf8')), base);
  }
});

test('시험 자리에서 경로를 주지 않으면 이 PC의 실제 텔레메트리에 쓰지 않는다', () => {
  assert.deepEqual(fluency.기록댓글자문통계({ key: 'k', actualVerdict: 'auto_reply', env: {} }), { ok: true, skipped: true });
  const env = { LOCALAPPDATA: 'C:\\L', XDG_STATE_HOME: '/x' };
  const expected = process.platform === 'win32'
    ? path.join('C:\\L', 'SYNK', 'cortex-native', 'telemetry', 'fluency-advisory.json')
    : path.join('/x', 'synk', 'cortex-native', 'telemetry', 'fluency-advisory.json');
  assert.equal(fluency.통계경로(undefined, env), expected);
  assert.equal(fluency.통계경로(undefined, { ...env, SYNK_SNS_COMMENT_STATE: 'state' }), path.join(path.resolve('state'), 'fluency-advisory.json'));
  assert.equal(fluency.통계경로('a.json', { ...env, SYNK_FLUENCY_ADVISORY_STATS: 'b.json' }), path.resolve('a.json'));
  assert.equal(fluency.통계경로(undefined, { ...env, SYNK_FLUENCY_ADVISORY_STATS: 'b.json' }), path.resolve('b.json'));
});

// ───────── 3. sns댓글소통 run() 통합 ─────────

const 정본 = 페르소나.loadPersonas();
// 운영 중에 바꾸는 플랫폼 한도(0이면 멈춤)에 이 시험이 흔들리지 않게 비운다. 지금 한도는 sns댓글소통.test.js가 한 곳에서 본다.
const doc = { ...정본, defaults: { ...정본.defaults, platformLimits: {} } };
const NOW = Date.parse('2026-12-07T03:00:00Z');
const 유호채널 = { id: 'ch-yuho', name: 'yuhobuilds', platform: 'instagram', handle: '@yuhobuilds', url: 'https://www.instagram.com/yuhobuilds/' };
const 댓글행 = (i, o = {}) => ({ id: `meta:${i}`, channelId: 'ch-yuho', sourceAccountId: 'ig-yuho', externalId: `c${i}`, author: `viewer${i}`,
  text: '영상 잘 봤어요, 도움 많이 됐어요', remoteCreatedAt: new Date(NOW - 3600_000).toISOString(), url: 'https://www.instagram.com/reel/Zz1/', ...o });

// 빠른 답장 · 삭제만 하는 작업실 대역(sns댓글소통.test.js 목서버의 quick 경로를 줄인 것)
function 작업실(rows) {
  const s = { rows: rows.map(r => ({ revision: 1, status: 'open', kind: 'comment', source: 'api:instagram', replyDraft: '', outboundSent: false, ...r })),
    attempts: new Map(), moderations: [], calls: [] };
  const res = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  s.fetch = async (url, init = {}) => {
    const p = new URL(url).pathname;
    const body = init.body ? JSON.parse(init.body) : null;
    s.calls.push({ path: p, body });
    if (p === '/api/social/workspace') {
      return res(200, {
        inbox: s.rows.map(r => ({ ...r, inboxReplyState: { alreadyAnswered: r.outboundSent, isAccountReply: false } })),
        replies: { items: s.rows.map(r => ({ inboxId: r.id, canReply: true, alreadyAnswered: r.outboundSent, canDelete: !r.deleted })), attempts: [...s.attempts.values()] },
        inboxProvider: { channels: [{ channelId: 'ch-yuho', enabled: true, canConfigure: true, available: true, canSync: true, missingScopes: [] }] },
        inboxHealth: { channels: [{ channelId: 'ch-yuho', canReply: true }] },
        channels: [{ id: 유호채널.id, name: 유호채널.name, platform: 유호채널.platform, url: 유호채널.url }],
        accounts: [{ id: 'acct-ch-yuho', name: 유호채널.name, platform: 유호채널.platform, handle: 유호채널.handle, canonicalUrl: 유호채널.url }],
      });
    }
    if (p === '/api/social/inbox/reply/quick') {
      const row = s.rows.find(r => r.id === body.inboxId);
      if (!row || row.revision !== body.revision) return res(409, { error: 'revision' });
      const attempt = { id: body.idempotencyKey, inboxId: row.id, text: body.text, status: 'sent', remoteReplyId: `remote-${body.idempotencyKey}`, errorCode: null, message: null };
      row.outboundSent = true; row.revision += 1;
      s.attempts.set(attempt.id, attempt);
      return res(200, { attempt });
    }
    if (p === '/api/social/inbox/moderation/delete') {
      const row = s.rows.find(r => r.id === body.inboxId);
      if (!row || row.revision !== body.revision) return res(409, { error: 'revision' });
      const m = { id: body.idempotencyKey, inboxId: row.id, status: 'deleted', reason: body.reason, errorCode: null, deletedAt: new Date(NOW).toISOString() };
      s.moderations.push(m);
      Object.assign(row, { deleted: true, deletedAt: m.deletedAt, status: 'resolved', revision: row.revision + 1 });
      return res(200, { moderation: m });
    }
    const m = /^\/api\/social\/inbox\/([^/]+)$/.exec(p);
    if (m) {
      const row = s.rows.find(r => r.id === decodeURIComponent(m[1]));
      if (!row || row.revision !== body.revision) return res(409, { error: 'revision' });
      if (body.status) row.status = body.status;
      if (body.replyDraft !== undefined) row.replyDraft = body.replyDraft;
      row.revision += 1;
      return res(200, { item: row });
    }
    return res(404, { error: 'none' });
  };
  s.client = () => { const c = new 워크.WorkspaceClient({ origin: 'https://workspace.synk.im', fetchImpl: s.fetch }); c.cookie = 'synk_company_session=test'; c.csrf = 'csrf-test'; return c; };
  return s;
}
const 모의클로드 = () => async body => {
  const reply = { decision: 'reply', replyText: '봐 주셔서 고마워요, 다음 편도 곧 올릴게요.', replyLanguage: 'ko', detectedLanguage: 'ko', commentKo: '',
    reasonKo: '일반 응원', escalationCategory: 'none', suggestedReply: '', confidence: 0.92 };
  void body;
  return { content: [{ type: 'text', text: JSON.stringify(reply) }] };
};
function 돌리기(server, stateDir, extra = {}) {
  return comments.run({ mode: 'run', hours: 72, channel: null, json: true }, {
    stateDir, client: server.client(), notifyImpl: async () => ({ ok: true }), callClaudeImpl: 모의클로드(), now: NOW,
    personasDoc: doc, dmIndex: { posts: new Map(), keywordsByAccount: new Map() }, env: { NODE_TEST_CONTEXT: 'child-v8' },
    sleepImpl: async () => {}, ...extra,
  });
}
const rowsFor = () => [댓글행(1), 댓글행(2, { text: '무료 팔로워 https://bit.ly/abc' })];
const 원장 = d => JSON.parse(fs.readFileSync(path.join(d, 'state.json'), 'utf8'));
const 상태들 = d => Object.fromEntries(Object.entries(원장(d).items).map(([k, it]) => [k, it.status]));

test('run(mode run)은 답글 · 스팸 삭제를 그대로 하고 그림자 자문 통계만 누적한다', async t => {
  const plainDir = temp(t), shadowDir = temp(t), statsFile = path.join(temp(t), 'fluency-advisory.json');
  // 짧은 외부 ID인 c1은 통계에 남는 16진수 키 안에도 우연히 나타난다.
  const rows = rowsFor().map(row => ({ ...row, externalId: 'comment-' + row.externalId }));
  const plainServer = 작업실(structuredClone(rows)), shadowServer = 작업실(structuredClone(rows));
  const plain = await 돌리기(plainServer, plainDir);
  assert.equal(plain.code, 0, JSON.stringify(plain.report));
  assert.deepEqual([plain.report.counts.sent, plain.report.counts.spam_deleted], [1, 1]);
  assert.deepEqual(fs.readdirSync(plainDir).filter(n => /fluency/.test(n)), [], '주입하지 않으면 상태 폴더에 통계를 만들지 않는다');

  // 모델이 쓴 답글은 원래 결과 포집 대상이 아니다. 규칙으로 확정된 스팸 삭제만 그림자 자문을 받는다.
  const spamFeatures = { platform: 'instagram', lang: 'ko', category: 'ad_promo', isChildReply: false };
  const { sovereignPack, sovereignManifest } = policy([rule(replyFeatures, 'auto_reply'), rule(spamFeatures, 'spam_deleted', 0.95)]);
  const calls = [];
  const 연결 = { tryDecideChoice(input) { calls.push(input); return bridge.tryDecideChoice(input); } };
  const shadow = await 돌리기(shadowServer, shadowDir, { fluencyAdvisory: { env: {}, statsFile, sovereignPack, sovereignManifest, 연결 } });
  assert.deepEqual(shadow.report.counts, plain.report.counts, '보고의 기존 숫자가 같다');
  assert.deepEqual(상태들(shadowDir), 상태들(plainDir));
  assert.deepEqual(shadowServer.calls.map(c => c.path), plainServer.calls.map(c => c.path), '작업실에 부른 순서가 같다');
  const stats = fluency.읽기댓글자문통계({ statsFile });
  assert.deepEqual([stats.total, stats.hits, stats.misses, stats.agreed, stats.disagreed], [1, 1, 0, 1, 0]);
  assert.deepEqual(stats.byVerdict, { spam_deleted: { total: 1, hits: 1, agreed: 1 } });
  assert.deepEqual(calls.map(c => c.sovereignState), [{ task, ...spamFeatures }]);
  for (const input of calls) {
    assert.deepEqual(Object.keys(input.sovereignState).sort(), ['category', 'isChildReply', 'lang', 'platform', 'task']);
    assert.ok(!JSON.stringify(input.sovereignState).includes('viewer'));
  }
  const raw = fs.readFileSync(statsFile, 'utf8');
  assert.equal(stats.recordedKeys.length, 1);
  assert.match(stats.recordedKeys[0], /^[0-9a-f]{24}$/);
  for (const row of rows) {
    for (const text of [row.author, row.sourceAccountId, row.id, row.externalId]) assert.ok(!raw.includes(text), text);
  }
  for (const text of ['bit.ly', '영상 잘 봤어요']) assert.ok(!raw.includes(text), text);

  // 같은 회차를 다시 돌려도 이미 센 결과는 다시 세지 않는다
  await 돌리기(shadowServer, shadowDir, { fluencyAdvisory: { env: {}, statsFile, sovereignPack, sovereignManifest } });
  assert.equal(fluency.읽기댓글자문통계({ statsFile }).total, 1);
});

test('포집댓글결과는 다섯 인자 호출의 반환을 그대로 지키고 자문 기록은 기다리기로 끝난다', async t => {
  const spool = temp(t), statsFile = path.join(temp(t), 'fluency-advisory.json');
  const fields = { source: 'name_rule', status: 'sent', model: 'deterministic:name_rule', executionLayer: 'L0_CODE' };
  const row = { platform: 'instagram', lang: 'ko' };
  // GA11: 기본 통계 경로가 가리키는 자리를 임시 폴더로 돌려 놓고, 다섯 인자 호출이 거기에 아무것도 만들지 않는지 실제로 본다.
  const home = temp(t), keys = ['LOCALAPPDATA', 'XDG_STATE_HOME', 'SYNK_FLUENCY_ADVISORY_STATS', 'SYNK_FLUENCY_ADVISORY_SERVER_STATS', 'SYNK_SNS_COMMENT_STATE'];
  const saved = Object.fromEntries(keys.map(k => [k, process.env[k]]));
  t.after(() => { for (const k of keys) { if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k]; } });
  for (const k of keys.slice(2)) delete process.env[k];
  process.env.LOCALAPPDATA = home;
  process.env.XDG_STATE_HOME = home;
  const 기본자리 = fluency.통계경로(undefined, process.env), 서버자리 = fluency.서버수신통계경로(undefined, process.env);
  assert.ok(기본자리.startsWith(home) && 서버자리.startsWith(home), '기본 경로가 임시 폴더 아래로 바뀌었다');
  const five = await comments.포집댓글결과('instagram:a:b', row, {}, fields, spool);
  assert.equal(five.ok, true);
  await comments.기다리기댓글자문();
  assert.equal(fs.existsSync(statsFile), false);
  assert.equal(fs.existsSync(기본자리), false, '실제 기본 통계 경로에 파일이 생기지 않는다');
  assert.equal(fs.existsSync(서버자리), false);
  assert.deepEqual(fs.readdirSync(home), [], '임시 LOCALAPPDATA/XDG_STATE_HOME 아래에 아무 폴더도 만들지 않는다');
  const { sovereignPack, sovereignManifest } = activePack();
  const six = comments.포집댓글결과('instagram:a:c', row, {}, fields, spool, { env: {}, statsFile, sovereignPack, sovereignManifest });
  assert.equal(typeof six?.then, 'function', '반환은 기존 포집 약속 그대로다');
  assert.equal((await six).ok, true);
  await comments.기다리기댓글자문();
  assert.deepEqual(fluency.요약댓글자문통계(fluency.읽기댓글자문통계({ statsFile })).agreeRate, 1);
  assert.equal(comments.포집댓글결과('k', row, {}, { status: 'pending' }, spool, { env: {}, statsFile }), undefined);
});

// ───────── 4. 고유엔진점검 · 아침점검 ─────────

function morningOptions(dir, now) {
  const checkedAt = now.toISOString();
  return { now, 점검방: path.join(dir, 'morning'), gitLockLogFile: path.join(dir, 'lock.jsonl'),
    sovereignManifestPath: path.join(dir, 'none-manifest.json'), sovereignPackPath: path.join(dir, 'none-pack.json'),
    sovereignStateFile: path.join(dir, 'sent.json'),
    backupHealthFile: write(path.join(dir, 'backup.json'), { schemaVersion: 1, checkedAt,
      components: ['server', 'onedrive'].map(id => ({ id, label: id, status: 'healthy', lastSuccessAt: checkedAt, codes: [] })) }),
    opsStatusFile: write(path.join(dir, 'ops.json'), { schemaVersion: 1, checkedAt, state: 'ok', behind: 0, unpushed: 0, head: 'abc1234' }),
    uptimeSeconds: 7200, skipFieldNoteArchive: true, skipTempSweep: true, skipWorkflowBoardSync: true,
    staleWorktreesCheck: () => [], docHealthCheck: () => [], fieldCardsCheck: () => ({ 오류: [], 스택충돌: [], 만료: [] }),
    실행: () => ({ code: 0, stdout: '[]', stderr: '' }),
    readSnsRemote: async () => ({ appRunning: true, connections: [{ platform: 'youtube', state: 'connected', checkedAt }],
      inbox: [], jobs: { total: 2, overdue: 0, recentFailed: 0 } }) };
}

test('고유엔진 점검과 아침 점검은 Fluency 자문 통계를 읽기만 하고 없거나 깨져도 조용하다', async t => {
  const dir = temp(t), statsFile = path.join(dir, 'fluency-advisory.json');
  const paths = { manifestPath: path.join(dir, 'm.json'), packPath: path.join(dir, 'p.json') };
  assert.equal('fluencyAdvisory' in engines.고유엔진건강점검(paths), false, '시험에서 경로가 없으면 읽지 않는다');
  const check = () => engines.고유엔진건강점검({ ...paths, fluencyAdvisoryStatsFile: statsFile });
  const empty = check();
  assert.equal(empty.fluencyAdvisory, null);
  assert.deepEqual([empty.status, empty.ok, empty.issues], ['missing', true, []]);
  for (const [key, actualVerdict, advisory] of [['a', 'auto_reply', { ok: true, verdict: 'auto_reply' }],
    ['b', 'hold_review', { ok: true, verdict: 'auto_reply' }], ['c', 'escalated', null]]) {
    fluency.기록댓글자문통계({ key, actualVerdict, advisory, statsFile });
  }
  const full = check();
  assert.deepEqual(full.fluencyAdvisory, { total: 3, hits: 2, misses: 1, agreed: 1, disagreed: 1, hitRate: 2 / 3, agreeRate: 0.5 });
  assert.deepEqual([full.status, full.ok, full.issues], [empty.status, empty.ok, empty.issues], '엔진 상태는 바뀌지 않는다');

  const now = new Date('2026-12-19T00:00:00Z');
  const result = await morning.실행({ ...morningOptions(dir, now), fluencyAdvisoryStatsFile: statsFile, dryRun: true });
  assert.deepEqual(result.sovereign.fluencyAdvisory, full.fluencyAdvisory);
  assert.doesNotMatch(result.text, /Fluency|자문/);
  write(statsFile, '{');
  assert.equal(check().fluencyAdvisory, null);
  const broken = await morning.실행({ ...morningOptions(dir, now), fluencyAdvisoryStatsFile: statsFile, dryRun: true });
  assert.equal(broken.sovereign.fluencyAdvisory, null);
  assert.equal(broken.counts.attention, result.counts.attention, '손상돼도 알림 수가 늘지 않는다');
  fs.rmSync(statsFile);
  const none = await morning.실행({ ...morningOptions(dir, now), fluencyAdvisoryStatsFile: statsFile, dryRun: true });
  assert.equal(none.sovereign.fluencyAdvisory, null);
  assert.doesNotMatch(none.text, /Fluency|자문/);
});

// ───────── 5. 서버 내보내기 · PC 받기 · 서버 묶음 ─────────

function healthContext(dir) {
  const p = { repo: '', state: path.join(dir, 'state'), exports: path.join(dir, 'exports') };
  p.runs = path.join(p.state, 'runs');
  fs.mkdirSync(p.runs, { recursive: true });
  return { p, node: process.execPath, sys: () => ({}), now: () => Date.parse('2026-12-17T00:10:00Z'),
    childEnv: overrides => overrides, send: async () => ({ ok: true }) };
}

test('health는 통계가 있을 때만 recordedKeys를 뺀 요약을 내보내고 실패해도 판정을 바꾸지 않는다', async t => {
  const dir = temp(t), c = healthContext(dir);
  const clean = { status: 'ok', code: null, detail: { issues: 0 } };
  assert.deepEqual(await health(c), clean);
  const src = path.join(c.p.state, 'sns-comment-auto', 'fluency-advisory.json');
  fs.mkdirSync(path.dirname(src), { recursive: true });
  for (const [key, actualVerdict, advisory] of [['x1', 'auto_reply', { ok: true, verdict: 'auto_reply' }], ['x2', 'spam_deleted', null]]) {
    fluency.기록댓글자문통계({ key, actualVerdict, advisory, statsFile: src });
  }
  const local = fluency.읽기댓글자문통계({ statsFile: src });
  assert.deepEqual(await health(c), { ...clean, detail: { issues: 0, fluencyAdvisoryExport: 'ok' } });
  const out = path.join(c.p.exports, 'telemetry', 'fluency-advisory.json');
  const exported = JSON.parse(fs.readFileSync(out, 'utf8'));
  const { recordedKeys, ...rest } = local;
  assert.ok(recordedKeys.length === 2);
  assert.deepEqual(exported, rest);
  assert.deepEqual(Object.keys(exported).sort(), ['agreed', 'byVerdict', 'disagreed', 'hits', 'misses', 'schema', 'total', 'updatedAt']);
  for (const k of recordedKeys) assert.ok(!fs.readFileSync(out, 'utf8').includes(k));
  assert.deepEqual(자문요약(exported), exported);
  write(src, '{');
  assert.deepEqual(await health(c), { ...clean, detail: { issues: 0, fluencyAdvisoryExport: 'FLUENCY_ADVISORY_INVALID' } });
  write(src, 'x'.repeat(40000));
  assert.deepEqual(await health(c), { ...clean, detail: { issues: 0, fluencyAdvisoryExport: 'FLUENCY_ADVISORY_TOO_LARGE' } });
  assert.deepEqual(JSON.parse(fs.readFileSync(out, 'utf8')), exported, '실패하면 앞서 내보낸 요약을 덮지 않는다');
});

function 짐서버(files) {
  const sha = buf => sha256Hex(buf);
  return async 짐 => {
    if (짐.mode === 'list') return { present: true, entries: files.map(f => ({ rel: f.rel, size: f.buf.length, mtime: f.mtime })) };
    return { files: files.filter(f => 짐.rels.includes(f.rel)).map(f => ({ rel: f.rel, size: f.buf.length, sha256: sha(f.buf), body: f.buf.toString('base64'), mtime: f.mtime })) };
  };
}

test('받기는 telemetry/fluency-advisory.json을 꼴 확인 뒤 PC 텔레메트리 자리에 원자적으로 둔다', async t => {
  const dir = temp(t);
  const 기본옵션 = { 작업본: path.join(dir, 'repo'), 집: path.join(dir, 'home'), 로컬: path.join(dir, 'local'), 알림: async () => ({ ok: true }) };
  const summary = { schema: fluency.schema, updatedAt: '2026-12-19T00:00:00.000Z', total: 2, hits: 1, misses: 1, agreed: 1, disagreed: 0,
    byVerdict: { auto_reply: { total: 1, hits: 1, agreed: 1 }, spam_deleted: { total: 1, hits: 0, agreed: 0 } } };
  const rel = 'telemetry/fluency-advisory.json';
  assert.equal(받기모듈.받을칸인가(rel), true);
  assert.equal(받기모듈.받을칸인가('telemetry/other.json'), false);
  assert.equal(받기모듈.텔레메트리자문칸.test(rel), true);
  const buf = Buffer.from(JSON.stringify(summary, null, 1) + '\n');
  const 받음 = await 받기모듈.받기({ ...기본옵션, 읽기: 짐서버([{ rel, buf, mtime: Date.parse('2026-12-19T00:00:00Z') }]) });
  assert.equal(받음.코드, 0, JSON.stringify(받음));
  // GA3 · A2: 서버 요약은 로컬 기록 파일과 다른 fluency-advisory-server.json에 받는다.
  const dest = path.join(dir, 'local', process.platform === 'win32' ? 'SYNK' : 'synk', 'cortex-native', 'telemetry', 'fluency-advisory-server.json');
  assert.deepEqual(JSON.parse(fs.readFileSync(dest, 'utf8')), summary);
  assert.deepEqual(fluency.요약댓글자문통계(fluency.읽기댓글자문통계({ statsFile: dest })).hitRate, 0.5);
  assert.deepEqual(fs.readdirSync(path.dirname(dest)), ['fluency-advisory-server.json']);
  // GA1: 디스크에는 받은 원본 바이트가 아니라 정규화한 순수 요약만 둔다.
  assert.notDeepEqual(fs.readFileSync(dest), buf);
  assert.equal(fs.readFileSync(dest, 'utf8'), JSON.stringify(summary, null, 2) + '\n');

  // 옵션 자리와 서버가 새로울 때 바꾸기
  const 옵션자리 = path.join(dir, 'custom', 'fluency.json');
  const newer = { ...summary, updatedAt: '2026-12-19T06:00:00.000Z', total: 3, misses: 2,
    byVerdict: { ...summary.byVerdict, hold_review: { total: 1, hits: 0, agreed: 0 } } };
  const r2 = await 받기모듈.받기({ ...기본옵션, fluency자문: 옵션자리,
    읽기: 짐서버([{ rel, buf: Buffer.from(JSON.stringify(newer)), mtime: Date.parse('2026-12-19T06:00:00Z') }]) });
  assert.equal(r2.코드, 0);
  assert.equal(JSON.parse(fs.readFileSync(옵션자리, 'utf8')).total, 3);

  // 꼴이 틀리거나 지문 · 크기 초과는 두지 않는다
  for (const bad of [{ ...summary, total: 9 }, { ...summary, recordedKeys: ['a'.repeat(24)] }, { ...summary, schema: 'x' },
    { ...summary, author: 'viewer_secret' }, { ...summary, commentText: '원문 댓글' }, { ...summary, recordedKeys: [] },
    { ...summary, byVerdict: { ...summary.byVerdict, auto_reply: { total: 1, hits: 1, agreed: 1, author: 'viewer_secret' } } },
    { ...summary, updatedAt: 'Sat, 19 Dec 2026 00:00:00 GMT (viewer@example.com)' }]) {
    const before = fs.readFileSync(dest, 'utf8');
    const r = await 받기모듈.받기({ ...기본옵션, 읽기: 짐서버([{ rel, buf: Buffer.from(JSON.stringify(bad)), mtime: Date.parse('2026-12-20T00:00:00Z') }]) });
    assert.equal(r.코드, 1);
    assert.deepEqual(r.요약.꼴틀림, [`${rel}(SHAPE)`]);
    assert.equal(fs.readFileSync(dest, 'utf8'), before);
  }
  const big = Buffer.from(JSON.stringify({ ...summary, pad: 'x'.repeat(33 * 1024) }));
  const r3 = await 받기모듈.받기({ ...기본옵션, 읽기: 짐서버([{ rel, buf: big, mtime: Date.parse('2026-12-20T00:00:00Z') }]) });
  assert.deepEqual(r3.요약.꼴틀림, [`${rel}(SHAPE)`]);

  // 받는 폴더가 링크면 쓰지 않는다
  const real = path.join(dir, 'real-tele'), linkDir = path.join(dir, 'link-tele');
  fs.mkdirSync(real);
  let linked = true;
  try { fs.symlinkSync(real, linkDir, 'junction'); } catch { linked = false; }
  if (linked) {
    const r4 = await 받기모듈.받기({ ...기본옵션, fluency자문: path.join(linkDir, 'fluency-advisory.json'),
      읽기: 짐서버([{ rel, buf, mtime: Date.parse('2026-12-21T00:00:00Z') }]) });
    assert.equal(r4.코드, 1);
    assert.match(r4.요약.실패.join(','), /SYMLINK_REJECTED/);
    assert.deepEqual(fs.readdirSync(real), []);
  }
});

test('서버 묶음은 tools/lib 밖을 부르지 않고 자동화서버 파일은 LF 줄끝만 쓴다', () => {
  const files = collectFiles();
  assert.ok(files.includes('tools/자동화서버/jobs/health.mjs'));
  assert.ok(!files.includes('tools/worker-loop/wal-lock.cjs'));
  assert.ok(!files.includes('tools/자동화서버/받기.cjs'));
  for (const rel of ['tools/자동화서버/jobs/health.mjs', 'tools/자동화서버/받기.cjs']) {
    assert.equal(fs.readFileSync(new URL('../' + rel, import.meta.url)).includes(13), false, rel);
  }
});

// ───────── 6. 자기개선동기 재시도 ─────────

const 시험토큰 = 'TestOnlyUploadToken_0123456789abcdefghijkl';
const 답 = (status, 값 = { stored: true, changed: false, decisions: [] }, 종류 = 'application/json') =>
  new Response(typeof 값 === 'string' ? 값 : JSON.stringify(값), { status, headers: { 'content-type': 종류 } });
function 차례서버(차례) {
  const 부름 = [], 취소 = [];
  const fetchImpl = async () => {
    const 다음 = 차례[Math.min(부름.length, 차례.length - 1)];
    부름.push(다음);
    if (다음 instanceof Error) throw 다음;
    const r = typeof 다음 === 'number' ? 답(다음, 다음 === 200 ? undefined : { error: 'x' }) : 다음;
    const cancel = r.body.cancel.bind(r.body);
    r.body.cancel = async (...a) => { 취소.push(r.status); return cancel(...a); };
    return r;
  };
  return { 부름, 취소, fetchImpl };
}

test('판올리기는 502 · 503 · 504와 연결 오류만 두 번까지 다시 하고 답을 버린 뒤 기다린다', async () => {
  const 판 = { status: 'ok' };
  for (const [차례, 횟수] of [[[502, 200], 2], [[503, 504, 200], 3], [[new TypeError('fetch failed'), 200], 2],
    [[Object.assign(new Error('timeout'), { name: 'TimeoutError' }), 503, 200], 3]]) {
    const 서버 = 차례서버(차례), 쉼 = [];
    const r = await 동기.판올리기({ origin: 'https://workspace.synk.im', token: 시험토큰, 판, fetchImpl: 서버.fetchImpl,
      retryDelaysMs: [10, 20], sleepImpl: async ms => { 쉼.push(ms); } });
    assert.deepEqual(r, { stored: true, changed: false, decisions: [] });
    assert.equal(서버.부름.length, 횟수);
    assert.deepEqual(쉼, [10, 20].slice(0, 횟수 - 1));
    assert.deepEqual(서버.취소, 차례.filter(x => typeof x === 'number' && x !== 200), '다시 하기 전에 답을 버린다');
  }
});

test('동기화는 502가 세 번이면 UPLOAD_FAILED(502)로 멈추고 401 · 403 · 500 · 꼴 틀린 답은 한 번만 부른다', async t => {
  const 방 = temp(t), 파일 = path.join(방, 'workspace-decisions.json');
  const 앞 = JSON.stringify({ 받은때: null, 판단: [] });
  fs.writeFileSync(파일, 앞);
  const 부르기 = (fetchImpl, extra = {}) => 동기.동기화({ RSI방: 방, 토큰: 시험토큰, fetchImpl, env: {}, sleepImpl: async () => {}, ...extra });
  const 셋 = 차례서버([502, 502, 502, 200]);
  await assert.rejects(부르기(셋.fetchImpl), { code: 'UPLOAD_FAILED', status: 502 });
  assert.equal(셋.부름.length, 3);
  assert.equal(fs.readFileSync(파일, 'utf8'), 앞);
  const 끊김 = 차례서버([new TypeError('fetch failed')]);
  await assert.rejects(부르기(끊김.fetchImpl), /fetch failed/);
  assert.equal(끊김.부름.length, 3);
  for (const [상태, code] of [[401, 'UPLOAD_TOKEN_REFUSED'], [403, 'UPLOAD_FAILED'], [500, 'UPLOAD_FAILED'], [400, 'UPLOAD_FAILED'], [404, 'UPLOAD_FAILED'], [422, 'UPLOAD_FAILED']]) {
    const 서버 = 차례서버([상태, 200]);
    await assert.rejects(부르기(서버.fetchImpl), { code, status: 상태 });
    assert.equal(서버.부름.length, 1, `${상태}는 다시 하지 않는다`);
    assert.equal(fs.readFileSync(파일, 'utf8'), 앞);
  }
  const 꼴 = 차례서버([답(200, '<html>', 'text/html'), 200]);
  await assert.rejects(부르기(꼴.fetchImpl), { code: 'BAD_RESPONSE' });
  assert.equal(꼴.부름.length, 1);
  const 한번 = 차례서버([503, 200]);
  await assert.rejects(부르기(한번.fetchImpl, { retryDelaysMs: [] }), { code: 'UPLOAD_FAILED', status: 503 });
  assert.equal(한번.부름.length, 1, 'retryDelaysMs를 비우면 다시 하지 않는다');
  const 성공 = 차례서버([504, 200]);
  const r = await 부르기(성공.fetchImpl);
  assert.equal(r.됨, true);
  assert.equal(성공.부름.length, 2);
});

// ───────── 7. 1차 교차 검수 회귀(A1~A5, GA1~GA6, GA10) ─────────

const 기본통계 = () => ({ schema: fluency.schema, updatedAt: '2026-12-19T00:00:00.000Z', total: 1, hits: 1, misses: 0, agreed: 1, disagreed: 0,
  byVerdict: { auto_reply: { total: 1, hits: 1, agreed: 1 } } });

test('A1 · GA2: 댓글 자문 통계는 worker-loop 락 없이 tools/lib/OS잠금.js 커널 락으로 직렬화하고 경합은 LOCKED로 물러난다', async t => {
  const source = fs.readFileSync(new URL('../tools/lib/댓글고유진단.js', import.meta.url), 'utf8');
  assert.doesNotMatch(source, /\b(?:require|import)\s*\([^)]*(?:worker-loop|wal-lock)/, 'tools/lib 밖을 부르지 않는다');
  assert.match(source, /require\('\.\/OS잠금\.js'\)/, '같은 tools/lib의 커널 락을 쓴다');
  assert.doesNotMatch(source, /openSync\(lockPath, 'wx'|unlinkSync|lockStaleMs|락잡기|락풀기/, '만료 락 회수(TOCTOU) 경로가 없다');
  const dir = temp(t), statsFile = path.join(dir, 'fluency-advisory.json'), lockFile = statsFile + '.lock.sqlite';
  // 다른 핸들이 커널 락을 쥐고 있으면 기다리다 LOCKED로 물러나고 통계를 쓰지 않는다.
  const 남 = OS잠금(lockFile);
  assert.equal(남.busy, undefined);
  try {
    const 시작 = Date.now();
    const locked = fluency.기록댓글자문통계({ key: 'k1', actualVerdict: 'auto_reply', advisory: null, statsFile });
    assert.deepEqual(locked, { ok: false, skipped: true, reason: 'LOCKED' });
    assert.ok(Date.now() - 시작 < 5000);
    assert.equal(fs.existsSync(statsFile), false);
  } finally { 남.풀기(); }
  // 풀리면 바로 기록하고, 낡은 .lock 파일은 이제 아무 영향이 없다.
  fs.writeFileSync(statsFile + '.lock', 'stale');
  const r = fluency.기록댓글자문통계({ key: 'k1', actualVerdict: 'auto_reply', advisory: null, statsFile });
  assert.equal(r.recorded, true);
  // 기록이 끝나면 커널 락도 풀려 다른 핸들이 곧바로 잡는다.
  const 다음 = OS잠금(lockFile);
  assert.equal(다음.busy, undefined);
  다음.풀기();
  // 락 자리가 심볼릭 링크면 쓰지 않는다.
  const dir2 = temp(t), stats2 = path.join(dir2, 'fluency-advisory.json');
  fs.symlinkSync(path.join(dir2, 'elsewhere.sqlite'), stats2 + '.lock.sqlite');
  assert.equal(fluency.기록댓글자문통계({ key: 'k2', actualVerdict: 'auto_reply', advisory: null, statsFile: stats2 }).ok, false);
  assert.equal(fs.existsSync(stats2), false);
  assert.equal(fs.existsSync(path.join(dir2, 'elsewhere.sqlite')), false);
});

test('GA4 · A1: 시험 자리에서 env에 SYNK_FLUENCY_ADVISORY_STATS 하나만 주면 서버 수신 기본 파일을 합산하지 않는다', async t => {
  const dir = temp(t), local = write(path.join(dir, 'local.json'), 기본통계());
  // 지정하지 않은 서버 수신 쪽의 기본 자리(XDG_STATE_HOME · LOCALAPPDATA)에 큰 값을 둬도 읽지 않는다.
  const state = path.join(dir, 'state');
  const env = { NODE_TEST_CONTEXT: 'child', XDG_STATE_HOME: state, LOCALAPPDATA: state, SYNK_FLUENCY_ADVISORY_STATS: local };
  const 기본서버 = fluency.서버수신통계경로(undefined, env);
  assert.ok(기본서버.startsWith(state));
  write(기본서버, { ...기본통계(), total: 7, hits: 7, agreed: 7, byVerdict: { auto_reply: { total: 7, hits: 7, agreed: 7 } } });
  const paths = { manifestPath: path.join(dir, 'm.json'), packPath: path.join(dir, 'p.json') };
  assert.deepEqual(engines.고유엔진건강점검({ ...paths, env }).fluencyAdvisory,
    { total: 1, hits: 1, misses: 0, agreed: 1, disagreed: 0, hitRate: 1, agreeRate: 1 }, '지정한 파일 건수만 센다');
  // 서버 쪽만 지정하면 로컬 기본 자리는 읽지 않는다.
  const env2 = { NODE_TEST_CONTEXT: 'child', XDG_STATE_HOME: state, LOCALAPPDATA: state, SYNK_FLUENCY_ADVISORY_SERVER_STATS: local };
  write(fluency.통계경로(undefined, { XDG_STATE_HOME: state, LOCALAPPDATA: state }), { ...기본통계(), total: 5, hits: 5, agreed: 5, byVerdict: { auto_reply: { total: 5, hits: 5, agreed: 5 } } });
  assert.equal(engines.고유엔진건강점검({ ...paths, env: env2 }).fluencyAdvisory.total, 1);
  // 운영 자리(시험 표시 없음)에서는 두 기본 자리를 합산한다.
  const 원래 = process.env.NODE_TEST_CONTEXT;
  delete process.env.NODE_TEST_CONTEXT;
  try {
    assert.equal(engines.고유엔진건강점검({ ...paths, env: { XDG_STATE_HOME: state, LOCALAPPDATA: state } }).fluencyAdvisory.total, 12);
  } finally { if (원래 !== undefined) process.env.NODE_TEST_CONTEXT = 원래; }
});

test('A3 · GA2: BOM을 벗기고 엄격한 ISO-8601 UTC만 받아 정규화하며 여분 키를 거절한다', async t => {
  const dir = temp(t), statsFile = path.join(dir, 'fluency-advisory.json');
  write(statsFile, '\uFEFF' + JSON.stringify(기본통계()));
  assert.equal(fluency.읽기댓글자문통계({ statsFile }).total, 1, 'UTF-8 BOM이 붙어도 읽는다');
  const source = fs.readFileSync(new URL('../tools/lib/댓글고유진단.js', import.meta.url), 'utf8');
  assert.ok(source.includes(String.raw`.replace(/^\uFEFF/, '')`));

  const 이상한때 = ['Sat, 19 Dec 2026 00:00:00 GMT (viewer@example.com)', 'Sat, 19 Dec 2026 00:00:00 GMT', '2026-12-19',
    '2026-12-19T00:00:00+09:00', '2026-12-19T00:00:00.000Z viewer@example.com', '2026-02-30T00:00:00Z', '2026-12-19 00:00:00Z'];
  for (const updatedAt of 이상한때) {
    assert.throws(() => fluency.검증댓글자문통계({ ...기본통계(), updatedAt }), { message: 'INVALID_STATS' }, updatedAt);
    assert.equal(자문요약({ ...기본통계(), updatedAt }), null, updatedAt);
  }
  for (const [updatedAt, 정규] of [['2026-12-19T00:00:00Z', '2026-12-19T00:00:00.000Z'], ['2026-12-19T00:00:00.5Z', '2026-12-19T00:00:00.500Z']]) {
    assert.equal(fluency.검증댓글자문통계({ ...기본통계(), updatedAt }).updatedAt, 정규);
    assert.equal(자문요약({ ...기본통계(), updatedAt }).updatedAt, 정규);
  }
  for (const bad of [{ ...기본통계(), author: 'viewer' }, { ...기본통계(), commentText: '원문' }, { ...기본통계(), hitRate: 1 },
    { ...기본통계(), byVerdict: { auto_reply: { total: 1, hits: 1, agreed: 1, author: 'viewer' } } }]) {
    assert.throws(() => fluency.검증댓글자문통계(bad), { message: 'INVALID_STATS' });
    assert.equal(fluency.요약댓글자문통계(bad), null);
  }
  assert.equal(fluency.검증댓글자문통계({ ...기본통계(), recordedKeys: ['a'.repeat(24)] }).recordedKeys.length, 1, '로컬 기록의 지문 칸은 받는다');
});

test('GA3 · A2: 서버 수신 파일은 로컬 기록 파일과 다른 자리이고 고유엔진 점검은 둘을 합산한다', async t => {
  const env = { LOCALAPPDATA: 'C:\\L', XDG_STATE_HOME: '/x' };
  const expected = process.platform === 'win32'
    ? path.join('C:\\L', 'SYNK', 'cortex-native', 'telemetry', 'fluency-advisory-server.json')
    : path.join('/x', 'synk', 'cortex-native', 'telemetry', 'fluency-advisory-server.json');
  assert.equal(fluency.서버수신통계경로(undefined, env), expected);
  assert.notEqual(fluency.서버수신통계경로(undefined, env), fluency.통계경로(undefined, env));
  assert.equal(fluency.서버수신통계경로('s.json', { ...env, SYNK_FLUENCY_ADVISORY_SERVER_STATS: 'b.json' }), path.resolve('s.json'));
  assert.equal(fluency.서버수신통계경로(undefined, { ...env, SYNK_FLUENCY_ADVISORY_SERVER_STATS: 'b.json' }), path.resolve('b.json'));
  // 받기의 기본 자리도 서버 수신 파일이다.
  assert.equal(path.basename(받기모듈.설정({ 작업본: '/w', env: { SYNK_FLUENCY_ADVISORY_SERVER_STATS: '/srv.json' } }).자리.fluency자문), 'srv.json');
  assert.equal(받기모듈.설정({ 작업본: '/w', env }).자리.fluency자문, expected);

  const dir = temp(t), local = path.join(dir, 'tele', 'fluency-advisory.json'), server = path.join(dir, 'tele', 'fluency-advisory-server.json');
  const paths = { manifestPath: path.join(dir, 'm.json'), packPath: path.join(dir, 'p.json') };
  const envs = { SYNK_FLUENCY_ADVISORY_STATS: local, SYNK_FLUENCY_ADVISORY_SERVER_STATS: server };
  assert.equal(engines.고유엔진건강점검({ ...paths, env: envs }).fluencyAdvisory, null, '둘 다 없으면 null');
  for (const [key, actualVerdict, advisory] of [['a', 'auto_reply', { ok: true, verdict: 'auto_reply' }], ['b', 'escalated', null]]) {
    fluency.기록댓글자문통계({ key, actualVerdict, advisory, env: envs });
  }
  assert.deepEqual(engines.고유엔진건강점검({ ...paths, env: envs }).fluencyAdvisory,
    { total: 2, hits: 1, misses: 1, agreed: 1, disagreed: 0, hitRate: 0.5, agreeRate: 1 }, '로컬만 있어도 읽는다');
  write(server, { ...기본통계(), total: 2, hits: 2, agreed: 1, disagreed: 1,
    byVerdict: { auto_reply: { total: 1, hits: 1, agreed: 1 }, hold_review: { total: 1, hits: 1, agreed: 0 } } });
  assert.deepEqual(engines.고유엔진건강점검({ ...paths, env: envs }).fluencyAdvisory,
    { total: 4, hits: 3, misses: 1, agreed: 2, disagreed: 1, hitRate: 3 / 4, agreeRate: 2 / 3 }, '로컬과 서버를 더한다');
  assert.equal(fluency.읽기댓글자문통계({ statsFile: local }).recordedKeys.length, 2, '서버 수신 파일이 로컬 지문을 덮지 않는다');
  write(local, '{');
  assert.deepEqual(engines.고유엔진건강점검({ ...paths, env: envs }).fluencyAdvisory,
    { total: 2, hits: 2, misses: 0, agreed: 1, disagreed: 1, hitRate: 1, agreeRate: 0.5 }, '한쪽이 손상돼도 다른 쪽으로 Fail-Open');
  write(server, '{');
  assert.equal(engines.고유엔진건강점검({ ...paths, env: envs }).fluencyAdvisory, null);
  // 파일을 명시하면 그 파일만 읽는다.
  const only = write(path.join(dir, 'only.json'), 기본통계());
  write(server, 기본통계());
  assert.equal(engines.고유엔진건강점검({ ...paths, env: envs, fluencyAdvisoryStatsFile: only }).fluencyAdvisory.total, 1);
  // 같은 파일을 두 번 세지 않는다.
  assert.equal(engines.고유엔진건강점검({ ...paths, env: { SYNK_FLUENCY_ADVISORY_STATS: server, SYNK_FLUENCY_ADVISORY_SERVER_STATS: server } }).fluencyAdvisory.total, 1);
});

test('GA1: 받기는 recordedKeys · 작성자 · 원문 같은 여분 키를 거절하고 정규화한 요약만 원자 저장한다', async t => {
  const dir = temp(t), dest = path.join(dir, 'tele', 'fluency-advisory-server.json');
  const 옵션 = { 작업본: path.join(dir, 'repo'), 집: path.join(dir, 'home'), 로컬: path.join(dir, 'local'), 알림: async () => ({ ok: true }), fluency자문: dest };
  const rel = 'telemetry/fluency-advisory.json';
  const raw = Buffer.from('\uFEFF' + JSON.stringify({ ...기본통계(), updatedAt: '2026-12-19T00:00:00Z' }));
  const r = await 받기모듈.받기({ ...옵션, 읽기: 짐서버([{ rel, buf: raw, mtime: Date.parse('2026-12-19T00:00:00Z') }]) });
  assert.equal(r.코드, 0, JSON.stringify(r));
  const clean = JSON.stringify(기본통계(), null, 2) + '\n';
  assert.equal(fs.readFileSync(dest, 'utf8'), clean, 'BOM · 비정규 시각을 벗긴 순수 요약만 쓴다');
  for (const extra of [{ recordedKeys: [] }, { author: 'viewer' }, { commentText: '원문' }, { hitRate: 1 }]) {
    const bad = Buffer.from(JSON.stringify({ ...기본통계(), ...extra }));
    const rb = await 받기모듈.받기({ ...옵션, 읽기: 짐서버([{ rel, buf: bad, mtime: Date.parse('2026-12-20T00:00:00Z') }]) });
    assert.deepEqual(rb.요약.꼴틀림, [`${rel}(SHAPE)`], JSON.stringify(extra));
    assert.equal(fs.readFileSync(dest, 'utf8'), clean);
  }
  // 같은 정규화 요약이면 다시 쓰지 않는다(원본 바이트 꼴이 달라도).
  const same = Buffer.from(JSON.stringify(기본통계()));
  const rs = await 받기모듈.받기({ ...옵션, 읽기: 짐서버([{ rel, buf: same, mtime: Date.parse('2026-12-21T00:00:00Z') }]) });
  assert.equal(rs.요약.그대로, 1);
});

test('A4: health 내보내기는 바이트가 같으면 다시 쓰지 않아 mtime을 지키고 바뀌면 쓴다', async t => {
  const dir = temp(t), c = healthContext(dir);
  const src = path.join(c.p.state, 'sns-comment-auto', 'fluency-advisory.json');
  fs.mkdirSync(path.dirname(src), { recursive: true });
  fluency.기록댓글자문통계({ key: 'x1', actualVerdict: 'auto_reply', advisory: { ok: true, verdict: 'auto_reply' }, statsFile: src });
  assert.equal((await health(c)).detail.fluencyAdvisoryExport, 'ok');
  const out = path.join(c.p.exports, 'telemetry', 'fluency-advisory.json');
  const old = new Date('2026-01-01T00:00:00Z');
  fs.utimesSync(out, old, old);
  const before = fs.readFileSync(out);
  assert.equal((await health(c)).detail.fluencyAdvisoryExport, 'ok');
  assert.equal(fs.statSync(out).mtimeMs, old.getTime(), '같은 바이트면 mtime이 그대로다');
  assert.deepEqual(fs.readFileSync(out), before);
  fluency.기록댓글자문통계({ key: 'x2', actualVerdict: 'spam_deleted', advisory: null, statsFile: src });
  assert.equal((await health(c)).detail.fluencyAdvisoryExport, 'ok');
  assert.notEqual(fs.statSync(out).mtimeMs, old.getTime(), '바뀌면 다시 쓴다');
  assert.equal(JSON.parse(fs.readFileSync(out, 'utf8')).total, 2);
  assert.deepEqual(fs.readdirSync(path.dirname(out)), ['fluency-advisory.json'], '임시 파일이 남지 않는다');
});

test('A5: 아침 점검은 고유엔진 점검에 env를 넘긴다', async t => {
  const dir = temp(t), now = new Date('2026-12-19T00:00:00Z');
  const local = path.join(dir, 'env-tele', 'fluency-advisory.json'), server = path.join(dir, 'env-tele', 'fluency-advisory-server.json');
  const env = { SYNK_FLUENCY_ADVISORY_STATS: local, SYNK_FLUENCY_ADVISORY_SERVER_STATS: server };
  fluency.기록댓글자문통계({ key: 'm1', actualVerdict: 'auto_reply', advisory: { ok: true, verdict: 'auto_reply' }, env });
  write(server, 기본통계());
  const result = await morning.실행({ ...morningOptions(dir, now), env, dryRun: true });
  assert.deepEqual(result.sovereign.fluencyAdvisory, { total: 2, hits: 2, misses: 0, agreed: 2, disagreed: 0, hitRate: 1, agreeRate: 1 });
  assert.doesNotMatch(result.text, /Fluency|자문/);
});

test('GA5: 판올리기는 간격 배열이 길어도 다시 하기를 두 번(모두 세 번)으로 묶는다', async () => {
  const 서버 = 차례서버([503]), 쉼 = [];
  await assert.rejects(동기.판올리기({ origin: 'https://workspace.synk.im', token: 시험토큰, 판: {}, fetchImpl: 서버.fetchImpl,
    retryDelaysMs: [1, 2, 3, 4, 5, 6], sleepImpl: async ms => { 쉼.push(ms); } }), { code: 'UPLOAD_FAILED', status: 503 });
  assert.equal(서버.부름.length, 3);
  assert.deepEqual(쉼, [1, 2]);
  const 끊김 = 차례서버([new TypeError('fetch failed')]);
  await assert.rejects(동기.판올리기({ origin: 'https://workspace.synk.im', token: 시험토큰, 판: {}, fetchImpl: 끊김.fetchImpl,
    retryDelaysMs: Array(10).fill(0), sleepImpl: async () => {} }), /fetch failed/);
  assert.equal(끊김.부름.length, 3);
});

test('GA4: redirect · 토큰 거절 · 꼴 틀림 같은 비일시적 fetch 오류는 다시 하지 않는다', async () => {
  const 이동 = new TypeError('fetch failed', { cause: new Error('unexpected redirect') });
  const 비일시 = [이동, Object.assign(new Error('Maximum number of redirects exceeded'), { code: 'ERR_FR_TOO_MANY_REDIRECTS' }),
    Object.assign(new Error('x'), { code: 'UPLOAD_TOKEN_REFUSED' }), Object.assign(new Error('x'), { code: 'BAD_RESPONSE' }),
    Object.assign(new Error('x'), { code: 'UPLOAD_FAILED' }), new Error('boom'), new RangeError('bad'), null,
    new TypeError('terminated'), new TypeError('terminated', { cause: Object.assign(new Error('incorrect header check'), { code: 'Z_DATA_ERROR' }) }),
    new TypeError('fetch failed', { cause: Object.assign(new Error('unexpected end of file'), { code: 'Z_BUF_ERROR' }) }),
    new TypeError('fetch failed', { cause: new Error('unknown') }), Object.assign(new Error('x'), { code: 'UND_ERR_INVALID_ARG' }),
    Object.assign(new Error('x'), { code: 'UND_ERR_RESPONSE_STATUS_CODE' })];
  const 일시 = [new TypeError('fetch failed'), new TypeError('fetch failed', { cause: Object.assign(new Error('read ECONNRESET'), { code: 'ECONNRESET' }) }),
    Object.assign(new Error('t'), { name: 'TimeoutError' }), Object.assign(new Error('a'), { name: 'AbortError' }),
    ...['ETIMEDOUT', 'ECONNREFUSED', 'EPIPE', 'ENOTFOUND', 'EAI_AGAIN', 'UND_ERR_SOCKET', 'UND_ERR_CONNECT_TIMEOUT'].map(code => Object.assign(new Error(code), { code }))];
  for (const e of 비일시) assert.equal(동기.재시도할오류인가(e), false, String(e?.code || e?.message || e));
  for (const e of 일시) assert.equal(동기.재시도할오류인가(e), true, String(e.code || e.name || e.message));
  assert.equal(동기.재시도할오류인가(new TypeError('fetch failed'), { 본문읽기: true }), false, '본문 읽기에서는 원인 없는 fetch failed를 받지 않는다');
  assert.equal(동기.재시도할오류인가(Object.assign(new Error('a'), { name: 'AbortError', cause: { code: 'Z_DATA_ERROR' } })), false, 'Z_*가 이긴다');
  for (const e of 비일시.filter(Boolean)) {
    const 서버 = 차례서버([e, 200]);
    await assert.rejects(동기.판올리기({ origin: 'https://workspace.synk.im', token: 시험토큰, 판: {}, fetchImpl: 서버.fetchImpl,
      retryDelaysMs: [0, 0], sleepImpl: async () => {} }), x => x === e);
    assert.equal(서버.부름.length, 1, String(e.code || e.message));
  }
  const 연결 = 차례서버([Object.assign(new Error('ECONNRESET'), { code: 'ECONNRESET' }), 200]);
  assert.deepEqual(await 동기.판올리기({ origin: 'https://workspace.synk.im', token: 시험토큰, 판: {}, fetchImpl: 연결.fetchImpl,
    retryDelaysMs: [0, 0], sleepImpl: async () => {} }), { stored: true, changed: false, decisions: [] });
  assert.equal(연결.부름.length, 2);
});

test('GA6: 200 JSON 본문을 읽다 끊기거나 시간이 지나면 다시 하고 다 읽은 JSON이 깨졌으면 바로 BAD_RESPONSE', async () => {
  const 좋은값 = { stored: true, changed: false, decisions: [] };
  const 몸통 = text => ({ ok: true, status: 200, headers: new Headers({ 'content-type': 'application/json; charset=utf-8' }),
    text, body: { cancel: async () => {} } });
  const 부르기 = (차례, retryDelaysMs = [0, 0]) => {
    const 부름 = [];
    const fetchImpl = async () => { const r = 차례[Math.min(부름.length, 차례.length - 1)]; 부름.push(r); return r(); };
    return { 부름, run: () => 동기.판올리기({ origin: 'https://workspace.synk.im', token: 시험토큰, 판: {}, fetchImpl, retryDelaysMs, sleepImpl: async () => {} }) };
  };
  const 시간초과 = () => 몸통(async () => { throw Object.assign(new Error('body timeout'), { name: 'TimeoutError' }); });
  const 끊김 = () => 몸통(async () => { throw new TypeError('terminated', { cause: Object.assign(new Error('other side closed'), { code: 'UND_ERR_SOCKET' }) }); });
  const 정상 = () => 몸통(async () => JSON.stringify(좋은값));
  const a = 부르기([시간초과, 끊김, 정상]);
  assert.deepEqual(await a.run(), 좋은값);
  assert.equal(a.부름.length, 3);
  const b = 부르기([시간초과, 시간초과, 시간초과, 정상]);
  await assert.rejects(b.run(), { name: 'TimeoutError' });
  assert.equal(b.부름.length, 3, '본문 읽기 재시도도 두 번까지');
  const c = 부르기([() => 몸통(async () => '{깨진'), 정상]);
  await assert.rejects(c.run(), { code: 'BAD_RESPONSE' });
  assert.equal(c.부름.length, 1, '다 읽은 JSON이 깨졌으면 다시 하지 않는다');
  const d = 부르기([() => 몸통(async () => { throw new SyntaxError('weird'); }), 정상]);
  await assert.rejects(d.run(), { code: 'BAD_RESPONSE' });
  assert.equal(d.부름.length, 1);
});

test('GA1 · GA5: 손상된 gzip 본문(Z_DATA_ERROR)은 다시 하지 않고 한 번만 불러 바로 BAD_RESPONSE, 판단 파일은 그대로', async t => {
  // 실제 로컬 HTTP 서버가 Content-Encoding: gzip에 깨진 바이트를 보낸다.
  let 부름 = 0;
  const server = http.createServer((req, res) => {
    부름++;
    req.resume();
    const 좋은 = zlib.gzipSync(JSON.stringify({ stored: true, changed: true, decisions: [{ id: 'x' }] }));
    const 깨짐 = Buffer.concat([좋은.subarray(0, 10), Buffer.from('not-deflate-data-at-all-0123456789')]);
    res.writeHead(200, { 'content-type': 'application/json', 'content-encoding': 'gzip' });
    res.end(깨짐);
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  t.after(() => server.close());
  const origin = `http://127.0.0.1:${server.address().port}`;
  const 쉼 = [];
  await assert.rejects(동기.판올리기({ origin, token: 시험토큰, 판: {}, retryDelaysMs: [0, 0], sleepImpl: async ms => { 쉼.push(ms); } }),
    { code: 'BAD_RESPONSE' });
  assert.equal(부름, 1, '재시도 0회');
  assert.deepEqual(쉼, []);

  // 동기화 전체에서도 판단 파일을 건드리지 않는다.
  const 방 = temp(t), 파일 = path.join(방, 'workspace-decisions.json');
  const 앞 = JSON.stringify({ 받은때: null, 판단: [] });
  fs.writeFileSync(파일, 앞);
  const 원인 = () => new TypeError('terminated', { cause: Object.assign(new Error('incorrect header check'), { code: 'Z_DATA_ERROR', errno: -3 }) });
  const 차례 = [];
  const fetchImpl = async () => {
    차례.push(1);
    return { ok: true, status: 200, headers: new Headers({ 'content-type': 'application/json' }),
      text: async () => { throw 원인(); }, body: { cancel: async () => {} } };
  };
  await assert.rejects(동기.동기화({ RSI방: 방, 토큰: 시험토큰, fetchImpl, env: {}, sleepImpl: async () => {} }), { code: 'BAD_RESPONSE' });
  assert.equal(차례.length, 1, 'Z_DATA_ERROR cause가 붙은 terminated는 한 번만 부른다');
  assert.equal(fs.readFileSync(파일, 'utf8'), 앞, '판단 파일 불변');
  // 원인 없는 terminated도 본문 읽기에서는 다시 하지 않는다.
  const 맨 = [];
  await assert.rejects(동기.판올리기({ origin: 'https://workspace.synk.im', token: 시험토큰, 판: {}, retryDelaysMs: [0, 0], sleepImpl: async () => {},
    fetchImpl: async () => { 맨.push(1); return { ok: true, status: 200, headers: new Headers({ 'content-type': 'application/json' }),
      text: async () => { throw new TypeError('terminated'); }, body: { cancel: async () => {} } }; } }), { code: 'BAD_RESPONSE' });
  assert.equal(맨.length, 1);
});

test('GA10: 판단기가 끝나지 않아도 자문은 timeoutMs 뒤 놓침으로 세고 사슬 · 잠금 · 포집 비우기가 멈추지 않는다', async t => {
  const { sovereignPack, sovereignManifest } = activePack();
  const 멈춤 = { tryDecideChoice: () => new Promise(() => {}) };
  // GA3: 자문 시계는 unref하지 않으므로 keepalive 없이도 시간 초과 분기가 반드시 돈다.
  const statsFile = path.join(temp(t), 'fluency-advisory.json');
  const 시작 = Date.now();
  const r = await comments.평가댓글고유자문('seed-hang', 'auto_reply', replyFeatures,
    { env: {}, statsFile, sovereignPack, sovereignManifest, 연결: 멈춤, timeoutMs: 30 });
  assert.ok(Date.now() - 시작 < 1500, '유한 시간 안에 끝난다');
  assert.equal(r.recorded, true);
  assert.deepEqual([r.total, r.hits, r.misses], [1, 0, 1], '시간 초과는 놓침으로 센다');

  // 포집 사슬도 멈추지 않는다.
  const spool = temp(t), statsFile2 = path.join(temp(t), 'fluency-advisory.json');
  const fields = { source: 'name_rule', status: 'sent', model: 'deterministic:name_rule', executionLayer: 'L0_CODE' };
  await comments.포집댓글결과('instagram:h:1', { platform: 'instagram', lang: 'ko' }, {}, fields, spool,
    { env: {}, statsFile: statsFile2, sovereignPack, sovereignManifest, 연결: 멈춤, timeoutMs: 30 });
  await comments.기다리기댓글자문();
  assert.equal(fluency.읽기댓글자문통계({ statsFile: statsFile2 }).misses, 1);

  // run() 전체도 끝나고 잠금을 풀어 다음 회차가 돈다.
  const stateDir = temp(t), server = 작업실(rowsFor()), statsFile3 = path.join(temp(t), 'fluency-advisory.json');
  const first = await 돌리기(server, stateDir, { fluencyAdvisory: { env: {}, statsFile: statsFile3, sovereignPack, sovereignManifest, 연결: 멈춤, timeoutMs: 30 } });
  assert.equal(first.code, 0, JSON.stringify(first.report));
  const second = await 돌리기(server, stateDir, { fluencyAdvisory: { env: {}, statsFile: statsFile3, sovereignPack, sovereignManifest, 연결: 멈춤, timeoutMs: 30 } });
  assert.equal(second.code, 0, '잠금이 풀려 다음 회차가 돈다');
  assert.equal(fluency.읽기댓글자문통계({ statsFile: statsFile3 }).hits, 0);

  const source = fs.readFileSync(new URL('../tools/sns댓글소통/실행.js', import.meta.url), 'utf8');
  assert.match(source, /advisoryOpts\.timeoutMs \?\? 자문기본시간/);
  assert.doesNotMatch(source, /시계\.unref/, '자문 시계는 unref하지 않는다');
  assert.match(source, /clearTimeout/);
});

test('GA3: 따로 띄운 node 프로세스에서 끝나지 않는 판단기에도 조기 종료 없이 timeoutMs 뒤 miss를 남긴다', async t => {
  const dir = temp(t), statsFile = path.join(dir, 'fluency-advisory.json');
  const { sovereignPack, sovereignManifest } = activePack();
  const packFile = path.join(dir, 'pack.bin'), manifestFile = path.join(dir, 'manifest.json');
  fs.writeFileSync(packFile, sovereignPack);
  fs.writeFileSync(manifestFile, JSON.stringify(sovereignManifest));
  const 실행 = fileURLToPath(new URL('../tools/sns댓글소통/실행.js', import.meta.url));
  const 코드 = `
    const fs = require('node:fs');
    const c = require(${JSON.stringify(실행)});
    const [statsFile, packFile, manifestFile] = process.argv.slice(1);
    c.평가댓글고유자문('child-hang', 'auto_reply', { platform: 'instagram', lang: 'ko', category: 'general', isChildReply: false }, {
      env: {}, statsFile, sovereignPack: fs.readFileSync(packFile), sovereignManifest: JSON.parse(fs.readFileSync(manifestFile, 'utf8')),
      연결: { tryDecideChoice: () => new Promise(() => {}) }, timeoutMs: 40,
    }).then(r => { process.stdout.write('DONE ' + JSON.stringify({ recorded: r.recorded, misses: r.misses })); });
  `;
  const { NODE_TEST_CONTEXT, ...childEnv } = process.env;
  const child = spawn(process.execPath, ['-e', 코드, statsFile, packFile, manifestFile], { env: childEnv, stdio: ['ignore', 'pipe', 'pipe'] });
  let out = '', err = '';
  child.stdout.on('data', d => { out += d; });
  child.stderr.on('data', d => { err += d; });
  const code = await new Promise((r, j) => { child.on('exit', r); child.on('error', j); setTimeout(() => { child.kill(); j(Error('timeout')); }, 20000).unref(); });
  assert.equal(code, 0, err);
  assert.match(out, /^DONE /, '조기 종료되지 않고 시간 초과 분기가 끝까지 돈다');
  assert.deepEqual(JSON.parse(out.slice(5)), { recorded: true, misses: 1 });
  assert.equal(fluency.읽기댓글자문통계({ statsFile }).misses, 1);
});
