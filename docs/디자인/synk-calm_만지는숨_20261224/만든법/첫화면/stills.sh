#!/bin/bash
# 첫 화면에서 들어갈 때 쓰는 큰 그림과 비교해 보기의 작은 그림을 찍어 시안에 넣는다. 저장소 뿌리에서 서버(node experiences/synk-calm/qa/serve.mjs 5396)를 켜 두고 부른다
# WAIT=7000 bash stills.sh <찍은 그림을 둘 폴더> [방: curtain hyeon noya]
D="$(cd "$(dirname "$0")/../.." && pwd)"; T="$1"; shift; R="${*:-curtain hyeon noya}"; mkdir -p "$T"; U="http://127.0.0.1:5396/docs/%EB%94%94%EC%9E%90%EC%9D%B8/synk-calm_%EB%A7%8C%EC%A7%80%EB%8A%94%EC%88%A8_20261224/%EC%8B%9C%EC%95%88/"; SHOT="$D/만든법/시험/still.cjs"
J=(); for r in $R; do J+=("$T/$r.png=${U}$r/index.html?s=focus&hold"); done
case " $R " in *" curtain "*) J+=("$T/dawn.png=${U}curtain/index.html?s=reset&hold" "$T/dusk.png=${U}curtain/index.html?s=recover&hold") ;; esac
case " $R " in *" noya "*) J+=("$T/noya-night.png=${U}noya/index.html?s=sleep&hold") ;; esac
( timeout 200 node "$SHOT" 390x844@2 "${J[@]}" ) &
( for z in "1920x1200@1|" "2000x1000@1|20" "1600x1200@1|43"; do IFS='|' read -r size suf <<< "$z"; P=(); for r in $R; do P+=("$T/$r-pc$suf.png=${U}$r/index.html?s=focus&hold"); done; timeout 200 node "$SHOT" $size "${P[@]}"; done ) &
wait; python -X utf8 "$D/만든법/첫화면/pics.py" "$T" "$D/시안" $R
