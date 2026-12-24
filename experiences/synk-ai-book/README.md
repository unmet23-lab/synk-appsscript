# SYNK 1호 도서 상점 (`synk.im/ai/book/`)

『실전 AI & 바이브 코딩 매뉴얼』 개정 1.3판의 한국어 판매 페이지는 크몽 구매로 연결됩니다. 52주 동안 매주 새 글을 받는 기본 구성은 59,000원, 크몽 메시지 질문 3회를 더한 구성은 99,000원, 질문 3회와 1시간 1:1 화면 공유를 더한 구성은 199,000원입니다. 한국어 쪽에는 홈페이지 주문서가 없고, 이미 주문한 분의 영수증 주소만 열립니다. 공개할 후보는 `공개후보.mjs`로 만듭니다(라이브의 SNS 유입 측정을 옮겨 싣습니다). 영어와 몽골어 쪽, 결제 시트의 디자인은 자체결제 시안 B 옵시디언 스튜디오(`docs/디자인/자체결제_시안_20261207/b.html`) 확정본을 따릅니다.

한국어 쪽은 2026-12-20부터 사는 사람이 확인하는 순서로 다시 지은 판입니다. 영어와 몽골어 쪽은 아직 예전 짜임입니다. 참고한 판매 쪽과 출시 시기, 첫 단추를 바꾸는 자리는 [다시 지은 기록](../../docs/디자인/AI책_판매쪽_다시짓기_20261219/README.md)에 있습니다.

저장소의 한국어 쪽에는 아직 공개하지 않은 변경 세 가지가 들어 있습니다. 구매 칸에 질문 답변과 화면 공유를 1월 4일부터 시작한다고 알리는 안내, synk.im의 익명 방문 기록을 세는 태그, 그리고 따옴표나 괄호만 다른 줄로 떨어지지 않게 낱말을 묶는 표시입니다. 유호님이 2026-12-24에 「아직 공개하지 마」라고 하셨으니 다시 말씀하실 때까지 올리지 않습니다. 그동안 이 쪽을 다른 일로 고쳐 공개할 때는 이 폴더에서 새로 짓지 말고 공개된 판에서 그 줄만 고칩니다.

공개한 뒤에는 광고 주소에 붙인 `?from=ig-ad-book-reels` 같은 꼬리표로 소재마다 들어온 수와 크몽 단추를 누른 수를 봅니다. 크몽 단추를 누른 것은 방문 기록에 「다른 바깥 링크」라는 이름으로 남습니다. 영어와 몽골어 쪽, `--구성표`로 지은 후보는 세지 않습니다. 세는 쪽을 바꿀 때는 `page.mjs`의 `VISIT`와 `experiences/synk-home-v2/public/site-visit-scope.json`을 함께 고칩니다.

## 짓기 · 시험

```sh
node experiences/synk-ai-book/build.mjs            # 공개하는 판 → dist/ai/book/ (한국어, 영어, 몽골어)
node experiences/synk-ai-book/build.mjs --구성 year   # 기본 빌드와 동일
node experiences/synk-ai-book/build.mjs --구성표 구성.json --나갈곳 experiences/synk-ai-book/dist-ko-year   # 후보만 별도 폴더에 빌드
node --test experiences/synk-ai-book/ko.test.js    # 한국어 쪽: 판매처와 출시 값, 미리보기, 주간 글, 작업 폴더
node --test experiences/synk-ai-book/app.test.js   # 결제 흐름(흉내 서버), 영어와 몽골어 쪽, 문구, 금칙어, 서체
node experiences/synk-ai-book/qa/preview-ko.mjs    # 127.0.0.1:8931에서 / 기본 판매판, /year/ 별도 빌드
node experiences/synk-ai-book/qa/ko-눌러보기.mjs    # 띄워 둔 한국어 쪽을 1440, 1024, 390, 360에서 눌러 봄
node experiences/synk-ai-book/build-base.mjs && node experiences/synk-ai-book/qa/check.mjs   # 크롬 실측(결제 시트), 캡처는 %TEMP%/synk-ai-book-qa
```

`build-base.mjs`는 결제 시트, 문구 파일, 서체, 영어와 몽골어 쪽을 짓는 바탕입니다. `build.mjs`가 이것을 임시 폴더에 부른 뒤 한국어 쪽을 `src/ko/`로 갈아 끼웁니다. 바탕이 내는 한국어 쪽은 예전 판이니 `dist-base/`를 공개하지 않습니다.

`qa/check.mjs`는 지은 `dist-base/`를 스스로 띄우고 같은 서버에서 `/api/store/*`를 흉내 냅니다. 실제 결제 서버와 PG는 부르지 않고, 포트원 SDK는 가짜를 끼웁니다. 설치된 Chrome이 없으면 `--번들`로 Playwright Chromium을 씁니다.

## 파일

| 파일 | 내용 |
| --- | --- |
| `src/ko/` | 한국어 쪽. `book-ko-words.json`은 글, `text.mjs`는 출시 값(`SALE.release`), 질문에 답하기 시작하는 때(`SALE.answersFrom`, 구매 칸의 안내가 그때 저절로 사라집니다)와 구성과 값(`PLANS`, 여기 한 곳만 고치면 쪽 전체의 값이 바뀝니다. 솔리오 「SYNK 서재」 창의 구성 표 `desktop/renderer/solio-books.mjs`의 `BOOKS_PLANS`도 함께 고치고, 자사몰에서 팔지 않게 된 구성은 회사 서버 `book-store.mjs`에 `retired`로 표시합니다), `page.mjs`는 짜임(맨 끝에 `keepWords`가 두 줄로 갈라지면 안 되는 낱말을 저절로 묶으니 글에는 따로 표시하지 않습니다), `page.css`는 모양, `book-ko.mjs`는 움직임, `peek.json`과 `pages/`는 미리보기 열 쪽입니다. |
| `src/index.html` | 바탕과 영어, 몽골어 쪽의 틀. 글자는 `{{COPY.…}}` · `{{UI.…}}` 자리만 두고 빌드가 문구 파일로 채웁니다. |
| `src/copy.mjs` · `copy_en.mjs` · `copy_mn.mjs` | `COPY` = 네온 확정 문구표 그대로(한 글자도 바꾸지 않음, `app.test.js`가 문구표와 1:1로 견줌). `UI` = 문구표에 없는 보조 문구(오류 안내, 단추 이름, 차례, 책 정보). |
| `src/book.mjs` | 결제 논리. 위쪽은 DOM 없는 순수 함수(시험이 node에서 바로 부름), 맨 아래 `boot()`만 브라우저에서 돕니다. 세 언어가 같이 씁니다. |
| `src/book.css` | 영어와 몽골어 쪽의 모양과 결제 시트. 한국어 쪽은 결제 시트 부분만 가져다 씁니다. |
| `build-base.mjs` | 문구 채우기, 정본 서체 + OFL 사용권을 `fonts/`로 복사, 모든 자산에 `?v=<sha256 앞 10자>`, 스스로 검사(빈 자리 · 깨진 주소 · 지문 불일치 · 바깥 서체). |

## 서버 계약 (`workspace.synk.im`)

- API 기본 주소 `https://workspace.synk.im`. 페이지가 `window.SYNK_BOOK_API_BASE`를 심으면 그 주소를 씁니다. `?api=` 쿼리는 **localhost · 127.0.0.1에서 연 페이지에서만** 받습니다(공개 주소에서 받으면 남이 만든 링크로 결제 서버를 바꿔치기할 수 있음).
- 영어와 몽골어 쪽은 열 때 `GET /api/store/books`로 `mode`(`pg_live` | `preorder_ready`)와 라이브 가격을 맞춥니다. 닿지 않으면 문구 파일의 정가와 `preorder_ready`로 그대로 돕니다. 한국어판은 크몽에서만 팔아 이 상품표에 구성이 없고, 옛 12주와 24주로 새 주문을 보내면 서버가 받지 않습니다.
- 결제 단추: 이메일 · 동의 · 증빙 번호를 먼저 검사(인라인 오류) → `POST /api/store/orders`에 `{ productId, paymentMethod, email, receiptType, receiptNumber, consentAccepted: true, consentVersion: '2026-12-v1', source: 'web', requestId }`만 보냅니다(금액 칸 없음). 같은 내용으로 다시 누르면 같은 `requestId`를 보내 두 번 주문되지 않습니다.
  - `preorder_ready` → 서버 주문번호로 「주문 예약이 접수되었습니다」(주문번호 · 구성 · 정가 · 안내 메일 · 주문번호 복사).
  - `pg_live` + `portone-v2` → 포트원 SDK(`cdn.portone.io/v2/browser-sdk.js`)를 그때 불러 `PortOne.requestPayment`(금액 · 결제 번호는 서버 응답 값) → `POST /api/store/orders/{id}/confirm { receiptToken, paymentId }` → 영수증 · 내려받기 · 전용 웹북 비밀번호. 모바일 리다이렉트 복귀(`?paymentId=…`)도 받습니다.
  - `pg_live` + `toss` → 토스페이먼츠 v2 SDK 결제창(리다이렉트). 돌아오면(`?orderId&paymentKey&amount`) `sessionStorage`에 남긴 영수증 열쇠로 자동 `confirm { receiptToken, paymentKey, amount }`.
  - 네트워크 오류 → 「결제 서버에 연결하지 못했습니다…」 + 다시 시도. 결제 완료를 지어내지 않습니다. 확인 단계에서 끊기면 주문번호와 「다시 확인」을 보입니다.
- `?open=checkout` → 영어와 몽골어 쪽에서 시트가 바로 열림(한국어 1년 구성 쪽은 열지 않습니다). `?orderId=…&token=…` → `GET /api/store/orders/{id}?token=`으로 영수증을 다시 그림(예약 · 결제 완료 뒤 주소가 이 꼴로 바뀌어 새로 고쳐도 남습니다).
- 독자 웹북(`https://synk.im/ai/manual/`) 링크는 결제 완료 영수증과 하단 안내 한 줄에만 있습니다. `experiences/synk-ai-manual/`은 건드리지 않습니다.

### 서버와 맞춰야 할 것 (2026-12-07 기준)

1. **`consentVersion`**: 계약대로 보내지만, 지금 서버 `book-store.mjs`의 `ORDER_FIELDS`에는 이 칸이 없어 `400 INVALID_INPUT`으로 막힙니다. 서버가 이 칸을 받도록 고쳐야 주문이 들어갑니다.
2. **내려받기 주소**: 서버는 `order.downloads.{pdf,kit}`에 서명 토큰만 줍니다. 페이지는 `{API}/api/store/downloads/{pdf|kit}?token=…`로 이어 붙입니다(서버가 `https://` 주소나 `pdfUrl` · `kitUrl`을 주면 그것을 그대로 씀). 서버에 이 길이 아직 없습니다.
3. PG SDK 인자(포트원 `payMethod` · `easyPay`, 토스 `card.flowMode` · `easyPay`)는 연동 직전에 각 사의 최신 문서로 다시 확인합니다.

## 서체

`build-base.mjs`가 `docs/브랜드_폰트/SUIT/SUIT-Variable.woff2`, `플랫폼_웹/InterTight-Regular.woff2` · `InterTight-SemiBold.woff2` · `DMMono-Medium.woff2`를 바이트 그대로 `dist/ai/book/fonts/`에 복사하고 `book.css`의 `@font-face`가 직접 부릅니다. 원본 `src/book.css`는 정본을 상대 경로로 불러 `tests/지면폰트.test.js` ⑦의 「저장소 안 서체 파일을 상대 경로로 싣는다」 길을 탑니다. 바깥 CDN은 부르지 않습니다.
