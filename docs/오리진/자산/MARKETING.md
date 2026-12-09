# MARKETING 자산과 약점

2026-12-07 개편 기준. SYNK 엔터테인먼트 마케팅 부서(사장님 맞춤 광고 대행 + SYNK 전사 마케팅 본부)의 자산이다. 본질은 [사람의 마음을 움직여서 실제 행동까지 이어지게 하는 것](../본질.md)이다. Wave 2A(2026-12-07)에 옛 `PULSE.md`의 광고 갈래와 약점 번호를 이 시트로 그대로 옮겼다(격차 줄의 옛 「PULSE 약점 ①②」는 이 시트의 같은 번호다).

## 가동 자산

- `synk.im/studio/`: 광고와 영상을 맡기려는 손님의 입구다. 의뢰와 작업 소식은 손님 방에서 주고받는다. 2026-12-09(Wave 4)에 업종 4종 광고 전후 비교 쇼케이스(`#before-after`, `/entertainment/marketing/` 직결)와 `Service`·`FAQPage` JSON-LD를 반영했다.
- `synk.im/diagnosis/` · `synk.im/studio/fit/`: 무로그인 60초 통합 진단(`/diagnosis/`)에서 아카데미(`/ai/`), SHIFT(`/shift/solio/`), 마케팅(`/studio/fit/`) 세 경로 모두 `#handoff=` 1회 소비로 조건을 자동 승계하고, 준비서 상담 메일(`mailto:` 1,900자 이하)과 무료 광고 진단서까지 잇는다([261204-MARKETING-ad-fit-check](../판/261204-MARKETING-ad-fit-check.md)).
- 광고에 쓰는 인물은 [ARTIST 자산](ARTIST.md)의 PULSE AI 모델이고, 영상은 [CONTENTS 자산](CONTENTS.md)의 제작 절차로 만든다.

## 재는 길

- `synk.im/studio/fit/`(핵심 행동 `studio_fit_brief_copy`, 14일 목표 방문 30회 이상 · 전환율 20% 이상) 1개 화면이 라이브 반영되어 측정을 시작했다(2026-12-04). `/studio/` 보조 입구와 주간 PULSE 티스토리 예약에서 유입된다.

## 약점

- **① 성과를 눈으로 견줄 곳이 없다.** (1차 풀림 2026-12-09 Wave 4) `synk.im/studio/#before-after`에 업종 4종 광고 전후 비교 쇼케이스를 공개하고 `/entertainment/marketing/`에서 바로 연결했다. 실고객 집행 전후 수치 사례 누적은 후속 과제다.
- **② 묻기 전에 혼자 알아볼 도구가 없다.** 1차 자가 진단(`synk.im/studio/fit/`)을 12-04에 공개해 14일 실측을 시작했다(방문 30회 · 복사 전환율 20% 검증 중).
- **③ 전사 마케팅 자동화 퍼널이 없다.** (1차 착수 2026-12-09 Wave 4) 60초 통합 진단(`/diagnosis/`)의 3경로(`/studio/fit/` · `/ai/` · `/shift/solio/`) `#handoff=` 1회 소비 자동 승계, 준비서 상담 메일, 핵심 5쪽 `schema.org` JSON-LD(GEO/SEO)를 라이브 공개했다. 이메일 온보딩, 댓글 · DM 자동화, 프로그래매틱 SEO, 제품 안 바이럴 공유 루프(PLG) · 어필리에이트 발굴은 후속 과제다.
