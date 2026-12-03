'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { spawn, spawnSync } = require('node:child_process');
const { once } = require('node:events');
const { buffer } = require('node:stream/consumers');
const fs = require('node:fs');
const os = require('node:os');
const { performance } = require('node:perf_hooks');
const { MessagePort } = require('node:worker_threads');
const { createDecoder } = require('../tools/수집/공고메일해독세션.cjs');

const python = process.platform === 'win32' ? 'python' : 'python3';
const decoder = ['-I', '-S', '-B', '-X', 'utf8', path.resolve(__dirname, '../tools/수집/공고메일해독.py')];
const ready = Buffer.from('R');

function u32(n) {
  const bytes = Buffer.alloc(4);
  bytes.writeUInt32BE(n);
  return bytes;
}

function frame(payload) {
  return Buffer.concat([u32(payload.length), payload]);
}

function streamFrame(requestId, payload) {
  return Buffer.concat([u32(requestId), frame(payload)]);
}

function batch(mails) {
  return Buffer.concat([u32(mails.length), ...mails.map(frame)]);
}

async function expectBytes(iterator, expected) {
  // 파이프는 길이와 본문을 한 번 이상으로 쪼개 보낼 수 있다.
  let offset = 0;
  while (offset < expected.length) {
    const chunk = await iterator.next();
    assert.equal(chunk.done, false);
    assert.deepEqual(chunk.value, expected.subarray(offset, offset + chunk.value.length));
    offset += chunk.value.length;
  }
}

test('해독기 하나가 입력 전 준비를 알리고, 불량 EML 뒤에도 기존 묶음과 같은 바이트로 응답한다',
  { timeout: 30_000 }, async t => {
    const child = spawn(python, [...decoder, '--stream'], { windowsHide: true });
    t.after(() => { if (child.exitCode === null) child.kill(); });
    const closed = once(child, 'close');
    const errors = buffer(child.stderr);
    const stdout = child.stdout[Symbol.asyncIterator]();
    await expectBytes(stdout, ready);

    const text = Buffer.from('Subject: One\r\nContent-Type: text/plain; charset=utf-8\r\n\r\n공개 본문');
    const html = Buffer.from('Subject: Two\r\nContent-Type: text/html\r\n\r\n<p>Test</p>');
    for (const [id, mails, subjects] of [
      [1, [text], ['One']],
      [0x12345678, [Buffer.from('private fixture without subject'), html], [null, 'Two']],
      [0xffffffff, [html], ['Two']],
    ]) {
      const request = batch(mails);
      const direct = spawnSync(python, [...decoder, '--batch'], { input: request, windowsHide: true });
      assert.equal(direct.status, 0);
      assert.equal(direct.stderr.length, 0);
      assert.deepEqual(direct.stdout.toString('utf8').trimEnd().split('\n').map(line =>
        JSON.parse(line)[1]?.subject ?? null), subjects);
      child.stdin.write(streamFrame(id, request));
      await expectBytes(stdout, streamFrame(id, direct.stdout));
    }
    child.stdin.end();
    assert.equal((await stdout.next()).done, true);
    assert.deepEqual(await closed, [0, null]);
    assert.equal((await errors).length, 0);
  });

test('잘린 프레임, 초과 길이, 잘못된 묶음은 부분 응답이나 원문을 출력하지 않고 70으로 끝난다', () => {
  const valid = Buffer.from('Subject: Private fixture\r\n\r\nPrivate body');
  const incompleteBatch = Buffer.concat([u32(2), frame(valid), u32(10), Buffer.from('x')]);
  for (const input of [
    Buffer.alloc(3), Buffer.alloc(7), streamFrame(1, Buffer.alloc(0)),
    Buffer.concat([u32(2), u32(4 * 1024 * 1024 + 4 + 32 * 4 + 1)]),
    Buffer.concat([u32(3), u32(6), Buffer.alloc(5)]), streamFrame(4, incompleteBatch),
  ]) {
    const result = spawnSync(python, [...decoder, '--stream'], { input, windowsHide: true, timeout: 30_000 });
    assert.equal(result.status, 70);
    assert.deepEqual(result.stdout, ready);
    assert.equal(result.stderr.length, 0);
  }
});

test('빈 대안과 HTML 안내문만 건너뛰고 표시할 본문은 원래 문자 그대로 돌려준다', () => {
  const hidden = '\u200d\ufeff\u115f\u1160\u3164';
  const cases = [
    ['text/plain', hidden + '\u0085\u3000', false],
    ['text/html', '\u3000' + hidden, false],
    ['text/plain', 'H' + hidden + 'TML 메일입니다.' + hidden + '..\u3000', false],
    ['text/plain', '\tThis is an HTML message' + hidden, false],
    ['text/plain', 'HTML 메일입니다 .', true],
    ['text/plain', 'This is an HTML message.\t.', true],
    ['text/plain', 'HTML\u00a0메일입니다', true],
    ['text/plain', 'H', true],
    ['text/plain', '...', true],
    ['text/html', 'HTML 메일입니다...', true],
    ['text/plain', hidden + '주최: ' + '한글 본문 '.repeat(6000), true],
  ];
  const mails = cases.map(([kind, text]) => Buffer.from('Subject: sample\r\nContent-Type: ' + kind +
    '; charset=utf-8\r\nContent-Transfer-Encoding: base64\r\n\r\n' + Buffer.from(text).toString('base64')));
  const result = spawnSync(python, [...decoder, '--batch'], { input: batch(mails), windowsHide: true });
  assert.equal(result.status, 0);
  const entries = result.stdout.toString('utf8').trimEnd().split('\n').map(line => JSON.parse(line));
  assert.deepEqual(entries, cases.map(([kind, text, visible], i) => [i, visible ? { subject: 'sample', kind, text } : null]));
});

test('multipart/alternative는 빈 평문과 HTML 안내문을 건너뛰고 실제 본문 하나를 고른다', () => {
  const html = '<p>접수 안내</p>';
  const cases = [
    ['\u3000\u200d', 'text/html'], ['HTML 메일입니다...', 'text/html'],
    ['This is an HTML message.', 'text/html'], ['HTML 메일입니다 .', 'text/plain'],
  ];
  const mails = cases.map(([text]) => Buffer.from([
    'Subject: sample', 'Content-Type: multipart/alternative; boundary=alts', '',
    '--alts', 'Content-Type: text/plain; charset=utf-8', 'Content-Transfer-Encoding: base64', '',
    Buffer.from(text).toString('base64'),
    '--alts', 'Content-Type: text/html; charset=utf-8', '', html, '--alts--', '',
  ].join('\r\n')));
  const result = spawnSync(python, [...decoder, '--batch'], { input: batch(mails), windowsHide: true });
  assert.equal(result.status, 0);
  const entries = result.stdout.toString('utf8').trimEnd().split('\n').map(line => JSON.parse(line));
  const expected = cases.map(([text, kind], index) => [index, {
    subject: 'sample', kind, text: kind === 'text/plain' ? text : html,
  }]);
  assert.deepEqual(entries, expected);
});

test('재전송된 이전 메일 응답과 실행기 장애는 거절하고 다음 요청은 새 Python에서 처리한다', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'notice-decoder-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const script = path.join(dir, 'pipe.py');
  fs.writeFileSync(script, `import os, struct, sys
source, dest = sys.stdin.buffer, sys.stdout.buffer
session = os.urandom(16).hex().encode()
previous = None
dest.write(b'R')
dest.flush()
while header := source.read(8):
    request_id, size = struct.unpack('>II', header)
    raw = source.read(size)
    if raw == b'wait':
        source.read(1)
        break
    if raw == b'exit':
        break
    if raw == b'truncated':
        dest.write(struct.pack('>II', request_id, 9) + b'x')
        break
    if raw == b'replay':
        dest.write(previous)
    else:
        response = raw if raw.startswith(b'Subject:') else session
        previous = struct.pack('>II', request_id, 9999 if raw == b'oversize' else len(response)) + response
        dest.write(previous)
    dest.flush()
`);
  const options = { maxMail: 1024, maxOutput: 1024, decoder: script };
  const absent = createDecoder({ ...options, python: path.join(dir, 'no-such-python') });
  const runtimeError = { code: 'MAIL_RUNTIME', message: 'PC의 Python 3 메일 해독기를 실행할 수 없습니다.' };
  assert.throws(() => absent.read(Buffer.from('pid'), 1, 1024), runtimeError);

  const client = createDecoder(options);
  t.after(client.close);
  const send = command => client.read(Buffer.from(command), 1, 1024).toString();
  let session = send('session');
  assert.match(session, /^[0-9a-f]{32}$/);
  assert.equal(send('session'), session);
  let stall = false, elapsed = 0;
  const now = performance.now.bind(performance), wait = Atomics.wait;
  t.mock.method(performance, 'now', () => now() + elapsed);
  t.mock.method(Atomics, 'wait', (state, index, value, remaining) => {
    if (!stall) return wait(state, index, value, remaining);
    elapsed += remaining;
    return 'timed-out';
  });
  for (const problem of ['replay', 'wait', 'exit', 'truncated', 'oversize']) {
    if (problem === 'replay') {
      const previousMail = 'Subject: Previous synthetic notice';
      assert.equal(send(previousMail), previousMail);
    }
    stall = problem === 'wait'; // 이미 기동된 Python이 응답하지 않는 경우에만 시계를 앞당긴다.
    assert.throws(() => send(problem), runtimeError);
    stall = false;
    const next = send('session');
    assert.match(next, /^[0-9a-f]{32}$/);
    assert.notEqual(next, session);
    session = next;
  }
});

test('단건과 여러 건 모두 Python 기동과 응답이 한 요청의 시간 한도를 나눠 쓴다', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'notice-decoder-budget-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const script = path.join(dir, 'wait.py');
  fs.writeFileSync(script, "import sys\nsys.stdout.buffer.write(b'R')\nsys.stdout.buffer.flush()\nsys.stdin.buffer.read()\n");

  const timeoutMs = 30_000, startupMs = 400;
  let now = 0, startupCharged = false, postedAt = null;
  const responseWaits = [];
  t.mock.method(performance, 'now', () => now);
  const load = Atomics.load;
  t.mock.method(Atomics, 'load', (state, index) => {
    // 준비 메시지를 확인하기 직전. 메시지가 먼저 도착해서 wait을 건너뛰어도 기동 비용은 든다.
    if (!startupCharged && postedAt === null) {
      now += startupMs;
      startupCharged = true;
    }
    return load(state, index);
  });
  const post = MessagePort.prototype.postMessage;
  t.mock.method(MessagePort.prototype, 'postMessage', function (message, ...args) {
    if (message?.input instanceof Uint8Array) postedAt = now;
    return post.call(this, message, ...args);
  });
  const wait = Atomics.wait;
  t.mock.method(Atomics, 'wait', (state, index, value, remaining) => {
    if (postedAt === null) {
      const result = wait(state, index, value, Math.min(remaining, timeoutMs));
      if (result === 'timed-out') now += remaining;
      return result;
    }
    responseWaits.push(remaining);
    now += remaining;
    return 'timed-out';
  });

  for (const count of [1, 3]) {
    const startedAt = now;
    startupCharged = false;
    postedAt = null;
    responseWaits.length = 0;
    const client = createDecoder({ maxMail: 1024, maxOutput: 1024, decoder: script, timeoutMs });
    try {
      assert.throws(() => client.read(Buffer.from('wait'), count, 32), { code: 'MAIL_RUNTIME' });
      assert.equal(postedAt, startedAt + startupMs, '기동 시간이 지난 뒤 실제로 준비된 Python에 요청해야 한다.');
      assert.deepEqual(responseWaits, [count * timeoutMs - startupMs]);
    } finally { client.close(); }
  }
});
