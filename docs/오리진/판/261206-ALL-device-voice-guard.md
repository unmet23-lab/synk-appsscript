# 고객 화면이 녹음해 둔 목소리 대신 기기 음성으로 말하는 자리를 시험이 잡는다

- 상태: 반영됨
- 부서: ALL
- 크기: 작음
- 차례: 9
- 만든날: 2026-12-06
- 결과: 커밋 b3f843eb4
- 검수: 검수 없음(내부 도구)
- 유호님:

## 한 문장

고객 화면을 만드는 세션이 브라우저나 기기의 기본 읽기 음성을 새로 부르면 시험이 그 자리에서 알려, 유호님이 기계처럼 들리는 말소리를 직접 듣고 지적하시는 일이 다시 생기지 않게 한다.

## 근거

- [회고 장부](../../회고/장부.md) 「기획이 장으로 올릴 것」의 12-06 회고 줄: 11-25에 기계처럼 들리는 구간을 지적하셨고 같은 흠이 화면 두 곳에서 나왔다. 목소리 규칙은 그 전부터 있었는데도 되풀이됐으니, 규칙을 더 쓰기보다 코드가 잡아야 하는 흠이다(회고의 까닭 갈래 「코드로 막을 수 있음」).
- 12-06 기획이 `experiences/` 아래 제품 코드(시험 · qa 폴더를 뺌)를 훑어 보니 기기 음성(`speechSynthesis`, `SpeechSynthesisUtterance`)을 부르는 파일이 7개였다. 구운 소리 파일을 쓰면서 그 파일이 없는 말은 기기 음성으로 내는 것이 3개(`experiences/hangul-stage/audio.mjs`, `experiences/korean-racing/narration.js`, `experiences/topik-mock/src/app.mjs`), 녹음 없이 기기 음성으로만 말하는 것이 1개(`experiences/path-vr/interview/study/app.mjs`), 손님이 누를 때 그때그때 생긴 글을 읽어 주는 것이 3개(`experiences/20260909/pulse/ai-dialogue.js`, `experiences/20260909/accessibility/a11y.js`, `experiences/20260909/accessibility/gallery.js`)다.
- 규칙이 코드에 이미 적힌 자리도 있다. `experiences/hangul-stage/audio.mjs` 머리의 09-19 결정은 「글자 소리는 정한 목소리 하나만, 귀로 확인한 파일만 쓴다」이고, `experiences/word-magic/audio.mjs`는 「MP3만, 기기 음성 대체 없음」을 머리에 적고 지킨다. 그런데 이것을 보는 시험이 없어 새 화면마다 손으로 기억해야 한다.

## 참고할 최고 사례

- https://eslint.org/docs/latest/rules/no-restricted-properties (2026-12-06 확인): ESLint는 `window.speechSynthesis`처럼 정한 객체의 속성을 읽거나 부르면 오류로 막고 막는 까닭을 함께 보여 준다. 가져올 것은 「막을 이름을 한 곳에 모으고, 걸리면 까닭 글을 같이 내는」 짜임이다. 가져오지 않을 것은 ESLint 자체다. `experiences/`에는 공통 ESLint 설정이 없어서, 이 일 하나 때문에 새 의존과 설정을 들이지 않는다.
- https://eslint.org/docs/latest/rules/no-restricted-globals (2026-12-06 확인): 같은 일을 `window.`을 붙이지 않은 전역 이름에 하는 규칙이다. 가져올 것은 `speechSynthesis`나 `new SpeechSynthesisUtterance(...)`처럼 맨 이름으로 쓴 것도 잡아야 한다는 점이다. 우리 7개 파일 가운데 `korean-racing/narration.js`와 `topik-mock/src/app.mjs`가 맨 이름이나 `'speechSynthesis' in window` 꼴로 쓴다.

## 만들 것

- `tools/기기음성찾기.js`: `git ls-files`로 `experiences/` 아래 `.js` · `.mjs` · `.cjs` · `.jsx` · `.ts` · `.tsx` · `.html` 파일을 고르고(이름이 `.test.`인 파일, `qa/` · `tests/` · `node_modules/` 아래는 뺀다), 주석을 뺀 코드에서 `speechSynthesis`와 `SpeechSynthesisUtterance`가 나오는 파일과 줄을 낸다. 주석 안의 낱말은 세지 않는다(`experiences/word-magic/audio.mjs` 2번 줄이 그런 예다). `--json`을 주면 기계가 읽는 꼴로 낸다.
- `tools/기기음성허용.json`: 위 7개 파일을 하나씩 적는다. 줄마다 `갈래`는 「녹음 뒤 대체」, 「기기 음성만」, 「손님이 고른 읽어주기」 가운데 하나이고, `까닭`은 한 문장이다. 「기기 음성만」인 `path-vr/interview/study/app.mjs`에는 `고칠차례: true`를 붙인다. 갈래는 이 장의 근거 줄을 그대로 옮기지 말고 파일을 읽어 정한다(예: `topik-mock/src/app.mjs`가 구운 소리 없이 기기 음성으로만 내는 말이 있으면 그 말이 무엇인지 까닭에 적는다).
- `tests/기기음성지킴이.test.js`: 허용 목록 밖의 파일에서 기기 음성을 부르면 깨지고, 그 파일 이름과 줄, 그리고 「녹음해 둔 목소리를 먼저 쓰고, 꼭 기기 음성이 필요하면 `tools/기기음성허용.json`에 갈래와 까닭을 적는다」는 글을 낸다. 허용 목록에 있는데 더는 기기 음성을 부르지 않는 파일도 깨진다(목록이 낡지 않게). 파일 목록을 `git ls-files`로 얻으니, CI가 이 시험의 읽기 지도를 남긴 뒤에는 `tools/관련시험.js`의 고르는 법 ②에 따라 `experiences/` 코드를 바꾼 올리기에서 이 시험이 골라진다.
- 시험 안의 작은 본보기: 가짜 파일 글로 「맨 이름 호출」, 「`window.` 붙인 호출」, 「`globalThis?.` 호출」, 「주석에만 있는 낱말」, 「문자열 `'speechSynthesis' in window`」 다섯 경우를 판정한다.
- [시험 · 화면 확인 현장 노트](../../현장노트/시험_화면확인.md)에 이 시험이 무엇을 막고 걸렸을 때 어떻게 푸는지 세 줄을 적는다. 반영되면 [회고 장부](../../회고/장부.md) 「기획이 장으로 올릴 것」의 「기기 기본 음성 호출 찾기」 줄을 지운다(장부 머리의 약속: 반영되면 지운다).

## 하지 않을 것

이미 있는 화면의 기기 음성을 녹음 목소리로 바꾸기(특히 `path-vr/interview/study/app.mjs`는 고칠 차례로만 표시하고, 바꾸는 일은 소리를 굽는 따로 된 장으로 올린다), 화면을 띄워 실제로 나는 소리를 듣는 검사, ESLint 들이기, 영상 · 콘텐츠 쪽 목소리 검사, `experiences/` 밖(데스크톱 앱, 다른 저장소의 공개 화면)을 훑기, 음성 인식(`SpeechRecognition`)을 막기(WORLD 학교 앞면의 받아쓰기처럼 정해진 쓰임이 있다).

## 완료 조건

- [x] `node tools/기기음성찾기.js`가 지금 master에서 위 근거의 7개 파일을 내고, 주석에만 낱말이 있는 `experiences/word-magic/audio.mjs`는 내지 않는다.
- [x] `tools/기기음성허용.json`의 모든 줄에 세 갈래 가운데 하나와 비지 않은 까닭이 있고, `path-vr/interview/study/app.mjs` 줄에 `고칠차례: true`가 있다.
- [x] 허용 목록에 없는 새 파일(시험 안의 임시 저장소나 가짜 파일 글)에 `new SpeechSynthesisUtterance('안녕')`을 넣으면 `tests/기기음성지킴이.test.js`가 깨지고, 그 출력에 파일 이름과 줄 번호와 푸는 법 글이 있다. 허용 목록에서 한 줄을 지우거나 목록에 없는 파일 이름을 더해도 깨진다.
- [x] 다섯 본보기(맨 이름, `window.`, `globalThis?.`, 주석만, `'speechSynthesis' in window`)의 판정이 각각 잡음 · 잡음 · 잡음 · 안 잡음 · 잡음이다.
- [x] 이 PC에서 `node --test tests/기기음성지킴이.test.js`가 통과한다. master에 합친 뒤 첫 CI 실행 로그에 이 시험이 돌아 통과한 줄이 있고, 그 CI의 지도를 받은 뒤(`node tools/관련시험.js 지도받기`) `node tools/관련시험.js experiences/word-magic/audio.mjs`가 이 시험을 고른다. 고르지 않으면 까닭을 장의 기록에 적고 `tools/관련시험.js`가 고르게 이어 준다.
- [x] 현장 노트에 막는 것과 푸는 법이 있고, 회고 장부의 「기기 기본 음성 호출 찾기」 줄이 지워졌다.

검수 행: 내부 도구

## 재는 값

- 14일 목표: 허용 목록 밖에서 새로 생긴 기기 음성 호출 0개
- 읽는 곳: 같은 기간 `tests/기기음성지킴이.test.js`가 올리기와 CI에서 깨진 횟수와 그때 걸린 파일(`node tools/ci빨간불.js`, 올리기 출력). 걸린 뒤 녹음 목소리로 바꿨는지, 허용 목록에 까닭을 적고 넘겼는지를 함께 본다.
- 회고의 신호: 다음 14일 회고에서 「기계처럼 들린다」는 화면 쪽 지적이 0건인지 본다.

## 기록

- 2026-12-06 05:24 기획 · Opus(이 회차는 Fable 몫을 잴 길과 하위 에이전트를 띄울 길이 없음): 기획됨 — 새로 만듦
- 2026-12-06 08:10 Gemini 네온, gemini/device-voice-guard-20261206: 보류 — 글: 판 밖에서 만든다: 고객 화면 기기 음성 찾기 도구, 허용 목록, 지킴이 시험과 현장 노트 반영
- 2026-12-06 09:02 Gemini 네온: 적음 — 커밋 b3f843eb4 반영, CI wide(루트) 통과(run 47583808382), 관련시험 지도받기(run 47583101845) 뒤 experiences/word-magic/audio.mjs에서 tests/기기음성지킴이.test.js 읽음 선택 확인, 완료 조건 6개 충족
- 2026-12-06 09:02 Gemini 네온: 기획됨 — 글: 반영 마감
- 2026-12-06 09:02 Gemini 네온: 만드는중 — 설계 「85fba02cd4e9」 근거 「통과 2026-12-06」 글: 반영 마감
- 2026-12-06 09:02 Gemini 네온: 검수중 — 글: 내부 도구 검수 행 충족(13/13 로컬 및 CI 통과)
- 2026-12-06 09:04 Gemini 네온: 반영됨 — 검수 「검수 없음(내부 도구)」 결과 「커밋 b3f843eb4」 글: 완료 조건 6개 충족 및 CI 지도 선택 검증 완료
