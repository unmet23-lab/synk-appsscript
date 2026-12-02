# @synk/genie — SYNK 지니 엔진

사용자가 몽글 지니와 나눈 선택과 대화를 사건 원장에 쌓고, 그 원장을 결정적으로 접어 6층 프로필을 만든 뒤 `GENIE.md`와 Claude·ChatGPT·Gemini에 바로 붙여 넣을 지침으로 컴파일한다. 정본 설계는 [docs/지니/설계_v1.md](../../docs/지니/설계_v1.md)(v1.1, Fable 5.2 검수 반영)이고, 캐릭터 말투는 [가이드 정본](../../docs/캐릭터/가이드_정본.md)을 따른다.

외부 의존이 없는 순수 ES Module이라 Node 20 이상과 브라우저에서 그대로 불러 쓴다.

## 구조

| 파일 | 맡는 일 |
|---|---|
| `src/schema.mjs` | 6층(중요도 순), 5축, 3분야, 4모드, 3캐릭터, 사건 공통 필드와 종류별 본문 검증, 나이·성별·국적 칸 거부, 기각 태그 사전(긍정 행동 규칙과 짧은 꼴), 3막 단일 축 딜레마 3개, 캐릭터 말투 유출 감시 낱말 |
| `src/events.mjs` | 원장·예측·접기가 함께 쓰는 규칙: seq 정렬, `roundId`별 첫 선택 묶기, 빗나감 확인 답 판정, 묘비 상태, 키별 민감 본문 파기 |
| `src/ledger.mjs` | `appendEvent`, `recordMissFollowup`, `retractMemory`, `reviveMemory`, `editMemory`, `resolveTension`, `exportLedger`, `restoreLedger` |
| `src/predict.mjs` | 가산 보정 축 가중치, 봉인 예측(동점 문턱 0.05), 라이브·데모 분리 적중 집계와 정직한 표기, 3라운드 트레이드오프 명세 |
| `src/profile.mjs` | `foldEvents`: 6층 집계, 묘비와 부활 대기, 모순 감지와 해소, 블라인드 증명 집계 |
| `src/modes.mjs` | 4모드 판정(위로 모드의 공감에 머무는 분기 포함), 세 캐릭터 단계별 대사, 표정 파일 이름 |
| `src/compiler.mjs` | `compileAll`: `GENIE.md`, Claude, ChatGPT(두 칸 각 1,400자 예산 배분), Gemini |
| `src/text.mjs` | 발췌, 이스케이프, 글자 수, 해시 같은 순수 도구 |

## 쓰는 법

```js
import { appendEvent, createLedger, foldEvents, compileAll, computeAxisWeights, predictChoice } from '@synk/genie';

let ledger = createLedger();
const add = (type, payload) => {
  // id와 timestamp는 앱이 넣는다(엔진은 시계와 난수를 쓰지 않는다).
  ({ ledger } = appendEvent(ledger, { id: crypto.randomUUID(), timestamp: new Date().toISOString(), origin: 'live', type, payload }));
};

add('session.started', { character: 'mongle', domain: 'work' });
add('context.stated', { topic: '보도자료 쓰기', frustration: '첫 문단이 막막해요', skillLevel: 'beginner', inputMethod: 'text', capturedDate: '2026-12-02' });

// 3라운드 제시 시점에 예측을 봉인해 사건에 고정한다.
const prediction = predictChoice(computeAxisWeights(ledger.events), optionA, optionB);
add('ab.presented', { roundId, roundIndex: 3, axis: 'tradeoff', optionA, optionB, displayOrder: ['B', 'A'], prediction });

const profile = foldEvents(ledger.events);
const { genieMd, claude, chatgpt, gemini } = compileAll(profile, { includeCurrentTask: false });
```

## 지키는 약속

- **결정성.** `foldEvents`와 `compileAll`은 `Date.now()`, `new Date()`, `Math.random()`을 쓰지 않는다. `updatedAt`은 마지막 사건의 `timestamp`, 사건이 없으면 `null`이다. 같은 사건 배열이면 바이트까지 같은 결과가 나온다.
- **한 라운드 한 선택.** 같은 `roundId`의 두 번째 선택은 무시한다. 예외는 예측이 빗나간 라운드에서 같은 쪽을 다시 보내며 `missFollowupNote`만 덧붙인 확인 답 하나이고, 이때 그 라운드는 `corrected`로 올라 더 큰 폭(1.0)으로 반영된다. 답이 없으면 `observed`(0.5)로 남는다.
- **가산 보정.** `w = clamp(w + step × (chosen − rejected), −2, 2)`만 쓴다.
- **철회.** `retractMemory`는 원장 안의 이전 민감 본문을 비우고(`redacted: true`) `(층, 키)` 묘비를 남긴다. 일회성 과제 키는 주제의 해시라 묘비에도 글이 남지 않는다. 묘비 뒤 같은 키의 새 근거는 `pendingRevivals`에 오르고 `memory.revived` 뒤에만 반영된다. 병합 복원 때 옛 백업이 지운 본문을 되살리지 못하게 파기본을 우선하고 파기를 다시 적용한다.
- **모순.** 같은 차원(길이, 말투, 선택지 꼴, 피드백 순서, 속도와 완성도)에서 방향이 엇갈리면 `tensions`에 올리고, 해소 전까지는 출처가 강한 쪽(정정 > 선언 > 관찰, 같으면 최근)을 잠정 반영한다. `tension.resolved`가 오면 그 차원은 다시 뜨지 않는다.
- **내보내기.** 빈 층은 섹션째 빠지고, 사례에는 형식과 톤 참고용 가드레일이 붙으며, 일회성 과제는 토글을 켰을 때만 날짜와 조건을 달고 들어간다. ChatGPT 두 칸은 항목의 짧은 꼴을 중요도 순으로 통째로 넣거나 빼서 각각 1,400자를 넘지 않는다. Claude 출력의 사용자 글은 `<`, `>`, `&`를 이스케이프한다. 검증 메타는 `GENIE.md` 맨 아래 주석에만 있다.
- **캐릭터 말투 차단.** 캐릭터 이름, 입버릇, 대사 문장이 들어간 항목은 내보낸 지침에서 통째로 빠진다.

## 시험

저장소 뿌리에서 실행한다.

```sh
node --test packages/genie/test/*.test.mjs
```
