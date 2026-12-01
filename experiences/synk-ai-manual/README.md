# AI 매뉴얼 라이브 웹북 · synk.im/ai/manual/

책 『실전 AI & 바이브 코딩 매뉴얼』을 산 독자가 부록 2의 열람 코드를 넣고, 매주 바뀐 것만 보는 쪽이다. 설계와 검토 반영은 [설계.md](설계.md)에 있다.

지금 상태(2026-12-01): 원천과 시험까지 지었고 **아직 공개하지 않았다.** 겉은 유호님이 고르신 강의실 판이다(홈 「AI 활용 강의」 강의장 그림의 화면에 이번 주가 뜬다 — 시안 `docs/디자인/synk.im_AI매뉴얼웹북_20261130/가5판`). 책 자료가 아직 없어 지금 빌드는 **사전예약 판**을 짓는다(아래 「사전예약 판」). 공개 전에 남은 것은 아래 「공개 전에 남은 것」이다.

## 무엇이 어디에 있나

| 무엇 | 어디 |
|---|---|
| 화면 글, 열람 코드 해시, 메일 스위치, 폼 고정 값 | `src/copy.js` |
| 화면 동작과 순수 함수(시험 · 빌드가 함께 씀) | `src/manual.js` |
| 뼈대 | `src/index.html` |
| 겉(강의실 판 전부. 공용 v11 `detail.css`에 기대지 않는다) | `src/manual.css` |
| 강의장 그림(공개본 `assets/v12/home/hall.webp`와 같은 파일) | `src/assets/hall.webp` |
| 주간 3칸(매주 여기만 고친다) | `src/data/patchnotes.json` — 아직 없다 |
| 책 본문: 지휘 스위치 열둘, 점검표 넷, 킷 받은 뒤 할 일 | `src/data/book.json` — 아직 없다 |
| 스타터 킷 원본 | `src/kit/harness-starter-kit-v1.2.zip` — 아직 없다 |
| 빌드 → `dist/ai/manual/` | `node experiences/synk-ai-manual/build.mjs` |
| 시험 자료로 빌드 → `qa/build/ai/manual/` | `node experiences/synk-ai-manual/build.mjs --시험자료` |
| 노드 시험 | `node --test experiences/synk-ai-manual/app.test.js` |
| 브라우저 확인(크롬 · 파이어폭스 · 웹킷 × 375 · 390 · 768 · 1440) | `node experiences/synk-ai-manual/qa/확인.mjs [--dist]` |
| 미리 보기 서버(없는 길은 공개본에서 꺼냄) | `node experiences/synk-ai-manual/qa/serve.mjs [--dist]` → http://localhost:4991/ai/manual/ |

평문 열람 코드는 공개 저장소에 두지 않는다. 저장소 밖 `Documents/SYNK-보관함/AI매뉴얼/열람코드.txt`에만 있다. `src/copy.js`에는 해시만 있다. 판이 바뀌어 새 코드를 쓰면 보관함에 적고 해시를 목록에 더한다.

## 사전예약 판

유호님 12-01 「아직 준비가 안됐어 예시로 만들어서 만들어봐. 그림 그려놓고 흐리게 처리하고 (2027.2 출시, 현재 사전예약중)」.

- `src/copy.js`의 `PREORDER.on`이 켜져 있으면 `build.mjs`가 `index.html`의 `<!--PRE-->` 표식만 남긴 정적 쪽을 `dist/`에 짓는다. 열람 코드 칸, 책 본문, 자료 파일, `copy.js` · `manual.js`는 싣지 않는다.
- 강의장 화면 왼쪽에 흐린 책(`src/assets/book-blur.webp`), 오른쪽에 「2027.2 출시 · 현재 사전예약 중」이 뜬다. 아래 흰 칸에는 시험 자료로 연 웹북을 찍어 흐리게 한 예시 화면(`peek-wide.webp` · `peek-tall.webp`)이 있다. 예시 글 자체는 공개 쪽에 싣지 않는다.
- 사전예약을 받는 단추는 아직 없다. 책 사전예약 주소를 받으면 이 칸에 잇는다.
- 책 그림 다시 굽기: `python -X utf8 "docs/디자인/synk.im_AI매뉴얼웹북_20261130/가2판/블렌더/인쇄면.py" <인쇄면>` → `blender -b --factory-startup -P "…/가2판/블렌더/책.py" -- <인쇄면> <폴더> tall 1200 160` → `python -X utf8 experiences/synk-ai-manual/art.py book <폴더>/base.png experiences/synk-ai-manual/src/assets/book-blur.webp`. 실제 표지를 받으면 `인쇄면.py`의 표지 그림만 바꾼다.
- 예시 화면 다시 찍기: `node experiences/synk-ai-manual/build.mjs --시험자료` → `node experiences/synk-ai-manual/qa/엿보기.mjs`.
- 책이 나오면 `PREORDER.on`을 끄고 실제 자료로 짓는다. 그 전에 책 판을 실제 자료로 지어 보려면 `build.mjs --책판`.

## 받을 자료를 옮기는 법

프로토타입 HTML과 ZIP을 받으면 다음 셋을 채운다. 꼴은 `test-fixtures/`의 같은 이름 파일과 같다. 빌드가 꼴을 검사하고 틀리면 멈춘다.

1. `src/data/book.json`: 프로토타입의 지휘 스위치 열둘(`id` · `group` · `name` · `when` · `prompt`), 점검표 넷(`id` · `text`), ZIP을 받은 뒤 할 일(`kitHowto`, 두세 줄).
2. `src/data/patchnotes.json`: 첫 주. 꼴은 설계.md 「데이터」 절.
3. `src/kit/harness-starter-kit-v1.2.zip`: 받은 원본 그대로. 여섯 파일이어야 한다. 한글 이름은 UTF-8 깃발이 없으면 CP949로 읽는다.

## 매주 하는 일

1. `src/data/patchnotes.json` 맨 앞에 한 주를 더한다. `week`는 그 주 월요일, `published`는 올린 날이다. 판결을 고치면 그 주에 `revised: { date, note }`를 더한다.
2. `node experiences/synk-ai-manual/build.mjs`
3. `node experiences/synk-ai-manual/qa/확인.mjs --dist --엔진 chromium`으로 문턱이 풀린 화면에 새 주가 그려지는지 본다. 자동 관문은 문턱 앞만 열기 때문이다.
4. `node tools/공개.js 올리기 --원본 C:/Users/q1212/Documents/SYNK-appsscript/experiences/synk-ai-manual/dist ai/manual --전부 --후보폴더 <후보>`로 미리 본다.
5. 검수 묶음을 카본에게 보인다. 글만 바뀐 주는 `--페이블생략 "주간 글만 바뀜"`, 화면 코드가 바뀐 주는 Fable 최종까지.
6. `--실행 --계획 <해시> --검수 <이름>`으로 올린다. 걸린 시간은 첫 주에 재서 여기에 적는다.

## 공개 전에 남은 것

- **도구 이름 예외(설계 D1)는 끝났다.** 유호님이 12-01 「웅 전부 허용할게」로 이 책의 도구 이름을 모두 허용하셨다. 배포 점검 `check.mjs`의 `skipPage`와 `tools/공개.js`의 `도구안내`에 `ai/manual/`을 더했다. 이 PC 경로, 그림의 생성 도구 표시, 거둔 말은 이 쪽에서도 계속 막힌다. 관문 검수는 `.tmp/검수/ai-manual-toolname-1201`(카본 1건 반영, Fable 1건 후속)이다.
- **MP3를 싣기 전에 태그 검사부터.** 이 쪽의 MP3는 생성 도구 태그를 아무 검사도 보지 않는다(Fable F1, P2). 낭독이나 배경음을 넣게 되면 먼저 `tools/공개.js`의 제작 표시 검사가 `ai/manual/`의 MP3 태그를 보게 고치고 검수를 받는다.
- **받을 자료 셋**(위 절).
- **/ai/ 진입 링크 한 곳**: `docs/디자인/synk.im_줄이기_20261125/공개빌드/짓기.py`. 다른 작업이 자주 고치는 빌드라 웹북 공개 때 맨 마지막에 얹는다.
- **카본 검수 → Fable 최종**(고객 화면 행). 시험 자료 판으로 먼저 받고, 실제 자료를 옮긴 판은 바뀐 곳만 다시 보인다.

## 켜지 않은 것

- **주간 요약 메일 칸**(`MAIL.open = false`, 설계 D2). 켜는 조건: 보내는 도구, 매주 발송을 늘 해도 된다는 유호님 말씀(결정 한 줄), 회사 서버 관심 등록의 `ai-manual-weekly` 상품 줄과 처리방침 한 · 영 새 절의 공개. 문의 내용 꼴과 동의 칸 값은 지금 시험이 지킨다.
- **구매처 링크**(`BUY.open = false`, 설계 D3). 켜기 전에 「크몽 독자에게 다른 판매처 링크를 보여도 되는가」를 여쭙는다.
- **방문 기록**: 넣지 않았다. 넣으면 처리방침의 쪽 목록도 고친다.

## 기대는 것

- 공개본 파비콘만. 겉과 강의장 그림은 이 쪽이 가진다. 홈의 강의장 그림이 바뀌어도 이 쪽은 그대로다.
- 글꼴은 이 쪽이 따로 굽는다. SUIT Variable을 쓰인 글자로 줄이고 이름을 SYNK Manual Sans로 바꾼다(OFL 예약 이름). DM Mono는 라틴만 줄인다. 공용 v11 글꼴은 다른 쪽 글자 1,052자뿐이라 쓰지 않는다.
- 크롬 확인은 이 PC의 크롬(`channel: chrome`)으로, 파이어폭스는 데스크톱 앱 꾸러미 경로로 띄운다(현장 노트 「시험_화면확인」 10-20).
