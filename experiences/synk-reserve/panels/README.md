# 사전예약 첫 화면 두 칸의 그림 굽기

2026-12-07 두 칸 판(`/reserve/`)의 WORLD 칸 그림과 몽글 칸 그림을 다시 만들 때 쓴다. 만든 파일은 `src/img/`에 두고, 빌드(`build.mjs`)가 `reserve/img/`로 옮긴다.

## WORLD 칸: 비에 젖은 저녁 골목의 드라마 촬영 장면(12-07 저녁부터)

유호님 「한눈에 k드라마 주인공이되어서 컨텐츠 즐기는, 영화도 찍는 이런 컨셉으로 가야지」로 바꿨다. 대학생 차림의 PULSE 하린(F02)과 SWELL 노아(M07)가 투명 우산 아래에서 웃는 촬영 중의 한 장이다. 곁에 카메라, 붐 마이크, 조명, 슬레이트가 있다. 시드림으로 굽고, 지시문은 `world-drama.txt`다.

```
python -I -X utf8 tools/시드림그림.py world-drama experiences/synk-reserve/panels/world-drama.txt --밖 <폴더> --비율 3:4 --장수 2 --해상도 1K --상한 12 --참고 <F02 hero> <F02 angle-left> <F02 exp-smile> <M07 hero> <M07 angle-left> <M07 exp-smile>
python -I -c "import sys; from PIL import Image; Image.open(sys.argv[1]).convert('RGB').save(sys.argv[2], 'WEBP', quality=78, method=6)" <고른 그림> experiences/synk-reserve/src/img/world-drama.webp
```

- 참고 사진은 `docs/마케팅/PULSE_AI모델_캐스팅_20260930/site/img/F02/`와 `M07/`의 정면 · 왼쪽 · 웃는 얼굴이다. 「Images 1 to 3」이 하린, 「4 to 6」이 노아다(12-08 아웃블루 도현에서 SWELL 노아로 교체).
- 화면이 기대는 자리: 붐 마이크 머리가 가로 52~62% · 세로 34~44%로 가장 높이 솟고, 왼쪽 촬영 조명 판 위끝이 그림 높이의 38%, 우산 위끝이 46%, 두 사람의 가슴께가 72%, 두 사람의 가로는 23~77%다. 칸은 마이크 머리 위끝을 글 아래에 맞추고, 위쪽의 하늘과 지붕에 칸 글이 얹힌다. 다시 구워 이 자리가 바뀌면 `reserve.css`의 `.pn-w-shot` 식과 `qa/두칸.cjs`의 두 배우 상자를 같이 고친다.
- 칸 바탕색 `#184470`은 그림 맨 위 하늘 색이다. 칸이 그림보다 길면 그 색으로 잇는다.
- 이안(M01) 얼굴을 함께 참고로 주면 시드림이 까닭 없이 실패했다(빈 `{}`, 크레딧은 빠지지 않음). 도현으로 바꾸니 한 번에 나왔다.

## 옛 WORLD 칸: 「어디에서 만날까요」가 한 글자씩 켜지는 저녁 거리(8초 고리, 12-07 저녁까지)

지금은 빌드가 옮기지 않는다. 다시 쓸 때를 위해 굽는 법만 남긴다.

공개된 「오늘의 하루」 3D 장면(`experiences/school-front/today3d`)을 녹화한다. 장면을 바꾸면 이 칸의 그림도 따라 바뀐다.

```
node experiences/synk-reserve/panels/world-rec.cjs <프레임 폴더>
python -I experiences/synk-reserve/panels/world-loop.py <프레임 폴더> <고리 폴더> 84
ffmpeg -framerate 30 -i <고리 폴더>/o%04d.png -c:v libx264 -preset slow -crf 22 -pix_fmt yuv420p -profile:v high -movflags +faststart -an experiences/synk-reserve/src/img/world.mp4
python -I -c "import sys; from PIL import Image; Image.open(sys.argv[1]).save(sys.argv[2], 'WEBP', quality=80, method=6)" <고리 폴더>/o0000.png experiences/synk-reserve/src/img/world.webp
```

- 녹화는 Edge(Playwright `msedge`)의 GPU로 한다. 1080×1350, 30fps, 8.6초. 기본값은 `world-rec.cjs` 위쪽 주석에 있다.
- `world.mp4`는 저장소 규칙(`*.mp4`)으로 git에 넣지 않는다. 공용 작업본의 `src/img/world.mp4`에 두고, 빌드는 그 파일이 없으면 공개본 git(`origin/main:reserve/img/world.mp4`)에서 꺼낸다. 처음 공개할 때처럼 둘 다 없으면 빌드가 멈춘다. 그때는 공용 작업본의 파일을 빌드하는 사본의 같은 자리에 둔다.
- 첫 장면 `world.webp`는 글자가 다 켜진 모습이다. 움직임 줄이기 설정이면 이 그림만 보인다.

## 몽글의 하루 띠: 첫 7일 동네 길(12-07 밤)

몽글 앱 첫 시안의 「나, 일주일 길」(`docs/디자인/몽글앱_첫시안_20261204/자산`의 street · litGa … litHakgyo · streetMongle, 자리는 그 폴더의 `sign.json` 「street」)에서 굽는다.

```
python -I -X utf8 experiences/synk-reserve/panels/mongle-street.py docs/디자인/몽글앱_첫시안_20261204/자산 experiences/synk-reserve/src/img
```

- 길 바탕 `ms-street.webp`(900×1350으로 줄여 약 154KB), 간판이 켜진 조각 여덟 `ms-ga` · `ms-bang` · `ms-ppang` · `ms-kkot` · `ms-keopi` · `ms-ramyeon` · `ms-chaek` · `ms-hakgyo`, 몽글 `ms-mongle.webp`가 나온다. 스크립트가 찍는 조각 자리(왼쪽 · 위 · 폭, %)는 `src/index.html`의 `.ms-lit` style 속성과 같아야 한다.
- 몽글이 서는 자리 · 크기(MG), 걷는 길(ROAD), 그날 밝아지는 가게 둘레(LIT)는 시안 원고.html의 표를 `src/app.js`의 `MS`에 옮겨 두었다. 그림을 바꾸면 세 곳(조각 자리, `MS`, `copy.js`의 `DAYS`)을 함께 고친다.

## 몽글 칸: 분홍 새벽 골목에 도착한 몽글과 「가방」 간판

몽글 앱 첫 시안의 첫 장면 「가, 장면 한 편」(`docs/디자인/몽글앱_첫시안_20261204/자산`의 titlePlate · titleCase · titleMongle)에서 굽는다.

```
python -I experiences/synk-reserve/panels/mongle-panel.py docs/디자인/몽글앱_첫시안_20261204/자산 <내보낼 폴더>
```

- 바탕 `mg-street.webp`(가방까지 붙인 판), 간판 글자가 버터색으로 켜진 `mg-ga.webp` · `mg-bang.webp`, 몽글 `mg-mongle.webp`가 나온다. 화면에서 겹쳐 놓고 「가」 「방」을 차례로 켠다.
- 조각 자리는 함께 나오는 `mg.json`에 있다. `reserve.css`의 `.mg-ga` · `.mg-bang` · `.mg-mo` 자리와 같아야 한다. 링크 미리보기 원고 `src/og.html`도 같은 자리를 쓴다.
