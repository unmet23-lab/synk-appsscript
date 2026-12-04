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
| `src/` | 화면. 채점과 시간 같은 셈은 `exam.mjs`, 화면 글은 `copy.mjs`에 모았다 |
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

## 확인

```bash
node --test tests/topik-mock.test.mjs tests/topik-mock-tools.test.mjs
node experiences/topik-mock/tools/화면흐름.cjs
```

화면 흐름은 첫 화면에서 결과와 오답 노트까지 1440과 390, 세 언어로 지나가며 콘솔 오류, 실패한 요청, 잘리거나 넘치는 글을 센다.
