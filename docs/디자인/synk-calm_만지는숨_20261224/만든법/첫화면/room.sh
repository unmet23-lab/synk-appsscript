#!/bin/bash
# 첫 화면에 겹칠 영상 여섯과 고양이 뒤의 검은 자리 둘을 만든다. 저장소 뿌리에서 서버(node experiences/synk-calm/qa/serve.mjs 5396)를 켜 두고 부른다
# bash room.sh <cloth|wood|cat> <찍은 장을 둘 폴더>
D="$(cd "$(dirname "$0")/../.." && pwd)"; R="$2"; mkdir -p "$R"; HERE="http://127.0.0.1:5396/docs/%EB%94%94%EC%9E%90%EC%9D%B8/synk-calm_%EB%A7%8C%EC%A7%80%EB%8A%94%EC%88%A8_20261224"; U="$HERE/%EC%8B%9C%EC%95%88/"; MU="$HERE/%EB%A7%8C%EB%93%A0%EB%B2%95/%EC%B2%AB%ED%99%94%EB%A9%B4/"; L="$D/시안/loops"; T="$D/만든법"; export CLEAN=1
cloth() { node "$T/첫화면/film.cjs" "${MU}cloth.html" "$U" "$R/$1" $2 6.4 "$3" && python -X utf8 "$T/찍기/loop.py" "$R/$1" 6.4 "$L/$1.mp4" $4; }
live() { LOOP=$4 SKIP=$5 node "$T/찍기/film.cjs" "${U}$2" "$T/찍기/film_loop.mjs" $3 "$R/$1" 30 && python -X utf8 "$T/찍기/loop.py" "$R/$1" $4 "$L/$1.mp4" $6; }
case $1 in
cloth) cloth room-cloth 640x360@2 '{"look":"day","place":[-60,-20,0.457],"pane":{"box":[250,1300,430,800],"bars":[700,610],"wide":12,"soft":16},"fold":100,"set":{"edge":[1,338,0.18,20],"quiet":[110,0.01,9999]}}' 1120
  cloth room-cloth-w 600x900@1.5 '{"look":"day","plate":"ph","fold":92,"pane":{"box":[60,1000,640,1500],"bars":[520,1080],"wide":13,"soft":15},"set":{"edge":[2,552,0.16,18],"quiet":[180,0.01,9999]}}' 720 ;;
wood) live room-wood "hyeon/index.html?s=focus&hold" 390x844@2 6.6 6 660; live room-wood-w "hyeon/index.html?s=focus&hold" 1440x900@1 6.6 6 1440 ;;
cat) live room-cat "noya/index.html?s=focus&hold" 390x844@2 11.2 6 600 && python -X utf8 "$T/그림/shade.py" "$L/room-cat-shade.webp" 520 "$R/room-cat"; live room-cat-w "noya/index.html?s=focus&hold" 1200x750@1 11.2 6 1200 && python -X utf8 "$T/그림/shade.py" "$L/room-cat-w-shade.webp" 900 "$R/room-cat-w" ;;
esac
