#!/bin/bash
# 사용: bash 그림굽기.sh <편 폴더> <이름…>  — 정지/_굽기표.json의 참고 순서대로 Seedream 5.5 두 장씩 굽는다
E="$1"; shift
for n in "$@"; do
  if [[ $n == 인물* ]]; then T="$E/ref/지시문/$n.txt"; O="$E/ref/후보"; else T="$E/이미지지시문/$n.txt"; O="$E/정지/후보"; fi
  mapfile -t R < <(python -X utf8 -c "import json,sys;r,b=json.load(open(sys.argv[1]+'/정지/_굽기표.json',encoding='utf8'))[sys.argv[2]];print(b);[print(sys.argv[1]+'/'+x) for x in r]" "$E" "$n" | tr -d '\r')
  python -I -X utf8 tools/시드림그림.py "$n" "$T" --밖 "$O" --비율 "${R[0]}" --장수 2 --참고 "${R[@]:1}" < /dev/null; echo "끝 $n $?"
done
