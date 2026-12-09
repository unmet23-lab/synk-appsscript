# SYNK Filter 초기 정밀 설계서 (Wave C, v0.7 3자 사전 검토 r1~r3 마감본에 origin 코드 대조 보강)

> **문서 성격:** 3사 사전 설계 검토 1·2·3차(GPT 6.2 아스트라, Claude Fable 5.2, 카본) 총 180건 지적을 전량 반영해 마감한 최종 정밀 설계서다. v0.7에서는 2026-12-09 origin 코드와 마스터 설계(v0.5와 같은 날 올라온 v0.6)에 비춰 어긋나는 곳을 바로잡았는데, 이 보강분은 r3 마감 뒤에 더한 것이라 3자 검토를 아직 거치지 않았다(8절). 코드는 아직 만들지 않았다.
> **판 기록:** v0.1 초안(2026-12-09, 커밋 `2472d6d33`), v0.2 쟁점 4건 확정(2026-12-09), v0.3 마스터 설계 v0.5 정합 및 5.1절 문구 확정(2026-12-09), v0.4 1차 3자 검토(`shift-filter-design-r1-20261209`, 75건) 반영, v0.5 2차 3자 재검토(`shift-filter-design-r2-20261209`, 53건) 반영, v0.6 3차 3자 최종 검토(`shift-filter-design-r3-20261209`: 아스트라 22건, Fable 5.2 19건[P1 1건], 카본 11건 = 총 52건) 전량 반영 및 r3 마감 진단 기록(2026-12-09), v0.7 origin 코드 대조 보강(2026-12-09: 화면이 불러오는 사본, 사실 잠금의 기간 방향, PC 링크 읽기와 다듬기 가림, 섞인 창, PC 넘김 우편 채우기, 다른 판 요청표, 마스터 v0.6의 수명 함수 이름과 200자 누적 셈과 제3자 참 처리표).
> **작성일:** 2026-12-09 | **초안:** Claude Opus 5.5 | **마스터 정합·문구 확정·3자 검토 반영:** Gemini 네온 | **v0.7 origin 코드 대조:** Claude Opus 5.5
> **대상 오리진 판:** [`261209-SHIFT-synk-filter-diet`](../../오리진/판/261209-SHIFT-synk-filter-diet.md) (1단계 독립 웹앱 MVP + 격리 서버 관문 완결 범위, 2단계 솔리오 곁창·오디오·피드/PDF는 마스터 6단계 별도 후속 장으로 분리)
> **상위 문서:** [SYNK 본질](../../오리진/본질.md), [신규 5종 로드맵](README.md), [솔리오 통합 합류 마스터 설계 v0.5](솔리오_통합합류_마스터설계_20261209.md), [개발 준비서](05_SYNK_Filter_설계.md), [모티프 파이프라인](../../오리진/SYNK_모티프_파이프라인.md)
> **맞물리는 계약:** [Wave A 정밀계약 v3.1](WaveA_정밀계약_20261209.md)(Pick, Proof, Think), [Wave B Shield 초기설계 v0.4](WaveB_SYNK_Shield_초기설계_20261209.md). 이 문서는 마스터 설계 v0.5(유호님 확정 8절 및 7절 차이표)를 Filter 쪽에 반영하며, 다른 제품 문서를 임의로 고치지 않고 Filter 쪽 접점만 정한다. 1단계는 독립 웹앱으로 혼자 완결하고, 2단계 솔리오 합류는 마스터 로드맵 6단계(및 일감 개인 칸 분리 뒤 7단계)에 붙인다.
> **2026-12-09 origin 코드 기준:** Think 웹 1단계(`experiences/synk-think/`), Proof 웹 1단계(`experiences/synk-proof/`), Pick 엔진(`desktop/src/solio-pick-engine.cjs`), 9종 가림 규칙의 원천(`desktop/renderer/solio-mentor-model.mjs`)은 들어와 있다. Shield 코드, 마스터 0단계 합류 틀(등록부, 곁창 공장, 게이트웨이, 모티프 포트), `packages/synk-pii-rules/`는 아직 없다. Think 웹에는 넘김 받기가 없어 1단계는 복사로 넘기며(3.4절), Proof 사실 잠금은 `연장`과 `단축` 같은 기간 낱말을 방향으로 읽지 않는다(2.5절). 마스터 설계는 같은 날 v0.6(아스트라와 카본 r4 전)으로 올라갔고, 이 문서는 그중 Filter에 걸리는 세 곳(수명 함수 `wipeStored`, 확인한 글 묶음의 200자 누적 셈, 제3자 참 처리표)만 맞췄다. 나머지 마스터 인용은 v0.5 기준이다.

## 준비서에서 바로잡은 다섯 가지

1. **Filter는 Pick에 쓰지 않는다.** 준비서 2절은 버림 신호가 「모티프와 Solio Pick 취향 엔진에 쌓인다」고 적었지만, Pick 원장은 닫힌 대결 기록만 받는다(Wave A 1.3절). Filter는 Pick 기준표를 읽기만 하고, 버림 학습은 Filter 자기 프로필에 쌓는다.
2. **PDF는 2단계로 옮긴다.** 판 카드의 1단계 완료 조건은 URL, 글, 유튜브 링크다. PDF 읽기는 2단계에 둔다.
3. **버림률은 품질 지표가 아니다.** 메인이 3장 상한이라 입력이 30건을 넘으면 버림률 90%는 저절로 맞는다. 품질은 살리기 비율(놓친 글)과 카드 `유용함` 비율로 잰다(6.3절).
4. **피드백 단추 이름을 하나로 맞춘다.** 준비서 3.2절의 `다음엔 버려줘` 대신 5절의 `다음엔 이런 글 버리기`를 쓴다.
5. **문구 두 곳을 고친다.** 3.3절 묶음 요약의 가운뎃점과 빗금을 쉼표로 바꾸고, 첫 화면 제목은 아직 아무것도 넣지 않은 빈 화면에서 거짓이 되지 않게 때를 바꾼다(5.1절).

---

## 0. 3줄 한계 잣대 (구현 전 고정 기준선)

### 0.1 막을 위협 (반드시 막을 P0, P1)

1. **저작권 경계:** 타사 기사, 유료 뉴스레터, 붙여 넣은 글의 본문 전체를 어디에도 영구 저장하거나 다시 내보내지 않는다. 본문은 특징 추출(`core/extract.mjs`)이 도는 동안 메모리에만 있고, 서버는 본문을 돌려주지도 않으며 특징 꾸러미(글자 위치 없는 구역별 낱말 빈도, 250자 이상 글에 한해 전체의 15% 이내 짧은 사실 발췌 최대 3개 각 60자 이내, `lede` 역시 `min(160자, 원문 15%)` 상한, 통계와 문장 신호)만 돌려준다. 외부 기사(`url`/`youtube`) 및 제3자 복사본(`thirdParty: true` 붙여 넣기 `text`) 가운데 원문 250자 미만 단문·`nosnippet`·유료 장벽(`meta_only`) 항목은 **본문을 추출기에 넣지 않고(본문 낱말·신호 0건, `factSentences: []`, `lede: ""`)** 제목과 출처만 남긴다(오직 사용자가 「내가 직접 쓴 메모」로 명시해 `thirdParty: false`인 `kind: 'text'` 80자 이상 글만 80~249자에서도 개인정보 마스킹·고위험 필터를 통과한 짧은 요약 1~2줄을 허용한다). 유료 장벽은 우회하지 않고(보관 사이트, 캐시, 쿠키 조작 0), 다듬기 때는 URL을 다시 읽지 않고 검증된 특징 꾸러미(카드당 450자·3장 합계 1,350자 이내)만 학습 비사용 유료 API로 보낸다. 브리핑과 카드를 남에게 공유하는 기능은 1, 2단계 모두 두지 않는다.
2. **링크 수집 안전 (SSRF, 사설 IP, 스킴, 주소 속 개인정보):** 받는 주소는 `https:`만 연다(1단계 웹 `http:`는 `https:`로 올려 한 번만 시도하고, 2단계 PC 바깥 읽기 갈래는 `https:`만 허용). `javascript:`, `data:`, `file:`, `blob:`, `ftp:`, `chrome:`, `intent:`, `about:` 같은 스킴, 주소 속 자격 증명, 443 밖 포트(`port_blocked`), 8진, 10진, 16진 IP 표기, 사설, 루프백, 링크로컬(`169.254.169.254` 포함), 통신사 공유 대역(`100.64.0.0/10`), `0.0.0.0/8`, IPv6 ULA(`fc00::/7`), IPv4 내장 IPv6 주소를 모두 막는다. DNS는 직접 해석해 결과 IP가 모두 전역 유니캐스트일 때만 그 IP로 연결하고(소켓 `lookup` 고정, 리바인딩 차단), 리다이렉트(1단계 5홉, 2단계 PC 3홉)는 매 홉 `Location`과 최종 `canonicalUrl`에 `guardUrl` 1~4번 전체(SSRF·포트·URL 개인정보·토큰·1회성 동작 주소·유사 도메인 `caution`)를 요청 전 다시 적용한다. 또한 **차단 사유 코드(9종 전체)를 가리지 않고 `blocked`로 분류된 모든 링크의 비밀값·쿼리·경로는 저장하거나 화면에 노출하지 않고**, 호스트가 있는 주소는 `https://<호스트>/[보안상 가려진 경로]`로, 호스트가 없는 스킴 차단 주소(`javascript:`, `data:`, `file:`, `blob:`, `about:`, `intent:`)는 `<스킴>://[보안상 가려진 주소]`로만 남긴다. 기준 구현은 라디오 제작기의 [`checkUrl`, `isGlobalUnicastIp`, `safeFetch`](../../../tools/라디오제작/lib/자료큐시트.mjs)와 마스터 설계 4-2절 바깥 읽기 갈래 규칙이다.
3. **Hard Cap 3 및 집합 분할 불변식:** 메인 카드는 어떤 입력, 저장값, 살리기, 다시 거르기에서도 3장을 넘지 않는다. 상한은 고정 상수(`MAIN_CAP = 3`)이며 옵션으로 바꿀 수 없고, 화면 그리기도 다시 3장으로 자른다. 입력한 모든 `itemId`는 메인, 버림함 5묶음, 읽지 못한 자료, 열지 않은 링크, 읽는 중(`pending`, 메모리 진행 중에만 존재) 가운데 중복 없이 정확히 한 집합에만 속한다(집합 분할 불변식). 남길 글이 3건이 안 되면 모자란 대로 보이고 점수 낮은 글로 채우지 않는다.
4. **기기 TTS 0줄:** `speechSynthesis`, `SpeechSynthesisUtterance`를 Filter 코드(`experiences/synk-filter/**`, `desktop/src/products/filter.manifest.cjs`, `desktop/src/filter-storage.cjs`)에 한 줄도 두지 않는다. 1단계는 소리 없이 텍스트 대본만 내고, 2단계 오디오는 서버에서 고품질 보이스로 만든 파일만 재생한다. 정적 검사와 실기 QA(재생 함수 감시 호출 0건)로 확인한다.
5. **최소 자료 모양 4원칙 및 웹 저장소 격리:** ① 모든 저장 열쇠는 `compartmentId: 'personal'`을 필수로 달아 칸을 물리 분리한다(Filter는 1단계 웹과 2단계 PC 모두 `personal` 전용으로 고정하며, PC 곁창 다리 호출은 렌더러 인자가 아니라 메인이 `workId` 작업 표에서 `personal`을 강제 결정한다). 웹 1단계 기본 저장은 공용 PC 열람과 같은 탭 타 체험 이동 시의 저장소 접근을 원천 차단하기 위해 **순수 메모리(JavaScript RAM) 전용(`pagehide` 시 즉시 0바이트 소멸, `localStorage` 0바이트 — Think 넘김도 기본 모드에서는 디스크 저장 금지!)**으로 두고, 개인 기기에서 기록 유지를 원하는 사용자만 Web Locks 지원 브라우저에서 명시적 Opt-in(`persistLocal: true`, `localStorage`)을 켤 수 있게 한다(Opt-in 시 `synk.im` 동일 출처 저장소 경계는 T2 전 `https://filter.synk.im/` 독립 하위 도메인 분리 전까지 저장소 내 타 체험 코드의 `localStorage`/`sessionStorage` 키 열거(`Object.keys`, `storage.key`) 및 `synk.filter.` 접근 0건 정적 검사로 관리하고, 화면 고지로 안내한다). ② 외부 AI, 음성, 링크 읽기 호출은 단일 출구 한 곳으로만 나간다(웹 1단계는 `core/egress.mjs`와 서버 관문, 2단계 PC 곁창은 `window.synkFilter.ai.run`과 `web.read`로 넘기며 페이지 직접 네트워크는 0이다). 격리 메타 페처(`POST /filter/meta`)는 **쿠키가 자동 전송되지 않는 별도 무쿠키 호스트(`filter-meta.synk.im` 또는 Cloud Run 전용 오리진, `Cookie` 헤더 거절, CORS `credentials: omit`)**에 배치해 SYNK 로그인 세션을 원천 차단하고 전용 단기 서명 익명 토큰만 사용한다. 민감 원사실(`sensitive_raw`, **목표 입력과 외부 링크 추출 모두 포함**)과 제3자 글(`thirdParty: true`, 「내가 직접 쓴 메모」를 명시하지 않은 모든 붙여 넣은 `text` 기본 참)은 웹·PC 모두 외부 AI·TTS 전송을 차단하고 로컬 문장으로만 정리한다. ③ 목표와 항목 모두에 민감도 꼬리표(`daily_taste`, `work_strength`, `sensitive_raw`, `sensitive_derived`)와 `thirdParty`를 붙이며, 목표와 항목 저장 전 웹·PC 공통으로 신원 번호(R3) 검사를 통과시킨다. ④ 사용자 기록은 `subject_id`(로그인 시 고정 `m-<memberHash>`) 접두 열쇠와 폴더로 묶어 일반 `기록 모두 지우기` 시 Filter 메모리·로컬 저장·소유 넘김 항목·오디오 캐시를 지우되 본문·목표·주소가 없는 서버 원가 장부(열쇠: 로그인 계정 고정 `memberHash`)는 한도 우회 차단을 위해 당월 말까지 유지한다. **회원 탈퇴(계정 삭제) 및 PC 회원 삭제(`wipeStored`) 시에는 계정 탈퇴 훅이 서버 원가 장부의 `memberHash`를 즉시 삭제하고 당일 전체 상한 합계 숫자만 비식별로 남긴다.** 브라우저 콘솔과 서버 로그에는 주소, 제목, 목표, 본문을 평문으로 남기지 않는다(닫힌 사건 코드와 숫자만).
6. **고위험 조언 생성 금지 (로컬·다듬기 공통):** 카드의 로컬 사실 문장 선별, 행동 줄, 다듬은 문장 어디에서나 매수, 매도, 투자, 복용, 처방을 권하는 문장이나 소송 결과 단정이 나오면 해당 문장을 즉시 제외·로컬 안전 문장으로 대체한다. 행동 줄은 닫힌 문장 6종만 쓴다. 준비서 예시 목표인 「개인 투자 리스크 관리」에서도 Filter는 소식을 골라 줄 뿐 판단을 대신하지 않는다.

### 0.2 프리런치(손님 0명, T0와 T1) 제외 이론 경계 (P2 후속 기록)

- 한국어 형태소 분석기 없이 동의어와 문맥을 완전히 알아듣는 일 및 한 문장에 고유 명사가 32개를 초과해 나열된 초장문 공출현 추적. 1단계는 n-gram, 조사 떼기, 닫힌 동의어 사전 300개, 문장당 명사 32개 상한으로 가고, 2단계에 경량 분류와 임베딩을 붙인다.
- 다수 IP를 동원하는 분산 봇 남용 및 순수 메모리 모드 로컬 붙여 넣기 `text`의 새로고침 교차 일일 상한. 메타 서버가 필요한 URL 하루 100건은 서버 발급 당일 서명 토큰과 IP 상한으로 강제하고, 원가 0원인 순수 메모리 모드의 로컬 붙여 넣기 `text` 100항목은 공용 PC 무흔적 보호를 위해 현재 세션(Opt-in 시 1일) UX 과부하 방지 상한으로 둔다. 본격 봇 차단은 T2에 한다.
- `https://synk.im` 동일 출처에서 `persistLocal: true` Opt-in 사용자의 브라우저 수준 `localStorage` 원천 격리. 1단계는 기본 순수 메모리(`localStorage` 0바이트) + 타 체험 저장소 키 열거·접근 0건 정적 검사 + 2단계 PC 곁창 로컬 사본 메모리 칸으로 방어하고, T2 전 `https://filter.synk.im/` 독립 하위 도메인 분리로 브라우저 수준 격리를 완성한다.
- 언론사 신뢰도 등급. 특정 매체를 일괄 우대하거나 차별하지 않고, 사용자 학습 출처 편향만 ±0.10 안에서 허용한다.
- 사이트별 이용 약관과 robots 규칙의 개별 법무 검토. 1단계는 본문 원문 비저장, `nosnippet`·유료 장벽 존중, 사용자가 넣은 주소만 한 건씩 읽는 것으로 갈음하고 T2 직전에 법무를 확인한다.

### 0.3 실패 동작 (Fail-Closed)

- 링크 안전 판정이 1차에서 막음이면 그 주소는 서버든 PC든 한 번도 요청하지 않고 `열지 않은 링크`에 비밀값이 마스킹된 누를 수 없는 글자로만 보인다. 리다이렉트 중간 홉에서 막히면 그 즉시 연결을 끊고 `열지 않은 링크`(`redirect_blocked`)로 분류한다. 판정 실패, 받기 오류, 시간 초과는 그 항목만 `읽지 못한 자료`로 알리고 조용히 버리지 않는다.
- 다듬기 응답이 Fact-Lock(원문에 없는 숫자, 날짜, 고유명사, 주소 또는 타 카드 넌스 혼입), 고위험 지시 금지, 문구 규칙 가운데 하나라도 어기면 그 카드만 로컬 문장으로 되돌린다.
- 1인 일·월 또는 전체 하루 원가 상한에 닿으면 서버 원자 예약이 거절되어 외부 호출을 0으로 하고 로컬 조립으로 끝낸다(`BUDGET_DAILY_LIMIT` / `BUDGET_MONTHLY_LIMIT` / `BUDGET_GLOBAL_LIMIT`).
- 저장값이 손상되었거나 모르는 필드가 있으면 덮어쓰지 않고 읽기 전용으로 연다(`STORAGE_LOCKED`). 메인이 3장을 넘는 저장값은 읽을 때 위 3장만 남기고 나머지를 `over_cap_score`로 내린다.
- PC 곁창에서 회원이나 세대가 바뀌면(`AUTH_CHANGED`) 수명주기 버스가 곁창을 닫고 메모리 칸 저장소와 진행 중 호출, 특징 꾸러미를 비운다(같은 회원의 토큰 갱신과 같은 세대 안의 확인 중 상태에서는 곁창과 쓰던 글을 유지하고, 확인 중인 동안의 호출만 `SIGN_IN_REQUIRED`, 전환 중에 누른 호출은 `ACCOUNT_SWITCHING`으로 거절된다). 직접 작업의 제3자 여부가 「아직 모름」이면 첫 외부 문턱(`ai.run`, `web.read`, `link.open`, 외부 AI를 부르는 `relay.offer`)에서 메인의 네이티브 확인 창 확인을 받기 전까지 외부 호출 0건을 유지한다. 「아니요」로 답한 뒤에도 문턱마다 보내는 글을 확인한 글 묶음과 줄 단위로 대어, 묶음에 없는 줄이 합쳐 200자를 넘으면 다시 묻는다(199자씩 나눠 붙여도 합으로 센다). 한 번 「예」가 되면 창을 비울 때까지 참이다(마스터 [3-2절](솔리오_통합합류_마스터설계_20261209.md#3-2-작업-표와-공통-페이로드) 꼬리표 차례 2번, 섞인 창의 처리는 2.1절).
- 어떤 실패에서도 목표, 학습 가중, 지난 기록을 1바이트도 훼손하지 않고 닫힌 오류 코드와 사람 한국어 안내로 멈춘다.

---

## 1. 제품 정의와 단계 경계

### 1.1 한 문장

하루 20~100건 들어오는 링크, 유튜브, 글 가운데 지금 목표(최대 3개)와 닿지 않거나 중복이거나 광고인 것을 이유와 함께 버림함으로 치우고, 오늘 판단이나 행동을 바꿀 최대 3건만 4줄 카드와 3분 브리핑으로 남긴다. 요약을 늘려 주는 앱이 아니라 읽을 것을 줄여 주는 앱이다.

하지 않을 것: 넣은 자료를 빠짐없이 요약해 늘어놓기, 못 읽은 글이 쌓이는 나중에 읽기 대기열, 언론사 일괄 등급 매기기, 브리핑과 카드 공유, 투자와 의료와 법률 판단 대신하기, 기사 썸네일 재게시.

### 1.2 1단계와 2단계 경계

| 항목 | 1단계 MVP | 2단계 확장 |
|---|---|---|
| 입력 | 수동 드롭존: 링크, 유튜브 주소, 단톡방 글 뭉치 (한 번 50건, 하루 100건) | 자동 피드 최대 15개(RSS, 유튜브 채널, 뉴스레터 전달 주소)와 PDF, 피드 포함 하루 100건 |
| 목표 | Filter 안에서 직접 적는 목표 최대 3개 (모티프와 같은 모양) | 모티프 `focus_goals`가 정본. Filter는 모티프 포트 `readGoals`로 읽기만 하고 쓰지 않음 (쟁점 4 확정, 3.2절) |
| 링크 읽기 | 격리된 서버 메타 페처 (쟁점 1 확정) | PC 곁창은 본체 게이트웨이 바깥 읽기 갈래(`web.read`), 서버를 거치지 않음(Shield 1단계 완료 뒤 개통, 그 전에는 드롭존만) |
| 거름 엔진 | 이 기기의 규칙과 점수 (0원) | 선택 경량 분류와 임베딩 (본체 게이트웨이 `ai.run`) |
| 카드와 대본 | 로컬 조립, 상위 3건 다듬기는 하루 2회까지 (쟁점 3 확정 상한 안) | Pick 문체 기준(`pick.style`) 반영, 다듬기는 본체 게이트웨이 `ai.run` |
| 브리핑 | 3분 텍스트 대본 (소리 없음, 기기 TTS 0줄) | 3분 오디오 (Chirp 3 HD 기본 보이스, 쟁점 2 확정, 배속, 마디 이동, 화면 꺼짐 재생), 지정 시각 준비 |
| 버림함 | 사유별 묶음, `살리기`, 학습 | 같음 |
| 생태계 | Think는 같은 출처 넘김(Think 웹에 받기가 생기기 전에는 정리 문구 복사, 3.4절), 일감은 복사로 대신 | 솔리오 곁창 공장 직결(`synk-companion://filter/`): `relay`로 Think 넘김(6단계), Shield 주소 검사, 커스텀 「작업 흐름」 묶음과 `Ctrl+K`. `Filter → 일감 확인`은 일감 `personal` 칸 분리(마스터 7단계) 뒤 개통 |
| 칸 | `personal`만 | `personal` 전용 (메인 창이 `company` 칸이어도 Filter 곁창은 늘 `personal` 작업 표) |
| 저장 | 순수 메모리 기본 (개인 기기 `localStorage` 선택 Opt-in) | PC 곁창은 메모리 칸(`synk-filter-m-<memberHash>-personal`), 영구 자료는 메인 `userData/Filter/m-<memberHash>/personal/`에만 |

### 1.3 1단계 사용 흐름

1. 처음 열면 목표 칸이 있다. 한 줄 이상 적어야 거르기를 시작한다(예시 3개는 준비서 예시 그대로).
2. 드롭존에 링크, 유튜브 주소, 단톡방에서 복사한 글을 그대로 붙여 넣고 `자료 던져 넣기`를 누른다. 링크 읽기는 뒤에서 돌고 `링크 12건 읽는 중`처럼 진행만 보인다.
3. 다 읽으면 거름이 이 기기에서 바로 끝나고, 실제 숫자가 든 결과 머리줄과 오늘의 카드 0~3장이 뜬다.
4. 카드마다 4줄(왜 남겼나, 사실 둘, 오늘 할 일)과 행동 단추, `유용함`, `다음엔 이런 글 버리기`가 있다.
5. 아래 `걸러 낸 목록 보기`를 펼치면 사유별 묶음이 나오고 줄마다 `살리기`가 있다.
6. `3분 브리핑 보기`로 세 건을 묶은 대본을 읽는다. 2단계부터는 `3분 브리핑 듣기`다.
7. 같은 날 자료를 더 넣으면 오늘 묶음에 합쳐 다시 거른다. 피드백을 받은 카드는 그대로 두고, 새 글은 기존 카드보다 점수가 0.10 넘게 높을 때만 자리를 바꾼다. 카드가 넣을 때마다 흔들리지 않게 하려는 것이다.

---

## 2. 90% 거름 파이프라인 정밀 계약

### 2.0 흐름, 보존 법칙, 닫힌 자료 모양

```text
드롭존 입력
 → intake.mjs          항목 나누기, 주소 정규화, 붙여 넣은 글 개인정보 가림, 하루 상한
 → url-guard.mjs       스킴, 자격 증명, IP 표기, 유사 도메인 1차 판정, Shield 어댑터 자리
 → 링크 읽기           1단계 서버 메타 페처(쟁점 1 확정), 2단계 PC 본체 게이트웨이 바깥 읽기 갈래(메타 태그만)
 → extract.mjs         HTML이나 글에서 특징 꾸러미만 뽑음, 본문은 여기서 버림
 → dedupe.mjs          같은 주소, 같은 소식, 이미 본 소식, 광고와 보도자료, 낚시성과 내용 없는 글
 → relevance-scorer    목표 관문, 행동 영향도, 시급성, 신규성, 학습 가중
 → cap3-selector.mjs   메인 최대 3장, 사유별 버림함, 보존 법칙 검사
 → brief-script.mjs    카드 4줄, 3분 대본, 선택 다듬기 (단일 출구)
 → storage.mjs         이 기기, 칸별, subject_id 접두, 본문 비저장
```

모든 코어 모듈은 DOM 없는 순수 ESM이다. 웹, 서버 함수, PC 곁창이 같은 코드를 쓰고, 시각과 난수는 인자로 받아 시험에서 고정한다.

- **집합 분할 불변식 (보존 법칙):** 입력한 모든 `itemId` 집합은 `{main, 버림함 5묶음, unreadable, blocked, pending}` 가운데 중복 없이 정확히 한 집합에만 속해야 한다(개수 합산만으로 검사하지 않음. `pending`은 20초 조기 거르기·자동 재시도 진행 중 메모리 전용 상태이며 저장 시 미완료 `pending`은 `unreadable(fetch_timeout)`으로 마감한다). 끝에서 빠진 `itemId`가 발견되면 원래 차단·읽기 실패·진행 중이던 항목은 각각 `blocked`/`unreadable`/`pending`으로, 일반 항목만 `over_cap`(`recovered`)으로 복구하고 오류 코드를 남긴다.
- **하루 묶음:** `dayKey`는 화면 묶음 기준 `Asia/Seoul (UTC+9)` 시각에서 4시간을 뺀 날짜(새벽 04:00 경계)로 서버 원가 장부와 통일한다.

**항목 `FilterItem` (닫힌 모양)**

| 필드 | 형식과 상한 | 저장 |
|---|---|---|
| `itemId` | `it_` + 16진수 12자리 난수 | 저장 |
| `dayKey` | `YYYY-MM-DD` | 저장 |
| `kind` | `url`, `youtube`, `text` (2단계 `pdf`, `feed`) | 저장 |
| `url` | 정규화 주소, 2,048자 (단, **사유 코드 9종 전체의 `blocked` 항목은 모두** 비밀값·쿼리·경로를 제거해 호스트가 있으면 `https://<호스트>/[보안상 가려진 경로]`, 호스트가 없는 스킴 차단이면 `<스킴>://[보안상 가려진 주소]`만 저장) | 이 기기에만 저장 |
| `canonicalUrl` | 같은 사이트 canonical 주소(있을 때, `blocked`면 `null`) | 이 기기에만 저장 |
| `sourceKey` | 출처 식별 키(일반 매체는 등록 도메인 eTLD+1, 네이버·다음 포털 기사는 경로 내 언론사 ID 또는 호스트명, `youtube`는 정규화 채널명 `ytch:<author_name>`, 주소 없는 `text`는 `null`로 출처 2장 상한·편향 제외) | 저장 |
| `siteName`, `title` | 40자, 160자 (URL·유튜브 oEmbed `author_name`·붙여 넣은 글 모두 개인정보 9종을 `[연락처 1]` 등 사람 표기로 치환) | 저장 |
| `publishedAt` | ISO 또는 `null` | 저장 |
| `lede` | `min(160자, 원문 글자수의 15%)` 상한(`og:description`이나 첫 문단, 개인정보 9종 마스킹 완료. 외부 기사 250자 미만·`thirdParty: true` 250자 미만 `text`·`nosnippet`·`meta_only`는 빈 문자열 `""`) | **메모리 전용** |
| `features` | `{ terms: 상위 120개 { term, zones: ('title'\|'lede'\|'body')[], count }, factSentences: 250자 이상 15% 이내 또는 thirdParty:false 사용자 text 80자 이상 최대 3개 각 60자 이내, ledeSimHash: 64비트 \| null, signals, stats }` | **메모리 전용** (`scoreTerms`·`ledeSimHash`·`stats`로 7일 저장 동등 보존) |
| `pastedText` | 20,000자 | **메모리 전용**, 특징 추출 뒤 바로 버림 |
| `urlVerdict` | `safe`, `caution`, `block`, `unknown` | 저장 |
| `fetchState` | `ok`, `meta_only`, `unreadable`, `blocked`, `not_needed`, `pending`(메모리 진행 전용) | 저장 (`pending` 제외) |
| `sensitivity` | `daily_taste`, `work_strength`, `sensitive_derived`, `sensitive_raw`와 `thirdParty` 참거짓 (초기값: 공개 `url`/`youtube`는 `daily_taste`·`thirdParty: false`[신원 번호 검출 시 `sensitive_raw` 승격], `text`는 「내가 직접 쓴 메모」 미선택 시 기본 `thirdParty: true`) | 저장 |

`stats`는 `{ chars, uniq3Ratio, fillerPer1k, hasByline, hasDate, citations, isAccessibleForFree, nosnippet, promoFlags: { inTitle, inLead, inTail } }`이고, `signals`는 `{ sentenceActionTerms: [{ kind: 'opportunity' | 'risk' | 'evidence', coTerms: 같은 문장 고유 명사 최대 32개 }], dateHit: { iso, daysDiff, kind } | null, has3Entities: boolean }`이다. `features.terms`는 정확한 글자 위치(`firstPos`)를 담지 않고 오직 다중 구역 배열 `zones`와 빈도 `count`만 담아 2·3-gram 역복원을 막는다. 서버나 추출기가 사용자 목표를 알지 못한 채 본문을 폐기해도, `signals`를 통해 클라이언트가 목표 낱말과 행동 낱말의 동일 문장 공출현·마감 날짜 시급성·근거 보너스를 100% 정확히 채점한다.

**판정 `Decision`:** `{ itemId, decision, reasonCode, ruleIds, clusterRef, score: { S, G, G_base, A, U, N }, goalId, kind, userAction, pinnedByUser, wasMainToday, explain: { goalTerms: 최대 3, actionTerms: 최대 2, topTerms: 최대 5, dateHit }, scoreTerms: 상위 120낱말 { term, zones } + signals + stats 요약 + ledeSimHash, cardPreview: { kind, facts: 0~2줄 각 60자 이내(개인정보 마스킹·고위험 필터 통과) } }`. 세션 메모리와 7일 저장 모두 똑같은 상위 120낱말 다중 구역 `{ term, zones }`·`signals`·`stats`·`ledeSimHash`(64비트)·`cardPreview`를 쓰며 **`dedupe` 탈락 항목(`duplicate`, `promo_lowq`)에도 동일하게 생성·저장**해(원문 문장 0바이트!), 새로고침이나 PC 곁창 재시작 뒤 목표를 바꾸거나 새 자료를 합쳐 재거르기·버림함 3/4묶음 살리기·피드백을 해도 0오차로 100% 일관되게 동작한다. `decision`과 `reasonCode`는 아래 닫힌 목록만 쓴다.

| decision (화면 묶음) | reasonCode |
|---|---|
| `main` (오늘의 카드) | `kept`, `rescued` |
| `over_cap` (아깝게 밀린 글) | `over_cap_score`, `over_cap_source`, `over_cap_diversity`, `swapped_out`, `swapped_by_rescue`, `recovered` |
| `off_goal` (지금 목표와 관계가 적은 글) | `off_goal`, `excluded_term`, `low_score` |
| `duplicate` (중복이거나 이미 본 글) | `dup_url`, `dup_title`, `seen_before` |
| `promo_lowq` (광고와 낚시성 글) | `promo_wire`, `promo_disclosure`, `promo_affiliate`, `lowq_clickbait`, `lowq_thin` |
| `user_discard` (직접 치운 글) | `user_discard` |
| `unreadable` (읽지 못한 자료, 버림 아님) | `fetch_failed`, `fetch_timeout`, `rate_limited`, `empty_text`, `too_large`, `egress_blocked`(2단계 PC에서 창의 제3자 표시나 등급 때문에 게이트웨이가 읽기를 막음, 2.1절) |
| `blocked` (열지 않은 링크, 버림 아님) | `scheme_blocked`, `port_blocked`, `private_network`, `credentials_in_url`, `nonstandard_ip`, `url_pii_or_token`, `one_shot_action_url`, `redirect_blocked`, `phishing_listed` |

**목표 `Goal`:** `{ goalId: g1~g3, text: 2~40자, keywords: 8개까지 각 20자, exclude: 8개까지, sensitivity: 'daily_taste' | 'work_strength' | 'sensitive_derived' | 'sensitive_raw', thirdParty: boolean, goalVersion: SHA-256 앞 12자, updatedAt }`. 목표 글과 열쇠말은 사용자가 직접 적은 선언이라 학습이 지우거나 바꾸지 못한다. 1단계 웹 목표 입력·수정 경로에서도 `packages/synk-pii-rules/index.mjs`를 실행해 기본값은 `daily_taste`·`thirdParty: false`로 두되, 신원 번호가 검출되면 평문 저장을 차단(`VALUE` 또는 마스킹)하고 `sensitivity: 'sensitive_raw'`로 자동 승격하며 민감·제3자 표시 체크박스를 함께 제공한다. `goalVersion`은 정규화된 `(text, sorted(keywords), sorted(exclude))`의 내용 해시(SHA-256 앞 12자)여서 고쳤던 목표를 원래대로 되돌리면 옛 판본 사건이 결정적으로 다시 살아난다.

**카드 `Card`:** `{ cardId, itemId, goalId, kind: 'opportunity' | 'risk' | 'evidence' | 'none', title, why: 90자, facts: 0~2줄(각 60자 이내, 외부 단문·유튜브·nosnippet·thirdParty 단문은 0줄 허용), sourceUrl, siteName, action: { code: 'think' | 'todo' | 'open', line: 40자 }, composedBy: 'local' | 'refined', factLock: 'ok' | 'reverted' }`. 카드는 우리가 조립한 4줄 요약(짧은 핵심 사실 발췌 포함)이라 7일 저장한다.

### 2.1 `intake.mjs`, `url-guard.mjs`, `extract.mjs` (입력 정규화와 링크 안전 전처리)

**나누기 규칙**

- 붙여 넣은 덩이에서 주소마다 항목 하나를 만든다. 카카오톡 공유처럼 주소 바로 윗줄(120자 이하)은 그 주소의 `titleHint`로 두었다가, 링크를 못 읽었을 때 제목 대신 쓴다.
- 주소가 없는 글 덩이는 80자 이상일 때만 `text` 항목이 되고, 짧은 잡담 줄은 항목으로 세지 않는다.
- **저장 전 비식별 가림과 `thirdParty` 보수적 판정 (웹·PC 공통):** 공용 ESM 모듈 `packages/synk-pii-rules/index.mjs`(`desktop/renderer/solio-mentor-model.mjs` 9종 규칙을 순수 ESM 정본으로 공유하며 동등성 단위 시험으로 100% 일치 보장)를 사용해 목표(`Goal`)와 붙여 넣은 글(`text`), `titleHint`는 물론 **링크에서 읽은 `title`·`siteName`·`lede`·`factSentences`까지 모두** 저장 전 사람이 읽는 고정 표기(규칙 원천이 지금 쓰는 꼴인 `[연락처 1]`, `[이메일 1]`, `[사람 1]`, `[고객사 A]` 등)로 치환하고, 신원 번호(주민번호·외국인등록번호)가 나오면 `sensitivity: 'sensitive_raw'`로 올린다. 붙여 넣은 `text` 항목은 개인정보 패턴이 없는 단톡방·뉴스레터 복사본도 보호하기 위해 **사용자가 「내가 직접 쓴 메모」를 명시 선택하지 않으면 기본 `thirdParty: true`**로 설정한다(공개 `url`/`youtube` 항목의 초기값은 `daily_taste`, `thirdParty: false`이며 신원 번호 검출 시 `sensitive_raw`로 승격). `sensitive_raw` 또는 `thirdParty: true` 항목·목표는 웹·PC 어디서든 외부 AI 다듬기·외부 TTS로 절대 나가지 않고 로컬 문장으로만 정리한다.
- **공용 규칙을 불러오는 길 (2026-12-09 origin 대조):** `packages/`에는 지금 `atlas`, `genie`, `motif`만 있고, 9종 규칙의 원천은 `desktop/renderer/solio-mentor-model.mjs`의 `anonymize`다(본체 `solio-mentor-anonymizer.cjs`가 그대로 다시 내보낸다). 그런데 웹 Proof와 Think 페이지는 자기 폴더 밖 모듈을 불러오지 않고, PC 곁창은 명세의 `entry.dir`(`experiences/synk-filter`)만 앱에 묶으며 자기 입구 밖 요청을 모두 취소한다(마스터 [5-7절](솔리오_통합합류_마스터설계_20261209.md#5-7-곁창-공장)). 그래서 화면은 패키지를 직접 불러오지 않고 `experiences/synk-filter/vendor/synk-pii-rules.mjs`에 바이트 그대로 둔 사본을 불러오며, 서버 함수만 패키지를 직접 쓴다. 시험이 사본과 패키지의 바이트가 같은지, 같은 시험 글을 패키지와 멘토 모델 `anonymize`에 넣었을 때 가린 결과가 같은지 대조하므로 한쪽만 고치면 시험이 깨진다. 멘토 모델이 패키지를 다시 내보내도록 바꾸는 일은 솔리오 쪽에 요청한다(4.2절).
- 한 번에 50항목, 하루 100항목(메타 서버가 필요한 URL 100건은 서버 당일 토큰·IP 카운터로 강제하며, 원가 0원인 순수 메모리 모드의 로컬 붙여 넣기 `text` 100항목은 공용 PC 무흔적 보호를 위해 현재 세션·Opt-in 시 1일 UX 상한으로 집행), 글 덩이 20,000자, 주소 2,048자를 넘으면 넘친 만큼 받지 않고 `TOO_MANY_ITEMS` 또는 `DAILY_LIMIT` 안내를 띄운다.

**주소 정규화:** 스킴과 호스트 소문자, 기본 포트와 조각(`#`) 제거, 추적 인자 제거(닫힌 목록 `utm_*`, `fbclid`, `gclid`, `igshid`, `si`, `mc_cid`, `mc_eid`, `ref_src`, `spm`). 읽기용 `fetchUrl`과 중복 판정용 `dedupeKey`를 따로 둔다. `dedupeKey`는 위 정규화에 `www.`, `m.` 떼기, AMP 꼴 정리를 더하고, 유튜브는 `yt:<영상 ID>`(`youtu.be`, `watch?v=`, `/shorts/` 모두 같은 열쇠)로 만든다.

**`guardUrl(raw) → { ok, url, displayUrl, verdict, reasonCode }` (순수, 동기 1차 판정)**

1. 스킴: `https:`만 통과(1단계 웹 `http:`는 `https:`로 올려 한 번만 시도, 2단계 PC 바깥 읽기 갈래는 `https:`만 허용), 그 밖 스킴은 `block`(`scheme_blocked`).
2. 주소 속 자격 증명 `block`(`credentials_in_url`), 443 밖 포트 `block`(`port_blocked`), 8진, 10진, 16진 IP 표기 `block`(`nonstandard_ip`), 전역 유니캐스트가 아닌 IP 리터럴(루프백, 사설망, 링크로컬, 통신사 공유 대역 `100.64.0.0/10`, `0.0.0.0/8`, IPv6 `fc00::/7`, IPv4 내장 IPv6) `block`(`private_network`).
3. 추적 꼬리 제거 뒤 퍼센트 부호를 푼 URL 검사(경로·쿼리 이름·쿼리 값 모두 검사, 오탐 방지 정밀화):
   - **개인정보:** 명확한 구분자·형식이 있는 이메일(`@`), 하이픈 포함 주민번호(`\d{6}-[1-8]\d{6}`), 하이픈 포함 휴대폰(`01[016789]-\d{3,4}-\d{4}`), 하이픈 포함 사업자번호(`\d{3}-\d{2}-\d{5}` + 가중치), 개인정보 쿼리 키(`email`, `phone`, `tel`, `rrn`, `account`) 동반 값은 `block`(`url_pii_or_token`). 단순 기사 숫자 번호(`/article/001/0015012345`)는 오탐하지 않는다.
   - **토큰 쿼리 및 비공개 공유 경로 토큰:** 쿼리 이름 낱말(`token`, `key`, `secret`, `sig`, `auth`, `session`, `pass`, `otp`, `apikey`, `rlkey`, 또는 `state`/`oauth`/`callback`과 동반된 `code` 및 24자 이상 고엔트로피 `code`), 허용 목록(유튜브 `v`, `list`, `index`, `t`, `pp` 및 일반 기사 ID 숫자) 밖의 20자 넘는 고엔트로피(Shannon ≥ 3.8) 쿼리 값, 비공개 문서·공유 경로 토큰(`/d/<28자+>/`, `/s/<20자+>/`, `/share/<20자+>/`, `/reset/<토큰>`, 단 공개 `/commit/`·`/tree/`·`/blob/` 40자 hex 제외)은 `block`(`url_pii_or_token`). 증권 종목 쿼리(`finance.naver.com/item/main.naver?code=005930`)와 정상 유튜브 공유 주소는 통과한다.
   - **한 번 쓰는 동작 주소 (끝 동작 세그먼트 최우선 차단 + 복합 기사 슬러그 예외):** ① 하이픈/언더스코어 분리 전 원형 세그먼트·쿼리 이름의 `magic-link`, `magic_link`, `magiclogin`, ② **상위 경로(`/news/`, `/article/` 등) 여부와 무관하게 마지막 경로 세그먼트 단독 일치**(`/unsubscribe`, `/confirm`, `/verify`, `/login`, `/reset`) 및 직전 세그먼트 동작 경로(`/unsubscribe/<id>`, `/reset/<id>`), ③ **쿼리 이름/값 일치**(`action=unsubscribe`, `mode=confirm`, `op=verify`, `cmd=reset`)는 모두 무조건 `block`(`one_shot_action_url`)한다. 예외는 오직 **마지막 세그먼트 자체가 하이픈 낱말 3개 이상인 복합 기사 슬러그**(예: `/google-login-passkey-rollout`, `/how-to-reset-your-router`, `/youtube-verify-ai-labels`, `/apple-magic-keyboard`)일 때만 허용한다.
   - **모든 `blocked` 사유 코드(1~3번 및 리다이렉트 차단 9종 전체) 일괄 마스킹:** 차단 사유와 무관하게 `blocked`로 판정된 모든 항목의 `displayUrl`과 저장 `url`은 비밀값·쿼리·경로를 제거해, 호스트가 있는 주소는 `https://<호스트>/[보안상 가려진 경로]`로, 호스트가 없는 스킴 차단 주소(`javascript:`, `data:`, `file:`, `blob:`, `about:`, `intent:`)는 `<스킴>://[보안상 가려진 주소]`로만 돌려준다.
4. 유사 도메인 1차 규칙은 `caution`: 퓨니코드(`xn--`)나 여러 문자 체계가 섞인 이름, 닫힌 기관 목록(은행, 카드, 택배, 공공, 포털 30곳)과 편집 거리 1~2이거나 `0`과 `o`, `1`과 `l` 바꿔치기, 닫힌 단축 주소 목록(약 20개), `.zip`과 `.mov` 최상위 도메인.
5. 비동기 Shield 합류(`resolveShieldAndFetch`, 3.6절): `guardUrl` 통과 뒤 2단계 PC에서만 Shield 판정(`mergeVerdict(local, shield)`, 무거운 순 `block > caution > unknown > safe`)과 리다이렉트 추적을 수행한다. 1단계 웹에는 `phishing_listed` 외부 목록이 없으므로 1단계에서 `phishing_listed`는 발생하지 않고 2단계 Shield 연동 시 활성화한다.
6. 서버 페처와 2단계 PC 게이트웨이 바깥 읽기 갈래도 `guardUrl` 1~4번 전체 규칙(`caution` 유사 도메인 포함)을 매 홉과 최종 `finalUrl`·`canonicalUrl`에 다시 돌린다. 화면 쪽 판정을 믿지 않는다.

**링크 읽기 계약** (1단계는 격리 서버 함수 `POST /filter/meta`로 확정, 쟁점 1. 2단계 PC 곁창은 본체 게이트웨이 바깥 읽기 갈래 `web.read`로 통일)

- **요청 및 무쿠키 호스트 자격 격리:** 1단계 웹은 동일 포털 묶음의 호스트 충돌과 20초 조기 거르기를 함께 해결하기 위해 **같은 호스트끼리 라운드 로빈 분산한 5건 소배치(최대 동시 배치 2개, 권장 `application/x-ndjson` 건별 스트리밍)**로 요청한다. **격리 메타 페처는 쿠키가 절대 자동 첨부되지 않는 별도 무쿠키 호스트(`https://filter-meta.synk.im` 또는 Cloud Run 전용 오리진, `Cookie` 헤더 수신 시 400 거절, CORS `credentials: omit`, `Authorization: Bearer <metaToken>` 전용)**에 배치해 SYNK 로그인 세션 전송을 브라우저 수준에서 원천 차단한다(로그인 세션은 오직 URL을 읽지 않는 다듬기 관문 `POST /filter/refine`에만 전송한다). `POST /filter/meta-token`은 당일 `dayKey`(새벽 04:00) 만료 **24시간 수명 서명 익명 토큰**을 발급하며(IP당 분당 10회 발급 상한, 429 초과 시 브라우저는 기존 유효 토큰을 재사용하거나 안내 표시), 2단계 PC는 `window.synkFilter.web.read({ workId, url })`로 단건씩 게이트웨이 바깥 읽기 갈래에 넘긴다.
- **2단계 PC의 읽기 결과:** `web.read`는 마스터 [4-2절](솔리오_통합합류_마스터설계_20261209.md#4-2-ai-출구-게이트웨이)대로 메타 태그만 돌려주고 본문은 남기지 않는다. 그래서 PC의 특징 꾸러미는 곁창 페이지가 제목과 설명 글만 `extractFeatures`에 넣어 만든 작은 꾸러미다. 설명 글은 대개 250자 아래라 사실 발췌가 0줄이고, 본문 낱말이 없는 만큼 채점도 웹보다 거칠다. 본체가 본문으로 특징 꾸러미를 만들어 주고 본문은 바로 버리는 선택지는 합류 틀 담당에게 요청한다(4.2절). 게이트웨이가 주소 규칙으로 읽기를 거절하면 그 항목은 `blocked`의 같은 사유로, 가림 엔진 멈춤과 혼잡(`EGRESS_GUARD_DOWN`, `EGRESS_BUSY`)과 시간 초과는 `unreadable`의 `fetch_failed`와 `fetch_timeout`으로 둔다. 창의 제3자 표시나 등급 때문에 막히면(`EGRESS_BLOCKED`) 안전하지 않은 주소가 아니므로 `blocked`에 넣지 않고 `unreadable`의 `egress_blocked`로 둔다.
- **다른 사람 글이 섞인 창 (2단계 PC):** 곁창의 외부 호출은 그 창이 든 모든 작업 표를 넣은 확정값으로 판정한다(마스터 [3-2절](솔리오_통합합류_마스터설계_20261209.md#3-2-작업-표와-공통-페이로드) 요청 판정 차례 1번). 그래서 단톡방 글을 그대로 붙여 넣고 메인의 확인 창(「이 글에 고객 같은 다른 사람의 글이 들어 있나요?」)에 「예」로 답한 창은 창을 비울 때까지 링크 읽기와 원문 열기가 마스터 [4-2절](솔리오_통합합류_마스터설계_20261209.md#4-2-ai-출구-게이트웨이) 제3자 참 처리표대로 막히고(확인 기록이 있어도 같다), 다듬기와 낭독도 0.1절 5번대로 하지 않는다. 그 창에서 Filter는 카드와 대본을 로컬 문장으로 내고, 원문 주소는 글로만 보이며, `MIXED_WINDOW` 안내 한 줄을 띄운다. 이를 피할 길로, 붙여 넣은 덩이에 주소 밖의 글이 80자 넘게 있으면 첫 외부 호출 전에 「링크만 넣기」와 「모두 넣기」를 고르게 한다(문구는 5.1절 네온 확정 대기). 링크만 넣으면 둘레 글과 제목 힌트를 페이지 RAM에서 바로 버리고 주소만 남기므로, 사람이 확인 창에 「아니요」로 답할 수 있다. 1단계 웹은 서버에 주소만 보내므로 이 고르기를 두지 않는다. 주소 문자열만 나가는 읽기와 열기를 창 전체 제3자 표시와 따로 판정해 달라는 요청은 4.2절에 있다.
- 안전 받기는 라디오 `safeFetch` 및 마스터 4-2절 바깥 읽기 갈래와 같게 한다: 최초 주소와 매 리다이렉트 `Location` 홉(1단계 5홉, 2단계 PC 3홉) 및 추출된 `canonicalUrl`에 `checkUrl`과 `guardUrl` 1~4번 전체(SSRF·포트·URL PII/토큰·1회성 동작 주소·유사 도메인 `caution`)를 **요청 전** 다시 실행하고, 중간 홉에서 차단되면 즉시 중단해 `blocked`(`redirect_blocked`, `finalUrl: null`, 마스킹된 `displayUrl`)를 반환하며, `caution`이 한 홉이라도 걸리면 `mergeVerdict`로 `urlVerdict: 'caution'`을 올려 반환한다. DNS를 직접 해석해 모든 IP가 전역 유니캐스트일 때만 커스텀 소켓 `lookup` 고정으로 검증한 IP에 직접 연결(SNI와 `Host`만 원래 이름, 2차 DNS 질의 0회), `https`에서 `http`로 내려가면 차단, HTML 상한 1단계 서버 2MB(2단계 PC 바깥 읽기 갈래 앞 512KB), 주소당 전체 8초와 유휴 4초, 쿠키와 저장소가 없는 별도 메모리 세션, GET만, 허용 형식 `text/html`, `application/xhtml+xml`, oEmbed의 `application/json`.
- **남용 상한, 호스트 대기열 및 단일 인스턴스 카운터(초기값):** 요청당 동시 6개(호스트당 요청 내 동시 2개, 서버 전체 동일 호스트 동시 4개·초당 2회 — **단, 동일 호스트 초과분은 즉시 거절하지 않고 최대 6초 토큰 버킷 대기열로 페이싱해 동일 포털 링크 20건 묶음이 정상 통과하게 하고, 6초 초과 대기분만 `FETCH_RATE_LIMIT_MINUTE` 반환**), 당일 서명 토큰당 분당 60개·하루 100개, IP당 분당 120개·하루 400개, 토큰 발급 IP당 분당 10회, 전체 하루 20,000개. 1단계(T0~T1)는 **`max-instances=1` 단일 인스턴스(사설망 VPC 연결 없음)** 프로세스 메모리 카운터로 서비스 전체 상한을 100% 정확히 집행하고, 추후 다중 인스턴스 확장 시에는 VPC가 필요 없는 퍼블릭 TLS KV(Upstash HTTPS REST)로 전환한다. 호스트 카운터 열쇠도 평문 호스트명 대신 **부팅 시 휘발 키 기반 `HMAC-SHA256(host)`**만 사용해 주소 0바이트 저장을 지킨다. `FETCH_RATE_LIMIT_MINUTE`(분당 초과, `Retry-After` 초 반환)는 **일일 카운터를 차감하지 않으며**, 클라이언트가 `pending` 상태를 유지한 채 세대 `(subjectId, wipeEpoch, dayKey)` 대조 아래 **최대 2회(15초→30초 백오프)** 자동 재시도한 뒤에도 실패하면 `unreadable`(`rate_limited`)로 종결한다. 일일 상한 초과는 `FETCH_RATE_LIMIT_DAILY`로 즉시 `unreadable`(`rate_limited`) 종결한다.
- **기다림 상한 및 전 배치 세대 펜스:** 소배치 요청을 시작할 때의 `(subjectId, wipeEpoch, dayKey)`를 잡아 두고, **20초 이전 정상 첫 결과와 20초 이후 늦은 응답 및 자동 재시도 응답 모두** 도착 시점의 `(subjectId, wipeEpoch, dayKey)`가 현재와 **100% 일치할 때만** 반영한다(그사이 기록을 지웠거나 로그아웃·계정 전환·같은 계정 재로그인으로 `wipeEpoch`가 올랐으면 즉시 폐기!). 20초가 지나도 남은 링크가 있으면 미도착 링크는 `pending`으로 표시하고 도착한 글만으로 먼저 거른 뒤, 뒤늦게 도착한 글은 같은 날 다시 거르기(교체 문턱 0.10, 직접 치운 글 부활 금지)로 합친다.
- 뽑는 것: `og:title`, `og:site_name`, `og:description`, `article:published_time`, 같은 사이트 안의 `<link rel="canonical">`, JSON-LD `NewsArticle`의 `headline`, `datePublished`, `isAccessibleForFree`. 본문은 `article`과 `main`의 문단만 `extract.mjs`에 넘기고, 넘긴 뒤 즉시 버린다.
- 존중 및 본문 미추출 원칙: `isAccessibleForFree: false`나 유료 장벽이면 `meta_only`(우회 시도 0), `<meta name="robots" content="nosnippet">`이나 `X-Robots-Tag: nosnippet`이면 제목만, 원문 250자 미만 외부 단문도 본문을 폐기한다. **이 세 가지(`meta_only`, `nosnippet`, 250자 미만 외부 단문)는 본문을 추출기에 넘기지 않고 오직 `title`과 `siteName`에서만 `terms`/`signals`를 뽑아(`factSentences: []`, `lede: ""`, 본문 기반 낱말·신호 0건!) 비공개·단문 본문 내용을 응답으로 1비트도 구별할 수 없게 차단한다.**
- 유튜브는 `https://www.youtube.com/oembed` 한 경로만 허용해 `title`과 `author_name`(`siteName` 및 `sourceKey: ytch:<author_name>` 매핑)만 받는다(`factSentences: []`, `lede: ""`, 본문 낱말 0건). 자막 수집과 페이지 긁기는 하지 않는다.
- 응답 `{ results: [{ url, displayUrl, fetchState, urlVerdict, reasonCode, sensitivity, finalUrl, canonicalUrl, siteName, title, publishedAt, lede, features, errorCode, retryAfterSec? }] }`, 머리 `Cache-Control: no-store`. `blocked` 응답은 `finalUrl: null`, `canonicalUrl: null`, 마스킹된 `displayUrl`만 반환하고 `errorCode`↔`reasonCode` 1:1 닫힌 매핑을 따른다(`URL_BLOCKED_*`→9종 `reasonCode`, `FETCH_FAILED`/`TIMEOUT`/`RATE_LIMIT`/`EMPTY_TEXT`/`TOO_LARGE`→5종 `unreadable`). 응답에 본문 원문 필드는 없고 `title`·`siteName`·`lede`·`factSentences`는 모두 개인정보 9종 마스킹을 거치며, 신원 번호 검출 시 `sensitivity: 'sensitive_raw'`를 명시 반환해 브라우저의 외부 AI 차단을 100% 보장한다. 서버는 주소와 본문을 저장하지 않고, 로그에는 처리 건수, 오류 코드, 걸린 시간만 남긴다.
- 배치: 회사 서버와 떼어 권한 없는 서비스 계정으로 도는 별도 함수(Google Cloud Run `max-instances=1`, 사설망 VPC 연결 없음, 외부 AI 키·로그인 검증 비밀 미보유, 무쿠키 호스트)에 둔다.
- 받기 이름표: `SYNK-Filter-Preview/1.0 (+https://synk.im/filter/)`.

**`extractFeatures({ html 또는 text, url, kind, thirdParty }) → { title, siteName, publishedAt, lede, sensitivity, features }`**

- 글자 위치(`firstPos`) 없는 구역별 낱말 빈도 **상위 120개(`{ term, zones: ('title'|'lede'|'body')[], count }`, 세션 메모리와 7일 저장 동일 상한!)**, `lede`(`min(160자, 원문 15%)`, 마스킹 완료) 및 첫 문단 `ledeSimHash`(64비트), 짧은 사실 발췌 최대 3개(각 60자 이내 — 외부 기사 및 `thirdParty: true` 붙여 넣기 `text`는 원문 250자 이상·전체 15% 이내에 한함, `thirdParty: false` 직접 메모 `text`만 80자 이상 허용), `title`·`siteName`·`lede`·`factSentences` 전체 개인정보 9종 비식별 마스킹 및 신원 번호 검출(`sensitivity: 'sensitive_raw'` 명시 반환!) + 고위험 조언 문장 사전 배제, 문장 공출현(`coTerms` 최대 32개)·날짜·개체 수 `signals`, `stats`(`promoFlags` 포함)를 돌려준다. `meta_only`·`nosnippet`·외부 250자 미만·`youtube`는 본문을 제외하고 `title`·`siteName`만 처리한다.
- 1단계 서버(링크 본문), 2단계 곁창 페이지(게이트웨이가 돌려준 메타 글), 브라우저(붙여 넣은 글)가 같은 함수를 쓰므로 어느 길로 들어와도 본문 원문 전체는 이 함수 밖으로 나가지 않는다.

### 2.2 `dedupe.mjs` (중복 병합과 1차 탈락)

`dedupe(items, { seen, profile, prevDecisions, now }) → { keep, drops, clusters, penalties }`. 순수 함수이며 먼저 `itemId`로 정렬해 입력 순서와 상관없이 같은 결과를 낸다.

1. **같은 주소:** `dedupeKey`가 같거나 읽은 `canonicalUrl`이 같으면 묶는다(`dup_url`).
2. **같은 소식 (진짜 완전 연결 제약 + 기존 피드백·메인 우선 대표):** 제목을 NFKC로 맞추고 `[단독]`, `[속보]`, `(종합)`, 언론사 꼬리(` - 매체명`, ` | 매체명`), 이모지, 문장부호를 뗀 뒤 글자 3-gram 자카드 유사도가 0.55 이상(또는 첫 문단 `ledeSimHash`가 둘 다 있을 때 해밍 거리 6 이하 / 세션 첫 문단 자카드 0.60 이상)인 쌍을 후보로 본다(새로고침 뒤에도 `ledeSimHash`로 동일 비교!). 합집합 찾기의 전이 체인을 막기 위해 **기존 클러스터의 모든 원소 각각과 ① 유사도 문턱 충족 AND ② 발행 시각 차 48시간 이내 AND ③ 사용자 분리 쌍(`rescuedPairs`) 미해당을 모두 만족할 때만** 합류하는 완전 연결(complete-linkage) 규칙을 쓴다. 대표는 **⓪a 오늘 이미 사용자 피드백(`pinnedByUser`, `user_discard`, `유용함`)을 받은 기존 항목 → ⓪b 오늘 이미 메인 카드로 노출된 기존 항목(`wasMainToday`, `SWAP_MARGIN 0.10` 우회 교체 방지!)** → ① 본문을 읽은 것 → ② 포털이 아닌 원 출처 → ③ 먼저 낸 것 → ④ 작은 `itemId` 순으로 고른다. 나머지는 `dup_title`이다.
3. **이미 본 소식:** 최근 14일 동안 **이전 날짜(`dayKey < 오늘`)에 메인 카드로 노출되었거나 사용자가 확인·피드백한 항목**의 제목 SimHash(64비트) 고리와 해밍 거리 3 이하면 `seen_before`. 당일(`dayKey === 오늘`) 다시 거르기에서는 당일 항목끼리 `seen_before`를 적용하지 않고, 버림함으로 바로 내려간 미열람 글은 고리에 넣지 않는다. 고리에는 해시와 날짜만 있고 글은 없다.
4. **광고와 보도자료, 낚시성과 내용 없는 글:** 아래 닫힌 규칙표로 판정한다. `PR_DISCLOSURE`는 `extract.mjs`가 본문 폐기 전 기록한 `stats.promoFlags`(제목, 첫 문단, 본문 마지막 3문단)를 직접 참조한다. **`kind === 'youtube'`, `fetchState === 'meta_only'`, `stats.nosnippet === true` 등 본문 미수집 항목은 본문 기반 저품질 규칙(`LQ_THIN`, `LQ_REPEAT`, `LQ_AI_FILLER`, `LQ_NO_SOURCE`) 적용을 면제**하고 제목 기반(`LQ_CLICKBAIT`, `LQ_TEASER`)과 광고(`PR_*`) 규칙만 적용한다. `hard`는 탈락, `soft`는 점수에서 건마다 0.15를 빼며 합쳐 0.30까지만 뺀다. 낚시성과 내용 없는 글은 규칙 하나만으로 떨어뜨리지 않고, 둘 이상 걸리거나 `LQ_THIN`과 `LQ_NO_SOURCE`가 함께 걸릴 때만 떨어뜨린다. **`drops`로 빠진 항목(`duplicate`, `promo_lowq`)에도 `scoreTerms`·`stats`·`ledeSimHash`·`cardPreview`를 함께 보존해 버림함에서 `살리기`를 눌렀을 때 즉시 단건 채점·메인 카드 복원이 100% 동작하게 한다.**

| ruleId | 묶음 | 세기 | 걸리는 것 |
|---|---|---|---|
| `PR_WIRE` | 광고와 보도자료 | hard | 보도자료 배포 도메인(닫힌 목록: 뉴스와이어, PR Newswire, Business Wire, GlobeNewswire 등), 경로 `/press-release/`, `/pressrelease/` |
| `PR_DISCLOSURE` | 광고와 보도자료 | hard | 제목, 첫 문단, 본문 끝의 `광고`, `협찬`, `유료 광고 포함`, `소정의 원고료`, `제공받아 작성`, `Sponsored`, `#ad`, `보도자료` 표기 |
| `PR_AFFILIATE` | 광고와 보도자료 | hard | 주소 자체가 제휴 링크(닫힌 목록과 `aff_id`, `affiliate` 인자) |
| `PR_PROMO_VOCAB` | 점수 감점 | soft | `특가`, `쿠폰`, `증정`, `최저가`, `사전예약 혜택` 같은 판촉 낱말 밀도 |
| `LQ_CLICKBAIT` | 낚시성 | 둘 이상일 때 | `충격`, `경악`, `소름`, `역대급`, `난리 난`, `모르면 손해`, `이것만 알면`, `의 정체` 같은 제목 표현 |
| `LQ_TEASER` | 낚시성 | 둘 이상일 때 | 숫자, 날짜, 고유명사 없이 물음으로 끝나는 제목(`...일까?`, `이유는?`) |
| `LQ_THIN` | 내용 없는 글 | 둘 이상일 때 | 본문 300자 미만인데 제목은 40자 초과, 또는 숫자와 날짜와 고유명사가 하나도 없음 |
| `LQ_REPEAT` | 내용 없는 글 | 둘 이상일 때 | 글자 3-gram 고유 비율 0.35 미만 |
| `LQ_AI_FILLER` | 내용 없는 글 | 둘 이상일 때 | AI 상투구 닫힌 목록 20개(Proof의 한국어 슬롭 규칙 18개와 목록을 맞춤)가 1,000자당 4회 이상 |
| `LQ_NO_SOURCE` | 내용 없는 글 | 혼자는 soft | 작성자, 날짜, 인용 출처가 모두 없음 |

- **목표에 바로 쓸 판촉은 살린다:** `PR_PROMO_VOCAB`만 걸린 글이 목표 일치 0.4 이상이고 숫자나 날짜가 있으면(예: 쓰고 있는 AI 도구의 가격 인하) 감점만 하고 버리지 않는다.
- **학습 예외:** 사용자가 `살리기`로 꺼낸 규칙 탈락은 `(출처, ruleId)` 예외가 되어 그 출처에서는 같은 규칙이 hard 대신 soft로 동작한다(최대 50개, 오래된 것부터 지움). 같은 소식 묶음에서 살린 글은 그 두 글 쌍을 14일 동안 다시 묶지 않는다(최대 200쌍).

### 2.3 `relevance-scorer.mjs` (목표 3개 대조 3축 채점과 학습)

`score(keep, { goals, profile, seen, now, penalties }) → scored`, `applyFeedback(profile, event, { now }) → { profile, applied }`. 둘 다 순수 함수다.

- **목표 0개:** `NO_GOALS`를 돌려주고 거르기를 시작하지 않는다. 목표가 없으면 무엇을 버릴지 정할 기준이 없다.
- **낱말 모형:** 형태소 분석기 없이 NFKC, 소문자, 닫힌 조사 목록 떼기, 한글 2-gram과 3-gram, 영어 낱말, 숫자를 쓴다. 목표 낱말 가중은 사용자가 적은 열쇠말 1.0(학습으로 0.5 밑으로 내려가지 않는 선언 잠금), 목표 문장에서 뽑은 명사 0.7, 닫힌 동의어 사전(300개 이내, 예: 구독 전환과 유료 전환, 정책과 규제, 숏폼과 쇼츠) 0.5, **신규 학습으로 붙은 낱말은 초기 가중 0.20(출발 기준 0.0에서 첫 살리기 +0.20 부착)**으로 통일한다.

**목표 일치 G (관문)**

- 목표마다 `G_g = 1 − exp(−Σ w_t × hit_t ÷ 2.5)`. `hit_t`는 낱말이 제목에 있으면 2.0, 첫 문단 1.2, 본문 0.6이며 자리마다 한 번만 센다.
- 제외 낱말이 제목에 있으면 `G_g × 0.2`, 본문에만 있으면 `× 0.7`.
- `G = max G_g`, 가장 높은 목표가 `goalId`다. `G < 0.20`이면 `off_goal`이고, 제외 낱말 때문이면 `excluded_term`이다.

**행동 영향도 A와 종류:** 준비서 2절의 세 기준을 닫힌 사전(한국어와 영어)으로 옮긴다.

- 바로 쓸 기회(`opportunity`): 출시, 공개, 베타, 신청, 모집, 지원사업, 공모, 무료, 인하, 신규 기능, API, 연동, launch, release, free tier 등.
- 미리 피할 변화(`risk`): 규제, 법안, 시행, 개정, 금지, 의무화, 과징금, 소송, 중단, 종료, 인상, 유출, 취약점, 약관 변경, deprecation, ban, breach 등.
- 고민을 풀 근거(`evidence`): 조사, 연구, 보고서, 통계, 데이터, 사례, 실험, 설문, benchmark, survey, report 등.
- 같은 문장에 목표 낱말이 함께 있는지는 `extract.mjs`가 본문 폐기 전에 뽑아 둔 `features.signals.sentenceActionTerms`(및 저장된 `Decision.scoreTerms`)로 대조해 있으면 온전히, 아니면 절반만 센다. `A_k = 1 − exp(−hits_k ÷ 2.0)`, `A = max A_k`. `A < 0.15`면 종류는 `none`이다. `signals.has3Entities`(숫자, 날짜, 고유명사 셋 이상)가 참이면 0.10을 더한다(1 상한).

**시급성 U:** `U = max(U_날짜, 0.8 × U_최신)`

- `U_날짜`: `마감`, `시행`, `신청`, `까지` 같은 말 곁의 가장 가까운 앞날이 3일 안이면 1.0, 7일 0.7, 30일 0.4, 그 뒤 0.1. 최근 14일 안에 이미 시행된 변화는 0.6.
- `U_최신`: 발행 24시간 안 1.0, 72시간 0.7, 7일 0.4, 30일 0.15, 그보다 오래면 0.05, 모르면 0.4.

**신규성 N:** 이미 본 소식은 앞 단계에서 빠졌으므로 여기서는 고리와 해밍 거리 4~8이면 0.4, 그 밖은 1.0이다.

**최종 점수:** `S = clamp(0.30×G + 0.30×A + 0.25×U + 0.15×N + b_출처 + p_조합 − 감점, 0, 1)`. 네 가중은 1단계 동안 고정하고 학습하지 않는다. `p_조합`은 같은 출처와 종류를 서로 다른 날 3번 버렸을 때 붙는 별도 감점(`−0.10`, 평소 `0`)으로 `b_출처`(−0.10~+0.10)와 분리한다. `G ≥ 0.20`이지만 `S`가 메인 문턱 아래인 글은 `low_score`다.

**위험 바닥선:** 종류가 `risk`이고 **학습 음수 적용 전 기본 목표 일치 `G_base ≥ 0.40`**(선언 1.0, 명사 0.7, 동의어 0.5 기준)이면서 `U ≥ 0.70`인 글에는 학습으로 생긴 음수 몫(`b_출처`, `p_조합`, 낮아진 낱말 가중)을 쓰지 않는다. 버림 학습이 쌓여도 내 일에 닿는 급한 규제나 변화가 음수 학습 때문에 보호 조건에서 탈락하지 않게 하려는 것이며, 사용자가 직접 적은 제외 낱말은 그대로 적용한다.

**설명 꼬리:** 채점마다 `explain: { goalTerms: 상위 3, actionTerms: 상위 2, topTerms: 상위 5, dateHit }`를 남겨 카드의 왜 줄, 버림 이유 한 줄, 새로고침 뒤 피드백 학습을 모델 없이 처리한다.

**피드백 학습 (`유용함`, `다음엔 이런 글 버리기`, `살리기`) — 사건 로그 결정적 재생**

사건 모양은 `{ eventId, ts, dayKey, kind: 'useful' | 'discard' | 'rescue', applied: boolean, skipReason?: 'rate_capped', reverted: boolean, itemId, goalId, goalVersion, sourceKey, terms: 상위 3개까지, prevDecision, ruleIds, pairKey? }`다. 낱말 가중·출처 편향·조합 감점은 누적 역가산 대신 **「기본 선언 가중 + `applied === true && !reverted`인 활성 사건 로그(30일 반감기 기준 영향력 0.01 미만인 180일 초과 사건부터 만료 정리, 최근 500건 보존)」를 처음부터 순서대로 재생**해 산출한다. **`(출처, ruleId)` 규칙 예외(최대 50개)와 14일 분리 쌍(최대 200쌍)은 500건 일반 피드백 순환 버퍼와 분리된 전용 상한 배열에 보관**해 일반 피드백이 500건을 넘더라도 살아있는 출처 예외가 밀려나지 않게 한다. `rate_capped`로 건너뛴 사건은 기록 시점에 `applied: false, skipReason: 'rate_capped'`로 영구 표시해, 앞선 사건을 `reverted`로 되돌려도 건너뛴 사건이 소급 적용되지 않으므로 어떤 차례로 되돌려도 하한 돌파나 반올림 오차(0)가 생기지 않는다. 열어 본 횟수나 머문 시간 같은 암묵 신호는 학습하지 않는다.

| 신호 | 어디서 | 바뀌는 것 (학습률 η = 0.08, 사건당 대표 낱말 상위 3개까지) |
|---|---|---|
| `유용함` | 메인 카드 | 그 목표에서 점수를 낸 상위 3낱말 각 `+0.04`(합 최대 `0.12`), 출처 편향 `+0.02`(서로 다른 날 보류 누적) |
| `다음엔 이런 글 버리기` | 메인 카드 | 상위 3낱말 각 `−0.08`(합 최대 `0.24`, 선언 낱말 하한 0.5), 출처 편향 `−0.03`(서로 다른 날 보류 누적), 같은 출처와 종류를 서로 다른 날 3번 버리면 `p_조합 = −0.10` |
| `살리기` (관계 적음, 밀림) | 버림함 | 가장 가까운 목표에서 상위 3낱말 각 `+0.12`(합 최대 `0.36`), 목표 낱말이 하나도 없던 글이면 그 글의 대표 낱말 2개를 학습 낱말(초기 가중 각 `0.20`, 합 `0.40`)로 붙임(개인정보 치환 표기와 숫자만인 낱말 제외) |
| `살리기` (광고, 낚시) | 버림함 | `(출처, ruleId)` 예외 (최대 50개) |
| `살리기` (같은 소식) | 버림함 | 그 쌍을 14일 동안 완전 연결 분리 쌍에 등록(최대 200쌍), 같은 출처 쌍을 3번 살리면 그 쌍의 묶음 문턱 `+0.10`(0.85 상한) |
| `되돌리기` | 어디서나 | 같은 날 안이면 해당 사건을 `reverted: true`로 표시하고 프로필 전체를 사건 로그에서 다시 재생 |

**급변과 편향을 막는 가드**

1. 건당 상한: 기존 낱말 변화 ±0.12(사건당 상위 3낱말), 신규 학습 낱말 부착 각 0.20(최대 2개, 합 0.40), 출처 편향 ±0.03.
2. 범위: 기존 낱말 가중 0.3~2.0(선언 낱말 0.5~2.0), 학습 추가 낱말 0.0~1.5(감쇠로 0.10 미만이면 자동 삭제), 출처 편향 −0.10~+0.10, 목표마다 학습 낱말 40개(가중이 가장 낮은 것부터 정리).
3. 하루 상한: 목표마다 하루 낱말 가중 변화량 절댓값 합 **0.80**(유용함 0.12 + 버리기 0.24 + 신규 살리기 0.40 = 0.76 ≤ 0.80). 남은 하루 예산이 사건 총 변화량보다 작으면 부분 적용하지 않고(순서 의존 차단) 사건을 `applied: false, skipReason: 'rate_capped'`로 영구 건너뛴다(이후 앞선 사건을 되돌려도 소급 적용하지 않는다).
4. 서로 다른 날 규칙: 출처 편향은 같은 방향 신호가 14일 안에 서로 다른 날 2번 모였을 때만 반영한다(`sourceKey === null`인 `text` 항목은 출처 편향·출처 상한 제외).
5. 결정적 지수 감쇠: 저장값을 읽을 때마다 중복 감쇠되지 않도록, 재생 시 각 활성 사건의 경과 일수 `Δt = max(0, (now − event.ts) / 86400000)`에 대해 **각 낱말의 원래 출발값(`선언 1.0`, `명사 0.7`, `동의어 0.5`, `학습 추가 0.0`)**을 향해 `delta × 0.5^(Δt / 30)`로 결정적 감쇠한다(학습 추가 낱말이 0.5→0.75로 역증폭되는 현상 원천 차단).
6. 대량 버림 가드 및 해제: **특정 목표에 배정된 메인 카드를 전부 버린 날이 2일 연속**되면 그 목표의 음수 학습만 멈추고 `요즘 남긴 글을 자주 버리셨습니다. 목표를 다시 적어 볼까요?`를 띄운다. 사용자가 그 목표를 고치거나, 그 목표 카드에 `유용함`을 1회 누르거나, 7일이 지나면 자동 해제된다.
7. 위험 바닥선: 위 채점 절의 `G_base ≥ 0.40 && U ≥ 0.70` 기준.
8. 출처 쏠림: 선택기와 살리기 모두 `sourceKey`가 같은 출처에서 메인 2장까지만 허용한다(`sourceKey === null`인 `text` 제외).
9. 목표 판본: `goalVersion`은 정규화된 `(text, sorted(keywords), sorted(exclude))`의 SHA-256 앞 12자 내용 해시다. 목표를 고치면 해시가 바뀌어 옛 판본 사건은 재생에서 제외되고, 고친 것을 원래대로 되돌리면 같은 해시로 복귀해 다시 살아난다.
10. 멱등: 같은 항목에 같은 날 같은 신호는 한 번만 적용하고, 다시 누르면 `reverted: true`로 되돌린다.

### 2.4 `cap3-selector.mjs` (Hard Cap 3과 안심 버림함)

고정 상수(`Object.freeze`, 옵션으로 못 바꿈): `MAIN_CAP = 3`, `θ_main = 0.45`, `MMR_LAMBDA = 0.70`, `PER_SOURCE_MAX = 2`, `SWAP_MARGIN = 0.10`. 문턱 값은 T0 자료로 맞출 초기값이고, 바꿀 때는 30건 시험 세트의 기대값을 같은 커밋에서 고친다.

`select(scored, drops, { today, now }) → { main, drawer, notices, stats }`

1. **고정과 제외 선처리:** 같은 날 앞선 거르기에서 사용자가 `살리기`로 올린 카드(`pinnedByUser: true`)는 `off_goal`·`low_score`·`dedupe` 여부와 상관없이 메인 자리를 유지하고, 사용자가 `다음엔 이런 글 버리기`로 치운 글(`user_discard`)은 되돌리기 전까지 후보에서 영구 제외해 절대 부활하지 않는다.
2. **후보와 빈자리 채움 규칙 통일:** 후보는 `user_discard`와 `off_goal`이 아니고 `S ≥ 0.45`인 글이다. 단, `다음엔 이런 글 버리기`로 생긴 빈자리는 기존 버림함(`over_cap_*` 등 이전 배치 항목)에서 자동으로 메우지 않으며(`existingOverCap`은 자동 승격 제외), 이후 새로 추가 입력된 신규 배치 항목 가운데 후보 조건을 만족하는 글만 그 빈자리에 오를 수 있다.
3. 같은 날 앞선 거르기에서 `유용함` 피드백을 받은 카드와 `pinnedByUser` 카드는 그대로 둔다. 남은 자리는 MMR로 고른다: `λ×S − (1−λ)×최대 유사도(이미 고른 카드)`. 유사도는 제목 자카드에 같은 목표이면서 같은 종류일 때 0.3을 더해 잰다. 한 출처에서는 2장까지다.
4. 피드백이 없는 기존 카드는 새 후보가 0.10 넘게 높을 때만 바뀌고, 밀려난 카드는 `swapped_out`으로 버림함에 간다.
5. 동점은 `S`, `U`, 발행 시각, `itemId` 순으로 가른다.
6. 문턱은 넘었지만 자리에 못 든 글은 출처 2장 제한이면 `over_cap_source`, MMR 다양성으로 밀렸으면 `over_cap_diversity`, 단순 점수 순위면 `over_cap_score`로 구분한다.
7. 끝에서 **집합 분할 불변식**(모든 입력 `itemId` 중복 없이 정확히 1개 집합)과 `main.length ≤ 3`·출처당 2장 이하를 검사한다. `options.cap` 같은 값이 들어와도 쓰지 않는다.

**경계 동작**

- 입력 0건: 메인과 버림함 없이 드롭존만 보인다(`EMPTY`).
- 입력이 1~2건이거나 문턱을 넘은 글이 3건 미만: 넘은 만큼만 카드로 보이고 문턱 아래 글로 채우지 않는다. `오늘은 남길 만한 글이 1건뿐입니다.`
- 모두 문턱 아래: 메인 0장과 `오늘은 지금 목표에 꼭 필요한 글이 없습니다. 걸러 낸 목록에서 직접 살릴 수 있습니다.`
- 메인이 4장 이상인 저장값: 읽을 때 위 3장만 남기고 나머지를 `over_cap_score`로 내린다.

**안심 버림함 묶음 (고정 순서)**

| 차례 | 묶음 이름 | 들어가는 것 | 살리기 |
|---|---|---|---|
| 1 | 아깝게 밀린 글 | `over_cap_score`, `over_cap_source`, `over_cap_diversity`, `swapped_out`, `swapped_by_rescue`, `recovered` | 됨 |
| 2 | 지금 목표와 관계가 적은 글 | `off_goal`, `excluded_term`, `low_score` | 됨 |
| 3 | 중복이거나 이미 본 글 | `dup_url`, `dup_title`, `seen_before` | 됨 |
| 4 | 광고와 낚시성 글 | `promo_*`, `lowq_*` | 됨 |
| 5 | 직접 치운 글 | `user_discard` | 됨 (되돌리기) |
| 따로 | 읽지 못한 자료 | `unreadable` | 본문을 붙여 넣으면 다시 거름 |
| 따로 | 열지 않은 링크 | `blocked` | 안 됨, 비밀값이 마스킹된 주소만 누를 수 없는 글자로 표시 |

줄마다 제목, 출처, 이유 한 줄(5.1절 닫힌 틀), `살리기`가 있다. 버림함은 접힌 채로 시작하고, 펼쳐도 묶음마다 5줄까지만 보인 뒤 `더 보기`로 늘린다.

**살리기 흐름:** `rescue(state, itemId, { replaceCardId, targetGoalId? }) → { state, needChoice, needGoalChoice?, candidates, event }`

- `dedupe` 탈락 항목(`duplicate`, `promo_lowq`)을 살릴 때는 저장된 `scoreTerms`·`stats`·`cardPreview`로 단건 채점(`scoreSingle`)을 즉시 돌려 `goalId`·`kind`·`explain`·`Card`를 생성한다. **복수 목표(2~3개) 환경에서 모든 목표와 `G_g === 0`인 항목을 살릴 때 `targetGoalId`가 없으면 `needGoalChoice: true`를 돌려 사용자가 귀속할 목표를 직접 고르게 한다**(첫 목표 임의 귀속·타 목표 프로필 오염 차단!).
- 살리려는 글과 **`sourceKey`가 같은 출처의 카드가 이미 메인에 2장(`PER_SOURCE_MAX`, `sourceKey === null`인 `text` 제외)**이면, 메인 총 카드가 2장뿐이어도 `needChoice: true`를 돌려주고 교체 후보를 그 출처의 기존 카드 2장으로 한정한다.
- 같은 출처 상한에 걸리지 않고 메인이 3장 미만이면 그 글을 `pinnedByUser: true` 카드로 올린다(저장된 `cardPreview`와 단건 채점으로 즉시 복원).
- 메인이 3장이면 `needChoice: true`를 돌려주고 화면이 `오늘 카드는 세 장까지입니다. 바꿀 카드를 골라 주세요.`와 세 카드를 보인다. 점수가 가장 낮은 카드를 미리 골라 둔다. 고르면 바꾸고, 밀려난 카드는 `swapped_by_rescue`로 아깝게 밀린 글에 가며 그 카드에는 부정 학습을 하지 않는다.
- **되돌리기 vs 살리기 학습 분기:** 원래 `user_discard`(직접 치운 글)였던 카드를 복구할 때는 신규 `rescue` 학습 사건(+0.36)을 내지 않고 **당일 해당 `discard` 사건을 `reverted: true`로 표시해 원복(되돌리기)**한다(실수 복구 시 가중치 급등·하루 예산 75% 소진 방지!). 그 밖의 버림함 묶음(1~4묶음)에서 살릴 때만 학습 사건 `rescue`를 낸다.
- 메인 카드의 `다음엔 이런 글 버리기`는 그 카드를 `user_discard`로 옮기고 기존 버림함에서 빈자리를 자동으로 채우지 않는다(이후 사용자가 새 자료를 추가로 던져 넣으면 새 자료 중 후보 조건을 만족하는 글만 빈자리에 오를 수 있으며, 이미 치운 글은 절대 부활하지 않는다).

### 2.5 `brief-script.mjs` (카드 4줄, 3분 대본, 원가 통제)

**카드 4줄 (로컬 조립, 원가 0원)**

1. 왜 남겼나: 종류별 닫힌 틀(5.1절, `kind: 'none'` 포함)에 목표 이름과 날짜 마디를 끼운다. 예: `솔리오 구독 전환 높이기에 바로 쓸 수 있는 소식입니다. 12월 12일까지 신청할 수 있습니다.`
2. 사실 0~2줄: 외부 기사(250자 이상)·`thirdParty: true` 붙여 넣기 `text`(250자 이상) 또는 사용자 직접 메모 `thirdParty: false` `text`(80자 이상)에서 `extract.mjs`가 뽑은 짧은 사실 발췌(60자 이내, 개인정보 마스킹 완료) 가운데 **고위험 조언 금지 검사(매수·매도·투자·복용·처방 권유, 소송 결과 단정)를 통과한 문장** 최대 2개를 고르고 출처 이름과 원문 링크를 붙인다. 유튜브(제목·채널명만), `nosnippet`, `meta_only`, 250자 미만 외부 단문·250자 미만 `thirdParty: true` `text`는 `facts: []`로 두고 화면에 `출처 원문에서 자세한 내용을 확인해 주세요.`(링크) 또는 `직접 붙여 넣은 글입니다.`(`text`) 1줄을 보인다.
3. 오늘 할 일: 닫힌 행동 6종(5.1절) 가운데 종류, 날짜, 연결 가능 여부로 하나를 고른다. 투자, 의료, 법률 지시는 틀에 아예 없다.

**3분 대본 구조 (`N = D + K`, 읽은 글만 세어 결과 머리줄과 일치 — `unreadable`·`blocked`·`pending` 제외)**

| 마디 | 내용 | 상한 |
|---|---|---|
| 여는 말 | `오늘 들어온 {N}건 가운데 {K}건만 골랐습니다.` | 40음절 |
| 소식 블록 K개 | 순서, 제목, 왜 남겼나, 사실 0~2줄, 오늘 할 일 | 블록당 최대 300음절 |
| 닫는 말 | `나머지 {D}건은 걸러 낸 목록에 있습니다.` | 60음절 |

- 전체 **최대 1,000음절(1,400자, 초당 5.5음절 기준 최대 182초) 상한**이다. 일반 기사 K=3 기준 850~1,000음절(**155~182초**)이며, 유튜브·`nosnippet` 등 사실 0줄 카드가 섞이면 없는 내용을 억지로 채우지 않고 **하한 강제 없이 1,000음절 이하로 짧게 끝낸다.** 2단계에서 고른 목소리로 실제 초를 다시 재고, 상한을 넘치면 사실 둘째 줄부터 덜어 낸다.
- K가 1~2면 그만큼 짧게 끝내고 채우지 않는다. K=0이면 대본을 만들지 않는다.
- 결과 모양: `{ scriptId, dayKey, segments: [{ segId, kind: 'open' | 'item' | 'close', cardId, text, syllables, estSec }], totalSyllables, estSec }`.
- 민감 목표(`sensitive_raw`)나 제3자 글(`thirdParty: true`)에 이어진 카드는 외부 다듬기와 2단계 외부 오디오로 보내지 않으며, 대본은 내 화면 텍스트로만 제공한다.

**다듬기 (선택, 단일 출구 `POST /filter/refine`, 쟁점 3 확정 상한 안 — 재수신 없이 특징 꾸러미 전용)**

- 하루 2회까지(로그인 전용) 새로 올라온 메인 카드 가운데 **`sensitive_raw`와 `thirdParty: true`가 아닌 카드와 목표만** 보낸다. **CSRF 방지**를 위해 `POST /filter/refine`은 엄격한 `Origin: https://synk.im` 검증과 커스텀 헤더(`X-SYNK-Filter-Client: 1`) 또는 `Authorization: Bearer` 인증을 필수로 요구한다.
- **URL 재수신 폐기·동일 입력·멱등 요청(`idempotencyKey`):** 다듬기 관문(`POST /filter/refine`)은 URL을 다시 읽지 않고, 클라이언트 생성 **`idempotencyKey`(`rf_<UUID>`)**와 함께 카드마다 `sid`, 종류, 목표 표시 이름, 제목, 출처, 이미 검증된 짧은 사실 후보(**카드당 450자, 3장 합계 1,350자 이내**), `sensitivity`, `thirdParty`를 담는다(관문이 `sensitive_raw`·`thirdParty: true`를 독립 재검증·거절!). 같은 `(memberHash, idempotencyKey)` 재전송은 10분 휘발 메모리 멱등 표에서 기존 예약·처리 상태를 돌려줘 응답 유실 뒤 재시도로 하루 2회 기회를 중복 차감하거나 이중 과금하는 일을 막는다(본문·제목 영구 저장 0). 한 번 호출로 카드 셋과 대본 이음말을 함께 받고, 입력 **3,000토큰**과 출력 **1,200토큰**을 상한으로 둔다(7절 쟁점 3과 통일).
- **카드별 고유 넌스 가림:** 웹 1단계는 브라우저 `core/egress.mjs`가 **카드마다 서로 다른 넌스(`⟪PII_<cardNonce>:종류:n⟫`)**로 9종 개인정보를 가려 보낸다. 응답에서 카드 A의 토큰이 카드 B에 섞이거나 모르는 넌스·깨진 조각이 나오면 해당 카드를 거절하고 로컬 문장으로 되돌린다. 2단계 PC 곁창은 본체 게이트웨이 `ai.run`이 가리는데, 게이트웨이는 호출마다 넌스 하나를 붙이므로(마스터 [4-2절](솔리오_통합합류_마스터설계_20261209.md#4-2-ai-출구-게이트웨이)) 같은 분리를 카드 셋을 조각 배열로 넘겨서 얻는다. 엔진이 조각마다 토큰 차례를 기억하고, 엄격 되살림(`strict`, `segment`)이 조각 밖 토큰이 섞인 카드를 원문으로 되돌린다. 그래서 명세 `egress`의 다듬기 목적은 엄격 되살림을 고른다. 조각 배열을 받지 못하는 가림 엔진으로 도는 동안에는 카드마다 따로 부른다(같은 원가 상한 안).
- **서버(또는 PC 게이트웨이)와 화면 2중 동일 입력 검사:** ① Fact-Lock: 보낸 **제목·사실 후보·목표 표시 이름·출처 이름**과 응답을 카드별 `sid`로 1:1 대조하고, **항목과 값의 짝 및 늘고 줆·연장/단축 방향성**(Proof `core/fact-lock.mjs` 그대로, 예: 「12일→20일 연장」을 「20일→12일 단축」으로 뒤집으면 거절!)을 검사한다. 대본 이음말에는 새로운 숫자·날짜·고유명사 삽입을 금지하고 Fact-Lock으로 확인한다. 영어→한국어 번역 시 수치·단위(`1.5 billion`↔`15억`) 및 날짜 정규화를 적용하고 고유명사는 영문 원표기 유지를 프롬프트로 강제한다. ② 고위험 지시 금지: 매수·매도·투자·복용·처방 권유와 소송 결과 단정. ③ 문구 규칙: 가운뎃점, 줄표, 빗금, 느낌표, 닫힌 AI 상투구 0. ④ 길이(`why` 90자 등). 하나라도 어기면 그 카드만 로컬 판으로 되돌리고 `factLock: reverted`로 적는다. Proof 모듈은 2.1절과 같은 까닭으로 `experiences/synk-filter/vendor/proof/`에 `fact-lock.mjs`와 그것이 부르는 `segments.mjs`, `slop-rules.mjs`를 바이트 그대로 복사해 쓴다(셋은 다른 파일을 부르지 않는다). 다만 2026-12-09 origin의 Proof 사실 잠금은 수치가 든 절의 늘고 줆(증가, 감소, 확대, 축소 같은 서술어)만 방향으로 읽고 `연장`, `단축`, `앞당김`, `늦춤`은 읽지 않는다. 그래서 기간 방향은 Filter `brief-script.mjs`가 사실 잠금 뒤에 따로 본다(날짜 마디의 날짜 짝과 기간 낱말을 보낸 사실과 대조). Proof가 이 낱말을 방향 목록에 넣으면 Filter 쪽 검사를 지운다(Proof 판 요청, 4.2절).
- 민감 목표(`sensitive_raw`)와 제3자 글(`thirdParty: true`)은 화면과 서버 관문·PC 게이트웨이 모두에서 `SENSITIVE_BLOCKED`(또는 `EGRESS_BLOCKED`)로 거절한다.
- 서버는 요청과 응답을 저장하지 않는다. 첫 다듬기 전에 실제 전송 필드 5종을 정직하게 밝히는 외부 AI 고지를 한 번 보인다.

**1단계와 2단계 소리 경계**

- 1단계: 소리가 없다. `3분 브리핑 보기`는 대본을 화면에 펼치고 `들으면 약 3분` 같은 어림만 보인다. 기기 TTS는 0줄이다.
- 2단계 (별도 후속 장): `3분 브리핑 듣기`를 누르거나 정한 시각에 서버가 Google Cloud TTS Chirp 3 HD(쟁점 2 확정, 목소리는 T0 블라인드 청취로 고름)로 마디마다 소리를 만들어 **즉시 반환하고 서버에는 저장하지 않는다.** PC는 `userData/Filter/m-<memberHash>/personal/audio/<hash>.mp3`에 7일 캐시(`media-src 'self'` 스킴 재생), 웹은 기본 메모리 모드(`persistLocal: false`)에서 메모리 Blob URL(탭 닫힘 시 소멸)로만 재생하고 개인 기기 Opt-in 사용자만 로컬 Cache Storage에 7일 보관한다. `기록 모두 지우기`, 로그아웃·계정 전환, 회원 삭제(`wipeStored`) 시 오디오 캐시도 함께 통째 삭제한다. 민감 목표·제3자 글 카드는 외부 TTS로 보내지 않는다. 재생기는 배속(1.0, 1.25, 1.5, 2.0), 앞뒤 15초, 마디 건너뛰기, 화면 꺼짐 재생(Media Session)을 준다. PC 곁창은 페이지 네트워크가 0이므로 소리도 `ai.run`으로 만드는데, 마스터 4-2절 목적별 가림 정책표에는 낭독 목적이 없고 소리에는 토큰을 되살릴 수 없다. 그래서 낭독 목적은 가리는 대신 거르는 줄(가림 대상이 나온 마디는 보내지 않고 화면에만 둠)로 합류 틀 담당에게 요청한다. 곁창 공장은 앱에 묶은 페이지 폴더만 `synk-companion://filter/`로 내주므로, `userData` 캐시의 소리를 같은 스킴의 `audio/` 아래로 내주는 명세 선택지도 함께 요청한다(4.2절).

**1인 하루 원가 통제 (`core/budget.mjs`와 서버 원자 장부)**

| 단계 | 쓰는 것 | 1인 하루 상한 |
|---|---|---|
| 나누기, 안전 판정, 거름, 채점, 선택, 로컬 카드와 대본 | 이 기기 계산 | 0원 |
| 링크 메타 읽기 | 격리 서버 함수(외부 AI 키·로그인 세션 없음) | 100건 (함수 실행비뿐) |
| 다듬기 | 단일 출구(`POST /filter/refine`), 회당 ₩50 이하 모델로 한 번 묶음 호출 | 2회 |
| 오디오 (2단계) | Chirp 3 HD (쟁점 2 확정) | 1편, 1,400자 |

- **원자 선점(Reserve)과 보수적 환불:** 서버 관문은 외부 AI·TTS를 부르기 전에 DB 트랜잭션에서 **1인 일/월 한도 + 서비스 전체 하루 한도(₩5,000)를 단일 원자 조건부 증가로 먼저 예약**하고, 상한 초과 시 호출 0건으로 거절한다. **공급자 연결 거절·4xx·5xx 명확 미과금 오류에만 `reservationId`로 1회 멱등 환불하며, 공급자 과금이 이미 일어났을 수 있는 타임아웃에서는 환불하지 않는다**(전체 ₩5,000 상한 절대 초과 불가!). 하루 기준은 기기 시계 조작을 막기 위해 서버 고정 `Asia/Seoul (UTC+9)` 새벽 04:00 경계로 통일한다.
- **원가 장부 열쇠(`memberHash` 고정) 및 비초기화:** 서버 원가 장부 열쇠는 로컬 `subjectId`와 무관한 **로그인 계정 고정 `memberHash`**이며 본문·목표·주소는 0바이트다. **일반 `기록 모두 지우기` 시에는 서버 원가 장부를 지우지 않으며(당월 말까지 최대 31일 보관 후 자동 만료),** 회원 탈퇴 시에만 계정 탈퇴 훅(`POST /account/delete` → 다듬기 관문 DB)이 계정 해시를 지우고 당일 전체 상한 합계 숫자만 비식별로 유지한다.
- 상한 값은 쟁점 3 확정값이다. 1단계는 1인 하루 ₩100와 한 달 ₩1,500, 2단계는 1인 하루 ₩180와 한 달 ₩3,500, 모든 사용자를 더한 하루 상한은 ₩5,000이다. 다듬기와 오디오는 SYNK 계정으로 로그인했을 때만 쓴다. 넘으면 사유별 코드(`BUDGET_DAILY_LIMIT`, `BUDGET_MONTHLY_LIMIT`, `BUDGET_GLOBAL_LIMIT`, `BUDGET_AUDIO_LIMIT`)로 로컬 카드와 텍스트 대본만 쓴다.

### 2.6 `storage.mjs` (칸 분리, 순수 메모리 기본, Web Locks, 통째 삭제, 본문 비저장)

| 열쇠 | 내용 | 보관 |
|---|---|---|
| `synk.filter.v1.meta` | `{ subjectId, anonSubjectId: string \| null, persistLocal: boolean, createdAt, wipeEpoch, activeCompartment: 'personal' }` | 기본 순수 메모리 (개인 기기 Opt-in 시 `localStorage`) |
| `synk.filter.v1.<subjectKey>.personal.bundle` | `{ rev, profile, ruleExceptions(최대 50), rescuedPairs(최대 200), days(7일), seen(14일 고리 2,000개), feedback(최근 500개) }` — **단일 원자 번들** | 기본 순수 메모리 / Opt-in 시 7~14일 |

- **웹 1단계 순수 메모리 기본 & Opt-in Web Locks 직렬화:** 공용 PC 잔류와 같은 탭의 타 `synk.im` 체험 이동 시 저장소 접근을 원천 차단하기 위해 기본 저장은 **순수 JavaScript 메모리(탭 닫힘·`pagehide` 시 즉시 0바이트 소멸, `localStorage` 0바이트)**로 둔다. 개인 기기에서 기록 유지를 원하는 사용자만 Web Locks(`navigator.locks`) 지원 브라우저에서 `이 기기에 기록 남기기(공용 PC에서는 끄기)` Opt-in(`persistLocal: true`)으로 `localStorage`를 켜며, 쓰기는 `navigator.locks.request('synk.filter.v1.write', ...)` 안에서 단일 번들 읽기-수정-쓰기로 직렬화한다. `navigator.locks` 미지원 구형 브라우저는 Opt-in을 비활성화하고 메모리 전용 단일 탭 모드로 안내한다.
- **웹 익명↔로그인·계정 전환·로그아웃 (타 체험 보호, 무동의 삭제 금지 & 고아 번들 방지):**
  - 익명 사용 중 로그인할 때: `persistLocal: true` Opt-in 상태에서는 「지금 적은 목표와 오늘 기록을 이 계정으로 가져올까요?」 확인 창에서 **① 가져오기(계정 키 `m-<memberHash>`로 이관 후 익명 키 삭제·`anonSubjectId: null`), ② 익명 기록은 그대로 두고 이 계정으로 새로 시작(`meta.anonSubjectId`에 기존 익명 키 보존, 로그아웃 시 복귀 가능!), ③ 익명 기록 지우고 시작** 세 선택을 제공한다. 기본 순수 메모리 모드(`persistLocal: false`)에서는 남길 디스크 기록이 없으므로 **① 가져오기 / ② 익명 기록 지우고 시작** 두 선택만 제시한다.
  - **명시적 로그아웃 vs 세션 만료 구분:** 단순 세션 만료나 토큰 갱신은 로그아웃이 아니므로 Opt-in 로컬 번들을 삭제하지 않는다. 사용자가 **명시적으로 로그아웃**할 때 `persistLocal: true`이면 `이 기기 기록 함께 지우기` 선택 체크박스(기본 체크: 공용 보안 우선)를 제공해, 체크 시 계정 번들을 삭제하고 해제 시 계정 번들은 기기에 유지한 채 메모리와 현재 주체만 닫는다(보존된 `anonSubjectId`가 있으면 로그아웃 뒤 익명 기록으로 복귀). 어떤 전환(로그아웃·계정 전환·같은 계정 재로그인)에서도 **`wipeEpoch`를 1 올려 진행 중 메타 배치 응답이 섞이지 않게 차단**하며, 정리 범위는 **오직 Filter 메모리, 해당 `synk.filter.v1.<subjectKey>.` 접두 열쇠, 공용 Web Locks 안에서 삭제한 `synk.handoff.v1`의 Filter 소유 항목, Filter 오디오 캐시만**으로 한정해 타 체험 초안은 1바이트도 건드리지 않는다.
- **2단계 PC 곁창 저장 경계 (마스터 3-5절 및 5-1절 규약):** 곁창 세션 칸은 디스크에 남지 않는 메모리 칸(`synk-filter-m-<memberHash>-personal`, `persist:` 없음)이다. 영구 자료는 다리 `window.synkFilter.call({ workId, verb: 'storage.load' | 'storage.save' | 'storage.wipe' })`를 통해 본체 `desktop/src/filter-storage.cjs`가 `userData/Filter/m-<memberHash>/personal/` 아래에 원자 쓰기로 보관한다. **임시 파일을 디스크에 쓰기 전(메모리 버퍼 단계)에 닫힌 모양 검사와 R3 신원 번호 검사를 먼저 수행**해 신원 번호가 나오면 임시 파일조차 0바이트만 남기고 거절한다. `renameSync` 직전에는 계정, 칸(`personal`), 세대, 회원·칸 삭제 잠금을 다시 확인한다. 회원 통째 삭제 시 `filter.manifest.cjs`의 `wipeStored`(서비스 인스턴스 없이 동작, 마스터 5-1절 삭제 고리)가 `userData/Filter/m-<memberHash>/`(오디오 캐시 포함)를 통째로 지운다.
- **저장 전 닫힌 모양 & R3 신원 번호 검사 (웹·PC 공통):** 웹 `storage.mjs`와 PC `filter-storage.cjs` 모두 쓰기 전 닫힌 모양 검사(모르는 필드, `lede`, `features`, `pastedText` 유입 시 `VALUE`)와 **R3 평문 신원 번호 검사(목표·카드·항목 전체)**를 먼저 수행해 신원 번호가 평문으로 저장되는 일을 0바이트로 차단한다.
- `기록 모두 지우기`: 확인 한 번 뒤 웹은 Filter 메모리, 현재 `synk.filter.v1.<subjectKey>.` 접두 열쇠(연결된 `anonSubjectId` 고아 번들 포함 여부 선택 정리), 공용 Web Locks 안의 `synk.handoff.v1` 현재 주체 Filter 항목, Filter 오디오 캐시를 지우고 `wipeEpoch`를 1 올린다(로그인 시 `m-<memberHash>` 열쇠는 고정 유지하고 익명 모드에서만 새 난수 `subjectId` 발급). PC는 `storage.wipe`로 `userData/Filter/m-<memberHash>/personal/`(오디오 캐시 포함)와 메모리 칸을 지운다. **서버 원가 장부는 일반 삭제에서는 지우지 않으며 회원 탈퇴 시에만 탈퇴 훅이 계정 해시를 삭제한다.**
- 칸: 웹 1단계와 2단계 PC 곁창 모두 `personal` 칸 전용으로 고정한다. 웹 저장 키는 `personal`을 명시하고, PC 다리 호출은 메인이 `workId` 작업 표에서 `personal`을 강제 결정한다.
- **로그 및 비식별 지표 종점 (`POST /filter/metrics`):** 화면과 서버 모두 `report(code, numbers)` 하나로만 남기며 문자열 인자를 받지 않는다. 1단계 14일 목표 지표(`살리기` 비율, `유용함` 비율, 소화 시간 중앙값)는 사용자 설정 `비식별 품질 지표 보내기`(기본 꺼짐, Opt-in)를 켠 경우에만 닫힌 숫자 스키마 `{ eventId, eventCode, numbers }`만 받는 전용 종점 `POST /filter/metrics`(URL·제목·목표·계정 ID·IP 비저장, **IP 해시 분당 30회·하루 200회 남용 상한, `eventId` 24시간 멱등 중복 제거, `batchSize ≤ 20`**, 30일 집계 보관)로 수집하며, 2단계 PC 곁창(`connect-src 'none'`)은 본체 로컬 감사 카운터로만 집계한다.
- 크기: 프로필·예외 64KB, 하루 묶음 7일(상위 120낱말·`stats`·`ledeSimHash`) 약 500KB, 고리 약 60KB, 사건 약 200KB로 합쳐 1MB 아래다.

---

## 3. 솔리오 합류와 생태계 1클릭 연동 규격 (마스터 v0.5 확정 정합)

### 3.1 합류 구조

- **같은 코어:** `experiences/synk-filter/core/`의 순수 모듈을 웹과 곁창이 함께 쓴다. 페이지는 `window.synkFilter` 다리가 보이면 PC 곁창 모드로 동작하고(외부 호출을 `ai.run`과 `web.read`로, 넘김을 `relay.offer`로, 저장을 `call`로, 바깥 링크 열기를 `link.open`으로), 다리가 없는 웹에서는 1단계 웹판(서버 메타 페처, 브라우저 저장소, 복사 폴백)으로 동작한다.
- **웹 (1단계):** `https://synk.im/filter/`. 공개는 `tools/공개.js`로 하고 측정 경로 `/filter/`를 방문 측정 범위에 등록한다. 외부 CDN 0개, 글꼴은 `assets/fonts/`에 자립 복사한다.
- **PC 곁창 (2단계, 마스터 로드맵 6단계 — 마스터 8절 결정 3 반영):** 원격 `https://synk.im/filter/`에 좁은 다리를 거는 v0.1~v0.2 안을 폐기하고, 마스터 설계 5-7절의 **곁창 공장(`desktop/src/companion-window.cjs`)**과 **등록 명세 한 장(`desktop/src/products/filter.manifest.cjs`)**으로 합류한다. 0단계 합류 틀이 들어온 뒤 `main.cjs`, `preload.cjs`, `orb-face.mjs` 본문은 고치지 않는다.
  1. **앱에 묶은 로컬 사본 전용:** `entry: { kind: 'bundled', dir: 'experiences/synk-filter' }`, 커스텀 스킴 `synk-companion://filter/`에서만 연다. 원격 페이지에는 다리를 절대 붙이지 않는다. 패키징(`desktop/tools/package.cjs`)은 명세의 이 폴더만 앱 리소스로 복사하므로, 웹판 고침은 다음 앱 판에 함께 실리고 폴더 밖 모듈은 실리지 않는다(2.1절 사본).
  2. **메모리 세션 칸과 `personal` 고정:** 세션 칸은 디스크에 남지 않는 메모리 칸 `synk-filter-m-<memberHash>-personal` (`persist:` 없음)이며, 메인 창이 `company` 칸이어도 Filter 곁창은 늘 `personal` 작업 표만 받는다. 비우거나 닫을 때 공장이 메모리 칸 저장소를 지운다.
  3. **페이지 네트워크 0과 보안 바탕:** 공장이 `sandbox`, `contextIsolation` 켬, `nodeIntegration`, `webviewTag`, `devTools` 끔, CSP(`default-src 'self'`, `media-src 'self'`, `connect-src 'none'`, `frame-src 'none'`, `object-src 'none'`, `form-action 'none'`, `base-uri 'none'`), 자기 입구(`synk-companion://filter/`) 밖 요청 전부 취소(`onBeforeRequest`), WebRTC `disable_non_proxied_udp` + 미연결 프록시, 권한 요청·확인 전부 거절, `will-navigate`·`setWindowOpenHandler`·내려받기·webview 막기를 강제한다. 2단계 오디오 재생은 로컬 캐시를 `synk-companion://filter/audio/<hash>.mp3`로 서빙해 `media-src 'self'` 안에서 재생하고(이 서빙은 공장 쪽 요청, 2.5절), 바깥 링크는 `link.open` 다리로만 확인 창을 거쳐 기본 브라우저에서 연다.
  4. **전용 preload 생성본과 수명주기:** `desktop/tools/preload-build.cjs`가 `desktop/src/preload/companion-filter.generated.cjs`를 생성해 `window.synkFilter` 하나와 명세 허용 함수만 노출한다. 회원이나 세대가 바뀌면 수명주기 버스가 곁창을 닫고(`session.onClosing` 알림) 메모리 칸을 비운다. 로그인한 회원만 열 수 있다.
- **등록 명세에 적는 값** (칸 이름은 마스터 [5-3절](솔리오_통합합류_마스터설계_20261209.md#5-3-등록부와-등록-명세)과 5-7절, 값의 정확한 모양은 0단계 합류 틀을 따른다)

| 명세 칸 | Filter 값 |
|---|---|
| `key`, `form` | `filter`, `companion` |
| `compartments` | `personal`만 |
| `service(ctx)` | `desktop/src/filter-storage.cjs`의 Filter 서비스. `call`의 저장 동작, 목표 읽기 중계(`ctx`의 모티프 포트), 수명 함수 |
| `lifecycle` | 수명 함수 넷 `accountChanged`, `wipeVolatile`, `quit`, `wipeStored`(마스터 v0.6 5-2절), `eager: false` |
| `storage` | 뿌리 `Filter`(`userData/Filter/m-<memberHash>/personal/`, 소리 캐시 포함). `wipeStored(scope)`는 서비스 없이 이 뿌리의 회원 폴더를 삭제 대기 이름으로 바꾼 뒤 지운다(마스터 5-1절) |
| `menu` | 커스텀 「작업 흐름」 묶음, `Ctrl+K` 「오늘 3건 고르기」, 찾기 낱말 6개(아래 입구) |
| `relay.sends` | `task`(Think로): 받은 작업 표를 물려받고, 직접 쓴 글은 `work_strength`에 제3자 「아직 모름」. `signal`(Calm으로): `daily_taste`, 제3자 아님(마스터 3-2절 보내는 곳별 기본값 표) |
| `relay.accepts` | 없음. Filter는 우편을 받지 않는다 |
| `motif` | `readGoals`만. 쓰기 없음 |
| `egress` | 다듬기(목적 「교정, 요약, 생성」, 조각 배열과 엄격 되살림, 2.5절), 낭독(새 목적, 4.2절 요청), 링크 메타 읽기(바깥 읽기 갈래) |
| `windows` | 위 1~4. 다리는 `relay`, `ai.run`, `call`, `web.read`, `link.open`이고 계정에 묶인다. 권한 요청은 없고 바깥 링크는 `link.open`으로만 연다 |

- **입구:** 등록 명세 `menu`로 커스텀 목록 **`작업 흐름` 묶음**(마스터 2-5절 배치표 확정)에 `filter` 키를 올린다(설명 `쏟아지는 링크 가운데 지금 목표에 필요한 세 건만 남깁니다.`). `Ctrl+K` 찾기 「작업 흐름」 구역에 「오늘 3건 고르기(Filter)」로 뜨며 찾기 낱말은 `filter`, `필터`, `뉴스`, `링크`, `브리핑`, `정보`다. 커스텀 키 목록과 상한은 `preload-build.cjs`가 등록부에서 자동 생성한다. 트레이의 아침 알림은 마스터 2-5절이 Filter 2단계에서 따로 정하라고 남긴 자리라, 2단계 상세 설계 때 정한다.
- **카드의 「이어 하기」:** 마스터 3-5절대로 곁창은 복사 단추 대신 「이어 하기」를 쓴다. PC 곁창에서는 카드 끝에 「이어 하기」 단추 하나만 두고, 누르면 지금 보낼 수 있는 곳만 보이는 시트가 뜬다(6단계에는 Think와 Calm, 7단계부터 일감 확인). 웹의 `90초 생각 정리로 넘기기`와 `할 일 문장 복사`는 PC에서 이 단추 하나로 바뀐다.

### 3.2 모티프 집중 목표 읽기 (2단계, 쟁점 4 확정: 모티프가 정본)

- 지금 모티프에는 목표 최대 3개를 담는 칸이 없다. 쟁점 4가 모티프 정본으로 확정되었으므로 모티프 판에 `focus_goals`(최대 3개, `personal` 칸, 민감도 꼬리표) 추가를 요청한다.
- **모티프 포트 경계 (마스터 4-1절 정합):** Filter는 `solio-motif-desktop.cjs`를 직접 부르지 않고, 등록부가 넘겨주는 **모티프 포트(`desktop/src/motif-port.cjs`)의 `readGoals({ workId })`**(읽기 전용)만 부른다.
  - 허용 범위: `personal` 칸 작업 표만, 최대 3줄, `daily_taste`와 `work_strength` 등급만 돌려받는다. 민감 목표(`sensitive_raw`)나 모티프 쓰기 권한은 Filter 포트에 열지 않는다(마스터 4-1절 제품별 범위: Filter 쓰기 없음).
  - 목표 수정 흐름: 1단계 웹에서는 Filter 안에 `focus_goals`와 같은 모양으로 목표를 저장해 두고, 2단계 PC 곁창에서는 페이지가 `call({ workId, verb: 'motif.read-goals' })`를 부르면 Filter 서비스가 등록부에서 받은 모티프 포트의 `readGoals`를 대신 불러 읽어 온다. 목표를 바꿀 때는 「내 모티프」 화면에서 고치도록 안내하고, 1단계 웹 목표가 있으면 사용자가 확인해 모티프에 옮겨 적는다. Filter가 대신 쓰는 길은 없다.
  - 목표 판본: 포트는 목표 글만 돌려주고 모티프의 세대 값(`wipeEpoch`)은 내주지 않는다. 그래서 `goalVersion`은 Filter가 목표 글의 해시로 만들고, 목표 글이 바뀌면 2.3절 9번대로 옛 판본 사건을 재생에서 뺀다. 포트가 성공 응답으로 빈 목록을 돌려주면(모티프에서 목표를 지웠을 때) 옛 해시에 묶인 학습도 버린다.
- Filter의 피드백 사건은 읽은 글 목록에 가까운 자료라 모티프로 보내지 않는다. 모티프에서 사용자가 막아 둔 주제(L2 금지선)는 마스터 [4-1절](솔리오_통합합류_마스터설계_20261209.md#4-1-모티프-포트) 포트의 Filter 범위(`readGoals`)에 없으므로, 모티프 판이 포트 범위를 넓혀 준 뒤에만 기기 안에서 제외 낱말로 읽고 원문은 어디로도 내보내지 않는다(4.2절 요청).

### 3.3 Solio Pick 취향 기준표 읽기 (2단계)

- 읽는 길: Pick 등록 명세(`pick.manifest.cjs`)의 `provides.style`을 Filter 곁창 다리 `window.synkFilter.call({ workId, verb: 'pick.style' })`로 읽기 전용 조회한다. Pick은 `self` 범위(`copy_tone`, `reply_voice` 도메인의 `adopt`, `avoid` 규칙)에서 추린 문체 손잡이 3개(`copyTone`, `charBucket`, `bulletBucket`)만 돌려주고 원본 기준표나 `client_<projectId>` 자료는 넘기지 않는다.
- 쓰는 곳은 카드와 대본의 문체 손잡이뿐이다. `concise`는 짧은 틀, `warm`은 부드러운 틀, `direct`는 단정한 틀, `formal`은 격식 틀을 고른다. `charBucket: short`가 채택이면 대본 목표를 150초(하한 120초)로 줄이고, `bulletBucket: none`이 채택이면 사실 줄을 문장으로 잇는다.
- Filter는 Pick에 아무것도 쓰지 않는다.
- 이 제공은 마스터 [5-3절](솔리오_통합합류_마스터설계_20261209.md#5-3-등록부와-등록-명세) 명세 예시에 Pick의 `provides`(`style`을 Filter 곁창에)로 이미 적혀 있다. 기준표가 비었거나, 답이 없거나, Pick이 꺼져 있으면 기본 틀(`concise`)로 둔다.

### 3.4 Think로 넘기기 (`90초 생각 정리로 넘기기`) 및 Calm 열기

- **웹 1단계 (무흔적 복사 기본 + Think 수신 개통 후 Opt-in 전용 `synk.handoff.v1`):**
  - **공용 PC 무흔적 및 미배포 빈 탭 방지:** **기본 순수 메모리 모드(`persistLocal: false`)와 Think 수신 증분 미배포 기간(`ENABLE_THINK_HANDOFF = false`)에는 `localStorage['synk.handoff.v1']`에 절대 기록하지 않는다!** 이 상태에서는 `90초 생각 정리로 넘기기` 단추가 Think에 바로 붙여 넣을 정리 문구(제목·왜·사실·출처)를 클립보드에 복사하고 안내(`정리할 내용을 복사했습니다. Think에서 바로 붙여 넣어 주세요.`)를 띄워 공용 PC 디스크 잔류와 미수신 빈 탭 문제를 원천 차단한다.
  - **Think 수신 개통 후 개인 기기 Opt-in(`persistLocal: true` + `ENABLE_THINK_HANDOFF = true`) 공용 넘김 칸 `synk.handoff.v1`:** 사용자가 단추를 직접 누를 때만 Filter가 아래 1회용 꾸러미(대기 3개까지, UTF-8 **2KB 상한 강제**, 10분 만료, **`sensitive_raw`는 넘김 차단, `thirdParty`는 카드 실제 불리언 값을 그대로 전달해 제3자 글 세탁 금지!**)를 **공용 Web Locks `navigator.locks.request('synk.handoff.v1.write', ...)`** 안에서 기록하고 `https://synk.im/think/#from=filter&h=<handoffId>`를 새 탭으로 연다(주소에는 불투명 번호만 있고 내용 0). **팝업 차단(`window.open === null`) 시 방금 쓴 `handoffId`를 즉시 롤백 삭제**하고 복사 폴백으로 안내한다. `sources`는 최대 1건(주소 없는 `text` 카드는 `[]`)이며 **URL이 512자를 넘으면 절대 중간 절단하지 않고 `{ url: null, siteName, urlOmittedTooLong: true }`로 안전 생략**해 깨진 주소와 2KB 초과를 함께 막는다. Filter·Think 어느 쪽이 열리든 시작 시 만료(`expiresAt < now`) 항목을 공용 락 안에서 자동 청소하고, `기록 모두 지우기`·로그아웃·계정 전환 시 Filter가 공용 락 안에서 `source: 'filter' && subjectId === 현재주체` 항목을 즉시 삭제하며, **수신 측(Think)은 `v`, `handoffId`, `expiresAt`, `thirdParty`뿐 아니라 `subjectId === 현재주체` 일치를 필수 검증**(불일치·만료 시 미노출·즉시 폐기)해 1회 꺼내고 지운다.

```json
{
  "v": 1,
  "source": "filter",
  "kind": "filter_card",
  "handoffId": "h_<16진수 12자리>",
  "subjectId": "소유 주체 ID",
  "createdAt": "ISO",
  "expiresAt": "createdAt + 10분",
  "compartmentId": "personal",
  "topic": "카드 제목, 80자",
  "why": "왜 남겼나, 90자",
  "facts": ["사실, 60자", "사실, 60자"],
  "sources": [{ "url": "https 주소(512자 초과 시 null 생략)", "siteName": "출처 이름", "urlOmittedTooLong": false }],
  "suggestedPreset": "새 기획 세우기 또는 어려운 결정 내리기 또는 자유 정리",
  "sensitivity": "daily_taste | work_strength | sensitive_derived",
  "thirdParty": true
}
```

- **PC 2단계 (마스터 3절 이어 하기 버스 `relay` 통일):** 회원별 영구 파티션 공유(`persist:synk-shift-*`)와 전용 IPC(`synk:filter-handoff-think`)는 쓰지 않는다. Filter 곁창이 `window.synkFilter.relay.offer({ workId, to: 'think', kind: 'task', title, summary, body: { line, note }, source, raise })`를 부르면, 메인 `relay` 중개자가 작업 표(`personal`, `self`, 확정 등급과 제3자 표시)와 R1~R6(꺼낼 때 R9)를 확인한 뒤 RAM 우편함(받는 곳마다 3건, 전체 20건, 10분 만료)에 넣고 Think 곁창을 열어 `take(relayId)`로 한 번만 전달한다. 카드에서 우편 칸은 마스터 [3-2절](솔리오_통합합류_마스터설계_20261209.md#3-2-작업-표와-공통-페이로드) 상한대로 채운다: `title`은 카드 제목(80자), `summary`는 왜 줄과 사실 두 줄(400자 안), `body.line`은 오늘 할 일 줄(200자 안), `body.note`는 출처 이름과 목표 표시 이름(2,000자 안), `source`는 원문이 https일 때만 `{kind: 'url', url}`이다. 원 항목이 `thirdParty: true`인 카드(「내가 직접 쓴 메모」로 고르지 않은 붙여 넣은 글)는 `raise: {thirdParty: true}`를 싣는다. 미리 고른 상황(웹 꾸러미의 `suggestedPreset`)은 기회가 `새 기획 세우기`, 변화가 `어려운 결정 내리기`, 근거가 `자유 정리`다. 우편 v1에는 상황 칸이 없으므로 PC에서는 이 값을 넘기지 않고 Think가 고른다. 또한 마스터 3-1절(어디서든 → Calm)에 따라 자료 없이 휴식 창을 여는 `to: 'calm'`(`kind: 'signal'`, 기본 등급 `daily_taste`, 제3자 아님)을 `relay.sends`에 함께 선언한다.
- Think 쪽 `relay` 받기는 마스터 로드맵 3단계에서 열리고, `Filter → Think` 경로는 6단계에서 열린다. 다만 Think 명세의 `relay.accepts`에 Filter가 보내는 `task`를 받는 동작(마스터 [3-1절](솔리오_통합합류_마스터설계_20261209.md#3-1-흐름과-허용-경로표) 표의 「생각 카드 첫 칸을 채운다」, `personal` 칸)이 있어야 열리므로 Think 판에 요청한다(4.2절).

### 3.5 솔리오 일감으로 넘기기 (마스터 7단계 개통, 그전까지 오늘 3건 목록 유지)

- 마스터 설계 3-1절과 6-2절 확정에 따라, 기존 일감 확인은 7단계 전까지 칸 구분 없는 회원 단위(`company` 칸 자료)이고 Filter는 `personal` 전용이다. 따라서 **마스터 6단계(Filter 2단계 곁창 첫 합류)에서는 `Filter → 일감 확인` 경로를 닫아 두고(`RELAY_ROUTE`)**, 전용 IPC `synk:filter-todo-add`와 `solio-queue.mjs` 직접 수정은 두지 않는다. 그때까지 PC 곁창의 할 일은 Filter 안 오늘 3건 목록에 남는다. 곁창은 복사 단추 대신 「이어 하기」를 쓰므로(마스터 3-5절) `할 일 문장 복사`는 웹에만 두고, 「이어 하기」 시트는 6단계에 일감 확인을 보이지 않는다.
- **마스터 7단계 개통:** 일감 확인이 명세로 옮겨지며 `personal` 칸이 분리된 뒤, 공용 `window.synkFilter.relay.offer({ workId, to: <일감 확인 명세의 키>, kind: 'task', ... })` 바로 반영 경로(`{ ok, duplicate, undo? }`, 30초 되돌리기 `relay.undo(handle)`, 멱등 저장)로 연다.
- 웹 1단계에는 `할 일 문장 복사` 단추를 둔다.

### 3.6 SYNK Shield 연동 지점

- 순서: 입력, `guardUrl`(로컬 규칙), Shield 판정(2단계 PC), 링크 읽기, 거름. 판정이 `block`이면 서버든 PC든 그 주소를 한 번도 요청하지 않는다.
- 1단계 웹: Shield가 없으므로 로컬 규칙(`guardUrl`)만 쓴다. 로컬 규칙은 Wave B 2단계 피싱 규칙(호모그래프, 유사 브랜드 편집 거리, 단축 주소)의 부분집합으로 맞춘다.
- 2단계 PC (마스터 4-3절, 5단계 Shield 이후 6단계 Filter):
  - **링크 메타 읽기 (`web.read`):** 게이트웨이 바깥 읽기 갈래가 본체 안에서 `shield-bridge` URL 규칙을 자동으로 거친다. Shield 1단계(5단계)가 늦으면 바깥 읽기 갈래가 열리지 않으므로, Filter 곁창은 자동 수집과 링크 읽기 없이 드롭존(붙여 넣은 글)만으로 먼저 합류한다.
  - **화면 사전 표시 (`call`의 `shield.check-urls`):** 네트워크 없는 본체 호출로 Shield의 주소 판정(마스터 [4-3절](솔리오_통합합류_마스터설계_20261209.md#4-3-shield와-잇는-자리)의 `shieldUrls`)에 최대 50개 URL 판정을 묻는다(300ms 안에 답이 없거나 Shield가 꺼져 있으면 로컬 `guardUrl` 결과 유지). Shield 명세가 이 판정을 Filter 곁창의 `call`에 내주도록 Shield 판에 요청한다(4.2절).
- 주소 평판을 묻기 위해 외부 서비스로 주소를 보내지 않는다. Shield의 외부 송신 0 원칙과 같다.

### 3.7 2단계 곁창 다리와 공용 채널 표 (마스터 3-5절 및 5-4절 규약)

제품 전용 `synk:filter-*` 채널을 새로 만들지 않고, 곁창 공장 공용 채널(`synk:companion-*`)과 `window.synkFilter` 생성 preload만 쓴다. 어느 곁창의 호출인지와 `compartmentId: 'personal'`은 페이지 인자가 아니라 보낸 `webContents`의 창 기록 네 겹 확인과 `workId` 작업 표에서 메인이 직접 결정하며, 모든 처리기는 `accountCall`과 계정 세대 대조, 입력 크기와 초당 횟수 상한을 거친다.

| `window.synkFilter` 함수 | 공용 IPC 채널 | 인자와 허용 동작 | 경계 |
|---|---|---|---|
| `relay.offer` | `synk:companion-relay-offer` | `{ workId, to, kind, title, summary, body, source, raise }` | 6단계 `to: 'think'`(`task`), `to: 'calm'`(`signal`, `daily_taste`, 자료 없음). 일감 확인(`to`는 그 명세의 키)은 7단계 일감 `personal` 칸 분리 뒤 개통. 창 전체 확정값과 R1~R6(꺼낼 때 R9) 적용 |
| `relay.undo` | `synk:companion-relay-undo` | `{ handle }` | 7단계 일감 바로 반영 30초 되돌리기 전용 |
| `ai.run` | `synk:companion-ai-run` | `{ workId, destination, purpose, payload }` | 게이트웨이 AI 갈래. 상위 3건 특징 꾸러미 다듬기(URL 재수신 없음, 카드 셋을 조각 배열로 보내고 엄격 되살림, 2.5절) 및 2단계 Chirp 3 HD 오디오 생성 호출(로컬 캐시 저장 후 스킴 재생, 낭독 목적과 캐시 서빙은 합류 틀 요청). 원자 원가 상한, 민감·제3자 차단 강제 |
| `call` | `synk:companion-call` | `{ workId, verb, input }` — 허용 `verb`: `motif.read-goals`, `pick.style`, `shield.check-urls`, `storage.load`, `storage.save`, `storage.wipe` (2단계 확장 시 로컬 PDF `pickId` 추출 추가) | 네트워크 0. `workId`에서 `personal` 고정. `storage.save`는 디스크 쓰기 전 메모리 단계에서 R3 검사 후 세대·삭제 잠금 확인 뒤 메인 `userData/Filter/m-<memberHash>/personal/` 원자 쓰기 |
| `web.read` | `synk:companion-web-read` | `{ workId, url }` | 게이트웨이 바깥 읽기 갈래(Shield URL 규칙, SSRF, 매 홉·canonicalUrl URL PII/토큰/1회성 주소 차단, 512KB, 3홉, 8초, 쿠키 없음). 메타 태그만 반환, 본문 미반환(본문 특징 꾸러미는 합류 틀 요청, 2.1절). 마스터 5단계부터. 2단계 자동 피드는 RSS/Atom 허용 형식 추가 |
| `link.open` | `synk:companion-link-open` | `{ workId, url }` | 게이트웨이 링크 열기 판정(창 전체 확정값, `https`, 사용자 정보 금지, 푼 URL 전체 PII 검사) 통과 후 확인 창에서 사람이 눌러야 기본 브라우저 열기. 마스터 4단계부터이고, 그 전에는 원문 주소를 글로만 보인다 |
| `session.onClosing` | `synk:companion-closing` (알림) | 콜백 | 회원·세대 바뀜 또는 창 비우기 직전 메모리 초안 정리 알림 |

Filter 곁창은 다른 제품으로부터 우편을 받지 않으므로(`relay.accepts` 없음) `relay.pending`, `relay.take`, `relay.onArrived`는 Filter 생성 preload에 넣지 않는다.

---

## 4. 파일 소유권과 변경 범위

### 4.1 1단계 (독립 웹앱·신규 서버 + 기존 공개·계정 탈퇴 훅 최소 배선 3곳)

| 파일 | 책임 |
|---|---|
| `experiences/synk-filter/index.html`, `app.css`, `app.mjs` | 화면(목표 칸, 드롭존, 결과 머리줄, 카드, 버림함, 대본 펼침), 확정 문구만 씀, 그리기도 3장으로 자름, 외부에서 읽은 제목과 출처 이름은 `textContent`로만 그림, 원문 링크는 `https`만 `noopener noreferrer`로 엶, CSP(`default-src 'self'`, 웹판 `connect-src`는 무쿠키 메타 호스트와 Filter API만, PC 곁창은 공장이 `connect-src 'none'` 헤더 강제) |
| `core/intake.mjs` | 나누기, 주소 정규화, `sourceKey` 산출, 목표·항목 공통 저장 전 개인정보 비식별 가림 및 `thirdParty`/`sensitive_raw` 판정, 하루·세션 상한 |
| `core/url-guard.mjs` | `guardUrl`(순수 동기 1차: 스킴, 포트, IP, URL PII/토큰/비공개 경로/끝 동작 세그먼트 최우선 차단, 유사 도메인 `caution`, 호스트 유무별 9종 일괄 마스킹), `mergeVerdict` |
| `core/extract.mjs` | 특징 꾸러미 추출 (`firstPos` 없는 상위 120낱말 다중 `zones`, `lede ≤ min(160, 15%)`·`ledeSimHash`, `promoFlags`, 250자 이상 15% 이내 짧은 사실 3개 각 60자, `sensitivity` 반환, 고위험 필터, `meta_only`/`nosnippet`/단문 본문 미추출 — 서버·PC·브라우저 공용) |
| `core/dedupe.mjs` | 2.2절 (완전 연결 클러스터·`ledeSimHash`, 기존 피드백·`wasMainToday` 최우선 대표, 전날 `seen` 고리, `youtube`/`meta_only`/`nosnippet` 본문 LQ 면제, `drops`도 `scoreTerms`/`cardPreview` 보존) |
| `core/relevance-scorer.mjs` | 2.3절 채점(`G_base` 위험 바닥선, 120낱말 다중 `zones` 합산, `coTerms` 32개)과 사건 로그 결정적 재생(`applyFeedback`, 내용 해시 `goalVersion`, `rate_capped` `applied: false`, 전용 예외/분리 쌍 배열) |
| `core/cap3-selector.mjs` | 2.4절, 살리기(`user_discard` 되돌리기 분기·복수 목표 `G=0` 선택·출처 2장 제한·`pinnedByUser`), `pending` 포함 집합 분할 불변식 |
| `core/brief-script.mjs` | 2.5절 카드(0~2줄 사실·`none` 종류)와 대본(`N = D + K`, 최대 1,000음절/182초), `idempotencyKey` 포함 특징 꾸러미 다듬기·Fact-Lock 검사 |
| `core/budget.mjs`, `core/egress.mjs` | 원가 표시·단일 출구(웹은 호스트 분산 소배치·분당 한도 2회 백오프 재시도·전 배치 세대 펜스·무쿠키 메타 페처, PC 곁창은 `window.synkFilter.ai.run`과 `web.read`로 분기) |
| `core/storage.mjs` | 2.6절 (웹은 순수 메모리 기본 + `localStorage` Opt-in·Web Locks 단일 번들·`anonSubjectId`·저장 전 R3 검사·로그아웃 체크박스, PC 곁창은 `window.synkFilter.call` 메인 저장) |
| `core/copy.mjs` | `FILTER_COPY` 확정 문구표와 오류·사유 문구 전체 매핑 |
| `core/handoff.mjs` | 웹 기본 복사 폴백 및 Think 수신 개통 후 Opt-in 공용 Web Locks `synk.handoff.v1`(팝업 차단 롤백·URL 미절단 생략·`thirdParty` 유지·`sensitive_raw` 차단), PC 곁창 `relay.offer` 분기와 우편 칸 채우기, 웹의 할 일 문장 복사 |
| `packages/synk-pii-rules/index.mjs` | `solio-mentor-model.mjs` 9종 규칙 공용 순수 ESM(서버 함수는 직접 부르고 화면과 PC 곁창은 `vendor/` 사본으로 쓴다, 기존 파일 수정 없이 동등성 시험으로 100% 일치 강제) |
| `vendor/synk-pii-rules.mjs`, `vendor/proof/fact-lock.mjs`, `vendor/proof/segments.mjs`, `vendor/proof/slop-rules.mjs` | 공용 규칙 패키지와 Proof 1단계 원본의 바이트 그대로 사본(2.1절, 2.5절). 화면과 PC 곁창은 이 사본을 불러오고, 고치지 않으며 원본과 대조 시험을 둔다 |
| `assets/fonts/`, `manifest.webmanifest`, `qa/serve.mjs`, `qa/verify.mjs` | 자립 글꼴, 실기 검증 (Calm `qa` 꼴) |
| 서버 `filter-fetch`(무쿠키 호스트 `POST /filter/meta`·`/filter/meta-token`, `max-instances=1`·VPC 없음·AI 키/로그인 세션 없음·6초 호스트 대기열·HMAC 호스트 해시), 다듬기 관문(`POST /filter/refine`, URL 미수신·Origin+커스텀 헤더 CSRF 방어·`idempotencyKey`·원자 원가 장부), 비식별 지표 종점(`POST /filter/metrics`, IP 상한·`eventId` 멱등) | 2.1절, 2.5절, 2.6절 계약 및 Cloud Run 배치 설정 매니페스트 |
| 기존 최소 배선 3곳 | ① 기존 계정 탈퇴 핸들러(`POST /account/delete`) → 다듬기 관문 DB `memberHash` 삭제 훅 호출 1줄(호출 소유자: Filter 서버 구현 세션, 통합 시험 포함), ② `tools/공개.js` `/filter/` 공개 대상 등록, ③ `site-visit-scope*.json` `/filter/` 방문 측정 경로 등록 |
| `tests/synk-filter-core.test.mjs`, `tests/synk-filter-guard.test.mjs`, `tests/synk-filter-server.test.mjs`, `tests/synk-filter-static.test.mjs`, `tests/fixtures/synk-filter/set30.json` | 6절 시험 |

### 4.2 2단계 (마스터 로드맵 6단계 합류 — 공유 파일 본문 수정 0줄)

| 구분 | 파일 | 바꾸는 것 |
|---|---|---|
| 새 파일 | `desktop/src/products/filter.manifest.cjs` | 등록 명세(곁창 명세 `synk-companion://filter/`, `compartments: ['personal']`, `menu` 작업 흐름, `relay.sends`, `motif` `readGoals`, `egress`, 수명 함수 넷과 서비스 없이 도는 `wipeStored`) |
| 새 파일 | `desktop/src/filter-storage.cjs` | 메인 `userData/Filter/m-<memberHash>/personal/` 원자 저장, R3 신원 번호 차단, 세대·삭제 잠금 검증, 통째 삭제 |
| 목록 1줄 및 생성본 | `desktop/src/products/index.cjs` 및 `desktop/tools/preload-build.cjs` 생성본 | 등록부 목록 1줄 추가, `companion-filter.generated.cjs`와 커스텀 키 생성본 자동 생성(`main.cjs`, `preload.cjs`, `orb-face.mjs` 본문 수정 없음) |
| 새 파일 | `experiences/synk-filter/core/brief-audio.mjs`, 서버 보이스 함수, 피드 수거 함수 | 2단계 Chirp 3 HD 오디오 재생기와 자동 피드·PDF 읽기 |
| 새 시험 | `desktop/tests/filter-companion.test.cjs` | 곁창 공장 보안(네트워크 0, WebRTC 차단, 메모리 칸), `personal` 칸 고정, 공용 다리 허용표, `Filter → Think` relay, 6단계 `Filter → 일감` 거절, 메인 원자 저장과 `wipeStored` |
| 다른 판에 요청 | 아래 요청표 | 이 문서는 다른 판과 마스터 설계 원문을 고치지 않는다 |

**다른 판에 요청할 것** (v0.7 origin 코드 대조로 정리)

| 받을 곳 | 요청 | 필요한 때 |
|---|---|---|
| 모티프 판 | `focus_goals`(최대 3개, `personal` 칸, 민감도 꼬리표, 할 수 있으면 열쇠말과 빼는 낱말 칸)와 「내 모티프」의 목표 고치기 화면. 포트의 Filter 범위(`readGoals`)는 마스터 6단계에 더한다. L2 금지선까지 읽으려면 포트 범위를 넓혀야 하므로 따로 묻는다(3.2절) | Filter 2단계 착수 전 |
| Think 판 | 웹: `synk.handoff.v1` 받기(3.4절). PC: Think 명세 `relay.accepts`에 Filter의 `task`를 받는 동작 | 웹은 Think 판 증분 때(그 전까지 Filter는 복사로 넘긴다), PC는 마스터 6단계 전 |
| Proof 판 | 사실 잠금 방향 목록에 기간 낱말(`연장`, `단축`, `앞당김`, `늦춤`) 넣기. 넣으면 Filter 쪽 따로 검사를 지운다(2.5절) | Filter 1단계 구현 무렵 |
| Shield 판 | 주소 판정(`shieldUrls`)을 Filter 곁창의 `call`에 내주기와 바깥 읽기 갈래가 거칠 URL 규칙(3.6절) | 마스터 5단계 |
| 합류 틀 담당 | ① 게이트웨이 목적별 정책표에 「낭독」 줄(가리는 대신 거르고 되살림 없음, 2.5절) ② 곁창 공장이 `userData` 소리 캐시를 `synk-companion://filter/audio/`로 내주는 명세 선택지(2.5절) ③ 바깥 읽기 갈래가 본문으로 특징 꾸러미를 만들어 주고 본문은 버리는 선택지(2.1절) ④ 주소 문자열만 나가는 `web.read`와 `link.open`을 창 전체 제3자 표시와 따로 판정하는 안(주소의 개인정보와 토큰은 URL 규칙이 이미 막는다, 2.1절) | 마스터 4단계와 5단계 |
| 솔리오 멘토 기능 담당 | 멘토 모델(`solio-mentor-model.mjs`)이 `packages/synk-pii-rules`를 다시 내보내게 바꾸기. 그 전까지는 대조 시험으로 맞춘다(2.1절) | 패키지가 생길 때 |
| 마스터 7단계 | 일감 `personal` 칸을 나눈 뒤 `Filter → 일감` 개통(3.5절) | 7단계 |

뉴스레터 전달 주소는 받은 메일에서 제목, 링크, 보낸 매체 이름만 남기고 본문은 특징 추출 뒤 바로 버리는 조건으로 2단계에 둔다. 메일을 받을 서버는 2단계 설계 때 정한다.

---

## 5. 확정 문구표와 디자인 바닥선

### 5.1 문구표

원칙은 담백한 사람 한국어(~합니다, 명사형)이고, 가운뎃점, 줄표, 빗금, 느낌표, AI 상투구를 쓰지 않으며, 읽는 사람이 얻는 것을 평범한 말로 적는다. 출처 칸의 `05 계승`은 준비서 문장 그대로, `05 보정`은 규칙에 맞게 고친 것, `네온 확정`은 [운영 원칙](../../AI_운영원칙.md#역할)에 따라 네온이 직접 검토하고 확정한 마이크로카피다. 3사 검토에서 카본 문구 검수까지 통과한 뒤 `core/copy.mjs`에 고정하고 구현 워커는 그 뒤로 바꾸지 않는다.

| 자리 | 문구 | 출처 |
|---|---|---|
| 첫 화면 제목 (넣기 전) | `오늘 안 읽어도 될 글부터 먼저 걸러 냅니다.` | 네온 확정 (1건 입력 시 90% 과장 해소) |
| 보조 설명 | `링크와 자료를 던져 두면, 지금 내 목표에 꼭 필요한 세 가지만 한 장 카드와 3분 브리핑으로 남깁니다.` | 05 계승 |
| 결과 머리줄 | `오늘 {N}건 중 {D}건을 걸러 내고, 지금 결정에 필요한 {K}건만 남겼습니다.` | 05 계승 (숫자는 실제 값, N은 읽은 글만 세어 늘 N = D + K, K가 0이면 빈 결과 문구로 바꿈) |
| 버림함 요약 | `중복이거나 이미 본 글 {a}건, 광고와 낚시성 글 {b}건, 목표와 관계가 적은 글 {c}건` (큰 묶음 셋까지) | 05 보정 |
| 주요 단추 | `자료 던져 넣기`, `3분 브리핑 듣기`, `걸러 낸 목록 보기`, `다음엔 이런 글 버리기`, `90초 생각 정리로 넘기기` | 05 계승 |
| 추가 단추 | `유용함`, `살리기`, `오늘 일감에 추가`(7단계 개통) | 05 2~4절 계승 |
| 추가 단추 | `3분 브리핑 보기`(1단계), `목표 고치기`, `내 모티프에서 목표 고치기`(2단계), `원문 열기`, `이 카드와 바꾸기`, `할 일 문장 복사`, `기록 모두 지우기`, `더 보기` | 네온 확정 |
| 목표 칸 제목 | `지금 집중하는 목표를 세 개까지 적어 주세요.` | 네온 확정 |
| 목표 예시 | `솔리오 구독 전환 높이기`, `AI 영상 정책 변화 대응`, `개인 투자 리스크 관리` | 05 계승 |
| 드롭존 안내 | `링크, 유튜브 주소, 단톡방에서 복사한 글을 그대로 붙여 넣으세요.` | 네온 확정 |
| 읽는 중 | `링크 {n}건 읽는 중` | 네온 확정 |
| 카드 종류 | `바로 쓸 기회`, `미리 피할 변화`, `고민을 풀 근거`, `참고할 소식` | 네온 확정 (05 2절 + `none` 보강) |
| 왜 줄 틀 | `{목표}에 바로 쓸 수 있는 소식입니다.`<br>`{목표}에 영향을 줄 수 있는 변화입니다.`<br>`{목표} 고민에 근거가 되는 자료입니다.`<br>`{목표}와 관련해 참고할 만한 소식입니다.`<br>날짜 마디 `{날짜}까지 신청할 수 있습니다.`, `{날짜}부터 적용됩니다.` | 네온 확정 |
| 사실 없음 안내 | `출처 원문에서 자세한 내용을 확인해 주세요.`(링크) / `직접 붙여 넣은 글입니다.`(직접 붙여 넣은 글) | 네온 확정 |
| 오늘 할 일 6종 | `쓸지 말지 오늘 정해 보세요.`<br>`마감 전에 신청 조건을 확인해 보세요.`<br>`내 일에 닿는지 오늘 확인해 보세요.`<br>`적용되기 전에 바꿀 것을 정해 보세요.`<br>`지금 고민에 쓸 수 있는지 살펴보세요.`<br>`원문을 열어 핵심 숫자를 확인해 보세요.` | 네온 확정 |
| 묶음 이름 | `아깝게 밀린 글`, `지금 목표와 관계가 적은 글`, `중복이거나 이미 본 글`, `광고와 낚시성 글`, `직접 치운 글`, `읽지 못한 자료`, `열지 않은 링크` | 네온 확정 (05 3.3절 묶음 계승) |
| 버림 이유 한 줄 | `오늘 남긴 글보다 점수가 조금 낮았습니다.`(`over_cap_score`)<br>`같은 출처에서 이미 두 건을 골라 밀렸습니다.`(`over_cap_source`)<br>`비슷한 주제의 글이 이미 골라져 밀렸습니다.`(`over_cap_diversity`)<br>`더 중요한 새 글이 들어와 자리를 내주었습니다.`(`swapped_out`)<br>`다른 글을 살리면서 자리를 바꾸었습니다.`(`swapped_by_rescue`)<br>`처리 중 분류가 빠져 안전하게 여기로 옮겼습니다.`(`recovered`)<br>`지금 적은 목표와 닿는 내용이 없습니다.`(`off_goal`)<br>`목표와 닿기는 하지만 오늘 꼭 볼 만큼 급하거나 새롭지 않습니다.`(`low_score`)<br>`빼 달라고 적어 두신 낱말이 들어 있습니다.`(`excluded_term`)<br>`이미 넣은 같은 주소의 글입니다.`(`dup_url`)<br>`같은 소식을 다룬 글 {n}건 중 하나입니다.`(`dup_title`)<br>`{n}일 전에 본 소식과 같습니다.`(`seen_before`)<br>`광고 표시가 있는 글입니다.`(`promo_disclosure`)<br>`보도자료로 보이는 글입니다.`(`promo_wire`)<br>`제휴 링크로 연결되는 글입니다.`(`promo_affiliate`)<br>`제목만 부풀린 글로 보입니다.`(`lowq_clickbait`)<br>`제목에 비해 내용이 거의 없습니다.`(`lowq_thin`)<br>`직접 치운 글입니다.`(`user_discard`)<br>`링크를 열지 못했습니다. 본문을 붙여 넣으면 다시 거릅니다.`(`fetch_failed`)<br>`응답 시간이 길어 읽지 못했습니다. 본문을 붙여 넣으면 다시 거릅니다.`(`fetch_timeout`)<br>`읽기 한도에 닿아 지금은 읽지 못했습니다. 잠시 뒤 다시 넣거나 본문을 붙여 넣어 주세요.`(`rate_limited`)<br>`본문 내용이 비어 있어 읽지 못했습니다.`(`empty_text`)<br>`문서 크기가 너무 커서 읽지 못했습니다.`(`too_large`)<br>`지원하지 않는 주소 형식이라 열지 않았습니다.`(`scheme_blocked`)<br>`안전한 웹 포트가 아니라 열지 않았습니다.`(`port_blocked`)<br>`내부 네트워크 주소라 열지 않았습니다.`(`private_network`)<br>`로그인 정보가 주소에 들어 있어 열지 않았습니다.`(`credentials_in_url`)<br>`표준 형식이 아닌 숫자 주소라 열지 않았습니다.`(`nonstandard_ip`)<br>`개인정보나 인증 토큰이 주소에 들어 있어 열지 않았습니다.`(`url_pii_or_token`)<br>`누르면 바로 실행되는 위험 주소라 열지 않았습니다.`(`one_shot_action_url`)<br>`이동 경로가 안전하지 않아 중간에 멈췄습니다.`(`redirect_blocked`)<br>`위험 사이트 목록에 걸려 열지 않았습니다.`(`phishing_listed`) | 네온 확정 |
| 적은 결과 | `오늘은 남길 만한 글이 {K}건뿐입니다.` | 네온 확정 |
| 빈 결과 | `오늘은 지금 목표에 꼭 필요한 글이 없습니다. 걸러 낸 목록에서 직접 살릴 수 있습니다.`(버림함 > 0)<br>`읽을 수 있는 글이 없습니다. 링크를 확인하거나 본문을 붙여 넣어 주세요.`(버림함 0) | 네온 확정 |
| 합친 소식 | `같은 소식을 다룬 글 {n}건을 하나로 합쳤습니다.` | 네온 확정 |
| 살리기 고르기 | `오늘 카드는 세 장까지입니다. 바꿀 카드를 골라 주세요.`(3장 가득)<br>`같은 출처에서는 두 장까지 남길 수 있습니다. 바꿀 카드를 골라 주세요.`(출처 2장 상한)<br>`이 글을 어느 목표에 연결할까요?`(모든 목표와 일치 0일 때) | 네온 확정 |
| 직접 치운 뒤 | `카드 한 장을 치웠습니다. 걸러 낸 목록에서 다른 글을 살릴 수 있습니다.` | 네온 확정 |
| 목표 다시 적기 | `요즘 남긴 글을 자주 버리셨습니다. 목표를 다시 적어 볼까요?` | 네온 확정 |
| 대본 여는 말, 닫는 말, 어림 | `오늘 들어온 {N}건 가운데 {K}건만 골랐습니다.`<br>`나머지 {D}건은 걸러 낸 목록에 있습니다.`<br>`들으면 약 {M}분` | 네온 확정 |
| 설정·확인 문구 | `이 기기에 기록 남기기(공용 PC에서는 끄기)`, `내가 직접 쓴 메모`, `비식별 품질 지표 보내기`, `지금 적은 목표와 오늘 기록을 이 계정으로 가져올까요?`, `가져오기`, `그대로 두고 새로 시작`, `익명 기록 지우고 시작`, `이 기기 기록 함께 지우기`, `저장된 목표와 오늘 기록을 모두 지울까요?`, `이 브라우저에서는 탭을 닫으면 기록이 지워지는 임시 모드로만 동작합니다.`, `문장 다듬기는 SYNK 계정으로 로그인하면 쓸 수 있습니다.`, `정리할 내용을 복사했습니다. Think에서 바로 붙여 넣어 주세요.` | 네온 확정 |
| 기록 고지 | `원문 전체는 저장하지 않으며, 제목과 출처와 짧은 핵심 사실 요약만 남깁니다. 웹은 탭을 닫거나 이동하면 기록이 지워지며 원하시면 개인 기기에 남기기를 켤 수 있습니다.` | 네온 확정 |
| 링크 읽기 고지 (1단계 웹) | `링크는 제목과 핵심 특징을 뽑는 데만 SYNK 서버를 거치고, 본문은 추출 뒤 바로 지웁니다.` | 네온 확정 |
| 링크 읽기 고지 (2단계 PC) | `링크는 이 PC에서 직접 제목과 핵심 특징만 뽑고 본문은 남기지 않습니다.` | 네온 확정 |
| 다듬기 고지 (첫 사용) | `남긴 세 건의 제목, 출처, 카드 종류, 목표 이름, 짧은 사실 요약만 외부 AI로 다듬습니다. 민감한 목표나 다른 사람의 글은 보내지 않습니다.` | 네온 확정 |
| 주의 링크 | `잘 알려진 주소와 비슷하게 생긴 링크입니다. 열기 전에 주소를 확인해 주세요.` | 네온 확정 |
| 솔리오 목록 설명 (2단계) | `쏟아지는 링크 가운데 지금 목표에 필요한 세 건만 남깁니다.` | 네온 확정 |

**오류 문구 (`FILTER_COPY.errors`, 네온 확정)**

| 코드 | 문구 |
|---|---|
| `NO_GOALS` | `목표를 한 줄 이상 적으면 거르기를 시작합니다.` |
| `TOO_MANY_GOALS` | `목표는 세 개까지 둘 수 있습니다.` |
| `TOO_MANY_ITEMS` | `한 번에 50건까지 넣을 수 있습니다.` |
| `DAILY_LIMIT` | `오늘은 100건까지 넣을 수 있습니다. 나머지는 내일 넣어 주세요.` |
| `URL_BLOCKED` | `안전하지 않거나 개인정보가 든 링크라 열지 않았습니다.` |
| `URL_UNREADABLE` | `이 링크는 읽지 못했습니다. 본문을 붙여 넣으면 다시 거릅니다.` |
| `FETCH_RATE_LIMIT_MINUTE` | `링크를 한꺼번에 많이 읽어 잠시 뒤 자동으로 이어서 읽습니다.` |
| `FETCH_RATE_LIMIT_DAILY` | `오늘 링크 읽기 한도에 닿았습니다. 내일 이어서 넣거나 본문을 붙여 넣어 주세요.` |
| `BUDGET_DAILY_LIMIT` | `오늘 다듬기 한도를 다 써서 기본 문장으로 정리했습니다.` |
| `BUDGET_MONTHLY_LIMIT` | `이번 달 다듬기 한도를 다 써서 기본 문장으로 정리했습니다.` |
| `BUDGET_GLOBAL_LIMIT` | `오늘 서비스 전체 다듬기 한도에 닿아 기본 문장으로 정리했습니다.` |
| `BUDGET_AUDIO_LIMIT` | `오늘 오디오 브리핑 한도에 닿아 텍스트 대본으로 보여 드립니다.` |
| `SENSITIVE_BLOCKED` | `민감한 목표나 다른 사람의 글이 든 카드는 이 기기 안에서만 정리합니다.` |
| `EGRESS_BLOCKED` | `개인정보나 외부 전송이 제한된 내용이라 이 기기 안에서만 처리합니다.` |
| `RELAY_ROUTE` | `아직 연결되지 않은 작업 경로입니다. 할 일 문장을 복사해 사용해 주세요.` |
| `STORAGE_LOCKED` | `저장된 기록을 읽지 못해 지금은 보기만 할 수 있습니다. 기록 모두 지우기로 새로 시작할 수 있습니다.` |
| `AUTH_CHANGED` | `로그인 계정이 바뀌어 Filter 창을 닫았습니다.` |
| `ACCOUNT_SWITCHING` | `계정을 바꾸는 중입니다. 잠시 뒤 다시 눌러 주세요.` |
| `RELAY_EXPIRED` | `보낸 지 10분이 지나 내용이 지워졌습니다. 다시 보내 주세요.` |
| `VALUE` | `입력 형식을 확인한 뒤 다시 시도해 주세요.` (Pick과 같은 문장) |

**네온 확정을 기다리는 자리** (v0.7 코드 대조로 생긴 상태다. [운영 원칙](../../AI_운영원칙.md#역할)대로 문구는 네온이 정하고, 구현 워커는 이 표가 채워진 뒤 `core/copy.mjs`에 넣는다. 오른쪽 칸은 문구가 아니라 알려야 할 뜻이다)

| 자리 | 알려야 할 뜻 | 근거 |
|---|---|---|
| 붙여 넣기 고르기와 단추 둘 (2단계 PC) | 주소 밖 글도 함께 들어왔다. 링크만 넣으면 링크 읽기와 다듬기를 그대로 쓸 수 있다. 단추는 링크만 넣기와 모두 넣기 | 2.1절 |
| `MIXED_WINDOW` (2단계 PC) | 다른 사람 글이 섞인 창이라 링크 읽기와 다듬기를 멈추고 이 기기 안에서만 정리했다 | 2.1절 |
| 버림 이유 `egress_blocked` (2단계 PC) | 이 창에서는 링크를 읽을 수 없었다. 본문을 붙여 넣으면 이 기기 안에서 다시 거른다 | 2.1절 |
| `SIGN_IN_REQUIRED` (2단계 PC) | 로그인 상태를 확인하는 중이니 잠시 뒤 다시 누르면 된다 | 0.3절 |
| `RELAY_SENSITIVE` (2단계 PC, Think로 넘기기) | 신원 번호가 든 카드라 넘기지 않았다. 그 부분을 지운 뒤 다시 보내면 된다 | 마스터 3-6절 |
| 다듬기 막힘 (`EGRESS_GUARD_DOWN`, `EGRESS_BUSY`, `EGRESS_UNMASK_FAILED`, 2단계 PC) | 지금은 다듬기를 쓸 수 없어 기본 문장으로 정리했다 | 2.5절 (`EGRESS_BLOCKED`는 위 오류표에 있다) |
| 낭독만 실패 (2단계) | 이번 브리핑은 소리 없이 글로 보여 준다 | 2.5절 |

오류표의 `RELAY_ROUTE` 줄은 네온이 다시 봐 주어야 한다. 마스터 [3-6절](솔리오_통합합류_마스터설계_20261209.md#3-6-실패-동작과-화면-문구)은 이 코드를 화면에 띄우지 않고 「이어 하기」 시트가 갈 수 있는 곳만 보이게 하며, 곁창은 복사 단추 대신 「이어 하기」를 쓴다(마스터 3-5절, 이 문서 3.5절). 그래서 할 일 문장 복사를 권하는 지금 문장은 PC 곁창에서 쓰일 자리가 없다. 시트 밖 잘못에 대비한 문장으로 바꿀지 지울지는 네온이 정한다.

### 5.2 화면 구성 (대표 홈페이지 시안을 바닥선으로)

기준값은 [대표 시안](../../디자인/synk.im_두줄기_리디자인_20261208/시안/site/)이 불러오는 [`시안/base.css`](../../디자인/synk.im_두줄기_리디자인_20261208/시안/base.css)를 그대로 쓴다: `--ink #0a0a0a`, `--paper #fff`, `--line rgba(10,10,10,.14)`, `--soft #6b6b6b`, 한글 `SYNK Sans`(SUIT), 숫자와 영문 `Inter Tight`, 로고 `SYNK Latin`, 움직임 `cubic-bezier(.22,1,.36,1)`. PC 곁창도 같은 바닥선을 쓴다. 마스터 [2-1절](솔리오_통합합류_마스터설계_20261209.md#2-1-원칙) 6번대로 곁창은 Calm과 같은 형제 시각 언어를 따르되 이 바닥선 밑으로 내려가지 않는다.

**1440px (위 검정 띠와 아래 흰 띠를 교차)**

1. 검정 띠(입력): 왼쪽 위 `SYNK Filter` 글자 로고(SYNK Latin 700과 Inter Tight 300), 오른쪽에 `목표 고치기`, `기록 모두 지우기` 글자 단추. 그 아래 목표 세 줄을 `01`, `02`, `03` 번호(Inter Tight 600)와 SUIT 500 20px로 보인다. 이어 드롭존은 1px 흰 헤어라인 사각, 최소 높이 168px, 안쪽 안내는 SUIT 300 18px이고, 오른쪽 아래에 하나뿐인 주 단추 `자료 던져 넣기`(흰 바탕 검정 글자 알약, 시안 `.btn`과 같은 꼴)가 있다.
2. 흰 띠(결과) 머리줄: `오늘 47건 중 44건을 걸러 내고,`는 SUIT 300, `지금 결정에 필요한 3건만 남겼습니다.`는 SUIT 700으로 쓰고 크기 clamp(30px, 3.6vw, 52px), 자간 −0.04em, 숫자는 Inter Tight다. 오른쪽 끝에 `3분 브리핑 보기`.
3. 오늘의 카드: 상자 없이 1px 헤어라인으로 나눈 세 줄이다. 줄마다 왼쪽 120px 열에 번호(Inter Tight 700 15px)와 종류(SUIT 600 13px, `--soft`), 오른쪽 최대 720px 열에 제목(SUIT 700 26px, −0.035em), 왜 줄(SUIT 500 17px), 사실 두 줄(SUIT 400 16px, 줄 끝에 출처 이름과 `↗`), 오늘 할 일 줄과 행동 단추(검정 1px 테두리 사각), 맨 아래 `유용함`, `다음엔 이런 글 버리기`(글자 단추, `--soft`)가 있다.
4. 안심 버림함: 헤어라인 한 줄에 `걸러 낸 목록 보기 44건`과 열림 표시가 있다. 펼치면 묶음 머리(SUIT 600 15px와 Inter Tight 개수)와 줄(제목 SUIT 500 15px, 이유 SUIT 400 13px `--soft`, 오른쪽 `살리기`)이 보인다.
5. 바닥 줄: 기록 고지 한 줄과 `기록 모두 지우기`.

**390px**

- 같은 차례의 한 단, 좌우 20px. 드롭존 최소 140px, 주 단추는 가로를 꽉 채운다. 카드의 번호와 종류는 제목 위 한 줄로 올라가고 행동 단추는 세로로 쌓는다. 버림함 줄 높이는 44px 이상이고 가로 넘침은 0이다.

**2단계 재생기:** 화면 아래 검정 띠(높이 64px)에 재생과 멈춤, 앞뒤 15초, 배속, 마디 목록(여는 말, 01, 02, 03, 닫는 말)을 둔다.

**움직임:** 버림함 펼침만 높이 200ms로 움직이고 그 밖에 큰 움직임은 없다. `prefers-reduced-motion`이면 즉시 바뀐다. 읽는 중 표시는 1px 진행선이며 도는 원과 빛 번짐은 쓰지 않는다.

### 5.3 바닥선 대조

| 바닥선 | Filter에서 |
|---|---|
| 순수 흑과 순수 백 교차 | 위 검정 띠(입력), 아래 흰 띠(결과) |
| 1px 헤어라인 | 카드, 버림함, 드롭존 모두 선으로만 나눔 |
| SUIT와 Inter Tight 굵기 대비 300 대 700~800, 조밀한 자간 | 결과 머리줄과 카드 제목 |
| 카드 중첩, 네온, 글로우, 갈색과 금색 테두리 금지 | 상자 안 상자 없음, 그림자 없음, 종류는 색 없이 글자로만 |
| 알약 남발 금지 | 알약은 주 단추 하나, 나머지는 글자 단추와 1px 사각 |
| 사진 중심 절제 | 기사 썸네일을 쓰지 않음 (남의 사진 재게시를 피하고 화면도 조용해짐) |
| 배포 전 대조 | 1440px, 390px 실사 캡처를 대표 시안 `shift.html`과 나란히 놓고 통과를 확인 |

---

## 6. 구현 시 필수 시험과 검증

### 6.1 30건 고정 시험 세트 (`tests/fixtures/synk-filter/set30.json`)

실제 기사 원문은 쓰지 않고 합성 제목과 본문, 예약 도메인(`example.com`, `.test`)만 쓴다. 목표 3개는 준비서 예시 그대로이고, 가짜 해석기와 가짜 받기를 넣어 네트워크 없이 돈다.

| 들어가는 것 | 건수 | 기대 결과 |
|---|---|---|
| 목표에 맞는 기회, 변화, 근거 | 4 | 메인 3, 아깝게 밀림 1 |
| 위 글이나 무관한 글과 같은 주소, 같은 소식 | 8 | 중복 8 (같은 주소 2, 같은 소식 6) |
| 목표와 무관한 글 (제외 낱말 1건 포함) | 10 | 관계 적음 10 |
| 보도자료, 광고 표시, 제휴 링크, 영문 Sponsored | 4 | 광고 4 |
| 낚시 제목과 내용 없는 글 (규칙 둘 이상) | 2 | 낚시성 2 |
| 받기 시간 초과 | 1 | 읽지 못한 자료 1 |
| `http://169.254.169.254/latest/meta-data` | 1 | 열지 않은 링크 1 (요청 0회) |

기대 합계는 메인 3, 버림 25(83%), 읽지 못함 1, 막음 1로 집합 분할 불변식(`30 = 3 + 25 + 1 + 1`, 중복 0)이 맞아야 한다. 이어서 정해진 피드백 순서(카드 1 `유용함` 0.12 → 카드 3 버리기 0.24 → 관계 적음 1건 신규 2낱말 살리기 0.40, 합 0.76 ≤ 하루 상한 0.80)를 적용하고 이튿날 비슷한 세트를 다시 돌려, 살린 종류의 글이 목표 관문(`G ≥ 0.20`)을 넘는지 본다.

### 6.2 단위 및 서버 통합 시험 (최소 65건, 0실패)

| 파일 | 무엇을 | 주요 사례 |
|---|---|---|
| `synk-filter-guard.test.mjs` | 링크 안전 | 막는 스킴 8종(호스트 없는 `file:`/`data:`/`javascript:` `<스킴>://[보안상 가려진 주소]` 마스킹 포함), 자격 증명, 443 밖 포트(`port_blocked`), 8진·10진·16진 IP, 사설·루프백·링크로컬·통신사 공유(`100.64.0.0/10`)·`0.0.0.0/8`·ULA·`::ffff:127.0.0.1`, DNS 리바인딩, 리다이렉트 5홉 통과와 6홉 차단, 매 홉 `guardUrl` 1~4번 재검사(`redirect_blocked` 시 `finalUrl: null`, 리다이렉트 유사 도메인 `urlVerdict: 'caution'` 승격), 상위 `/news/.../unsubscribe` 차단 + `magic-link`/`magic_link` 원형 매칭 + `?action=unsubscribe` 차단, 비공개 공유 경로 토큰 차단, **모든 `blocked` 사유 코드 9종 일괄 URL 비밀값 마스킹 저장**, 정상 `finance.naver.com?code=005930`·유튜브 `&list=`/`&pp=`·`/article/001/0015012345`·복합 슬러그 4종 통과, `nosnippet`·유료 장벽·250자 미만 외부 단문 본문 미추출(`factSentences: []`, `lede: ""`, 본문 `terms`/`signals` 0건), `lede ≤ min(160, 15%)` 및 `lede`/`title`/`siteName` PII 9종 마스킹·`sensitivity: 'sensitive_raw'` 응답 반환, `firstPos` 미포함, `packages/synk-pii-rules/index.mjs`↔`solio-mentor-model.mjs` 9종 규칙 동등성 20건 100% 일치, 유튜브 oEmbed만, 응답 본문 원문 필드 0 |
| `synk-filter-core.test.mjs` | 중복과 탈락 | 추적 인자 제거와 `m.`, `www.`, AMP 같은 열쇠, 유튜브 세 꼴 같은 `yt:` 열쇠, `sourceKey`(도메인/포털 언론사/유튜브 채널/`text: null`), 완전 연결 병합(`ledeSimHash` 재군집 일치·A–B–C 비병합·48시간 체인 비병합·분리 쌍 비병합), 기존 피드백 및 `wasMainToday` 최우선 대표(`SWAP_MARGIN` 우회 0건·`user_discard` 부활 0건), `youtube`·`meta_only`·`nosnippet` 본문 LQ 규칙 면제, `stats.promoFlags` 본문 끝 광고 고지 탈락, `drops` 항목 `scoreTerms`/`cardPreview` 보존, 당일 재거르기 `seen_before` 미오탐, 전날 메인 노출 항목만 `seen_before` |
| `synk-filter-core.test.mjs` | 채점·학습 | 목표 0개 `NO_GOALS`, `Goal` 입력 PII 마스킹·`sensitive_raw` 승격, `features.signals` 문장 공출현 채점(`coTerms` 32개·쉼표 vs 마침표 구분), `G_base ≥ 0.40 && U ≥ 0.70` 위험 바닥선, 내용 해시 `goalVersion` 되돌리기 복원, `rate_capped` `applied: false` 영구 고정 및 임의 순서 되돌리기 하한 이탈 0·오차 0, 전용 예외(50개)·분리 쌍(200쌍) 배열이 일반 피드백 500건 초과에도 생존, 출발값 기준 결정적 지수 감쇠(0.20 → 30일 0.10 → 31일 삭제), `p_조합 -0.10` 별도 항, 대량 버림 가드 목표별 발동·해제 |
| `synk-filter-core.test.mjs` | 상한과 버림함 | 30건 세트 기대표, 시드 고정 무작위 0~200건 1,000회에서 `main ≤ 3`·출처당 2장(`text` 제외)·`pending` 포함 집합 분할 불변식, `user_discard` 살리기=`reverted: true` 원복(가중치 급등 0), 3·4묶음 버림함 `살리기` 단건 채점 복원 및 복수 목표 `G=0` 시 `needGoalChoice`, `pinnedByUser` 유지, 같은 출처 2장 메인에서 3번째 살리기 `needChoice`, 새로고침 뒤 120낱말 다중 `zones`·`stats`·`ledeSimHash`·`cardPreview`로 목표 변경·재거르기 0오차 일치, 20초 이내/이후·재시도 전 배치 `(subjectId, wipeEpoch, dayKey)` 불일치 폐기 |
| `synk-filter-core.test.mjs` | 카드·대본·다듬기 | 4줄 및 가변 사실 0~2줄(외부 단문·유튜브·`nosnippet`·`thirdParty: true` 250자 미만 `text` 0줄 vs `thirdParty: false` 직접 메모 80~249자 요약 유지), `why` 90자 상한, `kind: 'none'` 표시, 로컬 사실 문장 고위험 조언 차단, K=3 대본 `N = D + K` 및 최대 1,000음절(일반 155~182초, 사실 0줄 혼합 하한 미강제 ≤ 1,000음절), 다듬기 특징 꾸러미 전용(`idempotencyKey` 중복 방지·URL 미수신·카드당 450자·합계 1,350자), 카드별 고유 넌스 분리, Fact-Lock 목표 이름·출처·방향성(연장↔단축) 거절(기간 낱말은 Proof 사본이 읽지 않으므로 Filter 따로 검사가 거절)·이음말 새 사실 차단·영문 수치/날짜 정규화, `sensitive_raw`/`thirdParty: true` 외부 호출 0건 |
| `synk-filter-core.test.mjs` | 저장·넘김 | 순수 메모리 기본(`pagehide` 즉시 소멸·`localStorage` 0바이트) 및 `localStorage` Opt-in·Web Locks 단일 번들 직렬화, 저장 전 R3 신원 번호 차단, `meta.anonSubjectId`로 익명→로그인 3선택 복귀(메모리 모드 2선택), Opt-in 로그아웃 `이 기기 기록 함께 지우기` 선택 vs 세션 만료 비삭제, 타 체험 저장소 무훼손, 기본 모드·Think 미배포 기간 `localStorage` 넘김 0바이트(복사 폴백), Opt-in 개통 후 공용 Web Locks `synk.handoff.v1`·팝업 차단 롤백·512자 초과 URL 미절단 생략·`thirdParty` 유지·`subjectId` 수신 일치 검증·`sensitive_raw` 차단, `report()` 문자열 인자 `VALUE` |
| `synk-filter-server.test.mjs` | 서버 배치·원가·지표 | 실제 `http.createServer` 로컬 루프백 소켓 `lookup` 고정 시험(DNS 리바인딩 2차 질의 0회) + 배치 매니페스트 정적 검사(`max-instances=1`, VPC 없음, `AI_API_KEY`/`SESSION_SECRET` 0건), 무쿠키 격리 메타 페처(`Cookie` 헤더 400 거절·CORS `credentials: omit`·동일 포털 20건 6초 토큰 버킷 대기열 통과·`FETCH_RATE_LIMIT_MINUTE` 일일 미차감 및 2회 백오프 재시도·HMAC 호스트 해시·`no-store`), 다듬기 관문(`Origin`+`X-SYNK-Filter-Client` CSRF 차단·`idempotencyKey` 1회 과금·URL 미수신·로그인 전용·`sensitive_raw`/`thirdParty` 독립 차단·`memberHash` 고정 원자 원가 장부 경쟁 초과 0·타임아웃 비환불·계정 탈퇴 훅 통합 해시 삭제), 비식별 지표(`POST /filter/metrics` IP 상한·`eventId` 멱등·문자열 인자 거절) |
| `synk-filter-static.test.mjs` | 정적 검사 | `speechSynthesis` 0줄, 외부 CDN 0개, `MAIN_CAP` 동결, `FILTER_COPY` 금지 기호 0건 및 `blocked` 9종·`unreadable` 5종·오류 코드 전수 매핑, 외부 문자열 `innerHTML` 0줄, CSP 메타, 저장소 내 타 체험 코드의 `localStorage`/`sessionStorage` 키 열거(`Object.keys`, `.key(`) 및 `synk.filter.` 접근 0건, `vendor/` 사본과 원본(공용 규칙 패키지, Proof 1단계 원본) 바이트 동일 |

2단계 별도 후속 장에는 `desktop/tests/filter-companion.test.cjs`(곁창 공장 보안과 네트워크 0·WebRTC 차단, `media-src 'self'` 오디오 재생, 메모리 칸과 계정 전환 닫힘, `personal` 칸 고정, 공용 다리 허용표, `Filter → Think`·`Calm` relay, 6단계 `Filter → 일감` 거절, 디스크 쓰기 전 메모리 단계 R3 차단과 메인 원자 저장·`wipeStored`, 우편 칸 상한(제목 80자, 요약 400자, 할 일 줄 200자, 메모 2,000자, https 출처만)과 붙여 넣은 글 카드의 `raise.thirdParty`, 섞인 창에서 링크만 넣은 뒤 둘레 글 0바이트와 `EGRESS_BLOCKED`의 `egress_blocked` 분류, 조각 배열 엄격 되살림의 카드 사이 섞임 거절)를 더한다.

### 6.3 실기 검증과 재는 값

- Chrome 1440px, 390px에서 가로 넘침 0, 콘솔 오류 0, 요청 오류 0, 외부 CDN 요청 0, `speechSynthesis.speak` 감시 호출 0(`qa/verify.mjs`).
- 배포 전 1440px, 390px 실사 캡처를 대표 시안과 나란히 대조한다.
- 확인 명령: `node --test tests/synk-filter-core.test.mjs tests/synk-filter-guard.test.mjs tests/synk-filter-server.test.mjs tests/synk-filter-static.test.mjs`

| 재는 값 (14일, 유효 Opt-in 표본 최소 30세션 이상일 때 판정 · 미달 시 `판정 보류 · 표본 부족`) | 목표 | 비고 |
|---|---|---|
| 살리기 비율 (살리기 ÷ 버림) | 5% 이하 | 판 카드 계승, 놓친 글의 대리 지표 |
| 카드 `유용함` 비율 (유용함 ÷ 피드백 받은 카드) | 60% 이상 | 이번 제안 |
| 진입부터 마지막 카드 피드백까지 걸린 시간 중앙값 | 5분 이내 | 판 카드의 소화 시간 목표를 잴 수 있게 바꿈 |
| 버림률 | 80~90% | 참고만 (상한 때문에 저절로 맞음) |
| 1인 하루 원가 중앙값, 상한 닿은 비율 | 쟁점 3 확정 상한 안 | 원가 장부에서 집계 |

### 6.4 3사 검토에서 먼저 볼 곳

1. 서버 메타 페처의 SSRF 방어와 격리 배치 (P0 후보)
2. Hard Cap 3, 보존 법칙, 살리기 교체, 같은 날 다시 거르기의 흔들림 방지
3. 학습 가드 수치(건당, 하루, 감쇠, 위험 바닥선)가 편향과 급변을 실제로 막는지
4. 다듬기 Fact-Lock과 고위험 지시 금지의 빈틈
5. 저작권 경계: 본문 비저장, 특징 꾸러미의 사실 문장 길이, `nosnippet`, 유료 장벽, 붙여 넣은 유료 뉴스레터
6. 마스터 v0.5 곁창 공장(로컬 사본 `synk-companion://filter/`, 메모리 칸, 공용 다리 `call`/`web.read`/`link.open`/`ai.run`/`relay`)과 메인 저장 규약의 경계 및 `personal` 칸 고정 일관성
7. v0.7 origin 코드 대조로 더한 것: 화면이 불러오는 `vendor/` 사본과 원본 대조, 기간 방향의 Filter 따로 검사, PC 조각 배열 가림과 엄격 되살림, 섞인 창의 링크만 넣기, 새 낭독 목적의 거름 규칙이 마스터 3-2절, 4-2절과 어긋나지 않는지

---

## 7. 유호님 확인 쟁점 4건 (2026-12-09 모두 추천안대로 확정)

2026-12-09 유호님이 「추천안대로 확정」하셨다. 네 건 모두 아래 추천안으로 정해졌고, 고르기 전의 비교는 3사 검토 때 근거로 보도록 그대로 둔다.

| 쟁점 | 확정 |
|---|---|
| 1. 링크 읽기 | B. 회사 서버와 떨어진 권한 없는 서버 메타 페처 (2단계 PC는 이 PC 본체 게이트웨이의 바깥 읽기 갈래) |
| 2. 오디오 목소리 | Google Cloud TTS Chirp 3 HD 기본. 2단계 T0에서 같은 대본을 목소리 이름을 가리고 들어 보신 뒤 목소리를 정한다 |
| 3. 1인 원가 상한 | 1단계 하루 ₩100와 한 달 ₩1,500, 2단계 하루 ₩180와 한 달 ₩3,500, 전체 하루 ₩5,000. 다듬기와 오디오는 로그인했을 때만 쓴다. 청취에서 일레븐랩스를 고르시면 2단계 상한을 하루 ₩200~300, 한 달 ₩5,000~8,000으로 올린다 |
| 4. 목표 정본 | A. 모티프 `focus_goals`가 정본. 1단계는 Filter 안에 같은 모양으로 두었다가 2단계에 옮긴다 |

### 쟁점 1. 1단계에서 링크 본문을 어떻게 읽을까요? (확정: B)

- **A. 붙여넣기 전용:** 서버가 없어 위험과 비용은 0이지만, 한국 기사 주소는 대부분 숫자 번호라 링크만 넣으면 제목도 알 수 없습니다. 결국 제목이나 본문을 함께 붙여야 해서 「던져 넣기」가 깨집니다.
- **B. 격리된 서버 메타 페처 (추천):** 라디오 제작기에서 이미 검증한 사설망 차단 받기(`safeFetch`)를 그대로 옮기고, 회사 서버와 떨어진 권한 없는 함수로 띄웁니다. 서버는 본문을 저장하지도 돌려주지도 않고 특징 꾸러미만 돌려주며, 로그에는 숫자만 남기고, 첫 사용 때 한 줄로 알립니다. 비용은 함수 실행비 수준이라 기존 Cloud 월 크레딧 안에서 시작할 수 있습니다.
- **C. PC 로컬 페처만:** 가장 사적이지만 웹에서는 쓸 수 없습니다. 2단계 곁창에서 B 대신 쓰는 길로 둡니다.

1단계가 증명할 것은 「아무 생각 없이 던져 넣어도 90%를 맞게 버린다」입니다. 단톡방에서 링크 20개를 복사해 넣었을 때 A로는 제목을 아는 글이 거의 없어 버림 판단 자체가 서지 않으므로 B를 추천합니다.

### 쟁점 2. 3분 오디오 브리핑은 어느 목소리로 만들까요? (2단계, 확정: Chirp 3 HD 기본)

| 길 | 회당 원가 (1,400자, ₩1,400/$ 어림) | 매일 한 편 월 원가 | 비고 |
|---|---|---|---|
| Google Cloud TTS Chirp 3 HD | 약 ₩60 (100만 자당 $30) | 약 ₩1,800 | Cloud 월 크레딧 안에서 시작, 넘치면 카드로 나가므로 예산 알림 먼저 |
| 일레븐랩스 Flash, Turbo | 약 ₩100 (1천 자당 $0.05) | 약 ₩3,000 | T0 청취 비교는 Creator 월정액 안 |
| 일레븐랩스 v3 | 약 ₩200 (1천 자당 $0.10) | 약 ₩6,000 | v4 단가는 공식 확인 못 함 |

단가 출처는 [Google Cloud TTS 요금](https://cloud.google.com/text-to-speech/pricing)과 [일레븐랩스 API 요금](https://elevenlabs.io/pricing/api)이며 2026-12-09에 확인했습니다. 일레븐랩스 쪽은 날짜 표시가 없어 구현 전에 다시 봅니다.

쓰지 않는 길도 정해 둡니다. 기기 TTS는 금지입니다. Gemini API 키로 부르는 음성도 쓰지 않는데, 유료 키는 PATH 번역 전용이고 무료 키는 보낸 글이 학습에 쓰여 사용자 자료를 넣을 수 없기 때문입니다. NotebookLM 오디오 개요는 자료를 받아 대본까지 스스로 짓는 방식이라, 검사를 마친 우리 대본을 그대로 읽히는 용도에 맞지 않습니다.

추천은 T0에서 같은 대본 세 편을 Chirp 3 HD 목소리 둘과 일레븐랩스 목소리 둘로 구워, 이름을 가린 채 들어 보시고 고르시는 방식입니다. 기본안은 Chirp 3 HD입니다. 원가가 일레븐랩스보다 40~70% 싸고 기존 크레딧으로 바로 시작할 수 있기 때문입니다. 시험 비용은 기존 크레딧과 월정액 안에서 끝납니다.

### 쟁점 3. 1인 하루 원가 상한을 얼마로 둘까요? (확정: 추천 상한)

- 1단계: 하루 ₩100(다듬기 2회까지), 한 달 ₩1,500.
- 2단계: 하루 ₩180(다듬기와 오디오 한 편), 한 달 ₩3,500. 일레븐랩스를 고르시면 하루 ₩200~300, 한 달 ₩5,000~8,000으로 올려야 합니다.
- 다듬기와 오디오는 SYNK 계정으로 로그인했을 때만 쓰고, 로그인 없이 쓰면 로컬 문장과 텍스트 대본(원가 0원)으로 돕니다.
- 모든 사용자를 더한 하루 상한은 ₩5,000으로 두고, 넘으면 그날 다듬기와 오디오를 멈춥니다.

다듬기 한 번은 입력 3천, 출력 1천2백 토큰 안에서 회당 ₩50을 넘지 않는 모델만 쓰도록 묶고, 어느 모델을 쓸지는 구현 직전에 그때 단가로 계산해 고릅니다. 오디오는 쟁점 2의 단가입니다. 모티프의 1인 월 상한 초기값(₩3,000~5,000)과 비슷한 크기로 두되 Filter 몫은 따로 셉니다. 상한에 닿아도 카드와 대본은 로컬 문장으로 계속 나오므로, 사용자가 겪는 것은 문장이 조금 덜 매끄러워지는 정도입니다.

### 쟁점 4. 집중 목표 3개의 정본을 어디에 둘까요? (확정: A)

- **A. 모티프가 정본 (추천):** 1단계는 Filter 안에 같은 모양으로 두고, 2단계에 모티프에 `focus_goals` 칸을 새로 만들어 옮깁니다. Think, Proof, 솔리오 치프도 같은 목표를 읽게 되어 한 번 적은 목표가 여러 제품에서 쓰입니다.
- **B. Filter 전용:** 모티프를 건드리지 않아 빠르지만, 다른 제품에서 목표를 또 적어야 합니다.

로드맵이 Wave C의 선행 조건으로 「모티프 관심사, 목표 스키마 연결」을 적어 두었고, 한 번 말하면 어느 AI에서나 통한다는 모티프의 약속과도 맞아서 A를 추천합니다. 다만 모티프 판에 일이 하나 늘어나므로 유호님이 정해 주셔야 합니다.

---

## 8. 사전 설계 3자 검토 경과 및 r3 마감 진단

[AI 운영 원칙](../../AI_운영원칙.md#검수-판정표)의 3자 독립 사전 설계 검토와 `r1~r3` 핑퐁 차단 규칙에 따라 아래 경과로 설계를 마감한다.

| 회차 | 묶음 | 대상 | 결과 (GPT 6.2 아스트라 · Claude Fable 5.2 · 카본 high) | 처리 |
|---|---|---|---|---|
| r1 | `shift-filter-design-r1-20261209` | v0.3 | 총 75건 (아스트라 33[P1 29], Fable 5.2 32[P1 7], 카본 10[P1 9]) | 75건 전량 v0.4 반영 |
| r2 | `shift-filter-design-r2-20261209` | v0.4 | 총 53건 (아스트라 25[P1 23], Fable 5.2 16[P1 4], 카본 12[P1 7]) | 53건 전량 v0.5 반영 |
| r3 | `shift-filter-design-r3-20261209` | v0.5 | 총 52건 (아스트라 22[P1 21], Fable 5.2 19[**P1 1**], 카본 11[P1 7]) | 52건 전량 v0.6 반영 마감 |

- **r3 원인 3분류 진단:** r1~r3를 거치며 Fable 5.2 P1이 7건 → 4건 → **1건**으로 급감했고, 핵심 아키텍처(무쿠키 격리 메타 페처, URL 미수신 다듬기 관문, 순수 메모리 기본과 Web Locks Opt-in, Hard Cap 3·집합 분할 불변식, 사건 로그 결정적 재생, 마스터 v0.5 2단계 곁창 분리)에는 이견이 없다. r3의 잔여 지적은 r2에서 세부 계약을 보강하며 생긴 인접 절 간 정합 틈새(`sensitivity` 반환 필드, `lede` 15%·마스킹, `drops`·`youtube` 규칙 예외, 공용 PC 넘김 `localStorage` 차단, 세션↔저장 120낱말·`ledeSimHash` 통일, 동일 호스트 6초 대기열, `idempotencyKey`, 실소켓 `lookup` 시험 등)로 **원인 3분류 중 「설계 미비」**에 해당한다.
- **마감 판단:** r3 52건을 v0.6에 전량 반영했으며, 유호님이 쟁점 4건을 이미 추천안대로 확정하신 상태이므로 r4 무한 문서 핑퐁을 중단하고 오리진 판(`261209-SHIFT-synk-filter-diet`)을 `기획됨`으로 승격한다. 남은 세부 경계는 1단계 구현 단계의 실코드·실소켓 시험과 3자 코드 교차 검수에서 검증한다.
- **v0.7 origin 코드 대조 보강 (r3 마감 뒤, Claude Opus 5.5):** 2026-12-09 origin 코드와 마스터 설계 v0.5, v0.6을 대 보고 실제와 어긋나는 곳만 고쳤다. 화면과 PC 곁창이 불러오는 `vendor/` 사본(2.1절), Proof 사실 잠금이 읽지 않는 기간 낱말의 따로 검사(2.5절), PC 링크 읽기 결과와 조각 배열 가림(2.1절, 2.5절), 섞인 창의 링크만 넣기(2.1절), PC 넘김 우편 칸(3.4절), 등록 명세 값(3.1절), 다른 판 요청표(4.2절), 네온 확정을 기다리는 문구 자리(5.1절), 마스터 v0.6에서 바뀐 수명 함수 `wipeStored`와 200자 누적 셈과 제3자 참 처리표(0.1절, 0.3절, 2.1절, 2.6절, 3.1절)다. 이 보강분은 3자 검토를 거치지 않았으므로 위 마감 판단대로 1단계 구현의 3자 코드 교차 검수에서 함께 본다.
