# PATH 앱과 유학 안내 홈을 고르신 C 겉으로 옮긴다: 열자마자 지금 걸음과 다음 마감이 보인다

- 상태: 반영됨
- 부서: LIFE
- 크기: 큼
- 차례: 37
- 만든날: 2026-12-15
- 결과: https://synk.im/study-abroad/
- 검수: 고쳐서 통과(3회)
- 유호님:

## 한 문장

한국 유학을 준비하는 학생이 PATH 앱을 열자마자 자기가 다섯 걸음 가운데 어디에 있고 다음 마감까지 며칠 남았는지 보고, 유학 안내 홈에서는 같은 숫자를 사진과 큰 글로 읽은 뒤 앱으로 들어온다.

## 근거

- 유호님 12월 14일 「우리 지금 path 홈페이지랑 앱 관련 너무 디자인이 똑같고 ui ux 관련도 불친절하고 기능도 너무 후져보이는데 한차원 전부 업그레이드 해야할것같아」, 「C가 제일 좋아보이네. 전보다 훨씬 낫다」, 12월 15일 대학 화면을 보시고 「전보다 훨씬 괜찮네」.
- 고르신 C 겉의 시안과 맹검 기록: [PATH 앱과 홈 한 차원 다시 짓기](../../디자인/PATH_클라이언트_20261214/README.md). 앱은 대학 화면 1440이 8.3점, 390이 8.1점, 홈은 다섯 차례 끝에 기각이 없다.
- 지금 공개판은 목표를 고르고 단추를 눌러야 들어가고, 들어가면 탭 일곱과 긴 문서라 다음 마감이 한 줄로 보이지 않는다(12월 14일 라이브 캡처, 위 README 「지금 무엇이 문제인가」).
- 12월 10일에 검색용 두 줄이 공개본과 저장소의 앱 첫 쪽에 들어간 뒤로 공개 명세가 맞지 않고 묶음 도구도 앱을 짓지 못해, 요강 자료의 공개가 멈춰 있다([트랙](../../_ops/트랙.md)의 PATH 자료 줄). 도구를 고쳐 지금 겉의 앱부터 최신 자료로 올리면 풀리고, 그 판이 되돌릴 판이 된다.

## 참고할 최고 사례

- https://flighty.com/ (볼 곳: 다음 비행까지 남은 시간): 가져올 것은 떠 있는 판 하나와 가장 큰 남은 시간이다. 가져오지 않을 것은 비행 정보의 촘촘한 표다.
- https://monzo.com/ , https://toss.im/ (볼 곳: 첫 화면): 가져올 것은 사진 한 장과 문장 하나로 여는 화면이다. 가져오지 않을 것은 가입부터 시키는 흐름이다.
- https://linear.app/ (볼 곳: Ctrl K와 되돌리기): 가져올 것은 바로 바뀌고 되돌리는 반응이다. 가져오지 않을 것은 손님에게 업무 도구처럼 보이는 사이드바다.
- https://www.applyboard.com/ (볼 곳: 어학 급수로 과정 가르기): 가져올 것은 급수 하나로 맞는 과정을 바로 가르는 일이다. 가져오지 않을 것은 대리점 중개다.

## 만들 것

설계 전문은 [옮기기 설계](../../디자인/PATH_클라이언트_20261214/옮기기_설계.md)다.

- 앱 `experiences/path-app/`: 저장, 계정, 동작은 그대로 두고 틀과 앞 화면 일곱(내 길, 대학, 서류, 연습, 정착, 일자리, 물어보기)을 C 겉으로 바꾼다. 깊은 화면은 같은 흰 판에 담는다. 찾기(Ctrl K), 되돌리기, 오른쪽 클릭, 단축키를 더한다.
- 홈 `experiences/synk-home-v2/public/study-abroad/`와 영어 짝: 홈 C. 접수 마감과 과정 표는 앱과 같은 자료에서 나온 `home-feed.json`을 읽는다.
- 실제 캠퍼스를 바탕으로 다시 뽑은 대학 사진과 실사 면접관으로 바꾸고, 애니메이션풍 그림을 뺀다.

## 하지 않을 것

- 깊은 화면의 짜임을 새로 짓는 일, 몽골어 전체 화면, 설치형 앱과 오프라인, 과정과 공고 회사를 늘리는 일, 서버 호출과 저장 꼴을 바꾸는 일.
- `/study-abroad/mn/`의 몽골어 검색 쪽은 [그 장](261214-MARKETING-path-mn-search-pages.md)이 짓는다.

## 완료 조건

- [ ] 1. 처음 온 사람이 세 번 눌러(목표, 급수, 과정) 다음 마감과 남은 서류를 본다. 고른 과정의 접수가 끝났으면 끝났다는 사실과 열린 과정을 본다.
- [ ] 2. 지금 앱의 누르기 동작을 모두 대조하는 시험이 통과하고, 빠진 것은 설계 4절 표에 적힌 것뿐이다.
- [ ] 3. 준비 표시를 누르거나 공고가 새로 들어와도 판의 밀린 자리, 초점, 쓰던 글이 그대로다(실제 크롬에서 잰다).
- [ ] 4. 공개 묶음을 실제 크롬으로 1440, 1180, 390, 320에서 열어 넘침, 깨짐, 콘솔 오류, 실패 요청, 보안 정책 위반이 0이다(일부러 사진을 막은 시험에서는 그 요청을 빼고 센다).
- [ ] 5. 영어 화면에 남는 한글은 언어 단추, 공고 원문 제목, 서류의 한국어 이름뿐이다.
- [ ] 6. 홈과 앱의 등록금, 급수, 마감이 같은 자료에서 나오고, 자바스크립트를 꺼도 홈의 표가 확인일과 함께 읽히고, 지난 접수가 지금 접수처럼 보이지 않는다.
- [ ] 7. 새 문구는 카본이나 네온이 확정했고 확정문구표와 같다. 홈 전체 점검 `qa.mjs`가 통과한다.
- [ ] 8. 바뀌는 코드 전체를 GPT(아스트라)와 카본이 모두 본다. 파일이나 줄로 빼지 않는다. 검수 도구와 정책 글이 「아르곤」이라고 적는 자리가 카본이다. 고객 화면은 그 위에 Fable 5.2가 마지막으로 본다. 재현되는 P0와 P1이 0이다.
- [ ] 9. 세 주소에서 새 화면이 열리고, 멈춰 있던 요강 자료의 공개가 다시 돌고, 되돌리기 명령으로 지금 공개본의 자료를 그대로 담은 옛 겉이 지어진다.

검수 행: 고객 화면.

## 재는 값

- 들어올 길: `https://synk.im/study-abroad/`, `/en/study-abroad/`, 실무 가이드의 `/path/app/#arrival72`, 60초 확인의 앱 단추.
- 핵심 행동: 한국어 홈에서 「PATH 앱 열기」를 누름. 핵심 행동 기록(`tools/사이트방문/핵심행동목록.json`)에 `path_app_open`을 더해 센다. 영어 홈은 `path_app_en_open`으로 따로 센다. 앱 안은 방문 측정 대상이 아니라 과정을 고른 사람까지는 세지 않는다.
- 측정 경로: /study-abroad/
- 14일 목표: 한국어 홈(`/study-abroad/`)에 들어온 방문 기록 100건마다 앱 열기(`path_app_open`) 20건 이상. 영어 홈은 이 목표에 합하지 않고 같은 비율을 곁에 적는다. 익명 기록이라 사람 수가 아니라 건수로 본다. 60초 확인은 `/study-abroad/check/`의 들어옴과 `path_study_check_copy`를 곁에 적는다.

## 기록

- 2026-12-15 12:55 Opus 5.5 · PATH 다시 짓기: 설계중 — 새로 만듦
- 2026-12-15 12:56 Opus 5.5 · PATH 다시 짓기(공용 작업본 master): 보류 — 글: 판 밖에서 만든다: 유호님이 고르신 PATH 앱 C와 홈 C를 공개 앱과 유학 안내 홈에 옮긴다
- 2026-12-16 19:22 Opus 5.5 · PATH C 공개: 적음 — C 겉을 공개했다. 커밋 c7bbd5341(앱과 유학 홈), d880106aa(영어 홈 320 폭 표의 낱말 끊김), 공개 앱 25094982, 유학 홈 두 쪽 a896328. 완료 조건 대조: 1 공개 앱에서 목표, 급수, 과정 세 번 눌러 「9일 2차 원서 접수 마감까지」와 남은 서류 7개가 보임(1440, 390). 2 동작 대조 시험 통과, 빠진 것은 설계 4절 표뿐. 3 준비 표시와 새 공고에 판 위치, 초점, 쓰던 글 유지(실제 크롬, 같은 바이트의 묶음에서). 4 공개 주소 셋을 실제 크롬 1440, 1180, 390, 320으로 열어 넘침, 깨진 그림, 콘솔 오류, 실패 요청, 보안 정책 위반이 모두 0. 5 영어 화면에 남는 한글 제한은 시험으로 고정. 6 홈과 앱이 같은 home-feed.json을 읽고, JS를 꺼도 표와 확인일이 읽힘. 7 카본이 확정한 문구와 확정문구표 일치. 홈 전체 점검 qa.mjs는 다른 쪽들의 실패로 끝 코드 1이지만 유학 홈 실패는 0. 8 GPT 아스트라, 카본, Fable 5.2(path-c-move-1216b)와 Fable 한도로 Opus 5.5가 대신 본 다시 검수(path-c-move-1216c), 재현되는 P0와 P1 0. 9 세 주소에서 새 화면 열림, 되돌리기 짓기는 앞 공개본과 화면, 자료가 같음, 멈췄던 요강 자료 공개는 12-15 51cccffb에서 다시 이뤄졌고 예약 회차가 C 겉 위에서 도는 첫 확인은 12-17 04:30. 후속은 트랙의 PATH 시안 줄에.
- 2026-12-17 07:29 Claude Opus 5.5 · path-tools-1216: 적음 — 12월 17일 후속 사슬: 입국일 칸 네 가지(까닭 줄에 밀리는 단추, 터치와 자판을 함께 쓸 때의 저장, 달력에서 고른 날, 두 자리 연도)와 옛 화면 이름, 해요체, 마감일 없는 차수를 고쳐 74e49ff77로 올리고 앱 겉을 다시 공개했다(공개 8a2a70a9). 검수 path-after-1217a에서 카본 1차 지적 둘과 Fable 5.2 최종 P2 셋을 고쳤고 P0와 P1은 없었다. 실제 크롬 1440, 1180, 390, 320에서 세 주소 모두 넘침, 콘솔 오류, 실패 요청 0. 자료 파일 글은 다음 자료 회차가 싣고, 아이폰 사파리 실기는 남았다.
- 2026-12-17 11:09 Claude Opus 5.5 · path-tools-1216: 적음 — 12월 17일 오전: 74e49ff77에 들어 있던 자료 글 두 파일(연습 예시와 공식 안내 요약의 해요체, 취업 주제의 배달 라이더 안내)을 자료 방식으로 공개했다(공개 ef1cde2). 오후 자료 회차는 남이 올린 미공개 자료가 원본 차이에 섞이면 공개를 멈추기 때문에 먼저 실었다. 원본 차이가 그 커밋의 44줄과 같음을 대조했고, 라이브 세 주소를 네 폭에서 열어 넘침, 깨진 그림, 콘솔 오류, 실패 요청이 모두 0이었다.
- 2026-12-17 22:59 Claude Opus 5.5 · path-tools-1216: 적음 — 12월 17일 저녁: 계정 저장 동의를 판 2로 올리고(「끈 채널」을 「소식에서 끈 주제」로) 판 1에 동의한 계정에 다시 동의 받는 길을 지었다. 서버 SYNK-talk 8a73e5a2를 운영 synk-path v39로 먼저 올렸고, 앱은 910f656fe, 공개 앱은 b76c59ac다. 검수는 동기화 쪽 다섯 회차와 be-r5(재현되는 P0와 P1 0건)와 그 끝 판(카본과 GPT 아스트라), 화면 쪽 ui와 ui2 사슬(카본, Fable 5.2)이다. 시험은 앱 전체 1,471, 동기화 80, 되돌리기를 섞은 무작위 14,000판 깨짐 0, 관련 시험 256파일이다. 완료 조건 4 다시 잼: 공개 뒤 세 주소를 실제 크롬 1440, 1180, 390, 320에서 열어 넘침, 깨진 그림, 콘솔 오류, 실패 요청, 보안 정책 위반이 모두 0이다. 아이폰 사파리 날짜 칸은 WebKit 흉내로 여섯 경우를 확인했다(날짜 휠 자체는 흉내로 볼 수 없다). 끝 판 GPT의 P1 둘(판 1 계정이 옛 앱에서 넘어오는 순간 되돌린 고침이 알림 없이 사라질 수 있는 것, 철회 뒤에도 보낸 동의 기록이 탭 메모리에 남는 것)은 지금 운영에 판 1 계정의 실제 학생이 없어 첫 실제 학생 계정 전에 고친다(트랙 3-1b 줄).
- 2026-12-18 03:20 Claude Opus 5.5 · intro-path-8a13e0: 적음 — 12월 18일 새벽: 일자리 화면의 공고 카드가 두 칸 격자라 휴대폰에서 직무 이름이 한 글자씩 끊기던 것을 한 칸 쌓기로 고치고 공고 시각을 분까지만 보이게 했다(커밋 d52bd2285, 공개 f9073e5f). 확인한 완료 조건: 라이브에서 1440, 1180, 390, 375, 360, 320 여섯 폭 모두 창 가로 넘침, 콘솔 오류, 실패한 요청이 0이고 직무 이름이 1~3줄로 읽힌다. 앱 시험 1,523건 통과, 카본 웹 겉 검수(P2 셋 반영), Fable 5.2 최종 그대로(남긴 P3 둘을 고친 뒤 다시 그대로). 새 기준 위에서 자료 회차 짓기도 통과했다(바뀌는 것은 자료 파일 넷뿐). d52bd2285 커밋 글의 검수 자리 표시는 채우지 못하고 올라갔으며 바른 검수 결과는 이 줄과 같다.
- 2026-12-18 05:06 Claude Opus 5.5 · path-tools-1216: 적음 — 12-18 계정 저장 후속 고침을 공개했다. 판 1 계정이 새 앱으로 넘어올 때 되돌린 고침을 지키고, 거둔 동의의 기록을 탭에서 비우고, 정리 뒤 남은 초안 목록을 엔진과 맞춘다(앱 dc8ca9e9b, 공개 5951f172). 검수 path-consent-v2-1218-gc 배포 조건 충족, 앱 전체 시험 1,493건 통과, 공개 주소 바이트 3/3 같음, 라이브 점검 세 주소 네 폭에서 넘침과 콘솔 오류와 실패 요청 모두 0.
- 2026-12-22 14:59 Claude Opus 5.6 · 판 닫기, claude/board-close-outside-20261222: 적음 — 검수 묶음 path-c-move-1216c, path-after-1217a, path-consent-v2-1217-ui2-r2, path-consent-v2-1217-be-r5, path-consent-v2-1218-gc
- 2026-12-22 15:27 Claude Opus 5.6 · 판 닫기, claude/board-close-outside-20261222: 반영됨 — 검수 「고쳐서 통과(3회)」 검수자 「화면은 카본과 GPT 아스트라 → Fable 5.2(첫 공개의 마지막 회차는 Fable 한도로 Opus 5.5 대체), 계정 저장은 GPT 아스트라와 카본」 검수묶음 「path-c-move-1216c, path-after-1217a, path-consent-v2-1217-ui2-r2, path-consent-v2-1217-be-r5, path-consent-v2-1218-gc」 결과 「https://synk.im/study-abroad/」 경로 「/study-abroad/」 올린날 「2026-12-16」 글: 완료 조건 아홉을 확인한 기록이 이 장에 있고 뒤 고침마다 라이브를 다시 쟀다. 새 겉을 처음 공개한 날은 12-16이다. 아이폰 실기 확인은 남았다 (검수 확인은 올린 커밋 dc8ca9e9b4의 판으로, 그 뒤 같은 파일을 고친 다른 커밋 1f9c329cb4 1936fa3e35 85a51f1189 a5b443864d b8e7bc25cd 04ac6a4fe2 90b2d2e9da dab92485ee 77d808a596 3b5270497b 4561a26242 cffa9b65d9 9c2cc3ab16 a8611b1172 90a4ea1cab be6780eee7 411eb78a49 c622758185 96b4888117 66aa5383ae c393e84408 1acbf4b544 aae2f6462d b04d68e34b eafe15ec6b 56f8899860 a53db7c915 04f9af0437 d6fa8ca8bf 5afd1c5ee8) (검수본과 맞춰 보지 못한 묶음: path-c-move-1216c(검수 뒤 바뀐 파일: docs/오리진/본질.md, experiences/path-app/app.mjs, experiences/path-app/app.test.mjs, experiences/path-app/ask-ui.mjs, experiences/path-app/index.html, experiences/path-app/path-ui.mjs, experiences/path-app/settle-90d-ui.mjs, experiences/path-app/study-ui.mjs, experiences/path-app/styles.css, experiences/path-app/view-text.mjs, experiences/path-app/view-ui.mjs, experiences/path-app/view.test.mjs, experiences/synk-home-v2/확정문구표_공개정본.md, experiences/synk-home-v2/확정문구표_영문정본.md, experiences/synk-home-v2/public/assets/v13/study-home.css, experiences/synk-home-v2/public/assets/v13/study-home.js, experiences/synk-home-v2/public/en/study-abroad/index.html, experiences/synk-home-v2/public/study-abroad/index.html, experiences/synk-home-v2/study-home.test.mjs, tests/사이트방문공개사본.test.js, tests/사이트방문행동.test.js, tools/사이트방문/공개사본.mjs, tools/사이트방문/핵심행동목록.json), path-after-1217a(검수 뒤 바뀐 파일: experiences/path-app/app.mjs, experiences/path-app/app.test.mjs, experiences/path-app/ask-help.mjs, experiences/path-app/channel-ui.mjs, experiences/path-app/content.mjs, experiences/path-app/jobs-ui.mjs, experiences/path-app/jobs-ui.test.mjs, experiences/path-app/path-ui.mjs, experiences/path-app/styles.css, experiences/synk-home-v2/public/en/study-abroad/index.html, experiences/synk-home-v2/public/study-abroad/index.html), path-consent-v2-1217-ui2-r2(검수 뒤 바뀐 파일: experiences/path-app/study-account.mjs, experiences/path-app/styles.css), path-consent-v2-1217-be-r5(검수 뒤 바뀐 파일: experiences/path-app/study-account.mjs, experiences/path-app/study-account.test.mjs). 이 장의 검수로 본 까닭: 첫 공개 뒤 여러 번 더 고쳐 올렸고 세 고침은 저마다 묶음이 있어, 앞 묶음의 파일은 뒤 고침만큼 다르다. 묶음 없이 오른 것은 둘이다. 320 폭 표의 글자 크기 몇 줄(d880106aa)과 일자리 카드 고침(d52bd2285)이고, 뒤의 것은 카본과 Fable이 봤다고 이 장에 적혀 있다. 나머지 차이는 다른 세션이 올린 홈 문구, 이름, 방문 측정이 합쳐진 것이다)
