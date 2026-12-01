'use strict';

// Run SYNK_HOOK_GO_BINARY=<built helper> node --test transcript.test.cjs.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');

const filename = require.resolve('../lib/지금상태기록.js');
const original = require(filename);
delete require.cache[filename];
require('./preload.cjs');
const candidate = require(filename);
const hook = require('../지금상태.js');
const fixed = '2020-01-01T08:00:00.000Z';
const text = JSON.stringify({ type: 'user', timestamp: fixed, message: { content: '그동안 한 일 😀' } });
const edit = JSON.stringify({ type: 'assistant', cwd: '/SYNK-appsscript', message: { content: [{
  type: 'tool_use', name: 'Edit', input: { file_path: 'experiences/한글/README.md' },
}] } });
const needles = ['그동안', '누락', '서로\n다른', '먼저 확인', '나중 확인', '미완성 기록'];

function capture(impl, file, cache, clear) {
  const reader = impl.기록색인읽기(file, cache, { 문맥비움: clear, 도구경로: hook.도구경로 });
  try {
    return {
      start: reader.시작때, size: reader.기록크기, tools: reader.세션.도구들, last: reader.세션.지난주입,
      context: reader.세션.문맥글, found: needles.map(n => reader.세션.문맥포함(n)),
    };
  } finally { reader.닫기(); }
}

const binary = process.env.SYNK_HOOK_GO_BINARY;
const route = binary ? 'Go transcript scanner' : 'Node fallback without a Go helper';

test(route + ' preserves context, logical offsets and restartable index', t => {
  // Keep both index writes on the same side of the five-second freshness check.
  t.mock.method(Date, 'now', () => Date.parse(fixed));
  if (binary) assert.ok(path.isAbsolute(binary) && fs.statSync(binary).isFile(), 'expected the configured Go helper');
  if (binary) assert.notStrictEqual(candidate, original, 'expected the pinned benchmark preload to activate');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-hook-window-test-'));
  const file = path.join(tmp, 'transcript.jsonl');
  const cacheA = path.join(tmp, 'baseline.index'), cacheB = path.join(tmp, 'candidate.index');
  function compare(clear = false) {
    assert.deepEqual(capture(candidate, file, cacheB, clear), capture(original, file, cacheA, clear));
    assert.deepEqual(fs.readFileSync(cacheB), fs.readFileSync(cacheA));
  }
  try {
    const partial = '{"type":"user","message":{"content":"미완성 기록';
    const rows = [
      ...Array(1000).fill(text), '', edit,
      '{"type":"user","message":{"content":"먼저 확인"}}',
      JSON.stringify({ type: 'system', subtype: 'compact_boundary' }),
      '{"type":"user","message":{"content":"나중 확인"}}',
      String.raw`{"\u0074ype":"assist\u0061nt","message":{"content":[]}}`,
      '{"type":"user","type":"assistant","message":{"content":[]}}',
      JSON.stringify({ type: 'attachment', timestamp: fixed,
        attachment: { type: 'hook_additional_context', additionalContext: '〔지금 상태〕' } }),
      '{invalid}', partial,
    ];
    const clean = Buffer.from(rows.join('\r\n'));
    const damaged = Buffer.from('{"type":"user","message":{"content":"' + 'a'.repeat(12) + '"}}\n');
    damaged[40] = 0xff;
    fs.writeFileSync(file, Buffer.concat([damaged, clean]));
    compare();
    fs.appendFileSync(file, '"}}\n' + text);
    compare();
    const before = fs.readFileSync(file);
    const at = before.indexOf(Buffer.from('나중 확인'));
    Buffer.from('교체 확인').copy(before, at);
    fs.writeFileSync(file, before);
    compare();
    compare(true);
    // A missing helper with enough new bytes must take the ordinary parser.
    process.env.SYNK_HOOK_GO_BINARY = path.join(tmp, 'missing-binary');
    fs.appendFileSync(file, '\n' + Array(1000).fill(text).join('\n'));
    compare();
  } finally {
    if (binary === undefined) delete process.env.SYNK_HOOK_GO_BINARY;
    else process.env.SYNK_HOOK_GO_BINARY = binary;
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
