# 지금 상태 훅의 Rust 시제품

같은 Claude 훅 입력을 운영 Node 코드와 Windows용 Rust 실행 파일에 주고, 문맥 글이 같은지와 사용자가 기다리는 시간을 비교한다. 두 프로그램은 같은 Git 커밋을 읽고 임시 폴더에 각자의 세션 상태를 쓴다. 운영 훅은 [지금상태.js](../지금상태.js)다.

## 재현

저장소 루트에서 Rust MSVC 도구와 Node를 사용한다. 아래 명령은 Windows PowerShell용이다.

```powershell
cargo test --release --locked --manifest-path tools/now-hook-bench/Cargo.toml
cargo build --release --locked --manifest-path tools/now-hook-bench/Cargo.toml
$benchExe = (Resolve-Path 'tools/now-hook-bench/target/release/synk-now-hook-bench.exe').Path
node tools/now-hook-bench/parity.cjs --binary $benchExe
node tools/now-hook-bench/compare.cjs --binary $benchExe --revision 04c6709c42f20fb2e6066916a527769bb334a3fd --start 2026-11-28T14:58:00Z --priority below --pairs 16
```

`CARGO_TARGET_DIR`을 지정한 PC에서는 그 폴더의 `release/synk-now-hook-bench.exe`를 사용한다. `--priority normal`은 같은 시험을 보통 우선순위에서 실행한다. `--output <새 파일>`을 추가하면 회차별 소요 시간, 출력 길이와 SHA-256이 남는다.

## 읽고 재는 방법

`parity.cjs`는 분기와 병합이 있는 저장소를 만들고 세션 시작, 새 말, 재개, 압축, 같은 길이의 기록 교체와 오래된 운영 사본을 검사한다. 같은 시각과 상태에서 표준출력을 바이트 단위로 대조한다.

`compare.cjs`는 한국어 합성 기록 약 19MB를 준비한다. 읽기만 한 세션과 같은 파일을 편집한 세션을 각각 재개한다. 재개할 때마다 기록에 짧은 한 줄을 더하고 Node와 Rust의 실행 순서를 번갈아 바꾼다. 첫 회차를 포함한 중간값과 90백분위는 프로세스를 띄우기 직전부터 종료까지의 벽시계 시간이다. 빈 프로세스 기동도 같은 우선순위에서 잰다. 원본 저장소의 객체를 읽기 전용으로 참조하는 임시 저장소를 써서 측정 중에도 HEAD가 고정된다.

시제품은 libgit2로 커밋, 트리와 문서를 읽고 선형 이력에서 경로별 변경을 찾는다. 병합, 긴 이력, 특수 경로 지정 등에는 설치된 Git의 조회를 쓴다. `git replace`와 graft가 있는 저장소는 비교 범위에서 제외한다. 운영 Node 훅은 기록 색인과 문서 캐시를 재사용한다. Rust 시제품은 회차마다 끝 24MiB 범위의 기록과 해당 판의 문서를 다시 해석한다.

운영 Node 훅은 Git 명령 하나에 5초 한도를 둔다. Rust 시제품의 Git 명령에는 개별 한도가 없고, 비교 도구는 양쪽 프로세스를 30초까지 기다린다. 따라서 Rust에서 기록된 시간 초과 횟수로 운영의 5초 기준을 충족하는지 판단할 수 없다.

## 2026년 11월 30일 Windows 비교

Claude 세션에 쓰는 ‘보통 아래’ CPU 우선순위에서, 고친 곳이 없는 입력 16회와 문맥을 넣는 입력 16회를 합치면 Rust의 중간값은 **435ms**, 90백분위는 **1,110ms**였다. 같은 입력의 Node는 **638ms**, **2,019ms**였다. 문맥을 넣는 회차만 보면 Rust도 90백분위가 2,887ms였다.

| CPU 우선순위 | 입력 | Node 중간값 / 90백분위 | Rust 중간값 / 90백분위 |
|---|---|---:|---:|
| 보통 아래 | 빈 프로그램 기동 | 208 / 562ms | 156 / 795ms |
| 보통 아래 | 고친 곳 없음 | 289 / 1,120ms | 287 / 640ms |
| 보통 아래 | 문맥 주입 | 946 / 3,732ms | 644 / 2,887ms |
| 보통 | 빈 프로그램 기동 | 168 / 783ms | 117 / 410ms |
| 보통 | 고친 곳 없음 | 115 / 356ms | 163 / 462ms |
| 보통 | 문맥 주입 | 683 / 2,644ms | 407 / 595ms |

각 칸은 16회다. 두 우선순위에서 실행한 합성 훅 입력 64쌍은 모두 같은 바이트를 출력했다. 고정한 시각과 상태로 실행한 별도 시나리오 21건도 출력과 논리 상태가 같았다. 실제 세션 기록을 당시 바이트 위치까지만 읽어 재구성한 3건에서는 각각 0, 696, 2,416바이트가 일치했다. 당시 질문을 연결할 수 있었던 것은 1건이며 나머지 2건은 양쪽에 동일한 중립 질문을 사용했다.

운영 첫 Git 시간 초과는 07시 37분 세션 압축 뒤에 발생했다. 5,841개 커밋에서 한 경로의 이력을 읽던 `git log`가 5초 한도를 넘었고 훅 내부 시간은 8,009ms였다. 같은 기록과 커밋으로 6쌍을 재생하자 12회 모두 당시 출력 6,879바이트와 일치했다. 프로세스 전체 시간은 Node 1,734~4,861ms, Rust 1,503~3,147ms였다. Rust도 매번 Git의 `rev-list`와 `log`를 실행했다. 재생한 6쌍에서는 어느 쪽도 5초를 넘긴 Git 조회가 없어서, 운영에서 발생한 지연을 재현하지 못했다.

기준 Node 훅은 커밋 `84150b6f5`다. Rust 1.99.1 MSVC release 실행 파일의 SHA-256은 `37bd9a77b783cdd2590e53892cb42a380fed0906375667af615f3b6f0c09a73f`다. PC의 다른 작업이 동시에 돌았고 빈 Node 기동 중간값도 별도 8회 측정에서는 696ms였다. 운영 기록의 `ms`는 Node가 시작된 뒤부터 센다.
