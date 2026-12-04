#!/usr/bin/env bash
# 주 노드(synk-company-1)가 보내는 게시 성과 스냅샷을 받는다. synk-ops-ingest 사용자의 authorized_keys forced-command로만 불린다:
#   from="10.77.0.2,34.64.75.9",command="/opt/synk-ops/app/tools/서버자동화/bin/스냅샷받기.sh",no-port-forwarding,no-X11-forwarding,no-agent-forwarding,no-pty ssh-ed25519 …
# 보낸 쪽이 적은 명령(SSH_ORIGINAL_COMMAND)은 보지 않는다. 표준 입력에서 20MB까지만 읽어 임시 파일에 두고, 꼴을 검사한 뒤에만
# /srv/synk-ops/inbox/post-perf-snapshot.json으로 바꿔 놓는다(0640). 내용은 찍지 않는다.
# 수신이 겹쳐도 늦게 끝난 옛 스냅샷이 새것을 덮지 않게 $INBOX/.post-perf.lock을 flock으로 잡고, 지금 파일보다 checkedAt이 이르면
# 바꾸지 않고 `OK skipped=older`로 끝낸다(GPT GA2).
# 지금 파일의 checkedAt이 10분 넘게 미래면(주 노드 시계가 앞섰던 때의 오염) 검사기가 SNAPSHOT_FUTURE(3)를 주므로 새 정상 파일로 바꾼다(3차 GA4).
# 받을 자리가 일반 파일이 아니면(디렉터리 등) ERROR DEST_NOT_FILE로 멈추고, 바꾸기는 mv -fT라 디렉터리 안으로 옮겨지지 않는다(3차 GA5).
# 끝 코드: 0 받음(또는 더 오래돼 건너뜀) · 3 꼴이 틀림 · 4 너무 큼 · 1 그 밖(검사 명령 실행 실패 126 · 127 · 일반 파일 아님 포함, GPT GA4).
set -euo pipefail
umask 027
export LANG=C.UTF-8

INBOX=${SYNK_OPS_INBOX:-/srv/synk-ops/inbox}
NODE=${SYNK_OPS_NODE:-/opt/synk-ops/bin/node}
HERE=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
CHECK="$HERE/스냅샷검사.mjs"
LIMIT=$((20 * 1024 * 1024))
DEST="$INBOX/post-perf-snapshot.json"
LOCK="$INBOX/.post-perf.lock"

[ -d "$INBOX" ] && [ ! -L "$INBOX" ] || { echo "ERROR INBOX_MISSING" >&2; exit 1; }
command -v flock >/dev/null 2>&1 || { echo "ERROR FLOCK_MISSING" >&2; exit 1; }
tmp=$(mktemp "$INBOX/.post-perf-snapshot.XXXXXXXX")
trap 'rm -f -- "$tmp"' EXIT

head -c $((LIMIT + 1)) > "$tmp"
size=$(wc -c < "$tmp" | tr -d ' ')
if [ "$size" -gt "$LIMIT" ]; then echo "ERROR SNAPSHOT_TOO_LARGE" >&2; exit 4; fi
if [ "$size" -eq 0 ]; then echo "ERROR SNAPSHOT_EMPTY" >&2; exit 3; fi

# 받기 회차를 하나씩만 들인다(잠금 파일이 링크면 거절).
[ -L "$LOCK" ] && { echo "ERROR LOCK_IS_LINK" >&2; exit 1; }
exec 8>>"$LOCK"
flock -w 60 8 || { echo "ERROR INBOX_LOCKED" >&2; exit 1; }

# 검사: 3만 꼴 틀림이다. 다른 실패(노드 없음 127 · 실행 못 함 126 · 그 밖)는 실행 오류 1로 가른다(GPT GA4).
check() { # <파일> → 표준 출력 = 검사기 출력, 끝 코드 = 검사기 끝 코드
  local rc=0 o
  o=$("$NODE" "$CHECK" "$1" 2>&1) || rc=$?
  printf '%s' "$o"
  return "$rc"
}
ms_of() { printf '%s' "$1" | sed -n 's/.*checkedAtMs=\([0-9][0-9]*\).*/\1/p' | head -1; }

rc=0
out=$(check "$tmp") || rc=$?
if [ "$rc" = 3 ]; then
  code=$(printf '%s' "$out" | tail -1 | tr -cd 'A-Z0-9_')
  echo "ERROR ${code:-SNAPSHOT_INVALID}" >&2
  exit 3
fi
if [ "$rc" != 0 ]; then echo "ERROR CHECK_FAILED rc=$rc" >&2; exit 1; fi
newMs=$(ms_of "$out")
[ -n "$newMs" ] || { echo "ERROR CHECK_OUTPUT" >&2; exit 1; }

# 받을 자리가 일반 파일이 아니면(디렉터리 · 장치 등) 멈춘다. 심볼릭 링크는 따라가지 않고 링크 자체를 새 파일로 바꾼다.
if [ ! -L "$DEST" ] && [ -e "$DEST" ] && [ ! -f "$DEST" ]; then echo "ERROR DEST_NOT_FILE" >&2; exit 1; fi

# 지금 둔 스냅샷이 더 새것이면 바꾸지 않는다. 지금 파일이 꼴이 틀리거나 10분 넘게 미래면(3) 새것으로 바꾼다. 검사 자체가 못 돌면 실패.
if [ -f "$DEST" ] && [ ! -L "$DEST" ]; then
  crc=0
  cur=$(check "$DEST") || crc=$?
  if [ "$crc" = 0 ]; then
    curMs=$(ms_of "$cur")
    if [ -n "$curMs" ] && [ "$newMs" -lt "$curMs" ]; then
      printf 'OK skipped=older size=%s checkedAtMs=%s current=%s\n' "$size" "$newMs" "$curMs"
      exit 0
    fi
  elif [ "$crc" != 3 ]; then
    echo "ERROR CHECK_FAILED rc=$crc" >&2; exit 1
  fi
fi

chmod 0640 "$tmp"
mv -fT -- "$tmp" "$DEST"
trap - EXIT
printf 'OK size=%s %s\n' "$size" "$out"
