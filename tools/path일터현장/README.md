# PATH 일터 현장 데이터 도구

일터 체험의 현장 데이터(`experiences/path-vr/workday/reality/<id>.json`)를 모으고 검사하는 도구예요. 설계와 이어붙일 자리는 [docs/PATH_일터체험_현장강화](../../docs/PATH_일터체험_현장강화/README.md)에 있어요.

| 파일 | 하는 일 |
| --- | --- |
| `profiles.mjs` | 직종 틀(`JOB_PROFILES`): 검색어, 공고에서 셀 신호, 현직자 영상 검색어. `sanitizeSnippet()`은 뽑은 글에서 이메일, 전화번호, 주소, `[사명]` 꼬리표, `(주)` 상호를 가려요. |
| `collect-jds.mjs` | 사람인 공개 검색과 공고 상세, 원티드 공개 공고를 읽어 원자료와 신호별 건수를 남겨요. `parseSaraminListHtml()`, `aggregateJds()`는 네트워크 없이 시험해요. |
| `collect-yt.py` | 공용 유튜브 차례를 지키며 현직자 공개 영상의 한국어 자막만 받아 정리해요. |
| `schema.mjs` | `validateReality()`: 필수 칸과 개수, 금지 낱말, 전화번호, 이메일, 특정 회사 이름을 검사해 `{ ok, errors }`를 돌려줘요. |
| `validate.mjs` | `reality/*.json`을 모두 검사해요. 하나라도 틀리면 종료 코드 1이에요. |

## 쓰는 법

```
node tools/path일터현장/validate.mjs
node --test tests/path-workday-reality.test.mjs

node tools/path일터현장/collect-jds.mjs --job hotel-front --limit 40
node tools/path일터현장/collect-jds.mjs --job pilot --out .tmp/path-reality
python -X utf8 tools/path일터현장/collect-yt.py --job trade-office --per-query 3
```

- `collect-jds.mjs`는 `--out`이 `.tmp` 아래가 아니면 멈춰요. 원자료에 회사 이름이 남기 때문이에요. 결과는 `<out>/<id>-raw.json`(원자료), `<out>/summary.json`(건수, 비율, 비식별한 짧은 대목)이에요.
- 비율의 분모는 본문을 200자 넘게 읽은 공고예요(`TEXT_RICH_MIN`). 한 공고가 여러 신호에 함께 잡혀요.
- 사람인은 요청 사이를 1.2초 띄워요. 원티드 공개 API는 2026-12-06에 CloudFront 403으로 막혔어요. 막히면 경고만 남기고 사람인 자료로 세니, 그때는 evidence에 출처를 사실대로 적어요.
- `collect-yt.py`는 `synk-vendor/_공용차례/차례.py youtube`의 「기다리기」로 차례를 잡고, 검색과 영상마다 「살아있음」을 부르고, 끝나거나 실패해도 `finally`에서 「내려놓기」를 해요. 한 차례의 한도(검색 20번, 영상 6편, 8분) 안에서 멈춰요. 영상과 소리는 받지 않고 자막만 받아요. 다른 경로의 차례를 쓰려면 `SYNK_YT_QUEUE`를 줘요.

## 나머지 4직종으로 늘리기

1. `profiles.mjs`의 뼈대(`care-home`, `duty-free`, `medical-coordinator`, `customer-care`)에 검색어와 신호를 채우고 `status`를 `pilot`으로 바꿔요. `collect-yt.py`의 `QUERIES`도 같게 맞춰요.
2. 공고와 자막을 모은 뒤, `summary.json`의 숫자와 자막에서 되풀이되는 장면을 바탕으로 `reality/<id>.json`을 새로 써요. 칸과 최소 개수는 [reality/README.md](../../experiences/path-vr/workday/reality/README.md)에 있어요.
3. `validate.mjs`를 통과시키고, 개편안 문서를 같은 꼴로 만들어 시험 목록에 더해요.

## 저작권, 비식별, 금지어 기준

- **저작권**: 공고 본문과 영상 자막은 남의 글이에요. 원자료는 `.tmp/path-reality*`(git 밖)에만 두고, 저장소에는 건수와 비율, 되풀이되는 패턴을 우리 말로 다시 쓴 문장만 올려요. 한 문장을 통째로 옮기지 않아요. `signalSnippets()`가 남기는 짧은 대목(120자까지)도 다시 쓸 때 참고하는 용도예요.
- **비식별**: 회사와 호텔 이름, 사람 이름, 전화번호, 이메일을 넣지 않아요. `validateReality`가 전화번호와 이메일 꼴, 그리고 `BLOCKED_ENTITY_PATTERNS`(법인 표기, 국내외 호텔 브랜드, 대기업과 물류 회사 이름, 소프트웨어 공급사 상호)를 막아요. 학생이 알아야 할 도구와 판매 채널 이름(OPERA, WINGS, 아고다, 부킹닷컴, SAP, ERP)은 일터 용어로 보고 막지 않아요. 새 브랜드를 알게 되면 목록에 더해요.
- **금지어**: `experiences/path-vr/workday/engine/job-schema.mjs`의 `FORBIDDEN_RECORD_WORDS`(`추천`, `적합`, `합격`, `검증`, `보장`, `점수`, `등급`)를 그대로 가져와 모든 글에 대요. 제도의 공식 이름처럼 금지 낱말을 품은 낱말 전체만 `allowedTerms`에 적어 풀어요(예: `고용추천`, `호텔업 등급결정 요령`). 낱말 하나만 적으면 검사가 거절해요. 풀어 쓸 때는 합격 대신 「채용 통과」, 점수 대신 「결과」, 추천 대신 「제안」, 적합 대신 「맞는지」, 검증 대신 「확인」, 보장 대신 「약속」, 등급 대신 「단계」나 「수준」처럼 써요.
