# 자동화 서버 synk-auto-1

PC가 꺼져 있어도 24시간 도는 자동화 서버다. 설계와 까닭은 [자동화서버 24시간 설계](../../docs/자동화서버_24시간_설계.md)에 있다.
구글 클라우드 `yuhobuilds` 프로젝트(`project-8e081299-8708-4cc1-9aa`, 결제 `010D9D-044499-AC5283`)의 서울(`asia-northeast3-a`) `e2-highmem-2`(2 vCPU, 16GB 메모리와 4GB 스왑, 디스크 80GB)이고, 90일 환영 크레딧(₩403,070)과 월 $100 개발자 크레딧으로 무료 운영한다(2027-03-05 전 `e2-standard-2` 월 약 $75로 낮춰 월 $100 안 유지).

## 비상 정지

```
node tools/자동화서버/설치.mjs --끄기      # 모든 일을 바로 멈춘다. 다시 켤 때: --켜기
node tools/자동화서버/노드.mjs --끄기      # 서버 자체를 끈다
```

PC 쪽 받기까지 멈추려면 `powershell -File tools/자동화서버/받기예약.ps1 -Remove`.

## 무엇이 도나

시각은 모두 한국 시각이다. 단위 이름 앞에는 `synk-auto-`가 붙는다.

| 단위 | 언제 | 사용자 | 하는 일 | 결과가 가는 곳 |
| --- | --- | --- | --- | --- |
| `tip-sync` | 30분마다 | synk-auto | 팁 장부 동기, 새 링크 받기(로컬 받아쓰기) | 워크스페이스. 새 팁이 오면 `tip-judge`를 바로 깨운다 |
| `tip-judge` | 08:20, 20:20 및 새 팁 접수 즉시 | synk-auto-agent | 새 팁 판단, 참고 카드 쓰기 | 카드는 PC가 자동으로 올림, 팁 시트, 텔레그램 |
| `design-ref` | 매일 06:30에 깨어 3일마다 실행 | synk-auto | 디자인 사이트 모으기와 첫 화면 찍기 | 워크스페이스, PC 보관함 |
| `rsi-health` | 매일 03:40 | synk-auto-agent | 시스템 건강 재기. 수 · 일요일은 문서 정리 | 워크스페이스, 문서 정리는 검토 대기 |
| `seoul-day` | 멈춤(12-25, 옛 매일 10:30) | synk-auto-agent | 서울 하루 자료가 9일 안에 만료되면 다시 확인. 무료 크레딧 키가 바닥나 12-21부터 확인하지 못해 PC 예약 「SYNK 서울 하루 자료 재확인」(`tools/크레딧작업/서울하루재확인.js`)으로 되돌렸다 | 검토 대기 |
| `origin-plan` | 멈춤(옛 매일 05:20) | synk-auto-agent | 오리진 기획 | PC가 자동으로 올림 |
| `origin-chief` | 멈춤(옛 매일 21:10) | synk-auto-agent | 오리진 총괄(작업 장부) | PC가 자동으로 올림 |
| `origin-build` | 멈춤(옛 02:40, 10:40, 18:40) | synk-auto-agent | 판의 장 하나 구현과 시험 | 검토 대기 |
| `path-refresh` | 멈춤(옛 04:30, 16:30) | synk-auto-agent | PATH 공식 자료 대조 | 검토 대기 |
| `mail-sweep` | 매일 18:30 | synk-auto-mail | 메일 요약(읽기 전용). 중요 메일(공모전 수상·심사 결과, 기관·손님 답장 필요, 긴급 경고)이 있을 때만 무음 텔레그램 1통(단순 결제·광고 제외, 같은 묶음은 한 번만, 보내지 못하면 `state/mail/pending-alerts.json`에 남겨 다음 회차가 다시 보냄). `founder@synk.im`은 제목·본문을 읽지 않으므로 보낸 주소만 보고 자동 발신자·플랫폼을 뺀 기관·손님 메일 건수만 알림에 넣는다. 한 통에 다 못 실은 묶음은 남겨 다음 회차에 이어 보내고, 세 번 실패한 묶음은 안전한 한 줄로 낮추며 다섯 번이면 뺀다. 전송 성공 직후 기록 전에 끊기면 같은 묶음이 한 번 더 갈 수 있는 최소 1회 전달 방식이다. 자동 발신자 분류(`noreply@` 등)는 제목·본문을 읽지 않는 `founder@synk.im`에만 쓰고, 일반 계정은 제목과 앞글로 중요 여부를 판단한다. 요약·초안 호출은 `max_tokens: 8000` · `output_config.effort: medium`으로 보내고(`stop_reason: max_tokens`는 `SUMMARY_TRUNCATED`), 요약이 JSON이 아니거나 잘리면 커서를 올리지 않고 회차 요약 마감(시작 + 19분) 안에서 절반으로 줄여 다시 묻되(`SUMMARY_INVALID` 1회 · `SUMMARY_TRUNCATED` 최대 2회), 같은 묶음이 두 번 연속 실패하면 커서를 올리고 메일함을 직접 보라고 알린다. 사람이 직접 답장해야 하는 메일(공모전 심사·서류 보완, 기관·파트너·손님·강연·협업·의뢰)은 많아야 3통만 본문을 더 읽어(권한은 그대로 읽기 전용) 답장 초안을 쓰고, 요약 파일의 `### 답장 초안`과 `[답장 초안]` 무음 텔레그램으로 보낸다. 초안은 금액·일정·계약·연락처·계좌를 지어내지 않고 `[확인 필요]`로 비워 두며, 보내기 전에 인증번호·링크·전화번호를 다시 가린다. 초안을 못 쓰면 요약·중요 알림·커서는 그대로 두고 요약 파일에 안내 한 줄만 남긴다. 요약 저장·중요 알림·커서 확정은 초안 단계보다 먼저 끝내 두어 초안 단계가 길어지거나 중간에 죽어도 사라지지 않고, 초안 단계는 남은 시간 안에서만 본문을 읽고 모델을 부르며(15초 미만이면 건너뛰고, 키를 바꿔 다시 불러도 전체 마감을 넘지 않음), 답장 대상은 `Reply-To`가 있으면 그 주소를 쓰며, 본문 대신 미리보기로 쓴 초안은 확인 필요 맨 앞에 그 사실을 적는다. 첨부와 전달된 메일(.eml) 안은 읽지 않는다. 초안은 건마다 따로 대기열에 넣어 한 회차에 많아야 두 통으로 잘림 없이 보내고, 남으면 다음 회차에 잇는다. 대기열에 넣기 전 초안은 `state/mail/last-draft-batch.json`에 먼저 적어 대기열 쓰기가 실패해도 다음 회차가 되살린다. 못 보낸 초안은 `state/mail/pending-drafts.json`(7일·20회차분(최대 60건), 한 통 3000자)에서 중요 알림과 같은 규칙으로 다시 보낸다. `founder@synk.im`은 본문도 초안도 만들지 않는다 | PC `%LOCALAPPDATA%\synk\mail-sweep\` |
| `sns-comment-auto` | 5분마다(:00~:55, 12-08) | synk-auto | 전 채널 SNS 댓글 자동 소통(`tools/sns댓글소통/실행.js`, 12-07). 기본은 섀도 `--초안만`(답글은 워크스페이스 초안에만), 실제 게시 스위치는 root만 쓸 수 있는 `/etc/synk-auto/sns-comment-mode`=`run` 또는 환경변수 `SYNK_SNS_COMMENT_MODE=run`(상태 폴더의 옛 `mode` 파일은 더 이상 읽지 않는다 — 다른 서비스 사용자가 공개 답글을 켜지 못하게)일 때만 `--실행`(UTC 72시간 이내 댓글만). 무료 크레딧 키 순수 API만 쓰고, 킬 스위치는 `SYNK_SNS_COMMENT_AUTO=off`(명백한 스팸 · 광고 자동 삭제만 끄려면 `SYNK_SNS_SPAM_DELETE=off`). 수동 실행은 `설치.mjs --지금실행 sns-comment-auto`(단위 파일 `synk-auto-sns-comment`) | 워크스페이스 수신함. 사람 판단이 필요한 댓글만 텔레그램(일반은 무음 하루 5통 · 초과분은 `card_suppressed`로 수신함에만, 긴급은 소리 · 상한 우회) |
| `ledger-drain` | 매시 :50 (12-12) | synk-auto | `data/ledger-spool`과 서비스 홈, 팁 판단용 `data/ledger-spool-agent`의 미전송 기록을 root 소유 앱 묶음의 `tools/원장드레인.mjs`로만 DB에 비운다(공용 리포는 맞추지도 실행하지도 쓰지도 않는다). 스풀이 비었거나 자격(`SYNK_SUPABASE_URL` + `SYNK_SUPABASE_SERVICE_ROLE_KEY` 또는 LoadCredential `tier4-drain.json`)이나 드레인 도구가 없으면 조용히 건너뛴다. 끄기 `SYNK_TIER4_TRACE_V1=off` | 없음 |
| `sovereign-refresh` | 매일 00:25, 06:25, 12:25, 18:25 | synk-auto-sovereign | 원장 최대 500건을 스크럽한 뒤 리허설과 졸업 판정을 거쳐 승격이 없는 회차도 발행한다. 자격이 없거나 통신이 일시 중단되면 기존 정책의 해시와 8일 재학습 상한을 확인한다. 자격이 잘못됐거나 원장이 요청을 거절하면 확인 시각을 유지한 채 만료 모델만 빼고 실패 사유와 처리 건수를 남긴다. | `sovereign/고유엔진_매니페스트.json`, `sovereign/고유엔진_정책팩.json` |
| `nightly-qa` | 매일 01:20 | synk-auto | `tools/손님걷기.mjs --전부`로 손님 화면을 걷고, 그와 별도로 임시 파일 한 개를 WAL로 반입하고 즉시 정리한다. 최근 21일의 UTC 날짜별 실행 횟수와 가동 시간을 내보낸다. | `exports/qa/`, `exports/telemetry/synk-auto-1-wal.json` |
| `health` | 매일 09:10 | synk-auto | 각 작업과 디스크, 스왑, Claude 키 점검 | 문제 있을 때만 텔레그램 한 통 |

할 일이 없거나, 오늘 이미 했거나, 같은 일의 패치가 아직 PC로 오지 않았으면 Claude를 부르지 않는다. 그래서 비용이 들지 않는다.
Claude는 결제 수단이 없는 조직의 무료 크레딧 키로만 돈다. 카드가 붙은 조직의 키(「한도키」)는 서버로 보내지 않고, 섞여 있으면 거절한다.

## 설치하고 켜기

1. **서버를 켜기(`--켜기`) 전에 PC의 옛 예약을 먼저 끈다.** 같은 장부를 두 곳이 쓰면 서로 덮어쓴다. 끌 것: `SYNK tip ledger sync`, `SYNK 팁 적용안`, `SYNK 자기 개선`. 실행 중인 것이 없는지도 본다. `SYNK 서울 하루 자료 재확인`은 서버의 `seoul-day`가 멈춰 있는 동안 PC에서 돌므로 끄지 않는다. 서버에서 다시 돌리기로 했을 때만 먼저 끈다.
2. 코드를 커밋하고 push한 뒤 올린다. 커밋하지 않은 파일이 있으면 멈춘다.
   ```
   node tools/자동화서버/노드.mjs                     # 서버 상태(없으면 --세우기)
   node tools/자동화서버/설치.mjs --실행
   node tools/자동화서버/설치.mjs --자격올리기
   ```
3. 켜고 하나씩 돌려 본다. 꺼져 있으면 돌지 않으므로 켜기가 먼저다.
   ```
   node tools/자동화서버/설치.mjs --켜기
   node tools/자동화서버/설치.mjs --지금실행 health
   node tools/자동화서버/설치.mjs --지금실행 tip-sync
   node tools/자동화서버/설치.mjs --확인
   ```
4. PC 받기를 건다.
   ```
   node tools/자동화서버/받기.cjs --미리보기
   powershell -File tools/자동화서버/받기예약.ps1 -Apply
   ```

5. 서버에서 처음 성공한 것(Claude 앱 예약 네 개는 24시간 그림자 검증까지)을 `--확인`으로 본 뒤, 나머지 PC 작업을 하나씩 끈다. 성공을 보기 전에 끄면 그사이 아무 데서도 돌지 않는다.
   - `design-ref`가 성공하면 `tools/수집/목록.json`에서 `디자인참고`를 끈다. 켜 두면 두 곳에서 워크스페이스에 올린다.
   - Claude 앱 예약 네 개(`origin-daily-plan`, `origin-daily-chief`, `origin-daily-build`, `path-official-data-refresh`)는 짝이 되는 서버 단위(`origin-plan`, `origin-chief`, `origin-build`, `path-refresh`)를 24시간 그림자 검증한 뒤 Claude 데스크톱 화면에서 끈다. 그림자 검증은 앱 예약을 켜 둔 채 24시간을 보내며, 정기 예약 시각에 서버가 실제로 돈 것을 `--확인`으로 보는 일이다. `--지금실행`이 한 번 성공한 것만으로는 끄지 않는다.
   - `synk-daily-mail-sweep`은 `메일연결.mjs --연결`, `설치.mjs --자격올리기`, 서버 `mail-sweep`의 첫 성공까지 마친 뒤 끈다.

서버에서 실패하면 `--끄기`를 한 뒤 PC 예약을 다시 켠다. 처음 켜면 밀린 시각의 단위가 곧바로 돌 수 있다. `path-refresh`만은 놓친 시각을 보충하지 않는다(오전 회차가 낮에 돌아 오후 회차 자리를 차지하지 않게).

## 자격

`--자격올리기`는 아래만 뽑아 SSH 표준 입력으로 보낸다. 디스크에 임시 파일을 만들지 않고, 화면에는 이름과 크기만 보인다. 두 올리기가 엇갈려도 먼저 읽은 옛 묶음이 나중에 닿으면 서버가 `STALE_CREDS`로 거절한다. 서버에서는 `/etc/synk-auto/secrets/`(root만 읽음)에 두고, systemd가 단위마다 필요한 것만 넘긴다.

| 파일 | PC에서 읽는 곳 |
| --- | --- |
| `workspace.json` | 자격 보관소 `SYNK/SNS/workspace-automation`(이메일 · 비밀번호) |
| `telegram.env` | `%LOCALAPPDATA%\synk\telegram.env`에서 두 줄만 |
| `tip-ledger.json` | `%LOCALAPPDATA%\synk\tip-ledger.json`(주소 · 토큰) |
| `tip-ledger-status.json` | 자격 보관소 `SYNK/SNS/tip-ledger-status` |
| `rsi-upload-token.json` | 자격 보관소 `SYNK/RSI/workspace-upload-token` |
| `claude-keys.json` | `~/SYNK_보안/클로드_키목록.json`의 「키」만 |
| `mail-accounts.json` | 자격 보관소 `SYNK/AUTO/mail-accounts`(연결했을 때만) |

같은 길로 이 PC의 최근 60일 디자인 자료(`~/Documents/SYNK-보관함/디자인수집/<날짜>/`의 JSON, 그림 뺌)도 보낸다. 서버에 없는 파일만 두므로, 서버가 처음 올릴 때 워크스페이스의 옛 카드가 사라지지 않는다. 그래서 켜기 전에 먼저 해야 한다.

## 메일 연결(유호님이 한 번)

```
node tools/자동화서버/메일연결.mjs --연결      # 계정마다 한 번. 브라우저에서 구글 계정을 고르고 허용한다
node tools/자동화서버/메일연결.mjs --목록
node tools/자동화서버/설치.mjs --자격올리기
```

- 메일을 읽기만 한다. 보내거나 지우는 권한은 받지 않는다.
- 토큰은 Windows 자격 보관소에만 둔다. 한 칸에 2,560바이트까지만 들어가서 계정마다 칸을 나눴다(`SYNK/AUTO/mail-accounts`와 `SYNK/AUTO/mail-accounts/<번호>`).
- `founder@synk.im`은 보낸 곳 종류(손님 · 기관 · 플랫폼)와 건수만 센다. 제목과 본문은 서버가 받지도 않는다.
- 연결한 계정이 없으면 `NO_ACCOUNTS`로 조용히 끝난다. 읽지 못한 계정은 다음 회차가 이어서 읽는다(최대 7일). 한 번에 150통까지 오래된 것부터 요약하고, 남은 편지는 다음 회차가 잇는다(최대 14일).
- 인증번호, 비밀번호, 주소 속 토큰, 전화번호는 Claude에 보내기 전에 가린다.

## 패치 보기

서버는 깃허브 열쇠가 없다. 바꾼 것은 패치로 내보내고 PC가 받는다.

- **자동으로 올리는 것(auto-doc)**: `tip-judge`의 새 카드, `origin-plan`의 판 · 수집함, `origin-chief`의 작업 장부뿐이다. PC는 패치를 다시 검사해 임시 작업본에 적용하고 `바로올리기.js`로 올린다. 글 파일만 바뀌므로 패치 속 코드는 실행되지 않는다.
- **사람이 볼 때까지 두는 것(staged-review)**: 코드가 든 나머지. PC는 `.tmp/자동화서버/대기패치/`에 두기만 한다.
- **못 올린 것**: `.tmp/자동화서버/충돌/`에 두고 텔레그램을 한 번만 보낸다. 인터넷이 끊긴 것처럼 잠깐의 문제면 두지 않고 다음 회차가 다시 한다. 어떤 까닭이든 연속 세 번 미뤄지면 그때 따로 두고 알린다.

```
node tools/자동화서버/받기.cjs --패치목록
node tools/자동화서버/받기.cjs --패치보기 <patchId>
```

같은 일의 패치가 아직 반영되지 않았으면 서버는 그 일을 다시 하지 않는다. `origin/master`에 들어갔거나 7일이 지나면 다시 할 수 있다.

## 서비스 계정을 나눈 까닭

Claude가 읽는 웹 글에 나쁜 지시가 들어 있어도 피해가 번지지 않게 사용자(리눅스 계정)를 나눴다.

| 사용자 | 할 수 있는 것 | 할 수 없는 것 |
| --- | --- | --- |
| `synk-auto` | 공용 리포 갱신, 팁 동기, 디자인 수집 | 메일 |
| `synk-auto-agent` | 자기 작업 사본에서 Claude 실행, 패치 내보내기 | 공용 리포 고치기, 메일(`InaccessiblePaths`로도 막음) |
| `synk-auto-mail` | 메일 읽기와 요약 | 공용 리포 고치기, 패치 |
| `synk-auto-sovereign` | `tier4-drain.json` 하나로 지정된 프로젝트의 원장 조회와 스크럽 확정, 정책팩과 매니페스트 갱신 | 공용 리포 고치기, 비밀 폴더 직접 읽기, 관리 API 사용 |

팁 판단과 드레인에만 `synk-auto-spool` 보조 그룹을 준다. 배포할 때 기존 팁 판단 계정의 홈에서 일반 분할 파일만 옮긴다. 드레인은 소유자가 다른 기록을 `data/ledger-spool/agent-inbox`로 인수한 뒤 처리한다. 도중에 멈추면 다음 회차가 이 폴더도 확인한다.

고유 엔진 검증에는 관리 토큰이 필요 없다. 새 팩에 `training`이나 `holdout`이 빠지면 `SOVEREIGN_PACK_INVALID`로 멈춘다. PC는 원장 스크럽 예약에서 `tools/폴백관측집계.mjs`를 이어서 실행한다. 서버에 직접 연결할 수 없는 환경에서는 `SYNK_AUTO_WAL_EXPORT`와 `SYNK_COMPANY_DR_EXPORT`로 각 서버가 내보낸 로컬 JSON 파일 경로를 지정할 수 있다.

서비스 계정은 모두 sudo와 docker를 쓸 수 없다. PC 받기는 `synk-auto-pull` 계정과 따로 만든 열쇠(`~/.ssh/synk_auto_pull`)로 `exports/`를 읽기만 한다. 이 열쇠로 붙으면 root 소유의 `bin/내보내기읽기.py`만 돌고, 그 프로그램은 JSON 요청만 받는다. 설치에 쓰는 관리 열쇠(`synk_auto`)는 받기에 쓰지 않는다. 열쇠만 다시 심으려면 `설치.mjs --받기열쇠`.
`/etc/synk-auto/secrets`는 어느 단위에서도 보이지 않는다. Claude 키는 잠깐 펼쳤다가 모델을 띄우기 전에 지운다.
Claude와 Claude가 고친 코드의 시험은 bwrap(프로그램을 작은 방에 가두는 리눅스 도구) 안에서만 돈다. 방 안에서는 자격, 상태, 내보내기 폴더가 보이지 않고 이번 작업 사본만 고칠 수 있다. 작업 사본의 `.git`은 늘 읽기 전용이다. 시험은 작업 사본의 복제에서 돌고 인터넷도 쓸 수 없다. bwrap이 없으면 `SANDBOX_MISSING`으로 멈춘다.
에이전트 단위에는 `ProtectKernelTunables`와 `ProtectKernelLogs`가 없다. 둘이 있으면 리눅스가 bwrap의 새 /proc을 막기 때문이다.

## 자리

| 자리 | 쓰임 |
| --- | --- |
| `/opt/synk-auto/app` | 이 폴더의 서버 몫(root만 고침) |
| `/opt/synk-auto/{bin,cli,venv,playwright}` | Node 24 · Claude CLI · yt-dlp · whisper · Chromium |
| `/srv/synk-auto/repo` | 공개 저장소의 얇은 사본(synk-auto만 고침) |
| `/srv/synk-auto/work` | 회차마다 만들고 지우는 격리 작업 사본 |
| `/srv/synk-auto/state` | 실행 기록, 잠금, 대기 패치. `state/mail`은 메일 사용자만 |
| `/srv/synk-auto/data` | 팁 캐시, 디자인 원자료, 건강 스냅샷 |
| `/srv/synk-auto/exports` | PC가 가져갈 것 |
| `/etc/synk-auto/off` | 있으면 아무것도 돌지 않는다 |

Claude · 브라우저 · 받아쓰기는 `state/heavy.lock`으로 한 번에 하나만 돈다. 기다리다 못 돈 회차는 `HEAVY_BUSY`로 남고 다음 시각에 다시 돈다.

## 고칠 때

단위는 손으로 고치지 않는다. `목록.json`을 고치고 다시 만든다.

```
node tools/자동화서버/단위만들기.mjs
node tools/자동화서버/단위만들기.mjs --검사
node --test --test-concurrency=4 "tests/자동화서버*.test.js"
```

시험은 그 코드를 무엇이 돌리느냐에 따라 여러 파일로 나뉘어 있다. 새 시험을 어느 파일에 넣을지는 [공용 판의 머리글](../../tests/lib/자동화서버판.cjs)에서 확인한다.

## SNS 댓글 자동 소통

**주기(KST)**

- 5분(`*:00/5:00`, 12-07 신설 · 12-09 10배 고속화·스팸 삭제·2·3차 고도화·6개국 확장 · 12-18 `internal-comment-outcome` 확정분 중복 `internal-comment-rule` 포집 제거 · 12-19 `SYNK-Fluency-1` 0토큰 그림자 자문 `댓글고유진단.js` 연결)

**하는 일**

- 전 채널 SNS 댓글 자동 소통(`tools/sns댓글소통/실행.js`, 페르소나 정본 `docs/마케팅/댓글소통_페르소나.json` `sns-comment-v3-20261209`, [설계](../../docs/설계_SNS댓글_자동소통_20261207.md)).
- 기본 섀도(`--초안만`, 워크스페이스 초안만)로 시작하고 실제 게시 스위치는 root만 쓸 수 있는 `/etc/synk-auto/sns-comment-mode`=`run` 또는 환경변수 `SYNK_SNS_COMMENT_MODE=run`일 때만 실제 답글(`--실행`은 UTC 72시간 이내 댓글만 오래된 순 FIFO 처리).
- 무료 크레딧 키 순수 API만, 허용 22개 언어 자동, 미등록 명시 SNS 핸들은 fail-closed(`no_persona`), 최근 20건 다중 지문 반복 차단과 AI·고객센터 말투 금지, `lab-mn` 몽골어(키릴·로마자) 및 해외 5개국(`lab-vn`·`lab-jp`·`lab-uz`·`lab-br`·`lab-us`) 이름 요청은 `작업실예약.js`·워크스페이스 `nameRequestPost` 명시 메타 우선 판정 + 공용 `lib/이름답글.js`·`다국어이름한글.js` 무LLM 고정 문구(`mn` 30종 · 5개국 각 10종) 순환 답글 + 무작위 16-hex 익명 키(최대 5,000건 · `lang` 포함, `mn`은 5키 유지)를 `exports/name-queue/requests.json`으로 비차단 내보내기.
- 워크스페이스 수신함 5분 수집(IG/FB 폭주 상향 `COLLECTION_LIMIT 300`·`SCAN_REQUESTS 50`·최대 300댓글, Threads/YouTube 보수 `160/40/200`), Meta 1-GET+1-POST 고속 답장(`POST /api/social/inbox/reply/quick`, IG/FB 쓰기 150/시간·읽기 450/시간, Threads/YouTube 60/200) 및 실시간 `X-App-Usage`/`X-Business-Use-Case-Usage`(IG 3종 포함) 동적 스로틀(`slow`/`pause`, 답글 쓰기 예산과 스팸 삭제·읽기 예산 분리) 연동.
- 위험 댓글은 사람에게(비긴급 하루 5통 무음 상한, 긴급은 소리 알림·상한 우회), 채널당 IG 회차 20건·시간당 150건, FB 회차 4건·시간당 40건(12-25부터)·간격 1초(Threads/YouTube 회차 10건·시간당 60건·간격 1.5초)·작성자 24시간 2건, 정책 차단(또는 1시간 내 `COMMENT_UNAVAILABLE` 3회 연속) 시 24시간 정지.
- 명백한 스팸·광고는 IG/FB `DELETE`·YouTube `setModerationStatus(rejected)`로 자동 삭제(채널당 시간당 30건 상한 · `POST /api/social/inbox/moderation/{delete,recheck}` · 워크스페이스 「광고 의심」/「스팸 삭제됨」 감사 필터·패널 · 자기/기답장/위험(`needs_human`)/Threads/정책잠금 보호 · 감사 원장 `socialModerationAttempts` · 끄기 `SYNK_SNS_SPAM_DELETE=off`).
- 전체 끄기 `SYNK_SNS_COMMENT_AUTO=off`.

## 메일 훑기와 서버 건강 확인

**하는 일**

- Gmail 읽기 전용 API 훑기(`founder@synk.im` 건수·종류만, 일반 계정 OTP 가림 요약, 중요 메일(공모전 수상·심사 결과, 기관·손님 답장 필요, 긴급 경고)이 있을 때만 무음 텔레그램 1통이고 단순 결제·광고는 빼며 같은 묶음은 `state/mail/notified-batches.json`으로 한 번만, 전송 실패·중간 종료분은 `state/mail/pending-alerts.json`(7일·20묶음)에서 다음 회차가 재전송, `founder@synk.im`은 제목·본문을 읽지 않아 보낸 주소 기준으로 자동 발신자·플랫폼을 뺀 기관·손님 건수만 알림, 한 통(20줄·3000자)에 못 실은 묶음은 남겨 이어 보내고 3회 실패 묶음은 안전 평문으로 낮춰 5회면 빼며 대기열 손상(`.corrupt-*` 격리)·7일 만료는 안내 1줄, 전송 성공 직후 기록 전에 끊기면 같은 묶음이 한 번 더 갈 수 있는 최소 1회 전달, 자동 발신자 분류(`noreply@` 등)는 제목·본문을 읽지 않는 `founder@synk.im`에만 쓰고 일반 계정은 제목과 앞글로 판단, 요약·초안 호출은 `max_tokens: 8000`·`effort: medium`이며 `stop_reason: max_tokens`는 `SUMMARY_TRUNCATED`로 분리, 요약이 JSON이 아니거나 잘리면 `SUMMARY_INVALID`/`SUMMARY_TRUNCATED`(큰 묶음은 요약 마감 19분 안에서 절반 축소 재시도: 형식 오류 1회·잘림 최대 2회, 마감 초과 시 `TIME_BUDGET`, 같은 묶음 2회 연속 실패면 커서를 올리고 메일함 확인 알림), 답장이 필요한 메일은 많아야 3통만 본문(`format=full`)을 더 읽어 답장 초안을 쓰고 요약 파일 `### 답장 초안`과 `[답장 초안]` 무음 텔레그램으로 보내며(권한은 읽기 전용 그대로, `founder@synk.im` 제외, 초안 실패는 요약·중요 알림·커서를 막지 않고 `draftError`만 남김, 못 보낸 초안은 `state/mail/pending-drafts.json`·`notified-draft-batches.json`으로 중요 알림과 같은 재전송·낮춤·뺌 규칙), 미연결 시 `NO_ACCOUNTS`), 11개 단위·디스크·스왑·무료 키 건강 점검 및 `00:10 UTC` 전날 WAL 86,400초 이중 봉인(`exportWal` Fail-Open, `ReadWritePaths=/srv/synk-auto/state /srv/synk-auto/exports/telemetry`, 12-17) 및 `SYNK-Fluency-1` 무PII 그림자 자문 요약 내보내기(`exportFluencyAdvisory` Fail-Open · `recordedKeys` 제외 · 바이트 불변 시 mtime 유지 · PC `받기.cjs` `fluency-advisory-server.json` 정규화 수신 → `아침점검.js` 합산 조회, 12-19).

## 결과와 패치를 이 PC로 받기

**주기**

- 30분(12-04 신설, `--한도 4800`)

**하는 일**

- 전용 자동화 서버 `synk-auto-1`(`/srv/synk-auto/exports/`)을 읽기 전용 전용 열쇠(`synk-auto-pull`, 고정 루트 스크립트 `내보내기읽기.py` JSON 전용)로 수신해 디자인·RSI·메일 요약·야간 QA 영수증(`qa/latest.json` → `%LOCALAPPDATA%\synk\nightly-qa\`, 12-07 추가)을 동기화하고, `auto-doc` 문서 패치는 임시 워크트리 검증 뒤 자동 올리며(12-13부터 회차 시작 때 90분 넘은 `.tmp/자동화서버/사본/` 이름 합치기 · 패치 사본과 짝 잃은 `refs/synk-auto-pull/` 참조를 치우고 정션은 끊기만 한다. 사본 방이나 그 위가 링크(끊긴 정션 포함)거나 사본 방을 못 읽으면 사본도 참조도 손대지 않고 그 까닭을 회차 요약에 남긴다. 사본을 못 치워도 참조 지우기는 건너뛰지 않는다) 코드가 든 `staged-review` 패치는 `.tmp/자동화서버/대기패치/`에 보관한다.
- 12-06부터 앱 예약과 겹치는 `origin-build`·`path-refresh`는 `목록.json` `paused: true`(타이머 제거·건강 점검 제외·수동 실행 끝 코드 3, `paused` 해제 후 `설치.mjs --실행` 시 복원 타이머 자동 활성화)로 일시정지하고, 받기 뒤 비동기 후크(`tools/자동화서버/대기패치처리.cjs`)가 대기 패치의 블롭·오프셋·공개검사·관련시험을 사전검증해 워크스페이스 「운영 승인함」(12-07 기본 채널 `workspace`, 텔레그램 버튼 기본 끄기)에 올려 승인 시 분리 사본과 `--force-with-lease` CAS 푸시로 자동 반영한다.

## 밤마다 공개 화면을 손님처럼 걷기

**하는 일**

- AI와 자격 없이 `tools/손님걷기.mjs --전부`로 [손님길.json](../손님길.json)의 길을 첫 화면부터 끝 화면까지 걷는다.
- 파는 길의 두 폭(390, 1440)을 날마다 먼저 걷고, 남은 시간에는 여섯 폭과 세 언어를 오래 안 걸은 곳부터 이어 간다.
- 목록에 없어도 사이트맵에 실린 쪽은 두 폭으로 첫 화면과 누르기를 본다. 끝 화면까지 걸을 쪽만 목록에 적는다.
- 양식과 쓰기 요청은 모두 브라우저에서 붙잡는다.
- 영수증은 `exports/qa/latest.json`이고 PC 받기가 가져온다. 아직 남은 흠은 [고침 회차](../클로드예약/README.md#github-시험이-깨지면-고치기)가 맡아 고치고, 09:00 아침 점검은 답이 없는 주소와 이틀 넘게 못 걸은 파는 길만 말한다.
- 기록과 캡처는 서버의 `$HOME/AppData/Local/synk/손님걷기/`에 보름 남는다.
- 막 내보낸 쪽은 공개 도구(`tools/공개.js`)가 바로 걸어 본다. 따로 볼 때는 `node tools/손님걷기.mjs --바뀐쪽 <주소…>`를 친다.

## 서버의 짜임과 격리

- `project-8e081299-8708-4cc1-9aa` 프로젝트(`yuhobuilds`, 무료 환영·월 $100 크레딧)의 표준 비선점형 VM `synk-auto-1`(`e2-highmem-2` 2코어 16GB RAM + 4GB 스왑 · 80GB `pd-balanced`, 고정 IP `34.47.95.47`, `tools/자동화서버/`)에서 4-UID 격리(`synk-auto` · `synk-auto-agent` · `synk-auto-mail` · 읽기 전용 `synk-auto-pull`)와 `bwrap` 커널 샌드박스(Claude 실행 시 자격·상태·내보내기 은닉 및 `.git` 읽기 전용, 후보 시험 시 네트워크 완전 차단)로 17개 단위(활성 13타이머 + `tip-judge.path`, 일시정지 4, 12-16 `sovereign-refresh` 더함)를 24시간 돌린다.
- GitHub 쓰기 키를 서버에 두지 않고 `auto-doc`/`staged-review` 패치 번들로 내보내 PC `SYNK 자동화 서버 받기`(30분)가 검증·반영하며, `설치.mjs --고유엔진동기화`(및 `--실행`·`원장스크럽검증.mjs --서버동기화`)가 무원문 정책팩·매니페스트를 `synk-auto-sovereign` 전용 `/srv/synk-auto/sovereign`(`0755`, 파일 `0644`, 정책팩 선교체·`artifact_sha256` 검증)에 배치해 자동화 서버와 수집 서버가 인프로세스로 함께 읽는다.
- 비상 정지: `node tools/자동화서버/설치.mjs --끄기`(또는 `/etc/synk-auto/off`).
- 상태 확인: `node tools/자동화서버/설치.mjs --확인`.
- [설계](../../docs/자동화서버_24시간_설계.md) · [README]()

## 고유 엔진 갱신

**주기(KST)**

- 6시간마다 (12-16 신설 · 12-17 Zero-PAT 무인 스크럽·리허설 완결 · 12-18 다중 배치 최대 6배치/360초 예산 적체 일괄 해소, 10분·512M)

**하는 일**

- PC가 꺼져 있어도 고유 엔진 원장 스크럽과 매니페스트 갱신이 멈추지 않게 서버가 혼자 돌린다.
- `LoadCredential=tier4-drain.json`만으로 `SUPABASE_ACCESS_TOKEN` 없이(`tier4-read.mjs` 서버 배포 차단) `SYNK-talk` `c23`·`c24` 읽기 전용 RPC로 미검증 원장을 최대 6배치(회당 500건, 총 360초 예산, `seenIds`·무진전·비정상 행 실패 가드)까지 연속 받아 Linux `synk-cortex ledger-scrub`(`SYNK_CORTEX_NATIVE=require`)으로 검증·확정하고 리허설 스냅샷을 대조해 `/srv/synk-auto/sovereign`을 갱신한다.
- 8일 재학습 상한(`effective_retrain_due_at`)이 지난 모델은 실패 경로에서도 즉시 제거하며 해시가 어긋나면 갱신하지 않아 엔진이 기존 경로로 물러난다.

## 무료 잔액을 쓰는 작업과 Gemini 수집 문서 (12월 18일)

- PC의 검수 키 목록과 무인 목록의 프로모소진키를 비우고 무인 키에는 워커제외를 지정한다. 허용용도에는 실제 무인 작업 이름만 넣는다. SYNK_OPUS_NO_CREDIT=1, SYNK_OPUS_CREDIT_MODE=off를 유지한다. CLI 검수에는 --API크레딧안씀을 쓴다. 구독이 막혀도 API로 검수하지 않는다.
- 12월 19일에 유호님이 [학생 앱과 회사 서비스](../../docs/AI_계정과_크레딧.md#shared-free-credits)에서도 같은 무료 잔액을 쓰도록 승인했다. 자동 충전이 꺼져 있고 구매 잔액이 0인 경우만 해당한다. 이전 배포본이나 교정 설정 도구의 기본 목록으로 덮지 않는다. 교체 전 미회수 작업을 확인하고, 교체 후 설정값 일치와 실제 서비스 상태를 각각 확인한다. 검수와 오푸스 워커의 API 사용 금지는 그대로다.
- 자동화 서버에서 한도 파일을 읽는 작업은 sns-comment와 mail-sweep뿐이다. /etc/synk-auto/secrets/automation-promo(소유자 root, 0700)에 서비스 이름별 JSON과 promo-a.txt, promo-b.txt(0600)를 둔다. 두 synk-auto-서비스이름.service.d/60-automation-promo.conf의 [Service]에서 LoadCredential로 서비스 JSON은 automation-promo.json, 두 키는 같은 파일명으로 연결한다. 파일을 먼저 확인한 뒤 systemctl daemon-reload와 systemd-analyze verify로 두 단위를 확인한다. 중단할 때는 이 두 추가 설정만 해제하고 다시 읽힌다. 키를 일반 묶음에 합치지 않는다.
- JSON에는 단위, 자동충전꺼짐과 구매잔액0(둘 다 true), 확인시각과 종료시각(ISO), 빈 키 배열과 한도키 배열을 둔다. 항목은 이름, 키파일, 한도시작(확인시각과 동일), 한도USD다. 같은 계정의 두 배정액 합은 실측 잔액보다 작게 잡는다. 회차 도중 한도시작을 바꾸거나 기존 기록을 지우지 않는다. 만료되면 자동 제외한다. 갱신 확인 없이 한도를 다시 열지 않는다. 새 달에 다시 열 때는 회차가 쉬는 틈에 확인시각과 모든 한도시작을 그때 시각으로 맞춘다. 쓴 양을 처음부터 다시 세게 되므로 아직 남은 다른 조직의 몫은 남은 금액으로 줄여 적고, 조직마다 만료일을 따로 적는다. 고치기 전 파일은 secrets/archive-credit-이름-날짜에 둔다(12-25). 상태 폴더와 그 아래 mail의 claude-key-ledger.jsonl에서 예약과 실제 응답을 함께 확인한다.
- Gemini 대학, 비자, 취업과 뉴스 수집 6건은 기존 결과 문서를 쓴다. 원본 예약은 일시중지로 보존한다. 문서가 비었을 때 PC 대화 복구는 gemini-receive.json의 info 계정을 기본으로 쓰고 byLabel의 정확한 예약명(오전 1시 비자)을 우선한다. Google 접속 순서가 바뀌면 로그인 주체와 예약을 다시 대조한다.
