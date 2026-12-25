# 코텍스 네이티브

예약 워커의 검문과 작업 사본 대기 줄을 맡는 Rust 엔진이다. 전체 설계는 [CORTEX·Rust v4](../../docs/설계_SYNK_전사_Rust단일화_아스트라63_마스터_v4_20261213.md)에 있다.

## 코텍스 네이티브 엔진과 빌려 쓰는 작업 사본

**통로**

- `tools/이해도검문.mjs` · `tools/단순편성실행.mjs` · `tools/고유엔진증류팩.mjs` · `tools/고유엔진주간증류.mjs` · `tools/lib/고유학습포집.js` · `tools/코텍스원장예약설치.ps1` · `tools/살생부검증.mjs` · `tools/check-solio-isolation.mjs` · `tools/cortex-native/pins.json`

**부르는 것**

- `tools/lib/따뜻한사본풀.mjs` 4슬롯 기본 격리 풀(<1s 재대여·`HEAD^{tree}` 검증·보존 사본 외부 대피)과 해시 봉인 Rust 네이티브 엔진(`SYNK_CORTEX_NATIVE=auto|off|require`, `(dev,ino,size,mtimeNs,ctimeNs)` stat 검증 해시 캐시, Windows 및 Debian 12 `synk-auto-1` `/srv/synk-auto/bin/synk-cortex-<sha12>`, `설치.mjs --실행 --네이티브 <ELF>` 원자 검증 및 동반 `<ELF>.refs` `solio-index-linux.sha256` 대조 설치·정리) 위에서 `cortex-lex`(`oxc` AST 직접 순회 이해도 검문·시험 약화·단일 호출 `import-graph`+`testClues`)·`cortex-wal`(단건 커밋 무Rayon·잠금/청소 비복구 플러시 제거 및 64건↑ 배치 커밋 `width=128` 가속)·`cortex-memory`·`cortex-scan`(`solio-isolation`·`retired-paths`·`retired-paths-scan`·`stale-scan`)·`cortex-ledger`/`net`(`RawValue` 64비트 무손실·`rustls`·내부 `system_ingest_internal_*` RPC)·`cortex-transcript`(`예약멈춤`·`회고뽑기`)·`cortex-vault`(`SYNK-ENC-1` 스트리밍·비밀 스캔)를 가속하고 기존 구현과의 동등성은 강제 모드와 자동 모드에서 각각 확인한다.
- `고유학습포집.js`·`게시성과.js`는 정준 페이로드/성과 지문을 시드에 포함해 동일 재시도 멱등성을 유지하면서 재평가 `IDEMPOTENCY_PAYLOAD_MISMATCH` 격리를 원천 차단한다.
- `단순편성실행.mjs`는 빈 대기열 회차를 0토큰 종료하고, 주간 역증류·72시간 카나리·솔리오 격리를 상시 집행한다.
- `살생부검증.mjs`는 SYNK-talk 합본(`L0_스키마.sql`)을 조각 이음이나 그 멱등화 결과와 1바이트까지 같을 때만 건너뛰고(`purge-gate/l0-bundle.mjs`, 디코딩 불가 SQL은 `unreadable_blob` 차단), `--기존동적참조감사됨`을 줄 때만 HEAD와 바이트·모드(`100644`, 비shebang)가 같은 파일의 범용 동적 로더를 뺀다(새 파일·고친 파일·실행 파일·대상 참조는 그대로 차단).
- 기록 마크다운은 `docs/`와 대상 직접 경로 참조가 없는 HEAD 그대로의 `qa/`만 빼고, 점 폴더·지시 문서(`AGENTS`·`CLAUDE`·`SKILL`)·실행 비트·`#!` 본문은 늘 스캔한다.

## 원장을 보내고 검증하는 예약

**주기**

- 매시 :55 / 12시간마다(04:15·16:15) / 매주 일 04:00 KST(12-12 신설·실기 개통, 12-15 사내 `SYSTEM_INTERNAL` 직결·일일 포집 확장·`synk-auto-1` 정책팩 자동 동기화)

**하는 일**

- `원장드레인.mjs`(및 Rust `cortex-ledger`/`net`)가 `~/SYNK_보안/원장스풀`의 사내 포집 레코드를 운영 Supabase `qiwxeddwwnzkwalpsuty` `tier4-drain` Edge Function(`c22` `system_ingest_internal_trace`·`system_ingest_internal_human_diff`, 고객 앱 `engine_source` 물리 차단·기존 9개 RPC 하위 호환 유지)으로 멱등 적재하고, 일일 운영 7개 도구(`최종확인`·`미학맹검`·`sns댓글소통`·`이해도연결`·`시험약화점검`·`팁적용안`·`공모자격확인`)가 무원문(Zero-PII) Fail-Open 궤적을 상시 공급하며, 12시간 주기 `원장스크럽검증.mjs --서버동기화`가 8병렬 스크럽 검증 뒤 4대 고유 엔진 정책팩·매니페스트를 로컬 `~/SYNK_보안/`에 발행하고 `synk-auto-1` `/srv/synk-auto/sovereign/`까지 원자 동기화한다(매주 일 `고유엔진주간증류.mjs`는 드레인·8병렬 스크럽 로컬 발행 뒤 주간 준비도 리포트 `latest.json`을 합산 갱신).
- 끄기 `SYNK_TIER4_TRACE_V1=off`.
- 12-12부터 예약 실행(`--url` 없음)은 보낼 스풀이 비었거나 자격 파일이 없으면 종료 0으로 조용히 건너뛰고(쌓인 조각 수는 아침 점검이 알림), 운영 사본 코드로 돈다.

## 고유 엔진을 내보내고 거두는 판정

**부르는 것**

- 운영 원장은 읽기·검증만 한다.
- 12-15부터 `결정론리허설.mjs`는 사람 검증(`L3_HUMAN`·`synk_human_diffs`) 및 닫힌 내부 규칙 공급자(`INTERNAL_L2_RULE_PROVIDERS`)의 적격 표본만 추출해 4대 고유 엔진(`SYNK-Taste-1`·`SYNK-Fluency-1`·`SYNK-Motif-Policy-1`·`SYNK-Guard-1`) 다중 서명 규칙을 80:20 시간순 분할(엔진 적격 표본 100건↑, 규칙 25건↑, 홀드아웃 일치율 0.98↑, 최근 홀드아웃 5건 불일치 0, 홀드아웃 `confidence` 전파)로 판정하고, 하락 시 서킷 브레이커로 즉시 강등하며 비공개 `~/SYNK_보안/고유엔진_{정책팩,매니페스트}.json`을 심볼릭링크 차단·SHA-256 대조 원자 교체로 발행한 뒤 `--서버동기화` 시 `synk-auto-1` `/srv/synk-auto/sovereign`까지 Fail-Open 동기화한다(`SYNK 코텍스 원장스크럽` 12시간 주기 예약과 `고유엔진주간증류.mjs` 라이브 회차가 매니페스트 24시간 신선도 안에서 갱신).
- 사용 기록이나 관측 범위가 불완전하면 은퇴·삭제를 보류하고, 12-17부터 읽기 전용 `diagnostics`(`retiredNonZeroReads`·`logExpiredGaps`·`fallbackBlockers`)로 보류 원인을 구분한다.

## 판단을 고유 엔진에 먼저 묻기

**부르는 것**

- 12-15부터 `판단모델연결.js`는 졸업된 `~/SYNK_보안/고유엔진_{매니페스트,정책팩}.json`(Linux 서버 폴백 `/srv/synk-auto/sovereign`, 심볼릭링크 거절·`artifact_sha256` 검증·캐시)이 있으면 비원문 `sovereignState`·다중 문항 배치(`1..256`, 2문항↑은 문항별 `sovereignQuestions` 필수·전 문항 적중 시)·선택지 토큰 사상(`sovereignChoiceMap`·`sovereignChoices`)·홀드아웃 확신도(`confidence`)를 지원해 사전 L0 구조 분류 호출부(`팁적용안`, 자유원문 판정·댓글 안전·사적 메일 제외)에서 인프로세스 `synk-sovereign`(0원·<1ms)을 최우선 실행하고, 외부 폴백 시 `sovereign*` 보조 키를 모두 벗긴 채 기존 `resolveDecisionRoute`(`snap`·`gemini-decision`·L2)로 무중단 폴백한다.
- 공개 자료의 무료 경로 만료와 유료 승인, 민감 자료 동의, 예산과 중단 상태를 확인한다.
