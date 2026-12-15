# EXPERIENCE: 주말 VR 우주 정거장 팝업 「궤도 04」 최소 판(WebXR·LAN WebSocket·윤슬 관제·진행자 제어)

- 상태: 보류
- 부서: CONTENTS
- 크기: 큼
- 차례: 35
- 만든날: 2026-12-15
- 결과:
- 검수:
- 유호님:

## 한 문장

주말 VR 우주 정거장 팝업 「궤도 04」의 2~4인 좌석형 WebXR 협동 미션, 로컬 LAN WebSocket 서버, PULSE F08 윤슬 관제사 브리핑, 진행자 제어판, 대기 줄 AR과 만 14세 미만 차단 질문지를 실제 실행 가능한 최소 판으로 구현한다.

## 근거

- 상위 기획·설계 정본: `docs/오리진/EXPERIENCE_첫상품_20261215.md`, `docs/오리진/EXPERIENCE/주말_우주정거장_팝업_설계_20261215.md`, `docs/오리진/EXPERIENCE/원문대조표_20261215.md`
- 기존 재활용 엔진: `experiences/synk-park/src/park.mjs`의 WebXR(`immersive-vr`, `hand-tracking`), 멀미 완화(`vrComfort` 35~75cm 이탈 검은 막, 30도 스냅턴 0.16초 `BLINK`), 3D 캔버스 패널+레이캐스트 패턴
- 원문 확인 근거: Fever·Smithsonian Starstruck 맨체스터 7주 팝업(£20/40분), Ocean of Air 런던 전시(판매율 89%, 시간당 36명), Space Explorers 후기 2,056개(장비·혼잡 불만), Zero Latency(98㎡ 30분 8명)

## 참고할 최고 사례

- Space Explorers: THE INFINITE 우주 유영 몰입 구조와 혼잡·장비 오류 회피 설계
- Zero Latency VR의 0.02%대 멀미 통제와 좌석형 재해석
- `experiences/synk-park/src/park.mjs` 실측 WebXR·멀미 완화 엔진 및 `DESIGN.md` 바닥선

## 만들 것

- `experiences/exp-orbit04/server.mjs` 및 `src/orbit-room.mjs`: 외부 의존 없는 로컬 HTTP + WebSocket(RFC 6455) 서버(자체 서명 로컬 HTTPS/WSS 실행 옵션 포함), 2·3·4인 역할별 비대칭 단서 분배, 1단계 6P3 차단기(오류 시 30초 지연+배치 셔플)+산소실 확인 밸브, 2단계 3축 도킹 동기화, 3단계 4자리 퍼즐 암호 서버 검증·90초 카운트다운·전원 2.0초 이내 동시 스위치 판정, 진행자 1버튼 전체 즉시 중단(검은 막 신호) 및 3단계 힌트 송출
- `experiences/exp-orbit04/public/`: WebXR + 멀미 완화(`veil`·30도 스냅턴) 우주 정거장 4구역 체험 뷰(데스크톱 2~4인 멀티 탭 시연 지원), PULSE `F08 윤슬` 확정 대사 관제 HUD, 진행자 태블릿 클라이언트 제어판(방 생성·인원 배정·단계 감시·힌트·즉시 중단·종이 대체 카드), 대기 줄 WebAR 안내 페이지, 만 14세 미만 선택 시 제출을 차단하는 직후 익명 질문지
- `tests/exp-orbit04.test.mjs`: WebSocket 핸드셰이크·방 동기화·2/3/4인 단서 배분·6P3 30초 지연/셔플·4자리 암호 검증·2.0초 동시 스위치 판정·전체 즉시 중단·만 14세 미만 질문지 차단 자동 시험

## 하지 않을 것

- 외부 대관·장비 계약, 티켓 예매·결제 실운영 개시, Quest 3 현장 실기 없이 무검증 판매 개시
- 걸어 다니는 프리로밍 이동(좌석형으로 고정)

## 완료 조건

- `node --test tests/exp-orbit04.test.mjs` 전 항목 통과
- 로컬 HTTP 서버(`http://127.0.0.1:<포트>/`)에서 2~4인 멀티 탭 + 진행자 제어판 실시간 동기화, 1440px·390px 실사 화면 및 콘솔 오류 0건 확인
- 로컬 자체 서명 HTTPS/WSS 기동 검증 스크립트 통과(Quest 3 LAN 보안 컨텍스트 준비)
- 핵심 백엔드·WebSocket 동기화(아스트라·Fable 5.2·카본) 및 손님 화면(카본·Fable 5.2) 교차 검수 통과

## 재는 값

- 자동 시험 통과율 100%, 4인 동시 스위치 2.0초 판정 오차 50ms 이내, 즉시 중단 신호 전 기기 도달 200ms 이내, 브라우저 콘솔 오류 0건

## 기록

- 2026-12-15 08:42 네온(오리진): 설계중 — 새로 만듦
- 2026-12-15 08:45 네온(오리진): 보류 — 글: 판 밖에서 만든다: 주말 VR 우주 정거장 팝업 궤도 04 최소 판(experiences/exp-orbit04/)
- 2026-12-15 12:52 네온(오리진): 적음 — 주말 VR 우주 정거장 팝업 「궤도 04」 최소 판 + 시네마틱 비주얼(PULSE F08 윤슬 실사 포트레이트·4구역 실사 뷰포트·Suno BGM)·node:sqlite WAL 저장소 구현 및 검증 완료: 자동 시험 56/56 통과, Windows 동시 쓰기 10회 연속 실패 0건, 로컬 HTTPS/WSS TLSv1.3 즉시 중단 0.8ms, 1440px·390px·AR 실사 콘솔 오류 0건, 화면(exp-orbit04-ui-r2 Fable 5.2 P0·P1 0건)·핵심 백엔드(exp-orbit04-be-final-r5 아스트라 xhigh 지적 0건, 배포 조건 충족) 통과.
