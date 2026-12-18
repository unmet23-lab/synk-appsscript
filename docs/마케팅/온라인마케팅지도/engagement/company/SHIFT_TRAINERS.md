# ACADEMY 강사: Workspace 강사 명부와 모집 공고(1판)

2026-12-18 유호님 말씀: 「우리 synk workspace에 우리 synk shift 강사 리스트랑 강사 정보를 상세하게 적는 회사 관리체계의 기능이 있어야할것같아. 그리고 강사 모집하는 정보 수집과정을 고도화해서 … 국내에 강사 모집하는정보 workspace 같은 공간에 매일 최신 업데이트되게 해줄수있어?」

이 문서는 워크스페이스 「ACADEMY 강사」(`/?tab=trainers`)의 서버 계약과 화면을 적는다. 무엇을 왜 만드는지와 수집 서버 쪽 일은 [강사 관리와 모집 공고 설계](../../../../SHIFT/강사관리와_모집공고_설계_20261218.md)가 정본이고, 모집 공고 판의 길은 [수집 자료](COLLECTED.md)의 일곱째 칸 `lecturer`가 정본이다.

## 누가 여는가

- 회사 관리자만 연다. 강사 연락처와 강사료가 있어서다. 직원은 메뉴 줄이 없고, 바로 가는 주소(`/?tab=trainers`)로 와도 강사 화면이 열리지 않으며, Ctrl K에도 강사 항목이 없다. 서버도 403 `SYNK_TRAINERS_ADMIN`으로 막는다.
- 체험 화면(`?demo=1`)에서는 관리자라도 열지 않는다. 화면 관문은 `public/workspace-access.js`, 서버 관문은 `shift-trainers-routes.mjs`이고 둘이 같은 규칙이다. 서버는 `X-Synk-Demo: 1` 머리, 주소의 `demo`, 체험 요청 표시 중 하나라도 있으면 403 `SYNK_TRAINERS_DEMO`를 낸다.
- 강사 정보는 회사 서버에만 둔다. 수집 서버나 바깥 AI로 보내지 않고, 모집 공고와 견주는 일도 브라우저 안에서만 한다. 공개 저장소의 시험과 화면 확인은 합성 강사만 쓴다.

## 저장

| 종류 / id | 내용 |
|---|---|
| `shiftTrainers` / `tr_` + 16자 | 강사 한 사람. 한 사람이 문서 하나라 아주 지우기가 문서 하나를 지우는 일로 끝난다 |
| `shiftTrainerCreates` / `<사용자 id>:<requestId>` | 새 강사 만들기의 멱등 기록 `{key, itemId, fingerprint, createdAt}`. 같은 요청을 다시 보내면 같은 강사를 200으로 돌려주고, 같은 requestId에 다른 내용이면 409 `SYNK_TRAINERS_REQUEST_REUSED`다. 강사를 아주 지우면 `{key, deleted, deletedAt}`만 남겨 이름과 연락처가 남지 않게 하고, 그 requestId로 다시 만들면 410 `SYNK_TRAINERS_GONE`이다 |

한도는 강사 300명(보관한 강사 포함), 문서 하나 64KB, 링크 6, 강의 이력 200, 평가 100이다. 넘으면 400이고, 300명이 차면 끝난 강사를 아주 지우라고 알린다. 보관해도 자리는 비지 않고, 되살리기는 수가 바뀌지 않으니 한도에 걸리지 않는다.

편집 칸은 `name, stage, kind, cohort, phone, email, homeRegion, regions, subjects, audiences, feeWish, feeNote, availability, career, credentials, links, history, evaluations, nextAction, consent, consentAt, note`이고 값의 범위와 뜻은 설계 문서 3절의 표를 따른다. 서버 칸 `id, revision, archived, createdAt, updatedAt, createdBy, updatedBy`는 본문에 있어도 읽지 않는다. 화면이 가진 문서를 그대로 보내도 되고, 새 강사는 늘 보관하지 않은 판 1로 생긴다.

## 경로

모두 관리자 세션이다. 쓰기는 같은 출처와 CSRF를 보고, 답은 `Cache-Control: no-store`다.

| 경로 | 본문 | 답 |
|---|---|---|
| `GET /api/shift-trainers` | 없음 | `{items, archivedCount, total, limit, options}`. `items`는 보관하지 않은 강사다. `?archived=1`이면 보관한 강사만 준다. 그 밖의 주소 글은 400 |
| `POST /api/shift-trainers` | `{requestId(UUID), trainer}` | 새로 만들면 201, 같은 요청의 재전송이면 200. `{item, created}` |
| `PUT /api/shift-trainers/<id>` | `{revision, trainer}` | `{item}`. `trainer`에 편집 칸이 하나라도 빠지면 400이다(일부만 보내 나머지가 비는 일을 막는다). 판이 다르면 409 |
| `POST /api/shift-trainers/<id>/archive` | `{revision}` | `{item}`. 이미 보관했으면 그대로 200 |
| `POST /api/shift-trainers/<id>/restore` | `{revision}` | `{item}`. 이미 명부에 있으면 그대로 200 |
| `DELETE /api/shift-trainers/<id>?revision=N` | 없음 | `{removed}`. 보관한 강사만 아주 지운다(아니면 409 `SYNK_TRAINERS_NOT_ARCHIVED`). 주소 글은 `revision` 하나만 받는다 |

409 판 어긋남은 `{error, code:'SYNK_TRAINERS_CONFLICT', current, details:{current}}`로 지금 판을 함께 준다. 화면은 이것으로 쓰던 글을 버리지 않고 최신 판을 옆에 보인다.

오류 코드: `SYNK_TRAINERS_LOGIN`(401), `ADMIN`, `DEMO`, `ORIGIN`(403), `NOT_FOUND`(404), `METHOD`(405), `CONFLICT`, `NOT_ARCHIVED`, `REQUEST_REUSED`(409), `GONE`(410), `INVALID`, `LIMIT`, `TOO_BIG`(400). 앞에 `SYNK_TRAINERS_`가 붙는다.

감사 기록은 `shift-trainer-created`(단계), `shift-trainer-updated`, `shift-trainer-archived`, `shift-trainer-restored`(판), `shift-trainer-deleted`이고, 강사 id만 남긴다. 이름과 연락처는 감사 기록에 적지 않는다.

## 화면

[워크스페이스 클라이언트](../../../../디자인/워크스페이스_클라이언트_20261212/README.md)의 틀(목록, 자세히, 맥락 칸)을 쓰고, 칸마다 따로 스크롤하며 창 전체는 움직이지 않는다. 코드는 `public/shift-trainers.js`와 `public/shift-trainers.css`이고, 탭 등록은 `workspace.js`, `app.js`, `workspace-command.js`, 관문은 `workspace-access.js`에 있다. 탭 둘은 주소의 `section=roster|postings`로 남는다.

- 강사 명부: 왼쪽은 찾기와 거르기(전체, 활동, 양성, 멈춤, 보관)와 단계 묶음 목록, 가운데는 자세히, 1360px 이상에서는 오른쪽 맥락 칸(어울리는 모집 공고, 다음 할 일, 최근 강의)이다. 그보다 좁으면 맥락은 자세히 맨 아래에 붙는다. 편집은 창을 띄우지 않고 자세히 칸이 그 자리에서 입력칸으로 바뀐다. 인정이 끝난 과목이 있으면 줄에 「인정 만료」가 붙는다.
- 모집 공고: 수집 칸 `lecturer`의 판(`GET /api/collected/lecturer`)을 그대로 읽는 다른 보기다. 보기는 새로 들어옴, 판단함, 걸러짐, 지남 넷이고, 묶음은 다가오는 마감, 상시 모집(마감 날짜 없음), 정정 공지(마감 없이 `바뀐 점`만 있는 취소 · 조기 마감 · 분야 추가 공지), 지난 마감이다. 정정 공지는 열린 모집인지 가를 수 없어 강사 견주기에서 뺀다. 판단은 수집 자료와 같은 길(`POST /api/collected/lecturer/decision`)로 보내고 `expectedDecidedAt`을 함께 보낸다. 판단을 바꿀 때는 수집 자료 화면과 같은 규칙으로 적어 둔 메모를 함께 보낸다(「안 씀」의 까닭 단추 글은 옮기지 않는다). 서버는 메모를 받지 못하면 빈 메모로 저장하기 때문이다. 이미 고른 판단을 다시 누르면 아무것도 보내지 않는다. 판의 줄은 그대로 보이기만 하고, 정정 공고를 묶거나 고치는 규칙은 수집 쪽 설계가 정한다.
- 글쇠: J와 K로 줄 이동, `/` 찾기. 명부에서는 N 새 강사, E 편집, Ctrl Enter 저장, Esc 취소. 공고에서는 Enter 원문 열기(새 창), 1, 2, 3, 4로 「써 볼 것, 써 봄, 보류, 안 씀」. 한 글자 글쇠는 입력칸, 글 상자, 고르기 칸에 초점이 있을 때와 창이나 메뉴가 열려 있을 때 받지 않는다. Ctrl K 명령창에는 「강사 명부 열기」, 「강사 모집 공고 열기」, 「새 강사 추가」가 있다.
- 오른쪽 클릭 메뉴: 강사는 편집, 단계 바꾸기, 연락처 복사, 보관. 공고는 원문 열기, 판단 넷, 주소 복사.
- 되돌리기: 보관, 단계 바꾸기, 공고 판단은 되돌리기 알림을 띄운다. 공고 판단의 되돌리기는 앞 판단과 그 메모(없었으면 판단 지우기)를 보낸다. 편집 중에 보관을 되돌려도 고른 강사와 편집 칸은 그대로 있다. 아주 지우기는 이름을 보이며 되돌릴 수 없다고 한 번 묻는다.
- 고치던 글 지키기: 편집 중에 다른 줄을 누르거나, J나 K로 옮기거나, 탭을 바꾸거나, 새 강사를 열면 「저장, 버리기, 계속 쓰기」를 묻는다. 창을 닫으려 하면 브라우저가 한 번 묻는다. 저장이 409로 막히면 쓰던 글은 그대로 두고, 바뀐 칸과 최신 판을 보이며 「내 글로 저장」과 「최신 판 불러오기」 중에 고르게 한다.
- 휴대폰(760px 이하): 목록과 자세히를 한 칸씩 오간다. 자세히를 열면 아래 탭 줄을 숨기고 맨 위에서 열며, 맥락(어울리는 모집 공고, 어울리는 강사)은 자세히 맨 아래에 있다. 이 폭에서는 창이 스크롤하므로 목록 자리는 창 기준으로 적어 두었다가 목록으로 돌아오면 되살린다. 글쇠 표시는 감춘다.

### 어울리는 강사 견주기

설계 문서 4절의 표가 정본이다. 화면이 지키는 것만 적는다.

- 세는 강사는 보관하지 않았고 단계가 대표 강사, 활동 중, 배정 후보인 강사다. 양성 중과 후보는 「양성 중」으로 따로 보이고, 쉬는 중과 끝남은 세지 않는다.
- 과목은 공고의 제목, 모집 분야, 요약에 과목 낱말이 있으면 그 과목이다. 강사의 과목 단계는 모두 세되, 인정이 끝난 과목(인정 강사이고 끝나는 날이 지남)으로만 맞는 강사는 세지 않고 「인정 만료」로 따로 보인다.
- 지역은 쉼표, 가운뎃점, 빗금, 「및」으로 나눈 조각마다 시도 열일곱의 별칭으로 읽는다. 「광주」는 그 조각에 「경기」가 있으면 경기, 없으면 광주광역시다.
- 강의 방식에 온라인, 비대면, 화상이 있거나 지역이 「온라인」이면 출강 지역에 온라인이 있는 강사도 맞는다. 「혼합」이면 지역이 맞는 강사와 온라인 강사를 모두 센다. 지역이 없거나 「전국」이면 지역 조건 없이 과목만 본다.
- 맥락 칸 맨 아래에 무엇으로 견줬는지(과목, 지역) 한 줄씩 적는다.

## 시험

- `shift-trainers.test.mjs`: 서버 계약(관리자만, 체험 막음, 만들기 멱등, 서버 칸 무시, 편집 칸 전부 요구, 409에 지금 판, 보관과 되살리기, 아주 지우기와 410, 칸 검사, 64KB와 300명 한도, 감사 기록에 이름 없음, 정적 파일과 묶음 차례).
- `shift-trainers-client.test.mjs`: 견주기(지역 별칭, 광주, 조각 나누기, 온라인과 혼합, 과목 낱말, 인정 만료), 마감 표시와 상시 모집 · 정정 공지, 관문, 편집 칸 왕복, 메모 칸 글쇠, 고치던 글 지키기, 판단을 바꿔도 메모 지키기, 휴대폰 목록 자리, 알림 글 토씨.
- `qa/verify-shift-trainers-browser.mjs`: 실제 크롬으로 1440과 390에서 두 탭을 열고 눌러 본다. 결과 그림과 `report.json`은 `SHIFT_TRAINERS_QA_OUT`(기본 `.tmp/shift-trainers-browser`)에 남는다. 모집 공고는 가짜 판이고 아무 데도 보내지 않는다.
