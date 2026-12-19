'use strict';
// 서버준비 스크립트(tools/자동화서버/서버준비.sh)가 까는 디스크 자동 정리가 배포와 백업, 설치 중이거나 확인하지 못하면 아무것도 건드리지 않는지 본다.
// 12-19 한 파일에 있던 시험을 글자 그대로 옮겼다. 나눈 까닭과 자리는 tests/lib/자동화서버판.cjs 머리에 있다.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { gitBash, 정리판, 릴리스, 작업방, 시험물림 } = require('./lib/자동화서버정리판.cjs');

// ---------- 디스크 자동 정리(12-10) ----------

test('디스크 정리: 배포 · 백업 · 설치 중이거나 확인하지 못하면 릴리스 · 작업 폴더 · 컨테이너를 건드리지 않는다(GA1 · GA4 · GA6)', { skip: !gitBash() && 'bash 없음' }, (t) => {
  const w = 정리판(t);
  for (let i = 0; i < 7; i += 1) w.폴더(`${릴리스}/r${i}`, i + 1);
  for (let i = 0; i < 12; i += 1) w.폴더(`${작업방}/j${i}`, i + 1);
  const 그대로 = (까닭, 컨 = 1) => { w.돌림(); assert.deepEqual([w.남은(릴리스).length, w.남은(작업방).length, w.지운컨테이너().length], [7, 12, 0], 까닭); assert.equal(fs.existsSync(path.join(w.d, 'c/old.info')), Boolean(컨), 까닭); };
  w.컨테이너('old', { mounts: 시험물림('r6') });
  for (const u of ['synk-company-backup.service', 'synk-ha-dr-sync.service', 'synk-light-swap-abc.service', 'synk-light-test-abc.service', 'synk-ha-rearm.service']) {
    w.둠('units', `synk-company.service loaded active running 회사\n${u} loaded activating start 일\n`);
    그대로(u);
  }
  w.치움('units');
  for (const f of ['systemctl-fail', 'docker-fail', 'gc-locked', 'install-locked', 'etc/synk-auto/off.install']) {
    w.둠(f);
    const 앞 = w.부른().length;
    그대로(f);
    if (['gc-locked', 'install-locked', 'etc/synk-auto/off.install'].includes(f)) assert.doesNotMatch(w.부른().slice(앞), /journalctl|apt-get/, `${f}: 모든 단계를 건너뛴다`);
    w.치움(f);
  }
  // 바탕 폴더나 그 조상을 통째로 물린 컨테이너가 있으면 그 정리 전체를 멈춘다
  w.컨테이너('old', { image: 'other:1', mounts: [] });
  for (const src of ['!/', '/opt', '/opt/', '/opt/synk', '/opt/synk/']) {
    w.컨테이너('agent', { image: 'monitor:1', running: true, mounts: [['/host', src, 'bind', false]] });
    그대로(src);
  }
  for (const [src, 남음] of [['/opt/synk/releases/', [7, 10]], ['/opt/synk/ha-maintenance', [5, 12]]]) {
    const v = 정리판(t);
    for (let i = 0; i < 7; i += 1) v.폴더(`${릴리스}/r${i}`, i + 1);
    for (let i = 0; i < 12; i += 1) v.폴더(`${작업방}/j${i}`, i + 1);
    v.컨테이너('agent', { image: 'monitor:1', running: true, mounts: [['/host', src]] });
    v.돌림();
    assert.deepEqual([v.남은(릴리스).length, v.남은(작업방).length], 남음, `${src}: 다른 바탕은 정리한다`);
  }
  // 서비스 설명에 든 낱말은 보지 않는다
  w.치움('c');
  fs.mkdirSync(path.join(w.d, 'c'));
  w.둠('units', 'synk-company.service loaded active running backup 설명\n');
  w.돌림();
  assert.deepEqual([w.남은(릴리스).length, w.남은(작업방).length], [5, 10]);
});
