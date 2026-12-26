#!/bin/bash
# 멀리서 보는 작은 모형 사무실의 시점과 빛으로 office.py를 부른다. 이 사무실에 얹을 것은 모두 이 값으로 굽는다.
# 굽기.sh <일> <나갈 곳(절대경로)> [더할 값…]
#   굽기.sh plate D:/나갈곳/room_walnut.png --res 3840x2160 --samples 192 --set walnut
#   굽기.sh shade D:/나갈곳/room_walnut.npz --set walnut      # 친구 그림자의 진하기를 셈할 표(그늘표.py). 방과 빛마다 하나씩 만들어 묶기_모형.py에 --그늘로 준다
#   굽기.sh loop  D:/나갈곳/walnut --res 3840x2160 --samples 48 --set walnut --wear walnut --char noya --list work:72,idle:72
#   굽기.sh plate D:/나갈곳/room_walnut_eve.png --eve --res 3840x2160 --samples 256 --set walnut      # --eve: 여섯이 잠든 저녁
cd "$(dirname "$0")" || exit 1
B=${BLENDER:-D:/SYNK_tools/blender-5.3.1-windows-x64/blender.exe}
LOOK=(--mini --noground --inbox --book 6 --bookat 0.02,-1.24 --trayat 0.34,-2.42 --rugat 0.08,-1.74 --rugsize 3.05,1.14 --wall "#E9E4DA" --wood "#CBAF8B,#A88A66,#DCC5A4" --turn 14,10,16,30,18,20 --dip 24 --cam "26,31,120,57,0.35,-0.15,0.62")
DO=$1; OUT=$2; shift 2
TAB=; [ "$DO" = shade ] && { TAB=$OUT; DO=plate; OUT=${OUT%.npz}.exr; set -- --linear --res 1920x1080 --samples 192 "$@"; }
LIGHT=(--fill 0.55 --sun 6.0 --sunsoft 1.4)
case " $* " in *" --eve "*)          # 저녁: 달빛과 켜진 등. 친구는 어느 방에나 얹히니 빛 하나로 굽는다. 어두운 나무로 된 서재는 그 빛에 묻혀 방 그림만 더 밝힌다
  LIGHT=(--fill 0.06 --sun 1.35 --sunsoft 1.6 --win 45 --soft 55 --wash 85 --nook 10 --desk 10 --cutface "#A09C95")
  case "$DO $* " in "plate "*" --set walnut "*) LIGHT=(--fill 0.15 --sun 3.2 --sunsoft 1.6 --win 110 --soft 260 --wash 150 --nook 13 --desk 22 --cutface "#504D49");; esac;;
esac
# 블렌더는 대본이 오류로 죽어도 0으로 끝난다. 끝코드를 달라고 해야 빠진 몸짓이 다 구워진 것으로 보이지 않는다
"$B" -b --factory-startup --python-exit-code 1 -P office.py -- "$DO" "$OUT" "${LOOK[@]}" "${LIGHT[@]}" "$@" || exit
[ -z "$TAB" ] || { "$B" -b --factory-startup --python-exit-code 1 -P 그늘표.py -- "$OUT" "$TAB" && rm "$OUT"; }
