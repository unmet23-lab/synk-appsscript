# SYNK SHIFT 신규 5종 통합 개발 준비 로드맵 (2026-12-09)

> **근거:** 2026-12-09 유호님 지시 — SYNK Calm과 솔리오의 연장선으로 AI 시대에 실질적 도움이 되는 5종 프로그램(Proof, Think, 솔리오 내장 Pick, 확장형 SYNK Shield, Filter)의 개발 준비 착수.
> **소속 줄기:** SYNK SHIFT (설계자) · 기존 3축(솔리오, 숏폼 자동 제작, SYNK 모티프) 및 SYNK Calm과 단일 생태계로 연결한다.

---

## 1. 한눈에 보는 SYNK SHIFT 제품 지도

AI 시대의 병목은 이제 「생성」이 아니라 **실행 조작(손), 반복 설명(맥락), 뇌 과열(회복), 사고 위축(시동), 신뢰 검증(마감), 결정 마비(선택), 보안 위협(방패), 정보 홍수(거름)** 여덟 가지로 분화되었다.

| 구분 | 제품명 | 역할 한 줄 | 형태 및 입구 | 기존 자산 연결 | 상세 설계서 |
|---|---|---|---|---|---|
| 기존 | **솔리오 (Solio)** | 1인 사장님 AI 사무실(손) | PC 앱(Electron) + 계정 웹 | 4축(점검실 · 사무실 · 디자인실 · 커스텀) | `desktop/README.md` |
| 기존 | **SYNK 모티프 (Motif)** | 나를 아는 개인화 엔진(맥락) | `packages/motif/` + MCP/CLI | 2층 구조 · 7축 성격 · 5종 패킷 | `docs/오리진/SYNK_모티프_파이프라인.md` |
| 기존 | **SYNK Calm** | 과열된 뇌 3분 회복(식히기) | 독립 웹(`synk.im/calm/`) + PC 곁창 | `experiences/synk-calm/`, `desktop/src/calm-window.cjs` | `experiences/synk-calm/` |
| **신규 3** | **Solio Pick** | 블라인드 1:1 토너먼트 결단 + 취향 기준표 자동 추출 | **솔리오 PC 앱 전역 내장 모듈** | 디자인실 · 브랜딩 · 홈페이지 · 아이디어 · 자동답장 · 숏폼 + **모티프 행동 증거** | [WaveA_정밀계약_20261209.md](WaveA_정밀계약_20261209.md) |
| **신규 1** | **SYNK Proof** | AI 티 제거 · 사실/출처 검증 · 독자 시선 최종 마감기 | 독립 웹(`synk.im/proof/`) + 솔리오 곁창/내장 | 모티프 내 문체 + `solio-mentor-anonymizer.cjs` + 내부 슬롭 점검표 | [WaveA_정밀계약_20261209.md](WaveA_정밀계약_20261209.md) |
| **신규 2** | **SYNK Think** | AI에 묻기 전 90초 음성 사고 정리기(뇌 시동) | 독립 웹(`synk.im/think/`) + 솔리오 곁창(Calm 짝꿍) | `packages/motif/src/voice-vessel.mjs` + 솔리오/외부 AI 원클릭 전송 | [WaveA_정밀계약_20261209.md](WaveA_정밀계약_20261209.md) |
| **신규 4** | **SYNK Shield** | 오픈소스 조합 AI 시대 통합 PC · 앱 · 개인정보 · 사기 방패 | **Rust 코어 + 데스크톱 앱** + 솔리오 점검실 통합 + 모바일 확장 | `desktop/src/pc-security-audit.cjs` + `solio-mentor-anonymizer.cjs` + 검증 오픈소스 10종 | [WaveB_SYNK_Shield_초기설계_20261209.md](WaveB_SYNK_Shield_초기설계_20261209.md) |
| **신규 5** | **SYNK Filter** | 90% 잡음을 버려 주는 초개인화 정보 다이어트 | 독립 웹(`synk.im/filter/`) + 솔리오 곁창 + 오디오 브리핑 | 모티프 목표/관심사 + 브리핑 라디오 오디오 파이프라인 + Calm 톤 UI | [WaveC_SYNK_Filter_초기설계_20261209.md](WaveC_SYNK_Filter_초기설계_20261209.md) |

---

## 2. 제품 간 복리 시너지 구조

```mermaid
flowchart LR
  Think["SYNK Think\n(작업 전 90초 생각 정리)"] --> Solio["솔리오 PC 사무실\n(AI 실행과 제작)"]
  Filter["SYNK Filter\n(90% 잡음 제거 · 핵심 3건)"] --> Think
  Solio --> Pick["Solio Pick (전역 내장)\n(블라인드 1:1 결단 · 취향 기준표)"]
  Pick --> Motif["SYNK 모티프\n(행동 증거 · 문체 · 판단 기준)"]
  Think --> Motif
  Motif --> Solio
  Motif --> Proof["SYNK Proof\n(AI 티 제거 · 사실 검증 마감)"]
  Motif --> Filter
  Solio --> Proof
  Solio -.-> Calm["SYNK Calm\n(작업 뒤 3분 뇌 식히기)"]
  Shield["SYNK Shield (로컬 우선 방패)\n(PC · 앱/MCP · 개인정보 · 사기/딥페이크)"] -.-> Solio
  Shield -.-> Proof
  Shield -.-> Motif
```

1. **작업 전 → 중 → 후 습관 루프:** `Filter`(핵심만 받기) → `Think`(90초 내 생각 먼저 세우기) → `Solio` + `Pick`(실행과 30초 블라인드 결단) → `Proof`(AI 티·오류 제거 후 발송) → `Calm`(3분 뇌 식히기).
2. **모티프 복리 엔진:** `Pick`의 1:1 선택 행동 증거와 `Think`의 90초 사고 구조가 `packages/motif` 원장에 쌓이면서, 쓸수록 `Solio`의 첫 시안·`Proof`의 문체 교정·`Filter`의 버림 정확도가 함께 올라간다.
3. **로컬 우선 보안 바닥:** `Shield`의 PII 방화벽과 MCP/비밀키 감시가 솔리오와 모든 외부 AI 전송 출구(단일 출구)를 밑단에서 지킨다.

---

## 3. 전 제품 공통 불변식 (개발 첫날부터 고정)

1. **최소 자료 모양 4원칙 (`docs/오리진/본질.md`):**
   - ① 사람별·회사별 자료와 내부 오리진 기억을 칸(`personal` / `company`)으로 물리 분리한다(연령대·민감 동의 상태 칸 포함).
   - ② 외부 AI 호출 출구를 단일 게이트웨이로 모으고, 민감 원사실(`sensitive_raw`)은 기본 차단한다.
   - ③ 수집·파생 기억에 3단 민감도 꼬리표(`daily_taste` / `work_strength` / `sensitive_raw`·`sensitive_derived`)와 `third_party` 꼬리표를 붙인다.
   - ④ 단일 주체 키(`subject_id`)로 통째 삭제 가능하게 두고, 실사용자 평문 디버그 로그 기록과 혼합 학습을 금지한다.
2. **자료 등급 경계 (T0 / T1 / T2):**
   - `T0`(개발·합성·내부 본인 검증)에서 빠른 구현과 품질 교차 검수를 돌린다.
   - `T1`(타인 무료 시험)은 한 줄 고지 동의, 세션 본인 귀속 검증, TLS, 민감 원사실 서버 미저장, 통째 삭제 실연을 충족한다.
   - `T2`(유료 결제 및 민감 실데이터 본격 연결 직전)에 암호화·권한 잠금·침투 점검·인증 서류를 집중 완료한다.
   - **SYNK Shield 예외 강화:** 통화 녹음·계약서·PC 파일·클립보드 등 민감 원자료는 T0부터 **로컬 100% 처리(Zero-Cloud 기본)**로 설계해 원문 외부 유출 경로 자체를 만들지 않는다.
3. **Calm형 곁창 및 UI 기준:**
   - 독립 웹앱(`Proof`, `Think`, `Filter`)은 `experiences/synk-calm/` + `desktop/src/calm-window.cjs` 패턴을 계승하되, 모티프/솔리오 연동이 필요한 경우에만 최소 권한 로컬 IPC 브리지를 명시 계약으로 둔다.
   - 화면 문구는 담백한 사람 한국어(~합니다/명사형)를 쓰며, 가운뎃점(`·`), 줄표(`—`), AI 말투, 억지 순우리말, 카드 중첩과 과도한 글로우를 금지한다.
   - 디자인 시안은 검증된 상위 참고 사이트에서 출발하고, 1440/390 실기기 Chrome·Electron 마감 점검을 통과한다.
4. **오픈소스 라이선스 안전 기준 (특히 SYNK Shield):**
   - 상용 배포 본체 직접 결합은 **MIT / Apache-2.0 / BSD-3-Clause**만 허용한다.
   - **GPL / AGPL 계열(`LuLu`, `OpenSnitch`, `ClamAV`, `Portmaster` 핵심 등)**은 본체 링크·임베드를 금지한다.

---

## 4. 권장 개발 착수 순서 (3 Wave 로드맵)

기존 SHIFT 1순위(솔리오 치프 1단계 · 가게 마스코트 숏폼 1단계 · 모티프 0단계 실측)와 충돌하지 않으면서 가장 빨리 체감 가치와 복리 자산을 쌓는 순서다.

| Wave | 대상 | 권장 이유 | 예상 크기 | 선행 조건 |
|---|---|---|---|---|
| **Wave A (즉시 착수 추천)** | **3번 `Solio Pick`** (솔리오 전역 내장 + 모티프 취향 기준표) | 기존 솔리오 방들(브랜딩·홈페이지·디자인실·아이디어·자동답장)에 바로 붙어 즉시 작업 능률과 모티프 행동 증거를 동시에 끌어올림. 숏폼 1단계에도 바로 쓰임. | 큼 (1단계 코어+2개 방 → 2단계 전 방 확대) | 3자 설계 검토 + 유호님 최종 승인 |
| **Wave A (병렬 가벼운 트랙)** | **1번 `SYNK Proof`** + **2번 `SYNK Think`** | `SYNK Calm`처럼 작고 뾰족한 독립 웹+PC 곁창 구조라 빠르게 1차 완성 가능. 매일 쓰는 작업 전(Think)·작업 후(Proof)·회복(Calm) 3종 세트가 즉시 완성됨. | 각 중간 | 3자 설계 검토 |
| **Wave B (코어 구축)** | **4번 `SYNK Shield`** 1단계(PC 보안 + 앱/MCP/비밀키 + 로컬 PII 방화벽) → 2단계(피싱·딥페이크·계약서) | Rust 엔진(`yara-x`, `c2pa-rs`, `ort` ONNX)과 검증 오픈소스 조합이 필요하므로 1단계(PC·앱·PII 로컬 엔진)와 2단계(AI 사기·딥페이크·계약서)로 나누어 탄탄히 구축. | 큼 (2단계 분할) | 오픈소스 라이선스 최종 실사 + 3자 설계 검토 + 유호님 최종 승인 |
| **Wave C (모티프 연동 완성)** | **5번 `SYNK Filter`** | 모티프의 개인 목표·관심사 + `Pick` 취향 기준표가 쌓일수록 "90% 버림"의 정확도가 극대화되므로 Wave A 직후 착수 시 품질이 가장 높음. | 중간 | 모티프 관심사/목표 스키마 연결 + 3자 설계 검토 |

---

## 5. 오리진 판 등록 현황 (2026-12-09, 전원 `설계중`)

| 차례 | 오리진 판 ID | 제품 | 크기 | 상태 |
|---|---|---|---|---|
| 3 | `261209-SHIFT-solio-pick-taste-engine` | Solio Pick (솔리오 전역 내장 + 모티프 취향 기준표) | 큼 | 설계중 |
| 4 | `261209-SHIFT-synk-proof-finisher` | SYNK Proof (AI 티 제거 · 사실 검증 최종 마감기) | 중간 | 설계중 |
| 5 | `261209-SHIFT-synk-think-90s` | SYNK Think (90초 생각 정리기) | 중간 | 설계중 |
| 6 | `261209-SHIFT-synk-shield-suite` | SYNK Shield (오픈소스 통합 PC · 앱 · 개인정보 · 사기 방패) | 큼 | 설계중 |
| 7 | `261209-SHIFT-synk-filter-diet` | SYNK Filter (90% 잡음 제거 초개인화 정보 다이어트) | 중간 | 설계중 |

> **다음 절차:** 유호님이 착수 순서와 각 제품 범위를 확정해 주시면, 우선순위 1번 제품부터 3자 독립 설계 검토(Fable 5.2 · GPT 6.2 아스트라 · 카본) → `기획됨` 승격 → 1단계 구현과 실기 검증으로 바로 이어 간다.
