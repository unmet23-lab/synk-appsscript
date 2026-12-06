# 일터 체험 현장 데이터

일터마다 「실제 한국 현장은 어떤가」를 담은 자료예요. 파일 이름은 `jobs/<id>/`의 일터 id와 같아요(`hotel-front.json`, `trade-office.json`). 장면표(`job.json`)와 달리 체험 화면에 바로 묶여 있지 않고, 체험 전후의 현장 리포트 카드, 학생용 생존 키트, 고용주용 확인서에서 읽을 자료예요. 붙이는 설계는 [이어붙이기 설계](../../../../docs/PATH_일터체험_현장강화/README.md)에 있어요.

## 칸

| 칸 | 내용 | 최소 |
| --- | --- | --- |
| `schemaVersion`, `jobId`, `role`, `title`, `updatedAt`, `status` | 꼴의 판(1), 일터 id, 하는 일, 제목, 고친 날, `pilot` 또는 `reviewed` | |
| `disclaimer` | 이 자료가 표본의 패턴이고 어느 한 회사 이야기가 아니라는 안내 | |
| `allowedTerms` | 금지 낱말을 품은 제도 이름 전체(예: `고용추천`) | 선택 |
| `evidence` | 모은 날, 방법, 공고 출처와 건수, 현직자 영상 편 수, 원자료 자리(`.tmp/`) | |
| `marketSignals` | 공고 신호: `count`/`total`/`pct`와 학생에게 주는 뜻(`meaning`) | 6 |
| `stresses` | 현장 스트레스: 제목, 설명, 장면 한 토막, 버티는 법 | 5 |
| `rookieMistakes` | 신입이 자주 하는 실수: 무엇을, 무엇을 잃나, 어떻게 막나 | 5 |
| `toolkitTerms` | 현장 용어: 낱말, 쉬운 풀이, 현장에서 쓰는 한 줄 | 12 |
| `survivalScripts` | 생존 화법: 상황, 피할 말, 할 말, 까닭 | 5 |
| `foreignerHurdles` | 유학생에게 특히 높은 벽과 준비 | 4 |
| `interviewQuestions` | 면접 질문, 묻는 속뜻, 답의 뼈대 | 5 |
| `employerTrustBridge` | 고용주용 확인서: 첫 글, 확인 항목(5개 이상), 이 기록이 말하지 않는 것(`boundary`) | |
| `workConditions` | 근무 조건 메모 | 선택 |

## 지키는 것

- `node tools/path일터현장/validate.mjs`를 통과해야 해요. 시험(`tests/path-workday-reality.test.mjs`)도 같은 검사를 해요.
- 금지 낱말 일곱 개(`추천`, `적합`, `합격`, `검증`, `보장`, `점수`, `등급`)는 장면표와 같은 규칙으로 막혀요. 제도 이름 전체만 `allowedTerms`로 풀어요.
- 특정 호텔이나 회사 이름, 사람 이름, 전화번호, 이메일, 남의 글 원문을 넣지 않아요. 원자료는 `.tmp/path-reality*`에만 두고, 여기에는 비율과 다시 쓴 문장만 써요.
- 문장은 화면에 바로 나가도 되게 사람에게 말하듯 써요. 가운뎃점과 줄표를 늘어놓는 압축 말투는 쓰지 않아요.
