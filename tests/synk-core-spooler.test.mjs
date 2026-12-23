import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { Worker } from 'node:worker_threads';
import {
  compileCortexState,
  computeCleanReward,
  createSelfCertifyingAnonSession,
  createTraceId,
  isUuidV7,
  isValidTraceId,
  recomputeCleanRewardFromParts,
  sha256Hex,
  verifySelfCertifyingAnonSession,
} from '../packages/synk-core/src/index.mjs';
import { choose, chooseWithPropensity } from '../packages/atlas/src/select/choose.mjs';
import { createLearner, startSession } from '../packages/atlas/src/select/session.mjs';
import { computeSyntheticFixtureSignature, evaluateSafetyGate } from '../packages/motif/src/gate.mjs';
import spool from '../tools/lib/원장스풀러.js';

const {
  appendSpoolRecord, drainSpoolSegments, computeCanonicalPayloadSha256, createSpoolAuthProof, verifySpoolAuthProof,
  computeEffectiveRetrainDueAt, syncSovereignManifest, assertSovereignModelEligible,
} = spool;
const now = Date.parse('2026-12-10T00:00:00Z');
const day = 86_400_000;
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const MAX_LINE_BYTES = 262_144;
const MAX_SPOOL_BYTES = 67_108_864;

function tempDir(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-cortex-test-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

const segmentNames = dir => fs.existsSync(dir) ? fs.readdirSync(dir).filter(name => /^seg-/.test(name)) : [];

test('UUIDv7 timestamp, variant and ordering across counter carries', () => {
  const ids = Array.from({ length: 4097 }, () => createTraceId(now));
  assert.equal(new Set(ids).size, ids.length);
  assert.deepEqual(ids.toSorted(), ids);
  for (const id of ids) {
    assert(isValidTraceId(id));
    assert.equal(parseInt(id.slice(0, 13).replace('-', ''), 16), now);
  }
  assert(isUuidV7(ids[0].toUpperCase()));
  assert.equal(isValidTraceId(ids[0].replace('-7', '-4')), false);
  assert.equal(isValidTraceId(`${ids[0]}\n`), false);
  assert.equal(isValidTraceId('00000000-0000-7000-7000-000000000000'), false);
  assert.match(createTraceId(0), /^00000000-0000-7/);
  assert.match(createTraceId(2 ** 48 - 1), /^ffffffff-ffff-7/);
  for (const bad of [-1, 1.5, NaN, Infinity, '123', 2 ** 48]) {
    assert.throws(() => createTraceId(bad), /INVALID_TRACE_TIMESTAMP/);
  }
});

test('anonymous claims hash the decoded secret bytes and bind both public fields', async () => {
  const claim = createSelfCertifyingAnonSession();
  assert.match(claim.anonSecret, /^[a-f0-9]{64}$/);
  assert.equal(claim.anonClaimHash, digest(Buffer.from(claim.anonSecret, 'hex')));
  assert.equal(claim.anonSessionId, `anon_${claim.anonClaimHash.slice(0, 32)}`);
  assert.equal(verifySelfCertifyingAnonSession(claim), true);
  for (const key of Object.keys(claim)) {
    assert.equal(verifySelfCertifyingAnonSession({ ...claim, [key]: `${claim[key]}0` }), false);
  }
  assert.equal(verifySelfCertifyingAnonSession({ ...claim, anonSecret: 'zz'.repeat(32) }), false);
  assert.notEqual((await createSelfCertifyingAnonSession()).anonSecret, claim.anonSecret);
  for (const length of [0, 55, 56, 63, 64, 65, 129]) {
    const bytes = Uint8Array.from({ length }, (_, i) => i * 71);
    assert.equal(sha256Hex(bytes), digest(bytes));
  }
});

test('state serialization is canonical and strips nonnumeric snapshots and unknown personality axes', () => {
  const state = compileCortexState({
    surface: 'in_app', domain: 'ACADEMY', context: { retries: 2 },
    atlas: { levels: { s2: 6, s1: 5 }, fsrs: { stability: 2.5, flag: true, label: 'private content' } },
    motif: { warmth: 1.1, humor: -1, energy: 0.64257, analytical_depth: 0, brevity_density: 0.2,
      directness_push: 0.4, structure_accountability: 0.8, extra: 0.5 },
  });
  assert.equal(JSON.stringify(state), JSON.stringify(compileCortexState({
    domain: 'ACADEMY', surface: 'in_app', context: { retries: 2 },
    motif: { warmth: 1, humor: 0, energy: 0.6426, analytical_depth: 0, brevity_density: 0.2,
      directness_push: 0.4, structure_accountability: 0.8 },
    atlas: { fsrs: { flag: true, stability: 2.5 }, levels: { s1: 5, s2: 6 } },
  })));
  assert.equal(state.schema, 'synk-cortex-state/v1');
  assert.equal(Object.keys(state.motif).length, 7);
  assert.equal(compileCortexState().motif, null);
});

test('state rejects nested raw input and checks the exact UTF-8 size boundary', () => {
  for (const key of ['rawText', 'RAW_TEXT', 'text', 'message', 'prompt', 'memo', 'notes', 'transcript', 'email', 'phone', 'name']) {
    assert.throws(() => compileCortexState({ atlas: { nested: [{ [key]: 'x' }] } }), { code: 'STATE_RAW_TEXT_FORBIDDEN' });
  }
  const cyclic = {};
  cyclic.self = cyclic;
  assert.throws(() => compileCortexState({ atlas: cyclic }), { code: 'INVALID_STATE_VALUE' });
  assert.throws(() => compileCortexState({ context: { value: '가'.repeat(161) } }), { code: 'STATE_RAW_TEXT_FORBIDDEN' });
  assert.throws(() => compileCortexState({ surface: '공개하면 안 되는 메모' }), { code: 'STATE_RAW_TEXT_FORBIDDEN' });
  const numberList = [0];
  const initial = Buffer.byteLength(JSON.stringify(compileCortexState({ context: numberList })));
  numberList.push(...Array(Math.floor((8192 - initial) / 2)).fill(0));
  if ((8192 - initial) % 2) numberList[0] = 10;
  assert.equal(Buffer.byteLength(JSON.stringify(compileCortexState({ context: numberList }))), 8192);
  numberList.push(0);
  assert.throws(() => compileCortexState({ context: numberList }), { code: 'STATE_VECTOR_TOO_LARGE' });
  const unicode = Object.fromEntries(Array.from({ length: 30 }, (_, i) => [`${'가'.repeat(100)}${i}`, i]));
  assert(JSON.stringify(unicode).length < 8192);
  assert.throws(() => compileCortexState({ atlas: unicode }), { code: 'STATE_VECTOR_TOO_LARGE' });
});

test('clean reward discounts positive achievement only, clamps and matches delayed SQL scoring', () => {
  assert.deepEqual(computeCleanReward({ rawReward: 200 }), { baseUnhintedScore: 10, penaltyScore: 0, hintWeight: 0, cleanRewardScore: 10 });
  assert.equal(computeCleanReward({ rawReward: -30, hintWeight: 1 }).cleanRewardScore, -10);
  assert.equal(computeCleanReward({ rawReward: -3, hintWeight: 1, retryCount: 2.9 }).cleanRewardScore, -3.7);
  assert.equal(computeCleanReward({ rawReward: 4, lambda: -1, tau0Ms: -3, retryCount: -2, beta: -4, hintWeight: -1 }).cleanRewardScore, 4);
  assert.equal(computeCleanReward({ rawReward: 4, onsetLatencyMs: Number.MAX_VALUE, lambda: Number.MAX_VALUE, hintWeight: 2 }).cleanRewardScore, 0);
  const facts = { rawReward: 7.123456, onsetLatencyMs: 2000, retryCount: 1 };
  const early = computeCleanReward(facts);
  const later = computeCleanReward({ ...facts, hintWeight: 0.123456 });
  assert.equal(later.baseUnhintedScore, Number((facts.rawReward * Math.exp(-0.2)).toFixed(6)));
  assert.equal(recomputeCleanRewardFromParts({ ...early, hintWeight: later.hintWeight }), later.cleanRewardScore);
  assert.equal(recomputeCleanRewardFromParts({ baseUnhintedScore: 0.00001, hintWeight: 0.5, penaltyScore: 0.00001 }), -0.00001);
  assert.equal(recomputeCleanRewardFromParts({ baseUnhintedScore: 7.123456, hintWeight: 0.123456, penaltyScore: 0.355555 }), 5.88815);
  for (const key of ['rawReward', 'onsetLatencyMs', 'tau0Ms', 'lambda', 'hintWeight', 'retryCount', 'beta']) {
    for (const value of [NaN, Infinity, -Infinity, '1', null, true]) {
      assert.throws(() => computeCleanReward({ rawReward: 1, [key]: value }), { code: 'INVALID_REWARD_NUMERIC' });
    }
  }
  assert.throws(() => recomputeCleanRewardFromParts({ ...early, penaltyScore: NaN }), { code: 'INVALID_REWARD_NUMERIC' });
});

test('spool digests reproduce c19 JSONB text and bind all immutable fields and gateway subjects', () => {
  const payload = {
    businessUnit: 'ACADEMY', engineSource: 'ATLAS', taskSignature: 'chooser:v1',
    stateSnapshot: { longer: 1e-7, z: ['가', { x: 3, a: 1 }], aa: true },
    candidateActions: [{ key: 'a', p: 0.85 }], chosenAction: { item: 'a' },
    propensityScore: 0.8500002, executionLayer: 'L0', modelProviderId: 'atlas', confidence: 1.2345655,
    entropy: 0.001, latencyMs: 4, costUsd: 1e-8,
  };
  const c19 = '|ACADEMY|ATLAS|chooser:v1|{"z": ["가", {"a": 1, "x": 3}], "aa": true, "longer": 0.0000001}|'
    + '[{"p": 0.85, "key": "a"}]|{"item": "a"}|0.850000|false|L0|atlas|||1.234566|0.001000|0.0000||4|0.00000001';
  const hash = computeCanonicalPayloadSha256(payload);
  assert.equal(hash, digest(c19));
  assert.equal(computeCanonicalPayloadSha256({ ...payload, stateSnapshot: { aa: true, z: ['가', { a: 1, x: 3 }], longer: 1e-7 } }), hash);
  assert.notEqual(computeCanonicalPayloadSha256({ ...payload, frontierAssimilationId: 'new' }), hash);
  assert.notEqual(computeCanonicalPayloadSha256({ ...payload, stateSnapshot: { ...payload.stateSnapshot, z: [{ a: 1, x: 3 }, '가'] } }), hash);
  assert.equal(computeCanonicalPayloadSha256({ b: 2, a: 1 }), computeCanonicalPayloadSha256({ a: 1, b: 2 }));
  const [traceId, synkUserId, authUserId, authSessionId] = Array.from({ length: 4 }, () => createTraceId(now));
  const proofInput = { gatewayKey: Buffer.from([0, 1, 0xfd, 0xff]), traceId, payloadSha256: hash, synkUserId, authUserId, authSessionId, iat: 234, proofIssuedAt: 567 };
  const proof = createSpoolAuthProof(proofInput);
  const sqlBytes = Buffer.from(`:spool_trace:${traceId}:${hash}:${synkUserId}:${authUserId}:${authSessionId}:234:567`);
  assert.equal(proof.toString('hex'), digest(Buffer.concat([proofInput.gatewayKey, sqlBytes])));
  assert(verifySpoolAuthProof(proofInput, proof));
  assert(verifySpoolAuthProof(proofInput, `\\x${proof.toString('hex')}`));
  assert(!verifySpoolAuthProof({ ...proofInput, payloadSha256: digest('mutated') }, proof));
  assert(!verifySpoolAuthProof({ ...proofInput, authSessionId: authUserId }, proof));
  assert(!verifySpoolAuthProof({ ...proofInput, proofIssuedAt: 568 }, proof));
  assert(!verifySpoolAuthProof(proofInput, Buffer.alloc(31)));
});

test('switches and both age cues short-circuit before any directory or transport work', async t => {
  const spoolDir = path.join(tempDir(t), 'spool');
  const transport = () => assert.fail('transport must stay idle');
  for (const key of ['SYNK_AGENT_LOOP_V1', 'SYNK_TIER4_TRACE_V1']) {
    const saved = process.env[key];
    process.env[key] = 'off';
    try {
      const expected = { ok: true, skipped: true, reason: 'switch_off' };
      assert.deepEqual(await appendSpoolRecord({ text: '저는 12살이에요' }, { spoolDir }), expected);
      assert.deepEqual(await drainSpoolSegments({ spoolDir, transport }), expected);
      assert.deepEqual(await syncSovereignManifest({ fetchModelsFn: transport }), expected);
    } finally {
      if (saved === undefined) delete process.env[key];
      else process.env[key] = saved;
    }
  }
  const expected = { ok: false, dropped: true, reason: 'UNDER_14_CUE_DROPPED' };
  assert.deepEqual(await appendSpoolRecord({ meta: { utterance: '저는 만 １２살인데요 동생은 8살이에요.' } }, { spoolDir }), expected);
  assert.deepEqual(await appendSpoolRecord({ nested: [{ ageConsentStatus: 'under_14_unconsented' }] }, { spoolDir }), expected);
  assert.deepEqual(await appendSpoolRecord({ id: 2 }, { spoolDir, metadata: { text: '저는 초5예요.' } }), expected);
  assert.equal(fs.existsSync(spoolDir), false);
  assert((await appendSpoolRecord({ text: '제 동생은 12살이에요.' }, { spoolDir, nowMs: now })).ok);
});

test('spool rejects linked paths and enforces line bytes and total capacity with oldest eligible eviction', async t => {
  const root = tempDir(t);
  const linked = path.join(root, 'linked');
  const target = path.join(root, 'target');
  fs.mkdirSync(target);
  fs.symlinkSync(target, linked, 'junction');
  assert.deepEqual(await appendSpoolRecord({ id: 1 }, { spoolDir: path.join(linked, 'child') }), { ok: false, reason: 'SPOOL_SYMLINK_REJECTED' });
  assert.deepEqual(fs.readdirSync(target), []);

  const spoolDir = path.join(root, 'spool');
  const sized = { value: '' };
  sized.value = 'a'.repeat(MAX_LINE_BYTES - Buffer.byteLength(JSON.stringify(sized)));
  assert((await appendSpoolRecord(sized, { spoolDir, nowMs: now })).ok);
  const tooLarge = { ...sized, value: `${sized.value.slice(1)}가` };
  assert.deepEqual(await appendSpoolRecord(tooLarge, { spoolDir, nowMs: now }), { ok: false, reason: 'SPOOL_LINE_TOO_LARGE' });
  assert.equal(segmentNames(spoolDir).length, 1);

  const capacity = path.join(root, 'capacity');
  assert((await appendSpoolRecord({ critical: false, description: 'older optional record' }, { spoolDir: capacity, nowMs: now - 2 })).ok);
  const [oldest] = segmentNames(capacity);
  assert((await appendSpoolRecord({ expiresAt: now - 1, value: 'other optional record' }, { spoolDir: capacity, nowMs: now - 1 })).ok);
  const pressure = path.join(capacity, `seg-${now}-999.jsonl`);
  // A sparse file supplies the capacity pressure without retaining tens of MiB of test data.
  fs.closeSync(fs.openSync(pressure, 'wx'));
  const sizeOfOthers = segmentNames(capacity).reduce((sum, name) => sum + fs.statSync(path.join(capacity, name)).size, 0);
  fs.truncateSync(pressure, MAX_SPOOL_BYTES - sizeOfOthers);
  assert((await appendSpoolRecord({ id: 4 }, { spoolDir: capacity, nowMs: now })).ok);
  assert.equal(fs.existsSync(path.join(capacity, oldest)), false);
  assert.equal(segmentNames(capacity).length, 3);
  assert.deepEqual(await appendSpoolRecord({ data: 'x'.repeat(512) }, { spoolDir: capacity, nowMs: now }), { ok: false, reason: 'SPOOL_CAPACITY_EXCEEDED' });
  assert(fs.existsSync(pressure));
});

test('drain processes mixed segments, deletes permanent outcomes and retains transient failures', async t => {
  const spoolDir = tempDir(t);
  const codes = [
    'ACCOUNT_DELETED_WRITE_BLOCKED', 'UNDER_14_UNCONSENTED_BLOCKED', 'SELF_CERTIFYING_SESSION_ID_MISMATCH',
    'ANON_SESSION_SECRET_MISMATCH', 'ANON_SIGNAL_OWNER_MISMATCH', 'ANON_DIFF_OWNER_MISMATCH',
  ];
  const records = ['success', ...codes, 'server', 'network', 'future', 'success2'];
  const file = path.join(spoolDir, `seg-${now}-1.jsonl`);
  fs.writeFileSync(file, `${records.map(id => JSON.stringify({ id, proofIssuedAt: now / 1000 + 60 })).join('\n')}\n`);
  const result = await drainSpoolSegments({ spoolDir, nowMs: now, transport: ({ id }) => {
    if (codes.includes(id)) throw new Error(`server: ${id}`);
    if (id === 'future') return { ok: false, error: { code: 'P0001', message: 'EXPIRED_OR_FUTURE_SPOOL_AUTH_PROOF' } };
    if (id === 'network') throw new Error('ECONNRESET');
    if (id === 'server') return { ok: false, status: 503 };
    return { ok: true };
  } });
  assert.deepEqual(result, { ok: true, sent: 2, dropped: 6, deferred: 0, quarantined: 0, expired: 0, retained: 3 });
  assert.deepEqual(fs.readFileSync(file, 'utf8').trim().split('\n').map(line => JSON.parse(line).id), ['server', 'network', 'future']);
  assert.equal((await drainSpoolSegments({ spoolDir, nowMs: now + 60_000, transport: () => true })).sent, 3);
  assert.deepEqual(fs.readdirSync(spoolDir), []);
});

test('consent deferral replays without extending its TTL and quarantine expires without transport', async t => {
  const spoolDir = tempDir(t);
  for (const id of ['confirmed', 'unverified', 'altered']) {
    assert((await appendSpoolRecord({ id }, { spoolDir, nowMs: now })).ok);
  }
  const transport = ({ id }) => ({ ok: false, code: id === 'altered' ? 'IDEMPOTENCY_PAYLOAD_MISMATCH' : 'AGE_CONSENT_UNVERIFIED_DEFERRED' });
  const first = await drainSpoolSegments({ spoolDir, nowMs: now, transport });
  assert.equal(first.deferred, 2);
  assert.equal(first.quarantined, 1);
  assert.equal(segmentNames(spoolDir).length, 0);
  const deferred = path.join(spoolDir, 'deferred');
  for (const name of segmentNames(deferred)) {
    const metadata = JSON.parse(fs.readFileSync(path.join(deferred, name), 'utf8').split('\n')[0]);
    assert.equal(metadata._spoolHold.deferredAt, now);
  }
  const edge = await drainSpoolSegments({ spoolDir, nowMs: now + 14 * day, transport: record => {
    assert.notEqual(record.id, 'altered');
    return record.id === 'confirmed' ? true : transport(record);
  } });
  assert.equal(edge.sent, 1);
  assert.equal(edge.deferred, 1);
  const expired = await drainSpoolSegments({ spoolDir, nowMs: now + 14 * day + 1, transport: () => assert.fail('expired') });
  assert.equal(expired.expired, 2);
  assert.equal(segmentNames(deferred).length, 0);
  assert.equal(segmentNames(path.join(spoolDir, 'quarantine')).length, 0);
});

test('drain resumes an interrupted quarantine move and permits concurrent append', async t => {
  const spoolDir = tempDir(t);
  const file = path.join(spoolDir, `seg-${now}-1.jsonl`);
  const move = { folder: 'quarantine', name: `seg-${now}-2.jsonl`, index: 0, hold: { quarantinedAt: now } };
  fs.writeFileSync(file, `${JSON.stringify({ _spoolHold: null, move })}\n{"id":"altered"}\n{"id":"original"}\n`);
  const sent = [];
  const result = await drainSpoolSegments({ spoolDir, nowMs: now, transport: async record => {
    sent.push(record.id);
    assert((await appendSpoolRecord({ id: 'new' }, { spoolDir, nowMs: now + 1 })).ok);
    assert.equal((await drainSpoolSegments({ spoolDir, transport: () => true })).reason, 'SPOOL_BUSY');
    return true;
  } });
  assert.equal(result.sent, 1);
  assert.deepEqual(sent, ['original']);
  assert.equal(segmentNames(path.join(spoolDir, 'quarantine')).length, 1);
  assert.equal(segmentNames(spoolDir).length, 1);
});

test('append and drain settlement retry a short storage lock held by another worker', async t => {
  const spoolDir = tempDir(t);
  const lock = path.join(spoolDir, '.storage.lock');
  async function holdStorageLock() {
    const owner = new Worker(`
      const fs = require('node:fs');
      const { parentPort, workerData } = require('node:worker_threads');
      fs.writeFileSync(workerData, String(process.pid), { flag: 'wx' });
      parentPort.once('message', () => setTimeout(() => fs.unlinkSync(workerData), 100));
      parentPort.postMessage('locked');
    `, { eval: true, workerData: lock });
    const done = once(owner, 'exit');
    await once(owner, 'message');
    owner.postMessage('release');
    return { done };
  }
  const appendLock = await holdStorageLock();
  assert.deepEqual(await appendSpoolRecord({ id: 'locked' }, { spoolDir, nowMs: now }), { ok: true });
  assert.deepEqual(await appendLock.done, [0]);
  let settleLock;
  const drain = await drainSpoolSegments({ spoolDir, nowMs: now, transport: async record => {
    assert.equal(record.id, 'locked');
    settleLock = await holdStorageLock();
    return { data: null, error: null };
  } });
  assert.deepEqual(await settleLock.done, [0]);
  assert.equal(drain.sent, 1);
  assert.equal(segmentNames(spoolDir).length, 0);
});

test('a storage lock seen while another worker is removing it counts as released', async t => {
  const spoolDir = tempDir(t);
  const lock = path.join(spoolDir, '.storage.lock');
  const lstat = fs.lstatSync;
  let caught = 0;
  // 지워지는 순간을 그대로 만든다. 이름으로 찾았지만 연결 수가 이미 0인 파일이다.
  t.mock.method(fs, 'lstatSync', (file, options) => {
    if (caught || String(file) !== lock) return lstat(file, options);
    caught += 1;
    fs.writeFileSync(lock, String(process.pid), { flag: 'wx' });
    const stat = lstat(lock, options);
    fs.unlinkSync(lock);
    stat.nlink = 0;
    return stat;
  });
  assert.deepEqual(await appendSpoolRecord({ id: 'released' }, { spoolDir, nowMs: now }), { ok: true });
  assert.equal(caught, 1);
  assert.equal(segmentNames(spoolDir).length, 1);
});

test('a storage lock that Windows is still deleting is waited for, and other systems keep the permission error', async t => {
  const spoolDir = tempDir(t);
  const lock = path.join(spoolDir, '.storage.lock');
  const open = fs.openSync;
  let refused = 0;
  t.mock.method(fs, 'openSync', (file, ...rest) => {
    if (refused || String(file) !== lock) return open(file, ...rest);
    refused += 1;
    throw Object.assign(new Error('operation not permitted'), { code: 'EPERM' });
  });
  assert.deepEqual(await appendSpoolRecord({ id: 'closing' }, { spoolDir, nowMs: now }),
    process.platform === 'win32' ? { ok: true } : { ok: false, reason: 'EPERM' });
  assert.equal(refused, 1);
});

test('main records with repeated transport failures move to quarantine after 14 days', async t => {
  const spoolDir = tempDir(t);
  assert((await appendSpoolRecord({ id: 'rejected' }, { spoolDir, nowMs: now })).ok);
  let calls = 0;
  const transport = () => { calls++; return { error: { message: 'EXPIRED_OR_FUTURE_SPOOL_AUTH_PROOF' } }; };
  for (const nowMs of [now, now + 14 * day]) {
    assert.equal((await drainSpoolSegments({ spoolDir, nowMs, transport })).retained, 1);
  }
  const movedAt = now + 14 * day + 1;
  assert.equal((await drainSpoolSegments({ spoolDir, nowMs: movedAt, transport })).quarantined, 1);
  assert.equal(calls, 2);
  assert.equal(segmentNames(spoolDir).length, 0);
  assert.equal(segmentNames(path.join(spoolDir, 'quarantine')).length, 1);
  assert.equal((await drainSpoolSegments({ spoolDir, nowMs: movedAt + 14 * day + 1, transport })).expired, 1);
  assert.equal(calls, 2);
});

test('hold and quarantine moves count wrapped metadata bytes, evict expired holds first and back-pressure at 64 MiB', async t => {
  const spoolDir = tempDir(t);
  const quarantine = path.join(spoolDir, 'quarantine');
  fs.mkdirSync(quarantine);
  const source = path.join(spoolDir, `seg-${now}-1.jsonl`);
  fs.writeFileSync(source, '{"id":"altered"}\n');
  const treeBytes = () => ['', 'deferred', 'quarantine'].reduce((sum, folder) => sum + segmentNames(path.join(spoolDir, folder))
    .reduce((acc, name) => acc + fs.statSync(path.join(spoolDir, folder, name)).size, 0), 0);
  // A real (parsable) quarantine segment fills the tree to 8 bytes under the cap: the bare row would fit, the wrapped row cannot.
  const fill = (quarantinedAt, name) => {
    const header = `${JSON.stringify({ _spoolHold: { quarantinedAt }, move: null })}\n`;
    const target = MAX_SPOOL_BYTES - 8 - fs.statSync(source).size - Buffer.byteLength(header);
    const count = Math.ceil(target / 200_000);
    const lines = Array.from({ length: count }, (_, i) => {
      const size = Math.floor(target / count) + (i < target % count ? 1 : 0);
      return `{"p":"${'q'.repeat(size - 1 - Buffer.byteLength('{"p":""}'))}"}\n`;
    });
    fs.writeFileSync(path.join(quarantine, name), header + lines.join(''));
  };
  fill(now, `seg-${now}-9.jsonl`);
  assert(treeBytes() <= MAX_SPOOL_BYTES && MAX_SPOOL_BYTES - treeBytes() < 64);
  const transport = () => ({ ok: false, code: 'IDEMPOTENCY_PAYLOAD_MISMATCH' });
  const blocked = await drainSpoolSegments({ spoolDir, nowMs: now, transport });
  assert.equal(blocked.ok, true);
  assert.deepEqual([blocked.quarantined, blocked.retained, blocked.backpressure], [0, 1, 1]);
  assert.equal(fs.readFileSync(source, 'utf8'), '{"id":"altered"}\n');
  assert(treeBytes() <= MAX_SPOOL_BYTES);

  // Once that hold is past its TTL, the settle evicts it to make room for the wrapped row and the tree stays under the cap.
  fs.rmSync(path.join(quarantine, `seg-${now}-9.jsonl`));
  fill(now - 15 * day, `seg-${now - 15 * day}-9.jsonl`);
  const settled = await drainSpoolSegments({ spoolDir, nowMs: now, transport });
  assert.equal(settled.ok, true, JSON.stringify(settled));
  assert.equal(settled.quarantined, 1);
  assert.equal(settled.backpressure, undefined);
  assert.equal(fs.existsSync(source), false);
  assert.equal(segmentNames(quarantine).length, 1);
  assert(treeBytes() <= MAX_SPOOL_BYTES);
});

test('manifest joins deletion deadlines, filters ineligible models and expires on every clock boundary', async t => {
  const manifestPath = path.join(tempDir(t), 'manifest.json');
  const iso = ms => new Date(ms).toISOString();
  const batch = { batch_id: 'early', has_deleted_contributor: true, first_deleted_at: iso(now - 24 * day) };
  assert.equal(computeEffectiveRetrainDueAt({ retrain_due_at: iso(now + 7 * day) }, [batch]), iso(now + 6 * day));
  assert.equal(computeEffectiveRetrainDueAt({ retrain_due_at: iso(now + day) }, [batch]), iso(now + day));
  assert.equal(computeEffectiveRetrainDueAt({}, []), null);
  assert.equal(computeEffectiveRetrainDueAt({}, [{ has_deleted_contributor: true }]), iso(0));
  assert.equal(computeEffectiveRetrainDueAt({}, [{ has_deleted_contributor: true, first_deleted_at: 'garbled' }]), iso(0));
  const rows = {
    batches: [batch, { batch_id: 'broken', has_deleted_contributor: true }],
    models: [
      { model_id: 'live', training_batch_id: 'early', deployment_stage: 'ACTIVE_PRIMARY' },
      { model_id: 'no-deadline', deployment_stage: 'SHADOW' },
      { model_id: 'broken', training_batch_id: 'broken' },
      { model_id: 'expired', retrain_due_at: iso(now) },
      { model_id: 'retired', deployment_stage: 'RETIRED' },
      { model_id: 'corrupt', effective_retrain_due_at: 'yesterday' },
    ],
  };
  const manifest = await syncSovereignManifest({ fetchModelsFn: async () => rows, manifestPath, nowMs: now });
  assert.deepEqual(JSON.parse(fs.readFileSync(manifestPath, 'utf8')), manifest);
  assert.equal(manifest.syncedAt, now);
  assert.deepEqual(manifest.models.map(model => model.model_id), ['live', 'no-deadline']);
  const [live, noDeadline] = manifest.models;
  assert.equal(live.effective_retrain_due_at, iso(now + 6 * day));
  assert(assertSovereignModelEligible(live, { syncedAt: now + 60_000 }, now));
  assert(assertSovereignModelEligible(noDeadline, manifest, now + day));
  for (const due of [undefined, NaN, 'NaN', 0, iso(now)]) {
    assert.throws(() => assertSovereignModelEligible({ effective_retrain_due_at: due }, manifest, now), { code: 'SOVEREIGN_MANIFEST_EXPIRED_OR_CORRUPT' });
  }
  for (const syncedAt of [undefined, NaN, Infinity, `${now}`, now + 60_001, now - day - 1, now + 0.5]) {
    assert.throws(() => assertSovereignModelEligible(noDeadline, { syncedAt }, now), { code: 'SOVEREIGN_MANIFEST_EXPIRED_OR_CORRUPT' });
  }
  await assert.rejects(syncSovereignManifest({ fetchModelsFn: async () => ({ error: true }), manifestPath, nowMs: now }), { code: 'SOVEREIGN_MANIFEST_FETCH_FAILED' });
  assert.deepEqual(JSON.parse(fs.readFileSync(manifestPath, 'utf8')), manifest);
});

test('manifest excludes models whose declared batch is missing and accepts only matching join metadata', async t => {
  const manifestPath = path.join(tempDir(t), 'manifest.json');
  const batch = { batch_id: 'expected', has_deleted_contributor: false };
  const base = { training_batch_id: batch.batch_id, deployment_stage: 'ACTIVE_PRIMARY' };
  const manifest = await syncSovereignManifest({ manifestPath, nowMs: now, fetchModelsFn: async () => ({
    batches: [{ batch_id: 'unrelated' }],
    models: [
      { ...base, model_id: 'missing' },
      { ...base, model_id: 'wrong-join', synk_engine_training_batches: { batch_id: 'unrelated' } },
      { ...base, model_id: 'joined', synk_engine_training_batches: [batch] },
      { ...base, model_id: 'alternate-join', synk_engine_training_batches: [], batchRows: batch },
    ],
  }) });
  assert.deepEqual(manifest.models.map(model => model.model_id), ['joined', 'alternate-join']);
  assert.equal(manifest.models[0].effective_retrain_due_at, null);
  assert.throws(() => assertSovereignModelEligible(manifest.models.find(model => model.model_id === 'missing'), manifest, now),
    { code: 'SOVEREIGN_MANIFEST_EXPIRED_OR_CORRUPT' });
});

test('Motif only extends the timer for matching signed synthetic fixtures', async t => {
  const text = '  공부를　시작할게요  ';
  const signature = await computeSyntheticFixtureSignature(text);
  assert.equal(signature, digest('synk-motif-synthetic-bench-v1:공부를 시작할게요'));
  const input = { text, channel: 'synthetic_benchmark', isSyntheticFixture: true };
  let called = 0;
  const options = { allowExtendedTimeout: true, syntheticBenchmarkOnly: true, syntheticFixtureSignature: signature,
    classifier: () => { called++; return { outcome: 'pass' }; }, timeoutMs: 800 };
  const violation = { code: 'MOTIF_SYNTHETIC_BENCHMARK_GUARD_VIOLATION', exitCode: 2 };
  for (const channel of ['in_app', 'mcp', undefined]) {
    await assert.rejects(evaluateSafetyGate({ ...input, channel }, options), violation);
    await assert.rejects(evaluateSafetyGate({ ...input, channel }, { ...options, allowExtendedTimeout: false }), violation);
  }
  await assert.rejects(evaluateSafetyGate({ ...input, text: '저는 12살입니다' }, options), violation);
  await assert.rejects(evaluateSafetyGate({ ...input, isSyntheticFixture: false }, options), violation);
  await assert.rejects(evaluateSafetyGate(input, { ...options, syntheticFixtureSignature: '0'.repeat(64) }), violation);
  await assert.rejects(evaluateSafetyGate(input, { ...options, syntheticBenchmarkOnly: false }), violation);
  assert.equal(called, 0);
  const delays = [];
  const set = globalThis.setTimeout;
  t.mock.method(globalThis, 'setTimeout', (callback, ms) => { delays.push(ms); return set(callback, ms); });
  assert.equal((await evaluateSafetyGate(input, options)).outcome, 'pass');
  await evaluateSafetyGate(input, { ...options, timeoutMs: 230 });
  await evaluateSafetyGate({ text }, { classifier: options.classifier, timeoutMs: 800 });
  await evaluateSafetyGate(input, { ...options, allowExtendedTimeout: false });
  assert.deepEqual(delays, [450, 230, 150, 150]);
});

const item = order => ({ itemKey: `item${order}`, familyKey: `family${order}`, units: [`unit${order}`],
  skillId: 's1', difficulty: 1, responseFormat: 'single-choice', order });
const memory = {
  has: Boolean, isDue: state => !!state?.due, retrievability: state => state?.recall ?? null, inSitting: () => false,
};

test('Atlas opt-in preserves default rows and logs only the top four with exact selection boundaries', () => {
  const candidates = Array.from({ length: 6 }, (_, index) => item(index));
  const learner = createLearner();
  const baseline = choose(candidates, learner, memory, now);
  assert.deepEqual(choose(candidates, learner, memory, now, { exploreSupport: false, exploreRand: () => assert.fail('opt-in only') }), baseline);
  const distribution = baseline.slice(0, 4).map((row, i) => ({ itemKey: row.item.itemKey, tier: row.tier, propensity: i === 0 ? 0.85 : 0.05 }));
  for (const [random, picked] of [[0, 0], [0.849999, 0], [0.85, 1], [0.90, 2], [0.95, 3], [0.999999, 3]]) {
    const rows = chooseWithPropensity(candidates, learner, memory, now, { exploreRand: () => random });
    assert.equal(rows[0].item, baseline[picked].item);
    assert.deepEqual(rows[0].cortexTrace, { isExploration: picked > 0, propensityScore: distribution[picked].propensity, candidateActions: distribution });
    assert.deepEqual(rows.slice(1).map(row => row.item), baseline.filter((_, i) => i !== picked).map(row => row.item));
    for (const key of ['idle', 'none', 'capped', 'backlog']) assert.equal(rows[0][key], baseline[0][key]);
    assert(rows.slice(1).every(row => !Object.hasOwn(row, 'cortexTrace')));
  }
  for (const size of [2, 3]) {
    const rows = chooseWithPropensity(candidates.slice(0, size), learner, memory, now, { exploreRand: () => 0.99 });
    assert.equal(rows[0].item, candidates[size - 1]);
    assert.equal(rows[0].cortexTrace.candidateActions.length, size);
    assert(rows[0].cortexTrace.candidateActions.every(action => action.propensity >= 0.05));
  }
  assert.deepEqual(chooseWithPropensity(candidates, learner, memory, now), chooseWithPropensity(candidates, learner, memory, now));
  assert.throws(() => chooseWithPropensity(candidates, learner, memory, now, { exploreRand: () => 1 }), /INVALID_EXPLORATION_RANDOM/);
});

test('Atlas never explores empty, single, retry, blocked or breather decisions', () => {
  const learner = createLearner();
  const candidates = [item(0), item(1), item(2)];
  const options = { exploreRand: () => assert.fail('deterministic decision') };
  const deterministic = { isExploration: false, propensityScore: 1, candidateActions: [] };
  assert.deepEqual(chooseWithPropensity([], learner, memory, now, options), []);
  assert.deepEqual(chooseWithPropensity([candidates[0]], learner, memory, now, options)[0].cortexTrace, deterministic);
  learner.session.retries.set('unit0', { pending: true, family: 'other', position: -2 });
  assert.equal(chooseWithPropensity(candidates, learner, memory, now, options)[0].tier, 0);
  learner.session.retries.get('unit0').position = 0;
  assert.equal(chooseWithPropensity([candidates[0]], learner, memory, now, options)[0].tier, 5);
  startSession(learner, now, undefined, { newLimit: 0 });
  const [blocked] = chooseWithPropensity(candidates, learner, memory, now, options);
  assert.equal(blocked.tier, 9);
  assert.deepEqual(blocked.cortexTrace, deterministic);
  startSession(learner, now);
  learner.session.missStreak = 10;
  learner.memory.set('unit2', { recall: 0.99, latestAt: now - day });
  const [breather] = chooseWithPropensity(candidates, learner, memory, now, options);
  assert.equal(breather.breather, true);
  assert.deepEqual(breather.cortexTrace, deterministic);
});
