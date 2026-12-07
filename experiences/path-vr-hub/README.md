# SYNK PATH 일터 실사 VR 로비

공개 주소는 `https://synk.im/path/vr/`이고, 호텔 프런트(`/path/workday/`), 해외영업과 무역(`/path/trade/`), 의료 코디네이터(`/path/medical/`), K-뷰티 어드바이저(`/path/kbeauty/`), 요양보호사 지원 면접(`/path/interview/film/rehearsal.html`) 다섯 체험으로 이어지는 입구입니다.

## 미리 보기

```
node experiences/path-vr-hub/server.mjs --port 4299
```

`http://127.0.0.1:4299/`를 엽니다. `?lang=mn`, `?lang=en`, `?lang=vi`를 붙이면 그 언어로 열리고, 상단 KO, MN, EN, VI 단추로 바꾸면 주소와 다섯 카드 링크, 사전예약 링크에 같은 언어가 이어 붙습니다. 한국어일 때 카드 링크에는 `?lang=`을 붙이지 않습니다.

## 완주 스탬프 여권

각 실사 일터나 면접 연습을 마치면 브라우저 로컬 저장소(`synk-path-vr-stamps`)에 완료 도장이 자동으로 찍히며, 서버로 전송되지 않습니다. 하나 이상 완주하면 1080x1350 PNG 형식의 **내 일터 여권 카드**를 내려받을 수 있습니다.

## 파일

- `index.html`: 한국어 기본 화면, OG 메타, 인라인 스크립트와 스타일 없음
- `copy.mjs`: 한국어, 몽골어, 영어, 베트남어 문구와 링크 도우미
- `passport_card.mjs`: 로컬 완주 도장 집계와 1080x1350 통합 여권 PNG 카드 생성기
- `app.mjs`: 언어 바꾸기, 링크 이어 붙이기, 완주 도장 동기화
- `style.css`: 넓은 화면 2열 4대 일터 + 풀와이드 돌봄 면접 카드, 좁은 화면 1열
- `assets/cards/`: `hotel.webp`, `trade.webp`, `medical.webp`, `kbeauty.webp`, `care.webp`
- `assets/og/`: `og-vr-hub.png`, `og-hotel.png`, `og-trade.png`, `og-medical.png`, `og-kbeauty.png`, `og-care.png`
- `assets/fonts/`: SUIT, InterTight

## 시험

```
node --test experiences/path-vr-hub/tests/vr_hub.test.mjs
```
