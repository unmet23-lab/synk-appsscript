# SYNK PATH 한국 일터 실사 VR 로비

호텔 프런트, 해외영업과 무역, 의료 코디네이터, K-뷰티 어드바이저, 카페 바리스타, IT 스타트업 오피스, 요양보호사 지원 면접까지 일곱 일터의 실사 체험을 한곳에서 고르고, 30초 첫 일터 탐색기, 브라우저 안 완주 스탬프 여권, 0.8배속 듣기와 내 목소리 따라 말하기를 지원하는 일터 표현 수첩, 모바일 바로 공유, 박람회 현장 QR 및 무인 키오스크 모드(`?booth=1`)까지 제공하는 SYNK PATH 통합 로비입니다.

## 주소

- 로컬 미리보기: `node experiences/path-vr-hub/server.mjs` (`http://127.0.0.1:4299/`)
- 공개 주소: `https://synk.im/path/vr/` (현장 QR 바로 열기: `https://synk.im/path/vr/?qr=1`, 박람회 무인 키오스크 모드: `https://synk.im/path/vr/?booth=1`)

## 구성

- 7카드 일터 그리드: 호텔(`/path/workday/`), 해외영업과 무역(`/path/trade/`), 의료 코디네이터(`/path/medical/`), K-뷰티 어드바이저(`/path/kbeauty/`), 카페 바리스타(`/path/cafe/`), IT 스타트업 오피스(`/path/startup/`), 요양보호사 지원 면접(`/path/interview/film/rehearsal.html`)
- 30초 첫 일터 탐색기(`explorer_data.mjs`, `explorer_card.mjs`): 세 가지 질문 선택으로 내 취향과 닮은 첫 일터 두 곳을 바로 열어 보고, QR이 포함된 1080×1350 서울 첫 출근 카드 PNG 저장 및 공유
- 완주 스탬프 여권(`passport_card.mjs`): `localStorage` 키 `synk-path-vr-stamps` 기반, 6대 실사 일터와 면접 완주 기록, 1080×1350 여권 카드 PNG 저장 및 모바일 바로 공유(`share_kit.mjs`), 서버 전송 없음
- 일터 표현 수첩(`phrases_data.mjs`, `phrase_card.mjs`, `shadow_recorder.mjs`): 7일터 21문장 4개국어 해설, 체험 장면 음성 MP3 21편(`assets/phrases/*.mp3`), 0.8배속 느리게 듣기, 기기 메모리 전용 내 목소리 따라 말하기 및 번갈아 비교, 로컬 연습 기록(`synk-path-vr-practiced`)과 1080×1350 요약 카드 저장 및 공유
- 박람회 현장 QR(`qr_svg.mjs`) 및 무인 키오스크 모드(`booth_mode.mjs`): 외부 요청 없는 순수 로컬 QR 인코더, 유휴 대기 화면(6일터 하이라이트 루프와 대형 QR), 다음 손님 자동 초기화
- 8종 소셜 공유 OG 카드(`assets/og/og-*.png`)와 6일터 9:16 숏폼 예고편(`assets/promo/synk-path-vr-6workplaces-9x16.mp4`)

## 시험

```bash
node --test experiences/path-vr-hub/tests/vr_hub.test.mjs
```
