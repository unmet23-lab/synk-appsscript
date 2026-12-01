# 세션 재개 기록의 Go 시험판

Claude 세션을 재개할 때 쓰는 JSONL 기록에서 일반 행의 바이트 위치와 UTF-16 길이를 Go로 구한 뒤, 기존 Node 훅이 같은 문맥을 복원하는지 비교한다. 이 폴더는 독립 실행하는 시험 도구다. 운영 훅은 [지금상태.js](../지금상태.js)를 사용한다.

일반 시험은 Go 실행 파일이 없는 환경에서 Node로 복귀하는 동작과 색인 일치를 확인한다. 아래처럼 실행 파일을 지정하면 같은 시험을 Go 시제품에도 적용한다.

## Windows에서 재현하기

Go가 PATH에 있고 Node와 Git을 사용할 수 있는 PowerShell에서 이 폴더로 이동해 실행한다. 아래 명령은 새 임시 폴더에 실행 파일과 측정 결과를 보관한다.

```powershell
$runDir = Join-Path ([IO.Path]::GetTempPath()) ('synk-hook-go-' + [guid]::NewGuid())
New-Item -ItemType Directory -Path $runDir | Out-Null
$env:SYNK_HOOK_GO_BINARY = Join-Path $runDir 'hookscan.exe'

go build -trimpath -o $env:SYNK_HOOK_GO_BINARY .
go test ./...
node --test transcript.test.cjs
node compare.cjs --binary $env:SYNK_HOOK_GO_BINARY --revision HEAD --pairs 6 --priority below --output (Join-Path $runDir 'result.json')
```

비교 도구는 지정한 커밋과 로컬 훅 파일이 같은지 먼저 확인한다. 고정한 Git 판과 시각, 합성 세션 기록을 두 구현에 주고 실행 순서를 번갈아 바꾼다. 표준 출력 바이트, 선택 사유, 다음 회차의 세션 상태와 기록 색인을 비교한다. 소요 시간은 Node 프로세스를 띄우기 전부터 종료까지 재므로 Go 실행 파일을 띄우고 결과를 받는 시간도 포함한다. 운영 훅과 분리된 임시 상태 폴더를 사용한다. 다른 브랜치의 측정을 재현하려면 해당 커밋의 코드가 있는 작업 사본에서 실행한다.

## Go가 처리하는 범위

원래 훅이 연 파일에서 읽은 바이트를 그대로 전달한다. 64KiB 이상인 새 분석 구간이 대상이다. Go는 유효한 UTF-8 JSON 객체 중 일반 행을 골라 길이를 계산한다. 한글, 비 BMP 문자와 CRLF도 원래 훅의 UTF-16 길이 기준으로 센다. 도구 사용, 압축 경계, 문맥 주입과 관련된 행이나 이스케이프 표기가 있는 행은 기존 Node 해석기가 읽는다. 한 줄이 32바이트 미만이거나 잘렸을 때도 Node 해석기를 사용한다.

기존 색인의 생성과 검증, 작은 덧붙임, Git 조회, 최종 문맥 구성, 상태 저장은 원래 훅의 코드가 맡는다. 벤치 전용 preload는 기록 해석기 원본의 SHA-256을 확인한 프로세스에서만 동작한다. Go 도우미가 없거나 실패하거나 응답 형식 검사를 통과하지 못하면 같은 입력 버퍼를 Node로 처리한다. `SYNK_HOOK_GO_TRACE=1`을 설정하면 처리한 바이트 수와 Go 및 Node 행 수를 표준 오류에 기록한다.
