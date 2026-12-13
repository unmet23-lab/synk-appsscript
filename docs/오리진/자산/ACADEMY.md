# ACADEMY 자산과 약점

2026-12-07 개편 기준. SYNK 엔터테인먼트 아카데미 부서(한국어 교육 + 구 SHIFT에서 이관한 AI 교육 · 출강 · 강사 채널) 자산이다. Wave 2A(2026-12-07)에 옛 `LAB.md`를 한 줄도 빼지 않고 이 시트로 옮겼다(옛 키 LAB → ACADEMY). 본질은 [한국어 교육의 재미 · 성취감 극대화와, 뻔한 입문 슬롭을 버린 전문 · 디테일 AI 실무 변화](../본질.md)다.

## 한국어 교육 가동 자산

- 몽글 앱의 길: Day 1~365로 한글 0에서 TOPIK 4급까지 가는 한 길이다. 튜터는 까몽과 마린이고, 손님이 튜터 성격을 골라 실력과 성향을 읽는 AI 튜터로 키운다([본질](../본질.md) ACADEMY 절, 결정 12-07 행).

- [하루 세 문제 관용구](../../../experiences/idiom-daily/README.md): `synk.im/korean/idioms/`에 공개했다. 88문제이고 로그인 없이 1분 안에 끝난다. 틀린 말은 다음 날 한 번 다시 나오고, 다시 맞힌 말은 3일 뒤 다른 꼴로 한 번 더 확인한다(`recheck`, 2026-12-09 Wave 4B). 끝내면 최근 7일 도장과 브라우저 로컬 1080×1350 PNG 성취 카드 저장(서버 비전송)을 제공한다. 12월 6일부터는 문제마다 원어민 소리를 듣고 내 목소리를 녹음해 이어 들어 볼 수 있다(88문제 176개 음원).
- 관용구 영어 말 쪽(`synk.im/en/korean/idioms/w/`, 2026-12-13 공개, 목록과 말 쪽 88개가 라이브에서 열리고 사이트맵과 measured에 89쪽 반영): 88개 말마다 한 쪽에 영어 뜻, 글자 그대로의 뜻, 예문(한국어와 영어), 같은 원어민 소리(Listen과 Slow), 표준국어대사전 뜻을 싣고 하루 세 문제로 잇는다. 소리를 다시 구우면 `node tools/build-idiom-pages.js`로 함께 다시 만든다([261212-MARKETING-idiom-pages-search-door](../판/261212-MARKETING-idiom-pages-search-door.md)).
- [TOPIK 실전 모의시험](../../../experiences/topik-mock/README.md): 공개 자리는 `synk.im/korean/topik-mock/`다(장 `261210-ACADEMY-topik-mock-open`). 가입 없이 TOPIK I 70문항과 TOPIK II 104문항을 실제 순서와 시간으로 풀고, 틀린 문항마다 보기별 까닭을 한국어 · 영어 · 몽골어로 읽는다. 듣기 음원 62개와 성적표 카드 저장이 있다.
- [TOPIK 문항 묶음](../../../experiences/topik-items/README.md): 직접 만든 문항과 검수 기록, 듣기 음원이 있다.
- [TOPIK 3→4급 단원 원고](../../../experiences/topik-units/README.md): 지금은 U14 한 단원이다.
- SYNK WORLD: 회화와 재미로 한국에 사는 유학생이 4급을 지키게 하는 자리다. [SYNK WORLD 3D 홈](../../../experiences/synk-world-home/README.md): 방 · 아바타 · 옷장 시제품의 코드와 검증 기록이다. 지금 공개된 WORLD의 첫 화면은 [앱](../../../experiences/synk-world-app/README.md)이다.
- LAB 숏폼 게시 줄(계정 분류 키는 옛 LAB 그대로)은 영어 네 채널(유튜브 · 인스타그램 · 페이스북 · 틱톡)과 영어 텔레그램에 관용구 화면(`synk.im/korean/idioms/`), 몽골어 네 채널에 TOPIK 실전 모의시험(`synk.im/korean/topik-mock/`, 2026-12-11 `261210-ACADEMY-topik-mock-doors`), 몽골어 텔레그램에 한국 유학 확인 화면(`synk.im/study-abroad/check/`) 주소가 걸려 있다([지금걸주소](../지금걸주소.json)).
- `synk.im/korean/`과 `synk.im/en/korean/` 첫 화면에 관용구 화면(2026-12-06)과 TOPIK 실전 모의시험(2026-12-11)으로 들어가는 단추가 있고, 두 화면 모두 사이트맵에 올라 있다.

## AI 교육 · 출강 · 강사 채널 가동 자산 (2026-12-07 구 SHIFT 이관)

- [내 일 하나, AI로 줄여 보기](../../../experiences/ai-one-task/README.md): `synk.im/shift/ai-one-task/`. 직업과 할 일을 고르고 빈칸을 채우면 9개 업무 전체에서 복사 전 전후 비교(`.ba-mini`)를 먼저 보여 주고 AI에 붙여 넣을 요청문과 전후 단축 시간을 잰다. 완료 화면에서 브라우저 로컬 1080×1350 PNG 절감 시간 카드 저장(사용자 입력 메모 미포함·서버 비전송)과 솔리오 PC 앱(`/shift/solio/?from=ai-one-task`)·아카데미 맞춤 출강(`/ai/`) 두 갈래로 이어진다(2026-12-09 Wave 4 · 4B).
- `synk.im/ai/` · `synk.im/en/ai/` · `synk.im/en/entertainment/academy/`: 4가지 출강 과정, 7개 대표 커리큘럼, 한·영 고밀도 실무 심화 3사례 전후 비교(`#deep-cases` · 측정 공식 · 3분 체험 연결), 한·영 3단계 솔리오 자동화 연결(`#to-solio`), 60초 진단 자동 이어받기 배너(`#diagBanner` · 16조합 과정 자동 선택), 한·영 `EducationalOrganization`·`FAQPage` JSON-LD(2026-12-10 Wave 4D 영문 아카데미 보이는 FAQ 3문항 및 접근성 보강 라이브)를 운영한다(2026-12-09 Wave 4 · 4B · 2026-12-10 Wave 4C·4D 및 로컬 비추적 `experiences/synk-ai-concierge/` 옛 스톡모델 12명 정리·페르소나 윤슬/노아 교체·SYNK 2.0 SMS 템플릿 동기화 227/227 통과).
- [synkbrief AI 토론 라디오 설계](../../마케팅/synkbrief_AI토론라디오_설계.md)와 synkbrief 숏폼 게시 줄.
- yuhobuilds 게시 줄과 SHIFT 네이버 블로그([지금걸주소](../지금걸주소.json)).

## 재는 길

- 한국어 교육: `/korean/idioms/` · 핵심 행동 `idiom_daily_complete`(오늘 세 문제를 끝냄).
- TOPIK 모의시험: `/korean/topik-mock/` · 핵심 행동 `topik_mock_complete`(실전을 끝까지 풀어 결과를 처음 엶).
- AI 교육: `/shift/ai-one-task/` · 핵심 행동 `ai_one_task_copy`(요청문 복사), 실무 적용 · 출강 문의 · 솔리오 전환.

## 약점

- **① (한국어) 듣고 따라 말하기(풀림 2026-12-06 `261205-ACADEMY-idiom-hear-and-say`), 내 약점 복습이 하루에서 끝남 · 남에게 보일 성취 카드 부재(풀림 2026-12-09 Wave 4B).** `synk.im/korean/idioms/`에 1차 복습 정답 뒤 3일 뒤 다른 꼴 재확인(`recheck`)과 브라우저 로컬 1080×1350 PNG 성취 카드 저장을 반영했다.
- **② (AI 교육) 뻔한 입문 슬롭을 넘어선 고밀도 실무 심화 워크플로와 전후 결과 예시가 부족하다.** (1차 풀림 2026-12-09 Wave 4) `synk.im/ai/#deep-cases`에 실무 심화 3사례 전후 비교와 절감 시간 측정 기준, `synk.im/shift/ai-one-task/` 9개 업무 전체 복사 전 전후 비교를 공개했다. 실제 수강생 7일 업무 적용률과 수정·검토 시간 포함 절감 시간 실측 누적은 후속 과제다.
- **③ (AI 교육 → SHIFT 연결) 웹 체험과 강의에서 SYNK SHIFT의 솔리오로 자연스럽게 이어지는 다음 걸음이 화면에 없다.** (풀림 2026-12-09 Wave 4) `synk.im/ai/#to-solio` 3단계 사다리, 문의 구역 안내, `synk.im/shift/ai-one-task/` 완료 화면 2갈래와 하단 링크에서 `synk.im/shift/solio/`로 직접 연결했다.
