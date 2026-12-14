# Solio Pick: 솔리오 전역 블라인드 1:1 결단기와 모티프 취향 기준표 엔진

- 상태: 보류
- 부서: SHIFT
- 크기: 큼
- 차례: 3
- 만든날: 2026-12-09
- 결과:
- 검수:
- 유호님:

## 한 문장

솔리오 PC 앱 안에서 시안이나 후보를 고르는 모든 방(브랜딩 시안, 홈페이지 제작, 디자인 스튜디오, 참고 디자인, 아이디어 띵킹, 자동 답장 비서, 숏폼, 자유 비교실)에 공용 블라인드 1:1 토너먼트 결단기(Solio Pick)를 내장하여 30초 안에 최고안을 고르게 하고, 누적된 선택 행동 증거에서 도메인별 취향 기준표(Taste Rubric)를 자동 추출해 SYNK 모티프 사건 원장과 솔리오 전역 생성 프롬프트에 반영한다.

## 근거

- https://lmarena.ai/ : LMSYS Chatbot Arena(LMArena)는 출처를 가린 1:1 쌍대 비교와 Bradley-Terry-Luce(BTL) 순위 추정, 길이·서식 편향 보정(Style Control)으로 절대 점수 평가보다 압도적으로 정확하고 피로도가 낮은 선호도 측정을 입증했다. (2026-12-09 확인)
- 내부 정본 근거:
  - 유호님 2026-12-09 지시: 3번 Pick 기능을 솔리오에 직접 추가해 비슷한 선택 상황 전부에 활용하고, 개인 성향 수집·작업 능률 향상·취향 기준표 자동 생성을 하나로 묶는다.
  - 상세 설계 정본: `docs/SHIFT/신규5종_20261209/WaveA_정밀계약_20261209.md` 및 통합 로드맵 `docs/SHIFT/신규5종_20261209/README.md`.
  - 기존 솔리오 선택 지점: `desktop/src/office-feature-branding.cjs`, `office-feature-homepage.cjs`, `office-feature-auto-reply.cjs`, `solio-design-engine.cjs`, `solio-design-refs.cjs`, `desktop/renderer/solio-custom-menu.mjs`.
  - 기존 모티프 원장·컴파일러: `packages/motif/src/ledger.mjs`, `persona.mjs`, `compiler.mjs`, `constants.mjs`.

## 참고할 최고 사례

- https://lmarena.ai/ (2026-12-09 확인): 가져올 것은 출처·모델명을 가린 1:1 좌우 블라인드 대결 UX, Bradley-Terry-Luce(BTL) 통계 순위 추정, 길이·서식 편향 보정이다. 가져오지 않을 것은 불특정 다수의 평균 리더보드(Solio Pick은 오직 사용자 한 사람의 도메인별 안목 기준표를 학습한다).
- 내부 기준선(`tools/미학맹검.js`, `tools/맞대결심사.mjs`, `packages/motif/src/ledger.mjs`): 가져올 것은 1:1 승패 대조에서 채택·회피 규칙을 추출해 재발 방지 자산으로 쌓는 구조와 최소 자료 모양 4원칙(칸 분리·삭제 연쇄)이다.

## 만들 것

- 상세 설계 정본: `docs/SHIFT/신규5종_20261209/WaveA_정밀계약_20261209.md` (v3.1).
- **1단계 (코어 엔진 + 핵심 3개 방 + 자유 비교실 + 모티프 연결):**
  1. `desktop/src/solio-pick-engine.cjs`: 2~16개 후보 블라인드 1:1 토너먼트 스케줄러(무작위 좌우 셔플, 정보 이득 쌍대 선택, BTL 순위 계산, 텍스트 길이·서식 편향 메타 분리), 도메인별(`design_visual`, `copy_tone`, `biz_strategy`, `reply_voice`, `shortform_hook`) 취향 기준표(`taste_rubric.v1`, 채택 최대 8·회피 최대 8·승률 근거·사용자 고정/삭제) 합성, 회원별 격리 원자 저장(`userData/Office/<member>/pick/`).
  2. `desktop/renderer/solio-pick-arena.mjs`: 공용 블라인드 1:1 대결 오버레이 UI(키보드 `←`/`→`/`↓` 1초 선택, 비차단 1클릭 이유 칩, 최종 1위 정체 공개 및 취향 한 줄 발견 카드)와 `취향 기준표` 관리 화면, `커스텀 목록` 자유 비교실 등록.
  3. 우선 연동 3개 방: 브랜딩 시안(`office-feature-branding.cjs`), 홈페이지 제작(`office-feature-homepage.cjs`), 아이디어 띵킹(`office-idea`).
  4. `packages/motif/src/ledger.mjs` · `persona.mjs` · `compiler.mjs`: `pick_match_decided`, `taste_rubric_synthesized`, `taste_rubric_edited` 사건 추가(칸 분리·개별/통째 삭제 연쇄·7축 저속 학습 신호 및 `writing_shortform`/`work_biz` 패킷 압축 주입).
- **2단계 (솔리오 전역 확대 및 프롬프트 자동 주입):**
  1. 디자인 스튜디오, 참고 디자인, 자동 답장 비서, 가게 마스코트 숏폼(1단계 연계)에 공용 Pick 위젯 전면 부착.
  2. 각 부서 생성 프롬프트에 도메인별 확정 취향 기준표 자동 주입 및 수정 시간 감소 실측.

## 하지 않을 것

- 기존 목록·탭 선택 방식을 강제로 없애기(블라인드 Pick은 1클릭 선택 진입으로 제공하되 기존 보기도 유지)
- 개인 취향과 고객사 프로젝트 취향을 한 칸에 섞거나, 원본 이미지 바이너리를 중복 복사해 디스크를 비대화하는 설계
- T2 이전 민감 실데이터(여권·건강·금융 원문)의 외부 전송 또는 혼합 학습

## 완료 조건

- [ ] `desktop/src/solio-pick-engine.cjs`가 2~16개 후보의 좌우 무작위 셔플·BTL 순위 추정·스타일 편향 메타 분리·도메인별 취향 기준표(채택/회피/고정/삭제) 합성·회원별 격리 원자 저장을 모두 충족하고 단위 시험이 0실패로 통과한다.
- [ ] `desktop/renderer/solio-pick-arena.mjs`가 브랜딩 시안·홈페이지 제작·아이디어 띵킹 및 자유 비교실에서 출처 미노출 블라인드 1:1 대결·단축키(`←`/`→`/`↓`)·최종 공개·취향 기준표 관리 화면을 제공하고 Electron 1440/390 실기 QA에서 가로 넘침·콘솔 오류 0건을 통과한다.
- [ ] `packages/motif/`에 `pick_match_decided`·`taste_rubric_*` 사건과 `personal`/`company` 칸 분리·개별 삭제 및 통째 삭제 연쇄 파기·패킷 주입이 연결되고 모티프 회귀 시험 전체가 0실패로 통과한다.
- 검수 행: 고객 화면 + 백엔드

## 재는 값

- 측정 경로: /solio/pick/ (솔리오 PC 앱 공용 Pick 대결 오버레이, 자유 비교실 및 모티프 취향 기준표 화면)
- 들어올 길: 솔리오 PC 앱 브랜딩 시안·홈페이지 제작·아이디어 띵킹 결과 화면 상단 `블라인드로 30초 만에 고르기` 버튼 및 커스텀 목록 / `Ctrl+K` 찾기 `Solio Pick`
- 핵심 행동: 블라인드 1:1 토너먼트 완료 후 최종 1위 확정 및 도메인별 취향 기준표 규칙 1건 이상 자동 반영·확인
- 14일 목표: 후보 3개 이상 선택 작업의 결정 시간 50% 이상 단축, 취향 기준표 주입 전후 첫 시안 채택률 상승 및 수정 시간 감소 확인, 관련 자동 시험 100% 통과
- 확인 명령: `node --test desktop/tests/solio-pick-engine.test.cjs desktop/tests/solio-pick-arena.test.mjs packages/motif/test/motif-core.test.mjs`

## 기록

- 2026-12-09 03:34 기획 · 네온: 설계중 — 직접사유 「유호님 2026-12-09 지시: 3번 Pick을 솔리오에 추가해 비슷한 선택 상황 전부에 활용하고 개인 성향 수집·작업 능률·취향 기준표 생성을 통합」 새로 만듦
- 2026-12-09 05:36 기획 · 네온: 설계검토 — 설계 「82082c2e75a2」 글: WaveA_정밀계약_20261209.md v3.1 3자 사전 설계 검토(Claude Fable 5.2 r3 P0·P1 0건 + GPT 6.2 아스트라 r3 + 카본 r1·r2) 반영 완료
- 2026-12-09 05:36 네온, gemini/wave-a: 보류 — 글: 판 밖에서 만든다: 2026-12-09 유호님 진행 승인 및 3자 사전 설계 검토 완료 — Wave A 1단계 병렬 구현
- 2026-12-09 10:05 네온: 적음 — Wave A 1단계 구현 및 검증 완료(기존 방 포함 864+88 시험 통과, Chrome 1440/390 통과, packages/motif 무변경, 워크트리 D:/SYNK-worktrees/gemini/wave-a-pick-20261209 보존). 화면 트랙 wave-a-pick-screen-r3-20261209 Fable 5.2 최종 충족. solio-motif-desktop.cjs 이어감 승인 및 solio-pick-motif-bridge.cjs 평문 공백 출처 4건 한계 승인 대기.
- 2026-12-09 12:16 네온: 적음 — Wave A 1단계 origin/master 반영 완료(04bc2ce09, 최신 숏폼·서재 병합 통합). Pick 6파일+커스텀메뉴+숏폼 168/168, 기존 방 864/864, solio-motif-phase2 116/116, Chrome 1440/390 10/10, 공식 교차 검수 화면 r3·코어 r11·배선 r5 전부 통과(평문 공백 출처 GA2·GA3·GA5·GA6 유호님 한계 승인), packages/motif 무변경, 워크트리 정리 완료.
