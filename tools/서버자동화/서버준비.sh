#!/usr/bin/env bash
# 서버 운영 자동화(자동화 노드 synk-auto-1) 준비 — PC의 `node tools/서버자동화/설치.mjs`가 이 글을 ssh 표준 입력으로 보내
# `sudo bash -s -- <명령> …`으로 돌린다. 서버에 이 파일을 두지 않는다. 여러 번 불러도 같다(멱등).
# 수집 서버(tools/수집서버의 경로 · 단위 · 사용자)와 나눈다: 여기는 synk-ops만 만진다.
# 비밀값은 찍지 않는다(있음 · 없음과 권한만).
set -euo pipefail
umask 022
export LANG=C.UTF-8

ROOT=/srv/synk-ops
OPT=/opt/synk-ops
ETC=/etc/synk-ops
UNITS=/etc/systemd/system
ARGON_USER=synk-argon-ultra
ARGON_NODE=/opt/synk-argon-77yuhbs/bin/node
SHARED=synk-ops-shared
EXPORT_GROUP=synk-ops-export
SCREEN_GROUP=synk-collect
# PC 받기(받기.cjs) 전용 사용자(GA6). 내보내기 읽기 그룹에는 이 사용자 하나만 든다. 관리 사용자 synk는 그룹에서 뺀다.
PC_READER=synk
PULL_USER=synk-ops-pull
PULL_HOME=/var/lib/synk-ops-pull
PULL_CMD="/usr/bin/python3 -I $OPT/app/tools/서버자동화/bin/내보내기읽기.py"
PULL_SSHD_CONF=/etc/ssh/sshd_config.d/61-synk-ops-pull.conf
SECRETS=$ETC/secrets
REPO_URL=https://github.com/unmet23-lab/synk-appsscript.git
INGEST_CMD="$OPT/app/tools/서버자동화/bin/스냅샷받기.sh"
# 주 노드(synk-company-1)는 다른 프로젝트 · VPC라 스냅샷은 공인 주소(34.64.75.9)로 온다. 같은 VPC였던 옛 판의 사설 주소도 함께 둔다.
PRIMARY_IP=10.77.0.2
PRIMARY_PUBLIC_IP=34.64.75.9
INGEST_FROM="$PRIMARY_IP,$PRIMARY_PUBLIC_IP"
CRED_NAMES=(workspace.json telegram.env clarity_z67ez8kfp3.txt google-site-visits.json lab-youtube.json claude-keys.json gcs-media-gc.json)

say() { printf '%s\n' "$*"; }
die() { printf 'ERROR %s\n' "$*" >&2; exit 1; }
[ "$(id -u)" = 0 ] || die "root로 불러야 한다"

cmd=${1:-}
[ $# -gt 0 ] && shift

# 맞는 파일이 없어도(새 노드) 끝 코드 0이다 — set -e · pipefail에서 ls가 2로 끝나 첫 설치가 멈추지 않게(GPT GB1).
timers() { find "$UNITS" -maxdepth 1 -name 'synk-ops-*.timer' -printf '%f\n' 2>/dev/null | sort || true; }

# 사용자: synk-ops(비AI 작업 · 워크스페이스 · 텔레그램), synk-ops-ingest(주 노드 스냅샷 받기 전용, forced-command),
# synk-argon-ultra(기존 · agy 로그인 · contest-elig와 opensource 수집만). 공유 그룹은 단위의 SupplementaryGroups로만 준다.
# 내보내기 읽기 그룹 synk-ops-export에는 PC 받기 전용 synk-ops-pull 하나만 넣는다(다른 로컬 사용자 synk-collect-* 등은 exports를 못 읽는다, GPT GA1).
# 관리(sudo) 사용자 synk는 그룹에서 뺀다 — PC 받기는 관리 열쇠가 아니라 강제 명령에 묶인 받기 열쇠로만 읽는다(GA6).
ensure_users() {
  getent group "$SHARED" >/dev/null || groupadd --system "$SHARED"
  getent group synk-auto-spool >/dev/null || groupadd --system synk-auto-spool
  getent group "$EXPORT_GROUP" >/dev/null || groupadd --system "$EXPORT_GROUP"
  if id -u "$PC_READER" >/dev/null 2>&1 && id -nG "$PC_READER" | tr ' ' '\n' | grep -qx "$EXPORT_GROUP"; then
    gpasswd -d "$PC_READER" "$EXPORT_GROUP" >/dev/null || die "$PC_READER를 $EXPORT_GROUP에서 빼지 못했다"
    say "$PC_READER를 $EXPORT_GROUP에서 뺐다(받기는 $PULL_USER만)"
  fi
  ensure_pull_user
  if ! id -u synk-ops >/dev/null 2>&1; then
    useradd --system --user-group --home-dir /var/lib/synk-ops --create-home --shell /usr/sbin/nologin synk-ops
  fi
  install -d -o synk-ops -g synk-ops -m 0700 /var/lib/synk-ops
  # forced-command는 사용자 셸로 돈다 — 셸은 /bin/sh, 비밀번호는 잠근다. sshd Match 블록이 그 밖의 것을 막는다.
  if ! id -u synk-ops-ingest >/dev/null 2>&1; then
    useradd --system --user-group --home-dir /var/lib/synk-ops-ingest --create-home --shell /bin/sh synk-ops-ingest
  fi
  usermod -L synk-ops-ingest >/dev/null 2>&1 || true
  install -d -o root -g synk-ops-ingest -m 0750 /var/lib/synk-ops-ingest
  install -d -o root -g synk-ops-ingest -m 0750 /var/lib/synk-ops-ingest/.ssh
  id -u "$ARGON_USER" >/dev/null 2>&1 || die "$ARGON_USER 사용자가 없다(05:00 조사 설치가 먼저다)"
}

# PC 받기 전용 사용자(GA6): 그룹은 자기 그룹과 synk-ops-export뿐이고 sudo도 공유 그룹도 없다. 비밀번호는 잠근다('*').
# 셸은 /bin/sh다(sshd 강제 명령이 사용자 셸로 돈다). 홈과 .ssh는 root 것이라 이 사용자가 authorized_keys를 바꿔 강제 명령을 벗어나지 못한다.
ensure_pull_user() {
  local g
  getent group "$EXPORT_GROUP" >/dev/null || groupadd --system "$EXPORT_GROUP"
  id -u "$PULL_USER" >/dev/null 2>&1 || useradd --system --user-group --home-dir "$PULL_HOME" --no-create-home --shell /bin/sh "$PULL_USER"
  usermod -p '*' -s /bin/sh -G "$EXPORT_GROUP" "$PULL_USER"
  for g in $(id -nG "$PULL_USER"); do case "$g" in "$PULL_USER"|"$EXPORT_GROUP") ;; *) die "$PULL_USER가 있으면 안 되는 그룹에 있다: $g" ;; esac; done
  [ -L "$PULL_HOME" ] && die "고리가 끼어 있다: $PULL_HOME"
  install -d -o root -g root -m 0755 "$PULL_HOME"
}

# 공개키 글 하나를 검사해 낸다(ssh-ed25519 한 줄만). 꼴이 틀리면 1.
pull_key_text() {
  local b64=$1 key
  [[ "$b64" =~ ^[A-Za-z0-9+/]+={0,2}$ ]] || return 1
  key=$(printf '%s' "$b64" | base64 -d 2>/dev/null) || return 1
  [[ "$key" != *$'\n'* && "$key" =~ ^ssh-ed25519\ [A-Za-z0-9+/=]{50,140}(\ [A-Za-z0-9@._-]+)?$ ]] || return 1
  printf '%s' "$key"
}

# 받기 열쇠를 강제 명령 한 줄로만 둔다(GA6): 이 열쇠로는 무엇을 부르든 root 소유의 고정 읽기 프로그램이 표준 입력의 JSON 요청만 읽는다.
# sshd 쪽에서도 이 사용자는 포워딩 · 에이전트 · X11 · PTY 없이 같은 명령만 돈다(61-synk-ops-pull.conf). sshd -t가 실패하면 두 파일을 설치 전 그대로 되돌린다.
install_pull_key() {
  local key ak="$PULL_HOME/.ssh/authorized_keys" conf="$PULL_SSHD_CONF" bk f
  key=$(pull_key_text "${SYNK_PULL_PUBKEY_B64:-}") || die "받기 공개키의 꼴이 틀리다"
  [ -f "$OPT/app/tools/서버자동화/bin/내보내기읽기.py" ] || die "받기 읽기 프로그램이 없다: $OPT/app/tools/서버자동화/bin/내보내기읽기.py (--실행 먼저)"
  ensure_pull_user
  [ -L "$PULL_HOME/.ssh" ] && die "고리가 끼어 있다: $PULL_HOME/.ssh"
  install -d -o root -g root -m 0755 "$PULL_HOME/.ssh"
  bk=$(mktemp -d /root/.synk-ops-pull-backup.XXXXXXXX)
  for f in "$ak" "$conf"; do
    [ -L "$f" ] && { rm -rf -- "$bk"; die "고리가 끼어 있다: $f"; }
    if [ -e "$f" ]; then cp -a -- "$f" "$bk/$(basename "$f")"; else : > "$bk/$(basename "$f").absent"; fi
  done
  restore_pull() {
    local f b
    for f in "$ak" "$conf"; do
      b="$bk/$(basename "$f")"
      rm -f -- "$f.new"
      if [ -e "$b.absent" ]; then rm -f -- "$f"
      elif [ -e "$b" ]; then cp -a -- "$b" "$f.restore" && mv -f -- "$f.restore" "$f"; fi
    done
    rm -rf -- "$bk"
  }
  printf 'restrict,command="%s" %s\n' "$PULL_CMD" "$key" > "$ak.new"
  chown root:root "$ak.new"; chmod 0644 "$ak.new"; mv -f "$ak.new" "$ak"
  # sshd가 함께 읽는 둘째 열쇠 파일과 로그인 스크립트는 두지 않는다.
  rm -f -- "$PULL_HOME/.ssh/authorized_keys2" "$PULL_HOME/.ssh/rc" "$PULL_HOME/.ssh/environment"
  if [ -d /etc/ssh/sshd_config.d ]; then
    cat > "$conf.new" <<EOF
# SYNK 서버 운영 자동화: PC 받기 전용 사용자(tools/서버자동화/서버준비.sh install-pull-key)
Match User $PULL_USER
    AuthenticationMethods publickey
    PasswordAuthentication no
    KbdInteractiveAuthentication no
    AllowTcpForwarding no
    AllowStreamLocalForwarding no
    AllowAgentForwarding no
    X11Forwarding no
    PermitTTY no
    PermitTunnel no
    PermitUserRC no
    ForceCommand $PULL_CMD
EOF
    mv -f "$conf.new" "$conf"
    sshd -t || { restore_pull; die "sshd 설정 검사가 실패해 받기 열쇠와 sshd 설정을 설치 전 그대로 되돌렸다"; }
    systemctl reload ssh 2>/dev/null || systemctl reload sshd 2>/dev/null || true
  fi
  rm -rf -- "$bk"
  if grep -Eqi '^\s*AllowUsers\b' /etc/ssh/sshd_config /etc/ssh/sshd_config.d/*.conf 2>/dev/null && ! grep -Eqi "^\s*AllowUsers\b.*$PULL_USER" /etc/ssh/sshd_config /etc/ssh/sshd_config.d/*.conf 2>/dev/null; then
    say "주의: sshd AllowUsers에 $PULL_USER가 없다 — 더해야 받는다"
  fi
  say "받기 열쇠를 심었다($PULL_USER)"
}

# 주 노드 설치 전 확인(GB2): 받기 전용 사용자 synk-ops-ingest와 받기 스크립트가 있어야 주 노드를 바꾼다. 없으면 아무것도 바꾸지 않고 실패한다.
check_ingest() {
  id -u synk-ops-ingest >/dev/null 2>&1 || die "INGEST_USER_MISSING: synk-ops-ingest 사용자가 없다(--실행 먼저)"
  [ -x "$INGEST_CMD" ] || die "INGEST_CMD_MISSING: 받기 스크립트가 없거나 실행할 수 없다: $INGEST_CMD (--실행 먼저)"
  [ -d /var/lib/synk-ops-ingest/.ssh ] && [ ! -L /var/lib/synk-ops-ingest/.ssh ] || die "INGEST_HOME_INVALID: /var/lib/synk-ops-ingest/.ssh가 없거나 고리다"
  [ -d "$ROOT/inbox" ] && [ ! -L "$ROOT/inbox" ] || die "INGEST_INBOX_MISSING: $ROOT/inbox가 없다(--실행 먼저)"
  say "ingest 준비됨"
}

# 폴더는 tmpfiles 한 장으로 정한다(재부팅 뒤에도 권한이 같다). 내보내기 path/ · opensource/는 90일 지난 것을 치운다.
# 다른 사용자(other)에게는 아무 칸도 열지 않는다(뿌리의 통과 x만). exports/는 synk-ops 주인 · synk-ops-export 그룹 2750, 파일 0640(GPT GA1).
# repo/는 synk-ops만 쓰고 synk-argon-ultra는 공유 그룹으로 읽기만 한다(2750, GPT GB5). /etc/synk-ops는 0750 root:공유 그룹으로 열어
# 서비스 사용자가 off · off.install(0644)을 읽게 하고, 비밀값은 secrets/(0700 root)에만 둔다(GPT GA2).
# inbox-pc/는 PC 받기 열쇠(synk-ops-pull)가 신청 장부 한 장을 올려 두는 자리다. 이 사용자가 쓸 수 있는 곳은 여기뿐이다(2026-12-25).
# contest-share/는 수집 서버의 화면 만들기(synk-collect)가 읽는 자리다. 그 그룹에만 열고, 수집 서버가 없는 노드에서는 synk-ops 것으로 둔다(2026-12-25).
ensure_dirs() {
  local p screen_group=synk-ops
  for p in "$ROOT" "$ROOT/repo" "$ROOT/state" "$ROOT/inbox" "$ROOT/inbox-pc" "$ROOT/data" "$ROOT/contest" "$ROOT/contest-share" "$ROOT/exports" "$ROOT/home-metrics" "$ROOT/node_modules" "$ETC" "$SECRETS" "$OPT"; do
    [ -L "$p" ] && die "고리가 끼어 있다: $p (손대지 않고 멈춤)"
  done
  if getent group "$SCREEN_GROUP" >/dev/null; then screen_group=$SCREEN_GROUP; fi
  cat > /etc/tmpfiles.d/synk-ops.conf.new <<EOF
# SYNK 서버 운영 자동화(tools/서버자동화/서버준비.sh가 쓴다). 고치지 말고 설치.mjs --실행으로 다시 쓴다.
d $ROOT 0751 root $SHARED -
d $ROOT/repo 2750 synk-ops $SHARED -
d $ROOT/state 3770 synk-ops $SHARED -
d $ROOT/state/runs 3770 synk-ops $SHARED -
d $ROOT/inbox 2750 synk-ops-ingest synk-ops -
d $ROOT/inbox-pc 2750 $PULL_USER synk-ops -
d $ROOT/data 2751 synk-ops $SHARED -
d $ROOT/data/reaction-report 0750 synk-ops synk-ops -
d $ROOT/data/site-visits 0750 synk-ops synk-ops -
d $ROOT/data/post-perf 0750 synk-ops synk-ops -
d $ROOT/data/channel-followers 0750 synk-ops synk-ops -
d $ROOT/data/media-gc 0750 synk-ops synk-ops -
d $ROOT/data/opensource 2770 synk-ops $SHARED -
d $ROOT/data/demand-scan 0750 synk-ops synk-ops 14d
d $ROOT/data/site-visits-ai 2770 synk-ops $SHARED -
d $ROOT/home-metrics 0700 synk-ops synk-ops -
d $ROOT/contest 2770 synk-ops $SHARED -
d $ROOT/contest/그록공모전 2770 synk-ops $SHARED -
d $ROOT/contest-share 2750 synk-ops $screen_group -
d $ROOT/exports 2750 synk-ops $EXPORT_GROUP -
d $ROOT/exports/site-visits 2750 synk-ops $EXPORT_GROUP -
d $ROOT/exports/site-visits-ai 2750 synk-ops $EXPORT_GROUP 90d
d $ROOT/exports/demand-scan 2750 synk-ops $EXPORT_GROUP 14d
d $ROOT/exports/sns-health 2750 synk-ops $EXPORT_GROUP -
d $ROOT/exports/reaction-report 2750 synk-ops $EXPORT_GROUP -
d $ROOT/exports/post-perf 2750 synk-ops $EXPORT_GROUP -
d $ROOT/exports/channel-followers 2750 synk-ops $EXPORT_GROUP -
d $ROOT/exports/media-gc 2750 synk-ops $EXPORT_GROUP -
d $ROOT/exports/path 2750 synk-ops $EXPORT_GROUP 90d
d $ROOT/exports/contest 2750 synk-ops $EXPORT_GROUP -
d $ROOT/exports/opensource 2750 synk-ops $EXPORT_GROUP 90d
d $ETC 0750 root $SHARED -
d $SECRETS 0700 root root -
EOF
  mv -f /etc/tmpfiles.d/synk-ops.conf.new /etc/tmpfiles.d/synk-ops.conf
  systemd-tmpfiles --create /etc/tmpfiles.d/synk-ops.conf
  # 자동화 서버가 먼저 설치된 경우 그때 없던 생산자 계정의 칸을 보충한다.
  if [ -d /srv/synk-auto/data ] && [ ! -L /srv/synk-auto/data ]; then
    systemd-tmpfiles --create - <<'EOF'
d /srv/synk-auto/data/ledger-spool-ops 2770 synk-ops synk-auto-spool -
d /srv/synk-auto/data/ledger-spool-ops/deferred 2770 synk-ops synk-auto-spool -
d /srv/synk-auto/data/ledger-spool-ops/quarantine 2770 synk-ops synk-auto-spool -
d /srv/synk-auto/data/ledger-spool-argon 2770 synk-argon-ultra synk-auto-spool -
d /srv/synk-auto/data/ledger-spool-argon/deferred 2770 synk-argon-ultra synk-auto-spool -
d /srv/synk-auto/data/ledger-spool-argon/quarantine 2770 synk-argon-ultra synk-auto-spool -
EOF
  fi
  # 이미 있던 내보내기(하위 날짜 폴더 · 파일)도 같은 권한으로 닫는다: 폴더 2750 · 파일 0640 · 그룹 synk-ops-export.
  chown -R -h synk-ops:"$EXPORT_GROUP" "$ROOT/exports"
  # root가 경로로 chmod하면 그새 심볼릭 링크로 바뀐 자리를 따라 밖의 파일 권한을 바꿀 수 있다(3차 GB3). os.fwalk(링크 안 따라감)로
  # 폴더 fd를 쥐고 내려가며, 항목마다 O_NOFOLLOW로 연 fd를 fstat해 진짜 폴더 · 일반 파일일 때만 fchmod한다.
  python3 -I - "$ROOT/exports" <<'PY'
import os, stat, sys
NF = os.O_NOFOLLOW
for _, dirs, files, dfd in os.fwalk(sys.argv[1], follow_symlinks=False):
    for names, flags, want, mode in ((dirs, os.O_RDONLY | os.O_DIRECTORY | NF, stat.S_ISDIR, 0o2750),
                                     (files, os.O_RDONLY | os.O_NONBLOCK | NF, stat.S_ISREG, 0o640)):
        for n in names:
            try:
                fd = os.open(n, flags, dir_fd=dfd)
            except OSError:
                continue
            try:
                if want(os.fstat(fd).st_mode):
                    os.fchmod(fd, mode)
            finally:
                os.close(fd)
PY
  # 리포: 쓰기는 synk-ops만(그룹 쓰기 · other 닫음), 폴더는 setgid로 공유 그룹을 잇는다.
  if [ -d "$ROOT/repo/.git" ]; then
    chown -R -h synk-ops:"$SHARED" "$ROOT/repo"
    chmod -R g-w,g+rX,o-rwx "$ROOT/repo"
    find "$ROOT/repo" -type d -exec chmod g+s {} +
  fi
  # 옛 판의 비밀 파일(/etc/synk-ops/<이름>)을 secrets/로 옮긴다(secrets/에 이미 있으면 옛 것을 지운다).
  local n
  for n in "${CRED_NAMES[@]}"; do
    if [ -f "$ETC/$n" ] && [ ! -L "$ETC/$n" ]; then
      if [ -e "$SECRETS/$n" ]; then rm -f -- "$ETC/$n"; else mv -f -- "$ETC/$n" "$SECRETS/$n"; fi
    fi
    [ -e "$SECRETS/$n" ] && { chown root:root "$SECRETS/$n"; chmod 0600 "$SECRETS/$n"; }
  done
  local o; for o in off off.install; do [ -e "$ETC/$o" ] && { chown root:root "$ETC/$o"; chmod 0644 "$ETC/$o"; }; done
  install -d -o root -g root -m 0755 "$OPT" "$OPT/bin" "$OPT/releases"
  [ -s "$ROOT/state/installed.json" ] || printf '{"at":"%s"}\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" > "$ROOT/state/installed.json"
}

# 꺼짐 표시를 둔다(서비스 사용자가 읽을 수 있게 0644 root:root, /etc/synk-ops는 0750 root:공유 그룹).
mark_off() {
  getent group "$SHARED" >/dev/null || groupadd --system "$SHARED"
  install -d -o root -g "$SHARED" -m 0750 "$ETC"
  local f; for f in "$@"; do : > "$ETC/$f"; chown root:root "$ETC/$f"; chmod 0644 "$ETC/$f"; done
}

ensure_node() {
  [ -x "$ARGON_NODE" ] || die "node가 없다: $ARGON_NODE"
  if ! cmp -s "$ARGON_NODE" "$OPT/bin/node" 2>/dev/null; then
    install -o root -g root -m 0755 "$ARGON_NODE" "$OPT/bin/node.new" && mv -f "$OPT/bin/node.new" "$OPT/bin/node"
  fi
  command -v git >/dev/null || die "git이 없다(apt-get install git)"
}

# 수요 스캔의 yt-dlp(curl_cffi 포함). 이미 쓸 수 있으면 건너뛴다(SYNK_OPS_UPGRADE_YTDLP=1이면 새 판 폴더에 깔아 확인한 뒤에만 바꾼다). 설치가 안 돼도 다른 단위는 그대로 돈다(경고만 — 설치 전체를 막지 않는다).
venv_ok() { "$1/bin/yt-dlp" --version >/dev/null 2>&1 && "$1/bin/python" -I -c 'import curl_cffi' >/dev/null 2>&1; }

# venv는 $OPT/venv-releases/<판>을 가리키는 고리만 허용한다. 밖을 가리키면 아니다.
venv_link_ok() {
  local base real
  base=$(readlink -m -- "$OPT")/venv-releases
  real=$(readlink -m -- "$OPT/venv")
  [ -L "$OPT/venv" ] && [ "$(dirname -- "$real")" = "$base" ]
}

# 고리를 한 번에(rename) 바꾼다. venv가 없는 순간이 생기지 않는다.
venv_point() { rm -rf -- "$OPT/venv.new" && ln -sfn "$1" "$OPT/venv.new" && mv -Tf "$OPT/venv.new" "$OPT/venv"; }

# 다 만들지 못하고 꺼진 판(.ready 없음)을 치우고, 지금 판과 바로 앞 판만 남긴다(도는 작업이 앞 판을 쓰고 있을 수 있다).
prune_venvs() {
  local cur d kept=0
  cur=$(readlink -m -- "$OPT/venv")
  while read -r d; do
    [ -n "$d" ] || continue
    [ "$(readlink -m -- "$d")" = "$cur" ] && continue
    if [ -e "$d/.ready" ] && [ "$kept" = 0 ]; then kept=1; continue; fi
    rm -rf -- "$d"
  done < <(find "$OPT/venv-releases" -mindepth 1 -maxdepth 1 2>/dev/null | sort -r)
}

# 새 판을 자기 폴더에 깔고 확인한 뒤 고리만 바꾼다. 어디서 실패해도 쓰던 venv는 그대로다(r2 GA3 · r3 GA2).
stage_venv() {
  local v="$OPT/venv" old="$OPT/venv.old" rel prev="" moved=0
  rel="$OPT/venv-releases/$(date -u +%Y%m%dT%H%M%S%N)"
  install -d -m 0755 "$OPT/venv-releases" || return 1
  if ! python3 -m venv "$rel" >/dev/null 2>&1; then
    rm -rf -- "$rel"
    { apt-get install -y -qq python3-venv >/dev/null 2>&1 && python3 -m venv "$rel" >/dev/null 2>&1; } || { rm -rf -- "$rel"; return 1; }
  fi
  if ! { timeout 300 "$rel/bin/pip" install -q --disable-pip-version-check 'yt-dlp[default,curl-cffi]' >/dev/null 2>&1 && venv_ok "$rel" && : > "$rel/.ready"; }; then
    rm -rf -- "$rel"; return 1
  fi
  if [ -L "$v" ]; then prev=$(readlink -- "$v")
  elif [ -e "$v" ]; then
    # 옛 판은 진짜 폴더다. 처음 한 번만 옆으로 옮기고 바로 고리를 건다(여기서 꺼지면 ensure_venv가 venv.old를 되돌린다).
    rm -rf -- "$old" && mv -T -- "$v" "$old" || { rm -rf -- "$rel"; return 1; }
    moved=1
  fi
  if venv_point "$rel" && venv_ok "$v"; then
    rm -rf -- "$old" "$v.next"
    prune_venvs
    return 0
  fi
  # 바꾼 뒤 확인이 실패하면 쓰던 판으로 되돌린다.
  if [ -n "$prev" ]; then venv_point "$prev" || die "쓰던 venv를 되돌리지 못했다: $prev"
  else
    [ ! -L "$v" ] || rm -f -- "$v"
    if [ "$moved" = 1 ]; then mv -T -- "$old" "$v" || die "쓰던 venv를 되돌리지 못했다: $old"; fi
  fi
  rm -rf -- "$rel" "$v.new"
  return 1
}

ensure_venv() {
  local v="$OPT/venv" old=""
  [ -L "$OPT/venv-releases" ] && die "고리가 끼어 있다: $OPT/venv-releases (손대지 않고 멈춤)"
  if [ -L "$v" ] && ! venv_link_ok; then die "밖을 가리키는 고리다: $v (손대지 않고 멈춤)"; fi
  # 진짜 폴더를 고리로 바꾸는 사이에 꺼졌으면 쓰던 판을 되돌린다.
  if [ ! -e "$v" ] && [ ! -L "$v" ] && [ -d "$v.old" ] && [ ! -L "$v.old" ]; then mv -T -- "$v.old" "$v"; fi
  if venv_ok "$v"; then
    old=$("$v/bin/yt-dlp" --version)
    if [ "${SYNK_OPS_UPGRADE_YTDLP:-}" != 1 ]; then say "yt-dlp=$old (이미 있음)"; return 0; fi
    if stage_venv; then say "yt-dlp=$old → $("$v/bin/yt-dlp" --version)"
    else say "주의: yt-dlp 갱신이 실패했다(쓰던 $old 그대로)"; fi
    return 0
  fi
  if stage_venv; then say "yt-dlp=$("$v/bin/yt-dlp" --version)"
  else say "주의: yt-dlp[curl-cffi]를 깔지 못했다(demand-scan의 yt-dlp 없음)"; fi
}

# 코드: PC가 올린 묶음(JSON: {schema, files:[{path, mode, sha256, b64}]})의 전체 sha256을 대조하고 판 폴더에 풀어 app 고리를 바꾼다.
# 묶음의 node_modules/<패키지>/…(parse5 · entities — 계정 통계 · RUTUBE 수집기가 import한다, GPT GA10)는 /srv/synk-ops/node_modules에
# root:root 0755/0644로 둔다. Node는 /srv/synk-ops/repo/tools/*.cjs의 import('parse5')를 위로 올라가며 찾으므로 npm 없이 된다.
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
      if (j.schema !== "synk-ops-bundle/v1" || !Array.isArray(j.files) || !j.files.length) throw Error("BUNDLE_SHAPE");
      if (commit && j.commit !== commit) throw Error("BUNDLE_COMMIT " + j.commit);
      const deps = Array.isArray(j.deps) ? j.deps : [];
      const okPath = (p) => typeof p === "string" && !p.split("/").some(x => x === ".." || x === "" || x === ".");
      for (const f of deps) if (!okPath(f.path) || !/^node_modules\/(parse5|entities)\/(package\.json|LICENSE|dist\/.+\.js)$/.test(f.path)) throw Error("BAD_DEP " + f.path);
      for (const f of [...j.files, ...deps]) {
        if (!okPath(f.path) || !(f.path.startsWith("tools/서버자동화/") || f.path === "tools/lib/원장스풀공유.mjs" || f.path.startsWith("node_modules/"))) throw Error("BAD_PATH " + f.path);
        const buf = Buffer.from(f.b64, "base64");
        if (crypto.createHash("sha256").update(buf).digest("hex") !== f.sha256) throw Error("FILE_SHA " + f.path);
        const out = path.join(dest, f.path);
        if (!out.startsWith(dest + path.sep)) throw Error("ESCAPE " + f.path);
        fs.mkdirSync(path.dirname(out), { recursive: true, mode: 0o755 });
        fs.writeFileSync(out, buf, { mode: f.mode === 0o755 ? 0o755 : 0o644 });
      }
      fs.writeFileSync(path.join(dest, "MANIFEST.json"), JSON.stringify({ schema: j.schema, builtAt: j.builtAt, commit: j.commit || null, files: j.files.map(f => ({ path: f.path, sha256: f.sha256 })), deps: deps.map(f => ({ path: f.path, sha256: f.sha256 })) }, null, 1));
    ' "$bundle" "$dest.tmp" "$commit"
    chown -R root:root "$dest.tmp"
    mv "$dest.tmp" "$dest"
  fi
  install_deps "$dest"
  ln -sfn "$dest" "$OPT/app.new" && mv -Tf "$OPT/app.new" "$OPT/app"
  rm -f "$bundle"
  ls -1dt "$OPT"/releases/*/ 2>/dev/null | tail -n +4 | while read -r old; do
    [ "$(readlink -f "$OPT/app")" = "$(readlink -f "$old")" ] || rm -rf -- "$old"
  done
  say "app=$id"
}

# parse5를 서비스와 같은 Node로 실제로 불러 본다. <node_modules 폴더> → 끝 코드 0 됨
check_parse5() { "$OPT/bin/node" -e "import('$1/parse5/dist/index.js').then(m => { if (!m.parse) process.exit(1); }, () => process.exit(1))"; }

# 새 의존성은 임시 자리($ROOT/.deps-stage/node_modules — 이름이 node_modules라 entities도 그 안에서 찾는다)에 풀어
# 교체하기 전에 먼저 불러 본다. 통과했을 때만 기존 것과 바꾸고, 바꾼 뒤 다시 불러 보아 실패하면 기존 것으로 되돌린다(GPT GC11).
install_deps() {
  local rel=$1 nm="$ROOT/node_modules" stage="$ROOT/.deps-stage"
  local new="$stage/node_modules"
  [ -d "$rel/node_modules/parse5" ] || die "묶음에 parse5가 없다(PC 작업본 · 공용 작업본에 node_modules/parse5가 있어야 한다)"
  [ -L "$stage" ] && die "고리가 끼어 있다: $stage"
  rm -rf -- "$stage" "$nm.old"
  install -d -o root -g root -m 0755 "$stage"
  cp -a "$rel/node_modules" "$new"
  chown -R root:root "$new"
  find "$new" -type d -exec chmod 0755 {} +
  find "$new" -type f -exec chmod 0644 {} +
  check_parse5 "$new" || { rm -rf -- "$stage"; die "새 parse5를 불러오지 못해 교체하지 않았다($new/parse5 — 기존 의존성 그대로)"; }
  [ -e "$nm" ] && mv -T "$nm" "$nm.old"
  mv -T "$new" "$nm"
  rm -rf -- "$stage"
  if ! check_parse5 "$nm"; then
    rm -rf -- "$nm"
    [ -e "$nm.old" ] && mv -T "$nm.old" "$nm"
    die "parse5를 불러오지 못해 기존 의존성으로 되돌렸다($nm/parse5)"
  fi
  rm -rf -- "$nm.old"
  say "deps parse5=$("$OPT/bin/node" -p "require('$nm/parse5/package.json').version")"
}

# 목록에서 빠진 옛 단위(/etc/systemd/system/synk-ops-*)는 끄고 지운다(GPT GB10).
remove_stale_units() {
  local src=$1 f name removed=0
  for f in "$UNITS"/synk-ops-*.service "$UNITS"/synk-ops-*.timer "$UNITS"/synk-ops.slice; do
    [ -e "$f" ] || continue
    name=$(basename "$f")
    [ -e "$src/$name" ] && continue
    case "$name" in *.timer|*.service) systemctl disable --now "$name" 2>/dev/null || true ;; esac
    rm -f -- "$f"; removed=$((removed + 1)); say "옛 단위 지움: $name"
  done
  [ "$removed" = 0 ] || systemctl daemon-reload
}

install_units() {
  local src="$OPT/app/tools/서버자동화/systemd" f name all=()
  [ -d "$src" ] || die "단위 원본이 없다: $src"
  remove_stale_units "$src"
  for f in "$src"/*.service "$src"/*.timer "$src"/*.slice; do
    [ -e "$f" ] || continue
    name=$(basename "$f")
    install -o root -g root -m 0644 "$f" "$UNITS/$name"
    case "$name" in *.service|*.timer) all+=("$name") ;; esac
  done
  systemctl daemon-reload
  local u; for u in "${all[@]}"; do systemctl cat "$u" >/dev/null || die "단위를 못 읽는다: $u"; done
  local verify rc=0
  verify=$(systemd-analyze verify "${all[@]}" 2>&1) || rc=$?
  printf '%s\n' "$verify" | grep -v '^\s*$' | head -20 || true
  [ "$rc" = 0 ] || die "단위 검증이 실패했다(systemd-analyze verify 끝 코드 $rc)"
  say "units installed (${#all[@]})"
}

# 얇은 리포: synk-ops 사용자로 depth 1 · sparse(no-cone) 사본을 만든다. 무늬는 설치한 app의 공통.mjs(SPARSE) 한 곳에서 읽는다.
# PC가 올린 코드 커밋(전체 SHA)이 서버 리포 origin/master에 들어 있는지 본다(GPT GB3). 얇은 사본이라 없으면 조금씩 더 받아 본다.
# 들어 있지 않으면(아직 push 전 · 원격이 뒤처짐) 멈춘다. ignore-remote를 받았을 때만 경고하고 잇는다. 멈추면 off.install이 남아 아무것도 돌지 않는다.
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

init_repo() {
  local repo="$ROOT/repo" patterns commit=${1:-} ignore=${2:-}
  patterns=$("$OPT/bin/node" --input-type=module -e "const m = await import('$OPT/app/tools/서버자동화/lib/공통.mjs'); console.log(m.SPARSE.join('\n'))")
  [ -n "$patterns" ] || die "sparse 무늬를 읽지 못했다"
  local G=(runuser -u synk-ops -g "$SHARED" -- env HOME=/var/lib/synk-ops GIT_TERMINAL_PROMPT=0 git -c "safe.directory=$repo" -C "$repo")
  if [ ! -d "$repo/.git" ]; then
    [ -z "$(ls -A "$repo" 2>/dev/null)" ] || die "repo 폴더가 비어 있지 않은데 git 사본이 아니다: $repo"
    "${G[@]}" init -q
    "${G[@]}" remote add origin "$REPO_URL"
  fi
  "${G[@]}" config --unset core.sharedRepository 2>/dev/null || true
  "${G[@]}" config core.sparseCheckout true
  "${G[@]}" config core.sparseCheckoutCone false
  "${G[@]}" config core.autocrlf false
  "${G[@]}" config gc.auto 0
  printf '%s\n' "$patterns" | runuser -u synk-ops -g "$SHARED" -- sh -c 'umask 027 && cat > "$1"' sh "$repo/.git/info/sparse-checkout"
  "${G[@]}" config remote.origin.promisor true
  "${G[@]}" config remote.origin.partialclonefilter blob:none
  "${G[@]}" fetch -q --filter=blob:none --depth 1 origin master
  "${G[@]}" -c advice.detachedHead=false checkout -q -B master origin/master
  "${G[@]}" reset -q --hard origin/master
  [ -z "$commit" ] || check_commit "$commit" "$ignore" "${G[@]}"
  # 쓰기는 synk-ops만: 그룹(synk-argon-ultra)은 읽기 · 통과만, other는 닫는다(GPT GB5).
  chmod -R g-w,g+rX,o-rwx "$repo"
  chmod 2750 "$repo"
  find "$repo" -type d -exec chmod g+s {} +
  say "repo=$("${G[@]}" rev-parse --short=12 HEAD) files=$("${G[@]}" ls-files | wc -l) size=$(du -sh "$repo" | cut -f1)"
}

# 자격 넣기: PC가 이 글 앞에 SYNK_CREDS_B64(base64 JSON) 한 줄로 실어 보낸다. 디스크의 임시 파일 · 명령 인자를 거치지 않는다.
# 1. 받은 모든 항목(이름 · 크기 · base64 · JSON · 경로)을 쓰기 전에 메모리에서 다 검사한다. 하나라도 틀리면 한 파일도 쓰지 않는다(GPT GC7).
# 2. 공유 폴더(contest · data/opensource · home-metrics)는 root가 아니라 synk-ops(공유 그룹)로 쓴다 — 서비스 사용자가 바꿀 수 있는
#    경로를 root가 따라가 검사 범위 밖 파일을 건드리지 않게(GPT GC5). 폴더는 lstat으로 링크가 아닌지 보고, 임시 파일을 O_EXCL|O_NOFOLLOW로 만든다.
# 3. 서버가 주인인 보존 파일(자격판정 · 멈춤감시 · 본것 · AI재기 장부 · 그록 보고서)은 없을 때만 넣는다. 존재 검사와 저장을 나누지 않고 linkSync(임시, 대상)
#    한 번으로 원자적으로 만들고, EEXIST면 서버 것을 둔다(GPT GC6). 링크를 못 쓰는 곳은 O_CREAT|O_EXCL|O_NOFOLLOW로 연다.
# 4. 비밀 파일 7개만 root로 /etc/synk-ops/secrets(root 0700)에 0600으로 쓴다. 값은 찍지 않고 넣은 이름과 크기만 찍는다.
CREDS_JS='
import fs from "node:fs"; import path from "node:path"; import crypto from "node:crypto"; import { spawnSync } from "node:child_process";
const [root, etc, runnerJson, sharedJs] = process.argv.slice(1);
const secrets = path.join(etc, "secrets");
const F = fs.constants; const NOFOLLOW = F.O_NOFOLLOW || 0;
const fail = (m) => { console.error("CREDS_INVALID " + m); process.exit(3); };
let j; try { j = JSON.parse(fs.readFileSync(0, "utf8")); } catch { console.error("CREDS_NOT_JSON"); process.exit(3); }
if (!j || typeof j !== "object" || Array.isArray(j) || j.schema !== "synk-ops-creds/v1") { console.error("CREDS_SHAPE"); process.exit(3); }
const ETC_NAMES = ["workspace.json", "telegram.env", "clarity_z67ez8kfp3.txt", "google-site-visits.json", "lab-youtube.json", "claude-keys.json", "gcs-media-gc.json"];
const CONTEST_OVERWRITE = ["신청현황.json", "신청자조건.json", "공모지도.json", "통합목록.json"];
const CONTEST_KEEP = ["자격판정.json", "멈춤감시.json"];
const B64 = /^[A-Za-z0-9+/]*={0,2}$/;
// 키 파일 이름 규칙: 설치.mjs 키이름맞나와 같다(새로 올리는 묶음은 영문 이름만). 키 값 꼴은 lib/작업.mjs 클로드키풀기 KEY_SHAPE와 같다(r2 GA6).
const keyName = (n) => typeof n === "string" && /^[A-Za-z0-9._-]{1,120}$/.test(n) && !n.startsWith(".") && !n.includes("..");
const dec = (label, b64) => {
  if (typeof b64 !== "string" || !B64.test(b64)) fail("B64 " + label);
  const buf = Buffer.from(b64, "base64");
  if (!buf.length || buf.length > 8 * 1024 * 1024) fail("SIZE " + label);
  return buf;
};
const json = (label, buf) => { try { return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(buf)); } catch { fail("NOT_JSON " + label); } };
// RSA 개인키를 실제로 파싱하고 서명까지 해 본다(GB4). 빈 PEM 본문 · 다른 종류 키는 거절하고, 값은 오류에 싣지 않는다.
const rsaOk = (pem) => { try { const k = crypto.createPrivateKey(pem); if (k.asymmetricKeyType !== "rsa") return false; crypto.sign("RSA-SHA256", Buffer.from("synk-key-check"), k); return true; } catch { return false; } };
const obj = (label, v) => { if (v != null && (typeof v !== "object" || Array.isArray(v))) fail("SHAPE " + label); return v || {}; };
// 폴더 사슬에 링크가 끼어 있으면(있는 데까지) 거절한다. 없는 폴더는 쓰는 쪽이 만든다.
const safeDirs = (base, relDir) => {
  let d = base;
  for (const part of ["", ...relDir.split("/").filter(Boolean)]) {
    d = part ? path.join(d, part) : d;
    let st; try { st = fs.lstatSync(d); } catch (e) { if (e.code === "ENOENT") return; throw e; }
    if (st.isSymbolicLink() || !st.isDirectory()) fail("DIR_NOT_SAFE " + d);
  }
};
const secretsPlan = [], sharedPlan = [];
for (const [name, b64] of Object.entries(obj("etc", j.etc))) {
  if (!ETC_NAMES.includes(name)) fail("NAME " + name);
  const buf = dec(name, b64);
  if (name.endsWith(".json")) {
    const v = json(name, buf);
    if (name === "workspace.json" && (!v || typeof v.email !== "string" || typeof v.password !== "string" || !v.email || !v.password)) fail("WORKSPACE_SHAPE");
    // media-gc 최소권한 서비스 계정(자동화 노드에는 VM 서비스 계정이 없다). 형식만 보고 값은 찍지 않는다.
    if (name === "gcs-media-gc.json" && (!v || typeof v !== "object" || Array.isArray(v) || v.type !== "service_account" || typeof v.client_email !== "string" || !/^[^@\s]+@[^@\s]+$/.test(v.client_email) || typeof v.private_key !== "string" || !rsaOk(v.private_key) || (v.token_uri !== undefined && v.token_uri !== "https://oauth2.googleapis.com/token"))) fail("GCS_SA_SHAPE");
    if (name === "lab-youtube.json" && (!v || !["clientId", "clientSecret", "refreshToken"].every((k) => typeof v[k] === "string" && v[k]))) fail("YOUTUBE_SHAPE");
    if (name === "claude-keys.json" && (!v || v.schema !== "synk-claude-keys-bundle/v1" || !v.list || !Array.isArray(v.list["키"]) || !v.list["키"].length || v.list["한도키"] !== undefined || v.list["키"].some((k) => k && k["한도USD"] != null) || !v.keys || typeof v.keys !== "object" || Array.isArray(v.keys))) fail("CLAUDE_KEYS_SHAPE");
    if (name === "claude-keys.json" && !(Object.keys(v.keys).every(keyName) && v.list["키"].every((k) => k && keyName(k["키파일"]) && Object.hasOwn(v.keys, k["키파일"])))) fail("CLAUDE_KEYS_NAME");
    if (name === "claude-keys.json" && !Object.values(v.keys).every((k) => typeof k === "string" && B64.test(k) && /^\s*sk-ant-\S+\s*$/.test(Buffer.from(k, "base64").toString("utf8").replace(/^\uFEFF/, "")))) fail("CLAUDE_KEYS_VALUE");
  }
  secretsPlan.push({ label: "etc/secrets/" + name, file: path.join(secrets, name), buf });
}
const share = (label, rel, buf, mode, dirMode, keep) => { safeDirs(root, path.posix.dirname(rel)); sharedPlan.push({ label, rel, b64: buf.toString("base64"), mode, dirMode, keep }); };
if (j.metricsConfig) { const buf = dec("metrics", j.metricsConfig); json("metrics", buf); share("home-metrics/config.json", "home-metrics/.synk/account-metrics/config.json", buf, 0o600, 0o700, false); }
for (const [name, b64] of Object.entries(obj("contest", j.contest))) {
  const report = /^그록공모전\/report-[0-9a-f]{64}\.json$/.test(name);
  if (!report && !CONTEST_OVERWRITE.includes(name) && !CONTEST_KEEP.includes(name)) fail("NAME " + name);
  const buf = dec(name, b64); json(name, buf);
  share("contest/" + name, "contest/" + name, buf, 0o660, 0o2770, report || CONTEST_KEEP.includes(name));
}
if (j.opensourceSeen) { const buf = dec("본것", j.opensourceSeen); json("본것", buf); share("data/opensource/본것.json", "data/opensource/본것.json", buf, 0o660, 0o2770, true); }
if (j.siteVisitsQuestions) { const buf = dec("질문세트", j.siteVisitsQuestions); json("질문세트", buf); share("data/site-visits-ai/질문세트_v1.json", "data/site-visits-ai/질문세트_v1.json", buf, 0o640, 0o2770, false); }
if (j.siteVisitsAiLedger) {
  const buf = dec("AI재기", j.siteVisitsAiLedger);
  for (const l of buf.toString("utf8").split(/\r?\n/)) if (l.trim()) json("AI재기", Buffer.from(l));
  share("data/site-visits-ai/AI재기.jsonl", "data/site-visits-ai/AI재기.jsonl", buf, 0o660, 0o2770, true);
}
if (secretsPlan.length) safeDirs(etc, "secrets");
// ---- 여기부터 쓴다(검사는 모두 통과) ----
let runner; try { runner = JSON.parse(runnerJson); } catch { runner = null; }
if (!Array.isArray(runner) || !runner.length || !runner.every((x) => typeof x === "string")) fail("RUNNER");
const out = [];
if (sharedPlan.length) {
  const r = spawnSync(runner[0], [...runner.slice(1), "--input-type=module", "-e", sharedJs, root], { input: JSON.stringify(sharedPlan), encoding: "utf8", cwd: "/", maxBuffer: 4 * 1024 * 1024 });
  if (r.status !== 0) { process.stderr.write(String(r.stderr || r.error || "").slice(-1000)); console.error("SHARED_WRITE_FAILED " + r.status); process.exit(4); }
  out.push(...JSON.parse(String(r.stdout).trim().split("\n").pop()));
}
for (const it of secretsPlan) {
  const tmp = path.join(secrets, "." + path.basename(it.file) + "." + crypto.randomBytes(6).toString("hex") + ".tmp");
  const fd = fs.openSync(tmp, F.O_WRONLY | F.O_CREAT | F.O_EXCL | NOFOLLOW, 0o600);
  try { fs.writeFileSync(fd, it.buf); if (typeof process.getuid === "function" && process.getuid() === 0) fs.fchownSync(fd, 0, 0); fs.fchmodSync(fd, 0o600); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
  try { fs.renameSync(tmp, it.file); } finally { fs.rmSync(tmp, { force: true }); }
  out.push([it.label, it.buf.length]);
}
const reports = out.filter(([n]) => n.startsWith("contest/그록공모전/"));
for (const [n, v] of out.filter(([n]) => !n.startsWith("contest/그록공모전/"))) console.log(n + " " + (v === "keep" ? "서버 것 둠" : v + "바이트"));
console.log("contest/그록공모전 보고서 " + reports.length + "개(새로 " + reports.filter(([, v]) => v !== "keep").length + ")");
'

# 공유 폴더 쓰기(synk-ops · 공유 그룹으로 돈다). 표준 입력 = [{ label, rel, b64, mode, dirMode, keep }], 표준 출력 = [[label, 바이트 | "keep"]].
CREDS_SHARED_JS='
import fs from "node:fs"; import path from "node:path"; import crypto from "node:crypto";
const [root] = process.argv.slice(1);
const F = fs.constants; const NOFOLLOW = F.O_NOFOLLOW || 0;
const plan = JSON.parse(fs.readFileSync(0, "utf8"));
const okDir = (d) => { const st = fs.lstatSync(d); if (st.isSymbolicLink() || !st.isDirectory()) throw Error("DIR_NOT_SAFE " + d); };
function dirOf(rel, dirMode) {
  let d = root; okDir(d);
  for (const part of path.posix.dirname(rel).split("/").filter(Boolean)) {
    if (part === "." || part === "..") throw Error("BAD_PATH " + rel);
    d = path.join(d, part);
    try { okDir(d); } catch (e) { if (e.code !== "ENOENT") throw e; fs.mkdirSync(d, { mode: dirMode }); okDir(d); }
  }
  return d;
}
const out = [];
for (const it of plan) {
  const dir = dirOf(it.rel, it.dirMode);
  const base = path.posix.basename(it.rel);
  const dest = path.join(dir, base);
  const buf = Buffer.from(it.b64, "base64");
  const tmp = path.join(dir, "." + base + "." + crypto.randomBytes(6).toString("hex") + ".tmp");
  const fd = fs.openSync(tmp, F.O_WRONLY | F.O_CREAT | F.O_EXCL | NOFOLLOW, it.mode);
  try { fs.writeFileSync(fd, buf); fs.fchmodSync(fd, it.mode); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
  try {
    if (!it.keep) { fs.renameSync(tmp, dest); out.push([it.label, buf.length]); continue; }
    try { fs.linkSync(tmp, dest); out.push([it.label, buf.length]); } catch (e) {
      if (e.code === "EEXIST") { out.push([it.label, "keep"]); continue; }
      if (!["EPERM", "ENOTSUP", "EOPNOTSUPP", "ENOSYS", "EXDEV", "EMLINK"].includes(e.code)) throw e;
      let fd2;
      try { fd2 = fs.openSync(dest, F.O_WRONLY | F.O_CREAT | F.O_EXCL | NOFOLLOW, it.mode); } catch (e2) { if (e2.code === "EEXIST") { out.push([it.label, "keep"]); continue; } throw e2; }
      try { fs.writeFileSync(fd2, buf); fs.fchmodSync(fd2, it.mode); fs.fsyncSync(fd2); } finally { fs.closeSync(fd2); }
      out.push([it.label, buf.length]);
    }
  } finally { fs.rmSync(tmp, { force: true }); }
}
process.stdout.write(JSON.stringify(out) + "\n");
'

install_creds() {
  local b64=${SYNK_CREDS_B64:-}
  unset SYNK_CREDS_B64
  [[ "$b64" =~ ^[A-Za-z0-9+/]+={0,2}$ ]] || die "자격 묶음이 오지 않았다"
  install -d -o root -g "$SHARED" -m 0750 "$ETC"
  install -d -o root -g root -m 0700 "$SECRETS"
  local rc=0 runner
  runner=$(printf '["runuser","-u","synk-ops","-g","%s","--","%s"]' "$SHARED" "$OPT/bin/node")
  printf '%s' "$b64" | base64 -d | "$OPT/bin/node" --input-type=module -e "$CREDS_JS" "$ROOT" "$ETC" "$runner" "$CREDS_SHARED_JS" || rc=$?
  unset b64
  [ "$rc" = 0 ] || die "자격을 넣지 못했다(끝 코드 $rc — 3이면 묶음 검사에서 걸려 아무 파일도 쓰지 않았다)"
}

# 주 노드의 보내기 공개키를 synk-ops-ingest에 forced-command로 건다. 주 노드 주소(사설 · 공인 고정 주소)에서만, 포워딩 · pty 없이.
install_ingest_key() {
  local pub
  pub=$(printf '%s' "${1:-}" | base64 -d 2>/dev/null) || die "공개키를 풀지 못했다"
  [[ "$pub" =~ ^ssh-ed25519\ [A-Za-z0-9+/=]{60,80}$ ]] || die "공개키 꼴이 틀리다(ssh-ed25519만 받는다)"
  [ -x "$INGEST_CMD" ] || die "받기 스크립트가 없다: $INGEST_CMD (--실행 먼저)"
  local ak=/var/lib/synk-ops-ingest/.ssh/authorized_keys conf=/etc/ssh/sshd_config.d/60-synk-ops-ingest.conf
  # 바꾸기 전 두 파일을 백업한다(없으면 없었다는 표시). sshd -t가 실패하면 두 파일 모두 설치 전 그대로 되돌린다(GPT GC8).
  local bk f
  bk=$(mktemp -d /root/.synk-ops-ingest-backup.XXXXXXXX)
  for f in "$ak" "$conf"; do
    [ -L "$f" ] && { rm -rf -- "$bk"; die "고리가 끼어 있다: $f"; }
    if [ -e "$f" ]; then cp -a -- "$f" "$bk/$(basename "$f")"; else : > "$bk/$(basename "$f").absent"; fi
  done
  restore_ingest() {
    local f b
    for f in "$ak" "$conf"; do
      b="$bk/$(basename "$f")"
      rm -f -- "$f.new"
      if [ -e "$b.absent" ]; then rm -f -- "$f"
      elif [ -e "$b" ]; then cp -a -- "$b" "$f.restore" && mv -f -- "$f.restore" "$f"; fi
    done
    rm -rf -- "$bk"
  }
  printf 'from="%s",command="%s",restrict,no-port-forwarding,no-X11-forwarding,no-agent-forwarding,no-pty %s synk-ops-primary\n' "$INGEST_FROM" "$INGEST_CMD" "$pub" > "$ak.new"
  chown root:synk-ops-ingest "$ak.new"; chmod 0640 "$ak.new"; mv -f "$ak.new" "$ak"
  # sshd 쪽에서도 이 사용자는 받기 스크립트 하나만 돈다(Debian 12는 sshd_config.d를 읽는다).
  if [ -d /etc/ssh/sshd_config.d ]; then
    cat > "$conf.new" <<EOF
# SYNK 서버 운영 자동화: 주 노드 게시 성과 스냅샷 받기 전용 사용자(tools/서버자동화/서버준비.sh)
Match User synk-ops-ingest
    AuthenticationMethods publickey
    PasswordAuthentication no
    KbdInteractiveAuthentication no
    AllowTcpForwarding no
    AllowAgentForwarding no
    X11Forwarding no
    PermitTTY no
    PermitTunnel no
    ForceCommand $INGEST_CMD
EOF
    mv -f "$conf.new" "$conf"
    sshd -t || { restore_ingest; die "sshd 설정 검사가 실패해 authorized_keys와 sshd 설정을 설치 전 그대로 되돌렸다"; }
    systemctl reload ssh 2>/dev/null || systemctl reload sshd 2>/dev/null || true
  fi
  rm -rf -- "$bk"
  if grep -Eqi '^\s*AllowUsers\b' /etc/ssh/sshd_config /etc/ssh/sshd_config.d/*.conf 2>/dev/null && ! grep -Eqi '^\s*AllowUsers\b.*synk-ops-ingest' /etc/ssh/sshd_config /etc/ssh/sshd_config.d/*.conf 2>/dev/null; then
    say "주의: sshd AllowUsers에 synk-ops-ingest가 없다 — 더해야 받는다"
  fi
  say "ingest key installed (from=$INGEST_FROM)"
}

host_key() { say "HOSTKEY=$(cut -d' ' -f1,2 /etc/ssh/ssh_host_ed25519_key.pub)"; }

# 도는 synk-ops-*.service(activating · active · deactivating)가 모두 끝날 때까지 2초마다 본다. → 0 끝남 · 1 시한 넘김
wait_services() {
  local limit=${1:-600} waited=0 busy
  while :; do
    # 목록을 못 읽으면(D-Bus 오류 등) 도는 작업이 끝났는지 알 수 없다 — 삼키지 않고 멈춘다(GPT GC4).
    busy=$(systemctl list-units --no-legend --plain --all --state=activating,active,deactivating,reloading 'synk-ops-*.service') || die "SYSTEMCTL_LIST_FAILED: 도는 작업을 확인하지 못해 설치를 멈췄다"
    busy=$(printf '%s\n' "$busy" | awk '{print $1}' | tr '\n' ' ')
    busy=${busy% }
    busy=${busy# }
    [ -z "$busy" ] && return 0
    if [ "$waited" -ge "$limit" ]; then say "아직 도는 단위: $busy"; return 1; fi
    [ $((waited % 30)) = 0 ] && say "도는 작업이 끝나기를 기다림(${waited}초): $busy"
    sleep 2; waited=$((waited + 2))
  done
}

# 타이머를 멈춘 뒤 이미 돌고 있는 작업이 끝날 때까지 기다린다(최대 600초). 앱 고리 교체 · 리포 reset과 겹치지 않게(GPT GB2).
# 시한 안에 끝나지 않으면 off.install을 그대로 둔 채(새 회차는 시작하지 않는다) 실패로 멈춘다.
# off.install은 꺼짐 표시(off) 유무와 상관없이 늘 둔다(3차 GB1) — 꺼진 상태에서 설치가 실패해도 --켜기가 off.install을 보고 막는다.
# 설치 전에 이미 꺼져 있었으면 off.install 본문에 was-off를 적어 두고, resume은 그때 off를 남긴 채 off.install만 지운다.
# 앞 설치가 남긴 off.install이 있으면 그 본문(설치 전 상태)을 그대로 둔다.
pause_install() {
  if [ ! -e "$ETC/off.install" ]; then
    local was_off=0
    [ -e "$ETC/off" ] && was_off=1
    mark_off off.install
    if [ "$was_off" = 1 ]; then echo was-off > "$ETC/off.install"; fi
  fi
  mark_off off
  local t; t=$(timers); if [ -n "$t" ]; then systemctl stop $t 2>/dev/null || true; fi
  wait_services "${SYNK_OPS_PAUSE_WAIT:-600}" || die "도는 작업이 600초 안에 끝나지 않아 설치를 멈췄다(off.install은 그대로 — 작업이 끝난 뒤 --실행을 다시 하면 이어서 켠다)"
  say "멈춤(설치 중)"
}

resume_install() {
  if [ -e "$ETC/off.install" ] && grep -qx 'was-off' "$ETC/off.install" 2>/dev/null; then
    rm -f "$ETC/off.install"
    say "꺼진 채 둠($ETC/off — 설치 전에 꺼져 있었다)"
  elif [ -e "$ETC/off.install" ]; then
    rm -f "$ETC/off" "$ETC/off.install"
    local u
    for u in $(timers); do
      if systemctl is-enabled --quiet "$u" 2>/dev/null; then systemctl start "$u" || die "다시 켜지 못했다: $u"; fi
    done
    say "다시 켬(설치 전에 켜 둔 타이머)"
  elif [ -e "$ETC/off" ]; then
    say "꺼진 채 둠($ETC/off)"
  fi
}

enable_all() {
  local missing=() n
  for n in "${CRED_NAMES[@]}"; do [ -s "$SECRETS/$n" ] || missing+=("$n"); done
  [ ${#missing[@]} = 0 ] || say "주의: 자격이 없다(그 단위는 시작에 실패한다): ${missing[*]} — --자격올리기 먼저"
  # 앞 설치가 끝나지 않았으면(off.install — 커밋 대조 실패 · 중간 실패) 켜지 않는다. off.install은 --실행이 끝까지 마칠 때만 지운다(GPT GC1).
  [ -e "$ETC/off.install" ] && die "앞 설치가 끝나지 않았다($ETC/off.install) — --실행을 끝까지 마친 뒤 켜세요"
  local t; t=$(timers)
  [ -n "$t" ] || die "켤 타이머가 없다(--실행 먼저)"
  # media-gc는 VM 서비스 계정 없이 이 파일로만 인증한다 — 없으면 경고 뒤 켜지 않고 멈춘다(GC2, 인증 불가능한 타이머를 켜지 않게).
  if printf '%s\n' $t | grep -qx 'synk-ops-media-gc.timer'; then
    [ -s "$SECRETS/gcs-media-gc.json" ] || die "GCS_SA_MISSING: $SECRETS/gcs-media-gc.json 없음 — PC에서 --자격올리기(~/SYNK_보안/gcs_media_gc_standby.json) 먼저"
  fi
  rm -f "$ETC/off"
  systemctl enable --now $t
  say "켜짐"
}

disable_all() {
  # off.install은 지우지 않는다 — 끈 뒤 켜기로 끝나지 않은 설치를 넘어가지 않게(GPT GC1).
  mark_off off
  local t; t=$(timers)
  if [ -n "$t" ]; then systemctl disable --now $t 2>/dev/null || true; fi
  systemctl stop 'synk-ops-*.service' 2>/dev/null || true
  say "꺼짐($ETC/off)"
}

run_now() {
  local name=${1:-} limit=${2:-3600}
  [[ "$name" =~ ^[a-z][a-z0-9-]{1,40}$ ]] || die "단위 이름 꼴이 틀리다"
  [[ "$limit" =~ ^[0-9]{2,5}$ ]] || die "시한 꼴이 틀리다"
  local unit="synk-ops-$name.service"
  [ -e "$UNITS/$unit" ] || die "없는 단위: $unit"
  local rc=0
  timeout "$limit" systemctl start "$unit" || rc=$?
  say "== $unit (start 끝 코드 $rc)"
  systemctl show "$unit" -p Result -p ExecMainStatus -p ActiveState --no-pager || true
  say "== 최근 기록 20줄"
  journalctl -u "$unit" --no-pager -n 20 -o cat 2>/dev/null | tail -20 || true
  return "$rc"
}

status_all() {
  say "== 사용자"
  local u; for u in synk-ops synk-ops-ingest "$PULL_USER" "$ARGON_USER"; do printf '%s: %s\n' "$u" "$(id -u "$u" 2>/dev/null || echo 없음)"; done
  printf '%s: %s\n' "$SHARED" "$(getent group "$SHARED" | cut -d: -f3 || echo 없음)"
  say "== 폴더"
  stat -c '%A %U:%G %n' "$ROOT" "$ROOT"/* "$ROOT"/exports/* "$ETC" "$SECRETS" 2>/dev/null || true
  printf '%s: %s\n' "$EXPORT_GROUP" "$(getent group "$EXPORT_GROUP" | cut -d: -f3,4 || echo 없음)"
  [ -e "$ETC/off" ] && say "꺼짐 표시 있음($ETC/off)"
  [ -e "$ETC/off.install" ] && say "설치가 끝나지 않아 멈춰 있음(--실행을 다시 하면 켠다)"
  say "== 자격(값은 보이지 않음)"
  local n; for n in "${CRED_NAMES[@]}"; do
    if [ -s "$SECRETS/$n" ]; then printf '%s: 있음 %s\n' "$n" "$(stat -c '%a %U:%G' "$SECRETS/$n")"; else printf '%s: 없음\n' "$n"; fi
  done
  [ -s "$ROOT/home-metrics/.synk/account-metrics/config.json" ] && say "account-metrics config: 있음" || say "account-metrics config: 없음"
  for n in 신청현황.json 통합목록.json 자격판정.json; do [ -s "$ROOT/contest/$n" ] && say "contest/$n: 있음" || say "contest/$n: 없음"; done
  [ -s /var/lib/synk-ops-ingest/.ssh/authorized_keys ] && say "ingest 키: 있음" || say "ingest 키: 없음"
  [ -s "$PULL_HOME/.ssh/authorized_keys" ] && say "받기 열쇠: 있음 $(stat -c '%a %U:%G' "$PULL_HOME/.ssh/authorized_keys")" || say "받기 열쇠: 없음(--받기열쇠)"
  [ -s "$ROOT/inbox/post-perf-snapshot.json" ] && say "스냅샷: $(stat -c '%y' "$ROOT/inbox/post-perf-snapshot.json" | cut -d. -f1)" || say "스냅샷: 없음"
  say "== 도구"
  printf 'node: %s\n' "$("$OPT/bin/node" --version 2>/dev/null || echo 없음)"
  printf 'app: %s\n' "$(readlink -f "$OPT/app" 2>/dev/null || echo 없음)"
  printf 'yt-dlp: %s\n' "$("$OPT/venv/bin/yt-dlp" --version 2>/dev/null || echo 없음)"
  printf 'parse5: %s\n' "$("$OPT/bin/node" -p "require('$ROOT/node_modules/parse5/package.json').version" 2>/dev/null || echo 없음)"
  if [ -d "$ROOT/repo/.git" ]; then
    printf 'repo: %s\n' "$(git -c safe.directory="$ROOT/repo" -C "$ROOT/repo" log -1 --format='%h %cI' 2>/dev/null || echo 읽기 실패)"
  else say "repo: 없음"; fi
  say "== 타이머"
  systemctl list-timers --all --no-pager 'synk-ops-*' 2>/dev/null | head -20 || true
  say "== 최근 실행(state/runs)"
  local f
  for f in "$ROOT"/state/runs/*.json; do
    [ -e "$f" ] || continue
    "$OPT/bin/node" -e 'const j=JSON.parse(require("fs").readFileSync(process.argv[1],"utf8"));console.log(`${j.id}: ${j.lastStatus}${j.lastCode?" "+j.lastCode:""} · 마지막 ${j.lastRunAt} · 성공 ${j.lastSuccessAt||"없음"} · 잇단 실패 ${j.consecutiveFailures}`)' "$f" 2>/dev/null || true
  done
  say "== 최근 실패 단위"
  systemctl list-units --failed --no-pager --plain 'synk-ops-*' 2>/dev/null | head -8 || true
  say "== 디스크"
  du -sh "$ROOT" 2>/dev/null || true
  df -h / | tail -1
}

# 설치 · 켜기 · 끄기 · 자격 넣기를 노드 전체에서 하나씩만 돌린다(GPT GC3). 잠금은 이 셸이 끝날 때 풀린다.
install_lock() {
  exec 9>/run/synk-ops-install.lock
  flock -w 30 9 || die "INSTALL_LOCKED: 다른 설치 · 켜기 · 끄기가 돌고 있다(30초 기다림)"
}

# 한 번의 SSH 호출로 전체 설치를 잠금 안에서 끝까지 한다(GPT GC3):
# 멈춤 → 준비 → 앱 → 의존성 → 단위 → 리포(PC 커밋 대조) → 다시 켬 → (enable이면) 켜기. 중간에 실패하면 off.install을 둔 채 멈춘다.
# deploy <묶음> <sha256> <커밋 | none> [enable] [ignore-remote]
deploy_all() {
  local bundle=${1:-} sha=${2:-} commit=${3:-} enable=0 ignore="" f
  [ $# -ge 3 ] && shift 3 || die "deploy <묶음> <sha256> <커밋|none> [enable] [ignore-remote]"
  [[ "$bundle" =~ ^/tmp/synk-ops-bundle-[a-f0-9]{12}\.json$ ]] || die "묶음 자리 꼴이 틀리다"
  [[ "$sha" =~ ^[0-9a-f]{64}$ ]] || die "sha256 꼴이 틀리다"
  [ "$commit" = none ] && commit=""
  for f in "$@"; do
    case "$f" in enable) enable=1 ;; ignore-remote) ignore=ignore-remote ;; *) die "모르는 deploy 깃발: $f" ;; esac
  done
  DEPLOY_BUNDLE="$bundle"
  trap 'rm -f -- "${DEPLOY_BUNDLE:-}"' EXIT
  # 받기 공개키가 왔으면 바꾸기 전에 꼴부터 본다(틀리면 아무것도 바꾸지 않고 멈춘다).
  if [ -n "${SYNK_PULL_PUBKEY_B64:-}" ]; then pull_key_text "$SYNK_PULL_PUBKEY_B64" >/dev/null || die "받기 공개키의 꼴이 틀리다"; fi
  pause_install
  ensure_users; ensure_dirs; ensure_node; ensure_venv; say "준비 끝"
  install_app "$bundle" "$sha" "$commit"
  # 강제 명령이 가리키는 읽기 프로그램(app 안)이 깔린 뒤에 받기 열쇠를 심는다(GA6).
  if [ -n "${SYNK_PULL_PUBKEY_B64:-}" ]; then install_pull_key; fi
  install_units
  init_repo "$commit" "$ignore"
  resume_install
  if [ "$enable" = 1 ]; then enable_all; fi
  say "deploy 끝"
}

case "$cmd" in
  deploy)         install_lock; deploy_all "$@" ;;
  prepare)        install_lock; ensure_users; ensure_dirs; ensure_node; ensure_venv; say "준비 끝" ;;
  upgrade-ytdlp)  install_lock; SYNK_OPS_UPGRADE_YTDLP=1; ensure_venv ;;
  pause)          install_lock; pause_install ;;
  resume)         install_lock; resume_install ;;
  install-app)    install_lock; install_app "$1" "$2" "${3:-}" ;;
  install-units)  install_lock; install_units ;;
  init-repo)      install_lock; init_repo "${1:-}" "${2:-}" ;;
  install-creds)  install_lock; install_creds ;;
  install-ingest-key) install_lock; install_ingest_key "${1:-}" ;;
  check-ingest)   check_ingest ;;
  install-pull-key) install_lock; install_pull_key ;;
  host-key)       host_key ;;
  run-now)        run_now "${1:-}" "${2:-}" ;;
  enable)         install_lock; enable_all ;;
  disable)        install_lock; disable_all ;;
  status)         status_all ;;
  *) die "명령: deploy <묶음> <sha256> <커밋|none> [enable] [ignore-remote] | prepare | upgrade-ytdlp | pause | resume | install-app <묶음> <sha256> [커밋] | install-units | init-repo [커밋] [ignore-remote] | install-creds(SYNK_CREDS_B64) | install-ingest-key <b64 공개키> | check-ingest | install-pull-key(SYNK_PULL_PUBKEY_B64) | host-key | run-now <이름> [초] | enable | disable | status" ;;
esac
