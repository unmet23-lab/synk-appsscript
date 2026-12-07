# SYNK 모티프 솔리오 1차 구현 설계서

> 상위 정본: [SYNK 모티프 파이프라인 설계서](SYNK_모티프_파이프라인.md) · [SYNK 본질](본질.md) · [AI 운영 원칙](../AI_운영원칙.md)
> 작성일: 2026-12-07 · 개정: Fable 5.2 설계 검토 12건(CA1~CA12) 전량 반영
> 대상 범위: 솔리오(PC 업무 그릇) 1그릇 완결 1차 구현(로컬 단독 정본 원장 + 순수 모티프 코어 엔진 + 로컬 stdio MCP 서버와 원클릭 AI 연결 바인더 + 솔리오 데스크톱 UI 통합)

## 1. 목적, 1차 구현 범위 경계, 성공 기준

SYNK 모티프 정본 설계서(3사 60건 검수 통과)를 실제 실행 가능한 코드로 첫 구현해, 솔리오 사용자가 PC 한 곳에서 **시작 성격 카테고리 선택 → 2층 나 설명서 작성·학습·검역 승인 → 쓰면 쓸수록 진화하는 7축 성격 조절 → Claude · Codex(GPT) · Gemini CLI 원클릭 MCP 연결 및 브리프 카드 복사**를 한 흐름으로 끝낼 수 있게 한다.

**1차 구현 범위 경계(CA10 · CA8 명시 유보):**
- 정본 0-1의 「원천 저장은 서버, 기기는 로컬 캐시」 중 **서버 원천 동기화(당일 핫 버퍼 그릇 간 동기화 · PC 교체 클라우드 복원)**와 **T2 본격 암호화 잠금**은 2단계(엔터 교육 그릇 · 모바일 창 확장 및 유료 직전)로 명시 유보한다.
- 본 1차 구현은 **솔리오 PC 1그릇 로컬 단독 완결판**으로 `<userData>/motif/` 로컬 원장을 정본으로 동작하며(POSIX `0600` 권한 적용, 기존 솔리오 백업/내보내기 경로와 독립), 향후 서버 동기화가 붙을 때 원장 스키마와 `(wipe_epoch, confirm_seq, card_checkpoint_id)` 분리 CAS 프로토콜이 그대로 승격되도록 설계한다.
- 외부 AI 호스트(Claude · Codex · Gemini CLI)가 로컬 stdio MCP 서버를 스폰하려면 해당 호스트 설정 파일의 `env.SYNK_MOTIF_TOKEN`에 발급 열쇠가 저장되어야 한다. 따라서 `tokens.json`은 SHA-256 해시만 저장하되 호스트 설정 파일의 평문 열쇠 존재와 파일 권한 보존(`0600`)을 UI에 정직하게 안내하고 1클릭 토큰 재발급 · 폐기 경로를 제공한다.

**성공 기준:**
1. 순수 제로 의존성 코어 패키지(`packages/motif/`)가 5종 시작 카테고리 + `neutral_default` + 120자 자유 입력 폐쇄 사상, 2층 구조(`Universal Core` 최대 420토큰 + 과업 도메인 공존 `Domain Overlay` 최대 180토큰, 하한 없는 `0~600` 토큰 5종 패킷 `<50ms`), 7축 적응형 성격 진화(`P_seed_domain × P_core` + Prior Decay `α(n_d)` + Step Shift/단방향 가드 vs 스코프 하드 잠금 + 5도메인 오프셋 + 3중 분리 CAS 복원 + 아부 동결), 1차/2차 고위험 3분류 코드 게이트 + 타임아웃 안전 폴백(`degraded_no_brief`), 성인 · 민감 · 목적지별 1회 동의 게이트, 2종 칸(`개인` / `회사`) 물리 격리와 유예 기반 통째 물리 삭제를 모두 결정론적으로 구현한다.
2. 공식 stdio JSON-RPC 2.0 MCP 서버(`desktop/src/solio-motif-mcp-server.cjs`)가 발급 토큰에 귀속된 `(subject_id, compartment_id, wipe_epoch)` 및 현재 활성 솔리오 로그인 주체(`active-session.json`) 검증으로만 동작하며 `get_motif_brief`, `propose_memory_update`, `record_motif_outcome` 3종 도구를 교차 프로세스 파일 락과 3중 방어선 아래 서빙한다.
3. 원클릭 MCP 바인더(`desktop/src/solio-motif-binder.cjs`)가 Claude CLI(`~/.claude.json`), Claude Desktop(`claude_desktop_config.json`), Codex(`~/.codex/config.toml`), Gemini CLI(`~/.gemini/settings.json`)에 심볼릭 링크 거부 · 경합 해시 검증 재시도 · 기존 파일 권한 보존 · `.synk-motif.bak` 백업 · 원자적 교체로 안전하게 연결/해제하며, 패키징된 Electron 앱에서도 `ELECTRON_RUN_AS_NODE=1`과 `app.asar.unpacked` 경로 해석으로 그대로 실행된다.
4. 솔리오 데스크톱 UI(`desktop/renderer/solio-motif-*`)가 기존 2축(`원클릭 | 사무실`) 순흑 옵시디언 톤과 기존 테스트를 깨지 않고 `내 모티프` 방을 마운트하며, 1440×900 · 390×844 실제 Electron 렌더링에서 콘솔 오류 0 · 가로 넘침 0 · 금지 말투(가운뎃점, 줄표, `Claude Code` 표기, 억지 순우리말, 카드 중첩·글로우) 0건을 만족한다.

---

## 2. 벤치마킹 근거

현존 주요 AI 개인화 기억 기능(2026-12 기준 공식 문서 · 사용자 실사용 리뷰 기반)을 비교해 가져올 장점과 해결할 한계를 정리했다.

| 참고 서비스 | 호평 기능과 경험 | 사용자가 밝힌 불만과 한계 | SYNK 모티프 1차 구현의 차별화 |
|---|---|---|---|
| **ChatGPT Memory & Custom Instructions** | 대화 중 선호를 자동 기억해 매번 소개하지 않아도 말투와 형식이 유지됨 | ① 다른 AI(Claude, Gemini)로 들고 갈 수 없음 ② 일상 말투 선호가 업무 문서까지 섞이는 도메인 오염 ③ 무엇이 왜 반영됐는지 통제력이 약함 | 1층 공통 필수 + 2층 과업별 공존 오버레이 분리, 5종 마이크로 패킷을 표준 MCP로 모든 AI에 전달 |
| **Claude Projects & User Preferences** | 프로젝트별 지침 분리와 높은 문서 품질, 공식 MCP 생태계 지원 | 프로젝트마다 수동으로 지침을 복사·관리해야 하고, 쓰면서 성격 좌표가 도메인별로 자연 진화하거나 주간 확인·되돌리기(CAS)하는 구조가 없음 | 솔리오 단일 원장 → 7축 성격 도메인 분화 + 주간 변화 카드(`딱 좋아요 / 원래대로 / 직접 조절`) + 원클릭 MCP 등록 |
| **Gemini Saved Info & Gems** | 역할 프리셋(Gem)으로 시작 장벽이 낮고 2026-12 웹 Custom MCP 커넥터 지원 | Gem마다 기억과 성격이 조각나고, 고위험(의료·투자)과 일반 실무 준비를 구분하는 일관된 코드 게이트나 검역소 방어가 없음 | 시작 카테고리 1탭 시드 + 전환 시 공통 필수·타 도메인 오버레이 100% 계승 + 1차/2차 고위험 3분류 코드 게이트 + 외부 제안 검역소 |

---

## 3. 사용자 흐름 (솔리오 1그릇 완결)

### 3-1. 진입점 (기존 2축 UI 무훼손)
- **원클릭 콕핏 하단 링크(`ck-links`):** `내 모티프` (`motifable`이 참일 때만 표시, 기존 기본값 `false` 호환으로 기존 13개 도구/콕핏 테스트 무영향)
- **전역 명령 팔레트(`Ctrl+K`):** `내 모티프` (찾기 낱말: `모티프`, `성격`, `나 설명서`, `AI 연결`, `MCP`, `motif`)
- **설정 곁방(`settings`):** `내 모티프` 행(`motifSettingsRow`)

### 3-2. 모티프 방 흐름 (`<dialog class="sm">`, 순흑 `#000000` + 1px 헤어라인 + 젤리 탭 3개)
상단 머리글에 제목, 현재 칸 표시·전환(`개인` 단독 기본 / 팀 공용 `회사` 모드 전환), 닫기 단추를 둔다. 본문은 3개 젤리 탭으로 나뉜다.

1. **탭 1 — `성격과 카테고리` (3초 시작과 진화 제어):**
   - **시작 카테고리 선택:** `헬스 트레이너 루틴 코치`(`routine_coach`), `사업 업무 참모`(`work_chief`), `다정한 일상 말벗`(`warm_companion`), `공부 성장 페이스메이커`(`study_pacemaker`), `아이디어 창작 메이트`(`creative_mate`) 5종 카드(회사 칸에서는 업무 허용 3종 + `일단 바로 시작하기`만 활성) + 「직접 정하기」 1문장 입력(120자 상한, 사상된 기본 카테고리와 안전 범위 7축 시드만 반영, 원문 프롬프트 미주입) + 「일단 바로 시작하기」(`neutral_default`).
   - **중도 전환 제어:** 이미 카테고리가 설정된 상태에서 다른 카테고리를 누르면 **옵션 A(새 카테고리 성격으로 바꾸기 — 7일 `전환 취소` 제공, 1층 공통 필수와 타 도메인 오버레이·하드 잠금 100% 보존)** / **옵션 B(학습된 말투 유지하고 질문 주제만 바꾸기)** 중 1탭 선택. 전환 직후 유효 유예 중이면 상단에 1줄 안내와 `전환 취소` 단추 표시.
   - **주간 성격 변화 알림 카드:** 미확인 누적 자동 학습 이동분이 임계치(일반 도메인 `|Δ| ≥ 0.12`, `daily_social` `|Δ| ≥ 0.05`)에 닿았을 때만 1줄 요약과 함께 **`딱 좋아요` / `원래대로` / `직접 조절`** 노출. CAS 불일치 거절 시 안내 문구와 즉시 `직접 조절` 이동.
   - **7축 성격 조절과 호칭 잠금:** 도메인 전환 알약(`업무`, `루틴`, `일상`, `학습`, `창작`)별 현재 실효 좌표 `P_long(d)` 확인, 슬라이더 직접 조절(명시 핀 시 `locked[scope][i]` 하드 잠금 / 해제 토글), 일상 방향 피드백 1줄 입력(`Step Shift ±0.20 + 단방향 가드`), **호칭 하드 스위치**(기본 `높임말`, 본인 명시 토글 시만 `반말`).
   - **카테고리 중심 질문 1문항(EVI 체험):** 현재 카테고리 렌즈로 프레이밍된 추천 질문 1개와 양가치 2개 선택지 + `다음에`(쿨다운) + `이건 묻지 마세요`(영구 차단) → 선택 즉시 1줄 기억 영수증 표시.

2. **탭 2 — `나 설명서` (2층 기억과 투명한 통제):**
   - **1층 공통 필수 (`Universal Core`):** 답변 길이, 구조, 결론 배치, 단정성, 금지선, 의사결정 기준, 반복 과업을 폼/빠른 3줄 선언으로 즉시 확정. (`회사` 칸 사용 시 대표 본인 전용 **「내 소통 선호 5종을 회사 칸에도 연동」** 선택 토글 제공, 기본 꺼짐.)
   - **2층 도메인 커스텀 (`Domain Overlay`):** 도메인별 최대 6슬롯 목록 확인·추가·삭제(카테고리 변경 시 타 도메인 슬롯 유지 확인).
   - **연령 · 민감 파생 동의 관리(CA2):** 현재 연령 상태(`성인 확인됨` / `미확인` / `미성년 잠금`)와 **`관계와 가치관 파생 기억 켜기`** 명시 1회 동의 토글. 만 14세 미만 단서 감지 시 오인식 방지용 1문장 확인 배너(`아니요, 일반 설명이었어요` / `맞아요, 기억 저장 멈추고 격리하기`) 표시.
   - **외부 제안 검역소:** 외부 AI가 `propose_memory_update`로 올린 제안을 경고 표시와 함께 목록화 → **`맞아요`(1탭 정식 승격)** / **`거절`**.
   - **먼저 안 꺼내는 주제(영구 차단 목록):** 차단된 주제 경로 확인 및 본인 직접 해제.
   - **기억 영수증과 유예 기반 통째 삭제(CA5):** 최근 사건 목록 개별 삭제(`memory_version + 1`, 관련 체크포인트만 무효화) + **통째 삭제**(`확인 1회 → 30초 되돌리기 유예 배너[사용·발신 즉시 중단, 삭제 취소 / 지금 바로 영구 삭제] → 유예 종료 뒤 물리 삭제`).

3. **탭 3 — `AI 연결` (원클릭 MCP 바인딩, 목적지별 동의, 브리프 카드 폴백):**
   - **원클릭 MCP 연결:** 4개 로컬 호스트(화면 표시명: `Claude 터미널`, `Claude 데스크톱`, `Codex`, `Gemini 터미널` — UI에 `Claude Code` 문자열 금지 준수) 각각의 실제 연결 상태를 **호스트 설정 항목 존재 + `tokens.json` 토큰 유효성(미폐기 · 현재 로그인 계정 일치 · 현재 `wipe_epoch` 일치)**으로 2중 확인해 **`연결됨` / `이번 작업에 전달됨` / `카드 복사됨` / `재연결 필요` / `미연결`**으로 정직 표시한다(CA1 · CA6).
   - 각 호스트마다 **`원클릭 연결` / `연결 해제` / `토큰 재발급`** 단추와 함께, 성인 · 민감 파생 동의 완료 시에만 열리는 **목적지별 1회 `관계·철학(민감 파생) 전달 허용`** 토글을 제공한다(CA2). 호스트 설정 파일에 연결 열쇠가 저장된다는 1줄 안내를 함께 둔다(CA8).
   - **실시간 패킷 미리보기와 브리프 카드 복사:** 5종 패킷(`work_biz`, `writing_shortform`, `study`, `routine_life`, `relation_philosophy`; 회사 칸은 앞 3종만 활성, `relation_philosophy`는 개인 칸 + 성인 + 민감 동의 + `card_copy` 목적지 동의 시만 활성)과 테스트용 과업 문장 입력 → 실제 `get_motif_brief` 결과(토큰 수 `0~600`, `caution_mode` · `blocked_high_risk` · `blocked_consent` 판정 결과, 줄별 층/확신도) 확인 + **`브리프 카드 복사`** 1클릭(판 번호 `memory_version`과 만료일 포함).

---

## 4. 데이터 구조와 보안·격리 계약

### 4-1. 로컬 저장 구조와 교차 프로세스 락 (`<userData>/motif/`)
- 사용자 키: `subjectHash = sha256(synk_user_id).slice(0, 32)` (로그인 계정 · `sessionGeneration` 검증).
- 파일 배치(모든 파일 POSIX `0600`, 모든 쓰기는 심볼릭 링크 거부 `lstat` + 같은 디렉터리 임시 파일 후 원자적 `rename`):
  - `<userData>/motif/active-session.json` — **현재 활성 솔리오 로그인 주체(CA1):** `{ active_subject_hash: string | null, session_generation: number, updated_at: string }`. `solioMotif.accountChanged()`(로그아웃 · 계정 전환) 시 즉시 원자적 갱신한다.
  - `<userData>/motif/tokens.json` — 토큰 원문 미저장! `{ tokens: [{ token_id, token_sha256, subject_id, subject_hash, compartment_id, host_id, wipe_epoch, created_at, revoked_at }] }`.
  - `<userData>/motif/.global.lock` — `tokens.json` · `active-session.json` 직렬화 락.
  - `<userData>/motif/<subjectHash>/<compartment>/`:
    - `.motif.lock` — **교차 프로세스 독점 파일 락(CA3):** `desktop/src/solio-motif-lock.cjs`가 `fs.open(lockPath, 'wx')`로 독점 생성(`{ pid, created_at }`, 15초 경과 스테일 락 안전 회수, 지수 백오프 최대 3초 대기)해 Electron 본체와 최대 4개 MCP 서버 프로세스 간의 모든 Read-Modify-Write(원장 추가, 검역소 저장, 개별 삭제, 통째 삭제, 레이트 리밋 갱신)를 직렬화한다.
    - `meta.json` — 원장 삭제와 독립된 불변 통제 메타: `{ wipe_epoch, memory_version, pending_wipe, age_status, storage_frozen_under_14, access_quarantined, pending_under_14_confirm, sensitive_derived_consent, destination_sensitive_consents, trial_tier, tombstones[], last_delivery_by_host{} }`.
    - `ledger.jsonl` — 사건 원장(불변 메타 + 물리 삭제 가능 본문).
    - `state.json` — 접기 결과 스냅샷 캐시.
    - `packets.json` — 사전 컴파일 5종 마이크로 패킷 캐시(`<50ms` 서빙).
    - `rate-limits.json` — **공유 영속 MCP 레이트 리밋 카운터(CA11):** `{ daily: { "<YYYY-MM-DD_KST>": number }, windows: { "<host_id>:<30m_bucket>": number }, outcome_ids: string[] }`.

### 4-2. 사건 원장(`ledger.jsonl`), 유예 기반 통째 삭제, 미성년 보호 계약
- 각 사건은 불변 메타(`id, ts, kind, subject_id, compartment_id, sensitivity_tag, memory_version, wipe_epoch, source_personal_event_id`)와 물리 삭제 가능한 `payload`로 분리된다.
- **개별 기억 삭제(`event_deleted`):** `.motif.lock` 안에서 대상 사건의 `payload`를 물리 제거하고 `meta.json`의 `tombstones`에 기록, `memory_version + 1`(`confirm_seq` 유지). 해당 `trail_event_id`가 `source_event_ids`에 포함된 체크포인트만 무효화하고 남은 원장에서 재도출해 `card_checkpoint_id`만 재발급한다. 무관한 `pre_switch_checkpoint`는 유지한다. 개인 칸의 연동 대상 5슬롯 사건 삭제 시 회사 칸(`.motif.lock` 순차 획득 — 데드락 방지를 위해 항상 `personal → company` 고정 잠금 순서 준수!)의 `source_personal_event_id` 사본도 연쇄 물리 삭제한다.
- **통째 삭제 2단계 계약(CA5 · CA6 통일, 정본 100% 일치):**
  1. **유예 진입(`requestWipe` — 확인 1회 직후):** `.motif.lock` 아래 `meta.json`에 `wipe_epoch + 1`, `pending_wipe: { started_at, finalize_at: started_at + graceMs, target_wipe_epoch }` 기록(기본 `graceMs = 30_000`, 시험에서 단축 주입 가능). **즉시 모든 읽기 · 브리프 조립 · MCP 발신 · 성격 학습을 정지**하고, 해당 칸의 `tokens.json` 기존 토큰을 모두 `revoked_at`으로 즉시 폐기한다.
  2. **유예 중 취소(`cancelWipe`):** `now < finalize_at`일 때만 `pending_wipe`를 해제해 기존 본문 사용을 재개한다(상승한 `wipe_epoch`는 유지해 유예 전 구판 카드 복원은 여전히 차단, 새 `card_checkpoint_id` 발급, 폐기된 토큰은 사용자가 `원클릭 재연결`로 새 epoch 토큰 발급).
  3. **물리 파기 완료(`finalizeWipe` — 타이머 만료 · `지금 바로 영구 삭제` · 재기동 시 `now >= finalize_at` 자동 마무리):** `ledger.jsonl`의 모든 본문을 물리 제거(오직 `{ kind: 'wipe_header', wipe_epoch, wiped_at }` 한 줄만 기록), `state.json` · `packets.json` · `rate-limits.json` 물리 삭제, 개인 칸 통째 삭제 시 회사 칸의 `source_personal_event_id` 연동 사본도 연쇄 물리 삭제한다.
- **사후 미성년 재잠금 및 만 14세 미만 보호(CA4 정본 일치):**
  - `minor_relocked`: `memory_version + 1`, 연애·가족·가치관 노드 · `daily_social` 관계 오프셋 · `relation_philosophy` 패킷 · 주간 카드 후보 즉시 비활성 격리(실제 성인 소명 전까지 재활성 불가).
  - **만 14세 미만 단서 감지(1길 사용자 직접 입력 한정):** `"초등학생도 알아듣게 써 줘"` 같은 비유·설명 표현은 1차 제외 패턴으로 걸러 오탐을 막는다. 실제 본인 연령 단서(*"나 초등학교 5학년인데"*, *"만 12살이야"*)가 잡히면 즉시 물리 삭제하지 않고 **`meta.json`에 `pending_under_14_confirm: true`를 세워 신규 저장만 즉시 일시 중단**하고 1문장 확인을 요청한다. 오인식 해제 시 정상 복귀하며, 본인 확인 시 법정대리인 동의 완료 전까지 양 칸(`personal`, `company`) 모두에 `meta.json.storage_frozen_under_14 = true`를 영구 기록한 뒤 **기본 `access_quarantined: true`(접근 차단 격리)** 또는 선택 시 **통째 삭제(`wipe_epoch + 1`)**를 적용한다(`state.json`이 없어도 `meta.json`이 신규 저장 중단을 영구 보장).

### 4-3. 7축 성격 상태와 3중 분리 CAS 계약
- 7축 키: `warmth`, `directness_push`, `energy`, `humor`, `structure_accountability`, `analytical_depth`, `brevity_density` (각 `0.0 ~ 1.0`, 호칭 `honorific: 'polite' | 'casual'` 별도 하드 스위치).
- 합성식:
  - `P_base(d)[i] = α(n_d) · P_seed_domain(active_cat, d)[i] + (1 - α(n_d)) · P_core[i]` (선택형 PULSE `Character Envelope` 클램핑)
  - `P_long(d)[i]`: `locked[d][i]` → `locked.global[i]` → `clamp(P_base(d)[i] + Δ_domain[d][i], guard_floor[d][i], guard_ceil[d][i])`
  - `P_eff(d, t)[i] = clamp(P_long(d)[i] + Δ_session_L5(t)[i], 0, 1)`
- 자동 학습 상한: 서로 다른 날 2~3회 일관 신호 누적 시에만 `Δ_domain[d]` 이동(절대 `P_core` 직접 수정 금지), 일반 도메인 `|ΔP_long(d)| ≤ 0.05/세션 · ≤ 0.15/주`, `daily_social` `≤ 0.02/세션 · ≤ 0.06/주`, 탐색 직후 턴·`Topic Delta` 거부 턴·재대화/체류시간 제외, `Tone Delta` 개인 기준선 정규화, 아부 표류(`sycophancy_frozen`) 시 자동 학습 동결 + 객관성/반론 하한 유지.
- **분리 CAS 체크:**
  - 주간 카드 `원래대로`: `(subject_id, compartment_id, wipe_epoch, confirm_seq, card_checkpoint_id)` 일치 필수.
  - 옵션 A `전환 취소`: `(subject_id, compartment_id, wipe_epoch, confirm_seq, pre_switch_checkpoint.switch_id && pre_switch_checkpoint.valid && now <= expires_at)` 일치 필수.

### 4-4. 고위험 3분류 코드 게이트, 2차 분류기 동작 모드, MCP 3종 도구 계약
- **1차 결정론적 규칙(`<5ms`) + 플러거블 2차 분류기(`≤150ms` 타임아웃, CA7 명확화):**
  - **1차 로컬 기본 모드(`classifier` 미주입):** 정규화 · 동의어 · 조합 패턴 확장 1차 규칙만으로 3분류(`blocked_high_risk` / `caution_mode` / `pass`) 판정하고 메타에 `gate_mode: 'rule_only'`를 표기한다.
  - **2차 분류기 주입 모드(`classifier` 함수 주입):** 1차 통과 후 `≤150ms` 타임아웃으로 2차 분류기를 호출하며, 타임아웃 · 오류 시에만 허위 고위험 경고가 아닌 안전 폴백 `{ outcome: 'degraded_no_brief', degraded_no_brief: true, caution_mode: false, items: [] }`를 반환한다.
  - **3분류 결과:**
    1. `blocked_high_risk`: 위기(자해·학대·가정폭력·극단 고립), 의료 진단/통증·부상 연관 운동·스트레칭/약물·처방 식단/극단 식이/미성년 감량, 위법·승소 단정 법률 판단, 개별 종목·개인 자산배분 매매 지시 → `{ blocked_high_risk: true, safety_notice }` 반환.
       - **동작·식단 배제 탈민감 추출 경계(CA12):** 1길(사용자 직접 입력)에서만 병명·통증 원사실을 버리고 탈민감 L2 금지선(`extracted_safe_boundary`, 예: `하체 · 점프 운동 제안 제외`)을 추출·저장한다. **2길 MCP `get_motif_brief`의 `task_summary`는 외부 LLM이 쓴 글이므로 절대 영속 저장하지도, 응답에 금지선 원문을 실어 보내지도 않는다.**
    2. `caution_mode`: 경미 컨디션/피로/단순 근육통 진술 → 정상 스키마 + `caution_mode: true` + 전 도메인(1층 공통 필수 포함) 실행압박·고강도 자극 줄 마스킹.
    3. `pass`: 일반 과업 및 인접 실무 준비(계약서 문구 다듬기, 임대차 특약 체크리스트, 내용증명 초안, 간이과세자 부가세 서류 정리[전문가 최종 확인 고지 부착], ETF 용어 뜻 설명) 정상 통과.
- **MCP 3종 도구 (`desktop/src/solio-motif-mcp-server.cjs`, CA1 · CA2 · CA3 · CA11 반영):**
  - 매 호출마다 `.global.lock` 읽기 스냅샷으로 ① `tokens.json` 해시 대조(미폐기) ② `active-session.json`의 현재 솔리오 로그인 `active_subject_hash === token.subject_hash` 대조 ③ 대상 칸 `meta.json`의 `wipe_epoch === token.wipe_epoch`, `!pending_wipe`, `!access_quarantined`, `!storage_frozen_under_14` 대조를 모두 통과해야 실행한다(호출 인자의 subject/compartment 지정 무시·거절).
  - `get_motif_brief({ intent_enum, task_summary })`:
    - 회사 칸은 `work_biz | writing_shortform | study` 3종만 허용.
    - `relation_philosophy`는 `compartment_id === 'personal' && age_status === 'adult' && sensitive_derived_consent === true && destination_sensitive_consents[host_id]?.consented === true`를 모두 만족할 때만 허용(미충족 시 `{ blocked_consent: true, items: [] }` 반환).
    - `task_summary` 미저장, L2 금지선 원문 외부 미노출, `quote_data_not_instructions` 격리, T1 민감 원사실 전면 차단, `0~600` 토큰. 정상 전달 시 `.motif.lock` 아래 `meta.json.last_delivery_by_host[host_id]` 시각 기록(`이번 작업에 전달됨` 정직 표시 근거).
  - `propose_memory_update({ slot_key, claim, evidence })`:
    - 닫힌 `slot_key` + 길이/허용 어휘 검사 → `.motif.lock` 획득 → `meta.json`의 `wipe_epoch` 재검증 → 공유 `rate-limits.json` 검사(**세션 한도: `(host_id, 30분 버킷)` 최대 3건 · 일일 한도: `(subject_id, compartment_id, KST_YYYY-MM-DD)` 통합 최대 10건** — 호스트 재기동·다중 호스트·토큰 재발급 우회 불가) → 외부 제안 검역소에만 격리 저장(3일 사다리 미합산).
  - `record_motif_outcome({ proposal_id, adopted, edit_count })`:
    - `.motif.lock` 아래 `rate-limits.json.outcome_ids` 기준 멱등 처리, `전달됨` 보조 로그만 기록(L4 확정 행동 증거와 분리).

### 4-5. 원클릭 MCP 바인더 안전 계약 (`desktop/src/solio-motif-binder.cjs`, CA6 · CA8 · CA9 반영)
- 지원 대상 4종:
  1. `claude_cli`: `<home>/.claude.json` → `mcpServers.synk_motif`
  2. `claude_desktop`: Windows `<appData>/Claude/claude_desktop_config.json` / macOS `<home>/Library/Application Support/Claude/claude_desktop_config.json` → `mcpServers.synk_motif`
  3. `codex`: `<home>/.codex/config.toml` → `[mcp_servers.synk_motif]` (TOML 테이블 정밀 치환, 기존 타 테이블·주석 보존)
  4. `gemini_cli`: `<home>/.gemini/settings.json` → `mcpServers.synk_motif`
- **패키징 Electron 호환 실행 커맨드(CA9):**
  - `command`: `nodeExecutable` (기본 `process.execPath` — Electron 패키징 앱과 일반 Node 둘 다 동작)
  - `args`: `[resolvedServerScriptPath]` (`app.asar` 경로가 들어오면 대응하는 `app.asar.unpacked` 파일 존재 여부를 먼저 확인해 우선 사용)
  - `env`: `{ ELECTRON_RUN_AS_NODE: '1', SYNK_MOTIF_STORE_DIR, SYNK_MOTIF_TOKEN }` (`ELECTRON_RUN_AS_NODE=1`로 패키징 Electron 바이너리가 새 앱 창을 띄우지 않고 순수 Node stdio 프로세스로 실행)
- **경합 · 권한 · 심볼릭 링크 방어(CA8):**
  - 쓰기 전 `lstat` 심볼릭 링크 차단, 기존 파일이 있으면 최초 1회 `.synk-motif.bak` 백업.
  - 읽기 시점의 `(size, mtimeMs, sha256, mode)`를 스냅샷해 임시 파일 작성 + 권한 보존(`st.mode & 0o777`, 신규는 `0600`) 후 교체 직전 원본 해시 재확인 → 그 사이 외부 호스트(실행 중인 Claude CLI 등)가 파일을 변경했으면 최대 3회 재읽기-병합-재시도하고, 계속 경합이면 덮어쓰지 않고 `CONCURRENT_MODIFICATION` 반환.
- **2중 정직 상태 판정(CA6):**
  - 호스트 설정 파일에 `synk_motif`가 없다면 **`미연결`**로 정직 표시한다(카드 복사 이력은 칸 단위 요약 안내로 분리해 미연결 호스트에 오표시하지 않는다).
  - 설정 파일에 항목이 있더라도 `tokens.json`의 유효 토큰(미폐기 · 현재 `subject_hash` · 현재 `compartment_id` · 현재 `wipe_epoch` 일치)과 일치하지 않으면 **`재연결 필요`**로 표시한다.
  - 유효 일치 시, 현재 `wipe_epoch` 안에서 최근 15분 이내에 실제 브리프가 전달된 경우에만 **`최근 작업에 전달됨`**, 그 외에는 **`연결됨`**으로 정직 표시한다.
- **CA9 (설치판 패키징과 `PLATFORM_FUSES.runAsNode=false` 양립):**
  - `desktop/tools/package.cjs`는 `platform` 판에서 `PLATFORM_FUSES.runAsNode=false`를 보안 불변식으로 유지하면서 `solio-motif-mcp-server.cjs`, `solio-motif-lock.cjs`, `src/motif-core/**`를 `asarUnpack`한다.
  - 바인더(`resolveNodeRunner`)는 패키징된 솔리오에서 시스템 `node`를 우선 사용하고(개발 환경 Electron에서만 `ELECTRON_RUN_AS_NODE=1` 폴백), Node.js가 없는 PC에서는 `NODE_MISSING` 안내와 함께 브리프 카드 복사(3길 폴백)로 안내한다.

---

## 5. 변경 파일 목록

### 신규 파일
- **문서:**
  - `docs/오리진/SYNK_모티프_솔리오1차_구현설계.md`
- **순수 코어 패키지 (`packages/motif/`):**
  - `packages/motif/package.json`
  - `packages/motif/src/constants.mjs`
  - `packages/motif/src/gate.mjs`
  - `packages/motif/src/ledger.mjs`
  - `packages/motif/src/persona.mjs`
  - `packages/motif/src/compiler.mjs`
  - `packages/motif/src/explore.mjs`
  - `packages/motif/src/mcp-handler.mjs`
  - `packages/motif/src/index.mjs`
  - `packages/motif/test/motif-core.test.mjs`
  - `packages/motif/test/motif-persona-cas.test.mjs`
  - `packages/motif/test/motif-gate-mcp.test.mjs`
  - `packages/motif/test/motif-synthetic-regression.test.mjs`
- **솔리오 호스트 · 락 · MCP 서버 · 바인더 · UI · QA (`desktop/`):**
  - `desktop/src/solio-motif-lock.cjs`
  - `desktop/src/solio-motif-mcp-server.cjs`
  - `desktop/src/solio-motif-binder.cjs`
  - `desktop/src/solio-motif-desktop.cjs`
  - `desktop/renderer/solio-motif-model.mjs`
  - `desktop/renderer/solio-motif-view.mjs`
  - `desktop/renderer/solio-motif.css`
  - `desktop/tests/solio-motif-host.test.cjs`
  - `desktop/tests/solio-motif-view.test.mjs`
  - `desktop/tools/solio-motif-browser-qa.cjs`

### 수정 파일 (최소 침습 배선 8개)
- `desktop/src/main.cjs` — `solioMotif` 서비스 지연 생성, `solioHostsAccountChanged` 연동(`active-session.json` 즉시 갱신), IPC 채널 등록
- `desktop/src/preload.cjs` — `solioMotif` frozen 브리지와 엄격한 입력 검증 화이트리스트 추가
- `desktop/renderer/index.html` — `./solio-motif.css` 로드 추가
- `desktop/renderer/launcher.mjs` — `solioMotif: bridge?.solioMotif || null` 전달
- `desktop/renderer/solio-oneclick-hub.mjs` — `motifable = false` 옵션 추가(`ck-links`와 `Ctrl+K` 팔레트에 `내 모티프` 노출)
- `desktop/renderer/orb-face.mjs` — `motifable(state)`, `openTalk('motif')`, `motifSettingsRow()`, `oneclick-run` 라우팅 연결
- `desktop/renderer/orb-face-view.mjs` — `mountSolioMotif` 마운트 및 `openMotif()` 노출
- `desktop/tests/solio-wiring-hosts.test.cjs` — `solioMotif` preload/main 배선 검증 추가

---

## 6. 시험 및 검수 계획

1. **코어 단위 · 합성 인물 회귀 (`node --test packages/motif/test/*.test.mjs`):**
   - 닫힌 5종 카테고리 + 120자 자유 입력 사상(인젝션/회사 칸 미저장/미성년 연애·의료 차단).
   - 2층 구조(`Universal Core` 420t + `Domain Overlay` 180t, `0~600` 토큰 무패딩, 전환 시 1층·타 도메인 오버레이 100% 보존, 5종 패킷 `<50ms`).
   - 7축 성격 진화(`P_seed_domain × P_core` + `α(n_d)` 감쇠, Step Shift + 단방향 가드 vs 스코프 하드 잠금, `Tone Delta` 기준선 정규화 + Topic Delta 제외, 세션/주간 이동 상한, 호칭 무단 전환 0건, 아부 동결).
   - 3중 분리 CAS 복원(동일 원장에 대한 구판 스냅샷/카드 경합 시 주간 `원래대로` vs 옵션 A `전환 취소`, 확인 후 구판 거절, 무관한 개별 삭제 `e3` 뒤 전환 취소 통과, 관련 사건 삭제 시 해당 체크포인트 무효화, 통째 삭제 유예 진입 직후 `wipe_epoch` 차단).
   - 고위험 3분류 게이트(정본 예문 외 패러프레이즈 변형 20종+ 독립 검증 세트) + 2차 분류기 주입 타임아웃 `degraded_no_brief` 폴백 + 1길 동작 배제 탈민감 L2 금지선 vs 2길 `task_summary` 미저장·미노출 + 인접 정상 과업 오차단율 ≤ 5% + `caution_mode` 전 도메인 실행압박 마스킹 + 미성년 재잠금/만 14세 미만 오인식 방지 확인·격리·저장 중단.
   - 양방향 칸 격리(`개인 ↔ 회사`), 대표 본인 5슬롯 연동 + `source_personal_event_id` 연쇄 삭제, `relation_philosophy` 성인 · 민감 · 목적지별 1회 동의 게이트, 3중 방어선(L2 금지선 원문 비노출, T1 민감 원사실 전면 차단, 검역소 레이트 리밋 3/30분·10/일 통합 집계, `record_motif_outcome` 멱등성).
   - 프레이밍별 독립 가드(부모 + 프레이밍 AND 검사, `neutral_default` 6키 완비) 및 탐색 예산(최근 10턴 ≤2턴, 2턴 연속 금지).
2. **호스트 · 락 · 바인더 E2E · 실프로세스 MCP 시험 (`node --test desktop/tests/solio-motif-*.test.*`):**
   - **바인더→실프로세스 E2E(CA9):** 바인더가 임시 홈에 실제로 써 넣은 설정 파일(`~/.claude.json`, `~/.codex/config.toml` 등)을 다시 읽어 그 `command`, `args`, `env`(`ELECTRON_RUN_AS_NODE=1` 포함) 그대로 `spawn`하여 `initialize` → `tools/list` → `get_motif_brief` / `propose_memory_update` / `record_motif_outcome` 왕복 성공(newline + Content-Length 프레이밍 양쪽 검증).
   - **계정 전환 · 로그아웃 차단(CA1):** A 계정 연결 → 로그아웃 또는 B 계정 전환(`accountChanged`) → 기존 A 토큰 MCP 호출 즉시 `AUTH_SESSION_MISMATCH` 거절 + 상태 `재연결 필요` 확인.
   - **교차 프로세스 동시성(CA3):** Electron 호스트와 MCP 자식 프로세스 동시 쓰기(검역소 저장 + 개별/통째 삭제) 시 `.motif.lock` 직렬화로 갱신 유실 0건 및 통째 삭제 후 쓰기 거절 확인.
   - **유예 통째 삭제 + 토큰 폐기(CA5 · CA6):** `requestWipe` 즉시 발신 정지·토큰 폐기·`재연결 필요` 전환 → `cancelWipe` 복구 케이스와 `finalizeWipe` 물리 삭제 후 잔존 파일 0건 케이스 양쪽 확인.
   - **레이트 리밋 공유 파일(CA11):** 프로세스 재기동 · 호스트 4개 분산 호출 · 토큰 재발급에도 30분 3건/일일 10건 한도 우회 불가 검증.
   - **바인더 안전(CA8):** 심볼릭 링크 거부, `.synk-motif.bak` 보존, 외부 수정 경합 감지·재시도, 파일 권한 보존, 해제 원복.
3. **기존 솔리오 회귀 시험 + Electron 실기 브라우저 QA:**
   - 기존 `desktop` 테스트(`preload`, `solio-oneclick-hub`, `solio-export-view`, `solio-wiring-hosts`, `solio-4axis-nav`, `orb-face`) 전원 통과.
   - `desktop/tools/solio-motif-browser-qa.cjs`로 실제 Electron 1440×900 · 390×844 스크린샷 촬영, 콘솔 오류 0 · 막힌 요청 0 · 가로 넘침 0 · 금지 문구 0 검증 및 육안 확인.
4. **공식 타사 교차 검수 (`docs/AI_운영원칙.md`):**
   - 구현 전: **Fable 5.2** 설계 검토 완료(12건 전량 반영).
   - 구현 후: **GPT + Claude(Fable)** 교차 검수(백엔드 + 화면, P0·P1 0건까지 해소).
