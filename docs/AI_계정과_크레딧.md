# AI 계정과 크레딧

> 2026-10-20 [AI 운영 원칙](AI_운영원칙.md)에서 옮겼다(「역할」 아래 아르곤 계정 문단, 「비용과 권한」 첫 줄의 예외 통로). 원칙 — 신규 결제·구독·자동충전을 하지 않고, 한도·인증 문제를 다른 유료 경로로 자동 우회하지 않는다 — 은 운영 원칙이 정한다. 여기는 사용자가 정한 계정과 예외 통로, 그 도구만 둔다. 도구가 실제로 겪은 함정은 [현장 노트 AI CLI](현장노트/AI_CLI.md).

<a id="at-a-glance"></a>
## 한눈에 — 계정 · 키 · 크레딧 · 한도

계정, 키, 크레딧, 한도의 지금 사정은 이 절 한 곳에만 적는다(2026-11-15 유호님 「흩어져있는거 지금 전부 합쳐서 한곳만 보게해」). 트랙, 현장 노트, Claude 메모에는 이 절로 가는 링크만 둔다. 사정이 바뀌면 이 절을 먼저 고친다. 바로 아래 「현재 모델·생성 도구」 절은 모델과 도구 설정의 정본이다. 그 아래 계정별 절(「제미나이(카본) 계정」부터)은 날짜별 경과와 실측이라서, 거기 적힌 숫자는 적은 날의 값이다.

<a id="read-now"></a>
### 막혔다고 말하기 전에 지금 값을 읽는다

기록에 적힌 숫자를 지금 값으로 읽지 않는다. 바닥났다, 막혔다, 기다려야 한다고 말하기 전에 아래 명령이나 화면으로 지금 값을 읽는다. 11-15에 무인 목록의 소진 표시 한 줄만 보고 모든 키가 막혔다고 말씀드렸는데, 그때 검수 목록의 키 둘은 쓸 수 있었다.

| 무엇 | 지금 값을 읽는 법 |
|---|---|
| Claude API 키 — 무인 목록 | `node tools/lib/클로드키.js --상태` |
| Claude API 키 — GPT 중계 · 검수 목록 | `SYNK_CLAUDE_KEYS=~/SYNK_보안/클로드_키목록_검수.json node tools/lib/클로드키.js --상태`(PowerShell은 `$env:SYNK_CLAUDE_KEYS='…'`를 앞에 둔다) |
| Claude 구독 주간 몫(Fable 포함) | Code 탭 세션에서 `mcp__ccd_session_mgmt__get_usage`. 무인 PC CLI가 걸린 한도는 운영 사본의 `output/크레딧작업/구독한도.json` |
| GPT(Codex) 계정 | `node tools/codex계정.js` — 계정마다 요금제, 주간 몫, 막힌 시각이 나온다 |
| Gemini agy(카본 CLI · 서버 예약 조사) | PowerShell에서 `agy -p "/usage" --output-format json` |
| Gemini 웹 여섯 줄(카본 검수 · 그림 · 딥리서치) | 그 계정의 웹 사용량 화면 `/usage`(reCAPTCHA가 뜨면 유호님이 체크하신다). 줄마다 하루 쓰임은 `차례.py gemini 쓰임` |
| OpenAI API(받아쓰기 · GPT 검수 API 길) | ego에서 플랫폼 결제 화면을 읽는다. 읽는 명령은 없다. GPT 검수가 조직마다 쓴 어림은 `~/SYNK_보안/openai_검수장부.jsonl`에 줄마다 남는다(아래 [GPT](#gpt) 절) |
| 힉스필드 | MCP `balance` — 어느 계정인지도 함께 나온다 |
| 드리미나 | 드리미나 CLI `auth account --profile unmet23`(주 계정, Advanced)과 `--profile ultra`(77yuhbs)를 Bash 도구로 읽는다. `availableCredits`가 지금 잔액이다. PowerShell 도구로 읽으면 로그인이 풀린 것처럼 나온다. 11-17 unmet23은 20,918이었다 |
| Flow 크레딧(다섯 계정) | `node tools/플로우영상.js 계정` — 실행기가 마지막으로 읽은 값과 경고, 다시 차는 때다(다섯 계정 연동 완료: 77yuhbs · unmet23 · yuhobuilds · unmet25 · 77unmet). 지금 값은 ego에서 그 계정 Flow 오른쪽 위 계정 창을 연다(`flow.google.com/u/<번호>`, 번호는 계정 표시로 확인) |
| Google Cloud 크레딧 | ego에서 결제 콘솔 「크레딧」(77yuhbs `013A36-17619E-CE0D07`, unmet23 `0161FA-7C996C-F1B948`, yuhobuilds `010D9D-044499-AC5283`, unmet25 `01EEE4-09F127-F69636` 12-07 선불 ₩40,000 입금 활성 · ₩537,427). Gemini API 쪽은 AI Studio 결제 화면 |
| 허깅페이스 ZeroGPU | `python -X utf8 tools/허깅페이스.py 한도` |
| 그록 · 일레븐랩스 | 읽는 명령이 없어 웹 화면을 본다 |

나라 판본 예약의 뜻검사에서는 Claude 구독 한도가 확인되면 카드가 없는 검수 전용 계정에 이미 들어 있는 API 크레딧으로 남은 Claude 시험관의 답을 받는다(2026-11-22). 적용 계정은 이 PC의 검수 계정 목록과 승인 목록에 함께 등록한 계정이다. GPT 시험관은 기존 구독으로 부른다.

### 계정 한 장

| 서비스 | 계정 | 쓰는 곳 | 바닥나거나 막히면 | 자세히 |
|---|---|---|---|---|
| Claude 구독(앱 · Code 탭 · CLI) | 아홉 계정 — `77yuhbs · unmet23 · unmet25 · unmet27 · unmet29 · founder · 77unmet · unmet22 · hoyoointernational`(`yuhobuilds` 12-11 만료 삭제). 5시간 한도는 `77yuhbs`만 풀렸다 | Code 탭 세션, 무인 예약, CLI 검수, 오푸스 워커(무료 API 소진 뒤) | 앱에서 다른 계정으로 바꿔 잇는다(세션 공유 미러 유지). CLI·지시문 검수는 `tools/lib/클로드구독계정.js`가 남은 몫이 많은 구독 계정부터 Fable 5.2 → Opus 5.5 순으로 돌고, 모두 한도면 무료 Claude API(Opus 5.5)로 이어 간다 | [Claude 구독 계정](#claude-subscriptions) · [Fable 한도 대체](#fable-quota-fallback) |
| Claude API 크레딧(Console 조직 키) | 결제 수단 없는 계정은 `founder, unmet25, unmet27, unmet29`(12-09 실측 $199.99 · 12-21 만료 · 운영 안전망 `워커제외`), `77unmet, unmet22, hoyoointernational`(12-22 만료 · `yuhobuilds` 소진·만료로 12-11 로컬 목록 제외). 카드가 붙은 `unmet23`(자동충전 OFF · 구매잔액 $0 · 12-22 만료)과 `77yuhbs`(자동충전 OFF · 구매잔액 $0 · 12-22 만료)는 `클로드_키목록.json` `프로모소진키`(상한 $170 · $195)와 `클로드_키목록_검수.json` `한도키`로 일수 제한 없이 1순위 우선 소진한다 | 서비스 속 AI, 서버와 봇, 일괄 처리, 오푸스 워커 1순위, Managed Agents | 크레딧이 소진되면 다음 무료 API 키로 넘어가고, 모두 소진되면 Claude 구독 계정으로 이어 간다 | [Claude API 크레딧](#claude-api-크레딧) |
| GPT(Codex) 구독 | 세 계정 — `bake3(synk.yuh, Plus · 굽기우선)`, `bake2(q121235, Pro)`, `bake1(lalamerrose, Pro)`. 검수는 `~/.codex` 포함 Pro 계정 | 굽기(`tools/codex계정.js`), 백엔드 워커(`tools/GPT워커.js`), 수집, 검수(전면 `6.3 아스트라`: 일상 `high` · 핵심 `--아스트라` `xhigh`) | 굽기는 `synk.yuh` 1순위 고정 → 한도 시 `q121235`·`lalamerrose` 전환. 워커(`astra` 단일)는 `q121235`·`lalamerrose` 중 한도 남은 Pro 계정을 잔여 많은 순으로 0%까지 사용(40% 하한·성역 격리 없음). 오푸스·GPT 전 계정 0%일 때만 네온이 이어 감 | [GPT](#gpt) |
| OpenAI API | synk.yuh, q121235, lalamerrose(12-03 연동, $146 · 12-25 만료, 12-25 $200 예정)의 Personal 조직. 세 조직 모두 결제 수단이 없다. | WORLD 말하기와 수업 녹음 받아쓰기에 사용한다. 사진 아바타 시범은 synk.yuh의 별도 키로 상한 $30 안에서 진행한다. GPT 구독 몫이 다 찬 날의 GPT 검수는 허용 목록에 적은 조직만 쓴다(12-02, 허용 목록이 없으면 닫혀 있다. 조직별 상한은 12-04에 사실상 풀었다). | 받아쓰기 키 목록은 synk.yuh → q121235 → lalamerrose다. 검수는 크레딧 바닥을 본 조직을 그 주기 동안 닫는다. | [GPT](#gpt) |
| Gemini Ultra 구독 | Ultra 20x 여섯 계정 — 77yuhbs(가족 둘: synk.yuh · unmet22, 자리 셋 남음), unmet23(11-26 결제), yuhobuilds(12-04 결제, 가족 없음), unmet25(12-05 결제, 가족 없음), 77unmet(12-09 결제, 30TB, 가족 없음), unmet29(12-10 결제, 30TB) | 카본 웹 검수 · 그림 · 딥리서치(여섯 줄), agy(여섯 계정 순환), Flow 영상(여섯 계정 자동 순환) | 웹 몫은 계정마다 따로라 공용 차례가 빈 줄을 쓴다. agy는 가족이 몫을 공유하므로 77yuhbs 뒤에 따로 결제한 unmet23(12-01)·yuhobuilds(12-04)·unmet25(12-05)·77unmet(12-09)·unmet29(12-10)이 자동 순환한다. 유료 API로는 넘어가지 않는다 | [제미나이(카본) 계정](#아르곤-계정) |
| Ultra 20x에 딸린 크레딧(여섯 계정) | Flow 계정마다 매달 25,000(+일 50, 이월 없음). 초기화(KST): 77yuhbs 1일 21:29, unmet23 26일 06:37, yuhobuilds 4일 06:15, unmet25 5일 18:38, 77unmet 9일 19:04, unmet29 10일 00:30. Google Cloud는 계정마다 월 $100(12개월 유효, 개발자 프로그램 가입 필수): 77yuhbs `…CE0D07`·unmet23 `…F1B948`·yuhobuilds `…AC5283`·unmet25 `…F69636`(12-07 선불 ₩40,000 입금 활성 · 환영 ₩403,070 ~2027-01-07 + 월 $100 ₩134,357 = ₩537,427 · ₩10,000 예산 경보) 77unmet `…FB4FC7`·unmet29 `…EA5590`(12-10 각 환영 ₩403,070 ~2027-03-11 + 월 $100 ₩134,357 ~2027-12-10 = ₩537,427 · 프로젝트 0개) 여섯 계정 모두 항상 적용 완료 | Flow는 매일 편(LAB · synkbrief · yuhobuilds) 전용(11-26). Cloud 크레딧은 77yuhbs(회사 주 서버 `synk-company-1`·PATH 미디어, 12-07 예비 서버 `synk-company-2` 완전 삭제), unmet23(`synk-id-unmet23` 서울 공개 미디어·Cloud Run·감시), yuhobuilds(`synk-auto-1` 24시간 자동화), unmet25(`synk-radio-live` 32코어 일꾼 서버 `synk-worker-1`, 12-07 이전 완료)에 나눠 쓴다 | Google Cloud는 후불이라 크레딧을 넘기면 카드로 나간다. 쓰기 전에 예산 알림부터 건다(`unmet25`와 `yuhobuilds` 모두 12-16 무료 체험판에서 유료 계정으로 전환 완료, 남은 환영 크레딧은 그대로 넘어옴) | [제미나이(카본) 계정](#아르곤-계정) · [코랩](#코랩) |
| Gemini API 키 | 무료 키 「SYNK Free Voice Test」(77yuhbs AI Studio). 유료 1등급 키 「SYNK PATH Translate (paid, back-translation)」(77yuhbs 「Default Gemini Project」, 11-24 유호님 「네, 제미나이로」, 파일 `~/SYNK_보안/제미나이_PATH번역_유료.txt`). 그 프로젝트의 월 지출 한도는 ₩15,000이다(11-24에 ₩134,326에서 낮춤) | 무료 키에는 지어낸 내부 글과 대본만 넣는다(무료 등급은 보낸 글이 구글 학습에 쓰인다). 유료 키는 PATH 번역 초안의 역번역 전용이다 | 429가 나면 Ultra 웹이나 구독 통로로 넘어간다 | [Gemini 구독 대체](#gemini-구독-대체) |
| 힉스필드 | founder(무료 0크레딧, 11-07 해지). 자잘한 생성은 모두의창업 MonoGPT(2027-01-31까지) | 예비 | 되도록 쓰지 않는다. 영상·100크레딧 초과 묶음은 금액을 들고 여쭌다 | [힉스필드](#higgsfield) |
| 드리미나 | unmet23(`--profile unmet23` · Advanced 분기 ~2027-02-17 · 자동갱신 끔 · 잔액 22,341cr). 77yuhbs 만료·환불 | 시댄스(3.0 업데이트 대비 보존 · 선별 사용), Seedream 5.5 | 쓰기 전에 [드리미나](#dreamina) 확인. 충전은 금액과 계정 이름을 여쭌다 | [드리미나](#dreamina) |
| fal.ai (HappyWan Prime) | `unmet23`(키 `~/SYNK_보안/fal_unmet23.txt`, 선불 종량제 · 자동충전 끔) | **오리지널 5종 3D(`--모드 60fps`) + PULSE 실사 기본(`cinema24`)**(`해피완60fps.py` 보정 필수, 12-10 확정) | 잔액 부족·추가 충전은 금액·계정 확인 후 승인. 실사 대사는 무TTS 모델 기본 음성 | [fal.ai](#fal-ai) |
| 허깅페이스 PRO | q121235(월 $9) | ZeroGPU 하루 2,400초, 선불 잔액 $2 | 몫이 모자라면 도구가 부르지 않는다. Jobs와 충전은 금액을 들고 여쭌다 | [허깅페이스](#허깅페이스) |
| 일레븐랩스 Creator | unmet23(월 $22, 12-04 갱신) | 새 배역 v4, 소리 · 받아쓰기 · 더빙 · 효과음(**음악 · BGM · 노래 생성 일체 금지 — 음악 관련은 전부 Suno**) | 월정액 안이면 묻지 않고 쓴 양만 보고한다 | [일레븐랩스](#일레븐랩스) |
| Suno(모든 노래 · 배경음 전담) | `founder113`(Premier · ego `Profile 5`, 12-09 실측 9,790크레딧 · 받기 23회 · 12-11 만료) 우선 → `unmet23`(Pro · ego `Profile 7`, 2,500크레딧 · 받기 20회 · 01-07 갱신) | **모든 노래(보컬 곡 · MV · CM송 · 숏폼 송)와 백그라운드 뮤직(BGM · 연주곡) 전부 단독 전담(`v6`)**(2026-12-09 유호님 확정 — 타 AI 음악 생성기 금지) | 받기 몫 소진 시 다른 계정에서 새로 생성 또는 Cover | [브라우저 현장 노트](현장노트/브라우저_게시.md#suno) |
| Adobe Creative Cloud 모든 앱 100GB | yuhobuilds(12-07 결제, 60% 할인 12개월 약정 월 ₩34,800 · 14일 전액 환불 12-21 · 할인 종료 2027-12-07 정가 월 ₩87,900). Firefly 표준 무제한 + 월 1,000 프리미엄 크레딧 · Frame.io · Adobe Fonts · Stock 무료 포함 | 로컬 마감 전용: AE 2027(`aerender` 무인 VFX) · Premiere(장편/음성향상/Remix) · Photoshop(수동 확장/합성) · Illustrator(벡터 로고 `.ai`) · Acrobat DC(PDF Preflight) · Frame.io(회전식 리뷰) | 월 1,000 크레딧 초과 추가 구매 금지, Firefly 인물 생성 금지(PULSE 모델 원칙), Adobe Fonts 웹/원격 워커 금지. 캐시는 `D:\AdobeCache` · 자동 업데이트 끔 | [어도비 현장 노트](현장노트/어도비.md) |
| Google Drive 두 계정 | 77yuhbs(1.85TB)·unmet23(489GB) 각 Ultra 20x 30TB(11-26 실측) | 77yuhbs는 새 원본(`SYNK_원본창고`)·복원 꾸러미, unmet23은 옛 백업·금고·업무 문서 | 77yuhbs 이관 중단(11-25), 자료는 unmet23 유지 | [옮기기 트랙](_ops/트랙.md) |
| 그록(12-07 Premium 일원화) | unmet23(`grok.com` 월 ₩45,000, 옛 `77yuhbs` Ultra 만료) | 수집 서버와 [홍보 웹봇 4개](_ops/그록봇_루틴.md#roles-1216), PC 사업 반론과 정해진 계산 | `QUOTA` 6시간 뒤 재개, 오류는 `줄.mjs grok --다시켜기`. 읽기·보고 전용 | [그록](#그록) |
| Muse Code(Meta) Power Usage 구독 | 계정 라벨 `muse1` 하나. 메일은 기록하지 않는다. [Meta 구독 화면](https://accountscenter.meta.com/subscriptions)과 메일에서 자동 갱신 해지, **2026-12-22 만료** 확인(12-16). 서버 CLI `1.4.28-R10562.1`(12-09 갱신). `muse-spark-1.3`(운영 기본, `effort: max`), `muse-spark-1.2`, `muse-ember-1.1`(12-08 출시, 12-09 확인), `muse-ember-1.0` 사용 가능. `muse-wonder`는 사용 불가 | 서버의 공식 공모, 해외 제품, 수주와 엔진 동향 조사. [회사와 개인 업무 분리 및 중단 시 대체](../tools/그록마케팅/README.md) | 사용량 소진 시 초기화까지 대기한다. 새 결제와 계정 변경은 유호님 승인 후 진행한다. 서버는 같은 라벨로 다시 로그인하면 자동 재개한다. | [수집 서버 설계](수집서버_24시간_설계.md) 6-1, 6-10 |
| 코랩 | 5계정 풀(`77yuhbs` · `unmet23` · `yuhobuilds` · `unmet25` · `77unmet`, `tools/colab/oauth.py` DPAPI 암호화·자동 갱신) | 무료 T4 무인 자동실행(`tools/코랩.py 자동실행`, 허깅페이스 비공개 저장소 `q121235/synk-colab-jobs` 연동). 한국 계정은 유료 코랩 미개방(5계정 모두 `SUBSCRIPTION_TIER_FREE`·T4 실측) | 한 계정이 할당량·인증 거절이면 2시간/24시간 쿨다운 후 즉시 다음 계정으로 자동 전환 | [코랩](#코랩) · [가이드](코랩_자동화_가이드.md) |
| 회사 서버 Google Cloud 결제 | 77yuhbs(개발자 월 $100 우선 차감). 열린 결제 계정은 77yuhbs·unmet23·yuhobuilds·unmet25 | 회사 VM · Vertex · PATH 미디어 | 결제 계정당 프로젝트 5개 한도 | [결정](_ops/결정.md) 11-25 |

### 이미 정하신 것 — 바닥나거나 돈이 들 때

- **Claude API 크레딧:** 한 계정이 바닥나면 결제 수단이 없는 다른 계정 키로 저절로 넘어간다(11-12 유호님 「만약에 크레딧이 다 사용되면 다른 있는 계정으로 쓸수있게 … 앞으로 크레딧 관련해서 전부 다」). 새 API 기능도 처음부터 키 목록과 돌림으로 만든다.
- **크레딧을 쓰는 곳:** 구독으로 못 하는 일에 쓴다(11-12 「나는 이 api 키로 구독제로는 못하는곳에 활용하고싶어」). Claude Code를 키로 띄우는 일은 구독으로 한다. 다만 구독이 막혔거나 어차피 사라질 크레딧이면 써도 된다(같은 날 「웅」).
- **시험과 검수의 API 호출:** 결제 수단이 없는 조직의 무료 크레딧은 돈이 아니라서 묻지 않고 쓴 양만 보고한다(10-21 「당분간 api 키 테스트할테는 이 synk.yuh의 무료 크레딧으로 전부 진행해도 좋아」, 같은 날 토픽 쓰기 「이건 클로드 무료 크레딧 200달러에 포함된거 아니야? 이건 마음껏 써도 돼」, unmet23 프로모 「unmet23 프로모션 크레딧 $200을 써도 돼」). 운영과 나눠 쓰므로 큰 일괄은 나눠 보낸다([운영과 나눠 쓰는 무료 크레딧](#shared-free-credits)).
- **Fable:** 한도로 막히면 Opus 5.5로 같은 검수를 한다(11-13). 주간 몫이 10% 남으면 오류를 기다리지 않고 넘긴다(11-14). CLI·지시문 검수(`tools/검수묶음.mjs Claude` · `tools/지시문검수판.py`)는 남은 몫이 많은 로그인 구독 계정부터 Fable 5.2 → Opus 5.5를 모두 확인하고, 전부 한도일 때만 카드 없는 무료 Claude API 크레딧(Opus 5.5)으로 이어 가며 둘 다 바닥일 때만 생략한다(12-03).
- **GPT 검수(12-07 이원화 · 12-12 전면 6.3 아스트라 전환):** 일상 코드·백엔드·그림/글 눈·조사는 `gpt-6.3-astra · high`, 큰 기능 사전 설계 검토·핵심 아키텍처·결제/보안(T2)·대규모 개편은 `gpt-6.3-astra · xhigh`(`--아스트라`)로 이원화한다(`tools/lib/GPT검수모델.js`, `6.2 Sol` 종료). 아스트라는 Pro 구독 전용(단가 4배로 무료 OpenAI API 크레딧 미사용)이며, 일상 검수는 Pro 전 계정 100% 시 한도 생략 증거를 남기고 판정표 타사 대체(카본·Opus)를 따르고, **`--아스트라`는 한도 시 대체·생략을 금지**한다. 정본은 [운영 원칙 「한도」](AI_운영원칙.md#quota-handoff)다.
- **GPT 굽기:** 굽기 계정은 셋으로 센다(11-07 「지금 왜 gpt 계정 두개만 생각하고있는거야? synk.yuh계정도 있잖아」). 사용량 때문에 굽기를 줄이지 않는다(10-24 「코덱스 사용량떄문에 굽기를 줄일 필요는 없어」). 쓸 계정이 다 막혔을 때만 풀리는 시각과 함께 말씀드린다.
- **OpenAI API:** 받아쓰기에 쓴다(11-03, 11-05 다시 확인). GPT 구독 몫이 다 찬 날의 GPT 검수만 허용 목록과 상한 안에서 예외다(12-02 「GPT 구독제 한도 없으면 이렇게 적용해줘」).
- **Gemini:** 웹 여섯 줄과 agy 네 계정을 역할마다 다른 계정부터 함께 쓴다(12-07). 막힌 계정은 같은 역할 표의 다음 계정으로 넘기고, 이 밖으로 자동 대체하지 않는다.
- **생성 크레딧(힉스필드 · 드리미나 · MonoGPT):** 크게 쓸 때는 먼저 여쭌다(09-30 「크레딧이 대량으로 소모되는건 나한테 물어보고해」). 힉스필드는 되도록 쓰지 않는다(10-18 · 10-29). PULSE 편은 시댄스가 주력이다(10-29). 자잘한 것은 모두의창업 계정으로 해결한다(11-03). 작업마다 쓴 양과 남은 양을 한 줄로 보고한다(10-11).
- **결제:** 새 결제, 구독, 자동 충전은 하지 않는다([운영 원칙](AI_운영원칙.md#비용과-권한)). 권할 때는 실제 요금 화면에서 읽은 값과 「어느 계정으로」를 함께 적는다(11-05 드리미나 결제가 다른 계정으로 간 일).
- **이미 결제한 도구는 놀리지 않는다:** 쓸 수 있는 일에는 먼저 쓰고, 이미 낸 돈을 반대 이유로 들지 않는다.

### 아직 확인하지 않은 것과 유호님 손

- **오푸스 워커 무료 API 크레딧 최우선 소진 및 원격 20초 로컬 전환(2026-12-09 유호님 확정):** `tools/오푸스워커.js`(로컬)와 `tools/원격오푸스워커.js`(8슬롯)는 `tools/lib/오푸스워커크레딧.js`로 유효한 무료 API 키(`클로드_키목록.json` 「키」와 「프로모소진키」 · `워커제외` 제외 · `결제수단없음확인`/`자동충전꺼짐확인`·`구매잔액0확인`·`키지문` 일치) **전체를 일수 제한 없이 만료 빠른 순으로 구독보다 먼저 소진**하고, 모두 소진된 뒤 구독 계정 고정·순환으로 이어 간다(Fable·`--resume` 제외). 원격 `--로컬대체`는 서버 슬롯이나 계정 임대가 꽉 찼을 때 **합산 20초**만 확인하고 지시문 전송 전이라면 즉시 로컬 오푸스 워커로 전환한다.
- Gemini API 유료 키 하나와 회사 서버의 다음 결제 자리는 [트랙](_ops/트랙.md) §1에 있다.

<a id="current-ai-settings"></a>
## 현재 모델·생성 도구

2026-11-13 사용자 확정. 작업용 모델 버전·추론 수준·생성 도구 설정의 정본은 이 절이다. 아래 계정별 경과는 당시 기록이고 현재 선택값은 이 절을 따른다. 역할·검수 순서·비용 승인 조건은 [AI 운영 원칙](AI_운영원칙.md)이 정한다. 도구에서 실제 선택·확인할 수 없는 버전·추론 수준은 보장했다고 보고하지 않는다.

| 용도 | 현재 설정·실행 경로 |
|---|---|
| GPT 검수(백엔드 · Atlas · 설계)와 GPT 검사 눈 | 공식 Codex CLI, 단일 정본 `tools/lib/GPT검수모델.js`. **일상 코드 검수·그림/글 검사 눈(`검수묶음.mjs GPT`, `그림눈.js`, `뜻검사.js`, `path자료/GPT조사.js`, `지시문검수판.py`)은 `gpt-6.3-astra · high`**(필요 시 `--수준` 상향). **큰 기능 사전 설계 검토·핵심 아키텍처·결제/보안(T2)·대규모 개편은 `gpt-6.3-astra · xhigh`**(`검수묶음.mjs 준비 … --아스트라`로 봉인하면 1차·재검수에 자동 승계되며 한도 대체·생략 금지). 모두 Pro 구독 전용(무료 API 폴백 금지). 단발 모델 지정은 `SYNK_GPT_REVIEW_MODEL=<모델>`(단 `--아스트라`와 충돌·구형 아스트라 중단). 같은 묶음이 두 번 시간 초과(45분)면 `준비 --크기`를 줄여 나눈다. 낯선 사람 이해 시험관(`GPT시험관.mjs`)은 시청자 역할이라 이 값을 쓰지 않는다([경과 보관](_ops/보관/AI_계정과_크레딧_경과기록.md#2026-1112월-초-경과-이관-2026-12-07)) |
| Fable 검수 | 아래 Fable 설정·확인 절 |
| Gemini 검수·이미지·딥리서치 | 아래 카본 설정·확인 절. 계정·남은 몫은 「제미나이(카본) 계정」 절 |
| 카본 agy 계정(12-01 유호님 「다 쓰면 교체하는식으로」) | 12-07부터 역할마다 먼저 쓰는 계정이 다르다(카본 검수 unmet25, 몽골어와 현지어 대조 unmet23, 그 밖 yuhobuilds, 이 PC의 agy 기본 로그인 77yuhbs는 맨 뒤). 막히면 같은 표의 다음 계정으로 넘긴다(`tools/lib/제미나이역할.js`, [AI CLI 현장 노트](현장노트/AI_CLI.md#agy-roles-20261207)). 계정마다 따로 결제한 Ultra 20x라 몫이 따로다. unmet23 로그인은 파일 로그인으로 솔리오 계정 폴더 `AiSubscriptions\accounts\gemini-um23a7k2`에 있고, 솔리오 구독 관리도 이 로그인으로 unmet23 한도를 읽는다. 고르기는 `tools/lib/agy계정.js`, 강제로 고를 때는 `SYNK_AGY_ACCOUNT=unmet23`이다 |
| Gemini 메인(Antigravity 앱 · 네온) | 2.37.0(받을 때는 공식 `antigravity.google/download` 판을 먼저 견준다). 작업 폴더는 공용 작업본, 로그인은 `77yuhbs`. 규칙은 저장소 `AGENTS.md`와 전역 `~/.gemini/GEMINI.md`를 읽는다. 네온 작성 작업에도 카본 검수를 정식 포함한다([메인 번갈아 쓰기](AI_운영원칙.md#main-rotation)) |
| 마스코트·영상에 얹는 그림, 실사 정지컷·광고/공모전 그림·영상 | 아래 생성 도구 절. 마스코트와 영상용 GPT 구독 그림의 설정값은 그 절에서만 관리 |
| 드라마 말하기 앱의 웹툰 칸·인물 시트 | `node tools/GPT콘티굽기.mjs`(2026-10-30). 2026-11-03부터 OpenAI 월 API 크레딧은 받아 적기에만 쓰므로 이 도구는 늘 구독 경로(Codex 그림 도구 — 모델·품질은 지정하지 못한다)로 굽는다. 마스코트에 적용하지 않는다 |

### Fable 설정·확인

Fable로 검수할 때는 **5.2(`claude-fable-5-2`)**로만 부른다(2026-11-11 유호님 「앞으로 필요한 모든 페이블 검수는 5.1에서 5.2로」). 「fable」 별칭은 이 PC 설정이 `claude-fable-5-2`에 묶어 Opus 세션의 Agent `model: fable`도 5.2다(11-13 유호님 「모든 작업에 5.1이 아닌 5.2가 쓰여야」) — Fable 한 걸음 때문에 긴 세션을 Fable로 열지 않고, 헤드리스 CLI는 `--model claude-fable-5-2`, 키 통로는 5.1을 거절한다. 답 첫 줄의 모델 이름과 하위 에이전트 기록의 model 칸으로 5.2인지 확인하고, 아니면 Fable 결과로 쓰지 않는다([현장 노트](현장노트/AI_CLI.md#agent-model-fable은-claude-fable-5-1로-돈다--fable-52로면-세션-모델이-52인-세션에서-model-없이-띄운다-2026-11-11-claude)). 사용량 한도에 걸리면 바로 아래 승인된 대체 기준을 따른다.

<a id="fable-quota-fallback"></a>
### Fable 한도 대체

2026-11-13 유호님 「검수받을때 앞으로 페이블 한도때문에 안되면 오푸스 5.5로 자동으로 진행」. Fable 검수가 사용량 한도로 막히면 **Opus 5.5(`claude-opus-5-5`)**로 같은 검수를 자동 진행한다. 공식 Claude 앱·CLI의 기존 구독 통로를 쓰고, 실제 응답·실행 기록에서 모델을 확인한다. 한도 근거와 실제 모델을 검수 기록에 남기며 끝 보고에는 「Opus 5.5 대체 검수」로 적는다. 검수 범위·독립성·재검수·배포 조건은 [운영 원칙](AI_운영원칙.md#review-rules)을 따른다. 이 승인은 새 결제·추가 사용 크레딧을 켜는 승인이 아니다.

**다른 계정의 Fable이 먼저다(2026-12-14, [결정](_ops/결정.md)):** 이 계정의 Fable이 한도이거나 10% 아래여도 기다리거나 곧바로 Opus로 넘기지 않고, 몫이 남은 다른 구독 계정의 Fable 5.2로 같은 검수를 받는다. 묶음 검수(`검수묶음.mjs Claude`)는 이미 계정을 돌고, 최종 검수(`fable.md`)는 `node tools/페이블다른계정.mjs <검수 이름>`으로 받는다. Opus 5.5 대체는 모든 계정의 Fable이 막혔을 때만 쓰며, 최종 검수는 같은 명령이 멈추지 않고 계정을 다시 돌며 Opus 5.5로 이어 받는다(12-16).

**벽에 닿기 전에 넘긴다(2026-11-14 — 유호님이 물으신 「10% 남았으면 오푸스로 변경」을 반영):** 주간 Fable 몫이 10% 남았으면 한도 오류를 기다리지 않고 Opus 5.5로 넘긴다([운영 원칙 「한도」](AI_운영원칙.md#quota-handoff)). 남은 몫은 맡길 때마다 지금 값으로 잰다 — Claude 앱 세션은 `mcp__ccd_session_mgmt__get_usage`의 「Weekly · Fable」로 재고, 앞에 잰 값을 다시 쓰지 않으며, 잴 수 없는 통로에서는 한도 오류 원문이 근거다. 10% 아래로 내려간 뒤에는 수정 확인도 넘겨받은 Opus가 Fable의 지적까지 보고, 대체 검수자가 낸 지적은 몫이 돌아와도 그 검수자가 확인한다. 몫이 돌아오면 새 검수부터 Fable이다.

<a id="frontend-review-accounts"></a>
### 프론트 검수 실행 계정 참고

2026-11-13 유호님이 계정 별칭 `founder`·`unmet22`를 알려주신 것은 **당시 한도가 조금 남은 Claude 구독 계정 정보이며, 고정 계정이나 허용 계정 목록이 아니다.** 프론트 검수는 그때 사용 가능한 계정으로 진행하고 실제 인증 계정·남은 한도를 확인한다. 한도가 부족하면 유호님이 그때그때 한도 있는 계정을 전달하시므로 이후 받은 정보로 갱신한다. 이 계정 정보는 검수를 실행하는 Claude용이며 검수 대상 SYNK 화면에 로그인할 계정을 뜻하지 않는다.

<a id="gemini-carbon-settings"></a>
### 카본 설정·확인

**Gemini 검수·이미지·대외 장문 모델은 카본이다:** Gemini 웹(검수·그림)은 「카본」 + 가장 높은 사고 수준, `agy` 통로(서버 예약 조사 포함)는 `gemini-4-carbon-high`다(`agy`에 max는 없어 high가 최고). 표시 이름은 「카본」으로 통일하고(`tools/아르곤웹.js` 등 파일·기록 키의 옛 이름 `아르곤`은 내부 호환 유지), 옛 `gemini-4-argon` 요청은 `tools/lib/제미나이구독호출.js`가 카본 high로 자동 상향한다. **딥리서치만은 모드 메뉴의 「심층 분석 4 Neon」**을 쓰고 사고 수준은 건드리지 않는다(`tools/수요스캔/카본조사.js`). **미학 맹검**만 카본 높음이 300초 안에 대화를 못 만들어 사라졌을 때 `사라지면: 보통`(21분 뒤 1회)으로 다시 보내며 다른 카본 검수로 넓히지 않는다([현장 노트](현장노트/gemini_사진.md), 전환 이력은 [경과 보관](_ops/보관/AI_계정과_크레딧_경과기록.md#2026-1112월-초-경과-이관-2026-12-07)).

<a id="carbon-route"></a>
**카본 통로(12-16):** 화면, 백엔드, 영상 직시청 검수와 PC에서 글만 주고받는 예약 여섯의 카본은 Gemini Ultra 웹 여섯 줄이 먼저 받고 막힌 건만 agy로 간다. 웹 자리(동시에 둘), 영상 권리 동의(레퍼런스 분석 포함, 유호님 허락), agy에 남는 일은 [현장 노트](현장노트/AI_CLI.md#carbon-web-route-20261216)에 있다.

**카본 호출 통로는 Gemini 웹과 agy 구독 둘뿐이다:** 유료 Gemini API 키(`SYNK_보안\제미나이.txt`)는 비워 두고 Ultra 20x 월 $100 API 크레딧은 쓰지 않는다. 무료 프로젝트 키(`제미나이_무료.txt`)만 그대로 둔다.

### 생성 도구

- **마스코트 · 소품 · 그림 개그:** **GPT 이미지 2.6** 구독 경로(`tools/codex계정.js`, `synk.yuh` 1순위 고정 → `q121235`·`lalamerrose` 전환)로 굽는다(2026-11-13 재확정 · 2026-12-09 나노바나나 3 직접 비교 후 펠트 표정 연기·인물 일관성·무인 배치 우위로 GPT 2.6 유지 재확정). 마스코트는 정본을 생김새 참고로만 넣어 장면과 한 장으로 새로 굽고, 소품·뜻 그림은 편에 맞게 판에 구워 오린다(S17, `tools/펠트판_칸오리기.py`). 펠트 캐릭터·마스코트·소품은 API로 굽지 않는다. Codex 구독 경로에 모델 선택칸이 없어 실제 버전·추론 수준을 확인하지 못하면 그 한계를 기록한다.
- **일반 사진 · 화보 · 제품 · 텍스트 이미지(2026-12-09 유호님 확정):** 추가 크레딧이 들지 않는 **Gemini Ultra 웹 나노바나나 3(「카본」 + 사고 수준 「높음」)**를 기본으로 쓴다(12-08 출시 · 12-09 실측 비교: 한글·영문 텍스트, 새로운 구도·배경 재창조, 2720×1530 고해상도 우위). 계정별 순차 배포 중이라 `yuhobuilds` 등 나노바나나 3 신형 `/image` 화면이 적용된 계정을 확인해 쓰고, 결과 우측 하단 작은 Gemini 워터마크는 배포 전 크롭·정리한다([현장 노트](현장노트/gemini_사진.md#nb3-rollout-20261209)).
- **영상 제작 그림(이미지 콘티 · 시작/끝 그림 · 정지컷, PULSE 웹드라마 「Still」 포함):** 정본 얼굴 싱크로율과 워터마크 없는 무인 CLI 자동화가 중요한 영상 제작 시작컷·연속 컷은 기존처럼 **드리미나 Seedream 5.5**를 유지한다(2026-11-19 고정 · 2026-12-09 이원화 재확정 — `tools/시드림그림.py`, 기본 `unmet23` CLI, 웹드라마 「Still」은 `77yuhbs` `ultra` CLI 참조 10장·은색 칠 두 단계, [Seedream 비용](마케팅/PULSE_웹드라마_연재_20261113/Seedream_비용_20261114.md)). 시안(색감 견본 · 후보 고르기 · 콘티 확인용)은 `--해상도 1K`(장당 6크레딧)로 굽고, 실제 영상에 쓸 시작 그림만 `2K`(장당 9크레딧)로 굽는다(11-19 「시안때는 2k로 쓸 필요 전혀 없어」). 영상 제작 그림에 옛 GPT Sunburst, Higgsfield 이미지, 별도 과금 API를 쓰지 않는다.
- **유호님 실사 얼굴 화보 · LoRA 학습 사진:** Gemini Ultra 웹(`77yuhbs`)의 「카본」 + 가장 높은 사고 수준으로 굽는다([카본 설정·확인](#gemini-carbon-settings), 고정 얼굴 세트 [만족 사례 장부](마케팅/제작양식/만족사례_장부.md) S21·S24 — 대화마다 새로 열고 참조 사진을 붙인다).
- **영상:** 매일 편(LAB 21시 이야기 · synkbrief · yuhobuilds)은 다섯 Ultra 계정 Flow **Omni 1.2 Flash + 4K 업스케일** 전용이다([제작 절차](마케팅/기획장부/제작절차.md#daily-omni-20261126), `Veo 3.1 Lite` 미사용). **당분간 3D 단편·PULSE 실사(LAB 14시 포함) 모두 fal.ai HappyWan Prime**(`alibaba/happy-wan/prime/reference-to-video` + `tools/해피완60fps.py` 실사 기본 `cinema24` · 3D `--모드 60fps`, 무TTS 자동 음성, 12-10 확정 · `S81`, [제작 규칙](마케팅/제작양식/AI광고영상_제작규칙.md))을 우선 주력으로 쓰고, **드리미나 Seedance 2.5**(22,341cr · 2027-02-20 만료)는 **Seedance 3.0 대비 보존**·핵심 공모전만 선별한다. 구형 `Wan 3.0` 미사용.
- **모든 노래 · 백그라운드 뮤직(BGM) Suno 단독 전담(2026-12-09 유호님 확정):** 보컬 곡(MV·CM송·숏폼 송)과 모든 BGM·연주곡은 **Suno(`v6.1`, `founder113` Premier 우선 → `unmet23` Pro)**만 쓴다. **BGM은 매번 새로 뽑지 말고 보유 창고(`docs/홍보물/BGM/` · [음악 자산 장부](음악자산_장부.md))를 먼저 재사용**하며 없는 결만 새로 뽑아 보관한다. **ElevenLabs Music API(`music_v1`), Lyria 등 타 AI 음악 생성기는 절대 쓰지 않는다**([일레븐랩스 기능표](일레븐랩스_기능표.md)).
<a id="아르곤-계정"></a>
## 제미나이(카본) 계정

- **계정 구성(Ultra 20x 여섯 + 가족 둘):** `77yuhbs@gmail.com`(관리자, 가족 `synk.yuh · unmet22`, 자리 3 남음)과 따로 결제한 `unmet23@gmail.com`(11-26)·`yuhobuilds`(12-04, 가족 없음)·`unmet25@gmail.com`(12-05, ₩300,000/월 · 30TB · 가족 없음)·`77unmet`(12-09, ₩300,000/월 · 30TB · 가족 없음)·`unmet29`(12-10, ₩300,000/월 · 30TB)을 쓴다. 업무 Google Docs/Sheets는 기존 `unmet23` 연결·공유 범위를 유지하고 유료 Gemini API로 넘어가지 않는다.
- **Gemini 웹(앱) 여섯 줄:** 웹 몫은 계정마다 따로다. 여섯 계정(`77yuhbs · unmet25 · 77unmet · synk.yuh · unmet22 · yuhobuilds`)이 ego `Profile 7`에 로그인돼 있고 `synk-vendor/_공용차례/차례.py`의 `gemini` 줄 `a~f`가 빈 줄을 쓴다(`tools/아르곤웹.js` · `tools/미학맹검.js`). 12-07부터 역할의 첫 계정 줄부터 잡고 일마다 새 탭으로 보낸다([현장 노트](현장노트/gemini_사진.md#gemini-roles-20261207)). 77unmet·unmet22 복구 알림은 무시한다(11-14). 웹 사진은 워터마크 끔 · 카본 높음 · 머리색 hex · 「혼자 나오게」를 적고 ego에서만 한다.
- **공식 CLI(agy)와 서버 예약 조사:** 가족끼리는 agy 몫을 공유하므로 `tools/lib/agy계정.js`가 전용 폴더 `77yuhbs`(`gemini-77yuhbs0`)·`unmet23`(`gemini-um23a7k2`)·`yuhobuilds`(`gemini-f9aedei0`)·`unmet25`(`gemini-um25a8k4`, 12-05 OAuth·솔리오 등록 완료)·`77unmet`(`gemini-77unmet0`, 12-09 솔리오·역할표 등록 완료)·`unmet29`(`gemini-um29a8k4`, 12-10 솔리오·역할표 등록) 여섯 계정을 자동 전환한다(`AiSubscriptions\accounts\`). 서버 예약 조사(`synk-auto-1`, 매일 05:00 `full`)는 `gemini-4-carbon-high`로 돌며 주 계정 `77yuhbs`와 예비 계정 `unmet25` 모두 OAuth 연결 완료(12-06 실측 정상, [운영 안내](../tools/argon-schedules/README.md)).
- **월 크레딧:** Ultra 20x마다 Flow 월 25,000(+일 50, 이월 없음)과 Google 개발자 프로그램 월 $100 Cloud 크레딧(77yuhbs `…CE0D07`, unmet23 `…F1B948`, yuhobuilds `…AC5283`, unmet25 `…F69636` 12-07 선불 ₩40,000 입금 활성 · 환영 ₩403,070 + 월 $100 ₩134,357 항상 적용 · ₩10,000 예산 경보 완료, 77unmet `…FB4FC7`·unmet29 `…EA5590` 12-10 각 환영 ₩403,070 + 월 $100 ₩134,357 항상 적용 완료(예산 경보는 프로젝트 연결 시 설정), [돈장부](_ops/돈장부.json))이 들어온다. `agy /credits`의 별도 구매 크레딧은 켜지 않는다. 10~11월 실측 이력은 [경과 보관](_ops/보관/AI_계정과_크레딧_경과기록.md#제미나이카본-계정)에 있다.

## GPT

- **굽기·구현 워커 계정 배분(구독, 2026-12-09 · 12-12 전면 6.3 확정):** 성역 격리(`--검수전용`)와 아스트라 주간 40% 하한선은 폐지했다. **이미지 굽기(`tools/codex계정.js exec`)**는 `bake3(synk.yuh, Plus · 굽기우선)`을 1순위로 고정하고, 한도에 걸리면 `bake2(q121235, Pro)`와 `bake1(lalamerrose, Pro)`로 넘어가 한도 있는 계정을 쓴다(장부 미설정·빈 장부·손상 시 본 계정 `~/.codex`로 폴백하지 않고 종료 3). **백엔드 구현 워커(`tools/GPT워커.js`)**는 단일 모델 `astra`(`gpt-6.3-astra`, 3단 추론: 일상 `high` 60분/무응답 15분 · 중급 `xhigh` 90분/무응답 20분 · 대규모 리팩터링·핵심 전면 `max` 무제한/무응답 30분, `--모델 sol` 제거)로 `워커허용계정`/`워커허용메일`에 등록된 Pro 워커 계정(`bake2(q121235)`, `bake1(lalamerrose)`) 중 잔여 주간 한도가 많은 계정을 0%가 될 때까지 자유롭게 쓴다(이미지 굽기 1순위 `synk.yuh` 및 Plus 계정 제외). GPT 검수(`검수묶음.mjs GPT`)는 일상(`gpt-6.3-astra high` · Pro 전용 → 전 Pro 100% 시 판정표 타사 대체)과 핵심·설계·Atlas·T2(`--등급 핵심`/`--아스트라` `gpt-6.3-astra xhigh`, Pro 전용 · 대체·생략 금지)로 이원화한다. 구독 `codex exec`에 API 키 변수를 넘기지 않으며 한도 초과 과금은 없다.
- **수집 서버(`synk-auto-1`) GPT(12-09 성역 격리 · 12-12 6.3 전환):** `/etc/synk-collect/config.json`에 `gpt.accounts = ["bake2", "bake3"]`, `gpt.protectedAccounts = ["bake1"]`로 운영해 `bake1`을 완전 제외하고 모델은 `gpt-6.3-astra`(일반 수집 `high` · 판정 `medium`)로 돌린다(`줄.mjs` 빈 목록 `bake1` 묵시 폴백 제거·`부르기gpt.mjs` 몫/손상창 fail-closed). 로그인 자리는 `/var/lib/synk-collect-gpt/.codex-<이름>`이며 `node tools/수집서버/설치.mjs --로그인 gpt <이름>`으로 옮긴다([현장 노트](현장노트/AI_CLI.md#codex-server-device-login)). 주간 문턱은 벤치마킹 90%·수집 95%·판정 98%다.
- **OpenAI 월 API 크레딧(11-03 · 11-05 확정):** 결제 수단 없는 `synk.yuh` · `q121235` Personal 조직 무료 크레딧을 **WORLD 말하기·수업 녹음 받아쓰기**(`gpt-transcribe`, talk `WORLD_SPEAKING_OPENAI_API_KEYS` = `synk.yuh → q121235 → lalamerrose` · `OPENAI_API_KEY` → `TRANSCRIBE_OPENAI_API_KEYS` = `q121235 → lalamerrose`, 12-04에 lalamerrose를 더하고 카드가 붙고 크레딧이 바닥난 unmet23 OpenAI 키를 뺐다)와 **「제2의 나」 사진 아바타 시범**(전용 프로젝트 `synk-me2-photo`, 서버 상한 $30, PC 용도 사진은 꺼짐)에만 쓴다. `tools/lib/오픈AI키.mjs`가 용도 외 호출을 종료 3으로 막는다(`tests/오픈AI크레딧길.test.mjs`). GPT 검수(용도 「검수」)는 이 목록에 넣지 않고 아래 줄의 허용 목록 · 상한 · 장부 문을 따로 지난다. 콘티 굽기(`GPT콘티굽기.mjs`)와 이해 시험관(`GPT시험관.mjs`)은 구독 경로(`tools/codex계정.js exec`)만 쓴다. 10~11월 크레딧 실측과 키 교체 이력은 [경과 보관](_ops/보관/AI_계정과_크레딧_경과기록.md#gpt)에 있다.
- **GPT 구독 몫이 다 찼을 때의 API 크레딧 길(비아스트라 모델 전용 · 12-12 전면 6.3 전환 뒤 아스트라 미사용):** **`gpt-6.3-astra`(일상 `high` · 핵심 `xhigh` 모두)는 단가가 4배라 Pro 구독 전용이며 이 길을 타지 않는다(단가표에도 미등록).** 비아스트라 모델을 `SYNK_GPT_REVIEW_MODEL`로 지정하거나 허용 단가표에 등록된 모델만 모든 Pro 계정이 100%일 때 `tools/lib/오픈AI키.mjs` Responses API(바탕 모드 · 결제 수단 없는 허용 목록 `~/SYNK_보안/openai_검수몫.json`: `q121235-review` → `synk.yuh` → `lalamerrose-review`, 31일·하루 상한 각 $1,000, 장부 `~/SYNK_보안/openai_검수장부.jsonl`)를 쓴다. 무인 자기 개선 관문과 알림 고침은 `--API크레딧안씀`으로 끈다. 새 키는 `검수키등록` 뒤 쓰고, 조직에 결제 수단을 붙이기 전에는 허용 목록에서 뺀다. 세부 규칙·결제 수단 확인일(40일 주기)은 [AI CLI 현장 노트](현장노트/AI_CLI.md#gpt-review-api-allowlist), 12-02~04 경과는 [경과 보관](_ops/보관/AI_계정과_크레딧_경과기록.md#2026-1112월-초-경과-이관-2026-12-07)에 있다.

## Claude API 크레딧

<a id="shared-free-credits"></a>
- **원칙(10-17~11-12 확정):** 결제 수단·충전 잔액·자동충전 없는 Console 조직 키만 순환 목록(`~/SYNK_보안/`)에 넣고 만료가 가까운 계정부터 쓴다(`tools/lib/클로드키.js`). 무료 크레딧 호출은 비용 때문에 묻지 않고 쓴 양만 보고하되 운영과 나눠 쓰므로 큰 일괄은 나눠 보낸다. 구독으로 못 하는 일(서비스 속 AI · 서버/봇 · Batch API · `/synk_cloud`)에 우선 쓰고, 구독이 막혔거나 소멸 예정 크레딧이면 무인 작업에도 쓴다. Fable은 이 크레딧으로 열리지 않는다.
- **부르는 길:** API 호출·일괄은 `tools/lib/클로드키.js`(`보내기`/`배치보내기`), 무인 CLI는 `node tools/크레딧실행.js`, 클라우드 작업은 `tools/클로드클라우드.js`. 현재 잔액·상태는 `node tools/lib/클로드키.js --상태`로 읽는다.
- **갈아타기(결제 수단 없는 조직 기본, `unmet29`는 12-09 공용 목록 추가하되 `워커제외: true`로 오푸스 워커 소진만 분리, 카드 붙은 `unmet23`·`77yuhbs`는 Console 자동충전 OFF·구매잔액 $0 확인 + 장부 예약/누적 상한 + `--max-budget-usd` 3중 보호로 `프로모소진키`·검수 `한도키` 연결):**

| 쓰는 곳 | 키 차례 | 바닥날 때 |
|---|---|---|
| 무인 작업 · 팁 적용안 · SNS 댓글 소통 · 오푸스 워커(`클로드_키목록.json`) | `프로모소진키`(`unmet23` 상한 $170 → `77yuhbs` 상한 $195 · 12-20 만료 · 일수 제한 없이 1순위 우선) + 결제수단 없는 `키` 7계정(`unmet29`[`워커제외: true` · $199.99 · 12-21 만료] + 6계정 `unmet27 · unmet25 · hoyoointernational · 77unmet · founder · unmet22`) | 잔액 부족 · 안전상한 도달 시 다음 키 → 구독 |
| GPT 중계 · 검수 · 일괄(`클로드_키목록_검수.json`) | `unmet23 · 77yuhbs`(한도키 · 상한 $170/$195 · 12-20 만료) + 위 6계정 | 같은 순환 규칙 |
| 헤르메스 DM | 기본 `unmet25` → `founder · unmet27 · 77unmet · yuhobuilds · unmet22` | 오류 시 다음 키(이전 키 1시간 쉼) |
| talk 강사 도우미 · WORLD 쓰기·말하기 · 인스타 DM | 강사·WORLD: `synk.yuh → unmet29 → founder → unmet25 → unmet27 → 77unmet → yuhobuilds → unmet22 → hoyoointernational`(강사 목록 `COMPANION_…_KEYS`는 첫 키 synk.yuh를 뺀 같은 차례), DM은 `founder`부터 같은 8계정 뒤 `hoyoointernational`. PATH 번역은 `yuhobuilds → unmet27 → unmet25 → hoyoointernational`. hoyoointernational은 12-04 운영 비밀값에 더했다(유호님 「학생 앱 서버 목록에 hoyoo랑 lalamerrose 둘 다 더하자」) | 거절 시 다음 키 |
| 솔리오 사업계획서 심사(회사 서버 `SOLIO_BIZPLAN_ANTHROPIC_API_KEY`와 `_2` ~ `_9`, 12-04) | `unmet29 → founder → 77unmet → unmet22 → synk.yuh → yuhobuilds → unmet27 → unmet25 → hoyoointernational`, 그 뒤 `PATH_CASES_ANTHROPIC_API_KEY` | 크레딧 · 인증 · 결제 · 권한 거절이면 그 키는 6시간 쉬고 같은 차례를 다음 키로 보낸다(429 · 5xx는 그대로). 모두 쉬면 심사가 서버 쪽 실패로 닫히고 그 표는 되돌려진다 |
| talk AI 교정(`correct`) · 관찰 초안(`teach/observation`) | 첫 키 → `founder → unmet25 → unmet27 → synk.yuh → unmet29 → 77unmet → yuhobuilds → unmet22 → hoyoointernational`(12-04) | 예약 금액 내 교체(일괄은 만든 키로 회수) |

계정별 조직 ID·표시 이름·10~11월 Console 실측 이력은 [경과 보관](_ops/보관/AI_계정과_크레딧_경과기록.md#claude-api-크레딧)에 있다.

<a id="claude-subscriptions"></a>
## Claude 구독 계정

- **활성 구독 계정(아홉 계정):** `77yuhbs · unmet23 · unmet25 · unmet27 · unmet29 · founder` · `77unmet · unmet22 · hoyoointernational`(`yuhobuilds` 12-11 만료 삭제). 앱·세션 공유 미러·PC 계정판에 들어 있다. Code 탭 활성 계정은 `CLAUDE_CODE_USER_EMAIL`로 본다(`.claude.json`은 앱 전환 뒤에도 옛 계정을 가리킬 수 있음).
- **5시간 한도와 검수 계정:** 5시간 한도는 인증된 Ultra(`77yuhbs`)에서만 풀렸으며 주간 한도가 실제 상한이다(`/이어서`로 세션을 한꺼번에 깨우면 주간 몫이 급감). 검수 계정은 고정하지 않고 그때 한도가 남은 계정으로 돌린다. 구독 시작일·메일함 순번 이력은 [경과 보관](_ops/보관/AI_계정과_크레딧_경과기록.md#claude-구독-계정)에 있다.

## Gemini 구독 대체

- 무료 API 문(`~/SYNK_보안/제미나이_무료.txt`, 77yuhbs 「SYNK Free Voice Test」)이 429에 막히면 `tools/lib/제미나이호출.js`가 구독 통로(agy)로 한 번 대체한다(유료 Vertex 전환 금지, CI·대량 검문 기본 제외). 무료 등급은 구글 학습에 쓰이므로 내부 글·대본만 넣고 학생·고객 자료는 넣지 않는다([경과 보관](_ops/보관/AI_계정과_크레딧_경과기록.md#gemini-구독-대체)).

<a id="higgsfield"></a>
## 힉스필드

- **구독 해지(11-07) · 0크레딧:** `founder`와 기본 칸 모두 무료 0크레딧이며 되도록 쓰지 않는다. 영상·100크레딧 초과 묶음은 견적을 들고 먼저 여쭙는다. 자잘한 생성은 모두의창업 **MonoGPT Biz-Pro**(`monogpt.kr/apps/video`, 2027-01-31까지, ego 로그인)를 쓴다. 옛 CLI/MCP 기록은 [경과 보관](_ops/보관/AI_계정과_크레딧_경과기록.md#힉스필드)에 있다.

<a id="dreamina"></a>
## 드리미나

- **주력 계정 `unmet23`:** CLI `--profile unmet23`(Advanced 분기 · `vipLevel: maestro`, ~2027-02-17, 자동갱신 끔, 12-09 22:38 실측 잔액 **22,341크레딧** · 만료 2027-02-20, 캔버스 `~/.ai-tools/dreamina-canvas/캔버스_unmet23.txt`, 워터마크 삭제 켜짐). 12-09 유호님 확정(「시댄스는 3.0 나올 수도 있으니 아껴 두고 당분간 해피완 실사로 만들자」)에 따라 남은 크레딧은 Seedance 3.0 대비 보존하며 공모전·특수 컷에만 선별 사용한다. `77yuhbs`(`--profile ultra`)는 만료·환불 완료.
- **주의:** 잔액은 Bash에서 `auth account --profile unmet23`(또는 `ultra`)로 읽는다(PowerShell은 로그인 풀림처럼 보임). 하루 몫 120은 그날 드리미나 웹을 한 번 열어야 붙고, Seedream 5.5 무제한은 웹 「Unlimited」 스위치에만 붙는다(CLI 2K 9크레딧, 1K 6크레딧). 시댄스 2.5 720p는 11-26부터 초당 37크레딧이다. 충전 권유 시 금액과 계정 이름을 함께 적는다([경과 보관](_ops/보관/AI_계정과_크레딧_경과기록.md#드리미나)).

<a id="fal-ai"></a>
## fal.ai (HappyWan Prime)

- **계정 `unmet23`(키 `~/SYNK_보안/fal_unmet23.txt`, 선불 종량제 · 자동충전 끔 · 12-09 등재):** `alibaba/happy-wan/prime/reference-to-video`(최대 45초 · 참조 50장, 720p $0.14/초 · 1080p $0.28/초, Standard $0.10/초, 12-14까지 반값). **오리지널 5종 3D + PULSE 실사 주력**으로 쓰고, 4프레임 멈춤은 `tools/해피완60fps.py`(실사 기본 `cinema24` 24fps+9단계 180도 셔터+컷 분할, 3D `--모드 60fps`, `S81`)로 보정한다. 실사 대사는 무TTS **해피완 기본 자동 음성(`audio: true`)**을 쓴다(12-09~10 실측 통과).
- **12-15 잔액 소진:** 08시 반쯤 해피완 요청이 올리기 준비 단계부터 HTTP 403 「User is locked. Reason: Exhausted balance」로 막혔다. 잠긴 동안은 접수도 결제도 되지 않는다. 충전은 금액을 정해 유호님께 여쭙는다(이날 VR 테마파크 첫 화면 움직임은 충전하지 않고 기각). 같은 해피완 프라임의 `alibaba/happy-wan/prime/image-to-video`는 `start_image_url`과 `end_image_url`을 받는다(가격 같음: 480p $0.068/초, 720p $0.14/초, 1080p $0.28/초, 그림 입력은 무료). 같은 그림을 처음과 끝에 넣으면 이음매 없는 되풀이 영상이 되는 구조이나 아직 구워 보지 않았다.

## 허깅페이스

- **계정 `q121235`(PRO 월 $9, 자동 충전 끔):** ZeroGPU 일 2,400초(40분, `xlarge` 2배), 월 $2 선불 잔액(Inference Providers · Jobs · 넘침 공용, 월 상한 $1.80 · 절대 최대 $2.00), ZeroGPU Space 10개(활성 5/10, 옛 Space 5개 무손실 `PAUSED`), 비공개 저장소 1TB. Jobs 유료 GPU와 충전은 사전 승인.
- **기본 자동 활용(2026-12-04 개편, 세부 명령·실측은 [허깅페이스 현장 노트](현장노트/허깅페이스.md)):**
  - 자동 우선 도구: 누끼(`tools/AI누끼.py`), 노래 보컬 분리(`tools/노래검수.py`), 화자 분리 자막·영어 번역·업스케일(`tools/허깅페이스.py`)은 플래그 없이 우리 비공개 Space(`synk-media-studio`, `synk-audio-diarize`)를 먼저 쓰고 몫 밖·실패·개인 경로(`yuho`·`실존`·`학생`·`고객` 등)면 로컬로 자동 폴백한다(남의 공개 Space는 `--남에게보내도됨` 필수).
  - 공개 체험·추론·1TB 매일 백업: 구독자 무료 체험 Space(`q121235/synk-bg-studio`), 월 $2 추론(`tools/lib/허깅페이스추론.py`·`.js`, 공용 장부·$1.80 상한), 매일 06:10 자동 1TB 동기화(3D·PULSE 정본 LoRA, 실존 얼굴 차단)·Space 3곳 깨우기(`tools/허깅페이스자동.py`) 및 09:00 `tools/아침점검.js` 이상 알림. Space 목록 `tools/lib/허깅페이스_space.json`, 경과 [경과 보관](_ops/보관/AI_계정과_크레딧_경과기록.md#허깅페이스).

## 코랩

- **한국 계정 유료 코랩 미지원(11-11·11-14 실측):** 77yuhbs·unmet23 모두 잔액 0·T4뿐이며 나라 우회 금지. 열리면 「코랩 먼저 → 로컬」 순서로 무거운 GPU 작업(유호님 얼굴 LoRA 등, 학생·고객 사진 제외)에 쓴다. 77yuhbs Cloud Compute Engine은 API만 켜 둔 채 VM 없이 대기 중이다([경과 보관](_ops/보관/AI_계정과_크레딧_경과기록.md#코랩)).

## 일레븐랩스

- **Creator(월 $22, `unmet23@gmail.com`, 12-04 갱신, 키 `~/SYNK_보안/elevenlabs.txt`):** 새 배역 일레븐 v4, 소리·받아쓰기·더빙·효과음은 [일레븐랩스 기능표](일레븐랩스_기능표.md)를 먼저 본다. **단, 음악·BGM·노래 생성(`POST /v1/music`, `music_v1`)은 보컬 곡과 백그라운드 뮤직(연주곡) 모두 절대 금지한다(2026-12-09 유호님 확정 — 모든 노래와 배경음악은 무조건 Suno `v6.1`).**

## 그록

- **계정 `unmet23`(`grok.com` 웹 결제, 12-07 Premium 전환 완료):** 월 ₩45,000(세금 별도, 옛 `77yuhbs` Google Play Ultra 12-05 만료 완료). 수집 서버와 [클라우드 홍보 봇 4개](_ops/그록봇_루틴.md#roles-1216), PC 실험을 운영한다(경과는 [경과 보관](_ops/보관/AI_계정과_크레딧_경과기록.md#2026-1112월-초-경과-이관-2026-12-07)).
