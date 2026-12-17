# 영어 질문에 답하는 Substack 글 (2026-12-17)

유호님 12-17 「응, 만들어 줘」. AI 인용 측정의 영어 일반 질문(E01~E10)에는 답을 놓아 둔 바깥 글이 없었다. 한국어 질문은 [네이버 글](../GEO_질문답변_20261214/README.md)이 맡고 있으니, 영어 질문은 SYNK 뉴스레터(synklab.substack.com)에 한 주에 한 편씩 답한다. Substack 글은 검색 엔진과 AI 검색이 잘 읽고, 메일을 보내지 않고 웹에만 공개할 수 있어 구독자에게 부담을 주지 않는다.

## 질문과 글의 짝

차례와 각 글에서 밝힐 것은 [차례.json](차례.json)에 있다. 측정 질문은 비공개 보관함의 `질문세트_v1.json`(11-17)이고, 12-12에 접은 울란바토르 교실 질문(E11)은 뺐다.

| 글 | 답하는 측정 질문 | 정본 | 무료로 먼저 해 볼 곳 |
|---|---|---|---|
| EN1 AI 모델이 이어지는 광고 스튜디오 | E01 | /en/studio/, /en/guides/ai-video-ad-cost/ | /en/studio/fit/ |
| EN2 드라마 대사로 말하는 한국어 앱 | E05, E06 | /en/korean/, /en/guides/topik-4-study-roadmap/ | /world/?lang=en |
| EN3 TOPIK 4급 온라인 준비 | E07, E08 | /en/guides/topik-4-study-roadmap/, /en/korean/ | /korean/topik-mock/ |
| EN4 K-뷰티 광고 제작 고르기 | E02 | /en/guides/ai-video-ad-cost/, /en/studio/ | /en/studio/fit/ |
| EN5 배우 출신이 연출하는 스튜디오 | E04 | /en/studio/, /en/founder/ | /en/studio/fit/ |
| EN6 유학 준비 초보자 앱 | E09 | /en/korean/, /en/study-abroad/ | /korean/idioms/ |
| EN7 몽골에서 유학 전 한국어 | E10 | /en/korean/, /en/study-abroad/ | /world/?lang=en |
| EN8 AI 브랜드 시리즈 | E03 | /en/studio/, /en/entertainment/contents/ | /en/studio/fit/ |

## 만든 길

- 네이버 회차와 같은 도구 `tools/질문글.cjs`에 `--판 영문`을 붙여 쓴다. 영문 판은 원고 자리가 `<글>/게시/substack/post.md`이고, 틀은 `**Title**`, `**Subtitle**`, `---`, `**Body**`다. Substack 편집기가 표를 그리지 못해 표 대신 목록을 쓰고, 영어 과장어와 줄표를 따로 걸러 낸다.
- 초안은 카본(`gemini-4-carbon` high)이 그날 받아 온 synk.im 영문 쪽 원문만 근거로 쓴다. 네온이 먼저 보고, 오푸스가 숫자와 기능을 원문과 한 줄씩 대조한다. 카본과 네온에게 주는 지시는 [작성지시](작성지시.md)에 있다.
- 올리기는 `tools/질문글.cjs --판 영문 서브스택`이 짠 ego 스크립트가 한다. 원고 본문을 Substack 글 짜임으로 바꾸는 일은 `tools/lib/서브스택글.cjs`가 맡고, 바꾼 뒤에도 글이 한 글자도 달라지지 않는지 먼저 본다. 초안을 만든 뒤 다시 읽어 제목, 부제, 본문이 원고와 같을 때만 공개하며, 공개는 메일 발송 없이 웹에만 한다.
- 주간 회차는 수요일 10:00 Windows 예약 「SYNK 클로드예약 synk-geo-qa-en-weekly」가 [주간회차](주간회차.md)를 따라 돈다.

## 미리 받아 둔 원고

12월 17일에 대기 중인 EN2~EN8 일곱 편의 원고를 미리 받아 두었다(유호님 12-17 「응, 받아 둬」). 수요일 회차는 [주간회차](주간회차.md) 3번의 「미리 받아 둔 원고」 길로 이어 가고, 가격과 날짜, 앱 이름은 그날 공개된 쪽과 다시 대조한다. 일곱 편 모두 카본 초안, 네온 검수, 오푸스의 원문 한 줄씩 대조를 거쳤고, 고친 뒤 네온을 다시 통과했다.

- **같은 날 바뀐 앱 이름.** 12-17 결정으로 나의 서울 드라마는 SYNK LEVEL, 미리 서울은 SYNK HANGUL 365, PATH는 SYNK PATH가 됐다. 홈페이지 원본에는 들어갔지만 라이브 synk.im에는 아직 옛 이름이 보여서, 원고는 홈페이지 원본의 영문 쪽을 근거로 새 이름으로 맞췄다. 라이브가 늦게 바뀌어도 원고를 옛 이름으로 되돌리지 않는다.
- **도구가 잘못 읽던 화면 말.** 도구는 화면이 다 뜨기 전의 글을 받아서, 영문 체험 쪽(`/world/?lang=en`)을 한국어 화면으로, TOPIK 모의시험 쪽을 한국어만 있는 쪽으로 읽었다. 브라우저로 열어 보니 체험 쪽은 영어 화면에 동네 지도 장소 이름만 한국어였고, 모의시험 쪽은 위쪽 English 단추로 화면이 영어로 바뀌었다. 하루 3문제 관용구 쪽은 영어 화면이 없는 한국어 뜻 맞히기였다. 이 내용을 차례.json의 「밝힐것」에 적어 카본과 네온이 같은 사실을 보게 했다.
- **원문에 없던 주장.** 네온이 통과시켰지만 원문에 없던 문장을 오푸스 대조에서 걸러 고쳤다. 예를 들어 EN5의 「배우 경력이 광고를 이렇게 바꾼다」는 단락은 근거가 없어, 손님이 직접 확인할 점으로 바꿨다. EN6과 EN7의 「많은 학생이 4급을 준비한다」, EN4와 EN8에서 다른 회사들의 방식을 설명한 문장도 뺐다.
- **도구 고침.** EN3, EN5, EN7은 구독 카본이 빈 답을 내서 다시 받았고, EN5는 두 번 막혀 웹 카본으로 받았다. 영어 웹 답은 이름표와 제목이 빈 줄 없이 붙어 오고 소제목과 목록 머리말이 길어서 `받기`가 틀을 되돌리지 못했다. 이제 영문 판에서는 되돌린다([시험](../../../tests/질문글.test.js)). 작품과 대회 이름에 든 느낌표(「Youth UP! SDGs Contest」)는 따옴표 안에서만 허용한다.

## 공개한 글

| 글 | 제목 | 공개 | 주소 |
|---|---|---|---|
| EN1 | Which Korean AI Video Ad Studios Keep the Same AI Model Across a Campaign? | 12-17(메일 없이 웹만) | https://synklab.substack.com/p/which-korean-ai-video-ad-studios |
