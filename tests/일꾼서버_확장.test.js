'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { 윈도우, 배시, 배시돌기, 배시환경, 가짜flock, 길더하기, 방, 쓰기, 있음, 끝까지 } = require('./lib/원격오푸스워커_무대.js');
const 일꾼서버 = require('../tools/일꾼서버.js');

test('일꾼서버 기본 사양이 32코어 c2d-highcpu-32와 200GB 디스크로 확장됐다', () => {
  assert.equal(일꾼서버.머신, 'c2d-highcpu-32');
  assert.deepEqual(일꾼서버.머신후보, ['c2d-highcpu-32', 'c2d-highcpu-16', 'n2d-highcpu-16']);
  assert.equal(일꾼서버.디스크GB, 200);
  assert.equal(일꾼서버.슬롯최소여유KB, 50 * 1024 * 1024);
  assert.equal(일꾼서버.서버이름, 'synk-worker-1');
});

test('시작스크립트에 자동 종료 타이머, 슬롯 정리 타이머(15분 · 50GiB 안전장치), Chromium, Docker, 다국어 폰트, 디스크 확장과 별도 렌더·도커 마커가 포함된다', () => {
  const s = 일꾼서버.시작스크립트;
  assert.match(s, /synk-idle-stop\.timer/);
  assert.match(s, /synk-slot-gc\.timer/);
  assert.match(s, /OnUnitActiveSec=15min/);
  assert.match(s, /\/opt\/synk-worker\/슬롯정리\.sh/);
  assert.ok(s.includes(`SYNK_MIN_FREE_KB:-${일꾼서버.슬롯최소여유KB}`));
  assert.match(s, /systemctl enable --now synk-slot-gc\.timer/);
  assert.match(s, /준비_렌더도커\.txt/);
  assert.match(s, /\bchromium\b/);
  assert.match(s, /\bdocker\.io\b/);
  assert.match(s, /\bfonts-noto-cjk\b/);
  assert.match(s, /\bfonts-noto-extra\b/);
  assert.match(s, /\{ growpart \/dev\/sda 1 \|\| true; \}/);
  assert.match(s, /\{ resize2fs \/dev\/sda1 \|\| true; \}/);
  assert.match(s, /\brsync\b/);
});

test('슬롯정리.sh를 실제로 돌리면: 실패 자동 보존 30분 · 직접 유지 3시간을 치우고, 잠금·실행 중 슬롯은 보호하며, 50GiB 미만이면 오래된 죽은 폴더부터 비워 회복 시 멈춘다', 끝까지, async (t) => {
  const 집 = 방(t, 'slot-gc');
  const 빈 = path.join(집, 'bin');
  fs.mkdirSync(빈);
  if (윈도우) fs.writeFileSync(path.join(빈, 'flock'), 가짜flock, { mode: 0o755 });
  const env = 배시환경(길더하기(process.env, 빈));
  const 길 = 배시돌기(['-c', 'cd "$1" && pwd -P', '-', 집.replaceAll('\\', '/')], { env }).stdout.trim();
  assert.ok(길);
  const 본 = /슬롯정리\.sh <<'SLOTGC'\n([^]*?)\nSLOTGC\n/.exec(일꾼서버.시작스크립트)[1];
  const 문법 = 배시돌기(['-n', '-s'], { input: 본, env });
  assert.equal(문법.status, 0, 문법.stderr);
  const 글 = 본.replaceAll('/opt/synk-worker', 길);
  const 때 = (분) => new Date(Date.now() - 분 * 60000);
  const 폴더놓기 = (슬롯, 이름, 폴더분, 마커 = null, 마커분 = null) => {
    const d = path.join(집, 'claude-slots-jobs', `slot-${슬롯}`, 이름);
    fs.mkdirSync(path.join(d, 'work'), { recursive: true });
    fs.utimesSync(d, 때(폴더분), 때(폴더분));
    if (마커) {
      const ld = path.join(집, 'claude-slots-lock', `slot-${슬롯}`);
      fs.mkdirSync(ld, { recursive: true });
      const k = path.join(ld, `${마커}.${이름}`);
      fs.writeFileSync(k, '');
      fs.utimesSync(k, 때(마커분), 때(마커분));
    }
  };
  for (let s = 1; s <= 3; s++) {
    fs.mkdirSync(path.join(집, 'claude-slots-lock', `slot-${s}`), { recursive: true });
    fs.mkdirSync(path.join(집, 'claude-slots-jobs', `slot-${s}`), { recursive: true });
  }
  fs.mkdirSync(path.join(집, 'claude-lock'), { recursive: true });
  // slot-1 (유휴): 나이별 4종 + 고아 마커
  폴더놓기(1, 'c-fail-old', 300, '.keep-fail', 45); // 30분 경과 → 1차 정리에서 삭제
  폴더놓기(1, 'c-fail-new', 300, '.keep-fail', 10); // 10분 전 → 유지(비상 정리에서도 최신이라 생존)
  폴더놓기(1, 'c-keep-mid', 300, '.keep', 45);      // 3시간 안쪽 → 1차 유지, 2차 비상 정리에서 최우선 삭제
  폴더놓기(1, 'c-keep-old', 300, '.keep', 200);     // 3시간 경과 → 1차 정리에서 삭제
  const 고아 = path.join(집, 'claude-slots-lock', 'slot-1', '.keep-fail.c-orphan');
  fs.writeFileSync(고아, '');
  fs.utimesSync(고아, 때(45), 때(45));
  // slot-2 (coding.lock 점유 중) · slot-3 (claude-worker-3 프로세스 생존 중)
  폴더놓기(2, 'c-busy-lock', 300);
  폴더놓기(3, 'c-busy-proc', 300);
  // slot-2의 coding.lock을 실제로 배타 점유한다.
  const 잠금파일 = `${길}/claude-slots-lock/slot-2/coding.lock`;
  const 잠금자식 = spawn(배시, ['-c', `exec 9>>"${잠금파일}" && flock -x 9 && echo LOCKED && read -r _`], { env, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
  t.after(() => { try { 잠금자식.kill('SIGKILL'); } catch {} });
  await new Promise((res, rej) => {
    let buf = '';
    const tm = setTimeout(() => rej(new Error(`slot-2 잠금 대기 시간 초과: ${buf}`)), 15000);
    잠금자식.stdout.on('data', (d) => { buf += d; if (/LOCKED/.test(buf)) { clearTimeout(tm); res(); } });
    잠금자식.once('exit', (c) => { clearTimeout(tm); rej(new Error(`잠금 자식 조기 종료(${c})`)); });
  });
  // ① 1차 정리(여유 공간 충분: 100GiB)
  const 앞 = (df본) => [
    'id() { [ "$1" = -u ]; }',
    'pgrep() { [ "$2" = claude-worker-3 ] && return 0; return 1; }',
    'chown() { :; }',
    'runuser() { :; }',
    `df() { ${df본}; }`,
    '',
  ].join('\n');
  let r = 배시돌기(['-s'], { input: `${앞('echo "Filesystem 1024-blocks Used Available Capacity Mounted"; echo "/dev/sda1 200000000 100000000 100000000 50% /"')}${글}\n`, env });
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(fs.readdirSync(path.join(집, 'claude-slots-jobs', 'slot-1')).sort(), ['c-fail-new', 'c-keep-mid']);
  assert.ok(!fs.existsSync(고아), '폴더 없는 45분 전 .keep-fail 고아 마커가 남아 있다');
  assert.ok(있음(집, 'claude-slots-jobs/slot-2/c-busy-lock'), 'coding.lock이 잡힌 슬롯을 건드렸다');
  assert.ok(있음(집, 'claude-slots-jobs/slot-3/c-busy-proc'), '실행 프로세스가 살아 있는 슬롯을 건드렸다');
  // ② 2차 비상 정리: c-keep-mid가 있으면 여유 20GiB(<50GiB), 지워지면 여유 60GiB(>=50GiB)로 회복
  const 비상df = `echo "Filesystem 1024-blocks Used Available Capacity Mounted"; if [ -d "${길}/claude-slots-jobs/slot-1/c-keep-mid" ]; then echo "/dev/sda1 200000000 180000000 20000000 90% /"; else echo "/dev/sda1 200000000 140000000 60000000 70% /"; fi`;
  r = 배시돌기(['-s'], { input: `${앞(비상df)}${글}\n`, env });
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(fs.readdirSync(path.join(집, 'claude-slots-jobs', 'slot-1')).sort(), ['c-fail-new'], '50GiB 회복 뒤에도 최신 폴더까지 지웠다');
  assert.ok(!있음(집, 'claude-slots-lock/slot-1/.keep.c-keep-mid'), '비상 정리된 폴더의 .keep 마커가 남아 있다');
  assert.ok(있음(집, 'claude-slots-jobs/slot-2/c-busy-lock'), '비상 정리 중 잠긴 슬롯을 건드렸다');
  assert.ok(있음(집, 'claude-slots-jobs/slot-3/c-busy-proc'), '비상 정리 중 프로세스가 살아 있는 슬롯을 건드렸다');
  assert.ok(있음(집, 'claude-lock/.gc-evict.lock'), '공용 비상정리 잠금(.gc-evict.lock)을 쓰지 않았다');
  assert.match(fs.readFileSync(path.join(집, '슬롯정리.log'), 'utf8'), /low-disk slot=1 job=c-keep-mid/);

  // ③ GA1 · 슬롯 잠금 획득 뒤 여유가 50GiB 이상으로 회복됐으면 삭제하지 않는다(TOCTOU 재확인)
  // ④ GA2 · 폴더 삭제(rm)가 실패하면 마커 · 미러 참조를 지우지 않고 실패 로그를 남긴다
  // ⑤ GA3 · 폴더가 살아 있는 상태의 만료 마커는 고아 정리에서 지우지 않는다
  const 상태파일 = `${길}/df_step`;
  fs.writeFileSync(path.join(집, 'df_step'), '0');
  const 회복df = `n=$(cat "${상태파일}"); n=$((n+1)); echo "$n" > "${상태파일}"; echo "Filesystem 1024-blocks Used Available Capacity Mounted"; if [ "$n" -le 2 ]; then echo "/dev/sda1 200000000 180000000 49000000 75% /"; else echo "/dev/sda1 200000000 140000000 60000000 70% /"; fi`;
  r = 배시돌기(['-s'], { input: `${앞(회복df)}${글}\n`, env });
  assert.equal(r.status, 0, r.stderr);
  assert.ok(있음(집, 'claude-slots-jobs/slot-1/c-fail-new'), '잠금 안에서 여유 회복됐는데도 폴더를 지웠다(GA1)');
  assert.ok(있음(집, 'claude-slots-lock/slot-1/.keep-fail.c-fail-new'), '살아 있는 폴더의 마커가 사라졌다');

  폴더놓기(1, 'c-rmfail', 300, '.keep-fail', 45);
  const rm실패앞 = `${앞('echo "Filesystem 1024-blocks Used Available Capacity Mounted"; echo "/dev/sda1 200000000 100000000 100000000 50% /"')}rm() { if [ "$1" = -rf ] && [ "$3" = ./c-rmfail ]; then return 1; fi; command rm "$@"; }\n`;
  r = 배시돌기(['-s'], { input: `${rm실패앞}${글}\n`, env });
  assert.equal(r.status, 0, r.stderr);
  assert.ok(있음(집, 'claude-slots-jobs/slot-1/c-rmfail'));
  assert.ok(있음(집, 'claude-slots-lock/slot-1/.keep-fail.c-rmfail'), '폴더 삭제가 실패했는데도 .keep-fail 마커를 지웠다(GA2/GA3)');
  assert.match(fs.readFileSync(path.join(집, '슬롯정리.log'), 'utf8'), /age-rm-failed slot=1 job=c-rmfail/);
});

test('머신검증은 허용된 패밀리·코어만 통과시키고 위험하거나 비정상 입력을 거부한다', () => {
  assert.equal(일꾼서버.머신검증('c2d-highcpu-32'), 'c2d-highcpu-32');
  assert.equal(일꾼서버.머신검증('e2-standard-4'), 'e2-standard-4');
  assert.throws(() => 일꾼서버.머신검증('a2-highgpu-8g'), /허용하지 않는 머신/);
  assert.throws(() => 일꾼서버.머신검증('c2d-highcpu-32; rm -rf /'), /허용하지 않는 머신/);
  assert.throws(() => 일꾼서버.머신검증(''), /허용하지 않는 머신/);
});
