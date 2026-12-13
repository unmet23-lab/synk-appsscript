# SYNK 한국어 교육 FAQ 및 실무 가이드 5편 확정 문구표 (`/korean/`, `/en/korean/`, `/guides/topik-4-study-roadmap/`, `/en/guides/topik-4-study-roadmap/`)

> **2026년 12월 12일에 접은 계획:** 몽골 울란바토르에 오프라인 학원을 여는 계획은 12월 12일에 접었다([결정](../../_ops/결정.md) 12-12 행). 이 표에서 울란바토르 교실을 준비한다는 문장과 교실 과정 뒤 4급에 못 미치면 연장해 준다는 문장은 쓰지 않는다. 지금 공개된 `/korean/` 쪽에도 이 문장은 없다.

> 작성: 네온 직접 작성 정본 (2026-12-10, 대외 신뢰도 글쓰기 네온·카본 전담 원칙 및 `tools/lib/거둔말.json` 준수)
> 적용 대상:
> - 기존 `/korean/index.html` 및 `/en/korean/index.html` (JSON-LD `Organization(#org)` + `Course` + `FAQPage` 및 1:1 보이는 FAQ 섹션 + 가이드 링크 추가)
> - 신규 `/guides/topik-4-study-roadmap/index.html` 및 `/en/guides/topik-4-study-roadmap/index.html` (가이드 05 국문·영문 쌍, 양방향 `hreflang`)
> - 기존 `/guides/index.html` 및 `/en/guides/index.html` (카드 4개 → 5개, `arch text-only c3 span-first`, `ItemList` `numberOfItems: 5`, 무료 도구 링크에 `SYNK WORLD` 및 `관용구` 보강)
> - 기존 `/guides/korea-study-cost-checklist/index.html` 및 `/en/guides/korea-study-cost-checklist/index.html`의 다음 가이드 배너(`a.next.guide`)를 가이드 05로 연결
> - `sitemap.xml` (81 → 83 URLs), `llms.txt`, `site-visit-scope.json`, `qa.mjs` (45 → 47쪽, `PAIRS` 21 → 22쌍, `FAQPage` 15 → 19곳)
>
> 구현 규칙:
> - 아래 모든 제목, 설명, 브레드크럼, H1, Quick Answer, H2, 비교표, 단계, FAQ 질문과 답변, CTA 버튼, `llms.txt` 추가 줄은 **글자 하나 바꾸지 않고 그대로** 넣는다.
> - 금지 문자(`·`, `—`, `–`), 금지 표현(`거둔말.json` 드라마 표현 포함), 외부 AI 모델명 사용 절대 금지.
> - 모든 JSON-LD `FAQPage`의 질문과 답변은 화면 `<details class="faq-item">`의 `<summary>`와 `<div class="faq-a"><p>` 글자와 **1:1 완전 일치**시킨다(첫 항목만 `open`).

---

## 1. 기존 국문 `/korean/index.html` 추가 요소

### 1-1. JSON-LD (`<head>` 끝, Clarity 스크립트 뒤)
- `@graph`:
  1. `Organization` (`@id: "https://synk.im/#org"`, 기존 국문 페이지와 바이트 단위 동일, `founder: {"@type":"Person","@id":"https://synk.im/#founder","name":"양유호"}`, `sameAs` 27개)
  2. `Course`:
     - `@id`: `"https://synk.im/korean/#course"`
     - `name`: `"SYNK 아카데미 TOPIK 4급 한국어 과정 및 SYNK WORLD"`
     - `description`: `"드라마 장면 속에서 소리 내어 말하고 틀린 곳 하나를 모국어로 짚어 3일 뒤 다른 장면에서 다시 묻는 한국어 학습과 TOPIK 4급 준비 과정입니다. SYNK WORLD 웹 미리보기와 하루 세 문제 관용구는 지금 무료로 체험할 수 있으며, 정규 과정과 만료 추적은 2027년 2월에 정식 출시합니다."`
     - `url`: `"https://synk.im/korean/"`
     - `inLanguage`: `["ko","en","mn"]`
     - `provider`: `{"@id":"https://synk.im/#org"}`
  3. `FAQPage` (`@id: "https://synk.im/korean/#faq"`, `url: "https://synk.im/korean/"`, `inLanguage: "ko"`) — 아래 1-2절 FAQ 3건과 1:1 일치

### 1-2. 보이는 FAQ 섹션 (`#philosophy` 섹션 뒤, `<a class="next">` 바로 앞, `section.band.of#faq`)
- Label: `FAQ`
- H2 (`id="faq-t"`): `자주 묻는 질문`
- FAQ 3건:
  1. (open) Q: `SYNK TOPIK 4급 온라인 과정과 SYNK WORLD 앱은 어떻게 구성되어 있나요?`
     A: `SYNK WORLD 웹 미리보기에서 드라마 장면 속 한국어 말하기와 틀린 곳 한 가지 모국어(한국어, 영어, 몽골어) 교정, 3일 뒤 재질문 복습, TOPIK I과 II 듣기와 읽기, 쓰기 51번부터 54번 첨삭(로그인 시 하루 3회), 말하기 시험 형식을 지금 바로 체험하고 받아 볼 수 있습니다. TOPIK 4급 정규 과정과 2년 만료 90일 전 알림 기능은 2027년 2월 정식 출시 예정이며 사전예약을 받고 있습니다.`
  2. Q: `한국어 초급자나 몽골에서 한국 유학을 준비하는 학생도 처음부터 따라갈 수 있나요?`
     A: `네. 로그인 없이 원어민 발음을 듣고 따라 말하는 오늘의 관용구 세 문제와 SYNK WORLD 웹 미리보기로 바로 시작할 수 있으며, 울란바토르 교실과 자체 교재 시냅스 8권(문법 6권, 회화 2권)도 함께 준비하고 있습니다. 울란바토르 교실 과정 뒤 첫 TOPIK에서 4급에 못 미치면 앱 계정을 6개월 연장해 드립니다.`
  3. Q: `SYNK 과정을 들으면 TOPIK 4급 합격이 보장되나요?`
     A: `아닙니다. SYNK는 드라마 장면 회화와 3일 간격 복습, 모의 듣기와 읽기, 쓰기 첨삭으로 꾸준한 실전 연습을 돕는 학습 도구이며, 시험 합격이나 대학 입학, 비자 승인을 보장하지 않습니다.`
- FAQ 목록 바로 뒤 맥락 가이드 링크:
  `<a class="tlink" href="/guides/topik-4-study-roadmap/">TOPIK 4급 온라인 공부 순서와 드라마 한국어 가이드 읽기 <i aria-hidden="true">→</i></a>`

---

## 2. 기존 영문 `/en/korean/index.html` 추가 요소

### 2-1. JSON-LD (`<head>` 끝, Clarity 스크립트 뒤)
- `@graph`:
  1. `Organization` (`@id: "https://synk.im/#org"`, 기존 영문 페이지와 바이트 단위 동일, `founder: {"@type":"Person","@id":"https://synk.im/#founder","name":"Yuho Yang"}`, `sameAs` 27개)
  2. `Course`:
     - `@id`: `"https://synk.im/en/korean/#course"`
     - `name`: `"SYNK Academy TOPIK Level 4 Korean Program and SYNK WORLD"`
     - `description`: `"Speak Level 4 patterns inside drama scenes, fix one mistake at a time in your native language, and review it three days later. SYNK WORLD web preview and daily three-idiom voice shadowing are open now, while the regular program and alerts 90 days before 2-year TOPIK score expiry launch in February 2027."`
     - `url`: `"https://synk.im/en/korean/"`
     - `inLanguage`: `["ko","en","mn"]`
     - `provider`: `{"@id":"https://synk.im/#org"}`
  3. `FAQPage` (`@id: "https://synk.im/en/korean/#faq"`, `url: "https://synk.im/en/korean/"`, `inLanguage: "en"`) — 아래 2-2절 FAQ 3건과 1:1 일치

### 2-2. 보이는 FAQ 섹션 (`#philosophy` 섹션 뒤, `<a class="next">` 바로 앞, `section.band.of#faq`)
- Label: `FAQ`
- H2 (`id="faq-t"`): `Frequently asked questions`
- FAQ 3건:
  1. (open) Q: `How are the SYNK TOPIK Level 4 online program and SYNK WORLD app structured?`
     A: `In the SYNK WORLD web preview available today, you can practice speaking inside drama scenes with one-fix feedback in Korean, English, or Mongolian, 3-day spaced review, TOPIK I and II listening and reading, writing feedback for questions 51 to 54 (up to three times daily when signed in), and the speaking test format. The regular TOPIK Level 4 program and alerts 90 days before your 2-year TOPIK score expires launch in February 2027 with pre-registration open now.`
  2. Q: `Can beginners or students preparing in Mongolia start right away?`
     A: `Yes. You can start immediately with the SYNK WORLD web preview and the no-login daily three Korean idioms voice shadowing tool. SYNK is also preparing the Ulaanbaatar classroom with all eight manuscripts of its in-house Synapse textbooks (six grammar and two conversation volumes), and graduates who fall short of Level 4 on their first TOPIK receive a six-month app extension.`
  3. Q: `Does enrolling in SYNK guarantee passing TOPIK Level 4?`
     A: `No. SYNK provides structured speaking practice, 3-day spaced review, and writing feedback to build real fluency and exam readiness, and it does not guarantee test passing, university admission, or visa approval.`
- FAQ 목록 바로 뒤 맥락 가이드 링크:
  `<a class="tlink" href="/en/guides/topik-4-study-roadmap/">Read the TOPIK Level 4 study roadmap and K-drama speaking guide <i aria-hidden="true">→</i></a>`

---

## 3. 신규 국문 가이드 05 (`/guides/topik-4-study-roadmap/index.html`)

- `<title>`: `TOPIK 4급 온라인 공부 순서와 드라마 한국어 회화 활용법 | SYNK 가이드`
- `<meta name="description">`: `한국 유학과 취업을 위한 TOPIK 4급 온라인 공부 순서, 드라마 장면 말하기와 3일 간격 복습법, 쓰기 51번~54번 대비와 2년 성적 만료 관리 기준을 정리했습니다.`
- `canonical`: `https://synk.im/guides/topik-4-study-roadmap/`
- `hreflang`: `ko` → `https://synk.im/guides/topik-4-study-roadmap/`, `en` → `https://synk.im/en/guides/topik-4-study-roadmap/`, `x-default` → `https://synk.im/guides/topik-4-study-roadmap/`
- `og:type`: `article`
- `og:image`: `https://synk.im/assets/v13/og/home-ko.jpg?v=e573e141e3`
- JSON-LD `@graph`: `Organization(#org)` + `Article(#article, inLanguage: "ko", datePublished: "2026-12-10", dateModified: "2026-12-10")` + `FAQPage(#faq, inLanguage: "ko")` + `BreadcrumbList` (`홈` → `실무 가이드` → `TOPIK 4급 공부 순서와 드라마 한국어`)

### Hero (`section.say.page.short`)
- `aria-label`: `TOPIK 4급 공부 순서와 드라마 한국어`
- Breadcrumb: `홈` (`/`) / `실무 가이드` (`/guides/`) / `TOPIK 4급 공부 순서와 드라마 한국어`
- Kicker: `GUIDE 05 / KOREAN`
- H1:
  - `.l1`: `TOPIK 4급 온라인 준비,`
  - `.l2`: `입으로 말하고 3일 뒤 굳히는 순서.`
- Sub: `단어 암기만으로는 넘기 어려운 중급 장벽을 뚫고, 드라마 장면 말하기와 쓰기 첨삭, 성적 2년 만료 관리까지 실제 학습 순서를 정리했습니다.`

### Quick Answer (`section.guide-sec.wh#answer`)
- Label: `QUICK ANSWER`
- H2: `핵심 답변 한눈에 보기`
- Paragraph: `TOPIK 4급은 단어와 문법 암기만으로는 듣기 속도와 쓰기 51번부터 54번, 실제 대학 수업 말하기를 동시에 넘기 어렵습니다. SYNK 아카데미는 ① 매일 5분 원어민 발음과 관용구 따라 말하기, ② 드라마 장면 속 4급 문형 소리 내어 말하기와 틀린 곳 한 가지 모국어 교정, ③ 학습자가 틀린 표현을 3일 뒤 다른 장면에서 다시 묻는 아틀라스 간격 복습, ④ 듣기와 읽기, 쓰기 첨삭(로그인 시 하루 3회)과 말하기 모의 연습 순서로 연결합니다. SYNK WORLD 웹 미리보기와 오늘의 관용구는 지금 무료로 쓸 수 있고 정규 과정과 2년 만료 90일 전 알림은 2027년 2월 정식 출시합니다.`

### Section 1 (`section.guide-sec.of#s1`)
- H2: `문제풀이 위주 독학과 드라마 장면 말하기 학습은 무엇이 다른가요?`
- Direct answer (`.guide-direct`): `눈으로만 문제를 풀고 넘어가는 독학 방식은 단기 암기에는 익숙하지만, 실제 듣기 속도와 한국 대학 수업에서 바로 말해야 하는 상황에서 막히기 쉽습니다.`
- Table (`aria-label="문제풀이 위주 독학과 SYNK WORLD 드라마 말하기 학습 비교표"`):
  - Headers: `비교 기준` | `문제풀이 위주 독학` | `SYNK WORLD 드라마 말하기 학습`
  - Row 1: `문형 익히기` | `문법책 예문을 눈으로 읽고 객관식 보기 선택` | `드라마 장면 속 상황에서 4급 문형을 직접 소리 내어 말하며 체화`
  - Row 2: `오류 교정 방식` | `긴 문법 설명을 한꺼번에 읽고 부담을 느껴 중단` | `틀린 곳 딱 한 가지만 한국어, 영어, 몽골어로 분명하게 교정`
  - Row 3: `복습 주기` | `기억나면 다시 보거나 시험 직전 몰아서 암기` | `학습자가 틀린 표현을 아틀라스 엔진이 3일 뒤 다른 장면에서 다시 질문`
  - Row 4: `합격 뒤 유지` | `4급 취득 뒤 2년 만료 시점을 놓쳐 재시험 급박` | `2년 만료 90일 전 알림으로 한국 입국 뒤에도 재응시 준비(2027년 2월 출시)`

### Section 2 (`section.guide-sec.wh#s2`)
- H2: `TOPIK 4급을 목표로 하루 학습을 어떻게 나누면 좋나요?`
- Direct answer (`.guide-direct`): `한 번에 두 시간씩 몰아 공부하다 멈추기보다, 말하기와 듣기와 쓰기를 네 단계로 짧게 쪼개 매일 반복하는 편이 중급 도약에 유리합니다.`
- Table (`aria-label="TOPIK 4급 4단계 학습 구성표"`):
  - Headers: `단계` | `학습 목표` | `권장 활동` | `SYNK 프로그램 연결`
  - Row 1: `1단계` | `매일 입 열기와 발음 감각` | `원어민 발음을 듣고 따라 말하며 생활 관용구 3개 익히기` | `오늘의 관용구 세 문제(로그인 없음)`
  - Row 2: `2단계` | `드라마 장면 속 4급 문형 말하기` | `장면 상황에 맞춰 직접 말하고 틀린 곳 1개 교정받기` | `SYNK WORLD 웹 미리보기`
  - Row 3: `3단계` | `TOPIK II 듣기, 읽기, 쓰기 실전` | `듣기와 읽기 모의 연습 및 쓰기 51번~54번 첨삭(하루 3회)` | `SYNK WORLD TOPIK 연습`
  - Row 4: `4단계` | `입국 전 교실과 정착 연계` | `90분 중 30분 말하기 수업과 시냅스 8권 교재, 유학 비용과 첫 72시간 점검` | `울란바토르 교실, SYNK PATH`

### Section 3 (`section.guide-sec.of#s3`)
- H2: `오늘 바로 시작하는 TOPIK 4급 준비 네 가지 순서`
- Direct answer (`.guide-direct`): `정규 개강을 기다리지 않고 지금 열려 있는 무료 웹 체험부터 시작해 자신의 현재 듣기와 말하기 약점을 먼저 확인해 보세요.`
- Ordered list (`ol.rows.guide-steps`):
  1. `01` / `<a href="/korean/idioms/">오늘의 관용구 세 문제로 5분 말하기 시작 <i aria-hidden="true">→</i></a>` / `로그인 없이 원어민 음성을 듣고 따라 말하며 발음 차이와 3일 복습 리듬을 바로 확인합니다.`
  2. `02` / `<a href="/world/">SYNK WORLD 웹 미리보기에서 장면 말하기 체험 <i aria-hidden="true">→</i></a>` / `드라마 장면과 게임, TOPIK 듣기와 읽기, 쓰기 첨삭(로그인 시 하루 3회)을 한곳에서 연습합니다.`
  3. `03` / `<a href="/study-abroad/check/">목표 대학 TOPIK 급수와 첫해 비용 대조 <i aria-hidden="true">→</i></a>` / `희망 대학과 전공에 필요한 TOPIK 급수와 장학금 기준, 첫해 예산을 60초 안에 확인합니다.`
  4. `04` / `<a href="/reserve/">2027년 2월 정규 과정과 만료 추적 사전예약 <i aria-hidden="true">→</i></a>` / `정규 TOPIK 4급 과정과 울란바토르 교실, 2년 만료 90일 전 알림 오픈 소식을 먼저 받아 봅니다.`

### FAQ (`section.band.wh#faq`) — 1:1 exact match with `FAQPage` JSON-LD
1. (open) Q: `SYNK의 TOPIK 4급 온라인 반은 지금 바로 들을 수 있나요?`
   A: `SYNK WORLD 웹 미리보기(드라마 장면 말하기, TOPIK 듣기와 읽기, 로그인 시 하루 3회 쓰기 첨삭)와 오늘의 관용구 세 문제는 지금 바로 무료로 이용할 수 있습니다. 정규 TOPIK 4급 과정과 성적 만료 90일 전 알림은 2027년 2월 정식 출시 예정이며 사전예약을 받고 있습니다.`
2. Q: `몽골에서 한국 유학을 준비하는 학생도 이용할 수 있나요?`
   A: `네. SYNK WORLD는 한국어, 영어, 몽골어 안내를 지원하며, 울란바토르 교실 안내 페이지에서 미리 준비된 몽골어 안내를 확인하고 관심을 등록하실 수 있습니다. 울란바토르 교실 과정 뒤 첫 TOPIK에서 4급에 못 미치면 앱 계정을 6개월 연장해 드립니다.`
3. Q: `쓰기 51번부터 54번 첨삭과 학습 앱을 쓰면 4급 합격이 보장되나요?`
   A: `아닙니다. 쓰기 첨삭과 드라마 장면 복습은 실전 약점을 줄이도록 돕는 연습 도구이며, TOPIK 시험 합격이나 대학 입학, 비자 승인을 보장하지 않습니다.`

### CTA Buttons (inside `#faq` right after `.faq-list`)
- Primary: `SYNK WORLD 열기` (`/world/`)
- Ghost 1: `한국어 교육 전체 보기` (`/korean/`)
- Ghost 2: `울란바토르 교실 보기` (`/classroom/`)

### Next Guide Banner (`a.next.guide`)
- href: `/guides/`
- small: `SYNK GUIDES`
- b: `실무 가이드 전체 보기`

---

## 4. 신규 영문 가이드 05 (`/en/guides/topik-4-study-roadmap/index.html`)

- `<title>`: `TOPIK Level 4 Online Study Roadmap and K-Drama Speaking Guide | SYNK Guides`
- `<meta name="description">`: `A practical roadmap to reach TOPIK Level 4 online using K-drama speaking scenes, 3-day spaced review, writing feedback for questions 51 to 54, and alerts 90 days before 2-year score expiry.`
- `canonical`: `https://synk.im/en/guides/topik-4-study-roadmap/`
- `hreflang`: `ko` → `https://synk.im/guides/topik-4-study-roadmap/`, `en` → `https://synk.im/en/guides/topik-4-study-roadmap/`, `x-default` → `https://synk.im/guides/topik-4-study-roadmap/`
- `og:type`: `article`
- `og:image`: `https://synk.im/assets/v13/og/home-en.jpg?v=95dbaddfae`
- JSON-LD `@graph`: `Organization(#org)` + `Article(#article, inLanguage: "en", datePublished: "2026-12-10", dateModified: "2026-12-10")` + `FAQPage(#faq, inLanguage: "en")` + `BreadcrumbList` (`Home` → `Practical Guides` → `TOPIK Level 4 Study Roadmap`)

### Hero (`section.say.page.short`)
- `aria-label`: `TOPIK Level 4 Study Roadmap`
- Breadcrumb: `Home` (`/en/`) / `Practical Guides` (`/en/guides/`) / `TOPIK Level 4 Study Roadmap`
- Kicker: `GUIDE 05 / KOREAN`
- H1:
  - `.l1`: `TOPIK Level 4 online,`
  - `.l2`: `speak in scenes, review 3 days later.`
- Sub: `Move past passive vocabulary lists with K-drama speaking practice, writing feedback for questions 51 to 54, and alerts 90 days before your 2-year score expires.`

### Quick Answer (`section.guide-sec.wh#answer`)
- Label: `QUICK ANSWER`
- H2: `Key facts at a glance`
- Paragraph: `Reaching TOPIK Level 4 requires more than memorizing vocabulary lists; learners need listening speed, writing structure for questions 51 to 54, and live speaking habits for Korean university classes. SYNK Academy connects daily 5-minute native voice shadowing, speaking Level 4 patterns inside K-drama scenes with one clear fix in your native language, 3-day spaced review powered by Atlas, and TOPIK listening, reading, and writing feedback (up to three times daily when signed in). SYNK WORLD web preview and daily three-idiom practice are open now, while the regular program and alerts 90 days before 2-year score expiry launch in February 2027.`

### Section 1 (`section.guide-sec.of#s1`)
- H2: `How does K-drama speaking practice differ from textbook-only exam prep?`
- Direct answer (`.guide-direct`): `Passive multiple-choice drills build short-term test familiarity, while speaking inside scenes builds automatic recall for real listening speed and university life in Korea.`
- Table (`aria-label="Textbook-only self-study versus SYNK WORLD drama speaking comparison"`):
  - Headers: `Criteria` | `Textbook-only self-study` | `SYNK WORLD K-drama speaking`
  - Row 1: `Learning grammar patterns` | `Reading textbook sentences silently and picking quiz options` | `Speaking Level 4 patterns out loud inside interactive drama scenes`
  - Row 2: `Error correction` | `Long grammar notes that overwhelm learners and cause drop-off` | `One clear fix at a time explained in Korean, English, or Mongolian`
  - Row 3: `Review schedule` | `Irregular review or cramming right before exam week` | `Atlas spaced memory brings back missed phrases 3 days later in a new scene`
  - Row 4: `After passing Level 4` | `Easy to miss the 2-year TOPIK score expiration deadline` | `Alerts 90 days before your 2-year TOPIK score expires help you prepare your retake in time (launching Feb 2027)`

### Section 2 (`section.guide-sec.wh#s2`)
- H2: `How should you structure a daily TOPIK Level 4 study routine?`
- Direct answer (`.guide-direct`): `Short daily cycles combining pronunciation, scene speaking, exam drills, and study-abroad targets outperform occasional marathon study sessions.`
- Table (`aria-label="Four-stage TOPIK Level 4 study routine"`):
  - Headers: `Stage` | `Core focus` | `Daily activity` | `SYNK program`
  - Row 1: `Stage 1` | `Daily voice warm-up` | `Shadow native pronunciation on three everyday Korean idioms` | `Daily 3 Korean Idioms (no login, KR)`
  - Row 2: `Stage 2` | `Speaking Level 4 patterns` | `Speak inside drama scenes and apply one native-language fix` | `SYNK WORLD Web Preview`
  - Row 3: `Stage 3` | `TOPIK II exam readiness` | `Practice listening, reading, and writing questions 51 to 54 (3 checks daily)` | `SYNK WORLD TOPIK Practice`
  - Row 4: `Stage 4` | `Classroom and arrival planning` | `Combine 30 minutes of speaking in every 90-minute class, 8 Synapse textbooks, study-cost checks, and a 72-hour arrival plan` | `Ulaanbaatar Classroom & SYNK PATH`

### Section 3 (`section.guide-sec.of#s3`)
- H2: `Four steps to start preparing for TOPIK Level 4 today`
- Direct answer (`.guide-direct`): `Start with SYNK's free open web tools today to benchmark your speaking and listening gaps before enrolling in a formal cohort.`
- Ordered list (`ol.rows.guide-steps`):
  1. `01` / `<a href="/korean/idioms/" hreflang="ko">Start 5-minute daily voice shadowing (KR) <i aria-hidden="true">→</i></a>` / `Listen to native pronunciation and compare your voice on three idioms a day with no account required.`
  2. `02` / `<a href="/world/?lang=en">Open SYNK WORLD web preview <i aria-hidden="true">→</i></a>` / `Practice interactive drama scenes, Korean learning games, and TOPIK listening, reading, and writing feedback in one app.`
  3. `03` / `<a href="/study-abroad/check/" hreflang="ko">Match your target TOPIK level to university costs (KR) <i aria-hidden="true">→</i></a>` / `Check how TOPIK scholarship tiers affect your first-year Study in Korea budget in 60 seconds.`
  4. `04` / `<a href="/reserve/">Pre-register for the Feb 2027 regular program <i aria-hidden="true">→</i></a>` / `Reserve updates for the full TOPIK Level 4 program, Ulaanbaatar classroom, and alerts 90 days before 2-year score expiry.`

### FAQ (`section.band.wh#faq`) — 1:1 exact match with `FAQPage` JSON-LD
1. (open) Q: `Can I start SYNK's TOPIK Level 4 online practice right now?`
   A: `Yes. The SYNK WORLD web preview (drama speaking scenes, TOPIK listening and reading, and up to three daily writing checks when signed in) and daily three-idiom practice are open for free today. The full regular program and alerts 90 days before 2-year score expiry launch in February 2027 with pre-registration open now.`
2. Q: `Is SYNK available for learners preparing in Mongolia before studying in Korea?`
   A: `Yes. SYNK WORLD supports Korean, English, and Mongolian guidance, and Mongolian pre-arrival guidance is available through our Ulaanbaatar classroom portal. Graduates of the Ulaanbaatar classroom course who fall short of Level 4 on their first TOPIK receive a six-month app extension.`
3. Q: `Does using SYNK WORLD writing feedback guarantee a TOPIK Level 4 score?`
   A: `No. Writing feedback and 3-day spaced scene review are structured practice tools to help reduce recurring mistakes, and SYNK does not guarantee exam passing, university admission, or visa approval.`

### CTA Buttons (inside `#faq` right after `.faq-list`)
- Primary: `Open SYNK WORLD` (`/world/?lang=en`)
- Ghost 1: `Explore TOPIK Level 4 Program` (`/en/korean/`)
- Ghost 2: `Explore Ulaanbaatar Classroom` (`/en/classroom/`)

### Next Guide Banner (`a.next.guide`)
- href: `/en/guides/`
- small: `SYNK GUIDES`
- b: `All Practical Guides`

---

## 5. 기존 허브 및 가이드 04 연결 갱신 문구

### 5-1. 국문 허브 (`/guides/index.html`)
- `<title>`: `실무 가이드 | AI 광고, AI 출강, 1인 자동화, 한국 유학, TOPIK 4급 | SYNK`
- `<meta name="description">`: `AI 모델 광고 제작 비용과 절차, 기업과 기관 AI 실무 출강 기준, 1인 사장님 AI 업무 자동화 순서, 한국 유학 첫해 비용과 첫 72시간 정착, TOPIK 4급 온라인 공부 순서까지 사실과 기준표로 정리했습니다.`
- Hero `.sub`: `AI 모델 광고, 기업 AI 실무 출강, 1인 사장님 업무 자동화, 한국 유학 정착, TOPIK 4급 공부 순서까지 실제 운영 기준과 비교표를 정리했습니다.`
- 카드 그리드 클래스: `<div class="arch text-only c3 span-first" style="--c:3;margin-top:0">` (5장 빈칸 없는 2+1 / 1+1+1 균형 그리드)
- 5번째 카드 (`/guides/topik-4-study-roadmap/`):
  - `.no`: `05 KOREAN`
  - `h3`: `TOPIK 4급 온라인 공부 순서와 드라마 한국어 회화 활용법`
  - `p`: `드라마 장면 말하기와 3일 간격 복습, TOPIK II 쓰기 51번부터 54번 첨삭, 2년 성적 만료 관리까지 4급 준비 순서를 정리했습니다.`
  - `.more`: `가이드 읽기`
- JSON-LD `ItemList`: `numberOfItems: 5`, 5번째 항목 `{"@type":"ListItem","position":5,"name":"TOPIK 4급 온라인 공부 순서와 드라마 한국어 회화 활용법","url":"https://synk.im/guides/topik-4-study-roadmap/"}`
- 무료 도구(`.plats.guide-tools`) 추가 링크 2건(기존 `/korean/` 정본 문구 그대로): `SYNK WORLD 열기` (`/world/`), `오늘의 관용구 세 문제 풀기` (`/korean/idioms/`)

### 5-2. 영문 허브 (`/en/guides/index.html`)
- `<title>`: `Practical Guides | AI Video Ads, AI Training, Solo Automation, Study in Korea, TOPIK 4 | SYNK`
- `<meta name="description">`: `Transparent pricing tables, workflow checklists, and operating standards for AI model video ads, corporate AI training, solo business automation, studying in Korea, and TOPIK Level 4 prep.`
- Hero `.sub`: `Clear pricing tables, production steps, and field checklists across AI model ads, corporate AI training, solo automation, Study in Korea settlement, and TOPIK Level 4.`
- 카드 그리드 클래스: `<div class="arch text-only c3 span-first" style="--c:3;margin-top:0">`
- 5번째 카드 (`/en/guides/topik-4-study-roadmap/`):
  - `.no`: `05 KOREAN`
  - `h3`: `TOPIK Level 4 Online Study Roadmap and K-Drama Speaking Guide`
  - `p`: `Combine K-drama scene speaking, 3-day spaced review, writing feedback for questions 51 to 54, and alerts 90 days before 2-year score expiry in one practical roadmap.`
  - `.more`: `Read guide`
- JSON-LD `ItemList`: `numberOfItems: 5`, 5번째 항목 `{"@type":"ListItem","position":5,"name":"TOPIK Level 4 Online Study Roadmap and K-Drama Speaking Guide","url":"https://synk.im/en/guides/topik-4-study-roadmap/"}`
- 무료 도구(`.plats.guide-tools`) 추가 링크 2건(기존 `/en/korean/` 정본 문구 그대로): `Open SYNK WORLD` (`/world/?lang=en`), `Try today's three Korean idioms (KR)` (`/korean/idioms/`, `hreflang="ko"`)

### 5-3. 가이드 04 다음 배너 연결 변경
- 국문 `/guides/korea-study-cost-checklist/index.html` (`a.next.guide`):
  - href: `/guides/topik-4-study-roadmap/`
  - small: `GUIDE 05 / KOREAN`
  - b: `TOPIK 4급 온라인 공부 순서와 드라마 한국어`
- 영문 `/en/guides/korea-study-cost-checklist/index.html` (`a.next.guide`):
  - href: `/en/guides/topik-4-study-roadmap/`
  - small: `GUIDE 05 / KOREAN`
  - b: `TOPIK Level 4 Study Roadmap`

### 5-4. `llms.txt` 추가 문구
- `## 실무 가이드 (SYNK Guides)` 5번째 줄 추가:
  `- TOPIK 4급 온라인 공부 순서와 드라마 한국어 회화 활용법: https://synk.im/guides/topik-4-study-roadmap/`
- `## In English (Summary)` `Practical Guides (English)` 5번째 줄 추가:
  `  - TOPIK Level 4 Online Study Roadmap and K-Drama Speaking Guide: https://synk.im/en/guides/topik-4-study-roadmap/`
