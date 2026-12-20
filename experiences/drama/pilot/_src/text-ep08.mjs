// 8화의 화면 글(한국어와 영어). 몽골어는 content-ep08-mn.mjs의 짝이고, 대사와 뜻은 대본(s1/ep08.mjs)에서 온다.
// 글이 문마다 갈리면 <key>.idol과 <key>.actor, 팀마다 갈리면 <key>.rivet과 <key>.noctin으로 적는다. 멤버 이름이 인물표와 같은지는 content-ep08.mjs가 견준다.
// 규칙(AGENTS 글쓰기): 가운뎃점과 줄표를 쓰지 않는다. 처음 보는 대사의 상황 글에는 답에 드는 낱말을 한국어로 쓰지 않는다.
// 빈자리와 예약석은 말로 꺼내지 않는다(이야기 지도 2절 규칙 6). 내 객석과 쿠키에는 설명하는 글을 붙이지 않는다.
export const TEXT = {
 'hero': ['나는 오늘 무대에 서는 유학생', 'You\'re an international student going on stage today'],
 'logline': ['10월이에요. 결석한 까닭을 내 입으로 설명하고, 축제 무대에서 통역 없이 인사해요. 내 차례가 오면 대사를 소리 내어 말해 보세요.',
  'It\'s October. You\'ll explain your absences yourself and greet the festival crowd with no interpreter. When it\'s your turn, say your line out loud.'],
 'speaker.office': ['국제처 담당자', 'International Office staff'],
 'speaker.chair': ['회장', 'Club president'],
 'speaker.professor': ['문 교수', 'Professor Moon'],
 'speaker.junior': ['입구 스태프', 'Entrance staff'],
 'speaker.senior': ['태오', 'Taeo'],
 'speaker.host': ['진행자', 'Radio host'],
 'speaker.jung': ['정 실장', 'Director Jung'],
 'speaker.harin': ['하린', 'Harin'],
 'speaker.jiho': ['지호', 'Jiho'],
 'speaker.audience': ['객석', 'Audience'],
 'speaker.stage': ['무대감독', 'Stage manager'],
 'speaker.mom': ['엄마', 'Mom'],
 'speaker.imo': ['식당 이모', 'Cafeteria cook'],

 'scene-1.title': ['국제처', 'The International Office'],
 'scene-1.place': ['국제처 창구, 10월 첫 주', 'The International Office counter, first week of October'],
 'scene-2.title': ['철거 유예', 'Demolition postponed'],
 'scene-2.place': ['학생회관 게시판 앞, 10월 셋째 주', 'The student center bulletin board, third week of October'],
 'scene-3.title': ['발표', 'The presentation'],
 'scene-3.place': ['국제학부 강의실, 축제 전날', 'A classroom in International Studies, the day before the festival'],
 'scene-4.title': ['출연자 입구와 인터뷰', 'Stage door and interview'],
 'scene-4.place': ['학교 공연장 출연자 입구, 축제 날 오후', 'The performers\' entrance at the concert hall, the afternoon of the festival'],
 'scene-5.title': ['한 번에', 'In one take'],
 'scene-5.place': ['학교 공연장, 축제 날 리허설', 'The concert hall, rehearsal on festival day'],
 'scene-6.title': ['맨 앞 가운데 자리', 'Front row, center'],
 'scene-6.place': ['학교 공연장 무대 뒤, 막이 오르기 전', 'Backstage at the concert hall, before the curtain goes up'],
 'scene-7.title': ['무대 인사, 통역 없이', 'On stage, no interpreter'],
 'scene-7.place': ['학교 공연장 무대, 저녁 7시', 'On stage at the concert hall, 7 p.m.'],
 'scene-8.title': ['같이 먹자', 'Let\'s eat together'],
 'scene-8.place': ['무대 뒤 계단, 막이 내린 뒤', 'The backstage stairs, after the curtain comes down'],
 'scene-9.title': ['한 번 더', 'One more time'],
 'scene-9.place': ['이야기가 끝난 뒤', 'After the story'],

 // 장면 1 국제처
 'setup-1': ['10월 첫 주, 국제처 창구. 번호표를 뽑고 혼자 기다렸다. 결석한 까닭을 오늘은 내 입으로 말한다.', 'The first week of October, at the International Office counter. You took a number and waited on your own. Today you explain your absences yourself.'],
 'nod': ['출석 표를 오래 본다. 그리고 고개를 끄덕인다.', 'You look at the attendance sheet for a long time. Then you nod.'],
 'read-mark': ['며칠 뒤, 기숙사 방. 엄마에게 보낸 문자 옆의 표시가 바뀌어 있다. 답은 없다.', 'A few days later, in your dorm room. The mark next to the text you sent Mom has changed. There\'s no reply.'],
 'two-weeks': ['10월 둘째 주. 문자를 보낸 지 2주 만에 휴대폰이 울린다.', 'The second week of October. Two weeks after you sent that text, your phone buzzes.'],
 'paper.ticket': ['공연장 표', 'Concert hall ticket'],
 'seat-map': ['좌석표에서 맨 앞 줄 가운데를 손가락으로 짚는다. 표를 찍어 엄마에게 보낸다. 다른 말은 쓰지 않는다.', 'On the seating chart, your finger lands on the middle of the front row. You take a photo of the ticket and send it to Mom. You don\'t write anything else.'],

 // 장면 2 철거 유예
 'setup-2': ['10월 셋째 주, 학생회관 게시판 앞. 동아리 카페의 심사 결과가 붙었다. 회장이 종이에 얼굴을 바짝 대고 한 글자씩 짚는다.', 'The third week of October, at the student center bulletin board. The result of the club café\'s review is up. The club president leans in close and traces the words with a finger, one letter at a time.'],
 'no-word': ['회장은 아무 말 없이 종이를 한 번 더 보고, 카페 쪽으로 걸어간다.', 'The president looks at the paper once more without a word and walks toward the café.'],
 'take-down': ['카페 문 앞. 회장과 지호가 「철거」 공지를 한쪽씩 잡고 같이 뗀다. 둘 다 말이 없다.', 'At the café door. The president and Jiho each take a side of the 「철거」 (demolition) notice and peel it off together. Neither says anything.'],
 'inside': ['카페 안. 회장이 빈 컵을 내 앞에 내민다.', 'Inside the café. The president holds out an empty cup to you.'],
 'pour': ['웃으며 커피를 따른다. 서하가 카페 장부와 펜을 내 쪽으로 밀어 놓는다. 아무 말도 하지 않는다.', 'You smile and pour the coffee. Seoha slides the café account book and a pen over to you without saying a thing.'],

 // 장면 3 발표
 'setup-3': ['축제 전날, 문 교수 수업. 내 발표 차례다. 강의실 앞에 서서 두 나라의 전화 화면을 띄운다.', 'The day before the festival, in Professor Moon\'s class. It\'s your turn to present. You stand at the front and put up two phone screens, one from each country.'],
 'mother.question': ['우리 어머니는 전화하면 먼저 무엇을 묻나요?', 'When your mother calls, what does she ask first?'],
 'mother.how': ['잘 지내는지 물어요', 'Whether I\'m doing well'],
 'mother.meal': ['밥을 먹었는지 물어요', 'Whether I\'ve eaten'],
 'finish-talk': ['준비한 몇 장을 넘기고 발표를 마친다. 물음에 답을 다 말하지는 않는다.', 'You go through the few slides you prepared and finish. You leave part of the question open.'],
 'laugh': ['앞줄의 몇 명이 먼저 웃음을 터뜨린다. 나도 웃느라 대답을 못 한다. 문 교수만 웃지 않고 다음 발표자를 부른다.', 'A few people in the front row burst out laughing first. You\'re laughing too hard to answer. Only Professor Moon keeps a straight face and calls the next presenter.'],

 // 장면 4 출연자 입구와 인터뷰
 'setup-4': ['가을 축제 날 오후, 공연장 출연자 입구. 수업이 끝나자마자 뛰어왔다. 스태프가 출연자 띠를 들고 서 있다.', 'The afternoon of the fall festival, at the performers\' entrance. You ran here straight from class. A staff member is waiting with a performer\'s wristband.'],
 'wristband': ['띠를 손목에 감는데, 입구 옆 계단에서 낯익은 목소리가 들린다.', 'As you wrap the band around your wrist, you hear a familiar voice from the stairs by the entrance.'],
 'wave': ['웃으며 고개를 숙인다. 태오가 손을 한 번 흔들고 객석 쪽으로 간다.', 'You smile and bow. Taeo waves once and heads for the seats.'],
 'booth': ['학교 방송국 라디오 부스, 축제 특집 인터뷰. 헤드폰을 쓴 진행자 맞은편에 앉자 빨간 불이 켜진다.', 'The campus radio booth, for a special festival interview. You sit down across from a host in headphones, and the red light comes on.'],
 'paper.sheet': ['방송 순서지', 'Broadcast rundown'],
 'sheet.performer': ['출연자 {이름}', 'Guest: {name}'],
 'red-off': ['빨간 불이 꺼진다. 진행자가 순서지를 접어 내게 건넨다.', 'The red light goes off. The host folds the rundown and hands it to you.'],

 // 장면 5 한 번에
 'setup-5': ['축제 날 리허설, 학교 공연장 무대. 바닥에 테이프로 붙인 내 자리에 선다. 정 실장이 빈 객석 뒤쪽에서 클립보드를 들고 본다.', 'Festival-day rehearsal, on the concert hall stage. You stand on the spot marked for you with tape. Director Jung watches from behind the empty seats, clipboard in hand.'],

 // 장면 6 맨 앞 가운데 자리
 'setup-6': ['막이 오르기 전, 공연장 무대 뒤 복도. 조연출 하린이 무전기를 차고 뛰어다닌다. 그때 내 휴대폰이 울린다.', 'Before the curtain goes up, in the hallway backstage. Harin, the assistant director, is running around with a radio. Then your phone buzzes.'],
 'no-answer': ['답장 칸에 손가락을 올렸다가 내린다. 하린이 나를 보고 멈춰 선다.', 'Your finger hovers over the reply box, then drops. Harin sees you and stops.'],
 'choice.question': ['하린에게 먼저 뭐라고 할까요?', 'What will you say to Harin first?'],
 'video-call': ['엄마에게 영상 통화를 건다. 연결된 것을 보고, 말없이 하린에게 휴대폰을 건넨다.', 'You start a video call to Mom. Once it connects, you hand the phone to Harin without a word.'],
 'front-row': ['객석. 하린이 맨 앞 줄 가운데로 내려가고, 내가 뒤따른다. 객석 안내를 맡은 지호가 수첩을 들고 막아선다.', 'In the seats. Harin goes down to the middle of the front row, and you follow. Jiho, who\'s working as an usher, steps in front of you with a notebook.'],
 'cover': ['하린이 휴대폰을 자리에 기대 세우고 검은 천으로 감싼다. 카메라만 무대를 본다.', 'Harin props the phone up on the seat and wraps it in black cloth. Only the camera faces the stage.'],
 'curtain': ['다시 무대 뒤. 막 너머에서 앞 무대의 인사가 들린다.', 'Backstage again. Through the curtain, you hear the act before yours saying hello.'],
 'hand-over.idol.rivet': ['카린이 내 마이크 끝에 내 멤버 색 테이프를 한 바퀴 감는다.', 'Karin wraps a strip of tape in your member color around the end of your mic.'],
 'hand-over.idol.noctin': ['태혁이 내 마이크 끝에 내 멤버 색 테이프를 한 바퀴 감는다.', 'Taehyuk wraps a strip of tape in your member color around the end of your mic.'],
 'hand-over.actor.rivet': ['레아가 무대 인사 큐카드를 한 장 건넨다.', 'Rea hands you a cue card for your greeting on stage.'],
 'hand-over.actor.noctin': ['도하가 무대 인사 큐카드를 한 장 건넨다.', 'Doha hands you a cue card for your greeting on stage.'],
 'hands': ['다섯 손이 처음으로 포개진다. 아무도 구호를 외치지 않는다.', 'For the first time, five hands stack on top of each other. No one shouts a chant.'],

 // 장면 7 무대 인사, 통역 없이
 'setup-7.idol': ['저녁 7시, 학교 공연장. 막이 오르고 다섯이 제자리에 선다. 맨 앞 가운데에 검은 천을 두른 휴대폰 한 대가 앉아 있다.', '7 p.m., the concert hall. The curtain goes up and the five of you take your places. In the middle of the front row sits a phone wrapped in black cloth.'],
 'setup-7.actor': ['저녁 7시, 학교 공연장. 큰 화면에 「안녕, 서울」 1화가 흐르고, 나는 무대 옆에서 차례를 기다린다. 맨 앞 가운데에 검은 천을 두른 휴대폰 한 대가 앉아 있다.', '7 p.m., the concert hall. Episode 1 of “Hello, Seoul” plays on the big screen while you wait in the wings. In the middle of the front row sits a phone wrapped in black cloth.'],
 'music.rivet': ['음악이 시작된다. 하나, 둘, 셋. 늘 반 박자 늦던 첫 소절에서 숨이 걸린다. 옆을 보니 윤슬의 눈이 나를 기다리고 있다.', 'The music starts. One, two, three. At the first line, where you were always half a beat late, your breath catches. You glance to the side, and Yunseul is waiting to catch your eye.'],
 'music.noctin': ['음악이 시작된다. 하나, 둘, 셋. 늘 반 박자 늦던 첫 소절에서 숨이 걸린다. 옆을 보니 제이든의 눈이 나를 기다리고 있다.', 'The music starts. One, two, three. At the first line, where you were always half a beat late, your breath catches. You glance to the side, and Jayden is waiting to catch your eye.'],
 'four.rivet': ['눈이 맞는다. 넷. 다섯 팔이 한꺼번에 올라간다. 루이가 작게 고개를 끄덕이고, 객석에서 함성이 터진다.', 'Your eyes meet. Four. Five arms go up at once. Rui gives a small nod, and the crowd roars.'],
 'four.noctin': ['눈이 맞는다. 넷. 다섯 팔이 한꺼번에 올라간다. 카일이 작게 고개를 끄덕이고, 객석에서 함성이 터진다.', 'Your eyes meet. Four. Five arms go up at once. Kyle gives a small nod, and the crowd roars.'],
 'song-ends': ['노래가 끝난다. 다섯의 숨소리가 한 박자로 들린다. 조명이 꺼지고, 큰 화면에 「안녕, 서울」 1화가 흐른다.', 'The song ends. You can hear the five of you breathing in time. The lights go down, and episode 1 of “Hello, Seoul” plays on the big screen.'],
 'lineup-idol': ['상영이 끝나고 불이 켜진다. 다섯이 어깨를 나란히 하고 무대 앞에 선다. 내 자리는 한가운데다.', 'The screening ends and the lights come on. The five of you stand shoulder to shoulder at the front of the stage. Your place is right in the middle.'],
 'lineup-actor': ['상영이 끝나고 불이 켜진다. 출연진 다섯이 함께 걸어 나와 화면 앞에 나란히 선다. 내 자리는 한가운데다.', 'The screening ends and the lights come on. The five of you in the cast walk out together and line up in front of the screen. Your place is right in the middle.'],
 'curtain-falls-idol': ['다섯이 손을 잡고 높이 들었다가 같이 고개를 숙인다. 통역 없이 3분. 막이 내린다.', 'You join hands, raise them high, and bow together. Three minutes with no interpreter. The curtain comes down.'],
 'curtain-falls-actor': ['객석이 박수를 친다. 다섯이 손을 잡고 같이 고개를 숙인다. 통역 없이 3분. 막이 내린다.', 'The audience claps. You join hands and bow together. Three minutes with no interpreter. The curtain comes down.'],
 'stairs': ['무대 뒤 계단. 하린이 휴대폰의 천을 걷고 소리를 켜서 말없이 건넨다. 그리고 무전을 받으며 돌아선다.', 'The backstage stairs. Harin takes the cloth off your phone, turns the sound on, and hands it to you without a word. Then a call comes in on the radio, and Harin turns away.'],
 'room.mom': ['엄마', 'Mom'],
 'call.time': ['통화 시간 47분', 'Call time 47 min'],
 'applause': ['휴대폰 저쪽에서 박수 소리가 들린다. 음악은 없다.', 'From the other end of the phone, you hear applause. There\'s no music.'],

 // 장면 8 같이 먹자
 'setup-8': ['무대 뒤 계단, 막이 내린 바로 뒤. 영상 통화가 아직 이어져 있다. 엄마가 내 대답을 기다린다.', 'The backstage stairs, right after the curtain came down. The video call is still on. Mom is waiting for your answer.'],
 'footsteps.rivet': ['계단 위에서 발소리 넷이 쏟아진다. 윤슬이 제일 먼저 나를 끌어안고, 나머지 셋의 팔이 그 위로 포개진다.', 'Four sets of footsteps come pounding down the stairs. Yunseul throws both arms around you first, and the other three pile on.'],
 'footsteps.noctin': ['계단 위에서 발소리 넷이 쏟아진다. 제이든이 제일 먼저 나를 끌어안고, 나머지 셋의 팔이 그 위로 포개진다.', 'Four sets of footsteps come pounding down the stairs. Jayden throws both arms around you first, and the other three pile on.'],
 'bow': ['넷이 휴대폰 화면에 대고 꾸벅 고개를 숙인다. 화면 속에서 엄마의 손이 흔들린다. 넷은 발소리를 죽이며 계단을 올라간다.', 'The four of them bow to the phone screen. On it, you see Mom\'s hand wave back. Then they tiptoe back up the stairs.'],
 'cafeteria': ['그날 밤, 문 닫은 학생 식당. 이모가 불 하나를 켠다. 휴대폰을 식탁에 세워 둔다. 화면에는 엄마의 손만 보이고, 벽시계 소리가 들린다.', 'That night, in the closed cafeteria. The cook turns on one light. You prop your phone up on the table. All you can see on the screen is Mom\'s hands, and you can hear the wall clock ticking.'],
 'mom-asks': ['화면 속 손이 멈춘다. 엄마가 우리말로 묻는다. 뭐라고 하시는 거야?', 'The hands on the screen stop. Mom asks you in your own language: What is she saying?'],
 'table': ['이모가 밥상을 차린다. 내가 늘 먹던 그대로다.', 'The cook sets the table. It\'s just what you always have.'],
 'eat-together': ['화면에서 엄마의 손이 사라졌다가, 밥그릇을 들고 돌아온다. 그렇게 같이 먹는다.', 'Mom\'s hands disappear from the screen, then come back holding a bowl of rice. And so you eat together.'],
 'pass-on': ['이모의 말을 우리말로 엄마에게 옮겨 준다. 화면 속에서 쪽지를 펴는 소리가 난다.', 'You pass the question on to Mom in your own language. On the other end, you hear a note being unfolded.'],
 'spoons': ['수저 소리와 벽시계 소리만 들린다.', 'The only sounds are the spoons and the wall clock.'],
 'door-note': ['그날 밤, 기숙사 방문 앞. 옆방 사람이 포스트잇 한 장을 붙여 두었다.', 'That night, at your dorm room door. The person next door has left a sticky note.'],
 'drawer': ['책상 서랍을 연다. 그동안 받은 포스트잇이 모여 있다.', 'You open your desk drawer. All the sticky notes you\'ve gotten so far are in there.'],
 'group-photo': ['휴대폰이 울린다. 다섯의 방에 사진 한 장이 올라왔다. 막이 오르기 전에 포개진 다섯 손이다.', 'Your phone buzzes. There\'s a photo in the group chat for the five of you. It\'s your five hands, stacked before the curtain went up.'],
 'next-morning': ['다음 날 아침. 축제는 끝났는데 다섯의 방은 또 울린다.', 'The next morning. The festival is over, but the group chat buzzes again.'],

 // 처음 보는 대사의 상황 글
 's1e08-t1.prompt': ['학과 사무실이에요. 조교님이 먼저 글을 보냈는데, 며칠이나 지나서야 나도 글을 썼어요. 수업에 낼 것을 끝내는 데 매달려 있었다고 까닭을 붙이고, 격식 있게 사과해 보세요.', 'You\'re at the department office. The TA messaged you first, and it took you days to write back. In formal speech, explain that you were busy finishing an assignment, and apologize.'],
 's1e08-t2.prompt': ['도서관에 왔는데, 내가 미리 잡아 둔 책상에 모르는 학생이 앉아 있어요. 공손하게 말을 꺼내 내가 맡아 둔 곳이라고 하고, 그걸 보여 줄 기록도 가지고 있다고 말해 보세요.', 'At the library, a student you don\'t know is sitting at the desk you booked. Politely get their attention, say you reserved that seat, and add that you have the booking record to show it.'],
 's1e08-t3.prompt': ['수업에서 설이나 추석 같은 날을 두 나라로 견주어 발표해요. 내가 자란 곳도 그날이면 온 집안이 한집에 온다고 하고, 하지만 상에 오르는 것은 한국과 꽤 차이가 난다고 격식 있게 말해 보세요.', 'In a class presentation, you\'re comparing holidays like Lunar New Year and Chuseok in two countries. In formal speech, say that in your hometown, too, the whole family gets together on those days, but the food on the table is quite different from Korea\'s.'],
 's1e08-t4.prompt': ['강의가 끝나자 문지영 선생님이 나를 불러, 내 친구가 수업에 낼 것을 마무리하고 왔는지 알고 싶어 하세요. 말을 놓은 그 친구에게, 누가 무엇을 알고 싶어 하는지 그대로 옮겨 주세요.', 'After class, Professor Moon Jiyoung called you over and asked whether your friend had finished the assignment. In casual speech, tell your friend who asked and what they asked.'],
 's1e08-t5.prompt': ['학기 마지막 수업이에요. 선생님과 반 친구들 앞에서 격식 있게 작별 인사를 해요. 지금까지 고마웠다고 하고, 함께한 사람들이 있어서 얻은 것이 크다고 말해 보세요.', 'It\'s the last class of the semester. In formal speech, say goodbye to your teacher and classmates. Thank them for everything, and say how much you learned thanks to them.'],
 's1e08-t6.prompt': ['한국에서 보낸 맨 처음 몇 달이 끝났어요. 힘들 때마다 곁에서 챙겨 준 윗학년 사람에게, 그 사람이 있어서 끝까지 견뎠다고 하고 감사하는 마음을 전해 보세요.', 'Your first few months in Korea are over. Tell the older student who looked out for you whenever things were hard that you made it through thanks to them, and say how grateful you are.'],

 // 카드 줄의 이름표
 'card.reason': ['사정 말하기', 'Explaining what happened'],
 'card.rule': ['규정 앞에서 말하기', 'Speaking up when there\'s a rule'],
 'card.pass': ['들은 말, 물은 말 전하기', 'Passing on what people say and ask'],
 'card.stage': ['무대에서 인사하기', 'Greeting an audience'],

 // 되감기에 흐르는 앞 화의 말(그 화의 소리 그대로)
 'recap-1': ['태오야, 저 학생 아침도 못 먹은 얼굴이다. 가서 좀 챙겨라.', 'Taeo, that student looks like they haven\'t even had breakfast. Go look after them.'],
 'recap-3': ['한 잔 더.', 'One more cup.'],
 'recap-4': ['내일 늦지 마.', 'Don\'t be late tomorrow.'],
 'recap-5': ['붙었어요. 조건이 하나 있어요. 가을 무대 인사 3분, 통역 없이.', 'You\'re in. There\'s one condition. Three minutes of stage greeting this fall, with no interpreter.'],
 'recap-6': ['서울, 어때요?', 'How do you like Seoul?'],
 'recap-7': ['밥 먹었어?', 'Did you eat?'],
 // 무대 위에서 5화에 고친 내 대사를 고르는 물음
 'pick-own': ['무대에서 할 내 대사', 'The line you\'ll say on stage'],
};

/** 대본에서 한국어가 오는 글의 영어. */
export const SCRIPT_EN = {
 'title': 'What time?',
 'recap': 'You missed classes, so you agreed to take a short break from practice, and you turned in your first statement of reasons. You texted Mom first for the first time ever, but the message stayed unread.',
 'family.notice': 'This part touches on family. You can skip it, and the story will go on.',
 'part-2.title': 'Let\'s eat together',
 'part-2.last': 'You explained your situation at the International Office in your own words, and you greeted the audience with no interpreter. When the curtain came down, there were 47 minutes on the call, the sound of applause, and Mom\'s voice. 「…밥 먹었어?」 (Did you eat?)',
 'part-2.goal': 'Pass on what someone asked by turning it into 「-냐고」.',
 'choice.first': 'Notice that Harin got here first',
 'choice.radio': 'Notice the radio',
 'choice.sorry': 'Say sorry again',
 'mom-again-1': 'Hm? What was that?',
 'mom-again-2': 'Say it again, slowly.',
 'mom-again-3': 'It\'s okay. Mom\'s not going anywhere.',
 'card.title': 'Explaining your situation formally, making your case when there\'s a rule, passing on what people say',
 'card.line-1': 'To explain yourself, add the reason with 「-느라」: 「학교 축제를 준비하느라 수업에 많이 빠졌습니다.」',
 'card.line-2': 'When there\'s a rule in the way, don\'t raise your voice. Add one fact at a time: 「우리 어머니 자리예요. 표도 있어요.」',
 'card.line-3': 'Pass on what you heard with 「-대요/-래요」, and what someone asked with 「-냐고」: 「철거 유예래요.」 「밥 먹었냐고 물어봐.」',
 'card.line-4': 'On stage, say what you feel in everyday spoken Korean: 「처음엔 제가 이 무대에 서도 되나 싶었어요.」 「반 박자 늦을 뻔했어요.」 「연습할수록 이 노래가 더 좋아졌어요.」',
};
