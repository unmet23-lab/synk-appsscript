#!/usr/bin/env bash
# 간판 글자 굽기(12-05). bash 만들기/간판굽기.sh <phone|pc> [나갈 뿌리]
# 공용 그래픽카드 줄 안에서 부른다: python <synk-vendor>/_공용차례/차례.py gpu 돌리기 <누가> 간판글자 --상한 20 -- bash <이 파일> phone
# 노트북 그래픽카드(OptiX)로 휴대폰판은 1분, PC판은 1분 반 남짓 걸린다. 처음 한 번은 커널을 짓느라 2분쯤 더 걸린다.
D="$(cd "$(dirname "$0")" && pwd)"; cd "$D/../../../.." || exit 9
M=docs/디자인/WORLD_입체화면_20261205/만들기; R="${2:-.tmp/world-3d-1205/render2}"
B="${BLENDER:-C:/Program Files/Blender Foundation/Blender 5.2/blender.exe}"
# 거리 사진을 빛으로(12-05 일곱째 회차): 시간대마다 바탕 사진(2배로 키우기 전 원본) 경로를 담은 json. 없으면 옛 그림 하늘과 세 등으로 굽는다
export PLATES="${PLATES-.tmp/world-3d-1205/plates_${1}_src.json}"; [ -f "$PLATES" ] || unset PLATES
# 줄 사이(gap)는 맹검 다섯째(12-05)에서 윗줄 아랫획과 아랫줄 윗획이 붙어 옆면이 뭉친다고 해 넓혔고, 얼굴의 맑은 막(coat)은 저녁 하늘이 비치게 조금 올렸다
# 얼굴 빛깔: 휴대폰 판은 등이 멀어 얼굴이 슬레이트빛으로 가라앉아서 한 단계 밝게 둔다(12-05 05시). 거리 사진을 빛으로 받는 판(일곱째)은 PC도 같은 밝기다
FACE='#A79C8E'; GAP=0.07
[ "$1" = phone ] && FACE='#C2B6A6' GAP=0.06
[ -n "$PLATES" ] && FACE='#C2B6A6'
export MAT=sign MESH=9000 EXTRA="{\"face\":\"$FACE\",\"coat\":0.5,\"side\":\"#3E322A\",\"sideRough\":0.28,\"glossyLamps\":true,\"gap\":$GAP}"
AMB="amb@dusk,amb@morning,amb@night,amb@snow"
REST="refl@dusk,refl@morning,refl@night,cov,shad@dusk,shad@morning,shad@night,shad@snow,each,snoweach"
go(){ C=$(python -X utf8 $M/설정짓기.py "$1" "$2" "$3" "$4" "$5" $6); echo "== $2 $(date +%H:%M:%S)"; "$B" -b --factory-startup -P "$(pwd -W)/$M/글자굽기.py" -- "$C" > "$2/blender.log" 2>&1; echo "   끝 $? $(date +%H:%M:%S) $(grep -acE '굽기 ' "$2/blender.log")장 $(grep -a '^입체' "$2/blender.log")"; grep -aE "Error|Traceback" "$2/blender.log" | head -3; }
# 값을 바꿔 시험할 때는 ADD='{"envGain":3}' 같은 json 조각을 위에 덮는다. 같은 이름은 뒤의 값이 이긴다(12-05 일곱째 회차)
[ -n "$ADD" ] && EXTRA="${EXTRA%\}},${ADD#\{}"
export EXTRA
if [ "$1" = phone ]; then
  go phone $R/phone "$AMB" 160 1.6
  go phone $R/phone_half "$REST" 96 0.8
  go phone $R/phone_nyu "amb@dusk,one:3" 160 1.6 류=뉴
else
  go pc $R/pc "$AMB,$REST" 160 1.3333
  go pc $R/pc_nyu "amb@dusk,one:3" 128 1.3333 류=뉴
fi
echo "== $1 다 구움 $(date +%H:%M:%S)"
