# 앱들이 함께 쓰는 상자

한 앱에서 고르신 것이 다른 SYNK 앱의 정해진 자리에 바로 들어가게 하는 파일이다. 왜 이렇게 지었는지는 [회원 이해 설계](../../../docs/설계_회원이해_20261225.md)에 있다. synk.im에서는 `/assets/me/`에 한 벌만 놓이고 앱마다 같은 파일을 부른다.

지금 이은 앱은 LEVEL, 모의시험, 만료일, 관용구, 이름 카드, 유학 비용 확인, 사전예약, 유학 앱, 학교의 아홉이다.

| 파일 | 하는 일 |
|---|---|
| `me.mjs` | 앱이 부르는 입구. 부르는 법은 맨 위에 적혀 있다 |
| `table.mjs` | 무엇을 알아 두고, 어느 앱의 어느 자리에, 어떻게 넣는지 적은 표. 여기 없는 것은 건너가지 않는다 |
| `engine.mjs` | 표대로 셈하고 상자에 적고 읽는다. 앱도 AI도 모른다 |
| `old.mjs` | 앱들이 전에 남겨 둔 칸을 처음 한 번 읽어 상자를 채운다 |
| `values.mjs` | 회차 이름과 시험 날처럼 앱마다 다르게 적던 값을 하나로 맞춘다 |
| `ask.mjs`, `me.css`, `fonts/` | 함께 쓸지 여쭙는 카드와 까닭 한 줄의 글, 모양, 글꼴 |

## 앱 하나를 더 이으려면

1. 앱의 스크립트보다 앞에 `<script defer src="/assets/me/me.js"></script>`를 둔다. 주소에 `?v=`를 붙이지 않는다.
2. `const me = globalThis.SynkMe?.start('앱 이름')`으로 연다. 이 파일을 못 받아도 앱은 지금처럼 열려야 한다.
3. 손님이 직접 누르거나 적으신 것만 `me.pick(…)`으로 적는다. 저절로 정해진 값은 적지 않는다.
4. 받을 자리를 `table.mjs`의 `needs`에 한 줄 적고, 앱에서는 `me.seat('그 자리')`로 받는다. 급, 점수, 돈, 날짜는 골라만 두고 누르셔야 바뀐다. 되돌리기는 달라진 그 자리 옆에 둔다.
5. 여쭙는 카드(`me.invite`)를 내는 앱에는 켜고 끄는 줄도 둔다. 글은 `me.words(말)`에 있다.

## 짓고 시험하기

```
python -X utf8 experiences/play-common/me/fonts.py     글을 고쳤을 때만. 쓰는 글자만 담은 글꼴을 다시 굽는다
node experiences/play-common/me/build.mjs              dist/assets/me/에 짓는다
node --test experiences/play-common/me/me.test.mjs
```

시안과 같은 뜻인지는 [시안 폴더](../../../docs/디자인/회원이해_시안_20261225/README.md)의 `제품.test.mjs`가 본다. 공개할 때는 `/assets/me/`를 먼저 올리고 앱을 올린다.
