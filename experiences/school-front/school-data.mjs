// 새솔대학교 자리 · 물건 · 불 — 화면이 읽는 표(승인 시안 2판 그대로, 글은 세 언어).
// 물건 하나 = 지금 기능 하나. route는 host.open에 넘기는 값이고 panel이 있으면 학교 안에서 바로 연다.
// 자물쇠는 없다. 이야기에서 아직 안 만난 놀이는 「N화에서 처음 만나요 · 먼저 해 볼래요」를 달고 누르면 연다.
import {sawEpisode} from './school-people-lines.mjs';

const t=(ko,en,mn)=>Object.freeze({ko,en,mn});
export const LANG_NAMES=Object.freeze({ko:'한국어',en:'English',mn:'Монгол'});

// 물건: key(우표 열쇠) · 이름 · 사진 속 자리(그림 픽셀) · 그 자리 사람이 하는 말 · 여는 길 · 이야기에서 처음 만나는 회차(meets)
const item=(key,name,at,say,route,more={})=>Object.freeze({key,name,...at,say,route:Object.freeze(route),...more});
// 2화의 오디션 공고는 두 꿈에 하나다(학교 방송국 가을 축제 특별 기획의 「학교 축제 신인 공개 오디션」, 웹드라마 「안녕, 서울」 주연 한 명 ·
// docs/WORLD_그룹합류_설계_20261207.md 3-1). 방은 꿈마다 달라도 「꿈 장면」 자리의 말은 같은 공고를 가리킨다.
// 이 말은 하린이 하고, 하린은 2화를 마친 학생만 만난다. 그래서 같이 오디션을 본 사이의 말이다.
const DREAM_POSTER=t('축제 신인 오디션, 우리 같이 봤잖아. 네 장면은 여기서 다시 봐.','We did the festival’s newcomer audition together, remember? Rewatch your scenes here.','Фестивалийн шинэ авьяастны шалгаруулалтад хоёулаа хамт орсон шүү дээ. Өөрийнхөө хэсгийг эндээс дахин үз.');
// 하린을 만나기 전에는 아무도 말하지 않는다. 여는 곳이 없어 안내판에 글로만 보일 때 쓴다(sayOf).
const DREAM_POSTER_BEFORE=t('축제 신인 오디션 공고 봤어? 네 장면은 여기서 다시 봐.','Seen the poster for the festival’s newcomer audition? Rewatch your scenes here.','Фестивалийн шинэ авьяастны шалгаруулалтын зарыг харсан уу? Өөрийнхөө хэсгийг эндээс дахин үз.');
// 「내 길」 자리의 신발과 대본: 하린은 2화에서 처음 만나 학생이 무엇을 챙겨 왔는지 모르니 보고 묻는다.
// 같은 글이 하린을 만나기 전에도 말하는 이 없이 안내판에 보인다(서울행 기록이 없어 내 길이 열리지 않는 학생). 묻는 글이라 그 학생에게도 맞다.
const DREAM_ROOMS={
 idol:{name:t('연습실','Practice room','Бэлтгэлийн өрөө'),go:t('연습실로','To the practice room','Бэлтгэлийн өрөө рүү'),photo:'assets/v2/r-rehearsal.webp',w:941,h:1672,fx:480,fy:800,
  place:t('말하기를 연습하는 방이에요.','A room for practising speaking.','Ярианы дасгал хийдэг өрөө.'),
  hello:t('마이크 비었어. 먼저 잡아.','The mic’s free. Grab it.','Микрофон сул байна. Түрүүлээд ав.'),
  items:[
   item('stage-0',t('꿈 장면','Dream scenes','Мөрөөдлийн хэсэг'),{x:205,y:505,r:210,z:1.1},DREAM_POSTER,{kind:'drama',gameId:'drama'},{phoneOnly:true,before:DREAM_POSTER_BEFORE}),
   item('stage-1',t('말하기 연습','Speaking','Ярианы дасгал'),{x:356,y:770,r:190,z:1.12},t('마이크 잡아. 말하기 여섯 가지 다 여기 있어.','Grab the mic. All six speaking types are here.','Микрофоноо ав. Ярианы зургаан төрөл бүгд энд бий.'),{kind:'speaking'},{phoneOnly:true}),
   item('stage-2',t('말의 리듬','Rhythm','Ярианы хэмнэл'),{x:116,y:1010,r:130,z:1.12,ty:.55},t('박자 타면 말도 붙어. 들어 봐.','Catch the beat and the words stick.','Хэмнэлд орвол үг ч тогтоно. Сонсоод үз.'),{kind:'game',gameId:'rhythm'}),
   item('stage-3',t('내 길 · 내 객석','My road','Миний зам'),{x:807,y:978,r:160,z:1.12},t('그 신발, 서울 올 때 챙겨 온 거지? 네 길도 여기서 봐.','You packed those shoes for Seoul, right? Your road starts here too.','Чи тэр гутлаа Сөүлд ирэхдээ авчирсан биз дээ? Түүнээс хойш туулсан замаа эндээс харж болно.'),{kind:'road'}),
  ]},
 actor:{name:t('대본 읽는 방','Script room','Зохиол унших өрөө'),go:t('대본 읽는 방으로','To the script room','Зохиол унших өрөө рүү'),photo:'assets/v2/r-script.webp',w:941,h:1672,fx:386,fy:760,
  place:t('대본을 소리 내어 읽는 방이에요.','A room for reading scripts out loud.','Зохиолыг чанга уншдаг өрөө.'),
  hello:t('자리 비었어. 먼저 앉아.','There’s a seat free. Sit down.','Суудал сул байна. Түрүүлээд суу.'),
  items:[
   item('stage-0',t('꿈 장면','Dream scenes','Мөрөөдлийн хэсэг'),{x:135,y:480,r:270,z:1.02},DREAM_POSTER,{kind:'drama',gameId:'drama'},{phoneOnly:true,before:DREAM_POSTER_BEFORE}),
   item('stage-1',t('말하기 연습','Speaking','Ярианы дасгал'),{x:318,y:960,r:180,z:1.02,cx:386,ty:.5},t('마이크 잡아. 말하기 여섯 가지 다 여기 있어.','Grab the mic. All six speaking types are here.','Микрофоноо ав. Ярианы зургаан төрөл бүгд энд бий.'),{kind:'speaking'},{phoneOnly:true}),
   item('stage-2',t('말의 리듬','Rhythm','Ярианы хэмнэл'),{x:590,y:968,r:150,z:1.02,cx:390,ty:.5},t('박자 맞춰 읽어 봐. 말이 살아나.','Read it on the beat. The line comes alive.','Хэмнэлтэй уншаад үз. Үг амилна.'),{kind:'game',gameId:'rhythm'}),
   item('stagea-3',t('내 길 · 내 객석','My road','Миний зам'),{x:330,y:1400,r:340,z:1.02},t('그 대본, 서울 올 때 챙겨 온 거지? 네 길도 여기서 봐.','You packed that script for Seoul, right? Your road starts here too.','Чи тэр зохиолоо Сөүлд ирэхдээ авчирсан биз дээ? Түүнээс хойш туулсан замаа эндээс харж болно.'),{kind:'road'}),
  ]},
};
export const ROOMS=Object.freeze({
 union:{name:t('학생회관','Student Union','Оюутны төв'),go:t('학생회관으로','To the Student Union','Оюутны төв рүү'),photo:'assets/v2/r-union.webp',w:941,h:1672,fx:500,fy:760,who:'imo',
  place:t('오늘 쓸 말을 배우는 곳이에요.','Where you learn today’s words.','Өнөөдөр хэрэглэх үгээ сурдаг газар.'),
  hello:t('어서 와. 여기선 오늘 쓸 말부터 해.','Come on in. We start with today’s words.','Орж ир. Өнөөдөр хэрэглэх үгнээс эхэлдэг юм.'),
  items:[
   item('union-0',t('1화 영상 보기','Watch episode 1','1-р ангийн бичлэг үзэх'),{x:650,y:830,r:240,z:1.04,cx:500,ty:.37},t('1화, 여기서 시작했잖아. 다시 보고 싶으면 들어와.','Episode 1 started here. Come in and see it again.','1-р анги эндээс эхэлсэн. Дахин үзмээр бол орж ир.'),{kind:'road',episode:1}),
   item('union-1',t('다음 레슨','Next lesson','Дараагийн хичээл'),{x:670,y:1060,r:190,z:1.04,cx:500,ty:.52},t('오늘 메뉴 보이지? 그게 오늘 공부야.','See today’s menu? That’s your lesson.','Өнөөдрийн цэсийг харж байна уу? Тэр чинь өнөөдрийн хичээл.'),{kind:'lesson',mode:'learn'}),
   item('union-2',t('생활 다섯 묶음','Five topics','Амьдралын таван сэдэв'),{x:322,y:795,r:230,z:1.04,cx:500,ty:.35},t('어디 갈지 모르겠으면 이거 봐. 다섯 묶음이야.','Not sure where to go? Five topics, right here.','Хаашаа явахаа мэдэхгүй бол үүнийг хар. Таван сэдэв бий.'),{kind:'lesson',mode:'packs'}),
  ]},
 cafe:{name:t('동아리 카페','Club café','Клубын кафе'),go:t('동아리 카페로','To the club café','Клубын кафе рүү'),photo:'assets/v2/r-cafe.webp',w:821,h:1915,fx:410,fy:860,who:'seoha',
  place:t('주문할 때 쓰는 말을 연습하는 곳이에요.','Where you practise ordering.','Захиалахдаа хэлдэг үгээ дасгалжуулдаг газар.'),
  hello:t('왔어요? 오늘 당번은 저예요. 당번 더 구해요.','You made it. I’m on shift today. We need more helpers.','Ирчихэв үү? Өнөөдрийн жижүүр нь би. Дахиад жижүүр хайж байна.'),
  items:[
   item('cafe-0',t('말 랠리','Talk rally','Үгийн ралли'),{x:405,y:1174,r:280,z:1.06},t('말을 주고받아요. 탁구처럼요.','Trade lines, like table tennis.','Ширээний теннис шиг үг солилцоно.'),{kind:'game',gameId:'rally'},{meets:3}),
   item('cafe-1',t('카페에서 말하기','Café talk','Кафед ярих'),{x:606,y:833,r:210,z:1.14},t('주문할 때 쓰는 말, 여기서 연습해요.','Practise what you say when ordering.','Захиалахдаа хэлдэг үгээ энд дасгалжуулна.'),{kind:'cafe'}),
   item('cafe-2',t('주문 폭주','Order rush','Захиалгын шуурга'),{x:763,y:886,r:130,z:1.16},t('주문이 밀려요! 잘 듣고 빨리 만들어요.','Orders are piling up! Listen and make them fast.','Захиалга овоорлоо! Сайн сонсоод хурдан хийгээрэй.'),{kind:'game',gameId:'order'},{meets:3}),
   item('cafe-3',t('싱크타운 카페','Sync Town café','Синктаун кафе'),{x:466,y:431,r:250,z:1.08},t('언젠가 이런 간판, 직접 달아요. 조금 더 배우면요.','One day you’ll hang your own sign. A little more Korean first.','Хэзээ нэгэн цагт ийм хаягийг өөрөө зүүнэ шүү. Жаахан л сурчихвал.'),{kind:'town',place:'cafe'}),
  ]},
 library:{name:t('도서관','Library','Номын сан'),go:t('도서관으로','To the library','Номын сан руу'),photo:'assets/v2/r-library.webp',w:941,h:1672,fx:469,fy:888,who:'moon',
  place:t('시험 공부를 하는 곳이에요.','Where you study for the test.','Шалгалтын хичээл хийдэг газар.'),
  hello:t('시험 공부는 여기서요. 조용한 자리예요.','Study for the test here. It’s a quiet spot.','Шалгалтын хичээлээ энд хийгээрэй. Чимээгүй газар.'),
  items:[
   item('library-0',t('TOPIK 읽기','Reading','Уншлага'),{x:330,y:1175,r:271,z:1.08},t('읽기는 여기서요. 4급 문형 문제가 있어요.','Reading’s here, with level 4 grammar questions.','Уншлага энд бий. 4-р түвшний дүрмийн асуулт байгаа.'),{kind:'topik4',section:'reading'},{panel:'topik4'}),
   item('library-1',t('다시 보기','Review','Давталт'),{x:412,y:1392,r:246,z:1.04,cx:461},t('다시 볼 말부터 봐요. 오래 안 걸려요.','Start with the words to review. It won’t take long.','Давтах үгнээсээ эхэл. Удахгүй.'),{kind:'review'},{panel:'review'}),
   item('library-2',t('TOPIK 듣기','Listening','Сонсгол'),{x:438,y:1011,r:156,z:1.14},t('듣기는 눈 감고 먼저 들어 봐요.','Listening: try it first with your eyes closed.','Сонсголыг эхлээд нүдээ аниад сонс.'),{kind:'topik4',section:'listening'},{panel:'topik4'}),
   item('library-3',t('TOPIK 쓰기','Writing','Бичих'),{x:724,y:1175,r:197,z:1.12},t('쓰기는 51번부터 54번까지 있어요.','Writing has questions 51 to 54.','Бичих хэсэгт 51-ээс 54 хүртэл асуулт бий.'),{kind:'writing'}),
   item('library-4',t('시험처럼 풀기','Timed practice','Шалгалт шиг бодох'),{x:687,y:1015,r:156,z:1.1},t('시험지 올려 뒀어요. 점수는 안 매겨요.','There’s a test on the desk. No scores.','Шалгалтын хуудас тавьсан. Оноо тавихгүй.'),{kind:'mock'},{panel:'mock'}),
   item('library-5',t('빈칸 베기','Blank slice','Хоосон зай зүсэх'),{x:650,y:1364,r:139,z:1.14},t('빈칸에 맞는 말을 베어 내요. 놀면서요.','Slice the right word into the blank.','Хоосон зайд тохирох үгийг зүсээрэй.'),{kind:'game',gameId:'blank'},{meets:4}),
   item('home',t('4급 지키기','Keep level 4','4-р түвшнээ хадгалах'),{x:100,y:840,r:140,z:1.08},t('성적은 2년 동안 쓸 수 있어요. 날짜를 적어 두면 편해요.','A result is valid for two years. It helps to note the date.','Дүн хоёр жил хүчинтэй. Өдрөө тэмдэглэвэл амар.'),{kind:'keep4'},{panel:'keep4',id:'keep4'}),
  ]},
 board:{name:t('게시판','Notice board','Мэдээллийн самбар'),go:t('게시판으로','To the notice board','Мэдээллийн самбар руу'),photo:'assets/v2/r-board.webp',w:941,h:1672,fx:470,fy:760,who:'jiho',
  place:t('공지와 다시 볼 말이 붙는 곳이에요.','Where notices and words to review go up.','Зарлал, давтах үг наадаг газар.'),
  hello:t('규정상, 게시물은 일주일만 붙어 있어요.','By the rules, notices stay up for one week.','Дүрмээр бол зарлал долоо хоног л байрлана.'),
  items:[
   item('board-0',t('이번 주 계획','This week','Энэ долоо хоног'),{x:606,y:430,r:140,z:1,cx:490,ty:.193},t('이번 주 계획은 여기 있습니다. 오늘 칸은 이거예요.','This week’s plan is here. Today’s box is this one.','Энэ долоо хоногийн төлөвлөгөө энд бий. Өнөөдрийнх нь энэ.'),{kind:'week'},{panel:'week'}),
   item('board-1',t('다시 보기','Review','Давталт'),{x:665,y:1045,r:300,z:1,cx:490,ty:.561},t('다시 볼 말은 이 종이에 있습니다.','The words to review are on this sheet.','Давтах үгс энэ цаасан дээр бий.'),{kind:'review'},{panel:'review'}),
   item('board-2',t('게시판 해독','Board decode','Самбар тайлах'),{x:255,y:1050,r:300,z:1,cx:490,ty:.564},t('공고문 읽는 법, 여기서 익혀요.','Learn to decode notices here.','Зарлал унших аргыг эндээс сур.'),{kind:'game',gameId:'board'},{meets:6}),
   item('board-3',t('알림 받기','Reminders','Сануулга'),{x:280,y:490,r:300,z:1,cx:490,ty:.229},t('공지는 제가 알려 드립니다. 저녁 8시 괜찮아요?','I’ll remind you. Is 8 pm okay?','Би сануулж өгье. Оройн 8 цаг болох уу?'),{kind:'reminder'},{panel:'reminder'}),
   item('board-4',t('입장 검사','Entry check','Нэвтрэх шалгалт'),{x:700,y:555,r:140,z:1,cx:490,ty:.268},t('스태프는 입구를 봐요. 표 확인해 보실래요?','Staff work the gate. Want to check tickets?','Ажилтнууд үүдийг хариуцна. Тасалбар шалгаад үзэх үү?'),{kind:'game',gameId:'entry'},{meets:5}),
  ]},
 office:{name:t('국제처','International Office','Гадаад харилцааны алба'),go:t('국제처로','To the International Office','Гадаад харилцааны алба руу'),photo:'assets/v2/r-office.webp',w:940,h:1672,fx:470,fy:900,who:'park',
  place:t('서류 일을 보는 곳이에요.','Where paperwork gets done.','Бичиг баримтын ажил хийдэг газар.'),
  hello:t('서류 일은 여기서 봐 드립니다. 천천히 보세요.','I handle the paperwork here. Take your time.','Бичиг баримтын ажлыг энд хийж өгнө. Аажуухан хараарай.'),
  items:[
   item('office-0',t('언어 · 설정','Settings','Хэл · Тохиргоо'),{x:141,y:1320,r:140,z:1.02,cx:470,ty:.56},t('화면 언어, 소리, 계정은 여기서 바꾸실 수 있습니다.','You can change language, sound and account here.','Хэл, дуу, бүртгэлээ эндээс солино.'),{kind:'settings'},{panel:'settings'}),
   item('office-1',t('내 위치 · 짧은 진단','My level','Миний түвшин'),{x:703,y:1262,r:140,z:1.02,cx:470,ty:.56},t('내 위치 판과 짧은 진단은 여기 있습니다.','Your level and a short check are here.','Түвшин болон товч шалгалт энд бий.'),{kind:'position'},{panel:'position'}),
   item('office-2',t('학습 목표 · 시험 정보','Goal · exam','Зорилго · Шалгалт'),{x:438,y:1372,r:250,z:1.02,cx:470,ty:.56},t('목표와 시험일을 적어 주시면 그에 맞춰 안내해 드립니다.','Write your goal and exam date, and we’ll guide you from there.','Зорилго, шалгалтын өдрөө бичвэл түүнд нь тааруулж чиглүүлнэ.'),{kind:'goal'},{panel:'goal'}),
   item('office-3',t('학생증 · 내 모습','My ID','Оюутны үнэмлэх'),{x:723,y:1506,r:160,z:1.02,cx:470,ty:.56},t('학생증은 여기서 확인하실 수 있습니다.','You can check your student ID here.','Оюутны үнэмлэхээ эндээс харж болно.'),{kind:'id'},{panel:'id'}),
  ]},
 gate:{name:t('정문 밖','Off campus','Хаалганы гадаа'),go:t('정문 밖으로','Off campus','Хаалганы гадагш'),photo:'assets/v2/r-gate.webp',w:941,h:1671,fx:520,fy:800,who:'taeo',
  place:t('학교 밖 서울을 만나는 곳이에요.','Where Seoul begins.','Сургуулийн гаднах Сөүлтэй уулздаг газар.'),
  hello:t('학교 밖으로 나가면 서울이에요.','Past the gate, it’s Seoul.','Сургуулиас гарвал Сөүл.'),
  items:[
   item('gate-0',t('MT 레이스','School trip race','MT уралдаан'),{x:182,y:1474,r:210,z:1,cx:386},t('MT(학교 단체 여행) 가는 길이에요. 달려 봐요.','MT means the school trip. Let’s ride!','MT (сургуулийн хамт олны аялал) явах зам. Уралдаад үзье.'),{kind:'game',gameId:'racing'},{meets:4}),
   item('gate-1',t('환승 러시','Subway rush','Метро солих'),{x:350,y:850,r:260,z:1,cx:560},t('환승 한번 해 볼래요? 은근 어려워요.','Try a transfer? It’s harder than it looks.','Метро сольж үзэх үү? Бодсоноос хэцүү шүү.'),{kind:'game',gameId:'subway'},{meets:1}),
   item('gate-2',t('찰칵 낱말','Snap words','Зураг авч үг сур'),{x:790,y:850,r:240,z:1.04,cx:600},t('보이는 걸 찰칵, 낱말로 바꿔요.','Snap what you see into words.','Харсан зүйлээ зураг авч үг болгоорой.'),{kind:'game',gameId:'snap'},{meets:1}),
   item('gate-3',t('싱크타운','Sync Town','Синктаун'),{x:815,y:1115,r:220,z:1.04,cx:600},t('우리 동네예요. 조금 더 배우면 같이 가요.','That’s our neighbourhood. A little more Korean, then let’s go.','Манай хороолол. Жаахан сурчихаад хамт явъя.'),{kind:'town'}),
  ]},
 classroom:{name:t('강의실','Classroom','Анги'),go:t('강의실로','To the classroom','Анги руу'),photo:'assets/v2/r-class.webp',w:941,h:1672,fx:520,fy:760,who:'moon',conditional:'classroom',
  place:t('우리 반 강의실이에요.','Your class meets here.','Манай ангийн танхим.'),
  hello:t('우리 반 강의실이에요. 빈자리에 앉아요.','This is our classroom. Take any seat.','Манай ангийн танхим. Сул суудалд суугаарай.'),
  items:[
   item('classroom-0',t('코스 쓰기','Course writing','Курсын бичих'),{x:228,y:1460,r:260,z:1.04,ty:.705},t('공책에 써 오면 제가 봐 드려요.','Write it in your notebook and I’ll read it.','Дэвтэртээ бичээд ирвэл би уншиж өгье.'),{kind:'classroom',part:'writing'}),
   item('classroom-1',t('우리 반 수업','Class lesson','Ангийн хичээл'),{x:608,y:564,r:360,z:1.2},t('오늘 문법은 칠판에 적어 뒀어요.','Today’s grammar is on the board.','Өнөөдрийн дүрмийг самбарт бичсэн.'),{kind:'classroom',part:'lesson'}),
   item('classroom-2',t('이번 주 과제','Homework','Гэрийн даалгавар'),{x:708,y:1454,r:220,z:1.04,ty:.7},t('이번 주 과제는 이 종이에 있어요.','This week’s homework is on this sheet.','Энэ долоо хоногийн даалгавар энэ цаасан дээр бий.'),{kind:'classroom',part:'homework'}),
   item('classroom-3',t('반 연결','Join a class','Ангид нэгдэх'),{x:798,y:1134,r:200,z:1.04,ty:.5},t('빈자리 있어요. 반 코드만 있으면 돼요.','There’s a free seat. You just need a class code.','Сул суудал бий. Ангийн код л хэрэгтэй.'),{kind:'classroom',part:'join'}),
  ]},
});
export const ROOM_ORDER=Object.freeze(['union','library','office','board','gate','cafe','stage','classroom']);
export const DREAMS=Object.freeze({idol:t('아이돌의 꿈','An idol’s dream','Айдолын мөрөөдөл'),actor:t('배우의 꿈','An actor’s dream','Жүжигчний мөрөөдөл')});
export const otherDream=dream=>dream==='actor'?'idol':'actor';
export function roomOf(id,dream='idol'){
 if(id==='stage')return {id,who:'harin',...DREAM_ROOMS[dream==='actor'?'actor':'idol']};
 return Object.hasOwn(ROOMS,id)?{id,...ROOMS[id]}:null;
}
export const itemId=it=>it.id||it.key;
// 물건에 달린 말: 그 자리 사람을 아직 만나지 않았으면 만나기 전의 글(before)이 먼저다. 대부분의 물건은 before가 없어 말이 하나다.
export const sayOf=(it,met)=>!met&&it.before||it.say;
export const stampOf=it=>`assets/is/${it.key}.webp`;

// ── 캠퍼스 건물 ── 줄 차례는 사진의 왼쪽 → 오른쪽. x · y는 창밖 판 좌표. lit은 켜지는 불 조각.
export const PLATE=Object.freeze({w:941,h:2036,ext:364});
export const PLACES=Object.freeze([
 {id:'union',does:t('생활 한국어','Daily Korean','Өдөр тутмын солонгос хэл'),x:230,y:1190,lit:'union'},
 {id:'library',does:t('TOPIK 공부','TOPIK study','TOPIK бэлтгэл'),x:150,y:800,lit:'library'},
 {id:'office',does:t('내 위치 · 목표','My level · goal','Түвшин · зорилго'),x:300,y:660,lit:'office'},
 {id:'board',does:t('다시 보기','Review','Давталт'),x:462,y:985,lit:'board'},
 {id:'gate',does:t('서울 놀이','Games in Seoul','Сөүлийн тоглоом'),x:552,y:790,lit:'gate'},
 {id:'cafe',does:t('카페에서 말하기','Café talk','Кафед ярих'),x:800,y:1150,lit:'cafe'},
 {id:'stage',does:t('말하기','Speaking','Ярих'),x:820,y:800,lit:'hall'},
]);
// 반 학생에게만 생기는 강의실. 국제처와 같은 본관 건물에 있다.
export const CLASSROOM_PLACE=Object.freeze({id:'classroom',does:t('우리 반 수업','Class lesson','Ангийн хичээл'),x:300,y:690,lit:'office'});
export const placesFor=state=>state?.classroom===true?[...PLACES,CLASSROOM_PLACE]:PLACES;
export const LIT_PIECES=Object.freeze({
 union:{x:.00425,w:.42933,y:.59725,h:.30403},cafe:{x:.6525,w:.3475,y:.68762,h:.12868},library:{x:.00213,w:.36769,y:.50884,h:.11739},hall:{x:.73964,w:.26036,y:.50196,h:.15619},
 board:{x:.39745,w:.18491,y:.62279,h:.07957},office:{x:.07758,w:.37726,y:.46464,h:.10511},gate:{x:.40595,w:.36026,y:.51768,h:.10216},
});
export const litSrc=(id,dream)=>id==='hall'?`assets/dusk-l-hall-${dream==='actor'?'actor':'idol'}.webp`:`assets/dusk-l-${id}.webp`;

// ── 불 ── 불은 「이미 가 본 곳」 표시일 뿐이다. 잠금도 벌도 아니고 다시 꺼지지 않는다. 있는 기록에서 계산만 한다.
export function computeCampusLights({arrival=null,progress={},seenPlaces=[],dream='idol'}={}){
 const p=progress||{},seen=new Set(Array.isArray(seenPlaces)?seenPlaces:[]),n=value=>Number(value)||0;
 const passed=['card','left'].includes(arrival?.stage)||(Array.isArray(arrival?.scenes)&&arrival.scenes.length>0);
 const saw=episode=>sawEpisode(arrival,episode);
 const actor=dream==='actor';
 return {
  gate:passed||seen.has('gate'),
  office:passed||seen.has('office')||(actor&&saw(4)),
  union:saw(1)||n(p.lessons)>0||seen.has('union')||(actor?saw(2):saw(7)),
  cafe:n(p.cafeVisits)>0||n(p.orders)>0||seen.has('cafe'),
  library:n(p.reading)+n(p.listening)+n(p.writing)+n(p.blank)+n(p.topik4)>0||seen.has('library'),
  stage:true,
  board:n(p.boardDecode)>0||seen.has('board'),
  classroom:seen.has('classroom'),
 };
}

/** 「가 본 곳」: 그 자리에 들어갔거나, 그 자리 물건을 열었거나, 그 자리에서 공부한 기록이 있다. 불 켜기(꿈 · 이야기)와는 다르다. */
const ROOM_PROGRESS=Object.freeze({union:['lessons'],cafe:['cafeVisits','orders'],library:['reading','listening','writing','blank','topik4'],board:['boardDecode']});
export function beenTo(id,{seenPlaces=[],visited=[],progress={},dream='idol'}={}){
 const room=roomOf(id,dream);
 return !!room&&(seenPlaces.includes(id)||room.items.some(it=>visited.includes(itemId(it)))||(ROOM_PROGRESS[id]||[]).some(key=>Number(progress?.[key])>0));
}

// ── 오늘 갈 곳 ── plan.selected.route → 자리(설계 8절 표). 추천이 없으면 자리를 찍지 않는다(null).
const GAME_ROOM=Object.freeze({blank:'library',rhythm:'stage',order:'cafe',rally:'cafe',board:'board',entry:'board',subway:'gate',snap:'gate',racing:'gate',runner:'gate',drama:'stage'});
export function roomOfRoute(selected){
 if(!selected)return null;
 switch(selected.route){
  case 'lesson':return selected.packId==='cafe'?'cafe':'union';
  case 'review':return 'board';
  case 'practice':case 'mock':case 'writing':case 'topik4':return 'library';
  case 'speaking':case 'drama':return 'stage';
  case 'position':return 'office';
  case 'game':return GAME_ROOM[selected.gameId]||null;
  default:return null;
 }
}
/** 그 추천이 열리는 물건의 차례. 없으면 -1(자리까지만 안내한다). */
export function itemOfRoute(selected,dream='idol'){
 const id=roomOfRoute(selected),room=id&&roomOf(id,dream);
 if(!room)return -1;
 // 도서관의 4급 문형 · 4급 모의고사는 TOPIK II 4급 목표 학생의 것이다. 앱이 그 학생이 아니라고 알리면(topik4:false) 자리까지만 안내한다(undefined는 예전 그대로).
 if((selected.route==='practice'||selected.route==='mock')&&selected.topik4===false)return -1;
 const kind=selected.route==='practice'?'topik4':selected.route==='lesson'&&selected.packId==='cafe'?'cafe':selected.route;
 return room.items.findIndex(it=>it.route.kind===kind&&(kind!=='game'||it.route.gameId===selected.gameId)&&(kind!=='lesson'||it.route.mode==='learn')&&(kind!=='topik4'||(it.route.section||'reading')===(/listening/.test(selected.skillId||'')?'listening':'reading')));
}

// ── 먼저 해 볼래요 ── 자물쇠가 아니다. 아직 안 본 회차의 놀이에 다는 한 줄이고, 눌러도 그대로 열린다.
export function firstMeet(it,arrival){
 if(!it?.meets||sawEpisode(arrival,it.meets))return null;
 return {episode:it.meets,locked:false,text:t(`${it.meets}화에서 처음 만나요`,`You’ll meet this in episode ${it.meets}`,`${it.meets}-р ангид анх таарна`),action:t('먼저 해 볼래요','Try it first','Түрүүлээд үзье')};
}

// ── 학교 사람 벽 ── 사람마다 맡는 일(자리 · 물건). @home = 오늘의 하루, @hangul = 한글 처음부터.
const does=(...rows)=>Object.freeze(rows.map(([room,id])=>Object.freeze({room,id})));
export const PEOPLE=Object.freeze({
 seoha:{room:'cafe',photo:'assets/v2/p-seoha.webp',face:'assets/v2/f-seoha.webp',line:t('오늘 뭐 할지 모르겠으면\n저한테 와요.','Not sure what to do today? Come find me.','Өнөөдөр юу хийхээ мэдэхгүй бол надад ирээрэй.'),does:does(['@home','home'],['cafe','cafe-1'],['cafe','cafe-2'],['cafe','cafe-0'],['@hangul','hangul'])},
 moon:{room:'library',photo:'assets/v2/p-moon.webp',face:'assets/v2/f-moon.webp',line:t('시험 공부는 도서관에서요.\n모르는 거 있으면 언제든지 와요.','Study for the test at the library. Ask me anything, any time.','Шалгалтын хичээлээ номын санд. Мэдэхгүй зүйл байвал хэзээ ч ирээрэй.'),does:does(['library','library-0'],['library','library-2'],['library','library-3'],['library','library-4'],['library','library-5'])},
 imo:{room:'union',photo:'assets/v2/p-imo.webp',face:'assets/v2/f-imo.webp',line:t('어서 와.\n여기선 오늘 쓸 말부터 해.','Come on in. We start with today’s words.','Орж ир. Өнөөдөр хэрэглэх үгнээс эхэлдэг юм.'),does:does(['union','union-1'],['union','union-2'],['union','union-0'])},
 jiho:{room:'board',photo:'assets/v2/p-jiho.webp',face:'assets/v2/f-jiho.webp',line:t('규정상, 공지는 제가 붙입니다.\n다시 볼 말도 붙여 둬요.','By the rules, I put up the notices. Words to review go up too.','Дүрмээр бол зарлалыг би наадаг. Давтах үгсийг ч наана.'),does:does(['board','board-1'],['board','board-0'],['board','board-3'],['board','board-2'],['board','board-4'])},
 harin:{room:'stage',photo:'assets/v2/p-harin.webp',face:'assets/v2/f-harin.webp',photoActor:'assets/v2/p-harin-a.webp',faceActor:'assets/v2/f-harin-a.webp',line:t('웬일로 내가 먼저 왔네.\n말하기는 여기서 해.','For once I’m first. Speaking happens here.','Юу ч болов би түрүүлээд ирлээ. Ярианы дасгалыг энд хийдэг.'),lineActor:t('웬일로 내가 먼저 왔네.\n대본은 여기서 읽어.','For once I’m first. We read scripts here.','Юу ч болов би түрүүлээд ирлээ. Зохиолыг энд уншдаг.'),does:does(['stage','stage-1'],['stage','stage-0'],['stage','stage-2'],['stage','stage-3'])},
 taeo:{room:'gate',photo:'assets/v2/p-taeo.webp',face:'assets/v2/f-taeo.webp',line:t('학교 밖은 제 담당이에요.\n길 잃으면 제 잘못이고요.','Off campus is my department. If you get lost, that’s on me.','Сургуулийн гадна талыг би хариуцдаг. Төөрвөл миний буруу.'),does:does(['gate','gate-1'],['gate','gate-2'],['gate','gate-0'],['gate','gate-3'])},
 park:{room:'office',photo:'assets/v2/p-park.webp',face:'assets/v2/f-park.webp',line:t('국제처 담당 박입니다.\n서류 일은 여기서 봐 드립니다.','I’m Park from the International Office. I handle the paperwork here.','Гадаад харилцааны албаны Пак. Бичиг баримтын ажлыг энд хийж өгнө.'),does:does(['office','office-1'],['office','office-2'],['office','office-3'],['office','office-0'])},
});
export function personView(id,dream='idol'){
 const p=PEOPLE[id],actor=dream==='actor';
 return {...p,photo:actor&&p.photoActor||p.photo,face:actor&&p.faceActor||p.face,line:actor&&p.lineActor||p.line};
}
/** 사람 벽의 일 하나 → 이름 · 우표 · 갈 곳. 꿈의 자리는 「내 길」 우표만 꿈마다 다르다. */
export function doesView(row,dream='idol'){
 if(row.room==='@home')return {key:'home',name:t('오늘의 하루','Today','Өнөөдөр'),stamp:'assets/is/home.webp',go:'home'};
 if(row.room==='@hangul')return {key:'hangul',name:t('한글 처음부터','Hangul basics','Хангыл эхнээс'),stamp:'assets/is/hangul.webp',go:'hangul',route:{kind:'hangul',gameId:'hangul'}};
 const room=roomOf(row.room,dream),id=row.id==='stage-3'&&dream==='actor'?'stagea-3':row.id,index=room.items.findIndex(it=>itemId(it)===id);
 const it=room.items[index];
 return {key:it.key,name:it.name,stamp:stampOf(it),go:'room',room:row.room,index,item:it};
}
/** 시험 · 점검용: 이 폴더가 쓰는 그림 전부 */
export function assetList(){
 const out=new Set(['assets/dusk-off.webp','assets/dusk-on.webp','assets/my-face.webp','assets/v2/mom-note.webp','assets/snd/amb_campus.mp3']);
 for(const id of Object.keys(LIT_PIECES))for(const dream of ['idol','actor'])out.add(litSrc(id,dream));
 for(const dream of ['idol','actor']){
  for(const id of ROOM_ORDER){const room=roomOf(id,dream);out.add(room.photo);for(const it of room.items)out.add(stampOf(it));}
  for(const id of Object.keys(PEOPLE)){const p=personView(id,dream);out.add(p.photo);out.add(p.face);for(const row of p.does)out.add(doesView(row,dream).stamp);}
 }
 return [...out].sort();
}
