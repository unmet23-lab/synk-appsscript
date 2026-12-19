#!/usr/bin/env bash
# 자동화 전용 서버(synk-auto-1) 준비 — PC의 `node tools/자동화서버/설치.mjs`가 이 글을 ssh 표준 입력으로 보내
# `sudo bash -s -- <명령> …`으로 돌린다. 서버에 이 파일을 두지 않는다. 여러 번 불러도 같다.
# 비밀값은 찍지 않는다(있음 · 없음과 권한만).
set -euo pipefail
umask 022
export LANG=C.UTF-8

ROOT=/srv/synk-auto
OPT=/opt/synk-auto
ETC=/etc/synk-auto
UNITS=/etc/systemd/system
BASE=synk-auto
AGENT=synk-auto-agent
MAIL=synk-auto-mail
SHARED=synk-auto-shared
SPOOL_GROUP=synk-auto-spool
SOVEREIGN_USER=synk-auto-sovereign
EXPORT_GROUP=synk-auto-export
PULL_USER=synk-auto-pull
PULL_HOME=/var/lib/synk-auto-pull
SECRETS=$ETC/secrets
# install_units가 이번에 새로 깐(설치 직전 $UNITS에 없던) 타이머 · 경로 단위 목록. resume_install이 켜진 서버면 이것도 enable --now로 켠다.
# /run에 두어 설치가 중간에 멈춰도 다음 --실행이 이어서 켜고, 재부팅하면 사라진다.
NEW_TIMERS=/run/synk-auto-new-timers
REPO_URL=https://github.com/unmet23-lab/synk-appsscript.git
NODE_MAJOR=v24
CRED_NAMES=(workspace.json telegram.env tip-ledger.json tip-ledger-status.json rsi-upload-token.json claude-keys.json mail-accounts.json tier4-drain.json)

say() { printf '%s\n' "$*"; }
die() { printf 'ERROR %s\n' "$*" >&2; exit 1; }
[ "$(id -u)" = 0 ] || die "root로 불러야 한다"

cmd=${1:-}
[ $# -gt 0 ] && shift

timers() { find "$UNITS" -maxdepth 1 \( -name 'synk-auto-*.timer' -o -name 'synk-auto-*.path' \) -printf '%f\n' 2>/dev/null | sort || true; }

# 일반 작업, Claude, 메일, 정책 검증 계정을 나눈다. sudo와 docker 그룹에는 넣지 않는다.
# 공유 그룹은 단위의 SupplementaryGroups로만 준다. 내보내기 읽기 그룹에는 PC 받기만 하는 synk-auto-pull 하나만 넣는다(GC2).
ensure_users() {
  local g u
  for g in "$SHARED" "$EXPORT_GROUP"; do getent group "$g" >/dev/null || groupadd --system "$g"; done
  getent group "$SPOOL_GROUP" >/dev/null || groupadd --system "$SPOOL_GROUP"
  for u in "$BASE" "$AGENT" "$MAIL" "$SOVEREIGN_USER"; do
    id -u "$u" >/dev/null 2>&1 || useradd --system --user-group --home-dir "/var/lib/$u" --create-home --shell /usr/sbin/nologin "$u"
    install -d -o "$u" -g "$u" -m 0700 "/var/lib/$u"
  done
  ensure_pull_user
}

# PC 받기 전용: exports 읽기 그룹 하나뿐이고 sudo도 공유 그룹도 없다. 비밀번호 로그인은 안 된다('*').
ensure_pull_user() {
  local g
  getent group "$EXPORT_GROUP" >/dev/null || groupadd --system "$EXPORT_GROUP"
  id -u "$PULL_USER" >/dev/null 2>&1 || useradd --system --user-group --home-dir /var/lib/synk-auto-pull --create-home --shell /bin/sh synk-auto-pull
  usermod -p '*' -G "$EXPORT_GROUP" "$PULL_USER"
  for g in $(id -nG "$PULL_USER"); do case "$g" in "$PULL_USER"|"$EXPORT_GROUP") ;; *) die "$PULL_USER가 있으면 안 되는 그룹에 있다: $g" ;; esac; done
  [ -L "$PULL_HOME" ] && die "고리가 끼어 있다: $PULL_HOME"
  # 홈도 열쇠도 root 것이다: 받기 사용자가 authorized_keys를 바꿔 강제 명령을 벗어나지 못한다(GE1).
  install -d -o root -g root -m 0755 "$PULL_HOME"
}

# 공개키 글 하나를 검사해 낸다. 꼴이 틀리면 1.
pull_key_text() {
  local b64=$1 key
  [[ "$b64" =~ ^[A-Za-z0-9+/]+={0,2}$ ]] || return 1
  key=$(printf '%s' "$b64" | base64 -d 2>/dev/null) || return 1
  [[ "$key" != *$'\n'* && "$key" =~ ^ssh-ed25519\ [A-Za-z0-9+/=]{50,140}(\ [A-Za-z0-9@._-]+)?$ ]] || return 1
  printf '%s' "$key"
}

# 강제 명령 한 줄만 둔다: 이 열쇠로는 무엇을 부르든 root 소유의 고정 읽기 프로그램이 JSON 요청만 읽는다(GC2 · GE1).
install_pull_key() {
  local key t
  key=$(pull_key_text "${SYNK_PULL_PUBKEY_B64:-}") || die "받기 공개키의 꼴이 틀리다"
  ensure_pull_user
  [ -L "$PULL_HOME/.ssh" ] && die "고리가 끼어 있다: $PULL_HOME/.ssh"
  install -d -o root -g root -m 0755 "$PULL_HOME/.ssh"
  t=$(mktemp "$PULL_HOME/.ssh/.keys.XXXXXXXX")
  printf 'restrict,command="/usr/bin/python3 -I /opt/synk-auto/app/tools/자동화서버/bin/내보내기읽기.py" %s\n' "$key" > "$t"
  chown root:root "$t"
  chmod 0644 "$t"
  mv -fT "$t" "$PULL_HOME/.ssh/authorized_keys" || die "받기 열쇠를 심지 못했다"
  # sshd가 함께 읽는 둘째 열쇠 파일과 로그인 스크립트는 두지 않는다.
  rm -f -- "$PULL_HOME/.ssh/authorized_keys2" "$PULL_HOME/.ssh/rc" "$PULL_HOME/.ssh/environment"
  say "받기 열쇠를 심었다($PULL_USER)"
}

ensure_native_bin() {
  [ -L "$ROOT" ] && die "고리가 끼어 있다: $ROOT"
  [ -L "$ROOT/bin" ] && die "고리가 끼어 있다: $ROOT/bin"
  install -d -o root -g root -m 0755 "$ROOT/bin"
}

ensure_sovereign_dir() {
  [ -L "$ROOT" ] && die "SOVEREIGN_ROOT_LINK"
  [ -L "$ROOT/sovereign" ] && die "SOVEREIGN_DIR_LINK"
  install -d -o "$SOVEREIGN_USER" -g root -m 0755 "$ROOT/sovereign"
}

# 이전 서비스 홈은 그대로 잠가 둔다. 기존 이름과 충돌하면 어느 쪽도 덮지 않는다.
migrate_agent_spool() {
  local home="${1:-/var/lib/$AGENT}" box="${2:-$ROOT/data/ledger-spool-agent}"
  runuser -u "$AGENT" -g "$SPOOL_GROUP" -- python3 -I -B - "$home" "$box" <<'PY'
import os, stat, sys
from pathlib import Path

home, box = map(Path, sys.argv[1:])
old = home / 'SYNK_보안' / '원장스풀'
for sub in ('', 'deferred', 'quarantine'):
    src, dest = old / sub, box / sub
    if box.is_symlink() or dest.is_symlink() or not dest.is_dir():
        raise SystemExit('SPOOL_DIR_INVALID')
    if any(p.is_symlink() for p in (home, old.parent, old, src)) or not src.is_dir():
        continue
    for file in src.glob('seg-*.jsonl'):
        target = dest / file.name
        if os.path.lexists(target) or not stat.S_ISREG(file.lstat().st_mode):
            continue
        try:
            fd = os.open(file, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
        except FileNotFoundError:
            continue
        try:
            info = os.fstat(fd)
            if not stat.S_ISREG(info.st_mode) or info.st_nlink != 1 or info.st_uid != os.geteuid():
                continue
            if info.st_gid != os.getegid():
                os.fchown(fd, -1, os.getegid())
            os.fchmod(fd, 0o660)
            # link는 경합 중에도 기존 목적지를 덮지 않는다. 열린 파일과 같을 때만 원본을 뗀다.
            try:
                os.link(file, target, follow_symlinks=False)
            except FileExistsError:
                continue
            if not os.path.samestat(info, target.lstat()):
                target.unlink()
                continue
        finally:
            os.close(fd)
        if os.path.samestat(info, file.lstat()):
            file.unlink()
PY
}

migrate_ops_spool() {
  id -u synk-ops >/dev/null 2>&1 || return 0
  AGENT=synk-ops migrate_agent_spool /var/lib/synk-ops "$ROOT/data/ledger-spool-ops"
}

migrate_argon_spool() {
  id -u synk-argon-ultra >/dev/null 2>&1 || return 0
  local home=/home/synk-argon-ultra
  [ -d "$home/SYNK_보안/원장스풀" ] || return 0
  AGENT=synk-argon-ultra migrate_agent_spool "$home" "$ROOT/data/ledger-spool-argon"
}

migrate_mail_spool() {
  AGENT="$MAIL" migrate_agent_spool "/var/lib/$MAIL" "$ROOT/data/ledger-spool-mail"
}

migrate_collect_spool() {
  id -u synk-collect >/dev/null 2>&1 || return 0
  AGENT=synk-collect migrate_agent_spool /var/lib/synk-collect "$ROOT/data/ledger-spool-collect"
}

# 폴더는 tmpfiles 한 장으로 정한다. 부모는 root 것으로 두어 한 서비스 사용자가 다른 사용자의 칸을 바꿔치지 못하게 한다.
# mail-sweep은 0750에 setgid를 더한 2750이다: 새 파일이 synk-auto-export 그룹을 물려받아야 PC가 읽는다.
ensure_dirs() {
  local p
  for p in "$ROOT" "$ROOT"/{repo,state,data,exports,work} "$ETC" "$SECRETS" "$OPT"; do
    [ -L "$p" ] && die "고리가 끼어 있다: $p (손대지 않고 멈춤)"
  done
  ensure_native_bin
  ensure_sovereign_dir
  cat > /etc/tmpfiles.d/synk-auto.conf.new <<EOF
# SYNK 자동화 서버(tools/자동화서버/서버준비.sh가 쓴다). 고치지 말고 설치.mjs --실행으로 다시 쓴다.
d $ROOT 0751 root $SHARED -
d $ROOT/bin 0755 root root -
d $ROOT/sovereign 0755 $SOVEREIGN_USER root -
d $ROOT/repo 2750 $BASE $SHARED -
d $ROOT/state 2770 root $SHARED -
d $ROOT/state/runs 2770 root $SHARED -
d $ROOT/state/mail 0700 $MAIL $MAIL -
d $ROOT/state/sns-comment-auto 0700 $BASE $BASE -
d $ROOT/data 0751 root $SHARED -
d $ROOT/data/tip-cache 2770 $BASE $SHARED -
d $ROOT/data/tip-sync-state 2770 $BASE $SHARED -
d $ROOT/data/design 0750 $BASE $BASE -
d $ROOT/data/rsi 0750 $AGENT $AGENT -
d $ROOT/data/rsi-snapshots 2750 $AGENT $SHARED -
d $ROOT/data/path-refresh 0750 $AGENT $AGENT -
d $ROOT/data/autonomy 0750 $BASE $BASE -
d $ROOT/data/frontier 0750 $BASE $BASE -
d $ROOT/data/ledger-spool 0750 $BASE $BASE -
d $ROOT/data/ledger-spool-agent 2770 $AGENT $SPOOL_GROUP -
d $ROOT/data/ledger-spool-agent/deferred 2770 $AGENT $SPOOL_GROUP -
d $ROOT/data/ledger-spool-agent/quarantine 2770 $AGENT $SPOOL_GROUP -
d $ROOT/data/ledger-spool-mail 2770 $MAIL $SPOOL_GROUP -
d $ROOT/data/ledger-spool-mail/deferred 2770 $MAIL $SPOOL_GROUP -
d $ROOT/data/ledger-spool-mail/quarantine 2770 $MAIL $SPOOL_GROUP -
d $ROOT/state/telemetry 0700 $BASE $BASE -
d $ROOT/state/telemetry/wal 0700 $BASE $BASE -
d $ROOT/exports/telemetry 2750 $BASE $EXPORT_GROUP -
d $ROOT/work 0700 $AGENT $AGENT -
d $ROOT/exports 0751 root $EXPORT_GROUP -
d $ROOT/exports/patches 2750 $AGENT $EXPORT_GROUP 60d
d $ROOT/exports/design 2750 $BASE $EXPORT_GROUP 60d
d $ROOT/exports/rsi 2750 $AGENT $EXPORT_GROUP -
d $ROOT/exports/mail-sweep 2750 $MAIL $EXPORT_GROUP 30d
d $ROOT/exports/qa 2750 $BASE $EXPORT_GROUP 60d
d $ROOT/exports/name-queue 2750 $BASE $EXPORT_GROUP 60d
d $ROOT/exports/autonomy 2750 $BASE $EXPORT_GROUP 60d
d $ROOT/exports/frontier 2750 $BASE $EXPORT_GROUP 60d
d $ETC 0750 root $SHARED -
d $SECRETS 0700 root root -
# 전원이 꺼져 남은 잠금은 켤 때 치운다.
r! $ROOT/state/*.lock
r! $ROOT/state/*.lock.reap
EOF
  if id -u synk-ops >/dev/null 2>&1; then
    cat >> /etc/tmpfiles.d/synk-auto.conf.new <<EOF
d $ROOT/data/ledger-spool-ops 2770 synk-ops $SPOOL_GROUP -
d $ROOT/data/ledger-spool-ops/deferred 2770 synk-ops $SPOOL_GROUP -
d $ROOT/data/ledger-spool-ops/quarantine 2770 synk-ops $SPOOL_GROUP -
EOF
  fi
  if id -u synk-argon-ultra >/dev/null 2>&1; then
    cat >> /etc/tmpfiles.d/synk-auto.conf.new <<EOF
d $ROOT/data/ledger-spool-argon 2770 synk-argon-ultra $SPOOL_GROUP -
d $ROOT/data/ledger-spool-argon/deferred 2770 synk-argon-ultra $SPOOL_GROUP -
d $ROOT/data/ledger-spool-argon/quarantine 2770 synk-argon-ultra $SPOOL_GROUP -
EOF
  fi
  if id -u synk-collect >/dev/null 2>&1; then
    cat >> /etc/tmpfiles.d/synk-auto.conf.new <<EOF
d $ROOT/data/ledger-spool-collect 2770 synk-collect $SPOOL_GROUP -
d $ROOT/data/ledger-spool-collect/deferred 2770 synk-collect $SPOOL_GROUP -
d $ROOT/data/ledger-spool-collect/quarantine 2770 synk-collect $SPOOL_GROUP -
EOF
  fi
  mv -f /etc/tmpfiles.d/synk-auto.conf.new /etc/tmpfiles.d/synk-auto.conf
  systemd-tmpfiles --create /etc/tmpfiles.d/synk-auto.conf
  migrate_agent_spool
  migrate_ops_spool
  migrate_argon_spool
  migrate_mail_spool
  migrate_collect_spool
  # 서비스 계정들이 함께 덧붙이는 기록. 먼저 만들어 두어 누가 처음 쓰든 막히지 않게 한다(CC4).
  [ -L "$ROOT/state/history.jsonl" ] && die "고리가 끼어 있다: $ROOT/state/history.jsonl"
  if [ ! -e "$ROOT/state/history.jsonl" ]; then install -o root -g "$SHARED" -m 0660 /dev/null "$ROOT/state/history.jsonl"; else chown -h "root:$SHARED" "$ROOT/state/history.jsonl"; chmod 0660 "$ROOT/state/history.jsonl"; fi
  if [ -d "$ROOT/repo/.git" ]; then
    chown -R -h "$BASE:$SHARED" "$ROOT/repo"
    chmod -R g-w,g+rX,o-rwx "$ROOT/repo"
    find "$ROOT/repo" -type d -exec chmod g+s {} +
  fi
  local n
  for n in "${CRED_NAMES[@]}"; do [ -e "$SECRETS/$n" ] && { chown root:root "$SECRETS/$n"; chmod 0600 "$SECRETS/$n"; }; done
  # 메일을 아직 연결하지 않아도 단위가 시작되어 NO_ACCOUNTS로 조용히 끝나게 빈 목록을 둔다.
  [ -s "$SECRETS/mail-accounts.json" ] || { printf '{"schema":"synk-auto-mail-accounts/v1","accounts":[]}\n' > "$SECRETS/mail-accounts.json"; chmod 0600 "$SECRETS/mail-accounts.json"; }
  # 원장 드레인 자격을 아직 올리지 않아도 LoadCredential=tier4-drain.json이 실패하지 않게 빈 객체를 둔다(작업은 NO_DRAIN_CREDENTIALS로 건너뛴다).
  [ -s "$SECRETS/tier4-drain.json" ] || { printf '{}\n' > "$SECRETS/tier4-drain.json"; chmod 0600 "$SECRETS/tier4-drain.json"; }
  local o; for o in off off.install; do [ -e "$ETC/$o" ] && { chown root:root "$ETC/$o"; chmod 0644 "$ETC/$o"; }; done
  # SNS 댓글 실제 게시 스위치(GC1 · CC4). root만 고칠 수 있게 둔다 — 서비스 사용자가 공개 답글을 켜지 못한다.
  [ -e "$ETC/sns-comment-mode" ] && { chown root:root "$ETC/sns-comment-mode"; chmod 0644 "$ETC/sns-comment-mode"; }
  install -d -o root -g root -m 0755 "$OPT" "$OPT/bin" "$OPT/releases"
  # 작업 사본과 리포의 도구가 위로 올라가며 npm 패키지를 찾는다.
  if [ -L "$ROOT/node_modules" ] || [ ! -e "$ROOT/node_modules" ]; then ln -sfn "$OPT/cli/node_modules" "$ROOT/node_modules"; fi
}

# 매일 도는 디스크 정리 스크립트(/usr/local/sbin/synk-auto-disk-gc, synk-disk-gc.timer가 부른다)의 글. 확인하지 못한 것은 지우지 않는다(fail-safe).
disk_gc_script() {
  cat <<'SYNK_DISK_GC'
#!/bin/bash
# SYNK 자동화 서버 디스크 정리(tools/자동화서버/서버준비.sh가 쓴다). 고치지 말고 설치.mjs --실행으로 다시 쓴다.
# 확인하지 못한 것은 지우지 않고 다음 날로 넘긴다. 이미지 · 볼륨과 다른 컨테이너는 건드리지 않는다.
set -uo pipefail
umask 022
export LANG=C.UTF-8
export PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin

RELEASES=/opt/synk/releases
CURRENT=/opt/synk/current
LIGHT=/opt/synk/ha-maintenance/light
AUTO=/srv/synk-auto
DAY=86400
TEST_MOUNT='^bind false /(candidate|parent) '"$RELEASES"'/[A-Za-z0-9]'
REPO_LOCKED=0
# 숨은 이름으로 옮겨 두고 아직 지우기 시작하지 않은 폴더(원래 자리 · 옮긴 자리). 이때 멈추면 cleanup_on_exit가 되돌린다.
STAGED_SRC=""
STAGED_DST=""
# 옮긴 폴더의 상태 원장(root 전용). 줄마다 「상태(checking|deleting) 바탕 이름 옮긴 자리」를 탭으로 적는다.
# 지난 실행이 남긴 임시 폴더는 디스크를 훑지 않고 여기 적힌 것만 다룬다(운영자가 만든 .gc-* 폴더는 건드리지 않는다).
GC_STATE_FILE="${SYNK_DISK_GC_STATE_FILE:-/var/lib/synk-auto-gc/staged.tsv}"

log() { logger -t synk-auto-disk-gc -- "$*" 2>/dev/null || true; }

# 설치(서버준비.sh)가 도는 중이거나 끝나지 않았으면 0. 설치 잠금은 물어보기만 하고 쥐고 있지 않는다.
install_busy() {
  [ ! -e /etc/synk-auto/off.install ] || return 0
  ! ( exec 8>/run/synk-auto-install.lock && flock -n 8 ) 2>/dev/null
}

# 배포 · 백업 · 복구가 돌면 0. 목록을 읽지 못해도 도는 것으로 본다.
ha_busy() {
  local units
  units=$(timeout 30 systemctl list-units --no-legend --plain --all --state=active,activating,deactivating,reloading 'synk-*.service' 2>/dev/null) || return 0
  grep -Eq '^[^ ]*(backup|restore|-dr(-|\.)|rearm|release|deploy|maintenance|disarm|light-swap|light-test)' <<< "$units"
}

# RFC3339 시각이 24시간 이상 지났나. 읽지 못하면 아니라고 본다.
day_old() {
  local ts
  [[ "$1" =~ ^[0-9]{4}-[0-9]{2}-[0-9]{2}T ]] || return 1
  ts=$(date -d "$1" +%s 2>/dev/null) || return 1
  [[ "$ts" =~ ^-?[0-9]+$ ]] || return 1
  [ $(( $(date +%s) - ts )) -ge "$DAY" ]
}

inspect() { timeout 60 docker inspect --type container --format "$@" 2>/dev/null; }

# 하루 넘게 남은 고아 시험 컨테이너인가. 무네트워크 · 포트 없음 · --test · 릴리스를 읽기 전용으로 /candidate · /parent에만 물린 것만 맞다고 본다.
# 0 이미 끝난 지 하루 넘은 것(지워도 됨) · 3 하루 넘게 도는 것(지우지 않고 알리기만) · 1 그 밖.
orphan_test() {
  local id=$1 info args mounts line candidate=0 image running created started finished network ports publish status
  info=$(inspect '{{.Config.Image}}|{{.State.Running}}|{{.Created}}|{{.State.StartedAt}}|{{.State.FinishedAt}}|{{.HostConfig.NetworkMode}}|{{len .HostConfig.PortBindings}}|{{.HostConfig.PublishAllPorts}}|{{.State.Status}}' "$id") || return 1
  IFS='|' read -r image running created started finished network ports publish status <<< "$info"
  case "$image" in synk-company-pulse:*) ;; *) return 1 ;; esac
  [ "$network" = none ] && [ "$ports" = 0 ] && [ "$publish" = false ] || return 1
  args=$(inspect '{{range .Args}}{{println .}}{{end}}{{range .Config.Cmd}}{{println .}}{{end}}' "$id") || return 1
  grep -qxF -e '--test' <<< "$args" || return 1
  mounts=$(inspect '{{range .Mounts}}{{println .Type .RW .Destination .Source}}{{end}}' "$id") || return 1
  while IFS= read -r line; do
    [ -n "$line" ] || continue
    [[ "$line" =~ $TEST_MOUNT ]] && [[ "$line" != *..* ]] || return 1
    case "$line" in 'bind false /candidate '*) candidate=1 ;; esac
  done <<< "$mounts"
  [ "$candidate" = 1 ] || return 1
  day_old "$created" || return 1
  # 도는 컨테이너는 절대 지우지 않는다. 하루 넘게 돌면 알리기만 한다.
  if [ "$running" = true ]; then day_old "$started" && return 3; return 1; fi
  [ "$running" = false ] || return 1
  case "$status" in exited|dead|created) ;; *) return 1 ;; esac
  # 끝난 시각이 0001년(한 번도 끝나지 않음)이거나 읽지 못하면 두고, 끝난 지 하루 넘은 것만 맞다고 본다.
  [[ "$finished" != 0001-* ]] && day_old "$finished"
}

clean_test_containers() {
  local ids id rc
  ids=$(timeout 60 docker ps -aq --no-trunc 2>/dev/null) || return 0
  for id in $ids; do
    rc=0
    orphan_test "$id" || rc=$?
    case "$rc" in
      0) ;;
      3) log "하루 넘게 도는 시험 컨테이너가 있어 지우지 않고 둠: ${id:0:12}"; continue ;;
      *) continue ;;
    esac
    if install_busy || ha_busy; then return 0; fi
    # -f 없이 지운다: 그 사이에 다시 돌기 시작했으면 docker가 거절한다.
    if timeout 120 docker rm "$id" >/dev/null 2>&1; then log "고아 시험 컨테이너 지움: ${id:0:12}"; fi
  done
}

# used_names <바탕 폴더> — 그 아래에서 쓰는 폴더 이름을 낸다: 컨테이너(멈춘 것도)가 물린 것과 /opt/synk의 고리(current 등)가 가리키는 것.
# 확인하지 못했거나, 바탕 폴더나 그 조상을 통째로 물렸거나, (릴리스를 볼 때) current 고리를 물린 컨테이너가 있으면 1.
used_names() {
  local base=$1 ids sources='' src real p l
  ids=$(timeout 60 docker ps -aq --no-trunc 2>/dev/null) || return 1
  if [ -n "$ids" ]; then
    # shellcheck disable=SC2086
    sources=$(inspect '{{range .Mounts}}{{println .Source}}{{end}}' $ids) || return 1
  fi
  # 컨테이너가 current(나 previous 같은 /opt/synk의 다른 고리)를 물렸으면 만들 때 가리키던 옛 릴리스를 계속 붙들고 있을 수 있는데,
  # 지금 고리로는 그것이 무엇인지 알 수 없다.
  if [ "$base" = "$RELEASES" ]; then
    while IFS= read -r src; do
      while [[ "$src" == */ ]]; do src=${src%/}; done
      [ -n "$src" ] || continue
      case "$src" in "$CURRENT"|"$CURRENT"/*) return 1 ;; esac
      for l in /opt/synk/*; do
        [ -L "$l" ] || continue
        case "$src" in "$l"|"$l"/*) return 1 ;; esac
      done
    done <<< "$sources"
  fi
  for l in /opt/synk/*; do
    [ -L "$l" ] || continue
    real=$(readlink -f -- "$l" 2>/dev/null) && [ -n "$real" ] || return 1
    sources+=$'\n'"$real"
  done
  while IFS= read -r src; do
    [ -n "$src" ] || continue
    real=$(readlink -f -- "$src" 2>/dev/null || true)
    for p in "$src" "${real:-$src}"; do
      while [[ "$p" == */ ]]; do p=${p%/}; done
      case "$base/" in "$p"/*) return 1 ;; esac
      case "$p" in "$base"/*) p=${p#"$base"/}; printf '%s\n' "${p%%/*}" ;; esac
    done
  done <<< "$sources"
  return 0
}

# 폴더 자체나 그 아래가 마운트 지점(5번째 칸)이거나, 폴더 · 그 아래 · 그 조상이 다른 곳으로 바인드 마운트된 원본이면 0.
# 4번째 칸은 그 파일시스템 안의 경로라, 폴더가 속한 마운트(가장 긴 접두어)로 장치 번호와 안쪽 경로를 먼저 구해 견준다(/opt가 별도 파티션이어도 맞게).
# 두 칸은 커널이 공백 · 탭 · 줄바꿈 · 역슬래시를 8진수(\040 · \011 · \012 · \134)로 적으므로 풀어서 견준다.
# 조상 바인드는 속한 마운트 자신(일반 / · /opt)을 빼고 본다. 읽지 못하거나 속한 마운트를 찾지 못해도 마운트로 본다(chmod · rm이 물린 원본을 건드리지 않게).
is_mountpoint() {
  local rc=0
  D="$1" awk '
    function unesc(s,   r, i, c, ch) {
      r = ""
      while ((i = index(s, "\\")) > 0) {
        c = substr(s, i + 1, 3)
        if (c == "040") ch = " "; else if (c == "011") ch = "\t"; else if (c == "012") ch = "\n"; else if (c == "134") ch = "\\"
        else { r = r substr(s, 1, i); s = substr(s, i + 1); continue }
        r = r substr(s, 1, i - 1) ch; s = substr(s, i + 4)
      }
      return r s
    }
    BEGIN { d = ENVIRON["D"] }
    {
      dev[NR] = $3; root[NR] = unesc($4); at[NR] = unesc($5)
      if (at[NR] == "/" || at[NR] == d || index(d, at[NR] "/") == 1) { if (length(at[NR]) >= len) { len = length(at[NR]); own = NR } }
    }
    END {
      if (!own) exit 0
      rel = (root[own] == "/" ? "" : root[own]) (at[own] == "/" ? d : substr(d, len + 1))
      if (rel == "") rel = "/"
      sub_rel = (rel == "/" ? "/" : rel "/")
      for (i = 1; i <= NR; i++) {
        if (at[i] == d || index(at[i], d "/") == 1) exit 0
        if (dev[i] != dev[own]) continue
        if (root[i] == rel || index(root[i], sub_rel) == 1) exit 0
        if (i != own && (root[i] == "/" || index(rel, root[i] "/") == 1)) exit 0
      }
      exit 1
    }' /proc/self/mountinfo 2>/dev/null || rc=$?
  [ "$rc" != 1 ]
}

# linked_to <폴더> — /opt/synk의 고리(current 등)가 그 폴더나 그 아래를 가리키면 0.
linked_to() {
  local l real
  for l in /opt/synk/*; do
    [ -L "$l" ] || continue
    real=$(readlink -f -- "$l" 2>/dev/null) || continue
    case "$real/" in "$1"/*) return 0 ;; esac
  done
  return 1
}

# can_remove <바탕 폴더> <후보> — 지우기 바로 전에 모두 다시 본다. 0 지워도 됨 · 1 이 폴더만 건너뜀 · 2 여기서 멈춤.
can_remove() {
  local base=$1 d=$2 names
  if install_busy || ha_busy || [ -L "$base" ]; then return 2; fi
  names=$(used_names "$base") || return 2
  if grep -qxF -- "${d##*/}" <<< "$names"; then return 1; fi
  [ -d "$d" ] && [ ! -L "$d" ] || return 1
  if is_mountpoint "$d"; then return 1; fi
  return 0
}

# still_free <바탕 폴더> <원래 자리> <옮긴 자리> — 이름을 바꾼 직후 한 번 더 본다. 0 지워도 됨 · 1 건너뜀 · 2 멈춤.
still_free() {
  local base=$1 d=$2 staged=$3 names
  if install_busy || ha_busy; then return 2; fi
  names=$(used_names "$base") || return 2
  if grep -qxF -e "${d##*/}" -e "${staged##*/}" <<< "$names"; then return 1; fi
  if is_mountpoint "$staged" || is_mountpoint "$d"; then return 1; fi
  return 0
}

# staged_in_use <옮긴 자리> — 옮긴 자리 자체를 고리 · 마운트 · 컨테이너가 쓰면 0, 아무도 안 쓰면 1, 확인하지 못하면 2.
# 쓰는 곳이 있으면 되돌리지 않는다(되돌리면 current가 끊기고 컨테이너의 바인드 원본이 사라진다).
staged_in_use() {
  local staged=$1 ids srcs=''
  if linked_to "$staged" || is_mountpoint "$staged"; then return 0; fi
  ids=$(timeout 60 docker ps -aq --no-trunc 2>/dev/null) || return 2
  if [ -n "$ids" ]; then
    # shellcheck disable=SC2086
    srcs=$(inspect '{{range .Mounts}}{{println .Source}}{{end}}' $ids) || return 2
  fi
  if grep -qF -- "${staged##*/}" <<< "$srcs"; then return 0; fi
  return 1
}

# state_set <옮긴 자리> [<상태> <바탕> <이름>] — 원장에서 그 자리의 줄을 바꾸거나(상태를 주면) 지운다. 임시 파일에 쓴 뒤 mv로 바꿔 끼운다.
state_set() {
  local staged=$1 parent=${GC_STATE_FILE%/*} tmp
  if [ -L "$parent" ] || [ -L "$GC_STATE_FILE" ]; then return 1; fi
  (umask 077; mkdir -p -- "$parent") 2>/dev/null && chmod 0700 -- "$parent" 2>/dev/null || return 1
  tmp=$(mktemp "$GC_STATE_FILE.XXXXXXXX" 2>/dev/null) || return 1
  if { [ ! -e "$GC_STATE_FILE" ] || awk -F '\t' -v s="$staged" '$4 != s' "$GC_STATE_FILE"; } > "$tmp" \
    && { [ $# -lt 4 ] || printf '%s\t%s\t%s\t%s\n' "$2" "$3" "$4" "$staged" >> "$tmp"; } \
    && mv -f -- "$tmp" "$GC_STATE_FILE" 2>/dev/null; then return 0; fi
  rm -f -- "$tmp"
  return 1
}

# unstage <원래 자리> <옮긴 자리> — 다시 확인에서 걸린 폴더를 정리한다. 0 끝남 · 1 확인 · 되돌리기를 못 해 원장에 남김.
# 옮긴 자리를 쓰는 곳이 있으면 그대로 두고, 아니면 원래 자리가 비어 있을 때만 되돌린다(새로 생긴 원래 자리를 덮지 않는다).
# 원장 줄은 원래 자리로 되돌렸을 때만 뺀다 — 제자리에 남긴 옮긴 폴더는 다음 회차의 prune_leftovers가 쓰는 곳이 없어진 뒤 회수한다(GA10).
unstage() {
  local d=$1 staged=$2 rc=0
  staged_in_use "$staged" || rc=$?
  case "$rc" in
    0) log "쓰는 곳이 옮긴 자리를 가리켜 그대로 두고 원장에 남김: $staged" ;;
    1)
      if [ -e "$d" ] || [ -L "$d" ]; then log "원래 자리가 다시 생겨 덮지 않고 원장에 남김: $staged"
      elif mv -T -- "$staged" "$d" 2>/dev/null; then log "다시 확인에서 걸려 되돌림: $d"; state_set "$staged" || true
      else log "옮긴 폴더를 되돌리지 못함: $staged"; return 1; fi ;;
    *) log "옮긴 자리를 쓰는지 확인하지 못해 그대로 둠: $staged"; return 1 ;;
  esac
}

# remove_staged <옮긴 자리> <원래 자리> — 원장을 deleting으로 바꾼 뒤에만 지우고, 다 지웠으면 원장에서 뺀다.
remove_staged() {
  chmod -R u+w -- "$1" 2>/dev/null || true
  if rm -rf --one-file-system -- "$1" 2>/dev/null; then state_set "$1" || true; log "옛 폴더 지움: $2"; fi
}

# prune_leftovers <바탕 폴더> — 지난 실행이 강제로 끊겨(SIGKILL 등) 원장에 남은 폴더를 되돌리거나 마저 지운다. 0 이어 감 · 2 여기서 멈춤.
# 옮긴 이름뿐 아니라 원래 이름도 쓰는 곳이 없어야 지운다(옮기기 전에 물린 컨테이너와 고리는 원래 이름을 가리킨다).
prune_leftovers() {
  local dir=$1 entries kind base name left rc
  if [ -L "$dir" ]; then return 2; fi
  [ -e "$GC_STATE_FILE" ] || return 0
  entries=$(awk -F '\t' -v d="$dir" 'NF == 4 && $2 == d' "$GC_STATE_FILE" 2>/dev/null) || return 2
  while IFS=$'\t' read -r kind base name left; do
    [ -n "$left" ] || continue
    # 원장 꼴이 아니거나 폴더가 이미 없으면 디스크는 건드리지 않고 줄만 뺀다
    if ! [[ "$kind" =~ ^(checking|deleting)$ && "$name" =~ ^[A-Za-z0-9][A-Za-z0-9._-]*$ && "$left" == "$dir/.gc-removing-${name}-"* && "${left#"$dir/.gc-removing-${name}-"}" =~ ^[0-9]+$ ]] || [ ! -d "$left" ] || [ -L "$left" ]; then
      state_set "$left" || return 2
      continue
    fi
    rc=0
    still_free "$dir" "$dir/$name" "$left" || rc=$?
    if [ "$rc" != 0 ]; then
      if [ "$kind" = checking ]; then unstage "$dir/$name" "$left" || true
      elif staged_in_use "$left"; then log "쓰는 곳이 지우던 폴더를 가리켜 그대로 두고 원장에 남김: $left"; fi
      if [ "$rc" = 1 ]; then continue; fi
      return 2
    fi
    if [ "$kind" = checking ] && ! state_set "$left" deleting "$dir" "$name"; then return 2; fi
    remove_staged "$left" "$dir/$name"
  done <<< "$entries"
  return 0
}

# prune_dirs <폴더> <남길 수> — 지난번에 남은 임시 폴더를 먼저 치우고, 최신 것부터 남기고 나머지 폴더만 지운다(고리 · 숨은 폴더는 세지 않는다).
# 지울 폴더는 원장에 적은 뒤 숨은 이름(.gc-removing-<이름>-<pid>)으로 한 번만 옮겨 새 작업이 원래 자리를 찾지 못하게 하고,
# 다시 확인하고 나서 원장을 deleting으로 바꾼 뒤에야 chmod · rm 한다.
prune_dirs() {
  local dir=$1 keep=$2 list n=0 d name rc staged
  if ! prune_leftovers "$dir"; then log "작업이 돌거나 쓰는 폴더를 확인하지 못해 멈춤: $dir"; return 0; fi
  list=$(find "$dir" -mindepth 1 -maxdepth 1 -type d ! -name '.*' -printf '%T@\t%f\n' 2>/dev/null | sort -t $'\t' -k1,1nr | cut -f2-) || return 0
  while IFS= read -r name; do
    [ -n "$name" ] || continue
    n=$((n + 1))
    [ "$n" -gt "$keep" ] || continue
    [[ "$name" =~ ^[A-Za-z0-9][A-Za-z0-9._-]*$ ]] || continue
    d="$dir/$name"
    rc=0
    can_remove "$dir" "$d" || rc=$?
    case "$rc" in
      0) ;;
      1) continue ;;
      *) log "작업이 돌거나 쓰는 폴더를 확인하지 못해 멈춤: $dir"; return 0 ;;
    esac
    staged="$dir/.gc-removing-${name}-$$"
    if [ -e "$staged" ] || [ -L "$staged" ]; then continue; fi
    if ! state_set "$staged" checking "$dir" "$name"; then log "상태 원장을 쓰지 못해 멈춤: $GC_STATE_FILE"; return 0; fi
    STAGED_SRC="$d" STAGED_DST="$staged"
    if ! mv -T -- "$d" "$staged" 2>/dev/null; then STAGED_SRC="" STAGED_DST=""; state_set "$staged" || true; continue; fi
    rc=0
    still_free "$dir" "$d" "$staged" || rc=$?
    if [ "$rc" = 0 ] && ! state_set "$staged" deleting "$dir" "$name"; then rc=2; fi
    if [ "$rc" != 0 ]; then
      unstage "$d" "$staged" || rc=2
      STAGED_SRC="" STAGED_DST=""
      if [ "$rc" = 1 ]; then continue; fi
      log "작업이 돌거나 쓰는 폴더를 확인하지 못해 멈춤: $dir"; return 0
    fi
    # 여기부터는 되돌리지 않는다(반쯤 지운 폴더를 원래 이름으로 되살리지 않게). 끊기면 다음 실행의 prune_leftovers가 원장을 보고 마저 지운다.
    STAGED_SRC="" STAGED_DST=""
    remove_staged "$staged" "$d"
  done <<< "$list"
}

clean_releases() {
  if ha_busy; then log "배포 · 백업 작업이 돌아 릴리스 정리를 건너뜀"; return 0; fi
  if [ -L /opt/synk ]; then return 0; fi
  clean_test_containers
  if [ ! -L /opt/synk/releases ] && [ -d "$RELEASES" ]; then prune_dirs "$RELEASES" 5; fi
}

clean_light() {
  if ha_busy; then log "배포 · 백업 작업이 돌아 작업 폴더 정리를 건너뜀"; return 0; fi
  if [ -L /opt/synk ] || [ -L /opt/synk/ha-maintenance ]; then return 0; fi
  if [ ! -L /opt/synk/ha-maintenance/light ] && [ -d "$LIGHT" ]; then prune_dirs "$LIGHT" 10; fi
}

# cache_mounted <캐시> <마운트 원본들> — 컨테이너가 캐시 자체 · 그 조상(/ · /root …) · 그 아래를 물렸으면 0.
cache_mounted() {
  local p=$1 src q
  while IFS= read -r src; do
    [ -n "$src" ] || continue
    for q in "$src" "$(readlink -f -- "$src" 2>/dev/null)"; do
      [ -n "$q" ] || continue
      while [[ "$q" == */ ]]; do q=${q%/}; done
      [ -n "$q" ] || return 0
      case "$p/" in "$q"/*) return 0 ;; esac
      case "$q" in "$p"/*) return 0 ;; esac
    done
  done <<< "$2"
  return 1
}

clean_caches() {
  journalctl --vacuum-size=150M >/dev/null 2>&1 || true
  apt-get clean -qq >/dev/null 2>&1 || true
  local p ids srcs=''
  # 컨테이너가 캐시나 그 조상 · 아래를 물렸으면 지우지 않는다. 확인하지 못하면 캐시 정리를 통째로 건너뛴다(fail-closed).
  command -v docker >/dev/null 2>&1 || { log "docker를 찾지 못해 캐시 정리를 건너뜀"; return 0; }
  ids=$(timeout 60 docker ps -aq --no-trunc 2>/dev/null) || { log "컨테이너를 확인하지 못해 캐시 정리를 건너뜀"; return 0; }
  if [ -n "$ids" ]; then
    # shellcheck disable=SC2086
    srcs=$(inspect '{{range .Mounts}}{{println .Source}}{{end}}' $ids) || { log "컨테이너를 확인하지 못해 캐시 정리를 건너뜀"; return 0; }
  fi
  for p in /root/.npm/_cacache /root/.cache/pip; do
    # /root · 윗 폴더 · 캐시 자체가 고리이거나, 다른 곳과 바인드로 이어져 있으면 그 너머를 지우게 되므로 둔다.
    [ ! -L "${p%/*/*}" ] && [ ! -L "${p%/*}" ] && [ ! -L "$p" ] && [ -d "$p" ] && ! is_mountpoint "$p" || continue
    if cache_mounted "$p" "$srcs"; then log "컨테이너가 물린 캐시라 그대로 둠: $p"; continue; fi
    rm -rf --one-file-system -- "$p"
  done
}

as_auto() { runuser -u synk-auto -g synk-auto-shared -- env HOME=/var/lib/synk-auto GIT_TERMINAL_PROMPT=0 "$@"; }

# 단위들이 쓰는 repo.lock(lib/공통.mjs 잠그기)과 같은 잠금을 잡는다. 정리하는 동안 시작한 단위는 fetch하지 않고 지금 사본을 쓴다.
# 상태 폴더는 서비스 사용자가 쓰는 곳이라 root가 아니라 synk-auto로 만들고 지운다.
repo_lock() {
  as_auto sh -c 'umask 027; t=$(mktemp "$1/.repo.lock.XXXXXXXX") || exit 1
    printf "{\"pid\":%s,\"at\":\"%s\",\"token\":\"disk-gc:%s\"}" "$2" "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$2" > "$t" && chmod 0640 "$t" && ln "$t" "$1/repo.lock"; r=$?
    rm -f -- "$t"; exit "$r"' sh "$AUTO/state" "$$" 2>/dev/null || return 1
  REPO_LOCKED=1
}
repo_unlock() {
  [ "$REPO_LOCKED" = 1 ] || return 0
  REPO_LOCKED=0
  as_auto sh -c 'if grep -qF "\"disk-gc:$2\"" "$1/repo.lock"; then rm -f -- "$1/repo.lock"; fi' sh "$AUTO/state" "$$" 2>/dev/null || true
}

# 끝날 때(멈춤 신호 포함) 확인을 마치지 못한 폴더를 원래 이름으로 되돌리고(쓰는 곳이 없고 원래 자리가 비었을 때만) 리포 잠금을 푼다.
# 되돌리지 못한 것은 원장에 남아 다음 실행이 다룬다.
cleanup_on_exit() {
  if [ -n "$STAGED_DST" ] && [ -d "$STAGED_DST" ] && [ ! -L "$STAGED_DST" ]; then unstage "$STAGED_SRC" "$STAGED_DST" || true; fi
  repo_unlock
}

# 설치도 단위도 돌지 않고 작업 사본도 없을 때만 0(작업 사본은 리포의 object를 빌려 쓴다).
repo_idle() {
  local units left
  if install_busy; then return 1; fi
  units=$(timeout 30 systemctl list-units --no-legend --plain --all --state=active,activating,deactivating,reloading 'synk-auto-*.service' 2>/dev/null) || return 1
  [ -z "$units" ] || return 1
  [ -d "$AUTO/work" ] && [ ! -L "$AUTO/work" ] || return 1
  left=$(ls -A "$AUTO/work" 2>/dev/null) || return 1
  [ -z "$left" ]
}

clean_repo() {
  local repo="$AUTO/repo" kb packs
  [ ! -L "$repo" ] && [ -d "$repo/.git/objects" ] && [ ! -L "$repo/.git" ] || return 0
  kb=$(du -sk "$repo/.git/objects" 2>/dev/null | cut -f1)
  packs=$(find "$repo/.git/objects/pack" -maxdepth 1 -name '*.pack' 2>/dev/null | wc -l)
  [[ "$kb" =~ ^[0-9]+$ ]] || return 0
  [ "$kb" -gt 2097152 ] || [ "$packs" -gt 30 ] || return 0
  repo_idle || { log "자동화 작업이 돌거나 작업 사본이 있어 git 정리를 건너뜀"; return 0; }
  repo_lock || { log "리포를 다른 실행이 써서 git 정리를 건너뜀"; return 0; }
  # 잠그는 사이에 시작한 작업이 없는지 다시 본다. 이 뒤에 시작하는 설치는 먼저 이 정리를 멈춘다(서버준비.sh stop_disk_gc).
  if repo_idle; then
    if as_auto git -c "safe.directory=$repo" -C "$repo" reflog expire --expire=now --all \
      && as_auto timeout 5400 git -c "safe.directory=$repo" -C "$repo" gc --prune=now -q; then log "git 정리 끝(앞 크기 ${kb}KiB · pack ${packs}개)"
    else log "git 정리 실패"; fi
    as_auto chmod -R g-w,g+rX,o-rwx "$repo/.git" || true
  fi
  repo_unlock
}

main() {
  local step
  exec 9>/run/synk-auto-disk-gc.lock || return 0
  flock -n 9 || { log "다른 디스크 정리가 돌고 있어 건너뜀"; return 0; }
  trap cleanup_on_exit EXIT
  trap 'exit 1' HUP INT TERM
  for step in clean_releases clean_light clean_caches clean_repo; do
    if install_busy; then log "설치가 돌고 있어 건너뜀: $step"; continue; fi
    "$step"
  done
  return 0
}

main
SYNK_DISK_GC
}

# 단위 이름에 synk-auto- 접두어를 쓰지 않는다: 목록.json · remove_stale_units · 타이머 켜기/끄기가 다루는 단위가 아니다.
disk_gc_service() {
  cat <<'EOF'
# SYNK 자동화 서버 디스크 정리(tools/자동화서버/서버준비.sh가 쓴다).
[Unit]
Description=SYNK disk cleanup
ConditionPathExists=!/etc/synk-auto/off.install

[Service]
Type=oneshot
ExecStart=/usr/local/sbin/synk-auto-disk-gc
TimeoutStartSec=3h
TimeoutStopSec=30s
KillMode=control-group
Nice=10
IOSchedulingClass=idle
EOF
}

disk_gc_timer() {
  cat <<'EOF'
# SYNK 자동화 서버 디스크 정리(tools/자동화서버/서버준비.sh가 쓴다).
[Unit]
Description=SYNK disk cleanup (daily)

[Timer]
OnCalendar=*-*-* 04:15:00 Asia/Seoul
Persistent=true
Unit=synk-disk-gc.service

[Install]
WantedBy=timers.target
EOF
}

# put_root_file <자리> <권한> — 표준 입력을 원자적으로 쓴다. 바뀌었으면 0, 같으면 10(권한은 늘 맞춘다), 실패하면 1.
put_root_file() {
  local dest=$1 mode=$2 t
  t=$(mktemp "$(dirname "$dest")/.$(basename "$dest").XXXXXXXX") || die "임시 파일을 만들지 못했다: $dest"
  cat > "$t" && chown root:root "$t" && chmod "$mode" "$t" || { rm -f -- "$t"; die "쓰지 못했다: $dest"; }
  if [ -f "$dest" ] && [ ! -L "$dest" ] && cmp -s "$t" "$dest"; then
    rm -f -- "$t"
    chown root:root "$dest" && chmod "$mode" "$dest" || die "권한을 맞추지 못했다: $dest"
    return 10
  fi
  mv -fT "$t" "$dest" || { rm -f -- "$t"; die "쓰지 못했다: $dest"; }
}

# 디스크가 다시 차지 않게 한다: 저널 상한과 매일 도는 정리 타이머.
ensure_disk_gc() {
  local rc=0 conf=/etc/systemd/journald.conf.d/synk-auto.conf bak=''
  install -d -o root -g root -m 0755 /etc/systemd/journald.conf.d /usr/local/sbin
  [ ! -L "$conf" ] || die "고리가 끼어 있다: $conf"
  # 적용에 실패하면 되돌릴 수 있게 기존 설정(일반 파일만)을 먼저 떠 둔다.
  if [ -f "$conf" ]; then
    bak=$(mktemp "$(dirname "$conf")/.synk-auto.conf.bak.XXXXXXXX") || die "저널 설정을 백업하지 못했다"
    cp -p -- "$conf" "$bak" || { rm -f -- "$bak"; die "저널 설정을 백업하지 못했다"; }
  fi
  printf '[Journal]\nSystemMaxUse=150M\nMaxRetentionSec=14day\n' | put_root_file "$conf" 0644 || rc=$?
  case "$rc" in
    # 적용하지 못하면 원래 설정으로 되돌리고(없었으면 새 파일만 걷고) 멈춘다.
    0) if ! systemctl reload-or-restart systemd-journald; then
         if [ -n "$bak" ]; then
           mv -fT -- "$bak" "$conf" || { rm -f -- "$conf"; die "저널 상한을 적용하지 못했고 원래 설정도 되돌리지 못했다(원래 설정은 $bak 에 남겼다)"; }
         else
           rm -f -- "$conf"
         fi
         die "저널 상한을 적용하지 못했다(systemd-journald)"
       fi ;;
    # 내용이 같아도 다시 적용한다: 앞 설치가 파일만 쓰고 적용하기 전에 끊겼을 수 있다.
    10) if ! systemctl reload-or-restart systemd-journald; then
          [ -z "$bak" ] || rm -f -- "$bak"
          die "저널 상한을 적용하지 못했다(systemd-journald)"
        fi ;;
    *) [ -z "$bak" ] || rm -f -- "$bak"; die "저널 상한을 쓰지 못했다" ;;
  esac
  [ -z "$bak" ] || rm -f -- "$bak"
  disk_gc_script | put_root_file /usr/local/sbin/synk-auto-disk-gc 0755 || [ $? = 10 ] || die "디스크 정리 스크립트를 쓰지 못했다"
  disk_gc_service | put_root_file /etc/systemd/system/synk-disk-gc.service 0644 || [ $? = 10 ] || die "디스크 정리 단위를 쓰지 못했다"
  disk_gc_timer | put_root_file /etc/systemd/system/synk-disk-gc.timer 0644 || [ $? = 10 ] || die "디스크 정리 타이머를 쓰지 못했다"
  systemctl daemon-reload && systemctl enable --now synk-disk-gc.timer || die "디스크 정리 타이머를 켜지 못했다"
  rm -f -- /etc/cron.daily/synk-auto-disk-gc
  say "디스크 정리 준비(저널 150M · 매일 04:15)"
}

# 도는 디스크 정리를 멈춘다. 설치 잠금을 쥔 뒤에 부르므로 새로 시작하는 정리는 스스로 건너뛴다 — git gc와 설치의 fetch가 겹치지 않는다.
stop_disk_gc() {
  systemctl stop synk-disk-gc.service 2>/dev/null || true
  ( exec 8>/run/synk-auto-disk-gc.lock && flock -w 30 8 ) || die "DISK_GC_RUNNING: 디스크 정리가 멈추지 않았다(아무것도 바꾸지 않았다)"
}

mark_off() {
  getent group "$SHARED" >/dev/null || groupadd --system "$SHARED"
  install -d -o root -g "$SHARED" -m 0750 "$ETC"
  local f; for f in "$@"; do : > "$ETC/$f"; chown root:root "$ETC/$f"; chmod 0644 "$ETC/$f"; done
}

ensure_swap() {
  local size=0
  if ! swapon --show=NAME --noheadings 2>/dev/null | grep -qx '/swapfile'; then
    [ -L /swapfile ] && die "고리가 끼어 있다: /swapfile"
    [ ! -e /swapfile ] || [ -f /swapfile ] || die "파일이 아니다: /swapfile"
    [ ! -e /swapfile ] || size=$(stat -c %s /swapfile)
    # 앞 설치가 만들다 끊긴 파일(작거나 스왑 표시가 없음)이면 다시 만든다(GE10).
    if [ "$size" -lt 4294967296 ] || [ "$(blkid -p -s TYPE -o value /swapfile 2>/dev/null || true)" != swap ]; then
      [ "$size" -ge 4294967296 ] || fallocate -l 4G /swapfile || die "스왑 파일을 만들지 못했다"
      chmod 0600 /swapfile
      mkswap /swapfile >/dev/null || die "스왑을 초기화하지 못했다"
    fi
    chown root:root /swapfile
    chmod 0600 /swapfile
    /usr/sbin/swapon /swapfile || die "스왑을 켜지 못했다"
  fi
  grep -q '^/swapfile ' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
}

# Node 24: 이미 쓸 수 있으면 둔다. 없으면 nodejs.org 꾸러미를 공식 SHA-256과 대조해 푼다.
ensure_node() {
  if ! "$OPT/bin/node" --version 2>/dev/null | grep -q "^$NODE_MAJOR\."; then
    local d f want got dir
    d=$(mktemp -d /root/.synk-auto-node.XXXXXXXX)
    curl -fsSL --max-time 60 "https://nodejs.org/dist/latest-$NODE_MAJOR.x/SHASUMS256.txt" -o "$d/sums"
    f=$(awk '/linux-x64\.tar\.xz$/{print $2}' "$d/sums"); want=$(awk '/linux-x64\.tar\.xz$/{print $1}' "$d/sums")
    [[ "$f" =~ ^node-v24\.[0-9.]+-linux-x64\.tar\.xz$ && "$want" =~ ^[0-9a-f]{64}$ ]] || die "Node 목록 꼴이 틀리다"
    curl -fsSL --max-time 300 "https://nodejs.org/dist/latest-$NODE_MAJOR.x/$f" -o "$d/$f"
    got=$(sha256sum < "$d/$f" | cut -d' ' -f1)
    [ "$got" = "$want" ] || die "Node sha256이 다르다"
    dir=$(printf '%s' "$f" | sed -E 's/-linux-x64\.tar\.xz$//')
    rm -rf -- "$OPT/$dir.tmp"; install -d -m 0755 "$OPT/$dir.tmp"
    tar -xJf "$d/$f" -C "$OPT/$dir.tmp" --strip-components=1 --no-same-owner
    rm -rf -- "$OPT/$dir"; mv "$OPT/$dir.tmp" "$OPT/$dir"; rm -rf -- "$d"
    install -d -o root -g root -m 0755 "$OPT/bin"
    local b; for b in node npm npx; do ln -sfn "$OPT/$dir/bin/$b" "$OPT/bin/$b"; done
  fi
  say "node=$("$OPT/bin/node" --version)"
}

ensure_packages() {
  local need=() c
  for c in git ffmpeg curl xz bwrap; do command -v "$c" >/dev/null || { c=${c/xz/xz-utils}; need+=("${c/bwrap/bubblewrap}"); }; done
  python3 -c 'import venv, ensurepip' 2>/dev/null || need+=(python3-venv)
  [ ${#need[@]} = 0 ] || { apt-get update -qq; DEBIAN_FRONTEND=noninteractive apt-get install -y -qq "${need[@]}" fonts-noto-cjk >/dev/null; }
  # 다른 사용자가 synk-auto의 리포를 읽기만 하는 것을 git이 막지 않게 한다.
  git config --system --get-all safe.directory 2>/dev/null | grep -qx "$ROOT/repo" || git config --system --add safe.directory "$ROOT/repo"
}

# 처음 설치할 때는 init_repo 전이라 저장소의 package.json이 아직 없다. 버전 일치는 자동화서버 시험에서 대조한다.
acorn_ready() {
  node -e '
    const parser = require(process.argv[1]);
    if (parser.version !== process.argv[2]) process.exit(1);
    parser.parse("const mod = import(name)", { ecmaVersion: "latest", sourceType: "module" });
  ' "$OPT/cli/node_modules/acorn" "$1" >/dev/null 2>&1
}

ensure_acorn() {
  local version=8.15.0 target="$OPT/cli/node_modules/acorn" backup=""
  acorn_ready "$version" && return 0
  # 버전만 같고 dist가 손상된 경우 npm이 최신으로 판정한다. 해당 모듈만 빼 두고 실패하면 되돌린다.
  if [ -e "$target" ] || [ -L "$target" ]; then
    backup=$(mktemp -d "$OPT/cli/.acorn.XXXXXXXX") || die "acorn 임시 보관 실패"
    mv -T -- "$target" "$backup/old" || die "acorn 분리 실패"
  fi
  if "$@" install --ignore-scripts --save-exact "acorn@$version" >/dev/null && acorn_ready "$version"; then
    if [ -n "$backup" ]; then rm -rf -- "$backup"; fi
    return 0
  fi
  if [ -n "$backup" ]; then
    if [ -e "$target" ] || [ -L "$target" ]; then mv -T -- "$target" "$backup/failed" || die "acorn 실패본 분리 실패"; fi
    mv -T -- "$backup/old" "$target" || die "기존 acorn 복구 실패: $backup"
    rm -rf -- "$backup"
  fi
  die "acorn $version 설치 또는 모듈 분석 실패"
}

# npm 도구(Claude CLI · Playwright · parse5 · esbuild · acorn)와 파이썬 venv(yt-dlp · whisper). 이미 있으면 건너뛴다. 빠진 채로는 설치를 끝내지 않는다.
ensure_tools() {
  local npm=("$OPT/bin/npm" --prefix "$OPT/cli" --no-fund --no-audit --loglevel=error)
  export PATH="$OPT/bin:$PATH"
  install -d -m 0755 "$OPT/cli" "$OPT/playwright"
  [ -s "$OPT/cli/package.json" ] || echo '{"private":true}' > "$OPT/cli/package.json"
  local want=() n
  for n in @anthropic-ai/claude-code playwright parse5 esbuild; do [ -d "$OPT/cli/node_modules/$n" ] || want+=("$n"); done
  [ ${#want[@]} = 0 ] || "${npm[@]}" install "${want[@]}" >/dev/null
  ensure_acorn "${npm[@]}"
  ln -sfn "$OPT/cli/node_modules/.bin/claude" "$OPT/bin/claude"
  "$OPT/bin/claude" --version >/dev/null || die "Claude CLI가 돌지 않는다"
  if ! ls -d "$OPT"/playwright/chromium* >/dev/null 2>&1; then
    PLAYWRIGHT_BROWSERS_PATH="$OPT/playwright" "$OPT/cli/node_modules/.bin/playwright" install --with-deps chromium >/dev/null
  fi
  [ -L "$OPT/venv" ] && die "고리가 끼어 있다: $OPT/venv"
  [ -x "$OPT/venv/bin/python" ] || python3 -m venv "$OPT/venv"
  if ! "$OPT/venv/bin/yt-dlp" --version >/dev/null 2>&1 || ! [ -x "$OPT/venv/bin/whisper-ctranslate2" ]; then
    timeout 900 "$OPT/venv/bin/pip" install -q --disable-pip-version-check 'yt-dlp[default,curl-cffi]' whisper-ctranslate2 >/dev/null
  fi
  "$OPT/venv/bin/yt-dlp" --version >/dev/null || die "yt-dlp가 돌지 않는다"
  [ -x "$OPT/venv/bin/whisper-ctranslate2" ] || die "whisper-ctranslate2가 없다"
  chmod -R go-w "$OPT/cli" "$OPT/venv" "$OPT/playwright"
  say "claude=$("$OPT/bin/claude" --version | head -1) yt-dlp=$("$OPT/venv/bin/yt-dlp" --version)"
}

# 앱 교체 전에는 기존 앱의 핀도 살아 있어야 한다. 읽을 수 없으면 정리를 미룬다.
prune_native() {
  local installed=$1 pins="$OPT/app/tools/cortex-native/pins.json" active="" name
  if [ -f "$pins" ]; then
    active=$("$OPT/bin/node" -e '
      const pin = JSON.parse(require("node:fs").readFileSync(process.argv[1], "utf8")).binaries["linux-x64"];
      if (pin === null) process.exit(0);
      if (!/^[0-9a-f]{64}$/.test(pin?.sha256)) process.exit(1);
      process.stdout.write("synk-cortex-" + pin.sha256.slice(0, 12));
    ' "$pins") || { say "현재 앱의 핀을 읽지 못해 이전 실행 파일을 보존한다"; return 0; }
  fi
  find "$ROOT/bin" -maxdepth 1 -type f -regextype posix-extended -regex '.*/synk-cortex-[0-9a-f]{12}' -printf '%T@ %f\n' |
    sort -rn | tail -n +4 | while read -r _ name; do
      [ "$name" = "$active" ] || [ "$name" = "$installed" ] || rm -f -- "$ROOT/bin/$name" "$ROOT/bin/$name.refs"
    done
}

# PC에서 검증한 실행 파일만 받는다. 복사 중 원본이 바뀌어도 최종 파일은 검증된 바이트다.
install_native() (
  local src=${1:-} sha=${2:-} size=${3:-} stage="" name
  local refs_src="" refs_sha=${5:-} refs_size=${6:-}
  [[ "$src" =~ ^/tmp/synk-auto-native-[0-9a-f]{24}\.bin$ ]] || die "실행 파일 자리 꼴이 틀리다"
  trap 'rm -f -- "$src"
    if [ -n "$refs_src" ]; then rm -f -- "$refs_src"; fi
    if [ -n "$stage" ]; then rm -f -- "$stage/$name" "$stage/$name.refs"; rmdir -- "$stage"; fi' EXIT
  if [ "$#" = 6 ]; then
    [[ "$4" =~ ^/tmp/synk-auto-native-[0-9a-f]{24}\.refs$ ]] || die "색인 파일 자리 꼴이 틀리다"
    refs_src=$4
    [[ "$refs_sha" =~ ^[0-9a-f]{64}$ && "$refs_size" =~ ^[1-9][0-9]{0,15}$ ]] || die "색인 파일 핀이 틀리다"
    [[ -f "$refs_src" && ! -L "$refs_src" ]] || die "일반 색인 파일이 필요하다"
    [ "$(stat -c %s -- "$refs_src")" = "$refs_size" ] || die "색인 파일 크기가 다르다"
    [ "$(sha256sum < "$refs_src" | cut -d' ' -f1)" = "$refs_sha" ] || die "색인 파일 sha256이 다르다"
  elif [ "$#" != 3 ]; then
    die "실행 파일과 선택 색인의 인자 수가 틀리다"
  fi
  [[ "$sha" =~ ^[0-9a-f]{64}$ && "$size" =~ ^[1-9][0-9]{0,15}$ ]] || die "실행 파일 핀이 틀리다"
  [[ -f "$src" && ! -L "$src" ]] || die "일반 실행 파일이 필요하다"
  [ "$(stat -c %s -- "$src")" = "$size" ] || die "실행 파일 크기가 다르다"
  [ "$(sha256sum < "$src" | cut -d' ' -f1)" = "$sha" ] || die "실행 파일 sha256이 다르다"
  ensure_native_bin
  name="synk-cortex-${sha:0:12}"
  stage=$(mktemp -d "$ROOT/bin/.native.XXXXXXXX")
  install -o root -g root -m 0755 -- "$src" "$stage/$name"
  [ "$(head -c 4 -- "$stage/$name")" = $'\x7fELF' ] || die "ELF 파일이 아니다"
  [ "$(stat -c %s -- "$stage/$name")" = "$size" ] || die "복사한 실행 파일 크기가 다르다"
  [ "$(sha256sum < "$stage/$name" | cut -d' ' -f1)" = "$sha" ] || die "복사한 실행 파일 sha256이 다르다"
  if [ -n "$refs_src" ]; then
    install -o root -g root -m 0644 -- "$refs_src" "$stage/$name.refs"
    [ "$(stat -c %s -- "$stage/$name.refs")" = "$refs_size" ] || die "복사한 색인 파일 크기가 다르다"
    [ "$(sha256sum < "$stage/$name.refs" | cut -d' ' -f1)" = "$refs_sha" ] || die "복사한 색인 파일 sha256이 다르다"
  fi
  "$stage/$name" --version >/dev/null || die "네이티브 실행 파일의 버전을 확인하지 못했습니다"
  if [ -n "$refs_src" ]; then mv -fT -- "$stage/$name.refs" "$ROOT/bin/$name.refs"; fi
  mv -fT -- "$stage/$name" "$ROOT/bin/$name"
  prune_native "$name"
  say "native=$ROOT/bin/$name"
)

# 이미 풀어 둔 판도 다시 켤 때는 현재 서버에 남아 있는 실행 파일을 확인한다.
verify_app_native() {
  local pins="$1/tools/cortex-native/pins.json" pin sha size file
  [[ ! -L "$pins" ]] || return 1
  [ -e "$pins" ] || return 0
  [ -f "$pins" ] || return 1
  pin=$("$OPT/bin/node" -e '
    const pins = JSON.parse(require("node:fs").readFileSync(process.argv[1], "utf8"));
    const pin = pins.binaries["linux-x64"];
    if (pin === null) process.exit(0);
    if (pins.schema !== "synk-cortex-native-pins/v1" || pins.protocolVersion !== 1 ||
        typeof pin?.sha256 !== "string" || !/^[0-9a-f]{64}$/.test(pin.sha256) ||
        !Number.isSafeInteger(pin.size) || pin.size < 4) process.exit(1);
    process.stdout.write(pin.sha256 + " " + pin.size);
  ' "$pins") || return 1
  [ -n "$pin" ] || return 0
  read -r sha size <<< "$pin"
  file="$ROOT/bin/synk-cortex-${sha:0:12}"
  [[ -f "$file" && ! -L "$file" && -x "$file" ]] &&
    [ "$(stat -c %s -- "$file")" = "$size" ] &&
    [ "$(sha256sum < "$file" | cut -d' ' -f1)" = "$sha" ] &&
    "$file" --version >/dev/null
}

# 코드: PC가 올린 묶음의 sha256을 대조하고 판 폴더에 풀어 app 고리를 바꾼다.
install_app() {
  local bundle=$1 want=$2 commit=${3:-}
  [ -s "$bundle" ] || die "묶음이 없다: $bundle"
  local got; got=$(sha256sum < "$bundle" | cut -d' ' -f1)
  [ "$got" = "$want" ] || die "묶음 sha256이 다르다"
  local id=${want:0:16} dest="$OPT/releases/${want:0:16}"
  if [ ! -d "$dest" ]; then
    rm -rf -- "$dest.tmp"
    install -d -o root -g root -m 0755 "$dest.tmp"
    "$OPT/bin/node" --input-type=module -e '
      import fs from "node:fs"; import path from "node:path"; import crypto from "node:crypto";
      const [bundle, dest, commit] = process.argv.slice(1);
      const j = JSON.parse(fs.readFileSync(bundle, "utf8"));
      if (j.schema !== "synk-auto-bundle/v1" || !Array.isArray(j.files) || !j.files.length) throw Error("BUNDLE_SHAPE");
      if (commit && j.commit !== commit) throw Error("BUNDLE_COMMIT " + j.commit);
      for (const f of j.files) {
        const decision = ["tools/판단예산발급.mjs", "packages/motif/src/gate.mjs", "packages/motif/src/constants.mjs"].includes(f.path);
        if (typeof f.path !== "string" || f.path === "tools/lib/tier4-read.mjs" || f.path.split("/").some((x) => x === ".." || x === "" || x === ".") || !decision && !/^tools\/(?:(?:자동화서버|lib)\/|(?:원장드레인|원장스크럽검증|결정론리허설|고유엔진주간증류|고유엔진증류팩)\.mjs$|cortex-native\/pins\.json$)/.test(f.path)) throw Error("BAD_PATH " + f.path);
        const buf = Buffer.from(f.b64, "base64");
        if (crypto.createHash("sha256").update(buf).digest("hex") !== f.sha256) throw Error("FILE_SHA " + f.path);
        const out = path.join(dest, f.path);
        if (!out.startsWith(dest + path.sep)) throw Error("ESCAPE " + f.path);
        fs.mkdirSync(path.dirname(out), { recursive: true, mode: 0o755 });
        fs.writeFileSync(out, buf, { mode: 0o644 });
      }
      fs.writeFileSync(path.join(dest, "MANIFEST.json"), JSON.stringify({ schema: j.schema, builtAt: j.builtAt, commit: j.commit || null, files: j.files.map((f) => ({ path: f.path, sha256: f.sha256 })) }, null, 1));
    ' "$bundle" "$dest.tmp" "$commit"
    chown -R root:root "$dest.tmp"
    mv "$dest.tmp" "$dest"
  fi
  verify_app_native "$dest" || die "pins.json의 linux-x64 네이티브 바이너리가 서버에 없습니다(--네이티브 먼저 또는 함께 지정)"
  ln -sfn "$dest" "$OPT/app.new" && mv -Tf "$OPT/app.new" "$OPT/app"
  rm -f "$bundle"
  ls -1dt "$OPT"/releases/*/ 2>/dev/null | tail -n +4 | while read -r old; do
    [ "$(readlink -f "$OPT/app")" = "$(readlink -f "$old")" ] || rm -rf -- "$old"
  done
  say "app=$id"
}

remove_stale_units() {
  local src=$1 f name removed=0
  for f in "$UNITS"/synk-auto-*.service "$UNITS"/synk-auto-*.timer "$UNITS"/synk-auto-*.path; do
    [ -e "$f" ] || continue
    name=$(basename "$f")
    [ -e "$src/$name" ] && continue
    systemctl disable --now "$name" 2>/dev/null || true
    rm -f -- "$f"; removed=$((removed + 1)); say "옛 단위 지움: $name"
  done
  [ "$removed" = 0 ] || systemctl daemon-reload
}

install_units() {
  local src="$OPT/app/tools/자동화서버/systemd" f name all=()
  local nt=${NEW_TIMERS:-/run/synk-auto-new-timers}
  [ -d "$src" ] || die "단위 원본이 없다: $src"
  remove_stale_units "$src"
  for f in "$src"/*.service "$src"/*.timer "$src"/*.path "$src"/*.slice; do
    [ -e "$f" ] || continue
    name=$(basename "$f")
    # 새로 들어오는 타이머 · 경로(일시정지를 풀어 되살아난 것 포함)는 적어 두었다가 resume_install이 켠다 — 안 그러면 꺼진 채 남는다(2차 GB3).
    case "$name" in
      *.timer|*.path)
        if [ ! -e "$UNITS/$name" ] && ! grep -qxF -- "$name" "$nt" 2>/dev/null; then printf '%s\n' "$name" >> "$nt"; fi ;;
    esac
    install -o root -g root -m 0644 "$f" "$UNITS/$name"
    case "$name" in *.slice) ;; *) all+=("$name") ;; esac
  done
  systemctl daemon-reload
  local verify rc=0
  verify=$(systemd-analyze verify "${all[@]}" 2>&1) || rc=$?
  printf '%s\n' "$verify" | grep -v '^\s*$' | head -20 || true
  [ "$rc" = 0 ] || die "단위 검증이 실패했다(systemd-analyze verify 끝 코드 $rc)"
  say "units installed (${#all[@]})"
}

# PC가 올린 코드 커밋이 서버 리포 origin/master에 들어 있는지 본다. 없으면 멈춘다(ignore-remote면 경고 뒤 잇는다).
check_commit() {
  local commit=$1 ignore=$2 depth found=1
  shift 2; local G=("$@")
  [[ "$commit" =~ ^[0-9a-f]{40}$ ]] || die "커밋 꼴이 틀리다: $commit"
  for depth in 0 50 1000; do
    [ "$depth" = 0 ] || "${G[@]}" fetch -q --deepen="$depth" origin master 2>/dev/null || true
    if "${G[@]}" cat-file -e "$commit^{commit}" 2>/dev/null && "${G[@]}" merge-base --is-ancestor "$commit" HEAD 2>/dev/null; then found=0; break; fi
  done
  if [ "$found" != 0 ]; then
    if [ "$ignore" = ignore-remote ]; then say "경고 REPO_BEHIND_LOCAL: origin/master에 PC 커밋 ${commit:0:12}이 없다(--원격무시로 잇는다)"
    else die "REPO_BEHIND_LOCAL: 먼저 origin/master에 push한 뒤 --실행하세요(PC 커밋 ${commit:0:12}이 서버 리포에 없다)"; fi
  else say "repo는 PC 커밋 ${commit:0:12}을 품는다"; fi
}

# 설치를 시작하기 전에(타이머를 멈추기 전에) PC 커밋이 origin/master에 있는지 본다(GC4 · CC3). 서버의 얕은 리포는 빌리지 않는다(CE3: 빌리면 조상 커밋이 오지 않는다).
verify_remote_commit() {
  local commit=$1 ignore=${2:-} d step found=1
  [ "$ignore" != ignore-remote ] && [ -n "$commit" ] || return 0
  [[ "$commit" =~ ^[0-9a-f]{40}$ ]] || die "커밋 꼴이 틀리다: $commit"
  # 새 서버에는 git이 아직 없다. 멈출 운영도 없으므로 넘기고, 리포를 받은 뒤 check_commit이 다시 본다.
  command -v git >/dev/null || { say "git이 없어 커밋 확인을 리포를 받은 뒤로 미룬다"; return 0; }
  d=$(mktemp -d /tmp/synk-auto-verify.XXXXXXXX)
  VERIFY_DIR=$d
  local G=(env GIT_TERMINAL_PROMPT=0 GIT_NO_LAZY_FETCH=1 git -C "$d")
  git init -q "$d"
  "${G[@]}" remote add origin "$REPO_URL"
  for step in --depth=1 --deepen=50 --deepen=1000; do
    "${G[@]}" fetch -q --filter=blob:none "$step" origin master 2>/dev/null || { rm -rf -- "$d"; die "REMOTE_UNREADABLE: origin/master를 읽지 못했다(아무것도 바꾸지 않았다)"; }
    if "${G[@]}" cat-file -e "$commit^{commit}" 2>/dev/null && "${G[@]}" merge-base --is-ancestor "$commit" FETCH_HEAD 2>/dev/null; then found=0; break; fi
  done
  rm -rf -- "$d"
  [ "$found" = 0 ] || die "REPO_BEHIND_LOCAL: 먼저 origin/master에 push한 뒤 --실행하세요(PC 커밋 ${commit:0:12}이 없다. 아무것도 바꾸지 않았다)"
  say "origin/master는 PC 커밋 ${commit:0:12}을 품는다"
}

# 설치로 멈춰 있고 작업 사본이 없을 때, 불어난 리포를 줄인다(gc.auto 0과 --deepen이 pack을 쌓는다). 실패해도 설치는 잇는다.
gc_repo_if_big() {
  local repo=$1 kb packs left
  shift
  [ -e "$ETC/off.install" ] && [ -d "$ROOT/work" ] && [ ! -L "$ROOT/work" ] || return 0
  left=$(ls -A "$ROOT/work" 2>/dev/null) || return 0
  [ -z "$left" ] || return 0
  kb=$(du -sk "$repo/.git/objects" 2>/dev/null | cut -f1) || return 0
  packs=$(find "$repo/.git/objects/pack" -maxdepth 1 -name '*.pack' 2>/dev/null | wc -l) || return 0
  [[ "$kb" =~ ^[0-9]+$ ]] || return 0
  [ "$kb" -gt 2097152 ] || [ "$packs" -gt 20 ] || return 0
  say "리포 정리(objects ${kb}KiB · pack ${packs}개)"
  { "$@" reflog expire --expire=now --all && "$@" gc --prune=now -q; } || say "주의: 리포 정리가 실패했다(설치는 잇는다)"
}

# 얇은 리포: 공개 HTTPS 주소에서 synk-auto로만 받는다(깃허브 열쇠를 올리지 않는다). 무늬는 app의 공통.mjs(SPARSE) 한 곳에서 읽는다.
init_repo() {
  local repo="$ROOT/repo" patterns commit=${1:-} ignore=${2:-}
  patterns=$("$OPT/bin/node" --input-type=module -e "const m = await import('$OPT/app/tools/자동화서버/lib/공통.mjs'); console.log(m.SPARSE.join('\n'))")
  [ -n "$patterns" ] || die "sparse 무늬를 읽지 못했다"
  local G=(runuser -u "$BASE" -g "$SHARED" -- env HOME="/var/lib/$BASE" GIT_TERMINAL_PROMPT=0 git -c "safe.directory=$repo" -C "$repo")
  if [ ! -d "$repo/.git" ]; then
    [ -z "$(ls -A "$repo" 2>/dev/null)" ] || die "repo 폴더가 비어 있지 않은데 git 사본이 아니다: $repo"
    "${G[@]}" init -q
    "${G[@]}" remote add origin "$REPO_URL"
  fi
  "${G[@]}" remote set-url origin "$REPO_URL"
  "${G[@]}" config --unset core.sharedRepository 2>/dev/null || true
  "${G[@]}" config core.sparseCheckout true
  "${G[@]}" config core.sparseCheckoutCone false
  "${G[@]}" config core.autocrlf false
  "${G[@]}" config gc.auto 0
  printf '%s\n' "$patterns" | runuser -u "$BASE" -g "$SHARED" -- sh -c 'umask 027 && cat > "$1"' sh "$repo/.git/info/sparse-checkout"
  "${G[@]}" config --unset remote.origin.promisor 2>/dev/null || true
  "${G[@]}" config --unset remote.origin.partialclonefilter 2>/dev/null || true
  "${G[@]}" fetch -q --depth 1 origin master
  "${G[@]}" -c advice.detachedHead=false checkout -q -B master origin/master
  "${G[@]}" reset -q --hard origin/master
  [ -z "$commit" ] || check_commit "$commit" "$ignore" "${G[@]}"
  gc_repo_if_big "$repo" "${G[@]}"
  # 쓰기는 synk-auto만: Claude가 도는 사용자가 이 코드를 고쳐 다른 사용자로 실행되게 하지 못한다.
  chmod -R g-w,g+rX,o-rwx "$repo"
  chmod 2750 "$repo"
  find "$repo" -type d -exec chmod g+s {} +
  say "repo=$("${G[@]}" rev-parse --short=12 HEAD) files=$("${G[@]}" ls-files | wc -l) size=$(du -sh "$repo" | cut -f1)"
}

# 자격 넣기: PC가 이 글 앞에 SYNK_CREDS_B64 한 줄로 실어 보낸다. 모든 항목을 먼저 검사하고, 하나라도 틀리면 한 파일도 쓰지 않는다.
CREDS_JS='
import fs from "node:fs"; import path from "node:path"; import crypto from "node:crypto";
const [etc] = process.argv.slice(1);
const metaFile = path.join(etc, "secrets", ".creds-meta.json");
const secrets = path.join(etc, "secrets");
const F = fs.constants;
const fail = (m) => { console.error("CREDS_INVALID " + m); process.exit(3); };
let j; try { j = JSON.parse(fs.readFileSync(0, "utf8")); } catch { fail("NOT_JSON"); }
if (!j || typeof j !== "object" || Array.isArray(j) || j.schema !== "synk-auto-creds/v1" || !j.etc || typeof j.etc !== "object" || Array.isArray(j.etc)) fail("SHAPE");
if (!Number.isSafeInteger(j.issuedAt) || j.issuedAt <= 0 || j.issuedAt > Date.now() + 86400000) fail("ISSUED_AT");
const str = (v) => typeof v === "string" && v.length > 0;
const SHAPES = {
  "workspace.json": (v) => str(v.email) && str(v.password),
  "telegram.env": null,
  "tip-ledger.json": (v) => str(v.url) && /^https:\/\//.test(v.url) && str(v.token),
  "tip-ledger-status.json": (v) => str(v.token),
  "rsi-upload-token.json": (v) => str(v.token),
  "claude-keys.json": (v) => v.schema === "synk-claude-keys-bundle/v1" && v.list && Array.isArray(v.list["키"]) && v.list["키"].length > 0 && v.list["한도키"] === undefined && v.list["키"].every((k) => k && k["한도USD"] == null) && v.keys && typeof v.keys === "object" && !Array.isArray(v.keys)
    && v.list["키"].every((k) => { const n = k["키파일"], b = typeof n === "string" && Object.hasOwn(v.keys, n) ? v.keys[n] : null; return str(b) && /^[A-Za-z0-9+\/]+={0,2}$/.test(b) && /^\s*sk-ant-\S+\s*$/.test(Buffer.from(b, "base64").toString("utf8").replace(/^\uFEFF/, "")); }),
  "tier4-drain.json": (v) => str(v.url) && /^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(v.url) && str(v.serviceRoleKey) && !/\s/.test(v.serviceRoleKey),
  "mail-accounts.json": (v) => v.schema === "synk-auto-mail-accounts/v1" && Array.isArray(v.accounts) && v.accounts.every((a) => a && str(a.email) && str(a.refreshToken)) && (!v.accounts.length || (v.client && str(v.client.id))),
};
const plan = [];
for (const [name, b64] of Object.entries(j.etc)) {
  if (!Object.hasOwn(SHAPES, name)) fail("NAME " + name);
  if (typeof b64 !== "string" || !/^[A-Za-z0-9+\/]+={0,2}$/.test(b64)) fail("B64 " + name);
  const buf = Buffer.from(b64, "base64");
  if (!buf.length || buf.length > 1024 * 1024) fail("SIZE " + name);
  let t; try { t = new TextDecoder("utf-8", { fatal: true }).decode(buf); } catch { fail("UTF8 " + name); }
  if (SHAPES[name]) { let v; try { v = JSON.parse(t); } catch { fail("JSON " + name); } if (!v || typeof v !== "object" || !SHAPES[name](v)) fail("SHAPE " + name); }
  else if (!/^(?:TELEGRAM_(?:BOT_TOKEN|ALLOWED_USERS)=[^\r\n]*\n)+$/.test(t)) fail("SHAPE " + name);
  plan.push({ name, buf });
}
if (!plan.length) fail("EMPTY");
const seed = [];
if (j.designSeed !== undefined) {
  const s = j.designSeed;
  if (!s || typeof s !== "object" || s.keep !== true || !Array.isArray(s.files) || s.files.length > 400) fail("SEED_SHAPE");
  let total = 0;
  for (const f of s.files) {
    if (!f || !/^\d{4}-\d{2}-\d{2}$/.test(f.date) || !/^(판|모음|실측|답_sol|답_carbon)\.json$/.test(f.name) || typeof f.b64 !== "string" || !/^[A-Za-z0-9+\/]+={0,2}$/.test(f.b64)) fail("SEED_FILE");
    const buf = Buffer.from(f.b64, "base64");
    total += buf.length;
    if (!buf.length || buf.length > 1024 * 1024 || total > 4 * 1024 * 1024) fail("SEED_SIZE");
    try { JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(buf)); } catch { fail("SEED_JSON"); }
    seed.push({ date: f.date, name: f.name, b64: f.b64 });
  }
}
for (const d of [etc, secrets]) { const st = fs.lstatSync(d); if (st.isSymbolicLink() || !st.isDirectory()) fail("DIR_NOT_SAFE"); }
// 늦게 도착한 옛 묶음이 새 묶음을 되돌리지 못하게 한다(GE8).
let prev = null;
try { prev = JSON.parse(fs.readFileSync(metaFile, "utf8")); } catch (e) { if (e.code !== "ENOENT") fail("META"); }
if (prev && (!Number.isSafeInteger(prev.issuedAt) || j.issuedAt < prev.issuedAt)) { console.error("STALE_CREDS"); process.exit(4); }
const put = (dest, data) => {
  const tmp = path.join(secrets, "." + path.basename(dest) + "." + crypto.randomBytes(6).toString("hex") + ".tmp");
  const fd = fs.openSync(tmp, F.O_WRONLY | F.O_CREAT | F.O_EXCL | (F.O_NOFOLLOW || 0), 0o600);
  try {
    try { fs.writeFileSync(fd, data); fs.fchmodSync(fd, 0o600); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
    fs.renameSync(tmp, dest);
  } finally { fs.rmSync(tmp, { force: true }); }
};
for (const it of plan) {
  put(path.join(secrets, it.name), it.buf);
  console.log(it.name + " " + it.buf.length + "바이트");
}
put(metaFile, JSON.stringify({ issuedAt: j.issuedAt }) + "\n");
// 디자인 자료만(비밀값 없음) 다음 단계로 넘긴다. 다음 단계는 synk-auto로 돈다.
if (seed.length) fs.writeFileSync(3, JSON.stringify(seed));
'

# 디자인 자료 심기: 남의 폴더에 root로 쓰지 않도록 synk-auto로 돈다. 서버에 없는 파일만 둔다(GD4).
SEED_JS='
import fs from "node:fs"; import path from "node:path"; import crypto from "node:crypto";
const [root] = process.argv.slice(1);
const t = fs.readFileSync(0, "utf8");
let n = 0;
for (const f of t ? JSON.parse(t) : []) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(f.date) || !/^(판|모음|실측|답_sol|답_carbon)\.json$/.test(f.name)) throw Error("SEED_FILE");
  const dir = path.join(root, f.date), dest = path.join(dir, f.name);
  fs.mkdirSync(dir, { recursive: true, mode: 0o750 });
  const tmp = path.join(dir, "." + crypto.randomBytes(6).toString("hex") + ".tmp");
  try {
    fs.writeFileSync(tmp, Buffer.from(f.b64, "base64"), { flag: "wx", mode: 0o640 });
    fs.chmodSync(tmp, 0o640);
    try { fs.linkSync(tmp, dest); n += 1; } catch (e) { if (e.code !== "EEXIST") throw e; }
  } finally { fs.rmSync(tmp, { force: true }); }
}
console.log("디자인 자료 " + n + "개 심음(있던 것은 그대로)");
'

install_creds() {
  local b64=${SYNK_CREDS_B64:-}
  unset SYNK_CREDS_B64
  case "$b64" in ''|*[!A-Za-z0-9+/=]*) die "자격 묶음이 오지 않았다" ;; esac
  getent group "$SHARED" >/dev/null || die "먼저 --실행으로 사용자와 폴더를 만드세요"
  install -d -o root -g "$SHARED" -m 0750 "$ETC"
  install -d -o root -g root -m 0700 "$SECRETS"
  local rc=0 seed
  seed=$(mktemp /root/.synk-auto-seed.XXXXXXXX)
  printf '%s' "$b64" | base64 -d | "$OPT/bin/node" --input-type=module -e "$CREDS_JS" "$ETC" 3>"$seed" || rc=$?
  unset b64
  if [ "$rc" = 0 ] && [ -s "$seed" ]; then
    if [ -d "$ROOT/data/design" ]; then runuser -u "$BASE" -g "$BASE" -- "$OPT/bin/node" --input-type=module -e "$SEED_JS" "$ROOT/data/design" < "$seed" || rc=5
    else rc=5; fi
  fi
  rm -f -- "$seed"
  [ "$rc" = 0 ] || die "자격을 넣지 못했다(끝 코드 $rc — 3이면 검사에서 걸려, 4면 더 새 묶음이 이미 있어 아무 파일도 쓰지 않았다. 5면 자격은 넣었고 디자인 자료만 심지 못했다)"
}

host_key() { say "HOSTKEY=$(cut -d' ' -f1,2 /etc/ssh/ssh_host_ed25519_key.pub)"; }

# 도는 서비스가 모두 끝날 때까지 본다. → 0 끝남 · 1 시한 넘김
wait_services() {
  local limit=${1:-600} waited=0 busy
  while :; do
    busy=$(systemctl list-units --no-legend --plain --all --state=activating,active,deactivating,reloading 'synk-auto-*.service') || die "SYSTEMCTL_LIST_FAILED: 도는 작업을 확인하지 못해 설치를 멈췄다"
    busy=$(printf '%s\n' "$busy" | awk '{print $1}' | tr '\n' ' ')
    busy=${busy% }; busy=${busy# }
    [ -z "$busy" ] && return 0
    if [ "$waited" -ge "$limit" ]; then say "아직 도는 단위: $busy"; return 1; fi
    [ $((waited % 30)) = 0 ] && say "도는 작업이 끝나기를 기다림(${waited}초): $busy"
    sleep 2; waited=$((waited + 2))
  done
}

# off.install은 설치가 끝까지 되어야 지운다. 설치 전에 꺼져 있었으면 was-off를 적어 두고 끝난 뒤에도 꺼진 채 둔다.
pause_install() {
  if [ ! -e "$ETC/off.install" ]; then
    local was_off=0
    [ -e "$ETC/off" ] && was_off=1
    mark_off off.install
    if [ "$was_off" = 1 ]; then echo was-off > "$ETC/off.install"; fi
  fi
  mark_off off
  local t; t=$(timers); if [ -n "$t" ]; then systemctl stop $t 2>/dev/null || true; fi
  wait_services "${SYNK_AUTO_PAUSE_WAIT:-600}" || die "도는 작업이 600초 안에 끝나지 않아 설치를 멈췄다(off.install은 그대로 — 작업이 끝난 뒤 --실행을 다시 하면 이어서 켠다)"
  say "멈춤(설치 중)"
}

resume_install() {
  local nt=${NEW_TIMERS:-/run/synk-auto-new-timers}
  if [ -e "$ETC/off.install" ] && grep -qx 'was-off' "$ETC/off.install" 2>/dev/null; then
    rm -f "$ETC/off.install" "$nt"
    say "꺼진 채 둠($ETC/off — 설치 전에 꺼져 있었다, 새 타이머도 --켜기 때 함께 켠다)"
  elif [ -e "$ETC/off.install" ]; then
    rm -f "$ETC/off" "$ETC/off.install"
    local u n started=() fresh=() enabled=()
    if [ -s "$nt" ]; then
      while IFS= read -r n; do [ -n "$n" ] && fresh+=("$n"); done < "$nt"
    fi
    for u in $(timers); do
      local new=0
      for n in "${fresh[@]+"${fresh[@]}"}"; do if [ "$n" = "$u" ]; then new=1; fi; done
      if [ "$new" = 1 ]; then
        # 이번에 새로 깔린(일시정지를 풀어 되살아난) 타이머 — 켜진 서버이므로 함께 켠다(2차 GB3).
        started+=("$u")
        if systemctl enable --now "$u"; then enabled+=("$u"); continue; fi
      else
        systemctl is-enabled --quiet "$u" 2>/dev/null || continue
        started+=("$u")
        systemctl start "$u" && continue
      fi
      # 일부만 켜진 채 두지 않는다(GE11). 이번에 enable한 새 타이머는 disable로 되돌린다(목록은 남겨 다음 --실행이 다시 켠다).
      systemctl stop "${started[@]}" 2>/dev/null || true
      if [ ${#enabled[@]} -gt 0 ]; then systemctl disable "${enabled[@]}" 2>/dev/null || true; fi
      mark_off off off.install
      die "다시 켜지 못했다: $u (켠 것도 다시 멈췄다 — 고친 뒤 --실행을 다시 하세요)"
    done
    rm -f "$nt"
    say "다시 켬(설치 전에 켜 둔 타이머${enabled[0]+ · 새로 켬: ${enabled[*]}})"
  elif [ -e "$ETC/off" ]; then rm -f "$nt"; say "꺼진 채 둠($ETC/off)"; fi
}

enable_all() {
  local missing=() n
  for n in "${CRED_NAMES[@]}"; do [ -s "$SECRETS/$n" ] || missing+=("$n"); done
  [ ${#missing[@]} = 0 ] || say "주의: 자격이 없다(그 단위는 시작에 실패한다): ${missing[*]} — --자격올리기 먼저"
  [ -e "$ETC/off.install" ] && die "앞 설치가 끝나지 않았다($ETC/off.install) — --실행을 끝까지 마친 뒤 켜세요"
  rm -f "$ETC/off"
  local t; t=$(timers)
  [ -n "$t" ] || die "켤 타이머가 없다(--실행 먼저)"
  systemctl enable --now $t
  say "켜짐"
}

disable_all() {
  mark_off off
  local t; t=$(timers)
  if [ -n "$t" ]; then systemctl disable --now $t 2>/dev/null || true; fi
  systemctl stop 'synk-auto-*.service' 2>/dev/null || true
  say "꺼짐($ETC/off)"
}

# 상태 파일의 lastRunAt(없으면 빈 글).
last_run_at() { sed -n 's/^.*"lastRunAt": *"\([^"]*\)".*$/\1/p' "$1" 2>/dev/null | head -1 || true; }

run_now() {
  local name=${1:-} limit=${2:-3600} unitname=${3:-}
  [[ "$name" =~ ^[a-z][a-z0-9-]{1,40}$ ]] || die "단위 이름 꼴이 틀리다"
  [[ "$limit" =~ ^[0-9]{2,5}$ ]] || die "시한 꼴이 틀리다"
  # 목록.json의 unit이 synk-auto-<id>와 다른 단위(sns-comment-auto → synk-auto-sns-comment)는 설치.mjs가 셋째 인자로 넘긴다
  [ -z "$unitname" ] || [[ "$unitname" =~ ^synk-auto-[a-z0-9-]{1,40}$ ]] || die "단위 파일 이름 꼴이 틀리다"
  local unit="${unitname:-synk-auto-$name}.service" o
  [ -e "$UNITS/$unit" ] || die "없는 단위: $unit"
  # 꺼져 있으면 systemd가 조건만 보고 0으로 끝난다. 돌았다고 오해하지 않게 먼저 알린다.
  for o in off off.install; do [ -e "$ETC/$o" ] && die "꺼져 있다($ETC/$o) — --켜기 뒤에 다시 하세요"; done
  local rc=0 since before after p file="$ROOT/state/runs/$name.json" ran_before ran_after journal fresh=0
  ran_before=$(last_run_at "$file")
  since=$(date -u '+%Y-%m-%d %H:%M:%S UTC')
  before=$(systemctl show "$unit" -p InvocationID --value 2>/dev/null || true)
  timeout "$limit" systemctl start "$unit" || rc=$?
  after=$(systemctl show "$unit" -p InvocationID --value 2>/dev/null || true)
  declare -A got=()
  for p in Result ExecMainStatus ExecMainPID ConditionResult; do got[$p]=$(systemctl show "$unit" -p "$p" --value 2>/dev/null || true); done
  say "== $unit (start 끝 코드 $rc · Result=${got[Result]} · ExecMainStatus=${got[ExecMainStatus]} · ConditionResult=${got[ConditionResult]})"
  journal=$(journalctl -u "$unit" --since "$since" --no-pager -o cat 2>/dev/null || true)
  ran_after=$(last_run_at "$file")
  say "== 이번 실행 기록 20줄"
  printf '%s\n' "$journal" | tail -20
  # 조건에 걸려 생략돼도 systemctl start는 0이다(GC5). 새 systemd는 「was skipped because of」로 적는다.
  if grep -Eq 'Condition check resulted in .* being skipped|was skipped because of an unmet condition' <<< "$journal"; then say "ERROR 실제로 돌지 않았다(시작 조건에 걸렸다)"; return 1; fi
  [ "$rc" = 0 ] || return "$rc"
  # 타이머가 꺼져 있으면 끝난 단위가 메모리에서 바로 내려가 실행 번호가 사라진다. 그때는 저널과 상태 파일로 확인한다(GE9 · CE4).
  if [ -n "$after" ] && [ "$after" != "$before" ]; then
    if [ "${got[Result]}" != success ] || [ "${got[ExecMainStatus]}" != 0 ]; then say "ERROR 실행이 실패로 끝났다"; return 1; fi
    fresh=1
  fi
  if grep -Eq 'Finished .*\.service|Deactivated successfully' <<< "$journal"; then fresh=1; fi
  if [ -n "$ran_after" ] && [ "$ran_after" != "$ran_before" ]; then fresh=1; fi
  [ "$fresh" = 1 ] || { say "ERROR 실제로 돌지 않았다(이번 실행의 자취가 없다)"; return 1; }
  return 0
}

status_all() {
  local u n f
  say "== 사용자"
  for u in "$BASE" "$AGENT" "$MAIL" "$SOVEREIGN_USER" "$PULL_USER"; do printf '%s: %s\n' "$u" "$(id "$u" 2>/dev/null || echo 없음)"; done
  printf '%s: %s\n' "$EXPORT_GROUP" "$(getent group "$EXPORT_GROUP" | cut -d: -f3,4 || echo 없음)"
  if [ -s "$PULL_HOME/.ssh/authorized_keys" ]; then say "받기 열쇠: 있음 $(stat -c '%a %U:%G' "$PULL_HOME/.ssh/authorized_keys")"; else say "받기 열쇠: 없음(--받기열쇠)"; fi
  say "== 폴더"
  stat -c '%A %U:%G %n' "$ROOT" "$ROOT"/* "$ROOT"/state/mail "$ROOT"/exports/* "$ETC" "$SECRETS" 2>/dev/null || true
  [ -e "$ETC/off" ] && say "꺼짐 표시 있음($ETC/off)"
  [ -e "$ETC/off.install" ] && say "설치가 끝나지 않아 멈춰 있음(--실행을 다시 하면 켠다)"
  say "== 자격(값은 보이지 않음)"
  for n in "${CRED_NAMES[@]}"; do
    if [ -s "$SECRETS/$n" ]; then printf '%s: 있음 %s\n' "$n" "$(stat -c '%a %U:%G' "$SECRETS/$n")"; else printf '%s: 없음\n' "$n"; fi
  done
  say "== 도구"
  printf 'node: %s\n' "$("$OPT/bin/node" --version 2>/dev/null || echo 없음)"
  printf 'claude: %s\n' "$("$OPT/bin/claude" --version 2>/dev/null | head -1 || echo 없음)"
  printf 'yt-dlp: %s\n' "$("$OPT/venv/bin/yt-dlp" --version 2>/dev/null || echo 없음)"
  printf 'app: %s\n' "$(readlink -f "$OPT/app" 2>/dev/null || echo 없음)"
  if [ -d "$ROOT/repo/.git" ]; then printf 'repo: %s\n' "$(runuser -u "$BASE" -g "$SHARED" -- env GIT_CONFIG_NOSYSTEM=1 git -c safe.directory="$ROOT/repo" -c core.hooksPath=/dev/null -c log.showSignature=false -C "$ROOT/repo" log -1 --format='%h %cI' 2>/dev/null || echo 읽기 실패)"; else say "repo: 없음"; fi
  say "== 타이머"
  systemctl list-timers --all --no-pager 'synk-auto-*' 2>/dev/null | head -20 || true
  systemctl list-units --all --no-pager --plain --no-legend 'synk-auto-*.path' 2>/dev/null || true
  say "== 최근 실행(state/runs)"
  for f in "$ROOT"/state/runs/*.json; do
    [ -e "$f" ] || continue
    "$OPT/bin/node" -e 'const j=JSON.parse(require("fs").readFileSync(process.argv[1],"utf8"));console.log(`${j.id}: ${j.lastStatus}${j.lastCode?" "+j.lastCode:""} · 마지막 ${j.lastRunAt} · 제대로 돈 때 ${j.lastHealthyAt||"없음"} · 잇단 실패 ${j.consecutiveFailures}`)' "$f" 2>/dev/null || true
  done
  say "== 최근 실패 단위"
  systemctl list-units --failed --no-pager --plain 'synk-auto-*' 2>/dev/null | head -8 || true
  say "== 디스크 · 메모리"
  df -h / | tail -1
  free -m | tail -2
}

# 셸 변수를 환경이나 인자에 싣지 않는다. 팩 하나가 리눅스의 인자 길이 제한보다 클 수 있다.
install_sovereign() {
  local b64=${SYNK_SOVEREIGN_B64:-} node="$OPT/bin/node"
  unset SYNK_SOVEREIGN_B64
  [ -x "$node" ] || node=node
  [ -n "$b64" ] && [ "${#b64}" -le 8388608 ] || die "INVALID_SOVEREIGN_PAYLOAD"
  ensure_sovereign_dir
  printf '%s' "$b64" | "$node" --input-type=commonjs -e '
    const fs = require("node:fs"), path = require("node:path"), crypto = require("node:crypto");
    const root = process.argv[1], dir = path.join(root, "sovereign");
    const limit = 2 * 1024 * 1024;
    function check(ok) { if (!ok) throw Error("invalid"); }
    function decode(text, max) {
      check(typeof text === "string" && text.length > 0 && text.length <= Math.ceil(max / 3) * 4);
      const bytes = Buffer.from(text, "base64");
      check(bytes.length <= max && bytes.toString("base64") === text);
      return bytes;
    }
    function inspect(file, directory) {
      const st = fs.lstatSync(file, { throwIfNoEntry: false });
      if (!st && !directory) return;
      check(st && !st.isSymbolicLink() && (directory ? st.isDirectory() : st.isFile()));
    }
    function publish(file, bytes) {
      const tmp = path.join(dir, "." + crypto.randomUUID() + ".tmp");
      const fd = fs.openSync(tmp, "wx", 0o644);
      try {
        try {
          fs.writeFileSync(fd, bytes);
          if (process.getuid?.() === 0) fs.fchownSync(fd, fs.lstatSync(dir).uid, 0);
          if (process.platform !== "win32") fs.fchmodSync(fd, 0o644);
          fs.fsyncSync(fd);
        } finally { fs.closeSync(fd); }
        fs.renameSync(tmp, file);
        if (process.platform === "linux") {
          const d = fs.openSync(dir, "r");
          try { fs.fsyncSync(d); } finally { fs.closeSync(d); }
        }
      } finally { fs.rmSync(tmp, { force: true }); }
    }
    try {
      const payload = JSON.parse(decode(fs.readFileSync(0, "ascii"), 6 * 1024 * 1024));
      check(payload?.schema === "synk-sovereign-sync/v1");
      const packBytes = decode(payload.packB64, limit), manifestBytes = decode(payload.manifestB64, limit);
      const pack = JSON.parse(packBytes), manifest = JSON.parse(manifestBytes);
      check(pack?.schema === "synk-sovereign-pack/v1" && pack.mode === "ACTIVE" && Array.isArray(pack.rules));
      check(manifest?.schema === "synk-sovereign-manifest/v1" && Array.isArray(manifest.models));
      check(Boolean(pack.rules.length) === Boolean(manifest.models.length));
      const roles = new Set(manifest.models.map(m => typeof m?.role === "string" && m.role ? m.role : null));
      check(!roles.has(null) && roles.size === manifest.models.length);
      check(pack.rules.every(r => typeof r?.engine === "string" && roles.has(r.engine)));
      const hash = crypto.createHash("sha256").update(packBytes).digest("hex");
      check(manifest.models.every(m => pack.rules.some(r => r?.engine === m.role) && m.artifact_sha256 === hash));
      const packFile = path.join(dir, "고유엔진_정책팩.json"), manifestFile = path.join(dir, "고유엔진_매니페스트.json");
      inspect(root, true);
      inspect(dir, true);
      inspect(packFile, false);
      inspect(manifestFile, false);
      publish(packFile, packBytes);
      publish(manifestFile, manifestBytes);
    } catch { process.exitCode = 1; }
  ' "$ROOT" || die "SOVEREIGN_INSTALL_FAILED"
}

install_lock() {
  exec 9>/run/synk-auto-install.lock
  flock -w 30 9 || die "INSTALL_LOCKED: 다른 설치 · 켜기 · 끄기가 돌고 있다(30초 기다림)"
}

# deploy <묶음> <sha256> <커밋 | none> [enable] [ignore-remote] — 잠금 안에서 멈춤부터 다시 켬까지. 중간에 실패하면 off.install이 남아 아무것도 돌지 않는다.
deploy_all() {
  local bundle=${1:-} sha=${2:-} commit=${3:-} enable=0 ignore="" f
  [ $# -ge 3 ] && shift 3 || die "deploy <묶음> <sha256> <커밋|none> [enable] [ignore-remote]"
  [[ "$bundle" =~ ^/tmp/synk-auto-bundle-[a-f0-9]{12}\.json$ ]] || die "묶음 자리 꼴이 틀리다"
  [[ "$sha" =~ ^[0-9a-f]{64}$ ]] || die "sha256 꼴이 틀리다"
  [ "$commit" = none ] && commit=""
  for f in "$@"; do
    case "$f" in enable) enable=1 ;; ignore-remote) ignore=ignore-remote ;; *) die "모르는 deploy 깃발: $f" ;; esac
  done
  DEPLOY_BUNDLE="$bundle"
  VERIFY_DIR=""
  trap 'rm -f -- "${DEPLOY_BUNDLE:-}"; [ -z "${VERIFY_DIR:-}" ] || rm -rf -- "$VERIFY_DIR"' EXIT
  # 여기서 멈추면 타이머도 코드도 그대로다.
  if [ -n "${SYNK_PULL_PUBKEY_B64:-}" ]; then pull_key_text "$SYNK_PULL_PUBKEY_B64" >/dev/null || die "받기 공개키의 꼴이 틀리다"; fi
  verify_remote_commit "$commit" "$ignore"
  stop_disk_gc
  pause_install
  ensure_users; ensure_dirs; ensure_swap; ensure_packages; ensure_node; ensure_tools; ensure_dirs; say "준비 끝"
  ensure_disk_gc
  if [ -n "${SYNK_PULL_PUBKEY_B64:-}" ]; then install_pull_key; fi
  install_app "$bundle" "$sha" "$commit"
  install_units
  init_repo "$commit" "$ignore"
  resume_install
  if [ "$enable" = 1 ]; then enable_all; fi
  say "deploy 끝"
}

case "$cmd" in
  deploy)         install_lock; deploy_all "$@" ;;
  install-native) install_lock; install_native "$@" ;;
  install-sovereign) exec 8>/run/synk-auto-sovereign.lock; flock -w 30 8 || die "SOVEREIGN_LOCKED"; ensure_sovereign_dir; exec 9<"$ROOT/sovereign"; flock -w 30 9 || die "SOVEREIGN_LOCKED"; install_sovereign ;;
  install-creds)  install_lock; install_creds ;;
  install-pull-key) install_lock; install_pull_key ;;
  host-key)       host_key ;;
  run-now)        run_now "${1:-}" "${2:-}" "${3:-}" ;;
  enable)         install_lock; enable_all ;;
  disable)        install_lock; disable_all ;;
  status)         status_all ;;
  *) die "명령: deploy <묶음> <sha256> <커밋|none> [enable] [ignore-remote] | install-native <파일> <sha256> <크기> | install-sovereign(SYNK_SOVEREIGN_B64) | install-creds(SYNK_CREDS_B64) | install-pull-key(SYNK_PULL_PUBKEY_B64) | host-key | run-now <이름> [초] [단위] | enable | disable | status" ;;
esac
