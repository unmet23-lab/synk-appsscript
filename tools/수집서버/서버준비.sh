#!/usr/bin/env bash
# 수집 서버(예비 노드 synk-company-2) 준비 — PC의 `node tools/수집서버/설치.mjs`가 이 글을 ssh 표준 입력으로 보내
# `sudo bash -s -- <명령> …`으로 돌린다. 서버에 이 파일을 두지 않는다. 여러 번 불러도 같다(멱등).
# 설계: docs/수집서버_24시간_설계.md 6-3 · 6-4 · 6-5. 비밀값(판 올리기 토큰)은 화면에 내지 않고 해시만 낸다.
#
# 네 가지를 꼴로 지킨다(12-04 세 번째 검수의 설계 검토).
# 1. 잠금 하나 · 프로세스 하나: 상태를 바꾸는 명령(install-all · install-codex · install-grok · install-muse · install-gpt-auth · enable)은 시작하자마자
#    root만 들어가는 폴더의 잠금(/run/synk-collect-install/lock)을 flock -n으로 잡는다. 못 잡으면 아무것도 바꾸지 않고 누가 언제부터
#    쥐고 있는지 보이며 끝난다(끝 코드 75). 설치는 install-all 한 프로세스가 잠금을 쥔 채 멈춤 → 준비 → 설정 → 코드 → 단위(검증) →
#    다시 켬(→ 켜기)을 끝까지 한다. 연결이 끊겨도 멈추지 않고(HUP · PIPE 무시, 출력은 기록 파일에 쓰고 끝에 한 번 보냄) 결과를
#    /etc/synk-collect/install.last 한 줄에 남겨 status(--확인)가 보인다. 끄기(disable)는 잠금을 잡지 않고 언제나 돈다.
# 2. 표시 둘의 주인이 따로다: off는 사람(enable · disable)만, off.install은 설치의 멈춤 · 다시 켬만 쓰고 걷는다. 서비스 단위는 둘 가운데
#    하나만 있어도 돌지 않는다. 표시는 켤 것을 모두 켜고 하나하나 active인지 읽은 뒤에만 걷는다(걷기가 실패해도 실패다). 하나라도 못 하면
#    이번에 켠 것을 다시 멈추고 표시를 둔 채 실패한다. install-all이 남긴 표시는 다음 install-all만 이어서 걷고, 한 번에 끝나는 도구 바꾸기가
#    다시 켬만 못 해 남긴 표시는 다음 도구 바꾸기나 install-all이 이어받아 끝에 다시 켜며 걷는다.
#    || · if 문맥에서 불리는 함수 안과 「a && b」의 앞 명령에는 set -e가 듣지 않는다. 그래서 표시를 두고 걷는 일, 설정 · 코드 · 고리
#    바꾸기, 끄기는 결과를 그 자리에서 직접 본다(|| die · if).
# 3. root는 서비스 사용자가 바꿀 수 있는 경로를 따라가며 권한 · 주인을 바꾸지 않는다. 수집함 폴더와 권한은 systemd-tmpfiles 선언으로
#    맞춘다(tmpfiles는 고리를 따라가지 않고 O_NOFOLLOW로 연 자리에만 권한을 건다. 고리나 다른 종류가 끼어 있으면 준비가 멈춘다).
# 4. 받은 실행 파일(codex · grok · muse)은 root로 돌리지 않는다. 검증(--version)과 status도 그 도구를 실제로 돌릴 줄 사용자로 한다. 같은
#    판을 다시 깔아도 쓰는 폴더를 지우지 않는다(판과 내용으로 이름 지은 폴더에 깔고 고리만 바꾼다).
set -euo pipefail
umask 022
export LANG=C.UTF-8 TZ=Asia/Seoul
# 연결이 끊겨도(ssh가 닫혀도) 하던 일을 정해진 끝까지 한다: 끊김(HUP)과 닫힌 출력에 쓸 때의 신호(PIPE)에 죽지 않는다.
trap '' HUP PIPE

ROOT=/srv/synk-collect
OPT=/opt/synk-collect
ETC=/etc/synk-collect
UNITS=/etc/systemd/system
TMPFILES=/etc/tmpfiles.d/synk-collect.conf
# 설치 잠금: root만 들어가는 0700 폴더 안에 둔다. 누구나 쓰는 /run/lock 바로 아래면 다른 사용자가 같은 이름을 먼저 만들거나 열어 쥘 수 있다.
LOCK_DIR=/run/synk-collect-install
LOCK=$LOCK_DIR/lock
# 잠금을 쥔 명령의 출력 기록. 끝에 한 번 보내고, 연결이 끊겼으면 status가 끝 몇 줄을 보인다.
RUN_LOG=$LOCK_DIR/last.log
ARGON_USER=synk-argon-ultra
ARGON_HOME=/var/lib/synk-argon-77yuhbs
ARGON_NODE=/opt/synk-argon-77yuhbs/bin/node
GPT_USER=synk-collect-gpt
GROK_USER=synk-collect-grok
MUSE_USER=synk-collect-muse
GPT_HOME=/var/lib/synk-collect-gpt
GROK_HOME=/var/lib/synk-collect-grok
# muse 줄: 계정마다 accounts/<라벨>(XDG_CONFIG_HOME, 로그인은 그 안의 muse/auth.json), 회차마다 work/ 아래 빈 폴더를 쓴다.
MUSE_HOME=/var/lib/synk-collect-muse
# muse를 받는 곳: PC(설치.mjs --도구 muse)가 Meta 안정판 매니페스트에서 고른 x86_linux 주소는 이 접두로 시작하는 https만 받는다.
MUSE_URL_PREFIX='https://lookaside.facebook.com/lookaside/muse/download/?'
LOGIN_LOGS=/run/synk-collect-login
TIMERS=(synk-collect-lane@gpt.timer synk-collect-lane@grok.timer synk-collect-lane@docs.timer synk-collect-lane@muse.timer synk-collect-screen.timer synk-collect-push.timer synk-collect-list.timer)
PATHS=(synk-collect-screen.path)
SERVICES=(synk-collect-lane@gpt.service synk-collect-lane@grok.service synk-collect-lane@docs.service synk-collect-lane@muse.service synk-collect-screen.service synk-collect-push.service synk-collect-list.service)
# 도는 회차를 기다리는 한도(초). 설치.mjs의 WAIT_SEC와 같다. 넘기면 바꾸지 않고 처음대로 켠 채 끝난다(다음에 다시 부른다).
WAIT_DEFAULT=1200

# 출력이 닫혀 있어도(연결이 끊김) 쓰기 실패로 멈추지 않는다.
say() { printf '%s\n' "$*" 2>/dev/null || true; }
WHY=
die() { WHY="$*"; printf 'ERROR %s\n' "$*" >&2 2>/dev/null || true; exit 1; }
# 잠금(fd 9)과 잠금 명령이 비켜 둔 원래 출력(fd 7 · 8)을 닫고 부른다. 받은 도구나 node가 남긴 자식이 잠금이나 ssh 출력을 쥔 채 남지 않게.
nofd() { "$@" 7>&- 8>&- 9>&-; }
# GPT 줄 사용자 홈 안은 그 사용자가 바꿀 수 있는 자리라, root가 직접 쓰지 않고 그 사용자 권한으로만 쓴다(링크를 따라 홈 밖에 쓰지 않게).
as_gpt() { nofd runuser -u "$GPT_USER" -- "$@"; }
# muse 줄 사용자 홈(계정 자리)도 같은 까닭으로 그 사용자 권한으로만 만든다.
as_muse() { nofd runuser -u "$MUSE_USER" -- "$@"; }
# 새 로그인을 검사하는 동안 둔 폴더(install_gpt_auth). 어디서 끝나든 지운다.
GPT_STAGE=
drop_gpt_stage() { if [ -n "$GPT_STAGE" ]; then as_gpt rm -rf -- "$GPT_STAGE" || true; GPT_STAGE=; fi; }

# 받은 도구(codex · grok · muse)를 그 도구를 실제로 돌릴 줄 사용자로 돌린다. root로 돌리지 않는다. 환경은 비우고(env -i), HOME은 그
# 사용자가 만든 빈 임시 폴더라 로그인 파일을 건드리지 않으며, 표준 입력은 닫는다. 60초 한도이고, TERM을 받고도 끝나지 않으면 10초 뒤
# KILL로 끝낸다(잠금 · 설치 표시를 쥔 채 멈추지 않게). 잠금 fd는 넘기지 않는다(nofd).
TOOL_TIMEOUT=(timeout -k 10 60)
tool_run() { tool_run_xdg "$1" '' "${@:2}"; }
# 로그인 자리가 필요한 읽기(muse usage)는 XDG_CONFIG_HOME으로 그 사용자의 계정 자리 하나만 더 준다(빈 글이면 주지 않는다). API 키 꼴
# 변수는 env -i로 하나도 넘어가지 않는다.
tool_run_xdg() {
  local user=$1 xdg=$2 home rc=0
  shift 2
  home=$(cd / && nofd runuser -u "$user" -- mktemp -d /tmp/synk-collect-tool.XXXXXX) || return 1
  local -a envs=(HOME="$home" LANG=C.UTF-8 PATH=/usr/bin:/bin)
  if [ -n "$xdg" ]; then envs+=(XDG_CONFIG_HOME="$xdg"); fi
  (cd / && nofd runuser -u "$user" -- env -i "${envs[@]}" "${TOOL_TIMEOUT[@]}" "$@" </dev/null) || rc=$?
  (cd / && nofd runuser -u "$user" -- rm -rf -- "$home") || true
  return "$rc"
}

# $1(고리)이 $2와 같은 자리를 가리키면 참. 경로 글자가 아니라 같은 장치 · inode인지로 본다(바인드 마운트처럼 이름이 달라도 같은 폴더면 참).
linked_to() { [ "$1" -ef "$2" ]; }

# 도구 고리 바꾸기(install_codex · install_grok · install_muse): $OPT/<이름>을 dest를 가리키는 고리로 이름 바꾸기 한 번에 바꾼다. 12-03 앞의 설치가 남긴
# 진짜 폴더(고리가 아님)는 mv -T가 덮지 못하므로, 멈춤 안(도는 회차 없음)에서 그 폴더를 <이름>-legacy-<UTC 시각>으로 비켜 두고 바꾼다.
# 바꾸기가 실패하면 비켜 둔 폴더를 제자리로 돌린다. 비켜 둔 폴더는 지우지 않는다(되돌릴 자리).
swap_tool_link() {
  local name=$1 dest=$2 legacy=
  ln -sfn "$dest" "$OPT/$name.new" || return 1
  if [ -d "$OPT/$name" ] && [ ! -L "$OPT/$name" ]; then
    legacy="$OPT/$name-legacy-$(date -u +%Y%m%dT%H%M%SZ)"
    if ! mv -T "$OPT/$name" "$legacy"; then rm -f "$OPT/$name.new"; return 1; fi
  fi
  if ! mv -Tf "$OPT/$name.new" "$OPT/$name"; then
    if [ -n "$legacy" ]; then mv -T "$legacy" "$OPT/$name" || say "옛 $name 폴더를 제자리로 돌리지 못했다($legacy에 있다)"; fi
    rm -f "$OPT/$name.new"
    return 1
  fi
  if [ -n "$legacy" ]; then say "예전 $name 폴더는 $legacy로 비켜 두었다(지우지 않음)"; fi
}

# ---------- 잠금과 끝 ----------
LOCKED=           # 잠금을 쥔 명령 이름(쥐지 않았으면 빈 글)
LOGGING=          # 출력을 RUN_LOG로 비켜 두었나
UPLOADS=()        # 어디서 끝나든(잠금을 못 잡았어도) 지울, PC가 /tmp에 올린 사본
MUSE_STAGE=       # 어디서 끝나든 지울, muse를 받아 둔 임시 폴더(install_muse)
STAGE=
INSTALL_SHA=
INSTALL_ENABLE=

# PC가 /tmp에 올린 사본을 끝에 지울 목록에 넣는다. 꼴이 맞는 이름(/tmp/synk-collect-<종류>-<영숫자>.<확장자>)만 받는다.
keep_upload() {
  [[ "$1" =~ ^/tmp/synk-collect-$2-[a-z0-9]+\.$3$ ]] || return 1
  UPLOADS+=("$1")
}

# 잠금 주인(잠금 파일의 한 줄 「명령 시작epoch pid」)을 사람이 읽는 글로.
holder_text() {
  local name= since= pid=
  read -r name since pid 2>/dev/null < "$LOCK" || true
  if [ -z "$name" ] || ! [[ "$since" =~ ^[0-9]+$ ]]; then printf '누가 쥐었는지 아직 적히지 않음'; return 0; fi
  printf '%s, %s부터 %s분째, pid %s' "$name" "$(date -d "@$since" '+%Y-%m-%d %H:%M:%S %Z')" "$(( ($(date +%s) - since) / 60 ))" "${pid:-?}"
}

# 잠금을 잡는다. 못 잡으면 아무것도 바꾸지 않고 누가 언제부터 쥐고 있는지 보이며 끝난다(끝 코드 75, 올린 사본은 on_exit가 지운다).
take_lock() {
  install -d -o root -g root -m 0700 "$LOCK_DIR"
  exec 9<>"$LOCK"
  if ! flock -n 9; then
    exec 9>&-
    printf 'ERROR 다른 설치 명령이 서버에서 돌고 있다(%s). 아무것도 바꾸지 않았다. 그 명령이 끝난 뒤 다시 하고, 진행은 --확인으로 본다\n' "$(holder_text)" >&2 2>/dev/null || true
    exit 75
  fi
  LOCKED=$1
  printf '%s %s %s\n' "$1" "$(date +%s)" "$$" > "$LOCK"
}

# 잠금이 비었는지만 본다(바꾸지 않는다). 잠깐 잡아 보고 바로 놓는다.
lock_free() {
  [ -e "$LOCK" ] || return 0
  local free=1
  exec 9<"$LOCK"
  flock -n 9 || free=0
  exec 9<&-
  [ "$free" = 1 ]
}

# 잠금 명령의 출력은 기록 파일로 비켜 쓴다(연결이 끊겨도 쓰기가 실패하지 않게). 원래 출력은 7 · 8에 두었다가 끝에 한 번 보낸다.
start_log() {
  exec 7>&1 8>&2 >"$RUN_LOG" 2>&1
  LOGGING=1
}

# 잠금을 잡고 출력을 비켜 둔 뒤 부른다: locked <명령 이름> <함수> <인자…>
locked() {
  local name=$1
  shift
  take_lock "$name"
  start_log
  say "== $name 시작 $(date '+%Y-%m-%d %H:%M:%S %Z') pid $$"
  "$@"
}

# 설치 결과 한 줄(/etc/synk-collect/install.last): 시각, 결과(도는중 · 성공 · 실패), 멈춘 단계, 묶음 sha256, 켜기, 까닭. install-all이 단계마다
# 고쳐 쓰고 끝에 결과를 쓴다. 강제 종료로 끝을 못 적으면 「도는중」이 남고, status는 잠금이 비었는데 도는중이면 멈췄다고 보인다.
write_last() {
  local line
  line="$(date '+%Y-%m-%d %H:%M:%S %Z') install-all 결과=$1 단계=${STAGE:-시작} 묶음=${INSTALL_SHA:-?} 켜기=${INSTALL_ENABLE:-아니오}"
  if [ "$1" = 도는중 ]; then line="$line pid=$$"; fi
  if [ -n "${2:-}" ]; then line="$line 까닭=${2//$'\n'/ }"; fi
  { printf '%s\n' "$line" > "$ETC/install.last.new" && mv -f "$ETC/install.last.new" "$ETC/install.last"; } 2>/dev/null || true
}
stage() { STAGE=$1; write_last 도는중; say "-- 단계 $1"; }

# 어디서 끝나든: 올린 사본을 지우고, install-all이면 결과를 남기고, 잠금 주인 줄을 비우고, 비켜 둔 출력을 한 번 보낸다.
on_exit() {
  local rc=$? f
  set +e
  for f in ${UPLOADS[@]+"${UPLOADS[@]}"}; do rm -f -- "$f"; done
  if [ -n "$MUSE_STAGE" ]; then rm -rf -- "$MUSE_STAGE"; fi
  if [ "$rc" != 0 ] && [ -z "$WHY" ] && [ -n "$LOGGING" ]; then WHY=$(grep '^ERROR ' "$RUN_LOG" 2>/dev/null | tail -1 | sed 's/^ERROR //'); fi
  if [ "$LOCKED" = install-all ]; then
    if [ "$rc" = 0 ]; then write_last 성공; else write_last 실패 "${WHY:-끝 코드 $rc}"; fi
  fi
  if [ -n "$LOCKED" ]; then : > "$LOCK"; fi
  if [ -n "$LOGGING" ]; then
    exec 1>&7 2>&8 7>&- 8>&-
    cat "$RUN_LOG" 2>/dev/null
    if [ "$rc" != 0 ]; then printf 'ERROR %s\n' "${WHY:-명령이 실패했다(끝 코드 $rc)}" >&2 2>/dev/null; fi
  fi
}

# ---------- 표시와 멈춤 문 ----------
# off        : 사람의 꺼짐 표시. enable · disable만 쓰고 걷는다. 안의 글은 켜기가 끼어든 끄기를 알아보는 데만 쓴다.
# off.install: 설치가 멈춰 두었고 아직 다시 켜지 않았다는 표시. 설치의 멈춤만 만들고 다시 켬만 걷는다. 첫 줄
#              「install <명령> <시각> pid <pid>」의 명령이 주인이다. install-all이 남긴 표시(검증을 마치지 못한 설치)는 다음 install-all만
#              이어서 끝내며 걷는다. 도구 바꾸기(install-codex · install-grok · install-muse · install-gpt-auth)는 이름 바꾸기 한 번으로 바꾸므로
#              옛 것이나 새 것 하나가 온전하다. 그 표시는 다시 켬만 못 한 것이라 다음 도구 바꾸기나 install-all이 이어받아 끝에 다시 켜며
#              걷는다. 주인을 읽지 못하는 표시는 install-all의 것으로 본다. 표시가 있으면 서비스가 돌지 않고 --켜기는 거절한다.
# 서비스 단위는 둘 가운데 하나만 있어도 돌지 않는다(ConditionPathExists=!…).
TOOL_CMDS=' install-codex install-grok install-muse install-gpt-auth '
write_off() { printf '%s\n' "$1" > "$ETC/off.new" && mv -f "$ETC/off.new" "$ETC/off"; }
mark_install() { printf 'install %s %s pid %s\n' "$1" "$(date '+%Y-%m-%d %H:%M:%S %Z')" "$$" > "$ETC/off.install.new" && mv -f "$ETC/off.install.new" "$ETC/off.install"; }
# 설치 표시의 주인(그 표시를 만든 명령). 꼴이 아니면 빈 글이다(install-all의 것으로 본다).
mark_owner() { local a= b= c=; read -r a b c < "$ETC/off.install" 2>/dev/null || true; if [ "$a" = install ]; then printf '%s' "$b"; fi; }
tool_mark() { [[ "$TOOL_CMDS" == *" $(mark_owner) "* ]]; }
# 표시 하나를 걷고 걷혔는지 본다(rm -f는 없는 것에도 0이다).
drop_mark() { rm -f -- "$1" && [ ! -e "$1" ]; }

# 켤 단위(타이머 · 경로) 가운데 enable된 것을 늘어놓는다. is-enabled의 끝 코드가 아니라 UnitFileState를 읽는다. 하나라도 상태를 읽지
# 못하면(모르는 값 포함) 끝 코드 1이다: 못 읽은 것을 꺼짐으로 보지 않는다. 단위가 없으면(첫 설치) 켤 것이 아니다.
enabled_triggers() {
  local u st load out=
  for u in "${TIMERS[@]}" "${PATHS[@]}"; do
    st=$(systemctl show --property=UnitFileState --value "$u") || return 1
    case "$st" in
      enabled|enabled-runtime) out="$out $u" ;;
      disabled|masked|masked-runtime|static|indirect|linked|linked-runtime|alias|generated|transient) ;;
      '')
        load=$(systemctl show --property=LoadState --value "$u") || return 1
        [ "$load" = not-found ] || return 1 ;;
      *) return 1 ;;
    esac
  done
  printf '%s' "${out# }"
}

# 타이머 · 경로 단위를 멈춘다. 없는 단위(첫 설치)는 건너뛰고, 멈추지 못했거나 상태를 못 읽으면 실패다.
stop_triggers() {
  local u st
  for u in "${TIMERS[@]}" "${PATHS[@]}"; do
    st=$(systemctl show --property=LoadState --value "$u") || { say "상태를 읽지 못했다: $u"; return 1; }
    if [ "$st" = not-found ]; then continue; fi
    systemctl stop "$u" || { say "멈추지 못했다: $u"; return 1; }
    st=$(systemctl show --property=ActiveState --value "$u") || { say "상태를 읽지 못했다: $u"; return 1; }
    case "$st" in inactive|failed) ;; *) say "멈추지 않았다: $u($st)"; return 1 ;; esac
  done
}

# 도는 서비스(수집 줄 · 선별 · 올리기)를 「이름(상태)」로 늘어놓는다. 없으면 빈 글. 상태를 못 읽으면 실패다(쉬는 것으로 보지 않는다).
busy_services() {
  local u st out=
  for u in "${SERVICES[@]}"; do
    st=$(systemctl show --property=ActiveState --value "$u") || return 1
    case "$st" in inactive|failed) ;; *) out="$out $u(${st:-모름})" ;; esac
  done
  printf '%s' "${out# }"
}

# 한도는 쉰 시간이 아니라 실제로 흐른 시간(SECONDS)으로 잰다(상태 조회가 느려도 잠금을 쥔 채 한도를 훌쩍 넘기지 않게).
wait_idle() {
  local limit=$1 from=$SECONDS next=0 waited busy
  while :; do
    if busy=$(busy_services); then
      if [ -z "$busy" ]; then return 0; fi
    else
      busy='서비스 상태를 읽지 못함'
    fi
    waited=$((SECONDS - from))
    if [ "$waited" -ge "$limit" ]; then say "기다림 한도(${limit}초)를 넘겼다: $busy"; return 1; fi
    if [ "$waited" -ge "$next" ]; then say "도는 회차가 끝나기를 기다린다: $busy"; next=$((waited + 60)); fi
    sleep 5
  done
}

# 단위를 하나씩 켜고 active인지 읽는다. 모두 되면 0. 하나라도 못 켜거나 상태를 못 읽거나 active가 아니면 이번에 켠 것을 다시 멈추고 1이다
# (START_BAD에 까닭, START_NOSTOP에 다시 멈추지 못한 단위). 켠 단위는 STARTED_UNITS에 남아 부른 쪽이 뒤에 되돌릴 수 있다. 켜기를 부르기
# 전에 넣는다: 단위는 켜졌는데 응답만 실패한 경우에도 다시 멈추게.
STARTED_UNITS=()
START_BAD=
START_NOSTOP=
start_all() {
  local u st
  STARTED_UNITS=() START_BAD= START_NOSTOP=
  for u in "$@"; do
    STARTED_UNITS+=("$u")
    if ! systemctl start "$u"; then START_BAD="$u(켜지 못함)"; break; fi
    if ! st=$(systemctl show --property=ActiveState --value "$u"); then START_BAD="$u(상태를 읽지 못함)"; break; fi
    if [ "$st" != active ]; then START_BAD="$u(${st:-모름})"; break; fi
  done
  if [ -z "$START_BAD" ]; then return 0; fi
  stop_started
  return 1
}
stop_started() {
  local u
  for u in ${STARTED_UNITS[@]+"${STARTED_UNITS[@]}"}; do systemctl stop "$u" || START_NOSTOP="$START_NOSTOP $u"; done
  START_NOSTOP=${START_NOSTOP# }
}

# 멈춤(잠금 안에서만): 설치 표시를 두고 타이머 · 경로를 멈춘 뒤 도는 회차가 끝나기를 기다린다. 표시가 이미 있으면 주인을 본다. 도구
# 바꾸기가 다시 켬만 못 하고 남긴 표시는 이번 명령이 이어받아 끝에 다시 켠다(PAUSE_MADE=1). install-all이 남긴 표시는 그대로 이어
# 쓴다(다시 켬은 install-all만 한다). 멈춤이 실패하면 이번 명령이 다시 켤 몫인 표시만 걷으며 켜 두었던 것을 다시 켜고 끝난다.
# install-all은 바꾸기를 시작하기 전에 표시를 제 것으로 바꿔 쓴다(중간에 멈추면 다음 install-all만 걷게).
PAUSED=
PAUSE_MADE=0
pause_install() {
  local limit=${1:-$WAIT_DEFAULT} inherit=0
  [[ "$limit" =~ ^[0-9]{1,5}$ ]] || die "기다림 한도 꼴이 틀리다: $limit"
  [ -n "$LOCKED" ] || die "잠금 없이 멈추지 않는다"
  if [ ! -d "$ETC" ]; then install -d -o root -g root -m 0750 "$ETC" || die "설정 폴더를 만들지 못했다: $ETC"; fi
  PAUSE_MADE=0
  if [ ! -e "$ETC/off.install" ]; then
    mark_install "$LOCKED" || die "설치 표시($ETC/off.install)를 두지 못했다. 아무것도 바꾸지 않았다"
    PAUSE_MADE=1
  elif tool_mark; then
    PAUSE_MADE=1 inherit=1
    say "앞선 도구 바꾸기($(mark_owner))가 다시 켜지 못하고 남긴 설치 표시를 이어받는다(이번 명령이 끝에 다시 켠다)"
  else
    say "앞선 설치가 남긴 설치 표시를 이어 쓴다($(head -1 "$ETC/off.install" 2>/dev/null || true)). 다시 켬은 --실행(install-all)이 끝까지 가야 한다"
  fi
  if ! stop_triggers || ! wait_idle "$limit"; then
    if [ "$PAUSE_MADE" = 1 ]; then
      resume_install || die "타이머를 멈추지 못했거나 도는 회차가 끝나지 않았고, 처음대로 다시 켜지도 못했다(${START_BAD:-상태를 읽지 못함}). 설치 표시를 둔다(서비스는 돌지 않는다)"
      if [ "$inherit" = 1 ]; then die "타이머를 멈추지 못했거나 도는 회차가 끝나지 않았다. 아무것도 바꾸지 않았다(앞선 도구 바꾸기가 남긴 표시는 다시 켜며 걷었다)"; fi
      die "타이머를 멈추지 못했거나 도는 회차가 끝나지 않았다. 아무것도 바꾸지 않았다(처음 상태로 둠)"
    fi
    die "타이머를 멈추지 못했거나 도는 회차가 끝나지 않았다. 아무것도 바꾸지 않았다(앞선 설치가 남긴 설치 표시는 그대로 둔다)"
  fi
  if [ "$LOCKED" = install-all ] && [ "$(mark_owner)" != install-all ]; then
    mark_install install-all || die "설치 표시($ETC/off.install)를 바꿔 쓰지 못했다. 아무것도 바꾸지 않았다(서비스는 돌지 않는다)"
  fi
  PAUSED=1
  say "멈춤(설치 중, 도는 회차 없음)"
}

# 바꾸는 단계(준비 · 설정 · 코드 · 단위)의 문: 이 프로세스가 멈춰 두었고 도는 회차가 없을 때만 지나간다. 앞선 설치가 남긴 표시만으로는
# 지나가지 않는다.
require_paused() {
  if [ "$PAUSED" != 1 ] || [ ! -e "$ETC/off.install" ]; then die "설치 멈춤이 먼저다(이 설치가 멈춰 두지 않았다). 아무것도 바꾸지 않았다"; fi
  local busy
  busy=$(busy_services) || die "서비스 상태를 읽지 못했다. 아무것도 바꾸지 않았다"
  if [ -n "$busy" ]; then die "도는 회차가 있다($busy). 아무것도 바꾸지 않았다"; fi
}

# 다시 켬: 설치 앞에 켜 두었던(enable된) 타이머 · 경로 단위를 켜고 하나하나 active인지 읽은 뒤에만 설치 표시를 걷는다. 사람의 꺼짐 표시
# (off)가 있으면 아무것도 켜지 않는다(off는 걷지 않는다). 하나라도 상태를 못 읽거나 못 켜거나 설치 표시를 걷지 못하면 이번에 켠 것을 다시
# 멈추고 1로 끝난다(START_BAD에 까닭, 표시가 남아 서비스는 돌지 않고 다음 설치가 이어서 한다). 켜는 사이에 사람이 끄면(끄기는 잠금 없이
# 돈다, off가 생김) 켠 것을 다시 멈춘다. 늘 || 문맥에서 불리므로(set -e가 듣지 않는다) 걸음마다 결과를 직접 본다.
resume_install() {
  [ -e "$ETC/off.install" ] || return 0
  # 도구 바꾸기가 옛 도구 폴더를 비켜 둔 채 새 고리도 옛 폴더도 제자리에 두지 못했으면(swap_tool_link), 그 실행 파일이 제자리에 있을 때까지
  # 아무것도 켜지 않고 설치 표시를 둔다.
  local t
  for t in codex/bin/codex grok/grok muse/muse; do
    if [ ! -f "$OPT/$t" ] && compgen -G "$OPT/${t%%/*}-legacy-*" > /dev/null; then
      START_BAD="${t%%/*} 실행 파일이 제자리에 없음(먼저 --도구 ${t%%/*})"
      return 1
    fi
  done
  if [ -e "$ETC/off" ]; then
    if ! drop_mark "$ETC/off.install"; then
      START_BAD="설치 표시($ETC/off.install)를 걷지 못함"
      say "사람이 꺼 두어 아무것도 켜지 않았지만 설치 표시($ETC/off.install)를 걷지 못했다"
      return 1
    fi
    say "꺼진 채 둠(사람이 꺼 두었다: $ETC/off). 켜기는 --켜기로 한다"
    return 0
  fi
  local list
  if ! list=$(enabled_triggers); then
    START_BAD='켤 단위의 상태를 읽지 못함'
    say "켤 단위의 상태를 읽지 못했다. 아무것도 켜지 않았고 설치 표시($ETC/off.install)는 둔다(서비스는 돌지 않는다)"
    return 1
  fi
  # shellcheck disable=SC2086 # 단위 이름에는 빈칸이 없다
  if ! start_all $list; then
    say "다시 켜지 못했다: $START_BAD. 이번에 켠 것을 다시 멈췄다${START_NOSTOP:+(다시 멈추지 못함: $START_NOSTOP)}. 설치 표시($ETC/off.install)는 둔다(서비스는 돌지 않는다)"
    return 1
  fi
  if [ -e "$ETC/off" ]; then
    stop_started
    if ! drop_mark "$ETC/off.install"; then
      START_BAD="설치 표시($ETC/off.install)를 걷지 못함"
      say "켜는 사이에 사람이 꺼서 켠 것을 다시 멈췄지만 설치 표시($ETC/off.install)를 걷지 못했다"
      return 1
    fi
    say "켜는 사이에 사람이 껐다. 켠 것을 다시 멈추고 꺼진 채 둔다${START_NOSTOP:+(다시 멈추지 못함: $START_NOSTOP, 서비스는 off가 막는다)}"
    return 0
  fi
  if ! drop_mark "$ETC/off.install"; then
    stop_started
    START_BAD="설치 표시($ETC/off.install)를 걷지 못함"
    say "다 켰지만 설치 표시($ETC/off.install)를 걷지 못해 이번에 켠 것을 다시 멈췄다${START_NOSTOP:+(다시 멈추지 못함: $START_NOSTOP)}. 표시가 남아 서비스는 돌지 않는다"
    return 1
  fi
  if [ -n "$list" ]; then say "다시 켬: $list"; else say "켤 타이머 없음(설치 앞에도 꺼져 있었다)"; fi
}

# 한 번에 끝나는 바꾸기(install-codex · install-grok · install-muse의 깔기 · install-gpt-auth, 잠금 안): 멈추고 기다린 뒤에 바꾸고, 다시 켤
# 몫이면(이 멈춤이 표시를 만들었거나 앞선 도구 바꾸기의 표시를 이어받았으면) 끝나고(성공이든 실패든) 다시 켠다. 이 바꾸기들은 검사를
# 통과한 뒤에만 이름 바꾸기 한 번으로 바꾸므로 실패해도 옛 것이 그대로다. install-all이 남긴 표시가 있으면 그대로 두고 바꾸기만 한다(다음
# install-all이 걷는다). 바꾸기는 하위 셸에서 돌려 그 안의 die도 다시 켜기를 건너뛰지 않는다.
run_paused() {
  local rc=0
  pause_install "$WAIT_DEFAULT"
  set +e
  ( set -e; "$@" )
  rc=$?
  set -e
  if [ "$PAUSE_MADE" = 1 ]; then
    resume_install || die "바꾸기(끝 코드 $rc) 뒤 다시 켜지 못했다($START_BAD). 설치 표시를 둔다(서비스는 돌지 않는다). 같은 도구 바꾸기나 --실행을 다시 하면 이어받아 다시 켠다"
  else
    say "설치 표시는 앞선 install-all의 것이라 둔다(서비스는 돌지 않는다). --실행을 끝까지 하면 걷힌다"
  fi
  return "$rc"
}

# ---------- 준비 ----------

# 사용자: 수집함 주인(synk-collect), 도구마다 하나(gpt · grok · muse). docs 줄은 지금의 synk-argon-ultra(gws 로그인)를 쓴다.
# 묶음 그룹 synk-collect-lanes는 단위의 SupplementaryGroups로만 준다(/etc/group 회원을 늘리지 않아 05:00 조사 서비스에는 붙지 않는다).
ensure_users() {
  getent group synk-collect-lanes >/dev/null || groupadd --system synk-collect-lanes
  getent group synk-auto-spool >/dev/null || groupadd --system synk-auto-spool
  local u
  for u in synk-collect "$GPT_USER" "$GROK_USER" "$MUSE_USER"; do
    if ! id -u "$u" >/dev/null 2>&1; then
      useradd --system --user-group --home-dir "/var/lib/$u" --create-home --shell /usr/sbin/nologin "$u"
    fi
  done
  id -u "$ARGON_USER" >/dev/null 2>&1 || die "$ARGON_USER 사용자가 없다(05:00 조사 설치가 먼저다)"
}

# 폴더와 권한의 선언. 시험이 이 표를 꺼내 본다.
tmpfiles_conf() {
  cat <<EOF
# SYNK 수집 서버 폴더와 권한. 서버준비.sh(install-all의 준비 단계)가 쓰고 systemd-tmpfiles --create로 맞춘다(부팅 때도 다시 맞춘다). 손으로 고치지 않는다.
# 뿌리는 0751: PC 받기(synk 사용자)가 exports/까지만 지나간다. 다른 칸은 0750 이하로 막힌다.
d $ROOT 0751 synk-collect synk-collect-lanes -
d $ROOT/inbox 0750 synk-collect synk-collect-lanes -
# 줄마다 제 받은 편지함 하나만 쓴다. setgid로 파일 그룹이 synk-collect가 되어 선별이 읽고 옮긴다.
d $ROOT/inbox/gpt 2770 $GPT_USER synk-collect -
d $ROOT/inbox/grok 2770 $GROK_USER synk-collect -
d $ROOT/inbox/docs 2770 $ARGON_USER synk-collect -
d $ROOT/inbox/muse 2770 $MUSE_USER synk-collect -
f $ROOT/inbox/.ready 0660 synk-collect synk-collect-lanes -
# 줄 상태는 함께 쓰는 sticky 폴더다: 남의 파일은 덮거나 지우지 못한다.
d $ROOT/state 3770 synk-collect synk-collect-lanes -
# 서버 대화 받기의 회차 기록(회차마다 파일 하나, lib/대화복구.mjs). 받는 사용자만 쓰고 올리기는 묶음으로 읽는다(기록 파일 0640).
# 묶음 쓰기로 열면 다른 줄 사용자가 아직 받지 않은 회차의 파일을 먼저 만들 수 있다.
d $ROOT/state/recovered 2750 $ARGON_USER synk-collect-lanes -
d $ROOT/judge 0750 synk-collect synk-collect-lanes -
d $ROOT/judge/pending 2750 synk-collect synk-collect-lanes -
d $ROOT/raw 0750 synk-collect synk-collect -
d $ROOT/cards 0750 synk-collect synk-collect -
d $ROOT/cases 0750 synk-collect synk-collect -
d $ROOT/outbox 0750 synk-collect synk-collect -
d $ROOT/exports 0755 synk-collect synk-collect -
d $ETC 0750 root synk-collect-lanes -
d $OPT 0755 root root -
d $OPT/bin 0755 root root -
d $OPT/releases 0755 root root -
d /var/lib/synk-collect 0700 synk-collect synk-collect -
d $GPT_HOME 0700 $GPT_USER $GPT_USER -
d $GROK_HOME 0700 $GROK_USER $GROK_USER -
# muse 줄: 계정 자리(accounts/<라벨>은 로그인 때 그 사용자가 만든다)와 회차마다 빈 폴더를 만들어 쓰는 work.
d $MUSE_HOME 0700 $MUSE_USER $MUSE_USER -
d $MUSE_HOME/accounts 0700 $MUSE_USER $MUSE_USER -
d $MUSE_HOME/work 0700 $MUSE_USER $MUSE_USER -
EOF
}

# 폴더와 권한은 systemd-tmpfiles로 맞춘다. root가 경로를 다시 따라가며 chmod · chown하지 않는다. 선별 사용자는 뿌리 · inbox · judge의
# 항목을 바꿀 수 있지만, tmpfiles는 부모를 안전하게 따라가고(주인이 바뀌는 고리 거절) 마지막 자리를 O_NOFOLLOW로 열어 그 자리에만
# 권한 · 주인을 건다. 폴더 자리에 고리나 다른 종류가 끼어 있으면 손대지 않지만 오류만 적고 0으로 끝나므로(systemd v255의 d 줄), 그 뒤에
# 선언한 폴더가 모두 고리가 아닌 진짜 폴더인지 직접 보고 아니면 준비를 멈춘다.
ensure_dirs() {
  local rc=0 out kind p rec="$ROOT/state/recovered" odd rec_uid
  if [ ! -d "${TMPFILES%/*}" ]; then install -d -o root -g root -m 0755 "${TMPFILES%/*}" || die "폴더를 만들지 못했다: ${TMPFILES%/*}"; fi
  { tmpfiles_conf > "$TMPFILES.new" && chmod 0644 "$TMPFILES.new" && mv -f "$TMPFILES.new" "$TMPFILES"; } || die "폴더 권한 선언을 두지 못했다: $TMPFILES"
  out=$(systemd-tmpfiles --create "$TMPFILES" 2>&1) || rc=$?
  if [ -n "$out" ]; then printf '%s\n' "$out" | head -20 || true; fi
  [ "$rc" = 0 ] || die "폴더 권한을 맞추지 못했다(systemd-tmpfiles 끝 코드 $rc, 고리나 다른 종류가 끼어 있으면 따라가지 않고 멈춘다)"
  while read -r kind p _; do
    if [ "$kind" = d ] && { [ -L "$p" ] || [ ! -d "$p" ]; }; then die "폴더 자리에 고리나 다른 종류가 끼어 있다(손대지 않고 멈춘다): $p"; fi
  done < "$TMPFILES"
  # 자동화 서버가 먼저 설치된 경우 그때 없던 수집 계정의 스풀 칸을 보충한다.
  if [ -d /srv/synk-auto/data ] && [ ! -L /srv/synk-auto/data ]; then
    systemd-tmpfiles --create - <<'EOF' || die "스풀 칸 권한을 맞추지 못했다(/srv/synk-auto/data/ledger-spool-collect)"
d /srv/synk-auto/data/ledger-spool-collect 2770 synk-collect synk-auto-spool -
d /srv/synk-auto/data/ledger-spool-collect/deferred 2770 synk-collect synk-auto-spool -
d /srv/synk-auto/data/ledger-spool-collect/quarantine 2770 synk-collect synk-auto-spool -
EOF
    for p in /srv/synk-auto/data/ledger-spool-collect /srv/synk-auto/data/ledger-spool-collect/deferred /srv/synk-auto/data/ledger-spool-collect/quarantine; do
      if [ -L "$p" ] || [ ! -d "$p" ]; then die "스풀 폴더 자리에 고리나 다른 종류가 끼어 있다(손대지 않고 멈춘다): $p"; fi
    done
  fi
  # 회차 기록 폴더는 받는 사용자만 쓴다. 옛 state는 묶음 쓰기라 설치 전에 다른 줄 사용자가 이 폴더와 회차 파일을 먼저 만들 수 있었다.
  # d 줄은 폴더의 권한과 주인만 맞추고 안의 파일은 그대로 두므로, 받는 사용자만 쓰는 파일이 아닌 항목(남의 파일, 폴더, 고리, 묶음이나
  # 남이 쓸 수 있는 파일)이 있으면 지우지 않고 멈춘다(수집 서버 c 검수 GD1). 사람이 그 항목을 살펴 치운 뒤 다시 설치한다.
  # 폴더를 받는 사용자만 쓰게(2750, 위 tmpfiles) 맞춘 뒤에 살핀다 — 앞에서 살피면 살핀 뒤 권한을 좁히기 전에 끼어든 항목을 놓친다
  # (수집 서버 d 검수 GD1). 위 고리 검사를 지났으니 이 자리는 고리가 아닌 진짜 폴더다.
  rec_uid=$(id -u "$ARGON_USER") || die "받는 사용자가 없다: $ARGON_USER"
  odd=$(find "$rec" -mindepth 1 \( ! -uid "$rec_uid" -o ! -type f -o -perm /022 \) -print -quit 2>&1) || die "회차 기록 폴더를 살피지 못했다: $rec ($odd)"
  [ -z "$odd" ] || die "회차 기록 폴더에 받는 사용자($ARGON_USER)만 쓰는 파일이 아닌 항목이 있다(지우지 않고 멈춘다): $odd"
}

ensure_node() {
  [ -x "$ARGON_NODE" ] || die "node가 없다: $ARGON_NODE"
  if ! cmp -s "$ARGON_NODE" "$OPT/bin/node" 2>/dev/null; then
    install -o root -g root -m 0755 "$ARGON_NODE" "$OPT/bin/node.new" || die "node를 두지 못했다: $OPT/bin/node.new"
    mv -f "$OPT/bin/node.new" "$OPT/bin/node" || die "node를 바꾸지 못했다: $OPT/bin/node"
  fi
}

# 판 올리기 토큰: 이 서버에서 한 번 만들고 root 0600으로 둔다. 원문은 어디에도 찍지 않는다. 주 노드에는 해시만 넣는다.
# 32바이트를 base64url로 적어 늘 43자다(글자를 지우지 않는다). 이미 있는 토큰은 건드리지 않는다.
ensure_token() {
  if [ ! -s "$ETC/push.token" ]; then
    local t
    t=$(head -c 32 /dev/urandom | base64 -w0 | tr '+/' '-_' | tr -d '=\n')
    [ ${#t} -eq 43 ] || die "토큰을 만들지 못했다"
    ( umask 077; printf '%s' "$t" > "$ETC/push.token.new" ) || die "토큰을 쓰지 못했다"
    mv -f "$ETC/push.token.new" "$ETC/push.token" || die "토큰을 두지 못했다"
    unset t
  fi
  chown root:root "$ETC/push.token"; chmod 0600 "$ETC/push.token"
}

prepare_server() {
  require_paused
  ensure_users
  ensure_dirs
  ensure_node
  ensure_token
  say "준비 끝"
}

token_hash() {
  [ -s "$ETC/push.token" ] || die "토큰이 아직 없다(--실행 먼저)"
  say "PUSH_TOKEN_SHA256=$(sha256sum < "$ETC/push.token" | cut -d' ' -f1)"
}

# 설정 검사(node): 허용한 키와 값 꼴만 받는다(README 「설정」의 키). 모르는 키(예: tokens · refresh_token)는 5, 값 꼴이 틀리면 6,
# 꼴이 아니면 3, 비밀값 꼴이 보이면 4로 끝낸다. 값은 찍지 않고, 걸린 키는 짧고 평범한 이름일 때만 찍는다. 시험이 이 원문을 꺼내 돌린다.
# 모두 통과하면 검사한 객체를 다시 JSON으로 써서 표준 출력으로 낸다(install_config가 그 글을 둔다).
CONFIG_CHECK_JS='
let j;
try { j = JSON.parse(require("fs").readFileSync(process.argv[1], "utf8")); } catch { process.exit(3); }
const bad = (code, key) => { if (key && /^[A-Za-z0-9_.-]{1,40}$/.test(key)) console.error("KEY=" + key); process.exit(code); };
const obj = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const only = (o, keys, at) => { for (const k of Object.keys(o)) if (!keys.includes(k)) bad(5, at + k); };
if (!obj(j)) bad(3);
if (/sk-[A-Za-z0-9]{10}|xai-[A-Za-z0-9]{10}|AIza[0-9A-Za-z_-]{20}|"(token|secret|password|apiKey)"\s*:/i.test(JSON.stringify(j))) bad(4);
only(j, ["workspaceUrl", "sections", "gpt", "grok", "gws", "docs", "muse", "agy"], "");
const want = (ok, key) => { if (!ok) bad(6, key); };
if ("workspaceUrl" in j) want(typeof j.workspaceUrl === "string" && /^https:\/\/[A-Za-z0-9.-]+(:\d{1,5})?(\/[A-Za-z0-9._~\/-]*)?$/.test(j.workspaceUrl), "workspaceUrl");
if ("sections" in j) want(Array.isArray(j.sections) && j.sections.length <= 5 && new Set(j.sections).size === j.sections.length && j.sections.every((s) => ["contest", "content", "info", "benchmark", "lecturer"].includes(s)), "sections");
if ("gpt" in j) {
  want(obj(j.gpt), "gpt"); only(j.gpt, ["accounts", "protectedAccounts"], "gpt.");
  if ("accounts" in j.gpt) want(Array.isArray(j.gpt.accounts) && j.gpt.accounts.length <= 10 && j.gpt.accounts.every((a) => typeof a === "string" && /^[a-z0-9-]{2,24}$/.test(a)), "gpt.accounts");
  if ("protectedAccounts" in j.gpt) want(Array.isArray(j.gpt.protectedAccounts) && j.gpt.protectedAccounts.length <= 10 && j.gpt.protectedAccounts.every((a) => typeof a === "string" && /^[a-z0-9-]{2,24}$/.test(a)), "gpt.protectedAccounts");
  if ("accounts" in j.gpt && "protectedAccounts" in j.gpt) want(!j.gpt.accounts.some((a) => j.gpt.protectedAccounts.includes(a)), "gpt.accounts");
}
if ("muse" in j) {
  want(obj(j.muse), "muse"); only(j.muse, ["accounts", "model", "effort", "maxSteps", "stopPct"], "muse.");
  if ("accounts" in j.muse) want(Array.isArray(j.muse.accounts) && j.muse.accounts.length >= 1 && j.muse.accounts.length <= 10 && j.muse.accounts.every((a) => typeof a === "string" && /^[a-z0-9-]{2,24}$/.test(a)), "muse.accounts");
  if ("model" in j.muse) want(typeof j.muse.model === "string" && /^[a-z0-9][a-z0-9._-]{1,60}$/.test(j.muse.model), "muse.model");
  if ("effort" in j.muse) want(["none", "minimal", "low", "medium", "high", "xhigh", "max", "ultra"].includes(j.muse.effort), "muse.effort");
  if ("maxSteps" in j.muse) want(Number.isInteger(j.muse.maxSteps) && j.muse.maxSteps >= 1 && j.muse.maxSteps <= 200, "muse.maxSteps");
  if ("stopPct" in j.muse) want(Number.isInteger(j.muse.stopPct) && j.muse.stopPct >= 50 && j.muse.stopPct <= 100, "muse.stopPct");
}
if ("agy" in j) {
  want(obj(j.agy), "agy"); only(j.agy, ["accounts", "model", "bin", "stopPct"], "agy.");
  // 계정은 docs 줄 단위가 .gemini를 쓰기 열고 다른 단위가 막는 여섯 홈만 받는다(부르기agy.mjs 허용계정들과 같다).
  if ("accounts" in j.agy) want(Array.isArray(j.agy.accounts) && j.agy.accounts.length >= 1 && j.agy.accounts.length <= 6 && j.agy.accounts.every((a) => typeof a === "string" && ["77yuhbs", "unmet25", "yuhobuilds", "unmet23", "unmet29", "77unmet"].includes(a)), "agy.accounts");
  if ("model" in j.agy) want(typeof j.agy.model === "string" && /^gemini-4-(?:hydrogen|carbon|neon)-(?:low|medium|high|xhigh)$/.test(j.agy.model), "agy.model");
  // 실행 파일은 관리자가 설치하는 자리(/opt/synk-argon-<이름>/bin · /usr/bin · /usr/local/bin)의 agy만 받는다 — 서비스가 쓸 수 있는 /var/lib · /srv는 거절한다.
  if ("bin" in j.agy) want(typeof j.agy.bin === "string" && /^\/(?:opt\/synk-argon-[a-z0-9-]{2,24}\/bin|usr\/(?:local\/)?bin)\/agy$/.test(j.agy.bin) && !j.agy.bin.split("/").includes(".."), "agy.bin");
  // 파일시스템 검사(POSIX): 부르기agy.경로사슬안전과 같은 한 단계씩 lstat 루프다(Fable 5.2 설계 검토 대안 A). / 부터 agy.bin까지 심볼릭 링크는 어느 단계든 거절하고(realpath 없음),
  // 모든 단계가 root 것이며 그룹 · 다른 사용자가 쓸 수 없어야 하고, 중간은 폴더 · 끝은 일반 파일이어야 한다. 어느 단계가 ENOENT면 그 위가 모두 안전했으므로 미설치로 받는다.
  if ("bin" in j.agy && process.platform !== "win32") {
    const fs = require("fs");
    const bin = typeof j.agy.bin === "string" ? j.agy.bin : "";
    const parts = bin.split("/").filter(Boolean);
    const steps = ["/"].concat(parts.map((_, i) => "/" + parts.slice(0, i + 1).join("/")));
    let ok = bin.startsWith("/") && !bin.split("/").includes("..");
    for (let i = 0; ok && i < steps.length; i += 1) {
      let st;
      try { st = fs.lstatSync(steps[i]); } catch (e) { ok = !!e && e.code === "ENOENT"; break; }
      const last = i === steps.length - 1;
      ok = !st.isSymbolicLink() && (last ? st.isFile() : st.isDirectory()) && st.uid === 0 && (st.mode & 0o022) === 0;
    }
    want(ok, "agy.bin");
  }
  if ("stopPct" in j.agy) want(Number.isInteger(j.agy.stopPct) && j.agy.stopPct >= 50 && j.agy.stopPct <= 100, "agy.stopPct");
}
if ("grok" in j) {
  want(obj(j.grok), "grok"); only(j.grok, ["maxTurns"], "grok.");
  if ("maxTurns" in j.grok) want(Number.isInteger(j.grok.maxTurns) && j.grok.maxTurns >= 1 && j.grok.maxTurns <= 200, "grok.maxTurns");
}
if ("gws" in j) {
  want(obj(j.gws), "gws"); only(j.gws, ["bin", "configDir"], "gws.");
  if ("bin" in j.gws) want(typeof j.gws.bin === "string" && /^\/[A-Za-z0-9._\/+-]{1,200}$/.test(j.gws.bin) && !j.gws.bin.split("/").includes(".."), "gws.bin");
  if ("configDir" in j.gws) want(typeof j.gws.configDir === "string" && /^\/var\/lib\/synk-argon-77yuhbs\/\.config\/gws-docs(?:-[a-z0-9]{2,20})?$/.test(j.gws.configDir), "gws.configDir");
}
if ("docs" in j) {
  want(obj(j.docs), "docs");
  for (const [k, v] of Object.entries(j.docs)) {
    if (k === "pauseWindows") want(Array.isArray(v) && v.length <= 10 && v.every((w) => Array.isArray(w) && w.length === 2 && w.every((t) => typeof t === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(t))), "docs.pauseWindows");
    else if (!/^[a-z0-9][a-z0-9-]{1,60}$/.test(k)) bad(5, "docs." + k);
    else want(typeof v === "string" && /^[A-Za-z0-9_-]{10,128}$/.test(v), "docs." + k);
  }
}
process.stdout.write(JSON.stringify(j));
'

# 설정: PC가 /tmp에 올린 config.json을 받아 root:synk-collect-lanes 0640으로 둔다. 허용한 키 밖이나 비밀값 꼴이면 거절한다. 올린 글을 그대로
# 옮기지 않고 검사를 통과한 글만 둔다(같은 키가 두 번 있으면 검사는 뒤의 값만 보므로, 앞의 값이 설정에 남지 않게).
install_config() {
  require_paused
  local src=$1 rc=0 checked
  [ -s "$src" ] || die "설정 파일이 없다: $src"
  checked=$(nofd "$OPT/bin/node" -e "$CONFIG_CHECK_JS" "$src") || rc=$?
  [ "$rc" = 0 ] || die "설정 파일을 받지 않았다(끝 코드 $rc: 3 꼴이 아님, 4 비밀값 꼴, 5 모르는 키, 6 값 꼴이 틀림)"
  # 복사와 이름 바꾸기가 모두 된 뒤에만 다음 단계로 간다(실패하면 옛 설정이 그대로이고 설정 단계의 실패로 멈춘다).
  if ! install -o root -g synk-collect-lanes -m 0640 /dev/null "$ETC/config.json.new" || ! printf '%s' "$checked" > "$ETC/config.json.new"; then
    rm -f "$ETC/config.json.new"; die "설정을 두지 못했다(복사 실패). 옛 설정이 그대로다"
  fi
  if ! mv -f "$ETC/config.json.new" "$ETC/config.json"; then
    rm -f "$ETC/config.json.new"; die "설정을 바꾸지 못했다(이름 바꾸기 실패). 옛 설정이 그대로다"
  fi
  rm -f -- "$src" || true
  say "config.json 바꿈 sha256=$(sha256sum < "$ETC/config.json" | cut -d' ' -f1)"
}

# 코드: PC가 올린 묶음(JSON: {schema, files:[{path, mode, sha256, b64}]})의 전체 sha256을 대조하고 판 폴더에 풀어 app 고리를 바꾼다.
install_app() {
  require_paused
  local bundle=$1 want=$2
  [ -s "$bundle" ] || die "묶음이 없다: $bundle"
  local got; got=$(sha256sum < "$bundle" | cut -d' ' -f1)
  [ "$got" = "$want" ] || die "묶음 sha256이 다르다"
  local id=${want:0:16} dest="$OPT/releases/${want:0:16}"
  if [ ! -d "$dest" ]; then
    # 앞선 설치가 풀다 끊긴 자리(.tmp)부터 치운다: 새 판을 풀 공간을 되찾는다(잠금 안이라 지금 푸는 설치가 없다).
    rm -rf -- "$OPT"/releases/*.tmp || say "풀다 끊긴 판 폴더를 다 지우지 못했다(설치는 이어 간다)"
    install -d -o root -g root -m 0755 "$dest.tmp"
    nofd "$OPT/bin/node" --input-type=module -e '
      import fs from "node:fs"; import path from "node:path"; import crypto from "node:crypto";
      const [bundle, dest] = process.argv.slice(1);
      const j = JSON.parse(fs.readFileSync(bundle, "utf8"));
      if (j.schema !== "synk-collect-bundle/v1" || !Array.isArray(j.files) || !j.files.length) throw Error("BUNDLE_SHAPE");
      for (const f of j.files) {
        if (typeof f.path !== "string" || !f.path || f.path.startsWith("/") || f.path.split("/").some(p => p === ".." || p === "")) throw Error("BAD_PATH " + f.path);
        const buf = Buffer.from(f.b64, "base64");
        if (crypto.createHash("sha256").update(buf).digest("hex") !== f.sha256) throw Error("FILE_SHA " + f.path);
        const out = path.join(dest, f.path);
        if (!out.startsWith(dest + path.sep)) throw Error("ESCAPE " + f.path);
        fs.mkdirSync(path.dirname(out), { recursive: true, mode: 0o755 });
        fs.writeFileSync(out, buf, { mode: f.mode === 0o755 ? 0o755 : 0o644 });
      }
      fs.writeFileSync(path.join(dest, "MANIFEST.json"), JSON.stringify({ schema: j.schema, builtAt: j.builtAt, commit: j.commit || null, files: j.files.map(f => ({ path: f.path, sha256: f.sha256 })) }, null, 1));
    ' "$bundle" "$dest.tmp"
    chown -R root:root "$dest.tmp"
    mv "$dest.tmp" "$dest"
  fi
  # 임시 고리 만들기와 app 바꾸기가 모두 되고 app이 새 판을 가리킬 때만 단위 검증으로 간다(못 하면 app은 옛 판 그대로다).
  ln -sfn "$dest" "$OPT/app.new" || die "새 판 고리를 만들지 못했다(app은 옛 판 그대로다)"
  if ! mv -Tf "$OPT/app.new" "$OPT/app"; then rm -f "$OPT/app.new"; die "app 고리를 바꾸지 못했다(app은 옛 판 그대로다)"; fi
  linked_to "$OPT/app" "$dest" || die "app 고리가 새 판을 가리키지 않는다(바꾸지 못함)"
  rm -f -- "$bundle" || true
  say "app=$id"
}

# 판 폴더는 최근 셋만 남긴다(지우지 못한 것이 있어도 설치는 이어 간다). 새 판의 단위 검증과 다시 켬이 끝난 뒤에만 부른다(그 전에 멈추면
# 직전 판으로 되돌릴 수 있게). 덜 푼 폴더(.tmp)는 보관 개수에 세지 않게 먼저 치운다(잠금 안이라 지금 푸는 설치가 없다).
prune_releases() {
  { rm -rf -- "$OPT"/releases/*.tmp && ls -1dt "$OPT"/releases/*/ | tail -n +4 | while read -r old; do
    linked_to "$OPT/app" "$old" || rm -rf -- "$old"
  done; } || say "옛 판 폴더를 다 지우지 못했다(설치는 이어 간다)"
}

install_units() {
  require_paused
  local src="$OPT/app/tools/수집서버/systemd"
  [ -d "$src" ] || die "단위 원본이 없다: $src"
  local f name
  for f in "$src"/*.service "$src"/*.timer "$src"/*.path "$src"/*.slice; do
    [ -e "$f" ] || continue
    name=$(basename "$f")
    install -o root -g root -m 0644 "$f" "$UNITS/$name"
  done
  for d in "$src"/*.service.d; do
    [ -d "$d" ] || continue
    name=$(basename "$d")
    install -d -o root -g root -m 0755 "$UNITS/$name"
    for f in "$d"/*.conf; do install -o root -g root -m 0644 "$f" "$UNITS/$name/$(basename "$f")"; done
  done
  systemctl daemon-reload
  local u
  for u in "${SERVICES[@]}"; do systemctl cat "$u" >/dev/null || die "단위를 못 읽는다: $u"; done
  # 경고는 보이기만 하고, 검증이 실패하면(실행 파일이 없거나 단위를 못 올림) 설치 실패다. 단위의 실행 파일은 node 하나라
  # 준비 단계가 먼저 둔다(codex · grok은 환경 변수로만 넘겨 검증 대상이 아니다).
  local verify rc=0
  verify=$(systemd-analyze verify "${SERVICES[@]}" "${TIMERS[@]}" "${PATHS[@]}" 2>&1) || rc=$?
  printf '%s\n' "$verify" | grep -v '^\s*$' | head -20 || true
  [ "$rc" = 0 ] || die "단위 검증이 실패했다(systemd-analyze verify 끝 코드 $rc)"
  say "units installed"
}

# 설치 한 번(잠금 안 한 프로세스): 멈춤 → 준비 → 설정 → 코드 → 단위(검증) → 다시 켬(→ 켜기). 어느 단계에서 멈추든 설치 표시가 남아
# 서비스가 돌지 않고(멈춤 단계의 실패만 처음대로 켠다), 멈춘 단계와 까닭이 install.last에 남는다. 다음 install-all이 이어서 끝낸다.
# 켜기는 설치 앞의 꺼짐 표시가 그대로일 때만 한다: 설치 중에 사람이 끄면(off가 생기거나 바뀜) 그 끄기가 나중 뜻이라 켜지 않는다.
off_state() { if [ -e "$ETC/off" ]; then printf 'off:%s' "$(head -1 "$ETC/off" 2>/dev/null || true)"; else printf '없음'; fi; }
install_all() {
  local bundle=$1 sha=$2 config=$3 want=$4 off_before
  INSTALL_SHA=$sha
  if [ "$want" = enable ]; then INSTALL_ENABLE=예; else INSTALL_ENABLE=아니오; fi
  if [ ! -d "$ETC" ]; then install -d -o root -g root -m 0750 "$ETC" || die "설정 폴더를 만들지 못했다: $ETC"; fi
  stage pause
  off_before=$(off_state)
  pause_install "$WAIT_DEFAULT"
  stage prepare; prepare_server
  if [ "$config" != - ]; then stage install-config; install_config "$config"; fi
  stage install-app; install_app "$bundle" "$sha"
  stage install-units; install_units
  stage resume; resume_install || die "다시 켜지 못했다($START_BAD). 이번에 켠 것은 다시 멈추고 설치 표시를 둔 채 멈췄다(서비스는 돌지 않는다). --실행을 다시 하면 이어서 한다"
  if [ "$want" = enable ]; then
    stage enable
    [ "$(off_state)" = "$off_before" ] || die "설치 중에 끄기가 들어와 켜지 않았다(설치는 끝났고 꺼진 채 둔다). 켜려면 --켜기를 한다"
    enable_all
  fi
  prune_releases
  stage 끝
  say "설치 끝(묶음 ${sha:0:16})"
}

# codex: PC가 npm 공식 저장소에서 받은 @openai/codex@<판>-linux-x64 꾸러미(무결성 대조 끝)를 올린다. 여기서 sha512를 다시 대조한다.
# 판과 꾸러미 내용으로 이름 지은 폴더(codex-<판>-<무결성 해시 12자>)에 깐다. 같은 꾸러미를 다시 깔면 끝까지 깔린 그 폴더를 그대로 쓰고
# 지우지 않는다. 돌릴 GPT 줄 사용자로 --version이 된 뒤에만 고리를 바꾼다. 올린 꾸러미는 어디서 끝나든 on_exit가 지운다.
install_codex() {
  local tgz=$1 integrity=$2 version=$3
  [[ "$version" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || die "codex 판 꼴이 틀리다: $version"
  [[ "$integrity" =~ ^sha512-[A-Za-z0-9+/]{86}==$ ]] || die "codex 무결성 꼴이 틀리다"
  [ -s "$tgz" ] || die "꾸러미가 없다: $tgz"
  [ -d "$OPT" ] || { rm -f "$tgz"; die "설치(--실행)가 먼저다: $OPT가 없다"; }
  local got; got="sha512-$(openssl dgst -sha512 -binary "$tgz" | base64 -w0)"
  if [ "$got" != "$integrity" ]; then rm -f "$tgz"; die "codex 꾸러미 무결성이 다르다"; fi
  local id dest made=0
  id=$(printf '%s' "$integrity" | sha256sum | cut -c1-12)
  dest="$OPT/codex-$version-$id"
  if [ ! -f "$dest/.installed" ]; then
    # 끝까지 깔리지 않은 자리(표시 없음)는 고리가 가리킨 적이 없다. 그래도 고리가 가리키면 손대지 않고 멈춘다.
    if [ -e "$dest" ] || [ -L "$dest" ]; then
      if linked_to "$OPT/codex" "$dest"; then rm -f "$tgz"; die "쓰는 codex 자리에 깔림 표시가 없다(손대지 않고 멈춤): $dest"; fi
      rm -rf -- "$dest"
    fi
    local stage; stage=$(mktemp -d "$OPT/.codex-stage.XXXXXX")
    # shellcheck disable=SC2064 # 지금 자리를 넣는다. 이 하위 셸(run_paused)이 어디서 끝나든 지운다.
    trap "rm -rf -- '$stage'" EXIT
    if ! tar -xzf "$tgz" -C "$stage" --no-same-owner package/vendor/x86_64-unknown-linux-musl/bin package/vendor/x86_64-unknown-linux-musl/codex-path package/vendor/x86_64-unknown-linux-musl/codex-resources/bwrap; then
      rm -rf -- "$stage"; rm -f "$tgz"; die "codex 꾸러미를 풀지 못했다(바꾸지 않음)"
    fi
    chown -R root:root "$stage"; chmod -R go-w "$stage"
    mv -T "$stage/package/vendor/x86_64-unknown-linux-musl" "$dest"
    rm -rf -- "$stage"
    chmod 0755 "$dest"
    made=1
  fi
  # 바꾸기 전에 실제로 돌릴 GPT 줄 사용자로 --version을 본다(root로 돌리지 않는다).
  local ver rc=0
  ver=$(tool_run "$GPT_USER" "$dest/bin/codex" --version 2>&1) || rc=$?
  if [ "$rc" != 0 ]; then
    if [ "$made" = 1 ]; then rm -rf -- "$dest"; fi
    rm -f "$tgz"
    die "받은 codex가 --version에서 실패했다(끝 코드 $rc, 바꾸지 않음)"
  fi
  if [ "$made" = 1 ]; then printf '%s\n' "$integrity" > "$dest/.installed"; fi
  swap_tool_link codex "$dest" || { rm -f "$tgz"; die "codex 고리를 바꾸지 못했다(옛 codex는 그대로)"; }
  rm -f "$tgz"
  say "codex: $(printf '%s\n' "$ver" | head -1)"
}

# grok: x.ai 공식 주소(막히면 같은 곳의 GCS)에서 고정한 판을 https로만 받는다. 설치 스크립트를 실행하지 않고 실행 파일만 받는다.
# 받기가 끝까지 성공하고, 판과 내용으로 이름 지은 폴더(grok-<판>-<sha256 12자>)에서 그록 줄 사용자로 --version이 성공했을 때만
# grok 고리를 바꾼다(반쯤 받은 파일로 바꾸지 않는다). 같은 파일을 다시 받으면 끝까지 깔린 그 폴더를 그대로 쓴다.
install_grok() {
  local version=$1
  [[ "$version" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || die "그록 판 꼴이 틀리다: $version"
  local tmp got=0; tmp=$(mktemp)
  # shellcheck disable=SC2064 # 지금 자리를 넣는다. 이 하위 셸(run_paused)이 어디서 끝나든 지운다.
  trap "rm -f -- '$tmp'" EXIT
  local url
  for url in "https://x.ai/cli/grok-$version-linux-x86_64" "https://storage.googleapis.com/grok-build-public-artifacts/cli/grok-$version-linux-x86_64"; do
    if curl -fsSL --proto '=https' --tlsv1.2 --max-time 300 -o "$tmp" "$url"; then got=1; break; fi
  done
  [ "$got" = 1 ] && [ -s "$tmp" ] || { rm -f "$tmp"; die "그록 실행 파일을 받지 못했다(바꾸지 않음)"; }
  head -c 4 "$tmp" | od -An -c | grep -q 'E   L   F' || { rm -f "$tmp"; die "받은 파일이 리눅스 실행 파일이 아니다"; }
  local sum dest made=0
  sum=$(sha256sum < "$tmp" | cut -d' ' -f1)
  dest="$OPT/grok-$version-${sum:0:12}"
  if [ ! -f "$dest/.installed" ]; then
    if [ -e "$dest" ] || [ -L "$dest" ]; then
      if linked_to "$OPT/grok" "$dest"; then rm -f "$tmp"; die "쓰는 그록 자리에 깔림 표시가 없다(손대지 않고 멈춤): $dest"; fi
      rm -rf -- "$dest"
    fi
    install -d -o root -g root -m 0755 "$dest"
    install -o root -g root -m 0755 "$tmp" "$dest/grok"
    made=1
  fi
  rm -f "$tmp"
  local ver rc=0
  ver=$(tool_run "$GROK_USER" "$dest/grok" --version 2>&1) || rc=$?
  if [ "$rc" != 0 ]; then
    if [ "$made" = 1 ]; then rm -rf -- "$dest"; fi
    die "받은 그록이 --version에서 실패했다(끝 코드 $rc, 바꾸지 않음)"
  fi
  if [ "$made" = 1 ]; then printf '%s\n' "$sum" > "$dest/.installed"; fi
  swap_tool_link grok "$dest" || die "그록 고리를 바꾸지 못했다(옛 그록은 그대로)"
  say "grok sha256=$sum"
  say "grok: $(printf '%s\n' "$ver" | head -1)"
}

# muse: PC(설치.mjs --도구 muse)가 Meta 안정판 채널 → 매니페스트에서 고른 x86_linux의 주소 · 크기 · sha256 · 판을 넘긴다. 주소는 정한
# 접두로 시작하는 https만 받고(넘김도 https만), 크기와 sha256이 둘 다 맞을 때만 판과 내용으로 이름 지은 폴더(muse-<판>-<sha 12자>)에
# 깐다. 실행 파일이 470MB쯤이라 받기와 대조는 잠금 안에서 멈추기 전에 하고(받는 동안 줄은 그대로 돈다), 멈춘 뒤에는 깔기 · 확인 ·
# 고리 바꾸기만 한다(install_muse_place). 같은 판 · 같은 sha가 끝까지 깔려 있으면 다시 받지 않는다. 받은 임시 폴더는 어디서 끝나든
# on_exit가 지운다. 옛 판 폴더는 지우지 않는다(되돌릴 자리).
install_muse() {
  local url=$1 size=$2 sha=$3 version=$4 url_ok='^https://[A-Za-z0-9./?=&%_-]+$'
  if [[ "$url" != "$MUSE_URL_PREFIX"* ]] || ! [[ "$url" =~ $url_ok ]]; then
    die "muse 받을 주소가 정한 곳(${MUSE_URL_PREFIX}…)이 아니다. 받지 않았다"
  fi
  [[ "$size" =~ ^[1-9][0-9]{0,10}$ ]] || die "muse 크기 꼴이 틀리다"
  [[ "$sha" =~ ^[0-9a-f]{64}$ ]] || die "muse sha256 꼴이 틀리다"
  [[ "$version" =~ ^[0-9]+\.[0-9]+\.[0-9]+(-[A-Za-z0-9.]{1,40})?$ ]] || die "muse 판 꼴이 틀리다: $version"
  [ -d "$OPT" ] || die "설치(--실행)가 먼저다: $OPT가 없다"
  id -u "$MUSE_USER" >/dev/null 2>&1 || die "muse 줄 사용자가 없다. --실행을 먼저 끝까지 한다"
  local dest="$OPT/muse-$version-${sha:0:12}" file=
  # 앞선 install-muse가 강제 종료로 남긴 받던 자리를 치운다(잠금을 쥐고 있어 그것을 쓰는 install-muse는 없다).
  rm -rf -- "$OPT"/.muse-stage.*
  if [ -f "$dest/.installed" ] && [ "$(head -1 "$dest/.installed")" = "$sha" ]; then
    say "muse $version은 이미 받아 깔아 두었다(다시 받지 않는다)"
  else
    MUSE_STAGE=$(mktemp -d "$OPT/.muse-stage.XXXXXX")
    file="$MUSE_STAGE/muse"
    curl -fsSL --proto '=https' --proto-redir '=https' --tlsv1.2 --max-time 1500 --max-filesize "$size" -o "$file" "$url" \
      || die "muse 실행 파일을 받지 못했다(바꾸지 않음)"
    [ "$(stat -c %s "$file")" = "$size" ] || die "받은 muse의 크기가 매니페스트와 다르다(바꾸지 않음)"
    [ "$(sha256sum < "$file" | cut -d' ' -f1)" = "$sha" ] || die "받은 muse의 sha256이 매니페스트와 다르다(바꾸지 않음)"
    say "muse $version 받음(크기 · sha256 맞음)"
  fi
  run_paused install_muse_place "$dest" "$sha" "$file"
}
# (멈춤 안) 받은 파일을 판 폴더에 root 0755로 깔고, 실제로 돌릴 muse 줄 사용자로 --version이 「Muse Code」를 낼 때만 고리를 바꾼다.
install_muse_place() {
  local dest=$1 sha=$2 file=$3 made=0 ver rc=0
  if [ -n "$file" ]; then
    # 끝까지 깔리지 않은 자리(표시 없음)는 고리가 가리킨 적이 없다. 그래도 고리가 가리키면 손대지 않고 멈춘다.
    if [ -e "$dest" ] || [ -L "$dest" ]; then
      if linked_to "$OPT/muse" "$dest"; then die "쓰는 muse 자리에 깔림 표시가 없다(손대지 않고 멈춤): $dest"; fi
      rm -rf -- "$dest"
    fi
    install -d -o root -g root -m 0755 "$dest"
    mv -T "$file" "$dest/muse"
    chown root:root "$dest/muse"
    chmod 0755 "$dest/muse"
    made=1
  fi
  ver=$(tool_run "$MUSE_USER" "$dest/muse" --version 2>&1) || rc=$?
  if [ "$rc" != 0 ] || [[ "$ver" != *"Muse Code"* ]]; then
    if [ "$made" = 1 ]; then rm -rf -- "$dest"; fi
    die "받은 muse가 --version에서 「Muse Code」를 내지 않았다(끝 코드 $rc, 바꾸지 않음)"
  fi
  if [ "$made" = 1 ]; then printf '%s\n' "$sha" > "$dest/.installed"; fi
  swap_tool_link muse "$dest" || die "muse 고리를 바꾸지 못했다(옛 muse는 그대로)"
  say "muse: $(printf '%s\n' "$ver" | head -1)"
}

# 로그인 기록에서 지우는 제어 글(sed 식): 색 · 커서 같은 CSI, 창 제목 · 고리 같은 OSC, 그 밖의 ESC 두 글자, 줄 끝의 CR.
LOGIN_SED='s|\x1b\[[0-?]*[ -/]*[@-~]||g; s|\x1b\][^\x07\x1b]*\x07||g; s|\x1b\][^\x07\x1b]*\x1b\\||g; s|\x1b.||g; s|\r||g'

# 그록 기기 로그인: 그록 줄 사용자로 따로 띄우고(systemd-run), 주소와 코드가 찍힌 기록을 보여 준다. 승인은 유호님이 브라우저에서 하신다.
# GPT는 서버에서 기기 로그인을 띄우지 않는다: PC에서 받아 계정 메일을 장부와 대조한 로그인만 install-gpt-auth로 넣는다(설치.mjs --로그인 gpt).
login_grok() {
  install -d -o root -g root -m 0700 "$LOGIN_LOGS"
  systemctl stop "synk-collect-login-grok.service" 2>/dev/null || true
  systemctl reset-failed "synk-collect-login-grok.service" 2>/dev/null || true
  : > "$LOGIN_LOGS/grok.log"
  # --no-auto-update는 하위 명령 앞에 와야 받힌다(grok 1.0.77에서 확인).
  systemd-run --quiet --unit=synk-collect-login-grok --uid="$GROK_USER" --gid="$GROK_USER" \
    -p "Environment=HOME=$GROK_HOME" -p "Environment=LANG=C.UTF-8" -p "Environment=PATH=/usr/bin:/bin" \
    -p "UnsetEnvironment=XAI_API_KEY GROK_API_KEY" \
    -p "StandardOutput=file:$LOGIN_LOGS/grok.log" -p "StandardError=file:$LOGIN_LOGS/grok.log" -p "RuntimeMaxSec=1200" \
    "$OPT/grok/grok" --no-auto-update login --device-auth
  show_login grok
}

# muse 로그인(설치.mjs --로그인 muse <라벨>, 잠금 없음): 계정 자리(accounts/<라벨>)를 줄 사용자 권한으로 만들고, 그 사용자로
# XDG_CONFIG_HOME=<계정 자리> · API 키 없는 환경에서 muse login을 따로 띄운다(systemd-run). 로그인 파일은 <계정 자리>/muse/auth.json에
# 생긴다. 승인은 유호님이 브라우저에서 하신다. 같은 라벨로 다시 하면 그 계정의 로그인 파일만 바뀐다(코드 · 설정은 그대로).
# 로그인 출력은 기록 파일에 쓰기 전에 거른다: 제어 글을 지우고 계정을 가리킬 수 있는 줄(메일 꼴 @, tier)은 빼서, 승인에 쓰는 주소와
# 코드 줄만 남긴다(서비스의 출력은 이 거르개를 거쳐 파일로 간다). 끝 코드는 muse login의 것이다(pipefail). systemd는 명령 인자의
# $와 %를 풀므로 거르개 글에는 둘 다 없어야 한다(있으면 띄우지 않는다).
login_muse() {
  local label=${1:-}
  [[ "$label" =~ ^[a-z0-9-]{2,24}$ ]] || die "login-muse <라벨>(소문자 · 숫자 · 대시 2~24자, 예: muse1)"
  [ -x "$OPT/muse/muse" ] || die "muse가 깔려 있지 않다(--도구 muse를 먼저 한다)"
  id -u "$MUSE_USER" >/dev/null 2>&1 || die "muse 줄 사용자가 없다. --실행을 먼저 끝까지 한다"
  local acct="$MUSE_HOME/accounts/$label" st now
  # 로그인 단위와 기록은 하나뿐이다. 다른 라벨의 로그인이 승인을 기다리면 그것을 끊거나 기록을 섞지 않고 멈춘다(같은 라벨은 앞것을 끝내고 새로 띄운다).
  st=$(systemctl show --property=ActiveState --value "synk-collect-login-muse.service") || die "muse 로그인 단위의 상태를 읽지 못했다. 새로 띄우지 않았다"
  case "$st" in
    inactive|failed) ;;
    *)
      now=$(muse_login_label)
      [ "$now" = "$label" ] || die "라벨 ${now:-모름}의 muse 로그인이 아직 승인을 기다린다. $label 로그인은 띄우지 않았다. 그 로그인을 승인하거나 20분이 지나 끝난 뒤 다시 한다(진행은 --로그인기록 muse)"
      systemctl stop "synk-collect-login-muse.service" 2>/dev/null || true ;;
  esac
  as_muse install -d -m 0700 "$MUSE_HOME/accounts" "$acct" || die "계정 자리를 만들지 못했다: $acct"
  install -d -o root -g root -m 0700 "$LOGIN_LOGS"
  systemctl reset-failed "synk-collect-login-muse.service" 2>/dev/null || true
  : > "$LOGIN_LOGS/muse.log"
  local filt="set -o pipefail; '$OPT/muse/muse' login 2>&1 | sed -u -e '$LOGIN_SED' | { grep --line-buffered -Eiv '@|tier' || true; }"
  case "$filt" in *'$'*|*%*) die "muse 로그인 거르개 글에 \$나 %가 섞였다(systemd가 푼다). 띄우지 않았다" ;; esac
  systemd-run --quiet --unit=synk-collect-login-muse --uid="$MUSE_USER" --gid="$MUSE_USER" \
    -p "Environment=HOME=$MUSE_HOME" -p "Environment=XDG_CONFIG_HOME=$acct" -p "Environment=LANG=C.UTF-8" -p "Environment=PATH=/usr/bin:/bin" \
    -p "UnsetEnvironment=META_API_KEY" \
    -p "StandardOutput=file:$LOGIN_LOGS/muse.log" -p "StandardError=file:$LOGIN_LOGS/muse.log" -p "RuntimeMaxSec=1200" \
    /bin/bash -c "$filt"
  show_login muse "$label"
}
# 지금 올라 있는 muse 로그인 단위의 라벨(없거나 읽지 못하면 빈 글).
muse_login_label() {
  local now
  now=$(systemctl show --property=Environment --value "synk-collect-login-muse.service" 2>/dev/null) || now=
  now=${now##*/accounts/}
  printf '%s' "${now%% *}"
}

# 로그인 기록을 사람이 읽는 줄로(빈 줄 · 제어 글 뺌). muse는 계정을 가리킬 수 있는 줄(메일 꼴 @, tier)을 보이지 않는다(기록도 이미 거른 것이다).
login_log_lines() {
  sed -e "$LOGIN_SED" "$LOGIN_LOGS/$1.log" 2>/dev/null | grep -v '^\s*$' | { if [ "$1" = muse ]; then grep -Eiv '@|tier' || true; else cat; fi; }
}

# 로그인 안내를 모아 보인다. 그 사이에 로그인 단위가 실패로 끝났으면 0이 아닌 코드로 끝난다(안내 없이 성공으로 보이지 않게).
# muse는 라벨을 받는다: 안내를 기다리는 사이 다른 라벨의 로그인이 시작됐으면 단위와 기록이 그쪽 것이라, 그 안내를 보이지 않고 멈춘다
# (남의 라벨 코드를 승인하지 않게). 기록을 먼저 읽고 라벨을 보므로 읽은 글이 다른 라벨의 것이면 여기서 걸린다.
show_login() {
  local which=$1 label=${2:-} i st lines now=
  for i in $(seq 1 30); do
    grep -Eqi 'https://|code' "$LOGIN_LOGS/$which.log" 2>/dev/null && break
    sleep 1
  done
  sleep 2
  lines=$(login_log_lines "$which" | head -20) || true
  st=$(systemctl show --property=ActiveState --value "synk-collect-login-$which.service" 2>/dev/null) || st=
  if [ -n "$label" ]; then now=$(muse_login_label); fi
  if [ -n "$now" ] && [ "$now" != "$label" ]; then die "기다리는 사이 라벨 ${now}의 $which 로그인이 시작돼 ${label}의 안내를 보이지 않는다. 그 로그인이 끝난 뒤 $label 로그인을 다시 한다"; fi
  say "--- $which 로그인 안내(주소와 코드) ---"
  if [ -n "$lines" ]; then say "$lines"; fi
  say "--- 서비스: ${st:-모름}"
  [ "$st" != failed ] || die "$which 로그인이 실패로 끝났다(기록은 --로그인기록 $which)"
}

# 로그인 기록 끝(설치.mjs --로그인기록 grok|muse): 기록 파일과 그 로그인 단위의 journal 끝.
login_log() {
  local which=${1:-}
  case "$which" in grok|muse) ;; *) die "login-log grok|muse" ;; esac
  login_log_lines "$which" | tail -30 || true
  journalctl -u "synk-collect-login-$which.service" --no-pager -n 15 -o cat 2>/dev/null | sed -e "$LOGIN_SED" \
    | { if [ "$which" = muse ]; then grep -Eiv '@|tier' || true; else cat; fi; } | tail -15 || true
}

# muse 계정 하나의 몫: 줄 사용자로 그 계정 자리에서 usage --json을 읽어 쓴 %만 보인다(tier 글처럼 계정을 가리킬 수 있는 글은 찍지 않는다).
muse_usage() {
  local out rc=0
  [ -x "$OPT/muse/muse" ] || { printf ', 몫 모름(muse가 깔려 있지 않다)'; return 0; }
  out=$(tool_run_xdg "$MUSE_USER" "$1" "$OPT/muse/muse" usage --json 2>/dev/null) || rc=$?
  if [ "$rc" != 0 ]; then printf ', 몫 읽기 실패(끝 코드 %s)' "$rc"; return 0; fi
  printf '%s' "$out" | nofd "$OPT/bin/node" -e 'let j;try{j=JSON.parse(require("fs").readFileSync(0,"utf8"))}catch{process.exit(3)}const a=(j&&j.allowance)||{};const p=(w)=>(w&&Number.isFinite(w.usedPercent)?Math.round(w.usedPercent)+"%":"모름");process.stdout.write(", 몫 window "+p(a.window)+" weekly "+p(a.weekly))' 2>/dev/null \
    || printf ', 몫 꼴을 읽지 못했다'
}

login_status() {
  local a
  for a in "$GPT_HOME"/.codex-*; do
    [ -d "$a" ] || continue
    if [ -s "$a/auth.json" ]; then say "gpt $(basename "$a"): 로그인 있음"; else say "gpt $(basename "$a"): 로그인 없음"; fi
  done
  if [ -s "$GROK_HOME/.grok/auth.json" ]; then say "grok: 로그인 있음"; else say "grok: 로그인 없음"; fi
  say "grok 로그인 서비스: $(systemctl is-active synk-collect-login-grok.service 2>/dev/null || true)"
  for a in "$MUSE_HOME"/accounts/*; do
    # 라벨 꼴인 계정 자리만 본다(줄 사용자가 만든 다른 이름은 화면에 찍지 않는다).
    [ -d "$a" ] && [[ "$(basename "$a")" =~ ^[a-z0-9-]{2,24}$ ]] || continue
    if [ -s "$a/muse/auth.json" ]; then say "muse $(basename "$a"): 로그인 있음$(muse_usage "$a")"; else say "muse $(basename "$a"): 로그인 없음"; fi
  done
  say "muse 로그인 서비스: $(systemctl is-active synk-collect-login-muse.service 2>/dev/null || true)"
}

# PC에서 받은 GPT 로그인(auth.json)을 그 계정 자리에 넣는다(설치.mjs --로그인 gpt). PC가 받은 로그인의 메일을 장부의 그 계정과 대조한
# 뒤에만 보낸다. 파일은 /tmp에 올리지 않고 이 글 앞의 SYNK_AUTH_B64 한 줄로 같은 표준 입력에 실려 온다(설치가 실패해도 올린 사본이
# 서버에 남지 않게). 홈 안의 쓰기와 바꾸기는 모두 줄 사용자 권한(as_gpt)이다. 새 로그인은 계정 자리 안의 따로 둔 폴더에서 codex login
# status로 검사한 뒤에만 이름 바꾸기 한 번으로 옛 auth.json과 바꾼다. 검사나 바꾸기가 실패하면 옛 로그인은 손대지 않은 채 그대로 남는다.
# run_paused로 부른다: 도는 GPT 회차의 codex가 토큰을 새로 고치며 옛 로그인으로 새 로그인을 덮지 않게, 회차가 끝난 뒤에 바꾼다.
install_gpt_auth() {
  local account=${1:-bake1} b64=${SYNK_AUTH_B64:-}
  unset SYNK_AUTH_B64
  [[ "$account" =~ ^[a-z0-9-]{2,24}$ ]] || die "계정 이름 꼴이 틀리다"
  [[ "$b64" =~ ^[A-Za-z0-9+/]+={0,2}$ ]] || die "로그인 파일이 오지 않았다"
  local size
  size=$(printf '%s' "$b64" | base64 -d 2>/dev/null | wc -c) || die "로그인 파일을 풀지 못했다"
  if [ "$size" -lt 100 ] || [ "$size" -gt 65536 ]; then die "로그인 파일 크기가 이상하다"; fi
  # 꼴만 본다(값은 찍지 않는다): 갱신 토큰이 있고 API 키가 없는 구독 로그인
  printf '%s' "$b64" | base64 -d | nofd "$OPT/bin/node" -e 'let j;try{j=JSON.parse(require("fs").readFileSync(0,"utf8"))}catch{process.exit(3)}if(!j||typeof j!=="object"||j.OPENAI_API_KEY||!j.tokens||typeof j.tokens.refresh_token!=="string")process.exit(3)' \
    || die "구독 로그인 꼴이 아니다"
  local home=$GPT_HOME codex_home="$GPT_HOME/.codex-$account" out rc=0
  # 예전 판이 띄운 서버 기기 로그인(그 로그인은 계정 대조 없이 운영 자리에 쓴다)이 남아 있으면 멈추고, 멈췄음(단위 없음 · inactive ·
  # failed)을 읽은 뒤에만 이어 간다. 못 읽었거나 아직 돌면 계정 자리를 만들기 전에 아무것도 쓰지 않고 끝난다.
  local old=synk-collect-login-gpt.service st
  systemctl stop "$old" 2>/dev/null || true
  st=$(systemctl show --property=LoadState --value "$old") || die "예전 GPT 기기 로그인 단위의 상태를 읽지 못했다. 아무것도 쓰지 않았다"
  if [ "$st" != not-found ]; then
    st=$(systemctl show --property=ActiveState --value "$old") || die "예전 GPT 기기 로그인 단위의 상태를 읽지 못했다. 아무것도 쓰지 않았다"
    case "$st" in inactive|failed) ;; *) die "예전 GPT 기기 로그인 단위가 아직 돈다($old: ${st:-모름}). 아무것도 쓰지 않았다" ;; esac
  fi
  as_gpt install -d -m 0700 "$codex_home" || die "계정 자리를 만들지 못했다: $codex_home"
  GPT_STAGE="$codex_home/.auth-new-$(od -An -N6 -tx1 /dev/urandom | tr -d ' \n')"
  trap drop_gpt_stage EXIT
  as_gpt mkdir -m 0700 "$GPT_STAGE" || die "새 로그인 자리를 만들지 못했다"
  printf '%s' "$b64" | base64 -d | as_gpt sh -c 'umask 077 && cat > "$1"' sh "$GPT_STAGE/auth.json" || die "새 로그인을 쓰지 못했다"
  unset b64
  out=$(as_gpt env -i HOME="$home" CODEX_HOME="$GPT_STAGE" LANG=C.UTF-8 PATH="$OPT/codex/codex-path:/usr/bin:/bin" \
    "${TOOL_TIMEOUT[@]}" "$OPT/codex/bin/codex" login status 2>&1 </dev/null) || rc=$?
  out=$(printf '%s\n' "$out" | sed -e "$LOGIN_SED" | grep -v '@' | head -3 || true)
  [ "$rc" = 0 ] || die "새 로그인 검사가 실패했다(끝 코드 $rc, 옛 로그인은 그대로): $out"
  as_gpt mv -fT "$GPT_STAGE/auth.json" "$codex_home/auth.json" || die "로그인을 바꾸지 못했다(옛 로그인은 그대로)"
  drop_gpt_stage
  trap - EXIT
  say "gpt $account: 로그인 넣음 — $out"
}

# 사람이 켠다(잠금 안). 검증을 마치지 않은 설치가 남긴 off.install이 있으면 켜지 않는다(옛 단위와 새 코드 · 설정이 섞인 조합이 돌지 않게).
# 켜는 동안에는 꺼짐 표시(off)를 두어 서비스를 막고, 켤 단위를 모두 enable하고 켜서 하나하나 active인지 읽은 뒤에만 off를 걷는다. 하나라도
# 못 켜거나, 켜는 사이에 끄기가 들어오면(off의 글이 끄기의 것으로 바뀜) 켤 단위를 모두 다시 멈추고 off를 둔 채 실패한다(꺼진 채).
enable_all() {
  if [ -e "$ETC/off.install" ]; then
    if tool_mark; then die "도구 바꾸기($(mark_owner))가 다시 켜지 못하고 남긴 설치 표시가 있어 켜지 않는다($ETC/off.install). 같은 도구 바꾸기나 --실행을 다시 하면 이어받아 다시 켠다"; fi
    die "설치가 검증을 마치지 않아 켜지 않는다($ETC/off.install). --실행을 다시 해 끝까지 성공하면 켤 수 있다"
  fi
  if [ ! -d "$ETC" ]; then install -d -o root -g root -m 0750 "$ETC" || die "설정 폴더를 만들지 못했다: $ETC"; fi
  local mine
  mine="enable pid $$ $(date +%s)"
  write_off "$mine" || die "꺼짐 표시($ETC/off)를 두지 못해 켜지 않았다"
  systemctl enable "${TIMERS[@]}" "${PATHS[@]}" || enable_fail "systemctl enable"
  start_all "${TIMERS[@]}" "${PATHS[@]}" || enable_fail "$START_BAD"
  [ "$(head -1 "$ETC/off" 2>/dev/null || true)" = "$mine" ] || enable_fail "켜는 사이에 끄기가 들어왔다"
  drop_mark "$ETC/off" || enable_fail "꺼짐 표시($ETC/off)를 걷지 못했다"
  say "켜짐: ${TIMERS[*]} ${PATHS[*]}"
}
# 켜기 실패: 켤 단위를 모두 다시 멈추고(멈추지 못한 것도 알린다) 꺼짐 표시를 둔 채 끝난다.
enable_fail() {
  STARTED_UNITS=("${TIMERS[@]}" "${PATHS[@]}")
  START_NOSTOP=
  stop_started
  die "켜지 못했다: $1. 켤 단위를 모두 다시 멈추고 꺼진 채 둔다($ETC/off, 서비스는 돌지 않는다)${START_NOSTOP:+. 다시 멈추지 못함: $START_NOSTOP}"
}

# 사람이 끈다. 잠금을 잡지 않고 언제나 돈다(설치가 도는 동안에도). 꺼짐 표시(off)를 먼저 두어 서비스를 막고, 타이머 · 경로를 하나씩
# 끄고(disable --now) 도는 서비스를 멈춘 뒤 하나하나 꺼졌는지 읽는다(disable --now는 멈추지 못해도 0일 수 있다). 끄지 못했거나 상태를
# 읽지 못한 단위가 있으면 꺼짐 표시를 둔 채 그 단위를 알리며 실패로 끝난다. 아직 없는 단위(첫 설치 앞)는 건너뛴다. 설치 표시
# (off.install)는 건드리지 않는다: 설치의 다시 켬은 off가 있으면 아무것도 켜지 않고, 켜는 사이에 off가 생기면 켠 것을 다시 멈춘다.
# 끈 뒤에 설치가 끝나도 꺼진 채다.
disable_all() {
  if [ ! -d "$ETC" ]; then install -d -o root -g root -m 0750 "$ETC" || die "설정 폴더를 만들지 못해 끄지 못했다: $ETC"; fi
  # 부를 때마다 다른 글(나노초와 pid)을 적는다: 같은 초에 두 번 꺼도 도는 설치가 뒤의 끄기를 알아본다(off_state).
  write_off "disable $(date +%s%N)$$" || die "꺼짐 표시($ETC/off)를 두지 못했다. 아무것도 끄지 않았다"
  local u st bad=
  for u in "${TIMERS[@]}" "${PATHS[@]}" "${SERVICES[@]}"; do
    if ! st=$(systemctl show --property=LoadState --value "$u"); then bad="$bad $u(상태를 읽지 못함)"; continue; fi
    if [ "$st" = not-found ]; then continue; fi
    case "$u" in
      *.service) if ! systemctl stop "$u"; then bad="$bad $u(멈추지 못함)"; continue; fi ;;
      *)
        if ! systemctl disable --now "$u"; then bad="$bad $u(끄지 못함)"; continue; fi
        if ! st=$(systemctl show --property=UnitFileState --value "$u"); then bad="$bad $u(상태를 읽지 못함)"; continue; fi
        # 꺼짐으로 확인되는 값만 넘긴다(빈 값이나 모르는 값은 꺼진 것으로 보지 않는다).
        case "$st" in
          disabled|masked|masked-runtime) ;;
          enabled|enabled-runtime) bad="$bad $u(아직 enable)"; continue ;;
          *) bad="$bad $u(자동 시작 설정을 확인하지 못함: ${st:-빈 값})"; continue ;;
        esac ;;
    esac
    if ! st=$(systemctl show --property=ActiveState --value "$u"); then bad="$bad $u(상태를 읽지 못함)"; continue; fi
    case "$st" in inactive|failed) ;; *) bad="$bad $u(${st:-모름})" ;; esac
  done
  [ -z "$bad" ] || die "끄지 못한 단위가 있다:$bad. 꺼짐 표시($ETC/off)는 두어 서비스는 새로 돌지 않는다. --끄기를 다시 하고, 그래도 남으면 서버에서 그 단위를 본다"
  say "꺼짐($ETC/off)"
}

# 잠금이 비었는지 본다(바꾸지 않는다). 쥔 것이 있으면 누가 언제부터인지 보이고 끝 코드 75. PC가 오래 걸리는 일(GPT 기기 로그인) 앞에 부른다.
lock_check() {
  if lock_free; then say "잠금 비었음"; return 0; fi
  printf 'ERROR 다른 설치 명령이 서버에서 돌고 있다(%s)\n' "$(holder_text)" >&2 2>/dev/null || true
  exit 75
}

status_all() {
  say "== 설치"
  local held=0
  lock_free || held=1
  if [ "$held" = 1 ]; then say "설치 명령이 돌고 있다($(holder_text))"; fi
  if [ -s "$ETC/install.last" ]; then
    say "마지막 설치: $(head -1 "$ETC/install.last")"
    if [ "$held" = 0 ] && grep -q ' 결과=도는중 ' "$ETC/install.last"; then
      say "마지막 설치가 끝을 적지 못하고 멈췄다(강제 종료로 보인다). 설치 표시가 남았으면 --실행을 다시 하면 이어서 한다"
    fi
  fi
  if [ -e "$ETC/off" ]; then say "꺼짐 표시 있음($ETC/off, 사람이 껐다. --켜기로 켠다)"; fi
  if [ -e "$ETC/off.install" ]; then
    if tool_mark; then
      say "도구 바꾸기가 다시 켜지 못해 멈춰 있음($ETC/off.install: $(head -1 "$ETC/off.install" 2>/dev/null || true). 같은 도구 바꾸기나 --실행을 다시 하면 이어받아 다시 켠다. --켜기는 거절한다)"
    else
      say "설치가 검증을 마치지 않아 멈춰 있음($ETC/off.install: $(head -1 "$ETC/off.install" 2>/dev/null || true). --실행을 다시 끝까지 하면 걷힌다. --켜기는 거절한다)"
    fi
  fi
  if [ -s "$RUN_LOG" ]; then say "-- 마지막 잠금 명령의 출력(끝 12줄, $RUN_LOG)"; tail -12 "$RUN_LOG" 2>/dev/null || true; fi
  say "== 사용자"
  local u; for u in synk-collect "$GPT_USER" "$GROK_USER" "$MUSE_USER" "$ARGON_USER"; do printf '%s: %s\n' "$u" "$(id -u "$u" 2>/dev/null || echo 없음)" 2>/dev/null || true; done
  say "== 폴더"
  stat -c '%A %U:%G %n' "$ROOT" "$ROOT"/inbox "$ROOT"/inbox/* "$ROOT"/inbox/.ready "$ROOT"/state "$ROOT"/judge/pending "$ROOT"/exports "$ETC" 2>/dev/null || true
  # 회차 기록 폴더는 따로 본다: 없거나 읽지 못하거나 선언과 권한 · 주인이 다르면 그렇다고 적는다(줄이 말없이 빠지지 않게, 수집 서버 c 검수 GD3).
  local rec_want="drwxr-s--- $ARGON_USER:synk-collect-lanes" rec_got
  if rec_got=$(stat -c '%A %U:%G' "$ROOT/state/recovered" 2>&1); then
    if [ "$rec_got" = "$rec_want" ]; then say "$rec_got $ROOT/state/recovered"; else say "$rec_got $ROOT/state/recovered (선언과 다르다: $rec_want)"; fi
  else
    say "회차 기록 폴더를 보지 못했다(없거나 읽지 못함): $ROOT/state/recovered ($rec_got)"
  fi
  stat -c '%A %U:%G %n' "$ETC/config.json" "$ETC/push.token" 2>/dev/null || true
  say "== 도구"
  say "node: $("$OPT/bin/node" --version 2>/dev/null || echo 없음)"
  # 받은 도구는 root로 돌리지 않는다: 그 도구를 돌릴 줄 사용자로 --version만 본다.
  say "codex: $(tool_run "$GPT_USER" "$OPT/codex/bin/codex" --version 2>/dev/null | head -1 || echo 없음)"
  say "grok: $(tool_run "$GROK_USER" "$OPT/grok/grok" --version 2>/dev/null | head -1 || echo 없음)"
  # muse는 --도구 muse 전에는 고리가 없다. 없으면 돌려 보지 않는다.
  if [ -x "$OPT/muse/muse" ]; then say "muse: $(tool_run "$MUSE_USER" "$OPT/muse/muse" --version 2>/dev/null | head -1 || echo 읽지 못함)"; else say "muse: 없음"; fi
  say "app: $(readlink -f "$OPT/app" 2>/dev/null || echo 없음)"
  say "== 로그인"
  login_status
  say "== 타이머"
  systemctl list-timers --all --no-pager 'synk-collect*' 2>/dev/null | head -12 || true
  systemctl is-enabled "${PATHS[@]}" 2>/dev/null || true
  say "== 최근 실패"
  systemctl list-units --failed --no-pager --plain 'synk-collect*' 2>/dev/null | head -8 || true
  say "== 디스크"
  du -sh "$ROOT" 2>/dev/null || true
  df -h / | tail -1 || true
}

# 바깥 길 확인: 주소를 못 풀거나(IPv6 없음 포함) 붙지 못한 호스트도 그 줄만 「없음」으로 적고 다음 호스트로 간다.
net_check() {
  local h a s6 c
  for h in auth.openai.com chatgpt.com api.openai.com accounts.x.ai api.x.ai grok.com api.meta.ai lookaside.facebook.com workspace.synk.im docs.googleapis.com; do
    a=$(getent ahostsv4 "$h" 2>/dev/null | awk 'NR==1{print $1}') || a=
    s6=$(getent ahostsv6 "$h" 2>/dev/null | awk 'NR==1{print $1}') || s6=
    c=$(curl -sS -o /dev/null -w '%{http_code} %{time_total}s ip=%{remote_ip}' --max-time 15 "https://$h/" 2>&1 | tail -1) || true
    printf '%-22s v4=%-16s v6=%-5s %s\n' "$h" "${a:-없음}" "$(if [ -n "$s6" ]; then echo 있음; else echo 없음; fi)" "${c:-응답 없음}" 2>/dev/null || true
  done
  ip -6 route show default 2>/dev/null | head -2 | sed 's/^/v6 길: /' || true
}

# ---------- 실행(위는 정의만 있다. 시험은 서버 경로를 임시 폴더로 옮기고 root 명령을 흉내 함수로 바꿔 이 글 전체를 돌린다) ----------
trap on_exit EXIT
[ "$(id -u)" = 0 ] || die "root로 불러야 한다"
cmd=${1:-}
[ $# -gt 0 ] && shift

case "$cmd" in
  install-all)
    # 올린 사본은 꼴이 맞는 것부터 지울 목록에 넣는다(인자 개수나 뒤의 검사, 잠금에서 멈춰도 지운다).
    ok=1
    if [ $# -ge 1 ]; then keep_upload "$1" bundle json || ok=0; fi
    if [ $# -ge 3 ] && [ "$3" != - ]; then keep_upload "$3" config json || ok=0; fi
    [ $# -eq 3 ] || [ $# -eq 4 ] || die "install-all <묶음> <sha256> <설정 파일 또는 -> [enable]. 아무것도 바꾸지 않았다"
    [ "$ok" = 1 ] || die "올린 파일 자리 꼴이 틀리다(/tmp/synk-collect-bundle-… · /tmp/synk-collect-config-…). 아무것도 바꾸지 않았다"
    [[ "$2" =~ ^[0-9a-f]{64}$ ]] || die "묶음 sha256 꼴이 틀리다. 아무것도 바꾸지 않았다"
    [ "${4:-}" = "" ] || [ "${4:-}" = enable ] || die "install-all의 넷째 인자는 enable뿐이다. 아무것도 바꾸지 않았다"
    locked install-all install_all "$1" "$2" "$3" "${4:-}" ;;
  install-codex)
    keep_upload "${1:-}" codex tgz || die "꾸러미 자리 꼴이 틀리다(/tmp/synk-collect-codex-….tgz): ${1:-}"
    locked install-codex run_paused install_codex "$1" "${2:-}" "${3:-}" ;;
  install-grok)  locked install-grok run_paused install_grok "${1:-}" ;;
  # muse는 받기 · 대조를 멈추기 전에 하고 깔기 · 고리 바꾸기만 멈춤 안(run_paused)에서 한다(install_muse 안).
  install-muse)  locked install-muse install_muse "${1:-}" "${2:-}" "${3:-}" "${4:-}" ;;
  install-gpt-auth) locked install-gpt-auth run_paused install_gpt_auth "${1:-bake1}" ;;
  enable)        locked enable enable_all ;;
  disable)       disable_all ;;
  lock-check)    lock_check ;;
  status)        status_all ;;
  token-hash)    token_hash ;;
  login-grok)    login_grok ;;
  login-muse)    login_muse "${1:-}" ;;
  login-status)  login_status ;;
  net-check)     net_check ;;
  login-log)     login_log "${1:-}" ;;
  *) die "명령: install-all <묶음> <sha256> <설정|-> [enable] | install-codex <tgz> <무결성> <판> | install-grok <판> | install-muse <주소> <크기> <sha256> <판> | install-gpt-auth [계정](SYNK_AUTH_B64) | enable | disable | lock-check | status | token-hash | login-grok | login-muse <라벨> | login-status | login-log grok|muse | net-check" ;;
esac
