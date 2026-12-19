'use strict';
// 서버준비 스크립트(tools/자동화서버/서버준비.sh)가 까는 디스크 자동 정리가 최신 릴리스와 작업 폴더를 남기고, 마운트 지점과 고리는 건너뛰며, 지우기 직전에 다시 확인하는지 본다.
// 12-19 한 파일에 있던 시험을 글자 그대로 옮겼다. 나눈 까닭과 자리는 tests/lib/자동화서버판.cjs 머리에 있다.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { gitBash, 정리판, 릴리스, 작업방 } = require('./lib/자동화서버정리판.cjs');

// ---------- 디스크 자동 정리(12-10) ----------

test('디스크 정리: 최신 5개 · 최신 10개와 쓰는 폴더는 남기고 나머지만 지운다(GA1 · A2)', { skip: !gitBash() && 'bash 없음' }, (t) => {
  const w = 정리판(t);
  for (let i = 0; i < 12; i += 1) w.폴더(`${릴리스}/r${i}`, i + 1);
  for (let i = 0; i < 14; i += 1) w.폴더(`${작업방}/j${i}`, i + 1);
  w.폴더(`${릴리스}/.r99-light-tmp`, 40);
  w.컨테이너('prod', { running: true, network: 'host', args: ['node', 'server.js'], mounts: [['/app', '/opt/synk/releases/r9/server'], ['/job', '/opt/synk/ha-maintenance/light/j12/', 'bind', true]] });
  w.컨테이너('stopped', { image: 'postgres:16', mounts: [['/x', '/opt/synk/releases/r10/'], ['/vol', '!/var/lib/docker/volumes/a/_data', 'volume', true], ['/j', '/opt/synk/ha-maintenance/light/j13']] });
  fs.symlinkSync(path.join(w.d, 릴리스, 'r11'), path.join(w.d, 'opt/synk/current'), 'junction');
  w.돌림();
  assert.deepEqual(w.지운컨테이너(), []);
  assert.deepEqual(w.남은(릴리스), ['.r99-light-tmp', 'r0', 'r1', 'r10', 'r11', 'r2', 'r3', 'r4', 'r9'], '최신 5개 + 물린 것 + current');
  assert.deepEqual(w.남은(작업방), [...Array.from({ length: 10 }, (_, i) => `j${i}`), 'j12', 'j13'].sort(), '최신 10개 + 물린 것');
  assert.match(w.부른(), /journalctl --vacuum-size=150M\n/);
  assert.match(w.부른(), /apt-get clean -qq\n/);
});

test('디스크 정리: 마운트 지점과 고리는 chmod · rm 없이 건너뛰고, 폴더마다 지우기 직전에 다시 확인한다(GA3 · GA5)', { skip: !gitBash() && 'bash 없음' }, (t) => {
  const 판 = () => { const w = 정리판(t); for (let i = 0; i < 9; i += 1) w.폴더(`${릴리스}/r${i}`, i + 1); return w; };
  // r5 자체와 r6 아래가 마운트 지점. r7은 이름 앞부분만 같은 r7x가 마운트 지점이라 지운다
  const 물림 = 판();
  물림.둠('proc/self/mountinfo', [`22 1 8:1 / / rw - ext4 /dev/sda1 rw`, ...['r5', 'r6/sub', 'r7x'].map((x, i) => `${30 + i} 22 8:1 /src ${물림.R}/${릴리스}/${x} rw shared:1 - ext4 /dev/sda1 rw`)].join('\n') + '\n');
  fs.writeFileSync(path.join(물림.d, 'bin/chmod'), `#!/bin/bash\necho "chmod $*" >> '${물림.R}/calls.log'\n`, { mode: 0o755 });
  물림.돌림();
  assert.deepEqual(물림.남은(릴리스), ['r0', 'r1', 'r2', 'r3', 'r4', 'r5', 'r6']);
  // r3 GA11: chmod는 원래 자리가 아니라 숨은 이름으로 옮긴 자리에만 한다
  assert.deepEqual(물림.부른().match(/^chmod -R .*$/gm).map((x) => /\/\.gc-removing-(r\d)-\d+$/.exec(x)[1]), ['r7', 'r8'], '마운트 지점에는 chmod도 하지 않는다');
  // r3 GA1: 호스트가 r7을 /srv/review로 바인드 마운트했으면(4번째 칸이 r7) 원본 r7도 남긴다. 아래만 물린 r8/sub도 같다
  const 원본물림 = 판();
  원본물림.둠('proc/self/mountinfo', [`22 1 8:1 / / rw - ext4 /dev/sda1 rw`, `40 22 8:1 ${원본물림.R}/${릴리스}/r7 /srv/review rw shared:1 - ext4 /dev/sda1 rw`, `41 22 8:1 ${원본물림.R}/${릴리스}/r8/sub /srv/sub rw - ext4 /dev/sda1 rw`, `42 22 8:1 ${원본물림.R}/${릴리스}/r6x /srv/x rw - ext4 /dev/sda1 rw`].join('\n') + '\n');
  fs.writeFileSync(path.join(원본물림.d, 'bin/chmod'), `#!/bin/bash\necho "chmod $*" >> '${원본물림.R}/calls.log'\n`, { mode: 0o755 });
  원본물림.돌림();
  assert.deepEqual(원본물림.남은(릴리스), ['r0', 'r1', 'r2', 'r3', 'r4', 'r7', 'r8'], '바인드 원본은 지우지 않고, 이름 앞부분만 같은 r6은 지운다');
  assert.doesNotMatch(원본물림.부른(), /^chmod .*-(r7|r8)-\d+$/m, '바인드 원본에는 chmod도 하지 않는다');
  assert.ok(fs.existsSync(path.join(원본물림.d, 릴리스, 'r7/sub/f.txt')));
  const 못읽음 = 판();
  못읽음.치움('proc/self/mountinfo');
  못읽음.돌림();
  assert.equal(못읽음.남은(릴리스).length, 9, '마운트 표를 읽지 못하면 지우지 않는다');
  // 첫 폴더(r5)를 지운 뒤 상황이 바뀐다
  const 사이 = (글) => { const w = 판(); w.둠('on-log', `case "$*" in *옛*r5) ${글(w)} ;; esac\n`); w.돌림(); return w.남은(릴리스).filter((x) => x > 'r4'); };
  assert.deepEqual(사이((w) => `echo 'synk-light-swap-a.service loaded active running x' > '${w.R}/units'`), ['r6', 'r7', 'r8'], '배포가 시작되면 멈춘다');
  assert.deepEqual(사이((w) => `: > '${w.R}/install-locked'`), ['r6', 'r7', 'r8'], '설치가 시작되면 멈춘다');
  assert.deepEqual(사이((w) => `echo 'x:1|true' > '${w.R}/c/new.info'; echo 'bind false /app ${w.R}/${릴리스}/r7' > '${w.R}/c/new.mounts'`), ['r7'], '새로 물린 폴더는 남긴다');
  assert.deepEqual(사이((w) => `echo 'x:1|true' > '${w.R}/c/new.info'; echo 'bind false /app ${w.R}/opt' > '${w.R}/c/new.mounts'`), ['r6', 'r7', 'r8'], '조상을 물리면 멈춘다');
  // 릴리스 폴더가 고리면 그 너머를 지우지 않는다
  const 고리 = 판();
  fs.renameSync(path.join(고리.d, 릴리스), path.join(고리.d, 'real'));
  fs.symlinkSync(path.join(고리.d, 'real'), path.join(고리.d, 릴리스), 'junction');
  고리.돌림();
  assert.equal(고리.남은('real').length, 9);
});
