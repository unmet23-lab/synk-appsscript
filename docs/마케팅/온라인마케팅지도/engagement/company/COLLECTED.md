# 수집 자료 — Workspace 「수집」 칸의 서버 계약

워크스페이스 「수집」에서 바깥에서 모은 정보를 디자인 참고 · 오픈소스 · 공모전 칸으로 나눠 봅니다. 사람이 「써 볼 것 · 써 봄 · 보류 · 안 씀」을 남기면 다음 수집이 그 판단을 읽습니다.

2026-12-01 유호님 말씀: 「디자인사이트 … 고정적으로 수집해서 SYNK WORKSPACE에 업데이트되게」, 「수집되는 정보를 분리해서 적용해야 활용이 쉬울것같아」, 「오픈소스 조사도 분리해서 제대로 확인하고 활용하기 편하게 바꿔」. 설계와 Fable 설계 검토는 [수집 자료 설계](../../../../디자인/수집자료_워크스페이스_20261201/설계.md)에 있습니다.

## 자료의 길

공유한 게시물([TIP-SHARES.md](TIP-SHARES.md))과 같은 「판 통째 올리기」입니다.

- PC 수집 도구는 작업실 자동화 자격으로 로그인합니다(`tools/작업실예약.js`의 `connect`). 칸마다 판 하나를 통째로 올리고, 회차 끝에 로그아웃합니다.
- 서버는 칸마다 최신 판만 둡니다. 이력과 「본 것」은 PC의 `본것.json`이 갖습니다. 서버에 쌓이는 것은 사람의 판단뿐입니다.
- 남의 재료는 회사 서버로 옮기지 않습니다. 화면 캡처와 원문은 PC 보관함에 두고, 서버에는 원본 링크와 실측 값, PC 보관함 경로만 올립니다.

## 저장

기존 `documents` 표의 두 종류라 스키마가 바뀌지 않습니다.

- `collectedItems`/`<칸>`: `{version, section, generatedAt, receivedAt, receivedBy, contentHash, rows}`. 칸은 `design` · `opensource` · `contest`입니다.
- `collectedItems`/`pushers`: `{sessions:[{hash, until, at}]}`. 판을 올린 로그인 세션입니다. 이 세션은 판단을 쓰지 못합니다.
- `collectedItems`/`deciders`: 모양이 같습니다. 판단을 쓴 로그인 세션입니다. 지우기도 판단입니다. 이 세션은 판을 올리지 못합니다.
- 두 목록의 막는 기간과 정리 규칙은 공유한 게시물의 [세션으로 가르는 규칙](TIP-SHARES.md#pusher-sessions)과 같습니다.
- `collectedDecisions`/`<칸>:<출처 열쇠 해시 40자>`: `{section, id, status, note, decidedAt, decidedBy}`. 줄이 판 밖으로 나가도 남습니다. 그래야 「안 씀」을 다시 추천하지 않습니다. 지우기는 문서를 지웁니다. 판 밖 줄의 판단도 지울 수 있습니다.
- 세션의 종류는 첫 행동으로 굳습니다. 그래서 「올리기 전에 쓴 판단」이 없습니다. 도구 세션이 잘못 판단을 쓰면 그 세션의 올리기가 403이 됩니다. 화면에 「나흘 넘게 새 판이 오지 않았어요」가 떠서 드러납니다. 브라우저 화면은 판을 올리지 않습니다.
- 한계: 도구가 브라우저 머리말을 일부러 꾸며 세션 A로 판단하고 세션 B로 올리면 서버가 가를 수 없습니다. 같은 관리자 계정을 쓰기 때문입니다. PC 도구는 올릴 때마다 새로 로그인하고, 판단 경로를 부르지 않으며, 끝나면 로그아웃합니다.

줄 하나는 `{id, title, url, source, collectedAt, firstSeenAt, facts, readme, take, reviewers, localPath}`입니다.

- `facts`: 기계가 읽은 값입니다. 별 수, 라이선스 SPDX, 마지막 올림, 실측 글꼴 같은 것을 `{label, value}` 16개까지 둡니다. 화면은 「직접 읽은 값」으로 보입니다.
- `readme`: README 인용과 원문 대조 결과 `{quote, url, matched}`입니다. 없으면 `null`입니다. 화면은 「README에 적힌 것」으로 보입니다.
- `take`: AI가 쓴 `{where, how, gain, cost, risk}`입니다. 화면은 「가져올 것」으로 보입니다. 사실 칸과 섞지 않습니다.
- `collectedAt` · `firstSeenAt`은 `YYYY-MM-DD`입니다. 링크는 http와 https만 받습니다. 그림 칸은 없습니다.

## 경로

| 경로 | 하는 일 |
|---|---|
| `GET /api/collected` | 칸 셋의 요약 `{section, label, ready, generatedAt, receivedAt, count, undecided}` |
| `GET /api/collected/<칸>` | 그 칸의 줄에 판단을 붙여 돌려줍니다. `canDecide`는 판을 올린 세션이면 거짓입니다 |
| `POST /api/collected/<칸>/snapshot` | `{version:1, generatedAt, rows}`. 판을 통째로 갈아 끼웁니다. 저장된 판보다 먼저 읽은 판은 받지 않습니다. 답에 그 칸의 판단 `{id, status}`를 모두 실어 줍니다 |
| `POST /api/collected/<칸>/decision` | `{id, status, note?}`. 판에 있는 줄만 고릅니다. `status:''`는 판단을 지웁니다. 판을 올린 세션은 403입니다 |

판 1은 모든 경로가 관리자만입니다. 디자인 · 개발 직무에 열 때는 서버 읽기 검사와 체험 차단을 함께 넣습니다. 체험(데모) 요청과 주소 뒤 쿼리는 거절합니다. POST는 같은 출처와 세션의 CSRF 토큰을 요구하고, 본문을 읽은 뒤 세션이 그대로인지 다시 봅니다. 판은 200줄, 본문은 1,000,000바이트, 판단 본문은 4,000바이트까지입니다. 칸마다 판단이 있는 줄은 3,000개까지입니다. 판단은 브라우저가 스스로 붙이는 `Sec-Fetch-Site: same-origin`이 있는 요청만 받습니다. PC 수집 도구(Node)는 이 머리말을 보내지 않아 어느 세션으로도 판단을 쓰지 못합니다.

## 파일

`collected.mjs`(서비스), `collected-routes.mjs`(경로), `collected.test.mjs`(시험 12), 화면 `public/collected.js` · `public/collected.css`와 `collected-client.test.mjs`(시험 9). `server.mjs`에는 선택 기능 묶음 한 줄, 경로를 만드는 한 줄, `/api/collected` 갈래 한 줄, 정적 파일 한 줄을 더했습니다. 셸은 `index.html` 두 줄, `app.js`의 화면 표 · 관리자 막기 · 로그인 뒤 다시 고르기, `workspace.js`의 관리자 묶음 단추와 「더보기」 줄, `workspace-access.js`의 관리자만 보기입니다.

## 화면

주소는 `/?tab=collected`입니다. 「도구」 서랍의 관리자 묶음에서 「공유한 게시물」 아래 「수집 자료」로 엽니다. 판단 전 줄이 있으면 그 수를 보입니다. 칸 고르기(디자인 참고 · 오픈소스 · 공모전)와 판단 거르기(전체 · 판단 전 · 네 판단)가 있습니다. 카드는 「가져올 것」 · 「직접 읽은 값」 · 「README에 적힌 것」 차례이고, 아래에 네 판단 단추와 메모 · 판단 지우기가 있습니다. 나흘 넘게 새 판이 없으면 PC 수집이 멈췄는지 보라고 알립니다.
