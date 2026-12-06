'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const 일꾼서버 = require('../tools/일꾼서버.js');

test('일꾼서버 기본 사양이 32코어 c2d-highcpu-32와 200GB 디스크로 확장됐다', () => {
  assert.equal(일꾼서버.머신, 'c2d-highcpu-32');
  assert.deepEqual(일꾼서버.머신후보, ['c2d-highcpu-32', 'c2d-highcpu-16', 'n2d-highcpu-16']);
  assert.equal(일꾼서버.디스크GB, 200);
  assert.equal(일꾼서버.서버이름, 'synk-worker-1');
});

test('시작스크립트에 자동 종료 타이머, Chromium, Docker, 다국어 폰트, 디스크 확장과 별도 렌더·도커 마커가 포함된다', () => {
  const s = 일꾼서버.시작스크립트;
  assert.match(s, /synk-idle-stop\.timer/);
  assert.match(s, /준비_렌더도커\.txt/);
  assert.match(s, /\bchromium\b/);
  assert.match(s, /\bdocker\.io\b/);
  assert.match(s, /\bfonts-noto-cjk\b/);
  assert.match(s, /\bfonts-noto-extra\b/);
  assert.match(s, /\{ growpart \/dev\/sda 1 \|\| true; \}/);
  assert.match(s, /\{ resize2fs \/dev\/sda1 \|\| true; \}/);
  assert.match(s, /\brsync\b/);
});

test('머신검증은 허용된 패밀리·코어만 통과시키고 위험하거나 비정상 입력을 거부한다', () => {
  assert.equal(일꾼서버.머신검증('c2d-highcpu-32'), 'c2d-highcpu-32');
  assert.equal(일꾼서버.머신검증('e2-standard-4'), 'e2-standard-4');
  assert.throws(() => 일꾼서버.머신검증('a2-highgpu-8g'), /허용하지 않는 머신/);
  assert.throws(() => 일꾼서버.머신검증('c2d-highcpu-32; rm -rf /'), /허용하지 않는 머신/);
  assert.throws(() => 일꾼서버.머신검증(''), /허용하지 않는 머신/);
});
