'use strict';
// 서버준비 스크립트(tools/자동화서버/서버준비.sh)가 까는 디스크 자동 정리가 지울 폴더를 원장에 적고, 한 번만 옮긴 뒤 지우는 차례를 본다.
// 12-19 한 파일에 있던 시험을 글자 그대로 옮겼다. 나눈 까닭과 자리는 tests/lib/자동화서버판.cjs 머리에 있다.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { 읽, gitBash, 정리판, 릴리스, 원장자리, 원장줄 } = require('./lib/자동화서버정리판.cjs');

// ---------- 디스크 자동 정리(12-10) ----------

test('12-10 r2 GA1 · GA2 · GA5 · GA12: 지울 폴더는 원장에 적고 한 번만 옮기며, 옮긴 자리를 쓰면 되돌리지 않고, 다시 생긴 원래 자리는 덮지 않는다', { skip: !gitBash() && 'bash 없음' }, (t) => {
  /** 바꿈: 「r5를 옮긴 직후」 셸 글. 원래 자리는 $3, 옮긴 자리는 $4로 받는다 */
  const 판 = (바꿈) => {
    const w = 정리판(t);
    for (let i = 0; i < 9; i += 1) w.폴더(`${릴리스}/r${i}`, i + 1);
    fs.writeFileSync(path.join(w.d, 'bin/chmod'), `#!/bin/bash\necho "chmod $*" >> '${w.R}/calls.log'\nexec /usr/bin/chmod "$@"\n`, { mode: 0o755 });
    fs.writeFileSync(path.join(w.d, 'bin/mv'), `#!/bin/bash\necho "mv $*" >> '${w.R}/calls.log'\n/usr/bin/mv "$@"\nrc=$?\n[ ! -e '${w.R}/on-mv' ] || . '${w.R}/on-mv'\nexit $rc\n`, { mode: 0o755 });
    if (바꿈) w.둠('on-mv', `case "$4" in */.gc-removing-r5-*) ${바꿈(w)} ;; esac\n`);
    w.돌림();
    return w;
  };
  const 폴더이동 = (w) => w.부른().match(/^mv -T .*$/gm).map((x) => x.replace(/^mv -T -- \S*\/(\S+) \S*\/(\S+)$/, '$1>$2').replace(/-\d+(?=>|$)/g, ''));
  // GA1: 평소에는 폴더마다 한 번만 옮기고(두 번째 디렉터리 mv 없음) 옮긴 자리에서만 chmod · rm, 원장은 비고 root 전용 폴더에 있다
  const 평소 = 판();
  assert.deepEqual(평소.남은(릴리스), ['r0', 'r1', 'r2', 'r3', 'r4']);
  assert.deepEqual(폴더이동(평소), ['r5', 'r6', 'r7', 'r8'].map((x) => `${x}>.gc-removing-${x}`));
  assert.deepEqual(평소.부른().match(/^chmod -R .*$/gm).map((x) => /\/\.gc-removing-(r\d)-\d+$/.exec(x)[1]), ['r5', 'r6', 'r7', 'r8']);
  assert.deepEqual(원장줄(평소), []);
  if (process.platform !== 'win32') assert.equal(fs.statSync(path.dirname(원장자리(평소))).mode & 0o777, 0o700, '원장 폴더는 root 전용');
  // 옮긴 직후 원래 이름만 걸리면 원래 이름으로 되돌리고 내용은 그대로다
  const 되돌림 = (w) => {
    assert.ok(w.남은(릴리스).includes('r5'));
    assert.equal(읽(path.join(w.d, 릴리스, 'r5/sub/f.txt')), 'x');
    assert.ok(!w.남은(릴리스).some((x) => x.startsWith('.gc-')), '숨은 임시 폴더가 남지 않는다');
    assert.doesNotMatch(w.부른(), /^chmod .*-r5-\d+$/m, '되돌린 폴더에는 chmod하지 않는다');
    assert.match(w.부른(), /^mv -T -- \S*\/\.gc-removing-r5-\d+ \S*\/r5$/m);
    assert.deepEqual(원장줄(w), []);
  };
  const 옛물림 = 판((w) => `echo 'x:1|true' > '${w.R}/c/new.info'; echo 'bind false /app ${w.R}/${릴리스}/r5' > '${w.R}/c/new.mounts'`);
  되돌림(옛물림);
  assert.deepEqual(옛물림.남은(릴리스), ['r0', 'r1', 'r2', 'r3', 'r4', 'r5'], '그 폴더만 건너뛰고 나머지는 지운다');
  for (const [까닭, 글] of [['배포 시작', (w) => `echo 'synk-light-swap-a.service loaded active running x' > '${w.R}/units'`], ['설치 시작', (w) => `: > '${w.R}/install-locked'`]]) {
    const w = 판(글);
    되돌림(w);
    assert.deepEqual(w.남은(릴리스), ['r0', 'r1', 'r2', 'r3', 'r4', 'r5', 'r6', 'r7', 'r8'], `${까닭}: 되돌리고 멈춘다`);
  }
  // GA2 · GA12 · 12-10 r3 GA10: 옮긴 자리 자체를 컨테이너 · 마운트 · current가 쓰게 됐으면 되돌리지도 지우지도 않고 원장에 남긴다
  // (바인드 원본 · current가 끊기지 않고, 쓰는 곳이 없어진 뒤 다음 회차가 회수한다)
  const 남은원장 = (w) => 원장줄(w).map((x) => [x[0], x[2]]);
  const 그대로 = (w, 까닭) => {
    const 남은 = w.남은(릴리스);
    assert.ok(!남은.includes('r5') && 남은.some((x) => /^\.gc-removing-r5-\d+$/.test(x)), `${까닭}: ${남은}`);
    assert.doesNotMatch(w.부른(), /^mv -T -- \S*\/\.gc-removing-r5-\d+ /m, `${까닭}: 되돌리지 않는다`);
    assert.doesNotMatch(w.부른(), /^chmod .*-r5-\d+$/m, `${까닭}: chmod하지 않는다`);
    assert.deepEqual(남은원장(w), [['checking', 'r5']], `${까닭}: 원장에 남긴다`);
    assert.equal(읽(path.join(w.d, 릴리스, 남은.find((x) => x.startsWith('.gc-removing-r5-')), 'sub/f.txt')), 'x');
  };
  그대로(판((w) => `echo 'x:1|true' > '${w.R}/c/new.info'; echo "bind false /app $4" > '${w.R}/c/new.mounts'`), '컨테이너');
  그대로(판((w) => `echo "99 22 8:1 /src $4 rw - ext4 /dev/sda1 rw" >> '${w.R}/proc/self/mountinfo'`), '마운트');
  const 현재 = 판((w) => `ln -sfn "$4" '${w.R}/opt/synk/current'`);
  그대로(현재, 'current');
  assert.equal(읽(path.join(현재.d, 'opt/synk/current/sub/f.txt')), 'x', 'current가 살아 있다');
  assert.deepEqual(현재.남은(릴리스).filter((x) => !x.startsWith('.')), ['r0', 'r1', 'r2', 'r3', 'r4'], '나머지는 이어서 정리한다');
  fs.rmSync(path.join(현재.d, 'on-mv'));
  현재.돌림();
  그대로(현재, '다음 실행도 쓰는 곳이 있으면 그대로 두고 원장에 남긴다');
  // GA10: current가 다른 곳을 가리키게 되면 다음 회차가 원장을 보고 옮긴 폴더를 회수한다
  fs.rmSync(path.join(현재.d, 'opt/synk/current'));
  현재.돌림();
  assert.deepEqual([현재.남은(릴리스), 원장줄(현재)], [['r0', 'r1', 'r2', 'r3', 'r4'], []], '쓰는 곳이 없어지면 회수한다');
  그대로(판((w) => `ln -sfn "$4" '${w.R}/opt/synk/current'; echo 'synk-light-swap-a.service loaded active running x' > '${w.R}/units'`), '배포 중 전환');
  // GA5: 원래 자리에 새 폴더가 생겼으면 mv -T로 덮지 않는다
  const 새자리 = 판((w) => `mkdir -p "$3"; echo 'synk-light-swap-a.service loaded active running x' > '${w.R}/units'`);
  assert.ok(새자리.남은(릴리스).includes('r5') && !fs.existsSync(path.join(새자리.d, 릴리스, 'r5/sub')), '새로 생긴 빈 r5가 그대로다');
  assert.equal(읽(path.join(새자리.d, 릴리스, 새자리.남은(릴리스).find((x) => x.startsWith('.gc-removing-r5-')), 'sub/f.txt')), 'x', '옮긴 내용은 지우지 않는다');
  assert.deepEqual(남은원장(새자리), [['checking', 'r5']], 'GA10: 제자리에 남긴 옮긴 폴더는 원장에 남긴다');
  assert.deepEqual(새자리.남은(릴리스).filter((x) => /^r[5-8]$/.test(x)), ['r5', 'r6', 'r7', 'r8'], '멈춘다');
});
