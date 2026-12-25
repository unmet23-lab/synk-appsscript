# SYNK LEVEL 문

`https://synk.im/level/`의 원본. 토픽 점수를 넣거나 10분 문제를 풀면 어디서 시작할지, 고른 시험까지 하루 몇 분 공부할지 보인다. 로그인이 없고, 넣은 점수는 이 기기 밖으로 보내지 않는다. 시험을 고르면 4급 과정의 첫 두 단원(15분 공부 48번)을 바로 시작한다. AI 선생님도 이 폴더에 붙는다.

- 설계 정본은 [한국어앱 재설계](../../docs/한국어앱_재설계_20261222.md), AI 선생님은 [따로 한 장](../../docs/한국어앱_AI선생님_설계_20261222.md)이다. 화면의 말, 셈, 글자와 색의 역할을 바꾸기 전에 거기부터 고친다.
- 짓기: `node experiences/synk-level/tools/build-synk-level.mjs`(→ `dist/`). 공개는 깨끗한 사본에서 지은 `dist/`를 `node tools/공개.js 올리기 level=<그 폴더>`로 올린다. 사전예약, 이 앱, 만료일 확인을 함께 고쳤으면 되도록 한 커밋에 담고, 나눠야 하면 이 차례로 올린다. 새 사전예약 쪽이 있어야 여기서 고른 앱을 다시 묻지 않고, 만료일 확인의 새 단추는 이 앱이 있어야 빈 쪽으로 가지 않는다.
- 이 PC에서 보기: 지은 뒤 `node experiences/synk-level/tools/serve.mjs 5521` → `http://127.0.0.1:5521/level/`
- 시험: `node --test experiences/synk-level/synk-level.test.mjs experiences/synk-level/content.test.mjs experiences/synk-level/course.test.mjs experiences/synk-level/teacher-bank.test.mjs experiences/synk-level/teacher.test.mjs experiences/synk-level/teach.test.mjs experiences/synk-level/qa/teacher/key-fix.test.mjs`
- 화면 확인: `node experiences/synk-level/qa/screen.mjs`(2~3분, 캡처는 `.tmp/synk-level-qa/`. 원고를 고쳐 검수 기록이 아직 없을 때는 `--미리`를 붙인다). 공부 화면은 `node experiences/synk-level/qa/study.mjs`(가짜 단원으로 돈다, 캡처는 `.tmp/synk-level-study-qa/`). 화면을 고칠 때마다 돌리고 캡처를 눈으로도 본다. 이름 앞글자를 쉼표로 주면 그 장면만 돈다(`ko-390,자판`).
- 선생님 화면: `node experiences/synk-level/qa/teach.mjs`(2분쯤). 가짜 답으로 짧은 글 고치기의 갈래를 모두 눌러 본다. 서버는 부르지 않고 캡처는 `.tmp/synk-level-teach-qa/`에 남는다.
- 진짜 원고로 끝까지: `node experiences/synk-level/qa/course.mjs`(4분쯤, 두 단원 48개 공부를 세 언어와 세 크기로 눌러 본다). 원고를 고친 뒤 돌린다. 걸린 화면만 `.tmp/synk-level-course-qa/`에 남고, `ko-390-u13-1일 --그림`처럼 부르면 그 장면을 모두 찍는다.
- 단원 원고 확인: `node experiences/synk-level/tools/check-unit.mjs u13 u14`

## 새 화면 「꾹」(`press/`, 공개 전)

말랑한 젤리에 든 말을 종이에 꾹 눌러 찍는 새 화면이다. `https://synk.im/level/`에는 아직 위의 도구로 지은 옛 화면이 있고, 유호님이 좋다고 하신 뒤에 바꾼다. 왜 이렇게 지었는지는 [설계 글](../../docs/디자인/synk-level_꾹_20261224/README.md)에 있다.

- 고치며 보기: `node experiences/synk-level/press/dev.mjs 5531 --games=<게임 셋을 모아 둔 폴더>`. 열 때마다 새로 묶는다. 끝에 `--built`를 붙이면 공개할 꼴로 묶어 `/level/`에서 연다.
- 짓기: `node experiences/synk-level/press/build.mjs --games=<같은 폴더>` → `press/dist/`. 파일마다 내용의 지문이 붙어 새로 올려도 옛 그림이나 소리가 섞이지 않는다. 앱이 파일을 부를 때는 언제나 `press/files.mjs`의 `fileAt()`을 거친다. 그러지 않은 파일은 묶음에 실리지 않는다.
- 작은 글꼴: 쓰는 글자만 추린 것이다. 지을 때 「작은 글꼴에 없는 글자」가 나오면 `python -X utf8 experiences/synk-level/press/fonts/make.py`로 다시 추린다.
- 게임: 되살리기와 「놀기」에서 리듬, 경주, 부엌을 연다. 앱과 게임의 약속은 [공통 기준](../synk-games/README.md)에 있다.
- 시험: `node --test experiences/synk-level/press/*.test.mjs`. 눈으로 볼 때는 `press/qa/day.mjs`(하루), `sweep.mjs`(공부 48개 전체), `play.mjs`(소리까지 담은 영상)를 쓴다. 앞에 `PORT=<번호>`를 붙이면 그 서버를 본다.

## 어디를 고치나

| 바꿀 것 | 자리 |
|---|---|
| 화면의 글 | 문은 `content/copy.json`, 공부 화면은 `content/study-copy.json`. 세 언어의 이름과 빈칸이 같아야 한다. 현지어는 검수를 받은 뒤 넣는다 |
| 단원의 내용 | `content/u13/`, `content/u14/`. 쓰는 법은 `content/단원_작성기준.md`. 한 글자만 바뀌어도 검수를 다시 받아야 공개 묶음에 실린다 |
| 단원 검수 | `tools/sheet.mjs`가 검수자에게 줄 문제지와 원고를 뽑고 답을 채점한다. 부탁글은 `content/검수/`의 세 장(풀기, 내용, 말)이고, 서로 다른 두 검수의 통과를 `content/<단원>/review.json`에 적는다 |
| 단원의 소리 | `node experiences/synk-level/tools/bake-unit.mjs u13`이 새로 만들 줄을 알려 주고, `--굽기`를 붙이면 만든다. 대본이 바뀐 것만 다시 만든다 |
| AI 선생님이 고를 물음 | `content/teacher/asks.json`. 장면마다 열 개, 잊은 말마다 두 쌍이고 두 검수를 마쳤다. 아직 화면에서 쓰지 않는다. 고친 뒤에는 `node experiences/synk-level/tools/check-asks.mjs`로 보고 두 검수를 다시 받는다 |
| AI 선생님을 부르는 앱 모듈 | `lib/teacher.mjs`. 서버를 부르는 곳은 여기 하나다. 꺼져 있거나 실패하면 `own`을 돌려주고 화면은 미리 쓴 길로 끝낸다. 보내는 통로 `post`는 밖에서 받으며, `/level/`의 로그인을 잇는 일은 아직 남았다 |
| 짧은 글을 AI 선생님에게 보여 주는 화면 | `teach.mjs`, 문구는 `content/teacher-copy.json`, 고침을 문장에 올리는 셈은 `lib/fixes.mjs`. 스위치는 꺼져 있어 공개 묶음에는 코드도 글도 실리지 않는다(`tools/build-synk-level.mjs`의 `teacherOf`). 켜는 것은 시험뿐이고(`fakeTeacher`), 로그인을 이은 뒤 진짜 통로 `{ post, login }`을 넘기면 열린다 |
| AI 선생님의 정답표 | `qa/teacher/key-fix.json`. 짧은 글 고치기의 여는 기준을 재는 글 257개다. 굳힌 뒤에는 고치지 않는다 |
| AI 선생님의 서버 묶음 | 과제는 단원 원고, 덧붙임은 `content/teacher/tasks.json`이다. 단원의 쓰기 과제나 말하기 물음, 문형 풀이, `lib/write.mjs`를 고치면 `node experiences/synk-level/tools/build-teacher-bank.mjs --talk <SYNK-talk 폴더>`로 서버의 생성물 셋을 다시 짓는다. 화면과 서버의 지문이 다르면 선생님은 쉬고 미리 쓴 길로 간다. 서버를 먼저 올리고 화면을 나중에 올린다 |
| 열린 주와 여는 날 | `content/weeks.json`. 정말로 연 주만 `open`으로 바꾼다. 여는 날이 지났는데 열지 못했으면 화면은 날짜를 말하지 않는다 |
| 시험 날짜 | `../play-common/topik-calendar.json`. 다른 화면들과 함께 쓴다. 바뀌면 다시 짓고 다시 공개해야 화면에 나온다 |
| 10분 문제 | `tools/make-check.mjs`의 고른 목록을 바꾸고 돌린다. `content/check.json`을 손으로 고치지 않는다 |
| 사진 | 원본은 `tools/photo/`, 화면용은 `python -X utf8 experiences/synk-level/tools/photo.py`가 짓는다. 다섯 장은 같은 자리의 한 구도라 하나만 바꾸면 계절이 바뀔 때 건물이 어긋난다. `room-<장소>` 열세 장은 공부 화면의 장소 사진이고, 실은 단원이 부르는 것만 묶음에 들어간다. 장소 이름은 `lib/stage.mjs`의 `LOOK`에 있고, 그 값은 휴대폰에서 가운데에 올 물건(전화하는 나, 동아리방의 샌드위치)의 가로 자리다. `RIM`은 그 방의 물건이 시작하는 높이라, 휴대폰의 공부 화면에서 글이 그 바로 위에 선다. 사진을 바꾸면 두 값을 함께 본다. 전화하고 글을 쓰는 학생은 문의 사진에서 걸어가던 그 사람이라 뒷모습이나 손으로만 나온다. 글을 쓰는 자리(`writing`)는 먹던 샌드위치와 주문 쪽지가 곁에 있는 책상이다. 단체방 사진은 `tools/phone/`의 두 파일로 굽는다(휴대폰 화면은 `screen.mjs`, 책상은 블렌더 `desk.py`). 천장 선이 위 띠와 엇갈리는 방은 `photo.py`의 `CROP`에서 그 아래를 쓴다 |
| 링크를 보냈을 때 보이는 그림 | `node experiences/synk-level/tools/share.mjs` → `img/share.jpg` |
| 숫자와 글이 서는 자리 | `lib/stage.mjs`. 재고 움직이는 일은 `app.mjs`의 `place()` |

`lib/`는 화면을 모르는 순수 셈이고 `app.mjs`가 문의 화면, `study.mjs`가 공부 화면이다. 공부 화면의 코드와 글은 열린 단원이 있을 때만 따로 받으니, 문에서 쓸 글을 `study-copy.json`에 넣지 않는다. `lib/store.mjs`는 이 기기의 기록, `lib/carry.mjs`는 다른 기기로 옮기는 주소, `lib/level-action.mjs`는 이름과 점수 없이 세는 행동 넷이다.

## 정해 둔 것

- 숫자는 셈에서만 나온다. 72시간은 가장 짧게 잡은 시간이고 합격을 약속하지 않는다. 열두 주가 다 열리기 전에는 끝나는 날을 화면에 적지 않는다.
- 큰 숫자는 한 화면에 하나, 노랑은 「지금 여기」에만 쓴다.
- 휴대폰에서 읽는 글은 제목이 그 장소의 사진 위에 서고 흰 종이가 그 아래에서 시작한다. 밀면 종이가 사진과 제목을 덮고 올라와 글만 남는다(`rise`, 시작하는 높이는 `app.mjs`의 `--open`). 휴대폰에서 쓸 때는 몇 자까지 썼는지가 사진 위에 크게 서고 판에는 내 글만 놓인다. 과제와 표는 「과제 다시 보기」로 연다. 폭 900px부터는 왼쪽에 흰 지면, 오른쪽에 그 장소의 사진과 판이 선다. 읽고 답하면 글이 물러나고, 방금 푼 물음 아래에 근거가 든 문장만 사진 위에 크게 서며 답을 정하는 말만 굵다. 「글 다시 보기」를 누르면 읽던 글이 그 문장 자리에서 다시 펴진다. 그 글에서도 근거가 든 문장은 검고 답을 정하는 말만 굵으며 나머지는 옅다(`lib/text.mjs`의 `nearOf`). 짜임은 `study.mjs`의 `leafOf`, `citedIn`, `page`, 겉은 `app.css`의 `.leaf`와 `.page`다. 글의 자리를 옮기면 `qa/study.mjs`의 「지면」 장면을 돌린다.
- 답한 뒤의 판에서 굵은 것은 맞는 답 하나다. 다른 것을 골랐으면 맞는 답에 체크, 내가 고른 것에 가위표가 서고 저마다 까닭이 하나씩 온다(번호는 화면 낭독기만 읽는다). 자료를 다시 보는 단추(글로 보기, 표 다시 보기, 과제 다시 보기)는 위 띠의 끝에 둔다. 빈칸 과제와 휴대폰에서 쓰는 동안에는 「다음」 곁에 선다. 판에는 지금 읽을 것만 남긴다.
- 말하기 뒤에는 모범 답이 하나씩 사진 위에 서고, 다른 자리에도 그대로 가져다 쓸 말(원고의 `keep`)만 굵다. 받은 물음과 내 답은 판에 주고받은 차례로 선다. 장소 사진은 그 자리에서 하는 이야기가 보이게 고른다(샌드위치 수를 묻는 전화면 카운터 앞에서 전화하는 학생과 샌드위치, 카페의 주문으로 쓰는 글이면 먹던 샌드위치와 주문 쪽지 곁에서 글을 쓰는 내 손). 사진 속 화면에는 단추를 그리지 않는다. 진짜 단추와 헷갈린다.
- 글 고치기는 스스로 확인할 물음이 사진 위에 하나씩 서고, 판에는 내 글에서 그 물음이 보라는 대목만 놓인다(`probe`, 대목은 `lib/write.mjs`의 `passageOf`). 대목은 짚은 말이 든 첫 문장부터 마지막 문장까지 끊지 않고 이으며 사이에 낀 문장은 옅다. 사이를 빼면 「그래서」가 엉뚱한 문장을 이어받는다. 표의 수를 보라는 물음에는 표가 곁에 서고, 내 글에 아직 없는 수는 표에서도 가늘다. 물음을 다 본 뒤 마지막 걸음에서 모범 답과 견준다(`compare`). 휴대폰에서는 내 글과 번갈아, 큰 화면에서는 지면에 나란히 본다. 빈칸 과제에서는 그때 모범 답이 칸 바로 아래에 나온다(`gapsFixed`). 글자 수는 쓰거나 고치는 동안에만 보인다. 기계가 찾은 것은 고칠 것이 있을 때만 물음 곁에 적고, 다 맞으면 마지막 걸음에서 한 줄로 알린다(`found`).
- 인스타그램 같은 앱 안의 브라우저에서는 기록이 쉽게 사라진다. 10분 문제를 시작하기 전에 크롬이나 사파리로 여는 길을 먼저 보인다. 공부를 시작한 뒤에는 첫 공부를 끝냈을 때와 그 뒤 열두 개마다 오늘 화면에서 한 번 알린다(`app.mjs`의 `offer`). 아이폰이나 저장이 막힌 브라우저에서는 이어 하기 주소를 자기 메신저에 보내 두라고 한다. 아이폰의 사파리는 이레 동안 쓰지 않은 쪽의 기록을 지운다.
- 하루는 기기가 있는 곳의 날짜로 센다(`lib/plan.mjs`의 `localDay`). 한국 날짜(`today`)는 과정이 열리는 날에만 쓴다. 일요일은 쉬는 날이라 칸이 없고, 처음 온 날이 일요일이면 보통 날과 같다.
- 기록은 적을 때마다 다시 읽어 그 위에 바뀐 칸만 얹는다(`store.set`). 창이 둘이어도 옛 값으로 덮지 않는다. 켜 둔 채 날이 바뀌거나 다른 창에서 공부했으면 다시 보일 때 오늘 화면을 새로 그린다(`wake`). 전에 고른 시험이 지났거나 너무 가까워졌어도 말없이 다른 시험으로 바꿔 적지 않는다.
- 화면 코드에 뒤돌아보는 정규식(`(?<=`과 `(?<!`)을 쓰지 않는다. 16.4보다 앞선 iOS의 사파리에서는 쪽 전체가 멈춘다. 문장 뒤에서 나눌 때는 `lib/text.mjs`의 `splitAfter`를 쓴다. 짓는 도구와 시험이 막는다.
- 이어 하기 주소에는 끝낸 공부, 계획, 시작할 자리만 담는다. 점수와 답은 담지 않는다. 10분 문제 화면에서 옮기면 주소 끝에 `&check`가 붙어, 옮긴 브라우저에서도 그 화면에 선다.
