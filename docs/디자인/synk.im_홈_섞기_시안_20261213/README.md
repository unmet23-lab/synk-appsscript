# synk.im 홈 첫 화면 섞기 시안 (2026-12-13)

유호님 12-13 「지금 슬로건은 참 좋은데 바로 밑에 메뉴들이 좀 직관적이지 않고 아쉽더라고 … 전 버전인 메뉴 3개 있던게 더 직관적이고 좋을것같아」에 맞춘 시안이다. 지금 홈의 슬로건과 머리 메뉴, 그 아래 구역(엔터테인먼트와 SHIFT, 새 소식)은 그대로 둔다. 슬로건 바로 아래의 장면 다섯 칸(RIVET, 〈방빵팡〉, 호텔 프런트, 솔리오, NOCTIN)만 12-08까지 홈의 큰 세 칸으로 바꿨다.

## 보기

`node docs/디자인/synk.im_홈_섞기_시안_20261213/serve.mjs`를 켜면 http://127.0.0.1:5396/ 에서 섞은 시안, 지금 홈, 앞 판 홈을 PC와 휴대폰으로 나란히 본다(단축키 1~5 보기, P/M 화면, I 설명, O 새 창). 앞 판 홈은 지금 저장소에 자산이 없어 공개 저장소(`synk-vendor/synk-policy-publish.git`)의 12-08 19:23 커밋 `f4e9db2de5`를 git으로 바로 읽는다. 시안 서버는 synk.im에서 아무것도 받지 않고 방문 측정 스크립트는 빈 파일로 돌린다.

## 세 칸

| 칸 | 윗줄과 큰 이름(카본 12-13) | 가는 곳 | 사진 |
| --- | --- | --- | --- |
| 유학 | 졸업 뒤까지 챙기는 / 한국 유학 | `/entertainment/life/` | `path-campus-hero.webp` |
| AI | 일에 바로 쓰고 배우는 / 업무용 AI | `/shift/` | `shift-solio-studio.webp` |
| 광고 | 브랜드를 선명히 남기는 / 광고와 모델 | `/entertainment/marketing/` | `pulse-rivet-f12.webp` |

앞 판 글은 「끝까지 책임지는 한국 유학」, 「실전 AI 활용 강의」, 「브랜드를 드라마로 만드는 광고」였다. 사업이 바뀌어(울란바토르 교실 미노출, 유학 관리, SHIFT) 카본이 새로 썼다. 영어판(With you past graduation / Study in Korea, Ready to use and learn / AI for Work, Keeping your brand vivid / Ads and Models)도 `doors.json`에 있다.

- 광고 칸은 RIVET 단체 사진이 어떻게 잘라도 이름이 얼굴에 겹쳐 멤버 한 사람 사진으로 바꿨다.
- PC 1440×900에서 슬로건과 세 칸이 첫 화면에 함께 들어오도록 슬로건 글자를 117px에서 94px 정도로 줄였다. 휴대폰 390×844도 세 칸이 첫 화면에 다 보인다.
- 이름표 대비는 글자를 지운 실제 화면 픽셀로 쟀다(PC와 휴대폰 12개 모두 기준 이상, 가장 낮은 값 4.29는 큰 글 기준 3 위).

## 다시 만들기

`doors.json`을 고치고 `node docs/디자인/synk.im_홈_섞기_시안_20261213/build-mix.mjs`를 돌리면 지금 홈(`experiences/synk-home-v2/public/index.html`)에서 `mix.html`을 새로 만든다.
