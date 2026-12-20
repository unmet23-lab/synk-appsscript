// 7화의 화면 글(한국어와 영어). 몽골어는 content-ep07-mn.mjs의 짝이고, 대사와 뜻은 대본(s1/ep07.mjs)에서 온다.
// 글이 문마다 갈리면 <key>.idol과 <key>.actor, 팀마다 갈리면 <key>.rivet과 <key>.noctin으로 적는다. 멤버 이름이 인물표와 같은지는 content-ep07.mjs가 견준다.
// 규칙(AGENTS 글쓰기): 가운뎃점과 줄표를 쓰지 않는다. 처음 보는 대사의 상황 글에는 답에 드는 낱말을 한국어로 쓰지 않는다.
export const TEXT = {
 'hero': ['나는 무대를 한 달 앞둔 유학생', 'You\'re an international student with one month to go before you take the stage'],
 'logline': ['첫 촬영을 마친 다음 날부터 일정이 빨라져요. 연습이 늘수록 수업이 비고, 밥 먹었냐는 말에 답하기가 어려워져요. 내 차례가 오면 대사를 소리 내어 말해 보세요.',
  'From the day after your first shoot, everything speeds up. The more you practice, the more classes you miss, and the harder it gets to answer when people ask if you\'ve eaten. When it\'s your turn, say your line out loud.'],
 'speaker.jung': ['정 실장', 'Director Jung'],
 'speaker.festival': ['축제 위원장', 'Festival chair'],
 'speaker.professor': ['문 교수', 'Professor Moon'],
 'speaker.seoha': ['서하', 'Seoha'],
 'speaker.harin': ['하린', 'Harin'],
 'speaker.imo': ['식당 이모', 'Cafeteria cook'],
 'speaker.mom': ['엄마', 'Mom'],

 'scene-1.title': ['아침 전화와 저녁 자리', 'A morning call and a dinner'],
 'scene-1.place': ['기숙사 방, 첫 촬영 다음 날 아침', 'Your dorm room, the morning after your first shoot'],
 'scene-2.title': ['바뀐 일정', 'The schedule changes'],
 'scene-2.place': ['학교 방송국 사무실, 며칠 뒤 점심때', 'The campus broadcasting office, a few days later at lunchtime'],
 'scene-3.title': ['한 번만 더', 'Just one more time'],
 'scene-3.place': ['학교 연습실, 그날 저녁', 'The practice room on campus, that evening'],
 'scene-4.title': ['세 번 빠지면', 'Three absences'],
 'scene-4.place': ['기숙사 방, 그리고 문 교수 연구실', 'Your dorm room, then Professor Moon\'s office'],
 'scene-5.title': ['연습실 문 앞, 그리고 사유서', 'At the practice room door, then the statement'],
 'scene-5.place': ['연습실 앞 복도, 면담한 날 저녁', 'The hallway outside the practice room, the evening after the meeting'],
 'scene-6.title': ['바보야', 'You idiot'],
 'scene-6.place': ['연습실 앞, 금요일 저녁 7시', 'Outside the practice room, Friday, 7 p.m.'],
 'scene-7.title': ['문 닫은 식당', 'The cafeteria after hours'],
 'scene-7.place': ['학생 식당 뒷문, 일요일 밤', 'The back door of the student cafeteria, Sunday night'],
 'scene-8.title': ['한 번 더', 'One more time'],
 'scene-8.place': ['이야기가 끝난 뒤', 'After the story'],

 // 장면 1 아침 전화와 저녁 자리
 'setup-1': ['첫 촬영 다음 날 아침, 기숙사 방. 침대에 걸터앉아 정 실장의 전화를 받는다.', 'The morning after your first shoot, in your dorm room. You sit on the edge of the bed and pick up a call from Director Jung.'],
 'paper.timetable': ['내 시간표', 'My timetable'],
 'send-table': ['바로 찍어서 보낸다. 오전 칸에 든 전공 수업이 눈에 들어온다.', 'You snap a photo and send it right away. You notice a class for your major in one of the morning slots.'],
 'dinner': ['다음 주 저녁, 학교 앞 식당. 축제 위원장과 운영진이 긴 상에 둘러앉아 있다. 정 실장이 나를 위원장 옆으로 데려간다.', 'One evening the next week, at a restaurant near campus. The festival chair and staff are sitting around a long table. Director Jung leads you to the seat next to the festival chair.'],
 'bowl': ['자리가 끝났다. 내 앞에는 깨끗이 비운 밥 한 공기가 있다.', 'Dinner is over. In front of you is one rice bowl, scraped clean.'],

 // 장면 2 바뀐 일정
 'setup-2': ['며칠 뒤 점심때, 학교 방송국 사무실 앞. 축제 위원회가 보낸 촬영 일정 메일을 열어 본다.', 'A few days later at lunchtime, outside the campus broadcasting office. You open an email from the festival committee about the shooting schedule.'],
 'paper.mail': ['메일', 'Email'],
 'clash': ['내 전공 수업과 똑같은 시간이다. 「확인」을 누르려던 손가락이 멈춘다. 먼저 정 실장에게 간다.', 'It\'s the exact same time as a class for your major. Your finger stops above the “Confirm” button. You go to Director Jung first.'],
 'paper.schedule': ['촬영 일정표', 'Shooting schedule'],

 // 장면 3 한 번만 더
 'setup-3.rivet': ['그날 저녁, 학교 연습실. 연습이 시작되기 전, 수업에서 바로 뛰어온 윤슬의 손에 삼각김밥을 쥐여 준다.', 'That evening, in the practice room on campus. Before practice starts, Yunseul runs in straight from class, and you put a triangle gimbap in her hand.'],
 'setup-3.noctin': ['그날 저녁, 학교 연습실. 연습이 시작되기 전, 수업에서 바로 뛰어온 제이든의 손에 삼각김밥을 쥐여 준다.', 'That evening, in the practice room on campus. Before practice starts, Jayden runs in straight from class, and you put a triangle gimbap in his hand.'],
 'run.idol': ['큰 거울 앞. 다섯이 가을 무대 순서를 처음부터 맞춘다. 곡이 끝나면 드라마 속 그 줄을 주고받으며 무대를 닫는다.', 'In front of the big mirror, the five of you run through your fall festival performance from the top. When the song ends, you close the show with that exchange of lines from the drama.'],
 'run.actor': ['긴 탁자에 다섯이 둘러앉아, 남은 촬영 장면을 맞춰 읽는다.', 'The five of you sit around the long table and read through the scenes you have left to shoot.'],
 'pick-own': ['5화에서 내 말로 고친 대사예요. 어느 줄이었나요?', 'This is the line you rewrote in your own words in Episode 5. Which one was it?'],
 'last-beat.idol': ['여름에 맞춘 데까지는 다섯이 딱 맞았다. 오늘 새로 들어온 마지막 동작에서만 내가 반 박자 늦었다.', 'Through everything you worked on over the summer, the five of you were perfectly in time. Only on the last move, new today, were you half a beat late.'],
 'last-beat.actor': ['여름에 맞춘 장면은 다섯이 딱 맞았다. 오늘 새로 받은 장면에서만 내 호흡이 반 박자 늦었다.', 'In the scenes you worked on over the summer, the five of you were perfectly in time. Only in the new scene you got today did you breathe in half a beat late.'],
 'count.rivet': ['루이가 손가락으로 박자를 센다. 네 번째에 딱 맞아 둘이 손뼉을 마주치고, 다섯 번째에 다시 늦는다.', 'Rui counts the beat on her fingers. On the fourth try you nail it and slap hands. On the fifth, you\'re late again.'],
 'count.noctin': ['카일이 손가락으로 박자를 센다. 네 번째에 딱 맞아 둘이 손뼉을 마주치고, 다섯 번째에 다시 늦는다.', 'Kyle counts the beat on his fingers. On the fourth try you nail it and slap hands. On the fifth, you\'re late again.'],
 'walk': ['셋이 기숙사 앞까지 나란히 걷는다. 둘이 손을 흔들고 돌아간다.', 'The three of you walk side by side to the dorm. The other two wave and head back.'],
 'sleepless': ['불을 끄고 누워도 늦은 반 박자가 자꾸 되풀이된다. 한 시간을 뒤척이다 다시 운동화를 신는다. 딱 한 번만 맞춰 보고 올 생각이다.', 'Even after you turn out the light and lie down, the moment you fell half a beat behind keeps replaying. After an hour of tossing and turning, you put your sneakers back on. You\'ll run it just once and come right back.'],
 'alone': ['불 하나만 켠 연습실. 드디어 맞는다. 잊어버릴까 봐 한 번 더 하고, 또 한 번 더 한다. 시계가 새벽을 넘긴다.', 'The practice room with a single light on. You finally get it right. Afraid you\'ll forget, you do it once more, and then once more. Before you know it, it\'s almost dawn.'],

 // 장면 4 세 번 빠지면
 'setup-4': ['다음 날 아침, 기숙사 방. 눈을 뜨니 문 교수의 수업이 이미 시작된 시간이다.', 'The next morning, in your dorm room. By the time you open your eyes, Professor Moon\'s class has already started.'],
 'missed': ['수요일 밤에는 알람을 세 개 맞췄다. 그래도 끄고 다시 잠들어, 목요일 수업도 놓쳤다. 늘 앉던 창가 자리가 비어 있다.', 'On Wednesday night you set three alarms. You turned them off and fell asleep again, and missed Thursday\'s class too. Your usual seat by the window is empty.'],
 'chat.professor': ['문지영 교수님', 'Prof. Moon Jiyoung'],
 'office': ['오후 네 시, 문 교수 연구실. 문 교수가 서류를 덮고 나를 똑바로 본다.', 'Four o\'clock, Professor Moon\'s office. She closes a file and looks straight at you.'],
 'memo': ['문 교수가 메모지에 「사유서」라고 적고, 그 아래에 「국제처」라고 한 줄 더 적는다.', 'Professor Moon writes 「사유서」 (statement of reasons) on a slip of paper, and adds one more line under it: 「국제처」 (International Office).'],

 // 장면 5 연습실 문 앞, 그리고 사유서
 'setup-5.rivet': ['면담한 날 저녁, 연습실 앞 복도. 내가 문을 열자 음악이 멈추고, 윤슬과 카린, 루이가 복도로 나온다.', 'The evening after the meeting, outside the practice room. When you open the door, the music stops, and Yunseul, Karin and Rui come out into the hallway.'],
 'setup-5.noctin': ['면담한 날 저녁, 연습실 앞 복도. 내가 문을 열자 음악이 멈추고, 제이든과 태혁, 카일이 복도로 나온다.', 'The evening after the meeting, outside the practice room. When you open the door, the music stops, and Jayden, Taehyuk and Kyle come out into the hallway.'],
 'paper.promise': ['벽에 붙은 약속', 'The promises on the wall'],
 'open-door.idol': ['복도 모퉁이에서 돌아본다. 문이 아직 열려 있다. 넷이 거울 앞에 내 자리 하나를 비워 두고, 음악을 처음부터 다시 튼다.', 'At the corner you look back. The door is still open. In front of the mirror, the four of them leave your spot empty and start the music again from the top.'],
 'open-door.actor': ['복도 모퉁이에서 돌아본다. 문이 아직 열려 있다. 넷이 탁자에 내 의자 하나를 비워 두고, 첫 장부터 다시 읽는다.', 'At the corner you look back. The door is still open. At the table, the four of them leave your chair empty and start reading again from page one.'],
 'cafe': ['며칠 뒤 밤, 동아리 카페 구석. 사유서 쓰는 법을 검색해서, 맨 위에 뜬 사과문을 그대로 옮겨 적는다.', 'A few nights later, in a corner of the club café. You search for how to write a statement of reasons and copy down, word for word, the public apology at the top of the results.'],
 'paper.statement': ['사유서', 'Statement of reasons'],
 'seoha-by': ['서하가 장부를 들고 옆을 지나간다.', 'Seoha walks by with the account book.'],
 'three-boxes': ['웃음이 터졌다가 얼른 입을 막는다. 서하가 새 종이에 칸 세 개를 그려 준다. 무슨 일이 있었는지, 왜 그랬는지, 앞으로 어떻게 할지.', 'You burst out laughing and quickly cover your mouth. Seoha draws three boxes on a fresh sheet: what happened, why it happened, and what you\'ll do from now on.'],
 'friday': ['금요일 오후 다섯 시, 마감 한 시간 전. 고쳐 쓴 사유서를 들고 문 교수 연구실 문을 두드린다.', 'Friday, five in the afternoon, an hour before the deadline. With the rewritten statement in hand, you knock on Professor Moon\'s door.'],
 'corridor': ['연구실을 나온 복도. 휴대폰이 울린다. 엄마가 학보 기사 한 장을 찍어 보냈다.', 'In the hallway outside the professor\'s office, your phone buzzes. Your mom has sent you a photo of an article from the campus paper.'],
 'paper.article': ['엄마가 보낸 학보 기사', 'The campus paper article from Mom'],
 'caption-photo.idol.rivet': ['사진 설명: 리벳 다섯 번째 멤버 {이름}', 'Photo caption: RIVET\'s fifth member, {name}'],
 'caption-photo.idol.noctin': ['사진 설명: 녹틴 다섯 번째 멤버 {이름}', 'Photo caption: NOCTIN\'s fifth member, {name}'],
 'caption-photo.actor': ['사진 설명: 「안녕, 서울」 주연 {이름}', 'Photo caption: the lead of "Hello, Seoul," {name}'],
 'circled': ['엄마가 한글로 찍힌 내 이름에 동그라미를 쳐 두었다.', 'Your mom has drawn a circle around your name, printed in Hangul.'],
 'no-reply': ['답을 쓰다 지우고, 또 쓰다 지운다. 아무것도 보내지 못한다.', 'You type an answer and erase it, then type and erase it again. In the end, you can\'t send anything.'],

 // 장면 6 바보야
 'setup-6': ['금요일 저녁 일곱 시, 연습실 앞. 다시 만나기로 한 시간인데, 문을 열지 못하고 돌아선다.', 'Friday, seven in the evening, outside the practice room. It\'s the time you promised to meet again, but you can\'t bring yourself to open the door, and you turn away.'],
 'script-back.rivet': ['토요일, 기숙사 방문 앞. 루이가 두고 간 대본을 집어 든다. 내 줄 옆마다 루이의 글씨가 적혀 있다.', 'Saturday, at your dorm room door. You pick up the script Rui left. Next to every one of your lines is her handwriting.'],
 'script-back.noctin': ['토요일, 기숙사 방문 앞. 카일이 두고 간 대본을 집어 든다. 내 줄 옆마다 카일의 글씨가 적혀 있다.', 'Saturday, at your dorm room door. You pick up the script Kyle left. Next to every one of your lines is his handwriting.'],
 'weekend': ['주말 이틀, 밥때마다 빈 강의실에 혼자 앉아 대본만 넘긴다. 식권은 지갑에 그대로 있다. 밤늦게 돌아오니 방문에 쪽지가 붙어 있다.', 'All weekend, at every mealtime, you sit alone in an empty classroom turning the pages of your script. Your meal tickets stay in your wallet. When you come back late, there\'s a note on your door.'],
 'bench': ['일요일 밤, 기숙사 앞 벤치. 늦게 돌아오는 길에 하린이 서 있다.', 'Sunday night, at the bench in front of the dorm. Harin is standing there as you come back late.'],
 'choice.question': ['무엇부터 말할까요?', 'What will you tell her first?'],
 'listened': ['셋을 다 말할 때까지 하린은 끼어들지 않는다. 다 듣고 나서 일어나, 내 소매를 잡아끈다.', 'Harin doesn\'t interrupt until you\'ve said all three. Then she gets up and pulls you along by the sleeve.'],

 // 장면 7 문 닫은 식당
 'setup-7': ['일요일 밤, 문 닫은 학생 식당 뒷문. 하린이 문을 두 번 두드리고, 문이 열리기 전에 말없이 돌아선다.', 'Sunday night, at the back door of the closed cafeteria. Harin knocks twice, and before the door opens, she turns away without a word.'],
 'imo-opens': ['문이 열린다. 앞치마를 벗던 식당 이모가 내 얼굴을 한 번 본다. 아무것도 묻지 않는다.', 'The door opens. The cafeteria cook, halfway out of her apron, takes one look at your face. She doesn\'t ask anything.'],
 'tray': ['이모가 불 하나만 켜고, 남은 밥과 반찬을 한 판 차려 내 앞에 놓는다. 그리고 하던 정리를 계속한다.', 'She turns on a single light, puts together a tray of leftover rice and side dishes, and sets it in front of you. Then she goes back to cleaning up.'],
 'eat': ['처음에는 천천히, 나중에는 급하게 먹는다. 식당에는 수저 소리와 행주 소리뿐이다.', 'You eat slowly at first, then fast. The only sounds in the cafeteria are your spoon and chopsticks and the swish of her dishcloth.'],
 'night': ['그날 밤, 기숙사. 개강 첫날 학생 식당의 소리를 다시 튼다.', 'That night, in the dorm. Once again, you play the recording of the cafeteria from the first day of the semester.'],
 'room.mom': ['엄마', 'Mom'],
 'hold-phone': ['같은 자리를 다시 튼다. 휴대폰을 쥔 채 한참 그대로 있다.', 'You play the same part again. You sit there for a long while, holding your phone.'],

 // 처음 보는 대사의 상황 글
 's1e07-t1.prompt': ['학과 설명회에서 학과장님을 만나요. 격식 있게 인사하고, 세계 여러 나라를 다루는 우리 학부에 다른 나라에서 막 들어온 학생이라고 밝힌 뒤, 말은 아직 매끄럽지 않아도 부지런히 익히는 중이라고 말해 보세요.', 'You meet the head of your department at an orientation. Greet them formally, say you\'re a new international student in the School of International Studies, and add that your Korean isn\'t smooth yet but you\'re working hard at it.'],
 's1e07-t2.prompt': ['조별 과제를 하는 조원들에게 알려요. 사람들 앞에 나가서 말하기로 한 날이 전과 같지 않게 됐다고 하고, 그러니 각자 찾은 것을 토요일과 일요일 안에 한데 합치자고 의견을 물어 보세요.', 'Tell your project group that the presentation date has changed, and ask what they think about putting everyone\'s research together this weekend.'],
 's1e07-t3.prompt': ['겨울에 유행하는 심한 감기 때문에 지난주 시험 날 의사에게 가 있었어요. 담당 교수님 연구실에 찾아가, 왜 그날 어디에 있었는지 말하고, 의사가 써 준 종이도 챙겼다고 공손하게 말해 보세요.', 'On the day of last week\'s exam, you were at the doctor\'s with a bad flu. At your professor\'s office, politely explain where you were and why, and say you\'ve brought a doctor\'s note.'],
 's1e07-t4.prompt': ['하루 전에 말을 놓은 친구를 보기로 해 놓고 까맣게 모르고 지나갔어요. 먼저 사과하면서 무엇 때문인지 까닭을 붙이고, 앞으로는 이쪽에서 먼저 소식을 전하겠다고 편하게 말해 보세요.', 'Yesterday you completely forgot your plans with a friend you talk casually with. In casual speech, apologize first, say why you forgot, and promise to be the one to reach out from now on.'],
 's1e07-t5.prompt': ['국제처 창구예요. 한국에 더 머물 수 있게 허가 기간을 늘리고 싶은데, 그 일을 맡은 사람을 몰라요. 안내하는 직원에게 공손하게 물어보세요.', 'You\'re at the International Office and want to extend your visa, but you don\'t know who handles it. Politely ask the staff member at the desk who you should talk to.'],
 's1e07-t6.prompt': ['학과 사무실이에요. 지난 학기 점수가 맞는지 다시 봐 달라고 쓴 종이를 들고 왔어요. 인사부터 하고, 무엇 때문에 찾아왔는지 공손하게 말해 보세요.', 'You\'re at the department office with a form asking them to check last semester\'s grade again. Say hello and politely explain what you came to do.'],

 // 카드 줄의 이름표
 'card.formal': ['격식 있는 첫인사', 'A formal first greeting'],
 'card.change': ['바뀐 일 알리기', 'Reporting a change'],
 'card.reason': ['사정 말하기', 'Explaining what happened'],
 'card.sorry': ['사과하기', 'Saying sorry'],
};

/** 대본에서 한국어가 오는 글의 영어. */
export const SCRIPT_EN = {
 'title': 'The one who passed',
 'recap': 'In the last week of August, at dusk, you shot your first scene on the rooftop. You looked your partner in the eye instead of looking at the camera, and said the line you had rewritten as if it were your own.',
 'part-2.title': 'You idiot',
 'part-2.last': 'You practiced alone until dawn and missed class twice. Professor Moon called you in, and outside the practice room you set a day to meet the others again. On the day you handed in your rewritten statement, a note came from your mom: 「선생님, 합격자가 뭐야?」 (Teacher, what does “합격자” mean?)',
 'part-2.goal': 'Briefly apologize to a friend you talk casually with, then open up about everything that has piled up.',
 'choice.mom': 'What you\'ve been hiding from Mom',
 'choice.class': 'The classes you missed',
 'choice.meal': 'The meals you\'ve been skipping',
 'card.title': 'Explaining what happened, saying sorry, reporting a change',
 'card.line-1': 'In a formal setting, use the formal style for your first greeting: 「안녕하십니까. … 신인입니다.」 To pass on what someone told you, use 「-대요」.',
 'card.line-2': 'When you report a change, give the unexpected cause with 「-는 바람에」, and offer another way with 「-더라도 … -(으)면 어떨까요?」',
 'card.line-3': 'To explain what happened to you, add the reasons with 「-느라」 and 「-아/어서」: 「혼자 연습하느라 늦잠을 자서 수업에 빠졌어요.」',
 'card.line-4': 'Say sorry first, and keep it short: 「죄송합니다」 to someone you should speak politely to, 「미안」 to a friend you talk casually with.',
 'next.title': 'Episode 8: What time?',
 'next.line': 'At the International Office window, you explain your situation in your own words. And after a long silence, the notes start coming again.',
};
