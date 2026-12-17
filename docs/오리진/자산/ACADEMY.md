# ACADEMY 자산과 약점

2026년 12월 12일부터 SYNK SHIFT의 AI 실무 교육과 출강을 맡는다. 한국어 학습 자산은 [LIFE](LIFE.md#어학-준비)에서 관리한다. 옛 LAB 기록과 약점 번호는 유지한다.

## AI 교육 · 출강 · 강사 채널 가동 자산 (2026-12-07 구 SHIFT 이관)

- [내 일 하나, AI로 줄여 보기](../../../experiences/ai-one-task/README.md): `synk.im/shift/ai-one-task/`. 직업과 할 일을 고르고 빈칸을 채우면 9개 업무 전체에서 복사 전 전후 비교(`.ba-mini`)를 먼저 보여 주고 AI에 붙여 넣을 요청문과 전후 단축 시간을 잰다. 완료 화면에서 브라우저 로컬 1080×1350 PNG 절감 시간 카드 저장(사용자 입력 메모 미포함·서버 비전송)과 솔리오 PC 앱(`/shift/solio/?from=ai-one-task`)·아카데미 맞춤 출강(`/ai/`) 두 갈래로 이어진다(2026-12-09 Wave 4 · 4B).
- [7일 AI 숙제](../../../experiences/synk-home-v2/public/shift/ai-homework/index.html): `synk.im/shift/ai-homework/`. 「내 일 하나」 완료 화면의 「7일 숙제로 이어 가기」와 강의 쪽 01 카드에서 들어온다. 휴대폰 달력 알림(Google 링크, `.ics`)으로 하루 한 쪽씩 열고, 7일째에 고치고 확인한 시간까지 뺀 절감 시간을 기록 카드로 받는다. 가입과 개인정보 입력이 없고 적은 시간과 돈은 브라우저에만 남는다(2026-12-17, [장](../판/261214-ACADEMY-seven-day-ai-homework.md)).
- `synk.im/ai/` · `synk.im/en/ai/` · `synk.im/en/entertainment/academy/`: 4가지 출강 과정, 7개 대표 커리큘럼, 한·영 고밀도 실무 심화 3사례 전후 비교(`#deep-cases` · 측정 공식 · 3분 체험 연결), 한·영 3단계 솔리오 자동화 연결(`#to-solio`), 60초 진단 자동 이어받기 배너(`#diagBanner` · 16조합 과정 자동 선택), 한·영 `EducationalOrganization`·`FAQPage` JSON-LD(2026-12-10 Wave 4D 영문 아카데미 보이는 FAQ 3문항 및 접근성 보강 라이브)를 운영한다(2026-12-09 Wave 4 · 4B · 2026-12-10 Wave 4C·4D 및 로컬 비추적 `experiences/synk-ai-concierge/` 옛 스톡모델 12명 정리·페르소나 윤슬/노아 교체·SYNK 2.0 SMS 템플릿 동기화 227/227 통과).
- [synkbrief AI 토론 라디오 설계](../../마케팅/synkbrief_AI토론라디오_설계.md)와 synkbrief 숏폼 게시 줄.
- yuhobuilds 게시 줄과 SHIFT 네이버 블로그([지금걸주소](../지금걸주소.json)).

## 재는 길

- AI 교육: `/shift/ai-one-task/` · 핵심 행동 `ai_one_task_copy`(요청문 복사), 실무 적용 · 출강 문의 · 솔리오 전환.
- 7일 AI 숙제: `/shift/ai-homework/` · 핵심 행동 일곱(`ai_homework_calendar` · `ai_homework_day7` · `ai_homework_applied` · `ai_homework_not_yet` · `ai_homework_saved_none` · `ai_homework_saved_under30` · `ai_homework_saved_30plus`). 본질 판정은 공개 뒤 28일의 `ai_homework_applied`로 한다.

## 약점

- **①** [어학 준비 약점 ④](LIFE.md#약점)로 옮겼다.
- **② (AI 교육) 뻔한 입문 슬롭을 넘어선 고밀도 실무 심화 워크플로와 전후 결과 예시가 부족하다.** (1차 풀림 2026-12-09 Wave 4) `synk.im/ai/#deep-cases`에 실무 심화 3사례 전후 비교와 절감 시간 측정 기준, `synk.im/shift/ai-one-task/` 9개 업무 전체 복사 전 전후 비교를 공개했다. 실제 수강생 7일 업무 적용률과 수정·검토 시간 포함 절감 시간 실측 누적은 후속 과제다. 2026-12-17부터 `synk.im/shift/ai-homework/`가 7일 안 실무 적용과 절감 시간 구간을 행동 이름으로 센다(첫 판독은 공개 뒤 28일).
- **③ (AI 교육 → SHIFT 연결) 웹 체험과 강의에서 SYNK SHIFT의 솔리오로 자연스럽게 이어지는 다음 걸음이 화면에 없다.** (풀림 2026-12-09 Wave 4) `synk.im/ai/#to-solio` 3단계 사다리, 문의 구역 안내, `synk.im/shift/ai-one-task/` 완료 화면 2갈래와 하단 링크에서 `synk.im/shift/solio/`로 직접 연결했다.
