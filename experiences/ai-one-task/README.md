# 내 일 하나, AI로 줄여 보기

직업과 할 일을 고르고 빈칸을 채우면 AI에 붙여 넣을 요청문이 만들어진다. 평소 걸린 시간과 이번에 걸린 시간을 입력하면 차이를 볼 수 있다. 입력과 시간 기록은 브라우저에 보관한다.

화면의 규칙은 `core.mjs`, 직업별 예시와 요청문은 `data.mjs`에 있다. 저장을 거부한 브라우저에서도 한 번의 작업을 끝낼 수 있다. 저장소 루트에서 다음 시험을 실행한다.

```sh
node --test experiences/ai-one-task/core.test.mjs
node experiences/ai-one-task/qa/screen.mjs
```

두 번째 명령은 Chrome으로 320·390·1440픽셀 너비와 저장을 거부한 환경에서 화면을 연다. 예시 입력, 복사 실패와 성공, 시간 입력과 결과를 확인하고 실행별 화면과 기록을 `.tmp/measure-close/`에 남긴다.

[공개 사본 생성기](../../tools/사이트방문/공개사본.mjs)는 공개할 사본에만 방문 기록과 복사 성공 집계를 연결한다. 수집을 허용한 브라우저에서 요청문 복사가 성공하면 화면 경로와 `ai_one_task_copy`만 보낸다. 두 화면의 공개 후보를 만드는 명령과 하루 집계 조회법은 [반응고리 설계](../../docs/오리진/설계_반응고리.md)에 있다.

화면 글이 바뀌면 저장소의 SUIT 원본에서 [글꼴 생성기](qa/build-font.py)로 이 화면에 쓰는 글자를 다시 뽑는다. Python의 fontTools와 Brotli가 필요하다. 공개 사본에는 생성한 가변 글꼴과 [OFL 라이선스](assets/OFL.txt)가 함께 들어간다.

```sh
python experiences/ai-one-task/qa/build-font.py
```
