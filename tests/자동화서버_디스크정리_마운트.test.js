'use strict';
// 서버준비 스크립트(tools/자동화서버/서버준비.sh)가 까는 디스크 자동 정리가 마운트 표를 읽어, 바인드 마운트된 릴리스의 원본을 알아보는지 본다.
// 12-19 한 파일에 있던 시험을 글자 그대로 옮겼다. 나눈 까닭과 자리는 tests/lib/자동화서버판.cjs 머리에 있다.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { tmp, write, 길, gitBash, 정리글, 정리판, 릴리스 } = require('./lib/자동화서버정리판.cjs');

// ---------- 디스크 자동 정리(12-10) ----------

test('12-10 r2 GA4 · GA10: 마운트 표의 8진수 이스케이프를 풀어 보고, 후보의 조상 폴더를 통째로 바인드한 것도 알아본다', { skip: !gitBash() && 'bash 없음' }, (t) => {
  const d = tmp(t, 'mountinfo');
  const 표 = path.join(d, 'mountinfo');
  const 함수 = /^is_mountpoint\(\) \{[\s\S]*?^\}$/m.exec(정리글())[0].replace('/proc/self/mountinfo', 길(표));
  const f = write(path.join(d, 'm.sh'), `${함수}\nfor p in "$@"; do if is_mountpoint "$p"; then echo "쓰는중"; else echo "빔"; fi; done\n`);
  const 봄 = (줄들, ...후보) => { fs.writeFileSync(표, `${줄들.join('\n')}\n`); const r = spawnSync(gitBash(), [길(f), ...후보], { encoding: 'utf8' }); assert.equal(r.status, 0, r.stderr); return r.stdout.trim().split('\n'); };
  const 뿌리 = '22 1 8:1 / / rw - ext4 /dev/sda1 rw', 옵트 = '30 22 8:2 / /opt rw - ext4 /dev/sdb1 rw';
  // GA4: 공백 · 탭 · 역슬래시가 든 경로
  assert.deepEqual(봄([뿌리, '40 22 8:1 /data/r7\\040hotfix /srv/review rw - ext4 /dev/sda1 rw'], '/data/r7 hotfix', '/data/r7'), ['쓰는중', '빔']);
  assert.deepEqual(봄([뿌리, '41 22 8:3 / /mnt/a\\040b rw - ext4 /dev/sdc1 rw'], '/mnt/a b', '/mnt/a b/c', '/mnt/a'), ['쓰는중', '빔', '빔'], '마운트 안쪽 경로는 마운트 지점이 아니다');
  assert.deepEqual(봄([뿌리, '42 22 8:1 /data/t\\011x/sub /srv/t rw - ext4 /dev/sda1 rw'], '/data/t\tx'), ['쓰는중']);
  assert.deepEqual(봄([뿌리, '43 22 8:1 /data/a\\134b /srv/b rw - ext4 /dev/sda1 rw'], '/data/a\\b', '/data/a\\134b'), ['쓰는중', '빔']);
  // GA10: 조상 바인드(/synk/releases 통째로 · 파티션 전체 /), 자기 마운트(/ · /opt)는 조상으로 보지 않는다
  assert.deepEqual(봄([뿌리, 옵트], '/opt/synk/releases/r7', '/home/x'), ['빔', '빔']);
  assert.deepEqual(봄([뿌리, 옵트, '50 22 8:2 /synk/releases /srv/review rw - ext4 /dev/sdb1 rw'], '/opt/synk/releases/r7', '/opt/synk/other'), ['쓰는중', '빔']);
  assert.deepEqual(봄([뿌리, 옵트, '51 22 8:2 / /mnt/optcopy rw - ext4 /dev/sdb1 rw'], '/opt/synk/releases/r7', '/home/x'), ['쓰는중', '빔']);
  assert.deepEqual(봄([뿌리, 옵트, '52 22 8:1 /synk/releases /srv/review rw - ext4 /dev/sda1 rw'], '/opt/synk/releases/r7'), ['빔'], '장치가 다르면 남의 경로');
  // 실제 정리에서도: 릴리스 폴더 전체를 바인드했으면 아무것도 지우지 않는다
  const w = 정리판(t);
  for (let i = 0; i < 9; i += 1) w.폴더(`${릴리스}/r${i}`, i + 1);
  w.둠('proc/self/mountinfo', `${뿌리}\n30 22 8:2 / ${w.R}/opt rw shared:2 - ext4 /dev/sdb1 rw\n50 22 8:2 /synk/releases /srv/review rw - ext4 /dev/sdb1 rw\n`);
  w.돌림();
  assert.equal(w.남은(릴리스).length, 9);
});

test('GA1: 릴리스가 별도 /opt 파티션에 있어도 바인드 마운트된 원본을 알아보고, 다른 파일시스템의 같은 경로는 헷갈리지 않는다', { skip: !gitBash() && 'bash 없음' }, (t) => {
  const 판 = (줄들) => { const w = 정리판(t); for (let i = 0; i < 9; i += 1) w.폴더(`${릴리스}/r${i}`, i + 1); w.둠('proc/self/mountinfo', `${줄들(w).join('\n')}\n`); w.돌림(); return w.남은(릴리스).filter((x) => x > 'r4'); };
  const 뿌리 = '22 1 8:1 / / rw - ext4 /dev/sda1 rw', 파티션 = (w, root = '/') => `30 22 8:2 ${root} ${w.R}/opt rw shared:2 - ext4 /dev/sdb1 rw`;
  const 물림 = (dev, src) => `40 22 ${dev} ${src} /srv/review rw shared:3 - ext4 /dev/x rw`;
  assert.deepEqual(판((w) => [뿌리, 파티션(w)]), []);
  assert.deepEqual(판((w) => [뿌리, 파티션(w), 물림('8:2', '/synk/releases/r7')]), ['r7']);
  assert.deepEqual(판((w) => [물림('8:2', '/synk/releases/r7/sub'), 파티션(w), 뿌리]), ['r7'], '아래 폴더 · 줄 순서');
  assert.deepEqual(판((w) => [뿌리, 파티션(w, '/@opt'), 물림('8:2', '/@opt/synk/releases/r7')]), ['r7'], '마운트 루트가 / 가 아닌 파티션');
  assert.deepEqual(판((w) => [뿌리, 파티션(w), 물림('8:1', '/synk/releases/r7'), 물림('8:2', '/synk/releases/r7x')]), [], '장치가 다르거나 이름 앞부분만 같다');
  assert.deepEqual(판((w) => [파티션(w).replace('/opt rw', '/other rw')]), ['r5', 'r6', 'r7', 'r8'], '속한 마운트를 못 찾으면 지우지 않는다');
});
