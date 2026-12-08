# SYNK PATH 카페 바리스타 실사 VR

서울 연남동 스페셜티 카페에서 우유 알레르기 오트밀크 디카페인 주문 확인, 점심 피크타임 텀블러 할인 누락과 샷 착오 항의 수습, 단골 손님 원두 분쇄와 선물 포장까지 세 건의 실전 바리스타 응대를 보고 듣고 직접 말하며 먼저 겪어 보는 실사 VR 체험입니다.

## 실행

```bash
node experiences/path-cafe-vr/server.mjs
```

기본 주소는 `http://127.0.0.1:4302/`이며 `--port <번호>`로 바꿀 수 있습니다.

## 구성

- 4인 PULSE 캐스트: 강시우 점장(`M08`), 송미아 손님(`F10`), 이태혁 손님(`M11`), 윤카린 손님(`F12`)
- 실사 클립 16편(`assets/cinema/*.mp4`, `.gitignore`로 저장소 제외, 공개본 `synk.im/path/cafe/`에 포함)
- 6개국어 힌트 모드(`ko`, `mn`, `en`, `vi`, `zh` 간체, `uz` 라틴), 2단 자막, 말하기 도우미, 1080×1350 체험 기록 카드 PNG 저장 및 모바일 바로 공유, 브라우저 로컬 완주 도장(`cafe`)
- 자립형 폰트(`SUIT`, `InterTight`, `DMMono`)와 Three.js 모듈 내장

## 시험

```bash
node --test experiences/path-cafe-vr/tests/cafe_pilot.test.mjs
```
