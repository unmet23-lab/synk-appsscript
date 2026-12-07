# SYNK PATH K-뷰티 어드바이저 실사 VR

서울 성수 K-뷰티 플래그십 스토어 카운터에서 점장과 손님 세 명을 실사 영상으로 맞이하며 성분 대조, 항의 수습, 단골 선물 세트 주문 응대를 직접 경험하는 자립형 웹 VR 체험입니다.

## 로컬 실행

```bash
node experiences/path-kbeauty-vr/server.mjs --port 4301
```

브라우저에서 `http://127.0.0.1:4301/`을 열면 실행됩니다.

## 단위 시험

```bash
node --test experiences/path-kbeauty-vr/tests/kbeauty_pilot.test.mjs
```

## 구성

- `index.html`, `style.css`: 딥 플럼 에스프레소와 로즈골드 톤의 자립형 화면
- `data/kbeauty_pilot.json`: 4인 캐스트(한세린 점장, 최윤슬 손님, 김노아 손님, 박소이 손님), 16편 실사 클립, 4개국 언어 힌트, 3건 실전 케이스
- `src/kbeauty_state.mjs`, `src/kbeauty_ui.mjs`, `src/kbeauty_stage.mjs`, `src/hint_lang.mjs`, `src/record_card.mjs`, `src/sfx_vr.mjs`, `src/voice_mic.mjs`, `src/app.mjs`
- 공개 경로: `https://synk.im/path/kbeauty/`
