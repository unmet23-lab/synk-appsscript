'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createHash } = require('node:crypto');
const receiver = require('../tools/서버자동화/받기.cjs');
const perf = require('../tools/게시성과.js');
const capture = require('../tools/lib/고유학습포집.js');

test('받기는 장부와 받기 잠금을 푼 뒤 포집과 플러시가 끝날 때까지 기다리고 실패 건수만 알린다', async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-receive-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const rows = [1, 2, 3].map(n => ({ post: 'yt:private' + n, kind: '판정', point: '72h',
    at: '2026-12-16T00:00:00Z', multiple: { value: n } }));
  const buf = Buffer.from(rows.map(row => JSON.stringify(row)).join('\n') + '\n');
  const entry = { rel: 'post-perf/delta.jsonl', mtime: 5000, size: buf.length };
  const opts = {
    작업본: root, 집: root, 로컬: root,
    읽기: ({ mode }) => mode === 'list' ? { present: true, entries: [entry] }
      : { files: [{ ...entry, sha256: createHash('sha256').update(buf).digest('hex'), body: buf.toString('base64') }] },
    바탕맞추기: () => ({ 결과: '그대로' }), 요약다시: () => ({ ok: true }), 올리기: () => ({ 결과: '올림' }),
  };
  const { 자리, 잠금 } = receiver.설정(opts);
  const events = [];
  const warnings = [];
  t.mock.method(console, 'warn', (...args) => warnings.push(args.join(' ')));
  t.mock.method(perf, '성과보상포집', async line => {
    await new Promise(resolve => setImmediate(resolve));
    events.push('capture');
    if (line.multiple.value === 1) return { ok: false, reason: 'private' };
    if (line.multiple.value === 2) return { ok: true, skipped: true };
    throw Error('private');
  });
  t.mock.method(capture, 'flushLearningCaptures', async () => {
    const release = receiver.게시잠금(자리.게시잠금);
    events.push(!fs.existsSync(잠금) && release ? 'unlocked' : 'locked');
    release?.();
    await new Promise(resolve => setImmediate(resolve));
    events.push('flush');
    throw Error('private');
  });
  const result = await receiver.받기(opts);
  assert.equal(result.코드, 0);
  assert.deepEqual(perf.readLedger(자리.게시장부), rows);
  assert.deepEqual(events, ['capture', 'capture', 'capture', 'unlocked', 'flush']);
  assert.equal(warnings.length, 1);
  assert.match(warnings[0], /실패 1건, 건너뜀 1건, 거부 2건/);
  assert.doesNotMatch(warnings[0], /private|yt:/);
});
