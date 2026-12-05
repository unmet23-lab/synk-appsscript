#!/bin/bash
# Y101 편집 재료를 remotion/public에 모은다(12-06). 편 폴더에서: bash 시안/재료모으기.sh
# 도구 결과는 도구가 낸 파일 그대로 쓴다(크기만 맞춤). 그림 · 소리 · 영상은 git 밖(공용 작업본으로 넘긴다).
set -e
EP="$(cd "$(dirname "$0")/.." && pwd)"
cd "$EP"
PUB=remotion/public
X=시안/실험
mkdir -p $PUB/vid $PUB/img $PUB/sfx $PUB/vo $PUB/rec
# 도구가 낸 영상(소리 포함 — 첫 칸 강아지는 도구 소리를 그대로 쓴다)
cp remotion/out/rec/a1/result.mp4 $PUB/vid/dog_a1.mp4          # 로그인 없이 받은 2초(녹화 a1)
cp $X/k3_fix2s.mp4 $PUB/vid/cat_yawn.mp4                        # 카메라를 본 채 하품 · 2초
cp $X/c1_ko.mp4 $PUB/vid/cat_4s.mp4                             # 하품하고 뒤돌아 창밖 · 4초 — 돌아오며 눈가 얼룩이 사라짐
cp $X/k1_turn2s.mp4 $PUB/vid/cat_2s.mp4                         # 고개를 돌렸다 다시 카메라 · 2초 — 얼룩 그대로
# 넣은 사진과 끝 장면(832×1472로 맞춘 원래 사진 · 각 판의 마지막 장)
ffmpeg -v error -y -i 판/in_dog_031023.png -vf scale=832:1472 $PUB/img/dog_still.png
ffmpeg -v error -y -i 판/in_cat_031023.png -vf scale=832:1472 $PUB/img/cat_still.png
cp $X/end_c1_ko.png $PUB/img/cat_4s_end.png
cp $X/end_k1_turn2s.png $PUB/img/cat_2s_end.png
# 몽글 시작 그림(Omni 판을 받기 전 자리 채움)
cp 영상칸/시작/i_wow.jpg 영상칸/시작/i_huh.jpg 영상칸/시작/i_ok.jpg $PUB/img/
# 효과음 · 배경음 · 목소리
SFX="C:/Users/q1212/Documents/SYNK-appsscript/docs/마케팅/yuhobuilds_배경지우기_20261202/remotion/public/sfx"
cp "$SFX"/swish.wav "$SFX"/thud.wav "$SFX"/tick.wav "$SFX"/tok.wav $PUB/sfx/
ffmpeg -v error -y -i ../../홍보물/BGM/밝은_052.wav -t 30 -c:a pcm_s16le $PUB/bgm.wav
cp 음성/범수/*.wav 음성/범수/*.json $PUB/vo/
echo ok
