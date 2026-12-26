'use strict';
// 수집 서버 설치(12-03, 12-04 세 번째 검수로 install-all 한 프로세스 · 잠금 · 표시 주인 가르기) — 서버에 붙지 않고 본다: 올릴 파일 고르기,
// 묶음, systemd 단위의 권한 경계(drop-in을 systemd 차례로 합친 실제 값), 서버 준비 스크립트. 준비 스크립트는 이 PC의 bash(Git Bash)로
// 글 전체를 흉내 실행한다: 서버 경로(/srv · /opt · /etc · /var/lib · /run · /tmp/synk-collect-*)는 임시 폴더로 옮기고, root만 할 수 있거나
// 서버에만 있는 명령(systemctl · runuser · flock · systemd-tmpfiles · useradd · chown · curl …)은 흉내 함수로 바꿔 부른 내용을 적는다.
// 받은 도구(codex · grok · muse)는 실제로 돌리지 않고 「누가 돌렸는지」만 적는다(runuser를 거치지 않으면 root). 흉내 runuser는 받은 도구에 넘긴
// HOME이 그 사용자가 만든 자리인지(흉내 mktemp · mkdir · install이 적은 주인), 잠금 fd가 넘어오지 않았는지도 본다.
// 설계: docs/수집서버_24시간_설계.md 6-3 · 6-4 · 7절.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync, spawn } = require('node:child_process');
const { pathToFileURL } = require('node:url');

const REPO = path.resolve(__dirname, '..');
const DIR = path.join(REPO, 'tools', '수집서버');
const UNITS = path.join(DIR, 'systemd');
const 설치 = () => import(pathToFileURL(path.join(DIR, '설치.mjs')).href);
const sha256 = (x) => crypto.createHash('sha256').update(x).digest('hex');
const 임시 = (이름) => fs.mkdtempSync(path.join(os.tmpdir(), `synk-collect-${이름}-`));

const 준비글 = () => fs.readFileSync(path.join(DIR, '서버준비.sh'), 'utf8');
// 함수 하나의 원문을 꺼낸다.
function 함수(name, 글 = 준비글()) {
  const start = 글.indexOf(`\n${name}() {`);
  assert.ok(start >= 0, `${name} 함수가 없다`);
  return 글.slice(start, 글.indexOf('\n}\n', start) + 3);
}
// 원문의 한 자리를 바꾼 사본(시험이 회귀를 넣어 검사 자체를 본다). 바꿀 자리가 없으면 시험도 함께 고칠 때다.
function 바꾼글(a, b, 글 = 준비글()) {
  assert.ok(글.includes(a), `서버준비.sh에 바꿀 자리가 없다: ${a}`);
  return 글.replace(a, b);
}

// 서버 준비 스크립트가 켜고 끄는 단위(이 목록이 바뀌면 시험도 함께 바꾼다).
const 기대 = {
  TIMERS: ['synk-collect-lane@gpt.timer', 'synk-collect-lane@grok.timer', 'synk-collect-lane@docs.timer', 'synk-collect-lane@muse.timer', 'synk-collect-screen.timer', 'synk-collect-push.timer', 'synk-collect-list.timer'],
  PATHS: ['synk-collect-screen.path'],
  SERVICES: ['synk-collect-lane@gpt.service', 'synk-collect-lane@grok.service', 'synk-collect-lane@docs.service', 'synk-collect-lane@muse.service', 'synk-collect-screen.service', 'synk-collect-push.service', 'synk-collect-list.service'],
};
const 깨우개 = [...기대.TIMERS, ...기대.PATHS];

// ---------- bash 찾기(못 찾으면 서버 준비 스크립트 시험은 건너뛰지 않고 실패한다) ----------

const BASH = (() => {
  const 후보 = [process.env.SYNK_TEST_BASH];
  if (process.platform === 'win32') {
    for (const 뿌리 of [process.env.ProgramFiles, process.env.ProgramW6432, process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'Programs')]) {
      if (뿌리) 후보.push(path.join(뿌리, 'Git', 'bin', 'bash.exe'));
    }
  } else 후보.push('/bin/bash', '/usr/bin/bash');
  후보.push('bash');
  for (const b of 후보.filter(Boolean)) {
    const r = spawnSync(b, ['-c', 'printf "%s %s" "$BASH_VERSION" "$(uname -o)"'], { encoding: 'utf8', windowsHide: true, timeout: 30000 });
    if (r.error || r.status !== 0 || !/^[4-9]\./.test(r.stdout)) continue;
    // 윈도에서는 Git Bash(Msys)만 쓴다(WSL bash는 경로가 다르다).
    if (process.platform === 'win32' && !/Msys|Cygwin/.test(r.stdout)) continue;
    return b;
  }
  return null;
})();
const bash있음 = () => assert.ok(BASH, 'bash를 찾지 못했다. Git Bash를 깔거나 SYNK_TEST_BASH에 bash 경로를 준다(서버 준비 스크립트 시험은 건너뛰지 않는다)');
// 이 PC 경로 → bash가 읽는 경로(C:\a\b → /c/a/b).
const 셸경로 = (p) => (process.platform === 'win32' ? p.replace(/^([A-Za-z]):[\\/]/, (_, d) => `/${d.toLowerCase()}/`).replace(/\\/g, '/') : p);

// ---------- 흉내 실행 판 ----------

// bash 흉내 함수. 템플릿 문자열의 끼워 넣기와 겹치지 않게 bash의 ${ 는 @{ 로 적고 끝에서 바꾼다.
const 흉내글 = String.raw`# ---- 시험 흉내: 서버 준비 스크립트 앞에 붙인다(서버에는 가지 않는다) ----
LOG="$SYNK_T/log.txt"
SD="$SYNK_T/sd"
note() { printf '%s\n' "$*" >> "$LOG"; }
# 만든 자리의 주인을 적는다(받은 도구에 넘긴 HOME이 그 사용자 것인지 본다). 한 줄이 「주인 자리」이고 자리는 줄 끝까지라 빈칸이 들어도
# 그대로 읽는다(시험의 주인 적기와 같은 꼴). 같은 자리는 나중 줄이 이긴다.
own() { printf '%s %s\n' "$1" "$2" >> "$SD/owners"; }
owner_of() {
  local a b o=
  if [ -e "$SD/owners" ]; then while read -r a b; do if [ "$b" = "$1" ]; then o=$a; fi; done < "$SD/owners"; fi
  printf '%s' "$o"
}
# 지우기 · 고리 · 옮기기 흉내: $SD/fail-rm-<이름> · fail-ln-<이름> · fail-mv-<이름>이 있으면 그 이름(마지막 자리)으로 하는 일이 실패한다
# (읽기 전용 · 꽉 찬 파일 시스템 흉내). 그 밖에는 실제 명령을 그대로 부른다.
rm() {
  local a
  for a in "$@"; do
    case "$a" in -*) ;; *) if [ -e "$SD/fail-rm-@{a##*/}" ]; then note "RM-FAIL $a"; echo "rm: cannot remove '$a': Read-only file system" >&2; return 1; fi ;; esac
  done
  command rm "$@"
}
ln() { local d=@{!#}; if [ -e "$SD/fail-ln-@{d##*/}" ]; then note "LN-FAIL $d"; return 1; fi; command ln "$@"; }
mv() { local d=@{!#}; if [ -e "$SD/fail-mv-@{d##*/}" ]; then note "MV-FAIL $d"; return 1; fi; command mv "$@"; }
# 잠금 fd(9)와 잠금 명령이 비켜 둔 원래 출력(7 · 8)이 열린 채 넘어왔으면 적는다(받은 도구 · node의 자식이 잠금을 쥔 채 남는 길).
fd_check() {
  local fd
  for fd in 7 8 9; do if { true >&"$fd"; } 2>/dev/null; then note "LOCKFD $1 $fd"; fi; done
  return 0
}
# 준비 도중 서비스 사용자가 수집함 자리를 고리로 바꿔치기하는 흉내(RACE_WHEN이 든 명령이 처음 불릴 때 한 번).
race_hook() {
  if [ -z "@{RACE_LINK:-}" ] || [ -e "$SD/raced" ]; then return 0; fi
  case "$1" in *"$RACE_WHEN"*) ;; *) return 0 ;; esac
  : > "$SD/raced"
  mkdir -p "$(dirname "$RACE_LINK")" "$RACE_TARGET"
  rm -rf "$RACE_LINK"
  ln -s "$RACE_TARGET" "$RACE_LINK"
  note "RACE $RACE_LINK"
}
# root가 권한 · 주인을 바꾸는 대상이 고리면 적는다(고리를 따라가 바꾼다는 뜻).
link_check() {
  local what=$1 a
  shift
  for a in "$@"; do
    case "$a" in -*) continue ;; esac
    if [ -L "$a" ]; then note "LINK-FOLLOW $what $a"; fi
  done
  return 0
}
id() {
  if [ "$#" = 1 ] && [ "$1" = -u ]; then echo 0; return 0; fi
  if [ "$#" = 2 ] && [ "$1" = -u ]; then
    # 1001은 있는 사용자인지 볼 때만 쓰는 기본값이다. 파일 주인과 견주는 시험(GD1)은 $SD/uid-<사용자>를 꼭 적는다:
    # GitHub Actions 러너의 사용자 번호도 1001이라, 기본값에 기대면 그 PC에서만 답이 뒤집힌다(수집 서버 d 검수 C-P2).
    if [ -s "$SD/uid-$2" ]; then cat "$SD/uid-$2"; return 0; fi
    if [ -e "$SD/user-$2" ]; then echo 1001; return 0; fi
    return 1
  fi
  command id "$@"
}
getent() {
  note "getent $*"
  case "$1" in
    group) [ -e "$SD/group-$2" ] ;;
    ahostsv4|ahostsv6) if [ -e "$SD/dns-$1-$2" ]; then cat "$SD/dns-$1-$2"; else return 2; fi ;;
    *) return 2 ;;
  esac
}
groupadd() { note "groupadd $*"; : > "$SD/group-@{!#}"; }
useradd() { note "useradd $*"; : > "$SD/user-@{!#}"; }
chown() { race_hook "chown $*"; link_check chown "$@"; note "chown $*"; }
chmod() { race_hook "chmod $*"; link_check chmod "$@"; note "chmod $*"; command chmod "$@" 2>/dev/null || true; }
install() {
  race_hook "install $*"
  local -a a=() b=()
  local mode= dir=0 x who=@{FAKE_AS:-root}
  while [ "$#" -gt 0 ]; do
    case "$1" in
      -o) who=$2; shift 2 ;;
      -g) shift 2 ;;
      -m) mode=$2; a+=("$1" "$2"); shift 2 ;;
      -d) dir=1; a+=("$1"); b+=("$1"); shift ;;
      *) a+=("$1"); b+=("$1"); shift ;;
    esac
  done
  link_check install "@{a[@]}"
  note "install @{a[*]}"
  if [ "$dir" = 0 ]; then
    x=@{a[@]: -1}
    if [ -e "$SD/fail-install-@{x##*/}" ]; then note "INSTALL-FAIL $x"; echo "install: cannot create '$x': No space left on device" >&2; return 1; fi
    command install "@{a[@]}" || return; own "$who" "$x"; return 0
  fi
  # Git Bash(noacl)의 install -d는 0750 · 0700 같은 좁은 폴더 권한을 붙이지 못해 실패한다: 권한 없이 만들고 권한은 되는 만큼만 붙인다.
  command install "@{b[@]}" || return
  for x in "@{b[@]}"; do
    case "$x" in -*) ;; *) own "$who" "$x"; if [ -n "$mode" ]; then command chmod "$mode" "$x" 2>/dev/null || true; fi ;; esac
  done
  return 0
}
# Git Bash(noacl)의 mkdir -m 0700도 권한을 붙이지 못해 실패한다: 권한 없이 만들고 권한은 되는 만큼만 붙인다.
mkdir() {
  local -a b=()
  local mode= x
  while [ "$#" -gt 0 ]; do
    case "$1" in -m) mode=$2; shift 2 ;; *) b+=("$1"); shift ;; esac
  done
  command mkdir "@{b[@]}" || return
  for x in "@{b[@]}"; do
    case "$x" in -*) ;; *) own "@{FAKE_AS:-root}" "$x"; if [ -n "$mode" ]; then command chmod "$mode" "$x" 2>/dev/null || true; fi ;; esac
  done
  return 0
}
mktemp() {
  local p
  p=$(command mktemp "$@") || return
  own "@{FAKE_AS:-root}" "$p"
  printf '%s\n' "$p"
}
# 흉내 flock: 잠금 파일을 연 fd 9가 있어야 하고, $SD/flock-busy가 있으면 다른 설치 명령이 쥔 것으로 본다. 그 밖에는 실제 잠금처럼
# 프로세스 사이에 하나만 잡는다. 실제 flock이 있으면(리눅스) 그것을 쓰고, 없으면(Git Bash) 쥔 프로세스 번호로 흉내 낸다: 쥔 프로세스가
# 살아 있고 잠금 주인 줄(LOCK)이 남아 있으면 못 잡고, 그 프로세스가 끝나면 풀린다(fd를 닫으면 풀리는 실제 잠금과 같게. 끝난 명령은
# on_exit가 주인 줄을 비우므로 번호가 다른 프로세스에 다시 쓰여도 쥔 것으로 보지 않는다). lock_free처럼 잡아 보고 바로 놓는 확인은
# 쥔 것을 적지 않는다.
flock_held() {
  local h
  h=$(cat "$SD/flock-pid" 2>/dev/null || true)
  [ -n "$h" ] && [ "$h" != "$$" ] && kill -0 "$h" 2>/dev/null && [ -s "@{LOCK:-}" ]
}
flock() {
  note "flock $*"
  if ! { true >&9; } 2>/dev/null; then note "FLOCK-NO-FD"; return 1; fi
  if [ -e "$SD/flock-busy" ]; then return 1; fi
  if type -P flock >/dev/null 2>&1; then command flock "$@"; return; fi
  if flock_held; then return 1; fi
  if [ "@{FUNCNAME[1]:-}" = lock_free ]; then return 0; fi
  command mkdir "$SD/flock-take" 2>/dev/null || return 1
  if flock_held; then command rmdir "$SD/flock-take"; return 1; fi
  printf '%s\n' "$$" > "$SD/flock-pid"
  command rmdir "$SD/flock-take"
}
# 설치가 잠금을 쥔 채 머무는 흉내(HOLD_AT=<자리>): 그 자리에서 $SD/holding을 두고 $SD/release가 생길 때까지 기다린다.
hold_point() {
  if [ "@{HOLD_AT:-}" != "$1" ]; then return 0; fi
  : > "$SD/holding"
  local n=0
  while [ ! -e "$SD/release" ]; do command sleep 0.1; n=$((n + 1)); if [ "$n" -gt 1200 ]; then note "HOLD-TIMEOUT"; return 1; fi; done
}
# 도는 회차 기다림(실제로 기다리지 않는다). HUP_ON_SLEEP이면 연결이 끊긴 것처럼 제 프로세스에 HUP을 보낸다.
sleep() { note "sleep $*"; if [ -n "@{HUP_ON_SLEEP:-}" ]; then kill -HUP $$; fi; }
# systemd-tmpfiles 흉내: d · f 줄만 안다. 자리에 고리나 다른 종류가 있으면 따라가지 않는다(systemd가 O_NOFOLLOW로 여는 것과 같게). 그때
# f 줄은 실패하고 d 줄은 오류만 적고 0으로 끝난다(systemd v255와 같게).
systemd-tmpfiles() {
  local conf=@{!#} kind p mode user group age rc=0
  hold_point tmpfiles || return 1
  race_hook "systemd-tmpfiles $(cat "$conf")"
  note "systemd-tmpfiles $*"
  if [ "@{TMPFILES_RC:-0}" != 0 ]; then return "$TMPFILES_RC"; fi
  while read -r kind p mode user group age; do
    case "$kind" in
      d) if [ -L "$p" ] || { [ -e "$p" ] && [ ! -d "$p" ]; }; then echo "\"$p\" already exists and is not a directory."; else mkdir -p "$p"; own "$user" "$p"; fi ;;
      f) if [ -L "$p" ] || { [ -e "$p" ] && [ ! -f "$p" ]; }; then echo "$p exists and is not a regular file."; rc=73; elif [ ! -e "$p" ]; then : > "$p"; fi ;;
      '#'*|'') ;;
      *) echo "unknown line type $kind"; rc=65 ;;
    esac
  done < "$conf"
  return "$rc"
}
# systemd-run 흉내: 부른 내용을 적는다. FAKE_RUN_LOGIN이면 로그인 단위처럼 그 명령을 돌린다: --uid 사용자로(FAKE_AS) · 빈 환경에
# -p Environment만 주고 · 표준 출력과 오류를 StandardOutput=file: 자리에 쓴다(서버에 남는 로그인 기록을 시험이 읽게).
systemd-run() {
  note "systemd-run $*"
  if [ -z "@{FAKE_RUN_LOGIN:-}" ]; then return 0; fi
  local uid=root out=/dev/null
  local -a envs=()
  while [ "$#" -gt 0 ]; do
    case "$1" in
      --uid=*) uid=@{1#--uid=}; shift ;;
      -p) case "$2" in Environment=*) envs+=("@{2#Environment=}") ;; StandardOutput=file:*) out=@{2#StandardOutput=file:} ;; esac; shift 2 ;;
      -*) shift ;;
      *) break ;;
    esac
  done
  env -i FAKE_AS="$uid" "@{envs[@]}" "$@" >> "$out" 2>&1
}
systemd-analyze() { note "systemd-analyze $*"; return "@{ANALYZE_RC:-0}"; }
journalctl() { return 0; }
curl() {
  note "curl $*"
  local out= prev= a
  for a in "$@"; do if [ "$prev" = -o ]; then out=$a; fi; prev=$a; done
  case " $* " in *" -w "*) printf '000 0.100s ip='; return 7 ;; esac
  if [ "@{CURL_RC:-0}" != 0 ]; then return "$CURL_RC"; fi
  case "@{!#}" in */lookaside/muse/*) cat "$MUSE_SRC" > "$out"; return 0 ;; esac
  printf '\177ELF fake grok %s\n' "@{GROK_BODY:-a}" > "$out"
}
is_tool() { case "$1" in */bin/codex|*/grok|*/grok.new|*/muse) return 0 ;; esac; return 1; }
# timeout_skip <timeout 다음 자리> <명령 전체…>: timeout의 인자(-k 10 · -s TERM 같은 선택지와 시한)를 건너뛴 자리. 받은 도구는 거기 온다.
timeout_skip() {
  local i=$1
  shift
  shift "$i"
  while [ "$#" -gt 0 ]; do
    case "$1" in -k|-s|--kill-after|--signal) i=$((i + 2)); shift 2 ;; -*) i=$((i + 1)); shift ;; *) break ;; esac
  done
  printf '%s' "$((i + 1))"
}
fake_tool() {
  local who=$1
  shift
  note "tool $who $*"
  if [ "@{FAKE_TOOL_RC:-0}" != 0 ]; then echo "fake tool failed" >&2; return "$FAKE_TOOL_RC"; fi
  # codex login status: 넘겨받은 CODEX_HOME의 auth.json을 읽어야 성공한다(FAKE_AUTH_N이면 그 로그인 번호여야 한다). 메일이 든 줄을 낸다.
  if [ "@{1##*/}" = codex ] && [ "@{2:-}" = login ] && [ "@{3:-}" = status ]; then
    if [ ! -s "@{FAKE_CODEX_HOME:-/없음}/auth.json" ]; then echo "Not logged in" >&2; return 1; fi
    if [ -n "@{FAKE_AUTH_N:-}" ] && ! grep -q "\"n\":$FAKE_AUTH_N[,}]" "$FAKE_CODEX_HOME/auth.json"; then echo "Not logged in (다른 로그인)" >&2; return 1; fi
    echo "Logged in using ChatGPT (bake@example.invalid)"
    return 0
  fi
  case "$1 @{2:-}" in
    */muse\ --version) echo "@{FAKE_MUSE_VERSION:-Muse Code 1.4.25-R9361.1}"; return 0 ;;
    */muse\ usage)
      if [ -n "@{FAKE_MUSE_NOLOGIN:-}" ]; then echo "not logged in: run muse login first" >&2; return 1; fi
      printf '%s\n' '{"schemaVersion":1,"allowance":{"tier":"TIER-SECRET","window":{"usedPercent":12.4,"resetsAtMs":1},"weekly":{"usedPercent":34,"resetsAtMs":2},"asOfMs":3,"source":"mint"},"reason":null,"hint":null}'
      return 0 ;;
  esac
  echo "fake-tool 9.9.9"
}
timeout() {
  local -a c=("$@")
  local i
  i=$(timeout_skip 0 "$@")
  if is_tool "@{c[$i]:-}"; then fake_tool "@{FAKE_AS:-root}" "@{c[@]:$i}"; return; fi
  command timeout "$@"
}
runuser() {
  if [ "$1" != -u ]; then echo "runuser 흉내: -u가 먼저다" >&2; return 99; fi
  local who=$2
  shift 2
  if [ "$1" = -- ]; then shift; fi
  fd_check "runuser $who $1"
  note "runuser $who $*"
  local -a c=("$@")
  local i=0 kv o ch=
  if [ "@{c[0]}" = env ]; then
    i=1
    while [ "$i" -lt "@{#c[@]}" ]; do
      case "@{c[$i]}" in -i|*=*) i=$((i + 1)) ;; *) break ;; esac
    done
  fi
  if [ "@{c[$i]:-}" = timeout ]; then i=$(timeout_skip "$((i + 1))" "$@"); fi
  if is_tool "@{c[$i]:-}"; then
    # 받은 도구에 넘긴 HOME · CODEX_HOME · XDG_CONFIG_HOME은 그 도구를 돌리는 사용자가 만든 자리여야 한다(root가 만든 자리면 도구가 쓰지 못하거나 root 자리를 쓴다).
    for kv in "@{c[@]:1:$i}"; do
      case "$kv" in
        HOME=*|CODEX_HOME=*|XDG_CONFIG_HOME=*)
          o=$(owner_of "@{kv#*=}")
          if [ "$o" != "$who" ]; then note "HOME-OWNER $who @{kv%%=*} 주인=@{o:-모름}"; echo "HOME-OWNER @{kv%%=*}" >&2; return 1; fi ;;
      esac
      case "$kv" in CODEX_HOME=*) ch=@{kv#*=} ;; esac
    done
    FAKE_CODEX_HOME=$ch fake_tool "$who" "@{c[@]:$i}"; return
  fi
  FAKE_AS=$who "$@"
}
# 단위 상태: $SD/<단위>.<속성>에 한 줄에 하나씩 적고, 읽을 때마다 앞줄을 쓴다(마지막 줄은 남는다). 없으면 loaded · inactive이고,
# UnitFileState는 단위가 없으면(LoadState not-found) 빈 값, $SD/enabled-<단위>가 있으면 enabled, 아니면 disabled다.
sd_get() {
  local f="$SD/$1.$2"
  if [ ! -e "$f" ]; then
    case "$2" in
      LoadState) echo loaded ;;
      ActiveState) echo inactive ;;
      UnitFileState)
        if [ -e "$SD/$1.LoadState" ] && [ "$(head -1 "$SD/$1.LoadState")" = not-found ]; then echo
        elif [ -e "$SD/enabled-$1" ]; then echo enabled
        else echo disabled; fi ;;
      *) echo ;;
    esac
    return 0
  fi
  local -a L
  mapfile -t L < "$f"
  printf '%s\n' "@{L[0]}"
  if [ "@{#L[@]}" -gt 1 ]; then printf '%s\n' "@{L[@]:1}" > "$f"; fi
}
systemctl() {
  note "systemctl $*"
  local verb=$1 u prop= now=0
  shift
  case "$verb" in
    # 손잡이: fail-show-<단위>(모든 속성) · fail-show-<단위>.<속성>(그 속성만)이면 읽기가 실패한다.
    show)
      for u in "$@"; do case "$u" in --property=*) prop=@{u#--property=} ;; esac; done
      u=@{!#}
      if [ -e "$SD/fail-show-$u" ] || [ -e "$SD/fail-show-$u.$prop" ]; then return 1; fi
      sd_get "$u" "$prop" ;;
    # 손잡이: fail-stop-<단위>(멈추지 못함) · stuck-<단위>(0을 내지만 그대로 돎) · stop-failed-<단위>(멈춘 뒤 failed로 남음).
    stop)
      for u in "$@"; do
        case "$u" in -*|*'*'*) continue ;; esac
        if [ -e "$SD/fail-stop-$u" ]; then return 1; fi
        if [ -e "$SD/stop-failed-$u" ]; then echo failed > "$SD/$u.ActiveState"
        elif [ ! -e "$SD/stuck-$u" ]; then echo inactive > "$SD/$u.ActiveState"; fi
      done ;;
    # 손잡이: fail-start-<단위>(켜지 못함) · start-inactive-<단위>(0을 내지만 곧 inactive로 끝남).
    start)
      for u in "$@"; do
        if [ -e "$SD/fail-start-$u" ]; then note "START-FAIL $u"; return 1; fi
        # 켜는 사이에 사람이 끈다(끄기는 잠금 없이 돈다): 처음 켜는 단위 앞에서 한 번 끄기를 부른다.
        if [ -n "@{DISABLE_ON_START:-}" ] && [ ! -e "$SD/raced-disable" ]; then : > "$SD/raced-disable"; note "RACE-DISABLE"; disable_all > /dev/null; fi
        # 켜는 순간의 표시: off · off.install 가운데 하나라도 있으면 서비스는 돌지 않는다(ConditionPathExists=!…).
        note "MARKS $u off=$(if [ -e "$ETC/off" ]; then echo 1; else echo 0; fi) install=$(if [ -e "$ETC/off.install" ]; then echo 1; else echo 0; fi)"
        note "STARTED $u"
        if [ -e "$SD/start-inactive-$u" ]; then echo inactive > "$SD/$u.ActiveState"; else echo active > "$SD/$u.ActiveState"; fi
      done ;;
    is-enabled)
      if [ "$1" = --quiet ]; then shift; fi
      [ -e "$SD/enabled-$1" ] ;;
    # 손잡이: fail-enable(켜기 등록 실패) · fail-disable-<단위>(끄기 등록 실패). disable --now는 stuck-<단위>면 멈추지 못한다.
    enable|disable)
      if [ "$verb" = enable ] && [ -e "$SD/fail-enable" ]; then return 1; fi
      for u in "$@"; do if [ "$u" = --now ]; then now=1; fi; done
      for u in "$@"; do
        case "$u" in -*) continue ;; esac
        if [ "$verb" = enable ]; then : > "$SD/enabled-$u"; note "ENABLED $u"; else
          if [ -e "$SD/fail-disable-$u" ]; then note "DISABLE-FAIL $u"; return 1; fi
          rm -f "$SD/enabled-$u"; note "DISABLED $u"
          if [ "$now" = 1 ] && [ ! -e "$SD/stuck-$u" ]; then echo inactive > "$SD/$u.ActiveState"; fi
        fi
      done ;;
    # 새 단위 파일을 읽었다: 첫 설치에서 없던 단위가 생긴다.
    daemon-reload) rm -f "$SD"/*.LoadState ;;
    *) return 0 ;;
  esac
}
# ---- 여기부터 서버 준비 스크립트(서버 경로만 시험 폴더로 옮김) ----
`.replaceAll('@{', '${');

// 서버 경로를 시험 폴더(t) 아래로 옮기고, 도는 회차 기다림 한도를 10초로 줄인다(sleep은 흉내라 쉬지 않고, 끝나지 않는 회차만 10초를 채운다).
// /tmp/synk-collect를 맨 먼저 옮긴다(시험 폴더 이름이 /tmp/synk-collect-…인 리눅스에서 겹쳐 옮기지 않게).
function 자리옮김(글, t) {
  for (const 앞 of ['/tmp/synk-collect', '/srv/synk-collect', '/opt/synk-collect', '/opt/synk-argon-77yuhbs', '/etc/synk-collect', '/etc/systemd/system', '/etc/tmpfiles.d', '/var/lib/', '/run/synk-collect-login', '/run/synk-collect-install']) {
    글 = 글.split(앞).join(t + 앞);
  }
  return 글.replace(/^WAIT_DEFAULT=\d+$/m, 'WAIT_DEFAULT=10');
}

/**
 * 흉내 실행 판. 설치된 서버(기본): 사용자 · 묶음 그룹 · 줄 사용자 홈이 있고 타이머 · 경로가 켜져(enable) 돌고 있다. 첫설치: 단위가 아직 없다.
 * run(인자, 환경) → { code, out, err, log(이번에 적힌 줄) }.
 */
function 셸판({ 글 = 준비글(), 첫설치 = false } = {}) {
  bash있음();
  const T = 임시('sh');
  const t = 셸경로(T);
  const p = (...xs) => path.join(T, ...xs.flatMap((x) => x.split('/')));
  for (const d of ['sd', 'tmp', 'etc/systemd/system', 'opt/synk-argon-77yuhbs/bin', 'outside']) fs.mkdirSync(p(d), { recursive: true });
  // 05:00 조사가 둔 node 자리: 이 PC의 node로 넘긴다(윈도에서는 경로를 윈도 꼴로 바꿔 넘긴다). 잠금 fd가 넘어오면 적는다.
  const node = 셸경로(process.execPath);
  const 잠금fd = 'for fd in 7 8 9; do if { true >&"$fd"; } 2>/dev/null; then printf \'LOCKFD node %s\\n\' "$fd" >> "$SYNK_T/log.txt"; fi; done\n';
  fs.writeFileSync(p('opt/synk-argon-77yuhbs/bin/node'), '#!/usr/bin/env bash\n' + 잠금fd + (process.platform === 'win32'
    ? 'args=()\nfor a in "$@"; do case "$a" in /*) args+=("$(cygpath -w "$a")") ;; *) args+=("$a") ;; esac; done\nMSYS2_ARG_CONV_EXCL=\'*\' exec \'' + node + '\' "${args[@]}"\n'
    : 'exec \'' + node + '\' "$@"\n'), { mode: 0o755 });
  const sd = (이름, 내용 = '') => fs.writeFileSync(p('sd', 이름), 내용);
  // 주인 기록은 셸의 own과 같은 꼴(「주인 자리」, 자리는 줄 끝까지)이다.
  const 주인 = (rel, 누구) => fs.appendFileSync(p('sd', 'owners'), `${누구} ${t}/${rel}\n`);
  sd('user-synk-argon-ultra');
  if (첫설치) {
    for (const u of 깨우개) sd(`${u}.LoadState`, 'not-found\n');
  } else {
    // 설치된 서버: 앞선 준비(prepare)가 만든 설정 · 프로그램 폴더와 줄 사용자 홈이 있다.
    for (const d of ['etc/synk-collect', 'opt/synk-collect', 'var/lib/synk-collect-gpt', 'var/lib/synk-collect-grok', 'var/lib/synk-collect-muse']) fs.mkdirSync(p(d), { recursive: true });
    주인('var/lib/synk-collect-gpt', 'synk-collect-gpt');
    주인('var/lib/synk-collect-grok', 'synk-collect-grok');
    주인('var/lib/synk-collect-muse', 'synk-collect-muse');
    for (const u of ['synk-collect', 'synk-collect-gpt', 'synk-collect-grok', 'synk-collect-muse']) sd(`user-${u}`);
    sd('group-synk-collect-lanes');
    for (const u of 깨우개) { sd(`enabled-${u}`); sd(`${u}.ActiveState`, 'active\n'); }
  }
  fs.writeFileSync(p('harness.sh'), 흉내글 + 자리옮김(글, t));
  const env = (더) => ({ ...process.env, MSYS: 'winsymlinks:nativestrict', SYNK_T: t, ...더 });
  const log = () => (fs.existsSync(p('log.txt')) ? fs.readFileSync(p('log.txt'), 'utf8').split('\n').filter(Boolean) : []);
  const run = (args = [], 더 = {}) => {
    const 앞 = log().length;
    const r = spawnSync(BASH, [셸경로(p('harness.sh')), ...args], { encoding: 'utf8', windowsHide: true, timeout: 600000, env: env(더) });
    if (r.error) throw r.error;
    return { code: r.status, out: r.stdout, err: r.stderr, log: log().slice(앞) };
  };
  // PC가 /tmp에 올리는 사본(서버준비.sh keep_upload의 꼴): 시험 폴더의 tmp/synk-collect-<종류>-<hex>.<확장자>.
  const 올림 = (내용, 종류, 확장자) => {
    const 이름 = `synk-collect-${종류}-${crypto.randomBytes(6).toString('hex')}.${확장자}`;
    fs.writeFileSync(p('tmp', 이름), 내용);
    return `${t}/tmp/${이름}`;
  };
  return {
    T, t, p, sd, log, run, 올림,
    셸경로: (x) => 셸경로(x),
    // install-all 한 번(PC의 --실행과 같은 인자): 묶음과 설정을 올리고 부른다.
    설치하기(묶음, { 설정 = null, 켜기 = false, 더 = {}, sha = sha256(묶음) } = {}) {
      const 묶음자리 = 올림(묶음, 'bundle', 'json');
      const 설정자리 = 설정 == null ? '-' : 올림(설정, 'config', 'json');
      return run(['install-all', 묶음자리, sha, 설정자리, ...(켜기 ? ['enable'] : [])], 더);
    },
    // 따로 띄운다(끝나기를 기다리지 않는다, 겹쳐 도는 명령을 보는 데 쓴다). 끝() → { code, out, err }.
    띄움(args = [], 더 = {}) {
      const c = spawn(BASH, [셸경로(p('harness.sh')), ...args], { windowsHide: true, env: env(더) });
      let out = '', err = '';
      c.stdout.setEncoding('utf8').on('data', (x) => { out += x; });
      c.stderr.setEncoding('utf8').on('data', (x) => { err += x; });
      const 끝남 = new Promise((res, rej) => { c.on('error', rej); c.on('close', (code) => res({ code, out, err })); });
      return { 끝: () => 끝남, 죽임: () => c.kill(), 도나: () => c.exitCode === null && c.signalCode === null };
    },
    // 연결이 끊긴 채 돌린다: 표준 출력 · 오류가 읽는 쪽이 이미 닫힌 파이프다(ssh가 끊긴 서버와 같게).
    끊긴채(args = [], 더 = {}) {
      const 앞 = log().length;
      const 글 = '{ command sleep 1; ( trap \'\' PIPE; printf x ) 2>/dev/null || : > "$SYNK_T/cut-closed"; "$BASH" "$@"; printf "%s" "$?" > "$SYNK_T/cut-rc"; } 2>&1 | true';
      const r = spawnSync(BASH, ['-c', 글, '_', 셸경로(p('harness.sh')), ...args], { encoding: 'utf8', windowsHide: true, timeout: 600000, env: env(더) });
      if (r.error) throw r.error;
      return { code: Number(fs.readFileSync(p('cut-rc'), 'utf8')), 닫힘: fs.existsSync(p('cut-closed')), log: log().slice(앞) };
    },
    // 준비용 짧은 bash(흉내 함수 없이).
    셸(code, args = []) {
      const r = spawnSync(BASH, ['-c', code, '_', ...args], { encoding: 'utf8', windowsHide: true, timeout: 60000, env: env({}) });
      assert.equal(r.status, 0, r.stderr);
      return r.stdout;
    },
    있나: (rel) => { try { fs.lstatSync(p(rel)); return true; } catch { return false; } },
    글: (rel) => fs.readFileSync(p(rel), 'utf8'),
    고리: (rel) => path.basename(fs.realpathSync(p(rel))),
    상태: (u) => (fs.existsSync(p('sd', `${u}.ActiveState`)) ? fs.readFileSync(p('sd', `${u}.ActiveState`), 'utf8').split('\n')[0] : 'inactive'),
    마지막: () => (fs.existsSync(p('etc/synk-collect/install.last')) ? fs.readFileSync(p('etc/synk-collect/install.last'), 'utf8').trim() : ''),
    올린것남음: () => fs.readdirSync(p('tmp')).filter((f) => /^synk-collect-(bundle|config|codex)-/.test(f)),
    샌것: () => log().filter((l) => /^(LOCKFD|HOME-OWNER|FLOCK-NO-FD)/.test(l)),
    done: () => fs.rmSync(T, { recursive: true, force: true }),
  };
}

// 받은 도구 흉내 파일: 직접 실행되면(runuser를 거치지 않으면) root로 돌았다고 적는다. login이면 기기 로그인처럼 색 글자 · CR이 섞인
// 주소와 코드 줄, 계정 메일 줄, tier 줄을 낸다(서버에 남는 로그인 기록이 거른 것인지 본다).
const 가짜도구 = (판, 이름, 판번호) => '#!/bin/sh\nprintf \'tool %s %s %s\\n\' "${FAKE_AS:-root}" "$0" "$*" >> \'' + 판.t + '/log.txt\'\n'
  + 'if [ "$1" = login ]; then\n'
  + '  printf \'\\033[1mOpen https://example.invalid/device and enter code ABCD-EFGH\\033[0m\\r\\n\'\n'
  + '  printf \'\\033]0;title\\007Signed in as person@example.invalid\\r\\n\'\n'
  + '  printf \'Tier: TIER-SECRET\\n\\nWaiting for approval\\n\'\n'
  + '  exit 0\n'
  + 'fi\n'
  + 'echo \'' + 이름 + ' ' + 판번호 + '\'\n';

// npm codex 꾸러미 흉내(package/vendor/x86_64-unknown-linux-musl/{bin/codex, codex-path, codex-resources/bwrap}).
function 코덱스꾸러미(판, 판번호) {
  const 뿌리 = 판.p(`pkg-${판번호}`);
  const b = path.join(뿌리, 'package', 'vendor', 'x86_64-unknown-linux-musl');
  for (const d of ['bin', 'codex-path', 'codex-resources']) fs.mkdirSync(path.join(b, d), { recursive: true });
  fs.writeFileSync(path.join(b, 'bin', 'codex'), 가짜도구(판, 'codex-cli', 판번호), { mode: 0o755 });
  fs.writeFileSync(path.join(b, 'codex-path', 'rg'), '');
  fs.writeFileSync(path.join(b, 'codex-resources', 'bwrap'), '');
  const file = 판.p(`codex-${판번호}.tgz`);
  판.셸('tar -czf "$1" -C "$2" package', [셸경로(file), 셸경로(뿌리)]);
  const integrity = 'sha512-' + crypto.createHash('sha512').update(fs.readFileSync(file)).digest('base64');
  return { file, integrity, version: 판번호, 폴더: `codex-${판번호}-${sha256(integrity).slice(0, 12)}` };
}
// install-codex 한 번(PC의 --도구 codex와 같은 인자).
const 코덱스넣기 = (판, k, 더 = {}) => 판.run(['install-codex', 판.올림(fs.readFileSync(k.file), 'codex', 'tgz'), k.integrity, k.version], 더);
// GPT 로그인 넣기 앞의 준비: codex를 깔고 node를 둔다(설치된 서버에서 prepare가 두는 것).
function 로그인준비(판) {
  const A = 코덱스꾸러미(판, '1.0.0');
  const r = 코덱스넣기(판, A);
  assert.equal(r.code, 0, r.err);
  fs.mkdirSync(판.p('opt/synk-collect/bin'), { recursive: true });
  fs.copyFileSync(판.p('opt/synk-argon-77yuhbs/bin/node'), 판.p('opt/synk-collect/bin/node'));
}
const 로그인 = (n) => Buffer.from(JSON.stringify({ OPENAI_API_KEY: null, tokens: { refresh_token: 'r'.repeat(60), id_token: 'h.p.s', n }, pad: 'x'.repeat(80) }));

// muse: 매니페스트가 주는 받을 주소(서버는 이 접두로 시작하는 https만 받는다)와, 흉내 curl이 내려 줄 실행 파일(직접 돌리면 root로 돌았다고 적는다).
const 뮤즈주소 = (판번호 = '1.4.25-R9361.1', 파일 = 'muse-x86-linux') => `https://lookaside.facebook.com/lookaside/muse/download/?channel=muse&version=${판번호}&file=${파일}`;
function 뮤즈파일(판, 판번호) {
  const 글 = 가짜도구(판, 'Muse Code', 판번호);
  const sha = sha256(Buffer.from(글));
  const file = 판.p(`muse-src-${판번호}`);
  fs.writeFileSync(file, 글, { mode: 0o755 });
  return { file, src: 셸경로(file), size: Buffer.byteLength(글), sha, version: 판번호, 폴더: `muse-${판번호}-${sha.slice(0, 12)}` };
}
// install-muse 한 번(PC의 --도구 muse와 같은 인자). 고칠 값만 바꿔 넘긴다.
const 뮤즈넣기 = (판, m, { 주소 = 뮤즈주소(m.version), size = m.size, sha = m.sha, version = m.version, 더 = {} } = {}) =>
  판.run(['install-muse', 주소, String(size), sha, version], { MUSE_SRC: m.src, ...더 });
const 받던자리 = (판) => fs.readdirSync(판.p('opt/synk-collect')).filter((x) => x.startsWith('.muse-stage'));

// systemd 단위만 실은 작은 코드 묶음(다른 코드가 고쳐지는 중이어도 설치 시험은 흔들리지 않게). 이름표(commit)마다 한 번 만들어 쓴다
// (이름표가 다르면 sha256이 다른 새 판이다).
const 단위묶음글 = new Map();
async function 단위묶음(이름표 = 'test') {
  if (단위묶음글.has(이름표)) return 단위묶음글.get(이름표);
  const { buildBundle } = await 설치();
  const 단위파일 = [];
  (function 모음(d) { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const f = path.join(d, e.name); if (e.isDirectory()) 모음(f); else 단위파일.push(path.relative(REPO, f).split(path.sep).join('/')); } })(UNITS);
  단위묶음글.set(이름표, buildBundle(단위파일.sort(), REPO, 이름표));
  return 단위묶음글.get(이름표);
}

// ---------- systemd 단위: drop-in을 systemd 차례로 합친 실제 값 ----------

const 줄들 = ['gpt', 'grok', 'docs', 'muse'];
const 줄사용자 = { gpt: 'synk-collect-gpt', grok: 'synk-collect-grok', docs: 'synk-argon-ultra', muse: 'synk-collect-muse' };
const 줄홈 = { gpt: '/var/lib/synk-collect-gpt', grok: '/var/lib/synk-collect-grok', docs: '/var/lib/synk-argon-77yuhbs', muse: '/var/lib/synk-collect-muse' };
// 줄 코드가 받은 도구를 찾는 자리(drop-in의 Environment).
const 줄도구 = { gpt: 'CODEX_BIN=/opt/synk-collect/codex/bin/codex', grok: 'GROK_BIN=/opt/synk-collect/grok/grok', muse: 'MUSE_BIN=/opt/synk-collect/muse/muse' };
// META_API_KEY가 있으면 muse가 구독 로그인보다 먼저 쓴다(유료 API로 넘어감).
const 키지움 = ['OPENAI_API_KEY', 'CODEX_API_KEY', 'XAI_API_KEY', 'GROK_API_KEY', 'GEMINI_API_KEY', 'GOOGLE_API_KEY', 'ANTHROPIC_API_KEY', 'META_API_KEY'];
const 줄키지움 = [...키지움, 'GOOGLE_APPLICATION_CREDENTIALS', 'SYNK_ALLOW_PAID_API'];

// 단위 이름 → { 앞(@ 앞, 없으면 종류 앞), 인스턴스(@ 뒤. 틀이면 빈 글, @가 없으면 undefined), 종류 }.
const 단위이름 = (n) => { const m = /^([^@]+?)(?:@([^.]*))?\.([a-z]+)$/.exec(n); return m ? { 앞: m[1], 인스턴스: m[2], 종류: m[3] } : null; };

/**
 * 단위 하나의 drop-in 폴더를 systemd가 찾는 차례대로 늘어놓는다(v255 src/shared/dropin.c unit_file_find_dirs를 그대로 옮김): 이름 그대로 →
 * (인스턴스면) 틀에 대해 같은 일 → 대시 앞 토막 이름(인스턴스면 「토막-@인스턴스」, 틀이나 보통 이름이면 「토막-」)에 대해 같은 일 →
 * 끝에 종류 전체(service.d). 토막은 「a-b-c」 → 「a-b-」이고, 끝이 대시면 한 번만 잘라 「a-b-」 → 「a-」다. 그래서 줄 인스턴스에는
 * synk-collect-lane@.service.d 다음에 틀에서 나온 synk-collect-.service.d · synk-.service.d가 붙는다. 같은 이름의 .conf는 앞 폴더 것만 쓴다.
 */
function 덧폴더(이름) {
  const 폴더 = [];
  const 찾기 = (n) => {
    폴더.push(`${n}.d`);
    const u = 단위이름(n);
    if (!u) return;
    if (u.인스턴스) 찾기(`${u.앞}@.${u.종류}`);
    let p = u.앞, 잘림 = false, 토막 = null;
    for (;;) {
      const i = p.lastIndexOf('-');
      if (i <= 0) break;
      if (i + 1 < p.length || 잘림) { 토막 = p.slice(0, i + 1); break; }
      p = p.slice(0, i); 잘림 = true;
    }
    if (토막) 찾기(u.인스턴스 ? `${토막}@${u.인스턴스}.${u.종류}` : `${토막}.${u.종류}`);
  };
  찾기(이름);
  const u = 단위이름(이름);
  if (u) 폴더.push(`${u.종류}.d`);
  return [...new Set(폴더)];
}

// Environment= · UnsetEnvironment= 값 하나를 낱말로(빈칸으로 가르고 홑 · 겹따옴표로 묶은 것은 한 낱말, systemd extract_first_word와 같게).
function 환경낱말(v) {
  const 낱 = [];
  let 지금 = null, 따옴 = null;
  for (let i = 0; i < v.length; i++) {
    const c = v[i];
    if (따옴) {
      if (c === 따옴) 따옴 = null;
      else if (c === '\\' && 따옴 === '"' && i + 1 < v.length) 지금 += v[++i];
      else 지금 += c;
      continue;
    }
    if (/\s/.test(c)) { if (지금 !== null) { 낱.push(지금); 지금 = null; } continue; }
    if (지금 === null) 지금 = '';
    if (c === '"' || c === "'") 따옴 = c;
    else if (c === '\\' && i + 1 < v.length) 지금 += v[++i];
    else 지금 += c;
  }
  if (지금 !== null) 낱.push(지금);
  return 낱;
}

/**
 * 단위 이름 → systemd가 실제로 쓰는 값 { 칸: { Unit|Service|Timer|Path|Install: { 키: [값…] } }, 조건: [{ k, v }], 환경: Map }.
 * 본 파일(이름 그대로, 없으면 틀) 뒤에 drop-in을 systemd처럼 읽는다: 덧폴더의 모든 .conf를 모아 같은 이름은 앞 폴더 것만 남기고 파일
 * 이름순으로 읽는다. 파일마다 칸 제목부터 다시 읽고(칸 밖의 줄은 버린다), 주석 줄은 버리며, 짝 없는 \ 로 끝난 줄은 빈칸 하나를 두고
 * 다음 줄과 잇는다(사이의 주석 줄은 건너뛴다). %i를 푼다. 칸의 키마다 빈 값은 그 목록을 비운다. 조건은 [Unit]의 Condition…=를 차례로
 * 모으고 빈 값 하나가 모든 조건을 비운다. 환경은 [Service] Environment=를 변수마다 마지막 값으로 합친 뒤 UnsetEnvironment=(이름이나
 * 「이름=값」)를 뺀 것이다.
 */
function 단위읽개(dir) {
  const 읽기 = (rel) => fs.readFileSync(path.join(dir, ...rel.split('/')), 'utf8');
  return (이름) => {
    const m = /^([^@]+)@([^.]*)\.(service|timer|path)$/.exec(이름);
    const 틀 = m ? `${m[1]}@.${m[3]}` : 이름;
    const 본 = fs.existsSync(path.join(dir, 이름)) ? 이름 : m && fs.existsSync(path.join(dir, 틀)) ? 틀 : null;
    if (!본) return null;
    const 고른것 = new Map();
    for (const d of 덧폴더(이름)) {
      const 곳 = path.join(dir, d);
      if (!fs.existsSync(곳)) continue;
      for (const f of fs.readdirSync(곳).filter((x) => x.endsWith('.conf'))) if (!고른것.has(f)) 고른것.set(f, `${d}/${f}`);
    }
    const 칸 = {}, 조건 = [];
    for (const 글 of [읽기(본), ...[...고른것.keys()].sort().map((f) => 읽기(고른것.get(f)))]) {
      let 지금 = null, 이음 = null;
      for (const 원줄 of 글.split(/\r?\n/)) {
        if (/^\s*[#;]/.test(원줄)) continue;
        const 줄 = 이음 === null ? 원줄 : 이음 + 원줄;
        if (/(?:^|[^\\])(?:\\\\)*\\$/.test(줄)) { 이음 = 줄.slice(0, -1) + ' '; continue; }
        이음 = null;
        const l = 줄.trim();
        if (!l) continue;
        if (l.startsWith('[')) { 지금 = l.endsWith(']') ? l.slice(1, -1) : null; continue; }
        if (!지금 || !l.includes('=')) continue;
        const k = l.slice(0, l.indexOf('=')).trim();
        const v = l.slice(l.indexOf('=') + 1).trim().replaceAll('%i', m ? m[2] : '');
        const 값 = (칸[지금] ||= {});
        if (v === '') 값[k] = []; else (값[k] ||= []).push(v);
        if (지금 === 'Unit' && k.startsWith('Condition')) { if (v === '') 조건.length = 0; else 조건.push({ k, v }); }
      }
    }
    const 서 = 칸.Service || {};
    const 환경 = new Map();
    for (const w of (서.Environment || []).flatMap(환경낱말)) { const i = w.indexOf('='); if (i > 0) 환경.set(w.slice(0, i), w.slice(i + 1)); }
    for (const w of (서.UnsetEnvironment || []).flatMap(환경낱말)) {
      const i = w.indexOf('=');
      if (i < 0) 환경.delete(w);
      else if (환경.get(w.slice(0, i)) === w.slice(i + 1)) 환경.delete(w.slice(0, i));
    }
    return { 칸, 조건, 환경 };
  };
}
const 낱낱 = (vals = []) => vals.join(' ').split(/\s+/).filter(Boolean);
const 경로들 = (vals) => 낱낱(vals).map((x) => x.replace(/^[-+]+/, ''));
const 덮나 = (위, x) => 위 === '/' || x === 위 || x.startsWith(위.replace(/\/+$/, '') + '/');
const 배열 = (글, 이름) => { const m = new RegExp(`^${이름}=\\(([^)]*)\\)$`, 'm').exec(글); return m ? m[1].trim().split(/\s+/) : null; };

/** 단위와 준비 스크립트의 목록을 함께 보고 걸린 것을 글로 돌려준다(없으면 빈 배열). 시험은 일부러 망가뜨린 사본으로 이 검사 자체도 본다. */
function 단위문제(dir, 글) {
  const 유효 = 단위읽개(dir);
  const 문제 = [];
  for (const 이름 of ['TIMERS', 'PATHS', 'SERVICES']) {
    const 값 = 배열(글, 이름);
    if (JSON.stringify(값) !== JSON.stringify(기대[이름])) 문제.push(`서버준비.sh ${이름}가 기대와 다르다: ${값}`);
  }
  const 서비스 = [...new Set([...기대.SERVICES, ...fs.readdirSync(dir).filter((f) => f.endsWith('.service') && !f.includes('@'))])];
  for (const s of 서비스) {
    const u = 유효(s);
    if (!u) { 문제.push(`${s} 단위 파일이 없다`); continue; }
    const 서 = u.칸.Service || {};
    // 표시 조건은 [Unit]에서 마지막으로 비운 뒤에 남은 조건 목록에 있어야 한다.
    for (const 표시 of ['!/etc/synk-collect/off', '!/etc/synk-collect/off.install']) {
      if (!u.조건.some((c) => c.k === 'ConditionPathExists' && c.v === 표시)) 문제.push(`${s}: ${표시} 조건이 없다`);
    }
    const 자격 = Object.keys(서).filter((k) => /Credential/.test(k)).flatMap((k) => 서[k].map((v) => `${k}=${v}`));
    if (s === 'synk-collect-push.service') {
      if (JSON.stringify(자격) !== JSON.stringify(['LoadCredential=push-token:/etc/synk-collect/push.token'])) 문제.push(`${s}: 판 올리기 자격이 다르다 ${자격}`);
    } else {
      if (자격.length) 문제.push(`${s}: 판 올리기 자격을 받는다 ${자격}`);
      if (!경로들(서.InaccessiblePaths).some((x) => 덮나(x, '/etc/synk-collect/push.token'))) 문제.push(`${s}: 판 올리기 토큰이 막혀 있지 않다`);
    }
    const 지움 = 낱낱(서.UnsetEnvironment);
    for (const k of s.startsWith('synk-collect-lane@') ? 줄키지움 : 키지움) if (!지움.includes(k)) 문제.push(`${s}: ${k}를 지우지 않는다`);
    const 사용자 = (서.User || []).at(-1);
    if (!사용자 || 사용자 === 'root' || 사용자 === '0') 문제.push(`${s}: 실행 사용자가 없다(root로 돈다)`);
  }
  const 화면 = 유효('synk-collect-screen.service');
  if (화면 && !경로들(화면.칸.Service?.InaccessiblePaths).includes('/run/credentials')) 문제.push('synk-collect-screen.service: /run/credentials가 막혀 있지 않다');
  // 선별 · 올리기 · 목록 보기는 줄 HOME(로그인 자리)을 하나도 보지 못한다.
  for (const s of ['synk-collect-screen.service', 'synk-collect-push.service', 'synk-collect-list.service']) {
    const u = 유효(s);
    if (!u) continue;
    for (const 줄 of 줄들) if (!경로들(u.칸.Service?.InaccessiblePaths).some((x) => 덮나(x, 줄홈[줄]))) 문제.push(`${s}: ${줄} HOME이 막혀 있지 않다`);
  }
  for (const 줄 of 줄들) {
    const s = `synk-collect-lane@${줄}.service`;
    const u = 유효(s);
    if (!u) continue;
    const 서 = u.칸.Service || {};
    if ((서.User || []).at(-1) !== 줄사용자[줄]) 문제.push(`${s}: 실행 사용자가 ${줄사용자[줄]}가 아니다`);
    // 도구 자리는 변수마다 마지막 값(지운 변수는 없음)으로 본다.
    if (줄도구[줄]) {
      const [키, 값] = [줄도구[줄].slice(0, 줄도구[줄].indexOf('=')), 줄도구[줄].slice(줄도구[줄].indexOf('=') + 1)];
      if (u.환경.get(키) !== 값) 문제.push(`${s}: ${줄도구[줄]}가 없다`);
    }
    const 쓰기 = 경로들(서.ReadWritePaths);
    const 막음 = 경로들(서.InaccessiblePaths);
    if (!쓰기.some((x) => 덮나(x, `/srv/synk-collect/inbox/${줄}`))) 문제.push(`${s}: 제 편지함을 쓰지 못한다`);
    for (const 남 of 줄들.filter((x) => x !== 줄)) {
      if (쓰기.some((x) => 덮나(x, `/srv/synk-collect/inbox/${남}`))) 문제.push(`${줄}가 ${남} 편지함을 쓴다`);
      if (쓰기.some((x) => 덮나(x, 줄홈[남]))) 문제.push(`${줄}가 ${남} HOME을 쓴다`);
      if (!막음.some((x) => 덮나(x, 줄홈[남]))) 문제.push(`${줄}에서 ${남} HOME이 막혀 있지 않다`);
    }
  }
  const 깨움 = new Set();
  for (const 이름 of 깨우개) {
    const u = 유효(이름);
    if (!u) { 문제.push(`${이름} 단위 파일이 없다`); continue; }
    const 대상 = (u.칸[이름.endsWith('.timer') ? 'Timer' : 'Path']?.Unit || []).at(-1);
    const 기대대상 = 이름.replace(/\.(timer|path)$/, '.service');
    if (대상 !== 기대대상) 문제.push(`${이름}이 ${대상}을 깨운다(기대 ${기대대상})`);
    if (!(u.칸.Install?.WantedBy || []).length) 문제.push(`${이름}: [Install] WantedBy가 없다`);
    깨움.add(대상);
  }
  for (const s of 기대.SERVICES) if (!깨움.has(s)) 문제.push(`${s}를 깨우는 타이머 · 경로가 없다`);
  const 본다 = [...(유효('synk-collect-screen.path')?.칸.Path?.PathChanged || [])].sort();
  if (JSON.stringify(본다) !== JSON.stringify(줄들.map((x) => `/srv/synk-collect/inbox/${x}`).sort())) 문제.push(`screen.path가 보는 편지함이 다르다: ${본다}`);
  return 문제;
}

// ---------- 올릴 파일 · 묶음 ----------

// 올릴 파일 시험용 작은 나무: 입구 넷, 서버가 읽는 자료(목록 · 스키마 · 카드 규칙 · 판정 틀, 일의 요청문, 조건표), 단위, 입구가 부르는
// tools 안 코드, PC 전용 파일과 README, 부르지 않는 코드. 실을 파일 목록을 돌려준다.
const 나무쓰기 = (뿌리, rel, 글 = '') => { const f = path.join(뿌리, ...rel.split('/')); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, 글); };
function 작은나무(뿌리) {
  const 수 = (rel, 글 = '{}') => 나무쓰기(뿌리, `tools/수집서버/${rel}`, 글);
  수('bin/줄.mjs', "import { a } from '../lib/a.mjs';\nimport '../../lib/판단모델연결.js';\n");
  const 판단파일 = ['tools/lib/판단운영.js', 'tools/lib/판단모델연결.js', 'tools/lib/판단모델.js', 'tools/lib/cortex-common.cjs', 'tools/lib/cortex-common.mjs',
    'tools/판단예산발급.mjs', 'packages/motif/src/gate.mjs', 'packages/motif/src/constants.mjs'];
  for (const f of 판단파일) 나무쓰기(뿌리, f, fs.readFileSync(path.join(REPO, f)));
  수('bin/선별.mjs', "import 목록 from '../목록.json' with { type: 'json' };\n");
  수('bin/올리기.mjs', 'export {};\n');
  수('bin/목록보기.mjs', 'export {};\n');
  수('lib/a.mjs', "import { createRequire } from 'node:module';\nconst require = createRequire(import.meta.url);\nconst g = require('../../lib/grok-contests.cjs');\nexport const a = 1;\n");
  나무쓰기(뿌리, 'tools/lib/grok-contests.cjs', "const x = require('./공개쪽읽기.js');\n");
  나무쓰기(뿌리, 'tools/lib/공개쪽읽기.js', 'module.exports = {};\n');
  나무쓰기(뿌리, 'tools/lib/안부름.js', 'module.exports = {};\n');
  수('lib/안부름.mjs', 'export {};\n');
  수('목록.json', JSON.stringify({ jobs: [{ id: 'contest-x', prompt: '요청문/contest-x.md' }] }));
  for (const f of ['카드스키마.json', '판정스키마.json', '요청문/_카드규칙.md', '요청문/판정.md', '요청문/contest-x.md']) 수(f);
  for (const s of 조건표칸) 수(`조건표/${s}.md`, `# ${s} 조건표\n`);
  수('systemd/synk-collect-lane@.service', '[Unit]\n');
  수('systemd/synk-collect-lane@gpt.service.d/10-lane.conf', '[Service]\n');
  for (const f of ['설치.mjs', '서버준비.sh', '받기.cjs', '받기예약.ps1', 'README.md']) 수(f, '#');
  return [...판단파일, 'tools/lib/grok-contests.cjs', 'tools/lib/공개쪽읽기.js', ...[
    'bin/줄.mjs', 'bin/선별.mjs', 'bin/올리기.mjs', 'bin/목록보기.mjs', 'lib/a.mjs', '목록.json', '카드스키마.json', '판정스키마.json', '요청문/_카드규칙.md', '요청문/판정.md',
    '요청문/contest-x.md', ...조건표칸.map((s) => `조건표/${s}.md`), 'systemd/synk-collect-lane@.service', 'systemd/synk-collect-lane@gpt.service.d/10-lane.conf',
  ].map((f) => `tools/수집서버/${f}`)].sort();
}
const 조건표칸 = ['contest', 'content', 'info', 'benchmark', 'lecturer'];
// 작업본에 남을 법한 운영 설정 사본과 목록 밖 파일(GN1). 이름이 설정 꼴(config.json)인 것과 아닌 것이 섞여 있다.
const 남은사본 = ['config.json', '운영설정.json', 'lib/운영설정.json', 'bin/운영설정.json', '요청문/옛설정.json', '요청문/메모.md', '조건표/옛설정.json', 'systemd/운영설정.json', 'systemd/synk-collect-lane@gpt.service.d/운영설정.json', 'lib/안씀.mjs'];
const 설정사본글 = '{"docs":{"contest-gemini":"DOC_private_0000000001"}}';

test('올릴 파일: 정한 목록(입구 넷 · 서버가 읽는 자료 · 일마다 요청문 · 칸마다 조건표 · 단위)과 입구가 상대 경로로 부르는 tools 안 코드만 싣는다. PC 전용 파일 · README · 부르지 않는 코드는 싣지 않는다', async () => {
  const { collectFiles } = await 설치();
  const tmp = 임시('install');
  try {
    const 기대목록 = 작은나무(tmp);
    assert.deepEqual(collectFiles(tmp), 기대목록);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});

test('올릴 파일(GN1): 작업본에 남은 운영 설정 사본이나 목록 밖 파일은 이름 · 자리와 상관없이 싣지 않는다. 실제 작업본의 고른 파일에 같은 사본을 더해도 고르는 목록이 그대로다', async () => {
  const { collectFiles } = await 설치();
  const tmp = 임시('install');
  try {
    const 기대목록 = 작은나무(tmp);
    for (const f of 남은사본) 나무쓰기(tmp, `tools/수집서버/${f}`, 설정사본글);
    assert.deepEqual(collectFiles(tmp), 기대목록, '목록 밖 파일은 설정 꼴 이름이 아니어도 싣지 않는다');
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
  const 실제 = collectFiles(REPO);
  for (const f of ['bin/줄.mjs', 'bin/선별.mjs', 'bin/올리기.mjs', 'bin/목록보기.mjs', '목록.json', '카드스키마.json', '요청문/판정.md', 'systemd/synk-collect-lane@.service', 'systemd/synk-collect-lane@muse.service.d/10-lane.conf']) {
    assert.ok(실제.includes(`tools/수집서버/${f}`), f);
  }
  assert.deepEqual(실제.filter((f) => /\/(README\.md|설치\.mjs|서버준비\.sh|받기\.cjs|받기예약\.ps1)$|config\.json$|운영설정/i.test(f)), [], 'PC 전용 파일 · 설정은 싣지 않는다');
  const tmp2 = 임시('install');
  try {
    for (const f of [...실제, 'tools/수집서버/README.md', 'tools/수집서버/설치.mjs', 'tools/수집서버/서버준비.sh']) {
      fs.mkdirSync(path.dirname(path.join(tmp2, ...f.split('/'))), { recursive: true });
      fs.copyFileSync(path.join(REPO, ...f.split('/')), path.join(tmp2, ...f.split('/')));
    }
    for (const f of 남은사본) 나무쓰기(tmp2, `tools/수집서버/${f}`, 설정사본글);
    assert.deepEqual(collectFiles(tmp2), 실제);
  } finally { fs.rmSync(tmp2, { recursive: true, force: true }); }
});

test('올릴 파일: tools 밖을 부르거나, 코드가 설정 파일이나 목록 밖 자료를 부르거나, 서버가 읽을 자료 · 요청문 · 입구가 없거나 목록.json이 깨지면 멈춘다', async () => {
  const { collectFiles } = await 설치();
  const 바꿔봄 = (고침) => {
    const tmp = 임시('install');
    try {
      작은나무(tmp);
      고침((rel, 글 = '') => 나무쓰기(tmp, rel, 글), (rel) => fs.rmSync(path.join(tmp, ...rel.split('/'))));
      return collectFiles(tmp);
    } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
  };
  const 수 = 'tools/수집서버';
  assert.throws(() => 바꿔봄((쓰기) => 쓰기(`${수}/bin/줄.mjs`, 'export {};')), /판단모델 필수 파일이 빠졌다: tools\/lib\/판단모델연결/);
  assert.throws(() => 바꿔봄((쓰기) => { 쓰기('docs/x.js'); 쓰기(`${수}/bin/올리기.mjs`, "import '../../../docs/x.js';\n"); }), /tools 밖을 부른다/);
  assert.throws(() => 바꿔봄((쓰기) => { 쓰기('packages/motif/src/other.mjs'); 쓰기(`${수}/bin/올리기.mjs`, "import '../../../packages/motif/src/other.mjs';\n"); }), /tools 밖을 부른다/);
  assert.throws(() => 바꿔봄((쓰기) => { 쓰기(`${수}/config.json`, '{}'); 쓰기(`${수}/bin/올리기.mjs`, "import c from '../config.json' with { type: 'json' };\n"); }), /코드가 설정 파일을 부른다/);
  assert.throws(() => 바꿔봄((쓰기) => { 쓰기(`${수}/lib/Config.json`, '{}'); 쓰기(`${수}/lib/a.mjs`, "const c = require('./Config');\n"); }), /코드가 설정 파일을 부른다/);
  assert.throws(() => 바꿔봄((쓰기) => { 쓰기(`${수}/운영설정.json`, '{}'); 쓰기(`${수}/bin/올리기.mjs`, "import c from '../운영설정.json' with { type: 'json' };\n"); }), /코드가 올릴 목록 밖의 자료를 부른다/);
  assert.throws(() => 바꿔봄((쓰기, 지움) => 지움(`${수}/판정스키마.json`)), /올릴 파일이 없다\(서버 코드가 읽는 자료\): tools\/수집서버\/판정스키마\.json/);
  assert.throws(() => 바꿔봄((쓰기, 지움) => 지움(`${수}/요청문/contest-x.md`)), /올릴 파일이 없다\(contest-x의 요청문\)/);
  // 조건표는 다섯 칸 모두 반드시 싣는다(12-18 GB2): 빠지거나 비었으면 판정이 빈 조건표로 돌지 않게 멈춘다.
  assert.throws(() => 바꿔봄((쓰기, 지움) => 지움(`${수}/조건표/lecturer.md`)), /올릴 파일이 없다\(lecturer 칸의 조건표\): tools\/수집서버\/조건표\/lecturer\.md/);
  assert.throws(() => 바꿔봄((쓰기) => 쓰기(`${수}/조건표/lecturer.md`, ' \n')), /조건표가 비었다: tools\/수집서버\/조건표\/lecturer\.md/);
  assert.throws(() => 바꿔봄((쓰기, 지움) => 지움(`${수}/bin/선별.mjs`)), /올릴 파일이 없다\(서버 단위가 돌리는 입구\): tools\/수집서버\/bin\/선별\.mjs/);
  assert.throws(() => 바꿔봄((쓰기) => 쓰기(`${수}/목록.json`, JSON.stringify({ jobs: [{ id: 'x', prompt: '../운영설정.json' }] }))), /요청문 자리 꼴이 틀리다/);
  assert.throws(() => 바꿔봄((쓰기) => 쓰기(`${수}/목록.json`, '{')), /목록\.json을 읽지 못했다/);
});

test('설치 묶음(수집 서버 c 검수 GD2): 조건표는 묶음에 싣는 바로 그 바이트로 빈 파일인지 다시 본다', async () => {
  const { buildBundle } = await 설치();
  const 뿌리 = 임시('bundle-empty');
  try {
    const 자리 = path.join(뿌리, 'tools', '수집서버', '조건표');
    fs.mkdirSync(자리, { recursive: true });
    fs.writeFileSync(path.join(자리, 'lecturer.md'), ' \n');
    assert.throws(() => buildBundle(['tools/수집서버/조건표/lecturer.md'], 뿌리), /조건표가 비었다: tools\/수집서버\/조건표\/lecturer\.md/);
    fs.writeFileSync(path.join(자리, 'lecturer.md'), '# 강사 모집 조건표\n');
    assert.equal(JSON.parse(buildBundle(['tools/수집서버/조건표/lecturer.md'], 뿌리)).files.length, 1);
  } finally { fs.rmSync(뿌리, { recursive: true, force: true }); }
});

test('올릴 파일(GT3): 코드가 부르는 파일이 작업본에 없으면 올리기 전에 멈춘다(주석 속 글은 없어도 된다)', async () => {
  const { collectFiles } = await 설치();
  const tmp = 임시('install');
  try {
    const 기대목록 = 작은나무(tmp);
    나무쓰기(tmp, 'tools/수집서버/bin/올리기.mjs', "/** 예: require('./없음.js') */\n// import './없음.mjs'\nexport {};\n");
    assert.deepEqual(collectFiles(tmp), 기대목록);
    fs.rmSync(path.join(tmp, 'tools', '수집서버', 'lib', 'a.mjs'));
    assert.throws(() => collectFiles(tmp), /코드가 부르는 파일이 작업본에 없다: .*줄\.mjs → \.\.\/lib\/a\.mjs/);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});

test('--설정 파일: tools/수집서버 안이면(고리로 가리켜도) 받지 않고, 밖의 파일은 JSON일 때만 받는다', async () => {
  const { readConfig } = await 설치();
  const tmp = 임시('install');
  try {
    const base = path.join(tmp, 'tools', '수집서버');
    fs.mkdirSync(path.join(base, 'lib'), { recursive: true });
    fs.writeFileSync(path.join(base, 'config.json'), 설정사본글);
    fs.writeFileSync(path.join(base, 'lib', 'Config.json'), '{}');
    assert.throws(() => readConfig(path.join(base, 'config.json'), tmp), /tools\/수집서버 안/);
    assert.throws(() => readConfig(path.join(base, 'lib', 'Config.json'), tmp), /tools\/수집서버 안/);
    const 밖 = path.join(tmp, 'private', 'collect-config.json');
    fs.mkdirSync(path.dirname(밖), { recursive: true });
    fs.writeFileSync(밖, '{"sections":["contest"]}');
    assert.equal(readConfig(밖, tmp).toString('utf8'), '{"sections":["contest"]}');
    fs.writeFileSync(밖, '{');
    assert.throws(() => readConfig(밖, tmp), SyntaxError);
    // 밖에 둔 고리가 안을 가리키면 실제 자리로 본다.
    let 고리 = false;
    try { fs.symlinkSync(path.join(base, 'config.json'), path.join(tmp, 'private', 'link.json'), 'file'); 고리 = true; } catch (e) {
      if (!['EPERM', 'EACCES', 'ENOTSUP'].includes(e.code)) throw e;
    }
    if (고리) assert.throws(() => readConfig(path.join(tmp, 'private', 'link.json'), tmp), /tools\/수집서버 안/);
    const src = fs.readFileSync(path.join(DIR, '설치.mjs'), 'utf8');
    assert.match(src, /const config = configFile \? readConfig\(configFile\) : null;/, '--실행은 readConfig로만 설정을 읽는다');
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});

test('묶음: 파일마다 sha256과 모드가 맞고 내용이 그대로 돌아온다', async () => {
  const { buildBundle } = await 설치();
  const tmp = 임시('install');
  try {
    fs.mkdirSync(path.join(tmp, 'tools', '수집서버'), { recursive: true });
    fs.writeFileSync(path.join(tmp, 'tools', '수집서버', 'a.sh'), 'echo 1\n');
    fs.writeFileSync(path.join(tmp, 'tools', '수집서버', '한글.json'), '{"가":1}');
    const j = JSON.parse(buildBundle(['tools/수집서버/a.sh', 'tools/수집서버/한글.json'], tmp, 'abc'));
    assert.equal(j.schema, 'synk-collect-bundle/v1');
    assert.equal(j.commit, 'abc');
    for (const f of j.files) {
      const buf = Buffer.from(f.b64, 'base64');
      assert.equal(sha256(buf), f.sha256);
      assert.equal(buf.toString('utf8'), fs.readFileSync(path.join(tmp, ...f.path.split('/')), 'utf8'));
    }
    assert.equal(j.files[0].mode, 0o755);
    assert.equal(j.files[1].mode, 0o644);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});

// ---------- 단위 ----------

test('단위(drop-in까지 합친 실제 값): 꺼짐 · 설치 중 표시면 돌지 않고, 토큰 자격은 올리기만, 줄은 제 편지함 · HOME만 쓰며, API 키를 지우고, 켜는 타이머 · 경로가 모두 있다', () => {
  assert.deepEqual(단위문제(UNITS, 준비글()), []);
});

test('단위 검사 자체: drop-in으로 토큰 자격을 받거나 · 편지함 위 폴더를 쓰게 하거나 · 지울 키 이름을 바꾸거나 비우거나 · 타이머를 빼면 걸린다. drop-in은 systemd 차례(틀 · 인스턴스 · 대시 앞 토막 폴더를 모아 이름순, 같은 이름은 좁은 쪽)로 합친다', () => {
  const 바꿔봄 = (고침) => {
    const tmp = 임시('units');
    try {
      fs.cpSync(UNITS, tmp, { recursive: true });
      const 글 = 고침(tmp, 준비글());
      return 단위문제(tmp, typeof 글 === 'string' ? 글 : 준비글()).join('\n');
    } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
  };
  const 덧붙임 = (dir, rel, line) => fs.appendFileSync(path.join(dir, ...rel.split('/')), `\n${line}\n`);
  const 바꿈 = (dir, rel, a, b) => {
    const f = path.join(dir, ...rel.split('/'));
    const s = fs.readFileSync(f, 'utf8');
    assert.ok(s.includes(a), `${rel}에 ${a}가 없다`);
    fs.writeFileSync(f, s.replace(a, b));
  };
  const 새파일 = (dir, rel, 글) => { const f = path.join(dir, ...rel.split('/')); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, 글); };
  const gpt = 'synk-collect-lane@gpt.service.d/10-lane.conf';
  assert.match(바꿔봄((d) => 덧붙임(d, gpt, 'LoadCredential=push-token:/etc/synk-collect/push.token')), /synk-collect-lane@gpt\.service: 판 올리기 자격을 받는다/);
  assert.match(바꿔봄((d) => 바꿈(d, gpt, '/srv/synk-collect/inbox/gpt ', '/srv/synk-collect/inbox ')), /gpt가 grok 편지함을 쓴다[\s\S]*gpt가 docs 편지함을 쓴다/);
  assert.match(바꿔봄((d) => 바꿈(d, 'synk-collect-lane@.service', 'UnsetEnvironment=OPENAI_API_KEY ', 'UnsetEnvironment=OLD_OPENAI_API_KEY ')), /lane@gpt\.service: OPENAI_API_KEY를 지우지 않는다/);
  assert.match(바꿔봄((d) => 덧붙임(d, 'synk-collect-lane@grok.service.d/10-lane.conf', 'UnsetEnvironment=')), /lane@grok\.service: XAI_API_KEY를 지우지 않는다/);
  assert.match(바꿔봄((d) => fs.rmSync(path.join(d, 'synk-collect-push.timer'))), /synk-collect-push\.timer 단위 파일이 없다[\s\S]*synk-collect-push\.service를 깨우는 타이머 · 경로가 없다/);
  assert.match(바꿔봄((d, 글) => 글.replace(' synk-collect-list.timer)', ')')), /TIMERS가 기대와 다르다/);
  assert.match(바꿔봄((d) => 바꿈(d, 'synk-collect-push.service', 'ConditionPathExists=!/etc/synk-collect/off.install', '# 지움')), /push\.service: !\/etc\/synk-collect\/off\.install 조건이 없다/);
  assert.match(바꿔봄((d) => 바꿈(d, 'synk-collect-lane@docs.service.d/10-lane.conf', 'User=synk-argon-ultra', '# 지움')), /lane@docs\.service: 실행 사용자가 없다/);
  // muse 줄: 유료 키를 지우지 않거나, 다른 줄 · 선별이 muse HOME을 보거나, muse가 남의 사용자로 돌거나 도구 자리를 모르면 걸린다.
  const muse = 'synk-collect-lane@muse.service.d/10-lane.conf';
  assert.match(바꿔봄((d) => 바꿈(d, 'synk-collect-lane@.service', ' META_API_KEY', '')), /lane@gpt\.service: META_API_KEY를 지우지 않는다[\s\S]*lane@muse\.service: META_API_KEY를 지우지 않는다/);
  assert.match(바꿔봄((d) => 바꿈(d, 'synk-collect-push.service', ' META_API_KEY', '')), /synk-collect-push\.service: META_API_KEY를 지우지 않는다/);
  assert.match(바꿔봄((d) => 바꿈(d, gpt, ' -/var/lib/synk-collect-muse', '')), /gpt에서 muse HOME이 막혀 있지 않다/);
  assert.match(바꿔봄((d) => 바꿈(d, 'synk-collect-screen.service', ' -/var/lib/synk-collect-muse', '')), /synk-collect-screen\.service: muse HOME이 막혀 있지 않다/);
  assert.match(바꿔봄((d) => 바꿈(d, muse, '-/var/lib/synk-collect-gpt ', '')), /muse에서 gpt HOME이 막혀 있지 않다/);
  assert.match(바꿔봄((d) => 바꿈(d, muse, 'User=synk-collect-muse', 'User=synk-collect-grok')), /lane@muse\.service: 실행 사용자가 synk-collect-muse가 아니다/);
  assert.match(바꿔봄((d) => 바꿈(d, muse, 'Environment=MUSE_BIN=/opt/synk-collect/muse/muse', '# 지움')), /lane@muse\.service: MUSE_BIN=\/opt\/synk-collect\/muse\/muse가 없다/);
  assert.match(바꿔봄((d) => 바꿈(d, 'synk-collect-screen.path', 'PathChanged=/srv/synk-collect/inbox/muse\n', '')), /screen\.path가 보는 편지함이 다르다/);
  // 합치는 차례(GB1): 틀 폴더의 90-user.conf는 이름순으로 인스턴스의 10-lane.conf 뒤에 읽혀 User를 덮는다.
  const 루트 = '[Service]\nUser=root\n';
  assert.match(바꿔봄((d) => 새파일(d, 'synk-collect-lane@.service.d/90-user.conf', 루트)), /lane@gpt\.service: 실행 사용자가 없다\(root로 돈다\)[\s\S]*lane@gpt\.service: 실행 사용자가 synk-collect-gpt가 아니다/);
  // 같은 이름(10-lane.conf)이면 인스턴스 쪽만 읽는다(틀 것은 가려진다).
  assert.equal(바꿔봄((d) => 새파일(d, 'synk-collect-lane@.service.d/10-lane.conf', 루트)), '', '틀의 같은 이름 drop-in은 인스턴스 것에 가려진다');
  // 대시 앞 토막 폴더도 읽는다: synk-collect-.service.d는 이름 붙은 단위에, synk-collect-@.service.d는 줄 인스턴스에 붙는다.
  assert.match(바꿔봄((d) => 새파일(d, 'synk-collect-.service.d/90-user.conf', 루트)), /synk-collect-push\.service: 실행 사용자가 없다\(root로 돈다\)/);
  assert.match(바꿔봄((d) => 새파일(d, 'synk-collect-@.service.d/90-user.conf', 루트)), /lane@docs\.service: 실행 사용자가 없다\(root로 돈다\)/);
  // GF1: 틀(synk-collect-lane@.service)에서 나온 토막 폴더 synk-collect-.service.d · synk-.service.d도 줄 인스턴스에 붙는다. 그 90-user.conf는
  // 인스턴스의 10-lane.conf 뒤에 읽혀 muse 줄을 synk-collect로 돌린다(0700 로그인 홈을 못 읽는다).
  const 수집사용자 = '[Service]\nUser=synk-collect\n';
  assert.match(바꿔봄((d) => 새파일(d, 'synk-collect-.service.d/90-user.conf', 수집사용자)), /lane@muse\.service: 실행 사용자가 synk-collect-muse가 아니다/);
  assert.match(바꿔봄((d) => 새파일(d, 'synk-.service.d/90-user.conf', 수집사용자)), /lane@gpt\.service: 실행 사용자가 synk-collect-gpt가 아니다/);
  assert.deepEqual(덧폴더('synk-collect-lane@gpt.service'), ['synk-collect-lane@gpt.service.d', 'synk-collect-lane@.service.d', 'synk-collect-.service.d', 'synk-.service.d', 'synk-collect-@gpt.service.d', 'synk-collect-@.service.d', 'synk-@gpt.service.d', 'synk-@.service.d', 'service.d']);
  assert.deepEqual(덧폴더('synk-collect-push.service'), ['synk-collect-push.service.d', 'synk-collect-.service.d', 'synk-.service.d', 'service.d']);
  assert.deepEqual(덧폴더('synk-collect-lane@muse.timer'), ['synk-collect-lane@muse.timer.d', 'synk-collect-lane@.timer.d', 'synk-collect-.timer.d', 'synk-.timer.d', 'synk-collect-@muse.timer.d', 'synk-collect-@.timer.d', 'synk-@muse.timer.d', 'synk-@.timer.d', 'timer.d']);
  // GF2: 칸을 본다. 표시 조건을 [Service]로 옮기면(systemd가 버린다) 걸리고, 뒤 drop-in [Unit]의 빈 Condition…= 하나는 앞의 조건을 모두 비운다.
  assert.match(바꿔봄((d) => {
    바꿈(d, 'synk-collect-push.service', 'ConditionPathExists=!/etc/synk-collect/off.install\n', '');
    덧붙임(d, 'synk-collect-push.service', 'ConditionPathExists=!/etc/synk-collect/off.install');
  }), /push\.service: !\/etc\/synk-collect\/off\.install 조건이 없다/);
  const 조건비움 = 바꿔봄((d) => 새파일(d, 'synk-collect-push.service.d/50-cond.conf', '[Unit]\nConditionPathIsDirectory=\n'));
  assert.match(조건비움, /push\.service: !\/etc\/synk-collect\/off 조건이 없다/);
  assert.match(조건비움, /push\.service: !\/etc\/synk-collect\/off\.install 조건이 없다/);
  assert.match(바꿔봄((d) => 새파일(d, 'synk-collect-lane@.service.d/50-cond.conf', '[Unit]\nConditionFileIsExecutable=\n')), /lane@muse\.service: !\/etc\/synk-collect\/off\.install 조건이 없다/);
  // 칸 밖의 줄과 [Service]의 Condition…=는 systemd가 버린다(걸리지 않는다). 비운 뒤 다시 적은 조건은 산다.
  assert.equal(바꿔봄((d) => 새파일(d, 'synk-collect-.service.d/95-x.conf', 'User=root\nConditionPathExists=\n[Service]\nConditionPathExists=\n')), '');
  assert.equal(바꿔봄((d) => 새파일(d, 'synk-collect-push.service.d/50-cond.conf', '[Unit]\nConditionPathIsDirectory=\nConditionPathExists=!/etc/synk-collect/off\nConditionPathExists=!/etc/synk-collect/off.install\n')), '');
  // GF3: 같은 변수의 Environment=는 마지막 값이 산다(뒤에 덧붙인 없는 자리가 이긴다). 줄 끝 \ 는 주석 줄을 건너 다음 줄과 잇는다.
  // UnsetEnvironment로 도구 변수를 지워도 걸린다.
  assert.match(바꿔봄((d) => 덧붙임(d, muse, 'Environment=MUSE_BIN=/opt/synk-collect/muse/missing')), /lane@muse\.service: MUSE_BIN=\/opt\/synk-collect\/muse\/muse가 없다/);
  assert.match(바꿔봄((d) => 덧붙임(d, muse, 'Environment=LANG=C.UTF-8 \\\n# 사이의 주석\n  MUSE_BIN=/opt/synk-collect/muse/missing')), /lane@muse\.service: MUSE_BIN=\/opt\/synk-collect\/muse\/muse가 없다/);
  assert.match(바꿔봄((d) => 덧붙임(d, gpt, 'UnsetEnvironment=CODEX_BIN')), /lane@gpt\.service: CODEX_BIN=\/opt\/synk-collect\/codex\/bin\/codex가 없다/);
  assert.equal(바꿔봄((d) => 덧붙임(d, muse, 'Environment="MUSE_BIN=/opt/synk-collect/muse/muse" UNSET_ME=1\nUnsetEnvironment=UNSET_ME=2')), '', '따옴표로 묶은 값 · 값이 다른 지우기는 그대로 둔다');
});

// ---------- 서버 준비 스크립트 ----------

test('서버 준비 스크립트: bash -n 문법 검사를 건너뛰지 않고(bash를 못 찾으면 실패), 닫지 않은 if를 넣은 사본은 걸린다. 받은 스크립트를 실행하지 않고 토큰 원문을 찍지 않는다', () => {
  bash있음();
  const r = spawnSync(BASH, ['-n', 셸경로(path.join(DIR, '서버준비.sh'))], { encoding: 'utf8', windowsHide: true, timeout: 60000 });
  assert.ifError(r.error);
  assert.equal(r.status, 0, r.stderr);
  const tmp = 임시('syntax');
  try {
    const 깨짐 = path.join(tmp, '깨짐.sh');
    fs.writeFileSync(깨짐, 준비글() + '\nif true; then\n  echo "닫지 않은 if"\n');
    const r2 = spawnSync(BASH, ['-n', 셸경로(깨짐)], { encoding: 'utf8', windowsHide: true, timeout: 60000 });
    assert.notEqual(r2.status, 0, '문법 검사가 실제로 돈다');
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
  const text = 준비글();
  assert.ok(!/curl[^\n|]*\|\s*(ba)?sh/.test(text), '받은 스크립트를 바로 실행한다');
  assert.ok(!/cat\s+"?\$ETC\/push\.token/.test(text), '토큰 원문을 찍는다');
  assert.ok(/sha256sum < "\$ETC\/push\.token"/.test(text));
});

test('서버 준비(흉내 실행): 첫 설치는 install-all 한 번이 잠금을 쥔 채 멈춤 → 준비 → 설정 → 코드 → 단위 → 다시 켬 → 켜기까지 끝까지 돌고, 폴더 권한은 tmpfiles 선언 하나로 맞춘다. 다음 설치는 도는 회차가 끝나기를 기다린 뒤 멈추고 켜 두었던 것을 다시 켠다', async () => {
  const 묶음 = await 단위묶음();
  const 판 = 셸판({ 첫설치: true });
  try {
    const r = 판.설치하기(묶음, { 설정: '{"sections":["contest","info"]}', 켜기: true });
    assert.equal(r.code, 0, r.err);
    assert.deepEqual(r.out.split('\n').filter((l) => l.startsWith('-- 단계 ')).map((l) => l.slice(6)), ['pause', 'prepare', 'install-config', 'install-app', 'install-units', 'resume', 'enable', '끝']);
    const 잠금 = r.log.indexOf('flock -n 9');
    assert.ok(잠금 >= 0 && 잠금 < r.log.findIndex((l) => /^(systemctl|systemd-tmpfiles|useradd|groupadd)/.test(l)), '무엇을 읽거나 바꾸기 전에 잠금을 잡는다');
    assert.ok(r.log.some((l) => l.startsWith('systemd-tmpfiles --create ')));
    const 수집함 = 판.셸경로(판.p('srv/synk-collect'));
    assert.deepEqual(r.log.filter((l) => /^(chmod|chown|install) /.test(l) && l.includes(수집함)), [], 'root가 수집함 경로에 직접 권한을 걸지 않는다');
    const 선언 = 판.글('etc/tmpfiles.d/synk-collect.conf').split('\n').filter((l) => l && !l.startsWith('#')).map((l) => l.split(판.t).join('').split(/\s+/));
    assert.ok(선언.every(([종류]) => ['d', 'f'].includes(종류)), '선언은 고리를 따라가지 않는 d · f 줄뿐이다');
    assert.deepEqual(Object.fromEntries(선언.map(([종류, 자리, 모드, 주인, 그룹]) => [자리, `${종류} ${모드} ${주인}:${그룹}`])), {
      '/srv/synk-collect': 'd 0751 synk-collect:synk-collect-lanes',
      '/srv/synk-collect/inbox': 'd 0750 synk-collect:synk-collect-lanes',
      '/srv/synk-collect/inbox/gpt': 'd 2770 synk-collect-gpt:synk-collect',
      '/srv/synk-collect/inbox/grok': 'd 2770 synk-collect-grok:synk-collect',
      '/srv/synk-collect/inbox/docs': 'd 2770 synk-argon-ultra:synk-collect',
      '/srv/synk-collect/inbox/muse': 'd 2770 synk-collect-muse:synk-collect',
      '/srv/synk-collect/inbox/.ready': 'f 0660 synk-collect:synk-collect-lanes',
      '/srv/synk-collect/state': 'd 3770 synk-collect:synk-collect-lanes',
      '/srv/synk-collect/state/recovered': 'd 2750 synk-argon-ultra:synk-collect-lanes',
      '/srv/synk-collect/judge': 'd 0750 synk-collect:synk-collect-lanes',
      '/srv/synk-collect/judge/pending': 'd 2750 synk-collect:synk-collect-lanes',
      '/srv/synk-collect/raw': 'd 0750 synk-collect:synk-collect',
      '/srv/synk-collect/cards': 'd 0750 synk-collect:synk-collect',
      '/srv/synk-collect/cases': 'd 0750 synk-collect:synk-collect',
      '/srv/synk-collect/outbox': 'd 0750 synk-collect:synk-collect',
      '/srv/synk-collect/exports': 'd 0755 synk-collect:synk-collect',
      '/etc/synk-collect': 'd 0750 root:synk-collect-lanes',
      '/opt/synk-collect': 'd 0755 root:root',
      '/opt/synk-collect/bin': 'd 0755 root:root',
      '/opt/synk-collect/releases': 'd 0755 root:root',
      '/var/lib/synk-collect': 'd 0700 synk-collect:synk-collect',
      '/var/lib/synk-collect-gpt': 'd 0700 synk-collect-gpt:synk-collect-gpt',
      '/var/lib/synk-collect-grok': 'd 0700 synk-collect-grok:synk-collect-grok',
      '/var/lib/synk-collect-muse': 'd 0700 synk-collect-muse:synk-collect-muse',
      '/var/lib/synk-collect-muse/accounts': 'd 0700 synk-collect-muse:synk-collect-muse',
      '/var/lib/synk-collect-muse/work': 'd 0700 synk-collect-muse:synk-collect-muse',
    });
    assert.match(판.글('etc/synk-collect/push.token'), /^[A-Za-z0-9_-]{43}$/);
    assert.ok(판.있나('opt/synk-collect/bin/node') && 판.있나('srv/synk-collect/inbox/.ready'));
    assert.equal(판.글('etc/synk-collect/config.json'), '{"sections":["contest","info"]}');
    assert.equal(판.고리('opt/synk-collect/app'), sha256(묶음).slice(0, 16));
    assert.match(판.글('etc/systemd/system/synk-collect-push.service'), /^ConditionPathExists=!\/etc\/synk-collect\/off\.install$/m);
    assert.ok(판.있나('etc/systemd/system/synk-collect-lane@gpt.service.d/10-lane.conf'));
    assert.ok(판.있나('etc/systemd/system/synk-collect-lane@muse.service.d/10-lane.conf'));
    assert.ok(r.log.some((l) => /^useradd .* synk-collect-muse$/.test(l)), 'muse 줄 사용자를 만든다');
    assert.deepEqual(판.올린것남음(), [], '올린 설정 · 묶음 사본은 지운다');
    // 켜기: 켤 단위를 모두 enable하고 켜는 동안 꺼짐 표시(off)가 서비스를 막고, 다 켠 뒤에 걷는다.
    assert.deepEqual(r.log.filter((l) => l.startsWith('ENABLED ')).map((l) => l.slice(8)), 깨우개);
    const 켬표시 = r.log.filter((l) => l.startsWith('MARKS '));
    assert.deepEqual(켬표시, 깨우개.map((u) => `MARKS ${u} off=1 install=0`));
    assert.ok(!판.있나('etc/synk-collect/off') && !판.있나('etc/synk-collect/off.install'));
    assert.match(판.마지막(), new RegExp(` install-all 결과=성공 단계=끝 묶음=${sha256(묶음)} 켜기=예$`));
    assert.equal(판.run(['token-hash']).out.trim(), `PUSH_TOKEN_SHA256=${sha256(판.글('etc/synk-collect/push.token'))}`);
    assert.deepEqual(판.샌것(), []);

    // 다음 설치: 단위가 올라와 있고 gpt 줄이 도는 중이면 끝나기를 기다린 뒤에 멈추고, 다 바꾼 뒤 켜 두었던 것을 다시 켠다.
    판.sd('synk-collect-lane@gpt.service.ActiveState', 'activating\nactivating\ninactive\n');
    const 다음 = 판.설치하기(묶음);
    assert.equal(다음.code, 0, 다음.err);
    for (const u of 깨우개) assert.ok(다음.log.includes(`systemctl stop ${u}`), u);
    assert.equal(다음.log.filter((l) => l === 'sleep 5').length, 2, '도는 회차가 끝날 때까지 기다렸다');
    assert.deepEqual(다음.log.filter((l) => l.startsWith('MARKS ')), 깨우개.map((u) => `MARKS ${u} off=0 install=1`), '설치 표시를 둔 채 켜고, 다 켠 뒤에 걷는다');
    assert.ok(!판.있나('etc/synk-collect/off.install'));
    for (const u of 깨우개) assert.equal(판.상태(u), 'active', u);
    assert.match(판.마지막(), / install-all 결과=성공 단계=끝 .* 켜기=아니오$/);
  } finally { 판.done(); }
});

test('서버 준비(흉내 실행): install-all의 멈춤이 타이머를 멈추지 못하거나 한도 안에 끝나지 않거나 상태를 못 읽으면 처음대로 되돌리고 아무것도 바꾸지 않는다. 사람이 꺼 둔 서버는 설치가 끝나도 꺼진 채 둔다', async () => {
  const 묶음 = await 단위묶음();
  for (const [이름, 차림] of [
    ['타이머를 멈추지 못함', (판) => 판.sd('fail-stop-synk-collect-push.timer')],
    ['멈췄는데 여전히 돎', (판) => { 판.sd('stuck-synk-collect-screen.path'); 판.sd('synk-collect-screen.path.ActiveState', 'active\n'); }],
    ['도는 회차가 한도 안에 끝나지 않음', (판) => 판.sd('synk-collect-screen.service.ActiveState', 'activating\n')],
    ['서비스 상태를 읽지 못함', (판) => 판.sd('fail-show-synk-collect-push.service')],
  ]) {
    const 판 = 셸판();
    try {
      차림(판);
      const r = 판.설치하기(묶음, { 설정: '{"sections":["contest"]}' });
      assert.notEqual(r.code, 0, 이름);
      assert.match(r.err, /아무것도 바꾸지 않았다\(처음 상태로 둠\)/, 이름);
      assert.ok(!판.있나('etc/synk-collect/off') && !판.있나('etc/synk-collect/off.install'), `${이름}: 처음대로(켜짐) 되돌린다`);
      assert.ok(r.log.some((l) => l.startsWith('STARTED ')), `${이름}: 멈췄던 타이머를 다시 켠다`);
      assert.ok(!r.log.some((l) => l.startsWith('systemd-tmpfiles')), `${이름}: 준비로 가지 않는다`);
      assert.deepEqual(판.올린것남음(), [], `${이름}: 올린 사본은 지운다`);
      assert.match(판.마지막(), / 결과=실패 단계=pause /, 이름);
    } finally { 판.done(); }
  }
  // 사람이 꺼 둔 서버(off와 타이머 disable): 설치가 끝나도 꺼진 채 두고 off는 건드리지 않는다. --실행 --켜기면 켠다.
  const 판 = 셸판();
  try {
    assert.equal(판.run(['disable']).code, 0);
    const 끈글 = 판.글('etc/synk-collect/off');
    const r = 판.설치하기(묶음);
    assert.equal(r.code, 0, r.err);
    assert.equal(판.글('etc/synk-collect/off'), 끈글, '사람의 꺼짐 표시는 설치가 건드리지 않는다');
    assert.ok(!판.있나('etc/synk-collect/off.install'));
    assert.ok(!r.log.some((l) => l.startsWith('STARTED ')));
    // GM3(꺼 둔 서버의 갈래): 설치 표시를 걷지 못하면 성공으로 끝내지 않는다(표시가 남아 서비스는 돌지 않는다). 다음 설치가 걷는다.
    판.sd('fail-rm-off.install');
    const 못걷음 = 판.설치하기(묶음);
    assert.notEqual(못걷음.code, 0);
    assert.ok(못걷음.log.some((l) => l.startsWith('RM-FAIL ') && l.endsWith('/etc/synk-collect/off.install')), 못걷음.log.join('\n'));
    assert.match(못걷음.err, /다시 켜지 못했다\(설치 표시\(\S+\/etc\/synk-collect\/off\.install\)를 걷지 못함\)/);
    assert.ok(판.있나('etc/synk-collect/off.install') && 판.글('etc/synk-collect/off') === 끈글 && !못걷음.log.some((l) => l.startsWith('STARTED ')));
    assert.match(판.마지막(), / 결과=실패 단계=resume /);
    fs.rmSync(판.p('sd/fail-rm-off.install'));
    const 이어 = 판.설치하기(묶음);
    assert.equal(이어.code, 0, 이어.err);
    assert.ok(!판.있나('etc/synk-collect/off.install') && 판.글('etc/synk-collect/off') === 끈글, '다음 설치가 표시를 걷고 꺼진 채 둔다');
    const 켬 = 판.설치하기(묶음, { 켜기: true });
    assert.equal(켬.code, 0, 켬.err);
    assert.ok(!판.있나('etc/synk-collect/off'));
    for (const u of 깨우개) assert.equal(판.상태(u), 'active', u);
    // 앞선 설치가 남긴 설치 표시가 있을 때 멈춤이 실패하면 그 표시를 걷지 않는다(검증을 마치지 않은 설치의 몫).
    fs.writeFileSync(판.p('etc/synk-collect/off.install'), 'install install-all 2026-12-04 01:00:00 KST pid 77\n');
    판.sd('fail-stop-synk-collect-lane@grok.timer');
    const 실패 = 판.설치하기(묶음);
    assert.notEqual(실패.code, 0);
    assert.match(실패.err, /앞선 설치가 남긴 설치 표시는 그대로 둔다/);
    assert.ok(판.있나('etc/synk-collect/off.install') && !실패.log.some((l) => l.startsWith('STARTED ')));
  } finally { 판.done(); }
});

test('서버 준비(흉내 실행): 예전 단계 명령(pause · prepare · install-config · install-app · install-units · resume)은 없고, 바꾸는 단계는 이 설치가 멈춰 두지 않았거나 도는 회차가 있으면 아무것도 바꾸지 않는다', async () => {
  const 묶음 = await 단위묶음();
  const 판 = 셸판();
  try {
    for (const args of [['pause'], ['prepare'], ['install-config', '/tmp/x'], ['install-app', '/tmp/x', 'a'.repeat(64)], ['install-units'], ['resume']]) {
      const r = 판.run(args);
      assert.notEqual(r.code, 0, args[0]);
      assert.match(r.err, /명령: install-all /, args[0]);
    }
    // 꼴이 틀린 인자는 잠금 앞에서 거절하고, 꼴이 맞는 올린 사본은 지운다(꼴이 틀린 자리는 건드리지 않는다).
    const 밖 = 판.p('outside/x.json');
    fs.writeFileSync(밖, '{}');
    const 자리틀림 = 판.run(['install-all', 셸경로(밖), sha256('x'), '-']);
    assert.match(자리틀림.err, /올린 파일 자리 꼴이 틀리다/);
    assert.ok(fs.existsSync(밖));
    const 해시틀림 = 판.run(['install-all', 판.올림(묶음, 'bundle', 'json'), 'zz', '-']);
    assert.match(해시틀림.err, /묶음 sha256 꼴이 틀리다/);
    // GM9: 인자가 모자라거나 남아도 꼴이 맞는 올린 사본(묶음 · 설정)은 지운다(개수를 보기 전에 지울 목록에 넣는다).
    const 개수틀림 = /install-all <묶음> <sha256> <설정 파일 또는 -> \[enable\]\. 아무것도 바꾸지 않았다/;
    const 모자람 = 판.run(['install-all', 판.올림(묶음, 'bundle', 'json'), sha256(묶음)]);
    assert.notEqual(모자람.code, 0);
    assert.match(모자람.err, 개수틀림);
    const 넘침 = 판.run(['install-all', 판.올림(묶음, 'bundle', 'json'), sha256(묶음), 판.올림('{}', 'config', 'json'), 'enable', 'x']);
    assert.notEqual(넘침.code, 0);
    assert.match(넘침.err, 개수틀림);
    assert.deepEqual(판.올린것남음(), []);
    assert.deepEqual(판.log().filter((l) => /^(systemd-tmpfiles|useradd|groupadd|install |chown|chmod|systemctl (stop|start|daemon-reload)|flock)/.test(l)), [], '아무것도 바꾸지 않았다');
    // 도는 회차가 멈춤 뒤에 다시 돌면(기다릴 때는 쉼, 준비 앞에서는 돎) 준비가 멈춘다.
    판.sd('synk-collect-lane@grok.service.ActiveState', 'inactive\nactivating\n');
    const r = 판.설치하기(묶음);
    assert.notEqual(r.code, 0);
    assert.match(r.err, /도는 회차가 있다\(synk-collect-lane@grok\.service\(activating\)\)\. 아무것도 바꾸지 않았다/);
    assert.ok(!판.있나('etc/synk-collect/push.token') && 판.있나('etc/synk-collect/off.install'));
    assert.match(판.마지막(), / 결과=실패 단계=prepare /);
  } finally { 판.done(); }
  // 멈춤을 건너뛴 사본(앞선 설치가 남긴 표시만 있음): 준비가 「이 설치가 멈춰 두지 않았다」로 멈춘다.
  const 판2 = 셸판({ 글: 바꾼글('  pause_install "$WAIT_DEFAULT"\n  stage prepare', '  stage prepare') });
  try {
    fs.writeFileSync(판2.p('etc/synk-collect/off.install'), 'install install-all 2026-12-04 01:00:00 KST pid 77\n');
    const r = 판2.설치하기(묶음);
    assert.notEqual(r.code, 0);
    assert.match(r.err, /설치 멈춤이 먼저다\(이 설치가 멈춰 두지 않았다\)\. 아무것도 바꾸지 않았다/);
    assert.deepEqual(r.log.filter((l) => /^(systemd-tmpfiles|useradd|groupadd|systemctl daemon-reload)/.test(l)), []);
  } finally { 판2.done(); }
});

test('서버 준비(흉내 실행): install-all을 단계마다 한 번씩 실패시키면 그 뒤 단계는 돌지 않고, 설치 표시가 남아 타이머가 멈춘 채이며, 멈춘 단계가 install.last에 남는다(멈춤 실패만 처음대로 켜고, 켜기 실패는 꺼진 채). 다시 켬이 중간에 실패한 설치는 다음 install-all이 이어서 끝낸다', async () => {
  const 묶음 = await 단위묶음();
  const 차례 = ['pause', 'prepare', 'install-config', 'install-app', 'install-units', 'resume', 'enable'];
  const 돌았나 = {
    pause: (판, r) => r.log.includes('systemctl stop synk-collect-lane@gpt.timer'),
    prepare: (판, r) => r.log.some((l) => l.startsWith('systemd-tmpfiles --create')),
    'install-config': (판) => 판.있나('etc/synk-collect/config.json'),
    'install-app': (판) => 판.있나('opt/synk-collect/app'),
    'install-units': (판, r) => r.log.includes('systemctl daemon-reload'),
    resume: (판, r) => r.log.some((l) => /^MARKS \S+ off=0 install=1$/.test(l) || l.startsWith('START-FAIL ')),
    enable: (판, r) => r.log.some((l) => l.startsWith('systemctl enable ')),
  };
  // 이번에 켠 단위는 실패한 뒤 모두 다시 멈췄다(켠 줄 뒤에 그 단위의 stop이 있다).
  const 켠것멈춤 = (r, 이름) => {
    const 켠것 = r.log.filter((l) => l.startsWith('STARTED ')).map((l) => l.slice(8));
    assert.ok(켠것.length, `${이름}: 켠 것이 있다`);
    for (const u of 켠것) assert.ok(r.log.lastIndexOf(`systemctl stop ${u}`) > r.log.lastIndexOf(`STARTED ${u}`), `${이름}: ${u}를 다시 멈춘다`);
  };
  // 다음 install-all이 앞선 설치 표시를 이어 쓰고 끝까지 가서 걷는다.
  const 이어서끝냄 = (판, 손잡이) => {
    fs.rmSync(판.p('sd', 손잡이));
    const 다시 = 판.설치하기(묶음);
    assert.equal(다시.code, 0, 다시.err);
    assert.ok(!판.있나('etc/synk-collect/off.install'), `${손잡이}: 이어서 걷는다`);
    for (const u of 깨우개) assert.equal(판.상태(u), 'active', `${손잡이} 뒤 이어서: ${u}`);
    assert.match(판.마지막(), / 결과=성공 단계=끝 /);
  };
  const 표 = [
    ['pause', { 차림: (판) => 판.sd('fail-stop-synk-collect-push.timer') }],
    ['prepare', { 더: { TMPFILES_RC: '73' } }],
    ['install-config', { 설정: '{"zzz":1}' }],
    // GM5: 설정 복사가 실패하면(디스크 가득) 설정 단계에서 멈춘다.
    ['install-config', { 차림: (판) => 판.sd('fail-install-config.json.new'), 확인: (판, r) => assert.match(r.err, /설정을 두지 못했다\(복사 실패\)\. 옛 설정이 그대로다/) }],
    ['install-app', { sha: 'f'.repeat(64) }],
    // GM6: app 임시 고리를 만들지 못하면 코드 단계에서 멈춘다.
    ['install-app', { 차림: (판) => 판.sd('fail-ln-app.new'), 확인: (판, r) => assert.match(r.err, /새 판 고리를 만들지 못했다\(app은 옛 판 그대로다\)/) }],
    ['install-units', { 더: { ANALYZE_RC: '1' } }],
    ['resume', { 차림: (판) => 판.sd('fail-start-synk-collect-lane@grok.timer'), 확인: (판, r) => {
      assert.match(r.out, /다시 켜지 못했다: synk-collect-lane@grok\.timer\(켜지 못함\)\. 이번에 켠 것을 다시 멈췄다/);
      켠것멈춤(r, 'fail-start');
      이어서끝냄(판, 'fail-start-synk-collect-lane@grok.timer');
    } }],
    // GF4: 켜기는 0을 냈지만 곧 inactive로 끝난 단위도 못 켠 것이다. 표시를 둔 채 켠 것을 다시 멈춘다.
    ['resume', { 차림: (판) => 판.sd('start-inactive-synk-collect-lane@grok.timer'), 확인: (판, r) => {
      assert.match(r.out, /다시 켜지 못했다: synk-collect-lane@grok\.timer\(inactive\)\. 이번에 켠 것을 다시 멈췄다/);
      켠것멈춤(r, 'start-inactive');
      이어서끝냄(판, 'start-inactive-synk-collect-lane@grok.timer');
    } }],
    // GM3: 다 켰는데 설치 표시를 걷지 못하면(읽기 전용) 성공이 아니다. 켠 것을 다시 멈추고 표시를 둔 채 실패한다.
    ['resume', { 차림: (판) => 판.sd('fail-rm-off.install'), 확인: (판, r) => {
      assert.ok(r.log.some((l) => l.startsWith('RM-FAIL ') && l.endsWith('/etc/synk-collect/off.install')), r.log.join('\n'));
      assert.match(r.out, /다 켰지만 설치 표시\(\S+\/etc\/synk-collect\/off\.install\)를 걷지 못해 이번에 켠 것을 다시 멈췄다/);
      assert.match(r.err, /다시 켜지 못했다\(설치 표시\(\S+\)를 걷지 못함\)/);
      assert.deepEqual(r.log.filter((l) => l.startsWith('STARTED ')).map((l) => l.slice(8)), 깨우개);
      켠것멈춤(r, 'fail-rm');
      이어서끝냄(판, 'fail-rm-off.install');
    } }],
    ['enable', { 차림: (판) => 판.sd('fail-enable') }],
  ];
  for (const [단계, 줄] of 표) {
    const 판 = 셸판();
    try {
      if (줄.차림) 줄.차림(판);
      const r = 판.설치하기(묶음, { 설정: 줄.설정 ?? '{"sections":["contest"]}', 켜기: true, 더: 줄.더 || {}, sha: 줄.sha });
      assert.notEqual(r.code, 0, 단계);
      assert.match(판.마지막(), new RegExp(` install-all 결과=실패 단계=${단계} 묶음=[0-9a-f]{64} 켜기=예 까닭=\\S`), 단계);
      assert.deepEqual(판.올린것남음(), [], `${단계}: 올린 사본은 지운다`);
      const i = 차례.indexOf(단계);
      for (const 앞 of 차례.slice(0, i)) assert.ok(돌았나[앞](판, r), `${단계} 실패: 앞 단계 ${앞}는 돌았다`);
      for (const 뒤 of 차례.slice(i + 1)) {
        if (단계 === 'pause' && 뒤 === 'resume') continue; // 멈춤 실패의 되돌림은 아래에서 본다
        assert.ok(!돌았나[뒤](판, r), `${단계} 실패: 뒤 단계 ${뒤}는 돌지 않는다`);
      }
      if (단계 === 'pause') {
        assert.ok(!판.있나('etc/synk-collect/off.install') && !판.있나('etc/synk-collect/off'), '멈춤 실패는 처음대로 둔다');
        for (const u of 깨우개) assert.equal(판.상태(u), 'active', `pause: ${u}를 다시 켠다`);
      } else if (단계 === 'enable') {
        assert.ok(판.있나('etc/synk-collect/off') && !판.있나('etc/synk-collect/off.install'), '켜기 실패: 설치는 끝났고 꺼짐 표시를 둔다');
        for (const u of 깨우개) assert.equal(판.상태(u), 'inactive', `enable: ${u}가 멈춰 있다`);
      } else {
        assert.ok(판.있나('etc/synk-collect/off.install'), `${단계}: 설치 표시가 남는다`);
        assert.ok(!판.있나('etc/synk-collect/off'), `${단계}: 사람의 꺼짐 표시는 만들지 않는다`);
        for (const u of 깨우개) assert.equal(판.상태(u), 'inactive', `${단계}: ${u}가 멈춰 있다`);
      }
      assert.deepEqual(판.샌것(), [], 단계);
      if (줄.확인) 줄.확인(판, r);
    } finally { 판.done(); }
  }
});

test('서버 준비(흉내 실행): 설정 복사 · 이름 바꾸기나 app 고리 만들기 · 바꾸기가 실패하면(디스크 가득 · 읽기 전용) 그 단계에서 멈추고 옛 설정 · 옛 판이 그대로이며 임시 파일을 남기지 않는다. 다음 install-all이 끝낸다', async () => {
  const 묶음 = await 단위묶음(), 새묶음 = await 단위묶음('test-2');
  const 판 = 셸판();
  try {
    const 처음 = 판.설치하기(묶음, { 설정: '{"sections":["contest"]}' });
    assert.equal(처음.code, 0, 처음.err);
    const 옛판 = sha256(묶음).slice(0, 16);
    assert.equal(판.고리('opt/synk-collect/app'), 옛판);
    for (const [손잡이, 단계, 까닭] of [
      ['fail-install-config.json.new', 'install-config', /설정을 두지 못했다\(복사 실패\)\. 옛 설정이 그대로다/],
      ['fail-mv-config.json', 'install-config', /설정을 바꾸지 못했다\(이름 바꾸기 실패\)\. 옛 설정이 그대로다/],
      ['fail-ln-app.new', 'install-app', /새 판 고리를 만들지 못했다\(app은 옛 판 그대로다\)/],
      ['fail-mv-app', 'install-app', /app 고리를 바꾸지 못했다\(app은 옛 판 그대로다\)/],
    ]) {
      판.sd(손잡이);
      const r = 판.설치하기(새묶음, { 설정: '{"sections":["info"]}' });
      fs.rmSync(판.p('sd', 손잡이));
      assert.notEqual(r.code, 0, 손잡이);
      assert.match(r.err, 까닭, 손잡이);
      assert.match(판.마지막(), new RegExp(` 결과=실패 단계=${단계} `), 손잡이);
      if (단계 === 'install-config') assert.equal(판.글('etc/synk-collect/config.json'), '{"sections":["contest"]}', `${손잡이}: 옛 설정이 그대로`);
      assert.equal(판.고리('opt/synk-collect/app'), 옛판, `${손잡이}: app은 옛 판 그대로`);
      assert.ok(!판.있나('etc/synk-collect/config.json.new') && !판.있나('opt/synk-collect/app.new'), `${손잡이}: 임시 파일 · 고리를 남기지 않는다`);
      assert.ok(!r.log.includes('systemctl daemon-reload'), `${손잡이}: 단위 단계로 가지 않는다`);
      assert.ok(판.있나('etc/synk-collect/off.install'), `${손잡이}: 설치 표시가 남아 서비스는 돌지 않는다`);
      assert.deepEqual(판.올린것남음(), [], `${손잡이}: 올린 사본은 지운다`);
    }
    const 끝 = 판.설치하기(새묶음, { 설정: '{"sections":["info"]}' });
    assert.equal(끝.code, 0, 끝.err);
    assert.equal(판.고리('opt/synk-collect/app'), sha256(새묶음).slice(0, 16));
    assert.equal(판.글('etc/synk-collect/config.json'), '{"sections":["info"]}');
    assert.ok(!판.있나('etc/synk-collect/off.install'));
    for (const u of 깨우개) assert.equal(판.상태(u), 'active', u);
  } finally { 판.done(); }
});

test('서버 준비(흉내 실행): 도구 바꾸기가 다시 켜지 못하고 남긴 설치 표시는 그 도구 바꾸기의 것이라 --확인 · --켜기가 그렇게 알리고, 같은 도구 바꾸기 · 다른 도구 바꾸기 · --실행이 이어받아 끝에 다시 켜며 걷는다. install-all이 남긴 표시(주인을 읽지 못하는 표시 포함)는 도구 바꾸기가 걷지 않는다', async () => {
  const 묶음 = await 단위묶음();
  const 판 = 셸판();
  try {
    const m = 뮤즈파일(판, '1.4.25-R9361.1');
    const 표시 = () => (판.있나('etc/synk-collect/off.install') ? 판.글('etc/synk-collect/off.install') : '');
    const 못읽음 = 'fail-show-synk-collect-lane@gpt.timer.UnitFileState';
    // GM4: muse를 바꾼 뒤 다시 켬에서 타이머 상태를 한 번 읽지 못한다. 바꾸기는 끝났고 install-muse의 표시가 남는다.
    판.sd(못읽음);
    const r1 = 뮤즈넣기(판, m);
    fs.rmSync(판.p('sd', 못읽음));
    assert.notEqual(r1.code, 0);
    assert.match(r1.err, /바꾸기\(끝 코드 0\) 뒤 다시 켜지 못했다\(켤 단위의 상태를 읽지 못함\)\. .*같은 도구 바꾸기나 --실행을 다시 하면 이어받아 다시 켠다/);
    assert.match(표시(), /^install install-muse \d{4}-\d\d-\d\d \d\d:\d\d:\d\d \S+ pid \d+\n$/);
    assert.equal(판.고리('opt/synk-collect/muse'), m.폴더, '바꾸기는 끝났다');
    for (const u of 깨우개) assert.equal(판.상태(u), 'inactive', u);
    assert.match(판.run(['status']).out, /^도구 바꾸기가 다시 켜지 못해 멈춰 있음\(\S+: install install-muse .*같은 도구 바꾸기나 --실행을 다시 하면 이어받아 다시 켠다\. --켜기는 거절한다\)$/m);
    const 켬 = 판.run(['enable']);
    assert.notEqual(켬.code, 0);
    assert.match(켬.err, /도구 바꾸기\(install-muse\)가 다시 켜지 못하고 남긴 설치 표시가 있어 켜지 않는다/);
    assert.ok(!켬.log.some((l) => /^(ENABLED|STARTED) /.test(l)) && !판.있나('etc/synk-collect/off'));
    // 같은 도구 바꾸기를 다시 하면 이어받아 검증을 마친 뒤 다시 켜며 표시를 걷는다(다시 켜지 않고 0으로 끝나 멈춘 채 두지 않는다).
    const r2 = 뮤즈넣기(판, m);
    assert.equal(r2.code, 0, r2.err);
    assert.match(r2.out, /앞선 도구 바꾸기\(install-muse\)가 다시 켜지 못하고 남긴 설치 표시를 이어받는다/);
    assert.equal(표시(), '');
    for (const u of 깨우개) assert.equal(판.상태(u), 'active', u);

    // 다른 도구 바꾸기의 표시는 install-all이 이어받아 제 것으로 바꿔 쓴다. 그 install-all이 중간에 멈추면 표시는 install-all의 것이라
    // 도구 바꾸기가 걷지 않는다(검증을 마치지 않은 코드 · 단위로 돌지 않게).
    판.sd(못읽음);
    const g1 = 판.run(['install-grok', '1.0.77']);
    fs.rmSync(판.p('sd', 못읽음));
    assert.notEqual(g1.code, 0);
    assert.match(표시(), /^install install-grok /);
    const 멈춘설치 = 판.설치하기(묶음, { 더: { ANALYZE_RC: '1' } });
    assert.notEqual(멈춘설치.code, 0);
    assert.match(멈춘설치.out, /앞선 도구 바꾸기\(install-grok\)가 다시 켜지 못하고 남긴 설치 표시를 이어받는다/);
    assert.match(표시(), /^install install-all /);
    const g2 = 판.run(['install-grok', '1.0.77']);
    assert.equal(g2.code, 0, g2.err);
    assert.match(g2.out, /설치 표시는 앞선 install-all의 것이라 둔다/);
    assert.match(표시(), /^install install-all /);
    assert.ok(!g2.log.some((l) => l.startsWith('STARTED ')));
    assert.match(판.run(['enable']).err, /설치가 검증을 마치지 않아 켜지 않는다/);
    // 주인을 읽지 못하는 표시(꼴이 다른 첫 줄)도 install-all의 것으로 본다.
    fs.writeFileSync(판.p('etc/synk-collect/off.install'), 'on\n');
    const g3 = 판.run(['install-grok', '1.0.77']);
    assert.equal(g3.code, 0, g3.err);
    assert.equal(표시(), 'on\n');
    const 끝 = 판.설치하기(묶음);
    assert.equal(끝.code, 0, 끝.err);
    assert.equal(표시(), '');
    for (const u of 깨우개) assert.equal(판.상태(u), 'active', u);
  } finally { 판.done(); }
});

test('서버 준비(흉내 실행): 끄기는 타이머 · 경로를 끄지 못했거나 끈 뒤에도 돌거나 상태를 읽지 못한 단위가 있으면 그 단위를 알리며 실패하고 꺼짐 표시는 둔다. 나머지 단위는 끝까지 끄고, 아직 없는 단위(첫 설치 앞)는 건너뛴다', () => {
  for (const [이름, 차림, 까닭] of [
    ['끄기 등록 실패', (판) => 판.sd('fail-disable-synk-collect-push.timer'), /synk-collect-push\.timer\(끄지 못함\)/],
    ['끈 뒤에도 돎', (판) => 판.sd('stuck-synk-collect-screen.path'), /synk-collect-screen\.path\(active\)/],
    ['서비스를 멈추지 못함', (판) => 판.sd('fail-stop-synk-collect-lane@gpt.service'), /synk-collect-lane@gpt\.service\(멈추지 못함\)/],
    ['상태를 읽지 못함', (판) => 판.sd('fail-show-synk-collect-lane@grok.timer.UnitFileState'), /synk-collect-lane@grok\.timer\(상태를 읽지 못함\)/],
  ]) {
    const 판 = 셸판();
    try {
      차림(판);
      const r = 판.run(['disable']);
      assert.notEqual(r.code, 0, 이름);
      assert.match(r.err, /끄지 못한 단위가 있다: /, 이름);
      assert.match(r.err, 까닭, 이름);
      assert.match(r.err, /꺼짐 표시\(\S+\)는 두어 서비스는 새로 돌지 않는다/, 이름);
      assert.match(판.글('etc/synk-collect/off'), /^disable \d+\n$/, `${이름}: 꺼짐 표시를 둔다`);
      assert.ok(r.log.includes('DISABLED synk-collect-lane@muse.timer') && r.log.includes('systemctl stop synk-collect-push.service'), `${이름}: 나머지는 끝까지 끈다`);
    } finally { 판.done(); }
  }
  const 첫 = 셸판({ 첫설치: true });
  try {
    const r = 첫.run(['disable']);
    assert.equal(r.code, 0, r.err);
    assert.ok(첫.있나('etc/synk-collect/off'));
    assert.ok(!r.log.some((l) => l.startsWith('systemctl disable ')), '없는 단위는 끄지 않는다');
  } finally { 첫.done(); }
});

test('서버 준비(흉내 실행): 설치가 잠금을 쥔 채 도는 동안 겹쳐 부른 도구 바꾸기 · 켜기 · 설치는 75로 끝나고 아무것도 바꾸지 않으며(올린 사본은 지운다), --확인은 쥔 쪽을 보인다. 앞 설치가 끝나면 잠금이 풀린다(리눅스는 실제 flock, Git Bash는 쥔 프로세스 번호로 같은 규칙을 흉내)', async () => {
  const 묶음 = await 단위묶음();
  const 판 = 셸판();
  let A = null;
  try {
    // 앞 설치: 준비 단계(tmpfiles)에서 잠금을 쥔 채 머문다.
    A = 판.띄움(['install-all', 판.올림(묶음, 'bundle', 'json'), sha256(묶음), '-'], { HOLD_AT: 'tmpfiles' });
    const 시작 = Date.now();
    while (!판.있나('sd/holding')) {
      assert.ok(A.도나(), '앞 설치가 준비 단계에 닿기 전에 끝났다');
      assert.ok(Date.now() - 시작 < 150000, '앞 설치가 준비 단계에 닿지 않았다');
      await new Promise((r) => setTimeout(r, 100));
    }
    const 앞표시 = 판.글('etc/synk-collect/off.install');
    const 쥔쪽 = /^ERROR 다른 설치 명령이 서버에서 돌고 있다\(install-all, \d{4}-\d\d-\d\d \d\d:\d\d:\d\d \S+부터 \d+분째, pid \d+\)\. 아무것도 바꾸지 않았다/m;
    const 뒤묶음 = 판.올림(묶음, 'bundle', 'json');
    for (const [이름, r] of [
      ['install-grok', 판.run(['install-grok', '1.0.77'])],
      ['enable', 판.run(['enable'])],
      ['install-all', 판.run(['install-all', 뒤묶음, sha256(묶음), '-', 'enable'])],
    ]) {
      assert.equal(r.code, 75, `${이름}: ${r.err}`);
      assert.match(r.err, 쥔쪽, 이름);
      assert.deepEqual(r.log.filter((l) => /^(systemctl|STARTED|ENABLED|systemd-tmpfiles|useradd|curl|runuser|tool )/.test(l)), [], `${이름}: 아무것도 바꾸지 않았다`);
    }
    assert.ok(!fs.existsSync(판.p('tmp', path.basename(뒤묶음))), '거절된 설치가 올린 사본은 지운다');
    assert.equal(판.글('etc/synk-collect/off.install'), 앞표시, '앞 설치의 표시를 건드리지 않는다');
    assert.ok(!판.있나('etc/synk-collect/off'), '켜기가 꺼짐 표시를 두지 않았다');
    assert.match(판.run(['status']).out, /^설치 명령이 돌고 있다\(install-all, /m);
    fs.writeFileSync(판.p('sd/release'), '');
    const a = await A.끝();
    assert.equal(a.code, 0, a.err);
    assert.match(판.마지막(), / install-all 결과=성공 단계=끝 /);
    assert.ok(!판.있나('etc/synk-collect/off.install'));
    for (const u of 깨우개) assert.equal(판.상태(u), 'active', u);
    const 켬 = 판.run(['enable']);
    assert.equal(켬.code, 0, `앞 설치가 끝나면 잠금이 풀린다: ${켬.err}`);
  } finally {
    if (A && A.도나()) {
      fs.writeFileSync(판.p('sd/release'), '');
      await Promise.race([A.끝(), new Promise((r) => setTimeout(r, 30000))]);
      if (A.도나()) A.죽임();
    }
    판.done();
  }
});

test('서버 준비(흉내 실행): 잠금을 다른 설치 명령이 쥐고 있으면 상태를 바꾸는 명령 여섯은 아무것도 바꾸지 않고 누가 언제부터 쥐었는지 보이며 끝난다(75, 올린 사본은 지운다). 끄기와 --확인은 돈다', async () => {
  const 묶음 = await 단위묶음();
  const 판 = 셸판();
  try {
    const 시작 = Math.floor(Date.now() / 1000) - 12 * 60 - 5;
    fs.mkdirSync(판.p('run/synk-collect-install'), { recursive: true });
    fs.writeFileSync(판.p('run/synk-collect-install/lock'), `install-all ${시작} 4321\n`);
    판.sd('flock-busy');
    const 쥔쪽 = 'install-all, \\d{4}-\\d\\d-\\d\\d \\d\\d:\\d\\d:\\d\\d \\S+부터 1[23]분째, pid 4321';
    const A = 코덱스꾸러미(판, '1.0.0');
    const 결과 = [
      ['install-all', 판.설치하기(묶음, { 설정: '{"sections":["contest"]}', 켜기: true })],
      ['install-codex', 코덱스넣기(판, A)],
      ['install-grok', 판.run(['install-grok', '1.0.77'])],
      ['install-muse', 뮤즈넣기(판, 뮤즈파일(판, '1.4.25-R9361.1'))],
      ['install-gpt-auth', 판.run(['install-gpt-auth', 'bake1'], { SYNK_AUTH_B64: 로그인(1).toString('base64') })],
      ['enable', 판.run(['enable'])],
    ];
    for (const [이름, r] of 결과) {
      assert.equal(r.code, 75, `${이름}: ${r.err}`);
      assert.match(r.err, new RegExp(`^ERROR 다른 설치 명령이 서버에서 돌고 있다\\(${쥔쪽}\\)\\. 아무것도 바꾸지 않았다\\. 그 명령이 끝난 뒤 다시 하고, 진행은 --확인으로 본다$`, 'm'), 이름);
      assert.deepEqual(r.log.filter((l) => /^(systemctl|STARTED|ENABLED|systemd-tmpfiles|useradd|curl|runuser|tool )/.test(l)), [], `${이름}: 아무것도 바꾸지 않았다`);
    }
    assert.ok(!판.있나('etc/synk-collect/off.install') && !판.있나('etc/synk-collect/off') && !판.있나('etc/synk-collect/install.last'));
    assert.deepEqual(판.올린것남음(), [], '잠금을 못 잡아도 올린 사본은 지운다');
    assert.deepEqual(받던자리(판), [], 'muse를 받기 시작하지 않는다');
    assert.equal(판.글('run/synk-collect-install/lock'), `install-all ${시작} 4321\n`, '쥔 쪽의 주인 줄을 건드리지 않는다');
    const 확인 = 판.run(['lock-check']);
    assert.equal(확인.code, 75);
    assert.match(확인.err, new RegExp(`다른 설치 명령이 서버에서 돌고 있다\\(${쥔쪽}\\)`));
    const 상태 = 판.run(['status']);
    assert.equal(상태.code, 0, 상태.err);
    assert.match(상태.out, new RegExp(`^설치 명령이 돌고 있다\\(${쥔쪽}\\)$`, 'm'));
    const 끔 = 판.run(['disable']);
    assert.equal(끔.code, 0, 끔.err);
    assert.ok(판.있나('etc/synk-collect/off'));
    // 잠금이 풀렸는데 마지막 설치가 「도는중」이면(강제 종료) --확인이 알린다.
    fs.rmSync(판.p('sd/flock-busy'));
    fs.writeFileSync(판.p('run/synk-collect-install/lock'), '');
    fs.writeFileSync(판.p('etc/synk-collect/install.last'), `2026-12-04 01:00:00 KST install-all 결과=도는중 단계=install-app 묶음=${'a'.repeat(64)} 켜기=아니오 pid=4321\n`);
    assert.equal(판.run(['lock-check']).code, 0);
    assert.match(판.run(['status']).out, /마지막 설치가 끝을 적지 못하고 멈췄다\(강제 종료로 보인다\)/);
  } finally { 판.done(); }
});

test('서버 준비(흉내 실행): 잠금 fd(9)와 비켜 둔 출력(7 · 8)은 받은 도구 · node에 넘기지 않는다. 닫지 않는 사본은 걸린다', async () => {
  const 묶음 = await 단위묶음();
  for (const [이름, 글] of [['원문', 준비글()], ['닫지 않음', 바꾼글('nofd() { "$@" 7>&- 8>&- 9>&-; }', 'nofd() { "$@"; }')]]) {
    const 판 = 셸판({ 글 });
    try {
      const r1 = 판.설치하기(묶음, { 설정: '{"sections":["contest"]}' });
      assert.equal(r1.code, 0, `${이름}: ${r1.err}`);
      const r2 = 코덱스넣기(판, 코덱스꾸러미(판, '1.0.0'));
      assert.equal(r2.code, 0, `${이름}: ${r2.err}`);
      const 샌 = 판.샌것();
      if (이름 === '원문') assert.deepEqual(샌, [], 이름);
      else {
        assert.ok(샌.includes('LOCKFD node 9'), 샌.join('\n'));
        assert.ok(샌.some((l) => /^LOCKFD runuser synk-collect-gpt \S+ 9$/.test(l)), 샌.join('\n'));
      }
    } finally { 판.done(); }
  }
});

test('서버 준비(흉내 실행): 받은 도구의 HOME은 그 도구를 돌리는 사용자가 만든 자리다(흉내 runuser가 주인을 본다). root가 만든 임시 폴더를 넘기는 사본은 걸린다', () => {
  const 원문 = 준비글();
  const 변형 = 바꾼글('home=$(cd / && nofd runuser -u "$user" -- mktemp -d /tmp/synk-collect-tool.XXXXXX) || return 1', 'home=$(mktemp -d /tmp/synk-collect-tool.XXXXXX) || return 1', 원문);
  for (const [이름, 글] of [['원문', 원문], ['root가 만든 HOME', 변형]]) {
    const 판 = 셸판({ 글 });
    try {
      const r = 코덱스넣기(판, 코덱스꾸러미(판, '1.0.0'));
      if (이름 === '원문') {
        assert.equal(r.code, 0, r.err);
        assert.ok(r.log.some((l) => l.startsWith('tool synk-collect-gpt ')));
        assert.deepEqual(판.샌것(), []);
      } else {
        assert.notEqual(r.code, 0, 이름);
        assert.ok(r.log.includes('HOME-OWNER synk-collect-gpt HOME 주인=root'), r.log.join('\n'));
        assert.ok(!판.있나('opt/synk-collect/codex'), '검증이 실패하면 고리를 만들지 않는다');
      }
    } finally { 판.done(); }
  }
});

test('흉내 주인 기록(GF8): 자리에 빈칸이 들어도 셸의 own · owner_of와 시험의 주인 적기 · 읽기가 같은 꼴(「주인 자리」, 자리는 줄 끝까지)로 그대로 읽는다', () => {
  bash있음();
  const T = fs.mkdtempSync(path.join(os.tmpdir(), 'synk collect owner '));
  try {
    fs.mkdirSync(path.join(T, 'sd'));
    const 뿌리 = 셸경로(T);
    const 자리 = `${뿌리}/var/lib/Synk Test/home`, 시험자리 = `${뿌리}/var/lib/Synk Test/muse home`;
    // 시험(셸판의 주인)이 적는 꼴의 줄.
    fs.appendFileSync(path.join(T, 'sd', 'owners'), `synk-collect-muse ${시험자리}\n`);
    // 흉내글은 윈도 명령 줄 길이를 넘으므로 bash -c가 아니라 파일로 돌린다.
    const 글자리 = path.join(T, 'owner check.sh');
    fs.writeFileSync(글자리, `${흉내글}\nset -eu\nown synk-collect-gpt "$1"\nown root "$1 old"\nown synk-collect-grok "$1 old"\nprintf '%s|' "$(owner_of "$1")" "$(owner_of "$1 old")" "$(owner_of "$2")" "$(owner_of "$1 x")" "$(owner_of "${뿌리}/var/lib/Synk")"\n`);
    const r = spawnSync(BASH, [셸경로(글자리), 자리, 시험자리], { encoding: 'utf8', windowsHide: true, timeout: 60000, env: { ...process.env, SYNK_T: 뿌리 } });
    assert.equal(r.status, 0, r.stderr);
    assert.equal(r.stdout, 'synk-collect-gpt|synk-collect-grok|synk-collect-muse|||', '빈칸이 든 자리를 통째로 맞추고, 같은 자리는 나중 줄이 이긴다');
    const 기록 = fs.readFileSync(path.join(T, 'sd', 'owners'), 'utf8');
    assert.equal(기록, `synk-collect-muse ${시험자리}\nsynk-collect-gpt ${자리}\nroot ${자리} old\nsynk-collect-grok ${자리} old\n`);
    // 시험의 주인 읽기(muse 로그인 시험과 같은 식)도 셸이 적은 줄을 그대로 읽는다.
    const 주인 = (x) => 기록.split('\n').filter((l) => l.slice(l.indexOf(' ') + 1) === x).map((l) => l.slice(0, l.indexOf(' '))).at(-1);
    assert.equal(주인(자리), 'synk-collect-gpt');
    assert.equal(주인(`${자리} old`), 'synk-collect-grok');
  } finally { fs.rmSync(T, { recursive: true, force: true }); }
});

test('서버 준비(흉내 실행): 연결이 끊겨 출력이 닫히고 HUP을 받아도 install-all은 끝까지 가서 결과를 install.last에 남기고, --확인이 결과와 마지막 출력을 보인다', async () => {
  const 묶음 = await 단위묶음();
  const 판 = 셸판();
  try {
    판.sd('synk-collect-lane@gpt.service.ActiveState', 'activating\ninactive\n');
    const r = 판.끊긴채(['install-all', 판.올림(묶음, 'bundle', 'json'), sha256(묶음), 판.올림('{"sections":["info"]}', 'config', 'json')], { HUP_ON_SLEEP: '1' });
    assert.ok(r.닫힘, '읽는 쪽이 닫힌 출력으로 돌렸다');
    assert.ok(r.log.includes('sleep 5'), '기다리는 동안 HUP을 받았다');
    assert.equal(r.code, 0);
    assert.match(판.마지막(), new RegExp(` install-all 결과=성공 단계=끝 묶음=${sha256(묶음)} 켜기=아니오$`));
    assert.ok(!판.있나('etc/synk-collect/off.install'));
    assert.equal(판.글('etc/synk-collect/config.json'), '{"sections":["info"]}');
    for (const u of 깨우개) assert.equal(판.상태(u), 'active', u);
    assert.deepEqual(판.올린것남음(), []);
    const s = 판.run(['status']);
    assert.equal(s.code, 0, s.err);
    assert.match(s.out, /^마지막 설치: .* install-all 결과=성공 단계=끝 /m);
    assert.match(s.out, /^설치 끝\(묶음 [0-9a-f]{16}\)$/m, '마지막 잠금 명령의 출력 끝을 보인다');
  } finally { 판.done(); }
});

test('서버 준비(흉내 실행): 켜기 · 다시 켬은 표시(off · off.install)를 켤 단위를 모두 켜고 active를 읽은 뒤에만 걷는다. 하나라도 못 켜거나 켜는 사이에 끄기가 들어오면 모두 다시 멈추고 꺼진 채 둔다', async () => {
  const 묶음 = await 단위묶음();
  const 판 = 셸판();
  try {
    assert.equal(판.run(['disable']).code, 0);
    const 켬 = 판.run(['enable']);
    assert.equal(켬.code, 0, 켬.err);
    assert.deepEqual(켬.log.filter((l) => l.startsWith('MARKS ')), 깨우개.map((u) => `MARKS ${u} off=1 install=0`), '켜는 동안 꺼짐 표시가 서비스를 막는다');
    assert.ok(!판.있나('etc/synk-collect/off'));
    // 하나라도 못 켜면 켤 단위를 모두 멈추고 꺼진 채 둔다.
    판.sd('fail-start-synk-collect-push.timer');
    const 실패 = 판.run(['enable']);
    assert.notEqual(실패.code, 0);
    assert.match(실패.err, /켜지 못했다: synk-collect-push\.timer\(켜지 못함\)\. 켤 단위를 모두 다시 멈추고 꺼진 채 둔다/);
    assert.ok(판.있나('etc/synk-collect/off'));
    for (const u of 깨우개) assert.equal(판.상태(u), 'inactive', u);
    fs.rmSync(판.p('sd/fail-start-synk-collect-push.timer'));
    // GF4: 켜기가 0을 냈지만 active가 되지 않은(곧 inactive로 끝난) 단위도 못 켠 것으로 보고, 켤 단위를 모두 다시 멈추고 꺼진 채 둔다.
    판.sd('start-inactive-synk-collect-screen.timer');
    const 안돎 = 판.run(['enable']);
    assert.notEqual(안돎.code, 0);
    assert.match(안돎.err, /켜지 못했다: synk-collect-screen\.timer\(inactive\)\. 켤 단위를 모두 다시 멈추고 꺼진 채 둔다/);
    assert.ok(안돎.log.includes('STARTED synk-collect-screen.timer'), '켜기는 불렀다');
    assert.ok(판.있나('etc/synk-collect/off'));
    for (const u of 깨우개) assert.equal(판.상태(u), 'inactive', u);
    fs.rmSync(판.p('sd/start-inactive-synk-collect-screen.timer'));
    // 켜는 사이에 끄기가 들어오면(끄기는 잠금 없이 돈다) 켠 것을 다시 멈추고 끄기의 표시를 둔다.
    const 겹침 = 판.run(['enable'], { DISABLE_ON_START: '1' });
    assert.ok(겹침.log.includes('RACE-DISABLE'));
    assert.notEqual(겹침.code, 0);
    assert.match(겹침.err, /켜는 사이에 끄기가 들어왔다/);
    assert.match(판.글('etc/synk-collect/off'), /^disable \d+\n$/);
    for (const u of 깨우개) assert.equal(판.상태(u), 'inactive', u);
  } finally { 판.done(); }
  // 설치의 다시 켬과 끄기가 겹친다(--실행 --켜기): 끈 뒤에 켠 단위는 꺼짐 표시가 막고, 켠 것을 다시 멈추며, 켜기는 하지 않는다.
  const 판2 = 셸판();
  try {
    const r = 판2.설치하기(묶음, { 켜기: true, 더: { DISABLE_ON_START: '1' } });
    assert.ok(r.log.includes('RACE-DISABLE'));
    const 표시 = r.log.filter((l) => l.startsWith('MARKS '));
    assert.ok(표시.length && 표시.every((l) => / off=1 /.test(l)), 표시.join('\n'));
    assert.notEqual(r.code, 0);
    assert.match(r.err, /설치 중에 끄기가 들어와 켜지 않았다/);
    assert.ok(판2.있나('etc/synk-collect/off') && !판2.있나('etc/synk-collect/off.install'));
    assert.ok(!r.log.some((l) => l.startsWith('ENABLED ')));
    for (const u of 깨우개) assert.equal(판2.상태(u), 'inactive', u);
    assert.match(판2.마지막(), / 결과=실패 단계=enable /);
  } finally { 판2.done(); }
});

test('서버 준비(흉내 실행): 검증을 마치지 않은 설치(off.install)가 있으면 켜기를 거절하고, 끄기는 그 표시를 건드리지 않으며, 그 뒤 설치가 끝나도 꺼진 채 둔다', async () => {
  const 묶음 = await 단위묶음();
  const 판 = 셸판();
  try {
    const 실패 = 판.설치하기(묶음, { 더: { ANALYZE_RC: '1' } });
    assert.notEqual(실패.code, 0);
    const 표시 = 판.글('etc/synk-collect/off.install');
    assert.match(표시, /^install install-all \d{4}-\d\d-\d\d \d\d:\d\d:\d\d \S+ pid \d+\n$/);
    const 켬 = 판.run(['enable']);
    assert.notEqual(켬.code, 0);
    assert.match(켬.err, /검증을 마치지 않아 켜지 않는다/);
    assert.ok(!켬.log.some((l) => l.startsWith('ENABLED ') || l.startsWith('STARTED ')));
    assert.ok(!판.있나('etc/synk-collect/off'), '켜기를 거절할 때 꺼짐 표시를 만들지 않는다');
    const 끔 = 판.run(['disable']);
    assert.equal(끔.code, 0, 끔.err);
    assert.equal(판.글('etc/synk-collect/off.install'), 표시, '끄기는 설치 표시를 건드리지 않는다');
    assert.ok(판.있나('etc/synk-collect/off'));
    const 마침 = 판.설치하기(묶음);
    assert.equal(마침.code, 0, 마침.err);
    assert.ok(판.있나('etc/synk-collect/off') && !판.있나('etc/synk-collect/off.install'), '설치가 끝나도 꺼진 채');
    assert.ok(!마침.log.some((l) => l.startsWith('STARTED ')));
    const 켬2 = 판.run(['enable']);
    assert.equal(켬2.code, 0, 켬2.err);
    assert.ok(!판.있나('etc/synk-collect/off'));
    assert.deepEqual(켬2.log.filter((l) => l.startsWith('ENABLED ')).map((l) => l.slice(8)), 깨우개);
  } finally { 판.done(); }
});

test('서버 준비(흉내 실행): root는 서비스 사용자가 바꿀 수 있는 수집함 경로를 따라가며 권한을 바꾸지 않는다(준비 도중 고리로 바꿔치기해도)', async () => {
  const 묶음 = await 단위묶음();
  const 판 = 셸판();
  try {
    const r = 판.설치하기(묶음, { 더: {
      RACE_LINK: 셸경로(판.p('srv/synk-collect/state')), RACE_TARGET: 셸경로(판.p('outside/state')), RACE_WHEN: 셸경로(판.p('srv/synk-collect')),
    } });
    assert.ok(r.log.some((l) => l.startsWith('RACE ')), '바꿔치기가 일어났다');
    assert.deepEqual(r.log.filter((l) => l.startsWith('LINK-FOLLOW')), [], 'root가 고리를 따라가 권한 · 주인을 바꾸지 않는다');
    assert.notEqual(r.code, 0, '고리가 끼어 있으면 준비가 멈춘다');
    assert.match(r.out + r.err, /already exists and is not a directory/);
    assert.ok(!판.있나('etc/synk-collect/push.token'), '뒤 단계로 가지 않는다');
    assert.ok(판.있나('etc/synk-collect/off.install'), '멈춘 채 둔다');
  } finally { 판.done(); }
});

test('서버 준비(흉내 실행): codex는 같은 판을 다시 깔아도 쓰는 폴더를 지우지 않고, 새 판은 새 폴더에 깐 뒤 고리만 바꾸며, 검증이 실패하면 아무것도 바꾸지 않는다. 검증은 GPT 줄 사용자로만 돌린다', () => {
  const 판 = 셸판();
  try {
    const A = 코덱스꾸러미(판, '1.0.0'), B = 코덱스꾸러미(판, '1.0.1'), C = 코덱스꾸러미(판, '1.0.2');
    const r1 = 코덱스넣기(판, A);
    assert.equal(r1.code, 0, r1.err);
    assert.equal(판.고리('opt/synk-collect/codex'), A.폴더);
    assert.equal(판.글(`opt/synk-collect/${A.폴더}/.installed`).trim(), A.integrity);
    const 쓰는중 = 판.p(`opt/synk-collect/${A.폴더}/bin/돌고있는-회차가-쓰는-파일`);
    fs.writeFileSync(쓰는중, 'x');
    const r2 = 코덱스넣기(판, A);
    assert.equal(r2.code, 0, r2.err);
    assert.ok(fs.existsSync(쓰는중), '같은 판을 다시 깔아도 쓰는 폴더를 지우지 않는다');
    assert.equal(판.고리('opt/synk-collect/codex'), A.폴더);
    const r3 = 코덱스넣기(판, B);
    assert.equal(r3.code, 0, r3.err);
    assert.equal(판.고리('opt/synk-collect/codex'), B.폴더);
    assert.ok(fs.existsSync(쓰는중), '새 판으로 바꿔도 옛 폴더는 그대로 둔다(도는 회차가 끝까지 쓴다)');
    for (const r of [r1, r2, r3]) {
      assert.ok(r.log.includes('systemctl stop synk-collect-lane@gpt.timer'), '바꾸기 전에 멈춘다');
      assert.deepEqual(r.log.filter((l) => l.startsWith('STARTED ')).map((l) => l.slice(8)), 깨우개, '바꾼 뒤 처음대로 켠다');
    }
    const r4 = 코덱스넣기(판, C, { FAKE_TOOL_RC: '3' });
    assert.notEqual(r4.code, 0);
    assert.match(r4.err, /--version에서 실패/);
    assert.equal(판.고리('opt/synk-collect/codex'), B.폴더, '검증이 실패하면 고리를 바꾸지 않는다');
    assert.ok(!판.있나(`opt/synk-collect/${C.폴더}`), '실패한 새 폴더는 치운다');
    assert.ok(!판.있나('etc/synk-collect/off') && !판.있나('etc/synk-collect/off.install') && r4.log.some((l) => l.startsWith('STARTED ')), '실패해도 처음대로 켠다');
    fs.rmSync(판.p(`opt/synk-collect/${B.폴더}/.installed`));
    const r5 = 코덱스넣기(판, B);
    assert.notEqual(r5.code, 0);
    assert.match(r5.err, /깔림 표시가 없다/);
    assert.equal(판.고리('opt/synk-collect/codex'), B.폴더);
    assert.ok(판.있나(`opt/synk-collect/${B.폴더}/bin/codex`), '쓰는 폴더는 손대지 않는다');
    const 도구 = 판.log().filter((l) => l.startsWith('tool '));
    assert.ok(도구.length >= 4, 도구.join('\n'));
    assert.deepEqual(도구.filter((l) => !l.startsWith('tool synk-collect-gpt ')), [], '받은 codex는 GPT 줄 사용자로만 돌린다');
    // GM8: 받은 도구는 60초 한도에 TERM 뒤 10초면 KILL하는 시한을 붙여 돌린다(TERM을 무시해도 잠금 · 표시를 쥔 채 멈추지 않게).
    const 돌림 = 판.log().filter((l) => l.startsWith('runuser synk-collect-gpt env -i ') && l.endsWith('/bin/codex --version'));
    assert.ok(돌림.length >= 4 && 돌림.every((l) => / timeout -k 10 60 \S+\/bin\/codex --version$/.test(l)), 돌림.join('\n'));
    assert.deepEqual(준비글().match(/\btimeout\s+\S+/g), ['timeout -k'], '서버 준비 글의 timeout은 모두 KILL 시한이 있는 TOOL_TIMEOUT 하나다');
    assert.deepEqual(판.올린것남음(), [], '올린 꾸러미는 성공이든 실패든 지운다');
    assert.deepEqual(판.샌것(), []);
  } finally { 판.done(); }
});

test('서버 준비(흉내 실행): 12-03 앞 설치가 남긴 진짜 codex · grok 폴더는 지우지 않고 -legacy-로 비켜 둔 뒤 고리로 바꾼다', () => {
  const 판 = 셸판();
  try {
    for (const [d, f] of [['opt/synk-collect/codex/bin', 'codex'], ['opt/synk-collect/grok', 'grok']]) {
      fs.mkdirSync(판.p(d), { recursive: true });
      fs.writeFileSync(판.p(`${d}/${f}`), '예전 판');
    }
    const A = 코덱스꾸러미(판, '1.0.0');
    const r1 = 코덱스넣기(판, A);
    assert.equal(r1.code, 0, r1.err);
    assert.equal(판.고리('opt/synk-collect/codex'), A.폴더);
    const r2 = 판.run(['install-grok', '1.0.77'], { GROK_BODY: 'a' });
    assert.equal(r2.code, 0, r2.err);
    assert.match(판.고리('opt/synk-collect/grok'), /^grok-1\.0\.77-[0-9a-f]{12}$/);
    const 남은 = fs.readdirSync(판.p('opt/synk-collect'));
    const 코덱스옛 = 남은.filter((f) => /^codex-legacy-\d{8}T\d{6}Z$/.test(f));
    const 그록옛 = 남은.filter((f) => /^grok-legacy-\d{8}T\d{6}Z$/.test(f));
    assert.equal(코덱스옛.length, 1, 남은.join(' '));
    assert.equal(그록옛.length, 1, 남은.join(' '));
    assert.equal(판.글(`opt/synk-collect/${코덱스옛[0]}/bin/codex`), '예전 판', '예전 폴더는 지우지 않고 비켜 둔다');
    assert.equal(판.글(`opt/synk-collect/${그록옛[0]}/grok`), '예전 판');
    assert.deepEqual(남은.filter((f) => f.endsWith('.new')), [], '임시 고리가 남지 않는다');
    assert.match(r1.out, /예전 codex 폴더는 .*codex-legacy-/);
  } finally { 판.done(); }
});

test('서버 준비(흉내 실행): 받은 grok도 같은 파일은 다시 받아도 쓰는 폴더를 지우지 않고, 설치 검증과 상태 확인(--확인)은 그 도구의 줄 사용자로만 돌린다', () => {
  const 판 = 셸판();
  try {
    const r1 = 판.run(['install-grok', '1.0.77'], { GROK_BODY: 'a' });
    assert.equal(r1.code, 0, r1.err);
    const 첫 = 판.고리('opt/synk-collect/grok');
    assert.match(첫, /^grok-1\.0\.77-[0-9a-f]{12}$/);
    const 쓰는중 = 판.p(`opt/synk-collect/${첫}/돌고있는-회차가-쓰는-파일`);
    fs.writeFileSync(쓰는중, 'x');
    const r2 = 판.run(['install-grok', '1.0.77'], { GROK_BODY: 'a' });
    assert.equal(r2.code, 0, r2.err);
    assert.equal(판.고리('opt/synk-collect/grok'), 첫);
    assert.ok(fs.existsSync(쓰는중), '같은 파일을 다시 받아도 쓰는 폴더를 지우지 않는다');
    const r3 = 판.run(['install-grok', '1.0.77'], { GROK_BODY: 'b' });
    assert.equal(r3.code, 0, r3.err);
    const 둘 = 판.고리('opt/synk-collect/grok');
    assert.notEqual(둘, 첫);
    assert.ok(fs.existsSync(쓰는중));
    const r4 = 판.run(['install-grok', '1.0.78'], { GROK_BODY: 'c', FAKE_TOOL_RC: '2' });
    assert.notEqual(r4.code, 0);
    assert.equal(판.고리('opt/synk-collect/grok'), 둘);
    assert.deepEqual(fs.readdirSync(판.p('opt/synk-collect')).filter((f) => f.startsWith('grok-1.0.78')), [], '실패한 새 폴더는 치운다');
    const r5 = 판.run(['install-grok', '1.0.79'], { CURL_RC: '22' });
    assert.notEqual(r5.code, 0);
    assert.match(r5.err, /받지 못했다/);
    assert.equal(판.고리('opt/synk-collect/grok'), 둘, '두 주소 모두 받지 못하면 남은 조각으로 바꾸지 않는다');

    // 상태 확인: codex도 깔아 두고 본다.
    assert.equal(코덱스넣기(판, 코덱스꾸러미(판, '1.0.0')).code, 0);
    const s = 판.run(['status']);
    assert.equal(s.code, 0, s.err);
    assert.match(s.out, /^codex: fake-tool 9\.9\.9$/m);
    assert.match(s.out, /^grok: fake-tool 9\.9\.9$/m);
    const 도구 = 판.log().filter((l) => l.startsWith('tool '));
    assert.deepEqual(도구.filter((l) => !/^tool synk-collect-(gpt|grok) /.test(l)), [], 'root로 돌린 받은 도구가 없다');
    assert.ok(도구.filter((l) => /\/grok( |$)/.test(l)).every((l) => l.startsWith('tool synk-collect-grok ')), 'grok은 그록 줄 사용자로');
    assert.ok(도구.filter((l) => l.includes('/bin/codex')).every((l) => l.startsWith('tool synk-collect-gpt ')), 'codex는 GPT 줄 사용자로');
    assert.ok(s.log.some((l) => l.startsWith('tool synk-collect-grok ')) && s.log.some((l) => l.startsWith('tool synk-collect-gpt ')));
    assert.deepEqual(판.샌것(), []);
  } finally { 판.done(); }
});

test('서버 준비(흉내 실행): PC에서 받은 GPT 로그인은 멈춘 뒤 줄 사용자 권한으로 따로 둔 자리에서 검사하고 바꾸며, 검사가 실패하면 옛 로그인을 그대로 둔다', () => {
  const 판 = 셸판();
  try {
    로그인준비(판);
    const r = 판.run(['install-gpt-auth', 'bake1'], { SYNK_AUTH_B64: 로그인(1).toString('base64') });
    assert.equal(r.code, 0, r.err);
    const 자리 = 판.p('var/lib/synk-collect-gpt/.codex-bake1');
    assert.deepEqual(fs.readFileSync(path.join(자리, 'auth.json')), 로그인(1));
    assert.deepEqual(fs.readdirSync(자리), ['auth.json'], '검사하던 따로 둔 자리를 치운다');
    assert.deepEqual(r.log.filter((l) => l.startsWith('tool ')).map((l) => l.replace(/ \/\S+\/codex\/bin\/codex /, ' codex ')), ['tool synk-collect-gpt codex login status']);
    assert.ok(r.log.includes('systemctl stop synk-collect-lane@gpt.timer') && r.log.includes('STARTED synk-collect-lane@gpt.timer'), '멈추고 기다린 뒤 바꾸고 다시 켠다');
    // GM8: 로그인 검사도 TERM 뒤 KILL 시한이 있다. 검사가 낸 메일 줄은 찍지 않는다.
    assert.ok(r.log.some((l) => /^runuser synk-collect-gpt env -i .* timeout -k 10 60 \S+\/codex\/bin\/codex login status$/.test(l)), r.log.join('\n'));
    assert.ok(!/example\.invalid/.test(r.out + r.err), r.out);
    // GF7: 검사는 따로 둔 자리(CODEX_HOME)에 쓴 새 로그인을 읽어야 통과한다(흉내 codex가 그 auth.json의 로그인 번호를 본다).
    const 새것 = 판.run(['install-gpt-auth', 'bake1'], { SYNK_AUTH_B64: 로그인(2).toString('base64'), FAKE_AUTH_N: '2' });
    assert.equal(새것.code, 0, 새것.err);
    assert.deepEqual(fs.readFileSync(path.join(자리, 'auth.json')), 로그인(2));
    const 실패 = 판.run(['install-gpt-auth', 'bake1'], { SYNK_AUTH_B64: 로그인(3).toString('base64'), FAKE_AUTH_N: '4' });
    assert.notEqual(실패.code, 0);
    assert.match(실패.err, /새 로그인 검사가 실패했다/);
    assert.deepEqual(fs.readFileSync(path.join(자리, 'auth.json')), 로그인(2), '옛 로그인은 그대로');
    assert.deepEqual(fs.readdirSync(자리), ['auth.json']);
    assert.ok(!판.있나('etc/synk-collect/off') && !판.있나('etc/synk-collect/off.install'));
    assert.deepEqual(판.샌것(), []);
  } finally { 판.done(); }
  // 옛 자리(이미 쓰는 auth.json)를 검사하는 사본은 새 로그인 대신 옛 로그인을 검사하므로 걸린다(여기서는 맞는 새 로그인을 알아보지 못한다).
  const 옛자리 = 셸판({ 글: 바꾼글('CODEX_HOME="$GPT_STAGE"', 'CODEX_HOME="$codex_home"') });
  try {
    로그인준비(옛자리);
    fs.mkdirSync(옛자리.p('var/lib/synk-collect-gpt/.codex-bake1'), { recursive: true });
    fs.writeFileSync(옛자리.p('var/lib/synk-collect-gpt/.codex-bake1/auth.json'), 로그인(1));
    const r = 옛자리.run(['install-gpt-auth', 'bake1'], { SYNK_AUTH_B64: 로그인(2).toString('base64'), FAKE_AUTH_N: '2' });
    assert.notEqual(r.code, 0, '옛 로그인(1)을 검사하는 사본은 새 로그인(2)을 알아보지 못한다');
    assert.deepEqual(fs.readFileSync(옛자리.p('var/lib/synk-collect-gpt/.codex-bake1/auth.json')), 로그인(1));
  } finally { 옛자리.done(); }
});

test('서버 준비(흉내 실행): GPT 로그인 넣기는 예전 판의 서버 기기 로그인 단위를 멈춘 뒤 멈췄음(단위 없음 · inactive · failed)을 읽었을 때만 이어 가고, 아직 돌거나 상태를 읽지 못하면 계정 자리를 만들기 전에 아무것도 쓰지 않고 끝난다', () => {
  const 판 = 셸판();
  try {
    로그인준비(판);
    const 예전 = 'synk-collect-login-gpt.service';
    const 넣기 = () => 판.run(['install-gpt-auth', 'bake1'], { SYNK_AUTH_B64: 로그인(1).toString('base64') });
    const 안씀 = (r, 이름) => {
      assert.notEqual(r.code, 0, 이름);
      assert.ok(!판.있나('var/lib/synk-collect-gpt/.codex-bake1'), `${이름}: 계정 자리를 만들지 않는다`);
      assert.ok(!r.log.some((l) => l.startsWith('runuser synk-collect-gpt ')), `${이름}: 줄 사용자로 아무것도 쓰지 않는다`);
      assert.ok(!판.있나('etc/synk-collect/off.install') && r.log.some((l) => l.startsWith('STARTED ')), `${이름}: 처음대로 켠다`);
    };
    판.sd(`stuck-${예전}`);
    판.sd(`${예전}.ActiveState`, 'active\n');
    const 돎 = 넣기();
    assert.ok(돎.log.includes(`systemctl stop ${예전}`), '먼저 멈춰 본다');
    assert.match(돎.err, /예전 GPT 기기 로그인 단위가 아직 돈다\(synk-collect-login-gpt\.service: active\)\. 아무것도 쓰지 않았다/);
    안씀(돎, '아직 돎');
    fs.rmSync(판.p(`sd/stuck-${예전}`));
    판.sd(`fail-show-${예전}`);
    const 못읽음 = 넣기();
    assert.match(못읽음.err, /예전 GPT 기기 로그인 단위의 상태를 읽지 못했다\. 아무것도 쓰지 않았다/);
    안씀(못읽음, '못 읽음');
    fs.rmSync(판.p(`sd/fail-show-${예전}`));
    // GF6: 멈추기는 성공했지만 단위가 failed로 남는다. 그 상태를 읽고 멈췄음으로 보아 이어 간다.
    판.sd(`stop-failed-${예전}`);
    판.sd(`${예전}.ActiveState`, 'active\n');
    const 실패로멈춤 = 넣기();
    assert.equal(실패로멈춤.code, 0, 실패로멈춤.err);
    assert.equal(판.상태(예전), 'failed', '멈춘 뒤 failed를 읽었다');
    fs.rmSync(판.p(`sd/stop-failed-${예전}`));
    fs.rmSync(판.p('var/lib/synk-collect-gpt/.codex-bake1'), { recursive: true });
    판.sd(`${예전}.LoadState`, 'not-found\n');
    판.sd(`${예전}.ActiveState`, 'active\n');
    const 단위없음 = 넣기();
    assert.equal(단위없음.code, 0, 단위없음.err);
    assert.ok(판.있나('var/lib/synk-collect-gpt/.codex-bake1/auth.json'));
  } finally { 판.done(); }
});

test('GPT 로그인 길은 하나다: 서버는 GPT 기기 로그인을 띄우지 않고(login-gpt 없음), --로그인 gpt는 PC에서 받아 장부의 계정 메일과 대조한 뒤에만 옮긴다', () => {
  const 판 = 셸판();
  try {
    const r = 판.run(['login-gpt', 'bake1']);
    assert.notEqual(r.code, 0);
    assert.match(r.err, /명령:/);
    assert.ok(!r.log.some((l) => l.startsWith('systemd-run')), '서버에서 GPT 기기 로그인을 띄우지 않는다');
  } finally { 판.done(); }
  const 글 = 준비글();
  assert.ok(!/\nlogin_gpt\(\)/.test(글));
  assert.deepEqual(글.match(/login --device-auth/g), ['login --device-auth'], '서버가 띄우는 기기 로그인은 그록 하나다');
  assert.match(글, /"\$OPT\/grok\/grok" --no-auto-update login --device-auth/);
  assert.match(글, /^\s*install-gpt-auth\)\s+locked install-gpt-auth run_paused install_gpt_auth /m);
  const src = fs.readFileSync(path.join(DIR, '설치.mjs'), 'utf8');
  assert.match(src, /if \(which === 'gpt' \|\| which === 'gpt-pc'\) \{\n[^\n]+\n\s+return gptLoginOnPc\(/);
  assert.ok(!/'login-gpt'/.test(src), '설치가 서버 기기 로그인 명령을 부르지 않는다');
  const pc = src.slice(src.indexOf('async function gptLoginOnPc('), src.indexOf('// ---------- 명령 ----------'));
  const 대조 = pc.indexOf('gptAuthProblem('), 넣기 = pc.indexOf("prep(host, ['install-gpt-auth', account]");
  assert.ok(대조 > 0 && 넣기 > 대조, '장부 메일과 대조한 뒤에만 서버에 넣는다');
  assert.match(pc.slice(대조, 넣기), /if \(problem\) throw/);
  // 승인을 기다리는 15분을 버리지 않게 기기 로그인을 띄우기 전에 서버 잠금이 비었는지 본다.
  const 잠금 = pc.indexOf("prep(host, ['lock-check'])"), 띄움 = pc.indexOf('commandFor(bin, gptLoginArgs(browser)');
  assert.ok(잠금 > 0 && 띄움 > 잠금, '기기 로그인 앞에 잠금을 본다');
});

test('서버 준비(흉내 실행): 망 확인은 주소를 못 푸는 호스트(IPv6 없음 포함)가 있어도 모든 호스트를 끝까지 적는다', () => {
  const 판 = 셸판();
  try {
    판.sd('dns-ahostsv4-auth.openai.com', '104.18.32.47    STREAM auth.openai.com\n');
    판.sd('dns-ahostsv4-api.x.ai', '104.18.12.1     STREAM api.x.ai\n');
    const r = 판.run(['net-check']);
    assert.equal(r.code, 0, r.err);
    const 줄 = r.out.split('\n').filter((l) => /^\S+\s+v4=/.test(l));
    assert.deepEqual(줄.map((l) => l.split(/\s+/)[0]), ['auth.openai.com', 'chatgpt.com', 'api.openai.com', 'accounts.x.ai', 'api.x.ai', 'grok.com', 'api.meta.ai', 'lookaside.facebook.com', 'workspace.synk.im', 'docs.googleapis.com']);
    assert.match(줄[0], /v4=104\.18\.32\.47\s+v6=없음/);
    assert.match(줄[1], /v4=없음\s+v6=없음/);
    assert.ok(줄.every((l) => /000 0\.100s ip=$/.test(l)), r.out);
  } finally { 판.done(); }
});

test('서버 준비: 판 올리기 토큰은 GNU tr로도 늘 43자 base64url이다(tr이 「-_」를 선택지로 읽어 멈춘다는 지적은 재현되지 않음)', () => {
  bash있음();
  const tmp = 임시('token');
  try {
    const 글 = `set -euo pipefail\nETC="$1"\ndie() { echo "ERROR $*" >&2; exit 1; }\nchown() { :; }\n${함수('ensure_token')}\ntr --version | head -1\nprintf '+/+/' | tr '+/' '-_'; echo\nfor i in $(seq 1 40); do rm -f "$ETC/push.token"; ensure_token; cat "$ETC/push.token"; echo; done\n`;
    const r = spawnSync(BASH, ['-c', 글, '_', 셸경로(tmp)], { encoding: 'utf8', windowsHide: true, timeout: 120000 });
    assert.equal(r.status, 0, r.stderr);
    const [판, 바꿈, ...토큰] = r.stdout.trim().split(/\r?\n/);
    assert.match(판, /GNU coreutils/);
    assert.equal(바꿈, '-_-_', "두 번째 인자 '-_'를 선택지가 아닌 글자 목록으로 읽는다");
    assert.equal(토큰.length, 40);
    for (const x of 토큰) assert.match(x, /^[A-Za-z0-9_-]{43}$/);
    assert.equal(new Set(토큰).size, 40);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
  const token = 함수('ensure_token');
  assert.ok(/\[ \$\{#t\} -eq 43 \]/.test(token) && !/tr -d '=\+\//.test(token), '글자를 지우지 않는다');
  assert.ok(/if \[ ! -s "\$ETC\/push\.token" \]/.test(token), '이미 있는 토큰은 건드리지 않는다');
});

test('서버 준비(흉내 실행)(GS1): 선언한 폴더 자리에 일반 파일이 있으면 systemd-tmpfiles가 0으로 끝나도 준비에서 멈춘다', async () => {
  const 판 = 셸판();
  try {
    fs.mkdirSync(판.p('srv/synk-collect'), { recursive: true });
    fs.writeFileSync(판.p('srv/synk-collect/cards'), '');
    const r = 판.설치하기(await 단위묶음());
    assert.notEqual(r.code, 0);
    assert.match(r.err, /폴더 자리에 고리나 다른 종류가 끼어 있다\(손대지 않고 멈춘다\): \S+\/srv\/synk-collect\/cards/);
    assert.match(판.마지막(), / 결과=실패 단계=prepare /);
    assert.ok(!판.있나('etc/synk-collect/push.token') && 판.있나('etc/synk-collect/off.install'));
  } finally { 판.done(); }
});

test('서버 준비(흉내 실행)(수집 서버 c 검수 GD1 · d 검수 C-P2): 회차 기록 폴더에 받는 사용자의 파일이 아닌 항목이 있으면 지우지 않고 준비에서 멈추고, 받는 사용자의 파일만 있으면 이어 간다', async () => {
  const 이름 = 'lecturer-gemini@2026-12-19T08-00.json';
  const 판 = 셸판();
  try {
    // 받는 사용자의 번호를 이 PC 사용자(파일 주인)와 다른 번호로 밝혀 적는다. 흉내의 기본값 1001에 기대면 사용자 번호가 1001인 PC
    // (GitHub Actions 러너)에서는 이 파일이 받는 사용자의 것이 되어 멈추지 않는다(수집 서버 d 검수 C-P2).
    판.sd('uid-synk-argon-ultra', String(Number(판.셸('id -u').trim()) + 1) + '\n');
    const 폴더 = 판.p('srv/synk-collect/state/recovered');
    fs.mkdirSync(폴더, { recursive: true });
    fs.writeFileSync(path.join(폴더, 이름), '{"at":"2026-12-19T00:00:00.000Z","status":"ok"}');
    const r = 판.설치하기(await 단위묶음());
    assert.notEqual(r.code, 0);
    assert.match(r.err, /회차 기록 폴더에 받는 사용자\(synk-argon-ultra\)만 쓰는 파일이 아닌 항목이 있다\(지우지 않고 멈춘다\): \S+lecturer-gemini@2026-12-19T08-00\.json/);
    assert.match(판.마지막(), / 결과=실패 단계=prepare /);
    assert.ok(fs.existsSync(path.join(폴더, 이름)), '지우지 않는다');
  } finally { 판.done(); }
  // 흉내: 이 PC 사용자를 받는 사용자로 친다. 받는 사용자의 파일만 있으면 준비를 이어 가고 파일은 그대로다. 폴더가 끼어 있으면 멈춘다.
  for (const 폴더도 of [false, true]) {
    const 판2 = 셸판();
    try {
      판2.sd('uid-synk-argon-ultra', 판2.셸('id -u').trim() + '\n');
      const 폴더 = 판2.p('srv/synk-collect/state/recovered');
      fs.mkdirSync(폴더, { recursive: true });
      fs.writeFileSync(path.join(폴더, 이름), '{"at":"2026-12-19T00:00:00.000Z","status":"ok"}');
      // 받는 쪽이 쓰는 권한(lib/대화복구.mjs 0640)으로 맞춘다 — 시험 PC의 umask(002 따위)에 따라 묶음 쓰기 파일이 되지 않게.
      fs.chmodSync(path.join(폴더, 이름), 0o640);
      if (폴더도) fs.mkdirSync(path.join(폴더, '안쪽'));
      const r = 판2.설치하기(await 단위묶음());
      if (폴더도) {
        assert.notEqual(r.code, 0);
        assert.match(r.err, /파일이 아닌 항목이 있다\(지우지 않고 멈춘다\): \S+\/안쪽/);
      } else assert.equal(r.code, 0, r.err);
      assert.equal(fs.readFileSync(path.join(폴더, 이름), 'utf8'), '{"at":"2026-12-19T00:00:00.000Z","status":"ok"}');
    } finally { 판2.done(); }
  }
});

test('서버 준비(흉내 실행)(수집 서버 d 검수 GD1): 회차 기록 폴더는 받는 사용자만 쓰게 맞춘 뒤에 살펴, 권한을 맞추는 사이 끼어든 항목과 남이 쓸 수 있는 받는 사용자의 파일에서도 멈춘다', async () => {
  const 묶음 = await 단위묶음();
  const 이름 = 'lecturer-gemini@2026-12-19T08-00.json';
  // 빈 폴더를 살핀 뒤 권한을 좁히기 전(systemd-tmpfiles가 돌 때) 다른 줄 사용자가 고리를 끼워 넣는다. 앞에서만 살피면 놓친다.
  const 판 = 셸판();
  try {
    판.sd('uid-synk-argon-ultra', 판.셸('id -u').trim() + '\n');
    const 폴더 = 판.p('srv/synk-collect/state/recovered');
    fs.mkdirSync(폴더, { recursive: true });
    const r = 판.설치하기(묶음, { 더: { RACE_LINK: 셸경로(path.join(폴더, '끼어든고리')), RACE_TARGET: 셸경로(판.p('outside/rec')), RACE_WHEN: 'systemd-tmpfiles' } });
    assert.ok(r.log.some((l) => l.startsWith('RACE ')), '끼어들기가 일어났다');
    assert.notEqual(r.code, 0, '끼어든 항목이 있으면 준비가 멈춘다');
    assert.match(r.err, /회차 기록 폴더에 받는 사용자\(synk-argon-ultra\)만 쓰는 파일이 아닌 항목이 있다\(지우지 않고 멈춘다\): \S+끼어든고리/);
    assert.match(판.마지막(), / 결과=실패 단계=prepare /);
    assert.ok(!판.있나('etc/synk-collect/push.token') && 판.있나('etc/synk-collect/off.install'), '뒤 단계로 가지 않고 멈춘 채 둔다');
  } finally { 판.done(); }
  // 받는 사용자의 파일이라도 묶음이나 남이 쓸 수 있으면(0660 · 0646) 멈춘다 — d 줄은 안의 파일 권한을 맞추지 않는다.
  // 파일 권한을 셸이 그대로 보는 PC(리눅스 서버 · 일꾼 서버 · GitHub Actions)에서만 본다. 윈도의 Git Bash는 묶음 · 남 쓰기 권한을 보이지 않는다.
  for (const 권한 of [0o660, 0o646]) {
    const 판2 = 셸판();
    try {
      판2.sd('uid-synk-argon-ultra', 판2.셸('id -u').trim() + '\n');
      const 폴더 = 판2.p('srv/synk-collect/state/recovered');
      fs.mkdirSync(폴더, { recursive: true });
      const 파일 = path.join(폴더, 이름);
      fs.writeFileSync(파일, '{"at":"2026-12-19T00:00:00.000Z","status":"ok"}');
      fs.chmodSync(파일, 권한);
      if (판2.셸('stat -c %a "$1"', [셸경로(파일)]).trim() !== 권한.toString(8)) continue;
      const r = 판2.설치하기(묶음);
      assert.notEqual(r.code, 0, 권한.toString(8));
      assert.match(r.err, /만 쓰는 파일이 아닌 항목이 있다\(지우지 않고 멈춘다\): \S+lecturer-gemini@2026-12-19T08-00\.json/, 권한.toString(8));
      assert.equal(fs.readFileSync(파일, 'utf8'), '{"at":"2026-12-19T00:00:00.000Z","status":"ok"}', '지우지 않는다');
    } finally { 판2.done(); }
  }
});

test('상태 보기(수집 서버 c 검수 GD3 · d 검수 C-P2): 회차 기록 폴더는 따로 적어, 없거나 읽지 못하면 그렇다고 하고 선언과 다를 때만 선언을 함께 적는다', async () => {
  const 판 = 셸판();
  try {
    assert.match(판.run(['status']).out, /^회차 기록 폴더를 보지 못했다\(없거나 읽지 못함\): \S+\/srv\/synk-collect\/state\/recovered /m);
    const r = 판.설치하기(await 단위묶음());
    assert.equal(r.code, 0, r.err);
    // 수집 서버 d 검수 C-P2: 표시가 있어도 없어도 맞는 정규식 대신, 실제 폴더의 권한 · 주인을 따로 읽어 줄 하나를 그대로 견준다.
    // 흉내 판은 chown을 하지 않아 주인이 이 PC 사용자라 보통 다르지만, 같아지는 PC에서도 표시가 없어야 맞다.
    const 자리 = `${판.t}/srv/synk-collect/state/recovered`;
    const 선언 = 'drwxr-s--- synk-argon-ultra:synk-collect-lanes';
    const 실제 = 판.셸('stat -c "%A %U:%G" "$1"', [자리]).trim();
    assert.match(실제, /^d\S+ /);
    const 줄들 = 판.run(['status']).out.split(/\r?\n/).filter((l) => l.includes('/srv/synk-collect/state/recovered'));
    assert.deepEqual(줄들, [`${실제} ${자리}${실제 === 선언 ? '' : ` (선언과 다르다: ${선언})`}`]);
  } finally { 판.done(); }
  // 선언과 같은 폴더면 표시 없이 적는다. 흉내 판은 chown을 하지 않으므로, 이 폴더의 stat만 선언 값을 돌려주는 판으로 본다(자리는 판 자리로 옮겨진다).
  const 같은판 = 셸판({ 글: 'stat() { if [ "$#" = 3 ] && [ "$1" = -c ] && [ "$2" = "%A %U:%G" ] && [ "$3" = "/srv/synk-collect/state/recovered" ]; then echo "drwxr-s--- synk-argon-ultra:synk-collect-lanes"; return 0; fi; command stat "$@"; }\n' + 준비글() });
  try {
    const 줄들 = 같은판.run(['status']).out.split(/\r?\n/).filter((l) => l.includes('/srv/synk-collect/state/recovered'));
    assert.deepEqual(줄들, [`drwxr-s--- synk-argon-ultra:synk-collect-lanes ${같은판.t}/srv/synk-collect/state/recovered`]);
  } finally { 같은판.done(); }
});

test('서버 준비(흉내 실행)(GS2): 설정은 검사를 통과한 글만 둔다. 같은 키가 두 번이면 검사가 보지 못한 앞의 값은 남지 않는다', async () => {
  const 판 = 셸판();
  try {
    // 묶음 해시를 틀리게 주어 설정 단계 바로 뒤에서 멈춘다.
    const r = 판.설치하기(await 단위묶음(), { 설정: '{"muse":{"displayName":"x"},"muse":{}}', sha: 'f'.repeat(64) });
    assert.match(판.마지막(), / 결과=실패 단계=install-app /, r.err);
    assert.equal(판.글('etc/synk-collect/config.json'), '{"muse":{}}');
  } finally { 판.done(); }
});

test('서버 준비(흉내 실행)(GS3): 켜기를 부른 단위는 응답이 실패로 와도 다시 멈춘다(켜진 채 남지 않게)', () => {
  const 판 = 셸판(), u = 'synk-collect-lane@grok.timer';
  try {
    판.sd(`fail-start-${u}`);
    const r = 판.run(['install-grok', '1.0.77']);
    assert.notEqual(r.code, 0);
    const i = r.log.indexOf(`START-FAIL ${u}`);
    assert.ok(i >= 0 && r.log.slice(i).includes(`systemctl stop ${u}`), r.log.join('\n'));
  } finally { 판.done(); }
});

test('서버 준비(흉내 실행)(GS4): 옛 도구 폴더를 비켜 둔 채 새 고리도 복원도 실패해 실행 파일이 제자리에 없으면 설치 표시를 두고 켜지 않는다. 다음 도구 바꾸기가 끝낸다', () => {
  const 판 = 셸판();
  try {
    fs.mkdirSync(판.p('opt/synk-collect/codex/bin'), { recursive: true });
    fs.writeFileSync(판.p('opt/synk-collect/codex/bin/codex'), 가짜도구(판, 'codex-cli', '0.9.0'), { mode: 0o755 });
    const k = 코덱스꾸러미(판, '1.0.0');
    판.sd('fail-mv-codex');
    const r = 코덱스넣기(판, k);
    assert.ok(판.있나('etc/synk-collect/off.install') && !r.log.some((l) => l.startsWith('STARTED ')), r.log.join('\n'));
    assert.match(r.err, /codex 실행 파일이 제자리에 없음/);
    fs.rmSync(판.p('sd/fail-mv-codex'));
    const 다시 = 코덱스넣기(판, k);
    assert.equal(다시.code, 0, 다시.err);
    assert.ok(!판.있나('etc/synk-collect/off.install'));
    for (const u of 깨우개) assert.equal(판.상태(u), 'active', u);
  } finally { 판.done(); }
});

test('서버 준비(흉내 실행)(GS5): 판 폴더는 새 판의 단위 검증과 다시 켬이 끝난 뒤에 정리하고, 덜 푼 .tmp 폴더는 보관 개수에 세지 않는다', async () => {
  const 판 = 셸판(), 묶음 = await 단위묶음(), 직전 = 'a'.repeat(16);
  const 판들 = () => fs.readdirSync(판.p('opt/synk-collect/releases')).sort();
  try {
    for (const [이름, 시간] of [[직전, 3], ['b.tmp', 2], ['c.tmp', 1]]) {
      const d = 판.p(`opt/synk-collect/releases/${이름}`), 때 = Date.now() / 1000 - 시간 * 3600;
      fs.mkdirSync(d, { recursive: true });
      fs.utimesSync(d, 때, 때);
    }
    assert.notEqual(판.설치하기(묶음, { 더: { ANALYZE_RC: '1' } }).code, 0);
    assert.ok(판들().includes(직전), '단위 검증이 실패하면 직전 판이 남는다');
    const r = 판.설치하기(묶음);
    assert.equal(r.code, 0, r.err);
    assert.deepEqual(판들(), [직전, sha256(묶음).slice(0, 16)].sort());
    // 풀다 끊긴 자리는 새 판을 풀기 전에 치운다: 새 묶음이 풀리다 멈춰도 앞의 .tmp는 이미 없다(GB6).
    fs.mkdirSync(판.p('opt/synk-collect/releases/d.tmp'), { recursive: true });
    const 깨진 = Buffer.from(JSON.stringify({ schema: 'synk-collect-bundle/v1', files: [{ path: '../밖', mode: 0o644, sha256: '', b64: '' }] }));
    assert.notEqual(판.설치하기(깨진).code, 0);
    assert.ok(!판들().includes('d.tmp'), 판들().join(' '));
  } finally { 판.done(); }
});

test('서버 준비(흉내 실행)(GT1): 다른 라벨의 muse 로그인이 승인을 기다리면 끊지 않고 까닭을 말하며 멈춘다. 같은 라벨은 앞것을 끝내고 새로 띄운다', () => {
  const 판 = 셸판(), u = 'synk-collect-login-muse.service';
  try {
    fs.mkdirSync(판.p('opt/synk-collect/muse'), { recursive: true });
    fs.writeFileSync(판.p('opt/synk-collect/muse/muse'), 가짜도구(판, 'Muse Code', '1.0.0'), { mode: 0o755 });
    판.sd(`${u}.ActiveState`, 'active\n');
    판.sd(`${u}.Environment`, 'HOME=/var/lib/synk-collect-muse XDG_CONFIG_HOME=/var/lib/synk-collect-muse/accounts/muse1 LANG=C.UTF-8 PATH=/usr/bin:/bin\n');
    const 다른 = 판.run(['login-muse', 'muse2']);
    assert.notEqual(다른.code, 0);
    assert.match(다른.err, /라벨 muse1의 muse 로그인이 아직 승인을 기다린다/);
    assert.ok(!다른.log.some((l) => /^(systemctl stop|systemd-run) /.test(l)), 다른.log.join('\n'));
    const 같은 = 판.run(['login-muse', 'muse1']);
    assert.equal(같은.code, 0, 같은.err);
    assert.ok(같은.log.includes(`systemctl stop ${u}`) && 같은.log.some((l) => l.startsWith('systemd-run ')), 같은.log.join('\n'));
    // 안내를 기다리는 사이 다른 라벨의 로그인이 시작됐으면(단위가 그 라벨의 것) 그 안내를 보이지 않고 실패로 끝난다(GB2).
    판.sd(`${u}.ActiveState`, 'inactive\n');
    const 겹침 = 판.run(['login-muse', 'muse2']);
    assert.notEqual(겹침.code, 0);
    assert.match(겹침.err, /라벨 muse1의 muse 로그인이 시작돼 muse2의 안내를 보이지 않는다/);
    assert.doesNotMatch(겹침.out, /로그인 안내/);
  } finally { 판.done(); }
});

test('서버 준비(흉내 실행)(GT2): 같은 때에 두 번 꺼도 꺼짐 표시의 글이 다르다(도는 설치가 뒤의 끄기를 알아본다)', () => {
  // 시계를 한때에 멈춰 두고 두 번 끈다.
  const 판 = 셸판({ 글: 'date() { command date -d @1764800000 "$@"; }\n' + 준비글() });
  try {
    const 끈글 = () => { const r = 판.run(['disable']); assert.equal(r.code, 0, r.err); return 판.글('etc/synk-collect/off'); };
    assert.notEqual(끈글(), 끈글());
  } finally { 판.done(); }
});

// ---------- 설치.mjs ----------

test('설치 --실행 차례: 설정 · 묶음을 올린 뒤 서버 명령은 install-all 한 번(그 안에서 멈춤부터 켜기까지)과 token-hash뿐이다. 올리다 실패하거나 서버 명령이 실패하면(결과를 받지 못한 것 말고) 올린 사본을 지운다', async () => {
  const { installSteps, prepWithUploads, WAIT_SEC } = await 설치();
  const 묶음 = '{"schema":"synk-collect-bundle/v1"}';
  const 돌림 = (실패 = null, 더 = {}, 던질 = null) => {
    const calls = [], 선택 = {}, 지움 = [], 올린 = [];
    const run = {
      prep: (args, opt = {}) => { calls.push(args); 선택[args[0]] = opt; if (args[0] === 실패) throw 던질 || Error(`서버 명령 실패(${실패})`); },
      upload: (buf, remote) => { calls.push(['upload', remote]); 올린.push(remote); if (실패 === 'upload' && 올린.length === 2) throw Error('올리기 실패'); },
      remove: (remotes) => { 지움.push(...remotes); },
    };
    let error = null, sha = null;
    try { sha = installSteps(run, { config: Buffer.from('{}'), bundle: 묶음, ...더 }); } catch (e) { error = e; }
    return { calls, error, 선택, 지움, 올린, sha };
  };
  const X = (x) => x.replace(/-[0-9a-f]{12}\./, '-X.');
  const 바름 = 돌림();
  assert.ifError(바름.error);
  assert.equal(바름.sha, sha256(묶음));
  assert.deepEqual(바름.calls.map((c) => c.map(X)), [
    ['upload', '/tmp/synk-collect-config-X.json'], ['upload', '/tmp/synk-collect-bundle-X.json'],
    ['install-all', '/tmp/synk-collect-bundle-X.json', sha256(묶음), '/tmp/synk-collect-config-X.json'], ['token-hash'],
  ]);
  assert.ok(바름.선택['install-all'].timeout >= (WAIT_SEC + 600) * 1000, 'ssh는 서버가 도는 회차를 기다리고 설치를 끝내는 동안 기다린다');
  assert.equal(Number(/^WAIT_DEFAULT=(\d+)$/m.exec(준비글())[1]), WAIT_SEC, '서버의 기다림 한도와 같다');
  // 올린 이름은 서버가 받는 꼴(keep_upload)과 맞는다.
  assert.match(준비글(), /keep_upload "\$1" bundle json/);
  assert.match(준비글(), /keep_upload "\$3" config json/);
  const [설정자리, 묶음자리] = 바름.올린;
  assert.match(묶음자리, /^\/tmp\/synk-collect-bundle-[a-z0-9]+\.json$/);
  assert.match(설정자리, /^\/tmp\/synk-collect-config-[a-z0-9]+\.json$/);
  assert.deepEqual(돌림(null, { enable: true, config: null }).calls.filter((c) => c[0] !== 'upload').map((c) => c.map(X)), [['install-all', '/tmp/synk-collect-bundle-X.json', sha256(묶음), '-', 'enable'], ['token-hash']]);
  const 올림실패 = 돌림('upload');
  assert.match(String(올림실패.error?.message), /올리기 실패/);
  assert.deepEqual(올림실패.calls.filter((c) => c[0] !== 'upload'), [], '올리다 실패하면 서버 명령을 부르지 않는다');
  assert.deepEqual(올림실패.지움, 올림실패.올린, '올린(올리다 만) 사본을 지운다');
  const 서버실패 = 돌림('install-all');
  assert.match(String(서버실패.error?.message), /install-all/);
  assert.equal(서버실패.calls.at(-1)[0], 'install-all', 'install-all이 실패하면 token-hash로 가지 않는다');
  // GN5: 서버 글이 돌지 못하고 끝난 실패(sudo 권한 오류 같은)는 사본이 서버 /tmp에 남으므로 PC가 지운다(글이 이미 지웠으면 아무 일도 없다).
  assert.equal(서버실패.올린.length, 2);
  assert.deepEqual(서버실패.지움, 서버실패.올린, '서버 명령이 실패하면 올린 사본(설정 · 묶음)을 지운다');
  const 실패갈래 = (code) => 돌림('install-all', {}, Object.assign(Error(`서버 명령 실패(install-all, ${code})`), { code }));
  for (const code of ['SERVER_FAILED', 'SERVER_BUSY']) {
    const r = 실패갈래(code);
    assert.equal(r.error?.code, code);
    assert.deepEqual(r.지움, r.올린, `${code}: 올린 사본을 지운다`);
  }
  // 결과를 받지 못한 실패(연결 끊김 · 시간 넘김)는 서버 글이 아직 그 사본을 쓰고 있을 수 있어 지우지 않는다(서버 글이 끝에 지운다).
  const 끊김 = 실패갈래('SERVER_NO_RESULT');
  assert.equal(끊김.error?.code, 'SERVER_NO_RESULT');
  assert.deepEqual(끊김.지움, [], '결과를 받지 못하면 지우지 않는다');
  // codex 꾸러미도 같은 규칙으로 지운다(prepWithUploads 하나).
  const 지운것 = [];
  const 코덱스run = (e) => ({ prep: () => { if (e) throw e; return 'ok'; }, remove: (xs) => 지운것.push(...xs) });
  assert.equal(prepWithUploads(코덱스run(null), ['install-codex'], ['/tmp/synk-collect-codex-a.tgz'], {}), 'ok');
  assert.throws(() => prepWithUploads(코덱스run(Object.assign(Error('권한'), { code: 'SERVER_FAILED' })), ['install-codex'], ['/tmp/synk-collect-codex-b.tgz'], {}), /권한/);
  assert.throws(() => prepWithUploads(코덱스run(Object.assign(Error('끊김'), { code: 'SERVER_NO_RESULT' })), ['install-codex'], ['/tmp/synk-collect-codex-c.tgz'], {}), /끊김/);
  assert.deepEqual(지운것, ['/tmp/synk-collect-codex-b.tgz'], '성공 · 결과를 받지 못함은 지우지 않고, 실패만 지운다');
  // 예전 단계 명령을 PC가 부르지 않는다.
  const src = fs.readFileSync(path.join(DIR, '설치.mjs'), 'utf8');
  for (const 옛 of ['pause', 'prepare', 'install-config', 'install-app', 'install-units', 'resume']) assert.ok(!src.includes(`'${옛}'`), `설치.mjs가 ${옛}를 부른다`);
  assert.match(src, /prepWithUploads\(run, \['install-all', remote, sha, configRemote \|\| '-', \.\.\.\(enable \? \['enable'\] : \[\]\)\], sent, \{ timeout: LONG_TIMEOUT \}\);/);
  assert.match(src, /prepWithUploads\(run, \['install-codex', remote, integrity, version\], \[remote\], \{ timeout: LONG_TIMEOUT \}\);/, '--도구 codex도 올린 꾸러미를 같은 규칙으로 지운다');
});

test('설치 서버 결과 읽기: 연결이 끊기거나 시간이 넘으면 「결과를 받지 못했다, --확인으로 본다」, 잠금 거절(75)은 아무것도 바꾸지 않았다고, 그 밖은 서버 명령 실패로 알린다', async () => {
  const { sshVerdict } = await 설치();
  assert.equal(sshVerdict(['install-all'], { code: 0, signal: null }), null);
  for (const r of [
    { code: null, signal: 'SIGTERM', error: Object.assign(Error('spawnSync ssh ETIMEDOUT'), { code: 'ETIMEDOUT' }) },
    { code: 255, signal: null },
    { code: null, signal: 'SIGKILL' },
  ]) {
    const e = sshVerdict(['install-all', '/tmp/x'], r);
    assert.equal(e.code, 'SERVER_NO_RESULT', JSON.stringify(r));
    assert.match(e.message, /^서버 결과를 받지 못했다\(install-all, (ETIMEDOUT|ssh 끝 코드 255|SIGKILL)\)\. .*--확인으로 마지막 설치 결과와 잠금, 표시를 본다$/);
  }
  const 바쁨 = sshVerdict(['install-codex'], { code: 75, signal: null });
  assert.equal(바쁨.code, 'SERVER_BUSY');
  assert.match(바쁨.message, /다른 설치 명령이 돌고 있어 install-codex은 아무것도 바꾸지 않았다.*--확인/);
  const 실패 = sshVerdict(['enable'], { code: 1, signal: null });
  assert.equal(실패.code, 'SERVER_FAILED');
  assert.equal(실패.message, '서버 명령 실패(enable, 끝 코드 1)');
  assert.match(함수('take_lock'), /\n {4}exit 75\n/, '서버의 잠금 거절 끝 코드와 같다');
});

test('GPT 로그인 옮기기: 구독 로그인이고 메일이 장부의 그 계정일 때만 옮긴다', async () => {
  const { gptAuthProblem, idTokenEmail, gptLoginArgs } = await 설치();
  // 기기 코드(기본)와 이 PC 브라우저(계정의 「기기 코드 로그인」이 꺼져 있을 때) 두 길의 codex 인자.
  assert.deepEqual([gptLoginArgs(false), gptLoginArgs(true)], [['login', '--device-auth'], ['login']]);
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const jwt = (claims) => `${b64({ alg: 'none' })}.${b64(claims)}.sig`;
  const auth = (claims, more = {}) => JSON.stringify({ OPENAI_API_KEY: null, tokens: { id_token: jwt(claims), access_token: 'a', refresh_token: 'r'.repeat(40), account_id: 'x' }, last_refresh: '2026-12-03T00:00:00Z', ...more });
  assert.equal(idTokenEmail(jwt({ email: 'A@Example.test ' })), 'a@example.test');
  assert.equal(idTokenEmail(jwt({ 'https://api.openai.com/profile': { email: 'p@example.test' } })), 'p@example.test');
  assert.equal(idTokenEmail('not-a-jwt'), null);
  assert.equal(gptAuthProblem(auth({ email: 'bake@example.test' }), 'Bake@example.test'), null);
  assert.equal(gptAuthProblem(auth({ email: 'other@example.test' }), 'bake@example.test'), 'AUTH_OTHER_ACCOUNT');
  assert.equal(gptAuthProblem(auth({ email: 'bake@example.test' }, { OPENAI_API_KEY: 'sk-test' }), 'bake@example.test'), 'AUTH_HAS_API_KEY');
  assert.equal(gptAuthProblem(JSON.stringify({ tokens: { id_token: jwt({ email: 'bake@example.test' }) } }), 'bake@example.test'), 'AUTH_NO_TOKENS');
  assert.equal(gptAuthProblem(auth({ sub: 'x' }), 'bake@example.test'), 'AUTH_NO_EMAIL');
  assert.equal(gptAuthProblem('{', 'bake@example.test'), 'AUTH_NOT_JSON');
  assert.equal(gptAuthProblem(auth({ email: 'bake@example.test' }), undefined), 'AUTH_OTHER_ACCOUNT');
});

test('GPT 로그인 옮기기: 로그인 파일은 서버 /tmp나 명령 인자 없이 준비 글과 같은 표준 입력 한 줄로 가고, 서버가 도는 회차를 기다리는 동안 ssh도 기다린다', async () => {
  const { scriptWithAuth } = await 설치();
  const auth = Buffer.from(JSON.stringify({ OPENAI_API_KEY: null, tokens: { refresh_token: 'r'.repeat(60), id_token: 'h.p.s' }, pad: 'x'.repeat(80) }));
  const script = Buffer.from('#!/usr/bin/env bash\nset -euo pipefail\n');
  const out = scriptWithAuth(script, auth).toString('utf8');
  const [first, ...rest] = out.split('\n');
  const m = /^SYNK_AUTH_B64='([A-Za-z0-9+/]+={0,2})'$/.exec(first);
  assert.ok(m, '첫 줄은 내보내지 않는 셸 변수 한 줄');
  assert.deepEqual(Buffer.from(m[1], 'base64'), auth);
  assert.equal(rest.join('\n'), script.toString('utf8'), '준비 글은 그대로 뒤따른다');
  assert.throws(() => scriptWithAuth(script, Buffer.alloc(50)), /크기/);
  assert.throws(() => scriptWithAuth(script, Buffer.alloc(70000)), /크기/);

  const src = fs.readFileSync(path.join(DIR, '설치.mjs'), 'utf8');
  const pc = src.slice(src.indexOf('async function gptLoginOnPc('), src.indexOf('// ---------- 명령 ----------'));
  assert.match(pc, /prep\(host, \['install-gpt-auth', account\], \{ auth: buf, timeout: LONG_TIMEOUT \}\)/, '로그인은 ssh 한 번(준비 글과 함께)으로 넣는다');
  assert.ok(!/upload\(/.test(pc) && !/synk-collect-auth-/.test(pc), '로그인 파일을 서버 /tmp에 따로 올리지 않는다');
});

test('서버 준비 스크립트: GPT 로그인은 줄 사용자 권한으로만 홈에 쓰고, 따로 둔 자리에서 검사한 뒤에만 옛 로그인과 바꾼다', () => {
  const fn = 함수('install_gpt_auth');
  assert.ok(!/\/tmp\b|shred/.test(fn), '서버 /tmp의 로그인 사본을 받지 않는다');
  assert.ok(/\$\{SYNK_AUTH_B64:-\}/.test(fn) && /unset SYNK_AUTH_B64/.test(fn), '표준 입력으로 온 로그인을 읽고 바로 지운다');
  // 홈 안의 경로(codex_home · GPT_STAGE)를 쓰거나 바꾸는 줄은 모두 as_gpt(runuser -u synk-collect-gpt)로 돈다.
  const 쓰는줄 = fn.split('\n').filter((l) => /\$(codex_home|GPT_STAGE)|\$\{?GPT_STAGE/.test(l) && /\b(install|mv|mkdir|cat|cp|rm|chmod|chown|ln|tee)\b/.test(l));
  assert.ok(쓰는줄.length >= 4, 쓰는줄.join('\n'));
  for (const l of 쓰는줄) assert.ok(/^\s*(as_gpt |printf '%s' "\$b64" \| base64 -d \| as_gpt )/.test(l), `root가 홈 안에 직접 쓴다: ${l.trim()}`);
  assert.ok(!/install -o synk-collect-gpt/.test(fn), 'root가 줄 사용자 소유로 홈 안에 만들지 않는다');
  const 글 = 준비글();
  assert.match(글, /^as_gpt\(\) \{ nofd runuser -u "\$GPT_USER" -- "\$@"; \}$/m);
  assert.match(글, /^GPT_USER=synk-collect-gpt$/m);
  // 검사(login status, CODEX_HOME은 따로 둔 자리)가 바꾸기(이름 바꾸기 한 번)보다 먼저이고, 검사가 실패하면 바꾸지 않고 끝난다.
  const 검사 = fn.indexOf('login status'), 바꿈 = fn.indexOf('mv -fT "$GPT_STAGE/auth.json" "$codex_home/auth.json"');
  assert.ok(검사 > 0 && 바꿈 > 검사, '검사한 뒤에만 바꾼다');
  assert.ok(/CODEX_HOME="\$GPT_STAGE"/.test(fn), '검사는 새 로그인만 둔 자리에서 한다');
  assert.ok(/\|\| rc=\$\?/.test(fn.slice(0, 바꿈)) && /\[ "\$rc" = 0 \] \|\| die/.test(fn.slice(검사, 바꿈)), '검사 실패는 바꾸기 전에 멈춘다');
  assert.ok(/trap drop_gpt_stage EXIT/.test(fn), '어디서 끝나든 따로 둔 자리를 지운다');
  assert.ok(!/cat\s+"\$GPT_STAGE\/auth\.json"\s*$|echo\s+"\$b64"/m.test(fn), '토큰 원문을 찍지 않는다');
});

// agy 설정의 틀린 꼴(서버준비.sh CONFIG_CHECK_JS와 부르기agy.설정풀기가 함께 거절해야 한다)
const 에이지틀림 = [
  ['계정 없음', { accounts: [] }], ['계정 11개', { accounts: Array.from({ length: 11 }, (_, i) => `ultra${i + 1}`) }],
  ['격리 밖 계정 extra01', { accounts: ['77yuhbs', 'extra01'] }], ['격리 밖 계정 ultra1', { accounts: ['ultra1'] }],
  ['계정 7개', { accounts: ['77yuhbs', 'unmet25', 'yuhobuilds', 'unmet23', 'unmet29', '77unmet', '77yuhbs'] }],
  ['계정 대문자', { accounts: ['Unmet25'] }], ['계정 경로', { accounts: ['../x'] }], ['계정 한 글자', { accounts: ['u'] }], ['계정 글 아님', { accounts: 'unmet25' }],
  ['모델 다른 갈래', { model: 'gemini-4-argon-high' }], ['모델 수준 없음', { model: 'gemini-4-hydrogen' }], ['모델 max', { model: 'gemini-4-carbon-max' }], ['모델 숫자', { model: 4 }],
  ['bin 상대', { bin: 'agy' }], ['bin 이탈', { bin: '/opt/../tmp/agy' }], ['bin 빈칸', { bin: '/opt/my agy' }], ['bin 글 아님', { bin: 7 }],
  ['bin 서비스 홈', { bin: '/var/lib/synk-argon-unmet25/bin/agy' }], ['bin 수집 상태', { bin: '/srv/synk-collect/state/agy' }],
  ['bin 다른 이름', { bin: '/usr/bin/agy2' }], ['bin 다른 /opt', { bin: '/opt/other/bin/agy' }],
  ['stopPct 49', { stopPct: 49 }], ['stopPct 101', { stopPct: 101 }], ['stopPct 소수', { stopPct: 90.5 }], ['stopPct 글', { stopPct: '95' }],
];

// 설정 꼴 시험(아래 둘)은 CONFIG_CHECK_JS를 잘 준비된 서버처럼 보이는 가짜 lstat으로 돌린다(/ · /opt · /usr 갈래는 root 0755 폴더, agy는 아직 안 깔림).
// agy.bin 사슬 검사는 POSIX에서 이 기계의 실제 폴더를 읽어서, / 나 /opt가 root 0755가 아닌 기계에서는 꼴이 맞는 설정도 6으로 거절된다
// (12-12 CI ubuntu-24.04 러너에서 /opt/synk-argon-77yuhbs/bin/agy가 그렇게 깨졌다). 플랫폼도 linux로 두어 Windows와 CI가 같은 길을 돈다.
// 사슬 검사 자체(링크 · 쓰기 권한 · 소유자)는 아래 「agy.bin 파일시스템 검사」가 표로 줄 코드와 1:1로 견준다.
function 서버꼴앞실행(tmp) {
  const 앞 = path.join(tmp, 'server-fs.cjs');
  const 표 = Object.fromEntries(['/', '/opt', '/usr', '/usr/bin', '/usr/local', '/usr/local/bin'].map((p) => [p, { uid: 0, mode: 0o040755 }]));
  fs.writeFileSync(앞, `
const fs = require('fs');
const 표 = ${JSON.stringify(표)};
Object.defineProperty(process, 'platform', { value: 'linux' });
fs.lstatSync = (p) => {
  const e = 표[p];
  if (!e) throw Object.assign(new Error('ENOENT ' + p), { code: 'ENOENT' });
  return { uid: e.uid, mode: e.mode, isSymbolicLink: () => false, isFile: () => (e.mode & 0o170000) === 0o100000, isDirectory: () => (e.mode & 0o170000) === 0o040000 };
};
`);
  return 앞;
}

test('agy 설정 검사: 서버준비.sh CONFIG_CHECK_JS와 줄 코드(부르기agy.설정풀기)가 같은 꼴을 받고 같은 꼴을 거절한다', async () => {
  const m = /^CONFIG_CHECK_JS='\n([\s\S]*?)\n'$/m.exec(준비글());
  const { 설정풀기 } = await import(pathToFileURL(path.join(__dirname, '../tools/수집서버/lib/부르기agy.mjs')).href);
  const tmp = 임시('config-agy');
  const 앞 = 서버꼴앞실행(tmp);
  const 서버 = (body) => {
    const f = path.join(tmp, `c-${crypto.randomBytes(4).toString('hex')}.json`);
    fs.writeFileSync(f, JSON.stringify(body));
    return spawnSync(process.execPath, ['-r', 앞, '-e', m[1], f], { encoding: 'utf8', windowsHide: true }).status;
  };
  try {
    const 바탕 = { accounts: ['77yuhbs', 'unmet25'], model: 'gemini-4-hydrogen-high', bin: '/opt/synk-argon-77yuhbs/bin/agy', stopPct: 95 };
    const 받을 = [바탕, {}, { model: 'gemini-4-neon-low' }, { accounts: ['77unmet'], stopPct: 100 },
      { accounts: ['77yuhbs', 'unmet25', 'yuhobuilds', 'unmet23', 'unmet29', '77unmet'] }, { bin: '/usr/bin/agy' }, { bin: '/usr/local/bin/agy' }, { bin: '/opt/synk-argon-unmet25/bin/agy' }];
    for (const 값 of 받을) {
      assert.equal(서버({ agy: 값 }), 0, JSON.stringify(값));
      assert.equal(설정풀기({ agy: 값 }).됨, true, JSON.stringify(값));
    }
    for (const [이름, 값] of 에이지틀림) {
      assert.notEqual(서버({ agy: { ...바탕, ...값 } }), 0, 이름);
      assert.deepEqual(설정풀기({ agy: { ...바탕, ...값 } }), { 됨: false, 칸: `agy.${Object.keys(값)[0]}` }, 이름);
    }
    assert.deepEqual(설정풀기({ agy: { ...바탕, modelProvider: 'x' } }), { 됨: false, 칸: 'agy.modelProvider' });
    assert.deepEqual(설정풀기({}).값, { accounts: ['77yuhbs', 'unmet25'], model: 'gemini-4-hydrogen-high', bin: '/opt/synk-argon-77yuhbs/bin/agy', stopPct: 95 }, '칸이 없으면 기본값');
    assert.deepEqual(설정풀기({ agy: { accounts: ['unmet25', 'unmet25', '77yuhbs'] } }).값.accounts, ['unmet25', '77yuhbs'], '같은 계정은 한 번만');
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});

test('서버 준비 스크립트: 설정은 허용한 키와 값 꼴만 받는다(검사 원문을 그대로 꺼내 돌린다)', () => {
  const m = /^CONFIG_CHECK_JS='\n([\s\S]*?)\n'$/m.exec(준비글());
  assert.ok(m, 'CONFIG_CHECK_JS가 없다');
  assert.ok(/"\$OPT\/bin\/node" -e "\$CONFIG_CHECK_JS" "\$src"\) \|\| rc=\$\?/.test(함수('install_config')));
  const tmp = 임시('config');
  const 앞 = 서버꼴앞실행(tmp);
  const 검사 = (body) => {
    const f = path.join(tmp, `c-${crypto.randomBytes(4).toString('hex')}.json`);
    fs.writeFileSync(f, typeof body === 'string' ? body : JSON.stringify(body));
    const r = spawnSync(process.execPath, ['-r', 앞, '-e', m[1], f], { encoding: 'utf8', windowsHide: true });
    return { code: r.status, err: r.stderr };
  };
  try {
    const 보기 = {
      workspaceUrl: 'https://workspace.synk.im', sections: ['contest', 'content', 'info', 'benchmark'],
      gpt: { accounts: ['bake1'] }, grok: { maxTurns: 40 }, gws: { bin: '/opt/synk-google-workspace-cli/0.22.5-musl/bin/gws' },
      docs: { 'contest-gemini': '1AbCdEfGhIjKlMnOpQrStUvWxYz0123456789_-abcd', 'content-gemini-0600': 'DOC_content_gemini_00000001', pauseWindows: [['04:55', '06:00']] },
    };
    assert.equal(검사(보기).code, 0, 'README 「설정」의 예는 받는다');
    assert.equal(검사({}).code, 0, '빈 설정도 받는다(기본값으로 돈다)');
    // sections(12-18 강사 모집): 다섯 칸까지 받고, 같은 칸을 두 번 적거나 모르는 칸 · 목록이 아니면 거절한다(카본 b A4).
    assert.equal(검사({ ...보기, sections: ['contest', 'content', 'info', 'benchmark', 'lecturer'] }).code, 0, '다섯 칸');
    for (const [이름, 값] of [['같은 칸 두 번', ['contest', 'lecturer', 'lecturer']], ['모르는 칸', ['contest', 'radio']], ['목록 아님', 'lecturer'], ['여섯 칸', ['contest', 'content', 'info', 'benchmark', 'lecturer', 'contest']]]) {
      assert.deepEqual(검사({ ...보기, sections: 값 }), { code: 6, err: 'KEY=sections\n' }, 이름);
    }
    // muse: 약속의 꼴 그대로 받고, 모두 생략할 수 있다.
    const 뮤즈 = { accounts: ['muse1'], model: 'muse-spark-1.3', effort: 'low', maxSteps: 40, stopPct: 95 };
    assert.equal(검사({ ...보기, muse: 뮤즈 }).code, 0, 'muse 약속의 예는 받는다');
    assert.equal(검사({ muse: {} }).code, 0);
    assert.equal(검사({ muse: { accounts: Array.from({ length: 10 }, (_, i) => `muse${i + 1}`), effort: 'ultra', maxSteps: 200, stopPct: 100 } }).code, 0);
    assert.equal(검사({ muse: { effort: 'none', maxSteps: 1, stopPct: 50 } }).code, 0);
    for (const [이름, 값] of [
      ['계정 없음', { accounts: [] }], ['계정 11개', { accounts: Array.from({ length: 11 }, (_, i) => `muse${i + 1}`) }],
      ['계정 대문자', { accounts: ['Muse1'] }], ['계정 경로', { accounts: ['../x'] }], ['계정 글 아님', { accounts: 'muse1' }],
      ['모델 빈칸', { model: 'muse spark' }], ['모델 한 글자', { model: 'm' }], ['모델 대문자', { model: 'Muse-Spark' }], ['모델 숫자', { model: 13 }],
      ['effort 모름', { effort: 'extreme' }], ['maxSteps 0', { maxSteps: 0 }], ['maxSteps 201', { maxSteps: 201 }], ['maxSteps 소수', { maxSteps: 40.5 }], ['maxSteps 글', { maxSteps: '40' }],
      ['stopPct 49', { stopPct: 49 }], ['stopPct 101', { stopPct: 101 }],
    ]) assert.deepEqual(검사({ muse: { ...뮤즈, ...값 } }), { code: 6, err: `KEY=muse.${Object.keys(값)[0]}\n` }, 이름);
    assert.equal(검사({ muse: ['muse1'] }).code, 6, 'muse는 객체');
    assert.deepEqual(검사({ muse: { ...뮤즈, bin: '/tmp/muse' } }), { code: 5, err: 'KEY=muse.bin\n' }, '모르는 muse 키');
    // agy(12-11 contest-gemini 직접 수집): 약속의 꼴 그대로 받고, 모두 생략할 수 있다. 줄 코드(부르기agy.설정풀기)와 같은 규칙이다(아래 시험이 견준다).
    const 에이지 = { accounts: ['77yuhbs', 'unmet25'], model: 'gemini-4-hydrogen-high', bin: '/opt/synk-argon-77yuhbs/bin/agy', stopPct: 95 };
    assert.equal(검사({ ...보기, agy: 에이지 }).code, 0, 'agy 약속의 예는 받는다');
    assert.equal(검사({ agy: {} }).code, 0);
    assert.equal(검사({ agy: { accounts: ['77yuhbs', 'unmet25', 'yuhobuilds', 'unmet23', 'unmet29', '77unmet'], model: 'gemini-4-carbon-xhigh', stopPct: 50 } }).code, 0);
    for (const [이름, 값] of 에이지틀림) assert.deepEqual(검사({ agy: { ...에이지, ...값 } }), { code: 6, err: `KEY=agy.${Object.keys(값)[0]}\n` }, `agy ${이름}`);
    assert.equal(검사({ agy: ['77yuhbs'] }).code, 6, 'agy는 객체');
    assert.deepEqual(검사({ agy: { ...에이지, useG1Credits: true } }), { code: 5, err: 'KEY=agy.useG1Credits\n' }, '모르는 agy 키(유료 크레딧 켜기)는 받지 않는다');
    const 갱신토큰 = 'rt_' + 'A1b2C3d4'.repeat(6);
    assert.deepEqual(검사({ ...보기, tokens: { refresh_token: 갱신토큰 } }), { code: 5, err: 'KEY=tokens\n' }, 'codex 로그인 꼴(tokens.refresh_token)은 모르는 키');
    assert.equal(검사({ ...보기, gpt: { accounts: ['bake1'], refresh_token: 갱신토큰 } }).code, 5);
    assert.equal(검사({ ...보기, docs: { ...보기.docs, 'contest-gemini': `eyJhbGciOi.${갱신토큰}.sig` } }).code, 6, '문서 id 자리에 토큰 꼴(점)');
    assert.equal(검사({ ...보기, workspaceUrl: 'http://workspace.synk.im' }).code, 6);
    assert.equal(검사({ ...보기, workspaceUrl: 'https://user:pw@workspace.synk.im' }).code, 6);
    assert.equal(검사({ ...보기, sections: ['contest', 'secret'] }).code, 6);
    assert.equal(검사({ ...보기, grok: { maxTurns: '40' } }).code, 6);
    assert.equal(검사({ ...보기, gws: { bin: '/opt/../tmp/gws' } }).code, 6);
    // gws.configDir: docs 줄이 05:00 조사(unmet23)와 따로 쓰는 계정의 자격 폴더만 받는다.
    assert.equal(검사({ ...보기, gws: { ...보기.gws, configDir: '/var/lib/synk-argon-77yuhbs/.config/gws-docs-unmet25' } }).code, 0, 'unmet25 자격 폴더는 받는다');
    assert.equal(검사({ gws: { configDir: '/var/lib/synk-argon-77yuhbs/.config/gws-docs' } }).code, 0, '기본 자격 폴더도 받는다');
    for (const [이름, 값] of [
      ['경로 이탈(..)', '/var/lib/synk-argon-77yuhbs/.config/gws-docs-unmet25/../../.ssh'],
      ['상위로 올라감', '/var/lib/synk-argon-77yuhbs/.config/../gws-docs-unmet25'],
      ['허용 밖 경로', '/tmp/gws-docs-unmet25'],
      ['다른 이름', '/var/lib/synk-argon-77yuhbs/.config/gws'],
      ['대문자 꼬리', '/var/lib/synk-argon-77yuhbs/.config/gws-docs-UNMET25'],
      ['상대 경로', 'gws-docs-unmet25'],
      ['글 아님', 25],
    ]) assert.deepEqual(검사({ ...보기, gws: { ...보기.gws, configDir: 값 } }), { code: 6, err: 'KEY=gws.configDir\n' }, 이름);
    assert.equal(검사({ ...보기, docs: { ...보기.docs, pauseWindows: [['4:55', '06:00']] } }).code, 6);
    assert.equal(검사({ ...보기, apiKey: 'x' }).code, 4, '비밀값 꼴은 4');
    assert.equal(검사([보기]).code, 3);
    const 깨짐 = 검사(`{"workspaceUrl": "https://workspace.synk.im", "x": "${갱신토큰}"`);
    assert.equal(깨짐.code, 3, '깨진 JSON은 3');
    assert.ok(!깨짐.err.includes(갱신토큰), '깨진 JSON의 내용을 찍지 않는다');
    const 긴키 = 검사({ [갱신토큰]: 1 });
    assert.equal(긴키.code, 5);
    assert.ok(!긴키.err.includes(갱신토큰), '토큰처럼 긴 키 이름은 찍지 않는다');
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});

test('서버 준비(흉내 실행): muse는 정한 접두의 https 주소에서만 받고 크기 · sha256이 맞을 때만 깔며, muse 줄 사용자로 --version이 「Muse Code」를 낼 때만 고리를 바꾼다. 받은 임시 폴더는 어디서 끝나든 남지 않는다', () => {
  const 판 = 셸판();
  try {
    const A = 뮤즈파일(판, '1.4.25-R9361.1'), B = 뮤즈파일(판, '1.4.26-R9400.1');
    // 정한 접두 밖이거나 https가 아니거나 꼴이 틀린 주소는 받지 않는다(curl을 부르지 않는다).
    for (const [이름, 주소] of [
      ['다른 호스트', 뮤즈주소().replace('lookaside.facebook.com', 'lookaside.example.com')],
      ['접두에 덧붙은 호스트', 뮤즈주소().replace('lookaside.facebook.com', 'lookaside.facebook.com.example.com')],
      ['http', 뮤즈주소().replace('https://', 'http://')],
      ['같은 호스트의 다른 길', 'https://lookaside.facebook.com/lookaside/other/download/?file=muse-x86-linux'],
      ['따옴표', `${뮤즈주소()}'x`],
    ]) {
      const r = 뮤즈넣기(판, A, { 주소 });
      assert.notEqual(r.code, 0, 이름);
      assert.match(r.err, /muse 받을 주소가 정한 곳/, 이름);
      assert.ok(!r.log.some((l) => l.startsWith('curl ')), `${이름}: 받지 않는다`);
    }
    assert.match(뮤즈넣기(판, A, { sha: 'C'.repeat(64) }).err, /sha256 꼴/);
    assert.match(뮤즈넣기(판, A, { size: '0' }).err, /크기 꼴/);
    assert.match(뮤즈넣기(판, A, { version: '1.4' }).err, /판 꼴/);
    assert.ok(!판.있나('opt/synk-collect/muse'));

    // 앞선 install-muse가 강제 종료로 남긴 받던 자리(반쯤 받은 파일)는 다음 install-muse가 잠금을 쥔 뒤 치운다.
    fs.mkdirSync(판.p('opt/synk-collect/.muse-stage.OLD123'));
    fs.writeFileSync(판.p('opt/synk-collect/.muse-stage.OLD123/muse'), '반쯤 받은 파일');
    // 받기 · 대조는 멈추기 전에 하고(줄은 그대로 돈다), 깔기 · --version · 고리 바꾸기는 멈춘 뒤에 한다.
    const r1 = 뮤즈넣기(판, A);
    assert.equal(r1.code, 0, r1.err);
    assert.equal(판.고리('opt/synk-collect/muse'), A.폴더);
    assert.equal(판.글(`opt/synk-collect/${A.폴더}/.installed`).trim(), A.sha);
    assert.equal(판.글(`opt/synk-collect/${A.폴더}/muse`), fs.readFileSync(A.file, 'utf8'));
    const 받기 = r1.log.find((l) => l.startsWith('curl '));
    for (const 조각 of ['--proto =https', '--proto-redir =https', `--max-filesize ${A.size}`]) assert.ok(받기.includes(조각), `${조각}: ${받기}`);
    assert.ok(받기.endsWith(` ${뮤즈주소()}`), 받기);
    const 멈춤 = r1.log.indexOf('systemctl stop synk-collect-lane@muse.timer');
    assert.ok(멈춤 > r1.log.indexOf(받기), '받기를 마친 뒤에 멈춘다');
    const 확인 = r1.log.filter((l) => l.startsWith('tool '));
    assert.equal(확인.length, 1, 확인.join('\n'));
    assert.ok(확인[0].startsWith('tool synk-collect-muse ') && 확인[0].endsWith(`/${A.폴더}/muse --version`), 확인[0]);
    assert.ok(r1.log.indexOf(`tool synk-collect-muse ${판.t}/opt/synk-collect/${A.폴더}/muse --version`) > 멈춤, '--version은 멈춘 뒤에 본다');
    assert.ok(r1.log.includes('STARTED synk-collect-lane@muse.timer'), '바꾼 뒤 처음대로 켠다');
    assert.deepEqual(받던자리(판), [], '받은 임시 폴더와 앞서 남은 받던 자리를 치운다');

    // 같은 판 · 같은 sha가 끝까지 깔려 있으면 다시 받지 않고, 쓰는 폴더를 지우지 않는다.
    const 쓰는중 = 판.p(`opt/synk-collect/${A.폴더}/돌고있는-회차가-쓰는-파일`);
    fs.writeFileSync(쓰는중, 'x');
    const r2 = 뮤즈넣기(판, A);
    assert.equal(r2.code, 0, r2.err);
    assert.ok(!r2.log.some((l) => l.startsWith('curl ')), '다시 받지 않는다');
    assert.ok(fs.existsSync(쓰는중));
    assert.equal(판.고리('opt/synk-collect/muse'), A.폴더);

    // 크기 · sha256이 틀리거나 받지 못하거나 --version이 「Muse Code」가 아니면 깔지 않고 고리도 그대로다. 받은 임시 폴더는 남지 않는다.
    // GG3: 타이머마다 켜짐(active)과 enable이 설치 앞과 같다(사람이 꺼 둔 타이머 하나는 꺼진 채, 나머지는 다시 켠다).
    fs.rmSync(판.p('sd/enabled-synk-collect-push.timer'));
    판.sd('synk-collect-push.timer.ActiveState', 'inactive\n');
    const 단위상태 = () => 깨우개.map((u) => `${u} ${판.상태(u)} ${판.있나(`sd/enabled-${u}`) ? 'enabled' : 'disabled'}`);
    const 앞상태 = 단위상태();
    for (const [이름, 고침, 까닭] of [
      ['크기 틀림', { size: B.size + 1 }, /크기가 매니페스트와 다르다/],
      ['sha256 틀림', { sha: 'f'.repeat(64) }, /sha256이 매니페스트와 다르다/],
      ['받기 실패', { 더: { CURL_RC: '22' } }, /받지 못했다/],
      ['Muse Code가 아님', { 더: { FAKE_MUSE_VERSION: 'grok 1.0.77' } }, /「Muse Code」를 내지 않았다\(끝 코드 0/],
      ['--version 실패', { 더: { FAKE_TOOL_RC: '3' } }, /「Muse Code」를 내지 않았다\(끝 코드 3/],
    ]) {
      const r = 뮤즈넣기(판, B, 고침);
      assert.notEqual(r.code, 0, 이름);
      assert.match(r.err, 까닭, 이름);
      assert.equal(판.고리('opt/synk-collect/muse'), A.폴더, `${이름}: 고리를 바꾸지 않는다`);
      assert.deepEqual(받던자리(판), [], `${이름}: 받은 임시 폴더가 남지 않는다`);
      assert.deepEqual(fs.readdirSync(판.p('opt/synk-collect')).filter((x) => x.startsWith('muse-1.4.26')), [], `${이름}: 새 판 폴더를 남기지 않는다`);
      assert.ok(!판.있나('etc/synk-collect/off') && !판.있나('etc/synk-collect/off.install'), `${이름}: 처음대로 켠 채 둔다`);
      assert.deepEqual(단위상태(), 앞상태, `${이름}: 타이머마다 active · enable이 설치 앞과 같다`);
    }
    assert.ok(앞상태.includes('synk-collect-lane@muse.timer active enabled') && 앞상태.includes('synk-collect-push.timer inactive disabled'), 앞상태.join('\n'));

    // 새 판은 새 폴더에 깔고 고리만 바꾼다. 옛 판 폴더는 지우지 않는다(되돌릴 자리).
    const r3 = 뮤즈넣기(판, B);
    assert.equal(r3.code, 0, r3.err);
    assert.equal(판.고리('opt/synk-collect/muse'), B.폴더);
    assert.ok(fs.existsSync(쓰는중), '옛 판 폴더는 그대로 둔다');

    // --확인도 muse 줄 사용자로 --version만 본다. 받은 muse는 root로 돌린 적이 없다.
    const s = 판.run(['status']);
    assert.equal(s.code, 0, s.err);
    assert.match(s.out, /^muse: Muse Code /m);
    assert.ok(s.log.some((l) => l.startsWith('tool synk-collect-muse ') && l.endsWith('/opt/synk-collect/muse/muse --version')), s.log.join('\n'));
    const 도구 = 판.log().filter((l) => l.startsWith('tool ') && /\/muse( |$)/.test(l));
    assert.ok(도구.length >= 5, 도구.join('\n'));
    assert.deepEqual(도구.filter((l) => !l.startsWith('tool synk-collect-muse ')), [], '받은 muse는 muse 줄 사용자로만 돌린다');
    assert.deepEqual(판.샌것(), []);
  } finally { 판.done(); }
});

test('서버 준비(흉내 실행): muse 로그인은 라벨 꼴만 받고, 계정 자리를 muse 줄 사용자 권한으로 만든 뒤 그 사용자로 XDG_CONFIG_HOME=계정 자리 · META_API_KEY 없는 환경에서 띄운다. 로그인 확인 · 기록은 메일 · tier 글을 찍지 않는다', () => {
  const 판 = 셸판();
  try {
    for (const 나쁨 of ['', 'm', 'Muse1', 'muse_1', 'a'.repeat(25), '../x', 'muse1 x']) {
      const r = 판.run(['login-muse', 나쁨]);
      assert.notEqual(r.code, 0, 나쁨);
      assert.match(r.err, /login-muse <라벨>/, 나쁨);
      assert.ok(!r.log.some((l) => /^(runuser|systemd-run|install) /.test(l)), `${나쁨}: 아무것도 만들지 않는다`);
    }
    const 안깔림 = 판.run(['login-muse', 'muse1']);
    assert.notEqual(안깔림.code, 0);
    assert.match(안깔림.err, /muse가 깔려 있지 않다/);
    assert.equal(뮤즈넣기(판, 뮤즈파일(판, '1.4.25-R9361.1')).code, 0);

    const r = 판.run(['login-muse', 'muse1']);
    assert.equal(r.code, 0, r.err);
    const 홈 = `${판.t}/var/lib/synk-collect-muse`, 자리 = `${홈}/accounts/muse1`;
    assert.ok(r.log.includes(`runuser synk-collect-muse install -d -m 0700 ${홈}/accounts ${자리}`), r.log.join('\n'));
    // 주인 기록은 「주인 자리」 꼴이다(자리는 줄 끝까지, 빈칸이 있어도 된다).
    const 주인 = (x) => 판.글('sd/owners').split('\n').filter((l) => l.slice(l.indexOf(' ') + 1) === x).map((l) => l.slice(0, l.indexOf(' '))).at(-1);
    assert.equal(주인(자리), 'synk-collect-muse', '계정 자리는 muse 줄 사용자가 만든다');
    assert.ok(!r.log.some((l) => /^(chown|chmod) /.test(l) && l.includes(홈)), 'root가 muse 홈 안의 주인 · 권한을 바꾸지 않는다');
    const 띄움 = r.log.find((l) => l.startsWith('systemd-run '));
    assert.ok(띄움, r.log.join('\n'));
    for (const 조각 of ['--unit=synk-collect-login-muse', '--uid=synk-collect-muse', '--gid=synk-collect-muse', `Environment=HOME=${홈}`, `Environment=XDG_CONFIG_HOME=${자리}`, 'UnsetEnvironment=META_API_KEY']) {
      assert.ok(띄움.includes(조각), `${조각}: ${띄움}`);
    }
    // GM7: muse login의 출력은 거르개(제어 글 지움 → 메일 꼴 · tier 줄 뺌)를 거쳐 기록 파일로 간다. 끝 코드는 muse login의 것이다.
    assert.ok(띄움.includes(` /bin/bash -c set -o pipefail; '${판.t}/opt/synk-collect/muse/muse' login 2>&1 | sed -u -e `), 띄움);
    assert.ok(띄움.endsWith(` | { grep --line-buffered -Eiv '@|tier' || true; }`), 띄움);
    assert.ok(!/[$%]/.test(띄움.slice(띄움.indexOf(' /bin/bash -c '))), 'systemd가 푸는 $ · %가 명령 인자에 없다');
    assert.ok(!r.log.some((l) => l.startsWith('tool ') && l.includes('login')), '로그인을 직접(root로) 돌리지 않는다');

    // GG4 · GM7: 로그인 단위처럼 실제로 돌려 보면(흉내 muse가 색 글자 · CR이 섞인 주소 줄, 메일 줄, tier 줄을 낸다) 서버에 남는 기록 파일과
    // 보이는 안내 모두 주소 · 코드 줄만 있고 메일 · tier · 제어 글이 없다. 로그인은 muse 줄 사용자로만 돈다.
    const 돌림 = 판.run(['login-muse', 'muse1'], { FAKE_RUN_LOGIN: '1' });
    assert.equal(돌림.code, 0, 돌림.err);
    assert.deepEqual(돌림.log.filter((l) => l.startsWith('tool ')), [`tool synk-collect-muse ${판.t}/opt/synk-collect/muse/muse login`], 돌림.log.join('\n'));
    const 남은기록 = 판.글('run/synk-collect-login/muse.log');
    assert.match(남은기록, /^Open https:\/\/example\.invalid\/device and enter code ABCD-EFGH$/m, 남은기록);
    assert.match(남은기록, /^Waiting for approval$/m, 남은기록);
    assert.ok(!/@|TIER-SECRET|\x1b|\x07|\r/i.test(남은기록), `서버에 남는 기록에 메일 · tier · 제어 글이 없다: ${JSON.stringify(남은기록)}`);
    assert.match(돌림.out, /^Open https:\/\/example\.invalid\/device and enter code ABCD-EFGH$/m, 돌림.out);
    assert.ok(!/person@|TIER-SECRET|\x1b|\x07|\r/.test(돌림.out + 돌림.err), 돌림.out + 돌림.err);

    // 로그인 확인: 계정마다 로그인 파일이 있는지와 쓴 %만 보인다(tier 글은 찍지 않는다). 몫은 muse 줄 사용자로 그 계정 자리에서 읽는다.
    fs.mkdirSync(판.p('opt/synk-collect/bin'), { recursive: true });
    fs.copyFileSync(판.p('opt/synk-argon-77yuhbs/bin/node'), 판.p('opt/synk-collect/bin/node'));
    fs.mkdirSync(판.p('var/lib/synk-collect-muse/accounts/muse1/muse'), { recursive: true });
    fs.writeFileSync(판.p('var/lib/synk-collect-muse/accounts/muse1/muse/auth.json'), '{"x":1}');
    assert.equal(판.run(['login-muse', 'muse2']).code, 0);
    const 확인 = 판.run(['login-status']);
    assert.equal(확인.code, 0, 확인.err);
    assert.match(확인.out, /^muse muse1: 로그인 있음, 몫 window 12% weekly 34%$/m);
    assert.match(확인.out, /^muse muse2: 로그인 없음$/m);
    assert.ok(!확인.out.includes('TIER-SECRET'), 'tier 글을 찍지 않는다');
    assert.deepEqual(확인.log.filter((l) => l.startsWith('tool ')).map((l) => l.replace(/^tool (\S+) \S+\/opt\/synk-collect\/muse\/muse /, 'tool $1 muse ')), ['tool synk-collect-muse muse usage --json']);
    assert.ok(확인.log.some((l) => l.startsWith('runuser synk-collect-muse env -i ') && l.includes(` XDG_CONFIG_HOME=${자리} `)), 확인.log.join('\n'));
    const 풀림 = 판.run(['login-status'], { FAKE_MUSE_NOLOGIN: '1' });
    assert.match(풀림.out, /^muse muse1: 로그인 있음, 몫 읽기 실패\(끝 코드 1\)$/m);

    // 로그인 기록: 주소 · 코드 줄은 보이고, 메일 꼴(@) · tier 줄과 색 글자는 뺀다.
    fs.writeFileSync(판.p('run/synk-collect-login/muse.log'), ['\x1b[1mOpen https://example.invalid/device and enter code ABCD-EFGH\x1b[0m', '', 'Signed in as person@example.invalid', 'Tier: TIER-SECRET', 'Waiting for approval'].join('\n') + '\n');
    const 기록 = 판.run(['login-log', 'muse']);
    assert.equal(기록.code, 0, 기록.err);
    assert.match(기록.out, /^Open https:\/\/example\.invalid\/device and enter code ABCD-EFGH$/m);
    assert.match(기록.out, /^Waiting for approval$/m);
    assert.ok(!/@|TIER-SECRET|\x1b/.test(기록.out), 기록.out);
    assert.notEqual(판.run(['login-log', 'gpt']).code, 0, '기록은 grok · muse만');
    assert.deepEqual(판.샌것(), []);
  } finally { 판.done(); }
});

test('설치 --도구 muse: PC가 Meta 공식 채널 → 매니페스트에서 x86_linux를 골라 install-muse에 넘긴다. [판]이 다르거나 주소가 정한 곳이 아니면 거절하고, 서버 명령 인자는 하나씩 홑따옴표로 감싼다', async () => {
  const { museArtifact, remoteCommand, MUSE_URL_PREFIX } = await 설치();
  const 판번호 = '1.4.25-R9361.1';
  const 매니페스트주소 = `${MUSE_URL_PREFIX}channel=muse&version=${판번호}&file=manifest.json`;
  const 실행주소 = 뮤즈주소(판번호);
  const 채널 = { channel: 'muse-stable', version: 판번호, manifest_url: 매니페스트주소, urgency: 'none', state: 'public' };
  const 매니 = { version: 판번호, checksum_algorithm: 'sha256', artifacts: {
    x86_macos: { url: 뮤즈주소(판번호, 'muse-x86-macos'), checksum: 'b'.repeat(64), size: 507643952 },
    x86_linux: { url: 실행주소, checksum: 'C1B728FB9732503C5E1869E3AD2F2C9BDB5B2638FB4CF398D6E2C46AA6D8F94A', size: 468724056 },
  } };
  const 받은 = [];
  const 망 = (채, 매, status = 200) => async (url, opt) => {
    받은.push([url, opt.redirect]);
    return { ok: status === 200, status, json: async () => (url.includes('/channels/') ? 채 : 매) };
  };
  const 맞음 = await museArtifact(null, 망(채널, 매니));
  assert.deepEqual(맞음, { url: 실행주소, size: 468724056, sha256: 'c1b728fb9732503c5e1869e3ad2f2c9bdb5b2638fb4cf398d6e2c46aa6d8f94a', version: 판번호 });
  assert.deepEqual(받은, [['https://api.meta.ai/muse-code/channels/muse-stable', 'error'], [매니페스트주소, 'error']], '채널 → 매니페스트 차례, 리디렉트는 받지 않는다');
  assert.deepEqual(await museArtifact(판번호, 망(채널, 매니)), 맞음);
  await assert.rejects(museArtifact('1.4.24-R9000.1', 망(채널, 매니)), /지금 판은 1\.4\.25-R9361\.1이다/);
  await assert.rejects(museArtifact('1.4', 망(채널, 매니)), /판 꼴/);
  await assert.rejects(museArtifact(null, 망({ ...채널, manifest_url: 'https://example.invalid/manifest.json' }, 매니)), /매니페스트 주소가 정한 곳이 아니다/);
  await assert.rejects(museArtifact(null, 망({ ...채널, manifest_url: 매니페스트주소.replace('https:', 'http:') }, 매니)), /매니페스트 주소가 정한 곳이 아니다/);
  await assert.rejects(museArtifact(null, 망({ ...채널, version: '1.4.26-R1.1' }, 매니)), /채널의 판과 매니페스트의 판/);
  const 바꾼 = (x) => ({ ...매니, artifacts: { ...매니.artifacts, x86_linux: { ...매니.artifacts.x86_linux, ...x } } });
  for (const url of ['https://lookaside.facebook.com/lookaside/other/download/?file=muse', 실행주소.replace('https:', 'http:'), `${실행주소}'`, `${실행주소} x`]) {
    await assert.rejects(museArtifact(null, 망(채널, 바꾼({ url }))), /받을 주소가 정한 곳이 아니다/, url);
  }
  await assert.rejects(museArtifact(null, 망(채널, { ...매니, artifacts: { x86_macos: 매니.artifacts.x86_macos } })), /받을 주소가 정한 곳이 아니다/);
  await assert.rejects(museArtifact(null, 망(채널, 바꾼({ checksum: 'abc' }))), /sha256 꼴/);
  for (const size of ['468724056', 0, -1, 1.5, 5 * 1024 ** 3]) await assert.rejects(museArtifact(null, 망(채널, 바꾼({ size }))), /크기/, String(size));
  await assert.rejects(museArtifact(null, 망(채널, { ...매니, checksum_algorithm: 'md5' })), /sha256이 아니다/);
  await assert.rejects(museArtifact(null, 망(채널, 매니, 503)), /채널을 읽지 못했다\(503\)/);
  // 서버 명령 줄: 주소의 ? & 를 원격 셸이 풀지 않게 인자마다 홑따옴표로 감싸고, 따옴표 · 빈칸 · $ 같은 글자는 받지 않는다.
  assert.equal(remoteCommand(['install-muse', 실행주소, '468724056', 'c'.repeat(64), 판번호]),
    `sudo -n bash -s -- 'install-muse' '${실행주소}' '468724056' '${'c'.repeat(64)}' '${판번호}'`);
  for (const 나쁨 of ["a'b", 'a b', 'a$b', 'a;b', 'a`b', '', 'a\nb', 'a|b']) assert.throws(() => remoteCommand(['x', 나쁨]), /인자 꼴/, JSON.stringify(나쁨));
  // 받은 값을 그대로 install-muse에 넘기고(받기 시간만큼 더 기다린다), 로그인은 라벨 꼴을 본 뒤에만 부른다. PC와 서버의 접두가 같다.
  const src = fs.readFileSync(path.join(DIR, '설치.mjs'), 'utf8');
  assert.match(src, /prep\(host, \['install-muse', art\.url, String\(art\.size\), art\.sha256, art\.version\], \{ timeout: MUSE_TIMEOUT \}\)/);
  assert.match(src, /const remote = remoteCommand\(args\);/);
  assert.match(src, /if \(!label \|\| !LABEL\.test\(label\)\) throw[^\n]*\n\s*prep\(host, \['login-muse', label\]\);/);
  assert.match(src, /if \(lane !== 'grok' && lane !== 'muse'\) throw/);
  assert.ok(준비글().includes(`MUSE_URL_PREFIX='${MUSE_URL_PREFIX}'`), '서버의 접두와 같다');
});

test('codex 꾸러미: 기대 무결성 값은 npm 저장소의 dist.integrity이고, PC 파일이 그와 다르면 올리지 않는다', async () => {
  const { codexIntegrity } = await 설치();
  const buf = Buffer.from('공식 꾸러미 바이트');
  const 공식 = 'sha512-' + crypto.createHash('sha512').update(buf).digest('base64');
  const 받은주소 = [];
  const npm = (meta, status = 200) => async (url) => { 받은주소.push(url); return { ok: status === 200, status, json: async () => meta }; };
  const 맞음 = { name: '@openai/codex', version: '0.172.0-linux-x64', dist: { integrity: 공식 } };
  assert.equal(await codexIntegrity(buf, '0.172.0', npm(맞음)), 공식);
  assert.deepEqual(받은주소, ['https://registry.npmjs.org/@openai%2fcodex/0.172.0-linux-x64']);
  await assert.rejects(codexIntegrity(Buffer.from('바뀐 꾸러미 바이트'), '0.172.0', npm(맞음)), /공식 배포본.*다르다/, '파일 이름이 맞아도 바이트가 다르면 멈춘다');
  await assert.rejects(codexIntegrity(buf, '0.172.0', npm({ ...맞음, version: '0.171.0-linux-x64' })), /무결성 값이 없다/);
  await assert.rejects(codexIntegrity(buf, '0.172.0', npm({ ...맞음, name: 'codex' })), /무결성 값이 없다/);
  await assert.rejects(codexIntegrity(buf, '0.172.0', npm({ ...맞음, dist: { shasum: 'abc' } })), /무결성 값이 없다/);
  await assert.rejects(codexIntegrity(buf, '0.172.0', npm(맞음, 404)), /읽지 못했다\(404\)/);
  await assert.rejects(codexIntegrity(buf, '0.172', npm(맞음)), /판 꼴/);
  const src = fs.readFileSync(path.join(DIR, '설치.mjs'), 'utf8');
  assert.ok(/const integrity = await codexIntegrity\(buf, version\);/.test(src) && !/const integrity = 'sha512-' \+ crypto/.test(src), '올릴 때 PC 파일에서 기대 값을 셈하지 않는다');
});

// ---------- 정본 노드 synk-auto-1(2026-12-04 synk-company-2에서 이전) ----------

// 노드.mjs 대신 끼우는 가짜. KNOWN은 임시 폴더라 진짜 ~/.ssh를 읽지도 쓰지도 않는다.
function 가짜노드({ id = '2686786313402650558', ip = '34.47.95.47', name = 'synk-auto-1', project = 'project-8e081299-8708-4cc1-9aa', zone = 'asia-northeast3-a', 토큰 = async () => 'tok-fake', 주소 = null } = {}) {
  const dir = 임시('node');
  const KNOWN = path.join(dir, 'known_hosts_synk_auto');
  fs.writeFileSync(KNOWN, 'synk-auto ssh-ed25519 AAAA\n');
  if (id !== null) fs.writeFileSync(`${KNOWN}.id`, `${id}\n`);
  const 부름 = [];
  return {
    부름, PROJECT: project, NAME: name, ZONE: zone, KNOWN, 토큰,
    currentAddress: 주소 || (async (o) => { 부름.push(o); return ip; }),
  };
}

test('정본 노드: 설치는 synk-auto-1(yuhobuilds 프로젝트 · 영역 · 인스턴스 id · 고정 IP)과 synk_auto 열쇠 · known_hosts_synk_auto · 별칭 synk-auto로 붙고, 노드.mjs의 값과 같다', async () => {
  const m = await 설치();
  assert.deepEqual({ ...m.NODE }, { name: 'synk-auto-1', project: 'project-8e081299-8708-4cc1-9aa', zone: 'asia-northeast3-a', id: '2686786313402650558', staticIp: '34.47.95.47' });
  assert.ok(Object.isFrozen(m.NODE));
  assert.equal(m.PROJECT, m.NODE.project);
  assert.equal(m.KEY, path.join(os.homedir(), '.ssh', 'synk_auto'));
  assert.equal(m.KNOWN, path.join(os.homedir(), '.ssh', 'known_hosts_synk_auto'));
  assert.equal(m.ALIAS, 'synk-auto');
  const args = m.sshArgs();
  assert.ok(args.includes('HostKeyAlias=synk-auto'));
  assert.ok(args.includes(m.KEY));
  assert.ok(args.includes('UserKnownHostsFile=' + m.KNOWN.replaceAll('\\', '/')));
  assert.ok(!args.join(' ').includes('synk-argon-standby'));
  const 노드 = await import(pathToFileURL(path.join(REPO, 'tools', '자동화서버', '노드.mjs')).href);
  assert.deepEqual([노드.PROJECT, 노드.NAME, 노드.ZONE, 노드.KEY, 노드.KNOWN, 노드.ALIAS], [m.NODE.project, m.NODE.name, m.NODE.zone, m.KEY, m.KNOWN, m.ALIAS]);
  const 글 = fs.readFileSync(path.join(DIR, '설치.mjs'), 'utf8');
  assert.ok(!/synk-bake-unmet27|8318146427425792493|synk_company_20261008|known_hosts_synk_argon|모델정책/.test(글));
});

test('address(): 노드 이름 · 고정한 인스턴스 id · GCE 주소가 정본과 같을 때만 고정 IP를 주고, 노드.mjs에 토큰과 같은 known을 넘긴다', async () => {
  const { address } = await 설치();
  const 노드 = 가짜노드();
  assert.equal(await address({ 노드 }), '34.47.95.47');
  assert.deepEqual(노드.부름, [{ tok: 'tok-fake', known: 노드.KNOWN, expectedId: '2686786313402650558' }]);
});

test('address(): IP가 고정 IP와 다르거나 · .id가 없거나 다르거나 · 노드 이름 · 프로젝트 · 영역이 다르면 SPARE_NODE_MISMATCH로 멈춘다(id가 틀리면 GCE를 부르지도 않는다)', async () => {
  const { address } = await 설치();
  await assert.rejects(address({ 노드: 가짜노드({ ip: '34.47.95.48' }) }), /^Error: SPARE_NODE_MISMATCH$/);
  for (const o of [{ id: null }, { id: '8318146427425792493' }, { id: '' }, { name: 'synk-company-2' }, { project: 'synk-bake-unmet27' }, { zone: 'asia-northeast3-b' }]) {
    const 노드 = 가짜노드(o);
    await assert.rejects(address({ 노드 }), /^Error: SPARE_NODE_MISMATCH$/, JSON.stringify(o));
    assert.equal(노드.부름.length, 0, JSON.stringify(o));
  }
});

test('address(): 토큰 실패 · GCE 조회 실패는 비밀값이나 응답 문구 없이 고정 코드로만 던진다', async () => {
  const { address } = await 설치();
  const 비밀 = 'refresh_token=1//SECRET-xyz';
  for (const 노드 of [가짜노드({ 토큰: async () => { throw new Error(`Unexpected token in JSON "${비밀}"`); } }), 가짜노드({ 토큰: async () => '' })]) {
    await assert.rejects(address({ 노드 }), (e) => e.message === 'GCE_TOKEN_FAILED' && !e.message.includes('SECRET'));
  }
  await assert.rejects(address({ 노드: 가짜노드({ 주소: async () => { throw new Error(`서버 조회 실패 403: ${비밀}`); } }) }), (e) => e.message === 'GCE_READ_FAILED');
  await assert.rejects(address({ 노드: 가짜노드({ 주소: async () => { throw new Error('NODE_NOT_RUNNING'); } }) }), (e) => e.message === 'NODE_NOT_RUNNING');
});

test('docs 줄 단위(12-11 contest-gemini agy): AGY_BIN · 45분 · 1G를 두고 허용계정들(부르기agy.mjs 정본) 홈의 .gemini만 쓰기 열며, 다른 줄 · 선별 · 올리기에서는 그 홈들이 보이지 않는다', async () => {
  const { 허용계정들 } = await import(pathToFileURL(path.join(__dirname, '../tools/수집서버/lib/부르기agy.mjs')).href);
  assert.equal(허용계정들.length, 6);
  const 유효 = 단위읽개(UNITS);
  const docs = 유효('synk-collect-lane@docs.service');
  const 서 = docs.칸.Service;
  assert.equal(docs.환경.get('AGY_BIN'), '/opt/synk-argon-77yuhbs/bin/agy');
  assert.equal(서.MemoryMax.at(-1), '1G');
  assert.equal(서.TimeoutStartSec.at(-1), '45min');
  const 쓰기 = 경로들(서.ReadWritePaths);
  // ① 허용 계정마다 그 홈의 .gemini만 쓰기 연다(홈 전체는 열지 않는다)
  for (const n of 허용계정들) {
    assert.ok(쓰기.includes(`/var/lib/synk-argon-${n}/.gemini`), `docs 줄이 ${n} 홈의 .gemini를 쓴다`);
    assert.ok(!쓰기.includes(`/var/lib/synk-argon-${n}`), `${n} 홈 전체는 열지 않는다`);
  }
  // 쓰기 연 agy 홈은 허용 계정 밖에 없다
  const 연홈 = [...new Set(쓰기.map((x) => /^\/var\/lib\/synk-argon-([a-z0-9-]+)\//.exec(x)?.[1]).filter(Boolean))].sort();
  assert.deepEqual(연홈, [...허용계정들].sort());
  // 다른 다섯 단위는 허용 계정 홈을 빠짐없이 막는다
  for (const s of ['synk-collect-lane@gpt.service', 'synk-collect-lane@grok.service', 'synk-collect-lane@muse.service', 'synk-collect-screen.service', 'synk-collect-push.service']) {
    const 막음 = 경로들(유효(s).칸.Service.InaccessiblePaths);
    for (const n of 허용계정들) assert.ok(막음.includes(`/var/lib/synk-argon-${n}`), `${s}: synk-argon-${n}이 막혀 있지 않다`);
  }
});

test('agy 허용 계정(GB4 · B4 · GA10): 허용계정들 밖의 이름(extra01 · ultra1)과 일곱 개 이상은 서버준비.sh CONFIG_CHECK_JS와 설정풀기 둘 다 거절한다', async () => {
  const m = /^CONFIG_CHECK_JS='\n([\s\S]*?)\n'$/m.exec(준비글());
  const { 설정풀기, 허용계정들 } = await import(pathToFileURL(path.join(__dirname, '../tools/수집서버/lib/부르기agy.mjs')).href);
  const tmp = 임시('config-agy-accounts');
  const 서버 = (body) => {
    const f = path.join(tmp, `c-${crypto.randomBytes(4).toString('hex')}.json`);
    fs.writeFileSync(f, JSON.stringify(body));
    return spawnSync(process.execPath, ['-e', m[1], f], { encoding: 'utf8', windowsHide: true }).status;
  };
  try {
    for (const n of 허용계정들) { assert.equal(서버({ agy: { accounts: [n] } }), 0, n); assert.equal(설정풀기({ agy: { accounts: [n] } }).됨, true, n); }
    assert.equal(서버({ agy: { accounts: [...허용계정들] } }), 0);
    for (const accounts of [['extra01'], ['77yuhbs', 'ultra1'], [...허용계정들, 'extra01']]) {
      assert.notEqual(서버({ agy: { accounts } }), 0, accounts.join(','));
      assert.deepEqual(설정풀기({ agy: { accounts } }), { 됨: false, 칸: 'agy.accounts' }, accounts.join(','));
    }
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});


test('agy.bin 파일시스템 검사(r3 GA1~GA5 · Fable 5.2 대안 A): 서버준비.sh CONFIG_CHECK_JS와 부르기agy.실행파일안전은 같은 가짜 lstat 표에서 1:1로 같다 — 링크는 어디서든 거절, 미설치는 부모가 모두 안전할 때만 받고 realpath는 쓰지 않는다', async () => {
  const m = /^CONFIG_CHECK_JS='\n([\s\S]*?)\n'$/m.exec(준비글());
  assert.ok(m, 'CONFIG_CHECK_JS가 없다');
  assert.doesNotMatch(m[1], /realpathSync/, '설치 검사에 realpath가 남아 있다');
  const agy = await import(pathToFileURL(path.join(__dirname, '../tools/수집서버/lib/부르기agy.mjs')).href);
  const tmp = 임시('config-agy-fs');
  // 가짜 파일시스템: POSIX 서버처럼 보이게 process.platform을 linux로 두고 fs.lstatSync를 표로 바꾼다(realpath · stat을 부르면 바로 깨진다)
  const 앞실행 = path.join(tmp, 'fakefs.cjs');
  fs.writeFileSync(앞실행, `
const fs = require('fs');
const 표 = JSON.parse(process.env.FAKE_FS);
Object.defineProperty(process, 'platform', { value: 'linux' });
const 오류 = (code, p) => Object.assign(new Error(code + ' ' + p), { code });
const 꼴 = (e) => ({ uid: e.uid, mode: e.mode, isSymbolicLink: () => !!e.link, isFile: () => !e.link && (e.mode & 0o170000) === 0o100000, isDirectory: () => !e.link && (e.mode & 0o170000) === 0o040000 });
fs.lstatSync = (p) => { const e = 표[p]; if (!e) throw 오류('ENOENT', p); if (e.오류) throw 오류(e.오류, p); return 꼴(e); };
const 금지 = () => { throw new Error('realpath/stat 금지'); };
fs.realpathSync = 금지; fs.realpathSync.native = 금지; fs.statSync = 금지;
`);
  // 같은 표를 프로세스 안에서 읽는 가짜 lstat(부르기agy.실행파일안전에 준다)
  const 가짜lstat = (표) => (p) => {
    const e = 표[p];
    if (!e) throw Object.assign(new Error('ENOENT ' + p), { code: 'ENOENT' });
    if (e.오류) throw Object.assign(new Error(e.오류 + ' ' + p), { code: e.오류 });
    return { uid: e.uid, mode: e.mode, isSymbolicLink: () => !!e.link, isFile: () => !e.link && (e.mode & 0o170000) === 0o100000, isDirectory: () => !e.link && (e.mode & 0o170000) === 0o040000 };
  };
  const 검사 = (bin, 표) => {
    const f = path.join(tmp, `c-${crypto.randomBytes(4).toString('hex')}.json`);
    fs.writeFileSync(f, JSON.stringify({ agy: { bin } }));
    const r = spawnSync(process.execPath, ['-r', 앞실행, '-e', m[1], f], { encoding: 'utf8', windowsHide: true, env: { ...process.env, FAKE_FS: JSON.stringify(표) } });
    return { code: r.status, err: r.stderr };
  };
  const 폴더 = (mode = 0o755, uid = 0) => ({ uid, mode: 0o040000 | mode });
  const 파일 = (mode = 0o755, uid = 0) => ({ uid, mode: 0o100000 | mode });
  const 링크 = (link, uid = 0) => ({ uid, mode: 0o120777, link });
  const bin = '/opt/synk-argon-77yuhbs/bin/agy';
  const 바탕 = { '/': 폴더(), '/opt': 폴더(), '/usr': 폴더(), '/usr/lib': 폴더(), '/usr/lib/agy': 폴더(), '/usr/lib/agy/agy': 파일() };
  const 집 = { '/opt/synk-argon-77yuhbs': 폴더(), '/opt/synk-argon-77yuhbs/bin': 폴더() };
  const 표들 = [
    ['설치 전 · 상위 폴더부터 없음', bin, { ...바탕 }, '없음'],
    ['설치 전 · 대상만 없음', bin, { ...바탕, ...집 }, '없음'],
    ['보호된 자리의 root 파일', bin, { ...바탕, ...집, [bin]: 파일() }, '안전'],
    ['/usr/local/bin의 root 파일', '/usr/local/bin/agy', { ...바탕, '/usr/local': 폴더(), '/usr/local/bin': 폴더(), '/usr/local/bin/agy': 파일() }, '안전'],
    ['최종 파일이 root 링크(대상 안전)', bin, { ...바탕, ...집, [bin]: 링크('/usr/lib/agy/agy') }, '불안전'],
    ['끊긴 최종 링크', bin, { ...바탕, ...집, [bin]: 링크('/usr/lib/agy/없음') }, '불안전'],
    ['미설치 · bin 폴더가 root 링크(GA3)', bin, { ...바탕, '/opt/synk-argon-77yuhbs': 폴더(), '/opt/synk-argon-77yuhbs/bin': 링크('/usr/lib/agy') }, '불안전'],
    ['설치 · 홈 폴더가 root 링크', bin, { ...바탕, '/opt/synk-argon-77yuhbs': 링크('/usr/lib'), '/opt/synk-argon-77yuhbs/bin': 폴더(), [bin]: 파일() }, '불안전'],
    ['/usr/local이 링크', '/usr/local/bin/agy', { ...바탕, '/usr/local': 링크('/usr/lib') }, '불안전'],
    ['설치 전 · /opt를 누구나 쓸 수 있다', bin, { ...바탕, '/opt': 폴더(0o777) }, '불안전'],
    ['설치 전 · 상위 폴더가 서비스 사용자 것', bin, { ...바탕, '/opt/synk-argon-77yuhbs': 폴더(0o755, 1000) }, '불안전'],
    ['중간 폴더 그룹 쓰기(0775)', bin, { ...바탕, ...집, '/opt/synk-argon-77yuhbs/bin': 폴더(0o775), [bin]: 파일() }, '불안전'],
    ['중간 폴더 다른 사용자 쓰기(0757) · 미설치', bin, { ...바탕, ...집, '/opt/synk-argon-77yuhbs/bin': 폴더(0o757) }, '불안전'],
    ['중간이 파일', bin, { ...바탕, '/opt/synk-argon-77yuhbs': 파일() }, '불안전'],
    ['파일을 그룹이 쓸 수 있다', bin, { ...바탕, ...집, [bin]: 파일(0o775) }, '불안전'],
    ['파일이 서비스 사용자 것', bin, { ...바탕, ...집, [bin]: 파일(0o755, 1000) }, '불안전'],
    ['대상이 폴더', bin, { ...바탕, ...집, [bin]: 폴더() }, '불안전'],
    ['중간 lstat EACCES', bin, { ...바탕, '/opt/synk-argon-77yuhbs': { 오류: 'EACCES' } }, '불안전'],
    ['/ 를 누구나 쓸 수 있다', bin, { ...바탕, '/': 폴더(0o777), ...집, [bin]: 파일() }, '불안전'],
  ];
  try {
    for (const [이름, b, 표, 기대] of 표들) {
      const 앱 = agy.실행파일안전(b, { 플랫폼: 'linux', lstat: 가짜lstat(표) });
      assert.equal(앱.상태, 기대, `부르기agy: ${이름}`);
      const 서버 = 검사(b, 표);
      assert.equal(서버.code, 기대 === '불안전' ? 6 : 0, `서버준비.sh: ${이름} ${서버.err}`);
      if (기대 === '불안전') assert.match(서버.err, /KEY=agy\.bin/, 이름);
    }
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});
