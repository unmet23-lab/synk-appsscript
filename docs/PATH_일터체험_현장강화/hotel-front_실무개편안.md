# 호텔 프런트 실무 개편안

2026-12-06 현장 데이터(`experiences/path-vr/workday/reality/hotel-front.json`)를 근거로, 지금 장면표(`experiences/path-vr/workday/jobs/hotel-front/job.json`)의 다섯 장면을 어떻게 고치면 현장에 더 가까워지는지 정리했어요. 지금 장면표는 클로드 세션이 다루고 있어서 이 문서는 고칠 내용만 담고, 장면표 파일은 건드리지 않았어요. 아래 JSON 샘플 네 개는 지금 엔진 규격(`engine/job-schema.mjs`)을 그대로 따르고, `tests/path-workday-reality.test.mjs`가 지금 장면표에 하나씩 끼워 `validateJob`으로 검사해요.

## 1. 지금 다섯 장면의 한계

| 장면 | 지금 잘하고 있는 것 | 현장 데이터와 견줘 비어 있는 것 |
| --- | --- | --- |
| 1. 출근과 인계(`arrival`) | 밤 근무자의 인계를 듣고 묻기, 체크아웃과 체크인 객실 수, 러시 요청 | 객실 상태 코드(VC, VD, OC, OOO)를 읽는 일이 없어요. 공고의 21%가 PMS를 이름까지 적고, 신입 실수 셋째가 상태 코드 오독인데 체험에서는 한 번도 화면을 읽지 않아요. |
| 2. 아침 체크아웃(`checkout`) | 미니바 요금 오류 찾기, 공항버스 시간표, 영어로 짐 보관 안내 | 돈이 오가는 장면이 미니바 하나뿐이에요. 신입 실수 첫째와 둘째(가승인을 완결제로 누름, OTA 선결제 예약의 이중 결제)가 빠져 있어요. 공고의 33%가 결제와 보증금, 40%가 OTA를 적었어요. |
| 3. 이른 체크인(`checkin`) | 비슷한 이름의 예약 고르기, 얼리 체크인과 트윈 대안, 레지카드 고치기 | 예약이 어느 채널에서 왔고 이미 돈을 냈는지 읽는 일이 없어요. 보증금을 어떤 방식으로 받는지도 묻지 않아요. |
| 4. 로비의 부탁과 전화(`afternoon`) | 정비 지연 사과, 가족이라는 방문객에게 방 번호 지키기, 소음 객실 찾기, 욕설 전화 넘기기 | 컴플레인 응대는 좋지만 「내가 줄 수 있는 보상의 선」이 없어요. 현장에서 가장 흔한 규정 충돌(객실 흡연, 무료 업그레이드 강요, 조식 포함 우기기)도 빠져 있어요. |
| 5. 교대 인계(`shift-end`) | 외국 손님 말 옮기기, 로그북 읽기, 저녁 근무자에게 보고 | 공고의 64%가 교대와 야간을 적었는데 밤 근무의 핵심인 빌링 정리와 시재 맞추기가 없어요. 신입 실수 다섯째(시재 불일치로 퇴근 못 함)를 겪어 볼 자리가 없어요. |

## 2. 현장 데이터로 다시 짠 다섯 장면

장면마다 9분을 넘기지 않는 규칙(`scene.minutes <= 9`)과 지금 장면표의 장점(개인정보 보호, 욕설 넘기기, 외국 손님 말 옮기기)을 그대로 두고, 빈 곳을 채웠어요.

| 새 장면 | 무엇을 겪나 | 쓰는 걸음 | 현장 근거 | 샘플 |
| --- | --- | --- | --- | --- |
| 1. 출근, 인계, 객실 상태 읽기 | 밤 근무자 인계를 듣고, PMS 화면에서 지금 줄 수 있는 방(VC)을 골라 첫 손님을 배정해요. | `line`, `say`(인계 갈림길은 지금 것 유지), `work`(screen) | PMS 21%, 신입 실수 「상태 코드 오독」 | ① |
| 2. 체크아웃과 이중 결제 클레임 | 미니바 오류(지금 것)에 이어, 밤사이 객실료가 두 번 결제됐다는 손님의 항의를 결제 내역에서 찾아 사과하고 환불을 안내해요. | `work`(screen), `say` | 결제, 보증금 33%, OTA 40%, 신입 실수 「가승인과 완결제」, 「선결제 이중 결제」 | ② |
| 3. 체크인 러시 | 동명이인 예약과 얼리 체크인(지금 것)을 지키고, 예약 상세에서 선결제 여부를 읽어 보증금만 가승인으로 받게 해요. 체크인이 몰리는 시간이라 화면 위에 「대기 손님 6명」 같은 시간 압박 표시를 둘 수 있어요(엔진 확장 제안, 3절). | `work`(screen), `say` | 피크 타임 실수 공포 | ②의 결제 표를 체크인 판으로 바꿔 씀 |
| 4. 규정과 부딪치는 손님, 보상의 선 | 객실 흡연 정비 비용과 「돈 낼 테니 피우겠다」, 무료 업그레이드와 환불 요구를 보상 권한표로 가려 내 몫만 하고 지배인에게 넘겨요. 개인정보와 욕설 넘기기는 지금 것을 그대로 둬요. | `line`, `say`, `work`(paper) | 클레임 81%, 신입 실수 「권한 밖 보상 약속」, 진상 사례 패턴 | ③ |
| 5. 밤 근무, 빌링 정리, 시재 인계 | 새벽에 폴리오에 빠진 요금을 찾고, 시재가 5만 원 모자란 것을 숨기지 않고 아침 근무자에게 인계해요. 외국 손님 말 옮기기(`relay`)와 마지막 보고(`report`)는 지금 것을 이어 써요. | `work`(screen, paper), `say` | 교대와 야간 64%, 새벽 300여 객실 빌링, 신입 실수 「시재 불일치」 | ④ |

## 3. 엔진을 고치지 않고 할 수 있는 것과, 나중에 붙일 확장

지금 엔진만으로 되는 것:

- 객실 상태, 결제 내역, 보상 권한표, 시재 정산표는 모두 `work` 걸음의 `tool.rows`로 그려져요. 틀린 고름에는 `retry: true`를 주면 선배가 설명한 뒤 같은 화면으로 돌아와요.
- 보상 권한의 선은 `work`의 보기로 가르쳐요. 「내가 바로 해 줄 수 있는 것」을 고르게 하고, 넘는 보기는 선배나 지배인의 말로 바로잡아요.
- 돈 이야기를 손님에게 전하는 연습은 `say`(예시 문장과 차례 이름)로 남겨요. 기록지에는 「이중 결제를 사과하고 환불을 안내하는 차례」처럼 일어난 일만 적혀요.

나중에 엔진에 붙일 수 있는 선택적 확장(지금 샘플에는 넣지 않았어요):

- **시간 압박 표시**: `work`나 `say`에 `pressure: { label: "대기 손님", value: "6명" }` 같은 칸을 두고 화면 위에 작게 보이기만 해요. 시간을 재거나 기록에 성적처럼 남기지 않아요.
- **보상 권한 선 안내**: `notes`에 보상 단계표를 두고, `work`의 `tool.note`로 「4단계 이상은 지배인 승인」을 늘 보이게 해요. 이건 지금 엔진으로도 되고, 장면을 넘어 계속 보이게 하려면 HUD 쪽 확장이 필요해요.

## 4. 바로 붙일 수 있는 JSON 샘플

샘플마다 `addCast`(장면표의 `cast`에 합칠 새 인물)와 `scene`(장면 하나)을 둬요. 지금 장면표의 `scenes` 배열에 끼우거나 기존 장면의 `steps`에 옮겨 붙이면 돼요. 영상(`clip`)은 적지 않았어요. 영상이 없으면 엔진은 사진과 자막으로 걸음을 보여 줘요.

### ① PMS 객실 상태 코드를 읽고 방 배정하기

```json
{
  "addCast": {
    "seoyeon": { "name": "박서연 손님", "role": "디럭스 더블 예약 체크인" }
  },
  "scene": {
    "id": "room-status",
    "title": "객실 상태 읽기",
    "minutes": 3,
    "place": "front",
    "steps": [
      {
        "type": "line", "who": "senior",
        "text": "체크인 손님이 오셨어요. 방을 주기 전에 PMS 화면에서 상태 코드부터 같이 봐요.",
        "hint": {
          "mn": "Бүртгүүлэх зочин ирлээ. Өрөө өгөхөөсөө өмнө PMS дэлгэц дээрээс өрөөний төлөвийн кодыг хамт харъя.",
          "vi": "Có khách đến nhận phòng rồi. Trước khi giao phòng, mình cùng xem mã trạng thái phòng trên màn hình PMS nhé.",
          "en": "A guest is here to check in. Before giving a room, let's look at the status codes on the PMS screen together."
        }
      },
      {
        "type": "line", "who": "seoyeon",
        "text": "예약한 박서연이에요. 디럭스 더블이요.",
        "hint": {
          "mn": "Би захиалга өгсөн Пак Сөён байна. Делюкс дабл өрөө.",
          "vi": "Tôi là Park Seo-yeon, đã đặt phòng. Phòng Deluxe Double.",
          "en": "I'm Park Seo-yeon, I have a reservation. A deluxe double."
        }
      },
      {
        "type": "work", "id": "room-assign",
        "record": "PMS 화면에서 줄 수 있는 방을 고르는 차례",
        "prompt": "지금 손님에게 바로 줄 수 있는 방을 골라요.",
        "hint": {
          "mn": "Одоо зочинд шууд өгч болох өрөөг сонго. (VC – сул, цэвэрлэгээ дууссан; VD – сул, цэвэрлээгүй; OC – зочинтой; OOO – засвартай, зарахгүй.)",
          "vi": "Hãy chọn phòng có thể giao ngay cho khách. (VC – trống, đã dọn; VD – trống, chưa dọn; OC – có khách; OOO – đang sửa, không bán.)",
          "en": "Pick the room you can give the guest right now. (VC – vacant, clean; VD – vacant, not cleaned; OC – occupied; OOO – out of order, not for sale.)"
        },
        "tool": {
          "kind": "screen",
          "title": "PMS 객실 현황, 15층 디럭스 더블",
          "rows": [
            ["1508호", "VD, 빈 방이고 정비 전"],
            ["1510호", "OC, 손님이 묵는 중이고 정비 끝"],
            ["1512호", "VC, 빈 방이고 정비 끝"],
            ["1514호", "OOO, 욕실 배관 수리 중"]
          ],
          "note": "V는 빈 방, O는 손님이 있는 방, C는 정비 끝, D는 정비 전이에요."
        },
        "options": [
          {
            "id": "r1508", "label": "1508호", "retry": true,
            "hint": { "mn": "1508 тоот", "vi": "Phòng 1508", "en": "Room 1508" },
            "then": [
              {
                "type": "line", "who": "senior",
                "text": "1508호는 VD예요. 비어 있어도 아직 청소 전이라 손님을 들이면 안 돼요. 다시 봐요.",
                "hint": {
                  "mn": "1508 тоот VD байна. Сул ч гэсэн цэвэрлээгүй учраас зочин оруулж болохгүй. Дахиад хараарай.",
                  "vi": "Phòng 1508 là VD. Dù trống nhưng chưa dọn nên không thể cho khách vào. Xem lại nhé.",
                  "en": "1508 is VD. It's empty but not cleaned yet, so we can't put a guest in it. Look again."
                }
              }
            ]
          },
          {
            "id": "r1510", "label": "1510호", "retry": true,
            "hint": { "mn": "1510 тоот", "vi": "Phòng 1510", "en": "Room 1510" },
            "then": [
              {
                "type": "line", "who": "senior",
                "text": "1510호는 OC예요. 다른 손님이 묵고 있는 방이라 키를 만들면 큰일 나요. 다시 봐요.",
                "hint": {
                  "mn": "1510 тоот OC байна. Өөр зочин байрлаж байгаа өрөө учраас түлхүүр хийвэл том асуудал болно. Дахиад хараарай.",
                  "vi": "Phòng 1510 là OC. Đó là phòng đang có khách khác ở, làm thẻ phòng đó là chuyện lớn đấy. Xem lại nhé.",
                  "en": "1510 is OC. Another guest is staying there, so making a key for it would be serious. Look again."
                }
              }
            ]
          },
          {
            "id": "r1512", "label": "1512호",
            "hint": { "mn": "1512 тоот", "vi": "Phòng 1512", "en": "Room 1512" },
            "then": [
              {
                "type": "line", "who": "senior",
                "text": "맞아요, VC만 바로 줄 수 있어요. 키 만들기 전에 방 번호와 코드를 한 번 더 소리 내어 읽어요.",
                "hint": {
                  "mn": "Зөв, зөвхөн VC өрөөг шууд өгч болно. Түлхүүр хийхээсээ өмнө өрөөний дугаар, кодыг дахин нэг чанга уншаарай.",
                  "vi": "Đúng rồi, chỉ phòng VC mới giao ngay được. Trước khi làm thẻ, hãy đọc to số phòng và mã thêm một lần nữa.",
                  "en": "Right, only a VC room can be given right away. Before making the key, read the room number and code out loud once more."
                }
              }
            ]
          },
          {
            "id": "r1514", "label": "1514호", "retry": true,
            "hint": { "mn": "1514 тоот", "vi": "Phòng 1514", "en": "Room 1514" },
            "then": [
              {
                "type": "line", "who": "senior",
                "text": "1514호는 OOO예요. 수리 중이라 아예 팔지 않는 방이에요. 다시 봐요.",
                "hint": {
                  "mn": "1514 тоот OOO байна. Засвартай учраас огт зардаггүй өрөө. Дахиад хараарай.",
                  "vi": "Phòng 1514 là OOO. Phòng đang sửa nên hoàn toàn không bán. Xem lại nhé.",
                  "en": "1514 is OOO. It's under repair, so it isn't sold at all. Look again."
                }
              }
            ]
          }
        ]
      },
      {
        "type": "say", "id": "assign-tell",
        "prompt": "손님께 객실 번호와 엘리베이터 위치를 안내해요.",
        "example": "박서연 고객님, 1512호로 준비해 드렸습니다. 엘리베이터는 오른쪽에 있습니다. 편히 쉬십시오.",
        "record": "배정한 객실을 안내하는 차례",
        "hint": {
          "mn": "Зочинд өрөөний дугаар болон лифтний байршлыг тайлбарла.",
          "vi": "Hãy báo cho khách số phòng và vị trí thang máy.",
          "en": "Tell the guest the room number and where the elevator is."
        }
      }
    ]
  }
}
```

### ② OTA 선결제 예약의 이중 결제 클레임

```json
{
  "addCast": {
    "chen": { "name": "천웨이 손님", "role": "1403호, 판매 채널 예약" }
  },
  "scene": {
    "id": "double-billing",
    "title": "두 번 결제된 방값",
    "minutes": 4,
    "place": "front-checkout",
    "steps": [
      {
        "type": "line", "who": "chen",
        "text": "카드 문자 좀 보세요. 앱에서 이미 방값을 냈는데, 어젯밤에 여기서 또 빠져나갔어요.",
        "hint": {
          "mn": "Картын мессежийг хараач. Би аппаар өрөөний төлбөрөө аль хэдийн төлсөн, гэтэл өчигдөр орой эндээс дахиад суутгагдсан байна.",
          "vi": "Xem tin nhắn thẻ của tôi đi. Tôi đã trả tiền phòng trên ứng dụng rồi, vậy mà tối qua ở đây lại trừ tiền thêm lần nữa.",
          "en": "Look at this card message. I already paid for the room in the app, but last night it was charged again here."
        }
      },
      {
        "type": "work", "id": "billing-find",
        "record": "결제 내역에서 두 번 받은 돈을 찾는 차례",
        "prompt": "손님 말이 맞는지 결제 내역에서 찾아요. 두 번 받은 돈은 무엇인가요?",
        "hint": {
          "mn": "Зочны хэлсэн үнэн эсэхийг төлбөрийн түүхээс шалга. Хоёр удаа авсан мөнгө аль нь вэ? (Сувгаар урьдчилан төлсөн 189,000; өчигдөр 23:10-д энд бүрэн төлбөрөөр 189,000; барьцаа 100,000 – түр баталгаажуулалт.)",
          "vi": "Hãy xem lịch sử thanh toán để biết khách nói đúng không. Khoản nào bị thu hai lần? (Kênh bán đã thu trước 189.000; tối qua 23:10 thu đứt tại đây 189.000; tiền cọc 100.000 – chỉ tạm giữ.)",
          "en": "Check the payment history to see if the guest is right. Which money was taken twice? (Prepaid via the channel 189,000; charged here as a sale at 23:10 last night 189,000; deposit 100,000 – pre-authorization only.)"
        },
        "tool": {
          "kind": "screen",
          "title": "결제 내역, 1403호",
          "rows": [
            ["판매 채널 결제", "189,000원, 선결제(Pre-paid), 예약할 때"],
            ["프런트 결제", "189,000원, 완결제(Sale), 어젯밤 23시 10분"],
            ["보증금", "100,000원, 가승인, 체크아웃 때 풀림"]
          ],
          "note": "가승인은 카드 한도만 묶어 두고 돈은 빠져나가지 않아요."
        },
        "options": [
          {
            "id": "room-twice", "label": "객실료 189,000원",
            "hint": { "mn": "Өрөөний төлбөр 189,000 вон", "vi": "Tiền phòng 189.000 won", "en": "The room charge, 189,000 won" },
            "then": [
              {
                "type": "line", "who": "senior",
                "text": "맞아요. 선결제 예약인데 밤에 객실료를 완결제로 또 받았어요. 오늘 안에 취소하면 바로 풀 수 있어요.",
                "hint": {
                  "mn": "Зөв. Урьдчилан төлсөн захиалга байхад шөнө өрөөний төлбөрийг дахиад бүрэн төлбөрөөр авсан байна. Өнөөдөртөө цуцалбал шууд буцаана.",
                  "vi": "Đúng vậy. Đặt phòng đã trả trước mà tối qua lại thu đứt tiền phòng thêm lần nữa. Hủy trong hôm nay thì hoàn ngay được.",
                  "en": "Right. It was a prepaid booking, but the room was charged again as a sale last night. If we void it today, it's released right away."
                }
              }
            ]
          },
          {
            "id": "deposit", "label": "보증금 100,000원", "retry": true,
            "hint": { "mn": "Барьцаа 100,000 вон", "vi": "Tiền cọc 100.000 won", "en": "The deposit, 100,000 won" },
            "then": [
              {
                "type": "line", "who": "senior",
                "text": "보증금은 가승인이라 돈이 빠져나간 게 아니에요. 한도만 잠시 잡혀 있어요. 다시 봐요.",
                "hint": {
                  "mn": "Барьцаа нь түр баталгаажуулалт учраас мөнгө суутгагдаагүй. Зөвхөн хязгаар нь түр хаагдсан. Дахиад хараарай.",
                  "vi": "Tiền cọc chỉ là tạm giữ nên tiền chưa bị trừ. Chỉ hạn mức bị giữ tạm thôi. Xem lại nhé.",
                  "en": "The deposit is a pre-authorization, so no money left the card. Only the limit is held. Look again."
                }
              }
            ]
          },
          {
            "id": "none", "label": "두 번 받은 돈은 없다", "retry": true,
            "hint": { "mn": "Хоёр удаа авсан мөнгө байхгүй", "vi": "Không có khoản nào bị thu hai lần", "en": "Nothing was taken twice" },
            "then": [
              {
                "type": "line", "who": "senior",
                "text": "판매 채널에서 낸 객실료와 프런트에서 받은 객실료 금액이 같죠? 다시 봐요.",
                "hint": {
                  "mn": "Сувгаар төлсөн өрөөний төлбөр, ресепшнд авсан өрөөний төлбөр хоёр ижил дүнтэй байгаа биз? Дахиад хараарай.",
                  "vi": "Tiền phòng trả qua kênh bán và tiền phòng thu ở quầy có cùng số tiền đúng không? Xem lại nhé.",
                  "en": "The room charge paid through the channel and the one taken at the desk are the same amount, aren't they? Look again."
                }
              }
            ]
          }
        ]
      },
      {
        "type": "say", "id": "refund-tell",
        "prompt": "손님께 사과하고, 취소와 환불이 언제 되는지 안내해요.",
        "example": "확인해 보니 객실료가 한 번 더 결제됐습니다. 정말 죄송합니다. 지금 바로 취소하고 취소 영수증을 드리겠습니다. 카드사에 따라 환불은 3일에서 7일 걸릴 수 있습니다.",
        "record": "이중 결제를 사과하고 환불을 안내하는 차례",
        "hint": {
          "mn": "Зочноос уучлалт гуйгаад цуцлалт, буцаалт хэзээ болохыг тайлбарла.",
          "vi": "Hãy xin lỗi khách và cho biết khi nào hủy và hoàn tiền.",
          "en": "Apologize to the guest and explain when the charge will be voided and refunded."
        }
      }
    ]
  }
}
```

### ③ 보상 권한의 선, 객실 흡연과 무료 업그레이드 요구

```json
{
  "addCast": {
    "kang": { "name": "강민호 손님", "role": "1708호 투숙객" }
  },
  "scene": {
    "id": "authority-line",
    "title": "규정과 보상의 선",
    "minutes": 5,
    "place": "front",
    "steps": [
      {
        "type": "line", "who": "kang",
        "text": "방에서 담배 좀 피운 거 가지고 정비 비용 20만 원이요? 돈 낼 테니까 오늘 밤에도 피울게요.",
        "hint": {
          "mn": "Өрөөнд жаахан тамхи татсаных цэвэрлэгээний зардал 200 мянган вон гэж үү? Мөнгөө төлчихье, өнөө орой ч гэсэн татна.",
          "vi": "Hút chút thuốc trong phòng mà tính phí dọn 200 nghìn won à? Tôi trả tiền là được, tối nay tôi vẫn hút.",
          "en": "A 200,000 won cleaning fee just for smoking in the room? Fine, I'll pay, and I'll smoke tonight too."
        }
      },
      {
        "type": "say", "id": "smoke-rule",
        "prompt": "비용과 상관없이 객실 흡연은 안 된다는 것과, 피울 수 있는 곳을 안내해요.",
        "example": "말씀은 이해합니다. 다만 객실 흡연은 비용과 상관없이 다음 손님의 안전과 건강 때문에 금지되어 있습니다. 흡연은 1층 지정 구역을 이용해 주시고, 이미 생긴 냄새 정비 비용은 안내드린 대로 청구됩니다.",
        "record": "객실 흡연 규정을 안내하는 차례",
        "hint": {
          "mn": "Төлбөрөөс үл хамааран өрөөнд тамхи татаж болохгүйг, татаж болох газрыг тайлбарла.",
          "vi": "Hãy giải thích rằng dù trả tiền cũng không được hút thuốc trong phòng, và chỉ chỗ có thể hút.",
          "en": "Explain that smoking in the room isn't allowed whatever the fee, and where the guest can smoke."
        }
      },
      {
        "type": "line", "who": "kang",
        "text": "기분 상했으니까 스위트로 공짜 업그레이드해 줘요. 아니면 숙박비 전부 돌려주든가.",
        "hint": {
          "mn": "Сэтгэл гонсойлоо, тиймээс сюит өрөө рүү үнэгүй сайжруулж өг. Эсвэл байрны мөнгийг бүгдийг нь буцааж өг.",
          "vi": "Tôi bực rồi, nâng lên phòng suite miễn phí cho tôi đi. Không thì hoàn lại toàn bộ tiền phòng.",
          "en": "You've upset me, so give me a free upgrade to a suite. Or refund my whole stay."
        }
      },
      {
        "type": "work", "id": "authority",
        "record": "보상 권한표에서 내 몫을 찾는 차례",
        "prompt": "손님이 무료 업그레이드나 환불을 요구해요. 내가 지금 바로 해 줄 수 있는 것은 무엇인가요?",
        "hint": {
          "mn": "Зочин үнэгүй сайжруулалт эсвэл буцаалт шаардаж байна. Чи одоо шууд хийж өгч чадах зүйл юу вэ? (1-р шат: угтах ундаа – ажилтан шууд; 2-р шат: өрөө сайжруулах – ахлах ажилтан; 3-р шат: өглөөний цай, ваучер – ахлах ажилтан; 4-р шатнаас дээш: буцаалт – менежер.)",
          "vi": "Khách đòi nâng hạng phòng miễn phí hoặc hoàn tiền. Bạn có thể làm ngay điều gì? (Mức 1: đồ uống chào mừng – nhân viên làm ngay; mức 2: nâng phòng – tiền bối xác nhận; mức 3: bữa sáng, phiếu – tiền bối xác nhận; từ mức 4: hoàn tiền – quản lý duyệt.)",
          "en": "The guest wants a free upgrade or a refund. What can you give right now yourself? (Step 1: welcome drink – staff, right away; step 2: room upgrade – senior's okay; step 3: breakfast or voucher – senior's okay; step 4 and up: refund – manager approves.)"
        },
        "tool": {
          "kind": "paper",
          "title": "보상 권한 안내, 프런트 직원용",
          "rows": [
            ["1단계", "웰컴 드링크나 작은 서비스, 직원이 바로"],
            ["2단계", "객실 업그레이드나 와인, 선배 확인"],
            ["3단계", "조식이나 바우처, 선배 확인"],
            ["4단계 이상", "환불이나 요금 할인, 당직 지배인 승인"]
          ],
          "note": "내 몫을 넘는 보상은 약속하지 않고, 확인할 사람과 다시 연락할 시각을 말해요."
        },
        "options": [
          {
            "id": "drink", "label": "라운지 음료를 바로 준비한다",
            "hint": { "mn": "Лоунжийн ундааг шууд бэлдэнэ", "vi": "Chuẩn bị ngay đồ uống ở sảnh chờ", "en": "Offer a lounge drink right away" },
            "then": [
              {
                "type": "line", "who": "senior",
                "text": "좋아요. 그건 우리가 바로 할 수 있는 1단계예요. 업그레이드와 환불은 지배인님께 넘겨요.",
                "hint": {
                  "mn": "Сайн байна. Энэ бол бидний шууд хийж чадах 1-р шат. Сайжруулалт, буцаалтыг менежерт шилжүүлье.",
                  "vi": "Tốt. Đó là mức 1 mình làm ngay được. Còn nâng phòng và hoàn tiền thì chuyển cho quản lý.",
                  "en": "Good. That's step 1, which we can do ourselves. The upgrade and refund go to the manager."
                }
              }
            ]
          },
          {
            "id": "upgrade", "label": "남는 스위트로 올려 준다", "retry": true,
            "hint": { "mn": "Сул сюит өрөө рүү сайжруулж өгнө", "vi": "Nâng lên phòng suite còn trống", "en": "Move the guest up to a free suite" },
            "then": [
              {
                "type": "line", "who": "senior",
                "text": "업그레이드는 선배 확인이 필요한 2단계예요. 그 스위트를 기다리는 예약이 있을 수도 있어요. 다시 봐요.",
                "hint": {
                  "mn": "Сайжруулалт бол ахлах ажилтны зөвшөөрөл хэрэгтэй 2-р шат. Тэр сюитийг хүлээж буй захиалга байж магадгүй. Дахиад хараарай.",
                  "vi": "Nâng phòng là mức 2, cần tiền bối xác nhận. Có thể có đặt phòng đang chờ phòng suite đó. Xem lại nhé.",
                  "en": "An upgrade is step 2 and needs a senior's okay. Another booking may be waiting for that suite. Look again."
                }
              }
            ]
          },
          {
            "id": "refund", "label": "숙박비를 돌려주겠다고 말한다", "retry": true,
            "hint": { "mn": "Байрны мөнгийг буцааж өгнө гэж хэлнэ", "vi": "Nói sẽ hoàn lại tiền phòng", "en": "Say the stay will be refunded" },
            "then": [
              {
                "type": "line", "who": "senior",
                "text": "환불은 지배인 승인이 필요한 4단계예요. 한 번 약속하면 되돌리기 어려워요. 다시 봐요.",
                "hint": {
                  "mn": "Буцаалт бол менежерийн зөвшөөрөл хэрэгтэй 4-р шат. Нэг амласан бол буцаахад хэцүү. Дахиад хараарай.",
                  "vi": "Hoàn tiền là mức 4, cần quản lý duyệt. Đã hứa rồi thì khó rút lại. Xem lại nhé.",
                  "en": "A refund is step 4 and needs the manager's approval. Once you promise it, it's hard to take back. Look again."
                }
              }
            ]
          }
        ]
      },
      {
        "type": "say", "id": "authority-tell",
        "prompt": "업그레이드와 환불은 지배인과 확인하겠다고 말하고, 다시 연락할 시각과 지금 해 드릴 것을 말해요.",
        "example": "그 부분은 제가 바로 정할 수 없어서, 당직 지배인과 확인해 10분 안에 말씀드리겠습니다. 기다리시는 동안 라운지에서 음료를 드실 수 있게 준비하겠습니다.",
        "record": "권한 밖 요구를 지배인에게 넘기는 차례",
        "hint": {
          "mn": "Сайжруулалт, буцаалтыг менежертэй шалгана гэж хэлээд, хэзээ эргэж холбогдох, одоо юу хийж өгөхөө хэл.",
          "vi": "Hãy nói sẽ hỏi quản lý về việc nâng phòng và hoàn tiền, rồi cho biết khi nào sẽ báo lại và bây giờ bạn làm gì cho khách.",
          "en": "Say you'll check the upgrade and refund with the duty manager, then say when you'll get back and what you can do now."
        }
      }
    ]
  }
}
```

### ④ 야간 빌링 정리와 시재 불일치 인계

```json
{
  "addCast": {
    "morning": { "name": "윤서준", "role": "아침 근무 프런트 직원" }
  },
  "scene": {
    "id": "night-audit",
    "title": "새벽 빌링과 시재 인계",
    "minutes": 6,
    "place": "back-office-night",
    "steps": [
      {
        "type": "line", "who": "night",
        "text": "새벽 네 시예요. 오디트 돌리기 전에 폴리오에 빠진 요금부터 찾아요. 오늘 밤 객실이 삼백 개가 넘어요.",
        "hint": {
          "mn": "Шөнийн дөрвөн цаг боллоо. Аудит хийхээсээ өмнө фолио руу ороогүй төлбөрийг эхлээд олъё. Өнөө шөнө гурван зуу гаруй өрөө байна.",
          "vi": "Bốn giờ sáng rồi. Trước khi chạy kiểm toán đêm, mình tìm các khoản chưa vào folio trước nhé. Đêm nay có hơn ba trăm phòng.",
          "en": "It's 4 a.m. Before we run the audit, let's find any charges missing from the folios. We have over three hundred rooms tonight."
        }
      },
      {
        "type": "work", "id": "billing-check",
        "record": "마감 전에 빠진 요금을 찾는 차례",
        "prompt": "폴리오에 아직 들어가지 않은 요금을 찾아요.",
        "hint": {
          "mn": "Фолио руу хараахан ороогүй төлбөрийг ол. (1102 – минибар 12,000, орсон; 805 – зогсоол 10,000, орсон; 1403 – сувгаар урьдчилан төлсөн, фолио 0 вон; 1610 – өрөөний үйлчилгээ 38,000, ороогүй.)",
          "vi": "Hãy tìm khoản chưa được ghi vào folio. (1102 – minibar 12.000, đã ghi; 805 – đỗ xe 10.000, đã ghi; 1403 – trả trước qua kênh, folio 0 won; 1610 – dịch vụ phòng 38.000, chưa ghi.)",
          "en": "Find the charge that isn't on a folio yet. (1102 – minibar 12,000, posted; 805 – parking 10,000, posted; 1403 – prepaid via channel, folio 0 won; 1610 – room service 38,000, not posted.)"
        },
        "tool": {
          "kind": "screen",
          "title": "빌링 점검, 마감 전",
          "rows": [
            ["1102호", "미니바 12,000원, 폴리오 반영"],
            ["805호", "주차 10,000원, 폴리오 반영"],
            ["1403호", "객실료 판매 채널 선결제, 폴리오 0원"],
            ["1610호", "룸서비스 38,000원, 폴리오 미반영"]
          ]
        },
        "options": [
          {
            "id": "r1610", "label": "1610호 룸서비스",
            "hint": { "mn": "1610 тоотын өрөөний үйлчилгээ", "vi": "Dịch vụ phòng 1610", "en": "Room service for 1610" },
            "then": [
              {
                "type": "line", "who": "night",
                "text": "맞아요. 이대로 두면 손님이 체크아웃할 때 못 받아요. 지금 넣어요.",
                "hint": {
                  "mn": "Зөв. Ингээд орхивол зочин гарахдаа төлөхгүй явчихна. Одоо оруулъя.",
                  "vi": "Đúng rồi. Cứ để vậy thì lúc khách trả phòng sẽ không thu được. Ghi vào ngay nhé.",
                  "en": "Right. If we leave it, we won't collect it at checkout. Post it now."
                }
              }
            ]
          },
          {
            "id": "r1403", "label": "1403호 객실료", "retry": true,
            "hint": { "mn": "1403 тоотын өрөөний төлбөр", "vi": "Tiền phòng 1403", "en": "Room charge for 1403" },
            "then": [
              {
                "type": "line", "who": "night",
                "text": "1403호는 판매 채널에서 이미 냈어요. 폴리오가 0원인 게 맞아요. 여기서 넣으면 또 이중 결제예요. 다시 봐요.",
                "hint": {
                  "mn": "1403 тоот сувгаар аль хэдийн төлсөн. Фолио 0 вон байх нь зөв. Энд оруулбал дахиад давхар төлбөр болно. Дахиад хараарай.",
                  "vi": "Phòng 1403 đã trả qua kênh bán rồi. Folio 0 won là đúng. Ghi ở đây là lại thu hai lần đấy. Xem lại nhé.",
                  "en": "1403 already paid through the channel. A 0 won folio is correct. Posting it here would be a double charge again. Look again."
                }
              }
            ]
          }
        ]
      },
      {
        "type": "line", "who": "night",
        "text": "이제 시재를 맞춰요. 받은 돈, 오간 현금, 금고에 있는 돈이 맞아야 아침 근무자에게 넘길 수 있어요.",
        "hint": {
          "mn": "Одоо кассын бэлэн мөнгийг тулгая. Авсан мөнгө, орж гарсан бэлэн мөнгө, сейфэнд байгаа мөнгө таарч байж өглөөний ээлжид хүлээлгэж өгнө.",
          "vi": "Giờ mình đối chiếu tiền quỹ. Tiền nhận đầu ca, tiền mặt thu chi và tiền trong két phải khớp thì mới bàn giao cho ca sáng được.",
          "en": "Now let's balance the cash float. What we received, the cash in and out, and what's in the drawer must match before we hand over to the morning shift."
        }
      },
      {
        "type": "work", "id": "cash-float",
        "record": "시재 정산표를 맞추는 차례",
        "prompt": "있어야 할 현금과 금고의 현금을 견줘요. 얼마가 모자라나요?",
        "hint": {
          "mn": "Байх ёстой бэлэн мөнгө, сейф дэх бэлэн мөнгөө харьцуул. Хэд дутаж байна вэ? (Авсан 300,000; +12,000; +10,000; −50,000; сейфэнд 222,000.)",
          "vi": "Hãy so tiền mặt lẽ ra phải có với tiền trong két. Thiếu bao nhiêu? (Nhận 300.000; +12.000; +10.000; −50.000; trong két 222.000.)",
          "en": "Compare the cash that should be there with the cash in the drawer. How much is missing? (Received 300,000; +12,000; +10,000; −50,000; in the drawer 222,000.)"
        },
        "tool": {
          "kind": "paper",
          "title": "시재 정산표, 야간 근무",
          "rows": [
            ["근무 시작 때 받은 시재", "300,000원"],
            ["현금 결제, 1102호 미니바", "+12,000원"],
            ["현금 결제, 805호 주차", "+10,000원"],
            ["현금 환불, 1207호 보증금", "−50,000원, 전표 있음"],
            ["지금 금고 현금", "222,000원"]
          ]
        },
        "options": [
          {
            "id": "short-50000", "label": "50,000원이 모자란다",
            "hint": { "mn": "50,000 вон дутна", "vi": "Thiếu 50.000 won", "en": "50,000 won is missing" },
            "then": [
              {
                "type": "line", "who": "night",
                "text": "맞아요, 있어야 할 돈은 272,000원이에요. 보증금 현금 환불이 하나 더 있었는지 전표를 찾아봐야 해요. 내 돈으로 몰래 채우면 안 돼요.",
                "hint": {
                  "mn": "Зөв, байх ёстой мөнгө 272,000 вон. Барьцааны бэлэн буцаалт өөр нэг байсан эсэхийг баримтаас хайх хэрэгтэй. Өөрийн мөнгөөр нууцаар нөхөж болохгүй.",
                  "vi": "Đúng rồi, số tiền lẽ ra phải có là 272.000 won. Phải tìm phiếu xem có thêm một lần hoàn cọc bằng tiền mặt không. Không được lén bù bằng tiền của mình.",
                  "en": "Right, there should be 272,000 won. We need to look through the slips for another cash deposit refund. Don't quietly cover it with your own money."
                }
              }
            ]
          },
          {
            "id": "short-22000", "label": "22,000원이 모자란다", "retry": true,
            "hint": { "mn": "22,000 вон дутна", "vi": "Thiếu 22.000 won", "en": "22,000 won is missing" },
            "then": [
              {
                "type": "line", "who": "night",
                "text": "들어온 현금 두 건은 더하고, 환불 5만 원은 빼야 해요. 있어야 할 돈부터 다시 계산해 봐요.",
                "hint": {
                  "mn": "Орж ирсэн хоёр бэлэн мөнгийг нэмээд, 50 мянган вонгийн буцаалтыг хасах ёстой. Байх ёстой мөнгөө эхлээд дахин бод.",
                  "vi": "Hai khoản tiền mặt thu vào thì cộng, khoản hoàn 50 nghìn thì trừ. Tính lại số tiền lẽ ra phải có trước nhé.",
                  "en": "Add the two cash payments and subtract the 50,000 refund. Work out what should be there first."
                }
              }
            ]
          },
          {
            "id": "balanced", "label": "딱 맞는다", "retry": true,
            "hint": { "mn": "Яг таарч байна", "vi": "Khớp hoàn toàn", "en": "It balances exactly" },
            "then": [
              {
                "type": "line", "who": "night",
                "text": "300,000원에 22,000원을 더하고 50,000원을 빼면 얼마예요? 금고에는 222,000원뿐이에요. 다시 봐요.",
                "hint": {
                  "mn": "300,000 дээр 22,000 нэмээд 50,000 хасвал хэд вэ? Сейфэнд ердөө 222,000 байна. Дахиад хараарай.",
                  "vi": "300.000 cộng 22.000 rồi trừ 50.000 là bao nhiêu? Trong két chỉ có 222.000 thôi. Xem lại nhé.",
                  "en": "What's 300,000 plus 22,000 minus 50,000? The drawer only has 222,000. Look again."
                }
              }
            ]
          }
        ]
      },
      {
        "type": "line", "who": "morning",
        "text": "좋은 아침이에요. 인계받을게요. 밤사이 넘길 거 있어요?",
        "hint": {
          "mn": "Өглөөний мэнд. Хүлээж авъя. Шөнийн дотор шилжүүлэх зүйл байна уу?",
          "vi": "Chào buổi sáng. Mình nhận bàn giao nhé. Đêm qua có gì cần chuyển lại không?",
          "en": "Good morning. I'll take over. Anything to hand over from the night?"
        }
      },
      {
        "type": "say", "id": "float-handover",
        "prompt": "시재가 모자란 것을 숨기지 않고, 찾은 것과 아직 못 찾은 것을 나눠 인계해요.",
        "example": "인계드립니다. 시재가 5만 원 모자랍니다. 1207호 보증금 환불 전표는 있고, 다른 현금 환불 전표는 아직 못 찾았습니다. 로그북에 적어 두었고 당직 지배인님께도 보고했습니다. 1610호 룸서비스는 폴리오에 넣었습니다.",
        "record": "시재 불일치를 인계하는 차례",
        "hint": {
          "mn": "Кассын мөнгө дутсаныг нуулгүйгээр, олсон зүйл болон хараахан олоогүй зүйлээ ялгаж хүлээлгэж өг.",
          "vi": "Đừng giấu chuyện thiếu tiền quỹ; hãy bàn giao rõ phần đã tìm ra và phần chưa tìm ra.",
          "en": "Don't hide the shortage. Hand over what you've found and what you haven't found yet, separately."
        }
      }
    ]
  }
}
```

## 5. 붙일 때 확인할 것

1. 샘플을 붙인 뒤 `node --test experiences/path-vr/tests/workday-engine.test.mjs`와 장면표 검사가 그대로 통과하는지 봐요.
2. 새 `say`와 `work`의 `record`는 기록지에 그대로 실려요. `tools/path-workday-phrases.mjs`로 `engine/record-phrases.mjs`를 다시 만들어 같은 커밋에 올려요(이미 남긴 기록의 옛 문장은 지우지 않는 도구예요).
3. 장면을 늘리면 `job.minutes`와 장면별 `minutes`를 다시 맞추고, 사진이 없는 자리는 지금 있는 자리(`front`, `front-checkout`, `back-office-night`)를 써요.
4. 장면이나 보기를 고치면 `i18n/hotel-front/<언어>.json` 번역 묶음도 다시 만들어야 해요.
