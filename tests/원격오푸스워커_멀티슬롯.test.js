'use strict';
// 원격 오푸스 워커 8슬롯(claude-worker-1..8) 확장 — 서버 시작 스크립트 · 슬롯 잠금 · 계정 임대 · 미러 동시성 · 점검.
// 단일 슬롯(claude-worker) 경로는 기존 7개 시험 파일이 그대로 지킨다. 여기서는 새로 더한 것만 본다.
const { test } = require('node:test');
const { DatabaseSync } = require('node:sqlite');
const {
  assert, fs, os, path, spawn, spawnSync,
  윈도우, 원격, 오푸스, 일꾼서버,
  배시, 배시환경, 배시돌기, 차례로, 기한, 방, 쓰기, 읽기, 있음,
  조용히, 끝까지, 잠깐, 나올때까지, 무대,
  가짜flock, 가짜ps, 가짜sudo, 가짜pkill, 가짜findmnt, 길더하기,
} = require('./lib/원격오푸스워커_무대.js');
const 크레딧 = require('../tools/lib/오푸스워커크레딧.js');

const 슬롯들 = [1, 2, 3, 4, 5, 6, 7, 8];
const 슬롯사용자들 = 슬롯들.map(n => `claude-worker-${n}`);
const 길 = p => p.replaceAll('\\', '/');
const 셸길 = (t, 이름) => {
  const d = 방(t, 이름);
  const r = 배시돌기(['-c', 'cd "$1" && pwd -P', '-', 길(d)]);
  assert.equal(r.status, 0, r.stderr);
  return { d, 셸: r.stdout.trim() };
};

// ── 1) 서버 시작 스크립트 ────────────────────────────────────────────
test('시작 스크립트 · 8슬롯 자리는 단일 슬롯 자리의 형제이고, 9명 모두 SSH 없이 막으며, 준비 표식은 맨 끝에서만 쓴다', { skip: 배시 ? false : 'bash가 없다' }, () => {
  const s = 일꾼서버.시작스크립트;
  const 묶음 = s.slice(s.indexOf('setup_claude_user()'), s.indexOf('\nsetup_claude_user ||'));
  assert.equal(일꾼서버.클로드슬롯수, 8);
  assert.deepEqual(일꾼서버.클로드슬롯사용자목록, 슬롯사용자들);
  // 형제 자리(Fable P0 #1) — 예전 클라이언트가 claude-jobs/* · synk-claude-auth/* · claude-lock/*을 지워도 닿지 않는다.
  for (const [슬롯, 단일] of [[일꾼서버.클로드슬롯잠금뿌리, 일꾼서버.클로드잠금뿌리], [일꾼서버.클로드슬롯작업뿌리, 일꾼서버.클로드작업뿌리], [일꾼서버.클로드슬롯로그인뿌리, 일꾼서버.클로드로그인뿌리]]) {
    assert.ok(!슬롯.startsWith(`${단일}/`) && 슬롯 !== 단일 && path.posix.dirname(슬롯) === path.posix.dirname(단일), `${슬롯}은 ${단일}의 형제가 아니다`);
  }
  assert.deepEqual([일꾼서버.클로드슬롯잠금뿌리, 일꾼서버.클로드슬롯작업뿌리, 일꾼서버.클로드슬롯로그인뿌리, 일꾼서버.클로드슬롯준비표식],
    ['/opt/synk-worker/claude-slots-lock', '/opt/synk-worker/claude-slots-jobs', '/dev/shm/synk-claude-slots-auth', '/run/synk-claude-slots.ready']);
  // 원격 워커와 자리 이름이 같다.
  assert.deepEqual([원격.슬롯잠금뿌리, 원격.슬롯작업뿌리, 원격.슬롯로그인뿌리, 원격.슬롯준비표식, 원격.최대슬롯수],
    [일꾼서버.클로드슬롯잠금뿌리, 일꾼서버.클로드슬롯작업뿌리, 일꾼서버.클로드슬롯로그인뿌리, 일꾼서버.클로드슬롯준비표식, 일꾼서버.클로드슬롯수]);
  // 9명 모두 nologin · 그룹 없음 · 홈은 root 것 555로 비운다.
  assert.ok(묶음.includes(`for w in ${슬롯사용자들.join(' ')}; do`));
  for (const 줄 of ['useradd -m -s /usr/sbin/nologin "$w"', 'usermod -s /usr/sbin/nologin "$w"', 'systemctl stop "user-$wu.slice"', 'crontab -r -u "$w"', 'pkill -KILL -u "$w"',
    'chown root:root "$wh" && chmod 555 "$wh"', 'find "$wh" -mindepth 1 -maxdepth 1 -exec rm -rf -- {} +']) assert.ok(묶음.includes(줄), 줄);
  assert.ok(!/usermod[^\n]*-a?G|-G [^\n]*claude-worker|sudo[^\n]*claude-worker-|docker[^\n]*claude-worker-/.test(묶음), '슬롯 사용자를 sudo · docker 그룹에 넣었다');
  // 그룹에 넣는 다른 길(gpasswd · adduser · useradd -G)도 슬롯 사용자 이름이나 루프 변수("$w")로 쓰지 않는다(CA1).
  assert.ok(!/gpasswd[^\n]*(claude-worker|"\$w")|adduser[^\n]*(claude-worker|"\$w")|useradd[^\n]*-[a-zA-Z]*G|usermod[^\n]*-[a-zA-Z]*G/.test(묶음), '슬롯 사용자를 그룹에 넣는 줄이 있다');
  // DenyUsers 9명 · 메타데이터 v4 · v6 차단 9명(iptables 루프와 nft 묶음) · noswap tmpfs 128m.
  assert.ok(묶음.includes(`DenyUsers claude-worker ${슬롯사용자들.join(' ')}\nMatch User runner`));
  assert.ok(묶음.includes(`for w in claude-worker ${슬롯사용자들.join(' ')}; do`));
  for (const 줄 of ['iptables -I OUTPUT 1 -m owner --uid-owner "$w" -d 169.254.169.254 -j REJECT', 'ip6tables -I OUTPUT 1 -m owner --uid-owner "$w" -d fd20:ce::254 -j REJECT',
    'meta skuid { %s } ip daddr 169.254.169.254 reject', 'meta skuid { %s } ip6 daddr fd20:ce::254 reject', '[ "$sfw" = 1 ] || return 1',
    'mount -t tmpfs -o mode=0711,size=128m,noswap tmpfs /dev/shm/synk-claude-slots-auth', 'git -C /opt/synk-worker/claude-repo.git config maintenance.auto false']) assert.ok(묶음.includes(줄), 줄);
  // 표식은 맨 처음 지우고, 사용자 · 방화벽 · sshd · RAM 자리를 모두 맞춘 맨 끝에서만 쓴다(Fable P1 #5).
  차례로(묶음, ['rm -f /run/synk-claude-slots.ready', 'useradd -m -s /usr/sbin/nologin "$w"', '[ "$fw" = 1 ] || return 1', '[ "$sfw" = 1 ] || return 1', 'DenyUsers', 'sshd -t',
    'size=128m', 'synk_claude_dir /dev/shm/synk-claude-slots-auth/slot-$s 711', "printf '%s\\n' 8 > /run/synk-claude-slots.ready && chmod 644 /run/synk-claude-slots.ready"], '준비 표식 차례');
  assert.equal(묶음.trimEnd().split('\n').at(-2).trim(), "printf '%s\\n' 8 > /run/synk-claude-slots.ready && chmod 644 /run/synk-claude-slots.ready || { rm -f /run/synk-claude-slots.ready; return 1; }");
  assert.equal(배시돌기(['-n', '-s'], { input: s }).status, 0);
});

test('시작 스크립트 · setup_claude_user를 흉내 자리에서 돌리면 다 됐을 때만 표식 8을 쓰고, 슬롯 방화벽이나 RAM 자리가 하나라도 안 되면 표식이 없다(fail-closed)', { skip: 배시 ? false : 'bash가 없다' }, t => {
  const s = 일꾼서버.시작스크립트;
  const 함수들 = s.slice(s.indexOf('synk_claude_dir() {'), s.indexOf('\nsetup_claude_user ||'));
  const { 셸: 뿌리 } = 셸길(t, 'setup');
  const 글 = 함수들.replaceAll('/opt/synk-worker', `${뿌리}/opt/synk-worker`).replaceAll('/dev/shm/', `${뿌리}/shm/`).replaceAll('/run/', `${뿌리}/run/`)
    .replaceAll('/home/', `${뿌리}/home/`).replaceAll('/etc/ssh/', `${뿌리}/etc/ssh/`);
  assert.ok(!/ \/(opt|run|home|etc)\//.test(글.replace(/\/usr\/sbin\/nologin/g, '')), '흉내 자리로 바꾸지 못한 절대 경로가 있다');
  const 앞 = `
useradd() { :; }; usermod() { :; }; crontab() { :; }; pkill() { :; }; chown() { :; }; runuser() { :; }; apt-get() { return 1; }; sleep() { :; }
systemctl() { return 1; }; sshd() { return 0; }; swapon() { [ "$SWAP" = on ] && echo /swapfile; :; }; findmnt() { echo rw; }
install() { mkdir -p "\${@: -1}"; }
id() { [ "$1" = -u ] || return 1; case "$2" in claude-worker) echo 1001;; claude-worker-*) echo $((2000 + \${2##*-}));; runner) echo 1000;; *) return 1;; esac; }
iptables() { echo "iptables $*" >> "$LOG"; [ "$1" = -C ] && return 1; [ -n "$FAIL4" ] && case " $* " in *" $FAIL4 "*) return 1;; esac; return 0; }
ip6tables() { echo "ip6tables $*" >> "$LOG"; [ "$1" = -C ] && return 1; [ -n "$FAIL6" ] && case " $* " in *" $FAIL6 "*) return 1;; esac; return 0; }
nft() { if [ "$1" = -f ]; then [ "$NFT" = ok ] || return 1; while IFS= read -r l; do printf '%s\\n' "$l"; done >> "$LOG"; return 0; fi; return 0; }
mount() { case "$*" in *slots*) [ "$MOUNT" = ok ];; *) return 0;; esac; }
stat() { case "$*" in *slots*) echo "$SLOTSFS";; *) echo tmpfs;; esac; }
`;
  const 표식 = `${뿌리}/run/synk-claude-slots.ready`;
  const 돌기 = ({ FAIL4 = '', FAIL6 = '', NFT = 'fail', MOUNT = 'ok', SLOTSFS = 'tmpfs', SWAP = 'off' } = {}) => {
    배시돌기(['-c', `rm -rf "$1/opt" "$1/shm" "$1/home" "$1/etc" "$1/run"; mkdir -p "$1/opt/synk-worker" "$1/home/runner" "$1/etc/ssh/sshd_config.d" "$1/run" "$1/shm"; : > "$1/log"; echo stale > "$1/run/synk-claude-slots.ready"`, '-', 뿌리]);
    const r = 배시돌기(['-s'], { input: `LOG='${뿌리}/log' FAIL4='${FAIL4}' FAIL6='${FAIL6}' NFT='${NFT}' MOUNT='${MOUNT}' SLOTSFS='${SLOTSFS}' SWAP='${SWAP}'\n${앞}\n${글}\nsetup_claude_user; echo "rc=$?"\n` });
    const 기록 = 배시돌기(['-c', 'cat "$1/log"', '-', 뿌리]).stdout;
    const 표 = 배시돌기(['-c', '[ -f "$1" ] && cat "$1" || echo "@@NONE"', '-', 표식]).stdout;
    return { 끝: r.stdout.trim().split('\n').at(-1), 기록, 표, r };
  };
  const 됨 = 돌기();
  assert.equal(됨.끝, 'rc=0', 됨.r.stderr);
  assert.equal(됨.표, '8\n');
  for (const w of ['claude-worker', ...슬롯사용자들]) {
    assert.ok(됨.기록.includes(`iptables -I OUTPUT 1 -m owner --uid-owner ${w} -d 169.254.169.254 -j REJECT`), w);
    assert.ok(됨.기록.includes(`ip6tables -I OUTPUT 1 -m owner --uid-owner ${w} -d fd20:ce::254 -j REJECT`), w);
  }
  const 설정 = 배시돌기(['-c', 'cat "$1/etc/ssh/sshd_config.d/60-synk-claude.conf"', '-', 뿌리]).stdout;
  assert.match(설정, new RegExp(`^DenyUsers claude-worker ${슬롯사용자들.join(' ')}\\n`));
  const 있나 = rel => 배시돌기(['-c', '[ -d "$1" ]', '-', `${뿌리}/${rel}`]).status === 0;
  for (const n of 슬롯들) for (const rel of [`opt/synk-worker/claude-slots-lock/slot-${n}`, `opt/synk-worker/claude-slots-jobs/slot-${n}`, `shm/synk-claude-slots-auth/slot-${n}`]) assert.ok(있나(rel), rel);
  for (const rel of ['opt/synk-worker/claude-lock', 'opt/synk-worker/claude-jobs', 'shm/synk-claude-auth']) assert.ok(있나(rel), rel);
  // ① 슬롯 사용자 하나만 ip6tables로 막지 못하고 nft도 없으면 준비 실패 · 표식 없음(켤 때 남은 옛 표식도 지운다).
  const 반쪽 = 돌기({ FAIL6: 'claude-worker-5' });
  assert.deepEqual([반쪽.끝, 반쪽.표], ['rc=1', '@@NONE\n'], 반쪽.r.stderr);
  // ② 그때 nft가 있으면 9명 UID를 모두 넣은 따로 표로 v4 · v6을 막고 표식을 쓴다.
  const 엔 = 돌기({ FAIL6: 'claude-worker-5', NFT: 'ok' });
  assert.deepEqual([엔.끝, 엔.표], ['rc=0', '8\n'], 엔.r.stderr);
  assert.ok(엔.기록.includes('table inet synk_meta_block_slots {'));
  assert.ok(엔.기록.includes('meta skuid { 1001, 2001, 2002, 2003, 2004, 2005, 2006, 2007, 2008 } ip daddr 169.254.169.254 reject'), 엔.기록);
  assert.ok(엔.기록.includes('meta skuid { 1001, 2001, 2002, 2003, 2004, 2005, 2006, 2007, 2008 } ip6 daddr fd20:ce::254 reject'));
  // ③ 슬롯 로그인 자리를 noswap tmpfs로 마운트하지 못하고 RAM도 아니면 준비 실패 · 표식 없음.
  const 램 = 돌기({ MOUNT: 'fail', SLOTSFS: 'ext4' });
  assert.deepEqual([램.끝, 램.표], ['rc=1', '@@NONE\n'], 램.r.stderr);
  // ④ noswap 마운트에 실패해도 RAM이고 스왑이 꺼져 있으면 쓴다 — 스왑이 켜져 있으면 준비 실패 · 표식 없음(GA3).
  const 꺼짐 = 돌기({ MOUNT: 'fail', SLOTSFS: 'tmpfs', SWAP: 'off' });
  assert.deepEqual([꺼짐.끝, 꺼짐.표], ['rc=0', '8\n'], 꺼짐.r.stderr);
  const 켜짐 = 돌기({ MOUNT: 'fail', SLOTSFS: 'tmpfs', SWAP: 'on' });
  assert.deepEqual([켜짐.끝, 켜짐.표], ['rc=1', '@@NONE\n'], 켜짐.r.stderr);
});

test('쉬면끄기 · 슬롯 로그인은 그 슬롯 잠금을 쥔 채로만 지우고(P1 #4), 끄기 전에는 9개 잠금을 모두 쥔 채로 9명을 죽이고 지운다', 끝까지, async t => {
  const { d: 집, 셸: 뿌리 } = 셸길(t, 'idle-slots');
  const 빈 = path.join(집, 'bin');
  fs.mkdirSync(빈);
  if (윈도우) fs.writeFileSync(path.join(빈, 'flock'), 가짜flock);
  const env = 길더하기(배시환경(process.env), 빈);
  const 본 = /쉬면끄기\.sh <<'SH'\n([^]*?)\nSH\n/.exec(일꾼서버.시작스크립트)[1];
  assert.equal(본.split('\n')[0], '#!/bin/bash', '쉬면끄기.sh가 bash로 돌지 않는다(CA3)');
  // 지울 때 그 잠금을 쥔 채로 지운다 — 확인 뒤에 지우는 틈이 없다.
  const 지우기 = /wipe_auth_one\(\) \([^]*?\n\)\n/.exec(본)[0];
  assert.ok(지우기.includes('[ ! -L "$k" ] && flock -n "$k" rm -rf -- "./$x" || exit 0'), 지우기);
  assert.ok(!/lock_free/.test(지우기), '잠금을 본 뒤 따로 지운다(TOCTOU)');
  assert.ok(본.includes('wipe_slots() { for s in 1 2 3 4 5 6 7 8; do wipe_auth_one /opt/synk-worker/claude-slots-lock/slot-$s/coding.lock /dev/shm/synk-claude-slots-auth/slot-$s "$1"; done; }'));
  for (const n of 슬롯들) assert.ok(본.includes(`exec ${9 + n}>>"$d/coding.lock" || exit 0;`) && 본.includes(`flock -n ${9 + n} || exit 0; fi`), `슬롯 ${n} 잠금`);
  const 글 = 본.replaceAll('/opt/synk-worker', 뿌리).replaceAll('/dev/shm/synk-claude-auth', `${뿌리}/ram`).replaceAll('/dev/shm/synk-claude-slots-auth', `${뿌리}/slots-ram`);
  const 잠금들 = [`${뿌리}/claude-lock/coding.lock`, ...슬롯들.map(n => `${뿌리}/claude-slots-lock/slot-${n}/coding.lock`)];
  const 앞 = ['id() { [ "$1" = -u ]; }', 'pgrep() { return 1; }', 'chown() { :; }', 'pkill() { echo "@@KILL $*"; }',
    `shutdown() { for f in ${잠금들.map(f => `'${f}'`).join(' ')}; do flock -n "$f" true && echo "@@FREE $f"; done; echo "@@OFF"; }`, ''].join('\n');
  const 채우기 = (쉰초) => {
    for (const f of 잠금들) 쓰기(집, f.slice(뿌리.length + 1), '');
    쓰기(집, 'ram/c-1-1/x', 'x');
    for (const n of 슬롯들) 쓰기(집, `slots-ram/slot-${n}/c-${n}-1/x`, 'x');
    쓰기(집, '마지막일.txt', String(Math.floor(Date.now() / 1000) - 쉰초));
  };
  const 돌기 = () => 배시돌기(['-s'], { input: `${앞}${글}\n`, env });
  // ① 슬롯 5를 다른 작업이 실제로 쥐고 있다 — 쉬지 않았으면 그 슬롯의 로그인만 두고 나머지(잠금이 빈 슬롯 · 단일 슬롯)는 치운다.
  채우기(0);
  const 쥔이 = spawn(배시, ['-c', `exec 9>>'${잠금들[5]}' && flock 9 && echo held && read x`], { env, stdio: ['pipe', 'pipe', 'inherit'], windowsHide: true });
  t.after(() => { try { 쥔이.kill('SIGKILL'); } catch { /* 끝났다 */ } });
  const 쥔이끝 = new Promise(끝 => 쥔이.once('close', 끝));
  let 쥔글 = '';
  쥔이.stdout.on('data', d => { 쥔글 += d; });
  await 나올때까지(() => 쥔글, /^held$/m);
  const 쉼없음 = 돌기();
  assert.equal(쉼없음.stdout.trim(), '', 쉼없음.stderr);
  assert.ok(있음(집, 'slots-ram/slot-5/c-5-1/x'), '잠금을 쥔 슬롯의 로그인을 지웠다');
  for (const n of 슬롯들.filter(n => n !== 5)) assert.ok(!있음(집, `slots-ram/slot-${n}/c-${n}-1`), `잠금이 빈 슬롯 ${n}의 로그인을 남겼다`);
  assert.ok(!있음(집, 'ram/c-1-1'));
  // ② 30분 넘게 쉬었어도 슬롯 하나라도 쥐여 있으면 끄지도 죽이지도 않는다.
  채우기(9999);
  const 막힘 = 돌기();
  assert.equal(막힘.stdout.trim(), '', `돌고 있는 슬롯 작업이 있는데 껐다: ${막힘.stderr}`);
  assert.ok(있음(집, 'slots-ram/slot-5/c-5-1/x'));
  쥔이.stdin.end('x\n');
  await 기한(쥔이끝, 10000);
  // ③ 모두 비었으면 9개 잠금을 모두 쥔 채로(끄는 순간에도 FREE가 없다) 9명을 죽이고 로그인을 남김없이 지운 뒤 끈다.
  채우기(9999);
  const 됨 = 돌기();
  assert.equal(됨.stdout.trim(), [...슬롯사용자들.map(w => `@@KILL -KILL -u ${w}`), '@@KILL -KILL -u claude-worker', '@@OFF'].join('\n'), 됨.stderr);
  for (const n of 슬롯들) assert.deepEqual(fs.readdirSync(path.join(집, 'slots-ram', `slot-${n}`)), [], `슬롯 ${n}`);
  assert.deepEqual(fs.readdirSync(path.join(집, 'ram')), []);
});

// ── 2) 슬롯 잠금 ─────────────────────────────────────────────────────
/** 슬롯 잠금 흉내 — runner 집 하나에 단일 슬롯 · 8슬롯 자리를 두고, 가짜 id · ps · pkill · sudo가 claude-worker(-N)를 흉내 낸다. */
function 슬롯판(t, { 준비 = true } = {}) {
  const { d: 집, 셸: 뿌리 } = 셸길(t, 'slotlock');
  const 빈 = path.join(집, 'bin');
  fs.mkdirSync(빈);
  const 살아있음 = `${뿌리}/alive`;
  const 기록 = `${뿌리}/calls`;
  fs.mkdirSync(path.join(집, 'alive'));
  const 스크립트 = {
    id: '#!/bin/bash\nif [ "$1" = -u ]; then case "$2" in claude-worker) echo 1001; exit 0;; claude-worker-[1-8]) echo $((2000 + ${2##*-})); exit 0;; esac; fi\nexec /usr/bin/id "$@"\n',
    ps: `#!/bin/bash\nif [ "$1" = -u ] && [ "$3" = -o ]; then [ -f '${살아있음}'/"$2" ] && { echo "4242 S"; exit 0; }; exit 1; fi\nexec /usr/bin/ps "$@"\n`,
    pkill: `#!/bin/bash\nsig=TERM; u=\nwhile [ $# -gt 0 ]; do case "$1" in -u) u=$2; shift 2;; -*) sig=\${1#-}; shift;; *) shift;; esac; done\necho "pkill $sig $u" >> '${기록}'\n[ -f '${살아있음}'/"$u" ] || exit 1; rm -f '${살아있음}'/"$u"; exit 0\n`,
    sudo: `#!/bin/bash\nprintf '%s\\n' "$*" >> '${기록}.sudo'\nwhile [ $# -gt 0 ]; do case "$1" in -u) shift 2;; -*) shift;; *) break;; esac; done\nexec "$@"\n`,
    systemctl: '#!/bin/bash\nexit 0\n', crontab: '#!/bin/bash\nexit 0\n',
  };
  for (const [이름, 글] of Object.entries(스크립트)) fs.writeFileSync(path.join(빈, 이름), 글, { mode: 0o755 });
  if (윈도우) fs.writeFileSync(path.join(빈, 'flock'), 가짜flock);
  const env = 길더하기(배시환경(process.env), 빈);
  const 자리 = { 인증루트: `${뿌리}/ram`, 잠금루트: `${뿌리}/claude-lock`, 작업루트: `${뿌리}/claude-jobs`, 미러루트: `${뿌리}/claude-repo.git`, 노드캐시: `${뿌리}/claude-node-cache`,
    슬롯잠금루트: `${뿌리}/slots-lock`, 슬롯작업루트: `${뿌리}/slots-jobs`, 슬롯인증루트: `${뿌리}/slots-ram`, 슬롯준비표식: `${뿌리}/slots.ready` };
  for (const n of 슬롯들) for (const r of ['slots-lock', 'slots-jobs', 'slots-ram']) fs.mkdirSync(path.join(집, r, `slot-${n}`), { recursive: true });
  if (준비) fs.writeFileSync(path.join(집, 'slots.ready'), '8\n');
  const 판 = { 집, 뿌리, 자리, env, 기록줄: () => (fs.existsSync(path.join(집, 'calls')) ? fs.readFileSync(path.join(집, 'calls'), 'utf8').trim().split('\n').filter(Boolean) : []) };
  판.셸 = 글 => spawnSync(배시, ['-s'], { input: `${글}\n`, encoding: 'utf8', env, cwd: 집, windowsHide: true, timeout: 120000 });
  /** 잠금 명령을 띄운다 — { p, 글(), 닫힘 }. */
  판.잡기 = (id, { 대기초 = 30, 슬롯 = null, 슬롯범위 = null, 범위기본 = false } = {}) => {
    const p = spawn(배시, ['-c', 원격.멀티슬롯잠금명령(id, 대기초, { ...자리, 슬롯, 슬롯범위, 범위기본 })], { env, cwd: 집, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
    let 글 = '', 오류 = '';
    p.stdout.on('data', x => { 글 += x; });
    p.stderr.on('data', x => { 오류 += x; });
    p.stdin.on('error', () => {});
    const 닫혔다 = new Promise(끝 => p.once('close', code => 끝(code)));
    t.after(() => { try { p.kill('SIGKILL'); } catch { /* 끝났다 */ } });
    return { p, 글: () => 글, 오류: () => 오류, 닫힘: (ms = 60000) => 기한(닫혔다, ms, `잠금 명령(${id})이 닫히지 않았다`) };
  };
  판.쥐기 = async (id, 덧) => { const j = 판.잡기(id, 덧); await 나올때까지(j.글, /^@@LOCKED$/m); j.슬롯 = Number(/^@@SLOT (\d+)$/m.exec(j.글())?.[1]); return j; };
  판.놓기 = async (j, { 깨끗 = true } = {}) => { j.p.stdin.end(깨끗 ? '@@CLEAN_RELEASE\n' : ''); return j.닫힘(); };
  return 판;
}

test('슬롯 잠금 · 두 작업은 서로 다른 슬롯을 쥐고, 잡자마자 coding.dirty와 coding.owner를 남기며, 그 슬롯 자리의 명령만 통과한다', 끝까지, async t => {
  const 판 = 슬롯판(t);
  const 가 = await 판.쥐기('c-a1');
  const 나 = await 판.쥐기('c-b2');
  assert.deepEqual([가.슬롯, 나.슬롯], [1, 2]);
  for (const [j, id] of [[가, 'c-a1'], [나, 'c-b2']]) {
    assert.ok(있음(판.집, `slots-lock/slot-${j.슬롯}/coding.dirty`), 'eager coding.dirty가 없다(Fable P1 #6)');
    assert.equal(읽기(판.집, `slots-lock/slot-${j.슬롯}/coding.owner`), id);
  }
  assert.ok(!있음(판.집, 'claude-lock/coding.owner'), '8슬롯인데 단일 슬롯 잠금을 쥐었다');
  // 슬롯 자리의 통제 명령은 그 슬롯을 쥔 작업만 통과한다(다른 슬롯 자리로 부르면 92).
  const 자리1 = 원격.슬롯자리만들기(판.자리, 1), 자리2 = 원격.슬롯자리만들기(판.자리, 2);
  assert.equal(자리1.실행사용자, 'claude-worker-1');
  const 됨 = 판.셸(원격.멈추기명령('c-a1', 자리1));
  assert.match(됨.stdout, /^@@STOPPED_OK$/m, 됨.stderr);
  assert.ok(!있음(판.집, 'slots-lock/slot-1/coding.dirty'), '프로세스 0개를 확인했는데 coding.dirty가 남았다');
  assert.equal(판.셸(원격.멈추기명령('c-a1', 자리2)).status, 92, '남의 슬롯 자리에서 통제 명령이 돌았다');
  assert.equal(판.셸(원격.멈추기명령('c-b2', 자리1)).status, 92);
  await 판.놓기(가); await 판.놓기(나);
  assert.ok(!있음(판.집, 'slots-lock/slot-1/coding.owner') && !있음(판.집, 'slots-lock/slot-2/coding.owner'));
});

test('슬롯 잠금 · coding.dirty가 남은 슬롯은 깨끗한 슬롯이 없을 때만 고르고, 8슬롯이 모두 쓰이면 @@WAIT 뒤 기다렸다가 빈 슬롯을 쥔다', 끝까지, async t => {
  const 판 = 슬롯판(t);
  for (const n of [1, 2]) 쓰기(판.집, `slots-lock/slot-${n}/coding.dirty`, '');
  const 첫 = await 판.쥐기('c-first');
  assert.equal(첫.슬롯, 3, '깨끗한 슬롯보다 coding.dirty가 남은 슬롯을 먼저 골랐다');
  await 판.놓기(첫);
  for (const n of 슬롯들) 쓰기(판.집, `slots-lock/slot-${n}/coding.dirty`, '');
  const 더러움 = await 판.쥐기('c-dirty');
  assert.equal(더러움.슬롯, 1, '모두 coding.dirty면 차례대로 고른다');
  await 판.놓기(더러움);
  for (const n of 슬롯들) fs.rmSync(path.join(판.집, 'slots-lock', `slot-${n}`, 'coding.dirty'), { force: true });
  // 8개를 모두 쥔다.
  const 쥔것 = [];
  for (const n of 슬롯들) 쥔것.push(await 판.쥐기(`c-hold${n}`));
  assert.deepEqual(쥔것.map(j => j.슬롯).sort((a, b) => a - b), 슬롯들);
  // 아홉째는 @@WAIT를 한 번 내고 기다리다 시간이 다 되면 75로 끝난다.
  const 넘침 = 판.잡기('c-over', { 대기초: 2 });
  assert.equal(await 넘침.닫힘(), 75);
  assert.equal((넘침.글().match(/^@@WAIT$/gm) || []).length, 1);
  assert.ok(!/@@LOCKED/.test(넘침.글()));
  // 기다리는 사이 하나가 비면 그 슬롯을 쥔다.
  const 기다림 = 판.잡기('c-wait', { 대기초: 30 });
  await 나올때까지(기다림.글, /^@@WAIT$/m);
  await 판.놓기(쥔것[5]);
  await 나올때까지(기다림.글, /^@@LOCKED$/m);
  assert.match(기다림.글(), new RegExp(`^@@SLOT ${쥔것[5].슬롯}$`, 'm'));
  await 판.놓기(기다림);
  for (const j of 쥔것.filter((_, i) => i !== 5)) await 판.놓기(j);
});

test('슬롯 잠금 · 끊기면 그 슬롯의 claude-worker-N만 멈추고 그 슬롯의 이 작업 로그인만 지운다(다른 슬롯의 프로세스 · 로그인은 그대로)', 끝까지, async t => {
  const 판 = 슬롯판(t);
  const 가 = await 판.쥐기('c-a1');
  const 나 = await 판.쥐기('c-b2');
  for (const w of ['claude-worker-1', 'claude-worker-2', 'claude-worker']) 쓰기(판.집, `alive/${w}`, '');
  쓰기(판.집, 'slots-ram/slot-1/c-a1-1/.credentials.json', 'x');
  쓰기(판.집, 'slots-ram/slot-1/c-a1-2/.credentials.json', 'x');
  쓰기(판.집, 'slots-ram/slot-2/c-b2-1/.credentials.json', 'x');
  쓰기(판.집, 'ram/c-old-1/.credentials.json', 'x');
  쓰기(판.집, 'slots-lock/slot-1/.base-index.c-a1', 'i');
  // @@CLEAN_RELEASE 없이 끊긴다.
  assert.equal(await 판.놓기(가, { 깨끗: false }), 0);
  assert.match(가.글(), /^@@RELEASED$/m);
  assert.ok(!있음(판.집, 'alive/claude-worker-1'), '끊긴 슬롯의 프로세스를 멈추지 않았다');
  assert.ok(있음(판.집, 'alive/claude-worker-2') && 있음(판.집, 'alive/claude-worker'), '다른 슬롯이나 단일 슬롯의 프로세스를 멈췄다');
  assert.deepEqual(fs.readdirSync(path.join(판.집, 'slots-ram', 'slot-1')), []);
  assert.deepEqual(fs.readdirSync(path.join(판.집, 'slots-ram', 'slot-2')), ['c-b2-1'], '다른 슬롯의 로그인을 지웠다');
  assert.deepEqual(fs.readdirSync(path.join(판.집, 'ram')), ['c-old-1'], '단일 슬롯의 로그인을 지웠다');
  assert.ok(!있음(판.집, 'slots-lock/slot-1/.base-index.c-a1') && !있음(판.집, 'slots-lock/slot-1/coding.dirty'));
  assert.ok(판.기록줄().every(x => / claude-worker-1$/.test(x)), JSON.stringify(판.기록줄()));
  assert.ok(판.기록줄().length > 0);
  // 다른 작업은 그대로 쥐고 있다.
  assert.equal(읽기(판.집, 'slots-lock/slot-2/coding.owner'), 'c-b2');
  await 판.놓기(나);
});

test('슬롯 잠금 · 준비 표식이 없으면 단일 슬롯(claude-worker)으로 돌아가고, --슬롯을 줬으면 90 · 주면 그 슬롯만 기다린다', 끝까지, async t => {
  const 없음 = 슬롯판(t, { 준비: false });
  const 옛 = await 없음.쥐기('c-legacy');
  assert.match(옛.글(), /^@@SLOT legacy$/m);
  assert.ok(Number.isNaN(옛.슬롯));
  assert.equal(읽기(없음.집, 'claude-lock/coding.owner'), 'c-legacy');
  assert.deepEqual(fs.readdirSync(path.join(없음.집, 'slots-lock', 'slot-1')), [], '표식이 없는데 슬롯 자리를 건드렸다');
  await 없음.놓기(옛);
  const 지정 = 없음.잡기('c-want', { 슬롯: 3 });
  assert.equal(await 지정.닫힘(), 90);
  assert.ok(!/@@LOCKED/.test(지정.글()));
  // 표식이 링크면 믿지 않는다.
  if (!윈도우) {
    const 링크 = 슬롯판(t, { 준비: false });
    fs.writeFileSync(path.join(링크.집, 'real.ready'), '8\n');
    fs.symlinkSync(path.join(링크.집, 'real.ready'), path.join(링크.집, 'slots.ready'));
    const j = await 링크.쥐기('c-link');
    assert.match(j.글(), /^@@SLOT legacy$/m);
    await 링크.놓기(j);
  }
  // --슬롯 N은 그 슬롯만 본다(비어 있는 다른 슬롯으로 가지 않는다).
  const 판 = 슬롯판(t);
  const 셋 = await 판.쥐기('c-three', { 슬롯: 3 });
  assert.equal(셋.슬롯, 3);
  const 또셋 = 판.잡기('c-three2', { 슬롯: 3, 대기초: 2 });
  assert.equal(await 또셋.닫힘(), 75);
  await 판.놓기(셋);
});

test('슬롯 잠금 · 명령은 운영 자리로 7,900바이트 아래이고 bash 문법이 맞다 · 운영 밖에서는 슬롯 자리 말고 다른 자리를 받지 않는다', { skip: 배시 ? false : 'bash가 없다' }, () => {
  const id = `c-${'a'.repeat(62)}`;
  const 운영 = { 인증루트: 원격.인증뿌리, 잠금루트: 원격.잠금뿌리, 작업루트: 원격.작업뿌리, 미러루트: 원격.미러뿌리, 노드캐시: 원격.노드캐시뿌리,
    슬롯잠금루트: 원격.슬롯잠금뿌리, 슬롯작업루트: 원격.슬롯작업뿌리, 슬롯인증루트: 원격.슬롯로그인뿌리, 슬롯준비표식: 원격.슬롯준비표식 };
  const 슬 = 원격.슬롯자리만들기(운영, 8);
  const 명령들 = {
    잠금: 원격.멀티슬롯잠금명령(id, 900, 운영), 잠금지정: 원격.멀티슬롯잠금명령(id, 900, { ...운영, 슬롯: 8 }),
    잠금실시간기본: 원격.멀티슬롯잠금명령(id, 900, { ...운영, 슬롯범위: 원격.실시간기본범위, 범위기본: true }),
    준비: 원격.준비명령({ 작업ID: id, 머리: 'a'.repeat(64), 원본주소: 'https://github.com/a/b.git', ...슬 }), 동기화: 원격.동기화명령({ 작업ID: id, 머리: 'a'.repeat(64), ...슬 }),
    작업본: 원격.작업본명령({ 작업ID: id, 머리: 'a'.repeat(64), 앞길: '가'.repeat(100), ...슬 }), 변경쓰기: 원격.변경쓰기명령(id, 슬),
    작업본비움: 원격.작업본명령({ 작업ID: id, 머리: 'a'.repeat(64), 앞길: '가'.repeat(100), 꺼냄: false, ...슬 }), 슬롯동기화: 원격.슬롯동기화명령({ 작업ID: id, 머리: 'a'.repeat(64), ...슬 }),
    비정상단일: 원격.비정상정리확인명령(id, 0, 슬),
    쓰기: 원격.로그인쓰기명령(id, { 시도: 999, ...슬 }), 회수: 원격.로그인회수명령(id, { 시도: 999, ...슬 }), 멈추기: 원격.멈추기명령(id, 슬),
    정리: 원격.정리명령(id, { 남김: false, ...슬 }), 되받기: 원격.회수명령(id, 슬), 점검: 원격.점검글(운영), 비정상: 원격.비정상정리확인명령(id, 8, 슬),
    클로드: 원격.클로드명령({ 작업ID: id, 앞길: '가'.repeat(100), args: ['-p', '--model', 'claude-opus-5-6'], 한도초: 21660, ...슬 }),
  };
  for (const [이름, 글] of Object.entries(명령들)) {
    assert.ok(원격.원격명령(글).length < 7900, `${이름} ${원격.원격명령(글).length}`);
    const r = 배시돌기(['-n', '-s'], { input: 글 });
    assert.equal(r.status, 0, `${이름}: ${r.stderr}`);
    if (!['잠금', '잠금지정', '잠금실시간기본', '점검', '비정상', '비정상단일'].includes(이름)) {
      assert.ok(글.includes("LOCK_DIR='/opt/synk-worker/claude-slots-lock/slot-8'"), 이름);
      assert.ok(!글.replace(/claude-worker-8/g, '').includes('claude-worker'), `${이름}에 다른 실행 주체가 있다`);
    }
  }
  assert.ok(명령들.작업본.includes("JOBS_ROOT='/opt/synk-worker/claude-slots-jobs/slot-8'") && 명령들.쓰기.includes("AUTH_ROOT='/dev/shm/synk-claude-slots-auth/slot-8'"));
  // 운영 밖에서는 정해진 자리와 그 slot-1..8 말고는 받지 않는다.
  const 원래 = process.env.NODE_TEST_CONTEXT;
  delete process.env.NODE_TEST_CONTEXT;
  try {
    assert.doesNotThrow(() => 원격.로그인쓰기명령('c-1', 원격.슬롯자리만들기(운영, 1)));
    assert.throws(() => 원격.로그인쓰기명령('c-1', { ...원격.슬롯자리만들기(운영, 1), 잠금루트: '/opt/synk-worker/claude-slots-lock/slot-9' }), /claude-lock/);
    assert.throws(() => 원격.로그인쓰기명령('c-1', { ...원격.슬롯자리만들기(운영, 1), 작업루트: '/opt/synk-worker/claude-slots-jobs/slot-1/../x' }), /claude-jobs/);
    assert.throws(() => 원격.멀티슬롯잠금명령('c-1', 5, { ...운영, 슬롯준비표식: '/tmp/ready' }), /synk-claude-slots\.ready/);
    assert.throws(() => 원격.멀티슬롯잠금명령('c-1', 5, { ...운영, 슬롯잠금루트: '/tmp/x' }), /claude-slots-lock/);
    assert.throws(() => 원격.로그인쓰기명령('c-1', { ...원격.슬롯자리만들기(운영, 1), 미러잠금루트: '/opt/synk-worker/claude-slots-lock/slot-1' }), /claude-lock/);
    assert.throws(() => 원격.로그인쓰기명령('c-1', { ...운영, 실행사용자: 'root' }), /실행 사용자/);
    assert.throws(() => 원격.로그인쓰기명령('c-1', { ...운영, 실행사용자: 'claude-worker-9' }), /실행 사용자/);
  } finally { if (원래 === undefined) delete process.env.NODE_TEST_CONTEXT; else process.env.NODE_TEST_CONTEXT = 원래; }
});

// ── 3) 미러 동시성 · TMPDIR ──────────────────────────────────────────
test('미러 · 모든 슬롯이 함께 쓰는 .mirror.lock 아래에서만 미러에 쓰고, 자동 gc · maintenance를 끄며, 작업마다 따로인 TMPDIR을 준다', () => {
  const 바탕 = { 인증루트: '/x/ram', 잠금루트: '/x/claude-lock', 작업루트: '/x/jobs', 미러루트: '/x/m.git', 노드캐시: '/x/nc', 슬롯잠금루트: '/x/sl', 슬롯작업루트: '/x/sj', 슬롯인증루트: '/x/sa' };
  const 슬 = 원격.슬롯자리만들기(바탕, 4);
  assert.deepEqual([슬.실행사용자, 슬.잠금루트, 슬.미러잠금루트, 슬.인증루트, 슬.작업루트, 슬.슬롯], ['claude-worker-4', '/x/sl/slot-4', '/x/claude-lock', '/x/sa/slot-4', '/x/sj/slot-4', 4]);
  assert.equal(원격.슬롯자리만들기(바탕, null).미러잠금루트, '/x/claude-lock');
  const 잠금줄 = 'flock -w 300 9 && ';
  const 잠금자리 = '9>>"$MIRROR_LOCK_DIR/.mirror.lock"';
  const 작업본 = 원격.작업본명령({ 작업ID: 'c-1', 머리: 'a'.repeat(40), 앞길: '', ...슬 });
  assert.ok(작업본.includes(`(umask 022; ${잠금줄}git -C "$M" update-ref refs/synk-claude/slot-4/c-1 ${'a'.repeat(40)}) ${잠금자리}`), 작업본);
  assert.ok(작업본.includes("MIRROR_LOCK_DIR='/x/claude-lock'"), '슬롯 작업이 슬롯 자리의 미러 잠금을 쓴다');
  const 정리 = 원격.정리명령('c-1', { 남김: false, ...슬 });
  // 끝 정리는 미러 잠금을 5초만 기다린다(CB6) — 다른 슬롯의 긴 fetch로 정리가 시간 한도를 넘지 않게.
  assert.ok(정리.includes(`(umask 022; flock -w 5 9 && git -C "$MIRROR" update-ref -d refs/synk-claude/slot-4/c-1) ${잠금자리} 2>/dev/null || true`), 정리);
  assert.ok(원격.버린작업치우기.includes(`(umask 022; ${잠금줄}git -C "$MIRROR" update-ref -d "refs/synk-claude/\${d##*/}") ${잠금자리}`));
  const 준비 = 원격.준비명령({ 작업ID: 'c-1', 머리: 'a'.repeat(40), 원본주소: 'https://github.com/a/b.git', ...슬 });
  assert.ok(준비.includes(`) ${잠금자리}`) && 준비.includes('git -C "$M" config maintenance.auto false') && 준비.includes('git -C "$M" config gc.auto 0'));
  assert.ok(준비.includes('timeout 300 env GIT_TERMINAL_PROMPT=0 git -C "$M" fetch') && 준비.includes('timeout 20 env GIT_TERMINAL_PROMPT=0'), '원본에서 받을 때 시간 한도가 없다');
  assert.ok(준비.includes('sudo -n -u claude-worker-4 true'));
  assert.ok(원격.동기화명령({ 작업ID: 'c-1', 머리: 'a'.repeat(40), ...슬 }).includes(`) ${잠금자리}`));
  // TMPDIR — 작업본이 $JOB_DIR/tmp(700)를 만들어 그 슬롯 사용자에게 넘기고, claude는 그 TMPDIR로 돈다.
  차례로(작업본, ['mkdir -m 700 "$JOB_DIR/tmp"', 'sudo -n chown claude-worker-4:claude-worker-4 "$JOB_DIR" "$JOB_DIR/home"', 'sudo -n chown claude-worker-4:claude-worker-4 "$JOB_DIR/tmp" </dev/null && sudo -n chmod 700 "$JOB_DIR/tmp"', 'sudo -n -u claude-worker-4 env -i HOME="$JOB_DIR/home" PATH="$PATH" /bin/sh -c'], 'TMPDIR');
  const 클로드 = 원격.클로드명령({ 작업ID: 'c-1', 앞길: '', args: ['-p'], 한도초: 60, ...슬 });
  assert.ok(클로드.includes(`sudo -n -u claude-worker-4 env -i HOME="$JOB_DIR/home" PATH="$PATH" CLAUDE_CONFIG_DIR="$AUTH_DIR" SYNK_REMOTE_JOB=c-1 DISABLE_AUTOUPDATER=1 /bin/sh -c 'cd "$1" || exit 97; shift; exec "$@"' sh "$JOB_DIR/work" env TMPDIR="$JOB_DIR/tmp" timeout -k 30 60 claude '-p'`), 클로드);
  // 로그인 자리는 그 슬롯 사용자에게만 넘긴다(700 · 파일 0600).
  const 쓰기 = 원격.로그인쓰기명령('c-1', { 시도: 2, ...슬 });
  assert.ok(쓰기.includes('mkdir -m 700 "$AUTH_DIR" && sudo -n chown claude-worker-4:claude-worker-4 "$AUTH_DIR"') && 쓰기.includes('mode:0o600'));
  // 단일 슬롯 멈추기 함수는 예전 글 그대로다.
  assert.equal(원격.멈추기함수만들기(), 원격.멈추기함수);
  assert.equal(원격.멈추기함수만들기('claude-worker-4'), 원격.멈추기함수.replaceAll('claude-worker', 'claude-worker-4'));
});

// ── 4) 계정 임대 ─────────────────────────────────────────────────────
function 임대판(t, n = 3) {
  const d = 방(t, 'lease');
  const db = path.join(d, 'pin.sqlite');
  const 계정들 = Array.from({ length: n }, (_, i) => {
    const 이름 = ['hoyoointernational', 'bbb', 'ccc', 'ddd'][i];
    const configDir = path.join(d, `claude-${이름}`);
    fs.mkdirSync(configDir);
    return { 이름, configDir, email: `${이름}@example.com`, orgId: `org-${이름}`, folder: `claude-${이름}` };
  });
  const 행들 = () => { const x = new DatabaseSync(db); try { return x.prepare('SELECT * FROM account_leases ORDER BY acquired_at, alias').all(); } finally { x.close(); } };
  const 더러움 = () => { const x = new DatabaseSync(db); try { return x.prepare('SELECT * FROM account_dirty').all(); } finally { x.close(); } };
  const 고치기 = (sql, ...v) => { const x = new DatabaseSync(db); try { x.prepare(sql).run(...v); } finally { x.close(); } };
  return { d, db, 계정들, 행들, 더러움, 고치기 };
}

test('계정 임대 · 한 작업은 고정 계정을 먼저 빌리고, 동시에 도는 세 작업은 서로 다른 계정을 빌리며, 고정(active_pin)은 그대로다', t => {
  const 판 = 임대판(t, 3);
  // 고정 계정은 후보의 둘째(bbb)다 — 배열 순서가 아니라 고정을 먼저 빌리는지 본다(GA4).
  const 고정계정 = 판.계정들[1];
  assert.ok(오푸스.고정계정저장(판.db, 고정계정));
  const 앞고정 = 오푸스.고정계정읽기(판.db);
  const 차례 = 오푸스.계정차례({}, { 검사: 판.계정들.map((a, i) => ({ ...a, 상태: 'ok', 사유: null, 사용률: 10 * (i + 1), 세션사용률: null })), 고정: 앞고정 });
  assert.deepEqual(차례.map(a => a.이름), ['bbb', 'hoyoointernational', 'ccc']);
  const 하나 = 원격.계정임대잡기(판.db, { 후보목록: 차례, 작업ID: 'c-one' });
  assert.equal(하나.계정.이름, 'bbb');
  assert.equal(하나.열쇠, 원격.계정열쇠(고정계정));
  assert.deepEqual(하나.건너뛴점유, []);
  const 둘 = 원격.계정임대잡기(판.db, { 후보목록: 차례, 작업ID: 'c-two' });
  const 셋 = 원격.계정임대잡기(판.db, { 후보목록: 차례, 작업ID: 'c-three' });
  assert.deepEqual([둘.계정.이름, 셋.계정.이름], ['hoyoointernational', 'ccc']);
  assert.deepEqual(둘.건너뛴점유, [{ 이름: 'bbb', 작업: 'c-one' }]);
  const 넷 = 원격.계정임대잡기(판.db, { 후보목록: 차례, 작업ID: 'c-four' });
  assert.equal(넷.계정, null);
  assert.equal(넷.건너뛴점유.length, 3);
  // 고정 계정을 다른 작업이 쓰고 있어 2 · 3순위를 빌려도 고정은 지우지도 바꾸지도 않는다.
  assert.deepEqual(오푸스.고정계정읽기(판.db), 앞고정);
  assert.equal(new Set(판.행들().map(r => r.lease_id)).size, 3);
  assert.ok(판.행들().every(r => r.pid === process.pid && r.host === os.hostname() && r.slot === null));
  // 서버 슬롯을 잡으면 적고, 놓으면 그 계정을 다음 작업이 빌린다.
  assert.equal(원격.임대슬롯기록(판.db, 둘.열쇠, 둘.leaseId, 5), true);
  assert.equal(판.행들().find(r => r.job_id === 'c-two').slot, 5);
  assert.equal(원격.계정임대풀기(판.db, 하나.열쇠, 'not-mine'), false, '남의 세대로 임대를 놓았다');
  assert.equal(원격.계정임대풀기(판.db, 하나.열쇠, 하나.leaseId), true);
  // 슬롯 번호는 빌리는 INSERT에서 함께 적는다(GB6).
  assert.equal(원격.계정임대잡기(판.db, { 후보목록: 차례, 작업ID: 'c-four', 슬롯: 7 }).계정.이름, 'bbb');
  assert.equal(판.행들().find(r => r.job_id === 'c-four').slot, 7);
  // 점검용 목록에는 별칭과 슬롯만 있다(계정 폴더 · 이메일 없음).
  const 목록 = 원격.임대목록(판.db);
  assert.deepEqual(목록.map(x => [x.별칭, x.작업, x.슬롯, x.살아있음]).sort(), [['bbb', 'c-four', 7, true], ['ccc', 'c-three', null, true], ['hoyoointernational', 'c-two', 5, true]]);
  assert.ok(!/example\.com|claude-/.test(JSON.stringify(목록)));
});

test('계정 임대 · 여러 프로세스가 한꺼번에 빌려도 한 계정을 둘이 빌리지 않는다(BEGIN IMMEDIATE)', async t => {
  const 판 = 임대판(t, 4);
  const 도구 = 길(path.join(__dirname, '..', 'tools', '원격오푸스워커.js'));
  const 글 = `const r=require(${JSON.stringify(도구)});const a=JSON.parse(process.argv[1]);const x=r.계정임대잡기(${JSON.stringify(판.db)},{후보목록:a,작업ID:process.argv[2],pid:process.ppid});console.log(x.계정?x.계정.이름:'none')`;
  const 자식들 = Array.from({ length: 6 }, (_, i) => new Promise(끝 => {
    const p = spawn(process.execPath, ['-e', 글, JSON.stringify(판.계정들), `c-p${i}`], { stdio: ['ignore', 'pipe', 'inherit'], windowsHide: true });
    let o = ''; p.stdout.on('data', x => { o += x; }); p.once('close', code => 끝({ code, o: o.trim() }));
  }));
  const 끝들 = await Promise.all(자식들);
  // 모두 잘 끝났고(GA5), 낸 값은 계정 별칭이거나 none뿐이다.
  assert.deepEqual(끝들.map(x => x.code), [0, 0, 0, 0, 0, 0], JSON.stringify(끝들));
  const 답 = 끝들.map(x => x.o);
  const 별칭들 = new Set([...판.계정들.map(a => a.이름), 'none']);
  assert.ok(답.every(x => 별칭들.has(x)), JSON.stringify(답));
  const 빌림 = 답.filter(x => x !== 'none');
  assert.equal(빌림.length, 4, JSON.stringify(답));
  assert.equal(new Set(빌림).size, 4, `한 계정을 둘이 빌렸다: ${JSON.stringify(답)}`);
  assert.equal(판.행들().length, 4);
});

test('계정 임대 · 이 PC의 살아 있는 작업은 heartbeat가 오래돼도 빼앗지 않고(P0 #2), 죽은 PID만 회수해 account_dirty에 남긴다(P1 #3) · 다른 PC는 24시간이 지나야 회수한다', t => {
  const 판 = 임대판(t, 3);
  const [가, 나, 다] = 판.계정들;
  // 살아 있는 이 PC의 작업 — 절전이나 긴 동기 SSH로 heartbeat가 하루 넘게 멈췄다.
  const 산 = 원격.계정임대잡기(판.db, { 후보목록: [가], 작업ID: 'c-alive' });
  판.고치기('UPDATE account_leases SET heartbeat_at = ?, acquired_at = ? WHERE job_id = ?', '2000-01-01T00:00:00.000Z', '2000-01-01T00:00:00.000Z', 'c-alive');
  const 다음 = 원격.계정임대잡기(판.db, { 후보목록: 판.계정들, 작업ID: 'c-next' });
  assert.equal(다음.계정.이름, 'bbb', '살아 있는 작업의 임대를 heartbeat만 보고 빼앗았다');
  assert.ok(원격.임대유효확인(판.db, 산.열쇠, 산.leaseId));
  assert.deepEqual(판.더러움(), []);
  // 죽은 PID(같은 PC) — 슬롯 3에서 돌다 죽었다. 다음 작업이 회수하고 그 이력을 받는다.
  const 죽을 = 원격.계정임대잡기(판.db, { 후보목록: [다], 작업ID: 'c-dead', pid: 4194301 });
  원격.임대슬롯기록(판.db, 죽을.열쇠, 죽을.leaseId, 3);
  const 살아있나 = pid => pid !== 4194301 && 원격.프로세스살아있나(pid);
  const 회수 = 원격.계정임대잡기(판.db, { 후보목록: [다], 작업ID: 'c-taker', 살아있나 });
  assert.equal(회수.계정.이름, 'ccc');
  assert.deepEqual({ ...회수.비정상회수이력, marked_at: undefined }, { last_job_id: 'c-dead', last_slot: 3, marked_at: undefined });
  assert.equal(원격.임대유효확인(판.db, 죽을.열쇠, 죽을.leaseId), false, '회수한 임대의 세대가 아직 유효하다');
  assert.equal(판.더러움().length, 1);
  // 임대를 놓는 것만으로는 비정상 회수 이력을 지우지 않는다(GB4 · CB3) — 그 정리를 확인한 이력(같은 marked_at)만 이력지우기로 지운다.
  assert.equal(원격.계정임대풀기(판.db, 회수.열쇠, 회수.leaseId), true);
  assert.equal(판.더러움().length, 1, '임대를 놓으며 확인하지 않은 비정상 회수 이력을 지웠다');
  assert.equal(원격.이력지우기(판.db, 회수.열쇠, '1999-01-01T00:00:00.000Z'), false, '다른 때의 이력을 지웠다');
  assert.equal(원격.이력지우기(판.db, 회수.열쇠, 회수.비정상회수이력.marked_at), true);
  assert.deepEqual(판.더러움(), []);
  // 다른 PC — heartbeat 23시간은 두고, 25시간이면 회수한다(이력 남김).
  원격.계정임대풀기(판.db, 다음.열쇠, 다음.leaseId);
  const 남 = 원격.계정임대잡기(판.db, { 후보목록: [나], 작업ID: 'c-remote', host: 'other-pc', pid: 1 });
  판.고치기('UPDATE account_leases SET heartbeat_at = ? WHERE job_id = ?', new Date(Date.now() - 23 * 3600e3).toISOString(), 'c-remote');
  assert.equal(원격.계정임대잡기(판.db, { 후보목록: [나], 작업ID: 'c-local' }).계정, null, '다른 PC의 살아 있을 수 있는 임대를 빼앗았다');
  판.고치기('UPDATE account_leases SET heartbeat_at = ? WHERE job_id = ?', new Date(Date.now() - 25 * 3600e3).toISOString(), 'c-remote');
  const 넘김 = 원격.계정임대잡기(판.db, { 후보목록: [나], 작업ID: 'c-local' });
  assert.equal(넘김.계정.이름, 'bbb');
  assert.equal(넘김.비정상회수이력.last_job_id, 'c-remote');
  assert.equal(원격.임대유효확인(판.db, 남.열쇠, 남.leaseId), false);
  // 심장 · 슬롯 기록은 내 세대만 고친다.
  assert.equal(원격.임대심장(판.db, 넘김.열쇠, 'stolen'), false);
  assert.equal(원격.임대심장(판.db, 넘김.열쇠, 넘김.leaseId), true);
  assert.equal(원격.임대슬롯기록(판.db, 넘김.열쇠, 'stolen', 2), false);
});

test('계정 임대 · 비정상 정리 확인 명령은 죽은 작업이 슬롯을 쥐고 있거나 정리 중이면 @@STALE, 비었거나 다른 작업이 쥐었으면 @@CLEAR', 끝까지, async t => {
  const 판 = 슬롯판(t);
  const 본다 = (죽은, 슬롯) => 판.셸(원격.비정상정리확인명령(죽은, 슬롯, 판.자리)).stdout.trim();
  assert.equal(본다('c-dead', 3), '@@CLEAR', '아무도 쓰지 않은 슬롯');
  const 죽은 = await 판.쥐기('c-dead', { 슬롯: 3 });
  assert.equal(본다('c-dead', 3), '@@STALE', '죽은 작업이 아직 쥐고 있다');
  // 표시만 지웠고 잠금 셸이 아직 정리 중(잠금이 쥐여 있음)이면 STALE.
  fs.rmSync(path.join(판.집, 'slots-lock', 'slot-3', 'coding.owner'));
  assert.equal(본다('c-dead', 3), '@@STALE');
  await 판.놓기(죽은, { 깨끗: false });
  assert.equal(본다('c-dead', 3), '@@CLEAR');
  const 새 = await 판.쥐기('c-new', { 슬롯: 3 });
  // 넘겨받은 작업이 준비(멈추기)를 마쳐 eager coding.dirty를 지우기 전에는 아직 확인되지 않았다(GA9).
  assert.equal(본다('c-dead', 3), '@@STALE', '넘겨받은 작업의 coding.dirty가 남았는데 CLEAR');
  fs.rmSync(path.join(판.집, 'slots-lock', 'slot-3', 'coding.dirty'));
  assert.equal(본다('c-dead', 3), '@@CLEAR', '다른 작업이 쥐었으면 앞 작업은 정리를 마쳤다');
  await 판.놓기(새);
  // 단일 슬롯(0)은 단일 슬롯 잠금 자리를 본다.
  const 옛 = 슬롯판(t, { 준비: false });
  const 옛잠금 = await 옛.쥐기('c-old');
  assert.equal(옛.셸(원격.비정상정리확인명령('c-old', 0, 옛.자리)).stdout.trim(), '@@STALE');
  await 옛.놓기(옛잠금);
  assert.equal(옛.셸(원격.비정상정리확인명령('c-old', 0, 옛.자리)).stdout.trim(), '@@CLEAR');
});

// ── 5) 인자 · 점검 ───────────────────────────────────────────────────
test('인자 · --슬롯 1~8만 받고, 이 PC에서 대신 돌 때는 값까지 뺀다', () => {
  assert.equal(원격.인자읽기([]).슬롯, null);
  assert.equal(원격.인자읽기(['--슬롯', '3']).슬롯, 3);
  for (const 나쁨 of [['--슬롯'], ['--슬롯', '0'], ['--슬롯', '9'], ['--슬롯', 'x'], ['--슬롯', '1.5'], ['--슬롯', '-1']]) assert.throws(() => 원격.인자읽기(나쁨), { 종료: 2 }, 나쁨.join(' '));
  assert.deepEqual(원격.로컬인자(['--model', 'm', '--슬롯', '3', '--유지', '--', '--슬롯', '3']), ['--model', 'm', '--', '--슬롯', '3']);
  assert.equal(원격.인자읽기(['--지시문', '--슬롯']).지시문, '--슬롯');
});

test('점검 · 서버의 8슬롯 준비 · 사용 중 수와 빌려 쓰는 계정을 JSON과 사람 글로 낸다(이메일 · 폴더 없음)', async t => {
  const 판 = 임대판(t, 2);
  const 빌림 = 원격.계정임대잡기(판.db, { 후보목록: 판.계정들, 작업ID: 'c-busy' });
  원격.임대슬롯기록(판.db, 빌림.열쇠, 빌림.leaseId, 4);
  const env = { SYNK_OPUS_WORKER_STATE: 판.db };
  const 돌기 = (인자, 답) => 조용히(() => 원격.실행(인자, env, { 열쇠있음: () => true, 일꾼서버: { 서버이름: 'synk-worker-1', 주소얻기: async () => '1.2.3.4' },
    ssh실행: (주소, 명령) => { assert.match(명령, /@@SLOTS/); return { status: 0, stdout: 답, stderr: '' }; } }));
  const 제이 = JSON.parse((await 돌기(['--점검', '--json'], '@@CLAUDE 2.1.400 (Claude Code)\n@@REPO\n@@SLOTS 8/8 2\n@@READY\n')).stdout);
  assert.deepEqual(제이.서버.슬롯, { 전체: 8, 준비: 8, 사용중: 2, 멀티슬롯: true });
  assert.deepEqual(제이.임대중.map(x => [x.별칭, x.작업, x.슬롯]), [['hoyoointernational', 'c-busy', 4]]);
  assert.deepEqual(제이.회수대기, []);
  assert.ok(!/example\.com|configDir|claude-hoyoo/.test(JSON.stringify(제이)));
  const 사람 = await 돌기(['--점검'], '@@CLAUDE 2.1.400 (Claude Code)\n@@SLOTS 8/8 0\n@@READY\n');
  assert.match(사람.stdout, /^슬롯: 8\/8 준비됨 \(사용 중 0\/8\)$/m);
  assert.match(사람.stdout, /^빌려 쓰는 계정: hoyoointernational\(슬롯 4\)$/m);
  // 표식이 없는 서버(옛 시작 스크립트)는 멀티슬롯이 아니라고 낸다.
  const 옛 = JSON.parse((await 돌기(['--점검', '--json'], '@@CLAUDE 2.1.400 (Claude Code)\n@@READY\n')).stdout);
  assert.deepEqual(옛.서버.슬롯, { 전체: 8, 준비: 0, 사용중: 0, 멀티슬롯: false });
  assert.match((await 돌기(['--점검'], '@@CLAUDE x\n@@READY\n')).stdout, /^슬롯: 8슬롯 준비 안 됨/m);
});

test('점검 · 서버 쪽 점검 글은 표식이 있을 때만 내려 보낼 수 있는 슬롯 수와 잠금이 쥐여 있는 슬롯 수를 센다', 끝까지, async t => {
  const 판 = 슬롯판(t);
  // claude-worker-8로는 내려 보내지 못한다.
  fs.writeFileSync(path.join(판.집, 'bin', 'sudo'), '#!/bin/bash\n[ "$3" = claude-worker-8 ] && exit 1\nwhile [ $# -gt 0 ]; do case "$1" in -u) shift 2;; -*) shift;; *) break;; esac; done\nexec "$@"\n', { mode: 0o755 });
  const 가 = await 판.쥐기('c-a');
  const 나 = await 판.쥐기('c-b');
  const 글 = 원격.점검글({ 슬롯잠금루트: 판.자리.슬롯잠금루트, 슬롯준비표식: 판.자리.슬롯준비표식 });
  assert.match(판.셸(글).stdout, /^@@SLOTS 7\/8 2$/m);
  await 판.놓기(가); await 판.놓기(나);
  assert.match(판.셸(글).stdout, /^@@SLOTS 7\/8 0$/m);
  fs.rmSync(path.join(판.집, 'slots.ready'));
  assert.ok(!/@@SLOTS/.test(판.셸(글).stdout), '표식이 없는데 슬롯을 셌다');
});

// ── 6) 처음부터 끝까지(가짜 서버) ─────────────────────────────────────
/** 무대의 가짜 sudo · ps · pkill · id가 claude-worker-1..8도 claude-worker 구역의 사용자로 다루게 하고, 가짜 findmnt가 슬롯 로그인 자리도 noswap으로 답하게 한다. */
function 슬롯무대(t, { 준비 = true } = {}) {
  const 판 = 무대(t);
  const 집 = 길(판.서버집), 러너 = 길(판.러너집);
  const pid기록 = `${러너}/claude-worker.pids`;
  const sudo = 가짜sudo(집, 길(path.join(판.러너집, 'sudo.log')), pid기록).replace('[ "$u" = claude-worker ] || exit 1', 'case "$u" in claude-worker|claude-worker-[1-8]) ;; *) exit 1;; esac');
  const ps = 가짜ps(집, pid기록)
    .replace('if [ "$*" != "-u claude-worker -o pid=,stat=" ]; then exec /usr/bin/ps "$@"; fi', 'case "$*" in "-u claude-worker -o pid=,stat="|"-u claude-worker-"[1-8]" -o pid=,stat=") ;; *) exec /usr/bin/ps "$@";; esac')
    .replace('if (join(" ", @ARGV) ne "-u claude-worker -o pid=,stat=")', 'if (join(" ", @ARGV) !~ /^-u claude-worker(?:-[1-8])? -o pid=,stat=$/)');
  const pkill = 가짜pkill.replace('[ "$u" = claude-worker ] || exit 2', 'case "$u" in claude-worker|claude-worker-[1-8]) ;; *) exit 2;; esac').replace('ps -u claude-worker -o', 'ps -u "$u" -o');
  const id = '#!/bin/bash\nif [ "$1" = -u ]; then case "$2" in claude-worker) echo 1001; exit 0;; claude-worker-[1-8]) echo $((2000 + ${2##*-})); exit 0;; esac; fi\nexec /usr/bin/id "$@"\n';
  assert.ok(sudo.includes('claude-worker-[1-8]') && pkill.includes('claude-worker-[1-8]') && /claude-worker(-"\[1-8\]"|\(\?:-\[1-8\]\))/.test(ps), '가짜 도구를 슬롯 사용자로 넓히지 못했다');
  const findmnt = 가짜findmnt(`${집}/ram-auth`, `${집}/slots-auth`);
  for (const [이름, 글] of [['sudo', sudo], ['ps', ps], ['pkill', pkill], ['id', id], ['findmnt', findmnt]]) fs.writeFileSync(path.join(판.빈, 이름), 글, { mode: 0o755 });
  판.슬롯덧 = { 테스트슬롯잠금루트: `${러너}/slots-lock`, 테스트슬롯작업루트: `${집}/slots-jobs`, 테스트슬롯인증루트: `${집}/slots-auth`, 테스트슬롯준비표식: `${러너}/slots.ready`, 임대간격ms: 100 };
  for (const n of 슬롯들) {
    fs.mkdirSync(path.join(판.러너집, 'slots-lock', `slot-${n}`), { recursive: true });
    fs.mkdirSync(path.join(판.서버집, 'slots-jobs', `slot-${n}`), { recursive: true });
    fs.mkdirSync(path.join(판.서버집, 'slots-auth', `slot-${n}`), { recursive: true });
  }
  if (준비) fs.writeFileSync(path.join(판.러너집, 'slots.ready'), '8\n');
  판.슬롯작업들 = n => fs.readdirSync(path.join(판.서버집, 'slots-jobs', `slot-${n}`));
  판.슬롯로그인들 = n => fs.readdirSync(path.join(판.서버집, 'slots-auth', `slot-${n}`));
  판.임대행 = () => { const x = new DatabaseSync(판.상태파일); try { return x.prepare('SELECT * FROM account_leases').all(); } catch { return []; } finally { x.close(); } };
  /** 임대 표가 실제로 있는가 — 행이 0개라는 단언이 표가 없어서 통과하지 않게 먼저 본다(GA6). */
  판.임대표있음 = () => { const x = new DatabaseSync(판.상태파일); try { return Boolean(x.prepare("SELECT 1 AS x FROM sqlite_master WHERE type = 'table' AND name = 'account_leases'").get()); } finally { x.close(); } };
  return 판;
}

test('끝까지 · 8슬롯 서버에서 슬롯을 주지 않은 실시간 호출은 우선 차례(5 6 7 8 4 3 2 1)의 첫 슬롯 5를 쥐고 claude-worker-5로 돌며, 그 슬롯 자리만 쓰고 정리한 뒤 계정 임대를 놓는다', 끝까지, async t => {
  const 판 = 슬롯무대(t);
  const r = await 판.돌기({ aaa: { write: { 'n.txt': 'n' } } }, { 덧: 판.슬롯덧 });
  assert.equal(r.code, 0, r.stderr);
  assert.equal(읽기(판.뿌리, 'n.txt'), 'n');
  assert.match(r.stderr, /서버 슬롯 5\/8을 잡았다/);
  const 내려감 = 판.sudo들().filter(x => /^-n -u /.test(x));
  assert.ok(내려감.length > 3 && 내려감.every(x => /^-n -u claude-worker-5 (true|env -i HOME=\S+ PATH=.* )/.test(x)), JSON.stringify(내려감));
  // claude 자체도 슬롯 사용자로 내려가 돌았다(GA7).
  assert.ok(내려감.some(x => /^-n -u claude-worker-5 env -i .* claude -p /.test(x)), JSON.stringify(내려감));
  assert.ok(판.sudo들().some(x => /^-n chown claude-worker-5:claude-worker-5 \S+\/slots-jobs\/slot-5\/c-\S+ \S+\/home$/.test(x)), JSON.stringify(판.sudo들()));
  const 기록 = 판.기록().find(x => x.run);
  assert.match(길(기록.cwd), /\/slots-jobs\/slot-5\/c-[^/]+\/work$/);
  // 슬롯 자리는 정리됐고 단일 슬롯 자리는 건드리지 않았다.
  assert.deepEqual([판.슬롯작업들(5), 판.슬롯로그인들(5)], [[], []]);
  assert.deepEqual([판.작업들(), 판.로그인들()], [[], []]);
  assert.ok(!있음(판.러너집, 'claude-lock/coding.owner') && !있음(판.러너집, 'slots-lock/slot-5/coding.owner'));
  assert.ok(!있음(판.러너집, 'slots-lock/slot-5/coding.dirty'), '정상 정리 뒤 coding.dirty가 남았다');
  // 미러 잠금은 모든 슬롯이 함께 쓰는 단일 슬롯 잠금 자리의 것이다.
  assert.ok(있음(판.러너집, 'claude-lock/.mirror.lock') && !있음(판.러너집, 'slots-lock/slot-5/.mirror.lock'));
  assert.ok(판.임대표있음(), '계정 임대를 하지 않았다');
  assert.deepEqual(판.임대행(), [], '계정 임대를 놓지 않았다');
});

test('끝까지 · P1-15 · 명시 --슬롯범위 1-8은 슬롯 1부터 잡고, 2트랙 예약의 SYNK_REMOTE_ALLOWED_SLOT_RANGE=1-2는 인자를 빼도 그 범위만 쓰며 밖의 --슬롯은 서버를 부르기 전에 종료 2', 끝까지, async t => {
  const 명시 = 슬롯무대(t);
  const r = await 명시.돌기({ aaa: { write: { 'n.txt': 'n' } } }, { 인자: ['--로컬대체', '--슬롯범위', '1-8'], 덧: 명시.슬롯덧 });
  assert.equal(r.code, 0, r.stderr);
  assert.match(r.stderr, /서버 슬롯 1\/8을 잡았다/);
  const 예약 = 슬롯무대(t);
  const r2 = await 예약.돌기({ aaa: { write: { 'n.txt': 'n' } } }, { 환경: { SYNK_REMOTE_ALLOWED_SLOT_RANGE: '1-2' }, 덧: 예약.슬롯덧 });
  assert.equal(r2.code, 0, r2.stderr);
  assert.match(r2.stderr, /서버 슬롯 1\/8을 잡았다/);
  const 밖 = 슬롯무대(t);
  const r3 = await 밖.돌기({ aaa: {} }, { 인자: ['--로컬대체', '--슬롯', '5'], 환경: { SYNK_REMOTE_ALLOWED_SLOT_RANGE: '1-2' }, 덧: 밖.슬롯덧 });
  assert.equal(r3.code, 2, r3.stderr);
  assert.deepEqual(밖.명령들, [], '허용 범위 밖 슬롯인데 서버에 명령을 보냈다');
});

test('끝까지 · P1-15 · 실시간 기본 범위(1-8 · 5~8번 우선 뒤 4→1번)는 8슬롯 준비가 없으면 예전 단일 슬롯으로 내려가지만, 명시 범위는 내려가지 않는다', () => {
  const 실시간 = 원격.멀티슬롯잠금명령('c-1', 5, { 슬롯범위: 원격.실시간기본범위, 범위기본: true });
  assert.match(실시간, /^ {2}for grp in "5 6 7 8" "4 3 2 1"; do$/m);
  assert.match(실시간, /^ {4}for pass in clean dirty; do$/m);
  assert.match(실시간, /^ {6}for c in \$grp; do$/m);
  assert.match(실시간, /; break 4; fi$/m);
  assert.ok(!/break 3/.test(실시간), '두 그룹 루프인데 break 3이 남았다');
  assert.match(실시간, /@@SLOT legacy/);
  // 범위기본이어도 좁은 범위를 넘기면 그 범위 밖으로 새지 않는다.
  const 기본 = 원격.멀티슬롯잠금명령('c-1', 5, { 슬롯범위: { 시작: 5, 끝: 8 }, 범위기본: true });
  assert.match(기본, /^ {4}for c in 5 6 7 8; do$/m);
  assert.ok(!/for grp in/.test(기본) && /break 3/.test(기본), '그룹이 하나뿐이면 예전 한 겹 루프를 쓴다');
  assert.match(기본, /@@SLOT legacy/);
  const 명시 = 원격.멀티슬롯잠금명령('c-1', 5, { 슬롯범위: { 시작: 5, 끝: 8 } });
  assert.ok(!/@@SLOT legacy/.test(명시));
  assert.match(명시, /exit 90/);
});

test('슬롯 잠금 · 실시간 기본 범위는 5~8번이 모두 쓰는 중이면 4번, 4~8번이면 3번을 빌리고, 1~8번이 모두 쓰는 중일 때만 기다리다 75로 끝난다', 끝까지, async t => {
  const 판 = 슬롯판(t);
  const 실시간 = { 슬롯범위: 원격.실시간기본범위, 범위기본: true };
  const 쥔것 = [];
  for (const 기대 of [5, 6, 7, 8]) {
    const j = await 판.쥐기(`c-rt${기대}`, 실시간);
    assert.equal(j.슬롯, 기대, '5~8번을 차례로 먼저 채우지 않았다');
    쥔것.push(j);
  }
  const 넷 = await 판.쥐기('c-rt4', 실시간);
  assert.equal(넷.슬롯, 4, '5~8번이 꽉 찼는데 4번을 빌리지 않았다');
  쥔것.push(넷);
  const 셋 = await 판.쥐기('c-rt3', 실시간);
  assert.equal(셋.슬롯, 3, '4~8번이 꽉 찼는데 3번을 빌리지 않았다');
  쥔것.push(셋);
  for (const 기대 of [2, 1]) {
    const j = await 판.쥐기(`c-rt${기대}`, 실시간);
    assert.equal(j.슬롯, 기대);
    쥔것.push(j);
  }
  // 1~8번이 모두 쓰는 중이면 @@WAIT 뒤 기다리다 75로 끝난다.
  const 넘침 = 판.잡기('c-rt-over', { ...실시간, 대기초: 2 });
  assert.equal(await 넘침.닫힘(), 75, 넘침.오류());
  assert.match(넘침.글(), /^@@WAIT$/m);
  assert.ok(!/@@LOCKED/.test(넘침.글()));
  for (const j of 쥔것) await 판.놓기(j);
  // 5~8번 가운데 하나라도 비면 1~4번보다 그것을 먼저 쥔다.
  const 바깥 = [];
  for (const n of [5, 6, 8]) 바깥.push(await 판.쥐기(`c-pin${n}`, { 슬롯: n }));
  const 일곱 = await 판.쥐기('c-rt7', 실시간);
  assert.equal(일곱.슬롯, 7, '5~8번에 빈 슬롯이 있는데 1~4번을 빌렸다');
  await 판.놓기(일곱);
  for (const j of 바깥) await 판.놓기(j);
});

test('슬롯 잠금 · GA2 · 5번이 coding.dirty만 남은 빈 슬롯이면 깨끗한 4번보다 5번을 먼저 쥐고, 5~8번이 모두 쓰는 중일 때만 공유 그룹에서 clean(3번)을 dirty(4번)보다 먼저 쥔다', 끝까지, async t => {
  const 판 = 슬롯판(t);
  const 실시간 = { 슬롯범위: 원격.실시간기본범위, 범위기본: true };
  // 6 · 7 · 8번은 쓰는 중, 5번은 잠금이 풀린 채 coding.dirty만 남았고, 4번은 깨끗하게 비어 있다.
  const 바깥 = [];
  for (const n of [6, 7, 8]) 바깥.push(await 판.쥐기(`c-hold${n}`, { 슬롯: n }));
  쓰기(판.집, 'slots-lock/slot-5/coding.dirty', '');
  assert.ok(!있음(판.집, 'slots-lock/slot-4/coding.dirty'));
  const 다섯 = await 판.쥐기('c-ga2-5', 실시간);
  assert.equal(다섯.슬롯, 5, `우선 그룹에 dirty 빈 슬롯(5)이 있는데 예약 몫을 잡았다: ${다섯.글()}`);
  assert.match(다섯.글(), /^@@SLOT 5$/m);
  assert.ok(!있음(판.집, 'slots-lock/slot-4/coding.owner'), '4번을 건드렸다');
  // 5~8번이 모두 쓰는 중이고 4번은 dirty, 3번은 clean이면 공유 그룹 안에서도 clean이 먼저다.
  쓰기(판.집, 'slots-lock/slot-4/coding.dirty', '');
  assert.ok(!있음(판.집, 'slots-lock/slot-3/coding.dirty'));
  const 셋 = await 판.쥐기('c-ga2-3', 실시간);
  assert.equal(셋.슬롯, 3, `공유 그룹에서 clean(3)보다 dirty(4)를 먼저 잡았다: ${셋.글()}`);
  assert.match(셋.글(), /^@@SLOT 3$/m);
  await 판.놓기(셋); await 판.놓기(다섯);
  for (const j of 바깥) await 판.놓기(j);
});

test('슬롯 잠금 · GA1 · 2차(dirty) 순회는 1차(clean)가 dirty로 건너뛴 뒤 방금 깨끗하게 풀린 5번을 4번보다 먼저 쥔다', 끝까지, async t => {
  // 생성 조건: 1차는 dirty만 건너뛰고, 2차는 깨끗한 슬롯도 건너뛰지 않는다.
  const 조건 = 'if [ "$pass" = clean ] && [ -e "$d/coding.dirty" ]; then continue; fi';
  for (const 덧 of [{}, { 슬롯범위: 원격.실시간기본범위, 범위기본: true }]) {
    const 글 = 원격.멀티슬롯잠금명령('c-1', 5, 덧);
    assert.ok(글.includes(조건), 글);
    assert.ok(!글.includes('[ "$pass" = dirty ] || continue'), '2차 순회가 깨끗한 슬롯을 건너뛴다');
  }
  const 판 = 슬롯판(t);
  const 실시간 = { 슬롯범위: 원격.실시간기본범위, 범위기본: true };
  // 7 · 8번은 계속 쓰는 중, 5번은 시작 때 coding.dirty만 남은 빈 슬롯, 6 · 4번은 깨끗하게 비어 있다.
  const 바깥 = [];
  for (const n of [7, 8]) 바깥.push(await 판.쥐기(`c-hold${n}`, { 슬롯: n }));
  쓰기(판.집, 'slots-lock/slot-5/coding.dirty', '');
  for (const n of [4, 6]) assert.ok(!있음(판.집, `slots-lock/slot-${n}/coding.dirty`));
  // 가짜 flock 래퍼 — 첫 `flock -n 9`(1차 clean 순회의 6번)에서 5번의 coding.dirty를 지우고(5번이 정상 정리돼 풀림)
  // 6번은 다른 호출이 선점한 것처럼 1을 돌려준다. 그 뒤의 호출은 모두 진짜(또는 윈도우 흉내) flock으로 넘긴다.
  const 빈 = path.join(판.집, 'bin');
  let 진짜;
  if (윈도우) { fs.copyFileSync(path.join(빈, 'flock'), path.join(빈, 'flock-real')); 진짜 = `${판.뿌리}/bin/flock-real`; }
  else { 진짜 = 판.셸('command -v flock').stdout.trim(); assert.ok(진짜, 'flock을 찾지 못했다'); }
  const 표 = `${판.뿌리}/ga1.once`;
  fs.writeFileSync(path.join(빈, 'flock'), [
    '#!/bin/bash',
    `if [ "$#" = 2 ] && [ "$1" = -n ] && [ "$2" = 9 ] && [ ! -e '${표}' ]; then`,
    `  : > '${표}'; rm -f '${판.뿌리}/slots-lock/slot-5/coding.dirty'; exit 1`,
    'fi',
    `exec '${진짜}' "$@"`, '',
  ].join('\n'), { mode: 0o755 });
  const j = await 판.쥐기('c-ga1', 실시간);
  assert.ok(있음(판.집, 'ga1.once'), '래퍼가 1차 순회의 6번 시도에서 불리지 않았다');
  assert.equal(j.슬롯, 5, `방금 깨끗해진 5번을 건너뛰고 다른 슬롯을 잡았다: ${j.글()}`);
  assert.match(j.글(), /^@@SLOT 5$/m);
  assert.ok(!있음(판.집, 'slots-lock/slot-4/coding.owner'), '4번 예약 슬롯을 건드렸다');
  await 판.놓기(j);
  for (const h of 바깥) await 판.놓기(h);
});

test('슬롯 잠금 · 명시 --슬롯범위 5-8과 예약 상한 1-2는 그 범위가 모두 쓰는 중이면 비어 있는 4 · 3번으로 넘어가지 않고 기다리다 75로 끝난다', 끝까지, async t => {
  const 판 = 슬롯판(t);
  // 명시 --슬롯범위 5-8 · 5~8번이 모두 쓰는 중이고 1~4번은 비어 있다.
  const 오팔 = [];
  for (const n of [5, 6, 7, 8]) 오팔.push(await 판.쥐기(`c-hold${n}`, { 슬롯: n }));
  const 명시 = 판.잡기('c-range58', { 슬롯범위: { 시작: 5, 끝: 8 }, 대기초: 2 });
  assert.equal(await 명시.닫힘(), 75, 명시.오류());
  assert.ok(!/@@LOCKED|@@SLOT/.test(명시.글()), `명시 범위 밖 슬롯을 쥐었다: ${명시.글()}`);
  for (const n of [1, 2, 3, 4]) assert.ok(!있음(판.집, `slots-lock/slot-${n}/coding.owner`), `슬롯 ${n}을 침범했다`);
  for (const j of 오팔) await 판.놓기(j);
  // 2트랙 예약 상한(SYNK_REMOTE_ALLOWED_SLOT_RANGE=1-2)은 인자를 빼도 그 범위(범위기본 아님)다 — 1 · 2번이 차면 3~8번이 비어 있어도 기다린다.
  const 예약범위 = 원격.슬롯범위정하기(원격.인자읽기([]), { SYNK_REMOTE_ALLOWED_SLOT_RANGE: '1-2' });
  assert.deepEqual([예약범위.슬롯범위, 예약범위.슬롯범위기본], [{ 시작: 1, 끝: 2 }, undefined]);
  const 일이 = [];
  for (const n of [1, 2]) 일이.push(await 판.쥐기(`c-res${n}`, { 슬롯: n }));
  const 예약 = 판.잡기('c-res-over', { 슬롯범위: 예약범위.슬롯범위, 범위기본: Boolean(예약범위.슬롯범위기본), 대기초: 2 });
  assert.equal(await 예약.닫힘(), 75, 예약.오류());
  assert.ok(!/@@LOCKED|@@SLOT/.test(예약.글()), `예약 상한 밖 슬롯을 쥐었다: ${예약.글()}`);
  for (const n of [3, 4, 5, 6, 7, 8]) assert.ok(!있음(판.집, `slots-lock/slot-${n}/coding.owner`), `슬롯 ${n}을 침범했다`);
  for (const j of 일이) await 판.놓기(j);
});

test('끝까지 · 준비 표식이 없는 서버에서는 예전처럼 단일 슬롯(claude-worker)으로 돌고 슬롯 자리는 건드리지 않는다', 끝까지, async t => {
  const 판 = 슬롯무대(t, { 준비: false });
  const r = await 판.돌기({ aaa: { write: { 'n.txt': 'n' } } }, { 덧: 판.슬롯덧 });
  assert.equal(r.code, 0, r.stderr);
  assert.ok(!/서버 슬롯/.test(r.stderr));
  assert.ok(판.sudo들().filter(x => /^-n -u /.test(x)).every(x => /^-n -u claude-worker (true|env -i)/.test(x)));
  for (const n of 슬롯들) assert.deepEqual(fs.readdirSync(path.join(판.러너집, 'slots-lock', `slot-${n}`)), []);
});

test('끝까지 · 모든 계정을 다른 원격 작업이 빌려 쓰면 서버를 깨우지도 슬롯을 쥐지도 않고 기다리다, 하나가 풀리면 그 계정으로 돈다', 끝까지, async t => {
  const 판 = 슬롯무대(t);
  const 남들 = 판.계정들.map((a, i) => 원격.계정임대잡기(판.상태파일, { 후보목록: [a], 작업ID: `c-other${i}` }));
  assert.ok(남들.every(x => x.계정));
  let 깨움 = 0;
  const 일 = 판.돌기({ aaa: {}, bbb: { write: { 'b.txt': 'b' } } }, { 덧: { ...판.슬롯덧, 잠금대기초: 60, 일꾼서버: { 주소얻기: async () => { 깨움++; return '1.2.3.4'; } } } });
  await 잠깐(700);
  assert.equal(깨움, 0, '계정을 빌리기 전에 서버를 깨웠다');
  assert.deepEqual(판.명령들, [], '계정을 빌리기 전에 서버에 명령을 보냈다');
  원격.계정임대풀기(판.상태파일, 남들[1].열쇠, 남들[1].leaseId);
  const r = await 기한(일, 윈도우 ? 240000 : 120000);
  assert.equal(r.code, 0, r.stderr);
  assert.match(r.stderr, /모두 다른 원격 작업이 쓰고 있어 기다린다/);
  assert.match(r.stderr, /계정 bbb/);
  assert.equal(읽기(판.뿌리, 'b.txt'), 'b');
  assert.equal(깨움, 1);
  // 남이 빌린 aaa 임대는 그대로 두고 내 것만 놓았다.
  assert.deepEqual(판.임대행().map(x => x.job_id), ['c-other0']);
});

test('끝까지 · 되받기 전에 내 임대 세대가 바뀌었으면 서버에서 갱신된 로그인을 이 PC에 되돌려 쓰지 않는다(P0 #2)', 끝까지, async t => {
  // 대조 — 임대가 그대로면 갱신분을 되돌린다.
  const 대조 = 슬롯무대(t);
  const 됨 = await 대조.돌기({ aaa: { refresh: 500 } }, { 덧: 대조.슬롯덧 });
  assert.equal(됨.code, 0, 됨.stderr);
  assert.equal(대조.표('aaa'), 'tok-aaa-new');
  // 되받기 명령이 돌기 직전에 임대가 다른 세대로 넘어간다.
  const 판 = 슬롯무대(t);
  판.끼우기 = 명령 => {
    if (/@@PULL_OK/.test(명령)) { const x = new DatabaseSync(판.상태파일); try { x.prepare("UPDATE account_leases SET lease_id = 'stolen'").run(); } finally { x.close(); } }
    return null;
  };
  const r = await 판.돌기({ aaa: { refresh: 500 } }, { 덧: 판.슬롯덧 });
  assert.equal(r.code, 0, r.stderr);
  assert.equal(판.표('aaa'), 'tok-aaa', '임대를 잃었는데 서버의 로그인을 이 PC에 되돌려 썼다');
  assert.match(r.stderr, /계정 임대가 그 사이 다른 작업으로 넘어가/);
  assert.deepEqual(판.임대행().map(x => x.lease_id), ['stolen'], '남의 세대 임대를 지웠다');
});

test('끝까지 · 비정상으로 끝난 앞 작업의 슬롯이 아직 정리 중이면 그 계정을 건너뛴다(P1 #3)', 끝까지, async t => {
  const 판 = 슬롯무대(t);
  // 앞 작업(c-dead)이 aaa로 슬롯 2를 쥔 채 죽었다 — 서버의 잠금 셸은 아직 살아 있다.
  const 죽은임대 = 원격.계정임대잡기(판.상태파일, { 후보목록: [판.계정들[0]], 작업ID: 'c-dead', pid: 4194301 });
  원격.임대슬롯기록(판.상태파일, 죽은임대.열쇠, 죽은임대.leaseId, 2);
  const 죽은잠금 = 판.띄우기(원격.멀티슬롯잠금명령('c-dead', 5, { ...판.덧, 슬롯잠금루트: 판.슬롯덧.테스트슬롯잠금루트, 슬롯작업루트: 판.슬롯덧.테스트슬롯작업루트,
    슬롯인증루트: 판.슬롯덧.테스트슬롯인증루트, 슬롯준비표식: 판.슬롯덧.테스트슬롯준비표식, 슬롯: 2 }));
  t.after(() => { try { 죽은잠금.kill('SIGKILL'); } catch { /* 끝났다 */ } });
  let 죽은글 = '';
  죽은잠금.stdout.on('data', x => { 죽은글 += x; });
  await 나올때까지(() => 죽은글, /^@@LOCKED$/m);
  // 이 PC에서는 그 PID가 죽었다(가짜) — 다음 작업이 aaa를 회수하지만 슬롯 2가 아직 c-dead 것이라 aaa를 건너뛰고 bbb로 돈다.
  const 원래kill = process.kill;
  process.kill = (pid, sig) => { if (pid === 4194301) { const e = new Error('ESRCH'); e.code = 'ESRCH'; throw e; } return 원래kill.call(process, pid, sig); };
  t.after(() => { process.kill = 원래kill; });
  const r = await 판.돌기({ aaa: {}, bbb: { write: { 'b.txt': 'b' } } }, { 덧: { ...판.슬롯덧, 비정상대기ms: 500 } });
  process.kill = 원래kill;
  assert.equal(r.code, 0, r.stderr);
  assert.match(r.stderr, /계정 aaa 건너뜀 · 지시문을 보내기 전 확인실패\(이 계정을 쓰다 비정상으로 끝난 앞 작업이 서버에서 아직 정리되지 않았다\)/);
  assert.equal(읽기(판.뿌리, 'b.txt'), 'b');
  assert.ok(!판.명령들.some(c => c.input.includes('tok-aaa')), 'aaa의 로그인을 서버에 보냈다');
  // 쓰지 않은 aaa의 비정상 회수 이력은 다음 작업도 다시 보게 남는다.
  { const x = new DatabaseSync(판.상태파일); try { assert.deepEqual(x.prepare('SELECT last_job_id, last_slot FROM account_dirty').all().map(r => ({ ...r })), [{ last_job_id: 'c-dead', last_slot: 2 }]); } finally { x.close(); } }
  죽은잠금.stdin.end('@@CLEAN_RELEASE\n');
});

test('끝까지 · 서버의 멈추기 · 로그인 정리를 확인하지 못하고 끝나면 임대는 놓되 account_dirty에 그 작업과 슬롯을 남긴다', 끝까지, async t => {
  const 판 = 슬롯무대(t);
  판.끼우기 = 명령 => (/@@STOPPED_OK/.test(명령) ? { status: 1, stdout: '', stderr: '' } : null);
  const r = await 판.돌기({ aaa: {}, bbb: {} }, { 덧: 판.슬롯덧 });
  assert.equal(r.code, 1, r.stderr);
  assert.match(r.stderr, /멈췄는지 확인하지 못했다 · 다음 계정으로 넘어가지 않는다/);
  assert.deepEqual(판.임대행(), [], '임대를 놓지 않았다');
  const x = new DatabaseSync(판.상태파일);
  try {
    const 행 = x.prepare('SELECT last_job_id, last_slot FROM account_dirty').all();
    assert.equal(행.length, 1);
    assert.match(행[0].last_job_id, /^c-\d+-[0-9a-f]{8}$/);
    assert.equal(행[0].last_slot, 5); // 실시간 기본 차례(5 6 7 8 4 3 2 1)의 첫 슬롯
  } finally { x.close(); }
});

// ── 7) 교차 검수 반영(GPT GA · GB, Claude CA · CB) 회귀 ───────────────────
/** 슬롯판에서 예전 판의 단일 슬롯 잠금 명령을 띄운다 — { p, 글(), 닫힘 }. */
function 옛잠금(판, t, id, 대기초 = 30) {
  const p = spawn(배시, ['-c', 원격.잠금명령(id, 대기초, 판.자리)], { env: 판.env, cwd: 판.집, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
  let 글 = '';
  p.stdout.on('data', x => { 글 += x; });
  p.stdin.on('error', () => {});
  const 닫혔다 = new Promise(끝 => p.once('close', code => 끝(code)));
  t.after(() => { try { p.kill('SIGKILL'); } catch { /* 끝났다 */ } });
  return { p, 글: () => 글, 닫힘: (ms = 60000) => 기한(닫혔다, ms, `옛 잠금 명령(${id})이 닫히지 않았다`) };
}
const 안잡힘 = async (j, ms = 1500) => { await 잠깐(ms); assert.ok(!/@@LOCKED/.test(j.글()), `기다려야 하는데 잠금을 쥐었다: ${j.글()}`); };

test('GB1 · CB1 · 예전 판 단일 슬롯 잠금과 8슬롯 잠금은 서로 기다리고, 8슬롯끼리는 함께 쥔다', 끝까지, async t => {
  const 판 = 슬롯판(t);
  // ① 예전 판이 돌고 있으면 8슬롯 작업은 @@WAIT 뒤 기다리고, 시간이 다 되면 75다.
  const 옛 = 옛잠금(판, t, 'c-old');
  await 나올때까지(옛.글, /^@@LOCKED$/m);
  const 넘침 = 판.잡기('c-short', { 대기초: 2 });
  assert.equal(await 넘침.닫힘(), 75);
  assert.ok(/^@@WAIT$/m.test(넘침.글()) && !/@@LOCKED/.test(넘침.글()), 넘침.글());
  const 새 = 판.잡기('c-new', { 대기초: 30 });
  await 나올때까지(새.글, /^@@WAIT$/m);
  await 안잡힘(새);
  assert.deepEqual(fs.readdirSync(path.join(판.집, 'slots-lock', 'slot-1')), [], '기다리는 동안 슬롯을 건드렸다');
  옛.p.stdin.end('@@CLEAN_RELEASE\n');
  assert.equal(await 옛.닫힘(), 0);
  await 나올때까지(새.글, /^@@LOCKED$/m);
  assert.equal((새.글().match(/^@@WAIT$/gm) || []).length, 1, '@@WAIT를 두 번 냈다');
  // ② 8슬롯 작업끼리는 공유 잠금이라 함께 쥔다.
  const 새2 = await 판.쥐기('c-new2');
  assert.equal(새2.슬롯, 2);
  // ③ 8슬롯 작업이 하나라도 돌면 예전 판이 기다린다.
  const 옛2 = 옛잠금(판, t, 'c-old2');
  await 나올때까지(옛2.글, /^@@WAIT$/m);
  await 판.놓기(Object.assign(새, { 슬롯: 1 }));
  await 안잡힘(옛2);
  await 판.놓기(새2);
  await 나올때까지(옛2.글, /^@@LOCKED$/m);
  assert.equal(읽기(판.집, 'claude-lock/coding.owner'), 'c-old2');
  옛2.p.stdin.end('@@CLEAN_RELEASE\n');
  assert.equal(await 옛2.닫힘(), 0);
  // 놓을 때 정리하는 자식에게는 공유 잠금 fd를 넘기지 않는다.
  assert.ok(원격.멀티슬롯잠금명령('c-x', 5, 판.자리).includes('synk_stop </dev/null 7>&- 9>&-'));
});

test('GB2 · CB5 · 임대 장부 자리가 있는데 열지 못하면 임대 없이 8슬롯에 들어가지 않고 멈추며, 장부가 없는 환경은 단일 슬롯으로만 돈다', 끝까지, async t => {
  const 판 = 슬롯무대(t);
  // 장부 자리에 폴더가 있어 열지 못한다 — 서버를 깨우지도 명령을 보내지도 않고, --로컬대체여도 이 PC에서 대신 돌지 않는다.
  const 망가진 = path.join(방(t, 'broken-lease'), 'pin.sqlite');
  fs.mkdirSync(망가진);
  let 깨움 = 0;
  const r = await 판.돌기({ aaa: { write: { 'n.txt': 'n' } } }, { 환경: { SYNK_OPUS_WORKER_STATE: 망가진 }, 덧: { ...판.슬롯덧, 일꾼서버: { 주소얻기: async () => { 깨움++; return '1.2.3.4'; } } } });
  assert.equal(r.code, 1, r.stderr);
  assert.match(r.stderr, /계정 임대 장부를 쓰지 못해 멈춘다/);
  assert.deepEqual([깨움, 판.명령들.length, r.로컬부름.length], [0, 0, 0], r.stderr);
  // 장부를 쓰지 않는 환경(고정 파일 없음)이면 8슬롯 표식이 있어도 단일 슬롯의 배타 잠금으로만 돈다.
  const 단일 = 슬롯무대(t);
  const r2 = await 단일.돌기({ aaa: { write: { 'n.txt': 'n' } } }, { 덧: { ...단일.슬롯덧, 오푸스: { 계정검사: () => 단일.계정들.map(a => ({ ...a })), 고정파일경로: () => null } } });
  assert.equal(r2.code, 0, r2.stderr);
  assert.ok(!/서버 슬롯/.test(r2.stderr), r2.stderr);
  assert.ok(단일.sudo들().filter(x => /^-n -u /.test(x)).every(x => /^-n -u claude-worker (true|env -i)/.test(x)), '장부 없이 슬롯 사용자로 돌았다');
  for (const n of 슬롯들) assert.deepEqual(fs.readdirSync(path.join(단일.러너집, 'slots-lock', `slot-${n}`)), [], `슬롯 ${n}을 건드렸다`);
  assert.ok(단일.명령들.some(c => /@@LOCKED/.test(c.명령) && !/READY=/.test(c.명령)), '단일 슬롯 잠금 명령을 쓰지 않았다');
});

test('GB3 · GB6 · 슬롯을 먼저 쥔 뒤에만 계정을 빌리고 그 슬롯 번호를 빌릴 때 함께 적으며, 한 작업은 한 번에 한 계정만 쥔다', 끝까지, async t => {
  const 판 = 슬롯무대(t);
  const 잠글때 = [], 보낼때 = [];
  판.스폰끼우기 = 명령 => { if (/@@LOCKED/.test(명령)) 잠글때.push(판.임대표있음() ? 판.임대행().length : 0); };
  판.끼우기 = 명령 => {
    if (/dirty stop marker remains/.test(명령)) 보낼때.push(판.임대행().map(x => ({ 별칭: x.alias, 슬롯: x.slot })));
    return null;
  };
  // aaa는 5시간 한도가 다 차 지시문 전에 건너뛰고 bbb로 넘어간다.
  const r = await 판.돌기({ aaa: { full: true }, bbb: { write: { 'b.txt': 'b' } } }, { 덧: 판.슬롯덧 });
  assert.equal(r.code, 0, r.stderr);
  assert.equal(읽기(판.뿌리, 'b.txt'), 'b');
  assert.deepEqual(잠글때, [0], '슬롯을 잡기 전에 계정을 빌렸다');
  assert.deepEqual(보낼때, [[{ 별칭: 'aaa', 슬롯: 5 }], [{ 별칭: 'bbb', 슬롯: 5 }]], '슬롯 번호 없이 빌렸거나 두 계정을 함께 쥐었다');
  assert.ok(판.임대표있음());
  assert.deepEqual(판.임대행(), []);
});

test('GB4 · CB3 · 비정상 이력은 임대를 놓는 것만으로 지우지 않고, 앞 작업의 슬롯을 기다리다 잠금이 끊겨 멈춰도 남는다 · 슬롯 없는 새 이력이 앞 슬롯을 덮지 않는다', 끝까지, async t => {
  // 단위 — 이미 슬롯이 적힌 이력이 있는데 슬롯 없는 행을 회수하면 앞 작업 · 슬롯을 그대로 둔다(COALESCE).
  const 단 = 임대판(t, 1);
  const [가] = 단.계정들;
  원격.임대비정상표시(단.db, 원격.계정열쇠(가), 'c-first', 3);
  원격.계정임대잡기(단.db, { 후보목록: [가], 작업ID: 'c-noslot', pid: 4194301 });
  const 회수 = 원격.계정임대잡기(단.db, { 후보목록: [가], 작업ID: 'c-taker', 살아있나: pid => pid !== 4194301 && 원격.프로세스살아있나(pid) });
  assert.deepEqual({ ...회수.비정상회수이력, marked_at: undefined }, { last_job_id: 'c-first', last_slot: 3, marked_at: undefined });
  // 이력은 (계정, 작업)마다 한 줄이다(GA8) — 슬롯 없는 새 이력은 따로 남고 앞 줄을 덮지 않는다.
  assert.deepEqual(회수.비정상회수이력목록.map(x => [x.last_job_id, x.last_slot]), [['c-first', 3], ['c-noslot', null]]);
  원격.계정임대풀기(단.db, 회수.열쇠, 회수.leaseId);
  assert.equal(단.더러움().length, 2, '임대를 놓으며 이력을 지웠다');
  // 끝까지 — 앞 작업(c-dead)이 aaa로 슬롯 2를 쥔 채 죽었다. 그 정리를 기다리는 사이 이 작업의 잠금이 끊기면 이력을 지우지 않는다.
  const 판 = 슬롯무대(t);
  const 죽은임대 = 원격.계정임대잡기(판.상태파일, { 후보목록: [판.계정들[0]], 작업ID: 'c-dead', pid: 4194301, 슬롯: 2 });
  assert.ok(죽은임대.계정);
  const 죽은잠금 = 판.띄우기(원격.멀티슬롯잠금명령('c-dead', 5, { ...판.덧, 슬롯잠금루트: 판.슬롯덧.테스트슬롯잠금루트, 슬롯작업루트: 판.슬롯덧.테스트슬롯작업루트,
    슬롯인증루트: 판.슬롯덧.테스트슬롯인증루트, 슬롯준비표식: 판.슬롯덧.테스트슬롯준비표식, 슬롯: 2 }));
  t.after(() => { try { 죽은잠금.kill('SIGKILL'); } catch { /* 끝났다 */ } });
  let 죽은글 = '';
  죽은잠금.stdout.on('data', x => { 죽은글 += x; });
  await 나올때까지(() => 죽은글, /^@@LOCKED$/m);
  const 원래kill = process.kill;
  process.kill = (pid, sig) => { if (pid === 4194301) { const e = new Error('ESRCH'); e.code = 'ESRCH'; throw e; } return 원래kill.call(process, pid, sig); };
  t.after(() => { process.kill = 원래kill; });
  let 끊음 = false;
  판.끼우기 = 명령 => {
    if (/@@STALE/.test(명령) && !끊음 && 판.잠금자식) { 끊음 = true; try { 판.잠금자식.kill('SIGKILL'); } catch { /* 끝났다 */ } }
    return null;
  };
  const r = await 판.돌기({ aaa: {}, bbb: {} }, { 덧: { ...판.슬롯덧, 비정상대기ms: 120000 } });
  process.kill = 원래kill;
  assert.ok(끊음, '비정상 정리 확인을 하지 않았다');
  assert.match(r.stderr, /서버의 작업 잠금이 끊겼다/);
  assert.ok(!판.명령들.some(c => c.input.includes('tok-')), '로그인을 서버에 보냈다');
  const x = new DatabaseSync(판.상태파일);
  try { assert.deepEqual(x.prepare('SELECT last_job_id, last_slot FROM account_dirty').all().map(v => ({ ...v })), [{ last_job_id: 'c-dead', last_slot: 2 }]); } finally { x.close(); }
  죽은잠금.stdin.end('@@CLEAN_RELEASE\n');
});

test('GB5 · CB2 · 비정상 정리 확인은 빈 슬롯을 쥔 채로 보고, 낡은 coding.owner만 남았으면 @@CLEAR, coding.dirty · 남은 프로세스를 못 멈추면 @@STALE', 끝까지, async t => {
  const 판 = 슬롯판(t);
  const 본다 = (죽은, 슬롯) => { const r = 판.셸(원격.비정상정리확인명령(죽은, 슬롯, 판.자리)); assert.equal(r.status, 0, r.stderr); return r.stdout.trim(); };
  // (a) 스팟 선점 · 재부팅 뒤 — 잠금은 비었고 프로세스도 없는데 그 작업의 coding.owner만 남았다.
  쓰기(판.집, 'slots-lock/slot-4/coding.owner', 'c-dead');
  assert.equal(본다('c-dead', 4), '@@CLEAR');
  assert.ok(!있음(판.집, 'slots-lock/slot-4/coding.owner'), '낡은 coding.owner를 지우지 않았다');
  // 다른 작업의 낡은 표시는 지우지 않는다.
  쓰기(판.집, 'slots-lock/slot-6/coding.owner', 'c-other');
  assert.equal(본다('c-dead', 6), '@@CLEAR');
  assert.equal(읽기(판.집, 'slots-lock/slot-6/coding.owner'), 'c-other');
  // (c) 잠금은 비었고 coding.dirty만 남았다 — 멈추기로 0개를 확인하면 coding.dirty를 지우고 @@CLEAR.
  쓰기(판.집, 'slots-lock/slot-7/coding.dirty', '');
  쓰기(판.집, 'alive/claude-worker-7', '');
  assert.equal(본다('c-dead', 7), '@@CLEAR');
  assert.ok(!있음(판.집, 'slots-lock/slot-7/coding.dirty') && !있음(판.집, 'alive/claude-worker-7'));
  // (b) 잠금은 비었어도 coding.dirty와 남은 프로세스가 있고 멈추지 못하면 @@STALE(coding.dirty도 남는다).
  fs.writeFileSync(path.join(판.집, 'bin', 'pkill'), '#!/bin/bash\nexit 0\n', { mode: 0o755 });
  쓰기(판.집, 'slots-lock/slot-5/coding.dirty', '');
  쓰기(판.집, 'alive/claude-worker-5', '');
  assert.equal(본다('c-dead', 5), '@@STALE');
  assert.ok(있음(판.집, 'slots-lock/slot-5/coding.dirty'));
  // 다른 작업이 슬롯을 쥐고 있으면 그 작업이 정리를 마치고 넘겨받은 것이다(@@CLEAR) · 비정상 확인은 슬롯 사용자 말고 다른 사용자를 멈추지 않는다.
  fs.rmSync(path.join(판.집, 'alive', 'claude-worker-5'));
  const 남 = await 판.쥐기('c-live', { 슬롯: 3 });
  fs.rmSync(path.join(판.집, 'slots-lock', 'slot-3', 'coding.dirty')); // 넘겨받은 작업이 준비(멈추기)를 마쳤다
  assert.equal(본다('c-dead', 3), '@@CLEAR');
  await 판.놓기(남);
  assert.ok(원격.비정상정리확인명령('c-dead', 4, 판.자리).includes('claude-worker-4') && !원격.비정상정리확인명령('c-dead', 4, 판.자리).replace(/claude-worker-4/g, '').includes('claude-worker'));
});

test('GB7 · 앞 작업의 정리를 기다리는 사이 이 PC의 로그인 파일이 바뀌면 새 파일을 보내고, 지워지면 그 계정을 건너뛴다', 끝까지, async t => {
  const 차려 = () => {
    const 판 = 슬롯무대(t);
    원격.계정임대잡기(판.상태파일, { 후보목록: [판.계정들[0]], 작업ID: 'c-dead', pid: 4194301, 슬롯: 2 });
    return 판;
  };
  const 원래kill = process.kill;
  process.kill = (pid, sig) => { if (pid === 4194301) { const e = new Error('ESRCH'); e.code = 'ESRCH'; throw e; } return 원래kill.call(process, pid, sig); };
  t.after(() => { process.kill = 원래kill; });
  const 사이에 = (판, 일) => { let 번 = 0; 판.끼우기 = 명령 => { if (/@@STALE/.test(명령) && 번++ === 0) { 일(판); return { status: 0, stdout: '@@STALE\n', stderr: '' }; } return null; }; };
  // ① 기다리는 사이 다시 로그인했다 — 새 토큰을 보낸다.
  const 판 = 차려();
  사이에(판, p => 쓰기(p.계정들[0].configDir, '.credentials.json', JSON.stringify({ claudeAiOauth: { accessToken: 'tok-aaa-v2', refreshToken: 'ref-aaa-v2', expiresAt: 200 } })));
  const r = await 판.돌기({ aaa: { write: { 'a.txt': 'a' } } }, { 덧: 판.슬롯덧 });
  assert.equal(r.code, 0, r.stderr);
  const 보냄 = 판.명령들.filter(c => c.input.includes('tok-aaa'));
  assert.ok(보냄.length > 0 && 보냄.every(c => c.input.includes('tok-aaa-v2')), '기다리기 전에 읽은 낡은 로그인을 보냈다');
  assert.equal(읽기(판.뿌리, 'a.txt'), 'a');
  // ② 기다리는 사이 로그아웃했다 — aaa를 건너뛰고 bbb로 돈다.
  const 판2 = 차려();
  사이에(판2, p => fs.rmSync(path.join(p.계정들[0].configDir, '.credentials.json')));
  const r2 = await 판2.돌기({ aaa: {}, bbb: { write: { 'b.txt': 'b' } } }, { 덧: 판2.슬롯덧 });
  assert.equal(r2.code, 0, r2.stderr);
  assert.match(r2.stderr, /계정 aaa 건너뜀 · 지시문을 보내기 전 확인실패\(이 PC의 로그인 파일을 쓸 수 없다/);
  assert.ok(!판2.명령들.some(c => c.input.includes('tok-aaa')));
  assert.equal(읽기(판2.뿌리, 'b.txt'), 'b');
});

test('GB8 · 8슬롯에서는 아직 push하지 않은 커밋을 공용 미러에 넣지 않고 그 슬롯의 작업 폴더 안으로만 받는다', 끝까지, async t => {
  const 판 = 슬롯무대(t);
  const 머리 = spawnSync('git', ['-C', 판.뿌리, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).stdout.trim();
  const 있나 = 자리 => spawnSync('git', ['-C', 자리, 'cat-file', '-e', `${머리}^{commit}`], { encoding: 'utf8' }).status === 0;
  const 본것 = [];
  판.끼우기 = 명령 => {
    if (/SYNK_JOB_DIR=/.test(명령)) {
      const id = /JOB_DIR="\$JOBS_ROOT\/(c-[0-9a-f-]+)"/.exec(명령)[1];
      const 작업 = path.join(판.서버집, 'slots-jobs', 'slot-5', id);
      본것.push({ 미러: 있나(판.미러), 작업본: 있나(path.join(작업, 'work')), 묶음남음: fs.existsSync(path.join(작업, '.sync.bundle')) });
    }
    return null;
  };
  const r = await 판.돌기({ aaa: { write: { 'n.txt': 'n' } } }, { 덧: 판.슬롯덧 });
  assert.equal(r.code, 0, r.stderr);
  assert.equal(읽기(판.뿌리, 'n.txt'), 'n');
  assert.deepEqual(본것, [{ 미러: false, 작업본: true, 묶음남음: false }], '미푸시 커밋이 공용 미러에 들어갔거나 작업 폴더에 없다');
  assert.ok(!있나(판.미러), '끝난 뒤 공용 미러에 미푸시 커밋이 있다');
  assert.ok(!판.명령들.some(c => /update-ref refs\/synk-base\/last/.test(c.명령)), '공용 미러 동기화 명령을 보냈다');
  assert.ok(판.명령들.some(c => /\.sync\.bundle/.test(c.명령) && c.input.length > 0), '슬롯 전용 동기화로 묶음을 보내지 않았다');
  // 단일 슬롯 동기화 명령은 예전 그대로 미러에 받는다.
  assert.ok(원격.동기화명령({ 작업ID: 'c-1', 머리: 'a'.repeat(40), ...판.덧 }).includes('git -C "$M" fetch -q --no-tags "$B"'));
});

test('GB9 · CB4 · GB10 · 같은 PID라도 시작 시각이 다르면 곧바로 회수하고, 내 PID의 낡은 행도 회수하며, --점검은 죽은 임대를 쓰는 중으로 세지 않는다', 끝까지, async t => {
  const 판 = 임대판(t, 3);
  const [가, 나, 다] = 판.계정들;
  if (윈도우 || process.platform === 'linux') assert.ok(원격.내프로세스시작시각(), '이 프로세스의 시작 시각을 읽지 못했다');
  // (a) 살아 있는 다른 프로세스의 임대 — 시작 시각이 같으면 그대로, 다르면(PID를 다른 프로세스가 다시 받았다) 곧바로 회수한다.
  const 산 = spawn(process.execPath, ['-e', 'setTimeout(()=>{},120000)'], { stdio: 'ignore', windowsHide: true });
  t.after(() => { try { 산.kill('SIGKILL'); } catch { /* 끝났다 */ } });
  await 잠깐(300);
  const 남 = 원격.계정임대잡기(판.db, { 후보목록: [가], 작업ID: 'c-child', pid: 산.pid, 슬롯: 4 });
  const 적힌 = 판.행들().find(r => r.job_id === 'c-child').proc_start;
  if (윈도우 || process.platform === 'linux') assert.match(String(적힌), /^\d+$/, '다른 프로세스의 시작 시각을 적지 못했다');
  assert.equal(원격.계정임대잡기(판.db, { 후보목록: [가], 작업ID: 'c-try' }).계정, null, '살아 있는 프로세스의 임대를 빼앗았다');
  assert.equal(원격.임대유효확인(판.db, 남.열쇠, 남.leaseId), true);
  판.고치기('UPDATE account_leases SET proc_start = ? WHERE job_id = ?', '1', 'c-child');
  assert.deepEqual(원격.임대목록(판.db).map(x => [x.작업, x.살아있음]), [['c-child', false]], '--점검이 PID가 재사용된 임대를 살아 있다고 본다');
  const 회수 = 원격.계정임대잡기(판.db, { 후보목록: [가], 작업ID: 'c-reuse' });
  assert.equal(회수.계정?.이름, 'hoyoointernational', 'PID가 재사용된 임대를 회수하지 않았다');
  assert.deepEqual({ ...회수.비정상회수이력, marked_at: undefined }, { last_job_id: 'c-child', last_slot: 4, marked_at: undefined });
  // (b) 내 PID와 같은데 시작 시각이 다른(앞서 죽은 프로세스의 PID를 내가 받은) 행은 곧바로 회수한다. 같은 프로세스의 다른 작업은 그대로 둔다.
  const 같은 = 원격.계정임대잡기(판.db, { 후보목록: [나], 작업ID: 'c-same' });
  assert.equal(원격.계정임대잡기(판.db, { 후보목록: [나], 작업ID: 'c-same2' }).계정, null, '같은 프로세스의 다른 작업 임대를 빼앗았다');
  if (원격.내프로세스시작시각()) {
    판.고치기('UPDATE account_leases SET proc_start = ? WHERE job_id = ?', '2', 'c-same');
    const 내것 = 원격.계정임대잡기(판.db, { 후보목록: [나], 작업ID: 'c-mine' });
    assert.equal(내것.계정?.이름, 'bbb', '내 PID의 낡은 행을 회수하지 않았다');
    assert.equal(원격.임대유효확인(판.db, 같은.열쇠, 같은.leaseId), false);
  }
  // 서버를 깨우기 전의 읽기 확인도 같은 판정을 쓴다 — 죽은 PID의 임대는 빈 것으로 센다.
  원격.계정임대잡기(판.db, { 후보목록: [다], 작업ID: 'c-gone', pid: 4194301 });
  assert.equal(원격.남은사용가능계정있나(판.db, [다]), true, '죽은 PID의 임대를 쓰는 중으로 셌다');
  assert.equal(원격.남은사용가능계정있나(판.db, [가, 나]), false);
  // (c) --점검 — 죽은 PID의 임대는 임대중이 아니라 회수대기로 낸다.
  const env = { SYNK_OPUS_WORKER_STATE: 판.db };
  const 돌기 = 인자 => 조용히(() => 원격.실행(인자, env, { 열쇠있음: () => true, 일꾼서버: { 서버이름: 'synk-worker-1', 주소얻기: async () => null } }));
  const 제이 = JSON.parse((await 돌기(['--점검', '--json'])).stdout);
  assert.ok(!제이.임대중.some(x => x.작업 === 'c-gone'), '죽은 PID의 임대를 쓰는 중으로 냈다');
  assert.deepEqual(제이.회수대기.map(x => x.작업), ['c-gone']);
  assert.match((await 돌기(['--점검'])).stdout, /^회수 대기\(끝난 작업이 남긴 임대 · 다음 작업이 회수한다\): ccc$/m);
});

// ── 8) 2차 재검수 반영(GPT GA1~GA12 · Claude CA1~CA3) 회귀 ──────────────
/** 같은 PC에서 죽은 것으로 볼 가짜 PID들. */
const 죽은PID들 = new Set([4194301, 4194302, 4194303]);
const 죽은것빼고 = pid => !죽은PID들.has(pid) && 원격.프로세스살아있나(pid);
/** 이 프로세스 안에서만 가짜 PID를 죽은 것으로 보게 한다(끝까지 시험 — 실행 흐름은 살아있나를 받지 않는다). */
function 가짜PID죽이기(t) {
  const 원래kill = process.kill;
  process.kill = (pid, sig) => { if (죽은PID들.has(pid)) { const e = new Error('ESRCH'); e.code = 'ESRCH'; throw e; } return 원래kill.call(process, pid, sig); };
  t.after(() => { process.kill = 원래kill; });
  return () => { process.kill = 원래kill; };
}
const 이력행들 = db => { const x = new DatabaseSync(db); try { return x.prepare('SELECT last_job_id, last_slot FROM account_dirty ORDER BY marked_at, last_job_id').all().map(v => [v.last_job_id, v.last_slot]); } finally { x.close(); } };
/** 슬롯무대에서 죽은 작업이 슬롯을 쥔 채로 남은 잠금 셸을 띄운다. */
async function 죽은슬롯쥐기(판, t, id, 슬롯) {
  const p = 판.띄우기(원격.멀티슬롯잠금명령(id, 5, { ...판.덧, 슬롯잠금루트: 판.슬롯덧.테스트슬롯잠금루트, 슬롯작업루트: 판.슬롯덧.테스트슬롯작업루트,
    슬롯인증루트: 판.슬롯덧.테스트슬롯인증루트, 슬롯준비표식: 판.슬롯덧.테스트슬롯준비표식, 슬롯 }));
  t.after(() => { try { p.kill('SIGKILL'); } catch { /* 끝났다 */ } });
  let 글 = '';
  p.stdout.on('data', x => { 글 += x; });
  await 나올때까지(() => 글, /^@@LOCKED$/m);
  return p;
}

test('GA8 · CA3 · 같은 계정을 쓰던 두 작업이 차례로 죽으면 account_dirty에 두 줄이 모두 남고, 예전 한 줄 표는 옮기며, 뒤 작업은 두 슬롯을 모두 확인해야 다 지운다', 끝까지, async t => {
  // 단위 — A(슬롯 1)가 죽고, B(슬롯 2)가 같은 계정을 빌렸다가 A를 확인하기 전에 죽는다.
  const 판 = 임대판(t, 1);
  const [가] = 판.계정들;
  원격.계정임대잡기(판.db, { 후보목록: [가], 작업ID: 'c-deada', pid: 4194301, 슬롯: 1 });
  const 비 = 원격.계정임대잡기(판.db, { 후보목록: [가], 작업ID: 'c-deadb', pid: 4194302, 슬롯: 2, 살아있나: 죽은것빼고 });
  assert.deepEqual(비.비정상회수이력목록.map(x => [x.last_job_id, x.last_slot]), [['c-deada', 1]]);
  const 씨 = 원격.계정임대잡기(판.db, { 후보목록: [가], 작업ID: 'c-taker', 살아있나: 죽은것빼고 });
  assert.deepEqual(씨.비정상회수이력목록.map(x => [x.last_job_id, x.last_slot]), [['c-deada', 1], ['c-deadb', 2]], 'B의 이력이 A의 미확인 이력을 덮었다');
  // 확인한 줄만 지운다 — A를 지워도 B는 남는다.
  const [에이] = 씨.비정상회수이력목록;
  assert.equal(원격.이력지우기(판.db, 씨.열쇠, 에이.marked_at, 'c-nobody'), false, '다른 작업의 줄을 지웠다');
  assert.equal(원격.이력지우기(판.db, 씨.열쇠, 에이.marked_at, 'c-deada'), true);
  assert.deepEqual(이력행들(판.db), [['c-deadb', 2]]);
  // 예전 판의 한 줄 표(account_key PRIMARY KEY)는 다음 쓰기 잠금 안에서 두 칸 기본 키 표로 옮기고 줄은 그대로 둔다.
  const 옛 = 임대판(t, 1);
  { const x = new DatabaseSync(옛.db); try { x.exec("CREATE TABLE account_dirty (account_key TEXT PRIMARY KEY, last_job_id TEXT NOT NULL, last_slot INTEGER, marked_at TEXT NOT NULL); INSERT INTO account_dirty VALUES ('k1', 'c-old', 4, '2026-01-01T00:00:00.000Z')"); } finally { x.close(); } }
  원격.임대비정상표시(옛.db, 'k1', 'c-new', 5);
  { const x = new DatabaseSync(옛.db); try {
    assert.deepEqual(x.prepare('PRAGMA table_info(account_dirty)').all().filter(c => c.pk > 0).map(c => c.name).sort(), ['account_key', 'last_job_id']);
    assert.deepEqual(x.prepare('SELECT last_job_id, last_slot FROM account_dirty ORDER BY last_job_id').all().map(v => [v.last_job_id, v.last_slot]), [['c-new', 5], ['c-old', 4]]);
  } finally { x.close(); } }
  // 끝까지 — 계정 aaa에 두 이력(슬롯 1의 c-deada · 슬롯 2의 c-deadb)이 있다. 슬롯 2를 c-deadb가 아직 쥐고 있으면 슬롯 1의 줄만 지우고 aaa를 건너뛴다.
  const 무 = 슬롯무대(t);
  const 열쇠 = 원격.계정열쇠(무.계정들[0]);
  원격.임대비정상표시(무.상태파일, 열쇠, 'c-deada', 1);
  원격.임대비정상표시(무.상태파일, 열쇠, 'c-deadb', 2);
  쓰기(무.서버집, 'slots-auth/slot-1/c-deada-1/.credentials.json', 'x');
  const 쥔 = await 죽은슬롯쥐기(무, t, 'c-deadb', 2);
  // 두 번 모두 모의 서버에서 끝나야 한다. 로컬 대체는 파일을 쓰지 않고도 0을 돌려줘 실패 원인을 가린다.
  const 원격실행 = (계획, 비정상대기ms) => 무.돌기(계획, {
    인자: [], 덧: { ...무.슬롯덧, 잠금대기초: 원격.로컬대체잠금대기초, 비정상대기ms },
  });
  const r = await 원격실행({ aaa: {}, bbb: { write: { 'b.txt': 'b' } } }, 500);
  assert.equal(r.code, 0, r.stderr);
  assert.equal(읽기(무.뿌리, 'b.txt'), 'b', r.stderr);
  assert.match(r.stderr, /계정 aaa 건너뜀 · 지시문을 보내기 전 확인실패/);
  assert.ok(!무.명령들.some(c => c.input.includes('tok-aaa')), 'aaa의 로그인을 보냈다');
  assert.deepEqual(이력행들(무.상태파일), [['c-deadb', 2]], '확인한 슬롯 1의 줄만 지워야 한다');
  const 닫힘 = new Promise(끝 => 쥔.once('close', 끝));
  쥔.stdin.end('@@CLEAN_RELEASE\n');
  assert.equal(await 기한(닫힘, 30000), 0, '슬롯 2를 정상 해제하지 못했다');
  // 슬롯 2도 비면 다음 작업이 남은 줄을 확인해 지우고 aaa로 돈다.
  const r2 = await 원격실행({ aaa: { write: { 'ga8.txt': 'a' } }, bbb: { full: true } }, 5000);
  assert.equal(r2.code, 0, r2.stderr);
  assert.ok(fs.existsSync(path.join(무.뿌리, 'ga8.txt')), r2.stderr);
  assert.equal(읽기(무.뿌리, 'ga8.txt'), 'a', r2.stderr); // 첫 실행에서 고정된 bbb는 한도로 건너뛰고 aaa로 돈다
  assert.deepEqual(이력행들(무.상태파일), [], '두 슬롯을 모두 확인했는데 이력이 남았다');
});

test('GA1 · GA9 · 비정상 정리 확인은 빈 슬롯이면 죽은 작업의 RAM 로그인을 지우고 확인한 뒤 @@CLEAR, 다른 작업이 쥐었어도 그 로그인이나 coding.dirty가 남았으면 @@STALE', 끝까지, async t => {
  const 판 = 슬롯판(t);
  const 본다 = (죽은, 슬롯, 자리 = 판.자리) => { const r = 판.셸(원격.비정상정리확인명령(죽은, 슬롯, 자리)); assert.equal(r.status, 0, r.stderr); return r.stdout.trim(); };
  // (a) 잠금은 비었는데 죽은 작업의 로그인(시도 자리 · 이름 그대로인 자리)이 남았다 — 지운 뒤 @@CLEAR. 다른 작업의 로그인은 그대로 둔다.
  쓰기(판.집, 'slots-ram/slot-4/c-dead-1/.credentials.json', 'x');
  쓰기(판.집, 'slots-ram/slot-4/c-dead/.claude.json', 'x');
  쓰기(판.집, 'slots-ram/slot-4/c-other-1/.credentials.json', 'x');
  쓰기(판.집, 'slots-lock/slot-4/coding.owner', 'c-dead');
  assert.equal(본다('c-dead', 4), '@@CLEAR');
  assert.deepEqual(fs.readdirSync(path.join(판.집, 'slots-ram', 'slot-4')), ['c-other-1'], '죽은 작업의 로그인을 지우지 않았거나 남의 로그인을 지웠다');
  assert.ok(!있음(판.집, 'slots-lock/slot-4/coding.owner'));
  // 지우지 못하면(sudo rm이 실패) @@STALE.
  쓰기(판.집, 'slots-ram/slot-5/c-dead-2/.credentials.json', 'x');
  fs.writeFileSync(path.join(판.집, 'bin', 'sudo'), '#!/bin/bash\nwhile [ $# -gt 0 ]; do case "$1" in -u) shift 2;; -*) shift;; *) break;; esac; done\n[ "$1" = rm ] && exit 1\nexec "$@"\n', { mode: 0o755 });
  assert.equal(본다('c-dead', 5), '@@STALE', '죽은 작업의 로그인이 남았는데 CLEAR');
  fs.writeFileSync(path.join(판.집, 'bin', 'sudo'), '#!/bin/bash\nwhile [ $# -gt 0 ]; do case "$1" in -u) shift 2;; -*) shift;; *) break;; esac; done\nexec "$@"\n', { mode: 0o755 });
  // (b) 다른 작업이 슬롯 3을 쥐었다 — coding.dirty가 없어도 죽은 작업의 로그인이 남았으면 @@STALE, 다 없어야 @@CLEAR.
  const 남 = await 판.쥐기('c-live', { 슬롯: 3 });
  fs.rmSync(path.join(판.집, 'slots-lock', 'slot-3', 'coding.dirty'));
  쓰기(판.집, 'slots-ram/slot-3/c-dead-2/.credentials.json', 'x');
  assert.equal(본다('c-dead', 3), '@@STALE', '다른 작업이 쥐었어도 죽은 작업의 로그인이 남았는데 CLEAR');
  assert.ok(있음(판.집, 'slots-ram/slot-3/c-dead-2/.credentials.json'), '남이 쥔 슬롯의 파일을 지웠다');
  fs.rmSync(path.join(판.집, 'slots-ram', 'slot-3', 'c-dead-2'), { recursive: true });
  쓰기(판.집, 'slots-lock/slot-3/coding.dirty', '');
  assert.equal(본다('c-dead', 3), '@@STALE', 'coding.dirty가 남았는데 CLEAR');
  fs.rmSync(path.join(판.집, 'slots-lock', 'slot-3', 'coding.dirty'));
  assert.equal(본다('c-dead', 3), '@@CLEAR');
  await 판.놓기(남);
  // 단일 슬롯(0)은 단일 슬롯 로그인 자리를 본다 — 슬롯 작업의 자리(슬롯자리만들기)로 불러도 같다.
  쓰기(판.집, 'ram/c-old-1/.credentials.json', 'x');
  assert.equal(본다('c-old', 0, 원격.슬롯자리만들기(판.자리, 2)), '@@CLEAR');
  assert.ok(!있음(판.집, 'ram/c-old-1'), '단일 슬롯의 죽은 작업 로그인을 지우지 않았다');
});

test('GA2 · GA11 · 시작 시각을 읽은 뒤 새로 들어온 임대는 낡은 시작맵으로 회수하지 않고, proc_start가 없는 예전 행도 PID가 빌린 뒤에 새로 시작했으면 곧바로 회수한다', t => {
  const 판 = 임대판(t, 3);
  const [가, 나, 다] = 판.계정들;
  const 피 = 4194303;
  const 산것 = () => true;
  // (a) 가를 피가 빌렸다(시작 시각 100). 시작맵을 읽는 순간 다른 작업이 같은 피로 나를 빌려 커밋한다(시작 시각 999 — 지금 맵과 다르다).
  원격.계정임대잡기(판.db, { 후보목록: [가], 작업ID: 'c-x', pid: 피, 시작시각조회: () => new Map([[피, '100']]), 살아있나: 산것 });
  let 끼움 = 0;
  const 끼우는조회 = () => {
    if (끼움++ === 0) 판.고치기("INSERT INTO account_leases (account_key, alias, job_id, lease_id, pid, host, slot, acquired_at, heartbeat_at, proc_start) VALUES (?, 'bbb', 'c-late', 'late', ?, ?, 2, ?, ?, '999')",
      원격.계정열쇠(나), 피, os.hostname(), new Date().toISOString(), new Date().toISOString());
    return new Map([[피, '100']]);
  };
  const 셋 = 원격.계정임대잡기(판.db, { 후보목록: [다], 작업ID: 'c-y', 살아있나: 산것, 시작시각조회: 끼우는조회 });
  assert.equal(셋.계정.이름, 'ccc');
  assert.ok(판.행들().some(r => r.lease_id === 'late'), '시작맵을 읽은 뒤 새로 커밋된 임대를 낡은 맵으로 회수했다');
  assert.deepEqual(판.더러움(), []);
  // 다음 판정(새 스냅샷)에서는 정상으로 본다 — 시작 시각이 다르면 회수한다.
  원격.계정임대잡기(판.db, { 후보목록: [나], 작업ID: 'c-z', 살아있나: 산것, 시작시각조회: () => new Map([[피, '100']]) });
  assert.ok(!판.행들().some(r => r.lease_id === 'late'));
  // (b) proc_start가 없는 예전 행 — 지금 그 PID의 시작 시각이 빌린 때보다 5초 넘게 뒤면 PID 재사용이다.
  const 원시 = ms => (process.platform === 'win32' ? String(BigInt(ms) * 10000n + 621355968000000000n) : null);
  if (process.platform === 'win32') assert.equal(원격.시작시각ms(원시(1764900000123), 'win32'), 1764900000123);
  const 지금 = Date.now();
  const 행 = { host: os.hostname(), pid: 피, proc_start: null, acquired_at: new Date(지금 - 60000).toISOString(), heartbeat_at: new Date(지금).toISOString() };
  const 낡음 = 시작 => 원격.임대행낡음(행, { host: os.hostname(), 지금: new Date(지금), 살아있나: 산것, 시작맵: new Map([[피, 시작]]), 내시작: null });
  if (원시(0)) {
    assert.equal(낡음(원시(지금)), true, 'proc_start 없는 예전 행의 PID 재사용을 놓쳤다');
    assert.equal(낡음(원시(지금 - 120000)), false, '빌리기 전부터 돈 프로세스의 임대를 빼앗았다');
    assert.equal(낡음(원시(지금 - 60000 + 3000)), false, '5초 여유 안의 시작을 재사용으로 봤다');
  }
  assert.equal(원격.임대행낡음(행, { host: os.hostname(), 지금: new Date(지금), 살아있나: 산것, 시작맵: new Map(), 내시작: null }), false, '시작 시각을 못 읽었는데 빼앗았다');
  // 장부 흐름으로도 — 예전 행(proc_start NULL)을 지금 시작 시각으로 회수하고 이력을 남긴다.
  if (원시(0)) {
    판.고치기("INSERT INTO account_leases (account_key, alias, job_id, lease_id, pid, host, slot, acquired_at, heartbeat_at, proc_start) VALUES (?, 'hoyoointernational', 'c-legacy', 'leg', ?, ?, 6, ?, ?, NULL)",
      원격.계정열쇠(가) + '-legacy', 피, os.hostname(), new Date(지금 - 60000).toISOString(), new Date(지금).toISOString());
    const 회수 = 원격.계정임대잡기(판.db, { 후보목록: [{ ...가, configDir: null }], 작업ID: 'c-w', 살아있나: 산것, 시작시각조회: () => new Map([[피, 원시(Date.now())]]) });
    assert.ok(회수);
    assert.ok(!판.행들().some(r => r.lease_id === 'leg'), 'proc_start 없는 예전 행을 회수하지 않았다');
    assert.ok(판.더러움().some(r => r.last_job_id === 'c-legacy' && r.last_slot === 6));
  }
});

test('GA7 · GA12 · 예전 판이 남긴 claude-worker와 coding.dirty는 8슬롯이 배타로 올려 치운 뒤 들어가고, 8슬롯 정리 실패는 예전 판 자리에도 표시한다', 끝까지, async t => {
  // (a) 예전 판이 비정상으로 끝나 claude-worker · coding.dirty · 로그인이 남았다 — 멈추고 치운 뒤 슬롯을 쥔다.
  const 판 = 슬롯판(t);
  쓰기(판.집, 'claude-lock/coding.dirty', '');
  쓰기(판.집, 'alive/claude-worker', '');
  쓰기(판.집, 'ram/c-old-1/.credentials.json', 'x');
  const 새 = await 판.쥐기('c-new');
  assert.equal(새.슬롯, 1);
  assert.ok(!있음(판.집, 'alive/claude-worker'), '예전 판의 claude-worker를 멈추지 않았다');
  assert.ok(!있음(판.집, 'claude-lock/coding.dirty'), '예전 판의 coding.dirty를 남겼다');
  assert.deepEqual(fs.readdirSync(path.join(판.집, 'ram')), [], '예전 판의 로그인을 치우지 않았다');
  // 다른 8슬롯 작업이 공유로 쥐고 있으면 배타로 올리지 못해 기다리고, 그 작업이 놓으면 치운 뒤 쥔다.
  쓰기(판.집, 'alive/claude-worker', '');
  const 뒤 = 판.잡기('c-next', { 대기초: 30 });
  await 안잡힘(뒤);
  assert.ok(있음(판.집, 'alive/claude-worker'));
  await 판.놓기(새);
  await 나올때까지(뒤.글, /^@@LOCKED$/m);
  assert.ok(!있음(판.집, 'alive/claude-worker'));
  await 판.놓기(뒤);
  // 못 멈추면 93으로 끝나고 슬롯을 쥐지 않는다.
  fs.writeFileSync(path.join(판.집, 'bin', 'pkill'), '#!/bin/bash\nexit 0\n', { mode: 0o755 });
  쓰기(판.집, 'alive/claude-worker', '');
  const 못 = 판.잡기('c-stuck', { 대기초: 30 });
  assert.equal(await 못.닫힘(), 93);
  assert.ok(!/@@LOCKED/.test(못.글()));
  fs.rmSync(path.join(판.집, 'alive', 'claude-worker'));
  fs.rmSync(path.join(판.집, 'claude-lock', 'coding.dirty'), { force: true });
  // (b) 슬롯 1의 claude-worker-1을 끝내 못 멈추고 끊기면 슬롯의 coding.dirty와 함께 예전 판 자리에도 slot-1 표시를 남긴다.
  const 가 = await 판.쥐기('c-a');
  쓰기(판.집, 'alive/claude-worker-1', '');
  assert.equal(await 판.놓기(가, { 깨끗: false }), 0);
  assert.ok(있음(판.집, `slots-lock/slot-${가.슬롯}/coding.dirty`));
  assert.equal(읽기(판.집, 'claude-lock/coding.dirty').trim(), `slot-${가.슬롯}`, '예전 판 자리에 표시하지 않았다');
  // 그 표시는 다른 8슬롯 작업을 막지 않는다(깨끗한 다른 슬롯을 쥔다).
  const 다음 = await 판.쥐기('c-after');
  assert.notEqual(다음.슬롯, 가.슬롯);
  await 판.놓기(다음);
});

test('GA10 · 8슬롯 표식이 있는 서버에서 임대 장부 없이 단일 슬롯으로 돌아도 미푸시 커밋은 공용 미러가 아니라 작업 폴더로만 받는다', 끝까지, async t => {
  const 판 = 슬롯무대(t);
  const 머리 = spawnSync('git', ['-C', 판.뿌리, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).stdout.trim();
  const 있나 = 자리 => spawnSync('git', ['-C', 자리, 'cat-file', '-e', `${머리}^{commit}`], { encoding: 'utf8' }).status === 0;
  const 본것 = [];
  판.끼우기 = 명령 => {
    if (/SYNK_JOB_DIR=/.test(명령)) {
      const id = /JOB_DIR="\$JOBS_ROOT\/(c-[0-9a-f-]+)"/.exec(명령)[1];
      본것.push({ 미러: 있나(판.미러), 작업본: 있나(path.join(판.서버집, 'claude-jobs', id, 'work')) });
    }
    return null;
  };
  const r = await 판.돌기({ aaa: { write: { 'n.txt': 'n' } } }, { 덧: { ...판.슬롯덧, 오푸스: { 계정검사: () => 판.계정들.map(a => ({ ...a })), 고정파일경로: () => null } } });
  assert.equal(r.code, 0, r.stderr);
  assert.ok(!/서버 슬롯/.test(r.stderr), '임대 장부 없이 8슬롯을 썼다');
  assert.equal(읽기(판.뿌리, 'n.txt'), 'n');
  assert.deepEqual(본것, [{ 미러: false, 작업본: true }], '미푸시 커밋이 공용 미러에 들어갔거나 작업 폴더에 없다');
  assert.ok(!있나(판.미러));
  assert.ok(!판.명령들.some(c => /update-ref refs\/synk-base\/last/.test(c.명령)), '공용 미러 동기화 명령을 보냈다');
  assert.ok(판.명령들.some(c => /\.sync\.bundle/.test(c.명령) && c.input.length > 0), '작업 폴더 전용 동기화로 보내지 않았다');
  // 표식이 없는 순수 단일 슬롯 서버의 준비 명령은 @@MULTI_SERVER를 내지 않는다(예전 동기화 그대로).
  for (const [준비, 답] of [[false, ''], [true, '@@MULTI_SERVER']]) {
    const 서버 = 슬롯판(t, { 준비 });
    const 줄 = 원격.준비명령({ 작업ID: 'c-1', 머리: 'a'.repeat(40), 원본주소: null, ...서버.자리 }).split('\n').find(x => x.includes('@@MULTI_SERVER'));
    assert.equal(서버.셸(줄).stdout.trim(), 답, `표식 ${준비}`);
  }
});

test('GA3 · GA4 · GA5 · GA6 · CA1 · CA2 · node_modules는 체크아웃 뒤에 베끼고, 묶음은 EXIT에서 지우며, 폴더 없는 슬롯 참조를 치우고, --슬롯은 서버를 깨우기 전에 거절하고, 계정 루프의 장부 오류는 멈춘다', 끝까지, async t => {
  const 슬 = 원격.슬롯자리만들기({ 인증루트: '/x/ram', 잠금루트: '/x/claude-lock', 작업루트: '/x/jobs', 미러루트: '/x/m.git', 노드캐시: '/x/nc', 슬롯잠금루트: '/x/sl', 슬롯작업루트: '/x/sj', 슬롯인증루트: '/x/sa' }, 3);
  // GA3 — 꺼내지 않는 작업본은 node_modules를 베끼지 않고, 슬롯 동기화가 체크아웃 바로 뒤에 베낀다.
  const 비움 = 원격.작업본명령({ 작업ID: 'c-1', 머리: 'a'.repeat(40), 앞길: '', 꺼냄: false, ...슬 });
  assert.ok(!비움.includes('cp -a'), '꺼내기 전에 node_modules를 베꼈다');
  assert.ok(원격.작업본명령({ 작업ID: 'c-1', 머리: 'a'.repeat(40), 앞길: '', ...슬 }).includes('cp -a "$3/node_modules" node_modules'));
  const 동기 = 원격.슬롯동기화명령({ 작업ID: 'c-1', 머리: 'a'.repeat(40), ...슬 });
  차례로(동기, ['git checkout -q --detach "$3"', 'cp -a "$4/node_modules" node_modules', '"$NODE_CACHE"'], 'node_modules 차례');
  // GA4 — 묶음을 쓰기 전에 runner 쪽 EXIT 덫을 걸고, 슬롯 사용자 쪽도 EXIT에서 지운다.
  차례로(동기, ['B="$JOB_DIR/.sync.bundle"', 'trap \'sudo -n rm -f "$B" </dev/null 2>/dev/null || true\' EXIT', 'trap synk_rm_bundle EXIT', 'cat > "$B"'], '묶음 덫 차례');
  // GA5 · CA1 — 슬롯 작업의 미러 참조는 slot-N 아래이고, 같은 슬롯을 잡은 다음 작업이 폴더 없는 참조를 모두 치운다(다른 슬롯 참조는 그대로).
  assert.equal(원격.작업참조('c-1', 3), 'refs/synk-claude/slot-3/c-1');
  assert.equal(원격.작업참조('c-1'), 'refs/synk-claude/c-1');
  assert.ok(원격.준비명령({ 작업ID: 'c-1', 머리: 'a'.repeat(40), 원본주소: null, ...슬 }).includes('"refs/synk-claude/slot-3/"'));
  assert.ok(!원격.버린작업치우기.includes('for-each-ref'), '단일 슬롯 청소가 슬롯 참조를 훑는다');
  const 청소판 = 슬롯판(t);
  const { 집, 뿌리 } = 청소판;
  const 줄 = 원격.버린작업치우기만들기(3).split('\n').find(x => x.includes('for-each-ref'));
  const 준비 = [`set -euo pipefail; M='${뿌리}/m.git'; git init -q --bare "$M"; mkdir -p '${뿌리}/w' '${뿌리}/jobs/c-live' '${뿌리}/lock'; cd '${뿌리}/w'; git init -q; git -c user.name=a -c user.email=a@b commit -q --allow-empty -m x`,
    'h=$(git rev-parse HEAD); git push -q "$M" HEAD:refs/heads/main',
    'for r in slot-3/c-gone slot-3/c-live slot-4/c-other c-legacy; do git -C "$M" update-ref "refs/synk-claude/$r" "$h"; done'].join('\n');
  const 준비됨 = 청소판.셸(준비);
  assert.equal(준비됨.status, 0, 준비됨.stderr);
  const 돈 = 청소판.셸(`set -euo pipefail; MIRROR='${뿌리}/m.git'; JOBS_ROOT='${뿌리}/jobs'; MIRROR_LOCK_DIR='${뿌리}/lock'\n${줄}\ngit -C "$MIRROR" for-each-ref --format="%(refname)" refs/synk-claude`);
  assert.equal(돈.status, 0, 돈.stderr);
  assert.deepEqual(돈.stdout.trim().split('\n').sort(), ['refs/synk-claude/c-legacy', 'refs/synk-claude/slot-3/c-live', 'refs/synk-claude/slot-4/c-other']);
  assert.ok(fs.existsSync(path.join(집, 'lock', '.mirror.lock')), '미러 잠금 아래에서 지우지 않았다');
  // GA6 — 임대 장부가 없을 때 --슬롯을 주면 서버를 깨우지도 명령을 보내지도 않고 곧바로 실패한다.
  const 판 = 슬롯무대(t);
  let 깨움 = 0;
  const r = await 판.돌기({ aaa: {} }, { 인자: ['--슬롯', '3'], 덧: { ...판.슬롯덧, 오푸스: { 계정검사: () => 판.계정들.map(a => ({ ...a })), 고정파일경로: () => null }, 일꾼서버: { 주소얻기: async () => { 깨움++; return '1.2.3.4'; } } } });
  assert.equal(r.code, 1, r.stderr);
  assert.match(r.stderr, /--슬롯은 임대 장부가 있을 때만 쓴다/);
  assert.deepEqual([깨움, 판.명령들.length], [0, 0], '서버를 깨운 뒤에 거절했다');
  // CA2 — 첫 계정을 건너뛴 뒤 다음 계정을 빌리려는데 장부(SQLite)가 망가지면 임대 없이 다음 계정으로 가지 않고 멈춘다.
  const 판2 = 슬롯무대(t);
  let 망침 = false;
  판2.끼우기 = 명령 => {
    if (!망침 && /\[ ! -e "\$AUTH_DIR" \] && \[ ! -L "\$AUTH_DIR" \] && echo "@@READY"/.test(명령)) {
      망침 = true;
      fs.renameSync(판2.상태파일, `${판2.상태파일}.bak`);
      fs.mkdirSync(판2.상태파일);
    }
    return null;
  };
  const r2 = await 판2.돌기({ aaa: { full: true }, bbb: { write: { 'b.txt': 'b' } } }, { 덧: 판2.슬롯덧 });
  assert.ok(망침, '첫 계정의 로그인 폐기를 보지 못했다');
  assert.equal(r2.code, 1, r2.stderr);
  assert.match(r2.stderr, /계정 임대 장부를 쓰지 못해 멈춘다/);
  assert.ok(!판2.명령들.some(c => c.input.includes('tok-bbb')), '장부 오류인데 임대 없이 다음 계정의 로그인을 보냈다');
  assert.equal(r2.로컬부름.length, 0, '장부 오류인데 이 PC에서 대신 돌았다');
  assert.ok(!있음(판2.뿌리, 'b.txt'));
});

// ── 원격 포화 시 20초만 확인하고 이 PC의 오푸스 워커로 넘기기(2026-12-09 유호님 지시) ──────────────

const 잠금명령대기초 = 판 => {
  const c = 판.명령들.find(x => /@@LOCKED/.test(x.명령));
  assert.ok(c, '잠금 명령을 보내지 않았다');
  return Number(/flock (?:-s )?-w (\d+) /.exec(c.명령)?.[1]);
};

test('로컬대체 · --로컬대체면 기본 잠금대기초가 로컬대체잠금대기초(20초)이고, 없으면 900초 그대로이며, 덧.잠금대기초가 늘 우선한다', 끝까지, async t => {
  assert.deepEqual([원격.로컬대체잠금대기초, 원격.잠금대기초], [20, 900]);
  const 대체 = 무대(t);
  const r = await 대체.돌기({ aaa: { write: { 'remote-only.txt': 'r' } } });
  assert.equal(r.code, 0, r.stderr);
  assert.equal(잠금명령대기초(대체), 20);
  const 기본 = 무대(t);
  const r2 = await 기본.돌기({ aaa: { write: { 'remote-only.txt': 'r' } } }, { 인자: [] });
  assert.equal(r2.code, 0, r2.stderr);
  assert.equal(잠금명령대기초(기본), 900);
  // 오푸스워커 auto 모드가 넣는 값(30초 · 5초)과 시험 주입값은 --로컬대체여도 그대로 쓴다.
  const 주입 = 무대(t);
  const r3 = await 주입.돌기({ aaa: { write: { 'remote-only.txt': 'r' } } }, { 덧: { 잠금대기초: 30 } });
  assert.equal(r3.code, 0, r3.stderr);
  assert.equal(잠금명령대기초(주입), 30);
});

test('로컬대체 · 서버 슬롯을 다른 작업이 쥐고 있으면 --로컬대체는 20초만 기다린 뒤 지시문을 보내지 않고 이 PC의 실행기로 넘긴다', 끝까지, async t => {
  const 판 = 무대(t);
  await 판.잠금쥐기(t, 'c-other');
  const 시작 = Date.now();
  const r = await 판.돌기({ aaa: { write: { 'remote-only.txt': 'r' } } });
  const 걸림 = Date.now() - 시작;
  assert.equal(r.code, 0, r.stderr);
  assert.match(r.stderr, /끝나기를 기다린다\(최대 20초\)/);
  assert.match(r.stderr, /서버를 쓰지 못해 이 PC에서 돈다/);
  assert.equal(잠금명령대기초(판), 20, '기본 20초를 서버 잠금 명령에 넘기지 않았다');
  assert.equal(r.로컬부름.length, 1, r.stderr);
  assert.ok(걸림 >= 19000 && 걸림 < 30000, `기다린 시간이 어긋났다(${걸림}ms)`);
  assert.ok(!판.명령들.some(c => c.input.includes('tok-')), '슬롯을 못 잡았는데 로그인을 보냈다');
  assert.ok(!있음(판.뿌리, 'remote-only.txt'));
});

test('로컬대체 · 단순 임대시간초과는 로컬대체불가가 아니고, 장부오류 · 자기교착은 여전히 로컬대체불가다', async t => {
  const 판 = 임대판(t, 2);
  const [가, 나] = 판.계정들;
  const 남 = 원격.계정임대잡기(판.db, { 후보목록: [가, 나], 작업ID: 'c-other' });
  const 남2 = 원격.계정임대잡기(판.db, { 후보목록: [가, 나], 작업ID: 'c-other2' });
  assert.ok(남.계정 && 남2.계정);
  const 임대 = { db: 판.db, 지금: null, 슬롯: 1, 작업ID: 'c-me', 대기초: 0, 간격ms: 10, env: {} };
  for (const 기다리기 of [원격.빈계정기다리기, 원격.임대기다리기]) {
    const r = await 조용히(async () => { try { await 기다리기(임대, [가, 나]); return null; } catch (e) { return e; } });
    assert.equal(r.code?.임대시간초과, true, `${기다리기.name}: ${r.code?.message}`);
    assert.equal(r.code.로컬대체불가, undefined, `${기다리기.name}가 임대시간초과에 로컬대체불가를 걸었다`);
  }
  // 장부(SQLite)를 열지 못하면 fail-closed다.
  const 망가진 = path.join(방(t, 'broken'), 'pin.sqlite');
  fs.mkdirSync(망가진);
  for (const 기다리기 of [원격.빈계정기다리기, 원격.임대기다리기]) {
    const r = await 조용히(async () => { try { await 기다리기({ ...임대, db: 망가진 }, [가]); return null; } catch (e) { return e; } });
    assert.equal(r.code?.로컬대체불가, true, `${기다리기.name}: ${r.code?.message}`);
    assert.match(r.code.message, /계정 임대 장부를 쓰지 못해 멈춘다/);
  }
  // 남은 계정을 이 워커를 부른 부모만 쥐고 있으면 자기교착 — 기다리지 않고 로컬대체불가로 멈춘다.
  const 부모판 = 임대판(t, 1);
  const 부모 = 원격.계정임대잡기(부모판.db, { 후보목록: 부모판.계정들, 작업ID: 'c-parent' });
  const 부모env = { SYNK_OPUS_PARENT_LEASE_KEY: 부모.열쇠, SYNK_OPUS_PARENT_LEASE_ID: 부모.leaseId };
  for (const 기다리기 of [원격.빈계정기다리기, 원격.임대기다리기]) {
    const r = await 조용히(async () => { try { await 기다리기({ ...임대, db: 부모판.db, 대기초: 60, env: 부모env }, 부모판.계정들); return null; } catch (e) { return e; } });
    assert.deepEqual([r.code?.자기교착, r.code?.로컬대체불가], [true, true], `${기다리기.name}: ${r.code?.message}`);
    assert.match(r.code.message, /SELF_PARENT_LEASE_DEADLOCK/);
  }
});

test('로컬대체 · 모든 계정을 다른 원격 작업이 빌려 쓰면 --로컬대체는 서버를 깨우지 않고 20초만 기다린 뒤 이 PC로 넘기고, --로컬대체가 없으면 종료 1이다', 끝까지, async t => {
  const 판 = 슬롯무대(t);
  const 남들 = 판.계정들.map((a, i) => 원격.계정임대잡기(판.상태파일, { 후보목록: [a], 작업ID: `c-other${i}` }));
  assert.ok(남들.every(x => x.계정));
  let 깨움 = 0;
  const 일꾼서버 = { 주소얻기: async () => { 깨움++; return '1.2.3.4'; } };
  const 시작 = Date.now();
  const r = await 판.돌기({ aaa: {}, bbb: {} }, { 덧: { ...판.슬롯덧, 일꾼서버 } });
  const 걸림 = Date.now() - 시작;
  assert.equal(r.code, 0, r.stderr);
  assert.match(r.stderr, /모두 다른 원격 작업이 쓰고 있어 기다린다/);
  assert.match(r.stderr, /서버를 쓰지 못해 이 PC에서 돈다 · 구독 계정을 모두 다른 원격 작업이 쓰고 있어 빌리지 못했다/);
  assert.equal(r.로컬부름.length, 1, r.stderr);
  assert.ok(걸림 >= 19000 && 걸림 < 30000, `기다린 시간이 어긋났다(${걸림}ms)`);
  assert.deepEqual([깨움, 판.명령들.length], [0, 0], '계정을 빌리지 못했는데 서버를 깨웠다');
  // --로컬대체가 없으면 예전처럼 종료 1이고 이 PC에서 돌지 않는다.
  const 없음 = await 판.돌기({ aaa: {}, bbb: {} }, { 인자: [], 덧: { ...판.슬롯덧, 일꾼서버, 잠금대기초: 1 } });
  assert.equal(없음.code, 1, 없음.stderr);
  assert.match(없음.stderr, /서버를 쓰지 못했다 · 구독 계정을 모두 다른 원격 작업이 쓰고 있어 빌리지 못했다/);
  assert.deepEqual([없음.로컬부름.length, 깨움], [0, 0]);
  assert.deepEqual(판.임대행().map(x => x.job_id).sort(), 남들.map((_, i) => `c-other${i}`));
});

test('로컬대체 · 슬롯을 쥔 뒤 계정 임대가 시간 초과되면 지시문을 보내기 전이므로 --로컬대체는 이 PC로 넘기고, 없으면 예전처럼 멈춘다', 끝까지, async t => {
  for (const 대체 of [true, false]) {
    const 판 = 슬롯무대(t);
    let 남들 = null;
    // 슬롯 잠금을 띄우는 순간 다른 작업이 모든 계정을 빌린다 — 서버를 깨우기 전 확인은 통과하고 슬롯 안의 임대에서 막힌다.
    판.스폰끼우기 = 명령 => { if (!남들 && /@@LOCKED/.test(명령)) 남들 = 판.계정들.map((a, i) => 원격.계정임대잡기(판.상태파일, { 후보목록: [a], 작업ID: `c-late${i}` })); };
    const r = await 판.돌기({ aaa: { write: { 'remote-only.txt': 'r' } }, bbb: {} }, { 인자: 대체 ? ['--로컬대체'] : [], 덧: { ...판.슬롯덧, 잠금대기초: 1 } });
    assert.ok(남들?.every(x => x.계정), '슬롯을 잡는 사이 계정을 빌리지 못했다');
    assert.ok(!판.명령들.some(c => c.input.includes('tok-')), '계정을 빌리지 못했는데 로그인을 보냈다');
    assert.ok(!있음(판.뿌리, 'remote-only.txt'));
    if (대체) {
      assert.equal(r.code, 0, r.stderr);
      assert.match(r.stderr, /서버를 쓰지 못해 이 PC에서 돈다 · 구독 계정을 모두 다른 원격 작업이 쓰고 있어 빌리지 못했다/);
      assert.equal(r.로컬부름.length, 1, r.stderr);
    } else {
      assert.equal(r.code, 1, r.stderr);
      assert.match(r.stderr, /모두 다른 원격 작업이 쓰고 있어 더 넘어가지 않는다/);
      assert.equal(r.로컬부름.length, 0, r.stderr);
    }
    assert.deepEqual(판.임대행().map(x => x.job_id).sort(), 판.계정들.map((_, i) => `c-late${i}`), '내 임대를 남겼다');
  }
});

/** 흉내 시계 — 앞당기기(초)만큼 Date.now를 앞으로 민다(시험이 끝나면 되돌린다). 실제 걸린 시간은 performance.now로 잰다. */
const 흉내시계 = t => {
  const 원래 = Date.now;
  let 더함 = 0;
  t.after(() => { Date.now = 원래; });
  Date.now = () => 원래() + 더함;
  return { 앞당기기: 초 => { 더함 += 초 * 1000; } };
};
const 될때까지 = async (확인, 말, ms = 120000) => {
  const 시작 = performance.now();
  while (!확인()) { if (performance.now() - 시작 > ms) throw new Error(말); await 잠깐(50); }
};

test('로컬대체 · GA10 · 짧은 대기초를 주면 슬롯이 찼을 때 그 시간만 기다리고 이 PC로 넘긴다', 끝까지, async t => {
  const 판 = 무대(t);
  await 판.잠금쥐기(t, 'c-other');
  const 시작 = performance.now();
  const r = await 판.돌기({ aaa: {} }, { 덧: { 잠금대기초: 2 } });
  const 걸림 = performance.now() - 시작;
  assert.equal(r.code, 0, r.stderr);
  assert.equal(잠금명령대기초(판), 2);
  assert.equal(r.로컬부름.length, 1, r.stderr);
  assert.ok(걸림 >= 1500 && 걸림 < 15000, `기다린 시간이 어긋났다(${걸림}ms)`);
});

test('로컬대체 · GB1 · 지시문을 보낸 뒤의 계정 교체는 --로컬대체나 덧.잠금대기초 30초여도 900초까지 기다리고(덧.전송후임대대기초를 주면 그 값), 앞 계정이 고친 파일까지 되받는다', 끝까지, async t => {
  const 시계 = 흉내시계(t);
  for (const { 덧더, 지남, 풀기 } of [
    { 덧더: {}, 지남: 800, 풀기: true }, { 덧더: {}, 지남: 901, 풀기: false },
    { 덧더: { 잠금대기초: 30 }, 지남: 800, 풀기: true }, { 덧더: { 잠금대기초: 30 }, 지남: 901, 풀기: false }, // 오푸스워커.js auto 모드
    { 덧더: { 잠금대기초: 30, 전송후임대대기초: 100 }, 지남: 80, 풀기: true }, { 덧더: { 잠금대기초: 30, 전송후임대대기초: 100 }, 지남: 101, 풀기: false },
  ]) {
    const 판 = 슬롯무대(t);
    const 남 = 원격.계정임대잡기(판.상태파일, { 후보목록: [판.계정들[1]], 작업ID: 'c-other' });
    assert.ok(남.계정);
    // aaa가 파일을 고친 뒤 한도에 걸린다 — 다음 계정 bbb는 다른 작업이 쓰고 있다. 잠금대기초는 전송 전 예산만 바꾸고, 전송 뒤는 전송후임대대기초(기본 900초)로 돈다.
    const 일 = 판.돌기({ aaa: { write: { 'a.txt': 'a' }, limit: true }, bbb: { write: { 'b.txt': 'b' } } }, { 덧: { ...판.슬롯덧, ...덧더 } });
    let 끝남 = false;
    일.finally(() => { 끝남 = true; }).catch(() => {});
    await 될때까지(() => 끝남 || (판.기록().some(x => x.who === 'aaa' && x.prompt) && !판.임대행().some(x => x.job_id !== 'c-other')), 'aaa의 임대가 풀리지 않았다');
    await 잠깐(500); // 다음 임대를 기다리기 시작했다
    assert.equal(끝남, false, '다음 계정을 기다리지 않고 끝났다');
    시계.앞당기기(지남);
    if (풀기) {
      await 잠깐(1000); // 간격(100ms)마다 여러 번 다시 본다 — 전송 전 예산(20초 · 30초)이면 여기서 중단된다
      assert.equal(끝남, false, `${지남}초에 중단됐다`);
      원격.계정임대풀기(판.상태파일, 남.열쇠, 남.leaseId);
    }
    const r = await 일;
    assert.deepEqual(판.기록().filter(x => x.prompt).map(x => x.who), 풀기 ? ['aaa', 'bbb'] : ['aaa']);
    assert.equal(r.로컬부름.length, 0, '지시문을 보낸 뒤인데 이 PC에서 다시 돌았다');
    if (풀기) {
      assert.equal(r.code, 0, r.stderr);
      assert.deepEqual([읽기(판.뿌리, 'a.txt'), 읽기(판.뿌리, 'b.txt')], ['a', 'b'], '앞 계정이 고친 파일을 되받지 못했다');
    } else {
      assert.notEqual(r.code, 0, r.stderr);
      assert.match(r.stderr, /모두 다른 원격 작업이 쓰고 있어 더 넘어가지 않는다/);
    }
  }
});

test('로컬대체 · GB2 · 계정 대기와 슬롯 대기는 예산 하나를 함께 써서 뒤 단계가 새로 세지 않는다', 끝까지, async t => {
  const 판 = 슬롯무대(t);
  await 판.잠금쥐기(t, 'c-old'); // 예전 판 단일 슬롯 작업 — 8슬롯 잠금도 이것을 기다린다
  const 남들 = 판.계정들.map((a, i) => 원격.계정임대잡기(판.상태파일, { 후보목록: [a], 작업ID: `c-other${i}` }));
  // 작업 폴더를 준비하는 시간은 계정 대기 예산에 포함되지 않는다.
  const 대기 = Promise.withResolvers();
  const 일 = 판.돌기({ aaa: {}, bbb: {} }, {
    덧: { ...판.슬롯덧, 잠금대기초: 6 },
    알림받기: 글 => { if (글.includes('쓸 수 있는 구독 계정을 모두')) 대기.resolve(performance.now()); },
  });
  const 시작 = await Promise.race([대기.promise, 일.then(r => assert.fail('계정 대기 전에 끝났다: ' + r.stderr))]);
  await 잠깐(4000);
  assert.deepEqual(판.명령들, [], '계정을 기다리는데 서버에 명령을 보냈다');
  원격.계정임대풀기(판.상태파일, 남들[0].열쇠, 남들[0].leaseId);
  const r = await 일;
  const 걸림 = performance.now() - 시작;
  assert.equal(r.code, 0, r.stderr);
  assert.equal(r.로컬부름.length, 1, r.stderr);
  assert.ok([1, 2].includes(잠금명령대기초(판)), `슬롯 대기가 남은 예산이 아니다(${잠금명령대기초(판)}초)`);
  assert.ok(걸림 >= 4500 && 걸림 < 9500, `합친 대기가 예산을 넘겼다(${걸림}ms)`);
});

test('로컬대체 · GB2 · 계정을 기다리다 예산을 다 쓰면 슬롯을 기다리지 않고, 슬롯에서 다 쓰면 임대를 한 번만 본다 · 서버를 켜는 시간은 예산에서 빼지 않는다', 끝까지, async t => {
  const 시계 = 흉내시계(t);
  // ① 계정이 풀린 순간 예산도 다 됐다 — 서버를 깨우지도 잠금 명령을 보내지도 않는다.
  const 가 = 슬롯무대(t);
  const 남들 = 가.계정들.map((a, i) => 원격.계정임대잡기(가.상태파일, { 후보목록: [a], 작업ID: `c-other${i}` }));
  let 깨움 = 0;
  const 일 = 가.돌기({ aaa: {}, bbb: {} }, { 덧: { ...가.슬롯덧, 잠금대기초: 60, 일꾼서버: { 주소얻기: async () => { 깨움++; return '1.2.3.4'; } } } });
  await 잠깐(700);
  시계.앞당기기(61);
  원격.계정임대풀기(가.상태파일, 남들[0].열쇠, 남들[0].leaseId);
  const r = await 일;
  assert.equal(r.code, 0, r.stderr);
  assert.match(r.stderr, /서버를 쓰지 못해 이 PC에서 돈다 · 서버의 작업 잠금을 잡지 못했다\(대기 예산 초과\)/);
  assert.deepEqual([r.로컬부름.length, 깨움, 가.명령들.length], [1, 0, 0]);
  // ② 슬롯을 잡는 사이 예산이 다 되고 모든 계정이 빌려졌다 — 임대를 한 번만 보고 넘긴다(60초를 새로 세지 않는다).
  const 나 = 슬롯무대(t);
  let 늦음 = null;
  나.스폰끼우기 = 명령 => {
    if (늦음 || !/@@LOCKED/.test(명령)) return;
    늦음 = 나.계정들.map((a, i) => 원격.계정임대잡기(나.상태파일, { 후보목록: [a], 작업ID: `c-late${i}` }));
    시계.앞당기기(61);
  };
  const 시작 = performance.now();
  const r2 = await 나.돌기({ aaa: {}, bbb: {} }, { 덧: { ...나.슬롯덧, 잠금대기초: 60 } });
  assert.equal(r2.code, 0, r2.stderr);
  assert.ok(늦음?.every(x => x.계정));
  assert.match(r2.stderr, /이 PC에서 돈다 · 구독 계정을 모두 다른 원격 작업이 쓰고 있어 빌리지 못했다/);
  assert.equal(r2.로컬부름.length, 1, r2.stderr);
  assert.ok(performance.now() - 시작 < 50000, '예산을 다 썼는데 임대를 새로 기다렸다');
  // ③ 꺼진 서버를 켜느라 예산보다 오래 걸려도 빈 슬롯을 두고 넘어가지 않는다.
  const 다 = 슬롯무대(t);
  const r3 = await 다.돌기({ aaa: { write: { 'n.txt': 'n' } } }, { 덧: { ...다.슬롯덧, 일꾼서버: { 주소얻기: async () => { 시계.앞당기기(60); return '1.2.3.4'; } } } });
  assert.equal(r3.code, 0, r3.stderr);
  assert.equal(잠금명령대기초(다), 20);
  assert.deepEqual([읽기(다.뿌리, 'n.txt'), r3.로컬부름.length], ['n', 0]);
});

test('로컬대체 · GA4 · --로컬대체가 없는 원격 전용 호출은 계정을 기다린 시간을 슬롯 대기에서 빼지 않고 잠금대기초를 그대로 준다', 끝까지, async t => {
  const 시계 = 흉내시계(t);
  const 판 = 슬롯무대(t);
  const 남들 = 판.계정들.map((a, i) => 원격.계정임대잡기(판.상태파일, { 후보목록: [a], 작업ID: `c-other${i}` }));
  const 일 = 판.돌기({ aaa: { write: { 'r.txt': 'r' } }, bbb: {} }, { 인자: [], 덧: { ...판.슬롯덧, 잠금대기초: 60 } });
  await 잠깐(700);
  assert.deepEqual(판.명령들, [], '계정을 기다리는데 서버에 명령을 보냈다');
  시계.앞당기기(50); // 합산이면 슬롯에 10초만 남는다
  원격.계정임대풀기(판.상태파일, 남들[0].열쇠, 남들[0].leaseId);
  const r = await 일;
  assert.equal(r.code, 0, r.stderr);
  assert.equal(잠금명령대기초(판), 60, '원격 전용인데 계정 대기 시간을 슬롯 대기에서 뺐다');
  assert.deepEqual([읽기(판.뿌리, 'r.txt'), r.로컬부름.length], ['r', 0]);
});

test('로컬대체 · GB3 · 잠금대기초 0은 기본값으로 덮이지 않고, 한 번만 보고 이 PC로 넘긴다', 끝까지, async t => {
  const 판 = 무대(t);
  await 판.잠금쥐기(t, 'c-other');
  const 시작 = performance.now();
  const r = await 판.돌기({ aaa: {} }, { 덧: { 잠금대기초: 0 } });
  assert.equal(r.code, 0, r.stderr);
  assert.equal(잠금명령대기초(판), 0);
  assert.equal(r.로컬부름.length, 1, r.stderr);
  assert.ok(performance.now() - 시작 < 15000, '0초인데 기다렸다');
  // 비어 있으면 0초여도 첫 시도로 잡아 서버에서 돈다.
  const 빈판 = 슬롯무대(t);
  const r2 = await 빈판.돌기({ aaa: { write: { 'n.txt': 'n' } } }, { 덧: { ...빈판.슬롯덧, 잠금대기초: 0 } });
  assert.equal(r2.code, 0, r2.stderr);
  assert.deepEqual([읽기(빈판.뿌리, 'n.txt'), r2.로컬부름.length], ['n', 0]);
  // 계정이 모두 빌려졌어도 한 번만 본다.
  const 찬판 = 슬롯무대(t);
  for (const [i, a] of 찬판.계정들.entries()) assert.ok(원격.계정임대잡기(찬판.상태파일, { 후보목록: [a], 작업ID: `c-other${i}` }).계정);
  const r3 = await 찬판.돌기({ aaa: {}, bbb: {} }, { 덧: { ...찬판.슬롯덧, 잠금대기초: 0 } });
  assert.equal(r3.code, 0, r3.stderr);
  assert.deepEqual([r3.로컬부름.length, 찬판.명령들.length], [1, 0]);
});

test('슬롯 잠금 · GB3 · 대기초 0이면 비었을 때는 첫 시도로 쥐고, 찼으면 기다리지 않고 75로 끝난다(단일 슬롯 · 8슬롯)', 끝까지, async t => {
  for (const 준비 of [true, false]) {
    const 판 = 슬롯판(t, { 준비 });
    const 슬롯 = 준비 ? 3 : null;
    const 쥔것 = await 판.쥐기('c-zero', { 대기초: 0, 슬롯 });
    const 시작 = performance.now();
    const 막힘 = 판.잡기('c-busy', { 대기초: 0, 슬롯 });
    assert.equal(await 막힘.닫힘(), 75, 막힘.오류());
    assert.ok(performance.now() - 시작 < 10000, '0초인데 기다렸다');
    assert.ok(!/@@LOCKED/.test(막힘.글()));
    await 판.놓기(쥔것);
  }
});

test('점검 · GB4 · 일수 제한이 없으면 「구독보다 먼저 사용」, 일수를 주면 「임박」으로 낸다', async t => {
  const d = 방(t, 'credit');
  const 날 = (n, timeZone) => new Intl.DateTimeFormat('en-CA', { timeZone }).format(new Date(Date.now() + n * 86400000));
  const 키 = [['soon', 3], ['later', 25]].map(([이름, 일]) => {
    const 값 = `sk-ant-api03-test-${이름}`;
    fs.writeFileSync(path.join(d, `${이름}.txt`), 값);
    return { 이름, 키파일: `${이름}.txt`, 갱신일: null, 만료일: 날(일), 결제수단없음확인: 날(0, 'Asia/Seoul'), 키지문: 크레딧.키지문계산(값) };
  });
  fs.writeFileSync(path.join(d, '목록.json'), JSON.stringify({ 키, 한도키: [] }));
  const env = { SYNK_CLAUDE_KEYS: path.join(d, '목록.json'), SYNK_CLAUDE_KEY_STATE: path.join(d, '상태.json'), SYNK_CLAUDE_KEY_LEDGER: path.join(d, '기록.jsonl') };
  const 돌기 = 인자 => 조용히(() => 원격.실행(['--점검', ...인자], { SYNK_OPUS_WORKER_STATE: path.join(d, 'pin.sqlite'), ...env }, { 열쇠있음: () => true, 일꾼서버: { 주소얻기: async () => null } }));
  const 무제한 = await 돌기([]);
  assert.match(무제한.stdout, /^무료 API 크레딧\(auto · 일수 제한 없음\): 구독보다 먼저 사용 soon\(D-\d+\), later\(D-\d+\) · 나머지 없음$/m);
  const 좁힘 = await 돌기(['--크레딧임박일', '10']);
  assert.match(좁힘.stdout, /^무료 API 크레딧\(auto · 임박 10일\): 임박 soon\(D-\d+\) · 나머지 later\(D-\d+\)$/m);
});
