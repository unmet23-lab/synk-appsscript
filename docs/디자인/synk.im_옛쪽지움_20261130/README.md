# synk.im 옛 쪽 지움 (11-30)

옛 v10 쪽 열두 개와 거기에 딸린 옛 쪽을 synk.im에서 넘김 없이 지웠다. 지금 쪽들이 그 주소를 부르던 자리는 새 쪽으로 옮겼다.

유호님 11-30: 「지금 이 페이지가 남아있는데 예전에 쓰던 페이지 전부 삭제해줘.」(synk.im/path/ 캡처). 넘김을 남길지 여쭌 데 「완전히 지워」.

## 지운 것

| 지운 쪽 | 무엇이었나 |
|---|---|
| `/lab/` · `/en/lab/` | SYNK LAB 소개. K드라마 상황극 1화 장면 재생기와 옛 질문창이 여기에만 있었다 |
| `/shift/` · `/en/shift/` · `/practice/` | SYNK SHIFT 소개와 그리로 넘기던 쪽. 강의 의뢰 칸이 여기 있었다 |
| `/pulse/` · `/en/pulse/` · `/en/pulse/ai/` | SYNK PULSE 소개 |
| `/path/` · `/en/path/` | SYNK PATH 소개 |
| `/atlas/` · `/en/atlas/` | 아틀라스 소개 |
| `/mn/` | 몽골어 회사 소개 |
| `/lab/topik4/` | 11-23에 철수한 TOPIK 4급 온라인 반 |

그 쪽들만 부르던 `assets/v10/` 파일 열다섯 개도 지웠다(drama · lab-stage · learner · path-v12 · pulse-v12 · shift-v12 · shift-lectures · skeleton).

옛 질문창도 지웠다. 엔진 `knowledge-engine.js`, 앱 `app.js` · `en/app.js`, 자료 `knowledge.json` · `en/knowledge.json`은 지운 쪽들에서만 불렸다. 자료에는 사라진 K드라마 1화 체험과 옛 쪽 안내가 「지금 이용」으로 남아 있었다. `llms.txt`의 「Public company notes」 줄도 뺐다. 지금 홈의 묻기 창은 `assets/v12/ask-{ko,en}.json`을 쓴다.

남긴 것: 같은 폴더 아래의 앱과 자료는 지금 쪽들이 쓴다. `/path/app/` · `/path/workday/` · `/path/interview/` · `/path/assets/` · `/pulse/casting/` · `/atlas/0.1.0/` · `/atlas/loader.*`는 그대로다.

## 새 주소

| 옛 주소 | 새 주소 |
|---|---|
| `/lab/` | `/korean/` · `#world` 소식은 `/world/` · `#drama`는 `/classroom/` |
| `/shift/` · `/practice/` | `/ai/` · 의뢰 칸 `#ask`는 `/ai/#ask` |
| `/pulse/` · `/en/pulse/ai/` | `/studio/` |
| `/path/` | `/study-abroad/` |
| `/atlas/` | 홈 옛 `#atlas` 넘김과 회사 노트는 `/founder/`. 홈 바닥 「아틀라스」와 한국어 쪽 「아틀라스 보기」 링크는 뺐다 |
| `/mn/` | 홈 언어 단추 MN은 `/ub/` |

- **AI 강의 쪽 의뢰.** `/shift/#ask`에 있던 구글 문의 양식 단추 셋(AI 특강 · 학교 AI 진로 강의 · 강사 추천)을 `/ai/` 「하는 일」 구역 끝(`#ask`)으로 옮겼다. 첫 화면 「강의 의뢰하기」가 그리로 간다. 양식의 분류 값(`SHIFT · …`)은 회사 서버가 읽으므로 그대로 두고, 미리 채운 인사말에서 「SHIFT」만 뺐다.
- **홈 새 소식.** 지운 쪽이 주인공인 두 줄(10-22 몽골어 회사 소개, 10-30 K드라마 1화 장면 미리 공개)을 뺐다.
- **검색 · LLM 안내.** `sitemap.xml`에서 옛 쪽을 빼고 `/ub/`를 넣었다. `llms.txt`는 링크를 새 쪽으로 바꾸고, 사라진 K드라마 1화 장면 체험을 「지금 이용」에서 뺐다.
- **사이트 점검.** `.github/site-check/check.mjs`에서 지운 `/lab/`을 열던 상황극 점검과 옛 질문창 점검을 거뒀다.
- **남는 앱의 링크.** PATH 하루 일정 쪽 로고(`href="../"`)와 면접 리허설 쪽 링크가 `/path/`로 갔다. 둘 다 `/study-abroad/`로 바꿨다.
- **플랫폼 입구.** AI 강의 목적이 새 탭으로 여는 주소를 `https://synk.im/ai/`로 바꿨다. 원천은 `desktop/renderer/portal-entry-state.mjs` · `desktop/src/portal-navigation.cjs`다. 공개 묶음 `account/dist/platform.js`는 그 한 줄만 바꿨다. 이미 깔린 PC 앱은 다음 판이 나올 때까지 옛 주소를 연다.
- **회사 서버.** 워크스페이스 PULSE 앱의 「영상 제작 문의하기」(`public/pulse-app/views.mjs`의 `PULSE_INQUIRY_URL`)를 `https://synk.im/studio/`로 바꿨다. 회사 이미지 묶음으로 나간다.
- **서울 하루 재확인 작업.** 매일 도는 `tools/크레딧작업/서울하루재확인.js`의 8단계는 `/path/` 예시 하루를 다시 굽는 일이었다. 쪽이 없어졌으니 건너뛰게 바꿨다.

## 바깥에 남은 옛 주소

유호님은 아래를 알려 드린 뒤에도 「그래도 완전히 지움」을 고르셨다. 이 주소들은 404로 간다.

- SNS 프로필 소개 링크 25곳 이상(`docs/마케팅/sns-계정.json`). @synk.mn의 `synk.im/mn/`, 나라별 LAB 계정의 `synk.im/lab/`, SHIFT · PULSE 계정, 링크드인이 있다.
- LAB 유튜브 채널 설명 14곳(`docs/마케팅/온라인마케팅지도/intl-youtube/채널정보_20261019.json`).
- 12-01 PULSE 영어 4화의 끝 화면에 구운 `synk.im/en/pulse`. 캡션 글은 `/en/studio`로 고쳤다.
- 인쇄물 · 보낸 문서: TOPIK4 전단 QR(`/lab/topik4/`), 몽골어 소개 PDF(`/mn/`), 전북 제안서(`/path`), SHIFT 강사소개서와 포트폴리오 목록(`/shift/`).

## 다시 짓기

```
git -c core.autocrlf=false --git-dir=<synk-policy 사본> archive <공개 커밋> | tar -x -C <공개본 사본>
python -X utf8 docs/디자인/synk.im_옛쪽지움_20261130/짓기.py <공개본 사본> <후보 폴더>
```

후보 폴더의 `_지움.txt`가 지울 공개 경로다. 공개는 `node tools/공개.js 올리기 --원본 <후보 폴더> --지움 <경로> …`로 한다.
