# SYNK PATH IT 스타트업 오피스 실사 VR

서울 성수 IT 스타트업 오피스에서 오전 스탠드업 API와 다국어 시안 확인, 배포 30분 전 모바일 결제 중복 클릭 오류 차단과 핫픽스 합의, 다음 주 목요일 파트너 시연 준비 확정까지 세 건의 실전 협업을 보고 듣고 직접 말하며 먼저 겪어 보는 실사 VR 체험입니다.

## 실행

```bash
node experiences/path-startup-vr/server.mjs
```

기본 주소는 `http://127.0.0.1:4303/`이며 `--port <번호>`로 바꿀 수 있습니다.

## 구성

- PULSE 캐스트: 이도하 테크 리드(`M14`), 박레아 디자이너(`F13`), 김재윤 QA(`M09`), 한보니 PM(`F15`)
- 실사 클립 16편(`assets/cinema/*.mp4`, `.gitignore`로 저장소 제외, 공개본 `synk.im/path/startup/`에 포함)
- 6개국어 힌트 모드(`ko`, `mn`, `en`, `vi`, `zh` 간체, `uz` 라틴), 2단 자막, 말하기 도우미, 1080×1350 체험 기록 카드 PNG 저장 및 모바일 바로 공유, 브라우저 로컬 완주 도장(`startup`)
- 자립형 폰트(`SUIT`, `InterTight`, `DMMono`)와 Three.js 모듈 내장

## 시험

```bash
node --test experiences/path-startup-vr/tests/startup_pilot.test.mjs
```
