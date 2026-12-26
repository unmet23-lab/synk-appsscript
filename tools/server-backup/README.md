# 노트북과 독립된 서버 백업

2026-10-18 설치·첫 전송·원격 대조 완료. 기존 서버·Windows 백업은 유지하고, 아래 클라우드 원본의 추가 복구 사본을 기존 20TB 계정 `77yuhbs@gmail.com`에 만든다. 새 VM·유료 자원·IAM·메일 수신자는 추가하지 않았다.

## 실제 범위와 예약

| 역할 / 실행 서버 | 보존 범위 | 실제 예약·첫 확인 |
|---|---|---|
| company / `synk-company-1` | Supabase PostgreSQL 전체 custom dump와 Storage 객체, unmet23 현재 조사 Docs 3개·팁 Sheet 1개·등록 첨부, 기존 GCS 업로드가 성공한 최신 회사 DR 묶음의 동일 사본과(2026-11 판부터) 그 묶음의 데이터 백업이 목록만 담았을 때 그 백업의 작업실 영상 곁 객체와 같은 바이트, 이 백업 장치 자체 | 매일 07:10 KST + 0~120초. 10-18 15:44 완료 8개, 다음 10-19 07:11:57 |
| research / `synk-auto-1`(2026-12-04까지 `synk-company-2`) | synkbrief Doc, Argon 설정·인증·소스·예약·입력·조사 원문 백업과 교정 영수증 53개, 이 백업 장치 자체 | 같은 주기. 10-18 15:43 완료 3개, 다음 10-19 07:11:42 |
| radio / `synk-radio-1`(2026-11-28 지움) | 방송 서버의 설정·소스·synk crontab 129개, 이 백업 장치 자체. 서버는 11-28에 지웠고 마지막 원격 사본은 아래 radio 폴더에 남아 있다. 회사 서버의 `config.json`에서 `radioFolderId` · `radioClientId`를 빼(사본 `config.json.bak-20261128-radio`) 라디오 영수증 감시도 껐다 | 같은 주기. 10-18 15:42 완료 2개, 다음 10-19 07:10:13 |

research의 Argon 수집(`argon-capture.py`)은 승인된 역할·문서 대응을 `tools/argon-schedules/configuration/docs.json`과 똑같이 품고 있다가 서버 대응이 다르면 `ARGON_DOC_MAPPING_CHANGED`로 멈춘다(백업 장치 로그에는 `COMMAND_FAILED`로만 보인다). Argon 역할을 더하거나 바꾸면 이 파일도 함께 고쳐 예비 노드 `/opt/synk-server-backup/`에 넣는다. 어긋남은 `backup.test.cjs`가 잡는다(10-20 월요일 스캔 셋 추가 뒤 실패 사례, [현장 노트](../../docs/현장노트/백업_업로드.md)). 꺼 둔 역할은 `tools/argon-schedules/configuration/paused.json`의 키와 같은 `PAUSED_ROLES`로 품고, 그 역할의 `.service`와 `.timer`가 둘 다 없을 때만 빼고 넘어가 manifest의 `omittedPausedRoles`에 적는다. 한쪽만 깔렸거나, 파일은 없는데 systemd에 아직 올라와 있거나, 링크로 놓인 경우는 멈추므로, 역할을 켜거나 끌 때는 `paused.json`과 이 파일을 함께 고쳐 예비 노드에 넣는다.

research 회차는 Argon 다음에 같은 예비 노드의 수집 서버 상태도 싣는다(`collect-capture.py`, [수집 서버 24시간 체계](../../docs/수집서버_24시간_설계.md) 6-5). `/srv/synk-collect`에서 `cards/`, `aliases.json`, `cases/`, `state/` 넷만 읽고 `raw/`, `inbox/`, `judge/`, `exports/`, `outbox/`와 `/etc/synk-collect`(push.token)는 열지 않는다. 세 폴더에서는 바로 아래의 보통 파일만 담고, 링크와 하위 폴더, 링크가 둘 이상인 파일은 건너뛰어 manifest의 `skipped`에 적는다. 담을 보통 파일이 열리지 않으면 그 파일을 뺀 채 성공하지 않고 `COLLECT_FILE_UNREADABLE`로 멈춘다. 사본의 버전은 파일 목록에 `missing`과 `skipped`까지 담아 정하므로, 아무것도 바뀌지 않은 회차는 이미 올린 사본을 그대로 쓰고 빈 폴더가 새로 생기거나 건너뛴 것이 달라지면 새 사본을 올린다. 그래서 상태 기록과 올라간 tar의 manifest가 어긋나지 않는다. 수집 서버가 아직 깔리지 않아 넷이 모두 없으면 실패로 보지 않고 상태 기록의 `sourceChecks`에 `kind: 'collect'`, `result: '없음'`으로 남긴 뒤 넘어간다. 줄이 쓰는 사이 판이 움직여 확인(`inspect`)이나 담기(`capture`)가 `COLLECT_SOURCE_CHANGED`로 끝나면, 둘을 합쳐 세 번까지 확인부터 다시 한다. 담는 프로세스를 띄우지 못하면(프로세스 자원 부족 같은 일시적인 실패) 백업이 죽지 않고 `COLLECT_CAPTURE_FAILED`로 멈춰 실패 상태와 실패 영수증을 남긴다. 예비 노드에는 이 파일과 고친 `backup.cjs`를 백업이 돌지 않는 때에 `/opt/synk-server-backup/`에 root 0644로 넣는다. 시험은 `backup.test.cjs`의 「수집 서버」 여덟이다.

예약은 systemd `synk-server-backup.timer`의 `Persistent=true`로 설치됐다. 노트북·브라우저·로그인 세션이 없어도 서버에서 실행한다. 실행 잠금, 3시간 제한, CPU·메모리 제한이 있다. A/B의 별도 감시 타이머는 15분마다 실행한다. A가 Radio의 실제 원격 영수증까지 검사하던 일은 라디오 서버를 지운 11-28에 껐다(설정에 `radioFolderId`가 없으면 `watch.py`가 건너뛴다). 기존 PC 작업과 서로 다른 원격 폴더·영수증을 사용한다.

회사 DR 사본은 GCS 전체 이력을 다시 내려받지 않는다. 기존 업로더의 성공 영수증에 기록된 generation·크기·MD5와 현재 로컬 묶음 SHA를 대조한 최신 완료 세트만 추가 보존한다. Supabase Storage는 10-18 실제 객체 0개이며, 앞으로 생성되는 객체는 DB 목록 전후 일치·HTTP ETag·크기·MD5를 검사한다. 필요한 옛 문서 9개의 별도 최초 보존은 [플랫폼 데이터 계약](../../docs/SYNK_플랫폼_계정과_연결_설계.md)과 기존 Workspace 백업 기록을 따른다. 서버 OAuth로 접근되지 않는 옛 문서를 정기 성공 범위로 표시하지 않는다.

## 설치 위치와 현재 상태 읽기

- 소스: `/opt/synk-server-backup`, root 소유 0755/0644.
- 설정·기존 자격·공개키: `/etc/synk-server-backup`, root 전용 0700/0600.
- 상태·실행 잠금·암호문 임시 파일: `/var/lib/synk-server-backup`, root 전용 0700/0600.
- 단위 파일: `/etc/systemd/system/synk-server-backup*`.
- A/B Node: `/opt/synk/ha-runtime/node`; Radio: `/usr/bin/node`.
- A PostgreSQL 17.11 클라이언트: `/opt/synk-server-backup/pg17`. 공식 PGDG bookworm 서명·인덱스·패키지 SHA를 검증해 별도 경로에 풀었다. 운영 PostgreSQL 서버·전역 apt 저장소는 설치하지 않았다. `pg-client.py`가 실행 파일 SHA를 검사한다. 정기 DB 수집은 Docker 컨테이너를 만들지 않아 HA의 물리 writer 검사와 겹치지 않는다.

저장소에서 읽기 전용으로 실행한다:

```powershell
node tools/server-backup/read-status.cjs --save
node tools/server-backup/check-monitoring.cjs
node tools/server-backup/install-absence-monitoring.cjs --check
```

첫 명령은 원래 SSH 호스트 키와 인스턴스 ID를 확인하고 별도 `C:\Users\q1212\Documents\SYNK_원본창고\server-independent-status.json`을 갱신한다. 서버 주소는 공개 저장소에 두지 않는다(10-20) — 세 서버 모두 그때의 바깥 주소를 GCE에서 읽는다. 회사 두 대는 굽기 계정 Vertex 자격, 라디오는 배포 계정(`~/.clasprc.json`) 자격으로 읽는다. 라디오 프로젝트는 Vertex 자격으로 읽으면 403이다. PC의 기존 성공·실패 원장은 덮어쓰지 않는다. 서버의 `latest.json`은 현재 회차, `latest-success.json`은 실제 마지막 원격 성공, `ledger.json`은 버전별 원격 위치다. `native-client-check.json`과 `key-dependency-check.json`은 별도 보완 증거다.

## 암호화·무결성과 키 의존성

평문은 스트림으로 기존 `SYNK-ENC-1` RSA-OAEP + AES-256-GCM에 넣는다. 서버에는 사용자 공개키만 둔다. 암호문과 영수증은 정확한 계정·단독 소유·비공개 폴더·휴지통 여부·크기·MD5·SHA256을 원격 API로 대조한다. 변경 없는 버전도 다시 원격 검사한다. 실패 원장은 보존하며, 강제 종료의 고아 암호문은 다음 실행과 충돌하지 않는 고유 이름으로 남긴다.

Supabase `vault.secrets` 복원에는 DB dump 외에 해당 프로젝트의 pgsodium 원키가 필요하다. 현재 원키는 사용자 공개키로 암호화해 20TB에 보존했고 실제 5개 Vault 값 복호화 시험이 성공했다. A에는 **원키가 없는 안전 manifest** `vault-key-dependency.json`만 둔다. 매일 DB dump 전에 캡슐·manifest를 다시 다운로드하여 소유·크기·SHA·키 ID를 확인하고 dump 영수증에 의존성을 기록한다.

- 원키 캡슐 ID: `1EJyyl2A23HN5T70mZNNF0gsPdLSbh7R6`, 1,133B.
- manifest ID: `1ycoYdbK9ut9qtJU4vvPPJNwtTuVLvIdk`.
- 현재 원키 SHA256(decoded 32 bytes): `e85c307a8243cfb8bf299550050c122d9c957bd33406e454a855c5219365c64a`.
- Management PAT·원키·복호화 개인키는 새 서버 백업 장치로 전송하지 않았다. 기존 20TB OAuth, A의 DB 읽기 전용 자격과 Storage 읽기용 기존 키만 root 전용으로 사용한다.
- 원키를 수동 회전하면 먼저 원본창고 `SupabaseVault키백업.cjs`로 새 캡슐을 보존·검증하고 A의 dependency를 갱신해야 한다. 서버는 Management PAT가 없으므로 라이브 원키의 변경 자체를 자동 조회하지 않는다.

가벼운 의존성 확인은 A에서 다음 명령이다. 실제 DB를 다시 dump하지 않는다:

```sh
/opt/synk/ha-runtime/node /opt/synk-server-backup/backup.cjs --check-key-dependency
```

10-18 15:55 실제 네이티브 dump 3,699,237B와 TOC 1,445개·TABLE DATA 125개를 확인하고, 캡슐 의존성을 포함한 암호문 3,700,120B를 20TB에 대조했다. 평문 파일·새 컨테이너는 없고 기존 성공 원장은 그대로다.

`verify-native-client.cjs`는 명시적으로 실행할 때만 네이티브 클라이언트의 실제 dump를 스트림 암호화하고 TOC와 원격 사본을 검사하는 별도 보완 시험이다. 정기 성공 시각을 바꾸지 않는다. `prepare-native-client.py`는 공식 패키지를 준비하는 복원용 설치기이며 DB 서버를 만들지 않는다.

<a id="narrow-keys"></a>
## 좁은 열쇠 검사(2026-10-21 서버 열쇠 인계)

10-21 서버 열쇠 인계 때 세 서버의 Drive 열쇠를 서버 전용 앱의 좁은 열쇠로 바꿨다. 좁은 열쇠는 범위가 `drive.file` 하나라서 그 앱이 만든 파일에만 닿는다. 그날 세 서버에는 이 열쇠를 확인하는 검사가 깔렸지만, 저장소에는 올라오지 않았다. 2026-11-16에 세 서버의 파일을 읽기만으로 받아 저장소로 옮겼다.

- 설정(`/etc/synk-server-backup/config.json`)의 `restrictedClientId`는 그 서버의 좁은 열쇠 클라이언트다. 세 서버 모두 `requireRestrictedDrive`가 참이다. 참인데 `restrictedClientId`가 없으면 `backup.cjs`는 `SERVER_OAUTH_CLIENT_REQUIRED`로 멈춘다.
- `backup.cjs`는 Drive 열쇠를 열 때마다 열쇠의 클라이언트가 `restrictedClientId`와 같은지 본다. 여는 자리는 77yuhbs 열쇠, 회사 메신저의 활성 연결과 첨부 연결, 키 의존성 확인이다. 다르면 `SERVER_OAUTH_CLIENT_MISMATCH`로 멈춘다. 같으면 받은 토큰을 tokeninfo로 확인한다. 토큰의 대상이 다르거나 범위가 `drive.file` 하나가 아니면 `SERVER_OAUTH_SCOPE_MISMATCH`이고, tokeninfo가 실패하면 `SERVER_OAUTH_CHECK_FAILED`이다. 토큰을 받을 때는 열쇠의 세 값(client_id, client_secret, refresh_token)만 보낸다.
- 범위 판정은 같은 폴더의 `oauth-policy.cjs`(`assertRestrictedToken`)가 한다. clasp 클라이언트(`107294490549-`로 시작)는 설정에 적혀 있어도 받지 않는다. `backup.cjs`를 깔 때는 이 파일이 옆에 있어야 한다.
- 회사 서버의 `watch.py`는 라디오 영수증을 라디오 앱의 열쇠로 읽는다. 열쇠는 `credentials.json`의 `drive77Radio`이고, 없으면 `drive77`을 쓴다. 열쇠의 클라이언트가 설정의 `radioClientId`(없으면 `restrictedClientId`)와 다르거나 clasp 클라이언트면 `RADIO_OAUTH_CLIENT_MISMATCH`다. 토큰의 대상이나 범위가 다르면 `RADIO_OAUTH_SCOPE_MISMATCH`다. `requireRestrictedDrive`가 참인데 `radioClientId`가 없으면 `RADIO_OAUTH_CLIENT_REQUIRED`다.
- 이 세 코드는 경보 메일에 그대로 실린다(`RADIO_KEY_ERRORS`, 2026-11-16부터). 10-21 판은 라디오 검사의 예외를 모두 `RADIO_REMOTE_AUDIT_FAILED` 하나로 바꿔 보내서, 메일만으로는 열쇠 문제인지 영수증 문제인지 알 수 없었다. 그 밖의 예외(영수증을 못 읽음, 소유자나 크기가 다름, 네트워크 오류)는 지금도 `RADIO_REMOTE_AUDIT_FAILED` 하나다. 예외에 붙은 글은 경보에 싣지 않는다.

2026-11-16 08:41 ~ 08:58 KST에 세 서버의 `/opt/synk-server-backup/`을 저장소 `b97a1048f`과 똑같이 맞췄다. 이제 세 서버의 모든 파일(회사 12개, 조사 8개, 라디오 6개)이 저장소의 같은 이름 파일과 sha256이 같다. 해시는 git에 든 바이트(LF) 그대로의 sha256이다.

| 파일 | 깔기 전(11-16 06시대) | 깐 뒤(세 서버 모두) |
|---|---|---|
| `backup.cjs` | 회사 `02656862…`(04:07에 깐 `3f692ec8d` 판, 좁은 열쇠 검사 없음), 조사 · 라디오 `8fc44fcd…`(10-21 판) | `24973a0a…` |
| `watch.py` | 세 서버 모두 `1306f1f2…`(10-21 판, CRLF) | `31d97f02…`(경보 코드 고침 포함) |
| `oauth-policy.cjs` | 세 서버 모두 `ddbc1370…`(10-21) | 그대로 `ddbc1370…` |
| 역할에 맞지 않아 쓰이지 않던 옛 파일 | 회사 `argon-capture.py`, 조사 `company-sources.py`(둘 다 10-18 판) | 저장소 판(동작은 그대로) |

- 바꾸기 전 파일은 각 서버의 `/var/backups/synk-server-backup/pre-narrow-key-20261116/`에 있다. 되돌리려면 그 파일을 `/opt/synk-server-backup/`에 root 0644로 다시 넣는다.
- 깔기 전에 다섯 열쇠의 tokeninfo를 서버 안에서 확인했다. 회사 `drive77`, `drive77Radio`, 메신저 활성 연결, 조사 `drive77`, 라디오 `drive77` 모두 대상이 설정의 클라이언트와 같고 범위는 `drive.file` 하나였다. 값은 찍지 않고 참 · 거짓만 봤다.
- 깐 뒤 세 서버 백업을 손으로 한 번씩 돌렸다. 회사 `998882f3…`(08:41 ~ 08:55, 항목 155개), 조사 `1515a1f7…`(항목 3개), 라디오 `5ccd02cc…`(항목 2개) 모두 원격 대조까지 성공했다. 회사와 조사 서버의 감시도 한 번씩 돌려 정상 신호(08:56, 08:57)를 받았다. 회사 감시의 라디오 영수증 확인도 새 검사로 성공했다.
- 회사 서버는 11-01 영상 판을 깔 때부터 11-16 08:41까지 이 검사 없이 돌았다. 11-01 영상 판이 저장소 10-19 판에서 시작해서 10-21 검사가 빠진 것으로 보인다([현장 노트](../../docs/현장노트/백업_업로드.md#server-only-edits-lost-on-install)). 그동안에도 열쇠는 좁은 열쇠였다.
- 저장소의 `backup.cjs`는 `3f692ec8d` 판에 조사 · 라디오 서버 10-21 판의 일곱 줄을 글자 그대로 더한 판이다. 10-19 뒤의 다른 고침(영상, 인물 분류, Storage 제외 버킷)은 회사 역할 안에서만 돌아서 조사 · 라디오 서버의 동작은 그대로다.
- 검수: GPT 읽기 전용 검수 `server-backup-narrow-keys-20261116` 0건(반영 0).
- 깔린 판이 저장소 판과 같은지는 `read-status.cjs --save`가 남기는 `nodes[].sourceHashes`를 저장소 파일의 sha256과 견줘 본다. 다르면 줄끝을 LF로 바꿔 한 번 더 견준다. 그래도 다르면 서버 판을 받아 diff부터 본다. 서버에만 있는 줄은 저장소에 먼저 올린 뒤에 깐다.

<a id="evening-copy"></a>
## Supabase 저녁 사본(2026-12-26에 켬)

아침 백업은 하루 한 번이라 저녁에 사고가 나면 그날 손님 자료를 잃는다. 그래서 저녁 7시 10분에 한 벌을 더 뜬다(`synk-server-backup-evening.timer`가 `evening-db.py`를 부른다). 아침 백업의 코드와 상태 파일은 건드리지 않는다. 켜던 날 떠 보니 한 번에 1분, 파일 3.8MB, 표 234개였고 서버가 받은 양은 16MB쯤이었다. 그 사본을 시험 서버에 되살려 표마다의 줄 수가 운영과 같은 것까지 봤다. 아래 구글 밖 사본이 켜지면 이것은 끈다(둘 다 두면 Supabase에서 나가는 양만 는다).

- **자리:** 회사 서버의 `/var/lib/synk-server-backup/evening/db-<날짜>.dump`. root만 읽고 이레 치를 둔다. 디스크를 한 시간마다 찍는 자동 사본에 함께 실린다. 마지막 결과는 같은 폴더의 `state.json`에 있다.
- **빼는 것:** 예약 실행 기록 두 표(`cron.job_run_details`, `ops.cron_runs`)의 줄. 표 자체는 들어 있다. 12월 26일에 이 두 표가 전체 57MB 가운데 41MB였다. 아침 사본에는 다 들어 있다. 무료 요금제에서 나갈 수 있는 양이 한 달 5GB라, 둘을 넣고 하루 두 번 뜨면 그 절반을 넘는다. 뜨는 양이 다시 늘었는지는 표 크기로 본다.
- **확인:** 뜬 파일을 처음부터 끝까지 읽어 보고 표가 50개 이상일 때만 오늘 것으로 바꾼다. 실패하면 10분 뒤와 한 시간 뒤에 다시 해 보고, 세 번 다 실패하면 아래 실패 정책의 메일로 알린다. 오류 줄이 `EVENING_`으로 시작하고, 볼 자리(`evening/state.json`)도 그 줄에 함께 적힌다. 메일을 못 보냈으면 다음 날 저녁에 보낸다.
- **되살리기:** 잠그지 않은 `pg_dump` 파일이라 덤프를 여는 데는 유호님 암호가 필요 없다. Vault의 잠긴 값까지 풀려면 원키 캡슐이 필요한데, 이것은 아침 것과 같고 유호님 암호로 연다. [Supabase 되살리기](../../docs/컴퓨터를%20잃어버렸을%20때.md#restore-run-20261223)의 1번과 2번에서 캡슐만 받아 푼 뒤, 3번부터 이 덤프로 잇는다.
- **깔기와 끄기:** `evening-db.py`는 `/opt/synk-server-backup/`에, 서비스와 타이머는 `/etc/systemd/system/`에 둔다. `systemctl daemon-reload` 뒤 서비스를 한 번 돌려 보고 `systemctl enable --now synk-server-backup-evening.timer`로 켠다. 끌 때는 `systemctl disable --now synk-server-backup-evening.timer`이고, 이미 뜬 파일은 남는다. 이 서비스가 도는 동안에는 아침 백업 때처럼 회사 앱 배포가 `BUSY`로 멈춘다. 보통 1분 안에 끝나고, 실패해 다시 하는 날만 길어야 한 시간 반이다. 서버 실행 묶음(`self-capture.py`)은 대본만 담고 이 서비스와 타이머는 담지 않으니, 서버를 새로 세우면 그 둘은 따로 깐다.

<a id="outside-google"></a>
## 구글 밖 사본(2026-12-26에 지음, 저장소가 생기는 연말에 깐다)

회사 서버도, 그 디스크를 한 시간마다 찍는 자동 사본도, 드라이브에 보내는 사본도 모두 구글에 있다. 구글 계정이 닫히면 함께 못 쓰게 된다. 그래서 회사 서버가 저녁 7시 40분에 손님 자료를 구글 밖 저장소(Backblaze)로 한 벌 더 보낸다(`synk-offsite.timer`가 `offsite.cjs`를 부른다). 저장 프로그램은 [restic](https://restic.readthedocs.io/) 0.20.0이고, 바뀐 조각만 잠가서 보낸다.

| 저장소 | 이름표 | 담는 것 |
|---|---|---|
| `server` | `archive` | 가장 새 회사 DR 묶음(`synk-server-recovery-*.tar.gz`). 압축을 풀어 보낸다. 날마다 새로운 것은 스무 조각 가운데 하나쯤이라 1.9GB가 0.1GB로 준다 |
| | `files` | 자료 폴더째(작업실 영상, 책 판 파일, 메신저 첨부, 암호 키)와 이 장치의 소스, 설정, systemd 단위 |
| | `documents` | 구글 문서 네 개를 내보낸 것과 메신저가 드라이브에 둔 첨부 |
| `supabase` | `database` | 데이터베이스 전체. 저녁 사본과 같은 두 실행 기록 표의 줄은 뺀다 |
| | `storage` | Supabase 파일 저장소의 객체와 목록(`index.json`). 「제2의 나」 두 버킷은 아침 백업처럼 뺀다 |
| | `vault` | Vault의 잠긴 값을 푸는 열쇠 묶음 두 개(유호님 암호로 연다) |

- **파일째 보내지 않는 것:** 쓰는 중인 `company.sqlite`와 `messenger.sqlite`(묶음에 앞뒤가 맞는 사본이 있다), 열나흘 뒤 지우기로 약속한 의뢰 초안의 첨부(`pulse-request-media`), 다시 만들 수 있는 `ws-bundle-cache`, 아직 올라오는 중인 영상 조각.
- **보관:** 이레에 한 번 정리하면서 쉰 날이 지난 사본을 뺀다. 저장소는 뺀 것을 서른 날 숨겨 두었다가 지운다. 서버가 쥔 열쇠에는 지우는 권한이 없어서, 서버가 뚫려도 서른 날 안에는 되돌릴 수 있다. 손님이 지운 것은 늦어도 아흔 날 안에 여기에서도 없어진다. 정리할 때마다 저장소의 여덟 가운데 하나를 도로 읽어 상한 곳이 없는지 본다.
- **확인:** 데이터베이스는 보낸 뒤 도로 받아 끝까지 열어 보고 표가 50개 이상일 때만 성공으로 친다. 안 된 것만 10분 뒤와 한 시간 뒤에 다시 하고, 그래도 안 되면 아래 실패 정책의 메일 한 통으로 알린다. 세 시간이 지나면 하던 것을 끊고 알리며, 메일을 못 보낸 날의 것은 다음 날 함께 보낸다. 오류 줄은 `OFFSITE`와 그 저녁의 날짜로 시작한다. 마지막 결과는 `/var/lib/synk-server-backup/offsite/state.json`, 프로그램이 남긴 말은 같은 폴더의 `last.log`에 있다. `last.log`에는 못 읽은 파일의 이름이 그대로 적히므로 root만 읽는다.
- **데이터베이스를 먼저, 파일을 나중에 받는다.** 거꾸로 하면 그 몇 분 사이에 올라온 파일이 빠진다. 데이터베이스가 안 떠져 다시 뜬 날에는 파일도 그 뒤에 다시 보낸다. 그사이 손님이 지우거나 바꾼 파일은 바뀐 대로 담기므로, 되살린 DB에 이름만 있고 파일이 없는 것은 손님이 지운 것이다.
- **서버가 통째로 멈췄을 때:** 서버는 스스로 알리지 못한다. 아침 8시 32분에 GitHub가 파일 이름만 보는 열쇠로 저녁 7시 30분 뒤에 올라온 사본이 저장소마다 셋씩 있는지 본다([server-offsite-audit](../../.github/workflows/server-offsite-audit.yml), `offsite-audit.mjs`). 모자라면 그 실행이 실패해 저장소 주인에게 메일이 간다.
- **영상을 서버 디스크에서 비우기 시작하면**(`media-cloud-switch.json`이 `evict`) 비운 영상은 구글 버킷에만 남는다. 디스크에 없는데 그 뒤에 뜬 묶음이 여전히 가리키는 영상이 있으면 이튿날 저녁부터 `FILMS_LEFT_THE_DISK`로 알린다. 스위치를 되돌려도 영상이 돌아올 때까지 알린다. 앞서 보낸 사본에는 쉰 날 동안 남아 있다. 비우기 전에 미디어 버킷에서 바로 보내는 길부터 만든다.

되살리기는 restic이 있는 아무 컴퓨터에서나 된다. `RESTIC_REPOSITORY`(주소 `base` 뒤에 `/server`나 `/supabase`), `RESTIC_PASSWORD`(그 저장소의 암호), `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_DEFAULT_REGION`(`region`)을 넣고 한다. 서버라면 값이 `/etc/synk-server-backup/offsite.json`에 있고, 서버를 잃었으면 유호님이 따로 보관하신 것을 쓴다. 자료가 상한 사고라면 `restic snapshots`로 날짜를 보고, 아래의 `latest` 자리에 사고 앞 날의 번호를 쓴다. 실패 메일이 온 날의 것은 고르지 않는다.

```sh
umask 077
# server 저장소: 회사 서버. 묶음 이름은 첫 줄이 알려 준다. 되살리는 도구가 압축된 묶음과 그 지문을 받으므로 다시 묶는다.
restic ls --tag archive latest
restic dump --tag archive latest /synk-server-recovery-<이름>.tar | gzip -1 > recovery.tar.gz
tar -xOf recovery.tar.gz disaster-restore.py > disaster-restore.py
python3 disaster-restore.py prepare recovery.tar.gz --sha256 "$(sha256sum recovery.tar.gz | cut -d' ' -f1)" --destination "$PWD/restored-new"
restic restore latest --tag files --target "$PWD/files-new"
restic restore latest --tag documents --target "$PWD/documents-new"
# supabase 저장소: 데이터베이스와 열쇠 묶음, 파일 저장소
restic dump --tag database latest /supabase.dump > supabase.dump
restic restore latest --tag vault --target "$PWD/vault-new"
restic restore latest --tag storage --target "$PWD/storage-new"
```

묶음을 푼 뒤의 순서는 [회사 서버](../../docs/마케팅/온라인마케팅지도/engagement/company/CLOUD-DATA-MIGRATION.md#restore-run-20261223)와 같다. 묶음 속 파일마다의 지문은 묶음 안의 목록이 지킨다. 영상과 책 파일은 버킷에서 받는 대신 `files-new`의 자료 폴더에서 옮긴다. `documents-new`의 `attachment-` 뒤에 붙은 것은 메신저 DB `files` 표의 `id`다. 데이터베이스 덤프는 잠겨 있지 않다. `vault-new`의 `.enc` 하나만 [Supabase](../../docs/컴퓨터를%20잃어버렸을%20때.md#restore-run-20261223) 2번의 암호 창으로 풀고, 덤프는 3번부터 그대로 쓴다. 파일 저장소의 파일 이름은 `index.json`의 `file`이고, 원래 자리와 이름은 같은 줄의 `bucket_id`와 `name`이다.

**깔기와 끄기:** `offsite.cjs`는 `/opt/synk-server-backup/`에, 공식 지문을 확인한 restic은 그 아래 `bin/restic`에 둔다. 바로 아래에 두면 2MB가 넘는 파일을 거절하는 자기 백업(`self-capture.py`) 때문에 아침 백업이 실패한다. 설정은 root만 읽는 `/etc/synk-server-backup/offsite.json`(`base`, `region`, `id`, `key`, `passwords`의 `server`와 `supabase`)이고, 단위 파일 둘은 `/etc/systemd/system/`에 둔다. `systemctl daemon-reload` 뒤 서비스를 한 번 돌려 보고(첫 회는 20GB쯤을 보낸다) `systemctl enable --now synk-offsite.timer`로 켠다. 끌 때는 `systemctl disable --now synk-offsite.timer`다. 이름에 backup을 넣지 않은 것은 일부러다. `synk-`로 시작하고 그 낱말이 든 서비스가 도는 동안에는 회사 앱 배포가 `BUSY`로 멈춘다. 밖에서 보는 확인은 GitHub 비밀값 `SERVER_OFFSITE_WATCHER`(`id`, `key`, `bucket`)를 넣고 저장소 변수 `SERVER_OFFSITE_ENABLED`를 `1`로 하면 켜진다. 꺼내서 되살린 것까지 확인하면 위의 저녁 사본은 끈다.

## 실패·지연·서버 중단 알림

기존 사용자 이메일 채널 `14855206170551846292` 하나를 사용한다.

| 조건 | 감지 경로 |
|---|---|
| 프로세스 실패, 타이머 비활성, 실행 3시간 초과, 마지막 원격 성공 26시간 초과 | A/B `watch.py` → Cloud Logging → 실패 정책 `18443156031886673239` |
| Radio 실패·26시간 이상 미갱신·원격 영수증 변조/접근 실패 | A의 실제 원격 조회 → 같은 실패 정책 |
| A/B VM 전체 중단, 감시 타이머 중단, 정상 신호 유실 | Cloud Monitoring 부재 정책 `2631536959569911876` |

부재 정책은 `global` 리소스의 기존 `logging.googleapis.com/log_entry_count`를 역할별로 감시한다. 45분 부재 + 10분 집계와 Google 처리 지연이 적용된다. 정책 생성 이후 실제 정상 신호가 한 번 들어와야 감시가 시작되며, 10-18 15:44에 두 역할의 생성 이후 양수 지표를 확인했다. 신규 custom metric·IAM은 없다. [공식 부재 조건](https://docs.cloud.google.com/monitoring/alerts/metric-absence).

고의 실패 시험의 Cloud Logging 접수를 확인했다. 초기 설치 때 마지막 성공이 아직 없어서 발생한 `NO_REMOTE_VERIFIED_SUCCESS` incident 2건은 실제 API에서 확인했으며, 해당 시작 처리 오류는 수정했고 양쪽 서버의 현재 백업과 정상 신호를 다시 확인했다. 15:48 조회에서 기존 이메일 채널 활성, 알림 채널 오류 로그 0건이었다. 실패 정책은 30분 동안 같은 조건이 다시 발생하지 않으면 자동 종료되도록 설정됐다. [공식 사고 API](https://docs.cloud.google.com/monitoring/api/ref_v3/rest/v3/projects.alerts)는 읽기 전용이므로 CLI에서 사고를 강제로 닫지 않았다. 이는 실제 받은편지함 수신·읽음 확인과 다르며, 그 확인은 하지 않았다. VM을 일부러 끄고 45분 기다리는 장애 시험도 하지 않았다. [공식 사고 조회](https://docs.cloud.google.com/monitoring/alerts/incidents-events), [알림 전송 오류 조회](https://docs.cloud.google.com/monitoring/alerts/troubleshoot-missing-notifications).

## 원격 위치와 복원 순서

20TB `SYNK_원본창고/server-independent/` 아래 역할별 폴더:

| 역할 | Drive 폴더 ID |
|---|---|
| company | `10NHLi2hA0NwWsreOx1uURzJe6HEjiZBm` |
| research | `1q_jePqt4oX1S-SASUXMmsrz33-Xc2fIl` |
| radio | `1kqEcXYC42pPeikSXeltPI-kUMX8R4skz` |

1. [컴퓨터를 잃어버렸을 때](../../docs/컴퓨터를%20잃어버렸을%20때.md)를 열고 잠긴 개인키(`~/.synk-backup-key/`, 없으면 unmet23 Drive의 `SYNK_복원/열쇠/`)를 확보한 뒤 해당 역할의 최신 **성공** 영수증에서 필요한 sourceKey·버전·remoteId를 고른다. 실패 회차를 최신 성공으로 바꾸지 않는다.
2. 암호문을 내려받아 영수증의 크기·MD5·SHA256을 확인한 뒤 사용자 암호로 개인키를 열어 복호화한다. 개인키와 평문 자격은 동기화 폴더나 공개 저장소에 넣지 않는다. 암호를 묻고 푸는 도구는 [격리 복원 시험](../restore-drill/README.md)이다.
3. DB는 custom dump와 연결된 Vault 키 캡슐을 함께 준비한다. 회사 DR·Argon·Radio tar는 manifest의 파일 SHA·권한과 원래 계정을 대조한다. 실제로 되살린 순서와 걸린 시간은 [Supabase](../../docs/컴퓨터를%20잃어버렸을%20때.md#restore-run-20261223)와 [회사 서버](../../docs/마케팅/온라인마케팅지도/engagement/company/CLOUD-DATA-MIGRATION.md#restore-run-20261223)에 있다. 회사 서버는 버킷의 묶음을 쓰면 암호 없이 되살리므로, 여기 있는 암호 사본은 버킷까지 잃었을 때 쓴다.
4. `server-backup-runtime/<role>` tar에는 새 백업 소스·설정·기존 자격·공개키·systemd가 암호화돼 있다. 처음 복원할 때 타이머를 비활성으로 두고 원격 계정과 원본 접근을 확인한 뒤 켠다. PG 클라이언트 바이너리는 설치 의존성이므로 tar에 넣지 않고 공식 설치기와 서명·패키지 manifest로 재구성한다.

10-21부터 노트북의 매일 백업 마지막 단계(원본창고 `보존규칙.py`)가 이 폴더를 실행(영수증 `receipt-<runId>.json`) 단위로 줄인다 — 성공한 실행은 최근 30일 하루 한 벌·90일까지 주 한 벌·1년까지 달 한 벌, 실패한 실행은 30일. 남는 실행의 영수증이 가리키는 파일(서버가 다시 쓰는 옛 판 포함)과 어느 영수증도 가리키지 않는 파일(runtime·네이티브 보완)은 지우지 않으므로, 서버의 `prior[identity]` 재사용 대조는 깨지지 않는다. 끝난 주·달의 마지막 실행은 unmet23 `SYNK_금고/서버백업/si-<역할>/`에도 사본이 있다. 지우기는 휴지통이다.

로컬 미디어·Hermes·OneDrive의 새 로컬 편집 내용은 노트북이 꺼져 있는 동안 생성·전송할 수 없다. 5TB의 업무 원본·기존 PC 보존은 유지하지만, 이번 추가 암호문을 5TB에 다시 전량 복제하지 않았다. 원문·기존 백업·운영 방송 설정은 삭제하거나 바꾸지 않았다.

10-18 15:59:45 최종 재조회에서 세 역할의 본 백업·영수증·최종 runtime·네이티브 보완을 포함한 원격 사본 20개를 다시 대조했다. 최종 runtime은 company 93,044B·research 72,565B·radio 52,082B이며, 영구 상태의 `nodes[].runtimeRefresh.ciphertext`로 찾는다. 네이티브 DB 보완은 `nodes[].nativeClient.ciphertext`에 있다.

## 작업실 영상(2026-11 회사 판부터)

회사 백업이 작업실 영상을 압축본 밖 GCS 곁 객체 `company/production/<스냅숏>.media-<sha256>`로 두고, DR 묶음에는 목록만 담는다([영상 곁 객체](../../docs/마케팅/온라인마케팅지도/engagement/company/CLOUD-OPERATIONS.md#media-once-20261101)). 이 장치는 GCS를 읽지 못하므로, 주 노드가 남긴 호스트 전용 영수증 `/srv/synk/backup-archives/<스냅숏>.tar.gz.media.json`(곁 객체마다 generation·md5)을 따른다.

- `company-sources.py`가 고른 DR 묶음 안 데이터 압축본의 `media-manifest.json`을 흘려 읽어 판정한다(GPT 검수 GA1 — 영수증 유무로 미루어 보지 않음). 목록이 없거나(옛 백업) `bytesIncluded`면 할 일이 없다. 목록만이면 같은 스냅숏·같은 `createdAt`·같은 목록 sha256의 영수증이 꼭 있어야 하고, 없으면 `MEDIA_RECEIPT_MISSING`으로 멈춘다 — 영상 없는 사본이 「성공」이 되는 길이 없다.
- `backup.cjs`는 회사 역할의 맨 끝(DB·Storage 다음)에 곁 객체마다 `media-read.py`로 라이브 볼륨의 그 파일을 읽는다. 링크를 따라가지 않고, FIFO에 막히지 않고, uid 1000·링크 하나·같은 장치·크기를 본다. 읽은 바이트의 sha256·md5가 영수증과 같아야 sourceKey `gcs/<버킷>/<곁 객체>`·generation으로 암호화해 올린다. 백업 뒤 라이브에서 지운 영상이면 그 회차가 실패한다(경보) — DB·Storage는 이미 올라간 뒤다.
- 이 사본은 `gcs/` 원본이라 원본창고 `보존규칙.py`가 실행 단위(30일 하루·90일 주·1년 달)로 줄인다.
- 복원: 그 회차 영수증 items에서 sourceKey가 `….media-<sha256>`인 것을 내려받아 복호화해 한 폴더에 두고, `backup-media.py hydrate --snapshot <데이터 스냅숏> --from-dir <그 폴더> --prepared <준비된 회사 볼륨>`(sha256으로 짝지음, 토큰 없음).
- 작업실 영상 클라우드(2026-11-16, [운영 기록](../../docs/마케팅/온라인마케팅지도/engagement/company/CLOUD-OPERATIONS.md#media-cloud-20261116)): 데이터 백업이 미디어 버킷을 가리킨 영상에는 곁 객체가 없다. 노드 영수증의 `referenced`가 그 객체(버킷, 객체, generation)를 적고, `company-sources.py`가 그 내용을 `bucket` 칸이 있는 줄로 넘긴다. 미디어 버킷은 백업 버킷과 같은 프로젝트 번호여야 한다.
- `backup.cjs`는 그 줄을 sourceKey `gcs/<미디어 버킷>/studio-media/<저장 이름>`, 판은 그 generation으로 올린다. 같은 객체는 날마다 같은 키와 판이라 Drive 파일을 다시 쓴다. PC가 그 파일을 휴지통에 넣었거나 비운 뒤 같은 객체가 다시 가리켜지면(옛 DB로 되살린 경우) 실패하지 않고 새로 올린다. 다른 원본은 예전처럼 엄격하게 본다.
- 바이트는 라이브 볼륨에서 읽는다. 서버가 비워 볼륨에 그 파일이 없을 때만 `media-read.py`가 호스트의 메타데이터 토큰으로 미디어 버킷의 그 generation을 흘려 읽는다. 노드 계정에 미디어 버킷 읽기 권한이 있어야 한다(설계 단계 A2에서 준다). 그 밖의 문제(크기, 링크, 소유자)는 예전처럼 거절한다.
- 이 경우의 복원도 위와 같다. sourceKey가 `….media-<sha256>`이거나 `gcs/<미디어 버킷>/studio-media/…`인 items를 한 폴더에 내려받아 `--from-dir`로 채운다(sha256으로 짝지음).
- 설치: `backup.cjs`·`company-sources.py`·새 `media-read.py`를 `synk-company-1`의 `/opt/synk-server-backup/`에 root 0644로 바꿔 넣는다(다른 파일·설정·타이머 그대로, 실행 중이 아닐 때). 11-16부터 `backup.cjs`는 같은 폴더의 `oauth-policy.cjs`를 부른다. 세 서버에는 그 파일이 10-21부터 있다([좁은 열쇠 검사](#narrow-keys)). 자기 백업(`self-capture.py`)이 폴더 전체를 담는다. 영수증이 없으면(회사 판 전) 동작은 지금과 같다.

<a id="persona-vault"></a>금고 제외 표시(2026-11-11, 회사 판 62부터): PULSE 고객 전용 인물 파일은 unmet23 금고에 넣지 않는다(결정 표 11-11 ① · [판 4 설계 11-2](../../docs/마케팅/PULSE_의뢰흐름_20261104/판4_설계_20261110.md#retention-rules-20261111)). 데이터 백업이 목록 방식이면 맨 위에 `media-retention.json`(`noVault` — 인물 문서가 가진 본문의 sha256, 같은 목록 바이트의 sha256 · 시각에 묶임)을 두고, `company-sources.py`가 그 파일을 같은 흐름에서 읽어 `retention:{classified, noVault, bytesIncluded}`를 낸다(이름이 적혔는데 없거나 목록과 어긋나면 `MEDIA_RETENTION_INVALID`). `backup.cjs`는 그 본문 줄과, 인물 바이트를 품은 압축본이면 DR 묶음 줄에 `vault:false`를 달고 `sourceChecks`에 `media-retention`을 남긴다. 받는 쪽은 PC `보존규칙.py`의 `si_no_vault` · `si_plan`(입구 규칙 판 — 이 두 파일보다 먼저, 늦어도 11-16 05:51 KST 매일 백업 전에 깐다) — 표시 줄과 같은 내용의 줄을 금고에 새로 넣지 않고(이미 든 사본은 그 판의 기한으로만 빠진다), 기준 시각 뒤 분류를 못 믿는 회사 실행은 영상 본문 줄을 모두 새로 넣지 않으며 그 사실을 금고 상태에 남긴다. 하루 · 주 · 달 보존과 복원은 그대로다. 설치는 위 「작업실 영상」과 같은 꼴(`backup.cjs` · `company-sources.py` 둘, 회사 판 62 무장 뒤 · 실행 중이 아닐 때). 되돌리기는 옛 두 파일로 바꿔 넣기 — 그러면 PC가 다시 닫힌 쪽 규칙으로 영상 본문을 금고에서 뺀다. 이 두 파일은 2026-11-16 04:07 KST에 `synk-company-1`에 깔았다. 깐 판은 `3f692ec8d`의 두 파일과 sha256이 같다. `backup.cjs`는 같은 날 08:41에 좁은 열쇠 검사를 더한 판으로 다시 바꿨다([좁은 열쇠 검사](#narrow-keys)). 옛 두 파일은 같은 서버의 `/var/backups/synk-server-backup/pre-persona-vault-20261116/`에 있다. 그 뒤 첫 영수증(04:08 실행)부터 `media-retention` 점검이 `classified: true`, `legacyDeleted: 0`으로 붙는다. 조사 · 라디오 노드에는 깔지 않았다(인물 분류는 회사 역할에서만 돈다). 그때 회사 노드의 `watch.py`에는 저장소에 없는 라디오 좁은 열쇠 검사가 있었다. 같은 날 그 판을 저장소에 넣었으니 이제 저장소 판으로 깔아도 검사가 빠지지 않는다([좁은 열쇠 검사](#narrow-keys)).

「제2의 나」 사진(2026-11-04): `me2-intake` · `me2-media` 버킷은 받지 않는다 — 동의 화면이 「원본은 늦어도 하루 안에 지운다 · 내가 지우면 함께 지운다」고 약속하는데 이 사본은 원본 삭제를 따라 지우지 않아서다(최대 1년). 잃으면 학생이 다시 찍는다. 목록 SQL과 코드 두 겹으로 막고 `backup.test.cjs`의 「제외 버킷 0건」이 지킨다. 원본창고의 `talk백업.js`도 같다.

검증: `node --test tools/server-backup/backup.test.cjs`(저녁 사본의 `evening-db.test.py`도 함께 돈다), `node --test tools/server-backup/offsite.test.cjs`, `python -B tools/server-backup/watch.test.py`, `python -B tools/server-backup/media-sources.test.py`. 최초 실증 원문은 `.tmp/backup-remaining-20261018/server/`와 원본창고의 별도 상태 영수증에 있다.
