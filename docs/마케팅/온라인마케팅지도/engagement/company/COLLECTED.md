# 수집 자료 — Workspace 「수집」 칸의 서버 계약(2판)

워크스페이스 「수집」에서 바깥에서 모은 정보를 여섯 칸으로 나눠 봅니다. 사람이 「써 볼 것, 써 봄, 보류, 안 씀」을 남기면 다음 수집이 그 판단을 읽습니다.

- 1판(2026-12-01): 디자인 참고, 오픈소스, 공모전 세 칸을 PC 수집 도구가 올렸습니다. 유호님 말씀과 Fable 설계 검토는 [수집 자료 설계](../../../../디자인/수집자료_워크스페이스_20261201/설계.md)에 있습니다.
- 2판(2026-12-03): 칸을 여섯으로 넓히고, 24시간 수집 서버가 올리기 토큰으로 판을 올리는 길 셋을 더했습니다. 설계는 [수집 서버 24시간 설계](../../../../수집서버_24시간_설계.md)의 6-7(맞추기와 선별), 6-8(워크스페이스), 6-12(유호님이 보시는 흐름)입니다.

## 칸과 올리는 곳

| 칸 | 화면 이름 | 올리는 곳 |
|---|---|---|
| `contest` | 공모전과 지원사업 | 수집 서버(토큰) |
| `content` | 콘텐츠 소재 | 수집 서버(토큰) |
| `info` | 정보 | 수집 서버(토큰) |
| `benchmark` | 벤치마킹 | 수집 서버(토큰) |
| `design` | 디자인 참고 | PC 수집 도구(로그인 세션) |
| `opensource` | 오픈소스와 도구 | PC 수집 도구(로그인 세션) |

한 칸은 한 곳만 올립니다. 토큰이 올릴 수 있는 칸은 설정(아래 「토큰 길 설정」)으로 묶습니다. 칸을 넘길 때는 통째로 한 번에 넘깁니다. 세션 길은 칸을 묶지 않으니, PC 도구가 수집 서버의 칸을 올리지 않게 PC 쪽 목록에서 빼 둡니다. 빼기 전에 시작한 PC 회차가 늦게 끝나더라도, 수집 서버가 2판을 올린 칸은 세션 길의 1판을 받지 않으므로(403 `SYNK_COLLECTED_SERVER_SECTION`) 2판 카드가 지워지지 않습니다.

## 자료의 길

공유한 게시물([TIP-SHARES.md](TIP-SHARES.md))과 같은 「판 통째 올리기」입니다.

- PC 수집 도구는 작업실 자동화 자격으로 로그인합니다(`tools/작업실예약.js`의 `connect`). 칸마다 판 하나를 통째로 올리고 회차 끝에 로그아웃합니다. 버전 1 판만 올리고 답도 1판 그대로입니다.
- 수집 서버는 로그인하지 않고 올리기 토큰 하나로 버전 2 판을 올립니다. 5분마다 사람 판단을 읽고 소식 문서를 올립니다.
- 서버는 칸마다 최신 판만 둡니다. 이력과 「본 것」, 회차 원문은 올리는 쪽(PC의 `본것.json`, 수집 서버)이 갖고, 서버에 쌓이는 것은 사람의 판단과 수집 서버 소식 문서 하나뿐입니다.
- 남의 재료는 회사 서버로 옮기지 않습니다. 화면 캡처와 원문은 PC 보관함이나 수집 서버에 두고, 회사 서버에는 원본 링크, 요약, 근거 링크, 실측 값, PC 보관함 경로만 올립니다.
- 수집 서버의 2판이 300줄이나 1.5MB를 넘으면 서버는 자르지 않고 통째로 거절합니다(400 또는 413). PC 수집 도구의 1판 한도는 예전 그대로 200줄 · 1,000,000바이트입니다(`tools/수집/공모전동기화.js`가 이 값으로 판을 묶습니다). 자르는 순서는 판을 만드는 수집 서버가 지킵니다. 판단 전과 통과 카드(마감 가까운 순, 마감이 없으면 새것 순)를 먼저 남기고, 그다음 판단한 카드, 걸러짐(7일, 100줄까지), 지남(30일) 순입니다. 1.5MB는 서버가 본문을 읽기 전에 막는 한도라 서버가 대신 자를 수 없고, 줄 수만 서버가 자르면 자르는 규칙이 두 곳에 생기고 보낸 쪽은 무엇이 빠졌는지 모르기 때문입니다.

## 저장

기존 `documents` 표의 세 종류라 스키마가 바뀌지 않습니다. 1판 서버가 남긴 판과 판단은 그대로 읽힙니다(열쇠 꼴이 같고, 2판 칸이 없는 줄은 저장 꼴과 해시가 1판과 같습니다).

- `collectedItems`/`<칸>`: `{version, section, generatedAt, receivedAt, receivedBy, contentHash, rows}`. `version`은 받은 판의 버전(세션 길 1, 토큰 길 2)이고, 토큰 길로 받은 판의 `receivedBy`는 `collect-server`입니다.
- `collectedItems`/`pushers`: `{sessions:[{hash, until, at}]}`. 판을 올린 로그인 세션입니다. 이 세션은 판단을 쓰지 못합니다.
- `collectedItems`/`deciders`: 모양이 같습니다. 판단을 쓴 로그인 세션입니다. 지우기도 판단입니다. 이 세션은 판을 올리지 못합니다.
- 두 목록의 막는 기간과 정리 규칙은 공유한 게시물의 [세션으로 가르는 규칙](TIP-SHARES.md#pusher-sessions)과 같습니다.
- `collectedDecisions`/`<칸>:<출처 열쇠 해시 40자>`: `{section, id, status, note, decidedAt, decidedBy}`. 줄이 판 밖으로 나가도 남습니다. 그래야 「안 씀」을 다시 추천하지 않습니다. 지우기는 문서를 지웁니다. 판 밖 줄의 판단도 지울 수 있습니다.
- `collectedStatus`/`server`: 수집 서버 소식 문서(아래)에 서버가 받은 때 `receivedAt`을 붙여 통째로 둡니다. 올 때마다 갈아 끼웁니다.
- 세션의 종류는 첫 행동으로 굳습니다. 그래서 「올리기 전에 쓴 판단」이 없습니다. 도구 세션이 잘못 판단을 쓰면 그 세션의 올리기가 403이 됩니다. 화면에 「나흘 넘게 새 판이 오지 않았어요」가 떠서 드러납니다. 브라우저 화면은 판을 올리지 않습니다.
- 한계: 도구가 브라우저 머리말을 일부러 꾸며 세션 A로 판단하고 세션 B로 올리면 서버가 가를 수 없습니다. 같은 관리자 계정을 쓰기 때문입니다. PC 도구는 올릴 때마다 새로 로그인하고, 판단 경로를 부르지 않으며, 끝나면 로그아웃합니다.

## 줄

1판 줄은 `{id, title, url, source, collectedAt, firstSeenAt, facts, readme, take, reviewers, localPath}`이고, 열한 칸이 모두 있어야 합니다.

- `facts`: 기계가 읽은 값이나 근거가 붙은 사실입니다. 별 수, 라이선스 SPDX, 마지막 올림, 실측 글꼴, 공모의 주최와 상금 같은 것을 `{label, value}` 16개까지 둡니다. 화면은 근거 링크나 확인 결과가 하나라도 붙으면 「사실과 근거」, 아니면 「직접 읽은 값」으로 보입니다.
- `readme`: README 인용과 원문 대조 결과 `{quote, url, matched}`입니다. 없으면 `null`입니다. 화면은 「README에 적힌 것」으로 보입니다.
- `take`: AI가 쓴 `{where, how, gain, cost, risk}`입니다. 다섯 열쇠가 모두 있어야 하고 빈 글은 됩니다. 화면은 「가져올 것」으로 보이고 빈 줄은 그리지 않습니다. 사실 칸과 섞지 않습니다. 수집 서버는 수집 카드의 「왜 우리에게」를 `gain`에 넣고 나머지는 빈 글로 둡니다.
- `collectedAt`, `firstSeenAt`은 `YYYY-MM-DD`입니다. 링크는 http와 https만 받습니다. 그림 칸은 없습니다.

버전 2 판의 줄에는 아래 칸을 더할 수 있습니다. 모두 선택이고, 버전 1 판의 줄에 오면 400입니다.

| 칸 | 꼴 | 화면 |
|---|---|---|
| `summary` | 600자까지 | 제목 아래 요약 한 단락 |
| `foundBy` | 이름 4개까지, 하나에 24자 | 「찾은 곳」. `gpt`, `grok`, `gemini`는 GPT, 그록, Gemini로 보이고, 그 밖의 이름은 받은 그대로 보입니다 |
| `deadline` | 실제 있는 날 `YYYY-MM-DD`(한국 날짜) | 머리의 D-n, 「오늘 마감」, 「○월 ○일 마감 지남」. 사흘 안이면 강조합니다. 공모전 칸의 정렬 열쇠입니다 |
| `screen` | `{status, reason, by, at}` 네 열쇠 모두. `status`는 `pass`, `filtered`, `pending`, `expired`. `reason`은 한 줄 200자, `by`는 한 줄 40자(둘 다 빈 글 가능), `at`은 시각 | 「판정」 또는 「걸러진 까닭」과 매긴 이. `filtered`와 `expired`는 저마다의 보기로 갑니다 |
| `group` | `{count, others}`. `count`는 같은 것이 함께 나온 **다른** 곳의 수(1~99), `others`는 그 가운데 5개까지 `{url, source}`(`url` 필수, `source` 80자) | 「함께 나온 곳 N」과 링크, 링크보다 수가 많으면 「외 N곳」 |
| `facts[i].source` | http 또는 https 주소 | 사실 옆 「근거」 링크 |
| `facts[i].check` | `확인됨`, `인용 없음`, `열리지 않음`, `확인 못 함` | 확인됨, 원문에 없음, 열리지 않음, 확인 못 함 표시 |

- 공모의 주최는 `label`이 `주최`인 사실로 보냅니다. 화면은 그 값을 카드 머리에 「주최 ○○」로 보이고 사실 목록에서는 뺍니다.
- 시각(`screen.at`, 판의 `generatedAt`, 소식 문서의 시각)은 `2026-12-03T10:30:00Z`나 `2026-12-03T19:30:00+09:00`처럼 시간대가 붙은 ISO 8601이고, 서버는 UTC `Z` 꼴로 바꿔 둡니다. 세션 길(PC)의 `generatedAt`은 1판처럼 `Z` 꼴만 받습니다.

## 판단 전

「판단 전」 수는 판단이 없고 `screen.status`가 `filtered`나 `expired`가 아닌 줄의 수입니다. `screen`이 없는 1판 줄도 셉니다. 걸러진 카드를 살려도(판단을 남겨도) 이 수는 바뀌지 않습니다. 처음부터 세지 않았기 때문입니다. 요약(`GET /api/collected`)의 `undecided`와 서랍의 수, 칸 이름 옆의 수가 모두 이 값입니다.

## 세션 경로(지금 그대로)

| 경로 | 하는 일 |
|---|---|
| `GET /api/collected` | 칸 여섯의 요약 `{sections:[{section, label, ready, generatedAt, receivedAt, count, undecided}], status}`. `status`는 소식 문서에 `receivedAt`을 붙인 것이고, 아직 없으면 `null`입니다 |
| `GET /api/collected/<칸>` | 그 칸의 줄에 판단 `{status, note, decidedAt}`을 붙여 돌려줍니다. `canDecide`는 판을 올린 세션이면 거짓입니다 |
| `POST /api/collected/<칸>/snapshot` | `{version:1, generatedAt, rows}`. 판을 통째로 갈아 끼웁니다. 저장된 판보다 먼저 읽은 판과, 같은 때인데 내용이 다른 판은 받지 않습니다. 수집 서버가 2판을 올린 칸은 403 `SYNK_COLLECTED_SERVER_SECTION`입니다. 답은 `{stored, changed, decisions:[{id, status}]}`입니다 |
| `POST /api/collected/<칸>/decision` | `{id, status, note?}`. 판에 있는 줄만 고릅니다. `status:''`는 판단을 지웁니다. 판을 올린 세션은 403입니다 |
| `GET /api/collected/contest-map` | 공모 지도 `{ready, generatedAt, receivedAt, map}`. 아직 없으면 `{ready:false, generatedAt:null, receivedAt:null, map:null}`입니다 |
| `POST /api/collected/contest-map` | 공모 지도 한 판(아래 「공모 지도」)을 통째로 바꿉니다. 본문 1,000,000바이트까지. 판단을 남긴 세션은 403 `SYNK_COLLECTED_DECIDER`, 올린 세션은 판 올리기와 같이 판단을 쓰지 못합니다. 더 오래된 판과 같은 때인데 내용이 다른 판은 받지 않습니다. 답은 `{stored, changed, contentHash, receivedAt}`입니다 |

모든 경로가 관리자만입니다. 디자인과 개발 직무에 열 때는 서버 읽기 검사와 체험 차단을 함께 넣습니다. 체험(데모) 요청과 주소 뒤 쿼리는 거절합니다. POST는 같은 출처와 세션의 CSRF 토큰을 요구하고, 본문을 읽은 뒤 세션이 그대로인지 다시 봅니다. 1판은 200줄 · 본문 1,000,000바이트, 수집 서버 2판은 300줄 · 본문 1,500,000바이트, 판단 본문은 4,000바이트까지입니다. 칸마다 판단이 있는 줄은 3,000개까지입니다. 판단은 브라우저가 스스로 붙이는 `Sec-Fetch-Site: same-origin`이 있는 요청만 받습니다. PC 수집 도구(Node)는 이 머리말을 보내지 않아 어느 세션으로도 판단을 쓰지 못합니다.

## 공모 지도

자동화 서버가 하루 세 번 올리는 한 판입니다. 저장은 `documents` 표의 `collectedContestMap` / `latest` 한 문서이고 `{version:1, generatedAt, receivedAt, receivedBy, contentHash, map}`을 둡니다. 판 꼴은 `contestMapDoc`이 봅니다. 열쇠는 정확히 아래 여덟이고 모르는 열쇠는 400입니다.

- `version` 1, `generatedAt` UTC Z 시각(지금보다 5분 넘게 앞서면 안 됨), `asOf` 한 줄 40자, `today` 날짜.
- `summary`: `prep, wait, win, end, overdue, open, aiVideo, shift, recommended` 아홉 수(0~100,000).
- `topPicks` 10개까지: `id, name, fullName, track(AI 영상 | SHIFT · AI), deadline('' | 날짜), deadlineText, url('' | http(s)), score(0~100), reasons(12개), summary, prizeManwon, awardCount, participationReward, eligibility(한 줄 20자), urgent`.
- `board` 300개까지: `id, name, fullName, stage(준비 중 | 결과 기다림 | 선정 | 안 됨 | 접음), kind, aiVideo, deadline('' | 날짜 | 날짜와 시:분), owner, result, next`(`result`와 `next`는 `null` 또는 `{date, text}`). 같은 `id` 두 번 금지.
- `open` 500개까지: `id, name, fullName, track(AI 영상 | SHIFT · AI | 영상 | 기타 공모), deadline, deadlineText, url, unverified, eligibility(됨 | 확인 필요 | 확인 전), foundBy(6개), score, recommended, urgent, reasons, basis(600자), paidToolRequired, onsiteRequired, prizeManwon, awardCount, participationReward, entryLimit`와 선택 `deadlineChanged, paidToolQuote`. 같은 `id` 두 번 금지.

화면은 공모전 칸의 다섯째 보기 「공모 지도」에서 「지금 할 만한 공모 추천」(위 다섯), 「진행 현황」(준비 중, 결과 기다림, 선정, 끝남, 결과 확인 필요. 결과 기다림 목록은 접어 둠), 「낼 수 있는 공모」(추천과 임박, AI 영상, SHIFT · AI, 전체)를 보입니다. 이 보기를 열 때와 새로고침 · 1분 주기 읽기 때 지도를 함께 읽습니다.

## 수집 서버 토큰 길(2판)

세 길 모두 `Authorization: Bearer <토큰>`만 받습니다. 시스템 건강(`rsi-health-routes.mjs`)의 토큰 길과 같은 꼴입니다.

| 경로 | 보내는 것 | 받는 것 |
|---|---|---|
| `POST /api/collected/<칸>/push` | `{version:2, generatedAt, rows}`(1,500,000바이트까지) | `{stored, changed, contentHash, receivedHash, decisions:[{id, status, note, decidedAt}]}` |
| `GET /api/collected/<칸>/decisions` | 본문 없음 | `{section, decisions:[{id, status, note, decidedAt}]}` |
| `POST /api/collected/status` | 소식 문서 그대로(65,536바이트까지) | `{stored:true, receivedAt}` |

- `push`: 판을 통째로 갈아 끼웁니다(세션 길과 같은 규칙). 저장된 판보다 먼저 만든 판과, 같은 때인데 내용이 다른 판은 받지 않고 `stored:false`입니다. `contentHash`는 처리한 뒤 그 칸에 서 있는 판의 해시이고, `receivedHash`는 이번에 받은 줄의 해시입니다. 수집 서버는 **`stored===true`이고 `contentHash===receivedHash`일 때만** 보낸 것으로 칩니다. 해시 셈법을 서버 밖에 둘 필요가 없습니다. 같은 판을 다시 보내면 `stored:true, changed:false`입니다.
- `decisions`: 그 칸의 사람 판단 전부입니다. `id`는 판의 줄 id 그대로이고, `note`는 메모가 없으면 빈 글, `decidedAt`은 판단한 때입니다. 「안 씀」 까닭 단추의 글(`자격 안 됨`, `이 출처 빼기`, `이 주제 빼기`)이나 「기타」에 쓴 글이 `note`로 옵니다. 판 밖으로 나간 줄의 판단도 옵니다.
- `status`: 소식 문서를 꼴대로 검사해 통째로 바꿔 둡니다. 늦게 도착한 앞 문서도 그대로 덮으니 차례대로 보냅니다. `jobs`와 `outbox`에는 토큰이 맡은 칸만 나와야 하고, 맡지 않은 칸이 하나라도 있으면 403 `SYNK_COLLECTED_PUSH_SECTION`으로 통째로 받지 않습니다.

공통 규칙입니다.

- 토큰 설정이 없거나 꼴이 틀리면 세 길 모두 없는 주소(404 `SYNK_COLLECTED_NOT_FOUND`)입니다.
- 쿠키 머리말이 실려 오면(빈 쿠키도) 맞는 토큰이어도 403 `SYNK_COLLECTED_TOKEN_ONLY`입니다. 회사 로그인 쿠키로는 어떤 경우에도 쓰지 못합니다. CSRF는 없습니다.
- 토큰이 없거나 틀리면 401 `SYNK_COLLECTED_PUSH_TOKEN`입니다. 토큰 원문(공백 없는 ASCII 32~512자)의 sha256을 설정한 해시와 상수 시간으로 견줍니다. 토큰을 먼저 보므로, 틀린 토큰에는 칸이 묶였는지 알려 주지 않습니다.
- 모르는 칸은 대문자나 하이픈이 섞여도 404, 묶이지 않은 칸은 403 `SYNK_COLLECTED_PUSH_SECTION`입니다. 주소 뒤 쿼리는 400, 맞지 않는 방법은 405, 체험 요청은 403, 조회에 본문이 붙으면 400입니다.
- 토큰은 본문을 읽기 전과 읽은 뒤에 두 번 봅니다. 읽는 사이에 설정 파일이 바뀌어 토큰이 맞지 않게 되면 받지 않습니다. 한 번 볼 때는 토큰과 칸(소식 문서는 그 안의 칸들)을 같은 설정 한 판으로 봅니다. 따로 읽으면 그 사이에 설정이 바뀔 때 옛 토큰이 새 설정의 칸을 얻을 수 있어서입니다.
- 이 길로는 판단을 쓰지 못합니다. `/decision`과 `/snapshot`은 토큰만으로 부르면 사람 세션을 먼저 보므로 401입니다. 판 본문에 판단을 실으면 모르는 열쇠라 400입니다.
- 서버가 본문을 다 읽기 전에 거절하면(쿠키, 토큰, 칸, 1.5MB 초과의 413) 큰 판을 보내던 쪽에는 답 대신 연결 끊김으로 보일 수 있습니다. 그러니 5분마다 하는 `GET decisions`로 토큰과 칸을 먼저 확인하고 큰 판을 보냅니다.
- 답은 모두 `Cache-Control: no-store`입니다.

### 토큰 길 설정

토큰 원문은 수집 서버에만 둡니다. 회사 서버에는 원문의 sha256(소문자 64자리)만 둡니다. 해시는 `printf '%s' "$TOKEN" | sha256sum`으로 만듭니다.

1. 환경변수 `SYNK_COLLECTED_PUSH_TOKEN_SHA256`(64자리 hex)와 `SYNK_COLLECTED_PUSH_SECTIONS`(쉼표로 나눈 칸 이름) 가운데 하나라도 값이 있으면 그것만 씁니다. 시험과 다른 배치용입니다. 모르는 칸 이름은 버리고, 해시 꼴이 틀리면 꺼집니다.
2. 없으면 앱이 실제로 연 저장소 폴더의 `collected-push.json`을 읽습니다. 저장소 폴더는 `createCompanyApp`에 준 `dataDir`이고, 주지 않았으면 `SYNK_COMPANY_DATA`, 그것도 없으면 서버 옆 `data` 폴더입니다. `dataDir`을 따로 준 앱은 `SYNK_COMPANY_DATA`가 다른 폴더를 가리켜도 그 폴더의 설정을 읽지 않습니다. 주 노드에서는 컨테이너의 `/data/collected-push.json`, 곧 호스트의 `COMPANY_VOLUME_DIR/collected-push.json`(보통 `/srv/synk/company/collected-push.json`)입니다.
3. 그 파일도 없으면, 운영 컨테이너(`NODE_ENV=production`과 `SYNK_COMPANY_DATA=/data`가 둘 다 있고 앱이 실제로 연 저장소도 `/data`일 때. `Dockerfile`과 `deploy/compose.yaml`이 둘 다 이 값을 둡니다)는 판에 실린 설정 `COLLECTED_PUSH_BUNDLED`(`collected.mjs`)를 씁니다. 수집 서버 토큰의 해시와 칸 넷(contest · content · info · benchmark)만 담았습니다. 토큰 원문은 무작위 32바이트라 해시에서 되찾을 수 없으므로 공개 저장소에 두어도 됩니다. 토큰을 바꾸면 이 줄을 고쳐 판을 올리거나, 자료 폴더에 파일을 두어 바로 덮습니다. 자료 폴더 파일의 꼴이 틀리면 판에 실린 설정으로 물러나지 않고 꺼집니다. 표시가 하나뿐이거나 다른 저장소를 연 앱, 곧 로컬 실행기(`launch.mjs`는 자기 `data` 폴더를 `SYNK_COMPANY_DATA`로 줍니다)와 `dataDir`을 따로 준 앱, 시험은 꺼진 채입니다.

```json
{"version":1,"tokenSha256":"<64자 소문자 hex>","sections":["contest","content","info","benchmark"]}
```

- 꼴은 정확히 이 세 열쇠입니다. `version`은 1, `sections`는 칸 여섯의 부분집합이고 겹치면 안 됩니다(빈 목록이면 소식 문서만 올릴 수 있습니다). 맨 앞의 BOM은 떼고 읽습니다.
- **주 노드의 `/etc/synk/company.env`에 넣지 않습니다.** 그 파일은 판의 `node.json` envFiles sha256으로 묶여 있어(`deploy/ha/node-host.py`의 `ENV_CHANGED`), 손으로 줄을 더하면 판을 되돌릴 때 컨테이너가 기동 검사에서 막힙니다.
- 일반 파일만 읽습니다. 심볼릭 링크와 폴더, 65,536바이트를 넘는 파일은 거절합니다. 확인한 뒤 여는 사이에 FIFO 같은 특수 파일로 바뀌어도 쓰는 쪽을 기다리지 않고 열어 바로 거절하므로, 서버가 그 자리에서 멈추지 않습니다. 컨테이너 사용자(`node`)가 읽을 수 있게 자료 폴더의 다른 파일과 같은 주인으로 두고, 다른 사용자는 읽지 못하게 합니다. 담긴 것은 해시뿐이라 백업에 들어가도 토큰이 새지 않습니다.
- 요청마다 다시 읽지 않습니다. 파일 번호, 크기, 고친 때, 바뀐 때(ctime), 권한, 주인이 바뀌었을 때만 다시 읽으므로, 서버를 다시 켜지 않고 토큰과 칸을 바꿀 수 있습니다. 바꾼 다음 요청부터 새 해시가 맞습니다. 고친 때를 그대로 돌려놓고 덮어써도 바뀐 때가 달라져 다시 읽고, 읽기 권한을 거두면 다음 요청에서 읽지 못해 꺼집니다.
- 파일이 없으면 기록 없이 판에 실린 설정을 씁니다(3번). 꼴이 틀리거나 읽지 못하면 꺼지고 서버 기록(표준 오류)에 한 줄을 남깁니다: `SYNK_COLLECTED_PUSH_FILE_INVALID <틀린 칸>`, `SYNK_COLLECTED_PUSH_FILE_NOT_REGULAR`, `SYNK_COLLECTED_PUSH_FILE_TOO_BIG`, `SYNK_COLLECTED_PUSH_FILE_UNREADABLE <코드>`. 해시와 칸 값은 적지 않고, 같은 상태가 이어지면 한 번만 적습니다.

## 수집 서버 소식 문서

수집 서버가 5분마다 `POST /api/collected/status`로 올립니다. 열쇠는 모두 있어야 하고 모르는 열쇠는 400입니다. 시각은 앞의 ISO 꼴이고 `null`이라고 적은 곳만 `null`이 됩니다.

```text
{
  version: 1,
  generatedAt: 시각,
  lanes: { gpt?|grok?|docs?|muse?: { state: 'idle'|'running'|'stopped', job: 80자|null, since: 시각|null, stopReason: 한 줄 200자|null } },
  jobs: [ 60개까지 { id: 80자, section: 칸 여섯 가운데, who: 'gpt'|'grok'|'gemini'|'muse', scheduledAt: 시각, deadlineAt: 시각,
          startedAt: 시각|null, finishedAt: 시각|null, result: 'ok'|'empty'|'failed'|'skipped'|'late'|'pending',
          newCards: 정수, code: 80자|null } ],
  quotas: { gpt?: { weeklyUsedPct: 수|null, at: 시각|null }, grok?: { billedUsd: 수|null, at: 시각|null },
            muse?: { windowUsedPct: 수|null, weeklyUsedPct: 수|null, at: 시각|null } },
  screen: { pendingJudge: 정수, lastRunAt: 시각|null },
  outbox: { <칸>?: { pendingSince: 시각|null, lastOkAt: 시각|null, failures: 정수 } },
  alerts: [ 20개까지 { code: 80자, at: 시각, detail: 한 줄 200자 } ]
}
```

- `lanes`, `quotas`, `outbox`는 정해진 이름 가운데 있는 것만 보내도 됩니다.
- 수와 정수는 모두 0에서 1,000,000 사이입니다. `id`, `job`, `code`는 줄바꿈 없는 이름입니다.
- `generatedAt`이 서버 시각보다 5분 넘게 앞서면 400입니다.
- 화면은 `jobs`와 `outbox`에 칸이 나오는 칸을 수집 서버가 맡은 칸으로 보고, 그 칸 머리에 「수집 상태」 한 줄을 그립니다. 그래서 토큰이 맡지 않은 칸이 나온 문서는 받지 않습니다(403).
- 막힌 회차의 `code`는 앞 낱말로 쉬운 말을 고릅니다: `login`(로그인이 풀렸어요), `quota`(사용량이 바닥났어요), `timeout`(시간 안에 끝나지 않았어요), `format`(받은 답을 읽지 못했어요), `billing`(요금이 나갈 수 있어 멈췄어요), `network`(연결이 끊겼어요), `missed`(예약이 돌지 않았어요), `model`(이 계정으로 쓸 수 없는 모델이에요), `config`(수집 서버 설정을 고쳐야 해요), `step`(정해 둔 단계 안에 끝내지 못했어요). `login-expired`처럼 뒤에 붙여도 됩니다. 그 밖의 코드는 「까닭은 수집 서버 기록에 있어요」로 보입니다.
- 결과가 없던 회차도 `result:'empty', newCards:0`으로 남깁니다. 화면이 「돌았어요, 새 카드는 없어요」로 보입니다.

## 화면

주소는 `/?tab=collected`입니다. 「도구」 서랍의 관리자 묶음에서 「공유한 게시물」 아래 「수집 자료」로 엽니다. 서랍과 칸 이름 옆에는 「판단 전」 수만 보입니다.

- **칸 여섯**: 공모전과 지원사업부터 오픈소스와 도구까지. 처음 여는 칸은 공모전과 지원사업입니다.
- **수집 상태**: 수집 서버가 맡은 칸의 머리에 도구마다 오늘(한국 날짜) 회차를 한 마디로 보입니다. 예를 들면 「GPT 10:30에 돌았어요, 새 카드 3장. 다음은 19:30」, 「그록 11:00 회차를 못 마쳤어요. 로그인이 풀렸어요」, 「Gemini 19:30 예정」입니다. 오늘 잡힌 회차가 없으면 「오늘은 이 칸에 잡힌 수집이 없어요.」입니다. 소식 문서를 받은 지 30분이 넘으면 회차 줄 대신 「수집 서버 소식이 끊겼어요. 마지막 소식은 N분 전에 왔어요.」를 보입니다. PC가 올리는 칸은 지금처럼 나흘 넘게 새 판이 없을 때 알립니다.
- **보기 넷**: 새로 들어옴(판단이 없고 걸러짐과 지남이 아닌 카드, 기본), 판단함, 걸러짐, 지남. 보기 단추마다 수가 붙습니다. 칸을 바꾸면 새로 들어옴부터 보입니다. 공모전 칸에만 다섯째 「공모 지도」가 있습니다(위 「공모 지도」).
- **차례**: 공모전 칸은 다가오는 마감이 가까운 순, 그다음 지난 마감이 최근인 순, 마감이 없는 카드는 끝입니다. 나머지 칸은 처음 본 날이 늦은 순, 같으면 수집한 날이 늦은 순입니다.
- **카드**: 마감(D-n), 출처, 주최, 수집한 날, 처음 본 날, 판단 표시가 머리에 있고, 제목, 원본 링크, 요약, 「가져올 것」, 「사실과 근거」(확인 결과와 근거 링크) 또는 「직접 읽은 값」, 「README에 적힌 것」, 그리고 찾은 곳, 판정과 까닭, 함께 나온 곳이 이어집니다.
- **판단**: 「써 볼 것, 써 봄, 보류」는 누르면 바로 남습니다. 「안 씀」은 누르면 까닭 줄(자격 안 됨, 이 출처 빼기, 이 주제 빼기, 기타)이 먼저 열리고, 까닭을 고르면 판단과 그 글이 메모로 한 번에 남습니다. 「기타」는 한 줄을 써서 남기고, 비워 두면 까닭 없이 「안 씀」만 남습니다. 다른 판단으로 바꾸면 까닭 단추 글은 따라가지 않고, 직접 쓴 메모는 따라갑니다.
- **보기 옮김**: 고른 카드가 지금 보기에서 빠지면 어디로 갔는지 알림을 띄우고(예: 「써 볼 것」으로 골랐어요. 판단함에서 다시 볼 수 있어요.), 키보드 초점은 다음 카드로 갑니다.
- **살리기**: 걸러진 카드에는 까닭과 함께 「아깝다면 살려 두세요」와 「써 볼 것, 보류」 두 단추만 있습니다. 고르면 판단함으로 갑니다.
- 판을 올린 연결로 열면 고를 수 없다고 알립니다. 판이 아직 없으면 그 칸을 누가 언제 채우는지 알립니다.

## 파일

`collected.mjs`(서비스, 토큰 설정 읽기), `collected-routes.mjs`(세션 길 넷과 공모 지도, 토큰 길 셋), `collected.test.mjs`(시험 36, FIFO 시험 하나는 리눅스와 macOS에서만 돕니다), 화면 `public/collected.js`, `public/collected.css`와 `collected-client.test.mjs`(시험 31). `server.mjs`에는 선택 기능 묶음 한 줄, 경로를 만드는 한 줄(토큰 길 설정은 이 앱이 연 저장소 폴더에서 읽음), `/api/collected` 갈래 한 줄, 정적 파일 한 줄이 있습니다. 셸은 `index.html` 두 줄, `app.js`의 화면 표와 관리자 막기와 로그인 뒤 다시 고르기, `workspace.js`의 관리자 묶음 단추와 「더보기」 줄, `workspace-access.js`의 관리자만 보기입니다. 환경변수 자리는 `cloud.env.example`에 있습니다.
