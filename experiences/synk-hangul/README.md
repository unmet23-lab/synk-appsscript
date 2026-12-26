# 말이 되는 골목

SYNK HANGUL 365의 새 재미를 눌러 보는 첫 판이다. 내가 만든 한국어가 눈앞에서 그대로 일어난다. 「불」을 만들면 불이 켜지고, ㅂ을 ㅁ으로 바꾸면 불이 물이 되고, 문을 빙글 돌리면 곰이 된다.

왜 이렇게 짓는지, 무엇을 재고 무엇이 남았는지는 [설계 글](../../docs/디자인/synk-hangul_말이되는골목_20261225/README.md)에 있다. 두 한국어 앱의 게임이 함께 지킬 것은 [공통 기준](../synk-games/README.md)이다. 유호님이 아직 고르신 안이 아니다.

## 눌러 보기

```powershell
node experiences/synk-hangul/dev.mjs 5575
```

`http://127.0.0.1:5575/`을 연다. 고칠 때마다 새로 묶어 보낸다.

| 장면 | 주소 | 하는 일 |
|---|---|---|
| 첫날 | `?from=fire` | 꺼진 골목에서 불, 물, 문, 곰, 공을 만드는 첫 1분. 설명 글이 없다 |
| 마음대로 | `?from=play` | 낱자 열하나로 말 서른을 만든다. 만든 것은 몽글에게 장난을 걸고, 앞에 만든 것과 만나면 일이 생긴다. 간판의 「국」과 「밥」을 다 켜면 국밥집이 열린다. 말이 안 되는 글자는 양모 덩이가 그 글자로 노래한다. 친구 다섯이 부탁하러 온다 |
| 둘째 주 | `?from=particle` | 「곰이 물고기를 먹어요」의 조사와 낱말을 바꿔 건다 |
| 4급 | `?from=tail` | 「비토가 넘어」의 끝을 「졌어요, 질 뻔했어요, 진 척했어요」로 바꾼다 |

첫날에서 시작해 이어서 하면 네 장면을 다 만난다. 오른쪽 위 단추로 어느 장면이든 갈 수 있다. 뒤에 `&lang=mn`을 붙이면 뜻이 몽골어로 나온다. 한 장면만 볼 때는 `?from=play&meet=곰국`(곰이 있을 때 국을 만든다), `?from=play&ask=0`(노야의 부탁, 0~4)을 쓴다. 자판의 두벌식 글자와 스페이스(돌리기)로도 한다.

## 어디에 무엇이 있나

| 자리 | 내용 |
|---|---|
| `app/words.mjs` | 말 서른: 나타날 그림, 남이 앉는 자리, 뜻(국립국어원 한국어기초사전). 가방에는 없지만 글자가 맞아떨어져 나오는 진짜 말 서른둘(`REAL`)과 그 가운데 제 그림이 있는 아홉(`SCENES`) |
| `app/lines.mjs` | 둘이 만나면 벌어지는 일 465짝의 문장과 움직임. 녹음 계획, 자막, 시험이 이 표 하나를 읽는다 |
| `app/acts.mjs` | 움직임 여든아홉. 먹기, 쓰기, 입기, 업기처럼 누구에게나 붙는다 |
| `app/cast.mjs`, `app/asks.mjs` | 친구들의 말과 부탁 다섯, 부탁을 들어주었을 때의 일 |
| `app/gags.mjs`, `lump.mjs` | 만든 것이 친구에게 거는 장난 스물넷, 아직 말이 되지 못한 덩이의 표정과 말과 노래 |
| `app/mime.mjs`, `shop.mjs` | 진짜 말 서른둘이 뜻을 보이는 법(제 그림으로 펴지기, 눈앞의 물건을 세기, 덩이의 몸짓), 국과 밥이 만나 국밥집이 열리고 몽글이 먹는 일 |
| `app/story.mjs`, `play.mjs`, `grammar.mjs` | 첫날, 마음대로, 둘째 주와 4급 |
| `app/yard.mjs` | 몽글, 가방, 달, 등, 창문, 항아리, 간판, 기와. 무엇을 눌러도 저마다 대답한다 |
| `app/letters.mjs`, `board.mjs` | 쥐는 글자와 자수틀, 줄에 거는 말 조각 |
| `app/stage.mjs`, `gl.mjs`, `art.mjs`, `layout.mjs` | 무대, 그리는 판, 그림 올리고 내리기, 화면마다의 자리 |
| `art/`, `sound/` | 구운 그림과 소리. `art.json`과 `*.json`이 자리표다. `sound/talk/`에는 문장마다 녹음이 하나씩 있고, 파일 이름은 `lines.mjs`의 `idOf`가 문장에서 만든다. 배경음악 `night.mp3`는 창고의 「따뜻_118」을 `sound/cut-music.py`가 끊김 없는 고리로 자른 것이다 |
| `fonts/` | 화면에 뜨는 글자만 남긴 글꼴 둘. 글을 바꿔 새 글자가 생기면 시험이 알려 주고, `python -X utf8 experiences/synk-hangul/fonts/make.py`로 다시 만든다 |
| `blender/` | 그림을 굽는 스크립트. 줄은 `../synk-games/bake.mjs`가 세운다 |
| `qa/`, `tests/` | 눌러 보고 찍는 도구, 화면 없이 도는 시험 |

## 말 하나를 늘리는 법

1. `blender/things.py`에 그 물건의 꼴을 함수 하나로 적는다. 덩이에서 물건이 되는 일곱 장은 함께 쓰는 틀이 만든다.
2. 굽고 묶는다. 뒤 것은 앞 것이 끝난 다음에 돌린다. 둘을 한꺼번에 묶으면 자리표 하나가 덮인다. 묶을 때 「틀에 잘림」이 나오면 그 물건이 굽는 틀 밖으로 나간 것이니 틀을 넓혀 다시 굽는다.

   ```powershell
   node experiences/synk-games/bake.mjs experiences/synk-hangul/blender/things.py -- 귤 300 420 64 .tmp/synk-hangul/out/th
   ```

   ```powershell
   python -X utf8 experiences/synk-hangul/blender/pack.py .tmp/synk-hangul/out/th experiences/synk-hangul/art gyul gyul_in out=t-gyul
   ```

3. `words.mjs`에 한 줄, `lines.mjs`에 짝, `gags.mjs`의 `PRANK`에 그 물건이 거는 장난을 적는다. 시험이 빈 짝과 없는 움직임, 빠진 장난, 틀린 조사를 잡는다.
4. 이름 소리와 문장 소리는 `sound/plan.mjs`가 계획을 내고 `tools/나레이션굽기.mjs`가 굽는다. 유료이니 먼저 미리보기로 글자 수를 보고 유호님께 여쭌다. 말끝이 올라가 묻는 말로 들리면 다시 사지 말고 `sound/mend-voice.py`로 고친다. 고친 것과 손대지 않은 것이 나갈 폴더 하나에 다 모이니 묶을 때는 그 폴더만 준다. 이름 소리와 친구의 말은 `sound/cut-voice.py`가 저마다 한 장으로 묶고, 문장은 `sound/pack-talk.py`가 문장마다 작은 파일 하나(`sound/talk/`)로 다듬는다. 녹음이 하나라도 없으면 아무것도 고치지 않고 멈춘다. 두 도구는 파일을 지우지 않는다. 말 표에서 빠진 문장의 소리가 남으면 이름을 알려 주니 보고 손으로 지운다.

   ```powershell
   python -X utf8 experiences/synk-hangul/sound/mend-voice.py 문장 .tmp/synk-hangul/voice/talk .tmp/synk-hangul/voice/mended .tmp/synk-hangul/voice/talk.json
   ```

   ```powershell
   python -X utf8 experiences/synk-hangul/sound/pack-talk.py .tmp/synk-hangul/voice/talk.json .tmp/synk-hangul/voice/mended experiences/synk-hangul/sound
   ```

5. 앱은 문장을 한꺼번에 받지 않는다. 곧 말할 문장은 말하기 전에 `sound.ready(문장)`으로 불러 둔다. 새 장면을 지으면 그 장면에서 다음에 나올 문장을 이렇게 불러 두고, `tests/이어짐.test.mjs`의 미리 받는 시험에 그 장면을 더한다.

## 확인

```powershell
node --test "experiences/synk-hangul/tests/*.test.mjs"
```

```powershell
node experiences/synk-hangul/qa/run.mjs 390x844@1 .tmp/synk-hangul/shots/run
```

앞의 시험은 2분 남짓 걸린다. 뒤에 `--test-concurrency=3`을 넣어(`node --test --test-concurrency=3 "…"`) 한 번에 도는 수를 줄이면 바쁜 컴퓨터에서도 넘어지지 않는다. `tests/alley.mjs`가 그림도 소리도 없이 앱과 같은 배선으로 골목을 열고, `tests/놀이.test.mjs`가 그 안에서 465짝을 모두 벌이고 아무 때나 끊어 보며, `tests/손짓.test.mjs`가 사람 손이 할 법한 엉뚱한 일을, `tests/흐름.test.mjs`가 노는 손과 골목의 일이 엇갈리는 때(이어 오는 길, 쥔 채 기다리기, 만나는 중에 돌리기, 떠올린 말로 가는 길)를 해 본다. `tests/제모습.test.mjs`는 진짜 말이 제 그림으로 펴지고 세고 먹히고 다시 돋는 일을 본다. `tests/이어짐.test.mjs`는 하던 일이 다음 손짓이나 화면 돌리기에 끊겨도 만든 말의 값과 그림과 식사가 끝까지 이어지는지 본다. `tests/rest.mjs`는 쉬는 골목에 남으면 안 되는 흔적(기운 몸, 사라진 물건, 줄에서 없어진 글자)을 말한다.

뒤 것은 개발 서버를 켠 채로 첫 1분부터 4급까지 로봇이 이어서 해 보고 장면마다 한 장씩 찍는다(서버 번호가 5571이 아니면 `HANGUL_PORT`에 적는다). 뒤에 `fire en 빨리`를 붙이면 벌어지는 일을 다 보지 않고 넘어가는 성급한 손님이 된다. 노는 차례를 바꿨으면 둘 다 돌려 두 물건이 만난 일이 몇 가지인지 견준다. `qa/film.mjs`는 소리까지 담아 영상으로 남기고, `qa/acts.mjs`, `qa/asks.mjs`, `qa/gags.mjs`는 움직임과 부탁과 장난을 하나씩 찍는다. `node experiences/synk-hangul/tests/robots.mjs`는 말을 아는 로봇과 모르는 로봇이 부탁을 얼마나 들어주는지 견준다. `qa/bright.mjs`는 가장 밝은 글자만 따라 누르는 손이 말을 몇 번 만들어 내는지 센다.

노는 자리의 코드를 고쳤으면 별난 손 로봇도 돌린다. 아무 때나 끌고 뒤집고 떼고 창 크기를 바꾸는 손님 여섯이 저마다 2분 남짓 놀고, 이따금 쉬는 틈에 사라진 물건, 제자리를 잃은 친구, 줄에서 없어진 글자를 찾는다. 이상이 있으면 그때의 손짓 열넷과 함께 적고 실패로 끝난다.

```powershell
node experiences/synk-hangul/qa/wild.mjs 6 1
```
