# LIFE 자산과 약점

2026-12-07 기준. 본질은 [한국에서 「내 삶이 안전하게 자리 잡았다」고 느끼게 하는 것](../본질.md)이다. Wave 2A(2026-12-07)에 옛 `PATH.md`를 한 줄도 빼지 않고 이 시트로 옮겼다(옛 키 PATH → LIFE). 앱 주소와 화면 이름의 PATH는 제품 이름이라 그대로 둔다.

## 어학 준비

2026년 12월 12일부터 한국어 앱과 무료 체험을 LIFE에서 맡는다. 과거 작업과 게시 계정의 분류는 그대로 둔다.

- 몽글 앱의 길: Day 1~365로 한글 0에서 TOPIK 4급까지 가는 한 길이다. 튜터는 노야와 유주이고, 손님이 튜터 성격을 골라 실력과 성향을 읽는 AI 튜터로 키운다([본질](../본질.md) ACADEMY 절, 결정 12-07 행).

- [하루 세 문제 관용구](../../../experiences/idiom-daily/README.md): `synk.im/korean/idioms/`에 공개했다. 88문제이고 로그인 없이 1분 안에 끝난다. 틀린 말은 다음 날 한 번 다시 나오고, 다시 맞힌 말은 3일 뒤 다른 꼴로 한 번 더 확인한다(`recheck`, 2026-12-09 Wave 4B). 끝내면 최근 7일 도장과 브라우저 로컬 1080×1350 PNG 성취 카드 저장(서버 비전송)을 제공한다. 12월 6일부터는 문제마다 원어민 소리를 듣고 내 목소리를 녹음해 이어 들어 볼 수 있다(88문제 176개 음원).
- 관용구 영어 말 쪽(`synk.im/en/korean/idioms/w/`, 2026-12-13 공개, 목록과 말 쪽 88개가 라이브에서 열리고 사이트맵과 measured에 89쪽 반영): 88개 말마다 한 쪽에 영어 뜻, 글자 그대로의 뜻, 예문(한국어와 영어), 같은 원어민 소리(Listen과 Slow), 표준국어대사전 뜻을 싣고 하루 세 문제로 잇는다. 소리를 다시 구우면 `node tools/build-idiom-pages.js`로 함께 다시 만든다([261212-MARKETING-idiom-pages-search-door](../판/261212-MARKETING-idiom-pages-search-door.md)).
- [TOPIK 실전 모의시험](../../../experiences/topik-mock/README.md): 공개 자리는 `synk.im/korean/topik-mock/`다(장 `261210-ACADEMY-topik-mock-open`). 가입 없이 TOPIK I 70문항과 TOPIK II 104문항을 실제 순서와 시간으로 풀고, 틀린 문항마다 보기별 까닭을 한국어 · 영어 · 몽골어로 읽는다. 듣기 음원 62개와 성적표 카드 저장이 있다.
- [TOPIK 문항 묶음](../../../experiences/topik-items/README.md): 직접 만든 문항과 검수 기록, 듣기 음원이 있다.
- [TOPIK 3→4급 단원 원고](../../../experiences/topik-units/README.md): 지금은 U14 한 단원이다.
- SYNK WORLD: 회화와 재미로 한국에 사는 유학생이 4급을 지키게 하는 자리다. [SYNK WORLD 3D 홈](../../../experiences/synk-world-home/README.md): 방 · 아바타 · 옷장 시제품의 코드와 검증 기록이다. 지금 공개된 WORLD의 첫 화면은 [앱](../../../experiences/synk-world-app/README.md)이다.
- LAB 숏폼 게시 줄(계정 분류 키는 옛 LAB 그대로)은 영어 네 채널(유튜브 · 인스타그램 · 페이스북 · 틱톡)과 영어 텔레그램에 관용구 화면(`synk.im/korean/idioms/`), 몽골어 네 채널에 TOPIK 실전 모의시험(`synk.im/korean/topik-mock/`, 2026-12-11 `261210-ACADEMY-topik-mock-doors`), 몽골어 텔레그램에 한국 유학 확인 화면(`synk.im/study-abroad/check/`) 주소가 걸려 있다([지금걸주소](../지금걸주소.json)).
- `synk.im/korean/`과 `synk.im/en/korean/` 첫 화면에 관용구 화면(2026-12-06)과 TOPIK 실전 모의시험(2026-12-11)으로 들어가는 단추가 있고, 두 화면 모두 사이트맵에 올라 있다.
- TOPIK 성적 만료일 무료 확인 `synk.im/study-abroad/topik-expiry/`(2026-12-18 반영, 장 `261214-LIFE-topik-expiry-check`): 가입 없이 성적 발표일 하나만 넣으면 만료일과 다음 접수 때를 보여 준다.
- SYNK LEVEL 학교 홈 맨 위의 「내 4급」(2026-12-16 반영, 장 `261214-LIFE-keep4-home`, `b827249389`): 첫날 홈에서 4급 성적의 2년 주기를 챙기게 한다.

## 가동 자산

- PATH 앱 `synk.im/path/app/`: 유학 준비와 정착 동행이다. [「내 날짜」](../../디자인/PATH_정착동행_20261130/설계.md), 도착 첫 72시간 4대 체크리스트·1클릭 일괄 등록(`/path/app/#arrival72`, 2026-12-09 Wave 4B), [「주간 안부」](../../디자인/PATH_정착동행_20261130/안부_설계.md)가 공개돼 있고, 안부를 받는 Synk Core `synk-classroom`을 12월 2일에 켰다. `synk.im/entertainment/life/#first-72h`와 `/community/`에서도 첫 72시간 입구로 직결된다.
- [서울 하루 여행](../../../experiences/path-travel/README.md): 하고 싶은 것을 고르면 하루를 짜 주는 체험이다.
- 한국 유학 자격 · 첫 해 총비용 60초 확인 `synk.im/study-abroad/check/`: 로그인 없이 희망 과정, 한국어 급수, 준비 금액을 고르면 대학 공개 요강·비자 재정 기준과 월 생활비 4항목(주거·식비·교통·기타)·초기 1회 정착비(지방/수도권 1클릭 참고값 포함)를 합친 총비용을 셈하고, 브라우저 로컬 1080×1350 PNG 결과 카드 저장과 내 유학 조건표 복사로 PATH 앱까지 이어 준다. 한국어 · 영어 · 몽골어(몽골어 원문 대조·맞춤법 검증 완료)로 열리고 `synk.im/study-abroad/` · `synk.im/en/entertainment/life/`(2026-12-10 Wave 4D 보이는 FAQ 3문항·`FAQPage` JSON-LD 라이브)에서도 들어온다(2026-12-05 공개 · 2026-12-10 Wave 4C 생활비+정착비·PNG 카드·JSON-LD 확장, [261204-LIFE-study-cost-check](../판/261204-LIFE-study-cost-check.md)).
- 면접 연습 `synk.im/path/interview/film/rehearsal.html`: 로그인 없이 열린다.
- 유학 앱 [설계 묶음](../../디자인/PATH_유학앱_20261120/README.md)과 서류 점검 엔진, 일자리 · 입학 · 비자 자료를 하루 두 번 공식 원문과 대조하는 [자료 갱신](../../디자인/PATH_유학앱_20261120/자료갱신_설계.md).

## 재는 길

- 한국어 교육: `/korean/idioms/` · 핵심 행동 `idiom_daily_complete`(오늘 세 문제를 끝냄).
- TOPIK 모의시험: `/korean/topik-mock/` · 핵심 행동 `topik_mock_complete`(실전을 끝까지 풀어 결과를 처음 엶).

- `synk.im/study-abroad/check/`(핵심 행동 `path_study_check_copy`, 조건표 복사)가 핵심행동목록에 올라 있어 PATH에서 처음으로 반응을 세는 화면이 됐다(2026-12-05). 몽골어 텔레그램 게시 줄에 이 주소가 걸려 있다([지금걸주소](../지금걸주소.json)).
- 나머지 PATH 체험(`path/app/`, 서울 하루 여행, 면접 연습)은 아직 핵심 행동을 세지 않는다.

## 약점

- **① 내가 되는지 바로 알 수 없다.** 로그인 없이 비자와 입학 자격, 마감일을 알려 주는 진단이 없다. 일부 풀림(2026-12-05, 261204-LIFE-study-cost-check): 한국어 급수와 비자 재정 기준을 견주고 접수가 끝난 과정을 가려 준다. 학력과 성적 같은 입학 심사 조건은 여전히 안내만 한다.
- **② 모두 얼마가 드는지 보이지 않는다.** 풀림(2026-12-10 Wave 4C): `synk.im/study-abroad/check/`에 대학 공개 첫 해 비용에 더해 한·영·몽 3개국어 월 생활비 4항목·초기 1회 정착비·지방/수도권 1클릭 참고값·총비용 계산과 브라우저 로컬 1080×1350 PNG 결과 카드를 라이브 공개했다.
- **③ 도착한 첫 72시간을 이끌지 못한다.** 도착 직후 할 일 목록이 「내 날짜」로 이어지지 않는다. 풀림(2026-12-09 Wave 4B): `synk.im/entertainment/life/#first-72h`와 `/community/`에서 바로 열리는 `/path/app/#arrival72`에 도착 첫 72시간 4대 체크리스트(유심·입국신고서·체류지·은행)와 1클릭 「내 날짜」 일괄 등록(`arrivalAdd72`)을 구현해 라이브 공개했다.

- **④ (어학 준비) 듣고 따라 말하기(풀림 2026-12-06 `261205-ACADEMY-idiom-hear-and-say`), 내 약점 복습이 하루에서 끝남 · 남에게 보일 성취 카드 부재(풀림 2026-12-09 Wave 4B).** `synk.im/korean/idioms/`에 1차 복습 정답 뒤 3일 뒤 다른 꼴 재확인(`recheck`)과 브라우저 로컬 1080×1350 PNG 성취 카드 저장을 반영했다.

## 확장 축과 경계

- 한국 여행 · 체험(장기 확장 축): 외국인의 한국 여행과 체험을 함께 품는다. 여행으로 처음 와 본 사람이 공부와 일로 다시 오는 길이다. 지금 있는 자산은 [서울 하루 여행](../../../experiences/path-travel/README.md) 하나이고, 재방문과 불만 후기를 아직 모으지 않는다.
- T2 보안 경계: 정착 고객의 여권 · 비자 · 체류 서류는 본격 보안 잠금(T2) 전에는 SHIFT 개발 시험이나 오리진 수집 · 판 카드에 넣지 않는다. 화면 시험은 가짜 자료로만 한다.
