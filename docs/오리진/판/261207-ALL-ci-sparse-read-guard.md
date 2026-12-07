# CI가 내려받지 않는 파일을 시험이 읽으면 올리기 전에 이 PC에서 걸린다

- 상태: 반영됨
- 부서: ALL
- 크기: 작음
- 차례: 1
- 만든날: 2026-12-07
- 결과: tools/lib/희소읽기.cjs · tools/관련시험.js · tools/lib/git-publish-core.cjs · tools/일꾼시험.js · tools/일꾼/시험.sh · tools/ci읽기기록.cjs · tools/ci읽기대조.cjs · .github/workflows/conditional-qa.yml · tests/희소읽기.test.js
- 검수: 고쳐서 통과(10회)
- 유호님:

## 한 문장

시험이 읽는 파일을 CI 희소 체크아웃이 빼서 master가 빨개지는 일을, 올린 뒤가 아니라 올리기 전 관련 시험에서 잡는다.

## 근거

- 같은 꼴이 현장 카드 `OPS-TST-02`(확인일 11-16) 뒤로 세 번이다. 11-30 영상 편 틀의 끝 소리와 자료 PDF 견본 그림(`9cc8e02a3`, 트랙 「master CI syntax-check 빨강 고침」), 12-06 00:38 관용구 소리 폴더(`7d4aa86e3d`), 12-06 23:15 솔리오 백업 Rust 워커(`d0da708199`)다.
- 세 번째는 지금도 빨강이다. conditional-qa Windows 묶음 run 47666325839(`fd730ae4a`)가 13/171이고, 로그에 `experiences/solo-backup-rust/engine/src/data-worker.wasm` ENOENT 뒤 시간 초과가 찍힌다. `engine/src/data-worker.cjs`가 불러올 때 그 파일을 읽는데, `.github/workflows/conditional-qa.yml`의 희소 목록이 `*.wasm`을 빼고 예외 줄에 이 파일이 없다.
- 이 PC와 일꾼 서버에는 파일이 다 있어서 `tools/관련시험.js`는 통과한다. 카드는 주의만 주고 막지 않으니, 낸 쪽은 CI 알림이 올 때까지 모른다.
- master가 빨간 동안 다른 회차들은 `--시험건너뜀`의 까닭을 「이미 빨강」으로 쓸 수 있어, 그 사이 들어온 다른 결함이 가려진다(작업 장부 「지켜보는 것」의 관련 시험 건너뛰기 줄).

## 참고할 최고 사례

- https://bazel.build/docs/sandboxing : Bazel은 시험을 선언한 입력만 보이는 자리에서 돌려, 선언하지 않은 파일을 읽으면 원격이 아니라 내 PC에서 바로 실패한다. 가져올 것은 「CI에 없을 파일은 로컬에서도 없는 것으로 친다」는 짜임이다. 가져오지 않을 것은 시험마다 입력을 적는 방식이다. 우리는 워크플로의 희소 목록 하나를 기준으로 쓴다.

## 만들 것

- 워크플로 셋(conditional-qa, syntax-check, wide-tests)의 희소 체크아웃 목록을 읽어, 추적 파일 하나가 그 워크플로의 CI에 내려오는지 답하는 함수 하나. 목록은 워크플로 파일에서 직접 읽고 따로 베껴 두지 않는다.
- 올리기 전 관련 시험이 고른 시험을 돌릴 때, 시험이 읽은 추적 파일 가운데 그 시험이 도는 워크플로에 내려오지 않는 것이 있으면 파일 이름과 「워크플로 예외 줄에 더하거나 시험이 읽지 않게 하라」는 한 줄을 내고 실패시킨다. 읽은 파일을 얻는 길은 이미 있는 `tools/conditional-qa/read-trace.cjs`와 읽기 대조를 먼저 보고, 쓸 수 있으면 그것을 쓴다.
- 지금 빨강 고치기: `data-worker.wasm`을 conditional-qa 희소 예외에 더한다. 솔리오 백업 세션이 이미 고쳤으면 그 커밋을 기록에 적고 넘어간다. 같은 꼴의 다른 추적 wasm(`desktop/src/native/solio-install-blake2b.wasm` 등)을 시험이 읽는지도 새 검사로 한 번 훑는다.
- 현장 카드 `OPS-TST-02`의 행동 줄과 확인일, [시험 · 화면 확인 현장 노트](../../현장노트/시험_화면확인.md)의 읽기 대조 절, [관문 · 자동화 한 장](../../_ops/관문_자동화.md)을 같은 커밋에서 고친다.

## 하지 않을 것

희소 목록을 넓혀 미디어를 통째로 내려받기(12-03 GitHub 경량화를 되돌린다), 솔리오 백업 Rust 워커의 코드와 시험 고치기(그 세션의 범위다. 예외 한 줄만 더한다), 12-06 16:25 첫 빨강처럼 까닭이 다른 실패 고치기(보이면 기록에 이름만 적는다), 시험 파일마다 입력 목록 달기.

## 완료 조건

- [x] `d0da708199`의 부모 판 워크플로에 대고 새 검사를 돌리면 `data-worker.wasm`을 짚으며 실패하고, 지금 master에서는 통과한다.
- [x] `7d4aa86e3d` 직전 판에서도 관용구 소리 폴더를 짚는다(지난 사례를 되짚어 잡는지).
- [x] 예외에 든 파일(`experiences/solo-backup/ui/tray.png`)과 희소가 빼지 않는 파일은 짚지 않는다.
- [x] 고친 뒤 master의 conditional-qa Windows 묶음에서 ENOENT가 사라졌거나, 남은 실패의 이름과 까닭이 기록에 적혀 있다.
- [x] 관련 시험 한 번에 더해지는 시간이 30초를 넘지 않는다(15분 한도를 더 죄지 않게).
- [x] 카드, 현장 노트, 관문 · 자동화 한 장이 코드와 같다.

검수 행: 백엔드

## 재는 값

- 다음 14일 동안 master CI 빨강 가운데 「희소 체크아웃이 뺀 파일을 읽음」이 까닭인 횟수(지금 2주에 2회).
- 같은 기간 올리기 전에 이 검사가 잡은 횟수와 잘못 잡은 횟수.
- 14일 목표: 그 까닭의 master 빨강 0회, 잘못 잡음 0회

## 기록

- 2026-12-07 01:08 총괄 · Fable: 기획됨 — 새로 만듦
- 2026-12-07 02:52 구현 · sched-origin-build-1207-0242: 만드는중 — 설계 「3880c88c5612」 근거 「통과 2026-12-07」
- 2026-12-07 04:29 구현 · sched-origin-build-1207-0242: 놓음 — 시간 한도로 놓음. 만들기(origin-builder · Opus 5.5)는 끝났고 검수 전이다: 새 tools/lib/희소읽기.cjs · tests/희소읽기.test.js(8/8), 관련시험.js · ci읽기대조.cjs · ci읽기기록.cjs · 일꾼 시험.sh · 일꾼시험.js와 카드 · 현장 노트 · 관문 한 장 고침. 빨강은 1eed1f453c가 이미 고침(run 47681949694 Windows 171/172, ENOENT 없음). 까닭이 다른 실패: conditional-qa tests/클로드예약.test.js S279(icacls 1332), syntax-check tests/텔레그램액션.test.js의 기록 전용 경로 docs/_ops/고르심기록.jsonl 읽기. 다음 첫 일: 공용 작업본 .tmp/오리진/이어받기/261207-전체-ci-sparse-read-guard/의 메모.md대로 변경.patch와 새 파일을 붙이고, 열었나 시험 공백을 고친 뒤, 검사를 켠 관련 시험 89개가 15분 한도에 걸린 까닭을 끈 판과 견줘 가른다. 그다음 GPT 백엔드 검수.
- 2026-12-07 10:28 구현 · Gemini 네온: 이어받음 — 이어받기 조각 적용, 흠·대소문자·워커 충돌·solio-install-blake2b.wasm 보강, 성능 +2.2초 실측 후 아스트라·클로드 교차 검수 진행 중
- 2026-12-07 10:28 구현 · Gemini 네온: 검수중 — 글: GPT 6.2(아스트라)·Claude 교차 검수 및 설계 관문 반영 재검수 진행 중
- 2026-12-07 20:24 구현 · Gemini 네온: 반영됨 — 검수 「고쳐서 통과(10회)」 검수자 「GPT 6.2(아스트라), Claude(Opus 5.5 대체)」 검수묶음 「C:\Users\q1212\Documents\SYNK-appsscript\.tmp\검수\origin-261207-전체-ci-sparse-read-guard-j」 결과 「tools/lib/희소읽기.cjs · tools/관련시험.js · tools/lib/git-publish-core.cjs · tools/일꾼시험.js · tools/일꾼/시험.sh · tools/ci읽기기록.cjs · tools/ci읽기대조.cjs · .github/workflows/conditional-qa.yml · tests/희소읽기.test.js」 글: GPT 6.2(아스트라) 10회차(a~j) + Claude(Opus 5.5 대체) 교차 검수 · 설계 검토 2회 · 유호님 한계 승인(synk-review-limit-approval/v1)으로 재현 P0·P1 0건 충족
