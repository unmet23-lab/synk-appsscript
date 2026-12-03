'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const 회사시험 = require('../tools/일꾼회사시험.js');

test('도커명령짓기는 네트워크 차단·읽기전용·환경변수 격리·동시성·PID상한·시험제한 계약을 준수한다', () => {
  const args = 회사시험.도커명령짓기({
    후보경로: '/home/runner/job/candidate',
    부모경로: '/home/runner/job/parent',
    동시: 16,
    컨테이너명: 'synk-cqa-test1',
    시험당제한초: 90,
    시험목록: ['docs/a.test.mjs', 'tools/b.test.js'],
  });
  assert.ok(args.includes('--network=none'));
  assert.ok(args.includes('--read-only'));
  assert.ok(args.includes('--name'));
  assert.ok(args.includes('synk-cqa-test1'));
  assert.ok(args.includes('--cpus=16'));
  assert.ok(args.includes('--memory=16g'));
  assert.ok(args.includes('--pids-limit=4096'));
  assert.ok(args.includes('--test-concurrency=16'));
  assert.ok(args.includes('--test-timeout=90000'));
  assert.ok(args.includes('--'));
  assert.ok(args.includes('NODE_ENV=test'));
  assert.ok(args.includes('MESSENGER_DATA_DIR'));
  assert.ok(args.includes('node:24-bookworm-slim'));
  assert.ok(args.includes('docs/a.test.mjs'));
});

test('시험경로검증은 경로 순회·절대 경로·선행 대시 옵션 인젝션을 거절한다', () => {
  assert.equal(회사시험.시험경로검증('tools/company-messenger/tests/a.test.mjs'), 'tools/company-messenger/tests/a.test.mjs');
  assert.throws(() => 회사시험.시험경로검증('../evil.js'), /허용되지 않는/);
  assert.throws(() => 회사시험.시험경로검증('/etc/passwd'), /허용되지 않는/);
  assert.throws(() => 회사시험.시험경로검증('--test-only'), /허용되지 않는/);
  assert.throws(() => 회사시험.시험경로검증('-e'), /허용되지 않는/);
  assert.throws(() => 회사시험.시험경로검증('a.js; rm -rf /'), /허용되지 않는/);
});

test('TAP파싱은 tests/pass/fail/cancelled/skipped 숫자와 실패 목록을 정확히 추출한다', () => {
  const tap = [
    'TAP version 13',
    'ok 1 - auth works',
    'not ok 2 - broken route',
    '# tests 5414',
    '# pass 5413',
    '# fail 1',
    '# cancelled 0',
    '# skipped 0',
    '# todo 0',
  ].join('\n');
  const { counts, failingFiles } = 회사시험.TAP파싱(tap);
  assert.deepEqual(counts, { tests: 5414, pass: 5413, fail: 1, cancelled: 0, skipped: 0, todo: 0 });
  assert.deepEqual(failingFiles, ['broken route']);
});

test('인자파싱과 기본전송제외는 저장소·후보 모드, 동시성 범위, 운영 데이터 차단을 검증한다', () => {
  const r = 회사시험.인자파싱(['--저장소', '--동시', '12']);
  assert.equal(r.저장소, true);
  assert.equal(r.동시, 12);
  assert.throws(() => 회사시험.인자파싱([]), /--저장소 또는 --후보/);
  assert.throws(() => 회사시험.인자파싱(['--저장소', '--동시', '0']), /1~32/);
  assert.ok(회사시험.기본전송제외.includes('--exclude=.env'));
  assert.ok(회사시험.기본전송제외.includes('--exclude=*.sqlite'));
  assert.ok(회사시험.기본전송제외.includes('--exclude=*.key'));
  assert.ok(회사시험.기본전송제외.includes('--exclude=./data'));
});

test('후보화이트리스트판별은 release-manifest.json 화이트리스트와 미검증 디렉터리를 정확히 구분한다', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-cqa-wl-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.writeFileSync(path.join(dir, 'app.mjs'), 'export const x = 1;');
  fs.writeFileSync(path.join(dir, 'prod-dump.json'), '{"secret":true}');

  const unverified = 회사시험.후보화이트리스트판별(dir);
  assert.equal(unverified.mode, 'directory-unverified');
  assert.equal(unverified.verifiedNoProdData, false);

  fs.writeFileSync(path.join(dir, 'release-manifest.json'), JSON.stringify({ files: [{ path: 'app.mjs' }] }));
  const manifest = 회사시험.후보화이트리스트판별(dir);
  assert.equal(manifest.mode, 'manifest');
  assert.equal(manifest.verifiedNoProdData, true);
  assert.ok(manifest.files.includes('app.mjs'));
  assert.ok(!manifest.files.includes('prod-dump.json'));
});
