# 현장 노트 · 수집(yt-dlp · RSS) · 지난 기록

> [수집_yt-dlp](../수집_yt-dlp.md)에서 옮긴 항목이다(글은 그대로, 상대 링크만 이 폴더에 맞춤). 같은 증상을 다시 겪으면 그 항목을 원래 파일의 맞는 절로 되돌리고 고친다.

## 공모전·디자인 레퍼런스 사이트에서 (2026-12-04 자동 이관 · 21일 지남)

### 공모전 모음 사이트 다섯 곳은 목록 주소·API로 읽고, 상세 본문은 정해진 구간만 자른다 (2026-10-24 Claude · 메모에서 옮김)
- 증상: 10-19 「조건에 맞는 공모전 전부」 수집(`.tmp/contests-20261019/`, git 밖)에서 — 콘테스트코리아 상세를 통째로 긁자 옆 목록 글이 본문에 섞여 290건을 다시 읽었고, 씽유 상세는 한 건에 10초쯤 걸렸고, 링커리어에 접수 예정(`SCHEDULED`)을 물으면 오류였다. 6G 같은 부처 공모는 모음 사이트에 없었다.
- 원인: 사이트마다 짜임이 다르다. 링커리어는 화면이 부르는 GraphQL이 상세 글까지 한 번에 준다. 콘테스트코리아 상세 쪽은 세부요강 뒤에 다른 공모전 목록이 길게 붙는다. 씽유는 서버가 상세를 늦게 낸다.
- 고침(사이트별 길):
  - 링커리어: `POST https://api.linkareer.com/graphql`(Origin·Referer `https://linkareer.com`), `activities(filterBy:{activityTypeID:"3", status:"OPEN"}, orderBy:{direction:DESC, field:CREATED_AT}, pagination:{page, pageSize:100})`의 `totalCount`와 `nodes{… targets{name} categories{name} recruitCloseAt tenThousandUnitOfReward homepageURL detailText{text}}`. 상태는 `OPEN`만 쓴다.
  - 위비티: 목록 `https://www.wevity.com/?c=find&s=1&gub=2&cidx=<32 제한없음|4 일반인|90 기타>&gbn=list&mode=<ing|soon|future>&gp=N`, 상세 `?c=find&s=1&gbn=view&ix=<id>`의 `cd-info-list`·`#viewContents`. 상세는 `gbn=viewok`로 302 넘기니 curl에는 `-L`을 붙인다(파이썬 requests는 저절로 따라간다).
  - 콘테스트코리아: `https://www.contestkorea.com/sub/list.php?displayrow=100&int_gbn=1&Txt_bcode=<분야 코드>&page=N`(접수 중이 앞쪽에 몰린다). 상세 본문은 `<div class="view_detail_area">`부터 `<!-- //세부요강 -->`까지만 자른다.
  - 씽유: 목록 `https://thinkyou.co.kr/contest/?serstatus=1|0|2&pagesize=45&page=N`. 상세가 느리니 다른 사이트에 없는 공고만 5개씩 동시에 읽는다(10-19 299건 중 61건).
  - K-Startup: `https://www.k-startup.go.kr/web/contents/bizpbanc-ongoing.do?schM=list&schStr=<낱말>`. 가을엔 경진대회가 적고 지역·기업 한정이 많다. 부처 공모는 기사·공식 사이트로 따로 찾는다.
  - 기업마당(11-10): 모집중 목록에 `rows=100`을 줘도 실제 응답은 15건씩이었다. 요청한 행수를 페이지 크기로 믿으면 중간에 수집을 끝내게 된다 → 서버가 고정한 실제 행수와 마지막 쪽을 보고 페이지를 이어 읽는다 → 90쪽 마지막 7건까지 총1,343건 수집해 목록 총수와 대조했다. 이 수치는 자격 검증 건수가 아니다.
  - 판정을 에이전트 여럿에 나눠 맡길 때는 보조 파일 폴더를 따로 정해 준다([AI CLI 노트](../AI_CLI.md) 「병렬 서브에이전트가 같은 scratchpad에…」).
- 다시 확인: 10-24 읽기만 — 링커리어 `OPEN` totalCount 639(상세 글 포함), `SCHEDULED`는 「Value "SCHEDULED" does not exist in "ActivityStatus" enum」. 위비티 목록 첫 쪽 15건, 상세는 302 → `viewok`에서 두 칸이 다 있다. 콘테스트코리아 아이디어 분야 첫 쪽 접수 중 28건, 상세에 두 표지가 있고 끝 표지 뒤로 약 3만 3천 자가 더 붙는다. 씽유 목록 45건이 1초, 상세 한 건은 8.4초. K-Startup 「공모전」 진행 공고 3건.

### 지자체 공고 원문·첨부를 curl로 받으면 한글 주소가 깨지고, 새올(eminwon) 첨부는 「잘못된 경로 접근입니다」만 온다 (2026-10-27 Claude)
- 증상: 10-27 공모전 14건 원문 확인(하위 에이전트 셋)에서 Git Bash curl에 한글이 든 주소를 그대로 넘기자 진주·충북 게시판 검색이 0건, 양산 첨부는 「파일을 찾을 수 없습니다」였다. 예천·양양처럼 새올 게시판의 첨부(`FileDownNew.jsp`)에 curl로 POST를 보내면 Referer·쿠키·EUC-KR을 다 맞춰도 134바이트짜리 「잘못된 경로 접근입니다」만 왔다(받은 파일 이름은 .hwp라 그대로 읽으면 olefile이 「not an OLE2 structured storage file」을 낸다). cts.tv는 curl에 403, 라우드소싱(loud.kr)·실손24·데이콘 본문은 ego에서도 스크립트가 그려야 보였고, 정부 「모두의광장」 공고 원문은 로그인해야 보였다.
- 원인: Git Bash가 넘기는 한글 인자의 인코딩이 서버가 기대하는 퍼센트 인코딩과 다르다. 새올 첨부는 화면의 세션 흐름(목록 → 글 → 받기)을 거친 요청만 받는 것으로 보인다(추정).
- 고침: 한글 주소는 파이썬 `urllib.parse.quote`로 미리 인코딩해 넘긴다(양산 첨부는 공백을 `+`로 바꾼 UTF-8 주소로만 받아졌다). 새올 첨부와 cts.tv는 ego에서 글을 열고 링크를 눌러 `page.waitForEvent("download")` → `saveAs`로 받는다. 받은 파일은 크기부터 보고(수백 바이트면 오류 화면) 읽는다. 로그인 벽 너머 원문은 열지 않고 모음 사이트 요강으로 판정했다고 적는다.
- 다시 확인: 예천 공고문 HWP가 ego로 146,944바이트로 받아져 `tools/hwp읽기.py`로 108줄이 읽혔다(10-27). 진주 게시판 검색은 인코딩한 주소로 다시 부르자 해당 공고가 나왔다.

### Cosmos 공개 컬렉션은 로그인 없이 GraphQL로 끝까지 읽힌다 — 화면을 내려 모으면 첫 32개 뒤가 빠지고 느리다 (2026-10-24 Claude · 메모에서 옮김)
- 증상: 10-22 synk.im v11 디자인 레퍼런스 조사(유호님이 헤르메스로 보낸 디자인 사이트, 팁 장부 14행 Cosmos)에서 화면 스크롤로 엘리먼트를 모으자 빠지고 느렸다. 엘리먼트 검색(`/search/elements/…`)은 조금 내리면 가입 창이 떴다.
- 원인: 컬렉션 화면은 첫 32개를 서버가 그려 주고, 그 뒤는 `https://api.cosmos.so/graphql`의 `GetClusterElements`(32개씩, `pageCursor`)로 받는다. 공개 컬렉션 `/<주인>/<슬러그>`·`/explore/<분류>`(ui-ux·branding·typography·graphic-design·motion·technology)·`/search/collections/<낱말>`에는 로그인 벽이 없다.
- 고침: ego 페이지에서 fetch를 감싸 `GetClusterBySlug`·`GetClusterElements` 요청 본문을 한 번 잡아 두고, 같은 꼴을 `page.fetch`로 커서를 따라 0.35초 간격으로 부른다(스크립트 `.tmp/homepage-v11-20261022/research/design-crawl/`, git 밖). 웹사이트 엘리먼트(`WebsiteElementTile`)에 원래 사이트 주소(`source.url`)·`websiteTitle`·`websiteDescription`·저장 날짜(`createdAt`)·그림이 있다. 인기 신호는 컬렉션 팔로워 수, 같은 사이트가 여러 컬렉션에 겹쳐 저장된 수, 저장 날짜(최근성)뿐이고 노출 수는 없다 — 인기 숫자가 필요하면 recent.design을 같이 본다. 엘리먼트 검색의 가입 벽 너머는 받지 않는다. 10-22 결과는 컬렉션 229개 · 엘리먼트 26,057 · 웹사이트 3,108 · 사이트 1,867.
- 다시 확인: 10-24 읽기만 — `/explore/ui-ux` 200. 10-22에 잡아 둔 `GetClusterBySlug` 본문을 curl로 보내도(Origin `https://www.cosmos.so`, 로그인 없음) 공개 컬렉션 하나의 엘리먼트 수·팔로워 수가 왔고, `GetClusterElements` 첫 쪽은 32개(그중 `WebsiteElementTile` 5개, 제목·설명·날짜·주소·그림 칸이 다 있음)와 다음 커서를 줬다 — 페이지 밖에서도 부를 수 있다.
- 11-03 덧붙임(Claude): 컬렉션 검색 `SearchGlobalClusters`(10-22 `discover.json`에 잡힌 본문)도 페이지 밖 Node `fetch`(Origin · Referer `https://www.cosmos.so`)로 된다. 크몽 상세 3판 조사에서 55개 낱말 × 3쪽으로 컬렉션 2,604개를 찾았고, 팔로워 순 140개의 엘리먼트 17,712장을 4분에 받았다(스크립트 git 밖 `synk-vendor/kmong-sales-kit-20261103/research/cosmos-crawl.mjs`). AI 생성 표시(`media.aiGenerated`)는 125장(0.7%)뿐이라, 걸러도 표본이 거의 줄지 않는다.

## 웹 조사(exa · 비메오)에서 (2026-12-04 자동 이관 · 21일 지남)

### exa 웹 검색 무료 몫은 하위 조사 하나가 11~25번 부르면 끝난다 — 나머지는 내장 검색 · 기사 읽기로, 비메오 숫자는 공개 API로 (2026-10-26 Claude)
- 증상: 10-26 4번 패션 필름 웹 조사 세 갈래(하위 에이전트 셋)가 각각 11 · 13 · 25번째 exa 호출에서 무료 한도에 걸려 끝까지 풀리지 않았다. DuckDuckGo HTML 검색은 두 번째 요청부터 봇 확인 화면이었다.
- 원인: exa 무료 한도가 세션 · 하위 에이전트 몫을 가리지 않고 짧은 시간 호출 수로 걸리는 것으로 보인다(정확한 수는 모름).
- 고침: 갈래마다 exa는 처음 넓게 찾을 때만 쓰고 숫자 확인은 공식 API(유튜브 Data API) · 공개 API로 한다. 비메오는 로그인 없이 `https://vimeo.com/api/v2/video/<id>.json`으로 재생 수 · 좋아요 · 길이 · 해상도를 읽는다(일부 영상은 재생 수가 비어 온다, 지운 영상은 404).
- 다시 확인: 하위 에이전트 답에 exa 한도에 걸린 호출 번째와 그 뒤 메운 길이 적혀 있는지.

## 공모전·디자인 레퍼런스 사이트에서 (2026-12-25 자동 이관 · 30일 지남)

### 공모 지도에서 보이는 카드가 비교표에는 0건일 때 (2026-11-22)

PC 지도에는 공고가 있지만 조사에 쓴 이름이 다르거나 옛 신청 카드에 주소가 비어 있으면 비교표에서 빠졌다. 지도에 있는 번호와 원제목을 통합목록에 대조하고, 조사에서 확인한 공식 접수처를 연결했다. 같은 9회차 원본을 다시 실행해 누락됐던 세 공고가 각각 1건으로 잡히는지 확인했다. 웹 건수는 그 시점에 게시돼 있는 원문을 따로 읽어 확인한다.
