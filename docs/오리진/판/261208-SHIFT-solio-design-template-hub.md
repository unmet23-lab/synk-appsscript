# 솔리오 디자인부 공동 템플릿 카탈로그 및 워크스페이스 관리 기능

- 상태: 보류
- 부서: SHIFT
- 크기: 큼
- 차례: 2
- 만든날: 2026-12-08
- 결과:
- 검수:
- 유호님: 보일 것: docs/설계_솔리오_디자인부_공동템플릿_20261208.md (워크스페이스 관리 기능 및 솔리오 디자인부 공동 템플릿 연동 설계 확정본, 10판)

## 한 문장

유호님이 사흘마다 수집해 SYNK 워크스페이스에 모으는 상위 디자인 참고를 공동 제공·상단 고정·삭제(재수집 차단)·복원으로 직접 관리하고, 솔리오 디자인부(홈페이지 제작 연동 및 브랜딩 시안 부서 부착)가 매번 AI 웹 탐색이나 실시간 크롤링을 돌리지 않고 정제된 공동 디자인 설계도(Blueprint) 카탈로그를 기본 출발점으로 쓰되 고객의 직접 참고 URL 입력은 보조 옵션으로 유지한다.

## 근거

- https://www.framer.com/marketplace/ : Framer 마켓플레이스는 창작자가 반응형·카테고리·태그를 사전 정제한 템플릿을 게시하고 사용자가 이를 독립 복제해 콘텐츠만 입히는 흐름으로 초기 제작 시간과 품질 편차를 크게 줄인다. (2026-12-08 확인)
- https://webflow.com/templates : Webflow 공식 템플릿 큐레이션은 검증된 타이포 위계와 배치 리듬을 즉시 확보해 출시 속도를 높이지만, 경직된 고정 HTML 클래스는 브랜드 맞춤 수정의 제약이 된다. (2026-12-08 확인)
- https://mobbin.com/ : Mobbin은 검증된 실제 UI 사례를 목적·패턴별로 분류하고 컬렉션·북마크로 관리해 반복 탐색 비용을 제거한다. (2026-12-08 확인)
- 내부 정본 근거:
  - 유호님 2026-12-08 확정 지시: 솔리오 디자인부에서 고객이 홈페이지를 만들 때 API로 Claude/GPT에게 직접 시안을 수집시키지 말고 유호님이 수집해 둔 템플릿을 기본 제공하고, 워크스페이스에서 공동 제공·삭제·고정을 관리하며, 고객 직접 URL 입력도 보조로 남긴다.
  - `docs/설계_솔리오_디자인부_공동템플릿_20261208.md` (전체 아키텍처, Blueprint 스키마, 전역 `nextSeq`·`exclusionsSeq`·`recentPurged`·수동 등록 `requestId` 멱등성·단일 `expectedRevision`·단일 8KB `rowSnapshot`, 최악 6KB/300KB 게이트 및 앱 7KB/308KB 순방향 마진, API 계약·RFC 9110 약한 ETag, 회원별 격리 캐시·정밀 인증 철회, 신규 회원 기본값·무조건 정규화 `normalizeList`·유휴 롤백 호환, 확정 문구표, 시험·3단계 검수 계획).
  - `docs/마케팅/온라인마케팅지도/engagement/company/COLLECTED.md` · `docs/디자인/수집자료_워크스페이스_20261201/설계.md` · `tools/수집/디자인참고.js` (현재 `design` 칸 수집과 남의 원문·캡처 비저장 원칙).
  - `desktop/src/office-feature-homepage.cjs` · `desktop/src/office-feature-branding.cjs` (현재 `디자인부` 미연결, 고정 9개 사이트 실시간 크롤링 한계).
- 격차: SHIFT 자산 약점 ①(`docs/오리진/자산/SHIFT.md`, 솔리오 PC 앱이 1인 사장님의 실행 맥락을 쉽게 바꿔 주는 핵심 도구이나 디자인부에 홈페이지·브랜딩 기능이 아직 붙어 있지 않고, 고객마다 외부 사이트를 매번 크롤링해 실패·한도 낭비·슬롭 편차가 발생하며 워크스페이스 수집함과 연결된 공동 템플릿 큐레이션 관리가 없다).

## 참고할 최고 사례

- https://www.framer.com/marketplace/ (2026-12-08 확인): 가져올 것은 게시 전 정제 메타데이터(사이트 성격·분위기 태그·구조 요약)와 검증된 출발점 기반 생성 흐름이다. 가져오지 않을 것은 외부 유료 마켓플레이스 결제와 타사 원본 프로젝트 HTML/코드 통째 복제다.
- https://webflow.com/templates (2026-12-08 확인): 가져올 것은 검증된 레이아웃·타이포 위계를 기본 출발점으로 삼는 큐레이션 방식이다. 가져오지 않을 것은 브랜드 커스터마이징을 막는 경직된 HTML/CSS 클래스 덩어리 강제다(SYNK는 정제 설계도 + 고객 브랜드 키트/사업계획서 합성을 쓴다).
- https://mobbin.com/ (2026-12-08 확인): 가져올 것은 목적별 필터와 큐레이션 고정·제외 관리다. 가져오지 않을 것은 저작권 위험이 있는 타사 스크린샷 이미지 대량 저장 및 고객 재배포다.
- 내부 기준선(`docs/마케팅/온라인마케팅지도/engagement/company/collected.mjs`, `book-store-routes.mjs`, `desktop/src/solio-books.cjs`): 가져올 것은 `documents` 표 재사용(무마이그레이션), `pusher`/`decider` 세션 분리와 `Sec-Fetch-Site: same-origin` 보안 관문, `/api/native/solio/*` PC 앱 Bearer 인증 패턴이다.

## 만들 것

- 상세 설계 정본: `docs/설계_솔리오_디자인부_공동템플릿_20261208.md` (1~12절 전 항목을 구현 기준으로 따른다).
- **1단계 — 회사 서버 원장·API 및 SYNK 워크스페이스 관리 화면 (`docs/마케팅/온라인마케팅지도/engagement/company/`):**
  1. `design-templates.mjs` · `design-templates-routes.mjs`(신규), `collected.mjs` · `collected-routes.mjs` · `server.mjs` · `COLLECTED.md`(수정):
     - 기존 `documents` 표에 **카탈로그 메타(`designTemplateMeta/catalog`, 전역 단조 `nextSeq`·`exclusionsSeq`[`delete`/`restore`/`purge-exclusions` 및 `decide` `안 씀` 변경 동시 갱신]·`recentPurged` 링 버퍼와 고객 DTO 실제 변경 전용 `catalogRevision`·`dtpl-v1-<o|e>-*` 정책별 `etag` 분리)**, **템플릿 원장(`designTemplateItems`, 상한 300, `purge` 회수)**, **수동 등록 멱등성 원장(`designTemplateIdempotency/<requestId>`)**, **삭제 출처 원장(`designDeletedSources`, 비연결 `templateId===null` 활성 3,000 상한 + 템플릿 연결 300 = 물리 최대 3,300, 임의 LRU·날짜 절단 없음, `nextSeq` 기반 `revision`·단일 8KB `rowSnapshot` 보관, `purge-exclusions` `{ items: [{ sourceId, expectedRevision }] }` 명시 정리)**를 물리 분리해 저장한다. **`collectedDecisions`는 100% 사람 판단 전용**으로 유지하며 삭제된 줄에 대한 `decide()`를 `409 SYNK_DESIGN_TPL_DELETED`로 차단하고 `POST /api/collected/design/snapshot`에 **필수 `expectedExclusionsSeq` 409 사전 낙관적 잠금**을 적용한다.
     - **두 원장 교차 조회·단일 `expectedRevision` 기준·원자 동기화:** `expectedRevision`은 템플릿 문서가 있으면 템플릿 `revision`, 없으면 삭제 출처 `revision` 단일 기준으로 검증한다. `save`에서 `id` 없이 `{ sourceId }`만 왔는데 `tpl_<hash>`가 존재하면 `409 SYNK_DESIGN_TPL_CONFLICT`를 우선 반환하고, 미존재 + `deletedSources.active`면 `409 SYNK_DESIGN_TPL_DELETED`, 현재 스냅샷 판 밖이면 `409 SYNK_COLLECTED_ROW_CHANGED`를 반환한다. 수동 신규 등록(`sourceId: null`)은 `requestId`(UUID)로 중복 생성을 차단한다. `{ sourceId, expectedRevision }` 삭제는 `tpl.revision` 일치 시 원자 동시 삭제하고, 미등록 줄 삭제는 `baseSeq`·`recentPurged` 충돌과 스냅샷 존재를 검증한다. `purge`는 비연결 3,000 상한을 검사한 뒤 `designDeletedSources.templateId = null` 참조를 함께 정리한다. `restore`는 기존 템플릿이 없던 미등록 삭제 출처 및 `purge` 완료 삭제 출처 모두 단일 `rowSnapshot`으로 `draft` 템플릿을 생성한다(원장 300 가득 시 `409` 전체 롤백, 자동 공개 금지).
     - 저작권 안전 경계로 남의 원문 HTML·CSS·이미지·스크린샷은 저장·전송하지 않고, 정제 설계도(`blueprint`, **서버 최악 모양(`pinned:false, pinOrder:null`) 1건 6KB·전체 300KB 게이트 / 앱 수신 1건 7KB·전체 308KB 안전 마진**, 서버·앱 동일한 UTF-16 `.length`·`paletteHint` 3키·`provenance`·`SECRET` 정규식)만 관리한다.
     - **7대 배포 완성도 게이트:** `title`, `summary`, `siteTypes≥1`, `layoutArchetype`, `sectionFlow`(3~8개), `typography.heroScale`, `designRules.adopt`(1~4개) · `avoid`(1~4개). `draft -> published` 전환과 **이미 `published`인 항목의 `save` 수정 시 모두 완성도·최악 6KB·최악 300KB 게이트를 항상 재검증**하며(고객 DTO가 실제 변경된 경우에만 `catalogRevision++`·`etag` 갱신, `publish: false`는 `400` 거절), `deleted` 항목의 `save`/`toggle`은 `409 SYNK_DESIGN_TPL_DELETED`로 거절한다. `draft` 저장·복원은 7대 완성도를 요구하지 않는다.
     - **라우팅 및 세션 공유:** `server.mjs`에서 `designTemplatesRoutes`를 `collectedRoutes` 앞에 연결하고 `collected-routes.mjs`에서도 `/api/collected/design/curation*` · `/api/collected/design/exclusions`를 패스스루한다. `collected.mjs`의 `pusher`/`decider` 세션 분리 헬퍼를 공유한다.
     - **관리자 8경로(`/api/collected/design/curation*`) + PC 선조회 1경로(`GET /api/collected/design/exclusions`, 날짜 절단 없이 활성 전체 + `exclusionsSeq` 반환) + 솔리오 고객 읽기 1경로(`GET /api/native/solio/design-templates`):** `/api/collected/design/curation*`는 `GET`/`POST` 모두 `pusher` 403 차단(`curation` GET의 `deletedSources`는 무거운 `rowSnapshot` 대신 경량 `preview`만 반환), 쓰기는 세션·Origin·CSRF·`Sec-Fetch-Site: same-origin`·`expectedRevision`(`409`) 적용. 고객 읽기는 `createNativeBearerIdentity` Bearer 인증(유호님 확정 T2 전 로그인 회원 전체 개방 한계 + T2 fail-closed `SYNK_SOLIO_CATALOG_REQUIRE_ENTITLEMENT`·`accessMode`·`canAccessCatalog` 훅, 쿠키 403, 쿼리·본문 금지, Rate Limit, RFC 9110 따옴표 인식 약한 비교 정책별 `dtpl-v1-<o|e>-*` ETag `304`, `status==='published' && targets.includes('homepage')`만 화이트리스트 DTO 반환, 비공개 필드 0건).
  2. `public/collected.js` · `public/collected.css`(수정):
     - `design` 칸 전용으로 큐레이션 보기 4종(`공동 제공 중`, `고정됨`, `초안`, `삭제됨`)을 추가하고(기본 4개 보기에서 `deleted === true` 줄 숨김), `삭제됨` 보기는 `sourceId ? 'src:'+sourceId : 'tpl:'+id` 복합 키로 수동 삭제 중복 누락을 차단한다. 미등록 수집 카드의 `공동 제공 켜기`는 모달→`save(publish:true)`로, 기존 템플릿은 `toggle`로 분기하며 7대 필수 칸 편집 모달과 수동 등록 `requestId`·미등록 삭제 `baseSeq`·고정·순서·삭제·복원·완전 비우기·`차단 목록에서 비우기`(`purge-exclusions`)·직접 추가 UI를 설계서 8.1절 확정 문구표대로 구현한다(나머지 5개 칸 무변경).
- **2단계 — 솔리오 PC 앱 디자인부 연결 및 공동 템플릿 카탈로그 소비 (`desktop/`):**
  1. `desktop/src/solio-design-catalog.cjs`(신규): Bearer 조회, 정책별 `dtpl-v1-<o|e>-*` ETag `304`, 6시간 TTL + `cached` 미매칭 ID 발견 시 즉시 백그라운드 갱신(30초 쿨다운, 완료 시 `onUpdated`로 열린 화면 자동 재반영) + 수동 새로고침(30초 쿨다운), **308KB/7KB·All-or-Nothing·순방향 호환 원자 검증**(1건 손상 시 전체 거절하고 기존 캐시·ETag·직전 `catalogState` 보존, `live` 미승격; 정상 빈 배열 `templates: []`은 `live` 승격; 알 수 없는 칸·확장 `targets` 허용), **회원별 격리 캐시(`userData/Solio/Office/<member>/design-templates-cache.json`, `accessMode` 보관)** 및 **지정 인증·이용권 오류 짝(`401 AUTH_REQUIRED`/`403 CLIENT_FORBIDDEN`/`403 ACCOUNT_UNAVAILABLE`/T2 `403 ENTITLEMENT_REQUIRED`) 시 즉시 캐시 삭제 + `onAuthRevoked` 디스크 대기 서버 템플릿 `pending` 즉시 취소 + 실행 직전 `verifyServerTemplateAccess` 재검증(`catalogState !== 'live'` 또는 마지막 응답 `accessMode !== 'entitlement'`이면 6시간 TTL과 무관하게 매 실행 직전 서버 조건부 확인 1회 필수, `ENTITLEMENT_REQUIRED`는 서버 `200`/`304` 확인 시에만 해제; 프록시 일반 403은 `NETWORK`로 캐시·대기 업무 유지)**, 4개 성격을 각 2종 이상 커버하는 내장 기본 설계도 6종 폴백 및 옛 프리셋 9종 중복 제거 매핑.
  2. `desktop/src/office-feature-homepage.cjs` · `office-feature-branding.cjs` · `office-features.cjs` · `main.cjs` · `preload.cjs`(수정):
     - `attach`에 **`디자인부`** 추가(홈페이지 제작: `디자인부`/`개발부`/`기획부`, 브랜딩 시안: `디자인부`/`기획부`/`마케팅부`).
     - **유휴 롤백 안전 저장(유호님 확정 한계) + 대기 다운그레이드 오실행 물리 차단 · 표시 ID 변환 분리 · `cached` 무절단·미확정 전용 축소 해제·`ROLLBACK_LIMIT_EXCEEDED` · 전 상태 `generate` `sameIdSet` 단일 대조:** 공동 템플릿 선택은 `list.json`의 `templateIds`로 분리 저장하고(대기 작업 완료·취소 후 유휴 상태 롤백 100% 호환), 공동 템플릿이 포함된 생성 작업은 **`job.kind = 'generate-template'`**으로 분리해 대기 중 다운그레이드 시 구버전 `validJob`이 즉시 거부해 오실행을 물리 차단한다. `list.json` 없는 신규 회원은 `snapshot()`에서 파일을 미리 만들지 않으며, `about-save`·`source-add`·전 상태 `generate` 모두 화면의 `expectedReferenceIds`(최대 8개 허용, 시드 최대 4개, `live` 탈락 건수 1회 알림)로 초기 추천 2개를 유지한다. 디스크 저장용 `normalizeList`는 `cached`/`fallback` 비선택·무추가 쓰기(`about-save`·`source-remove`·자리 없는 `source-add`)에서 `templateIds`를 조기 절단하지 않고 개별 4개 한도를 넘는 옛 프리셋 변환은 `live`까지 미루며, 읽기 전용 `snapshot()`은 지연된 옛 프리셋도 표시용 `TPL_ID`로 변환해 내려 준다. `references-select`는 절단 전 원본 대기 ID를 선추출해 검증하고, **오직 `catalogState !== 'live'` 미확정 상태의 롤백 초과(5~8개)에서만 축소 전용 해제를 허용**한다(`live` 전환 시에는 게시 종료 정리·4개 복구 저장 후 `LIMIT_EXCEEDED`와 최신 선택 반환). 대기 ID가 0개인 미확정 롤백 초과 상태의 `generate`는 원본을 자르지 않고 `ROLLBACK_LIMIT_EXCEEDED`를 반환한다(대기 ID가 1개 이상 겹치면 `CATALOG_OFFLINE` 우선 반환). `live`에서는 게시 종료 ID를 먼저 제외한 뒤 합산 4개 초과 시 뒤쪽을 잘라 유효 템플릿 손실을 막는다. 선택 추가·변경 및 `live` 저장 직전 단일 검사로 **대기 ID 포함 `list.templateIds.length + list.selected.length <= 4`**를 보장한다(`preset-apply`와 `recommended-apply`[`all` 포함 5성격·내장 보충·`NO_MATCHING_TEMPLATES`·`LIMIT_EXCEEDED`] 준수). `fallback`/`cached`에서 대기 ID는 보존·오프라인 해제 허용하며 **대기 ID가 일부라도 남아 있을 때 `generate`(`proceed !== true`)는 `CATALOG_OFFLINE`을 반환**한다. **전 상태(`fallback`/`cached`/`live`) 공통 `generate`는 화면이 보낸 `expectedReferenceIds`를 `sameIdSet`으로 대조해 자동 제거(`TEMPLATES_REMOVED`)와 일반 선택·초기 추천 전환(`SELECTION_CHANGED`)을 정확 구분하고, 렌더러 모든 방 IPC(`source-add`/`source-remove`/`about-save`/`references-select`/`preset-apply`/`recommended-apply`/초기·자동 `snapshot()`/`catalog-refresh`) 진행 중 `generate` 잠금과 호출별 1회 정리 반환으로 중복 알림을 0건으로 막는다.** 서버 카탈로그 활성 시 선택된 `tpl_builtin_*`는 상단 `기본 제공 템플릿 (선택 중)` 카드로, 대기 ID는 `불러오는 중인 템플릿` 해제 카드로 노출한다.
     - `preload.cjs` `officeHomepageArgs`와 본체 `act`에 `tpl_*` 허용, `source-add` 합산 한도 4(대기 ID 포함), `recommended-apply` (`all` 포함), `catalog-refresh`, `preset-apply`, `references-select`/`about-save`/`source-add`/`generate` 최대 8개 ID 허용 반영.
     - `F.enqueue`와 `givenOf(job)`를 판별 유니온(`kind: 'template'` 정제 `blueprint` 스냅샷 / `kind: 'custom'` 직접 URL)으로 확장하고 업데이트 전 `kind` 없는 구버전 `{label,url}`은 `custom`으로 정규화하며, 실행 직전 `verifyServerTemplateAccess`로 세션 미확인·`open` 정책 전환·권한 철회·재시작·재로그인 서버 템플릿 `job` 실행을 `ENTITLEMENT_REQUIRED`/`LOGIN`/`CATALOG_OFFLINE`으로 차단한다. 공동 템플릿 선택 시 HTTP 크롤링 0회, 직접 URL 혼합 시 직접 URL만 크롤링(직접 URL 실패해도 공동 템플릿으로 정상 생성, `!proceed` 조건 유지), `takeDrafts`·`validRun`·`homeCrawlLine`에 템플릿 이름 보존, 고객 확정 브랜드 색·글꼴 최우선 적용.
  3. `desktop/renderer/office-homepage-model.mjs` · `office-homepage-room.mjs` · `office-homepage-view.mjs` · `office-branding-model.mjs`(수정):
     - 1단계 상단에 성격 젤리 탭 필터(해당 성격 서버 0건 시 내장 카드 보충 안내 포함), `불러오는 중인 템플릿` 해제 카드(해당 시), `추천` 배지 고정 템플릿 카드, `기본 제공 템플릿 (선택 중)` 카드(해당 시), `이 성격의 추천 2개 고르기`, `최신 템플릿 불러오기`, 하단에 `직접 참고 사이트 추가 (선택)` 보조 구역을 설계서 8.2절 확정 문구표대로 구현한다.
- **3단계 — 수집 파이프라인 선조회·사전 낙관적 잠금 재수집 차단 연동 (`tools/수집/`, 1단계 서버와 동시·선행 반영):**
  - `tools/수집/디자인참고.js` · `tools/수집/워크스페이스올리기.js`가 업로드 직전에 `GET /api/collected/design/exclusions`를 선조회해 날짜 절단 없는 전체 활성 삭제·안 씀 출처와 `exclusionsSeq`를 회수해 바로 그 회차의 `디자인판()`부터 즉시 제외하고 필수 `expectedExclusionsSeq`와 함께 업로드한다(선조회 `404`일 때만 로컬 폴백 후 새 서버 `409` 시 재시도 루프 자동 수렴, `401`/`403`·네트워크 오류는 안전 중단, `409 SYNK_COLLECTED_EXCLUSIONS_STALE` 수신 시 **원자료의 최초 `generatedAt`을 유지한 채** 최신 전체 목록으로 최대 3회 재필터링·재전송 후 모두 충돌 시 미커밋 종료; 3단계 백엔드 교차 검수 포함).

## 하지 않을 것

- 타사 홈페이지 원본 HTML, CSS 파일, 이미지, 전체 화면 스크린샷의 회사 서버 저장 또는 솔리오 고객 앱 재배포
- 고객이 솔리오에서 AI에게 임의로 웹 검색을 시켜 외부 사이트를 자동 수집하게 하는 기능(검증된 공동 템플릿 + 고객 명시 URL 보조 입력만 허용)
- 이번 장에서 `브랜딩 시안`의 공동 설계도 소비(`targets: ['branding']`)나 카드뉴스·영상·상세페이지 생성기 신규 구현(브랜딩은 `디자인부` 부서 부착까지만 포함)
- 솔리오 고객에게 워크스페이스 관리자 세션이나 사내 수집함 원본·메모 노출
- 장기 하드웨어(동결 범주) 및 T2 이전 민감 개인정보 처리

## 완료 조건

- [ ] 회사 서버 `design-templates.mjs` · `design-templates-routes.mjs` · `collected.mjs` · `collected-routes.mjs` · `server.mjs`가 전역 단조 `nextSeq`·`exclusionsSeq`(`delete`/`restore`/`purge-exclusions` 및 `decide` `안 씀` 변경 동시 갱신)·`recentPurged`와 고객 DTO 변경 전용 `catalogRevision`·정책별 `dtpl-v1-<o|e>-*` `etag` 분리, 템플릿 원장(300·수동 등록 `requestId` 멱등성·`purge` 비연결 3,000 검사 및 `templateId=null` 정리)과 삭제 출처 원장(비연결 활성 3,000 상한·템플릿 연결 300 예외=물리 최대 3,300·임의 LRU/날짜 절단 없음·단일 8KB `rowSnapshot`·`purge-exclusions` `expectedRevision` 전수 검증) 분리, 두 원장 교차 조회·단일 `expectedRevision` 기준·미등록 `baseSeq` 충돌 및 현재 스냅샷 행 존재 검증·오류 우선순위·원자 동기화(`{ sourceId, expectedRevision }` 일치 삭제 포함), `collectedDecisions` 사람 판단 100% 무훼손 및 삭제 출처 `decide()` `409` 차단, `design` `snapshot` 필수 `expectedExclusionsSeq` 409 사전 낙관적 잠금(생략·불일치 모두 미커밋 + 날짜 절단 없는 최신 목록 반환), `draft` 저장·복원의 형식/비밀값 검증과 `published` 전환·수정의 7대 완성도·최악 6KB·최악 300KB 게이트 구분, `deleted` 수정 차단(`409`), 상단 고정·순서(12 상한, `unpublish` 자동 해제), `restore`(`draft` 복귀 및 미등록/`purge` 후 `rowSnapshot` 초안 생성, 원장 300 가득 시 롤백), `collectedRoutes` 앞 배치·패스스루, `pusher`의 `curation` GET/POST 모두 403 차단(선조회 GET 허용) 및 `curation` GET 경량 `preview` 응답, `GET /api/native/solio/design-templates` Bearer 인증(T2 fail-closed `SYNK_SOLIO_CATALOG_REQUIRE_ENTITLEMENT`·`accessMode`·`canAccessCatalog` 훅 포함)·쿠키 403·RFC 9110 따옴표 인식 약한 ETag `304`·비공개 필드 0건을 모두 충족하고 `design-templates.test.mjs`(전체 서버 통합 라우트 시험 포함)가 0실패로 통과한다.
- [ ] 워크스페이스 `public/collected.js` · `public/collected.css`가 `design` 칸에서 보기 8종(기존 4[삭제 줄 숨김] + `공동 제공 중`, `고정됨`, `초안`, `삭제됨`), 수동 초안·비공개 전환·30일 경과 복원 항목의 `초안` 보기 표시, `sourceId: null` 수동 삭제 2건의 `삭제됨` 보기 복합 키 동시 표시, 미등록 줄 `save(publish:true)`/기존 템플릿 `toggle` 분기, 수동 추가 `requestId`·미등록 삭제 `baseSeq` 전달, 7대 필수 칸 편집 모달, 공동 제공·고정·순서·삭제·복원·완전 비우기·`차단 목록에서 비우기`·직접 추가를 설계서 8.1절 확정 문구표대로 구현하고, 나머지 5개 칸 무변경 회귀와 Chrome 1440/390 화면 QA(가로 넘침·콘솔 오류 0건)를 통과한다.
- [ ] 솔리오 PC 앱 `solio-design-catalog.cjs` · `office-feature-homepage.cjs` · `office-feature-branding.cjs` · `preload.cjs` · 렌더러가 `디자인부` 부착, 회원별 격리 캐시(로그아웃·계정 전환 미노출, 지정 인증·이용권 오류 짝 401/403 즉시 캐시 삭제·`onAuthRevoked` 디스크 대기 `pending` 취소·실행 직전 `verifyServerTemplateAccess`[`catalogState !== 'live'` 또는 `accessMode !== 'entitlement'`이면 6시간 TTL과 무관하게 매 실행 직전 서버 조건부 확인 1회 필수]·`ENTITLEMENT_REQUIRED` 200/304 전용 해제, 일반 프록시 403 캐시 보존)·All-or-Nothing 308KB/7KB 순방향 호환 검증(검증 실패 시 `live` 미승격, 정상 빈 배열 `live` 승격)·백그라운드 갱신 완료 `onUpdated` 반영·4성격 각 2종 이상 내장 6종 폴백·전 상태 신규 회원 첫 쓰기 `expectedReferenceIds` 시드 일관성(`list.json` 미선생성, 최대 8개 허용·시드 4개, `about-save`/`source-add`/전 상태 `generate` 모두 초기 추천 2개 유지 및 `live` 탈락 건수 1회 알림)·기존 회원 옛 프리셋 매핑 및 선택 중 내장 카드/불러오는 중인 템플릿 해제 카드 노출(유령 슬롯 0건), `list.templateIds` 유휴 롤백 호환(다운그레이드 전 대기 작업 완료·취소 검증) + 템플릿 작업 `job.kind='generate-template'` 구버전 오실행 물리 차단, `snapshot()` 표시 ID 변환 분리 + `cached` 비선택·무추가 쓰기(`about-save`/`source-remove`/자리 없는 `source-add`) 조기 절단 금지·개별 4개 초과 프리셋 변환 지연·`references-select` 원본 대기 ID 선추출 및 미확정 전용(`catalogState !== 'live'`) 롤백 초과 축소 해제(`live`에서는 정리·4개 복구 후 `LIMIT_EXCEEDED`)·대기 ID 0개인 미확정 롤백 초과 `generate` `ROLLBACK_LIMIT_EXCEEDED`(무절단, 대기 ID 포함 시 `CATALOG_OFFLINE` 우선) + `live` 죽은 ID 우선 제거 후 합산 4개 복구 `normalizeList(list)`(게시 종료+롤백 초과 유효 템플릿 보존 포함) 및 대기 ID 포함 단일 합산 한도 4(`source-add`/`preset-apply`/`recommended-apply`[`all` 포함·성격 0건 내장 보충·`NO_MATCHING_TEMPLATES`] 포함), `fallback`/`cached`(일부 대기 포함 `CATALOG_OFFLINE`·대기 ID 보존 및 오프라인 해제)/전 상태 `generate`(`expectedReferenceIds` `sameIdSet` 단일 대조로 `TEMPLATES_REMOVED` vs `SELECTION_CHANGED` 구분·렌더러 모든 방 IPC[`source-remove` 포함] 진행 중 `generate` 잠금과 호출별 1회 정리 반환으로 중복 알림 0건) 규칙, `catalog-refresh`, `givenOf(job)` 스냅샷 고정 및 구버전 `{label,url}` 정규화, 공동 템플릿 단독 HTTP 크롤링 0회 + `inspiredBy`/`homeCrawlLine` 보존, 직접 URL 혼합 및 `proceedWithoutReferences` 예외, 확정 브랜드 색 최우선, 확정 문구표 8.2절 준수를 모두 충족하고 단위 시험 및 Electron 1440/390 QA를 통과한다.
- [ ] `tools/수집/디자인참고.js` · `tools/수집/워크스페이스올리기.js`가 1단계 서버와 동시·선행 반영되어 업로드 직전 `GET /api/collected/design/exclusions` 선조회(`404` 전용 폴백 + 새 서버 `409` 자동 수렴, `401`/`403`·네트워크 오류 안전 중단, `expectedExclusionsSeq` 409 시 원자료 최초 `generatedAt` 유지한 채 최대 3회 재필터링 후 재전송·모두 충돌 시 미커밋 종료)로 181일 이상 경과 항목 포함 모든 활성 삭제·안 씀 출처를 바로 그 회차 `디자인판()`부터 즉시 제외하고, `안 씀` 판단이 없는 복원 출처는 재허용(사람의 `안 씀` 판단이 남아 있으면 존중해 제외 유지)함을 `tests/디자인참고.test.js`로 검증하며 3단계 백엔드 교차 검수를 통과한다.
- 검수 행: 고객 화면 + 백엔드

## 재는 값

- 측정 경로: /solio/design-templates/ (솔리오 PC 앱 디자인부 홈페이지 제작 화면 및 SYNK 워크스페이스 통합 수집함 디자인 참고 칸)
- 들어올 길: 솔리오 PC 앱 상단 사무실 탭 → 디자인부(또는 개발부·기획부) → 홈페이지 제작 1단계 화면 및 SYNK 워크스페이스 통합 수집함(`/?tab=research&section=collected`) 디자인 참고 칸
- 핵심 행동: 솔리오 홈페이지 제작 1단계에서 공동 템플릿을 선택해 실시간 크롤링 없이 초안 2개 생성 완료(및 워크스페이스 디자인 참고 칸에서 공동 제공·고정·삭제 저장 완료)
- 14일 목표: 워크스페이스에 검증된 공동 템플릿 10개 이상 등록·고정, 솔리오 홈페이지 제작 공동 템플릿 경로 실시간 크롤링 실패 0건, 관련 자동 시험 100% 통과
- 확인 명령: `node --test docs/마케팅/온라인마케팅지도/engagement/company/design-templates.test.mjs docs/마케팅/온라인마케팅지도/engagement/company/collected.test.mjs docs/마케팅/온라인마케팅지도/engagement/company/collected-client.test.mjs desktop/tests/solio-design-catalog.test.cjs desktop/tests/office-feature-homepage.test.cjs desktop/tests/office-homepage-room.test.mjs desktop/tests/office-feature-branding.test.cjs desktop/tests/office-branding-room.test.mjs tests/디자인참고.test.js`

## 기록

- 2026-12-08 04:30 기획 · 네온: 설계중 — 직접사유 「유호님 2026-12-08 확정: 솔리오 디자인부에서 고객 AI가 매번 시안을 수집하지 않고 워크스페이스에서 유호님이 승인·고정·삭제 관리하는 공동 템플릿을 기본 제공하며 고객 직접 URL 입력을 보조로 허용」 새로 만듦
- 2026-12-08 07:08 기획 · 네온: 설계검토 — 설계 「f22780245479」 글: Claude Fable 5.2(high, P0·P1 0건) · GPT 6.2 Astra(xhigh) · 카본(high) 3자 독립 설계 검토(v4~v4-r6) 완료 + 잔여 2건 보정(개정 10판) 및 한계 2건(T2 전 개방·유휴 롤백) 유호님 최종 확정
- 2026-12-08 07:08 기획 · 네온: 유호님께 — 유호님 「보일 것: docs/설계_솔리오_디자인부_공동템플릿_20261208.md (워크스페이스 관리 기능 및 솔리오 디자인부 공동 템플릿 연동 설계 확정본, 10판)」 설계 「f22780245479」
- 2026-12-08 07:41 기획 · 네온: 설계검토 — 설계 「9947c5d4c009」 글: 재는 값 측정 경로(/solio/design-templates/) 보완 및 확정 설계 10판 지문 갱신
- 2026-12-08 07:41 네온, gemini/solio-design-tpl: 보류 — 글: 판 밖에서 만든다: 2026-12-08 유호님 10판 설계 확정 및 바로 구현 승인(웅 바로 진행해) — 1~3단계 회사 서버·워크스페이스 관리·수집기 선조회·솔리오 PC 앱 디자인부 연동 구현
- 2026-12-08 20:23 네온: 적음 — 1·3단계(77191e8494, 33ad7f535) · 2단계 솔리오 앱(0fcd7abc39) origin/master 반영 및 회사 서버 판 137(batch 20261208-2000, workspace.synk.im) 라이브 배포 완료. 예비 노드 6,760/6,760 통과, 실서버 /api/health 200 · /api/native/solio/design-templates 401 · /api/collected/design/templates 401 · /collected.js(113,922B) · /collected.css(24,899B) 확인. 4대 공식 교차 검수 + workspace-jelly + testfix-r2 모두 통과(수집기 2개 파일·솔리오 첫 생성 1건 유호님 한계 승인).
- 2026-12-08 21:47 네온: 적음 — 솔리오 PC 0.5.43(platform-preview-0.5.43, buildId 20261208.4) 3-OS 라이브 배포 완료: 6d183889c4 동결 553파일(sourceHash 4f64341869e5), CI 48056184176 3/3 통과, Ed25519(5880c54d9101974c) 서명, GitHub 릴리스 3종 바이트·SHA-256 일치, synk.im(2c7ed248, Pages 48059751941) 4/4 실라이브 확인.
- 2026-12-10 04:28 기획 · sched-origin-plan-1210-0421: 적음 — 기획 회차가 옮기지 않는다: 구현과 배포(회사 서버 판 137, 솔리오 0.5.43)는 끝났고 12-08 07:41 기록에 유호님 승인이 적혀 있지만, 크기 큼인 장의 보셨음은 유호님과 대화하는 오리진 세션만 적는다. 대화 세션이 유호님께로 올린 뒤 그때의 승인과 지문 9947c5d4c009를 대 보고 기획됨으로 옮기면 구현이 닫는다
