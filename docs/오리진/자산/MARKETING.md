# MARKETING 자산과 약점

2026-12-07 개편 기준. SYNK 엔터테인먼트 마케팅 부서(사장님 맞춤 광고 대행 + SYNK 전사 마케팅 본부)의 자산이다. 본질은 [사람의 마음을 움직여서 실제 행동까지 이어지게 하는 것](../본질.md)이다. Wave 2A(2026-12-07)에 옛 `PULSE.md`의 광고 갈래와 약점 번호를 이 시트로 그대로 옮겼다(격차 줄의 옛 「PULSE 약점 ①②」는 이 시트의 같은 번호다).

## 가동 자산

- `synk.im/studio/` · `synk.im/en/studio/`: 광고와 영상을 맡기려는 손님의 입구다. 의뢰와 작업 소식은 손님 방에서 주고받는다. 2026-12-09(Wave 4 · 4B)에 한·영 업종 4종 광고 전후 비교 쇼케이스(`#before-after`, `/entertainment/marketing/` 직결)와 `Service`·`FAQPage` JSON-LD를 반영했고, 2026-12-10(SEO/GEO/AEO 전면 개편)에 보이는 FAQ 1:1 아코디언과 실무 가이드 허브(`/guides/`, 4편 가이드)를 추가했다.
- `synk.im/diagnosis/` · `synk.im/studio/fit/`: 무로그인 60초 통합 진단(`/diagnosis/`)에서 아카데미(`/ai/`), SHIFT(`/shift/solio/`), 마케팅(`/studio/fit/`) 세 경로 모두 `#handoff=` 1회 소비로 조건을 자동 승계하고, 준비서 상담 메일(`mailto:` 1,900자 이하), 브라우저 로컬 1080×1350 PNG 결과 카드 저장(서버 비전송·개인정보 0건), 무료 광고 진단서까지 잇는다([261204-MARKETING-ad-fit-check](../판/261204-MARKETING-ad-fit-check.md)). 2026-12-09(Wave 4B)에 `/diagnosis/` `canonical`·`og:url`·`WebApplication` JSON-LD와 핵심 행동(`boss_diagnosis_copy`) 전환 측정을 붙였다.
- 광고에 쓰는 인물은 [ARTIST 자산](ARTIST.md)의 PULSE AI 모델이고, 영상은 [CONTENTS 자산](CONTENTS.md)의 제작 절차로 만든다.

## 재는 길

- `synk.im/studio/fit/`(핵심 행동 `studio_fit_brief_copy`, 14일 목표 방문 30회 이상 · 전환율 20% 이상)와 `synk.im/diagnosis/`(핵심 행동 `boss_diagnosis_copy`, 준비서 전체 복사) 두 화면이 라이브 측정에 올라 있다(2026-12-04 · 2026-12-09). `/studio/` 보조 입구와 주간 PULSE 티스토리 예약에서 유입된다.

## 약점

- **① 성과를 눈으로 견줄 곳이 없다.** (1차 풀림 2026-12-09 Wave 4 · 4B) `synk.im/studio/#before-after`와 `synk.im/en/studio/#before-after`에 한·영 업종 4종 광고 전후 비교 쇼케이스를 공개하고 `/entertainment/marketing/`에서 바로 연결했다. 실고객 집행 전후 수치 사례 누적은 후속 과제다.
- **② 묻기 전에 혼자 알아볼 도구가 없다.** 1차 자가 진단(`synk.im/studio/fit/`)을 12-04에, 60초 통합 진단(`synk.im/diagnosis/`, `boss_diagnosis_copy` 전환 측정·PNG 결과 카드)을 12-09에 라이브 공개해 실측을 시작했다.
- **③ 전사 마케팅 자동화 퍼널이 없다.** (3차 진전 2026-12-10 SEO/GEO/AEO 전면 개편) 60초 통합 진단(`/diagnosis/`)의 3경로(`/studio/fit/` · `/ai/` · `/shift/solio/`) `#handoff=` 1회 소비 자동 승계, `boss_diagnosis_copy` 전환 측정, 3종 체험 브라우저 로컬 PNG 공유 카드(PLG 1차)에 이어, `llms.txt` 두 줄기 전면 개편, 45쪽 `schema.org` 통합(`Organization` `sameAs` 27개 · `Person(#founder)` `sameAs` 9개 · 독립 도구 `canonical`+`WebApplication`/`Book`), 기존 7쪽+가이드 4쪽 보이는 FAQ 1:1 아코디언(AEO), v13 실무 가이드 허브(`/guides/` + 4편), `sitemap.xml` 69URL 확장, `tools/seo/seo-audit.mjs` 자동 검사기, `AI재기.js` Gemini(`gemini-4-hydrogen`) 복구와 외부 배포 패키지(`외부배포_패키지.md`)까지 구축했다. 이메일 온보딩, 댓글 · DM 자동화, 외부 커뮤니티 배포 및 백링크 누적, 어필리에이트 발굴은 후속 과제다.
