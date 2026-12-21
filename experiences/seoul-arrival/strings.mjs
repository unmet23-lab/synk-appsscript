// 서울행 화면 글. 결정 10-19 「한 자리에는 한 언어」: 단추 · 안내는 화면 언어로(L), 이야기 글(해설 · 대사 · 방송 · 쪽지)은 한국어 그대로 두고 아래 작은 줄에 화면 언어(sub).
// 열쇠는 한국어 원문이다. 표에 없는 글은 한국어로 보인다 — 시험(tests/seoul-arrival.test.mjs)이 빠진 줄을 잡는다.
// 몽골어는 공개 전에 정해진 검문을 거친다(tools/몽골어대조.js).

const LANGS=['ko','en','mn'];
function start(){
 try{const q=new URLSearchParams(location.search).get('lang');if(LANGS.includes(q))return q;}catch{}
 try{const saved=localStorage.getItem('synk.world.lang');if(LANGS.includes(saved))return saved;}catch{}
 return 'ko';
}
export let LANG=typeof location==='undefined'?'ko':start();
export function setLang(code){if(LANGS.includes(code))LANG=code;}

// 한국어 원문이 열쇠가 될 수 없는 글
const KO={
 받침있음:'‘{ch}’에 받침이 있어서 ‘이에요’를 붙여요.',
 받침없음:'‘{ch}’에 받침이 없어서 ‘예요’를 붙여요.',
 '부르는 말 고정':'지원서에 쓴 대로 서하를 <b>{call}</b>라고 불러요.',
 '부르는 말 메모':'한국어는 누가 부르느냐에 따라 부르는 말이 달라요. 여자 선배를 남자는 <b>누나</b>, 여자는 <b>언니</b>라고 불러요. <b>선배</b>는 누구나 써요.',
 '모습 번호':'모습 {n}',
 '학생증 한 줄':'한국 생활이 시작돼요. 이 길 끝에 {goal}.',
 '목표까지 늘어나요':'{goal}까지 계속 늘어나요.',
 // 부스 이름 손글씨(설계 이름손글씨.md) — 자모 · 이름이 들어가는 글은 변수 열쇠로
 '이름 쓰기 안내':'‘{w}’ — 번호 순서대로 써 보세요','이름 쓰기 안내 아는 학생':'‘{w}’ — 칸에 내 글씨로 써 보세요','이름 쓰는 칸':'‘{w}’ 쓰는 칸',
 '획 안내 가로':'{j} — 왼쪽에서 오른쪽으로','획 안내 세로':'{j} — 위에서 아래로','획 안내 ㄱ꼴':'{j} — 오른쪽으로 긋고, 꺾어 내려요','획 안내 ㄴ꼴':'{j} — 내려 긋고, 꺾어 오른쪽으로',
 '획 안내 왼삐침':'{j} — 위에서 왼쪽 아래로','획 안내 오른내림':'{j} — 오른쪽 아래로 내려요','획 안내 동그라미':'{j} — 위에서 시작해 동그랗게','획 안내 ㅈ꼴':'{j} — 오른쪽으로 긋고, 왼쪽 아래로','획 안내 꼭지':'{j} — 위에 짧게 내려요',
 // 이름 쓰기 겉 v2(11-14): 획마다 순서 · 방향 확인과 다 쓴 뒤 비교
 '획 순서 안내':'{n}번 획부터 써 볼까요?','획 방향 안내':'반대 방향이에요 — 화살표 쪽으로 써 봐요','도전 횟수':'{n}번째 도전','지난 최고':'최고 {p}점',
 // 「내 팬」 화면의 팬 역할(한 사람). 머리의 「내 팬」(여러 사람)과 영어 · 몽골어가 다르다
 '팬 역할':'내 팬',
};

// 단추 · 안내(화면 언어)
const UI={
 en:{
  '이 모습은 어디에 쓰여요?':'Where is this look used?','이 모습으로 이야기가 이어져요':'Your story continues with this look','학생증 사진이 되고, 영화 촬영 · 대사 연습 · 아이돌 연습 같은 특별 이야기도 이 모습으로 해요.':'It becomes your student ID photo, and special stories like film shoots, line practice and idol practice use this look too.','이야기를 건너뛸까요?':'Skip the story?','꿈을 안고 서울에 오기까지의 이야기예요. 처음이라면 끝까지 보는 걸 권해요.':'This is the story of how you come to Seoul with your dream. If it’s your first time, we recommend watching it to the end.','계속 볼게요':'Keep watching',
  '소리를 켜고 보세요':'Best with sound on','소리 끄기':'Sound off','소리 켜기':'Sound on','건너뛰기':'Skip','시작':'Start','화면을 눌러 시작':'Tap the screen to start','이야기 건너뛰고 정문부터':'Skip the story, start at the gate','눌러서 넘기기':'Tap to continue','지금':'Now',
  '‘가’ 따라 쓰는 칸':'Space to trace 가','획순 보기':'Show stroke order','다시 쓰기':'Write again','넘어가기':'Skip','지난 글씨로 넣을게요':'Use my earlier writing','기내 방송':'In-flight announcement',
  '연습화와 이어폰':'Practice shoes & earphones','밑줄 친 대본':'Underlined script','마음이 가는 쪽을 눌러 보세요':'Tap the one that calls to you','다시 고르기':'Choose again','이 꿈을 안고 출발':'Set off with this dream','이 꿈으로 바꾸기':'Change to this dream',
  '아이돌':'Idol','배우':'Actor','무대에 서는 꿈':'The dream of standing on stage','주연으로 서는 꿈':'The dream of playing the lead','아이돌의 꿈':'An idol’s dream','배우의 꿈':'An actor’s dream','목표':'Goal','데뷔 무대':'Debut stage','첫 주연 드라마 상영':'Screening of my first lead drama',
  '객석이 전부 내 불빛으로 차는 날':'The day every seat glows with my light','엔딩 크레딧 맨 위에 내 이름이 오르는 날':'The day my name tops the end credits',
  '언젠가 그 무대에 서는 날까지, 여기서부터 시작해요.':'Until the day I stand on that stage, it starts here.','언젠가 주연으로 서는 날까지, 여기서부터 시작해요.':'Until the day I play the lead, it starts here.',
  '한국 생활과 드라마 촬영은 그대로예요. 바꾼 꿈은 다음 꿈 장면부터 보여요. 5화 최종 심사에 아이돌로 붙으면 팀 방에 다섯 번째 멤버로 들어가 내 멤버 색을 고르고, 「내 길」에 그룹 활동 일정이 붙고, 축제 무대 뒤 객석 응원봉이 내 색으로 켜져요. 붙은 뒤로는 바꿀 수 없어요.':'Your life in Korea and the drama shoot stay the same. A new dream shows from the next dream scene. Pass the Episode 5 final audition as an idol, and you join the team room as the fifth member and pick your member color, a group schedule is added to “My road,” and after the festival stage the light sticks in the crowd glow in your color. Once you pass, you can’t change it.',
  '한국 생활과 드라마 촬영은 그대로예요. 바꾼 꿈은 다음 꿈 장면부터 보여요. 5화 최종 심사에 배우로 붙으면 출연진 방에 주연으로 들어가고, 「내 길」에 촬영 일정이 붙고, 1화 상영 무대 인사 뒤 엔딩 크레딧 맨 위에 내 이름이 올라요. 멤버 색은 고르지 않아요. 붙은 뒤로는 바꿀 수 없어요.':'Your life in Korea and the drama shoot stay the same. A new dream shows from the next dream scene. Pass the Episode 5 final audition as an actor, and you join the cast room as the lead, a shooting schedule is added to “My road,” and after the stage greeting at the Episode 1 screening your name appears at the top of the end credits. You don’t pick a member color. Once you pass, you can’t change it.',
  '시즌 2에서 다시 고를 수 있어요':'You can choose again in Season 2','부르는 말 고정':'As on your application, you call Seoha <b>{call}</b>.',
  '신인 공개 오디션':'Open audition for newcomers','2차 오디션':'Second audition','최종 심사':'Final audition','위원장 저녁 자리':'Dinner with the festival chair','일정이 바뀐 날':'The day the schedule changed','방송국 인터뷰':'Campus radio interview','축제 첫 무대 인사':'First festival stage greeting','1화 상영 무대 인사':'Stage greeting at the Episode 1 screening',
  '교통카드 찍기':'Tap the transit card','간판의 ‘가’ 누르기':'Tap the 가 on the sign','오전 8시 12분':'8:12 a.m.','오전 8시 40분':'8:40 a.m.','기숙사 들어가는 날 · 오전 9시':'Dorm move-in day · 9 a.m.',
  '메일':'Mail','메시지':'Message','엄마':'Mom','음성 메시지 · 0:06':'Voice message · 0:06',
  '번호 순서대로 ‘가’를 써 보세요':'Write 가 in number order','ㄱ — 오른쪽으로 긋고, 꺾어 내려요':'ㄱ — draw right, then turn down','ㅣ — 위에서 아래로':'ㅣ — top to bottom','짧은 선 — 왼쪽에서 오른쪽으로':'Short line — left to right','ㄱ은 왼쪽 위에서 시작해요':'ㄱ starts at the upper left','ㅣ는 위에서 아래로 써요':'Write ㅣ from top to bottom','짧은 선은 왼쪽에서 오른쪽으로 써요':'Write the short line from left to right','이 순서로 써요':'Write in this order','잘 썼어요!':'Nicely written!','좋아요, 다 썼어요!':'Great, all done!','흐린 글자 위를 따라 써 보세요':'Trace over the faint letter','흐린 글자를 따라 조금만 더 써 보세요':'Trace the faint letter a little more',
  '여권 건네기':'Hand over passport','입국심사관':'Immigration officer','서하':'Seoha','지호':'Jiho','나':'Me','누군가':'Someone','국제학부 2학년 · 신입생 도우미':'2nd year · New student helper','국제학부 3학년 · 학생회':'3rd year · Student council',
  '다른 나라':'Another country','나중에 말할래요':'I’ll tell you later','새솔대 국제학부 · 신입생 맞이':'Saesol University International Studies · New student welcome','확인':'OK','신입생 명단':'New student list','이름 (영어나 내 나라 글자로)':'Name (in English or your own alphabet)','예: Bolor':'e.g. Bolor','한글 이름':'Name in Hangul','한글로 써 보기':'Try writing it in Hangul','아직 모르겠어요':'I don’t know yet','이렇게 말해 봐요':'Try saying it like this',
  받침있음:'“{ch}” ends in a consonant (batchim), so add 이에요.',받침없음:'“{ch}” has no final consonant (batchim), so add 예요.','소리 내어 말해 보세요.':'Say it out loud.','말해 봤어요':'I said it','나라':'Country','나라 이름':'Country name','한국어 메모':'Korean note',
  '부르는 말 메모':'In Korean, what you call someone depends on who is calling. For an older female student, men say <b>누나</b> and women say <b>언니</b>. Anyone can say <b>선배</b>.','남자가':'if you’re a man','여자가':'if you’re a woman','누구나':'anyone',
  '그대로 둘래요':'Keep it as it is','나중에 찍을래요':'I’ll take it later','마음이 바뀌면 나중에 다시 고를 수 있어요':'You can choose again later if you change your mind','모습 번호':'Look {n}','마음에 들면 셔터를 눌러요':'If you like it, press the shutter','내 사진으로':'Use my photo','내 사진':'My photo','사진 현상 중':'Developing photo','사진 나왔어요':'Photo ready','사진이 나오면 한 장을 골라 학생증에 넣어요':'When your photo is ready, pick one for your student ID','눌러서 고르기':'Tap to choose','내 모습 고르기':'Choose my look','한국에서의 내 모습':'Me in Korea','아래에서 내 모습을<br>골라 보세요':'Choose your look<br>from below','이 모습으로 찍기':'Take the photo with this look',
  '학생증 한 줄':'Your life in Korea begins. At the end of this road: {goal}.','카드를 아래로 당겨 꺼내세요':'Pull the card down to take it out','학생증 꺼내기':'Take out the student ID','학생증':'Student ID','학생증이 나왔어요':'Your student ID is ready','내 학생증':'My student ID','내 길 보기':'See my road','모습 바꾸기':'Change my look','학생증 보기':'See my student ID',
  '1화 · 개강 첫날':'Ep. 1 · First day of class','학생 식당에서 길 묻기':'Asking the way in the student cafeteria','위치 묻기':'Asking where something is','2화 · 동아리 박람회':'Ep. 2 · Club fair','동갑 친구와 말 놓기':'Dropping formal speech with a same-age friend','반말로 바꾸기':'Switching to casual speech','자기소개 하기':'Introducing yourself','3화 · 첫 당번':'Ep. 3 · First shift','동아리 카페에서 주문 받기':'Taking orders at the club café','부탁하기':'Asking a favor','4화 · 아픈 날':'Ep. 4 · A sick day','시험 전날, 병원에 가기':'Going to the hospital the day before an exam','아픈 곳 말하기':'Saying where it hurts','일정 맞추기':'Matching schedules','의견 말하기':'Giving your opinion','5화 · 봄 축제':'Ep. 5 · Spring festival','고향 음식 부스 열고, 입구에서 표 확인하기':'Running a hometown food booth and checking tickets at the entrance','내 나라 설명하기':'Explaining my country','6화 · 여름 MT':'Ep. 6 · Summer retreat','소나기, 자전거, 숙소 앞 평상':'A sudden shower, bikes, the bench outside the lodge','제안하고 거절하기':'Suggesting and declining','7화 · 가을':'Ep. 7 · Autumn','사유서를 처음 쓰기':'Writing my first letter of explanation','사정 설명하기':'Explaining my situation','격식 자리에서 나를 소개하기':'Introducing myself at a formal event','일정 변경 보고하기':'Reporting a schedule change','8화 · 가을 축제':'Ep. 8 · Autumn festival','국제처에서 내 입으로 말하기':'Speaking for myself at the international office','격식 있게 설득하기':'Persuading formally','질문에 답하기':'Answering questions','무대 인사 3분':'Three-minute stage greeting',
  // 내 길의 2화 칸과 2화 객석(장 261215-LIFE-seoul-drama-ep2-play). 장면 이름 다섯은 강의 자료(drama/pilot/content-ep02.mjs)와 같은 글이다
  '1화를 마치면 열려요':'Opens after Episode 1','2화 시작':'Start Ep. 2','이어 하기':'Continue','2화 끝':'Ep. 2 done','다시 하기':'Play again',
  '저장된 내 길에서 이어 보기':'Continue on my saved road','로그인하면 2화가 이어져요':'Sign in to go on to Ep. 2','이어 갈 기록을 골라 주세요':'Choose which records to continue with','내 진도를 불러오고 있어요':'Loading your progress','내 진도를 불러오지 못했어요':'Couldn’t load your progress','다시 불러오기':'Load again',
  '2화':'Episode 2','동아리 박람회':'Club fair','밥 먹었어요?':'Have you eaten?','1차 오디션':'First audition','잘못 보낸 톡':'Wrong chat','한 번 더':'One more time',
  '2화에서 만나요':'See you in Ep. 2','2화에서':'in Ep. 2','{n}화 다음':'after Ep. {n}','2화에서 더 와요.':'More fans will come in Ep. 2.','3화가 열리면 더 와요.':'More fans will come when Ep. 3 unlocks.',
  // 내 길의 3화 칸과 3화 객석(장 261217-LIFE-seoul-drama-ep3-play). 장면 이름 다섯은 3화 강의 자료의 장면 이름과 같은 글이어야 한다(seoul-ep3-road.test.mjs가 대조한다)
  '2화를 마치면 열려요':'Opens after Episode 2','3화 시작':'Start Ep. 3','3화 끝':'Ep. 3 done','3화':'Episode 3','첫 당번':'First shift','사장님 나오셨습니다':'The boss has arrived','냉장고 포스트잇':'Notes on the fridge','빈 연습실':'An empty practice room',
  '3화에서 더 와요.':'More fans will come in Ep. 3.','4화가 열리면 더 와요.':'More fans will come when Ep. 4 unlocks.',
  // 내 길의 4화와 5화 칸과 객석(장 261219-LIFE-seoul-drama-ep4-5-play). 장면 이름은 4화와 5화 강의 자료의 장면 이름과 같은 글이어야 한다(seoul-ep45-road.test.mjs가 대조한다)
  '3화를 마치면 열려요':'Opens after Episode 3','4화를 마치면 열려요':'Opens after Episode 4','4화 시작':'Start Ep. 4','5화 시작':'Start Ep. 5','4화 끝':'Ep. 4 done','5화 끝':'Ep. 5 done','4화':'Episode 4','5화':'Episode 5','아픈 날':'A sick day','봄 축제':'Spring festival',
  '열':'Fever','병원':'The clinic','밤 연습실과 3시 14분':'The practice room at night, and 3:14','만두와 명단':'Dumplings and the list',
  '노래방':'Noraebang','두 「연기」':'Two kinds of 연기','고향 음식 부스':'The hometown food booth','공연장 입구':'The theater entrance','국제처 전화':'A call to the International Office','그날 밤의 방':'The group chat that night',
  '4화에서 더 와요.':'More fans will come in Ep. 4.','5화가 열리면 더 와요.':'More fans will come when Ep. 5 unlocks.','5화에서 더 와요.':'More fans will come in Ep. 5.','6화가 열리면 더 와요.':'More fans will come when Ep. 6 unlocks.',
  // 내 길의 6화 칸과 객석(장 261220-LIFE-seoul-drama-ep6-8-play). 장면 이름은 6화 강의 자료의 장면 이름과 같은 글이다
  '5화를 마치면 열려요':'Opens after Episode 5','6화 시작':'Start Ep. 6','6화 끝':'Ep. 6 done','6화':'Episode 6','여름 MT':'Summer retreat',
  '첫 연습':'First practice','답장은 「ㅇㅇ」':'The reply is just “ㅇㅇ”','바다, 그리고 카페 문':'The sea, then the café door','촬영 전':'Before the shoot','옥상, 첫 빈 줄':'On the roof: the first blank line','옥상, 진짜 이유':'On the roof: the real reason',
  '6화에서 더 와요.':'More fans will come in Ep. 6.','7화가 열리면 더 와요.':'More fans will come when Ep. 7 unlocks.',
  // 내 길의 7화 칸과 객석(같은 장). 장면 이름은 7화 강의 자료의 장면 이름과 같은 글이다
  '6화를 마치면 열려요':'Opens after Episode 6','7화 시작':'Start Ep. 7','7화 끝':'Ep. 7 done','7화':'Episode 7','가을':'Autumn',
  '아침 전화와 저녁 자리':'A morning call and a dinner','바뀐 일정':'The schedule changes','한 번만 더':'Just one more time','세 번 빠지면':'Three absences','연습실 문 앞, 그리고 사유서':'At the practice room door, then the statement','바보야':'You idiot','문 닫은 식당':'The cafeteria after hours',
  '7화에서 더 와요.':'More fans will come in Ep. 7.','8화가 열리면 더 와요.':'More fans will come when Ep. 8 unlocks.',
  // 내 길의 8화 칸(같은 장). 장면 이름은 8화 강의 자료의 장면 이름과 같은 글이다
  '7화를 마치면 열려요':'Opens after Episode 7','8화 시작':'Start Ep. 8','8화 끝':'Ep. 8 done','8화':'Episode 8','가을 축제':'Autumn festival','8화에서 더 와요.':'More fans will come in Ep. 8.',
  '국제처':'The International Office','철거 유예':'Demolition postponed','발표':'The presentation','출연자 입구와 인터뷰':'Stage door and interview','한 번에':'In one take','맨 앞 가운데 자리':'Front row, center','무대 인사, 통역 없이':'On stage, no interpreter','같이 먹자':'Let\'s eat together',
  '유학생':'International student','1급':'Level 1','오디션':'Audition','촬영하는 날':'Shooting day','경험 말하고 되묻기':'Sharing experiences and asking back','꿈 장면':'Dream scene','{n}화':'Ep. {n}','1화 끝':'Ep. 1 done','지금 여기':'You’re here','곧 열려요':'Opening soon','싱크타운이 열려요':'SYNK Town opens','걸으며 말하는 마을':'Walk around and talk','8화를 마치면 열려요':'Opens after Episode 8','내 4급':'My Level 4','우리 동네로':'To our town','오늘 마무리하기':'Wrap up today','학교로 가기':'Go to school','오늘은 여기까지':'That’s it for today','1화 다시 하기':'Play Ep. 1 again','1화 시작':'Start Ep. 1','한 장면 5분 남짓 · 상대가 먼저 말을 걸어요':'About 5 minutes a scene · They talk to you first','우리 동네 먼저 둘러보기':'Look around our town first','내 길':'My road','바꾸기':'Change','내 팬':'My fans','1화':'Episode 1','개강 첫날':'First day of class','내 길로':'To my road',
  '그룹 활동 일정':'Group schedule','그룹 활동 일정 보기':'See group schedule','그룹 활동 일정으로':'To group schedule','촬영 일정':'Shooting schedule','촬영 일정 보기':'See shooting schedule','촬영 일정으로':'To shooting schedule','내 일정':'My schedule','내 일정 보기':'See my schedule','내 일정으로':'To my schedule',
  '학생 식당에서 선배에게<br>도서관 가는 길을 물어요':'In the student cafeteria, ask an upperclassman<br>the way to the library',
  '{x}까지':'Until {x}','2화 다음':'after Ep. 2','목표까지 늘어나요':'It keeps growing until {goal}.','말한 줄마다 내 팬이 한 사람씩 자리에 앉아요.':'For every line you speak, one more fan takes a seat.','말한 줄마다 내 팬의 불빛이 하나씩 켜져요.':'For every line you speak, one more fan’s light comes on.','1화 · 식당 장면 끝':'Ep. 1 · Cafeteria scene done','1화 · 한 번 더':'Ep. 1 · One more time','1화 · 처음 보는 말':'Ep. 1 · Something new','오늘은 들어 본 날이에요':'Today was a day for listening',
  '읽음':'Read','그냥 닫기':'Just close','엄마에게서 온 쪽지 사진':'Photo of a note from Mom','사진':'Photo','엄마에게 보내는 답':'Reply to Mom',
  '그날 밤, 꿈이 하나 생겼어요.':'That night, I found a dream.','5화 최종 심사에 붙기 전까지 바꿀 수 있어요.':'You can change it until you pass the Episode 5 final audition.','어떤 꿈이었나요?':'What was it?','어떤 꿈으로 갈까요?':'Which dream will it be?','닫기':'Close','아이돌 — 무대에 서는 날까지':'Idol — until the day on stage','무대에 서는 날까지':'Until the day on stage','배우 — 주연으로 서는 날까지':'Actor — until the day I play the lead','주연으로 서는 날까지':'Until the day I play the lead','꿈은 나중에 바꿔도 돼요. 한국 생활 이야기는 그대로 이어져요.':'You can change your dream later. Your life in Korea carries on.','새솔대 정문 신입생 맞이 부스':'New student welcome booth at the Saesol main gate',
  'SYNK LEVEL에서 열어 주세요':'Please open this in SYNK LEVEL','SYNK LEVEL 열기':'Open SYNK LEVEL',
  '좋아요! 다음 글자':'Nice! Next letter','칸 안에 또박또박 써 보세요':'Write it clearly inside the box','조금만 더 써 보세요':'Write a little more','이대로 쓸게요':'Keep it like this',
  '소리 나는 대로 적었어요':'Written the way it sounds','좋아요':'Sounds good','다르게 쓸래요':'Write it my way','한글 이름은 나중에':'Hangul name later',
  '이름 쓰기 안내':'‘{w}’ — write it in stroke order','이름 쓰기 안내 아는 학생':'‘{w}’ — write it in your own hand','이름 쓰는 칸':'Space to write ‘{w}’',
  '획 안내 가로':'{j} — left to right','획 안내 세로':'{j} — top to bottom','획 안내 ㄱ꼴':'{j} — across, then turn down','획 안내 ㄴ꼴':'{j} — down, then turn right',
  '획 안내 왼삐침':'{j} — from the top, down to the left','획 안내 오른내림':'{j} — down to the right','획 안내 동그라미':'{j} — start at the top and go round','획 안내 ㅈ꼴':'{j} — across, then down to the left','획 안내 꼭지':'{j} — a short stroke down at the top',
  '바른 글씨':'Correct form','내가 쓴 글씨':'Your handwriting','닮은 정도':'Match','다시 써 보기':'Try again','학생증에 넣을게요':'Put it on my ID',
  '획 순서 안내':'Start with stroke {n}?','획 방향 안내':'Other way round — follow the arrow','도전 횟수':'Attempt {n}','지난 최고':'Best {p}','최고 기록':'New best','순서':'Order','방향':'Direction','모양':'Shape',
  '좋아요!':'Nice!','오, 반듯해요.':'Oh, nice and neat.','잘 쓰고 있어요!':'You\'re doing great!','그렇지, 바로 그거예요.':'Yes — that\'s it!',
  '아, 순서! 번호 차례대로 써 봐요.':'Oh, the order! Write them in number order.','잠깐요, 번호 순서대로요.':'Wait — follow the numbers.',
  '어, 반대로 갔어요. 화살표 따라가요.':'Oops, wrong way. Follow the arrow.','방향이 반대예요! 화살표 쪽으로요.':'Wrong direction! Go the way the arrow points.',
  '흐린 글씨 위로, 천천히요.':'Over the faint letters — slowly.','괜찮아요. 천천히 해도 돼요.':'It\'s okay. Take your time.',
  '백 점! 처음 쓴 거 맞아요?':'100 points! Is this really your first time?','와, 거의 똑같아요! 진짜 처음이에요?':'Wow, almost the same! Really your first time?',
  '오, 잘 썼다! 한 번 더 하면 백 점 나오겠는데요?':'Oh, nicely done! One more try and you could hit 100!','좋아요! 한 번만 더 써 보면 훨씬 예뻐질 거예요.':'Good! Write it once more and it\'ll look even better.',
  '처음엔 다 그래요. 한 번 더 같이 써 볼까요?':'Everyone starts like this. Shall we write it once more together?','백 점! 이건 진짜 학생증감이에요.':'100 points! That\'s ID-card worthy.',
  '오, 올랐어요! 손이 벌써 익었네요.':'Oh, it went up! Your hand is already getting used to it.','아깝다! 최고 기록까지 조금만 더요.':'So close! Just a little more to beat your best.',
  // 「내 팬」 1차(팬설계.md 12절). 몽골어 · 영어 줄은 공개 전 현지어 검수를 거친다
  '내 팬 보기':'See my fans','내 팬 {n}명 보기':'See my fans ({n})','최애 팬':'Top fan','팬 역할':'Fan',
  '1화 끝 · 커튼콜':'End of Ep. 1 · Curtain call','팬 {n}명이 봤어요':'Fans who watched: {n}','그중 {k}명이 한마디씩 남겼어요':'{k} of them left you a message','그중 한 명이 한마디 남겼어요':'One of them left you a message',
  '화면을 누르면 다음 팬':'Tap for the next fan','화면을 누르면 처음부터':'Tap to start over',
  '팬 {n}명':'Fans: {n}','대사 한 줄마다 한 명, 「한 번 더」와 「처음 보는 말」에 한 명씩 와요.':'One fan comes for each line you say, and one each for “One more time” and “Something new.”',
  '한마디를 들을 팬':'Choose a fan to hear from','아직 말한 대사가 없어요.':'You haven’t said a line yet.','2화가 열리면 더 와요.':'More fans will come when Ep. 2 unlocks.',
  '팬은 이야기 속 사람들이에요. 내가 말한 대사와 연습 기록만 보고 말해요. 쉬어도 팬은 줄지 않아요.':'Your fans are people in the story. They only talk about the lines you’ve spoken and the practice you’ve done. Taking a break won’t cost you any fans.',
 },
 mn:{
  '이 모습은 어디에 쓰여요?':'Энэ дүрийг хаана ашиглах вэ?','이 모습으로 이야기가 이어져요':'Энэ дүрээрээ түүхээ үргэлжлүүлнэ','학생증 사진이 되고, 영화 촬영 · 대사 연습 · 아이돌 연습 같은 특별 이야기도 이 모습으로 해요.':'Энэ зураг оюутны үнэмлэхэд орно. Киноны зураг авалтад орох, дүрийн үгээ давтах, айдолын бэлтгэл хийх зэрэг онцгой үйл явдалд ч энэ дүрээрээ гарна.','이야기를 건너뛸까요?':'Түүхийг алгасах уу?','꿈을 안고 서울에 오기까지의 이야기예요. 처음이라면 끝까지 보는 걸 권해요.':'Мөрөөдлөө тээн Сөүлд ирэх хүртэлх түүх. Анх удаа үзэж байгаа бол дуустал нь үзэхийг зөвлөж байна.','계속 볼게요':'Үргэлжлүүлэн үзье',
  '소리를 켜고 보세요':'Дуутай үзээрэй','소리 끄기':'Дууг хаах','소리 켜기':'Дууг нээх','건너뛰기':'Алгасах','시작':'Эхлэх','화면을 눌러 시작':'Дэлгэц дээр дарж эхлэх','이야기 건너뛰고 정문부터':'Түүхийг алгасаад гол хаалганаас эхлэх','눌러서 넘기기':'Дарж үргэлжлүүлэх','지금':'Одоо',
  '‘가’ 따라 쓰는 칸':'«가» үсгийг дагаж бичих хэсэг','획순 보기':'Бичих дарааллыг харах','다시 쓰기':'Дахин бичих','넘어가기':'Алгасах','지난 글씨로 넣을게요':'Өмнөх бичсэнээ оруулъя','기내 방송':'Онгоцны зарлал',
  '연습화와 이어폰':'Бэлтгэлийн гутал, чихэвч','밑줄 친 대본':'Доогуур зурсан зохиол','마음이 가는 쪽을 눌러 보세요':'Сэтгэл татсан талаа сонгоорой','다시 고르기':'Дахин сонгох','이 꿈을 안고 출발':'Энэ мөрөөдлөө тээгээд замд гарах','이 꿈으로 바꾸기':'Энэ мөрөөдлөөр солих',
  '아이돌':'Айдол','배우':'Жүжигчин','무대에 서는 꿈':'Тайзан дээр гарах мөрөөдөл','주연으로 서는 꿈':'Гол дүрд тоглох мөрөөдөл','아이돌의 꿈':'Айдолын мөрөөдөл','배우의 꿈':'Жүжигчний мөрөөдөл','목표':'Зорилго','데뷔 무대':'Анхны тайз','첫 주연 드라마 상영':'Гол дүрд тоглосон анхны цувралаа толилуулах',
  '객석이 전부 내 불빛으로 차는 날':'Бүх суудал миний гэрлээр дүүрэх өдөр','엔딩 크레딧 맨 위에 내 이름이 오르는 날':'Төгсгөлийн титрийн хамгийн дээд мөрөнд нэр минь гарах өдөр',
  '언젠가 그 무대에 서는 날까지, 여기서부터 시작해요.':'Хэзээ нэгэн цагт тэр тайзан дээр гарах өдөр хүртэлх зам эндээс эхэлнэ.','언젠가 주연으로 서는 날까지, 여기서부터 시작해요.':'Хэзээ нэгэн цагт гол дүрд тоглох өдөр хүртэлх зам эндээс эхэлнэ.',
  '한국 생활과 드라마 촬영은 그대로예요. 바꾼 꿈은 다음 꿈 장면부터 보여요. 5화 최종 심사에 아이돌로 붙으면 팀 방에 다섯 번째 멤버로 들어가 내 멤버 색을 고르고, 「내 길」에 그룹 활동 일정이 붙고, 축제 무대 뒤 객석 응원봉이 내 색으로 켜져요. 붙은 뒤로는 바꿀 수 없어요.':'Солонгос дахь амьдрал, цувралын зураг авалт хэвээрээ. Сольсон мөрөөдөл дараагийн мөрөөдлийн хэсгээс эхлэн харагдана. 5-р ангийн эцсийн шалгаруулалтад айдолоор тэнцвэл хамтлагийн өрөөнд тав дахь гишүүнээр орж гишүүний өнгөө сонгон, «Миний зам»-д хамтлагийн хуваарь нэмэгдэж, фестивалийн тоглолтын дараа үзэгчдийн гэрэлт саваа таны өнгөөр асна. Тэнцсэний дараа солих боломжгүй.',
  '한국 생활과 드라마 촬영은 그대로예요. 바꾼 꿈은 다음 꿈 장면부터 보여요. 5화 최종 심사에 배우로 붙으면 출연진 방에 주연으로 들어가고, 「내 길」에 촬영 일정이 붙고, 1화 상영 무대 인사 뒤 엔딩 크레딧 맨 위에 내 이름이 올라요. 멤버 색은 고르지 않아요. 붙은 뒤로는 바꿀 수 없어요.':'Солонгос дахь амьдрал, цувралын зураг авалт хэвээрээ. Сольсон мөрөөдөл дараагийн мөрөөдлийн хэсгээс эхлэн харагдана. 5-р ангийн эцсийн шалгаруулалтад жүжигчнээр тэнцвэл жүжигчдийн өрөөнд гол дүрээр орж, «Миний зам»-д зураг авалтын хуваарь нэмэгдэж, 1-р ангийг толилуулж тайзнаас мэндчилсний дараа төгсгөлийн титрийн хамгийн дээд мөрөнд таны нэр гарна. Гишүүний өнгө сонгохгүй. Тэнцсэний дараа солих боломжгүй.',
  '시즌 2에서 다시 고를 수 있어요':'2-р улиралд дахин сонгох боломжтой','부르는 말 고정':'Өргөдөлдөө бичсэнээр Сөхаг <b>{call}</b> гэж дуудна.',
  '신인 공개 오디션':'Шинэ авьяастны нээлттэй шалгаруулалт','2차 오디션':'Хоёр дахь шалгаруулалт','최종 심사':'Эцсийн шалгаруулалт','위원장 저녁 자리':'Фестивалийн хорооны даргатай барих оройн зоог','일정이 바뀐 날':'Хуваарь өөрчлөгдсөн өдөр','방송국 인터뷰':'Сургуулийн радиогийн ярилцлага','축제 첫 무대 인사':'Фестивалийн анхны тоглолтын дараах мэндчилгээ','1화 상영 무대 인사':'1-р ангийг толилуулсны дараах мэндчилгээ',
  '교통카드 찍기':'Тээврийн картаа уншуулах','간판의 ‘가’ 누르기':'Самбар дээрх «가» үсгийг дарах','오전 8시 12분':'Өглөөний 8:12','오전 8시 40분':'Өглөөний 8:40','기숙사 들어가는 날 · 오전 9시':'Дотуур байранд орох өдөр · өглөөний 9 цаг',
  '메일':'Имэйл','메시지':'Мессеж','엄마':'Ээж','음성 메시지 · 0:06':'Дуут мессеж · 0:06',
  '번호 순서대로 ‘가’를 써 보세요':'Дугаарын дарааллаар «가» үсгийг бичээрэй','ㄱ — 오른쪽으로 긋고, 꺾어 내려요':'ㄱ — баруун тийш татаад, доош нугална','ㅣ — 위에서 아래로':'ㅣ — дээрээс доош','짧은 선 — 왼쪽에서 오른쪽으로':'Богино зураас — зүүнээс баруун тийш','ㄱ은 왼쪽 위에서 시작해요':'ㄱ зүүн дээд талаас эхэлнэ','ㅣ는 위에서 아래로 써요':'ㅣ-г дээрээс доош бичнэ','짧은 선은 왼쪽에서 오른쪽으로 써요':'Богино зураасыг зүүнээс баруун тийш бичнэ','이 순서로 써요':'Энэ дарааллаар бичнэ','잘 썼어요!':'Сайхан бичлээ!','좋아요, 다 썼어요!':'Сайн байна, бичиж дууслаа!','흐린 글자 위를 따라 써 보세요':'Бүдэг үсгийн дээгүүр дагаж бичээрэй','흐린 글자를 따라 조금만 더 써 보세요':'Бүдэг үсгийг дагаад жаахан нэмж бичээрэй',
  '여권 건네기':'Паспортоо өгөх','입국심사관':'Хилийн шалгагч','서하':'Сөха','지호':'Жихо','나':'Би','누군가':'Хэн нэгэн','국제학부 2학년 · 신입생 도우미':'2-р курс · Шинэ оюутны туслах','국제학부 3학년 · 학생회':'3-р курс · Оюутны холбоо',
  '다른 나라':'Өөр улс','나중에 말할래요':'Дараа хэлье','새솔대 국제학부 · 신입생 맞이':'Сэсол их сургууль, Олон улс судлалын тэнхим · Шинэ оюутны угталт','확인':'Болсон','신입생 명단':'Шинэ оюутнуудын жагсаалт','이름 (영어나 내 나라 글자로)':'Нэр (англиар эсвэл эх хэлнийхээ үсгээр)','예: Bolor':'Жишээ: Bolor','한글 이름':'Солонгос үсгээрх нэр','한글로 써 보기':'Солонгос үсгээр бичиж үзэх','아직 모르겠어요':'Одоохондоо мэдэхгүй байна','이렇게 말해 봐요':'Ингэж хэлж үзээрэй',
  받침있음:'«{ch}» батчимтай (гийгүүлэгчээр төгссөн) тул 이에요 залгана.',받침없음:'«{ch}» батчимгүй (эгшгээр төгссөн) тул 예요 залгана.','소리 내어 말해 보세요.':'Чангаар хэлж үзээрэй.','말해 봤어요':'Хэлж үзлээ','나라':'Улс','나라 이름':'Улсын нэр','한국어 메모':'Солонгос хэлний тэмдэглэл',
  '부르는 말 메모':'Солонгос хэлэнд хэн дуудаж байгаагаас хамаарч хандах үг өөр байдаг. Эмэгтэй ахлах оюутныг эрэгтэй хүн <b>누나</b>, эмэгтэй хүн <b>언니</b> гэж дууддаг. <b>선배</b> гэж хэн ч хэлж болно.','남자가':'эрэгтэй бол','여자가':'эмэгтэй бол','누구나':'хэн ч',
  '그대로 둘래요':'Хэвээр нь үлдээе','나중에 찍을래요':'Зургаа дараа авахуулъя','마음이 바뀌면 나중에 다시 고를 수 있어요':'Санаа өөрчлөгдвөл дараа дахин сонгож болно','모습 번호':'Төрх {n}','마음에 들면 셔터를 눌러요':'Таалагдвал товчийг дараарай','내 사진으로':'Өөрийн зургаар','내 사진':'Миний зураг','사진 현상 중':'Зураг угааж байна','사진 나왔어요':'Зураг гарлаа','사진이 나오면 한 장을 골라 학생증에 넣어요':'Зураг гармагц нэгийг нь сонгож оюутны үнэмлэхдээ оруулна','눌러서 고르기':'Дарж сонгох','내 모습 고르기':'Төрхөө сонгох','한국에서의 내 모습':'Солонгос дахь миний төрх','아래에서 내 모습을<br>골라 보세요':'Доороос төрхөө<br>сонгоорой','이 모습으로 찍기':'Энэ төрхөөр зураг авах',
  '학생증 한 줄':'Солонгос дахь амьдрал чинь эхэлж байна. Энэ замын төгсгөлд: {goal}.','카드를 아래로 당겨 꺼내세요':'Картыг доош татаж гаргаарай','학생증 꺼내기':'Оюутны үнэмлэхээ гаргах','학생증':'Оюутны үнэмлэх','학생증이 나왔어요':'Оюутны үнэмлэх чинь гарлаа','내 학생증':'Миний оюутны үнэмлэх','내 길 보기':'Замаа харах','모습 바꾸기':'Төрхөө солих','학생증 보기':'Оюутны үнэмлэхээ харах',
  '1화 · 개강 첫날':'1-р анги · Хичээлийн эхний өдөр','학생 식당에서 길 묻기':'Оюутны хоолны газарт зам асуух','위치 묻기':'Байршил асуух','2화 · 동아리 박람회':'2-р анги · Клубийн үзэсгэлэн','동갑 친구와 말 놓기':'Нас чацуу найзтайгаа чи гэж ярих','반말로 바꾸기':'«Чи» гэж харьцаж эхлэх','자기소개 하기':'Өөрийгөө танилцуулах','3화 · 첫 당번':'3-р анги · Анхны ээлж','동아리 카페에서 주문 받기':'Клубийн кафед захиалга авах','부탁하기':'Гуйх','4화 · 아픈 날':'4-р анги · Өвдсөн өдөр','시험 전날, 병원에 가기':'Шалгалтын өмнөх өдөр эмнэлэгт очих','아픈 곳 말하기':'Өвдсөн газраа хэлэх','일정 맞추기':'Цаг тохирох','의견 말하기':'Санал бодлоо хэлэх','5화 · 봄 축제':'5-р анги · Хаврын фестиваль','고향 음식 부스 열고, 입구에서 표 확인하기':'Нутгийн хоолны лангуу нээж, үүдэнд тасалбар шалгах','내 나라 설명하기':'Улсаа танилцуулах','6화 · 여름 MT':'6-р анги · Зуны аялал','소나기, 자전거, 숙소 앞 평상':'Аадар бороо, дугуй, байрны өмнөх тавцан','제안하고 거절하기':'Санал тавих, татгалзах','7화 · 가을':'7-р анги · Намар','사유서를 처음 쓰기':'Анх удаа тайлбар бичих','사정 설명하기':'Нөхцөл байдлаа тайлбарлах','격식 자리에서 나를 소개하기':'Албан ёсны орчинд өөрийгөө танилцуулах','일정 변경 보고하기':'Хуваарийн өөрчлөлт мэдээлэх','8화 · 가을 축제':'8-р анги · Намрын фестиваль','국제처에서 내 입으로 말하기':'Олон улсын харилцааны албанд өөрөө хандах','격식 있게 설득하기':'Албан ёсоор ятгах','질문에 답하기':'Асуултад хариулах','무대 인사 3분':'Тайзны 3 минутын мэндчилгээ',
  // 내 길의 2화 칸과 2화 객석(장 261215-LIFE-seoul-drama-ep2-play). 장면 이름 다섯은 강의 자료(drama/pilot/content-ep02.mjs)와 같은 글이다
  '1화를 마치면 열려요':'1‑р ангийг дуусгавал нээгдэнэ','2화 시작':'2‑р ангийг эхлүүлэх','이어 하기':'Үргэлжлүүлэх','2화 끝':'2‑р анги дууслаа','다시 하기':'Дахин эхлэх',
  '저장된 내 길에서 이어 보기':'Хадгалсан замаараа үргэлжлүүлэх','로그인하면 2화가 이어져요':'Нэвтэрвэл 2‑р анги үргэлжилнэ','이어 갈 기록을 골라 주세요':'Аль мэдээллээр үргэлжлүүлэхээ сонгоно уу','내 진도를 불러오고 있어요':'Таны явцыг ачаалж байна','내 진도를 불러오지 못했어요':'Таны явцыг ачаалж чадсангүй','다시 불러오기':'Дахин ачаалах',
  '2화':'2‑р анги','동아리 박람회':'Клубийн үзэсгэлэн','밥 먹었어요?':'Хоолоо идсэн үү?','1차 오디션':'Эхний шалгаруулалт','잘못 보낸 톡':'Буруу илгээсэн чат','한 번 더':'Дахин нэг удаа',
  '2화에서 만나요':'2‑р ангид уулзъя','2화에서':'2‑р ангид','{n}화 다음':'{n}‑р ангийн дараа','2화에서 더 와요.':'2‑р ангид илүү олон фэн ирнэ.','3화가 열리면 더 와요.':'3‑р анги нээгдэхэд илүү олон фэн ирнэ.',
  // 내 길의 3화 칸과 3화 객석(장 261217-LIFE-seoul-drama-ep3-play). 장면 이름 다섯은 3화 강의 자료의 장면 이름과 같은 글이어야 한다(seoul-ep3-road.test.mjs가 대조한다)
  '2화를 마치면 열려요':'2‑р ангийг дуусгавал нээгдэнэ','3화 시작':'3‑р ангийг эхлүүлэх','3화 끝':'3‑р анги дууслаа','3화':'3‑р анги','첫 당번':'Анхны ээлж','사장님 나오셨습니다':'Захирал хүрэлцэн ирлээ','냉장고 포스트잇':'Хөргөгч дээрх зурвас','빈 연습실':'Бэлтгэлийн хоосон өрөө',
  '3화에서 더 와요.':'3‑р ангид илүү олон фэн ирнэ.','4화가 열리면 더 와요.':'4‑р анги нээгдэхэд илүү олон фэн ирнэ.',
  // 내 길의 4화와 5화 칸과 객석(장 261219-LIFE-seoul-drama-ep4-5-play). 붙임표는 숫자와 갈라지지 않게 U+2011이다
  '3화를 마치면 열려요':'3‑р ангийг дуусгавал нээгдэнэ','4화를 마치면 열려요':'4‑р ангийг дуусгавал нээгдэнэ','4화 시작':'4‑р ангийг эхлүүлэх','5화 시작':'5‑р ангийг эхлүүлэх','4화 끝':'4‑р анги дууслаа','5화 끝':'5‑р анги дууслаа','4화':'4‑р анги','5화':'5‑р анги','아픈 날':'Өвдсөн өдөр','봄 축제':'Хаврын фестиваль',
  '열':'Халуурал','병원':'Эмнэлэг','밤 연습실과 3시 14분':'Шөнийн бэлтгэл, 3:14','만두와 명단':'Бууз ба нэрсийн жагсаалт',
  '노래방':'Караоке','두 「연기」':'Хоёр «연기»','고향 음식 부스':'Нутгийн хоолны лангуу','공연장 입구':'Тоглолтын танхимын үүд','국제처 전화':'Албанд залгах нь','그날 밤의 방':'Тэр шөнийн чат',
  '4화에서 더 와요.':'4‑р ангид илүү олон фэн ирнэ.','5화가 열리면 더 와요.':'5‑р анги нээгдэхэд илүү олон фэн ирнэ.','5화에서 더 와요.':'5‑р ангид илүү олон фэн ирнэ.','6화가 열리면 더 와요.':'6‑р анги нээгдэхэд илүү олон фэн ирнэ.',
  // 내 길의 6화 칸과 객석(장 261220-LIFE-seoul-drama-ep6-8-play)
  '5화를 마치면 열려요':'5‑р ангийг дуусгавал нээгдэнэ','6화 시작':'6‑р ангийг эхлүүлэх','6화 끝':'6‑р анги дууслаа','6화':'6‑р анги','여름 MT':'Зуны аялал',
  '첫 연습':'Анхны бэлтгэл','답장은 「ㅇㅇ」':'Хариу нь ердөө «ㅇㅇ»','바다, 그리고 카페 문':'Далай, тэгээд кафены хаалга','촬영 전':'Зураг авалтын өмнө','옥상, 첫 빈 줄':'Дээвэр дээр: хоосон мөр','옥상, 진짜 이유':'Дээвэр дээр: жинхэнэ шалтгаан',
  '6화에서 더 와요.':'6‑р ангид илүү олон фэн ирнэ.','7화가 열리면 더 와요.':'7‑р анги нээгдэхэд илүү олон фэн ирнэ.',
  // 내 길의 7화 칸과 객석(같은 장)
  '6화를 마치면 열려요':'6‑р ангийг дуусгавал нээгдэнэ','7화 시작':'7‑р ангийг эхлүүлэх','7화 끝':'7‑р анги дууслаа','7화':'7‑р анги','가을':'Намар',
  '아침 전화와 저녁 자리':'Өглөөний дуудлага, оройн зоог','바뀐 일정':'Өөрчлөгдсөн хуваарь','한 번만 더':'Дахиад ганцхан удаа','세 번 빠지면':'Гурван удаа тасалбал','연습실 문 앞, 그리고 사유서':'Өрөөний үүд, тайлбар бичиг','바보야':'Тэнэг минь','문 닫은 식당':'Хаагдсан цайны газар',
  '7화에서 더 와요.':'7‑р ангид илүү олон фэн ирнэ.','8화가 열리면 더 와요.':'8‑р анги нээгдэхэд илүү олон фэн ирнэ.',
  // 내 길의 8화 칸(같은 장)
  '7화를 마치면 열려요':'7‑р ангийг дуусгавал нээгдэнэ','8화 시작':'8‑р ангийг эхлүүлэх','8화 끝':'8‑р анги дууслаа','8화':'8‑р анги','가을 축제':'Намрын фестиваль','8화에서 더 와요.':'8‑р ангид илүү олон фэн ирнэ.',
  '국제처':'Гадаад харилцааны алба','철거 유예':'Буулгах ажил хойшилсон нь','발표':'Илтгэл','출연자 입구와 인터뷰':'Хаалга ба ярилцлага','한 번에':'Анхны оролдлогоор','맨 앞 가운데 자리':'Урд эгнээний голын суудал','무대 인사, 통역 없이':'Орчуулагчгүй мэндчилгээ','같이 먹자':'Хамт хооллоё',
  '유학생':'Гадаад оюутан','1급':'1-р түвшин','오디션':'Шалгаруулалт','촬영하는 날':'Зураг авалтын өдөр','경험 말하고 되묻기':'Туршлагаа ярьж, хариу асуух','꿈 장면':'Мөрөөдлийн хэсэг','{n}화':'{n}-р анги','1화 끝':'1-р анги дууслаа','지금 여기':'Одоо энд','곧 열려요':'Удахгүй нээгдэнэ','싱크타운이 열려요':'SYNK Таун нээгдэнэ','걸으며 말하는 마을':'Алхаж ярилцах газар','8화를 마치면 열려요':'8-р ангийг дуусгавал нээгдэнэ','내 4급':'Миний 4-р түвшин','우리 동네로':'Манай хотхон руу','오늘 마무리하기':'Өнөөдрийг дуусгах','학교로 가기':'Сургууль руу явах','오늘은 여기까지':'Өнөөдөр ингээд болъё','1화 다시 하기':'1‑р ангийг дахин эхлүүлэх','1화 시작':'1‑р ангийг эхлүүлэх','한 장면 5분 남짓 · 상대가 먼저 말을 걸어요':'Нэг хэсэг 5 минут орчим · Нөгөө хүн эхэлж ярина','우리 동네 먼저 둘러보기':'Эхлээд хотхоноо үзэх','내 길':'Миний зам','바꾸기':'Солих','내 팬':'Миний фэнүүд','1화':'1-р анги','개강 첫날':'Хичээлийн эхний өдөр','내 길로':'Зам руугаа',
  '그룹 활동 일정':'Хамтлагийн хуваарь','그룹 활동 일정 보기':'Хамтлагийн хуваарь харах','그룹 활동 일정으로':'Хамтлагийн хуваарь руу','촬영 일정':'Зураг авалтын хуваарь','촬영 일정 보기':'Зураг авалтын хуваарь харах','촬영 일정으로':'Зураг авалтын хуваарь руу','내 일정':'Миний хуваарь','내 일정 보기':'Хуваариа харах','내 일정으로':'Хуваарь руугаа',
  '학생 식당에서 선배에게<br>도서관 가는 길을 물어요':'Оюутны хоолны газарт ахлах оюутнаас<br>номын сан руу явах замыг асууна',
  '{x}까지':'{x} хүртэл','2화 다음':'2-р ангийн дараа','목표까지 늘어나요':'{goal} хүртэл нэмэгдсээр байна.','말한 줄마다 내 팬이 한 사람씩 자리에 앉아요.':'Дүрийнхээ үгийн шинэ хэсгийг хэлэх бүрд тань нэг фэн ирж суудаг.','말한 줄마다 내 팬의 불빛이 하나씩 켜져요.':'Дүрийнхээ үгийн шинэ хэсгийг хэлэх бүрд тань нэг фэний гэрэлт саваа асдаг.','1화 · 식당 장면 끝':'1-р анги · Хоолны газрын хэсэг дууслаа','1화 · 한 번 더':'1-р анги · Дахин нэг удаа','1화 · 처음 보는 말':'1-р анги · Шинэ үг хэллэг','오늘은 들어 본 날이에요':'Өнөөдөр сонсож үзлээ',
  '읽음':'Уншсан','그냥 닫기':'Зүгээр хаах','엄마에게서 온 쪽지 사진':'Ээжээс ирсэн захианы зураг','사진':'Зураг','엄마에게 보내는 답':'Ээжид илгээх хариу',
  '그날 밤, 꿈이 하나 생겼어요.':'Тэр шөнө надад нэг мөрөөдөл төрсөн.','5화 최종 심사에 붙기 전까지 바꿀 수 있어요.':'5-р ангийн эцсийн шалгаруулалтад тэнцэх хүртэл сольж болно.','어떤 꿈이었나요?':'Ямар мөрөөдөл байв?','어떤 꿈으로 갈까요?':'Аль мөрөөдлөөр явах вэ?','닫기':'Хаах','아이돌 — 무대에 서는 날까지':'Айдол — тайзан дээр гарах өдөр хүртэл','무대에 서는 날까지':'Тайзан дээр гарах өдөр хүртэл','배우 — 주연으로 서는 날까지':'Жүжигчин — гол дүрд тоглох өдөр хүртэл','주연으로 서는 날까지':'Гол дүрд тоглох өдөр хүртэл','꿈은 나중에 바꿔도 돼요. 한국 생활 이야기는 그대로 이어져요.':'Мөрөөдлөө дараа сольж болно. Солонгос дахь амьдралын түүх хэвээр үргэлжилнэ.','새솔대 정문 신입생 맞이 부스':'Сэсол их сургуулийн гол хаалган дээрх шинэ оюутан угтах цэг',
  'SYNK LEVEL에서 열어 주세요':'SYNK LEVEL дээр нээнэ үү','SYNK LEVEL 열기':'SYNK LEVEL-ийг нээх',
  '좋아요! 다음 글자':'Сайн байна! Дараагийн үсэг','칸 안에 또박또박 써 보세요':'Талбай дотроо тод бичээрэй','조금만 더 써 보세요':'Бага зэрэг нэмж бичээрэй','이대로 쓸게요':'Ингээд үлдээе',
  '소리 나는 대로 적었어요':'Дуудлагаар нь бичлээ','좋아요':'Болно','다르게 쓸래요':'Өөрөөр бичье','한글 이름은 나중에':'Солонгос үсгээрх нэрээ дараа бичье',
  '이름 쓰기 안내':'‘{w}’ — дугаарын дарааллаар бичээрэй','이름 쓰기 안내 아는 학생':'‘{w}’ — өөрийн гараар бичээрэй','이름 쓰는 칸':'‘{w}’ бичих хэсэг',
  '획 안내 가로':'{j} — зүүнээс баруун тийш','획 안내 세로':'{j} — дээрээс доош','획 안내 ㄱ꼴':'{j} — баруун тийш татаад, доош эргүүлнэ','획 안내 ㄴ꼴':'{j} — доош татаад, баруун тийш эргүүлнэ',
  '획 안내 왼삐침':'{j} — дээрээс зүүн доош','획 안내 오른내림':'{j} — баруун доош','획 안내 동그라미':'{j} — дээрээс эхлээд дугуйлна','획 안내 ㅈ꼴':'{j} — баруун тийш татаад, зүүн доош татна','획 안내 꼭지':'{j} — дээр нь богинохон доош',
  '바른 글씨':'Зөв хэлбэр','내가 쓴 글씨':'Миний бичсэн үсэг','닮은 정도':'Төстэй байдал','다시 써 보기':'Дахин бичиж үзэх','학생증에 넣을게요':'Оюутны үнэмлэхдээ оруулъя',
  '획 순서 안내':'{n}-р зурлагаас эхэлж бичих үү?','획 방향 안내':'Эсрэг чиглэлд байна — сумны дагуу бичээрэй','도전 횟수':'{n}-р оролдлого','지난 최고':'Дээд оноо {p}','최고 기록':'Шинэ дээд оноо','순서':'Дараалал','방향':'Чиглэл','모양':'Хэлбэр',
  '좋아요!':'Сайн байна!','오, 반듯해요.':'Өө, цэвэрхэн байна.','잘 쓰고 있어요!':'Сайн бичиж байна!','그렇지, 바로 그거예요.':'Тийм ээ, яг тэр!',
  '아, 순서! 번호 차례대로 써 봐요.':'Өө, дараалал нь буруу байна! Дугаарын дарааллаар бичээрэй.','잠깐요, 번호 순서대로요.':'Түр хүлээгээрэй — дугаарын дарааллаар.',
  '어, 반대로 갔어요. 화살표 따라가요.':'Өө, эсрэгээр явчихлаа. Сумыг дагаарай.','방향이 반대예요! 화살표 쪽으로요.':'Чиглэл нь эсрэг байна! Сумны заасан зүг рүү.',
  '흐린 글씨 위로, 천천히요.':'Бүдэг үсгийн дээгүүр, аажмаар.','괜찮아요. 천천히 해도 돼요.':'Зүгээр ээ. Яаралгүй бичээрэй.',
  '백 점! 처음 쓴 거 맞아요?':'100 оноо! Үнэхээр анх удаа бичиж байгаа юм уу?','와, 거의 똑같아요! 진짜 처음이에요?':'Хөөх, бараг яг адилхан! Үнэхээр анх удаа юу?',
  '오, 잘 썼다! 한 번 더 하면 백 점 나오겠는데요?':'Өө, сайн бичжээ! Дахиад нэг бичвэл 100 оноо авах юм шиг байна!','좋아요! 한 번만 더 써 보면 훨씬 예뻐질 거예요.':'Сайн байна! Дахиад нэг бичвэл бүр илүү гоё болно.',
  '처음엔 다 그래요. 한 번 더 같이 써 볼까요?':'Эхэндээ бүгд л ингэдэг. Дахиад хамт нэг бичих үү?','백 점! 이건 진짜 학생증감이에요.':'100 оноо! Үүнийг оюутны үнэмлэхдээ шууд оруулж болохоор байна.',
  '오, 올랐어요! 손이 벌써 익었네요.':'Өө, оноо ахилаа! Гар чинь аль хэдийн дассан байна.','아깝다! 최고 기록까지 조금만 더요.':'Харамсалтай! Дээд оноондоо хүрэхэд жаахан л дутлаа.',
  // 「내 팬」 1차(팬설계.md 12절). 공개 전 tools/몽골어대조.js 검문을 거친다
  '내 팬 보기':'Фэнүүдээ харах','내 팬 {n}명 보기':'Фэнүүдээ харах ({n})','최애 팬':'Хамгийн үнэнч фэн','팬 역할':'Фэн',
  '1화 끝 · 커튼콜':'1-р анги дууслаа · Тайзны мэндчилгээ','팬 {n}명이 봤어요':'Үзсэн фэн: {n}','그중 {k}명이 한마디씩 남겼어요':'Тэдний {k} нь танд зурвас үлдээлээ','그중 한 명이 한마디 남겼어요':'Тэдний нэг нь танд зурвас үлдээлээ',
  '화면을 누르면 다음 팬':'Дараагийн фэний зурвасыг унших','화면을 누르면 처음부터':'Эхний зурвасаас эхлэн дахин унших',
  '팬 {n}명':'Фэнүүд: {n}','대사 한 줄마다 한 명, 「한 번 더」와 「처음 보는 말」에 한 명씩 와요.':'Дүрийнхээ үгийн шинэ хэсгийг хэлэх бүрд нэг фэн ирдэг. «Дахин нэг удаа», «Шинэ үг хэллэг» дасгал тус бүр нэг фэн нэмнэ.',
  '한마디를 들을 팬':'Үгийг нь сонсох фэнээ сонгоно уу','아직 말한 대사가 없어요.':'Одоогоор дүрийнхээ үгийг нэг ч удаа хэлээгүй байна.','2화가 열리면 더 와요.':'2-р анги нээгдэхэд илүү олон фэн ирнэ.',
  '팬은 이야기 속 사람들이에요. 내가 말한 대사와 연습 기록만 보고 말해요. 쉬어도 팬은 줄지 않아요.':'Фэнүүд бол энэ түүхийн дүрүүд. Тэд зөвхөн таны чангаар хэлсэн үг, хийсэн дасгалд үндэслэн ярьдаг. Амарсан ч фэн цөөрөхгүй.',
 },
};

// 이야기 글 아래 작은 줄(화면 언어). 한국어 화면에는 없다.
const STORY={
 en:{
  '몇 번을 돌려 봤는지 몰라요.':'I lost count of how many times I replayed it.','이 뮤직비디오도, 드라마 속 그 장면도.':'This music video. That scene from the drama.','언젠가 꼭, 저 도시에 가 보고 싶었어요.':'Someday, I wanted to go to that city.','다들 잠든 밤이면,':'At night, when everyone was asleep,','몰래 꺼내 보는 게 있었어요.':'there was something I’d secretly take out.','거울 앞이, 내 첫 연습실이었어요.':'The mirror was my first practice room.','거울 앞이, 내 첫 촬영장이었어요.':'The mirror was my first film set.',
  '오디션도, 연습실도, 무대 인사도':'Auditions, the practice room, greetings on stage —','오디션도, 대본 리딩도, 무대 인사도':'Auditions, script readings, greetings on stage —','전부 한국어로 해야 했어요.':'all of it had to be in Korean.','한국에서 오디션을 보려면, 먼저 한국에 가야 했어요.':'To audition in Korea, I first had to get to Korea.','그래서 유학을 준비했어요.':'So I got ready to study abroad.','엄마한테는, 공부하러 간다고만 했어요.':'I only told Mom I was going to study.','한국어는 매일 밤, 한 줄씩.':'Korean, every night, one line at a time.','가, 나, 다… 그렇게 밤마다.':'Ga, na, da… night after night.','그리고 봄을 앞둔 어느 새벽.':'Then, one dawn just before spring.','합격이었어요.':'I got in.',
  '짐은 가방 하나.':'One bag to pack.','연습화랑 이어폰은, 맨 위에.':'Practice shoes and earphones on top.','밑줄 친 대본은, 맨 위에.':'The underlined script on top.','떠나기 전날 밤, 엄마가 가방 앞주머니에 뭔가를 넣었어요.':'The night before I left, Mom slipped something into the front pocket of my bag.','모른 척했어요.':'I pretended not to notice.','공항에서는 뒤돌아보지 않았어요. 돌아보면 못 갈 것 같아서.':'At the airport I didn’t look back. If I had, I couldn’t have left.','엄마 목소리였어요. “앞주머니 열어 봐.”':'It was Mom’s voice. “Open the front pocket.”','쪽지 한 장.':'A note.','엄마가 번역기를 보며 한 글자씩 따라 그린 한글이었어요.':'Hangul Mom had copied letter by letter from a translator app.','도착하면 전화해. 밥 잘 먹어. 사랑해.':'Call me when you arrive. Eat well. I love you.',
  '손님 여러분, 우리 비행기는 잠시 후 인천국제공항에 도착하겠습니다.':'Ladies and gentlemen, we will shortly arrive at Incheon International Airport.','엄마 쪽지에 있던 그 말, ‘도착’.':'That word from Mom’s note: 도착, “arrive.”','자막 없이 처음 알아들은 한국어였어요.':'The first Korean I ever understood without subtitles.','처음으로, 한국어로 말이 통했어요.':'For the first time, my Korean got through.','화면 속 그 강가가,':'That riverside from the screen','창밖에 있었어요.':'was right outside the window.','안녕, 서울.':'Hello, Seoul.','드라마에서만 듣던 그 소리.':'The sound I’d only heard in dramas.','어? 저 글자, 나 아는데.':'Huh? I know that letter.','‘가’. 밤마다 쓰던 바로 그 글자.':'가. The very letter I wrote night after night.','오늘부터, 여기가 내 학교.':'From today, this is my school.','그런데… 기숙사가 어느 쪽이지?':'But… which way is the dorm?',
  '서울역':'Seoul Station','학교 가는 버스':'Bus to school','새솔대학교 정문':'Saesol University main gate','새솔대학교 입학처':'Saesol University Admissions','[합격] 2027학년도 봄학기 국제학부 입학을 축하합니다.':'[Accepted] Congratulations on your admission to International Studies, Spring 2027.',
  '안녕하세요. 여권 주시겠어요?':'Hello. May I see your passport?','한국에 무슨 일로 오셨어요?':'What brings you to Korea?','공부하러 왔어요.':'I came to study.','여행하러 왔어요.':'I came to travel.','일하러 왔어요.':'I came to work.','음… 학생 비자인데요?':'Hmm… this is a student visa?','학생 비자네요. 공부하러 오신 거죠?':'It’s a student visa. You came to study, right?','…네, 공부하러 왔어요.':'…Yes, I came to study.','학교는 어디예요?':'Which school?','새솔대학교예요.':'Saesol University.','네, 됐습니다. 가셔도 돼요.':'All set. You may go.',
  '저기요! 혹시 신입생이에요?':'Excuse me! Are you a new student?','역시! 캐리어 보고 딱 알았어요.':'I knew it! Your suitcase gave it away.','반가워요! 저는 국제학부 2학년 서하예요. 오늘 신입생 도우미예요.':'Nice to meet you! I’m Seoha, a second-year in International Studies. I’m helping new students today.','안녕하세요, 학생회 지호예요.':'Hi, I’m Jiho from the student council.','여기 신입생 명단에 이름 좀 적어 줄래요?':'Could you write your name on the new student list?','오, 발음 좋은데요?':'Oh, your pronunciation is good!','이름은 나중에 말해도 돼요?':'Can I tell you my name later?','그럼요! 나중에 알려 줘요.':'Of course! Tell me later.','나중에 말해도 돼요?':'Can I tell you later?','네, 괜찮아요.':'Sure, that’s fine.','앞으로 자주 볼 텐데, 저는 뭐라고 부를래요?':'We’ll see each other a lot. What will you call me?','네! 저도 잘 부탁해요.':'Sure! Glad to have you too.','자, 학생증은 여기서 바로 뽑아 줄게요. 사진만 하나 찍으면 돼요.':'We can print your student ID right here. We just need one photo.','학생증에 들어갈 사진이니까 제일 멋지게 찍어 봐요!':'It’s for your ID, so make it your best!','오, 잘 나왔다!':'Oh, that came out great!','사진은 나중에 찍어도 돼요?':'Can I take the photo later?','네, 괜찮아요. 사진은 나중에 넣어도 돼요.':'Sure. You can add a photo later.','사진이 나오면 한 장 골라서 학생증에 넣으면 돼요.':'When your photo is ready, just pick one for your ID.','자, 여기 보세요.':'Okay, look here.','하나, 둘, 셋!':'One, two, three!',
  '와, 몽골! 여기 봄은 몽골보다 따뜻하죠?':'Wow, Mongolia! Spring here is warmer than in Mongolia, right?','베트남! 따뜻한 나라에서 왔네요. 여기 아침은 좀 춥죠?':'Vietnam! You’re from somewhere warm. Mornings here are a bit cold, right?','우즈베키스탄! 멀리서 왔네요. 비행기 오래 탔죠?':'Uzbekistan! You came a long way. Long flight, right?','와, 중국! 가까워서 금방 왔죠?':'Wow, China! That’s close, so it was a quick trip?','와, 일본! 한국은 처음이에요?':'Wow, Japan! Is this your first time in Korea?','미국! 정말 멀리서 왔네요. 시차 괜찮아요?':'America! You really came a long way. How’s the jet lag?',
  '몽골':'Mongolia','베트남':'Vietnam','우즈베키스탄':'Uzbekistan','중국':'China','일본':'Japan','미국':'USA',
  '…잠깐, 쟤 누구지?':'…Wait, who is that?','…또 있네?':'…There’s another one?','…쟤들, 내 팬인가?':'…Are those my fans?',
  '공부 잘 돼? 친구 잇어? 엄마도 한국말 해 볼래. 맞아?':'How’s studying? Do you have friends? Mom wants to try Korean too. Is this right?','있어. ㅅ 두 개!':'I do. Two ㅅ’s!','맞아.':'That’s right.',
  '학생증에 들어갈 이름, 한글로 직접 써 볼래요?':'Want to write the name for your ID card yourself, in Hangul?','여기 칸에 써 주면 돼요.':'Just write it in this box.',
  '제가 흐리게 써 둘게요. 위에 따라 써 봐요.':'I’ll write it faintly first. Trace over it.','글씨 예쁘다! 학생증에 이대로 넣을게요.':'Lovely handwriting! I’ll put it on your ID just like this.','좋아요! 학생증에 이대로 넣을게요.':'Nice! I’ll put it on your ID just like this.',
  '와, 처음 쓴 거 맞아요? 학생증에 이대로 넣을게요.':'Wow, is this really your first time? I’ll put it on your ID just like this.','괜찮아요. 쓰는 건 다음에 같이 해 봐요.':'That’s okay. We’ll practice writing it together next time.',
 },
 mn:{
  '몇 번을 돌려 봤는지 몰라요.':'Хэдэн удаа дахин үзсэнээ ч мэдэхгүй.','이 뮤직비디오도, 드라마 속 그 장면도.':'Энэ клипийг ч тэр, драмын тэр хэсгийг ч тэр.','언젠가 꼭, 저 도시에 가 보고 싶었어요.':'Хэзээ нэгэн цагт тэр хотод заавал очмоор байсан.','다들 잠든 밤이면,':'Бүгд унтсан шөнө','몰래 꺼내 보는 게 있었어요.':'нууцаар гаргаж хардаг зүйл минь байсан.','거울 앞이, 내 첫 연습실이었어요.':'Толины өмнөх зай бол миний анхны бэлтгэлийн өрөө байв.','거울 앞이, 내 첫 촬영장이었어요.':'Толины өмнөх зай бол миний анхны зураг авалтын талбай байв.',
  '오디션도, 연습실도, 무대 인사도':'Шалгаруулалт ч, бэлтгэлийн өрөө ч, тайзны мэндчилгээ ч','오디션도, 대본 리딩도, 무대 인사도':'Шалгаруулалт ч, зохиолын уншлага ч, тайзны мэндчилгээ ч','전부 한국어로 해야 했어요.':'бүгдийг солонгосоор хийх ёстой байлаа.','한국에서 오디션을 보려면, 먼저 한국에 가야 했어요.':'Солонгост шалгаруулалтад орохын тулд эхлээд Солонгост очих хэрэгтэй байв.','그래서 유학을 준비했어요.':'Тиймээс гадаадад сурахаар бэлдсэн.','엄마한테는, 공부하러 간다고만 했어요.':'Ээждээ зөвхөн сурахаар явна гэж л хэлсэн.','한국어는 매일 밤, 한 줄씩.':'Солонгос хэлээ шөнө бүр нэг нэг мөрөөр сурсан.','가, 나, 다… 그렇게 밤마다.':'Га, на, да… шөнө бүр ингэж сурсан.','그리고 봄을 앞둔 어느 새벽.':'Тэгээд хавар болохын өмнөх нэгэн үүр.','합격이었어요.':'Тэнцсэн байлаа.',
  '짐은 가방 하나.':'Ачаа маань ганц цүнх.','연습화랑 이어폰은, 맨 위에.':'Бэлтгэлийн гутал, чихэвчээ хамгийн дээр нь хийсэн.','밑줄 친 대본은, 맨 위에.':'Доогуур нь зурсан зохиолоо хамгийн дээр нь хийсэн.','떠나기 전날 밤, 엄마가 가방 앞주머니에 뭔가를 넣었어요.':'Явахын өмнөх шөнө ээж цүнхний минь урд халаасанд нэг юм хийв.','모른 척했어요.':'Би мэдээгүй дүр эсгэсэн.','공항에서는 뒤돌아보지 않았어요. 돌아보면 못 갈 것 같아서.':'Онгоцны буудал дээр эргэж харсангүй. Эргэж харвал явж чадахгүй юм шиг санагдсан.','엄마 목소리였어요. “앞주머니 열어 봐.”':'Ээжийн хоолой байлаа. «Урд халаасаа нээгээд үз.»','쪽지 한 장.':'Нэг жижиг захиа.','엄마가 번역기를 보며 한 글자씩 따라 그린 한글이었어요.':'Ээж минь орчуулгын аппаас хараад солонгос үсгийг нэг нэгээр нь дуурайлган зурсан байв.','도착하면 전화해. 밥 잘 먹어. 사랑해.':'Хүрээд залгаарай. Хоолоо сайн идээрэй. Хайртай шүү.',
  '손님 여러분, 우리 비행기는 잠시 후 인천국제공항에 도착하겠습니다.':'Эрхэм зорчигчид оо, манай онгоц удахгүй Инчоны олон улсын нисэх буудалд хүрэх гэж байна.','엄마 쪽지에 있던 그 말, ‘도착’.':'Ээжийн захианд байсан тэр үг: 도착, «хүрэх».','자막 없이 처음 알아들은 한국어였어요.':'Хадмалгүйгээр анх ойлгосон солонгос үг минь байлаа.','처음으로, 한국어로 말이 통했어요.':'Анх удаа солонгосоор ойлголцлоо.','화면 속 그 강가가,':'Дэлгэцэн дээрх тэр голын эрэг','창밖에 있었어요.':'цонхны гадаа байлаа.','안녕, 서울.':'Сайн уу, Сөүл.','드라마에서만 듣던 그 소리.':'Зөвхөн драмаас л сонсдог байсан тэр дуу чимээ.','어? 저 글자, 나 아는데.':'Өө? Тэр үсгийг би мэднэ.','‘가’. 밤마다 쓰던 바로 그 글자.':'가. Шөнө бүр бичдэг байсан яг тэр үсэг.','오늘부터, 여기가 내 학교.':'Өнөөдрөөс эхлэн энэ бол миний сургууль.','그런데… 기숙사가 어느 쪽이지?':'Гэхдээ… дотуур байр аль зүгт байдаг билээ?',
  '서울역':'Сөүл өртөө','학교 가는 버스':'Сургууль руу явах автобус','새솔대학교 정문':'Сэсол их сургуулийн гол хаалга','새솔대학교 입학처':'Сэсол их сургуулийн элсэлтийн алба','[합격] 2027학년도 봄학기 국제학부 입학을 축하합니다.':'[Тэнцсэн] 2027 оны хаврын улиралд Олон улс судлалын тэнхимд элссэнд баяр хүргэе.',
  '안녕하세요. 여권 주시겠어요?':'Сайн байна уу. Паспортоо өгнө үү.','한국에 무슨 일로 오셨어요?':'Солонгост ямар зорилгоор ирсэн бэ?','공부하러 왔어요.':'Сурахаар ирсэн.','여행하러 왔어요.':'Аялахаар ирсэн.','일하러 왔어요.':'Ажиллахаар ирсэн.','음… 학생 비자인데요?':'Хм… энэ оюутны виз байна шүү дээ.','학생 비자네요. 공부하러 오신 거죠?':'Оюутны виз байна. Сурахаар ирсэн биз дээ?','…네, 공부하러 왔어요.':'…Тийм ээ, сурахаар ирсэн.','학교는 어디예요?':'Аль сургууль вэ?','새솔대학교예요.':'Сэсол их сургууль.','네, 됐습니다. 가셔도 돼요.':'За, болсон. Явж болно.',
  '저기요! 혹시 신입생이에요?':'Уучлаарай! Шинэ оюутан уу?','역시! 캐리어 보고 딱 알았어요.':'Тийм байх гэж бодсон! Чемоданыг чинь хараад л мэдчихсэн.','반가워요! 저는 국제학부 2학년 서하예요. 오늘 신입생 도우미예요.':'Танилцахад таатай байна! Намайг Сөха гэдэг. Олон улс судлалын тэнхимийн 2-р курст сурдаг. Өнөөдөр шинэ оюутнуудад тусалж байна.','안녕하세요, 학생회 지호예요.':'Сайн байна уу, оюутны холбооны Жихо байна.','여기 신입생 명단에 이름 좀 적어 줄래요?':'Шинэ оюутнуудын жагсаалтад нэрээ бичээд өгөх үү?','오, 발음 좋은데요?':'Өө, дуудлага чинь сайн байна шүү!','이름은 나중에 말해도 돼요?':'Нэрээ дараа хэлж болох уу?','그럼요! 나중에 알려 줘요.':'Мэдээж! Дараа хэлээрэй.','나중에 말해도 돼요?':'Дараа хэлж болох уу?','네, 괜찮아요.':'За, зүгээр.','앞으로 자주 볼 텐데, 저는 뭐라고 부를래요?':'Цаашид ойр ойрхон уулзана. Намайг юу гэж дуудах вэ?','네! 저도 잘 부탁해요.':'За! Цаашид хамтдаа сайхан байцгаая.','자, 학생증은 여기서 바로 뽑아 줄게요. 사진만 하나 찍으면 돼요.':'За, оюутны үнэмлэхийг чинь эндээс шууд хэвлээд өгье. Ганц зураг авахад л болно.','학생증에 들어갈 사진이니까 제일 멋지게 찍어 봐요!':'Үнэмлэхэд орох зураг тул хамгийн гоёор авахуулаарай!','오, 잘 나왔다!':'Өө, сайхан гарлаа!','사진은 나중에 찍어도 돼요?':'Зургаа дараа авахуулж болох уу?','네, 괜찮아요. 사진은 나중에 넣어도 돼요.':'За, зүгээр. Зургаа дараа оруулж болно.','사진이 나오면 한 장 골라서 학생증에 넣으면 돼요.':'Зураг гармагц нэгийг нь сонгоод үнэмлэхдээ оруулаарай.','자, 여기 보세요.':'За, ийшээ хараарай.','하나, 둘, 셋!':'Нэг, хоёр, гурав!',
  '와, 몽골! 여기 봄은 몽골보다 따뜻하죠?':'Өө, Монгол! Эндхийн хавар Монголоос дулаан биз дээ?','베트남! 따뜻한 나라에서 왔네요. 여기 아침은 좀 춥죠?':'Вьетнам! Дулаан орноос ирсэн байна. Эндхийн өглөө жаахан хүйтэн биз дээ?','우즈베키스탄! 멀리서 왔네요. 비행기 오래 탔죠?':'Узбекистан! Холоос ирсэн байна. Онгоцоор удаан ниссэн биз дээ?','와, 중국! 가까워서 금방 왔죠?':'Өө, Хятад! Ойрхон болохоор хурдан ирсэн биз дээ?','와, 일본! 한국은 처음이에요?':'Өө, Япон! Солонгост анх удаа ирж байна уу?','미국! 정말 멀리서 왔네요. 시차 괜찮아요?':'Америк! Үнэхээр холоос ирсэн байна. Цагийн зөрүү гайгүй юу?',
  '몽골':'Монгол','베트남':'Вьетнам','우즈베키스탄':'Узбекистан','중국':'Хятад','일본':'Япон','미국':'Америк',
  '…잠깐, 쟤 누구지?':'…Байз, тэр хэн бэ?','…또 있네?':'…Бас нэг байгаа юм уу?','…쟤들, 내 팬인가?':'…Тэд миний фэнүүд үү?',
  '공부 잘 돼? 친구 잇어? 엄마도 한국말 해 볼래. 맞아?':'Хичээл чинь сайн уу? Найз нөхөдтэй болсон уу? Ээж нь ч бас солонгосоор ярьж үзье. Зөв үү?','있어. ㅅ 두 개!':'Байгаа. ㅅ хоёр шүү!','맞아.':'Зөв.',
  '학생증에 들어갈 이름, 한글로 직접 써 볼래요?':'Оюутны үнэмлэх дээрх нэрээ солонгос үсгээр өөрөө бичих үү?','여기 칸에 써 주면 돼요.':'Энэ хэсэгт бичээд өгөөрэй.',
  '제가 흐리게 써 둘게요. 위에 따라 써 봐요.':'Би эхлээд бүдэгхэн бичээд өгье. Дээгүүр нь дагаад бичээрэй.','글씨 예쁘다! 학생증에 이대로 넣을게요.':'Ямар гоё бичигтэй юм бэ! Оюутны үнэмлэх дээр яг ингээд оруулъя.','좋아요! 학생증에 이대로 넣을게요.':'Сайн байна! Оюутны үнэмлэх дээр яг ингээд оруулъя.',
  '와, 처음 쓴 거 맞아요? 학생증에 이대로 넣을게요.':'Хөөх, үнэхээр анх удаа бичиж байгаа юм уу? Оюутны үнэмлэх дээр яг ингээд оруулъя.','괜찮아요. 쓰는 건 다음에 같이 해 봐요.':'Зүгээр дээ. Дараа хамт бичиж үзье.',
 },
};

// 사람 이름 · 나라가 든 줄. 앞에서부터 처음 맞는 꼴을 쓴다.
const CALL={en:{누나:'nuna',언니:'eonni',선배:'sunbae'},mn:{누나:'нуна',언니:'онни',선배:'сонбэ'}};
const country=(x,lang)=>STORY[lang][x]||x;
const PATTERNS={
 en:[
  [/^(.+) 나중에 (.+) 이야기 많이 들려줘요\.$/,(m,lang)=>`${sub(m[1],lang)} Tell me lots about ${country(m[2],lang)} later.`],
  [/^(.+)… 한글로는 어떻게 써요\?$/,m=>`${m[1]}… How do you write that in Hangul?`],
  [/^(.+)… 한글로는 이렇게 쓰면 돼요\.$/,m=>`${m[1]}… In Hangul, you can write it like this.`],
  [/^이름이 길어서, 오늘은 (.+)만 써 봐요\.$/,m=>`Your name is long, so let’s just write ${m[1]} today.`],
  [/^(.+) 씨! 반가워요\. 한글로 쓰는 건 다음에 같이 해 봐요\.$/,m=>`Nice to meet you, ${m[1]}! We’ll try writing it in Hangul together next time.`],
  [/^(.+) 씨! 반가워요\.$/,m=>`Nice to meet you, ${m[1]}!`],
  [/^제 이름은 (.+)(?:이에요|예요)\.$/,m=>`My name is ${m[1]}.`],
  [/^(.+) 씨는 어디서 왔어요\?$/,m=>`Where are you from, ${m[1]}?`],
  [/^그럼 어디서 왔어요\?$/,()=>'Then where are you from?'],
  [/^(.+)에서 왔어요\.$/,(m,lang)=>`I’m from ${country(m[1],lang)}.`],
  [/^(.+)! 멀리서 왔네요\.$/,(m,lang)=>`${country(m[1],lang)}! You came a long way.`],
  [/^서하 (누나|언니|선배)! 잘 부탁해요\.$/,m=>`Seoha ${CALL.en[m[1]]}! Glad to meet you.`],
 ],
 mn:[
  [/^(.+) 나중에 (.+) 이야기 많이 들려줘요\.$/,(m,lang)=>`${sub(m[1],lang)} ${country(m[2],lang)} улсынхаа тухай дараа их ярьж өгөөрэй.`],
  [/^(.+)… 한글로는 어떻게 써요\?$/,m=>`${m[1]}… Солонгос үсгээр яаж бичдэг вэ?`],
  [/^(.+)… 한글로는 이렇게 쓰면 돼요\.$/,m=>`${m[1]}… Солонгос үсгээр ингэж бичиж болно.`],
  [/^이름이 길어서, 오늘은 (.+)만 써 봐요\.$/,m=>`Нэр чинь урт болохоор өнөөдөр зөвхөн «${m[1]}» гэж бичье.`],
  [/^(.+) 씨! 반가워요\. 한글로 쓰는 건 다음에 같이 해 봐요\.$/,m=>`Танилцахад таатай байна, ${m[1]}! Солонгос үсгээр бичихийг дараа хамт хийцгээе.`],
  [/^(.+) 씨! 반가워요\.$/,m=>`Танилцахад таатай байна, ${m[1]}!`],
  [/^제 이름은 (.+)(?:이에요|예요)\.$/,m=>`Намайг ${m[1]} гэдэг.`],
  [/^(.+) 씨는 어디서 왔어요\?$/,m=>`${m[1]}, та хаанаас ирсэн бэ?`],
  [/^그럼 어디서 왔어요\?$/,()=>'Тэгвэл та хаанаас ирсэн бэ?'],
  [/^(.+)에서 왔어요\.$/,(m,lang)=>`Би ${country(m[1],lang)} улсаас ирсэн.`],
  [/^(.+)! 멀리서 왔네요\.$/,(m,lang)=>`${country(m[1],lang)}! Холоос ирсэн байна.`],
  [/^서하 (누나|언니|선배)! 잘 부탁해요\.$/,m=>`Сөха ${CALL.mn[m[1]]}! Цаашид тусалж байгаарай.`],
 ],
};

export function L(key,vars,lang=LANG){
 let text=lang==='ko'?(KO[key]??key):(UI[lang]?.[key]??KO[key]??key);
 if(vars)for(const [k,v] of Object.entries(vars))text=text.split(`{${k}}`).join(String(v));
 return text;
}
export function sub(text,lang=LANG){
 if(lang==='ko'||!text)return '';
 const exact=STORY[lang]?.[text];if(exact)return exact;
 for(const [re,fn] of PATTERNS[lang]||[]){const m=re.exec(text);if(m)return fn(m,lang);}
 return '';
}
export const TEXT_TABLES=Object.freeze({UI,STORY,KO});
