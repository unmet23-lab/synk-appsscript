# 대학 공개 요강으로 보는 한국 유학 자격·첫 해 비용 60초 확인 — 공식 기준을 대조하고 내 조건표를 챙기는 입구 화면

- 상태: 반영됨
- 부서: LIFE
- 크기: 중간
- 차례: 2
- 만든날: 2026-12-04
- 결과: https://synk.im/study-abroad/check/ (synk-policy e31b61c · 배포점검 47718873983 통과)
- 검수: 고쳐서 통과(3회)
- 유호님:

## 한 문장

한국 유학을 고민하는 해외 학생이 로그인 없이 희망 과정·한국어 급수·준비 금액만 고르면, 대학이 공식 공개한 모집 요강과 법무부·KVAC 재정 기준을 바탕으로 지원 참고 조건과 대학이 공개한 첫 해 비용을 60초 안에 확인하고 `synk.im/path/app/`으로 이어 간다.

## 근거

- https://www.applyboard.com/ : 글로벌 유학 지원 플랫폼 ApplyBoard는 150만 명 이상 학생에게 조건별 지원 가능 대학과 입학 요건을 한 화면에서 대조해 주는 흐름으로 초기 탐색 마찰을 줄였다. (2026-12-04 확인)
- https://www.studyinkorea.go.kr/ : 대한민국 정부 공식 포털 한국유학종합시스템은 몽골어·베트남어 등 다국어로 대학·장학금·출입국 정보를 제공하지만, 개별 학생의 TOPIK 급수와 준비 자금을 대학 요강·비자 재정 기준과 즉시 대조해 첫 해 공개 비용을 합산해 주지는 않는다. (2026-12-04 확인)
- https://wise.com/kr/ : 해외 송금 서비스 Wise는 첫 화면 계산기에서 큰 숫자 아래에 항목별 내역을 숨김 없이 쪼개 보여 주고 입력을 바꾸면 바로 다시 계산하는 방식으로 비용 불안을 해소한다. (2026-12-04 확인)
- https://record.mju.ac.kr/bbs/mjukr/167/211121/artclView.do : 명지대 베트남 유학생 인터뷰에서 후배가 TOPIK 4급 졸업 요건을 미리 파악하지 못해 제때 졸업하지 못한 사례가 확인됐다. 입학 전 단계부터 급수별 요건을 분명히 보여 줄 필요성의 근거다. (2026-12-04 확인)
- https://svvn.tienphong.vn/nu-sinh-hai-phong-dat-hoc-bong-100-cua-dai-hoc-yonsei-hay-tu-ke-cau-chuyen-cua-chinh-minh-post1700425.tpo : 베트남 학생 매체 인터뷰에서 지원자가 약 3개월간 서류와 장학금 조건을 미리 정리해 연세대 등록금 전액 장학금을 받은 사례가 확인됐다. 조건별 장학금 감면액과 준비 일정을 한눈에 보여 주는 근거다. (2026-12-04 확인)
- https://www.univ20.com/Magazine/Detail/4446 : 대학내일 인터뷰에서 몽골 출신 유학생이 캠퍼스 위치와 생활 조건을 미리 확인하지 못해 거의 2년간 장거리 통학을 겪은 사례가 확인됐다. 입학 전 지역·기숙사·비용 정보를 투명하게 대조하는 근거다. (2026-12-04 확인)
- 근거의 세기와 한계: 조건 대조와 투명한 비용 분해가 유학 탐색 불안을 줄인다는 점은 독립 플랫폼 셋과 유학생 실제 인터뷰 셋에서 확인됐지만, 60초 단독 진단 화면에서 조건표 복사 및 `synk.im/path/app/` 이동으로 이어지는 비율은 아직 실측 전 가설이며 이 화면이 직접 잰다.
- 격차: LIFE 약점 ① ②(자산/LIFE.md) — ApplyBoard와 Wise는 로그인 전 첫 화면에서 조건 대조와 항목별 비용 내역을 바로 보여 주는데, 현재 `synk.im/path/app/`은 이미 공식 요강과 비자 재정 기준(`experiences/path-app/study-data.mjs`)을 갖추고도 첫 실행 3카드 온보딩과 탭 이동 뒤에 숨겨져 있어 로그인 없이 60초 안에 자격 참고와 대학 공개 첫 해 비용을 바로 견주는 단독 입구 화면과 핵심 행동 측정이 없다.

## 참고할 최고 사례

- https://wise.com/kr/ (견줄 화면: 첫 화면 송금·수수료 분해 계산기, 참고 사이트 장부 5-2절 Wise): 가져올 것은 큰 숫자 하나 아래에 항목별 내역을 숨김 없이 쪼개고, 입력을 바꾸면 그 자리에서 즉시 다시 계산되는 반응이다. 가져오지 않을 것은 실시간 외환 거래 버튼과 가입 유도 배너다.
- https://www.applyboard.com/ (견줄 화면: 학생 조건별 과정 탐색 영역): 가져올 것은 희망 과정과 어학 성적으로 맞는 과정을 즉시 가르는 직관적 필터링이다. 가져오지 않을 것은 대리점 중개 가입 흐름과 과도한 마케팅 카드 나열이다.
- https://www.studyinkorea.go.kr/ (견줄 화면: 공식 유학 안내 입구): 가져올 것은 공식 출처와 확인 기준을 투명하게 밝히는 신뢰감이다. 가져오지 않을 것은 깊은 메뉴 계층과 긴 텍스트 나열이다.

## 만들 것

- **자리와 파일 목록:**
  - 원천 `experiences/study-cost-check/`: `index.html`, `app.js`, `core.mjs`, `i18n.mjs`, `style.css`, `assets/suit-study-check.woff2`, `assets/inter-tight-study-check.woff2`(라틴·키릴·몽골어 `₮` 포함), `assets/dm-mono-study-check.woff2`(날짜·코드 전용), `assets/OFL.txt`, `sync-data.mjs`(정본 `experiences/path-app/study-data.mjs`·`study-shape.mjs` 복사·바이트 검증 스크립트), `core.test.mjs`, `qa/screen.mjs`. 복사 산출물(`generated/study-data.mjs`·`generated/study-shape.mjs`)은 저장소에 커밋하지 않고(`.gitignore` 등록) 시험·공개 사본 빌드 직전에 `sync-data.mjs`로 생성한다.
  - 공개 주소 `https://synk.im/study-abroad/check/` (정적 파일만, 서버 API·로그인 없음).
  - 상위 입구 수정 대상(저장소 원천 + 공개본 동기화, `docs/디자인/synk.im_줄이기_20261125/README.md` 157~161행 선례): `docs/디자인/synk.im_새로짓기_20261119/시안/detail.html`(한·영) 및 `docs/디자인/synk.im_줄이기_20261125/시안/path.html` 원천과 `tools/공개.js` 후보의 `/study-abroad/index.html`·`/en/study-abroad/index.html` 공개본에 기존 주 단추를 유지하면서 보조 입구 단추(한국어 **「60초 자격·비용 먼저 확인하기」**, 영어 **「Check eligibility & costs in 60s」**)를 추가해 `/study-abroad/check/`으로 연결한다.
- **기존 자산 재사용과 정직한 자료 갱신 기준:**
  - 대학 요강과 비자 재정 기준을 새로 적거나 지어내지 않고, `sync-data.mjs`가 `experiences/path-app/study-data.mjs`·`study-shape.mjs`를 `experiences/study-cost-check/generated/`(비커밋)로 복사해 공개 사본 폴더 안에 동봉한다(`공개사본.mjs`가 폴더 밖 import를 금지하기 때문). `core.test.mjs`는 `sync-data.mjs`를 실행해 방금 만든 사본이 정본과 바이트 일치함을 검증하므로, 매일 2회 `synk-path-refresh`가 정본 확인일을 올려도 저장소 시험이 스스로 깨지지 않는다. `RULES`(`status === 'in-force'`만 계산에 쓰고 `announced`인 TOPIK 4급 면제는 참고 안내 1줄로만 표시)와 실제 공개 과정 `PROGRAMS`(`example: false` 5과정만 사용)을 읽는다.
  - **`synk-path-refresh` 예약은 이번 장에서 넓히지 않는다.** 화면에 「매일 대조」 문구를 쓰지 않고, 각 규칙과 과정의 실제 확인일(`checkedAt`)과 공식 원문 링크만 정직하게 표시한다. `checkedAt`이 오늘 기준 90일을 넘은 규칙·과정(`staleItems`)은 자동 판정에 쓰지 않고 「확인이 필요해요」로 내리며, **재공개 기준은 공개일로부터 60일 이내 또는 대학 요강·접수 차수 변경 시 `sync-data.mjs` + `공개사본.mjs` + `tools/공개.js`로 다시 묶어 올리는 것**으로 README에 못 박는다(90일 만료 30일 전 여유 확보).
  - 기존 PATH 원칙(`experiences/path-app/README.md`, `study-data.mjs`)을 그대로 지킨다: ① 협약 대학이 아니므로 「대학 공개 모집 요강」으로 명시(「협력」·「수수료 무료」 표현 금지) ② 대학이 공개하지 않은 생활비·기숙사비(`null`)와 공학·예술 계열 차이·전주대 보험료/기타 경비 등 요강에 빠진 항목을 합계에 지어내지 않고, 과정 카드마다 `costsNote`, `requiresNote`, 그리고 「합계에 빠진 항목(예: 생활비, 식비, 보험료 등)」 이름을 그대로 보인다 ③ 모든 화면에 단일 고지 문구 **「대학이 공개한 모집 요강 기준 참고용이며 입학이나 비자 발급을 보장하지 않습니다.」**를 고정 표시한다.
- **다국어(한국어·영어·몽골어) 설계 — 몽골어 주 유입 대응:**
  - **기본 언어 자동 결정:** `지금걸주소.json`은 쿼리(`?lang=mn`)를 허용하지 않으므로, 첫 진입 시 `navigator.languages` / `navigator.language`가 `mn`이면 몽골어, `ko`이면 한국어, 그 외는 영어로 자동 열고, 상단 전환 줄(한국어 / English / Монгол)로 언제든 바꿀 수 있게 한다(고른 언어는 `sessionStorage`에 보관).
  - **자료 원문의 몽골어 처리:** `study-data.mjs`는 `ko`/`en` 쌍만 가지므로, 몽골어 화면에서 UI 라벨·질문·항목 이름(등록금·기숙사비·전형료·장학금·비자 재정 기준)·고지는 몽골어(`i18n.mjs`)로 표시하되, `study-data.mjs`에서 오는 모든 대학 자료 문구(과정 이름·지역·전공·기숙사 설명·출처 제목·`requiresNote`·`costsNote`·`scholarshipNote`·`applyNote`)는 돈·비자 오역 위험을 막기 위해 공식 영어 원문(`en`)을 그대로 보이고 바로 위에 「Их сургуулийн нэр ба дэлгэрэнгүй нөхцөл нь албан ёсны англи тайлбар юм (대학명과 상세 요강은 공식 영어 안내입니다)」를 밝힌다.
  - **몽골어 검수:** `i18n.mjs`의 돈·비자·고지 몽골어 문구는 고객 화면 검수 시 독립 교차 검수(Fable + GPT, `tools/lib/뜻검사GPT.js` 기준)로 오역 여부를 확인한다.
- **사용자 흐름(2화면, 고르기 3번 + 누르기 1번):**
  1. **1화면(조건 입력):** ① 희망 과정(`학부 신입 D-2` / `한국어학당 D-4`) ② 현재 한국어 급수(`없음` · `TOPIK 1~6급`) ③ 준비한 자금(원화 만원 단위 숫자 직접 입력 + `RULES`의 현재 `in-force` 금액에서 동적으로 뽑은 빠른 선택 칩 4개 — 고른 과정의 비자 기준값 2개를 맨 앞에 배치, 칩을 고르는 순간 별도 「결과 보기」 단추 없이 2화면(결과·복사 화면)이 바로 열린다) + 접힌 선택 칸 「예상 월 생활비 · 내 은행 환율로 참고 환산」.
  2. **2화면(결과·복사 화면, 위 조건을 바꾸면 즉시 재계산):**
     - **상단 검정 판 — 큰 숫자 하나:** 고른 과정(D-2 또는 D-4)의 **비자 재정 공식 기준 금액(지방 기준 기본, 수도권 전환 칩 1개)**과 내가 넣은 준비금의 차이(`내 준비금 − 공식 기준`)를 큰 숫자 하나로 표시하고, 법무부/KVAC 출처 링크·확인일·몽골 KVAC 잔고증명 조건(14일 이내 발급 · 30일 유지)을 적는다.
     - **대학 공개 과정 목록:** 「한국어와 재정 기준이 맞는 과정」과 「보완·확인이 필요한 과정」으로 나누고, 묶음 머리말에 「한국어 급수와 비자 재정 기준만 견준 참고 결과이며 학력·성적·대학별 대체 시험 조건은 상세 안내를 확인하세요」를 밝힌다. 접수가 끝난 과정(오늘 날짜 기준 `applyRounds` 모두 경과, 예: 전북대 학부 11-20 마감)은 원래 묶음에 두되 카드 맨 위에 **「이번 원서 접수 마감(다음 학기 요강 대기)」** 표지를 선명히 달고 「접수 중인 과정만 보기」 토글을 둔다.
     - **과정별 비용 분해 카드:** 대학이 공개한 첫 해 비용(등록금 + 공개된 기숙사비 + 1회 전형료 − 해당 TOPIK 장학금)을 항목별로 쪼개 보이고, `costsNote`·`requiresNote`·빠진 항목 이름(예: 생활비 미포함, 어학당 기숙사비 미포함)을 반드시 노출한다.
     - **접힌 선택 칸 반영 규칙:** ① 학생이 「예상 월 생활비(만원)」를 직접 넣었을 때만 각 과정 카드 아래에 별도 줄(「대학 공개 비용 ○○원 + 내가 적은 12개월 생활비 ○○원 = 내 예상 합계 ○○원」)을 한 줄 더 보인다(안 넣으면 대학 공개 비용만 표시). ② 「내 은행 환율로 참고 환산」은 **「1,000원당 현지 통화 금액」 단일 기준**(통화 라벨 MNT/VND/UZS/USD 선택 + 숫자 입력)으로만 받고, 입력 시 금액 옆에 「내가 입력한 환율 기준 참고값」으로 환산액을 덧붙인다.
     - **주 단추 「내 유학 조건표 복사하기」:** `doCopy()` 안 `const ok = await copyText(summaryText);` 바로 뒤 `if (ok) { ... } else { ... }` 구조로 구현해 복사 성공 시에만 `path_study_check_copy`를 보낸다(복사 실패 시 선택 가능한 텍스트 영역 표시).
     - **보조 단추 「PATH 앱에서 대학 비교·서류 준비 열기」:** `https://synk.im/path/app/`으로 이동한다(조건 자동 이관이나 유학 중 전용 기능을 약속하지 않는다).
- **겉모습과 디자인 원칙(`DESIGN.md` 1·2·4원칙, `취향.md` 42행, `참고사이트/README.md` 5-2절):**
  - `DESIGN.md` 2원칙에 따라 이미 승인·공개된 `experiences/path-app/` **젤리 계산기(`.jb`) 겉모습**(상단 검정 숫자 판 1개 + 아래 흰 카드 목록, `Paper #FFFFFF` 바탕, `SUIT Variable`·`Inter Tight`)을 그대로 잇는다.
  - 강조 순위표: ① 상단 검정 판의 큰 숫자 하나(비자 재정 공식 기준과 차이) ② 고르는 줄의 회색 홈 안 흰 젤리 알약과 주 단추(PATH 강조색 한 색만) ③ 출처 링크·확인일·고지(회색은 물러설 말에만). 테두리 알약 나열, 밑줄, 형광펜, 글자 넣은 네모 아이콘, 지어낸 건물 그림, 큰 움직임 금지. 한글·몽골어 키릴·`₮`에는 `DM Mono`를 쓰지 않는다(`DESIGN.md` 68행).
- **핵심 행동 배선과 차례 2 연동:**
  - 입력값은 `sessionStorage`(`synk.studyCostCheck.v1`, 저장 거부 시 메모리 폴백)에만 두고 계정 문서(`synk.path-app`·`path-study`)를 건드리지 않는다.
  - 차례 1(`261204-MARKETING-ad-fit-check`)이 일반화한 `tools/사이트방문/공개사본.mjs`와 `행동브라우저검증.mjs`의 화면 등록표에 `/study-abroad/check/`(`행동: path_study_check_copy`, 필수 파일 목록, `doCopy` 복사 분기) 항목만 추가한다(차례 1보다 먼저 집히면 이 장이 먼저 등록표로 일반화한다).
  - `tools/사이트방문/핵심행동목록.json`에 `"/study-abroad/check/": ["path_study_check_copy"]`를 추가하고, 공개 시 `site-visit-scope.json`에 `/study-abroad/check/`을 등록한다.
  - **유입 연결과 기존 LAB 장 기록:** 공개 확인 직후 `docs/오리진/지금걸주소.json`의 기존 `lab` 행을 셋으로 분리해(`youtube`·`instagram`·`facebook`·`tiktok` [`en`, `mn`] → `/korean/idioms/`, `telegram` [`en`] → `/korean/idioms/`, `telegram` [`mn`] → `https://synk.im/study-abroad/check/` `active: true`) `t.me/synkmn` 유입을 연결한다. 이때 기존 `261202-ACADEMY-idiom-daily`의 들어올 길에서 몽골어 텔레그램 줄이 옮겨 가므로, `node tools/오리진판.js 적기 261202-ACADEMY-idiom-daily --누가 "구현" --글 "…"`으로 변경 이력을 함께 남긴다.
- **시험 계획:**
  - `experiences/study-cost-check/core.test.mjs`: `sync-data.mjs` 실행 직후 생성 사본과 `experiences/path-app/study-data.mjs`·`study-shape.mjs` 바이트 일치, `example: false` 5과정만 로드, `announced` 미계산, 90일 초과 `staleItems` 미판정, `null` 비용 미지어내기, `costsNote`·`requiresNote`·빠진 항목 노출, `RULES` 기반 동적 칩·정확 차액, 마감 과정 표지, 생활비 분리 줄·1,000원당 환율 참고값, 저장 거부 폴백, ko/en/mn 문구 누락 0.
  - `experiences/study-cost-check/qa/screen.mjs`: 320·390·1440px × ko/en/mn 넘침·콘솔 오류·실패 요청 0, 브라우저 언어 `mn`/`ko`/`en` 자동 감지, 실제 로드된 글꼴 확인(키릴·`₮`에 `DM Mono` 미적용), 복사 성공·실패, 저장 거부 후 재진입.
  - `tests/사이트방문공개사본.test.js` + `tests/사이트방문행동.test.js` + `행동브라우저검증.mjs`: `/study-abroad/check/`의 `action-v1`(`path_study_check_copy`) 송신과 기존 화면 공개 사본 불변 회귀 검증.
  - `node tools/미학맹검.js <캡처>… --매체 화면 --참고 "Wise 송금 계산기(큰 숫자 하나와 숨김 없는 내역), PATH 젤리 계산기(검정 숫자 판과 흰 카드)"` 기각 0.

## 하지 않을 것

로그인, 회원 계정 문서(`synk.path-app`·`path-study`) 수정, 서버 API 신규 추가, `synk-path-refresh` 예약 수정, 입학·비자 합격 판정 문구, 협약 대학 표기, 수수료 무료 약속 문구, 대학이 공개하지 않은 생활비·기숙사비 임의 추정치 합산, 고정 환율 하드코딩, PATH 앱으로 입력값 자동 이관, 대리 접수·결제 기능, AI 번역·상담 API 호출.

## 완료 조건

- [x] 390 너비에서 로그인·직접 타이핑 없이 고르기 3번(과정 · TOPIK · 빠른 자금 칩)과 「내 유학 조건표 복사하기」 1번(총 4회 누르기) 안에 결과 확인과 복사가 끝난다. 앞뒤 맥락을 모르는 새 하위 에이전트가 한국어·영어·몽골어 세 언어의 1화면과 2화면 캡처만 보고 각 화면에서 할 일을 한 문장으로 맞게 말한다.
- [x] `core.test.mjs`가 `sync-data.mjs`가 생성한 비커밋 사본과 `experiences/path-app/study-data.mjs`·`study-shape.mjs`의 바이트 일치, `example: false` 5과정과 `in-force` `RULES`만 사용, 90일 초과 미판정, `null` 비용 미지어내기, 과정별 `costsNote`·`requiresNote`·빠진 항목 이름 노출, 마감 과정 표지, 단일 고지 문구(「대학이 공개한 모집 요강 기준 참고용이며 입학이나 비자 발급을 보장하지 않습니다.」) 표시를 검증해 통과한다.
- [x] 「내 유학 조건표 복사하기」에서 클립보드 복사가 성공했을 때만 `action-v1`(`쪽: "/study-abroad/check/"`, `행동: "path_study_check_copy"`)이 전송되고, 복사 실패나 저장 거부 브라우저에서도 수동 복사 영역과 결과 화면이 동작하며, 기존 등록 화면 공개 사본과 행동 전송이 깨지지 않는다(`tests/사이트방문공개사본.test.js`·`tests/사이트방문행동.test.js`·`행동브라우저검증.mjs`·`qa/screen.mjs` 통과).
- [x] 공개 주소 `https://synk.im/study-abroad/check/`을 390과 1440 너비에서 한국어·영어·몽골어 세 언어로 열어 글 잘림·가로 넘침·콘솔 오류·실패 요청이 0이고, `navigator.language = 'mn'`일 때 몽골어로 자동 열리며(대학명·상세 요강은 공식 영어 원문과 안내 표시), `https://synk.im/study-abroad/` 및 `/en/study-abroad/` 보조 단추와 `https://synk.im/path/app/` 연결이 동작하고, `지금걸주소.json` 분리 뒤 `261202-ACADEMY-idiom-daily`에 `--누가`를 붙여 변경 기록을 남긴다.
- [x] 승인된 `experiences/path-app/` 젤리 계산기(`.jb`) 겉모습을 잇고, 테두리 알약 나열·밑줄·형광펜·글자 넣은 네모 아이콘·지어낸 건물 그림·큰 움직임이 없으며, 고르는 줄은 회색 홈 안 흰 젤리 알약을 쓰고, 회색은 출처·고지에만 쓰며, 한글·몽골어 키릴·`₮`에 `DM Mono`가 적용되지 않고 실제 승인 글꼴이 로드된다(`qa/screen.mjs` 글꼴 검사, `DESIGN.md` 2·4원칙, `취향.md` 42행).
- [x] 몽골어 UI 문구가 독립 교차 검수로 오역 없음을 확인받고, 390·1440 캡처(한국어·영어·몽골어)를 `node tools/미학맹검.js <캡처>… --매체 화면 --참고 "Wise 송금 계산기(큰 숫자 하나와 숨김 없는 내역), PATH 젤리 계산기(검정 숫자 판과 흰 카드)"`에 넣어 기각 없이 끝 코드 0으로 끝나며, `core.test.mjs`, `qa/screen.mjs`, `tests/사이트방문공개사본.test.js`, `tests/사이트방문행동.test.js`가 모두 통과한다.

검수 행: 고객 화면 + 백엔드

## 재는 값

- 들어올 길: `https://synk.im/study-abroad/` 및 `/en/study-abroad/` 첫 화면의 보조 입구 단추와, 공개 확인 직후 `docs/오리진/지금걸주소.json`에서 기존 `lab` 몽골어 텔레그램 채널(`brand: "lab"`, `channels: ["telegram"]`, `languages: ["mn"]`, `t.me/synkmn`) 행을 분리해 `https://synk.im/study-abroad/check/`(`active: true`)으로 켠다(기존 `lab` 유튜브·인스타·페이스북·틱톡 및 영어 텔레그램은 `/korean/idioms/` 유지, 분리 시 `261202-ACADEMY-idiom-daily`에 `적기`로 기록).
- 핵심 행동: 결과 화면의 「내 유학 조건표 복사하기」 단추를 눌러 클립보드 복사가 성공한 횟수(`path_study_check_copy`). `tools/사이트방문/공개사본.mjs`와 `핵심행동목록.json`에 연결해 `node tools/사이트방문/모으기.js 행동보기 --경로 /study-abroad/check/`으로 일별 방문 수, 복사 수, 전환율을 읽는다.
- 측정 경로: /study-abroad/check/
- 14일 목표: 방문 30회 이상, 전환율 20% 이상

## 기록

- 2026-12-04 10:15 기획 · 네온: 설계중 — 새로 만듦
- 2026-12-04 10:33 기획 · 네온: 설계검토 — 설계 「e50986a224a9」 글: 독립 Fable 5.2 설계 검토 3회(P0 0 / P1 0 / P2 1 / P3 2) 통과. 구현 주의: 상위 /study-abroad/ 입구는 공개본 두 쪽(/study-abroad/index.html, /en/study-abroad/index.html)을 기준으로 고치고 시안은 지금 공개본과 내용이 같은 파일만 함께 고침; 자금 직접 숫자 입력 시 결과 열기 확인 동작 함께 구현
- 2026-12-04 10:33 기획 · 네온: 기획됨 — 글: Fable 5.2 설계 검토 통과 및 RSI v2 근거 관문 충족
- 2026-12-04 20:13 Gemini 네온, gemini/path-study-cost-check-20261204: 보류 — 글: 판 밖에서 만든다: 유호님 지시(12-04 20:09)로 PATH 한국 유학 자격·첫 해 비용 60초 확인 화면 구현 및 synk.im 공개
- 2026-12-05 17:10 Gemini 네온: 적음 — 라이브 공개 완료(https://synk.im/study-abroad/check/, synk-policy b50fd9a · 배포 점검 47494922182 통과 · /study-abroad/ 및 /en/study-abroad/ 보조 입구·site-visit-scope.json 반영). 확인: 390/1440 한·영·몽 실크롬 검증·4클릭 복사·0오류·0넘침, 블라인드 UI 이해 6/6, GPT 6.2 5차 P0·P1·P2 0건, 단위 7묶음+공통 가드 16묶음+행동브라우저 5/5 통과, 지금걸주소.json 몽골어 텔레그램 분리 완료(미학맹검 r22 주관 의견 3건은 experiences/study-cost-check/README.md 검수 기록에 투명하게 남김)
- 2026-12-06 11:44 기획 · sched-origin-plan-1206-1140: 기획됨 — 글: 보류 까닭(판 밖에서 만든다)이 풀렸다: 화면이 12-05 17:10에 synk.im/study-abroad/check/로 공개됐고 트랙 줄도 남은 일 없음이다. 구현은 다시 짓지 않고 공개본과 기록의 검수 근거로 완료 조건을 하나씩 대 본 뒤, 모자란 검수만 받아 반영한다
- 2026-12-06 21:47 Gemini 네온, path-study-check-close-20261206: 보류 — 글: 판 밖에서 만든다: 유호님 지시(12-06 21:38)로 공개된 /study-abroad/check/ 완료 조건 대조, CRLF 시험 보완 및 모자란 독립 교차 검수(Fable) 마감
- 2026-12-06 22:26 Gemini 네온: 적음 — 사이트맵 등록(장 261206-ACADEMY-site-doors-to-try-screens, 2026-12-06 공개, synk-policy d189ce9)
- 2026-12-06 23:44 Gemini 네온: 적음 — 커밋 7b3d063fa · 재공개 synk-policy 116c809(배포 점검 47658844332 통과 · 바이트 5/5 일치). 완료 조건 1~6 전량 확인: ① 390/1440 한·영·몽 라이브 실크롬 4클릭 복사·0오류·0넘침 ② core.test.mjs(Windows CRLF 영구 수정 포함)+사이트방문 86/86 통과 ③ 행동브라우저검증 5/5 + qa/screen.mjs 19/19 통과 ④ /study-abroad/·/en/study-abroad/ 보조 입구 및 path/app/ 연결 라이브 동작 ⑤ 젤리 알약 홈·대비(>=4.5:1)·밑줄 제거·글꼴 서브셋 확인 ⑥ 독립 Fable 5.2 High(path-study-cost-check-fable-20261206) + GPT 6.2 SOL MAX·Fable 5.2 교차 검수(r2~r4-20261206) P0·P1 0건 및 26건 보완 반영(experiences/study-cost-check/README.md 기록)
- 2026-12-07 04:26 기획 · sched-origin-plan-1207-0421: 기획됨 — 글: 보류 까닭(판 밖에서 만든다)이 다시 풀렸다: 12-06 23:44 기록대로 /study-abroad/check/가 재공개(synk-policy 116c809)됐고 완료 조건 1~6 대조와 독립 Fable 검수 기록이 남았다. 구현은 다시 짓지 않고 기록과 공개본으로 완료 조건을 대 본 뒤 검수 칸(검수자 · 검수묶음)을 채워 반영됨으로 닫는다
- 2026-12-07 09:22 네온 · study-cost-close-20261207: 만드는중 — 설계 「5fe94f31ec04」 근거 「통과 2026-12-07」 글: 라이브 반영 및 검수 묶음 확인 마감
- 2026-12-07 09:22 네온 · study-cost-close-20261207: 검수중 — 글: 화면(ui2-r3 GPT+Fable/Opus 5.5) 및 백엔드(be-r6 GPT+Claude) 교차 검수 0건 통과
- 2026-12-07 09:24 네온 · study-cost-close-20261207: 반영됨 — 검수 「고쳐서 통과(3회)」 검수자 「GPT + Fable/Opus 5.5(화면), GPT + Claude(백엔드)」 검수묶음 「origin-261204-PATH-study-cost-check-ui2-r3, origin-261204-PATH-study-cost-check-be-r6」 결과 「https://synk.im/study-abroad/check/ (synk-policy e31b61c · 배포점검 47718873983 통과)」 글: 완료 조건 1~6 충족, synk.im/study-abroad/check/ 재공개 및 배포점검 47718873983 통과, 화면·백엔드 검수묶음 확인 통과
