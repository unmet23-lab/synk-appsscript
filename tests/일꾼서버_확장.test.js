'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawn, spawnSync } = require('node:child_process');
const { 윈도우, 배시, 배시돌기, 배시환경, 가짜flock, 길더하기, 방, 쓰기, 있음, 끝까지 } = require('./lib/원격오푸스워커_무대.js');
const 일꾼서버 = require('../tools/일꾼서버.js');

test('일꾼서버 기본 사양은 16코어 64GB c2d-standard-16과 200GB 디스크이고, 다른 도구가 쓰는 코어 수는 기종 이름에서 온다', () => {
  assert.equal(일꾼서버.머신, 'c2d-standard-16');
  assert.deepEqual(일꾼서버.머신후보, ['c2d-standard-16', 'n2d-standard-16', 'c2d-highcpu-16']);
  assert.equal(일꾼서버.코어수, 16);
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

test('시작스크립트는 /tmp 임시 정리 타이머(15분)를 켜고 매 부팅 /tmp 파일 수 한도를 2백만 개로 올린다', () => {
  const s = 일꾼서버.시작스크립트;
  assert.match(s, /synk-tmp-gc\.timer <<'U'\n\[Unit\][^]*?OnBootSec=10min\nOnUnitActiveSec=15min\n/);
  assert.match(s, /ExecStart=\/opt\/synk-worker\/임시정리\.sh/);
  // 도는 중인 정리 스크립트를 제자리에서 덮어쓰면 bash가 새 글의 중간을 읽는다(12-15 실제로 겪음): 새 파일에 쓰고 이름을 바꿔 끼운다
  assert.match(s, /\nchmod \+x \/opt\/synk-worker\/임시정리\.sh\.new && mv -f \/opt\/synk-worker\/임시정리\.sh\.new \/opt\/synk-worker\/임시정리\.sh\n/);
  assert.doesNotMatch(s, /cat > \/opt\/synk-worker\/임시정리\.sh </);
  assert.match(s, /systemctl enable --now synk-tmp-gc\.timer \|\|/);
  assert.match(s, /findmnt -n -o FSTYPE \/tmp[^\n]*-lt 2097152 \]; then\n  mount -o remount,nr_inodes=2m \/tmp \|\|/);
  // 한도는 디스크 확장 뒤, 처음 한 번 까는 설치(apt) 앞에서 매 부팅 올린다
  assert.ok(s.indexOf('resize2fs /dev/sda1') < s.indexOf('remount,nr_inodes=2m') && s.indexOf('remount,nr_inodes=2m') < s.indexOf('if [ ! -f /opt/synk-worker/준비.txt ]'));
});

test('임시정리.sh를 실제로 돌리면: runner의 오래 손대지 않은 남은 폴더만 치우고, 최근 것 · 쓰는 중인 것(장치와 아이노드로 봄) · 이름으로 지키는 것 · 어느 이름공간에서든 묶어 쓰거나 안에 마운트가 걸린 것(오버레이 층 포함) · 다른 계정의 것은 두며, 소켓 표를 끝내 못 읽은 회차와 --보기는 지우지 않는다',
  { skip: !배시 ? 'bash가 없다' : 윈도우 ? '서버(Linux)의 /proc와 findmnt로 보는 정리라 Linux에서 돈다' : false }, async (t) => {
  const 집 = 방(t, 'tmp-gc');
  const env = 배시환경(process.env);
  const 길 = 배시돌기(['-c', 'cd "$1" && pwd -P', '-', 집], { env }).stdout.trim();
  assert.ok(길);
  const 본 = /임시정리\.sh\.new <<'TMPGC'\n([^]*?)\nTMPGC\n/.exec(일꾼서버.시작스크립트)[1];
  const 문법 = 배시돌기(['-n', '-s'], { input: 본, env });
  assert.equal(문법.status, 0, 문법.stderr);
  // ctime은 시험에서 되돌릴 수 없어 mtime만으로 나이를 잰다(서버에서는 둘 다 본다). 주인은 runner 대신 시험을 돌리는 계정이고,
  // root가 아니어도 돌도록 「모든 프로세스를 읽을 수 있나」 줄을 빼고, 마운트는 root 없이 만들 수 없어 마운트 정보를 가짜 파일로 준다.
  const 주인줄 = `OWNER=$(id -u runner 2>/dev/null); case "$OWNER" in ''|0|*[!0-9]*) exit 0;; esac`;
  const 볼수있음 = /^ls \/proc\/1\/fd >\/dev\/null 2>&1 && \[ -r \/proc\/self\/mountinfo \] && \[ -r \/proc\/net\/unix \] \|\| .*$/m;
  const 마운트정보 = "MI_ALL='/proc/[0-9]*/mountinfo'";
  for (const 조각 of [' -o -cmin "-$IDLE_MIN"', 주인줄, 마운트정보]) assert.ok(본.includes(조각), 조각);
  assert.match(본, 볼수있음);
  const 가짜 = path.join(집, 'mountinfo');
  const 바꿈 = (주인) => 본.replace('T=/tmp', `T='${길}/t'`).replaceAll('/opt/synk-worker', 길).replaceAll(' -o -cmin "-$IDLE_MIN"', '')
    .replace(주인줄, `OWNER=${주인}`).replace(볼수있음, ':').replace(마운트정보, `MI_ALL='${가짜}'`);
  const 글 = 바꿈('$(id -u)');
  const T = path.join(집, 't');
  const 때 = (분) => new Date(Date.now() - 분 * 60000);
  const 놓기 = (이름, 분, 파일들 = ['a.txt', 'sub/b.txt']) => {
    const d = path.join(T, 이름);
    for (const f of 파일들) 쓰기(d, f, 'x');
    for (const f of [...파일들.map((x) => path.join(d, ...x.split('/'))), path.join(d, 'sub'), d]) if (fs.existsSync(f)) fs.utimesSync(f, 때(분), 때(분));
    return d;
  };
  놓기('old-leak-AbC123', 200);
  놓기('old-leak-QwE456', 300);
  놓기('new-leak-ZxC789', 10, ['a.txt', 'sub/b.txt', 'x\nold-leak-QwE456']); // 안쪽 이름의 줄바꿈이 다른 맨 위 이름(old-leak-QwE456)을 최근 것으로 만들지 않는다
  const 섞임 = 놓기('mixed-RtY321', 300);
  fs.utimesSync(path.join(섞임, 'sub', 'b.txt'), 때(5), 때(5)); // 안쪽 한 파일이라도 최근에 바뀌었으면 둔다
  놓기('tmux-1000', 300);
  놓기('claude-1000', 300);
  놓기('.hidden-old-PoI098', 300);
  놓기('old job-AbC123', 300); // 이름에 빈칸이 있어도 지운 기록의 묶음 이름과 수가 온전하다
  놓기('old-nl-FgH666', 300, ['a\nb.txt']); // 안쪽 이름의 줄바꿈이 파일 수를 부풀리지 않는다(폴더와 파일 2개)
  const 바깥 = path.join(집, 'outside');
  쓰기(바깥, 'keep.txt', 'keep');
  fs.symlinkSync(바깥, path.join(T, 'old-link-LkJ555'));
  fs.lutimesSync(path.join(T, 'old-link-LkJ555'), 때(300), 때(300));
  // 마운트 정보(가짜): 이 파일 시스템에서 묶어 간 원본, 안에 걸린 마운트, 마운트 지점 자체, 빈칸을 \040으로 적은 이름은 지키고,
  // 다른 장치에서 같은 이름을 묶은 것은 이 폴더와 상관없으니 지운다
  for (const 이름 of ['old-bindsrc-XyZ111', 'old-bindin-QwE222', 'old-mnt-JkL777', 'old sp-RtY333', 'old-decoy-AsD555']) 놓기(이름, 300);
  const 찾기 = (열) => 배시돌기(['-c', 'findmnt -n -r -o "$1" --target "$2" | tail -n 1', '-', 열, `${길}/t`], { env }).stdout.trim();
  const 장치 = 찾기('MAJ:MIN'), 뿌리 = 찾기('FSROOT'), 자리 = 찾기('TARGET');
  assert.match(장치, /^\d+:\d+$/);
  const 상대 = 자리 === '/' ? `${길}/t` : `${길}/t`.slice(자리.length);
  const 안 = 뿌리 === '/' ? 상대 : 뿌리 + 상대;
  const 앞 = 안 === '' || 안 === '/' ? '/' : `${안}/`;
  fs.writeFileSync(가짜, [
    `21 1 8:1 / / rw,relatime shared:1 - ext4 /dev/sda1 rw`,
    `36 25 ${장치} ${앞}old-bindsrc-XyZ111 /mnt/work rw,relatime - tmpfs tmpfs rw`,
    `37 25 8:1 /srv/other ${길}/t/old-bindin-QwE222/sub rw,relatime - ext4 /dev/sda1 rw`,
    `38 25 0:99 / ${길}/t/old-mnt-JkL777 rw,relatime - tmpfs tmpfs rw`,
    `39 25 8:1 /srv/x ${길}/t/old\\040sp-RtY333/sub rw,relatime - ext4 /dev/sda1 rw`,
    `40 25 250:250 ${앞}old-decoy-AsD555 /mnt/decoy rw,relatime - ext4 /dev/sdz rw`,
    // 오버레이의 층: lowerdir는 콜론으로 나뉘고 이름 안의 콜론은 \:(마운트 정보에서는 \134:)로, 쉼표는 \054로 적힌다
    `41 25 0:77 / /mnt/ov rw,relatime shared:9 - overlay overlay rw,lowerdir=${길}/t/old-ovl-a\\134:b-QaS112:${길}/t/old-ovl-low-QaS111,upperdir=${길}/t/old-ovl-up-QaS113/u,workdir=${길}/t/old-ovl-up-QaS113/w,uuid=on`,
    `42 25 0:78 / /mnt/ov2 rw - overlay overlay rw,lowerdir+=${길}/t/old-ovl\\054plus-QaS114,datadir+=/srv/data`,
    '',
  ].join('\n'));
  const 층 = ['old-ovl-a:b-QaS112', 'old-ovl-low-QaS111', 'old-ovl-up-QaS113', 'old-ovl,plus-QaS114'];
  for (const 이름 of 층) 놓기(이름, 300);
  // 쓰는 중: 작업 폴더로 쓰는 프로세스, 안의 파일을 열어 둔 프로세스(이름이 「 (deleted)」로 끝나는 폴더도)
  const 작업 = 놓기('old-cwd-MnB111', 300);
  const 열기 = 놓기('old-fd-VcX222', 300);
  const 지움꼴 = 놓기('old-del (deleted)', 300);
  for (const args of [['-c', 'cd "$1" && exec sleep 60', '-', 작업], ['-c', 'exec 3<"$1"; exec sleep 60', '-', path.join(열기, 'a.txt')],
    ['-c', 'exec 3<"$1"; exec sleep 60', '-', path.join(지움꼴, 'a.txt')]]) {
    const p = spawn(배시, args, { stdio: 'ignore' });
    t.after(() => { try { p.kill('SIGKILL'); } catch {} });
  }
  // 쓰는 중인 소켓: 상대 경로로 묶은 뒤 다른 곳으로 옮겨 간 서버, 겹친 빗금(/t//…)으로 묶은 서버, 지울 폴더 안의 링크를 거쳐 다른 폴더에
  // 묶은 서버(두 폴더 모두 둔다), 따로 된 네트워크 이름공간의 서버(이 기계가 허락할 때). 모두 작업 폴더로도 열린 파일로도 보이지 않는다
  const 서버띄우기 = (묶을곳, 앞 = []) => {
    const 명령 = [...앞, process.execPath, '-e', "process.chdir(process.argv[1]); require('net').createServer().listen(process.argv[3], () => { process.chdir(process.argv[2]); console.log('READY'); }); setInterval(() => {}, 1000);", T, 바깥, 묶을곳];
    const 서버 = spawn(명령[0], 명령.slice(1), { stdio: ['ignore', 'pipe', 'inherit'] });
    t.after(() => { try { 서버.kill('SIGKILL'); } catch {} });
    return new Promise((res, rej) => { let buf = ''; 서버.stdout.on('data', (d) => { buf += d; if (/READY/.test(buf)) res(); }); 서버.on('exit', () => rej(new Error('소켓 서버가 멈췄다'))); });
  };
  // 스레드 하나만 새 네트워크 이름공간에 들어가 묶은 소켓(프로세스 대표 스레드의 표에는 없다). 사용자 이름공간을 쓸 수 있을 때만 된다.
  const 스레드서버 = (묶을곳) => {
    const 글 = [
      'import ctypes, os, socket, sys, threading, time',
      'libc = ctypes.CDLL(None, use_errno=True); uid, gid = os.getuid(), os.getgid()',
      'if libc.unshare(0x10000000) != 0: print("FAIL user", flush=True); sys.exit(0)',
      'open("/proc/self/setgroups", "w").write("deny"); open("/proc/self/uid_map", "w").write(f"0 {uid} 1"); open("/proc/self/gid_map", "w").write(f"0 {gid} 1")',
      'def run():',
      '    if libc.unshare(0x40000000) != 0: print("FAIL net", flush=True); return',
      '    s = socket.socket(socket.AF_UNIX); s.bind(sys.argv[1]); s.listen(1); print("READY", flush=True)',
      '    while True: time.sleep(1)',
      'threading.Thread(target=run).start()',
    ].join('\n');
    const 서버 = spawn('python3', ['-c', 글, 묶을곳], { stdio: ['ignore', 'pipe', 'inherit'] });
    t.after(() => { try { 서버.kill('SIGKILL'); } catch {} });
    return new Promise((res) => { let buf = ''; 서버.stdout.on('data', (d) => { buf += d; if (/READY/.test(buf)) res(true); else if (/FAIL/.test(buf)) res(false); }); 서버.on('error', () => res(false)); 서버.on('exit', () => res(false)); });
  };
  const 소켓서버 = (폴더, 묶을곳, 앞) => { 놓기(폴더, 300, ['a.txt']); return 서버띄우기(묶을곳, 앞); };
  await 소켓서버('old-sock-QaZ123', 'old-sock-QaZ123/s.sock');
  await 소켓서버('old-dsock-UiO444', `${길}/t//old-dsock-UiO444/s.sock`);
  놓기('old-symsock-QwE777', 300, ['a.txt']);
  fs.symlinkSync(path.join(T, 'old-symlive-RtY888'), path.join(T, 'old-symsock-QwE777', 'run'));
  await 소켓서버('old-symlive-RtY888', `${길}/t/old-symsock-QwE777/run/s.sock`);
  // 링크가 두 번 이어진 소켓(4회차 GA1): old-hop1/run → old-hop2/current → ../old-hop3(상대 링크). 거쳐 간 세 폴더를 모두 둔다
  놓기('old-hop1-ZaQ101', 300, ['a.txt']);
  놓기('old-hop2-ZaQ102', 300, ['a.txt']);
  fs.symlinkSync(`${길}/t/old-hop2-ZaQ102/current`, path.join(T, 'old-hop1-ZaQ101', 'run'));
  fs.symlinkSync('../old-hop3-ZaQ103', path.join(T, 'old-hop2-ZaQ102', 'current'));
  await 소켓서버('old-hop3-ZaQ103', `${길}/t/old-hop1-ZaQ101/run/s.sock`);
  const 이름공간 = spawnSync('unshare', ['-rn', 'true']).status === 0;
  if (이름공간) await 소켓서버('old-net-UiO999', `${길}/t/old-net-UiO999/s.sock`, ['unshare', '-rn']);
  else t.diagnostic('unshare -rn을 쓸 수 없어 따로 된 네트워크 이름공간의 소켓은 보지 않았다');
  let 스레드망 = false;
  if (이름공간) { 놓기('old-thnet-PlM666', 300, ['a.txt']); 스레드망 = await 스레드서버(`${길}/t/old-thnet-PlM666/s.sock`); if (!스레드망) fs.rmSync(path.join(T, 'old-thnet-PlM666'), { recursive: true }); }
  if (!스레드망) t.diagnostic('스레드 하나만 다른 네트워크 이름공간에 넣을 수 없어 그 소켓은 보지 않았다');
  const 소켓폴더 = ['old-sock-QaZ123', 'old-dsock-UiO444', 'old-symlive-RtY888', 'old-hop3-ZaQ103', ...(이름공간 ? ['old-net-UiO999'] : []), ...(스레드망 ? ['old-thnet-PlM666'] : [])];
  for (const 폴더 of 소켓폴더) for (const f of [path.join(T, 폴더, 's.sock'), path.join(T, 폴더)]) fs.utimesSync(f, 때(300), 때(300));
  for (const [폴더, 링크] of [['old-symsock-QwE777', 'run'], ['old-hop1-ZaQ101', 'run'], ['old-hop2-ZaQ102', 'current']]) {
    fs.lutimesSync(path.join(T, 폴더, 링크), 때(300), 때(300));
    fs.utimesSync(path.join(T, 폴더), 때(300), 때(300));
  }
  await new Promise((r) => setTimeout(r, 500));
  const 지킬것 = ['new-leak-ZxC789', 'mixed-RtY321', 'tmux-1000', 'claude-1000', 'old-bindsrc-XyZ111', 'old-bindin-QwE222', 'old-mnt-JkL777', 'old sp-RtY333',
    'old-cwd-MnB111', 'old-fd-VcX222', 'old-del (deleted)', 'old-symsock-QwE777', 'old-hop1-ZaQ101', 'old-hop2-ZaQ102', ...층, ...소켓폴더];
  // 이 시험 프로세스의 네트워크 이름공간: 소켓 표 읽기를 일부러 실패시켜 본다
  const 망 = String(fs.statSync('/proc/self/ns/net').ino);
  const 읽기줄 = 'ns_cat() { cat -- "$2/net/unix" 2>/dev/null; }';
  assert.ok(글.includes(읽기줄), 읽기줄);

  const 보기 = 배시돌기(['-s', '--', '--보기'], { input: 글, env });
  assert.equal(보기.status, 0, 보기.stderr);
  assert.match(보기.stdout, /^지울 것 4 old-leak-AbC123$/m);
  assert.match(보기.stdout, /^지울 것 4 \.hidden-old-PoI098$/m);
  assert.match(보기.stdout, /^지울 것 2 old-nl-FgH666$/m);
  assert.match(보기.stdout, /^지울 것 4 old-decoy-AsD555$/m);
  for (const 이름 of 지킬것) assert.doesNotMatch(보기.stdout, new RegExp(` ${이름.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'm'), 이름);
  assert.ok(fs.existsSync(path.join(T, 'old-leak-AbC123')), '--보기가 지웠다');
  assert.ok(!fs.existsSync(path.join(집, '임시정리.log')), '--보기가 기록을 남겼다');

  // 주인이 runner가 아니면 아무것도 지우지 않는다
  const 남의것 = 배시돌기(['-s'], { input: 바꿈('$(( $(id -u) + 1 ))'), env });
  assert.equal(남의것.status, 0, 남의것.stderr);
  assert.ok(fs.existsSync(path.join(T, 'old-leak-AbC123')), '다른 계정의 것을 지웠다');
  assert.match(fs.readFileSync(path.join(집, '임시정리.log'), 'utf8'), /removed=0 inodes=0 busy_kept=0 /);

  // 이 이름공간의 소켓 표를 어느 스레드로도 읽지 못하면(스레드는 살아 있다) 그 회차는 아무것도 지우지 않는다
  const 못읽음 = 배시돌기(['-s'], { input: 글.replace(읽기줄, `ns_cat() { [ "$1" != ${망} ] || return 1; cat -- "$2/net/unix" 2>/dev/null; }`), env });
  assert.equal(못읽음.status, 0, 못읽음.stderr);
  assert.ok(fs.existsSync(path.join(T, 'old-leak-AbC123')), '소켓 표를 못 읽은 회차에 지웠다');
  assert.match(fs.readFileSync(path.join(집, '임시정리.log'), 'utf8'), /skipped=ns-unreadable free_inodes=\S+\n/);

  // 처음 고른 스레드가 그 사이 끝난 것처럼 이 이름공간의 첫 읽기만 실패하면, 같은 이름공간의 다른 스레드로 읽고 그대로 치운다
  const 표시 = path.join(집, 'first-read-failed');
  const r = 배시돌기(['-s'], { input: 글.replace(읽기줄, `ns_cat() { [ "$1" != ${망} ] || [ -e '${표시}' ] || { : > '${표시}'; return 1; }; cat -- "$2/net/unix" 2>/dev/null; }`), env });
  assert.equal(r.status, 0, r.stderr);
  assert.ok(fs.existsSync(표시), '첫 읽기 실패를 거치지 않았다');
  const 남음 = fs.readdirSync(T).sort();
  for (const 이름 of ['old-leak-AbC123', 'old-leak-QwE456', '.hidden-old-PoI098', 'old-link-LkJ555', 'old job-AbC123', 'old-nl-FgH666', 'old-decoy-AsD555']) assert.ok(!남음.includes(이름), `${이름}이 남았다`);
  for (const 이름 of 지킬것) assert.ok(남음.includes(이름), `${이름}을 지웠다`);
  assert.equal(fs.readFileSync(path.join(바깥, 'keep.txt'), 'utf8'), 'keep', '링크가 가리키던 바깥 폴더를 건드렸다');
  const 기록 = fs.readFileSync(path.join(집, '임시정리.log'), 'utf8');
  assert.match(기록, new RegExp(`removed=7 inodes=23 busy_kept=${18 + (이름공간 ? 1 : 0) + (스레드망 ? 1 : 0)} idle_min=120 free_inodes=\\S+ top=`));
  assert.match(기록, /top=old-leakx2:8,/);
  assert.match(기록, /[=,]old jobx1:4(,|$)/m);
});

test('머신검증은 허용된 패밀리·코어만 통과시키고 위험하거나 비정상 입력을 거부한다', () => {
  assert.equal(일꾼서버.머신검증('c2d-highcpu-32'), 'c2d-highcpu-32');
  assert.equal(일꾼서버.머신검증('e2-standard-4'), 'e2-standard-4');
  assert.throws(() => 일꾼서버.머신검증('a2-highgpu-8g'), /허용하지 않는 머신/);
  assert.throws(() => 일꾼서버.머신검증('c2d-highcpu-32; rm -rf /'), /허용하지 않는 머신/);
  assert.throws(() => 일꾼서버.머신검증(''), /허용하지 않는 머신/);
});
