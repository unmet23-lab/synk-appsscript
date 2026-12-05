#!/usr/bin/env bash
# 학교 「오늘의 하루」 문장 하나를 저녁만 굽고 묶는다(12-05). bash 만들기/문장굽기.sh <phone|pc> <카드.json> [구울 뿌리] [packs 뿌리]
# 카드는 문장카드.mjs가 만든다. 블렌더 한 번에 겉(크게) · 비친 글자 · 그림자 · 글자마다 켠 빛 · 소리 글자(겉과 칸마다 빛)를 굽고,
# 묶기.py가 학교 앱 자리(experiences/school-front/today3d/packs/<장치>/<id>/)에 묶는다.
# 공용 그래픽카드 줄 안에서 부른다: python <synk-vendor>/_공용차례/차례.py gpu 돌리기 world-boost <할 일> --상한 20 -- bash <이 파일> phone <카드>
# 휴대폰은 겉을 1.6배 160샘플로, 나머지는 그 반 크기 96샘플로 굽는다(첫 판 phone · phone_half와 같은 값). PC는 1.33배 160샘플 한 크기다.
set -o pipefail; D="$(cd "$(dirname "$0")" && pwd)"; cd "$D/../../../.." || exit 9
M=docs/디자인/WORLD_입체화면_20261205/만들기; CARD="$2"; ID=$(basename "$CARD" .json)
R="${3:-.tmp/world-3d-1205/today3d/render}/$1/$ID"; P="${4:-experiences/school-front/today3d/packs}"
B="${BLENDER:-C:/Program Files/Blender Foundation/Blender 5.2/blender.exe}"
export PLATES=".tmp/world-3d-1205/plates_${1}_src.json"; [ -f "$PLATES" ] || { echo "거리 사진 표가 없다: $PLATES"; exit 8; }
BIG=$(python -X utf8 -c "import json,sys; print(json.load(open(sys.argv[1],encoding='utf-8'))['dusk'])" ".tmp/world-3d-1205/plates_$1.json")
GAP=0.07; [ "$1" = phone ] && GAP=0.06
if [ "$1" = phone ]; then SCALE=1.6; REST='"restScale":50,"sppRest":96'; else SCALE=1.3333; REST='"restScale":100,"sppRest":160'; fi
export CARD MAT=sign MESH=9000 EXTRA="{\"face\":\"#C2B6A6\",\"coat\":0.5,\"side\":\"#3E322A\",\"sideRough\":0.28,\"glossyLamps\":true,\"gap\":$GAP,\"stride\":12,$REST}"
[ -n "$ADD" ] && EXTRA="${EXTRA%\}},${ADD#\{}"      # 값을 바꿔 시험할 때: ADD='{"envGain":3}'
CELLS=$(python -X utf8 -c "import json,sys; c=json.load(open(sys.argv[1],encoding='utf-8')); print(''.join(f',one:{x[\"cell\"]}' for g in c['groups'] for x in g['cells']))" "$CARD")
PASSES="amb@dusk,refl@dusk,cov,shad@dusk,each"; [ -n "$CELLS" ] && PASSES="$PASSES,ambv@dusk$CELLS"
C=$(python -X utf8 $M/설정짓기.py "$1" "$R" "$PASSES" 160 $SCALE) || exit 7
echo "== $1 $ID $(date +%H:%M:%S) $PASSES"
"$B" -b --factory-startup --python-exit-code 1 -P "$(pwd -W)/$M/글자굽기.py" -- "$C" > "$R/blender.log" 2>&1; rc=$?
echo "   굽기 끝 $rc $(date +%H:%M:%S) $(grep -acE '굽기 ' "$R/blender.log")장 $(grep -a '^입체' "$R/blender.log")"
grep -aE "Error|Traceback" "$R/blender.log" | head -5
[ $rc = 0 ] || exit $rc
python -X utf8 $M/묶기.py "$1" "$R" "$CARD" "$BIG" "$P" | tail -2
