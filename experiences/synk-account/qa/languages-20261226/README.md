# 로그인 화면의 세 말 (2026-12-26)

SYNK LEVEL이나 `/world/`를 영어나 몽골어로 쓰던 학생이 로그인을 누르면, 로그인하고 돌아올 때까지 같은 말로 이어진다. 로그인, 가입(Google로 처음 가입하는 화면 포함), 비밀번호 찾기, 「연결하기」, 돌아오는 화면과 그 길의 알림이 모두 그렇다. 한국어 글과 로그인의 동작, 주소, 보내는 값은 그대로다.

## 어떤 말로 열리나

`src/account-language.mjs`의 `signInLanguage()`가 위에서부터 고른다.

1. 주소의 `?lang=`
2. 하고 있던 로그인의 말. 앱에서 로그인을 누를 때 그 화면의 말을 이 탭에만 적어 두고 10분 동안 쓴다. 메일 링크와 Google에서 돌아온 화면은 그 로그인에서 쓰던 말을 하루 동안 따른다. 그사이 앱에서 말을 바꾸셨으면 바꾸신 말이다.
3. 플랫폼에서 고르신 말, 앱끼리 잇는 상자(`experiences/play-common/me`)에 적힌 말, 영어 쪽에서 넘어왔으면 영어
4. 한국어

한 화면의 말은 열릴 때 한 번만 정한다(`pageLanguage()`). 뜨는 동안 다른 탭에서 말을 바꾸셔도 한 화면에 두 말이 섞이지 않고, 다시 열면 바꾸신 말이다.

플랫폼 홈은 `accountLanguage()`로 전처럼 한국어와 영어만 쓴다. 고른 말은 이 기기에만 적고 서버로 보내지 않는다.

## 글을 고치거나 더할 때

앱은 한국어로만 그리고, 그리기 직전에 `src/overlay.mjs`가 아는 글을 그 말로 바꾼다.

- 글은 `src/sign-in-words.mjs`에 `[한국어, 영어, 몽골어]` 한 줄씩 있다. 첫 화면에 바로 보이는 글만 `src/sign-in-first.mjs`에 따로 있다.
- 로그인 길의 한국어를 고치면 표의 한국어도 똑같이 고친다. 빠지면 `tests/english-overlay.test.mjs`가 그 줄을 짚는다.
- 값이 들어가는 자리(`{name}`, `{email}` 등)에 표에 없는 한국어가 오면 그 문장이 아닌 것으로 본다. 처음 보는 거절의 앞부분을 제품 이름으로 받아 「로그인했어요」로 옮기지 않기 위해서다.
- 앱이 화면의 글을 자기 글과 견줄 때는 `textContent` 대신 `written(node)`를 쓴다. 화면에는 바뀐 말이 서 있기 때문이다.
- 로그인하는 동안 표에 없는 오류가 뜨면 「요청을 마치지 못했어요」나 「계정 연결을 확인하지 못했어요」처럼 까닭을 단정하지 않는 아는 글로 바뀌어 한국어가 남지 않는다. 내 계정이 열린 뒤의 오류는 그대로 둔다. 로그인이 됐는데 로그인을 탓하지 않기 위해서다.
- SYNK PC 앱은 돌아오는 화면을 자기 창에 띄우고, 로그인을 못 한 까닭은 앱 본체(`desktop/src/auth-service.cjs`의 `MESSAGES`)가 한국어로 넘긴다. 그 글도 표에 있어야 까닭이 보인다. 본체의 글을 고치면 시험이 빠진 줄을 짚는다.
- 로그인한 뒤의 내 계정 구역은 `src/sign-in-first.mjs`의 `ACCOUNT`에 적는다. 거기에는 이 표를 쓰지 않아, 확인 창의 「취소」만 바뀌는 것처럼 겹치는 낱말만 다른 말이 되지 않는다. 두 말 모두 통째로 한국어로 두고 `lang="ko"`를 붙인다. 전부터 영어 사전을 쓰던 `/id/`와 플랫폼 연결에서만, 영어일 때 그 사전(`src/english-overlay.mjs`)에 있는 글이 전처럼 바뀐다(`accountEnglish`). SYNK LEVEL의 내 계정에서 이 사전을 쓰면 「솔리오」처럼 사전의 낱말과 같은 회원 이름까지 바뀐다.

## 눌러 보기

```powershell
node experiences/synk-account/qa/languages-20261226/run.mjs
```

영어와 몽골어를 폭 390px과 1440px에서 모두 36장면 누른다. 한국어나 옛 이름(WORLD)이 남았는지, 글이 넘치거나 잘렸는지, 로그인하고 앱으로 돌아왔는지, 인터넷이 끊기거나 PC 앱이 로그인하지 못했을 때 엉뚱한 까닭을 대지 않는지 본다. 서버만 가짜라 실제 계정은 만들지 않는다. 캡처는 `.tmp/synk-id-languages-qa/`에 남는다.

## 공개할 때

공개된 계정 화면은 12월 17일 판에 그 뒤의 작은 고침을 얹은 것이라 본선 묶음을 통째로 올리면 다른 앱의 변경까지 나간다. 지금 공개본에 필요한 것만 얹는다. SYNK LEVEL의 새 화면과 함께 내거나 먼저 낸다.

1. `https://synk.im`의 지금 `id/`와 `account/`를 새로 받는다(`index.html`, `client.html`, `id.css`, `client.css`, `id/dist/app.js`, `account/dist/client.js`). 끝에 견줄 원본이라 여기에는 아무것도 얹지 않는다.
2. 받은 것을 복사한 곳에 `/level/`로 돌아오는 길을 얹고, 그 위에 말을 얹는다. 얹을 자리가 하나라도 달라졌으면 멈추니, 그사이 바뀐 곳을 읽고 맞춘다.
3. 후보를 36장면으로 누르고, 로그인 동작이 공개본과 같은지 잰다.
4. 공개 도구의 미리 보기를 지나면 `후보`의 파일을 그대로 올린다. 공개본의 `app.js`를 덮는다는 알림은 올리기 직전에 새로 받아 지었으면 괜찮다. 검수 이름은 `id-lang-paint`다.

```bash
P=<저장소 밖의 빈 폴더>                 # 새로 받은 공개본은 "$P/받은것"에 둔다
cp -r "$P/받은것" "$P/중간"
node experiences/synk-account/qa/level-return-live-20261226/patch-live.mjs "$P/받은것/account" "$P/중간/account"
node experiences/synk-account/qa/languages-20261226/patch-live.mjs "$P/중간" "$P/후보"
node experiences/synk-account/qa/languages-20261226/run.mjs "--site=$P/후보"
node experiences/synk-account/qa/level-return-live-20261226/check.mjs "$P/받은것/account" "$P/후보/account"
node tools/공개.js 올리기 --원본 "$P/후보" $(cd "$P/후보" && find id account -type f)   # 미리 보기. 올리지 않는다
```

`dist/early.js`와 글꼴 넷(`assets/SYNKLatin-*.woff2`, `assets/SYNKCyrillic-*.woff2`)은 공개본에 처음 들어가는 파일이니 빠뜨리지 않는다. 본선 묶음을 통째로 낼 때는 `tools/synk-id/prepare-portal.mjs`와 `prepare-world-play-public.cjs`가 화면이 부르는 글꼴과 묶음을 스스로 찾아 함께 싣는다.

덮지 않고 얹는 것이라 공개본에만 있는 것(가입할 때의 유입 기록, `vendor/atlas-learning.js`, 아이콘과 robots 줄, `https://synk.im/` 링크)은 그대로 남는다. 앱 이름은 함께 바뀐다. 12월 17일에 정한 SYNK LEVEL이 그때 `account/`에만 공개되어, 공개된 `id/`의 「연결하기」와 내 계정은 아직 옛 이름 SYNK WORLD로 부른다. 후보에서는 보이는 아홉 자리가 본선과 똑같은 글이 된다. 12월 26일 공개본과 한국어로 72장면을 견주니 이 이름 말고는 글도 보내는 값도 같았다.

`/world/`와 SYNK HANGUL 365는 다음에 공개할 때 말이 이어진다. `/world/`는 `experiences/synk-world-app/world-account.bundle.mjs`, SYNK HANGUL 365는 `experiences/mongle-app/week.mjs`와 `experiences/synk-account/dist/mongle.js`다. 그 전에는 앱끼리 잇는 상자에 적힌 말로 열린다.

## 아직 한국어인 곳

- 로그인한 뒤의 「내 계정」 화면과 거기서 난 오류. `/id/`와 플랫폼 연결에 영어로 들어온 분께만 전처럼 아는 글이 영어로 보인다.
- 가입 확인 메일과 비밀번호 재설정 메일의 본문과 단추. 제목에는 영어가, 단추 아래에는 영어와 몽골어 안내가 한 줄씩 함께 있다(`tools/synk-id/auth-settings.js`).
- PC 앱에서 로그인을 마쳤을 때 브라우저 탭에 남는 안내 한 쪽(`desktop/src/auth-service.cjs`의 `callbackPage`)
