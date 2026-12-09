# SYNK Filter: 90% 잡음을 버려 주는 초개인화 정보 다이어트와 3분 브리핑

- 상태: 보류
- 부서: SHIFT
- 크기: 중간
- 차례: 7
- 만든날: 2026-12-09
- 결과:
- 검수:
- 유호님:

## 한 문장

하루 동안 쏟아진 링크·유튜브·글 가운데 사용자의 현재 집중 목표(최대 3개)와 무관하거나 중복·광고인 대부분을 사유와 함께 버림함으로 치우고, 오늘 판단이나 행동을 바꿀 최대 3건만 4줄 의사결정 카드와 3분 텍스트 대본으로 남겨 주는 1단계 독립 웹앱(`synk.im/filter/`)과 격리 서버 메타 페처·다듬기 관문을 구축한다(2단계 솔리오 곁창 `synk-companion://filter/`·Chirp 3 HD 3분 오디오·모티프 `focus_goals`·자동 피드·PDF는 마스터 로드맵 6단계 별도 후속 장으로 분리).

## 근거

- https://readwise.io/read : Readwise Reader는 기사·PDF·뉴스레터의 통합 수집과 오디오 리뷰의 가치를 입증했으나, 넣은 자료가 그대로 쌓이는 "나중에 읽기" 대기열 구조가 사용자의 FOMO와 읽을거리 피로를 오히려 키운다. (2026-12-09 확인)
- https://notebooklm.google.com/ : NotebookLM Audio Overviews는 출처 근거 기반 오디오 브리핑의 높은 소화율을 증명했으나, 15~30분 길이의 대화형 포맷은 바쁜 일과 중 3분 의사결정 용도로 길다. (2026-12-09 확인)
- 내부 정본 근거:
  - 유호님 2026-12-09 지시: 5번 SYNK Filter 개발 준비.
  - 상세 정밀 설계 정본: `docs/SHIFT/신규5종_20261209/WaveC_SYNK_Filter_초기설계_20261209.md` (v0.6, 쟁점 4건 확정 · 마스터 설계 v0.5 정합 · 3자 사전 설계 검토 r1~r3 180건 전량 반영 마감).
  - 초기 준비서 및 통합 로드맵: `docs/SHIFT/신규5종_20261209/05_SYNK_Filter_설계.md`, `docs/SHIFT/신규5종_20261209/README.md`.
  - 기존 재사용 자산: `packages/motif/`(목표·관심사), `tools/라디오제작/`(한국어 브리핑 밀도 감각), `experiences/synk-calm/`(오디오 UI 톤).

## 참고할 최고 사례

- https://readwise.io/read (2026-12-09 확인): 가져올 것은 링크·PDF·유튜브를 한 칸에 던져 넣는 무마찰 수집 경험이다. 가져오지 않을 것은 읽지 못한 항목이 수백 개씩 쌓이는 무한 대기열이다(SYNK Filter는 오늘 최대 3건 강제 상한 + 90% 버림함이 핵심).
- https://notebooklm.google.com/ (2026-12-09 확인): 가져올 것은 출처 기반의 자연스러운 귀로 듣는 브리핑 경험이다. 가져오지 않을 것은 15분 이상의 긴 잡담형 분량(3분 내외 고밀도 핵심 브리핑으로 제한).
- 격차: `docs/오리진/자산/SHIFT.md`의 솔리오(`desktop/README.md`)와 모티프(`packages/motif/`)는 작업 실행과 개인화 축을 갖췄으나, 하루 20~100건 링크·글에서 90% 잡음을 사유별로 버리고 오늘 3건만 남기는 `/filter/`(`experiences/synk-filter/`) 정보 다이어트 입구가 빠져 있어 Readwise의 무한 대기열 피로와 NotebookLM의 장시간 청취 부담을 동시에 해소하는 1단계 독립 웹앱과 격리 관문으로 공백을 메운다.

## 만들 것

- 상세 설계 정본: `docs/SHIFT/신규5종_20261209/WaveC_SYNK_Filter_초기설계_20261209.md` (v0.6, 쟁점 4건 확정·마스터 v0.5 정합·3자 사전 설계 검토 r1~r3 180건 전량 반영·5.1절 확정 문구표).
- **이 장의 구현 범위 — 1단계 독립 웹앱 MVP (`experiences/synk-filter/`) + 무쿠키 격리 서버 메타 페처·다듬기 관문·비식별 지표 종점 (+ 공개·탈퇴 훅 최소 배선 3곳):**
  1. 순수 코어 모듈: `intake.mjs`(입력 나누기·주소 정규화·`sourceKey` 산출·공용 ESM `packages/synk-pii-rules/index.mjs` 목표/항목 저장 전 개인정보 가림·기본 `thirdParty: true` 붙여 넣은 글·하루/세션 상한), `url-guard.mjs`(SSRF·사설망·포트·매 홉 `guardUrl` 1~4번 전체 재검사·끝 동작 세그먼트 최우선 차단·호스트 유무별 `blocked` 9종 일괄 URL 마스킹), `extract.mjs`(`firstPos` 없는 120낱말 다중 `zones`·`lede ≤ min(160, 15%)`·`ledeSimHash`·`promoFlags`·`signals` 명사 32개·`sensitivity` 반환·`meta_only`/`nosnippet`/단문 본문 미추출 후 본문 즉시 폐기), `dedupe.mjs`(완전 연결 중복 병합·기존 피드백/`wasMainToday` 최우선 대표·전날 `seen` 고리·`youtube`/`meta_only`/`nosnippet` 본문 LQ 면제·`drops` `scoreTerms`/`cardPreview` 보존), `relevance-scorer.mjs`(`G_base` 위험 바닥선·내용 해시 `goalVersion` 사건 로그 결정적 재생·`rate_capped` `applied: false`·전용 예외/분리 쌍 배열·초기 0.20 지수 감쇠·하루 상한 0.80), `cap3-selector.mjs`(메인 최대 3장·출처당 2장·`pending` 포함 집합 분할 불변식·`user_discard` 되돌리기 분기 및 자동 채움 금지·3/4묶음 `살리기` 단건 채점·`pinnedByUser` 유지), `brief-script.mjs`(가변 사실 0~2줄·`why` 90자·로컬 고위험 조언 차단·`N = D + K` 최대 1,000음절/182초 대본·`idempotencyKey` 특징 꾸러미 전용 다듬기·카드별 넌스·방향성 포함 Fact-Lock), `budget.mjs`·`egress.mjs`(원가 표시·호스트 분산 소배치·분당 한도 2회 백오프 재시도·전 배치 세대 펜스·단일 출구), `storage.mjs`(순수 메모리 기본 + Web Locks `localStorage` Opt-in·`anonSubjectId`·저장 전 R3 검사·로그아웃 체크박스·타 체험 무훼손 통째 삭제), `copy.mjs`(네온 확정 문구표 및 `blocked` 9종·`unreadable` 5종·오류 전수 매핑), `handoff.mjs`(기본 무흔적 복사 폴백 + Think 수신 개통 후 Opt-in 공용 Web Locks `synk.handoff.v1`·팝업 차단 롤백·URL 미절단 생략·`thirdParty` 유지).
  2. 무쿠키 격리 서버 메타 페처(별도 호스트 `filter-meta.synk.im`·`Cookie` 헤더 400 거절·`max-instances=1`·VPC 없음·AI 키/로그인 세션 미보유·6초 동일 호스트 대기열·HMAC 호스트 해시·당일 24시간 서명 토큰·`no-store`), 다듬기 관문(`POST /filter/refine`: URL 미수신·`Origin`+`X-SYNK-Filter-Client` CSRF 차단·`idempotencyKey` 1회 과금·로그인 전용·`sensitive_raw`/`thirdParty` 독립 차단·`memberHash` 고정 원자 원가 장부·명확 오류 환불 및 타임아웃 비환불·계정 탈퇴 훅 통합 해시 삭제), 비식별 지표 종점(`POST /filter/metrics`: 숫자 스키마 전용·IP 상한·`eventId` 멱등·Opt-in).
  3. 화면 UI(`index.html`, `app.css`, `app.mjs`): 대표 홈페이지 시안 바닥선(순수 흑/백 띠 교차·1px 헤어라인·SUIT/Inter Tight), 목표 최대 3개 설정, 수동 드롭존(링크·유튜브·글), 오늘의 카드 0~3장(`유용함`/`다음엔 이런 글 버리기`), 접이식 안심 버림함(`살리기`), `3분 브리핑 보기`(텍스트 대본, 기기 TTS 0줄) 및 공개·방문 측정 최소 배선(`tools/공개.js`·`site-visit-scope*.json`).
- **2단계 (마스터 로드맵 6단계 별도 후속 장으로 분리 착수):** 솔리오 곁창 공장 합류(`desktop/src/products/filter.manifest.cjs`, `filter-storage.cjs`, 로컬 사본 `synk-companion://filter/`, 메모리 칸, 공용 다리, 모티프 `readGoals`, Pick `pick.style`, Shield 주소 판정, Think `relay`), Chirp 3 HD 3분 오디오(서버 비보관·로컬 캐시 `media-src 'self'`), 자동 피드·PDF, 7단계 일감 `personal` 칸 분리 뒤 `Filter → 일감` 개통.

## 하지 않을 것

- 입력된 모든 자료를 빠짐없이 요약해 보여 주어 읽을거리를 늘리는 일반 요약기 동작과 나중에 읽기 대기열
- 타사 기사·유료 뉴스레터 원문 전체의 영구 저장·재배포·유료 장벽 우회 및 다듬기 관문에서의 URL 재수신
- 격리 메타 페처로의 SYNK 로그인 세션 전송, 기기 기본 TTS(`speechSynthesis`), 브리핑·카드 외부 공유, 원가 장부 임의 초기화
- 원격 페이지(`synk.im/filter/`)에 PC 곁창 다리 부여 또는 `company` 칸 혼합
- 로컬·다듬기 단계 모두에서 매수·투자·복용·처방·소송 결과 단정 같은 고위험 조언 생성

## 완료 조건

- [ ] `intake.mjs`·`url-guard.mjs`·`extract.mjs`·`dedupe.mjs`·`relevance-scorer.mjs`·`cap3-selector.mjs`·`brief-script.mjs`·`budget.mjs`·`storage.mjs`·`handoff.mjs`가 30건 고정 시험 세트와 SSRF·매 홉 `guardUrl` 1~4번 재검사·호스트 유무별 9종 일괄 URL 마스킹·PII 9종 동등성·완전 연결 중복(`ledeSimHash`·`wasMainToday`)·`youtube`/`meta_only`/`nosnippet` 본문 미추출 및 LQ 면제·120낱말 다중 `zones` 0오차 재거르기·내용 해시 `goalVersion` 사건 로그 재생·`pending` 포함 집합 분할 불변식·`user_discard` 되돌리기 분기·방향성 Fact-Lock·순수 메모리 기본/Web Locks Opt-in·무흔적 복사 기본 및 Think 개통 후 공용 락 넘김 꾸러미 단위 시험(최소 75건)을 0실패로 통과한다.
- [ ] `synk-filter-server.test.mjs`가 실제 `http.createServer` 로컬 루프백 소켓 `lookup` 고정 시험(DNS 리바인딩 2차 질의 0회)과 배치 매니페스트 정적 검사(`max-instances=1`, VPC 없음, AI 키·로그인 비밀 0건), 무쿠키 격리 메타 페처(`Cookie` 헤더 400 거절·동일 포털 20건 6초 대기열·HMAC 호스트 해시·분당 한도 2회 백오프 재시도·`no-store`), 다듬기 관문(`Origin`+`X-SYNK-Filter-Client` CSRF 차단·`idempotencyKey` 1회 과금·URL 미수신·로그인 전용·`sensitive_raw`/`thirdParty` 독립 차단·`memberHash` 고정 원자 원가 장부·타임아웃 비환불·계정 탈퇴 훅 통합 해시 삭제), 비식별 지표 종점(`POST /filter/metrics` IP 상한·`eventId` 멱등·문자열 인자 거절) 검증을 0실패로 통과한다.
- [ ] `synk-filter-static.test.mjs`가 기기 TTS 0줄, 외부 CDN 0개, `MAIN_CAP` 동결, 확정 문구표 규칙 위반 0건 및 `blocked` 9종·`unreadable` 5종 전수 매핑, 외부 문자열 `innerHTML` 0줄, 저장소 내 타 체험 코드의 `localStorage`/`sessionStorage` 키 열거(`Object.keys`, `.key(`) 및 `synk.filter.` 접근 0건을 통과하고, `experiences/synk-filter/` Chrome 1440/390 실기 QA(가로 넘침·콘솔 오류·기기 TTS 호출 0건 및 대표 시안 바닥선 대조)를 통과한다.
- 검수 행: 고객 화면 + 백엔드

## 재는 값

- 측정 경로: /filter/ (1단계 독립 웹앱 `https://synk.im/filter/`)
- 들어올 길: `https://synk.im/filter/` 직접 접속 (2단계 별도 후속 장에서 솔리오 커스텀 「작업 흐름」·`Ctrl+K` 「오늘 3건 고르기(Filter)」 추가)
- 핵심 행동: 하루 자료 입력 후 `오늘의 3건` 카드 확인(또는 3분 텍스트 대본 확인) 및 `유용함`/`다음엔 이런 글 버리기`/`살리기` 피드백 1회 이상 클릭
- 14일 목표: Opt-in 비식별 숫자 종점(`POST /filter/metrics`, URL·제목·목표·계정 ID 0바이트, 유효 표본 최소 30세션 이상 시 판정·미달 시 `판정 보류 · 표본 부족`) 기준 버림함 `살리기` 오탐 복구율 5% 이하, 카드 `유용함` 비율 60% 이상, 진입부터 마지막 카드 피드백까지 중앙값 5분 이내, 1인 원가 확정 상한 안 유지(버림률 80~90%는 참고 지표)
- 확인 명령: `node --test tests/synk-filter-core.test.mjs tests/synk-filter-guard.test.mjs tests/synk-filter-server.test.mjs tests/synk-filter-static.test.mjs`

## 기록

- 2026-12-09 03:34 기획 · 네온: 설계중 — 직접사유 「유호님 2026-12-09 지시: 5번 SYNK Filter 개발 준비」 새로 만듦
- 2026-12-09 19:22 네온: 설계검토 — 설계 「bfc5c7791834」 글: 3자 사전 설계 검토 r1~r3(아스트라·Fable 5.2·카본) 180건 전량 반영 v0.6 마감(shift-filter-design-r1~r3-20261209)
- 2026-12-09 19:22 네온: 기획됨 — 글: 유호님 쟁점 4건 확정 및 3자 사전 설계 검토 r1~r3 180건 v0.6 반영 마감
- 2026-12-09 19:23 네온: 설계검토 — 설계 「c5e08f8cfd6c」 글: RSI 격차 줄 보강 후 최신 설계지문 동기화(v0.6 r1~r3 180건 반영 완료)
- 2026-12-09 20:26 네온, neon/wave-c-filter-impl-20261209: 보류 — 글: 판 밖에서 만든다: SYNK Filter 1단계 독립 웹앱 MVP·무쿠키 메타 페처·다듬기 관문·공용 PII 구현
- 2026-12-09 21:31 Claude Opus 5.5 Filter 설계: 적음 — 설계서 v0.7(e7a0c50ce)이 올라갔다. 네온 v0.6 위에 origin 코드와 마스터 v0.6을 대 본 보강이고, 1단계 구현에 걸리는 것은 셋이다. 화면은 packages/를 못 불러오므로 vendor/ 바이트 사본과 대조 시험을 둔다(2.1절, 4.1절, 6.2절). 가림 표기는 멘토 모델 원천의 꼴 [연락처 1], [고객사 A]로 맞춘다(2.1절). Proof 사실 잠금이 읽지 않는 기간 낱말은 Filter가 방향을 따로 검사한다(2.5절). 보강분은 3자 검토 전이라 1단계 3자 코드 교차 검수에서 함께 본다.
- 2026-12-10 05:24 네온: 적음 — 1단계 구현 완료(커밋 322489708, 신규 47파일, 기존 파일 수정 0건). 단위·통합 338/338 통과, 1440/390px 실기 Chrome QA 26장 통과, 화면 3차 Fable 5.2 공식 배포 조건 충족(wave-c-filter-ui-r3-20261209), 백엔드 1~3차 교차 검수(아스트라·카본) 실제 버그 전량 반영 및 T2·규칙 한계 8건 분류. 2단계(마스터 0단계 완료 후 솔리오 직결) 대기.
- 2026-12-10 07:04 네온: 적음 — 후속 CI 복구 완료(커밋 123d02542): excludeTerms 개명으로 Atlas product-exclude 통과, 희소 체크아웃 브랜드 SVG 동기화, wide-tests(48400936820) 5/5 통과.
- 2026-12-10 08:28 네온: 적음 — wipeAll 로그인 회원 유지(타 탭 로그아웃·잠금 복구 시 익명 전환) 보정 완료(커밋 9273d24ee): Filter 341/341·Atlas product-exclude 2/2 통과. 1단계 완료(2단계 마스터 0단계 완료 후 솔리오 직결 대기).
