'use strict';
// 일꾼 서버 31일 상시 유지(12-07): 상시유지.until이 살아 있는 동안만 쉬면 끄기를 건너뛰고, 만료되면 저절로 예전 30분 쉬면 끄기로 돌아간다.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { 윈도우, 배시돌기, 배시환경, 가짜flock, 길더하기, 방, 쓰기, 있음, 끝까지 } = require('./lib/원격오푸스워커_무대.js');
const 일꾼서버 = require('../tools/일꾼서버.js');

const 기준초 = Math.floor(Date.parse('2026-12-07T12:00:00+09:00') / 1000);

test('상시유지초계산은 그 날 23:59:59 KST의 epoch 초를 내고, 지난 날짜 · 없는 날짜 · 꼴 틀림 · 너무 먼 날짜를 거부한다', () => {
  const 초 = 일꾼서버.상시유지초계산('2027-01-06', 기준초);
  assert.equal(초, Math.floor(Date.parse('2027-01-06T23:59:59+09:00') / 1000));
  assert.equal(new Date(초 * 1000).toISOString(), '2027-01-06T14:59:59.000Z');
  // 오늘도 23:59:59 전이면 받는다.
  assert.equal(일꾼서버.상시유지초계산('2026-12-07', 기준초), Math.floor(Date.parse('2026-12-07T23:59:59+09:00') / 1000));
  assert.throws(() => 일꾼서버.상시유지초계산('2026-12-06', 기준초), /지난 날짜/);
  assert.throws(() => 일꾼서버.상시유지초계산('2027-02-30', 기준초), /없는 날짜/);
  assert.throws(() => 일꾼서버.상시유지초계산('2027-1-6', 기준초), /YYYY-MM-DD/);
  assert.throws(() => 일꾼서버.상시유지초계산('2027-01-06; rm -rf /', 기준초), /YYYY-MM-DD/);
  assert.throws(() => 일꾼서버.상시유지초계산('', 기준초), /YYYY-MM-DD/);
  assert.throws(() => 일꾼서버.상시유지초계산('2072-01-06', 기준초), /92일 안쪽/);
});

test('상시유지판정은 쉬면끄기의 keep_alive와 같은 규칙으로 켜짐 · 만료 · 잘못된 값을 가른다', () => {
  const 만료 = 일꾼서버.상시유지초계산('2027-01-06', 기준초);
  const 켜짐 = 일꾼서버.상시유지판정(`${만료}\n`, 기준초);
  assert.equal(켜짐.켜짐, true);
  assert.equal(켜짐.만료초, 만료);
  assert.equal(켜짐.만료KST, '2027-01-06 23:59:59 KST');
  assert.match(일꾼서버.상시유지요약(켜짐), /켜짐 — 2027-01-06 23:59:59 KST까지\(30일 11시간 남음\)/);
  const 끝남 = 일꾼서버.상시유지판정(만료, 만료);
  assert.equal(끝남.켜짐, false, '만료 시각 그 순간부터는 꺼짐이어야 한다(-lt)');
  assert.equal(끝남.까닭, '만료됨');
  assert.match(일꾼서버.상시유지요약(끝남), /꺼짐\(2027-01-06 23:59:59 KST에 만료/);
  for (const 값 of [null, undefined, '', '  ']) assert.equal(일꾼서버.상시유지판정(값, 기준초).켜짐, false);
  for (const 값 of ['abc', '-5', '1.5', '1234567890123', '17e8']) {
    const r = 일꾼서버.상시유지판정(값, 기준초);
    assert.equal(r.켜짐, false, 값);
    assert.match(r.까닭, /숫자가 아닌 값/);
  }
});

test('상시 유지 쓰기 명령은 숫자 epoch만 받아 root 것 644 임시 파일에 쓴 뒤 mv로 원자 교체한다', () => {
  const c = 일꾼서버.상시유지쓰기명령(1799254799);
  assert.match(c, /^sudo -n sh -c '/);
  assert.ok(c.includes('mktemp /opt/synk-worker/.상시유지.XXXXXX'));
  assert.ok(c.includes('printf "%s\\n" 1799254799 > "$t"'));
  assert.ok(c.includes('chown root:root "$t"; chmod 644 "$t"; mv -fT "$t" /opt/synk-worker/상시유지.until'));
  for (const 나쁜 of ['1; rm -rf /', -1, 0, 1.5, 12345678901234, NaN]) assert.throws(() => 일꾼서버.상시유지쓰기명령(나쁜), /올바르지 않다/);
  assert.equal(일꾼서버.상시유지지우기명령(), 'sudo -n rm -f /opt/synk-worker/상시유지.until && echo 지움');
  assert.match(일꾼서버.상시유지읽기명령(), /\[ ! -L \/opt\/synk-worker\/상시유지\.until \]/);
  assert.equal(일꾼서버.상시유지파일, '/opt/synk-worker/상시유지.until');
});

test('시작스크립트: 상시 유지 판정은 끄기 조건에만 들어가고 로그인 정리(wipe_auth · wipe_slots)는 그 앞에서 늘 돈다 · Blender · Rust 준비 마커', () => {
  const s = 일꾼서버.시작스크립트;
  const 본 = /쉬면끄기\.sh <<'SH'\n([^]*?)\nSH\n/.exec(s)[1];
  const 정리 = 본.indexOf('\nwipe_auth\nwipe_slots\n');
  const 판정 = 본.indexOf('keep_alive() {');
  const 조건 = 본.indexOf('&& ! any_session && ! keep_alive; then');
  assert.ok(정리 > 0 && 판정 > 정리 && 조건 > 판정, '로그인 정리 → keep_alive 정의 → 끄기 조건 순서가 아니다');
  assert.ok(본.includes('[ -f "$k" ] && [ ! -L "$k" ] || return 1'));
  assert.ok(본.includes('[ "$(stat -c %u "$k" 2>/dev/null)" = 0 ] || return 1'));
  assert.ok(본.includes('[ "$(date +%s)" -lt "$u" ]'));
  assert.match(s, /준비_블렌더\.txt/);
  assert.match(s, /\/opt\/synk-worker\/blender/);
  assert.match(s, /blender-\$bv-linux-x64\.tar\.xz/);
  assert.match(s, /apt-get install -y blender/);
  assert.match(s, /준비_러스트\.txt/);
  assert.ok(s.includes(`--default-toolchain ${일꾼서버.러스트판}`));
  assert.equal(일꾼서버.블렌더판.split('.').slice(0, 2).join('.'), '5.2');
  assert.match(s, /exit \$rc\n$/);
  const r = 배시돌기(['-n', '-s'], { input: s });
  assert.equal(r.status, 0, r.stderr);
});

test('쉬면끄기.sh를 실제로 돌리면: 살아 있는 상시 유지는 끄지 않되 로그인은 지우고, 만료 · 숫자 아님 · root 아님 · 없음이면 예전대로 끈다', 끝까지, (t) => {
  const 집 = 방(t, 'keep-alive');
  const 빈 = path.join(집, 'bin');
  fs.mkdirSync(빈);
  if (윈도우) fs.writeFileSync(path.join(빈, 'flock'), 가짜flock);
  const env = 배시환경(길더하기(process.env, 빈));
  const 길 = 배시돌기(['-c', 'cd "$1" && pwd -P', '-', 집.replaceAll('\\', '/')], { env }).stdout.trim();
  assert.ok(길);
  const 본 = /쉬면끄기\.sh <<'SH'\n([^]*?)\nSH\n/.exec(일꾼서버.시작스크립트)[1];
  const 글 = 본.replaceAll('/opt/synk-worker', 길).replaceAll('/dev/shm/synk-claude-auth', `${길}/ram`).replaceAll('/dev/shm/synk-claude-slots-auth', `${길}/ram-slots`);
  const 지금 = Math.floor(Date.now() / 1000);
  const 돌기 = (uid = 0) => {
    // 로그인 자리에 남은 것을 매번 다시 깐다 — 상시 유지 중에도 지워져야 한다.
    쓰기(집, 'ram/c-1-1/x', 'x');
    쓰기(집, '마지막일.txt', String(지금 - 9999));
    const 앞 = [`id() { [ "$1" = -u ]; }`, 'pgrep() { return 1; }', 'chown() { :; }', 'pkill() { :; }',
      `stat() { echo ${uid}; }`, 'shutdown() { echo "@@OFF"; }', ''].join('\n');
    return 배시돌기(['-s'], { input: `${앞}${글}\n`, env });
  };
  const 유지 = path.join(집, '상시유지.until');
  // ① 없음 → 끈다
  let r = 돌기();
  assert.equal(r.stdout.trim(), '@@OFF', r.stderr);
  // ② 살아 있는 상시 유지(31일 뒤) → 끄지 않지만 로그인은 지운다
  fs.writeFileSync(유지, `${지금 + 31 * 86400}\n`);
  r = 돌기();
  assert.equal(r.stdout.trim(), '', `상시 유지 중인데 껐다: ${r.stderr}`);
  assert.ok(!있음(집, 'ram/c-1-1'), '상시 유지 중에도 RAM 로그인은 지워져야 한다');
  // ③ root 것이 아니면 믿지 않는다 → 끈다
  r = 돌기(1000);
  assert.equal(r.stdout.trim(), '@@OFF', r.stderr);
  // ④ 만료(2027-01-07 00:00 KST가 지난 것과 같은 경우) → 끈다
  fs.writeFileSync(유지, `${지금 - 1}\n`);
  r = 돌기();
  assert.equal(r.stdout.trim(), '@@OFF', r.stderr);
  // ⑤ 숫자가 아니거나 너무 긴 값 → 끈다
  for (const 값 of ['2027-01-07\n', '99999999999999\n', '$(echo 9999999999)\n', '']) {
    fs.writeFileSync(유지, 값);
    r = 돌기();
    assert.equal(r.stdout.trim(), '@@OFF', `${JSON.stringify(값)}: ${r.stderr}`);
  }
  // ⑥ 폴더 자리(일반 파일 아님) → 끈다
  fs.rmSync(유지, { force: true });
  fs.mkdirSync(유지);
  r = 돌기();
  assert.equal(r.stdout.trim(), '@@OFF', r.stderr);
});
