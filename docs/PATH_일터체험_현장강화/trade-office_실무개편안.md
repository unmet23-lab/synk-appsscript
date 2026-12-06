# 해외영업·무역 사무 실무 개편안

2026-12-06 현장 데이터(`experiences/path-vr/workday/reality/trade-office.json`)를 근거로, 지금 장면표(`experiences/path-vr/workday/jobs/trade-office/job.json`)의 다섯 장면을 어떻게 고치면 현장에 더 가까워지는지 정리했어요. 지금 장면표는 클로드 세션이 다루고 있어서 이 문서는 고칠 내용만 담고, 장면표 파일은 건드리지 않았어요. 아래 JSON 샘플 네 개는 지금 엔진 규격(`engine/job-schema.mjs`)을 그대로 따르고, `tests/path-workday-reality.test.mjs`가 지금 장면표에 하나씩 끼워 `validateJob`으로 검사해요.

## 1. 지금 다섯 장면의 한계

| 장면 | 지금 잘하고 있는 것 | 현장 데이터와 견줘 비어 있는 것 |
| --- | --- | --- |
| 1. 아침 회의(`meeting`) | 자기소개, 직급 호칭 알림, 처음 듣는 말을 묻는 갈림길 | 「FOB 부산」이라는 말은 나오지만 그 조건이 무엇을 뜻하는지 가려 보는 일이 없어요. 신입 실수 둘째(인코텀즈의 비용과 위험 구간 혼동)를 겪을 자리가 없어요. |
| 2. 견적서(`quote`) | 바이어 메일 읽기, 견적서와 팀장 메모 대조, 결재 순서 | 단가와 조건이 말로 오가는 한국 회사의 모습이 없어요. 「말로 받은 지시를 메일로 남기기」는 현직자들이 가장 많이 꼽은 생존 습관인데 빠져 있어요. |
| 3. 바이어 전화(`call`) | 바이어 말을 한국어로 옮기기, 오늘 확답을 요구할 때 약속하지 않고 확인하기 | 잘 짜여 있어요. 다만 나쁜 소식(납기 지연)을 먼저 전하는 연습은 없어요. |
| 4. 선배의 부탁과 배 고르기(`afternoon`) | 회사 정보 유출 거절, 반입 마감을 보고 배 고르기 | 공고의 50%가 포워더와 선적 일정을, 38%가 납기 지연과 클레임을 적었는데, 배를 고르는 조건이 모두 순조로워요. 생산팀 지연과 롤오버가 겹치는 샌드위치 상황이 없어요. |
| 5. 서류와 하루 보고(`wrapup`) | 인보이스와 패킹 리스트 대조, 포워더 응대, 팀장 보고, 바이어 정정 전화 | 서류 대조가 C/I와 P/L 두 장뿐이에요. 돈이 실제로 새는 B/L 초안, FTA 원산지증명서, 무료 기간 초과(디머리지)가 없고, 보고 형식이 두괄식인지도 다루지 않아요. |

## 2. 현장 데이터로 다시 짠 다섯 장면

| 새 장면 | 무엇을 겪나 | 쓰는 걸음 | 현장 근거 | 샘플 |
| --- | --- | --- | --- | --- |
| 1. 아침 회의와 인코텀즈 | 자기소개(지금 것) 뒤에, 바이어가 FOB를 CIF로 바꿔 달라고 하면 우리가 더 챙길 것이 무엇인지 비교표로 가려요. | `line`, `work`(paper), `say` | 신입 실수 「FOB, CIF 구간 혼동」, 공고의 47%가 선적 서류 | ① |
| 2. 견적과 말로 받은 지시 | 견적서 대조(지금 것)에 이어, 팀장님이 지나가며 말한 단가 조정을 확인 메일로 남겨요. 오후에 말이 바뀌어도 기록이 나를 지켜 줘요. | `work`(paper), `line` | 스트레스 「전화 구두 지시 후 말 바꾸기」, 유학생 장벽 「메일로 남기기 문화」 | ④의 앞부분 |
| 3. 바이어 전화와 나쁜 소식 | 오늘 확답 요구(지금 것)를 지키고, 생산 지연과 롤오버가 겹친 날 바이어에게 새 날짜와 대안을 먼저 알려요. | `line`, `work`(screen), `relay`(out) | 공고의 50% 포워더와 선적, 38% 납기 지연, 신입 실수 「롤오버를 늦게 알아차림」 | ② |
| 4. 서류의 돈 냄새 | B/L 초안과 C/I, C/O를 한 줄씩 대조해 불일치를 찾고, 무료 기간이 하루 남은 화물의 디머리지를 막아요. 회사 정보 유출 거절(지금 것)은 그대로 둬요. | `line`, `work`(paper, screen), `say` | 신입 실수 「B/L Draft 확인 소홀」, 「C/O 반려」, 「디머리지 폭탄」 | ③ |
| 5. 두괄식 보고와 마무리 | 하루 보고(지금 `report`)를 결론, 원인, 대안, 바라는 결정 순서로 하고, 바이어 정정 전화(지금 것)로 끝내요. | `say`, `report`, `relay` | 유학생 장벽 「두괄식 보고」 | ④의 뒷부분 |

## 3. 엔진을 고치지 않고 할 수 있는 것과, 나중에 붙일 확장

지금 엔진만으로 되는 것:

- 비교표, 선적 계획, 서류 대조, 메일 초안은 모두 `work` 걸음의 `tool.rows`로 그려져요. 서류 대조는 한 줄에 「B/L: … / C/I: … / C/O: …」처럼 나란히 적으면 한 화면에서 비교돼요.
- 바이어에게 나쁜 소식을 먼저 알리는 연습은 `relay`의 `direction: "out"`으로, 한국어 뜻(`meaning`)을 학생의 모국어로 전하게 해요.
- 두괄식 보고는 `say`의 예시 문장으로 보여 주고, 지금 마지막의 `report` 걸음과 이어 써요.

나중에 엔진에 붙일 수 있는 선택적 확장(지금 샘플에는 넣지 않았어요):

- **시간 압박 표시**: 「Free Time 마감까지 1일」, 「반입 마감 8일 오전」 같은 남은 시간을 `work`의 `pressure` 칸으로 화면 위에 보이기만 해요. 기록에 성적처럼 남기지 않아요.
- **권한 선 안내**: 단가 조정 권한(대리 2%, 팀장 5% 같은 회사 규칙)을 `notes`에 두고 견적 장면에서 늘 보이게 해요.

## 4. 바로 붙일 수 있는 JSON 샘플

샘플마다 `addCast`(장면표의 `cast`에 합칠 새 인물, 없으면 빈 객체)와 `scene`(장면 하나)을 둬요. 영상(`clip`)은 적지 않았어요.

### ① 인코텀즈 FOB와 CIF의 비용과 위험 가르기

```json
{
  "addCast": {},
  "scene": {
    "id": "incoterms",
    "title": "FOB와 CIF",
    "minutes": 4,
    "place": "desk-daeri",
    "steps": [
      {
        "type": "line", "who": "daeri",
        "text": "바이어가 이번 주문은 FOB 말고 CIF로 바꿔 달래요. 그러면 우리가 더 챙겨야 할 게 뭔지 표를 보고 골라 봐요.",
        "hint": {
          "mn": "Худалдан авагч энэ захиалгыг FOB биш CIF болгож өөрчлөхийг хүсэж байна. Тэгвэл бид нэмж юу хариуцах ёстойг хүснэгтээс хараад сонго.",
          "vi": "Người mua muốn đơn này đổi từ FOB sang CIF. Vậy bên mình phải lo thêm gì, hãy nhìn bảng rồi chọn nhé.",
          "en": "The buyer wants this order on CIF instead of FOB. Look at the table and pick what we'd have to take on in addition."
        }
      },
      {
        "type": "work", "id": "cif-extra",
        "record": "인코텀즈 비교표에서 우리 몫을 찾는 차례",
        "prompt": "CIF로 바꾸면 수출자인 우리가 더 맡게 되는 것을 골라요.",
        "hint": {
          "mn": "CIF болговол экспортлогч бид нэмж юуг хариуцахыг сонго. (FOB: далайн тээврийн зардал – худалдан авагч, даатгал – худалдан авагч, эрсдэл – Пусанд хөлөг онгоцонд ачихад шилжинэ. CIF: далайн тээврийн зардал – экспортлогч, ачааны даатгал – экспортлогч, эрсдэл – мөн Пусанд ачихад шилжинэ.)",
          "vi": "Nếu đổi sang CIF, bên xuất khẩu là mình phải lo thêm điều gì? (FOB: cước biển – người mua, bảo hiểm – người mua, rủi ro – chuyển khi xếp hàng lên tàu ở Busan. CIF: cước biển – người xuất khẩu, bảo hiểm hàng hóa – người xuất khẩu, rủi ro – vẫn chuyển khi xếp lên tàu ở Busan.)",
          "en": "If we switch to CIF, what do we as the exporter take on in addition? (FOB: ocean freight – buyer, insurance – buyer, risk – passes when loaded on board at Busan. CIF: ocean freight – exporter, cargo insurance – exporter, risk – still passes when loaded on board at Busan.)"
        },
        "tool": {
          "kind": "paper",
          "title": "인코텀즈 비교표",
          "rows": [
            ["FOB 부산, 운임", "바이어가 내요"],
            ["FOB 부산, 보험", "바이어가 들어요"],
            ["FOB 부산, 위험", "부산항에서 배에 실을 때 바이어에게 넘어가요"],
            ["CIF 도착항, 운임", "수출자가 도착항까지 내요"],
            ["CIF 도착항, 보험", "수출자가 적하보험을 들어요"],
            ["CIF 도착항, 위험", "FOB와 같이 부산항에서 배에 실을 때 넘어가요"]
          ],
          "note": "C로 시작하는 조건은 운임을 수출자가 내도 위험은 배에 실을 때 넘어가요."
        },
        "options": [
          {
            "id": "freight-insurance", "label": "도착항까지 운임과 적하보험",
            "hint": { "mn": "Очих боомт хүртэлх тээврийн зардал ба ачааны даатгал", "vi": "Cước đến cảng đích và bảo hiểm hàng hóa", "en": "Freight to the destination port and cargo insurance" },
            "then": [
              {
                "type": "line", "who": "daeri",
                "text": "맞아요. 견적에 운임과 보험료를 더해야 해요. 보험을 빠뜨리면 사고가 났을 때 우리가 다 떠안아요.",
                "hint": {
                  "mn": "Зөв. Үнийн санал дээр тээврийн зардал, даатгалын төлбөрийг нэмэх ёстой. Даатгалаа орхивол осол гарахад бүгдийг бид үүрнэ.",
                  "vi": "Đúng rồi. Phải cộng cước và phí bảo hiểm vào báo giá. Quên bảo hiểm thì khi có sự cố mình phải gánh hết.",
                  "en": "Right. We add freight and insurance to the quote. If we forget the insurance, we carry the whole loss when something goes wrong."
                }
              }
            ]
          },
          {
            "id": "risk-to-port", "label": "도착항까지 물건의 위험", "retry": true,
            "hint": { "mn": "Очих боомт хүртэлх барааны эрсдэл", "vi": "Rủi ro hàng hóa đến tận cảng đích", "en": "The risk to the goods until the destination port" },
            "then": [
              {
                "type": "line", "who": "daeri",
                "text": "CIF여도 위험은 부산에서 배에 실을 때 넘어가요. 운임을 낸다고 위험까지 우리 것이 되는 건 아니에요. 다시 봐요.",
                "hint": {
                  "mn": "CIF байсан ч эрсдэл Пусанд хөлөг онгоцонд ачихад шилждэг. Тээврийн зардал төлсөн гээд эрсдэл бидэнд үлддэггүй. Дахиад хараарай.",
                  "vi": "Dù là CIF, rủi ro vẫn chuyển khi xếp lên tàu ở Busan. Trả cước không có nghĩa là mình chịu luôn rủi ro. Xem lại nhé.",
                  "en": "Even with CIF, the risk passes when the goods are loaded at Busan. Paying the freight doesn't make the risk ours. Look again."
                }
              }
            ]
          },
          {
            "id": "inland-buyer", "label": "바이어 나라 안의 트럭 운송", "retry": true,
            "hint": { "mn": "Худалдан авагчийн улс доторх ачааны машины тээвэр", "vi": "Vận chuyển bằng xe tải trong nước người mua", "en": "Trucking inside the buyer's country" },
            "then": [
              {
                "type": "line", "who": "daeri",
                "text": "도착항에서 바이어 창고까지는 CIF에서도 바이어 몫이에요. 그건 DDP 같은 조건일 때 우리가 맡아요. 다시 봐요.",
                "hint": {
                  "mn": "Очих боомтоос худалдан авагчийн агуулах хүртэл CIF-д ч гэсэн худалдан авагчийн хариуцлага. Үүнийг DDP гэх мэт нөхцөлд бид хариуцдаг. Дахиад хараарай.",
                  "vi": "Từ cảng đích đến kho người mua thì CIF vẫn là phần của người mua. Mình chỉ lo phần đó khi điều kiện là DDP chẳng hạn. Xem lại nhé.",
                  "en": "From the destination port to the buyer's warehouse is still the buyer's part under CIF. We'd only take that on under terms like DDP. Look again."
                }
              }
            ]
          }
        ]
      },
      {
        "type": "say", "id": "cif-summary",
        "prompt": "대리님께 CIF로 바꾸면 견적이 어떻게 달라지는지 한두 문장으로 정리해 말해요.",
        "example": "대리님, CIF로 바꾸면 도착항까지 운임과 적하보험을 우리가 내야 해서 견적에 두 가지를 더하겠습니다. 위험은 FOB와 같이 부산에서 배에 실을 때 넘어갑니다.",
        "record": "조건 변경을 정리해 말하는 차례",
        "hint": {
          "mn": "CIF болговол үнийн санал хэрхэн өөрчлөгдөхийг нэг хоёр өгүүлбэрээр нэгтгэн туслах менежерт хэл.",
          "vi": "Hãy tóm tắt cho chị trợ lý trong một hai câu: đổi sang CIF thì báo giá thay đổi thế nào.",
          "en": "In one or two sentences, tell the assistant manager how the quote changes if we switch to CIF."
        }
      }
    ]
  }
}
```

### ② 생산 지연과 선사 롤오버 사이의 조율

```json
{
  "addCast": {
    "factory": { "name": "오재훈 과장", "role": "생산팀 과장" }
  },
  "scene": {
    "id": "sandwich",
    "title": "늦어진 생산, 밀린 배",
    "minutes": 6,
    "place": "desk",
    "steps": [
      {
        "type": "line", "who": "factory",
        "text": "원자재가 늦게 들어와서 15일 출고는 안 돼요. 전부 하면 빨라야 20일이에요. 급한 200개만이라면 15일에 맞춰 볼게요.",
        "hint": {
          "mn": "Түүхий эд хоцорч ирсэн болохоор 15-нд гаргах боломжгүй. Бүгдийг нь хийвэл хамгийн эрт 20-нд. Яаралтай 200 ширхэгийг л бол 15-нд амжуулахыг хичээе.",
          "vi": "Nguyên liệu về trễ nên ngày 15 không xuất được. Làm hết thì sớm nhất là ngày 20. Nếu chỉ 200 cái gấp thì tôi cố cho kịp ngày 15.",
          "en": "The raw materials came in late, so we can't ship out on the 15th. The whole order is the 20th at the earliest. If it's just the urgent 200, I'll try for the 15th."
        }
      },
      {
        "type": "line", "who": "forwarder", "channel": "phone",
        "text": "그리고 원래 잡아 둔 17일 배는 선복이 모자라서 다음 배로 롤오버됐습니다. 다음 배는 24일 출항이에요.",
        "hint": {
          "mn": "Бас анх захиалсан 17-ны хөлөг онгоцонд зай дутсан тул дараагийн хөлөг рүү шилжсэн. Дараагийн хөлөг 24-нд гарна.",
          "vi": "Thêm nữa, tàu ngày 17 đã đặt bị thiếu chỗ nên hàng bị đẩy sang chuyến sau. Chuyến sau khởi hành ngày 24.",
          "en": "Also, the vessel on the 17th we'd booked ran out of space, so the cargo was rolled over to the next one. The next vessel leaves on the 24th."
        }
      },
      {
        "type": "work", "id": "ship-plan",
        "record": "선적 계획표에서 바이어 요청일에 맞출 방법을 고르는 차례",
        "prompt": "바이어가 12월 30일까지 받아야 해요. 팀장님께 올릴 방법을 골라요.",
        "hint": {
          "mn": "Худалдан авагч 12-р сарын 30-ны дотор хүлээн авах ёстой. Багийн ахлагчид санал болгох аргыг сонго. (Үйлдвэрээс гаргах: бүгд 20-нд, яаралтай 200 ширхэг 15-нд; далайгаар 24-нд хөдөлж 12 хоног; агаараар гарсны маргааш хөдөлж 2 хоног, тээврийн зардал 4 дахин.)",
          "vi": "Người mua cần nhận hàng trước ngày 30 tháng 12. Hãy chọn phương án đề xuất lên trưởng nhóm. (Xuất xưởng: toàn bộ ngày 20, 200 cái gấp ngày 15; đường biển khởi hành ngày 24, mất 12 ngày; đường hàng không khởi hành ngày hôm sau, mất 2 ngày, cước gấp 4 lần.)",
          "en": "The buyer needs the goods by December 30. Pick the plan to take to the team leader. (Factory out: everything on the 20th, the urgent 200 on the 15th; sea leaves on the 24th, about 12 days; air leaves the next day, about 2 days, about 4 times the freight.)"
        },
        "tool": {
          "kind": "screen",
          "title": "선적 계획, 이번 주문",
          "rows": [
            ["바이어가 받아야 하는 날", "12월 30일까지"],
            ["공장 출고", "전부 12월 20일, 급한 200개는 12월 15일"],
            ["해상 운송", "12월 24일 부산 출항, 약 12일 항해"],
            ["항공 운송", "출고 다음 날 출발, 약 2일, 운임은 해상의 약 4배"]
          ]
        },
        "options": [
          {
            "id": "split", "label": "급한 200개는 항공으로 먼저, 나머지는 24일 배로",
            "hint": { "mn": "Яаралтай 200-г эхлээд агаараар, үлдсэнийг 24-ний хөлөг онгоцоор", "vi": "200 cái gấp đi máy bay trước, phần còn lại đi tàu ngày 24", "en": "Fly the urgent 200 first, the rest on the vessel of the 24th" },
            "then": [
              {
                "type": "line", "who": "daeri",
                "text": "좋아요. 나머지는 1월 초에 닿으니, 바이어가 그 일정을 받아들일 수 있는지 먼저 물어야 해요. 항공 운임은 팀장님 승인을 받아요.",
                "hint": {
                  "mn": "Сайн. Үлдсэн нь 1-р сарын эхээр хүрэх тул худалдан авагч тэр хуваарийг хүлээн авах эсэхийг эхлээд асуух хэрэгтэй. Агаарын тээврийн зардлыг багийн ахлагчаар батлуулна.",
                  "vi": "Tốt. Phần còn lại đến đầu tháng 1, nên phải hỏi trước người mua có chấp nhận lịch đó không. Cước hàng không thì xin trưởng nhóm duyệt.",
                  "en": "Good. The rest arrives in early January, so we first ask whether the buyer can accept that. The air freight needs the team leader's approval."
                }
              }
            ]
          },
          {
            "id": "all-sea", "label": "전부 24일 배로 보낸다", "retry": true,
            "hint": { "mn": "Бүгдийг 24-ний хөлөг онгоцоор илгээнэ", "vi": "Gửi toàn bộ bằng tàu ngày 24", "en": "Send everything on the vessel of the 24th" },
            "then": [
              {
                "type": "line", "who": "daeri",
                "text": "24일에 떠나서 12일 걸리면 1월 5일쯤 닿아요. 30일을 넘겨요. 다시 봐요.",
                "hint": {
                  "mn": "24-нд хөдөлж 12 хоног явбал 1-р сарын 5 орчим хүрнэ. 30-наас хэтэрнэ. Дахиад хараарай.",
                  "vi": "Khởi hành ngày 24, mất 12 ngày thì khoảng mùng 5 tháng 1 mới đến. Quá ngày 30 rồi. Xem lại nhé.",
                  "en": "Leaving on the 24th and taking 12 days, it arrives around January 5. That's past the 30th. Look again."
                }
              }
            ]
          },
          {
            "id": "all-air", "label": "전부 항공으로 바꾼다", "retry": true,
            "hint": { "mn": "Бүгдийг агаарын тээвэр рүү шилжүүлнэ", "vi": "Chuyển toàn bộ sang đường hàng không", "en": "Switch everything to air" },
            "then": [
              {
                "type": "line", "who": "daeri",
                "text": "날짜는 맞지만 운임이 네 배라 이번 주문의 이익이 거의 사라져요. 급한 수량만 항공으로 보내는 방법은 없을까요? 다시 봐요.",
                "hint": {
                  "mn": "Огноо таарах ч тээврийн зардал дөрөв дахин тул энэ захиалгын ашиг бараг алга болно. Зөвхөн яаралтай тоог агаараар илгээх арга байхгүй гэж үү? Дахиад хараарай.",
                  "vi": "Ngày thì kịp nhưng cước gấp bốn nên gần như mất hết lợi nhuận đơn này. Có cách nào chỉ gửi số lượng gấp bằng máy bay không? Xem lại nhé.",
                  "en": "The date works, but four times the freight wipes out most of the profit on this order. Is there a way to fly only the urgent quantity? Look again."
                }
              }
            ]
          }
        ]
      },
      {
        "type": "relay", "id": "delay-relay", "direction": "out",
        "who": "buyer", "channel": "phone",
        "record": "나쁜 소식과 대안을 바이어에게 먼저 전하는 차례",
        "meaning": "먼저 죄송한 소식을 전해 드립니다. 생산이 늦어지고 배도 밀려서 전부를 30일까지 보내기는 어렵습니다. 급한 200개는 항공으로 먼저 보내 30일 전에 받으실 수 있고, 나머지는 1월 5일쯤 도착합니다. 이 방법이 괜찮으신지 오늘 안에 알려 주시겠어요?",
        "prompt": "바이어가 묻기 전에, 늦어지는 사정과 대안을 내 나라 말로 먼저 전해요.",
        "foreign": {
          "mn": "Эхлээд харамсалтай мэдээ хүргэх гэсэн юм. Үйлдвэрлэл хоцорч, хөлөг онгоц ч хойшилсон тул бүгдийг 30-ны дотор илгээхэд хэцүү байна. Яаралтай 200 ширхэгийг агаараар эхлээд илгээвэл 30-наас өмнө хүлээн авна, үлдсэн нь 1-р сарын 5 орчим хүрнэ. Энэ арга тохирох эсэхийг өнөөдөртөө хэлж өгөөч.",
          "vi": "Trước hết em xin báo một tin không vui ạ. Sản xuất bị chậm và tàu cũng bị lùi, nên khó gửi toàn bộ trước ngày 30. 200 cái gấp em sẽ gửi máy bay trước để chị nhận trước ngày 30, phần còn lại khoảng mùng 5 tháng 1 sẽ đến. Chị cho em biết trong hôm nay phương án này có được không ạ?",
          "en": "I'm afraid I have some bad news first. Production is running late and our vessel was pushed back, so we can't get everything to you by the 30th. We can fly the urgent 200 units first so they arrive before the 30th, and the rest will arrive around January 5. Could you let us know today whether that works for you?"
        },
        "hint": {
          "mn": "Худалдан авагч асуухаас өмнө, хоцорч буй шалтгаан болон өөр аргыг төрөлх хэлээрээ эхэлж хэл.",
          "vi": "Trước khi người mua hỏi, hãy chủ động nói bằng tiếng mẹ đẻ lý do bị trễ và phương án thay thế.",
          "en": "Before the buyer asks, tell them in your own language why it's late and what the alternative is."
        }
      }
    ]
  }
}
```

### ③ Draft B/L, C/I, 원산지증명서 불일치와 디머리지 막기

```json
{
  "addCast": {},
  "scene": {
    "id": "documents-money",
    "title": "서류 한 글자, 하루 한 칸",
    "minutes": 6,
    "place": "warehouse-daeri",
    "steps": [
      {
        "type": "line", "who": "forwarder", "channel": "phone",
        "text": "B/L 초안 보내 드렸습니다. 오늘 오후 세 시까지 확인해 주셔야 원본을 발행할 수 있어요.",
        "hint": {
          "mn": "B/L-ийн төслийг илгээлээ. Өнөөдөр үдээс хойш гурван цаг хүртэл шалгаж өгвөл эх хувийг гаргаж чадна.",
          "vi": "Tôi đã gửi bản nháp B/L. Anh chị kiểm tra trước ba giờ chiều nay thì tôi mới phát hành bản gốc được.",
          "en": "I've sent the draft B/L. Please check it by 3 p.m. today so we can issue the original."
        }
      },
      {
        "type": "work", "id": "draft-match",
        "record": "B/L 초안과 C/I, C/O를 대조하는 차례",
        "prompt": "세 서류에서 서로 다른 줄을 골라요.",
        "hint": {
          "mn": "Гурван баримтаас хоорондоо зөрсөн мөрийг сонго. (Хүлээн авагч: B/L дээр ABC TRADNG CO., LTD., C/I ба C/O дээр ABC TRADING CO., LTD.; тоо ширхэг, жин, ачих боомт гурвууланд нь ижил.)",
          "vi": "Hãy chọn dòng không khớp giữa ba chứng từ. (Người nhận hàng: B/L ghi ABC TRADNG CO., LTD., C/I và C/O ghi ABC TRADING CO., LTD.; số kiện, trọng lượng, cảng xếp hàng đều giống nhau.)",
          "en": "Pick the line where the three documents don't match. (Consignee: the B/L says ABC TRADNG CO., LTD., the C/I and C/O say ABC TRADING CO., LTD.; packages, weight and port of loading are the same in all three.)"
        },
        "tool": {
          "kind": "paper",
          "title": "서류 대조, B/L 초안과 C/I, C/O",
          "rows": [
            ["수하인(Consignee)", "B/L: ABC TRADNG CO., LTD. / C/I: ABC TRADING CO., LTD. / C/O: ABC TRADING CO., LTD."],
            ["수량", "B/L: 1,250 CTNS / C/I: 1,250 CTNS / C/O: 1,250 CTNS"],
            ["총중량", "B/L: 18,400 KG / C/I: 18,400 KG / C/O: 18,400 KG"],
            ["선적항", "B/L: BUSAN, KOREA / C/I: BUSAN, KOREA / C/O: BUSAN, KOREA"]
          ],
          "note": "신용장 거래에서는 글자 하나가 달라도 은행이 불일치로 볼 수 있어요."
        },
        "options": [
          {
            "id": "consignee", "label": "수하인 상호",
            "hint": { "mn": "Хүлээн авагчийн нэр", "vi": "Tên người nhận hàng", "en": "The consignee's name" },
            "then": [
              {
                "type": "line", "who": "daeri",
                "text": "맞아요, B/L에 I가 하나 빠졌어요. 원본이 나가면 은행이 불일치로 보고 수수료를 떼거나 대금을 미뤄요. 지금 포워더에 고쳐 달라고 해요.",
                "hint": {
                  "mn": "Зөв, B/L дээр I үсэг дутуу байна. Эх хувь гарвал банк зөрүүтэй гэж үзээд шимтгэл авах эсвэл төлбөрийг хойшлуулна. Одоо тээвэр зууччинд засуулъя.",
                  "vi": "Đúng rồi, trên B/L thiếu một chữ I. Nếu bản gốc phát hành, ngân hàng sẽ coi là bất hợp lệ, trừ phí hoặc hoãn thanh toán. Báo forwarder sửa ngay nhé.",
                  "en": "Right, the B/L is missing an I. If the original goes out like that, the bank can treat it as a discrepancy and charge a fee or hold the payment. Ask the forwarder to fix it now."
                }
              }
            ]
          },
          {
            "id": "quantity", "label": "수량", "retry": true,
            "hint": { "mn": "Тоо ширхэг", "vi": "Số lượng", "en": "Quantity" },
            "then": [
              {
                "type": "line", "who": "daeri",
                "text": "수량은 세 서류 모두 1,250상자예요. 숫자만 보지 말고 글자도 한 자씩 봐요. 다시 봐요.",
                "hint": {
                  "mn": "Тоо ширхэг гурван баримтад бүгд 1,250 хайрцаг. Зөвхөн тоо биш, үсгийг ч нэг бүрчлэн хар. Дахиад хараарай.",
                  "vi": "Số lượng cả ba chứng từ đều là 1.250 thùng. Đừng chỉ nhìn số, hãy xem từng chữ một. Xem lại nhé.",
                  "en": "All three say 1,250 cartons. Don't just check the numbers, read the letters one by one too. Look again."
                }
              }
            ]
          },
          {
            "id": "weight", "label": "총중량", "retry": true,
            "hint": { "mn": "Нийт жин", "vi": "Tổng trọng lượng", "en": "Gross weight" },
            "then": [
              {
                "type": "line", "who": "daeri",
                "text": "중량은 셋 다 18,400킬로그램이에요. 다른 줄을 한 글자씩 다시 봐요.",
                "hint": {
                  "mn": "Жин гурвууланд нь 18,400 кг. Бусад мөрийг нэг бүрчлэн дахин хар.",
                  "vi": "Trọng lượng cả ba đều là 18.400 kg. Hãy xem lại từng chữ ở các dòng khác.",
                  "en": "All three say 18,400 kg. Read the other lines again letter by letter."
                }
              }
            ]
          }
        ]
      },
      {
        "type": "line", "who": "daeri",
        "text": "하나 더 있어요. 지난주에 도착한 화물이 아직 통관을 못 했대요. 화면 보고 오늘 먼저 할 일을 골라 봐요.",
        "hint": {
          "mn": "Бас нэг зүйл байна. Өнгөрсөн долоо хоногт ирсэн ачаа гаалиар хараахан гараагүй байна гэнэ. Дэлгэцийг хараад өнөөдөр эхлээд хийх ажлыг сонго.",
          "vi": "Còn một việc nữa. Lô hàng đến tuần trước vẫn chưa thông quan. Xem màn hình rồi chọn việc cần làm trước hôm nay nhé.",
          "en": "One more thing. The shipment that arrived last week still hasn't cleared customs. Look at the screen and pick what to do first today."
        }
      },
      {
        "type": "work", "id": "free-time",
        "record": "무료 기간이 끝나기 전에 할 일을 고르는 차례",
        "prompt": "디머리지가 붙기 전에 오늘 먼저 할 일을 골라요.",
        "hint": {
          "mn": "Сул зогсолтын төлбөр эхлэхээс өмнө өнөөдөр эхлээд хийх ажлыг сонго. (Ирсэн: 12-р сарын 18; үнэгүй хугацаа 12-р сарын 23 хүртэл; өнөөдөр 12-р сарын 22; эх баримт худалдан авагчид хүрээгүй, төлбөрийн шилжүүлэг хүлээгдэж байна; 24-нөөс өдөрт чингэлэг тутамд 150 мянган вон.)",
          "vi": "Hãy chọn việc cần làm trước hôm nay để không bị tính phí lưu container. (Đến cảng: 18/12; miễn phí đến 23/12; hôm nay 22/12; chứng từ gốc chưa đến người mua, đang chờ xác nhận chuyển tiền; từ 24/12 mỗi container khoảng 150 nghìn won một ngày.)",
          "en": "Pick what to do first today before demurrage starts. (Arrived: Dec 18; free time until Dec 23; today Dec 22; original documents haven't reached the buyer, waiting for the payment to be confirmed; from Dec 24 about 150,000 won per container per day.)"
        },
        "tool": {
          "kind": "screen",
          "title": "도착 화물 현황",
          "rows": [
            ["도착일", "12월 18일"],
            ["무료 기간(Free Time)", "12월 23일까지"],
            ["오늘", "12월 22일"],
            ["원본 서류", "바이어에게 아직 안 감, 잔금 송금 확인 대기"],
            ["디머리지", "12월 24일부터 컨테이너 하나에 하루 약 15만 원"]
          ]
        },
        "options": [
          {
            "id": "chase-now", "label": "잔금 송금을 바로 확인하고, 포워더에 무료 기간 연장을 묻는다",
            "hint": { "mn": "Үлдэгдэл төлбөрийг шууд шалгаж, тээвэр зууччинаас үнэгүй хугацаа сунгахыг асууна", "vi": "Kiểm tra ngay khoản thanh toán còn lại và hỏi forwarder gia hạn thời gian miễn phí", "en": "Check the balance payment right away and ask the forwarder about extending the free time" },
            "then": [
              {
                "type": "line", "who": "daeri",
                "text": "맞아요. 송금이 확인되면 오늘 서류를 바로 넘기고, 안 되면 바이어에게 마감이 내일이라는 걸 숫자로 알려요.",
                "hint": {
                  "mn": "Зөв. Шилжүүлэг баталгаажвал өнөөдөр баримтаа шууд өгнө, болохгүй бол маргааш дуусна гэдгийг худалдан авагчид тоогоор нь мэдэгдэнэ.",
                  "vi": "Đúng rồi. Nếu xác nhận được tiền thì chuyển chứng từ ngay hôm nay, còn không thì báo người mua bằng con số rằng mai là hạn chót.",
                  "en": "Right. If the payment is confirmed, we release the documents today. If not, we tell the buyer, with numbers, that the deadline is tomorrow."
                }
              }
            ]
          },
          {
            "id": "wait", "label": "바이어가 연락할 때까지 기다린다", "retry": true,
            "hint": { "mn": "Худалдан авагч холбогдох хүртэл хүлээнэ", "vi": "Chờ đến khi người mua liên lạc", "en": "Wait until the buyer gets in touch" },
            "then": [
              {
                "type": "line", "who": "daeri",
                "text": "내일이 무료 기간 마지막 날이에요. 기다리면 모레부터 하루하루 비용이 쌓여요. 다시 봐요.",
                "hint": {
                  "mn": "Маргааш үнэгүй хугацааны сүүлийн өдөр. Хүлээвэл нөгөөдрөөс өдөр бүр зардал хуримтлагдана. Дахиад хараарай.",
                  "vi": "Ngày mai là ngày cuối miễn phí. Nếu chờ thì từ ngày kia chi phí sẽ cộng dồn mỗi ngày. Xem lại nhé.",
                  "en": "Tomorrow is the last free day. If we wait, costs start piling up every day from the day after. Look again."
                }
              }
            ]
          }
        ]
      },
      {
        "type": "say", "id": "forwarder-fix",
        "prompt": "포워더에게 B/L 초안에서 고칠 곳을 정확히 말해요.",
        "example": "과장님, B/L 초안 확인했습니다. 수하인 상호가 ABC TRADNG으로 되어 있는데, ABC TRADING으로 I를 하나 넣어 고쳐 주세요. 나머지 수량, 중량, 선적항은 인보이스와 같습니다. 고친 초안을 받으면 바로 승인하겠습니다.",
        "record": "B/L 초안의 고칠 곳을 포워더에게 전하는 차례",
        "hint": {
          "mn": "Тээвэр зууччинд B/L-ийн төсөлд засах газрыг яг тодорхой хэл.",
          "vi": "Hãy nói chính xác với forwarder chỗ cần sửa trên bản nháp B/L.",
          "en": "Tell the forwarder exactly what to correct on the draft B/L."
        }
      }
    ]
  }
}
```

### ④ 말로 받은 지시를 글로 남기고, 결론부터 보고하기

```json
{
  "addCast": {},
  "scene": {
    "id": "written-and-head-first",
    "title": "말은 메일로, 보고는 결론부터",
    "minutes": 6,
    "place": "lead-talk",
    "steps": [
      {
        "type": "line", "who": "lead",
        "text": "아, 그 A 바이어 건 말이에요. 단가 3%까지는 깎아 줘도 돼요. 오늘 견적 보내요.",
        "hint": {
          "mn": "Тийм ээ, тэр А худалдан авагчийн асуудал. Нэгжийн үнийг 3% хүртэл хямдруулж болно. Өнөөдөр үнийн санал явуул.",
          "vi": "À, vụ người mua A ấy. Đơn giá giảm đến 3% cũng được. Gửi báo giá trong hôm nay nhé.",
          "en": "Oh, about buyer A. You can cut the unit price by up to 3%. Send the quote today."
        }
      },
      {
        "type": "work", "id": "confirm-mail",
        "record": "말로 받은 지시를 메일로 남기는 차례",
        "prompt": "팀장님의 말씀을 어떻게 남길지 메일 초안을 골라요.",
        "hint": {
          "mn": "Багийн ахлагчийн хэлснийг хэрхэн бичгээр үлдээхээ сонго. (1-р төсөл: «Ойлголоо.»; 2-р төсөл: [Баталгаажуулах хүсэлт] А худалдан авагч, нэгжийн үнэ 3% хямдруулах, энэ захиалгаас эхлэн, өнөөдөр үдээс хойш үнийн санал илгээх, зөв бол хариу өгнө үү; 3-р төсөл: имэйлгүйгээр шууд худалдан авагчид илгээх.)",
          "vi": "Hãy chọn bản nháp email để ghi lại lời trưởng nhóm. (Nháp 1: «Em hiểu rồi ạ.»; nháp 2: [Xin xác nhận] Người mua A, giảm đơn giá 3%, áp dụng từ đơn này, gửi báo giá chiều nay, nếu đúng xin anh trả lời; nháp 3: không gửi email, gửi báo giá thẳng cho người mua.)",
          "en": "Pick the email draft that records what the team leader said. (Draft 1: \"Understood.\"; draft 2: [Please confirm] Buyer A, 3% unit price cut, from this order, quote goes out this afternoon, please reply if correct; draft 3: no email, send the quote straight to the buyer.)"
        },
        "tool": {
          "kind": "paper",
          "title": "메일 초안 세 가지",
          "rows": [
            ["초안 1", "팀장님, 단가 건 알겠습니다."],
            ["초안 2", "[확인 요청] A 바이어 단가 3% 인하, 이번 주문부터 적용, 오늘 오후 견적 발송. 맞으면 회신 부탁드립니다."],
            ["초안 3", "메일 없이 바로 바이어에게 3% 깎은 견적을 보낸다."]
          ]
        },
        "options": [
          {
            "id": "draft2", "label": "초안 2",
            "hint": { "mn": "2-р төсөл", "vi": "Bản nháp 2", "en": "Draft 2" },
            "then": [
              {
                "type": "line", "who": "lead",
                "text": "메일 봤어요. 맞아요, 3%로 가요.",
                "action": false,
                "hint": {
                  "mn": "Имэйлийг харлаа. Зөв, 3%-иар явъя.",
                  "vi": "Anh xem email rồi. Đúng, cứ 3% nhé.",
                  "en": "I saw your email. Yes, go with 3%."
                }
              }
            ]
          },
          {
            "id": "draft1", "label": "초안 1", "retry": true,
            "hint": { "mn": "1-р төсөл", "vi": "Bản nháp 1", "en": "Draft 1" },
            "then": [
              {
                "type": "line", "who": "daeri",
                "text": "「알겠습니다」만 있으면 몇 퍼센트였는지, 언제부터인지 남지 않아요. 나중에 말이 바뀌면 지킬 기록이 없어요. 다시 봐요.",
                "hint": {
                  "mn": "«Ойлголоо» гэхэд л хэдэн хувь, хэзээнээс гэдэг нь үлдэхгүй. Дараа нь үг өөрчлөгдвөл хамгаалах бичлэг байхгүй. Дахиад хараарай.",
                  "vi": "Chỉ ghi «Em hiểu rồi» thì không còn lại là bao nhiêu phần trăm, từ khi nào. Sau này lời nói thay đổi thì không có gì để bảo vệ mình. Xem lại nhé.",
                  "en": "\"Understood\" alone doesn't record what percentage or from when. If the instruction changes later, you have nothing to stand on. Look again."
                }
              }
            ]
          },
          {
            "id": "draft3", "label": "초안 3", "retry": true,
            "hint": { "mn": "3-р төсөл", "vi": "Bản nháp 3", "en": "Draft 3" },
            "then": [
              {
                "type": "line", "who": "daeri",
                "text": "바이어에게 나간 단가는 되돌리기 어려워요. 말로 받은 지시는 꼭 글로 한 번 확인받고 보내요. 다시 봐요.",
                "hint": {
                  "mn": "Худалдан авагчид явсан үнийг буцаахад хэцүү. Амаар авсан үүргийг заавал бичгээр нэг баталгаажуулаад илгээ. Дахиад хараарай.",
                  "vi": "Đơn giá đã gửi người mua thì khó rút lại. Chỉ thị bằng lời nhất định phải được xác nhận bằng văn bản một lần rồi mới gửi. Xem lại nhé.",
                  "en": "A price that has gone to the buyer is hard to take back. Get a spoken instruction confirmed in writing once before sending. Look again."
                }
              }
            ]
          }
        ]
      },
      {
        "type": "line", "who": "lead",
        "text": "그런데 아까 포워더 전화는 뭐였어요? 요점만 말해 줘요.",
        "hint": {
          "mn": "Дашрамд, түрүүн тээвэр зууччны утас юу байсан бэ? Гол санааг нь л хэлээрэй.",
          "vi": "Mà cuộc gọi của forwarder lúc nãy là gì vậy? Nói ý chính thôi nhé.",
          "en": "By the way, what was that call from the forwarder? Just give me the point."
        }
      },
      {
        "type": "say", "id": "head-first",
        "prompt": "결론, 원인, 대안, 팀장님이 정해 주셔야 할 것 순서로 보고해요.",
        "example": "팀장님, 결론부터 말씀드리면 10일 배 선적이 17일 배로 밀렸습니다. 원인은 선복 부족이고, 대안은 항공 전환인데 운임이 약 네 배입니다. 바이어에게 알리는 것과 대안 선택을 오늘 정해 주셔야 합니다.",
        "record": "결론부터 보고하는 차례",
        "hint": {
          "mn": "Дүгнэлт, шалтгаан, өөр арга, багийн ахлагчийн шийдэх зүйл гэсэн дарааллаар тайлагна.",
          "vi": "Hãy báo cáo theo thứ tự: kết luận, nguyên nhân, phương án thay thế, rồi điều trưởng nhóm cần quyết định.",
          "en": "Report in this order: the conclusion, the cause, the alternative, and what the team leader needs to decide."
        }
      }
    ]
  }
}
```

## 5. 붙일 때 확인할 것

1. 샘플을 붙인 뒤 `node --test experiences/path-vr/tests/workday-engine.test.mjs`와 장면표 검사가 그대로 통과하는지 봐요.
2. 새 `say`, `work`, `relay`의 `record`는 기록지에 그대로 실려요. `tools/path-workday-phrases.mjs`로 `engine/record-phrases.mjs`를 다시 만들어 같은 커밋에 올려요.
3. 무역 장면표에는 아직 `allowedTerms`가 없어요. 위 샘플은 금지 낱말 일곱 개를 쓰지 않았지만, 실제 제도 이름(예: 원산지 관련 공식 절차 이름)을 넣게 되면 그 이름 전체를 `allowedTerms`에 등록해요.
4. 장면이나 보기를 고치면 `i18n/trade-office/<언어>.json` 번역 묶음을 만들어야 해요(지금은 무역 번역 묶음 폴더가 없어요).
