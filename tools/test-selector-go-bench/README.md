# 관련 시험 선택기의 Go 파일 읽기 실험

고정한 작업 사본의 시험 파일을 Go로 한 번에 읽고 SHA-256을 계산한 뒤, 현재 Node 선택기가 시험과 선택 이유를 결정한다. 일반 push 명령과 CI에서는 이 실험을 호출하지 않는다. 시험 목록과 순서, 파일별 선택 이유, 지도 번호와 기록 전용 여부를 매회 Node 결과와 대조한다.

## 재현

Go 1.22 이상과 저장소가 사용하는 Node, Acorn이 필요하다. git worktree로 만든 별도 작업 사본에 비교할 커밋을 체크아웃한다. 측정하는 동안 이 사본에서 편집기나 다른 프로그램으로 파일을 바꾸지 않는다. 큰 묶음에서 앞서 읽은 파일은 소비 직전의 크기와 나노초 수정 시각도 확인하지만, 이 값만으로 실시간 변경을 모두 검출할 수는 없다. 선별 결과를 실제 push에 적용하는 도구로 사용하지 않는다.

Windows PowerShell의 예다. 실행 파일과 측정 JSON은 저장소 바깥의 개인 폴더에 둔다. 폴더가 이미 있으면 새 결과 파일명을 쓴다.

~~~powershell
$benchDir = Join-Path $env:TEMP ('synk-selector-' + [guid]::NewGuid())
New-Item -ItemType Directory -Path $benchDir | Out-Null
$exe = Join-Path $benchDir 'reader.exe'
go build -trimpath -o $exe tools/test-selector-go-bench/batch.go
node tools/test-selector-go-bench/verify.cjs $exe
node tools/test-selector-go-bench/compare.cjs --root (Get-Location).Path --binary $exe --out (Join-Path $benchDir 'atlas.json') --cache warm --pairs 4 -- packages/atlas/tools/test.mjs
~~~

기본 입력 지도는 공용 Git 폴더의 관련 시험 지도다. 다른 고정 지도는 `--map <JSON>`, 지도 부재 시험은 `--map none`으로 지정한다. 빈 구문 캐시는 `--cache cold`로 선택한다. 준비한 구문 캐시가 있으면 각 회차에 동일한 사본을 주고, 매 실행마다 새 Node 프로세스를 띄운다. 전체 시간에는 프로세스 시작과 결과 반환, Go를 띄우고 바이트를 전달하는 시간이 포함된다. 시험 자체는 실행하지 않는다. 두 방식에 같은 로컬 지도와 캐시 위치를 직접 주므로, Git에서 해당 위치를 찾거나 GitHub에서 지도를 갱신하는 시간은 비교에서 제외한다.

기본값 `--scope tests`는 처음에 확정된 시험 파일만 묶는다. `--scope previous`는 같은 입력으로 미리 한 번 선택기를 실행해 읽은 모듈과 package.json의 경로도 추가한다. 이 방식에는 전회와 유사한 작업이라는 가정이 있으며 측정값에 경로 수집을 위한 첫 실행은 포함되지 않는다. 두 방식 모두 새로 발견한 모듈과 Go가 읽지 못한 파일에는 Node의 원래 읽기를 사용한다. Go는 일반 UTF-8 파일을 대상으로 하며, 파일 크기 상한은 4 MiB, 전체 반환 본문의 상한은 128 MiB다.

결과의 `requested`는 Go에 요청한 고유 경로 수, `used`는 Node가 Go 본문을 사용한 횟수, `hashes`는 Go 해시를 사용한 횟수다. 같은 package.json을 여러 번 조회하면 `used`에 여러 번 잡힌다. `nodeReads`는 선택기 모듈 안에서 Node가 직접 시도한 파일 읽기 횟수다. 하위 프로세스와 다른 모듈의 읽기, 속성 조회는 제외한다.
