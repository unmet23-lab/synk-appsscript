// 5화 「봄 축제」의 강의 원천(장 docs/오리진/판/261219-LIFE-seoul-drama-ep4-5-play.md의 「5화가 흐르는 차례」, 「새로 그리는 것」,
// 일꾼 계약 experiences/drama/qa/4화5화재생-20261219/계약.md 1절, 2절과 맨 아래 「바뀐 것」).
// 대본(experiences/drama/s1/ep05.mjs)을 고치지 않고 불러와 여덟 장면으로 엮는다. 이 모듈은 빌드(tools/build-drama-world.mjs --ep05)와 시험만 부르고
// 공개판에는 싣지 않는다. 화면은 빌드가 낸 world-lesson-s1e05.json만 받는다. 강의의 꼴은 story/lesson-shape.mjs의 checkStoryLesson이 정본이다.
//
//   대사, 영어 뜻, 능력, 판정 명세   대본에서 온다. 여기서 다시 적지 않는다
//   방 학생 줄의 칸마다 대사          말하기 서버의 대사 은행과 같은 셈(판정기의 칸 펼치기 expandCallCell)으로 대본에서 편다
//   몽골어                        content-ep05-mn.mjs의 [한국어, 몽골어] 짝. 한국어가 지금 글과 다르거나, 짝이 없거나, 남으면 던진다
//   소리 이름                      story/recordings-ep05.mjs의 목록(파일 이름과 글이 거기서 정해진다)
//   여기서 정하는 것                장면 이름과 곳, 지문을 줄인 화면 자막, 빈칸, 되묻는 사람, 사진 자리, 처음 보는 대사의 상황 글, 카드 줄의 이름표
//
// 대본 그대로 쓰지 않는 자리(장의 「정해진 결정과 어긋나는 곳」 3번): 놀이 둘(입장 검사, 말의 리듬), 숨은것(지난 축제 포스터), 엄마 쪽지, 대본 리딩,
// 감독의 말은 이 장에 없다. 노래방 점수와 게시판 종이(배경글)는 사진에 글자를 그리지 않으므로 자막과 게시판 화면 글로 보인다.
// 자막으로 옮긴 지문은 앞머리를 적어 두고, 대본의 지문이 바뀌면 던진다. 조용히 어긋나지 않게 하려는 것이다.
import ep05 from '../../s1/ep05.mjs';
import ep02 from '../../s1/ep02.mjs';
import { 자리사람, 자리채우기, 고를멤버색, 팀값 } from '../../s1/인물표.mjs';
import { dramaReviewRows, dramaSpecOf } from '../../../../tools/lib/drama-spec-review-unit.mjs';
import { CALL_CELLS, callCellId, expandCallCell } from '../../../../tools/lib/드라마판정.mjs';
import { COACH_VOICE } from '../content.mjs';
import { EP05_MN } from '../content-ep05-mn.mjs';
import { BRIDGE_OF, CHOICE_KEYS, cellKey, DREAM_OF, REUSED_REASKS, REVIEW_SCENE, TEXT_ONLY_REASK_ROLES, recordings, shownLines } from '../story/recordings-ep05.mjs';

export const EPISODE_ID = 's1e05';
/** 목표 줄(장의 「5화가 흐르는 차례」): 막힌 줄이 없을 때 마지막 장면에서 다시 하는 줄. 잘못 안 것을 말하는 문형이 이 화의 카드 첫 줄이다. */
export const GOAL_LINE = 's1e05-2';

// 사진 원천(experiences/drama/s1/사진/ep05-<칸>.webp) → 재생 사본. 대본 「칸」의 번호 그대로이고, 칸 05(대본 한 쪽)와 06(게시판)은
// 화면 글이 맡아 사진이 없다(계약 5절).
export const STILLS = Object.freeze(['01', '02', '03', '04', '07', '08', '09', '10', '11', '12', '13', '14', '15', '16']);
export const stillFile = (n) => `ep05-still-${n}.webp`;
/** 칸 16(그날 밤 기숙사 방의 휴대폰)은 2화 칸 12의 사진이다. 같은 방, 같은 밤, 같은 두 손이라 새로 굽지 않았다. */
export const stillSource = (n) => (n === '16' ? 'ep02-12.webp' : `ep05-${n}.webp`);
export const BACKDROP = Object.freeze({ file: 'ep05-backdrop.webp', from: '08' });
/** 방 멤버의 작은 얼굴(experiences/drama/s1/화면조각/얼굴/<PULSE 번호>.webp, 이미 있는 PULSE 사진). 재생 사본 이름은 원천 그대로고, FACES는 [재생 사본, 원천]의 짝이다. */
export const faceFile = (pulse) => `${pulse}.webp`;
export const FACES = Object.freeze(팀값.flatMap((team) => ['리더', '비주얼', '막내', '상대역'].map((자리) => faceFile(자리사람(team, 자리).pulse)).map((file) => Object.freeze([file, file]))));

// 앞 화 녹음을 그대로 쓰는 되묻기. 재생 사본 이름 → { source: 원천 파일, role, at }. 빌드가 원천의 녹음 기록(s1/소리/<머리>.json)의 「말」과 견준다.
export const REUSED_SOUNDS = Object.freeze(Object.fromEntries(Object.entries(REUSED_REASKS).flatMap(([role, files]) => files.map((file, at) => [file, { source: file, role, at }]))));

// ── 화면 글의 한국어와 영어(몽골어는 짝 파일) ──
const TEXT = {
 'hero': ['나는 「안녕, 서울」 최종 심사에 오른 유학생', 'You\'re an international student in the final round for "Hello, Seoul"'],
 'logline': ['최종 심사에는 하린과 나, 둘만 남았어요. 다음 날은 봄 축제라 부스와 공연장 입구도 지켜야 해요. 내 차례가 오면 대사를 소리 내어 말해 보세요.', 'Only two are left for the final round: Harin and you. The next day is the spring festival, and you\'re on duty at the booth and the theater entrance. When it\'s your turn, say your line out loud.'],
 'speaker.jiho': ['지호', 'Jiho'],
 'speaker.chair': ['회장', 'Club president'],
 'speaker.harin': ['하린', 'Harin'],
 'speaker.jung': ['정 실장', 'Director Jung'],
 'speaker.seoha': ['서하', 'Seoha'],
 'speaker.customer': ['손님', 'Customer'],
 'speaker.stage': ['무대감독', 'Stage manager'],
 'speaker.audience': ['관객', 'Audience member'],
 'speaker.elder': ['어르신', 'Elderly guest'],
 'speaker.office': ['국제처 담당자', 'International Office staff'],
 'scene-1.title': ['노래방', 'Noraebang'],
 'scene-1.place': ['학교 앞 노래방, 최종 심사 전날 저녁', 'A noraebang near campus, the evening before the final round'],
 'scene-2.title': ['최종 심사', 'Final audition'],
 'scene-2.place': ['빈 강의실, 최종 심사 날', 'An empty lecture room, the day of the final round'],
 'scene-3.title': ['두 「연기」', 'Two kinds of 연기'],
 'scene-3.place': ['학생회관 게시판과 잔디광장, 최종 심사 날 밤', 'The student union bulletin board and the main lawn, the night of the final round'],
 'scene-4.title': ['고향 음식 부스', 'The hometown food booth'],
 'scene-4.place': ['축제 날 동아리 거리, 창업 동아리 카페의 고향 음식 부스', 'Club street on festival day, at the startup club café\'s hometown food booth'],
 'scene-5.title': ['공연장 입구', 'The theater entrance'],
 'scene-5.place': ['학교 공연장 입구, 축제 날 오후', 'The entrance to the campus theater, festival afternoon'],
 'scene-6.title': ['국제처 전화', 'A call to the International Office'],
 'scene-6.place': ['학교 방송국 회의실, 축제 날 오후 늦게', 'The campus broadcasting station\'s meeting room, late on festival afternoon'],
 'scene-7.title': ['그날 밤의 방', 'The chat room that night'],
 'scene-7.place': ['기숙사 방, 축제 날 밤', 'Your dorm room, the night of the festival'],
 'scene-8.title': ['한 번 더', 'One more time'],
 'scene-8.place': ['이야기가 끝난 뒤', 'After the story'],
 // 장면 1
 'karaoke': ['부스 준비를 마친 저녁, 동아리가 다 같이 노래방에 왔다. 술은 없고 탁자에 음료수 캔이 줄지어 있다. 회장이 눈을 감고 발라드를 끝까지 진지하게 부른다. 화면에 뜬 점수는 41.', 'The evening the booth prep is done, the whole club heads to a noraebang. No alcohol, just a row of soda cans on the table. The club president sings a ballad with eyes closed, dead serious, all the way to the end. The score on the screen: 41.'],
 'harin-sings': ['하린이 마이크를 두 손으로 쥐고 그날 제일 크게 부른다. 화면에 100이 뜬다. 곡 목록 맨 위에 「안녕, 서울」이라는 제목이 보인다.', 'Harin grips the mic with both hands and sings louder than anyone all night. The screen shows 100. At the top of the song list is a title: "Hello, Seoul."'],
 // 장면 2
 'final-read': ['최종 심사. 하린은 친구 역, 나는 유학생 역이다. 하린의 「서울, 어때요?」에 원래 대사 「아직은 모든 게 낯설지만, 곧 익숙해지겠죠.」로 한 번 읽는다. 읽고 나서도 그 줄에서 눈을 떼지 못한다.', 'The final round. Harin plays the friend, and you play the international student. To Harin\'s "So, how\'s Seoul?" you read the original line once: "Everything is still unfamiliar, but I\'ll get used to it soon." Even after reading it, you can\'t take your eyes off that line.'],
 'strike': ['정 실장이 대본 두 부에서 그 줄에 똑같이 줄을 긋는다.', 'Director Jung draws a line through that same line in both copies of the script.'],
 'pick': ['어느 줄로 고칠까요?', 'Which line will you change it to?'],
 // 장면 3
 'board-evening': ['심사가 끝난 저녁, 비가 오기 시작한다. 학생회관 게시판 앞에서 두 종이를 번갈아 본다.', 'The evening after the final round, it starts to rain. In front of the student union bulletin board, you look back and forth between two sheets of paper.'],
 'run-lawn': ['우산을 펴고 잔디광장으로 뛴다.', 'You open your umbrella and run to the main lawn.'],
 'lawn': ['비 오는 잔디광장에 아무도 없다. 의자도, 강사도 없다. 우산을 든 지호가 지나가다 멈춘다.', 'There\'s no one on the rainy lawn. No chairs, no instructor. Jiho walks by with an umbrella and stops.'],
 // 장면 4
 'queue-cat': ['부스 앞에 줄이 선다. 줄 맨 앞에 고양이 사장님이 앉아 있다. 아무도 비키라고 하지 않는다.', 'A line forms in front of the booth. At the very front sits the café cat, 사장님 ("Boss"). Nobody tells it to move.'],
 'steam': ['찜기 뚜껑을 열자 김이 오른다. 손님이 빚어 놓은 만두를 들여다본다.', 'You lift the steamer lid and steam rises. A customer peers at the dumplings.'],
 'bowl': ['회장이 말없이 한 그릇을 다 비우고 빈 그릇을 내민다.', 'Without a word, the club president finishes a whole bowl and holds out the empty one.'],
 'closing': ['오후, 빚어 온 만두가 일찍 다 떨어져 부스를 닫는다. 서하가 장부의 마지막 칸을 맞춰 본다.', 'In the afternoon, the dumplings run out early and you close the booth. Seoha checks the last line of the ledger.'],
 // 장면 5
 'ticket': ['첫 손님이 표를 내민다. 표에 「17:00」.', 'The first guest holds out a ticket. It says "17:00."'],
 'choice.rule': ['규칙대로 말한다', 'Stick to the rules'],
 'choice.ask': ['책임자에게 여쭌다', 'Ask the person in charge'],
 'merge': ['손님이 휴대폰 표를 내밀고, 무대감독이 지나가며 「입으로 한 번.」', 'The guest shows the ticket on their phone, and the stage manager says in passing, "Once out loud."'],
 'elder-comes': ['손주 이름이 적힌 부채를 든 어르신이 천천히 다가온다.', 'An elderly guest holding a fan with a grandchild\'s name on it walks slowly up to you.'],
 'quiet': ['입구가 한가해졌다. 벽 너머로 무대 소리만 들린다. 하린이 와서 옆에 선다. 둘 다 말이 없다.', 'The entrance has gone quiet. Only the sound of the stage comes through the wall. Harin comes and stands next to you. Neither of you says a word.'],
 'ring': ['휴대폰이 울린다. 정 실장이다.', 'Your phone rings. It\'s Director Jung.'],
 'answer': ['대답은 「네.」 한마디뿐이다. 전화가 끊긴다.', 'All you can say is "Yes." The call ends.'],
 'harin-phone': ['하린의 휴대폰은 울리지 않는다. 하린이 화면을 한 번 보고 주머니에 넣는다.', 'Harin\'s phone doesn\'t ring. Harin glances at the screen once and puts it away.'],
 'radio': ['무대감독이 지나가다 멈춰, 하린에게 무전기를 내민다.', 'The stage manager stops on the way past and holds out a walkie-talkie to Harin.'],
 'harin-back': ['하린이 무전기를 허리에 차고 무대 뒤로 돌아선다.', 'Harin clips the walkie-talkie on and turns toward backstage.'],
 // 장면 6
 'office-room': ['그날 오후 늦게, 학교 방송국 회의실. 창밖으로 아직 공연 소리가 들린다. 정 실장이 맞은편에 앉는다.', 'Late that afternoon, in the campus broadcasting station\'s meeting room. You can still hear the show through the window. Director Jung sits down across from you.'],
 'speaker-on': ['정 실장이 휴대폰을 탁자 가운데에 내려놓고 국제처에 전화를 건다. 스피커를 켠다.', 'Director Jung sets the phone in the middle of the table, calls the International Office, and turns on the speaker.'],
 'push': ['정 실장이 휴대폰을 내 쪽으로 밀어 준다. 담당자가 나에게 직접 묻는다.', 'Director Jung slides the phone toward you. The staff member asks you directly.'],
 // 장면 7
 'night': ['그날 밤, 기숙사 방. 휴대폰이 짧게 울리고 방 초대가 뜬다. 정 실장은 이 방에 없다.', 'That night, in your dorm room. Your phone buzzes once and a chat-room invitation pops up. Director Jung isn\'t in this room.'],
 // 장면 8: 처음 보는 대사의 상황(답이 되는 문형은 한국어 글에 쓰지 않는다. 2화, 3화와 같은 약속)
 's1e05-t1.prompt': ['새로 사귄 친구가 토요일과 일요일에 뭘 했냐고 물어요. 옛날 왕이 살던 곳에 처음 들렀고, 막상 보니 짐작한 것과 달리 한참을 걸어도 끝이 안 보일 정도였다고 존댓말로 말해 보세요.', 'A new friend asks what you did last weekend. Say that you visited a royal palace for the first time, and that it was much bigger than you expected.'],
 's1e05-t2.prompt': ['길에서 관광객이 휴대폰 지도의 역 표시를 가리키며 어디냐고 물어요. 이 길로 방향을 바꾸지 않고 걸어가다 보면 오른손 방향에서 찾을 수 있다고 공손하게 알려 주세요.', 'A tourist on the street asks where the subway station is. Politely tell them that if they go straight down this road, they\'ll see it on their right.'],
 's1e05-t3.prompt': ['동아리 회의에서 포스터 두 장 가운데 하나를 골라요. 어느 쪽이 마음에 드는지 말하고, 적힌 제목이 큼직해서 떨어진 자리에서도 읽기 쉽다는 까닭을 붙여 보세요.', 'At a club meeting, you\'re choosing between two posters. Say which one you like better, and explain that the big letters make it easy to see even from far away.'],
 's1e05-t4.prompt': ['한국 친구가 한국에 오기 전에는 학교까지 어떻게 갔냐고 물어요. 그때는 날마다 정류장에서 기다리던 큰 차로 다녔고, 요즘 서울에서는 땅 밑으로 다니는 열차를 더 많이 쓴다고 존댓말로 말해 보세요.', 'A Korean friend asks how you got to school back home. Say that you took the bus every day back home, and that in Seoul you take the subway more often.'],
 's1e05-t5.prompt': ['축제 마지막 날 저녁이에요. 오늘 하루 손을 보태 준 동아리 선배에게 고마운 마음을 전하고, 그 사람 덕에 축제가 아무 탈 없이 지나갔다고 말해 보세요.', 'The festival is over. Thank the older club member who helped you today, and say that thanks to them, everything went well.'],
 // 카드 줄의 이름표
 'card.yeongi': ['두 「연기」', 'Two kinds of 연기'],
 'card.thought': ['잘못 안 것', 'Getting it wrong'],
 'card.guide': ['길 안내', 'Giving directions'],
 'card.escort': ['어른 모시기', 'Walking an elder'],
 'card.room': ['사람마다', 'Person by person'],
};
// 대본에 한국어만 있는 글의 영어(한국어는 대본에서 온다).
const SCRIPT_EN = {
 'title': 'Spring festival',
 'recap': 'You had a fever and missed the first practice, but you and Harin found a new time and got the practice done. Harin and you, once reserve no. 3, are the two left for the final round.',
 'choice.question': 'What do you do?',
 'card.title': 'Two kinds of 연기, giving directions, and different honorifics for different people',
 'card.line-1': 'In 「우천 시 연기」, 연기 means "postponed." In 「연기 특강」, 연기 is the acting an actor does.',
 'card.line-2': 'When you had something wrong, say it with 「-는 줄 알았어요」: 「비가 와도 하는 줄 알았어요.」',
 'card.line-3': 'To give directions, use 「-(으)시면 돼요」: 「이쪽 문으로 들어가시면 돼요.」',
 'card.line-4': 'When you walk an elder somewhere, say 「모셔다 드릴게요」 instead of 「데려다줄게요」.',
 'card.line-5': 'Even in one chat room, you talk differently to each person. To someone older, put what you call them first and use 해요체: 「내일 3시에 갈게요.」 To a same-age friend you agreed to be casual with, use 반말: 「좋아, 우리 말 놓자!」',
 'next.title': 'Episode 6: Summer retreat',
 'next.line': 'Three o\'clock the next day: all five of you meet in the practice room for the first time. "If we go easy on each other, we won\'t make the fall stage."',
};

// 지문만 있는 줄과 그 줄을 보일 자막. 앞머리가 대본과 다르면 던진다.
const STAGE_ROWS = [
 ['부스 준비를 마친 저녁, 동아리가 다 같이 노래방에 왔다.', 'karaoke'],
 ['하린은 친구 역, 나는 유학생 역.', 'final-read'],
 ['심사가 끝난 저녁, 비가 오기 시작한다.', 'board-evening'],
 ['비 오는 잔디광장에 아무도 없다.', 'lawn'],
 ['부스 앞에 줄이 선다.', 'queue-cat'],
 ['오후, 빚어 온 만두가 일찍 다 떨어져 부스를 닫는다.', 'closing'],
 ['첫 손님이 표를 내민다.', 'ticket'],
 ['입구가 한가해졌다.', 'quiet'],
 ['대답은 「네.」 한마디뿐이다.', 'answer'],
 ['하린의 휴대폰은 울리지 않는다.', 'harin-phone'],
 ['하린이 무전기를 허리에 차고 무대 뒤로 돌아선다.', 'harin-back'],
 ['그날 오후 늦게, 학교 방송국 회의실.', 'office-room'],
 ['그날 밤, 기숙사 방.', 'night'],
];
// 말이 「…」뿐인 줄(소리 없음)의 자막.
const SILENT_ROWS = [['마이크를 두 손으로 쥐고 그날 제일 크게 부른다.', 'harin-sings']];
// 상대 줄의 지문을 그 줄 앞(before)이나 뒤(after)의 자막으로 보인다. head는 대본 지문의 앞머리다.
const CUES = {
 'ep05-jung-02': { after: 'strike', head: '대본 두 부에서 그 줄에 똑같이 줄을 긋는다' },
 'ep05-customer-01': { before: 'steam', head: '찜기 뚜껑을 열자 김이 오른다.' },
 'ep05-chair-02': { before: 'bowl', head: '말없이 한 그릇을 비우고 빈 그릇을 내민다.' },
 'ep05-audience-02': { choice: true, head: '다음 손님이 학생 앞에서 두 손을 모은다. 고르는 순간' },
 'ep05-elder-01': { before: 'elder-comes', head: '손주의 이름이 적힌 부채를 든 어르신이 천천히 다가온다' },
 'ep05-jung-03': { before: 'ring', head: '학생의 휴대폰이 울린다.' },
 'ep05-stage-05': { before: 'radio', head: '지나가다 멈춰, 하린에게 무전기를 내민다' },
 'ep05-jung-06': { after: 'speaker-on', head: '휴대폰을 탁자 가운데에 내려놓고 국제처에 전화를 건다.' },
 'ep05-office-04': { before: 'push', head: '정 실장이 휴대폰을 학생 쪽으로 밀어 준다.' },
};
/** 합격 전화 줄(재생기가 이 줄에서 통로의 pass()를 부른다). */
export const PASS_LINE = 'ep05-jung-03';
/** 국제처에서 정 실장이 학생을 소개하는 꿈판 줄(합격 뒤의 문으로 고른다). */
export const INTRO_LINE = 'ep05-jung-intro';
const SILENT = /^[….\s]*$/;
// 줄이 시작될 때 바뀌는 사진(대본 「칸」의 번호). 없는 줄은 앞 사진 그대로다. 장면의 첫 사진은 SCENES에 있다.
const STILL_AT = { 'harin-sings': '02', 'ep05-harin-02': '04', 'queue-cat': '09', 'bowl': '10', 'ep05-audience-01': '12', 'quiet': '13', 'radio': '14' };
// 3번 장면은 게시판(칸 06, 화면 글)에서 열려 그 장면의 사진 하나인 칸 07이 머리 사진이다.
// 7번 장면(그날 밤의 방)은 휴대폰 화면이 맡아 사진이 없다(칸 16, 계약 5절). 8번 장면은 목표 줄의 장면(3번) 사진이다.
const SCENES = [{ n: 1, still: '01' }, { n: 2, still: '03' }, { n: 3, still: '07' }, { n: 4, still: '08' }, { n: 5, still: '11' }, { n: 6, still: '15' }, { n: 7, still: '16' }, { n: 8, still: '07' }];

// 대사 카드의 빈칸(한 줄에 둘까지). 판정 명세의 핵심 말 가운데 그 줄에서 배우는 말만 고른다. 빈칸마다 명세의 핵심 말이나 허용 표현과 겹쳐야 한다.
// 방 학생 줄은 칸마다 부르는 말만 다르므로 같은 빈칸을 쓴다(부르는 말은 1화 정문 부스에서 고른 말이라 빈칸으로 두지 않는다).
export const BLANKS = Object.freeze({
 's1e05-1': ['처음이에요', '가 봤어요'], 's1e05-a1': ['어색해요', '바꾸고 싶어요'], 's1e05-a2': ['짧게 말해', '해 봐서 알아'],
 's1e05-a3': ['잘 몰라요', '그래서'], 's1e05-a3-c2': ['그래도', '어제보다'], 's1e05-a3-c3': ['그래서', '알게 돼요'],
 's1e05-2': ['비가 와도', '하는 줄 알았어요'], 's1e05-3': ['명절에', '드셔 보세요'], 's1e05-4': ['덕분에', '감사합니다'],
 's1e05-5': ['맞죠', '들어가시면 돼요'], 's1e05-6': ['저쪽 끝에', '모셔다 드릴게요'], 's1e05-7': ['빠지지 않겠습니다'],
 's1e05-8': ['잘 부탁드려요', '갈게요'], 's1e05-9': ['말 놓자'], 's1e05-10': ['읽어 올게요'], 's1e05-11': ['맞춰 볼까요'],
});
// 못 들었을 때 되묻는 사람(장의 「5화가 흐르는 차례」). 방 학생 줄은 받는 멤버가 글 말풍선으로 되묻는다.
const REASK_BY = {
 's1e05-1': 'jiho', 's1e05-a1': 'jung', 's1e05-a2': 'harin', 's1e05-a3': 'harin', 's1e05-2': 'jiho', 's1e05-3': 'customer', 's1e05-4': 'seoha',
 's1e05-5': 'audience', 's1e05-6': 'elder', 's1e05-7': 'office', 's1e05-8': 'leader', 's1e05-9': 'maknae', 's1e05-10': 'visual', 's1e05-11': 'partner',
};
const REASK_ROLES = { jiho: '지호', jung: '정실장', harin: '하린', customer: '부스손님', seoha: '서하', audience: '관객', elder: '어르신', office: '담당자', leader: '리더', maknae: '막내', visual: '비주얼', partner: '상대역' };
const HEADS = ['jiho', 'chair', 'harin', 'jung', 'seoha', 'customer', 'stage', 'audience', 'elder', 'office'];
const SPEAKER_LABELS = { jiho: 'Jiho', chair: 'President', harin: 'Harin', jung: 'Director Jung', seoha: 'Seoha', customer: 'Customer', stage: 'Stage manager', audience: 'Audience', elder: 'Elder', office: 'Intl. Office' };
// 방 멤버의 자리 키 → 강의의 자리 이름(lesson-shape.mjs의 SEATS).
const SEATS = Object.freeze({ 리더: 'leader', 비주얼: 'visual', 막내: 'maknae', 상대역: 'partner' });
// 대본의 방 줄 꼴(글) → 방 message의 갈래.
const ROOM_KINDS = Object.freeze({ 방: 'bubble', 방알림: 'invite', 공지: 'notice', 카드: 'card' });
const CARD_TAGS = ['yeongi', 'thought', 'guide', 'escort', 'room'];
// 1화가 장면의 대사 카드 줄에 주는 난도와 같다. 대본에 난도가 적힌 줄은 그 값을 쓴다.
const CARD_DIFFICULTY = 1;

const media = (file) => `media/${file}`;
const relatesToKey = (blank, keys) => keys.some((k) => k.word.includes(blank) || blank.includes(k.word) || (k.alts || []).some((a) => blank.includes(a)));

/** 대본과 몽골어 짝으로 강의 원천을 짓는다. 소리와 사진은 모두 있는 것으로 치고 주소를 적으며, 빌드가 아직 없는 것을 null로 바꾼다.
 *  돌려주는 것: { lesson, reveals, specs(줄 이름 → { kind, text, spec }) }. 명세는 강의에 싣지 않고 은행과 견주는 데만 쓴다.
 *  specs에는 고친 대사 후보(-c2, -c3)와 방 학생 줄의 칸 항목(s1e05-8:idol.eonni.rivet 꼴)이 든다. 방 학생 줄 자체의 id(s1e05-8)는 은행에 없어 넣지 않는다.
 *  answerSec과 reviewed는 빌드가 은행에서 채운다. */
export function storySource({ script = ep05, mn = EP05_MN, text = TEXT } = {}) {
 const used = new Set();
 const mnOf = (key, ko) => {
  const pair = Object.hasOwn(mn, key) ? mn[key] : null;
  if (!Array.isArray(pair) || typeof pair[1] !== 'string' || !pair[1].trim()) throw new Error(`몽골어 짝이 없다: ${key}. ${ko}`);
  if (pair[0] !== ko) throw new Error(`몽골어 짝의 한국어가 지금 글과 다르다: ${key}. 글을 고쳤으면 몽골어도 다시 옮긴다(지금 글: ${ko})`);
  used.add(key);
  return pair[1];
 };
 const T = (key, ko = text[key]?.[0], en = text[key]?.[1] ?? SCRIPT_EN[key]) => {
  if (!ko || !en) throw new Error(`화면 글이 없다: ${key}`);
  const t = { ko, en, mn: mnOf(key, ko) };
  // 자리 키를 채우는 것은 대사뿐이다. 화면 글에 남으면 학생에게 그대로 보인다.
  if (/[{}]/.test(t.ko + t.en + t.mn)) throw new Error(`화면 글에 채워지지 않는 자리 키가 남았다: ${key}`);
  return t;
 };
 const files = recordings(script);
 const entries = new Map(dramaReviewRows(script).map((e) => [e.row.id, e]));
 const specOf = (id) => { const e = entries.get(id); if (!e) throw new Error(`대본 검수 줄에 없는 학생 줄이다: ${id}`); return dramaSpecOf(e); };
 const specs = new Map();
 const still = (id) => (STILL_AT[id] ? { still: media(stillFile(STILL_AT[id])) } : {});
 const stage = (id, caption = T(id)) => ({ type: 'stage', id, ...still(id), caption });
 const says = (row, head) => { if (!String(row.지문 ?? '').startsWith(head)) throw new Error(`자막으로 옮긴 지문이 대본과 다르다: 「${head}」로 시작해야 하는데 「${row.지문 ?? ''}」이다`); };
 const said = (key, row) => ({ text: row.말, meaning: row.뜻, meaningMn: mnOf(key, row.말) });
 const background = (n, seat) => {
  const found = (script.촬영일.find((d) => d.n === n)?.배경글 ?? []).filter((g) => g.자리 === seat);
  if (found.length !== 1) throw new Error(`대본의 배경글을 찾지 못했다: 촬영일 ${n} ${seat}`);
  return found[0];
 };
 const fileOf = (pred, what) => {
  const hits = files.filter(pred);
  if (hits.length !== 1) throw new Error(`녹음 목록에서 줄 하나를 고르지 못했다(${hits.length}개): ${what}`);
  return hits[0];
 };
 const idOf = (f) => f.file.replace(/\.mp3$/, '');

 // ── 상대의 말 ──
 function actor(row, scene) {
  const phone = row.전화 === true ? { phone: true } : {};
  if (row.다리) {                                                       // 합격 전화의 다리 한 줄: 통로가 돌려준 방향의 갈래만 들린다
   const ways = Object.entries(BRIDGE_OF).map(([way, key]) => {
    const t = row.다리[way], f = fileOf((x) => x.kind === 'line' && x.bridge === key, `다리 ${way}`);
    if (f.text !== t.말) throw new Error(`다리 줄의 글이 녹음 목록과 다르다: ${way}`);
    return [key, { ...said(idOf(f), t), audio: media(f.file) }, f.head];
   });
   return { type: 'actor', id: row.id, speaker: ways[0][2], ...phone, bridge: Object.fromEntries(ways.map(([key, one]) => [key, one])) };
  }
  if (row.꿈판) {                                                       // 꿈판이 있는 줄: 합격 뒤의 문(door)으로 고른다
   const byDream = Object.fromEntries(Object.entries(DREAM_OF).map(([part, dream]) => {
    const t = row.꿈판[part], f = fileOf((x) => x.kind === 'line' && x.dream === dream && x.role === row.누가 && x.scene === scene, `꿈판 ${dream} ${row.말}`);
    if (f.text !== t.말) throw new Error(`꿈판 줄의 글이 녹음 목록과 다르다: ${dream}`);
    return [dream, { speaker: f.head, ...said(idOf(f), t), audio: media(f.file) }];
   }));
   return { type: 'actor', id: INTRO_LINE, ...phone, byDream };
  }
  const f = fileOf((x) => x.kind === 'line' && x.role === row.누가 && x.scene === scene && x.text === row.말 && !x.choice, `장면 ${scene} ${row.누가} ${row.말}`);
  const id = idOf(f);
  return { type: 'actor', id, speaker: f.head, ...said(id, row), audio: media(f.file), ...still(id), ...phone, ...(id === PASS_LINE ? { event: 'pass' } : {}) };
 }

 // ── 나의 말 ──
 const model = (pred, what) => media(fileOf((f) => f.kind === 'model' && pred(f), `모범 읽기 ${what}`).file);
 const blanksOf = (id, keys) => {
  const blanks = BLANKS[id];
  if (!blanks) throw new Error(`빈칸을 정하지 않은 학생 줄이다: ${id}`);
  for (const b of blanks) if (!relatesToKey(b, keys)) throw new Error(`빈칸이 판정 명세의 핵심 말과 겹치지 않는다: ${id} ${b}`);
  return [...blanks];
 };
 function student(row) {
  if (!REASK_BY[row.id]) throw new Error(`되묻는 사람을 정하지 않은 학생 줄이다: ${row.id}`);
  if (row.방 === true) return roomStudent(row);
  specs.set(row.id, { kind: 'scene', text: row.말, spec: specOf(row.id) });
  const head = { skill: row.능력, difficulty: row.난도 ?? CARD_DIFFICULTY, to: row.명세.to };
  const item = {
   type: 'student', id: row.id, ...said(row.id, row), ...head,
   modelAudio: model((f) => f.id === row.id, row.id), blanks: blanksOf(row.id, row.명세.keys), reaskBy: REASK_BY[row.id],
   ...still(row.id), ...(row.id === GOAL_LINE ? { goal: true } : {}),
  };
  if (!Array.isArray(row.후보)) return item;
  // 고친 대사 고르기(해 보는 30초): 세 후보 가운데 하나를 골라 그 줄로 말한다. 고른 것은 저장하지 않는다(장 결정 5).
  // 줄 자체의 칸은 첫 후보와 같다. 후보 둘째와 셋째는 대본의 은행줄이 펴는 줄(-c2, -c3)이다.
  if (row.후보.length !== 3) throw new Error(`고친 대사 후보가 셋이 아니다: ${row.id}`);
  const candidates = row.후보.map((c, k) => {
   const id = k === 0 ? row.id : `${row.id}-c${k + 1}`;
   if (k === 0 && (c.말 !== row.말 || JSON.stringify(c.명세) !== JSON.stringify(row.명세))) throw new Error(`첫 후보가 줄 자체와 다르다: ${row.id}`);
   if (k > 0) specs.set(id, { kind: 'scene', text: c.말, spec: specOf(id) });
   return { id, ...said(id, c), skill: c.능력 ?? row.능력, to: c.명세.to, difficulty: c.난도 ?? head.difficulty, modelAudio: model((f) => f.id === id, id), blanks: blanksOf(id, c.명세.keys) };
  });
  return { ...item, take: row.테이크 === true, pick: T('pick'), candidates };
 }
 // 그날 밤 방의 학생 줄: 칸(<문>.<addr>.<팀>)마다 펼친 대사와 칸 항목 id. 재생기가 통로가 알려 준 학생 칸으로 고른다.
 // 칸 펼치기는 말하기 서버의 은행(tools/build-world-speaking-talk.mjs의 dramaLines)과 같은 함수(expandCallCell)로 대본에서 한다.
 function roomStudent(row) {
  const seat = SEATS[row.명세.상대];
  if (!seat || REASK_BY[row.id] !== seat) throw new Error(`방 학생 줄의 받는 사람이 멤버 자리가 아니다: ${row.id} ${row.명세.상대}`);
  const meaningMn = mnOf(row.id, row.말), blanks = blanksOf(row.id, row.명세.keys), spec = specOf(row.id);
  const byCell = Object.fromEntries(CALL_CELLS.map((cell) => {
   const id = callCellId(row.id, cell), key = cellKey(cell);
   const cellSpec = { ...expandCallCell(spec, { ...cell, name: 자리사람(cell.team, spec.상대).이름 }), id };
   for (const b of blanks) if (!cellSpec.line.includes(b)) throw new Error(`빈칸이 칸의 대사에 없다: ${id} ${b}`);
   specs.set(id, { kind: 'scene', text: cellSpec.line, spec: cellSpec });
   return [key, { id, text: cellSpec.line, meaning: row.뜻, meaningMn, modelAudio: model((f) => f.id === row.id && f.cells?.includes(key), id), blanks: [...blanks] }];
  }));
  const { id: _cell, ...first } = byCell[cellKey(CALL_CELLS[0])];
  return { type: 'student', id: row.id, room: true, from: seat, ...first, skill: row.능력, difficulty: row.난도 ?? CARD_DIFFICULTY, to: row.명세.to, reaskBy: seat, byCell };
 }
 // 판정하지 않는 내 말(고르기의 갈래). 은행에 없고 모범 읽기 목소리로만 들려준다.
 function self(row, key) {
  if (row.판정 !== false) throw new Error(`판정하지 않는 내 말이 아니다: ${row.말}`);
  const id = `self-${key}`;
  return { type: 'self', id, ...said(id, row), audio: model((f) => f.id === id, id) };
 }
 // 고르는 순간(대본 「고르기」). 두 갈래 모두 내 말 한 줄과 상대의 반응 한 줄이고, 손님이 휴대폰 표를 내미는 자막으로 모인다. 저장하지 않는다.
 function choice(scene) {
  const { 물음, 갈래, 합류 } = script.고르기;
  if (갈래.length !== CHOICE_KEYS.length) throw new Error('고르기의 갈래가 둘이 아니다');
  if (합류 !== TEXT.merge[0]) throw new Error('대본 고르기의 합류 글이 바뀌었다. 화면 자막(merge)도 다시 옮긴다');
  const reaction = (row, key) => {
   const f = fileOf((x) => x.kind === 'line' && x.choice === key && x.text === row.말, `고르기 반응 ${key}`), id = idOf(f);
   if (f.role !== row.누가 || f.scene !== scene) throw new Error(`고르기 반응의 녹음이 다르다: ${key}`);
   return { type: 'actor', id, speaker: f.head, ...said(id, row), audio: media(f.file) };
  };
  return [
   { type: 'choice', id: 'choice', question: T('choice.question', 물음), options: CHOICE_KEYS.map((key, i) => ({ id: key, label: T(`choice.${key}`, 갈래[i].고름), items: [self(갈래[i].줄, key), reaction(갈래[i].반응, key)] })) },
   stage('merge'),
  ];
 }

 // ── 대본 한 쪽(장의 「새로 그리는 것」 5번) ──
 // 정 실장이 줄을 그은 뒤 한 번(친구 줄과 그은 원래 대사), 고친 대사를 말한 뒤 고친 줄과 여백 글을 이어 쌓는다(줄 긋기 → 고친 줄 → 여백 글).
 const ORIGINAL = (() => {
  const row = ep02.촬영일.flatMap((d) => Object.values(d.꿈?.판 ?? {}).flatMap((p) => p.줄 ?? [])).find((r) => r.id === 's1e02-a3');
  if (!row) throw new Error('2화 대본에서 원래 대사(s1e02-a3)를 찾지 못했다');
  if (!TEXT['final-read'][0].includes(`「${row.말}」`)) throw new Error('최종 심사 자막의 원래 대사가 2화 대본과 다르다');
  return row;
 })();
 const FRIEND = (() => {
  const rows = shownLines(script).filter((x) => x.scene === 2 && x.line.누가 === '하린' && x.line.말 === '서울, 어때요?');
  if (rows.length !== 1) throw new Error('최종 심사에서 하린의 「서울, 어때요?」를 한 줄로 찾지 못했다');
  const f = fileOf((x) => x.kind === 'line' && x.scene === 2 && x.text === rows[0].line.말, '친구 줄');
  return { ...said(idOf(f), rows[0].line), role: 'line' };
 })();
 const struck = () => ({ ...said('script.original', ORIGINAL), role: 'struck' });

 // 게시판(칸 06): 대본의 배경글 셋을 옮긴다. 화면 글에는 가운뎃점을 쓰지 않으므로(AGENTS 글쓰기 4) 포스터의 「 · 」 구분만 쉼표로 바꿔 보인다.
 const plain = (value) => value.replace(/ · /g, ', ');
 const board = () => ({ type: 'screen', id: 'board', view: 'notice', lines: [
  ['게시판', 'board-1', 'title'], ['게시판, 특강 종이 옆의 작은 종이', 'board-2', 'body'], ['게시판 아래쪽', 'board-3', 'body'],
 ].map(([seat, key, role]) => { const g = background(4, seat); return { text: plain(g.글), meaning: plain(g.뜻), meaningMn: mnOf(key, plain(g.글)), role }; }) });

 // ── 그날 밤의 방(장의 「새로 그리는 것」 10번, 계약 2절 10번과 「바뀐 것」) ──
 const roomDay = script.촬영일.find((d) => d.방장면);
 if (!roomDay || roomDay.방장면.id !== `${EPISODE_ID}.room`) throw new Error('대본에 5화 방장면(s1e05.room)이 없다');
 const names = (() => {
  const { 방이름 } = roomDay.방장면;
  if (방이름.아이돌 !== '{팀}') throw new Error(`아이돌 문의 방 이름이 팀 이름이 아니다: ${방이름.아이돌}`);
  return {
   idol: Object.fromEntries(팀값.map((team) => [team, T(`room.${team}`, 자리채우기('{팀}', team), 자리채우기('{team}', team, 'en'))])),
   actor: T('room.actor', 방이름.배우, '"Hello, Seoul" cast'),
  };
 })();
 const [from, to] = roomDay.방장면.인원;
 let roomStarted = false;
 const TEAM_KEYS = /\{(리더|비주얼|막내|상대역|다른팀리더|팀|다른팀)\}/;
 function room(row) {
  const kind = ROOM_KINDS[row.글];
  const key = `room-${row.id.split('-').at(-1)}`;
  const message = { kind };
  if (kind !== 'invite') {
   message.from = SEATS[row.쓴사람];
   if (!message.from) throw new Error(`방에 모르는 사람이 있다: ${row.쓴사람}`);
  }
  // 꿈판이 두 문의 제목을 모두 덮으면 바탕 제목은 어느 판에서도 보이지 않아 두지 않는다.
  const titledByDream = Object.keys(DREAM_OF).every((part) => row.꿈판?.[part]?.제목);
  if ((kind === 'notice' || kind === 'card') && row.제목 && !titledByDream) message.title = T(`${key}.title`, row.제목, row.제목뜻);
  if (TEAM_KEYS.test(row.말)) {                                          // {리더}, {팀} 같은 자리는 팀마다 채워 byTeam으로 둔다
   message.byTeam = Object.fromEntries(팀값.map((team) => {
    const ko = 자리채우기(row.말, team);
    return [team, { text: ko, meaning: 자리채우기(row.뜻, team, 'en'), meaningMn: mnOf(`${key}.${team}`, ko) }];
   }));
  } else Object.assign(message, said(key, row));
  if (row.꿈판) {                                                        // 꿈판은 바뀌는 칸만 덮는다(공지는 제목, 말풍선은 대사)
   message.byDream = Object.fromEntries(Object.entries(row.꿈판).map(([part, v]) => {
    const dream = DREAM_OF[part], one = {};
    if (!dream) throw new Error(`방 줄의 모르는 꿈판: ${part}`);
    if (v.제목) one.title = T(`${key}.title.${dream}`, v.제목, v.제목뜻);
    if (v.말) Object.assign(one, said(`${key}.${dream}`, v));
    return [dream, one];
   }));
  }
  const out = { type: 'screen', id: row.id, view: 'room', ...(roomStarted ? {} : { names, members: { from, to } }), message };
  roomStarted = true;
  return out;
 }
 // 멤버 색(장의 「새로 그리는 것」 11번): 아이돌 문만. 두 팀이 고를 색은 같다(인물표의 고를멤버색).
 function color(row) {
  if (row.문 !== '아이돌') throw new Error('멤버색 조각이 아이돌 문의 것이 아니다');
  const list = 고를멤버색(팀값[0]);
  if (팀값.some((team) => JSON.stringify(고를멤버색(team)) !== JSON.stringify(list))) throw new Error('두 팀의 고를 색이 다르다. 강의의 색을 팀마다 나눠야 한다');
  return { type: 'fragment', id: row.id, fragment: 'color', colors: list.map((c) => ({ id: c.id, name: T(`color.${c.id}`, c.이름, c.영어), hex: c.색 })) };
 }
 // 시즌 목표(장의 「5화가 흐르는 차례」): 합격 전화 뒤 한 줄 자막으로 처음 보인다. 아이돌 문은 대본의 시즌목표, 배우 문은 그 꿈판이다.
 function seasonGoal() {
  const g = script.시즌목표;
  if (g?.열림 !== '합격 전화') throw new Error('시즌 목표가 합격 전화에서 열리지 않는다');
  return { type: 'stage', id: 'season-goal', goal: true, byDream: { idol: T('season-goal.idol', g.말, g.뜻), actor: T('season-goal.actor', g.꿈판.배우.말, g.꿈판.배우.뜻) } };
 }

 /** 장면 하나의 줄을 차례로 강의 줄로 바꾼다. */
 function walk(rows, scene) {
  const out = [];
  let picked = null;
  for (const row of rows) {
   if (row.누가 === '학생') {
    const item = student(row);
    if (item.candidates) picked = item;
    out.push(item);
   } else if (row.누가 && (row.다리 || row.꿈판 || !SILENT.test(row.말 ?? ''))) {
    const item = actor(row, scene), cue = CUES[item.id];
    if (cue) says(row, cue.head);
    if (cue?.before) out.push(stage(cue.before));
    out.push(item);
    if (cue?.after) out.push(stage(cue.after));
    if (cue?.choice) out.push(...choice(scene));
    if (item.id === 'ep05-jung-02') out.push({ type: 'screen', id: 'script-struck', view: 'script', lines: [FRIEND, struck()] });
   } else if (row.누가) {                                                // 말이 「…」뿐인 줄
    const found = SILENT_ROWS.filter(([h]) => String(row.지문 ?? '').startsWith(h));
    if (found.length !== 1) throw new Error(`화면에서 어떻게 보일지 정하지 않은 말 없는 줄이다: ${row.누가} ${row.지문}`);
    out.push(stage(found[0][1]));
   } else if (row.글 === '내레이션') {                                   // 속말: 소리 없이 내 줄 자리에
    says(row, '우산을 펴고 잔디광장으로 뛴다');
    out.push({ type: 'stage', id: 'inner-rain', inner: said('inner-rain', row), caption: T('run-lawn') });
   } else if (row.글 === '대본 여백') {                                  // 고친 줄을 적고, 여백에 연필 글
    if (!picked) throw new Error('고친 대사 고르기 줄이 대본 여백보다 앞에 없다');
    if (row.쓴사람 !== '정실장') throw new Error(`대본 여백을 쓴 사람이 정 실장이 아니다: ${row.쓴사람}`);
    const first = picked.candidates[0];
    out.push({ type: 'screen', id: 'script-revised', view: 'script', lines: [FRIEND, struck(), { text: first.text, meaning: first.meaning, meaningMn: first.meaningMn, role: 'revised', of: picked.id }] });
    out.push({ type: 'screen', id: 'script-margin', view: 'script', margin: [{ ...said('margin', row), by: 'jung' }] });
   } else if (ROOM_KINDS[row.글]) out.push(room(row));
   else if (row.조각 === '멤버색') out.push(color(row));
   else if (row.지문 && !row.글) {
    const found = STAGE_ROWS.filter(([h]) => String(row.지문).startsWith(h));
    if (found.length !== 1) throw new Error(`화면에서 어떻게 보일지 정하지 않은 지문이다: ${row.지문}`);
    const id = found[0][1];
    out.push(stage(id));
    if (id === 'board-evening') out.push(board());
    if (id === 'answer') out.push(seasonGoal());
   } else throw new Error(`모르는 대본 줄이다: ${JSON.stringify(row).slice(0, 120)}`);
  }
  return out;
 }

 // 노래방 화면의 점수는 사진에 그리지 않고 첫 자막에 옮긴다(장의 「정해진 결정과 어긋나는 곳」 3번).
 const score = background(2, '노래방 화면');
 if (!TEXT.karaoke[0].endsWith(`${score.글.replace(/^점수 /, '점수는 ')}.`)) throw new Error(`노래방 점수가 대본 배경글(${score.글})과 다르다`);
 const shown = shownLines(script).filter((x) => !x.choice);
 const roomRows = roomDay.줄.filter((row) => ROOM_KINDS[row.글] || (row.누가 === '학생' && row.방 === true));
 const scenes = SCENES.map(({ n, still: number }) => {
  const sceneHead = { n, id: `${EPISODE_ID}.${n}`, title: T(`scene-${n}.title`), place: T(`scene-${n}.place`), still: number ? media(stillFile(number)) : null };
  if (n === REVIEW_SCENE) return { ...sceneHead, kind: 'review', goal: GOAL_LINE, candidates: script.처음보는대사.map((row) => {
   specs.set(row.id, { kind: 'unseen', text: row.말, spec: specOf(row.id) });
   return { id: row.id, prompt: T(`${row.id}.prompt`), skill: row.능력, difficulty: row.난도, to: row.명세.to };
  }) };
  const items = walk(shown.filter((x) => x.scene === n).map((x) => x.line), n);
  const roomScene = items.some((x) => x.view === 'room') ? { roomScene: { id: roomDay.방장면.id, lines: roomRows.map((row) => ({ id: row.id, kind: row.누가 === '학생' ? '학생' : row.글 })) } } : {};
  return { ...sceneHead, kind: 'story', ...roomScene, items };
 });

 const afterDot = (title) => String(title).split(' · ').at(-1);
 const seatsOfTeam = (team) => Object.fromEntries(Object.entries(SEATS).map(([자리, seat]) => {
  const p = 자리사람(team, 자리);
  return [seat, { name: T(`member.${team}.${seat}`, p.이름, p.영어), face: media(faceFile(p.pulse)) }];
 }));
 if (script.카드.줄.length !== CARD_TAGS.length) throw new Error(`카드 줄이 ${CARD_TAGS.length}줄이 아니다: ${script.카드.줄.length}`);
 const lesson = {
  id: EPISODE_ID, tag: 'EP.05', kicker: 'Episode 05',
  title: T('title', afterDot(script.제목)), hero: T('hero'), logline: T('logline'), recap: T('recap', script.지난회),
  goalLine: GOAL_LINE,
  speakers: Object.fromEntries(HEADS.map((h) => [h, { name: T(`speaker.${h}`), label: SPEAKER_LABELS[h] }])),
  // 방 멤버(팀마다 네 자리)의 이름과 말풍선 옆 작은 얼굴(장 결정 8: 5화 방에서 처음 보인다).
  members: Object.fromEntries(팀값.map((team) => [team, seatsOfTeam(team)])),
  reasks: Object.fromEntries(Object.entries(REASK_ROLES).map(([h, role]) => {
   const lines = script.되묻기[role];
   if (!Array.isArray(lines) || lines.length !== 3) throw new Error(`되묻기가 셋이 아니다: ${role}`);
   if (TEXT_ONLY_REASK_ROLES.includes(role)) return [h, lines.map((line) => ({ text: line }))];   // 방 멤버는 글 말풍선으로만 되묻는다
   const own = files.filter((f) => f.kind === 'reask' && f.role === role).map((f) => f.file), sounds = own.length ? own : [...(REUSED_REASKS[role] ?? [])];
   if (sounds.length !== 3) throw new Error(`되묻기 소리가 셋이 아니다: ${role}`);
   return [h, lines.map((line, i) => ({ text: line, audio: media(sounds[i]) }))];
  })),
  coach: Object.fromEntries(Object.entries(COACH_VOICE).map(([k, v]) => [k, { text: v.text, audio: media(v.file) }])),
  scenes,
  // 카드의 다섯 줄은 한국어로 쓴 설명이라 뜻을 함께 싣는다.
  card: { title: T('card.title', script.카드.제목), lines: script.카드.줄.map((line, i) => {
   const t = T(`card.line-${i + 1}`, line);
   return { text: t.ko, meaning: t.en, meaningMn: t.mn, to: T(`card.${CARD_TAGS[i]}`) };
  }) },
  next: { title: T('next.title', script.예고.제목.replace(' · ', ', ')), line: T('next.line', script.예고.한줄), image: null },
  assets: { poster: media(stillFile('01')), backdrop: media(BACKDROP.file) },
 };
 const reveals = Object.fromEntries(script.처음보는대사.map((row) => [row.id, { text: row.말, modelAudio: model((f) => f.id === row.id, row.id) }]));

 const left = Object.keys(mn).filter((key) => !used.has(key));
 if (left.length) throw new Error(`쓰이지 않는 몽골어 짝이 남았다: ${left.join(', ')}`);
 return { lesson, reveals, specs };
}

/** 5화가 쓰는 모든 소리: 재생 사본 이름 → { source: 원천 파일 이름, text }. 재생 사본 도구와 빌드가 함께 쓴다. */
export function storySounds(script = ep05) {
 const out = new Map();
 for (const f of recordings(script)) out.set(f.file, { source: f.file, text: f.text });
 for (const [file, s] of Object.entries(REUSED_SOUNDS)) out.set(file, { source: s.source, text: script.되묻기[s.role][s.at] });
 for (const v of Object.values(COACH_VOICE)) out.set(v.file, { source: v.source, text: v.text });
 return out;
}
export default ep05;
