# 원격 동기화·워커 지원 Go 단일 정적 바이너리 (`tools/remote-ops-go`)

서버 동기화 3종([수집서버/받기.cjs](../수집서버/받기.cjs), [자동화서버/받기.cjs](../자동화서버/받기.cjs), [서버자동화/받기.cjs](../서버자동화/받기.cjs))의 SSH JSON-RPC 전송과 원격 워커의 대량 파일 해싱·아카이브 묶기·슬롯 병렬 점검을 **외부 서드파티 모듈 없는 Go 1.27.4 표준 라이브러리 단일 정적 바이너리(`synk-remote-ops.exe`, Linux `amd64` 크로스빌드 지원)**로 통합했습니다.

## 3줄 한계 잣대

1. **막을 위협:** `known_hosts` 및 개인키 일반 파일 미검증·`StrictHostKeyChecking=yes`·`BatchMode=yes` 누락 SSH 호출 차단, stdout/stderr 출력 크기 상한 초과 및 파이프 데드락 차단, `..`·절대경로·심볼릭 링크를 통한 경로 탈출 차단, 기존 `받기.cjs` 3종의 단위 테스트와 모의 러너 주입 100% 보존.
2. **제외 경계:** 원격 서버(`synk-auto-1`, `synk-worker-1`)의 `authorized_keys` 강제 명령이나 systemd 단위 교체는 포함하지 않고, 기존 서버 강제 명령 프로토콜과 100% 호환되는 클라이언트·정적 바이너리와 로컬 폴백 연동까지만 다룹니다.
3. **실패 동작:** `SYNK_REMOTE_OPS_GO=0`으로 비활성화했거나 바이너리가 설치되지 않았거나, 소스·실행 파일 SHA-256 무결성 검증에 실패하거나 실행 중 프로세스 오류가 나면 [원격고속엔진.cjs](../lib/원격고속엔진.cjs)가 `null`을 돌려줘 기존 Node/`spawnSync('ssh')` 경로로 자동 폴백합니다.

## 구성과 하위 명령

단일 바이너리 `synk-remote-ops`는 5개 하위 명령을 제공합니다(입출력은 모두 stdin/stdout JSON).

| 하위 명령 | 역할 | 핵심 안전장치 |
|---|---|---|
| `pull-rpc` | 강화된 SSH JSON-RPC 전송기 (`받기.cjs` 3종 공통) | `keyFile`/`knownHostsFile` 일반 파일 확인, `-o StrictHostKeyChecking=yes`·`-o BatchMode=yes` 필수 및 덮어쓰기 차단, `context.WithTimeout`, `io.LimitReader` 상한, stdout/stderr 고루틴 동시 드레인, 선택적 `verifyPayloadSha256` 병렬 검증 |
| `batch-hash` | 파일·디렉터리 목록 병렬 SHA-256 + 크기 + `mtimeNs` 계산 | 고루틴 워커 풀(`runtime.NumCPU()`, 최대 8), `..`·절대경로·루트 밖 심볼릭 링크 차단, `maxFileBytes` 강제 |
| `sync-bundle` | 원격 워커 전송용 병렬 해시 검증 + 스트리밍 `tar.gz` + 매니페스트 생성 | 기본 총 100 MiB / 개별 10 MiB 상한, 경로 탈출·중복 경로·심볼릭 링크 차단, 한국어 UTF-8 경로 네이티브 PAX/USTAR 지원, 임시 파일 작성 후 원자적 `rename` |
| `probe-slots` | 호스트·슬롯 명령 고루틴 병렬 프로브 | 동시성 세마포어, 개별·전체 컨텍스트 타임아웃 취소, 입력 순서 보존 구조화 JSON 반환 |
| `version` | 빌드 메타데이터 출력 | `goVersion`, `os`, `arch`, 지원 하위 명령 목록 출력 |

## 빌드·설치 및 검증

저장소 루트에서 아래 명령으로 Windows `amd64` 정적 바이너리를 `%LOCALAPPDATA%\SYNK\remote-ops-go\synk-remote-ops.exe`에 설치하고, 동시에 Linux `amd64` 크로스컴파일(`CGO_ENABLED=0`, `GOPROXY=off`, `-trimpath`) 및 ELF64 헤더 검증까지 수행합니다.

```powershell
# 1. Go 단위 테스트
& "$PWD\.tmp\go-toolchain\go\bin\go.exe" -C tools/remote-ops-go test -v ./...

# 2. Windows 설치 + Linux amd64 오프라인 정적 크로스빌드 검증
node tools/remote-ops-go/install.cjs --json

# 3. Node 통합·폴백·기존 받기 3종 전체 테스트
node --test tests/수집서버_받기.test.js tests/자동화서버_받기.test.js tests/자동화서버_받기_미룸.test.js tests/자동화서버_받기검사.test.js tests/자동화서버_손글씨이름.test.js tests/자동화서버_손글씨이름_장부.test.js tests/서버자동화.test.js tests/remote-ops-go.test.cjs

# 4. 실측 벤치마크 재실행
node tools/remote-ops-go/bench.cjs
```

설치 시 `%LOCALAPPDATA%\SYNK\remote-ops-go\installed.json`에 Go 소스 해시(`sourceSha256`)와 실행 파일 해시(`exeSha256`)가 함께 기록됩니다. [원격고속엔진.cjs](../lib/원격고속엔진.cjs)는 호출 전마다 현재 소스와 실행 파일의 SHA-256을 대조하므로, Go 소스를 수정한 뒤 재설치하지 않았거나 실행 파일이 변조되면 즉시 기존 Node 경로로 폴백합니다.

## Node 연동 방식

- **서버 받기 3종 연동:** [수집서버/받기.cjs](../수집서버/받기.cjs), [자동화서버/받기.cjs](../자동화서버/받기.cjs), [서버자동화/받기.cjs](../서버자동화/받기.cjs)는 테스트가 `옵션.ssh`, `옵션.실행`, `옵션.읽기`를 주입하지 않은 기본 실제 SSH 호출 경로에서만 `원격고속엔진.pullRpc`를 우선 사용합니다.
- **원격 워커 실배선 ([원격오푸스워커.js](../원격오푸스워커.js)):** `충돌찾기` · `반영하기` 백업 대조(`지금상태들일괄` → `batchHash`, 1,500개 실측 1.95배), 기본 실제 SSH JSON-RPC(`기본ssh.ssh실행` → `pullRpc`, OpenSSH `argv_split` 보안 차단 · 시작 후 이중 실행 금지 · 60 MiB JSON 분기), 다중 슬롯 비정상 복구(`비정상정리기다리기실행` → `probeSlots`, 8슬롯 실측 7.09배 · `res.id` Map 매칭 · `go전용: true` 중복 방지) 3곳을 실배선하고 통합 시험([원격오푸스워커_Go엔진.test.cjs](../../tests/원격오푸스워커_Go엔진.test.cjs))을 `wide-tests` 루트 묶음에 연결했습니다.
- **원격 워커 지원 API:** [원격고속엔진.cjs](../lib/원격고속엔진.cjs)는 `pullRpc`, `batchHash`, `syncBundle`, `probeSlots`, `version`, `isAvailable`, `verifiedBinary`를 제공합니다.

## 실측 벤치마크 (2026-12-09)

측정 환경: Windows `x64`, 24 논리 코어, Node `v26.13.0`, Go `go1.27.4` (`CGO_ENABLED=0`, `GOPROXY=off`, `-trimpath -buildvcs=false -ldflags="-s -w -buildid="`). 각 항목은 1회 예열 뒤 5회 반복 측정한 중앙값이며, 모든 파일의 SHA-256과 압축 해제가 Node 기준 구현과 100% 일치함을 확인했습니다.

### 1. `batch-hash` — 저장소 실제 파일 1,500개 (142.99 MB) SHA-256 병렬 해싱

| 구현 | 중앙값 (ms) | 최소값 (ms) | 비고 |
|---|---:|---:|---|
| Node 순차 (`readFileSync` + SHA-256) | 266.78 ~ 271.18 | 227.01 | 기본 단일 스레드 기준선 |
| Node 비동기 (`promises.readFile`, 동시 8) | 168.98 ~ 239.08 | 106.35 | 비동기 풀 기준선 |
| Go `batch-hash` 초기판 (파일별 `EvalSymlinks`) | 1,716.80 (내부 1,659.27) | 1,199.60 | Windows NTFS 경로 순차 해석 병목 확인 |
| **Go `batch-hash` 최적화판 (워커 8 · 디렉터리 캐시)** | **144.13 (내부 103.63)** | **101.91 (내부 69.82)** | 저지터 회차 기준 Node 순차 대비 **1.85배** 빠름(내부 **2.57배**), `Lstat` 심볼릭 링크 검사·`mtimeNs` 포함 |

> Windows Defender 실시간 검사가 서명 없는 새 Go 실행 파일(`.exe`)을 감시하는 회차에서는 E2E 중앙값이 329.99ms(내부 245.34ms)까지 변동하는 지터가 관측됩니다(`tools/tmp-scan-go` 실측과 동일한 Windows 환경 특성).

### 2. `sync-bundle` — 저장소 실제 파일 250개 (8.62 MB, 한국어 UTF-8 경로 포함) `tar.gz` + 매니페스트

| 구현 | 중앙값 (ms) | 최소값 (ms) | 아카이브 크기 | 비고 |
|---|---:|---:|---:|---|
| Windows 기본 `bsdtar` (`tar -czf -T`) | 실패 | — | — | 한국어 UTF-8 경로에서 `Can't convert a path to a wchar_t string` 오류 발생 |
| Node 순차 해시 + 순수 JS tar + `zlib` 기본 압축(lv6) | 251.37 | 213.19 | 3.10 MiB | 기준선 (심볼릭 링크·상한 미검증) |
| Node 순차 해시 + 순수 JS tar + `zlib` 고속 압축(lv1) | 139.49 | 125.43 | 3.43 MiB | C `zlib` 인프로세스 기준 |
| **Go `sync-bundle` (`BestSpeed`, 워커 8)** | **245.91 (내부 159.78)** | **212.61 (내부 119.49)** | **3.63 MiB** | Node 기본 압축 대비 내부 **1.57배**·E2E **1.02배**, 경로별 심볼릭 링크·TOCTOU 크기 검증·원자 rename·한국어 UTF-8 네이티브 지원 |

### 3. 정적 단일 바이너리 크기 및 오프라인 재현 빌드 시간

| 타깃 | 바이너리 크기 | 웜 캐시 빌드 시간 | SHA-256 (재현 빌드 일치) |
|---|---:|---:|---|
| `windows/amd64` (`synk-remote-ops.exe`) | **3,600,384 B (3.43 MiB)** | 중앙 1.46s (최소 1.27s) | `bf71c38a3fb6e868...` |
| `linux/amd64` (`synk-remote-ops-linux-amd64`) | **3,485,820 B (3.32 MiB)** | 최소 0.70s ~ 중앙 2.41s (초회 냉캐시 ~25.5s) | `60f95f2a29e4e448...` |

## 한계 및 주의사항

- Windows에서는 호출마다 실행 파일 SHA-256 검증(3.43 MiB)과 새 프로세스 기동, Windows Defender 스캔 오버헤드(약 40~90ms)가 더해지므로 파일이 수십 개 이하인 아주 작은 배치에서는 인프로세스 Node보다 이득이 작을 수 있습니다. 반대로 대량 파일 해싱·UTF-8 `tar.gz` 묶기·다중 슬롯 병렬 프로브·SSH 파이프 데드락/출력 상한 차단에 강점이 있습니다.
- Windows 환경에서 관리자 권한이나 개발자 모드가 꺼져 있으면 `os.Symlink` 생성 테스트는 OS 정책으로 건너뛰며, 경로 경계 검사는 `TestIsWithinRootBoundary` 및 `validateRelPath` 단위 테스트로 항상 검증합니다.
- Linux `amd64` 바이너리는 Windows PC에서 ELF64 x86-64 크로스빌드·헤더 검증까지 완료했으며, 실제 리눅스 서버(`synk-worker-1`, `synk-auto-1`) 배포·교체는 이번 범위 밖입니다.
