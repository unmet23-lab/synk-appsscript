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
EXPORT_GROUP=synk-auto-export
PULL_USER=synk-auto-pull
PULL_HOME=/var/lib/synk-auto-pull
SECRETS=$ETC/secrets
# install_units가 이번에 새로 깐(설치 직전 $UNITS에 없던) 타이머 · 경로 단위 목록. resume_install이 켜진 서버면 이것도 enable --now로 켠다.
# /run에 두어 설치가 중간에 멈춰도 다음 --실행이 이어서 켜고, 재부팅하면 사라진다.
NEW_TIMERS=/run/synk-auto-new-timers
REPO_URL=https://github.com/unmet23-lab/synk-appsscript.git
NODE_MAJOR=v24
CRED_NAMES=(workspace.json telegram.env tip-ledger.json tip-ledger-status.json rsi-upload-token.json claude-keys.json mail-accounts.json)

say() { printf '%s\n' "$*"; }
die() { printf 'ERROR %s\n' "$*" >&2; exit 1; }
[ "$(id -u)" = 0 ] || die "root로 불러야 한다"

cmd=${1:-}
[ $# -gt 0 ] && shift

timers() { find "$UNITS" -maxdepth 1 \( -name 'synk-auto-*.timer' -o -name 'synk-auto-*.path' \) -printf '%f\n' 2>/dev/null | sort || true; }

# 세 사용자를 나눈다(GA2): 가벼운 일 synk-auto, Claude가 도는 synk-auto-agent, 메일만 보는 synk-auto-mail. sudo · docker 그룹에는 넣지 않는다.
# 공유 그룹은 단위의 SupplementaryGroups로만 준다. 내보내기 읽기 그룹에는 PC 받기만 하는 synk-auto-pull 하나만 넣는다(GC2).
ensure_users() {
  local g u
  for g in "$SHARED" "$EXPORT_GROUP"; do getent group "$g" >/dev/null || groupadd --system "$g"; done
  for u in "$BASE" "$AGENT" "$MAIL"; do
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

# 폴더는 tmpfiles 한 장으로 정한다. 부모는 root 것으로 두어 한 서비스 사용자가 다른 사용자의 칸을 바꿔치지 못하게 한다.
# mail-sweep은 0750에 setgid를 더한 2750이다: 새 파일이 synk-auto-export 그룹을 물려받아야 PC가 읽는다.
ensure_dirs() {
  local p
  for p in "$ROOT" "$ROOT"/{repo,state,data,exports,work} "$ETC" "$SECRETS" "$OPT"; do
    [ -L "$p" ] && die "고리가 끼어 있다: $p (손대지 않고 멈춤)"
  done
  cat > /etc/tmpfiles.d/synk-auto.conf.new <<EOF
# SYNK 자동화 서버(tools/자동화서버/서버준비.sh가 쓴다). 고치지 말고 설치.mjs --실행으로 다시 쓴다.
d $ROOT 0751 root $SHARED -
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
d $ROOT/data/path-refresh 0750 $AGENT $AGENT -
d $ROOT/work 0700 $AGENT $AGENT -
d $ROOT/exports 0751 root $EXPORT_GROUP -
d $ROOT/exports/patches 2750 $AGENT $EXPORT_GROUP 60d
d $ROOT/exports/design 2750 $BASE $EXPORT_GROUP 60d
d $ROOT/exports/rsi 2750 $AGENT $EXPORT_GROUP -
d $ROOT/exports/mail-sweep 2750 $MAIL $EXPORT_GROUP 30d
d $ROOT/exports/qa 2750 $BASE $EXPORT_GROUP 60d
d $ROOT/exports/name-queue 2750 $BASE $EXPORT_GROUP 60d
d $ETC 0750 root $SHARED -
d $SECRETS 0700 root root -
# 전원이 꺼져 남은 잠금은 켤 때 치운다.
r! $ROOT/state/*.lock
r! $ROOT/state/*.lock.reap
EOF
  mv -f /etc/tmpfiles.d/synk-auto.conf.new /etc/tmpfiles.d/synk-auto.conf
  systemd-tmpfiles --create /etc/tmpfiles.d/synk-auto.conf
  # 세 사용자가 함께 덧붙이는 기록. 먼저 만들어 두어 누가 처음 쓰든 막히지 않게 한다(CC4).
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
  local o; for o in off off.install; do [ -e "$ETC/$o" ] && { chown root:root "$ETC/$o"; chmod 0644 "$ETC/$o"; }; done
  # SNS 댓글 실제 게시 스위치(GC1 · CC4). root만 고칠 수 있게 둔다 — 서비스 사용자가 공개 답글을 켜지 못한다.
  [ -e "$ETC/sns-comment-mode" ] && { chown root:root "$ETC/sns-comment-mode"; chmod 0644 "$ETC/sns-comment-mode"; }
  install -d -o root -g root -m 0755 "$OPT" "$OPT/bin" "$OPT/releases"
  # 작업 사본과 리포의 도구가 위로 올라가며 npm 패키지를 찾는다.
  if [ -L "$ROOT/node_modules" ] || [ ! -e "$ROOT/node_modules" ]; then ln -sfn "$OPT/cli/node_modules" "$ROOT/node_modules"; fi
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

# npm 도구(Claude CLI · Playwright · parse5 · esbuild)와 파이썬 venv(yt-dlp · whisper). 이미 있으면 건너뛴다. 빠진 채로는 설치를 끝내지 않는다.
ensure_tools() {
  local npm=("$OPT/bin/npm" --prefix "$OPT/cli" --no-fund --no-audit --loglevel=error)
  export PATH="$OPT/bin:$PATH"
  install -d -m 0755 "$OPT/cli" "$OPT/playwright"
  [ -s "$OPT/cli/package.json" ] || echo '{"private":true}' > "$OPT/cli/package.json"
  local want=() n
  for n in @anthropic-ai/claude-code playwright parse5 esbuild; do [ -d "$OPT/cli/node_modules/$n" ] || want+=("$n"); done
  [ ${#want[@]} = 0 ] || "${npm[@]}" install "${want[@]}" >/dev/null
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
        if (typeof f.path !== "string" || f.path.split("/").some((x) => x === ".." || x === "" || x === ".") || !/^tools\/(자동화서버|lib)\//.test(f.path)) throw Error("BAD_PATH " + f.path);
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
  for u in "$BASE" "$AGENT" "$MAIL" "$PULL_USER"; do printf '%s: %s\n' "$u" "$(id "$u" 2>/dev/null || echo 없음)"; done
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
  pause_install
  ensure_users; ensure_dirs; ensure_swap; ensure_packages; ensure_node; ensure_tools; ensure_dirs; say "준비 끝"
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
  install-creds)  install_lock; install_creds ;;
  install-pull-key) install_lock; install_pull_key ;;
  host-key)       host_key ;;
  run-now)        run_now "${1:-}" "${2:-}" "${3:-}" ;;
  enable)         install_lock; enable_all ;;
  disable)        install_lock; disable_all ;;
  status)         status_all ;;
  *) die "명령: deploy <묶음> <sha256> <커밋|none> [enable] [ignore-remote] | install-creds(SYNK_CREDS_B64) | install-pull-key(SYNK_PULL_PUBKEY_B64) | host-key | run-now <이름> [초] [단위] | enable | disable | status" ;;
esac
