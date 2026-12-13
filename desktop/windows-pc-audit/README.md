# `synk-pc-audit` — 솔리오 데스크톱 Windows PC 점검·백업 탐지 Rust N-API 애드온

솔리오 데스크톱 앱(`desktop/src/`)이 Windows에서 PowerShell 프로세스를 띄워 조회하던 PC 진단, 보안 점검, 백업 엔진 설치 확인, 시작프로그램 Run 키·Authenticode 서명 검증을 Win32 / COM / WinRT 직접 호출로 이식한 네이티브 Node-API 애드온입니다.

- 산출물: `desktop/src/native/pc-audit-win-x64.node` (정적 CRT)
- 무결성 핀: `desktop/src/native/pc-audit-win-x64.sha256`
- 패키징 언팩: `desktop/tools/package.cjs` (`asarUnpack`로 `app.asar.unpacked/src/native/` 배치) · `desktop/tools/build-platform-release.cjs` (언팩·해시 검증)
- JS 로더: `desktop/src/pc-audit-native.cjs` (`app.asar` → `app.asar.unpacked` 자동 해석 및 로드 전 SHA-256 검증)

## 실행 방식

`desktop/Cargo.toml`과 `desktop/Cargo.lock`에서 두 Windows 모듈을 함께 관리합니다. `desktop-napi-common`이 실행 파일에서 Node-API 함수를 찾고, 결과를 V8이 소유한 문자열로 복사합니다. 설치 프로그램의 WebAssembly 해시 모듈은 자체 잠금 파일을 사용합니다.

- `SYNK_DESKTOP_NATIVE=auto`가 기본값입니다. 모듈을 읽거나 검증할 수 없으면 기존 경로를 씁니다. 시작한 파일 쓰기나 권한 변경은 중복 실행하지 않습니다.
- `off`는 두 모듈을 끕니다. 기존 `SYNK_PC_AUDIT_NATIVE=0`도 PC 점검 모듈을 끕니다. `require`에서 모듈이 꺼져 있거나 로드와 실행에 실패하면 오류를 반환합니다.
- 스캔, 파일 입출력, 권한 변경, 설치 프로그램 대기는 `runAsync`를 사용합니다. 전용 OS 스레드에서 동시에 최대 8개까지 실행합니다. `run`은 기존 동기 조회와 취소, 핸들 해제에 쓸 수 있습니다.
- 정리할 코드의 목록 작성과 참조 분석은 두 모드 모두 Node 워커에서 처리합니다. 앱은 화면에 표시할 요약과 검증에 필요한 파일별 해시만 받습니다. 완료한 작업의 결과로 검증할 때는 원래의 파일 식별자와 시각을 다시 대조합니다.

## 지원 네이티브 명령

| 명령 (`cmd`) | 연동 호출부 | 사용 Windows API | 개인정보·보안 경계 |
| :--- | :--- | :--- | :--- |
| `profile_light` | `desktop/src/pc-profile.cjs` | `GetLogicalDrives`, `GetDriveTypeW`, `GetVolumeInformationW`, `GetDiskFreeSpaceExW`, `GetSystemPowerStatus`, `GetSystemFirmwareTable(RSMB)`, Registry, WinRT `NetworkInformation` (+ IP Helper 폴백) | 볼륨 이름·일련번호·Wi-Fi SSID·WSL 배포판 이름 미조회 |
| `profile_slow` | `desktop/src/pc-profile.cjs` | `SetupDiGetClassDevsW(GUID_DEVCLASS_DISPLAY, DIGCF_PRESENT)` (+ `EnumDisplayDevicesW` 폴백), Display Class Registry `qwMemorySize`/`MemorySize` | GPU 장치 이름·PnP ID 미반환 (`adapters`, `memory`만 반환) |
| `uninstall_key` | `desktop/src/solio-backup.cjs` | `RegOpenKeyExW(HKLM, KEY_READ \| KEY_WOW64_64KEY)` | `SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\` 직속 하위 키만 허용 (경로 이탈·타 경로 차단) |
| `security_ports` | `desktop/src/pc-security-audit.cjs` | `GetExtendedTcpTable(AF_INET/AF_INET6, TCP_TABLE_OWNER_PID_LISTENER)`, `OpenProcess` + `QueryFullProcessImageNameW` (+ `CreateToolhelp32Snapshot` 폴백) | `0.0.0.0` / `::` 와일드카드 리스너만 수집, PID 4(`System`)·PPL 프로세스 이름 복원 |
| `security_screen_lock` | `desktop/src/pc-security-audit.cjs` | Registry (`Policies\System`, `Control Panel\Desktop`), `ExpandEnvironmentStringsW`, `GetSystemDirectoryW`, `GetFileAttributesW` | `System32` 내 실제 `.scr`이며 리파스 포인트가 아닌 파일만 `saverSelected: true` |
| `security_sleep` | `desktop/src/pc-security-audit.cjs` | `PowerGetActiveScheme`, `PowerReadACValueIndex`, `PowerReadDCValueIndex` (`LocalFree` RAII) | `GUID_SLEEP_SUBGROUP` / `GUID_STANDBY_TIMEOUT` 초 단위 AC/DC 조회 |
| `security_firewall` | `desktop/src/pc-security-audit.cjs` | GPO(`HKLM\SOFTWARE\Policies\Microsoft\WindowsFirewall`)·MDM PolicyManager(`HKLM\SOFTWARE\Microsoft\PolicyManager\current\device\Firewall`)·Intune Firewall CSP(`FirewallPolicy\Mdm` 루트 값·하위 키 전수 열거) 미존재 및 `INetFwPolicy2::LocalPolicyModifyState() == OK` 확인 후 `get_FirewallEnabled` 조회 | 정책 존재·미지 MDM 하위 키·접근/열거 오류·정책 오버라이드 감지 시 즉시 Fail-Closed(`policy-store-fallback`) → PowerShell `Get-NetFirewallProfile -PolicyStore ActiveStore` 폴백 |
| `security_encryption` | `desktop/src/pc-security-audit.cjs` | `SHGetPropertyStoreFromParsingName` + `PSGetPropertyKeyFromName("System.Volume.BitLockerProtection")` (`{2d15a9a1-a556-4189-91ad-027458f11a07}`, pid 1717) | 보호 상태 정수 `1..5`만 채택, 미확인/오류 시 PowerShell(`Get-BitLockerVolume`) 폴백 |
| `security_updates` | 선택(비동기 호출용) | COM `IUpdateSession` (`Online=false`, `CanAutomaticallyUpgradeService=false`), `IAutomaticUpdates2` | WUA 오프라인 조회가 3~11초 걸려 `pc-security-audit.cjs`에서는 이벤트 루프 차단 방지를 위해 기존 비동기 PowerShell 유지 |
| `verify_authenticode` | `desktop/src/pc-audit-native.cjs` | 경로 안전성·로컬 고정 드라이브·리파스 포인트 선검증(`local_path_state`) → `WinVerifyTrust(WTD_REVOCATION_CHECK_NONE \| WTD_CACHE_ONLY_URL_RETRIEVAL)`, `CryptCATAdmin*` (SHA256/SHA1, 실제 카탈로그 호출 시간만 3초 예산 누적), `CertGetNameStringW`, `sha2` | 최대 256개 배치, UNC(`nonlocal-path`)·예약 장치명(`unsafe-path`)·리파스 포인트(`linked-path`) 파일 I/O 전 즉시 차단, 동일 핸들에서 해시·서명 검증 |
| `startup_run_keys` | `desktop/src/pc-startup-audit.cjs` | HKCU `Default` + HKLM `Registry64`/`Registry32` Run 키, `StartupApproved\Run`/`Run32`, `WinVerifyTrust` + 카탈로그 + PE `RT_VERSION` `OriginalFilename` | `folder-*`(VBS/LNK) 및 `logon-tasks`(COM/DLL/TaskHistory)는 기존 PowerShell 정밀 검사 유지 |
| `office_scan_jsonl` | `desktop/src/office-records.cjs` | `FindFirstFileExW(FindExInfoBasic, FIND_FIRST_EX_LARGE_FETCH)`(`\\?\` 긴 경로 지원 · `ERROR_NO_MORE_FILES` 오류 구분), `CreateFileW(FILE_FLAG_OPEN_REPARSE_POINT)` + `GetFileInformationByHandleEx(FileBasicInfo / FileStandardInfo)` (Claude·Codex 모두 라이브 `mtime`/`ctime`/`size`), 전 조상 `FILE_ATTRIBUTE_REPARSE_POINT` 검증 | 드라이브 루트~`top` 조상과 하위 모든 리파스 포인트 차단(`top`/조상 리파스 시 `truncated: true`, `missingKnown: []`), 최대 50,000 파일·도우미 500개 상한(최신 수정 순 유지), Unicode 대소문자 통일(`to_uppercase`) `knownFiles` 대조, 64/256항목마다 협력 `timeoutMs`·`cancelId` 취소 확인 |
| `token_scan_jsonl` | `desktop/src/ai-tokens.cjs` | `CreateFileW(FILE_FLAG_OPEN_REPARSE_POINT)` + `FileBasicInfo` 정규 파일 확인, 4 MB 청크 스트리밍(줄 상한 32 MiB), Claude 최상위 JSON depth-1·쉼표 구조 검증 고속 파서+공백 무관 프리필터+`+0900` ISO-8601 파싱+파일 내 `id` 중복 병합+53비트 UTF-16 `idHash`, Codex 상태 머신 | 드라이브 루트~`root`·중간 디렉터리·최종 파일 전 조상 리파스 차단 및 `canonicalize` 경계 검증(리파스 vs I/O 오류 구분), 조기 EOF(`truncated-eof`) 감지, 배치 512개·파일당 100,000·배치 총 200,000 이벤트 상한, 배치 중 타임아웃·취소 시 앞선 `reparse-path` 결과 보존, 청크·256줄마다 협력 `timeoutMs`·`cancelId` 취소 확인 |
| `harness_fast_inventory` | `harness-clean-worker-entry.cjs` | 열린 폴더 기준 파일 정보 조회, 항목별 취소 | 프로젝트 5만 개와 의존성 15만 개 상한, 정션과 하드링크 차단 |
| `harness_verify_job`, `harness_verify_children` | `harness-clean-verify-command.cjs` | Windows 작업 개체와 프로세스 생성 시각 확인 | 검증 명령이 남긴 하위 프로세스 정리 |
| `winlock_acquire`, `winlock_release` | `solio-shortform-winlock.cjs`, `solio-backup.cjs` | CreateFileW, NtCreateFile | 프로세스 안의 핸들 표에 보관하고 토큰으로 닫음 |
| `dacl_restrict_current_user` | `solio-design-binder.cjs` | 프로세스 토큰의 사용자 SID, SetNamedSecurityInfoW | 상속을 끄고 현재 사용자에게만 모든 권한 부여 |
| `cancel` | `desktop/src/pc-audit-native.cjs` | `CANCEL_REGISTRY` 공유 `Arc<AtomicBool>` 즉시 신호 전달 | JS `AbortSignal` 중단 또는 `timeoutMs` 만료 시 실행 중인 백그라운드 Rust 스캔 스레드에 동기 취소 전달 |

## 빌드 및 검증

Rust 1.99.1 (`x86_64-pc-windows-msvc`)과 정적 CRT(`+crt-static`), 재현성 플래그(`/Brepro`, `/PDBALTPATH:%_PDB%`, `--remap-path-prefix`), `lto = true`, `strip = true`로 빌드합니다.

```powershell
# 저장소 루트에서 실행합니다. 두 모듈과 SHA-256을 함께 갱신합니다.
node desktop/tools/build-native.cjs
node desktop/tools/build-native.cjs --verify

# Cargo 산출물은 작업 사본 밖에 둡니다.
$env:CARGO_TARGET_DIR = Join-Path $env:TEMP 'synk-cargo-target-w8a'
cargo test --workspace --locked --manifest-path desktop/Cargo.toml
cargo clippy --workspace --locked --manifest-path desktop/Cargo.toml -- -D warnings

# SYNK_WAVE8A_STRESS=1을 설정하면 20만 개 항목을 비교합니다.
node --test tests/cortex-wave8a-desktop.test.mjs
node --test desktop/tests/pc-profile.test.cjs desktop/tests/pc-security-audit.test.cjs desktop/tests/pc-startup-audit.test.cjs desktop/tests/solio-backup.test.cjs desktop/tests/pc-audit-native.test.cjs
```

`dumpbin /dependents` 기준 외부 런타임(VC++ 재배포 패키지 등) 의존성은 0건이며, Windows 기본 시스템 DLL(`kernel32.dll`, `advapi32.dll`, `user32.dll`, `shell32.dll`, `ole32.dll`, `oleaut32.dll`, `combase.dll`, `propsys.dll`, `iphlpapi.dll`, `powrprof.dll`, `wintrust.dll`, `crypt32.dll`, `setupapi.dll`, `bcryptprimitives.dll`, `ntdll.dll`, `api-ms-win-core-synch-l1-2-0.dll`, `api-ms-win-core-winrt-l1-1-0.dll`)만 링크합니다.

## 이 PC 실기 패리티 및 속도 실측 (2026-12-09, Windows 11 26H2 / Build 26300 / x64)

각 항목은 `SYNK_PC_AUDIT_NATIVE=0`(기존 PowerShell 경로)과 `SYNK_PC_AUDIT_NATIVE=1`(Rust N-API 경로)을 동일 PC에서 연속 측정한 중앙값(median)입니다.

### 1. 모듈별 종단간(End-to-End) 및 명령별 비교

| 측정 대상 | PowerShell (기존) | Rust N-API (신규) | 배속 | 패리티 일치 결과 |
| :--- | ---: | ---: | ---: | :--- |
| `pc-profile` 전체 (`refresh({ full: true })`) | 1,110.0 ms | **40.8 ms** | **27.2x** | 100% 일치 (`os`, `power`, `net`, `wsl`, `drives.shown/hidden`, `gpu: { adapters: 2, memMb: 24463 }`) |
| ↳ `profile_light` / `profile_slow` (네이티브 단독) | ~1,110 ms (2 PS) | **5.9 ms** / **0.08 ms** | **~185x** | 100% 일치 (드라이브 C/D 표시, G/H 가상 숨김, Wi-Fi 비종량제, 노트북·배터리) |
| `pc-security-audit` 이식 5종 합계 (`firewall`, `encryption`, `ports`, `screenLock`, `sleep`) | ~6,030 ms (5 PS) | **30.9 ms** | **~195x** | 5종 상태·세부값 모두 일치 (`firewall: ok`, `encryption: ok (shell:1)`, `ports: warn`, `screenLock: unknown`, `sleep: warn (0/0)`) |
| `pc-security-audit` 전체 6종 (비동기 `updates` 포함) | 6,138.8 ms | **3,214.5~5,935.7 ms** (최저 1,329 ms) | WUA 지배 | 6종 상태 100% 일치 (PowerShell 6개 → 1개로 축소; `updates` WUA 오프라인 검색 시간만 남음) |
| `solio-backup.readEngine` | 364.8 ms (초회 731 ms) | **0.1 ms** | **~3,650x** | 100% 일치 (`installed: true, version: "0.9.1", location: "C:\\Program Files\\SYNK 업무 백업"`) |
| `verify_authenticode` (실행 파일 5종 배치: `notepad`, `cmd`, `SecurityHealthSystray`, `chrome`, `calc`) | 1,125.3 ms | **42.6 ms** | **26.4x** | 5/5 서명 판정(`Valid`↔`signed`), 게시자 이름, SHA-256 100% 일치 |
| `startup_run_keys` (`run-user` + `run-machine` 9개 항목) | 2,973 ms (`run-user` 1,998 + `run-machine` 975) | **979.9 ms** | **3.0x** | 9/9 항목 `id`, `target`, `pathState`, `signature`, `publisher`, `enabled`, `status`, `reason` 100% 일치 |
| `office-records` 전체 훑기 (`full: true`, 3,400+ JSONL) | 1,022.4 ms (JS `readdir`+`lstat`) | **126.8 ms** (최저 101.0 ms) | **8.07x** | 100% 일치 (세션 4개, subagents, Codex `ctimeMs`/`codexSeen`, 정션 차단) |
| `token_scan_jsonl` (대형 JSONL 10개 1.27 GB, 6병렬) | 676.8 ms (JS `readLines`) | **468.9 ms** (2.71 GB/s) | **1.44x** | 100% 일치 (이벤트 10,591건 정확 일치, 53비트 `idHash` 일치, V8 힙·GC 부하 제거) |

### 2. 보안 점검 5종 네이티브 개별 지연 (중앙값, 5회)

| 명령 | PowerShell (단독) | Rust N-API (중앙값) | 비고 |
| :--- | ---: | ---: | :--- |
| `security_firewall` | 1,567 ms | **3.38 ms** | COM `INetFwPolicy2` |
| `security_encryption` | 5,949 ms | **1.38 ms** | Shell `IPropertyStore` (`shell: 1`) |
| `security_ports` | 2,620 ms | **29.22 ms** | `GetExtendedTcpTable` + `ToolHelp` + `QueryFullProcessImageNameW` |
| `security_screen_lock` | 593 ms | **0.06 ms** | Registry + `System32` `.scr` 검증 |
| `security_sleep` | 578 ms | **0.45 ms** | `PowerGetActiveScheme` + AC/DC Index |

## 한계 및 주의사항

- **강제 폴백 스위치:** 환경 변수 `SYNK_PC_AUDIT_NATIVE=0`을 설정하면 네이티브 로드를 건너뛰고 기존 PowerShell 경로로 동작합니다(패리티 검증 및 현장 우회용).
- **`security_updates` 비동기 경로 유지:** Windows Update Agent(`IUpdateSession::Search`) 오프라인 검색 자체에 3~11초가 걸립니다. N-API 동기 호출로 실행하면 Electron/Node 메인 이벤트 루프가 막히므로, `desktop/src/pc-security-audit.cjs`는 `updates`만 기존 비동기 PowerShell 경로를 유지하고 나머지 5개 항목을 Rust N-API로 처리합니다.
- **`security_ports` 듀얼 스택 소켓 표기:** Windows `GetExtendedTcpTable`은 `netstat -ano`와 마찬가지로 `IPV6_V6ONLY=0` 듀얼 스택 리스너(예: `System:445`, `node:8675`)를 `0.0.0.0`과 `::` 양쪽 모두 보고하는 반면, WMI `MSFT_NetTCPConnection`은 `::` 한 줄만 보고합니다. `MSFT_NetTCPConnection`이 잡는 모든 포트는 Rust 결과에 100% 포함되며, `status`, `portsComplete`, `processMappingComplete`, 위험 포트 판정은 완전히 일치합니다.
- **`startup_run_keys` 소요 시간 특성:** `run-user`에 ~150 MB 규모의 미서명 Electron 실행 파일이 등록된 경우, `pc-startup-audit.cjs` 규약에 따라 SHA256/SHA1 시스템 카탈로그 해시 계산(`CryptCATAdminCalcHashFromFileHandle2`)을 수행하므로 약 0.9초가 걸립니다(동일 작업을 PowerShell에서는 약 3.0초 소요).
- **비동기 전용 OS 스레드 격리 및 `WinVerifyTrust` 호출 중 선점 한계:** `runAsync`는 libuv 스레드풀을 점유하지 않는 전용 OS 스레드(`MAX_INFLIGHT = 8` 상한)와 `tsfn_finalize` 공유 `Arc<Mutex<bool>>` 종료 게이트에서 실행되며, `timeoutMs` 협력 데드라인으로 뷰·항목·파일 열기·SHA-256 64KB 청크·카탈로그 열거 경계에서 즉시 중단합니다. 다만 Win32 `WinVerifyTrust` 단일 시스템 호출 내부(`WTD_REVOCATION_CHECK_NONE`·로컬 캐시 전용)는 OS가 취소 핸들을 제공하지 않아 그 한 파일 호출이 끝날 때까지 스레드가 선점되지 않으며, JS 호출부는 타임아웃 도달 시 즉시 `null`을 받고 폴백합니다(2026-12-09 유호님 한계 승인 종결).
- **방화벽 `ActiveStore` 정책 Fail-Closed 폴백:** GPO(`HKLM\SOFTWARE\Policies\Microsoft\WindowsFirewall`), MDM PolicyManager(`SOFTWARE\Microsoft\PolicyManager\current\device\Firewall`), Intune Firewall CSP(`SYSTEM\CurrentControlSet\Services\SharedAccess\Parameters\FirewallPolicy\Mdm` — 루트 값·알려진 기본 무해 키 `DynamicKeywords`/`HyperVFirewallPolicy` 외 모든 하위 키·열거 오류 시 폴백) 중 하나라도 감지되거나 `INetFwPolicy2::LocalPolicyModifyState`가 `OK`가 아니면 즉시 `policy-store-fallback`을 반환해 기존 PowerShell `Get-NetFirewallProfile -PolicyStore ActiveStore`로 넘깁니다.
- **시작프로그램 폴더·예약 작업:** VBS 구문 검증·LNK 바이너리 검증·COM/DLL/TaskHistory 경계 검사를 포함하는 `folder-user`, `folder-common`, `logon-tasks`는 기존 PowerShell 경로를 그대로 유지하며, `run-user`와 `run-machine`만 네이티브로 대체했습니다.
- **Electron `app.asar` 언팩과 WinRT MTA 스레드 안전성:** 패키징된 솔리오 앱에서는 `app.asar` 내부 `.node`를 `LoadLibraryExW`로 직접 열 수 없으므로 `package.cjs`가 `src/native/*.node`와 `.sha256`를 `app.asar.unpacked`로 분리하고 `pc-audit-native.cjs`가 언팩 경로를 해석해 검증·로드합니다. `profile_light`의 WinRT `NetworkInformation` 조회는 MTA 스레드 초기화와 RAII 정리로 전환해 Electron 워커 및 반복 호출 시의 COM 아파트먼트 충돌을 제거했습니다.
- **로드 시점 OS TOCTOU 한계:** `pc-audit-native.cjs`가 `process.dlopen` 직전에 `.node` SHA-256을 검증하지만, Windows `LoadLibraryExW`와 libuv 파일 열기 규약 특성상 검증과 로드 사이 동일 로컬 사용자의 동시 교체 TOCTOU는 유저모드에서 완전히 막을 수 없으며 3줄 한계 잣대의 제외 경계로 승인·종결했습니다(2026-12-09 유호님 한계 승인, `wave3-followup-solio-20261209-r2:GPT:GA3`).
