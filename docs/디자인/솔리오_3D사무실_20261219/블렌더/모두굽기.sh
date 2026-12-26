#!/bin/bash
# 옷 두 벌(호두나무 서재, 동네 빵집)의 방과 여섯 친구의 모든 몸짓을 굽는다. 이미 있는 방과 장은 건너뛰므로 다시 돌리면 이어서 굽는다. 고친 것은 지우고 돌린다.
# 모두굽기.sh <나갈 폴더(절대경로)> [동시에 돌릴 수] [저녁]     저녁을 붙이면 참나무 사무실과 호두나무 서재의 저녁 방, 거기서 잠든 여섯을 굽는다
export HAIR=1
HERE=$(cd "$(dirname "$0")" && pwd)
if [ "$1" = 한벌 ]; then
  R=$2; S=$3; C=$4; K=$5; LIST=$6; L="$R/log"; BOX=(); WHAT=(); ROOM="$R/room_$S"; ROOMS=192; EACH=48
  [ "$C" = solio ] && BOX=(--box 1784,984,2600,1616)          # 털모자와 빵모자의 그림자까지 담는 칸
  [ "$S" = oak ] || WHAT=(--set "$S")                         # 참나무 사무실은 갈아입지 않은 방과 모습이다
  [ "$K" = 저녁 ] && WHAT+=(--eve) && ROOM="${ROOM}_eve" && ROOMS=256 && EACH=96        # 어두우면 잡티가 도드라져 더 오래 굽는다
  if [ "$C" = 방 ]; then
    [ -s "$ROOM.png" ] && [ -s "$ROOM.npz" ] && echo "$S 방 이미 있다" && exit 0
    { [ -s "$ROOM.png" ] || bash "$HERE/굽기.sh" plate "$ROOM.png" --low --res 3840x2160 --samples $ROOMS "${WHAT[@]}"; } > "$L/$S.방.$K.log" 2>&1 &&
      bash "$HERE/굽기.sh" shade "$ROOM.npz" --low "${WHAT[@]}" >> "$L/$S.방.$K.log" 2>&1          # 묶을 때 그림자의 진하기를 셈할 표
  else
    [ "$S" = oak ] || WHAT+=(--wear "$S")
    bash "$HERE/굽기.sh" loop "$R/$S" --low --res 3840x2160 --samples $EACH "${WHAT[@]}" --char "$C" --list "$LIST" "${BOX[@]}" > "$L/$S.$C.$K.log" 2>&1
  fi
  c=$?; echo "$S $C $K 끝코드 $c $(date +%H:%M:%S)"
  exit $c
fi
R=${1:?나갈 폴더를 절대경로로 준다}
case $R in /*|?:*) ;; *) echo "나갈 폴더를 절대경로로 준다: $R"; exit 1;; esac
mkdir -p "$R/log"
DAY=work:72,idle:72,alert:48,joy:48,read:48
{
  if [ "$3" = 저녁 ]; then
    for S in oak walnut; do printf '%s\0' "$S" 방 저녁 -; done
    for S in oak walnut; do for C in solio noya mongle yuzu bito moru; do printf '%s\0' "$S" "$C" 저녁 sleep:48; done; done
  else
    for S in walnut bakery; do
      printf '%s\0' "$S" 방 방 -
      for C in noya mongle yuzu bito solio moru; do printf '%s\0' "$S" "$C" 낮 "$DAY"; printf '%s\0' "$S" "$C" 잠 sleep:48; done
    done
  fi
} | xargs -0 -n 4 -P "${2:-2}" bash "$HERE/모두굽기.sh" 한벌 "$R"
c=$?; echo "모두 끝 $(date +%H:%M:%S)"
[ $c = 0 ] || { echo "다 굽지 못한 것이 있다. 까닭은 $R/log에 있고, 다시 돌리면 남은 것만 굽는다"; exit 1; }
