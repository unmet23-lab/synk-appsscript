# 검수 묶음 drama-ep04-r1

- 대사 17(장면 12 · 처음 보는 5) · 기준 drama-spec-r8 db0cbca1b6f61756
- 판정: 통과 6 · 고침 7 · 뺌 0 · 엇갈림(판정 전) 4 · 미완 0
- Claude 일괄 추정 $2.1127 + 판정 $0.2855 = $2.3982 → 1,000문항 어림 $141.07
- 토큰 합계: 입력 478632 · 캐시 쓰기 0 · 캐시 읽기 0 · 출력 115544
- 카본 호출 5회 · 51분(구독, 추가 비용 없음)

| ref | 문항 | 결과 | Claude | 카본 | 메모 |
|---|---|---|---|---|---|
| u001 | s1e04-1 | pass | pass | pass | 의사에게 증상을 말하는 장면 대사로, 높임 · 핵심 말 · 길이가 맞다. 판정 시험과 시험 말 모두에서 오노트가 없다. 겹치는 짧은 핵심 말(목 · 열이 · 부터)과 다른 증상 alt(목이 부었어요)는 정리를 권한다. 막지 않는 다듬기라 pass로 둔 |
| u002 | s1e04-2 | split | pass | fix | 의사에게 증상을 말하는 장면 대사다. 받는 끝맺음 polite·formal이 맞고, 핵심 정보(기침 없음 · 삼킬 때 · 목이 아픔)가 잡혀 있다. 판정 시험과 블라인드 시험 말에서 오노트가 없어 pass로 둔다. 다만 두 음절 이하의 조각 key(「 |
| u003 | s1e04-3 | pass | pass | pass | 선배에게 어떻게 알았는지 해요체로 묻는 장면 대사다. 받는 끝맺음·핵심 말·최소 음절이 맞고, 판정 시험과 블라인드 시험 말에서 오노트가 없어 pass로 둔다. 「보고 아셨어요/알았어요」 alts는 뜻이 조금 다른 질문이라 빼는 것을 권하고, 문장 끝 |
| u004 | s1e04-4 | fix | pass | fix | This is a scene line, and both reviewers' probes show no wrong notes. Correct speech in the script's words passes with a sure pass. That inc |
| u005 | s1e04-i1 | split | fix | pass | A dream-scene free line where the student promises to do their own part. Endings, keys and alts are fine, but minSyllables 6 gives a length  |
| u006 | s1e04-i2 | fix | fix | fix | 꿈 장면 새 상황 줄로, 받는 끝맺음·핵심 말·최소 음절은 맞는 말을 막지 않는다. 판정 시험과 블라인드 시험 말에서도 오노트가 없다. 요일을 바꾼 말이 확실한 통과로 지나가지만, 장면 대사라 막지 않는다. 다만 능력이 「하겠다고 약속하기」로 달려 있 |
| u007 | s1e04-a1 | fix | fix | fix | 반말 줄의 끝맺음과 「하자 · 병원 · 시험 · 내일 하자」 핵심 말은 맞고, 판정 시험에서 맞는 말의 오노트는 없다. 그러나 keys[4] 「고 목요」는 어절 경계 토막이라 지워야 한다. 능력 promise도 날짜를 권해 정하는 이 대사와 결이 달라 |
| u008 | s1e04-a2 | pass | pass | fix | 말을 놓은 동갑 친구 하린에게 하는 꿈 장면의 새 상황 줄(free)이다. ending [plain]과 모범 대사의 반말이 장면에 맞고, 핵심 말은 늦으면 · 혼자 · 시작할게로 조건 · 혼자 먼저 · 약속을 잡는다. 「시작할게」의 alts가 끝 「요 |
| u009 | s1e04-5 | pass | pass | fix | This is a scene line, so only false notes block it, and neither reviewer's probes nor the judge test produced one. Both reviewers' correctly |
| u010 | s1e04-i3 | fix | fix | fix | As a lyric take, the plain ending and minimum syllables fit, and there are no false notes. However, the keys are full of word-boundary fragm |
| u011 | s1e04-a3 | fix | fix | fix | 듣는 사람·끝맺음·핵심 말·허용 표현·길이는 맞고 판정 시험에 오노트가 없습니다. 다만 능력이 「하겠다고 약속하기」로 잘못 달려 있습니다. 이 대사는 인상을 말하고 짐작하는 말이므로 능력 id를 고쳐야 근거로 쓸 수 있습니다. / 시험 말 10 — 오 |
| u012 | s1e04-6 | pass | pass | fix | 장면 대사이므로 막는 것은 오노트뿐이다. 판정 시험과 두 검수자의 시험 말에서 대본 낱말로 맞게 말한 말에 노트가 난 경우는 없다. 합쇼체로 바꾼 「먹을 겁니다! … 싶었습니다.」는 노트 없는 확신 아님이라 판정을 막지 않는다. A의 「먹을 거예요.」 |
| u013 | s1e04-t1 | pass | pass | pass | 보건실 선생님에게 아침부터 머리가 아프고 어지럽다고 말하는 처음 보는 대사다. 높임(polite·formal), 핵심 말 넷(아침부터·머리 아픔·어지러움), 최소 7음절이 모두 알맞다. 판정 시험과 시험 말에서 맞는 말에 노트가 나는 경우도, 틀린 말 |
| u014 | s1e04-t2 | fix | fix | fix | 친구에게 아픈 상태를 반말로 말하는 처음 보는 대사로, 너그러움은 없다. 다만 다음을 고쳐야 쓸 수 있다: 문장 경계 조각 핵심 말(「아파 감」 · 「래서 목」 · 「서 목」)과 겹치는 「목」 · 「감기」가 맞는 변형의 확실한 통과를 깎는다. 반말만  |
| u015 | s1e04-t3 | split | pass | fix | 조원에게 모임 시간을 정하며 자료를 가져오겠다고 약속하는 처음 보는 대사다. 끝맺음(polite · formal), 핵심 말(가능 · 약속 · 자료 · 금요일 오후), 최소 음절 8이 모두 맞다. 판정 시험과 시험 말에서 오노트도 너그러움도 없다. 다 |
| u016 | s1e04-t4 | split | pass | fix | The polite/formal endings, the keys (promise, 정리, who does it, 어제/오늘) and the alts are correct. The judge tests and blind test lines show no |
| u017 | s1e04-t5 | fix | fix | fix | 약사에게 하는 해요체 묻기로, 높임 · 핵심 말 · 허용 표현은 맞고 판정 시험에도 오노트가 없다. 다만 최소 음절 6이 「식사 후요? · 밥 먹은 뒤요?」 같은 짧은 맞는 되물음에 길이 노트(incorrect)를 줄 것이다. 이미 4음절 varian |

## s1e04-1 · 장면 · pass

- 대사: 어젯밤부터 열이 나고 목이 아파요.
- Claude(pass): 의사에게 증상을 말하는 장면 대사로, 높임 · 핵심 말 · 길이가 맞다. 판정 시험과 시험 말 모두에서 오노트가 없다. 겹치는 짧은 핵심 말(목 · 열이 · 부터)과 다른 증상 alt(목이 부었어요)는 정리를 권한다. 막지 않는 다듬기라 pass로 둔다. / 시험 말 10 — 오노트 0 · 너그러움 0 · 확신 아님 0 · 노트 없음 3 · 다른 노트 0
- 카본(pass): 내과 의사에게 증상이 시작된 시점과 두 가지 증상을 설명하는 장면 대사로, 높임과 핵심 말, 최소 음절, 꼬리표가 모두 알맞고 오노트도 없어 그대로 쓸 수 있다. / 시험 말 8 — 오노트 0 · 너그러움 0 · 확신 아님 0 · 노트 없음 2 · 다른 노트 0
- 고칠 점:
  - 선택: keys에서 「목」 · 「열이」 항목 삭제(「목이 아파요」 · 「열이 나고」와 겹침)
  - 선택: keys에서 「부터」 항목 삭제(조사라 핵심 정보가 아님)
  - 선택: keys[1].alts에서 「목이 부었어요」 삭제(아픔이 아닌 다른 증상)
  - 선택: keys[2].alts에 「어젯밤」 더함
  - 선택: keys[1].alts에 흔한 군말이 들어간 『목이 좀 아파요』를 더한다.
  - 선택: variants에서 『어젯밤부터』가 빠진 네 문장(『열이 나고 목이 아파요.』 등)은 목표 문법 『명사+부터』를 비켜 가므로 정리해도 좋다.

## s1e04-2 · 장면 · split

- 대사: 기침은 안 하는데, 물을 삼킬 때 목이 아파요.
- Claude(pass): 의사에게 증상을 말하는 장면 대사다. 받는 끝맺음 polite·formal이 맞고, 핵심 정보(기침 없음 · 삼킬 때 · 목이 아픔)가 잡혀 있다. 판정 시험과 블라인드 시험 말에서 오노트가 없어 pass로 둔다. 다만 두 음절 이하의 조각 key(「목 · 기침 · 때 목」)와 그 이상한 alts는 정리하고, 합쇼체 alts를 더하는 것을 선택으로 권한다. / 시험 말 10 — 오노트 0 · 너그러움 1 · 확신 아님 1 · 노트 없음 2 · 다른 노트 0
- 카본(fix): 앞 줄(u001)과 달리 keys[2](『목이 아파요』)에 합쇼체 『목이 아픕니다』가 빠져 있어, 대본 낱말 그대로 합쇼체로 말하면 빠진 말 오노트가 나므로 허용 표현을 보완해야 한다. / 시험 말 8 — 오노트 0 · 너그러움 0 · 확신 아님 2 · 노트 없음 1 · 다른 노트 0
- 고칠 점:
  - 선택: keys[2].alts에 「목이 아픕니다」 더함(합쇼체로 말한 맞는 말을 확실히 받기 위해)
  - 선택: keys[0].alts에 「기침은 안 합니다」 더함
  - 선택: keys[3] 「목」, keys[4] 「기침」(alts 「아니요」), keys[5] 「때 목」(alts 「때 너무 · 때 진짜 · 면 아」 등)을 지움 — 노트를 내지 못하는 조각 key이고, 「기침」 자리의 「아니요」는 뜻이 맞지 않는다
  - 선택: 문법 꼬리표 「-는데」 · 「-(으)ㄹ 때」에 ko2.reading.grammar id를 이음
  - keys[2].alts에 『목이 아픕니다』 · 『목도 아픕니다』 · 『목이 아픈데』를 더한다.
  - keys[0].alts에 『기침은 안 합니다』 · 『기침은 없습니다』 · 『기침은 안 납니다』를 더한다.
  - 선택: keys[1](『삼킬』)의 alts에서 겹치는 『때』를 덜어 『마실』 · 『먹을』 · 『넘길』로 맞추고 활용형 『삼키면』을 더한다.

## s1e04-3 · 장면 · pass

- 대사: 선배, 그건 어떻게 아셨어요?
- Claude(pass): 선배에게 어떻게 알았는지 해요체로 묻는 장면 대사다. 받는 끝맺음·핵심 말·최소 음절이 맞고, 판정 시험과 블라인드 시험 말에서 오노트가 없어 pass로 둔다. 「보고 아셨어요/알았어요」 alts는 뜻이 조금 다른 질문이라 빼는 것을 권하고, 문장 끝 「선배」를 위해 names에 「선배」를 더하는 것을 선택 다듬기로 적는다. / 시험 말 11 — 오노트 0 · 너그러움 1 · 확신 아님 0 · 노트 없음 1 · 다른 노트 0
- 카본(pass): 부르는 말 자리가 들어간 선배 상대 질문 대사로, names에 형·누나·오빠·언니가 잘 챙겨져 있고 핵심 말과 최소 음절도 알맞아 오노트 없이 통과한다. / 시험 말 9 — 오노트 0 · 너그러움 0 · 확신 아님 0 · 노트 없음 2 · 다른 노트 0
- 고칠 점:
  - 선택: keys[0].alts에서 「보고 아셨어요」·「보고 알았어요」 뺌 — '어떻게'를 묻는 말과 뜻이 다른 예/아니요 질문이고, 다른 질문(「언제 아셨어요」 등)이 빠진 말 노트 없이 지나가게 한다.
  - 선택: names에 「선배」 더함 — 「그건 어떻게 아셨어요, 선배?」처럼 부르는 말을 뒤로 옮긴 말에서도 끝맺음을 앞말로 확신하게 한다.
  - 선택: 판정기의 기본 호칭 건너뛰기 목록에 『선배』가 들어 있지 않다면 names에 『선배』도 함께 넣어 둔다.
  - 선택: keys[0].alts의 『보고 아셨어요』 · 『보고 알았어요』를 『뭘 보고 아셨어요』 · 『뭐 보고 알았어요』로 적으면 뜻이 더 분명해진다.

## s1e04-4 · 장면 · fix

- 대사: 밥을 못 먹으면 어떻게 해요?
- Claude(pass): A question to the pharmacist. The politeness level, length and keys are correct, and there are no wrong notes. The 「약은요 · 먹어도 돼요」 alts change the meaning, but on a scene line that does not block, so I leave it as pass and list cleanups as optional items. / 시험 말 9 — 오노트 0 · 너그러움 1 · 확신 아님 0 · 노트 없음 1 · 다른 노트 0
- 카본(fix): 판정 명세 자체는 오노트 없이 잘 돌아가지만, 대사 카드에 전혀 나오지 않는 『약』이 목표 어휘 꼬리표로 붙어 있어 어휘 꼬리표를 바로잡아야 한다. / 시험 말 8 — 오노트 0 · 너그러움 0 · 확신 아님 0 · 노트 없음 2 · 다른 노트 0
- 판정(fix): This is a scene line, and both reviewers' probes show no wrong notes. Correct speech in the script's words passes with a sure pass. That includes the formal ending, added 혹시 or 약사님, swapped clause order, and the 밥은 particle. Dropping 요 gets an ending note, and the bare 어떻게 해요? gets a length note. The politeness level suits a pharmacist (polite and formal endings accepted), and minSyllables 6 is right. Two probes slip through without a note: 「식사를 못 하면」 gets a sure pass, and 「약을 못 먹으면 · 다 먹으면」 pass as unsure. On a scene line these are missed notes, not blockers. The negation miss is a limit of the judge rule. The alts 「약은요 · 먹어도 돼요」 drift from the question, but 「밥을 못 먹으면 약은요?」 is a natural question in a pharmacy and does not block a scene line. However, skill_fit checks whether each tag's text matches the line, and the vocabulary tag 「약」 appears nowhere in the model line or the variants. The 1st-round clarifications say an empty id alone is not a reason to fix, but a tag whose text does not match the line is. As learning evidence, the vocabulary tag needs correcting.
- 고칠 점:
  - Vocabulary tag: replace 「약」 with 「밥」 (or 「먹다」), which appears in the line.
  - Optional: add 「어떡하죠」 to keys[1].alts.
  - Optional: drop 「먹어도 돼요」 from keys[1].alts or narrow it to 「약 먹어도 돼요」. 「약은요」 can stay, since it is natural in a pharmacy.
  - Optional: add 「약사님」 to names. The judge only skips 선배님 · 교수님 · 선생님 at the end of a sentence, so 「…어떻게 해요, 약사님?」 is not detected as polite and the confident pass is lost.
  - Optional: remove 「약은요」 and 「먹어도 돼요」 from keys[1].alts (they turn it into a different question).
  - Optional: change the vocabulary tag 「약」 to 「밥」 or 「먹다」, which appear in the line.
  - Optional: add 「약사님」 to names (to handle the address term at the end of the sentence).
  - 어휘 꼬리표에서 대사에 나오지 않는 『약』을 빼거나 대사에 실제로 쓰인 『밥』(또는 『먹다』)으로 바꾼다.
  - 선택: keys[1].alts의 『먹어도 돼요』를 『약 먹어도 돼요』 · 『그냥 먹어도 돼요』로 구체화한다.

## s1e04-i1 · 장면 · split

- 대사: 제 부분은 제가 할게요. 내일까지 다 외워 올게요.
- Claude(fix): A dream-scene free line where the student promises to do their own part. Endings, keys and alts are fine, but minSyllables 6 gives a length note to the correct short answer 「제가 할게요」 (5 syllables). Lowering it to 5 fixes this. / 시험 말 9 — 오노트 0 · 너그러움 0 · 확신 아님 0 · 노트 없음 1 · 다른 노트 0
- 카본(pass): 여럿 앞에서 자기 파트를 맡아 내일까지 외워 오겠다고 약속하는 새 상황 장면 대사로, 높임·최소 음절·핵심 말·능력 꼬리표가 모두 맞고 판정 시험과 시험 말에서도 오노트가 없어 통과다. / 시험 말 8 — 오노트 0 · 너그러움 0 · 확신 아님 1 · 노트 없음 2 · 다른 노트 0
- 고칠 점:
  - minSyllables 5 (so the correct short answer 「제가 할게요」 does not get a length note)
  - Optional: change `to` and the 「듣는_사람」 label from group (자기소개) to peers (same-team students) to match the scene
  - Optional: since 내일까지 is the model's own detail and not in the situation, consider removing it from keys (e.g., keep only the promise keys 할게요 / 제가 할), so that free answers about doing their own part can more easily be counted as sure
  - 선택: keys[0].alts에 『맡을게요』, 『맡겠습니다』 더함(keys[2].alts의 『제가 맡』과 짝 맞춤)

## s1e04-i2 · 장면 · fix

- 대사: 저는 월요일 오전에 병원에 가야 해요. 수요일 수업 끝나고 어때요?
- Claude(fix): 꿈 장면 새 상황 줄로, 받는 끝맺음·핵심 말·최소 음절은 맞는 말을 막지 않는다. 판정 시험과 블라인드 시험 말에서도 오노트가 없다. 요일을 바꾼 말이 확실한 통과로 지나가지만, 장면 대사라 막지 않는다. 다만 능력이 「하겠다고 약속하기」로 달려 있어, 일정을 제안하는 이 대사와 맞지 않는다. 능력과 문법 꼬리표를 고쳐야 근거로 쓸 수 있다. / 시험 말 10 — 오노트 0 · 너그러움 0 · 확신 아님 3 · 노트 없음 2 · 다른 노트 0
- 카본(fix): 판정 시험과 시험 말에서는 오노트 없이 잘 돌아가지만, 병원 일정을 말하고 수요일 수업 뒤 시간을 제안하는 대사에 『ko.speaking.promise(하겠다고 약속하기)』 능력이 잘못 붙어 있어 능력 꼬리표를 고쳐야 한다. / 시험 말 8 — 오노트 0 · 너그러움 0 · 확신 아님 3 · 노트 없음 2 · 다른 노트 0
- 고칠 점:
  - 능력: ko.speaking.promise → 일정을 제안·조율하는 능력(예: 제안하기 ko.speaking.suggest 계열)으로 바꿈. 맞는 id가 없으면 새 능력 id를 요청함.
  - 문법[1] 글: 「-은/는 어때요?(제안하며 묻기)」 → 「-고/-으면 어때요?(제안하며 묻기)」로 고치고 ko2.reading.grammar id를 이음. 문법[0] -아/어야 하다도 id를 이음.
  - 선택: keys[0].alts에 「어떨까요」 · 「할까요」 · 「어떻습니까」 더함.
  - 선택: minSyllables 5(「수요일 어때요?」 같은 짧은 제안도 받음).
  - 선택: 듣는_사람 칸의 「(자기소개)」 꼬리말을 이 장면에 맞게 「여럿 앞(조원들)」으로 바꿈.
  - 능력을 『ko.speaking.promise(하겠다고 약속하기)』에서 사정을 말하고 시간·일정을 제안하며 묻는 능력(제안하기·일정 정하기 계열)으로 고침
  - 선택: keys[0].alts에 『어떨까요』, 『만날까요』, 『연습할까요』, 『할까요』 더함
  - 선택: keys[6](『고 어때』)을 빼서 『수요일 수업 끝나고 연습하면 어때요?』처럼 동사가 들어간 말도 확실히 받게 다듬음

## s1e04-a1 · 장면 · fix

- 대사: 월요일엔 병원에 가야 하고 목요일엔 시험이 있어. 그러니까 내일 하자.
- Claude(fix): 반말 줄의 끝맺음과 「하자 · 병원 · 시험 · 내일 하자」 핵심 말은 맞고, 판정 시험에서 맞는 말의 오노트는 없다. 그러나 keys[4] 「고 목요」는 어절 경계 토막이라 지워야 한다. 능력 promise도 날짜를 권해 정하는 이 대사와 결이 달라 바꿔야 한다. 이유를 뒤로 돌려 「…있으니까」로 끝낸 맞는 반말에 formal 끝맺음 노트가 나는 것은 판정 규칙의 한계라 판정 쪽에 알린다. / 시험 말 9 — 오노트 0 · 너그러움 0 · 확신 아님 4 · 노트 없음 2 · 다른 노트 0
- 카본(fix): 말을 놓은 친구에게 반말로 연습 날짜를 정하는 줄인데, keys[0].alts에 해요체 『할래요』·『어때요』가 섞여 판정 시험에서 끝맺음 노트가 나고, 『ko.speaking.promise』 능력 오표기와 『고 목요』 핵심 말 문제도 있어 명세를 고쳐야 한다. / 시험 말 8 — 오노트 0 · 너그러움 0 · 확신 아님 3 · 노트 없음 2 · 다른 노트 0
- 고칠 점:
  - keys[4] 「고 목요」(alts 「돼 목요 · 해 목요 · 원 목요 · 데 목요 · 서 목요」) 지움 — 어절 경계 토막이라 핵심 말이 아니다
  - 능력: ko.speaking.promise 대신 같이 하자고 제안하기 · 약속 시간 정하기 쪽의 있는 능력 id로 바꿈(promise는 다음 줄 「늦으면 혼자 먼저 시작할게」에 맞다)
  - 문법 꼬리표 「-아/어야 하다」 · 「-자」에 id를 달고 TOPIK II 읽기 문법과 이음
  - 판정 쪽 알림(명세로는 못 고침): ending plain 줄에서 문장 끝 「-(으)니까」(「있으니까 · 그러니까」)를 합쇼체로 확신하지 않게 해야 한다. 이유를 뒤로 돌린 맞는 반말에 끝맺음 오노트가 난다.
  - 선택: keys[0].alts에 「보자」 더함(「내일 보자」가 keys[3]에서만 잡힘)
  - keys[0].alts에서 해요체 『할래요』, 『어때요』를 뺌(반말 끝말 확신이 필요하면 variants에 『월요일엔 병원에 가야 하고 목요일엔 시험이 있어. 그러니까 내일 할래?』, 『월요일엔 병원에 가야 하고 목요일엔 시험이 있어. 그러니까 내일 어때?』를 더함)
  - 능력을 『ko.speaking.promise(하겠다고 약속하기)』에서 사정을 말하고 같이 하자고 권유·일정 정하기 계열 능력으로 고침
  - keys[4](『고 목요』)를 빼고 요일 핵심 말을 『월요일』과 『목요일』로 각각 잡음
  - 선택: names에 『하린』, 『하린아』 더함

## s1e04-a2 · 장면 · pass

- 대사: 늦으면 나 혼자 먼저 연습 시작할게.
- Claude(pass): A free line where the student lays down the rule to Harin, who is always late. Accepting only plain speech fits the scene's banmal relationship, and the keys capture condition, alone and promise. Minimum syllables, test run and blind test utterances show no wrong notes. Removing the polite alt 「연습할게요」 and the concessive alt 「늦어도」 is left as an optional tidy-up, so the verdict is pass. / 시험 말 10 — 오노트 0 · 너그러움 0 · 확신 아님 2 · 노트 없음 2 · 다른 노트 0
- 카본(fix): 핵심 말·최소 음절·능력 꼬리표는 잘 잡혀 있으나, 반말만 받는 줄(ending: plain)의 keys[0].alts에 해요체 『연습할게요』가 들어 있어 판정 시험에서 끝맺음 노트가 나므로 이를 빼야 한다. / 시험 말 8 — 오노트 0 · 너그러움 0 · 확신 아님 3 · 노트 없음 2 · 다른 노트 0
- 판정(pass): 말을 놓은 동갑 친구 하린에게 하는 꿈 장면의 새 상황 줄(free)이다. ending [plain]과 모범 대사의 반말이 장면에 맞고, 핵심 말은 늦으면 · 혼자 · 시작할게로 조건 · 혼자 먼저 · 약속을 잡는다. 「시작할게」의 alts가 끝 「요」를 뺀 반말 확신도 받쳐 준다. 최소 음절 5는 「혼자 할게」 같은 짧은 말을 거르면서 「늦으면 먼저 할게」 같은 맞는 짧은 말은 막지 않는다. 두 검수자의 시험 말 18개에 오노트는 0이다. 바꿔 말한 맞는 말은 노트 없이 확신 아님으로 지나가고, 반대 뜻으로 바꾼 말(「기다릴게 · 같이 시작하자」)도 확신 아님이다. 장면 대사라 너그러움은 막지 않는다. B가 fix로 든 keys[0].alts의 「연습할게요」는 검수 기준 「1회차 뒤 밝혀 둔 것」이 밝힌 장치다. ending plain 줄의 alts에 해요체를 두는 것은 맞는 반말 대답을 확실한 통과로 세려는 것이고, 판정 시험에서 그 표현을 바꿔 넣은 말에 끝맺음 노트가 나는 것만으로는 fix하지 않는다고 적혀 있다. 해요체에 끝맺음 노트가 나는 것은 맞는 결과다. 그래서 B의 fix와 A의 선택 고침 가운데 「연습할게요」를 빼는 것은 받지 않는다. 「늦어도」는 양보 뜻이라 조건과 조금 어긋나지만, 이 줄의 상황에서는 같은 다짐으로 읽히고 장면 대사라 판정을 막지 않는다. 능력 promise, 문법 · 어휘 꼬리표, 수준, 자연스러움 모두 맞다.
- 고칠 점:
  - 선택: keys[2].alts에 「안 오면」 더함(variants의 「3시 15분까지 안 오면」과 짝을 맞추고, 「세 시까지 안 오면 …」 같은 맞는 말을 확실한 통과로 세려는 것)
  - 선택: keys[0].alts에 「연습하고 있을게」 · 「시작하고 있을게」 더함(흔한 맞는 약속 표현)
  - 선택: keys[2].alts의 「늦어도」는 양보 뜻이라 조건 「늦으면」과 조금 어긋난다. 남겨 두되, 다음 회차에서 빼거나 「안 오면」으로 바꿀지 본다
  - 유지: keys[0].alts의 「연습할게요」는 ending plain 줄의 의도된 장치(검수 기준 「1회차 뒤 밝혀 둔 것」)라 빼지 않는다
  - Optional: remove 「연습할게요」 from keys[0].alts (polite speech, contradicts ending [plain])
  - Optional: remove 「늦어도」 from keys[2].alts, or replace it with 「안 오면」 (concessive drifts from the conditional meaning)
  - Optional: add 「안 기다리고」 or 「먼저 시작한다」 to keys[1].alts, so that common correct utterances without 혼자 count as sure
  - keys[0].alts에서 해요체 『연습할게요』를 뺌(『연습할게』의 반말 끝말 확신이 필요하면 variants에 『늦으면 나 혼자 먼저 연습할게.』를 더함)
  - 선택: keys[2].alts에 『안 오면』 더함(variants의 『3시 15분까지 안 오면』과 짝 맞춤)
  - 선택: names에 『하린』, 『하린아』 더함

## s1e04-5 · 장면 · pass

- 대사: 진짜 고마워, 하린아. 내일 봐.
- Claude(pass): 동갑 친구 하린에게 하는 반말 맺음 대사로, 명세가 대본 낱말로 맞게 말한 말을 모두 받고 높임말에는 끝맺음 노트를 준다. 오노트가 없어 pass다. 「고마워요」 alt는 쓰이지 않는 허용 표현이고 「고마워.」 단독 variant는 맺음이 빠지는 점이 있어, 다듬기는 선택으로 적는다. / 시험 말 9 — 오노트 0 · 너그러움 1 · 확신 아님 0 · 노트 없음 1 · 다른 노트 0
- 카본(fix): 반말만 받는 줄인데 keys[0].alts에 해요체 「고마워요」가 들어 있고, 능력은 「고마움을 전하고 대화 맺기」인데 variants가 모두 「내일 봐.」를 뺀 감사 한마디들로 채워져 있으며 minSyllables도 3으로 너무 낮아 명세를 고쳐야 한다. / 시험 말 8 — 오노트 0 · 너그러움 0 · 확신 아님 0 · 노트 없음 0 · 다른 노트 0
- 판정(pass): This is a scene line, so only false notes block it, and neither reviewer's probes nor the judge test produced one. Both reviewers' correctly worded utterances passed as sure passes. These covered moving the name, dropping 「진짜」, adding 「오늘」, and writing without punctuation. Polite or formal speech correctly got ending notes, and dropping or replacing 「고마워」 correctly got missing notes. Most of B's fix grounds don't apply to scene lines. 「고마워.」 passing as a sure pass and 「다음에 봐」 passing without a note are leniency on a scene line. Under the standard these are recorded only as 'no note given' and don't block the verdict. B's fix to remove 「고마워요」 from keys[0].alts goes against r8's clarification on polite-form alts in plain-only lines. That clarification says such alts are a deliberate device to count correct banmal answers as sure passes, and that ending notes alone are no reason to fix. B's fix to change keys[1] to 「내일 봐」 would also need the closing-free variants removed and minSyllables raised together. B treats that whole change as one block, but it is optional tightening, not something required for use as learning evidence. listener_fit (plain for a same-age friend after dropping honorifics), skill_fit (thank), level_fit, and naturalness are all fine. So the verdict is pass, and the tightening that covers the closing is left as optional.
- 고칠 점:
  - Optional: to make the closing (「내일 봐」) required too, remove the closing-free variants 「진짜 고마워, 하린아.」 · 「고마워, 하린아.」 · 「하린아, 진짜 고마워.」 · 「하린아, 고마워.」 · 「정말 고마워, 하린아.」 · 「진짜 고마워.」 · 「고마워.」. Replace them with 「고마워, 하린아. 내일 봐.」 · 「하린아, 진짜 고마워. 내일 봐.」 · 「고마워. 내일 봐.」.
  - Optional: if you remove those variants, also set minSyllables to 5. A single word like 「고마워.」 would then get a length note. Leave it at 3 if you keep the variants, because otherwise the variants themselves would get a length note.
  - Note: keep 「고마워요」 in keys[0].alts. Per r8, it is a deliberate device in plain-only lines, and an ending note alone is no reason to remove it.
  - 선택: keys[0].alts에서 「고마워요」 뺌(plain 줄이라 끝맺음 노트로만 쓰이는 허용 표현)
  - 선택: variants에서 「고마워.」 · 「진짜 고마워.」 뺌, 또는 minSyllables 5(능력이 대화 맺기까지 포함하므로 「내일 봐」 없는 한 낱말 대답을 확실한 통과로 두지 않게)
  - keys[0].alts에서 반말 줄과 어긋나는 높임말 『고마워요』 뺌
  - variants에서 뒷문장(『내일 봐.』)이 빠진 7개 변형을 빼고 『고마워, 하린아. 내일 봐.』 · 『하린아, 진짜 고마워. 내일 봐.』 · 『고마워. 내일 봐.』로 바꿈
  - keys[1]을 2음절 『내일』 대신 『내일 봐』(alts: [『내일 보자』, 『내일 또 봐』, 『내일 만나』])로 바꿈
  - minSyllables 5

## s1e04-i3 · 장면 · fix

- 대사: 한 걸음 또 한 걸음, 나는 여기 있어.
- Claude(fix): As a lyric take, the plain ending and minimum syllables fit, and there are no false notes. However, the keys are full of word-boundary fragments (「또 한 · 는 여 · 나 · 여기」) and do not capture the core information. The skill ko.speaking.promise also does not match this lyric, which has no promise expression. So the keys should be cleaned up to 「한 걸음 · 여기 있어」 and the skill link fixed. / 시험 말 9 — 오노트 0 · 너그러움 0 · 확신 아님 2 · 노트 없음 2 · 다른 노트 0
- 카본(fix): 아이돌 파트 가사를 시연하는 줄에 「하겠다고 약속하기」(ko.speaking.promise) 능력이 잘못 붙어 있고, keys에 어절 경계가 깨진 비단어 조각 「는 여」 등이 들어 있어 판정 시험에서 「나난 여기 있어」 같은 비문이 나오므로 고쳐야 한다. / 시험 말 8 — 오노트 0 · 너그러움 0 · 확신 아님 0 · 노트 없음 1 · 다른 노트 0
- 고칠 점:
  - Replace keys with [{word:'한 걸음'}, {word:'여기 있어', alts:['여기 있다']}] — remove the fragment keys 「또 한 · 나 · 여기 · 는 여(난 여 · 나 여)」
  - 능력: remove the ko.speaking.promise link and connect this to a skill for a performance/reading take (e.g. reading lyrics aloud), or leave it empty
  - Optional: correct the 듣는_사람 label from 「group — 여럿 앞(자기소개)」 to peers (same group members, performance) — to: peers
  - Optional: add 「한 걸음 또 한 걸음, 난 여기 있어.」 to variants
  - 능력(skill)을 『ko.speaking.promise』(하겠다고 약속하기)에서 무대·발표 파트를 표현하는 상황에 맞는 능력으로 바꿈
  - keys에서 깨진 글자 조각 『는 여』(alts 포함)와 군더더기 조각 『또 한』 · 『나』 · 중복 『여기』를 빼고, keys를 [{word: 『한 걸음』}, {word: 『여기 있어』, alts: [『여기에 있어』, 『여기 있다』]}]로 정리함
  - 선택: to를 『group』 대신 같은 조 학생들인 『peers』로 바꿈

## s1e04-a3 · 장면 · fix

- 대사: 아직은 모든 게 낯설지만, 곧 익숙해지겠죠.
- Claude(fix): 듣는 사람·끝맺음·핵심 말·허용 표현·길이는 맞고 판정 시험에 오노트가 없습니다. 다만 능력이 「하겠다고 약속하기」로 잘못 달려 있습니다. 이 대사는 인상을 말하고 짐작하는 말이므로 능력 id를 고쳐야 근거로 쓸 수 있습니다. / 시험 말 10 — 오노트 0 · 너그러움 1 · 확신 아님 0 · 노트 없음 1 · 다른 노트 0
- 카본(fix): 새 환경에 대한 소감과 적응 기대를 말하는 대본 대사에 「하겠다고 약속하기」(ko.speaking.promise) 능력이 잘못 붙어 있고, keys[2].alts에 잘린 조각 「머지않」이 들어가 비문을 만들고 있어 명세를 손봐야 한다. / 시험 말 8 — 오노트 0 · 너그러움 0 · 확신 아님 0 · 노트 없음 1 · 다른 노트 0
- 고칠 점:
  - 능력: ko.speaking.promise(하겠다고 약속하기) 대신 인상·느낌을 말하고 앞으로를 짐작하는 능력 id로 바꿈(예: 소감·인상 말하기 계열)
  - 선택: 문법 「-겠죠(짐작)」에 id를 달아 TOPIK II 읽기 문법의 추측 「-겠-」에 이음
  - 선택: keys[1].alts에 「익숙해지겠어요」 더함
  - 능력(skill)을 『ko.speaking.promise』(하겠다고 약속하기)에서 새 환경에 대한 인상과 적응 기대 말하기에 맞는 능력으로 바꿈
  - keys[2].alts의 잘린 조각 『머지않』을 온전한 부사 『머지않아』로 고침
  - keys[0].alts에 variants에 쓰인 『어색하지만』을 더함

## s1e04-6 · 장면 · pass

- 대사: 먹을 거예요! 그날도 진짜 먹고 싶었어요.
- Claude(pass): 선배 회장의 「먹을 거야, 말 거야」에 해요체로 분명히 답하는 장면 대사다. 받는 끝맺음 · 핵심 말 · variants · 최소 음절이 모두 맞고, 판정 시험과 블라인드 시험 말에서 오노트가 없다. 「먹을 거야!」 같은 반말이 확신 없는 통과로 빠지는 것은 판정 규칙의 한계이고, 장면 대사라 막지 않는다. pass이며, 능력 꼬리표와 alts 보강은 선택 다듬기로 적었다. / 시험 말 10 — 오노트 0 · 너그러움 1 · 확신 아님 1 · 노트 없음 2 · 다른 노트 0
- 카본(fix): 원하는 바를 분명히 말하는 대사에 「하겠다고 약속하기」 능력이 잘못 붙어 있고, keys[1]을 어간 조각 「싶었」으로 잘라 판정 시험에 비문이 생기며, 선택 의문문과 호응하지 않는 한마디 variants(「그럼요!」 등)와 minSyllables 3 때문에 대사 절반 이상이 빠져도 그대로 통과하므로 고쳐야 한다. / 시험 말 8 — 오노트 0 · 너그러움 0 · 확신 아님 1 · 노트 없음 2 · 다른 노트 0
- 판정(pass): 장면 대사이므로 막는 것은 오노트뿐이다. 판정 시험과 두 검수자의 시험 말에서 대본 낱말로 맞게 말한 말에 노트가 난 경우는 없다. 합쇼체로 바꾼 「먹을 겁니다! … 싶었습니다.」는 노트 없는 확신 아님이라 판정을 막지 않는다. A의 「먹을 거예요.」 false_credit은 회차 말투 카드가 가르치는 맞는 짧은 대답(variants)이라 노트 줄 말이 아니다. 「배고팠어요 · 마시고 싶었어요 · 사양할게요」가 노트 없이 지나가는 것은 장면 대사에서 막지 않는 너그러움이다.

B의 고침은 받아들이지 않는다.
- 능력: 제안을 받아들여 먹겠다고 하는 말은 지도 3-4가 약속으로 묶는 자리라 promise가 일곱 능력 가운데 맞다.
- keys[1]을 세 음절 넘는 「먹고 싶었어요」로 합치는 것: 「먹을 거예요!」 · 「네, 좋아요!」 같은 맞는 짧은 대답에 빠진 말 노트가 나 오노트를 만든다.
- minSyllables 8: 「먹을 거예요!」(5음절)에 길이 노트를 준다.
- 「그럼요 · 당연하죠」: 「먹을 거야, 말 거야」에 자연스러운 긍정 대답이라 빼지 않는다.

「싶었 · 먹고」를 두 음절로 짧게 둔 것은 맞게 바꿔 말한 말에 노트를 주지 않으려는 장치다. 판정 시험의 「싶었어요어요」는 도구가 이어 붙인 글이라 명세 탓이 아니다. keys[1].alts의 「먹고 싶었는데」는 문장 가운데의 이음꼴이라 끝맺음 판정에 닿지 않는다.
- 고칠 점:
  - 선택: keys[0].alts에 「먹을 겁니다」 더함(합쇼체로 대본대로 말한 말을 확신 아님에서 확실한 통과로 올리려고)
  - 선택: keys[1].alts에 「먹고 싶었습니다」가 이미 있으니, 「먹을 겁니다! 그날도 진짜 먹고 싶었습니다.」가 확실로 바뀌는지 판정 시험으로 확인함
  - 선택: 능력을 「원하는 것 분명히 말하기 / 제안 받아들이기」 쪽 능력이 있으면 그쪽으로 옮기는 것을 검토한다(지금 ko.speaking.promise도 막지는 않는다).
  - 선택: keys[1].alts에 「먹고 싶었던」 더함(「그날도 먹고 싶었던 거예요」 같은 흔한 말을 받으려고).
  - 능력(skill)을 『ko.speaking.promise』(하겠다고 약속하기)에서 원하는 의사·선택을 분명하게 말하기에 맞는 능력으로 바꿈
  - keys[1]의 어간 조각 『싶었』과 keys[2] 『먹고』를 합쳐 keys[1]을 {word: 『먹고 싶었어요』, alts: [『먹고 싶었습니다』, 『먹고 싶었거든요』, 『먹고 싶었는데요』]}로 바꾸고 반말형 『먹고 싶었는데』와 keys[2]는 뺌
  - keys[0].alts에 합쇼체 『먹을 겁니다』 · 『먹을 것입니다』를 더함
  - variants에서 뒷문장이 빠진 한마디 대답들과 선택 의문문에 호응하지 않는 『그럼요!』 · 『네, 그럼요!』 · 『당연하죠!』 · 『네, 당연하죠!』 · 『좋아요!』 등을 빼고 두 문장 의미를 살린 변형만 남김
  - minSyllables 8

## s1e04-t1 · 처음 보는 · pass

- 대사: 아침부터 머리가 아프고 좀 어지러워요.
- Claude(pass): 보건실 선생님에게 아침부터 머리가 아프고 어지럽다고 말하는 처음 보는 대사다. 높임(polite·formal), 핵심 말 넷(아침부터·머리 아픔·어지러움), 최소 7음절이 모두 알맞다. 판정 시험과 시험 말에서 맞는 말에 노트가 나는 경우도, 틀린 말이 확실한 통과가 되는 경우도 없다. 흔한 변형(「머리 아프고」 「어지러워서」)을 alts에 더하면 확실한 통과를 더 많이 셀 수 있다(선택). / 시험 말 10 — 오노트 0 · 너그러움 0 · 확신 아님 1 · 노트 없음 2 · 다른 노트 0
- 카본(pass): 보건실 선생님께 아침부터 시작된 두통과 어지러움을 설명하는 처음 보는 대사로, 높임과 핵심 정보 세 가지가 빈틈없이 잡혀 있어 오노트와 너그러움 없이 바로 쓸 수 있습니다. 「두통이 있고」나 「머리가 좀 아프고」 정도만 선택으로 보태면 더욱 촘촘해집니다. / 시험 말 8 — 오노트 0 · 너그러움 0 · 확신 아님 0 · 노트 없음 2 · 다른 노트 0
- 고칠 점:
  - 선택: keys[0].alts에 「머리 아프고」 「머리가 아파서」 「두통이 있고」 더함
  - 선택: keys[1].alts에 「어지러워서」 더함
  - 선택: keys[2](머리/두통)는 keys[0]과 겹치므로 빼도 판정이 바뀌지 않음
  - 선택: keys[0].alts에 『두통이 있고』 · 『머리가 좀 아프고』 · 『머리가 좀 아파요』 더함
  - 선택: keys[2](『머리』)는 keys[0]의 모든 표현에 이미 들어 있으므로 빼도 됨

## s1e04-t2 · 처음 보는 · fix

- 대사: 목이 좀 아파. 감기에 걸려서 그래.
- Claude(fix): 친구에게 아픈 상태를 반말로 말하는 처음 보는 대사로, 너그러움은 없다. 다만 다음을 고쳐야 쓸 수 있다: 문장 경계 조각 핵심 말(「아파 감」 · 「래서 목」 · 「서 목」)과 겹치는 「목」 · 「감기」가 맞는 변형의 확실한 통과를 깎는다. 반말만 받는 줄에 해요체 alt가 있다. 「목이 아파.」(4음절)가 길이 노트를 받는다. 상황이 말 놓은 사이를 밝히지 않아 해요체 맞는 말에 끝맺음 노트가 날 수 있다. / 시험 말 9 — 오노트 0 · 너그러움 0 · 확신 아님 3 · 노트 없음 2 · 다른 노트 0
- 카본(fix): 동갑 친구에게 감기로 목이 아프다고 답하는 줄인데, keys[4](「아파 감」)가 경계 어절을 옭아매 허용 변형과 keys[1].alts 상당수를 확신 없음으로 떨어뜨리고 있고, 반말 전용 줄인데도 keys[1].alts에 「목이 아파요」가 들어 있어 판정 시험에서 끝맺음 노트가 납니다. keys[4]와 「목이 아파요」를 빼고 이유 표현을 보강해야 합니다. / 시험 말 9 — 오노트 0 · 너그러움 0 · 확신 아님 2 · 노트 없음 2 · 다른 노트 0
- 고칠 점:
  - keys[2] 「목」, keys[3] 「감기」, keys[4] 「아파 감」(alts 「래서 목」 · 「서 목」) 지움
  - keys[1].alts에서 「목이 아파요」 · 「목이 좀 아프다」 지움
  - keys[1].alts에 「목 아파」 · 「목이 안 좋아」 더함
  - keys[0].alts에 「감기 걸린 것 같아」 · 「감기에 걸린 것 같아」 · 「감기 때문에」 더함
  - minSyllables 4
  - 상황(학습자 언어)에 「말을 편하게 하는 친한 친구」임을 밝힘 — 밝히지 않으려면 ending에 polite 더함
  - 선택: variants에 「나 감기 걸린 것 같아. 목이 아파.」 더함
  - keys[4](『아파 감』) 뺌
  - keys[1].alts에서 『목이 아파요』 빼고 『목이 아파서』 · 『목이 좀 아파서』 더함
  - keys[0].alts에 『감기 때문에』 · 『감기에 걸렸거든』 · 『감기 걸렸거든』 더함

## s1e04-t3 · 처음 보는 · split

- 대사: 저는 금요일 오후가 괜찮아요. 그때 자료를 가져올게요.
- Claude(pass): 조원에게 모임 시간을 정하며 자료를 가져오겠다고 약속하는 처음 보는 대사다. 끝맺음(polite · formal), 핵심 말(가능 · 약속 · 자료 · 금요일 오후), 최소 음절 8이 모두 맞다. 판정 시험과 시험 말에서 오노트도 너그러움도 없다. 다른 요일 · 시간, 부정, 반말은 확실한 통과로 세지 않는다. 합쇼체 「좋습니다 · 가능합니다」와 「시간 있어요 · 준비하겠습니다」를 alts에 더하는 일, 「게요」 키의 「거예요」 정리, 듣는 사람 설명을 peers로 바로잡는 일은 선택 다듬기로 적고 pass로 둔다. / 시험 말 8 — 오노트 0 · 너그러움 0 · 확신 아님 1 · 노트 없음 2 · 다른 노트 0
- 카본(fix): 조원들과 모임 시간을 정하며 자료 준비를 약속하는 줄인데, keys[0].alts에 질문 표현 「어때요」가 섞여 있고 keys[3]에 잘린 어미 조각 「게요 · 겠습」이 중복으로 들어갔으며 합쇼체 허용 표현과 조사 위치도 다듬어야 합니다. 또한 금요일 오후가 바빠서 다른 날이 괜찮다고 한 말이 확실한 통과가 되는 너그러움도 함께 손봐야 합니다. / 시험 말 9 — 오노트 0 · 너그러움 1 · 확신 아님 0 · 노트 없음 2 · 다른 노트 0 / 너그러움 「저는 금요일 오후는 바빠서 토요일이 괜찮아요. 그때 자료를 가져올게요.」 → 통과 · 확실
- 막은 시험 말: 카본 「저는 금요일 오후는 바빠서 토요일이 괜찮아요. 그때 자료를 가져올게요.」(노트 줄 말 · missing) → 통과 · 확실
- 고칠 점:
  - 선택: keys[0].alts에 「좋습니다」 · 「됩니다」 · 「가능합니다」 · 「시간 있어요」 · 「시간 있습니다」 더함(합쇼체와 흔한 맞는 말이 확신 없음으로 빠지지 않게)
  - 선택: keys[1].alts에 「준비하겠습니다」 · 「챙겨 오겠습니다」 · 「가져가겠습니다」 더함
  - 선택: keys[3](「게요」)의 alt 「거예요」 지움, 또는 keys[3] 전체 지움(keys[1]의 word · alts가 이미 약속 끝말을 모두 담고 있고, 「거예요」는 약속이 아닌 계획 꼴)
  - 선택: 듣는 사람 설명 「group — 여럿 앞(자기소개)」을 peers(같은 조 학생들)로 바로잡음(받는 끝맺음 polite · formal은 그대로)
  - keys[3](『게요』) 뺌
  - keys[0].alts에서 『어때요』 빼고 『좋습니다』 · 『가능합니다』 · 『됩니다』 더함
  - keys[1].alts에 『가지고 오겠습니다』 · 『준비해 오겠습니다』 · 『준비하겠습니다』 · 『챙겨 오겠습니다』 더함
  - keys[4].alts에서 『금요일에 오후』 · 『금요일은 오후』 빼고 『금요일 오후가』 · 『금요일 오후도』 · 『금요일 오후에』 더함 (또는 금요일 오후 가능 여부를 함께 묶어 다른 요일 가능 발화와 구별)
  - 선택: to를 『group』에서 『peers』로 다듬음

## s1e04-t4 · 처음 보는 · split

- 대사: 어제 빠진 만큼 오늘 정리는 제가 다 할게요.
- Claude(pass): The polite/formal endings, the keys (promise, 정리, who does it, 어제/오늘) and the alts are correct. The judge tests and blind test lines show no wrong notes and no leniency. Pass. One optional addition: 『제가 정리』 to the alts of keys[2]. / 시험 말 9 — 오노트 0 · 너그러움 0 · 확신 아님 3 · 노트 없음 2 · 다른 노트 0
- 카본(fix): 조장 선배에게 어제 빠진 만큼 오늘 정리를 다 맡겠다고 약속하는 줄인데, keys[2](「제가 다 할」)가 어절을 쪼개 자연스러운 어순을 막고 있고, keys[4](「어제」)와 variants[3]~[5]가 충돌해 앞 맥락이 통째로 빠진 「오늘 정리는 제가 할게요.」는 확실한 통과가 되면서 「빠진 만큼 오늘 정리는 제가 다 할게요.」는 확신 없음으로 밀립니다. keys[2]와 variants, keys[4].alts, 「마무리」 허용 표현을 함께 고쳐야 합니다. / 시험 말 9 — 오노트 0 · 너그러움 1 · 확신 아님 3 · 노트 없음 2 · 다른 노트 0 / 너그러움 「오늘 정리는 제가 할게요.」 → 통과 · 확실
- 막은 시험 말: 카본 「오늘 정리는 제가 할게요.」(노트 줄 말 · missing) → 통과 · 확실
- 고칠 점:
  - 선택: keys[2].alts에 『제가 정리』 · 『제가 다 정리』 더함 (so the common 「오늘 제가 정리할게요」 can count as a sure pass)
  - keys[2]를 { "word": "제가", "alts": ["저 혼자"] }로 고침
  - variants에서 앞 맥락(어제 빠진 몫)이 없는 『오늘 정리는 제가 다 할게요.』 · 『오늘 정리는 제가 할게요.』 · 『오늘 정리는 제가 하겠습니다.』 뺌
  - keys[4](『어제』).alts에 『빠진』 · 『빠져서』 · 『빠졌으니까』 · 『빠진 대신』 더함
  - keys[1](『정리』).alts에서 중복인 『정리는』 빼고 『마무리』 더함
  - keys[0].alts에 『맡겠습니다』 · 『해 오겠습니다』 더함

## s1e04-t5 · 처음 보는 · fix

- 대사: 이 약은 밥 먹고 먹어야 해요?
- Claude(fix): 약사에게 하는 해요체 묻기로, 높임 · 핵심 말 · 허용 표현은 맞고 판정 시험에도 오노트가 없다. 다만 최소 음절 6이 「식사 후요? · 밥 먹은 뒤요?」 같은 짧은 맞는 되물음에 길이 노트(incorrect)를 줄 것이다. 이미 4음절 variants를 받고 있으니 minSyllables를 4로 낮추고 짧은 variants를 더해 고친다. / 시험 말 10 — 오노트 0 · 너그러움 0 · 확신 아님 1 · 노트 없음 2 · 다른 노트 0
- 카본(fix): 과제 설정과 모범 대사는 약국 상황에 잘 맞지만, 핵심 말 설계와 최소 음절 · 허용 변형을 손봐야 한다. keys[0](『먹어야 해요』)과 keys[2](『먹고 먹어야』)가 본동사를 중복으로 물고 있고 『식후에 먹』처럼 어간만 잘라 적어 『이 약은 식후에 먹어야 해요?』 · 『밥 먹고 이 약 먹어야 해요?』 · 『이 약은 밥 먹고 먹어야 하나요?』 같은 흔한 정답이 확실한 통과에서 빠지는 반면, 어순이 반대인 『이 약 먹고 밥 먹어야 해요?』가 통과될 위험이 있다. 또한 minSyllables가 6이라 『식후인가요?』 · 『식후에 먹죠?』 같은 5음절 질문에 길이 오노트가 나며, variants의 『밥 먹고요?』와 오표기 『식후에요? · 식사 후에요?』도 정리가 필요하다. / 시험 말 9 — 오노트 1 · 너그러움 0 · 확신 아님 2 · 노트 없음 2 · 다른 노트 0 / 오노트 「식후인가요?」 → 노트 길이(최소 6음절)
- 막은 시험 말: 카본 「식후인가요?」(맞는 말) → 노트 길이(최소 6음절)
- 고칠 점:
  - minSyllables 4
  - variants에 「식후요?」 · 「식사 후요?」 · 「밥 먹은 후에요?」 · 「밥 먹은 뒤요?」 · 「밥 먹고 나서요?」 더함
  - 선택: 상황을 「약을 밥 먹고 먹어야 하는지 약사에게 확인할 때」로 고쳐 뜻과 맞춤(「언제 먹어요?」로 빠지는 확신 없음을 줄임)
  - keys[0].alts에 『먹어야 하나요』 · 『먹으면 되나요』 · 『먹죠』 · 『먹는 약이에요』 · 『복용해야 해요』 · 『복용해야 하나요』 · 『복용해요』 · 『복용하나요』 더함
  - keys[1](『밥』)과 keys[2](『먹고 먹어야』)를 하나로 합쳐 keys[1]을 word 『밥 먹고』, alts [『밥을 먹고』, 『식사하고』, 『식사를 하고』, 『식후에』, 『식사 후에』, 『밥 먹은 후에』, 『밥 먹은 뒤에』, 『밥 먹은 다음에』, 『식사한 후에』, 『식사한 뒤에』]로 바꿈 (기존 keys[2] 삭제)
  - minSyllables 5
  - variants에서 『밥 먹고요?』 · 『식후에요?』 · 『식사 후에요?』를 빼고 『식사 후예요?』 · 『식후인가요?』 · 『식사 후인가요?』 · 『이 약은 식후에 먹어야 해요?』 더함
