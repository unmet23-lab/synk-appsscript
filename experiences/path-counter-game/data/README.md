# 프런트 데스크와 트레이드 데스크 캠페인 데이터

모바일 세로형 1인칭 직업 체험 게임의 두 직무 대본과 업그레이드 표입니다. 1번 직무는 호텔 프런트(닷새, 손님 15명), 2번 직무는 해외영업과 무역(사흘, 바이어와 사건 9건)입니다. 엔진 코드가 하나도 들어 있지 않은 순수 JSON이라 Godot 4 클라이언트와 나중에 만들 실사 VR(트랙 2)이 같은 파일을 그대로 읽습니다.

| 파일 | 담는 것 |
| --- | --- |
| `hotel_front_campaign.json` | 닷새 치 근무, 날마다 객실 6개와 시재, 손님과 사건 15개. Day 4~5는 3층 이그제큐티브 데스크와 4층 총지배인 승급 |
| `upgrades.json` | 호텔 업그레이드 6종과 3D 장면 변화 |
| `trade_office_campaign.json` | 사흘 치 수출 실무, 날마다 무역 ERP 선적 건 6개와 정산표, 바이어와 사건 9개. Day 3에 3층 해외영업 팀장 승급 |
| `trade_upgrades.json` | 무역 업그레이드 4종 |

호텔 현장 사실의 근거는 `experiences/path-vr/workday/reality/hotel-front.json`, 무역은 `experiences/path-vr/workday/reality/trade-office.json`입니다. 무역의 B/L Draft 대조, 구두 지시 기록, 분할 선적, 인코텀즈, FTA 원산지증명서, 클레임 첫 답장, Free Time과 디머리지, 롤오버 두괄식 보고가 모두 그 자료의 고충과 실수, 생존 대사에서 왔습니다.

## 두 직무가 같은 엔진을 쓰는 방법

무역 캠페인도 호텔과 같은 `kind` 아홉 가지와 같은 지표 키(`satisfaction`, `trust`, `mental`)를 씁니다. 화면에 보이는 이름은 `stats.<키>.label`에서 읽어서, 호텔은 손님 기분, 호텔 믿음, 내 멘탈로, 무역은 바이어 신뢰, 회사 실적, 내 멘탈로 보입니다. 무역의 `rooms`는 ERP 선적 건이고 상태 코드는 일치(VC), 오류(VD), 완료(OC), 불일치(OD), 보류(OOO)로 `statusBadges`가 화면 이름을 바꿉니다.

캠페인 맨 위의 `sidekick`은 옆자리 배역 키(호텔 `minji`, 무역 `lead`)이고, `ui`는 도구 독, 창 제목, 단계 안내, 영수증처럼 직무마다 다른 화면 문구입니다. 비어 있는 키는 호텔 문구를 씁니다. `careerRoadmap`은 타이틀과 승급 카드의 층별 길이고, 배역의 `avatar`는 쪽지와 브리핑 아바타 그림 이름입니다. 객실 코드(VC, VD, OC, OD, OOO), 이중결제, 얼리 체크인, 객실 흡연, 시재 3만 원 차이, 폭언, 오버부킹 2실이 모두 그 자료에서 왔습니다.

## 캠페인 파일 읽는 법

맨 위에는 `stats`(손님 기분, 호텔 믿음, 내 멘탈의 시작값과 범위), `cast`(민지, 박 지배인, 지훈, 하우스키핑 오 반장), `roomStatusCodes`, `tools`가 있고, 본문은 `days` 배열입니다.

날마다 `day`, `floor`, `rankTitle`, `hotelTier`, `shiftLabel`, `lighting`(`morning`, `afternoon`, `night`), `morningBrief`, `rooms`, `cashLedger`, `guests`를 가집니다. `rooms`의 `status`가 PMS 화면의 코드이고, 플레이어가 고른 방의 코드가 손님 결과를 정합니다.

손님은 `kind`로 진행 방식이 갈립니다.

| kind | 카운터에서 만지는 것 | 결과를 고르는 자리 |
| --- | --- | --- |
| `checkin` | 여권, PMS, 인코더, 키 건네기 | `correctRoom`이면 `correctFeedback`, 아니면 고른 방 코드에 맞는 `wrongRoomFeedback`(VD, OC, OD, OOO, 타입이 다르면 `wrong_type`) |
| `pos_conflict` | 여권, 카드 문자, 단말기, 금고 | `choices`의 `tool`이 `pos_cancel`, `cash_box`, `talk_only` |
| `radio_checkin` | 무전기, PMS, 인코더 | `radioDialog`를 먼저 보여 주고 `choices`. `followUp`이 있으면 게임 시계로 `waitMin`분 뒤 방 코드를 바꾸고 키를 굽게 합니다 |
| `revisit_echo` | 손님이 건네는 물건, PMS | 공통 `openingLine` 뒤에 `branchOnFlag` 값으로 `branches.true` 또는 `branches.false`의 대사와 선택지를 씁니다. `openingLineIfFlag`, `minjiLineIfFlag`, `choicesIfFlag`는 그 플래그가 켜져 있을 때 같은 이름의 기본값을 통째로 바꿉니다 |
| `pms_dispute` | PMS 점검 기록 | `inspectionReport`를 보여 주고 `choices` |
| `vip_english` | 체크인과 같음 | `checkin` 규칙에 `languageToggle`과 키를 준 뒤 `replyChoices`가 붙습니다. 대사는 `{ en, ko }`입니다 |
| `cash_audit` | 금고, 정산표 | `auditView`와 `cashLedger.hiddenClue`, 결과는 손님 후기 대신 `shiftLog` |
| `protect_rookie` | 말 | `jihoonLine`, `choices`의 `jihoonAfter` |
| `overbooking_climax` | 현황판, 전화 | `statusBoard`, `radioDialog`, `choices`, 성공하면 `promotion` |

선택지 결과는 모두 같은 모양입니다. `say`는 플레이어 말풍선, `guestLine`과 `guestFace`(`happy`, `angry`, `relieved`, `shocked`)는 손님 반응, `minjiLine`이나 `managerLine`은 옆에서 한마디, `effect`는 지표 변화입니다. `effect` 안의 `rp`는 업그레이드 화폐, `cashDelta`는 금고 실물 변화, `cardCharge`는 카드로 받은 돈입니다. `setFlag`는 다음 날 사건이 읽는 기억이고, `review`는 마감 영수증에 붙는 손님 후기입니다.

키를 제대로 건넨 방은 그 자리에서 `OC`(투숙 중, 방금 입실)로 바뀌어 같은 날 다음 손님에게 다시 빈방으로 보이지 않습니다. `cashLedger.diff`가 있는 날은 근무 시작부터 그 차이가 시재에 잡혀 있고, `ledgerResolved` 선택지로만 0이 됩니다.

손님마다 덧붙일 수 있는 필드도 있습니다. `openingLineIfFlag`, `choicesIfFlag`, `jihoonLineIfFlag`는 앞선 날의 플래그에 따라 첫마디, 선택지, 신입 대사를 통째로 바꾸고, `openingFace`는 첫 표정, `openingNote`는 등장할 때 뜨는 쪽지, `hintBy`는 쪽지를 건네는 배역(옆자리 배역이 손님일 때), `rookieAside`는 신입이 굳어 있는 모습, `giveLabel`은 전달 버튼 글자입니다. 무역 서류는 `passport.fields`(세 번째 칸이 `hi`면 빨갛게), 견적 화면은 `quoteSheet`, 재방문 서류 점검은 분기 안의 `pmsForm`, 현황판은 `statusBoard.title`, `labels`, `unit`, 대안 카드는 `partnerHotel.title`, `costLine`으로 그립니다. 승급 카드의 화자는 `promotion.speakerName`과 `speakerAvatar`입니다.

`patienceLines.at50`과 `at80`은 `patienceSec`의 50%, 80%가 지났을 때 손님이 하는 말이고, `minjiHint`는 민지 쪽지를 눌렀을 때, `valueLesson`은 마감 영수증 맨 아래 한 줄입니다.

### 날을 넘어 이어지는 플래그

| 플래그 | 세우는 곳 | 읽는 곳 |
| --- | --- | --- |
| `thuy_honest_refund` | Day 1 투이 | Day 2 투이 재방문 분기 |
| `thuy_cash_unlogged` | Day 1 투이에게 금고 현금으로 돌려준 경우 | Day 2 투이 대사와 현금 반환 전표 선택지(`choicesIfFlag`), Day 2 `cashLedger.carryOverIfFlag` |
| `jihoon_protected`, `jihoon_hurt` | Day 3 오성택 | Day 5 민지의 첫마디와 지훈 대사(`openingLineIfFlag`, `jihoonLineIfFlag`) |
| `suite_overpromise` | Day 3 오성택 | Day 4 한준호 점검관의 첫마디, 쪽지, 선택지(`choicesIfFlag`) |
| `han_honest_report` | Day 4 한준호 점검관 | Day 5 윤서연 회장의 첫마디와 쪽지 |
| `kang_email_habit` | 무역 Day 1 강태훈 팀장의 구두 지시 | 무역 Day 2 민 대표 재방문 분기 |
| `rachel_claim_pro` | 무역 Day 2 레이첼 클레임 첫 답장 | 무역 Day 3 레이첼 연간 계약의 첫마디와 쪽지 |

승급은 클라이맥스(`overbooking_climax`)가 있는 날마다 따로 기록합니다. 호텔은 Day 3에 3층 당직지배인, Day 5에 4층 총지배인으로 두 번 오르고, 무역은 Day 3에 3층 해외영업 팀장으로 오릅니다. 사흘짜리 옛 호텔 저장을 불러오면 끝 표시를 풀고 Day 4부터 이어집니다.

## 업그레이드 파일 읽는 법

`costRp`, `unlockDay`, 플레이어에게 보일 `pitch`와 `minjiLine`, 게임 규칙을 바꾸는 `effect`, 3D 로비에 얹을 `scene3d`(`anchor`, `change`, `assetKey`)를 가집니다. `unlockDay`는 그날 마감을 마친 뒤부터 살 수 있다는 뜻입니다.

`effect`의 값은 이름 끝을 보고 셋으로 나눠 읽습니다.

| 이름 | 읽는 법 | 예 |
| --- | --- | --- |
| `...Multiplier` | 기본값에 곱합니다. 여러 개를 가지면 서로 곱합니다 | `encodeTimeMultiplier` 0.5는 키 굽는 0.8초를 0.4초로 |
| `...BonusPerGuest` | 손님이 카운터에 설 때마다 지표에 더합니다. 저장을 불러올 때는 다시 더하지 않습니다 | `satisfactionBonusPerGuest` 2는 손님마다 기분 +2 |
| `...FromDay`, `...FromShiftStart` | 숫자가 아니라 날 번호나 켜고 끄는 값입니다 | `assistCheckinFromDay` 3은 Day 3부터 옆자리 |

`hotelLook`처럼 글자로 된 값은 화면 분위기 설명이라 규칙 계산에 쓰지 않습니다. 지훈은 업그레이드를 사지 않아도 Day 3 신입 보호 사건에서 합류해 남은 근무 동안 옆자리에 있고, 사면 근무 시작부터 옆자리에 섭니다(`days[2].jihoonPresence`). 무역에서는 인턴 지훈(`junior_intern_support`)이 같은 규칙을 따릅니다. `art`는 상점 그림, `placedToast`, `joinToast`, `joinedToast`는 산 직후 안내 문구입니다.

## 트랙 2 실사 VR과 나눠 쓰기

두 트랙이 갈라지는 곳은 그리는 방식뿐이라, 대사와 판정과 수치는 이 폴더 하나만 고칩니다.

1. VR 쪽은 이 JSON을 복사하지 않고 경로로 읽습니다. 젤리 3D의 `appearance`(색, 머리, 소품)는 VR에서 실사 배우나 아바타를 고르는 힌트로만 쓰고, 나머지 필드는 그대로 씁니다.
2. `scene3d.anchor`는 장소 이름이라 엔진마다 자기 노드나 오브젝트에 이어 붙입니다. 예를 들어 Godot은 `counter.encoder`를 씬 노드 경로에, VR은 같은 이름의 앵커 오브젝트에 매핑합니다.
3. 필드를 더할 때는 `schemaVersion`을 올리고, 모르는 필드는 무시하도록 두 클라이언트를 만듭니다.

## 문구 규칙

노출 문구에는 가운뎃점(세 가지 모양)과 줄표(세 가지 길이)를 쓰지 않고, 실제 호텔, 숙박 앱, 선사, 물류 회사 상호, 이메일, 전화번호를 넣지 않습니다. 직무 이름도 「해외영업과 무역」처럼 씁니다. 평가나 판정처럼 들리는 낱말 일곱 개도 쓰지 않습니다. 고친 뒤에는 아래 명령으로 다시 확인합니다.

```bash
node experiences/path-counter-game/data/check.js
```

이 점검은 두 캠페인의 날 수와 손님 수, 순서, 업그레이드 값과 그림, 손님마다 인물 그림이 있는지, 정산 내역 합계와 차액, 감사 화면 숫자, 숨은 단서 금액, 현황판 셈과 식, 승급 층과 직함, 플래그를 세우는 곳과 읽는 곳까지 숫자로 맞춰 봅니다.
