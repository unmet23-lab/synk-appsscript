// 「제2의 나」 옷 가게 — 여덟 벌의 글과 가게 화면 글(2026-11-05, 시안 experiences/drama/shop/shop-items.mjs에서 옮김).
// · id는 서버 옷장 목록(experiences/drama/qa/제2의나-20261102/사진시험/룩목록.mjs)과 같다. 서버 메뉴에 있는 옷만 가게에 나온다.
// · 옷 글(이름 · 한 줄 · 이야기 · 소재 · 핏 · 길이 · 함께 입기)은 학생 화면 언어로 보인다 — 무엇을 사는지 알아야 하니까.
//   스타일 팁은 배우는 자리라 문장 · 색 이름을 늘 한국어로 두고, 낱말 뜻과 문장 뜻 한 줄을 학생 언어로 더한다(ko 화면이면 뜻 줄만).
// · wear의 [[…]]는 가게 안 다른 옷(pair)으로 넘어가는 글자 링크다. 그림에 보이는 것만 쓴다(없는 소재 · 단추를 지어내지 않는다).
// · 값은 없다(옷 가게 재화 09-20 보류). 몽골어는 세 겹 대조(역번역 · 교정 · 문법 채점) 뒤 싣는다.

/** 가게 차례 · 그림 · 스타일 팁(한국어). art = me2-assets/shop-<art>-front|back.webp */
export const SHOP_ITEMS = [
 {id:'outfit-trench',art:'trench',pair:'outfit-cardigan',colors:[['베이지색','#CDB592'],['흰색','#F6F5F1'],['연청색','#9DB4CC']],
  tip:'흰 티에 {연청} 바지, 흰 운동화면 {꾸안꾸} 봄 코디가 돼요.',words:[['연청','연청'],['꾸안꾸','꾸안꾸']]},
 {id:'outfit-cardigan',art:'cardigan',pair:'outfit-trench',colors:[['버터색','#EBD36C'],['흰색','#F6F5F1'],['연청색','#9DB4CC']],
  tip:'버터색은 흰색이나 {연청}과 만나면 더 {화사해요}. 아래는 연청 바지, 신발은 흰 운동화로.',words:[['연청','연청'],['화사해요','화사하다']]},
 {id:'outfit-varsity',art:'varsity',colors:[['빨간색','#A8222C'],['크림색','#EFE6D2'],['검은색','#1E1E20']],
  tip:'빨간색이 세니까 나머지는 흰 티 · 검정 바지처럼 {무채색}으로 차분하게 맞춰 주세요.',words:[['무채색','무채색']]},
 {id:'outfit-bomber',art:'bomber',colors:[['카키색','#5E6A3E'],['회색','#9A9B9D'],['검은색','#1E1E20']],
  tip:'카키엔 회색 · 검정이 잘 어울려요. 검정 바지에 운동화면 {데일리룩}으로 딱이에요.',words:[['데일리룩','데일리룩']]},
 {id:'outfit-rugby',art:'rugby',colors:[['남색','#1F2A44'],['크림색','#EFE6D2'],['베이지색','#CDB592']],
  tip:'줄무늬가 있으니 바지는 베이지 {무지} 면바지로. 무늬는 한 곳에만 두면 깔끔해요.',words:[['무지','무지']]},
 {id:'outfit-leather',art:'leather',colors:[['검은색','#1E1E20'],['흰색','#F6F5F1'],['회색','#9A9B9D']],
  tip:'바지 · 신발까지 검정으로 맞추면 {올블랙}. 안에 흰 티 한 장만 두면 답답하지 않아요.',words:[['올블랙','올블랙']]},
 {id:'outfit-denim',art:'denim',pair:'outfit-vest',colors:[['연청색','#9DB4CC'],['진청색','#2E4566'],['흰색','#F6F5F1']],
  tip:'청재킷에 청바지를 입는 {청청 패션}은 위아래 색 진하기를 다르게 하면 촌스럽지 않아요.',words:[['청청 패션','청청 패션']]},
 {id:'outfit-vest',art:'vest',pair:'outfit-denim',colors:[['크림색','#EFE6D2'],['베이지색','#CDB592'],['하늘색','#B9CDE6']],
  tip:'크림 조끼엔 베이지 바지로 {톤온톤}, 셔츠의 하늘색이 작은 {포인트}가 돼요.',words:[['톤온톤','톤온톤'],['포인트','포인트']]},
];

/** 옷 글 — 언어마다. spec = [소재, 핏, 길이]. tip = 팁 문장의 뜻(ko에는 없음). words = 팁 낱말의 쉬운 뜻. */
export const ITEM_TEXT={
 ko:{
  'outfit-trench':{name:'짧은 트렌치코트',note:'면 개버딘 · 허리끈 · 허벅지 중간 길이',
   story:'3월 아침 캠퍼스는 생각보다 쌀쌀해요. 허벅지 중간에서 끝나는 짧은 기장이라 강의실 계단을 바삐 올라도 걸리지 않고, 허리끈을 묶으면 단정하게, 풀면 편하게 입을 수 있어요.',
   spec:['면 100 · 촘촘한 개버딘','어깨는 맞고 아래로 살짝 퍼지는 핏','총장 88cm · 허벅지 중간'],wear:'[[버터색 카디건]] 위에 걸치고, 허리끈은 뒤로 느슨하게',
   words:{연청:'「연한 청색」을 줄인 말. 물이 빠진 밝은 청바지 색',꾸안꾸:'「꾸민 듯 안 꾸민 듯」을 줄인 말. 애쓰지 않은 것처럼 자연스럽게 멋을 낸 차림'}},
  'outfit-cardigan':{name:'버터색 카디건',note:'도톰한 면 니트 · 단추 하나만 잠근 · 흰 티와 함께',
   story:'봄볕을 닮은 노랑이에요. 도톰한 면 니트라 아침저녁 바람에도 든든하고, 단추 하나만 잠가 흰 티를 살짝 보이면 얼굴빛이 한결 밝아 보여요.',
   spec:['면 100 · 도톰한 짜임','어깨가 살짝 내려오는 넉넉한 핏','총장 58cm · 엉덩이에 살짝 걸침'],wear:'쌀쌀한 날엔 [[짧은 트렌치코트]] 안에',
   words:{연청:'「연한 청색」을 줄인 말. 물이 빠진 밝은 청바지 색',화사해요:'밝고 환해서 눈에 띄게 예쁘다'}},
  'outfit-varsity':{name:'빨간 야구 점퍼',note:'울 몸판 · 크림색 가죽 소매 · 줄무늬 밑단',
   story:'축제 날 응원석에서 가장 먼저 눈에 띄는 빨강이에요. 울 몸판에 크림색 가죽 소매를 달았고, 글자나 패치는 일부러 넣지 않아서 어느 학교에서 입어도 내 옷 같아요.',
   spec:['몸판 울 80 · 나일론 20, 소매 소가죽','줄무늬 밑단이 허리에서 잡아 주는 핏','총장 62cm · 허리뼈 바로 아래'],wear:'앞은 열어 두고 흰 티와 함께',
   words:{무채색:'흰색 · 회색 · 검은색처럼 색깔이 없는 색'}},
  'outfit-bomber':{name:'카키 항공 점퍼',note:'나일론 MA-1 · 회색 티와 함께',
   story:'가볍고 바람을 잘 막는 나일론이라 가방에 넣고 다니기 좋아요. 왼팔의 작은 지퍼 주머니에는 학생증이 딱 들어가요.',
   spec:['겉감 나일론 100 · 안감 폴리에스터','몸판은 넉넉하고 소매 · 밑단은 고무단으로 모이는 핏','총장 66cm · 엉덩이 위'],wear:'회색 티 위에, 지퍼는 반쯤만 올려서',
   words:{데일리룩:'매일 편하게 입기 좋은 차림'}},
  'outfit-rugby':{name:'남색 줄무늬 럭비 셔츠',note:'굵은 줄무늬 · 흰 깃',
   story:'굵은 남색 줄과 하얀 깃, 오래 입어도 질리지 않는 캠퍼스의 기본이에요. 도톰한 면이라 한 장만 입어도 모양이 잘 살아요.',
   spec:['면 100 · 깃 면 트윌','살짝 여유 있는 핏','총장 68cm · 엉덩이 위'],wear:'단추는 하나만 풀고, 깃은 세우지 않고 눕혀서',
   words:{무지:'무늬가 없는 것. 예: 무지 티, 무지 바지'}},
  'outfit-leather':{name:'검정 가죽 재킷',note:'부드러운 가죽 · 은색 지퍼 · 흰 티와 함께',
   story:'부드러운 가죽이라 처음 입는 날부터 몸에 익은 듯 편해요. 흰 티 하나만 받쳐 입어도 공연 날 룩이 완성돼요.',
   spec:['소가죽 · 안감 폴리에스터 · 은색 지퍼','허리에서 끝나는 짧고 단정한 핏','총장 56cm · 허리뼈 바로 아래'],wear:'앞 지퍼는 열어 두고, 소매 지퍼는 반쯤',
   words:{올블랙:'위아래를 모두 검은색으로 맞춘 차림'}},
  'outfit-denim':{name:'연청 데님 재킷',note:'오버핏 · 흰 티와 함께',
   story:'물 빠진 연청이라 무엇과 입어도 잘 어울려요. 넉넉한 오버핏이라 안에 니트 조끼나 카디건을 겹쳐 입어도 답답하지 않아요.',
   spec:['면 100 · 12온스 데님 · 은색 단추','어깨가 내려오는 오버핏','총장 66cm · 엉덩이 위'],wear:'[[니트 조끼와 셔츠]] 위에 겹쳐서',
   words:{'청청 패션':'청재킷과 청바지를 함께 입는 차림'}},
  'outfit-vest':{name:'니트 조끼와 셔츠',note:'크림색 V넥 조끼 · 하늘색 면 셔츠',
   story:'도서관 가는 날의 정답 같은 조합이에요. 크림색 V넥 조끼 아래로 하늘색 셔츠 깃과 소매가 살짝 보여서 단정하지만 답답하지 않아요.',
   spec:['조끼 울 50 · 아크릴 50, 셔츠 면 100','조끼는 몸에 맞게, 셔츠는 넉넉하게','셔츠 총장 74cm · 조끼 아래로 한 뼘'],wear:'추운 날엔 [[연청 데님 재킷]] 안에',
   words:{톤온톤:'같은 색 계열을 진하기만 달리해 맞춰 입는 것',포인트:'눈길이 가게 살짝 더한 색이나 장식'}},
 },
 en:{
  'outfit-trench':{name:'Short trench coat',note:'Cotton gabardine · belt · mid-thigh length',
   story:'Campus mornings in March are chillier than you’d think. It stops at mid-thigh, so it won’t get in your way when you rush up the lecture-hall stairs. Tie the belt for a neat look, or leave it loose for an easy one.',
   spec:['100% cotton · tightly woven gabardine','Fitted at the shoulders, flaring slightly toward the hem','Total length 88 cm · mid-thigh'],wear:'Over the [[butter-yellow cardigan]], with the belt tied loosely at the back',
   tip:'A white tee, light-wash jeans and white sneakers make an effortless spring outfit.',
   words:{연청:'Short for 연한 청색, “light blue”: the colour of faded, light-wash jeans',꾸안꾸:'Short for 꾸민 듯 안 꾸민 듯, “dressed up, but not quite”: a natural, effortless look'}},
  'outfit-cardigan':{name:'Butter-yellow cardigan',note:'Chunky cotton knit · one button done up · with a white tee',
   story:'A yellow like spring sunshine. The chunky cotton knit keeps you warm in the morning and evening breeze, and with one button done up and a little white tee showing, your face looks brighter.',
   spec:['100% cotton · chunky knit','Relaxed fit with slightly dropped shoulders','Total length 58 cm · just over the hips'],wear:'Under the [[short trench coat]] on chilly days',
   tip:'Butter yellow looks brighter next to white or light-wash denim. Wear light-wash jeans and white sneakers.',
   words:{연청:'Short for 연한 청색, “light blue”: the colour of faded, light-wash jeans',화사해요:'Bright and cheerful in a way that catches the eye'}},
  'outfit-varsity':{name:'Red varsity jacket',note:'Wool body · cream leather sleeves · striped hem',
   story:'On festival day, this red is the first thing you spot in the cheering section. Cream leather sleeves on a wool body, and no letters or patches on purpose — so it feels like yours, whatever school you go to.',
   spec:['Body 80% wool · 20% nylon, sleeves cowhide','The striped rib hem holds it in at the waist','Total length 62 cm · just below the waist'],wear:'Open at the front, with a white tee',
   tip:'Red is strong, so keep everything else calm and neutral — a white tee and black trousers.',
   words:{무채색:'Colours without a hue, like white, grey and black'}},
  'outfit-bomber':{name:'Khaki bomber jacket',note:'Nylon MA-1 · with a grey tee',
   story:'Light, wind-blocking nylon, so it’s easy to keep in your bag. The small zip pocket on the left sleeve fits your student ID perfectly.',
   spec:['Shell 100% nylon · lining polyester','Roomy body, gathered with ribbing at the cuffs and hem','Total length 66 cm · above the hips'],wear:'Over a grey tee, zipped only halfway up',
   tip:'Khaki goes well with grey and black. Black trousers and sneakers make it a perfect everyday look.',
   words:{데일리룩:'An outfit that’s easy to wear every day'}},
  'outfit-rugby':{name:'Navy striped rugby shirt',note:'Wide stripes · white collar',
   story:'Bold navy stripes and a white collar — a campus basic you won’t get tired of. The thick cotton keeps its shape even worn on its own.',
   spec:['100% cotton · cotton twill collar','Slightly relaxed fit','Total length 68 cm · above the hips'],wear:'One button undone, collar folded down rather than popped',
   tip:'It’s already striped, so go for plain beige chinos. Keeping the pattern in one place looks clean.',
   words:{무지:'Without a pattern. e.g. 무지 티, a plain tee; 무지 바지, plain trousers'}},
  'outfit-leather':{name:'Black leather jacket',note:'Soft leather · silver zips · with a white tee',
   story:'The leather is soft, so it feels broken in from the very first day. Add just a white tee underneath and your gig-night look is done.',
   spec:['Cowhide · polyester lining · silver zips','Short, neat fit that ends at the waist','Total length 56 cm · just below the waist'],wear:'Front zip open, sleeve zips halfway',
   tip:'Go black all the way down to your trousers and shoes for all-black. One white tee underneath keeps it from feeling heavy.',
   words:{올블랙:'An outfit that’s black from top to bottom'}},
  'outfit-denim':{name:'Light-wash denim jacket',note:'Oversized · with a white tee',
   story:'A faded light wash that goes with anything. It’s oversized, so you can layer a knit vest or a cardigan underneath without feeling squeezed.',
   spec:['100% cotton · 12 oz denim · silver buttons','Oversized fit with dropped shoulders','Total length 66 cm · above the hips'],wear:'Layered over the [[knit vest and shirt]]',
   tip:'For double denim, make the top and bottom different shades and it never looks dated.',
   words:{'청청 패션':'Wearing a denim jacket with jeans'}},
  'outfit-vest':{name:'Knit vest and shirt',note:'Cream V-neck vest · light-blue cotton shirt',
   story:'The go-to combo for a library day. The light-blue shirt collar and cuffs peek out from under the cream V-neck vest, so it looks neat without feeling stiff.',
   spec:['Vest 50% wool · 50% acrylic, shirt 100% cotton','Fitted vest, relaxed shirt','Shirt length 74 cm · a hand’s width below the vest'],wear:'Under the [[light-wash denim jacket]] on cold days',
   tip:'Beige trousers with the cream vest make it tone-on-tone, and the light-blue shirt becomes a small accent.',
   words:{톤온톤:'Matching shades of one colour, only lighter or darker',포인트:'A touch of colour or detail added to catch the eye'}},
 },
 mn:{
  'outfit-trench':{name:'Богино тренч цув',note:'Хөвөн габардин · бүс · гуяны дунд хүрэх урт',
   story:'Гуравдугаар сарын өглөө кампус бодсоноос илүү сэрүүн байдаг. Гуяны дунд хүрэх богино урттай тул лекцийн танхимын шатаар яаран өгсөхөд саад болохгүй. Бүсээ бүсэлбэл цэгцтэй, сул орхивол чөлөөтэй харагдана.',
   spec:['100% хөвөн · нягт нэхсэн габардин','Мөрөндөө таарч, доошоо бага зэрэг тэлсэн','Нийт урт 88 см · гуяны дунд хүртэл'],wear:'Дотор нь [[цайвар шар кардиган]] өмсөж, бүсийг ар талд нь сул зангидна',
   tip:'Цагаан подволк, цайвар цэнхэр жинсэн өмд, цагаан пүүз өмсвөл хэт гоёлгүй ч гоё хаврын хувцаслалт болно.',
   words:{연청:'«연한 청색» (цайвар цэнхэр) гэсэн үгийн товчлол. Угаалгаар цайсан жинсэн өмдний өнгө',꾸안꾸:'«꾸민 듯 안 꾸민 듯» (гоёсон ч юм шиг, гоёогүй ч юм шиг) гэсэн хэллэгийн товчлол. Хичээгээгүй мэт энгийн, атлаа гоё хувцаслалт'}},
  'outfit-cardigan':{name:'Цайвар шар кардиган',note:'Бүдүүн хөвөн сүлжмэл · ганц товч товчилсон · цагаан подволктой',
   story:'Хаврын нарны туяа шиг шар өнгө. Бүдүүн хөвөн сүлжмэл тул өглөө, оройн салхинд ч дулаахан. Ганц товчийг нь л товчилж, цагаан подволкоо бага зэрэг харуулбал царай тань илүү гэгээлэг харагдана.',
   spec:['100% хөвөн · бүдүүн сүлжмэл','Мөр нь бага зэрэг унасан, чөлөөтэй загвар','Нийт урт 58 см · ташаанд бага зэрэг хүрнэ'],wear:'Сэрүүн өдөр гадуур нь [[богино тренч цув]] өмсөнө',
   tip:'Цайвар шар өнгө цагаан эсвэл цайвар цэнхэртэй хослоход илүү гэгээлэг харагдана. Доор нь цайвар цэнхэр жинсэн өмд, цагаан пүүз өмсөөрэй.',
   words:{연청:'«연한 청색» (цайвар цэнхэр) гэсэн үгийн товчлол. Угаалгаар цайсан жинсэн өмдний өнгө',화사해요:'Гэгээлэг, тод, нүд булаам гоё харагдах'}},
  'outfit-varsity':{name:'Улаан бейсболын хүрэм',note:'Ноосон их бие · цөцгий өнгийн арьсан ханцуй · судалтай уян доод зах',
   story:'Баярын өдөр хөгжөөн дэмжигчдийн дунд хамгийн түрүүнд анзаарагдах улаан өнгө. Ноосон их биед нь цөцгий өнгийн арьсан ханцуй залгасан бөгөөд үсэг, нөхөөс зориуд хийгээгүй тул аль сургуульд өмссөн ч өөрийн хувцас шиг санагдана.',
   spec:['Их бие 80% ноос · 20% нейлон, ханцуй үхрийн арьс','Судалтай уян доод зах нь бүсэлхийг барина','Нийт урт 62 см · бүсэлхийн яг доор'],wear:'Урдаа задгай, цагаан подволктой',
   tip:'Улаан хүрэм их тод тул бусад хувцсандаа даруухан өнгө сонгоорой. Жишээ нь цагаан подволк, хар өмд сайн зохино.',
   words:{무채색:'Цагаан, саарал, хар зэрэг тод өнгөгүй, саармаг өнгө'}},
  'outfit-bomber':{name:'Хаки өнгийн бомбер хүрэм',note:'Нейлон MA-1 · саарал подволктой',
   story:'Хөнгөн, салхи сайн хаадаг нейлон тул цүнхэндээ хийгээд явахад тохиромжтой. Зүүн ханцуйн жижиг цахилгаантай халаасанд оюутны үнэмлэх яг багтана.',
   spec:['Гадар 100% нейлон · доторлогоо полиэстер','Бие нь чөлөөтэй, ханцуй, доод зах нь уян захаар хумигдана','Нийт урт 66 см · ташаанаас дээш'],wear:'Саарал подволк дээр, цахилгааныг нь хагас хүртэл л татна',
   tip:'Хаки өнгөнд саарал, хар өнгө сайн зохино. Хар өмд, пүүзтэй бол өдөр тутмын хувцаслалтад яг тохирно.',
   words:{데일리룩:'Өдөр бүр тухтай өмсөхөд тохиромжтой хувцаслалт'}},
  'outfit-rugby':{name:'Хар хөх судалтай регби цамц',note:'Өргөн судал · цагаан зах',
   story:'Хар хөх өргөн судал, цагаан зах — удаан өмссөн ч уйдахгүй кампусын үндсэн хувцас. Зузаан хөвөн тул дангаар нь өмссөн ч хэлбэрээ сайн барина.',
   spec:['100% хөвөн · зах нь хөвөн твил','Бага зэрэг чөлөөтэй загвар','Нийт урт 68 см · ташаанаас дээш'],wear:'Нэг товчийг нь тайлж, захыг нь босгохгүй хэвтүүлнэ',
   tip:'Судалтай учраас доор нь беж өнгийн хээгүй хөвөн өмд өмсөөрэй. Хээг ганц газар л байлгавал цэвэрхэн харагдана.',
   words:{무지:'Хээ угалзгүй гэсэн үг. Жишээ нь: «무지 티» — хээгүй подволк, «무지 바지» — хээгүй өмд'}},
  'outfit-leather':{name:'Хар арьсан хүрэм',note:'Зөөлөн арьс · мөнгөлөг цахилгаан · цагаан подволктой',
   story:'Зөөлөн арьс тул анх өмссөн өдрөөсөө л биед дассан мэт тухтай. Дотор нь ганц цагаан подволк өмсөхөд л концертын өдрийн төрх бүрдэнэ.',
   spec:['Үхрийн арьс · доторлогоо полиэстер · мөнгөлөг цахилгаан','Бүсэлхийд дуусах богино, цэгцтэй загвар','Нийт урт 56 см · бүсэлхийн яг доор'],wear:'Урд цахилгааныг задгай орхиж, ханцуйн цахилгааныг хагас хүртэл татна',
   tip:'Өмд, гутлаа хүртэл хараар хослуулбал бүхэлдээ хар төрх болно. Дотор нь ганц цагаан подволк өмсвөл хэт бараан харагдахгүй.',
   words:{올블랙:'Дээрээс доош бүгдийг хар өнгөөр хослуулсан хувцаслалт'}},
  'outfit-denim':{name:'Цайвар жинсэн хүрэм',note:'Оверсайз загвар · цагаан подволктой',
   story:'Угаалгаар цайсан цайвар цэнхэр өнгөтэй тул юутай ч зохино. Оверсайз чөлөөтэй загвар тул дотор нь сүлжмэл хантааз эсвэл кардиган давхарлаж өмссөн ч давчуу биш.',
   spec:['100% хөвөн · 12 oz зузаан жинс · мөнгөлөг товч','Мөр нь унасан оверсайз загвар','Нийт урт 66 см · ташаанаас дээш'],wear:'Дотор нь [[сүлжмэл хантааз, цамц]] давхарлаж өмсөнө',
   tip:'Жинсэн хүрэм, жинсэн өмдийг хослуулахдаа дээд, доод хэсгийн өнгийг бараан, цайвраар ялгавал хуучны загвартай харагдахгүй.',
   words:{'청청 패션':'Жинсэн хүрэм, жинсэн өмдийг хамт өмсөх хувцаслалт'}},
  'outfit-vest':{name:'Сүлжмэл хантааз, цамц',note:'Цөцгий өнгийн V захтай хантааз · цайвар цэнхэр хөвөн цамц',
   story:'Номын сан явах өдөрт хамгийн тохиромжтой хослол. Цөцгий өнгийн V захтай хантаазны доороос цайвар цэнхэр цамцны зах, ханцуй бага зэрэг харагдах тул цэгцтэй ч давчуу биш.',
   spec:['Хантааз 50% ноос · 50% акрил, цамц 100% хөвөн','Хантааз биед таарсан, цамц чөлөөтэй','Цамцны урт 74 см · хантаазнаас нэг төө доош'],wear:'Хүйтэн өдөр гадуур нь [[цайвар жинсэн хүрэм]] өмсөнө',
   tip:'Цөцгий өнгийн хантаазтай беж өнгийн өмд өмсвөл нэг өнгийн хослол болж, цамцны цайвар цэнхэр өнгө нь жижиг онцлох өнгө болно.',
   words:{톤온톤:'Нэг төрлийн өнгийг зөвхөн бараан, цайвраар нь ялгаж хослуулах',포인트:'Анхаарал татахаар нэмсэн өнгө эсвэл чимэглэл'}},
 },
};

/** 서버 메뉴 가운데 가게가 그릴 수 있는 옷 — 가게 차례 그대로. 서버가 모르는 옷은 팔지 않는다. */
export function shopItemsFor(menu){const ids=new Set((menu?.looks||[]).filter(x=>x.group==='outfit').map(x=>x.id));return SHOP_ITEMS.filter(x=>ids.has(x.id));}
/** 그 옷의 지금 — 도착한 판(입은 나) · 오는 중인 판(배송 · 지연) · 가장 최근이 실패면 실패. looks는 최근 것부터. */
export function shopEntry(looks,id){
 const mine=(looks||[]).filter(x=>x.item===id);
 const arrived=mine.find(x=>x.state==='arrived')||null,flight=mine.find(x=>x.state==='shipping'||x.state==='delayed')||null;
 const failed=!flight&&mine[0]?.state==='failed'?mine[0]:null;
 return {arrived,flight,failed,state:flight?flight.state:arrived?'arrived':failed?'failed':'open'};
}

/** 포장 단계 — 처음 한 번은 전 과정, 다음부터 first 아닌 것만. 누르면 바로 끝으로. 주문 답이 아직이면 「출발」 앞에서 기다린다. */
export const PACK_STEPS=[
 {id:'lift',ms:750,first:true},
 {id:'wrap',ms:1000,first:true},
 {id:'box',ms:850},
 {id:'tape',ms:750},
 {id:'label',ms:800,first:true},
 {id:'go',ms:650},
];

/** 인화지 손글씨 — 늘 한국어(제2의 나가 사진 아래 적은 글). 서체 조각 me2-assets/shop-pencil.woff2에 이 글자들이 든다(experiences/drama/shop/qa/서체굽기.mjs). */
export const PRINT_PLACE='학생 식당에서';
const kstDay=at=>{if(at===null||at===undefined||at==='')return null;const d=new Date(at);if(!Number.isFinite(d.getTime()))return null;const kst=new Date(d.getTime()+9*3600000);return `${kst.getUTCMonth()+1}월 ${kst.getUTCDate()}일`;};
export const printNote=at=>{const day=kstDay(at);return day?`${day}, ${PRINT_PLACE}`:PRINT_PLACE;};
/** 인화지 뒷면 손글씨(11-06) — 도착한 날과 옷 이름 두 줄. 서체에 가운뎃점이 없어 줄로 나눈다. 글자는 PRINT_BACK_WORD와 옷 한국어 이름에서만 나온다(서체 조각). */
export const PRINT_BACK_WORD='도착';
export const printBack=(at,name)=>{const day=kstDay(at);return day?`${day} ${PRINT_BACK_WORD}
${name}`:name;};

/** 가게 화면 글 — 한 자리 한 언어, 빠진 언어는 한국어. */
export const SHOP_TEXT={
 ko:{shop:'캠퍼스 옷 가게',kicker:'새 학기 · {n}벌',title:'오늘 뭐 입지?',rail:'옷 {n}벌 — 끌어서 넘기고, 눌러서 자세히',hint:'끌어서 넘기고, 눌러서 자세히',more:'자세히 보기',
  closet:'내 옷장',closetCount:'내 옷장 — 받은 옷과 배송 중인 옷 {n}벌',close:'닫기',prev:'앞 옷',next:'다음 옷',detail:'옷 자세히',view:'보는 쪽',front:'앞',back:'뒤',worn:'입은 나',
  material:'소재',fit:'핏',length:'길이',pair:'함께 입기',tipHead:'스타일 팁',
  order:'입어 보기',orderHelp:'내 사진에 입혀서 보내 드려요. 보통 몇 시간 안에, 늦어도 내일까지 도착해요.',waitNote:'배송 중 · 도착하면 내 옷장에 걸려요',
  arrivedOn:'{date}에 도착했어요.',wear:'이 옷으로 갈아입기',takeOff:'벗기',wearing:'입고 있어요',redoLook:'다시 입어 보기',failed:'이번에는 잘 안 됐어요',again:'다시 해 볼게요',
  off:'지금은 사진관이 잠시 쉬고 있어요.',full:'옷장이 가득 찼어요.',error:'잠시 연결이 안 됐어요. 조금 뒤에 다시 해 주세요.',limit:'이번 주에는 다시 입어 보기를 충분히 했어요. 다음 주에 다시 할 수 있어요.',
  lift:'옷걸이에서 조심히 내리는 중',wrap:'구김 가지 않게 얇은 종이로 감싸는 중',box:'상자에 담는 중',tape:'테이프로 꼼꼼히 봉하는 중',label:'송장 붙이는 중',go:'출발했어요',
  skip:'눌러서 건너뛰기',hold:'조금만 기다려 주세요',packFail:'포장을 못 했어요 — 다시 해 주세요',
  sent:'출발했어요 — 늦어도 내일까지 도착해요',wore:'이 옷으로 갈아입었어요',tookOff:'옷을 벗었어요',again2:'다시 입혀서 보내 드릴게요',
  track:'배송 조회',tOrdered:'주문 받음',tSent:'사진관에 보냄',tSoon:'곧 사진관에 보내요',tMaking:'내 사진에 입혀 보는 중',tEta:'도착 예정',etaBy:'늦어도 {when} 전',etaSoon:'곧 도착해요',tDelayed:'배송 지연 — {date} 출발',
  shipping:'배송 중',arrived:'도착',labelHead:'나의 서울 드라마 · 캠퍼스 옷 가게',labelTo:'받는 곳',labelToValue:'내 옷장 · 제2의 나',labelItem:'내용물',labelItemValue:'{name} 1벌',labelFrom:'보낸 곳',labelFromValue:'캠퍼스 옷 가게',
  entryNote:'옷 {n}벌 · 골라서 입어 봐요',entryOpen:'옷 가게 열기',entryMine:'도착 {a} · 배송 중 {s}',wordOpen:'뜻 보기',failedTag:'잘 안 됐어요',readKo:'한국어로 읽기',readKoOff:'한국어 접기',etaLate:'조금 늦어지고 있어요',today:'오늘 {time}',tomorrow:'내일 {time}',lateBox:'사진관이 붐벼서 {date}에 보내요',wornAlt:'이 옷을 입은 내 사진',newMark:'도착',mine:'내 옷',delayedTag:'배송 지연',
  arrivedSay:'{name}{이} 도착했어요',flipPrint:'인화지 뒤집기 — 뒷면 손글씨 보기',
  lateOff:'{name}{은} 못 보냈어요. 지금은 사진관이 잠시 쉬고 있어요.',lateFull:'{name}{은} 못 보냈어요. 옷장이 가득 찼어요.',lateFail:'{name}{은} 포장을 못 했어요 — 다시 해 주세요'},
 en:{shop:'Campus Clothing Store',kicker:'New semester · {n} pieces',title:'What should I wear today?',rail:'{n} pieces — drag to browse, tap for details',hint:'Drag to browse, tap for details',more:'See details',
  closet:'My wardrobe',closetCount:'My wardrobe — {n} pieces received or on the way',close:'Close',prev:'Previous',next:'Next',detail:'Item details',view:'View',front:'Front',back:'Back',worn:'On me',
  material:'Material',fit:'Fit',length:'Length',pair:'Wear it with',tipHead:'Style tip',
  order:'Try it on',orderHelp:'We’ll dress your photo in it and send it to you. Usually within a few hours, tomorrow at the latest.',waitNote:'On its way · it’ll hang in your wardrobe when it arrives',
  arrivedOn:'Arrived on {date}.',wear:'Change into this',takeOff:'Take it off',wearing:'Wearing',redoLook:'Try it on again',failed:'This one didn’t work out',again:'Try again',
  off:'The photo studio is closed for now.',full:'Your wardrobe is full.',error:'Connection problem. Please try again in a moment.',limit:'You’ve tried things on again plenty this week. You can do it again next week.',
  lift:'Taking it carefully off the hanger',wrap:'Wrapping it in tissue paper so it won’t crease',box:'Putting it in the box',tape:'Taping the box shut',label:'Sticking on the shipping label',go:'On its way!',
  skip:'Tap to skip',hold:'Just a moment',packFail:'We couldn’t pack it — please try again',
  sent:'On its way — it’ll arrive by tomorrow at the latest',wore:'You changed into it',tookOff:'You took it off',again2:'We’ll dress your photo again and send it',
  track:'Delivery status',tOrdered:'Order received',tSent:'Sent to the photo studio',tSoon:'Going to the photo studio soon',tMaking:'Dressing your photo',tEta:'Arrives',etaBy:'by {when} at the latest',etaSoon:'Arriving soon',tDelayed:'Delayed — leaves {date}',
  shipping:'On its way',arrived:'New',labelHead:'My Seoul Drama · Campus Clothing Store',labelTo:'To',labelToValue:'My wardrobe · Second me',labelItem:'Contents',labelItemValue:'1 × {name}',labelFrom:'From',labelFromValue:'Campus Clothing Store',
  entryNote:'{n} pieces · pick one and try it on',entryOpen:'Open the store',entryMine:'{a} arrived · {s} on the way',wordOpen:'Show meaning',failedTag:'Didn’t work',readKo:'Read it in Korean',readKoOff:'Hide the Korean',etaLate:'Running a little late',today:'today {time}',tomorrow:'tomorrow {time}',lateBox:'The photo studio is busy, so it goes out on {date}',wornAlt:'My photo wearing this',newMark:'New',mine:'Mine',delayedTag:'Delayed',
  arrivedSay:'Arrived: {name}',flipPrint:'Flip the print — see the note on the back',
  lateOff:'{name}: not sent — the photo studio is closed for now.',lateFull:'{name}: not sent — your wardrobe is full.',lateFail:'{name}: we couldn’t pack it — please try again'},
 mn:{shop:'Кампусын хувцасны дэлгүүр',kicker:'Шинэ семестр · {n} хувцас',title:'Өнөөдөр юу өмсөх вэ?',rail:'{n} хувцас — чирч үзээд, дарж дэлгэрэнгүйг хараарай',hint:'Чирч үзээд, дарж дэлгэрэнгүйг хараарай',more:'Дэлгэрэнгүй',
  closet:'Миний шүүгээ',closetCount:'Миний шүүгээ — ирсэн болон хүргэлтэд гарсан {n} хувцас',close:'Хаах',prev:'Өмнөх',next:'Дараах',detail:'Хувцасны дэлгэрэнгүй',view:'Харах тал',front:'Урд тал',back:'Ар тал',worn:'Өмссөн би',
  material:'Материал',fit:'Хэлбэр',length:'Урт',pair:'Хослуулах',tipHead:'Загварын зөвлөгөө',
  order:'Өмсөж үзэх',orderHelp:'Үүнийг өмссөн таны зургийг илгээнэ. Ихэвчлэн хэдэн цагийн дотор, хамгийн удаандаа маргааш ирнэ.',waitNote:'Хүргэлтэд гарсан · ирэхээрээ таны шүүгээнд өлгөгдөнө',
  arrivedOn:'Ирсэн өдөр: {date}.',wear:'Үүнийг өмсөх',takeOff:'Тайлах',wearing:'Өмссөн',redoLook:'Дахин өмсөж үзэх',failed:'Энэ удаад бүтсэнгүй',again:'Дахин оролдох',
  off:'Одоогоор зургийн газар түр амарч байна.',full:'Таны шүүгээ дүүрсэн байна.',error:'Холболт түр тасарлаа. Хэсэг хугацааны дараа дахин оролдоорой.',limit:'Энэ долоо хоногт хангалттай олон удаа өмсөж үзлээ. Ирэх долоо хоногт дахин оролдож болно.',
  lift:'Өлгүүрээс болгоомжтой буулгаж байна',wrap:'Үрчлээтэхгүйн тулд нимгэн цаасаар ороож байна',box:'Хайрцагт хийж байна',tape:'Хайрцгийг скочоор сайтар битүүмжилж байна',label:'Хүргэлтийн хуудас нааж байна',go:'Хүргэлтэд гарлаа',
  skip:'Дарж алгасах',hold:'Түр хүлээнэ үү',packFail:'Савлаж чадсангүй — дахин оролдоно уу',
  sent:'Хүргэлтэд гарлаа — хамгийн удаандаа маргааш ирнэ',wore:'Үүнийг өмслөө',tookOff:'Хувцсаа тайллаа',again2:'Дахин өмсүүлж илгээнэ',
  track:'Хүргэлтийн явц',tOrdered:'Захиалга хүлээн авсан',tSent:'Зургийн газар руу илгээсэн',tSoon:'Удахгүй зургийн газар руу илгээнэ',tMaking:'Энэ хувцсыг өмссөн зургийг тань бэлдэж байна',tEta:'Ирэх хугацаа',etaBy:'{when} гэхэд',etaSoon:'Удахгүй ирнэ',tDelayed:'Хүргэлт хоцорч байна — гарах өдөр: {date}',
  shipping:'Хүргэлтэд гарсан',arrived:'Ирсэн',labelHead:'My Seoul Drama · Кампусын хувцасны дэлгүүр',labelTo:'Хүлээн авагч',labelToValue:'Миний шүүгээ · Хоёр дахь би',labelItem:'Агуулга',labelItemValue:'{name} — 1 ширхэг',labelFrom:'Илгээгч',labelFromValue:'Кампусын хувцасны дэлгүүр',
  entryNote:'{n} хувцас · сонгоод өмсөж үзээрэй',entryOpen:'Дэлгүүрт орох',entryMine:'Ирсэн {a} · Хүргэлтэд {s}',wordOpen:'Утгыг харах',failedTag:'Бүтсэнгүй',readKo:'Солонгосоор унших',readKoOff:'Солонгос эх бичвэрийг хаах',etaLate:'Бага зэрэг хоцорч байна',today:'өнөөдөр {time}',tomorrow:'маргааш {time}',lateBox:'Зургийн газар завгүй байгаа тул илгээх өдрийг хойшлууллаа: {date}',wornAlt:'Үүнийг өмссөн миний зураг',newMark:'Ирлээ',mine:'Минийх',delayedTag:'Хоцорч байна',
  arrivedSay:'{name} ирлээ',flipPrint:'Зургийн ар талыг харах — гараар бичсэн тэмдэглэл',
  lateOff:'{name}: илгээгдсэнгүй — одоогоор зургийн газар түр амарч байна.',lateFull:'{name}: илгээгдсэнгүй — таны шүүгээ дүүрсэн байна.',lateFail:'{name}: савлаж чадсангүй — дахин оролдоно уу'},
};
