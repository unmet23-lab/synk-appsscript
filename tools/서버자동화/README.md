# 서버 운영 자동화(자동화 노드 24시간)

PC가 켜져 있어야만 돌던 운영 자동화를 자동화 노드 `synk-auto-1`(`yuhobuilds` 프로젝트 `project-8e081299-8708-4cc1-9aa`, `asia-northeast3-a`,
인스턴스 id `2686786313402650558`, 고정 공인 주소 `34.47.95.47`, Debian 12, **UTC**, VM 서비스 계정 없음)에서 돌린다. 2026-12-04까지는 예비 노드 `synk-company-2`였다.
설치 · 받기는 `tools/자동화서버/노드.mjs`의 `토큰()`(unmet23 clasp OAuth + `x-goog-user-project`) · `currentAddress()`(고정 id `~/.ssh/known_hosts_synk_auto.id` 대조)로 주소를 읽고,
설치는 관리 열쇠 `~/.ssh/synk_auto`, PC 받기는 받기 전용 열쇠 `~/.ssh/synk_ops_pull`(사용자 `synk-ops-pull`)로, 둘 다 `~/.ssh/known_hosts_synk_auto`(별칭 `synk-auto`)로만 붙는다. 주 노드(`synk-company-1`)는 Vertex 토큰 · `~/.ssh/synk_company_20261008` 그대로다.
수집 서버(`tools/수집서버`, `synk-collect-*`)와 경로 · 단위 · 사용자가 완전히 따로다. 여기는 `synk-ops`만 만진다.

## 구조

| 자리 | 쓰임 |
| --- | --- |
| `/opt/synk-ops/app` | 이 폴더(`tools/서버자동화`)의 서버 몫. 판 폴더 `/opt/synk-ops/releases/<sha256 앞 16자>`를 가리키는 고리 |
| `/opt/synk-ops/bin/node` | `/opt/synk-argon-77yuhbs/bin/node` 사본(Node 24) |
| `/etc/synk-ops/` | root:synk-ops-shared 0750. `off` · `off.install`(끔 · 설치 중 표시, root 0644)만 둔다. 서비스 사용자가 이 둘을 읽고, 읽다가 권한 오류가 나면 돌지 않는다(fail-closed) |
| `/etc/synk-ops/secrets/` | root 0700. 자격 `workspace.json` · `telegram.env`(텔레그램 두 키만) · `clarity_z67ez8kfp3.txt` · `google-site-visits.json` · `lab-youtube.json` · `claude-keys.json` · `gcs-media-gc.json`(media-gc 최소권한 서비스 계정, 각 root 0600). systemd `LoadCredential=<이름>:/etc/synk-ops/secrets/<이름>`로만 그 단위에 넘긴다. `synk-argon-ultra` 단위에서는 이 칸이 보이지 않는다 |
| `/srv/synk-ops/repo` | 공개 저장소 얇은 사본(depth 1, sparse: `tools/` · `experiences/path-app/` · `desktop/src/` · `docs/_ops/` · 게시 관련 텍스트만, 미디어 제외). 무늬는 `lib/공통.mjs`의 `SPARSE` 한 곳. synk-ops:synk-ops-shared 2750 — 쓰기와 `git fetch` · `reset`은 `synk-ops` 작업만, `synk-argon-ultra`는 읽기만 한다 |
| `/srv/synk-ops/node_modules` | 묶음에 실어 온 `parse5` · `entities`(계정 통계 · RUTUBE 공개 수집기가 `import('parse5')`). root 0755/0644. 서버에 npm이 없어도 리포의 `tools/*.cjs`가 위로 올라가며 찾는다 |
| `/srv/synk-ops/state` | `runs/<id>.json` · `history.jsonl` · `<id>.lock` · `repo.lock` · `path-expiry-notified.json` · `opensource-collected.json`(수집만 쓴다) · `opensource-uploaded.json`(올리기만 쓴다) · `health.json` |
| `/srv/synk-ops/inbox` | 주 노드가 보낸 `post-perf-snapshot.json`(받기 전용 사용자 `synk-ops-ingest`가 쓴다) |
| `/srv/synk-ops/inbox-pc` | PC가 올려 둔 신청 장부 `신청현황.json` 한 장. synk-ops-pull:synk-ops 2750이라 PC 받기 사용자만 쓰고, contest-alert가 읽어 `contest/`의 장부를 맞춘다 |
| `/srv/synk-ops/data` | `reaction-report/` · `site-visits/` · `post-perf/`(서버만 가진 판정 줄 `extra.jsonl`) · `channel-followers/`(서버만 가진 팔로워 줄 `extra.jsonl`) · `media-gc/` · `opensource/` · `demand-scan/`(14일) · `site-visits-ai/`(AI 재기 장부 · 질문 세트 · 답 원문. 공유 그룹 2770) |
| `/srv/synk-ops/home-metrics` | 계정 통계 루틴의 HOME(`~/.synk/account-metrics/`) |
| `/srv/synk-ops/contest` | 비공개 공모 보관함 미러(신청현황 · 통합목록 · 신청자조건 · 자격판정 · 공모지도 · 멈춤감시 · 그록공모전/) |
| `/srv/synk-ops/contest-share` | 자격 확인이 「안 됨」이라고 본 공고의 제목과 공고 글 구절만 담은 `자격안됨.json`. synk-ops:synk-collect 2750이라 수집 서버가 읽고 그 공고를 공모 화면에서 뺀다. 신청자 조건과 판정 까닭은 싣지 않는다 |
| `/srv/synk-ops/exports` | synk-ops:synk-ops-export 2750(하위 폴더도 2750, 파일 0640). 읽기 그룹 `synk-ops-export`에는 PC `받기.cjs`가 붙는 받기 전용 `synk-ops-pull`만 든다 — 관리 사용자 `synk`와 다른 로컬 사용자(`synk-collect-*` 등)는 읽지 못한다. 쓰는 것은 `synk-ops` 작업뿐이다(`contest/자격판정.json`은 contest-map · contest-alert가, 급한 공고를 알린 기록 `contest/멈춤감시.json`은 contest-alert가, `opensource/<날짜>/`는 opensource 올리기가 베낀다) |

사용자: `synk-ops`(AI 없는 작업 · 워크스페이스 · 텔레그램 · 리포 맞추기 · 내보내기, UMask 0027), `synk-argon-ultra`(기존, agy 로그인. `contest-elig` · 오픈소스 **수집** · `site-visits-ai`만,
리포는 읽기만 하고 `contest/` · `data/opensource/` · `data/site-visits-ai/`에만 쓴다. `/etc/synk-ops/secrets`는 보이지 않음, UMask 0007), `synk-ops-ingest`(주 노드 `10.77.0.2` · 공인 `34.64.75.9`에서 오는 스냅샷 받기만, forced-command `from="10.77.0.2,34.64.75.9"`).
`synk-ops-pull`(PC 받기 전용. 그룹은 `synk-ops-export` 하나, 비밀번호 잠금, 홈 `/var/lib/synk-ops-pull`과 `.ssh`는 root 것이고 `authorized_keys`는
`restrict,command="/usr/bin/python3 -I /opt/synk-ops/app/tools/서버자동화/bin/내보내기읽기.py" <공개키>` 한 줄, `/etc/ssh/sshd_config.d/61-synk-ops-pull.conf`가 포워딩 · 에이전트 · X11 · PTY를 막는다). 이 명령이 쓰는 것은 `inbox-pc/신청현황.json` 한 장뿐이고(2MB까지, 장부 꼴이 아니면 거절) 나머지는 읽기만 한다.
공유 그룹 `synk-ops-shared`는 단위의 `SupplementaryGroups`로만 준다. 내보내기 읽기 그룹 `synk-ops-export`에는 `synk-ops-pull`만 넣고, 관리 사용자 `synk`는 설치 때 그룹에서 뺀다.

## 타이머(자동화 노드는 UTC)

| 단위 | KST | UTC | 사용자 | 자격 | 대신하는 PC 예약 |
| --- | --- | --- | --- | --- | --- |
| synk-ops-account-metrics | 09:20 · 21:20 | 00:20 · 12:20 | synk-ops | workspace.json | SYNK 계정 통계 수집 |
| synk-ops-analytics | 매 3시간 :15 | 00,03,…,21:15 | synk-ops | clarity · google-site-visits | SYNK 반응 리포트 랜딩 받기 |
| synk-ops-post-perf | 매 3시간 :34 | 00,03,…,21:34 | synk-ops | — | SYNK 게시 성과 판정(서버는 올리지 않음 — 아래 「PC 예약 끄기 전 확인」) |
| synk-ops-channel-followers | 10:34 | 01:34 | synk-ops | workspace.json · lab-youtube.json | SYNK 게시 성과 판정 `--팔로워`(서버는 올리지 않음 — 아래 「PC 예약 끄기 전 확인」) |
| synk-ops-media-gc | 멈춤(12-22, 목록.json의 paused) | 없음 | synk-ops | gcs-media-gc.json(필수 · 없으면 단위가 시작하지 않는다) | SYNK 작업실 영상 정리(미리 보기만) |
| synk-ops-path-diff | 03:20 · 15:20 | 18:20 · 06:20 | synk-ops | telegram.env | SYNK PATH 원문 대조 |
| synk-ops-path-expiry | 10:40 | 01:40 | synk-ops | telegram.env | SYNK PATH 유학 자료 확인 |
| synk-ops-contest-alert | 매시 :05 · :35 | 매시 :05 · :35 | synk-ops | telegram.env | SYNK 공모 알림 회차 |
| synk-ops-contest-elig | 06:15 · 12:10 · 17:10 · 22:10 | 21:15 · 03:10 · 08:10 · 13:10 | synk-argon-ultra | — | SYNK 공모 자격 확인 |
| synk-ops-contest-map | 09:30 · 15:30 · 21:00 | 00:30 · 06:30 · 12:00 | synk-ops | — | SYNK 공모 지도 |
| synk-ops-opensource-collect | 07:35(3일 간격) | 22:35 | synk-argon-ultra | — | SYNK 오픈소스 조사 |
| synk-ops-opensource-upload | 08:30 · 09:00 | 23:30 · 00:00 | synk-ops | workspace.json · telegram.env | (조사의 올리기 · 알림 몫) |
| synk-ops-demand-scan | 17:40 | 08:40 | synk-ops | lab-youtube.json | — (PC 18:30은 쓸 수 있는 기획인계를 받아 둔 날만 유튜브 · 틱톡을 건너뛴다) |
| synk-ops-tool-trends | 07:10 | 22:10 | synk-ops | — | — |
| synk-ops-site-visits-ai | 월요일 04:15 | 일요일 19:15 | synk-argon-ultra | google-site-visits · claude-keys | — |
| synk-ops-health | 09:05 | 00:05 | synk-ops | telegram.env | — |
| (주 노드) synk-ops-post-perf-export | 매 3시간 :30 | 00,03,…,21:30 | root | — | — |

단위는 손으로 고치지 않는다. `목록.json`을 고치고 `node tools/서버자동화/단위만들기.mjs --쓰기`로 `systemd/`를 다시 만든다(목록에 없는 `synk-ops-*` 파일은 지운다).
`--검사`는 다르거나 남은 파일이 있으면 끝 코드 1이고 시험이 함께 돌린다. 서버 `install-units`도 이번 묶음에 없는 옛 단위를 끄고 지운다.
모든 단위는 `synk-ops.slice`(MemoryHigh 2G · MemoryMax 3G), `NoNewPrivileges` · `PrivateTmp` · `ProtectSystem=strict`, 필요한 `ReadWritePaths`만, `off` · `off.install` 조건을 쓴다.

health는 마지막 성공이 기한(매일 작업 36시간 · 3시간 작업 12시간 · 30분 작업 3시간 · 오픈소스 96시간)을 넘었거나 2번 잇달아 실패했을 때만
텔레그램 무음 한 통을 보낸다. 한 번도 돌지 않은 단위는 처음 본 뒤 24시간(또는 그 기한)까지 기다린다.

## 설치 · 운영(PC에서)

```
node tools/서버자동화/설치.mjs --묶음목록            # 올릴 파일만 본다
node tools/서버자동화/설치.mjs --실행                # 멈춤(도는 작업이 끝나기를 최대 600초 기다림) → 준비 → 코드 · parse5 → 단위 → 얇은 리포(PC 커밋 대조) → 다시 켬
node tools/서버자동화/설치.mjs --자격올리기          # PC 자격 · 보관함을 SSH 표준 입력으로(디스크 임시 파일 없음, gcs-media-gc.json 필수 — 없으면 GCS_SA_MISSING으로 멈추고, 서버 --켜기도 그 파일 없이는 media-gc 타이머를 켜지 않는다. 일부만 올릴 때는 --부분허용)
node tools/서버자동화/설치.mjs --받기열쇠            # PC 받기 전용 열쇠 ~/.ssh/synk_ops_pull(없으면 만듦)을 synk-ops-pull에 심는다(--실행도 함께 한다)
node tools/서버자동화/설치.mjs --주노드설치          # 자동화 노드 check-ingest 통과 뒤에만 주 노드 스냅샷 내보내기 + 두 노드 키 고정(설치 전 전송 설정 · 타이머 상태를 스냅샷해 두고, 설치 · ingest 키 · 시험 전송 중 하나라도 실패하면 그대로 되살린다. 모두 성공해야 스냅샷을 치운다)
node tools/서버자동화/설치.mjs --켜기                # 타이머 켜기(자격이 없으면 경고)
node tools/서버자동화/설치.mjs --지금실행 health     # synk-ops-health.service를 지금 돌리고 기록 20줄(시한은 그 단위 timeoutMin + 3분)
node tools/서버자동화/설치.mjs --확인                # 사용자 · 폴더 · 자격 있음/없음 · 타이머 · 최근 실행
node tools/서버자동화/설치.mjs --ytdlp갱신           # 수요 스캔이 쓰는 서버 yt-dlp를 최신 판으로 올린다
node tools/서버자동화/설치.mjs --끄기                # /etc/synk-ops/off + 타이머 끔
```

`--실행`은 PC의 `HEAD` 커밋(전체 SHA)을 서버에 넘기고, 서버 리포의 `origin/master`가 그 커밋을 품지 않으면 `REPO_BEHIND_LOCAL`로 멈춘다(off.install이 남아 아무것도 돌지 않는다).
`off`나 `off.install`이 남으면 서버의 상태 점검도 함께 멈춘다. 그때는 PC의 `tools/결과감시.json`이 공모를 알린 기록이 한나절 넘게 묵은 것을 보고 아침 글에 말한다.
먼저 push한 뒤 다시 `--실행`한다. 일부러 원격보다 앞선 코드를 올릴 때만 `--원격무시`를 붙인다(경고 뒤 잇는다). 묶음에는 PC 작업본(없으면 공용 작업본)의
`node_modules/parse5` · `entities`의 `package.json` · `LICENSE` · `dist/**/*.js`가 sha256과 함께 실리고, 서버가 `/srv/synk-ops/node_modules`에 두고 같은 Node로 불러 본다.

`--자격올리기`가 옮기는 것: 자격 보관소 `SYNK/SNS/workspace-automation` → `workspace.json`, `%LOCALAPPDATA%\synk\telegram.env`(없으면 `hermes\.env` — 어느 쪽이든 `TELEGRAM_BOT_TOKEN` · `TELEGRAM_ALLOWED_USERS` 두 키만 뽑아 보낸다),
`~/SYNK_보안/clarity_z67ez8kfp3.txt`, `~/SYNK_보안/구글_사이트방문_읽기.json` → `google-site-visits.json`,
`~/SYNK_보안/gcs_media_gc_standby.json` → `gcs-media-gc.json`(**필수**. `type: service_account` · `client_email`과, RSA 키로 파싱해 실제 서명까지 되는 `private_key`를 PC와 서버가 둘 다 검사하고, 필요한 칸만 보낸다. media-gc 단위에만 보인다.
자동화 노드에는 VM 서비스 계정이 없고 systemd `LoadCredential=gcs-media-gc.json:/etc/synk-ops/secrets/gcs-media-gc.json`은 파일이 없으면 단위를 `243/CREDENTIALS`로 멈추므로, 이 파일을 꼭 올린다), `~/.synk/account-metrics/config.json`,
지원사업 폴더(`SYNK_GRANTS_DIR`이 있으면 그 폴더, 없으면 `~/Documents/SYNK-보관함/지원사업/` — `받기.cjs`와 같다)의 신청현황 · 신청자조건 · 자격판정 · 공모지도 · 멈춤감시 · **통합목록**(공모 지도 · 자격 확인이 읽는다)과 60일 안의 그록 보고서,
`오픈소스조사/본것.json`, 자격 보관소 `SYNK/SNS/lab-youtube` → `lab-youtube.json`, `클로드_키목록.json`의 「키」 배열(결제 수단 없는 조직만, 한도키는 뺌) → `claude-keys.json` 한 파일(묶음 안 키 이름은 영문 · 숫자 · `._-`만, 점 시작과 `..`은 거절, 한글 이름은 `key-<해시>.txt`로 바꿔 담는다),
AI 질문 세트 `질문세트_v1.json`, `.tmp/사이트방문/AI재기.jsonl`. 서버가 주인인 것(자격판정 · 멈춤감시 · 그록 보고서 · 본것 · AI재기 장부)은 서버에 없을 때만 넣는다.

유튜브 · 틱톡이 바뀌어 demand-scan이 실패하면 `설치.mjs --ytdlp갱신`으로 yt-dlp를 올리고 `--지금실행 demand-scan`으로 확인한다(서버에서는 `SYNK_OPS_UPGRADE_YTDLP=1`. 새 판은 `venv-releases/`에 깔아 확인한 뒤 심볼릭 링크만 원자 교체하고, 실패하면 쓰던 판을 그대로 둔다).

전제: 자동화 노드에 `synk-argon-ultra`와 `/opt/synk-argon-77yuhbs/bin/{node,agy}`가 있고, `git`이 깔려 있으며, `gcs-media-gc.json` 서비스 계정에 작업실 영상 버킷 읽기 권한이 있다
(`bin/gcs토큰.mjs`가 Node 내장 `crypto.sign` RS256 JWT로 `devstorage.read_write` 토큰을 받으며, 실제 버킷 IAM은 `objectViewer` · `objectCreator`로 제한해 `gc/runs/*.json` 영수증 생성만 허용하고 삭제 · 덮어쓰기는 차단한다. 자격 파일이 없으면 메타데이터로 넘어가지 않고 `SA_FILE_MISSING`으로 멈춘다).
주 노드(`34.64.75.9`) → 자동화 노드(`34.47.95.47`) 22번이 열려 있어야 한다(다른 VPC라 공인 주소로 보낸다. 주 노드 `known_hosts`는 `34.47.95.47 <고정 키>` 한 줄). 작업실 영상 정리의 상태(처음 본 후보)는 리포 사본의 `.tmp/company-media-cloud-gc/`(git 밖)에 남는다.

## PC 받기

```
node tools/서버자동화/받기.cjs --미리보기
powershell -File tools/서버자동화/받기예약.ps1 -Apply     # 「SYNK 서버 자동화 받기」 1시간마다(-Remove로 지움)
```

받는 순서는 요약 · 자격판정 · 공모지도 · 게시 성과 · 반응 리포트가 먼저이고, 그다음 `path/` · `opensource/`를 최근 날짜부터다. 이미 같은 크기로 받은
보관 파일은 다시 받지 않는다. 한 회차 24MB를 넘거나 8MB가 넘는 파일은 누락으로 요약에 적고 끝 코드 1로 끝난다(다음 회차가 이어 받는다).

`site-visits` · `sns-health` 요약은 서버 `만든때`가 더 새로울 때만, `reaction-report/*.jsonl`은 `.tmp/반응리포트/_clarity/`에 겹치지 않게 합치고,
`path/<날짜>/원문대조_*`는 없을 때만 둔다(임시 파일을 링크로 걸어, 그새 PC가 만든 파일도 덮지 않는다). `opensource/<날짜>/`는 없으면 두고, 같은 날 재수집으로 본문이 바뀌었으면 최신 보고로 바꾼다. PC의 `자격판정.json`이 깨져 있으면 `LOCAL_JSON_CORRUPT`로 그 파일만 바꾸지 않는다. `contest/자격판정.json`은 PC의 `by: "수동"`을 늘 지키고 그 밖은 `checkedAt`이 새것을,
`contest/공모지도.html`은 서버 파일이 더 새로울 때만 바꾼다. 자격판정은 `contest-eligibility.cjs`와 같은 `<지원사업>/자격판정.lock`을 잡고 그 안에서 PC 파일을 다시 읽어 합친다
(자격 확인이 돌고 있으면 다음 회차로 미룬다). 서버 읽기는 `exports` 뿌리부터 폴더 조각마다 `O_NOFOLLOW`로 한 단계씩 내려가 심볼릭 링크로 빠져나가지 않는다.

공모의 급한 공고는 contest-alert가 아침 9시 뒤 첫 회차에 소리 없는 한 통으로 알리고, 그 뒤에는 다음 날 낮 12시 전에 닫히는 새 공고가 있을 때만 하루 한 통을 더 보낸다. 급한 공고는 서버만 알린다. 서버가 멈춰도 PC가 이어받지 않는다(이어받으면 PC와 서버가 번갈아 깨어날 때 같은 통이 겹친다). 접수 마감(24시간, 6시간, 2시간 전)은 놓치면 안 되므로 서버가 먼저 알리고 PC가 받친다. PC는 알린 기록 `contest/멈춤감시.json`을 보관함 `지원사업/멈춤감시_서버.json`으로 받아, 이 기록이 세 시간 넘게 묵었거나 서버가 신청 장부를 받지 못했거나(기록의 `ledger`가 비어 있다) 서버가 모르는 공모일 때만 `tools/공모멈춤감시.js`로 대신 알린다. 알린 단계에는 그때의 마감을 함께 적어, 주최가 마감을 늘리면 새 마감의 24시간, 6시간, 2시간 전에 다시 알린다.
신청 장부 `지원사업/신청현황.json`은 PC 것이 원본이다. 받기는 회차마다 두 장부의 지문을 견줘 달라졌을 때만 서버의 `inbox-pc/`에 올려 두고, 다음 contest-alert 회차가 서버 장부를 거기에 맞춘다. PC에만 있는 것도 함께 올라간다. 접수 준비를 마쳤다는 기록과 PC가 대신 알린 단계는 서버가 다시 알리지 않게 하고, 사람이 `공모자격.js --제외`로 뺀 공고는 서버가 `contest/자격판정_수동.json`에 두어 알림과 지도, 수집 화면이 모두 그 판정을 따른다. 사람이 넣은 판정도 PC 것이 원본이라, PC에서 지우면 서버에서도 사라지고 서버에 남은 옛 줄이 PC로 되돌아오지 않는다. 2026년 12월 16일부터 25일까지 서버 장부가 멈춰 있어 이미 낸 공모까지 급하다고 알린 일이 있었다.

`demand-scan/<날짜>/`는 `.tmp/수요스캔/<날짜>/`에 없으면 두고, 스캔 묶음은 그날 받을 파일이 모두 온전히 왔을 때 서버 파일이 PC보다 새로운 것만 바꾼다(하나라도 빠지면 그날 묶음을 미룬다). 뜨는원본과 도구인기는 본문이 다르면 서버 것으로 바꾼다. 서버는 1단계 스캔 결과를 먼저, 뜨는 원본을 나중에 내보낸다. 19:30 회차가 기획인계를 쓰려면 원자료와 댓글도 있어야 해서 함께 보낸다(`원자료__x.json` · `댓글__브랜드__x.json`을 받을 때 원래 폴더로 되돌린다).
`site-visits-ai/<날짜>/<서비스>__<질문>.txt`는 보관함 `AI검색_기준선/정기/<날짜>/<서비스>/`에 없을 때만 둔다. AI 재기는 자기 칸(`data/site-visits-ai`)에만 쓰고, 다음 `analytics` 회차가 장부를 합치고 원문을 내보낸다.

## 게시 성과 판정(PC 예약 「SYNK 게시 성과 판정」의 판정 몫)

서버 `post-perf`는 주 노드 스냅샷으로 판정하고 `--안올림`이라 origin에 올리지 않는다. 대신 아직 origin에 들지 않은 서버 판정 줄 전부(`extra.jsonl` 전체)를 매 회차 `exports/post-perf/delta.jsonl`로 다시 쓰고(PC가 여러 회차 꺼져 있어도 빠짐없이 받는다. 4MB가 넘으면 `delta-001.jsonl` · `delta-002.jsonl` …로 나눠 PC 받기의 8MB 상한에 걸리지 않게 하고, 남는 옛 조각은 치운다), 판정이 성공한 회차의 요약을
`exports/post-perf/게시성과.md`로 내보낸다. 서버만 가진 줄은 `data/post-perf/extra.jsonl`에 남겨 다음 회차 장부에 시각 순서로 끼워 넣고, 리포를
`origin/master`에 막 맞춘(fetch · reset 성공) 회차에서 원격 장부에 이미 든 줄만 걷는다(맞추기가 실패하면 그대로 둔다).

PC `받기.cjs`가 `delta.jsonl`(또는 `delta-NNN.jsonl` 조각을 이름 순서대로)을 받으면 `게시성과.js`와 같은 잠금(`<공용 작업본>/output/게시성과/잠금`)을 잡고 `docs/_ops/게시성과.jsonl`에 시각 순서로 합친 뒤,
새 줄이 있으면 `node tools/게시성과.js --요약 --실행 --저장소 <공용 작업본>`으로 `docs/마케팅/게시성과.md`(07시 제작 · 월요일 스캔 · 금요일 판정이 읽는다)를 다시 만들고
그 두 경로만 `장부올리기`로 origin에 올린다. 전환 순서(팔로워 쪽과 함께 끈다)는 아래 「PC 예약 끄기 전 확인」에 하나로 적는다.

## 채널 팔로워 재기(PC 예약 「SYNK 게시 성과 판정」의 `--팔로워` 몫)

서버 `channel-followers`는 매일 10:34에 `post-perf`와 같은 틀로 돈다: 리포 잠금을 쥐고 맞춘 뒤 `data/channel-followers/extra.jsonl`(아직 origin에 없는 서버 팔로워 줄)을
리포 `docs/_ops/채널성과.jsonl`에 시각순으로 끼우고(맞추기가 깨끗할 때만 원격에 든 줄을 걷는다) `tools/채널성과.js --재기 --안올림 --저장소 <repo>`로 잰다.
YouTube는 `lab-youtube.json`(`SYNK_YOUTUBE_CREDENTIAL_FILE`), 회사 서버 값은 `workspace.json`(`SYNK_WORKSPACE_CREDENTIAL_FILE`)으로 읽는다. 새 줄만 extra에 더하고 extra 전체를
`exports/channel-followers/delta.jsonl`(4MB 넘으면 `delta-NNN.jsonl`)로, 재기가 성공한 회차만 `채널성과.md`를 내보내며, `계정건강.js --요약쓰기`로 `sns-health/summary.json`을 다시 쓴다.

PC `받기.cjs`는 `채널성과.js`와 같은 잠금(`<공용 작업본>/output/채널성과/잠금`)을 잡은 안에서 공용 작업본 `docs/_ops/채널성과.jsonl`을 다시 읽어 delta를 겹치지 않게 시각순으로 합친다
(회사 서버 값은 같은 계정 · 같은 잰 날 줄이 이미 있으면 `at`이 달라도 더하지 않는다). 잠금을 푼 뒤 새 줄이 있으면 `node tools/채널성과.js --요약 --안올림 --저장소 <공용 작업본>`으로
`docs/마케팅/채널성과.md`를 다시 만들고 두 경로만 `장부올리기`로 올린다. 장부를 바꾸기 직전에 `.tmp/서버자동화/channel-followers-pending.json`을 적어 요약이나 올리기가 실패해도 다음 회차가 잇는다.
서버 요약 참고본은 `.tmp/서버자동화/채널성과_서버.md`다. `post-perf`와 `channel-followers`는 계정 건강 요약을 쓰기 전에 두 작업의 미반영 delta를 모두 리포 장부에 끼워, 서로의 최신 측정 시각을 되돌리지 않는다.

## PC 예약 끄기 전 확인(「SYNK 게시 성과 판정」 한 예약이 판정과 `--팔로워`를 함께 한다)

PC 예약 하나가 게시 판정과 채널 팔로워를 함께 하므로, **두 쪽이 모두** 서버 → PC 받기 → `origin/master`까지 반영된 것을 확인한 뒤에만 끈다.

0. 옛 노드(`synk-company-2`)에서 옮겨 오는 경우, 새 노드를 켜기 **전에** 옛 노드의 `synk-ops-*.timer`를 끄고(`/etc/synk-ops/off`), 옛 노드에 남은 `/srv/synk-ops/data/post-perf/extra.jsonl` · `/srv/synk-ops/data/channel-followers/extra.jsonl`(그리고 아직 받지 않은 `/srv/synk-ops/exports/`)을 PC 받기 한 회차로 받아 `origin/master`까지 올리거나, 같은 경로로 새 노드 `synk-auto-1`의 `/srv/synk-ops/{data,exports}`에 옮긴다. 이 줄들은 아직 origin에 없는 서버 판정·팔로워 값이라, 옮기지 않고 새 노드를 켜면 그대로 잃는다. 옮김(또는 올림)이 확인된 뒤에만 1로 넘어간다.
1. 주 노드 내보내기(`--주노드설치`)와 서버 `synk-ops-post-perf` · `synk-ops-channel-followers` 타이머를 켜고, PC 「SYNK 서버 자동화 받기」 예약(`받기예약.ps1 -Apply`)을 건다.
2. 받기 한 회차(채널은 10:34 KST 다음 회차) 뒤 아래를 **모두** 본다. 로컬 파일만 바뀌고 push가 거절됐을 수 있으므로 origin까지 확인한다(커밋 시각만 보면 되돌림 커밋도 통과한다).
   - 게시 판정: `git fetch origin master && git show origin/master:docs/_ops/게시성과.jsonl | tail -n 5`에 받기 회차가 합친 서버 판정 줄이 있고, 요약 `docs/마케팅/게시성과.md`가 다시 만들어졌으며, `.tmp/서버자동화/post-perf-pending.json`이 없다.
   - 팔로워: `git show origin/master:docs/_ops/채널성과.jsonl | tail -n 5`에 서버 팔로워 줄이 있고, 요약 `docs/마케팅/채널성과.md`가 다시 만들어졌으며, `.tmp/서버자동화/channel-followers-pending.json`이 없다.
3. 2의 두 묶음(게시 판정 · 팔로워 각각 로컬 장부 · 요약 갱신, origin/master 반영, 남은 표시 없음)이 모두 확인되면 PC 「SYNK 게시 성과 판정」 예약을 끈다. 한쪽만 확인됐으면 끄지 않는다.
   두 쪽을 같이 켜 두어도 같은 줄은 한 번만 들어가지만, 판정이 두 번 돌아 차이가 헷갈리므로 끈다.
   서버나 받기가 멈추면(health 알림) PC 예약을 다시 켜면 된다 — 같은 장부와 잠금을 쓰므로 그대로 이어진다.

시험: `node --test tests/서버자동화.test.js`

## 서버 결과를 이 PC로 받기

**주기**

- 1시간(12-04 신설, 같은 날 30분에서 늘림 · 12-13부터 `--한도 2700`, 예약 한도 50분)

**하는 일**

- 자동화 노드(`synk-auto-1`, 옛 예비 노드, `/srv/synk-ops/exports/`)의 24시간 운영 자동화 결과를 받기 전용 열쇠(`synk-ops-pull`, `~/.ssh/synk_ops_pull`, 강제 명령 `bin/내보내기읽기.py`)의 읽기 전용 SSH로 PC에 동기화(방문·건강 요약, Clarity, PATH 대조, 자격판정·공모지도, 오픈소스 보고, `게시성과.jsonl` · `채널성과.jsonl` 시각순 병합·올림, `demand-scan` 날짜 원자 동기화, `tool-trends`, `site-visits-ai`).
- 12-12부터 장부(`게시성과.jsonl`)를 먼저 따로 올리고, 생성물(게시 성과 요약, `PULSE_실사학습.json`)은 합치지 않고 바탕을 origin 판으로 맞춘 뒤(`git-publish-core.cjs`의 `생성물바탕맞추기`, 사람이 고친 판으로 보이면 지킴) 다시 만들어 올린다.
- 판정 잠금(`output/게시성과/잠금`)은 OS가 쥐고 OS가 푼다(12-13, `tools/lib/게시성과잠금.js` — Windows 공유 모드 0 열기 · 리눅스 flock).
- 쥔 실행이 죽으면 저절로 풀리고, 받기는 쥔 잠금의 손잡이를 자식 `게시성과.js`에 넘겨 이어 쓰게 한다.
- 잠금 때문에 건너뛴 요약은 `게시성과.js` 종료 75로 받기 실패가 된다.
- 장부와 요약을 따로 올리면서 올릴 때마다 관련 시험이 돌아, 12-13 04:23 회차가 9분 한도에 끊긴 뒤로 한도를 45분으로 늘렸다.
- [게시 성과](../../docs/_ops/게시성과_자동분할.md)는 본체와 조각을 각각 4MiB 이내로 나눠 저장한다.
- 늦은 측정은 원래 순서에 끼우고 장부와 조각을 함께 올린 뒤 요약을 갱신한다.

## 도는 자리와 오가는 길

- 12-04에 예비 노드 `synk-company-2`에서 `yuhobuilds` 프로젝트의 `synk-auto-1`(`project-8e081299-8708-4cc1-9aa`, 고정 공인 주소 `34.47.95.47`, VM 서비스 계정 없음, `tools/서버자동화/`)로 옮기는 코드가 준비됐다.
- 설치·주소 조회는 `tools/자동화서버/노드.mjs`(clasp 토큰)와 `~/.ssh/synk_auto`로 하고, PC 꺼짐과 무관하게 16개 타이머를 24시간 돌린다(12-22부터 `media-gc`는 멈춤)(`tools/수집서버/`와 계정·경로·단위 완전 분리).
- `media-gc`는 최소권한 서비스 계정 `gcs-media-gc.json`(PC `~/SYNK_보안/gcs_media_gc_standby.json`, `--자격올리기`)으로 버킷을 읽는다.
- 주 노드 `synk-company-1`의 `synk-ops-post-perf-export.timer`(3시간)가 `company.sqlite` 읽기 전용 스냅샷을 공인 주소로(`34.64.75.9 → 34.47.95.47`, forced-command `from="10.77.0.2,34.64.75.9"`) 단방향 전송하고, PC `SYNK 서버 자동화 받기`(1시간)가 `/srv/synk-ops/exports/`를 읽기 전용으로 동기화한다.
- 비상 정지: `node tools/서버자동화/설치.mjs --끄기`(또는 자동화 노드 `synk-auto-1`의 `/etc/synk-ops/off`).
- 상태 확인: `node tools/서버자동화/설치.mjs --확인`.
- [README]()
