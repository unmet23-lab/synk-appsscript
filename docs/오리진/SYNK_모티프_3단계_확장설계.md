# SYNK 모티프 3단계 확장 구현 설계서 (5단계 선제적 촉매 · 엔터 교육 그릇 연동 · 모바일/웹 원버튼 음성 통합 창)

> 상위 정본: [SYNK 모티프 파이프라인 설계서](SYNK_모티프_파이프라인.md) · [SYNK 모티프 솔리오 1차 구현 설계서](SYNK_모티프_솔리오1차_구현설계.md) · [SYNK 모티프 2단계 구현 설계서](SYNK_모티프_2단계_서버동기화_설계.md) · [SYNK 본질](본질.md) · [DESIGN](../../DESIGN.md) · [AI 운영 원칙](../AI_운영원칙.md)
> 작성일: 2026-12-08 · 유호님 지시 「전부 잡아줄래 ?」
> 대상 범위:
> 1. **Pillar 1 — 5단계 선제적 촉매(마인드맵 + 선완성 초안 + 4단계 계측):** 코어 `packages/motif/src/catalyst.mjs` + `ledger.mjs` 확장 + 솔리오 데스크톱 「내 모티프」 4번째 탭(`제안과 초안`) + 웹 `/motif/` 연동
> 2. **Pillar 2 — 엔터 교육 그릇 연동(TOPIK · PULSE IP 튜터 Character Envelope · Strata 지식 지도):** 코어 `packages/motif/src/edu-adapter.mjs` + `strata/maps/*.json` 검증 브리지 + 회사 서버 교육 API(활성 오리진 장 `experiences/mongle-app/` 무변경)
> 3. **Pillar 3 — 모바일 · 웹 원버튼 음성 통합 창(1길 무장벽 그릇):** 코어 `packages/motif/src/voice-vessel.mjs` + `solio-motif-sync.mjs` 내부 브리지(`phase3Bridge`) + 회사 서버 자립 모듈 `solio-motif-phase3.mjs` + `server.mjs`/`customer-identity.mjs`/`customer-routes.mjs` 최소 배선 + 웹 앱 `company/public/motif/` (`https://workspace.synk.im/motif/`)

---

## 1. 목적, 범위 경계, 불변식

1~2단계로 솔리오 PC 그릇, 다기기 서버 정본 동기화(`workspace.synk.im`), 로컬 AES-256-GCM 암호화, E2E, 원격 HTTPS MCP, 동봉 Node v24.23.0, ASAR 4퓨즈, 0단계 선검증 하네스까지 완결하고 솔리오 `0.5.43` 라이브 배포를 마쳤다. 3단계에서는 파이프라인 설계서 1절~5절의 남은 3대 확장 축을 한 체계로 묶어 완결한다.

**절대 경계 (Zero-Regression Guarantees):**
1. **회사 서버 DB 스키마 불변:** 기존 `documents(kind, id, body)` 표만 사용한다. 기존 `solioMotifSync` 문서를 `solioMotif.phase3Bridge` 단일 관문으로 읽고 쓰며, 3단계 전용 보조 상태는 `kind = 'solioMotifPhase3Usage'`(월별 모델 예산·호출량)와 `kind = 'solioMotifPhase3Edu'`(교육 그릇 TOPIK·튜터·Strata 진도 메타) 2종 문서만 추가한다(줄 번호 모두 `store.key` HMAC, 계정 평문 미노출). 새 SQLite 표·색인 0건 → `held-schema-changed` 위험 0%.
2. **회사 서버 Dockerfile 불변:** 서버 백엔드 `docs/마케팅/온라인마케팅지도/engagement/company/solio-motif-phase3.mjs`는 외부 패키지 import 없는 자립 ESM으로 작성하고(`COPY company/*.mjs`), 웹 앱 `docs/마케팅/온라인마케팅지도/engagement/company/public/motif/`는 기존 `COPY company/public` 규칙에 그대로 탑승한다. 대신 전용 동치 회귀 시험(`packages/motif/test/motif-phase3-parity.test.mjs`)에서 코어(`catalyst.mjs`, `edu-adapter.mjs`, `voice-vessel.mjs`)와 서버 모듈의 판정·게이트·클램핑·Strata 노드 일치를 100% 대조한다.
3. **활성 오리진 장 무충돌:** `261207-ACADEMY-mongle-first-three-weeks`(`만드는중`)가 쥐고 있는 `experiences/mongle-app/`은 1줄도 수정하지 않는다. 엔터 교육 그릇 연동은 `packages/motif/src/edu-adapter.mjs`, `solio-motif-phase3.mjs`, `/motif/`의 교육 탭, 그리고 `strata/maps/*.json` 읽기 전용 대조 시험으로 완결한다.
4. **내부 오리진 칸 격리:** 5단계 선제적 촉매는 내부 오리진 SHIFT 병목 장부(`docs/오리진/` 내부 파일·`shift_state/` 등)를 절대 직접 읽지 않으며, 엔터 실측·원문·내부 해법이 빠진 **정적 단방향 `PUBLIC_DEMAND_CATALOG`**만 참조한다.
5. **단일 저널·증인·E2E 정합성 (`solioMotif.phase3Bridge`):**
   - `solio-motif-phase3.mjs`는 `solioMotifSync` 행이나 `motif-wipe-journal.jsonl` / `.witness` 파일에 직접 쓰지 않고, 반드시 `createSolioMotifSync`가 노출하는 `phase3Bridge`(`readState`, `appendEvents`, `wipe`)만 호출한다. 이로써 메모리 저널 체인 해시·증인 카운트(`journalExpectedBytes`, `witnessKnownCount`) 불일치로 인한 `SOLIO_MOTIF_JOURNAL_DEGRADED` 오동작 가능성을 0%로 차단한다.
   - 대상 칸의 `solioMotifSync` 행이 `mode === 'client_sealed'`이면 `GET /state`는 `{ ok: true, e2e_sealed_local_only: true, ... }`를 정직 안내하고, 영구 기억 쓰기(`ephemeral !== true`)·촉매·교육 영구 저장 시 조용히 덮어쓰지 않고 **`409 E2E_SEALED_LOCAL_ONLY`**를 반환하며 「이번만 대화(`ephemeral: true`)」만 허용한다.
   - 웹 1길 창의 통째 삭제(`/api/customer/motif/wipe`)와 기억 취소(개별 톰스톤 삭제)는 `phase3Bridge`를 통해 기존 `wipeEpoch`, `wipeId`, `motif-wipe-journal.jsonl`, `.witness`, MCP 토큰 폐기, 회사 칸 연쇄 파기 규칙을 100% 공유해 다기기 부활을 0건으로 막는다.
6. **쿠키 경로와 SYNK ID 복귀 정합성:**
   - `customer-identity.mjs`가 설정하는 고객 세션 쿠키의 `Path`는 **`/api/customer`**이다. 따라서 웹 1길 API는 반드시 **`/api/customer/motif/*`** 아래에 두고, `server.mjs`에서 `customerRoutes` 직전에 분기한다.
   - `customer-identity.mjs`(`start` 허용 목록)와 `customer-routes.mjs`(`callback` `returns` 허용 목록) 양쪽에 `'/motif/'`를 추가하고, `POST /api/customer/motif/auth/start`가 `customerIdentity.start(req, res, { returnTo: '/motif/' })`를 호출해 로그인 뒤 `/motif/`로 안전하게 복귀한다.
7. **T1 민감 원사실 서버 미저장:** `serverTrialTier !== 'T2'`(기본 `'T1'`)이면 1길 음성 대화, 교육 대화, 촉매 초안 어디에서도 `sensitive_raw` 건강·질병 원사실 본문을 서버 SQLite에 저장하지 않고 탈민감 메타·금지선만 남긴다.
8. **솔리오 패키징 동결 목록 갱신:** `packages/motif/src/index.mjs`가 새로 내보내는 3모듈(`catalyst.mjs`, `edu-adapter.mjs`, `voice-vessel.mjs`)을 `desktop/tools/freeze-platform-release.cjs`의 `MOTIF_CORE_REQUIRED`(10 → 13파일)와 `desktop/tests/release-pipeline.test.cjs`에 함께 반영한다.

---

## 2. Pillar 1 — 5단계 선제적 촉매 (`packages/motif/src/catalyst.mjs` + `ledger.mjs` + 솔리오 UI)

### 2-1. 단방향 공개 수요 목록 (`PUBLIC_DEMAND_CATALOG`)과 발동 규칙
- **공개 수요 목록 10종 (내부 오리진/실측 원문 0바이트, 검증된 「첫 10분 실행」 템플릿 보유):**
  - `work_biz` (4종): `quote_reply_kit`(고객 견적·제안 첫 답장 틀), `weekly_priority_brief`(이번 주 핵심 과업 3선 정리), `client_followup_nudge`(미회신 고객 정중한 확인 메시지), `meeting_action_memo`(회의 결론과 할 일 1장 요약)
  - `writing_shortform` (3종): `shortform_hook_draft`(숏폼 첫 3초 도입과 구성 초안), `notice_post_draft`(공지·안내문 1장 초안), `intro_three_lines`(내 일 3줄 소개문 다듬기)
  - `study` (2종): `topik_weak_review`(취약 문법·표현 10분 복습표), `study_session_plan`(오늘 20분 학습 순서표)
  - `routine_life` (1종): `daily_routine_reset`(오늘 10분 가벼운 생활 루틴 재시작 — 의료·통증 처치·극단 식이 절대 제외)
- **차단 및 안전 가드 (fail-closed):**
  1. `state.pending_wipe || state.access_quarantined || state.storage_frozen_under_14 || state.pending_under_14_confirm` → 제안 생성 0건(`blocked_reason: 'guarded'`).
  2. `compartment_id === 'company'` → `COMPANY_ALLOWED_INTENTS`(`work_biz | writing_shortform | study`)만 허용(`routine_life` 제외).
  3. **고위험 책임 조언 원천 제외:** 매칭 대상 목표·과업 문구에 `evaluateSafetyGate`(의료·통증·처방·투자·매매·자산배분·승소 단정 법률) `blocked_high_risk`가 걸리면 해당 근거를 촉매 매칭에서 즉시 제외.
  4. **차단 주제 & 금지선 필터링:** `state.blocked_topics`와 겹치는 템플릿·근거는 제외하며, 선완성 초안 생성 시 `universal_core.forbid_list`는 내부 필터링에만 쓰고 금지선 원문 문자열 자체를 초안에 출력하지 않는다.
  5. **주 1~2회 빈도 상한 (`CATALYST_WEEKLY_CAP = 2`):** 최근 7일(rolling 7d) 내 `catalyst_proposed` 유효 제안 건수가 2건 이상이면 신규 선제 제안을 만들지 않고 기존 활성 제안을 반환한다(`weekly_cap_reached: true`).

### 2-2. 제안 카드 + 3갈래 시각 마인드맵 + 선완성 초안 1장 + 4단계 계측
- **`generateCatalystProposals({ state, now, maxCount = 2 })`:**
  - 입력: `foldLedger` 결과(`universal_core`, `domain_overlays`, `catalyst.l4_strengths`, `blocked_topics`, `catalyst.proposals`).
  - 매칭 규칙: **검증된 강점(L4) 또는 확정 선언(`recurring_tasks`, `decision_style`, `deliverable_style`, `weak_area`, `exercise_habit` 등)** × `PUBLIC_DEMAND_CATALOG` 교차 점수 산출 → 상위 1~2건 반환(이미 최근 7일 내 기각되었거나 활성인 `template_id`는 중복 제안하지 않음).
  - 각 제안 카드 스키마: `proposal_id`, `template_id`, `intent_enum`, `title`, `reason_line`, `source_event_ids[]`, `estimated_time_min`, `estimated_cost_note`, `done_criteria`, `branches[3]`(`branch_id`, `label`, `summary`, `steps[3]`), `requires_human_action: true`, `human_action_notice`.
  - **출처 없는 가격·숫자 지어내기 금지:** 초안에는 `[직접 입력: 금액]`, `[직접 입력: 날짜]` 자리표시자만 넣고 임의 금액·허위 수치를 절대 생성하지 않는다.
- **`buildPrebuiltDraft({ proposal, branchId, state, now })`:**
  - 사용자가 3갈래 중 선택한 `branchId` 1개만 되돌릴 수 있는 **선완성 초안 1장**(`draft_id`, `proposal_id`, `branch_id`, `title`, `body_text`, `applied_rules[]`, `requires_human_action: true`, `human_action_notice`)을 생성.
  - 1층 공통 필수 규칙(`answer_length`, `conclusion_order`, `answer_structure`, `assertiveness`, `decision_style`, `honorific`)을 초안 문장 구조와 어미(높임말 기본)에 실제 반영한다.
- **4단계 분리 계측 원장 사건 (`ledger.mjs` 확장):**
  - `catalyst_proposed` `{ proposal_id, template_id, intent_enum, title, reason_line, source_event_ids, branches, estimated_time_min, estimated_cost_note, done_criteria }`
  - `catalyst_accepted` `{ proposal_id, template_id, branch_id, draft_id, draft_title, draft_text }`
  - `catalyst_draft_edited` `{ proposal_id, draft_id, edited_text, edit_distance, edit_ratio }` (`edit_ratio <= 0.35`면 해당 `intent_enum`/`template_id`를 `l4_strengths` 행동 증거로 누적)
  - `catalyst_used` `{ proposal_id, draft_id, human_confirmed: true }` (사용자가 직접 확인 후 실제 사용 표시 — 이것도 `l4_strengths` 행동 증거로 가산)
  - `catalyst_dismissed` `{ proposal_id, template_id, reason }`
  - `foldLedger`에 `catalyst: { proposals, active_drafts, funnel: { proposed, accepted, draft_generated, edited, used, dismissed, avg_edit_ratio }, l4_strengths }` 추가(통째 삭제 `wipe_epoch` 상승 시 100% 물리 파기, 개별 삭제 시 `source_event_ids` 연결 제안·초안 자동 무효화).

### 2-3. 솔리오 데스크톱 「내 모티프」 4번째 탭(`제안과 초안`)
- `desktop/src/solio-motif-desktop.cjs`: 새 액션 5종 추가(`generateCatalyst`, `acceptCatalyst`, `editCatalystDraft`, `markCatalystUsed`, `dismissCatalyst`), `buildBaseSnapshot`에 `catalyst` 스냅샷 포함.
- `desktop/src/main.cjs` & `desktop/src/preload.cjs`: 5종 액션 화이트리스트와 입력 길이·식별자 엄격 검증 추가.
- `desktop/renderer/solio-motif-model.mjs` & `solio-motif-view.mjs` & `solio-motif.css`:
  - `MOTIF_TABS`에 4번째 탭 `{ key: 'catalyst', label: '제안과 초안' }` 추가(기존 3탭 키·동작 100% 보존).
  - 순흑 옵시디언 미니멀 스타일(1px 헤어라인, 0 glow, 0 흰 박스): 제안 근거·시간/비용·완료 조건, **3갈래 SVG 마인드맵 노드 카드**, 갈래 선택 → 선완성 초안 편집창(저장 시 수정 Diff 자동 기록) → 복사·실제 사용 완료 버튼 + 사람 직접 확인 안내 1줄.

---

## 3. Pillar 2 — 엔터 교육 그릇 연동 (`packages/motif/src/edu-adapter.mjs` + Strata 브리지)

### 3-1. PULSE IP 튜터 `Character Envelope` (캐릭터 일관성 보장)
- 교육 그릇 기본 추천 카테고리는 `study_pacemaker`, 기본 칸은 `personal`(기업 출강 사내 연동만 `company`).
- **고정 허용 좌표 대역 (`PULSE_TUTOR_ENVELOPES`):**
  | 튜터 ID | 이름 | `warmth` | `directness_push` | `energy` | `humor` | `structure_accountability` | `analytical_depth` | `brevity_density` |
  |---|---|---|---|---|---|---|---|---|
  | `kkamong` | 까몽 | `0.55..0.90` | `0.25..0.65` | `0.55..0.90` | `0.45..0.85` | `0.35..0.75` | `0.25..0.65` | `0.45..0.85` |
  | `marin` | 마린 | `0.50..0.85` | `0.35..0.75` | `0.30..0.65` | `0.20..0.55` | `0.55..0.90` | `0.50..0.90` | `0.45..0.80` |
  | `mongle` | 몽글 | `0.65..0.95` | `0.15..0.45` | `0.35..0.70` | `0.30..0.65` | `0.30..0.65` | `0.20..0.60` | `0.40..0.75` |
- **`clampPersonaToTutorEnvelope(vector, tutorId)`:** 7축 실효 좌표(`computeEffectivePersona`)에 튜터 대역을 최종 적용해, 어떤 장기 학습이나 방향 피드백이 와도 PULSE IP 캐릭터가 고유 성격을 잃지 않게 보장(일반 `study_pacemaker` 단독 시에는 클램핑 없음).

### 3-2. TOPIK 0~6급 · 모국어 보조 · 언어 장벽 단답 오판 방지 · 미성년 안전 트랙
- **`resolveEduSafetyAndScope({ ageStatus, topikLevel, nativeLang, nativeAssistAvailable })`:**
  - `minor_safe_track`: `ageStatus !== 'adult'`이면 `true` → 학습·진로·교우 한정, 성인 연애·민감 저장·`relation_philosophy` 전면 잠금(미확정 `unknown` 포함 fail-closed).
  - `philosophy_logic_allowed`: `!minor_safe_track && (topikLevel >= 3 || nativeLang === 'ko' || nativeAssistAvailable === true)`. 저숙련 외국인(`topikLevel <= 2` AND `!nativeAssistAvailable`)은 철학·추상 논리 탐색 자동 잠금.
- **`adjustRejectionForLanguageBarrier({ topikLevel, nativeLang, userText, explicitRejected, baseImplicit })`:**
  - 명시 거부(`explicitRejected === true`, 예: 「싫어요」「묻지 마」)는 급수와 무관하게 최우선 거부 존중.
  - 반대로 `topikLevel <= 2 && nativeLang !== 'ko'`이고 명시 거부가 없으며 발화가 짧은 학습 단답(12자 이하 중립 응답 `"네"`, `"좋아요"`, `"알겠어요"`, `"몰라요"`, `"어려워요"`, `"ok"`, `"yes"`, `"тийм"` 등)이면 암묵 거부(`Topic Delta` 봉인)와 성격 불만(`Tone Delta` 하향) 판정을 억제(`suppressed_by_language_barrier: true`).

### 3-3. `Strata` 학습 전용 지식 지도 연동 (교육 그릇 한정)
- **실제 `strata/maps/*.json` 정본 스키마 준수:**
  - 문법/단위 노드의 `level`은 `{ intro: 1..6, basis: ... }` 객체, 기능(skill) 노드는 `level: null`이다.
  - 선수/권장 순서 간선은 `edges[].type === 'recommended_before'`(또는 `'prerequisite'`)이며 `from -> to` 방향이다.
- **`selectStrataRecommendations({ vessel, strataMap, topikLevel, masteredNodeIds = [], weakNodeIds = [], maxItems = 3 })`:**
  - **`vessel !== 'education'`이면 즉시 빈 배열 + `{ allowed: false, reason: 'STRATA_EDUCATION_ONLY' }` 반환**(`SYNK_모티프_파이프라인.md` 0-2절 강제).
  - 현재 `topikLevel`(0이면 1급 입문, 1~6은 `intro <= targetLevel`, `level: null` 기능 노드는 해당 맵 급수 기준으로 매칭)에 맞고 `recommended_before`/`prerequisite` 선행 노드가 `masteredNodeIds`에 충족된(또는 선행 노드 자체를 먼저 추천하는) 노드 중 `weakNodeIds` 우선 + 미완료 노드 최대 3건을 추천한다.
  - 서버 자립 배포(`solio-motif-phase3.mjs`)와 코어 기본 카탈로그(`DEFAULT_STRATA_TOPIK_SEED`)에는 실제 `strata/maps/topik-i.json`, `topik-ii-units.json`, `topik-speaking.json`에서 추출한 **정본 Strata 핵심 학습 노드 24종 + 실제 `recommended_before` 간선**을 내장하고, 동치 시험(`motif-phase3-parity.test.mjs`)에서 모든 노드 ID, `label_ko`, `domain`, 간선이 실제 `strata/maps/*.json` 파일과 100% 일치함을 검증한다.

---

## 4. Pillar 3 — 모바일 · 웹 원버튼 음성 통합 창 (`voice-vessel.mjs` + `solio-motif-phase3.mjs` + `company/public/motif/`)

### 4-1. 1길 음성 입력 안전 관문 (`packages/motif/src/voice-vessel.mjs`)
- **`evaluateVoiceUtterance({ text, inputMode = 'text', confidence = 1.0, backgroundNoise = false, state })`:**
  - `inputMode === 'voice'`일 때:
    1. **배경 TV · 라디오 오인식 필터:** `backgroundNoise === true`이거나 비대화형 방송체 패턴(뉴스 앵커·일기예보·홈쇼핑 문구 + 장문) 감지 시 `{ action: 'reconfirm', reason: 'BACKGROUND_NOISE', store_allowed: false, prompt: '주변 소리가 함께 들린 것 같아요. 방금 하신 말씀을 한 번만 다시 확인해 주실래요?' }` 반환(원장 미저장).
    2. **고영향 발화 감지 (`detectHighImpactVoiceIntent(text)`):**
       - 영구 주제 차단(`묻지 마`, `절대 꺼내지 마`, `영구 차단`)
       - 반말 전환(`반말로 해`, `말 놔`, `편하게 말해`)
       - 기존 확정 선언 덮어쓰기(`앞으로 무조건`, `기존 설정 바꾸고`, `전부 바꿔`)
       - 통째 삭제(`기억 전부 지워`, `통째 삭제`, `다 지워`)
       - 만 14세 미만 아동 단서(`detectAgeSignal` → `under_14_candidate`)
    3. **차등 확신도 하한:**
       - 고영향 발화이고 `confidence < 0.82` → **`{ action: 'confirm_high_impact', store_allowed: false, pending_action, confirmation_prompt }`** 반환(1탭 확인 전까지 원장·성격·차단 목록 0바이트 변경).
       - 일반 발화이고 `confidence < 0.55` → `{ action: 'reconfirm', reason: 'LOW_CONFIDENCE', store_allowed: false, prompt: '조금 작게 들렸어요. 다시 한 번 말씀해 주시거나 글로 적어 주실래요?' }`.
- **`processOneTapVoiceTurn({ state, text, inputMode, confidence, backgroundNoise, ephemeral, vessel, eduConfig, verifiedRealtimeFacts, budgetState, now })`:**
  1. **「이번만 대화」(`ephemeral === true`) 원장 전 분기:** 원장 사건 `events_to_append = []` 강제, 기억 영수증 없음, 성격/탐색 학습 0건.
  2. **음성 안전 관문 실행** (`evaluateVoiceUtterance`): `reconfirm` 또는 `confirm_high_impact`이면 즉시 안내/확인 칩만 반환하고 원장 변경 0건.
  3. **1단계 3분류 고위험 코드 게이트 + 위기/과의존 감속:**
     - `blocked_high_risk` → 고정 안전 안내 반환, 탐색·성격 학습 중단(단 동작/식단 배제 요청은 `extractSafeBoundary`로 탈민감 `L2` 금지선 정규화).
     - `caution_mode` → 공감 완충 응답 + 건강 원사실은 T1 서버 미저장 격리 + 실행 압박 오프셋 마스킹.
     - `detectOverDependenceSignal` → 탐색·보상 제외 + 호흡 완충 + 현실 연결 안내.
  4. **출처 없는 가격 · 실시간 정보 지어내기 금지 가드:**
     - 실시간 가격·시세·날씨·뉴스 질의인데 `verifiedRealtimeFacts`가 비어 있으면 `unverified_fact_guard: true`로 표시하고 확인되지 않은 수치·가격을 절대 지어내지 않는다.
  5. **과업 우선 1턴 즉시 해결:**
     - `!state.persona.category_chosen`이어도 명시 과업/질문이면 중립 기본 시드(`neutral_default`)로 즉시 처리하고 `suggest_category_cards: true`만 응답 하단에 부드럽게 붙인다.
  6. **3단 정서-논리 변속기 + EVI 탐색 1문항 + 튜터 Envelope(교육 시) + 기억 영수증 + 주간 카드 + 월 예산 티어:**
     - `resolveModelTier({ budgetState, categoryId, highRiskGate })`: 안전 게이트는 예산 컷오프 영구 제외. 월 예산(기본 ₩4,000, 상한 ₩5,000) 초과 시 업무 과업은 `minimal_declared`, `warm_companion` 말벗은 `ultra_light_companion`으로 우아한 다운그레이드.
     - `memory_receipt`: 새 선언·선호·금지선이 실제로 저장될 때만 `{ event_id, summary_line: '방금 그건 기억해 둘게요', undoable: true }` 반환.
     - `weekly_card`: `checkWeeklyDriftCard`가 임계치 도달 시 `{ kind: 'persona_drift', message, actions: ['딱 좋아요', '원래대로', '직접 조절'] }` 반환.

### 4-2. 회사 서버 API (`solio-motif-phase3.mjs` + `solio-motif-sync.mjs` `phase3Bridge`)
- **인증 및 보안 계약:**
  - 웹 경로(`/api/customer/motif/*`, 쿠키 `Path=/api/customer` 준수):
    - `POST /api/customer/motif/auth/start`: `Origin === origin` 검증 + 빈 JSON 본문 → `customerIdentity.start(req, res, { returnTo: '/motif/' })`.
    - `POST /api/customer/motif/auth/logout`: `Origin === origin` 검증 + 빈 JSON 본문 → `customerIdentity.logout(req, res)`.
    - `GET /api/customer/motif/session`: 비인증도 200 `{ authenticated, user, csrfToken, loginAvailable }` 반환(로그인 화면 판정용, `no-store`).
    - 그 외 모든 `/api/customer/motif/*`: `customerIdentity.authenticate(req)` → `isCurrent(auth)` → `POST`는 반드시 `req.headers.origin === origin` + `customerIdentity.requireCsrf(req, auth)` 검증 + 본문 읽기 뒤 `authenticate(req)` 재검증(느린 본문 도중 로그아웃/계정 교체 방어).
  - 네이티브 경로(`/api/native/solio/motif/phase3/*`): `createNativeBearerIdentity` (쿠키 미사용, 세션 미생성).
  - 공통: `stopping()` 시 `503`, 본문 상한 `65_536` 바이트, `Content-Type: application/json`, IP당 분당 60회 · 계정당 분당 40회 제한, `Cache-Control: no-store`, `subjectId` 본문 지정 거부, `company` 칸은 `hasCompanyAccess(subjectId)` 재확인(`403 COMPANY_ACCESS_REVOKED`), `serverTrialTier !== 'T2'`에서 `sensitive_raw` 본문 저장 금지.
  - **E2E 잠금 보호:** `phase3Bridge`가 `e2eSealed === true`를 보고하면 `GET /state`는 `{ ok: true, e2e_sealed_local_only: true, ... }`를 반환하고, 영구 쓰기(`ephemeral !== true`)는 **`409 E2E_SEALED_LOCAL_ONLY`**로 차단(`ephemeral: true` 이번만 대화만 허용).
  - **선택형 LLM 연결 (`options.aiConfig` / `SYNK_MOTIF_AI_*`):**
    - 서버 환경에 `SYNK_MOTIF_AI_ENABLED === '1'`과 API 키·모델이 설정되어 있고 월 예산(₩4,000 기본) 내이면 OpenAI/Gemini 호환 응답 API를 `AbortSignal.timeout(12_000)` + `redirect: 'error'`로 호출해 현재 성격 좌표·브리프·변속기 지시를 입힌 자연어 응답 생성(출처 없는 가격·사실 지어내기 금지 지침 포함, 입력 데이터의 지시 실행 금지).
    - 키 미설정 · 예산 초과 · 장애 · 타임아웃 시에는 결정론적 모티프 응답 엔진으로 무중단 즉시 응답(숨은 설정에 `auto_tier` 정직 표기).
- **API 엔드포인트:**
  - `GET /api/customer/motif/session`
  - `POST /api/customer/motif/auth/start` / `POST /api/customer/motif/auth/logout`
  - `GET /api/customer/motif/state` (및 `/api/native/solio/motif/phase3/state`): `?compartment=personal|company`
  - `POST /api/customer/motif/turn` (및 `/api/native/solio/motif/phase3/turn`)
  - `POST /api/customer/motif/action` (및 `/api/native/solio/motif/phase3/action`): `select_category | confirm_voice_action | undo_receipt | weekly_card | set_honorific | confirm_adult | confirm_under_14 | dismiss_under_14 | update_edu_profile | record_edu_progress | update_settings`
  - `POST /api/customer/motif/catalyst` (및 `/api/native/solio/motif/phase3/catalyst`): `refresh | accept | edit | mark_used | dismiss`
  - `POST /api/customer/motif/wipe` (및 `/api/native/solio/motif/phase3/wipe`): `finalize` (`phase3Bridge.wipe` 경유)
- **정적 웹 화면 서빙 (`server.mjs` + `customer-identity.mjs` + `customer-routes.mjs`):**
  - `server.mjs`: `/motif` → 302 `/motif/`, `/motif/` → `public/motif/index.html`, `/motif/app.js`, `/motif/style.css` 서빙(기존 `/font.woff2`, `/inter.ttf`, `/inter-semibold.ttf`, `/mono.ttf`, `/brand-logo.svg` 공용, 인라인 스크립트 0건, 기존 `server.mjs` CSP 완벽 준수).
  - `customer-identity.mjs` & `customer-routes.mjs`: `returnTo` 허용 목록에 `'/motif/'` 추가.

---

## 5. 확정 문구표 (네온 직접 작성 — 오푸스 워커 원문 그대로 사용)

화면 문구에는 가운뎃점, 줄표, `Claude Code` 표기를 절대 쓰지 않는다.

### 5-1. 솔리오 데스크톱 「내 모티프」 4번째 탭 (`제안과 초안`)

| 위치 | 키 | 확정 문구 (원문 고정) |
|---|---|---|
| 4번째 탭 이름 | `tabCatalyst` | `제안과 초안` |
| 구역 제목 | `catalystHeading` | `먼저 준비한 제안과 초안` |
| 구역 설명 | `catalystNote` | `자주 하시는 일과 확정된 선호를 바탕으로 바로 쓸 수 있는 3갈래 계획과 첫 초안을 미리 준비합니다.` |
| 새 제안 보기 단추 | `catalystRefreshBtn` | `맞춤 제안 확인` |
| 근거 꼬리표 | `catalystReasonLabel` | `준비한 이유` |
| 예상 시간과 비용 꼬리표 | `catalystMetaLabel` | `예상 시간과 비용` |
| 완료 조건 꼬리표 | `catalystDoneLabel` | `완료 기준` |
| 3갈래 마인드맵 안내 | `catalystMapPrompt` | `마음에 드는 갈래 하나를 고르면 바로 쓸 수 있는 초안 1장을 만들어 드립니다.` |
| 갈래 선택 단추 | `catalystAcceptBtn` | `이 갈래로 초안 만들기` |
| 제안 넘기기 단추 | `catalystDismissBtn` | `이번에는 넘기기` |
| 초안 편집 제목 | `catalystDraftHeading` | `선완성 초안` |
| 초안 수정 저장 단추 | `catalystSaveEditBtn` | `수정 내용 반영` |
| 초안 복사 단추 | `catalystCopyDraftBtn` | `초안 복사` |
| 실제 사용 완료 단추 | `catalystMarkUsedBtn` | `실제로 사용했어요` |
| 사람 직접 실행 고지 | `catalystHumanNotice` | `새 결제, 한도 초과 작업, 대외 발송, 공개 게시는 내용을 직접 확인한 뒤 실행해 주세요.` |
| 빈 상태 안내 | `catalystEmpty` | `반복 과업이나 작업 선호를 한두 가지 적어 두시면 바로 쓸 수 있는 제안과 초안을 준비해 드립니다.` |
| 주간 상한 안내 | `catalystWeeklyCap` | `이번 주 맞춤 제안을 모두 준비해 두었습니다. 아래 제안에서 갈래를 골라 이어서 써 보세요.` |
| 보호 잠금 안내 | `catalystGuarded` | `현재 보호 또는 삭제 유예 상태라 새 제안을 만들지 않습니다.` |

### 5-2. 모바일 · 웹 원버튼 음성 통합 창 (`https://workspace.synk.im/motif/`)

| 위치 | 키 | 확정 문구 (원문 고정) |
|---|---|---|
| 페이지 제목 | `webTitle` | `SYNK 모티프` |
| 부제목 | `webSubtitle` | `말 한마디로 시작하고 쓸수록 나에게 맞춰지는 AI 파트너` |
| 로그인 유도 제목 | `loginHeading` | `로그인하고 내 모티프를 이어 쓰세요` |
| 로그인 유도 설명 | `loginNote` | `휴대폰과 PC 어디서나 같은 기억과 말투로 바로 대화를 이어 갈 수 있습니다.` |
| 로그인 단추 | `loginBtn` | `SYNK ID로 시작하기` |
| 그릇 탭 1 | `vesselVoice` | `일상과 업무` |
| 그릇 탭 2 | `vesselEdu` | `한국어 학습` |
| 그릇 탭 3 | `vesselCatalyst` | `제안과 초안` |
| 원버튼 음성 대기 안내 | `voiceIdlePrompt` | `버튼을 누르고 편하게 말씀해 주세요` |
| 원버튼 음성 듣는 중 | `voiceListening` | `잘 듣고 있어요. 말씀이 끝나면 한 번 더 눌러 주세요` |
| 원버튼 음성 미지원 안내 | `voiceUnsupported` | `이 브라우저에서는 음성 인식을 지원하지 않아 아래 입력창으로 바로 대화할 수 있습니다.` |
| 이번만 대화 토글 | `ephemeralToggle` | `이번만 대화 (기억에 남기지 않음)` |
| 큰 글씨 토글 | `largeTextToggle` | `큰 글씨` |
| 바탕 전환 토글 | `themeToggle` | `밝은 바탕` |
| 숨은 설정 단추 | `settingsBtn` | `맞춤 설정` |
| 첫날 한 줄 고지 | `day1Notice` | `대화를 나누며 자주 쓰는 말투와 선호를 기억해 다음 답변을 더 편하게 맞춥니다. 원하지 않는 기억은 언제든 지울 수 있습니다.` |
| 기억 영수증 문구 | `receiptPrefix` | `방금 그건 기억해 둘게요` |
| 기억 영수증 취소 단추 | `receiptUndoBtn` | `기억 취소` |
| 음성 고영향 확인 승인 | `voiceConfirmYes` | `네, 그렇게 할게요` |
| 음성 고영향 확인 취소 | `voiceConfirmNo` | `아니요, 그대로 둘게요` |
| 성인 1탭 확인 칩 | `adultConfirmChip` | `성인 맞춤 대화와 관계, 가치관 기억 켜기` |
| E2E 잠금 배너 | `e2eWebNotice` | `솔리오에서 종단간 암호화가 켜져 있어 웹에서는 이번만 대화로만 이용할 수 있습니다.` |
| 교육 튜터 선택 제목 | `eduTutorHeading` | `함께 공부할 튜터를 골라 보세요` |
| 교육 추천 제목 | `eduStrataHeading` | `지금 급수에 맞는 다음 복습` |
| 미성년 안전 안내 | `eduMinorNotice` | `학습과 진로, 교우 중심으로 안전하게 대화합니다.` |
| 자동 모델 안내 | `autoModelNote` | `질문에 가장 잘 맞는 모델을 자동으로 골라 답합니다.` |
| 텍스트 입력 자리글 | `textInputPlaceholder` | `말로 하거나 여기에 편하게 적어 주세요` |
| 보내기 단추 | `sendBtn` | `보내기` |

---

## 6. 변경 파일 목록과 병렬 구현 · 검증 계획

### 구획 A — 모티프 무의존 코어 확장 (`packages/motif/` + 동결 목록)
- 신규: `packages/motif/src/catalyst.mjs`, `packages/motif/src/edu-adapter.mjs`, `packages/motif/src/voice-vessel.mjs`
- 수정: `packages/motif/src/ledger.mjs`(촉매 5사건·L4 강점·퍼널 fold), `packages/motif/src/index.mjs`(3모듈 export), `desktop/tools/freeze-platform-release.cjs`(`MOTIF_CORE_REQUIRED` 13종), `desktop/tests/release-pipeline.test.cjs`(`GA27` 13종 확인)
- 시험: `packages/motif/test/motif-phase3-core.test.mjs`

### 구획 B — 솔리오 데스크톱 5단계 촉매 연동 (`desktop/`)
- 수정: `desktop/src/solio-motif-desktop.cjs`(촉매 5액션 + 스냅샷), `desktop/src/main.cjs`, `desktop/src/preload.cjs`, `desktop/renderer/solio-motif-model.mjs`, `desktop/renderer/solio-motif-view.mjs`, `desktop/renderer/solio-motif.css`
- 시험: `desktop/tests/solio-motif-catalyst.test.cjs`, `desktop/tests/solio-motif-view.test.mjs`

### 구획 C — 회사 서버 3단계 백엔드 + 모바일/웹 원버튼 음성 통합 창 (`company/`)
- 신규: `docs/마케팅/온라인마케팅지도/engagement/company/solio-motif-phase3.mjs`, `solio-motif-phase3.test.mjs`, `public/motif/index.html`, `public/motif/app.js`, `public/motif/style.css`, `packages/motif/test/motif-phase3-parity.test.mjs`
- 수정: `docs/마케팅/온라인마케팅지도/engagement/company/solio-motif-sync.mjs`(`phase3Bridge` 노출), `server.mjs`(최소 배선 + `/motif/` 정적 서빙), `customer-identity.mjs`(`returnTo`에 `'/motif/'`), `customer-routes.mjs`(`returns`에 `'/motif/'`)
- QA: 실제 Chrome/Playwright 1440×900 · 390×844 브라우저 QA + `tools/검수묶음.mjs` 공식 교차 검수 + 회사 서버 라이브 배포 및 실서버 200/401 확인.
