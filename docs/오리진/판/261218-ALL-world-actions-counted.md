# SYNK LEVEL 앱에서 보낸 핵심 행동이 집계에서 버려지지 않게 /world/를 세는 쪽에 넣는다

- 상태: 반영됨
- 부서: ALL
- 크기: 작음
- 차례: 1
- 만든날: 2026-12-18
- 결과: tools/사이트방문/site-visit-scope.json
- 검수: 첫 검수 통과
- 유호님:

## 한 문장

SYNK LEVEL 앱(`/world/`)에서 학생이 발표일을 적고, 지원서를 내고, 3화를 마친 것이 우리 집계에 세어지게 해서, 4급을 지키려는 학생에게 지금 만든 것이 실제로 쓰이는지를 다음 날 아침에 읽을 수 있게 한다. 지금은 앱이 행동을 보내도 받는 쪽이 `/world/`를 세지 않는 쪽으로 분류해 전부 버린다.

## 근거

- 저장소 경로: `tools/build-world-app-public.mjs`가 WORLD 공개 쪽의 head에 `synk-visit-scope=excluded`를 찍고, `tools/사이트방문/site-visit-scope.json`의 `excluded`에 `/world/`가 들어 있다. 그런데 `tools/사이트방문/핵심행동목록.json`의 `/world/` 줄에는 행동 이름 여섯이 있고 `experiences/synk-world-app/world-core-action.mjs`가 그 여섯을 보낸다. `tools/lib/성과후속.mjs`의 `수신진단`은 목록에 있는 쪽이 `measured`에 없으면 「집계 범위 누락」으로 낸다.
- 측정값: 2026-12-18 새벽 성과 보고(공용 작업본 `.tmp/오리진/매일동기화_상태.json`의 `반응.성과`)가 `/world/`를 「행동 미측정, 집계 범위 누락」으로 내고 「오늘 먼저 할 일」의 첫 줄로 꼽았다. 화면 일곱 가운데 범위에서 빠진 것은 이 쪽 하나다.
- 주소: https://synk.im/site-visit-scope.json (2026-12-18 확인) 공개된 목록의 `measured` 154쪽에 `/world/`가 없고 `excluded`에 있다. `/korean/topik-mock/`과 `/study-abroad/check/`는 `measured`에 있다.
- 사건: 장 `261214-LIFE-keep4-home`(반영됨)은 「측정 경로: /world/」와 「14일 안에 익명 world_keep4_date 10회 이상」을 재는 값으로 적었다. 장 `261215-LIFE-seoul-drama-ep2-play`(검수중)의 `world_apply_submit`과 장 `261217-LIFE-seoul-drama-ep3-play`의 `world_ep3_done`도 같은 쪽으로 나간다. 세 장 모두 지금 길로는 14일 뒤에 「미측정」으로만 읽힌다.
- 가리키는 것: LIFE가 12월에 가장 많이 지은 자리가 이 앱인데, 반응이 돌아오는 길이 이 한 곳에서 끊겨 있다. 고칠 자리는 공개 빌드의 표시 한 줄과 목록 두 벌이다.
- 약한 점: 앱이 실제로 얼마나 열리는지는 지금 알 수 없다(그래서 이 장이 필요하다). 고친 뒤에도 방문이 적으면 0건은 0건으로 읽힌다. 또 공개 방문 셈 자산의 `counting`이 `/world/`에서 참을 돌려주는지, 앱의 보안 머리말(CSP)이 송신을 막지 않는지는 장을 쓴 쪽이 열어 보지 않았다. 만드는 쪽이 첫 단계에서 확인한다.

## 참고할 최고 사례

- 저장소 안의 본보기: TOPIK 만료일 쪽(`/study-abroad/topik-expiry/`, 커밋 `a57e14f8f0`)이 공개와 같은 커밋에서 `measured`와 `핵심행동목록.json`에 함께 들어간 방식. 쪽을 세는 쪽에 넣는 일과 행동 이름을 목록에 넣는 일을 한 커밋에 묶는 것만 가져온다.
- 저장소 안의 본보기: `tools/사이트방문/측정범위.js`의 행동 하한(범위에 들어간 시각 앞의 행은 세지 않는다). 새 규칙을 만들지 않고 이 장치를 그대로 쓴다.

## 만들 것

- 자리: `tools/build-world-app-public.mjs`(`/world/` 첫 쪽에 표준 방문 셈 태그를 싣고 제외 표시를 빼는 한 곳), `tools/사이트방문/site-visit-scope.json`과 `tools/사이트방문/site-visit-scope-20261202.json`(두 벌에서 `/world/`를 `excluded`에서 `measured`로), 관련 시험(`tests/사이트방문행동.test.js`, `tests/사이트방문공개범위.test.js`, `tests/공개.test.js`, `tests/world-core-action.test.mjs` 가운데 걸리는 것).
- 범위: `/world/` 첫 쪽 하나만 세는 쪽으로 옮긴다. `/world/desktop.html`과 `/world/mobile.html`은 `excluded`에 그대로 둔다. 앱은 `/world/`일 때만 행동을 보내므로 이 둘은 지금도 보내지 않는다.
- 먼저 볼 것: 로컬 후보 폴더에서 `/world/`를 열어 방문 셈 자산의 `counting`이 참인지, 방문 한 줄과 행동 한 줄의 요청이 CSP에 막히지 않고 만들어지는지 본다. 막히면 그 까닭을 고치는 것까지가 이 장이다.
- 막을 위협: 로그인한 학생의 화면이므로 쪽 이름, 행동 이름, 판 이름 말고 다른 값(주소의 `?keep4=1` 같은 꼬리, 계정, 학생 이름, 날짜 값)이 방문 기록에 실리는 일. 목록에 없는 행동 이름이나 다른 쪽을 섞은 행이 세어지는 일. 범위에 들기 전에 온 행이 소급해 세어지는 일.
- 실패했을 때의 동작: 송신이 실패하면 지금처럼 버리고 화면은 멈추지 않는다. 공개 빌더의 범위 검사가 표시와 목록이 어긋났다고 하면 공개를 멈추고 알린다. 대신 도는 길은 만들지 않는다.
- 공개: 공용 작업본의 `tools/공개.js`로 올린다. 다른 세션이 WORLD 앱을 고치는 중이니(3화, 앱 안 모의, 마스코트 바꾸기, 첫 화면 필름) 쓰기 직전에 `origin/master`의 빌드 도구와 목록을 다시 읽고 이 장의 줄만 합친다.

## 하지 않을 것

- WORLD 앱의 화면, 문구, 행동 이름, 보내는 조건을 바꾸는 일. 새 행동 이름을 더하는 일.
- 학생별 집계, 계정 기록과 익명 행동을 잇는 일, 오프라인에서 쌓였다가 나중에 보내는 길.
- 출시 전에는 다루지 않을 입력과 상황: 독립 쪽(`desktop.html`, `mobile.html`)의 방문, 개발 서버와 로봇의 방문(지금처럼 세지 않는다), 범위에 들기 전 날짜의 행 되살리기.
- 성과 보고가 「첫 행동 수신 미확인」으로 낸 세 화면(`/studio/fit/`, `/korean/topik-mock/`, `/study-abroad/check/`)의 송신과 수신 대조. 이 셋은 범위에 이미 있고 방문이 1회에서 8회뿐이라 이 장에서 고치지 않는다.
- `/reserve/`와 `/go/` 허브를 세는 쪽에 넣는 일. 프로필 링크의 갈 곳과 함께 따로 정한다.

## 완료 조건

- [ ] 공개 뒤 https://synk.im/site-visit-scope.json 의 `measured`에 `/world/`가 있고 `excluded`에는 없다. `/world/desktop.html`과 `/world/mobile.html`은 `excluded`에 그대로 있다.
- [ ] 공개된 `/world/` 첫 쪽의 head에 표준 방문 셈 태그가 있고 `synk-visit-scope=excluded`가 없으며, 공개 빌더의 범위 검사가 통과한다. 목록 두 벌(`site-visit-scope.json`, `site-visit-scope-20261202.json`)의 `/world/` 분류가 같다.
- [ ] 시험에서 `/world/`가 든 범위로 `수신진단`을 돌리면 `/world/`가 「집계 범위 누락」으로 나오지 않고, 행동 이름 여섯의 행이 `/world/`의 행동으로 세어진다. 목록에 없는 이름의 행과 다른 쪽을 섞은 행은 버려진다. 고친 줄을 되돌리면 이 시험이 실패한다.
- [ ] 시험이나 로컬 브라우저 확인에서 `/world/?keep4=1`로 열어도 나가는 기록의 쪽이 `/world/`이고, 기록에 쪽, 행동, 판 말고 다른 칸이 없다.
- [ ] 범위에 들어간 시각 앞의 `/world/` 행은 세지 않는다는 시험이 있다.
- [ ] 로컬 후보 폴더에서 `/world/`를 열었을 때 방문과 행동 요청이 CSP 위반 없이 만들어진 것을 결과에 적는다. 이 확인은 개발 서버에서 해 실제 셈에 넣지 않는다.

검수 행: 백엔드

## 재는 값

- 읽는 곳: 다음 날 03시 50분 뒤의 성과 보고(`node tools/오리진성과보고.mjs --json`)에서 `/world/`의 진단, 그리고 `node tools/사이트방문/모으기.js 행동보기 --경로 /world/`.
- 지금: 2026-12-18에 `/world/`는 「집계 범위 누락」이고 방문과 행동이 모두 빈칸이다.
- 14일 목표: 성과 보고의 `/world/` 집계 범위 누락 0회, 집계가 받는 `/world/` 행동 이름 6개
- 함께 볼 것: 세는 길이 선 날부터 장 `261214-LIFE-keep4-home`의 14일 목표(`world_keep4_date` 10회)를 다시 센다. 그 전 기간은 「아직 못 잼」이고 반응 없음으로 닫지 않는다.
- 되돌릴 조건: 쪽, 행동, 판 말고 다른 값이 기록에 한 번이라도 실리면 `/world/`를 다시 `excluded`로 돌리고 알린다.

## 기록

- 2026-12-18 04:48 기획 · Fable: 설계중 — 새로 만듦
- 2026-12-18 04:49 기획 · Fable: 기획됨 — 글: LEVEL 앱의 핵심 행동이 집계 범위에서 빠져 버려지는 것을 공개 목록과 오늘 성과 보고로 확인해 작음으로 올린다
- 2026-12-18 10:43 Claude Opus 5.5 곁 세션, claude/world-actions-counted-0170e5: 보류 — 글: 판 밖에서 만든다: /world/를 세는 쪽에 넣기
- 2026-12-18 14:16 Claude Opus 5.5 곁 세션, claude/world-actions-counted-0170e5: 적음 — master a53db7c91(첫 쪽 index.html에만 표준 방문 셈 태그, 공개 측정 목록에서 /world/를 measured로)과 56f889986(동봉 목록 두 벌도 measured, 공개 시각 04:48:26Z 전은 excluded로 읽고 오프라인 하한), synk.im 공개 e6c0617ef(12-18 13:48). 확인한 완료 조건: 라이브 목록 measured 155쪽에 /world/가 있고 excluded에 없으며 desktop.html과 mobile.html은 excluded 그대로, 라이브 첫 쪽 head 끝에 표준 태그 한 줄이 있고 제외 표시 없음, 공개 도구 범위 검사 통과, 동봉 두 벌의 분류가 같음, 수신진단 시험이 범위 누락을 내지 않고 목록을 되돌리면 깨짐, 로컬 후보를 /world/?keep4=1로 열어 counting 참, 방문과 행동 요청 모두 쪽 /world/, 행동 기록은 판 · 쪽 · 행동 세 칸뿐, CSP 위반 0(실제 셈에 넣지 않음), 범위 전 행과 공개 1밀리초 전 행을 세지 않는 시험. 행동 이름은 지금 여덟이다. 빌드에 /world/ 첫 쪽 제외 표시는 원래 없었고 목록만 막고 있었다. 남은 한계: 사이트 전체 방문 합계는 화면별 하한을 쓰지 않아 공개 전 최대 7일의 /world/ 방문 행이 섞일 수 있다(화면별 숫자와 성과 보고는 하한 적용). 교차 검수는 GPT 한도로 카본 high가 대신 받아 세 묶음 모두 지적 0건
- 2026-12-18 15:29 Claude Opus 5.5 곁 세션, claude/world-actions-counted-0170e5: 적음 — 공개 e6c0617ef의 배포 점검 통과(실행 50230762744가 이 커밋을 품음, 306장 중 달라진 2장은 홈 첫 쪽이고 /world/는 같음, 접근성 새 위반 0), https://synk.im/world/ 과 https://synk.im/site-visit-scope.json 200. 첫 점검 50227135987은 /world/talk-rally/collection.js의 일시 503 한 건으로 실패했고 그 주소는 지금 200이다
- 2026-12-19 00:39 Claude Opus 5.5 곁 세션, claude/world-actions-counted-0170e5: 적음 — 12-19 00:37 다음 수집을 미리 계산했다(운영 summary.json은 그대로, 장부는 사본, 목적·검색·AI는 건너뜀): 범위 공개본 확인, /world/ measured, 수신진단 집계 시험 통과, 12-18 방문 1회. 12-19 03:50 반응 장부와 04:20 기획은 앞 요약(12-18 06:27)을 읽어 /world/를 아직 집계 범위 누락으로 볼 수 있으나 다시 고칠 일이 아니다. 06:15 무렵 수집부터 통과로 나오고, 핵심 행동은 첫 실제 행동 전까지 기존 규칙대로 미측정이다. 같은 진단의 /korean/mongle/ 누락은 미공개 앱(장 261207-ACADEMY-mongle-first-three-weeks)이라 이 장과 무관하다
- 2026-12-22 14:59 Claude Opus 5.6 · 판 닫기, claude/board-close-outside-20261222: 적음 — 검수 묶음 world-actions-counted-1218c
- 2026-12-22 15:26 Claude Opus 5.6 · 판 닫기, claude/board-close-outside-20261222: 반영됨 — 검수 「첫 검수 통과」 검수자 「카본 high(GPT 한도 대체)」 검수묶음 「world-actions-counted-1218c」 결과 「tools/사이트방문/site-visit-scope.json」 경로 「없음」 올린날 「2026-12-18」 글: 완료 조건 여섯을 확인한 기록이 이 장에 있다. 12-22에 라이브 측정 범위를 다시 열어 /world/가 들어 있는 것을 봤다 (검수 확인은 올린 커밋 56f8899860의 판으로, 그 뒤 같은 파일을 고친 다른 커밋 4561a26242 cffa9b65d9 411eb78a49 10a51a8f4c)
