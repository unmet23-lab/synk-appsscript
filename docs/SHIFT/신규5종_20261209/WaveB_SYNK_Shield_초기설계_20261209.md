# SYNK Shield 초기 정밀 설계서 (Wave B, v0.4 3자 최종 검토 반영본)

> **문서 성격:** 구현 착수 전 3사 사전 설계 검토(Claude r1, 3자 r2, 3자 r3) 지적을 전량 반영해 마감한 정밀 설계서다. 코드는 아직 만들지 않았다.
> **판 기록:** v0.1 초안(2026-12-09, 커밋 `f0c664df50`), v0.2 Claude r1(P1 14·P2 15·P3 7) 반영 및 마스터 v0.5 정합, v0.3 3자 r2(`shift-shield-design-r2-20261209`, 79건) 전량 반영, v0.4 3자 r3(`shift-shield-design-r3-20261209`: 아스트라 24건, Fable 5.2 17건[P1 1건], 카본 11건 = 총 52건) 전량 반영 및 r3 마감(2026-12-09).
> **작성일:** 2026-12-09 | **작성자:** Gemini 네온 (오케스트레이터)
> **대상 오리진 판:** [`261209-SHIFT-synk-shield-suite`](../../오리진/판/261209-SHIFT-synk-shield-suite.md) (크기: `큼`, 차례: `6`, 쟁점 4건 유호님 확인 요청)
> **상위 문서:** [SYNK 본질](../../오리진/본질.md), [신규 5종 통합 로드맵](README.md), [솔리오 통합 합류 마스터 설계 v0.5](솔리오_통합합류_마스터설계_20261209.md), [기존 개발 준비서](04_SYNK_Shield_설계.md), [Claude r1 검토서](WaveB_SYNK_Shield_검토_Claude_r1_20261209.md)

---

## 0. 3줄 한계 잣대 (구현 전 고정 기준선)

1. **막을 위협 (반드시 막아야 할 P0, P1):**
   - **코어 검사 엔진의 외부 전송 코드 혼입과 대응표 잔류:** 코어 검사 엔진(`shield-core`, `shield-host`, `shield-pii`, `shield-vuln`, `shield-mcp`, `shield-media`와 배포물 `shield-napi`, `shield-cli`)에 전이 의존성을 포함한 외부 전송 크레이트, `std::net` 타입·메서드, OS 네트워크 API 심볼 임포트가 1건이라도 섞이는 결함을 컴파일 타임·PE IAT 정적 검사·런타임 전 기능 연결 시도 0회 시험으로 원천 차단한다. Windows 네이티브 실행에서 가명 대응표는 `shield-pii` 네이티브 RAM(`zeroize`)에 두고, **클립보드 가명화(`Ctrl+Alt+Shift+V`)와 클립보드 직접 복원(`Ctrl+Alt+Shift+R`)은 원문을 렌더러·IPC로 0바이트만 넘기며 네이티브 안에서 완결**한다. PC 보안 방 「가림 미리보기」 화면의 렌더러 입력 상태는 `AUTH_CHANGED`, 화면 닫힘, `가명 기록 즉시 비우기` 시 즉시 초기화하고, 네이티브 대응표는 만료·로그아웃·계정 전환 시 즉시 0으로 덮어쓴다.
   - **보안 도구의 역공격, 파일 손실, 설정 손상, 위변조:** Zip Bomb과 초대형 파일 OOM, 모든 조상 경로의 심볼릭 링크·정션 및 네트워크 드라이브 탈출, 격리 금고의 암호화되지 않은 메타 노출 및 격리·복원 중간 중단 파일 손실, 복원 시 원본 DACL 및 `Zone.Identifier` 등 모든 이름 있는 NTFS 스트림 누락, 비밀번호 관리자 클립보드 열람 및 자동 원문 되돌림 유출 레이스, MCP 정적 감사 중 미신뢰 서버 실행, MCP 도구·프롬프트·리소스 중독과 보류 중 호출 우회, 다중 MCP 동시 쓰기 핀 손실, 서명 위조·만료·다운그레이드·컴파일 불가·동시 갱신 역전 번들 적용, 사용자 확인 없는 파일 격리·복원·삭제를 모두 차단한다.
   - **상용 배포 라이선스 오염과 미검증 모델 오표기:** GPL, AGPL, 비상업 피드(OpenPhish 무료 피드), 상용 서면 확인 없는 피드(abuse.ch URLhaus 및 ThreatFox), 한국어 미지원 모델(`urchade/gliner_multi_pii-v1`), 허용 라이선스 전체의 법적 고지 누락을 `cargo-deny`, SBOM, `THIRD_PARTY_NOTICES.txt` 관문으로 자동 차단한다.
2. **1단계 프리런치(T0, T1) 제외 이론 경계 (P2 후속 기록 및 정직 경계):**
   - 커널 드라이버 수준(Windows Minifilter, macOS Endpoint Security)의 실시간 파일 I/O 선점 차단과 침습적 백신 후킹(유저랜드 안전 아키텍처 유지, OS 등록 백신과 공존).
   - **동일 OS 사용자 권한 또는 로컬 관리자 권한을 이미 장악한 로컬 악성 프로세스:** Windows DPAPI(현재 사용자 범위)는 같은 OS 사용자 SID로 도는 다른 프로세스가 복호화할 수 있으므로, 동일 OS 사용자 권한 악성코드의 메모리 덤프·TOCTOU·DPAPI 키 남용·`.node`와 `.sha256` 동시 변조는 유저랜드 보안 경계 밖임을 정직하게 명시한다(`.node` Authenticode 서명 검증은 판매 전 T2 보안 목록에서 잠근다).
   - **OS 수준 불가항력 잔여물:** 사용자가 복사한 순간 이미 Windows 클립보드 기록(Win+V)이나 클라우드 클립보드에 들어간 원문(설정 화면에 사용자 안내 명시, 구현 시 WinRT `Clipboard.DeleteItemFromHistory` 가능 여부 병행 확인), OS 페이지 파일·커널 스왑, V8 GC 회수 전 메모리 잔여물은 유저랜드 대응표 소거 범위 밖이다(Shield가 직접 클립보드에 쓰는 가린 글에는 기록과 클라우드 제외 표식을 스스로 부착한다).
   - 1단계에서의 macOS 상시 가드(1단계는 **Windows x64 전용**, macOS는 수동 「가리기」 화면과 JS 폴백 `piiEngine`·`checkUrls` 제공), 단독 앱 별도 배포, 모바일 공유 시트 확장, HTTP MCP 모드(1단계는 `stdio` 래퍼만 지원), 2층 ONNX 문맥 PII 모델(한국어 학습 후보 실측 통과 전까지 2단계/후보 보류).
   - 딥페이크 탐지 모델의 100% 진위 판정 보장(2단계 도입 시에도 단정 표현 코드 금지 + C2PA 서명 유무와 사람 교차 확인 안내 의무화).
3. **실패 동작 (Fail-Closed):**
   - **Windows 배포본에서 `.node`·`.sha256` 파일 누락 또는 SHA-256 무결성 핀 불일치:** 변조·손상 또는 타사 백신 오탐 격리로 보고 절대 JS 폴백으로 조용히 넘어가지 않으며, 상시 방패를 멈추고 게이트웨이도 `EGRESS_GUARD_DOWN`으로 차단한 뒤 「솔리오를 다시 설치하거나 복구해 주세요」 안내를 띄운다(Windows 배포본은 `SYNK_SHIELD_NATIVE=0` 환경변수를 무시한다).
   - **합법적 네이티브 미탑재(개발 빌드·macOS):** 앱 시작 시 이 경우에만 공용 JS 폴백(`piiEngine` 3모드·신규 보조 규칙·메인 RAM `Map` 대응표 + `checkUrls` 1단계 URL 기본 안전 규칙)을 사용하고, PC 보안 방에 「기본 가림으로 동작 중」을, 트레이에 **「보호 꺼짐」**을 즉시 표시한다. **실행 중 가림 엔진이 오류를 내거나 타임아웃되면 다른 엔진으로 바꿔 타지 않고 그 호출을 닫힌 실패(`EGRESS_GUARD_DOWN`)로 중단**한다(마스터 설계 4-2절 일치).
   - 번들 Ed25519 서명 실패(`SIGNATURE_INVALID`), 만료된 새 번들(`BUNDLE_EXPIRED`), 다운그레이드(`BUNDLE_DOWNGRADE`), YARA-X 컴파일 실패(`BUNDLE_COMPILE_FAILED`), 비안전 경로(`UNSAFE_PATH`), 스캔 타임아웃, 계정 전환(`AUTH_CHANGED`) 시 닫힌 오류 코드와 사람 한국어 안내로 중단한다.
   - 미수신 OneDrive 항목, 미지원 형식, `SIZE_LIMIT`, 접근 불가 파일, `ARCHIVE_LIMIT`은 **`확인하지 못함`**으로 분류하며, 현재 활성 미확인 항목이 1건이라도 있으면 상단 신호등을 절대 초록(`#16A34A`)으로 표시하지 않는다. 로그아웃·미로그인·네이티브 중지로 상시 방패가 꺼지면 트레이에 **「보호 꺼짐」**을 명시한다.

---

## 1. 제품 전략, 마스터 합류 형태 및 벤치마킹

### 1.1 솔리오 통합과 1단계/2단계 경계 (마스터 설계 v0.5 8절 결정 2 정합)

유호님이 확정하신 원칙(솔리오 하나로 통합, 마스터 8절 결정 2: 상단 4축 유지 및 점검실 「내 PC 진단」을 「PC 보안」으로 올려 흡수)을 따라 **단일 공유 Rust 코어 + 1단계 솔리오 Windows 통합 + 2단계 확장(별도 후속 장 분리)** 전략을 취한다.

| 구분 | 1단계 (Wave B 핵심 출시, 이 장의 범위) | 2단계 (일상 사기 확장 및 단독 배포, 별도 후속 장) |
|---|---|---|
| **대상 OS** | **Windows x64 전용** (macOS는 수동 「가리기」 화면 + JS 폴백 `piiEngine`/`checkUrls` 제공) | Windows + macOS 상시 가드 확장 + 모바일 공유 시트 |
| **사용자 입구** | **솔리오 PC 앱 통합:** 점검실 「내 PC 진단」(키 `pc` 유지)을 **「PC 보안」** 방으로 올려 흡수(새 커스텀 키 없음) + 트레이 보호 토글. **로그인 회원 전용(`accountCall`)** | 솔리오 통합 유지 + 부모님과 일반인용 단독 경량 앱(`신호등 1화면 큰 글씨 모드`) |
| **등록과 배선** | 마스터 5-3절 등록 명세 한 장(`desktop/src/products/shield.manifest.cjs`) + `shield-bridge.cjs` + preload 조각(`shield.fragment.cjs`) + **요청 IPC 10개**(마스터 4-3절 및 G1 정확 일치). 0단계 합류 틀 뒤 공유 파일(`main.cjs`·`preload.cjs`·`orb-face.mjs`) 본문 수정 0줄 | 동일 Rust 코어 100% 재사용 + `shield-media` 크레이트 + 얇은 Tauri 2 껍질 |
| **핵심 기능** | 통합 PC 건강 감사(등록 백신 공존·활성 확장만 검사), 다운로드 `YARA-X` 스캔 + 청크 AEAD 격리 금고, 비밀키(`Gitleaks`), 오프라인 CVE(OSV), MCP 설정 정적 감사 + `stdio` 전용 래퍼(HTTP 모드 제외), 한국어 규칙+체크섬 PII 방화벽·게이트웨이 3모드 공용 엔진, **1단계 URL 기본 안전 규칙(`provides.checkUrls`, Rust/JS 공통)** | C2PA 진위(`c2pa-rs`), 피싱 블룸필터(상류 출처 실사 통과본), 한국어 실측 통과 시 2층 문맥 PII ONNX, 딥페이크 신호, 계약서 OCR + 독소조항 30종 |
| **설치본 증량** | `osquery`·`CAPA`·`Trivy`(200MB+) 전면 배제. `yara-x`(`wasmtime` 포함) + `shield-napi` + `shield-cli` 실측 용량은 첫 릴리스 빌드에서 계측해 확정(실측 전 특정 MB 수치 미약속) | 온디맨드 서명 검증 번들(모델 팩·오프라인 피싱 블룸) |

### 1.2 기존 SYNK 코드 자산과의 계승 및 단일 정본 경계

| 기존 자산 경로 | 현재 역할 | SYNK Shield에서의 계승과 충돌 방지 규칙 |
|---|---|---|
| `desktop/windows-pc-audit/` (`pc-audit-win-x64.node`, `cdylib` 단독) | 방화벽, BitLocker, 포트, 화면잠금, 절전, 시작앱, Authenticode 서명 고속 점검 | 기존 크레이트를 건드리지 않고 그대로 유지한다. `shield-bridge.cjs`가 기존 `pcAudit` 결과와 새 `synk-shield-win-x64.node` 결과를 병합해 단일 스냅샷으로 반환한다. |
| `desktop/src/pc-audit-native.cjs` (`ce28094377` 최신판) | `app.asar.unpacked` 경로 검증, 심볼릭 링크 거부, `fd` 기반 `fstatSync`/`lstatSync`(`dev`/`ino`/`size`) SHA-256 핀 검증 로더 | `desktop/src/shield-native.cjs`가 동일한 `app.asar.unpacked` + `fd` 무결성 핀 로더 패턴을 계승한다. Windows 배포본에서 핀 누락·불일치 시 JS 폴백 없이 닫힌 실패로 중단하고, `.node` Authenticode 검증은 T2에 추가한다. |
| `desktop/src/oneclick-inspector.cjs` (`pcHygiene`), `desktop/renderer/solio-custom-menu.mjs` (`pc`) | 기존 점검실 「내 PC 진단」 옆 판과 파일명·크기 기반 「비밀키 위생」 점검 | 0단계 합류 틀에서 점검실 `pc` 방이 등록부 명세(`shield.manifest.cjs`)로 위임되도록 연결하고, `pcHygiene` 파일 목록 점검은 Shield 비밀키 스캔 1차 요약으로 흡수해 단일 정본을 유지한다. |
| `desktop/src/solio-motif-binder.cjs` (`withFileLock`, CAS 해시 비교 3회 재시도, TOML 문자 스캐너 편집기) | Claude 터미널(`.claude.json`), Claude 데스크톱, Codex(`.codex/config.toml`), Gemini 터미널(`.gemini/settings.json`) 파서·TOML 편집 | 기존 `MCP_HOSTS` 배열 자체는 변경하지 않아 모티프 자동 등록 범위를 유지한다. Shield는 바인더의 `withFileLock` + CAS 해시 검증 + JSON/TOML 편집 유틸을 재사용하고 Cursor·Windsurf·Antigravity 탐지 경로는 별도 `desktop/src/shield-mcp-hosts.cjs`에 둔다. |
| `desktop/renderer/solio-mentor-model.mjs` (68행 `canonicalJson`, 151~188행 9종 PII), `desktop/src/solio-mentor-anonymizer.cjs` | RFC 8785(JCS) 정규화 및 한국어 9종 결정적 익명화 | `canonicalJson` 규칙은 MCP 개별·전체 핀닝 정규화에 맞추고, 9종 PII 규칙은 `shield-pii`와 JS 폴백 모두에 100% 패리티 적용한다(4.3절). |
| `experiences/solo-backup-rust/` | Windows DPAPI 로컬 비밀 보호, 비파괴 확인 대화 상자 | DPAPI 키 보호(우발적 실행·오프라인 평문 탈취 방지 목적)와 비파괴 호스트 확인 원칙을 계승한다. |

### 1.3 벤치마킹 및 역할 분담

| 비교 영역 | 외부 참고 사례 | 가져올 것 | 가져오지 않을 것 / SYNK Shield 역할 분담 |
|---|---|---|---|
| **OS 악성코드 탐지** | Windows Defender 및 Windows 보안 센터 등록 백신(V3, 알약 등) | OS 커널 실시간 감시는 등록된 OS 백신에 맡기고 Windows Security Center 상태로 정상 작동 여부만 확인 | 커널 드라이버 후킹, 기존 백신 비활성화나 충돌, 타사 백신 사용 시 Defender 꺼짐 오탐. Shield는 백신이 보지 않는 AI 도구 설정, 비밀키, PII, 다운로드 YARA 2차 확인, MCP 방어를 맡는다 |
| **MCP 도구 중독과 게이트웨이** | Invariant Labs `mcp-scan`, `ressl/mcp-firewall`, ProtectAI LLM Guard | 도구·프롬프트·리소스 설명문 RFC 8785 정규화 해시 핀닝(Rug Pull 감지), 보류 중 실행 차단, `stdio` 래핑 | 정적 감사 중 미신뢰 MCP 서버 자동 실행, 원격 클라우드 프록시 경유, 1단계 HTTP 프록시 포트 개방 |
| **로컬 PII 가림과 복원** | Microsoft Presidio (Anonymizer/Vault/Deanonymizer), 1Password·Bitwarden 클립보드 제외 포맷 | 엔진 내부 대응표 보관과 불투명 손잡이 반환, 단일 `OpenClipboard` 잠금 + `DWORD=0` 선검사 | 원격 PII 서버 배치, 클립보드 자동 덮어쓰기, 자동 원문 되돌림 레이스, 한국어 미지원 모델 약속 |
| **화면 바닥선** | SYNK 대표 홈페이지 시안(`docs/디자인/synk.im_두줄기_리디자인_20261208/시안/site/`) | 순수 흑(`#0a0a0a`)·순수 백(`#ffffff`), 1px 헤어라인, SUIT·Inter Tight 굵기 대비(`300` 대 `700`), 3줄 행동 카드 | 기존 백신 앱의 초록 네온 방패, 과도한 글로우, 카드 중첩, 알약 태그 남발 |

---

## 2. 오픈소스, 룰, 모델 라이선스 실사 및 확정표

### 2.1 준비서 및 v0.1 대비 라이선스·기술 실사 교정 6건

1. **OpenPhish 무료 피드 배제 + abuse.ch 상용 서면 확인 전 보류 + 2단계 피싱 피드 상류 실사 조건:** OpenPhish 커뮤니티 피드는 비상업 전용이라 배제하고, abuse.ch(URLhaus·ThreatFox)는 Spamhaus 상용 서면 확인 전까지 제외한다. 1단계 `provides.checkUrls`는 자체 호모그래프·유사 도메인·단축 URL·비공개 경로 규칙(Rust·JS 공용)으로 동작하고, 2단계 오프라인 피싱 블룸필터(`Phishing.Database` MIT 등)는 착수 전 상류 집계 출처에 비상업 약관 피드가 섞여 있는지 실사해 비상업 상류 피드를 제외한 출처만 채택한다.
2. **YARA-X 엔진과 MIT/Apache-2.0 원문 룰 분리 + 기기 컴파일:** `VirusTotal/yara-x`(`BSD-3-Clause`) + `ReversingLabs YARA Rules`(MIT) + 자체 룰(Apache-2.0)을 쓰고 GPLv2(`Yara-Rules/rules`)는 영구 배제한다. 서명을 통과한 원문 룰 텍스트를 기기에서 직접 컴파일하며, 컴파일 성공 검증 뒤에만 기존 번들을 교체한다.
3. **`urchade/gliner_multi_pii-v1` 한국어 미지원 제거:** 유럽 6개국어 전용이라 제거한다. 1단계는 규칙·체크섬 기반(< 5ms)만 확정하고, 한국어 학습 다국어 NER 후보는 합성 한국어 PII 표본 실측 통과 후 2단계 온디맨드 팩으로 보류한다.
4. **OSV.dev 생태계별 출처 라이선스 필터링 및 CC-BY 표기:** 라이선스가 명시된 출처(GitHub Advisory·PyPI·Go CC-BY-4.0, RustSec CC0)만 허용 목록으로 걸러 오프라인 인덱스를 빌드하고, 화면 하단과 `THIRD_PARTY_NOTICES.txt`에 출처를 표기한다.
5. **`c2pa-rs` 네트워크 기본 기능 차단 (2단계):** 2단계 도입 시 `default-features = false`로 원격 매니페스트·OCSP 조회를 끈다.
6. **`ProtectAI/deberta-v3-base-prompt-injection-v2` 영어 전용 명시:** 1단계 기본 인젝션 탐지는 한국어·영어·숨은 유니코드 규칙 엔진으로 완결하고, 해당 모델은 2단계 「영어 문장 정밀 모드」 선택 후보로만 둔다.

### 2.2 확정 오픈소스 및 모델 조합표 (전수 상용 안전 확인)

| 단계 | 방패 층 | 맡는 기능 | 채택 대상 | 출처 | 확인 라이선스 | 결합 및 실행 방식 |
|---|---|---|---|---|---|---|
| **1단계 기본** | PC 보안 | 악성코드, 스크립트, 인포스틸러 고속 스캔 | **YARA-X** (`VirusTotal/yara-x`) + **ReversingLabs YARA Rules** + 자체 룰 | GitHub | **BSD-3-Clause** (엔진) / **MIT, Apache-2.0** (룰) | Rust 크레이트 내장, 서명 원문 룰 기기 컴파일 검증 후 적용, 오프라인 100% |
| **1단계 기본** | PC 보안 | OS 설정, 포트, 시작앱, 등록 백신 상태, 활성 브라우저 확장, 다운로드 감시 | 기존 `pc-audit-win-x64.node`(별도 유지, 브리지 병합) + 새 `shield-host` (SecurityCenter2 조회, 확장 활성 감사, `notify`) | 내부 / crates.io | **자체 / Apache-2.0, CC0** | 순수 유저랜드 읽기 전용 감사 + Windows 다운로드 폴더 감시 |
| **1단계 기본** | 앱, 비밀키 | 프로젝트, `.env`, 설정파일 API 키와 토큰 탐지 | **Gitleaks** (`gitleaks/gitleaks`) 규칙 체계 포팅 + Wave A 비오탐 가드 | GitHub | **MIT** | Rust `regex`(선형 시간) + Shannon 엔트로피 |
| **1단계 기본** | 앱, CVE | 로컬 프로젝트 의존성 취약점 오프라인 스캔 | 자체 Rust Lockfile 파서(`package-lock`, `pnpm-lock`, `Cargo.lock`, `poetry.lock`, `go.mod`/`go.work`, `requirements.txt`) + **OSV.dev** 필터링 오프라인 인덱스 | GitHub / OSV | **Apache-2.0** (도구) / **CC-BY-4.0, CC0** (출처 필터링 DB) | 패키지 목록 외부 송신 0바이트, 등급 미표기 취약점 별도 표시, CC-BY 표기 |
| **1단계 기본** | AI, MCP | MCP 설정 정적 감사, `stdio` 래퍼, 정렬 RFC 8785 핀닝, 규칙 인젝션·DLP | 자체 Rust **`shield-mcp`** + 바인더 `withFileLock`/CAS/TOML 유틸 재사용 + `shield-mcp-hosts.cjs` | 자체 | **자체** | 설정 정적 감사는 서버 미실행, `stdio` 래퍼 전용(HTTP 모드 1단계 제외) |
| **1단계 기본** | 개인정보 · URL | 한국어 9종 패리티 + 신규 금융·식별 규칙, 게이트웨이 3모드·클립보드 가명화, 1단계 URL 기본 안전 규칙 | `solio-mentor-model.mjs` 9종 패리티 + 신규 체크섬 + `zeroize` + 자체 URL 기본 안전 규칙(Rust/JS 공통) | 내부 / crates.io | **자체 / MIT, Apache-2.0** | 4KB 기준 CPU < 5ms, 네이티브 RAM 전용(macOS/개발 JS 폴백 동일 3모드·URL 규칙) |
| **2단계 (후속 장)** | 사기, 진위·피싱 | C2PA 진위, 피싱 블룸필터, 딥페이크 신호, 계약서 OCR·독소조항 | `c2pa-rs`(`default-features=false`), 상류 출처 실사 통과 피싱 블룸, `siglip2`/`W2V2-AASIST`(실사본), **RapidOCR** | GitHub / Hugging Face | **Apache-2.0 / MIT** | 별도 후속 장, 단정 표현 코드 금지 + 교차 확인 안내 강제 |

### 2.3 영구 배제 목록 및 CI 라이선스·법적 고지 관문

- **영구 배제:** `LuLu`(GPLv3), `OpenSnitch`(GPLv3), `ClamAV`(GPLv2), `Portmaster` 핵심(AGPL/GPL), `Yara-Rules/rules`(GPLv2), `OpenPhish Community Feed`(비상업 전용), 상용 서면 미확인 `URLhaus`/`ThreatFox`, 한국어 미지원 `urchade/gliner_multi_pii-v1`, 비표준 기업 제한 약관 체크포인트.
- **CI 라이선스 및 전체 허용 고지 관문:**
  - `cargo-deny` (`deny.toml`) 화이트리스트: `MIT`, `Apache-2.0`, `Apache-2.0 WITH LLVM-exception`(`yara-x` `wasmtime` 필수), `BSD-2-Clause`, `BSD-3-Clause`, `ISC`, `Unicode-3.0`, `Unicode-DFS-2016`, `Zlib`, `BSL-1.0`, `0BSD`, `CC0-1.0`, `MPL-2.0`(파일 단위 약한 카피레프트, 소스 취득 고지 포함). 첫 빌드 `cargo tree` 실사 결과로 최종 고정하며 목록 외 1건이라도 섞이면 실패한다.
  - `assets/licenses/SBOM.json` 및 **`assets/licenses/THIRD_PARTY_NOTICES.txt`:** 모든 크레이트·YARA 원문 룰·OSV DB·추후 모델의 저장소 URL, 버전/커밋, 라이선스, SHA-256 해시를 SBOM에 적고, **위 `deny.toml` 화이트리스트에 속해 실제 빌드·배포에 포함된 모든 라이선스(`MIT`, `Apache-2.0`, `Apache-2.0 WITH LLVM-exception`, `BSD-2-Clause`, `BSD-3-Clause`, `ISC`, `Unicode-3.0`, `Unicode-DFS-2016`, `Zlib`, `BSL-1.0`, `MPL-2.0` 소스 취득 고지, `CC-BY-4.0`)의 저작권·허가·면책 고지 전문을 `cargo-about` 또는 자동 스크립트로 `THIRD_PARTY_NOTICES.txt`에 생성해 설치본에 동봉**한다(CI 시험이 SBOM 대조 누락 0건 검증).

---

## 3. 전체 아키텍처와 4중 Zero-Cloud 기계 증명

보안 도구의 신뢰 근거는 **코어 검사 엔진 바이너리(`shield-napi`, `shield-cli`)에 전이 의존성 포함 외부 전송 코드와 OS 네트워크 송수신 심볼이 0건인 구조**다. 단방향 번들 내려받기는 Electron 메인 JS(`desktop/src/shield-updater.cjs`, 마스터 출구 예외표 「업데이트」 칸 등록)로 분리한다.

```mermaid
flowchart TD
    subgraph UI["솔리오 PC 앱 (1단계 Windows 통합 · 로그인 회원 전용)"]
        A1["점검실 PC 보안 방 (기존 내 PC 진단 흡수)"]
        A2["트레이 상시 가드 토글 및 보호 꺼짐 표시"]
        A3["비차단 클립보드 알림 배너 (포커스 비탈취)"]
    end

    subgraph MAIN["Electron Main 신뢰 경계 (desktop/src/)"]
        B1["products/shield.manifest.cjs + shield-bridge.cjs (accountCall · 요청 IPC 10개)"]
        B2["ai-egress.cjs 게이트웨이 (IPC 없이 piiEngine · checkUrls 직접 호출)"]
        B3["shield-native.cjs (asarUnpack + fd SHA-256 핀 로더 · 배포본 누락/불일치 시 닫힌 실패)"]
        B4["shield-updater.cjs (유일 단방향 번들 수신 · bundles.lock · 컴파일 검증 후 교체)"]
        B5["pc-audit-native.cjs (기존 PC 진단 N-API 별도 유지 · 결과 병합)"]
    end

    subgraph CORE["Zero-Cloud Rust 코어 (PE IAT 송수신 심볼 0건 · 실행 큐 2분리)"]
        C1["shield-core: 신호등 · 청크 AEAD 격리 금고(.synkq) · 번들 검증 · URL 기본 규칙"]
        C2["shield-host: 등록 백신 · 활성 확장 · 다운로드 YARA-X · 클립보드 네이티브 완결"]
        C3["shield-pii: 한국어 9종 패리티 + 신규 체크섬 · RAM zeroize · 3모드 복원"]
        C4["shield-vuln: Gitleaks 비밀키 · Lockfile 파서(go.mod/go.work) · 로컬 OSV 인덱스"]
        C5["shield-mcp: 설정 정적 검사(미실행) · stdio 전용 래퍼 · LockFileEx 핀 장부"]
    end

    UI --> B1
    B2 -->|"메인 직접 호출 (렌더러 0)"| B1
    B1 --> B3 -->|"스캔 풀(2) / PII 풀(8) 분리"| C1
    B1 --> B5
    B4 -->|"서명 번들 파일 전달"| C1
    C1 --> C2
    C1 --> C3
    C1 --> C4
    C1 --> C5
```

### 3.1 Rust 워크스페이스 폴더 구조 (`experiences/synk-shield/`)

```text
experiences/synk-shield/
├── Cargo.toml                  # Rust 워크스페이스 정본
├── deny.toml                   # cargo-deny 상용 안전 라이선스 화이트리스트
├── clippy.toml                 # std::net 개별 타입·메서드 전체 나열 금지, std::process::Command 1곳 외 금지
├── crates/
│   ├── shield-core/            # 신호등 스키마, 청크 AEAD 격리 금고(.synkq) + 격리·복원 저널, 번들 검증(Lock+컴파일), 리파스·네트워크 경로 차단, 1단계 URL 기본 규칙
│   ├── shield-host/            # SecurityCenter2 백신 상태, 활성 브라우저 확장(Preferences+manifest), 다운로드 감시 + YARA-X, 클립보드 메시지 스레드(Windows)
│   ├── shield-pii/             # 한국어 9종 패리티 + 신규 체크섬(종류별 필수/보조 분리), 넌스 센티넬, RAM zeroize(클립보드/게이트웨이 풀 분리), 3모드 unmask
│   ├── shield-vuln/            # Gitleaks 규칙 포팅 + Lockfile 파서 + 오프라인 OSV 인덱스 매칭
│   ├── shield-mcp/             # 설정 정적 검사(미실행), stdio 전용 래퍼(Job Object), 항목·전체 RFC 8785 핀닝, 보류 중 call 차단, LockFileEx 핀 장부
│   ├── shield-media/           # (2단계 후속 장) c2pa-rs(no-default-features), 상류 실사 피싱 블룸, RapidOCR
│   ├── shield-napi/            # 솔리오 Electron용 N-API 애드온 (스캔 풀 MAX=2 / PII 풀 MAX=8 물리 분리, panic 격리)
│   └── shield-cli/             # 헤드리스 CLI (MCP stdio 래퍼 실행, 네트워크 시도 0회 CI 검증용)
├── rules/                      # MIT/Apache-2.0 원문 YARA 룰, Gitleaks 규칙 JSON
└── tests/                      # 메모리 조립 EICAR, PII/비밀키 100건 + 자유 글 오탐 50건, 악성/정상 MCP 50건, Zip/리파스/금고 회귀 시험
```

### 3.2 4중 Zero-Cloud 기계 증명 및 번들 갱신 규칙

1. **전이 의존성 기능 트리 검사:** `cargo tree -p shield-napi -p shield-cli -e features` 및 `cargo metadata` 정적 시험으로 직접·전이 의존성 전체에 네트워크 크레이트(`reqwest`, `hyper`, `ureq`, `curl`, `curl-sys`, `socket2`, `mio` net, `tokio` net, `minreq`, `quinn`, `surf`, `isahc`, `attohttpc`, `tonic`, `tungstenite`) 및 `windows`/`windows-sys`의 `Win32_Networking_*`·`Networking_Connectivity` 활성화 기능이 **0건**임을 확인한다(1단계 첫 빌드에서 서드파티 전이 트리를 실측해 위반 의존성을 즉시 교체).
2. **최종 바이너리 PE IAT 정적 검사:** 빌드 산출물 `synk-shield-win-x64.node`와 `synk-shield-cli.exe`의 PE Import Address Table(`dumpbin /imports` 또는 Rust `goblin` 검사기)에 **`winhttp.dll`, `wininet.dll`, `dnsapi.dll`, `urlmon.dll` 임포트 0건** 및 **`ws2_32.dll`의 송수신·연결·DNS 심볼(`connect`, `send`, `sendto`, `WSAConnect`, `WSASend`, `WSASendTo`, `getaddrinfo`, `GetAddrInfoW`) 임포트 0건**임을 CI에서 강제 검증한다(Rust `std` 툴체인 특성상 미사용 `ws2_32.dll` 초기화 스텁만 남는 경우와 실제 네트워크 호출 심볼을 정확히 구분).
3. **`clippy.toml` 컴파일 타임 차단:** Clippy는 와일드카드(`std::net::*`)를 지원하지 않으므로 `disallowed-types`와 `disallowed-methods`에 **`std::net::TcpStream`, `std::net::TcpListener`, `std::net::UdpSocket`, `std::net::ToSocketAddrs`, `std::net::TcpStream::connect`, `std::net::TcpStream::connect_timeout`, `std::net::UdpSocket::bind`, `std::process::Command`** 등 개별 경로 전체를 명시 나열하고, `tools/check-shield-gates.mjs`에서 `cargo clippy --manifest-path experiences/synk-shield/Cargo.toml --all-targets -- -D warnings`를 강제 실행한다(`shield-mcp` stdio 래퍼 자식 실행 1곳만 `#[allow]` 예외).
4. **런타임 전 기능 네트워크 연결 시도 0회 증명:** 네트워크 차단 환경에서 `synk-shield-cli` 전 기능 실행 및 **`synk-shield-win-x64.node`를 로드한 뒤 YARA·비밀키·CVE·PII·URL 규칙 전 기능을 실제로 호출한 Node 시험 프로세스** 모두에서 WFP/ETW 소켓 호출 감시와 `pktmon` 드롭 이벤트 기준 **네트워크 연결 시도 자체가 0회**임을 검증한다.
5. **번들 단방향 갱신·배타 직렬화·컴파일 검증·버전 분기:**
   - Electron 메인 `shield-updater.cjs`는 마스터 출구 예외표 「업데이트」 칸에 등록되며, **전용 배타 파일 잠금(`bundles.lock`) 안에서 현재 설치 버전을 다시 읽은 뒤** 아래 5단계를 모두 통과해야 임시 파일 `fsync` + 원자 `rename`으로 교체한다(실패 시 기존 정상 번들 100% 보존):
     1. **서명 검증 (`SIGNATURE_INVALID`):** Ed25519 서명 대상에 **`bundleId` + `version` + `expiresAt` + payload SHA-256**을 모두 포함해 다른 종류 번들 바꿔치기를 차단한다.
     2. **버전 비교:** `newVersion < installedVersion` → **`BUNDLE_DOWNGRADE`** 거부, `newVersion === installedVersion` → **`ALREADY_UP_TO_DATE`**(정상 종료, 「이미 최신 보안 규칙입니다.」), `newVersion > installedVersion`만 통과. (솔리오 앱 판올림으로 내장 기본 번들 버전 > 로컬 갱신 버전이면 내장 번들을 자동 채택한다.)
     3. **만료 검증 (`BUNDLE_EXPIRED`):** 새 번들의 `expiresAt <= now`이면 즉시 거부한다.
     4. **로컬 컴파일 사전 검증 (`BUNDLE_COMPILE_FAILED`):** `yara-core` 번들은 교체 전 임시 파일 상태에서 현재 기기의 `YARA-X`로 원문 룰 컴파일 성공을 확인한 뒤에만 원자 교체한다.
   - 이미 설치된 로컬 번들이 오프라인 상태로 만료일(예: 30일)을 넘긴 노후화(`BUNDLE_STALE`) 상태에서는 오프라인 검사를 계속 수행하되 상단 신호등을 **`확인 필요`**로 내려 최신화를 안내한다.

---

## 4. 1단계 4대 모듈 상세 설계

### 4.1 모듈 A — PC 보안 관제, 다운로드 방어, 청크 AEAD 격리 금고 (`shield-host`, `shield-core`)

1. **통합 원클릭 PC 건강 감사 (빠른 기본 4초 이내 + Windows Update 비동기 채움):**
   - 1차 빠른 결과(4초 이내: 방화벽, BitLocker, 외부 리스닝 포트, 화면 잠금, 자동 절전, 시작앱·Authenticode 서명, **SecurityCenter2 등록 백신 상태**, **활성 브라우저 확장 권한**)를 먼저 표시하고, Windows Update 조회는 비동기 스트리밍(`synk:shield-progress`)으로 채운다.
   - **등록 백신 공존 조회:** `ROOT\SecurityCenter2` `AntiVirusProduct`에서 Windows Defender뿐 아니라 등록된 모든 타사 백신(V3, 알약 등)의 실시간 보호 켜짐·정의 최신 여부를 읽어 오탐을 없앤다.
   - **활성 브라우저 확장 과다 권한 감사:** Chrome, Edge, Whale, Brave 로컬 프로필의 `Extensions/*/*/manifest.json`(2단계 깊이)과 함께 프로필 `Preferences`/`Secure Preferences`의 `extensions.settings.<id>.state`를 읽기 전용으로 확인해 **활성 상태(`state === 1`)인 확장만** 민감 권한 과다 경고 대상으로 삼고 비활성 확장은 제외한다(방문 기록·쿠키 본문 0바이트 열람).
2. **다운로드 폴더 실시간 감시 + `YARA-X` 스캔 + 전 조상 리파스·OneDrive 정책:**
   - **쓰기 완료 판정 & 공유 위반 재시도:** 브라우저 임시 확장자(`.crdownload`, `.part`, `.tmp`, `.opdownload`)와 복원 임시 파일(`.synk-restore-*.tmp`)은 무시하고, `Create`·`Modify`·`Rename` 이벤트 모두에 대해 마지막 수정 후 500ms 크기·수정 시각 안정화 뒤 읽기 공유 열기를 시도한다. 브라우저 `IAttachmentExecute::Save`나 백신 검사로 `ERROR_SHARING_VIOLATION`이 발생하면 즉시 실패하지 않고 **500ms → 1s → 2s → 4s(최대 4회, 총 7.5초)** 백오프 재시도 뒤에도 잠겨 있을 때만 `ACCESS_UNAVAILABLE`로 분류한다. 직전 복원된 **`(정규화 경로, FileId, fullSha256)` 3중 키(30초 TTL)** 1회는 감시 제외해 재경보를 막는다.
   - **스캔 대상과 미지원 형식:** 실행 가능 파일(`.exe`, `.msi`, `.bat`, `.cmd`, `.ps1`, `.vbs`, `.js`, `.hta`, `.lnk`, `.scr`, `.dll`)과 `.zip` 압축을 검사한다. `.iso`, `.img`, `.7z`, `.rar`, 암호 걸린 압축, `.docm`, `.xlsm`, `.url`, `.wsf`, `.chm` 등 내부를 풀지 않는 형식은 **`확인하지 못함`**으로 표시한다.
   - **전 조상 경로 리파스·네트워크 드라이브·OneDrive 0회 회수 정책:**
     - **디렉터리 열거 단계(`FindFirstFileExW`)에서 핸들을 열기 전에** `dwFileAttributes`의 `FILE_ATTRIBUTE_RECALL_ON_OPEN`, `FILE_ATTRIBUTE_RECALL_ON_DATA_ACCESS`, `FILE_ATTRIBUTE_OFFLINE`을 먼저 확인한다. 해당 속성이 붙은 **파일과 디렉터리 모두** `CreateFileW`와 하위 열거를 0회 호출하고 즉시 **`확인하지 못함`**으로 분류한다.
     - 루트부터 대상까지 **모든 조상 경로 구성 요소**에서 심볼릭 링크(`IO_REPARSE_TAG_SYMLINK`)·정션(`IO_REPARSE_TAG_MOUNT_POINT`)을 검사하고, UNC(`\\server\...`, `\\?\UNC\...`), 장치 경로(`\\.\...`), 매핑 네트워크 드라이브(`GetDriveTypeW == DRIVE_REMOTE`), 예약 장치명(`CON`, `NUL` 등)을 모두 차단한다. 사용자가 선택한 루트 경로(및 그 조상)가 걸리면 **`UNSAFE_PATH`**로 중단하고, 폴더 재귀 스캔 중 하위 항목(`pnpm` `node_modules` 정션 등)이 걸리면 **그 하위 항목만 건너뛰어 `확인하지 못함` 건수에 합산**한다.
   - **역공격 차단 4대 상한과 코드 분리:**
     1. 단일 파일 읽기 상한 `64 MiB`(초과 파일은 PE 헤더와 앞 1 MiB + 뒤 1 MiB 청크를 검사하고 `SIZE_LIMIT` → `확인하지 못함` 배지로 표시; 스캔 식별자로 **`fileIdentity = { size, mtimeNs, headSha256, mid25Sha256, mid50Sha256, mid75Sha256, tailSha256 }`**(각 64 KiB~1 MiB)을 기록하고 64 MiB 이하는 `fullSha256`+`mtimeNs` 기록).
     2. `.zip` 아카이브: 압축비 `100:1` 초과 → `ZIP_BOMB_SUSPECT`(위험/주의), 중첩 깊이 `> 2` 또는 해제 누적 `> 64 MiB` → `ARCHIVE_LIMIT`(`확인하지 못함`).
     3. 파일당 타임아웃 `5,000 ms`(`SCAN_TIMEOUT` → `확인하지 못함`), 스캔 전용 스레드 풀 `MAX_SCAN_INFLIGHT = 2`.
     4. 스캔 핸들 1회 열기로 `fileIdentity`/SHA-256과 YARA-X 동시 수행.
   - **접근 거부·사라진 파일의 정직한 안내:** 백오프 재시도 뒤에도 `ERROR_ACCESS_DENIED`/`ERROR_SHARING_VIOLATION`이면 **`ACCESS_UNAVAILABLE`**, `ENOENT`이면 **`FILE_MISSING_OR_REMOVED`**로 정직 표시한다.
3. **비파괴 원칙 및 청크 AEAD 격리 금고 (`.synkq`):**
   - **전 동작 사용자 확인 강제:** 격리·복원·영구 삭제 세 동작 모두 호스트 확인 대화 상자를 거친다.
   - **회원·칸 물리 분리 디렉터리 & 삭제 배타 잠금 직렬화:** 금고는 `%LOCALAPPDATA%\SYNK\Shield\quarantine\m-<memberHash>\<compartmentId>\<uuid>.synkq`(현재 OS 사용자 단독 ACL)로 물리 분리한다. `wipeMember`와 `wipeCompartment`는 순수 메인 JS로 폴더를 삭제하되, **반드시 `quarantine.lock` 배타 락을 획득하고 진행 중 격리·복원 작업이 끝난(또는 취소된) 뒤 확인 창의 격리 건수를 산출·삭제 완료할 때까지 새 격리 커밋을 차단**해 원본과 격리본의 동시 유실을 원천 방지한다. (다른 칸에 격리된 건수는 `snapshot`에 참고 건수만 보이고 복원·삭제는 해당 칸 전환 후 수행한다.)
   - **청크 스트리밍 ChaCha20-Poly1305 & 암호화 메타(DACL·모든 ADS 포함):** 목적은 **우발적 실행 방지 + 오프라인/타 OS 사용자 평문 탈취 방지 + 무결성 검증**이다(동일 OS 사용자 악성 프로세스 한계는 0절 명시). DPAPI 키(`vault.key.dpapi`)가 없거나 손상·복호화 실패 시 절대 새 키를 조용히 덮어쓰지 않고 **`VAULT_KEY_UNAVAILABLE`**로 중단해 기존 `.synkq` 사본을 보존한다. 본문과 이름 있는 NTFS ADS(`FindFirstStreamW`, 총 ADS 합산 `16 MiB` 상한) 모두 **`64 KiB` 청크 스트리밍 ChaCha20-Poly1305 AEAD**로 암호화한다. **원래 경로, 원본 DACL(SDDL), `FileId`, 원본 `fullSha256`, 모든 ADS의 이름·크기·`adsManifestSha256`, 소유 `memberHash`, `compartmentId`, 탐지 룰, 격리 시각**은 평문 AAD가 아닌 **컨테이너 안 암호화 메타 블록**에 봉인한다(AAD에는 포맷 버전·`uuid`·스트림/청크 번호·최종 여부만 평문 배치).
   - **격리 7단계 원자 시퀀스 + 단계 저널 (D:→C: 타 볼륨 및 비NTFS 안전):**
     1. `quarantine.lock` 공유 락 획득 후 원본을 **`GENERIC_READ | DELETE` 권한 + `FILE_SHARE_READ`**로 열고, `FileId`·원본 DACL(SDDL)·`nNumberOfLinks`를 읽는다(`nNumberOfLinks > 1`이면 `HARD_LINK_WARNING` 확인). 단계 저널(`journal/<uuid>.json`, `state: 'opening'`)을 `fsync`한다.
     2. 열린 핸들로 스캔 시점 `fileIdentity`(64 MiB 이하는 `fullSha256`+`mtimeNs`, 64 MiB 초과는 `size`+`mtimeNs`+앞/중간3곳/뒤 청크 해시)를 대조한다(불일치 시 `FILE_CHANGED`로 중단).
     3. `FindFirstStreamW`/`FindNextStreamW`로 모든 이름 있는 NTFS ADS를 열거하고 `64 KiB` 청크 스트리밍으로 읽으며 `adsManifestSha256`을 계산한다(exFAT/FAT32 등 비NTFS 볼륨은 ADS 0개로 처리).
     4. 금고 임시 파일(`<uuid>.synkq.tmp`)에 암호화 메타 블록 + 본문·ADS 청크 스트리밍 AEAD를 쓰면서 `fullSha256`을 봉인하고 `fsync` 후 닫는다.
     5. 임시 파일을 되읽어 모든 청크 AEAD 태그와 `fullSha256`·`adsManifestSha256` 일치를 검증한다.
     6. **저널을 `state: 'renaming'`으로 `fsync`한 뒤** `<uuid>.synkq`로 원자 `rename`하고 저널을 `state: 'committed'`로 `fsync`한다.
     7. 최초 열린 핸들에 `FileDispositionInfoEx`(`DELETE | POSIX_SEMANTICS | IGNORE_READONLY_ATTRIBUTE`, 비NTFS 폴백 `FileDispositionInfo`)로 원본 삭제 후 저널을 지운다. 7단계 삭제가 실행 중 매핑 exe 등으로 실패하면 임시 `.synkq`를 정리하고 **`QUARANTINE_DELETE_FAILED`**(「파일이 사용 중이라 원본을 옮기지 못했습니다. 프로그램을 닫고 다시 시도해 주세요.」)를 반환한다. **비정상 종료 후 재시작 시:** `opening`이면 임시 파일만 삭제. `renaming`이고 `.synkq`가 있으면 검증 뒤 `committed`로 승격하거나 불완전 시 `.synkq`만 삭제해 원본 보존. `committed`이면 **`.synkq`를 복호화해 인증된 원래 경로·`FileId`·`fullSha256`·`adsManifestSha256` 4중 모두 100% 일치할 때만** 원본을 정리하고, 하나라도 다르면 새 파일·새 스트림으로 보고 원본을 보존한 채 저널만 닫는다.
   - **복원 원자 시퀀스 (전 조상 리파스 · DACL · 모든 ADS 선기록 · 복원 저널 · 충돌 탈출구):**
     1. `.synkq` 전 청크 AEAD 검증 후 암호화 메타에서 원래 경로·원본 DACL(SDDL)·`fullSha256`·모든 ADS를 읽는다.
     2. 대상 경로의 **루트부터 직계 부모까지 모든 조상 경로의 리파스 태그와 `DRIVE_REMOTE`를 재검증**한다. 원래 폴더가 없거나 드라이브가 바뀌었거나 같은 이름의 파일이 이미 있으면 덮어쓰지 않고 사용자에게 **`conflictMode: 'rename-copy'`(사본 이름으로 복원)** 또는 **`pickId`(대화 상자로 새 폴더 선택)** 탈출구를 제시한다.
     3. 대상과 같은 폴더(동일 볼륨!)에 임시 파일(`.synk-restore-<uuid>.tmp`)을 만들기 **직전** `restore-journal/<uuid>.json`(임시 파일 경로 기록)을 `fsync`하고(비정상 종료 재시작 시 남아 있는 `.synk-restore-*.tmp` 자동 회수!), **원본 DACL을 지정해 임시 파일을 생성**한 뒤 본문 청크 복호화 + `fsync` + `fullSha256` 대조를 수행한다.
     4. **최종 이름으로 공개하기 전에** 보존했던 `Zone.Identifier` 등 모든 ADS를 임시 파일에 먼저 기록하고 `fsync`한다(MOTW 누락 0ms!).
     5. `SetFileInformationByHandle(FileRenameInfo)` (`ReplaceIfExists = false`)로 원자 공개하고 `(정규화 경로, FileId, fullSha256)` 3중 키(30초 TTL)를 다운로드 감시 1회 제외 표에 등록한 뒤 `.synkq`와 복원 저널을 지운다.

### 4.2 모듈 B — 비밀키, 오프라인 CVE, AI 도구 정적 감사 및 `stdio` MCP 래퍼 (`shield-vuln`, `shield-mcp`)

1. **로컬 폴더 및 설정 비밀키 스캔 (`Gitleaks` MIT + `pcHygiene` 통합):**
   - 사용자가 OS 대화 상자로 고른 폴더·설정 파일 안의 API 키를 Rust 선형 `regex`와 Shannon 엔트로피로 탐지하고, Wave A 비오탐 가드(`sk-telecom-...`, `mask-icon`, `task-list`)와 앞 4자리·뒤 2자리 마스킹(`sk-pr••••9a`)을 적용한다.
2. **오프라인 앱 및 프로젝트 취약점(CVE) 스캔:**
   - `package-lock.json`, `pnpm-lock.yaml`, `Cargo.lock`, `poetry.lock`, `go.mod`(및 `go.work` `replace`·모듈 반영 + 간접 의존성은 `go list -m all` 확인 안내), `requirements.txt`(고정 `==`만 정확 대조, 범위·미고정은 `버전 미고정` 별도 표시)를 순수 Rust로 파싱한다.
   - 오프라인 OSV 인덱스(출처 필터링 + CC-BY 표기)와 매칭하되 심각도 필드가 비어 있는 Go/PyPA/RustSec 취약점도 **`등급 미표기 취약점(확인 필요)`**으로 별도 표시한다.
3. **AI 도구 및 MCP 설정 정적 감사 (`synk:shield-scan-mcp` `action: 'audit'` — 서버 미실행 원칙):**
   - **MCP 서버를 단 한 번도 실행하지 않고 설정 파일만 읽기 전용 정적 검사**한다.
   - 기존 `solio-motif-binder.cjs`의 `withFileLock`·CAS·JSON/TOML 파서 유틸을 재사용하고(`MCP_HOSTS` 불변경), 확장 대상(Cursor, Windsurf, Antigravity)은 `desktop/src/shield-mcp-hosts.cjs`에 둔다.
   - 솔리오 자체 등록 항목(`synk_motif`, 디자인 바인더) 감사 제외는 실제 실행 명령·스크립트 경로가 설치된 솔리오 `app.asar.unpacked`의 고정 해시와 일치할 때만 제외한다.
   - 정적 검사 3종: 평문 비밀키 노출, 민감 경로 마운트, 무버전 원격 실행(`npx -y`, `uvx`).
4. **로컬 MCP `stdio` 래퍼와 항목·전체 RFC 8785 핀닝 (1단계 HTTP MCP 모드 제외):**
   - **1단계 `stdio` 전용 & 명시적 식별 인자:** `synk-shield-cli mcp-wrap --host <hostId> --server <serverName> -- <원래 명령>`만 지원한다.
   - **CAS 잠금 정밀 언래핑 & 실행 중 CLI 안전 교체:** `synk:shield-scan-mcp`(`wrap`/`unwrap`/`restore-all`)는 호스트 확인 후 **`withFileLock` + 읽기-수정-쓰기 전 원본 SHA-256 비교(CAS, 최대 3회 재시도)**로 호스트 동시 쓰기 손실 없이 `synk-shield-cli mcp-wrap` 접두어만 정밀 추가·제거한다(`.bak` 덮어쓰기 금지!). 솔리오 업데이트 시 고정 경로 `%LOCALAPPDATA%\SYNK\Shield\bin\synk-shield-cli.exe`가 실행 중이면 **기존 파일을 `.old.exe`로 rename(Windows 허용)한 뒤 새 CLI를 배치**하고 다음 기동 시 `.old.exe`를 정리한다(장부 스키마 버전 호환 명시).
   - **자식 프로세스 안전:** Windows `npx.cmd` 인자 인용 안전 처리, **Windows Job Object** 자식 트리 정리, `stderr` 투명 통과, JSON-RPC 단일 메시지 상한 `16 MiB`.
   - **`serverKey`(패키지 버전 제외) & 항목·전체 모두 RFC 8785 정규화 & 보류 중 호출 차단:**
     - `serverKey = SHA-256(hostId + serverName + 정규화 실행명령)`(패키지 버전 제외!).
     - 감시 대상: `initialize.instructions`, `tools/list`(`name`·`title`·`description`·`inputSchema`·`outputSchema`·`annotations`), `prompts/list`(`name`·`title`·`description`·`arguments[].description`), `resources/list`·`resources/templates/list`(`uri`/`uriTemplate`·`name`·`title`·`description`), `notifications/tools/list_changed`.
     - **개별 항목 해시와 전체 목록 해시 모두** 숨은 제어 문자 제거 전 원문 문자열 값을 유지한 채 JSON 키 순서·공백만 **`RFC 8785(JCS)`**로 정규화한다(전체 목록은 `name`/`uri` 기준 UTF-16 오름차순 정렬 후 해시; 부분 페이지에서는 개별 항목 핀으로 대조하며 핀에 없는 새 도구 등장 시 보류!).
     - **응답 가로채기 + 실행 호출 차단:** `initialize`·`tools/list`·`prompts/list`·`resources/list`·`resources/templates/list` 가운데 어느 하나라도 기존 핀과 달라지면 **클라이언트에 넘기기 전 즉시 가로채 보류(`-32001`)**하고, **보류 상태인 서버·항목에 대한 `tools/call`·`prompts/get`·`resources/read` 요청도 자식 프로세스에 전달하기 전 즉시 `-32001` 오류로 차단**한다.
   - **프로세스 간 `LockFileEx` 장부, OS 사용자 공용 고지, 서버별 DLP 검사 범위:**
     - 핀 장부(`mcp-pins.json`), 보류 큐(`mcp-pending.json`), 서버별 DLP 정책(`mcp-policy.json`)은 AI 도구가 솔리오 세션 없이 띄우므로 OS 사용자 단위로 두고, **모든 `synk-shield-cli` 프로세스와 솔리오 메인이 `LockFileEx`(5초 타임아웃, 초과 시 `MCP_LOCK_TIMEOUT` 오류) 안에서 최신 읽기 → 항목 병합 → 임시 파일 `fsync` → 원자 `rename`**한다. 솔리오 내 승인·DLP 설정 확인 창에는 「이 PC의 모든 솔리오 계정에 공통 적용되는 AI 도구 설정입니다」를 명시한다.
     - 핀 장부 무결성 실패(`MCP_PIN_TAMPERED`) 시 모든 도구 실행을 보류하며, 호스트 확인 후 `synk:shield-scan-mcp`(`action: 'reset-pins'`)로 재핀 복구를 허용한다.
     - 솔리오 미실행·로그아웃 시에도 래퍼는 안전 쪽(기존 핀 기준 보류 유지, JSON-RPC `-32001` 사람 안내)으로 동작하며, 솔리오에서 승인하면 호스트 재시작 없이 다음 호출부터 즉시 통과한다.
     - **서버별 DLP 검사 범위:** `tools/call`의 `params.arguments`와 반환 `result.content`에 `shield-pii`(한국어 9종 + `Gitleaks` 비밀키)를 적용한다. 기본값 `alert`는 사건 코드·건수만 기록(본문 원문 0), Opt-in `block`은 자식 전달·클라이언트 반환 전 `-32002` 오류로 차단한다.

### 4.3 모듈 C — 개인정보(PII) 실시간 방화벽 및 게이트웨이 공용 엔진 (`shield-pii`)

1. **1층 탐지 규칙 및 체크섬 필수/보조 분리표 (4KB 기준 지연 < 5ms):**

| 구분 | 대상 종류 | 체크섬 정책 및 검증 기준 |
|---|---|---|
| **A. 기존 9종 패리티 포팅** | 이메일, 주민번호, 사업자번호, 계좌, 연락처, 주소, 회사, 고객사, 대표/사람 이름 | `solio-mentor-model.mjs` 151~188행 규칙을 Rust 선형 `regex` + **`char` 인덱스 기반 경계 검증**(UTF-16↔UTF-8 매핑 포함)으로 100% 패리티 포팅. |
| **B. 신규 규칙 — 체크섬 필수** | **신용카드(Luhn 필수), 사업자등록번호(10자리 가중치 필수), 법인등록번호(체크섬 필수), `Gitleaks` API 키** | 체크섬을 탐지 통과 필수 조건으로 강제해 16자리 주문번호·13자리 운송장 번호 오탐 0건 보장. |
| **C. 신규 규칙 — 체크섬 보조** | **주민등록번호(2020.10 이후 임의 6자리 포함), 외국인등록번호** | 2020.10 이후 임의 6자리 때문에 형식·생년월일·성별 자리만 필수, 체크섬은 확신도·오탐 줄이기 보조로만 사용. |

2. **JS 폴백 완전 계약 (개발 빌드·macOS 합법 미탑재 전용):** JS 폴백(`desktop/src/shield-js-fallback.cjs`)은 Rust 네이티브와 동일한 3모드(`strict`/`gateway`/`clipboard`), 넌스 센티넬, 풀 분리, 15분 TTL, `AUTH_CHANGED` 소거, 위 A·B·C 규칙 전체와 **1단계 URL 기본 안전 규칙(`provides.checkUrls`)**을 구현한다(대응표는 메인 프로세스 RAM `Map` 보관 후 소거 시 삭제, V8 GC 한계는 0절 명시). Windows 배포본에서는 `.node`·`.sha256` 누락·불일치 시 JS 폴백을 절대 쓰지 않고 닫힌 실패한다.
3. **네이티브 RAM 전용 대응표(풀·칸 분리), 활성 넌스 보호, 3모드 복원 (마스터 4-2절 정합):**
   - **2개 풀 + 칸 분리:** 대응표는 네이티브 RAM(`zeroize`)에 **게이트웨이 풀**과 **클립보드 풀(`(memberHash, compartmentId)`별 격리)**로 물리 분리한다. `synk:shield-pii-clear`와 화면 잠금은 현재 칸의 클립보드 풀만 소거해 진행 중 게이트웨이 AI 호출에 간섭하지 않고, **`AUTH_CHANGED`·로그아웃·종료 시에는 두 풀(클립보드 + 게이트웨이)을 모두 즉시 0 덮어쓰기**한다.
   - **게이트웨이 공용 인터페이스 (마스터 4-2절 일치):**
     - `mask(text 또는 조각 배열, { mode, policy }) → { masked, handle, found }`
     - `unmask(handle, text, { mode: 'strict' | 'gateway' | 'clipboard', segment }) → { ok, text, restoredCount, unknownCount }`
     - `clear(handle)`
     - 모든 센티넬은 호출·세션 고유 넌스를 항상 포함한다(`⟪PII_<nonce>:종류:번호⟫`). **입력에 이미 현재 활성 풀의 유효 센티넬(`⟪PII_<activeNonce>:...⟫`)이 있으면 리터럴로 이스케이프하지 않고 보존**하고, 그 밖의 알 수 없는 `⟪PII` 리터럴만 가림 전 치환·복원 뒤 원복한다(다중 턴 대화에서 1·2회차 센티넬 모두 복원 가능!).
   - **3가지 복원 모드 명확 분리:**
     1. **`strict` 모드 (게이트웨이 Proof 등):** 조각별 토큰 종류·순서·횟수 검증, 어긋난 조각은 원문 폴백, 모르는 넌스·깨진 토큰은 `EGRESS_UNMASK_FAILED`. 게이트웨이는 `finally`에서 `clear(handle)` 즉시 호출.
     2. **`gateway` 모드 (게이트웨이 일반 AI 요약·교정·생성):** 이번 호출 넌스의 알려진 토큰은 순서 변경·반복·생략을 허용하되, 모르는 넌스나 깨진 토큰 조각이 나오면 `EGRESS_UNMASK_FAILED`로 결과 폐기.
     3. **`clipboard` 모드 (클립보드 방패):** 순서 검사 없음. 현재 `(memberHash, compartmentId)`의 활성 클립보드 넌스 풀 전체에서 아는 센티넬만 치환하고 모르는 센티넬은 그대로 둔 채 치환·미치환 건수를 안내.
   - **TTL 정책:** 클립보드 풀은 고정 15분 TTL(만료 2분 전 1회 15분 연장 가능)이며 화면 잠금·로그아웃·`AUTH_CHANGED`·`가명 기록 즉시 비우기` 시 즉시 `zeroize`.
4. **Windows 클립보드 실시간 방패 (네이티브 완결 · Opt-in 기본 꺼짐 · 단축키 `Ctrl+Alt+Shift+V` / 복원 `Ctrl+Alt+Shift+R`):**
   - **감지 시 RAM 미적재 & 쓰기 직전 단일 `OpenClipboard` 재검증:** `shield-host`가 `AddClipboardFormatListener`를 받으면 **단일 `OpenClipboard` 잠금 구간 안에서** ① `ExcludeClipboardContentFromMonitorProcessing`·`Clipboard Viewer Ignore` 존재 시 즉시 건너뜀, ② `CanIncludeInClipboardHistory`·`CanUploadToCloudClipboard`는 `GetClipboardData`로 4바이트 `DWORD` 값을 읽어 `0`일 때만 건너뛰고 `1`이면 정상 검사, ③ PII 건수와 `seqNo`만 판별해 포커스 비탈취 배너를 띄운다(**이 시점에는 원문을 15분 RAM 풀에 아직 적재하지 않는다!**).
   - **「가리고 붙여넣기」(`Ctrl+Alt+Shift+V` 또는 배너 클릭) & 「클립보드 직접 복원」(`Ctrl+Alt+Shift+R`):**
     - 가리고 붙여넣기 시: ① 이전 포그라운드 창 핸들 기억 → ② 수식키 떼어짐 최대 800ms 대기(800ms 초과 또는 포그라운드 창 변경 시 `SendInput` 미실행, 수동 복사 안내) → ③ **단일 `OpenClipboard` 잠금 안에서 현재 `seqNo`가 감지 시점 `seqNo`와 여전히 같고 제외 포맷이 아님을 재확인**(다르면 그사이 다른 내용이 복사된 것이므로 즉시 취소!)한 뒤에만 네이티브에서 마스킹·클립보드 풀 적재·제외 표식(`DWORD=0` 포함)과 함께 클립보드 기록 → ④ 포그라운드 창 그대로일 때 `Ctrl+V` 합성 입력 → ⑤ 가린 글 유지(자동 원문 되돌림 없음).
     - 클립보드 직접 복원(`Ctrl+Alt+Shift+R`): AI 답변을 복사한 뒤 단축키를 누르면 네이티브가 클립보드 풀에서 현재 `(memberHash, compartmentId)` 센티넬을 직접 복원해 클립보드(제외 표식 포함)에 써 **클립보드 방패 주 경로 전체에서 렌더러·IPC 원문 전달 0바이트**를 지킨다! (PC 보안 방 미리보기 화면에서 사용자가 직접 붙여 넣어 확인하는 용도만 `synk:shield-pii-mask`/`unmask` IPC 사용).
   - **로그인 전용과 트레이 정직 표시:** 1단계 솔리오 통합 Shield IPC는 로그인 회원 전용(`accountCall`)이며, 미로그인·로그아웃·네이티브 미탑재/무결성 실패 시 트레이에 즉시 **「보호 꺼짐」**을 표시한다.

### 4.4 모듈 D — 2단계 예정(별도 후속 장): 일상 AI 사기, 딥페이크, 계약서 방패 (`shield-media`)

1단계 코어 안정화 뒤 별도 오리진 판 후속 장으로 분리해 구현한다. **1단계에는 이미 URL 기본 안전 규칙(호모그래프·퓨니코드·유사 기관 도메인 편집 거리·단축 URL·비공개 공유 경로 차단 목록)이 Rust `shield-core`와 JS 폴백 양쪽에 내장되어 `provides.checkUrls`가 실제 판정(`safe`/`caution`/`block`)을 반환**한다(마스터 5단계 바깥 읽기 갈래 개통 충족!). 2단계에서 상류 실사 통과 피싱 블룸필터, `c2pa-rs`(`default-features=false`), 딥페이크 신호(단정 금지), `RapidOCR` 계약서 독소조항, 단독 경량 앱, macOS 상시 가드를 추가한다.

---

## 5. 최소 자료 모양 4원칙, 마스터 등록 명세·IPC 10개 계약 및 확정 문구표

### 5.1 최소 자료 모양 4원칙 및 마스터 저장 규약 (`m-<memberHash>`)

1. **칸 물리 분리:** 설정·진단 요약 이력은 `userData/Shield/m-<memberHash>/<compartmentId>/`로, 격리 금고는 `%LOCALAPPDATA%\SYNK\Shield\quarantine\m-<memberHash>\<compartmentId>\`로 물리 분리한다(`m-` 접두 통일). 원자 쓰기 직전 계정·칸·세대·회원/칸 삭제 잠금을 재확인한다.
2. **외부 출구 단일화:** 1단계 코어 검사 엔진 외부 송신·연결 시도는 `0`이다. 유일한 외부 연결은 메인 JS `shield-updater.cjs`의 서명 번들 단방향 수신뿐이며 마스터 출구 예외표 「업데이트」 칸에 등록한다.
3. **3단 민감도 꼬리표:** `shield-pii` 탐지 결과는 마스터 3-2절·4-2절에 따라 주민번호·외국인등록번호를 `sensitive_raw` 승격 신호로, 계좌 번호를 목적 무관 상시 가림 대상으로 넘긴다.
4. **주체 키 통째 삭제 및 공통 칸 삭제 직렬화:** `shield.manifest.cjs`의 `wipeMember`와 `wipeCompartment`가 **`quarantine.lock` 배타 락 획득 및 진행 중 격리/복원 종료 대기 후** 순수 메인 JS로 `userData/Shield/m-<memberHash>/[<compartmentId>/]`와 `quarantine/m-<memberHash>/[<compartmentId>/]`를 함께 통째 삭제하고, `wipeVolatile`이 RAM 대응표와 진행 중 스캔을 소거한다. 디버그 로그에는 클립보드 본문·비밀키 원문·파일 내용·PII 원문을 0바이트만 남긴다.

### 5.2 마스터 등록 명세 및 솔리오 IPC 10개 계약 (`desktop/src/products/shield.manifest.cjs`)

- **등록 명세:** `key: 'shield'`, `form: 'core'`(화면 얼굴은 점검실 `pc` 키를 흡수한 「PC 보안」 방), `ipc.prefix: 'shield'`, `lifecycle: { accountChanged, wipeVolatile, wipeCompartment, quit, wipeMember, eager: true }`, `provides: { piiEngine, checkUrls }`.
- **게이트웨이 및 Filter 연결 (마스터 4-3절):** `ai-egress.cjs`는 IPC 없이 메인 안에서 `shield-bridge.cjs`의 `piiEngine`(`mask`/`unmask`/`clear`)과 1단계 `checkUrls`를 직접 부른다(렌더러 경유 0). Filter 2단계 곁창의 주소 판정은 `call('shield.check-urls')`가 `provides.checkUrls`를 부르며 별도 공개 IPC를 늘리지 않는다.
- **보안 경계:** **요청 IPC 10개 전체는 로그인 회원 전용 `accountCall`과 계정 열쇠(`accountKey`), 세대 번호(긴 스캔 결과가 전환 뒤 도착하면 폐기)**를 거친다(마스터 4-3절·5-3절·G1 채널 스냅샷 10개 정확 일치!). `compartmentId`는 렌더러 인자를 믿지 않고 메인의 현재 칸과 대조하며, `desktop/src/preload/shield.fragment.cjs`가 자체 지역 `only()` 허용 목록과 크기 상한을 강제한다.

| # | IPC 채널 (요청 10개) | 인자 계약 (닫힌 허용 목록) | 동작 및 보안 경계 |
|---|---|---|---|
| 1 | `synk:shield-snapshot` | `{}` | 보호 상태, 토글, 룰/DB 버전·만료/노후, 기본 가림 폴백 여부, **`pendingFindings`(배경 다운로드 미조치 `findingId` 목록)**, **`pendingPins`(미결 MCP 보류 + diff)**, **`watchedDirs`(감시 폴더 `id`·이름)**, **`mcpPolicies`(서버별 `serverKey`·이름·DLP 모드)**, 현재 칸 격리 건수(타 칸 참고 건수), 활성 클립보드 TTL 남은 시각 반환 |
| 2 | `synk:shield-scan-host` | `{ includeBrowserExt: boolean }` | 기존 `pcAudit` + SecurityCenter2 등록 백신 + 활성 브라우저 확장(`Preferences`+`Extensions/*/*/manifest.json`) 비동기 통합 스캔(`scanId`·세대 반환, Windows Update 후속 알림) |
| 3 | `synk:shield-scan-path` | `{ action: 'pick' \| 'start' \| 'cancel', kind?: 'file' \| 'dir', pickId?: string, mode?: 'yara' \| 'secrets' \| 'cve' \| 'all', scanId?: string }` | OS 대화 상자 불투명 `pickId`(1회용, 5분) 발급, 스캔 시작(탐지 행마다 불투명 `findingId` 반환), 스캔 취소 통합(렌더러 경로 문자열 수신 0) |
| 4 | `synk:shield-scan-mcp` | `{ action: 'audit' \| 'wrap' \| 'unwrap' \| 'restore-all' \| 'reset-pins', hostId?: string, serverName?: string }` | `audit`은 설정 파일 **비실행 정적 감사**, `wrap`/`unwrap`/`restore-all`/`reset-pins`는 호스트 확인 후 `withFileLock`+CAS 정밀 편집(백업 덮어쓰기 금지) 및 `MCP_PIN_TAMPERED` 복구 |
| 5 | `synk:shield-approve-mcp-pin` | `{ pendingId: string, decision: 'approve' \| 'reject' }` | 보류 큐 `pendingId`만 수신, OS 사용자 공용 고지 포함 호스트 확인 후 `LockFileEx` 원자 핀 장부 갱신 |
| 6 | `synk:shield-pii-mask` | `{ text: string(최대 200KB), mode: 'preview' }` | PC 보안 방 가림 미리보기 전용(실제 클립보드 방패는 네이티브 완결, 렌더러 원문 0바이트) |
| 7 | `synk:shield-pii-unmask` | `{ text?: string(최대 200KB), handle?: string, extendTtl?: boolean }` | PC 보안 방 미리보기 복원(현재 `(memberHash, compartmentId)` 클립보드 풀 범위 대조) 및 만료 2분 전 1회 TTL 연장 통합(클립보드 직접 복원은 `Ctrl+Alt+Shift+R` 네이티브 완결) |
| 8 | `synk:shield-pii-clear` | `{ handle?: string }` | 현재 칸 클립보드 풀 즉시 `zeroize`(게이트웨이 풀 불간섭; `AUTH_CHANGED`·로그아웃 시 두 풀 모두 소거) |
| 9 | `synk:shield-quarantine-act` | `{ action: 'list' \| 'quarantine' \| 'restore' \| 'delete', targetId?: string, conflictMode?: 'rename-copy', pickId?: string }` | 현재 회원·칸 목록 조회, **격리·복원·영구 삭제 세 동작 모두 호스트 확인 필수**, 복원 충돌 시 `rename-copy`·`pickId` 탈출구 지원 |
| 10 | `synk:shield-config-and-bundles` | `{ action: 'set-config' \| 'update-bundles' \| 'wipe-data' \| 'dismiss-finding', config?: { downloadGuard?, clipboardGuard?, shortcut?, watchedDirPickId?, watchedDirRemoveId?, mcpServerDlp?: { serverKey, mode: 'alert' \| 'block' } }, bundleIds?: ('yara-core' \| 'osv-index')[], wipeScope?: 'compartment' \| 'member', findingId?: string }` | 상시 가드·감시 폴더·단축키·서버별 DLP 설정, `bundles.lock`+컴파일 검증 번들 갱신, 호스트 확인 후 칸·회원 통째 삭제, `확인하지 못함` 항목 확인 닫기 통합 |

메인에서 렌더러로 가는 알림 채널 2개: `synk:shield-progress`(스캔 진행·Windows Update 후속 채움), `synk:shield-alert`(다운로드 탐지·MCP Rug Pull 보류·트레이 상태 변경).

### 5.3 UI 구조 및 디자인 바닥선 (대표 홈페이지 시안 준수)

2026-12-09 유호님 디자인 바닥선([대표 홈페이지 시안](../../디자인/synk.im_두줄기_리디자인_20261208/시안/site/))을 따른다.

- **시각 톤:** 순수 흑(`#0a0a0a`)과 순수 백(`#ffffff`) 단일 면 + `1px` 헤어라인 + `SUIT`와 `Inter Tight` 굵기 대비(`300` 대 `700`). 백신 앱 특유의 초록 네온 방패, 글로우, 카드 중첩, 알약 태그 남발을 전면 금지한다.
- **상단 신호등 4상태 집계 규칙 (최근 스캔 + 미조치 알림 기준):** 위험(`#DC2626`, `즉시 중단 권장` ≥ 1) > 주의(`#D97706`, `확인 필요` ≥ 1 또는 `BUNDLE_STALE`) > **미확인(`#6B7280`, 위험·주의 0건이나 활성 `확인하지 못함` ≥ 1 — 절대 초록 금지!, 사용자가 `확인함`으로 닫으면 해제)** > 안전(`#16A34A`, 전 항목 `확인된 위험 없음`).
- **정보 구조 (한 화면 4구역, 3줄 카드 원칙):** 상단 신호등 상태 줄 + 4개 탭(`PC 보안`, `앱과 AI 도구`, `개인정보 방패`, `격리 금고`) + 3줄 결과 행 + 하단 프라이버시 상태 줄(`모든 검사는 이 기기 안에서 오프라인으로 진행됩니다. 보안 규칙을 최신화할 때만 단방향으로 규칙 파일을 받습니다.` + 룰·DB 최신 날짜 + CC-BY 출처 링크 + `가명 기록 즉시 비우기`).

### 5.4 확정 문구표 (네온 확정, 가운뎃점·줄표·빗금·느낌표 및 내부 용어 금지)

- 방 제목: `PC 보안` (부제 `SYNK Shield`)
- 첫 화면 제목: `내 PC와 개인정보, AI 도구 보안까지 한곳에서 지킵니다.`
- 보조 설명: `파일과 개인정보를 밖으로 보내지 않고 이 기기 안에서 바로 검사합니다.`
- 주요 버튼: `지금 바로 점검하기`, `파일이나 폴더 골라 검사`, `개인정보 가리고 붙여넣기`, `원래 값으로 되돌리기`, `가명 기록 즉시 비우기`, `안전하게 격리하기`, `원래 자리로 복원`, `다른 이름으로 복원`, `다른 폴더로 복원`, `격리 파일 영구 삭제`, `보안 규칙 최신화`, `AI 도구 보호 켜기`, `모든 설정 원래대로 되돌리기`, `보호 목록 다시 초기화`, `Windows 보안 열기`, `권한 설정 확인`, `비밀키 자리 열기`, `변경 내용 확인`, `시간 15분 늘리기`, `확인함`
- 4개 탭 이름: `PC 보안`, `앱과 AI 도구`, `개인정보 방패`, `격리 금고`
- 신호등 배지: `확인된 위험 없음`, `확인 필요`, `즉시 중단 권장`, `확인하지 못함`
- 상단 요약 (미확인 상태): `일부 항목을 확인하지 못했습니다. 상세 목록을 살펴봐 주세요.`
- 클립보드 안내:
  - 배너: `복사한 내용에서 개인정보 {count}건이 감지되었습니다. 가리고 붙여넣을까요?`
  - 수동 복사 폴백: `가린 글이 복사되었습니다. 직접 붙여넣어 주세요.`
  - 비밀번호 관리자: `비밀번호 관리자에서 복사한 항목은 읽지 않고 자동으로 건너뜁니다.`
  - OS 기록 한계 안내: `Windows 클립보드 기록이나 클라우드 동기화가 켜져 있으면 복사 순간의 원문이 OS 기록에 남을 수 있습니다.`
- 트레이 상태: `PC 보안 켜짐`, `보호 꺼짐`
- 폴백·예외·복구 안내:
  - 기본 가림 폴백: `기본 가림으로 동작 중`
  - 배포본 무결성 복구: `보안 엔진 무결성 확인에 실패해 보호와 외부 전송을 멈췄습니다. 솔리오를 다시 설치하거나 복구해 주세요.`
  - 이미 최신 번들: `이미 최신 보안 규칙입니다.`
  - OneDrive 자리표시: `이 PC에 내려받지 않은 클라우드 항목이라 검사하지 않았습니다.`
  - 미지원 형식: `이 형식은 아직 지원하지 않아 확인하지 못했습니다.`
  - `ACCESS_UNAVAILABLE`: `다른 프로그램이 사용 중이거나 접근 권한이 없어 검사하지 못했습니다.`
  - `FILE_MISSING_OR_REMOVED`: `파일이 이동되었거나 보안 프로그램에 의해 먼저 제거되었습니다.`
  - `QUARANTINE_DELETE_FAILED`: `파일이 사용 중이라 원본을 옮기지 못했습니다. 프로그램을 닫고 다시 시도해 주세요.`
  - `VAULT_KEY_UNAVAILABLE`: `격리 금고 열쇠를 열지 못해 기존 파일을 보호한 채 작업을 멈췄습니다.`
  - 복원 충돌: `같은 이름의 파일이 이미 있거나 원래 폴더를 찾지 못했습니다. 다른 이름이나 폴더로 복원해 주세요.`
  - 미고정 파이썬 의존성: `버전이 고정되지 않아 정확한 취약점 확인이 어렵습니다.`
  - 등급 미표기 취약점: `위험 등급이 표기되지 않은 취약점이 발견되었습니다. 내용을 확인해 주세요.`
  - `HARD_LINK_WARNING`: `이 파일은 다른 자리에도 연결되어 있습니다. 격리 전 연결된 위치를 확인해 주세요.`
  - OS 공용 MCP 확인: `이 PC의 모든 솔리오 계정에 공통 적용되는 AI 도구 설정입니다. 계속할까요?`
- MCP 경고:
  - `MCP_INJECTION_BLOCKED`: `새 AI 도구의 설명에서 의심스러운 지시 문구가 감지되어 실행을 보류했습니다.`
  - `MCP_PIN_TAMPERED`: `AI 도구 보호 목록의 무결성 확인에 실패해 모든 도구 실행을 보류했습니다. 보호 목록 다시 초기화로 다시 등록할 수 있습니다.`
  - `MCP_LOCK_TIMEOUT`: `다른 AI 도구가 설정을 갱신하는 중이라 잠시 뒤 다시 시도해 주세요.`
  - Rug Pull 경고: `이 AI 도구의 설명이 이전에 확인한 내용과 달라졌습니다. 실행하기 전에 변경된 내용을 확인해 주세요.`
- 2단계 딥페이크 안내(단정 금지): `합성 의심 신호가 높습니다. 송금이나 회신 전에 공식 번호나 가족에게 직접 확인해 주세요.`
- 오류 안내 문구:
  - `AUTH_CHANGED`: `로그인 계정이 바뀌어 검사를 멈추고 임시 기록을 지웠습니다.`
  - `SIGNATURE_INVALID`: `보안 규칙 서명이 맞지 않아 적용하지 않았습니다. 잠시 뒤 다시 시도해 주세요.`
  - `BUNDLE_DOWNGRADE`: `이전 버전의 보안 규칙은 안전을 위해 적용하지 않았습니다.`
  - `BUNDLE_EXPIRED`: `유효 기간이 지난 보안 규칙 파일이라 적용하지 않았습니다.`
  - `BUNDLE_COMPILE_FAILED`: `새 보안 규칙을 불러오지 못해 기존 규칙을 그대로 유지했습니다.`
  - `BUNDLE_STALE`: `보안 규칙이 오래되었습니다. 보안 규칙 최신화로 갱신해 주세요.`
  - `UNSAFE_PATH`: `연결 폴더나 네트워크 경로, 예약 장치 이름은 안전을 위해 검사하지 않았습니다.`
  - `FILE_CHANGED`: `검사한 뒤 파일 내용이 바뀌어 격리를 멈췄습니다. 다시 검사해 주세요.`
  - `ZIP_BOMB_SUSPECT`: `압축 해제 크기가 비정상적으로 커서 검사를 멈췄습니다.`
  - `ARCHIVE_LIMIT`: `압축 용량이나 중첩 제한을 넘어 전체를 확인하지 못했습니다.`
  - `SCAN_TIMEOUT`: `파일 검사 시간이 길어져 안전하게 멈췄습니다.`
  - `SIZE_LIMIT`: `용량이 커서 앞뒤 핵심 구간만 검사했습니다.`
  - `EGRESS_GUARD_DOWN`: `개인정보 보호 엔진에 오류가 생겨 안전을 위해 외부 전송을 멈췄습니다.`
  - `EGRESS_UNMASK_FAILED`: `응답의 개인정보 복원 검증에 실패해 결과를 버렸습니다.`

---

## 6. 구현 시 검증 계획과 유호님 확인이 필요한 쟁점 4건

### 6.1 1단계 구현 완료 검증 기준 (정량·재현 가능 기준)

1. **탐지 회귀 및 오탐 고정 표본:**
   - EICAR 시험 문자열은 **메모리 버퍼 런타임 조립**으로 스캔해 100% 탐지한다.
   - YARA-X 정상 파일 오탐은 고정 표본(솔리오 배포 번들 전체 + 저장소 고정 합성 PE·스크립트 정상 표본 200개)에서 **오탐 0건**을 통과한다.
   - 한국어 PII는 Rust 네이티브와 JS 폴백 모두 ① `solio-mentor-model.mjs` 기존 9종 시험 말뭉치 **100% 패리티 일치**, ② **신규 100건 표본**(2020.10 이전 주민번호 10, 2020.10 이후 임의 주민번호 10, 외국인등록번호 5, 사업자번호 10, 법인등록번호 5, 카드 10, 계좌 10, 연락처 10, 이메일 5, 주소 5, API 키 20 = 총 100건) **100% 탐지**, ③ 자유 글 오탐 표본(주문번호, 운송장 번호, `sk-telecom`, `mask-icon`, `task-list` 총 50건) **오탐 0건**을 통과한다.
   - MCP는 정적 감사 중 **서버 프로세스 실행 0회**, 악성 설명 인젝션·숨은 제어 문자·`serverKey` 버전 변경 후 Rug Pull·`instructions`/`prompts`/`resources` 변조·**보류 중 `tools/call` 차단**·**서버별 DLP `block` 모드 실차단** 100% 통과와 정상 MCP 도구 설명(속성 키 순서·목록 순서 뒤바뀜 포함) 50건 오탐 0건을 통과한다.
2. **역공격, 원자 격리, 게이트웨이, 클립보드, 성능, Zero-Cloud 검증:**
   - `ZIP_BOMB_SUSPECT` vs `ARCHIVE_LIMIT` 분리, 전 조상 심볼릭·정션·`DRIVE_REMOTE` 차단 vs 하위 `node_modules` 정션 건너뜀(`확인하지 못함`), OneDrive `RECALL_ON_OPEN`/`DATA_ACCESS` 파일·폴더 0회 열기, `64 MiB` 초과 부분 검사(`mtimeNs`+중간 청크 해시 대조), 다운로드 공유 위반 백오프 재시도, 비활성 브라우저 확장 제외, `확인하지 못함` 상단 초록 배제 및 닫기 해제.
   - 격리↔복원 바이트·원본 DACL·**모든 이름 있는 ADS(`Zone.Identifier` 포함)** 일치, `ReplaceIfExists=false` 및 `rename-copy`/`pickId` 충돌 복원, `committed` 재시작 시 `FileId`+`fullSha256`+`adsManifestSha256` 불일치 신파일 보존, `restore-journal` 임시 `.tmp` 회수, 타 볼륨(D:→C:) 격리·복원, 하드 링크 경고, `quarantine.lock` 직렬화 `wipeMember`·`wipeCompartment` 순수 JS 금고 삭제, IPC 9 전 동작 호스트 확인.
   - 게이트웨이 연동: Rust·JS 폴백 모두 `strict`·`gateway`·`clipboard` 3모드 복원, 모르는 넌스 `EGRESS_UNMASK_FAILED`, **Windows 배포본 핀 누락/불일치 닫힌 실패**, 실행 중 오류 폴백 없는 `EGRESS_GUARD_DOWN`, 1단계 `provides.checkUrls`(Rust·JS 공통) 기본 규칙 판정, 스캔 풀(2)·PII 풀(8) 격리.
   - `stdio` 래퍼 투명성(Job Object 트리 정리·`LockFileEx` 다중 MCP 동시 기동 핀 무손실·`withFileLock`+CAS 정밀 언래핑 `restore-all`·`.old.exe` 교체), 번들 서명 불일치·종류 바꿔치기·만료·다운그레이드·컴파일 실패·동시 갱신 역전 거부 및 `ALREADY_UP_TO_DATE` 정상 처리.
   - 클립보드: **방패 주 경로(`Ctrl+Alt+Shift+V`/`R`) 렌더러·IPC 원문 0바이트**, `OpenClipboard` 단일 락 + `DWORD=0` vs `1` 판별 + 쓰기 직전 `seqNo` 재확인, 다중 턴 기존 활성 넌스 보존, 칸별 클립보드 풀 격리, `AUTH_CHANGED`/로그아웃 시 **두 풀 모두** `zeroize` 및 화면 잠금/`clear` 시 클립보드 풀만 `zeroize`, 메모장·크롬·카카오톡 PC·Excel 실기 `Ctrl+Alt+Shift+V` 및 Excel `Ctrl+Alt+V` 무충돌 검증.
   - 성능: 1층 PII 4KB 한국어 텍스트 `< 5ms`(일반 x64 노트북 기준), PC 통합 감사 기본 항목 `< 4초` + Windows Update 비동기 분리.
   - Zero-Cloud 4중 증명: `cargo tree -e features` + `cargo metadata` 네트워크 크레이트·Windows 네트워크 플래그 0건, PE IAT 네트워크 DLL·송수신 심볼 0건, `cargo clippy --all-targets -- -D warnings` 통과, 네트워크 차단 환경 `synk-shield-cli` 및 **전 기능 실행 `shield-napi` 시험 프로세스** 연결 시도 0회.
3. **라이선스, 고지, 마스터 관문 및 화면 마감:**
   - `cargo-deny` + `SBOM.json` + 전체 허용 라이선스 `THIRD_PARTY_NOTICES.txt` 감사 통과(위반·누락 0건).
   - 마스터 G1 채널 스냅샷(요청 IPC 10개 정확 일치), 1440px 및 솔리오 최소 창 크기 실기 캡처에서 대표 홈페이지 시안 바닥선 대조 통과, 가로 넘침·콘솔 오류 0건.
   - 통합 확인 명령(PowerShell 5.1 호환): `node tools/check-shield-gates.mjs` (`cargo test`, `cargo clippy`, `cargo deny`, `node --test desktop/tests/shield-bridge.test.cjs`, PE IAT·SBOM·고지 검사 순차 실행).

### 6.2 유호님 최종 확인이 필요한 쟁점 4건

아래 4건은 3사 사전 설계 검토(r1~r3)와 마스터 설계 v0.5 확정 사항을 반영한 최종 추천안입니다.

1. **1단계 배포 형태 및 범위 (추천: 솔리오 PC 통합, 로그인 회원 전용, Windows x64, MCP `stdio` 전용):** 1단계는 별도 앱 창 없이 솔리오 점검실 「내 PC 진단」(`pc`)을 「PC 보안」으로 올려 흡수하고(마스터 결정 2 일치, 요청 IPC 10개), Windows x64·`stdio` MCP 래퍼·1단계 URL 기본 규칙에 집중하며, 부모님과 일반인용 단독 경량 앱·macOS 상시 가드·사기/딥페이크/계약서는 2단계 후속 장으로 나눕니다.
2. **1단계 경량화 범위 (추천: 무거운 외부 바이너리 전면 제외):** `osquery`, `CAPA`, `Trivy`(합산 200MB 이상)를 1단계에서 빼고 기존 PC 진단 N-API + 순수 Rust 다운로드 `YARA-X`·비밀키·Lockfile/오프라인 OSV DB로 가볍게 구성합니다(정확한 설치본 증량은 `yara-x` 첫 빌드에서 실측해 보고합니다).
3. **클립보드 개인정보 방패 기본 동작과 단축키 (추천: Opt-in 기본 꺼짐, 자동 치환·자동 원문 되돌림 금지, `Ctrl+Alt+Shift+V` / 복원 `Ctrl+Alt+Shift+R`):** 상시 클립보드 감시는 사용자가 켤 때 활성화하고, 자동 치환 대신 포커스 비탈취 1줄 배너 클릭이나 브라우저(`Ctrl+Shift+V`)·Excel(`Ctrl+Alt+V`)과 충돌 없는 **`Ctrl+Alt+Shift+V`**로만 가명화 붙여넣기를 실행합니다(원문은 네이티브 안에서 완결하며 자동 원문 되돌림 레이스 방지를 위해 가린 글 유지).
4. **2층 문맥 AI PII 모델 처리 (추천: 1단계 규칙·체크섬만 확정, 문맥 AI 모델은 한국어 실측 뒤 2단계 보류):** 한국어 미지원 모델(`urchade/gliner_multi_pii-v1`)을 제외하고 1단계는 5ms 미만 규칙·체크섬 엔진으로 완결하며, 한국어 학습 다국어 NER 후보는 합성 한국어 PII 표본 실측을 통과한 뒤 2단계 온디맨드 팩으로 넣습니다.

---

## 7. 사전 설계 3자 검토 경과 및 r3 마감 진단

운영 원칙의 사전 설계 3자 검토 및 `r1~r3` 핑퐁 차단 규칙에 따라 아래 3회차를 마치고 v0.4로 설계서를 마감했다.

- **r1 (v0.1, Claude 단독 사전 검토 `WaveB_SYNK_Shield_검토_Claude_r1_20261209.md`):** P0 0건, P1 14건, P2 15건, P3 7건 → v0.2에 전량 반영 및 마스터 v0.5 정합.
- **r2 (v0.2, 3자 정면 교차 검토 `shift-shield-design-r2-20261209`):** GPT 6.2 아스트라 33건(P1 32), Claude Fable 5.2 29건(P1 5), 카본 high 17건(P1 12) = 총 79건 → v0.3에 전량 반영.
- **r3 (v0.3, 3자 재검토 `shift-shield-design-r3-20261209`):** GPT 6.2 아스트라 24건(P1 21), Claude Fable 5.2 17건(**P1 1건**으로 급감), 카본 high 11건(P1 8) = 총 52건 → **52건 전량 v0.4에 반영 마감.**
- **r3 원인 3분류 진단:** r3에서 남은 지적은 구현 모델 역량이나 아키텍처 방향 문제가 아니라, r2에서 보강한 세부 계약(격리·복원 저널, DACL/ADS, MCP 보류 호출 차단, `clippy.toml` 개별 경로, `snapshot` 필드, JS 폴백 `checkUrls`) 사이의 **인접 절 정합 틈새(설계 미비)**였다. 52건을 v0.4에 모두 봉합했고, 운영 원칙대로 무한 r4 설계 핑퐁을 멈춘 뒤 6.2절 쟁점 4건과 함께 유호님 최종 확인(`유호님께`)으로 올린다.
