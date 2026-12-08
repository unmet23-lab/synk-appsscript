# SYNK Shield: 검증 오픈소스 조합 AI 시대 통합 PC·앱·개인정보·사기 방패

- 상태: 설계중
- 부서: SHIFT
- 크기: 큼
- 차례: 6
- 만든날: 2026-12-09
- 결과:
- 검수:
- 유호님:

## 한 문장

GitHub과 Hugging Face의 상용 안전 오픈소스(MIT·Apache-2.0·BSD-3-Clause)를 메모리 안전한 Rust 코어와 로컬 ONNX 엔진 위에 조합하여, PC 보안(YARA-X·osquery·CAPA)·앱과 AI/MCP 보안(Trivy·OSV-Scanner·Gitleaks·MCP 방화벽)·로컬 개인정보 실시간 방화벽(GLiNER2-PII·한국어 체크섬 익명화)·AI 사기와 딥페이크/계약서 독소조항 방패(c2pa-rs·SigLIP2·Wav2Vec2/AASIST·피싱 블룸필터·RapidOCR)를 Zero-Cloud 로컬 우선으로 통합한 SYNK Shield를 구축한다.

## 근거

- https://github.com/VirusTotal/yara-x : BSD-3-Clause 순수 Rust 악성코드·스크립트 패턴 매칭 엔진으로 메모리 안전성과 고속 로컬 파일 스캔을 동시에 제공한다. (2026-12-09 확인)
- https://github.com/osquery/osquery : Apache-2.0/GPL-2.0 이중 라이선스(Apache-2.0 선택 가능)로 Windows·macOS·Linux의 프로세스·포트·시작앱·브라우저 확장·권한 상태를 표준 SQL로 감사한다. (2026-12-09 확인)
- https://github.com/aquasecurity/trivy : Apache-2.0 올인원 취약점·SBOM 스캐너로 로컬 앱·패키지·의존성 CVE 진단을 지원한다. (2026-12-09 확인)
- https://github.com/gitleaks/gitleaks : MIT 라이선스 비밀키·API 토큰 유출 탐지 표준 규칙 체계를 제공한다. (2026-12-09 확인)
- https://github.com/contentauth/c2pa-rs : Apache-2.0/MIT 순수 Rust C2PA 진위·편집 이력 오프라인 검증 라이브러리다. (2026-12-09 확인)
- https://github.com/protectai/llm-guard : MIT 라이선스 LLM 입출력 프롬프트 인젝션·DLP 가드 도구이며, MCP 보안(`ressl/mcp-firewall` 아키텍처 참조)과 결합해 AI 에이전트 도구 중독을 막는다. (2026-12-09 확인)
- 내부 정본 근거:
  - 유호님 2026-12-09 지시: 4번 SYNK Shield를 일상 사기 방패에서 발전시켜 앱 보안·개인정보 보안·PC 보안까지 GitHub과 허깅페이스 오픈소스를 조합해 제대로 된 통합 프로그램으로 개발 준비.
  - 상세 개발 준비서: `docs/SHIFT/신규5종_20261209/04_SYNK_Shield_설계.md` 및 통합 로드맵 `docs/SHIFT/신규5종_20261209/README.md`.
  - 기존 재사용 자산: `desktop/src/pc-security-audit.cjs`, `pc-startup-audit.cjs`, `solio-mentor-anonymizer.cjs`, `experiences/solo-backup-rust/`(Rust/Tauri 로컬 비밀 금고).

## 참고할 최고 사례

- https://github.com/VirusTotal/yara-x (2026-12-09 확인): 가져올 것은 순수 Rust 기반 메모리 안전 고속 시그니처 스캔 엔진이다. 가져오지 않을 것은 커널 드라이버 기반 침습적 백신 후킹이다.
- https://github.com/osquery/osquery (2026-12-09 확인): 가져올 것은 크로스플랫폼 OS 상태 읽기 전용 SQL 감사 구조(Apache-2.0)다. 가져오지 않을 것은 원격 중앙 서버 강제 전송(SYNK Shield는 100% 로컬 처리)이다.
- https://github.com/protectai/llm-guard (2026-12-09 확인): 가져올 것은 프롬프트 인젝션·PII 유출·비밀키 유출 다층 검사 구조다. 가져오지 않을 것은 무거운 클라우드 프록시 전제다.

## 만들 것

- 상세 설계 정본: `docs/SHIFT/신규5종_20261209/04_SYNK_Shield_설계.md` (1~6절, 오픈소스 10종 채택표 및 GPL/AGPL 배제표 포함).
- **1단계 (PC 보안 + 앱/MCP/비밀키 보안 + 로컬 PII 실시간 방화벽):**
  1. Rust 코어 워크스페이스(`crates/shield-core`, `shield-host`, `shield-pii`, `shield-mcp`): `YARA-X`(BSD-3) 다운로드 스캔, `osquery`(Apache-2.0) + 기존 `pc-security-audit.cjs` 확장 OS 감사, `Gitleaks`(MIT) 비밀키 스캔, `Trivy`/`OSV-Scanner`(Apache-2.0) 앱·프로젝트 CVE 스캔, 로컬 MCP 설정 감사 및 DLP 방화벽 프록시.
  2. 로컬 PII 실시간 방화벽: 한국어 결정적 체크섬·정규식(`solio-mentor-anonymizer.cjs` 계승) + `ort`(Rust ONNX) 기반 `GLiNER2-PII`(Apache-2.0) 0.1초 클립보드/AI 전송 전 탐지 및 원클릭 가명화·복원(세션 휘발 메모리 매핑).
  3. 데스크톱 UI + 솔리오 `점검실 · 내 PC 진단` 브리지 연동, `cargo-deny` + SBOM 라이선스 자동 관문(GPL/AGPL 0건).
- **2단계 (AI 사기 · 피싱 · 딥페이크 · 계약서 독소조항 방패):**
  1. `crates/shield-media`: `c2pa-rs`(Apache-2.0/MIT) 오프라인 진위 확인, 피싱 URL 휴리스틱+공개 위협 피드(`URLhaus`/`OpenPhish`) 오프라인 블룸필터, 모델 카드 라이선스 실사를 통과한 Apache-2.0/MIT `SigLIP2`(이미지)·`Wav2Vec2/AASIST`(음성) 온디맨드 ONNX 로컬 추론.
  2. 한국어 계약서·견적서 로컬 OCR(`RapidOCR`, Apache-2.0) → 로컬 PII 자동 가림 → 표준 독소조항 30종 규칙 판별 및 신호등 3줄 행동 카드(부모님·초보자 큰 글씨 모드 포함).

## 하지 않을 것

- GPL/AGPL 카피레프트 오픈소스(`LuLu`, `OpenSnitch`, `ClamAV`, `Portmaster` 핵심 등)의 본체 직접 링크·임베드
- 사용자 파일, 클립보드, 통화 녹음, 계약서 원문의 무동의 외부 클라우드 전송(Zero-Cloud Local-First 불변)
- 딥페이크 탐지 결과의 100% 단정 표현("진짜/가짜 확정") 또는 사용자 동의 없는 시스템 파일 자동 삭제
- 커널 드라이버 수준의 OS 침습 후킹

## 완료 조건

- [ ] `shield-core`·`shield-host`·`shield-pii`·`shield-mcp`가 합성 악성 YARA 샘플·가짜 비밀키/한국어 PII 100건·악성 MCP 프롬프트 인젝션 샘플을 로컬 오프라인(외부 송신 0바이트 패킷 검증)에서 100% 탐지하고 Rust/Node 단위 시험이 0실패로 통과한다.
- [ ] `cargo-deny` 및 SBOM 라이선스 감사가 채택된 모든 크레이트·사이드카·ONNX 모델의 상용 안전 라이선스(MIT·Apache-2.0·BSD-3-Clause)를 검증하고 GPL/AGPL·미검증 약관 0건을 통과한다.
- [ ] 단독 데스크톱 UI와 솔리오 점검실 연동 화면이 신호등(안전/주의/위험)·원인 한 줄·행동 한 줄 카드를 확정 문구표대로 표시하고, 1440/390 실기 QA에서 가로 넘침·콘솔 오류 0건을 통과한다.
- 검수 행: 고객 화면 + 백엔드

## 재는 값

- 측정 경로: /shield/ (SYNK Shield 데스크톱 앱 및 솔리오 점검실 `내 PC 진단` 통합 화면)
- 들어올 길: SYNK Shield 단독 앱 실행 및 솔리오 PC 앱 점검실 `내 PC 진단` / 커스텀 목록 `SYNK Shield`
- 핵심 행동: 원클릭 PC·앱·MCP 종합 보안 점검 완료, 클립보드 PII 가명화 붙여넣기 1회 실행, 의심 파일·링크 신호등 판정 완료
- 14일 목표: 로컬 PII 탐지 지연 150ms 이하, 외부 무단 패킷 송신 0바이트, 라이선스 위반 0건, 정상 파일 YARA 오탐률 0.1% 미만
- 확인 명령: `cargo test --manifest-path experiences/synk-shield/Cargo.toml && node --test tests/synk-shield-bridge.test.mjs`

## 기록

- 2026-12-09 03:34 기획 · 네온: 설계중 — 직접사유 「유호님 2026-12-09 지시: 4번 SYNK Shield를 앱 보안·개인정보 보안·PC 보안까지 GitHub·허깅페이스 오픈소스 조합으로 제대로 확장 개발 준비」 새로 만듦
