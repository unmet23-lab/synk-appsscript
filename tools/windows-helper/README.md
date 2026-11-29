# Windows 도우미

영상 검사, Claude 세션 시작, OneDrive 백업이 이 실행 파일을 써서 PowerShell 시작과 실행 중 C# 컴파일에 드는 시간을 줄인다.

## 설치

이 PC에서는 공용 작업본에서 한 번 설치하면 같은 Windows 계정의 운영 사본과 예약 작업에서도 쓸 수 있다. 실행 파일은 `%LOCALAPPDATA%\SYNK\windows-helper\<SHA-256>.exe`에 둔다. 사본마다 자신의 `release.json`과 일치하는 판을 고른다. 설치는 다른 판을 지우지 않는다.

Windows x64에서 Rust 1.99.1의 MSVC 도구와 Visual Studio C++ 빌드 도구가 있는 경우 저장소 루트에서 실행한다.

```powershell
node tools/windows-helper/install.cjs
```

이미 빌드한 같은 판의 파일이 있으면 Rust 없이 설치할 수 있다.

```powershell
node tools/windows-helper/install.cjs --from 'D:\path\synk-windows-helper.exe'
```

설치기는 Cargo.lock에 고정한 의존성으로 빌드한다. 설치 전에는 실행 파일을 배포 해시와 대조한다. 빌드 환경이 달라 해시가 다르면 같은 판을 설치한 PC에서 파일을 복사해 `--from`으로 지정한다. 호출할 때도 원천과 실행 파일의 해시를 확인한다. 설치하지 않은 PC와 해시가 다른 사본은 기존 PowerShell을 사용한다. SessionStart 등록과 예약 작업 설정은 기존 값을 쓴다.

## 동작

| 명령 | 사용하는 곳 | 처리 |
|---|---|---|
| `ocr` | 올리기 전 검사, 글자검사, 무대반복 | Windows.Media.Ocr로 그림을 읽는다. 동시에 처리하는 스레드는 최대 둘이고 각자 인식 엔진을 만든다. 이름순으로 그림 크기, 줄, 낱말과 좌표를 반환한다. |
| `ancestors` | SessionStart | 프로세스 목록을 한 번 읽고 훅에서 시작하는 조상을 최대 8개 찾는다. 기존 훅이 Claude 세션을 판별하고 CPU 우선순위를 바꾼다. |
| `io-priority` | 세션 우선순위의 뒤 작업 | 같은 프로세스 핸들로 디스크 등급을 확인하고 기존 등급이 맞을 때만 바꾼다. |
| `worktree-scan` | OneDrive 백업 | 파일 본문을 열지 않고 크기와 수정 시각으로 지문을 만든다. Markdown 목록과 지문은 기존 스캐너와 같은 순서로 계산한다. |

모든 명령은 표준입력과 표준출력으로 JSON을 주고받는다. 호출이 실패하면 각 도구가 같은 입력으로 기존 PowerShell 경로를 사용한다. 헤르메스의 Windows 통합은 파일 핸들을 열어 둔 채 쓰기와 복구를 수행하므로 기존 구현을 쓴다.

## 2026-11-30 이 PC에서 잰 시간

| 작업 | 기존 PowerShell | 설치한 도우미 | 측정 횟수 |
|---|---:|---:|---:|
| 게시 표지 1장 인식 | 0.659초 | 0.204초 | 각 4회 |
| 게시 표지 100장 인식 | 17.049초 | 7.985초 | 각 4회 |
| SessionStart 전경 훅 | 1.657초 | 0.318초 | 각 4회 |
| 작업트리 4개 나열 | 1.161초 | 0.071초 | 각 5회 |

표는 중앙값이다. OCR은 게시된 LAB 네 편에서 고른 서로 다른 표지 100장의 인식 결과를 대조했다. 매 회차 실행 순서를 바꿨고 그림, 줄과 낱말 순서, 글자, 상자 좌표가 모두 일치했다. 변경 전 그림 한 장의 단계별 중앙값은 PowerShell 시작 210ms, WinRT와 목록 준비 95ms, 열기와 디코딩 101ms, 인식 93ms였다. 각 단계 이외에 JSON 변환과 프로세스 종료 시간이 든다.

SessionStart는 전경 훅을 시작한 때부터 종료할 때까지 쟀고 시험용 세션의 CPU 등급이 실제로 낮아졌는지 확인했다. 뒤 작업은 시험용 임시 폴더에 기존 잠금을 두어 다른 프로세스에 영향을 주지 않았다. 스캔은 시험 폴더 4개의 파일 1,200개와 Markdown 240개의 목록과 지문을 대조했다. 세 경로에서 설치 파일이 없는 상태도 확인했다. 스캔은 해시가 틀린 파일과 실행 중 오류에도 기존 결과를 냈다.

## 검증과 새 판 만들기

```powershell
cargo test --locked --manifest-path tools/windows-helper/Cargo.toml
node --test tests/windows-helper.test.cjs tests/windows-helper-ocr.test.js
node tools/windows-helper/verify-ocr.cjs
node tools/windows-helper/verify-priority.cjs
node tools/windows-helper/verify-scan.cjs
```

OCR 대조는 네 편에서 실제 게시에 사용한 표지 100장이 있는 작업본에서 실행한다. 인식한 공백과 글자, 줄·낱말 순서, 좌표까지 비교한다. 세션 시험은 시험용 부모 프로세스를 띄우며, 스캔 시험은 임시 작업트리를 사용한다.

원천을 바꾼 개발자는 `node -e "console.log(require('./tools/windows-helper/install.cjs').build())"`로 후보를 빌드한다. 시험한 실행 파일의 SHA-256과 `node -p "require('./tools/lib/windows-helper.cjs').sourceDigest()"`의 결과를 `release.json`에 함께 넣고 다시 설치해 호출부를 시험한다. Git에는 원천, Cargo.lock, 이 해시 두 개만으로 판을 식별하며 실행 파일과 target 폴더는 올리지 않는다.
