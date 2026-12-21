import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { sha256Hex } from '../tools/lib/cortex-common.cjs';
import bridge from '../tools/lib/판단모델연결.js';
import mail from '../tools/lib/메일고유진단.js';
import { 고유엔진건강점검 } from '../tools/lib/고유엔진점검.js';

const temp = t => {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'mail-advisory-')));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
};
const base = { category: 'info', urgent: false, structured: true };
const full = { ...base, hasUnsubscribe: true, autoSubmitted: false, isBulk: true };
const defaults = { ...base, hasUnsubscribe: false, autoSubmitted: false, isBulk: false };
function policy(entries) {
  const rules = entries.map(([features, label]) => ({
    ...bridge.sovereignInput(mail.task, features, 'choice', mail.choices), outcome: 'GRADUATED', promotable: true, label, confidence: 0.9,
  }));
  const sovereignPack = Buffer.from(JSON.stringify({ schema: 'synk-sovereign-pack/v1', mode: 'ACTIVE', promotable: true, rules }) + '\n');
  const nowMs = Date.now();
  const sovereignManifest = { schema: 'synk-sovereign-manifest/v1', syncedAt: nowMs, models: [{
    model_id: 'motif-v1', role: bridge.sovereignEngines.motif, engine_family: bridge.sovereignFamilies.motif,
    task_role: 'motif', artifact_sha256: sha256Hex(sovereignPack), effective_retrain_due_at: new Date(nowMs + 3600000).toISOString(),
  }] };
  return { sovereignManifest, sovereignPack, nowMs };
}

test('메일은 졸업한 RFC 규칙을 먼저 쓰고 없을 때만 기본 규칙을 조회한다', async () => {
  assert.ok(Object.isFrozen(mail.choices));
  for (const [features, entries, variant, verdict, states] of [
    [full, [[base, 'review'], [full, 'skip']], 'full', 'skip', [full]],
    [full, [[base, 'review']], 'base', 'review', [full, base]],
    [base, [[base, 'review'], [defaults, 'skip']], 'full', 'skip', [defaults]],
    [{ ...base, hasUnsubscribe: true, isBulk: true }, [[full, 'skip']], 'full', 'skip', [full]],
    [{ ...base, isBulk: 'true', autoSubmitted: 1 }, [[base, 'review']], 'base', 'review', [defaults, base]],
    [{ ...base, isBulk: false }, [[base, 'skip']], 'base', 'skip', [defaults, base]],
    [base, [[base, 'review']], 'base', 'review', [defaults, base]],
  ]) {
    const calls = [];
    const 연결 = { tryDecideChoice(input) { calls.push(input); return bridge.tryDecideChoice(input); } };
    const answer = await mail.메일고유예측({ ...features, 연결, env: {}, ...policy(entries),
      id: 'private-id', subject: 'private-subject', sender: 'private@example.org', text: 'private-body' });
    assert.deepEqual([answer.ok, answer.matchedVariant, answer.verdict], [true, variant, verdict]);
    assert.deepEqual(answer.features, states.at(-1));
    assert.deepEqual(calls.map(c => c.sovereignState), states.map(s => ({ task: mail.task, ...s })));
    for (const c of calls) {
      assert.deepEqual([c.provider, c.dataClass, c.allowPaid, c.choices], ['synk-sovereign', 'public_non_pii', false, ['review', 'skip']]);
      assert.doesNotMatch(JSON.stringify(c), /private/);
    }
  }
});

test('메일은 열린 범주, 잘못된 공급자와 신뢰도, 꺼진 엔진, 판단 실패에서 물러난다', async () => {
  let calls = 0;
  const 연결 = { tryDecideChoice() { calls++; throw Error('internal'); } };
  assert.equal((await mail.메일고유예측({ ...full, category: 'secret@example.org', 연결 })).ok, false);
  assert.equal(calls, 0);
  assert.equal((await mail.메일고유예측({ ...full, 연결 })).fallback, true);
  for (const bad of [{ provider: 'other' }, { choice: 'send' }, { confidence: 0 }, { confidence: 2 }]) {
    const tryDecideChoice = () => ({ ok: true, provider: 'synk-sovereign', choice: 'review', confidence: 1, ...bad });
    assert.equal((await mail.메일고유예측({ ...full, 연결: { tryDecideChoice } })).fallback, true);
  }
  const answer = await mail.메일고유예측({ ...full, ...policy([[base, 'review']]), env: { SYNK_SOVEREIGN_ENGINE: 'off' } });
  assert.equal(answer.ok, false);
});

test('통계는 지문으로 중복을 빼고 256개만 보존하며 요약에는 닫힌 값만 남긴다', t => {
  const dir = temp(t), env = { SYNK_MAIL_STATE_DIR: dir };
  const statsFile = path.join(dir, 'motif-mail-advisory.json');
  assert.equal(mail.통계경로(undefined, env), statsFile);
  assert.equal(mail.통계경로(statsFile, { SYNK_MAIL_ADVISORY_STATS: 'other' }), statsFile);
  const record = i => mail.기록메일자문통계({ env, key: 'private-' + i, actualVerdict: 'review',
    advisory: i > 1 ? null : { ok: true, verdict: i === 0 ? 'review' : 'skip' } });
  assert.ok(record(0).recorded);
  assert.ok(record(0).duplicate);
  for (let i = 1; i < 258; i++) assert.ok(record(i).recorded);
  const stats = mail.읽기메일자문통계({ env });
  assert.equal(stats.recordedKeys.length, 256);
  assert.equal(stats.recordedKeys[0], sha256Hex('private-2').slice(0, 24));
  assert.deepEqual([stats.total, stats.hits, stats.agreed, stats.disagreed, stats.misses], [258, 2, 1, 1, 256]);
  assert.deepEqual(stats.byVerdict.review, { total: 258, hits: 2, agreed: 1 });
  assert.doesNotMatch(fs.readFileSync(statsFile, 'utf8'), /private/);
  assert.ok(fs.statSync(statsFile).size < 32768);
  const summary = mail.요약메일자문통계(stats);
  assert.ok(!Object.hasOwn(summary, 'recordedKeys'));
  assert.deepEqual(mail.검증메일자문통계(summary).recordedKeys, []);
  assert.equal(mail.검증메일자문통계({ ...summary, text: 'private' }, { allowExtraKeys: true }).text, undefined);
  assert.deepEqual(fs.readdirSync(dir).sort(), [mail.filename, mail.filename + '.lock.sqlite']);
});

test('통계가 손상됐거나 링크이면 덮지 않고 시험의 기본 홈은 읽거나 쓰지 않는다', t => {
  const dir = temp(t), statsFile = path.join(dir, 'stats.json');
  const env = { NODE_TEST_CONTEXT: 'child-v8', XDG_STATE_HOME: dir, LOCALAPPDATA: dir };
  const input = { key: 'k', actualVerdict: 'skip', env };
  assert.equal(mail.기록메일자문통계(input).skipped, true);
  assert.equal(mail.읽기메일자문통계({ env }), null);
  assert.deepEqual(fs.readdirSync(dir), []);
  const valid = { schema: mail.schema, updatedAt: '2026-12-19T00:00:00Z', total: 0, hits: 0, misses: 0, agreed: 0, disagreed: 0, byVerdict: {} };
  for (const extra of [{ updatedAt: '2026-02-30T00:00:00Z' }, { updatedAt: '2026-12-19T00:00:00+00:00' },
    { updatedAt: 'private@example.org' }, { recordedKeys: ['a'.repeat(24), 'a'.repeat(24)] }, { recordedKeys: null },
    { byVerdict: { skip: { total: 0, hits: 0, agreed: 0, subject: 'private' } } }, { total: 1, misses: 1 }, { hits: 1 }]) {
    assert.throws(() => mail.검증메일자문통계({ ...valid, ...extra }), /INVALID_STATS/);
  }
  for (const data of ['{', ' '.repeat(32769), JSON.stringify({ ...valid, subject: 'private' })]) {
    fs.writeFileSync(statsFile, data);
    assert.throws(() => mail.읽기메일자문통계({ statsFile }), /INVALID_STATS/);
    assert.equal(mail.기록메일자문통계({ ...input, statsFile }).ok, false);
    assert.equal(fs.readFileSync(statsFile, 'utf8'), data);
  }
  const link = path.join(dir, 'linked');
  fs.symlinkSync(dir, link, process.platform === 'win32' ? 'junction' : 'dir');
  assert.equal(mail.기록메일자문통계({ ...input, statsFile: path.join(link, 'b.json') }).ok, false);
  assert.ok(!fs.existsSync(path.join(dir, 'b.json')));
});

test('아침 점검은 로컬과 서버 통계를 한 번씩만 더하고 손상된 쪽은 빼며 알림을 바꾸지 않는다', t => {
  const dir = temp(t), local = path.join(dir, 'local.json'), server = path.join(dir, 'server.json');
  const paths = { manifestPath: path.join(dir, 'm'), packPath: path.join(dir, 'p') };
  const env = { NODE_TEST_CONTEXT: 'child-v8', SYNK_MAIL_ADVISORY_STATS: local, SYNK_MAIL_ADVISORY_SERVER_STATS: server };
  const before = 고유엔진건강점검({ ...paths, env: { NODE_TEST_CONTEXT: 'child-v8' } });
  assert.ok(!('motifMailAdvisory' in before));
  mail.기록메일자문통계({ env, key: 'a', actualVerdict: 'review', advisory: { ok: true, verdict: 'review' } });
  fs.writeFileSync(server, JSON.stringify(mail.요약메일자문통계(mail.읽기메일자문통계({ env }))));
  mail.기록메일자문통계({ env, key: 'b', actualVerdict: 'skip' });
  const { motifMailAdvisory, ...after } = 고유엔진건강점검({ ...paths, env });
  assert.deepEqual(after, before);
  assert.deepEqual(motifMailAdvisory, { total: 3, hits: 2, misses: 1, agreed: 2, disagreed: 0, hitRate: 2 / 3, agreeRate: 1 });
  assert.equal(고유엔진건강점검({ ...paths, env, motifMailAdvisoryStatsFile: local }).motifMailAdvisory.total, 2);
  assert.equal(고유엔진건강점검({ ...paths, env: { ...env, SYNK_MAIL_ADVISORY_SERVER_STATS: local } }).motifMailAdvisory.total, 2);
  fs.writeFileSync(local, '{');
  assert.equal(고유엔진건강점검({ ...paths, env }).motifMailAdvisory.total, 1);
});
