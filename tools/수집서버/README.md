# 수집 서버

예비 노드(`synk-company-2`)에서 24시간 도는 수집 체계다. GPT와 그록은 서버가 공식 명령줄 도구(codex · grok)로 직접 부르고, Gemini는 Gemini 앱 태스크가 구글 문서에 남긴 결과를 서버가 gws로 읽는다. 결과는 서버 수집함 한곳에 쌓이고, 같은 서버가 맞추기와 1차 선별을 해 워크스페이스 「수집」의 칸 넷(공모전과 지원사업 · 콘텐츠 소재 · 정보 · 벤치마킹)에 올린다. 설계는 [수집 서버 24시간 체계 설계](../../docs/수집서버_24시간_설계.md)다.

node 내장 모듈만 쓴다(서버에 npm 꾸러미가 없다). 시험은 `node --test tests/수집서버_*.test.js`다.

## 흐름

1. **줄**(`bin/줄.mjs <gpt|grok|docs>`, 줄마다 2분 타이머): 때가 된 일 가운데 가장 이른 것 하나를 돈다. 회차 답을 개인정보 꼴을 가린 뒤 `inbox/<줄>/`에 쓰고 `inbox/.ready`에 시각 글을 쓴다. gpt 줄은 선별 판정 묶음(`judge/pending/`)을 먼저 돈다.
2. **선별**(`bin/선별.mjs`, 받은 편지함이 바뀌면 곧바로 · 5분 타이머): 받은 답을 `raw/`에 보관하고, 카드로 맞추고, 사람 판단을 반영하고, 근거 주소를 열어 인용을 대조하고, 1단계 거르기와 판정 묶음을 만들고, 칸마다 판(`outbox/<칸>.json`)과 PC가 받아 갈 파일(`exports/`)을 만든다. 카드를 한 번도 받지 않은 칸은 판을 쓰지 않는다. 새 노드나 카드 파일을 잃은 복구에서 빈 판이 워크스페이스의 지금 판을 덮지 않게 하려는 것이다. 받은 편지함의 원본은 판과 내보내기를 끝낸 뒤에 지우고, 내보내기가 실패한 원본은 남겨 다음 바퀴에 세 번까지 다시 내보낸다.
3. **올리기**(`bin/올리기.mjs`, 5분 타이머 · 선별이 끝나면 곧바로): 판을 워크스페이스 토큰 길로 올리고(`stored:true`와 해시가 맞을 때까지 같은 판을 다시 보낸다. 워크스페이스에 더 새 판이 있어 `stored:false`가 오면 시각을 다시 찍어 덮지 않고 `PUSH_STALE`로 세며, 세 번 이어지면 알림이다), 사람 판단을 받아 두고, 수집 상태 문서를 올린다. 앞 시도가 토큰 · 칸 묶임(401 · 403 · 404)으로 실패한 칸은 판단 읽기(GET)가 200일 때만 판을 다시 보낸다(큰 판을 5분마다 헛되이 보내지 않게).

맞추기와 1단계 거르기는 사람 판단을 잃지 않는 쪽으로 보수적이다. 해마다 같은 주소를 쓰는 공고는 연도와 회차 번호(제N회)로 가르고, 사람 판단이 둘 다 붙은 카드끼리는 합치지 않는다. 마감이 지났다고 자동으로 거르는 것은 마감 인용에 카드의 마감이 연도까지 적혀 있을 때, AI 금지로 거르는 것은 공식 공고 주소에서 확인한 인용에 AI라는 말이 있을 때뿐이고, 나머지는 「판단 전」으로 남는다. PC 공모 지도로 내보낼 때는 갈래가 지원사업 · 지원금 · 입찰 · 용역 · 액셀러레이터 · 크레딧인 카드를 뺀다(워크스페이스 공모 칸에는 그대로 보인다).

예약표는 `목록.json`이다. 일마다 칸 · 누가 · 줄 · 때(한국 시각) · 요일 · 마감(분) · 시간 한도(분) · 요청문 · 내보내기 꼴 · 읽는 곳이 있다.

## 자리

| 자리 | 무엇 |
|---|---|
| `/opt/synk-collect/app/tools/수집서버` | 이 폴더(설치.mjs가 판 폴더로 올리고 `app` 고리를 바꾼다). `tools/lib/grok-contests.cjs` · `공개쪽읽기.js`도 함께 간다 |
| `/opt/synk-collect/bin/node` | node 24 |
| `/opt/synk-collect/codex/bin/codex`, `/opt/synk-collect/grok/grok` | 도구 실행 파일(단위가 `CODEX_BIN` · `GROK_BIN`으로 넘긴다) |
| `/opt/synk-google-workspace-cli/0.22.5-musl/bin/gws` | docs 줄의 gws(설정 `gws.bin`이 있으면 그것) |
| `/etc/synk-collect/config.json` | 설정(root:synk-collect-lanes 0640, 비밀값 없음) |
| `/etc/synk-collect/push.token` | 판 올리기 토큰(root 0600). 올리기 단위만 `LoadCredential`로 받는다 |
| `/srv/synk-collect/` | 수집함(아래) |

수집함 `/srv/synk-collect/`:

| 자리 | 쓰는 쪽 | 무엇 |
|---|---|---|
| `inbox/<줄>/` | 그 줄(2770, 그룹 synk-collect) | 회차 답 `<일>-<YYYYMMDDTHHmm>-<무작위>.json`(`synk-collect-raw/v1`), 판정 답 `judge-<묶음>-<무작위>.json`(`synk-collect-judge/v1`). 임시 이름은 점으로 시작한다 |
| `inbox/.ready` | 줄 셋(0660) | 시각 글. 경로 단위가 보고 선별을 깨운다. 못 써도 회차는 실패가 아니다 |
| `state/` | 함께(3770 sticky) | `lane-<줄>.json`(줄 상태 · 회차 기록 · 몫), `screen.json`(선별, 내보내기 다시 하기 횟수 `exportRetry` 포함), `outbox-<칸>.json` · `decisions-<칸>.json` · `push.json`(올리기). 임시 → 이름 바꾸기로 쓰고 임시 이름에 줄 이름과 무작위가 있다 |
| `judge/pending/` | 선별(2750, gpt 줄이 읽음) | 판정 묶음(`synk-collect-judge-batch/v1`, 조건표 · 잘못 거른 예 · 살아 있는 카드를 함께 싣는다). 카드마다 보낸 때의 `contentSha`를 싣고, 답은 카드 내용이 그대로일 때만 받는다. 묶음 이름(batchId)은 `<일>-<YYYYMMDDTHHmm>-<16진 8자>` 꼴만 받는다 |
| `raw/<날짜>/<누가>/` | 선별 | 가린 원문(회차당 2MB, 전체 500MB, 90일, 고치지 않음) |
| `cards/<칸>.json` · `aliases.json` | 선별만 | 카드와 별칭 |
| `cases/<칸>.jsonl` | 선별만 | 사람이 살린 사례(다음 판정에 싣는다) |
| `outbox/<칸>.json` | 선별 | 올릴 판 `{version:2, generatedAt, rows, contentHash}`. 카드를 받기 전의 칸은 판이 없다(카드 파일의 `firstCardAt`으로 가른다) |
| `exports/` | 선별(0755) | PC가 받아 갈 파일. 공모 `contest/report-<YYYYMMDD-HHmm>-server-<sol|grok|gemini>.json`(`synk-grok-contests-v1`, PC에는 공모 지도가 읽는 이름 `그록공모전/report-<본문 sha256>.json`으로 들어간다), PATH · 콘텐츠 `<칸>/<날짜>/서버_<일>-<HHmm>.md`. 90일 |

## 설정(`/etc/synk-collect/config.json`)

```json
{
  "workspaceUrl": "https://workspace.synk.im",
  "sections": ["contest", "content", "info", "benchmark"],
  "gpt": { "accounts": ["bake1"] },
  "grok": { "maxTurns": 40 },
  "gws": { "bin": "/opt/synk-google-workspace-cli/0.22.5-musl/bin/gws" },
  "docs": {
    "contest-gemini": "<구글 문서 id>",
    "content-gemini-0600": "<구글 문서 id>",
    "pauseWindows": [["04:55", "06:00"]]
  }
}
```

- `workspaceUrl`은 올리기에만 필요하다(https). `sections`를 빼면 넷 모두다. 워크스페이스 쪽 토큰 설정과 칸이 같아야 한다. 그 설정은 판에 실린 `COLLECTED_PUSH_BUNDLED`(`collected.mjs`, 토큰 해시와 칸 넷)이고, 주 노드 `/data/collected-push.json`이 있으면 그것이 앞선다(company.env가 아니다, [COLLECTED.md](../../docs/마케팅/온라인마케팅지도/engagement/company/COLLECTED.md) 「토큰 길 설정」). 맡지 않은 칸은 403, 설정이 없으면 404로 돌아오고, 그 칸은 판단 읽기가 200이 될 때까지 판을 다시 보내지 않는다.
- `gpt.accounts`는 줄 사용자 HOME의 `.codex-<이름>` 로그인을 차례로 쓴다(기본 `["bake1"]`). 계정을 더하려면 `설치.mjs --로그인 gpt <이름>` 한 번과 이 목록 한 줄이다.
- `docs`는 Gemini 일 id → 결과 구글 문서 id다. 없는 일은 읽지 않는다. `pauseWindows`(한국 시각, 기본 04:55~06:00)에는 05:00 조사와 겹치지 않게 읽지 않는다.

## 오리진으로 나가는 벤치마킹

- `benchmark-product-gpt`(월 · 수 · 토 16:30)와 `benchmark-product-grok`(화 · 금 21:30)이 네 부서의 잘된 제품을 모은다. 요청문은 `요청문/benchmark-product-{gpt,grok}.md`이고 원문은 내보내지 않는다.
- 선별이 `cards/benchmark.json`을 쓴 뒤 `lib/오리진연계.mjs`가 스냅샷을 한 번 쓴다. 자리는 `exports/benchmark/<날짜>/오리진-<순번6>-<해시12>.(json|md)`, 상태는 `state/origin-export.json`이다. 앞과 내용이 같으면 쓰지 않는다. 실패해도 선별은 이어지고 `ORIGIN_EXPORT_FAILED` 알림만 남는다.
- PC의 `받기.cjs`는 `benchmark` 칸에서 이 이름만 받고, 서버와 같은 검사(`tools/lib/오리진스냅샷.cjs`)를 지난 파일만 저장한다. 그다음은 [RSI v2 설계](../../docs/오리진/설계_RSI_v2.md)의 `tools/오리진수집연계.js`가 맡는다.

## 몫과 멈춤

- **GPT:** 회차 전에 계정마다 주간 몫을 읽어(codex app-server `account/rateLimits/read`, 토큰 0) 벤치마킹 90%, 수집 95%, 판정 98% 아래인 첫 계정을 쓴다. 벤치마킹만 넘으면 그 회차를 건너뛴다(`QUOTA_LOW`). 모두 넘거나 한도 오류면 줄이 `stopped`(`QUOTA`)가 되고, 풀리는 시각(모르면 6시간 뒤)에 저절로 다시 돈다. 멈춘 동안에도 98% 아래 계정이 있으면 판정은 돈다.
- **그록:** 답의 `total_cost_usd`는 구독으로 불러도 실리는 셈값이라 `quota.billedUsd`에 쌓아 적기만 한다. 줄을 멈추는 것은 CLI 오류 글이다. 결제 · 크레딧 낱말이면 `BILLING`(사람이 다시 켬), 한도 낱말이면 `QUOTA`(6시간 뒤 저절로).
- **docs:** gws 로그인이 풀리면(`LOGIN_EXPIRED`) 그 바퀴의 문서 읽기를 그치고 알림만 남긴다. 줄을 멈추지 않으므로 gws에 다시 로그인하면 다음 바퀴에 저절로 읽는다. 그 밖에 못 읽은 문서는 `DOC_UNREADABLE` · `DOC_TIMEOUT` · `DOC_TOO_LARGE`다.
- **로그인 풀림(`LOGIN_EXPIRED`) · 결제 오류(`BILLING`)** 는 사람이 다시 켠다(gpt · grok 줄). 로그인을 다시 한 뒤 그 줄 사용자로 아래를 부르면 상태만 되돌리고 끝나며, 다음 타이머(2분 안)가 돈다(grok이면 `gpt` 자리를 `grok`으로).

```sh
sudo systemd-run --wait --quiet --uid=synk-collect-gpt --gid=synk-collect-gpt -p SupplementaryGroups=synk-collect-lanes -p UMask=0027 \
  -p Environment=SYNK_COLLECT_ROOT=/srv/synk-collect /opt/synk-collect/bin/node /opt/synk-collect/app/tools/수집서버/bin/줄.mjs gpt --다시켜기
```

`state/`는 sticky 폴더(3770, 그룹 synk-collect-lanes)라 줄 상태 파일은 그 줄 사용자만 바꿀 수 있고, 묶음 그룹은 단위의 `SupplementaryGroups`로만 붙는다. 그래서 `sudo -u`가 아니라 위처럼 묶음 그룹을 붙여 부른다. root로 부르면 파일 주인이 바뀌어 줄이 그 파일을 못 바꾸게 된다.

## 입구와 끝 코드

| 입구 | 0 | 1 | 2 | 3 |
|---|---|---|---|---|
| `bin/줄.mjs <gpt|grok|docs> [--다시켜기]` | 정상(돌았음, 할 일 없음, 멈춰 있음, 쉬는 때, 이미 도는 중, 실패한 회차도 기록했으면) | 예상 못 한 오류 | 쓰는 법이 틀림 | 설정 파일을 읽지 못함 |
| `bin/선별.mjs` | 정상 | 예상 못 한 오류 | 인자를 줌 | 설정 파일을 읽지 못함 |
| `bin/올리기.mjs` | 정상(올리기 실패도 `state/`에 기록했으면 0, 다음 회차가 다시 보낸다) | 예상 못 한 오류 | 인자를 줌 | `workspaceUrl`이나 토큰(`$CREDENTIALS_DIRECTORY/push-token`)이 없음 |

수집 상태 문서(`POST /api/collected/status`)의 `jobs[].code` · `alerts[].code` · `lanes.*.stopReason`은 바깥 코드로 나간다. 화면이 첫 낱말(login · quota · timeout · format · billing · network · missed)로 쉬운 말을 고르기 때문이다. 안쪽 코드는 그대로 두고 `lib/상태.mjs`의 `바깥코드()`에서만 바꾼다. 예: `LOGIN_EXPIRED` → `login-expired`, `QUOTA_LOW` → `quota-low`, `BAD_OUTPUT` → `format-bad-output`, `PUSH_TOKEN` → `login-push`, `LATE_12H` → `missed-late-12h`, `SUPERSEDED` → `missed-superseded`. 표에 없는 코드는 소문자 kebab(`CLI_FAILED` → `cli-failed`)이다. 문서가 64KB를 넘으면 오래된 회차부터 뺀다.

환경: `SYNK_COLLECT_ROOT`(기본 `/srv/synk-collect`), `SYNK_COLLECT_CONFIG`(기본 `/etc/synk-collect/config.json`), `CODEX_BIN`, `GROK_BIN`, `HOME`(로그인 자리). 토큰은 환경변수나 인자로 받지 않는다. 자식 도구(codex · grok · gws)의 환경은 처음부터 새로 만들어 API 키 · 토큰을 넘기지 않는다.

## 도구를 부르는 꼴

- **codex:** `exec --skip-git-repo-check --ephemeral --json -s read-only -C <빈 폴더> -m gpt-6.2-sol -c model_reasoning_effort="max"(판정 medium) -c web_search="live"(판정 disabled) --ignore-user-config --ignore-rules --disable shell_tool --disable apps --disable plugins --disable memories --disable browser_use --disable computer_use --disable in_app_browser --output-schema <스키마> -o <답 파일> -`. `CODEX_HOME`은 `<HOME>/.codex-<계정>`의 실제 경로다.
- **grok:** `--no-auto-update --prompt-file <파일> --output-format json --cwd <빈 폴더> --permission-mode dontAsk --max-turns 40 --no-subagents --deny Bash --deny Read --deny Edit --deny Write --deny Grep --deny Glob --deny MCPTool --deny WebFetch --json-schema <카드 스키마>`. 웹 · X 검색만 남는다.
- **gws:** `docs documents get --params {"documentId":"…","includeTabsContent":true}`, 환경 `GOOGLE_WORKSPACE_CLI_CONFIG_DIR=<HOME>/.config/gws-docs` · `GOOGLE_WORKSPACE_CLI_KEYRING_BACKEND=file`, 90초. 오류 원문은 남기지 않고 코드(`DOC_UNREADABLE` 등)만 적는다. 인증 실패(401 · `UNAUTHENTICATED` · `invalid_grant` 등)는 그 자리에서 가르기만 해 `LOGIN_EXPIRED`로 적는다.

## Gemini 태스크

`요청문/gemini-<일>.md`는 서버가 읽지 않는다. Claude가 unmet23 Gemini 앱에서 태스크를 걸 때 「태스크에 붙일 글」 아래를 붙여 넣고, `{{예약시각}}`을 그 태스크의 시각으로 채운다(회차가 둘인 PATH 일은 태스크 둘). 태스크는 결과 문서 끝에 `SYNK-COLLECT-BEGIN <일>@<YYYY-MM-DD>T<HH:MM>` … `SYNK-COLLECT-END <같은 표>` 블록을 쓰고, docs 줄이 10분마다 끝난 블록만 받는다(같은 블록은 한 번, 사흘 넘은 블록은 받지 않는다). 표식은 줄 머리에 있을 때만 센다(Gemini가 앞에 붙이는 보이지 않는 글자는 건너뛴다). 결과 문서는 회차마다 길어지므로, 글이 25만 자를 넘으면 docs 줄이 받은 지 두 시간이 지났거나 사흘이 넘은 끝난 블록까지 문서 앞부분을 지운다. 읽은 판에만 쓰므로 그사이 Gemini가 문서를 고쳤으면 다음 바퀴에 다시 잰다. 받은 블록은 이미 `raw/`에 보관되어 있고, 사흘이 넘어 받지 않은 블록은 어차피 쓰이지 않는다. 실패하면 알림(`doc-trim-failed` · `timeout-doc-trim` · `format-doc-trim-shape`)만 남기고 줄은 그대로 돈다. Gemini 태스크의 시각은 정시만 고를 수 있어서(12-03 화면 확인) `목록.json`의 Gemini 일도 모두 정시이고, 태스크는 그 시각 언저리에 대략 돈다.

## 끄기

`node tools/수집서버/설치.mjs --끄기`가 타이머 · 경로 단위를 모두 끄고 `/etc/synk-collect/off`를 만든다(단위들이 이 파일이 있으면 돌지 않는다). 다시 켜기는 `--켜기`다. PC 쪽 일은 `tools/수집/목록.json`에서 다시 켠다.

## 지키는 것

- 사람의 이름 · 연락처는 모으지 않는다(요청문에 적었고, 받은 답과 원문은 메일 · 전화번호 · 주민등록번호 꼴을 가린 뒤에만 남는다).
- 남의 재료는 담지 않는다. AI가 쓴 보고서, 원본 링크, 300자 안의 근거 인용만 둔다.
- 근거 주소는 `tools/lib/공개쪽읽기.js`로만 연다. http · https, 기본 포트, 이름을 풀어 모두 공인 IP일 때 그 IP로만 붙고, 넘김마다 처음부터 다시 확인한다. 숫자 주소와 안쪽 이름(메타데이터 주소 포함)은 열지 않는다.
- 조건표(`조건표/<칸>.md`)는 서버가 고치지 않는다. 사람이 살린 사례(`cases/`)를 세션이 보고 옮긴다. 신청자 개인 조건은 조건표에 적지 않는다.
