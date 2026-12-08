# SYNK PATH 한국 일터 실사 VR 로비

호텔 프런트, 해외영업과 무역, 의료 코디네이터, K-뷰티 어드바이저, 카페 바리스타, 요양보호사 지원 면접까지 여섯 일터의 실사 체험을 한곳에서 고르고, 브라우저 안 완주 스탬프 여권, 실제 출연진 음성으로 듣는 일터 표현 수첩, 모바일 바로 공유, 박람회 현장 QR 안내까지 제공하는 SYNK PATH 통합 로비입니다.

## 주소

- 로컬 미리보기: `node experiences/path-vr-hub/server.mjs` (`http://127.0.0.1:4299/`)
- 공개 주소: `https://synk.im/path/vr/` (박람회 QR 바로 열기: `https://synk.im/path/vr/?qr=1`)

## 구성

- 6카드 일터 그리드: 호텔(`/path/workday/`), 해외영업과 무역(`/path/trade/`), 의료 코디네이터(`/path/medical/`), K-뷰티 어드바이저(`/path/kbeauty/`), 카페 바리스타(`/path/cafe/`), 요양보호사 지원 면접(`/path/interview/film/rehearsal.html`)
- 완주 스탬프 여권(`passport_card.mjs`): `localStorage` 키 `synk-path-vr-stamps` 기반, 1080×1350 여권 카드 PNG 저장 및 모바일 바로 공유(`share_kit.mjs`), 서버 전송 없음
- 일터 표현 수첩(`phrases_data.mjs`, `phrase_card.mjs`): 6일터 18문장 4개국어 해설, 실제 실사 영상에서 추출한 출연진 원음 MP3 18편(`assets/phrases/*.mp3`), 1080×1350 요약 카드 저장 및 공유
- 박람회 현장 QR(`qr_svg.mjs`): 외부 요청 없는 순수 로컬 QR 인코더, 4개국어 QR 모달과 1080×1350 QR 포스터 PNG 저장
- 7종 소셜 공유 OG 카드(`assets/og/og-*.png`)

## 시험

```bash
node --test experiences/path-vr-hub/tests/vr_hub.test.mjs
```
