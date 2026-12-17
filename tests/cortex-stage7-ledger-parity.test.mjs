import assert from 'node:assert/strict';
import { once } from 'node:events';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import installer from '../tools/cortex-native/install.cjs';
import bridge from '../tools/lib/cortex-native-bridge.cjs';
import capture from '../tools/lib/고유학습포집.js';
import { drain, recordToRpcCalls, resolveNativeDrainTimeoutMs } from '../tools/원장드레인.mjs';

function fixture(t) {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'synk-ledger-v2-')));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  for (const key of ['SYNK_AGENT_LOOP_V1', 'SYNK_TIER4_TRACE_V1']) {
    if (process.env[key] !== 'off') continue;
    delete process.env[key];
    t.after(() => { process.env[key] = 'off'; });
  }
  const env = { SYNK_CORTEX_NATIVE: 'require', SYNK_CORTEX_BIN_DIR: path.join(root, 'bin'), LOCALAPPDATA: root };
  const binDir = bridge.defaultNativeBinDir({ env });
  const spoolDir = path.join(root, 'spool');
  fs.mkdirSync(spoolDir, { mode: 0o700 });
  const nowMs = Date.now();
  const segment = path.join(spoolDir, 'seg-' + nowMs + '-1.jsonl');
  const write = rows => fs.writeFileSync(segment, rows.map(row => JSON.stringify(row)).join('\n') + '\n');
  const options = { spoolDir, nowMs, env, allowLocalhost: true, url: 'http://127.0.0.1', key: 'test-only' };
  return { binDir, options, segment, write };
}

function reward([postKey, meta], i) {
  const seed = 'post_perf:stage7:' + i;
  return {
    recordKind: 'delayed_reward', seed, postKey, meta, source: i % 2 ? '게시성과' : null,
    trace_id: capture.deterministicUuid('trace:' + seed), reward_id: capture.deterministicUuid('reward:' + seed),
    rewardHorizon: 'AD_WATCH_72H', rawOutcomeValue: i + 0.25, baseUnhintedScore: [0.3, 0.4, 0.75][i % 3],
    penaltyScore: i % 5 ? 0 : 0.125,
  };
}

const rows = [
  ['yt:한글', { format: '\uFEFF YOUTUBE-SHORTS \t', category: '퀴즈', account: ' LAB-YouTube ', role: '유입' }],
  ['YOUTUBE:id', { format: 'youtube-video', category: '벤치마크', account: 'lab-us-a', role: '육성' }],
  ['yt:id', { platform: ' \uFEFFInstagram ', format: 'instagram-reels', category: '공모', account: 'pulse-a', role: '권위' }],
  ['instagram:id', { format: 'instagram-post', category: '디자인', account: 'path-a', lang: ' Ja ', role: '전환' }],
  ['fb:id', { format: 'facebook-reels', category: '팁', account: 'lab-tw-a', brand: ' SHIFT ', role: ' Authority ' }],
  ['tt:id', { format: 'tiktok-video', account: 'lab-kg-a', lang: 'unlisted', role: '  ' }],
  ['RU:id', { format: 'rutube-video', account: 'lab-ru-a', brand: 'unlisted' }],
  ['tg:id', { format: 'telegram-post', account: 'synkbrief-a', role: 'unlisted' }],
  ['th:id', { format: 'threads-post', account: 'yuhobuilds-a', lang: 'unknown' }],
  ['vk:id', { format: 'vk-clip', account: 'shift-a', brand: 'unknown', lang: 'UK' }],
  ['naver-blog:id', { format: 'naver-blog-post', brand: 'unlisted' }],
  ['xhs:id', { format: 'xiaohongshu-note', account: 'lab-vn-a', role: 'none' }],
  ['naver:id', { format: 'naver-blog-post', lang: 'ko' }],
  ['ig:id', { format: 'youtube-shorts', brand: 'unlisted', category: 'story' }],
  ['yt:id', { format: '쇼츠', brand: 'unlisted', category: '디자인' }],
  ['x:id', { format: 'song', brand: 'lab' }],
  ['in:id', { format: '릴스', brand: 'unlisted', account: 'lab-jp-a' }],
  ['no-prefix', { format: 'quiz', role: 'reach' }],
  ['nv:id', { platform: '\u0085youtube', category: '\uFEFF Ai_Tip ', brand: ['lab'], lang: 1, role: {} }],
  ['twitter:id', null], ['ru:id', [{ platform: 'youtube' }]], ['tg:id', 'lab'], ['vk:id', 1], [null, false],
].map(reward);

test('ledger-drain-v2는 12개 게시 형식과 집단 특징을 JS와 같은 순서와 바이트로 전송한다', async t => {
  const { binDir, options, segment, write } = fixture(t);
  const binary = process.env.SYNK_CORTEX_TEST_EXE || installer.build();
  fs.mkdirSync(binDir, { recursive: true });
  const pinsPath = path.join(binDir, 'test-manifest.json');
  fs.copyFileSync(new URL('../tools/cortex-native/pins.json', import.meta.url), pinsPath);
  const pin = installer.setPin(bridge.platformKey(), binary, pinsPath);
  fs.copyFileSync(binary, path.join(binDir, bridge.hashedBinaryName(pin.sha256)));
  // 배포용 봉인 경로만 바꾸고 기능 확인과 실행은 실제 브리지에 맡긴다.
  const { verifyForCommand, runNativeCommand } = bridge;
  t.mock.method(bridge, 'verifyForCommand', (_, dir, cmd) => {
    assert.equal(dir, binDir);
    assert.equal(cmd, 'ledger-drain-v2');
    const capability = verifyForCommand(pinsPath, dir, cmd);
    assert.ok(capability.available, capability.reason);
    return capability;
  });
  t.mock.method(bridge, 'runNativeCommand', opts => runNativeCommand({ ...opts, pinsPath }));

  const received = [];
  const server = http.createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    received.push({ path: req.url, body: Buffer.concat(chunks) });
    res.writeHead(204).end();
  });
  t.after(() => { server.closeAllConnections(); server.close(); });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  write(rows);
  const result = await drain({ ...options, url: 'http://127.0.0.1:' + server.address().port });
  assert.equal(result.engine, 'rust');
  assert.equal(result.ok, true);
  assert.equal(result.sent, rows.length);
  assert.equal(fs.existsSync(segment), false);
  const expected = rows.flatMap(recordToRpcCalls);
  assert.equal(expected.length, rows.length * 2);
  const formats = expected.map(c => c.args.p_state_snapshot?.format).filter(Boolean);
  assert.deepEqual(new Set(formats), new Set(capture.postRewardFormats));
  assert.equal(received.length, expected.length);
  for (const [i, { rpc, args }] of expected.entries()) {
    assert.equal(rpc, i % 2 ? 'system_ingest_delayed_reward' : 'system_ingest_internal_trace');
    assert.equal(received[i].path, '/rest/v1/rpc/' + rpc);
    assert.deepEqual(received[i].body, Buffer.from(JSON.stringify(args)), rpc + ' #' + i);
  }
});

test('v2는 JS에서 스풀을 미리 읽지 않고 같은 설치 경로와 남은 시한으로 실행한다', async t => {
  const { binDir, options, segment, write } = fixture(t);
  write(rows);
  const read = t.mock.method(fs, 'readFileSync');
  t.mock.method(bridge, 'verifyForCommand', (_, dir, cmd) => ({ available: dir === binDir && cmd === 'ledger-drain-v2' }));
  t.mock.method(bridge, 'runNativeCommand', async opts => {
    assert.equal(opts.cmd, 'ledger-drain');
    assert.equal(opts.binDir, binDir);
    assert.equal(opts.timeoutMs, 55_000);
    return { result: { ok: true }, meta: { engine: 'rust' } };
  });
  options.env.SYNK_LEDGER_DRAIN_TIMEOUT_MS = '55000';
  assert.equal((await drain(options)).engine, 'rust');
  assert.ok(!read.mock.calls.some(call => call.arguments[0] === segment));
});

test('require에서 바이너리가 없으면 게시 보상을 전송하지 않고 스풀을 보존한다', async t => {
  const { binDir, options, segment, write } = fixture(t);
  fs.mkdirSync(binDir, { recursive: true });
  write([rows[0]]);
  const before = fs.readFileSync(segment);
  const fetch = t.mock.method(globalThis, 'fetch', async () => new Response(null, { status: 204 }));
  const { available, reason } = bridge.verifyForCommand(undefined, binDir, 'ledger-drain-v2');
  assert.equal(available, false);
  const code = 'CORTEX_NATIVE_REQUIRED_UNAVAILABLE';
  await assert.rejects(drain(options), { code, reason, message: `${code}: ${reason}` });
  assert.equal(fetch.mock.callCount(), 0);
  assert.deepEqual(fs.readFileSync(segment), before);
});

test('구형 바이너리에서 새 게시 특징은 require로 거부하고 auto로만 JS 전송한다', async t => {
  const { options, write } = fixture(t);
  t.mock.method(bridge, 'verifyForCommand', () => ({ available: false, reason: 'COMMAND_UNAVAILABLE' }));
  const run = t.mock.method(bridge, 'runNativeCommand', async () => ({ result: { ok: true }, meta: { engine: 'rust' } }));
  const bodies = [];
  t.mock.method(globalThis, 'fetch', async (_, init) => {
    bodies.push(init.body);
    return new Response(null, { status: 204 });
  });
  write([rows[0]]);
  await assert.rejects(drain(options), { code: 'CORTEX_NATIVE_REQUIRED_UNAVAILABLE', reason: 'COMMAND_UNAVAILABLE' });
  assert.deepEqual(bodies, []);

  const auto = { ...options, env: { ...options.env, SYNK_CORTEX_NATIVE: 'auto' } };
  const singleFeatures = [
    ['yt:id', { account: 'lab-youtube' }], ['yt:id', { lang: 'ko' }], ['yt:id', { role: '권위' }],
    ['naver-blog:id', {}], ['instagram:id', {}], ['ig:id', { format: 'instagram-post' }],
  ].map(reward);
  for (const batch of [rows, ...singleFeatures.map(row => [row])]) {
    write(batch);
    assert.equal((await drain(auto)).sent, batch.length);
    assert.deepEqual(bodies.splice(0), batch.flatMap(recordToRpcCalls).map(c => JSON.stringify(c.args)));
  }
  assert.equal(run.mock.callCount(), 0);
  write([reward(['yt:id', { format: '쇼츠', brand: 'unlisted' }], 32)]);
  assert.equal((await drain(options)).engine, 'rust');
  assert.equal(run.mock.callCount(), 1);
});

test('전송 함수나 시계를 주입하면 바이너리를 조회하거나 실행하지 않는다', async t => {
  const { options, write } = fixture(t);
  t.mock.method(bridge, 'verifyForCommand', assert.fail);
  t.mock.method(bridge, 'runNativeCommand', assert.fail);
  const ok = async () => new Response(null, { status: 204 });
  t.mock.method(globalThis, 'fetch', ok);
  for (const extra of [{ fetchImpl: ok }, { monotonicClock: () => 0 }]) {
    write([rows[0]]);
    assert.equal((await drain({ ...options, ...extra })).sent, 1);
  }
});

test('명시한 드레인 시한은 60초 아래도 허용하며 단건 여유와 10분 상한을 지킨다', () => {
  assert.equal(resolveNativeDrainTimeoutMs(15_000, { SYNK_LEDGER_DRAIN_TIMEOUT_MS: '55000' }), 55_000);
  assert.equal(resolveNativeDrainTimeoutMs(15_000, {}, 55_000), 55_000);
  assert.equal(resolveNativeDrainTimeoutMs(15_000, {}, 10_000), 20_000);
  assert.equal(resolveNativeDrainTimeoutMs(250, {}, 1), 10_000);
  assert.equal(resolveNativeDrainTimeoutMs(15_000), 300_000);
  assert.equal(resolveNativeDrainTimeoutMs(180_000, {}, NaN), 365_000);
  assert.equal(resolveNativeDrainTimeoutMs(15_000, {}, 600_001), 600_000);
});
