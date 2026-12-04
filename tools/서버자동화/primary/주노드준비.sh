#!/usr/bin/env bash
# 주 노드(synk-company-1) 준비 — PC의 `node tools/서버자동화/설치.mjs --주노드설치`가 이 글을 ssh 표준 입력으로 보내
# `sudo bash -s -- <명령>`으로 돌린다. 올릴 파일(스크립트 · 단위 · 예비 노드 호스트 키)은 이 글 앞의 base64 한 줄 변수로 같은 입력에 실려 온다.
# 서버에 이 파일을 두지 않는다. 여러 번 불러도 같다(멱등). 비밀값(개인키)은 찍지 않고 공개키만 찍는다.
#   install  스크립트 · 단위 · 고정 호스트 키를 두고, 보내기 키쌍이 없으면 만든 뒤 공개키를 찍는다(타이머는 켜지 않는다)
#   enable | disable | status | run-now [clear-off](실패하면 그 끝 코드로 끝난다)
#   snapshot-save     install 전 전송 설정(스크립트 · 단위 · known_hosts) · 꺼짐 표시 · 타이머 enabled/active 상태를 $SNAP에 둔다(GC1)
#   snapshot-restore  (= restore) $SNAP의 파일과 타이머 상태를 그대로 되살리고 $SNAP을 치운다
#   commit-backup     모두 성공한 뒤 $SNAP을 치운다
# -E: 함수 안에서 난 실패에도 ERR 덫(설치 되돌리기)이 걸린다(3차 GA2).
set -Eeuo pipefail
umask 022
export LANG=C.UTF-8

OPT=/opt/synk-ops-primary
ETC=/etc/synk-ops-primary
UNITS=/etc/systemd/system
UNIT=synk-ops-post-perf-export
# --주노드설치 한 회차가 여러 ssh 호출에 걸쳐 쓰는 설치 전 스냅샷(GC1). 성공하면 commit-backup, 실패하면 restore가 치운다.
SNAP=/root/.synk-ops-primary-snapshot

say() { printf '%s\n' "$*"; }
die() { printf 'ERROR %s\n' "$*" >&2; exit 1; }
[ "$(id -u)" = 0 ] || die "root로 불러야 한다"

cmd=${1:-}
[ $# -gt 0 ] && shift

# 설치가 바꾸는 파일들. 바꾸기 전에 백업하고, 검사(호스트 키 꼴 · 파이썬 문법 · systemd-analyze verify)가 실패하면
# 설치 전 그대로 되돌린 뒤 daemon-reload하고 실패로 끝낸다(GPT GB12).
SWAP_FILES=()
BK=""
backup_all() {
  BK=$(mktemp -d /root/.synk-ops-primary-backup.XXXXXXXX)
  local f i=0
  for f in "$@"; do
    [ -L "$f" ] && die "고리가 끼어 있다: $f"
    if [ -e "$f" ]; then cp -a -- "$f" "$BK/$i"; else : > "$BK/$i.absent"; fi
    i=$((i + 1))
  done
  SWAP_FILES=("$@")
}
restore_all() {
  local f i=0
  for f in "${SWAP_FILES[@]}"; do
    rm -f -- "$f.new"
    if [ -e "$BK/$i.absent" ]; then rm -f -- "$f"
    elif [ -e "$BK/$i" ]; then cp -a -- "$BK/$i" "$f.restore" && mv -f -- "$f.restore" "$f"; fi
    i=$((i + 1))
  done
  systemctl daemon-reload || true
  rm -rf -- "$BK"
}
fail_restore() { # <까닭>
  trap - ERR
  [ -n "$BK" ] && restore_all
  die "$1 — 설치 전 파일로 되돌렸다"
}
# 백업 뒤 어느 줄이 set -e로 실패하든 설치 전 파일로 되돌리고 daemon-reload한 뒤 실패로 끝낸다(3차 GA2).
rollback() {
  local rc=$?
  trap - ERR
  [ -n "$BK" ] && restore_all
  die "설치 중 실패(끝 코드 $rc, ${BASH_LINENO[0]:-?}줄) — 설치 전 파일로 되돌렸다"
}

b64file() { # <변수 값> <대상> <권한>
  local v=$1 dest=$2 mode=$3
  [[ "$v" =~ ^[A-Za-z0-9+/]+={0,2}$ ]] || fail_restore "올릴 파일이 오지 않았다: $(basename "$dest")"
  printf '%s' "$v" | base64 -d > "$dest.new" || fail_restore "풀지 못했다: $(basename "$dest")"
  chown root:root "$dest.new"; chmod "$mode" "$dest.new"; mv -f "$dest.new" "$dest"
}

install_all() {
  for p in "$OPT" "$ETC"; do [ -L "$p" ] && die "고리가 끼어 있다: $p"; done
  install -d -o root -g root -m 0755 "$OPT"
  install -d -o root -g root -m 0700 "$ETC"
  backup_all "$OPT/post-perf-export.py" "$UNITS/$UNIT.service" "$UNITS/$UNIT.timer" "$ETC/known_hosts"
  trap rollback ERR
  b64file "${SYNK_PY_B64:-}" "$OPT/post-perf-export.py" 0755
  b64file "${SYNK_SVC_B64:-}" "$UNITS/$UNIT.service" 0644
  b64file "${SYNK_TIMER_B64:-}" "$UNITS/$UNIT.timer" 0644
  b64file "${SYNK_KNOWN_B64:-}" "$ETC/known_hosts" 0644
  unset SYNK_PY_B64 SYNK_SVC_B64 SYNK_TIMER_B64 SYNK_KNOWN_B64
  # 자동화 노드(synk-auto-1)는 다른 VPC라 고정 공인 주소(34.47.95.47)로 보낸다. 옛 예비 노드 사설 주소도 시험 · 되돌리기용으로 받는다.
  grep -Eq '^(10\.77\.0\.3|34\.47\.95\.47) ssh-ed25519 [A-Za-z0-9+/=]{60,}$' "$ETC/known_hosts" || fail_restore "자동화 노드 호스트 키 꼴이 틀리다"
  if [ ! -s "$ETC/standby_ingest_key" ]; then
    ssh-keygen -q -t ed25519 -N '' -C "synk-ops-primary@$(hostname -s)" -f "$ETC/standby_ingest_key" </dev/null >/dev/null
  elif [ ! -s "$ETC/standby_ingest_key.pub" ]; then
    # 개인키만 되살린 경우: 공개키를 개인키에서 다시 만든다(3차 GA2).
    ssh-keygen -y -f "$ETC/standby_ingest_key" > "$ETC/standby_ingest_key.pub"
  fi
  chown root:root "$ETC/standby_ingest_key" "$ETC/standby_ingest_key.pub"
  chmod 0600 "$ETC/standby_ingest_key"; chmod 0644 "$ETC/standby_ingest_key.pub"
  python3 -I -c 'import ast,sys; ast.parse(open(sys.argv[1],encoding="utf-8").read())' "$OPT/post-perf-export.py" || fail_restore "스크립트 문법이 틀리다"
  # 단위 검사 실패를 넘기지 않는다: 출력을 보이고 되돌린 뒤 실패로 끝낸다(GPT GB12).
  local vout vrc=0
  vout=$(systemd-analyze verify "$UNITS/$UNIT.service" "$UNITS/$UNIT.timer" 2>&1) || vrc=$?
  if [ "$vrc" != 0 ]; then
    printf '%s\n' "$vout" | grep -v '^\s*$' | head -10 >&2 || true
    fail_restore "systemd-analyze verify 실패(끝 코드 $vrc)"
  fi
  systemctl daemon-reload || fail_restore "daemon-reload 실패"
  trap - ERR
  rm -rf -- "$BK"; BK=""
  say "PUBKEY=$(cut -d' ' -f1,2 "$ETC/standby_ingest_key.pub")"
  say "설치 끝(타이머는 enable로 켠다)"
}

# 스냅샷이 담는 파일(순서가 곧 파일 번호다).
snap_files() { printf '%s\n' "$OPT/post-perf-export.py" "$UNITS/$UNIT.service" "$UNITS/$UNIT.timer" "$ETC/known_hosts" "$ETC/off"; }

snapshot_save() {
  [ -L "$SNAP" ] && die "고리가 끼어 있다: $SNAP"
  # 앞 회차가 끝나지 않고 남긴 스냅샷은 그 회차 「전」 상태라 덮지 않는다(덮으면 반쯤 바뀐 상태를 원래로 알게 된다).
  if [ -e "$SNAP/done" ]; then say "앞 회차 스냅샷을 그대로 둔다($SNAP)"; return 0; fi
  rm -rf -- "$SNAP"
  local tmp; tmp=$(mktemp -d "$SNAP.XXXXXXXX")
  chmod 0700 "$tmp"
  local f i=0
  while IFS= read -r f; do
    [ -L "$f" ] && { rm -rf -- "$tmp"; die "고리가 끼어 있다: $f"; }
    if [ -e "$f" ]; then cp -a -- "$f" "$tmp/$i"; else : > "$tmp/$i.absent"; fi
    i=$((i + 1))
  done < <(snap_files)
  local en ac
  en=$(systemctl is-enabled "$UNIT.timer" 2>/dev/null) || true
  ac=$(systemctl is-active "$UNIT.timer" 2>/dev/null) || true
  printf '%s\n' "${en:-unknown}" > "$tmp/enabled"
  printf '%s\n' "${ac:-unknown}" > "$tmp/active"
  : > "$tmp/done"
  mv -T -- "$tmp" "$SNAP"
  say "스냅샷 저장(타이머 enabled=${en:-unknown} active=${ac:-unknown})"
}

snapshot_restore() {
  [ -e "$SNAP/done" ] || die "되살릴 스냅샷이 없다($SNAP)"
  systemctl stop "$UNIT.timer" 2>/dev/null || true
  local f i=0
  while IFS= read -r f; do
    rm -f -- "$f.new"
    if [ -e "$SNAP/$i.absent" ]; then rm -f -- "$f"
    elif [ -e "$SNAP/$i" ]; then cp -a -- "$SNAP/$i" "$f.restore" && mv -f -- "$f.restore" "$f"; fi
    i=$((i + 1))
  done < <(snap_files)
  systemctl daemon-reload || true
  local en ac
  en=$(cat "$SNAP/enabled" 2>/dev/null || echo unknown)
  ac=$(cat "$SNAP/active" 2>/dev/null || echo unknown)
  if [ "$en" = enabled ]; then systemctl enable "$UNIT.timer" >/dev/null 2>&1 || true
  else systemctl disable "$UNIT.timer" >/dev/null 2>&1 || true; fi
  if [ "$ac" = active ]; then systemctl start "$UNIT.timer" || die "타이머를 다시 켜지 못했다"
  else systemctl stop "$UNIT.timer" 2>/dev/null || true; fi
  rm -rf -- "$SNAP"
  say "설치 전으로 되살림(타이머 enabled=$en active=$ac)"
}

case "$cmd" in
  install) install_all ;;
  snapshot-save) snapshot_save ;;
  snapshot-restore|restore) snapshot_restore ;;
  commit-backup) rm -rf -- "$SNAP"; say "스냅샷 치움" ;;
  enable)  rm -f "$ETC/off"; systemctl enable --now "$UNIT.timer"; say "켜짐" ;;
  disable) touch "$ETC/off"; systemctl disable --now "$UNIT.timer" 2>/dev/null || true; say "꺼짐($ETC/off)" ;;
  # 시작 실패를 삼키지 않는다: 상태와 최근 기록 20줄을 먼저 보인 뒤 그 끝 코드로 끝낸다(GPT GB4). --주노드설치는 이 실패면 타이머를 켜지 않는다.
  run-now) # clear-off: --주노드설치가 켜기 전에 시험할 때만 준다(꺼짐 표시가 있으면 조건 때문에 돌지 않고 0으로 끝나 시험이 안 된다).
           # 키 · 호스트 키를 먼저 본다 — 시험을 못 하는 상태에서 clear-off가 사람이 둔 꺼짐 표시만 지우지 않게(3차 GA3).
           [ -e "$ETC/standby_ingest_key" ] || die "보내기 키가 없다($ETC/standby_ingest_key) — install 먼저"
           [ -e "$ETC/known_hosts" ] || die "예비 노드 호스트 키가 없다($ETC/known_hosts) — install 먼저"
           if [ "${1:-}" = clear-off ]; then rm -f "$ETC/off"; fi
           # 서비스의 ConditionPathExists와 같은 것을 먼저 본다 — 조건 불충족으로 건너뛴 시작도 systemctl은 0을 줄 수 있다(GPT GB13).
           [ -e "$ETC/off" ] && die "꺼짐 표시가 있어 돌리지 않았다($ETC/off) — enable 먼저"
           rc=0
           before_sec=$(date +%s)
           systemctl start "$UNIT.service" || rc=$?
           show=$(systemctl show -p ConditionResult -p Result -p ExecMainStatus "$UNIT.service" 2>/dev/null) || show=""
           cond=$(printf '%s\n' "$show" | sed -n 's/^ConditionResult=//p' | head -1)
           res=$(printf '%s\n' "$show" | sed -n 's/^Result=//p' | head -1)
           st=$(printf '%s\n' "$show" | sed -n 's/^ExecMainStatus=//p' | head -1)
           say "== $UNIT.service (start 끝 코드 $rc · ConditionResult=${cond:-?} · Result=${res:-?} · ExecMainStatus=${st:-?})"
           systemctl --no-pager --lines=0 status "$UNIT.service" 2>/dev/null | head -5 || true
           recent=$(journalctl -u "$UNIT.service" --since "@$before_sec" --no-pager -n 20 -o cat 2>/dev/null || true)
           journalctl -u "$UNIT.service" --no-pager -n 20 -o cat 2>/dev/null | tail -20 || true
           # 정말 돌아 성공했을 때만 0이다. Debian 12 systemd는 oneshot 종료 직후 ConditionResult를 no로 비울 수 있어 이번 실행의 sent OK 기록도 함께 본다.
           [ "$rc" != 0 ] && exit "$rc"
           if [ "$res" = success ] && [ "$st" = 0 ] && { [ "$cond" = yes ] || printf '%s\n' "$recent" | grep -q '^sent OK '; }; then exit 0; fi
           printf 'ERROR 시험 실행이 성공하지 않았다(ConditionResult=%s Result=%s ExecMainStatus=%s)\n' "${cond:-?}" "${res:-?}" "${st:-?}" >&2
           exit 3 ;;
  status)  stat -c '%A %U:%G %n' "$OPT/post-perf-export.py" "$ETC" "$ETC/standby_ingest_key" "$ETC/known_hosts" 2>/dev/null || true
           [ -e "$ETC/off" ] && say "꺼짐 표시 있음($ETC/off)"
           systemctl list-timers --all --no-pager "$UNIT.timer" 2>/dev/null | head -4 || true
           journalctl -u "$UNIT.service" --no-pager -n 5 -o cat 2>/dev/null | tail -5 ;;
  *) die "명령: install | enable | disable | run-now [clear-off] | status | snapshot-save | snapshot-restore | commit-backup" ;;
esac
