#!/usr/bin/env bash
# r7(반전 칸) 원본은 3.05초쯤 오른쪽 눈물이 뺨 가운데서 사라진다(11-27 미학 맹검).
# 당김 컷(16.4~19.4초)은 앞 넓은 컷이 끝난 원본 2.1초(착지가 끝난 뒤)부터 3.05초까지를 움직임 보간으로 3.2배 느리게 늘려 쓴다.
set -e
cd "$(dirname "$0")/../remotion/public/vid"
ffmpeg -v error -y -ss 2.1 -t 1.02 -i r7.mp4 -an \
  -vf "setpts=3.2*(PTS-STARTPTS),minterpolate=fps=30:mi_mode=mci:mc_mode=aobmc:me_mode=bidir:vsbmc=1" \
  -c:v libx264 -crf 14 -pix_fmt yuv420p r7s.mp4
