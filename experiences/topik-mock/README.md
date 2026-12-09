# TOPIK 실전 모의시험

TOPIK I과 TOPIK II를 공식 지필 시험과 같은 순서와 시간으로 한 회씩 풀어 보는 시험장이다. 문항은 모두 새로 썼고, 틀린 문항은 보기마다 까닭을 한국어, 영어, 몽골어로 보여 준다. 만든 까닭과 화면 규칙은 [설계](설계.md)에 있다.

| | 듣기 | 쓰기 | 읽기 | 합계 |
|---|---|---|---|---|
| TOPIK I | 30문항 40분 | | 40문항 60분 | 70문항 |
| TOPIK II | 50문항 60분 | 4문항 50분 | 50문항 70분 | 104문항 |

## 열어 보기

빌드에는 Node와 Python이 필요하다. 글꼴을 WOFF2로 바꿀 때 Python의 `fontTools`와 Brotli를 쓰므로 처음 한 번 설치해 둔다. 기본 `python`이 아닌 다른 Python을 쓰려면 환경 변수 `PYTHON`에 그 실행 파일 경로를 넣는다.

```bash
python -m pip install fonttools brotli
node experiences/topik-mock/build.mjs
python -m http.server 4173 --directory experiences/topik-mock/dist
```

그다음 `http://localhost:4173`을 연다. 서버가 하는 일이 없는 정적 화면이라 풀던 답과 결과는 그 기기에만 남고 바깥으로 아무것도 보내지 않는다.

## 무엇이 어디에

| 파일 | 내용 |
|---|---|
| `data/parts/*.json` | 문항 원천. 여기만 고치면 빌드가 번호 순서대로 모아 시험지를 짓는다 |
| `blueprint.mjs` | 번호마다 정한 자리, 능력, 난도, 배점, 정답 자리 |
| `작성덧장.md` | [문항 작성 기준](../topik-items/작성기준.md)에 더하는 모의시험 기준. 쓰는 쪽과 검수하는 쪽이 같이 본다 |
| `img/`, `audio/` | 그림 보기와 듣기 소리 |
| `src/` | 화면. 채점과 시간 같은 셈은 `exam.mjs`, 화면 글은 `copy.mjs`, 성적표 카드와 링크 미리 보기 그림은 `card.mjs`에 모았다 |
| `tools/` | 문항 검사, AI 이중 검수, 소리 굽기, 그림 그리기, 화면 확인 |
| `review/` | 문항 검수 보고 |
| `시안/` | 시험장과 원고지 시안, 고른 까닭 |

## 문항을 고칠 때

1. `data/parts`의 문항을 고치고 `rev`를 하나 올린다. 영어와 몽골어 보기 풀이(`choiceNotesI18n`)만 고칠 때는 올리지 않는다.
2. `node experiences/topik-mock/tools/문항검사.mjs`로 꼴을 본다.
3. 검수를 다시 받는다. 내용이 바뀐 문항은 통과가 저절로 풀리고, 통과하지 않은 문항이 하나라도 있으면 빌드가 멈춘다.

   ```bash
   node experiences/topik-mock/tools/검수.mjs 준비 <이름> --미통과
   node experiences/topik-mock/tools/검수.mjs 클로드 <이름> --보내기   # 끝나면 --받기
   node experiences/topik-mock/tools/검수.mjs 카본 <이름>
   node experiences/topik-mock/tools/검수.mjs 판정 <이름> --보내기
   node experiences/topik-mock/tools/검수.mjs 반영 <이름>
   ```

4. 듣기 대본이 바뀌었으면 `node experiences/topik-mock/tools/소리굽기.mjs 굽기`로 그 문항의 소리를 다시 만든다.
5. `node experiences/topik-mock/build.mjs`로 다시 빌드한다.

## 공개 후보

synk.im에 올릴 자리는 `https://synk.im/korean/topik-mock/`로 잡았다(`/korean/idioms/` 옆). 첫 쪽(`src/index.html`)의 링크 미리 보기(og · twitter), 대표 주소(canonical), 구조화 자료(JSON-LD)가 이 주소를 쓴다. 자리를 바꾸면 이 셋과 `tests/topik-mock.test.mjs`의 주소를 함께 고친다. 빌드 검사는 이 공개 알림 자리의 `https://synk.im/` 주소만 받고, 그 밖의 바깥 주소는 여전히 막는다.

- 로고와 파비콘은 `build.mjs`가 [브랜드 로고 정본](../../docs/디자인/브랜드로고_정본_20261209/README.md)에서 지문을 확인해 `dist/brand/`에 넣는다. 파비콘은 PNG 32px를 먼저, SVG를 다음에 둔다.
- 링크 미리 보기 그림 `src/og.png`(1200x630)는 `node experiences/topik-mock/tools/공유그림.cjs`가 빌드한 화면을 띄워 `card.mjs`의 배치로 그린다. 제목 글을 바꾸면 다시 그리고 다시 빌드한다. `--카드 <새 폴더>`를 주면 세 말의 성적표 카드 견본도 찍는다.
- 방문 측정 핵심 행동 `topik_mock_complete`는 실전을 끝까지 풀고 결과가 처음 열릴 때 `app.mjs`의 `markComplete()`가 한 번 부른다. 지금은 쪽 안에 `synk:core-action` 사건만 내고 아무것도 보내지 않는다. 공개할 때 `tools/사이트방문/핵심행동목록.json`에 `"/korean/topik-mock/": ["topik_mock_complete"]`를 더하고, `공개사본.mjs`에 이 쪽의 규칙(이 함수 몸 첫머리에 송신 한 줄)을 더한다.
- 12-09 흑백 개편 판은 다른 세션이 사이트 공개 도구와 방문 측정 범위를 고치던 때라 `tools/공개.js`를 돌리지 않았고 그 도구들도 건드리지 않았다.

## 확인

```bash
node --test tests/topik-mock.test.mjs tests/topik-mock-tools.test.mjs
node experiences/topik-mock/tools/화면흐름.cjs
```

화면 흐름은 첫 화면에서 결과와 오답 노트까지 1440과 390, 세 언어로 지나가며 콘솔 오류, 실패한 요청, 잘리거나 넘치는 글을 센다. 결과에서는 성적표 카드가 1080x1350 PNG로 내려받아지는지와 방문 측정 사건이 한 번만 나는지도 본다.
