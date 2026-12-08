# SYNK PATH 인천공항 체크인 실사 VR

인천국제공항 제2여객터미널 체크인 카운터에서 정윤슬 수석 매니저의 오리엔테이션을 받은 뒤 세 명의 승객(강유찬 승객의 보조배터리 안전 분리 및 수하물 무게 조정, 박제이든 승객의 환승 음향 장비 취급주의 태그와 우선 탑승 누락 긴급 수습, 한카일 VIP 승객의 비즈니스 라운지 초대권과 우선 수하물 태그 동시 요청)을 직접 한국어로 말하며 응대하는 실사 VR 체험입니다.

## 로컬 실행

```bash
node experiences/path-airport-vr/server.mjs
```

브라우저에서 `http://127.0.0.1:4304/` 를 엽니다.

## 시험 실행

```bash
node --test experiences/path-airport-vr/tests/airport_pilot.test.mjs
```

## 구성 자산

- 정면 실사 16편: `assets/cinema/*.mp4`
- 인물 포스터 4장 및 3면 벽면 3장: `assets/cinema/*.webp`
- 6개 국어 자막 및 말하기 힌트(한국어, 몽골어, 영어, 베트남어, 중국어 간체, 우즈베크어 라틴): `data/airport_pilot.json`, `src/hint_lang.mjs`
- 1080×1350 체험 기록 카드 저장 및 모바일 바로 공유: `src/record_card.mjs`
