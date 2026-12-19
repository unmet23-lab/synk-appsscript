'use strict';
// 서버준비 스크립트(tools/자동화서버/서버준비.sh)가 디스크 자동 정리를 서버에 까는 자리와, 멈춘 시험 컨테이너와 패키지 캐시를 치우는 조건을 본다.
// 12-19 한 파일에 있던 시험을 글자 그대로 옮겼다. 나눈 까닭과 자리는 tests/lib/자동화서버판.cjs 머리에 있다.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { tmp, write, 읽, 길, gitBash, 준비글, 셸함수, 셸, 정리글, 정리판, 시험물림 } = require('./lib/자동화서버정리판.cjs');

// ---------- 디스크 자동 정리(12-10) ----------

test('디스크 정리 설치: 저널 상한 · 스크립트 · systemd 타이머를 원자적으로 쓰고, 실패는 숨기지 않는다(GA12 · GA13 · GA14)', { skip: !gitBash() && 'bash 없음' }, (t) => {
  const s = 준비글(), d = tmp(t, 'ensure-gc');
  assert.ok(!s.includes('\r'));
  const 배포 = 셸함수('deploy_all');
  assert.ok(배포.indexOf('ensure_dirs') < 배포.indexOf('ensure_disk_gc') && 배포.indexOf('ensure_disk_gc') < 배포.indexOf('resume_install'));
  for (const x of ['etc/systemd/journald.conf.d', 'etc/systemd/system', 'etc/cron.daily', 'usr/local/sbin']) fs.mkdirSync(path.join(d, x), { recursive: true });
  const 스크립트 = /^disk_gc_script\(\) \{\n[\s\S]*?^SYNK_DISK_GC\n\}$/m.exec(s)[0];
  const 함수 = 셸함수('ensure_disk_gc').replace(/\/(etc|usr\/local)\//g, `${길(d)}/$1/`);
  const 해 = (더 = '') => 셸(d, `systemctl() { echo "systemctl $*"; }\ninstall() { :; }\nchown() { echo "chown $1 \${2##*/}"; }\nchmod() { echo "chmod $1 \${2##*/}"; }\n${스크립트}\n${셸함수('disk_gc_service')}\n${셸함수('disk_gc_timer')}\n${셸함수('put_root_file')}\n${함수}\n${더}\nensure_disk_gc\necho DONE`);
  const conf = path.join(d, 'etc/systemd/journald.conf.d/synk-auto.conf'), 옛크론 = write(path.join(d, 'etc/cron.daily/synk-auto-disk-gc'), 'x');
  // journald 재적용이 실패하면 설치가 멈추고, 설정을 걷어 다음 설치가 다시 적용한다
  const 저널실패 = 해('systemctl() { [ "$1" != reload-or-restart ]; }');
  assert.deepEqual([저널실패.status, fs.existsSync(conf)], [1, false]);
  assert.match(저널실패.stderr, /저널 상한을 적용하지 못했다/);
  // r3 GA7: 기존 설정이 있었으면 걷지 않고 원래 내용으로 되돌린다(백업 임시 파일도 남지 않는다)
  write(conf, '[Journal]\nSystemMaxUse=300M\n');
  const 되돌림 = 해('systemctl() { [ "$1" != reload-or-restart ]; }');
  assert.equal(되돌림.status, 1);
  assert.match(되돌림.stderr, /저널 상한을 적용하지 못했다/);
  assert.equal(읽(conf), '[Journal]\nSystemMaxUse=300M\n', '기존 설정을 그대로 되살린다');
  assert.deepEqual(fs.readdirSync(path.dirname(conf)), ['synk-auto.conf'], '백업 · 임시 파일이 남지 않는다');
  fs.rmSync(conf);
  const 첫 = 해();
  assert.equal(첫.status, 0, 첫.stderr);
  assert.match(첫.stdout, /systemctl reload-or-restart systemd-journald\n[\s\S]*systemctl daemon-reload\nsystemctl enable --now synk-disk-gc\.timer\n[\s\S]*DONE/);
  assert.equal(읽(conf), '[Journal]\nSystemMaxUse=150M\nMaxRetentionSec=14day\n');
  assert.equal(읽(path.join(d, 'usr/local/sbin/synk-auto-disk-gc')), 정리글());
  assert.match(첫.stdout, /chown root:root \.synk-auto-disk-gc\.\w+\nchmod 0755/);
  for (const n of ['synk-auto.conf', 'synk-disk-gc.service', 'synk-disk-gc.timer']) assert.match(첫.stdout, new RegExp(`chown root:root \\.${n.replaceAll('.', '\\.')}\\.\\w+\\nchmod 0644`), n);
  const 타이머 = 읽(path.join(d, 'etc/systemd/system/synk-disk-gc.timer')), 단위 = 읽(path.join(d, 'etc/systemd/system/synk-disk-gc.service'));
  assert.match(타이머, /^OnCalendar=\*-\*-\* 04:15:00 Asia\/Seoul\nPersistent=true$/m);
  assert.match(타이머, /^WantedBy=timers\.target$/m);
  assert.match(단위, /^ExecStart=\/usr\/local\/sbin\/synk-auto-disk-gc$/m);
  assert.equal(fs.existsSync(옛크론), false, '옛 cron.daily 파일은 치운다');
  assert.doesNotMatch(함수, /command -v (cron|anacron)/);
  const 둘 = 해();
  assert.equal(둘.status, 0, 둘.stderr);
  assert.match(둘.stdout, /systemctl reload-or-restart systemd-journald\n/, 'GA17: 내용이 같아도 다시 적용한다(앞 설치가 적용 전에 끊겼을 수 있다)');
  const 같은실패 = 해('systemctl() { [ "$1" != reload-or-restart ]; }');
  assert.equal(같은실패.status, 1);
  assert.match(같은실패.stderr, /저널 상한을 적용하지 못했다/);
  assert.equal(읽(conf), '[Journal]\nSystemMaxUse=150M\nMaxRetentionSec=14day\n', '같은 내용의 재적용 실패는 설정을 걷지 않는다');
  for (const [x, n] of [['etc/systemd/journald.conf.d', 1], ['etc/systemd/system', 2], ['usr/local/sbin', 1]]) assert.equal(fs.readdirSync(path.join(d, x)).length, n, '임시 파일이 남지 않는다');
  for (const f of ['chown', 'chmod']) {
    const r = 해(`${f}() { case "$2" in */.*) ;; *) return 1 ;; esac; }`);
    assert.equal(r.status, 1, f);
    assert.match(r.stderr, /권한을 맞추지 못했다/, `내용이 같아도 ${f} 실패는 실패다`);
  }
  assert.equal(해('cmp() { return 1; }\nmv() { return 1; }').status, 1, '쓰지 못하면 조용히 넘어가지 않는다');
  // GA14: 설정 자리에 고리가 있으면(끊긴 고리도) 덮거나 지우지 않고 멈춘다
  const 너머 = path.join(d, 'elsewhere.conf');
  for (const 있음 of [true, false]) {
    fs.rmSync(conf, { force: true });
    if (있음) write(너머, '남의 설정\n'); else fs.rmSync(너머);
    fs.symlinkSync(너머, conf);
    const r = 해();
    assert.equal(r.status, 1);
    assert.match(r.stderr, /고리가 끼어 있다: \S*synk-auto\.conf/);
    assert.doesNotMatch(r.stdout, /journald/);
    assert.equal(fs.readlinkSync(conf), 너머);
    if (있음) assert.equal(읽(너머), '남의 설정\n');
  }
  fs.rmSync(conf);
  for (const x of ['daemon-reload', 'enable']) assert.match(해(`systemctl() { [ "$1" != ${x} ]; }`).stderr, /타이머를 켜지 못했다/, x);
  const n = spawnSync(gitBash(), ['-n', 길(write(path.join(d, 'gc.sh'), 정리글()))], { encoding: 'utf8' });
  assert.equal(n.status, 0, n.stderr);
  assert.doesNotMatch(정리글(), /container prune|image prune|volume|system prune|docker rmi/);
});

test('디스크 정리: 하루 넘은 고아 시험 컨테이너만 치우고, 조건이 하나라도 어긋나면 둔다(GA2)', { skip: !gitBash() && 'bash 없음' }, (t) => {
  const w = 정리판(t), m = 시험물림('r1');
  w.컨테이너('old-exited', { mounts: m });
  w.컨테이너('old-dead', { status: 'dead', mounts: m });
  const 둘것 = {
    // r3 GA10: 도는 컨테이너는 하루가 넘어도 지우지 않고 알리기만 한다. 끝난 시각이 없거나(0001년) 상태가 끝남이 아니면 둔다.
    'old-running': { running: true, mounts: m },
    'never-started': { started: null, finished: null, mounts: m },
    'restarting': { status: 'restarting', mounts: m },
    'paused-false': { status: 'paused', mounts: m },
    'odd-running': { running: 'maybe', mounts: m },
    'just-created': { created: 1, started: null, finished: null, mounts: m },
    'just-finished': { finished: 2, mounts: m },
    'just-started': { running: true, started: 3, mounts: m },
    'bad-time': { finished: '?', mounts: m },
    'other-image': { image: 'postgres:16', mounts: m },
    'net-bridge': { network: 'bridge', mounts: m },
    'net-host': { network: 'host', mounts: m },
    'has-port': { ports: 1, mounts: m },
    'publish-all': { publish: true, mounts: m },
    'not-test': { args: ['node', 'server.js', '--test-like'], mounts: m },
    'has-app': { mounts: [...m, ['/app', '/opt/synk/releases/r1']] },
    'has-data': { mounts: [...m, ['/data', '!/srv/data', 'bind', true]] },
    'has-volume': { mounts: [...m, ['/parent', '!/var/lib/docker/volumes/a', 'volume']] },
    writable: { mounts: [['/candidate', '/opt/synk/releases/r1', 'bind', true]] },
    'outside-src': { mounts: [['/candidate', '!/srv/other']] },
    'dotdot-src': { mounts: [['/candidate', '/opt/synk/releases/r1/../../x']] },
    'parent-only': { mounts: [['/parent', '/opt/synk/releases/r1']] },
    'no-mount': { mounts: [] },
  };
  for (const [id, o] of Object.entries(둘것)) w.컨테이너(id, o);
  w.돌림();
  assert.deepEqual(w.지운컨테이너(), ['old-dead', 'old-exited']);
  assert.match(w.부른(), /logger -t synk-auto-disk-gc -- 하루 넘게 도는 시험 컨테이너가 있어 지우지 않고 둠: old-running/);
  assert.doesNotMatch(w.부른(), /지우지 않고 둠: (just-started|never-started)/, '하루가 안 됐거나 돌지 않는 것은 알리지 않는다');
  assert.ok(fs.existsSync(path.join(w.d, 'c/old-running.info')));
});

test('12-10 r2 GA11: 컨테이너가 캐시 · 그 조상 · 그 아래를 물렸거나 컨테이너를 확인하지 못하면 npm · pip 캐시를 지우지 않는다', { skip: !gitBash() && 'bash 없음' }, (t) => {
  const 판 = (준비 = () => {}) => { const w = 정리판(t); for (const x of ['npm/_cacache', 'cache/pip']) w.폴더(`root/.${x}`, 1); 준비(w); w.돌림(); return ['root/.npm/_cacache', 'root/.cache/pip'].map((x) => fs.existsSync(path.join(w.d, x, 'sub/f.txt'))); };
  const 물림 = (...srcs) => (w) => w.컨테이너('app', { image: 'app:1', running: true, mounts: srcs.map((s, i) => [`/m${i}`, s]) });
  assert.deepEqual(판(), [false, false]);
  assert.deepEqual(판(물림('/srv/data')), [false, false], '상관없는 마운트');
  assert.deepEqual(판(물림('/root/.npm/_cacache')), [true, false], '캐시 자체');
  assert.deepEqual(판(물림('/root/.cache/pip/sub')), [false, true], '캐시 아래');
  assert.deepEqual(판(물림('/root/.cache/')), [false, true], '캐시 조상');
  assert.deepEqual(판(물림('/root')), [true, true], '/root');
  assert.deepEqual(판(물림('!/')), [true, true], '루트 전체');
  assert.deepEqual(판(물림('/root/.npm-other')), [false, false], '이름 앞부분만 같다');
  assert.deepEqual(판((w) => { fs.symlinkSync(path.join(w.d, 'root/.cache'), path.join(w.d, 'cache-link'), 'junction'); 물림('/cache-link')(w); }), [false, true], '고리를 거친 원본');
  assert.deepEqual(판((w) => w.둠('docker-fail')), [true, true], '확인하지 못하면 건너뛴다');
  assert.deepEqual(판((w) => { fs.renameSync(path.join(w.d, 'root'), path.join(w.d, 'root-real')); fs.symlinkSync(path.join(w.d, 'root-real'), path.join(w.d, 'root'), 'junction'); }), [true, true], '/root가 고리');
});

test('12-10 r3 GA3: Docker CLI가 없으면 컨테이너를 확인할 수 없으므로 npm · pip 캐시를 지우지 않는다', { skip: !gitBash() && 'bash 없음' }, (t) => {
  const w = 정리판(t);
  for (const x of ['npm/_cacache', 'cache/pip']) w.폴더(`root/.${x}`, 1);
  // 실제 PATH의 docker까지 감추려고 command -v docker만 실패시킨다
  const 감춤 = 'command() { if [ "$1" = -v ] && [ "$2" = docker ]; then return 1; fi; builtin command "$@"; }\n';
  w.돌림((s) => s.replace(/^(#!.*\n)/, (첫줄) => 첫줄 + 감춤));
  assert.deepEqual(['root/.npm/_cacache', 'root/.cache/pip'].map((x) => fs.existsSync(path.join(w.d, x, 'sub/f.txt'))), [true, true]);
  assert.match(w.부른(), /docker를 찾지 못해 캐시 정리를 건너뜀/);
  // 모의 docker가 PATH에 있으면 평소대로 지운다
  const 평소 = 정리판(t);
  assert.ok(fs.existsSync(path.join(평소.d, 'bin/docker')));
  for (const x of ['npm/_cacache', 'cache/pip']) 평소.폴더(`root/.${x}`, 1);
  평소.돌림();
  assert.deepEqual(['root/.npm/_cacache', 'root/.cache/pip'].map((x) => fs.existsSync(path.join(평소.d, x, 'sub/f.txt'))), [false, false]);
});

test('GA3: npm · pip 캐시가 마운트 지점 · 바인드 원본 · 고리면 지우지 않는다', { skip: !gitBash() && 'bash 없음' }, (t) => {
  const 뿌리 = '22 1 8:1 / / rw - ext4 /dev/sda1 rw';
  const 판 = (준비 = () => {}) => { const w = 정리판(t); for (const x of ['npm/_cacache', 'cache/pip']) w.폴더(`root/.${x}`, 1); 준비(w); w.돌림(); return ['root/.npm/_cacache', 'root/.cache/pip'].map((x) => fs.existsSync(path.join(w.d, x, 'sub/f.txt'))); };
  assert.deepEqual(판(), [false, false]);
  assert.deepEqual(판((w) => w.둠('proc/self/mountinfo', `${뿌리}\n40 22 8:3 /npm ${w.R}/root/.npm/_cacache rw - ext4 /dev/sdc1 rw\n`)), [true, false]);
  assert.deepEqual(판((w) => w.둠('proc/self/mountinfo', `${뿌리}\n40 22 8:1 ${w.R}/root/.cache/pip /srv/pip rw - ext4 /dev/sda1 rw\n`)), [false, true]);
  assert.deepEqual(판((w) => { const p = path.join(w.d, 'root/.cache/pip'); fs.renameSync(p, path.join(w.d, 'pip-real')); fs.symlinkSync(path.join(w.d, 'pip-real'), p, 'junction'); }), [false, true]);
});

test('디스크 정리: 설치 잠금을 쥐지 않고, 설치는 도는 정리를 먼저 멈춘다(GA6)', { skip: !gitBash() && 'bash 없음' }, (t) => {
  const g = 정리글();
  assert.match(g, /exec 9>\/run\/synk-auto-disk-gc\.lock/);
  assert.deepEqual(g.match(/^.*synk-auto-install\.lock.*$/gm).map((x) => x.trim()), ['! ( exec 8>/run/synk-auto-install.lock && flock -n 8 ) 2>/dev/null'], '설치 잠금은 하위 셸에서 묻기만 한다');
  assert.match(셸함수('deploy_all'), /verify_remote_commit "\$commit" "\$ignore"\n  stop_disk_gc\n  pause_install\n/);
  assert.match(준비글(), /^  deploy\)\s+install_lock; deploy_all/m, '설치 잠금을 쥔 뒤에 멈춘다');
  const d = tmp(t, 'stop-gc');
  const 해 = (잠금) => 셸(d, `systemctl() { echo "systemctl $*"; return 5; }\nflock() { echo "flock $*"; return ${잠금}; }\n${셸함수('stop_disk_gc').replace('/run/', `${길(d)}/`)}\nstop_disk_gc\necho DONE`);
  assert.equal(해(0).stdout, 'systemctl stop synk-disk-gc.service\nflock -w 30 8\nDONE\n', '단위가 아직 없어도 잇는다');
  const 막 = 해(1);
  assert.equal(막.status, 1);
  assert.match(막.stderr, /DISK_GC_RUNNING/);
});
