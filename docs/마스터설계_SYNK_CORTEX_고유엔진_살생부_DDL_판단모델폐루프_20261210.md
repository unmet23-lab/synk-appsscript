# SYNK 차세대 자율 기업 엔진(`SYNK CORTEX × ORIGIN v3`) · 6축 자율 진화 & 최신 기술 즉시 흡수 · 전사 살생부 · PostgreSQL `c19` 원장 DDL 통합 마스터 설계서 (v4 최종판)

- **작성일:** 2026-12-10 (`네온` 총괄 아키텍처 설계 · `Fable 5.2` + `GPT 6.2 아스트라` + `Gemini 4 카본` 3자 완독 교차 검수 대상 v4 통합판)
- **통합 범위:**
  1. 추가 지시문(`gemini-code-1796854454590.md`)에 대한 냉정한 엔지니어링 타당성 판정, 전사 레거시 4등급 살생부(`PURGE / DELETE`), `SYNK-talk` 호환 PostgreSQL `c19` 마이그레이션 DDL 전문.
  2. 공용 통로 `tools/lib/판단모델.js` 투톱(`SubQ Snap 1.3` + 조건부 `Gemini Decision 1` + `'synk-sovereign'` 고유 슬롯), 전 워커 공통 기억 주입(`tools/lib/워커기억주입.js`), 격리 워크트리 3중 안전핀 폐루프(`tools/워커검수루프.js`).
  3. **1년 뒤 증발 0% 고유 기술 해자 아키텍처:** `ATLAS`(역량·기억·자력 전이) × `MOTIF`(성향·맥락·금지선·채택 피드백) × `PULSE 8대 안목`(연출 Diff·72h 전환)을 단일 궤적으로 통합하는 **`SYNK CORTEX` 커널(`packages/synk-core`)** 및 외부 API 소모를 4대 SYNK 독점 도메인 특화 엔진(`SYNK-Taste-1`, `SYNK-Fluency-1`, `SYNK-Motif-Policy-1`, `SYNK-Guard-1`)으로 결정화하는 **`SYNK Refinery` 파이프라인**.
  4. **단일 자율 진화 기업 운영체제(`SYNK CORTEX × ORIGIN v3`) 및 최신 기술 최우선 흡수 엔진(`Tech-Frontier Assimilator`):** 기존 오리진의 검증된 거버넌스(`본질.md`·설계지문·RSI 2출처 관문·SHIFT 3원장·D+14 반응판정)를 `SYNK CORTEX` 데이터·판단 척추 위의 경량 자율 집행 커널(`packages/origin-kernel`, 고객용 `솔리오 치프`와 3중 물리 격리)로 통합·재구축하고, 유호님 정의 **6대 최상위 자동화 축(`효율성`·`퀄리티`·`빠름`·`똑똑함`·`적합성`·`작업이해도`)**과 **최신 프론티어 기술 × 기존 증명 방법 결합 자동 이식 루프(`tools/기술흡수관문.mjs`)**로 전 부서 업그레이드와 시스템 자가 최적화를 무인 구동한다.
- **조직 기준 정렬:** 구 4전선(`LAB`, `PATH`, `SHIFT`, `PULSE`) 표기는 2026-12-07 확정된 **법인 1개 아래 두 줄기 6영문 키(`SHIFT` 설계자 + 엔터테인먼트 구현자 5부서 `ARTIST`, `CONTENTS`, `ACADEMY`, `LIFE`, `MARKETING` + 전사 운영 `CORE_OPS`)**로 정식 매핑한다.

---

## 서문: 냉정한 타당성 판정 및 왜 `SYNK CORTEX`가 대체 불가능한 해자가 되는가

### A. 추가 지시문에 대한 냉정한 엔지니어링 판정 (핵심 75% 즉시 채택 / 과잉 25% 교정·컷오프)

세계 최정상급 AI 1인 기업으로서 **더 빠른 개발 속도, 더 낮은 소모량, 더 높은 품질과 기술 고점**을 달성한다는 기준으로 실제 코드베이스(`SYNK-appsscript` 7.9만 파일, `tools/` 1,585파일, `experiences/` 90폴더, `SYNK-talk` 116개 SQL 조각)를 전수 대조한 판정 결론은 다음과 같다.

1. **억지 업그레이드가 아니라 지금 당장 집행해야 하는 핵심 75% (실제 장애·병목과 100% 일치):**
   - **첫째, 레거시 숙청(`PURGE`) 없이는 자동화와 워커 속도가 살아나지 않는다:** 폐기 시제품(`experiences/` 18개 즉시·직후 삭제 대상 + 구 타운/홈 8개)과 죽은 스크립트(`hermes-synk` 27파일, 꺼진 수집기 7종, 75분씩 블로킹하는 좀비 웹 딥리서치 큐, 8~9월 죽은 `.jsonl` 11종)가 7.9만 파일로 불어나 실제로 `synk-daily-synkbrief`(4연속 실패 `exit 1`), `synk-daily-lab-versions`(`exit 124`), `origin-plan`·`origin-chief`(워크트리 체크아웃·정리에만 18~65분 허비)가 연쇄 타임아웃을 겪고 있다.
   - **둘째, 손님 0명인 지금 데이터 척추를 하나로 묶지 않으면 1년 치 경험이 증발한다:** 전사 140개 원장 기록 스크립트에 공통 `trace_id`가 없고, 동일 `synk_user_id`의 기억이 ① 중앙 Supabase `synk_learning_events`, ② 구 `member-understanding`(웹 `/account/` — `packages/motif` 참조 0건), ③ 회사 서버 SQLite `solioMotifSync` **3곳으로 찢어져 있다**. 또한 신판 `packages/atlas/`(v2)에서 적격 반사실 대안(`candidate_actions`), 양수 지지 구간 주변 선택 확률(`propensity_score`), 탐색 회차, 서버 측 `speech_onset_latency_ms`가 빠져 있어 사후 정책 학습이 막혀 있다.
   - **셋째, System 2 과소비 14곳을 걷어내야 구독 절벽을 넘는다:** 같은 파일에 정규식 분류기나 Rust+AVX2 음향 계측기(`media-gate-rs`)가 있는데도 단순 분류·음질 확인에 `claude-opus-5-5`와 `gemini-4-carbon-high`를 호출해 무료 API 크레딧 8개 중 7개가 고갈되고 구독 계정 6/9개가 주간 한도 100%에 도달했다.
2. **냉정하게 쳐내거나 교정한 과잉 재작성 함정 4가지 (25% 컷오프):**
   - **교정 ① (`packages/atlas` FSRS-6 기억 엔진 재작성 금지):** `packages/atlas/`는 7만 건 퍼즈 시험과 64개 변이 시험을 통과한 FSRS-6 4등급(`again/hard/weak/good`) 기억 접기(`foldServer`)와 자력 게이트(`judge.mjs`)를 이미 보유하고 있다. 연속 지수 수식으로 FSRS 기억 함수를 덮어쓰지 않고, **FSRS-6 코어는 보존한 채 고유 엔진 학습용 단조 감액 스칼라 보상(`clean_reward_score`)과 `choose.mjs` 적격 상위 후보(`topPool`, 최대 4개) 전 후보 양수 확률(`>= 0.05`) 로깅만 얹는다**.
   - **교정 ② (현역 64개 프론트엔드 전면 JSON Schema 재작성 금지):** 이미 흑백 에디토리얼 바닥선을 통과한 64개 화면을 Server-Driven UI 렌더러로 다시 짜면 2027년 2월 출시가 밀린다. 기존 화면은 유지하고 **`오늘 할 일 한 줄` 슬롯과 `강사·멘토 1.5초 인지 외골격 HUD` 두 API 경계만 Server-Driven JSON으로 표준화**한다.
   - **교정 ③ (`SYNK-talk` 체크섬 체인 훼손 및 미해체 테이블 조기 차단 금지):** 기존 116개 마이그레이션(`c6~c18`)은 `마이그레이션_합본.js`의 SHA-256 체인으로 잠겨 있으며 `radio.*` 6개, `sunday_bundles`, `generation_*` 3개는 이미 `20261003007000`·`20261005020000`에서 드롭 완료됐다. 옛 파일 수정 없이 신규 `c19`에서는 새 원장만 무중단 증설하고, 현존 은퇴 테이블 7개는 참조 Edge Function 해체를 먼저 끝낸 뒤 `c20`에서 `ACCESS EXCLUSIVE` 잠금 하 최종 스냅샷 백업 및 드롭한다.
   - **교정 ④ (온라인 MCTS · ADAS 토폴로지 자동 변이 · 거대 기초모델 자체 사전학습 컷오프):** 런타임 지연을 폭증시키는 온라인 트리 탐색과 그래프 자동 변이는 배제하고, **검증된 트래픽을 흡수해 초경량 도메인 특화 고유 엔진(ONNX/LoRA)과 결정론 코드로 증류하는 오프라인→카나리 폐루프**에 집중한다.

### B. 왜 일반 AI 워크플로우 기업은 1년 뒤 해자가 0이고, `SYNK CORTEX`는 대체 불가능해지는가

일반 AI 스타트업은 프롬프트 체인으로 외부 LLM API를 호출하고 텍스트 응답만 소비한 뒤 끝내므로 1년 뒤 남는 것은 API 청구서뿐이다. 반면 SYNK는 두 줄기 6부서에서 **웹 크롤링으로 절대 구할 수 없는 4종의 독점 폐루프 물리 정답(Closed-Loop Ground Truth)**을 매일 생산해 자체 가중치로 결정화한다.

| 독점 신호 원천 | 포집되는 물리·인간 정답 (`Ground Truth`) | 결정화되는 SYNK 고유 엔진 |
|---|---|---|
| **`ACADEMY` + `LIFE`** (`미리 서울`·`드라마`·오프라인 교실) | 외국인 발화 시작 지연(`speech_onset_latency_ms`), 자모 거리, 힌트 의존도 → **D+3/D+7 무힌트 자력 전이 & 오프라인 실발화 성공** | **`SYNK-Fluency-1`** (한국어 구어 화용·높임 0.05초 판정기 & 개인화 FSRS 파라미터 추정기) |
| **`ARTIST` + `CONTENTS` + `MARKETING`** (PULSE 영상·SNS·광고) | 유호님 `고르심`·`탈락컷`·`맞대결심사` 기각 대안 및 연출 교정(`Taste Diff`) → **게시 72시간 실청취 유지율·전환율(`AD_WATCH_72H`)** | **`SYNK-Taste-1`** (AI 슬롭 컷오프 및 숏폼 훅·연출 전환 예측 스코어러) |
| **`SHIFT`** (`솔리오` · `SYNK 모티프`) | 비식별 7축 성향·도메인 슬롯 조합 → **사용자 초안 무수정 즉시 채택(`MOTIF_ZERO_EDIT`, `edit_count = 0`)** 및 안전 게이트 판정 | **`SYNK-Motif-Policy-1`** (600토큰 개인화 맥락 압축 정책기 & 영구 로컬 무전송 안전 게이트) |
| **`CORE_OPS` + `SHIFT`** (메타 에이전트 개발 루프) | 워커 초안 대비 3자 적대적 검수 P1 지적 → **Red-to-Green 회귀 시험(`test()`)을 통과한 검증 코드 패치 쌍** | **`SYNK-Guard-1`** (작업별 함정 카드 정밀 랭커 & 코드 결함 프리플라이트 예측기) |

### C. 통합 아키텍처 도입 전후 정량 비교

| 지표 | 현재 (도입 전 실측) | 통합 설계 적용 직후 (1~4주차) | 6~12개월 (`SYNK CORTEX` 고유 엔진 졸업 후) |
|---|---|---|---|
| **단순 분류·트리아지 구독 소모** | Opus 5.5 / Carbon High 직접 호출 (무료 크레딧 7/8 소진) | `Layer 0` 코드 + `Layer 1` 투톱으로 **생성형 LLM 호출 60~75% 절감** (전 청구단위·등록 기기 총합 월 `\$3` 하드 캡) | **`SYNK Sovereign` 로컬/전용 추론(`\$0`, 외부 API 의존 < 15%)** |
| **판정·발화 피드백 지연 (P95)** | 생성형 LLM 1.9~4.5초 (회화 몰입 끊김) | `L0` `<1ms`(75%) + `L1 Snap` `140~260ms`(20%) | **`L0` `<1ms` + `SYNK-Fluency-1` 로컬 `< 50ms`** |
| **예약·워커 워크트리 가동** | 7.9만 파일 체크아웃 18~65분, 일일 예약 `exit 124` 연쇄 실패 | 살생부 숙청 + Warm 사본 풀(`< 5초`) 전환으로 **타임아웃 0건, 체크아웃 100배 가속** | `이해도검문(>=0.85)` + `SYNK-Guard-1` 결합으로 첫 검수 통과율 **12.5% → 65%+** |
| **전 부서 업그레이드 & 최신 기술 도입** | 단일 Claude 앱 예약 막힘(2초 중단) + 수동 팁/모델 검토 및 파편화 적용 | `ORIGIN v3` 멀티벤더 자율 루프 + **`기술흡수관문`(우리 증명 방법 × 최신 기술 6축 맞대결 카나리 이식)** | **유호님은 특강·교육·아이디어 구상·실물 행동만 전담, 기업 전체 무인 자가 진화** |
| **1년 뒤 남는 기업 기술 자산** | 파편화된 `.jsonl`과 증발한 외부 API 호출 영수증 | 전사 정본 원장에 `(상태, 적격대안, 양수주변확률, 인간교정, 지연보상, 6축벤치마크)` 복리 축적 | **경쟁사가 API로 절대 복제할 수 없는 4대 독점 가중치 엔진 & 솔리오 B2B 코어** |

### D. 기존 `오리진(ORIGIN)` vs 신규 `SYNK CORTEX` 통합·분리 구조 냉정 판정

기존 `오리진`(`tools/오리진판.js` 2,393줄, `오리진RSI.js`, `오리진수집연계.js`, `오리진반응판정.js`, `SHIFT_수집판정_설계.md`)과 `SYNK CORTEX`를 어떻게 결합할지에 대해 실제 코드와 장애 로그(`작업장부.md`)를 대조한 아키텍처 결론은 **「하나의 심장(`SYNK CORTEX`), 두 개의 물리 격리된 팔(`ORIGIN v3` 자율 경영 커널 vs `Solio Chief` 고객 제품 엔진)」**이다.

1. **기각한 3가지 극단과 그 이유:**
   - **기존처럼 따로 두기 기각:** 현행 오리진 실행부는 무거운 Claude 앱/로컬 풀 체크아웃 크론(18~65분 지연)과 단일 벤더 주간 한도에 묶여 회차가 2초 만에 중단되고 있으며, `.tmp` 텍스트 파일만 읽어 `SYNK CORTEX`의 `c19` 정본 원장(`trace_id`, `clean_reward_score`, `human_diffs`) 및 `판단모델.js` 초고속 트리아지와 단절돼 있다.
   - **오리진 전면 삭제 후 백지 재작성 기각:** 40건 이상의 교차 검수로 이미 검증된 오리진의 **거버넌스 상태기계**(`본질.md` 6부서 기각 잣대, 설계 지문 SHA-256 불변 결속, `오리진선점.cjs` 원자 선점, `오리진RSI.js` 독립 2출처·30일 신선도·기각색인 해시 영구 차단·`ALL <= 25%` 쿼터, `SHIFT` 신호·병목·기회 3원장, `오리진반응판정.js` D+14 실측 9단계 판정)는 최상급 자산이므로 버리고 새로 짜면 해결된 엣지케이스가 재발한다.
   - **`packages/synk-core` 단일 패키지에 경영 루프까지 뒤섞기 기각:** `packages/synk-core`는 고객용 앱(`솔리오`, `미리 서울`, `드라마`)에 탑재되는 공용 인텔리전스 커널이다. 여기에 회사 내부 수집·기획·배포·예산 코드가 섞이면 `본질.md`의 불변 원칙(*"솔리오 안의 고객용 엔진 솔리오 치프와는 코드·기억·권한을 나눈다"*)을 위반하고 고객 앱 번들을 오염시킨다.
2. **최적 해법 — 2계층 동축 결합 단일 자율 기업 OS (`SYNK CORTEX × ORIGIN v3`):**
   - **하부 신경계·기억·판단 척추 (`SYNK CORTEX` — `packages/synk-core` + `c19` 원장 + `판단모델.js` + 4대 고유 엔진):** 전사 공통 상태·보상·`L0/L1/Sovereign` 추론과 가중치 증류를 전담한다(비식별 순수 커널만 고객 제품과 안전 공유).
   - **상부 자율 경영·최신 기술 흡수 커널 (`ORIGIN v3` — `packages/origin-kernel` + `tools/오리진자율엔진.mjs` + `tools/기술흡수관문.mjs`, 내부 전용):** 구 오리진의 무거운 단일 벤더 크론 껍데기는 폐기하고, 검증된 판·RSI·SHIFT·반응판정 모듈을 `c19` 원장(`synk_autonomy_cycles`, `synk_frontier_assimilations`) 및 멀티벤더 워커 풀(`Warm Worktree Pool` `< 5초` + 원격 오푸스 8슬롯 + 로컬 GPT Sol/Astra) 위에 직결한다. 고객 배포 번들(`desktop/`, 공개 웹)에서 `packages/origin-kernel` 참조가 1건이라도 검출되면 빌드 관문이 종료 `2`로 차단하며, DB에서도 `tier4_user_backend`/`tier4_anon_ingestor`의 자율 운영 테이블 권한을 `0`으로 물리 격리한다.

---

## 0. 구현 전 3줄 한계 잣대 (`AI_운영원칙.md` 필수 고정)

1. **막을 위협:** (a) `SYNK-talk` `c19` 원장 DDL 도입 시 `c6~c18` 체크섬 파손, 커넥션 풀 트랜잭션 간 `tier4.owner` 잔류 오염·미검증 UUID 주입·`SECURITY DEFINER` 내부 `current_user` 불일치, 공개·워커 역할의 직접 익명 INSERT·초기 `SCRUBBED_VERIFIED`·타 시그널 `self_verified_evidence`·미검사 동시 자식 일괄 스크럽·사후 보상 선점 조작, 동시 탈퇴·적재 역순 잠금 교착(Deadlock) 및 귀속 경합 보상 유실, 익명 재전송 페이로드 불일치 유실·미적재 세션 선점, PostgreSQL `'NaN'::numeric` 유입, 지연 힌트 `event_id` PII 유입·가중치 갱신 누락·도착 순서 불일치, (b) 고유 엔진 학습 시 `learning_enabled = false`·만 14세 미만 미동의(전 경로)·`suppress_push_learning` 민감 입력의 편입, 추출~모델 등록(24h) 사이 탈퇴 회원 누락 및 `retrain_due_at` 만료 모델 계속 서빙(`null` 오만료 포함), 아티팩트 해시 사후 바꿔치기·카나리 실관측 200건 미검증 승격·은퇴 열 미지정 강등 누락 및 레지스트리 동시 승격 경합, 로컬 데몬 미검증 원문 전송, (c) 외부 System 1의 미등록 기기·월중 배정 이동 `\$3` 우회·슬롯 고갈·리다이렉트 키 유출·프로모션 만료 과금·상업 광고 PII 유출·모티프 기본 `150ms` 미승격, (d) `LIFE` 외골격 브리핑의 미배정 학생 열람(IDOR), `살생부검증.mjs`의 구버전 로컬 미러·동적 조립 참조 통과 및 `c20` 통계 수집 비활성 오판, `워커검수루프.js`의 Windows `NODE_OPTIONS` 역슬래시 손실·반입 직후 사용자 편집 롤백 덮어쓰기·지적 `[ID]` 미결속 가짜 회귀 시험 반입, (e) `ORIGIN v3` 자율 진화 및 `기술흡수관문.mjs`의 성역 파일(`SANCTUARY_PATTERNS`) 무인 자기 수정(Self-Modification Escape), 워커의 `owner_approved` 플래그 자기 위조(Self-Approval Spoofing) 및 승인 후 설계·벤치마크 해시 바꿔치기, 신규 유료 계약·약관 미검증 외부 기술 무단 호출, 동시 착수 레이스에 의한 일일 무인 빌드 상한 돌파(Runaway Spawn), 6축 조화점수 클라이언트 위조 및 퀄리티·작업이해도 훼손 편법 승격, 고객용 `솔리오 치프` 번들로의 `origin-kernel` 유입.
2. **출시 전(손님 0명) 제외 이론 경계:** 런타임 온라인 다중 분기 트리 탐색(MCTS), 에이전트 토폴로지 무검증 런타임 자동 변이(ADAS — 단, 오프라인 골든셋 6축 샌드박스 맞대결을 통과한 모듈·라우터 카나리 교체는 정식 포함), 거대 기초모델 자체 사전학습, 골든셋(`N >= 200`, 기술흡수 `N >= 100`) 및 카나리 실관측 트래픽 미달 상태에서의 주력 승격, 1단계 바이너리(오디오·비디오·PDF·이미지) 멀티모달 판단 호출(텍스트 전용, 바이너리는 오류 코드 2 거부), 현역 64개 화면 전면 Server-Driven UI 재작성, 장기 하드웨어(`frozen_drop`), T2 보안 잠금 전 여권·비자 서류 원본 업로드. *(인증·권한·결제/돈·개인정보·아동 보호·가중치 프라이버시·데이터 유실·성역 격리·마이그레이션 무결성은 제외 경계에 넣지 않음)*
3. **실패 동작 (보안·과금·프라이버시·자격·살생부·성역 Fail-Closed · 가용성·스풀·Shadow Fail-Open · 6종 원복 스위치):**
   - **Fail-Closed:** `pg_current_xact_id()`/`pg_current_xact_id_if_assigned()` 스탬프 바인딩 없는 `tier4.owner`, 테넌트/클레임 해시 불일치, 삭제 계정/묘비 매칭(`ACCOUNT_DELETED_WRITE_BLOCKED`), 강사-반-학생 공유(`synk_classroom_sharing.enabled = true`) 미확인 외골격 조회, 만 14세 미만 미동의 개인 적재·귀속, `retrain_due_at` 만료 또는 해시 불일치 고유 모델 서빙, `살생부검증.mjs`의 `SYNK-talk` 정본 해시 미확인 또는 실행 코드 참조 검출, 외부 판단 모델의 **허용목록 미등록 호스트(`DECISION_UNREGISTERED_HOST`)**·할당 예산 초과·`402`/토큰초과 멈춤·`redirect: 'error'` 위반·프로모션 `만료일` 경과·PII 포함 원문 무료 등급 접근, **작업이해도 프리플라이트 `< 0.85` 기획 장의 구현 착수, 법인 단독 소유자(`director`) 게이트웨이 서명 없는 유료 계약·성역 접촉·외부 신규 호스트 개인데이터 전송·`큼` 기획 무인 승격, 6축 파레토 바닥선(`퀄리티`·`작업이해도`·`고위험 FN`) 후퇴 기술의 카나리 이식**은 **전송·적재·착수·삭제 전에 즉시 차단**한다(`gemini-decision`은 `SYNK_ENABLE_GEMINI_DECISION=1` 전 기본 닫힘).
   - **Fail-Open (무중단 가용성):** 원장 비동기 스풀링 일시 장애, 고유 모델 `SHADOW` 배경 채점 타임아웃, `워커기억주입.js` `worker_threads` `180ms` 하드 종료(`worker.terminate()`, 즉시 원본 지시문 전송), 모티프 안전 게이트의 **네트워크 전송 전 로컬 비과금 스킵**(`stage1Outcome` 정상 브리프 유지; 실제 외부 전송 후 타임아웃·5xx만 `degraded_no_brief`), 모티프 고유 엔진 강등/만료 시 **외부 API 전송 없는 `L0` 결정론 `rule_only` 복귀**, 신규 흡수 기술 카나리 회귀 시 **`previous_champion_ref` 직전 검증 챔피언으로의 즉시 자동 롤백**으로 서비스와 프라이버시를 무중단 보호한다.
   - **통일된 6종 원복·정지 스위치:** ① `SYNK_AGENT_LOOP_V1=off`(일괄 비활성), ② `SYNK_DECISION_MODEL=off`(`판단모델.js` 비활성), ③ `SYNK_SOVEREIGN_ENGINE=off`(`'synk-sovereign'` 및 `SHADOW` 비활성), ④ `SYNK_TIER4_TRACE_V1=off`(`원장스풀러.js` 비활성), ⑤ `SYNK_ORIGIN_AUTONOMY_V3=off`(`ORIGIN v3` 무인 발의 및 `기술흡수관문` 자동 승격 즉시 정지, 수동 승인 모드 전환), ⑥ `.tmp/워커검수루프/STOP`(5개 체크포인트 즉시 정지).

---

## 1. [전수 진단 매트릭스] 현행 Tier 1~4 성숙도 및 실존 장애·병목 Top 5

### 1-1. Tier 1~4 세부 역량별 전수 진단표

| 계층 및 역량 | 현행 등급 | 실제 근거 경로 및 테이블 | 치명적 누락 고리 (Gap) |
|---|---|---|---|
| **T1-1. 적대적 검증 및 자가 치유 루프** | **부분 구현** | `tools/검수묶음.mjs`, `tools/lib/검수증명.mjs`, `tools/GPT워커.js`, `tools/원격오푸스워커.js` | 독립 교차 검수 증명은 강력하나 워커 실행→Red-to-Green 회귀 시험→검수→원자 반입을 묶는 폐루프 실행기(`워커검수루프.js`) 부재. |
| **T1-2. 스웜 & 상태 기반 핸드오프** | **부분 구현** | `tools/오리진판.js`, `tools/lib/오리진선점.cjs` | 칸반 원자 선점은 작동하나 전 주기 원인-결과를 잇는 `trace_id`/`parent_trace_id` 계보 원장 부재. |
| **T1-3. 자가 진화 메타 파이프라인** | **부분 구현** | `tools/현장주입.js`(활성 103장), `tools/회고뽑기.js`, `tools/흠장부.js`, `tools/오리진반응판정.js` | Claude 로컬 훅만 카드를 받고 `GPT워커`·`원격오푸스워커`에는 기억 주입이 빠짐. 무인 실행 마커 필터 미비. |
| **T1-4. 상시 이벤트 에이전트 & 통합 기억** | **부분 구현** | `packages/motif/src/ledger.mjs`, `packages/atlas/src/memory/`, `synk-auto-1` 타이머 | 동일 `synk_user_id`의 기억이 `synk_learning_events`·구 `member-understanding`·`solioMotifSync` **3곳으로 분열**. |
| **T2-1. System 1 디시전 분리 & 코드 증류** | **부분 구현** | `packages/motif/src/gate.mjs`, `tools/lib/드라마판정.mjs`, `tools/sns댓글소통/lib/이름답글.js` | 국소 정규식 증류는 성공했으나 전사 공용 `판단모델.js`와 증류 레지스트리가 없고 14곳에서 System 2를 단순 판정에 낭비 중. |
| **T2-2. 배포 전 가상 페르소나 시뮬레이션** | **부분 구현** | `docs/_ops/qa/atlas-redesign-20261110/prototype/sim30.mjs`, `packages/atlas/tools/mutants/` | 엔진 수식 시뮬레이션만 있고 출고 단원·드라마 대본의 급수별 난이도 절벽 사전 검문기(`가상학습자검문.mjs`) 부재. |
| **T3-1. Clean Reward & 적격 반사실·주변 확률** | **부분 구현 (v2 누락)** | `packages/atlas/src/record/judge.mjs`, `src/select/choose.mjs:258,382`, `src/coach/session.mjs:425` | FSRS-6와 `theta` 게이트는 우수하나 v2에서 적격 층(`tier 1..4`) 양수 확률 서포트 대안·탐색 회차·서버 `onset_latency_ms` 누락. |
| **T3-2. 인간 안목(`human_diff`) → 고유 엔진 학습** | **부분 구현** | `tools/고르심장부.js`(194건), `탈락컷보관.js`, `맞대결심사.mjs`, `관문본보기.js` | 로컬 파일로만 흩어져 있어 DB `synk_human_diffs`·`synk_delayed_rewards` 결합 및 고유 가중치(`SYNK CORTEX`) 학습 루프 단절. |
| **T4-1. UI 이음새 & 1.5초 인지 외골격** | **구조만 존재** | `packages/atlas/src/reason/`, `experiences/teacher-world/workspace-overview.mjs` | 이유 코드 구조는 분리돼 있으나 `staff_classes`·`synk_classroom_sharing` 인가 검증을 갖춘 1.5초 외골격 브리핑 RPC 부재. |

### 1-2. 현재 한도와 속도를 태우고 있는 실존 장애·병목 Top 5 (실측 증거)

1. **7.9만 파일 거대 작업본 워크트리 체크아웃 OOM·타임아웃 연쇄 폭발 (`%LOCALAPPDATA%\synk\claude-sched\state.json`, `docs/오리진/작업장부.md:11, 21-31, 61`):** `synk-daily-synkbrief`(4연속 실패 `exit 1`), `synk-daily-lab-versions`(2연속 `exit 124`), `synk-daily-threads`(`exit 124`), `origin-plan`·`origin-chief`(워크트리 풀기·정리에만 18~65분)가 폐기 자산 비대화로 멈춰 서 있음.
2. **Gemini 웹 딥리서치 UI 자동화 좀비 대기열 (`tools/수요스캔/카본조사.js`, `tools/path자료/카본조사.js`, `.tmp/수집/기록.jsonl`):** `.tmp/{path자료,수요스캔}/카본조사_보낸목록.jsonl`(185줄)에 TTL·재시도 상한이 없어 11월 말 죽은 채팅방 4개를 매번 다시 열며 회당 452초~**4,519초(75분)** 대기 후 타임아웃(`124`) 반복 중.
3. **단순 분류·트리아지의 System 2 과소비 및 검수 핑퐁 (`tools/lib/클로드키.js --상태`, `작업장부.md:28, 40, 90`):** 무인 무료 API 크레딧 8개 중 7개 소진, Claude 구독 6/9개 주간 한도 100% 도달. 최근 7일 검수 묶음 1,338건 중 오리진 첫 검수 통과율은 `2/16(12.5%)`, 평균 고침 3.4회이며 P1 지적의 68%(80/117건)가 기억 미주입 및 국소 땜질에서 발생.
4. **로컬 `ego` 릴스 수집기 끊김 및 Drive MCP 외부 장애 (`.tmp/수집/기록.jsonl`, `관문_자동화.md:207, 322`):** `릴스.js`가 `ego lite closed the connection` 및 1,801초 타임아웃으로 죽고, Google 측 Drive MCP `Internal error`로 Ultra 3계정 문서 수집 7종이 중단됨.
5. **회원 기억 3원화 및 전사 `trace_id` 단절 (`member-understanding-data.mjs` vs `solio-motif-sync.mjs` vs `synk_learning_events`):** 웹 계정 포털·솔리오 데스크톱·월드 학습이 서로 다른 스키마를 바라보고 콘텐츠 원장 140개가 7개 계층으로 흩어져 고유 엔진 학습용 궤적 결합이 끊김.

---

## 2. [전사 레거시 살생부] 폐기 · 통합 · 경량 교체 명세서 (4등급 전수 처분)

> **살생부 Fail-Closed 프리플라이트 게이트 (`tools/살생부검증.mjs`):** 모든 `PURGE` 커밋 직전 `tools/살생부검증.mjs --synk-talk <경로> --목록 <대상경로…>`를 실행한다.
> 1. **형제 저장소 진본 신원 · 로컬 `insteadOf` 격리 정본 원격 일치 · 스테이징 후보 트리 검증:** `--synk-talk` 경로가 없거나, 정본 지문 파일(`supabase/migrations/20261202020000_genie_quota_c18.sql` SHA-256 및 `tools/마이그레이션_합본.js`)이 없거나, **`git ls-remote --get-url origin`이 고정 정본 GitHub HTTPS URL(`SYNK-appsscript`, `SYNK-talk`)과 일치하지 않거나, 추적 파일 미스테이징 변경(`git diff --quiet` 위반) 또는 무시 대상이 아닌 미추적 파일(`git ls-files --others --exclude-standard` 비공집합)이 1건이라도 남아 있거나, 저장소 바깥 빈 임시 폴더(`cwd: os.tmpdir()`, 로컬 `.git/config`의 `insteadOf` 완전 격리 및 `GIT_CONFIG_NOSYSTEM=1`, `GIT_CONFIG_GLOBAL = process.platform === 'win32' ? 'NUL' : '/dev/null'`)에서 실행한 `git -c protocol.file.allow=never ls-remote --exit-code <고정정본GitHubURL> refs/heads/master`의 원격 최신 40자리 SHA와 로컬 기준 `HEAD` SHA가 일치하지 않으면** **즉시 종료 `2`(Fail-Closed)로 삭제를 차단**한다. 참조 검사는 먼저 `git rm`과 참조 제거를 인덱스에 올린 **스테이징 후보 트리(`git write-tree` SHA 박제 — 커밋 직전 실제 인덱스 트리가 검증 통과 트리 SHA와 일치할 때만 커밋 허용)** 위에서 수행한다.
> 2. **AST 모듈 해석 + 경로·식별자 경계 슬러그 스캔 + 삭제 대상 동적 경로 Fail-Closed:** 양쪽 저장소 후보 트리의 추적 파일 중 ① 삭제 대상 경로 자신, ② 비실행 기록 문서(`docs/**/*.md`), ③ `SYNK-talk/tools/마이그레이션_합본.js`에 체크섬이 이미 봉인되어 `HEAD`와 해시가 일치하는 확정 과거 마이그레이션 파일(`c18` 이하 목록 한정; 후보 트리에서 신규 추가·변경된 `.sql`은 전수 스캔), ④ 리다이렉트 목적지 `experiences/synk-legacy-redirects/**`를 제외한 **모든 실행·설정 파일**(루트 `atlas/`, `.claude/`, `.mcp.json`, `experiences/`, `packages/`, `tools/`, `desktop/`, `tests/`, `src/`, `supabase/functions/`, `.github/workflows/`, `package.json`, `Code.js`, `엔진_*.js` 전체)을 스캔한다. JS/MJS/CJS/TS 파일의 모든 `import`/`export from`/`require()`/`import()`/`path.join`/`path.resolve`/`new URL` 인자를 호출 파일 기준 저장소 정규화 경로로 정적 해석할 뿐 아니라, 조각 조립까지 잡기 위해 코드·설정 파일 전체에서 **식별자·경로 구분자 경계가 묶인 정규식(`(?<![A-Za-z0-9_-])<escapedSlugOrRelPath>(?![A-Za-z0-9_-])` — 예: `solo-backup` 스캔 시 `solo-backup-rust` 오탐 배제, 숫자형 슬러그 `20260909`는 `experiences/20260909` 경로 문맥 매칭)**으로 대조하며, 삭제 대상 디렉터리를 향한 미해석 동적 import나 경계 일치 토큰이 1건이라도 검출되면 **즉시 종료 `2`(Fail-Closed)로 삭제를 차단**한다(공개 이력 `experiences/<slug>`는 `synk-legacy-redirects` 등록 필수).

### 2-1. `[KEEP & FORMALIZE]` — 보존 및 `SYNK CORTEX` `trace_id` 정식 연결 자산

- **인지·성향·발화 코어:** `packages/atlas/src/**`(FSRS-6 기억, `judge.mjs` 자력 측정, `flow.mjs` 지연 적응 힌트), `packages/motif/src/**`(3중 안전 게이트, AES-256-GCM 로컬 암호화 원장, 600토큰 컴파일러, `record_motif_outcome`), `tools/lib/드라마판정.mjs`(자모 Myers 비트벡터 `<1ms` 판정기).
- **인간 안목(`human_diff`) 8대 코어 & 신호 계측기:** `tools/흠장부.js`, `tools/맞대결심사.mjs`, `tools/탈락컷보관.js`, `tools/수정전후시트.py`, `tools/실사학습환류.js`, `tools/관문본보기.js`(+`미학맹검.js`), `tools/회고뽑기.js`, `tools/시안승인.js`(+`고르심장부.js`), Rust+AVX2 음향 계측기 `tools/media-gate-rs/**`.
- **현역 `experiences/` 64개 폴더:** 대표 웹(`synk-home-v2`, `synk-account`, `synk-reserve` 등 8개), `ACADEMY`(`synk-world-app`, `mongle-app`, `drama`, `campus-cafe`, `hangul-stage`, `idiom-daily`, `topik-items/units/mock`, `teacher-world` 외 미니게임 27개), `LIFE`(`path-app`, `path-vr*` 9종, `path-counter-game`, `path-travel`, `study-cost-check`, `ub-korea` 등 16개), `SHIFT`(`ai-one-task`, `solio-community`, `solo-backup-rust`, `synk-ai-book/manual`, 솔리오 합류 5종 `synk-calm/filter/proof/shield/think` 등 10개), `MARKETING`(`boss-diagnosis`, `boss-diagnosis-en`, `studio-fit` 3개).

### 2-2. `[REPLACE WITH SYSTEM 1 / CODE]` — 생성형 LLM 과소비 제거 타깃 14곳

| # | 교체 대상 경로 및 함수 | 현재 낭비 모델 | 교체 방식 (`L0_CODE` / `L1 판단모델` → 향후 `L1_SOVEREIGN`) |
|---|---|---|---|
| 1 | `tools/업종브리핑/나누기.js:92, 150` (`묶음나누기`) | `claude-opus-5-5` | `L0` 정규식(`낱말나누기`) 선분류 → `L1`(`snap` 비학습; PII 스캔 0건인 공개 광고만 `gemini-decision`) 병렬 `noul` → 경계(`0.30..0.65`)만 Opus. |
| 2 | `tools/sns댓글소통/lib/생성.js:68, 85, 111, 184` | `claude-opus-5-5` (건당 3~4회) | `L0` 이모지·`이름답글.js`·하드 키워드 → `L1`(`snap` 비학습) 9종 고위험 조기 `escalate` (`skip` 금지, 키 소진 시에도 위험 구제). |
| 3 | `tools/수집서버/lib/판정.mjs:91` (`판정프롬프트`) | `gpt-6.2-sol` | 마감일·URL/제목 유사도 중복(`dupOf`)은 `L0` `선별.mjs` 코드로 내리고 적합도(`pass/filtered`)만 `L1` `choice`로 전환. |
| 4 | `tools/lib/contest-eligibility.cjs:398` (`자격확인본`) | `gemini-4-carbon-high` | 나이·지역·사업자·참가비 `L0` 정규식 선추출 후 모호한 문장만 `L1` 슬롯 진위(`noul`) 판정(`판정하기` 결정론 계산 유지). |
| 5 | `tools/자동화서버/bin/메일훑기.mjs:962` (`묻기`) | `claude-opus-5-5` | `192줄` `보낸곳종류` `L0` 도메인 규칙을 전 계정 공통 적용 + 미분류만 `L1`(`snap`) `중요/답장필요/일상` `choice`. |
| 6 | `tools/크레딧작업/팁적용안.js:204` (`tipJudge`) | `claude-opus-5-5` | URL 호스트·키워드 `L0` 분류 + `L1` `종류`/`시안|기록|기각` `choice` 판정(`시안` 채택 건만 워커 호출). |
| 7 | `tools/사이트방문/AI재기.js:141` (`회차재기`) | `opus-5-5` + `hydrogen` ×30 | 변동 없는 정적 문항 컷오프 및 경량 검색 API + `L0` 정규식 출현 판정으로 축소. |
| 8 | `tools/현지어대조.js:581` / `몽골어대조.js:90` | `carbon-high` + `hydrogen` | `L0` 금칙어·문자체계·길이·숫자 대조 후 `L1` 문법 적격 `score` 1차 필터 → 미달 줄만 System 2 교정. |
| 9 | `tools/뜻검사.js:83` & `나라판본뜻복구.js` | 편당 2~4개 LLM 동시 호출 | 객관식 보기 선택은 `L1`(`snap`) 단일 패스 `choice`로 대체(출력 토큰 0, 지연 ~0.2초). |
| 10 | `tools/lib/오디오청취관문.js:449` (`한판듣기`) | `gemini-4-neon-medium` | `L0` Rust+AVX2 `tools/media-gate-rs`(`voice-check`, `bg-noise`, `audio-rms`) 신호 임계값으로 일원화하고 LLM 귀 호출 기본 OFF. |
| 11 | `tools/노래검수.py:535` (`ear_gemini`) | Gemini API 중복 채점 | Scribe STT 전사 자모 일치율(`L0` `드라마판정.jamo` 동일 알고리즘)로 발음 점수를 결정론 산출하고 `ear_gemini` 제거. |
| 12 | `tools/대표노트채점.mjs:89, 310` | `opus-5-5` + `carbon-high` | `L0` `드라마판정.mjs` 확신(`sure: true`) 즉시 확정 → `sure: false` 경계만 `L1`(`snap` → 향후 `SYNK-Fluency-1`) 4분류 `choice`. |
| 13 | `tools/클로드예약/목록.json:283` (`contest-stall-watch`) | `claude-sonnet` (3시간 주기) | `L0` 순수 Node.js 상태 점검·재기동 스크립트(LLM 호출 0회)로 전면 교체. |
| 14 | `synk-beginner-collect`, `monday-trend-scan-2`, `daily-publish`, `daily-threads` | `claude-opus-5-5` (7.9만 파일 워크트리) | 앞단 도구가 만든 목록 정렬·`두채널편성.js --쓰기`·URL 확인뿐이므로 무(無)워크트리 `L0` 순수 Node 스크립트로 전환(`exit 124` 근절). |

### 2-3. `[REFACTOR FOR TIER-4 SEAM]` — 의존성 해체 및 기억·UI 경계 리팩터링

1. **회원 기억 3원화 → `SYNK CORTEX` 단일 성향·역량 뷰 통합:** 웹 `synk-account`(`member-understanding-data.mjs`)가 구 `atlas/member-understanding-contract.js` 대신 `packages/motif` 마이크로 패킷 스키마와 단일 동기화 원장을 읽도록 합치고, 구 루트 `atlas/`(37개 CJS 파일, `atlas-2.4.0`) 참조를 `packages/atlas`로 이관해 구 루트 `atlas/`를 퇴역시킨다.
2. **구 타운·구 3D 홈·보조 체험 8개 폴더 의존성 분리 후 퇴역 (`experiences/` 65~72번):**
   - `synk-town`(3,203파일): `tools/build-world-app-public.mjs:127, 153-170`, `packages/atlas/tools/map-sources.mjs:337`, `teacher-world/town-bridge.mjs` 참조를 현역 `campus-cafe`로 이관한 직후 보관소 이관·삭제.
   - `synk-world-home`(417파일): `build-world-app-public.mjs:194-215`가 복사하는 `three.{module,core}.js`를 `experiences/play-common/vendor/`로 옮긴 직후 삭제.
   - `genie` & `packages/genie`: 의존하는 형제 저장소 `SYNK-talk/tests/genie-ledger.test.mjs:4`의 참조 제거와 `/genie/` → `/shift/motif/` 리다이렉트 통합을 **먼저 `SYNK-talk` 원격 `master`에 병합해 원격 정본 참조 0건을 확정한 뒤**, 본 저장소에서 퇴역 커밋을 실행한다.
   - `beginner-games`, `learning-hub`, `daily-fortune`, `relationship-care`, `member-signal`: `synk-legacy-redirects`로 안내 이관 후 정리.
3. **좀비 웹 수집기 하드 TTL 차단 (`tools/수요스캔/카본조사.js`, `tools/path자료/카본조사.js`, `릴스.js`):** 대기열 항목에 `max_retries = 2` 및 `TTL = 6시간` 하드 만료(초과 시 `expired_dead_letter` 종결)를 강제하고 `.tmp/*_보낸목록.jsonl` 내 11~12월 초 좀비 항목을 즉시 청소한다.
4. **구 `오리진` 무거운 단일 벤더 예약 껍데기 → `ORIGIN v3` 경량 자율 커널 흡수·교체 (`packages/origin-kernel`):**
   - **흡수 보존 자산:** `docs/오리진/본질.md`, `tools/오리진판.js`, `tools/lib/오리진선점.cjs`, `tools/lib/오리진RSI.js`, `tools/오리진수집연계.js`, `tools/오리진반응판정.js`, `docs/오리진/SHIFT_수집판정_설계.md`(신호·병목·기회 3원장).
   - **교체·숙청 대상:** 매 회차 7.9만 파일 전체를 새로 풀어 18~65분을 허비하고 Claude 주간 한도 100% 시 2초 만에 중단되던 단일 벤더 풀 체크아웃 예약 래퍼(`origin-plan`, `origin-chief`의 무거운 로컬 체크아웃 경로 및 중복 수동 마크다운 파서)를 **상시 데워 둔 4슬롯 증분 격리 풀(`Warm Worktree Pool`, 리셋 `< 5초`) + 멀티벤더 밸런서 + `c19` 원장 직결 `tools/오리진자율엔진.mjs` & `tools/기술흡수관문.mjs`**로 통합 교체한다(고객용 `desktop/`·공개 웹 번들과는 `tools/check-solio-isolation.mjs` 빌드 가드로 영구 물리 격리).

### 2-4. `[PURGE / DELETE]` — Phase 1 즉시 물리 삭제 vs Phase 2 선해체 직후 삭제

1. **Phase 1 즉시 물리 삭제 (`git rm` 스테이징 후 `살생부검증.mjs` 종료 `0` 및 후보 트리 해시 일치 확인 즉시 커밋):**
   - 기각·철수·고립 `experiences/` **16개 폴더**(~3,200+ 파일): `ai-market`, `ai-market-prep`, `lab-topik4`, `shift-lectures`, `shift-workbench`, `realtime-roleplay`, `atlas-lab`, `20260909`, `loom-living`, `dokkaebi-express`, `mascot-render-lab`, `namsan-launcher`, `namsan-unreal`, `namsan-unreal-art`, `namsan-urp`, `spaceship-coop`(회사 VM `synk-spaceship` 컨테이너 중지 선행).
   - 루트 오물 및 폐기 스크립트: 루트 `[object Object]/`, `tools/hermes-synk/**`(27파일 전체), 영구 OFF 수집기 7종(`tools/grok-contest-source.mjs`, `tools/gemini-contest-source.mjs`, `tools/공모지도동기화.cjs`, `tools/lib/공모지도-클로드.cjs`, `tools/수집/공모전동기화.js`, `tools/install-grok-contest-sync.ps1`, `tools/수요스캔/엑스.js`), 삭제된 스케줄러 구식 래퍼(`tools/크레딧작업/{알림고침.js, 알림해결.js, PATH유학자료확인.js, PULSE의뢰확인.js, install-task.ps1, run-hidden.py}`, `tools/lib/알림고침관문.js`, `tools/lib/몽골고르기관문.js`, `tools/텔레그램승인.js`, `tools/팁장부동기예약/*`), 참조 0건 고아(`tools/lib/확정대조.js`, `tools/lib/재질의금지.js`, `tools/번역점수/{cometkiwi.py, metricx.py}`, `tools/컷연결프레임.py`, `tools/classroom-media/operator-guide.js`, `tools/company-messenger/data/server-4197.pid`).
   - 8~9월 이후 죽은 `docs/_ops/*.jsonl` 11종(3.6MB: `검수기록`, `검수기각`, `게이트초`, `실행기록`, `심문기록`, `검수제안`, `모델정찰`, `밖의사실`, `밤일감`, `AI소개`, `엔진점수` — 비공개 보관함 백업 후 `git rm`) 및 `%LOCALAPPDATA%\synk\claude-sched\state.json` 좀비 `origin-build` 키·묵은 `preservedWorktrees` 청소.
2. **Phase 2 선(先) 참조·Edge Function 해체 완료 직후 삭제:**
   - `experiences/korean-study`(`takedown` 안내를 `synk-legacy-redirects`로 이관 직후 삭제) 및 `experiences/solo-backup`(`.github/workflows/wide-tests.yml` S135/S136 시험 제거와 같은 커밋 삭제) — 합계 `experiences/` **18개 폴더 숙청**.
   - `Code.js:75-91` 오프라인 학원 빈 트리거 14개(Apps Script 라이브 트리거 0건 확인 후 삭제) 및 `엔진_synkbrief.js:28-124, 174-309` 영구 OFF 시트·웹훅 250줄(`synkbrief정기점검`만 보존).
   - **Supabase 은퇴 테이블 7종 무손실 드롭 (`c19` 무접촉 → Edge 해체 → 7일 권한 선박탈 Scream-Test & 통계 교차 관측 → `c20` 인트랜잭션 아카이브 후 `DROP`):** 기드롭 완료 10개(`radio.*`, `sunday_bundles`, `generation_*`)는 제외한다. `c19`에서는 현존 은퇴 테이블 7종(`engine.synk_fortune_state`, 구 타운 5종 `synk_modern_town_*`·`synk_academy_town*`, `ops.synkbrief_drive_sync_state`)을 건드리지 않고, W3~W4에 참조 Edge Function·뷰 해체·배포 직후 **점검 사이 일시적 `track_counts = off` 우회까지 원천 배제하기 위해 관측 시작(`T_start`) 시 대상 7종 테이블의 모든 앱·Edge·워커 역할 권한을 먼저 박탈(`REVOKE ALL`, Soft-Quarantine)한 상태로 최소 168시간(7일) 동안 ① 프로덕션 Edge·크론·DB 권한 오류(`42501 permission denied`) 0건, ② `pg_stat_statements` 내 해당 테이블 식별자 쿼리 실행 0건, ③ `track_counts = 'on'` 및 `stats_reset <= T_start` 하 `pg_stat_user_tables` 읽기·쓰기 카운터 증가분 0건**과 외부 FK·`pg_views`·`pg_matviews`·`cron.job`·`pg_proc.prosrc` 참조 0건을 확인한 뒤, `c20` 마이그레이션 트랜잭션 내부에서 **`LOCK TABLE ... IN ACCESS EXCLUSIVE MODE` 획득 → 동일 트랜잭션 내 `ops.retired_table_archives` JSONB 스냅샷 적재 → `DROP TABLE`** 순서로 제거한다.

---

## 3. [데이터 척추 재설계] 정본 원장 매핑 및 `SYNK-talk` `c19` PostgreSQL DDL

### 3-1. 현행 파편화 원장 → `SYNK CORTEX` 6대 정본 원장(+추출 배치·귀속·묘비) 매핑

| 신규 정본 테이블 (`engine.*`) | 흡수·연결되는 현행 테이블 및 로컬 원장 | 핵심 역할 및 고유 엔진 학습 기여 |
|---|---|---|
| **`engine.synk_engine_models`**<br>(+`training_batches`, `contributors`) | 신규 고유 엔진 버전·학습 배치 스테이징·계보 원장 | 아티팩트 해시 불변, `TRAINING→SHADOW→CANARY→ACTIVE_PRIMARY` 순차 전이, 카나리 실트래픽(`N>=200`)·SNIPS 신뢰하한 검증, 추출~등록 중 탈퇴 포착 및 `retrain_due_at` 하드 만료 강등. |
| **`engine.synk_decision_traces`**<br>(+`synk_anon_session_claims`, 묘비 2종) | `synk_learning_events`, `ai_usage_requests`, `motif` `egressBrief`, `판단모델.js` | 전사 상태(`state_snapshot`), 적격 반사실 후보(`candidate_actions`), 양수 주변 확률(`propensity_score`), `DEFERRABLE` 계보 일치 및 익명 전용 적재 RPC 마스터 원장. |
| **`engine.synk_micro_signals`** | `packages/atlas` 로컬 `latencies`, `drama` `firstTakeSeconds`, `tutor_turns`, `path-app` | `speech_onset_latency_ms`, 고정 스키마 멱등 지연 힌트(`hint_events`), 서버 전용 `self_verified_evidence`, 양방향 보상 감액 트리거 포집. |
| **`engine.synk_human_diffs`** | `고르심기록.jsonl`, `탈락컷보관`, `맞대결심사`, `관문본보기`, `회고뽑기`, `워커검수루프` | `ai_draft_payload` vs `human_final_payload` + `rejected_alternatives` + `verified_by_test` + 자체 `privacy_scrub_status`·7일 유예 → `SYNK-Taste-1`·`SYNK-Guard-1` 정답원. |
| **`engine.synk_delayed_rewards`** | `드라마시범집계`(D+3 전이), `게시성과.jsonl`(72h), `오리진반응판정`(D+14), `record_motif_outcome` | 양수 성취 원항(`base_unhinted_score >= 0`) 및 벌점 항(`penalty_score >= 0`) 분리로 모든 도착 순서에서 단조 감소·정본 수식 100% 일치(`tier4_system_worker` 전용 적재). |
| **`engine.synk_distillation_registry`** | 신규 태스크별 자동 승격·증류 통제소 | `task_signature`·`expected_engine_family`별 골든 표본(`>=200`), Shadow 일치율(`>=97%`), 컴파일 코드 경로 및 활성 고유 모델 외래키 관리. |
| **`engine.synk_frontier_assimilations`**<br>(+`frontier_canary_observations`, `owner_briefing_dispatches`) | `참고카드`, `팁적용안.js`, `수집서버` 기술 돌파 신호 + 신규 6축 벤치마크·통합 브리핑 원장 | 최신 외부 기술 × 우리 증명 방법 결합 후보의 **현행 챔피언 대비 서버 직접 6축 조화점수·번들 다이제스트(`approval_bundle_sha256`) 검증**, 법인 소유자(`synk_corporate_sovereign_owner`) 서명 승인, 전 범위 실관측 카나리(`N>=100`, 연속 5실패 차단) 승격 및 직전 챔피언 원자 롤백(`tier4_origin_autonomy` 전용 RPC). |
| **`engine.synk_autonomy_cycles`** | `오리진판.js` 카드 상태, `오리진RSI.js`, `오리진반응판정.js` D+14 실측 | 전 부서 업그레이드 및 시스템 자가 최적화 사이클의 **작업이해도 프리플라이트(`>= 0.85`)·전 상태 화이트리스트**, 불변 `started_unmanned` KST 일일 무인 빌드 캡(`전체 <= 5`, `자체최적화 <= 1`), 전사 통합 일일 브리핑 3건 캡(`tier4_origin_autonomy` 전용 RPC, 고객 원문 무접근 격리). |

### 3-2. 즉시 검증 가능한 `SYNK-talk` 호환 PostgreSQL DDL (`20261210120000_synk_tier4_ledgers_c19.sql`)

```sql
-- SYNK CORTEX & Tier-4 Canonical 6 Ledgers + Tx-Bound Owner + Anon Ingest RPCs + Classroom Exoskeleton Brief RPC.
-- Predecessor: 20261209010000_solio_community_diag_credit_c18.sql. No client SQL access (RLS + REVOKE ALL).
begin;
do $migration$
declare
  base_version constant text := '20261209010000';
  base_checksum constant text := '804e287ebea16efbbd2887db0d2b9a59ac2de240c0653e47f8496b7bfd4f3cf9';
  migration_version constant text := '20261210120000';
  migration_name constant text := '20261210120000_synk_tier4_ledgers_c19.sql';
  -- 파일 확정 시 SYNK-talk/tools/마이그레이션_합본.js 규약(두 슬롯 0 치환 후 UTF-8 SHA-256) 해시를 기입한다.
  expected_checksum constant text := '0000000000000000000000000000000000000000000000000000000000000000'; -- migration-checksum
  prior record;
begin
  if to_regclass('engine.schema_migrations') is null then
    raise exception 'Tier-4 ledgers: engine.schema_migrations missing';
  end if;

  select name, checksum into prior from engine.schema_migrations where version = migration_version;
  if found then
    if prior.name is distinct from migration_name or prior.checksum is distinct from expected_checksum then
      raise exception 'Tier-4 ledgers: migration checksum mismatch';
    end if;
    return;
  end if;

  if not exists (
    select 1 from engine.schema_migrations
     where version = base_version and name = '20261209010000_solio_community_diag_credit_c18.sql' and checksum = base_checksum
  ) or to_regclass('engine.synk_accounts') is null
    or to_regclass('engine.synk_auth_links') is null
    or to_regclass('engine.synk_sessions') is null
    or to_regclass('engine.staff') is null
    or to_regclass('engine.staff_classes') is null
    or to_regclass('engine.staff_access_log') is null
    or to_regclass('engine.classes') is null
    or to_regclass('engine.learners') is null
    or to_regclass('engine.synk_classroom_sharing') is null then
    raise exception 'Tier-4 ledgers: required c7..c18 predecessor tables missing';
  end if;

  -- 0. 비밀 솔트(NULL Fail-Closed · 게이트웨이 키 14일 유예 회전) · 법인 소유자 싱글톤 · 연령/동의 정본(유효 조합 CHECK + FOR SHARE) · XID 바인딩 서명
  create table engine.synk_internal_lineage_salts (
    purpose text primary key check (
      purpose in ('model_contributor_salt', 'tier4_context_hmac_salt', 'tier4_auth_gateway_key')
      or purpose ~ '^tier4_auth_gateway_prev_key:[0-9a-f]{16}$'
    ),
    salt_bytes bytea not null check (octet_length(salt_bytes) = 32),
    expires_at timestamptz,
    created_at timestamptz not null default clock_timestamp()
  );
  insert into engine.synk_internal_lineage_salts(purpose, salt_bytes) values
    ('model_contributor_salt', sha256(convert_to(gen_random_uuid()::text || ':' || gen_random_uuid()::text || ':' || clock_timestamp()::text, 'UTF8'))),
    ('tier4_context_hmac_salt', sha256(convert_to(gen_random_uuid()::text || ':ctx:' || gen_random_uuid()::text || ':' || clock_timestamp()::text, 'UTF8'))),
    ('tier4_auth_gateway_key', sha256(convert_to(gen_random_uuid()::text || ':gw:' || gen_random_uuid()::text || ':' || clock_timestamp()::text, 'UTF8')));

  -- 솔트 누락/NULL 시 NULL 비교 우회가 절대 일어나지 않도록 STRICT 조회 + 길이 단언 강제
  create function engine._require_lineage_salt(p_purpose text) returns bytea
  language plpgsql stable security definer set search_path = '' as $req_salt$
  declare s bytea;
  begin
    select salt_bytes into s from engine.synk_internal_lineage_salts
     where purpose = p_purpose and (expires_at is null or expires_at > clock_timestamp());
    if not found or s is null or octet_length(s) <> 32 then
      raise exception 'MISSING_OR_EXPIRED_LINEAGE_SALT:%', coalesce(p_purpose, 'NULL');
    end if;
    return s;
  end
  $req_salt$;

  -- 마이그레이션 소유자 전용: 정상 회전마다 이전 키들을 키 지문별 행으로 각각 14일간 다중 보존(연속 회전 시 스풀 유실 0%)하고 침해 폐기 시 일괄 즉시 파기
  create function engine.provision_tier4_auth_gateway_key(p_shared_key bytea, p_revoke_previous_immediately boolean default false) returns void
  language plpgsql security definer set search_path = '' as $prov_gw$
  declare
    prev_k bytea;
    prev_purpose text;
  begin
    if p_shared_key is null or octet_length(p_shared_key) <> 32 then
      raise exception 'INVALID_GATEWAY_SHARED_KEY_LENGTH';
    end if;
    delete from engine.synk_internal_lineage_salts
     where purpose like 'tier4_auth_gateway_prev_key:%' and expires_at <= clock_timestamp();
    if coalesce(p_revoke_previous_immediately, false) then
      delete from engine.synk_internal_lineage_salts where purpose like 'tier4_auth_gateway_prev_key:%';
    else
      select salt_bytes into prev_k from engine.synk_internal_lineage_salts where purpose = 'tier4_auth_gateway_key';
      if found and prev_k is not null and prev_k <> p_shared_key then
        prev_purpose := 'tier4_auth_gateway_prev_key:' || substr(encode(sha256(prev_k), 'hex'), 1, 16);
        insert into engine.synk_internal_lineage_salts(purpose, salt_bytes, expires_at, created_at)
        values (prev_purpose, prev_k, clock_timestamp() + interval '14 days', clock_timestamp())
        on conflict (purpose) do update
           set expires_at = greatest(engine.synk_internal_lineage_salts.expires_at, excluded.expires_at);
      end if;
    end if;
    insert into engine.synk_internal_lineage_salts(purpose, salt_bytes, expires_at, created_at)
    values ('tier4_auth_gateway_key', p_shared_key, null, clock_timestamp())
    on conflict (purpose) do update set salt_bytes = excluded.salt_bytes, expires_at = null, created_at = clock_timestamp();
  end
  $prov_gw$;

  -- 유호님(법인 단독 소유자) 승인 바인딩용 싱글톤 정본 테이블 (다른 director 직원의 성역·유료 계약 대리 승인 원천 차단)
  create table engine.synk_corporate_sovereign_owner (
    singleton_key boolean primary key default true check (singleton_key = true),
    owner_synk_user_id uuid not null references engine.synk_accounts(synk_user_id),
    updated_at timestamptz not null default clock_timestamp()
  );

  create function engine.provision_corporate_sovereign_owner(p_owner_synk_user_id uuid) returns void
  language plpgsql security definer set search_path = '' as $prov_owner$
  begin
    if p_owner_synk_user_id is null then raise exception 'NULL_CORPORATE_OWNER_ID'; end if;
    insert into engine.synk_corporate_sovereign_owner(singleton_key, owner_synk_user_id, updated_at)
    values (true, p_owner_synk_user_id, clock_timestamp())
    on conflict (singleton_key) do update set owner_synk_user_id = excluded.owner_synk_user_id, updated_at = clock_timestamp();
  end
  $prov_owner$;

  create table engine.synk_tier4_age_consents (
    synk_user_id uuid primary key references engine.synk_accounts(synk_user_id) on delete cascade,
    age_consent_status text not null
      check (age_consent_status in ('adult_verified', 'guardian_consented', 'under_14_unconsented')),
    verified_source text not null
      check (verified_source in ('SELF_ADULT_ATTESTATION', 'GUARDIAN_VERIFIED_CONSENT', 'IDENTITY_PROVIDER_KYC', 'STAFF_VERIFIED', 'UNCONSENTED_MINOR_REPORT')),
    last_system_event_seq bigint not null default 0 check (last_system_event_seq >= 0),
    min_valid_system_seq bigint not null default 0 check (min_valid_system_seq >= 0),
    user_declaration_count bigint not null default 0 check (user_declaration_count >= 0),
    updated_at timestamptz not null default clock_timestamp(),
    constraint synk_age_status_source_match_c19 check (
      (age_consent_status = 'under_14_unconsented' and verified_source in ('UNCONSENTED_MINOR_REPORT', 'STAFF_VERIFIED', 'IDENTITY_PROVIDER_KYC'))
      or (age_consent_status = 'guardian_consented' and verified_source in ('GUARDIAN_VERIFIED_CONSENT', 'STAFF_VERIFIED'))
      or (age_consent_status = 'adult_verified' and verified_source in ('SELF_ADULT_ATTESTATION', 'IDENTITY_PROVIDER_KYC', 'STAFF_VERIFIED'))
    )
  );

  -- 실제 증빙 출처가 명시된 계정만 이관(출처 없는 adult_verified·guardian_consented 및 시퀀스 없는 시스템 동의는 보류; 미동의 아동은 전환 기준 시퀀스 박제로 과거 동의 웹훅 역전 원천 차단)
  insert into engine.synk_tier4_age_consents(synk_user_id, age_consent_status, verified_source, last_system_event_seq, min_valid_system_seq)
  select synk_user_id,
         profile->>'age_consent_status',
         case
           when profile->>'age_consent_status' = 'under_14_unconsented' then
             case when (profile->>'age_verified_source') in ('UNCONSENTED_MINOR_REPORT', 'STAFF_VERIFIED', 'IDENTITY_PROVIDER_KYC')
                  then profile->>'age_verified_source' else 'UNCONSENTED_MINOR_REPORT' end
           else profile->>'age_verified_source'
         end,
         case when coalesce(profile->>'age_last_event_seq', '') ~ '^[0-9]+$' then (profile->>'age_last_event_seq')::bigint else 0 end,
         case
           when coalesce(profile->>'age_last_event_seq', '') ~ '^[1-9][0-9]*$' then (profile->>'age_last_event_seq')::bigint
           else (extract(epoch from clock_timestamp()) * 1000)::bigint
         end
    from engine.synk_accounts
   where status <> 'deleted'
     and (
       profile->>'age_consent_status' = 'under_14_unconsented'
       or (
         profile->>'age_consent_status' = 'guardian_consented'
         and (profile->>'age_verified_source') in ('GUARDIAN_VERIFIED_CONSENT', 'STAFF_VERIFIED')
         and coalesce(profile->>'age_last_event_seq', '') ~ '^[1-9][0-9]*$'
       )
       or (
         profile->>'age_consent_status' = 'adult_verified'
         and (
           (profile->>'age_verified_source') = 'SELF_ADULT_ATTESTATION'
           or ((profile->>'age_verified_source') in ('IDENTITY_PROVIDER_KYC', 'STAFF_VERIFIED') and coalesce(profile->>'age_last_event_seq', '') ~ '^[1-9][0-9]*$')
         )
       )
     )
  on conflict (synk_user_id) do nothing;

  create function engine._is_tier4_age_eligible(p_synk_user_id uuid) returns boolean
  language sql volatile security definer set search_path = '' as $age_ok$
    select p_synk_user_id is not null and exists (
      select 1 from engine.synk_tier4_age_consents
       where synk_user_id = p_synk_user_id
         and age_consent_status in ('adult_verified', 'guardian_consented')
    );
  $age_ok$;

  -- FOR SHARE 잠금으로 비키 열(age_consent_status) 철회 UPDATE와 물리적으로 직렬화하여 철회 중 학습 기여자 등록 경합을 원천 차단
  create function engine._assert_tier4_age_gate(p_synk_user_id uuid) returns void
  language plpgsql volatile security definer set search_path = '' as $age_gate$
  declare st text;
  begin
    if p_synk_user_id is null then raise exception 'AGE_CONSENT_UNVERIFIED_DEFERRED'; end if;
    select age_consent_status into st from engine.synk_tier4_age_consents where synk_user_id = p_synk_user_id for share;
    if not found then raise exception 'AGE_CONSENT_UNVERIFIED_DEFERRED'; end if;
    if st = 'under_14_unconsented' then raise exception 'UNDER_14_UNCONSENTED_BLOCKED'; end if;
  end
  $age_gate$;

  -- 실시간 요청(300초 창 · 현행 키 · 미철회 세션)과 오프라인 스풀(14일 창 · 회전 유예 키 허용 · 발급 시점 유효 세션 검증) 도메인 분리 검증
  create function engine._verify_tier4_auth_proof(
    p_domain_binding text,
    p_synk_user_id uuid,
    p_auth_user_id uuid,
    p_auth_session_id uuid,
    p_iat bigint,
    p_proof_issued_at bigint,
    p_request_auth_proof bytea
  ) returns void language plpgsql security definer set search_path = '' as $auth_prf$
  declare
    gw_key bytea := engine._require_lineage_salt('tier4_auth_gateway_key');
    matched_prev boolean := false;
    payload_bytes bytea;
    is_spool boolean := (p_domain_binding like 'spool_trace:%');
    now_epoch bigint := extract(epoch from clock_timestamp())::bigint;
  begin
    if p_domain_binding is null or p_synk_user_id is null or p_auth_user_id is null
       or p_auth_session_id is null or p_iat is null or p_proof_issued_at is null
       or p_request_auth_proof is null or octet_length(p_request_auth_proof) <> 32 then
      raise exception 'NULL_TIER4_USER_CONTEXT';
    end if;
    if (p_domain_binding = 'live_req' or p_domain_binding like 'owner_autonomy_approve:%') then
      if p_proof_issued_at < now_epoch - 300 or p_proof_issued_at > now_epoch + 60
         or p_iat > now_epoch + 60 or p_proof_issued_at + 60 < p_iat then
        raise exception 'EXPIRED_OR_FUTURE_LIVE_AUTH_PROOF';
      end if;
    elsif is_spool then
      -- 오프라인 스풀 최대 수명(14일 = 1,209,600초) 초과 및 미래 발급 시각(> now_epoch) 엄격 거부, Auth-GW 간 60초 시계 오차 허용
      if p_proof_issued_at < now_epoch - 1209600 or p_proof_issued_at > now_epoch
         or p_iat > now_epoch + 60 or p_proof_issued_at + 60 < p_iat then
        raise exception 'EXPIRED_OR_FUTURE_SPOOL_AUTH_PROOF';
      end if;
    else
      raise exception 'UNKNOWN_AUTH_PROOF_DOMAIN';
    end if;

    payload_bytes := convert_to(':' || p_domain_binding || ':' || p_synk_user_id::text || ':' || p_auth_user_id::text || ':' || p_auth_session_id::text || ':' || p_iat::text || ':' || p_proof_issued_at::text, 'UTF8');
    if p_request_auth_proof <> sha256(gw_key || payload_bytes) then
      if is_spool then
        select exists (
          select 1 from engine.synk_internal_lineage_salts
           where purpose like 'tier4_auth_gateway_prev_key:%'
             and expires_at > clock_timestamp()
             and sha256(salt_bytes || payload_bytes) = p_request_auth_proof
        ) into matched_prev;
      end if;
      if not matched_prev then
        raise exception 'INVALID_REQUEST_AUTH_PROOF';
      end if;
    end if;

    -- c16 스키마 정본: ss.issued_at은 bigint, ss.revoked_at은 timestamptz(소수 초 보존 엄격 선행 비교)
    if not engine.synk_identity_allowed(p_auth_user_id, p_iat)
       or not exists (
         select 1
           from engine.synk_auth_links al
           join engine.synk_accounts sa on sa.synk_user_id = al.synk_user_id
           join engine.synk_sessions ss on ss.synk_user_id = sa.synk_user_id
          where al.auth_user_id = p_auth_user_id
            and al.synk_user_id = p_synk_user_id
            and sa.status = 'active'
            and ss.auth_session_id = p_auth_session_id
            and ss.issued_at <= p_iat
            and (
              (not is_spool and ss.revoked_at is null)
              or (is_spool and (ss.revoked_at is null or p_proof_issued_at::numeric < extract(epoch from ss.revoked_at)))
            )
       ) then
      raise exception 'UNVERIFIED_TIER4_AUTH_SUBJECT';
    end if;
  end
  $auth_prf$;

  -- 타임존·DateStyle 변경에 불변인 마이크로초 epoch 기반 쓰기 전용 XID 스탬프 및 READ ONLY 조회 호환 소유자 스탬프
  create function engine._tier4_write_tx_stamp() returns text
  language sql volatile security definer set search_path = '' as $tx_w_stamp$
    select pg_current_xact_id()::text || ':' || (extract(epoch from transaction_timestamp()) * 1000000)::bigint::text || ':' || pg_backend_pid()::text;
  $tx_w_stamp$;

  create function engine._tier4_owner_tx_stamp(p_assign_if_rw boolean) returns text
  language plpgsql volatile security definer set search_path = '' as $tx_o_stamp$
  declare
    is_ro boolean := (current_setting('transaction_read_only') = 'on');
    xid_part text;
  begin
    if is_ro then
      xid_part := coalesce(pg_current_xact_id_if_assigned()::text, 'ro');
    elsif p_assign_if_rw then
      xid_part := pg_current_xact_id()::text;
    else
      xid_part := pg_current_xact_id_if_assigned()::text;
    end if;
    if xid_part is null then
      return null;
    end if;
    return xid_part || ':' || (extract(epoch from transaction_timestamp()) * 1000000)::bigint::text || ':' || pg_backend_pid()::text;
  end
  $tx_o_stamp$;

  create function engine.set_tier4_user_context(
    p_synk_user_id uuid,
    p_auth_user_id uuid,
    p_auth_session_id uuid,
    p_iat bigint,
    p_proof_issued_at bigint,
    p_request_auth_proof bytea
  ) returns void language plpgsql security definer set search_path = '' as $ctx_set$
  declare
    s bytea := engine._require_lineage_salt('tier4_context_hmac_salt');
    tx_stamp text;
    sig text;
  begin
    perform engine._verify_tier4_auth_proof('live_req', p_synk_user_id, p_auth_user_id, p_auth_session_id, p_iat, p_proof_issued_at, p_request_auth_proof);
    tx_stamp := engine._tier4_owner_tx_stamp(true);
    sig := encode(sha256(s || convert_to(':owner:' || p_synk_user_id::text || ':' || tx_stamp, 'UTF8')), 'hex');
    perform set_config('tier4.owner', p_synk_user_id::text, true);
    perform set_config('tier4.owner_tx_stamp', tx_stamp, true);
    perform set_config('tier4.owner_sig', sig, true);
  end
  $ctx_set$;

  -- READ ONLY 트랜잭션(25006 오류 0%)과 쓰기 트랜잭션 모두 지원하면서 Simple Query 후속 트랜잭션 재사용을 100% 차단
  create function engine.current_tier4_owner() returns uuid
  language plpgsql stable security definer set search_path = '' as $ctx_get$
  declare
    raw_owner text := nullif(current_setting('tier4.owner', true), '');
    raw_stamp text := nullif(current_setting('tier4.owner_tx_stamp', true), '');
    raw_sig text := nullif(current_setting('tier4.owner_sig', true), '');
    is_ro boolean := (current_setting('transaction_read_only') = 'on');
    cur_xid xid8 := pg_current_xact_id_if_assigned();
    xid_part text;
    expected_stamp text;
    s bytea;
  begin
    xid_part := case when cur_xid is not null then cur_xid::text when is_ro then 'ro' else null end;
    if xid_part is null or raw_owner is null or raw_stamp is null or raw_sig is null
       or raw_owner !~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' then
      return null;
    end if;
    expected_stamp := xid_part || ':' || (extract(epoch from transaction_timestamp()) * 1000000)::bigint::text || ':' || pg_backend_pid()::text;
    if raw_stamp <> expected_stamp then
      return null;
    end if;
    s := engine._require_lineage_salt('tier4_context_hmac_salt');
    if raw_sig <> encode(sha256(s || convert_to(':owner:' || (raw_owner::uuid)::text || ':' || expected_stamp, 'UTF8')), 'hex') then
      return null;
    end if;
    return raw_owner::uuid;
  end
  $ctx_get$;

  -- current_tier4_owner() 선언 이후에 정의하여 check_function_bodies = on 전방 참조 오류를 원천 제거
  create function engine.is_current_owner_age_eligible() returns boolean
  language sql volatile security definer set search_path = '' as $owner_age_ok$
    select engine._is_tier4_age_eligible(engine.current_tier4_owner());
  $owner_age_ok$;

  -- 1. 학습 배치 스테이징 · 기여자 계보 해시 · 고유 엔진 수명주기 레지스트리
  create function engine.compute_contributor_user_hash(p_synk_user_id uuid) returns bytea
  language plpgsql stable security definer set search_path = '' as $uhash$
  declare s bytea;
  begin
    if p_synk_user_id is null then raise exception 'NULL_CONTRIBUTOR_USER'; end if;
    s := engine._require_lineage_salt('model_contributor_salt');
    return sha256(s || convert_to(':' || p_synk_user_id::text, 'UTF8'));
  end
  $uhash$;

  -- 추출 시점에 즉시 등록하여 추출~학습 완료(최대 24h) 사이 발생하는 탈퇴까지 100% 포착
  create table engine.synk_engine_training_batches (
    batch_id text primary key check (batch_id ~ '^batch-[a-z0-9-]{6,64}$'),
    engine_family text not null check (engine_family in ('SYNK_TASTE', 'SYNK_FLUENCY', 'SYNK_MOTIF_POLICY', 'SYNK_GUARD')),
    has_deleted_contributor boolean not null default false,
    first_deleted_at timestamptz,
    created_at timestamptz not null default clock_timestamp(),
    constraint synk_training_batch_deleted_ts_c19 check (has_deleted_contributor = (first_deleted_at is not null))
  );

  create table engine.synk_engine_batch_contributors (
    batch_id text not null references engine.synk_engine_training_batches(batch_id) on delete cascade,
    user_hmac bytea not null check (octet_length(user_hmac) = 32),
    recorded_at timestamptz not null default clock_timestamp(),
    primary key (batch_id, user_hmac)
  );
  create index synk_engine_batch_contributors_hmac on engine.synk_engine_batch_contributors(user_hmac);

  create table engine.synk_engine_models (
    model_id text primary key check (model_id ~ '^synk-(taste|fluency|motif-policy|guard)-[0-9]+(\.[0-9]+){1,2}-[a-z0-9]{4,16}$'),
    training_batch_id text not null references engine.synk_engine_training_batches(batch_id),
    engine_family text not null check (engine_family in ('SYNK_TASTE', 'SYNK_FLUENCY', 'SYNK_MOTIF_POLICY', 'SYNK_GUARD')),
    backbone_kind text not null check (backbone_kind in ('DETERMINISTIC_RULE', 'ONNX_CLASSIFIER', 'LORA_ADAPTER', 'SMALL_LM_4B_MAX')),
    artifact_uri text not null check (length(artifact_uri) between 8 and 512),
    artifact_sha256 text not null check (artifact_sha256 ~ '^[a-f0-9]{64}$'),
    golden_set_sha256 text not null check (golden_set_sha256 ~ '^[a-f0-9]{64}$'),
    train_sample_count integer not null check (train_sample_count >= 0),
    golden_sample_count integer not null check (golden_sample_count >= 0),
    eval_agreement_rate numeric(6,5) not null
      check (eval_agreement_rate <> 'NaN'::numeric and eval_agreement_rate >= 0 and eval_agreement_rate <= 1),
    eval_high_risk_total integer not null default 0 check (eval_high_risk_total >= 0),
    baseline_high_risk_fn_count integer not null default 0 check (baseline_high_risk_fn_count >= 0 and baseline_high_risk_fn_count <= eval_high_risk_total),
    challenger_high_risk_fn_count integer not null default 0 check (challenger_high_risk_fn_count >= 0 and challenger_high_risk_fn_count <= eval_high_risk_total),
    baseline_high_risk_fn_rate numeric(6,5) not null
      check (baseline_high_risk_fn_rate <> 'NaN'::numeric and baseline_high_risk_fn_rate >= 0 and baseline_high_risk_fn_rate <= 1),
    high_risk_fn_rate numeric(6,5) not null
      check (high_risk_fn_rate <> 'NaN'::numeric and high_risk_fn_rate >= 0 and high_risk_fn_rate <= 1),
    ece_score numeric(6,5) not null
      check (ece_score <> 'NaN'::numeric and ece_score >= 0 and ece_score <= 1),
    p95_latency_ms integer not null check (p95_latency_ms >= 0 and p95_latency_ms <= 60000),
    privacy_audit_passed boolean not null default false,
    ope_effective_sample_size integer check (ope_effective_sample_size is null or ope_effective_sample_size >= 0),
    ope_snips_lift numeric(8,5)
      check (ope_snips_lift is null or (ope_snips_lift <> 'NaN'::numeric and ope_snips_lift >= -10 and ope_snips_lift <= 10)),
    ope_snips_lower_ci numeric(8,5)
      check (ope_snips_lower_ci is null or (ope_snips_lower_ci <> 'NaN'::numeric and ope_snips_lower_ci >= -10 and ope_snips_lower_ci <= 10)),
    canary_started_at timestamptz,
    canary_draining_at timestamptz,
    canary_live_sample_count integer not null default 0 check (canary_live_sample_count >= 0),
    canary_error_rate numeric(6,5)
      check (canary_error_rate is null or (canary_error_rate <> 'NaN'::numeric and canary_error_rate >= 0 and canary_error_rate <= 1)),
    deployment_stage text not null default 'TRAINING'
      check (deployment_stage in ('TRAINING', 'SHADOW', 'CANARY', 'CANARY_DRAINING', 'ACTIVE_PRIMARY', 'ROLLED_BACK', 'RETIRED')),
    canary_traffic_pct smallint not null default 0 check (canary_traffic_pct between 0 and 100),
    retrain_due_at timestamptz,
    created_at timestamptz not null default clock_timestamp(),
    updated_at timestamptz not null default clock_timestamp(),
    constraint synk_engine_models_promotion_gate_c19 check (
      deployment_stage not in ('CANARY', 'CANARY_DRAINING', 'ACTIVE_PRIMARY')
      or (
        privacy_audit_passed = true
        and golden_sample_count >= 200
        and eval_agreement_rate >= 0.97000
        and eval_high_risk_total > 0
        and challenger_high_risk_fn_count <= baseline_high_risk_fn_count
        and (challenger_high_risk_fn_count * 100) <= (eval_high_risk_total * 2)
        and high_risk_fn_rate <= baseline_high_risk_fn_rate
        and high_risk_fn_rate <= 0.02000
        and ece_score <= 0.05000
        and p95_latency_ms <= 150
        and (
          engine_family not in ('SYNK_FLUENCY', 'SYNK_MOTIF_POLICY')
          or (
            ope_effective_sample_size is not null and ope_effective_sample_size >= 100
            and ope_snips_lift is not null and ope_snips_lift > 0
            and ope_snips_lower_ci is not null and ope_snips_lower_ci > 0
          )
        )
        and (
          deployment_stage <> 'ACTIVE_PRIMARY'
          or (canary_live_sample_count >= 200 and canary_error_rate is not null and canary_error_rate <= 0.02000)
        )
      )
    ),
    constraint synk_engine_models_canary_pct_c19 check (
      (deployment_stage = 'CANARY' and canary_traffic_pct between 1 and 50)
      or (deployment_stage = 'ACTIVE_PRIMARY' and canary_traffic_pct = 100)
      or (deployment_stage not in ('CANARY', 'ACTIVE_PRIMARY') and canary_traffic_pct = 0)
    )
  );
  create unique index synk_engine_models_one_primary_per_family
    on engine.synk_engine_models(engine_family) where deployment_stage = 'ACTIVE_PRIMARY';

  -- 원문·상태 복제 없이 원래 주체(회원·익명·내부)의 소유권·동의·탈퇴 CASCADE를 그대로 보존하는 비원문 카나리 실관측 메트릭 원장
  create table engine.synk_sovereign_canary_observations (
    model_id text not null references engine.synk_engine_models(model_id) on delete cascade,
    trace_id uuid not null,
    canary_started_at timestamptz not null,
    is_error boolean not null,
    latency_ms integer not null default 0 check (latency_ms >= 0 and latency_ms <= 3600000),
    observed_at timestamptz not null default clock_timestamp(),
    primary key (model_id, trace_id)
  );

  -- 모델 자체 retrain_due_at 또는 학습 배치 탈퇴 기여자 발생 후 30일 경과 여부를 읽기 시점마다 실시간 판정
  create function engine._is_sovereign_model_expired(p_model_id text) returns boolean
  language sql stable security definer set search_path = '' as $m_exp$
    select exists (
      select 1
        from engine.synk_engine_models m
        join engine.synk_engine_training_batches b on b.batch_id = m.training_batch_id
       where m.model_id = p_model_id
         and (
           (m.retrain_due_at is not null and m.retrain_due_at <= clock_timestamp())
           or (b.has_deleted_contributor and (b.first_deleted_at is null or b.first_deleted_at + interval '30 days' <= clock_timestamp()))
         )
    );
  $m_exp$;

  -- 학습 배치 기여자 원자 등록 RPC (활성 · learning_enabled · 연령/보호자 동의 검증 계정만 FOR SHARE로 등록)
  create function engine.register_training_batch_contributor(p_batch_id text, p_synk_user_id uuid) returns void
  language plpgsql security definer set search_path = '' as $reg_contrib$
  declare acct engine.synk_accounts%rowtype;
  begin
    if current_setting('transaction_isolation') <> 'read committed' then
      raise exception 'TIER4_REQUIRES_READ_COMMITTED_ISOLATION';
    end if;
    select * into acct from engine.synk_accounts where synk_user_id = p_synk_user_id for share;
    if not found or acct.status <> 'active' or not acct.learning_enabled then
      raise exception 'INELIGIBLE_TRAINING_CONTRIBUTOR';
    end if;
    perform engine._assert_tier4_age_gate(p_synk_user_id);
    insert into engine.synk_engine_batch_contributors(batch_id, user_hmac)
    values (p_batch_id, engine.compute_contributor_user_hash(p_synk_user_id))
    on conflict (batch_id, user_hmac) do nothing;
  end
  $reg_contrib$;

  -- 오프라인 지연 스풀(최대 14일 수명) 대비 60일 보존 자기증명(Self-Certifying: 'anon_' || sha256(secret)[1..32]) 귀속 매핑 및 삭제 묘비
  create table engine.synk_anon_session_claims (
    anonymous_session_id text primary key check (anonymous_session_id ~ '^anon_[a-f0-9]{32}$'),
    anon_claim_hash bytea not null check (octet_length(anon_claim_hash) = 32),
    synk_user_id uuid not null references engine.synk_accounts(synk_user_id) on delete cascade,
    claimed_at timestamptz not null default clock_timestamp()
  );
  create table engine.synk_deleted_trace_tombstones (
    trace_id uuid primary key,
    deleted_at timestamptz not null default clock_timestamp()
  );
  create table engine.synk_deleted_anon_claims (
    anonymous_session_id text primary key check (anonymous_session_id ~ '^anon_[a-f0-9]{32}$'),
    anon_claim_hash bytea not null check (octet_length(anon_claim_hash) = 32),
    deleted_at timestamptz not null default clock_timestamp()
  );

  -- 2. 전사 상태-판단-반사실 라우팅 마스터 원장 (SSOT) & 확률적 탐색 후보 서포트(p >= 0.05, 합 1, 선택 포함) 무결성 검증기
  create function engine._validate_exploration_candidates(
    p_is_exploration boolean,
    p_propensity_score numeric,
    p_candidate_actions jsonb,
    p_chosen_action jsonb
  ) returns boolean language plpgsql immutable set search_path = '' as $val_cand$
  declare
    v_chosen_id text;
    v_cnt integer;
    v_distinct_ids integer;
    v_sum numeric := 0;
    v_matched_prop numeric := null;
    elem jsonb;
    aid text;
    pr numeric;
  begin
    if not coalesce(p_is_exploration, false) and p_propensity_score = 1.000000 then
      return true;
    end if;
    if p_candidate_actions is null or jsonb_typeof(p_candidate_actions) <> 'array'
       or p_chosen_action is null or jsonb_typeof(p_chosen_action) <> 'object' then
      return false;
    end if;
    v_cnt := jsonb_array_length(p_candidate_actions);
    v_chosen_id := p_chosen_action->>'action_id';
    if v_cnt < 2 or v_cnt > 16 or v_chosen_id is null or v_chosen_id = '' or v_chosen_id <> btrim(v_chosen_id) then
      return false;
    end if;
    for elem in select value from jsonb_array_elements(p_candidate_actions) loop
      if jsonb_typeof(elem) <> 'object' then return false; end if;
      aid := elem->>'action_id';
      if aid is null or aid = '' or aid <> btrim(aid)
         or not (elem ? 'propensity') or jsonb_typeof(elem->'propensity') <> 'number' then
        return false;
      end if;
      pr := (elem->>'propensity')::numeric;
      if pr = 'NaN'::numeric or pr < 0.050000 or pr > 1.000000 then
        return false;
      end if;
      v_sum := v_sum + pr;
      if aid = v_chosen_id then
        v_matched_prop := pr;
      end if;
    end loop;
    select count(distinct (value->>'action_id')) into v_distinct_ids from jsonb_array_elements(p_candidate_actions);
    if v_distinct_ids <> v_cnt or v_matched_prop is null
       or abs(v_sum - 1.000000) > 0.001000
       or abs(round(v_matched_prop, 6) - round(p_propensity_score, 6)) > 0.000005 then
      return false;
    end if;
    return true;
  end
  $val_cand$;

  create table engine.synk_decision_traces (
    trace_id uuid primary key default gen_random_uuid(),
    parent_trace_id uuid references engine.synk_decision_traces(trace_id) on delete set null deferrable initially immediate,
    synk_user_id uuid references engine.synk_accounts(synk_user_id) on delete cascade,
    anonymous_session_id text check (anonymous_session_id is null or anonymous_session_id ~ '^anon_[a-f0-9]{32}$'),
    anon_claim_hash bytea check (anon_claim_hash is null or octet_length(anon_claim_hash) = 32),
    origin_anon_session_id text check (origin_anon_session_id is null or origin_anon_session_id ~ '^anon_[a-f0-9]{32}$'),
    origin_anon_claim_hash bytea check (origin_anon_claim_hash is null or octet_length(origin_anon_claim_hash) = 32),
    actor_scope text not null default 'USER_SESSION'
      check (actor_scope in ('USER_SESSION', 'ANON_SESSION', 'SYSTEM_INTERNAL')),
    business_unit text not null
      check (business_unit in ('SHIFT', 'ARTIST', 'CONTENTS', 'ACADEMY', 'LIFE', 'MARKETING', 'CORE_OPS')),
    engine_source text not null
      check (engine_source in ('CORTEX', 'ATLAS', 'MOTIF', 'SOLIO', 'GUARDRAIL', 'EXOSKELETON', 'ORIGIN_LOOP', 'TECH_ASSIMILATOR')),
    task_signature text not null check (task_signature ~ '^[a-z][a-z0-9_.-]{2,119}$'),
    state_snapshot jsonb not null default '{}'::jsonb
      check (jsonb_typeof(state_snapshot) = 'object' and octet_length(state_snapshot::text) <= 32768),
    candidate_actions jsonb not null default '[]'::jsonb
      check (jsonb_typeof(candidate_actions) = 'array' and octet_length(candidate_actions::text) <= 32768),
    chosen_action jsonb not null
      check (jsonb_typeof(chosen_action) = 'object' and octet_length(chosen_action::text) <= 16384),
    propensity_score numeric(7,6) not null default 1.000000
      check (propensity_score <> 'NaN'::numeric and propensity_score > 0 and propensity_score <= 1),
    is_exploration boolean not null default false,
    execution_layer text not null
      check (execution_layer in ('L0_CODE', 'L1_SOVEREIGN_MODEL', 'L1_EXTERNAL_DECISION', 'L2_SYSTEM2_LLM', 'L3_HUMAN')),
    model_provider_id text not null check (length(model_provider_id) between 1 and 120),
    sovereign_model_id text references engine.synk_engine_models(model_id),
    sovereign_canary_verified boolean not null default false,
    frontier_assimilation_id text check (frontier_assimilation_id is null or frontier_assimilation_id ~ '^assim_[a-z0-9_.-]{4,90}$'),
    confidence numeric(7,6)
      check (confidence is null or (confidence <> 'NaN'::numeric and confidence >= 0 and confidence <= 1)),
    entropy numeric(10,6)
      check (entropy is null or (entropy <> 'NaN'::numeric and entropy >= 0 and entropy <= 16)),
    risk_weight numeric(5,4) not null default 0.0000
      check (risk_weight <> 'NaN'::numeric and risk_weight >= 0 and risk_weight <= 1),
    escalated_reason text check (escalated_reason is null or length(escalated_reason) <= 240),
    privacy_scrub_status text not null default 'UNSCRUBBED'
      check (privacy_scrub_status in ('UNSCRUBBED', 'SCRUBBED_VERIFIED', 'EXCLUDED_SENSITIVE')),
    training_eligible_after timestamptz,
    latency_ms integer not null check (latency_ms >= 0 and latency_ms <= 3600000),
    cost_usd numeric(12,8) not null default 0
      check (cost_usd <> 'NaN'::numeric and cost_usd >= 0 and cost_usd <= 100),
    created_at timestamptz not null default clock_timestamp(),
    constraint synk_traces_subject_binding_c19 check (
      (actor_scope = 'USER_SESSION' and synk_user_id is not null and anonymous_session_id is null and anon_claim_hash is null)
      or (actor_scope = 'ANON_SESSION' and synk_user_id is null and anonymous_session_id is not null and anon_claim_hash is not null
          and origin_anon_session_id is not null and origin_anon_claim_hash is not null
          and anonymous_session_id = ('anon_' || substr(encode(anon_claim_hash, 'hex'), 1, 32))
          and origin_anon_session_id = anonymous_session_id and origin_anon_claim_hash = anon_claim_hash)
      or (actor_scope = 'SYSTEM_INTERNAL' and synk_user_id is null and anonymous_session_id is null and anon_claim_hash is null
          and origin_anon_session_id is null and origin_anon_claim_hash is null)
    ),
    constraint synk_traces_scrub_gate_c19 check (
      (privacy_scrub_status = 'SCRUBBED_VERIFIED' and (training_eligible_after is null or training_eligible_after >= created_at + interval '7 days'))
      or (privacy_scrub_status <> 'SCRUBBED_VERIFIED' and training_eligible_after is null)
    ),
    constraint synk_traces_sovereign_ref_c19 check (
      (execution_layer <> 'L1_SOVEREIGN_MODEL' or sovereign_model_id is not null)
      and (not sovereign_canary_verified or (execution_layer = 'L1_SOVEREIGN_MODEL' and sovereign_model_id is not null))
    ),
    constraint synk_traces_exploration_candidates_c19 check (
      engine._validate_exploration_candidates(is_exploration, propensity_score, candidate_actions, chosen_action)
    ),
    constraint synk_traces_no_self_parent_c19 check (parent_trace_id is distinct from trace_id)
  );
  alter table engine.synk_sovereign_canary_observations
    add constraint synk_sov_canary_obs_trace_fk foreign key (trace_id) references engine.synk_decision_traces(trace_id) on delete cascade;
  create index synk_decision_traces_user_time on engine.synk_decision_traces(synk_user_id, created_at desc)
    where synk_user_id is not null;
  create index synk_decision_traces_anon_claim on engine.synk_decision_traces(anonymous_session_id, created_at asc)
    where actor_scope = 'ANON_SESSION';
  create index synk_decision_traces_task_time on engine.synk_decision_traces(task_signature, execution_layer, created_at desc);
  create index synk_decision_traces_sovereign_canary on engine.synk_decision_traces(sovereign_model_id, created_at desc)
    where sovereign_model_id is not null;

  -- synk_decision_traces 선언 직후에 정의하여 check_function_bodies = on 전방 참조를 0건으로 유지
  create function engine.synk_guard_engine_model_lifecycle() returns trigger
  language plpgsql security definer set search_path = '' as $m_guard$
  declare
    b engine.synk_engine_training_batches%rowtype;
    v_obs_total integer;
    v_obs_err integer;
    v_recent5_total integer;
    v_recent5_err integer;
    v_obs_rate numeric(6,5);
  begin
    if current_setting('transaction_isolation') <> 'read committed' then
      raise exception 'TIER4_REQUIRES_READ_COMMITTED_ISOLATION';
    end if;
    select * into b from engine.synk_engine_training_batches where batch_id = new.training_batch_id;
    if not found or b.engine_family <> new.engine_family then
      raise exception 'MODEL_BATCH_FAMILY_MISMATCH';
    end if;

    if b.has_deleted_contributor then
      if b.first_deleted_at is null then
        new.retrain_due_at := clock_timestamp();
      else
        new.retrain_due_at := least(
          coalesce(new.retrain_due_at, b.first_deleted_at + interval '30 days'),
          b.first_deleted_at + interval '30 days'
        );
      end if;
    end if;

    if tg_op = 'INSERT' then
      if new.deployment_stage not in ('TRAINING', 'SHADOW') then
        raise exception 'DIRECT_PROMOTION_ON_INSERT_FORBIDDEN';
      end if;
      new.canary_started_at := null;
      new.canary_draining_at := null;
      new.canary_live_sample_count := 0;
      new.canary_error_rate := null;
    else
      if new.training_batch_id is distinct from old.training_batch_id
         or new.engine_family is distinct from old.engine_family
         or new.artifact_uri is distinct from old.artifact_uri
         or new.artifact_sha256 is distinct from old.artifact_sha256 then
        raise exception 'IMMUTABLE_MODEL_ARTIFACT_FIELDS';
      end if;

      if old.deployment_stage in ('ROLLED_BACK', 'RETIRED') and new.deployment_stage <> old.deployment_stage then
        raise exception 'TERMINAL_MODEL_STAGE_REPROMOTION_FORBIDDEN';
      end if;
      if old.deployment_stage = 'ACTIVE_PRIMARY' and new.deployment_stage not in ('ACTIVE_PRIMARY', 'ROLLED_BACK', 'RETIRED') then
        raise exception 'ACTIVE_PRIMARY_EXIT_REQUIRES_RETIRE_OR_ROLLBACK';
      end if;

      if new.deployment_stage = 'CANARY' and old.deployment_stage not in ('SHADOW', 'CANARY') then
        raise exception 'CANARY_REQUIRES_SHADOW_STAGE';
      end if;
      if new.deployment_stage = 'CANARY' and old.deployment_stage = 'SHADOW' then
        new.canary_started_at := date_trunc('milliseconds', clock_timestamp());
        new.canary_draining_at := null;
        new.canary_live_sample_count := 0;
        new.canary_error_rate := null;
      elsif old.deployment_stage = 'CANARY' and new.deployment_stage = 'CANARY' then
        new.canary_started_at := old.canary_started_at;
        new.canary_draining_at := null;
      end if;

      if new.deployment_stage = 'CANARY_DRAINING' then
        if old.deployment_stage not in ('CANARY', 'CANARY_DRAINING') or old.canary_started_at is null then
          raise exception 'CANARY_DRAINING_REQUIRES_ACTIVE_CANARY';
        end if;
        new.canary_started_at := old.canary_started_at;
        new.canary_draining_at := coalesce(old.canary_draining_at, date_trunc('milliseconds', clock_timestamp()));
      end if;

      if new.deployment_stage = 'ACTIVE_PRIMARY' and old.deployment_stage not in ('CANARY_DRAINING', 'ACTIVE_PRIMARY') then
        raise exception 'ACTIVE_PRIMARY_REQUIRES_CANARY_DRAINING_STAGE';
      end if;
      if new.deployment_stage = 'ACTIVE_PRIMARY' and old.deployment_stage = 'CANARY_DRAINING' then
        if old.canary_started_at is null or old.canary_draining_at is null then
          raise exception 'CANARY_TIMESTAMPS_MISSING';
        end if;
        if exists (
          select 1 from engine.synk_decision_traces dt
           where dt.sovereign_model_id = new.model_id
             and dt.created_at >= old.canary_started_at
             and not exists (
               select 1 from engine.synk_sovereign_canary_observations o
                where o.model_id = new.model_id
                  and o.trace_id = dt.trace_id
                  and o.canary_started_at = old.canary_started_at
             )
        ) then
          raise exception 'UNRESOLVED_INFLIGHT_CANARY_TRACES_REMAIN';
        end if;
        select count(*)::integer, count(*) filter (where is_error)::integer
          into v_obs_total, v_obs_err
          from engine.synk_sovereign_canary_observations
         where model_id = new.model_id
           and canary_started_at = old.canary_started_at
           and observed_at >= old.canary_started_at;
        if v_obs_total < 200 then
          raise exception 'INSUFFICIENT_OBSERVED_CANARY_TRAFFIC';
        end if;
        if (v_obs_err * 100) > (v_obs_total * 2) then
          raise exception 'CANARY_ERROR_RATE_EXCEEDED';
        end if;
        select count(*)::integer, count(*) filter (where is_error)::integer
          into v_recent5_total, v_recent5_err
          from (
            select is_error from engine.synk_sovereign_canary_observations
             where model_id = new.model_id and canary_started_at = old.canary_started_at and observed_at >= old.canary_started_at
             order by observed_at desc, trace_id desc limit 5
          ) r5;
        if v_recent5_total = 5 and v_recent5_err = 5 then
          raise exception 'CANARY_CONSECUTIVE_FAILURE_TRIPPED';
        end if;
        v_obs_rate := round(v_obs_err::numeric / v_obs_total::numeric, 5);
        new.canary_started_at := old.canary_started_at;
        new.canary_draining_at := old.canary_draining_at;
        new.canary_live_sample_count := v_obs_total;
        new.canary_error_rate := v_obs_rate;
      end if;
    end if;

    if new.deployment_stage in ('CANARY', 'CANARY_DRAINING', 'ACTIVE_PRIMARY')
       and new.retrain_due_at is not null and new.retrain_due_at <= clock_timestamp() then
      if tg_op = 'INSERT' or old.deployment_stage not in ('CANARY', 'CANARY_DRAINING', 'ACTIVE_PRIMARY') then
        raise exception 'MODEL_RETRAIN_DEADLINE_EXPIRED';
      else
        new.deployment_stage := 'RETIRED';
        new.canary_traffic_pct := 0;
      end if;
    end if;

    new.updated_at := clock_timestamp();
    return new;
  end
  $m_guard$;

  create trigger synk_engine_models_lifecycle_guard
    before insert or update on engine.synk_engine_models
    for each row execute function engine.synk_guard_engine_model_lifecycle();

  -- 3. 마이크로 행동 · 발화 지연 · 고정 스키마 지연 힌트 · 서버 확인 증빙 스트림
  create table engine.synk_micro_signals (
    signal_id uuid primary key default gen_random_uuid(),
    trace_id uuid not null references engine.synk_decision_traces(trace_id) on delete cascade,
    synk_user_id uuid references engine.synk_accounts(synk_user_id) on delete cascade,
    modality text not null
      check (modality in ('SPEECH', 'TEXT', 'TOUCH_UI', 'OFFLINE_CLASS', 'COUNSELING_AUDIO')),
    speech_onset_latency_ms integer check (speech_onset_latency_ms is null or (speech_onset_latency_ms >= 0 and speech_onset_latency_ms <= 300000)),
    hesitation_gap_ms integer check (hesitation_gap_ms is null or (hesitation_gap_ms >= 0 and hesitation_gap_ms <= 300000)),
    retry_count smallint not null default 0 check (retry_count >= 0 and retry_count <= 100),
    is_novel_context boolean not null default false,
    hint_events jsonb not null default '[]'::jsonb
      check (jsonb_typeof(hint_events) = 'array' and jsonb_array_length(hint_events) <= 64 and octet_length(hint_events::text) <= 16384),
    initial_hint_penalty_weight numeric(5,4) not null default 0.0000
      check (initial_hint_penalty_weight <> 'NaN'::numeric and initial_hint_penalty_weight >= 0 and initial_hint_penalty_weight <= 1),
    hint_penalty_weight numeric(5,4) not null default 0.0000
      check (hint_penalty_weight <> 'NaN'::numeric and hint_penalty_weight >= 0 and hint_penalty_weight <= 1),
    retracted_score_delta numeric(8,5) not null default 0.00000
      check (retracted_score_delta <> 'NaN'::numeric and retracted_score_delta >= 0 and retracted_score_delta <= 20),
    self_verified_evidence boolean not null default false,
    paralinguistic_features jsonb not null default '{}'::jsonb
      check (jsonb_typeof(paralinguistic_features) = 'object' and octet_length(paralinguistic_features::text) <= 8192),
    privacy_scrub_status text not null default 'UNSCRUBBED'
      check (privacy_scrub_status in ('UNSCRUBBED', 'SCRUBBED_VERIFIED', 'EXCLUDED_SENSITIVE')),
    training_eligible_after timestamptz,
    recorded_at timestamptz not null default clock_timestamp(),
    constraint synk_signals_scrub_gate_c19 check (
      (privacy_scrub_status = 'SCRUBBED_VERIFIED' and (training_eligible_after is null or training_eligible_after >= recorded_at + interval '7 days'))
      or (privacy_scrub_status <> 'SCRUBBED_VERIFIED' and training_eligible_after is null)
    )
  );
  create index synk_micro_signals_trace on engine.synk_micro_signals(trace_id);
  create index synk_micro_signals_user_time on engine.synk_micro_signals(synk_user_id, recorded_at desc)
    where synk_user_id is not null;

  -- 4. 인간 수정(DPO/보상 학습 Diff 쌍 · 연출 안목 · 검증 코드 치유 · 현장 코칭 외골격 원장)
  create table engine.synk_human_diffs (
    diff_id uuid primary key default gen_random_uuid(),
    trace_id uuid not null references engine.synk_decision_traces(trace_id) on delete cascade,
    synk_user_id uuid references engine.synk_accounts(synk_user_id) on delete cascade,
    actor_role text not null
      check (actor_role in ('FOUNDER_DIRECTOR', 'INSTRUCTOR', 'MENTOR', 'COUNSELOR', 'USER_SELF', 'REDTEAM_CRITIC')),
    ai_draft_payload jsonb not null
      check (jsonb_typeof(ai_draft_payload) = 'object' and octet_length(ai_draft_payload::text) <= 32768),
    human_final_payload jsonb not null
      check (jsonb_typeof(human_final_payload) = 'object' and octet_length(human_final_payload::text) <= 32768),
    rejected_alternatives jsonb not null default '[]'::jsonb
      check (jsonb_typeof(rejected_alternatives) = 'array' and octet_length(rejected_alternatives::text) <= 32768),
    taste_or_error_tags text[] not null default '{}'::text[]
      check (cardinality(taste_or_error_tags) <= 32 and octet_length(array_to_string(taste_or_error_tags, ',')) <= 4096),
    verified_by_test boolean not null default false,
    promote_to_mesh boolean not null default false,
    privacy_scrub_status text not null default 'UNSCRUBBED'
      check (privacy_scrub_status in ('UNSCRUBBED', 'SCRUBBED_VERIFIED', 'EXCLUDED_SENSITIVE')),
    training_eligible_after timestamptz,
    created_at timestamptz not null default clock_timestamp(),
    constraint synk_diffs_scrub_gate_c19 check (
      (privacy_scrub_status = 'SCRUBBED_VERIFIED' and (training_eligible_after is null or training_eligible_after >= created_at + interval '7 days'))
      or (privacy_scrub_status <> 'SCRUBBED_VERIFIED' and training_eligible_after is null)
    )
  );
  create index synk_human_diffs_trace on engine.synk_human_diffs(trace_id);
  create index synk_human_diffs_mesh on engine.synk_human_diffs(actor_role, created_at desc) where promote_to_mesh = true;

  -- 5. 다중 시간축 성과 및 양수 기본항(base_unhinted_score >= 0) 단조 감액 Clean Reward 원장 (tier4_system_worker 전용 적재)
  create table engine.synk_delayed_rewards (
    reward_id uuid primary key default gen_random_uuid(),
    trace_id uuid not null references engine.synk_decision_traces(trace_id) on delete cascade,
    synk_user_id uuid references engine.synk_accounts(synk_user_id) on delete cascade,
    reward_horizon text not null check (reward_horizon in (
      'IMMEDIATE', 'MOTIF_ZERO_EDIT', 'D1_RETENTION', 'D3_DRAMA_TRANSFER', 'D7_UNASSISTED_TRANSFER',
      'D14_FEATURE_OUTCOME', 'LEVEL_AUDITION', 'OFFLINE_SPEECH_SUCCESS', 'FUNNEL_CONVERSION',
      'AD_WATCH_72H', 'AUTOMATION_ZERO_FAULT'
    )),
    raw_outcome_value numeric(12,5) not null
      check (raw_outcome_value <> 'NaN'::numeric and raw_outcome_value >= -1000 and raw_outcome_value <= 1000000),
    base_unhinted_score numeric(8,5) not null
      check (base_unhinted_score <> 'NaN'::numeric and base_unhinted_score >= 0 and base_unhinted_score <= 10),
    penalty_score numeric(8,5) not null default 0
      check (penalty_score <> 'NaN'::numeric and penalty_score >= 0 and penalty_score <= 10),
    initial_hint_weight numeric(5,4) not null default 0
      check (initial_hint_weight <> 'NaN'::numeric and initial_hint_weight >= 0 and initial_hint_weight <= 1),
    applied_hint_weight numeric(5,4) not null default 0
      check (applied_hint_weight <> 'NaN'::numeric and applied_hint_weight >= 0 and applied_hint_weight <= 1),
    initial_clean_reward_score numeric(8,5) not null
      check (initial_clean_reward_score <> 'NaN'::numeric and initial_clean_reward_score >= -10 and initial_clean_reward_score <= 10),
    clean_reward_score numeric(8,5) not null
      check (clean_reward_score <> 'NaN'::numeric and clean_reward_score >= -10 and clean_reward_score <= 10),
    is_retroactively_adjusted boolean not null default false,
    adjustment_log jsonb not null default '[]'::jsonb
      check (jsonb_typeof(adjustment_log) = 'array' and jsonb_array_length(adjustment_log) <= 64 and octet_length(adjustment_log::text) <= 16384),
    observed_at timestamptz not null default clock_timestamp(),
    updated_at timestamptz not null default clock_timestamp(),
    unique (trace_id, reward_horizon)
  );
  create index synk_delayed_rewards_user_horizon on engine.synk_delayed_rewards(synk_user_id, reward_horizon, observed_at desc)
    where synk_user_id is not null;

  -- 6. System 2 -> 외부 System 1 -> SYNK 고유 엔진 / 코드 컴파일 증류 레지스트리
  create table engine.synk_distillation_registry (
    task_signature text primary key check (task_signature ~ '^[a-z][a-z0-9_.-]{2,119}$'),
    business_unit text not null
      check (business_unit in ('SHIFT', 'ARTIST', 'CONTENTS', 'ACADEMY', 'LIFE', 'MARKETING', 'CORE_OPS')),
    expected_engine_family text
      check (expected_engine_family is null or expected_engine_family in ('SYNK_TASTE', 'SYNK_FLUENCY', 'SYNK_MOTIF_POLICY', 'SYNK_GUARD')),
    current_stage text not null default 'STAGE0_LLM_ONLY' check (current_stage in (
      'STAGE0_LLM_ONLY', 'STAGE1_DATA_COLLECTING', 'STAGE2_SHADOW_SYSTEM1',
      'STAGE3_ACTIVE_EXTERNAL_S1', 'STAGE4_COMPILED_CODE', 'STAGE5_SOVEREIGN_GRADUATED'
    )),
    active_sovereign_model_id text references engine.synk_engine_models(model_id),
    shadow_sovereign_model_id text references engine.synk_engine_models(model_id),
    evaluated_sovereign_model_id text references engine.synk_engine_models(model_id),
    gold_sample_count integer not null default 0 check (gold_sample_count >= 0),
    unmodified_pass_rate numeric(6,5)
      check (unmodified_pass_rate is null or (unmodified_pass_rate <> 'NaN'::numeric and unmodified_pass_rate >= 0 and unmodified_pass_rate <= 1)),
    shadow_agreement_rate numeric(6,5)
      check (shadow_agreement_rate is null or (shadow_agreement_rate <> 'NaN'::numeric and shadow_agreement_rate >= 0 and shadow_agreement_rate <= 1)),
    distillation_candidate boolean not null default false,
    threshold_tau_low numeric(5,4) not null default 0.4500
      check (threshold_tau_low <> 'NaN'::numeric and threshold_tau_low >= 0 and threshold_tau_low <= 1),
    threshold_tau_high numeric(5,4) not null default 0.8500
      check (threshold_tau_high <> 'NaN'::numeric and threshold_tau_high >= threshold_tau_low and threshold_tau_high <= 1),
    max_auto_risk numeric(5,4) not null default 0.2000
      check (max_auto_risk <> 'NaN'::numeric and max_auto_risk >= 0 and max_auto_risk <= 1),
    compiled_artifact_path text check (compiled_artifact_path is null or length(compiled_artifact_path) <= 260),
    updated_at timestamptz not null default clock_timestamp(),
    constraint synk_distill_sovereign_stage_c19 check (
      (current_stage <> 'STAGE5_SOVEREIGN_GRADUATED' and active_sovereign_model_id is null)
      or (
        current_stage = 'STAGE5_SOVEREIGN_GRADUATED'
        and active_sovereign_model_id is not null
        and evaluated_sovereign_model_id is not null
        and evaluated_sovereign_model_id = active_sovereign_model_id
        and expected_engine_family is not null
        and gold_sample_count >= 200
        and shadow_agreement_rate is not null
        and shadow_agreement_rate >= 0.97000
      )
    )
  );

  -- 6-1. 단일 잠금 위계(models FOR SHARE -> registry FOR UPDATE) 정방향 승격 RPC(평가 모델 결속·만료·계열 검증) 및 STAGE5 한정 강등 트리거
  create function engine.synk_guard_distillation_registry() returns trigger
  language plpgsql security definer set search_path = '' as $dist_guard$
  declare
    s bytea;
    expected_tok text;
  begin
    if tg_op = 'UPDATE' and new.shadow_sovereign_model_id is distinct from old.shadow_sovereign_model_id
       and new.evaluated_sovereign_model_id is distinct from new.shadow_sovereign_model_id then
      new.evaluated_sovereign_model_id := null;
      new.gold_sample_count := 0;
      new.shadow_agreement_rate := null;
    end if;
    if new.current_stage = 'STAGE5_SOVEREIGN_GRADUATED'
       and (tg_op = 'INSERT'
            or old.current_stage <> 'STAGE5_SOVEREIGN_GRADUATED'
            or new.active_sovereign_model_id is distinct from old.active_sovereign_model_id
            or new.task_signature is distinct from old.task_signature
            or new.business_unit is distinct from old.business_unit
            or new.expected_engine_family is distinct from old.expected_engine_family
            or new.evaluated_sovereign_model_id is distinct from old.evaluated_sovereign_model_id) then
      s := engine._require_lineage_salt('tier4_context_hmac_salt');
      expected_tok := encode(sha256(s || convert_to(':promote_stage5:' || new.task_signature || ':' || coalesce(new.active_sovereign_model_id, '') || ':' || engine._tier4_write_tx_stamp(), 'UTF8')), 'hex');
      if current_setting('tier4.promote_rpc_token', true) is distinct from expected_tok then
        raise exception 'USE_PROMOTE_DISTILLATION_RPC_FOR_STAGE5';
      end if;
    end if;
    new.updated_at := clock_timestamp();
    return new;
  end
  $dist_guard$;

  create trigger synk_distill_registry_guard before insert or update on engine.synk_distillation_registry
    for each row execute function engine.synk_guard_distillation_registry();

  create function engine.promote_distillation_to_sovereign(
    p_task_signature text,
    p_business_unit text,
    p_model_id text
  ) returns void language plpgsql security definer set search_path = '' as $dist_promote$
  declare
    m_rec engine.synk_engine_models%rowtype;
    reg_rec engine.synk_distillation_registry%rowtype;
    s bytea;
    tok text;
  begin
    if current_setting('transaction_isolation') <> 'read committed' then
      raise exception 'TIER4_REQUIRES_READ_COMMITTED_ISOLATION';
    end if;
    if p_task_signature is null or p_business_unit is null or p_model_id is null then
      raise exception 'INVALID_PROMOTE_DISTILLATION_ARGS';
    end if;
    select * into m_rec from engine.synk_engine_models where model_id = p_model_id for share;
    if not found or m_rec.deployment_stage is distinct from 'ACTIVE_PRIMARY' then
      raise exception 'GRADUATED_STAGE_REQUIRES_ACTIVE_PRIMARY_MODEL';
    end if;
    if engine._is_sovereign_model_expired(p_model_id) then
      raise exception 'MODEL_RETRAIN_DEADLINE_EXPIRED';
    end if;
    select * into reg_rec from engine.synk_distillation_registry where task_signature = p_task_signature for update;
    if not found or reg_rec.business_unit <> p_business_unit
       or reg_rec.expected_engine_family is distinct from m_rec.engine_family
       or reg_rec.evaluated_sovereign_model_id is distinct from p_model_id
       or (reg_rec.shadow_sovereign_model_id is distinct from p_model_id and reg_rec.active_sovereign_model_id is distinct from p_model_id)
       or reg_rec.gold_sample_count < 200
       or reg_rec.shadow_agreement_rate is null or reg_rec.shadow_agreement_rate < 0.97000 then
      raise exception 'TASK_DISTILLATION_QUALIFICATION_OR_FAMILY_MISMATCH';
    end if;
    s := engine._require_lineage_salt('tier4_context_hmac_salt');
    tok := encode(sha256(s || convert_to(':promote_stage5:' || p_task_signature || ':' || p_model_id || ':' || engine._tier4_write_tx_stamp(), 'UTF8')), 'hex');
    perform set_config('tier4.promote_rpc_token', tok, true);
    update engine.synk_distillation_registry
       set current_stage = 'STAGE5_SOVEREIGN_GRADUATED',
           active_sovereign_model_id = p_model_id,
           updated_at = clock_timestamp()
     where task_signature = p_task_signature;
    perform set_config('tier4.promote_rpc_token', '', true);
  end
  $dist_promote$;

  create function engine.synk_demote_registry_on_model_retire() returns trigger
  language plpgsql security definer set search_path = '' as $dist_demote$
  begin
    if new.deployment_stage <> 'ACTIVE_PRIMARY'
       and old.deployment_stage is distinct from new.deployment_stage then
      update engine.synk_distillation_registry
         set current_stage = case when new.engine_family = 'SYNK_MOTIF_POLICY' then 'STAGE4_COMPILED_CODE' else 'STAGE3_ACTIVE_EXTERNAL_S1' end,
             active_sovereign_model_id = null,
             updated_at = clock_timestamp()
       where active_sovereign_model_id = new.model_id
         and current_stage = 'STAGE5_SOVEREIGN_GRADUATED';
    end if;
    if new.deployment_stage in ('ROLLED_BACK', 'RETIRED')
       and old.deployment_stage is distinct from new.deployment_stage then
      update engine.synk_distillation_registry
         set shadow_sovereign_model_id = null,
             evaluated_sovereign_model_id = case when evaluated_sovereign_model_id = new.model_id then null else evaluated_sovereign_model_id end,
             updated_at = clock_timestamp()
       where shadow_sovereign_model_id = new.model_id or evaluated_sovereign_model_id = new.model_id;
    end if;
    return null;
  end
  $dist_demote$;

  -- BEFORE 트리거가 new.deployment_stage := 'RETIRED'로 바꾼 지표 UPDATE에서도 발화하도록 열 제한을 제거
  create trigger synk_models_demote_registry after update on engine.synk_engine_models
    for each row execute function engine.synk_demote_registry_on_model_retire();

  -- 7. 테이블별 필드 완전 분리 트리거 (_require_lineage_salt + _tier4_write_tx_stamp + 보안 열 비인가 UPDATE 차단)
  create function engine.synk_guard_direct_anon_trace() returns trigger
  language plpgsql security definer set search_path = '' as $anon_tr_guard$
  declare
    s bytea;
    expected_tok text;
  begin
    if tg_op = 'INSERT' and new.actor_scope = 'ANON_SESSION' then
      s := engine._require_lineage_salt('tier4_context_hmac_salt');
      expected_tok := encode(sha256(s || convert_to(':anon_trace_rpc:' || new.trace_id::text || ':' || engine._tier4_write_tx_stamp(), 'UTF8')), 'hex');
      if current_setting('tier4.anon_rpc_token', true) is distinct from expected_tok then
        raise exception 'DIRECT_ANON_INSERT_FORBIDDEN_USE_RPC';
      end if;
    end if;
    if new.sovereign_canary_verified and (tg_op = 'INSERT' or not old.sovereign_canary_verified) then
      s := engine._require_lineage_salt('tier4_context_hmac_salt');
      expected_tok := encode(sha256(s || convert_to(':canary_verified:' || new.trace_id::text || ':' || coalesce(new.sovereign_model_id, '') || ':' || engine._tier4_write_tx_stamp(), 'UTF8')), 'hex');
      if current_setting('tier4.canary_verified_token', true) is distinct from expected_tok then
        raise exception 'UNVERIFIED_CANARY_FLAG_FORBIDDEN';
      end if;
    end if;
    return new;
  end
  $anon_tr_guard$;

  create trigger synk_traces_direct_anon_guard before insert or update on engine.synk_decision_traces
    for each row execute function engine.synk_guard_direct_anon_trace();

  create function engine.synk_guard_direct_anon_child() returns trigger
  language plpgsql security definer set search_path = '' as $anon_ch_guard$
  declare
    p_scope text;
    s bytea;
    expected_tok text;
  begin
    select actor_scope into p_scope from engine.synk_decision_traces where trace_id = new.trace_id;
    if p_scope = 'ANON_SESSION' then
      s := engine._require_lineage_salt('tier4_context_hmac_salt');
      expected_tok := encode(sha256(s || convert_to(':anon_child_rpc:' || new.trace_id::text || ':' || engine._tier4_write_tx_stamp(), 'UTF8')), 'hex');
      if current_setting('tier4.anon_child_rpc_token', true) is distinct from expected_tok then
        raise exception 'DIRECT_ANON_CHILD_INSERT_FORBIDDEN_USE_RPC';
      end if;
    end if;
    return new;
  end
  $anon_ch_guard$;

  create trigger synk_signals_direct_anon_guard before insert on engine.synk_micro_signals
    for each row execute function engine.synk_guard_direct_anon_child();
  create trigger synk_diffs_direct_anon_guard before insert on engine.synk_human_diffs
    for each row execute function engine.synk_guard_direct_anon_child();

  create function engine.synk_sync_signal_initial_weight() returns trigger
  language plpgsql security definer set search_path = '' as $sig_init_w$
  begin
    new.initial_hint_penalty_weight := new.hint_penalty_weight;
    return new;
  end
  $sig_init_w$;

  create trigger synk_signals_init_weight_sync before insert on engine.synk_micro_signals
    for each row execute function engine.synk_sync_signal_initial_weight();

  create function engine.synk_guard_account_and_tombstone() returns trigger
  language plpgsql security definer set search_path = '' as $acct_guard$
  declare
    acct_status text;
    ctx_owner uuid := engine.current_tier4_owner();
  begin
    if exists (select 1 from engine.synk_deleted_trace_tombstones where trace_id = new.trace_id) then
      raise exception 'ACCOUNT_DELETED_WRITE_BLOCKED';
    end if;
    if new.synk_user_id is not null then
      -- 회원 컨텍스트가 설정된 트랜잭션에서는 연령 검사보다 먼저 본인 일치 여부를 확인해 타 회원 연령 상태 오라클(열거) 차단
      if ctx_owner is not null and new.synk_user_id is distinct from ctx_owner then
        raise exception 'UNAUTHORIZED_TRACE_OWNER';
      end if;
      select status into acct_status from engine.synk_accounts where synk_user_id = new.synk_user_id for share;
      if not found or acct_status = 'deleted' then
        raise exception 'ACCOUNT_DELETED_WRITE_BLOCKED';
      end if;
      perform engine._assert_tier4_age_gate(new.synk_user_id);
    end if;
    return new;
  end
  $acct_guard$;

  create function engine.synk_guard_initial_unscrubbed() returns trigger
  language plpgsql security definer set search_path = '' as $unscrub_guard$
  begin
    if new.privacy_scrub_status <> 'UNSCRUBBED' or new.training_eligible_after is not null then
      raise exception 'INITIAL_INSERT_MUST_BE_UNSCRUBBED';
    end if;
    return new;
  end
  $unscrub_guard$;

  create trigger synk_traces_acct_guard before insert on engine.synk_decision_traces
    for each row execute function engine.synk_guard_account_and_tombstone();
  create trigger synk_signals_acct_guard before insert on engine.synk_micro_signals
    for each row execute function engine.synk_guard_account_and_tombstone();
  create trigger synk_diffs_acct_guard before insert on engine.synk_human_diffs
    for each row execute function engine.synk_guard_account_and_tombstone();
  create trigger synk_rewards_acct_guard before insert on engine.synk_delayed_rewards
    for each row execute function engine.synk_guard_account_and_tombstone();

  create trigger synk_traces_unscrub_guard before insert on engine.synk_decision_traces
    for each row execute function engine.synk_guard_initial_unscrubbed();
  create trigger synk_signals_unscrub_guard before insert on engine.synk_micro_signals
    for each row execute function engine.synk_guard_initial_unscrubbed();
  create trigger synk_diffs_unscrub_guard before insert on engine.synk_human_diffs
    for each row execute function engine.synk_guard_initial_unscrubbed();

  create function engine.synk_guard_human_diff_role() returns trigger
  language plpgsql security definer set search_path = '' as $diff_guard$
  declare p_scope text;
  begin
    select actor_scope into p_scope from engine.synk_decision_traces where trace_id = new.trace_id;
    if not found then raise exception 'TRACE_NOT_FOUND'; end if;
    if new.actor_role = 'USER_SELF' and p_scope = 'SYSTEM_INTERNAL' then
      raise exception 'USER_SELF_DIFF_ON_SYSTEM_TRACE_FORBIDDEN';
    end if;
    return new;
  end
  $diff_guard$;

  create trigger synk_diffs_role_guard before insert or update on engine.synk_human_diffs
    for each row execute function engine.synk_guard_human_diff_role();

  create function engine.synk_check_trace_lineage() returns trigger
  language plpgsql security definer set search_path = '' as $lineage_chk$
  declare p_trace engine.synk_decision_traces%rowtype;
  begin
    if new.parent_trace_id is not null then
      select * into p_trace from engine.synk_decision_traces where trace_id = new.parent_trace_id for key share;
      if not found then
        raise exception 'PARENT_TRACE_NOT_FOUND';
      end if;
      if p_trace.actor_scope <> new.actor_scope
         or p_trace.synk_user_id is distinct from new.synk_user_id
         or p_trace.anonymous_session_id is distinct from new.anonymous_session_id
         or p_trace.anon_claim_hash is distinct from new.anon_claim_hash then
        raise exception 'PARENT_TRACE_OWNER_MISMATCH';
      end if;
    end if;
    return null;
  end
  $lineage_chk$;

  create constraint trigger synk_traces_lineage_check
    after insert or update of parent_trace_id, actor_scope, synk_user_id, anonymous_session_id, anon_claim_hash
    on engine.synk_decision_traces deferrable initially immediate
    for each row execute function engine.synk_check_trace_lineage();

  create function engine.synk_check_child_trace_owner() returns trigger
  language plpgsql security definer set search_path = '' as $child_chk$
  declare p_tr engine.synk_decision_traces%rowtype;
  begin
    select * into p_tr from engine.synk_decision_traces where trace_id = new.trace_id for key share;
    if not found then
      raise exception 'TRACE_NOT_FOUND';
    end if;
    -- 익명 부모에 자식(보상 등) 적재 중 동시 claim_anonymous_traces와 직렬화해 소유자 누락 원천 차단
    if p_tr.actor_scope = 'ANON_SESSION' and p_tr.anonymous_session_id is not null then
      perform pg_advisory_xact_lock(hashtextextended('tier4-claim:' || p_tr.anonymous_session_id, 0));
      select * into p_tr from engine.synk_decision_traces where trace_id = new.trace_id for key share;
    end if;
    if new.synk_user_id is distinct from p_tr.synk_user_id then
      raise exception 'TRACE_OWNER_MISMATCH';
    end if;
    return null;
  end
  $child_chk$;

  create constraint trigger synk_signals_owner_check
    after insert or update of trace_id, synk_user_id on engine.synk_micro_signals deferrable initially immediate
    for each row execute function engine.synk_check_child_trace_owner();
  create constraint trigger synk_diffs_owner_check
    after insert or update of trace_id, synk_user_id on engine.synk_human_diffs deferrable initially immediate
    for each row execute function engine.synk_check_child_trace_owner();
  create constraint trigger synk_rewards_owner_check
    after insert or update of trace_id, synk_user_id on engine.synk_delayed_rewards deferrable initially immediate
    for each row execute function engine.synk_check_child_trace_owner();

  -- 8. 익명 전용 적재 공통 정방향 잠금 코어(accounts FOR SHARE -> tier4-claim + NOWAIT 폴백으로 탈퇴 교착 0%) 및 RPC 3종
  create function engine._lock_anon_ingest_session(
    p_trace_id uuid,
    p_anonymous_session_id text,
    p_claim_secret text
  ) returns table(computed_hash bytea, claimed_user_id uuid)
  language plpgsql security definer set search_path = '' as $anon_lock$
  declare
    v_hash bytea;
    pre_uid uuid;
    acct_status text;
    claim_rec engine.synk_anon_session_claims%rowtype;
  begin
    if current_setting('transaction_isolation') <> 'read committed' then
      raise exception 'TIER4_REQUIRES_READ_COMMITTED_ISOLATION';
    end if;
    if p_trace_id is null or p_anonymous_session_id is null
       or p_claim_secret is null or length(p_claim_secret) not between 32 and 256 then
      raise exception 'INVALID_ANON_INGEST_ARGS';
    end if;
    v_hash := sha256(convert_to(p_claim_secret, 'UTF8'));
    if p_anonymous_session_id <> ('anon_' || substr(encode(v_hash, 'hex'), 1, 32)) then
      raise exception 'SELF_CERTIFYING_SESSION_ID_MISMATCH';
    end if;

    select synk_user_id into pre_uid from engine.synk_anon_session_claims where anonymous_session_id = p_anonymous_session_id;
    if pre_uid is not null then
      select status into acct_status from engine.synk_accounts where synk_user_id = pre_uid for share;
      if not found or acct_status = 'deleted' then raise exception 'ACCOUNT_DELETED_WRITE_BLOCKED'; end if;
    end if;

    perform pg_advisory_xact_lock(hashtextextended('tier4-claim:' || p_anonymous_session_id, 0));

    if exists (select 1 from engine.synk_deleted_trace_tombstones where trace_id = p_trace_id)
       or exists (select 1 from engine.synk_deleted_anon_claims
                   where anonymous_session_id = p_anonymous_session_id and anon_claim_hash = v_hash) then
      raise exception 'ACCOUNT_DELETED_WRITE_BLOCKED';
    end if;

    select * into claim_rec from engine.synk_anon_session_claims where anonymous_session_id = p_anonymous_session_id;
    if found then
      if claim_rec.anon_claim_hash is distinct from v_hash then raise exception 'ANON_SESSION_SECRET_MISMATCH'; end if;
      if pre_uid is distinct from claim_rec.synk_user_id then
        begin
          select status into acct_status from engine.synk_accounts where synk_user_id = claim_rec.synk_user_id for share nowait;
        exception when lock_not_available then
          raise exception 'CONCURRENT_ACCOUNT_MUTATION_RETRY';
        end;
        if not found or acct_status = 'deleted' then raise exception 'ACCOUNT_DELETED_WRITE_BLOCKED'; end if;
      end if;
      perform engine._assert_tier4_age_gate(claim_rec.synk_user_id);
      return query select v_hash, claim_rec.synk_user_id;
    else
      return query select v_hash, null::uuid;
    end if;
  end
  $anon_lock$;

  create function engine.ingest_anon_decision_trace(
    p_trace_id uuid, p_parent_trace_id uuid, p_anonymous_session_id text, p_claim_secret text,
    p_business_unit text, p_engine_source text, p_task_signature text,
    p_state_snapshot jsonb, p_candidate_actions jsonb, p_chosen_action jsonb,
    p_propensity_score numeric, p_is_exploration boolean, p_execution_layer text, p_model_provider_id text,
    p_sovereign_model_id text default null, p_confidence numeric default null, p_entropy numeric default null,
    p_risk_weight numeric default 0, p_escalated_reason text default null, p_latency_ms integer default 0, p_cost_usd numeric default 0,
    p_frontier_assimilation_id text default null
  ) returns uuid language plpgsql security definer set search_path = '' as $anon_tr$
  declare
    computed_hash bytea;
    claimed_uid uuid;
    ex_tr engine.synk_decision_traces%rowtype;
    s bytea;
    tok text;
  begin
    if p_chosen_action is null or p_business_unit is null or p_engine_source is null
       or p_task_signature is null or p_execution_layer is null or p_model_provider_id is null
       or p_propensity_score is null or p_propensity_score = 'NaN'::numeric then
      raise exception 'INVALID_ANON_TRACE_ARGS';
    end if;
    select l.computed_hash, l.claimed_user_id into computed_hash, claimed_uid
      from engine._lock_anon_ingest_session(p_trace_id, p_anonymous_session_id, p_claim_secret) l;

    perform pg_advisory_xact_lock(hashtextextended('tier4-ingest:' || p_trace_id::text, 0));

    select * into ex_tr from engine.synk_decision_traces where trace_id = p_trace_id;
    if found then
      if ex_tr.origin_anon_session_id is distinct from p_anonymous_session_id
         or ex_tr.origin_anon_claim_hash is distinct from computed_hash
         or ex_tr.parent_trace_id is distinct from p_parent_trace_id
         or ex_tr.business_unit <> p_business_unit or ex_tr.engine_source <> p_engine_source
         or ex_tr.task_signature <> p_task_signature
         or ex_tr.state_snapshot <> coalesce(p_state_snapshot, '{}'::jsonb)
         or ex_tr.candidate_actions <> coalesce(p_candidate_actions, '[]'::jsonb)
         or ex_tr.chosen_action <> p_chosen_action
         or ex_tr.propensity_score <> round(p_propensity_score, 6)
         or ex_tr.is_exploration <> coalesce(p_is_exploration, false)
         or ex_tr.execution_layer <> p_execution_layer or ex_tr.model_provider_id <> p_model_provider_id
         or ex_tr.sovereign_model_id is distinct from p_sovereign_model_id
         or ex_tr.frontier_assimilation_id is distinct from p_frontier_assimilation_id
         or ex_tr.confidence is distinct from round(p_confidence, 6)
         or ex_tr.entropy is distinct from round(p_entropy, 6)
         or ex_tr.risk_weight <> round(coalesce(p_risk_weight, 0), 4)
         or ex_tr.escalated_reason is distinct from p_escalated_reason
         or ex_tr.latency_ms <> coalesce(p_latency_ms, 0)
         or ex_tr.cost_usd <> round(coalesce(p_cost_usd, 0), 8) then
        raise exception 'IDEMPOTENCY_PAYLOAD_MISMATCH';
      end if;
      return p_trace_id;
    end if;

    if claimed_uid is not null then
      insert into engine.synk_decision_traces(
        trace_id, parent_trace_id, synk_user_id, origin_anon_session_id, origin_anon_claim_hash,
        actor_scope, business_unit, engine_source, task_signature, state_snapshot, candidate_actions, chosen_action,
        propensity_score, is_exploration, execution_layer, model_provider_id, sovereign_model_id, frontier_assimilation_id,
        confidence, entropy, risk_weight, escalated_reason, privacy_scrub_status, training_eligible_after, latency_ms, cost_usd
      ) values (
        p_trace_id, p_parent_trace_id, claimed_uid, p_anonymous_session_id, computed_hash,
        'USER_SESSION', p_business_unit, p_engine_source, p_task_signature,
        coalesce(p_state_snapshot, '{}'::jsonb), coalesce(p_candidate_actions, '[]'::jsonb), p_chosen_action,
        round(p_propensity_score, 6), coalesce(p_is_exploration, false), p_execution_layer, p_model_provider_id, p_sovereign_model_id, p_frontier_assimilation_id,
        round(p_confidence, 6), round(p_entropy, 6), round(coalesce(p_risk_weight, 0), 4), p_escalated_reason, 'UNSCRUBBED', null, coalesce(p_latency_ms, 0), round(coalesce(p_cost_usd, 0), 8)
      );
    else
      s := engine._require_lineage_salt('tier4_context_hmac_salt');
      tok := encode(sha256(s || convert_to(':anon_trace_rpc:' || p_trace_id::text || ':' || engine._tier4_write_tx_stamp(), 'UTF8')), 'hex');
      perform set_config('tier4.anon_rpc_token', tok, true);
      insert into engine.synk_decision_traces(
        trace_id, parent_trace_id, anonymous_session_id, anon_claim_hash, origin_anon_session_id, origin_anon_claim_hash,
        actor_scope, business_unit, engine_source, task_signature, state_snapshot, candidate_actions, chosen_action,
        propensity_score, is_exploration, execution_layer, model_provider_id, sovereign_model_id, frontier_assimilation_id,
        confidence, entropy, risk_weight, escalated_reason, privacy_scrub_status, training_eligible_after, latency_ms, cost_usd
      ) values (
        p_trace_id, p_parent_trace_id, p_anonymous_session_id, computed_hash, p_anonymous_session_id, computed_hash,
        'ANON_SESSION', p_business_unit, p_engine_source, p_task_signature,
        coalesce(p_state_snapshot, '{}'::jsonb), coalesce(p_candidate_actions, '[]'::jsonb), p_chosen_action,
        round(p_propensity_score, 6), coalesce(p_is_exploration, false), p_execution_layer, p_model_provider_id, p_sovereign_model_id, p_frontier_assimilation_id,
        round(p_confidence, 6), round(p_entropy, 6), round(coalesce(p_risk_weight, 0), 4), p_escalated_reason, 'UNSCRUBBED', null, coalesce(p_latency_ms, 0), round(coalesce(p_cost_usd, 0), 8)
      );
      perform set_config('tier4.anon_rpc_token', '', true);
    end if;
    return p_trace_id;
  end
  $anon_tr$;

  create function engine.ingest_anon_micro_signal(
    p_signal_id uuid, p_trace_id uuid, p_anonymous_session_id text, p_claim_secret text, p_modality text,
    p_speech_onset_latency_ms integer default null, p_hesitation_gap_ms integer default null,
    p_retry_count smallint default 0, p_is_novel_context boolean default false,
    p_hint_penalty_weight numeric default 0, p_paralinguistic_features jsonb default '{}'::jsonb
  ) returns uuid language plpgsql security definer set search_path = '' as $anon_sig$
  declare
    computed_hash bytea;
    target_owner uuid;
    p_tr engine.synk_decision_traces%rowtype;
    ex_sig engine.synk_micro_signals%rowtype;
    s bytea;
    tok text;
  begin
    if p_signal_id is null or p_modality is null then raise exception 'INVALID_ANON_SIGNAL_ARGS'; end if;
    select l.computed_hash, l.claimed_user_id into computed_hash, target_owner
      from engine._lock_anon_ingest_session(p_trace_id, p_anonymous_session_id, p_claim_secret) l;

    select * into p_tr from engine.synk_decision_traces where trace_id = p_trace_id for key share;
    if not found then raise exception 'TRACE_NOT_FOUND'; end if;
    if p_tr.origin_anon_session_id is distinct from p_anonymous_session_id
       or p_tr.origin_anon_claim_hash is distinct from computed_hash
       or (target_owner is not null and p_tr.synk_user_id is distinct from target_owner)
       or (target_owner is null and p_tr.actor_scope <> 'ANON_SESSION') then
      raise exception 'ANON_SIGNAL_OWNER_MISMATCH';
    end if;

    select * into ex_sig from engine.synk_micro_signals where signal_id = p_signal_id;
    if found then
      if ex_sig.trace_id <> p_trace_id or ex_sig.modality <> p_modality
         or ex_sig.speech_onset_latency_ms is distinct from p_speech_onset_latency_ms
         or ex_sig.hesitation_gap_ms is distinct from p_hesitation_gap_ms
         or ex_sig.retry_count <> coalesce(p_retry_count, 0)
         or ex_sig.is_novel_context <> coalesce(p_is_novel_context, false)
         or ex_sig.initial_hint_penalty_weight <> round(coalesce(p_hint_penalty_weight, 0), 4)
         or ex_sig.paralinguistic_features <> coalesce(p_paralinguistic_features, '{}'::jsonb) then
        raise exception 'IDEMPOTENCY_PAYLOAD_MISMATCH';
      end if;
      return p_signal_id;
    end if;

    if target_owner is null then
      s := engine._require_lineage_salt('tier4_context_hmac_salt');
      tok := encode(sha256(s || convert_to(':anon_child_rpc:' || p_trace_id::text || ':' || engine._tier4_write_tx_stamp(), 'UTF8')), 'hex');
      perform set_config('tier4.anon_child_rpc_token', tok, true);
    end if;
    insert into engine.synk_micro_signals(
      signal_id, trace_id, synk_user_id, modality, speech_onset_latency_ms, hesitation_gap_ms,
      retry_count, is_novel_context, initial_hint_penalty_weight, hint_penalty_weight, self_verified_evidence,
      paralinguistic_features, privacy_scrub_status, training_eligible_after
    ) values (
      p_signal_id, p_trace_id, target_owner, p_modality, p_speech_onset_latency_ms, p_hesitation_gap_ms,
      coalesce(p_retry_count, 0), coalesce(p_is_novel_context, false), round(coalesce(p_hint_penalty_weight, 0), 4), round(coalesce(p_hint_penalty_weight, 0), 4), false,
      coalesce(p_paralinguistic_features, '{}'::jsonb), 'UNSCRUBBED', null
    );
    if target_owner is null then perform set_config('tier4.anon_child_rpc_token', '', true); end if;
    return p_signal_id;
  end
  $anon_sig$;

  create function engine.ingest_anon_human_diff(
    p_diff_id uuid, p_trace_id uuid, p_anonymous_session_id text, p_claim_secret text,
    p_ai_draft_payload jsonb, p_human_final_payload jsonb,
    p_rejected_alternatives jsonb default '[]'::jsonb, p_taste_or_error_tags text[] default '{}'::text[]
  ) returns uuid language plpgsql security definer set search_path = '' as $anon_diff$
  declare
    computed_hash bytea;
    target_owner uuid;
    p_tr engine.synk_decision_traces%rowtype;
    ex_df engine.synk_human_diffs%rowtype;
    s bytea;
    tok text;
  begin
    if p_diff_id is null or p_ai_draft_payload is null or p_human_final_payload is null then
      raise exception 'INVALID_ANON_DIFF_ARGS';
    end if;
    select l.computed_hash, l.claimed_user_id into computed_hash, target_owner
      from engine._lock_anon_ingest_session(p_trace_id, p_anonymous_session_id, p_claim_secret) l;

    select * into p_tr from engine.synk_decision_traces where trace_id = p_trace_id for key share;
    if not found then raise exception 'TRACE_NOT_FOUND'; end if;
    if p_tr.origin_anon_session_id is distinct from p_anonymous_session_id
       or p_tr.origin_anon_claim_hash is distinct from computed_hash
       or (target_owner is not null and p_tr.synk_user_id is distinct from target_owner)
       or (target_owner is null and p_tr.actor_scope <> 'ANON_SESSION') then
      raise exception 'ANON_DIFF_OWNER_MISMATCH';
    end if;

    select * into ex_df from engine.synk_human_diffs where diff_id = p_diff_id;
    if found then
      if ex_df.trace_id <> p_trace_id or ex_df.ai_draft_payload <> p_ai_draft_payload
         or ex_df.human_final_payload <> p_human_final_payload
         or ex_df.rejected_alternatives <> coalesce(p_rejected_alternatives, '[]'::jsonb)
         or ex_df.taste_or_error_tags <> coalesce(p_taste_or_error_tags, '{}'::text[]) then
        raise exception 'IDEMPOTENCY_PAYLOAD_MISMATCH';
      end if;
      return p_diff_id;
    end if;

    if target_owner is null then
      s := engine._require_lineage_salt('tier4_context_hmac_salt');
      tok := encode(sha256(s || convert_to(':anon_child_rpc:' || p_trace_id::text || ':' || engine._tier4_write_tx_stamp(), 'UTF8')), 'hex');
      perform set_config('tier4.anon_child_rpc_token', tok, true);
    end if;
    insert into engine.synk_human_diffs(
      diff_id, trace_id, synk_user_id, actor_role, ai_draft_payload, human_final_payload,
      rejected_alternatives, taste_or_error_tags, verified_by_test, promote_to_mesh, privacy_scrub_status, training_eligible_after
    ) values (
      p_diff_id, p_trace_id, target_owner, 'USER_SELF', p_ai_draft_payload, p_human_final_payload,
      coalesce(p_rejected_alternatives, '[]'::jsonb), coalesce(p_taste_or_error_tags, '{}'::text[]), false, false, 'UNSCRUBBED', null
    );
    if target_owner is null then perform set_config('tier4.anon_child_rpc_token', '', true); end if;
    return p_diff_id;
  end
  $anon_diff$;

  -- 8-0a. 로그인 회원 오프라인 스풀 재전송 전용 RPC(2순위 자문 잠금으로 동시 23505 원천 해소) 및 비원문 카나리 실관측 기록 RPC
  create function engine.system_ingest_user_spooled_trace(
    p_trace_id uuid, p_parent_trace_id uuid,
    p_synk_user_id uuid, p_auth_user_id uuid, p_auth_session_id uuid, p_iat bigint, p_proof_issued_at bigint, p_spool_auth_proof bytea,
    p_business_unit text, p_engine_source text, p_task_signature text,
    p_state_snapshot jsonb, p_candidate_actions jsonb, p_chosen_action jsonb,
    p_propensity_score numeric, p_is_exploration boolean, p_execution_layer text, p_model_provider_id text,
    p_sovereign_model_id text default null, p_confidence numeric default null, p_entropy numeric default null,
    p_risk_weight numeric default 0, p_escalated_reason text default null, p_latency_ms integer default 0, p_cost_usd numeric default 0,
    p_frontier_assimilation_id text default null
  ) returns uuid language plpgsql security definer set search_path = '' as $usr_spool$
  declare
    acct_status text;
    v_payload_digest text;
    ex_tr engine.synk_decision_traces%rowtype;
  begin
    if current_setting('transaction_isolation') <> 'read committed' then
      raise exception 'TIER4_REQUIRES_READ_COMMITTED_ISOLATION';
    end if;
    if p_trace_id is null or p_chosen_action is null or p_business_unit is null or p_engine_source is null
       or p_task_signature is null or p_execution_layer is null or p_model_provider_id is null
       or p_propensity_score is null or p_propensity_score = 'NaN'::numeric then
      raise exception 'INVALID_USER_SPOOL_TRACE_ARGS';
    end if;
    -- 정규화 불변 적재 필드 전체의 SHA-256 다이제스트를 서명 도메인에 직접 결속하여 최초 전송 전 본문 변조를 원천 차단
    v_payload_digest := encode(sha256(convert_to(
      coalesce(p_parent_trace_id::text, '') || '|' || p_business_unit || '|' || p_engine_source || '|' || p_task_signature || '|'
      || coalesce(p_state_snapshot, '{}'::jsonb)::text || '|' || coalesce(p_candidate_actions, '[]'::jsonb)::text || '|' || p_chosen_action::text || '|'
      || round(p_propensity_score, 6)::text || '|' || coalesce(p_is_exploration, false)::text || '|' || p_execution_layer || '|' || p_model_provider_id || '|'
      || coalesce(p_sovereign_model_id, '') || '|' || coalesce(p_frontier_assimilation_id, '') || '|'
      || coalesce(round(p_confidence, 6)::text, '') || '|' || coalesce(round(p_entropy, 6)::text, '') || '|'
      || round(coalesce(p_risk_weight, 0), 4)::text || '|' || coalesce(p_escalated_reason, '') || '|'
      || coalesce(p_latency_ms, 0)::text || '|' || round(coalesce(p_cost_usd, 0), 8)::text,
      'UTF8'
    )), 'hex');
    perform engine._verify_tier4_auth_proof('spool_trace:' || p_trace_id::text || ':' || v_payload_digest, p_synk_user_id, p_auth_user_id, p_auth_session_id, p_iat, p_proof_issued_at, p_spool_auth_proof);
    select status into acct_status from engine.synk_accounts where synk_user_id = p_synk_user_id for share;
    if not found or acct_status = 'deleted' then raise exception 'ACCOUNT_DELETED_WRITE_BLOCKED'; end if;
    perform engine._assert_tier4_age_gate(p_synk_user_id);
    perform pg_advisory_xact_lock(hashtextextended('tier4-ingest:' || p_trace_id::text, 0));
    if exists (select 1 from engine.synk_deleted_trace_tombstones where trace_id = p_trace_id) then
      raise exception 'ACCOUNT_DELETED_WRITE_BLOCKED';
    end if;
    select * into ex_tr from engine.synk_decision_traces where trace_id = p_trace_id;
    if found then
      if ex_tr.actor_scope <> 'USER_SESSION' or ex_tr.synk_user_id is distinct from p_synk_user_id
         or ex_tr.parent_trace_id is distinct from p_parent_trace_id
         or ex_tr.business_unit <> p_business_unit or ex_tr.engine_source <> p_engine_source
         or ex_tr.task_signature <> p_task_signature
         or ex_tr.state_snapshot <> coalesce(p_state_snapshot, '{}'::jsonb)
         or ex_tr.candidate_actions <> coalesce(p_candidate_actions, '[]'::jsonb)
         or ex_tr.chosen_action <> p_chosen_action
         or ex_tr.propensity_score <> round(p_propensity_score, 6)
         or ex_tr.is_exploration <> coalesce(p_is_exploration, false)
         or ex_tr.execution_layer <> p_execution_layer or ex_tr.model_provider_id <> p_model_provider_id
         or ex_tr.sovereign_model_id is distinct from p_sovereign_model_id
         or ex_tr.frontier_assimilation_id is distinct from p_frontier_assimilation_id
         or ex_tr.confidence is distinct from round(p_confidence, 6)
         or ex_tr.entropy is distinct from round(p_entropy, 6)
         or ex_tr.risk_weight <> round(coalesce(p_risk_weight, 0), 4)
         or ex_tr.escalated_reason is distinct from p_escalated_reason
         or ex_tr.latency_ms <> coalesce(p_latency_ms, 0)
         or ex_tr.cost_usd <> round(coalesce(p_cost_usd, 0), 8) then
        raise exception 'IDEMPOTENCY_PAYLOAD_MISMATCH';
      end if;
      return p_trace_id;
    end if;
    insert into engine.synk_decision_traces(
      trace_id, parent_trace_id, synk_user_id, actor_scope, business_unit, engine_source, task_signature,
      state_snapshot, candidate_actions, chosen_action, propensity_score, is_exploration,
      execution_layer, model_provider_id, sovereign_model_id, sovereign_canary_verified, frontier_assimilation_id,
      confidence, entropy, risk_weight, escalated_reason, privacy_scrub_status, training_eligible_after, latency_ms, cost_usd
    ) values (
      p_trace_id, p_parent_trace_id, p_synk_user_id, 'USER_SESSION', p_business_unit, p_engine_source, p_task_signature,
      coalesce(p_state_snapshot, '{}'::jsonb), coalesce(p_candidate_actions, '[]'::jsonb), p_chosen_action,
      round(p_propensity_score, 6), coalesce(p_is_exploration, false),
      p_execution_layer, p_model_provider_id, p_sovereign_model_id, false, p_frontier_assimilation_id,
      round(p_confidence, 6), round(p_entropy, 6), round(coalesce(p_risk_weight, 0), 4), p_escalated_reason,
      'UNSCRUBBED', null, coalesce(p_latency_ms, 0), round(coalesce(p_cost_usd, 0), 8)
    );
    return p_trace_id;
  end
  $usr_spool$;

  -- 원래 trace의 소유권·learning_enabled·탈퇴 CASCADE를 그대로 보존하고 비원문 성공/실패 메트릭만 기록(3순위 traces FOR KEY SHARE -> 5순위 models FOR SHARE 직렬화)
  create function engine.system_record_verified_canary_trace(
    p_trace_id uuid,
    p_sovereign_model_id text,
    p_expected_artifact_sha256 text,
    p_expected_canary_started_at timestamptz,
    p_is_error boolean,
    p_latency_ms integer default null
  ) returns uuid language plpgsql security definer set search_path = '' as $can_rec$
  declare
    tr_rec engine.synk_decision_traces%rowtype;
    m_rec engine.synk_engine_models%rowtype;
  begin
    if p_trace_id is null or p_sovereign_model_id is null or p_expected_artifact_sha256 is null
       or p_expected_canary_started_at is null or p_is_error is null then
      raise exception 'INVALID_CANARY_TRACE_ARGS';
    end if;
    select * into tr_rec from engine.synk_decision_traces where trace_id = p_trace_id for key share;
    if not found or tr_rec.execution_layer <> 'L1_SOVEREIGN_MODEL'
       or tr_rec.sovereign_model_id is distinct from p_sovereign_model_id then
      raise exception 'CANARY_SOURCE_TRACE_MISSING_OR_MISMATCH';
    end if;
    -- CANARY 및 신규 배정 마감 드레인(CANARY_DRAINING) 단계 모두에서 FOR SHARE 직렬화로 비행 중 요청의 지연 오류 보고를 무손실 수용
    select * into m_rec from engine.synk_engine_models where model_id = p_sovereign_model_id for share;
    if not found or m_rec.deployment_stage not in ('CANARY', 'CANARY_DRAINING')
       or m_rec.artifact_sha256 is distinct from p_expected_artifact_sha256
       or m_rec.canary_started_at is distinct from date_trunc('milliseconds', p_expected_canary_started_at)
       or tr_rec.created_at < m_rec.canary_started_at then
      raise exception 'MODEL_CANARY_EPOCH_OR_ARTIFACT_MISMATCH';
    end if;
    if engine._is_sovereign_model_expired(p_sovereign_model_id) then
      raise exception 'MODEL_RETRAIN_DEADLINE_EXPIRED';
    end if;
    insert into engine.synk_sovereign_canary_observations(model_id, trace_id, canary_started_at, is_error, latency_ms, observed_at)
    values (p_sovereign_model_id, p_trace_id, m_rec.canary_started_at, p_is_error, greatest(0, coalesce(p_latency_ms, tr_rec.latency_ms, 0)), clock_timestamp())
    on conflict (model_id, trace_id) do update
       set is_error = (engine.synk_sovereign_canary_observations.is_error or excluded.is_error),
           latency_ms = greatest(engine.synk_sovereign_canary_observations.latency_ms, excluded.latency_ms);
    return p_trace_id;
  end
  $can_rec$;

  -- 8-0. 소유자 자동 상속 무교착 지연 보상 적재 RPC (동시 익명 귀속과 직렬화해 NULL 소유자 불일치 거절을 원천 해소)
  create function engine.system_ingest_delayed_reward(
    p_reward_id uuid,
    p_trace_id uuid,
    p_reward_horizon text,
    p_raw_outcome_value numeric,
    p_base_unhinted_score numeric,
    p_penalty_score numeric default 0,
    p_applied_hint_weight numeric default 0
  ) returns uuid language plpgsql security definer set search_path = '' as $sys_rew$
  declare
    pre_uid uuid;
    v_sess_id text;
    acct_status text;
    p_tr engine.synk_decision_traces%rowtype;
    ex_rew engine.synk_delayed_rewards%rowtype;
    v_base numeric(8,5);
    v_pen numeric(8,5);
    v_w numeric(5,4);
    v_init numeric(8,5);
  begin
    if p_reward_id is null or p_trace_id is null or p_reward_horizon is null
       or p_raw_outcome_value is null or p_raw_outcome_value = 'NaN'::numeric
       or p_base_unhinted_score is null or p_base_unhinted_score = 'NaN'::numeric
       or p_base_unhinted_score < 0 or p_base_unhinted_score > 10
       or coalesce(p_penalty_score, 0) = 'NaN'::numeric or coalesce(p_penalty_score, 0) < 0 or coalesce(p_penalty_score, 0) > 10
       or coalesce(p_applied_hint_weight, 0) = 'NaN'::numeric or coalesce(p_applied_hint_weight, 0) < 0 or coalesce(p_applied_hint_weight, 0) > 1 then
      raise exception 'INVALID_DELAYED_REWARD_ARGS';
    end if;
    if exists (select 1 from engine.synk_deleted_trace_tombstones where trace_id = p_trace_id) then
      raise exception 'ACCOUNT_DELETED_WRITE_BLOCKED';
    end if;

    select synk_user_id, coalesce(anonymous_session_id, origin_anon_session_id)
      into pre_uid, v_sess_id
      from engine.synk_decision_traces where trace_id = p_trace_id;
    if not found then raise exception 'TRACE_NOT_FOUND'; end if;

    if pre_uid is null and v_sess_id is not null then
      select synk_user_id into pre_uid from engine.synk_anon_session_claims where anonymous_session_id = v_sess_id;
    end if;
    if pre_uid is not null then
      select status into acct_status from engine.synk_accounts where synk_user_id = pre_uid for share;
      if not found or acct_status = 'deleted' then
        raise exception 'ACCOUNT_DELETED_WRITE_BLOCKED';
      end if;
      perform engine._assert_tier4_age_gate(pre_uid);
    end if;

    if v_sess_id is not null then
      perform pg_advisory_xact_lock(hashtextextended('tier4-claim:' || v_sess_id, 0));
    end if;
    perform pg_advisory_xact_lock(hashtextextended('tier4-reward-ingest:' || p_trace_id::text || ':' || p_reward_horizon, 0));

    select * into p_tr from engine.synk_decision_traces where trace_id = p_trace_id for key share;
    if not found then
      if exists (select 1 from engine.synk_deleted_trace_tombstones where trace_id = p_trace_id) then
        raise exception 'ACCOUNT_DELETED_WRITE_BLOCKED';
      end if;
      raise exception 'TRACE_NOT_FOUND';
    end if;

    if p_tr.synk_user_id is not null and p_tr.synk_user_id is distinct from pre_uid then
      begin
        select status into acct_status from engine.synk_accounts where synk_user_id = p_tr.synk_user_id for share nowait;
      exception when lock_not_available then
        raise exception 'CONCURRENT_ACCOUNT_MUTATION_RETRY';
      end;
      if not found or acct_status = 'deleted' then
        raise exception 'ACCOUNT_DELETED_WRITE_BLOCKED';
      end if;
      perform engine._assert_tier4_age_gate(p_tr.synk_user_id);
    end if;

    v_base := round(p_base_unhinted_score, 5);
    v_pen := round(coalesce(p_penalty_score, 0), 5);
    v_w := round(coalesce(p_applied_hint_weight, 0), 4);
    select * into ex_rew from engine.synk_delayed_rewards
     where reward_id = p_reward_id or (trace_id = p_trace_id and reward_horizon = p_reward_horizon) limit 1;
    if found then
      if ex_rew.reward_id <> p_reward_id or ex_rew.trace_id <> p_trace_id or ex_rew.reward_horizon <> p_reward_horizon
         or ex_rew.raw_outcome_value <> round(p_raw_outcome_value, 5)
         or ex_rew.base_unhinted_score <> v_base
         or ex_rew.penalty_score <> v_pen
         or ex_rew.initial_hint_weight <> v_w then
        raise exception 'IDEMPOTENCY_PAYLOAD_MISMATCH';
      end if;
      return ex_rew.reward_id;
    end if;

    v_init := round(greatest(-10, least(10, greatest(0, v_base) * (1 - v_w) - v_pen)), 5);
    insert into engine.synk_delayed_rewards(
      reward_id, trace_id, synk_user_id, reward_horizon, raw_outcome_value,
      base_unhinted_score, penalty_score, initial_hint_weight, applied_hint_weight, initial_clean_reward_score, clean_reward_score
    ) values (
      p_reward_id, p_trace_id, p_tr.synk_user_id, p_reward_horizon, round(p_raw_outcome_value, 5),
      v_base, v_pen, v_w, v_w, v_init, v_init
    );
    return p_reward_id;
  end
  $sys_rew$;

  -- 8-1. 단일 행 ID + 페이로드 SHA-256 일치 조건부 스크럽 RPC / 개별 signal_id 증빙 RPC / 익명 아동 단서 물리 삭제 RPC
  create function engine.system_apply_scrub_verdict(
    p_target_kind text,
    p_target_id uuid,
    p_expected_payload_sha256 bytea,
    p_scrub_status text
  ) returns void language plpgsql security definer set search_path = '' as $sys_scrub$
  declare
    v_trace_id uuid;
    v_uid uuid;
    v_sess_id text;
    tr engine.synk_decision_traces%rowtype;
    sig engine.synk_micro_signals%rowtype;
    df engine.synk_human_diffs%rowtype;
    acct engine.synk_accounts%rowtype;
    v_age_status text;
    actual_sha bytea;
    effective_status text;
    can_train boolean := false;
  begin
    if current_setting('transaction_isolation') <> 'read committed' then
      raise exception 'TIER4_REQUIRES_READ_COMMITTED_ISOLATION';
    end if;
    if p_target_kind not in ('TRACE', 'SIGNAL', 'DIFF') or p_target_id is null
       or p_expected_payload_sha256 is null or octet_length(p_expected_payload_sha256) <> 32
       or p_scrub_status not in ('SCRUBBED_VERIFIED', 'EXCLUDED_SENSITIVE') then
      raise exception 'INVALID_SCRUB_VERDICT_ARGS';
    end if;

    if p_target_kind = 'TRACE' then
      v_trace_id := p_target_id;
    elsif p_target_kind = 'SIGNAL' then
      select trace_id into v_trace_id from engine.synk_micro_signals where signal_id = p_target_id;
      if not found then raise exception 'SIGNAL_NOT_FOUND'; end if;
    else
      select trace_id into v_trace_id from engine.synk_human_diffs where diff_id = p_target_id;
      if not found then raise exception 'DIFF_NOT_FOUND'; end if;
    end if;

    if exists (select 1 from engine.synk_deleted_trace_tombstones where trace_id = v_trace_id) then
      raise exception 'ACCOUNT_DELETED_WRITE_BLOCKED';
    end if;

    select * into tr from engine.synk_decision_traces where trace_id = v_trace_id;
    if not found then raise exception 'TRACE_NOT_FOUND'; end if;
    v_uid := tr.synk_user_id;
    v_sess_id := coalesce(tr.anonymous_session_id, tr.origin_anon_session_id);

    if v_uid is null and v_sess_id is not null then
      select synk_user_id into v_uid from engine.synk_anon_session_claims where anonymous_session_id = v_sess_id;
    end if;
    if v_uid is not null then
      select * into acct from engine.synk_accounts where synk_user_id = v_uid for share;
      if not found or acct.status = 'deleted' then
        raise exception 'ACCOUNT_DELETED_WRITE_BLOCKED';
      end if;
    end if;
    if v_sess_id is not null then
      perform pg_advisory_xact_lock(hashtextextended('tier4-claim:' || v_sess_id, 0));
      select * into tr from engine.synk_decision_traces where trace_id = v_trace_id;
      if not found then raise exception 'ACCOUNT_DELETED_WRITE_BLOCKED'; end if;
      if tr.synk_user_id is not null and tr.synk_user_id is distinct from v_uid then
        begin
          select * into acct from engine.synk_accounts where synk_user_id = tr.synk_user_id for share nowait;
        exception when lock_not_available then
          raise exception 'CONCURRENT_ACCOUNT_MUTATION_RETRY';
        end;
        if not found or acct.status = 'deleted' then
          raise exception 'ACCOUNT_DELETED_WRITE_BLOCKED';
        end if;
        v_uid := tr.synk_user_id;
      end if;
    end if;

    if v_uid is not null then
      select age_consent_status into v_age_status
        from engine.synk_tier4_age_consents where synk_user_id = v_uid for share;
      if not found or v_age_status not in ('adult_verified', 'guardian_consented') then
        effective_status := 'EXCLUDED_SENSITIVE';
        can_train := false;
      else
        effective_status := p_scrub_status;
        can_train := (acct.status = 'active' and acct.learning_enabled = true);
      end if;
    else
      effective_status := p_scrub_status;
      can_train := (tr.actor_scope = 'SYSTEM_INTERNAL');
    end if;

    if p_target_kind = 'TRACE' then
      select * into tr from engine.synk_decision_traces where trace_id = p_target_id for update;
      if tr.privacy_scrub_status = 'EXCLUDED_SENSITIVE' and effective_status = 'SCRUBBED_VERIFIED' then
        raise exception 'SCRUB_DOWNGRADE_LOCKED';
      end if;
      actual_sha := sha256(convert_to(tr.state_snapshot::text || ':' || tr.candidate_actions::text || ':' || tr.chosen_action::text || ':' || coalesce(tr.escalated_reason, ''), 'UTF8'));
      if actual_sha <> p_expected_payload_sha256 then
        raise exception 'SCRUB_TARGET_PAYLOAD_MISMATCH';
      end if;
      update engine.synk_decision_traces
         set privacy_scrub_status = effective_status,
             training_eligible_after = case
               when effective_status = 'SCRUBBED_VERIFIED' and can_train then
                 coalesce(training_eligible_after, greatest(created_at, clock_timestamp()) + interval '7 days')
               else null
             end
       where trace_id = p_target_id;
      if effective_status = 'EXCLUDED_SENSITIVE' then
        update engine.synk_micro_signals set privacy_scrub_status = 'EXCLUDED_SENSITIVE', training_eligible_after = null where trace_id = p_target_id;
        update engine.synk_human_diffs set privacy_scrub_status = 'EXCLUDED_SENSITIVE', training_eligible_after = null where trace_id = p_target_id;
      elsif effective_status = 'SCRUBBED_VERIFIED' and can_train then
        update engine.synk_micro_signals set training_eligible_after = greatest(recorded_at, clock_timestamp()) + interval '7 days'
         where trace_id = p_target_id and privacy_scrub_status = 'SCRUBBED_VERIFIED' and training_eligible_after is null;
        update engine.synk_human_diffs set training_eligible_after = greatest(created_at, clock_timestamp()) + interval '7 days'
         where trace_id = p_target_id and privacy_scrub_status = 'SCRUBBED_VERIFIED' and training_eligible_after is null;
      end if;
    elsif p_target_kind = 'SIGNAL' then
      select * into tr from engine.synk_decision_traces where trace_id = v_trace_id for key share;
      if tr.privacy_scrub_status = 'EXCLUDED_SENSITIVE' then
        effective_status := 'EXCLUDED_SENSITIVE';
        can_train := false;
      end if;
      select * into sig from engine.synk_micro_signals where signal_id = p_target_id for update;
      if sig.privacy_scrub_status = 'EXCLUDED_SENSITIVE' and effective_status = 'SCRUBBED_VERIFIED' then
        raise exception 'SCRUB_DOWNGRADE_LOCKED';
      end if;
      actual_sha := sha256(convert_to(sig.modality || ':' || sig.paralinguistic_features::text, 'UTF8'));
      if actual_sha <> p_expected_payload_sha256 then
        raise exception 'SCRUB_TARGET_PAYLOAD_MISMATCH';
      end if;
      update engine.synk_micro_signals
         set privacy_scrub_status = effective_status,
             training_eligible_after = case
               when effective_status = 'SCRUBBED_VERIFIED' and can_train and tr.privacy_scrub_status = 'SCRUBBED_VERIFIED'
               then coalesce(training_eligible_after, greatest(recorded_at, clock_timestamp()) + interval '7 days')
               else null
             end
       where signal_id = p_target_id;
    else
      select * into tr from engine.synk_decision_traces where trace_id = v_trace_id for key share;
      if tr.privacy_scrub_status = 'EXCLUDED_SENSITIVE' then
        effective_status := 'EXCLUDED_SENSITIVE';
        can_train := false;
      end if;
      select * into df from engine.synk_human_diffs where diff_id = p_target_id for update;
      if df.privacy_scrub_status = 'EXCLUDED_SENSITIVE' and effective_status = 'SCRUBBED_VERIFIED' then
        raise exception 'SCRUB_DOWNGRADE_LOCKED';
      end if;
      actual_sha := sha256(convert_to(df.ai_draft_payload::text || ':' || df.human_final_payload::text || ':' || df.rejected_alternatives::text || ':' || array_to_string(df.taste_or_error_tags, ','), 'UTF8'));
      if actual_sha <> p_expected_payload_sha256 then
        raise exception 'SCRUB_TARGET_PAYLOAD_MISMATCH';
      end if;
      update engine.synk_human_diffs
         set privacy_scrub_status = effective_status,
             training_eligible_after = case
               when effective_status = 'SCRUBBED_VERIFIED' and can_train and tr.privacy_scrub_status = 'SCRUBBED_VERIFIED'
               then coalesce(training_eligible_after, greatest(created_at, clock_timestamp()) + interval '7 days')
               else null
             end
       where diff_id = p_target_id;
    end if;
  end
  $sys_scrub$;

  create function engine.system_verify_signal_evidence(p_signal_id uuid, p_verified boolean) returns void
  language plpgsql security definer set search_path = '' as $sys_evid$
  declare
    v_trace_id uuid;
    v_uid uuid;
    acct_status text;
  begin
    if p_signal_id is null or p_verified is null then
      raise exception 'INVALID_VERIFY_EVIDENCE_ARGS';
    end if;
    select trace_id, synk_user_id into v_trace_id, v_uid from engine.synk_micro_signals where signal_id = p_signal_id;
    if not found then raise exception 'SIGNAL_NOT_FOUND'; end if;
    if exists (select 1 from engine.synk_deleted_trace_tombstones where trace_id = v_trace_id) then
      raise exception 'ACCOUNT_DELETED_WRITE_BLOCKED';
    end if;
    if v_uid is not null then
      select status into acct_status from engine.synk_accounts where synk_user_id = v_uid for share;
      if not found or acct_status = 'deleted' then
        raise exception 'ACCOUNT_DELETED_WRITE_BLOCKED';
      end if;
      perform engine._assert_tier4_age_gate(v_uid);
    end if;
    update engine.synk_micro_signals set self_verified_evidence = p_verified where signal_id = p_signal_id;
  end
  $sys_evid$;

  create function engine.system_purge_under14_trace(
    p_trace_id uuid,
    p_inspected_target_kind text,
    p_inspected_target_id uuid,
    p_expected_payload_sha256 bytea
  ) returns void language plpgsql security definer set search_path = '' as $sys_u14_purge$
  declare
    pre_uid uuid;
    v_sess_id text;
    curr_tr engine.synk_decision_traces%rowtype;
    curr_sig engine.synk_micro_signals%rowtype;
    curr_df engine.synk_human_diffs%rowtype;
    acct_status text;
    v_age_status text;
    actual_sha bytea;
  begin
    if current_setting('transaction_isolation') <> 'read committed' then
      raise exception 'TIER4_REQUIRES_READ_COMMITTED_ISOLATION';
    end if;
    if p_trace_id is null or p_inspected_target_kind not in ('TRACE', 'SIGNAL', 'DIFF')
       or p_inspected_target_id is null or p_expected_payload_sha256 is null
       or octet_length(p_expected_payload_sha256) <> 32 then
      raise exception 'INVALID_UNDER14_PURGE_ARGS';
    end if;
    if p_inspected_target_kind = 'TRACE' and p_inspected_target_id <> p_trace_id then
      raise exception 'PURGE_TARGET_TRACE_ID_MISMATCH';
    end if;
    select synk_user_id, coalesce(anonymous_session_id, origin_anon_session_id)
      into pre_uid, v_sess_id from engine.synk_decision_traces where trace_id = p_trace_id;
    if not found then return; end if;
    if pre_uid is null and v_sess_id is not null then
      select synk_user_id into pre_uid from engine.synk_anon_session_claims where anonymous_session_id = v_sess_id;
    end if;
    if pre_uid is not null then
      select status into acct_status from engine.synk_accounts where synk_user_id = pre_uid for share;
    end if;
    if v_sess_id is not null then
      perform pg_advisory_xact_lock(hashtextextended('tier4-claim:' || v_sess_id, 0));
    end if;
    select * into curr_tr from engine.synk_decision_traces where trace_id = p_trace_id for update;
    if not found then return; end if;
    if curr_tr.actor_scope = 'SYSTEM_INTERNAL' then
      raise exception 'CANNOT_PURGE_SYSTEM_INTERNAL_TRACE';
    end if;
    if p_inspected_target_kind = 'TRACE' then
      actual_sha := sha256(convert_to(curr_tr.state_snapshot::text || ':' || curr_tr.candidate_actions::text || ':' || curr_tr.chosen_action::text || ':' || coalesce(curr_tr.escalated_reason, ''), 'UTF8'));
    elsif p_inspected_target_kind = 'SIGNAL' then
      select * into curr_sig from engine.synk_micro_signals where signal_id = p_inspected_target_id and trace_id = p_trace_id for update;
      if not found then raise exception 'PURGE_CHILD_SIGNAL_NOT_FOUND'; end if;
      actual_sha := sha256(convert_to(curr_sig.modality || ':' || curr_sig.paralinguistic_features::text, 'UTF8'));
    else
      select * into curr_df from engine.synk_human_diffs where diff_id = p_inspected_target_id and trace_id = p_trace_id for update;
      if not found then raise exception 'PURGE_CHILD_DIFF_NOT_FOUND'; end if;
      actual_sha := sha256(convert_to(curr_df.ai_draft_payload::text || ':' || curr_df.human_final_payload::text || ':' || curr_df.rejected_alternatives::text || ':' || array_to_string(curr_df.taste_or_error_tags, ','), 'UTF8'));
    end if;
    if actual_sha <> p_expected_payload_sha256 then
      raise exception 'PURGE_TARGET_PAYLOAD_MISMATCH';
    end if;
    if curr_tr.synk_user_id is not null and curr_tr.synk_user_id is distinct from pre_uid then
      begin
        select status into acct_status from engine.synk_accounts where synk_user_id = curr_tr.synk_user_id for share nowait;
      exception when lock_not_available then
        raise exception 'CONCURRENT_ACCOUNT_MUTATION_RETRY';
      end;
    end if;
    if curr_tr.synk_user_id is not null and acct_status = 'active' then
      select age_consent_status into v_age_status from engine.synk_tier4_age_consents where synk_user_id = curr_tr.synk_user_id for share;
      if found and v_age_status in ('adult_verified', 'guardian_consented') then
        update engine.synk_decision_traces set privacy_scrub_status = 'EXCLUDED_SENSITIVE', training_eligible_after = null where trace_id = p_trace_id;
        update engine.synk_micro_signals set privacy_scrub_status = 'EXCLUDED_SENSITIVE', training_eligible_after = null where trace_id = p_trace_id;
        update engine.synk_human_diffs set privacy_scrub_status = 'EXCLUDED_SENSITIVE', training_eligible_after = null where trace_id = p_trace_id;
        return;
      end if;
    end if;
    insert into engine.synk_deleted_trace_tombstones(trace_id) values (p_trace_id) on conflict (trace_id) do nothing;
    delete from engine.synk_decision_traces where trace_id = p_trace_id;
  end
  $sys_u14_purge$;

  -- 9. 양방향 순서 무관 정본 보상 동기화(READ COMMITTED 강제) & 소유권 최우선 선검증 3역할 감액 RPC
  create function engine.synk_sync_immediate_reward_hint() returns trigger
  language plpgsql security definer set search_path = '' as $reward_sync$
  declare
    sig_max_weight numeric(5,4);
    w_eff numeric(5,4);
  begin
    if current_setting('transaction_isolation') <> 'read committed' then
      raise exception 'TIER4_REQUIRES_READ_COMMITTED_ISOLATION';
    end if;
    if new.reward_horizon = 'IMMEDIATE' then
      perform pg_advisory_xact_lock(hashtextextended('tier4-retract:' || new.trace_id::text, 0));
      select coalesce(max(hint_penalty_weight), 0) into sig_max_weight
        from engine.synk_micro_signals where trace_id = new.trace_id;
      w_eff := greatest(new.applied_hint_weight, sig_max_weight);
      new.initial_clean_reward_score := round(greatest(-10, least(10,
        new.base_unhinted_score * (1 - new.applied_hint_weight) - new.penalty_score)), 5);
      new.applied_hint_weight := w_eff;
      new.clean_reward_score := round(greatest(-10, least(10,
        new.base_unhinted_score * (1 - w_eff) - new.penalty_score)), 5);
      if w_eff > 0 and new.clean_reward_score <> new.initial_clean_reward_score then
        new.is_retroactively_adjusted := true;
      end if;
    end if;
    return new;
  end
  $reward_sync$;

  create trigger synk_rewards_immediate_hint_sync
    before insert on engine.synk_delayed_rewards
    for each row execute function engine.synk_sync_immediate_reward_hint();

  create function engine.synk_sync_signal_hint_to_reward() returns trigger
  language plpgsql security definer set search_path = '' as $sig_sync$
  declare
    rew engine.synk_delayed_rewards%rowtype;
    trace_max_weight numeric(5,4);
    w_eff numeric(5,4);
    new_score numeric(8,5);
  begin
    if current_setting('transaction_isolation') <> 'read committed' then
      raise exception 'TIER4_REQUIRES_READ_COMMITTED_ISOLATION';
    end if;
    if new.hint_penalty_weight > 0 then
      perform pg_advisory_xact_lock(hashtextextended('tier4-retract:' || new.trace_id::text, 0));
      select coalesce(max(hint_penalty_weight), new.hint_penalty_weight) into trace_max_weight
        from engine.synk_micro_signals where trace_id = new.trace_id;
      select * into rew from engine.synk_delayed_rewards
       where trace_id = new.trace_id and reward_horizon = 'IMMEDIATE' for update;
      if found then
        w_eff := greatest(rew.applied_hint_weight, trace_max_weight);
        new_score := round(greatest(-10, least(10,
          rew.base_unhinted_score * (1 - w_eff) - rew.penalty_score)), 5);
        if w_eff > rew.applied_hint_weight or new_score <> rew.clean_reward_score then
          update engine.synk_delayed_rewards
             set applied_hint_weight = w_eff,
                 clean_reward_score = new_score,
                 is_retroactively_adjusted = true,
                 updated_at = clock_timestamp()
           where reward_id = rew.reward_id;
        end if;
      end if;
    end if;
    return null;
  end
  $sig_sync$;

  create trigger synk_signals_after_hint_sync
    after insert on engine.synk_micro_signals
    for each row execute function engine.synk_sync_signal_hint_to_reward();

  -- 비공개 감액 코어 (p_hint_event_id uuid로 전화번호 등 PII 유입 원천 차단 + kind/step 대조 및 단조 가중치 상향 갱신)
  create function engine._retract_delayed_hint_core(
    p_trace_id uuid,
    p_signal_id uuid,
    p_hint_event_id uuid,
    p_hint_kind text,
    p_hint_step smallint,
    p_new_hint_weight numeric,
    p_anon_claim_secret text,
    p_auth_mode text
  ) returns jsonb language plpgsql security definer set search_path = '' as $retract_core$
  declare
    tr engine.synk_decision_traces%rowtype;
    sig engine.synk_micro_signals%rowtype;
    rew engine.synk_delayed_rewards%rowtype;
    caller_owner uuid;
    acct_status text;
    v_req_weight numeric(5,4);
    ex_elem jsonb;
    next_events jsonb;
    sig_weight numeric(5,4);
    trace_max_weight numeric(5,4);
    w_eff numeric(5,4);
    new_score numeric(8,5);
    delta numeric(8,5);
    safe_event jsonb;
  begin
    if current_setting('transaction_isolation') <> 'read committed' then
      raise exception 'TIER4_REQUIRES_READ_COMMITTED_ISOLATION';
    end if;
    if p_trace_id is null or p_signal_id is null or p_hint_event_id is null
       or p_hint_kind is null or p_hint_kind not in ('choseong', 'word', 'translation', 'example')
       or p_hint_step is null or p_hint_step not between 1 and 10
       or p_new_hint_weight is null or p_new_hint_weight = 'NaN'::numeric
       or p_new_hint_weight < 0 or p_new_hint_weight > 1
       or p_auth_mode not in ('ANON', 'USER', 'SYSTEM') then
      raise exception 'INVALID_HINT_RETRACTION_ARGS';
    end if;

    if p_auth_mode = 'USER' then
      caller_owner := engine.current_tier4_owner();
      if caller_owner is null then
        raise exception 'UNAUTHORIZED_TRACE_ACCESS';
      end if;
    elsif p_auth_mode = 'ANON' then
      if p_anon_claim_secret is null or length(p_anon_claim_secret) not between 32 and 256 then
        raise exception 'UNAUTHORIZED_ANON_TRACE_ACCESS';
      end if;
    end if;

    select * into tr from engine.synk_decision_traces where trace_id = p_trace_id;
    if not found then
      if p_auth_mode = 'SYSTEM' then
        return jsonb_build_object('ok', false, 'code', 'TRACE_NOT_FOUND');
      end if;
      -- 외부 호출자에게는 존재 여부·연령 상태를 구별할 수 없도록 동일한 권한 거부 반환(열거 오라클 차단)
      if p_auth_mode = 'USER' then raise exception 'UNAUTHORIZED_TRACE_ACCESS'; end if;
      raise exception 'UNAUTHORIZED_ANON_TRACE_ACCESS';
    end if;

    -- 계정·연령 잠금 전에 호출자의 소유권·시크릿을 먼저 확인하여 타인 계정 잠금 및 연령·탈퇴 오라클 열거를 100% 원천 차단
    if p_auth_mode = 'USER' then
      if tr.actor_scope <> 'USER_SESSION' or tr.synk_user_id is distinct from caller_owner then
        raise exception 'UNAUTHORIZED_TRACE_ACCESS';
      end if;
    elsif p_auth_mode = 'ANON' then
      if tr.origin_anon_claim_hash is null
         or sha256(convert_to(p_anon_claim_secret, 'UTF8')) is distinct from tr.origin_anon_claim_hash then
        raise exception 'UNAUTHORIZED_ANON_TRACE_ACCESS';
      end if;
    end if;

    if exists (select 1 from engine.synk_deleted_trace_tombstones where trace_id = p_trace_id) then
      raise exception 'ACCOUNT_DELETED_WRITE_BLOCKED';
    end if;

    if tr.synk_user_id is not null then
      select status into acct_status from engine.synk_accounts where synk_user_id = tr.synk_user_id for share;
      if not found or acct_status = 'deleted' then
        raise exception 'ACCOUNT_DELETED_WRITE_BLOCKED';
      end if;
      perform engine._assert_tier4_age_gate(tr.synk_user_id);
    end if;

    perform pg_advisory_xact_lock(hashtextextended('tier4-retract:' || p_trace_id::text, 0));

    select * into sig from engine.synk_micro_signals
     where signal_id = p_signal_id and trace_id = p_trace_id for update;
    if not found then
      return jsonb_build_object('ok', false, 'code', 'SIGNAL_NOT_FOUND');
    end if;

    v_req_weight := round(p_new_hint_weight, 4);
    safe_event := jsonb_build_object(
      'event_id', p_hint_event_id::text, 'kind', p_hint_kind, 'step', p_hint_step, 'weight', v_req_weight, 'is_delayed_event', true
    );

    select elem into ex_elem
      from jsonb_array_elements(sig.hint_events) elem
     where elem->>'event_id' = p_hint_event_id::text
     limit 1;

    if ex_elem is not null then
      if ex_elem->>'kind' is distinct from p_hint_kind
         or (ex_elem->>'step')::smallint is distinct from p_hint_step then
        raise exception 'HINT_EVENT_PAYLOAD_CONFLICT';
      end if;
      if v_req_weight < coalesce((ex_elem->>'weight')::numeric, 0) then
        raise exception 'HINT_EVENT_WEIGHT_REGRESSION';
      end if;
      if v_req_weight = coalesce((ex_elem->>'weight')::numeric, 0) and sig.hint_penalty_weight >= v_req_weight then
        return jsonb_build_object('ok', true, 'idempotent_replay', true, 'hint_penalty_weight', sig.hint_penalty_weight);
      end if;
      select coalesce(jsonb_agg(
        case when elem->>'event_id' = p_hint_event_id::text then safe_event else elem end
      ), '[]'::jsonb) into next_events from jsonb_array_elements(sig.hint_events) elem;
    else
      if jsonb_array_length(sig.hint_events) >= 64 then
        return jsonb_build_object('ok', false, 'code', 'HINT_EVENT_LIMIT_REACHED');
      end if;
      next_events := sig.hint_events || jsonb_build_array(safe_event);
    end if;

    sig_weight := greatest(sig.hint_penalty_weight, v_req_weight);

    update engine.synk_micro_signals
       set hint_events = next_events,
           hint_penalty_weight = sig_weight
     where signal_id = sig.signal_id;

    select coalesce(max(hint_penalty_weight), sig_weight) into trace_max_weight
      from engine.synk_micro_signals where trace_id = p_trace_id;

    select * into rew from engine.synk_delayed_rewards
     where trace_id = p_trace_id and reward_horizon = 'IMMEDIATE' for update;

    delta := 0;
    if found then
      w_eff := greatest(rew.applied_hint_weight, trace_max_weight);
      new_score := round(greatest(-10, least(10,
        rew.base_unhinted_score * (1 - w_eff) - rew.penalty_score)), 5);
      delta := greatest(0, rew.clean_reward_score - new_score);

      if w_eff > rew.applied_hint_weight or new_score <> rew.clean_reward_score then
        update engine.synk_delayed_rewards
           set applied_hint_weight = w_eff,
               clean_reward_score = new_score,
               is_retroactively_adjusted = true,
               adjustment_log = case
                 when jsonb_array_length(adjustment_log) < 64 then
                   adjustment_log || jsonb_build_array(jsonb_build_object(
                     'event_id', p_hint_event_id::text, 'at', clock_timestamp(),
                     'code', case when p_auth_mode = 'SYSTEM' then 'system_reconcile' else 'delayed_hint' end,
                     'prev_score', rew.clean_reward_score, 'new_score', new_score, 'w_hint', w_eff
                   ))
                 else adjustment_log
               end,
               updated_at = clock_timestamp()
         where reward_id = rew.reward_id;

        update engine.synk_micro_signals
           set retracted_score_delta = round(retracted_score_delta + delta, 5)
         where signal_id = sig.signal_id;
      end if;
    end if;

    return jsonb_build_object('ok', true, 'idempotent_replay', false, 'retracted_delta', delta, 'hint_penalty_weight', trace_max_weight);
  end
  $retract_core$;

  -- 익명 / 회원 / 내부 워커 감액 RPC 3종 물리 분리 (p_hint_event_id uuid 고정)
  create function engine.apply_anon_delayed_hint_retraction(
    p_trace_id uuid, p_signal_id uuid, p_hint_event_id uuid, p_hint_kind text, p_hint_step smallint,
    p_new_hint_weight numeric, p_anon_claim_secret text
  ) returns jsonb language sql security definer set search_path = '' as $$
    select engine._retract_delayed_hint_core(
      p_trace_id, p_signal_id, p_hint_event_id, p_hint_kind, p_hint_step, p_new_hint_weight, p_anon_claim_secret, 'ANON'
    );
  $$;

  create function engine.apply_user_delayed_hint_retraction(
    p_trace_id uuid, p_signal_id uuid, p_hint_event_id uuid, p_hint_kind text, p_hint_step smallint,
    p_new_hint_weight numeric
  ) returns jsonb language sql security definer set search_path = '' as $$
    select engine._retract_delayed_hint_core(
      p_trace_id, p_signal_id, p_hint_event_id, p_hint_kind, p_hint_step, p_new_hint_weight, null, 'USER'
    );
  $$;

  create function engine.system_apply_delayed_hint_retraction(
    p_trace_id uuid, p_signal_id uuid, p_hint_event_id uuid, p_hint_kind text, p_hint_step smallint,
    p_new_hint_weight numeric
  ) returns jsonb language sql security definer set search_path = '' as $$
    select engine._retract_delayed_hint_core(
      p_trace_id, p_signal_id, p_hint_event_id, p_hint_kind, p_hint_step, p_new_hint_weight, null, 'SYSTEM'
    );
  $$;

  -- 10-0. 정본 연령·법정대리인 동의 기록 및 철회 소거 RPC (READ COMMITTED + 1순위 accounts FOR UPDATE + 웹훅 last_event_seq 역전 차단 + 자기신고 덮어쓰기 차단)
  create function engine._apply_age_consent_core(
    p_synk_user_id uuid,
    p_status text,
    p_source text,
    p_is_user_caller boolean,
    p_event_seq bigint default 0
  ) returns void language plpgsql security definer set search_path = '' as $age_core$
  declare
    acct engine.synk_accounts%rowtype;
    prev_rec engine.synk_tier4_age_consents%rowtype;
    has_prev boolean := false;
    next_sys_seq bigint;
    next_min_seq bigint;
    next_decl_cnt bigint;
    u_hmac bytea;
    s_rec record;
  begin
    if current_setting('transaction_isolation') <> 'read committed' then
      raise exception 'TIER4_REQUIRES_READ_COMMITTED_ISOLATION';
    end if;
    if p_synk_user_id is null
       or p_status not in ('adult_verified', 'guardian_consented', 'under_14_unconsented')
       or p_source not in ('SELF_ADULT_ATTESTATION', 'GUARDIAN_VERIFIED_CONSENT', 'IDENTITY_PROVIDER_KYC', 'STAFF_VERIFIED', 'UNCONSENTED_MINOR_REPORT') then
      raise exception 'INVALID_AGE_CONSENT_ARGS';
    end if;
    if not p_is_user_caller and (p_event_seq is null or p_event_seq <= 0) then
      raise exception 'SYSTEM_AGE_WEBHOOK_REQUIRES_POSITIVE_EVENT_SEQ';
    end if;
    select * into acct from engine.synk_accounts where synk_user_id = p_synk_user_id for update;
    if not found or acct.status = 'deleted' then
      raise exception 'ACCOUNT_DELETED_WRITE_BLOCKED';
    end if;

    select * into prev_rec from engine.synk_tier4_age_consents where synk_user_id = p_synk_user_id for update;
    has_prev := found;

    if p_is_user_caller then
      if has_prev then
        if prev_rec.age_consent_status = 'under_14_unconsented' and p_status <> 'under_14_unconsented' then
          raise exception 'UNDER14_REINSTATEMENT_REQUIRES_SYSTEM_KYC';
        end if;
        if p_status <> 'under_14_unconsented'
           and (prev_rec.age_consent_status <> 'adult_verified' or prev_rec.verified_source <> 'SELF_ADULT_ATTESTATION') then
          raise exception 'CANNOT_OVERWRITE_VERIFIED_AGE_WITH_SELF_ATTESTATION';
        end if;
      end if;
      -- 회원 자기신고는 시스템 웹훅 시퀀스(last_system_event_seq)를 절대 증가시키지 않고 별도 카운터만 갱신(웹훅 순번 무력화 공격 원천 차단)
      next_sys_seq := coalesce(prev_rec.last_system_event_seq, 0);
      next_min_seq := coalesce(prev_rec.min_valid_system_seq, 0);
      next_decl_cnt := coalesce(prev_rec.user_declaration_count, 0) + 1;
    else
      if has_prev and p_event_seq <= greatest(prev_rec.last_system_event_seq, prev_rec.min_valid_system_seq) then
        -- 단, 현재 성인/동의 상태인데 미동의 아동(under_14_unconsented) 통지가 도착한 경우에는 시퀀스와 무관하게 Fail-Closed로 즉시 차단·소거를 집행
        if not (p_status = 'under_14_unconsented' and prev_rec.age_consent_status <> 'under_14_unconsented') then
          return;
        end if;
      end if;
      next_sys_seq := greatest(coalesce(prev_rec.last_system_event_seq, 0), p_event_seq);
      next_min_seq := greatest(coalesce(prev_rec.min_valid_system_seq, 0), p_event_seq);
      next_decl_cnt := coalesce(prev_rec.user_declaration_count, 0);
    end if;

    insert into engine.synk_tier4_age_consents(synk_user_id, age_consent_status, verified_source, last_system_event_seq, min_valid_system_seq, user_declaration_count, updated_at)
    values (p_synk_user_id, p_status, p_source, next_sys_seq, next_min_seq, next_decl_cnt, clock_timestamp())
    on conflict (synk_user_id) do update
       set age_consent_status = excluded.age_consent_status,
           verified_source = excluded.verified_source,
           last_system_event_seq = excluded.last_system_event_seq,
           min_valid_system_seq = excluded.min_valid_system_seq,
           user_declaration_count = excluded.user_declaration_count,
           updated_at = clock_timestamp();

    if p_status = 'under_14_unconsented' then
      u_hmac := engine.compute_contributor_user_hash(p_synk_user_id);
      for s_rec in select anonymous_session_id, anon_claim_hash from engine.synk_anon_session_claims
                    where synk_user_id = p_synk_user_id order by anonymous_session_id loop
        perform pg_advisory_xact_lock(hashtextextended('tier4-claim:' || s_rec.anonymous_session_id, 0));
        insert into engine.synk_deleted_anon_claims(anonymous_session_id, anon_claim_hash)
        values (s_rec.anonymous_session_id, s_rec.anon_claim_hash) on conflict (anonymous_session_id) do nothing;
      end loop;
      insert into engine.synk_deleted_trace_tombstones(trace_id)
      select trace_id from engine.synk_decision_traces where synk_user_id = p_synk_user_id
      on conflict (trace_id) do nothing;
      update engine.synk_engine_training_batches b
         set has_deleted_contributor = true, first_deleted_at = coalesce(b.first_deleted_at, clock_timestamp())
       where b.batch_id in (
         select tb.batch_id from engine.synk_engine_training_batches tb
          where exists (select 1 from engine.synk_engine_batch_contributors c where c.batch_id = tb.batch_id and c.user_hmac = u_hmac)
          order by tb.batch_id for update
       );
      delete from engine.synk_engine_batch_contributors where user_hmac = u_hmac;
      delete from engine.synk_anon_session_claims where synk_user_id = p_synk_user_id;
      delete from engine.synk_human_diffs where synk_user_id = p_synk_user_id;
      delete from engine.synk_delayed_rewards where synk_user_id = p_synk_user_id;
      delete from engine.synk_micro_signals where synk_user_id = p_synk_user_id;
      delete from engine.synk_decision_traces where synk_user_id = p_synk_user_id;
    end if;
  end
  $age_core$;

  create function engine.record_user_age_consent(p_synk_user_id uuid, p_status text, p_source text) returns void
  language plpgsql security definer set search_path = '' as $age_usr$
  begin
    if engine.current_tier4_owner() is distinct from p_synk_user_id then
      raise exception 'UNAUTHORIZED_AGE_CONSENT_TARGET';
    end if;
    -- 회원 경로는 최초 성인 자기확인(adult_verified + SELF_ADULT_ATTESTATION) 또는 본인 미동의/철회 신고(under_14_unconsented + UNCONSENTED_MINOR_REPORT)만 수리
    if not (
      (p_status = 'adult_verified' and p_source = 'SELF_ADULT_ATTESTATION')
      or (p_status = 'under_14_unconsented' and p_source = 'UNCONSENTED_MINOR_REPORT')
    ) then
      raise exception 'VERIFIED_CONSENT_SOURCE_REQUIRES_SYSTEM_WEBHOOK';
    end if;
    perform engine._apply_age_consent_core(p_synk_user_id, p_status, p_source, true, 0);
  end
  $age_usr$;

  create function engine.system_record_age_consent(p_synk_user_id uuid, p_status text, p_source text, p_event_seq bigint) returns void
  language sql security definer set search_path = '' as $$
    select engine._apply_age_consent_core(p_synk_user_id, p_status, p_source, false, p_event_seq);
  $$;

  -- 10. 익명 체험 -> SYNK ID 귀속 RPC (자기증명 세션 ID로 선점 차단 + synk_tier4_age_consents 정본 DB 직접 검증 + DEFERRABLE 계보 귀속)
  create function engine.claim_anonymous_traces(
    p_synk_user_id uuid,
    p_anonymous_session_id text,
    p_claim_secret text
  ) returns jsonb language plpgsql security definer set search_path = '' as $claim$
  declare
    caller_owner uuid := engine.current_tier4_owner();
    computed_hash bytea;
    acct engine.synk_accounts%rowtype;
    existing_claim engine.synk_anon_session_claims%rowtype;
    claimed_ids uuid[];
  begin
    if p_synk_user_id is null or p_anonymous_session_id is null
       or p_claim_secret is null or length(p_claim_secret) not between 32 and 256 then
      raise exception 'INVALID_ANON_CLAIM_ARGS';
    end if;
    computed_hash := sha256(convert_to(p_claim_secret, 'UTF8'));
    if p_anonymous_session_id <> ('anon_' || substr(encode(computed_hash, 'hex'), 1, 32)) then
      raise exception 'SELF_CERTIFYING_SESSION_ID_MISMATCH';
    end if;
    if caller_owner is distinct from p_synk_user_id then
      raise exception 'UNAUTHORIZED_ANON_CLAIM';
    end if;

    select * into acct from engine.synk_accounts where synk_user_id = p_synk_user_id for share;
    if not found or acct.status <> 'active' then
      raise exception 'CLAIM_TARGET_ACCOUNT_INACTIVE';
    end if;
    perform engine._assert_tier4_age_gate(p_synk_user_id);

    perform pg_advisory_xact_lock(hashtextextended('tier4-claim:' || p_anonymous_session_id, 0));

    select * into existing_claim from engine.synk_anon_session_claims where anonymous_session_id = p_anonymous_session_id;
    if found then
      if existing_claim.synk_user_id <> p_synk_user_id or existing_claim.anon_claim_hash is distinct from computed_hash then
        raise exception 'ANON_SESSION_ALREADY_CLAIMED';
      end if;
      return jsonb_build_object('ok', true, 'claimed_count', 0, 'idempotent_replay', true);
    end if;

    -- 미적재 세션 ID 선점 원천 차단: 서버에 실제 해시가 일치하는 최근 7일 내 익명 행이 존재해야만 귀속 성립
    if not exists (
      select 1 from engine.synk_decision_traces
       where actor_scope = 'ANON_SESSION'
         and anonymous_session_id = p_anonymous_session_id
         and anon_claim_hash = computed_hash
         and created_at >= clock_timestamp() - interval '7 days'
    ) then
      return jsonb_build_object('ok', false, 'code', 'ANON_TRACE_NOT_FOUND_OR_SECRET_MISMATCH', 'claimed_count', 0);
    end if;

    insert into engine.synk_anon_session_claims(anonymous_session_id, anon_claim_hash, synk_user_id)
    values (p_anonymous_session_id, computed_hash, p_synk_user_id);

    with claimed as (
      update engine.synk_decision_traces
         set synk_user_id = p_synk_user_id,
             actor_scope = 'USER_SESSION',
             anonymous_session_id = null,
             anon_claim_hash = null,
             training_eligible_after = case when acct.learning_enabled then training_eligible_after else null end
       where actor_scope = 'ANON_SESSION'
         and synk_user_id is null
         and anonymous_session_id = p_anonymous_session_id
         and anon_claim_hash = computed_hash
       returning trace_id
    )
    select coalesce(array_agg(trace_id), '{}'::uuid[]) into claimed_ids from claimed;

    if cardinality(claimed_ids) > 0 then
      update engine.synk_micro_signals
         set synk_user_id = p_synk_user_id,
             training_eligible_after = case when acct.learning_enabled then training_eligible_after else null end
       where trace_id = any(claimed_ids);
      update engine.synk_human_diffs
         set synk_user_id = p_synk_user_id,
             training_eligible_after = case when acct.learning_enabled then training_eligible_after else null end
       where trace_id = any(claimed_ids);
      update engine.synk_delayed_rewards
         set synk_user_id = p_synk_user_id
       where trace_id = any(claimed_ids);
    end if;

    return jsonb_build_object('ok', true, 'claimed_count', cardinality(claimed_ids));
  end
  $claim$;

  -- 11. LIFE / ACADEMY 강사·멘토 1.5초 인지 외골격 배정 인가 검증 RPC (IDOR 원천 차단 + staff_access_log 감사 기록)
  create function engine.get_exoskeleton_student_brief(p_student_user_id uuid) returns jsonb
  language plpgsql security definer set search_path = '' as $exo_brief$
  declare
    caller_staff_user_id uuid := engine.current_tier4_owner();
    v_staff_id uuid;
    v_avg_onset integer;
    v_solo_rate numeric(5,4);
  begin
    if caller_staff_user_id is null or p_student_user_id is null then
      raise exception 'UNAUTHORIZED_STUDENT_BRIEF';
    end if;

    -- SYNK-talk 정본 교실 인가 사슬: staff(활성) -> staff_classes -> classes(활성) -> synk_classroom_sharing(enabled=true) -> learners(활성) -> synk_accounts(active)
    select st.staff_id into v_staff_id
      from engine.synk_auth_links al
      join engine.staff st on st.auth_user_id = al.auth_user_id
      join engine.staff_classes sc on sc.staff_id = st.staff_id
      join engine.classes cl on cl.class_id = sc.class_id
      join engine.synk_classroom_sharing cs on cs.class_id = cl.class_id
      join engine.learners lr on lr.learner_id = cs.learner_id and lr.class_id = cl.class_id
      join engine.synk_accounts sa on sa.synk_user_id = cs.synk_user_id
     where al.synk_user_id = caller_staff_user_id
       and st.active = true
       and st.role in ('teacher', 'inspector', 'director')
       and cl.active = true
       and cs.synk_user_id = p_student_user_id
       and cs.enabled = true
       and lr.active = true
       and sa.status = 'active'
     limit 1;

    if v_staff_id is null then
      raise exception 'UNAUTHORIZED_STUDENT_BRIEF';
    end if;

    -- append-only 직원 열람 감사 원장에 즉시 기록
    insert into engine.staff_access_log(staff_id, action, target_ids)
    values (v_staff_id, 'exoskeleton.student_brief.read', array[p_student_user_id]);

    select round(avg(speech_onset_latency_ms))::integer,
           round(avg(case when hint_penalty_weight = 0 then 1.0 else 0.0 end), 4)
      into v_avg_onset, v_solo_rate
      from (
        select ms.speech_onset_latency_ms, ms.hint_penalty_weight
          from engine.synk_micro_signals ms
          join engine.synk_decision_traces dt on dt.trace_id = ms.trace_id
         where ms.synk_user_id = p_student_user_id
           and ms.modality = 'SPEECH'
           and ms.privacy_scrub_status <> 'EXCLUDED_SENSITIVE'
           and dt.privacy_scrub_status <> 'EXCLUDED_SENSITIVE'
         order by ms.recorded_at desc limit 20
      ) recent_s;

    return jsonb_build_object(
      'schema', 'synk-exoskeleton-brief/v1',
      'synk_user_id', p_student_user_id,
      'silence_level', 1,
      'recent_solo_speech_rate', coalesce(v_solo_rate, 0),
      'avg_onset_latency_ms', v_avg_onset
    );
  end
  $exo_brief$;

  -- 12. 계정 소프트 삭제(status='deleted') 및 하드 DELETE: 세션 잠금 직렬화 · 묘비 전환 · 배치 마킹(모델 잠금 불접촉으로 교착·롤백 0%)
  create function engine.synk_tier4_on_account_deleted() returns trigger
  language plpgsql security definer set search_path = '' as $privacy$
  declare
    target_uid uuid := coalesce(new.synk_user_id, old.synk_user_id);
    u_hmac bytea := engine.compute_contributor_user_hash(target_uid);
    s_rec record;
  begin
    -- 동시 실행 중인 익명 적재 RPC와 동일 세션 잠금을 먼저 획득해 탈퇴 직후 익명 부활 경합을 원천 차단
    for s_rec in select anonymous_session_id, anon_claim_hash from engine.synk_anon_session_claims
                  where synk_user_id = target_uid order by anonymous_session_id loop
      perform pg_advisory_xact_lock(hashtextextended('tier4-claim:' || s_rec.anonymous_session_id, 0));
      insert into engine.synk_deleted_anon_claims(anonymous_session_id, anon_claim_hash)
      values (s_rec.anonymous_session_id, s_rec.anon_claim_hash)
      on conflict (anonymous_session_id) do nothing;
    end loop;

    insert into engine.synk_deleted_trace_tombstones(trace_id)
    select trace_id from engine.synk_decision_traces where synk_user_id = target_uid
    on conflict (trace_id) do nothing;

    -- batch_id 오름차순 정렬 잠금으로 다중 기여자 동시 탈퇴 시 행 순서 교착을 예방하고 배치 테이블만 갱신(models 미접촉)
    update engine.synk_engine_training_batches b
       set has_deleted_contributor = true,
           first_deleted_at = coalesce(b.first_deleted_at, clock_timestamp())
     where b.batch_id in (
       select tb.batch_id from engine.synk_engine_training_batches tb
        where exists (
          select 1 from engine.synk_engine_batch_contributors c
           where c.batch_id = tb.batch_id and c.user_hmac = u_hmac
        )
        order by tb.batch_id for update
     );

    delete from engine.synk_engine_batch_contributors where user_hmac = u_hmac;
    delete from engine.synk_tier4_age_consents where synk_user_id = target_uid;
    delete from engine.synk_anon_session_claims where synk_user_id = target_uid;
    delete from engine.synk_human_diffs where synk_user_id = target_uid;
    delete from engine.synk_delayed_rewards where synk_user_id = target_uid;
    delete from engine.synk_micro_signals where synk_user_id = target_uid;
    delete from engine.synk_decision_traces where synk_user_id = target_uid;
    return coalesce(new, old);
  end
  $privacy$;

  create trigger synk_tier4_account_deleted
    after update of status on engine.synk_accounts
    for each row when (new.status = 'deleted')
    execute function engine.synk_tier4_on_account_deleted();

  create trigger synk_tier4_account_hard_deleted
    before delete on engine.synk_accounts
    for each row execute function engine.synk_tier4_on_account_deleted();

  -- 13. 일일 보존기한 청소 및 배치 first_deleted_at + 30일 경과 모델 하드 강등 함수 (tier4_system_worker 전용)
  create function engine.purge_expired_tier4_ephemeral() returns jsonb
  language plpgsql security definer set search_path = '' as $cleanup$
  declare
    del_anon_traces integer;
    del_tombstones integer;
    retired_models integer;
  begin
    update engine.synk_engine_models m
       set deployment_stage = 'RETIRED',
           canary_traffic_pct = 0,
           retrain_due_at = coalesce(m.retrain_due_at, b.first_deleted_at + interval '30 days'),
           updated_at = clock_timestamp()
      from engine.synk_engine_training_batches b
     where b.batch_id = m.training_batch_id
       and m.deployment_stage in ('SHADOW', 'CANARY', 'CANARY_DRAINING', 'ACTIVE_PRIMARY')
       and (
         (m.retrain_due_at is not null and m.retrain_due_at <= clock_timestamp())
         or (b.has_deleted_contributor and (b.first_deleted_at is null or b.first_deleted_at + interval '30 days' <= clock_timestamp()))
       );
    get diagnostics retired_models = row_count;

    delete from engine.synk_decision_traces
     where actor_scope = 'ANON_SESSION' and created_at < clock_timestamp() - interval '14 days';
    get diagnostics del_anon_traces = row_count;

    -- 로컬 스풀 최대 수명(14일)보다 충분히 긴 60일 보존 후 귀속 매핑·삭제 묘비 청소
    delete from engine.synk_anon_session_claims where claimed_at < clock_timestamp() - interval '60 days';
    delete from engine.synk_deleted_anon_claims where deleted_at < clock_timestamp() - interval '60 days';
    delete from engine.synk_deleted_trace_tombstones where deleted_at < clock_timestamp() - interval '60 days';
    get diagnostics del_tombstones = row_count;

    return jsonb_build_object('ok', true, 'retired_expired_models', retired_models, 'purged_anon_traces', del_anon_traces, 'purged_tombstones', del_tombstones);
  end
  $cleanup$;

  -- 13-1. [ORIGIN v3 × Tech-Frontier Assimilator] 자정 무경합 일일 잠금 · 지문 결속 브리핑 원장 · 6축 파레토 기술 흡수 · 자율 사이클 전용 RPC
  create function engine._acquire_autonomy_daily_lock() returns text
  language plpgsql volatile security definer set search_path = '' as $acq_dlock$
  declare
    v_d1 text;
    v_d2 text;
  begin
    loop
      v_d1 := to_char(clock_timestamp() at time zone 'Asia/Seoul', 'YYYY-MM-DD');
      perform pg_advisory_xact_lock(hashtextextended('tier4-autonomy-daily-cap:' || v_d1, 0));
      v_d2 := to_char(clock_timestamp() at time zone 'Asia/Seoul', 'YYYY-MM-DD');
      exit when v_d1 = v_d2;
    end loop;
    return v_d1;
  end
  $acq_dlock$;

  create table engine.synk_owner_briefing_dispatches (
    briefing_key text primary key check (briefing_key ~ '^(FRONTIER|CYCLE):[A-Za-z0-9_.-]{4,120}:[a-z0-9_]{4,64}$'),
    kst_day text not null check (kst_day ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'),
    target_kind text not null check (target_kind in ('FRONTIER', 'CYCLE')),
    target_id text not null check (length(target_id) between 4 and 120),
    target_fingerprint text not null check (target_fingerprint ~ '^[a-z0-9_]{4,64}$'),
    dispatched_at timestamptz not null default clock_timestamp()
  );
  create index synk_owner_briefing_dispatches_day_idx on engine.synk_owner_briefing_dispatches(kst_day);

  -- 상위 RPC가 _acquire_autonomy_daily_lock()으로 확정한 p_locked_kst_day와 승인 대상 지문을 함께 결속해 자정 경합 및 재승인 누락을 원천 차단
  create function engine._reserve_daily_owner_briefing_slot(
    p_target_kind text,
    p_target_id text,
    p_target_fingerprint text,
    p_locked_kst_day text
  ) returns void language plpgsql security definer set search_path = '' as $rsv_brief$
  declare
    v_key text := p_target_kind || ':' || p_target_id || ':' || p_target_fingerprint;
    v_cnt integer;
  begin
    if p_target_kind not in ('FRONTIER', 'CYCLE') or p_target_id is null
       or p_target_fingerprint is null or p_locked_kst_day is null then
      raise exception 'INVALID_BRIEFING_SLOT_ARGS';
    end if;
    if exists (select 1 from engine.synk_owner_briefing_dispatches where briefing_key = v_key) then
      return;
    end if;
    select count(*)::integer into v_cnt from engine.synk_owner_briefing_dispatches where kst_day = p_locked_kst_day;
    if v_cnt >= 3 then
      raise exception 'DAILY_OWNER_BRIEFING_CAP_EXCEEDED';
    end if;
    insert into engine.synk_owner_briefing_dispatches(briefing_key, kst_day, target_kind, target_id, target_fingerprint, dispatched_at)
    values (v_key, p_locked_kst_day, p_target_kind, p_target_id, p_target_fingerprint, clock_timestamp());
  end
  $rsv_brief$;

  create table engine.synk_frontier_assimilations (
    assimilation_id text primary key check (assimilation_id ~ '^assim_[a-z0-9_.-]{4,90}$'),
    tech_domain text not null
      check (tech_domain in ('DECISION_S1', 'CODING_WORKER', 'VIDEO_CINEMA', 'AUDIO_MUSIC', 'MEMORY_MOTIF', 'FLUENCY_ATLAS', 'DESIGN_UI', 'INFRA_RUNTIME')),
    business_unit text not null
      check (business_unit in ('SHIFT', 'ARTIST', 'CONTENTS', 'ACADEMY', 'LIFE', 'MARKETING', 'CORE_OPS')),
    target_task_signature text not null check (target_task_signature ~ '^[a-z][a-z0-9_.-]{2,119}$'),
    candidate_name text not null check (length(candidate_name) between 2 and 160),
    candidate_provider_id text not null check (length(candidate_provider_id) between 1 and 120),
    source_url text not null check (length(source_url) between 12 and 508 and source_url ~ '^https://[^[:space:]]+$'),
    proven_method_anchor text not null check (length(proven_method_anchor) between 3 and 240),
    requires_paid_benchmark boolean not null default false,
    benchmark_approved_by_owner boolean not null default false,
    baseline_champion_id text not null default 'INITIAL_BASELINE'
      check (baseline_champion_id = 'INITIAL_BASELINE' or baseline_champion_id ~ '^assim_[a-z0-9_.-]{4,90}$'),
    benchmark_sha256 text check (benchmark_sha256 is null or benchmark_sha256 ~ '^[a-f0-9]{64}$'),
    approval_bundle_sha256 text check (approval_bundle_sha256 is null or approval_bundle_sha256 ~ '^[a-f0-9]{64}$'),
    license_and_tos_verified boolean not null default false,
    distillation_allowed boolean not null default false,
    requires_paid_contract boolean not null default false,
    touches_sanctuary boolean not null default false,
    sends_user_data_external boolean not null default false,
    human_approved_by_owner boolean not null default false,
    approved_bundle_sha256 text check (approved_bundle_sha256 is null or approved_bundle_sha256 ~ '^[a-f0-9]{64}$'),
    golden_sample_count integer not null default 0 check (golden_sample_count >= 0),
    eval_high_risk_total integer not null default 0 check (eval_high_risk_total >= 0),
    challenger_high_risk_fn_count integer not null default 0 check (challenger_high_risk_fn_count >= 0 and challenger_high_risk_fn_count <= eval_high_risk_total),
    score_efficiency numeric(5,4) check (score_efficiency is null or (score_efficiency <> 'NaN'::numeric and score_efficiency > 0 and score_efficiency <= 1)),
    score_quality numeric(5,4) check (score_quality is null or (score_quality <> 'NaN'::numeric and score_quality > 0 and score_quality <= 1)),
    score_speed numeric(5,4) check (score_speed is null or (score_speed <> 'NaN'::numeric and score_speed > 0 and score_speed <= 1)),
    score_intelligence numeric(5,4) check (score_intelligence is null or (score_intelligence <> 'NaN'::numeric and score_intelligence > 0 and score_intelligence <= 1)),
    score_fitness numeric(5,4) check (score_fitness is null or (score_fitness <> 'NaN'::numeric and score_fitness > 0 and score_fitness <= 1)),
    score_comprehension numeric(5,4) check (score_comprehension is null or (score_comprehension <> 'NaN'::numeric and score_comprehension > 0 and score_comprehension <= 1)),
    baseline_harmonic_6d numeric(5,4) check (baseline_harmonic_6d is null or (baseline_harmonic_6d <> 'NaN'::numeric and baseline_harmonic_6d >= 0 and baseline_harmonic_6d <= 1)),
    challenger_harmonic_6d numeric(5,4) check (challenger_harmonic_6d is null or (challenger_harmonic_6d <> 'NaN'::numeric and challenger_harmonic_6d > 0 and challenger_harmonic_6d <= 1)),
    quality_delta numeric(6,4) check (quality_delta is null or (quality_delta <> 'NaN'::numeric and quality_delta between -1 and 1)),
    comprehension_delta numeric(6,4) check (comprehension_delta is null or (comprehension_delta <> 'NaN'::numeric and comprehension_delta between -1 and 1)),
    high_risk_fn_delta numeric(6,4) check (high_risk_fn_delta is null or (high_risk_fn_delta <> 'NaN'::numeric and high_risk_fn_delta between -1 and 1)),
    status text not null default 'INTAKE'
      check (status in ('INTAKE', 'BENCHMARK_APPROVAL_REQUIRED', 'FROZEN_DROP', 'SANDBOX_BENCHMARKING', 'APPROVAL_REQUIRED', 'CANARY_ASSIMILATED', 'CANARY_DRAINING', 'CHAMPION_ACTIVE', 'SUPERSEDED', 'REJECTED_WITH_REOPEN', 'ROLLED_BACK')),
    previous_champion_ref text check (previous_champion_ref is null or length(previous_champion_ref) between 1 and 160),
    rollback_reason text check (rollback_reason is null or length(rollback_reason) <= 240),
    reopen_trigger jsonb check (reopen_trigger is null or (jsonb_typeof(reopen_trigger) = 'object' and octet_length(reopen_trigger::text) <= 4096)),
    canary_started_at timestamptz,
    canary_draining_at timestamptz,
    canary_live_sample_count integer not null default 0 check (canary_live_sample_count >= 0),
    canary_error_rate numeric(6,5) check (canary_error_rate is null or (canary_error_rate <> 'NaN'::numeric and canary_error_rate between 0 and 1)),
    created_at timestamptz not null default clock_timestamp(),
    updated_at timestamptz not null default clock_timestamp()
  );

  alter table engine.synk_decision_traces
    add constraint synk_traces_frontier_assim_fk foreign key (frontier_assimilation_id)
    references engine.synk_frontier_assimilations(assimilation_id) on delete set null;

  create unique index synk_frontier_one_champion_uidx
    on engine.synk_frontier_assimilations(tech_domain, target_task_signature)
    where status = 'CHAMPION_ACTIVE';

  create table engine.synk_frontier_canary_observations (
    assimilation_id text not null references engine.synk_frontier_assimilations(assimilation_id) on delete cascade,
    trace_id uuid not null references engine.synk_decision_traces(trace_id) on delete cascade,
    canary_started_at timestamptz not null,
    is_error boolean not null,
    observed_at timestamptz not null default clock_timestamp(),
    primary key (assimilation_id, trace_id)
  );

  create function engine.synk_guard_frontier_assimilation() returns trigger
  language plpgsql security definer set search_path = '' as $front_guard$
  declare
    s bytea := engine._require_lineage_salt('tier4_context_hmac_salt');
    tx_stamp text := engine._tier4_write_tx_stamp();
    expected_mut_tok text;
    expected_approve_tok text := null;
    expected_bench_approve_tok text := null;
    expected_promote_tok text;
    expected_restore_tok text;
    expected_supersede_tok text;
    expected_rollback_tok text;
    v_min_required_harmonic numeric(5,4);
    v_obs_total integer;
    v_obs_err integer;
    v_recent5_total integer;
    v_recent5_err integer;
    v_obs_rate numeric(6,5);
  begin
    if new.score_efficiency is not null and new.score_quality is not null and new.score_speed is not null
       and new.score_intelligence is not null and new.score_fitness is not null and new.score_comprehension is not null then
      new.challenger_harmonic_6d := round(
        6.0 / (
          (1.0 / new.score_efficiency) + (1.0 / new.score_quality) + (1.0 / new.score_speed)
          + (1.0 / new.score_intelligence) + (1.0 / new.score_fitness) + (1.0 / new.score_comprehension)
        ),
        4
      );
    else
      new.challenger_harmonic_6d := null;
    end if;

    if new.challenger_harmonic_6d is not null and new.baseline_harmonic_6d is not null
       and new.quality_delta is not null and new.comprehension_delta is not null
       and new.high_risk_fn_delta is not null and new.benchmark_sha256 is not null then
      new.approval_bundle_sha256 := encode(sha256(convert_to(
        new.assimilation_id || '|' || new.tech_domain || '|' || new.business_unit || '|' || new.target_task_signature || '|'
        || new.candidate_name || '|' || new.candidate_provider_id || '|' || new.source_url || '|' || new.proven_method_anchor || '|'
        || new.baseline_champion_id || '|' || new.license_and_tos_verified::text || '|' || new.distillation_allowed::text || '|'
        || new.requires_paid_contract::text || '|' || new.touches_sanctuary::text || '|' || new.sends_user_data_external::text || '|'
        || new.golden_sample_count::text || '|' || new.eval_high_risk_total::text || '|' || new.challenger_high_risk_fn_count::text || '|'
        || new.score_efficiency::text || '|' || new.score_quality::text || '|' || new.score_speed::text || '|'
        || new.score_intelligence::text || '|' || new.score_fitness::text || '|' || new.score_comprehension::text || '|'
        || new.baseline_harmonic_6d::text || '|' || new.challenger_harmonic_6d::text || '|'
        || new.quality_delta::text || '|' || new.comprehension_delta::text || '|' || new.high_risk_fn_delta::text || '|'
        || new.benchmark_sha256,
        'UTF8'
      )), 'hex');
    else
      new.approval_bundle_sha256 := null;
    end if;

    if new.benchmark_approved_by_owner and (tg_op = 'INSERT' or not old.benchmark_approved_by_owner) then
      expected_bench_approve_tok := encode(sha256(s || convert_to(':owner_approve:FRONTIER_BENCH:' || new.assimilation_id || ':pre_bench_paid:' || tx_stamp, 'UTF8')), 'hex');
      if current_setting('tier4.owner_approval_rpc_token', true) is distinct from expected_bench_approve_tok then
        raise exception 'DIRECT_BENCHMARK_APPROVAL_FLAG_FORBIDDEN';
      end if;
    end if;

    if new.human_approved_by_owner and (tg_op = 'INSERT' or not old.human_approved_by_owner
       or new.approved_bundle_sha256 is distinct from old.approved_bundle_sha256) then
      expected_approve_tok := encode(sha256(s || convert_to(':owner_approve:FRONTIER:' || new.assimilation_id || ':' || coalesce(new.approval_bundle_sha256, '') || ':' || tx_stamp, 'UTF8')), 'hex');
      if new.approval_bundle_sha256 is null or current_setting('tier4.owner_approval_rpc_token', true) is distinct from expected_approve_tok then
        raise exception 'DIRECT_OWNER_APPROVAL_FLAG_FORBIDDEN';
      end if;
      new.approved_bundle_sha256 := new.approval_bundle_sha256;
    end if;

    if tg_op = 'INSERT' then
      expected_mut_tok := encode(sha256(s || convert_to(':frontier_register:' || new.assimilation_id || ':' || tx_stamp, 'UTF8')), 'hex');
      if current_setting('tier4.frontier_rpc_token', true) is distinct from expected_mut_tok then
        raise exception 'USE_FRONTIER_RPC_FOR_MUTATION';
      end if;
      if new.status not in ('INTAKE', 'BENCHMARK_APPROVAL_REQUIRED', 'FROZEN_DROP', 'SANDBOX_BENCHMARKING') then
        raise exception 'DIRECT_ASSIMILATION_PROMOTION_ON_INSERT_FORBIDDEN';
      end if;
      if new.requires_paid_benchmark and new.status = 'SANDBOX_BENCHMARKING' and not new.benchmark_approved_by_owner then
        raise exception 'PAID_BENCHMARK_REQUIRES_PRE_APPROVAL';
      end if;
      new.created_at := clock_timestamp();
      new.previous_champion_ref := null;
      new.canary_started_at := null;
      new.canary_draining_at := null;
      new.canary_live_sample_count := 0;
      new.canary_error_rate := null;
    else
      new.created_at := old.created_at;
      if old.status in ('FROZEN_DROP', 'REJECTED_WITH_REOPEN', 'ROLLED_BACK') then
        raise exception 'TERMINAL_ASSIMILATION_STATUS_IMMUTABLE';
      end if;
      if old.benchmark_approved_by_owner and not new.benchmark_approved_by_owner then
        raise exception 'IMMUTABLE_BENCHMARK_APPROVAL';
      end if;

      -- 스테일 후보의 SANDBOX_BENCHMARKING 재평가 복귀 전이를 제외한 모든 잠금 이후 단계에서 번들 지문·승인 변조 차단
      if not (old.status in ('APPROVAL_REQUIRED', 'CANARY_ASSIMILATED', 'CANARY_DRAINING') and new.status = 'SANDBOX_BENCHMARKING') then
        if (old.human_approved_by_owner or old.status in ('APPROVAL_REQUIRED', 'CANARY_ASSIMILATED', 'CANARY_DRAINING', 'CHAMPION_ACTIVE', 'SUPERSEDED'))
           and (new.approval_bundle_sha256 is distinct from old.approval_bundle_sha256
                or (new.human_approved_by_owner = false and old.human_approved_by_owner = true)) then
          raise exception 'IMMUTABLE_ASSIMILATION_BUNDLE_AFTER_LOCK';
        end if;
      end if;
      if new.previous_champion_ref is distinct from old.previous_champion_ref
         and not (old.status in ('CANARY_ASSIMILATED', 'CANARY_DRAINING') and new.status = 'CHAMPION_ACTIVE') then
        raise exception 'IMMUTABLE_PREVIOUS_CHAMPION_REF';
      end if;
    end if;

    if new.status in ('APPROVAL_REQUIRED', 'CANARY_ASSIMILATED', 'CANARY_DRAINING', 'CHAMPION_ACTIVE', 'SUPERSEDED') then
      if not new.license_and_tos_verified then
        raise exception 'UNVERIFIED_TOS_OR_LICENSE_BLOCKED';
      end if;
      if new.approval_bundle_sha256 is null
         or new.golden_sample_count < 100
         or new.eval_high_risk_total <= 0
         or new.challenger_harmonic_6d is null
         or new.baseline_harmonic_6d is null
         or new.score_quality < 0.8500 or new.score_comprehension < 0.8500
         or new.quality_delta is null or new.quality_delta < -0.0050
         or new.comprehension_delta is null or new.comprehension_delta < -0.0050
         or new.high_risk_fn_delta is null or new.high_risk_fn_delta > 0.0000 then
        raise exception 'SIX_AXIS_PARETO_GATE_FAILED';
      end if;
      v_min_required_harmonic := least(
        1.0000,
        round(new.baseline_harmonic_6d + least(0.0100, greatest(0.0000, (1.0000 - new.baseline_harmonic_6d) * 0.25)), 4)
      );
      if new.challenger_harmonic_6d < v_min_required_harmonic
         or (new.baseline_harmonic_6d < 1.0000 and new.challenger_harmonic_6d <= new.baseline_harmonic_6d) then
        raise exception 'SIX_AXIS_PARETO_GATE_FAILED';
      end if;
      if new.status in ('CANARY_ASSIMILATED', 'CANARY_DRAINING', 'CHAMPION_ACTIVE', 'SUPERSEDED')
         and (new.requires_paid_contract or new.touches_sanctuary or new.sends_user_data_external)
         and (not new.human_approved_by_owner or new.approved_bundle_sha256 is distinct from new.approval_bundle_sha256) then
        raise exception 'OWNER_APPROVAL_REQUIRED_FOR_PAID_SANCTUARY_OR_EXTERNAL_DATA';
      end if;
    end if;

    if tg_op = 'UPDATE' then
      if new.status = old.status then
        if expected_approve_tok is null or current_setting('tier4.owner_approval_rpc_token', true) is distinct from expected_approve_tok then
          raise exception 'NOOP_OR_UNAUTHORIZED_DIRECT_FRONTIER_UPDATE';
        end if;
      elsif old.status = 'BENCHMARK_APPROVAL_REQUIRED' and new.status = 'SANDBOX_BENCHMARKING' then
        if expected_bench_approve_tok is null or current_setting('tier4.owner_approval_rpc_token', true) is distinct from expected_bench_approve_tok then
          raise exception 'PAID_BENCHMARK_REQUIRES_OWNER_APPROVAL_RPC';
        end if;
      elsif old.status in ('INTAKE', 'SANDBOX_BENCHMARKING') and new.status in ('SANDBOX_BENCHMARKING', 'FROZEN_DROP', 'REJECTED_WITH_REOPEN', 'APPROVAL_REQUIRED', 'CANARY_ASSIMILATED') then
        expected_mut_tok := encode(sha256(s || convert_to(':frontier_route:' || new.assimilation_id || ':' || new.status || ':' || tx_stamp, 'UTF8')), 'hex');
        if current_setting('tier4.frontier_rpc_token', true) is distinct from expected_mut_tok then
          raise exception 'USE_SUBMIT_FRONTIER_BENCHMARK_RPC';
        end if;
        if new.status = 'CANARY_ASSIMILATED' then
          new.canary_started_at := date_trunc('milliseconds', clock_timestamp());
          new.canary_draining_at := null;
          new.canary_live_sample_count := 0;
          new.canary_error_rate := null;
        end if;
      elsif old.status in ('APPROVAL_REQUIRED', 'CANARY_ASSIMILATED', 'CANARY_DRAINING', 'BENCHMARK_APPROVAL_REQUIRED')
            and new.status in ('CANARY_ASSIMILATED', 'CANARY_DRAINING', 'SANDBOX_BENCHMARKING', 'REJECTED_WITH_REOPEN') then
        expected_mut_tok := encode(sha256(s || convert_to(':frontier_route:' || new.assimilation_id || ':' || new.status || ':' || tx_stamp, 'UTF8')), 'hex');
        if current_setting('tier4.frontier_rpc_token', true) is distinct from expected_mut_tok then
          raise exception 'USE_FRONTIER_ROUTE_OR_RESET_RPC';
        end if;
        if new.status = 'CANARY_ASSIMILATED' and old.status = 'APPROVAL_REQUIRED' then
          new.canary_started_at := date_trunc('milliseconds', clock_timestamp());
          new.canary_draining_at := null;
          new.canary_live_sample_count := 0;
          new.canary_error_rate := null;
        elsif new.status = 'CANARY_DRAINING' and old.status in ('CANARY_ASSIMILATED', 'CANARY_DRAINING') then
          new.canary_started_at := old.canary_started_at;
          new.canary_draining_at := coalesce(old.canary_draining_at, date_trunc('milliseconds', clock_timestamp()));
        elsif new.status = 'SANDBOX_BENCHMARKING' then
          new.human_approved_by_owner := false;
          new.approved_bundle_sha256 := null;
          new.canary_started_at := null;
          new.canary_draining_at := null;
          new.canary_live_sample_count := 0;
          new.canary_error_rate := null;
        end if;
      elsif new.status = 'CHAMPION_ACTIVE' then
        expected_promote_tok := encode(sha256(s || convert_to(':frontier_promote:' || new.assimilation_id || ':' || tx_stamp, 'UTF8')), 'hex');
        expected_restore_tok := encode(sha256(s || convert_to(':frontier_restore_prev:' || new.assimilation_id || ':' || tx_stamp, 'UTF8')), 'hex');
        if current_setting('tier4.frontier_rpc_token', true) = expected_promote_tok then
          if old.status not in ('CANARY_ASSIMILATED', 'CANARY_DRAINING') or old.canary_started_at is null or new.previous_champion_ref is null then
            raise exception 'CHAMPION_REQUIRES_CANARY_STAGE_AND_PREV_REF';
          end if;
          if exists (
            select 1 from engine.synk_decision_traces dt
             where dt.frontier_assimilation_id = new.assimilation_id
               and dt.created_at >= old.canary_started_at
               and not exists (
                 select 1 from engine.synk_frontier_canary_observations o
                  where o.assimilation_id = new.assimilation_id
                    and o.trace_id = dt.trace_id
                    and o.canary_started_at = old.canary_started_at
               )
          ) then
            raise exception 'UNRESOLVED_INFLIGHT_FRONTIER_TRACES_REMAIN';
          end if;
          select count(*)::integer, count(*) filter (where is_error)::integer
            into v_obs_total, v_obs_err
            from engine.synk_frontier_canary_observations
           where assimilation_id = new.assimilation_id
             and canary_started_at = old.canary_started_at
             and observed_at >= old.canary_started_at;
          if v_obs_total < 100 then
            raise exception 'INSUFFICIENT_FRONTIER_CANARY_OBSERVATIONS';
          end if;
          if (v_obs_err * 100) > (v_obs_total * 2) then
            raise exception 'FRONTIER_CANARY_ERROR_RATE_EXCEEDED';
          end if;
          select count(*)::integer, count(*) filter (where is_error)::integer
            into v_recent5_total, v_recent5_err
            from (
              select is_error from engine.synk_frontier_canary_observations
               where assimilation_id = new.assimilation_id
                 and canary_started_at = old.canary_started_at
                 and observed_at >= old.canary_started_at
               order by observed_at desc, trace_id desc limit 5
            ) r5;
          if v_recent5_total = 5 and v_recent5_err = 5 then
            raise exception 'FRONTIER_CANARY_CONSECUTIVE_FAILURE_TRIPPED';
          end if;
          v_obs_rate := round(v_obs_err::numeric / v_obs_total::numeric, 5);
          new.canary_started_at := old.canary_started_at;
          new.canary_draining_at := coalesce(old.canary_draining_at, date_trunc('milliseconds', clock_timestamp()));
          new.canary_live_sample_count := v_obs_total;
          new.canary_error_rate := v_obs_rate;
        elsif current_setting('tier4.frontier_rpc_token', true) = expected_restore_tok then
          if old.status <> 'SUPERSEDED' then
            raise exception 'RESTORE_REQUIRES_SUPERSEDED_CHAMPION';
          end if;
          new.canary_started_at := old.canary_started_at;
          new.canary_draining_at := old.canary_draining_at;
          new.canary_live_sample_count := old.canary_live_sample_count;
          new.canary_error_rate := old.canary_error_rate;
        else
          raise exception 'USE_PROMOTE_OR_ROLLBACK_FRONTIER_RPC';
        end if;
      elsif old.status = 'CHAMPION_ACTIVE' and new.status = 'SUPERSEDED' then
        expected_supersede_tok := encode(sha256(s || convert_to(':frontier_supersede:' || new.assimilation_id || ':' || tx_stamp, 'UTF8')), 'hex');
        if current_setting('tier4.frontier_rpc_token', true) is distinct from expected_supersede_tok then
          raise exception 'USE_PROMOTE_FRONTIER_RPC_TO_SUPERSEDE';
        end if;
      elsif old.status in ('CANARY_ASSIMILATED', 'CANARY_DRAINING', 'CHAMPION_ACTIVE') and new.status = 'ROLLED_BACK' then
        expected_rollback_tok := encode(sha256(s || convert_to(':frontier_rollback:' || new.assimilation_id || ':' || tx_stamp, 'UTF8')), 'hex');
        if current_setting('tier4.frontier_rpc_token', true) is distinct from expected_rollback_tok then
          raise exception 'USE_ROLLBACK_FRONTIER_RPC';
        end if;
      else
        raise exception 'ILLEGAL_FRONTIER_STATE_TRANSITION:%->%', old.status, new.status;
      end if;
    end if;

    new.updated_at := clock_timestamp();
    return new;
  end
  $front_guard$;

  create trigger synk_frontier_assimilations_guard
    before insert or update on engine.synk_frontier_assimilations
    for each row execute function engine.synk_guard_frontier_assimilation();

  create function engine.register_frontier_candidate(
    p_assimilation_id text,
    p_tech_domain text,
    p_business_unit text,
    p_target_task_signature text,
    p_candidate_name text,
    p_candidate_provider_id text,
    p_source_url text,
    p_proven_method_anchor text,
    p_is_frozen_drop boolean default false,
    p_requires_paid_benchmark boolean default false
  ) returns text language plpgsql security definer set search_path = '' as $front_reg$
  declare
    v_kst_day text;
    v_init_status text;
    s bytea := engine._require_lineage_salt('tier4_context_hmac_salt');
    tok text;
  begin
    if current_setting('transaction_isolation') <> 'read committed' then
      raise exception 'TIER4_REQUIRES_READ_COMMITTED_ISOLATION';
    end if;
    if p_is_frozen_drop is null or p_requires_paid_benchmark is null then
      raise exception 'MISSING_FRONTIER_REGISTER_FLAGS';
    end if;
    if p_is_frozen_drop then
      v_init_status := 'FROZEN_DROP';
    elsif p_requires_paid_benchmark then
      v_kst_day := engine._acquire_autonomy_daily_lock();
      perform engine._reserve_daily_owner_briefing_slot('FRONTIER', p_assimilation_id, 'pre_bench_paid', v_kst_day);
      v_init_status := 'BENCHMARK_APPROVAL_REQUIRED';
    else
      v_init_status := 'SANDBOX_BENCHMARKING';
    end if;
    tok := encode(sha256(s || convert_to(':frontier_register:' || coalesce(p_assimilation_id, '') || ':' || engine._tier4_write_tx_stamp(), 'UTF8')), 'hex');
    perform set_config('tier4.frontier_rpc_token', tok, true);
    insert into engine.synk_frontier_assimilations(
      assimilation_id, tech_domain, business_unit, target_task_signature, candidate_name, candidate_provider_id,
      source_url, proven_method_anchor, requires_paid_benchmark, status
    ) values (
      p_assimilation_id, p_tech_domain, p_business_unit, p_target_task_signature, p_candidate_name, p_candidate_provider_id,
      p_source_url, p_proven_method_anchor, p_requires_paid_benchmark, v_init_status
    );
    perform set_config('tier4.frontier_rpc_token', '', true);
    return p_assimilation_id;
  end
  $front_reg$;

  -- 6축 점수 4자리 선반올림 일치 + 현행 활성 챔피언 미탐 건수 직접 재계산 + 외부 개인데이터 전송·유료·성역 3종 승인 라우팅 RPC
  create function engine.submit_frontier_benchmark_and_route(
    p_assimilation_id text,
    p_benchmark_sha256 text,
    p_license_and_tos_verified boolean,
    p_distillation_allowed boolean,
    p_requires_paid_contract boolean,
    p_touches_sanctuary boolean,
    p_sends_user_data_external boolean,
    p_golden_sample_count integer,
    p_eval_high_risk_total integer,
    p_challenger_high_risk_fn_count integer,
    p_initial_baseline_high_risk_fn_count integer,
    p_score_efficiency numeric,
    p_score_quality numeric,
    p_score_speed numeric,
    p_score_intelligence numeric,
    p_score_fitness numeric,
    p_score_comprehension numeric,
    p_initial_baseline_harmonic numeric,
    p_initial_quality_delta numeric,
    p_initial_comprehension_delta numeric,
    p_reopen_trigger jsonb default null
  ) returns jsonb language plpgsql security definer set search_path = '' as $front_sub$
  declare
    v_domain text;
    v_sig text;
    kst_day text;
    champ engine.synk_frontier_assimilations%rowtype;
    has_champ boolean := false;
    tgt engine.synk_frontier_assimilations%rowtype;
    r record;
    s_eff numeric(5,4);
    s_qual numeric(5,4);
    s_spd numeric(5,4);
    s_int numeric(5,4);
    s_fit numeric(5,4);
    s_comp numeric(5,4);
    v_base_id text;
    v_base_h numeric(5,4);
    v_base_fn integer;
    v_q_delta numeric(6,4);
    v_c_delta numeric(6,4);
    v_fn_delta numeric(6,4);
    v_chall_h numeric(5,4);
    v_min_req numeric(5,4);
    v_bundle_sha text;
    v_next_status text;
    s bytea := engine._require_lineage_salt('tier4_context_hmac_salt');
    tok text;
  begin
    if current_setting('transaction_isolation') <> 'read committed' then
      raise exception 'TIER4_REQUIRES_READ_COMMITTED_ISOLATION';
    end if;
    if p_assimilation_id is null
       or p_benchmark_sha256 is null or p_benchmark_sha256 !~ '^[a-f0-9]{64}$'
       or p_license_and_tos_verified is null or p_distillation_allowed is null
       or p_requires_paid_contract is null or p_touches_sanctuary is null or p_sends_user_data_external is null
       or p_golden_sample_count is null or p_golden_sample_count < 0
       or p_eval_high_risk_total is null or p_eval_high_risk_total <= 0
       or p_challenger_high_risk_fn_count is null or p_challenger_high_risk_fn_count < 0 or p_challenger_high_risk_fn_count > p_eval_high_risk_total
       or p_score_efficiency is null or p_score_efficiency = 'NaN'::numeric
       or p_score_quality is null or p_score_quality = 'NaN'::numeric
       or p_score_speed is null or p_score_speed = 'NaN'::numeric
       or p_score_intelligence is null or p_score_intelligence = 'NaN'::numeric
       or p_score_fitness is null or p_score_fitness = 'NaN'::numeric
       or p_score_comprehension is null or p_score_comprehension = 'NaN'::numeric then
      raise exception 'INVALID_OR_NULL_FRONTIER_BENCHMARK_ARGS';
    end if;

    s_eff := round(p_score_efficiency, 4);
    s_qual := round(p_score_quality, 4);
    s_spd := round(p_score_speed, 4);
    s_int := round(p_score_intelligence, 4);
    s_fit := round(p_score_fitness, 4);
    s_comp := round(p_score_comprehension, 4);
    if s_eff <= 0 or s_eff > 1 or s_qual <= 0 or s_qual > 1 or s_spd <= 0 or s_spd > 1
       or s_int <= 0 or s_int > 1 or s_fit <= 0 or s_fit > 1 or s_comp <= 0 or s_comp > 1 then
      raise exception 'INVALID_FRONTIER_BENCHMARK_SCORES';
    end if;

    select tech_domain, target_task_signature into v_domain, v_sig
      from engine.synk_frontier_assimilations where assimilation_id = p_assimilation_id;
    if not found then raise exception 'ASSIMILATION_NOT_FOUND'; end if;

    if p_requires_paid_contract or p_touches_sanctuary or p_sends_user_data_external then
      kst_day := engine._acquire_autonomy_daily_lock();
    end if;
    perform pg_advisory_xact_lock(hashtextextended('tier4-frontier-slot:' || v_domain || ':' || v_sig, 0));

    for r in
      select * from engine.synk_frontier_assimilations
       where assimilation_id = p_assimilation_id
          or (tech_domain = v_domain and target_task_signature = v_sig and status = 'CHAMPION_ACTIVE')
       order by assimilation_id for update
    loop
      if r.assimilation_id = p_assimilation_id then
        tgt := r;
      elsif r.status = 'CHAMPION_ACTIVE' then
        champ := r;
        has_champ := true;
      end if;
    end loop;

    if tgt.status not in ('INTAKE', 'SANDBOX_BENCHMARKING') then
      raise exception 'BENCHMARK_SUBMIT_REQUIRES_INTAKE_OR_SANDBOX_STATE';
    end if;
    if tgt.requires_paid_benchmark and not tgt.benchmark_approved_by_owner then
      raise exception 'PAID_BENCHMARK_REQUIRES_OWNER_PRE_APPROVAL';
    end if;

    if has_champ then
      if champ.eval_high_risk_total <> p_eval_high_risk_total then
        raise exception 'HIGH_RISK_EVAL_DENOMINATOR_MISMATCH_WITH_CHAMPION';
      end if;
      v_base_id := champ.assimilation_id;
      v_base_h := champ.challenger_harmonic_6d;
      v_base_fn := champ.challenger_high_risk_fn_count;
      v_q_delta := s_qual - champ.score_quality;
      v_c_delta := s_comp - champ.score_comprehension;
    else
      if p_initial_baseline_harmonic is null or p_initial_baseline_harmonic = 'NaN'::numeric or p_initial_baseline_harmonic not between 0 and 1
         or p_initial_quality_delta is null or p_initial_quality_delta = 'NaN'::numeric or p_initial_quality_delta not between -1 and 1
         or p_initial_comprehension_delta is null or p_initial_comprehension_delta = 'NaN'::numeric or p_initial_comprehension_delta not between -1 and 1
         or p_initial_baseline_high_risk_fn_count is null or p_initial_baseline_high_risk_fn_count < 0 or p_initial_baseline_high_risk_fn_count > p_eval_high_risk_total then
        raise exception 'INVALID_INITIAL_FRONTIER_BASELINE_ARGS';
      end if;
      v_base_id := 'INITIAL_BASELINE';
      v_base_h := round(p_initial_baseline_harmonic, 4);
      v_base_fn := p_initial_baseline_high_risk_fn_count;
      v_q_delta := round(p_initial_quality_delta, 4);
      v_c_delta := round(p_initial_comprehension_delta, 4);
    end if;

    v_fn_delta := round((p_challenger_high_risk_fn_count - v_base_fn)::numeric / p_eval_high_risk_total::numeric, 4);
    v_chall_h := round(6.0 / ((1.0/s_eff)+(1.0/s_qual)+(1.0/s_spd)+(1.0/s_int)+(1.0/s_fit)+(1.0/s_comp)), 4);
    v_min_req := least(1.0000, round(v_base_h + least(0.0100, greatest(0.0000, (1.0000 - v_base_h) * 0.25)), 4));

    v_bundle_sha := encode(sha256(convert_to(
      tgt.assimilation_id || '|' || tgt.tech_domain || '|' || tgt.business_unit || '|' || tgt.target_task_signature || '|'
      || tgt.candidate_name || '|' || tgt.candidate_provider_id || '|' || tgt.source_url || '|' || tgt.proven_method_anchor || '|'
      || v_base_id || '|' || p_license_and_tos_verified::text || '|' || p_distillation_allowed::text || '|'
      || p_requires_paid_contract::text || '|' || p_touches_sanctuary::text || '|' || p_sends_user_data_external::text || '|'
      || p_golden_sample_count::text || '|' || p_eval_high_risk_total::text || '|' || p_challenger_high_risk_fn_count::text || '|'
      || s_eff::text || '|' || s_qual::text || '|' || s_spd::text || '|' || s_int::text || '|' || s_fit::text || '|' || s_comp::text || '|'
      || v_base_h::text || '|' || v_chall_h::text || '|' || v_q_delta::text || '|' || v_c_delta::text || '|' || v_fn_delta::text || '|'
      || p_benchmark_sha256,
      'UTF8'
    )), 'hex');

    if not p_license_and_tos_verified
       or p_golden_sample_count < 100
       or s_qual < 0.8500 or s_comp < 0.8500
       or v_q_delta < -0.0050 or v_c_delta < -0.0050
       or p_challenger_high_risk_fn_count > v_base_fn or v_fn_delta > 0.0000
       or v_chall_h < v_min_req or (v_base_h < 1.0000 and v_chall_h <= v_base_h) then
      v_next_status := 'REJECTED_WITH_REOPEN';
    elsif p_requires_paid_contract or p_touches_sanctuary or p_sends_user_data_external then
      perform engine._reserve_daily_owner_briefing_slot('FRONTIER', p_assimilation_id, v_bundle_sha, kst_day);
      v_next_status := 'APPROVAL_REQUIRED';
    else
      v_next_status := 'CANARY_ASSIMILATED';
    end if;

    tok := encode(sha256(s || convert_to(':frontier_route:' || p_assimilation_id || ':' || v_next_status || ':' || engine._tier4_write_tx_stamp(), 'UTF8')), 'hex');
    perform set_config('tier4.frontier_rpc_token', tok, true);
    update engine.synk_frontier_assimilations
       set baseline_champion_id = v_base_id,
           benchmark_sha256 = p_benchmark_sha256,
           license_and_tos_verified = p_license_and_tos_verified,
           distillation_allowed = p_distillation_allowed,
           requires_paid_contract = p_requires_paid_contract,
           touches_sanctuary = p_touches_sanctuary,
           sends_user_data_external = p_sends_user_data_external,
           golden_sample_count = p_golden_sample_count,
           eval_high_risk_total = p_eval_high_risk_total,
           challenger_high_risk_fn_count = p_challenger_high_risk_fn_count,
           score_efficiency = s_eff,
           score_quality = s_qual,
           score_speed = s_spd,
           score_intelligence = s_int,
           score_fitness = s_fit,
           score_comprehension = s_comp,
           baseline_harmonic_6d = v_base_h,
           quality_delta = v_q_delta,
           comprehension_delta = v_c_delta,
           high_risk_fn_delta = v_fn_delta,
           reopen_trigger = case when v_next_status = 'REJECTED_WITH_REOPEN' then p_reopen_trigger else null end,
           status = v_next_status
     where assimilation_id = p_assimilation_id;
    perform set_config('tier4.frontier_rpc_token', '', true);

    return jsonb_build_object('ok', true, 'assimilation_id', p_assimilation_id, 'status', v_next_status, 'baseline_champion_id', v_base_id, 'challenger_harmonic_6d', v_chall_h, 'approval_bundle_sha256', v_bundle_sha);
  end
  $front_sub$;

  -- 법인 소유자 승인 완료 후 현행 챔피언 불변을 재확인하고 카나리를 개시하는 RPC
  create function engine.start_approved_frontier_canary(p_assimilation_id text) returns jsonb
  language plpgsql security definer set search_path = '' as $front_can$
  declare
    v_domain text;
    v_sig text;
    v_cur_champ text := 'INITIAL_BASELINE';
    tgt engine.synk_frontier_assimilations%rowtype;
    r record;
    s bytea := engine._require_lineage_salt('tier4_context_hmac_salt');
    tok text;
  begin
    if current_setting('transaction_isolation') <> 'read committed' then
      raise exception 'TIER4_REQUIRES_READ_COMMITTED_ISOLATION';
    end if;
    if p_assimilation_id is null then
      raise exception 'NULL_ASSIMILATION_ID';
    end if;
    select tech_domain, target_task_signature into v_domain, v_sig
      from engine.synk_frontier_assimilations where assimilation_id = p_assimilation_id;
    if not found then raise exception 'ASSIMILATION_NOT_FOUND'; end if;

    perform pg_advisory_xact_lock(hashtextextended('tier4-frontier-slot:' || v_domain || ':' || v_sig, 0));
    for r in
      select * from engine.synk_frontier_assimilations
       where assimilation_id = p_assimilation_id
          or (tech_domain = v_domain and target_task_signature = v_sig and status = 'CHAMPION_ACTIVE')
       order by assimilation_id for update
    loop
      if r.assimilation_id = p_assimilation_id then tgt := r;
      elsif r.status = 'CHAMPION_ACTIVE' then v_cur_champ := r.assimilation_id;
      end if;
    end loop;

    if tgt.status = 'CANARY_ASSIMILATED' then
      return jsonb_build_object('ok', true, 'status', 'CANARY_ASSIMILATED', 'idempotent_replay', true);
    end if;
    if tgt.status <> 'APPROVAL_REQUIRED' then
      raise exception 'START_CANARY_REQUIRES_APPROVAL_REQUIRED_STATE';
    end if;
    if tgt.baseline_champion_id <> v_cur_champ then
      raise exception 'STALE_BASELINE_CHAMPION_REBENCHMARK_REQUIRED';
    end if;

    tok := encode(sha256(s || convert_to(':frontier_route:' || p_assimilation_id || ':CANARY_ASSIMILATED:' || engine._tier4_write_tx_stamp(), 'UTF8')), 'hex');
    perform set_config('tier4.frontier_rpc_token', tok, true);
    update engine.synk_frontier_assimilations set status = 'CANARY_ASSIMILATED' where assimilation_id = p_assimilation_id;
    perform set_config('tier4.frontier_rpc_token', '', true);
    return jsonb_build_object('ok', true, 'status', 'CANARY_ASSIMILATED', 'idempotent_replay', false);
  end
  $front_can$;

  -- 기준 챔피언이 변경된 스테일 후보의 재벤치마크 복귀(승인·카나리 초기화), 소유자 반려 종료, 카나리 드레인 전환 전용 RPC
  create function engine.reset_or_reject_frontier_candidate(
    p_assimilation_id text,
    p_action text,
    p_reason text default null
  ) returns jsonb language plpgsql security definer set search_path = '' as $front_rst$
  declare
    v_domain text;
    v_sig text;
    tgt engine.synk_frontier_assimilations%rowtype;
    v_next text;
    s bytea := engine._require_lineage_salt('tier4_context_hmac_salt');
    tok text;
  begin
    if current_setting('transaction_isolation') <> 'read committed' then
      raise exception 'TIER4_REQUIRES_READ_COMMITTED_ISOLATION';
    end if;
    if p_assimilation_id is null or p_action not in ('REBENCHMARK', 'REJECT', 'DRAIN') then
      raise exception 'INVALID_FRONTIER_RESET_ACTION';
    end if;
    select tech_domain, target_task_signature into v_domain, v_sig
      from engine.synk_frontier_assimilations where assimilation_id = p_assimilation_id;
    if not found then raise exception 'ASSIMILATION_NOT_FOUND'; end if;

    perform pg_advisory_xact_lock(hashtextextended('tier4-frontier-slot:' || v_domain || ':' || v_sig, 0));
    select * into tgt from engine.synk_frontier_assimilations where assimilation_id = p_assimilation_id for update;

    if p_action = 'DRAIN' then
      if tgt.status = 'CANARY_DRAINING' then
        return jsonb_build_object('ok', true, 'status', 'CANARY_DRAINING', 'idempotent_replay', true);
      end if;
      if tgt.status <> 'CANARY_ASSIMILATED' then
        raise exception 'DRAIN_REQUIRES_CANARY_ASSIMILATED_STATE';
      end if;
      v_next := 'CANARY_DRAINING';
    elsif p_action = 'REBENCHMARK' then
      if tgt.status = 'SANDBOX_BENCHMARKING' then
        return jsonb_build_object('ok', true, 'status', 'SANDBOX_BENCHMARKING', 'idempotent_replay', true);
      end if;
      if tgt.status not in ('APPROVAL_REQUIRED', 'CANARY_ASSIMILATED', 'CANARY_DRAINING') then
        raise exception 'REBENCHMARK_REQUIRES_PENDING_OR_CANARY_STATE';
      end if;
      v_next := 'SANDBOX_BENCHMARKING';
    else
      if tgt.status = 'REJECTED_WITH_REOPEN' then
        return jsonb_build_object('ok', true, 'status', 'REJECTED_WITH_REOPEN', 'idempotent_replay', true);
      end if;
      if tgt.status not in ('BENCHMARK_APPROVAL_REQUIRED', 'APPROVAL_REQUIRED') then
        raise exception 'REJECT_REQUIRES_APPROVAL_WAITING_STATE';
      end if;
      v_next := 'REJECTED_WITH_REOPEN';
    end if;

    tok := encode(sha256(s || convert_to(':frontier_route:' || p_assimilation_id || ':' || v_next || ':' || engine._tier4_write_tx_stamp(), 'UTF8')), 'hex');
    perform set_config('tier4.frontier_rpc_token', tok, true);
    update engine.synk_frontier_assimilations
       set status = v_next,
           rollback_reason = case when v_next = 'REJECTED_WITH_REOPEN' then left(coalesce(nullif(trim(p_reason), ''), 'owner_or_stale_rejected'), 240) else rollback_reason end
     where assimilation_id = p_assimilation_id;
    perform set_config('tier4.frontier_rpc_token', '', true);
    return jsonb_build_object('ok', true, 'assimilation_id', p_assimilation_id, 'status', v_next, 'idempotent_replay', false);
  end
  $front_rst$;

  create table engine.synk_autonomy_cycles (
    cycle_id text primary key check (cycle_id ~ '^[0-9]{6}-(SHIFT|ARTIST|CONTENTS|ACADEMY|LIFE|MARKETING|ALL)-[a-z0-9-]{2,80}$'),
    cycle_kind text not null
      check (cycle_kind in ('DEPT_UPGRADE', 'SYSTEM_SELF_OPTIMIZE', 'TECH_ASSIMILATION_ROLLOUT', 'D14_REACTION_FOLLOWUP')),
    business_unit text not null
      check (business_unit in ('SHIFT', 'ARTIST', 'CONTENTS', 'ACADEMY', 'LIFE', 'MARKETING', 'CORE_OPS')),
    card_size text not null default '작음' check (card_size in ('작음', '중간', '큼')),
    root_trace_id uuid,
    spec_fingerprint text not null check (spec_fingerprint ~ '^[a-f0-9]{12,64}$'),
    comprehension_preflight_score numeric(5,4) not null
      check (comprehension_preflight_score <> 'NaN'::numeric and comprehension_preflight_score between 0 and 1),
    touches_sanctuary boolean not null default false,
    owner_approved boolean not null default false,
    approved_spec_fingerprint text check (approved_spec_fingerprint is null or approved_spec_fingerprint ~ '^[a-f0-9]{12,64}$'),
    status text not null default 'PLANNED'
      check (status in ('PLANNED', 'PREFLIGHT_BLOCKED', 'APPROVAL_REQUIRED', 'CANCELLED', 'BUILDING', 'REVIEWING', 'DEPLOYED_OBSERVING', 'D14_EXPAND', 'D14_MODIFY', 'D14_DEPRECATE', 'ROLLED_BACK')),
    started_unmanned boolean,
    first_building_at timestamptz,
    created_at timestamptz not null default clock_timestamp(),
    updated_at timestamptz not null default clock_timestamp(),
    constraint synk_autonomy_cycle_unit_prefix_c19 check (
      (business_unit = 'CORE_OPS' and split_part(cycle_id, '-', 2) = 'ALL')
      or (business_unit <> 'CORE_OPS' and split_part(cycle_id, '-', 2) = business_unit)
    ),
    constraint synk_autonomy_cycle_active_invariants_c19 check (
      status in ('PLANNED', 'PREFLIGHT_BLOCKED', 'APPROVAL_REQUIRED', 'CANCELLED')
      or (
        first_building_at is not null
        and started_unmanned is not null
        and comprehension_preflight_score >= 0.8500
        and ((card_size <> '큼' and not touches_sanctuary) or (owner_approved = true and approved_spec_fingerprint = spec_fingerprint))
      )
    )
  );

  create function engine.synk_guard_autonomy_cycle() returns trigger
  language plpgsql security definer set search_path = '' as $cycle_guard$
  declare
    s bytea := engine._require_lineage_salt('tier4_context_hmac_salt');
    tx_stamp text := engine._tier4_write_tx_stamp();
    expected_approve_tok text := null;
    expected_rpc_tok text;
  begin
    if new.owner_approved and (tg_op = 'INSERT' or not old.owner_approved
       or new.approved_spec_fingerprint is distinct from old.approved_spec_fingerprint) then
      expected_approve_tok := encode(sha256(s || convert_to(':owner_approve:CYCLE:' || new.cycle_id || ':' || new.spec_fingerprint || ':' || tx_stamp, 'UTF8')), 'hex');
      if current_setting('tier4.owner_approval_rpc_token', true) is distinct from expected_approve_tok then
        raise exception 'DIRECT_OWNER_APPROVAL_FLAG_FORBIDDEN';
      end if;
      new.approved_spec_fingerprint := new.spec_fingerprint;
    end if;

    if tg_op = 'INSERT' then
      expected_rpc_tok := encode(sha256(s || convert_to(':cycle_register:' || new.cycle_id || ':' || tx_stamp, 'UTF8')), 'hex');
      if current_setting('tier4.autonomy_cycle_rpc_token', true) is distinct from expected_rpc_tok then
        raise exception 'USE_REGISTER_AUTONOMY_CYCLE_RPC';
      end if;
      if new.status not in ('PLANNED', 'PREFLIGHT_BLOCKED', 'APPROVAL_REQUIRED') then
        raise exception 'INITIAL_CYCLE_STATUS_FORBIDDEN';
      end if;
      if (new.card_size = '큼' or new.touches_sanctuary) and new.status = 'PLANNED' and not new.owner_approved then
        raise exception 'UNAPPROVED_LARGE_OR_SANCTUARY_CANNOT_ENTER_PLANNED';
      end if;
      new.created_at := clock_timestamp();
      new.first_building_at := null;
      new.started_unmanned := null;
    else
      new.created_at := old.created_at;
      if old.status = 'CANCELLED' then
        raise exception 'CANCELLED_AUTONOMY_CYCLE_IMMUTABLE';
      end if;
      if old.first_building_at is not null then
        new.first_building_at := old.first_building_at;
        new.started_unmanned := old.started_unmanned;
      end if;

      if new.status = old.status and expected_approve_tok is not null
         and current_setting('tier4.owner_approval_rpc_token', true) = expected_approve_tok then
        null;
      elsif old.status = 'APPROVAL_REQUIRED' and new.status = 'PLANNED' and expected_approve_tok is not null
            and current_setting('tier4.owner_approval_rpc_token', true) = expected_approve_tok then
        null;
      else
        expected_rpc_tok := encode(sha256(s || convert_to(':cycle_transition:' || new.cycle_id || ':' || new.status || ':' || tx_stamp, 'UTF8')), 'hex');
        if current_setting('tier4.autonomy_cycle_rpc_token', true) is distinct from expected_rpc_tok then
          raise exception 'USE_TRANSITION_AUTONOMY_CYCLE_RPC';
        end if;
        if not (
          (old.status = 'PREFLIGHT_BLOCKED' and new.status in ('PREFLIGHT_BLOCKED', 'PLANNED', 'APPROVAL_REQUIRED', 'CANCELLED'))
          or (old.status = 'PLANNED' and new.status in ('PLANNED', 'PREFLIGHT_BLOCKED', 'APPROVAL_REQUIRED', 'BUILDING', 'CANCELLED'))
          or (old.status = 'APPROVAL_REQUIRED' and new.status = 'CANCELLED')
          or (old.status = 'BUILDING' and new.status in ('REVIEWING', 'ROLLED_BACK'))
          or (old.status = 'REVIEWING' and new.status in ('BUILDING', 'DEPLOYED_OBSERVING', 'ROLLED_BACK'))
          or (old.status = 'DEPLOYED_OBSERVING' and new.status in ('D14_EXPAND', 'D14_MODIFY', 'D14_DEPRECATE', 'ROLLED_BACK'))
        ) then
          raise exception 'ILLEGAL_AUTONOMY_CYCLE_TRANSITION:%->%', old.status, new.status;
        end if;
      end if;

      if (old.first_building_at is not null or new.status in ('BUILDING', 'REVIEWING', 'DEPLOYED_OBSERVING', 'D14_EXPAND', 'D14_MODIFY', 'D14_DEPRECATE', 'ROLLED_BACK'))
         and (new.cycle_kind is distinct from old.cycle_kind
              or new.business_unit is distinct from old.business_unit
              or new.card_size is distinct from old.card_size
              or new.spec_fingerprint is distinct from old.spec_fingerprint
              or new.touches_sanctuary is distinct from old.touches_sanctuary
              or new.comprehension_preflight_score < 0.8500
              or (old.owner_approved and not new.owner_approved)) then
        raise exception 'IMMUTABLE_CYCLE_SPEC_AFTER_BUILD_START';
      end if;
      if old.first_building_at is null
         and (new.cycle_kind is distinct from old.cycle_kind
              or new.business_unit is distinct from old.business_unit
              or new.card_size is distinct from old.card_size
              or new.spec_fingerprint is distinct from old.spec_fingerprint
              or new.touches_sanctuary is distinct from old.touches_sanctuary) then
        new.owner_approved := false;
        new.approved_spec_fingerprint := null;
      end if;
      if (new.card_size = '큼' or new.touches_sanctuary) and new.status = 'PLANNED' and not new.owner_approved then
        raise exception 'UNAPPROVED_LARGE_OR_SANCTUARY_CANNOT_ENTER_PLANNED';
      end if;
    end if;

    new.updated_at := clock_timestamp();
    return new;
  end
  $cycle_guard$;

  create trigger synk_autonomy_cycles_guard
    before insert or update on engine.synk_autonomy_cycles
    for each row execute function engine.synk_guard_autonomy_cycle();

  create function engine.register_autonomy_cycle(
    p_cycle_id text,
    p_cycle_kind text,
    p_business_unit text,
    p_card_size text,
    p_spec_fingerprint text,
    p_comprehension_preflight_score numeric,
    p_touches_sanctuary boolean,
    p_root_trace_id uuid default null
  ) returns jsonb language plpgsql security definer set search_path = '' as $cyc_reg$
  declare
    kst_day text;
    v_root_scope text;
    v_today_intakes integer;
    v_init_status text;
    s bytea := engine._require_lineage_salt('tier4_context_hmac_salt');
    tok text;
  begin
    if current_setting('transaction_isolation') <> 'read committed' then
      raise exception 'TIER4_REQUIRES_READ_COMMITTED_ISOLATION';
    end if;
    if p_cycle_id is null or p_cycle_kind is null or p_business_unit is null
       or p_card_size is null or p_touches_sanctuary is null or p_spec_fingerprint is null
       or p_comprehension_preflight_score is null or p_comprehension_preflight_score = 'NaN'::numeric
       or p_comprehension_preflight_score not between 0 and 1 then
      raise exception 'INVALID_REGISTER_AUTONOMY_CYCLE_ARGS';
    end if;
    if p_root_trace_id is not null then
      select actor_scope into v_root_scope from engine.synk_decision_traces where trace_id = p_root_trace_id;
      if not found or v_root_scope <> 'SYSTEM_INTERNAL' then
        raise exception 'CYCLE_ROOT_TRACE_MUST_BE_SYSTEM_INTERNAL';
      end if;
    end if;

    kst_day := engine._acquire_autonomy_daily_lock();

    select count(*)::integer into v_today_intakes
      from engine.synk_autonomy_cycles
     where to_char(created_at at time zone 'Asia/Seoul', 'YYYY-MM-DD') = kst_day;
    if v_today_intakes >= 20 then
      raise exception 'DAILY_AUTONOMY_INTAKE_CAP_EXCEEDED';
    end if;

    if p_comprehension_preflight_score < 0.8500 then
      v_init_status := 'PREFLIGHT_BLOCKED';
    elsif p_card_size = '큼' or p_touches_sanctuary then
      perform engine._reserve_daily_owner_briefing_slot('CYCLE', p_cycle_id, p_spec_fingerprint, kst_day);
      v_init_status := 'APPROVAL_REQUIRED';
    else
      v_init_status := 'PLANNED';
    end if;

    tok := encode(sha256(s || convert_to(':cycle_register:' || p_cycle_id || ':' || engine._tier4_write_tx_stamp(), 'UTF8')), 'hex');
    perform set_config('tier4.autonomy_cycle_rpc_token', tok, true);
    insert into engine.synk_autonomy_cycles(
      cycle_id, cycle_kind, business_unit, card_size, root_trace_id, spec_fingerprint,
      comprehension_preflight_score, touches_sanctuary, status
    ) values (
      p_cycle_id, p_cycle_kind, p_business_unit, p_card_size, p_root_trace_id, p_spec_fingerprint,
      round(p_comprehension_preflight_score, 4), p_touches_sanctuary, v_init_status
    );
    perform set_config('tier4.autonomy_cycle_rpc_token', '', true);
    return jsonb_build_object('ok', true, 'cycle_id', p_cycle_id, 'status', v_init_status);
  end
  $cyc_reg$;

  create function engine.transition_autonomy_cycle(
    p_cycle_id text,
    p_next_status text,
    p_new_spec_fingerprint text default null,
    p_new_comprehension_score numeric default null
  ) returns jsonb language plpgsql security definer set search_path = '' as $cyc_tr$
  declare
    kst_day text;
    v_lock_ts timestamptz;
    c_rec engine.synk_autonomy_cycles%rowtype;
    v_eff_spec text;
    v_eff_score numeric(5,4);
    v_eff_approved boolean;
    v_first_build timestamptz;
    v_started_unmanned boolean;
    v_today_unmanned integer;
    v_today_self_opt integer;
    s bytea := engine._require_lineage_salt('tier4_context_hmac_salt');
    tok text;
  begin
    if current_setting('transaction_isolation') <> 'read committed' then
      raise exception 'TIER4_REQUIRES_READ_COMMITTED_ISOLATION';
    end if;
    if p_cycle_id is null or p_next_status is null
       or (p_new_comprehension_score is not null and (p_new_comprehension_score = 'NaN'::numeric or p_new_comprehension_score not between 0 and 1)) then
      raise exception 'INVALID_TRANSITION_CYCLE_ARGS';
    end if;

    kst_day := engine._acquire_autonomy_daily_lock();
    v_lock_ts := clock_timestamp();

    select * into c_rec from engine.synk_autonomy_cycles where cycle_id = p_cycle_id for update;
    if not found then raise exception 'AUTONOMY_CYCLE_NOT_FOUND'; end if;

    v_eff_spec := coalesce(p_new_spec_fingerprint, c_rec.spec_fingerprint);
    v_eff_score := round(coalesce(p_new_comprehension_score, c_rec.comprehension_preflight_score), 4);
    v_eff_approved := case when v_eff_spec is distinct from c_rec.spec_fingerprint then false else c_rec.owner_approved end;
    v_first_build := c_rec.first_building_at;
    v_started_unmanned := c_rec.started_unmanned;

    if p_next_status = 'PLANNED' and (c_rec.card_size = '큼' or c_rec.touches_sanctuary) and not v_eff_approved then
      raise exception 'LARGE_OR_SANCTUARY_MUST_ROUTE_TO_APPROVAL_REQUIRED';
    end if;

    if p_next_status = 'APPROVAL_REQUIRED' and (c_rec.status <> 'APPROVAL_REQUIRED' or v_eff_spec is distinct from c_rec.spec_fingerprint) then
      perform engine._reserve_daily_owner_briefing_slot('CYCLE', p_cycle_id, v_eff_spec, kst_day);
    elsif p_next_status = 'BUILDING' then
      if v_eff_score < 0.8500 then
        raise exception 'COMPREHENSION_PREFLIGHT_BELOW_THRESHOLD';
      end if;
      if (c_rec.card_size = '큼' or c_rec.touches_sanctuary)
         and (not v_eff_approved or c_rec.approved_spec_fingerprint is distinct from v_eff_spec) then
        raise exception 'LARGE_OR_SANCTUARY_CYCLE_REQUIRES_OWNER_APPROVAL';
      end if;
      if v_first_build is null then
        if to_char(v_lock_ts at time zone 'Asia/Seoul', 'YYYY-MM-DD') <> kst_day then
          v_lock_ts := (kst_day || ' 23:59:59.999+09')::timestamptz;
        end if;
        v_started_unmanned := (not v_eff_approved);
        if v_started_unmanned then
          select count(*)::integer,
                 count(*) filter (where cycle_kind = 'SYSTEM_SELF_OPTIMIZE')::integer
            into v_today_unmanned, v_today_self_opt
            from engine.synk_autonomy_cycles
           where first_building_at is not null
             and started_unmanned = true
             and to_char(first_building_at at time zone 'Asia/Seoul', 'YYYY-MM-DD') = kst_day;
          if v_today_unmanned >= 5 or (c_rec.cycle_kind = 'SYSTEM_SELF_OPTIMIZE' and v_today_self_opt >= 1) then
            raise exception 'DAILY_AUTONOMY_BUILD_CAP_EXCEEDED';
          end if;
        end if;
        v_first_build := v_lock_ts;
      end if;
    end if;

    tok := encode(sha256(s || convert_to(':cycle_transition:' || p_cycle_id || ':' || p_next_status || ':' || engine._tier4_write_tx_stamp(), 'UTF8')), 'hex');
    perform set_config('tier4.autonomy_cycle_rpc_token', tok, true);
    update engine.synk_autonomy_cycles
       set spec_fingerprint = v_eff_spec,
           comprehension_preflight_score = v_eff_score,
           first_building_at = v_first_build,
           started_unmanned = v_started_unmanned,
           status = p_next_status
     where cycle_id = p_cycle_id;
    perform set_config('tier4.autonomy_cycle_rpc_token', '', true);

    return jsonb_build_object('ok', true, 'cycle_id', p_cycle_id, 'status', p_next_status, 'first_building_at', v_first_build, 'started_unmanned', v_started_unmanned);
  end
  $cyc_tr$;

  -- 법인 단독 소유자 + 활성 director 세션 서명 검증 · 동일 지문 기승인 멱등 반환 · 사전 유료 벤치마크 승인(FRONTIER_BENCH) 지원 RPC
  create function engine.record_owner_autonomy_approval(
    p_target_kind text,
    p_target_id text,
    p_expected_fingerprint text,
    p_owner_user_id uuid,
    p_auth_user_id uuid,
    p_auth_session_id uuid,
    p_iat bigint,
    p_proof_issued_at bigint,
    p_approval_proof bytea
  ) returns void language plpgsql security definer set search_path = '' as $own_appr$
  declare
    acct engine.synk_accounts%rowtype;
    corp_owner_id uuid;
    v_staff_id uuid;
    a_rec engine.synk_frontier_assimilations%rowtype;
    c_rec engine.synk_autonomy_cycles%rowtype;
    s bytea := engine._require_lineage_salt('tier4_context_hmac_salt');
    tx_stamp text;
    tok text;
  begin
    if current_setting('transaction_isolation') <> 'read committed' then
      raise exception 'TIER4_REQUIRES_READ_COMMITTED_ISOLATION';
    end if;
    if p_target_kind not in ('FRONTIER', 'FRONTIER_BENCH', 'CYCLE') or p_target_id is null or p_expected_fingerprint is null or p_owner_user_id is null then
      raise exception 'INVALID_OWNER_APPROVAL_TARGET';
    end if;

    select * into acct from engine.synk_accounts where synk_user_id = p_owner_user_id for share;
    if not found or acct.status <> 'active' then
      raise exception 'OWNER_ACCOUNT_INACTIVE';
    end if;
    select owner_synk_user_id into corp_owner_id from engine.synk_corporate_sovereign_owner where singleton_key = true;
    if not found or corp_owner_id is distinct from p_owner_user_id then
      raise exception 'CORPORATE_SOVEREIGN_OWNER_REQUIRED';
    end if;

    perform engine._verify_tier4_auth_proof(
      'owner_autonomy_approve:' || p_target_kind || ':' || p_target_id || ':' || p_expected_fingerprint,
      p_owner_user_id, p_auth_user_id, p_auth_session_id, p_iat, p_proof_issued_at, p_approval_proof
    );

    select st.staff_id into v_staff_id
      from engine.synk_auth_links al
      join engine.staff st on st.auth_user_id = al.auth_user_id
     where al.synk_user_id = p_owner_user_id
       and al.auth_user_id = p_auth_user_id
       and st.active = true
       and st.role = 'director'
     limit 1;
    if v_staff_id is null then
      raise exception 'DIRECTOR_ROLE_REQUIRED_FOR_AUTONOMY_APPROVAL';
    end if;

    tx_stamp := engine._tier4_write_tx_stamp();

    if p_target_kind = 'FRONTIER_BENCH' then
      if p_expected_fingerprint <> 'pre_bench_paid' then
        raise exception 'INVALID_FRONTIER_BENCH_FINGERPRINT';
      end if;
      select * into a_rec from engine.synk_frontier_assimilations where assimilation_id = p_target_id for update;
      if not found then raise exception 'ASSIMILATION_NOT_FOUND'; end if;
      if a_rec.benchmark_approved_by_owner then
        return;
      end if;
      if a_rec.status <> 'BENCHMARK_APPROVAL_REQUIRED' then
        raise exception 'FRONTIER_BENCH_APPROVAL_REQUIRES_WAITING_STATE';
      end if;
      tok := encode(sha256(s || convert_to(':owner_approve:FRONTIER_BENCH:' || p_target_id || ':pre_bench_paid:' || tx_stamp, 'UTF8')), 'hex');
      perform set_config('tier4.owner_approval_rpc_token', tok, true);
      update engine.synk_frontier_assimilations
         set benchmark_approved_by_owner = true,
             status = 'SANDBOX_BENCHMARKING'
       where assimilation_id = p_target_id;
      perform set_config('tier4.owner_approval_rpc_token', '', true);
    elsif p_target_kind = 'FRONTIER' then
      select * into a_rec from engine.synk_frontier_assimilations where assimilation_id = p_target_id for update;
      if not found or a_rec.approval_bundle_sha256 is null or a_rec.approval_bundle_sha256 <> p_expected_fingerprint then
        raise exception 'FRONTIER_BUNDLE_FINGERPRINT_MISMATCH';
      end if;
      if a_rec.human_approved_by_owner and a_rec.approved_bundle_sha256 = p_expected_fingerprint then
        return;
      end if;
      if a_rec.status <> 'APPROVAL_REQUIRED' then
        raise exception 'FRONTIER_APPROVAL_REQUIRES_APPROVAL_REQUIRED_STATE';
      end if;
      tok := encode(sha256(s || convert_to(':owner_approve:FRONTIER:' || p_target_id || ':' || p_expected_fingerprint || ':' || tx_stamp, 'UTF8')), 'hex');
      perform set_config('tier4.owner_approval_rpc_token', tok, true);
      update engine.synk_frontier_assimilations
         set human_approved_by_owner = true,
             approved_bundle_sha256 = p_expected_fingerprint
       where assimilation_id = p_target_id;
      perform set_config('tier4.owner_approval_rpc_token', '', true);
    else
      select * into c_rec from engine.synk_autonomy_cycles where cycle_id = p_target_id for update;
      if not found or c_rec.spec_fingerprint <> p_expected_fingerprint then
        raise exception 'CYCLE_SPEC_FINGERPRINT_MISMATCH';
      end if;
      if c_rec.owner_approved and c_rec.approved_spec_fingerprint = p_expected_fingerprint and c_rec.status <> 'APPROVAL_REQUIRED' then
        return;
      end if;
      if not c_rec.owner_approved and c_rec.status not in ('APPROVAL_REQUIRED', 'PLANNED', 'PREFLIGHT_BLOCKED') then
        raise exception 'CYCLE_APPROVAL_REQUIRES_PRE_BUILD_STATE';
      end if;
      tok := encode(sha256(s || convert_to(':owner_approve:CYCLE:' || p_target_id || ':' || p_expected_fingerprint || ':' || tx_stamp, 'UTF8')), 'hex');
      perform set_config('tier4.owner_approval_rpc_token', tok, true);
      update engine.synk_autonomy_cycles
         set owner_approved = true,
             approved_spec_fingerprint = p_expected_fingerprint,
             status = case when status = 'APPROVAL_REQUIRED' then 'PLANNED' else status end
       where cycle_id = p_target_id;
      perform set_config('tier4.owner_approval_rpc_token', '', true);
    end if;

    insert into engine.staff_access_log(staff_id, action, target_ids)
    values (v_staff_id, 'autonomy.owner_approve.' || lower(p_target_kind) || ':' || p_target_id, array[p_owner_user_id]);
  end
  $own_appr$;

  -- tier4_system_worker 전용: trace 정본의 outcome_finalized 확정 결과와 일치하는 실행만 관측 집계에 반영(미확정 성공 보고 원천 차단)
  create function engine.system_record_frontier_canary_observation(
    p_assimilation_id text,
    p_trace_id uuid,
    p_expected_bundle_sha256 text,
    p_expected_canary_started_at timestamptz,
    p_is_error boolean
  ) returns void language plpgsql security definer set search_path = '' as $front_obs$
  declare
    tr_rec engine.synk_decision_traces%rowtype;
    a_rec engine.synk_frontier_assimilations%rowtype;
    v_trace_err boolean;
  begin
    if p_assimilation_id is null or p_trace_id is null or p_expected_bundle_sha256 is null
       or p_expected_canary_started_at is null or p_is_error is null then
      raise exception 'INVALID_FRONTIER_CANARY_OBSERVATION_ARGS';
    end if;
    select * into tr_rec from engine.synk_decision_traces where trace_id = p_trace_id for key share;
    if not found or tr_rec.frontier_assimilation_id is distinct from p_assimilation_id then
      raise exception 'FRONTIER_CANARY_TRACE_CANDIDATE_MISMATCH';
    end if;
    if jsonb_typeof(tr_rec.chosen_action->'outcome_finalized') <> 'boolean'
       or (tr_rec.chosen_action->>'outcome_finalized')::boolean is not true
       or jsonb_typeof(tr_rec.chosen_action->'execution_error') <> 'boolean' then
      raise exception 'FRONTIER_CANARY_TRACE_OUTCOME_NOT_FINALIZED';
    end if;
    v_trace_err := (tr_rec.chosen_action->>'execution_error')::boolean;
    if p_is_error is distinct from v_trace_err then
      raise exception 'FRONTIER_CANARY_OUTCOME_MISMATCH_WITH_TRACE';
    end if;
    select * into a_rec from engine.synk_frontier_assimilations where assimilation_id = p_assimilation_id for share;
    if not found or a_rec.status not in ('CANARY_ASSIMILATED', 'CANARY_DRAINING')
       or a_rec.approval_bundle_sha256 is distinct from p_expected_bundle_sha256
       or a_rec.canary_started_at is distinct from date_trunc('milliseconds', p_expected_canary_started_at) then
      raise exception 'FRONTIER_CANARY_EPOCH_OR_BUNDLE_MISMATCH';
    end if;
    if tr_rec.task_signature is distinct from a_rec.target_task_signature
       or tr_rec.model_provider_id is distinct from a_rec.candidate_provider_id
       or tr_rec.created_at < a_rec.canary_started_at then
      raise exception 'FRONTIER_CANARY_TRACE_ATTRIBUTE_MISMATCH';
    end if;
    insert into engine.synk_frontier_canary_observations(assimilation_id, trace_id, canary_started_at, is_error, observed_at)
    values (p_assimilation_id, p_trace_id, a_rec.canary_started_at, v_trace_err, clock_timestamp())
    on conflict (assimilation_id, trace_id) do update
       set canary_started_at = excluded.canary_started_at,
           is_error = (engine.synk_frontier_canary_observations.is_error or excluded.is_error);
  end
  $front_obs$;

  -- 멱등 재시도 보호 + 미결 trace 0건·오류율·최근 5건 연속 실패 롤백 조건을 슬롯 잠금 안에서 직접 선검증하는 원자 승격 RPC
  create function engine.promote_frontier_assimilation(p_assimilation_id text) returns jsonb
  language plpgsql security definer set search_path = '' as $front_prom$
  declare
    v_domain text;
    v_sig text;
    v_prev_id text := null;
    tgt engine.synk_frontier_assimilations%rowtype;
    has_tgt boolean := false;
    v_obs_total integer;
    v_obs_err integer;
    v_r5_total integer;
    v_r5_err integer;
    r record;
    s bytea := engine._require_lineage_salt('tier4_context_hmac_salt');
    tx_stamp text;
    tok text;
  begin
    if current_setting('transaction_isolation') <> 'read committed' then
      raise exception 'TIER4_REQUIRES_READ_COMMITTED_ISOLATION';
    end if;
    if p_assimilation_id is null then
      raise exception 'NULL_ASSIMILATION_ID';
    end if;
    select tech_domain, target_task_signature into v_domain, v_sig
      from engine.synk_frontier_assimilations where assimilation_id = p_assimilation_id;
    if not found then
      raise exception 'ASSIMILATION_NOT_FOUND';
    end if;

    perform pg_advisory_xact_lock(hashtextextended('tier4-frontier-slot:' || v_domain || ':' || v_sig, 0));

    for r in
      select * from engine.synk_frontier_assimilations
       where (assimilation_id = p_assimilation_id)
          or (tech_domain = v_domain and target_task_signature = v_sig and status = 'CHAMPION_ACTIVE')
       order by assimilation_id
       for update
    loop
      if r.assimilation_id = p_assimilation_id then
        tgt := r;
        has_tgt := true;
      elsif r.status = 'CHAMPION_ACTIVE' then
        v_prev_id := r.assimilation_id;
      end if;
    end loop;

    if not has_tgt then raise exception 'ASSIMILATION_NOT_FOUND'; end if;
    if tgt.status = 'CHAMPION_ACTIVE' then
      return jsonb_build_object('ok', true, 'promoted_id', p_assimilation_id, 'superseded_champion_id', tgt.previous_champion_ref, 'idempotent_replay', true);
    end if;
    if tgt.status not in ('CANARY_ASSIMILATED', 'CANARY_DRAINING') then
      raise exception 'PROMOTE_REQUIRES_CANARY_STATE';
    end if;
    if tgt.baseline_champion_id <> coalesce(v_prev_id, 'INITIAL_BASELINE') then
      raise exception 'STALE_BASELINE_CHAMPION_REBENCHMARK_REQUIRED';
    end if;

    select count(*)::integer, count(*) filter (where is_error)::integer
      into v_obs_total, v_obs_err
      from engine.synk_frontier_canary_observations
     where assimilation_id = p_assimilation_id
       and canary_started_at = tgt.canary_started_at
       and observed_at >= tgt.canary_started_at;
    select count(*)::integer, count(*) filter (where is_error)::integer
      into v_r5_total, v_r5_err
      from (
        select is_error from engine.synk_frontier_canary_observations
         where assimilation_id = p_assimilation_id and canary_started_at = tgt.canary_started_at and observed_at >= tgt.canary_started_at
         order by observed_at desc, trace_id desc limit 5
      ) r5;
    if (v_r5_total = 5 and v_r5_err = 5) or (v_obs_total >= 20 and (v_obs_err * 100) >= (v_obs_total * 5))
       or v_obs_total < 100 or (v_obs_err * 100) > (v_obs_total * 2) then
      raise exception 'FRONTIER_CANARY_ROLLBACK_OR_GATE_CONDITION_ACTIVE';
    end if;

    tx_stamp := engine._tier4_write_tx_stamp();
    if v_prev_id is not null then
      tok := encode(sha256(s || convert_to(':frontier_supersede:' || v_prev_id || ':' || tx_stamp, 'UTF8')), 'hex');
      perform set_config('tier4.frontier_rpc_token', tok, true);
      update engine.synk_frontier_assimilations set status = 'SUPERSEDED' where assimilation_id = v_prev_id;
    end if;

    tok := encode(sha256(s || convert_to(':frontier_promote:' || p_assimilation_id || ':' || tx_stamp, 'UTF8')), 'hex');
    perform set_config('tier4.frontier_rpc_token', tok, true);
    update engine.synk_frontier_assimilations
       set status = 'CHAMPION_ACTIVE',
           previous_champion_ref = coalesce(v_prev_id, 'INITIAL_BASELINE')
     where assimilation_id = p_assimilation_id;
    perform set_config('tier4.frontier_rpc_token', '', true);

    return jsonb_build_object('ok', true, 'promoted_id', p_assimilation_id, 'superseded_champion_id', coalesce(v_prev_id, 'INITIAL_BASELINE'), 'idempotent_replay', false);
  end
  $front_prom$;

  -- 슬롯 잠금 획득 후 최신 status 및 previous_champion_ref를 재조회하고 복원 실패 시 전체 취소하는 무중단 롤백 RPC
  create function engine.rollback_frontier_assimilation(p_assimilation_id text, p_reason text default 'auto_circuit_breaker') returns jsonb
  language plpgsql security definer set search_path = '' as $front_rb$
  declare
    v_domain text;
    v_sig text;
    v_prev_ref text := null;
    v_cur_status text := null;
    v_has_prev_row boolean := false;
    v_restored_id text := null;
    r record;
    s bytea := engine._require_lineage_salt('tier4_context_hmac_salt');
    tx_stamp text;
    tok text;
  begin
    if current_setting('transaction_isolation') <> 'read committed' then
      raise exception 'TIER4_REQUIRES_READ_COMMITTED_ISOLATION';
    end if;
    if p_assimilation_id is null then
      raise exception 'NULL_ASSIMILATION_ID';
    end if;
    select tech_domain, target_task_signature into v_domain, v_sig
      from engine.synk_frontier_assimilations where assimilation_id = p_assimilation_id;
    if not found then
      raise exception 'ASSIMILATION_NOT_FOUND';
    end if;

    perform pg_advisory_xact_lock(hashtextextended('tier4-frontier-slot:' || v_domain || ':' || v_sig, 0));

    for r in
      select assimilation_id, status, previous_champion_ref
        from engine.synk_frontier_assimilations
       where tech_domain = v_domain
         and target_task_signature = v_sig
         and (assimilation_id = p_assimilation_id or status in ('CANARY_ASSIMILATED', 'CANARY_DRAINING', 'CHAMPION_ACTIVE', 'SUPERSEDED'))
       order by assimilation_id
       for update
    loop
      if r.assimilation_id = p_assimilation_id then
        v_cur_status := r.status;
        v_prev_ref := r.previous_champion_ref;
      end if;
    end loop;

    if v_cur_status = 'ROLLED_BACK' then
      return jsonb_build_object('ok', true, 'rolled_back_id', p_assimilation_id, 'idempotent_replay', true);
    end if;
    if v_cur_status not in ('CANARY_ASSIMILATED', 'CANARY_DRAINING', 'CHAMPION_ACTIVE') then
      raise exception 'ROLLBACK_TARGET_NOT_ACTIVE_OR_CANARY';
    end if;

    tx_stamp := engine._tier4_write_tx_stamp();
    tok := encode(sha256(s || convert_to(':frontier_rollback:' || p_assimilation_id || ':' || tx_stamp, 'UTF8')), 'hex');
    perform set_config('tier4.frontier_rpc_token', tok, true);
    update engine.synk_frontier_assimilations
       set status = 'ROLLED_BACK',
           rollback_reason = left(coalesce(nullif(trim(p_reason), ''), 'auto_circuit_breaker'), 240)
     where assimilation_id = p_assimilation_id;

    if v_cur_status = 'CHAMPION_ACTIVE' and coalesce(v_prev_ref, 'INITIAL_BASELINE') <> 'INITIAL_BASELINE' then
      select exists (
        select 1 from engine.synk_frontier_assimilations
         where assimilation_id = v_prev_ref
           and tech_domain = v_domain
           and target_task_signature = v_sig
           and status = 'SUPERSEDED'
      ) into v_has_prev_row;
      if not v_has_prev_row then
        raise exception 'PREVIOUS_CHAMPION_MISSING_OR_NOT_SUPERSEDED:%', v_prev_ref;
      end if;
      tok := encode(sha256(s || convert_to(':frontier_restore_prev:' || v_prev_ref || ':' || tx_stamp, 'UTF8')), 'hex');
      perform set_config('tier4.frontier_rpc_token', tok, true);
      update engine.synk_frontier_assimilations set status = 'CHAMPION_ACTIVE' where assimilation_id = v_prev_ref;
      v_restored_id := v_prev_ref;
    end if;

    perform set_config('tier4.frontier_rpc_token', '', true);
    return jsonb_build_object('ok', true, 'rolled_back_id', p_assimilation_id, 'restored_champion_id', v_restored_id, 'idempotent_replay', false);
  end
  $front_rb$;

  -- ORIGIN v3 전용 비원문 집계 RPC: ① SYSTEM_INTERNAL 실시간 운영 지표와 ② distinct 적격 회원 >= 10(유예 만료 시간창 기준) k-익명성 지표를 물리 분리
  create function engine.get_origin_sanitized_task_metrics(p_window_hours integer default 24) returns jsonb
  language plpgsql stable security definer set search_path = '' as $orig_met$
  declare
    v_hrs integer := greatest(1, least(coalesce(p_window_hours, 24), 720));
    v_internal jsonb;
    v_member jsonb;
  begin
    select coalesce(jsonb_agg(row_to_json(t)), '[]'::jsonb) into v_internal
      from (
        select dt.business_unit,
               dt.task_signature,
               dt.execution_layer,
               count(*)::integer as sample_count,
               percentile_disc(0.95) within group (order by dt.latency_ms)::integer as p95_latency_ms,
               count(*) filter (where dt.escalated_reason is not null)::integer as escalated_count
          from engine.synk_decision_traces dt
         where dt.actor_scope = 'SYSTEM_INTERNAL'
           and dt.created_at >= clock_timestamp() - make_interval(hours => v_hrs)
         group by dt.business_unit, dt.task_signature, dt.execution_layer
         order by count(*) desc
         limit 200
      ) t;

    select coalesce(jsonb_agg(row_to_json(m)), '[]'::jsonb) into v_member
      from (
        select dt.business_unit,
               dt.task_signature,
               dt.execution_layer,
               count(distinct dt.synk_user_id)::integer as distinct_user_count,
               count(*)::integer as sample_count,
               percentile_disc(0.95) within group (order by dt.latency_ms)::integer as p95_latency_ms,
               count(*) filter (where dt.escalated_reason is not null)::integer as escalated_count
          from engine.synk_decision_traces dt
          join engine.synk_accounts sa on sa.synk_user_id = dt.synk_user_id
         where dt.actor_scope = 'USER_SESSION'
           and sa.status = 'active'
           and sa.learning_enabled = true
           and engine._is_tier4_age_eligible(dt.synk_user_id)
           and dt.privacy_scrub_status = 'SCRUBBED_VERIFIED'
           and dt.training_eligible_after is not null
           and dt.training_eligible_after <= clock_timestamp()
           and dt.training_eligible_after >= clock_timestamp() - make_interval(hours => v_hrs)
         group by dt.business_unit, dt.task_signature, dt.execution_layer
        having count(distinct dt.synk_user_id) >= 10
         order by count(*) desc
         limit 200
      ) m;

    return jsonb_build_object(
      'window_hours', v_hrs,
      'internal_window_basis', 'created_at',
      'member_window_basis', 'training_eligible_after',
      'internal_ops_metrics', v_internal,
      'member_k_anon_metrics', v_member
    );
  end
  $orig_met$;

  -- 14. RLS 전면 활성화 + 클라이언트 권한 박탈 + 물리적 4역할(anon_ingestor / user_backend / system_worker / origin_autonomy) 보안 속성 강제 및 분리
  alter table engine.synk_internal_lineage_salts enable row level security;
  alter table engine.synk_corporate_sovereign_owner enable row level security;
  alter table engine.synk_tier4_age_consents enable row level security;
  alter table engine.synk_engine_training_batches enable row level security;
  alter table engine.synk_engine_batch_contributors enable row level security;
  alter table engine.synk_engine_models enable row level security;
  alter table engine.synk_sovereign_canary_observations enable row level security;
  alter table engine.synk_anon_session_claims enable row level security;
  alter table engine.synk_deleted_trace_tombstones enable row level security;
  alter table engine.synk_deleted_anon_claims enable row level security;
  alter table engine.synk_decision_traces enable row level security;
  alter table engine.synk_micro_signals enable row level security;
  alter table engine.synk_human_diffs enable row level security;
  alter table engine.synk_delayed_rewards enable row level security;
  alter table engine.synk_distillation_registry enable row level security;
  alter table engine.synk_owner_briefing_dispatches enable row level security;
  alter table engine.synk_frontier_assimilations enable row level security;
  alter table engine.synk_frontier_canary_observations enable row level security;
  alter table engine.synk_autonomy_cycles enable row level security;

  revoke all on
    engine.synk_internal_lineage_salts,
    engine.synk_corporate_sovereign_owner,
    engine.synk_tier4_age_consents,
    engine.synk_engine_training_batches,
    engine.synk_engine_batch_contributors,
    engine.synk_engine_models,
    engine.synk_sovereign_canary_observations,
    engine.synk_anon_session_claims,
    engine.synk_deleted_trace_tombstones,
    engine.synk_deleted_anon_claims,
    engine.synk_decision_traces,
    engine.synk_micro_signals,
    engine.synk_human_diffs,
    engine.synk_delayed_rewards,
    engine.synk_distillation_registry,
    engine.synk_owner_briefing_dispatches,
    engine.synk_frontier_assimilations,
    engine.synk_frontier_canary_observations,
    engine.synk_autonomy_cycles
  from public, anon, authenticated, service_role;

  revoke all on function
    engine._require_lineage_salt(text),
    engine.provision_tier4_auth_gateway_key(bytea, boolean),
    engine.provision_corporate_sovereign_owner(uuid),
    engine._is_tier4_age_eligible(uuid),
    engine._assert_tier4_age_gate(uuid),
    engine._verify_tier4_auth_proof(text, uuid, uuid, uuid, bigint, bigint, bytea),
    engine._tier4_write_tx_stamp(),
    engine._tier4_owner_tx_stamp(boolean),
    engine.set_tier4_user_context(uuid, uuid, uuid, bigint, bigint, bytea),
    engine.current_tier4_owner(),
    engine.is_current_owner_age_eligible(),
    engine._apply_age_consent_core(uuid, text, text, boolean, bigint),
    engine.record_user_age_consent(uuid, text, text),
    engine.system_record_age_consent(uuid, text, text, bigint),
    engine.compute_contributor_user_hash(uuid),
    engine._is_sovereign_model_expired(text),
    engine.synk_guard_engine_model_lifecycle(),
    engine.register_training_batch_contributor(text, uuid),
    engine._validate_exploration_candidates(boolean, numeric, jsonb, jsonb),
    engine.synk_guard_distillation_registry(),
    engine.promote_distillation_to_sovereign(text, text, text),
    engine.synk_demote_registry_on_model_retire(),
    engine.synk_guard_direct_anon_trace(),
    engine.synk_guard_direct_anon_child(),
    engine.synk_sync_signal_initial_weight(),
    engine.synk_guard_account_and_tombstone(),
    engine.synk_guard_initial_unscrubbed(),
    engine.synk_guard_human_diff_role(),
    engine.synk_check_trace_lineage(),
    engine.synk_check_child_trace_owner(),
    engine._lock_anon_ingest_session(uuid, text, text),
    engine.ingest_anon_decision_trace(uuid, uuid, text, text, text, text, text, jsonb, jsonb, jsonb, numeric, boolean, text, text, text, numeric, numeric, numeric, text, integer, numeric, text),
    engine.ingest_anon_micro_signal(uuid, uuid, text, text, text, integer, integer, smallint, boolean, numeric, jsonb),
    engine.ingest_anon_human_diff(uuid, uuid, text, text, jsonb, jsonb, jsonb, text[]),
    engine.system_ingest_user_spooled_trace(uuid, uuid, uuid, uuid, uuid, bigint, bigint, bytea, text, text, text, jsonb, jsonb, jsonb, numeric, boolean, text, text, text, numeric, numeric, numeric, text, integer, numeric, text),
    engine.system_record_verified_canary_trace(uuid, text, text, timestamptz, boolean, integer),
    engine.system_ingest_delayed_reward(uuid, uuid, text, numeric, numeric, numeric, numeric),
    engine.system_apply_scrub_verdict(text, uuid, bytea, text),
    engine.system_verify_signal_evidence(uuid, boolean),
    engine.system_purge_under14_trace(uuid, text, uuid, bytea),
    engine.synk_sync_immediate_reward_hint(),
    engine.synk_sync_signal_hint_to_reward(),
    engine._retract_delayed_hint_core(uuid, uuid, uuid, text, smallint, numeric, text, text),
    engine.apply_anon_delayed_hint_retraction(uuid, uuid, uuid, text, smallint, numeric, text),
    engine.apply_user_delayed_hint_retraction(uuid, uuid, uuid, text, smallint, numeric),
    engine.system_apply_delayed_hint_retraction(uuid, uuid, uuid, text, smallint, numeric),
    engine.claim_anonymous_traces(uuid, text, text),
    engine.get_exoskeleton_student_brief(uuid),
    engine.synk_tier4_on_account_deleted(),
    engine.purge_expired_tier4_ephemeral(),
    engine._acquire_autonomy_daily_lock(),
    engine._reserve_daily_owner_briefing_slot(text, text, text, text),
    engine.synk_guard_frontier_assimilation(),
    engine.register_frontier_candidate(text, text, text, text, text, text, text, text, boolean, boolean),
    engine.submit_frontier_benchmark_and_route(text, text, boolean, boolean, boolean, boolean, boolean, integer, integer, integer, integer, numeric, numeric, numeric, numeric, numeric, numeric, numeric, numeric, numeric, jsonb),
    engine.start_approved_frontier_canary(text),
    engine.reset_or_reject_frontier_candidate(text, text, text),
    engine.synk_guard_autonomy_cycle(),
    engine.register_autonomy_cycle(text, text, text, text, text, numeric, boolean, uuid),
    engine.transition_autonomy_cycle(text, text, text, numeric),
    engine.record_owner_autonomy_approval(text, text, text, uuid, uuid, uuid, bigint, bigint, bytea),
    engine.system_record_frontier_canary_observation(text, uuid, text, timestamptz, boolean),
    engine.promote_frontier_assimilation(text),
    engine.rollback_frontier_assimilation(text, text),
    engine.get_origin_sanitized_task_metrics(integer)
  from public, anon, authenticated, service_role;

  if not exists (select 1 from pg_roles where rolname = 'tier4_anon_ingestor') then
    create role tier4_anon_ingestor nologin noinherit nosuperuser nobypassrls nocreatedb nocreaterole noreplication;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'tier4_user_backend') then
    create role tier4_user_backend nologin noinherit nosuperuser nobypassrls nocreatedb nocreaterole noreplication;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'tier4_system_worker') then
    create role tier4_system_worker nologin noinherit nosuperuser nobypassrls nocreatedb nocreaterole noreplication;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'tier4_origin_autonomy') then
    create role tier4_origin_autonomy nologin noinherit nosuperuser nobypassrls nocreatedb nocreaterole noreplication;
  end if;

  -- 비슈퍼유저(CREATEROLE) 마이그레이션 호환성을 지키면서 슈퍼유저 실행 시 강제 교정 및 양방향 역할 멤버십(상속·SET ROLE 누수)까지 Fail-Closed 단언
  alter role tier4_anon_ingestor nologin noinherit nocreatedb nocreaterole;
  alter role tier4_user_backend nologin noinherit nocreatedb nocreaterole;
  alter role tier4_system_worker nologin noinherit nocreatedb nocreaterole;
  alter role tier4_origin_autonomy nologin noinherit nocreatedb nocreaterole;
  if exists (select 1 from pg_roles where rolname = current_user and rolsuper) then
    alter role tier4_anon_ingestor nosuperuser nobypassrls noreplication;
    alter role tier4_user_backend nosuperuser nobypassrls noreplication;
    alter role tier4_system_worker nosuperuser nobypassrls noreplication;
    alter role tier4_origin_autonomy nosuperuser nobypassrls noreplication;
  end if;

  if exists (
    select 1 from pg_roles r
     where r.rolname in ('tier4_anon_ingestor', 'tier4_user_backend', 'tier4_system_worker', 'tier4_origin_autonomy')
       and (
         r.rolsuper or r.rolbypassrls or r.rolinherit or r.rolcanlogin or r.rolcreatedb or r.rolcreaterole or r.rolreplication
         or exists (select 1 from pg_auth_members m where m.member = r.oid)
         or exists (
           select 1 from pg_auth_members m
           join pg_roles gr on gr.oid = m.member
            where m.roleid = r.oid
              and gr.rolname not like 'tier4_svc_connector_%'
         )
       )
  ) then
    raise exception 'INSECURE_PREEXISTING_TIER4_ROLE_ATTRIBUTES_OR_MEMBERSHIP';
  end if;

  grant usage on schema engine to tier4_anon_ingestor, tier4_user_backend, tier4_system_worker, tier4_origin_autonomy;

  -- [역할 1] tier4_anon_ingestor: 테이블 직접 접근 0개, 자기증명 세션 비밀 기반 익명 적재·익명 감액 RPC만 허용
  grant execute on function
    engine.ingest_anon_decision_trace(uuid, uuid, text, text, text, text, text, jsonb, jsonb, jsonb, numeric, boolean, text, text, text, numeric, numeric, numeric, text, integer, numeric, text),
    engine.ingest_anon_micro_signal(uuid, uuid, text, text, text, integer, integer, smallint, boolean, numeric, jsonb),
    engine.ingest_anon_human_diff(uuid, uuid, text, text, jsonb, jsonb, jsonb, text[]),
    engine.apply_anon_delayed_hint_retraction(uuid, uuid, uuid, text, smallint, numeric, text)
  to tier4_anon_ingestor;

  -- [역할 2] tier4_user_backend: 게이트웨이 서명 증명 + DB 세션 검증 본인 행만 접근, ORIGIN 자율 테이블 권한 0개
  grant select, insert on engine.synk_decision_traces, engine.synk_micro_signals, engine.synk_human_diffs to tier4_user_backend;
  grant select on engine.synk_delayed_rewards, engine.synk_tier4_age_consents to tier4_user_backend;
  grant execute on function
    engine.set_tier4_user_context(uuid, uuid, uuid, bigint, bigint, bytea),
    engine.current_tier4_owner(),
    engine.is_current_owner_age_eligible(),
    engine.record_user_age_consent(uuid, text, text),
    engine.apply_user_delayed_hint_retraction(uuid, uuid, uuid, text, smallint, numeric),
    engine.claim_anonymous_traces(uuid, text, text),
    engine.get_exoskeleton_student_brief(uuid)
  to tier4_user_backend;

  create policy tier4_age_user_sel on engine.synk_tier4_age_consents for select to tier4_user_backend
    using (synk_user_id = engine.current_tier4_owner());

  create policy tier4_traces_user_sel on engine.synk_decision_traces for select to tier4_user_backend
    using (synk_user_id is not null and synk_user_id = engine.current_tier4_owner());
  create policy tier4_traces_user_ins on engine.synk_decision_traces for insert to tier4_user_backend
    with check (
      actor_scope = 'USER_SESSION'
      and synk_user_id is not null and synk_user_id = engine.current_tier4_owner()
      and engine.is_current_owner_age_eligible()
      and sovereign_canary_verified = false
      and privacy_scrub_status = 'UNSCRUBBED' and training_eligible_after is null
    );

  create policy tier4_signals_user_sel on engine.synk_micro_signals for select to tier4_user_backend
    using (synk_user_id is not null and synk_user_id = engine.current_tier4_owner());
  create policy tier4_signals_user_ins on engine.synk_micro_signals for insert to tier4_user_backend
    with check (
      synk_user_id is not null and synk_user_id = engine.current_tier4_owner()
      and engine.is_current_owner_age_eligible()
      and hint_events = '[]'::jsonb
      and self_verified_evidence = false and retracted_score_delta = 0
      and privacy_scrub_status = 'UNSCRUBBED' and training_eligible_after is null
    );

  create policy tier4_diffs_user_sel on engine.synk_human_diffs for select to tier4_user_backend
    using (synk_user_id is not null and synk_user_id = engine.current_tier4_owner());
  create policy tier4_diffs_user_ins on engine.synk_human_diffs for insert to tier4_user_backend
    with check (
      synk_user_id is not null and synk_user_id = engine.current_tier4_owner()
      and engine.is_current_owner_age_eligible()
      and actor_role = 'USER_SELF' and verified_by_test = false and promote_to_mesh = false
      and privacy_scrub_status = 'UNSCRUBBED' and training_eligible_after is null
    );

  create policy tier4_rewards_user_sel on engine.synk_delayed_rewards for select to tier4_user_backend
    using (synk_user_id is not null and synk_user_id = engine.current_tier4_owner());

  -- [역할 3] tier4_system_worker: 스풀 적재·스크러버·배치 학습 전용 (ORIGIN 자율 기획/기술흡수 역할과 분리)
  grant select, insert on
    engine.synk_decision_traces, engine.synk_micro_signals, engine.synk_human_diffs,
    engine.synk_engine_training_batches
  to tier4_system_worker;
  grant select on
    engine.synk_delayed_rewards, engine.synk_engine_batch_contributors, engine.synk_tier4_age_consents,
    engine.synk_sovereign_canary_observations
  to tier4_system_worker;
  grant select, insert, update on
    engine.synk_distillation_registry, engine.synk_engine_models
  to tier4_system_worker;
  grant execute on function
    engine.system_record_age_consent(uuid, text, text, bigint),
    engine.ingest_anon_decision_trace(uuid, uuid, text, text, text, text, text, jsonb, jsonb, jsonb, numeric, boolean, text, text, text, numeric, numeric, numeric, text, integer, numeric, text),
    engine.ingest_anon_micro_signal(uuid, uuid, text, text, text, integer, integer, smallint, boolean, numeric, jsonb),
    engine.ingest_anon_human_diff(uuid, uuid, text, text, jsonb, jsonb, jsonb, text[]),
    engine.system_ingest_user_spooled_trace(uuid, uuid, uuid, uuid, uuid, bigint, bigint, bytea, text, text, text, jsonb, jsonb, jsonb, numeric, boolean, text, text, text, numeric, numeric, numeric, text, integer, numeric, text),
    engine.system_record_verified_canary_trace(uuid, text, text, timestamptz, boolean, integer),
    engine.system_ingest_delayed_reward(uuid, uuid, text, numeric, numeric, numeric, numeric),
    engine.apply_anon_delayed_hint_retraction(uuid, uuid, uuid, text, smallint, numeric, text),
    engine.system_apply_scrub_verdict(text, uuid, bytea, text),
    engine.system_verify_signal_evidence(uuid, boolean),
    engine.system_purge_under14_trace(uuid, text, uuid, bytea),
    engine.promote_distillation_to_sovereign(text, text, text),
    engine.register_training_batch_contributor(text, uuid),
    engine.system_apply_delayed_hint_retraction(uuid, uuid, uuid, text, smallint, numeric),
    engine.purge_expired_tier4_ephemeral(),
    engine.system_record_frontier_canary_observation(text, uuid, text, timestamptz, boolean)
  to tier4_system_worker;

  create policy tier4_sys_age_sel on engine.synk_tier4_age_consents for select to tier4_system_worker using (true);
  create policy tier4_sys_traces_sel on engine.synk_decision_traces for select to tier4_system_worker using (true);
  create policy tier4_sys_traces_ins on engine.synk_decision_traces for insert to tier4_system_worker
    with check (actor_scope = 'SYSTEM_INTERNAL' and synk_user_id is null and sovereign_canary_verified = false and privacy_scrub_status = 'UNSCRUBBED' and training_eligible_after is null);
  create policy tier4_sys_signals_sel on engine.synk_micro_signals for select to tier4_system_worker using (true);
  create policy tier4_sys_signals_ins on engine.synk_micro_signals for insert to tier4_system_worker
    with check (privacy_scrub_status = 'UNSCRUBBED' and training_eligible_after is null and hint_events = '[]'::jsonb and self_verified_evidence = false and retracted_score_delta = 0);
  create policy tier4_sys_diffs_sel on engine.synk_human_diffs for select to tier4_system_worker using (true);
  create policy tier4_sys_diffs_ins on engine.synk_human_diffs for insert to tier4_system_worker
    with check (privacy_scrub_status = 'UNSCRUBBED' and training_eligible_after is null);
  create policy tier4_sys_rewards_sel on engine.synk_delayed_rewards for select to tier4_system_worker using (true);
  create policy tier4_sys_distill on engine.synk_distillation_registry for all to tier4_system_worker using (true) with check (true);
  create policy tier4_sys_models on engine.synk_engine_models for all to tier4_system_worker using (true) with check (true);
  create policy tier4_sys_sov_obs_sel on engine.synk_sovereign_canary_observations for select to tier4_system_worker using (true);
  create policy tier4_sys_batches on engine.synk_engine_training_batches for all to tier4_system_worker using (true) with check (true);
  create policy tier4_sys_bcontribs on engine.synk_engine_batch_contributors for select to tier4_system_worker using (true);

  -- [역할 4] tier4_origin_autonomy: 고객 원문 테이블(traces/signals/diffs/rewards) 직접 SELECT 권한 0개! 비식별 집계 RPC와 자율·기술흡수 전용 RPC만 허용
  grant select on
    engine.synk_frontier_assimilations, engine.synk_frontier_canary_observations,
    engine.synk_autonomy_cycles, engine.synk_owner_briefing_dispatches, engine.synk_distillation_registry
  to tier4_origin_autonomy;
  grant execute on function
    engine.get_origin_sanitized_task_metrics(integer),
    engine.register_frontier_candidate(text, text, text, text, text, text, text, text, boolean, boolean),
    engine.submit_frontier_benchmark_and_route(text, text, boolean, boolean, boolean, boolean, boolean, integer, integer, integer, integer, numeric, numeric, numeric, numeric, numeric, numeric, numeric, numeric, numeric, jsonb),
    engine.start_approved_frontier_canary(text),
    engine.reset_or_reject_frontier_candidate(text, text, text),
    engine.promote_frontier_assimilation(text),
    engine.rollback_frontier_assimilation(text, text),
    engine.register_autonomy_cycle(text, text, text, text, text, numeric, boolean, uuid),
    engine.transition_autonomy_cycle(text, text, text, numeric),
    engine.record_owner_autonomy_approval(text, text, text, uuid, uuid, uuid, bigint, bigint, bytea)
  to tier4_origin_autonomy;

  create policy tier4_orig_assimilations_sel on engine.synk_frontier_assimilations for select to tier4_origin_autonomy using (true);
  create policy tier4_orig_assim_obs_sel on engine.synk_frontier_canary_observations for select to tier4_origin_autonomy using (true);
  create policy tier4_orig_cycles_sel on engine.synk_autonomy_cycles for select to tier4_origin_autonomy using (true);
  create policy tier4_orig_briefings_sel on engine.synk_owner_briefing_dispatches for select to tier4_origin_autonomy using (true);
  create policy tier4_orig_distill_sel on engine.synk_distillation_registry for select to tier4_origin_autonomy using (true);

  insert into engine.schema_migrations(version, name, checksum)
  values (migration_version, migration_name, expected_checksum);
end
$migration$;
commit;

-- 확인 (한 번에)
/*
select version, name, checksum from engine.schema_migrations
 where version = '20261210120000'
   and checksum = '0000000000000000000000000000000000000000000000000000000000000000'; -- migration-checksum
*/
```

### 3-3. 로컬 → 서버 세그먼트 즉시 소거형 스풀러 (`tools/lib/원장스풀러.js`) & `gate.mjs` 직결

- **전송 완료 세그먼트 즉시 `unlink` · `256 KiB` 줄 한도 · 전체 페이로드 해시 결속 스풀 증명 · 확정 미동의 즉시 파기 vs 미확인 보류:** 로컬 도구들은 회전 세그먼트 `~/SYNK_보안/원장스풀/seg-<epochMs>-<pid>.jsonl`(단일 줄 `<= 256 KiB`, 총량 `<= 64 MiB`)에 기록하고, 익명 세그먼트는 `ingest_anon_*` RPC로, 로그인 회원 오프라인 세그먼트는 정규화된 전 불변 적재 필드의 SHA-256을 결속한 도메인 서명(`spool_trace:<trace_id>:<payload_sha256>`)이 담긴 `system_ingest_user_spooled_trace` RPC로(도입 전 구 무증명 회원 세그먼트는 재로그인 시 본인 `synk_user_id` 확인 후 동일 페이로드 다이제스트 서명 티켓을 재발급해 드레인; 시계 오차로 미래 시각 거부 시 동기 대기 재시도), 지연 보상은 `system_ingest_delayed_reward` RPC로 동기화하며 성공한 세그먼트는 **즉시 `unlinkSync`로 영구 삭제**한다. 서버로부터 **`ACCOUNT_DELETED_WRITE_BLOCKED`, `UNDER_14_UNCONSENTED_BLOCKED`(확정 미동의 아동), `SELF_CERTIFYING_SESSION_ID_MISMATCH`, `ANON_SESSION_SECRET_MISMATCH`, `ANON_SIGNAL_OWNER_MISMATCH`, `ANON_DIFF_OWNER_MISMATCH`를 수신하면 재시도 없이 즉시 로컬 영구 파기**하고, 아직 연령 확인 전인 **`AGE_CONSENT_UNVERIFIED_DEFERRED`는 오삭제 없이 로컬 대기열(최대 14일 TTL 내 확인 완료 시 적재, 미확인 만료 시 자동 파기)에 보류**하며, `IDEMPOTENCY_PAYLOAD_MISMATCH` 감지 시에는 로컬 `quarantine/`(동일 14일 TTL)으로 분리해 데이터 유실을 막는다.
- **스풀러·스크러버 이중 `gate.mjs` 아동 보호 & 행 단위 해시 스크럽 & `NaN`-안전 추론 만료 Fail-Closed:** 로컬 **스풀러(적재 전 즉시 드롭)와 서버 스크러버(사후 발견 시 검사한 대상 종류·행 ID·필수 SHA-256을 잠금 검증하는 `engine.system_purge_under14_trace(p_trace_id, p_target_kind, p_target_id, p_payload_sha256)` RPC로 묘비 기록 및 부모·자식 일괄 격리/물리 삭제) 양쪽 모두** `gate.mjs` 정본 감지기로 만 14세 미만 미동의 단서를 차단하며, 스크럽 판정은 반드시 개별 행 ID와 검사 당시 페이로드 SHA-256을 검증하는 `system_apply_scrub_verdict(p_target_kind, p_target_id, p_expected_payload_sha256, p_scrub_status)`(본인 증빙은 `system_verify_signal_evidence(p_signal_id, p_verified)`)로 반영한다. 60초마다 `engine.synk_engine_models`와 배치를 조인해 **`effective_retrain_due_at`(모델 자체 `m.retrain_due_at`과 탈퇴 기여자 배치 파생 기한 `b.first_deleted_at + 30d` 중 존재하는 가장 이른 시각 `least`; 둘 다 없을 때만 명시적 `null`, `has_deleted_contributor = true`인데 타임스탬프가 누락된 이상 행은 즉시 만료 제외)**이 유효한 모델만 로컬 `고유엔진_매니페스트.json`(`syncedAt` 유한 정수 epoch ms 포함)에 동기화하며, `'synk-sovereign'` 어댑터는 **매 추론 호출 시점마다 손상·`undefined`·`NaN`을 모두 Fail-Closed로 거르는 엄격 검사(`const dueMs = model.effective_retrain_due_at === null ? Infinity : (typeof model.effective_retrain_due_at === 'string' ? Date.parse(model.effective_retrain_due_at) : NaN); const syncedMs = typeof manifest?.syncedAt === 'number' && Number.isFinite(manifest.syncedAt) ? manifest.syncedAt : NaN; if (Number.isNaN(dueMs) || dueMs <= nowMs || Number.isNaN(syncedMs) || syncedMs > nowMs + 60_000 || (nowMs - syncedMs) > 86_400_000) throw new Error('SOVEREIGN_MANIFEST_EXPIRED_OR_CORRUPT');`)**로 만료·손상 모델의 서빙을 즉시 차단한다.

---

## 4. [차세대 고유 엔진 아키텍처] `SYNK CORTEX` 통합 커널 & `SYNK Refinery` 자가 결정화 공장

### 4-1. 2계층 동심원 설계 (`packages/synk-core` 순수 ESM 커널)

1. **내부 동심원 (`packages/synk-core/src/*.mjs` — 외부 의존성 0개, 브라우저·Node·솔리오 공용):**
   - `trace.mjs`: UUIDv7 `createTraceId()` 및 자기증명(Self-Certifying) 익명 클레임 쌍 `{ anonSecret, anonClaimHash: sha256(anonSecret), anonSessionId: 'anon_' + hex(anonClaimHash).slice(0, 32) }` 생성기.
   - `state.mjs` (`compileCortexState`): 사적 메모 원문을 제외한 `ATLAS` 역량·FSRS 스냅샷과 `MOTIF` 비식별 7축 성향 양자화 코드를 `UnifiedStateVector`($S_t$, `<= 8 KiB`)로 결합.
   - `reward.mjs` (`computeCleanReward`): 상한 `[0, 10]`으로 각각 클램핑된 양수 성취 원항 $B_{\text{pos}} = \min(10, \max(0, R_{\text{raw}}) \cdot \exp(-\lambda \cdot \max(0, \Delta t_{\text{onset}} - \tau_0))) \in [0, 10]$과 비감액 벌점 항 $P_{\text{pen}} = \min(10, \max(0, -R_{\text{raw}}) + \beta \cdot n_{\text{retry}}) \in [0, 10]$을 분리하여, DB CHECK 거절 없이 SQL RPC와 100% 동치인 $R_{\text{clean}} = \text{clamp}(B_{\text{pos}} \cdot (1 - w_{\text{hint}}) - P_{\text{pen}}, -10, 10)$을 산출한다.
2. **외부 동심원 (`tools/lib/판단모델.js`, `tools/lib/원장스풀러.js`, `tools/고유엔진증류팩.mjs` — Node 전용):** 추론 어댑터, 세그먼트 스풀, RTX 5090 로컬 학습 및 HuggingFace PRO 비공개 체크포인트 관리를 담당한다.

### 4-2. 가중치 오염·프라이버시·자가 붕괴를 막는 3대 학습 불변식

1. **Weight-Memory Separation & 추출 배치 스테이징 기반 30일 Clean Retrain 강제:**
   - 자유 대화·모티프 개인 사실·상담 원문은 가중치 학습에서 100% 배제한다(`SYNK-Fluency-1`은 고정 `prompt_id`에 대한 `gate.mjs` 통과·고유명사 `[NAME]` 마스킹 목표 구문 및 교사·합성 코퍼스만 사용).
   - `tools/고유엔진증류팩.mjs`는 추출 시작 시 `synk_engine_training_batches`에 `batch_id`를 먼저 만들고, **부모와 자식 행 양쪽 모두** ① `synk_accounts.status = 'active' AND learning_enabled = true`(DB `register_training_batch_contributor` RPC가 `FOR SHARE` 잠금으로 확인·등록; 또는 비개인 `SYSTEM_INTERNAL`), ② `privacy_scrub_status = 'SCRUBBED_VERIFIED'`, ③ `training_eligible_after <= now()`를 만족하는 표본만 추출한 뒤 로컬 스냅샷을 24시간 내 파기한다.
   - 추출~모델 등록 사이에 회원이 탈퇴하더라도 배치에 `has_deleted_contributor = true`가 기록되어 모델 등록 즉시 `retrain_due_at`(30일 기한)이 자동 세팅되며, 기한이 지나면 DB 트리거(`MODEL_RETRAIN_DEADLINE_EXPIRED`)와 일일 청소 함수(`purge_expired_tier4_ephemeral`) 및 로컬 매니페스트 동기화기가 모델을 즉시 `RETIRED`로 하드 정지시키고 구 체크포인트를 HuggingFace에서 영구 삭제한다.
2. **External Ground-Truth Anchor 불변식:** 자기 모델 예측값 재학습을 금지하고 인간 확정 교정(`verified_by_test = true` 등), 사후 물리 보상(`synk_delayed_rewards`), 콜드스타트 타사 2종 합의+무반려 표본만 정답원으로 쓴다.
3. **전 후보 양수 지지 구간(`p >= 0.05`) Clipped SNIPS 신뢰하한 게이트:** 기록 정책이 양수 확률을 배정한 지지 구간 안에서 유효 표본 수 `ope_effective_sample_size >= 100`, 점추정 `ope_snips_lift > 0`, 95% 부트스트랩 신뢰하한 `ope_snips_lower_ci > 0`을 모두 만족해야만 승격을 허용한다.

### 4-3. 4대 SYNK 고유 엔진 및 무진동·무전송 드리프트 서킷브레이커

- **4대 고유 엔진:** ① **`SYNK-Taste-1`**(`고르심`·`맞대결심사` × `AD_WATCH_72H` 슬롭 컷오프, `< 30ms`), ② **`SYNK-Fluency-1`**(한국어 구어 높임·어미 변형 판정, `< 50ms`), ③ **`SYNK-Motif-Policy-1`**(600토큰 슬롯 선택 & **인프로세스 전용 영구 무전송 안전 게이트**, `< 25ms`), ④ **`SYNK-Guard-1`**(Red-to-Green 결함 패치 기반 함정 카드 랭커, `< 20ms`).
- **순차 승격 및 무진동 강등 기준:**
  - 반드시 `TRAINING → SHADOW → CANARY → CANARY_DRAINING (신규 카나리 배정 마감 후 미확정 비행 중 trace 0건 & synk_sovereign_canary_observations 비원문 실관측 >= 200건 & 고위험 미탐·카나리 오류율 정수 교차곱 <= 2.0% & 최근 5건 연속 실패 없음) → ACTIVE_PRIMARY` 순차 단계 및 `promote_distillation_to_sovereign` 정방향(`models FOR SHARE → registry` + `evaluated_sovereign_model_id` 일치) RPC로만 승격하며 아티팩트 해시 수정은 불가하다.
  - 졸업 후 감시는 외부 API 원문 전송 없이 ① **비개인 합성 골든셋(200건) 일일 로컬 회귀**(승격 기준과 동일하게 `eval_agreement_rate < 0.97` 또는 `high_risk_fn_rate > baseline_high_risk_fn_rate` 또는 `high_risk_fn_rate > 0.02` 초과 시 강등), ② **통계적 실시간 물리 지표**(카나리 합격선 2.0%의 표본 오차 오강등을 막고 99% 단측 정확 이항 신뢰수준을 만족하기 위해 **최근 `N = 200`건 창에서 추론 오류 건수 `>= 10`건(오류율 `>= 5.0%`, 모수 2.0% 기준 단측 정확 이항 $p = 0.0081 < 0.01$), 연속 추론 실패 `>= 5`건**, 또는 `N >= 200` 기준 `clean_reward_score` 7일 평균 `15%` 이상 하락 시 발동)로 판정하며, 모티프 강등 시에는 로컬 `L0` 결정론 `rule_only`로 폴백한다.

---

## 5. [공용 System 1 통로 & 6부서 실배선] `tools/lib/판단모델.js` 투톱 + 고유 엔진 슬롯

### 5-1. 미등록 호스트 Fail-Closed 예산, 사전 헬스체크 데몬 격리, 광고 PII 강등

1. **외부 호스트 3곳 고정 & 고유 엔진 사전 검증 (모티프 인프로세스 강제):**
   - 외부 호출은 `https:`(`443`/기본) + `{'api.subq.ai', 'generativelanguage.googleapis.com', 'api.typesafe.ai'}` + `fetch(url, { ..., redirect: 'error' })`로 고정한다.
   - **`'synk-sovereign'` 어댑터:** 민감 원문을 다루는 모티프(`'안전게이트'`)는 로컬 소켓 오전송조차 막기 위해 **오직 인프로세스 ONNX 실행만 허용(데몬 호출 물리 차단)**한다. 비민감 역할에서 로컬 데몬(`SYNK_ENABLE_SOVEREIGN_LOCAL=1`, `http://127.0.0.1:<고정포트>`)을 쓸 때도 **본문 전송 전에 무원문 `GET /v1/health`(+ 로컬 부트 HMAC 토큰)로 데몬의 `model_id`와 `artifact_sha256` 일치를 먼저 확인한 뒤에만 요청을 전송**하며 응답 헤더/본문에서도 재검증한다.
2. **전 청구단위 × 등록 기기 고유 ID 전사 총합 월 `\$3.00` 불변 & 백업 복원(Rollback) 재집행 차단:**
   - 기기 간 오프라인 로컬 장부 불일치, 월중 기기 간 예산 이동, **백업 복원본과 기존 인스턴스가 동시에 같은 리스 시퀀스를 들고 재집행하는 스플릿 브레인 누수**까지 원천 차단하기 위해 3중 과금 방벽을 강제한다: ① **공급자 API 콘솔 조직·프로젝트 월간 하드 지출 한도(`Provider-Side Hard Spend Limit`)** 고정(`402/429` 수신 즉시 `판단멈춤.json` 영구 정지), ② 각 기기(`~/SYNK_보안/기기식별자.txt`, 128-bit UUID)는 단일 중앙 예산 발급 원장(`tools/판단예산발급.mjs` — 당월 전사 발급 총합 `sumIssuedThisMonthUsd <= 2.75`, 월중 회수·재배정 불가)이 서명 발급한 월간 리스 티켓만 수용(미등록 기기 `DECISION_UNREGISTERED_HOST` 차단), ③ 유료 외부 호출 전송 직전 중앙 예산 원장이 **`(machineUuid, leaseVersion, expectedPrevSeq, reqId, reserveUsd)`를 단일 원자 CAS 트랜잭션으로 검증하여 `seq = expectedPrevSeq + 1` 단조 증가와 전 공급자·전 기기 당월 누적 예약 합산(`sumAllProvidersAndHostsUsd + reserveUsd <= 2.75`)을 동시에 확정**하고, 원자 예약 토큰을 발급받은 `reqId`만 실제 외부 호출을 전송한다(복원본 동시 실행이나 시퀀스 불일치 감지 시 즉시 `BUDGET_LEDGER_ROLLBACK_OR_SPLIT_BRAIN`으로 해당 기기 유료 호출 영구 잠금; `test-key-*` 시험 불변식, 프로모션 하드 `만료일`, `비학습약관확인: true` 상시 검증).
   - `'공개마케팅분류'`(상업 `'광고'`)도 전송 전 `gate.mjs` PII·건강·가족 감지기에 1건이라도 매칭되면 즉시 `'user_or_sensitive'`(`snap` 비학습)로 강등 라우팅한다.

### 5-2. 벽시계 5분 하드 `expire` 슬롯 회수 & 질문 배수 토큰 예약

- 월별 `판단장부-YYYY-MM.jsonl`은 `reserve → cancel | settle | expire` 단 1회 전이를 강제한다.
- **PID 재사용·장수 데몬 무관 하드 벽시계 만료:** 단일 판단 요청 타임아웃은 최대 10초 이하이므로, 잠금 획득 후 원장 재생 시 **`reservedAt`으로부터 벽시계 5분(`300,000ms`)이 경과한 미정산 `reserve` 줄은 `pid` 생존 여부와 관계없이 무조건 `{ type: 'expire', reqId, billedUsd: reservedWorstCaseUsd }`로 만료 처리**한다(동시 4건 슬롯은 즉시 회수하고 금액은 예약 최대액 `<= \$0.05`를 보수 과금으로 유지하며 뒤늦은 `settle`/`cancel`은 무시).
- 예약식 `worstCaseTokens = ((stateBytes * 2 + 512) * questionCount) + (questionsBytes * 2) + 4096`(`<= 500,000`), `effectiveCapUsd = max(0, hostCapUsd - 0.25)`, `402` 및 예측 초과 시 `판단멈춤.json` 영속 정지를 적용한다.

### 5-3. 3대 즉시 파일럿 및 두 줄기 6부서 정밀 배선

1. **파일럿 ① 모티프 2차 안전 게이트 (실사용자 원문 인프로세스 무전송 불변 & 합성 벤치마크 전용 `450ms` 분리):**
   - **프라이버시 불변 일원화:** 실제 사용자 모티프 입력(`'안전게이트'` 역할)은 개발 저장소(`solio-motif-*.cjs`)와 배포판(`app.asar`)을 막론하고 **외부 클라우드(`Snap`/`Jev`)로 절대 전송하지 않으며 오직 인프로세스 ONNX(`SYNK-Motif-Policy-1`)만 호출**한다(고유 모델 졸업 전이나 만료 시에는 외부 API 폴백 없이 즉시 로컬 `L0` 결정론 `stage1Outcome ?? 'caution_mode'`로 정상 브리프 유지).
   - `packages/motif/src/gate.mjs:547`의 `allowExtendedTimeout: true` 기본 `450ms` 승격(`const cap = input.allowExtendedTimeout === true ? 450 : 150;`)을 통한 외부 `Snap` 정확도 대조 시험은 **실사용자 데이터가 전혀 없는 오프라인 비개인 합성 벤치마크 하네스(`syntheticBenchmarkOnly: true` + 합성 픽스처 서명 확인 시에만 허용, 실런타임 경로에서는 코드 가드가 외부 전송을 종료 `2`로 물리 차단)**에서만 수행한다.
2. **파일럿 ②·③:** `업종브리핑/나누기.js` 병렬 `noul` + `s1_*` 캐시 격리; `sns댓글소통` 자연어 `skip` 제거, 키 소진 시 위험 선트리아지 구제, 번역 실패 시 원문 즉시 `escalate`, 추천 답장 `{ skipSystem1Triage: true }` 재진입 차단.
3. **두 줄기 6부서 배선 (`ACADEMY` 전 후보 양수 서포트 & `LIFE` 외골격 RPC):**
   - **`ACADEMY` (`choose.mjs` 전 후보 양수 확률 서포트 `0.80 / 0.20`):** `rows` 중 `tier 5`(대기)·`tier 9`(금지)를 뺀 즉시 적격 풀 $E = \{ r \mid r.\text{tier} \in \{1, 2, 3, 4\} \}$를 구성한다.
     - $|E| = 0$이면 기존 `choose.mjs` 폴백(`tier === 5` 최상위 복습 또는 종료)을 수행하고 결정론 경로인 **`is_exploration = false, propensity_score = 1.000000, candidate_actions = []`**를 기록한다.
     - $|E| = 1$이면 유일 적격 후보 `E[0]`을 내고 `propensity_score = 1.000000, candidate_actions = []`를 기록한다.
     - $|E| \ge 2$일 때는 후보 행동 공간 자체를 상위 **`topPool = E.slice(0, M)` ($M = \min(4, |E|)$)**로 닫고(`SYNK-Fluency-1` 보조 재순위화 정책도 동일 `topPool` 내부에서만 선택하도록 제한해 지지 구간 밖 미관측 행동 선택을 원천 배제), **80% 맞춤(`topPool[0]`) + 20% `topPool` $M$개 균등 탐색($1/M$)**을 적용하며 `candidate_actions`에도 동일한 `topPool`을 기록한다. 이로써 후보 정책이 고를 수 있는 **모든 행동이 실제 양수 기록 확률($a_0: 0.80 + 0.20/M \in [0.85, 0.90]$, $a_{k>0}: 0.20/M \in [0.05, 0.10]$, 전원 $p \ge 0.05$)**을 가져 SNIPS 지지 구간 편향이 0이 된다.
   - **`LIFE`:** 비자·입학·취업 완료 전이는 서버 검증 `self_verified_evidence = true` 필수이며, 강사·멘토 1.5초 외골격 브리핑은 3-2절 11번의 `engine.get_exoskeleton_student_brief(p_student_user_id)` RPC만 호출한다.

---

## 6. [메타 에이전트 자가 치유] `worker_threads` 기억 주입 & Red-to-Green 폐루프

### 6-1. 성역 완전 보호 (`SANCTUARY_PATTERNS`) 및 `worker_threads` `180ms` 기억 주입

- `GPT워커.js:63-75` 보호 목록 전체 + 신규 코어 및 오케스트레이터 전체(`packages/synk-core/**`, `packages/origin-kernel/**`, `tools/오리진자율엔진.mjs`, `tools/고유엔진증류팩.mjs`, `tools/오리진*.{js,cjs,mjs}`, `tools/lib/오리진*.{js,cjs,mjs}`, `tools/현장주입.js`, `tools/워커검수루프.js`, `tools/lib/판단모델.js`, `tools/판단예산발급.mjs`, `tools/lib/워커기억주입.js`, `tools/lib/cjs-readonly-resolver.cjs`, `tools/lib/esm-readonly-resolver.mjs`, `tools/lib/원장스풀러.js`, `tools/살생부검증.mjs`, `tools/기술흡수관문.mjs`, `tools/이해도검문.mjs`, `tools/check-solio-isolation.mjs`) + 핵심 헌법·게이트(`tools/검수묶음.mjs`, `packages/motif/src/gate.mjs`, `docs/오리진/본질.md`, `docs/AI_운영원칙.md`, `SYNK-talk/supabase/migrations/**`)를 성역(`SANCTUARY_PATTERNS`)으로 묶어 관문 호출부 자체의 무인 자기 수정(Self-Modification Escape)을 포함한 어떠한 직접 반입 지정도 종료 `2`로 물리 차단한다(성역 개선안은 오직 읽기 전용 `.tmp/기술흡수/성역제안/<id>.patch` 발행 후 `record_owner_autonomy_approval` 법인 소유자 서명 승인이 완료된 건에 한해 전용 성역 적용기가 패치 SHA-256 일치 확인 후 반영).
- **`tools/lib/워커기억주입.js` (`worker_threads` `180ms` 비대기 하드 타임박스):** Windows 서브프로세스 기동 지연을 피하기 위해 기동 `~15ms`인 **`worker_threads` + `180ms` 타이머**로 격리 실행한다. 정상 조회는 `30~60ms` 내에 주입하고, 워커가 동기 네이티브/디스크 I/O에 블로킹되어 `180ms` 타이머가 발화하면 **`worker.terminate()`의 exit Promise를 `await`하지 않고 `void worker.terminate().catch(() => {})`만 발행한 즉시 원본 지시문을 반환**하여 부모 호출자가 어떤 네이티브 블로킹에도 무조건 `~200ms` 상한 안에 본 작업으로 복귀함을 보장한다.

### 6-2. Windows 안전 CJS+ESM 이중 로더 · `[ID]`별 단언 실패 Red-to-Green · 후속 편집 보존 WAL 반입 (`tools/워커검수루프.js`)

1. **5단계 `STOP` 체크포인트 & Windows 슬래시 정규화 CJS+ESM 이중 로더:**
   - 진입·워커 전·검수 전·재수정 전·반입 직전 5곳에서 `.tmp/워커검수루프/STOP` 감지 시 즉시 무접촉 종료 `16`.
   - Windows에서 `NODE_OPTIONS` 큰따옴표 내부 역슬래시(`\`)가 이스케이프로 소비되어 경로가 깨지는 문제를 원천 차단하기 위해 `const safeCjsPath = cjsResolverPath.replace(/\\/g, '/');` 포워드슬래시 정규화(및 공백·따옴표 미포함 단언 시 무따옴표 또는 슬래시 경로 `"${safeCjsPath}"`)를 적용해 기존 `process.env.NODE_OPTIONS` 뒤에 **`--require "${safeCjsPath}" --import "${pathToFileURL(esmResolverPath).href}"` 이중 로더**를 이어 붙인다. 자식·손자 `node` 프로세스의 CommonJS와 ESM 모두 ① 내부 워크스페이스 패키지(`packages/*`)는 **격리 사본 자신의 `packages/*`로 최우선 해석**하고, ② 외부 서드파티 패키지만 읽기 전용 스냅샷(`.tmp/워커검수루프/_nm_readonly`)에서 해석한다.
2. **안전핀 ③ 열린 코드 지적 `[ID]`별 1:1 단언 실패(Assertion Failure) Red-to-Green 검증:**
   - 워커 자체 실패 `18` 분리, 전 회차 `P0 >= 1` 또는 `열린 P1 >= 문턱` 종료 `12`, 범위 이탈 `13`, 시험 약화 `14`, 비대화 `15`를 적용한다.
   - 파일 전체 실행이나 단언 건너뛰기(vacuous/partial-omission pass) 회귀를 막기 위해, ① 각 `[ID]` 회귀 시험은 최상위 `test('[ID] ...')`로 작성하며 AST 검사로 **기존 모듈 수정 지적은 수정 전에도 존재하던 공개 진입점만 호출**(단, 지적 유형 자체가 신규 모듈·신규 공개 진입점 신설인 경우에 한해 수정 전 트리에서 해당 공개 진입점 부재를 `[REPRO:${ID}]` 단언으로 Red 검증하는 표준 템플릿 허용)하고, 결함을 재현한 고정 입력·행 식별자(`caseKey`)의 결과 존재와 값 단언을 모두 통과한 직후에만 **`t.diagnostic('[REPRO_PASS:' + ID + ':' + caseKey + ']')`**와 실패 태그 **`[REPRO:${ID}:${caseKey}]`**를 기록하며, ② **열린 각 코드 `P0`/`P1` 지적 `ID`마다 개별적으로** `node --test --test-reporter=tap --test-name-pattern "^\\[${escapeRegExp(ID)}\\]\\s" <대상시험파일…>`을 실행했을 때 **수정 전 코드 트리에서는 정확히 `[REPRO:${ID}:${caseKey}]` 메시지가 담긴 `ERR_ASSERTION`으로 Red가 나고, 수정 후 트리에서는 동일 `caseKey`의 `# [REPRO_PASS:${ID}:${caseKey}]` TAP 진단 줄이 빠짐없이 찍히면서 단독 실행 및 전체 시험 스위트 모두 Green으로 전환되어야만 통과**한다(미충족 시 종료 `17`).
3. **동일 볼륨 6단계 세분화 WAL + 읽기 허용·쓰기 배제 핸들(`FILE_SHARE_READ | FILE_SHARE_DELETE`) + DACL 권한 승계 + 파일 ID 기반 롤백:**
   - **교차 볼륨 `EXDEV`·읽기 공유 오충돌·NTFS 권한 누수 원천 제거:** 모든 스테이지·백업 파일은 **대상 파일과 동일한 파일시스템 볼륨의 `<저장소루트>/.tmp/워커검수루프/wal-<runId>/`** 안에 생성한다. 백신·인덱서·IDE의 정상 읽기는 허용하되 외부 쓰기만 물리 배제하기 위해, 기존 파일 수정·삭제 시 Windows `CreateFileW(target, GENERIC_READ | READ_CONTROL | DELETE, FILE_SHARE_READ | FILE_SHARE_DELETE, ...)`(일시 공유 위반은 `50ms × 5회` 한정 재시도 후 종료 `5` 보류)로 열린 핸들을 유지한 채 **`baseStartHash`와 `GetSecurityInfo(DACL)` 보안 설명자를 읽어 수정용 `stagedNewPath`에 동일 DACL을 먼저 적용·검증**하고, 동일 열린 핸들의 `SetFileInformationByHandle(FileRenameInfo -> stageOldPath)`로 격리 이동을 완료한 뒤에만 핸들을 닫는다(DACL 보존 불가 또는 해시 불일치 시 무변형 종료 `5`).
   - **6단계 세분화 WAL 기록 정상 반입:** ① 신규 파일(`baseStartHash === null`)은 `WAL:NEW_INTENT` 기록 → 무덮어쓰기 **`fs.linkSync(stagedNewPath, target)`**(`EEXIST` 시 충돌 롤백) → `WAL:NEW_LINKED`(연결된 `VolumeSerialNumber + FileIndex` 박제) 기록 순서로 생성한다. ② 기존 파일 수정·삭제(`baseStartHash !== null`, `targetOp: 'MODIFY' | 'DELETE'`)는 `WAL:STEP1_ISOLATING` 기록 → 열린 쓰기 배제 핸들 기반 `stageOldPath` 격리 및 해시·DACL 확정(`WAL:STEP2_ISOLATED`) → 수정 파일만 무덮어쓰기 `fs.linkSync(stagedNewPath, target)` 연결 후 `WAL:STEP3_LINKED`(삭제 파일은 `WAL:STEP3_DELETED`) 기록 순서로 진행한다.
   - **WAL 단계·파일 ID 기반 결정론 역순 롤백 및 크래시 복구:** `existsSync` 추측 대신 각 항목의 **마지막 확정 WAL 단계**로 정확히 복구하며 개별 `try` 블록으로 `0..k-1`을 끝까지 완주한다: ① **`WAL:RB_ISOLATED`에서 중단된 재개 항목**은 `rollbackStagePath`에 격리해 둔 파일을 최우선 확인해 사용자 후속 편집본(`!== postImportHash` 또는 `FileIndex` 불일치)이면 `fs.linkSync(rollbackStagePath, A)`로 즉시 되살리고(종료 `5`), 미편집 반입본이면 원본 백업을 복원(`WAL:RB_RESTORED`)한다. ② **`WAL:STEP1_ISOLATING` 중단 항목**은 원본 이동 전이므로 `A`를 무접촉 보존하고, **`WAL:NEW_INTENT` 중단 항목**은 `A`가 존재할 때 열린 핸들의 `FileIndex`가 `stagedNewPath`와 동일한 하드링크인 경우에만 제거(외부 작업이 생성한 별개 파일은 해시가 같아도 보존)한다. ③ **`WAL:STEP2_ISOLATED`(새 링크 연결 전 크래시) 및 `WAL:STEP3_DELETED`(삭제 반입)**만 빈 `A`에 검증된 `stageOldPath` 백업을 `fs.linkSync(backupPath, A)`로 복원한다. ④ **`WAL:NEW_LINKED` 및 `WAL:STEP3_LINKED`(반입 연결 완료 항목)**는 `A`를 쓰기 배제 핸들로 열 때 이미 외부에서 삭제(`ERROR_FILE_NOT_FOUND`/`ENOENT`)되었으면 **시점과 무관하게 사용자 후속 삭제로 통일 존중하여 옛 백업을 되살리지 않고 비워 둔 채 종료 `5`만 마킹**하며, `A`가 열리면 `WAL:RB_ISOLATED` 기록 후 `rollbackStagePath`로 옮겨 해시와 `FileIndex`가 반입본 그대로일 때만 원본 백업 복원(신규는 `unlinkSync`, 후속 편집 시 `fs.linkSync(rollbackStagePath, A)` 보존 및 종료 `5`) 후 `WAL:RB_RESTORED`를 기록한다.

---

## 7. [자율 진화 기업 운영체제] `SYNK CORTEX × ORIGIN v3` 통합 커널 · 6대 자동화 축 · 최신 기술 즉시 흡수 아키텍처

### 7-1. 『하나의 심장(`SYNK CORTEX`), 두 개의 격리된 팔(`ORIGIN v3` vs `Solio Chief`)』 3중 물리 격리

회사 전체가 시간이 지날수록 하나의 유기적 엔진으로 완전 자동화되면서도 고객용 제품(`솔리오 치프`)과 법인 총괄(`오리진`)의 권한·기억이 절대 섞이지 않도록 3중 경계를 코드와 DB로 강제한다.

1. **패키지 & 빌드 번들 물리 격리 (`tools/check-solio-isolation.mjs`):**
   - **`packages/synk-core` (공용 순수 인텔리전스 커널):** `trace.mjs`, `state.mjs`, `reward.mjs` 및 비식별 ONNX 추론 스키마만 담으며 고객용 웹·솔리오·내부 도구가 안전하게 공유한다.
   - **`packages/origin-kernel` (법인 자율 경영·전 부서 업그레이드·기술 흡수 전용 커널):** 기존 오리진의 검증된 핵심 상태기계(`오리진판.js`, `오리진선점.cjs`, `오리진RSI.js`, `오리진수집연계.js`, `오리진반응판정.js`, `SHIFT` 3원장)를 흡수하고 신규 `오리진자율엔진.mjs`·`이해도검문.mjs`·`기술흡수관문.mjs`를 통합한다. 모든 고객용·공용 대상(`desktop/`, 공개 `experiences/`, 고객 웹 `/account/`, `packages/synk-core`, `packages/motif`, `packages/atlas`) 빌드 시 `check-solio-isolation.mjs`가 ① **AST 모듈 그래프에서 `packages/origin-kernel/**` 및 내부 `tools/**` 전체 참조 0건을 검사할 뿐 아니라, ② 패키징 완료된 최종 산출물(`app.asar` 내부 파일 목록 및 공개 웹 배포 디렉터리 트리)까지 전수 스캔하여 미참조 정적 파일로라도 법인 전용 커널·내부 도구 파일이 1건이라도 포함되면 즉시 종료 `2`로 빌드를 차단**한다.
2. **DB Role 4분리 격리 (`c19`):** `ORIGIN v3`와 `기술흡수관문`은 고객 적재·스크럽용 `tier4_system_worker`와도 분리된 전용 **`tier4_origin_autonomy`** 역할만 사용한다. `tier4_origin_autonomy`는 고객 원문 테이블(`synk_decision_traces`, `synk_micro_signals`, `synk_human_diffs`, `synk_delayed_rewards`)에 대한 **직접 `SELECT` 권한이 `0`**이며 오직 ① 비개인 `SYSTEM_INTERNAL` 실시간 운영 지표와 ② `learning_enabled = true` + 연령 적격 + `SCRUBBED_VERIFIED` + 유예 만료 시간창(`training_eligible_after`) + **서로 다른 적격 회원 `count(distinct synk_user_id) >= 10`**을 물리 분리해 반환하는 `get_origin_sanitized_task_metrics` 집계 RPC 및 자율·기술흡수 상태 전이 RPC만 호출할 수 있고(카나리 관측 기록은 독립 `tier4_system_worker` 전담), 반대로 고객·익명 경로(`tier4_user_backend`, `tier4_anon_ingestor`)의 자율 운영 테이블 접근 권한은 `0`이다.
3. **기억 단방향 비식별 경계:** 솔리오 고객의 사적 모티프 원문·대화는 `ORIGIN v3` 기획 입력으로 절대 유입되지 않으며, 자율 기획은 오직 공개 외부 벤치마크, 엔터 부서 내부 작업 실측, 공개 사이트 방문·핵심 행동 집계, 그리고 `learning_enabled = true` + `SCRUBBED_VERIFIED` 비식별 집계 지표만 소비한다.

### 7-2. 6대 최상위 자동화 축(`SixAxisAutonomyScore`) & 편법 방지 파레토-조화 목적함수

단순 스케줄러가 아니라 현존 AI 테크 기업들의 워크플로우보다 한 차원 높은 자가 발전 자동화를 구현하기 위해, 모든 부서 업그레이드(`synk_autonomy_cycles`)와 최신 기술 도입(`synk_frontier_assimilations`)을 아래 **6대 정량 축($A_1 \dots A_6 \in (0, 1]$)**으로 매 회차 채점하고 역전파한다.

| 자동화 6대 축 (전 축 $\text{clamp}(\cdot, 0.0100, 1.0000)$ 정규화) | 정량 측정 산식 (`c19` 실측 원천 · 착수 전/사후 열 분리) | 자율 진화 제어 장치 |
|---|---|---|
| **1. 작업 이해도**<br>(`Comprehension`, 사후 6축 $A_{\text{comp}}$ vs 착수 전 `comprehension_preflight_score`) | **착수 전 게이트 열(`comprehension_preflight_score`):** `이해도검문.mjs` 정적 스펙 점수. **사후 6축 열(`score_comprehension`):** $\text{clamp}(\text{preflight} \times \text{무반려율} \times \text{무수정채택률}, 0.01, 1.0)$ | **착수 전 `comprehension_preflight_score < 0.8500` 하드 차단 (`COMPREHENSION_PREFLIGHT_BELOW_THRESHOLD`):** 대상 AST 심볼 실존·`공통작업선호.md` 금지선·기계 검증 완료조건 미달 시 워커 투입 전 즉시 반려. |
| **2. 적합성**<br>(`Fitness`, $A_{\text{fit}}$) | $\text{clamp}(\text{RSI 근거·약점 정합도} \times \text{D+14 전환율 달성비}, 0.01, 1.0)$ | `ALL <= 25%` 슬롯 상한으로 내부 배관 과잉을 막고, 배포 14일 뒤 전환율 `< 5%`(방문 `>= 60`) 기능은 **자동 폐기·청소 카드(`D14_DEPRECATE`)**를 발의해 레거시 재적체를 자정. |
| **3. 퀄리티**<br>(`Quality`, $A_{\text{qual}}$) | $\text{clamp}(\text{블라인드 맞대결 승률} \times (1 - \text{회귀·슬롭 적발률}), 0.01, 1.0)$ | 절대 바닥선 `>= 0.8500` + 코드 `[ID]`별 `ERR_ASSERTION` Red-to-Green 회귀 시험 + 이기종 교차 검수 + 영상 굽기 전 컷 개연성·얼굴 일관성 전수 검문. |
| **4. 똑똑함**<br>(`Intelligence`, $A_{\text{intel}}$) | $\text{clamp}(\text{고난도 자력 해결률} \times \text{sigmoid}(\text{결함 재발 감소 Lift}), 0.01, 1.0)$ | 난도 기반 4단 라우팅(`L0 → L1 → Opus/Sol → r3 Astra 핀셋`) 및 반복 병목 도구를 스스로 고치는 일일 1건 `SYSTEM_SELF_OPTIMIZE` 루프. |
| **5. 빠름**<br>(`Speed`, $A_{\text{speed}}$) | $\text{clamp}(T_{\text{target}} / \max(T_{\text{p95}}, 1), 0.01, 1.0)$ (런타임 P95 지연 및 신호→배포 리드타임) | **4슬롯 `Warm Worktree Pool`**(`git fetch` + `git checkout --detach --force <targetSha>` + `git reset --hard <targetSha>` + `git clean -ffd` 후 `HEAD^{tree}` 일치 단언, `< 5초`) + `L0(<1ms)` / `Sovereign(<50ms)`. |
| **6. 효율성**<br>(`Efficiency`, $A_{\text{eff}}$) | $\text{clamp}(\text{sigmoid}(\text{토큰·달러 절감률}) \times \text{무개입 수렴도}, 0.01, 1.0)$ | 무료 API 크레딧 만료순 선소진 → 멀티벤더 잔여 한도 동적 밸런싱(단일 벤더 고갈로 인한 회차 2초 중단 근절) → `SYNK Refinery` 한계비용 `\$0` 증류. |

- **편법(Reward Hacking) 및 누적 침식 원천 차단 서버 조화 수식:** 속도와 비용만 올리고 퀄리티나 작업 이해도를 깎는 왜곡을 막기 위해, `engine.synk_guard_frontier_assimilation()` 트리거가 DB 내부에서 직접 조화점수 $H_{\text{6D}} = 6 / \sum_{k=1}^{6} A_k^{-1}$을 산출하고 `submit_frontier_benchmark_and_route`가 4자리 선반올림 점수 및 현행 활성 챔피언의 저장 점수·미탐 건수를 직접 대조하며 **① 퀄리티 절대 하한($A_{\text{qual}} \ge 0.8500$) 및 무후퇴($\Delta A_{\text{qual}} \ge -0.0050$), ② 작업이해도 절대 하한($A_{\text{comp}} \ge 0.8500$) 및 무후퇴($\Delta A_{\text{comp}} \ge -0.0050$), ③ 고위험 미탐 정수 건수 및 비율 무증가($N_{\text{FN,challenger}} \le N_{\text{FN,champ}}$ 및 $\Delta \text{FN}_{\text{high}} \le 0$), ④ 조화점수 순증($H_{\text{6D,challenger}} \ge \min(1, H_{\text{6D,base}} + \min(0.0100, 0.25(1 - H_{\text{6D,base}})))$ 및 $H_{\text{6D,base}} < 1$일 때 엄격 순증 $H_{\text{6D,challenger}} > H_{\text{6D,base}}$)** 4개 조건을 동시에 통과한 기술·최적화안만 승격시킨다.

### 7-3. 전 부서 무인 업그레이드 & 시스템 자가 최적화 엔진 (`tools/오리진자율엔진.mjs`)

1. **멀티벤더 무중단 스웜 & `Warm Worktree Pool`:**
   - `.tmp/오리진/_warm_pool/slot-{1..4}`에 상시 초기화된 격리 사본 4개를 유지하여 워크트리 준비 시간을 18~65분에서 **5초 이내**로 단축한다.
   - 단일 Claude 크론 의존을 벗고 작업 성격과 실시간 잔여 쿼터에 따라 **화면·체험은 원격 오푸스 8슬롯(`--로컬대체`), 백엔드·자동화·시험은 로컬 격리 `GPT워커`(Sol/Astra), 대외 신뢰도 카피는 네온·카본 슬롯**으로 자동 배선하여 특정 벤더 주간 한도가 100% 차도 파이프라인이 멈추지 않는다.
2. **수집 → 이해도 검문 → 구현 → 실측 자정(Self-Pruning) 완전 폐루프:**
   - **전 부서 업그레이드(`DEPT_UPGRADE`):** 24시간 수집 서버 스냅샷(`오리진수집연계.js`), `SHIFT` 0/10/30일 기회 원장, 사이트 이탈·방문 지표를 감지해 부서 약점을 겨냥한 기획 장을 자동 생성하고, `오리진RSI` 근거 관문과 `이해도검문.mjs`(`>= 0.8500`) 통과 즉시 `워커검수루프.js`로 구현·교차검수·배포까지 무인 완결한다.
   - **D+14 실측 환류(`D14_REACTION_FOLLOWUP`):** 배포 14일 뒤 `오리진반응판정.js` 결과에 따라 `확장`은 심화 후속 카드를, `수정`은 병목 교정 카드를, `폐기`는 미사용 코드 제거 카드를 자동 발의한다.
   - **시스템 자가 최적화(`SYSTEM_SELF_OPTIMIZE`, KST 일 최대 1건 하드 캡):** 고객 원문 테이블을 직접 조회하지 않고 **`tier4_origin_autonomy` 권한의 `engine.get_origin_sanitized_task_metrics(24)` 집계 RPC(`internal_ops_metrics` 실시간 내부 지연·에스컬레이션 및 `member_k_anon_metrics` 비식별 `distinct 회원 >= 10` 지표)**와 로컬 검수 집계 로그를 매일 스캔해 비성역 도구 최적화·결정론 코드 증류 패치를 스스로 만들고 골든셋 전후 실측 통과 시 자동 반영한다.

### 7-4. 최신 기술 최우선 선점 · 증명된 방법 결합 · 무중단 자동 이식 (`tools/기술흡수관문.mjs`)

새로운 모델·논문·오픈웨이트·도구가 출시될 때 가장 먼저 포착하되 생짜 유행에 휘둘리지 않고 **우리가 이미 증명한 도메인 자산과 결합해 한 차원 높은 무기로 업그레이드**하는 5단계 자동 흡수 파이프라인이다.

1. **Stage 1 (`0-Hour Radar` · 호출 약관과 출력 역증류 약관 분리 · 사전 유료 평가 승인):** 유호님이 워크스페이스/텔레그램에 공유하신 팁(`팁장부동기.js` 즉시 트리거)과 글로벌 릴리스 레이더(신규 LLM/Decision/Video/Audio API, HuggingFace 오픈웨이트, MCP/컴파일러)를 즉시 접수한다. 장기 하드웨어는 `FROZEN_DROP`으로 분리하고, ① **서비스 호출 허용(`license_and_tos_verified`: 상업 이용·입력 비학습·봇 자동화)**과 ② **출력물 자체 모델 가중치 역증류 허용(`distillation_allowed`: 미확인·상용 약관 제한 시 기본 `false` Fail-Closed)**을 분리 검증한다. 무료 체험이 없어 첫 100건 벤치마크 자체에 신규 유료 계약이 필요한 후보는 `requires_paid_benchmark = true`로 등록해 비용 상한이 명시된 `BENCHMARK_APPROVAL_REQUIRED` 사전 평가 승인을 먼저 받은 뒤에만 Stage 3을 실행한다.
2. **Stage 2 (`Proven-Method × New-Tech` 하이브리드 합성):** 새 기술로 기존 파이프라인을 무작정 덮어쓰지 않고, 해당 도메인의 **SYNK 정본 검증 자산**(`proven_method_anchor` — 영상: `S01~S77 만족사례 + cinema24 180도 셔터 + 얼굴 좌우빛 정량 잣대`, 학습: `FSRS-6 + 자모 비트벡터`, 디자인: `대표 홈페이지 흑백 에디토리얼 바닥선`, 코딩: `워커기억주입 + Red-to-Green 단언 게이트`) 위에 새 기술 부품만 결합한 하이브리드 도전자(`Compound Challenger`)를 격리 샌드박스에 구성한다.
3. **Stage 3 (고정 골든셋 `N >= 100` 6축 블라인드 맞대결):** 비개인 골든 픽스처에서 현행 챔피언과 하이브리드 도전자를 블라인드 대결시켜 4자리 정규화 6축 점수, 고위험 미탐 정수 건수(`challenger_high_risk_fn_count <= champ`), `benchmark_sha256`을 `submit_frontier_benchmark_and_route`에 제출한다(미달 시 `reopen_trigger`와 함께 `REJECTED_WITH_REOPEN` 보관).
4. **Stage 4 (카나리 실관측 `N >= 100` 드레인 핫스왑 & 무고착 회귀 즉시 롤백):**
   - **무인 카나리 허용 경계:** 기보유 예산·무료·로컬 오픈웨이트 범위 내 비성역이면서 **실사용자 데이터를 새 외부 호스트로 전송하지 않는(`sends_user_data_external = false`, 합성·내부 부서 작업 또는 로컬 추론)** 기술만 `CANARY_ASSIMILATED`(10% 트래픽)로 즉시 자동 배선한다. 독립 워커(`tier4_system_worker`)가 `outcome_finalized = true` 확정 trace만 `system_record_frontier_canary_observation`으로 기록하며, 신규 배정 드레인(`CANARY_DRAINING`, 미결 trace 0건 확인) 후 실관측 `N >= 100`, 정수 교차곱 오류율 `<= 2.0%`, 최근 5건 연속 실패 없음이 슬롯 잠금 안에서 모두 확인될 때만 `promote_frontier_assimilation`이 주력 챔피언을 교체한다(**연속 실패 `>= 5`건 즉시, 최소 표본 `N >= 20`에서 오류율 `>= 5.0%` 즉시, 또는 `N >= 100`·카나리 72시간 도달 시점에도 오류율 `> 2.0%`로 승격 미달인 고착 후보**는 `rollback_frontier_assimilation`이 직전 검증 챔피언으로 1초 내 자동 원복).
   - **법인 소유자 서명 승인 경계:** 신규 유료 계약(`requires_paid_contract`), 성역 파일 접촉(`touches_sanctuary`), 또는 **실사용자·학습자 데이터를 새 외부 호스트로 전송(`sends_user_data_external`)**하는 기술은 무조건 `APPROVAL_REQUIRED`로 멈춰 유호님께 실측 비교표를 올리고, `record_owner_autonomy_approval` 서명 승인 통과 후에도 동일하게 `start_approved_frontier_canary` 100건 실관측 카나리 게이트를 거쳐 승격한다(승인 대기 중 슬롯 챔피언이 바뀌면 `reset_or_reject_frontier_candidate`로 재벤치마크 복귀).
5. **Stage 5 (`SYNK CORTEX` 고유 엔진 약관 준수 상향 역증류):** 새로 챔피언에 오른 기술이 생산하는 성공 궤적 중 **`distillation_allowed = true`가 검증된 오픈웨이트·허용 공급자 궤적과 순수 인간 확정 교정·사후 물리 보상 신호만** `SYNK Refinery`(`고유엔진증류팩.mjs`)로 유입되어 4대 고유 엔진(`Taste-1`, `Fluency-1`, `Motif-Policy-1`, `Guard-1`)의 가중치 고점을 합법적·자동으로 끌어올린다.

### 7-5. 유호님(회장) × 자율 엔진 권한 헌장 (`CEO Autonomy Charter`)

- **엔진 100% 무인 자율 영역 (사전 질문 금지 → 아침 9시 무음 다이제스트 1통 요약):** 6부서 벤치마킹·병목 수집, 기보유 예산 내 최신 기술 샌드박스 6축 맞대결 및 카나리 승격·롤백, `작음`·`중간` 부서 업그레이드 기획→이해도 검문→구현→교차검수→배포, D+14 실측 기반 확장·수정·폐기 청소, 비성역 시스템 자가 최적화 및 고유 엔진 주기적 재학습.
- **유호님 전용 4대 고유 영역 (하루 최대 3건 압축 브리핑 `DAILY_OWNER_BRIEFING_CAP`):**
  1. **현장·대외 실물 행동:** 외부 특강, 직원 교육, 핵심 파트너 미팅, 법인 계약·인증.
  2. **비전 & 신규 아이디어 스파링:** 제미나이(네온)와의 대화로 구상하는 새 사업·콘셉트(확정 즉시 `본질.md` 또는 `시안` 카드로 컴파일되어 하위 자율 엔진이 전 부서에 자동 전개).
  3. **자본·대규모·성역 원클릭 승인:** 신규 유료 과금 계약, `크기: 큼` 신제품 기획, 성역(`SANCTUARY_PATTERNS`) 아키텍처 변경(`record_owner_autonomy_approval` 서명).
  4. **최초 브랜드 안목 시드(`Seed Taste`):** 새 브랜드 룩이나 신규 PULSE 주연 모델 첫 기준 컷의 최초 `고르심` 도장 1회(이후 변주·양산은 `SYNK-Taste-1`이 복제).

---

## 8. [최단 경로 마스터플랜] 8주 출시 로드맵 · 12개월 고유 엔진 및 완전 자율 기업 로드맵 · 첫 72시간 실행안

| 단계 | 목표 및 핵심 산출물 | 완료 검증 기준 |
|---|---|---|
| **W1 (즉시)** | 진본 검증 `살생부검증.mjs` + Phase 1 숙청 + 좀비 수집기 TTL + `판단모델.js`·`워커기억주입`·`워커검수루프` + 4슬롯 `Warm Worktree Pool` 개통 | 폐기 `experiences/` 16개·`hermes-synk`·죽은 원장 11종 제거, 격리 사본 준비 `< 5초`, 예약 타임아웃 0건, 단위 시험 전량 녹색. |
| **W2** | `packages/synk-core` + `packages/origin-kernel`(`check-solio-isolation.mjs` 격리) + `SYNK-talk` `c19` DDL(자율·기술흡수 원장 포함) + `원장스풀러.js` 개통 | `마이그레이션_합본.js --check` 통과, `pg_current_xact_id`/`_if_assigned` 격리·익명 RPC·외골격 인가·6축 파레토 및 법인 소유자 서명 DB 시험 통과. |
| **W3~W4** | 14개 System 2 과소비 지점 `L0/L1` 전환 + **`이해도검문.mjs`(`>=0.85`)·`오리진자율엔진.mjs`·`기술흡수관문.mjs` 가동** + Phase 2 해체 및 `c20` 드롭 | `synk-town`·은퇴 테이블 7종 무손실 제거, 첫 검수 통과율 `50%+` 돌파, 신규 모델/팁 6축 샌드박스 자동 벤치마크 개통. |
| **W5~W6** | `ATLAS` 적격 층(`tier 1..4`) `0.80/0.20` 양수 서포트 탐색 + 드라마 실전 발화(`onset_latency_ms`) + `가상학습자검문.mjs` | 드라마 전사 후 판정 P95 `< 250ms`, 모든 도착 순열 지연 힌트 감액 및 익명→회원 귀속 검증. |
| **W7~W8** | `MOTIF` × 웹 `/account/` 기억 일원화 + `get_exoskeleton_student_brief` 기반 오프라인 교실 1.5초 HUD 마감 + D+14 자정 루프 연결 | **2027.02 `미리 서울`·`나의 서울 드라마`·오프라인 교실 출시**, 전 트래픽 정본 원장 무손실 적재. |
| **M3~M6** | `tools/고유엔진증류팩.mjs` 가동 → **`SYNK-Taste-1` & `SYNK-Motif-Policy-1` 로컬 RTX 5090 학습·카나리·졸업** + 프론티어 기술 자동 역증류 | 골든셋 200건 & 카나리 실트래픽 200건 통과 후 솔리오·모티프 **인프로세스 영구 로컬 무전송 추론** 전환. |
| **M6~M12** | **`SYNK-Fluency-1` & `SYNK-Guard-1` 졸업** + `SYNK CORTEX × ORIGIN v3` 전 부서 완전 무인 자율 진화 체제 완성 | 외부 API 의존 `< 15%`, 유호님은 특강·교육·아이디어 구상·실물 행동만 전담하는 자율 진화형 1인 기업 OS 정착. |

### 승인(Gate 2) 즉시 집행할 첫 72시간 액션 플랜 및 필수 검증 시험

1. **Day 1 (진본 검증 살생부 게이트 & Phase 1 대숙청 & 좀비 파이프라인 지혈 & Warm 사본 풀):** `tools/살생부검증.mjs` + `tools/check-solio-isolation.mjs` + 단위 시험 통과 후 Phase 1 삭제, `카본조사.js` 6시간 TTL 패치, `claude-sched` 단순 편성 4잡 무(無)워크트리 Node 전환 및 4슬롯 `Warm Worktree Pool` 구성.
2. **Day 2 (`packages/synk-core` · `packages/origin-kernel` & `SYNK-talk` `c19` DDL & 세그먼트 소거형 `원장스풀러.js` 개통):** `20261210120000_synk_tier4_ledgers_c19.sql` 체크섬 봉인 및 DB 시험(`pg_current_xact_id()` / `pg_current_xact_id_if_assigned()` XID 미할당 읽기 전용 풀 재사용 Fail-Closed 및 `READ ONLY` 조회 호환, 익명 적재 RPC, `DEFERRABLE` 계보 일괄 귀속, 무교착 잠금 순서 및 양방향 보상 감액, 학습 중 탈퇴 배치 `retrain_due_at` 하드 만료, `get_exoskeleton_student_brief` IDOR 및 격리 행 제외, **`synk_frontier_assimilations` 6축 조화점수 서버 산출·드레인 카나리 100건 실관측 승격·직전 챔피언 원자 롤백, `synk_autonomy_cycles` `comprehension_preflight_score < 0.85` 착수 차단·자정 무경합 일일 무인 빌드 캡·법인 단독 소유자 서명 승인 바인딩**) 통과.
3. **Day 3 (`판단모델.js` · 3대 파일럿 · `워커기억주입.js` · `이해도검문.mjs` · `워커검수루프.js` · `기술흡수관문.mjs` 개통):** `tests/판단모델.test.js`, `tests/워커기억주입.test.js`, `tests/워커검수루프.test.js`, `tests/오리진자율_기술흡수.test.js`(성역 파일 무인 패치 종료 `2` 차단, `솔리오` `app.asar`·공개 번들 내 `origin-kernel` 및 `tools/**` 참조·정적 파일 유입 차단, 유료·성역·신규 외부 호스트 개인데이터 미승인 승격 차단, 카나리 회귀 시 직전 챔피언 자동 원복) 전량 통과.
