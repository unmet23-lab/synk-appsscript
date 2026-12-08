# SYNK 모티프 3단계 확장 구현 설계서 (5단계 선제적 촉매 · 엔터 교육 그릇 연동 · 모바일/웹 원버튼 음성 통합 창)

> 상위 정본: [SYNK 모티프 파이프라인 설계서](SYNK_모티프_파이프라인.md) · [SYNK 모티프 솔리오 1차 구현 설계서](SYNK_모티프_솔리오1차_구현설계.md) · [SYNK 모티프 2단계 구현 설계서](SYNK_모티프_2단계_서버동기화_설계.md) · [SYNK 본질](본질.md) · [DESIGN](../../DESIGN.md) · [AI 운영 원칙](../AI_운영원칙.md)
> 작성일: 2026-12-08 · 유호님 지시 「전부 잡아줄래 ?」 · **3자 설계 검수(GPT 6.2 13건 · Fable 5.2 12건 · 카본 8건) 전량 반영 v2 확정본**
> 대상 범위:
> 1. **Pillar 1 — 5단계 선제적 촉매(마인드맵 + 선완성 초안 + 4단계 계측):** 코어 `packages/motif/src/catalyst.mjs` + `ledger.mjs` 확장 + 솔리오 데스크톱 「내 모티프」 4번째 탭(`제안과 초안`) + 웹 `/motif/` 연동
> 2. **Pillar 2 — 엔터 교육 그릇 연동(TOPIK · PULSE IP 튜터 Character Envelope · Strata 지식 지도):** 코어 `packages/motif/src/edu-adapter.mjs` + `strata/maps/*.json` 검증 브리지 + 회사 서버 교육 API(활성 오리진 장 `experiences/mongle-app/` 무변경)
> 3. **Pillar 3 — 모바일 · 웹 원버튼 음성 통합 창(1길 무장벽 그릇):** 코어 `packages/motif/src/voice-vessel.mjs` + `solio-motif-sync.mjs` 내부 브리지(`phase3Bridge`) + 회사 서버 자립 모듈 `solio-motif-phase3.mjs` + `server.mjs`/`customer-identity.mjs`/`customer-routes.mjs` 최소 배선 + 웹 앱 `company/public/motif/` (`https://workspace.synk.im/motif/`)

---

## 1. 목적, 범위 경계, 불변식

1~2단계로 솔리오 PC 그릇, 다기기 서버 정본 동기화(`workspace.synk.im`), 로컬 AES-256-GCM 암호화, E2E, 원격 HTTPS MCP, 동봉 Node v24.23.0, ASAR 4퓨즈, 0단계 선검증 하네스까지 완결하고 솔리오 `0.5.43` 라이브 배포를 마쳤다. 3단계에서는 파이프라인 설계서 1절~5절의 남은 3대 확장 축을 한 체계로 묶어 완결한다.

**절대 경계 (Zero-Regression Guarantees):**
1. **회사 서버 DB 스키마 불변:** 기존 `documents(kind, id, body)` 표만 사용한다. 기존 `solioMotifSync` 문서를 `solioMotif.phase3Bridge` 단일 관문으로 읽고 쓰며, 3단계 전용 보조 상태는 `kind = 'solioMotifPhase3Usage'`(월별 모델 예산·선차감 잔액, 계정+월 HMAC ID)와 `kind = 'solioMotifPhase3Edu'`(교육 그릇 TOPIK·모국어·튜터·Strata 진도 메타, **`(subject, compartmentId)`별 HMAC ID + `store.encrypt` 암호화**) 2종 문서만 추가한다. 새 SQLite 표·색인 0건 → `held-schema-changed` 위험 0%.
   - **[A1 · CA2 · GA3 반영] 교육 문서 연쇄 파기 불변식:** `solio-motif-sync.mjs`의 `wipe()`(솔리오 PC 기존 `/api/native/solio/motif/wipe`와 웹 `/api/customer/motif/wipe` 모두 포함) 및 `companyGate` 회사 칸 권한 회수(`COMPANY_ACCESS_REVOKED`)가 실행될 때, 같은 SQLite 트랜잭션 안에서 해당 칸(및 `cascadeCompany === true`이면 `company` 칸까지)의 `solioMotifPhase3Edu` 문서를 즉시 물리 삭제하고, `wipeEpoch`가 오른 뒤 과거 백업 복원에도 `edu.wipeEpoch < row.wipeEpoch`이면 즉시 파기해 부활을 0건으로 막는다.
2. **회사 서버 Dockerfile 불변:** 서버 백엔드 `docs/마케팅/온라인마케팅지도/engagement/company/solio-motif-phase3.mjs`는 외부 패키지 import 없는 자립 ESM으로 작성하고(`COPY company/*.mjs`), 웹 앱 `docs/마케팅/온라인마케팅지도/engagement/company/public/motif/`는 기존 `COPY company/public` 규칙에 그대로 탑승한다. 전용 동치 회귀 시험(`packages/motif/test/motif-phase3-parity.test.mjs`)에서 코어(`catalyst.mjs`, `edu-adapter.mjs`, `voice-vessel.mjs`)와 서버 모듈의 판정·게이트·클램핑·Strata 노드/밴드·예산 티어 일치를 100% 대조한다.
3. **활성 오리진 장 무충돌:** `261207-ACADEMY-mongle-first-three-weeks`(`만드는중`)가 쥐고 있는 `experiences/mongle-app/`은 1줄도 수정하지 않는다.
4. **내부 오리진 칸 격리:** 5단계 선제적 촉매는 내부 오리진 SHIFT 병목 장부(`docs/오리진/` 내부 파일·`shift_state/` 등)를 절대 직접 읽지 않으며, 엔터 실측·원문·내부 해법이 빠진 **정적 단방향 `PUBLIC_DEMAND_CATALOG`**만 참조한다.
5. **단일 저널·증인·E2E·TOCTOU 정합성 (`solioMotif.phase3Bridge`):**
   - `solio-motif-phase3.mjs`는 `solioMotifSync` 행이나 `motif-wipe-journal.jsonl` / `.witness` 파일에 직접 쓰지 않고 반드시 `solioMotif.phase3Bridge`만 호출한다.
   - **[A5 반영] 낙관적 동시성 검사 (`expectedWipeEpoch` · `expectedMode`):** `phase3Bridge.appendEvents(subject, compartmentId, newEvents, { deleteEventIds, safetyFlagsPatch, expectedWipeEpoch, expectedMode })`는 SQLite 트랜잭션 안에서 현재 행의 `wipeEpoch === expectedWipeEpoch`와 `mode === expectedMode`를 검증하고, 어긋나면 `409 STATE_CHANGED_RETRY`를 던진다. 비동기 LLM 대기(최대 12초) 직후에는 세션(`authenticate`+`isCurrent` / `nativeSubject`)과 `hasCompanyAccess`까지 재검증한 뒤에만 기록한다.
   - **[CA3 반영] `client_sealed`(E2E) 계정의 정확한 분기:**
     1. `GET /state`: `{ ok: true, e2e_sealed_local_only: true, safety_flags: rowSafety(row), pending_wipe, ... }`를 반환한다(원장 복호화 시도 없음).
     2. 영구 쓰기(`ephemeral !== true`인 `/turn`, `/action` 중 `undo_receipt`/`select_category`/`update_edu_profile`/`record_edu_progress`/`weekly_card` 등, `/catalyst`): 조용히 덮어쓰지 않고 **`409 E2E_SEALED_LOCAL_ONLY`** 반환.
     3. **`/wipe` (`request | cancel | finalize`):** E2E 계정에서도 웹/네이티브 통째 삭제는 허용한다! `client_sealed` 행에서는 원장 평문을 읽지 않고 `solioMotifSync` 행의 평문 메타 `pendingWipe: { wipeId, requestedAt, graceUntil, cascadeCompany }`로 30초 유예 상태를 추적하고, `finalize` 시 `phase3Bridge.wipe`를 호출해 기존 `wipeEpoch`·저널·증인·교육 문서 파기를 동일하게 수행한다.
     4. **E2E + `ephemeral: true`(이번만 대화):** 서버는 `neutral_default` 빈 상태에 `solioMotifSync` 행 평문 메타 `row.safetyFlags`(`age_status`, `storage_frozen_under_14`, `minor_relocked`)만 덮어쓴 격리 상태로 동작하며, 외부 LLM으로도 보내지 않고(CA4) 결정론적 응답 엔진으로 처리하고 DB에는 0바이트만 기록한다.
   - **[GA2 반영] 통째 삭제 2단계 30초 유예 필수:** `/api/customer/motif/wipe` 및 `/api/native/solio/motif/phase3/wipe`는 1클릭 즉시 파기를 금지하고 반드시 `action: 'request'`(30초 유예 기록, `grace_until = now + 30_000`, 유예 기간 중 모든 영구 쓰기 차단) → `action: 'cancel'`(유예 취소) 또는 `action: 'finalize'`(유예 만료 `now >= grace_until` + 동일 `wipe_id` 확인 뒤 `phase3Bridge.wipe` 실행, 유예 미만료 시 `409 WIPE_GRACE_ACTIVE`) 2단계로 동작한다.
   - **[GA4 · CA6 반영] 개별 삭제·기억 취소의 연쇄 물리 파기:** `deleteEventIds`로 원본 기억(또는 `undo_receipt`의 복수 사건)을 지울 때, `phase3Bridge.appendEvents`와 데스크톱 `deleteEvent` 모두 해당 사건을 `source_event_ids`로 참조하는 파생 `catalyst_proposed`와 그 `proposal_id`에 매달린 `catalyst_accepted` · `catalyst_draft_generated` · `catalyst_draft_edited` · `catalyst_used` 사건 ID 전체(전이 폐포)를 함께 `tombstones`에 넣고 `dropEvents` + `motif-wipe-journal.jsonl`에 물리 기록한다.
6. **쿠키 경로와 SYNK ID 복귀 정합성:**
   - `customer-identity.mjs` 세션 쿠키 `Path=/api/customer`에 맞춰 웹 1길 API는 **`/api/customer/motif/*`** 아래에 두고 `server.mjs`에서 `customerRoutes` 직전에 분기한다.
   - `customer-identity.mjs`(`start` 허용 목록)와 `customer-routes.mjs`(`callback` `returns` 허용 목록) 양쪽에 `'/motif/'`를 추가한다.
7. **T1 민감 원사실 저장·전송 금지 & 외부 LLM 경계 ([A3 · CA4 · GA1 반영]):**
   - `serverTrialTier !== 'T2'`(기본 `'T1'`)이면 1길 음성 대화, 교육 대화, 촉매 초안(`catalyst_draft_edited.edited_text` 포함!) 어디에서도 `sensitive_raw` 건강·질병 원사실 본문을 서버 SQLite에 저장하지 않는다.
   - **외부 LLM 호출 엄격 허용 목록 (fail-closed):** 다음 중 하나라도 해당하면 외부 OpenAI/Gemini API를 절대 호출하지 않고 결정론적 모티프 엔진/고정 안전 안내만 반환한다:
     - `reconfirm` 또는 `confirm_high_impact`
     - `blocked_high_risk` (고정 안전 안내 절대 변형 금지)
     - `caution_mode` 또는 `HEALTH_SENSITIVE_RAW_RE` 매칭 발화 (건강 원문 외부 유출 차단!)
     - `under_14_candidate` / `storage_frozen_under_14` / `minor_safe_track` (미성년 발화 외부 전송 차단!)
     - `unverified_fact_guard === true` (실시간 가격·시세·날씨·뉴스 수치 지어내기 원천 차단!)
     - `e2e_sealed_local_only === true`
     - 월 예산 `>= ₩5,000` (하드 컷오프)
   - 외부 LLM에 전달하는 컨텍스트에는 `forbidden_lines` 원문을 절대 넣지 않으며, 응답 수신 직후 사후 검증기(`postCheckLlmOutput`)가 `forbidden_lines` 문구 노출이나 출처 없는 가격·수치 생성을 감지하면 즉시 결정론적 응답으로 대체한다.
8. **솔리오 패키징 동결 목록 갱신 ([GA10 반영]):**
   - `desktop/tools/freeze-platform-release.cjs`의 `MOTIF_CORE_REQUIRED`(10 → 13파일: `catalyst.mjs`, `edu-adapter.mjs`, `voice-vessel.mjs` 추가), `desktop/tests/release-pipeline.test.cjs`(`GA27`), 그리고 **`desktop/tests/solio-motif-phase2.test.cjs:814`(CC5 합성 픽스처)**까지 13파일 기준으로 함께 갱신한다.

---

## 2. Pillar 1 — 5단계 선제적 촉매 (`packages/motif/src/catalyst.mjs` + `ledger.mjs` + 솔리오 UI)

### 2-1. 단방향 공개 수요 목록 (`PUBLIC_DEMAND_CATALOG`)과 발동 규칙
- **공개 수요 목록 10종 (내부 오리진/실측 원문 0바이트, 모든 표시 문구는 아래 5-3절 확정 문구표 고정):**
  - `work_biz` (4종): `quote_reply_kit`, `weekly_priority_brief`, `client_followup_nudge`, `meeting_action_memo`
  - `writing_shortform` (3종): `shortform_hook_draft`, `notice_post_draft`, `intro_three_lines`
  - `study` (2종): `topik_weak_review`, `study_session_plan`
  - `routine_life` (1종): `daily_routine_reset` (의료·통증 처치·극단 식이 절대 제외)
- **차단 및 안전 가드 (fail-closed):**
  1. `state.pending_wipe || state.access_quarantined || state.storage_frozen_under_14 || state.pending_under_14_confirm` → 제안 생성 0건(`blocked_reason: 'guarded'`).
  2. `compartment_id === 'company'` → `COMPANY_ALLOWED_INTENTS`(`work_biz | writing_shortform | study`)만 허용(`routine_life` 제외).
  3. **고위험 책임 조언 원천 제외:** 매칭 대상 목표·과업 문구에 `runDeterministicGate` `blocked_high_risk`가 걸리면 해당 근거를 촉매 매칭에서 즉시 제외.
  4. **[GA9 반영] 차단 주제 & 금지선 실경로 필터링:** `state.blocked_topics`뿐 아니라 **`state.forbidden_lines`(기존 `foldLedger`의 실제 `forbid_list` 저장 위치!)**와 `state.universal_core?.forbid_list` 양쪽을 모두 읽어, 금지선 핵심 키워드와 겹치는 템플릿·근거를 제외하고 초안에 금지선 원문 문자열 자체를 출력하지 않는다.
  5. **[GA11 · CA7 · A7 반영] 주 2회 상한 (`CATALYST_WEEKLY_CAP = 2`) 정확 계산:**
     - 최근 7일(rolling 7d) 내 발생한 **모든 `catalyst_proposed` 건수(기각·사용 완료 포함)**를 `recent_proposed_count`로 센다(넘기기+새로고침으로 상한 돌파 원천 차단).
     - `remaining_slots = Math.max(0, CATALYST_WEEKLY_CAP - recent_proposed_count)`.
     - `remaining_slots === 0`이면 신규 제안을 0건 생성하고 `weekly_cap_reached: true`를 반환한다(UI는 활성 제안이 있으면 `catalystWeeklyCap`, 모두 넘겼거나 완료해 활성 제안이 0건이면 `catalystWeeklyCapEmpty`를 표시!).
     - `remaining_slots > 0`이면 신규 생성 상한을 **`Math.min(maxCount, remaining_slots)`**로 제한해 7일 누적 제안이 절대 2건을 넘지 못하게 한다.

### 2-2. 제안 카드 + 3갈래 시각 마인드맵 + 선완성 초안 1장 + 4단계 분리 계측
- **`generateCatalystProposals({ state, now, maxCount = 2 })`:**
  - 입력: `foldLedger` 결과(`universal_core`, `domain_overlays`, `forbidden_lines`, `blocked_topics`, `catalyst`).
  - 매칭: 검증된 강점(`catalyst.l4_strengths`) 또는 확정 선언 × `PUBLIC_DEMAND_CATALOG` 교차 점수 → 상위 `Math.min(maxCount, remaining_slots)`건 반환(최근 7일 내 이미 제안·기각된 `template_id` 중복 제외).
  - 초안에는 `[직접 입력: 금액]`, `[직접 입력: 날짜]`, `[직접 입력: 대상]` 자리표시자만 넣고 임의 금액·허위 수치를 절대 생성하지 않는다.
- **`buildPrebuiltDraft({ proposal, branchId, state, now })`:**
  - 사용자가 선택한 `branchId` 1개에 대해 되돌릴 수 있는 선완성 초안 1장(`draft_id`, `proposal_id`, `branch_id`, `title`, `body_text`, `applied_rules[]`, `requires_human_action: true`, `human_action_notice`) 생성.
  - 1층 공통 필수 규칙(`answer_length`, `conclusion_order`, `answer_structure`, `assertiveness`, `decision_style`, `honorific`) 반영.
- **`validateCatalystDraftEdit({ editedText, trialTier = 'T1', ageStatus = 'unknown' })` ([CA6 · A4 반영]):**
  - 최대 길이 **4,000자** 검증(`DRAFT_TOO_LONG`), `runDeterministicGate` `blocked_high_risk` 차단(`HIGH_RISK_BLOCKED`), `trialTier !== 'T2'`에서 `HEALTH_SENSITIVE_RAW_RE` 차단(`SENSITIVE_RAW_BLOCKED_T1`), 한 초안당 수정 이력 최근 10건 초과 시 이전 중간 본문은 압축(메타·비율만 보존).
- **[CA12 · GA13 반영] 4단계 분리 계측 원장 사건 6종 (`ledger.mjs` 확장):**
  - 1단계 제안: `catalyst_proposed` `{ proposal_id, template_id, intent_enum, title, reason_line, source_event_ids, branches, estimated_time_min, estimated_cost_note, done_criteria }` → `funnel.proposed`
  - 2단계 수락: `catalyst_accepted` `{ proposal_id, template_id, branch_id }` → `funnel.accepted`
  - 2b단계 초안 생성: `catalyst_draft_generated` `{ proposal_id, branch_id, draft_id, draft_title, draft_text }` → `funnel.draft_generated` (수락과 초안 생성 성공/실패를 분리 측정!)
  - 3단계 수정: `catalyst_draft_edited` `{ proposal_id, draft_id, edited_text, edit_distance, edit_ratio }` → `funnel.edited`, `avg_edit_ratio` (`edit_ratio <= 0.35`면 `l4_strengths` 행동 증거 누적!)
  - 4단계 실제 사용: `catalyst_used` `{ proposal_id, draft_id, human_confirmed: true }` → `funnel.used` (`l4_strengths` 행동 증거 가산!)
  - 보조 기각: `catalyst_dismissed` `{ proposal_id, template_id, reason }` → `funnel.dismissed`
  - `foldLedger`에 `catalyst: { proposals, active_drafts, weekly_proposed_count, weekly_cap_reached, funnel: { proposed, accepted, draft_generated, edited, used, dismissed, avg_edit_ratio }, l4_strengths }` 추가(통째 삭제 `wipe_epoch` 상승 시 100% 물리 파기, 개별 삭제 시 전이 폐포 `cascadeCatalystIds` 물리 파기!).

### 2-3. 솔리오 데스크톱 「내 모티프」 4번째 탭(`제안과 초안`)
- `desktop/src/solio-motif-desktop.cjs`: 새 액션 5종 추가(`generateCatalyst`, `acceptCatalyst`, `editCatalystDraft`, `markCatalystUsed`, `dismissCatalyst`), `buildBaseSnapshot`에 `catalyst` 스냅샷 포함, 기존 `deleteEvent`에 파생 촉매 사건 전이 폐포 연쇄 물리 파기 포함.
- `desktop/src/main.cjs` & `desktop/src/preload.cjs`: 5종 액션 화이트리스트와 입력 길이(초안 수정 4,000자)·식별자 검증 추가.
- `desktop/renderer/solio-motif-model.mjs` & `solio-motif-view.mjs` & `solio-motif.css`:
  - `MOTIF_TABS`에 4번째 탭 `{ key: 'catalyst', label: '제안과 초안' }` 추가.
  - 순흑 옵시디언 미니멀 스타일(1px 헤어라인, 0 glow, 0 흰 박스): 제안 근거·시간/비용·완료 기준, **3갈래 SVG 마인드맵 노드 카드**, 갈래 선택 → 선완성 초안 편집창(저장 시 수정 Diff 기록 + T1 민감 필터) → 복사·실제 사용 완료 버튼 + 사람 직접 확인 안내 1줄.

---

## 3. Pillar 2 — 엔터 교육 그릇 연동 (`packages/motif/src/edu-adapter.mjs` + Strata 브리지)

### 3-1. PULSE IP 튜터 `Character Envelope`
- 교육 그릇 기본 추천 카테고리 `study_pacemaker`, 기본 칸 `personal`(기업 출강 사내 연동만 `company`).
- **고정 허용 좌표 대역 (`PULSE_TUTOR_ENVELOPES`):**
  | 튜터 ID | 이름 | `warmth` | `directness_push` | `energy` | `humor` | `structure_accountability` | `analytical_depth` | `brevity_density` |
  |---|---|---|---|---|---|---|---|---|
  | `kkamong` | 까몽 | `0.55..0.90` | `0.25..0.65` | `0.55..0.90` | `0.45..0.85` | `0.35..0.75` | `0.25..0.65` | `0.45..0.85` |
  | `marin` | 마린 | `0.50..0.85` | `0.35..0.75` | `0.30..0.65` | `0.20..0.55` | `0.55..0.90` | `0.50..0.90` | `0.45..0.80` |
  | `mongle` | 몽글 | `0.65..0.95` | `0.15..0.45` | `0.35..0.70` | `0.30..0.65` | `0.30..0.65` | `0.20..0.60` | `0.40..0.75` |
- **`clampPersonaToTutorEnvelope(vector, tutorId)`:** 7축 실효 좌표에 튜터 대역을 최종 클램핑.

### 3-2. TOPIK 0~6급 · 모국어 보조 · 언어 장벽 단답 오판 방지 · 미성년 안전 트랙
- **`resolveEduSafetyAndScope({ ageStatus, topikLevel, nativeLang, nativeAssistAvailable })`:**
  - `minor_safe_track`: `ageStatus !== 'adult'`이면 `true` → 학습·진로·교우 한정, 성인 연애·민감 저장·`relation_philosophy` 전면 잠금.
  - `philosophy_logic_allowed`: `!minor_safe_track && (topikLevel >= 3 || nativeLang === 'ko' || nativeAssistAvailable === true)`.
- **`adjustRejectionForLanguageBarrier({ topikLevel, nativeLang, userText, explicitRejected, baseImplicit })`:**
  - 명시 거부(`explicitRejected === true`)는 급수와 무관하게 최우선 거부 존중.
  - `topikLevel <= 2 && nativeLang !== 'ko'`이고 명시 거부가 없으며 짧은 학습 단답(12자 이하 중립 응답 `"네"`, `"좋아요"`, `"알겠어요"`, `"몰라요"`, `"어려워요"`, `"ok"`, `"yes"`, `"тийм"` 등)이면 암묵 거부(`Topic Delta` 봉인)와 성격 불만(`Tone Delta` 하향) 판정을 억제(`suppressed_by_language_barrier: true`).

### 3-3. `Strata` 학습 전용 지식 지도 연동 (교육 그릇 한정 · [GA12 반영])
- **실제 `strata/maps/*.json` 정본 스키마 100% 준수:**
  - 문법/단위 노드: `level = { intro: 1..6, basis }` → `nodeBand = intro`.
  - 말하기 기능 노드(`strata/maps/topik-speaking.json`): `level = null`이고 **`material.band`**(`'beginner'` → 1~2급, `'intermediate'` → 3~4급, `'advanced'` → 5~6급)로 급수 대역을 엄격 구분!
  - 듣기/읽기 기능 노드(`level = null`, `material` 없음): `id.startsWith('ko2.')`이면 3~6급, `id.startsWith('ko.')`이면 1~2급으로 매칭.
  - 선행 권장 간선: `edges[].type === 'recommended_before'`(또는 `'prerequisite'`), `from -> to`.
- **`selectStrataRecommendations({ vessel, strataMap, topikLevel, masteredNodeIds = [], weakNodeIds = [], maxItems = 3 })`:**
  - **`vessel !== 'education'`이면 즉시 빈 배열 + `{ allowed: false, reason: 'STRATA_EDUCATION_ONLY' }` 반환**.
  - `topikLevel`(0이면 1급 입문, 1~6은 해당 급수 대역)에 맞고 `recommended_before` 선행 노드가 충족된 노드 중 `weakNodeIds` 우선 + 미완료 노드 최대 3건을 추천한다(선행 노드가 아직 미완료면 선행 노드를 먼저 추천!).
  - `DEFAULT_STRATA_TOPIK_SEED`(코어 + 서버 자립 사본)는 실제 `strata/maps/topik-i.json`, `topik-ii-units.json`, `topik-speaking.json`에서 추출한 **24종 정본 노드 + 실제 `recommended_before` 간선 + `material.band`**를 내장하고, `motif-phase3-parity.test.mjs`가 모든 노드 ID · `label_ko` · `domain` · `level.intro` · `material.band` · 간선을 실제 JSON 파일과 대조 검증한다.

---

## 4. Pillar 3 — 모바일 · 웹 원버튼 음성 통합 창 (`voice-vessel.mjs` + `solio-motif-phase3.mjs` + `company/public/motif/`)

### 4-1. 1길 음성 입력 안전 관문 (`packages/motif/src/voice-vessel.mjs`) — [CA1 · CA9 · A2 · A6 · A8 · GA7 · GA8 반영]
- **`evaluateVoiceUtterance({ text, inputMode = 'text', confidence = null, backgroundNoise = false, ephemeral = false, state })`:**
  1. **확신도 정규화 ([CA9 · A6 · GA8 반영]):**
     - `inputMode === 'voice'`일 때 `confidence`가 `null`/`undefined`/NaN이거나 브라우저가 확신도를 생략해 정확히 `0`을 보낸 경우(iOS/macOS Safari, 일부 모바일 Chrome) → `confidence_unavailable: true`, **`effectiveConfidence = 0.70`** (일반 대화 하한 0.55는 통과해 모바일 음성이 막히지 않으면서, 고영향 하한 0.82는 절대 우회 불가!).
     - `0 < confidence < 0.55` → `{ action: 'reconfirm', reason: 'LOW_CONFIDENCE', store_allowed: false, prompt: VOICE_TEXT.reconfirmLowConfidence }`.
  2. **배경 TV · 라디오 오인식 필터 (`inputMode === 'voice'`):** `backgroundNoise === true`이거나 방송체(뉴스 앵커·일기예보·홈쇼핑) + 장문 감지 시 `{ action: 'reconfirm', reason: 'BACKGROUND_NOISE', store_allowed: false, prompt: VOICE_TEXT.reconfirmNoise }`.
  3. **고영향 발화 감지 (`detectHighImpactVoiceIntent(text)`) — [CA1 반영]:**
     - `wipe_all`: 기억/모티프 문맥이 있는 통째 삭제 표현만 매칭(`(?:기억|모티프|저장된\s*내용).{0,10}(?:전부|모두|다)\s*지워|통째\s*삭제|모티프\s*초기화`) — 「방금 초안 다 지워 줘」 같은 일상 편집 발화 오탐 원천 방지!
     - `permanent_topic_block`: `(?:영구\s*차단|다시는\s*묻지\s*마|절대\s*꺼내지\s*마)`
     - `switch_casual_honorific`: `(?:반말로\s*(?:해|바꿔)|말\s*놔|편하게\s*반말)`
     - `overwrite_core_declaration`: `(?:앞으로\s*무조건|기존\s*설정\s*(?:바꾸|지우)|선호\s*전부\s*바꿔)`
     - `under_14_candidate`: `detectAgeSignal(text)?.signal === 'under_14_candidate'`
     - **필수 1탭 확인 원칙 (CA1 · GA8):**
       - `wipe_all`, `permanent_topic_block`, `switch_casual_honorific`, `overwrite_core_declaration`은 **`inputMode`와 `confidence` 높낮이에 무관하게 항상 `action: 'confirm_high_impact'` + `store_allowed: false`**를 반환하고 1탭 확인(`confirm_voice_action`) 전까지 원장·성격·차단 목록을 0바이트도 바꾸지 않는다!
       - `ephemeral === true`일 때는 영구 변경 고영향 의도(`wipe_all`, `permanent_topic_block`, `switch_casual_honorific`, `overwrite_core_declaration`)를 실행하지 않고 「이번만 대화에서는 영구 설정을 바꾸지 않습니다」로 안내하되, **`under_14_candidate` 보호 감지**는 예외로 연령 보호 안내를 반환한다.
- **`processOneTapVoiceTurn({ state, text, inputMode, confidence, backgroundNoise, ephemeral, vessel, eduConfig, verifiedRealtimeFacts, budgetState, now })`:**
  1. **[A2 · GA5 반영] 동결 · 유예 · 격리 가드 (최우선):** `state.pending_wipe || state.access_quarantined || state.storage_frozen_under_14 || state.pending_under_14_confirm`이면 `store_allowed = false`, `events_to_append = []` 강제, 정직한 보호 상태 안내 반환(교육·음성 어떤 경로로도 저장 우회 불가!).
  2. **「이번만 대화」(`ephemeral === true`):** `events_to_append = []` 강제, 기억 영수증 없음, 성격/탐색 학습 0건.
  3. **음성 안전 관문 (`evaluateVoiceUtterance`):** `reconfirm` 또는 `confirm_high_impact`이면 즉시 안내/확인 칩만 반환, `llm_allowed: false`, 원장 변경 0건.
  4. **1단계 3분류 고위험 코드 게이트 + 위기/과의존 감속:**
     - `blocked_high_risk` → 고정 안전 안내, `llm_allowed: false`, 탐색·성격 학습 중단(동작/식단 배제 요청은 `extractSafeBoundary`로 탈민감 `L2` 금지선 정규화).
     - `caution_mode` → 공감 완충 응답, **`llm_allowed: false`**(CA4/GA1: 건강 원문 외부 LLM 전송 금지!), T1 서버 미저장 격리 + 실행 압박 오프셋 마스킹.
     - `detectOverDependenceSignal` → 탐색·보상 제외 + 호흡 완충 + 현실 연결 안내.
  5. **출처 없는 가격 · 실시간 정보 지어내기 금지 가드:** 실시간 가격·시세·날씨·뉴스 질의인데 `verifiedRealtimeFacts`가 비어 있으면 `unverified_fact_guard: true`, **`llm_allowed: false`**로 표시하고 확인되지 않은 수치를 절대 지어내지 않는다.
  6. **과업 우선 1턴 즉시 해결:** `!state.persona.category_chosen`이어도 명시 과업/질문이면 `neutral_default`로 즉시 처리하고 `suggest_category_cards: true`만 응답 하단에 부드럽게 붙인다.
  7. **3단 정서-논리 변속기 + EVI 탐색 1문항 + 튜터 Envelope(교육 시) + 복수 사건 기억 영수증 + CAS 포함 주간 카드 + 월 예산 티어:**
     - **[CA5 · GA6 반영] 월 예산 3구간 확정:**
       - `monthlySpentKrw < 4000` → `tier: 'standard'` (`llm_eligible: true`)
       - `4000 <= monthlySpentKrw < 5000` → `tier: categoryId === 'warm_companion' ? 'ultra_light_companion' : 'minimal_declared'` (`llm_eligible: true`, 축약 프롬프트·저비용 모델)
       - `monthlySpentKrw >= 5000` → `tier: 'deterministic_only'` (`llm_eligible: false`, 외부 LLM 0회, 결정론적 엔진 즉시 응답; 안전 게이트는 예산 컷오프 영구 제외!).
     - **[A8 · CA10 반영] 복수 사건 기억 영수증:** `memory_receipt: { event_ids: string[], summary_line: string, undoable: true }` — `summary_line`에는 접두어 없이 기억한 항목 요약만 담고(예: `"답변 길이 선호"`), UI가 `${receiptPrefix}: ${summary_line}`로 표시한다. `undo_receipt`는 `event_ids` 전체를 한 트랜잭션으로 톰스톤 파기한다!
     - **[GA7 반영] 주간 드리프트 카드 CAS 토큰 완비:** `weekly_card`는 `checkWeeklyDriftCard(state.persona)` 결과에 더해 **`wipe_epoch: state.wipe_epoch`**, **`confirm_seq: state.persona.confirm_seq`**, **`card_checkpoint_id: drift.checkpoint_id`**를 반드시 포함해 `"원래대로"`(`rollbackWeeklyCard`)가 `CAS_MISMATCH` 없이 100% 작동하게 보장한다!

### 4-2. 회사 서버 API (`solio-motif-phase3.mjs` + `solio-motif-sync.mjs` `phase3Bridge`)
- **인증 · 속도 제한 · 원자 예산 계약:**
  - 웹 경로(`/api/customer/motif/*`, 쿠키 `Path=/api/customer`): `GET /session`, `POST /auth/start`, `POST /auth/logout`, `GET /state`, `POST /turn`, `POST /action`, `POST /catalyst`, `POST /wipe`.
  - 네이티브 경로(`/api/native/solio/motif/phase3/*`): `GET /state`, `POST /turn`, `POST /action`, `POST /catalyst`, `POST /wipe` (`createNativeBearerIdentity`, 쿠키·세션 미사용).
  - **[CA11 반영] 교실 NAT 친화 속도 제한:** `clientAddress(req)` 기준 IP당 분당 **240회**(교실/기업 출강 NAT 수용) · 계정당 분당 **40회**, 본문 상한 `65_536` 바이트, `Content-Type: application/json`, `Cache-Control: no-store`.
  - **[CA5 · GA6 반영] 원자 월 예산 선차감 (`solioMotifPhase3Usage`):** 외부 LLM 호출 전 SQLite `store.transaction` 안에서 예상 호출 비용(`estimatedCallCostKrw`, 기본 ₩20)을 원자 선차감(`reserveBudget`)하고, 상한(₩5,000)을 넘으면 즉시 거절(LLM 미호출 → 결정론적 응답). 호출 실패·타임아웃·취소 시 선차감 금액을 원자 환불(`refundBudget`)한다.
  - **[A2 · GA5 반영] 모든 쓰기 액션 동결 가드:** `POST /action`의 `select_category`, `update_edu_profile`, `record_edu_progress`, `set_honorific`, `weekly_card`, `confirm_voice_action` 등 모든 영구 저장 액션은 `pending_wipe || access_quarantined || storage_frozen_under_14 || pending_under_14_confirm`이면 `409 MOTIF_LOCKED`로 차단한다(`confirm_under_14`, `dismiss_under_14`, `wipe`만 허용).

---

## 5. 확정 문구표 (네온 직접 작성 — 오푸스 워커 원문 그대로 사용, 가운뎃점·줄표·`Claude Code` 0건)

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
| 주간 상한 안내 (제안 있음) | `catalystWeeklyCap` | `이번 주 맞춤 제안을 모두 준비해 두었습니다. 아래 제안에서 갈래를 골라 이어서 써 보세요.` |
| 주간 상한 안내 (모두 확인/넘김) | `catalystWeeklyCapEmpty` | `이번 주 맞춤 제안 2건을 모두 확인했습니다. 다음 주에 새 제안을 준비해 드립니다.` |
| 보호 잠금 안내 | `catalystGuarded` | `현재 보호 또는 삭제 유예 상태라 새 제안을 만들지 않습니다.` |
| 초안 복사 완료 | `catalystCopied` | `초안을 클립보드에 복사했습니다.` |
| 실제 사용 완료 알림 | `catalystUsedDone` | `실제 사용 기록을 반영했습니다.` |

### 5-2. 모바일 · 웹 원버튼 음성 통합 창 (`https://workspace.synk.im/motif/`)

| 위치 | 키 | 확정 문구 (원문 고정) |
|---|---|---|
| 페이지 제목 | `webTitle` | `SYNK 모티프` |
| 부제목 | `webSubtitle` | `말 한마디로 시작하고 쓸수록 나에게 맞춰지는 AI 파트너` |
| 로그인 유도 제목 | `loginHeading` | `로그인하고 내 모티프를 이어 쓰세요` |
| 로그인 유도 설명 | `loginNote` | `휴대폰과 PC 어디서나 같은 기억과 말투로 바로 대화를 이어 갈 수 있습니다.` |
| 로그인 단추 | `loginBtn` | `SYNK ID로 시작하기` |
| 로그아웃 단추 | `logoutBtn` | `로그아웃` |
| 칸 전환 개인 | `compartmentPersonal` | `개인` |
| 칸 전환 회사 | `compartmentCompany` | `회사` |
| 그릇 탭 1 | `vesselVoice` | `일상과 업무` |
| 그릇 탭 2 | `vesselEdu` | `한국어 학습` |
| 그릇 탭 3 | `vesselCatalyst` | `제안과 초안` |
| 원버튼 음성 대기 안내 | `voiceIdlePrompt` | `버튼을 누르고 편하게 말씀해 주세요` |
| 원버튼 음성 듣는 중 | `voiceListening` | `잘 듣고 있어요. 말씀이 끝나면 한 번 더 눌러 주세요` |
| 원버튼 음성 미지원 안내 | `voiceUnsupported` | `이 브라우저에서는 음성 인식을 지원하지 않아 아래 입력창으로 바로 대화할 수 있습니다.` |
| 이번만 대화 토글 | `ephemeralToggle` | `이번만 대화 (기억에 남기지 않음)` |
| 큰 글씨 토글 | `largeTextToggle` | `큰 글씨` |
| 바탕 전환 토글 (어두움→밝음) | `themeToggleLight` | `밝은 바탕` |
| 바탕 전환 토글 (밝음→어두움) | `themeToggleDark` | `어두운 바탕` |
| 숨은 설정 단추 | `settingsBtn` | `맞춤 설정` |
| 첫날 한 줄 고지 | `day1Notice` | `대화를 나누며 자주 쓰는 말투와 선호를 기억해 다음 답변을 더 편하게 맞춥니다. 원하지 않는 기억은 언제든 지울 수 있습니다.` |
| 기억 영수증 접두 | `receiptPrefix` | `방금 그건 기억해 둘게요` |
| 기억 영수증 취소 단추 | `receiptUndoBtn` | `기억 취소` |
| 음성 저확신 재확인 | `reconfirmLowConfidence` | `조금 작게 들렸어요. 다시 한 번 말씀해 주시거나 글로 적어 주실래요?` |
| 음성 배경 소음 재확인 | `reconfirmNoise` | `주변 소리가 함께 들린 것 같아요. 방금 하신 말씀을 한 번만 다시 확인해 주실래요?` |
| 음성 고영향 확인 승인 | `voiceConfirmYes` | `네, 그렇게 할게요` |
| 음성 고영향 확인 취소 | `voiceConfirmNo` | `아니요, 그대로 둘게요` |
| 고영향 확인: 통째 삭제 | `confirmPromptWipe` | `현재 칸의 모티프 기억을 모두 삭제하는 유예 절차를 시작할까요? 30초 안에 언제든 취소할 수 있습니다.` |
| 고영향 확인: 영구 주제 차단 | `confirmPromptBlock` | `이 주제를 앞으로 다시 묻지 않도록 영구 차단할까요?` |
| 고영향 확인: 반말 전환 | `confirmPromptCasual` | `앞으로 편하게 반말로 대화할까요?` |
| 고영향 확인: 기존 선언 덮어쓰기 | `confirmPromptOverwrite` | `기존에 저장해 둔 선호를 방금 말씀하신 내용으로 바꿀까요?` |
| 성인 1탭 확인 칩 | `adultConfirmChip` | `성인 맞춤 대화와 관계, 가치관 기억 켜기` |
| 만 14세 확인 안내 | `under14ConfirmPrompt` | `만 14세 미만 학습자이신가요? 확인 전까지 새 기억 저장을 잠시 멈추고 있습니다.` |
| 만 14세 맞음 단추 | `under14ConfirmYes` | `만 14세 미만입니다` |
| 만 14세 아님 단추 | `under14ConfirmNo` | `만 14세 이상입니다` |
| 주간 드리프트 카드 문구 | `weeklyDriftPrompt` | `최근 대화 흐름에 맞춰 말투가 조금 달라졌습니다. 지금 느낌이 편하신가요?` |
| 주간 카드: 유지 | `weeklyDriftKeep` | `딱 좋아요` |
| 주간 카드: 복구 | `weeklyDriftRollback` | `원래대로` |
| 주간 카드: 직접 조절 | `weeklyDriftAdjust` | `직접 조절` |
| E2E 잠금 배너 | `e2eWebNotice` | `솔리오에서 종단간 암호화가 켜져 있어 웹에서는 이번만 대화로만 이용할 수 있습니다.` |
| 교육 튜터 선택 제목 | `eduTutorHeading` | `함께 공부할 튜터를 골라 보세요` |
| 교육 추천 제목 | `eduStrataHeading` | `지금 급수에 맞는 다음 복습` |
| 교육 급수 선택 꼬리표 | `eduLevelLabel` | `현재 한국어 급수` |
| 교육 모국어 선택 꼬리표 | `eduNativeLangLabel` | `설명 보조 언어` |
| 미성년 안전 안내 | `eduMinorNotice` | `학습과 진로, 교우 중심으로 안전하게 대화합니다.` |
| 자동 모델 안내 | `autoModelNote` | `질문에 가장 잘 맞는 모델을 자동으로 골라 답합니다.` |
| 텍스트 입력 자리글 | `textInputPlaceholder` | `말로 하거나 여기에 편하게 적어 주세요` |
| 보내기 단추 | `sendBtn` | `보내기` |
| 통째 삭제 요청 단추 | `wipeRequestBtn` | `이 칸 기억 통째 삭제` |
| 통째 삭제 유예 취소 단추 | `wipeCancelBtn` | `삭제 취소` |
| 통째 삭제 확정 단추 | `wipeFinalizeBtn` | `30초 후 삭제 확정` |
| 통째 삭제 유예 안내 | `wipeGraceNotice` | `통째 삭제 유예가 진행 중입니다. 30초 안에 취소할 수 있습니다.` |
| 오류: 로그인 필요 | `errAuth` | `로그인 상태를 다시 확인해 주세요.` |
| 오류: 회사 칸 권한 없음 | `errCompanyRevoked` | `회사 칸 접근 권한이 없어 개인 칸으로 전환합니다.` |
| 오류: E2E 잠금 | `errE2eSealed` | `솔리오에서 종단간 암호화가 켜져 있어 웹에서는 기억을 저장할 수 없습니다.` |
| 오류: 보호 잠금 | `errLocked` | `통째 삭제 유예나 연령 보호 상태라 기억을 저장할 수 없습니다.` |
| 오류: 요청 많음 | `errRateLimit` | `요청이 잠시 몰렸습니다. 조금 뒤에 다시 시도해 주세요.` |
| 오류: 서버 일시 장애 | `errUnavailable` | `서버를 잠시 점검 중입니다. 잠시 후 다시 시도해 주세요.` |
| 오류: 동시 변경 충돌 | `errConflict` | `다른 기기에서 기억이 바뀌었습니다. 최신 상태를 불러온 뒤 다시 시도해 주세요.` |
| 오류: 초안 길이 초과 | `errDraftTooLong` | `초안은 4,000자 이하로 입력해 주세요.` |
| 오류: 민감 원사실 저장 차단 | `errSensitiveT1` | `건강이나 질병 같은 민감한 상세 내용은 저장할 수 없습니다.` |

### 5-3. 공개 수요 목록 10종 확정 제목 · 이유 · 완료 기준 (원문 고정, 가운뎃점·줄표 0건)

| 템플릿 ID | 의도 | 확정 제목 | 확정 이유 기본 문구 | 확정 완료 기준 |
|---|---|---|---|---|
| `quote_reply_kit` | `work_biz` | `고객 견적 안내 첫 답장 초안` | `저장하신 업무 반복 과업과 답변 선호를 바탕으로 준비했습니다.` | `핵심 범위와 제외 항목이 담긴 첫 답장 1통을 직접 확인한 뒤 보낼 수 있게 정리합니다.` |
| `weekly_priority_brief` | `work_biz` | `이번 주 핵심 과업 3선 정리` | `우선순위 기준과 업무 선호를 바탕으로 이번 주 집중 순서를 잡았습니다.` | `이번 주 반드시 끝낼 일 3개와 보류할 일을 한 장으로 확정합니다.` |
| `client_followup_nudge` | `work_biz` | `미회신 고객 정중한 확인 메시지` | `고객 응대 선호와 간결한 전달 방식을 반영해 준비했습니다.` | `부담 주지 않으면서 다음 일정을 묻는 짧은 확인 메시지 1통을 완성합니다.` |
| `meeting_action_memo` | `work_biz` | `회의 결론과 할 일 1장 요약` | `결론 우선 정리 선호를 반영해 회의 직후 바로 공유할 틀을 준비했습니다.` | `결정 사항과 담당자, 기한이 드러나는 요약본 1장을 마무리합니다.` |
| `shortform_hook_draft` | `writing_shortform` | `숏폼 첫 3초 도입과 구성 초안` | `창작 분야와 선호하는 호흡을 바탕으로 첫 문장 틀을 준비했습니다.` | `시선을 잡는 첫 문장과 3단 전개 뼈대 1편을 완성합니다.` |
| `notice_post_draft` | `writing_shortform` | `공지와 안내문 1장 초안` | `읽는 사람이 바로 이해할 수 있는 간결한 글쓰기 선호를 반영했습니다.` | `핵심 안내와 일정, 문의 방법을 빠짐없이 담은 안내문 1통을 완성합니다.` |
| `intro_three_lines` | `writing_shortform` | `내 일 3줄 소개문 다듬기` | `전달하고 싶은 핵심 가치와 말투 선호를 바탕으로 준비했습니다.` | `누구에게 어떤 도움을 주는지 한눈에 읽히는 3줄 소개문을 완성합니다.` |
| `topik_weak_review` | `study` | `취약 문법과 표현 10분 복습표` | `학습 목표와 자주 헷갈리는 영역을 바탕으로 짧은 복습표를 준비했습니다.` | `핵심 표현 3개와 짧은 예문 복습을 10분 안에 마칩니다.` |
| `study_session_plan` | `study` | `오늘 20분 학습 순서표` | `선호하는 학습 시간대와 복습 리듬에 맞춰 오늘 순서를 잡았습니다.` | `복습, 핵심 연습, 마무리 점검까지 20분 분량 계획을 확정합니다.` |
| `daily_routine_reset` | `routine_life` | `오늘 10분 가벼운 생활 루틴 재시작` | `저장하신 생활 리듬과 안전 제외 범위를 지켜 부담 없는 시작안을 준비했습니다.` | `무리 없는 10분 실행 항목 1가지를 골라 오늘 바로 시작합니다.` |

---

## 6. 변경 파일 목록과 병렬 구현 · 검증 계획

### 구획 A — 모티프 무의존 코어 확장 (`packages/motif/` + 동결 목록)
- 신규: `packages/motif/src/catalyst.mjs`, `packages/motif/src/edu-adapter.mjs`, `packages/motif/src/voice-vessel.mjs`
- 수정: `packages/motif/src/ledger.mjs`(촉매 6사건·L4 강점·4단계 퍼널·전이 폐포 삭제 fold), `packages/motif/src/index.mjs`(3모듈 export), `desktop/tools/freeze-platform-release.cjs`(`MOTIF_CORE_REQUIRED` 13종), `desktop/tests/release-pipeline.test.cjs`(`GA27` 13종 확인), `desktop/tests/solio-motif-phase2.test.cjs`(814줄 CC5 13종 갱신)
- 시험: `packages/motif/test/motif-phase3-core.test.mjs`

### 구획 B — 솔리오 데스크톱 5단계 촉매 연동 (`desktop/`)
- 수정: `desktop/src/solio-motif-desktop.cjs`(촉매 5액션 + 스냅샷 + 전이 폐포 연쇄 삭제), `desktop/src/main.cjs`, `desktop/src/preload.cjs`, `desktop/renderer/solio-motif-model.mjs`, `desktop/renderer/solio-motif-view.mjs`, `desktop/renderer/solio-motif.css`
- 시험: `desktop/tests/solio-motif-catalyst.test.cjs`, `desktop/tests/solio-motif-view.test.mjs`

### 구획 C — 회사 서버 3단계 백엔드 + 모바일/웹 원버튼 음성 통합 창 (`company/`)
- 신규: `docs/마케팅/온라인마케팅지도/engagement/company/solio-motif-phase3.mjs`, `solio-motif-phase3.test.mjs`, `public/motif/index.html`, `public/motif/app.js`, `public/motif/style.css`, `packages/motif/test/motif-phase3-parity.test.mjs`
- 수정: `docs/마케팅/온라인마케팅지도/engagement/company/solio-motif-sync.mjs`(`phase3Bridge` 노출 + `wipe`/`companyGate` 시 `solioMotifPhase3Edu` 연쇄 파기 + `pendingWipe` E2E 유예 추적), `server.mjs`(최소 배선 + `/motif/` 정적 서빙), `customer-identity.mjs`(`returnTo`에 `'/motif/'`), `customer-routes.mjs`(`returns`에 `'/motif/'`)
- QA: 실제 Chrome/Playwright 1440×900 · 390×844 브라우저 QA + `tools/검수묶음.mjs` 공식 교차 검수 + 회사 서버 라이브 배포 및 실서버 200/401 확인.
