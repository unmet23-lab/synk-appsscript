# SYNK Calm 유리창

> 2026-12-26. 앱 `experiences/synk-calm`의 네 번째 방이고 주소는 `synk.im/calm?room=window`다.

하얗게 서린 밤 창에 손끝으로 적으면 그 자리로 창밖의 눈 오는 밤이 비치고, 손을 떼면 위에서부터 38초에 걸쳐 천천히 걷힌다. 다 걷히면 처마 끝 풍경이 드러나 한 번 울고, 창을 꾹 누르면 입김처럼 다시 서린다. 다른 세 방과 달리 숨을 이끌지 않아 고르기와 끝이 없다.

## 지키는 것

- 적은 말은 그림판 위의 김으로만 있다. 저장하지도, 보내지도, 읽지도 않고, 다른 앱에 다녀오면 곧바로 지운다. 숨의 기록에도 남지 않는다. `tests/synk-calm-core.test.mjs`와 `qa/pane.cjs`가 본다.
- 도움 단추를 누르면 전화 109와 1577-0199가 나온다.
- 바탕에 끝없이 도는 소리는 없다. 스치는 소리, 입김, 풍경은 손이 닿을 때만 난다.

## 짜임

| 자리 | 하는 일 |
|---|---|
| `rooms/window.mjs` | 방의 흐름: 적기, 걷힘, 입김, 풍경, 안내 |
| `rooms/window-gl.mjs` | 김과 밤을 그리는 셰이더 |
| `rooms/window-script.mjs` | 처음부터 적혀 있는 「적으면 걷혀요」의 획 |
| `room/own.mjs` | 숨을 이끌지 않는 방의 들고 나기, 소리 장치, 멈춘 그림 |
| `sound/pane.mjs` | 소리 셋 |
| `qa/pane.cjs` | 하나씩 해 보는 시험. `node qa/harness.cjs pane phone sound …` |

## 첫 화면의 그림

[만든법/첫화면](만든법/첫화면/)의 `door.html`이 방의 셰이더로 서린 창을 그린다. `door.cjs`가 글씨 없는 온 창과 「휴」를 적고 다시 서리는 낱장을 찍고, `door.py`가 `assets/home/`의 온 그림(`window`, `window-pc`)과 되풀이 영상(`room-window`, `room-window-w`)으로 담는다.
