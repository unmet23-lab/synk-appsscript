# 회사 서버 복구와 저장 공간 감사

이 디렉터리에서 `node install.cjs`를 실행하면 고정된 Cargo.lock으로 빌드하고 현재 운영체제와 CPU에 등록된 SHA-256을 대조한다. 일치한 파일만 해시 이름의 폴더에 설치한다. 새 빌드를 검토해 핀을 등록할 때만 `node install.cjs --update-pins`를 쓴다. 각 플랫폼 핀에는 실행 파일의 크기와 SHA-256, 그리고 Cargo.toml, Cargo.lock, 경로순으로 정렬한 src 아래의 Rust 파일을 차례로 읽어 CRLF를 LF로 통일한 뒤 계산한 sourceSha256이 함께 들어간다. 타 플랫폼의 기존 핀은 그대로 둔다. 빌드 경로는 `CARGO_TARGET_DIR`을 따르며 기본값은 OS 임시 폴더의 `synk-cargo-target-w7b`다.

`SYNK_COMPANY_DR_HOME`을 지정하면 그 폴더를 설치 및 실행 파일 탐색에 먼저 사용한다. Linux에서는 저장소의 deploy 폴더, company-dr-rs 폴더, 브리지나 핀 파일에 그룹 또는 다른 사용자의 쓰기 권한이 있거나 소유자가 root와 실행 사용자 중 어느 쪽도 아니면 저장소를 건너뛰고 설치 경로를 확인한다. 신뢰할 수 있는 저장소에 현재 플랫폼 핀이 있으면 그 핀과 일치하는 바이너리만 실행한다. 해당 플랫폼이 없으면 각 설치 폴더의 pins.json과 같은 폴더 아래의 바이너리를 한 쌍으로 찾는다.

Windows 기본 설치 위치는 `%LOCALAPPDATA%\SYNK\company-dr`다. Linux에서는 해당 호스트용으로 정적 링크해 별도로 봉인한다. root 설치 위치는 `/opt/synk/company-dr`이고 일반 사용자 설치 위치는 `~/.local/share/synk/company-dr`다. 표준 입력으로 전달하는 운영 감사에는 호스트의 root 설치본이 필요하다. DB 소유자가 실행 파일과 핀을 읽고 임시 폴더를 쓸 수 있어야 한다. 설치 명령은 복구, 업로드, VACUUM을 실행하지 않는다.

| SYNK_COMPANY_DR_NATIVE | Python 진입점의 동작 |
| --- | --- |
| auto (기본) | 신뢰할 수 있는 현재 플랫폼 핀이 없으면 Python으로 실행한다. 핀이 있는데 실행 파일이 없거나 크기, 해시, 권한이 맞지 않으면 중단한다. |
| off | Python만 사용한다. 전환 후 최소 14일 동안 이 경로를 유지한다. |
| require | 핀과 실행 파일이 모두 필요하다. 오류가 나면 작업을 중단한다. |

## 호스트 명령

- `synk-company-dr dr-archive-verify <archive.tar.gz> --sha256 <영수증 SHA-256>`은 파일을 풀어 쓰지 않고 압축 바이트와 복구 목록을 대조한다. 복원 준비와 내부 데이터베이스 및 이미지 검증은 기존 `disaster-restore.py prepare`에서 이어진다.
- `synk-company-dr media-hash-batch <파일> [파일 ...]`은 인자 순서대로 크기, SHA-256 소문자 16진수, MD5 Base64를 돌려준다. 최대 4개를 동시에 읽는다. Python은 파일을 하나씩 전송하고 검증한 뒤 다음 파일을 보내기 전에 해당 객체를 영수증 목록에 추가한다. 모든 본문이 성공해야 완료 표식과 영수증을 쓴다.
- `synk-company-dr sqlite-free-space-scan <DB> [--wal <WAL>]`은 기본으로 같은 이름의 `-wal`을 찾는다. 물리 파일의 모든 프레임을 세고 체크섬과 salt가 맞는 마지막 커밋까지 논리 페이지에 반영한다. `validFrames`는 유효한 접두 구간 전체이고 `committedFrames`는 그중 마지막 커밋까지의 수다. 잘린 꼬리는 `walTorn`에 따로 센다.

산 값과 잔여를 판정할 때에는 `python free-space/free-space-node.py --db <DB>`를 쓴다. 독립 CLI는 SQLite 연결을 열지 않아 기본적으로 산 값 목록이 비어 있다. Python이 읽기 트랜잭션에서 산 값을 자식의 표준 입력으로 보내고 앞뒤 데이터 버전, 파일 시각, 값과 페이지 수를 대조한다. `changedDuringScan`이 참이면 판정을 보류한다. 감사에는 온라인 VACUUM의 120MiB 제한을 적용하지 않는다.

원시 DB와 WAL은 자식만 연다. 4MiB 읽기 버퍼와 별개로 페이지 위치와 빈 페이지 표시는 자동 삭제되는 비공개 임시 파일에 둔다. 산 값과 잔여의 중복 여부는 매번 새로 뽑은 32바이트 난수로 만든 SHA-256 다이제스트로 대조한다. 메모리 한도를 넘은 다이제스트는 익명 임시 파일의 해시 테이블에서 찾는다. 잘린 초안은 첫 12바이트의 다이제스트가 같고 길이가 충분한 후보만 대조한다. 초안의 나머지 바이트는 실행마다 바뀌는 난수와 파일 위치, 블록 번호로 만든 키스트림으로 암호화해 익명 임시 파일에 보관한다. 비교할 때는 최대 4KiB씩 읽어 복호화하며 평문과 난수는 파일에 쓰지 않는다. 성공 응답에는 숫자만 담는다.
