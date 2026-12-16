#!/bin/bash
# 사용(편 폴더에서): bash 편집/도구/묶어보기.sh <낼 그림> <칸_판…>  — 받은 판마다 여덟 장 시트를 세로로 묶는다
o="$1"; shift; f=()
for k in "$@"; do python -X utf8 편집/도구/장보기.py "영상칸/flow/_$k.jpg" "영상칸/받음/$k.mp4" 8; f+=("영상칸/flow/_$k.jpg"); done
python -X utf8 - "$o" "${f[@]}" <<'P'
import sys
from PIL import Image
o,*f=sys.argv[1:]; a=[Image.open(x) for x in f]
m=Image.new('RGB',(a[0].width,sum(x.height+8 for x in a)),'#c33'); y=0
for x in a: m.paste(x,(0,y)); y+=x.height+8
m.resize((m.width*3//4,m.height*3//4)).save(o,quality=88)
P
