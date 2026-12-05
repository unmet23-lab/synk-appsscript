# 솔리오 커뮤니티 웹 (`synk.im/solio/community/`)

[커뮤니티 설계](../../docs/디자인/솔리오_추가기능_20261130/커뮤니티_사람멘토_설계.md) 1절의 1단계 화면이다. 로그인 없이 읽고, SYNK ID로 로그인하면 글쓰기, 댓글, 공감, 신고, 내가 쓴 글, 이의 신청을 한다. 디자인 근거는 [참고 사이트 장부 5-20절](../../docs/디자인/참고사이트/README.md)에 있다.

| 파일 | 하는 일 |
|---|---|
| `src/scanner.mjs` | 올리기 전 공용 검사기. 솔리오 `SECRET` 전체와 JWT는 막고, 메일, 전화, 사업자 번호, 주민번호, 내 컴퓨터 경로의 사용자 이름은 `●●●`로 가린다. 바깥 링크와 실명과 연락처 조합도 알린다. 서버 판 `SYNK-talk/lib/solio-community-scanner.js`와 같은 결과를 내야 한다 |
| `src/auth.mjs` | 같은 출처 `/id/`가 SDK로 저장한 세션을 함께 쓴다. 로그인은 `/id/`를 새 창으로 열고, 돌아오면 다시 확인한다 |
| `src/api.mjs` | 서버 함수 열 개 호출과 오류 문구 |
| `src/mock.mjs` | 오프라인 흉내 서버(fetch 모양) |
| `src/app.mjs`, `src/views.mjs`, `src/dom.mjs` | 화면. 사용자 글은 텍스트 노드로만 그린다 |
| `build.mjs` | 정적 꾸러미 빌드 |
| `dev-server.mjs` | 흉내 서버로 여는 개발 화면 |

## 실행

```
node --test experiences/solio-community/test/solio-community-web.test.mjs
node experiences/solio-community/dev-server.mjs            # http://127.0.0.1:4317/solio/community/
node experiences/solio-community/build.mjs --out <폴더>/solio/community --account-origin https://qiwxeddwwnzkwalpsuty.supabase.co
```

개발 화면 주소 옵션: `?mockUser=me`(로그인한 상태), `?mockEmpty=1`(빈 목록), `?mockFail=read`(첫 읽기만 실패, 다시 시도 확인), `?mockFail=post:SANCTIONED:always`(거절 코드 고정), `?mockFail=read:NETWORK`, `?mockDelay=800`(불러오는 중). 정적 꾸러미도 `localhost`나 `127.0.0.1`에서 `?mock=1`을 붙이면 흉내 서버로 열린다. 공개 주소에서는 켜지지 않는다.

검사기는 네 판(서버 `SYNK-talk/lib/solio-community-scanner.js`, 웹 `src/scanner.mjs`, 데스크톱 본체와 화면)이 「공용 검사기 본문」 표시 줄 사이를 바이트 단위로 같게 쓴다. `SYNK_TALK_DIR=<SYNK-talk 경로> node --test test/solio-community-web.test.mjs`로 네 판의 본문과 35개 이상 입력의 결과가 같은지, 그리고 실제 서버 함수와 PGlite 저장소에 웹과 데스크톱 클라이언트를 이어 글 쓰기부터 내가 쓴 글까지 도는지 함께 본다.

## 서버 함수 요청 모양

정본은 `SYNK-talk/lib/solio-community-server.js`다. `community-read`는 `GET <supabaseUrl>/functions/v1/community-read?<쿼리>`, `community-my-posts`는 GET이나 POST, 나머지는 `POST`와 JSON 본문이다. 머리글은 `apikey`와 로그인했을 때만 `Authorization: Bearer <SDK 접속 토큰>`이다. 실패는 `{ ok: false, error: { code, secretKinds?, until?, retryAfterSec? } }` 하나로 온다. 서버 칸 이름은 `src/api.mjs`가 그대로 받고, 화면이 읽는 짧은 이름(`board`, `excerpt`, `reacted`, `mine`, `answered`, `nextPage`)은 그 파일 안에서만 곁에 붙인다.

| 함수 | 보내는 것 | 돌려받는 것 |
|---|---|---|
| `community-read` 목록 | 쿼리 `board`(all, cases, qna, rules), `sort`(latest, reactions, unanswered), `q`, `page`(1부터), `pageSize`(1~50). 다른 칸은 거절된다 | `{ ok, boards, posts: [{ id, boardSlug, boardName, title, bodyExcerpt, meta, authorName, isAuthor, reactionCount, commentCount, acceptedCommentId, myReacted, createdAt, editedAt }], page, pageSize, hasMore, viewer }`. 「답변 기다림」은 댓글이 없는 글이다 |
| `community-read` 글 하나 | 쿼리 `postId` | `{ ok, post: { id, boardSlug, boardName, state, deletedPlaceholder, title, body, meta, authorName, isAuthor, reactionCount, commentCount, acceptedCommentId, myReacted, createdAt, editedAt }, comments: [{ id, postId, body, authorName, isAuthor, accepted, reactionCount, myReacted, createdAt }], viewer }`. 작성자가 지운 글은 `title`, `body`, `meta`, `authorName`이 `null`이고 `deletedPlaceholder: true`다 |
| `community-post` · `community-edit-post` | `{ board, title, body, meta? }` · `{ postId, title, body, meta? }` | `{ ok, id, masked, maskedKinds, pendingReview }` · `{ ok, masked, maskedKinds, editedAt, pendingReview }` |
| `community-comment` · `community-accept` · `community-react` | `{ postId, body }` · `{ commentId }` · `{ targetType, targetId }` | `{ ok, id, masked, maskedKinds, pendingReview }` · `{ ok, accepted, postId, commentId }`(같은 댓글을 다시 보내면 취소) · `{ ok, reacted, count }` |
| `community-report` · `community-appeal` · `community-delete` | `{ targetType, targetId, reason, note? }`(reason: spam, pii, abuse, copyright, illegal) · `{ targetType, targetId, reason }` · `{ targetType, targetId }` | `{ ok, blinded }` · `{ ok, appealId }` · `{ ok }` |
| `community-my-posts` | 없음 | `{ ok, items: [{ targetType, id, state, blind_reason, created_at, deleted_at, appealed }] }`. 본문은 오지 않는다. 이의 신청은 `deleted_by_admin`이고 `deleted_at`부터 30일 안일 때만 받는다 |
