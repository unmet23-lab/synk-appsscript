# 한국 유학 자격과 첫 해 비용 60초 확인

공개 주소: `https://synk.im/study-abroad/check/` (정적 파일만, 로그인과 서버 API 없음)

희망 과정, 지금 한국어 급수, 준비한 자금 세 가지를 고르면 대학이 공개한 모집 요강과 법무부 · KVAC 비자 재정 기준에 견줘, 상단 검정 판에 「내 준비금 − 공식 기준」 차이 하나와 대학 공개 과정별 첫 해 비용 분해를 보여 준다. 결과는 「내 유학 조건표 복사하기」로 가져가고, 더 볼 일은 `https://synk.im/path/app/`에서 잇는다. 한국어 · 영어 · 몽골어를 지원하고, 첫 화면 언어는 브라우저 언어(`navigator.languages`)로 정한다. 고른 값은 `sessionStorage`의 `synk.studyCostCheck.v1`에만 두고, 저장이 막힌 브라우저에서는 이 탭의 메모리에만 둔다.

## 자료와 정직한 규칙

- 대학 요강과 비자 재정 기준은 여기서 새로 적지 않는다. [sync-data.mjs](sync-data.mjs)가 PATH 정본 `experiences/path-app/study-data.mjs` · `study-shape.mjs`를 `generated/`로 바이트 그대로 복사하고 SHA-256을 견준다. `generated/`는 저장소에 올리지 않는다(`.gitignore`).
- 계산에는 `status: 'in-force'` 규칙만 쓴다. `announced`인 TOPIK 4급 면제는 안내 한 줄로만 보인다. 과정은 `example: false`인 실제 공개 과정만 쓴다.
- 확인한 날(`checkedAt`)이 90일을 넘은 규칙과 과정은 자동 판정하지 않고 「확인이 필요해요」로 내린다. 화면에는 「매일 대조」 같은 말을 쓰지 않고 실제 확인일과 공식 원문 링크만 보인다.
- 협약 대학이 아니므로 「대학 공개 모집 요강」이라고만 쓴다. 대학이 공개하지 않은 생활비 · 기숙사비(`null`)는 합계에 넣지 않고, 과정 카드마다 `costsNote` · `requiresNote`와 합계에 빠진 항목 이름을 그대로 보인다. 몽골어 화면의 대학 자료 글은 공식 영어 원문이다.
- 환율은 고정값을 두지 않는다. 학생이 은행에서 본 「1,000원당 현지 통화 금액」을 넣었을 때만 참고값을 붙인다.

## 재공개 기준

**공개일로부터 60일 이내, 또는 대학 요강이나 접수 차수가 바뀌면** 아래 순서로 다시 묶어 올린다. 화면은 확인일 90일을 넘은 자료를 스스로 「확인 필요」로 내리므로, 60일마다 다시 올려 만료 30일 전의 여유를 둔다. 정본 확인일은 `synk-path-refresh` 예약이 올리지만, 공개본은 다시 묶어야 바뀐다.

```sh
node experiences/study-cost-check/sync-data.mjs
node --test experiences/study-cost-check/core.test.mjs
node tools/사이트방문/공개사본.mjs --원본 experiences/study-cost-check --기준 <현재 site-visit-scope.json> --경로 /study-abroad/check/ --출력 .tmp/<새 폴더>
node tools/공개.js …   # 공용 작업본에서, 위 후보를 synk.im에 올린다
```

Git Bash에서는 `/study-abroad/check/`가 Windows 경로로 바뀌지 않게 `MSYS_NO_PATHCONV=1`을 붙인다.

## 시험

```sh
node --test experiences/study-cost-check/core.test.mjs
node experiences/study-cost-check/qa/screen.mjs
node --test tests/사이트방문공개사본.test.js tests/사이트방문행동.test.js
node tools/사이트방문/행동브라우저검증.mjs --유학원본 experiences/study-cost-check --방문자산 <공개 visit-count.js 사본>
```

`qa/screen.mjs`는 실제 Chrome으로 320 · 390 · 1440px × 한국어 · 영어 · 몽골어를 열어 넘침 · 잘림 · 콘솔 오류 · 실패 요청 0, 실제로 그려진 글꼴(한글 · 키릴 · ₮에 DM Mono 없음), 브라우저 언어 자동 감지, 390px에서 고르기 3번 + 복사 1번, 복사 실패 때 수동 복사 칸, 저장 거부 뒤 다시 들어오기를 확인하고 캡처를 `.tmp/study-cost-check-qa/`에 남긴다.

## 핵심 행동

[공개 사본 생성기](../../tools/사이트방문/공개사본.mjs)의 화면 등록표가 공개 사본의 `doCopy()` 안 `const ok = await copyText(summaryText);` 바로 다음 `if (ok)` 성공 분기에만 `path_study_check_copy` 송신을 넣는다. 복사가 실패하면 보내지 않는다. 일별 방문과 복사 수는 `node tools/사이트방문/모으기.js 행동보기 --경로 /study-abroad/check/`로 읽는다.

## 글꼴

화면 글이나 PATH 자료가 바뀌어 `core.test.mjs`의 글꼴 검사가 빠진 글자를 알리면 [글꼴 생성기](qa/build-font.py)로 다시 굽는다(Python fontTools와 Brotli). SUIT Variable(한글), Inter Tight SemiBold(라틴 · 키릴 · ₮), DM Mono Medium(날짜와 비자 코드)을 저장소 정본에서 뽑고, 세 글꼴의 라이선스를 [OFL.txt](assets/OFL.txt)에 함께 싣는다.

```sh
python experiences/study-cost-check/qa/build-font.py
```

## 검수 기록 (2026-12-05)

- 설계 검토: Fable 5.2 3회(P0 0 · P1 0) 통과.
- 코드 및 몽골어 교차 검수: GPT 6.2 SOL MAX 5차(P0 0 · P1 0 · P2 0) 통과.
- 블라인드 이해 시험: 맥락 없는 독립 에이전트 4차(한국어 · 영어 · 몽골어 1·2화면 6/6) 통과.
- 시각 맹검(GPT, `tools/미학맹검.js --눈 gpt`): 22차례 반영(데스크톱 3열 기준선 0px 정렬, 합계 18px 강조, 모바일 결과 구획 띠, 자연스러운 영어 문구 반영). 모바일 결과 상단 유틸리티 배치·카드 본문 길이 차이처럼 기능 요구사항(비자 고지·요강 전문 상시 노출)과 맞물린 주관적 취향 지적은 기록 후 유지했다.

## 검수 기록 (2026-12-06 보완)

- 독립 교차 검수(Fable 5.2 High 1차 전수 `path-study-cost-check-fable-20261206`, GPT 6.2 SOL MAX + Fable 5.2 High 재검수 `path-study-cost-check-r2` ~ `r4-20261206`): 전 묶음 100% 읽음, P0 0 · P1 0 통과.
- 반영 사항: Windows CRLF 환경에서 `core.test.mjs`가 깨지던 문제 영구 수정(LF 정규화 및 CRLF 원문 회귀 시험 추가), 젤리 알약 홈과 대비(≥ 4.5:1 · 칩 보조 라벨 `#3a3f45`) · 언어 탭 밑줄 제거 · iOS Safari ≤ 16.3 정규식 호환 · 320px TOPIK 7칸 줄바꿈 · 몽골어 `fxInput` 및 `openApp` 문구 명료화 · 환율 천 단위 소수점 입력 중(`2,450.`) 거짓 오류 제거 · 대체 복사(`execCommand`) 포커스 복원 · 생활비 입력/해제 라이브 리전 정리 · 캐시 버전 `?v=7` 갱신.
- 시각 맹검(GPT `path-study-cost-check-r2-20261206`): 데스크톱 오른쪽 「내 조건」 카드 칩 줄 전체 너비 정렬 반영. 회색 홈 흰 알약 스타일, 대학 요강 원문 상시 노출, 몽골어 화면의 공식 영어 요강 인용은 설계 완료 조건(2·4·5항)에 명시된 필수 요구사항이므로 그대로 유지했다.
- 최종 확인: `core.test.mjs` + 사이트 방문 시험 86/86 통과, `qa/screen.mjs` 320·390·1440px × ko·en·mn 전 시나리오 통과, `행동브라우저검증.mjs` 5/5 통과.
