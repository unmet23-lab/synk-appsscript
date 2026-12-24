#!/usr/bin/env node
/**
 * 일꾼 서버 — 이 PC가 하던 무거운 일(시험 · 렌더)을 맡을 구글 클라우드 서버를 세우고 켜고 끈다(2026-11-26, 유호님 「네, 서버부터」).
 *
 * 자리: unmet23의 synk-radio-live 프로젝트(서울 asia-northeast3). unmet23은 프로젝트 한도(7개)가 차서 새 프로젝트를 못 만든다(11-26 실측).
 * 서버: c2d-standard-16 스팟(16 vCPU · 64GB, 12-24부터). 12-24 요금표로 하루 약 11,700원이다(32 vCPU · 64GB는 약 18,600원). 서울에는 더 싼 C3D · T2D가 없다.
 *   일이 없으면 30분 뒤 서버가 스스로 꺼진다(SSH 연결도 일도 없을 때). 쓰는 도구가 꺼진 서버를 켠다(약 40초).
 *   스팟은 구글이 자리가 모자라면 서버를 끈다(지우지 않는다). 켜지지 않으면 쓰는 도구는 이 PC에서 돈다.
 * 돈: 12-22부터 unmet29 결제 계정(019314-2D444D-EA5590, 환영 ₩403,070 ~2027-03-11 + 개발자 프로그램 월 $100)이 낸다(이전: 77yuhbs 013A36 → 12-05 unmet23 0161FA → 12-07 unmet25 01EEE4 → 12-22 unmet29 019314).
 *   unmet29는 무료 체험판이라 크레딧을 다 쓰면 카드로 나가지 않고 서버가 멈춘다. 2027-03-11 전에 유료 계정으로 옮긴다. --결제옮기기는 unmet23 권한이 있는 결제 계정으로 옮길 때 쓴다.
 * 문: SSH 22번만 쓴다(10-20 결정 「회사 서버와 같은 기준」 — 인터넷 전체에 열고 열쇠 인증에만 맡긴다). 열쇠는 ~/.ssh/synk_worker(비밀키는 이 PC 밖으로 안 나간다).
 *   서버 쪽 열쇠 지문은 구글 API(게스트 속성)에서 읽어 고정한다 — 주소가 바뀌어도 처음 보는 열쇠는 받지 않는다.
 *
 *   node tools/일꾼서버.js                 지금 상태만 본다(아무것도 안 바꾼다)
 *   node tools/일꾼서버.js --세우기         compute → 문 → 서버(있는 것은 건너뛴다)
 *   node tools/일꾼서버.js --켜기 | --끄기
 *   node tools/일꾼서버.js --명령 "<셸 명령>"  서버에서 한 줄을 돌린다(꺼져 있으면 켠다 · 표준 입력은 그대로 넘긴다)
 *   node tools/일꾼서버.js --결제옮기기     이 프로젝트의 요금을 아래 `결제`에 적은 계정으로 옮긴다(지금 unmet29)
 *   node tools/일꾼서버.js --시작글         서버의 시작 스크립트(다음 부팅부터)와 SSH 열쇠 줄(사용자 · 공개키, 곧바로)을 이 파일의 판으로 바꾼다
 *   node tools/일꾼서버.js --다시켜기       켜져 있는데 SSH가 대답하지 않는(멎은) 서버를 reset 하고 SSH가 받을 때까지 기다린다(대답하면 하지 않는다 · --강제)
 *   node tools/일꾼서버.js --지우기         서버만 지운다(프로젝트 · 문은 남긴다)
 *   node tools/일꾼서버.js --사양변경 <기종>  서버 크기를 바꾼다(1분쯤 꺼진다). 시험 · 렌더 · 도커가 돌고 있으면 바꾸지 않는다(--강제). AI 작업과 서버에서 연 세션은 보지 않으니 먼저 비었는지 확인한다
 *   node tools/일꾼서버.js --상시유지 <YYYY-MM-DD|끔|상태>  그 날 23:59:59 KST까지 쉬어도 끄지 않는다(지나면 저절로 30분 쉬면 끄기로 돌아간다)
 * 다른 도구는 require('./일꾼서버.js')의 { 주소얻기, ssh인자 }를 쓴다.
 */
'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn, spawnSync } = require('child_process');

const 자격경로 = path.join(os.homedir(), '.clasprc.json'); // unmet23 — cloud-platform 범위가 들어 있다
const 결제 = '019314-2D444D-EA5590';                      // unmet29 결제 계정 · 환영 ₩403,070 ~2027-03-11 + 개발자 프로그램 월 $100 (12-22 이전)
const 결제옮길날 = Date.parse('2026-12-22T00:00:00+09:00'); // unmet29 이전일
const 청구지 = 'gen-lang-client-0106203750';                // 결제 · 프로젝트 API를 부를 때 쓰는 방
const 프로젝트 = 'synk-radio-live';
const 존후보 = ['asia-northeast3-a', 'asia-northeast3-b', 'asia-northeast3-c'];
// 12-24 유호님: 32코어에서 평균 3.6개만 써서 16코어로 줄이고 메모리는 64GB로 둔다(작업을 합쳐 30GB를 넘긴 때가 한 주에 일곱 번).
const 머신후보 = ['c2d-standard-16', 'n2d-standard-16', 'c2d-highcpu-16'];
const 머신 = 머신후보[0];
const 코어수 = Number(머신.split('-').pop()); // 렌더와 시험 도구가 이 수를 넘겨 부르지 않는다. 크기를 바꾸면 위 줄만 고친다
const 디스크GB = 200;
const 슬롯최소여유KB = 50 * 1024 * 1024; // 50 GiB — 이보다 덜 남으면 빈 슬롯의 죽은 작업 폴더를 오래된 것부터 비운다
const 쉬면끄기분 = 30;
const 서버이름 = 'synk-worker-1';
// 상시 유지(12-07 · 31일 환영 크레딧 기간): 이 파일에 적힌 Unix epoch 초까지는 쉬어도 끄지 않는다. 그 시각이 지나면 저절로 예전 30분 쉬면 끄기로 돌아간다(Fail-safe).
// root 것(644) 일반 파일이어야 하고, 링크 · 숫자 아닌 값 · 지난 시각이면 없는 것으로 본다. 쉬면끄기의 RAM 로그인 정리는 상시 유지 중에도 2분마다 그대로 돈다.
const 상시유지파일 = '/opt/synk-worker/상시유지.until';
const 상시유지최대일 = 92; // 오타로 몇 해 뒤 날짜를 적어 영영 켜 두는 일을 막는다
const 블렌더판 = '5.2.3';   // PC(C:/Program Files/Blender Foundation/Blender 5.2)와 같은 LTS 판
const 러스트판 = '1.99.1';  // tools/synkbrief-radio-render의 빌드 도구 판(BUILD_COMMAND)과 같게
const 허용머신꼴 = /^(?:c2d|c3|n2d|n2|e2)-(?:highcpu|standard|highmem)-(?:2|4|8|16|22|32)$/;
// GitHub CI의 실행 사용자와 같은 이름이다 — 이 PC 사용자 이름을 가리는 시험이 경로 속 SYNK 폴더까지 가리지 않게(11-26 tests/크레딧작업-알림고침.test.js GA10이
// 사용자 synk에서만 깨졌다). 바꾸면 --시작글로 서버의 열쇠 줄을 맞추고, 서버 안 집 폴더를 옮긴다(현장 노트 worker-tests).
const 사용자 = 'runner';
// 원격 코딩 워커(tools/원격오푸스워커.js)가 claude를 돌릴 때만 쓰는 실행 주체 — SSH로 들어오지 못하고(DenyUsers · nologin) 홈은 root 것(555)으로 비어 있다.
// sudo · docker 그룹에 넣지 않는다. 통제(잠금 · 미러 · 작업 폴더 준비 · 멈추기 · 로그인 자리)는 모두 runner가 하고, claude-worker는 sudo -n -u로 내려가서만 돈다.
const 클로드사용자 = 'claude-worker';
const 클로드로그인뿌리 = '/dev/shm/synk-claude-auth'; // RAM(tmpfs) · runner 것(711) — 디스크에 로그인이 남지 않는다
// 아래는 모두 root 것(755)인 /opt/synk-worker 안의 runner 자리다 — claude-worker는 이름을 바꾸거나 링크로 바꿔치기할 수 없다.
const 클로드잠금뿌리 = '/opt/synk-worker/claude-lock'; // 700 — coding.lock · coding.owner · coding.dirty(claude-worker는 읽지도 못한다)
const 클로드작업뿌리 = '/opt/synk-worker/claude-jobs'; // 711 — claude-worker는 넘겨받은 제 작업 폴더만 지나간다
const 클로드저장소미러 = '/opt/synk-worker/claude-repo.git'; // 755 — claude-worker는 읽기만
const 클로드노드캐시 = '/opt/synk-worker/claude-node-cache'; // 755 — claude-worker는 읽기만
// 8슬롯 — claude-worker-1..8이 따로 돈다. 자리는 모두 단일 슬롯 자리의 자식이 아닌 형제다(예전 클라이언트가 claude-jobs/* · synk-claude-auth/*를 지워도 슬롯에 닿지 않는다).
const 클로드슬롯수 = 8;
const 클로드슬롯사용자목록 = Array.from({ length: 클로드슬롯수 }, (_, i) => `claude-worker-${i + 1}`);
const 클로드슬롯잠금뿌리 = '/opt/synk-worker/claude-slots-lock'; // 700 · 안에 slot-1..8(700) — coding.lock · coding.owner · coding.dirty
const 클로드슬롯작업뿌리 = '/opt/synk-worker/claude-slots-jobs'; // 711 · 안에 slot-1..8(711)
const 클로드슬롯로그인뿌리 = '/dev/shm/synk-claude-slots-auth'; // noswap tmpfs 128m · 711 · 안에 slot-1..8(711)
const 클로드슬롯준비표식 = '/run/synk-claude-slots.ready'; // 재부팅마다 비는 /run — 방화벽 · 사용자 · sshd · RAM 자리를 모두 맞춘 뒤에만 root가 쓴다
const 슬롯번호들 = Array.from({ length: 클로드슬롯수 }, (_, i) => i + 1).join(' ');
const 모든클로드사용자 = [클로드사용자, ...클로드슬롯사용자목록].join(' ');
// 쉬면끄기가 끄기 전에 슬롯 잠금 8개를 fd 10..17로 비차단 배타로 쥐는 줄들(단일 슬롯 잠금은 fd 9).
const 슬롯끄기잠금줄 = Array.from({ length: 클로드슬롯수 }, (_, i) => `    d="$SL/slot-${i + 1}"; if [ -e "$d" ] || [ -L "$d" ]; then [ -d "$d" ] && [ ! -L "$d" ] && [ ! -L "$d/coding.lock" ] || exit 0; `
  + `exec ${10 + i}>>"$d/coding.lock" || exit 0; chown ${사용자}:${사용자} "$d/coding.lock" 2>/dev/null; chmod 600 "$d/coding.lock" 2>/dev/null; flock -n ${10 + i} || exit 0; fi`).join('\n');
const 열쇠 = path.join(os.homedir(), '.ssh', 'synk_worker');
const 주소장 = path.join(os.homedir(), '.ssh', 'known_hosts_synk_worker');
const 별칭 = 'synk-worker';

// --GPT준비는 기존 서비스와 메타데이터를 교체하지 않고 GPT 슬롯만 배치한다.
const GPT점검명령 = 'sudo -n /usr/bin/python3 -I /opt/synk-worker/gpt-slot.py check';
function GPT준비글() {
  const 파일 = n => fs.readFileSync(path.join(__dirname, 'lib', n), 'utf8').replace(/\r\n/g, '\n');
  return [
    'set -e', 'cd /opt/synk-worker', 'umask 022',
    ...['gpt-slot.py', 'gpt-worker-setup.sh'].flatMap(n => [
      "cat > " + n + ".new <<'SYNK_GPT_END'", 파일(n), 'SYNK_GPT_END',
      'chmod 755 ' + n + '.new', 'mv -f ' + n + '.new ' + n,
    ]),
    "cat > /etc/systemd/system/synk-gpt-ready.service <<'SYNK_GPT_UNIT'",
    '[Unit]', 'Description=SYNK GPT slots', 'After=network-online.target', '[Service]', 'Type=oneshot',
    'ExecStart=/bin/bash /opt/synk-worker/gpt-worker-setup.sh', '[Install]', 'WantedBy=multi-user.target',
    'SYNK_GPT_UNIT', 'systemctl daemon-reload', 'systemctl enable synk-gpt-ready.service',
    'bash gpt-worker-setup.sh', '/usr/bin/python3 -I /opt/synk-worker/gpt-slot.py check',
  ].join('\n') + '\n';
}

// 메모리 보호(12-15 · 장 261213-ALL-worker-memory-guard): 스왑이 꺼져 있어(로그인 파일 보호) 메모리가 바닥나도 커널이 아무것도 죽이지 않고
// 허우적대다 서버째 멎었다(12-12 14:45 KST부터 Under memory pressure → 15:37 DHCP lease lost · OOM 줄 0). earlyoom이 남은 메모리가
// 10% 아래면 가장 큰 프로세스(대개 시험 · 렌더 자식)를 SIGTERM, 5% 아래면 SIGKILL로 먼저 죽인다. 통제 프로세스는 아예 고르지 않고(--ignore)
// 셸 · ssh · 도커 데몬은 뒤로 미룬다(--avoid). 스왑이 없으니 -s 100으로 스왑 조건을 늘 참으로 둔다(README: 메모리와 스왑이 둘 다 문턱 아래여야 움직인다). 정규식은 프로세스 이름(comm, 15자)에 맞춘다. 패키지 설정(/etc/default)은 건드리지 않고 drop-in으로 덮는다.
const 메모리보호무시꼴 = '^(sshd|sshd-session|sshd-auth|systemd|systemd-.*|sudo|dbus-daemon|google_guest_ag|google_osconfig|earlyoom|flock)$';
const 메모리보호미룸꼴 = '^(bash|sh|dash|timeout|ssh|dockerd|containerd)$';
const 메모리보호명령 = `/usr/bin/earlyoom -r 0 -m 10,5 -s 100 --ignore "${메모리보호무시꼴.replaceAll('$', '$$$$')}" --avoid "${메모리보호미룸꼴.replaceAll('$', '$$$$')}"`;
const 메모리보호글 = `# 메모리 보호(earlyoom) — 실패해도 다른 준비를 막지 않고 켜짐.log에 남긴다
memory_guard() {
  command -v earlyoom >/dev/null 2>&1 \\
    || DEBIAN_FRONTEND=noninteractive apt-get -o DPkg::Lock::Timeout=180 install -y earlyoom \\
    || { DEBIAN_FRONTEND=noninteractive apt-get -o DPkg::Lock::Timeout=180 update -y && DEBIAN_FRONTEND=noninteractive apt-get -o DPkg::Lock::Timeout=180 install -y earlyoom; } \\
    || return 1
  mkdir -p /etc/systemd/system/earlyoom.service.d || return 1
  cat > /etc/systemd/system/earlyoom.service.d/synk.conf <<'U'
[Service]
ExecStart=
ExecStart=${메모리보호명령}
U
  systemctl daemon-reload && systemctl enable earlyoom && systemctl restart earlyoom && sleep 1 && systemctl is-active --quiet earlyoom
}
memory_guard || { echo "메모리 보호 켜기 실패 $(date -Is)" >> /opt/synk-worker/켜짐.log; rc=1; }`;

/* 켤 때마다 도는 준비 스크립트. 처음 한 번만 깔고, 쉬면 끄는 타이머는 켤 때마다 새로 쓴다. */
const 시작스크립트 = `#!/bin/bash
# 쉬면 끄기를 맨 먼저 깐다 — 아래 설치가 실패해도 할 일 없는 서버가 켜진 채 돈을 쓰지 않게(GPT 11-26 GA10)
mkdir -p /opt/synk-worker
cat > /opt/synk-worker/쉬면끄기.sh <<'SH'
#!/bin/bash
# 일꾼 사용자(${사용자})의 SSH 세션이 있으면 지금을 「마지막으로 일한 때」로 적는다. 그 뒤로 ${쉬면끄기분}분 동안 없으면 서버를 끈다.
# ${클로드사용자}는 SSH로 들어오지 못한다(원격 코딩 워커의 모든 SSH도 ${사용자}다).
# 22번에 붙은 연결 수는 세지 않는다 — 인터넷의 SSH 훑기는 인증 전에 끊겨도 늘 붙어 있어 서버가 꺼지지 않는다(일꾼몰이 GPT GA7).
f=/opt/synk-worker/마지막일.txt
# 세션 프로세스(OpenSSH 9.8부터 sshd-session, 그 전은 sshd)만 센다 — 남은 시험 프로세스나 사용자 관리자(systemd --user)가 서버를 켜 두지 않게
# (Fable 설계 검토 일꾼몰이 P2). 시험은 늘 SSH 세션 안에서 돈다.
# 사용자마다 따로 본다 — 아직 없는 이름이 섞이면 pgrep이 통째로 실패한다. 조회가 실패하면(1이 아닌 실패) 세션이 있는 것으로 본다.
has_session() { id -u "$1" >/dev/null 2>&1 || return 1; pgrep -u "$1" -x 'sshd|sshd-session' >/dev/null; [ $? -ne 1 ]; }
any_session() { has_session ${사용자}; }
if any_session; then date +%s > "$f"; fi
[ -f "$f" ] || date +%s > "$f"
# 원격 코딩 작업은 시작부터 로그인 삭제까지 ${사용자}의 잠금 SSH가 코딩 잠금(flock)을 쥔다 — 잠금이 비어 있으면 RAM의 로그인은 모두 끊겨 남은 것이다.
lock_free() { [ ! -e ${클로드잠금뿌리}/coding.lock ] || flock -n ${클로드잠금뿌리}/coding.lock true; }
# 폴더 안으로 들어가 진짜 자리인지 확인한 뒤 상대 경로로만 지운다(사이에 링크로 바꿔치기해도 다른 곳을 지우지 않는다).
# wipe_auth_one <잠금 파일> <로그인 자리> [all] — all이 아니면 하나 지울 때마다 그 잠금을 비차단으로 쥔 채로(flock -n <잠금> rm) 지운다.
# 확인과 삭제 사이에 새 작업이 잠금을 쥐고 로그인을 쓰는 틈이 없고(Fable P1 #4), 이미 쥐여 있으면 그 작업의 로그인은 건드리지 않고 멈춘다.
# 잠금 파일이 아직 없으면 쥔 작업도 없다. 단일 슬롯과 8슬롯은 저마다의 잠금으로 따로 치운다.
wipe_auth_one() (
  k=$1; a=$2
  [ -d "$a" ] && [ ! -L "$a" ] && cd -P "$a" 2>/dev/null && [ "$(pwd -P)" = "$a" ] || exit 0
  for x in * .[!.]*; do
    [ -e "$x" ] || [ -L "$x" ] || continue
    if [ "$3" = all ] || [ ! -e "$k" ]; then rm -rf -- "./$x"
    else [ ! -L "$k" ] && flock -n "$k" rm -rf -- "./$x" || exit 0; fi
  done
)
wipe_auth() { wipe_auth_one ${클로드잠금뿌리}/coding.lock ${클로드로그인뿌리} "$1"; }
wipe_slots() { for s in ${슬롯번호들}; do wipe_auth_one ${클로드슬롯잠금뿌리}/slot-$s/coding.lock ${클로드슬롯로그인뿌리}/slot-$s "$1"; done; }
wipe_auth
wipe_slots
# 상시 유지 — ${상시유지파일}이 root 것 일반 파일(링크 아님)이고 숫자 epoch이며 지금이 그보다 앞이면 끄지 않는다.
# 위의 로그인 정리는 이 판정과 상관없이 매번 돈다. 만료 시각이 지나면 참이 아니게 되어 아래 쉬면 끄기가 예전대로 끈다(Fail-safe).
keep_alive() {
  k=${상시유지파일}
  [ -f "$k" ] && [ ! -L "$k" ] || return 1
  [ "$(stat -c %u "$k" 2>/dev/null)" = 0 ] || return 1
  u=$(head -c 32 "$k" 2>/dev/null | tr -d '[:space:]')
  case "$u" in ""|*[!0-9]*) return 1;; esac
  [ \${#u} -le 12 ] || return 1
  [ "$(date +%s)" -lt "$u" ]
}
if [ $(( $(date +%s) - $(cat "$f") )) -gt ${쉬면끄기분 * 60} ] && ! any_session && ! keep_alive; then
  # 끄기 전에 코딩 잠금을 배타로 쥔다 — 쥔 채로(fd 9) 세션을 다시 보고 정리부터 끄기까지 하므로, 그 사이 새 코딩 작업이 잠금을 쥐고 로그인을 쓸 수 없다.
  # 잠금이 이미 쥐여 있으면(돌고 있는 작업) 끄지 않는다. 새로 만든 잠금 파일은 ${사용자} 것(600)으로 맞춰 다음 작업이 열 수 있게 한다.
  # 8슬롯 작업은 슬롯을 쥐는 내내 이 잠금에 공유 잠금을 함께 쥔다 — 하나라도 돌면 이 배타 잠금이 먼저 거절된다(아래 슬롯 잠금과 이중 보호).
  L=${클로드잠금뿌리}
  if [ -e "$L" ] || [ -L "$L" ]; then
    [ -d "$L" ] && [ ! -L "$L" ] && [ ! -L "$L/coding.lock" ] || exit 0
    exec 9>>"$L/coding.lock" || exit 0
    chown ${사용자}:${사용자} "$L/coding.lock" 2>/dev/null; chmod 600 "$L/coding.lock" 2>/dev/null
    flock -n 9 || exit 0
  fi
  # 8슬롯의 잠금도 모두(fd 10..17) 비차단 배타로 쥔다 — 하나라도 쥐여 있으면(돌고 있는 슬롯 작업) 끄지 않는다.
  SL=${클로드슬롯잠금뿌리}
  if [ -e "$SL" ] || [ -L "$SL" ]; then
    [ -d "$SL" ] && [ ! -L "$SL" ] || exit 0
${슬롯끄기잠금줄}
  fi
  if any_session; then exit 0; fi
  # 끄기 직전 — 9명(${모든클로드사용자})의 프로세스를 모두 죽이고 로그인을 남김없이 지운다(잠금 fd 9..17을 쥔 채로).
  # 슬롯 사용자는 슬롯 자리가 있을 때만 돈다(슬롯 작업은 그 자리 없이 시작하지 못한다).
  if [ -e "$SL" ] || [ -e ${클로드슬롯로그인뿌리} ]; then for w in ${클로드슬롯사용자목록.join(' ')}; do pkill -KILL -u "$w" 2>/dev/null || true; done; fi
  pkill -KILL -u ${클로드사용자} 2>/dev/null || true
  wipe_auth all
  wipe_slots all
  if any_session; then exit 0; fi
  echo "쉬어서 끔 $(date -Is)" >> /opt/synk-worker/켜짐.log
  shutdown -h now
fi
SH
chmod +x /opt/synk-worker/쉬면끄기.sh
cat > /etc/systemd/system/synk-idle-stop.service <<'U'
[Unit]
Description=SYNK worker idle stop
[Service]
Type=oneshot
ExecStart=/opt/synk-worker/쉬면끄기.sh
U
cat > /etc/systemd/system/synk-idle-stop.timer <<'U'
[Unit]
Description=SYNK worker idle stop check every 2 minutes
[Timer]
OnBootSec=3min
OnUnitActiveSec=2min
[Install]
WantedBy=timers.target
U
cat > /opt/synk-worker/슬롯정리.sh <<'SLOTGC'
#!/bin/bash
# 15분마다(synk-slot-gc.timer) 쉬고 있는 원격 코딩 슬롯의 죽은 작업 폴더를 치우고,
# 디스크 여유가 50GiB(SYNK_MIN_FREE_KB) 아래로 떨어지면 빈 슬롯의 죽은 작업 폴더를 오래된 것부터 비운다.
# 각 슬롯의 coding.lock에 비차단 배타(flock -n)를 쥐고 실행 사용자(claude-worker*) 프로세스가 0개일 때만 건드린다 — 돌고 있는 슬롯은 건드리지 않는다.
set -u
export PATH="/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin:$PATH"
BASE=/opt/synk-worker
LOG="$BASE/슬롯정리.log"
MIRROR=${클로드저장소미러}
MIRROR_LOCK_DIR=${클로드잠금뿌리}
MIN_FREE_KB="\${SYNK_MIN_FREE_KB:-${슬롯최소여유KB}}"
case "$MIN_FREE_KB" in ""|*[!0-9]*) MIN_FREE_KB=0;; esac

log_gc() {
  printf '%s %s\\n' "$(date -Is 2>/dev/null || date)" "$1" >> "$LOG" 2>/dev/null || true
}

free_kb() {
  local kb
  kb=$(df -Pk "$BASE" 2>/dev/null | awk 'NR==2 {print $(NF-2)}' || true)
  case "$kb" in ""|*[!0-9]*) echo "";; *) echo "$kb";; esac
}

# 실행 사용자 프로세스가 하나도 없는지 확인(fail-closed: pgrep이 정확히 1을 낼 때만 없음 확정).
worker_idle() {
  id -u "$1" >/dev/null 2>&1 || return 0
  pgrep -u "$1" >/dev/null 2>&1
  [ $? -eq 1 ]
}

# 미러 참조 삭제는 반드시 ${사용자} 권한으로 .mirror.lock 아래에서 돌린다(root가 미러 파일 소유권을 바꾸지 않게).
drop_ref() {
  local ref=$1
  [ -d "$MIRROR/objects" ] && [ ! -L "$MIRROR" ] && [ -d "$MIRROR_LOCK_DIR" ] && [ ! -L "$MIRROR_LOCK_DIR" ] && [ ! -L "$MIRROR_LOCK_DIR/.mirror.lock" ] || return 0
  runuser -u ${사용자} -- /bin/sh -c 'umask 022; (flock -w 5 9 && git -C "$1" update-ref -d "$2") 9>>"$3/.mirror.lock"' sh "$MIRROR" "$ref" "$MIRROR_LOCK_DIR" </dev/null >/dev/null 2>&1 || true
}

# 슬롯별 폴더 없는 미러 참조 정리(slot-N만).
prune_slot_refs() {
  local slot=$1 jobs=$2
  [ -d "$MIRROR/objects" ] && [ ! -L "$MIRROR" ] && [ -d "$MIRROR_LOCK_DIR" ] && [ ! -L "$MIRROR_LOCK_DIR" ] && [ ! -L "$MIRROR_LOCK_DIR/.mirror.lock" ] || return 0
  runuser -u ${사용자} -- /bin/sh -c 'umask 022; (flock -w 5 9 && git -C "$1" for-each-ref --format="%(refname)" "refs/synk-claude/slot-$2/" | while IFS= read -r r; do [ -d "$3/\${r##*/}" ] || git -C "$1" update-ref -d "$r"; done) 9>>"$4/.mirror.lock"' sh "$MIRROR" "$slot" "$jobs" "$MIRROR_LOCK_DIR" </dev/null >/dev/null 2>&1 || true
}

# 1차: 나이 지난 작업 폴더(.keep-fail 30분 · .keep/무표시 3시간) · 고아 마커 · 슬롯 미러 참조 정리.
clean_slot_age() (
  slot=$1; lock_dir=$2; jobs_dir=$3; worker=$4
  [ -d "$lock_dir" ] && [ ! -L "$lock_dir" ] && [ ! -L "$lock_dir/coding.lock" ] || exit 0
  [ -d "$jobs_dir" ] && [ ! -L "$jobs_dir" ] || exit 0
  [ -e "$lock_dir/coding.lock" ] || { [ -n "$(ls -A "$jobs_dir" 2>/dev/null)" ] || exit 0; }
  exec 9>>"$lock_dir/coding.lock" 2>/dev/null || exit 0
  chown ${사용자}:${사용자} "$lock_dir/coding.lock" 2>/dev/null || true
  chmod 600 "$lock_dir/coding.lock" 2>/dev/null || true
  flock -n 9 || exit 0
  worker_idle "$worker" || exit 0
  cd -P "$jobs_dir" 2>/dev/null && [ "$(pwd -P)" = "$jobs_dir" ] || exit 0
  for name in *; do
    case "$name" in ''|'*'|.|..|*/*) continue;; esac
    [ -d "./$name" ] && [ ! -L "./$name" ] || continue
    kf="$lock_dir/.keep-fail.$name"; k="$lock_dir/.keep.$name"
    if [ -f "$kf" ] && [ ! -L "$kf" ]; then m="$kf"; lim=30
    elif [ -f "$k" ] && [ ! -L "$k" ]; then m="$k"; lim=180
    else m="./$name"; lim=180; fi
    if [ -n "$(find "$m" -maxdepth 0 -mmin "+$lim" 2>/dev/null || true)" ]; then
      if rm -rf -- "./$name" && [ ! -e "./$name" ] && [ ! -L "./$name" ]; then
        rm -f -- "$k" "$kf"
        if [ "$slot" = legacy ]; then drop_ref "refs/synk-claude/$name"; else drop_ref "refs/synk-claude/slot-$slot/$name"; fi
        log_gc "age slot=$slot job=$name free_kb=$(free_kb)"
      else
        log_gc "age-rm-failed slot=$slot job=$name"
      fi
    fi
  done
  if [ "$slot" != legacy ]; then prune_slot_refs "$slot" "$jobs_dir"; fi
  find "$lock_dir" -maxdepth 1 -name ".base-index.*" -type f -mmin +180 -delete 2>/dev/null || true
  for f in "$lock_dir"/.keep.* "$lock_dir"/.keep-fail.*; do
    [ -f "$f" ] && [ ! -L "$f" ] || continue
    case "\${f##*/}" in
      .keep-fail.*) id="\${f##*/.keep-fail.}"; lim=30;;
      .keep.*) id="\${f##*/.keep.}"; lim=180;;
      *) continue;;
    esac
    [ ! -e "$jobs_dir/$id" ] && [ ! -L "$jobs_dir/$id" ] || continue
    [ -n "$(find "$f" -maxdepth 0 -mmin "+$lim" 2>/dev/null || true)" ] && rm -f -- "$f"
  done
)

# 2차 비상 정리용: 빈 슬롯의 죽은 작업 폴더를 "mtime<TAB>slot<TAB>lock_dir<TAB>jobs_dir<TAB>worker<TAB>name"으로 수집.
list_slot_jobs() (
  slot=$1; lock_dir=$2; jobs_dir=$3; worker=$4
  [ -d "$lock_dir" ] && [ ! -L "$lock_dir" ] && [ ! -L "$lock_dir/coding.lock" ] || exit 0
  [ -d "$jobs_dir" ] && [ ! -L "$jobs_dir" ] || exit 0
  [ -n "$(ls -A "$jobs_dir" 2>/dev/null)" ] || exit 0
  exec 9>>"$lock_dir/coding.lock" 2>/dev/null || exit 0
  chown ${사용자}:${사용자} "$lock_dir/coding.lock" 2>/dev/null || true
  chmod 600 "$lock_dir/coding.lock" 2>/dev/null || true
  flock -n 9 || exit 0
  worker_idle "$worker" || exit 0
  cd -P "$jobs_dir" 2>/dev/null && [ "$(pwd -P)" = "$jobs_dir" ] || exit 0
  for name in *; do
    case "$name" in ''|'*'|.|..|*[!A-Za-z0-9._-]*) continue;; esac
    [ -d "./$name" ] && [ ! -L "./$name" ] || continue
    kf="$lock_dir/.keep-fail.$name"; k="$lock_dir/.keep.$name"
    if [ -f "$kf" ] && [ ! -L "$kf" ]; then m="$kf"
    elif [ -f "$k" ] && [ ! -L "$k" ]; then m="$k"
    else m="./$name"; fi
    ts=$(stat -c %Y "$m" 2>/dev/null || echo 0)
    printf '%s\\t%s\\t%s\\t%s\\t%s\\t%s\\n' "$ts" "$slot" "$lock_dir" "$jobs_dir" "$worker" "$name"
  done
)

# 비상 정리: 지우기 직전에 그 슬롯 잠금, 프로세스 상태, 공용 비상정리 잠금(.gc-evict.lock), 디스크 여유를 모두 다시 확인(TOCTOU·슬롯간 중복삭제 방지)한 뒤 1개만 지운다.
evict_one_job() (
  slot=$1; lock_dir=$2; jobs_dir=$3; worker=$4; name=$5
  case "$name" in ''|.|..|*[!A-Za-z0-9._-]*) exit 0;; esac
  [ -d "$lock_dir" ] && [ ! -L "$lock_dir" ] && [ ! -L "$lock_dir/coding.lock" ] || exit 0
  [ -d "$jobs_dir" ] && [ ! -L "$jobs_dir" ] || exit 0
  exec 9>>"$lock_dir/coding.lock" 2>/dev/null || exit 0
  chown ${사용자}:${사용자} "$lock_dir/coding.lock" 2>/dev/null || true
  chmod 600 "$lock_dir/coding.lock" 2>/dev/null || true
  flock -n 9 || exit 0
  worker_idle "$worker" || exit 0
  [ -d "$MIRROR_LOCK_DIR" ] && [ ! -L "$MIRROR_LOCK_DIR" ] && [ ! -L "$MIRROR_LOCK_DIR/.gc-evict.lock" ] || exit 0
  exec 6>>"$MIRROR_LOCK_DIR/.gc-evict.lock" 2>/dev/null || exit 0
  chown ${사용자}:${사용자} "$MIRROR_LOCK_DIR/.gc-evict.lock" 2>/dev/null || true
  chmod 600 "$MIRROR_LOCK_DIR/.gc-evict.lock" 2>/dev/null || true
  flock -w 30 6 || exit 0
  avail=$(free_kb)
  [ -n "$avail" ] && [ "$avail" -lt "$MIN_FREE_KB" ] || exit 0
  cd -P "$jobs_dir" 2>/dev/null && [ "$(pwd -P)" = "$jobs_dir" ] || exit 0
  [ -d "./$name" ] && [ ! -L "./$name" ] || exit 0
  if rm -rf -- "./$name" && [ ! -e "./$name" ] && [ ! -L "./$name" ]; then
    rm -f -- "$lock_dir/.keep.$name" "$lock_dir/.keep-fail.$name"
    if [ "$slot" = legacy ]; then drop_ref "refs/synk-claude/$name"; else drop_ref "refs/synk-claude/slot-$slot/$name"; fi
    log_gc "low-disk slot=$slot job=$name free_kb=$(free_kb)"
  else
    log_gc "low-disk-rm-failed slot=$slot job=$name"
  fi
)

clean_slot_age legacy ${클로드잠금뿌리} ${클로드작업뿌리} ${클로드사용자}
for s in ${슬롯번호들}; do
  clean_slot_age "$s" "${클로드슬롯잠금뿌리}/slot-$s" "${클로드슬롯작업뿌리}/slot-$s" "claude-worker-$s"
done

if [ "$MIN_FREE_KB" -gt 0 ]; then
  avail=$(free_kb)
  if [ -n "$avail" ] && [ "$avail" -lt "$MIN_FREE_KB" ]; then
    while IFS=$'\\t' read -r _ts slot lock_dir jobs_dir worker name; do
      [ -n "$name" ] || continue
      avail=$(free_kb)
      [ -n "$avail" ] && [ "$avail" -lt "$MIN_FREE_KB" ] || break
      evict_one_job "$slot" "$lock_dir" "$jobs_dir" "$worker" "$name"
    done < <(
      {
        list_slot_jobs legacy ${클로드잠금뿌리} ${클로드작업뿌리} ${클로드사용자}
        for s in ${슬롯번호들}; do
          list_slot_jobs "$s" "${클로드슬롯잠금뿌리}/slot-$s" "${클로드슬롯작업뿌리}/slot-$s" "claude-worker-$s"
        done
      } | sort -n -k1,1
    )
    avail=$(free_kb)
    if [ -n "$avail" ] && [ "$avail" -lt "$MIN_FREE_KB" ]; then
      log_gc "low-disk-still-low free_kb=$avail min_kb=$MIN_FREE_KB"
    fi
  fi
fi

if [ -f "$LOG" ] && [ ! -L "$LOG" ] && [ "$(wc -l < "$LOG" 2>/dev/null || echo 0)" -gt 1000 ]; then
  rm -f "$LOG.tmp" && tail -n 500 "$LOG" > "$LOG.tmp" 2>/dev/null && mv -f "$LOG.tmp" "$LOG" 2>/dev/null || rm -f "$LOG.tmp" 2>/dev/null
fi
SLOTGC
chmod +x /opt/synk-worker/슬롯정리.sh
cat > /etc/systemd/system/synk-slot-gc.service <<'U'
[Unit]
Description=SYNK worker slot GC and disk guard
[Service]
Type=oneshot
ExecStart=/opt/synk-worker/슬롯정리.sh
U
cat > /etc/systemd/system/synk-slot-gc.timer <<'U'
[Unit]
Description=SYNK worker slot GC every 15 minutes
[Timer]
OnBootSec=5min
OnUnitActiveSec=15min
[Install]
WantedBy=timers.target
U
# 도는 중인 정리를 덮어쓰지 않도록 새 파일에 쓴 뒤 이름을 바꿔 끼운다(bash는 스크립트를 읽어 가며 돌린다)
cat > /opt/synk-worker/임시정리.sh.new <<'TMPGC'
#!/bin/bash
# 15분마다(synk-tmp-gc.timer) /tmp(tmpfs)에서 시험을 돌리는 runner 계정이 남기고 아무도 쓰지 않는 것을 치운다.
# 시간 한도에 잘려 죽은 시험은 정리 코드가 돌지 못해 임시 폴더를 통째로 남긴다(12-15 측정: 큰 시험 하나가 2만~6만 개).
# 맨 위 항목 하나를 단위로, 주인이 runner이고 그 안의 어떤 것도 IDLE_MIN분 동안 바뀌지 않았으며(mtime · ctime), 어떤 프로세스도
# 그 안의 것을 작업 폴더 · 열린 파일 · 메모리 대응으로 쓰지 않고(경로가 아니라 장치와 아이노드로 본다), 어느 네트워크 이름공간에서도
# 그 안을 지나거나 그 안에 있는 유닉스 소켓을 쓰지 않고, 어느 마운트 이름공간에서도 그 안을 묶어 쓰거나(오버레이의 층 포함) 그 안에
# 마운트를 걸지 않았을 때만 지우고, 지운 이름 묶음과 파일 수를 남긴다. 이것을 다 읽지 못한 회차는 아무것도 지우지 않는다.
# --보기를 주면 지우지 않고 지울 것만 보여 준다. 모든 프로세스를 봐야 하므로 root로 돈다.
set -u
export PATH="/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin:$PATH"
T=/tmp
LOG=/opt/synk-worker/임시정리.log
IDLE_MIN="\${SYNK_TMP_IDLE_MIN:-120}"
case "$IDLE_MIN" in ""|*[!0-9]*) IDLE_MIN=120;; esac
[ "$IDLE_MIN" -ge 30 ] || IDLE_MIN=30
DRY=0; [ "\${1:-}" = --보기 ] && DRY=1
# runner 계정의 것만 치운다. 다른 사람 계정, root와 시스템 계정의 것은 두고, runner가 없으면 아무것도 하지 않는다.
OWNER=$(id -u runner 2>/dev/null); case "$OWNER" in ''|0|*[!0-9]*) exit 0;; esac
# 모든 프로세스와 마운트를 읽을 수 없으면(root가 아님, /proc를 못 읽음) 쓰는 중인지 가릴 수 없으므로 아무것도 지우지 않는다.
ls /proc/1/fd >/dev/null 2>&1 && [ -r /proc/self/mountinfo ] && [ -r /proc/net/unix ] || { [ "$DRY" = 1 ] && echo '모든 프로세스를 읽을 수 없어 멈춤(sudo -n으로 돌린다)' >&2; exit 0; }
MI_ALL='/proc/[0-9]*/mountinfo'

log_gc() {
  printf '%s %s\\n' "$(date -Is 2>/dev/null || date)" "$1" >> "$LOG" 2>/dev/null || true
}

[ -d "$T" ] && [ ! -L "$T" ] || exit 0
TDEV=$(stat -c %d -- "$T" 2>/dev/null) || exit 0
# /tmp가 든 마운트의 장치(주:부)와, 그 파일 시스템 안에서 /tmp가 놓인 자리(마운트 정보의 원본 경로를 /tmp 아래 이름으로 바꿀 때 쓴다)
TMAJMIN=$(findmnt -n -r -o MAJ:MIN --target "$T" 2>/dev/null | tail -n 1)
TFSROOT=$(findmnt -n -r -o FSROOT --target "$T" 2>/dev/null | tail -n 1)
TTARGET=$(findmnt -n -r -o TARGET --target "$T" 2>/dev/null | tail -n 1)
case "$TMAJMIN" in [0-9]*:[0-9]*) ;; *) exit 0;; esac
case "$TFSROOT" in /*) ;; *) exit 0;; esac
case "$TTARGET" in /*) ;; *) exit 0;; esac
case "$TFSROOT$TTARGET" in *\\\\*) exit 0;; esac
if [ "$TTARGET" = / ]; then rel=$T; else rel=\${T#"$TTARGET"}; fi
case "$TFSROOT" in /) fsp=$rel;; *) fsp=$TFSROOT$rel;; esac
case "$fsp" in ''|/) FSPRE=/;; *) FSPRE=$fsp/;; esac
THEX=$(printf '%02x:%02x' "\${TMAJMIN%%:*}" "\${TMAJMIN#*:}")

# 쓰는 중인 유닉스 소켓이 묶인 경로. 네트워크 이름공간(도커, 샌드박스)마다 소켓 표가 따로 있어 이름공간마다 그 안의 스레드 하나로
# 읽는다(스레드 하나만 다른 이름공간에 들어간 경우도 본다). 읽던 스레드가 그 사이 끝나면 같은 이름공간의 다른 스레드로 넘어가고,
# 끝내 못 읽은 이름공간이 있으면(그 이름공간의 스레드가 그 사이 모두 사라진 경우는 빼고) 이번에는 아무것도 지우지 않는다.
# 상대 경로는 /tmp에서 묶었다고 본다.
ns_cat() { cat -- "$2/net/unix" 2>/dev/null; }
declare -A ns_ok=() ns_left=()
sock_raw=''
while read -r ino d; do
  [ -n "$ino" ] || continue
  [ -z "\${ns_ok[$ino]+x}" ] || continue
  if s=$(ns_cat "$ino" "$d") && [ -n "$s" ]; then ns_ok[$ino]=1; sock_raw+=$s$'\\n'; else ns_left[$ino]+="$d "; fi
done < <(printf '%s\\0' /proc/[0-9]*/task/[0-9]*/ns/net | xargs -0 -r stat -L -c '%i %n' 2>/dev/null | sed 's|/ns/net$||')
for ino in "\${!ns_left[@]}"; do
  [ -z "\${ns_ok[$ino]+x}" ] || continue
  for d in \${ns_left[$ino]}; do
    [ "$(stat -L -c %i -- "$d/ns/net" 2>/dev/null)" = "$ino" ] || continue
    [ "$DRY" = 1 ] && echo '어느 네트워크 이름공간의 소켓 표를 읽지 못해 이번에는 지우지 않는다' >&2
    [ "$DRY" = 1 ] || log_gc "skipped=ns-unreadable free_inodes=$(stat -f -c %d "$T" 2>/dev/null || echo ?)"
    exit 0
  done
done
sock_paths=$(printf '%s' "$sock_raw" | awk -v t="$T/" '$1 != "Num" { p = $0; for (k = 0; k < 7; k++) sub(/^[ \\t]*[^ \\t]+/, "", p); sub(/^[ \\t]+/, "", p)
  if (p == "" || substr(p, 1, 1) == "@") next; if (substr(p, 1, 1) != "/") p = t p; print p }' | sort -u)
# 소켓 경로를 한 칸씩 풀며(링크는 40번까지 따라간다) 지나는 /tmp 아래 맨 위 이름을 모두 낸다. 링크가 이어지면 중간 링크가 든 폴더도 낸다.
# 상대 링크는 그 링크가 든 폴더에서, ..는 그때까지 푼 실제 자리에서 한 칸 올라간다.
sock_tops() {
  local p c nxt l cur hops i n
  local -a parts rest
  while IFS= read -r p; do
    [ -n "$p" ] || continue
    cur=/; hops=0; i=0
    IFS=/ read -r -a parts <<< "\${p#/}"
    while [ "$i" -lt "\${#parts[@]}" ]; do
      c=\${parts[$i]}; i=$((i + 1))
      case "$c" in ''|.) continue;; ..) cur=\${cur%/*}; [ -n "$cur" ] || cur=/; continue;; esac
      if [ "$cur" = / ]; then nxt=/$c; else nxt=$cur/$c; fi
      case "$nxt" in "$T"/*) n=\${nxt#"$T"/}; printf '%s\\n' "\${n%%/*}";; esac
      if [ -L "$nxt" ] && [ "$hops" -lt 40 ]; then
        hops=$((hops + 1)); l=$(readlink -- "$nxt") || break
        case "$l" in /*) cur=/;; esac
        IFS=/ read -r -a rest <<< "\${l#/}"
        parts=("\${rest[@]}" "\${parts[@]:$i}"); i=0
      else
        cur=$nxt
      fi
    done
  done
}
# 묶어 쓰는 맨 위 이름: 어느 마운트 이름공간에서든 /tmp의 파일 시스템에서 그 아래 것을 원본으로 묶어 간 마운트(도커 볼륨, bind mount),
# /tmp 아래에 걸린 마운트 지점, /tmp 아래 폴더를 층(lowerdir, upperdir, workdir)으로 쓰는 오버레이. 마운트 정보는 공백 · 탭 · 줄바꿈 ·
# 역슬래시(오버레이 설정 값은 쉼표와 등호까지)를 \\ooo로 적으므로 풀어서 본다. lowerdir의 층은 콜론으로 나뉘고 이름 안의 콜론은 \\:로 적힌다.
# 쓰는 중인 소켓의 경로가 지나는 /tmp 아래 맨 위 이름도 모두 둔다(링크를 거쳐 다른 폴더에 묶은 소켓은 거쳐 간 폴더를 모두 지킨다).
busy_names=$(
  {
  cat $MI_ALL 2>/dev/null | awk -v d="$TMAJMIN" -v r="$FSPRE" -v t="$T/" '
    function dec(s,   o, i, c) {
      o = ""
      for (i = 1; i <= length(s); i++) {
        c = substr(s, i, 1)
        if (c == "\\\\" && substr(s, i + 1, 3) ~ /^[0-7][0-7][0-7]$/) {
          o = o sprintf("%c", substr(s, i + 1, 1) * 64 + substr(s, i + 2, 1) * 8 + substr(s, i + 3, 1)); i += 3
        } else o = o c
      }
      return o
    }
    function top(p, pre) { if (index(p, pre) != 1) return ""; p = substr(p, length(pre) + 1); sub(/\\/.*/, "", p); return p }
    function layers(o,   m, j, e, key, v, q, z, n, L, P) {
      m = split(o, P, ",")
      for (j = 1; j <= m; j++) {
        e = index(P[j], "="); if (!e) continue
        key = substr(P[j], 1, e - 1); v = dec(substr(P[j], e + 1))
        if (key == "lowerdir") { gsub(/\\\\:/, "\\001", v); q = split(v, L, ":") }
        else if (key ~ /^(lowerdir\\+|datadir\\+|upperdir|workdir)$/) { q = 1; L[1] = v }
        else continue
        for (z = 1; z <= q; z++) { gsub(/\\001/, ":", L[z]); n = top(L[z], t); if (n != "") print n }
      }
    }
    { n = ""; if ($3 == d) n = top(dec($4), r); if (n != "") print n; n = top(dec($5), t); if (n != "") print n
      for (i = 7; i <= NF && $i != "-"; i++); if ($(i + 1) == "overlay") layers($(i + 3)) }'
  printf '%s\\n' "$sock_paths" | sock_tops
  } | sort -u
)
# 쓰는 중인 아이노드: 모든 프로세스의 작업 폴더 · 뿌리 · 열린 파일 · 메모리에 대응한 파일 가운데 /tmp의 파일 시스템에 있는 것.
# 경로가 아니라 장치와 아이노드로 보므로 다른 이름공간의 경로, bind mount, 「 (deleted)」, 경로 표기에 흔들리지 않는다.
# 쓰는 중인 유닉스 소켓은 묶인 경로를 따라가 아이노드를 얻는다(링크를 거쳐 다른 폴더에 놓인 소켓은 그 폴더를 지킨다).
busy_ino=$(
  {
    find -L /proc/[0-9]*/cwd /proc/[0-9]*/root -maxdepth 0 -printf '%D %i\\n' 2>/dev/null
    find -L /proc/[0-9]*/fd -mindepth 1 -maxdepth 1 -printf '%D %i\\n' 2>/dev/null
    cat /proc/[0-9]*/maps 2>/dev/null | awk -v h="$THEX" -v d="$TDEV" '$4 == h && $5 != 0 { print d, $5 }'
    printf '%s\\n' "$sock_paths" | sed '/^$/d' | tr '\\n' '\\0' | xargs -0 -r stat -c '%d %i' -- 2>/dev/null
  } | awk -v d="$TDEV" '$1 == d { print $2 }' | sort -u
)
removed=0; freed=0; kept=0; groups=''
declare -A busy_map=() recent_map=()
while IFS= read -r x; do [ -n "$x" ] && busy_map[$x]=1; done <<< "$busy_names"
# 안에 IDLE_MIN분 안에 바뀐 것이 하나라도 있는 맨 위 이름을 한 번에 훑어 미리 거른다(지우기 직전에 항목마다 다시 본다).
# 이름에 줄바꿈이 든 파일이 다른 맨 위 이름처럼 읽히지 않도록 널 문자로 나눈다.
while IFS= read -r -d '' x; do [ -n "$x" ] && recent_map[$x]=1; done < <(find "$T" -mindepth 1 -xdev \\( -mmin "-$IDLE_MIN" -o -cmin "-$IDLE_MIN" \\) -printf '%P\\0' 2>/dev/null | sed -z 's|/.*||' | sort -zu)
# runner의 맨 위 항목만 장치 번호와 함께 한 번에 받는다
while IFS= read -r -d '' x <&3; do
  dev=\${x%%/*}; name=\${x#*/}; e=$T/$name
  case "$name" in ''|*/*|*$'\\n'*) continue;; esac
  case "$name" in tmux-*|ssh-*|claude*|systemd-private-*|snap-private-tmp|.X11-unix|.ICE-unix|.font-unix|.XIM-unix|.Test-unix|node-compile-cache) continue;; esac
  [ -z "\${recent_map[$name]+x}" ] || continue
  # 묶어 쓰거나 안에 마운트가 걸린 것, 다른 파일 시스템인 것은 둔다
  if [ -n "\${busy_map[$name]+x}" ] || [ "$dev" != "$TDEV" ]; then kept=$((kept + 1)); continue; fi
  # 훑다가 실패하면(사라진 파일, 못 읽는 폴더) 최근 것이 없다고 보지 않고 둔다
  recent=$(find "$e" -xdev \\( -mmin "-$IDLE_MIN" -o -cmin "-$IDLE_MIN" \\) -print -quit 2>/dev/null) || continue
  [ -z "$recent" ] || continue
  inos=$(find "$e" -xdev -printf '%i\\n' 2>/dev/null) || continue
  if [ -n "$busy_ino" ] && printf '%s\\n' "$inos" | grep -qxF -f <(printf '%s\\n' "$busy_ino"); then kept=$((kept + 1)); continue; fi
  n=$(printf '%s\\n' "$inos" | grep -c .)
  if [ "$DRY" = 1 ]; then printf '지울 것 %s %s\\n' "$n" "$name"; continue; fi
  g=$(printf '%s' "$name" | sed -E 's/[-_.]?[A-Za-z0-9_]{6,}$//')
  [ -n "$g" ] || g=$name
  if rm -rf --one-file-system -- "$e" 2>/dev/null && [ ! -e "$e" ] && [ ! -L "$e" ]; then
    removed=$((removed + 1)); freed=$((freed + n)); groups="$groups$n"$'\\t'"$g"$'\\n'
  else
    log_gc "rm-failed $name"
  fi
done 3< <(find "$T" -mindepth 1 -maxdepth 1 -uid "$OWNER" -printf '%D/%P\\0' 2>/dev/null)
[ "$DRY" = 1 ] && exit 0
top=$(printf '%s' "$groups" | awk -F '\\t' 'NF >= 2 { c[$2] += $1; k[$2]++ } END { for (g in c) print c[g] "\\t" g "x" k[g] }' | sort -rn | head -n 8 | awk -F '\\t' '{ printf "%s%s:%s", (NR > 1 ? "," : ""), $2, $1 }')
log_gc "removed=$removed inodes=$freed busy_kept=$kept idle_min=$IDLE_MIN free_inodes=$(stat -f -c %d "$T" 2>/dev/null || echo ?) top=$top"
if [ -f "$LOG" ] && [ ! -L "$LOG" ] && [ "$(wc -l < "$LOG" 2>/dev/null || echo 0)" -gt 1000 ]; then
  rm -f "$LOG.tmp" && tail -n 500 "$LOG" > "$LOG.tmp" 2>/dev/null && mv -f "$LOG.tmp" "$LOG" 2>/dev/null || rm -f "$LOG.tmp" 2>/dev/null
fi
exit 0
TMPGC
chmod +x /opt/synk-worker/임시정리.sh.new && mv -f /opt/synk-worker/임시정리.sh.new /opt/synk-worker/임시정리.sh
cat > /etc/systemd/system/synk-tmp-gc.service <<'U'
[Unit]
Description=SYNK worker /tmp cleanup of idle leftovers
[Service]
Type=oneshot
Nice=10
IOSchedulingClass=idle
ExecStart=/opt/synk-worker/임시정리.sh
U
cat > /etc/systemd/system/synk-tmp-gc.timer <<'U'
[Unit]
Description=SYNK worker /tmp cleanup every 15 minutes
[Timer]
OnBootSec=10min
OnUnitActiveSec=15min
[Install]
WantedBy=timers.target
U
date +%s > /opt/synk-worker/마지막일.txt
systemctl daemon-reload
rc=0
systemctl enable --now synk-idle-stop.timer || { echo "쉬면 끄기 켜기 실패 $(date -Is)" >> /opt/synk-worker/켜짐.log; rc=1; }
systemctl enable --now synk-slot-gc.timer || { echo "슬롯 정리 켜기 실패 $(date -Is)" >> /opt/synk-worker/켜짐.log; rc=1; }
systemctl enable --now synk-tmp-gc.timer || { echo "임시 정리 켜기 실패 $(date -Is)" >> /opt/synk-worker/켜짐.log; rc=1; }
${메모리보호글}
echo "켜짐 $(date -Is)" >> /opt/synk-worker/켜짐.log
# 부팅 디스크를 키웠을 때 파티션·파일시스템이 따라 크도록 매 부팅 안전하게 시도한다(실패해도 다음 설치를 막지 않는다).
command -v growpart >/dev/null 2>&1 && { growpart /dev/sda 1 || true; }
command -v resize2fs >/dev/null 2>&1 && { resize2fs /dev/sda1 || true; }
# /tmp(tmpfs)의 파일 수 한도를 매 부팅 2백만 개로 올린다(데비안 기본 1백만, 부팅하면 기본으로 돌아간다). 큰 Git 시험 몇 개가
# 겹쳐도 관련 시험의 준비 검사(13만 2천 개 남음)를 넘게 두고, 남는 것은 위의 임시 정리(synk-tmp-gc)가 치운다.
if [ "$(findmnt -n -o FSTYPE /tmp 2>/dev/null)" = tmpfs ] && [ "$(stat -f -c %c /tmp 2>/dev/null || echo 0)" -lt 2097152 ]; then
  mount -o remount,nr_inodes=2m /tmp || echo "임시 공간 한도 올리기 실패 $(date -Is)" >> /opt/synk-worker/켜짐.log
fi
# 처음 한 번만 깐다. 실패하면 준비.txt를 쓰지 않아 다음 켤 때 다시 한다.
if [ ! -f /opt/synk-worker/준비.txt ]; then
  export DEBIAN_FRONTEND=noninteractive
  apt-get update -y \
    && apt-get install -y git curl ca-certificates python3 python3-venv ffmpeg unzip jq rsync zstd cloud-guest-utils e2fsprogs acl iptables \
    && curl -fsSL https://deb.nodesource.com/setup_26.x | bash - \
    && apt-get install -y nodejs \
    && NODE_VER=$(node -v) \
    && echo "준비 끝 $(date -Is) $NODE_VER" > /opt/synk-worker/준비.txt \
    || { echo "기본 설치 실패 $(date -Is)" >> /opt/synk-worker/켜짐.log; rc=1; }
fi
# 기존 VM에도 렌더(Chromium·Noto 폰트)와 격리 시험(Docker)이 빠짐없이 깔리도록 별도 마커로 관리한다.
if [ ! -f /opt/synk-worker/준비_렌더도커.txt ]; then
  export DEBIAN_FRONTEND=noninteractive
  apt-get update -y \
    && apt-get install -y rsync zstd cloud-guest-utils e2fsprogs docker.io chromium fonts-noto-cjk fonts-noto-core fonts-noto-color-emoji fonts-noto-extra fonts-dejavu-core libgbm1 libnss3 libatk1.0-0 libatk-bridge2.0-0 libcups2 libdrm2 libxkbcommon0 libxcomposite1 libxdamage1 libxfixes3 libxrandr2 libpango-1.0-0 libcairo2 \
    && { id -u ${사용자} >/dev/null 2>&1 || useradd -m -s /bin/bash ${사용자}; } \
    && usermod -aG docker ${사용자} \
    && systemctl enable --now docker \
    && fc-cache -f \
    && { growpart /dev/sda 1 || true; } \
    && { resize2fs /dev/sda1 || true; } \
    && echo "렌더·도커 준비 끝 $(date -Is)" > /opt/synk-worker/준비_렌더도커.txt \
    || { echo "렌더·도커 설치 실패 $(date -Is)" >> /opt/synk-worker/켜짐.log; rc=1; }
fi
# 원격 Blender 헤드리스 렌더(tools/일꾼블렌더.js) — PC와 같은 ${블렌더판} LTS 공식 Linux 판을 /opt/synk-worker/blender에 우선 깔고,
# 받지 못하면 배포판 blender로 대신한다(일꾼블렌더가 주 버전이 다르면 --버전무시 없이 렌더하지 않는다). 처음 한 번만 하고, 실패하면 다음 켤 때 다시 한다.
if [ ! -f /opt/synk-worker/준비_블렌더.txt ]; then
  export DEBIAN_FRONTEND=noninteractive
  bv=${블렌더판}; bd=/opt/synk-worker/blender
  apt-get update -y \\
    && apt-get install -y curl xz-utils libxi6 libxkbcommon0 libsm6 libgl1 libegl1 libxrender1 libxxf86vm1 libxfixes3 \\
    && { [ -x "$bd/blender" ] || { rm -rf "$bd.new" && mkdir -p "$bd.new" && curl -fsSL "https://download.blender.org/release/Blender\${bv%.*}/blender-$bv-linux-x64.tar.xz" | tar -xJ --strip-components=1 -C "$bd.new" && [ -x "$bd.new/blender" ] && rm -rf "$bd" && mv -T "$bd.new" "$bd" && chown -R root:root "$bd" && chmod -R u=rwX,go=rX "$bd"; } || { rm -rf "$bd.new"; command -v blender >/dev/null 2>&1 || apt-get install -y blender; }; } \\
    && { [ -x "$bd/blender" ] || command -v blender >/dev/null 2>&1; } \\
    && echo "블렌더 준비 끝 $(date -Is) $({ [ -x "$bd/blender" ] && "$bd/blender" --version || blender --version; } 2>/dev/null | head -n 1)" > /opt/synk-worker/준비_블렌더.txt \\
    || { echo "블렌더 설치 실패 $(date -Is)" >> /opt/synk-worker/켜짐.log; rc=1; }
fi
# 라디오 원격 렌더(tools/라디오제작/lib/원격렌더.mjs)가 부를 Rust 렌더러를 서버에서 빌드할 도구다. 빌드한 판은 /opt/synk-worker/bin에 root 것으로 둔다.
if [ ! -f /opt/synk-worker/준비_러스트.txt ]; then
  export DEBIAN_FRONTEND=noninteractive
  apt-get update -y \\
    && apt-get install -y build-essential pkg-config curl \\
    && install -d -m 755 -o root -g root /opt/synk-worker/bin /opt/synk-worker/rust \\
    && { [ -x /opt/synk-worker/rust/cargo/bin/cargo ] || curl -fsSL https://sh.rustup.rs | env RUSTUP_HOME=/opt/synk-worker/rust/rustup CARGO_HOME=/opt/synk-worker/rust/cargo sh -s -- -y --no-modify-path --profile minimal --default-toolchain ${러스트판}; } \\
    && chmod -R go=rX /opt/synk-worker/rust \\
    && echo "러스트 준비 끝 $(date -Is) $(RUSTUP_HOME=/opt/synk-worker/rust/rustup /opt/synk-worker/rust/cargo/bin/cargo --version 2>/dev/null)" > /opt/synk-worker/준비_러스트.txt \\
    || { echo "러스트 설치 실패 $(date -Is)" >> /opt/synk-worker/켜짐.log; rc=1; }
fi
# 원격 코딩 워커(tools/원격오푸스워커.js)의 실행 주체와 Claude Code CLI. 로그인 정보는 두지 않는다(작업마다 RAM으로 보내고 바로 지운다).
# 켤 때마다 맞춘다 — ${클로드사용자}는 SSH 없는 순수 비특권 실행 주체다(${사용자}가 sudo -n -u로만 내려 보낸다). 홈은 root 것(555)으로 비워
# 지속 스크립트(~/.ssh/rc · ~/.bashrc · ~/.profile · ~/.gitconfig)가 남을 자리를 없애고, 통제 자리(잠금 · 작업 폴더 뿌리 · 미러 · node_modules 캐시 ·
# RAM 로그인 뿌리)는 모두 ${사용자} 것으로 둔다.
synk_claude_dir() { # 자리 모드 — 링크가 아닌 ${사용자} 것 폴더로 맞춘다
  [ ! -L "$1" ] && mkdir -p "$1" && [ -d "$1" ] && [ ! -L "$1" ] && chown ${사용자}:${사용자} "$1" && chmod "$2" "$1"
}
synk_claude_move() { # $1 옛 홈의 자리 → $2 새 자리(새 자리가 비었을 때만). $3=mirror면 저장소 미러로 다룬다. 옮겼으면 moved=1
  moved=0
  # 곧바로 새 자리에 놓지 않는다 — $2.migrating에서 검사 · 권한 · 설정을 모두 끝낸 뒤에만 한 번에 이름을 바꾼다(중간에 끊겨도 새 자리에 반쯤 고친 것이 남지 않는다).
  t="$2.migrating"
  [ ! -L "$2" ] && [ ! -L "$t" ] || return 1
  # 새 자리가 이미 찼으면 중간 자리의 잔여만 치운다.
  if [ -d "$2" ] && [ -n "$(ls -A "$2" 2>/dev/null)" ]; then rm -rf -- "$t"; return 0; fi
  # 중간 자리가 이미 있으면 앞 부팅이 mv 직후 끊긴 것이다(스팟 중단) — 지우지 않고 이어서 검사 · 정리 · 승격한다(v3 GPT GE2).
  if [ ! -e "$t" ]; then
    [ -d "$1" ] && [ ! -L "$1" ] || return 0
    mv -T "$1" "$t" && [ ! -L "$t" ] || return 1
  fi
  [ -d "$t" ] || { rm -rf -- "$t"; return 0; }
  # 옛 자리는 ${클로드사용자}가 쓰던 것이다 — 링크가 하나라도 있으면 버리고, 남기면 ${사용자} 것 · 누구나 읽기만으로 바꾼다.
  if [ -n "$(find "$t" -type l -print -quit)" ]; then rm -rf -- "$t"; return 0; fi
  chown -hR ${사용자}:${사용자} "$t" && chmod -R a+rX,go-w "$t" || { rm -rf -- "$t"; return 1; }
  if [ "$3" = mirror ]; then
    # 옮긴 미러의 설정 · 훅 · 대체 저장소는 ${클로드사용자}가 쓴 것이라 믿지 않는다 — 자료(객체 · 참조)만 남기고 설정을 새로 쓴다.
    rm -rf -- "$t/hooks" "$t/info" "$t/commondir" "$t/objects/info/alternates" "$t/objects/info/http-alternates"
    printf '[core]\\n\\trepositoryformatversion = 0\\n\\tbare = true\\n\\tsharedRepository = 0644\\n[gc]\\n\\tauto = 0\\n' >"$t/config" && chmod 644 "$t/config" && chown ${사용자}:${사용자} "$t/config" || { rm -rf -- "$t"; return 1; }
    # 대체 저장소를 떼었으니 부분 복제(.promisor)가 아니어도 빠진 객체가 있을 수 있다 — 모든 이관 미러에서 하나라도 빠졌거나 확인이 실패하면
    # 불완전한 미러라 버린다. 다음 준비가 믿을 원본에서 새로 채운다(v3 GPT GE3).
    if { git -c safe.directory="$t" -C "$t" rev-list --all --objects --missing=print 2>/dev/null || echo '?rev-list-failed'; } | grep -q '^?'; then rm -rf -- "$t"; return 0; fi
    rm -f -- "$t"/objects/pack/*.promisor
  fi
  rmdir "$2" 2>/dev/null || true
  [ ! -e "$2" ] && mv -T "$t" "$2" && [ ! -L "$2" ] || { rm -rf -- "$t"; return 1; }
  moved=1
}
setup_claude_user() {
  # 8슬롯 준비 표식은 맨 끝에서 모두 맞춘 뒤에만 쓴다 — 중간에 실패하면 표식이 없어 원격 워커는 단일 슬롯으로만 돈다(fail-closed · Fable P1 #5).
  rm -f ${클로드슬롯준비표식}
  if id -u ${클로드사용자} >/dev/null 2>&1; then usermod -s /usr/sbin/nologin ${클로드사용자} || return 1
  else useradd -m -s /usr/sbin/nologin ${클로드사용자} || return 1; fi
  # 앞 판이 남긴 프로세스 · 사용자 서비스 · crontab부터 멈춘다(홈을 고치는 동안 되살아나지 못하게).
  u=$(id -u ${클로드사용자}) || return 1
  systemctl stop "user-$u.slice" 2>/dev/null || true
  crontab -r -u ${클로드사용자} 2>/dev/null || true
  pkill -KILL -u ${클로드사용자} 2>/dev/null || true
  h=/home/${클로드사용자}
  if [ -L "$h" ]; then rm -f "$h"; fi
  mkdir -p "$h" && chown root:root /home/${클로드사용자} && chmod 555 /home/${클로드사용자} || return 1
  # 처음 켤 때는 구글 에이전트가 ${사용자}를 조금 늦게 만든다. ${사용자}의 홈은 ${클로드사용자}에게 닫는다.
  for _ in $(seq 1 30); do [ -d /home/${사용자} ] && break; sleep 2; done
  chmod 700 /home/${사용자} || return 1
  chown root:root /opt/synk-worker && chmod 755 /opt/synk-worker || return 1
  synk_claude_dir ${클로드잠금뿌리} 700 && synk_claude_dir ${클로드작업뿌리} 711 || return 1
  # 8슬롯 자리 — 단일 슬롯 자리의 형제다. slot-N마다 따로 잠금(700) · 작업 폴더 뿌리(711)를 둔다.
  synk_claude_dir ${클로드슬롯잠금뿌리} 700 && synk_claude_dir ${클로드슬롯작업뿌리} 711 || return 1
  for s in ${슬롯번호들}; do synk_claude_dir ${클로드슬롯잠금뿌리}/slot-$s 700 && synk_claude_dir ${클로드슬롯작업뿌리}/slot-$s 711 || return 1; done
  # 옛 판(홈 안)의 미러와 캐시는 새 자리가 비었을 때만 옮긴다.
  synk_claude_move "$h/claude-repo.git" ${클로드저장소미러} mirror || return 1
  synk_claude_dir ${클로드저장소미러} 755 || return 1
  # 8슬롯이 함께 읽고 runner가 잠금 아래에서만 쓰는 미러 — 자동 gc · maintenance가 다른 슬롯이 읽는 중에 객체를 치우지 않게 끈다(Fable P2).
  if [ -d ${클로드저장소미러}/objects ]; then runuser -u ${사용자} -- git -C ${클로드저장소미러} config gc.auto 0 && runuser -u ${사용자} -- git -C ${클로드저장소미러} config maintenance.auto false || true; fi
  synk_claude_move "$h/claude-node-cache" ${클로드노드캐시} || return 1
  synk_claude_dir ${클로드노드캐시} 755 || return 1
  # 홈을 비운다 — authorized_keys(.ssh) · .bashrc · .profile · .bash_logout · .gitconfig · .config와 옛 작업 폴더까지 남김없이(링크는 따라가지 않고 링크만 지운다).
  rm -rf -- /home/${클로드사용자}/.ssh
  find "$h" -mindepth 1 -maxdepth 1 -exec rm -rf -- {} + || return 1
  [ -z "$(ls -A "$h")" ] || return 1
  # 8슬롯 실행 주체 claude-worker-1..8 — ${클로드사용자}와 똑같이 맞춘다(SSH 없음 · nologin · 그룹 없음 · 홈은 root 것 555로 비움).
  for w in ${클로드슬롯사용자목록.join(' ')}; do
    if id -u "$w" >/dev/null 2>&1; then usermod -s /usr/sbin/nologin "$w" || return 1
    else useradd -m -s /usr/sbin/nologin "$w" || return 1; fi
    wu=$(id -u "$w") || return 1
    systemctl stop "user-$wu.slice" 2>/dev/null || true
    crontab -r -u "$w" 2>/dev/null || true
    pkill -KILL -u "$w" 2>/dev/null || true
    wh=/home/$w
    if [ -L "$wh" ]; then rm -f "$wh"; fi
    mkdir -p "$wh" && chown root:root "$wh" && chmod 555 "$wh" || return 1
    find "$wh" -mindepth 1 -maxdepth 1 -exec rm -rf -- {} + || return 1
    [ -z "$(ls -A "$wh")" ] || return 1
  done
  # 방화벽과 sshd 설정을 로그인 뿌리보다 먼저 맞춘다 — 하나라도 실패하면 로그인 뿌리가 아예 생기지 않는다(fail-closed · v3 GPT GE7 · Fable E).
  # ${클로드사용자}가 GCP 메타데이터 서버(서비스 계정 토큰 · 게스트 속성)에 닿지 못하게 커널 방화벽으로 막는다. 켤 때마다 다시 건다(규칙은 재부팅에 남지 않는다).
  # IPv4(169.254.169.254)와 IPv6(fd20:ce::254)를 모두 막아야 한다 — iptables와 ip6tables가 둘 다 있으면 둘로, 하나라도 없거나 실패하면 nft의 inet 표로 둘 다 막는다.
  # 어느 쪽으로도 둘 다 막지 못하면 준비 실패로 둔다 — 원격 워커가 쓰지 않게(v3 GPT GE4).
  { command -v iptables >/dev/null 2>&1 && command -v ip6tables >/dev/null 2>&1; } || command -v nft >/dev/null 2>&1 || DEBIAN_FRONTEND=noninteractive apt-get install -y iptables >/dev/null 2>&1 || true
  fw=0
  if command -v iptables >/dev/null 2>&1 && command -v ip6tables >/dev/null 2>&1; then
    { iptables -C OUTPUT -m owner --uid-owner ${클로드사용자} -d 169.254.169.254 -j REJECT 2>/dev/null || iptables -I OUTPUT 1 -m owner --uid-owner ${클로드사용자} -d 169.254.169.254 -j REJECT; } \
      && { ip6tables -C OUTPUT -m owner --uid-owner ${클로드사용자} -d fd20:ce::254 -j REJECT 2>/dev/null || ip6tables -I OUTPUT 1 -m owner --uid-owner ${클로드사용자} -d fd20:ce::254 -j REJECT; } \
      && fw=1
  fi
  if [ "$fw" != 1 ] && command -v nft >/dev/null 2>&1; then
    nft delete table inet synk_meta_block 2>/dev/null || true
    printf 'table inet synk_meta_block {
  chain output {
    type filter hook output priority 0; policy accept;
    meta skuid %s ip daddr 169.254.169.254 reject
    meta skuid %s ip6 daddr fd20:ce::254 reject
  }
}
' "$u" "$u" | nft -f - && fw=1
  fi
  [ "$fw" = 1 ] || return 1
  # 9명(${모든클로드사용자}) 모두 같은 차단을 건다 — iptables · ip6tables로 한 명이라도 못 걸면 nft의 따로 표에 9명 UID를 모두 넣는다.
  # 그것도 못 하면 준비 실패다(8슬롯 표식을 쓰지 않는다 · fail-closed).
  sfw=0
  if command -v iptables >/dev/null 2>&1 && command -v ip6tables >/dev/null 2>&1; then
    sfw=1
    for w in ${모든클로드사용자}; do
      { iptables -C OUTPUT -m owner --uid-owner "$w" -d 169.254.169.254 -j REJECT 2>/dev/null || iptables -I OUTPUT 1 -m owner --uid-owner "$w" -d 169.254.169.254 -j REJECT; } \\
        && { ip6tables -C OUTPUT -m owner --uid-owner "$w" -d fd20:ce::254 -j REJECT 2>/dev/null || ip6tables -I OUTPUT 1 -m owner --uid-owner "$w" -d fd20:ce::254 -j REJECT; } \\
        || { sfw=0; break; }
    done
  fi
  if [ "$sfw" != 1 ] && command -v nft >/dev/null 2>&1; then
    su=; for w in ${모든클로드사용자}; do wu=$(id -u "$w") || return 1; su="\${su:+$su, }$wu"; done
    nft delete table inet synk_meta_block_slots 2>/dev/null || true
    printf 'table inet synk_meta_block_slots {
  chain output {
    type filter hook output priority 0; policy accept;
    meta skuid { %s } ip daddr 169.254.169.254 reject
    meta skuid { %s } ip6 daddr fd20:ce::254 reject
  }
}
' "$su" "$su" | nft -f - && sfw=1
  fi
  [ "$sfw" = 1 ] || return 1
  # ${클로드사용자}는 SSH로 들어오지 못한다. 노트북 전원이 나가면 서버는 끊긴 줄 모른다 — ${사용자}(잠금 SSH)의 세션을 30초마다 물어 세 번 답이 없으면 끊는다.
  # 임시 파일에 쓰고 한 번에 갈아 끼운다 — 쓰기나 교체가 실패하면 기존 설정을 그대로 두고 준비 실패다(v3 GPT GE5).
  printf 'DenyUsers ${모든클로드사용자}
Match User ${사용자}
  ClientAliveInterval 30
  ClientAliveCountMax 3
' > /etc/ssh/sshd_config.d/.60-synk-claude.tmp && mv -f /etc/ssh/sshd_config.d/.60-synk-claude.tmp /etc/ssh/sshd_config.d/60-synk-claude.conf || { rm -f /etc/ssh/sshd_config.d/.60-synk-claude.tmp; return 1; }
  # 소켓 활성화로 sshd가 아직 한 번도 돌지 않았으면 /run/sshd가 없어 sshd -t가 실패한다 — 런타임 자리를 먼저 맞춘다(v3 GPT GE6).
  install -d -m 755 -o root -g root /run/sshd || return 1
  # ssh.service가 아직 비활성(소켓 활성화 대기)이면 다음 접속이 새 설정을 읽는다 — 문법만 통과하면 실패로 치지 않는다.
  if sshd -t; then if systemctl is-active --quiet ssh; then systemctl reload ssh || return 1; fi; else rm -f /etc/ssh/sshd_config.d/60-synk-claude.conf; return 1; fi
  # RAM 로그인 뿌리 — ${사용자} 것(711). ${클로드사용자}는 넘겨받은 제 자리만 지나가고 목록 · 만들기 · 이름 바꾸기 · 링크 바꿔치기를 못 한다.
  # 스왑으로 내려가지 않는 tmpfs(noswap)로 따로 마운트한다. 커널이 noswap을 모르면 평문 스왑이 꺼져 있을 때만 /dev/shm의 tmpfs를 그대로 쓴다(v3 GPT GE7).
  [ ! -L ${클로드로그인뿌리} ] && mkdir -p ${클로드로그인뿌리} || return 1
  if ! findmnt -no OPTIONS -T ${클로드로그인뿌리} 2>/dev/null | grep -qw noswap; then
    mount -t tmpfs -o mode=0711,size=64m,noswap tmpfs ${클로드로그인뿌리} 2>/dev/null \
      || { [ "$(stat -f -c %T ${클로드로그인뿌리})" = tmpfs ] && [ -z "$(swapon --noheadings 2>/dev/null)" ]; } || return 1
  fi
  synk_claude_dir ${클로드로그인뿌리} 711 || return 1
  # RAM(tmpfs)이 아니면 로그인 자리로 쓰지 않는다 — 원격 워커도 쓰기 직전에 다시 본다.
  [ "$(stat -f -c %T ${클로드로그인뿌리})" = tmpfs ] || return 1
  # 8슬롯 RAM 로그인 뿌리 — 단일 슬롯 뿌리의 형제인 따로 noswap tmpfs(128m)다. slot-N(${사용자} 것 711) 안에 claude-worker-N이 넘겨받은 제 자리만 지나간다.
  [ ! -L ${클로드슬롯로그인뿌리} ] && mkdir -p ${클로드슬롯로그인뿌리} || return 1
  if ! findmnt -no OPTIONS -T ${클로드슬롯로그인뿌리} 2>/dev/null | grep -qw noswap; then
    mount -t tmpfs -o mode=0711,size=128m,noswap tmpfs ${클로드슬롯로그인뿌리} 2>/dev/null \\
      || { [ "$(stat -f -c %T ${클로드슬롯로그인뿌리})" = tmpfs ] && [ -z "$(swapon --noheadings 2>/dev/null)" ]; } || return 1
  fi
  synk_claude_dir ${클로드슬롯로그인뿌리} 711 || return 1
  [ "$(stat -f -c %T ${클로드슬롯로그인뿌리})" = tmpfs ] || return 1
  for s in ${슬롯번호들}; do synk_claude_dir ${클로드슬롯로그인뿌리}/slot-$s 711 || return 1; done
  # 여기까지 모두 됐을 때만 표식을 쓴다(/run은 재부팅마다 빈다) — 원격 워커는 이 표식이 있을 때만 8슬롯을 쓴다.
  printf '%s\\n' ${클로드슬롯수} > ${클로드슬롯준비표식} && chmod 644 ${클로드슬롯준비표식} || { rm -f ${클로드슬롯준비표식}; return 1; }
}
setup_claude_user || { echo "클로드 사용자 준비 실패 $(date -Is)" >> /opt/synk-worker/켜짐.log; rc=1; }
# 누구나 읽고 실행하되 root만 고치는 자리에 깐다.
if [ ! -f /opt/synk-worker/준비_클로드공용.txt ]; then
  (umask 022; mkdir -p /opt/synk-claude && npm install -g --no-audit --no-fund --prefix /opt/synk-claude @anthropic-ai/claude-code)     && chown -R root:root /opt/synk-claude     && chmod -R u=rwX,go=rX /opt/synk-claude     && ln -sfn /opt/synk-claude/bin/claude /usr/local/bin/claude     && runuser -u ${사용자} -- /usr/local/bin/claude --version     && echo "클로드 준비 끝 $(date -Is)" > /opt/synk-worker/준비_클로드공용.txt     || { echo "클로드 설치 실패 $(date -Is)" >> /opt/synk-worker/켜짐.log; rc=1; }
fi
if [ ! -f /etc/systemd/system/synk-gpt-ready.service ]; then
/bin/bash -se <<'SYNK_GPT_BOOT' || { echo 'GPT 준비 실패' >> /opt/synk-worker/켜짐.log; rc=1; }
${GPT준비글()}
SYNK_GPT_BOOT
fi
exit $rc
`;

function abortError(signal) {
  const 까닭 = signal?.reason;
  if (까닭 instanceof Error && 까닭.name === 'AbortError') return 까닭;
  const e = new Error('중단했다(AbortSignal)');
  e.name = 'AbortError';
  e.code = 'ABORT_ERR';
  if (까닭 !== undefined) e.cause = 까닭;
  return e;
}
function 중단확인(signal) { if (signal?.aborted) throw abortError(signal); }

/** ms만큼 쉰다. signal이 중단되면 타이머를 치우고 곧바로 AbortError로 거절한다(정상 종료 때는 리스너를 뗀다). */
function 잠깐(ms, signal) {
  if (signal?.aborted) return Promise.reject(abortError(signal));
  return new Promise((resolve, reject) => {
    let 끝남 = false;
    const 그만 = () => {
      if (끝남) return;
      끝남 = true;
      clearTimeout(timer);
      reject(abortError(signal));
    };
    const timer = setTimeout(() => {
      if (끝남) return;
      끝남 = true;
      signal?.removeEventListener?.('abort', 그만);
      resolve();
    }, ms);
    signal?.addEventListener?.('abort', 그만, { once: true });
  });
}
const 기본 = `https://compute.googleapis.com/compute/v1/projects/${프로젝트}`;

async function 토큰({ signal, fetchImpl = fetch, 자격 = null } = {}) {
  중단확인(signal);
  const j = 자격 || JSON.parse(fs.readFileSync(자격경로, 'utf8'));
  const t = (j.tokens && j.tokens.default) || j;
  const r = await fetchImpl('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: t.client_id, client_secret: t.client_secret, refresh_token: t.refresh_token, grant_type: 'refresh_token' }),
    ...(signal ? { signal } : {}),
  });
  // 본문을 읽는 도중 중단되면 AbortError를 그대로 던진다. JSON 파싱 오류일 때만 빈 답으로 본다(GPT GA5).
  let 답;
  try { 답 = await r.json(); } catch (e) {
    중단확인(signal);
    if (e?.name === 'AbortError') throw e;
    답 = {};
  }
  if (!답.access_token) throw new Error(`토큰 갱신 실패 ${r.status} — unmet23로 npx clasp login`);
  return 답.access_token;
}

async function 부르기(tok, 방법, url, 몸, { signal } = {}) {
  중단확인(signal);
  const h = { authorization: `Bearer ${tok}`, 'content-type': 'application/json', 'x-goog-user-project': 청구지 };
  const r = await fetch(url, { method: 방법, headers: h, body: 몸 ? JSON.stringify(몸) : undefined, ...(signal ? { signal } : {}) });
  let txt;
  try { txt = await r.text(); } catch (e) { 중단확인(signal); throw e; }
  중단확인(signal);
  let j; try { j = JSON.parse(txt); } catch { j = { _raw: txt.slice(0, 300) }; }
  return { ok: r.ok, 코드: r.status, j };
}

async function 작업기다림(tok, op, 한도초 = 180) {
  if (!op || !op.selfLink) return op;
  for (let i = 0; i < 한도초 / 3; i++) {
    const r = await 부르기(tok, 'GET', op.selfLink);
    if (r.ok && r.j.status === 'DONE') {
      if (r.j.error) throw Object.assign(new Error(`작업 실패: ${JSON.stringify(r.j.error).slice(0, 400)}`), { 작업실패: true });
      return r.j;
    }
    await 잠깐(3000);
  }
  throw new Error('작업이 제한 시간 안에 끝나지 않았다');
}

async function 서버찾기(tok, { signal, 부르기: 부르기함수 = 부르기 } = {}) {
  const 오류 = [];
  for (const 존 of 존후보) {
    중단확인(signal);
    const r = await 부르기함수(tok, 'GET', `${기본}/zones/${존}/instances/${서버이름}`, undefined, signal ? { signal } : undefined);
    if (r.ok) return { 존, j: r.j };
    // 404만 「그 존에 없다」다 — 권한 · 할당 · 일시 오류를 「서버가 없다」로 읽으면 켜진 서버를 못 끈다(GPT 11-26 GA11).
    // 한 존의 일시 오류가 다른 존의 서버 찾기를 막지 않게 끝까지 본 뒤 던진다(다시 검수 GA2).
    if (r.코드 !== 404) 오류.push(`${존} ${r.코드}: ${JSON.stringify(r.j).slice(0, 160)}`);
  }
  if (오류.length) throw new Error(`서버 조회 실패 — ${오류.join(' / ')}`);
  return null;
}

function 서버요약(s) {
  const ni = s.j.networkInterfaces?.[0];
  return {
    존: s.존, 상태: s.j.status, 머신: (s.j.machineType || '').split('/').pop(),
    주소: ni?.accessConfigs?.[0]?.natIP || null,
    스팟: s.j.scheduling?.provisioningModel === 'SPOT', 만든때: s.j.creationTimestamp,
  };
}

/* 서버가 구글에 알린 SSH 열쇠를 읽어 이 PC의 전용 known_hosts에 적는다. 주소가 바뀌어도 별칭으로 맞춘다.
 * 고정은 서버의 인스턴스 id(서버를 만들 때마다 새로 받는다)에 묶는다(<known_hosts>.id). 같은 서버의 열쇠가 고정한 것과 다르면 접속하지 않는다 —
 * 게스트 속성은 서버 안의 관리자 아닌 프로세스도 쓸 수 있다(일꾼몰이 GPT GA6). 처음 보는 서버(지웠다 새로 세운 서버)는 그 열쇠를 새로 고정한다
 * — 새 서버의 열쇠가 늦게 올라와도 다음 접속이 고정한다(일꾼몰이-2 GPT GA3). */
function 고정읽기(고정자리) {
  let 있던 = null, 있던id = null;
  try { 있던 = fs.readFileSync(고정자리, 'utf8'); } catch (e) { if (e.code !== 'ENOENT') throw e; }
  try { 있던id = fs.readFileSync(`${고정자리}.id`, 'utf8').trim(); } catch (e) { if (e.code !== 'ENOENT') throw e; }
  return { 있던, 있던id: 있던 === null ? null : 있던id };
}

/** 임시 파일에 쓰고 한 번에 갈아 끼운다 — 끊겨도 반쯤 쓴 고정이 남지 않는다. */
function 원자쓰기(p, 글) {
  const 임시 = `${p}.${process.pid}.${Date.now().toString(36)}.tmp`;
  try { fs.writeFileSync(임시, 글, { flag: 'wx', mode: 0o600 }); fs.renameSync(임시, p); } finally { fs.rmSync(임시, { force: true }); }
}

/** <고정자리>.lock(wx)을 쥔 채로 일을 한다. 10초 넘은 낡은 잠금은 치우고, 15초 안에 못 쥐면 던진다. */
async function 고정잠금(고정자리, 일, { signal } = {}) {
  const 잠금 = `${고정자리}.lock`;
  const 끝 = Date.now() + 15000;
  for (;;) {
    중단확인(signal);
    try { fs.writeFileSync(잠금, `${process.pid}\n`, { flag: 'wx' }); break; } catch (e) {
      if (e.code !== 'EEXIST') throw e;
      try { if (Date.now() - fs.statSync(잠금).mtimeMs > 10000) { fs.rmSync(잠금, { force: true }); continue; } } catch (e2) { if (e2.code === 'ENOENT') continue; throw e2; }
      if (Date.now() > 끝) throw new Error(`열쇠 고정 잠금을 쥐지 못했다(${잠금})`);
      await 잠깐(50 + Math.floor(Math.random() * 100), signal);
    }
  }
  try { return 일(); } finally { fs.rmSync(잠금, { force: true }); }
}

async function 열쇠지문고정(tok, s, { 부르기: 부르기함수 = 부르기, 주소장: 고정자리 = 주소장, signal } = {}) {
  중단확인(signal);
  const id = String(s.j.id || '');
  if (!id) return false;
  const id자리 = `${고정자리}.id`;
  const 처음 = 고정읽기(고정자리);
  // 같은 인스턴스의 열쇠가 이미 고정돼 있으면 게스트 속성을 다시 읽지 않는다 — 서버 안의 비관리자 프로세스가 게스트 속성을 바꿔도
  // 정상 접속이 막히지 않고(고정한 열쇠는 ssh의 StrictHostKeyChecking이 그대로 대조한다) API 호출도 준다(remote-opus-worker v2 GPT GD4).
  if (처음.있던 !== null && 처음.있던id === id) return true;
  const r = await 부르기함수(tok, 'GET', `${기본}/zones/${s.존}/instances/${서버이름}/getGuestAttributes?queryPath=hostkeys/`, undefined, signal ? { signal } : undefined);
  중단확인(signal);
  const ed = (r.ok ? (r.j.queryValue?.items || []) : []).find((x) => x.key === 'ssh-ed25519');
  if (!ed) return false;
  const 줄 = `${별칭} ssh-ed25519 ${ed.value.trim()}\n`;
  // 응답을 기다리는 사이 다른 실행이 먼저 고정했을 수 있다 — 잠금 안에서 다시 읽고 판정한다(v3 GPT GE1).
  return 고정잠금(고정자리, () => {
    const { 있던, 있던id } = 고정읽기(고정자리);
    // 같은 서버이거나, 인스턴스 id 표가 생기기 전의 고정(.id 없음)이면 있던 열쇠와 대조한다 — 덮어쓰지 않는다(일꾼몰이-3 GPT GA3)
    if (있던 !== null && (있던id === id || 있던id === null)) {
      if (있던 !== 줄) throw new Error(`서버(${id}) SSH 열쇠가 고정한 것과 다르다 — 접속하지 않는다(${고정자리}). 서버를 새로 세운 것이 확실하면 그 파일과 .id를 지우고 다시 접속한다`);
      if (있던id === null) 원자쓰기(id자리, `${id}\n`);
      return true;
    }
    // 열쇠를 먼저, id를 나중에 쓴다 — 사이에 끊기면 id가 옛 것이라 다음 접속이 다시 새로 고정한다(새 id에 옛 열쇠가 묶이지 않는다).
    원자쓰기(고정자리, 줄);
    원자쓰기(id자리, `${id}\n`);
    return true;
  }, { signal });
}

/** 접속 인자. 사용자를 주지 않으면 runner다. */
function ssh인자(주소, { 사용자: 대상사용자 = 사용자 } = {}) {
  if (!/^[a-z][a-z0-9-]{0,31}$/.test(대상사용자)) throw new Error(`접속 사용자 이름 형식 오류: ${대상사용자}`);
  return ['-i', 열쇠, '-o', 'BatchMode=yes', '-o', 'StrictHostKeyChecking=yes', '-o', `UserKnownHostsFile=${주소장.replaceAll('\\', '/')}`,
    '-o', `HostKeyAlias=${별칭}`, '-o', 'CheckHostIP=no', '-o', 'ConnectTimeout=15', '-o', 'ServerAliveInterval=30', `${대상사용자}@${주소}`];
}

/** 비동기 SSH 준비 확인(`ssh … true`). 종료 0이면 true다. timeoutMs가 지나거나 signal이 중단되면 자식을 곧바로 죽이고
 * 타이머 · 리스너를 모두 치운다 — spawnSync처럼 이벤트 루프를 막지 않아 부른 쪽의 시간 초과가 실제로 끝을 낸다(GA4).
 * signal 중단이면 AbortError로 거절하고, 시간 초과 · 실행 실패는 false다. */
function ssh확인(주소, { timeoutMs = 20000, signal = null, spawnImpl = spawn, 인자 = null } = {}) {
  if (signal?.aborted) return Promise.reject(abortError(signal));
  return new Promise((resolve, reject) => {
    let 끝남 = false;
    let 자식 = null;
    let timer = null;
    const 정리 = () => {
      clearTimeout(timer);
      signal?.removeEventListener?.('abort', 그만);
    };
    const 죽이기 = () => { try { if (자식 && 자식.exitCode === null && !자식.killed) 자식.kill(); } catch { /* 이미 끝났다 */ } };
    const 마침 = (값, 오류) => {
      if (끝남) return;
      끝남 = true;
      정리();
      if (오류) reject(오류); else resolve(값);
    };
    function 그만() { 죽이기(); 마침(null, abortError(signal)); }
    signal?.addEventListener?.('abort', 그만, { once: true });
    try {
      자식 = spawnImpl('ssh', 인자 || [...ssh인자(주소), 'true'], { stdio: 'ignore', windowsHide: true });
    } catch { 마침(false); return; }
    timer = setTimeout(() => { 죽이기(); 마침(false); }, Math.max(1, timeoutMs));
    자식.once?.('error', () => 마침(false));
    자식.once?.('exit', (code) => 마침(code === 0));
  });
}

/* 다른 도구용: 켜져 있으면 주소, 아니면 null. 켜기 = true면 꺼진 서버를 켜고 sshd가 받을 때까지 기다린다.
 * signal이 중단되면 단계마다 곧바로 AbortError로 멈춘다(진행 중인 fetch · 대기 · ssh 자식도 함께 끊는다).
 * 덧(시험용): { 토큰, 서버찾기, 부르기, 열쇠지문고정, ssh확인, 잠깐 } 갈아끼우기. */
async function 주소얻기(옵션 = {}, 덧 = {}) {
  return (await 주소얻기상세(옵션, 덧)).주소;
}

/* 주소얻기와 같되 못 얻은 까닭을 함께 낸다: { 주소, 상태, 켬, 켜기 }.
 * 상태 — '없음'(서버가 없다) · 구글이 알려 준 서버 상태(RUNNING · TERMINATED · STAGING …). 켬 — 이번에 start를 불렀는가.
 * 주소가 null이고 상태가 RUNNING이면 서버는 켜져 있는데 SSH가 정한 시간 안에 대답하지 않은 것이다(12-12 메모리 바닥으로 멎음). */
async function 주소얻기상세({ 켜기: 켤까 = false, 최대기다림초 = 150, signal = null } = {}, 덧 = {}) {
  const 토큰함수 = 덧.토큰 || 토큰;
  const 부르기함수 = 덧.부르기 || 부르기;
  const 찾기 = 덧.서버찾기 || ((tok, o) => 서버찾기(tok, { ...o, 부르기: 부르기함수 }));
  const 고정 = 덧.열쇠지문고정 || ((tok, s, o) => 열쇠지문고정(tok, s, { ...o, 부르기: 부르기함수 }));
  const 확인 = 덧.ssh확인 || ssh확인;
  const 쉬기 = 덧.잠깐 || 잠깐;
  const sig = signal ? { signal } : {};
  중단확인(signal);
  const tok = await 토큰함수(sig);
  중단확인(signal);
  let s = await 찾기(tok, sig);
  중단확인(signal);
  if (!s) return { 주소: null, 상태: '없음', 켬: false, 켜기: 켤까 };
  const 끝 = Date.now() + 최대기다림초 * 1000;
  let 켬 = false;
  if (s.j.status !== 'RUNNING' && 켤까) {
    if (s.j.status === 'TERMINATED' || s.j.status === 'STOPPED') {
      await 부르기함수(tok, 'POST', `${기본}/zones/${s.존}/instances/${서버이름}/start`, {}, sig);
      켬 = true;
    }
    while (Date.now() < 끝) {
      await 쉬기(5000, signal);
      const 새 = await 찾기(tok, sig);
      중단확인(signal);
      if (!새) return { 주소: null, 상태: '없음', 켬, 켜기: 켤까 };
      s = 새;
      if (s.j.status === 'RUNNING') break;
    }
  }
  const 못얻음 = { 주소: null, 상태: s.j.status || '알 수 없음', 켬, 켜기: 켤까 };
  if (s.j.status !== 'RUNNING') return 못얻음;
  while (!(await 고정(tok, s, sig)) && Date.now() < 끝) { 중단확인(signal); await 쉬기(4000, signal); }
  중단확인(signal);
  const 주소 = 서버요약(s).주소;
  // 끝이 이미 지났어도(켜는 데 시간을 다 썼어도) SSH는 한 번 물어본다 — 묻지도 않고 「대답이 없다」고 말하지 않게.
  do {
    const timeoutMs = Math.min(20000, Math.max(1000, 끝 - Date.now()));
    if (await 확인(주소, { timeoutMs, signal })) return { ...못얻음, 주소 };
    중단확인(signal);
    if (Date.now() >= 끝) break;
    await 쉬기(4000, signal);
  } while (Date.now() < 끝);
  return 못얻음;
}

/* 주소얻기상세가 주소를 못 냈을 때 사람에게 보일 한 줄. 「스팟 자리 없음」은 서버가 실제로 켜지지 않았을 때만 쓴다(장 261213-ALL-worker-memory-guard). */
function 못씀글(상세) {
  const 상태 = 상세?.상태;
  if (상태 === '없음') return '일꾼 서버가 없다';
  if (상태 === 'RUNNING') {
    return 상세.켬 ? '일꾼 서버를 켰지만 정한 시간 안에 SSH가 대답이 없다(아직 부팅 중일 수 있다 · 잠시 뒤 node tools/일꾼서버.js로 본다)'
      : '일꾼 서버가 켜져 있지만 대답이 없다(멎음) — node tools/일꾼서버.js --다시켜기로 다시 켠다';
  }
  if (상세?.켜기) return `일꾼 서버를 켜지 못했다(상태 ${상태 || '알 수 없음'} · 스팟 자리 없음일 수 있다)`;
  return `일꾼 서버가 꺼져 있다(상태 ${상태 || '알 수 없음'})`;
}

/* 상태 출력의 「들어가 보기」 줄들. r는 spawnSync 결과다. 실패면 멎음 안내를 덧붙인다(스팟 말은 쓰지 않는다 — 서버는 RUNNING이다). */
function 들어가보기글(r) {
  const 줄들 = String(r?.stdout || '').trim().split('\n');
  const 유지줄 = 줄들.find((l) => l.startsWith('@@KEEP'));
  const 보호줄 = 줄들.find((l) => l.startsWith('@@OOM'));
  const 보통 = 줄들.filter((l) => !l.startsWith('@@KEEP') && !l.startsWith('@@OOM')).join(' · ');
  if (r?.status !== 0) {
    const 까닭 = r?.error?.code === 'ETIMEDOUT' ? '시간 초과' : (String(r?.stderr || '').trim().slice(0, 200) || `종료 ${r?.status ?? '없음'}`);
    return { 성공: false, 줄: [`  들어가 보기: 실패 ${까닭}`, `  ⚠ ${못씀글({ 상태: 'RUNNING', 켬: false })}`] };
  }
  const 줄 = [`  들어가 보기: ${보통}`];
  if (보호줄 !== undefined) 줄.push(`  메모리 보호(earlyoom): ${보호줄.slice(5).trim() || '알 수 없음'}`);
  줄.push(`  ${상시유지요약(상시유지판정(유지줄 ? 유지줄.slice(6).trim() || null : null))}`);
  return { 성공: true, 줄 };
}

/* --다시켜기: 멎은(RUNNING인데 SSH가 대답하지 않는) 서버를 reset 하고 SSH가 받을 때까지 기다린다.
 * 서버가 대답하면 도는 작업을 잃지 않게 reset 하지 않는다(--강제면 한다). 꺼진 서버는 reset 하지 않는다(--켜기를 쓴다).
 * 덧(시험용): { 토큰, 서버찾기, 부르기, 작업기다림, 열쇠지문고정, ssh확인, 잠깐 }. */
async function 다시켜기({ 강제 = false, 최대기다림초 = 300, 알림 = (m) => console.log(m) } = {}, 덧 = {}) {
  const 부르기함수 = 덧.부르기 || 부르기;
  const 찾기 = 덧.서버찾기 || ((tok, o) => 서버찾기(tok, { ...o, 부르기: 부르기함수 }));
  const 고정 = 덧.열쇠지문고정 || ((tok, s, o) => 열쇠지문고정(tok, s, { ...o, 부르기: 부르기함수 }));
  const 확인 = 덧.ssh확인 || ssh확인;
  const 기다림 = 덧.작업기다림 || 작업기다림;
  const tok = await (덧.토큰 || 토큰)();
  const s = await 찾기(tok, {});
  if (!s) throw new Error('일꾼 서버가 없다');
  if (s.j.status !== 'RUNNING') throw new Error(`서버가 ${s.j.status}라 reset 하지 않는다 — 꺼진 서버는 --켜기로 켠다`);
  if (!강제) {
    const 주소 = 서버요약(s).주소;
    const 대답 = (await 고정(tok, s, {})) && (await 확인(주소, { timeoutMs: 20000 }));
    if (대답) throw Object.assign(new Error('서버가 대답한다 — 도는 작업을 잃지 않게 reset 하지 않는다(그래도 하려면 --다시켜기 --강제)'), { 대답함: true });
  }
  알림(`서버를 reset 한다: ${서버이름} (${s.존})`);
  const r = await 부르기함수(tok, 'POST', `${기본}/zones/${s.존}/instances/${서버이름}/reset`, {});
  if (!r.ok) throw new Error(`reset 실패 ${r.코드}: ${JSON.stringify(r.j).slice(0, 300)}`);
  await 기다림(tok, r.j);
  알림('reset을 마쳤다 — SSH가 받을 때까지 기다린다');
  const 상세 = await 주소얻기상세({ 켜기: true, 최대기다림초 }, { ...덧, 토큰: async () => tok });
  if (!상세.주소) throw new Error(`reset 했지만 ${최대기다림초}초 안에 SSH가 대답이 없다(상태 ${상세.상태})`);
  알림(`다시 켜졌다 — SSH가 받는다(${상세.주소})`);
  return 상세.주소;
}

/** KST 날짜 글(YYYY-MM-DD) → 그 날 23:59:59+09:00의 Unix epoch 초. 없는 날짜 · 지난 날짜 · 최대일보다 먼 날짜는 거부한다. */
function 상시유지초계산(날짜글, 지금초 = Math.floor(Date.now() / 1000)) {
  const s = String(날짜글 ?? '').trim();
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) throw new Error(`상시 유지 날짜는 YYYY-MM-DD 꼴이어야 한다: ${s}`);
  // 2027-02-30처럼 없는 날짜가 다음 달로 넘어가지 않게 되읽어 맞춘다.
  const 날 = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  if (날.getUTCFullYear() !== Number(m[1]) || 날.getUTCMonth() !== Number(m[2]) - 1 || 날.getUTCDate() !== Number(m[3])) throw new Error(`없는 날짜다: ${s}`);
  const 초 = Math.floor(Date.parse(`${s}T23:59:59+09:00`) / 1000);
  if (!Number.isSafeInteger(초)) throw new Error(`날짜를 읽지 못했다: ${s}`);
  if (초 <= 지금초) throw new Error(`이미 지난 날짜다(KST 23:59:59 기준): ${s}`);
  if (초 - 지금초 > 상시유지최대일 * 86400) throw new Error(`상시 유지는 ${상시유지최대일}일 안쪽 날짜만 받는다: ${s}`);
  return 초;
}

/** epoch 초 → 'YYYY-MM-DD HH:MM:SS KST' */
function KST글(초) {
  return `${new Date(초 * 1000 + 9 * 3600 * 1000).toISOString().replace('T', ' ').slice(0, 19)} KST`;
}

/** 서버의 상시유지.until 값(글 · 숫자 · null)을 판정한다 — 쉬면끄기.sh의 keep_alive와 같은 규칙(숫자 12자리 이하 · 지금보다 뒤). */
function 상시유지판정(epoch값, 지금초 = Math.floor(Date.now() / 1000)) {
  if (epoch값 === null || epoch값 === undefined) return { 켜짐: false, 만료초: null, 만료KST: null, 남은초: 0, 까닭: '설정 없음' };
  const 글 = String(epoch값).trim();
  if (!글) return { 켜짐: false, 만료초: null, 만료KST: null, 남은초: 0, 까닭: '설정 없음' };
  if (!/^\d{1,12}$/.test(글)) return { 켜짐: false, 만료초: null, 만료KST: null, 남은초: 0, 까닭: `숫자가 아닌 값(${글.slice(0, 20)})` };
  const 만료초 = Number(글);
  const 남은초 = Math.max(0, 만료초 - 지금초);
  return { 켜짐: 지금초 < 만료초, 만료초, 만료KST: KST글(만료초), 남은초, 까닭: 지금초 < 만료초 ? null : '만료됨' };
}

/** 판정 → 한 줄 글 */
function 상시유지요약(판정) {
  if (판정.켜짐) return `상시 유지 켜짐 — ${판정.만료KST}까지(${Math.floor(판정.남은초 / 86400)}일 ${Math.floor((판정.남은초 % 86400) / 3600)}시간 남음)`;
  if (판정.만료초) return `상시 유지 꺼짐(${판정.만료KST}에 만료 · 30분 쉬면 끈다)`;
  return `상시 유지 꺼짐(${판정.까닭} · 30분 쉬면 끈다)`;
}

/** 서버에 상시유지.until을 원자적으로 쓰는 명령 — 같은 폴더의 임시 파일(root 것 644)에 쓰고 mv로 한 번에 바꾼다. */
function 상시유지쓰기명령(초) {
  if (!Number.isSafeInteger(초) || 초 <= 0 || String(초).length > 12) throw new Error(`상시 유지 epoch 값이 올바르지 않다: ${초}`);
  return `sudo -n sh -c 'set -e; t=$(mktemp /opt/synk-worker/.상시유지.XXXXXX); printf "%s\\n" ${초} > "$t"; chown root:root "$t"; chmod 644 "$t"; mv -fT "$t" ${상시유지파일}' && cat ${상시유지파일}`;
}
const 상시유지지우기명령 = () => `sudo -n rm -f ${상시유지파일} && echo 지움`;
const 상시유지읽기명령 = () => `if [ -f ${상시유지파일} ] && [ ! -L ${상시유지파일} ]; then head -c 32 ${상시유지파일}; fi`;

async function 상시유지명령(tok, 값) {
  const v = String(값 ?? '').trim();
  if (!v) throw new Error('--상시유지 뒤에 YYYY-MM-DD · 끔 · 상태 중 하나를 적어 주세요');
  if (v === '상태') {
    const s = await 서버찾기(tok);
    if (!s) { console.log('서버가 없다'); return; }
    const 요약 = 서버요약(s);
    if (요약.상태 !== 'RUNNING' || !요약.주소) { console.log(`서버가 ${요약.상태}라 상시 유지 파일을 읽지 못했다(켜지면 쉬면끄기가 그 파일을 다시 본다)`); return; }
    await 열쇠지문고정(tok, s);
    const r = spawnSync('ssh', [...ssh인자(요약.주소), 상시유지읽기명령()], { encoding: 'utf8', timeout: 40000, windowsHide: true });
    if (r.status !== 0) throw new Error(`상시 유지 상태 읽기 실패: ${(r.stderr || '').trim().slice(0, 200)}`);
    console.log(상시유지요약(상시유지판정(r.stdout.trim() || null)));
    return;
  }
  const 초 = v === '끔' ? null : 상시유지초계산(v);
  const 상세 = await 주소얻기상세({ 켜기: true });
  const 주소 = 상세.주소;
  if (!주소) throw new Error(못씀글(상세));
  const r = spawnSync('ssh', [...ssh인자(주소), 초 === null ? 상시유지지우기명령() : 상시유지쓰기명령(초)], { encoding: 'utf8', timeout: 40000, windowsHide: true });
  if (r.status !== 0) throw new Error(`상시 유지 ${초 === null ? '끄기' : '쓰기'} 실패: ${(r.stderr || r.stdout || '').trim().slice(0, 300)}`);
  if (초 === null) { console.log('상시 유지를 껐다 — 30분 쉬면 다시 스스로 꺼진다'); return; }
  const 판정 = 상시유지판정(r.stdout.trim());
  if (판정.만료초 !== 초) throw new Error(`서버에 적힌 값(${r.stdout.trim().slice(0, 20)})이 보낸 값(${초})과 다르다`);
  console.log(상시유지요약(판정));
}

async function 점검(tok) {
  console.log(`\n일꾼 서버 — ${프로젝트}/${서버이름}\n${'─'.repeat(56)}`);
  const b = await 부르기(tok, 'GET', `https://cloudbilling.googleapis.com/v1/projects/${프로젝트}/billingInfo`);
  const 결제지금 = b.ok ? b.j.billingAccountName?.split('/').pop() : null;
  console.log(`  결제: ${b.ok ? (b.j.billingEnabled ? `켜짐 (${결제지금})` : '꺼짐') : '못 봄 ' + b.코드}`);
  if (Date.now() >= 결제옮길날 && 결제지금 && 결제지금 !== 결제) console.log(`  ⚠ 설정된 결제 계정(${결제})과 다르다 — 현재 ${결제지금}`);
  const s = await 서버찾기(tok);
  if (!s) { console.log('  서버: 없다'); return null; }
  const v = 서버요약(s);
  console.log(`  서버: ${v.상태} · ${v.머신}${v.스팟 ? ' (스팟)' : ''} · ${v.존} · 주소 ${v.주소 || '(꺼져 있어 없음)'} · 만든 때 ${v.만든때.slice(0, 16)}`);
  console.log(`  열쇠 지문: ${fs.existsSync(주소장) ? '고정됨' : '아직'} · 비밀키: ${fs.existsSync(열쇠) ? '있음' : '없음'}`);
  if (v.상태 === 'RUNNING' && v.주소) {
    await 열쇠지문고정(tok, s);
    const r = spawnSync('ssh', [...ssh인자(v.주소), GPT점검명령 + ' 2>/dev/null || echo GPT-미준비; cat /opt/synk-worker/준비.txt 2>/dev/null || echo 준비 중; echo "$(nproc)코어 $(free -g | awk \'/Mem/{print $2}\')GB"; df -h / | tail -1; systemctl is-active synk-idle-stop.timer; echo "@@OOM $(systemctl is-active earlyoom 2>/dev/null)"; echo "@@KEEP $(' + 상시유지읽기명령() + ')"'],
      { encoding: 'utf8', timeout: 40000, windowsHide: true });
    for (const 줄 of 들어가보기글(r).줄) console.log(줄);
  }
  console.log('─'.repeat(56));
  return s;
}

async function 세우기(tok) {
  // ① compute
  const sv = await 부르기(tok, 'GET', `https://serviceusage.googleapis.com/v1/projects/${프로젝트}/services/compute.googleapis.com`);
  if (sv.j?.state !== 'ENABLED') {
    console.log('① compute를 켠다');
    await 부르기(tok, 'POST', `https://serviceusage.googleapis.com/v1/projects/${프로젝트}/services/compute.googleapis.com:enable`, {});
    for (let i = 0; i < 30; i++) { await 잠깐(5000); const t = await 부르기(tok, 'GET', `${기본}/zones`); if (t.ok) break; }
  } else console.log('① compute가 켜져 있다');

  // ② 문(SSH 22번) — 이 프로젝트의 default-allow-ssh가 이미 모든 서버에 22번을 열어 두었으면 새로 만들지 않는다
  const fw = await 부르기(tok, 'GET', `${기본}/global/firewalls`);
  const 열림 = (fw.j.items || []).some((f) => !f.disabled && f.direction === 'INGRESS' && (f.sourceRanges || []).includes('0.0.0.0/0')
    && (!f.targetTags || f.targetTags.includes('synk-worker')) && (f.allowed || []).some((a) => a.IPProtocol === 'tcp' && (a.ports || []).includes('22')));
  if (!열림) {
    console.log('② SSH 문을 연다(22번 · 열쇠 인증만)');
    const r = await 부르기(tok, 'POST', `${기본}/global/firewalls`, {
      name: 'synk-worker-ssh', network: 'global/networks/default', direction: 'INGRESS', priority: 1000,
      allowed: [{ IPProtocol: 'tcp', ports: ['22'] }], sourceRanges: ['0.0.0.0/0'], targetTags: ['synk-worker'],
    });
    if (!r.ok) throw new Error(`문 열기 실패 ${r.코드}: ${JSON.stringify(r.j).slice(0, 300)}`);
    await 작업기다림(tok, r.j);
  } else console.log('② SSH 22번 문이 열려 있다');

  // ③ 서버 — 이 PC의 --세우기는 하나만 돈다(잠금). 둘째 존부터는 만들기 전에 세 존을 다시 본다 — 다른 곳의 --세우기가 먼저 만들었으면 멈춘다
  //   (한 존이 자리 없음으로 실패한 사이 다른 실행이 그 존에 만들 수 있다, 일꾼몰이-2 GPT GA8)
  const 잠금 = path.join(os.homedir(), '.ssh', 'synk_worker.세우기.lock');
  // 남은 잠금은 넘겨받지 않는다 — 둘이 함께 넘겨받을 수 있다(일꾼몰이-3 GPT GA4). 사람이 도는 것이 없음을 보고 지운다
  try { fs.writeFileSync(잠금, `${process.pid} ${new Date().toISOString()}\n`, { flag: 'wx' }); }
  catch (e) {
    if (e.code !== 'EEXIST') throw e;
    throw new Error(`--세우기 잠금이 있다(${잠금}) — 다른 --세우기가 도는 중이면 끝난 뒤 다시 돌린다. 도는 것이 없으면 그 파일을 지우고 다시 돌린다`);
  }
  try { return await 서버만들기(tok); } finally { try { fs.rmSync(잠금, { force: true }); } catch { /* 이미 없다 */ } }
}

function 머신검증(이름) {
  const s = String(이름 || '').trim();
  if (!허용머신꼴.test(s)) throw new Error(`허용하지 않는 머신 사양이다: ${s} (허용: c2d|c3|n2d|n2|e2 - highcpu|standard|highmem - 2~32)`);
  return s;
}

async function 서버만들기(tok, 선택머신들 = 머신후보) {
  if (await 서버찾기(tok)) { console.log('③ 서버가 있다'); return false; }
  if (!fs.existsSync(열쇠 + '.pub')) throw new Error(`공개키가 없다: ssh-keygen -t ed25519 -N "" -C synk-worker -f ${열쇠}`);
  const 공개키 = fs.readFileSync(열쇠 + '.pub', 'utf8').trim();
  let 마지막오류 = '';
  let 시도 = 0;
  for (const 대상머신 of 선택머신들) {
    머신검증(대상머신);
    for (const 존 of 존후보) {
      if (시도++ > 0 && await 서버찾기(tok)) { console.log('③ 그 사이 서버가 생겼다 — 더 만들지 않는다'); return false; }
      const 몸 = {
        name: 서버이름,
        machineType: `zones/${존}/machineTypes/${대상머신}`,
        disks: [{ boot: true, autoDelete: true, initializeParams: { sourceImage: 'projects/debian-cloud/global/images/family/debian-13', diskSizeGb: String(디스크GB), diskType: `zones/${존}/diskTypes/pd-balanced` } }],
        networkInterfaces: [{ network: 'global/networks/default', nicType: 'GVNIC', accessConfigs: [{ name: 'External NAT', type: 'ONE_TO_ONE_NAT', networkTier: 'PREMIUM' }] }],
        metadata: { items: [
          { key: 'startup-script', value: 시작스크립트 },
          { key: 'ssh-keys', value: `${사용자}:${공개키}` },
          { key: 'enable-guest-attributes', value: 'TRUE' },
          { key: 'block-project-ssh-keys', value: 'TRUE' },
        ] },
        tags: { items: ['synk-worker'] },
        scheduling: { provisioningModel: 'SPOT', instanceTerminationAction: 'STOP', automaticRestart: false, onHostMaintenance: 'TERMINATE' },
        labels: { role: 'worker', owner: 'synk' },
      };
      console.log(`③ 서버를 만든다: ${서버이름} (${대상머신} 스팟 · ${존} · 디스크 ${디스크GB}GB)`);
      const r = await 부르기(tok, 'POST', `${기본}/zones/${존}/instances`, 몸);
      // 409는 같은 이름이 이미 있다는 뜻이다 — 다른 --세우기가 만드는 중일 수 있어 다른 존에 또 만들지 않는다(일꾼몰이 GPT GA8)
      if (r.코드 === 409) throw new Error(`${존}에 같은 이름의 서버가 이미 있다(다른 --세우기가 만드는 중일 수 있다) — 다른 존에 만들지 않았다. node tools/일꾼서버.js로 상태를 본다`);
      if (!r.ok) { 마지막오류 = `${r.코드}: ${JSON.stringify(r.j).slice(0, 400)}`; console.log(`   ${존}/${대상머신} 안 됨 — ${마지막오류.slice(0, 200)}`); continue; }
      try { await 작업기다림(tok, r.j, 300); return true; } catch (e) {
        if (!e.작업실패) throw new Error(`${존}에서 만들기 확인이 늦다 — 잠시 뒤 node tools/일꾼서버.js로 상태를 본다(다른 존에 또 만들지 않았다)`);
        마지막오류 = e.message; console.log(`   ${존}/${대상머신} 안 됨 — ${e.message.slice(0, 200)}`);
      }
    }
  }
  throw new Error(`모든 존·사양 후보에서 서버를 못 만들었다 — ${마지막오류}`);
}

async function 사양변경(tok, 새머신, { 강제 = false, 목표디스크GB = 디스크GB } = {}) {
  const 대상 = 머신검증(새머신);
  const s = await 서버찾기(tok);
  if (!s) throw new Error('사양을 바꿀 서버가 없다');
  const 상태 = s.j.status;
  if (!['RUNNING', 'TERMINATED', 'STOPPED'].includes(상태)) {
    throw new Error(`서버가 전환 중인 상태(${상태})라 사양을 바꿀 수 없다 — 잠시 뒤 다시 시도해 주세요`);
  }
  const 현재 = 서버요약(s).머신;
  // 중지하기 전에 대상 존에서 해당 머신 사양이 실제 지원되는지 먼저 확인한다.
  if (현재 !== 대상) {
    const mtCheck = await 부르기(tok, 'GET', `${기본}/zones/${s.존}/machineTypes/${대상}`);
    if (!mtCheck.ok) {
      throw new Error(`대상 존(${s.존})에서 머신 사양 ${대상}을 지원하지 않거나 조회에 실패했다(${mtCheck.코드}) — 서버를 중지하지 않았다`);
    }
  }
  const 부팅디스크 = (s.j.disks || []).find((d) => d.boot);
  // 존 디스크와 지역(regional) 부팅 디스크 모두 정확히 가리키도록 Compute Engine disk source URL을 그대로 사용한다.
  const 부팅디스크URL = 부팅디스크?.source || null;
  let 디스크증설필요 = false;
  let 현재디스크GB = null;
  if (부팅디스크URL && Number.isInteger(목표디스크GB) && 목표디스크GB >= 20) {
    const dk = await 부르기(tok, 'GET', 부팅디스크URL);
    if (!dk.ok || !dk.j?.sizeGb) {
      throw new Error(`부팅 디스크(${부팅디스크URL}) 크기 조회 실패(${dk.코드}) — 디스크 상태를 확인하지 못해 사양 변경을 중단했다`);
    }
    현재디스크GB = Number(dk.j.sizeGb);
    if (현재디스크GB < 목표디스크GB) 디스크증설필요 = true;
  }
  const 기존시작글 = (s.j.metadata?.items || []).find((x) => x.key === 'startup-script')?.value || '';
  const 시작글갱신필요 = 기존시작글 !== 시작스크립트;
  if (현재 === 대상 && !디스크증설필요 && !시작글갱신필요) {
    console.log(`이미 ${대상} 사양(디스크 ${현재디스크GB || 목표디스크GB}GB · 최신 시작글)이다`);
    return false;
  }
  const 켜져있었음 = 상태 === 'RUNNING';
  if (켜져있었음 && !강제) {
    const 주소 = 서버요약(s).주소;
    if (주소 && (await 열쇠지문고정(tok, s))) {
      const busy = spawnSync('ssh', [...ssh인자(주소), "pgrep -af 'remotion|docker run|node --test' | grep -v pgrep | head -n 3"], {
        encoding: 'utf8',
        timeout: 15000,
        windowsHide: true,
      });
      if (busy.status === 0 && (busy.stdout || '').trim()) {
        throw new Error(`실행 중인 원격 작업이 있어 사양 변경을 중단했다(${busy.stdout.trim().slice(0, 140)}). 강행하려면 --강제를 함께 넘겨 주세요`);
      }
    }
  }
  if (켜져있었음) {
    console.log(`사양 변경을 위해 서버를 멈춘다(${현재} → ${대상})`);
    const st = await 부르기(tok, 'POST', `${기본}/zones/${s.존}/instances/${서버이름}/stop`, {});
    if (!st.ok) throw new Error(`서버 중지 실패 ${st.코드}: ${JSON.stringify(st.j).slice(0, 300)}`);
    await 작업기다림(tok, st.j, 180);
  }
  let 머신바꿈 = false;
  try {
    if (현재 !== 대상) {
      const ch = await 부르기(tok, 'POST', `${기본}/zones/${s.존}/instances/${서버이름}/setMachineType`, {
        machineType: `zones/${s.존}/machineTypes/${대상}`,
      });
      if (!ch.ok) throw new Error(`사양 변경 실패 ${ch.코드}: ${JSON.stringify(ch.j).slice(0, 300)}`);
      await 작업기다림(tok, ch.j, 180);
      머신바꿈 = true;
      console.log(`사양 변경 완료: ${현재} → ${대상}`);
    }
    if (디스크증설필요 && 부팅디스크URL) {
      console.log(`부팅 디스크 증설: ${현재디스크GB}GB → ${목표디스크GB}GB (${부팅디스크URL.split('/').pop()})`);
      const rs = await 부르기(tok, 'POST', `${부팅디스크URL}/resize`, {
        sizeGb: String(목표디스크GB),
      });
      if (!rs.ok) throw new Error(`디스크 증설 실패 ${rs.코드}: ${JSON.stringify(rs.j).slice(0, 300)}`);
      await 작업기다림(tok, rs.j, 180);
    }
    if (시작글갱신필요) {
      const latest = await 서버찾기(tok);
      if (!latest?.j?.metadata?.fingerprint) {
        throw new Error('시작글 갱신을 위한 메타데이터 fingerprint를 조회하지 못했다');
      }
      const items = (latest.j.metadata.items || []).filter((x) => x.key !== 'startup-script')
        .concat([{ key: 'startup-script', value: 시작스크립트 }]);
      const md = await 부르기(tok, 'POST', `${기본}/zones/${s.존}/instances/${서버이름}/setMetadata`, {
        fingerprint: latest.j.metadata.fingerprint,
        items,
      });
      if (!md.ok) throw new Error(`시작글 갱신 실패 ${md.코드}: ${JSON.stringify(md.j).slice(0, 300)}`);
      await 작업기다림(tok, md.j, 180);
    }
    if (켜져있었음) {
      const up = await 부르기(tok, 'POST', `${기본}/zones/${s.존}/instances/${서버이름}/start`, {});
      if (!up.ok) throw new Error(`재기동 실패 ${up.코드}: ${JSON.stringify(up.j).slice(0, 300)}`);
      await 작업기다림(tok, up.j, 180);
    }
  } catch (err) {
    if (켜져있었음) {
      console.error('사양 변경 또는 재기동 실패 — 이전 사양으로 되돌려 서버를 다시 켠다');
      let 복구실패 = null;
      try {
        if (머신바꿈 && 현재 && 현재 !== 대상) {
          const rb = await 부르기(tok, 'POST', `${기본}/zones/${s.존}/instances/${서버이름}/setMachineType`, {
            machineType: `zones/${s.존}/machineTypes/${현재}`,
          });
          if (!rb.ok) throw new Error(`사양 롤백 실패 ${rb.코드}`);
          await 작업기다림(tok, rb.j, 180);
        }
        const recover = await 부르기(tok, 'POST', `${기본}/zones/${s.존}/instances/${서버이름}/start`, {});
        if (!recover.ok) 복구실패 = `start API ${recover.코드}: ${JSON.stringify(recover.j).slice(0, 200)}`;
        else await 작업기다림(tok, recover.j, 180);
      } catch (re) {
        복구실패 = re.message;
      }
      if (복구실패) {
        console.error(`🔴 복구 재기동 실패 — 일꾼 서버가 꺼진 채 남아 있다: ${복구실패}`);
        err.message = `${err.message} (추가 경고: 복구 재기동도 실패해 서버가 중지 상태로 남음 — ${복구실패})`;
      }
    }
    throw err;
  }
  return true;
}

if (require.main === module) {
  (async () => {
    const tok = await 토큰();
    const a = process.argv.slice(2);
    if (a.includes('--세우기')) {
      await 세우기(tok);
      console.log('   서버 안 준비(노드 · git 설치)에 몇 분 걸린다. 열쇠 지문을 기다린다…');
      for (let i = 0; i < 30; i++) { const s = await 서버찾기(tok); if (s && await 열쇠지문고정(tok, s)) { console.log('   열쇠 지문 고정'); break; } await 잠깐(5000); }
      await 점검(tok);
      return;
    }
    if (a.includes('--GPT준비')) {
      const 주소 = await 주소얻기({ 켜기: false });
      if (!주소) throw new Error('실행 중인 일꾼 서버가 없다');
      const r = spawnSync('ssh', [...ssh인자(주소), 'sudo -n bash -s'], {
        input: GPT준비글(), stdio: ['pipe', 'inherit', 'inherit'], timeout: 600000, windowsHide: true,
      });
      if (r.status !== 0) throw new Error('GPT 슬롯 준비 실패');
      return;
    }
    if (a.includes('--시작글')) {
      const s0 = await 서버찾기(tok);
      if (!s0) { console.log('서버가 없다'); return; }
      const 공개키 = fs.readFileSync(열쇠 + '.pub', 'utf8').trim();
      // 다른 열쇠 줄(운영자 등)은 그대로 둔다 — 이 PC 열쇠가 든 줄(옛 사용자 이름 포함)만 이 파일의 사용자로 바꾼다(일꾼몰이-2 GPT GA2)
      const 열쇠몸 = 공개키.split(/\s+/)[1];
      const 옛줄 = String((s0.j.metadata?.items || []).find((x) => x.key === 'ssh-keys')?.value || '').split('\n');
      const 열쇠줄 = [...옛줄.filter((l) => l.trim() && !l.split(/\s+/).includes(열쇠몸)), `${사용자}:${공개키}`].join('\n');
      const 항목 = (s0.j.metadata?.items || []).filter((x) => x.key !== 'startup-script' && x.key !== 'ssh-keys')
        .concat([{ key: 'startup-script', value: 시작스크립트 }, { key: 'ssh-keys', value: 열쇠줄 }]);
      const r = await 부르기(tok, 'POST', `${기본}/zones/${s0.존}/instances/${서버이름}/setMetadata`, { fingerprint: s0.j.metadata.fingerprint, items: 항목 });
      if (!r.ok) throw new Error(`${r.코드}: ${JSON.stringify(r.j).slice(0, 300)}`);
      await 작업기다림(tok, r.j);
      console.log(`시작 스크립트(다음 부팅부터)와 열쇠 줄(${사용자})을 바꿨다`);
      return;
    }
    if (a.includes('--결제옮기기')) {
      if (Date.now() < 결제옮길날 && !a.includes('--지금')) {
        console.log('12-05 전이다 — 77yuhbs 결제 계정의 Welcome 크레딧이 그때까지 남아 있어 옮기지 않는다. 그래도 옮기려면 --결제옮기기 --지금');
        return;
      }
      const r = await 부르기(tok, 'PUT', `https://cloudbilling.googleapis.com/v1/projects/${프로젝트}/billingInfo`, { billingAccountName: `billingAccounts/${결제}` });
      if (!r.ok) throw new Error(`결제 옮기기 실패 ${r.코드}: ${JSON.stringify(r.j).slice(0, 300)}`);
      await 점검(tok);
      return;
    }
    if (a.includes('--켜기') || a.includes('--끄기') || a.includes('--지우기')) {
      const s = await 서버찾기(tok);
      if (!s) { console.log('서버가 없다'); return; }
      const 무엇 = a.includes('--켜기') ? 'start' : a.includes('--끄기') ? 'stop' : null;
      const r = 무엇 ? await 부르기(tok, 'POST', `${기본}/zones/${s.존}/instances/${서버이름}/${무엇}`, {})
        : await 부르기(tok, 'DELETE', `${기본}/zones/${s.존}/instances/${서버이름}`);
      if (!r.ok) throw new Error(`${r.코드}: ${JSON.stringify(r.j).slice(0, 300)}`);
      await 작업기다림(tok, r.j);
      await 점검(tok);
      return;
    }
    if (a.includes('--다시켜기')) {
      try { await 다시켜기({ 강제: a.includes('--강제') }); } catch (e) { console.error(`\n🔴 ${e.message}\n`); process.exit(e.대답함 ? 3 : 2); }
      await 점검(tok);
      return;
    }
    const ki = a.indexOf('--상시유지');
    if (ki >= 0) {
      await 상시유지명령(tok, a[ki + 1]);
      return;
    }
    const si = a.indexOf('--사양변경');
    if (si >= 0) {
      if (!a[si + 1]) throw new Error('--사양변경 뒤에 머신 사양(예: c2d-standard-16)을 적어 주세요');
      await 사양변경(tok, a[si + 1], { 강제: a.includes('--강제') });
      await 점검(tok);
      if (a[si + 1].trim() !== 머신) console.log(`렌더와 시험 도구는 ${머신}(${코어수}코어)에 맞춰 돈다. 이 크기를 계속 쓸 거면 tools/일꾼서버.js의 머신후보 첫 줄도 고친다`);
      return;
    }
    const i = a.indexOf('--명령');
    if (i >= 0) {
      const 상세 = await 주소얻기상세({ 켜기: true });
      const 주소 = 상세.주소;
      if (!주소) { console.error(못씀글(상세)); process.exit(2); }
      const r = spawnSync('ssh', [...ssh인자(주소), a[i + 1]], { stdio: 'inherit', windowsHide: true });
      process.exit(r.status ?? 1);
    }
    await 점검(tok);
  })().catch((e) => { console.error(`\n🔴 ${e.message}\n`); process.exit(1); });
}

module.exports = { GPT준비글, GPT점검명령, 주소얻기, 주소얻기상세, 못씀글, 들어가보기글, 다시켜기, 메모리보호명령, 메모리보호글, 잠깐, 토큰, ssh확인, abortError, ssh인자, 열쇠지문고정, 사용자, 클로드사용자, 클로드로그인뿌리, 클로드잠금뿌리, 클로드작업뿌리, 클로드저장소미러, 클로드노드캐시,
  클로드슬롯수, 클로드슬롯사용자목록, 클로드슬롯잠금뿌리, 클로드슬롯작업뿌리, 클로드슬롯로그인뿌리, 클로드슬롯준비표식,프로젝트, 서버이름, 머신, 머신후보, 코어수, 디스크GB, 슬롯최소여유KB, 시작스크립트, 머신검증,
  상시유지파일, 상시유지최대일, 상시유지초계산, 상시유지판정, 상시유지요약, 상시유지쓰기명령, 상시유지지우기명령, 상시유지읽기명령, 블렌더판, 러스트판 };
