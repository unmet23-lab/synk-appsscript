# SYNK PATH 한국 일터 실사 VR 로비

호텔 프런트, 해외영업과 무역, 의료 코디네이터, K-뷰티 어드바이저, 카페 바리스타, IT 스타트업 오피스, 인천공항 체크인, 요양보호사 지원 면접까지 여덟 일터의 실사 체험을 대칭 4×2 그리드 한곳에서 고르고, 30초 첫 일터 탐색기, 브라우저 안 7종 완주 스탬프 여권, 24문장 연속 듣기와 블라인드 듣기 퀴즈 및 0.8배속 따라 말하기를 지원하는 일터 표현 수첩, 박람회와 어학당 현장 키트(A4 포스터, 미니 QR 카드, 키오스크 주소 생성기), 무인 키오스크 모드(`?booth=1`), 오늘의 5분 출근 미션과 7일 연속 출근 카드, 어학당과 대학 교실 수업 패킷까지 한국어, 몽골어, 영어, 베트남어, 중국어, 우즈베크어 6개국어로 제공하는 SYNK PATH 통합 로비입니다.

## 주소

- 로컬 미리보기: `node experiences/path-vr-hub/server.mjs` (`http://127.0.0.1:4299/`)
- 공개 주소: `https://synk.im/path/vr/` (현장 QR 바로 열기: `https://synk.im/path/vr/?qr=1`, 박람회 무인 키오스크 모드: `https://synk.im/path/vr/?booth=1`)

## 구성

- 8카드 대칭 일터 그리드: 호텔(`/path/workday/`), 해외영업과 무역(`/path/trade/`), 의료 코디네이터(`/path/medical/`), K-뷰티 어드바이저(`/path/kbeauty/`), 카페 바리스타(`/path/cafe/`), IT 스타트업 오피스(`/path/startup/`), 인천공항 체크인(`/path/airport/`), 요양보호사 지원 면접(`/path/interview/film/rehearsal.html`)
- 30초 첫 일터 탐색기(`explorer_data.mjs`, `explorer_card.mjs`): 세 가지 질문 선택으로 내 취향과 닮은 첫 일터 두 곳을 바로 열어 보고, QR이 포함된 1080×1350 서울 첫 출근 카드 PNG 저장 및 공유
- 완주 스탬프 여권(`passport_card.mjs`): `localStorage` 키 `synk-path-vr-stamps` 기반, 7대 실사 일터와 면접 완주 기록, 1080×1350 여권 카드 PNG 저장 및 모바일 바로 공유(`share_kit.mjs`), 서버 전송 없음
- 일터 표현 수첩(`phrases_data.mjs`, `phrase_card.mjs`, `shadow_recorder.mjs`, `phrase_quiz.mjs`): 8일터 24문장 6개국어 해설, 체험 장면 음성 MP3 24편(`assets/phrases/*.mp3`), 연속 듣기, 자막 없는 블라인드 듣기 퀴즈, 0.8배속 느리게 듣기, 기기 메모리 전용 내 목소리 따라 말하기 및 번갈아 비교, 로컬 연습 기록(`synk-path-vr-practiced`)과 1080×1350 요약 카드 저장 및 공유
- 박람회와 어학당 현장 키트(`expo_kit.mjs`, `qr_svg.mjs`, `booth_mode.mjs`): 오프라인 A4 스탠드 포스터(1240×1754 PNG), 포켓 미니 QR 초대 카드(1050×600 PNG), 언어와 대기 시간을 고르는 키오스크 주소 생성기, 유휴 대기 화면(7일터 하이라이트 루프와 대형 QR), 다음 손님 자동 초기화
- 오늘의 5분 출근 미션(`daily_mission.mjs`): 날짜마다 일곱 실사 일터를 차례로 돌며 표현 3문장 따라 말하기, 블라인드 듣기 3문항, 오늘의 일터 체험 세 단계를 표현 수첩, 퀴즈, 여권 도장과 자동으로 이어 채우고, `localStorage` 키 `synk-path-vr-daily`에 7일 연속 출근 달력을 남기며 1080×1350 출근 인증 카드 PNG 저장 및 공유(서버 전송 없음, 다음 손님 초기화 때 함께 비움)
- 어학당과 대학 교실 수업 패킷(`classroom_kit.mjs`): 4주 커리큘럼(호텔과 카페, K-뷰티와 국제진료실, 무역과 IT 스타트업, 인천공항과 돌봄 면접)으로 24문장을 모두 다루며, 큰 화면 발표 모드(원어민 음성 1.0배속과 0.8배속, 번역 보이기, 좌우 화살표와 Space와 Esc, 학생 스캔용 일터 QR)와 잉크를 아끼는 흰 바탕 A4 과제 워크시트(1240×1754 PNG, 일터 QR 2개) 제공, 상단 `기관 안내`는 `/path/partners/`로 이어짐
- 캔버스 글줄 도우미(`canvas_text.mjs`): 모든 PNG 생성기가 함께 쓰며 띄어쓰기 없는 중국어도 글자 사이에서 줄을 바꿔 카드 밖으로 넘치지 않음
- 9종 소셜 공유 OG 카드(`assets/og/og-*.png`), 4개국어 9:16 릴스 시리즈(`assets/promo/synk-path-vr-reels-{ko,mn,en,vi}.mp4`), 16:9 박람회 TV 예고편(`assets/promo/synk-path-vr-expo-16x9.mp4`)

## 시험

```bash
node --test experiences/path-vr-hub/tests/vr_hub.test.mjs
```
