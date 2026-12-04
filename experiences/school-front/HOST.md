# 새솔대학교 학교 화면 — 앱과 주고받는 약속 (2026-12-04)

WORLD 앱의 전체 화면 틀(같은 출처 iframe)에서 도는 학교 화면이다. 화면은 승인 시안 2판을 옮겼고, 설계는 [학교 프론트](../../docs/WORLD_학교프론트_설계_20261108.md), [학교 사람 말 걸기](../../docs/WORLD_학교사람_말걸기_설계_20261109.md), [TOPIK 4급 반영](../../docs/WORLD_TOPIK4급_기출반영_설계_20261120.md)이다. 앱 쪽 다리는 [`world-school-entry.mjs`](../synk-world-app/world-school-entry.mjs)다(12-04 연결 — 서울행을 끝낸 학생과 `?school=1`의 홈, Atlas 신판 주인도 같다). 틀은 학습 기록을 직접 읽거나 쓰지 않고 아래 약속으로만 앱과 말한다.

## 1. 찾기와 시작

- 틀은 `window.parent.SYNKSchoolHost`를 쓴다. 없으면 `window.parent.SYNKFrontHost`(맞춤 앞면 다리)를 `adaptFrontHost`로 바꿔 쓴다. 틀 안인데 둘 다 없으면 1.5초 기다린 뒤 「앱에서 다시 열어 주세요」를 보인다.
- 혼자 열리면 `dev-host.mjs`로 돈다. 다른 출처의 틀에서 시험할 때는 `?dev=1`을 붙인다.
- 화면을 그린 뒤 `host.ready(api)`를 한 번 부른다.
- 모든 파일은 이 폴더에 있다. 예외 하나: 듣기 소리는 `host.audioBase`(기본 `../topik-items/audio/`)에서 `<문항 id>.mp3`를 튼다. 공개본에 그 22개가 없으면 대화 글이 대신 보인다.
- CSP: 인라인 스타일과 인라인 스크립트가 없다. 학생 사진은 `https:` · `blob:` · `data:`를 받는다.

## 2. 틀이 내놓는 api

| 이름 | 하는 일 |
|---|---|
| `show()` | `host.state()`를 다시 읽고 화면을 그린다. 주인이 바뀌었으면 열린 화면과 예약된 이동을 거두고 오늘의 하루로 간다. 배경음도 `settings.sound`에 맞춘다 |
| `returned()` | 활동을 마치고 돌아왔다. 기록을 다시 읽는다. 풀던 문제와 적던 날짜는 그대로 두고, 기록을 보여 주는 종이(내 위치 · 다시 보기 · 이번 주 · 목표 · 학생증 · 설정 · 알림)는 새로 그린다 |
| `setLang(lang)` · `setSound(on)` | 화면 언어 · 소리 |

## 3. `host.state()`가 돌려주는 값

없는 값은 비워 둔다. 화면은 지어내지 않는다.

```js
{
  owner: '<계정 열쇠>' | 'guest',          // 말한 기록 synk.world.said.v1:<owner>의 주인
  lang: 'ko'|'en'|'mn', level: 'word'|'easy'|'normal', native: false, dream: 'idol'|'actor',
  student: { name, nameUi, call: '누나'|'언니'|'선배', face },
  arrival: { stage, scenes: ['s1e01.…' 또는 {id}], dream },   // 2화부터의 장면 id는 s1eNN.*
  plan,                                   // createWorldLearningPlan 결과 그대로. 더할 수 있는 것: labels{skillId: 이름 또는 {ko,en,mn}}, reasonUi{en,mn}(이유가 이미 화면 언어 글이면 그 언어 한 칸), selected.topik4(TOPIK II 4급 목표인가 — false면 도서관 4급 물건에 「오늘」을 찍지 않는다), selected.title·titleUi{en,mn}
  facts: {                                // 말 걸기의 근거. 엔진 값을 읽기만 한다
    owner, readState: 'ready'|'unreadable'|'conflict', tzOffset,   // unreadable·conflict면 사람이 말하지 않는다
    days: { today:{count, items, closed}, previous:{date, items:[{title, expressionId, kind, guidedAt}]}, history:[…] },   // homeTutorDays
    studyTimes: [ms], dueCount: 3,        // 생활 복습 수(못 읽으면 넣지 않는다)
    followups: [{ id, label, window:'d1'|'d7'|'d30', status:'due'|'observed', outcome, targetAt, observedAt, available, route }],      // Temper. observedAt = 실제로 푼 때(꼭 넣는다). 없으면 targetAt이 지났고 오늘 공부한 기록이 있을 때 오늘 푼 것으로 본다
    examDate: 'YYYY-MM-DD', dDay: false, unchosenDays: 0
  },
  position: [{ name, nameUi, status: 'recent-independent'|'claimed'|'practice'|'review' }],   // 내 위치와 같은 값. claimed = 학생이 「이미 알아요」라고 직접 표시한 말(혼자 해낸 기록이 아니다)
  progress: { lessons, cafeVisits, orders, reading, listening, writing, blank, boardDecode, topik4 },   // 불 켜기에만 쓴다
  seenPlaces: ['office'], visited: ['cafe-2'], classroom: false,
  settings: { peopleEnabled, mutedMoments: ['W2'], sound },
  day: { term, week:[{day, date, today}], line:{before, mark, after, en, mn}, mom }, week: [{name, route, panel, today}], due: [{ko, en, mn}],
  goal: { goal, examDate }, reminder: { hour: 'auto'|18|20|0 … },   // hour: 앱 알림의 실제 상태. 'auto' = 알아서(보통 저녁 7시), 0 = 이 기기에서 울리지 않음
  topik4: { answers: [...], announced: 'YYYY-MM-DD' }, reduced: false
}
```

`day.mom`은 서울행 1화를 마쳤고(`s1e01.wrap`) 엄마 쪽지에 아직 답하지 않았거나 「나중에」를 고른 학생에게만 참이다. 이미 답한(`fix` · `ok`) 학생과 1화를 마치지 않은 학생은 거짓이고, 그때 오늘의 하루는 「엄마 쪽지가 왔어요」 단추를 그리지 않는다. 이번 주 계획 줄(`week[].route`)의 `{kind:'week', from:'week'}`는 이번 주 종이 안의 읽기 · 듣기 줄(4급 목표가 아니고 계획에 그 영역 활동이 없을 때)이다.

## 4. 틀이 부르는 host

모두 값 또는 Promise를 돌려준다. `{ unavailable:true }`(여는 곳 없음), `{ phoneOnly:true }`(PC 창), `{ error:true }`를 알아듣는다. 함수가 없으면 `unavailable`로 본다. 그때 화면은 학교 안의 종이(다시 보기, 이번 주 계획 …)나 안내판을 연다.

| 이름 | 언제 |
|---|---|
| `open(route)` | 물건을 열 때. `route.kind`: `plan`(token · selected) · `lesson`(mode `learn`/`packs`) · `cafe` · `game`(gameId) · `speaking` · `drama`(gameId) · `road` · `hangul`(gameId) · `writing` · `review` · `week` · `reminder` · `position` · `diagnostic` · `goal` · `id` · `settings` · `town`(place가 올 수도 있다) · `classroom`(part). **`room` · `item`은 자리의 물건을 열 때(`openItem`)만 온다.** `plan` · `hangul` · `diagnostic` · 설정의 `settings`, 이번 주 계획(`state.week[].route` 그대로)에는 없다. `road`는 오늘의 하루에서 열면 `part: 'road'`(내 길) 또는 `'mom'`(엄마 쪽지)이 오고, 자리의 물건에서 열면 `part` 없이 `room` · `item`이 온다(1화 영상은 `episode: 1`도). `topik4` · `keep4` · `mock` 물건은 학교 안에서 바로 열려 host를 부르지 않는다. 이번 주 계획의 `mock` 줄만 먼저 `open({kind:'mock'})`(앱의 자기 급수 모의고사)을 부르고 `unavailable`이면 학교 안 모의고사를 연다. `reminder`는 앱의 알림 설정 시트를 열고, 없으면 `unavailable`(학교 안 알림 종이). `road`의 `part:'mom'`은 `day.mom`과 같은 조건일 때만 서울행 내 길을 `part:'mom'`으로 열고(서울행이 「나중에」로 미룬 쪽지도 바로 다시 띄운다), 아니면 `unavailable`(학교 안 쪽지 안내). `plan`의 token이 지금 계획에 없으면 다른 일을 대신 열지 않고 `returned()`로 다시 읽힌 뒤 `{ unavailable:true, stale:true }`를 돌려준다 — 화면은 `stale`이면 옛 추천의 자리 물건이나 종이를 열지 않고 새로 읽은 오늘의 하루에 머문다. 「오늘」 표시 물건은 먼저 `open({kind:'plan'})`을 부르고 `stale` 아닌 `unavailable`일 때만 그 물건의 길(학교 종이 · 물건 route)로 간다. 공개본의 「준비 중 · 2027년 2월」 기간에는 앱이 옛 레슨 · 게임(1화 제외) · 카페 · 복습 · 쓰기 · 말하기 · 타운 · 진단을 안내 창으로 막고 `{ ok:true }`를, `position` · `week`(게시판 물건 포함) · 오늘 추천이 내 위치인 `plan`에는 늘, `mock`과 계획의 문형 연습 · 모의고사에는 TOPIK II 4급 목표일 때만 `unavailable`(학교 안 종이)을 돌려준다. 이번 주 종이의 `{kind:'week', from:'week'}` 줄은 같은 종이로 돌려보내지 않고 안내 창을 띄운 뒤 `{ ok:true }`다. 대답이 오기 전에 자리를 떠나면 화면은 그 대답을 버린다 |
| `recordTopik4(row)` | 4급 문형 문항에 답했을 때 `{itemId, choice, at, aided, day}`. `aided`면 그날 그 문형의 해설(틀린 뒤, 시험처럼 풀기에서는 틀렸거나 안 고른 문제의 풀이를 펼친 뒤)이나 꿈 장면을 본 답이라 실력 근거로 쓰지 않는다. `{error:true}`나 `false`를 돌려주면 화면도 기록에 더하지 않는다 |
| `saveAnnounced(date)` | 4급 지키기의 성적 발표일(지우면 null) |
| `setLang` · `setLevel` · `setDream` · `setPeopleEnabled` · `setMuted(rows)` · `setSound` | 국제처 설정 · 「이런 말 그만」 |
| `markSeen(roomId)` · `markVisited(itemKey)` | 처음 들어간 자리 · 소인이 찍힌 우표. 학습 근거가 아니다 |
| `saveGoal({goal, examDate})` · `saveReminder({hour})` · `reviewDone(ko)` · `answerExam(0~2)` | 종이 화면의 답. `answerExam`은 평가에 쓰지 않는다. `saveGoal`은 바뀐 칸만 보낸다(목표만 누르면 `{goal}`, 날짜만 바꾸면 `{examDate}` — 지우기는 `null`). 시험 정보가 있는 동의 계정의 시험 밖 목표는 앱이 학습 목표 창을 학교 위에 열고 `{ ok:true, opened:true }`를 돌려준다 — 화면은 저장 알림도 고른 표시도 바꾸지 않고, 창이 닫힌 뒤 `returned()`가 다시 그린다. 화면은 답이 성공일 때만 고른 표시와 날짜를 바꾼다. `saveReminder`의 `hour`는 `'auto'` · `9` · `12` · `15` · `18` · `20` · `0`(앱 알림 정책 밖 시각은 거절)이고, 앱은 권한을 청하거나 받기를 끈 실제 결과를 돌려준다(권한을 못 받으면 실패). `reviewDone`이 실패하면 다음 장으로 넘기지 않고 다시 볼 말 수도 줄이지 않는다. WORLD 앱은 학교 안 종이에서 복습을 적지 않으므로 `reviewDone`에 `{ unavailable:true }`를 돌려준다(진짜 복습은 `open({kind:'review'})`이 여는 생활 복습이 적는다) |

## 5. 지킬 것

- 오늘 권하는 일은 `plan.selected` 하나다. 틀은 고르지 않는다.
- 사람 말은 `school-people-lines.mjs`의 표에서만 나온다. 고르는 규칙은 `atlas/vellum-life.js`와 같고 시험이 420가지를 대조한다. 실제 엔진을 쓰려면 `selectSchoolSpeech({engine:{VellumLife, TrailLife}})`로 넘긴다.
- 말한 기록은 이 기기의 `synk.world.said.v1:<owner>`에만 남는다(200줄 · 90일). 앱은 내 기록 지우기와 손님 사본 지우기에 이 열쇠를 넣는다.
- 자물쇠가 없다. 안 만난 놀이도 `open`으로 온다. 앱이 놀이 잠금(`openGame`)을 따로 두면 학교와 맞춤이 어긋난다.

## 6. 혼자 열 때의 주소 값

`view=home|campus|room|people|library|topik4|keep4|mock|settings|position|goal|id|week|review|reminder` · `room` · `i`(물건 차례) · `p`(사람) · `f`(문형 id) · `dream` · `lang` · `level` · `met=day2|all|none` · `people=on|off` · `class=1` · `pc=1` · `day=memory|back|solo|recheck|closed|exam|dday|new` · `still=1` · `reset=1`
