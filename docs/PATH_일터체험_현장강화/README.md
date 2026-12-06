# PATH 일터 체험 현장 강화, 이어붙이기 설계

2026-12-06. 호텔 프런트(1순위)와 해외영업·무역 사무(2순위)로 일터 체험을 실제 한국 현장에 더 가깝게 만드는 파일럿이에요. 이번에는 장면표와 화면을 건드리지 않고, 현장 데이터와 그 데이터를 지키는 도구, 그리고 클로드 세션(입체 첫 화면과 계정 기록 작업)이 끝난 뒤 충돌 없이 붙일 설계만 만들었어요.

## 지금 있는 것

| 무엇 | 어디 | 상태 |
| --- | --- | --- |
| 현장 데이터 2종 | `experiences/path-vr/workday/reality/hotel-front.json`, `trade-office.json` | `node tools/path일터현장/validate.mjs` 통과 |
| 데이터 규격과 검사 | `tools/path일터현장/schema.mjs`(`validateReality`), `validate.mjs` | 장면표와 같은 금지 낱말 일곱 개를 `job-schema.mjs`에서 직접 가져와 써요 |
| 수집 도구 | `tools/path일터현장/collect-jds.mjs`(채용공고), `collect-yt.py`(현직자 영상 자막), `profiles.mjs`(직종 틀) | 원자료는 `.tmp/path-reality*`에만 둬요 |
| 실무 개편안 | [호텔 프런트](hotel-front_실무개편안.md), [해외영업·무역](trade-office_실무개편안.md) | 샘플 JSON 8개가 지금 장면표에 끼웠을 때 `validateJob`을 통과해요 |
| 시험 | `tests/path-workday-reality.test.mjs` | 데이터, 검사기, 수집 순수 함수, 샘플 8개를 모두 봐요 |

왜 이렇게 나눴냐면, 지금 `hub.mjs`, `play.mjs`, `job.json`, `server.mjs`, `tools/package-path-workday.mjs`를 클로드 세션이 고치고 있기 때문이에요. 같은 파일을 두 세션이 동시에 고치면 한쪽의 일이 덮이니, 이번에는 새 파일만 만들고 붙일 자리는 이 문서에 줄 단위로 적어 두었어요.

## 이어붙이기 3단계

### 1단계. 체험 전후의 「현장 현실 리포트」 카드

학생이 일터를 고르기 전(첫 화면의 일터 카드)과 체험을 마친 뒤(맺음 단계)에 `reality/<id>.json`의 몇 칸을 보여 주는 카드예요. 체험 전에는 「이 일이 실제로 어떤지」를, 체험 뒤에는 「오늘 겪은 일이 현장에서는 이렇게 돌아가요」를 보여 줘요.

- **읽는 곳**: `play.mjs`가 일터를 열 때 `fetch(new URL('../reality/<id>.json', jobBase))`처럼 같은 폴더 안 상대 주소로 읽어요(`play.mjs` 98행 근처의 `fetch`와 같은 꼴, `cache: 'no-store'`). 파일이 없거나 `validateReality`를 통과하지 못하면 카드를 그리지 않고 체험은 그대로 열려요. 페이지 쪽 검사는 `schema.mjs`를 브라우저에서 바로 읽을 수 없으니(`tools/` 아래라 공개 목록 밖), 붙일 때 `schema.mjs`의 검사 부분을 `workday/engine/reality-schema.mjs`로 옮기고 `tools/path일터현장/schema.mjs`는 그 파일을 다시 내보내게 바꿔요.
- **보여 줄 칸**:
  - 체험 전: `marketSignals` 가운데 `pct`가 큰 셋(예: 호텔 「고객 응대와 클레임 처리 81%」, 「외국어 71%」, 「교대와 야간 64%」), `stresses`의 `title` 셋, `disclaimer` 한 줄.
  - 체험 뒤: 그 일터에서 학생이 고른 `work` 걸음과 이어지는 `rookieMistakes` 한두 개(아래 표처럼 걸음 id와 실수 id를 잇는 작은 표를 `reality` 파일에 `links`로 더해요), `survivalScripts` 둘, `foreignerHurdles` 전부.
- **서버 공개 목록에 더할 곳**: `experiences/path-vr/server.mjs`의 `workdayJobFiles()`(19행부터) 안, 일터마다 `job.json`과 `manifest.json`을 넣는 줄(29~30행) 바로 뒤에 `reality/<id>.json`이 있고 `validateReality`를 통과하면 `workday/reality/<id>.json`을 넣어요. 열린(`open`) 일터만 넣는 지금 규칙을 그대로 따라요. 검사 모듈을 `engine/reality-schema.mjs`로 옮겼다면 `WORKDAY_PUBLIC`(18행)의 `engine/` 목록에도 그 이름을 더해요.
- **꾸러미 도구에 더할 곳**: `tools/package-path-workday.mjs`는 `workdayJobFiles()`가 준 목록을 `published`로 걸러 쓰기 때문에(84행) 따로 목록을 만들 필요는 없어요. 다만 84행의 거름이 `file.split('/')[2]`(일터 id 자리)를 보므로 `workday/reality/<id>.json`은 그 자리에 파일 이름이 와요. `filter`를 `file.startsWith('workday/reality/') ? published.has(path.basename(file, '.json')) : published.has(file.split('/')[2])`로 바꿔야 공개를 허락받은 일터의 현장 데이터만 실려요. 89행의 「승인된 파일」 검사는 `publicFiles()`(75행)에서 오니, 새 파일이 git에 올라가 있어야 해요.
- **시험**: `experiences/path-vr/tests/interview-server-package.test.mjs`에 「열린 일터의 reality 파일이 공개 목록에 있고, 열리지 않은 일터의 것은 없다」를 더해요.

| 걸음 id(개편안 샘플) | 이어 보일 신입 실수 id |
| --- | --- |
| 호텔 `room-assign` | `room-status-misread` |
| 호텔 `billing-find` | `ota-double-billing`, `preauth-as-sale` |
| 호텔 `authority` | `over-promise` |
| 호텔 `cash-float` | `cash-float-mismatch` |
| 무역 `cif-extra` | `incoterms-confusion` |
| 무역 `ship-plan` | `rollover-late` |
| 무역 `draft-match`, `free-time` | `bl-draft-unchecked`, `demurrage-bomb` |
| 무역 `confirm-mail` | (스트레스 `one-person-many-roles`) |

### 2단계. 지금 `job.json` 다섯 장면의 실무 개편

일터마다 개편안 문서에 지금 장면의 한계, 새 다섯 장면 설계표, 바로 붙일 JSON 샘플 네 개가 있어요. 붙이는 규칙은 이래요.

1. **엔진을 고치지 않아요.** 샘플은 지금 걸음 종류(`line`, `say`, `work`, `relay`, `report`)와 `when`, `retry`, `tool.rows`, `tool.note`만 써요. 시험이 샘플을 지금 장면표에 하나씩 끼워 `validateJob`을 돌려, 원래 장면표에 없던 오류가 하나도 생기지 않는지 봐요.
2. **지금 장면의 장점을 지워 없애지 않아요.** 호텔의 개인정보 보호(`privacy`), 욕설 넘기기(`abuse`), 외국 손님 말 옮기기(`room-cold`)와 무역의 정보 유출 거절(`info`), 반입 마감 배 고르기(`ship-pick`)는 그대로 두고, 빈 곳에 샘플을 끼워요.
3. **장면 하나는 9분을 넘기지 않아요.** 늘어난 걸음은 다른 장면으로 나눠요(`scene.minutes <= 9`).
4. **기록 문장이 바뀌면 문장 표를 다시 만들어요.** 새 `record` 문장은 `tools/path-workday-phrases.mjs`로 `engine/record-phrases.mjs`에 넣고, `계정기록_설계.md` 5절의 순서(문장 표, 서버 번들, 일터 글 순)로 올려요.
5. **선택적 확장은 나중에 엔진 쪽에서 해요.**
   - 시간 압박 표시: `work`나 `say`에 `pressure: { label, value }`를 두고 화면 위에 작게 보이기만 해요. 시간을 재지 않고, 기록에도 남기지 않아요(성적처럼 읽힐 수 있어서예요).
   - 보상 권한 선 안내: 지금은 `tool.note`와 `notes`로 충분하고, 장면을 넘어서 늘 보이게 하려면 `hud.mjs`에 작은 칸을 더해요.

### 3단계. 학생용 「첫 출근과 면접 생존 키트」, 고용주용 「현장 현실 이해와 대비 확인서」

체험 기록 한 장(`buildRecord`)은 그대로 두고, 그 곁에 두 장을 더 붙이는 설계예요.

**학생용 생존 키트**는 기록이 아니라 읽을거리예요. `reality/<id>.json`의 `toolkitTerms`, `survivalScripts`, `foreignerHurdles`, `interviewQuestions`를 맺음 단계 뒤 「더 읽기」 쪽이나 PDF 한 장으로 보여 줘요. SYNK 이름으로 학생을 평가하는 문장이 하나도 없으니 기록 문장 표와 상관이 없어요.

**고용주용 확인서**는 `employerTrustBridge`를 써요. 지키는 선은 이래요.

- **금지 낱말 일곱 개**(`추천`, `적합`, `합격`, `검증`, `보장`, `점수`, `등급`)는 `validateReality`가 장면표와 같은 규칙으로 막아요. 제도 이름(`고용추천`, `호텔업 등급결정 요령`)만 `allowedTerms`로 통째로 허용해요. 확인서는 「무엇을 겪었고 무엇을 골랐는지」만 적고, 판정이나 의견을 쓰지 않아요(`boundary` 칸의 문장이 그 약속이에요).
- **기록 문장 표와 부딪치지 않게**: 확인서의 항목(`checks[].label`)은 체험 기록의 칸이 아니라 고정된 안내 글이에요. 학생이 실제로 그 걸음을 지났는지는 기록의 `turns`, `tools`, `choices`(지금 `record.mjs`가 만드는 칸)를 그대로 보고 「이 걸음을 지남」 표시만 붙여요. 그래서 `record.mjs`, `record-shape.mjs`, `record-phrases.mjs`의 꼴은 바뀌지 않아요.
- **확인 주소와의 관계**: `계정기록_설계.md` 4절의 확인 주소 쪽(`check.html`)에 「이 일터의 현장 현실」 칸을 더할 때도, 고용주에게 보이는 SYNK 이름의 문장은 모두 `reality/<id>.json`의 고정 문장이어야 해요. 학생이 쓴 글은 지금처럼 「본인이 적음」으로만 보여요.
- **붙일 순서**: 계정 기록 2판이 서버에 올라간 뒤에 해요. 서버의 문장 표 대조는 기록 한 장에만 걸리니, 확인서 칸은 서버 저장 없이 확인 쪽이 `reality` 파일을 읽어 그려요.

## 나머지 4직종 확장 길

`tools/path일터현장/profiles.mjs`에 요양보호사(`care-home`), 면세점 판매(`duty-free`), 국제 의료 코디네이터(`medical-coordinator`), 외국어 고객 상담(`customer-care`)의 뼈대가 있어요. 늘리는 순서는 이래요.

1. 직종 틀의 검색어와 신호를 채우고 `status`를 `pilot`으로 올려요. 신호는 공고 열 건쯤을 직접 읽고 되풀이되는 업무 낱말로 정해요.
2. `node tools/path일터현장/collect-jds.mjs --job <id> --limit 40`으로 공고를, `python tools/path일터현장/collect-yt.py --job <id>`로 현직자 자막을 `.tmp/path-reality/`에 모아요. 원티드는 공개 API가 자주 막혀요(2026-12-06 확인). 막히면 사람인만으로 세고 evidence에 그렇게 적어요.
3. 요약 숫자와 자막에서 뽑은 패턴으로 `reality/<id>.json`을 새로 써요. 원문을 옮기지 않고, 회사 이름 없이 다시 써요.
4. `node tools/path일터현장/validate.mjs`를 통과시키고, 그 일터의 개편안 문서를 같은 꼴(한계 진단, 새 다섯 장면, 샘플 넷)로 만들어요. 시험은 `tests/path-workday-reality.test.mjs`가 개편안 문서를 일터 id로 찾아 함께 검사하도록 목록 한 줄만 더하면 돼요.

| 직종 | 먼저 볼 현장 쟁점(짐작, 수집으로 확인할 것) | 비자 쪽 확인할 것 |
| --- | --- | --- |
| 요양보호사 | 신체 돌봄의 체력 소모, 야간 근무, 보호자 민원, 어르신의 거부와 폭언 | 요양보호사 E-7-2 시범 요건과 연수 과정 |
| 면세점 판매 | 매출 목표, 단체 손님 몰림, 반품과 인도장 문제, 브랜드와 매장 사이의 소속 | 판매 사무원 직종 코드와 면세점 요건 |
| 국제 의료 코디네이터 | 진료 통역의 정확성, 환자와 의료진 사이, 비용 분쟁, 개인 의료정보 | 의료관광 코디네이터 직종과 기관 등록 |
| 외국어 고객 상담 | 콜 수와 응대 시간 목표, 반복 민원과 폭언, 교대 근무 | 상담원 직종이 E-7 허용 직종인지부터 |

## 공개 저장소에서 지키는 것

- 원자료(`.tmp/path-reality*`)는 git 밖이에요. 이 폴더의 문서와 `reality/*.json`에는 비율, 패턴, 다시 쓴 문장만 있어요.
- 특정 호텔과 회사 이름, 사람 이름, 전화번호, 이메일은 넣지 않아요. `validateReality`의 `BLOCKED_ENTITY_PATTERNS`가 호텔 브랜드와 대기업 이름을 막고, 학생이 알아야 할 도구와 판매 채널 이름(OPERA, WINGS, 아고다, SAP 같은)은 일터 용어로 둬요.
- 샘플 속 바이어 상호 `ABC TRADING CO., LTD.`는 서류 대조 연습을 위한 가상의 이름이에요.
