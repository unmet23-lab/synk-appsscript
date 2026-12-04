# 검수 묶음 drama-ep01-r27

- 대사 2(장면 0 · 처음 보는 2) · 기준 drama-spec-r7 d8a34c276e1521c2
- 판정: 통과 2 · 고침 0 · 뺌 0 · 엇갈림(판정 전) 0 · 미완 0
- Claude 일괄 추정 $0.2051 + 판정 $0.0000 = $0.2051 → 1,000문항 어림 $102.54
- 토큰 합계: 입력 41623 · 캐시 쓰기 0 · 캐시 읽기 0 · 출력 12183
- 카본 호출 1회 · 9분(구독, 추가 비용 없음)

| ref | 문항 | 결과 | Claude | 카본 | 메모 |
|---|---|---|---|---|---|
| u001 | s1e01-t5 | pass | pass | pass | 여럿 앞 자기소개를 보는 처음 보는 대사다. 끝맺음(polite · formal), 핵심 말 넷, minSyllables 9 모두 알맞다. 판정 시험과 블라인드 시험 말에서 오노트 · 너그러움이 없다. 「교환학생 · 지난 학기」 같은 사실 바꿈은 확신 |
| u002 | s1e01-t8 | pass | pass | pass | Unseen line where the student asks a professor where to submit the assignment. Polite/formal endings fit the listener, and the three keys (과 |

## s1e01-t5 · 처음 보는 · pass

- 대사: 이번 학기에 새로 온 유학생이에요. 잘 부탁드립니다.
- Claude(pass): 여럿 앞 자기소개를 보는 처음 보는 대사다. 끝맺음(polite · formal), 핵심 말 넷, minSyllables 9 모두 알맞다. 판정 시험과 블라인드 시험 말에서 오노트 · 너그러움이 없다. 「교환학생 · 지난 학기」 같은 사실 바꿈은 확신 없음으로 빠진다. 「공부하러 온」은 선택으로 더할 만하다. / 시험 말 9 — 오노트 0 · 너그러움 0 · 확신 아님 0 · 노트 없음 1 · 다른 노트 0
- 카본(pass): 오리엔테이션 여럿 앞에서 자기소개와 부탁 인사를 건네는 처음 보는 대사로, 장면 대사(s1e01-1)의 능력을 새 상황과 청중에게 자연스럽게 옮겼다. 네 핵심 말과 허용 표현이 촘촘해 다양한 3~4급 표현은 확실한 통과로 받으면서 정보가 빠지거나 사실이 다른 발화는 보류로 잘 걸러 내므로 그대로 쓸 수 있다. / 시험 말 9 — 오노트 0 · 너그러움 0 · 확신 아님 0 · 노트 없음 2 · 다른 노트 0
- 고칠 점:
  - 선택: keys[2].alts에 「공부하러 온」 더함 — 「한국에 공부하러 온 학생이에요」도 확실한 통과로 세게
  - 선택: keys[3].alts에 「잘 부탁드려요」 외 「앞으로 잘 부탁드립니다」는 이미 word로 들리므로 그대로 두고, 「잘 지내요」 같은 다른 맺음은 더하지 않음
  - 선택: keys[1].alts에 『오게』 더함(「이번 학기에 새로 오게 된 유학생이에요」 수용)

## s1e01-t8 · 처음 보는 · pass

- 대사: 교수님, 과제를 어디에 내야 하는지 여쭤봐도 될까요?
- Claude(pass): Unseen line where the student asks a professor where to submit the assignment. Polite/formal endings fit the listener, and the three keys (과제 · 어디 · 내다) capture the needed information. The alternatives cover the common correct answers without accepting wrong facts. minSyllables 7 filters bare answers without blocking short correct ones. No false notes or leniency, so it passes. Adding 올리다 is optional. / 시험 말 9 — 오노트 0 · 너그러움 0 · 확신 아님 0 · 노트 없음 2 · 다른 노트 0
- 카본(pass): 교수님 연구실 앞에서 과제 제출 장소를 공손하게 여쭙는 처음 보는 대사로, 앞선 장면 대사들의 질문 능력을 새 상황에 잘 옮겨 놓았다. 세 핵심 말과 허용 표현이 3~4급 학습자의 다양한 공손 질문형을 넓게 품으면서도 기한 질문이나 용건 누락, 반말, 단답을 정확히 가려내므로 수정 없이 통과다. / 시험 말 9 — 오노트 0 · 너그러움 0 · 확신 아님 0 · 노트 없음 2 · 다른 노트 0
- 고칠 점:
  - Optional: add 「올리면」 · 「올려야」 to keys[2].alts (accepts online-upload answers such as 「과제는 어디에 올리면 돼요?」 as a sure pass).
