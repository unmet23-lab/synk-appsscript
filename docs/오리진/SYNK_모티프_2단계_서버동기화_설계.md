# SYNK 모티프 2단계 구현 설계서 (서버 정본 동기화, 본격 암호화 잠금, 독립 Node 런타임 동봉, 0단계 선검증)

> 상위 정본: [SYNK 모티프 파이프라인 설계서](SYNK_모티프_파이프라인.md) · [SYNK 모티프 솔리오 1차 구현 설계서](SYNK_모티프_솔리오1차_구현설계.md) · [SYNK 본질](본질.md) · [AI 운영 원칙](../AI_운영원칙.md)
> 작성일: 2026-12-07 · 개정: Claude Fable 5.2(20건) + GPT 6.2(21건) 설계 검토 41건 전량 반영
> 대상 범위: ① 회사 서버(`workspace.synk.im`) 정본 동기화 + 원격 HTTPS MCP(OAuth 2.0 + Bearer, Gemini 웹 커넥터 호환), ② 로컬 저장소 AES-256-GCM 암호화 잠금(`safeStorage` 2단계 키링 + MCP 토큰 래핑 DEK + 선택형 종단간 암호화 동기화), ③ `PLATFORM_FUSES.runAsNode=false`를 유지한 독립 Node.js v24 LTS 런타임 동봉 패키징, ④ 0단계 핵심 가설 선검증(9~12명 · 5조건 라틴 방진 · 5차원 정합 합성 반바넘 · 6대 관문) 자동화 하네스

---

## 1. 목적, 범위 경계, 성공 기준

1차 구현(`0e7ef6e0e`)으로 솔리오 PC 한 대에서 모티프 코어, 로컬 stdio MCP, 4대 AI 원클릭 연결, 「내 모티프」 UI를 완결했다. 2단계에서는 1차 설계서 1절에서 유보한 4대 과제를 모두 구현해 **다기기 서버 정본 동기화, 기기 암호화 잠금, Node.js 미설치 PC 지원, 0단계 실증 평가 준비**를 끝낸다.

**범위 경계:**
- **회사 서버 DB 스키마 불변:** 기존 `documents(kind, id, body)` 표만 사용한다(`kind = 'solioMotifSync' | 'solioMotifMcpTokens' | 'solioMotifMcpTokenIndex' | 'solioMotifMcpOAuthCodes' | 'solioMotifMcpLimits'`). 새 SQLite 표·색인을 만들지 않으므로 운영 배포 교체 시 `held-schema-changed` 위험이 0이다.
- **DB 백업 복원 뒤 삭제 재적용(GA5):** SQLite 외부의 덧붙이기 전용 삭제 저널(`<store.directory>/motif-wipe-journal.jsonl`)을 병행 유지하고 서비스 기동·조회 시 재적용해, 삭제 전 DB 백업으로 복원하더라도 파기된 기억과 폐기된 원격 토큰이 되살아나지 않게 막는다.
- **회사 서버 Dockerfile 무변경:** 서버 모듈 `docs/마케팅/온라인마케팅지도/engagement/company/solio-motif-sync.mjs`는 외부 패키지를 import하지 않는 자립 ESM으로 작성해 기존 `COPY ["docs/마케팅/온라인마케팅지도/engagement/company/*.mjs", ...]` 규칙만으로 이미지 1층 증분 배포가 가능하다. 대신 전용 동치 회귀 시험(`solio-motif-sync.test.mjs`)에서 `packages/motif/src/gate.mjs`와 서버 게이트의 판정 일치를 100% 대조한다(CA16).
- **Git 저장소 대용량 이진 파일 금지:** 독립 Node.js v24.23.0 LTS 실행 파일(`node.exe` / `node`)은 Git에 커밋하지 않고 빌드·패키징 시 공식 `SHASUMS256.txt` 해시 검증을 거쳐 동봉하며, 런타임 검증 해시 자체는 서명된 `app.asar` 내부 모듈(`desktop/src/motif-node-pins.cjs`)에 고정한다(CA15 · CA20).
- **실제 타인 0단계 설문 응답 수집:** 사람 9~12명 모집·진행은 유호님 및 운영 일정 영역이며, 이번 단계는 5조건 라틴 방진 배정표 생성, 5차원 정합 합성 반바넘 대조 패킷 생성, 6대 통과 기준 자동 채점기(`packages/motif/src/eval-phase0.mjs`, `tools/모티프선검증.mjs`)를 완비해 **합성 12명 드라이런**까지 검증한다(CA14 · GA18~GA20).

**성공 기준:**
1. 회사 서버(`workspace.synk.im`)에 `/api/native/solio/motif/sync`, `/wipe`, `/mcp-token`, `/mcp`, OAuth 2.0 메타데이터·인가·토큰 경로가 안전하게 등록·검증되고, `solio-motif-sync.test.mjs` 단위·통합·게이트 동치 시험과 회사 서버 경량 배포까지 통과한다.
2. 다기기·오프라인 동기화 시나리오에서 ① `requestWipe`(30초 유예)는 서버로 전파하지 않고 `finalizeWipe` 시에만 원격 파기(CA1 · GA1), ② `wipeId`(UUID) + `wipeEpoch` 이중 판정으로 오프라인 기기의 삭제 기억 부활 0건(CA2), ③ 개인 칸 개별 삭제·통째 삭제 시 회사 칸 연동 사본 연쇄 톰스톤 삭제 및 원격 MCP 즉시 차단(CA5 · GA4), ④ `confirmSeq` + `cardCheckpointId` 동시 경합 차단(CA18 · GA14), ⑤ 서버 측 등급 기준 T1 `sensitive_raw` 동기화·원격 검역소 전면 차단(CA10 · GA6 · GA7), ⑥ 퇴사/회사 멤버십 회수 시 회사 칸 접근 즉시 차단(GA9)이 모두 시험으로 통과한다.
3. 로컬 `<userData>/motif/`의 `ledger.jsonl`, `state.json`, `packets.json`이 1차 평문에서 부팅·첫 조회 시 즉시 `SYNK-MOTIF-ENC-1`(AES-256-GCM, `kid` 기반 AAD 바인딩으로 `cancelWipe` 정상 복귀 보장 — CA3 · GA2 · GA12)로 암호화 업그레이드되고, 2단계 키링(`dek.enc` `{ current, previous }`)으로 크래시 안전 키 재발급과 크립토 슈레딩을 보장한다(CA9 · GA3). 로컬 외부 MCP 미연결 시 `safeStorage` 단독 잠금이며, 연결 시 해당 칸 DEK만 호스트 토큰으로 래핑해 권한 경계를 UI에 정직 안내한다(CA8 · GA11).
4. `desktop/tools/package.cjs`, `freeze-platform-release.cjs`, `build-platform-release.cjs` 모두 `PLATFORM_FUSES = { runAsNode: false, enableNodeOptionsEnvironmentVariable: false }` 불변식을 유지하면서 `motif-core`와 `solio-motif-crypto.cjs`를 `asarUnpack`하고, 릴리스 모드에서는 서명된 `app.asar` 내부 핀 해시와 일치하는 동봉 Node.js v24.23.0 LTS 런타임을 필수 검증·우선 실행한다(CA15 · CA20 · GA17).
5. `packages/motif/src/eval-phase0.mjs`와 `tools/모티프선검증.mjs`가 5조건 라틴 방진, 5차원 정합 합성 반바넘 대조 패킷, 외부 코호트·과거 1개월 실제 과업·6대 관문 자동 채점을 결측 fail-closed로 통과한다(CA14 · GA18~GA20).
6. 솔리오 「내 모티프」 UI에 서버 동기화, 암호화 잠금, 종단간 암호화, 웹 원격 MCP(OAuth Client ID/Secret + 목적지별 민감 동의), 실행 환경 표시가 순흑 옵시디언 미니멀 톤과 네온 확정 문구표 그대로 반영되고, 실제 Electron 1440×900 / 390×844 QA와 3사 교차 검수를 통과한다.

---

## 2. Pillar 1 — 서버 정본 동기화와 원격 HTTPS MCP (`solio-motif-sync.mjs` + `sync.mjs` + `solio-motif-sync-client.cjs`)

### 2-1. 회사 서버 API 계약 (`docs/마케팅/온라인마케팅지도/engagement/company/solio-motif-sync.mjs`)

**공통 인증·보안·멤버십 계약:**
- `/api/native/solio/motif/{sync,wipe,mcp-token}`: 기존 `createNativeBearerIdentity`로 SYNK ID Bearer 토큰 검증 → `synk_user_id` 획득(쿠키 미사용, 세션 미생성, 본문의 `subjectId` 지정 무시/거부, `stopping()` 시 `503 TEMPORARY_UNAVAILABLE`, IP당 분당 60회 제한).
- **회사 칸 멤버십 강제(GA9):** `compartmentId === 'company'` 요청은 모든 경로(`/sync`, `/wipe`, `/mcp-token`, `/mcp`, `/oauth/token`)에서 `hasCompanyAccess(subjectId)`(운영 `server.mjs`에서 `synkIdentity.hasActiveCompanyAccount(subjectId)` 연결)가 `true`일 때만 허용한다. 퇴사 등으로 `false`가 되면 즉시 `403 COMPANY_ACCESS_REVOKED`를 반환하고 해당 사용자의 회사 칸 원격 MCP 토큰을 전부 폐기한다.
- **서버 측 시험 등급 강제(CA10 · GA6):** 서버는 클라이언트가 보낸 `bundle.meta.trial_tier`를 신뢰하지 않고, 서버 환경/주입 설정 `serverTrialTier` (`options.trialTier ?? process.env.SYNK_MOTIF_TRIAL_TIER ?? 'T1'`, 기본 `'T1'`)만으로 T1/T2 민감 원사실 저장 허용 여부를 판정한다.

**저장 키 설계 (기존 SQLite `documents` 표 재사용 · O(1) 조회 — CA7):**
- `kind = 'solioMotifSync'`, `id = hmacSha256(store.key, 'solio-motif-sync\0' + subjectId.toLowerCase() + '\0' + compartmentId)`
- `kind = 'solioMotifMcpTokens'`, `id = hmacSha256(store.key, 'solio-motif-mcp-token\0' + rawSecretOrToken)` (O(1) PK 조회)
- `kind = 'solioMotifMcpTokenIndex'`, `id = hmacSha256(store.key, 'solio-motif-mcp-index\0' + subjectId.toLowerCase() + '\0' + compartmentId)` — `{ items: [{ tokenId, tokenHash, clientId, label, wipeEpoch, createdAt, lastUsedAt }] }` (최대 5건; `list`, `revoke`, `revokeAll`, `wipe`, `client_sealed` 전환, 회사 멤버십 회수 시 O(1) 일괄 폐기 보장!)
- `kind = 'solioMotifMcpOAuthCodes'`, `id = hmacSha256(store.key, 'solio-motif-oauth-code\0' + code)` — 1회용 PKCE 인가 코드(유효 5분)
- `kind = 'solioMotifMcpLimits'`, `id = hmacSha256(store.key, 'solio-motif-mcp-limit\0' + subjectId.toLowerCase() + '\0' + compartmentId)`
- **백업 복원 내성 삭제 저널(GA5):** `<store.directory>/motif-wipe-journal.jsonl`에 확정 파기마다 `{ v: 1, keyId, compartmentId, wipeId, wipeEpoch, wipedAt, cascadeCompany }` 한 줄을 `fs.appendFileSync` + `fsync`로 기록한다(`subjectId` 평문 미기록, `keyId`는 HMAC). `createSolioMotifSync` 기동 시와 `readRow` 직전에 저널을 대조해 복원된 SQLite 행이 저널의 파기보다 옛 상태면 즉시 톰스톤으로 재파기하고 복원된 원격 토큰도 즉시 물리 삭제한다.

#### ① `GET /api/native/solio/motif/sync?compartment=personal|company`
- 쿼리 파라미터는 `compartment` 하나만 허용(`personal` 또는 `company`).
- 응답 `200 OK`:
  ```json
  {
    "version": 1,
    "compartmentId": "personal",
    "revision": 3,
    "status": "active",
    "wipeEpoch": 1,
    "lastWipeId": null,
    "confirmSeq": 2,
    "cardCheckpointId": "cp-abc",
    "memoryVersion": 9,
    "mode": "server_encrypted",
    "serverTrialTier": "T1",
    "updatedAt": "2026-12-07T09:00:00.000Z",
    "wipedAt": null,
    "personalCascadeWipeIds": [],
    "bundle": { "meta": {}, "events": [], "packets": {} },
    "clientCiphertext": null,
    "remoteQuarantine": []
  }
  ```

#### ② `POST /api/native/solio/motif/sync`
- 본문 상한 `2 MiB`(`maxBytes: 2_097_152`), `Content-Type: application/json` 필수.
- 허용 필드 화이트리스트: `compartmentId`, `expectedRevision`, `wipeEpoch`, `basedOnWipeId` (nullable string), `confirmSeq`, `cardCheckpointId` (nullable string), `memoryVersion`, `mode` (`'server_encrypted' | 'client_sealed'`), `explicitModeChange` (optional `'enable_e2e' | 'disable_e2e'`), `bundle` (optional), `clientCiphertext` (optional), `ackedRemoteQuarantineIds` (optional string array ≤ 100), `cascadeDeleteSourceEventIds` (optional string array ≤ 200, `personal` 칸에서만 허용 — GA4!).
- `store.transaction` 내부 원자 검증:
  1. **이중 파기 에포크/ID 검증(CA2):**
     - `row.wipeEpoch > input.wipeEpoch` → `409 WIPE_EPOCH_STALE` + `{ current }`.
     - `row.status === 'wiped'`이면 반드시 `input.wipeEpoch >= row.wipeEpoch` AND `input.basedOnWipeId === row.lastWipeId` AND (`server_encrypted` 시 `bundle.events` 중 `row.wipedAt` 이전 타임스탬프의 사전 파기 사건이 0건)이어야만 새 파기 후 원장으로 활성화 허용! 불일치 시 `409 WIPE_EPOCH_STALE` + `{ current }`로 오프라인 구판 부활을 100% 차단!
     - `row.status === 'active'`이고 `row.lastWipeId`가 있으면 `input.basedOnWipeId === row.lastWipeId` 일치 필수.
  2. `input.expectedRevision !== row.revision` → `409 SYNC_CONFLICT` + `{ current }`.
  3. **분리 CAS 경합 검증(CA18 · GA14):**
     - `row.status === 'active' && row.wipeEpoch === input.wipeEpoch`:
       - `input.confirmSeq < row.confirmSeq` → `409 CONFIRM_SEQ_STALE` + `{ current }`.
       - `input.confirmSeq === row.confirmSeq && row.cardCheckpointId && input.cardCheckpointId && input.cardCheckpointId !== row.cardCheckpointId` → `409 CONFIRM_SEQ_CONFLICT` + `{ current }`.
  4. **모드 전환 보호(CA12 · GA10):**
     - `row.status === 'active' && row.mode === 'client_sealed' && input.mode === 'server_encrypted'`이면 반드시 `input.explicitModeChange === 'disable_e2e'`가 명시되어야 허용; 아니면 `409 E2E_MODE_LOCKED` + `{ current }`로 다른 PC가 E2E를 조용히 해제하는 것을 차단!
     - `input.mode === 'client_sealed'` 진입 시 해당 `(subjectId, compartmentId)`의 모든 원격 MCP 토큰을 `solioMotifMcpTokenIndex`로 즉시 물리 폐기.
  5. **`mode === 'server_encrypted'` 검증:**
     - `bundle` 객체 필수(`meta`, `events` 배열 ≤ 5,000건, `packets` 객체).
     - **서버 기준 T1 민감 원사실 관문(CA10 · GA6):** `serverTrialTier !== 'T2'`이고 `bundle.events` 중 `sensitivity_tag === 'sensitive_raw'`이면서 `payload != null`인 사건이 1건이라도 있으면 `400 SENSITIVE_RAW_BLOCKED_T1`로 거부!
     - **회사 칸 패킷 격리:** `compartmentId === 'company'`일 때 `bundle.packets`에 `routine_life` 또는 `relation_philosophy`가 있으면 `400 COMPARTMENT_FORBIDDEN`.
  6. **`mode === 'client_sealed'` 검증:**
     - `clientCiphertext` 문자열 필수(최대 1.8 MiB, 유효 JSON `schema === 'SYNK-MOTIF-E2E-1'` 검증), `bundle`은 반드시 `null` 또는 생략.
  7. **개인 → 회사 개별 삭제 연쇄 전파(GA4):**
     - `compartmentId === 'personal'`이고 `cascadeDeleteSourceEventIds`가 비어 있지 않으면, 같은 트랜잭션 안에서 사용자의 `company` 문서를 읽어:
       - `status === 'active' && mode === 'server_encrypted'`이면 `source_personal_event_id ∈ cascadeDeleteSourceEventIds`인 사건을 물리 제거하고 해당 `event.id`를 `company.meta.tombstones`에 추가하며 `company.packets`에서 그 `event_id`를 참조하는 줄을 즉시 필터 제거 + `company.revision + 1`, `company.memoryVersion + 1`로 저장!
  8. `ackedRemoteQuarantineIds`에 포함된 원격 검역소 제안 ID만 제거하고, `store.encrypt({ bundle, clientCiphertext })`로 저장, `revision = row.revision + 1` 반환.

#### ③ `POST /api/native/solio/motif/wipe` (오직 `finalizeWipe` 시에만 호출 — CA1 · GA1!)
- 허용 필드: `compartmentId`, `expectedRevision`, `targetWipeEpoch`, `wipeId` (UUID), `cascadeCompanyFromPersonal` (boolean, `personal` 전용).
- `store.transaction` 내부 원자 처리:
  1. 이미 `row.status === 'wiped' && row.lastWipeId === input.wipeId && row.wipeEpoch === input.targetWipeEpoch`이면 멱등 성공 반환.
  2. `input.targetWipeEpoch <= row.wipeEpoch` → `409 WIPE_EPOCH_STALE` + `{ current }`.
  3. `input.expectedRevision !== row.revision` → `409 SYNC_CONFLICT` + `{ current }`.
  4. 본문 없는 톰스톤 저장: `{ version: 1, compartmentId, revision: row.revision + 1, status: 'wiped', wipeEpoch: targetWipeEpoch, lastWipeId: wipeId, confirmSeq: 0, cardCheckpointId: null, memoryVersion: 0, mode: row.mode || 'server_encrypted', updatedAt: at, wipedAt: at }` (`ciphertext`·`remoteQuarantine` 완전 제거, SQLite `secure_delete=ON`).
  5. `solioMotifMcpTokenIndex`를 통해 해당 `(subjectId, compartmentId)`의 모든 원격 MCP 토큰·OAuth 코드·레이트 리밋 레코드를 즉시 물리 삭제.
  6. **개인 → 회사 연쇄 파기 + 톰스톤 + 단조 ID 목록(CA5 · GA4):**
     - `compartmentId === 'personal' && cascadeCompanyFromPersonal === true`이면 같은 트랜잭션 안에서 사용자의 `company` 문서를 읽어 `personalCascadeWipeIds` 단조 집합에 `wipeId`를 추가한다(절대 단일 클라이언트가 지우지 않음!).
     - `company.status === 'active' && company.mode === 'server_encrypted'`이면 `source_personal_event_id`가 있는 사건을 물리 제거 + 해당 `event.id` 전부를 `company.meta.tombstones`에 추가 + `company.packets`의 해당 `event_id` 줄을 즉시 제거 + `company.revision + 1`, `company.memoryVersion + 1` 저장!
  7. 트랜잭션 커밋 직후 외부 삭제 저널(`motif-wipe-journal.jsonl`)에 불변 레코드 기록(GA5).

#### ④ `POST /api/native/solio/motif/mcp-token` (Native Bearer 인증)
- 허용 필드: `action` (`'list' | 'issue' | 'revoke'`), `compartmentId`, `label` (`'gemini_web' | 'claude_web' | 'mobile_web' | 'custom'`), `tokenId` (선택), `all` (선택).
- `issue`:
  - 대상 칸이 `status === 'active'`이고 `mode === 'server_encrypted'`이며 `pending_wipe`/`access_quarantined`/`storage_frozen_under_14`가 거짓일 때만 발급(`client_sealed` → `409 E2E_SEALED_LOCAL_ONLY`, 빈/삭제 칸 → `409 SYNC_REQUIRED`).
  - 사용자·칸당 최대 5개 상한(`solioMotifMcpTokenIndex` 기준).
  - **목적지별 동의 키 생성(CA4 · GA8):** `destinationKey = label === 'custom' ? 'remote_mcp:custom:' + tokenId : 'remote_mcp:' + label`.
  - **OAuth 2.0 + 직접 Bearer 겸용 자격 발급(CA6 · GA16):** `clientId = 'smfc_' + randomHex(12)`, `clientSecret = 'smfs_' + randomBase64Url(32)`(직접 Bearer로도 호환 가능하고, Gemini 웹 / Claude 웹 Custom MCP의 `OAuth Client ID / Client Secret` 입력란에 그대로 붙여 넣을 수 있음!). 서버에는 `hmac(store.key, clientSecret)`만 저장하고 원문 `clientSecret`은 1회만 반환.

#### ⑤ 원격 HTTPS MCP + OAuth 2.0 (`/.well-known/*`, `/api/native/solio/motif/oauth/token`, `/api/native/solio/motif/mcp` — CA6 · CA19 · GA7 · GA8 · GA16)
- **OAuth 2.0 디스커버리 & 토큰 교환 (Gemini 웹 · Claude 웹 공식 커넥터 표준):**
  - `GET /.well-known/oauth-protected-resource/api/native/solio/motif/mcp` → RFC 9728 Protected Resource Metadata(`resource`, `authorization_servers`, `bearer_methods_supported: ['header']`).
  - `GET /api/native/solio/motif/oauth/.well-known/oauth-authorization-server` → RFC 8414 Authorization Server Metadata(`issuer`, `token_endpoint`, `grant_types_supported: ['client_credentials']`, `token_endpoint_auth_methods_supported: ['client_secret_basic', 'client_secret_post']`).
  - `POST /api/native/solio/motif/oauth/token`: `stopping()` 503 가드, IP당 분당 30회 제한, `maxBytes: 8_192`, `application/x-www-form-urlencoded` 또는 `application/json`의 `grant_type=client_credentials` + `client_id` + `client_secret`(Basic 헤더 또는 본문)을 검증해 서명된 1시간 유효 단기 액세스 토큰(`smf_at_...`, 토큰 해시와 `tokenId`·`wipeEpoch` 바인딩) 발급(`Cache-Control: no-store`).
- **`POST /api/native/solio/motif/mcp` 보안 경계(CA19):**
  - `stopping()` 503 가드, IP당 분당 120회 · 토큰당 분당 60회 제한, `maxBytes: 65_536`, `Content-Type: application/json` 필수.
  - `Authorization: Bearer <smf_at_... 또는 smf_...>` 검증 실패 시 HTTP `401` + `WWW-Authenticate: Bearer resource_metadata="https://workspace.synk.im/.well-known/oauth-protected-resource/api/native/solio/motif/mcp"` 반환.
  - 실행 전 재검증: 미폐기 토큰 + `row.status === 'active'` + `row.mode === 'server_encrypted'` + `row.wipeEpoch === token.wipeEpoch` + (회사 칸이면 `hasCompanyAccess(subjectId) === true`) + `!meta.pending_wipe` + `!meta.access_quarantined` + `!meta.storage_frozen_under_14`.
  - **`get_motif_brief({ intent_enum, task_summary })`:**
    - `packages/motif/src/gate.mjs`와 100% 동치 검증된 3분류 고위험 게이트(`blocked_high_risk` / `caution_mode` / `pass`, `task_summary` 미저장).
    - 회사 칸은 `work_biz | writing_shortform | study`만 허용.
    - `relation_philosophy`는 개인 칸 + `age_status === 'adult'` + `sensitive_derived_consent === true` + **`destination_sensitive_consents[token.destinationKey]?.consented === true`**(목적지별 개별 동의! — CA4 · GA8)일 때만 허용.
    - 반환 직전 `bundle.packets[intent_enum].items`에서 `meta.tombstones`에 포함된 `event_id`와 `caution_mode` 시 실행압박/고강도 줄을 다시 한 번 필터링(GA4).
  - **`propose_memory_update({ slot_key, claim, evidence })`:**
    - 닫힌 `slot_key` + 길이/인젝션 검사 + **T1 민감 원사실 차단 게이트(`serverTrialTier !== 'T2'`일 때 `claim`·`evidence`에 `sensitive_raw` 건강·질병·민감 원사실 패턴이 감지되면 `SENSITIVE_RAW_BLOCKED_T1`로 즉시 거부 — GA7!)** + 30분 3건 / KST 일일 10건 레이트 리밋 → `remoteQuarantine` 격리 저장(자동 승격 금지).
  - **`record_motif_outcome({ proposal_id, adopted, edit_count })`:** `proposal_id` 기준 멱등 보조 로그만 기록.

### 2-2. 순수 동기화·병합·압축 엔진 (`packages/motif/src/sync.mjs`)
- **`compactLedgerEvents(events, meta, { maxEvents = 4000, keepRecent = 300 })` (CA13 · GA15):**
  - 원장 사건이 `maxEvents`를 넘기 전에 오래된 중복·대체 사건을 접어 단일 `compacted_checkpoint` 앵커로 안전 압축한다(모든 활성 선언·오버레이·잠금·톰스톤·체크포인트·`source_event_ids`·최근 300건 보존, `foldLedger` 결과 100% 동치 검증!).
- **`prepareSyncPayload({ state, events, meta, packets, effectiveTrialTier })` (CA10 · CA11):**
  - `effectiveTrialTier !== 'T2'`이면 `sensitivity_tag === 'sensitive_raw'` 사건은 `payload: null, payload_stripped_t1: true`로 스트립(E2E `client_sealed` 암호화 전에도 동일 적용!).
  - `compartment_id === 'company'`이면 개인 전용 패킷(`routine_life`, `relation_philosophy`) 키를 제거.
- **`mergeMotifCompartments({ local, remote, now })` (CA2 · CA5 · CA11 · CA18 · GA13 · GA14):**
  1. `remote.status === 'wiped'`이고 `local.last_wipe_id !== remote.lastWipeId`이면(같은 `wipeEpoch`여도!) → `{ action: 'apply_remote_wipe', targetWipeEpoch: remote.wipeEpoch, wipeId: remote.lastWipeId }` (CA2!).
  2. `remote.wipeEpoch > local.wipeEpoch` → `{ action: 'apply_remote_wipe', targetWipeEpoch: remote.wipeEpoch, wipeId: remote.lastWipeId }`.
  3. `local.status === 'wiped' && local.wipeEpoch > remote.wipeEpoch` → `{ action: 'push_local_wipe', targetWipeEpoch: local.wipeEpoch, wipeId: local.last_wipe_id }`.
  4. 같은 `wipeEpoch` 병합:
     - 톰스톤 합집합(`union(local.tombstones, remote.tombstones)`) — 삭제가 항상 이김.
     - `personalCascadeWipeIds` 합집합 — 새 `personalCascadeWipeId`가 있으면 로컬 `company` 칸의 `source_personal_event_id` 사건을 전부 톰스톤·물리 삭제(CA5!).
     - 사건 ID 중복 제거 시 **비톰스톤 사건은 `payload_stripped_t1: true`보다 본문이 있는 로컬 사건을 우선 보존**(CA11!).
     - **`confirm_seq` · 체크포인트 충돌 해소(CA18 · GA14):** 원격이 이미 더 높은 `confirm_seq`(또는 같은 `confirm_seq`에서 다른 `card_checkpoint_id`)를 확정했으면 **원격 확인/전환 분기가 이기고**, 로컬에서 오프라인으로만 만들었던 충돌 확인·되돌리기 사건(`weekly_card_confirmed`, `weekly_card_rolled_back`, `category_selected`, `category_switch_cancelled`)은 제외(dropped)하고 `conflicted_cas_dropped: true`를 반환해 구판 카드 오복원을 100% 차단!
     - **연령 상태 단조 병합(GA13):** 우선순위 **`minor_under_14 > minor_14_18 > adult > unknown`**! (검증된 `adult`가 다른 기기의 미확인 `unknown`에 의해 되돌려지지 않고, 미성년 단서만 `adult`를 덮어씀!)
     - 안전 플래그 단조 강화(`storage_frozen_under_14: a || b`, `access_quarantined: a || b`).

### 2-3. 데스크톱 동기화 클라이언트 (`desktop/src/solio-motif-sync-client.cjs`)
- `solio-feedback.cjs`와 동일한 보안 통신 계약(`redirect: 'error'`, `credentials: 'omit'`, `AbortSignal.timeout(15_000)`, `readLimited` 4 MiB, `getAccessToken()` 앞뒤 `{ id, generation }` 일치 대조).
- **완전 오류 매핑(CA17):** `LOGIN`, `ACCOUNT_CHANGED`, `COMPANY_ACCESS_REVOKED`, `WIPE_EPOCH_STALE`, `SYNC_CONFLICT`, `CONFIRM_SEQ_STALE`, `CONFIRM_SEQ_CONFLICT`, `E2E_SEALED_LOCAL_ONLY`, `E2E_MODE_LOCKED`, `E2E_PASSPHRASE_REQUIRED`, `SYNC_REQUIRED`, `SENSITIVE_RAW_BLOCKED_T1`, `COMPARTMENT_FORBIDDEN`, `PAYLOAD_TOO_LARGE`, `SECURE_STORAGE_UNAVAILABLE`, `NETWORK`.
- **실행 규칙(CA1 · CA12 · GA1 · GA10):**
  - `requestWipe`(30초 유예) 시에는 원격 wipe를 보내지 않고 로컬 동기화만 일시 중지한다. 오직 **`finalizeWipe`** 완료 시에만 `/api/native/solio/motif/wipe`를 전송한다!
  - 원격이 `mode === 'client_sealed'`인데 이 PC에 E2E 복구 키가 없으면 자동 병합·푸시를 즉시 중단하고 `E2E_PASSPHRASE_REQUIRED` 상태를 표시해 복구 암호 입력을 요청한다(절대 `server_encrypted`로 덮어쓰지 않음!).
  - 개인 칸 `apply_remote_wipe` 적용 시 로컬 `company` 칸의 `source_personal_event_id` 연동 사본도 `personal → company` 잠금 순서로 즉시 연쇄 톰스톤·물리 삭제한다(CA5).

---

## 3. Pillar 2 — 로컬 저장소 AES-256-GCM 암호화 잠금과 2단계 키링 (`desktop/src/solio-motif-crypto.cjs`)

1. **칸별 256비트 DEK + 크래시 안전 2단계 키링 (`dek.enc` — CA9 · GA3):**
   - `personal` 칸과 `company` 칸이 서로 다른 DEK를 사용한다.
   - `<cDir>/dek.enc`는 Electron `safeStorage`(Windows DPAPI / macOS Keychain / Linux secret backend, `auth-store.cjs`와 동일 기준; 테스트 시 `keyProtector` 주입)로 `{ v: 2, current: { kid, dek }, previous: { kid, dek } | null }` 구조를 봉인한다.
   - **키 재발급(`rotateEncryptionKey`) 3단계 원자 절차:**
     1. `.motif.lock` 아래 새 키 `newKey`를 생성해 `dek.enc`를 `{ current: newKey, previous: oldKey }`로 먼저 원자 저장(이 시점 이후 어디서 크래시가 나도 양쪽 키가 모두 디스크에 살아 있어 복호화 가능!).
     2. `ledger.jsonl`, `state.json`, `packets.json`을 `newKey.kid`로 재암호화해 원자 교체.
     3. 세 파일 교체가 모두 끝난 뒤 `dek.enc`를 `{ current: newKey, previous: null }`로 원자 저장해 `oldKey`를 크립토 슈레딩하고, 기존 MCP 토큰을 일괄 폐기(`재연결 필요` 표시).
2. **`kid` 바인딩 봉투 (`SYNK-MOTIF-ENC-1` — CA3 · GA2):**
   - 대상 파일: `ledger.jsonl`, `state.json`, `packets.json`.
   - **`AAD = "${subjectHash}:${compartmentId}:${fileKind}:${kid}"`** (`wipe_epoch` 대신 불변 키 ID `kid`에 바인딩!).
   - `requestWipe` → `cancelWipe`에서는 같은 `DEK`/`kid`를 유지하므로 기존 암호화 원장 복호화가 100% 정상 재개되며, `finalizeWipe`에서는 `dek.enc` 파기 + 새 `DEK`/`kid` 발급으로 이전 암호문 재사용을 수학적으로 차단한다.
3. **1차 평문 즉시 자동 승격 및 레거시 토큰 재연결 전환(GA12 · 카본 A7):**
   - `safeStorage`(또는 `keyProtector`)가 가용할 때 `snapshot()` / `accountChanged()` / 초기 로드 시 평문 1차 파일(`ledger.jsonl`, `state.json`, `packets.json`)이 감지되면 다음 저장을 기다리지 않고 즉시 `.motif.lock` 아래 `SYNK-MOTIF-ENC-1`로 원자 암호화 승격한다.
   - 이때 `tokens.json`에 `wrapped_dek`가 없는 1차 레거시 미폐기 토큰이 남아 있으면 즉시 `revoked_at`과 `revoke_reason: 'ENCRYPTION_UPGRADE_REBIND'`를 기록해 UI가 `재연결 필요`로 정직 표시하게 하고, `solio-motif-mcp-server.cjs`도 `wrapped_dek` 없는 토큰으로 암호화 파일 접근 시 크래시 대신 `ENCRYPTION_UPGRADE_REBIND_REQUIRED` 오류를 반환한다.
4. **외부 stdio MCP `HKDF(rawToken)` 래핑 DEK와 정직한 위협 모델(CA8 · GA11):**
   - 외부 AI 호스트 연결 시 `kek = hkdfSync('sha256', rawToken, tokenId, 'synk-motif-mcp-dek-wrap-v1', 32)`로 해당 칸 `DEK`만 래핑(`AAD = "${tokenId}:${subjectHash}:${compartmentId}:${kid}"`)해 `tokens.json`에 저장한다.
   - **정직한 보안 경계:** `<userData>/motif/` 내부에는 기억 평문과 원시 DEK가 0바이트이나, 로컬 MCP를 연결하면 호스트 설정 파일(`~/.claude.json` 등)의 `SYNK_MOTIF_TOKEN`이 해당 칸 DEK의 복호화 열쇠 역할을 겸한다. 로컬 MCP 연결이 0곳이면 OS `safeStorage` 단독 잠금이며, 1곳 이상 연결되면 UI에 `기기 암호화 잠금 (연결된 로컬 AI에 복호화 열쇠 위임)`으로 정직 안내하고 모든 연결 해제 시 `wrapped_dek`를 즉시 제거해 단독 잠금으로 복귀한다.
5. **선택형 종단간 암호화 동기화 (`client_sealed`, `SYNK-MOTIF-E2E-1`):**
   - 12자 이상 복구 암호 → 비동기 `crypto.scrypt(N=16384, r=8, p=1, keylen=32)`로 `syncKey` 유도 + 로컬 `e2e-sync.key.enc`(`safeStorage`) 보관.
   - 봉인 전에도 T1 `sensitive_raw` 스트립을 선적용하며(CA10), `AAD = "${subjectHash}:${compartmentId}:e2e:${wipeEpoch}"`로 암호화해 `clientCiphertext`만 업로드한다.

---

## 4. Pillar 3 — 독립 Node.js v24.23.0 LTS 런타임 동봉 (`desktop/src/motif-node-pins.cjs` + `desktop/tools/motif-node-runtime.cjs` + 패키징 + 바인더)

1. **서명된 `app.asar` 내부 체크섬 핀(`desktop/src/motif-node-pins.cjs` — CA15 · CA20):**
   - 공식 Node.js active LTS **`v24.23.0`**(회사 서버 Node 24와 주 버전 일치) 공식 `SHASUMS256.txt` 고정:
     - `win32-x64`: `node-v24.23.0-win-x64.zip` (`7f8cb5585b380e593928948c25f94dedea987f5f5a8d51fbbf3b2a1511cc8772`)
     - `darwin-arm64`: `node-v24.23.0-darwin-arm64.tar.gz` (`fceeebf57c1f4f18aa6aa92114e60e3a55fa8a31210fffac52a2886b24a957c6`)
     - `darwin-x64`: `node-v24.23.0-darwin-x64.tar.gz` (`fea7684ed898b204119a840a8283e7062eb61c5a185c1965996d2ebfc36ef666`)
   - 패키징 시 추출된 단일 바이너리의 SHA-256을 `desktop/tools/motif-node-runtime.cjs`가 `synk-install.json`(또는 `app.asar` 내부 `runtime.json`의 `motifNodeSha256`)에 기록해 `verifyBundledNodeDir`가 **언팩된 `resources/motif-node/` 바깥의 서명된 아카이브 해시**와 대조하도록 강제한다(같은 폴더 JSON 위변조 방어 — CA15!).
2. **패키징 도구 통합(`package.cjs`, `freeze-platform-release.cjs`, `build-platform-release.cjs` — GA17):**
   - `PLATFORM_FUSES = { runAsNode: false, enableNodeOptionsEnvironmentVariable: false }` 100% 유지!
   - `package.cjs` · `build-platform-release.cjs`: `asarUnpack: ['src/solio-motif-mcp-server.cjs', 'src/solio-motif-lock.cjs', 'src/solio-motif-crypto.cjs', 'src/motif-node-pins.cjs', 'src/motif-core/**']`.
   - `freeze-platform-release.cjs`: `path.resolve(source, '..', 'packages', 'motif', 'src')`가 존재할 때만 `stage/src/motif-core`로 복사(기존 합성 픽스처 시험 100% 호환).
   - **릴리스 모드 동봉 누락 fail-closed(GA17):** `package.cjs --mode=release` 및 `build-platform-release.cjs`는 검증된 `motif-node` 디렉터리(`--motif-node-dir` 또는 기본 `.stage/motif-node/<platform>-<arch>`)가 없으면 `--allow-missing-motif-node=true`를 명시하지 않는 한 오류로 멈춰 Node 미동봉 설치판 출시를 방지한다.
3. **바인더 실행기 우선순위 (`solio-motif-binder.cjs`):**
   - `injected` → `bundled` (`resources/motif-node/node(.exe)` · 심볼릭 링크 거부 · `runtime.json` 핀 SHA-256 대조) → `system` (`PATH` 및 표준 설치 경로) → `electron_dev` (비패키징 전용) → `null` (`NODE_MISSING`).

---

## 5. Pillar 4 — 0단계 선검증 자동화 하네스 (`packages/motif/src/eval-phase0.mjs` + `tools/모티프선검증.mjs` — CA14 · GA18~GA20)

정본 0-3절의 모든 실험 요건과 6대 수치 관문을 결측 fail-closed로 검증한다.
- **`createLatinSquareAssignments({ participants, tasksPerParticipant = 10, seed = 20261207 })`:**
  - **5종 정본 조건 전체(`base_ai`, `three_line_intro`, `day1_declared`, `universal_core_only`, `motif_full_packet`)**를 5×5 균형 라틴 방진(참가자당 10과업 = 2블록)으로 배정하고, 각 참가자의 과업 중 최소 50%(5건 이상)에 `source: 'past_month_real', disclosed_after_guide: true` 슬롯과 최소 2건 이상의 `cross_domain_unstyled: true` 슬롯을 강제 배정한다(CA14 · GA18 · GA20).
- **`generateSyntheticControlPacket({ targetPacket, categoryId, occupationGroup, generationCohort, seed })`:**
  - 실제 타인 자료 없이 **5차원 정합(동일 `categoryId` · 동일 `occupationGroup`[직군] · 동일 `generationCohort`[세대] · 동일 항목 수 · 목표 패킷 문자/토큰 길이 ±10% 이내)** 합성 반바넘 대조 패킷을 생성·검증한다(GA19).
- **`evaluatePhase0Study(study)` (결측·0건은 무조건 FAIL!):**
  1. **표본·과업 요건(GA20):** 참가자 `9..12`명, 외부 참가자 `>= 50%`(목표군 `solo_founder | beginner | senior` 소속 검증), 대표 3카테고리(`work_chief`, `routine_coach`, `warm_companion`) 각 `>= 3`명, 참가자당 `8..10`과업 중 `past_month_real && disclosed_after_guide` 비율 `>= 50%`, 유효 무지정 교차 과업 참가자당 `>= 2`건 AND 전체 `>= 18`건.
  2. **쌍대 승률:** `motif_full_packet vs three_line_intro` 전체 승률 `>= 0.60` AND 개인 승률 `> 0.50`인 참가자 비율 `>= 0.80`.
  3. **층별 순기여:** `universal_core_only >= three_line_intro` AND `motif_full_packet >= universal_core_only`.
  4. **첫날 선언 패킷:** `day1_declared >= three_line_intro`(표본 0건이면 FAIL!).
  5. **5차원 정합 합성 반바넘 승률:** 대조 패킷의 직군·세대·카테고리·길이(±10%) 정합 확인 통과 AND 본인 선택 승률 `>= 0.70`.
  6. **도메인 오염 0건:** 유효 교차 과업(`>= 18`건, 1길 + 2길)에서 독립 판정자 2인(또는 분류기+검수자) 채점 오염 건수 `=== 0`.
- **`tools/모티프선검증.mjs`:** `--계획표 <파일.json>`(12명 5조건 라틴 방진), `--채점 <파일.json>`, `--합성점검`(합성 12명 합격 + 6종 실패 반례 자동 검증).

---

## 6. 솔리오 UI 2단계 확정 문구표 (네온 직접 작성 — 오푸스 워커 원문 그대로 사용)

화면 문구에는 가운뎃점, 줄표, `Claude Code` 표기를 절대 쓰지 않는다.

| 위치 | 키 | 확정 문구 (원문 고정) |
|---|---|---|
| 탭 3 서버 동기화 제목 | `syncHeading` | `서버 동기화와 암호화` |
| 탭 3 서버 동기화 설명 | `syncNote` | `다른 기기에서도 같은 모티프를 이어 쓰고, 이 기기의 기억을 안전하게 잠급니다.` |
| 서버 동기화 토글 | `syncToggle` | `서버 동기화 켜기` |
| 지금 동기화 단추 | `syncNowBtn` | `지금 동기화` |
| 동기화 상태: 완료 | `syncSynced` | `동기화 완료` |
| 동기화 상태: 진행 중 | `syncSyncing` | `동기화 중` |
| 동기화 상태: 대기 중 | `syncDirty` | `동기화 대기 중` |
| 동기화 상태: 꺼짐 | `syncOff` | `동기화 꺼짐` |
| 동기화 상태: 오류 | `syncError` | `동기화 오류` |
| 암호화 상태: OS 단독 잠금 | `encOsSolo` | `기기 암호화 단독 잠금` |
| 암호화 상태: 로컬 AI 위임 | `encOsDelegated` | `기기 암호화 잠금 (연결된 로컬 AI에 복호화 열쇠 위임)` |
| 암호화 상태: 종단간 | `encE2e` | `종단간 암호화 동기화` |
| 암호화 상태: 기본 보호 | `encBasic` | `로컬 기본 보호` |
| 키 재발급 단추 | `rotateKeyBtn` | `암호화 키 다시 발급` |
| 종단간 암호화 켜기 단추 | `e2eEnableBtn` | `종단간 암호화 켜기` |
| 종단간 암호화 끄기 단추 | `e2eDisableBtn` | `종단간 암호화 끄기` |
| 종단간 암호화 잠금 해제 단추 | `e2eUnlockBtn` | `복구 암호로 잠금 해제` |
| 종단간 암호화 입력 자리글 | `e2ePlaceholder` | `복구 암호 12자 이상을 입력해 주세요` |
| 종단간 암호화 안내 | `e2eNotice` | `종단간 암호화를 켜면 서버에서도 기억 내용을 읽지 못하며, 웹 원격 MCP 연결은 자동으로 꺼집니다.` |
| 원격 MCP 제목 | `remoteMcpHeading` | `웹 AI 원격 MCP 연결` |
| 원격 MCP 설명 | `remoteMcpNote` | `Gemini 웹 커넥터 같은 원격 AI에 아래 주소와 OAuth 클라이언트 정보를 한 번 등록하면 바로 연결됩니다.` |
| 원격 목적지 선택: Gemini 웹 | `remoteDestGemini` | `Gemini 웹` |
| 원격 목적지 선택: Claude 웹 | `remoteDestClaude` | `Claude 웹` |
| 원격 목적지 선택: 모바일 웹 | `remoteDestMobile` | `모바일 웹` |
| 원격 목적지 선택: 직접 연결 | `remoteDestCustom` | `직접 연결` |
| 원격 목적지 민감 동의 토글 | `remoteDestConsent` | `이 원격 AI에 관계와 가치관 전달 허용` |
| 원격 열쇠 발급 단추 | `remoteIssueBtn` | `원격 연결 정보 발급` |
| 원격 주소 복사 단추 | `remoteCopyUrlBtn` | `서버 주소 복사` |
| 원격 클라이언트 ID 복사 단추 | `remoteCopyIdBtn` | `클라이언트 ID 복사` |
| 원격 시크릿 복사 단추 | `remoteCopySecretBtn` | `시크릿 복사` |
| 원격 연결 끄기 단추 | `remoteRevokeBtn` | `원격 연결 끄기` |
| 원격 MCP E2E 차단 안내 | `remoteE2eOff` | `종단간 암호화가 켜져 있어 웹 원격 MCP를 사용할 수 없습니다.` |
| 원격 MCP 동기화 필요 안내 | `remoteNeedSync` | `먼저 서버 동기화를 켜고 한 번 동기화하면 원격 연결 정보를 발급할 수 있습니다.` |
| 실행 환경: 동봉 런타임 | `runtimeBundled` | `실행 환경: 솔리오 내장 Node 런타임 사용 중` |
| 실행 환경: 시스템 Node | `runtimeSystem` | `실행 환경: 이 PC의 Node.js 사용 중` |
| 실행 환경: 개발 Electron | `runtimeDev` | `실행 환경: 개발용 Electron 런타임 사용 중` |
| 실행 환경: 없음 | `runtimeMissing` | `실행 환경: Node.js가 없어 브리프 카드 복사를 안내합니다.` |

---

## 7. 변경 파일 목록과 시험·검수 계획

### 신규 파일
- `docs/오리진/SYNK_모티프_2단계_서버동기화_설계.md`
- `packages/motif/src/sync.mjs`
- `packages/motif/src/eval-phase0.mjs`
- `packages/motif/test/motif-sync-phase0.test.mjs`
- `packages/motif/test/motif-server-gate-parity.test.mjs`
- `tools/모티프선검증.mjs`
- `docs/마케팅/온라인마케팅지도/engagement/company/solio-motif-sync.mjs`
- `docs/마케팅/온라인마케팅지도/engagement/company/solio-motif-sync.test.mjs`
- `desktop/src/solio-motif-crypto.cjs`
- `desktop/src/solio-motif-sync-client.cjs`
- `desktop/src/motif-node-pins.cjs`
- `desktop/tools/motif-node-runtime.cjs`
- `desktop/tests/solio-motif-phase2.test.cjs`

### 수정 파일
- `packages/motif/src/index.mjs`
- `docs/마케팅/온라인마케팅지도/engagement/company/server.mjs` (최소 배선)
- `desktop/src/solio-motif-mcp-server.cjs` (토큰 래핑 DEK 복호화 지원)
- `desktop/src/solio-motif-binder.cjs` (동봉 Node 런타임 우선 해석 + 서명된 핀 SHA-256 검증 + `runtime_status`)
- `desktop/src/solio-motif-desktop.cjs` (2단계 키링 암호화 + 즉시 평문 승격 + 동기화 클라이언트 + E2E + 원격 MCP OAuth 관리)
- `desktop/src/main.cjs` (`safeStorage`, `getAccessToken`, `fetcher`, `resourcesPath`, 2단계 액션 화이트리스트 연결)
- `desktop/src/preload.cjs` (2단계 액션 입력 검증 화이트리스트 추가)
- `desktop/tools/package.cjs` (`solio-motif-crypto.cjs`·`motif-node-pins.cjs` unpack + 동봉 `motif-node` 옵션·릴리스 fail-closed)
- `desktop/tools/freeze-platform-release.cjs` (형제 `packages/motif/src` → `stage/src/motif-core` 동결)
- `desktop/tools/build-platform-release.cjs` (`asarUnpack` + 동봉 `motif-node` 옵션·릴리스 fail-closed, `PLATFORM_FUSES` 유지)
- `desktop/renderer/solio-motif-model.mjs`, `desktop/renderer/solio-motif-view.mjs`, `desktop/renderer/solio-motif.css`
- `desktop/tests/solio-motif-host.test.cjs`, `desktop/tests/solio-motif-view.test.mjs`, `desktop/tests/solio-wiring-hosts.test.cjs`, `desktop/tools/solio-motif-browser-qa.cjs`

### 검수와 배포 계획 (GA21 반영 — 3사 설계 검토 후 구현!)
1. 구현 전 **Claude Fable 5.2 + GPT 6.2 + 카본 3사 설계 검토** 완료 및 41건+ 지적 전량 반영.
2. 원격 오푸스 5.5 워커(`node tools/원격오푸스워커.js --로컬대체`)로 구획별 구현 위임 → 네온 diff·테스트 검증.
3. 전체 단위·통합·게이트 동치(CA16)·크래시 복구 키 회전(CA9)·실프로세스 암호화 MCP·백업 복원 재파기(GA5)·Electron 1440/390 브라우저 QA 실행.
4. 공식 다사 교차 검수(`tools/검수묶음.mjs`, 회사 서버 묶음 별도 준비해 `train.cjs ready` 증명 통과).
5. `origin/master` 커밋·푸시 후 `.tmp/company-release-light/올리기.cjs --실행`으로 `workspace.synk.im` 라이브 배포 및 실기 검증.
