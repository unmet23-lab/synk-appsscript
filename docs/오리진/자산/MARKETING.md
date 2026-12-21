# MARKETING 자산과 약점

2026-12-07 개편 기준. SYNK 엔터테인먼트 마케팅 부서(사장님 맞춤 광고 대행 + SYNK 전사 마케팅 본부)의 자산이다. 본질은 [사람의 마음을 움직여서 실제 행동까지 이어지게 하는 것](../본질.md)이다. Wave 2A(2026-12-07)에 옛 `PULSE.md`의 광고 갈래와 약점 번호를 이 시트로 그대로 옮겼다(격차 줄의 옛 「PULSE 약점 ①②」는 이 시트의 같은 번호다).

## 가동 자산

- `synk.im/studio/` · `synk.im/en/studio/`: 광고와 영상을 맡기려는 손님의 입구다. 의뢰와 작업 소식은 손님 방에서 주고받는다. 2026-12-09(Wave 4 · 4B)에 한·영 업종 4종 광고 전후 비교 쇼케이스(`#before-after`, `/entertainment/marketing/` 직결)와 `Service`·`FAQPage` JSON-LD를 반영했고, 2026-12-10(SEO/GEO/AEO 전면 개편)에 보이는 FAQ 1:1 아코디언과 실무 가이드 허브(`/guides/`, 4편 가이드)를 추가했다.
- `synk.im/diagnosis/` · `synk.im/en/diagnosis/` · `synk.im/studio/fit/` · `synk.im/en/studio/fit/`: 무로그인 60초 통합 진단(한·영 `/diagnosis/` · `/en/diagnosis/`)에서 아카데미(`/ai/`), SHIFT(`/shift/solio/`), 마케팅(국문 `/studio/fit/` · 영문 `/en/studio/fit/`) 세 경로 모두 `#handoff=` 1회 소비로 조건을 자동 승계하고, 준비서 상담 메일(`mailto:` 1,800~1,900자 이하), 브라우저 로컬 1080×1350 PNG 결과 카드 저장(서버 비전송·개인정보 0건), 무료 광고 진단서(`#audit`)까지 잇는다([261204-MARKETING-ad-fit-check](../판/261204-MARKETING-ad-fit-check.md)). 2026-12-10(Wave 4D)에 영문 60초 광고 견적·무료 영문 광고 사전 점검 `/en/studio/fit/`(`studio_fit_en_brief_copy`), 영문 5부서 보이는 FAQ·`FAQPage` JSON-LD(마케팅 정가 99,000~2,500,000원 일치), 라이브 컨시어지 위젯 영문 폴백(`/en/studio/fit/`)을 라이브 공개했다.
- 광고에 쓰는 인물은 [ARTIST 자산](ARTIST.md)의 PULSE AI 모델이고, 영상은 [CONTENTS 자산](CONTENTS.md)의 제작 절차로 만든다.
- `synk.im/en/korean/idioms/w/`(2026-12-13 공개, 라이브에서 열림): 검색과 AI 검색에서 관용구 뜻을 찾는 사람을 받는 영어 말 쪽 88개와 목록 쪽이다. 쪽마다 뜻, 글자 그대로의 뜻, 예문과 원어민 소리, 표준국어대사전 뜻과 출처를 정적 글로 싣고 단추 하나로 하루 세 문제(`/korean/idioms/`)에 잇는다. `node tools/build-idiom-pages.js`로 만들고 89쪽을 사이트맵과 measured에 올렸다([261212-MARKETING-idiom-pages-search-door](../판/261212-MARKETING-idiom-pages-search-door.md)).
- TOPIK 시험 달력 주제 도구 `tools/시험달력주제.js`(2026-12-18 반영, 장 `261214-MARKETING-topik-calendar-content`, `0adc034b9`): 접수, 시험, 발표 날짜 하나의 달력에서 LAB 몽골 게시 주제를 고른다. 내부 도구라 손님 화면은 없다.

## 재는 길

- `synk.im/studio/fit/`(`studio_fit_brief_copy`, 14일 목표 방문 30회 이상 · 전환율 20% 이상) · `synk.im/en/studio/fit/`(`studio_fit_en_brief_copy`) · `synk.im/diagnosis/`(`boss_diagnosis_copy`) · `synk.im/en/diagnosis/`(`boss_diagnosis_en_copy`) 네 화면이 라이브 측정(`site-visit-scope.json` 53 measured)에 올라 있다(2026-12-04 · 2026-12-09 · 2026-12-10 Wave 4D). `/studio/`·`/en/studio/`·`/en/entertainment/marketing/`, 영문 전 페이지 네비/푸터, 컨시어지 위젯, 주간 PULSE 티스토리 예약에서 유입된다.

## 약점

- **① 성과를 눈으로 견줄 곳이 없다.** (1차 풀림 2026-12-09 Wave 4 · 4B) `synk.im/studio/#before-after`와 `synk.im/en/studio/#before-after`에 한·영 업종 4종 광고 전후 비교 쇼케이스를 공개하고 `/entertainment/marketing/`에서 바로 연결했다. 실고객 집행 전후 수치 사례 누적은 후속 과제다.
- **② 묻기 전에 혼자 알아볼 도구가 없다.** 1차 자가 진단(`synk.im/studio/fit/`)을 12-04에, 60초 통합 진단(`synk.im/diagnosis/`, `boss_diagnosis_copy` 전환 측정·PNG 결과 카드)을 12-09에 라이브 공개해 실측을 시작했다.
- **③ 전사 마케팅 자동화 퍼널이 없다.** (5차 진전 2026-12-10 SEO/GEO/AEO 전면 개편 + Wave 4C·4D) 60초 통합 진단 한·영(`/diagnosis/` · `/en/diagnosis/`) 및 광고 견적·무료 사전 점검 한·영(`/studio/fit/` · `/en/studio/fit/`) 3경로 자동 승계·전환 측정, 체험 6종 브라우저 로컬 PNG 공유 카드, 영문 5개 부서 페이지와 보이는 FAQ 1:1 `FAQPage` JSON-LD(총 20쪽), `llms.txt`·`sitemap.xml`(라이브 82 URL)·`site-visit-scope.json`(라이브 53 measured)·실무 가이드 한·영 10쪽·`tools/seo/seo-audit.mjs`·`AI재기.js` Gemini 복구까지 구축했다. 이메일 온보딩, 댓글 · DM 자동화, 외부 커뮤니티 배포 및 백링크 누적, 어필리에이트 발굴은 후속 과제다.
