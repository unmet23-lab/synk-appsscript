'use strict';
// 서버준비 스크립트(tools/자동화서버/서버준비.sh)가 까는 디스크 자동 정리가 current나 previous 고리를 물린 컨테이너가 있으면 릴리스 정리를 건너뛰는지 본다.
// 12-19 한 파일에 있던 시험을 글자 그대로 옮겼다. 나눈 까닭과 자리는 tests/lib/자동화서버판.cjs 머리에 있다.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { gitBash, 정리판, 릴리스, 작업방 } = require('./lib/자동화서버정리판.cjs');

// ---------- 디스크 자동 정리(12-10) ----------

test('12-10 r2 GA3: current 말고 /opt/synk의 다른 고리(previous)를 물린 컨테이너가 있어도 릴리스 정리를 멈춘다', { skip: !gitBash() && 'bash 없음' }, (t) => {
  for (const [src, 남음] of [['/opt/synk/previous', 7], ['/opt/synk/previous/app', 7], ['/opt/synk/previous-notes', 6]]) {
    const w = 정리판(t);
    for (let i = 0; i < 7; i += 1) w.폴더(`${릴리스}/r${i}`, i + 1);
    for (let i = 0; i < 12; i += 1) w.폴더(`${작업방}/j${i}`, i + 1);
    fs.symlinkSync(path.join(w.d, 릴리스, 'r6'), path.join(w.d, 'opt/synk/previous'), 'junction');
    w.컨테이너('app', { image: 'app:1', running: false, mounts: [['/app', src]] });
    w.돌림();
    assert.deepEqual([w.남은(릴리스).length, w.남은(작업방).length], [남음, 10], src);
    assert.ok(w.남은(릴리스).includes('r6'), 'previous가 가리키는 r6은 늘 남는다');
  }
});

test('GA2: current 고리를 물린 컨테이너가 있으면(멈춘 것도) 릴리스 정리를 건너뛰고, 작업 폴더는 정리한다', { skip: !gitBash() && 'bash 없음' }, (t) => {
  for (const [src, running, 남음] of [['/opt/synk/current', true, 7], ['/opt/synk/current/', false, 7], ['/opt/synk/current/app', true, 7], ['/opt/synk/current-notes', true, 5]]) {
    const w = 정리판(t);
    for (let i = 0; i < 7; i += 1) w.폴더(`${릴리스}/r${i}`, i + 1);
    for (let i = 0; i < 12; i += 1) w.폴더(`${작업방}/j${i}`, i + 1);
    fs.symlinkSync(path.join(w.d, 릴리스, 'r0'), path.join(w.d, 'opt/synk/current'), 'junction');
    w.컨테이너('app', { image: 'app:1', running, mounts: [['/app', src]] });
    w.돌림();
    assert.deepEqual([w.남은(릴리스).length, w.남은(작업방).length], [남음, 10], src);
  }
});
