# SYNK LEVEL 문

`https://synk.im/level/`의 원본. 토픽 점수를 넣거나 10분 문제를 풀면 어디서 시작할지, 고른 시험까지 하루 몇 분 공부할지 보인다. 로그인이 없고, 넣은 점수는 이 기기 밖으로 보내지 않는다. 4급 과정의 첫 두 단원과 AI 선생님도 이 폴더에 붙는다.

- 설계 정본은 [한국어앱 재설계](../../docs/한국어앱_재설계_20261222.md), AI 선생님은 [따로 한 장](../../docs/한국어앱_AI선생님_설계_20261222.md)이다. 화면의 말, 셈, 글자와 색의 역할을 바꾸기 전에 거기부터 고친다.
- 짓기: `node experiences/synk-level/tools/build-synk-level.mjs`(→ `dist/`). 공개는 깨끗한 사본에서 지은 `dist/`를 `node tools/공개.js /level/=<그 폴더>`로 올린다.
- 이 PC에서 보기: 지은 뒤 `node experiences/synk-level/tools/serve.mjs 5521` → `http://127.0.0.1:5521/level/`
- 시험: `node --test experiences/synk-level/synk-level.test.mjs experiences/synk-level/content.test.mjs experiences/synk-level/course.test.mjs`
- 화면 확인: `node experiences/synk-level/qa/screen.mjs`(1분 남짓, 캡처는 `.tmp/synk-level-qa/`). 공부 화면은 `node experiences/synk-level/qa/study.mjs`(가짜 단원으로 돈다, 캡처는 `.tmp/synk-level-study-qa/`). 화면을 고칠 때마다 돌리고 캡처를 눈으로도 본다. 이름 앞글자를 쉼표로 주면 그 장면만 돈다(`ko-390,자판`).
- 진짜 원고로 끝까지: `node experiences/synk-level/qa/course.mjs`(4분쯤, 두 단원 48개 공부를 세 언어와 세 크기로 눌러 본다). 원고를 고친 뒤 돌린다. 걸린 화면만 `.tmp/synk-level-course-qa/`에 남고, `ko-390-u13-1일 --그림`처럼 부르면 그 장면을 모두 찍는다.
- 단원 원고 확인: `node experiences/synk-level/tools/check-unit.mjs u13 u14`

## 어디를 고치나

| 바꿀 것 | 자리 |
|---|---|
| 화면의 글 | 문은 `content/copy.json`, 공부 화면은 `content/study-copy.json`. 세 언어의 이름과 빈칸이 같아야 한다. 현지어는 검수를 받은 뒤 넣는다 |
| 단원의 내용 | `content/u13/`, `content/u14/`. 쓰는 법은 `content/단원_작성기준.md`. 한 글자만 바뀌어도 검수를 다시 받아야 공개 묶음에 실린다 |
| 단원 검수 | `tools/sheet.mjs`가 검수자에게 줄 문제지와 원고를 뽑고 답을 채점한다. 부탁글은 `content/검수/`의 세 장(풀기, 내용, 말)이고, 서로 다른 두 검수의 통과를 `content/<단원>/review.json`에 적는다 |
| 단원의 소리 | `node experiences/synk-level/tools/bake-unit.mjs u13`이 새로 만들 줄을 알려 주고, `--굽기`를 붙이면 만든다. 대본이 바뀐 것만 다시 만든다 |
| 열린 주와 여는 날 | `content/weeks.json`. 정말로 연 주만 `open`으로 바꾼다. 여는 날이 지났는데 열지 못했으면 화면은 날짜를 말하지 않는다 |
| 시험 날짜 | `../play-common/topik-calendar.json`. 다른 화면들과 함께 쓴다. 바뀌면 다시 짓고 다시 공개해야 화면에 나온다 |
| 10분 문제 | `tools/make-check.mjs`의 고른 목록을 바꾸고 돌린다. `content/check.json`을 손으로 고치지 않는다 |
| 사진 | 원본은 `tools/photo/`, 화면용은 `python -X utf8 experiences/synk-level/tools/photo.py`가 짓는다. 다섯 장은 같은 자리의 한 구도라 하나만 바꾸면 계절이 바뀔 때 건물이 어긋난다. `room-<장소>` 열두 장은 공부 화면의 장소 사진이고, 실은 단원이 부르는 것만 묶음에 들어간다. 장소 이름은 `lib/stage.mjs`의 `LOOK`에 있고, 그 값은 휴대폰에서 가운데에 올 물건(책상의 전화기, 동아리방의 샌드위치)의 가로 자리다. 전화와 단체방 사진은 `tools/phone/`의 두 파일로 굽는다(휴대폰 화면은 `screen.mjs`, 책상은 블렌더 `desk.py`). 천장 선이 위 띠와 엇갈리는 방은 `photo.py`의 `CROP`에서 그 아래를 쓴다 |
| 링크를 보냈을 때 보이는 그림 | `node experiences/synk-level/tools/share.mjs` → `img/share.jpg` |
| 숫자와 글이 서는 자리 | `lib/stage.mjs`. 재고 움직이는 일은 `app.mjs`의 `place()` |

`lib/`는 화면을 모르는 순수 셈이고 `app.mjs`가 문의 화면, `study.mjs`가 공부 화면이다. 공부 화면의 코드와 글은 열린 단원이 있을 때만 따로 받으니, 문에서 쓸 글을 `study-copy.json`에 넣지 않는다. `lib/store.mjs`는 이 기기의 기록, `lib/carry.mjs`는 다른 기기로 옮기는 주소, `lib/level-action.mjs`는 이름과 점수 없이 세는 행동 넷이다.

## 정해 둔 것

- 숫자는 셈에서만 나온다. 72시간은 가장 짧게 잡은 시간이고 합격을 약속하지 않는다. 열두 주가 다 열리기 전에는 끝나는 날을 화면에 적지 않는다.
- 큰 숫자는 한 화면에 하나, 노랑은 「지금 여기」에만 쓴다.
- 인스타그램 같은 앱 안의 브라우저에서는 기록이 쉽게 사라진다. 10분 문제를 시작하기 전에 크롬이나 사파리로 여는 길을 먼저 보인다.
- 이어 하기 주소에는 끝낸 공부, 계획, 시작할 자리만 담는다. 점수와 답은 담지 않는다.
