#!/bin/bash
# 멀리서 보는 작은 모형 사무실의 시점과 빛으로 office.py를 부른다. 이 사무실에 얹을 것은 모두 이 값으로 굽는다.
# 굽기.sh <일> <나갈 곳(절대경로)> [더할 값…]
#   굽기.sh plate D:/나갈곳/room_walnut.png --res 3840x2160 --samples 192 --set walnut
#   굽기.sh loop  D:/나갈곳/walnut --res 3840x2160 --samples 48 --set walnut --wear walnut --char noya --list work:72,idle:72
cd "$(dirname "$0")" || exit 1
B=${BLENDER:-D:/SYNK_tools/blender-5.3.1-windows-x64/blender.exe}
DAY=(--mini --noground --inbox --book 6 --bookat 0.02,-1.24 --trayat 0.34,-2.42 --rugat 0.08,-1.74 --rugsize 3.05,1.14 --wall "#E9E4DA" --wood "#CBAF8B,#A88A66,#DCC5A4" --turn 14,10,16,30,18,20 --fill 0.55 --sun 6.0 --sunsoft 1.4 --dip 24 --cam "26,31,120,57,0.35,-0.15,0.62")
DO=$1; OUT=$2; shift 2
# 블렌더는 대본이 오류로 죽어도 0으로 끝난다. 끝코드를 달라고 해야 빠진 몸짓이 다 구워진 것으로 보이지 않는다
"$B" -b --factory-startup --python-exit-code 1 -P office.py -- "$DO" "$OUT" "${DAY[@]}" "$@"
