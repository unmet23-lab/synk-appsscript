# 회사 메신저 SQLite 벤치마크

저장소 루트에서 Node 26.13.0으로 실행한다. 해당 Node 버전은 StatementSync.stat을 제공한다. 이 기능이 없는 Node에서는 fullScanSteps와 sorts가 null로 기록되며 실행 수, 실행 계획, 응답 시간은 그대로 측정한다. Git에 기준 커밋이 있어야 한다. 별도 포트나 로그인 설정은 필요 없다.

~~~powershell
$report = Join-Path $env:TEMP 'messenger-profile.json'
node tools/company-messenger/bench/profile.mjs --samples 100 --output $report
~~~

직원 100명, 방 200개, 메시지 50,000건, 업무 5,000건, 알림 20,000건을 운영체제의 임시 폴더에 만든다. 하네스는 기준 버전의 코드로 DB를 한 번 만든 뒤 시나리오마다 같은 DB 파일을 복사한다. 두 버전의 서버는 각각 별도 프로세스에서 루프백 주소로 요청을 받는다. 후보 소스도 실행 시작 시 복사하며, 결과 파일에 두 코드 사본의 SHA-256과 DB 파일의 SHA-256을 남긴다.

실행할 때마다 경로별로 기준 서버와 후보 서버의 순서를 번갈아 놓는다. 같은 조건으로 한 차례 더 잴 때 --candidate-first를 붙이면 각 경로의 순서가 뒤집힌다. 각 결과의 order 필드에 실제 실행 순서를 남긴다.

기본 실행은 HTTP 경로와 서비스 메서드의 시간, 메모리, 쿼리 계획을 측정하고 정상 요청, 페이지 이동, 재시도, 권한 오류를 비교한다. 시계는 2026년 12월 2일 정오(한국 시간)로 고정하며 응답 배열 순서와 오류 본문을 포함한 전체 JSON을 확인한다. 알림 읽기는 매번 미확인 행을 다시 준비해 실제로 읽음 시각이 기록되는 요청을 측정한다.

### 업무 생성, 메시지 전송, 파일과 공급기 측정

~~~powershell
$extra = Join-Path $env:TEMP 'messenger-extra.json'
node tools/company-messenger/bench/profile.mjs --samples 100 --routes send-message,create-task,channel-files,push-producer,weekly-summary,pins-normal --output $extra
~~~

메시지와 업무는 회차마다 새 합성 요청 ID를 발급한다. 처음 보낸 요청과 같은 요청의 재시도가 각각 201과 200인지 확인한다. 두 시점의 응답 시간과 쿼리 계획을 결과의 first와 replay에 별도로 기록한다. 메시지, 업무, 전송 영수증, 멘션, 알림, 업무 이력을 정렬해 비교하고 재시도로 늘어난 행이 있는지도 확인한다. pins-normal은 고정 메시지가 1~50개인 별도의 공개 방을 연다.

모두 읽기는 `--routes read-all --samples 1`로 SQL과 저장 결과를 비교한다. 미가입 방의 기존 알림 하나를 미확인 상태로 만들어 두고, 요청 전후로 전체 알림, 다른 직원의 알림, 본인이 참여하지 않은 방의 알림을 대조한다. `--samples 100`을 주면 매 요청 뒤에 별도 SQLite 연결에서 원래의 미확인 알림들을 복원하고 HTTP 시간만 100회 측정한다. 복원한 상태도 원래 값과 대조한다.

### 결과 읽기

- p50, p95, p99는 경로별로 한 번 예열한 뒤 보낸 순차 요청의 밀리초 단위 백분위다. 클라이언트가 요청을 보낸 때부터 JSON을 읽은 때까지 재고, 데이터베이스에 측정 코드를 붙이는 작업은 다음 요청에서 한다.
- statements는 SQL 실행 수다. 트랜잭션 제어문도 포함하며, db.exec는 호출 한 번을 하나로 센다. queries는 서로 다른 SQL마다 실행 횟수, 반환 행 수, 실제 fullscanStep과 sort 횟수, 처음 사용한 인자를 넣은 EXPLAIN QUERY PLAN을 담는다.
- peakRssKiB는 해당 서버 프로세스가 시작되고 예열 및 시간 측정을 마칠 때까지 운영체제가 기록한 최대 상주 메모리다. Node 런타임, 서버 초기화, SQLite 캐시도 포함한다. idleRssKiB는 준비를 마친 직후의 상주 메모리다.
- verified와 planned가 같고 complete가 true이면 선택한 시나리오가 모두 통과했다. 상태를 확인하는 쓰기는 첫 요청 전후의 SQLite 행도 함께 비교한다.

코드가 바뀌어 후보만 재측정할 때는 완주한 기준 결과를 지정한다. 하네스가 DB와 기준 소스 해시, Node 및 SQLite 버전, 시계, 경로를 대조하고 이전 기준 응답의 해시 및 저장 상태와 비교한다.

~~~powershell
$candidate = Join-Path $env:TEMP 'messenger-candidate.json'
node tools/company-messenger/bench/profile.mjs --reference $report --samples 100 --output $candidate
node --test tools/company-messenger/bench/sql-trace.test.mjs
~~~

### 메시지 첫 페이지와 서버 기동

~~~powershell
$outputFile = Join-Path $env:TEMP 'messenger-first-page.json'
node tools/company-messenger/bench/message-first.mjs --output $outputFile
~~~

이 실험은 최초 커밋 6f8e230, 직전 커밋 082491e, 작업 중인 후보를 비교한다. 게시한 원래 합성 DB와 SHA-256이 같은 파일을 복제해 각 서버에서 마이그레이션하고, 종료한 후 같은 파일로 새 서버를 시작한다. 첫 회차는 최초판부터, 둘째 회차는 후보부터 실행한다. 운영체제 파일 캐시는 제어하지 않는다.

각 서버에 첫 메시지 목록을 예열 없이 한 번 요청한 뒤 100회와 이어지는 500회를 별도로 잰다. 클라이언트의 HTTP 기능은 다른 로컬 서버에서 먼저 초기화한다. 응답 시간에는 JSON 수신과 해석이 포함된다. JS 힙 사용량과 상주 메모리는 모듈을 읽고 서버를 만든 시점, 첫 응답과 각 반복 구간 직후에 기록한다. 누적 피크 RSS는 해당 서버 프로세스가 그때까지 사용한 최대 상주 메모리다.

같은 DB를 쓰는 별도 진단 프로세스에서 첫 번째와 두 번째 요청의 SQL과 실행 계획, 서버 기동 중 SQLite 호출 시간, 예열 후 25회 요청의 SQL 시간을 기록한다. 스키마를 다루는 db.exec 호출은 앞뒤의 메모리도 기록한다. 한 db.exec에 여러 SQL이 있으면 그 묶음 전체의 측정값이다. 이전에 게시한 일반 API 표와 이번 단계별 실험의 수치는 각각의 측정 조건으로 읽는다.

기존 HTTP 하네스의 정의로 첫 페이지와 이전 페이지를 다시 비교하는 명령은 다음과 같다. 같은 기준 DB에서 경로마다 예열 후 100회를 측정하고, 둘째 실행은 각 경로의 서버 순서를 뒤집는다.

~~~powershell
$normal = Join-Path $env:TEMP 'messenger-message-forward.json'
$reverse = Join-Path $env:TEMP 'messenger-message-reverse.json'
node tools/company-messenger/bench/profile.mjs --baseline 6f8e2306f7df8638a1ecd8320369da9737bdbc5c --samples 100 --routes messages,messages-before --output $normal
node tools/company-messenger/bench/profile.mjs --baseline 6f8e2306f7df8638a1ecd8320369da9737bdbc5c --candidate-first --samples 100 --routes messages,messages-before --output $reverse
~~~

### 메시지 객체 조립의 CPU와 할당량

~~~powershell
$shapeReport = Join-Path $env:TEMP 'messenger-message-shape.json'
node --expose-gc tools/company-messenger/bench/message-shape.mjs --output $shapeReport
~~~

같은 구형 DB의 파일 해시를 확인한 후 최초판, 직전판, 후보판의 실제 HTTP 첫 페이지와 이전 페이지에서 각각 50개의 메시지와 순서가 일치하는지 검증한다. 서버 임시 사본에서 메시지 조립 함수를 직접 호출해, 두 페이지 각각 준비한 원본 행 50개에 권한과 메시지 세부 정보를 채우는 비용을 잰다. SQLite 보강 쿼리와 JavaScript 객체 생성 시간이 포함된다. HTTP 전송과 JSON 직렬화는 별도다.

세 버전의 실행 순서를 뒤집어가며 버전과 페이지당 16개 구간을 측정한다. 한 구간에서 같은 페이지를 300번 조립한다. 구간마다 먼저 GC를 끝낸 뒤 현재 스레드의 CPU 시간과 V8 누적 할당 바이트를 기록한다. 이 할당량에는 나중에 회수되는 임시 객체도 포함된다.

### 첫 요청과 재방문 비교

~~~powershell
node tools/company-messenger/bench/message-first.mjs --fresh-processes 100 --output (Join-Path $env:TEMP 'messenger-first-request.json')
node tools/company-messenger/bench/profile.mjs --routes alternating-readers,after-message-edit --samples 100 --output (Join-Path $env:TEMP 'messenger-first-changes.json')
~~~

첫 명령은 판마다 구형 합성 DB의 마이그레이션을 한 번 끝낸 뒤 새 서버를 100번 띄운다. 서버당 첫 HTTP 요청 한 번의 지연과 응답 시점까지의 피크 RSS를 기록하고 각 쌍마다 실행 순서를 바꾼다.

둘째 명령은 두 직원이 번갈아 같은 방을 열 때와 다른 SQLite 연결에서 최신 메시지를 고친 직후 같은 직원이 방을 열 때를 측정한다. 쓰기는 측정 구간 밖에서 커밋한다. 마지막 메시지의 ID와 수정된 본문을 확인하고 요청 순서대로 전체 응답의 해시를 누적해 두 판을 비교한다. 반대 순서는 `--candidate-first`로 실행한다.
