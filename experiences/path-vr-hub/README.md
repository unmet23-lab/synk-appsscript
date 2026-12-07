# SYNK PATH 일터 실사 VR 로비

공개 주소는 `https://synk.im/path/vr/`이고, 호텔 프런트(`/path/workday/`), 해외영업과 무역(`/path/trade/`), 의료 코디네이터(`/path/medical/`), 요양보호사 지원 면접(`/path/interview/film/rehearsal.html`) 네 체험으로 이어지는 입구입니다.

## 미리 보기

```
node experiences/path-vr-hub/server.mjs --port 4299
```

`http://127.0.0.1:4299/`를 엽니다. `?lang=mn`, `?lang=en`, `?lang=vi`를 붙이면 그 언어로 열리고, 상단 KO, MN, EN, VI 단추로 바꾸면 주소와 네 카드 링크, 사전예약 링크에 같은 언어가 이어 붙습니다. 한국어일 때 카드 링크에는 `?lang=`을 붙이지 않습니다.

## 파일

- `index.html`: 한국어 기본 화면, 인라인 스크립트와 스타일 없음
- `copy.mjs`: 한국어, 몽골어, 영어, 베트남어 문구와 링크 도우미
- `app.mjs`: 언어 바꾸기와 링크 이어 붙이기
- `style.css`: 넓은 화면 2열, 좁은 화면 1열
- `assets/cards/hotel.webp`, `assets/cards/trade.webp`, `assets/cards/medical.webp`, `assets/cards/care.webp`: 카드 그림(그림이 없어도 카드 바탕 그라데이션이 남습니다)
- `assets/fonts/`: SUIT, InterTight

## 시험

```
node --test experiences/path-vr-hub/tests/vr_hub.test.mjs
```
