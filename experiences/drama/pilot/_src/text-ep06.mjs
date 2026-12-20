// 6화의 화면 글(한국어와 영어). 몽골어는 content-ep06-mn.mjs의 짝이고, 대사와 뜻은 대본(s1/ep06.mjs)에서 온다.
// 글이 문마다 갈리면 <key>.idol과 <key>.actor, 팀마다 갈리면 <key>.rivet과 <key>.noctin으로 적는다. 멤버 이름이 인물표와 같은지는 content-ep06.mjs가 견준다.
// 규칙(AGENTS 글쓰기): 가운뎃점과 줄표를 쓰지 않는다. 처음 보는 대사의 상황 글에는 답에 드는 낱말을 한국어로 쓰지 않는다.
export const TEXT = {
 'hero': ['나는 첫 촬영을 앞둔 유학생', 'You\'re an international student about to go on your first shoot'],
 'logline': ['다섯이 처음 맞춰 보는 연습에서 나만 자꾸 늦어요. 여름 MT를 다녀오면 옥상에서 첫 촬영이 기다려요. 내 차례가 오면 대사를 소리 내어 말해 보세요.',
  'At your first practice together, you\'re the only one of the five who keeps falling behind. After the club\'s summer trip, your first shoot is waiting on a rooftop. When it\'s your turn, say your line out loud.'],
 'speaker.jiho': ['지호', 'Jiho'],
 'speaker.chair': ['회장', 'Club president'],
 'speaker.harin': ['하린', 'Harin'],
 'speaker.senior': ['태오 선배', 'Taeo'],
 'speaker.mother': ['태오 선배 어머니', 'Taeo\'s mom'],
 'speaker.filmmaker': ['영화감독', 'Film director'],
 'speaker.jung': ['정 실장', 'Director Jung'],

 'scene-1.title': ['첫 연습', 'First practice'],
 'scene-1.place': ['학교 연습실, 합격 다음 날 오후 3시', 'A practice room on campus, 3 p.m. the day after you passed'],
 'scene-2.title': ['답장은 「ㅇㅇ」', 'The reply is just “ㅇㅇ”'],
 'scene-2.place': ['휴대폰 단톡방, 그리고 바닷가 MT, 8월', 'The group chat on your phone, then the club retreat by the sea in August'],
 'scene-3.title': ['바다, 그리고 카페 문', 'The sea, then the café door'],
 'scene-3.place': ['바닷가 평상의 밤, 그리고 돌아온 날의 동아리 카페', 'A night on a wooden platform by the sea, then the club café on the day you get back'],
 'scene-4.title': ['그날 밤의 방', 'The group chat that night'],
 'scene-4.place': ['기숙사 계단, 돌아온 날 밤', 'The dorm stairs, the night you get back'],
 'scene-5.title': ['촬영 전', 'Before the shoot'],
 'scene-5.place': ['학교 영상관 옥상과 그 아래 밥차, 촬영 날 오후', 'The media building rooftop and the food truck below it, the afternoon of the shoot'],
 'scene-6.title': ['옥상, 첫 빈 줄', 'On the roof: the first blank line'],
 'scene-6.place': ['영상관 옥상, 8월 마지막 주 해 질 녘', 'The media building rooftop near sunset, the last week of August'],
 'scene-7.title': ['옥상, 진짜 이유', 'On the roof: the real reason'],
 'scene-7.place': ['영상관 옥상, 해가 지기 바로 전', 'The media building rooftop, just before sunset'],
 'scene-8.title': ['한 번 더', 'One more time'],
 'scene-8.place': ['이야기가 끝난 뒤', 'After the story'],

 // 장면 1 첫 연습
 'setup-1.idol': ['합격 다음 날 오후 3시, 학교 연습실. 큰 거울 앞에 다섯이 처음 나란히 선다. 내 자리는 맨 끝이다.', 'The practice room, 3 p.m. the day after you passed. The five of you line up in front of the big mirror for the first time. Your spot is at the very end.'],
 'setup-1.actor': ['합격 다음 날 오후 3시, 학교 연습실. 긴 탁자에 다섯이 대본을 펴고 처음 둘러앉는다.', 'The practice room, 3 p.m. the day after you passed. The five of you open your scripts and sit around the long table for the first time.'],
 'late.idol': ['음악이 시작된다. 넷은 한 사람처럼 움직이는데, 내 팔만 반 박자 늦게 올라간다.', 'The music starts. The other four move like one person, but your arm goes up half a beat late.'],
 'late.actor': ['넷의 대사는 끊김 없이 이어진다. 내 차례에서만 숨이 반 박자 늦게 들어간다.', 'The other four trade lines without a gap. Only when it\'s your turn do you breathe in half a beat too late.'],
 'stopped.idol': ['두 번째에도 같은 자리에서 늦는다. 음악이 꺼지고, 거울 속 다섯이 멈춘다.', 'Second try, late at the same spot. The music cuts out, and all five in the mirror freeze.'],
 'stopped.actor': ['두 번째에도 같은 줄에서 늦는다. 읽던 소리가 끊기고, 탁자가 조용해진다.', 'Second try, late on the same line. The reading stops, and the table goes quiet.'],
 'nod.rivet': ['루이도 고개를 끄덕인다. 레아는 내가 늦은 자리를 적어 둔다.', 'Rui nods too. Rea writes down the spot where you fell behind.'],
 'nod.noctin': ['카일도 고개를 끄덕인다. 도하는 내가 늦은 자리를 적어 둔다.', 'Kyle nods too. Doha writes down the spot where you fell behind.'],
 'door-again.rivet': ['혼자 처음부터 다시 해 본다. 문이 열리고, 윤슬이 음료 두 캔을 들고 들어온다.', 'You run it alone from the top. The door opens, and Yunseul walks in with two canned drinks.'],
 'door-again.noctin': ['혼자 처음부터 다시 해 본다. 문이 열리고, 제이든이 음료 두 캔을 들고 들어온다.', 'You run it alone from the top. The door opens, and Jayden walks in with two canned drinks.'],
 'door-breath.rivet': ['바닥에 앉아 숨을 고른다. 문이 열리고, 윤슬이 음료 두 캔을 들고 들어온다.', 'You sit on the floor and catch your breath. The door opens, and Yunseul walks in with two canned drinks.'],
 'door-breath.noctin': ['바닥에 앉아 숨을 고른다. 문이 열리고, 제이든이 음료 두 캔을 들고 들어온다.', 'You sit on the floor and catch your breath. The door opens, and Jayden walks in with two canned drinks.'],
 'third.idol.rivet': ['세 번째에는 내 팔이 음악과 같이 올라간다. 거울 속에서 윤슬이 엄지를 든다.', 'On the third try, your arm goes up right with the music. In the mirror, Yunseul gives you a thumbs-up.'],
 'third.idol.noctin': ['세 번째에는 내 팔이 음악과 같이 올라간다. 거울 속에서 제이든이 엄지를 든다.', 'On the third try, your arm goes up right with the music. In the mirror, Jayden gives you a thumbs-up.'],
 'third.actor.rivet': ['세 번째에는 내 숨이 대사와 같이 들어간다. 윤슬이 대본 너머로 엄지를 든다.', 'On the third try, your breath and your line finally come together. Over the top of the script, Yunseul gives you a thumbs-up.'],
 'third.actor.noctin': ['세 번째에는 내 숨이 대사와 같이 들어간다. 제이든이 대본 너머로 엄지를 든다.', 'On the third try, your breath and your line finally come together. Over the top of the script, Jayden gives you a thumbs-up.'],

 // 장면 2 답장은 「ㅇㅇ」
 'setup-2': ['여름. 8월에는 창업 동아리 MT가 있다. 그런데 하린의 답이 자꾸 짧아진다.', 'Summer. The startup club\'s MT is in August. But Harin\'s replies keep getting shorter.'],
 'mt': ['MT는 같은 과나 동아리 사람들이 함께 놀고 하룻밤 자고 오는 여행이다.', 'An MT is an overnight trip where students from the same department or club hang out together.'],
 'month-5': ['5월', 'May'],
 'month-6': ['6월', 'June'],
 'oo-asks': ['「ㅇㅇ」이 무슨 뜻인지 모르겠다. 화가 난 걸까? 그 뒤로 하린의 답은 모두 「ㅇㅇ」이고, 나도 먼저 말을 걸지 않았다.', 'You don\'t know what “ㅇㅇ” means. Is she mad? After that, every reply from Harin was “ㅇㅇ”, and you stopped texting first, too.'],
 'race-start': ['8월, 바닷가에서 열린 MT 첫날 저녁. 자전거 경주가 열리고, 지호가 수첩을 들고 출발선에 선다.', 'August, the first evening of the MT by the sea. There\'s a bike race, and Jiho stands at the starting line with his notebook.'],
 'race': ['버스를 놓친 하린은 빌려 탄 자전거로 달린다. 지호는 건널목마다 멈춰 좌우를 본다.', 'Harin, who missed the bus, races on a borrowed bike. Jiho stops at every crossing and looks both ways.'],
 'glove': ['부엌. 회장이 고무장갑 한 짝을 끼고, 나머지 한 짝을 지호에게 내민다.', 'The kitchen. The club president puts on one rubber glove and holds out the other to Jiho.'],
 'sink': ['결국 다 같이 한다. 나는 하린과 개수대 앞에 나란히 서서 그릇을 헹군다.', 'In the end, everyone pitches in. You and Harin stand side by side at the sink, rinsing dishes.'],
 'oo-means': ['「ㅇㅇ」은 「응」을 짧게 쓴 말이었다. 그걸 몰랐다는 게 우스워서 하린이 젖은 손등으로 입을 가리고 웃는다.', '“ㅇㅇ” was just short for “응”, a casual yes. Harin finds it so funny you didn\'t know that she laughs, covering her mouth with the back of a wet hand.'],
 'water': ['둘 다 더 말하지 않는다. 「ㅇㅇ」의 뜻은 알았지만, 하린의 화는 풀리지 않았다.', 'Neither of you says more. You know what “ㅇㅇ” means now, but Harin is still upset.'],

 // 장면 3 바다, 그리고 카페 문
 'setup-3': ['MT 첫날 밤. 다들 방에 들어가고, 평상에 태오 선배와 나만 남아 바다 쪽을 보고 있다.', 'The first night of the MT. Everyone else has gone inside. Only you and Taeo, the older student from your club, are left on the wooden platform, looking out toward the sea.'],
 'buzz': ['평상에 놓인 선배의 휴대폰이 울린다. 화면이 보인다.', 'Taeo\'s phone buzzes on the wooden platform. You can see the screen.'],
 'typo': ['「먹었니」의 받침 하나가 틀렸다. 봄에 우리 엄마가 보낸 쪽지에도 똑같이 「밥 먹엇니?」라고 적혀 있었다.', 'One final consonant in 「먹었니」 is wrong. The note your mom sent in spring had the very same mistake: 「밥 먹엇니?」'],
 'leave-it': ['틀린 글자 이야기는 한마디도 없다. 엄마가 혼자 쓴 글이라 그대로 두는 것이다.', 'He doesn\'t say a word about the misspelling. His mom wrote it all by herself, so he leaves it as it is.'],
 'lost': ['MT에서 돌아온 날 저녁. 학생회관 게시판에 작은 종이가 붙어 있다. 「MT 분실물: 고무장갑 한 짝.」', 'The evening you get back from the MT. There\'s a small slip of paper on the student center bulletin board: “MT lost and found: one rubber glove.”'],
 'cafe': ['동아리 카페 문 앞. 지호가 문에 공지를 붙이고, 회장이 말없이 테이프 끝을 잡아 준다.', 'Outside the club café. Jiho is putting a notice on the door, and the club president silently holds the end of the tape.'],
 'tape': ['회장은 아무 말 없이 테이프를 끝까지 눌러 붙인다.', 'Without a word, the club president presses the tape down to the very end.'],

 // 장면 4 그날 밤의 방
 'setup-4': ['그날 밤, 기숙사 계단. 우리 방이 연달아 울린다.', 'That night, on the dorm stairs. Your group chat keeps buzzing.'],

 // 장면 5 촬영 전
 'setup-5': ['촬영 날 오후, 영상관 옥상. 해가 지기 전에 끝내야 하는 촬영의 첫 리허설이다.', 'The afternoon of the shoot, on the media building rooftop. It\'s the first rehearsal, and the shoot has to wrap before sunset.'],
 'stiff': ['「서울, 어때요?」 다음 줄에서 내 목소리가 굳는다.', 'Right after 「서울, 어때요?」, your voice locks up.'],
 'again': ['두 번째 리허설도 같은 줄에서 멈춘다. 스태프 하나가 말없이 하늘을 본다.', 'The second rehearsal stops at the same line. A crew member quietly looks up at the sky.'],
 'truck.rivet': ['옥상 아래 밥차. 식판도 들지 않고 서 있는 나에게, 카린이 국물 컵 두 개를 들고 온다.', 'The food truck below the rooftop. You\'re standing there without even a tray, and Karin comes over with two cups of broth.'],
 'truck.noctin': ['옥상 아래 밥차. 식판도 들지 않고 서 있는 나에게, 태혁이 국물 컵 두 개를 들고 온다.', 'The food truck below the rooftop. You\'re standing there without even a tray, and Taehyuk comes over with two cups of broth.'],

 // 장면 6 옥상, 첫 빈 줄
 'setup-6.rivet': ['8월 마지막 주 해 질 녘, 영상관 옥상. 웹드라마 「안녕, 서울」의 옥상 장면을 찍는다. 친구 주원 역은 레아다.', 'Near sunset on the media building rooftop, the last week of August. You\'re shooting the rooftop scene of the web drama "Hello, Seoul". Rea plays your friend Juwon.'],
 'setup-6.noctin': ['8월 마지막 주 해 질 녘, 영상관 옥상. 웹드라마 「안녕, 서울」의 옥상 장면을 찍는다. 친구 주원 역은 도하다.', 'Near sunset on the media building rooftop, the last week of August. You\'re shooting the rooftop scene of the web drama "Hello, Seoul". Doha plays your friend Juwon.'],
 'pick-own': ['5화에서 내 말로 고친 대사예요. 어느 줄이었나요?', 'This is the line you rewrote in your own words in Episode 5. Which one was it?'],
 'pick-hard': ['대본의 첫 번째 빈 줄이에요. 서울에서 뭐가 제일 어려웠나요?', 'This is the first blank line in the script. What was the hardest thing for you in Seoul?'],
 'art-map': ['지하철 길 찾기', 'Finding your way on the subway'],
 'art-talk': ['선배 앞의 높임말', 'Polite speech with older students'],
 'art-kiosk': ['키오스크 주문', 'Ordering at a kiosk'],

 // 장면 7 옥상, 진짜 이유
 'setup-7': ['해가 건물 끝에 걸렸다. 해가 지기 전에 남은 한 장면을 찍는다.', 'The sun is touching the edge of the building. You have one scene left to shoot before it sets.'],
 'ask-register': ['주원이 말을 놓자고 해요. 어떤 말투로 이어 갈까요?', 'Juwon suggests switching to casual speech. Will you go on in casual speech or polite speech?'],
 'register.ban': ['반말로 이야기하기', 'Talk casually'],
 'register.jon': ['존댓말로 이야기하기', 'Keep it polite'],
 'pick-meal': ['밥을 먹었냐고 물어요. 뭐라고 답할까요?', 'Juwon asks if you\'ve eaten. What will you say?'],
 'pick-food': ['같이 먹자고 해요. 뭐라고 답할까요?', 'Juwon wants to eat together. What will you say?'],
 'laugh': ['옥상의 모두가 한꺼번에 웃음을 터뜨린다. 그 사이로 정 실장이 휴대폰을 든 채 다가온다.', 'Everyone on the rooftop bursts out laughing at once. Director Jung walks over, phone in hand.'],
 'monitor-on': ['모니터 앞에 모두가 모인다. 아무도 말하지 않고, 장면이 처음부터 흐른다.', 'Everyone gathers around the monitor. No one speaks, and the scene plays from the beginning.'],
 'photo.rivet': ['레아가 아까 찍은 노을 사진을 보내 준다. 사진 한쪽에 내 뒷모습이 들어 있다.', 'Rea sends you the sunset photo she took earlier. There you are on one side of it, seen from behind.'],
 'photo.noctin': ['도하가 아까 찍은 노을 사진을 보내 준다. 사진 한쪽에 내 뒷모습이 들어 있다.', 'Doha sends you the sunset photo he took earlier. There you are on one side of it, seen from behind.'],

 // 처음 보는 대사의 상황 글
 's1e06-t1.prompt': ['같은 수업을 듣는 친구와 기말 이야기를 하고 있어요. 그게 다 지나간 뒤에 둘이 파도를 구경하러 떠나자고 묻고, 철길로 가면 얼마 안 걸린다고 존댓말로 말해 보세요.', 'You and a classmate are talking about finals. In polite speech, ask if they\'d like to go see the sea with you once exams are over, and add that it doesn\'t take long by train.'],
 's1e06-t2.prompt': ['금요일 오후, 선배가 내일 산에 오르자고 해요. 불러 준 데 인사부터 하고, 이미 다른 사람과 만나기로 했다고 한 뒤, 이번 말고 언젠가는 빠지지 않고 함께하고 싶다고 공손하게 말해 보세요.', 'It\'s Friday afternoon, and an older student invites you to go hiking tomorrow. Thank them for asking, politely say you already have plans with someone, and say you\'d really like to go together another time.'],
 's1e06-t3.prompt': ['한국 친구가 파도치는 곳에 가 봤냐고 물어요. 화면이나 종이에 담긴 모습만 안다고 하고, 올해 더운 철에 난생첫 구경을 한다고 존댓말로 말해 보세요.', 'A Korean friend asks if you\'ve ever been to the sea. In polite speech, say you\'ve only seen it in photos and videos, and that you\'ll see it for the very first time this summer.'],
 's1e06-t4.prompt': ['말을 놓은 같은 방 친구가 심심해해요. 저녁에 둘이 한 편 틀어 놓자고 권하고, 바삭바삭 집어 먹을 봉지는 네가 계산하겠다고 편하게 말해 보세요.', 'Your roommate, who you talk casually with, is bored. In casual speech, suggest watching a movie together tonight, and say you\'ll buy the snacks.'],
 's1e06-t5.prompt': ['말을 놓은 친구가 오늘 나와서 놀자고 해요. 잊지 않고 찾아 준 마음에 인사하고, 아직 못 끝낸 학교 일이 남아 어렵겠다고 한 뒤, 이번 말고 또 만나자고 편하게 말해 보세요.', 'A friend you talk casually with asks you to hang out today. In casual speech, thank them for thinking of you, say it\'ll be hard because you still have an assignment to finish, and suggest hanging out another time.'],
 's1e06-t6.prompt': ['서울에 막 온 후배가 버스 타기가 어땠냐고 물어요. 막 왔을 때는 쉽지 않았다고 하고, 문이 열려도 거기가 거기인 줄 모르고 자꾸 더 가 버렸다는 까닭을 존댓말로 붙여 보세요.', 'A younger student who just arrived in Seoul asks what taking the bus was like for you. In polite speech, say it was hard at first, and explain that you kept missing your stop because you didn\'t know where to get off.'],

 // 카드 줄의 이름표
 'card.sorry': ['여럿 앞에서 사과하기', 'Apologizing in front of a group'],
 'card.lets': ['같이 하자고 하기', 'Suggesting doing it together'],
 'card.thanks': ['동갑에게 고맙다고 하기', 'Thanking a friend your age'],
 'card.switch': ['한 방에서 말투 바꾸기', 'Switching between casual and polite in one group chat'],
 'card.call': ['집합', 'Call time'],
 'card.because': ['까닭 붙이기', 'Adding a reason'],
};

/** 대본에서 한국어가 오는 글의 영어. */
export const SCRIPT_EN = {
 'title': 'Summer retreat',
 'recap': 'You passed the final round. You promised the International Office you wouldn\'t miss class, and that night the group chat went from four members to five.',
 'part-2.title': 'Shooting day',
 'part-2.last': 'The call sheet for your first shoot is up in the chat. They\'ll start with your scene, on the rooftop at dusk.',
 'part-2.goal': 'Answer honestly when someone is worried about you. On camera, talk about something you went through and explain why it happened. Stick with the way of speaking you choose, casual or polite, to the very end.',
 'choice.question': 'What will you do?',
 'choice.again': 'Run it alone from the top',
 'choice.breath': 'Sit on the floor and catch your breath first',
 'card.title': 'Saying sorry and trying again, switching between casual and polite on the spot',
 'card.line-1': 'When you apologize for a mistake in front of others, add what you\'ll do next: 「죄송해요. 제가 자꾸 늦었어요. 처음부터 다시 맞춰 볼까요?」',
 'card.line-2': 'To suggest doing something together, use 「-(으)ㄹ까요?」: 「그럼 다 같이 할까요?」',
 'card.line-3': 'When someone your age looks out for you, thank them casually: 「고마워. 좋아, 같이 맞춰 보자!」',
 'card.line-4': 'Even in one group chat, the way you talk changes from line to line. To a friend your age: 「지금 기숙사야.」 To someone older, say the name you chose to call them first, then: 「네, 먹었어요.」',
 'card.line-5': 'On a call sheet, 「집합」 is the time everyone meets. 「오후 6시 집합」 means be there by 6 p.m.',
 'card.line-6': 'To add a reason, use 「-거든요」: 「맨날 길을 잃거든요.」',
 'next.title': 'Episode 7: The one who passed',
 'next.line': 'The more often you hear "Just one more take," the more often your seat in class is empty. Professor Moon calls you in.',
};
