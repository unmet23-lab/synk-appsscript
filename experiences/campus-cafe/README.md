# 캠퍼스 카페

SYNK WORLD의 「싱크타운 다시 짜기」 첫 번째 놀 수 있는 조각이다. 유학생 카페 당번이 되어 일주일 동안 문을 열고, 홀을 지켜보다가 단골이 카운터에 오면 직접 맞이해 높임말로 대화한다. 마감에는 후기를 읽고 짧은 글을 써서 붙이고, 모인 돈으로 가게를 꾸민다. 설계와 근거는 [설계.md](설계.md)에 있다.

## 열어 보기

```
node experiences/campus-cafe/qa/cafe-serve.mjs --port 5321
```

브라우저에서 `http://127.0.0.1:5321/campus-cafe/`를 연다. 서버는 `experiences/`를 뿌리로 두어 `../brand-opening`의 글꼴을 함께 내준다. 따로 빌드할 것은 없다.

주소 뒤에 붙일 수 있는 것:

| 붙임 | 하는 일 |
|---|---|
| `?new` | 확인 도구 판(`?qa`)과 함께일 때만 그 판의 저장을 지우고 1일째부터. 손님 저장은 「처음부터 다시 하기」로만 새로 시작한다 |
| `?seed=<글>` | 같은 씨앗이면 같은 손님 줄과 같은 결과 |
| `?lang=en`, `?lang=mn`, `?lang=ko` | 화면 언어(영어, 몽골어, 한국어) |
| `?fast` | 화면 확인용으로 홀 박자와 자막을 짧게 |
| `?qa` | 확인 도구가 쓰는 `window.__cafe`(상태, 화면 값, 행동 보내기)를 열고, 손님 저장과 다른 열쇠(끝에 `.qa`)에 저장한다 |

## 바깥 앱과의 약속

드라마 앱 같은 같은 출처의 부모 창이 `window.SYNKCafeHost`를 두면 그것을 쓴다. 틀 안인데 아직 없으면 1.5초까지 기다린 뒤 이 기기의 `localStorage`로 혼자 돈다. 자세한 모양은 [ui/cafe-host.mjs](ui/cafe-host.mjs) 머리말에 있다.

- `owner`: 저장 열쇠 `synk.campusCafe.v1:u:<owner를 퍼센트 인코딩한 글>`의 주인(없으면 `synk.campusCafe.v1:local`)
- `storage`: `getItem`, `setItem`, `removeItem`(값이나 Promise)
- `lang`: 처음 열 화면 언어(`en`, `mn`, `ko`)
- `pickLang(lang)`: 손님이 카페 안에서 화면 언어를 고르면 알린다. 이것이 있으면 그 고름은 바깥 앱이 맡고, 카페는 이 기기의 화면 설정에 쓰지 않는다
- `dramaContext()`: `{ storyDay, cWindowUnmet }` 중 하나가 참인 날에는 「드라마에서 온 말」을 하루 비운다
- `onLearningEvent(event)`: 도움, 답, 넘어감, 말하기, 쓰기 기록을 한 줄씩 받는다
- `ready(api)`: `api.abandonArrival()`, `api.setLang(lang)`, `api.state()`. `setLang`은 바깥 앱이 언어를 바꿀 때 부르고, 카페는 그것을 `pickLang`으로 되돌려 알리지 않는다

SYNK WORLD 앱은 싱크타운 시트의 「캠퍼스 카페 문 열기」로 이 판을 연다. 입장 조건은 싱크타운과 같고, 이 약속은 [world-campus-cafe.mjs](../synk-world-app/world-campus-cafe.mjs)가 채운다. 앱은 `storage`를 주지 않는다. 카페가 `localStorage`에 직접 저장해야 저장이 막힌 기기를 손님에게 알리고, 다른 탭에서 저장한 것도 따라온다.

### 화면 언어는 무엇을 따르나

앱 안에서 열면 처음에는 앱 언어를 따르고, 카페 안의 언어 고르기는 그대로 둔다. 가장 나중에 손님이 직접 고른 쪽이 이긴다는 한 줄로 정했다.

1. 카페를 처음 열면 앱 언어(영어, 몽골어, 한국어)로 연다. 몽골어 앱이면 화면 글과 「뜻」이 모두 몽골어다.
2. 카페 안에서 다른 말을 고르면 그 고름을 계정마다 이 기기에 남긴다. 닫았다 다시 열어도 그 말로 연다. 앱 언어와 같은 말을 고르면 따로 남기지 않는다.
3. 앱 언어를 바꾸면 카페 안의 고름은 지워지고 카페는 다시 앱 언어를 따른다. 카페가 열려 있을 때 바꿔도, 닫혀 있는 사이에 바꿔도 같다.

카페 안의 언어 고르기를 숨기지 않은 까닭은, 몽골 학생이 앱은 몽골어로 쓰면서도 카페에서만 영어 뜻이나 한국어 화면으로 연습하고 싶을 때가 있어서다. 기본값은 앱을 따르므로 아무것도 고르지 않은 손님은 앱과 다른 말을 보지 않는다. 앱이 하는 일은 [world-campus-cafe.mjs](../synk-world-app/world-campus-cafe.mjs) 머리말에 있고, 두 시험(`tests/campus-cafe.test.mjs`, `experiences/synk-world-app/qa/world-campus-cafe.test.mjs`)이 이 세 줄을 지킨다.

배울 말은 언제나 한국어다. 「뜻」은 몽골어 화면에서 몽골어로, 영어와 한국어 화면에서 영어로 편다. 몽골어 뜻은 [core/content/cafe-mn.mjs](core/content/cafe-mn.mjs)가 한국어와 영어 쌍마다 붙이고, 한국어나 영어 한 줄을 고치면 그 줄의 몽골어가 빠진 것으로 시험이 잡는다. 몽골어 검문 기록은 [qa/mn-check-20261205/README.md](qa/mn-check-20261205/README.md)에 있다.

## 파일

| 자리 | 맡은 일 |
|---|---|
| `core/cafe-engine.mjs` | 순수 엔진. `reduce(state, action)`은 바뀐 것이 없으면 같은 상태를 돌려준다 |
| `core/cafe-content.mjs`, `core/content/` | 7일 내용. 실행 중에 글을 만들지 않는다. 몽골어 뜻은 `core/content/cafe-mn.mjs` |
| `core/cafe-view.mjs` | 상태를 화면 값으로 바꾼다. 언어와 상관없이 같은 값(한국어, 영어 뜻, 몽골어 뜻)을 낸다 |
| `core/cafe-store.mjs` | 저장 봉투와 바로 앞 저장 하나를 함께 둔다 |
| `core/cafe-validate.mjs` | 내용이 엔진 약속을 지키는지 본다 |
| `ui/` | 화면, 무대 그림(SVG), 소리, 화면 글 |
| `qa/` | 확인용 서버와 자동 진행, 실제 브라우저 시험 |

## 시험

```
node --test tests/campus-cafe.test.mjs
node experiences/campus-cafe/qa/cafe-play.mjs
```

앞의 것은 엔진, 내용, 저장을 보고, 몽골어 뜻이 모든 줄에 붙었는지도 본다. 뒤의 것은 Playwright로 1440px과 390px, 한국어, 영어, 몽골어의 여섯 판을 진짜 마우스로 7일 끝까지 누른다. 맞히는 판, 한 번 틀린 뒤 맞히는 판, 끝까지 틀리는 판이 있고, 수첩 열기, 기억 지우기, 새로 고침 뒤 이어 하기, 언어 바꾸기, 처음부터 다시 하기도 한 번씩 해 본다. 판마다 콘솔 오류, 실패한 요청, 가로 넘침, 화면 밖이나 가려진 단추, 잘린 글, 낱말 중간에서 바뀐 줄, 휴대폰에서 40px보다 작은 단추, 고른 칸에서 벗어난 흰 알약을 세고 하나라도 있으면 실패로 끝난다. `--only 390-ko`처럼 한 판만 돌릴 수 있다. 캡처와 결과는 저장소 뿌리의 `.tmp/campus-cafe-qa/<시각>/`에 남는다.

## 이번 조각에서 하지 않는 것

말하기는 녹음하지 않고 스스로 「말했어요」를 누른다. 서버 저장, 다른 기기 이어 하기, 8일째 이후, 실사 그림과 AI 영상은 다음 조각의 일이다.
