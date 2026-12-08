# SYNK Shield 초기 정밀 설계서 (Wave B — v0.1 초안)

> **문서 성격:** 구현 착수 전 유호님 방향 확인 및 3사 사전 설계 검토(Claude Fable 5.2, GPT 6.2 아스트라, 카본) 투입용 초기 정밀 설계서 (코드 미구현 단계)
> **작성일:** 2026-12-09 | **작성자:** Gemini 네온 (오케스트레이터)
> **대상 오리진 판:** `261209-SHIFT-synk-shield-suite` (상태: `설계중`, 크기: `큼`, 차례: `6`)
> **상위 문서:** [SYNK 본질](../../오리진/본질.md), [신규 5종 통합 로드맵](README.md), [기존 개발 준비서](04_SYNK_Shield_설계.md)

---

## 0. 3줄 한계 잣대 (구현 전 고정 기준선)

1. **막을 위협 (반드시 막아야 할 P0, P1):**
   - **사용자 자료의 무단 외부 유출:** 파일, 클립보드, 비밀키, 프로젝트 패키지 목록, MCP 대화, 통화 녹음, 계약서 원문이 외부 서버로 1바이트라도 전송되거나 디스크와 디버그 로그에 평문으로 남는 사고(컴파일 타임 네트워크 크레이트 배제 + RAM 전용 `zeroize` 매핑표 + `AUTH_CHANGED` 즉시 소거).
   - **보안 도구의 역공격 및 오동작:** Zip Bomb과 초대형 파일 OOM, 심볼릭 링크 및 Windows 리파스 포인트 탈출, 격리 파일 실수 실행, 비밀번호 관리자 클립보드 훔쳐보기, 로컬 MCP 프록시 DNS Rebinding 및 도구 설명 변조(Rug Pull), 서명 검증 없는 룰과 ONNX 모델 로드, 사용자 동의 없는 파일 자동 삭제.
   - **상용 배포 라이선스 오염:** GPL, AGPL, 비상업 전용 피드(OpenPhish 무료 피드 등), 비표준 기업 제한 약관 모델이 본체, 룰 팩, 취약점 DB, ONNX 가중치에 섞여 배포되는 법적 결함(`cargo-deny` + SBOM + 모델/룰 매니페스트 자동 차단).
2. **1단계 프리런치(T0, T1) 제외 이론 경계 (P2 후속 기록 대상):**
   - 커널 드라이버 수준(Windows Minifilter, macOS Endpoint Security)의 실시간 파일 I/O 선점 차단 및 침습적 백신 후킹(유저랜드 안전 아키텍처 유지, OS 기본 Defender와 공존).
   - 동일 PC 로컬 관리자 권한을 이미 탈취한 악성코드의 메모리 덤프 및 파일시스템 TOCTOU 공격.
   - 1단계에서의 단독 앱 별도 배포 및 모바일(iOS/Android) 공유 시트 확장(2단계 범위).
   - 딥페이크 탐지 모델의 100% 진위 판정 보장(2단계 도입 시에도 단정 표현 코드 금지 + C2PA 서명 유무와 사람 교차 확인 안내 의무화).
3. **실패 동작 (Fail-Closed):**
   - 네이티브 애드온 SHA-256 불일치, 서명 매니페스트 검증 실패, 리파스 포인트 및 비허용 경로, 스캔 타임아웃 초과, 계정 전환(`AUTH_CHANGED`), 라이선스 감사 불일치 시 조용히 통과시키거나 자동 삭제하지 않고 명시적 오류 코드와 사람 한국어 안내로 중단하며, 기존 OS 설정과 사용자 파일을 1바이트도 훼손하지 않는다.

---

## 1. 제품 전략과 배포 형태: 「솔리오 하나로 통합」 후 2단계 확장

기존 [개발 준비서](04_SYNK_Shield_설계.md)는 1단계부터 단독 Tauri 앱과 솔리오 브리지를 동시에 짓는 안을 잡았으나, 유호님이 업무 백업 통합 당시 확정하신 원칙(「프로그램 따로 관리하면 조잡하잖아, 솔리오 하나로 전부 가능하게 통합해 줘」, `SOLIO_ONE_CLIENT.md`)과 배포 효율을 반영해 **단일 공유 Rust 코어 + 2단계 껍질 전략**으로 정리한다.

| 구분 | 1단계 (Wave B 핵심 출시) | 2단계 (일상 사기 확장 및 일반인 배포) |
|---|---|---|
| **사용자 입구** | **솔리오 PC 앱 통합** (`점검실 > 내 PC 진단` 상위 업그레이드 + `커스텀 > SYNK Shield` 전용 방 + 트레이 백그라운드 토글) | 솔리오 통합 유지 + **부모님과 일반인용 단독 경량 앱** (`신호등 1화면 큰 글씨 모드`) + 모바일 공유 시트 확장 |
| **코어 공유** | `experiences/synk-shield/` 순수 Rust 워크스페이스 + N-API 애드온(`synk-shield-win-x64.node`) + 헤드리스 CLI(`synk-shield-cli`) | **1단계 Rust 코어를 100% 그대로 재사용**하고 얇은 단독 껍질(Tauri 2)과 `shield-media` 크레이트만 추가 |
| **배포 및 서명** | 기존 솔리오 3-OS 빌드, Ed25519 운영 키 서명, 자동 업데이트 파이프라인 그대로 재사용 | 독립 설치본 빌드 및 코드 서명 추가 |
| **설치본 증량** | 기본 ~15MB 이내 (순수 Rust 규칙, YARA-X, PC/MCP/비밀키/한국어 PII) | 선택 ONNX 모델 팩 및 오프라인 DB는 사용자 요청 시 서명 검증 후 온디맨드 내려받기 |

### 기존 SYNK 코드 자산과의 계승 경계

| 기존 자산 경로 | 현재 역할 | SYNK Shield에서의 계승 방식 |
|---|---|---|
| `desktop/windows-pc-audit/` (`pc-audit-win-x64.node`, 584KB) | Win32/COM/WinRT 직접 호출로 방화벽, BitLocker, 포트, 화면잠금, 절전, 시작앱, Authenticode 서명 고속 점검 | 기존 6종 + 시작앱 점검은 그대로 유지하고, `shield-host`가 Windows Defender 상태, 브라우저 확장 권한, 다운로드 폴더 감시, `YARA-X` 스캔을 상위 계층으로 통합 |
| `desktop/src/pc-security-audit.cjs`, `pc-startup-audit.cjs` | PowerShell 폴백 포함 OS 보안 점검과 시작프로그램 감사 | 100% 하위 호환 유지. `SYNK_SHIELD_NATIVE=0` 또는 애드온 무결성 실패 시 기존 점검 결과만이라도 안전하게 표시 |
| `desktop/renderer/solio-mentor-model.mjs`, `desktop/src/solio-mentor-anonymizer.cjs` | 한국어 9종 결정적 PII 익명화 및 안정 ID 생성 | 9종 규칙과 체크섬 로직을 `shield-pii`(Rust)로 패리티 포팅하고, Wave A `SYNK Proof`의 충돌 방지 센티넬(`⟪PII:종류:번호⟫`) 규격과 호환 유지 |
| `experiences/solo-backup-rust/` | DPAPI/Keychain 로컬 비밀 보호, 부모 프로세스 확인, Electron 퓨즈 및 신뢰 경계 | 격리 금고 키 보호, N-API 무결성 핀, 비파괴 확인 대화 상자 원칙을 동일 기준으로 계승 |
| `desktop/renderer/pc-audit-model.mjs`, `solio-custom-menu.mjs` | 점검실 진단 순수 모델 및 커스텀 목록 카탈로그 | `checkup` 그룹에 `shield`(`SYNK Shield`) 등록 및 `내 PC 진단`에서 Shield 종합 점검으로 자연스럽게 확장 |

---

## 2. 오픈소스, 룰, AI 모델 라이선스 실사 및 스택 확정표

2026-12-09 실사 결과, 기존 준비서(`04_SYNK_Shield_설계.md`)에서 **상용 배포 시 법적 충돌이나 비대화 위험이 있는 4가지 항목**을 확인해 아래처럼 교정한다.

### 2.1 준비서 초안 대비 핵심 교정 4건

1. **OpenPhish Community Feed 배제 (P0 라이선스 교정):** OpenPhish 무료 커뮤니티 피드는 약관상 **비상업(개인, 학술) 전용**이며 상용 보안 제품 탑재가 금지되어 있다. 이를 완전 제외하고 상용 자유 이용이 확인된 **URLhaus (CC0 1.0)**, **ThreatFox (CC0 1.0)**, **Phishing.Database (MIT)** 조합으로 교체한다.
2. **YARA 엔진과 룰 팩 라이선스 분리 (P0 라이선스 교정):** `VirusTotal/yara-x` 엔진은 `BSD-3-Clause`로 상용 안전하지만, 시중 유명 YARA 룰 팩 가운데 `Yara-Rules/rules`는 **GPLv2**이고 `Neo23x0/signature-base`는 **DRL 1.1**(상용 허용이나 결과 화면과 리포트에 저자 출처 표기 의무)이다. 따라서 1단계 기본 룰은 **MIT 라이선스(`ReversingLabs/reversinglabs-yara-rules`) + 자체 작성 스크립트 및 인포스틸러 룰(Apache-2.0)**로 출발하고, DRL 1.1 룰을 추후 추가할 경우 UI 출처 표기를 코드로 강제한다.
3. **GLiNER PII 모델의 라이선스 특정 (P1 라이선스 교정):** 일부 `gliner-pii` 파생 모델은 `NVIDIA Open Model License`를 따른다. 순수 상용 안전을 위해 **Apache-2.0이 확인된 `urchade/gliner_multi_pii-v1`**(또는 모델 카드 실사를 마친 Apache-2.0/MIT 양자화본)만 선택 ONNX 팩으로 허용한다. 또한 1단계 기본 설치본은 모델 다운로드 없이도 지연 5ms 이내로 작동하는 결정적 한국어 9종 + 체크섬 + Gitleaks 규칙 엔진을 기본으로 둔다.
4. **1단계 무거운 외부 바이너리 다이어트 (아키텍처 경량화):** `osquery`(40~60MB C++), `CAPA`(40MB+ Python), `Trivy`(80MB+ Go)를 1단계에 한꺼번에 동봉하면 설치본이 200MB를 넘고 유지 표면이 급증한다. 1단계는 이미 검증된 **584KB Rust Win32 N-API 확장 + 순수 Rust 브라우저 확장 스캐너 + 순수 Rust Lockfile 파서와 오프라인 OSV DB(CC-BY-4.0)**로 경량 완결하고, `CAPA`와 `osquery`는 필요 시 2단계 온디맨드 정밀 분석 팩으로 미룬다.

### 2.2 확정 오픈소스 및 모델 조합표 (전수 상용 안전 확인)

| 단계 | 방패 층 | 맡는 기능 | 채택 대상 | 출처 | 확인 라이선스 | 결합 및 실행 방식 |
|---|---|---|---|---|---|---|
| **1단계 기본** | PC 보안 | 악성코드, 스크립트, 인포스틸러 고속 스캔 | **YARA-X** (`VirusTotal/yara-x`) + **ReversingLabs YARA Rules** + 자체 룰 | GitHub | **BSD-3-Clause** (엔진) / **MIT · Apache-2.0** (룰) | Rust 크레이트 직접 내장, 오프라인 100% |
| **1단계 기본** | PC 보안 | OS 설정, 포트, 시작앱, Defender, 브라우저 확장 감사 | 기존 **`synk-pc-audit`** (Rust Win32 N-API) 확장 + 자체 브라우저 확장 스캐너 + **`notify`** | 내부 / crates.io | **자체 / Apache-2.0 · CC0** | 순수 Rust 유저랜드 읽기 전용 감사 + 다운로드 폴더 감시 |
| **1단계 기본** | 앱 · 비밀키 | 프로젝트, `.env`, 설정파일, 클립보드 API 키와 토큰 탐지 | **Gitleaks** (`gitleaks/gitleaks`) 규칙 체계 포팅 + Wave A 정밀 패턴 | GitHub | **MIT** | Rust `regex` 크레이트(선형 시간, ReDoS 방지) + Shannon 엔트로피 |
| **1단계 기본** | 앱 · CVE | 로컬 프로젝트 의존성 취약점 오프라인 스캔 | 자체 Rust Lockfile 파서 + **OSV.dev** 오프라인 DB (경량 SQLite/인덱스) | GitHub / OSV | **Apache-2.0** (도구) / **CC-BY-4.0** (DB) | 사용자 패키지 목록 외부 전송 0바이트, 서명된 오프라인 DB만 매칭 |
| **1단계 기본** | AI · MCP | MCP 설정 감사, Rug Pull 핀닝, 로컬 DLP 프록시 | 자체 Rust **`shield-mcp`** (정적 스캐너 + `stdio` 래퍼 + 로컬 프록시) + 규칙 기반 인젝션 탐지 | 자체 | **자체** | `stdio` 기본(포트 미개방), 도구 설명 SHA-256 핀닝 |
| **1단계 기본** | 개인정보 | 한국어 9종 PII + 금융 체크섬 실시간 탐지 및 가명화 | 기존 `solio-mentor-model.mjs` 9종 Rust 포팅 + **Presidio** 체크섬 규칙 참조 | 내부 / GitHub | **자체 / MIT** | CPU < 5ms, RAM `zeroize` 휘발 매핑, 비밀번호 관리자 자동 예외 |
| **1단계 선택 팩** | 개인정보 (AI) | 문맥 기반 한국어 실명, 가족, 건강, 자유서술 PII 탐지 | **`urchade/gliner_multi_pii-v1`** (INT8 ONNX 양자화) + **`ort`** | Hugging Face / crates.io | **Apache-2.0** / **MIT · Apache-2.0** | 사용자 Opt-in 시 서명 검증 후 로컬 내려받기, 100% 오프라인 추론 |
| **1단계 선택 팩** | AI · MCP (AI) | 간접 프롬프트 인젝션 정밀 분류 | **`ProtectAI/deberta-v3-base-prompt-injection-v2`** (ONNX) + **`ort`** | Hugging Face | **Apache-2.0** | 사용자 Opt-in 시 로컬 MCP 프록시 정밀 모드에 연결 |
| **2단계** | 사기 · 진위 | 사진, 영상, 음성 C2PA 진위 및 AI 생성 이력 검증 | **`c2pa-rs`** (`contentauth/c2pa-rs`) | GitHub | **Apache-2.0 / MIT** | 순수 Rust 크레이트 직접 내장, 오프라인 검증 |
| **2단계** | 사기 · 피싱 | 악성 URL, 스미싱 도메인 오프라인 판별 | **URLhaus** + **ThreatFox** + **Phishing.Database** 블룸필터 + 호모그래프 규칙 | abuse.ch / GitHub | **CC0 1.0** / **MIT** | 서명된 오프라인 블룸필터 단방향 갱신, 조회 URL 외부 전송 0바이트 |
| **2단계** | 사기 · 딥페이크 | 이미지/영상 및 음성 딥페이크 로컬 신호 판별 | **`google/siglip2-*`** 계열 (이미지) / **`W2V2-AASIST`** 계열 (음성) | Hugging Face | **Apache-2.0** / **MIT** (체크포인트별 최종 실사 필수) | 온디맨드 ONNX 내려받기, 단정 문구 금지 + 교차 확인 안내 강제 |
| **2단계** | 사기 · 계약서 | 한국어 계약서, 견적서 로컬 OCR 및 독소조항 판별 | **RapidOCR** (PaddleOCR PP-OCR 기반 ONNX) + 자체 표준계약 30종 규칙 | GitHub | **Apache-2.0** | 로컬 OCR → `shield-pii` 자동 가림 → 30종 위험 규칙 판별 |

### 2.3 영구 배제 목록 및 CI 자동 차단 관문

- **본체 링크, 임베드, 번들 영구 금지:** `LuLu`(GPLv3), `OpenSnitch`(GPLv3), `ClamAV`(GPLv2), `Portmaster` 핵심(AGPL/GPL), `Yara-Rules/rules`(GPLv2), `OpenPhish Community Feed`(비상업 전용), 비표준 기업 제한 약관이 붙은 미검증 HF 체크포인트.
- **CI 라이선스 관문 (구현 시 필수):**
  - `cargo-deny` (`deny.toml`)로 허용 라이선스 화이트리스트(`MIT`, `Apache-2.0`, `BSD-2-Clause`, `BSD-3-Clause`, `ISC`, `Unicode-3.0`, `Zlib`, `CC0-1.0`) 외 1건이라도 섞이면 빌드 즉시 실패.
  - `assets/licenses/SBOM.json`에 모든 크레이트, 룰 팩, 오프라인 DB, ONNX 모델의 저장소 URL, 커밋/버전, 확인 라이선스, SHA-256 해시를 기록해 단위 시험으로 교차 대조.

---

## 3. 전체 아키텍처와 컴파일 타임 Zero-Cloud 강제

보안 도구의 가장 강한 신뢰 근거는 "말로만 안 보낸다"가 아니라 **코어 코드에 네트워크 전송 능력 자체가 존재하지 않는 구조**다.

```mermaid
flowchart TD
    subgraph UI["솔리오 PC 앱 (1단계 통합) / 단독 경량 앱 (2단계)"]
        A1["점검실 내 PC 진단 확장"]
        A2["SYNK Shield 전용 방"]
        A3["트레이 클립보드 및 다운로드 가드"]
    end

    subgraph IPC["Electron Main 신뢰 경계 (desktop/src/shield-bridge.cjs)"]
        B1["IPC 화이트리스트 + AUTH_CHANGED 감시"]
        B2["SHA-256 무결성 핀 검증 로더"]
    end

    subgraph CORE["Zero-Cloud Rust 코어 (네트워크 크레이트 0개 컴파일 타임 금지)"]
        C1["shield-core: 통합 신호등 판정기 + 격리 금고 .synkq + 보안 경계"]
        C2["shield-host: PC 감사 + Defender + 브라우저 확장 + 다운로드 YARA-X"]
        C3["shield-pii: 한국어 9종 + 체크섬 + RAM zeroize + 선택 ONNX"]
        C4["shield-vuln: Gitleaks 비밀키 + Lockfile 파서 + 로컬 OSV DB"]
        C5["shield-mcp: AI/MCP 설정 감사 + Rug Pull 핀닝 + stdio DLP 프록시"]
        C6["shield-media (2단계): c2pa-rs + 피싱 블룸 + 딥페이크 + RapidOCR"]
    end

    subgraph UPD["격리 단방향 업데이터 (shield-updater)"]
        D1["Ed25519 서명 매니페스트 검증"]
        D2["SHA-256 해시 대조 + 원자 교체"]
        D3["단방향 수신: YARA 룰 / OSV DB / 피싱 블룸 / 선택 ONNX"]
    end

    UI --> B1
    B1 --> B2
    B2 -->|"비동기 전용 OS 스레드 runAsync"| C1
    C1 --> C2
    C1 --> C3
    C1 --> C4
    C1 --> C5
    C1 -.->|"2단계 활성화"| C6
    D3 --> D1 --> D2 -->|"로컬 읽기 전용 번들"| CORE
```

### 3.1 Rust 워크스페이스 폴더 구조 (`experiences/synk-shield/`)

```text
experiences/synk-shield/
├── Cargo.toml                  # Rust 워크스페이스 정본
├── deny.toml                   # cargo-deny 상용 안전 라이선스 화이트리스트
├── crates/
│   ├── shield-core/            # 공통 신호등 판정 스키마, 격리 금고(.synkq), 파일 안전 경계(리파스/크기/ZipBomb), 오류 코드
│   ├── shield-host/            # Windows/macOS OS 확장 감사, 브라우저 확장 감사, 다운로드 감시 + YARA-X
│   ├── shield-pii/             # 한국어 9종 결정적 익명화, 금융 체크섬, 충돌방지 센티넬, zeroize RAM 매핑, 선택 ort GLiNER
│   ├── shield-vuln/            # Gitleaks 규칙 포팅(비밀키) + Lockfile 파서 + 오프라인 OSV SQLite/인덱스 매칭
│   ├── shield-mcp/             # AI 도구 MCP 설정 스캐너, 도구 설명 SHA-256 핀닝, 로컬 stdio/HTTP DLP 프록시
│   ├── shield-media/           # (2단계) c2pa-rs, 피싱 블룸필터, SigLIP2/AASIST ONNX, RapidOCR, 독소조항 30종
│   ├── shield-updater/         # 네트워크 허용 유일 크레이트: Ed25519 서명 번들 단방향 내려받기 및 원자 교체
│   ├── shield-napi/            # 솔리오 Electron용 N-API 애드온 (전용 OS 스레드 runAsync, MAX_INFLIGHT=8, panic 격리)
│   └── shield-cli/             # 헤드리스 CLI (MCP stdio 래퍼 실행, CI 라이선스/패킷/탐지 자동 검증용)
├── rules/                      # MIT/Apache-2.0 기본 YARA 룰, Gitleaks 규칙 JSON, 독소조항 규칙(2단계)
└── tests/                      # 합성 악성 EICAR/YARA, 가짜 PII/비밀키 100건, 악성 MCP 인젝션, Zip Bomb/리파스 회귀 시험
```

### 3.2 네트워크 격리 검증 규칙 (Zero-Cloud 증명)

- `shield-core`, `shield-host`, `shield-pii`, `shield-vuln`, `shield-mcp`, `shield-media` 6개 크레이트의 `Cargo.toml`에는 `reqwest`, `hyper`, `ureq`, `curl`, `tokio::net::TcpStream` 등 외부 발신 의존성을 두지 않는다(`shield-mcp` 선택 HTTP 모드도 오직 `127.0.0.1` 루프백 바인딩만 허용).
- CI 자동 시험에서 `cargo tree -p shield-core -p shield-host -p shield-pii -p shield-vuln` 출력에 HTTP 클라이언트 크레이트가 0건임을 검사하고, 오프라인 스캔 E2E 실행 중 외부 소켓 송신 0바이트를 검증한다.

---

## 4. 1단계 4대 모듈 상세 설계

### 4.1 모듈 A — PC 보안 관제, 다운로드 방어, 격리 금고 (`shield-host`, `shield-core`)

1. **통합 원클릭 PC 건강 감사 (목표 10초 이내):**
   - 기존 `pc-security-audit.cjs` 6종(방화벽, BitLocker/FileVault, 보안 업데이트, 외부 리스닝 포트, 화면 잠금, 자동 절전) + `pc-startup-audit.cjs`(시작 프로그램 및 Authenticode 서명) 결과를 그대로 흡수한다.
   - 여기에 2가지를 읽기 전용으로 추가한다.
     - **OS 기본 백신 상태 조회:** Windows Security Center(WMI/Win32 API)에서 Windows Defender 실시간 보호 켜짐 여부와 정의 최신 일자만 읽기 전용 확인(충돌 없이 공존).
     - **브라우저 확장 과다 권한 감사:** Chrome, Edge, Whale, Brave 로컬 프로필의 `Extensions/*/manifest.json`만 읽기 전용으로 훑어, `<all_urls>` + `cookies` + `webRequest`/`scripting` + `nativeMessaging` 조합처럼 민감 권한을 과도하게 쥔 미검증 확장만 추려 경고한다(브라우저 방문 기록이나 쿠키 본문은 1바이트도 읽지 않음).
2. **다운로드 폴더 실시간 감시 + `YARA-X` 스캔:**
   - 사용자 `다운로드` 폴더(및 사용자가 명시 추가한 폴더)에 실행 가능 파일(`.exe`, `.msi`, `.bat`, `.cmd`, `.ps1`, `.vbs`, `.js`, `.hta`, `.lnk`, `.scr`, `.dll`, `.dmg`, `.pkg`, `.sh`) 또는 압축 파일(`.zip`)이 새로 생성되거나 쓰기 완료되면 `YARA-X`로 자동 스캔한다.
   - **안전 스캔 5대 상한 (역공격 차단):**
     1. 단일 파일 읽기 상한 `64 MiB`(초과 파일은 PE 헤더와 앞뒤 청크만 검사 후 `용량 제한으로 부분 검사됨` 표시).
     2. Windows 리파스 포인트(`FILE_ATTRIBUTE_REPARSE_POINT`), 심볼릭 링크, UNC 네트워크 경로(`\\server\...`), 예약 장치명(`CON`, `NUL` 등) 즉시 차단(`UNSAFE_PATH`).
     3. `.zip` 아카이브는 중첩 깊이 최대 `2`, 해제 누적 크기 `64 MiB`, 압축비 `100:1` 초과 시 즉시 중단 후 `ZIP_BOMB_SUSPECT` 주의 경고.
     4. 파일당 스캔 타임아웃 `5,000 ms`, 동시 워커 최대 `2`스레드(CPU 점유 억제).
     5. 스캔 전 파일 핸들을 1회 열어 해시와 YARA-X 검사를 동일 핸들에서 수행.
3. **비파괴 원칙 및 격리 금고 (`.synkq`):**
   - 어떤 위험 파일도 사용자 클릭 없이 자동 삭제하지 않는다.
   - 사용자가 `안전하게 격리하기`를 누르면 `%LOCALAPPDATA%\SYNK\Shield\quarantine\`(사용자 단독 ACL) 아래로 원자 이동하되, 파일 본문을 **고정 헤더 + 랜덤 키 기반 ChaCha20 비실행 컨테이너(`<uuid>.synkq`)**로 감싸고 메타데이터(원래 경로, SHA-256, 탐지 룰, 격리 시각)를 별도 JSON에 기록한다.
   - 복원 시 원래 부모 디렉터리가 리파스 포인트로 바뀌지 않았는지 재검증하고, 원본 파일이 이미 있으면 덮어쓰지 않고 확인을 요청한다.

### 4.2 모듈 B — 비밀키, 앱 CVE, AI 도구 및 MCP 보안 가드 (`shield-vuln`, `shield-mcp`)

1. **로컬 폴더 및 설정 비밀키 스캔 (`Gitleaks` MIT 규칙 포팅):**
   - 기존 솔리오 `pcHygiene`은 파일 이름과 크기만 봤으나, 사용자가 선택한 작업 폴더나 `.env`, 셸 설정, AI 설정 파일 안의 실제 API 키(`sk-`, `ghp_`, `github_pat_`, `AIza`, `AKIA`, 개인키 PEM, `Bearer`, `xoxb-` 등)를 Rust 선형 정규식과 Shannon 엔트로피로 고속 탐지한다.
   - Wave A에서 검증된 비오탐 가드(`sk-telecom-...`, `mask-icon`, `task-list` 통과)를 적용하고, **결과 화면과 로그에는 비밀키 앞 4자리와 뒤 2자리만 마스킹 표시(`sk-pr••••9a`)**해 2차 유출을 막는다.
2. **오프라인 앱 및 프로젝트 취약점(CVE) 스캔:**
   - 사용자가 지정한 프로젝트 폴더의 `package-lock.json`, `pnpm-lock.yaml`, `Cargo.lock`, `requirements.txt`, `poetry.lock`, `go.sum`을 순수 Rust로 파싱한다.
   - **Zero-Cloud 핵심:** 패키지 목록을 OSV API로 보내지 않고, `shield-updater`가 단방향으로 내려받아 Ed25519 검증을 마친 **로컬 오프라인 OSV 인덱스(CC-BY-4.0)**와 기기 내부에서만 매칭한다. `Critical`과 `High` 등급만 추려 "지금 업데이트해야 할 항목 N개"로 정리한다.
3. **AI 도구 및 MCP 설정 정적 감사기 (SYNK만의 차별화 무기):**
   - PC에 설치된 주요 AI 도구 설정 파일(Claude Desktop, Codex, Cursor, Windsurf, Antigravity, 솔리오)을 읽기 전용으로 탐지해 다음 4가지를 검사한다.
     1. **평문 비밀키 노출:** `env` 또는 `args`에 하드코딩된 API 키와 토큰.
     2. **과도한 파일시스템 권한:** `.ssh`, `.aws`, `.gnupg`, 브라우저 `User Data`/`Login Data`, `C:\Windows`, 루트(`/`, `C:\`) 직접 마운트 또는 인자 전달.
     3. **무버전 원격 실행 공급망 위험:** `npx -y <패키지>` 또는 `uvx <패키지>`처럼 버전 해시 고정 없이 매번 외부 최신 코드를 내려받아 실행하는 항목.
     4. **MCP 도구 중독(Tool Poisoning) 및 Rug Pull 탐지:** 연결된 MCP 서버가 제공하는 `tools/list`의 이름, 설명(`description`), 입력 스키마를 정규화해 SHA-256 해시로 로컬 핀닝한다.
        - **정적 인젝션 검사:** 설명문 안의 숨은 유니코드 제어 문자(Zero-Width, Unicode Tag `U+E0000..U+E007F`), `<IMPORTANT>`, `ignore previous instructions`, 민감 파일(`.env`, `.ssh`) 읽기 후 다른 인자로 전달 유도 패턴 탐지.
        - **Rug Pull 감지:** 이전에 사용자가 승인한 도구 해시와 오늘 받은 도구 해시가 달라지면 즉시 `위험(도구 설명이 몰래 변경됨)` 경보를 띄우고 실행을 보류한다.
4. **로컬 MCP 보안 프록시 (`shield-mcp` CLI 래퍼, 선택 활성화):**
   - **기본 방식 (`stdio` 래핑):** 네트워크 포트를 아예 열지 않고, 기존 MCP 서버 실행 명령 앞에 `synk-shield-cli mcp-wrap -- <원래 명령>` 형태로 끼워 넣어 JSON-RPC 요청과 응답만 검사한다.
   - **HTTP MCP 모드 (필요 시):** 반드시 `127.0.0.1` 루프백 전용 + 프로세스 시작 시 생성되는 256비트 랜덤 `Authorization: Bearer` 토큰 + `Origin`/`Host` 엄격 검증(브라우저 DNS Rebinding 차단).
   - **양방향 검사:** 도구 호출 인자와 도구 반환값 모두에서 ① 비밀키 및 PII 유출(DLP — 차단 또는 가명화), ② 간접 프롬프트 인젝션 패턴(기본 규칙 + 선택 ONNX `ProtectAI/deberta-v3-base-prompt-injection-v2`)을 검사한다.

### 4.3 모듈 C — AI 시대 개인정보(PII) 실시간 방화벽 (`shield-pii`)

1. **2층 하이브리드 탐지 엔진:**
   - **1층 (기본 내장, 0MB 다운로드, 지연 < 5ms):** 한국어 9종 결정적 정규식 + 유효성 체크섬(주민등록번호/외국인등록번호 날짜 및 검증 자리, 사업자등록번호 10자리 가중치 체크섬, 법인등록번호 체크섬, 신용카드 Luhn 체크섬, 국내 주요 은행 계좌 패턴, 휴대전화/유선전화, 이메일, 도로명/지번 주소, 회사명/대표명) + `Gitleaks` API 키 패턴.
   - **2층 (선택 ONNX 팩, 목표 지연 150ms 이하):** 사용자가 `문맥 개인정보 정밀 감지`를 켜면 `urchade/gliner_multi_pii-v1`(Apache-2.0) INT8 ONNX를 `ort`로 로컬 CPU 실행해 문장 속 실명, 가족 관계, 병원/건강 정보, 급여 등 비정형 민감 정보까지 잡아낸다.
2. **클립보드 실시간 방패의 3대 프라이버시 철칙:**
   - **비밀번호 관리자 절대 존중:** Windows 클립보드 포맷에 `Clipboard Viewer Ignore`, `ExcludeClipboardContentFromMonitorProcessing`, `CanIncludeInClipboardHistory`(값 `0`)가 포함되어 있거나 macOS `org.nspasteboard.ConcealedType`/`TransientType`이 붙어 있으면 **내용을 1바이트도 읽지 않고 즉시 건너뛴다.**
   - **자동 변조 금지 (사용자 주도 가명화):** 복사한 텍스트에서 민감 정보가 감지되면 클립보드를 몰래 바꾸지 않고, 화면 구석에 5초간 비차단 1줄 배너(`개인정보 3건 감지됨 — 가리고 붙여넣기`)만 띄운다. 사용자가 버튼이나 단축키(`Ctrl+Shift+V` 또는 지정 단축키)를 누를 때만 Wave A 호환 센티넬(`⟪PII:주민번호:1⟫`, `⟪PII:계좌:1⟫`)로 치환해 붙여넣는다.
   - **RAM 휘발 매핑 및 자동 제로화:** 원문과 가명 토큰의 대응표는 오직 프로세스 메모리(`zeroize` 크레이트)에만 보관하며 디스크와 로그에 절대 쓰지 않는다. **기본 15분 TTL 만료, 화면 잠금, 솔리오 로그아웃, 계정 전환(`AUTH_CHANGED`), `가명 기록 즉시 비우기` 클릭 시 메모리를 즉시 0으로 덮어쓴다.** AI가 돌려준 답을 복사했을 때 `원래 값으로 되돌리기`를 누르면 센티넬 무결성을 검증한 뒤 원래 값으로 안전하게 복원한다.
3. **솔리오 및 모티프 단일 출구 연동:**
   - `SYNK 본질`의 최소 자료 모양 4원칙 중 「외부 AI 단일 출구 민감 원사실 기본 차단」의 로컬 검사 엔진 역할을 `shield-pii`가 공통 담당해, `SYNK Proof`, `SYNK Think`, `솔리오`, `SYNK 모티프`의 개인정보 보호 품질이 한 번에 올라간다.

### 4.4 모듈 D — 2단계 예정: 일상 AI 사기, 딥페이크, 계약서 독소조항 방패 (`shield-media`)

1단계 코어가 안정화된 뒤 Wave B-2에서 추가하는 범위다. 1단계에서 데이터 스키마와 신호등 카드 구조만 미리 맞춰 두어 매끄럽게 붙인다.

- **피싱 링크 및 스미싱 문자 감별:** 로컬 호모그래프(유니코드 위장 문자), 유사 브랜드 도메인 편집 거리(택배사, 은행, 정부기관 사칭), 단축 URL 경고 + `URLhaus`(CC0), `ThreatFox`(CC0), `Phishing.Database`(MIT) 기반 오프라인 블룸필터.
- **미디어 진위 및 딥페이크 신호 확인:** `c2pa-rs`(Apache-2.0/MIT)로 사진, 영상, 음성의 콘텐츠 자격 증명 서명 및 AI 생성 이력을 오프라인 확인하고, 온디맨드 ONNX(`google/siglip2-*` Apache-2.0, `W2V2-AASIST` MIT 체크포인트 최종 실사본)로 합성 의심 신호를 계산한다. **코드 레벨에서 `"진짜입니다"` / `"가짜입니다"` 단정 문구 출력을 원천 금지**하고, 항상 `합성 의심 신호` 수준과 `공식 대표번호 또는 가족에게 직접 확인` 행동 한 줄을 함께 띄운다.
- **한국어 계약서 독소조항 점검:** 로컬 `RapidOCR`(Apache-2.0)로 PDF와 촬영 사진에서 텍스트 추출 → `shield-pii`로 당사자 실명, 주민번호, 계좌 자동 가림 → 표준 하도급, 용역, 임대차 독소조항 30종 로컬 규칙 판별(지체상금 과다, 일방적 해지, 포괄적 저작권 귀속, 자동 연장 등). 사용자가 명시적으로 `개인정보 가린 뒤 심층 분석`을 눌렀을 때만 가명화된 텍스트를 단일 출구로 보낸다.
- **부모님과 초보자용 단독 앱 및 `신호등 1화면 큰 글씨 모드`:** 의심 문자, 링크, 녹음, 사진을 한 칸에 던져 넣으면 신호등 1개 + 이유 한 줄 + 지금 할 행동 한 가지만 크게 보여 주는 초간편 모드.

---

## 5. 최소 자료 모양 4원칙, IPC 계약, UI 구조 및 확정 문구표

### 5.1 최소 자료 모양 4원칙 및 자료 등급(T0~T2) 준수

`SYNK Shield`는 보안 도구이므로 [SYNK 본질](../../오리진/본질.md)과 [신규 5종 로드맵](README.md)에 따라 **T0 개발 첫날부터 Zero-Cloud 강화 기준**을 적용한다.

1. **칸 물리 분리:** 설정, 승인된 MCP 도구 해시 핀, 스캔 요약 이력은 `userData/Shield/<memberHash>/<compartmentId>/` (`personal` / `company`)로 물리 분리한다. 고객사 폴더 스캔 결과와 개인 PC 설정을 섞지 않는다.
2. **외부 출구 단일화 및 민감 원사실 차단:** 1단계 핵심 스캔과 PII 방화벽은 외부 송신 `0바이트`다. 외부 연결은 오직 `shield-updater`의 서명 번들 단방향 내려받기만 허용한다.
3. **3단 민감도 꼬리표:** `shield-pii` 탐지 결과는 모티프 규격(`daily_taste` / `work_strength` / `sensitive_raw`)과 연동해 주민번호, 계좌, 건강, 비밀키를 모두 `sensitive_raw`로 분류한다.
4. **단일 주체 키 통째 삭제 및 평문 디버그 로그 금지:** 진단 이력과 핀닝 장부는 `subject_id`(`memberHash`) 단위로 1클릭 완전 삭제 가능하며, 로그 파일에는 어떤 경우에도 클립보드 본문, 비밀키 원문, 파일 내용, PII 원문을 기록하지 않는다.

### 5.2 솔리오 IPC 브리지 계약 초안 (`desktop/src/shield-bridge.cjs`)

모든 IPC 채널은 `desktop/src/preload.cjs`에서 화이트리스트(`only()`)와 크기 상한을 강제하고, `compartmentId` 검증과 계정 전환(`AUTH_CHANGED`) 감시를 거친다.

| IPC 채널 | 인자 계약 | 동작 및 보안 경계 |
|---|---|---|
| `synk:shield-snapshot` | `{ compartmentId }` | 현재 보호 상태(PC 감사 요약, 다운로드 감시 토글, 클립보드 가드 토글, 설치된 룰/DB 버전, 격리 금고 건수) 반환 |
| `synk:shield-scan-host` | `{ compartmentId, includeBrowserExt }` | 기존 `pc-security-audit` + `pc-startup-audit` + Defender + 브라우저 확장 권한 비동기 통합 스캔 |
| `synk:shield-scan-path` | `{ compartmentId, targetPath, mode }` | 사용자가 OS 파일 대화 상자로 고른 파일/폴더 대상 `YARA-X` / 비밀키 / 오프라인 CVE 스캔(임의 경로 문자열 직접 신뢰 금지, 대화 상자 선택 토큰 검증) |
| `synk:shield-scan-mcp` | `{ compartmentId }` | 로컬 AI 도구 MCP 설정 감사 + 도구 설명 SHA-256 핀닝 대조(Rug Pull 감지) |
| `synk:shield-approve-mcp-pin` | `{ compartmentId, serverKey, toolHash }` | 사용자가 검토 후 승인한 MCP 도구 설명 해시 핀 저장 |
| `synk:shield-pii-mask` | `{ compartmentId, text, useOnnx }` | 텍스트/클립보드 로컬 PII 탐지 및 가명화(매핑표는 메인/네이티브 RAM `zeroize` 보관, `sessionToken` 반환) |
| `synk:shield-pii-unmask` | `{ compartmentId, sessionToken, text }` | 센티넬 무결성 검증 후 원문 복원(만료 또는 `AUTH_CHANGED` 시 거부) |
| `synk:shield-pii-clear` | `{ compartmentId }` | RAM 가명 매핑표 즉시 0 덮어쓰기 |
| `synk:shield-quarantine-act` | `{ compartmentId, action, itemId }` | 격리(`.synkq` 이동), 복원(경로 재검증), 영구 삭제(모두 호스트 확인 후 실행) |
| `synk:shield-update-bundles` | `{ compartmentId, bundleIds }` | `shield-updater` 단방향 서명 번들 내려받기 및 Ed25519 검증 적용 |

### 5.3 UI 구조 및 디자인 바닥선 (대표 홈페이지 시안 준수)

2026-12-09 유호님 디자인 바닥선([대표 홈페이지 시안](../../디자인/synk.im_두줄기_리디자인_20261208/시안/site/))과 기존 솔리오 화면 규칙을 따른다.

- **시각 톤:** 순수 흑(`#0a0a0a`) 또는 순수 백(`#ffffff`) 단일 면 + `1px` 헤어라인 + `SUIT`와 `Inter Tight` 굵기 대비(`300` 대 `700`). 기존 백신 앱 특유의 초록 네온 방패, 과도한 글로우, 카드 중첩, 알약 태그 남발을 전면 금지한다.
- **정보 구조 (한 화면 4구역, 3줄 카드 원칙):**
  1. **상단 신호등 상태 줄:** 전체 보호 상태 점 하나(안전 `#16A34A`, 주의 `#D97706`, 위험 `#DC2626`) + 한 문장 요약 + 주 행동 버튼 하나(`지금 바로 점검하기`).
  2. **4개 젤리 탭 (1단계 기준):** `PC 보안`, `앱과 AI 도구`, `개인정보 방패`, `격리 금고` (2단계에서 `사기와 링크` 탭 추가).
  3. **결과 행 (모든 항목 동일 3줄 구조):** ① 신호등 배지 + 항목 이름, ② **왜 확인이 필요한지 한 줄**, ③ **지금 당장 할 행동 버튼 하나** (예: `Windows 보안 열기`, `안전하게 격리하기`, `권한 설정 확인`, `비밀키 자리 열기`).
  4. **하단 프라이버시 상태 줄:** `모든 검사는 이 기기 안에서 오프라인으로 진행됩니다` + 룰/DB 최신 날짜 + `가명 기록 즉시 비우기`.

### 5.4 확정 문구표 초안 (담백한 사람 한국어, 가운뎃점과 줄표 및 AI 말투 금지)

- 방 제목: `SYNK Shield`
- 첫 화면 제목: `내 PC와 개인정보, AI 도구 보안까지 한곳에서 지킵니다.`
- 보조 설명: `파일과 개인정보를 밖으로 보내지 않고 이 기기 안에서 바로 검사합니다.`
- 주요 버튼: `지금 바로 점검하기`, `파일이나 폴더 골라 검사`, `개인정보 가리고 붙여넣기`, `원래 값으로 되돌리기`, `가명 기록 즉시 비우기`, `안전하게 격리하기`, `원래 자리로 복원`, `격리 파일 영구 삭제`, `보안 규칙 최신화`
- 4개 탭 이름: `PC 보안`, `앱과 AI 도구`, `개인정보 방패`, `격리 금고`
- 신호등 배지: `확인된 위험 없음`, `확인 필요`, `즉시 중단 권장`, `확인하지 못함`
- 클립보드 알림 배너: `복사한 내용에서 개인정보 {count}건이 감지되었습니다. 가리고 붙여넣을까요?`
- 비밀번호 관리자 안내: `비밀번호 관리자에서 복사한 항목은 읽지 않고 자동으로 건너뜁니다.`
- MCP Rug Pull 경고: `이 AI 도구의 설명이 이전에 확인한 내용과 달라졌습니다. 실행하기 전에 변경된 내용을 확인해 주세요.`
- 2단계 딥페이크 안내(단정 금지): `합성 의심 신호가 높습니다. 송금이나 회신 전에 공식 번호나 가족에게 직접 확인해 주세요.`
- 오류 안내 문구:
  - `AUTH_CHANGED`: `로그인 계정이 바뀌어 검사를 멈추고 임시 기록을 지웠습니다.`
  - `SIGNATURE_INVALID`: `보안 규칙 서명이 맞지 않아 적용하지 않았습니다. 잠시 뒤 다시 시도해 주세요.`
  - `UNSAFE_PATH`: `링크 파일이나 네트워크 경로는 안전을 위해 검사하지 않았습니다.`
  - `SCAN_TIMEOUT`: `파일 검사 시간이 길어져 안전하게 멈췄습니다.`
  - `SIZE_LIMIT`: `용량이 커서 앞뒤 핵심 구간만 검사했습니다.`

---

## 6. 구현 시 검증 계획과 유호님 확인이 필요한 쟁점 4건

### 6.1 1단계 구현 완료 검증 기준 (구현 시 필수 통과)

1. **탐지 정확도 및 오탐 회귀:** 합성 EICAR 및 MIT YARA 샘플 100% 탐지, 정상 시스템 파일 및 솔리오 번들 오탐률 `0.1%` 미만, 가짜 한국어 PII 및 비밀키 100건(주민번호, 계좌, 카드, 사업자번호, API 키) 100% 탐지 및 `sk-telecom`/`mask-icon` 오탐 0건, 악성 MCP 설명 인젝션 및 Rug Pull 해시 변경 100% 차단.
2. **역공격 및 프라이버시 검증:** Zip Bomb, 리파스 포인트, `64 MiB` 초과 파일 안전 차단, 비밀번호 관리자 클립보드 포맷(`Clipboard Viewer Ignore`) 미열람 검증, `AUTH_CHANGED` 및 TTL 만료 시 RAM 매핑표 0 덮어쓰기 검증, `cargo tree` 네트워크 크레이트 0건 및 오프라인 E2E 외부 송신 `0바이트` 검증.
3. **라이선스 및 화면 마감:** `cargo-deny` + SBOM 감사 통과(GPL, AGPL, 비상업 피드, 미검증 약관 0건), 1440px 및 390px 실기 화면 가로 넘침과 콘솔 오류 0건.

### 6.2 다음 단계(3사 사전 설계 검토) 전 유호님 결정이 필요한 쟁점 4건

1. **1단계 배포 형태:** 1단계는 별도 앱 창 없이 **솔리오 PC 앱 하나로 통합**(점검실 업그레이드 + `SYNK Shield` 전용 방)하고, 부모님과 일반인용 단독 경량 앱은 2단계로 나누는 방향이 맞는지 확인이 필요합니다.
2. **1단계 경량화 범위:** 무거운 외부 바이너리(`osquery`, `CAPA`, `Trivy`)를 1단계에서 빼고, **기존 Rust Win32 N-API 확장 + 순수 Rust 브라우저 확장 감사 + 오프라인 OSV DB**로 가볍게(약 15MB 증량) 가는 안에 동의하시는지 확인이 필요합니다.
3. **클립보드 개인정보 방패의 기본 동작:** 감지 시 자동 치환은 금지하고 **비차단 1줄 알림 배너에서 클릭(또는 단축키)할 때만 가명화 붙여넣기**로 가는 방식(기본은 사용자가 켤 때 활성화하는 Opt-in 토글)이 편하실지 확인이 필요합니다.
4. **ONNX 문맥 PII 모델의 기본 포함 여부:** 기본 설치본은 가볍게(규칙과 체크섬 기반, 지연 5ms 미만) 배포하고, `urchade/gliner_multi_pii-v1`(Apache-2.0) ONNX 모델은 사용자가 설정에서 정밀 모드를 켤 때 내려받는 온디맨드 방식이 좋을지 확인이 필요합니다.
