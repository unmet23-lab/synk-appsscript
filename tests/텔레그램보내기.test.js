'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const fs = require('node:fs');
const https = require('node:https');
const os = require('node:os');
const path = require('node:path');
const { PassThrough } = require('node:stream');

const 텔레그램 = require('../tools/lib/텔레그램보내기.js');

function 임시설정만들기(내용) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-tg-env-'));
  const file = path.join(dir, 'telegram.env');
  fs.writeFileSync(file, 내용, 'utf8');
  return { dir, file, 지우기: () => fs.rmSync(dir, { recursive: true, force: true }) };
}

const 모의환경 = {
  SYNK_TELEGRAM_BOT_TOKEN: `123456:${'T'.repeat(32)}`,
  SYNK_TELEGRAM_ALLOWED_USERS: '12345',
};

function HTTPS모의(t, 처리) {
  const 요청 = t.mock.method(https, 'request', (url, options, callback) => {
    const req = new EventEmitter();
    req.destroy = t.mock.fn();
    req.end = t.mock.fn(() => {
      const 응답 = (statusCode, headers = {}) => {
        const res = Object.assign(new PassThrough(), { statusCode, headers });
        callback(res);
        return res;
      };
      처리(req, 응답);
    });
    return req;
  });
  return 요청.mock;
}

test('기본 전송은 IPv4 HTTPS POST로 한글 본문의 바이트 길이를 보내고 메시지 번호를 돌려준다', async (t) => {
  const 요청 = HTTPS모의(t, (_, 응답) => {
    응답(200).end(JSON.stringify({ ok: true, result: { message_id: 98765 } }));
  });
  const 결과 = await 텔레그램.보내기('12345', '한글 본문', { env: 모의환경, silent: true });
  assert.deepEqual(결과, { ok: true, message_id: '98765', note: '' });
  assert.equal(요청.callCount(), 1);
  const { arguments: [url, options], result: req } = 요청.calls[0];
  assert.equal(String(url), `https://api.telegram.org/bot${모의환경.SYNK_TELEGRAM_BOT_TOKEN}/sendMessage`);
  assert.equal(options.method, 'POST');
  assert.equal(options.family, 4);
  const [payload] = req.end.mock.calls[0].arguments;
  assert.equal(options.headers['Content-Type'], 'application/json');
  assert.equal(options.headers['Content-Length'], Buffer.byteLength(payload));
  assert.deepEqual(JSON.parse(payload), {
    chat_id: '12345', text: '한글 본문', disable_notification: true, disable_web_page_preview: true,
  });
});

test('기본 전송은 302 응답 본문을 기다리거나 새 주소로 따라가지 않는다', async (t) => {
  const 요청 = HTTPS모의(t, (_, 응답) => {
    응답(302, { location: 'https://example.invalid/' });
  });
  const 결과 = await 텔레그램.보내기('12345', '알림', { env: 모의환경, timeout: 500 });
  assert.deepEqual(결과, { ok: false, error: '리다이렉트 거부(HTTP 302)' });
  assert.equal(요청.callCount(), 1);
  assert.equal(요청.calls[0].result.destroy.mock.callCount(), 1);
});

test('기본 전송은 응답 도중 시간 제한을 넘기면 요청을 중단한다', async (t) => {
  const 요청 = HTTPS모의(t, (_, 응답) => 응답(200).write('{"ok":'));
  const 결과 = await 텔레그램.보내기('12345', '알림', { env: 모의환경, timeout: 10 });
  assert.deepEqual(결과, { ok: false, error: '전송 시간 초과(10ms)' });
  assert.equal(요청.calls[0].result.destroy.mock.callCount(), 1);
});

test('기본 전송은 네트워크 오류에 섞인 봇 토큰을 가린다', async (t) => {
  HTTPS모의(t, (req) => {
    req.emit('error', new Error(`연결 실패 /bot${모의환경.SYNK_TELEGRAM_BOT_TOKEN}/sendMessage`));
  });
  const 결과 = await 텔레그램.보내기('12345', '알림', { env: 모의환경 });
  assert.deepEqual(결과, { ok: false, error: '연결 실패 /bot[숨김]/sendMessage' });
});

test('기본 전송은 응답을 여러 번에 나눠 받아도 합계가 1 MiB를 넘으면 중단한다', async (t) => {
  const 요청 = HTTPS모의(t, (_, 응답) => {
    const res = 응답(200);
    res.write(Buffer.alloc(1024 * 1024));
    res.end('x');
  });
  const 결과 = await 텔레그램.보내기('12345', '알림', { env: 모의환경 });
  assert.deepEqual(결과, { ok: false, error: '텔레그램 응답 크기 초과(1 MiB)' });
  assert.equal(요청.calls[0].result.destroy.mock.callCount(), 1);
});

test('기본 전송은 HTTP 오류와 API 거절, 메시지 번호 누락, 잘못된 JSON을 기존 형식으로 반환한다', async (t) => {
  const 사례 = [
    [503, '{"ok":true,"result":{"message_id":1}}', 'HTTP 503'],
    [200, JSON.stringify({ ok: false, description: `거절 ${모의환경.SYNK_TELEGRAM_BOT_TOKEN}` }), '거절 [숨김]'],
    [200, '{"ok":true}', 'HTTP 200'],
    [502, 'Bad Gateway', 'HTTP 502'],
  ];
  let i = 0;
  HTTPS모의(t, (_, 응답) => {
    const [status, body] = 사례[i++];
    응답(status).end(body);
  });
  for (const [, , error] of 사례) {
    assert.deepEqual(await 텔레그램.보내기('12345', '알림', { env: 모의환경 }), { ok: false, error });
  }
});

test('성공 및 무음 옵션 전달: 허용된 대상에게 sendMessage 호출', async () => {
  const cfg = 임시설정만들기('TELEGRAM_BOT_TOKEN="123456:ABCDEFGHIJKLMNOPQRSTUVWXYZ1234"\nTELEGRAM_ALLOWED_USERS=6017495834\n');
  const calls = [];
  const fetchImpl = async (url, opts) => {
    calls.push({ url, opts, body: JSON.parse(opts.body) });
    return {
      ok: true,
      status: 200,
      async json() { return { ok: true, result: { message_id: 98765 } }; },
    };
  };
  try {
    const r1 = await 텔레그램.보내기('telegram:6017495834', '테스트 본문', {
      silent: true,
      fetchImpl,
      env: { SYNK_TELEGRAM_ENV: cfg.file },
    });
    assert.deepEqual(r1, { ok: true, message_id: '98765', note: '' });
    assert.equal(calls.length, 1);
    assert.match(calls[0].url, /\/bot123456:ABCDEFGHIJKLMNOPQRSTUVWXYZ1234\/sendMessage$/);
    assert.equal(calls[0].body.chat_id, '6017495834');
    assert.equal(calls[0].body.text, '테스트 본문');
    assert.equal(calls[0].body.disable_notification, true);
    assert.equal(calls[0].body.disable_web_page_preview, true);

    const r2 = await 텔레그램.보내기('6017495834', 'MEDIA:/a.png [[as_document]][[audio_as_voice]] 끝', {
      silent: false,
      fetchImpl,
      env: { SYNK_TELEGRAM_ENV: cfg.file },
    });
    assert.equal(r2.ok, true);
    assert.equal(calls[1].body.disable_notification, false);
    assert.doesNotMatch(calls[1].body.text, /MEDIA:|\[\[as_document\]\]|\[\[audio_as_voice\]\]/i);
  } finally {
    cfg.지우기();
  }
});

test('비허용 대상 또는 잘못된 형식은 네트워크 전 not-started로 거절한다', async () => {
  const cfg = 임시설정만들기('TELEGRAM_BOT_TOKEN=123456:ABCDEFGHIJKLMNOPQRSTUVWXYZ1234\nTELEGRAM_ALLOWED_USERS=6017495834\n');
  let called = false;
  const fetchImpl = async () => { called = true; throw new Error('must not call'); };
  try {
    const r1 = await 텔레그램.보내기('telegram:999999999', '안녕', { fetchImpl, env: { SYNK_TELEGRAM_ENV: cfg.file } });
    assert.equal(r1.ok, false);
    assert.equal(r1.delivery, 'not-started');
    assert.equal(called, false);

    const r2 = await 텔레그램.보내기('telegram:abc', '안녕', { fetchImpl, env: { SYNK_TELEGRAM_ENV: cfg.file } });
    assert.equal(r2.ok, false);
    assert.equal(r2.delivery, 'not-started');
    assert.equal(called, false);
  } finally {
    cfg.지우기();
  }
});

test('토큰 누락 시 not-started 반환', async () => {
  const cfg = 임시설정만들기('TELEGRAM_ALLOWED_USERS=6017495834\n');
  let called = false;
  const fetchImpl = async () => { called = true; throw new Error('must not call'); };
  try {
    const r = await 텔레그램.보내기('telegram:6017495834', '안녕', { fetchImpl, env: { SYNK_TELEGRAM_ENV: cfg.file } });
    assert.equal(r.ok, false);
    assert.equal(r.delivery, 'not-started');
    assert.equal(called, false);
  } finally {
    cfg.지우기();
  }
});

test('네트워크 타임아웃·예외 시 delivery가 not-started로 분류되지 않는다(중복 방지)', async () => {
  const cfg = 임시설정만들기('TELEGRAM_BOT_TOKEN=123456:ABCDEFGHIJKLMNOPQRSTUVWXYZ1234\nTELEGRAM_ALLOWED_USERS=6017495834\n');
  const fetchImpl = async () => {
    const e = new Error('The operation was aborted due to timeout');
    e.name = 'TimeoutError';
    throw e;
  };
  try {
    const r = await 텔레그램.보내기('telegram:6017495834', '안녕', { timeout: 500, fetchImpl, env: { SYNK_TELEGRAM_ENV: cfg.file } });
    assert.equal(r.ok, false);
    assert.equal(r.delivery, undefined);
    assert.match(r.error, /시간 초과/);
  } finally {
    cfg.지우기();
  }
});

test('동기 래퍼: 토큰 없으면 즉시 not-started, 허용 대상 검증 포함', () => {
  const cfg = 임시설정만들기('TELEGRAM_ALLOWED_USERS=6017495834\n');
  try {
    const r = 텔레그램.보내기동기('telegram:6017495834', '안녕', { env: { SYNK_TELEGRAM_ENV: cfg.file } });
    assert.equal(r.ok, false);
    assert.equal(r.delivery, 'not-started');
  } finally {
    cfg.지우기();
  }
});
