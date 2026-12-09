# 숨김실행 Rust 런처 (`synk-hidden-run`)

Windows 작업 스케줄러의 예약 작업이 매번 `pythonw.exe tools/숨김실행.py`를 띄우지 않도록 대체하는 초소형 Windows GUI 네이티브 런처다(외부 크레이트 0개, 바이너리 약 295KB).

- `#![cfg_attr(all(windows, not(test)), windows_subsystem = "windows")]` + `CREATE_NO_WINDOW (0x08000000)`로 콘솔 창 깜빡임이 전혀 없다.
- Windows Job Object(`CreateJobObjectW` + `JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE` + `AssignProcessToJobObject`)를 모든 실행에 항상 적용해 정상·실패 종료, 타임아웃(기본 280초), 외부 강제 종료 어느 경우에도 고아 손자 프로세스 잔류를 차단한다.
- `detached: true` 장기 도우미 프로세스를 띄우는 3개 예약(`tools/자동화서버/받기.cjs` → `대기패치처리.cjs`, `tools/티스토리세션유지.js` → `Aside`, `tools/운영사본.js` → `워크스페이스승인동기`·`워크스페이스조종석동기`)은 `install.cjs --예약전환`에서 자동 제외하여 기존 `tools/숨김실행.py`를 유지한다.
- 타임아웃 시 그 순간까지 모은 stdout/stderr 뒤에 `\n<한도>초 안에 끝나지 않아 멈췄다`를 덧붙여 `<공용 git 폴더>/synk-숨김실행/<로그 이름>.log`에 저장하고 종료 코드 `124`를 반환한다.
- 연결 워크트리(`.git` 파일의 `gitdir:` → `commondir`)와 하위 폴더 로그 이름(`<폴더>-<stem>.log`, `tools` 바로 아래는 `<stem>.log`)을 `tools/숨김실행.py`와 100% 동일하게 해석한다.

## 사용법

```powershell
synk-hidden-run.exe [--한도 <초>] [--뿌리 <폴더>] [--노드 <node.exe>] [--환경 KEY=VALUE]... <스크립트> [인자...]
```

- `--한도 <초>`: 실행 시간 상한(초, 기본 `280`).
- `--뿌리 <폴더>`: 자식 작업 폴더 및 `.git` 기준 경로. 생략하면 현재 작업 폴더 또는 `<스크립트>` 경로에서 위로 올라가며 `.git` 루트를 찾는다.
- `--노드 <node.exe>`: Node 실행 파일 경로(기본 `C:\Program Files\nodejs\node.exe`, 없으면 PATH의 `node`).
- `--환경 KEY=VALUE`: 자식 프로세스에 주입할 환경 변수(여러 번 지정 가능, 첫 번째 `=` 기준 분리; 값 누락·`=` 없음·빈 키·키/값 내 NUL은 종료 코드 `2`, 빈 값 및 추가 `=` 허용).

## 빌드 · 시험 · 설치

```powershell
# Rust 단위 시험 (8건)
cargo test --manifest-path tools/hidden-run/Cargo.toml --locked

# 빌드 · GUI 서브시스템(2) 및 타임아웃 스모크 검증 · %LOCALAPPDATA%\SYNK\hidden-run\synk-hidden-run.exe 설치
node tools/hidden-run/install.cjs

# 통합 패리티 및 Job Object 손자 프로세스 정리 시험
node --test tests/hidden-run.test.cjs

# Windows 작업 스케줄러 전환 미리보기 (dry-run, 실제 변경은 --실행 명시 필요)
node tools/hidden-run/install.cjs --예약전환
```

## 2026년 12월 9일 실측

동일 Windows PC에서 `pythonw.exe -X utf8 -B tools/숨김실행.py`와 `%LOCALAPPDATA%\SYNK\hidden-run\synk-hidden-run.exe`를 15회씩 비교 측정했다(단위: ms).

| 측정 항목 | `pythonw tools/숨김실행.py` p50 / p90 | `synk-hidden-run.exe` p50 / p90 | 개선 |
|---|---:|---:|---|
| 순수 런처 기동 (인자 없음 종료 2, 15회) | 59.7 / 86.9 (min 51.4) | **15.0 / 41.1 (min 7.5)** | **74.9% 단축 (4.0x)** |
| 최소 Node 스크립트 실행 포함 (`process.exit(0)`, 15회) | 152.4 / 196.1 (min 129.6) | **121.3 / 203.4 (min 80.1)** | p50 **20.4% 단축**, min **38.2% 단축** |

## 한계 및 폴백

- 기존 `tools/숨김실행.py`는 그대로 유지하므로, 예약 작업 전환 전이거나 실행 파일 미설치 환경에서는 기존 Python 런처로 안전하게 동작한다.
- 이번 작업에서는 기존 Windows 작업 스케줄러 XML을 강제 수정하지 않으며, 전환이 필요할 때 `install.cjs --예약전환`(dry-run)으로 확인한 뒤 `--예약전환 --실행`을 명시해 적용한다.
