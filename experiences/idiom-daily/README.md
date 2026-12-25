# 하루 세 문제 관용구

TOPIK 3~4급을 준비하는 학생이 SNS에서 눌러 들어와 로그인 없이 1분 안에 끝내는 휴대폰 웹 쪽이다(LAB, 2026-12-02 오리진 바퀴).

- 하루 딱 세 문제, 꼴이 셋 다르다: 뜻 고르기, 예문 빈칸에 맞는 관용구 고르기, 글자 그대로 옮긴 말을 보고 진짜 뜻 고르기(둘 중 하나).
- 오늘 문제는 날짜로 정해져 누구에게나 같다. 은행 문제를 다 돌면 처음부터 다시 돈다.
- 틀린 말은 다음 날 첫 문제로, 틀렸던 꼴과 다른 꼴로 다시 나온다(한 날에 하나씩). 여러 날 쉬고 와도 나온다.
- 세 문제를 끝내면 맞힌 수와 상관없이 오늘 도장이 찍힌다(최근 7일 달력). 더 풀기 단추는 없고 「내일 세 문제가 기다려요」로 닫는다. 그 아래에 지금 열린 토픽 4급 공부(`/level/`)로 가는 단추가 하나 있다.
- 기록은 이 기기의 localStorage에만 둔다. 저장이 막힌 브라우저에서도 풀 수 있다.
- 답을 확인하면 「따라 말해 봐요」 문장 옆에 「듣기」(보통 빠르기)와 「천천히」가 있다. 소리는 누를 때만 나고, 그 문제의 답을 확인한 뒤 그 문제 것만 받는다. 「내 목소리로 말해 보기」는 이 기기 메모리에만 6초까지 녹음하고, 끝나면 마이크를 닫은 뒤 본보기 소리와 내 소리를 차례로 들려준다. 점수나 판정은 없고, 녹음하지 않아도 「다음 문제」는 그대로 눌린다.

| 파일 | 하는 일 |
|---|---|
| `index.html` · `style.css` · `app.js` | 화면. 색과 글꼴은 `experiences/learning-hub`(scrapbook.css 토큰)와 같다 |
| `core.mjs` | 오늘 문제 고르기, 헷갈린 말 다시 내기, 도장 달력, 저장(막힘 포함) |
| `core.test.mjs` | `node --test experiences/idiom-daily/core.test.mjs` |
| `build.test.mjs` | 빌드가 Windows 줄바꿈을 처리하고, 바뀐 보기나 빠진 파일을 감지하고 복구하는지 확인한다 |
| `data.json` | `node tools/build-idiom-daily.js`가 `docs/마케팅/LAB_퀴즈은행/은행.json`에서 뽑는다. 손으로 고치지 않는다 |
| `assets/suit-idiom.woff2` | 이 쪽에 나오는 글자만 남긴 SUIT(`node tools/build-idiom-daily.js --fonts`). 화면 글이나 문제를 바꾸면 다시 만든다 |
| `assets/InterTight-700.woff2` | 같은 `--fonts` 명령으로 학습 허브의 영문 글꼴에서 만든다. 원본의 모든 문자와 힌팅, 기본 커닝을 보존한다 |
| `assets/say/<열쇠>.mp3` · `<열쇠>-slow.mp3` | 따라 말할 문장의 한국어 소리(합성 음성, 보통 · 천천히, 64k 모노, 꼬리표 없음). 열쇠는 `example.say` 글에서 정해지고 `data.json`의 `example.audio`에 빌드가 적는다 |
| `qa/say/plan-normal.json` · `plan-slow.json` | `--say`가 쓰는 굽기 계획(저장소에는 올리지 않는다, 다시 만들 수 있다) |
| `qa/say-check.md` | 보통 · 천천히 두 판을 받아써서 문장마다 견준 판정 |
| `qa/shoot.cjs` | 390×844 휴대폰 화면 그림과 문제마다 꼴 셋의 넘침 · 잘림 · 겹침 셈, 듣기 · 천천히 · 가짜 마이크 녹음(허락 · 거절 · 늦은 허락 · 허락 전 넘김 · 녹음 미지원 · 소리 칸 없는 옛 자료)(`node experiences/idiom-daily/qa/shoot.cjs`) |

## 문제를 늘릴 때

은행을 고치면 `node tools/build-idiom-daily.js`를 실행한다. 결과는 문제당 한 줄로 저장한다. `--check`는 파일을 읽어 변경 여부를 확인한다. 두 명령 모두 Windows와 Unix 줄바꿈을 같게 취급하고, 내용이 같으면 파일과 수정 시각을 유지한다.
2026-12-02 기준으로 은행에서 검증한 68개와 지난 영상에 쓴 20개를 합쳐 총 88개를 낸다. 지난 영상에 쓴 ‘입이 무겁다’는 표준국어대사전의 자체 표제 번호 확인 전까지 건너뛴다.
빈칸 문제의 오답 관용구는 빌드가 고르고, 그 예문에 그럴듯하게 들어맞는 짝은 빌드 대본의 `AVOID`에 적어 피한다.

### 소리 굽기

따라 말할 문장(`예문.따라말`)을 바꾸거나 문제를 더하면 소리도 다시 굽는다. 목소리는 TOPIK 듣기 문항과 같은 승인 목소리 「하나」다(`experiences/hangul-stage/assets/voice/voices.json`).

1. `node tools/build-idiom-daily.js`로 `data.json`을 만들고, `node tools/build-idiom-daily.js --say`로 굽기 계획 둘을 `qa/say/`에 쓴다. 보통은 승인 설정 그대로(tempo 0.9 · seed 1003), 천천히는 tempo 0.8로 따로 굽는다. 구운 소리를 ffmpeg atempo로 늦추거나 tempo를 0.8 아래로 내리지 않는다(현장 카드 VID-AUD-01).
2. `node tools/나레이션굽기.mjs experiences/idiom-daily/qa/say/plan-normal.json`으로 살 글자 수를 먼저 보고, 잔량 안이면 `--굽기`를 붙인다. 천천히 계획도 같게 한다. 같은 글과 설정은 캐시에서 꺼내 다시 사지 않는다.
3. 이어 붙인 두 판(`.tmp/idiom-say/take-normal.wav` · `take-slow.wav`)을 `python -X utf8 tools/자막맞추기.py 정렬 <wav> --계획 <계획> --받아쓰기시각`으로 받아써서 문장마다 견주고, 판정을 `qa/say-check.md`에 적는다. 다른 말로 들리는 줄은 빌드 대본의 `SAY_SEED`에 seed를 바꿔 적고 그 줄만 다시 굽는다. 표기대로 읽어 발음이 틀리는 줄(예: 「오지랖이」를 「오지라츠」로 읽음)은 `SAY_READ`에 소리 나는 대로 적은 읽기 글(「오지라피 넓어요」)을 넣고 다시 굽는다. 열쇠와 화면 글은 원래 표기 그대로라 `--check`는 바뀌지 않는다. 끝나면 꼭 귀로 들어 확인한다. 두 판을 `node tools/lib/오디오청취관문.js <wav>`에 하나씩 넣는다.
4. `node tools/build-idiom-daily.js --say`를 다시 실행하면 줄 wav를 mp3로 싸서 `assets/say/`에 두고, 가리키지 않는 옛 파일은 지운다(`-map_metadata -1`로 다시 싸서 꼬리표에 도구 이름이 남지 않는다).
5. `node tools/build-idiom-daily.js --check`는 문제마다 두 소리가 있는지, 글이 바뀌었는데 옛 소리가 남았는지까지 본다. 공개 사본(`tools/사이트방문/공개사본.mjs`의 `필수폴더`)도 `assets/say`가 `data.json`과 정확히 맞을 때만 싣는다.
6. 소리를 다시 구우면 `node tools/build-idiom-pages.js`로 말 쪽도 다시 만들어 함께 공개한다.
