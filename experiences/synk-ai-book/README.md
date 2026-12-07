# SYNK 1호 도서 상점 (`synk.im/ai/book/`)

『실전 AI & 바이브 코딩 매뉴얼』 개정 1.3판을 홈페이지에서 직접 파는 정식 상점 페이지입니다. 디자인은 자체결제 시안 B 옵시디언 스튜디오(`docs/디자인/자체결제_시안_20261207/b.html`) 확정본에, 구매 버튼을 누르면 스크롤 없이 오른쪽에서 480px 순흑 결제 시트가 열리는 업그레이드를 더했습니다(모바일은 전폭).

## 짓기 · 시험

```sh
node experiences/synk-ai-book/build.mjs            # → experiences/synk-ai-book/dist/ai/book/
node --test experiences/synk-ai-book/app.test.js   # 빌드 · 문구 · 검사 · 결제 흐름(흉내 서버) · 금칙어 · 서체
node experiences/synk-ai-book/qa/check.mjs         # 크롬 실측(1440×900 · 결제 시트 · 390×844), 캡처는 %TEMP%/synk-ai-book-qa
```

`qa/check.mjs`는 지은 `dist/`를 스스로 띄우고 같은 서버에서 `/api/store/*`를 흉내 냅니다. 실제 결제 서버와 PG는 부르지 않고, 포트원 SDK는 가짜를 끼웁니다. 설치된 Chrome이 없으면 `--번들`로 Playwright Chromium을 씁니다.

## 파일

| 파일 | 내용 |
| --- | --- |
| `src/index.html` | 페이지 틀. 글자는 `{{COPY.…}}` · `{{UI.…}}` 자리만 두고 빌드가 `copy.mjs`로 채웁니다. |
| `src/copy.mjs` | `COPY` = 네온 확정 문구표 그대로(한 글자도 바꾸지 않음, `app.test.js`가 문구표와 1:1로 견줌). `UI` = 문구표에 없는 보조 문구(오류 안내, 단추 이름, 차례, 책 정보). |
| `src/book.mjs` | 결제 논리. 위쪽은 DOM 없는 순수 함수(시험이 node에서 바로 부름), 맨 아래 `boot()`만 브라우저에서 돕니다. |
| `src/book.css` | 옵시디언 스튜디오 스타일 + 결제 시트. 정본 서체를 상대 경로 `@font-face`로 부릅니다. |
| `src/assets/book_obsidian.webp` | 블렌더 순흑 렌더 책(시안 원본 복사). |
| `build.mjs` | 문구 채우기, 정본 서체 4벌 + OFL 사용권을 `fonts/`로 복사, 모든 자산에 `?v=<sha256 앞 10자>`, 스스로 검사(빈 자리 · 깨진 주소 · 지문 불일치 · 바깥 서체). |
| `app.test.js` · `qa/check.mjs` | 위 「짓기 · 시험」. |

## 서버 계약 (`workspace.synk.im`)

- API 기본 주소 `https://workspace.synk.im`. 페이지가 `window.SYNK_BOOK_API_BASE`를 심으면 그 주소를 씁니다. `?api=` 쿼리는 **localhost · 127.0.0.1에서 연 페이지에서만** 받습니다(공개 주소에서 받으면 남이 만든 링크로 결제 서버를 바꿔치기할 수 있음).
- 열 때 `GET /api/store/books`로 `mode`(`pg_live` | `preorder_ready`)와 라이브 가격을 맞춥니다. 닿지 않으면 정가(39,000원 / 59,000원)와 `preorder_ready`로 그대로 돕니다.
- 결제 단추: 이메일 · 동의 · 증빙 번호를 먼저 검사(인라인 오류) → `POST /api/store/orders`에 `{ productId, paymentMethod, email, receiptType, receiptNumber, consentAccepted: true, consentVersion: '2026-12-v1', source: 'web', requestId }`만 보냅니다(금액 칸 없음). 같은 내용으로 다시 누르면 같은 `requestId`를 보내 두 번 주문되지 않습니다.
  - `preorder_ready` → 서버 주문번호로 「주문 예약이 접수되었습니다」(주문번호 · 구성 · 정가 · 안내 메일 · 주문번호 복사).
  - `pg_live` + `portone-v2` → 포트원 SDK(`cdn.portone.io/v2/browser-sdk.js`)를 그때 불러 `PortOne.requestPayment`(금액 · 결제 번호는 서버 응답 값) → `POST /api/store/orders/{id}/confirm { receiptToken, paymentId }` → 영수증 · 내려받기 · 전용 웹북 비밀번호. 모바일 리다이렉트 복귀(`?paymentId=…`)도 받습니다.
  - `pg_live` + `toss` → 토스페이먼츠 v2 SDK 결제창(리다이렉트). 돌아오면(`?orderId&paymentKey&amount`) `sessionStorage`에 남긴 영수증 열쇠로 자동 `confirm { receiptToken, paymentKey, amount }`.
  - 네트워크 오류 → 「결제 서버에 연결하지 못했습니다…」 + 다시 시도. 결제 완료를 지어내지 않습니다. 확인 단계에서 끊기면 주문번호와 「다시 확인」을 보입니다.
- `?open=checkout` → 시트가 바로 열림. `?orderId=…&token=…` → `GET /api/store/orders/{id}?token=`으로 영수증을 다시 그림(예약 · 결제 완료 뒤 주소가 이 꼴로 바뀌어 새로 고쳐도 남습니다).
- 독자 웹북(`https://synk.im/ai/manual/`) 링크는 결제 완료 영수증과 하단 안내 한 줄에만 있습니다. `experiences/synk-ai-manual/`은 건드리지 않습니다.

### 서버와 맞춰야 할 것 (2026-12-07 기준)

1. **`consentVersion`**: 계약대로 보내지만, 지금 서버 `book-store.mjs`의 `ORDER_FIELDS`에는 이 칸이 없어 `400 INVALID_INPUT`으로 막힙니다. 서버가 이 칸을 받도록 고쳐야 주문이 들어갑니다.
2. **내려받기 주소**: 서버는 `order.downloads.{pdf,kit}`에 서명 토큰만 줍니다. 페이지는 `{API}/api/store/downloads/{pdf|kit}?token=…`로 이어 붙입니다(서버가 `https://` 주소나 `pdfUrl` · `kitUrl`을 주면 그것을 그대로 씀). 서버에 이 길이 아직 없습니다.
3. PG SDK 인자(포트원 `payMethod` · `easyPay`, 토스 `card.flowMode` · `easyPay`)는 연동 직전에 각 사의 최신 문서로 다시 확인합니다.

## 서체

`build.mjs`가 `docs/브랜드_폰트/SUIT/SUIT-Variable.woff2`, `플랫폼_웹/InterTight-Regular.woff2` · `InterTight-SemiBold.woff2` · `DMMono-Medium.woff2`를 바이트 그대로 `dist/ai/book/fonts/`에 복사하고 `book.css`의 `@font-face`가 직접 부릅니다. 원본 `src/book.css`는 정본을 상대 경로로 불러 `tests/지면폰트.test.js` ⑦의 「저장소 안 서체 파일을 상대 경로로 싣는다」 길을 탑니다. 바깥 CDN은 부르지 않습니다.
