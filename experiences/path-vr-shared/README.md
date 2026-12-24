# PATH 실사 일터 공용 엔진

호텔(`path-vr-expo`), 해외영업, 의료, K뷰티, 카페, 창업, 공항 일곱 곳이 함께 쓰는 화면 엔진입니다. 일터 폴더에는 그 일터의 자료, 문구, 고유 규칙만 두고 나머지는 여기서 고칩니다. 호텔 객실 배정은 `path-vr-expo`에 따로 있습니다.

- 모듈 내용을 바꾸면 그 모듈을 부르는 모든 곳의 `?v=`를 함께 올립니다. 시험이 서로 다른 번호를 잡아냅니다.
- `node/`와 `tests/`는 이 PC에서만 쓰며 공개 묶음에 들어가지 않습니다.

```bash
node --test experiences/path-vr-shared/tests/shared_engine.test.mjs
node tools/prepare-path-app-public.mjs --일터 .tmp/<새 폴더>
```

두 번째 명령은 `synk.im/path/<일터>/`에 그대로 놓을 정적 폴더 일곱 개를 짓습니다. 일터 폴더를 그대로 복사해 올리면 공용 엔진을 찾지 못하므로 반드시 이 묶음을 씁니다. 영상(mp4)은 git에 없어 빠진 파일이 있으면 이름을 알려 주고 종료 코드 2로 끝납니다.
