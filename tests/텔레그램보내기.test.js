'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const 텔레그램 = require('../tools/lib/텔레그램보내기.js');

function 임시설정만들기(내용) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-tg-env-'));
  const file = path.join(dir, 'telegram.env');
  fs.writeFileSync(file, 내용, 'utf8');
  return { dir, file, 지우기: () => fs.rmSync(dir, { recursive: true, force: true }) };
}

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
