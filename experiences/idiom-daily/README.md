# 하루 세 문제 관용구

TOPIK 3~4급을 준비하는 학생이 SNS에서 눌러 들어와 로그인 없이 1분 안에 끝내는 휴대폰 웹 쪽이다(LAB, 2026-12-02 오리진 바퀴).

- 하루 딱 세 문제, 꼴이 셋 다르다: 뜻 고르기, 예문 빈칸에 맞는 관용구 고르기, 글자 그대로 옮긴 말을 보고 진짜 뜻 고르기(둘 중 하나).
- 오늘 문제는 날짜로 정해져 누구에게나 같다. 은행 문제를 다 돌면 처음부터 다시 돈다.
- 틀린 말은 다음 날 첫 문제로, 틀렸던 꼴과 다른 꼴로 다시 나온다(한 날에 하나씩). 여러 날 쉬고 와도 나온다.
- 세 문제를 끝내면 맞힌 수와 상관없이 오늘 도장이 찍힌다(최근 7일 달력). 더 풀기 단추는 없고 「내일 세 문제가 기다려요」로 닫는다.
- 기록은 이 기기의 localStorage에만 둔다. 저장이 막힌 브라우저에서도 풀 수 있다.

| 파일 | 하는 일 |
|---|---|
| `index.html` · `style.css` · `app.js` | 화면. 색과 글꼴은 `experiences/learning-hub`(scrapbook.css 토큰)와 같다 |
| `core.mjs` | 오늘 문제 고르기, 헷갈린 말 다시 내기, 도장 달력, 저장(막힘 포함) |
| `core.test.mjs` | `node --test experiences/idiom-daily/core.test.mjs` |
| `data.json` | `node tools/build-idiom-daily.js`가 `docs/마케팅/LAB_퀴즈은행/은행.json`에서 뽑는다. 손으로 고치지 않는다 |
| `assets/suit-idiom.woff2` | 이 쪽에 나오는 글자만 남긴 SUIT(`node tools/build-idiom-daily.js --fonts`). 화면 글이나 문제를 바꾸면 다시 만든다 |
| `qa/shoot.cjs` | 390×844 휴대폰 화면 그림과 문제마다 꼴 셋의 넘침 · 잘림 · 겹침 셈(`node experiences/idiom-daily/qa/shoot.cjs`) |

## 문제를 늘릴 때

은행에서 「쓸 수 있음」이 늘면 `node tools/build-idiom-daily.js`만 다시 돌린다. `--check`는 지금 data.json이 은행과 같은지만 본다.
「씀」 21개는 은행에 관용구 이름만 있고 보기 · 사전 · 예문 칸이 없어 지금은 빠진다(빌드가 이름과 빠진 칸을 알린다).
빈칸 문제의 오답 관용구는 빌드가 고르고, 그 예문에 그럴듯하게 들어맞는 짝은 빌드 대본의 `AVOID`에 적어 피한다.
