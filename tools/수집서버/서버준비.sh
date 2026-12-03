#!/usr/bin/env bash
# 수집 서버(예비 노드 synk-company-2) 준비 — PC의 `node tools/수집서버/설치.mjs`가 이 글을 ssh 표준 입력으로 보내
# `sudo bash -s -- <명령> …`으로 돌린다. 서버에 이 파일을 두지 않는다. 여러 번 불러도 같다(멱등).
# 설계: docs/수집서버_24시간_설계.md 6-3 · 6-4 · 6-5. 비밀값(판 올리기 토큰)은 화면에 내지 않고 해시만 낸다.
set -euo pipefail
umask 022
export LANG=C.UTF-8 TZ=Asia/Seoul

ROOT=/srv/synk-collect
OPT=/opt/synk-collect
ETC=/etc/synk-collect
UNITS=/etc/systemd/system
ARGON_USER=synk-argon-ultra
ARGON_HOME=/var/lib/synk-argon-77yuhbs
ARGON_NODE=/opt/synk-argon-77yuhbs/bin/node
LOGIN_LOGS=/run/synk-collect-login
TIMERS=(synk-collect-lane@gpt.timer synk-collect-lane@grok.timer synk-collect-lane@docs.timer synk-collect-screen.timer synk-collect-push.timer)
PATHS=(synk-collect-screen.path)

say() { printf '%s\n' "$*"; }
die() { printf 'ERROR %s\n' "$*" >&2; exit 1; }
# GPT 줄 사용자 홈 안은 그 사용자가 바꿀 수 있는 자리라, root가 직접 쓰지 않고 그 사용자 권한으로만 쓴다(링크를 따라 홈 밖에 쓰지 않게).
as_gpt() { runuser -u synk-collect-gpt -- "$@"; }
# 새 로그인을 검사하는 동안 둔 폴더(install_gpt_auth). 어디서 끝나든 지운다.
GPT_STAGE=
drop_gpt_stage() { if [ -n "$GPT_STAGE" ]; then as_gpt rm -rf -- "$GPT_STAGE" || true; GPT_STAGE=; fi; }
[ "$(id -u)" = 0 ] || die "root로 불러야 한다"

cmd=${1:-}
[ $# -gt 0 ] && shift

# 사용자: 수집함 주인(synk-collect), 도구마다 하나(gpt · grok). docs 줄은 지금의 synk-argon-ultra(gws 로그인)를 쓴다.
# 묶음 그룹 synk-collect-lanes는 단위의 SupplementaryGroups로만 준다(/etc/group 회원을 늘리지 않아 05:00 조사 서비스에는 붙지 않는다).
ensure_users() {
  getent group synk-collect-lanes >/dev/null || groupadd --system synk-collect-lanes
  local u
  for u in synk-collect synk-collect-gpt synk-collect-grok; do
    if ! id -u "$u" >/dev/null 2>&1; then
      useradd --system --user-group --home-dir "/var/lib/$u" --create-home --shell /usr/sbin/nologin "$u"
    fi
    install -d -o "$u" -g "$u" -m 0700 "/var/lib/$u"
  done
  id -u "$ARGON_USER" >/dev/null 2>&1 || die "$ARGON_USER 사용자가 없다(05:00 조사 설치가 먼저다)"
}

ensure_dirs() {
  # root가 권한을 거는 자리에 고리(심볼릭 링크)가 끼어 있으면 멈춘다. 선별 사용자는 뿌리와 inbox의 항목을 바꿀 수 있어서,
  # 고리를 따라가 다른 파일의 주인 · 권한을 바꾸지 않게 한다.
  local p
  for p in "$ROOT" "$ROOT/inbox" "$ROOT/judge" "$ROOT/inbox/gpt" "$ROOT/inbox/grok" "$ROOT/inbox/docs" "$ROOT/state" \
           "$ROOT/judge/pending" "$ROOT/raw" "$ROOT/cards" "$ROOT/cases" "$ROOT/outbox" "$ROOT/exports" "$ROOT/inbox/.ready" "$ETC"; do
    [ -L "$p" ] && die "고리가 끼어 있다: $p (손대지 않고 멈춤)"
  done
  # 뿌리는 0751: PC 받기(synk 사용자)가 exports/까지만 지나가게 한다. 다른 칸은 0750 이하로 막힌다.
  install -d -o synk-collect -g synk-collect-lanes -m 0751 "$ROOT"
  install -d -o synk-collect -g synk-collect-lanes -m 0750 "$ROOT/inbox" "$ROOT/judge"
  # 줄마다 제 받은 편지함 하나만 쓴다. setgid로 파일 그룹이 synk-collect가 되어 선별이 읽고 옮긴다.
  install -d -o synk-collect-gpt -g synk-collect -m 2770 "$ROOT/inbox/gpt"
  install -d -o synk-collect-grok -g synk-collect -m 2770 "$ROOT/inbox/grok"
  install -d -o "$ARGON_USER" -g synk-collect -m 2770 "$ROOT/inbox/docs"
  chmod 2770 "$ROOT/inbox/gpt" "$ROOT/inbox/grok" "$ROOT/inbox/docs"
  # 줄 상태는 함께 쓰는 sticky 폴더다: 남의 파일은 덮거나 지우지 못한다.
  install -d -o synk-collect -g synk-collect-lanes -m 3770 "$ROOT/state"
  chmod 3770 "$ROOT/state"
  install -d -o synk-collect -g synk-collect-lanes -m 2750 "$ROOT/judge/pending"
  chmod 2750 "$ROOT/judge/pending"
  local d
  for d in raw cards cases outbox; do install -d -o synk-collect -g synk-collect -m 0750 "$ROOT/$d"; done
  install -d -o synk-collect -g synk-collect -m 0755 "$ROOT/exports"
  if [ ! -e "$ROOT/inbox/.ready" ]; then install -o synk-collect -g synk-collect-lanes -m 0660 /dev/null "$ROOT/inbox/.ready"; fi
  [ -f "$ROOT/inbox/.ready" ] && [ ! -L "$ROOT/inbox/.ready" ] || die "inbox/.ready가 보통 파일이 아니다"
  chown -h synk-collect:synk-collect-lanes "$ROOT/inbox/.ready"; chmod 0660 "$ROOT/inbox/.ready"
  install -d -o root -g synk-collect-lanes -m 0750 "$ETC"
  install -d -o root -g root -m 0755 "$OPT" "$OPT/bin" "$OPT/releases"
}

ensure_node() {
  [ -x "$ARGON_NODE" ] || die "node가 없다: $ARGON_NODE"
  if ! cmp -s "$ARGON_NODE" "$OPT/bin/node" 2>/dev/null; then
    install -o root -g root -m 0755 "$ARGON_NODE" "$OPT/bin/node.new" && mv -f "$OPT/bin/node.new" "$OPT/bin/node"
  fi
}

# 판 올리기 토큰: 이 서버에서 한 번 만들고 root 0600으로 둔다. 원문은 어디에도 찍지 않는다. 주 노드에는 해시만 넣는다.
# 32바이트를 base64url로 적어 늘 43자다(글자를 지우지 않는다). 이미 있는 토큰은 건드리지 않는다.
ensure_token() {
  if [ ! -s "$ETC/push.token" ]; then
    local t
    t=$(head -c 32 /dev/urandom | base64 -w0 | tr '+/' '-_' | tr -d '=\n')
    [ ${#t} -eq 43 ] || die "토큰을 만들지 못했다"
    ( umask 077; printf '%s' "$t" > "$ETC/push.token.new" ) && mv -f "$ETC/push.token.new" "$ETC/push.token"
    unset t
  fi
  chown root:root "$ETC/push.token"; chmod 0600 "$ETC/push.token"
}

token_hash() {
  [ -s "$ETC/push.token" ] || die "토큰이 아직 없다(--실행 먼저)"
  say "PUSH_TOKEN_SHA256=$(sha256sum < "$ETC/push.token" | cut -d' ' -f1)"
}

# 설정 검사(node): 허용한 키와 값 꼴만 받는다(README 「설정」의 키). 모르는 키(예: tokens · refresh_token)는 5, 값 꼴이 틀리면 6,
# 꼴이 아니면 3, 비밀값 꼴이 보이면 4로 끝낸다. 값은 찍지 않고, 걸린 키는 짧고 평범한 이름일 때만 찍는다. 시험이 이 원문을 꺼내 돌린다.
CONFIG_CHECK_JS='
let j;
try { j = JSON.parse(require("fs").readFileSync(process.argv[1], "utf8")); } catch { process.exit(3); }
const bad = (code, key) => { if (key && /^[A-Za-z0-9_.-]{1,40}$/.test(key)) console.error("KEY=" + key); process.exit(code); };
const obj = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const only = (o, keys, at) => { for (const k of Object.keys(o)) if (!keys.includes(k)) bad(5, at + k); };
if (!obj(j)) bad(3);
if (/sk-[A-Za-z0-9]{10}|xai-[A-Za-z0-9]{10}|AIza[0-9A-Za-z_-]{20}|"(token|secret|password|apiKey)"\s*:/i.test(JSON.stringify(j))) bad(4);
only(j, ["workspaceUrl", "sections", "gpt", "grok", "gws", "docs"], "");
const want = (ok, key) => { if (!ok) bad(6, key); };
if ("workspaceUrl" in j) want(typeof j.workspaceUrl === "string" && /^https:\/\/[A-Za-z0-9.-]+(:\d{1,5})?(\/[A-Za-z0-9._~\/-]*)?$/.test(j.workspaceUrl), "workspaceUrl");
if ("sections" in j) want(Array.isArray(j.sections) && j.sections.length <= 4 && j.sections.every((s) => ["contest", "content", "info", "benchmark"].includes(s)), "sections");
if ("gpt" in j) {
  want(obj(j.gpt), "gpt"); only(j.gpt, ["accounts"], "gpt.");
  if ("accounts" in j.gpt) want(Array.isArray(j.gpt.accounts) && j.gpt.accounts.length <= 10 && j.gpt.accounts.every((a) => typeof a === "string" && /^[a-z0-9-]{2,24}$/.test(a)), "gpt.accounts");
}
if ("grok" in j) {
  want(obj(j.grok), "grok"); only(j.grok, ["maxTurns"], "grok.");
  if ("maxTurns" in j.grok) want(Number.isInteger(j.grok.maxTurns) && j.grok.maxTurns >= 1 && j.grok.maxTurns <= 200, "grok.maxTurns");
}
if ("gws" in j) {
  want(obj(j.gws), "gws"); only(j.gws, ["bin"], "gws.");
  if ("bin" in j.gws) want(typeof j.gws.bin === "string" && /^\/[A-Za-z0-9._\/+-]{1,200}$/.test(j.gws.bin) && !j.gws.bin.split("/").includes(".."), "gws.bin");
}
if ("docs" in j) {
  want(obj(j.docs), "docs");
  for (const [k, v] of Object.entries(j.docs)) {
    if (k === "pauseWindows") want(Array.isArray(v) && v.length <= 10 && v.every((w) => Array.isArray(w) && w.length === 2 && w.every((t) => typeof t === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(t))), "docs.pauseWindows");
    else if (!/^[a-z0-9][a-z0-9-]{1,60}$/.test(k)) bad(5, "docs." + k);
    else want(typeof v === "string" && /^[A-Za-z0-9_-]{10,128}$/.test(v), "docs." + k);
  }
}
'

# 설정: PC가 /tmp에 올린 config.json을 받아 root:synk-collect-lanes 0640으로 둔다. 허용한 키 밖이나 비밀값 꼴이면 거절한다.
install_config() {
  local src=$1 rc=0
  [ -s "$src" ] || die "설정 파일이 없다: $src"
  "$OPT/bin/node" -e "$CONFIG_CHECK_JS" "$src" || rc=$?
  [ "$rc" = 0 ] || die "설정 파일을 받지 않았다(끝 코드 $rc: 3 꼴이 아님, 4 비밀값 꼴, 5 모르는 키, 6 값 꼴이 틀림)"
  install -o root -g synk-collect-lanes -m 0640 "$src" "$ETC/config.json.new" && mv -f "$ETC/config.json.new" "$ETC/config.json"
  rm -f "$src"
  say "config.json 바꿈 sha256=$(sha256sum < "$ETC/config.json" | cut -d' ' -f1)"
}

# 코드: PC가 올린 묶음(JSON: {schema, files:[{path, mode, sha256, b64}]})의 전체 sha256을 대조하고 판 폴더에 풀어 app 고리를 바꾼다.
install_app() {
  local bundle=$1 want=$2
  [ -s "$bundle" ] || die "묶음이 없다: $bundle"
  local got; got=$(sha256sum < "$bundle" | cut -d' ' -f1)
  [ "$got" = "$want" ] || die "묶음 sha256이 다르다"
  local id=${want:0:16} dest="$OPT/releases/${want:0:16}"
  if [ ! -d "$dest" ]; then
    install -d -o root -g root -m 0755 "$dest.tmp"
    "$OPT/bin/node" --input-type=module -e '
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
  ln -sfn "$dest" "$OPT/app.new" && mv -Tf "$OPT/app.new" "$OPT/app"
  rm -f "$bundle"
  # 판 폴더는 최근 셋만 남긴다.
  ls -1dt "$OPT"/releases/*/ 2>/dev/null | tail -n +4 | while read -r old; do
    [ "$(readlink -f "$OPT/app")" = "$(readlink -f "$old")" ] || rm -rf -- "$old"
  done
  say "app=$id"
}

install_units() {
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
  local all=(synk-collect-lane@gpt.service synk-collect-lane@grok.service synk-collect-lane@docs.service synk-collect-screen.service synk-collect-push.service)
  for u in "${all[@]}"; do systemctl cat "$u" >/dev/null || die "단위를 못 읽는다: $u"; done
  # 경고는 보이기만 하고, 검증이 실패하면(실행 파일이 없거나 단위를 못 올림) 설치 실패다. 단위의 실행 파일은 node 하나라
  # prepare가 먼저 둔다(codex · grok은 환경 변수로만 넘겨 검증 대상이 아니다).
  local verify rc=0
  verify=$(systemd-analyze verify "${all[@]}" "${TIMERS[@]}" "${PATHS[@]}" 2>&1) || rc=$?
  printf '%s\n' "$verify" | grep -v '^\s*$' | head -20 || true
  [ "$rc" = 0 ] || die "단위 검증이 실패했다(systemd-analyze verify 끝 코드 $rc)"
  say "units installed"
}

# codex: PC가 npm 공식 저장소에서 받은 @openai/codex@<판>-linux-x64 꾸러미(무결성 대조 끝)를 올린다. 여기서 sha512를 다시 대조한다.
install_codex() {
  local tgz=$1 integrity=$2 version=$3
  [ -s "$tgz" ] || die "꾸러미가 없다: $tgz"
  local got; got="sha512-$(openssl dgst -sha512 -binary "$tgz" | base64 -w0)"
  [ "$got" = "$integrity" ] || die "codex 꾸러미 무결성이 다르다"
  local dest="$OPT/codex-$version" tmp; tmp=$(mktemp -d)
  tar -xzf "$tgz" -C "$tmp" package/vendor/x86_64-unknown-linux-musl/bin package/vendor/x86_64-unknown-linux-musl/codex-path package/vendor/x86_64-unknown-linux-musl/codex-resources/bwrap
  rm -rf "$dest.tmp"; mv "$tmp/package/vendor/x86_64-unknown-linux-musl" "$dest.tmp"; rm -rf "$tmp"
  chown -R root:root "$dest.tmp"; chmod -R go-w "$dest.tmp"
  # 바꾸기 전에 실제로 돌릴 GPT 줄 사용자로 --version을 본다(root로 돌리지 않고, 로그인 파일은 읽지 않게 HOME=/tmp).
  local ver rc=0
  ver=$(cd / && as_gpt env HOME=/tmp timeout 60 "$dest.tmp/bin/codex" --version 2>&1) || rc=$?
  if [ "$rc" != 0 ]; then rm -rf "$dest.tmp"; rm -f "$tgz"; die "받은 codex가 --version에서 실패했다(끝 코드 $rc, 바꾸지 않음)"; fi
  rm -rf "$dest"; mv "$dest.tmp" "$dest"
  ln -sfn "$dest" "$OPT/codex.new" && mv -Tf "$OPT/codex.new" "$OPT/codex"
  rm -f "$tgz"
  say "codex: $(printf '%s\n' "$ver" | head -1)"
}

# grok: x.ai 공식 주소(막히면 같은 곳의 GCS)에서 고정한 판을 https로만 받는다. 설치 스크립트를 실행하지 않고 실행 파일만 받는다.
# 받기가 끝까지 성공하고 받은 파일의 --version도 성공했을 때만 실행 파일과 grok 고리를 바꾼다(반쯤 받은 파일로 바꾸지 않는다).
install_grok() {
  local version=$1
  [[ "$version" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || die "그록 판 꼴이 틀리다: $version"
  local dest="$OPT/grok-$version" tmp got=0; tmp=$(mktemp)
  local url
  for url in "https://x.ai/cli/grok-$version-linux-x86_64" "https://storage.googleapis.com/grok-build-public-artifacts/cli/grok-$version-linux-x86_64"; do
    if curl -fsSL --proto '=https' --tlsv1.2 --max-time 300 -o "$tmp" "$url"; then got=1; break; fi
  done
  [ "$got" = 1 ] && [ -s "$tmp" ] || { rm -f "$tmp"; die "그록 실행 파일을 받지 못했다(바꾸지 않음)"; }
  head -c 4 "$tmp" | od -An -c | grep -q 'E   L   F' || { rm -f "$tmp"; die "받은 파일이 리눅스 실행 파일이 아니다"; }
  install -d -o root -g root -m 0755 "$dest"
  install -o root -g root -m 0755 "$tmp" "$dest/grok.new"; rm -f "$tmp"
  local ver rc=0
  ver=$(HOME=/tmp timeout 60 "$dest/grok.new" --version 2>&1) || rc=$?
  if [ "$rc" != 0 ]; then rm -f "$dest/grok.new"; die "받은 그록이 --version에서 실패했다(끝 코드 $rc, 바꾸지 않음)"; fi
  mv -f "$dest/grok.new" "$dest/grok"
  ln -sfn "$dest" "$OPT/grok.new" && mv -Tf "$OPT/grok.new" "$OPT/grok"
  say "grok sha256=$(sha256sum < "$dest/grok" | cut -d' ' -f1)"
  say "grok: $(printf '%s\n' "$ver" | head -1)"
}

# 기기 로그인: 도구 사용자로 따로 띄우고(systemd-run), 주소와 코드가 찍힌 기록을 보여 준다. 승인은 유호님이 브라우저에서 하신다.
login_gpt() {
  local account=${1:-bake1}
  [[ "$account" =~ ^[a-z0-9-]{2,24}$ ]] || die "계정 이름 꼴이 틀리다"
  local home=/var/lib/synk-collect-gpt codex_home="/var/lib/synk-collect-gpt/.codex-$account"
  as_gpt install -d -m 0700 "$codex_home" || die "계정 자리를 만들지 못했다: $codex_home"
  install -d -o root -g root -m 0700 "$LOGIN_LOGS"
  systemctl stop "synk-collect-login-gpt.service" 2>/dev/null || true
  systemctl reset-failed "synk-collect-login-gpt.service" 2>/dev/null || true
  : > "$LOGIN_LOGS/gpt.log"
  systemd-run --quiet --unit=synk-collect-login-gpt --uid=synk-collect-gpt --gid=synk-collect-gpt \
    -p "Environment=HOME=$home" -p "Environment=CODEX_HOME=$codex_home" -p "Environment=LANG=C.UTF-8" \
    -p "Environment=PATH=$OPT/codex/codex-path:/usr/bin:/bin" -p "UnsetEnvironment=OPENAI_API_KEY CODEX_API_KEY" \
    -p "StandardOutput=file:$LOGIN_LOGS/gpt.log" -p "StandardError=file:$LOGIN_LOGS/gpt.log" -p "RuntimeMaxSec=1200" \
    "$OPT/codex/bin/codex" login --device-auth
  show_login gpt
}

login_grok() {
  local home=/var/lib/synk-collect-grok
  install -d -o root -g root -m 0700 "$LOGIN_LOGS"
  systemctl stop "synk-collect-login-grok.service" 2>/dev/null || true
  systemctl reset-failed "synk-collect-login-grok.service" 2>/dev/null || true
  : > "$LOGIN_LOGS/grok.log"
  # --no-auto-update는 하위 명령 앞에 와야 받힌다(grok 1.0.77에서 확인).
  systemd-run --quiet --unit=synk-collect-login-grok --uid=synk-collect-grok --gid=synk-collect-grok \
    -p "Environment=HOME=$home" -p "Environment=LANG=C.UTF-8" -p "Environment=PATH=/usr/bin:/bin" \
    -p "UnsetEnvironment=XAI_API_KEY GROK_API_KEY" \
    -p "StandardOutput=file:$LOGIN_LOGS/grok.log" -p "StandardError=file:$LOGIN_LOGS/grok.log" -p "RuntimeMaxSec=1200" \
    "$OPT/grok/grok" --no-auto-update login --device-auth
  show_login grok
}

show_login() {
  local which=$1 i
  for i in $(seq 1 30); do
    grep -Eqi 'https://|code' "$LOGIN_LOGS/$which.log" 2>/dev/null && break
    sleep 1
  done
  sleep 2
  say "--- $which 로그인 안내(주소와 코드) ---"
  sed -e 's/\x1b\[[0-9;]*[A-Za-z]//g' "$LOGIN_LOGS/$which.log" | grep -v '^\s*$' | head -20
  say "--- 서비스: $(systemctl is-active "synk-collect-login-$which.service" 2>/dev/null || true)"
}

login_status() {
  local a
  for a in /var/lib/synk-collect-gpt/.codex-*; do
    [ -d "$a" ] || continue
    if [ -s "$a/auth.json" ]; then say "gpt $(basename "$a"): 로그인 있음"; else say "gpt $(basename "$a"): 로그인 없음"; fi
  done
  if [ -s /var/lib/synk-collect-grok/.grok/auth.json ]; then say "grok: 로그인 있음"; else say "grok: 로그인 없음"; fi
  say "gpt 로그인 서비스: $(systemctl is-active synk-collect-login-gpt.service 2>/dev/null || true)"
  say "grok 로그인 서비스: $(systemctl is-active synk-collect-login-grok.service 2>/dev/null || true)"
}

# PC에서 받은 GPT 로그인(auth.json)을 그 계정 자리에 넣는다(설치.mjs --로그인 gpt-pc). 파일은 /tmp에 올리지 않고 이 글 앞의
# SYNK_AUTH_B64 한 줄로 같은 표준 입력에 실려 온다(설치가 실패해도 올린 사본이 서버에 남지 않게). 홈 안의 쓰기와 바꾸기는 모두
# 줄 사용자 권한(as_gpt)이다. 새 로그인은 계정 자리 안의 따로 둔 폴더에서 codex login status로 검사한 뒤에만 이름 바꾸기 한 번으로
# 옛 auth.json과 바꾼다. 검사나 바꾸기가 실패하면 옛 로그인은 손대지 않은 채 그대로 남는다.
install_gpt_auth() {
  local account=${1:-bake1} b64=${SYNK_AUTH_B64:-}
  unset SYNK_AUTH_B64
  [[ "$account" =~ ^[a-z0-9-]{2,24}$ ]] || die "계정 이름 꼴이 틀리다"
  [[ "$b64" =~ ^[A-Za-z0-9+/]+={0,2}$ ]] || die "로그인 파일이 오지 않았다"
  local size
  size=$(printf '%s' "$b64" | base64 -d 2>/dev/null | wc -c) || die "로그인 파일을 풀지 못했다"
  if [ "$size" -lt 100 ] || [ "$size" -gt 65536 ]; then die "로그인 파일 크기가 이상하다"; fi
  # 꼴만 본다(값은 찍지 않는다): 갱신 토큰이 있고 API 키가 없는 구독 로그인
  printf '%s' "$b64" | base64 -d | "$OPT/bin/node" -e 'let j;try{j=JSON.parse(require("fs").readFileSync(0,"utf8"))}catch{process.exit(3)}if(!j||typeof j!=="object"||j.OPENAI_API_KEY||!j.tokens||typeof j.tokens.refresh_token!=="string")process.exit(3)' \
    || die "구독 로그인 꼴이 아니다"
  local home=/var/lib/synk-collect-gpt codex_home="/var/lib/synk-collect-gpt/.codex-$account" out rc=0
  systemctl stop "synk-collect-login-gpt.service" 2>/dev/null || true
  as_gpt install -d -m 0700 "$codex_home" || die "계정 자리를 만들지 못했다: $codex_home"
  GPT_STAGE="$codex_home/.auth-new-$(od -An -N6 -tx1 /dev/urandom | tr -d ' \n')"
  trap drop_gpt_stage EXIT
  as_gpt mkdir -m 0700 "$GPT_STAGE" || die "새 로그인 자리를 만들지 못했다"
  printf '%s' "$b64" | base64 -d | as_gpt sh -c 'umask 077 && cat > "$1"' sh "$GPT_STAGE/auth.json" || die "새 로그인을 쓰지 못했다"
  unset b64
  out=$(as_gpt env -i HOME="$home" CODEX_HOME="$GPT_STAGE" LANG=C.UTF-8 PATH="$OPT/codex/codex-path:/usr/bin:/bin" \
    timeout 60 "$OPT/codex/bin/codex" login status 2>&1) || rc=$?
  out=$(printf '%s\n' "$out" | sed -e 's/\x1b\[[0-9;]*[A-Za-z]//g' | grep -v '@' | head -3 || true)
  [ "$rc" = 0 ] || die "새 로그인 검사가 실패했다(끝 코드 $rc, 옛 로그인은 그대로): $out"
  as_gpt mv -fT "$GPT_STAGE/auth.json" "$codex_home/auth.json" || die "로그인을 바꾸지 못했다(옛 로그인은 그대로)"
  drop_gpt_stage
  trap - EXIT
  say "gpt $account: 로그인 넣음 — $out"
}

# 재설치 동안 멈춤(설치.mjs --실행이 설정 · 코드 · 단위를 바꾸기 전에 부른다). 꺼짐 표시로 서비스가 새로 돌지 않게 하고 타이머를 멈춘다.
# 꺼짐 표시를 설치가 만든 때만 off.install을 남겨, 끝까지 성공한 뒤의 resume만 다시 켠다. 중간에 실패하면 꺼진 채 남아
# 옛 단위와 새 코드 · 설정이 섞여 돌지 않는다(다시 --실행하면 켠다). 사람이 끈 꺼짐 표시는 그대로 둔다.
pause_install() {
  if [ ! -e "$ETC/off" ]; then touch "$ETC/off.install" "$ETC/off"; fi
  systemctl stop "${TIMERS[@]}" "${PATHS[@]}" 2>/dev/null || true
  say "멈춤(설치 중)"
}

resume_install() {
  if [ -e "$ETC/off.install" ]; then
    rm -f "$ETC/off" "$ETC/off.install"
    local u
    for u in "${TIMERS[@]}" "${PATHS[@]}"; do
      if systemctl is-enabled --quiet "$u" 2>/dev/null; then systemctl start "$u" || die "다시 켜지 못했다: $u"; fi
    done
    say "다시 켬(설치 전에 켜 둔 타이머)"
  elif [ -e "$ETC/off" ]; then
    say "꺼진 채 둠($ETC/off)"
  fi
}

enable_all() {
  rm -f "$ETC/off" "$ETC/off.install"
  systemctl enable --now "${TIMERS[@]}" "${PATHS[@]}"
  say "켜짐"
}

disable_all() {
  touch "$ETC/off"
  rm -f "$ETC/off.install"
  systemctl disable --now "${TIMERS[@]}" "${PATHS[@]}" 2>/dev/null || true
  systemctl stop 'synk-collect-lane@*.service' synk-collect-screen.service synk-collect-push.service 2>/dev/null || true
  say "꺼짐(/etc/synk-collect/off)"
}

status_all() {
  say "== 사용자"
  local u; for u in synk-collect synk-collect-gpt synk-collect-grok "$ARGON_USER"; do printf '%s: %s\n' "$u" "$(id -u "$u" 2>/dev/null || echo 없음)"; done
  say "== 폴더"
  stat -c '%A %U:%G %n' "$ROOT" "$ROOT"/inbox "$ROOT"/inbox/* "$ROOT"/inbox/.ready "$ROOT"/state "$ROOT"/judge/pending "$ROOT"/exports "$ETC" 2>/dev/null || true
  stat -c '%A %U:%G %n' "$ETC/config.json" "$ETC/push.token" 2>/dev/null || true
  [ -e "$ETC/off" ] && say "꺼짐 표시 있음($ETC/off)"
  [ -e "$ETC/off.install" ] && say "설치가 끝나지 않아 멈춰 있음(--실행을 다시 하면 켠다)"
  say "== 도구"
  printf 'node: %s\n' "$("$OPT/bin/node" --version 2>/dev/null || echo 없음)"
  printf 'codex: %s\n' "$("$OPT/codex/bin/codex" --version 2>/dev/null | head -1 || echo 없음)"
  printf 'grok: %s\n' "$(HOME=/tmp "$OPT/grok/grok" --version 2>/dev/null | head -1 || echo 없음)"
  printf 'app: %s\n' "$(readlink -f "$OPT/app" 2>/dev/null || echo 없음)"
  say "== 로그인"
  login_status
  say "== 타이머"
  systemctl list-timers --all --no-pager 'synk-collect*' 2>/dev/null | head -12 || true
  systemctl is-enabled "${PATHS[@]}" 2>/dev/null || true
  say "== 최근 실패"
  systemctl list-units --failed --no-pager --plain 'synk-collect*' 2>/dev/null | head -8 || true
  say "== 디스크"
  du -sh "$ROOT" 2>/dev/null || true
  df -h / | tail -1
}

case "$cmd" in
  prepare)       ensure_users; ensure_dirs; ensure_node; ensure_token; say "준비 끝" ;;
  pause)         pause_install ;;
  resume)        resume_install ;;
  install-config) install_config "$1" ;;
  install-app)   install_app "$1" "$2" ;;
  install-units) install_units ;;
  install-codex) install_codex "$1" "$2" "$3" ;;
  install-grok)  install_grok "$1" ;;
  login-gpt)     login_gpt "${1:-bake1}" ;;
  login-grok)    login_grok ;;
  login-status)  login_status ;;
  install-gpt-auth) install_gpt_auth "${1:-bake1}" ;;
  net-check)     for h in auth.openai.com chatgpt.com api.openai.com accounts.x.ai api.x.ai grok.com workspace.synk.im docs.googleapis.com; do
                   a=$(getent ahostsv4 "$h" | awk 'NR==1{print $1}'); s6=$(getent ahostsv6 "$h" | awk 'NR==1{print $1}')
                   c=$(curl -sS -o /dev/null -w '%{http_code} %{time_total}s ip=%{remote_ip}' --max-time 15 "https://$h/" 2>&1 | tail -1)
                   printf '%-22s v4=%-16s v6=%-5s %s\n' "$h" "${a:-없음}" "$([ -n "$s6" ] && echo 있음 || echo 없음)" "$c"
                 done
                 ip -6 route show default 2>/dev/null | head -2 | sed 's/^/v6 길: /' || true ;;
  login-log)     [[ "${1:-}" =~ ^(gpt|grok)$ ]] || die "login-log gpt|grok"
                 sed -e 's/\x1b\[[0-9;]*[A-Za-z]//g' "$LOGIN_LOGS/$1.log" 2>/dev/null | grep -v '^\s*$' | tail -30
                 journalctl -u "synk-collect-login-$1.service" --no-pager -n 15 -o cat 2>/dev/null | tail -15 ;;
  token-hash)    token_hash ;;
  enable)        enable_all ;;
  disable)       disable_all ;;
  status)        status_all ;;
  *) die "명령: prepare | pause | resume | install-config <파일> | install-app <묶음> <sha256> | install-units | install-codex <tgz> <무결성> <판> | install-grok <판> | login-gpt [계정] | login-grok | login-status | install-gpt-auth [계정](SYNK_AUTH_B64) | token-hash | enable | disable | status" ;;
esac
