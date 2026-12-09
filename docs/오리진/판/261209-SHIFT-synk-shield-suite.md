# SYNK Shield: 검증 오픈소스 조합 AI 시대 통합 PC·앱·개인정보·사기 방패

- 상태: 보류
- 부서: SHIFT
- 크기: 큼
- 차례: 6
- 만든날: 2026-12-09
- 결과:
- 검수:
- 유호님: 보셨음: 유호님 2026-12-09 쟁점 4건 추천안대로 전부 확정

## 한 문장

상용 안전 오픈소스(BSD-3-Clause·MIT·Apache-2.0)를 메모리 안전한 Rust 코어(`experiences/synk-shield/`) 위에 조합해, PC 보안(기존 PC 진단 N-API 병합·SecurityCenter2 등록 백신·브라우저 확장 2단계 경로·다운로드 YARA-X·청크 AEAD 격리 금고)·앱과 AI/MCP 보안(Gitleaks 비밀키·오프라인 OSV CVE·MCP 설정 비실행 정적 감사 및 `stdio` 전용 래퍼와 정렬 RFC 8785 핀닝)·로컬 개인정보 실시간 방화벽(한국어 9종 패리티 + 금융 체크섬·네이티브 RAM `zeroize`·솔리오 게이트웨이 3모드 공용 엔진·1단계 URL 기본 안전 규칙)을 PE IAT 네트워크 DLL 0건인 Zero-Cloud 구조로 솔리오 PC 앱(점검실 「PC 보안」, Windows x64 1단계, 요청 IPC 10개)에 통합한다.

## 근거

- https://github.com/VirusTotal/yara-x : BSD-3-Clause 순수 Rust 악성코드·스크립트 패턴 매칭 엔진으로 메모리 안전성과 고속 로컬 파일 스캔을 제공하며, MIT 룰(`ReversingLabs`)·자체 Apache-2.0 원문 룰을 기기에서 직접 컴파일한다. (2026-12-09 확인)
- https://github.com/gitleaks/gitleaks : MIT 라이선스 비밀키·API 토큰 유출 탐지 표준 규칙 체계를 제공한다. (2026-12-09 확인)
- https://google.github.io/osv.dev/data/ : 생태계별 라이선스(GitHub Advisory·PyPI·Go CC-BY-4.0, RustSec CC0)를 필터링해 오프라인 인덱스로 빌드하면 사용자 패키지 목록 외부 송신 0바이트로 CVE를 판별할 수 있다. (2026-12-09 확인)
- https://github.com/protectai/llm-guard : MIT 라이선스 LLM 입출력 DLP·인젝션 다층 가드 구조를 참고해, MCP 도구 중독·Rug Pull 2겹 핀닝과 로컬 RAM `zeroize` 대응표 구조를 설계한다. (2026-12-09 확인)
- 내부 정본 근거:
  - 유호님 2026-12-09 지시: 4번 SYNK Shield를 PC·앱·AI/MCP·개인정보 통합 보안으로 설계 + 솔리오 통합 합류 마스터 설계 v0.5(8절 결정 2: 점검실 「내 PC 진단」을 「PC 보안」으로 올려 흡수).
  - 상세 정밀 설계 정본: `docs/SHIFT/신규5종_20261209/WaveB_SYNK_Shield_초기설계_20261209.md` (v0.4, 3자 사전 설계 검토 r1~r3 전량 반영 마감 및 마스터 설계 v0.5 정합).
  - 기존 재사용 자산: `desktop/windows-pc-audit/`, `desktop/src/pc-audit-native.cjs`, `desktop/src/solio-motif-binder.cjs`, `desktop/renderer/solio-mentor-model.mjs`, `experiences/solo-backup-rust/`.

## 참고할 최고 사례

- https://github.com/VirusTotal/yara-x (2026-12-09 확인): 가져올 것은 순수 Rust 메모리 안전 고속 시그니처 스캔 엔진과 원문 룰 기기 컴파일이다. 가져오지 않을 것은 커널 드라이버 기반 침습적 백신 후킹(Windows Defender와 공존)과 무거운 외부 바이너리(`osquery`·`CAPA`·`Trivy`) 번들링이다.
- https://github.com/protectai/llm-guard (2026-12-09 확인): 가져올 것은 다층 DLP·인젝션 탐지와 엔진 내부 대응표 보관 구조다. 가져오지 않을 것은 원격 클라우드 프록시 전제와 1단계 HTTP MCP 포트 개방이다.
- 격차: `docs/오리진/자산/SHIFT.md`의 솔리오 PC 앱(`desktop/README.md`, `desktop/windows-pc-audit/`)은 기본 OS 상태 진단에 머물러 있어 다운로드 YARA-X·격리 금고, 비밀키·OSV CVE 감사, MCP `stdio` 도구 핀닝, 한국어 PII 실시간 방화벽을 아우르는 Zero-Cloud 「PC 보안」(`/shield/`, `experiences/synk-shield/`) 축이 부재하므로 상용 안전 Rust 코어로 통합 공백을 메운다.

## 만들 것

- 상세 설계 정본: `docs/SHIFT/신규5종_20261209/WaveB_SYNK_Shield_초기설계_20261209.md` (v0.4, 0~7절). 2단계(일상 사기·피싱 상류 실사 블룸·C2PA·딥페이크·계약서 OCR·단독 경량 앱·한국어 실측 통과 시 2층 문맥 AI PII)는 별도 후속 장으로 분리해 착수한다.
- **1단계 (Windows x64 전용 · 솔리오 PC 앱 통합 · 로그인 회원 전용 `accountCall` — `experiences/synk-shield/` + `desktop/src/products/shield.manifest.cjs`):**
  1. Zero-Cloud Rust 코어(`shield-core`, `shield-host`, `shield-pii`, `shield-vuln`, `shield-mcp`, `shield-napi` 스캔풀 2/PII풀 8 분리, `shield-cli`): `YARA-X` 다운로드 스캔(공유 위반 백오프 재시도) + OneDrive `RECALL_ON_OPEN`/`DATA_ACCESS` 0회 열기 + 전 조상 리파스·`DRIVE_REMOTE` 차단 + 청크 ChaCha20-Poly1305 AEAD 격리 금고(`.synkq`, 회원·칸 물리 분리 디렉터리·`quarantine.lock` 직렬화·원본 DACL 및 모든 이름 있는 NTFS ADS 보존·복원 저널·충돌 탈출구·전 동작 호스트 확인), 기존 `pc-audit-win-x64.node` 결과 병합 + SecurityCenter2 등록 백신 + 활성 브라우저 확장(`Preferences`+`Extensions/*/*/manifest.json`), `Gitleaks` 비밀키 스캔, Lockfile(`go.mod`/`go.work` 포함) + 오프라인 OSV CVE 스캔(등급 미표기 별도 표시), MCP 비실행 정적 감사 및 `stdio` 전용 래퍼(`serverKey` 버전 제외·항목/전체 RFC 8785 핀닝·보류 중 `tools/call` 차단·`LockFileEx` 장부·`withFileLock`+CAS 정밀 언래핑·`.old.exe` 교체), 1단계 URL 기본 안전 규칙(`provides.checkUrls`, Rust/JS 공통).
  2. 개인정보 실시간 방화벽 및 게이트웨이 공용 엔진(`shield-pii` + macOS/개발 JS 폴백 동일 계약): `solio-mentor-model.mjs` 한국어 9종 100% 패리티 포팅 + 체크섬 필수(카드 Luhn·사업자·법인) vs 보조(주민·외국인) 분리, 활성 넌스 보존 센티넬(`⟪PII_<nonce>:종류:번호⟫`), 클립보드/게이트웨이 분리 RAM `zeroize`, 게이트웨이 3모드(`strict`/`gateway`/`clipboard`), Windows 클립보드 Opt-in 방패(네이티브 완결 렌더러 원문 0바이트·단일 `OpenClipboard` 락·`DWORD=0` 판별·쓰기 직전 `seqNo` 재확인·`Ctrl+Alt+Shift+V`/`R`·자동 원문 되돌림 없음).
  3. 솔리오 통합 화면(`점검실 > PC 보안`, 키 `pc` 유지, 요청 IPC 10개 마스터 G1 정확 일치) 및 4중 Zero-Cloud·라이선스·전체 허용 법적 고지 자동 관문(`cargo tree -e features`·`cargo metadata`·PE IAT 네트워크 송수신 심볼 0건·`cargo clippy --all-targets -- -D warnings`·네트워크 차단 `synk-shield-cli`/전 기능 실행 `shield-napi` 연결 시도 0회·`cargo-deny`·`SBOM.json`·`THIRD_PARTY_NOTICES.txt`).

## 하지 않을 것

- GPL/AGPL 카피레프트 오픈소스(`LuLu`, `OpenSnitch`, `ClamAV`, `Portmaster` 핵심, `Yara-Rules/rules`), 비상업 피드(`OpenPhish` 무료 피드), 상용 서면 미확인 피드(abuse.ch `URLhaus`/`ThreatFox`), 한국어 미지원 모델(`urchade/gliner_multi_pii-v1`)의 본체·번들 혼입
- 코어 검사 엔진(`shield-napi`·`shield-cli`)에 전이 의존성 포함 외부 전송 코드·PE IAT 네트워크 DLL 혼입 또는 사용자 파일·클립보드·비밀키·MCP 대화의 무단 외부 전송
- 1단계에서의 무거운 외부 바이너리(`osquery`·`CAPA`·`Trivy`), HTTP MCP 프록시 모드, 단독 앱 별도 배포, macOS 상시 가드, 커널 드라이버 OS 후킹, 클립보드 자동 원문 되돌림
- 사용자 동의 없는 파일 자동 삭제, 클립보드 자동 덮어쓰기, 정적 감사 중 미신뢰 MCP 서버 실행, 무결성 핀 불일치 시 조용한 폴백, 딥페이크 100% 진위 단정 표현

## 완료 조건

- [ ] `shield-core`·`shield-host`·`shield-pii`·`shield-vuln`·`shield-mcp`와 JS 폴백이 메모리 조립 EICAR·고정 정상 파일 표본(솔리오 번들 + 저장소 고정 합성 PE/스크립트 200개 오탐 0건)·한국어 9종 패리티 + 신규 PII/비밀키 정확히 100건 + 자유 글 오탐 50건·MCP 정적 감사 서버 실행 0회 + 악성/정상 MCP 50건(키/목록 순서 변동·보류 중 `tools/call` 차단·서버별 DLP `block` 실차단)·격리↔복원 청크 AEAD/원본 DACL/모든 ADS/`ReplaceIfExists=false`/`rename-copy`/4중 재시작 복구/`restore-journal`/타 볼륨/하드 링크/IPC 9 전 동작 호스트 확인·`ZIP_BOMB_SUSPECT` vs `ARCHIVE_LIMIT`·OneDrive 0회 열기·번들 서명/만료/다운그레이드/컴파일 실패/동시 역전 거부 및 `ALREADY_UP_TO_DATE`·`LockFileEx` 다중 MCP·CAS 정밀 언래핑·게이트웨이 3모드 연동(배포본 핀 누락/불일치 닫힌 실패·JS 폴백 `checkUrls`)·`quarantine.lock` 직렬화 `wipeMember`/`wipeCompartment` 시험을 Rust/Node 단위 시험 0실패로 통과한다.
- [ ] 4중 Zero-Cloud 검증(`cargo tree -e features`·`cargo metadata`·PE IAT 네트워크 송수신 심볼 0건·`cargo clippy --all-targets -- -D warnings`·네트워크 차단 `synk-shield-cli` 및 전 기능 실행 `shield-napi` 연결 시도 0회)과 `cargo-deny`·`SBOM.json`·전체 허용 라이선스 `THIRD_PARTY_NOTICES.txt` 감사가 0건 위반으로 통과한다.
- [ ] 솔리오 점검실 「PC 보안」 방(마스터 G1 요청 IPC 10개 정확 일치, 4상태 신호등 집계)과 클립보드 Opt-in 방패(주 경로 렌더러 원문 0바이트·`AUTH_CHANGED` 두 풀 모두 `zeroize`·메모장/크롬/카카오톡 PC/Excel 실기 `Ctrl+Alt+Shift+V`/`R`·Excel `Ctrl+Alt+V` 무충돌·`OpenClipboard` 단일 락/`DWORD=0` 미열람)가 확정 문구표와 대표 홈페이지 시안 바닥선(1440px·최소 창 크기 가로 넘침·콘솔 오류 0건)을 통과한다.
- 검수 행: 고객 화면 + 백엔드

## 재는 값

- 측정 경로: /shield/ (솔리오 PC 앱 점검실 「PC 보안」 통합 방, 키 `pc`)
- 들어올 길: 솔리오 PC 앱 점검실 `PC 보안`, 커스텀 목록·`Ctrl+K` 찾기 `PC 보안` / `SYNK Shield`, 트레이 상시 보호 토글
- 핵심 행동: 원클릭 PC·앱·MCP 종합 보안 점검 완료, 클립보드 PII 가명화 붙여넣기(`Ctrl+Alt+Shift+V`) 1회 실행, 의심 항목 격리 또는 MCP 변경 확인 완료
- 14일 목표: 1층 PII 탐지 지연 5ms 미만(4KB 기준), PC 기본 감사 4초 이내, 코어 엔진 네트워크 연결 시도 0회, 라이선스·고지 위반 0건, 고정 정상 파일 표본 YARA 오탐 0건
- 확인 명령: `node tools/check-shield-gates.mjs`

## 기록

- 2026-12-09 03:34 기획 · 네온: 설계중 — 직접사유 「유호님 2026-12-09 지시: 4번 SYNK Shield를 앱 보안·개인정보 보안·PC 보안까지 GitHub·허깅페이스 오픈소스 조합으로 제대로 확장 개발 준비」 새로 만듦
- 2026-12-09 19:07 네온: 설계검토 — 설계 「eab7fb2959cb」 글: 3자 사전 설계 검토 r1~r3(아스트라·Fable 5.2·카본) 167건 전량 반영 v0.4 마감(shift-shield-design-r2/r3-20261209)
- 2026-12-09 19:07 네온: 유호님께 — 유호님 「보일 것: WaveB Shield v0.4 설계(r1~r3 3자 검토 반영)와 6.2절 쟁점 4건」 설계 「eab7fb2959cb」 글: r3 원인 3분류(설계 미비) v0.4 반영 마감 및 6.2절 쟁점 4건 유호님 확인 요청
- 2026-12-09 19:23 네온: 설계중 — 글: RSI 격차 줄 보강 후 최신 설계지문 동기화
- 2026-12-09 19:23 네온: 설계검토 — 설계 「823a1acf7029」 글: RSI 격차 줄 보강 후 최신 설계지문 동기화(v0.4 r1~r3 167건 반영 완료)
- 2026-12-09 19:23 네온: 유호님께 — 유호님 「보일 것: WaveB Shield v0.4 설계(r1~r3 3자 검토 반영)와 6.2절 쟁점 4건」 설계 「823a1acf7029」 글: r3 원인 3분류(설계 미비) v0.4 반영 마감 및 6.2절 쟁점 4건 유호님 확인 요청
- 2026-12-09 20:26 네온: 기획됨 — 유호님 「보셨음: 유호님 2026-12-09 쟁점 4건 추천안대로 전부 확정」 설계 「823a1acf7029」 본설계 「823a1acf7029」 글: 유호님 쟁점 4건 추천안 확정(v0.5)으로 기획됨 승격
- 2026-12-09 20:26 네온, neon/wave-b-shield-impl-20261209: 보류 — 글: 판 밖에서 만든다: SYNK Shield 1단계 Zero-Cloud Rust 코어·N-API·CLI·JS 폴백·브리지·PC 보안 UI·4중 관문 구현
- 2026-12-10 05:24 네온: 적음 — 1단계 구현 완료(커밋 17a9f0201, 신규 84파일, 기존 파일 수정 0건). 7크레이트 Rust 256/256·clippy 0·PE IAT 0·런타임 소켓 0·Node 90/90(check-shield-gates.mjs 종료 0), 1440/960/390px 실기 Chrome QA 통과, 화면 3차 Fable 5.2 공식 배포 조건 충족(wave-b-shield-ui-r3-20261209), 백엔드 r1·r2 전량(P0 0건) 및 r3 아스트라 A·B·카본 A 반영 완료(r3 잔여 묶음 C~G는 한도 초기화 후 후속 검증). 2단계(마스터 0단계 완료 후 솔리오 직결) 대기.
- 2026-12-10 07:04 네온: 적음 — 후속 CI 복구(123d02542) 및 백엔드 3차 카본 잔여 묶음 B~G 20건 마감 완료(051c527ac): Linux wide-tests 5/5 통과, 카본 A~G 완료 및 P1 17건+핵심 P2 3건 반영, check-shield-gates.mjs 종료 0(Node 99/99, 4KB PII 2.27ms). 아스트라 Pro 주간 초기화 후 C~G 보완 검수만 남음.
- 2026-12-10 08:28 네온: 적음 — 백엔드 3차 아스트라 Pro 보완(C~G) 완주 및 핵심 55건 반영 완료(커밋 9273d24ee): 아스트라 A~G 7/7·카본 A~G 전량 완료(P0 0건, 195건 미정 0), check-shield-gates.mjs 종료 0(Rust 311/311·clippy 0·PE IAT 0·런타임 소켓 0·Node 116/116·4KB PII 2.14ms), 1440/960/390px 실기 QA 통과. 1단계 완료(2단계 마스터 0단계 완료 후 솔리오 직결 대기).
