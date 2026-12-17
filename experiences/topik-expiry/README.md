# TOPIK 성적 만료일 확인

`https://synk.im/study-abroad/topik-expiry/`의 원본. 발표일 하나로 성적이 끝나는 날과 그 전에 볼 시험을 보이고, 휴대폰 달력에 넣는 파일을 기기 안에서 만든다. 적은 날짜는 주소, 저장소, 요청, 바깥 링크 어디에도 싣지 않는다.

- 셈은 앱의 「내 4급」과 같다: `engine.mjs`가 `school-topik4.mjs`, `keep4-plan.mjs`, `topik-calendar.mjs`를 다시 내보내기만 한다. 여기서 셈을 고치지 않는다.
- 글은 `i18n.mjs` 한 곳에 있고, `index.html`의 한국어 정적 글이 그것과 같은지 시험이 본다.
- 짓기: `node experiences/topik-expiry/build.mjs`(→ `dist/`). 공개 사본은 `tools/사이트방문/공개사본.mjs`에 `dist/`를 원본으로 준다. 시험 달력이 바뀌면 다시 짓고 다시 공개해야 화면에 나온다.
- 시험: `node --test experiences/topik-expiry/topik-expiry.test.mjs`
- 화면 확인: `node experiences/topik-expiry/qa/screen.mjs`(캡처는 `.tmp/topik-expiry-qa/`)
