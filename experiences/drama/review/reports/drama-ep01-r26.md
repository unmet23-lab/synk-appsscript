# 검수 묶음 drama-ep01-r26

- 대사 18(장면 9 · 처음 보는 9) · 기준 drama-spec-r7 e510dd48888976b6
- 판정: 통과 16 · 고침 2 · 뺌 0 · 엇갈림(판정 전) 0 · 미완 0
- Claude 일괄 추정 $1.8196 + 판정 $0.5064 = $2.3260 → 1,000문항 어림 $129.22
- 토큰 합계: 입력 365998 · 캐시 쓰기 0 · 캐시 읽기 0 · 출력 108758
- 카본 호출 5회 · 62분(구독, 추가 비용 없음)

| ref | 문항 | 결과 | Claude | 카본 | 메모 |
|---|---|---|---|---|---|
| u001 | s1e01-1 | pass | pass | pass | 교수에게 처음 인사하고 자신을 소개하는 장면 대사로, 명세는 학습 근거로 쓸 만하다. 받는 끝맺음 polite·formal, 핵심 말(인사·새로 온 유학생), alts·variants, 최소 음절 11이 모두 맞다. 판정 시험과 시험 말에서 오노트는  |
| u002 | s1e01-2 | pass | pass | pass | The keys capture the contrast and the change in progress, and the alts are same-meaning polite or formal forms. The ending rule, the 9-sylla |
| u003 | s1e01-3 | pass | pass | pass | 교수에게 용건을 말하는 장면 대사다. 끝맺음(해요체·합쇼체), 핵심 말(과제·여쭤볼 게 있어서), alts, 최소 음절 8이 모두 알맞다. 판정 시험과 시험 말에서 오노트가 없다. 바꿔 말하기(「물어볼 게」)와 「과제」 바꿈이 지나가는 것은 장면 대사 |
| u004 | s1e01-4 | pass | pass | pass | Scene line where the student asks the professor about the deadline. The keys hold the two essential pieces of information (what is asked abo |
| u005 | s1e01-5 | pass | pass | pass | 교수의 마감 안내에 합쇼체로 받아들이고 감사하는 장면 대사다. 받는 끝맺음 · 핵심 말 두 개 · 허용 표현 · minSyllables 7이 모두 맞고, 대본 낱말로 맞게 말한 말에 오노트가 없다. 핵심 말 하나를 뺀 말이 「-ㅂ니다」 꼬리를 나눠 확 |
| u006 | s1e01-6 | pass | pass | pass | Senior + 해요체 scene line. The two keys (reason 「길을 잃어서」 and experience 「헤맸어요」) fit the line's purpose, and the alts are all same-meaning, hon |
| u007 | s1e01-7 | pass | pass | pass | In this scene line the student asks a senior where the library is. Accepting 해요체 and 합쇼체 suits the listener. The keys capture only 도서관 and t |
| u008 | s1e01-8 | pass | pass | pass | 선배에게 하는 감사 대사로 해요체 · 합쇼체 받기가 맞다. 핵심 말 「덕분에 · 살았어요」가 목표 표현을 잡고, 최소 7음절은 한두 낱말 대답만 거른다. 판정 시험과 블라인드 시험 말에서 오노트가 없다. 「다행이에요」류 alts가 「덕분에」와 붙으면  |
| u009 | s1e01-9 | pass | pass | pass | 선배에게 커피를 사겠다고 약속하는 장면 대사다. 핵심 말 「살게요」와 높임이 맞는 alts, 최소 3음절, polite · formal 끝맺음이 모두 맞아 오노트가 없다. 「갈게요」 같은 한 소리 차이는 판정 규칙의 한계로만 남긴다. / 시험 말 9  |
| u010 | s1e01-t1 | pass | pass | fix | No probe from either reviewer, and no judge-test row, gave a wrong note.

**B's leniency case: 「수강 신청 취소 문제로 왔어요」 (sure pass).** I do not ac |
| u011 | s1e01-t2 | pass | pass | pass | This unseen line asks library staff for a book's return date. The accepted endings (polite and formal), the two keys (return date + when), t |
| u012 | s1e01-t3 | pass | pass | pass | 사감 선생님께 지낼 만한지 답하는 처음 보는 대사다. 해요체 · 합쇼체만 받고, 핵심 말 둘(지난 어려움 · 나아진 지금)이 능력의 두 축을 잡으며, 둘 다 들려야 확실한 통과라 정보가 틀린 말이 확실한 통과로 세어지지 않는다. minSyllables |
| u013 | s1e01-t4 | pass | pass | fix | 이 줄은 처음 본 교직원에게 복사실 위치를 묻는 처음 보는 대사다. 명세는 학습 근거로 써도 될 만큼 맞다.

- **끝맺음:** 받는 끝맺음은 해요체·합쇼체뿐이라 교직원에게 맞다.
- **핵심 말:** 찾는 곳(복사실)과 위치 묻기 둘만 잡아 군말은 |
| u014 | s1e01-t5 | fix | pass | fix | 끝맺음 polite·formal, 핵심 말 셋(새로 온·유학생·잘 부탁드립니다), minSyllables 9, 능력 ko.speaking.greet는 맞다. 두 검수자의 판정 시험과 시험 말에서 오노트·너그러움은 없다. A의 「작년에 온」과 B의 「작 |
| u015 | s1e01-t6 | pass | pass | fix | 처음 보는 어른에게 해요체·합쇼체만 받는 것은 맞다. 핵심 말은 「정문」과 위치를 묻는 말 계열이고, 사정 설명과 받아 적기가 틀리기 쉬운 「새솔대」를 빼 맞는 말을 막지 않는다. 「후문」이나 질문이 빠진 말은 확신 없음으로 남아 확실한 통과가 되지  |
| u016 | s1e01-t7 | pass | pass | pass | 조교에게 고마움을 전하는 처음 보는 대사다. 높임(polite · formal), 두 축 핵심 말(덕분 · 감사), 존댓말 alts, minSyllables 6이 모두 목적에 맞는다. 판정 시험과 블라인드 시험 말에서 오노트 · 너그러움이 없다. 「아 |
| u017 | s1e01-t8 | fix | pass | fix | B is right, and the problem it found matters. 「교수님, 과제를 언제 제출하는지 여쭤봐도 될까요?」 asks for the deadline, not the place, which is wrong information |
| u018 | s1e01-t9 | pass | pass | pass | 처음 보는 대사 s1e01-t9의 명세는 쓸 만하다. 선배에게 polite·formal만 받고, 핵심 말은 「편의점」과 위치 물음 두 정보로 잡혀 있다. 찾는 곳이 틀린 말은 확실한 통과가 되지 않는다. 판정 시험과 블라인드 시험 말에서 오노트와 너그 |

## s1e01-1 · 장면 · pass

- 대사: 안녕하세요, 교수님. 이번 학기에 새로 온 유학생이에요.
- Claude(pass): 교수에게 처음 인사하고 자신을 소개하는 장면 대사로, 명세는 학습 근거로 쓸 만하다. 받는 끝맺음 polite·formal, 핵심 말(인사·새로 온 유학생), alts·variants, 최소 음절 11이 모두 맞다. 판정 시험과 시험 말에서 오노트는 없다. 「-이야」 반말, 「교환학생」, 핵심 말을 뺀 말이 노트 없이 지나가는 것은 판정 한계이며, 평가로 세지 않는 장면 대사라 통과로 둔다. / 시험 말 9 — 오노트 0 · 너그러움 1 · 확신 아님 0 · 노트 없음 1 · 다른 노트 0
- 카본(pass): 지도교수 연구실 첫인사와 자기소개 장면 대사로, 높임·핵심 말·최소 음절이 모두 알맞고 대본 낱말 변형에서 오노트가 없어 그대로 쓸 수 있다. / 시험 말 8 — 오노트 0 · 너그러움 0 · 확신 아님 0 · 노트 없음 2 · 다른 노트 0
- 고칠 점:
  - 선택: 「…유학생이야」 같은 반말 끝은 판정이 확신하지 못해 노트가 나지 않는다. 판정 한계로 기록해 둔다(명세는 그대로 둔다).
  - 선택: keys[1].alts 「새로 온 학생」이 「교환학생」도 받는다. 장면 대사라 그대로 두되, 같은 목적의 처음 보는 대사를 만들 때는 「유학생」 정보를 분명히 잡는다.

## s1e01-2 · 장면 · pass

- 대사: 아직 낯설지만 조금씩 익숙해지고 있어요.
- Claude(pass): The keys capture the contrast and the change in progress, and the alts are same-meaning polite or formal forms. The ending rule, the 9-syllable minimum and the missing-word judgment all work as intended, with no false notes in the judgment tests or the blind test utterances. Pass, with only optional suggestions for extra alts. / 시험 말 8 — 오노트 0 · 너그러움 2 · 확신 아님 0 · 노트 없음 0 · 다른 노트 0
- 카본(pass): 한국 생활 적응 근황을 답하는 장면 대사로, 대조와 진행의 두 핵심 말 및 허용 표현이 짜임새 있게 잡혀 있어 오노트 없이 통과한다. / 시험 말 8 — 오노트 0 · 너그러움 1 · 확신 아님 0 · 노트 없음 0 · 다른 노트 0
- 고칠 점:
  - 선택: keys[1].alts에 『익숙해져 가고 있어요』 · 『적응해 가고 있어요』 더함(흔한 쉬운 말)
  - 선택: keys[0].alts의 『서툴지만』은 생활에 대해 조금 어색하니 빼도 됨
  - 선택: keys[1].alts에 합쇼체 짝 『적응이 되고 있습니다』 · 『괜찮아지고 있습니다』 · 『나아지고 있습니다』 더함

## s1e01-3 · 장면 · pass

- 대사: 과제에 대해 여쭤볼 게 있어서 왔어요.
- Claude(pass): 교수에게 용건을 말하는 장면 대사다. 끝맺음(해요체·합쇼체), 핵심 말(과제·여쭤볼 게 있어서), alts, 최소 음절 8이 모두 알맞다. 판정 시험과 시험 말에서 오노트가 없다. 바꿔 말하기(「물어볼 게」)와 「과제」 바꿈이 지나가는 것은 장면 대사라 막지 않는다. 문법 id 이름 다듬기만 선택으로 남기고 통과로 둔다. / 시험 말 9 — 오노트 0 · 너그러움 1 · 확신 아님 0 · 노트 없음 2 · 다른 노트 0
- 카본(pass): 연구실 방문 용건을 공손히 밝히는 장면 대사로, 핵심 말 범위와 허용 표현 폭이 알맞아 자연스러운 구어 변형까지 오노트 없이 받아 준다. / 시험 말 8 — 오노트 0 · 너그러움 1 · 확신 아님 0 · 노트 없음 1 · 다른 노트 0
- 고칠 점:
  - 선택: 문법 id 「ko.speaking.grammar.have-to-do」를 「-(으)ㄹ 게 있다(할 것이 있다)」 뜻에 맞게 「ko.speaking.grammar.have-something-to」 등으로 바꾸는 것을 검토한다. 의무 표현 -아/어야 하다와 헷갈리지 않게 하려는 것이다.

## s1e01-4 · 장면 · pass

- 대사: 제출 기한이 언제까지인지 궁금해서요.
- Claude(pass): Scene line where the student asks the professor about the deadline. The keys hold the two essential pieces of information (what is asked about, until when). The alts and variants keep the same meaning and a polite level. The polite/formal endings, minSyllables 6 and every judge test result are as expected. No false notes. Some plain endings (「…야?」 · 「궁금해.」) and wrong-information lines pass unsure without a note, but that is a judge-rule limit and does not block a scene line. Pass, with optional additions to the alts. / 시험 말 10 — 오노트 0 · 너그러움 1 · 확신 아님 0 · 노트 없음 1 · 다른 노트 0
- 카본(pass): 과제 제출 기한을 완곡하게 묻는 장면 대사로, 핵심 말과 최소 음절(6음절), 직접 의문 허용 변형까지 세심하게 설계되어 그대로 쓸 수 있다. / 시험 말 8 — 오노트 0 · 너그러움 0 · 확신 아님 0 · 노트 없음 2 · 다른 노트 0
- 고칠 점:
  - 선택: keys[1].alts에 『언제까지죠』 · 『언제까지일까요』 더함 (흔한 해요체 물음이 확신 없음으로 빠지지 않게)
  - 선택: keys[0].alts에 『기한』 더함 (「기한이 언제까지인지 궁금해서요」처럼 문맥상 맞는 줄임을 확실한 통과로)
  - 선택: keys[1].alts에 『언제예요』 · 『언제인가요』 · 『언제입니까』 더함

## s1e01-5 · 장면 · pass

- 대사: 네, 알겠습니다. 감사합니다, 교수님.
- Claude(pass): 교수의 마감 안내에 합쇼체로 받아들이고 감사하는 장면 대사다. 받는 끝맺음 · 핵심 말 두 개 · 허용 표현 · minSyllables 7이 모두 맞고, 대본 낱말로 맞게 말한 말에 오노트가 없다. 핵심 말 하나를 뺀 말이 「-ㅂ니다」 꼬리를 나눠 확신 없는 통과가 되는 것은 판정 규칙의 한계이고, 장면 대사라 막지 않는다. pass. / 시험 말 9 — 오노트 0 · 너그러움 1 · 확신 아님 0 · 노트 없음 1 · 다른 노트 0
- 카본(pass): 교수님께 마감 안내를 확인하고 감사 인사로 대화를 맺는 장면 대사로, 핵심 말·허용 표현·최소 음절(7음절)·높임 설정이 모두 적절해 오노트 없이 안정적으로 작동한다. / 시험 말 8 — 오노트 0 · 너그러움 0 · 확신 아님 0 · 노트 없음 2 · 다른 노트 0

## s1e01-6 · 장면 · pass

- 대사: 네, 맞아요. 길을 잃어서 한참 헤맸어요.
- Claude(pass): Senior + 해요체 scene line. The two keys (reason 「길을 잃어서」 and experience 「헤맸어요」) fit the line's purpose, and the alts are all same-meaning, honorific forms. The informal ending gets a note, a too-short answer gets a length note, and replacing 헤맸어요 gets a missing note. No wrong notes on correct utterances. A changed reason passes without a note, but that does not block a non-assessed scene line. Pass. / 시험 말 9 — 오노트 0 · 너그러움 1 · 확신 아님 0 · 노트 없음 2 · 다른 노트 0
- 카본(pass): 선배에게 길을 잃어 헤맨 일을 설명하는 장면 대사로, 핵심 말 두 개와 최소 음절(8음절)이 반쪽 대답만 정확히 거르고 자연스러운 구어 변형은 막지 않아 그대로 쓸 수 있다. / 시험 말 8 — 오노트 0 · 너그러움 1 · 확신 아님 0 · 노트 없음 1 · 다른 노트 0
- 고칠 점:
  - 선택: keys[0].alts에 구어에서 목적격 조사를 뺀 『길 잃어서』 더함

## s1e01-7 · 장면 · pass

- 대사: 네, 선배님! 그런데 혹시 도서관이 어디에 있는지 아세요?
- Claude(pass): In this scene line the student asks a senior where the library is. Accepting 해요체 and 합쇼체 suits the listener. The keys capture only 도서관 and the location question. minSyllables 9 filters out one-word answers without blocking short correct ones. No false notes in the harness or blind tests. When the location question is missing or changed, the result is an uncertain pass. That only means a scene-line note was missed, so it does not block. Pass. / 시험 말 8 — 오노트 0 · 너그러움 1 · 확신 아님 0 · 노트 없음 0 · 다른 노트 0
- 카본(pass): 통성명 뒤 화제를 돌려 선배에게 도서관 위치를 공손히 묻는 장면 대사로, 호칭 생략·변경을 열어 둔 핵심 말 구성과 최소 음절 9 지정이 잘 짜여 있어 문제없이 통과한다. / 시험 말 8 — 오노트 0 · 너그러움 0 · 확신 아님 0 · 노트 없음 1 · 다른 노트 0

## s1e01-8 · 장면 · pass

- 대사: 정말요? 선배님 덕분에 살았어요.
- Claude(pass): 선배에게 하는 감사 대사로 해요체 · 합쇼체 받기가 맞다. 핵심 말 「덕분에 · 살았어요」가 목표 표현을 잡고, 최소 7음절은 한두 낱말 대답만 거른다. 판정 시험과 블라인드 시험 말에서 오노트가 없다. 「다행이에요」류 alts가 「덕분에」와 붙으면 조금 어색한 것은 선택 다듬기로만 적는다. / 시험 말 9 — 오노트 0 · 너그러움 0 · 확신 아님 0 · 노트 없음 1 · 다른 노트 0
- 카본(pass): 같이 가 주겠다는 선배에게 「덕분에 살았어요」로 고마움을 전하는 장면 대사로, 호칭을 강제하지 않은 핵심 말 선정과 최소 음절(7음절)·허용 표현 구성이 모두 탄탄하다. / 시험 말 8 — 오노트 0 · 너그러움 0 · 확신 아님 0 · 노트 없음 0 · 다른 노트 0
- 고칠 점:
  - 선택: keys[1].alts의 「다행이에요 · 다행이네요 · 다행입니다 · 도움이 됐어요」는 「덕분에」와 붙으면 조금 어색하다(「선배님 덕분에 다행이에요」). 장면 대사라 남겨도 되지만, 대본 표현 「살았어요」 쪽으로 좁히려면 「살았네요 · 살았습니다」만 두는 것을 검토.

## s1e01-9 · 장면 · pass

- 대사: 네, 꼭 살게요!
- Claude(pass): 선배에게 커피를 사겠다고 약속하는 장면 대사다. 핵심 말 「살게요」와 높임이 맞는 alts, 최소 3음절, polite · formal 끝맺음이 모두 맞아 오노트가 없다. 「갈게요」 같은 한 소리 차이는 판정 규칙의 한계로만 남긴다. / 시험 말 9 — 오노트 0 · 너그러움 2 · 확신 아님 0 · 노트 없음 0 · 다른 노트 0
- 카본(pass): 선배에게 약속하는 장면 대사로, 높임 설정·최소 음절·핵심 말과 허용 표현 모두 군더더기 없이 잘 짜여 있어 그대로 쓸 수 있다. / 시험 말 9 — 오노트 0 · 너그러움 2 · 확신 아님 0 · 노트 없음 0 · 다른 노트 0

## s1e01-t1 · 처음 보는 · pass

- 대사: 수강 신청에 대해 여쭤볼 게 있어서 왔어요.
- Claude(pass): Unseen line (TA, stating purpose). The ending, length, and keys all work correctly. In both the judge test and the blind test utterances there were no wrong notes and no lenient sure passes. Wrong topics only reach unsure. As optional tidy-ups: add a few phrasings such as 「질문하고 싶어서」, and remove the redundant key 「수강」. Pass. / 시험 말 9 — 오노트 0 · 너그러움 0 · 확신 아님 0 · 노트 없음 2 · 다른 노트 0
- 카본(fix): keys[2].alts에 질문·문의 뜻이 없는 「때문에 왔어요 · 문제로 왔어요 · 일로 왔어요 · 관련해서 왔어요」가 들어 있어 「수강 신청 취소 문제로 왔어요」 같은 다른 용건까지 확실한 통과로 세어지므로 이를 빼고, 흔한 「질문하려고 · 질문드리러」 계열을 보강해야 한다. / 시험 말 8 — 오노트 0 · 너그러움 1 · 확신 아님 0 · 노트 없음 1 · 다른 노트 0 / 너그러움 「수강 신청 취소 문제로 왔어요.」 → 통과 · 확실
- 판정(pass): No probe from either reviewer, and no judge-test row, gave a wrong note.

**B's leniency case: 「수강 신청 취소 문제로 왔어요」 (sure pass).** I do not accept this as grounds for a fix, for two reasons.

- **The alts are not the cause.** Removing 「때문에/문제로/일로/관련해서 왔어요」 would not stop a wrong topic from becoming a sure pass. The text contains 「수강 신청」, so an utterance like 「수강 신청 취소에 대해 여쭤보러 왔어요」 would still be a sure pass. As A noted, this comes from the judge rule that a key matches when it is contained in the text. That is a rule limit, and the topic is closely related.
- **These alts are correct.** 「수강 신청 때문에 왔어요 · 수강 신청 일로 왔어요」 are among the most common correct ways to state the purpose of a visit to staff. Stating the purpose (ko.speaking.purpose) does not require the word for asking. Under the 10-30 policy of accepting easy expressions with the same meaning, removing them would only lose credit for correct independent attempts.

**B's other proposal.** B wanted to add 「질문하려고」, but B's own probe 「수강 신청에 대해 질문하려고 왔어요」 already got a sure pass. So that addition is not essential.

**Other probes.**
- Wrong topics (장학금, 기숙사 신청) only reach unsure, so there is no leniency.
- A plain ending (「왔어」 · 「돼?」) gets an ending note.
- One- or two-word answers get a length note (minSyllables 7).
- Short correct sentences such as 「수강 신청 때문에 왔어요」 are not blocked.

**Remaining criteria.** listener_fit, skill_fit, level_fit, naturalness, unseen_fit and culture_bias are all ok. The situation card does not reveal the Korean answer, and the task transfers the scene line s1e01-3 to a different topic and a different listener.

The spec is good enough to use as learning evidence, so the verdict is pass. The only remaining items are optional tidy-ups.
- 막은 시험 말: 카본 「수강 신청 취소 문제로 왔어요.」(노트 줄 말 · missing) → 통과 · 확실
- 고칠 점:
  - 선택: keys[2].alts에 『질문하고 싶어서』, 『질문드리러』, 『질문드릴 게 있어서』, 『문의하려고』, 『문의하고 싶어서』 더함 — 흔한 맞는 말이 확신 없음으로 빠지지 않게
  - 선택: keys[1](『수강』) 뺌 — 『수강 신청』이 들리면 늘 함께 들리는 겹친 핵심 말이라 판정이 바뀌지 않음
  - 참고(판정 규칙 한계): 『수강 신청 취소/정정에 대해…』처럼 『수강 신청』을 품은 다른 세부 용건이 확실한 통과가 되는 것은 alts가 아닌 포함 매칭 규칙 탓이라 명세로 막지 않음
  - Optional: add 『질문하고 싶어서』, 『질문하려고』, 『문의하려고』, 『문의하고 싶어서』 to keys[2].alts. These are common correct phrasings that would then count as independent attempts.
  - Optional: remove keys[1] (「수강」). It is always heard together with keys[0] 「수강 신청」, so it is redundant and removing it changes no verdict.
  - keys[2].alts에서 『때문에 왔어요』, 『때문에 왔습니다』, 『때문에 왔는데요』, 『일로 왔어요』, 『일로 왔습니다』, 『문제로 왔어요』, 『관련해서 왔어요』 뺌
  - keys[2].alts에 『질문하려고』, 『질문드리러』, 『질문드리려고』, 『질문드릴 게 있어서』, 『질문할 게 있어서』 더함

## s1e01-t2 · 처음 보는 · pass

- 대사: 이 책 반납 기한이 언제까지인지 궁금해서요.
- Claude(pass): This unseen line asks library staff for a book's return date. The accepted endings (polite and formal), the two keys (return date + when), the alts and minSyllables 6 all fit. In the tool's results and my blind tests there were no false notes and no leniency. The only optional addition is 『대출 기간』 for key 1. Cases like a past-tense question still passing are a substring-matching limitation of the rules, not a spec fault. Verdict: pass. / 시험 말 10 — 오노트 0 · 너그러움 0 · 확신 아님 0 · 노트 없음 2 · 다른 노트 0
- 카본(pass): 도서관 책 반납 기한을 공손하게 묻는 처음 보는 대사로, 반납 장소나 연장 문의 같은 오답은 걸러 내면서 자연스러운 질문 표현은 폭넓게 받아 그대로 학습 근거로 쓸 수 있다. / 시험 말 9 — 오노트 0 · 너그러움 0 · 확신 아님 0 · 노트 없음 2 · 다른 노트 0
- 고칠 점:
  - 선택: add 『대출 기간』 to keys[0].alts — counts the common correct answer 『이 책 대출 기간이 어떻게 돼요?』 as a sure pass
  - 선택: keys[1].alts에 『날짜가 궁금』 더함

## s1e01-t3 · 처음 보는 · pass

- 대사: 처음엔 힘들었지만 조금씩 익숙해지고 있어요.
- Claude(pass): 사감 선생님께 지낼 만한지 답하는 처음 보는 대사다. 해요체 · 합쇼체만 받고, 핵심 말 둘(지난 어려움 · 나아진 지금)이 능력의 두 축을 잡으며, 둘 다 들려야 확실한 통과라 정보가 틀린 말이 확실한 통과로 세어지지 않는다. minSyllables 9는 가장 짧은 맞는 말(「힘들었지만 괜찮아요」)을 막지 않는다. 판정 시험과 블라인드 시험 말에서 오노트 · 너그러움이 없어 pass로 둔다. 다만 「요즘은 괜찮아요」 · 「좋아지고 있어요」 같은 흔한 말을 alts에 더하면 혼자 해 봄을 더 잘 센다. / 시험 말 9 — 오노트 0 · 너그러움 0 · 확신 아님 0 · 노트 없음 1 · 다른 노트 0
- 카본(pass): 기숙사 생활의 초기 어려움과 적응해 가는 변화를 말하는 처음 보는 대사로, 두 핵심 마디와 최소 음절·허용 표현이 짜임새 있게 잡혀 있어 그대로 쓸 수 있다. / 시험 말 9 — 오노트 0 · 너그러움 0 · 확신 아님 0 · 노트 없음 2 · 다른 노트 0
- 고칠 점:
  - 선택: keys[1].alts에 「요즘은 괜찮아요」 · 「요즘은 익숙해요」 더함(흔한 맞는 말이 확신 없음으로 빠지지 않게)
  - 선택: keys[1].alts에 「좋아지고 있어요」 · 「좋아지고 있습니다」 더함
  - 선택: keys[1].alts에 『익숙해요』 더함

## s1e01-t4 · 처음 보는 · pass

- 대사: 선생님, 혹시 복사실이 어디에 있는지 아세요?
- Claude(pass): 처음 본 교직원에게 복사실 위치를 묻는 처음 보는 대사다. 끝맺음(polite · formal), 핵심 말(복사실 + 위치 묻기), alts, 최소 음절 6이 모두 맞다. 판정 시험과 블라인드 시험 말에서 오노트도 너그러움도 없어 pass다. 선택으로 「복사하는 곳」 · 「어디인지」를 alts에 더하면 맞는 바꿔 말하기를 더 확실히 셀 수 있다. / 시험 말 9 — 오노트 0 · 너그러움 0 · 확신 아님 0 · 노트 없음 2 · 다른 노트 0
- 카본(fix): 핵심 말 구성과 최소 음절, 높임 설정이 모두 탄탄해 오노트나 너그러움은 없지만, 학습자가 교과서 기본형으로 흔히 말하는 비축약 간접의문 표현 『어디인지』와 『어디로 가나요』가 허용 표현에서 빠져 있어 이를 더하면 좋겠습니다. / 시험 말 9 — 오노트 0 · 너그러움 0 · 확신 아님 0 · 노트 없음 2 · 다른 노트 0
- 판정(pass): 이 줄은 처음 본 교직원에게 복사실 위치를 묻는 처음 보는 대사다. 명세는 학습 근거로 써도 될 만큼 맞다.

- **끝맺음:** 받는 끝맺음은 해요체·합쇼체뿐이라 교직원에게 맞다.
- **핵심 말:** 찾는 곳(복사실)과 위치 묻기 둘만 잡아 군말은 막지 않는다. 다른 장소(도서관·화장실)나 다른 정보(문 닫는 시간)를 묻는 말은 확신 없음으로 빠진다. 그래서 틀린 말이 확실한 통과가 되지 않는다.
- **최소 음절:** 6이라 「복사실요?」는 길이 노트로 걸러지고, 「복사실 어디예요?」(7음절) 같은 짧은 맞는 질문은 걸리지 않는다.
- **판정 시험:** 모범 대사와 alts 대체 21개가 모두 확실한 통과다. 끝 「요」를 빼면 끝맺음 노트가 나고, 핵심 말을 빼면 확신 없음이다.
- **두 검수자의 시험 말:** 오노트도 너그러움도 없다. 반말 「알아?」·「어디야」·「있어?」에는 끝맺음 노트가 났다. missing 줄 말 4개는 확신 없음으로 빠졌다. 처음 보는 대사의 판정 규칙(빠진 말 노트 없음)에 따른 결과라 너그러움이 아니다.

**B의 지적 검토:** B는 alts_ok를 false로 두고 「어디인지」가 0.8 아래로 떨어진다고 했다. 그러나 B 자신의 시험 말 「죄송한데요, 복사실이 어디인지 알려 주실 수 있어요?」가 실제로 확실한 통과로 판정됐다. A의 「…어디인지 알려 주실 수 있으세요?」도 같다. 그래서 이 지적은 근거가 없다. 「어디로 가나요」는 「복사실은 어디로 가나요?」가 다소 어색하고 「어떻게 가요/가야」·「어디로 가면」이 이미 있어, 빠져도 판정을 막을 만큼 흔한 말은 아니다.

**판정 규칙의 한계(명세 탓 아님):** 「복사실이 어디에 있는지 알아요」처럼 핵심 말을 다 넣고 뜻만 다른 평서문은 확실한 통과가 될 수 있다. 판정 규칙의 한계로 적고 명세 탓으로 막지 않는다.

따라서 pass로 두고, 다듬기는 선택으로만 적는다.
- 고칠 점:
  - 선택: keys[0].alts에 「복사하는 곳」, 「복사할 수 있는 곳」 더함(「복사실」을 모르는 학습자의 바꿔 말하기를 혼자 해 봄으로 세게)
  - 선택: keys[1].alts에 「어디인지」 더함(지금도 시험 말에서 확실한 통과지만, 받아 적기 차이에 대비해 풀어 쓴 꼴을 명시)
  - 선택: keys[1].alts에 「어떻게 가나요」 더함(「어떻게 가요」의 -나요 꼴)
  - 선택: keys[0].alts에 「복사하는 곳」, 「복사할 수 있는 곳」 더함(「복사실」을 모르는 학습자의 흔한 바꿔 말하기를 혼자 해 봄으로 세게)
  - 선택: keys[1].alts에 「어디인지」 더함(「어딘지」의 풀어 쓴 꼴이 받아 적기에 따라 0.8 아래로 떨어질 수 있음)
  - keys[1].alts에 『어디인지』 더함
  - keys[1].alts에 『어디로 가나요』 더함

## s1e01-t5 · 처음 보는 · fix

- 대사: 이번 학기에 새로 온 유학생이에요. 잘 부탁드립니다.
- Claude(pass): 여럿 앞 자기소개를 다루는 처음 보는 대사다. 끝맺음(polite · formal), 핵심 말 셋, alts, minSyllables 9가 모두 맞고, 판정 시험과 블라인드 시험 말에서 오노트와 너그러움이 없다. 「이번 학기에 온/왔」 같은 흔한 말을 alts에 더하면 혼자 해 봄을 더 잘 센다(선택). / 시험 말 8 — 오노트 0 · 너그러움 0 · 확신 아님 2 · 노트 없음 1 · 다른 노트 0
- 카본(fix): 자기소개와 당부 인사의 핵심 구조와 최소 음절이 잘 잡혀 있으나, 학습자가 「새로 입학한」보다 더 자연스럽게 쓰는 「이번 학기에 입학한」·「이번 학기에 온」 계열이 빠져 있어 허용 표현에 보태야 혼자 해 본 기록을 놓치지 않습니다. / 시험 말 9 — 오노트 0 · 너그러움 0 · 확신 아님 1 · 노트 없음 2 · 다른 노트 0
- 판정(fix): 끝맺음 polite·formal, 핵심 말 셋(새로 온·유학생·잘 부탁드립니다), minSyllables 9, 능력 ko.speaking.greet는 맞다. 두 검수자의 판정 시험과 시험 말에서 오노트·너그러움은 없다. A의 「작년에 온」과 B의 「작년에 온 교환학생」·「부탁 인사 없음」은 처음 보는 대사라 빠진 말 노트를 주지 않고 확신 없음으로 남는다. 규칙대로이고 확실한 통과로 세지 않으므로 괜찮다. 「잘 부탁드립니다, 여러분」이 확신 아님으로 나온 것은 부르는 말 「여러분」을 건너뛰지 않는 판정 규칙의 한계다. 명세 탓이 아니다. 걸리는 점은 alts_ok다. 처음 보는 대사는 아주 흔한 맞는 말이 alts에 없으면 확신 없음으로 빠져 혼자 해 봄을 덜 세고, 기준은 이런 빠짐을 fixes에 적으라고 한다. 영어 뜻 「new … this semester」를 보고 학습자가 아주 흔히 할 「이번 학기에 입학한 유학생입니다」(B 시험 말)와 「이번 학기에 온/왔어요」(「새로」 없음)가 모두 확신 없음으로 빠진다. 그래서 B의 지적을 받아들인다. 「입학한」만 넣으면 「작년에 입학한」 같은 틀린 사실까지 받으므로, 「이번 학기에」와 묶어 넣는다. 다만 자모 닮음은 「이번↔지난」 차이가 한 덩어리 안에서 0.8을 넘을 수 있다(「이번 학기에 입학한」↔「지난 학기에 입학한」 약 0.86). 그래서 더한 뒤 「지난 학기에 …」 시험 말이 확실한 통과로 세어지지 않는지 확인해야 한다.
- 고칠 점:
  - keys[0].alts에 「이번 학기에 입학한」 · 「이번 학기에 입학했」 더함
  - keys[0].alts에 「이번 학기에 온」 · 「이번 학기에 왔」 더함
  - 위 alts를 더한 뒤 판정 시험에 「지난 학기에 입학한 유학생이에요. 잘 부탁드립니다.」 · 「지난 학기에 온 유학생이에요. 잘 부탁드립니다.」를 넣어 확실한 통과가 아닌지 확인한다. 확실한 통과로 나오면 그 alts를 빼고 variants에 「이번 학기에 입학한 유학생입니다. 잘 부탁드립니다.」 · 「이번 학기에 온 유학생이에요. 잘 부탁드려요.」를 더해 통째 닮음으로 받는다.
  - 선택: keys[1].alts에 「외국인 학생」 더함
  - 선택(판정 규칙 쪽 기록): 문장 끝 부르는 말 「여러분」을 끝맺음 확인에서 건너뛰지 않아 맞는 말이 확신 아님으로 빠진다. 판정 규칙의 한계로 적어 둔다.
  - 선택: keys[0].alts에 「이번 학기에 온」 · 「이번 학기에 왔」 더함(「새로」 없이 흔히 하는 말이 확신 없음으로 빠지지 않게)
  - keys[0].alts에 『이번 학기에 입학한』 더함
  - keys[0].alts에 『이번 학기에 입학했』 더함
  - keys[0].alts에 『이번 학기에 온』 더함
  - keys[0].alts에 『이번 학기에 왔』 더함

## s1e01-t6 · 처음 보는 · pass

- 대사: 길을 잃었어요. 새솔대 정문이 어디에 있는지 아세요?
- Claude(pass): 처음 보는 어른에게 정문 위치를 묻는 처음 보는 대사로, 명세가 잘 맞는다. 받는 끝맺음(polite · formal), 핵심 말(정문 + 위치 묻기 표현), 넉넉하고 정확한 alts, minSyllables 6 모두 알맞다. 블라인드 시험 말에서 맞는 말 다섯은 확실한 통과다. 반말 둘은 끝맺음 노트, 한 낱말 대답은 길이 노트가 나고, 장소가 틀린 말은 확신 없음으로 빠져 오노트 · 너그러움이 없다. 「어디죠 · 어떻게 갑니까 · 어떻게 해야」를 alts에 더하는 것은 선택 다듬기다. / 시험 말 9 — 오노트 0 · 너그러움 0 · 확신 아님 0 · 노트 없음 2 · 다른 노트 0
- 카본(fix): 받아 적기 오인식이 쉬운 『새솔대』와 사정 설명을 핵심 말에서 빼고 『정문』과 위치 질문만 잡은 설계가 훌륭합니다. 다만 기본형 『어디인지』와 u013에는 들어 있는 『위치』·『어디에 있나요』·『어디 있나요』 등이 빠져 있어 함께 채워 주면 일관되고 촘촘해집니다. / 시험 말 9 — 오노트 0 · 너그러움 0 · 확신 아님 0 · 노트 없음 2 · 다른 노트 0
- 판정(pass): 처음 보는 어른에게 해요체·합쇼체만 받는 것은 맞다. 핵심 말은 「정문」과 위치를 묻는 말 계열이고, 사정 설명과 받아 적기가 틀리기 쉬운 「새솔대」를 빼 맞는 말을 막지 않는다. 「후문」이나 질문이 빠진 말은 확신 없음으로 남아 확실한 통과가 되지 않는다. minSyllables 6은 「정문요?」를 거르고 「정문 어디예요?」는 막지 않는다. 두 검수자의 시험 말 18개에서 오노트와 너그러움은 없다. 노트 줄 말 넷이 확신 없음으로 통과한 것은 free 판정의 설계대로다. B가 fix 근거로 든 alts 가운데 셋은 이미 덮인다. 「어디인지」는 B 자신의 시험 말 「…어디인지 알려 주실 수 있어요?」가 확실한 통과로 나와 자모 닮음(「어딘지」)으로 덮인다. 「어디에 있나요 · 어디 있나요」는 기존 「어디에 있어요 · 어디 있어요」와 한 음절만 달라 0.8을 넘을 가능성이 크다. 「어디로 가나요」도 「어디로 가야 · 가면」과 겹친다. 그래서 alts_ok를 막을 정도의 흔한 말 누락은 아니다. 「위치」 · 「어디죠」 · 「어떻게 해야」처럼 확신 없음으로 빠질 수 있는 맞는 말은 혼자 해 봄을 덜 셀 뿐 판정을 막지 않는다. 이것들은 선택 다듬기로 둔다.
- 고칠 점:
  - 선택: keys[1].alts에 「위치」 더함(「정문 위치 좀 알려 주시겠어요?」를 확실한 통과로 셈)
  - 선택: keys[1].alts에 「어디죠」 더함
  - 선택: keys[1].alts에 「어떻게 갑니까」 더함
  - 선택: keys[1].alts에 「어떻게 해야」 더함(「정문으로 가려면 어떻게 해야 돼요?」)
  - 선택: 같은 문형 줄(u013)과 alts 목록을 맞춰 「어디에 있나요 · 어디 있나요」를 명시적으로 더함(닮음으로 이미 덮일 가능성이 크지만 일관성용)
  - 선택: keys[1].alts에 「어디죠」 더함(「정문은 어디죠?」를 확실한 통과로 셈)
  - 선택: keys[1].alts에 「어떻게 갑니까」 더함(합쇼체 길 묻기를 확실한 통과로 셈)
  - 선택: keys[1].alts에 「어떻게 해야」 더함(「정문으로 가려면 어떻게 해야 돼요?」를 확실한 통과로 셈)
  - keys[1].alts에 『어디인지』 더함
  - keys[1].alts에 『위치』 더함
  - keys[1].alts에 『어디에 있나요』 더함
  - keys[1].alts에 『어디 있나요』 더함
  - keys[1].alts에 『어디로 가나요』 더함

## s1e01-t7 · 처음 보는 · pass

- 대사: 선생님 덕분에 살았어요. 정말 감사합니다.
- Claude(pass): 조교에게 고마움을 전하는 처음 보는 대사다. 높임(polite · formal), 두 축 핵심 말(덕분 · 감사), 존댓말 alts, minSyllables 6이 모두 목적에 맞는다. 판정 시험과 블라인드 시험 말에서 오노트 · 너그러움이 없다. 「아니었으면 · 없었으면」 조각은 뜻이 뒤집힌 문맥도 받지만, 현실적인 위험이 낮아 막지 않는다. pass. / 시험 말 9 — 오노트 0 · 너그러움 0 · 확신 아님 0 · 노트 없음 1 · 다른 노트 0
- 카본(pass): 두 장면 대사에서 익힌 감사와 치하 표현을 자연스럽게 묶어 평가하며, 허용 표현 폭과 최소 음절, 반말 감지가 모두 촘촘해 그대로 학습 근거로 쓰기에 충분합니다. 구어 감탄인 『진짜 살았』과 『생명의 은인』만 선택 사항으로 보탤 만합니다. / 시험 말 9 — 오노트 0 · 너그러움 0 · 확신 아님 0 · 노트 없음 2 · 다른 노트 0
- 고칠 점:
  - 선택: keys[0].alts에 『진짜 살았』 더함
  - 선택: keys[0].alts에 『생명의 은인』 더함

## s1e01-t8 · 처음 보는 · fix

- 대사: 교수님, 과제를 어디에 내야 하는지 여쭤봐도 될까요?
- Claude(pass): 교수에게 과제 제출 장소를 공손하게 묻는 처음 보는 대사다. 받는 끝맺음(polite·formal)과 핵심 말(과제 / 어디에 내야)이 꼭 필요한 정보만 잡고, alts는 모두 같은 뜻이며, minSyllables 7은 한두 낱말 대답을 거르면서 짧은 맞는 말을 받는다. 판정 시험과 블라인드 시험 말에서 오노트·너그러움이 없어 pass로 두고, 「레포트」 · 「어디에 하면」 더하기는 선택으로 적는다. / 시험 말 9 — 오노트 0 · 너그러움 0 · 확신 아님 0 · 노트 없음 2 · 다른 노트 0
- 카본(fix): 모범 대사·높임·최소 음절은 알맞으나, keys[1]이 「어디에 + 제출 동사」 두 어절 구로 묶여 있어 기한을 묻는 틀린 말(「언제 제출하는지」 등)이 자모 닮음 0.8 이상으로 확실한 통과가 되고, 어순이 바뀌거나 「제출하는 곳이 어디예요?」처럼 말한 흔한 맞는 말은 잡지 못하므로 keys를 장소 의문사와 제출 동사로 나누어 고친다. / 시험 말 8 — 오노트 0 · 너그러움 1 · 확신 아님 2 · 노트 없음 0 · 다른 노트 0 / 너그러움 「교수님, 과제를 언제 제출하는지 여쭤봐도 될까요?」 → 통과 · 확실
- 판정(fix): B is right, and the problem it found matters. 「교수님, 과제를 언제 제출하는지 여쭤봐도 될까요?」 asks for the deadline, not the place, which is wrong information. The tool still scored it a sure pass. keys[1] binds the place question and the long submission verb into one phrase (「어디에 제출하는지」 · 「어디에 제출하나요」 · 「어디에 낼까요」). Because the shared part 「제출하는지/제출하나요」 is long, the 0.8 jamo-similarity threshold is met even when the place question is swapped for 「언제」. For an unseen line, a wrong answer counted as a sure pass (false credit) cannot be allowed. That rules out A's pass. A's own missing-type probes (「언제까지 내야」 · 「연구실이 어디에」) came out unsure only because the short 「내야」 phrasing happened to drop below the threshold; they do not cover B's case. The 「알아?」 probe getting no note is a limit of the ending rule, not a false credit, so it does not block. The other criteria are fine: listener_fit (polite and formal only), length_fit (7 syllables), skill_fit (ko.speaking.ask), level_fit, naturalness, unseen_fit and culture_bias. Splitting the key into a place question and a submission verb blocks false credit for answers that ask a different thing (언제) or a different action (쓰다). It also lets common correct answers count as sure passes: reordered ones like 「어디에 과제를 내야…」 and 「제출하는 곳이 어디예요」.
- 막은 시험 말: 카본 「교수님, 과제를 언제 제출하는지 여쭤봐도 될까요?」(노트 줄 말 · missing) → 통과 · 확실
- 고칠 점:
  - keys[1]을 장소 의문 핵심 말로 바꿈: word 「어디에」, alts [「어디」, 「어디로」, 「어디서」, 「어디다」, 「어딘지」, 「어디인지」, 「어디예요」, 「어디인가요」, 「어디입니까」, 「어느 곳」, 「어느 쪽」]
  - keys[2]를 새로 더함(제출 행위 핵심 말): word 「내야」, alts [「제출」, 「내면」, 「내요」, 「내나요」, 「낼까요」, 「냅니까」, 「내는지」, 「낼지」, 「내는」, 「드리면」, 「드려야」, 「드릴까요」, 「두면」, 「놓으면」]
  - 바꾼 뒤 판정 시험에 「교수님, 과제를 언제 제출하는지 여쭤봐도 될까요?」 · 「교수님, 과제는 언제 제출하나요?」가 확실한 통과가 아님(확신 없음)을, 「교수님, 어디에 과제를 내야 하는지 알 수 있을까요?」 · 「교수님, 과제 제출하는 곳이 어디예요?」가 확실한 통과임을 넣어 확인
  - 선택: keys[0].alts에 「레포트」 · 「리포트」 더함
  - 선택: keys[0].alts에 「레포트」 · 「리포트」 더함 — 과제를 이렇게 부르는 흔한 말이 확신 없음으로 빠지지 않게
  - 선택: keys[1].alts에 「어디에 하면」 · 「어디서 하면」 더함 — 「과제 제출은 어디에 하면 돼요?」 같은 흔한 꼴을 확실히 받게(자모 닮음으로 잡힐 수도 있으나 경계)
  - keys[1]을 장소 의문 핵심 말로 바꿈: word 『어디에』, alts [『어디』, 『어디로』, 『어디서』, 『어디다』, 『어딘지』, 『어디인지』, 『어디예요』, 『어디인가요』, 『어디입니까』, 『어느 곳』, 『어느 쪽』]
  - keys[2]를 새로 더함(제출 행위 핵심 말): word 『내야』, alts [『제출』, 『제출해요』, 『제출하나요』, 『제출할까요』, 『내면』, 『내요』, 『내나요』, 『낼까요』, 『냅니까』, 『내는지』, 『낼지』, 『내는』, 『드리면』, 『드려야』, 『드릴까요』, 『두면』, 『놓으면』]

## s1e01-t9 · 처음 보는 · pass

- 대사: 선배님, 혹시 편의점이 어디에 있는지 아세요?
- Claude(pass): 처음 보는 대사 s1e01-t9의 명세는 쓸 만하다. 선배에게 polite·formal만 받고, 핵심 말은 「편의점」과 위치 물음 두 정보로 잡혀 있다. 찾는 곳이 틀린 말은 확실한 통과가 되지 않는다. 판정 시험과 블라인드 시험 말에서 오노트와 너그러움이 없어 pass로 둔다. 짧은 해요체 「어디요」와 부르는 말 없는 「근처에 편의점 있어요?」를 더하는 것은 선택 다듬기다. / 시험 말 9 — 오노트 0 · 너그러움 0 · 확신 아님 1 · 노트 없음 1 · 다른 노트 0
- 카본(pass): 듣는 사람에 맞는 높임, 핵심 말과 폭넓은 위치·길 허용 표현, 최소 음절 6 설정이 모두 알맞고, 시험 말에서도 오노트와 너그러움이 없어 그대로 학습 근거로 쓸 수 있다. / 시험 말 9 — 오노트 0 · 너그러움 0 · 확신 아님 0 · 노트 없음 2 · 다른 노트 0
- 고칠 점:
  - 선택: keys[1].alts에 「어디요」 더함 — 「편의점 어디요?」 같은 짧은 해요체 물음이 확신 없음으로 빠지지 않게 한다.
  - 선택: variants에 「혹시 근처에 편의점 있어요?」 더함 — 부르는 말 없이 「근처에 편의점 있어요?」로 묻는 흔한 말도 확실한 통과로 세게 한다.
