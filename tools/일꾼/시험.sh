#!/bin/bash
# 일꾼 서버에서 시험 한 판을 돈다(2026-11-26). PC의 tools/일꾼시험.js가 SSH로 이 글을 넘겨 부른다.
# 받는 값(글 머리의 셸 변수): JOB(작업 이름) · HEAD_SHA(시험할 커밋) · TESTS_B64(시험 파일 목록, 줄마다 하나, base64)
#   · NEW_JSON(이번 push의 새 파일 → SYNK_새파일) · CONC(동시 수) · LIMIT(시험 한도 초) · SLOT_WAIT(자리 기다림 초)
#   · DEADLINE(이 스크립트 시작부터 초 — PC의 SSH 한도보다 앞선다. 설치 · 시험 · 환경 셈 한도를 그 안으로 줄인다)
#   · SPARSE_TRACE(0이면 읽기 기록 수집·묶기 생략 — PC의 SYNK_희소읽기=끔)
# 꾸러미는 ~/jobs/$JOB.bundle에 먼저 올라와 있다(refs/synk-worker/$JOB 하나 · 바탕은 origin/master에 있는 커밋).
# 시험은 그 커밋의 tools/lib/관련시험몰이.cjs로 PC와 똑같이 파일마다 돈다. PC가 몰이 장부와 파일별 TAP을 받아 같은 몰이판정으로 가른다.
# 표준 출력: 「@@결과 <몰이 종료 코드>」 한 줄, 장부 · TAP · 환경 · 못본 · 읽음을 담은 JSON을 gzip한 base64 한 줄, 맨 끝 「@@끝」 한 줄.
#   환경: 서버에 없는 준비물이나 윈도우 갈래에 기대는 파일(그 커밋의 관련시험.js 환경시험). 못본: 통과했지만 리눅스라서 말없이 지나간 시험의
#   이름(그 커밋의 서버못본시험.cjs, 12-15). 둘 다 못 셈이면 null이고, PC는 못본이 없으면 환경의 파일을 통째로 돈다.
#   끝 표가 없으면 PC는 응답이 끊긴 것으로 보고 자기 자리에서 돈다.
# 종료 코드 뜻: 몰이의 종료 코드, 124 = 바깥 timeout이 몰이를 끊음, 200번대 = 준비 실패(시험은 안 돌았다 — PC가 자기 자리에서 돈다).
set -uo pipefail
export PATH="$HOME/py/bin:/usr/local/bin:$PATH" CI=1 SYNK_REQUIRE_TALK_SOURCE=0 ELECTRON_SKIP_BINARY_DOWNLOAD=1
log() { echo "[일꾼] $*" >&2; }
: "${DEADLINE:=900}"
남은() { echo $((DEADLINE - SECONDS)); }   # 마감까지 남은 초(SECONDS = 스크립트 시작부터)
몰이몫() { echo $((LIMIT + 60 + 130 + 30)); }    # 시험 한도 · 몰이 끝 기다림 · 환경 셈(120초) · 읽기 셈(25초)과 여유 — 설치 전에 남겨 둘 몫
bundle=~/jobs/$JOB.bundle
ref=refs/synk-worker/$JOB
jd=~/jobs/$JOB.d
d=
ntests=0
finish() {
  echo "@@결과 $1"
  if [ -n "$d" ] && [ -d "$jd" ]; then
    node -e '
      const fs = require("fs"), path = require("path");
      const [dir, n, slot] = process.argv.slice(1);
      const f = path.join(dir, "장부.jsonl");
      const 장부 = fs.existsSync(f) ? fs.readFileSync(f, "utf8") : null;
      let 환경 = null, 읽음 = null, 못본 = null;
      try { const v = JSON.parse(fs.readFileSync(path.join(dir, "환경.json"), "utf8")); if (Array.isArray(v) && v.every((x) => typeof x === "string")) 환경 = v; } catch {}
      try { 읽음 = JSON.parse(fs.readFileSync(path.join(dir, "읽음.json"), "utf8")); } catch {}
      try { 못본 = JSON.parse(fs.readFileSync(path.join(dir, "못본.json"), "utf8")); } catch {}
      const taps = {}, 앞 = slot.replace(/\/?$/, "/");
      for (let i = 0; i < Number(n); i++) { const t = path.join(dir, i + ".tap"); if (fs.existsSync(t)) taps[i] = fs.readFileSync(t, "utf8").split(앞).join(""); }
      // gzip해서 보낸다 — TAP은 잘 줄어 느린 회선에서도 SSH 한도 전에 닿는다(일꾼몰이-8 GA3). 상한은 두지 않는다 — 버리면 서버에서 본 실패까지
      // 잃는다(일꾼몰이-9 GA1). 그래도 한도를 넘기면 PC는 응답이 끊긴 것으로 보고 이 PC에서 돈다(일꾼 이전과 같다)
      process.stdout.write(require("zlib").gzipSync(Buffer.from(JSON.stringify({ 장부, taps, 환경, 읽음, 못본 }))).toString("base64") + "\n");
    ' "$jd" "$ntests" "$d" || exit 1
  fi
  echo "@@끝"
  exit 0
}
# 자리 선택 전의 fetch와 마지막 ref 정리까지 업로드 정리와 겹치지 않게 한다.
exec 6>>~/slot/.maintenance.lock && flock -s -w "${SLOT_WAIT:-120}" 6 || { rm -f -- "$bundle"; finish 204; }
trap 'rm -rf "$bundle" "$jd"; git -C ~/repo update-ref -d "$ref" 2>/dev/null || true' EXIT

timeout 60 git -C ~/repo fetch -q origin master || log "origin fetch 실패 — 있는 판으로 간다"
git -C ~/repo bundle verify -q "$bundle" >/dev/null 2>&1 || { log "꾸러미 확인 실패"; finish 201; }
git -C ~/repo fetch -q "$bundle" "$ref:$ref" || { log "꾸러미 받기 실패"; finish 202; }
[ "$(git -C ~/repo rev-parse "$ref")" = "$HEAD_SHA" ] || { log "꾸러미 커밋이 다르다"; finish 203; }

# 빈 자리를 잡는다. 셋 다 차 있으면 SLOT_WAIT 초만 0번 자리를 기다리고, 못 잡으면 PC로 돌린다.
# 준비.sh도 같은 잠금을 잡고 자리를 고치므로 시험 중에 자리가 바뀌지 않는다.
slot=
for n in 0 1 2; do exec 9>~/slot/$n.lock; if flock -n 9; then slot=$n; break; fi; done
if [ -z "$slot" ]; then exec 9>~/slot/0.lock; flock -w "${SLOT_WAIT:-120}" 9 || finish 204; slot=0; fi
s=~/slot/$slot
자리맞추기 "$HOME/repo" "$s" "$HEAD_SHA" || { log "자리 $slot 희소 규칙 적용 또는 꺼내기 실패"; finish 205; }
git -C "$s" clean -q -ffdx -e node_modules || true
mapfile -t tests < <(printf '%s' "$TESTS_B64" | base64 -d)
mapfile -t pc_tests < <(printf '%s' "${PC_TESTS_B64:-}" | base64 -d)
ntests=${#tests[@]}
[ "$((ntests + ${#pc_tests[@]}))" -gt 0 ] || finish 207
# node --test는 없는 파일을 말없이 건너뛴다 — 하나라도 없으면 PC에서 돈다(작업본과 커밋이 다르다는 뜻이다)
for t in "${tests[@]}" "${pc_tests[@]}"; do [ -f "$s/$t" ] || { log "커밋에 시험 파일이 없다: $t"; finish 208; }; done
[ -f "$s/tools/lib/관련시험몰이.cjs" ] || { log "커밋에 관련시험몰이가 없다"; finish 209; }
# TMPDIR을 바꾸면 소켓 시험이 깨지고 /tmp를 직접 쓰는 Git 시험도 보호하지 못한다.
# 큰 Git 시험 한 개가 약 66,000개를 썼다. 두 개 분량보다 적으면 설치 전에 PC에서 검증한다.
# 전체 수가 0이면 한도가 없는 파일시스템일 수 있다. 7자리 이상은 충분하며 큰 부호 없는 수도 산술로 바꾸지 않는다.
if [ "$ntests" -gt 0 ] && counts=$(stat -f -c '%c %d' -- /tmp 2>/dev/null) &&
   [[ $counts =~ ^[1-9][0-9]*[[:space:]]+([0-9]{1,6})$ ]]; then
  free_inodes=${BASH_REMATCH[1]}
  if (( 10#$free_inodes < 132000 )); then
    log "서버 /tmp 임시 파일 수 부족 (남음 $free_inodes, 기준 132000, df -i /tmp)"
    finish 213
  fi
fi
# PC 전용 파일만 있으면 빈 몰이는 Node 기본 모듈로 장부를 쓴다.
if [ "$ntests" -gt 0 ]; then
  # CI wide-tests · syntax-check가 시험 전에 까는 폴더와 같다(.github/workflows/wide-tests.yml 「install dependencies」)
  for p in . desktop experiences/synk-account experiences/solo-backup experiences/solo-backup-rust/engine packages/atlas 영상 tools/공모최종조립; do
    [ -f "$s/$p/package-lock.json" ] || continue
    h=$(sha256sum "$s/$p/package-lock.json" | cut -c1-16)
    if [ "$(cat "$s/$p/node_modules/.synk-lock" 2>/dev/null)" != "$h" ]; then
      log "npm ci $p"
      t=$(( $(남은) - $(몰이몫) )); [ "$t" -ge 20 ] || { log "마감 안에 설치할 시간이 없다"; finish 211; }
      (cd "$s/$p" && timeout "$t" npm ci --ignore-scripts --no-audit --no-fund --loglevel=error >&2) || { log "npm ci 실패 $p"; finish 206; }
      if [ "$p" = "." ]; then
        t=$(( $(남은) - $(몰이몫) )); [ "$t" -ge 20 ] || { log "마감 안에 설치할 시간이 없다"; finish 211; }
        (cd "$s" && timeout "$t" npm install --no-save --no-audit --no-fund --ignore-scripts --loglevel=error source-map@0.5.7 >&2) || { log "source-map 설치 실패"; finish 206; }
      fi
      echo "$h" > "$s/$p/node_modules/.synk-lock"
    fi
  done
fi
rm -rf "$jd" && mkdir -p "$jd" || { log "시험 작업 폴더 준비 실패"; finish 212; }
# 마감 안에서 시험 한도를 줄인다 — 몰이 끝 기다림(50초) · 환경 셈(120초) · 읽기 셈(25초) · 여유를 남긴다
l=$(( $(남은) - 60 - 130 - 30 )); [ "$l" -ge 30 ] || { log "마감 안에 시험할 시간이 없다"; finish 211; }
[ "$l" -lt "$LIMIT" ] && LIMIT=$l
TESTS_B64="$TESTS_B64" node -e '
  const fs = require("fs");
  const [file, dir, conc, limit] = process.argv.slice(1);
  const 시험 = Buffer.from(process.env.TESTS_B64, "base64").toString("utf8").split("\n").filter(Boolean);
  fs.writeFileSync(file, JSON.stringify({ 시험, 동시: Number(conc), 한도ms: Number(limit) * 1000, 폴더: dir, 크기순: true, 고정: ["--test", "--test-timeout=120000", "--test-reporter=tap"] }));
' "$jd/일.json" "$jd" "$CONC" "$LIMIT" || finish 210
log "자리 $slot · 시험 $ntests개 · 동시 $CONC · 한도 ${LIMIT}초"
d=$s
cd "$s"
# 몰이는 한도에 닿으면 자기가 띄운 실행기만 끈다. 리눅스에서는 시험 파일이 그 실행기의 따로 된 자식이라 남을 수 있다 — 몰이가 끝나면
# 이 작업 표(SYNK_일꾼작업)를 물려받은 프로세스를 다 끈다. 다음 시험이 같은 자리를 쓸 때 옛 시험이 돌지 않게(일꾼몰이 GPT GA9)
# CI가 시험마다 붙이는 읽기 기록(tools/ci읽기기록.cjs)을 여기서도 붙인다 — 시험이 CI 희소 체크아웃 밖 파일을 읽었는지 PC가 가른다(12-07).
# 그 커밋에 묶는 도구(tools/lib/희소읽기.cjs)가 없으면 붙이지 않는다(PC는 읽음이 없으면 못 봄으로 적는다).
trace=()
if [ "${SPARSE_TRACE:-1}" != "0" ] && [ -f "$s/tools/lib/희소읽기.cjs" ] && [ -f "$s/tools/ci읽기기록.cjs" ]; then
  mkdir -p "$jd/읽기" && trace=("SYNK_READ_TRACE_DIR=$jd/읽기" "NODE_OPTIONS=${NODE_OPTIONS:+$NODE_OPTIONS }--require=$s/tools/ci읽기기록.cjs")
fi
# SSH 기본값 0002에서는 임시 폴더가 그룹 쓰기 가능으로 만들어진다.
# 이번 시험의 새 파일과 폴더에만 적용한다. 이미 더 엄격한 마스크는 유지한다.
umask go-w || finish 210
env "SYNK_새파일=${NEW_JSON:-[]}" "SYNK_일꾼작업=$JOB" ${trace[@]+"${trace[@]}"} timeout --kill-after=10 "$((LIMIT + 40))" node tools/lib/관련시험몰이.cjs "$jd/일.json" >&2
rc=$?
for p in $(pgrep -u "$(id -u)"); do
  [ "$p" = "$$" ] && continue
  tr '\0' '\n' < "/proc/$p/environ" 2>/dev/null | grep -qxF "SYNK_일꾼작업=$JOB" && kill -KILL "$p" 2>/dev/null
done
# 이 PC가 봐야 할 파일과 시험을 이 커밋 그대로 셈한다 — PC 작업본은 다시 쌓은 새 머리를 품지 않는다(일꾼몰이-5 GA3). 못 셈이면 파일을 쓰지 않는다(null)
if [ "$ntests" -eq 0 ]; then
  printf '[]' > "$jd/환경.json"
  finish "$rc"
fi
# 환경 셈과 못본 셈은 따로 돌린다 — 한도와 실패를 나눠, 한쪽이 끊기거나 깨져도 다른 쪽의 온전한 셈은 보낸다(GPT GB1).
# 둘 다 다 쓴 뒤 이름을 바꿔 두므로 끊긴 셈의 반쪽 파일은 보내지 않는다.
et=$(( $(남은) - 10 )); [ "$et" -gt 120 ] && et=120; [ "$et" -ge 5 ] || et=5
TESTS_B64="$TESTS_B64" timeout "$et" node -e '
  const fs = require("fs"), [root, 환경] = process.argv.slice(1);
  const 관련 = require(root + "/tools/관련시험.js");
  if (typeof 관련.환경시험 !== "function") process.exit(3);
  const 시험 = Buffer.from(process.env.TESTS_B64, "base64").toString("utf8").split("\n").filter(Boolean);
  fs.writeFileSync(환경 + ".쓰는중", JSON.stringify(관련.환경시험(root, 시험)));
  fs.renameSync(환경 + ".쓰는중", 환경);
' "$s" "$jd/환경.json" >&2 || { log "환경 셈 실패"; rm -f "$jd/환경.json" "$jd/환경.json.쓰는중"; }
# 셈하는 도구가 없는 옛 커밋이거나 셈하다 막히면 보내지 않는다 — PC가 예전 규칙(환경의 파일 통째로)으로 돈다
mt=$(( $(남은) - 10 )); [ "$mt" -gt 120 ] && mt=120; [ "$mt" -ge 5 ] || mt=5
TESTS_B64="$TESTS_B64" timeout "$mt" node -e '
  const fs = require("fs"), [root, 못본] = process.argv.slice(1);
  const 시험 = Buffer.from(process.env.TESTS_B64, "base64").toString("utf8").split("\n").filter(Boolean);
  let 셈;
  try { 셈 = require(root + "/tools/lib/서버못본시험.cjs").말없는시험(root, 시험); }
  catch (e) { console.error("[일꾼] 말없이 지나간 시험을 셈하지 못했다 — " + e.message.split("\n")[0]); process.exit(0); }
  fs.writeFileSync(못본 + ".쓰는중", JSON.stringify(셈));
  fs.renameSync(못본 + ".쓰는중", 못본);
' "$s" "$jd/못본.json" >&2 || { log "못본 셈 실패"; rm -f "$jd/못본.json" "$jd/못본.json.쓰는중"; }
# 읽기 기록을 시험 파일별 읽음으로 묶는다(그 커밋의 tools/lib/희소읽기.cjs 시험읽음). 못 묶으면 파일을 쓰지 않는다(null)
if [ -d "$jd/읽기" ]; then
  rt=$(( $(남은) - 10 )); [ "$rt" -gt 25 ] && rt=25; [ "$rt" -ge 5 ] || rt=5
  TESTS_B64="$TESTS_B64" NEW_JSON="${NEW_JSON:-[]}" timeout "$rt" node -e '
    const 희소 = require(process.argv[1] + "/tools/lib/희소읽기.cjs");
    const 시험 = Buffer.from(process.env.TESTS_B64, "base64").toString("utf8").split("\n").filter(Boolean);
    // 이번 push의 새 파일(NEW_JSON)도 PC 쪽 돌리기처럼 더할추적으로 넘긴다. 못 읽으면 빈 목록이다
    let 더할추적 = [];
    try { const v = JSON.parse(process.env.NEW_JSON || "[]"); if (Array.isArray(v)) 더할추적 = v.filter((x) => typeof x === "string"); } catch {}
    require("fs").writeFileSync(process.argv[2], JSON.stringify(희소.시험읽음({ root: process.argv[1], 시험, 폴더: process.argv[3], 더할추적 })));
  ' "$s" "$jd/읽음.json" "$jd/읽기" >&2 || { log "읽기 셈 실패"; rm -f "$jd/읽음.json"; }
fi
finish $rc
