// 4화 「아픈 날」의 강의 원천(장 docs/오리진/판/261219-LIFE-seoul-drama-ep4-5-play.md의 「4화가 흐르는 차례」, 「새로 그리는 것」,
// 일꾼 계약 experiences/drama/qa/4화5화재생-20261219/계약.md 1절과 2절).
// 대본(experiences/drama/s1/ep04.mjs)을 고치지 않고 불러와 여섯 장면으로 엮는다. 이 모듈은 빌드(tools/build-drama-world.mjs --ep04)와 시험만 부르고
// 공개판에는 싣지 않는다. 화면은 빌드가 낸 world-lesson-s1e04.json만 받는다. 강의의 꼴은 story/lesson-shape.mjs의 checkStoryLesson이 정본이다.
//
//   대사, 영어 뜻, 능력, 판정 명세   대본에서 온다. 여기서 다시 적지 않는다
//   몽골어                        content-ep04-mn.mjs의 [한국어, 몽골어] 짝. 한국어가 지금 글과 다르거나, 짝이 없거나, 남으면 던진다
//   소리 이름                      story/recordings-ep04.mjs의 목록(파일 이름과 글이 거기서 정해진다)
//   여기서 정하는 것                장면 이름과 곳, 지문을 줄인 화면 자막, 엄마의 우리말 통화 글, 빈칸, 되묻는 사람, 사진 자리, 처음 보는 대사의 상황 글
//
// 대본 그대로 쓰지 않는 자리(장의 「정해진 결정과 어긋나는 곳」 3번과 4번): 대본 리딩, 빈칸 베기 놀이, 엄마 쪽지, 감독의 말은 이 장에 없다.
// 꿈 장면 ②의 물음 벌 2~4도 쓰지 않는다(2화, 3화와 같다). 통역 고르기는 정 실장의 반응만 갈리고 횟수를 세지 않는다.
// 사진에 글자를 그리지 않으므로 약 봉투의 「식후 30분」, 「조금이라도!」, 하린이 적은 「3:15 꼭」은 지문 자막의 글로 보인다.
// 팀 멤버는 4화에서 이름을 부르지 않는 사이라 지문 자막에 이름을 적지 않는다(자막에는 팀마다 갈리는 글을 둘 수 없다). 이름은 말하는 줄의 이름표에만 있다.
// 자막으로 옮긴 지문은 앞머리를 적어 두고, 대본의 지문이 바뀌면 던진다. 조용히 어긋나지 않게 하려는 것이다.
import ep04 from '../../s1/ep04.mjs';
import { 자리사람, 인물표, 팀값 } from '../../s1/인물표.mjs';
import { dramaSpecOf } from '../../../../tools/lib/drama-spec-review-unit.mjs';
import { COACH_VOICE } from '../content.mjs';
import { EP04_MN } from '../content-ep04-mn.mjs';
import { recordings, REUSED_REASKS, SELF_IDS, shownLines } from '../story/recordings-ep04.mjs';

export const EPISODE_ID = 's1e04';
/** 목표 줄(장의 「4화가 흐르는 차례」): 막힌 줄이 없을 때 마지막 장면에서 다시 하는 줄. 아픈 곳을 차근차근 말하는 줄이다. */
export const GOAL_LINE = 's1e04-1';

// 사진 원천(experiences/drama/s1/사진/ep04-<칸>.webp) → 재생 사본. 대본 「칸」의 번호 그대로다(계약 5절).
export const STILLS = Object.freeze(['01', '02', '03', '04', '05', '06', '07', '08', '09', '10', '11', '12', '13', '14', '15', '16']);
export const stillFile = (n) => `ep04-still-${n}.webp`;
export const stillSource = (n) => `ep04-${n}.webp`;
export const BACKDROP = Object.freeze({ file: 'ep04-backdrop.webp', from: '05' });

// 선배와 하린의 되묻기는 글이 2화와 같아 2화 녹음을, 회장의 첫 둘은 3화 녹음을 그대로 쓴다. 재생 사본 이름 → { source: 원천 파일, role, at }.
// 빌드가 원천의 녹음 기록(s1/소리/<머리>.json)에 적힌 「말」과 이 화의 되묻기 글을 견준다.
export const REUSED_SOUNDS = Object.freeze(Object.fromEntries(Object.entries(REUSED_REASKS).flatMap(([role, files]) => files.flatMap((file, at) => (file ? [[file, { source: file, role, at }]] : [])))));

// 팀 멤버의 이름표. 리더는 2화와 3화에서 이미 들은 이름표 그대로이고, 다른 셋은 이 화에서 처음 보는 사람이라 팀 이름과 이름만 둔다.
const SEAT_HEADS = { partner: '상대역', visual: '비주얼', maknae: '막내', leader: '리더' };
const memberLabel = (head, team) => {
 const who = 자리사람(team, SEAT_HEADS[head]), crew = 인물표[team];
 return head === 'leader' ? [`${crew.이름} 리더 ${who.이름}`, `${who.영어}, leader of ${crew.영어}`] : [`${crew.이름} ${who.이름}`, `${who.영어} of ${crew.영어}`];
};

// ── 화면 글의 한국어와 영어(몽골어는 짝 파일) ──
const TEXT = {
 'hero': ['나는 열이 끓는 날에도 3시 오디션에 가야 하는 유학생', 'You\'re an international student with a fever and a 3 o\'clock audition'],
 'logline': ['「내일 3시」의 아침, 열이 끓어요. 병원에서 아픈 곳을 말하고, 2차 오디션에서는 짝과 연습 시간을 다시 잡아 봐요. 내 차례가 오면 대사를 소리 내어 말해 보세요.', 'It\'s the morning of "tomorrow, three o\'clock," and you\'re burning up with a fever. Tell the doctor where it hurts, and at the second audition, set a new practice time with your partner. When it\'s your turn, say your line out loud.'],
 'speaker.mom': ['엄마', 'Mom'],
 'speaker.classmate': ['동기', 'Classmate'],
 'speaker.senior': ['태오 선배', 'Taeo'],
 'speaker.doctor': ['의사', 'Doctor'],
 'speaker.pharmacist': ['약사', 'Pharmacist'],
 'speaker.jung': ['정 실장', 'Director Jung'],
 'speaker.harin': ['하린', 'Harin'],
 'speaker.chair': ['회장', 'Club president'],
 ...Object.fromEntries(Object.keys(SEAT_HEADS).flatMap((head) => 팀값.map((team) => [`speaker.${head}-${team}`, memberLabel(head, team)]))),
 'scene-1.title': ['열', 'Fever'],
 'scene-1.place': ['기숙사 방, 「내일 3시」의 아침', 'Your dorm room, the morning of "tomorrow, three o\'clock"'],
 'scene-2.title': ['병원', 'The clinic'],
 'scene-2.place': ['학교 앞 내과와 옆 약국, 오전', 'A clinic by the school gate and the pharmacy next door, in the morning'],
 'scene-3.title': ['2차 오디션', 'Second audition'],
 'scene-3.place': ['학교 방송국 회의실의 시험 리딩 테이블, 그날 오후 3시', 'The test-reading table in the campus broadcasting station\'s meeting room, 3 p.m. that day'],
 'scene-4.title': ['밤 연습실과 3시 14분', 'The practice room at night, and 3:14'],
 'scene-4.place': ['학교 안 연습실, 그날 밤과 다음 날 오후', 'A practice room on campus, that night and the next afternoon'],
 'scene-5.title': ['만두와 명단', 'Dumplings and the list'],
 'scene-5.place': ['중간고사 전날 도서관과 학교 앞 식당, 그리고 며칠 뒤', 'The library the day before midterms, a restaurant by the school gate, and a few days later'],
 'scene-6.title': ['한 번 더', 'One more time'],
 'scene-6.place': ['이야기가 끝난 뒤', 'After the story'],
 // 장면 1: 열
 'fever': ['「자리가 났어요」 다음 날 아침. 열이 끓는다. 휴대폰이 울린다. 엄마다.', 'The morning after "A spot opened up." You\'re burning up with a fever. Your phone rings. It\'s Mom.'],
 // 엄마의 우리말 통화. 대본은 「반 아이들, 옆집에 새로 온 강아지, 고향의 비」 이야기를 화면 언어 글로 보이라고만 적었다. 소리가 없다.
 'call-1': ['오늘 우리 반 아이들이 네 안부를 묻더라.', 'The kids in my class asked about you today.'],
 'call-2': ['옆집에 강아지가 새로 왔어. 밤새 짖는 거 있지.', 'The neighbors got a new puppy. It barks all night, can you believe it?'],
 'call-3': ['여기는 사흘째 비가 와.', 'It\'s been raining here for three days.'],
 'self.ate': ['이불 속에서 목소리를 가다듬고, 아무렇지 않은 척', 'From under the blanket, clearing your throat, as if nothing\'s wrong'],
 'door': ['방문 앞에 죽 한 그릇과 포스트잇 한 장이 놓여 있다.', 'Outside your door, there\'s a bowl of rice porridge and a sticky note.'],
 'reply.question': ['답장에 뭐라고 쓸까요?', 'What do you write back?'],
 'room.friends': ['국제학부 새내기 방', 'International Studies freshmen'],
 // 장면 2: 병원
 'pharmacy': ['약국 창구. 약사가 내미는 약 봉투에 「식후 30분」이라고 적혀 있다.', 'At the pharmacy counter, the pharmacist hands you a bag of medicine. It says 「식후 30분」: thirty minutes after a meal.'],
 'pen': ['약사가 봉투에 볼펜으로 「조금이라도!」라고 적어 준다.', 'The pharmacist writes 「조금이라도!」 (Even just a little!) on the bag.'],
 // 장면 3: 2차 오디션
 'reading-room': ['오후 3시, 시험 리딩 테이블. 마스크를 쓴 채 들어서자, 정 실장이 처음으로 고개를 든다.', '3 p.m., at the test-reading table. When you walk in wearing a mask, Director Jung looks up for the first time.'],
 'far-end': ['테이블 맞은편 끝에 모자를 눌러쓴 사람이 앉아 있다. 처음 만나는 사이다.', 'At the far end of the table sits someone with a cap pulled low. You\'ve never met.'],
 'harin-in': ['그제야 하린이 숨을 몰아쉬며 들어와 옆에 앉는다. 대본 뒤표지에 둘의 시간표를 그린다.', 'Only then does Harin rush in, out of breath, and sit down next to you. On the back of the script, Harin sketches out both your timetables.'],
 'self.wait': ['손가락으로 숫자를 그려 보이며, 딱 잘라', 'Drawing the numbers with your finger, firmly'],
 'margin-315': ['하린이 내 대본 여백에 「3:15 꼭」이라고 크게 적는다.', 'In the margin of your script, Harin writes "3:15, for sure" in big letters.'],
 // 장면 4: 밤 연습실과 3시 14분
 'night': ['밤, 학교 안 연습실 구석. 내일 맞춰 볼 짝 대본을 혼자 중얼거린다. 「익숙해지겠죠」에서 자꾸 혀가 꼬인다.', 'Night, in a corner of a practice room on campus. You mutter through tomorrow\'s partner script on your own, but you keep tripping over 「익숙해지겠죠」.'],
 'glass': ['유리벽 너머 큰 방에서 팀 넷이 음악을 틀어 놓고 안무를 맞춘다. 리딩 날 상대 줄을 읽어 줄 사람도 그 안에 있다.', 'Behind the glass wall, in the big room, a team of four is running their choreography to music. The one who\'ll read opposite you on reading day is with them.'],
 'door-peek': ['음악이 꺼지고 넷이 나간다. 그중 한 사람이 문간에서 고개만 들이민다.', 'The music stops and the four of them head out. One of them pokes their head in at the door.'],
 'gone': ['대답할 틈도 없이 손을 흔들고 사라진다.', 'Before you can answer, they wave and are gone.'],
 'harin-sits': ['연습을 마치고 나가던 하린이 멈춘다. 말없이 옆에 앉아, 막힌 낱말만 한 번 천천히 소리 내 준다.', 'On the way out from practice, Harin stops. Without a word, Harin sits down next to you and slowly says the word you\'re stuck on, just once.'],
 'scribble': ['하린이 내 대본을 끌어당겨 여백에 연필로 한참 무언가를 적는다. 그리고 다시 일어선다.', 'Harin pulls your script over and writes something in the margin in pencil for a long while. Then Harin gets up again.'],
 'script-open': ['하린이 나간 뒤 대본을 펴 본다.', 'After Harin leaves, you open the script.'],
 'next-day': ['다음 날 오후 3시 14분. 하린이 문을 박차고 들어와 시계를 가리킨다.', 'The next day, 3:14 p.m. Harin bursts through the door and points at the clock.'],
 'in-role': ['하린이 숨을 고르고, 대본 속 친구 역으로 묻는다.', 'Harin catches a breath and starts the scene, playing the friend from the script.'],
 // 장면 5: 만두와 명단
 'library': ['며칠 뒤, 몸이 다 나았다. 중간고사 전날 도서관.', 'A few days later, you\'re all better. The library, the day before midterms.'],
 'self.okay': ['환하게', 'Brightly'],
 'no-dumplings': ['회장이 메뉴판을 덮는다. 만두 없이 먹는 내내, 눈이 옆 식탁의 만두 접시를 따라간다.', 'The club president closes the menu. All through the meal, with no dumplings, your eyes keep drifting to the plate of dumplings at the next table.'],
 'next-time': ['다음에 만난 날, 같은 식당. 회장이 메뉴판을 펴기도 전에 묻는다.', 'The next time you meet, at the same restaurant. Before even opening the menu, the club president asks.'],
 'two-plates': ['회장이 만두 두 접시를 시킨다. 웃지 않는데 웃는 것 같다.', 'The club president orders two plates of dumplings. Not smiling, but it somehow looks like a smile.'],
 'list-walk': ['며칠 뒤, 명단을 보러 가는 길. 엄마와 짧게 통화한다. 다 나았다고 말하는데, 목소리 끝이 아직 갈라진다.', 'A few days later, on the way to see the list. You have a quick call with Mom. You tell her you\'re all better, but your voice still cracks at the end.'],
 'list': ['시험 리딩이 끝난 회의실 문 앞. 정 실장이 명단을 붙인다.', 'Outside the meeting room, after the test reading. Director Jung puts up the list.'],
 'chin': ['하린은 눈을 피하지 않는다. 내 손의 대본을 턱으로 한 번 가리킨다.', 'Harin doesn\'t look away, and points at the script in your hand with a tilt of the chin.'],
 // 장면 6: 처음 보는 대사의 상황. 한국어 상황 글은 답 낱말을 돌려 말하고, 영어는 핵심 낱말을 그대로 적는다(2화, 3화와 같은 약속).
 's1e04-t1.prompt': ['보건실에 왔어요. 선생님이 어디가 불편하냐고 물으세요. 오늘 눈을 뜬 뒤로 줄곧 지끈거리고, 조금 빙빙 도는 느낌이라고 공손하게 말해 보세요.', 'You\'re at the school nurse\'s office, and the nurse asks what\'s wrong. Politely say your head has been hurting since this morning and you feel a little dizzy.'],
 's1e04-t2.prompt': ['말을 놓은 친구가 전화로 듣더니 말소리가 왜 그렇게 쉬었냐고 물어요. 침을 삼킬 때 조금 따끔거린다고 하고, 콧물과 기침이 나는 흔한 병에 걸린 탓이라고 편하게 말해 보세요.', 'A friend you talk casually with asks on the phone why you sound like that. Casually say your throat hurts a bit because you caught a cold.'],
 's1e04-t3.prompt': ['조별 과제 조원들과 다음 모임 날을 정하고 있어요. 이번 주 마지막 평일, 점심 뒤가 나는 좋다고 하고, 그날 쓸 것은 내가 들고 가겠다고 공손하게 말해 보세요.', 'You\'re setting the next meeting time with your group project members. Politely say Friday afternoon works for you, and that you\'ll bring the materials then.'],
 's1e04-t4.prompt': ['몸이 안 좋아 조별 모임에 함께하지 못했어요. 그다음 날, 조장에게 그 몫만큼 이번 모임 끝의 남은 일은 혼자 다 하겠다고 공손하게 말해 보세요.', 'You missed a group meeting because you were sick. The next day, politely tell the group leader that, to make up for missing yesterday, you\'ll do all of today\'s wrap-up.'],
 's1e04-t5.prompt': ['약국에서 약을 받았어요. 이 약을 끼니 다음에 삼켜야 하는지 공손하게 물어보세요.', 'You\'ve just picked up some medicine at the pharmacy. Politely ask whether you have to take it after eating.'],
 // 카드
 'card.decline': ['사양으로 들릴 때', 'When it sounds like no'],
 'card.want': ['원할 때', 'When you want it'],
 'card.sick': ['아플 때', 'When you\'re sick'],
};
// 대본에 한국어만 있는 글의 영어(한국어는 대본에서 온다).
const SCRIPT_EN = {
 'title': 'Sick day',
 'recap': 'On your first café shift, you said 「커피 나왔습니다」 and saved the honorifics for people. That night, Director Jung called about the second audition: "A spot opened up. Tomorrow, three o\'clock."',
 'interpreter.question': 'What do you do?',
 'interpreter.own': 'Speak for yourself',
 'interpreter.call': 'Call the interpreter',
 'card.title': 'The two faces of 「괜찮아요」',
 'card.line-1': 'If someone asks 「만두도 시킬까?」 and you answer 「괜찮아요」, it sounds like "No, thanks."',
 'card.line-2': 'If you want it, say so clearly: 「네, 좋아요!」 「먹을 거예요!」',
 'card.line-3': 'When you\'re sick, say since when, where, and when it hurts, in that order: 「어젯밤부터 열이 나고, 삼킬 때 목이 아파요.」',
 'next.title': 'Episode 5: Spring festival',
 'next.line': 'Karaoke the night before the final round, and a question from Director Jung: "How do you want to change it?"',
};

// 지문만 있는 줄 → 그 자리에 차례로 보일 자막. 앞머리가 대본과 다르면 던진다.
const STAGE_ROWS = [
 ['「자리가 났어요」 다음 날 아침. 열이 끓는다.', ['fever']],
 ['밤. 마스크를 턱에 건 학생이 구석에 앉아 내일 맞춰 볼 짝 대본을 혼자 중얼거린다.', ['night', 'glass']],
 ['음악이 꺼지고 넷이 나간다. 막내가 문간에서 고개만 들이민다', ['door-peek']],
 ['며칠 뒤 몸이 나았다. 중간고사 전날 도서관.', ['library']],
 ['명단을 보러 가는 길. 엄마와 우리말로 짧게 통화한다.', ['list-walk']],
 ['끝 한 줄 뒤. 하린은 내 눈을 피하지 않는다. 내 손의 대본을 턱으로 한 번 가리킨다', ['chin']],
];
// 말하는 줄의 지문을 자막으로 먼저(before)나 바로 뒤(after)에 보인다.
const CUES = {
 'ep04-pharmacist-01': { before: 'pharmacy', head: '약국 창구. 약 봉투를 내밀며. 봉투에 「식후 30분」' },
 'ep04-pharmacist-02': { after: 'pen', head: '봉투에 볼펜으로 「조금이라도!」라고 적어 준다' },
 'ep04-jung-01': { before: 'reading-room', head: '오후 3시, 시험 리딩 테이블. 마스크를 쓴 학생이 들어서자 처음으로 고개를 든다' },
 'ep04-jung-05': { after: 'far-end', head: '펜으로 테이블 맞은편 끝을 가리킨다. 모자를 눌러쓴 {상대역}. 학생과는 처음 만나는 사이다' },
 'ep04-jung-06': { after: 'harin-in', head: '갈라진 내 목소리를 듣고 대본을 덮는다. 그제야 하린이 숨을 몰아쉬며 들어와 내 옆에 앉고, 대본 뒤표지에 둘의 시간표를 그린다' },
 'ep04-harin-03': { after: 'margin-315', head: '내 대본 여백에 「3:15 꼭」이라고 크게 적는다' },
 'ep04-maknae-02': { after: 'gone', head: '대답할 틈도 없이 손을 흔들고 사라진다.' },
 'ep04-harin-04': { before: 'harin-sits', head: '연습을 마치고 나가던 하린이 멈춘다. 말없이 옆에 앉아, 막힌 낱말만 한 번 천천히 소리 내 준다' },
 'ep04-harin-06': { before: 'next-day', head: '3시 14분. 문을 박차고 들어와 시계를 가리킨다.' },
 'ep04-harin-07': { before: 'in-role', head: '숨을 고르고, 대본의 친구 역으로' },
 'ep04-chair-03': { after: 'no-dumplings', head: '메뉴판을 덮는다. 만두 없이 먹는다. 먹는 내내 학생의 눈이 옆 식탁의 만두 접시를 따라간다' },
 'ep04-chair-04': { before: 'next-time', head: '다음에 만난 날, 같은 식당. 메뉴판을 펴기도 전에' },
 'ep04-chair-05': { after: 'two-plates', head: '만두 두 접시를 시킨다. 웃지 않는데 웃는 것 같다' },
 'ep04-jung-07': { before: 'list', head: '시험 리딩이 끝난 회의실 문 앞에 명단을 붙이며.' },
};
const SILENT = /^[….\s]*$/;                     // 하린이 말없이 적는 줄(말이 「…」)은 소리가 없다. 지문 자막으로 보인다
const SILENT_ROWS = [['내 대본을 끌어당겨 여백에 연필로 한참 무언가를 적는다', 'scribble']];
// 판정하지 않는 내 말 셋의 말투(대본 지문을 줄인 것). 「아, 괜찮아요!」는 좋다는 뜻이라는 것을 풀어 주지 않는다(대본 지문, 풀이는 끝 카드가 맡는다).
const SELF_HOW = { 's1e04-ate': 'self.ate', 's1e04-wait': 'self.wait', 's1e04-okay': 'self.okay' };
// 줄이 시작될 때 바뀌는 사진(대본 「칸」의 번호). 없는 줄은 앞 사진 그대로다. 장면의 첫 사진은 SCENES에 있다.
const STILL_AT = {
 'call': '02', 'door': '03', 'chat-1': '04',
 'ep04-senior-01': '06', 'ep04-senior-02': '07', 'pharmacy': '08',
 'ep04-jung-04': '10',
 'next-day': '12',
 'ep04-chair-02': '14', 'next-time': '15', 'list-walk': '16',
};
const SCENES = [{ n: 1, still: '01' }, { n: 2, still: '05' }, { n: 3, still: '09' }, { n: 4, still: '11' }, { n: 5, still: '13' }, { n: 6, still: '05' }];

// 대사 카드의 빈칸(한 줄에 둘까지). 판정 명세의 핵심 말 가운데 그 줄에서 배우는 말만 고른다. 빈칸마다 명세의 핵심 말이나 허용 표현과 겹쳐야 한다.
export const BLANKS = Object.freeze({
 's1e04-1': ['열이 나고', '목이 아파요'], 's1e04-2': ['안 하는데', '삼킬 때'], 's1e04-3': ['어떻게 아셨어요'], 's1e04-4': ['못 먹으면', '어떻게 해요'],
 's1e04-a1': ['병원에 가야 하고', '내일 하자'], 's1e04-a2': ['늦으면', '시작할게'], 's1e04-5': ['고마워', '내일 봐'], 's1e04-a3': ['낯설지만', '익숙해지겠죠'],
 's1e04-6': ['먹을 거예요', '먹고 싶었어요'],
});
// 못 들었을 때 되묻는 사람(장의 「4화가 흐르는 차례」와 대본의 되묻기).
const REASK_BY = { 's1e04-1': 'doctor', 's1e04-2': 'doctor', 's1e04-3': 'senior', 's1e04-4': 'pharmacist', 's1e04-a1': 'harin', 's1e04-a2': 'harin', 's1e04-5': 'harin', 's1e04-a3': 'harin', 's1e04-6': 'chair' };
const REASK_ROLES = { doctor: '의사', senior: '선배', pharmacist: '약사', harin: '하린', chair: '회장' };
const SPEAKER_LABELS = {
 mom: 'Mom', classmate: 'Classmate', senior: 'Taeo', doctor: 'Doctor', pharmacist: 'Pharmacist', jung: 'Director Jung', harin: 'Harin', chair: 'President',
 ...Object.fromEntries(Object.keys(SEAT_HEADS).flatMap((head) => 팀값.map((team) => [`${head}-${team}`, 자리사람(team, SEAT_HEADS[head]).영어]))),
};
// 1화가 장면의 대사 카드 줄에 주는 난도(atlas-next-play.mjs의 open)와 같다. 대본에 난도가 적힌 줄(꿈 장면, 처음 보는 대사)은 그 값을 쓴다.
const CARD_DIFFICULTY = 1;

const media = (file) => `media/${file}`;
const relatesToKey = (blank, keys) => keys.some((k) => k.word.includes(blank) || blank.includes(k.word) || (k.alts || []).some((a) => blank.includes(a)));

/** 대본과 몽골어 짝으로 강의 원천을 짓는다. 소리와 사진은 모두 있는 것으로 치고 주소를 적으며, 빌드가 아직 없는 것을 null로 바꾼다.
 *  돌려주는 것: { lesson, reveals, specs(줄 이름 → { kind, text, spec }) }. 명세는 강의에 싣지 않고 은행과 견주는 데만 쓴다. */
export function storySource({ script = ep04, mn = EP04_MN, text = TEXT } = {}) {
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
 const specs = new Map();
 const still = (id) => (STILL_AT[id] ? { still: media(stillFile(STILL_AT[id])) } : {});
 const stage = (id, caption = T(id)) => ({ type: 'stage', id, ...still(id), caption });
 const says = (row, head) => { if (!String(row.지문 ?? '').startsWith(head)) throw new Error(`자막으로 옮긴 지문이 대본과 다르다: 「${head}」로 시작해야 하는데 「${row.지문 ?? ''}」이다`); };
 const said = (key, row) => ({ text: row.말, meaning: row.뜻, meaningMn: mnOf(key, row.말) });

 // ── 상대의 말 ──
 function actor(row, scene) {
  const mine = files.filter((f) => f.kind === 'line' && f.role === row.누가 && f.scene === scene && f.text === row.말);
  const pick = (team) => {
   const hits = mine.filter((f) => f.team === team);
   if (hits.length !== 1) throw new Error(`녹음 목록에서 줄 하나를 고르지 못했다(${hits.length}개): 장면 ${scene} ${row.누가} ${row.말}`);
   return hits[0];
  };
  if (mine.some((f) => f.team !== null)) {                             // 팀마다 그 자리 사람의 목소리(같은 글)
   const first = pick(팀값[0]), id = first.file.replace(`-${팀값[0]}-`, '-').replace(/\.mp3$/, ''), meaningMn = mnOf(id, row.말);
   const far = 팀값.map((team) => pick(team).far);
   if (new Set(far).size !== 1) throw new Error(`팀마다 유리벽 너머인지가 다르다: ${id}`);
   return { type: 'actor', id, ...still(id), byTeam: Object.fromEntries(팀값.map((team) => { const f = pick(team); return [team, { speaker: f.head, text: f.text, meaning: row.뜻, meaningMn, audio: media(f.file) }]; })), ...(far[0] ? { far: true } : {}) };
  }
  const f = pick(null), id = f.file.replace(/\.mp3$/, '');
  return { type: 'actor', id, speaker: f.head, text: row.말, meaning: row.뜻, meaningMn: mnOf(id, row.말), audio: media(f.file), ...still(id), ...(f.phone ? { phone: true } : {}) };
 }

 // ── 나의 말 ──
 const model = (id) => {
  const hits = files.filter((f) => f.kind === 'model' && f.id === id);
  if (hits.length !== 1) throw new Error(`모범 읽기 녹음 자리가 없다: ${id}`);
  return media(hits[0].file);
 };
 function student(row) {
  const blanks = BLANKS[row.id];
  if (!blanks) throw new Error(`빈칸을 정하지 않은 학생 줄이다: ${row.id}`);
  for (const b of blanks) if (!relatesToKey(b, row.명세.keys)) throw new Error(`빈칸이 판정 명세의 핵심 말과 겹치지 않는다: ${row.id} ${b}`);
  if (!REASK_BY[row.id]) throw new Error(`되묻는 사람을 정하지 않은 학생 줄이다: ${row.id}`);
  specs.set(row.id, { kind: 'scene', text: row.말, spec: dramaSpecOf({ row, kind: 'scene' }) });
  return {
   type: 'student', id: row.id, text: row.말, meaning: row.뜻, meaningMn: mnOf(row.id, row.말), skill: row.능력, difficulty: row.난도 ?? CARD_DIFFICULTY, to: row.명세.to,
   modelAudio: model(row.id), blanks: [...blanks], reaskBy: REASK_BY[row.id], ...still(row.id), ...(row.id === GOAL_LINE ? { goal: true } : {}),
   ...(row.테이크 === true ? { take: true } : {}),                     // 해 보는 30초(대본 촬영일 6)
  };
 }
 // 판정하지 않는 내 말. 은행에 없고, 모범 읽기 목소리로만 들려준다.
 function self(row) {
  const id = SELF_IDS[row.말];
  if (!id || row.판정 !== false) throw new Error(`판정하지 않는 내 말이 아니다: ${row.말}`);
  return { type: 'self', id, ...said(id, row), audio: model(id), how: T(SELF_HOW[id]), ...still(id) };
 }

 // ── 화면 글 ──
 // 엄마의 우리말 통화: 소리 없이 화면 언어 글로만(대본 지문 「통화 화면은 이름 · 시간과 엄마의 손 · 찻잔까지만」).
 function call(row) {
  if (row.누가 !== '엄마' || row.말 !== undefined) throw new Error(`우리말 통화는 엄마의 말 없는 줄이어야 한다: ${JSON.stringify(row).slice(0, 80)}`);
  says(row, '통화 화면은 이름');
  return { type: 'screen', id: 'call', view: 'call', ...still('call'), caller: T('speaker.mom'), lines: ['call-1', 'call-2', 'call-3'].map((key) => T(key)) };
 }
 const ROOMS = { '국제학부 새내기 방': ['room.friends', 'friends'] };
 const FROM = { 동기: 'classmate', 선배: 'senior', 하린: 'harin' };
 let chats = 0;
 function chat(row) {
  const room = ROOMS[row.방];
  if (!room) throw new Error(`모르는 단톡방이다: ${row.방}`);
  if (FROM[row.쓴사람] !== 'classmate') throw new Error(`단톡방에 모르는 사람이 있다: ${row.쓴사람}`);
  chats += 1;
  const id = `chat-${chats}`;
  return { type: 'screen', id, view: 'chat', ...still(id), room: T(room[0], row.방), kind: room[1], messages: [{ from: FROM[row.쓴사람], ...said(id, row) }] };
 }
 // 선배의 1:1 문자. 방 이름 자리에 보낸 사람 이름을 둔다(계약 2절 2번).
 function dm(row) {
  if (FROM[row.쓴사람] !== 'senior') throw new Error(`문자를 보낸 모르는 사람이 있다: ${row.쓴사람}`);
  return { type: 'screen', id: 'dm-senior', view: 'chat', room: T('speaker.senior'), kind: 'dm', messages: [{ from: 'senior', ...said('dm-senior', row) }] };
 }
 // 옆방 포스트잇과 답하기(대본 답하기.고르기). 문 앞의 쪽지 판(fridge 꼴, 문 글 없이)에 옆방 쪽지가 붙고, 고른 답이 내 쪽지로 붙은 뒤 단톡방으로 모인다. 저장하지 않는다.
 const REPLIES = ['thanks', 'yogurt'];
 function postit(row) {
  if (row.쓴사람 !== '옆방') throw new Error(`방문에 쪽지를 붙인 모르는 사람이 있다: ${row.쓴사람}`);
  const options = row.답하기?.고르기;
  if (!Array.isArray(options) || options.length !== REPLIES.length) throw new Error('옆방 쪽지의 답하기 고르기가 둘이 아니다');
  return [
   stage('door'),
   { type: 'screen', id: 'note-board', view: 'fridge', notes: [{ id: 'note-neighbor', from: 'neighbor', ...said('note-neighbor', row) }] },
   { type: 'choice', id: 'reply', question: T('reply.question'), options: REPLIES.map((key, i) => {
    const label = T(`reply.${key}`, options[i].말, options[i].뜻);
    return { id: key, label, items: [{ type: 'screen', id: `reply-${key}`, view: 'fridge', notes: [{ id: `note-${key}`, from: 'me', text: label.ko, meaning: label.en, meaningMn: label.mn }] }] };
   }) },
  ];
 }
 // 통역 고르기(대본 고르기). 정 실장의 반응만 갈리고 두 갈래 모두 같은 리딩 테이블로 모인다. 통역 횟수는 세지도 저장하지도 않는다(장 4번).
 const ASKS = ['own', 'call'];
 function interpreter(scene) {
  const { 물음, 갈래 } = script.고르기;
  if (갈래.length !== ASKS.length) throw new Error('고르기의 갈래가 둘이 아니다');
  return { type: 'choice', id: 'interpreter', question: T('interpreter.question', 물음), options: ASKS.map((key, i) => ({ id: key, label: T(`interpreter.${key}`, 갈래[i].고름), items: [actor(갈래[i].반응, scene)] })) };
 }
 // 하린이 대본 여백에 적은 글(대본 글:'대본 여백'). 대본 한 쪽에 내일 맞춰 볼 줄(해 보는 30초의 줄)과 그 옆의 연필 글이 보인다.
 function margin(row) {
  if (FROM[row.쓴사람] !== 'harin') throw new Error(`대본 여백에 글을 적은 모르는 사람이 있다: ${row.쓴사람}`);
  const take = script.촬영일.flatMap((d) => d.꿈?.판?.공통?.줄 ?? []).find((r) => r.테이크 === true);
  if (!take) throw new Error('대본 한 쪽에 보일 해 보는 30초의 줄을 찾지 못했다');
  says(row, '하린이 나간 뒤 대본을 펴 본다');
  return [stage('script-open'), { type: 'screen', id: 'script-page', view: 'script', lines: [{ ...said('script-line', take), role: 'line' }], margin: [{ ...said('script-margin', row), by: 'harin' }] }];
 }

 /** 장면 하나의 줄을 차례로 강의 줄로 바꾼다. */
 function walk(entries, scene) {
  const out = [];
  for (const { line: row, choice } of entries) {
   if (choice) { if (choice.at === 0) out.push(interpreter(scene)); continue; }
   if (row.우리말 === true) { out.push(call(row)); continue; }
   if (row.누가 === '학생' || row.누가 === '나' || (row.누가 && !SILENT.test(row.말))) {
    const item = row.누가 === '학생' ? student(row) : row.누가 === '나' ? self(row) : actor(row, scene);
    const cue = CUES[item.id];
    if (cue) says(row, cue.head);
    if (cue?.before) out.push(stage(cue.before));
    out.push(item);
    if (cue?.after) out.push(stage(cue.after));
   } else if (row.누가) {                                             // 하린이 말없이 대본 여백에 적는다
    const found = SILENT_ROWS.filter(([head]) => String(row.지문 ?? '').startsWith(head));
    if (found.length !== 1) throw new Error(`화면에서 어떻게 보일지 정하지 않은 말 없는 줄이다: ${row.누가} ${row.지문}`);
    out.push(stage(found[0][1]));
   } else if (row.글 === '포스트잇') out.push(...postit(row));
   else if (row.글 === '단톡방') out.push(chat(row));
   else if (row.글 === '문자') out.push(dm(row));
   else if (row.글 === '내레이션') {                                   // 속말: 소리 없이 내 줄 자리에
    if (row.쓴사람 !== '학생') throw new Error(`속말을 하는 모르는 사람이 있다: ${row.쓴사람}`);
    out.push({ type: 'stage', id: 'inner-medicine', inner: said('inner-medicine', row) });
   } else if (row.글 === '대본 여백') out.push(...margin(row));
   else if (row.지문 && !row.글) {
    const found = STAGE_ROWS.filter(([head]) => String(row.지문).startsWith(head));
    if (found.length !== 1) throw new Error(`화면에서 어떻게 보일지 정하지 않은 지문이다: ${row.지문}`);
    for (const id of found[0][1]) out.push(stage(id));
   } else throw new Error(`모르는 대본 줄이다: ${JSON.stringify(row).slice(0, 120)}`);
  }
  return out;
 }

 const shown = shownLines(script);
 const scenes = SCENES.map(({ n, still: number }) => {
  const head = { n, id: `${EPISODE_ID}.${n}`, title: T(`scene-${n}.title`), place: T(`scene-${n}.place`), still: media(stillFile(number)) };
  if (n === 6) return { ...head, kind: 'review', goal: GOAL_LINE, candidates: script.처음보는대사.map((row) => {
   specs.set(row.id, { kind: 'unseen', text: row.말, spec: dramaSpecOf({ row, kind: 'unseen' }) });
   return { id: row.id, prompt: T(`${row.id}.prompt`), skill: row.능력, difficulty: row.난도, to: row.명세.to };
  }) };
  return { ...head, kind: 'story', items: walk(shown.filter((x) => x.scene === n), n) };
 });

 const afterDot = (title) => String(title).split(' · ').at(-1);
 const heads = ['mom', 'classmate', 'senior', 'doctor', 'pharmacist', 'jung', 'harin', 'chair', ...Object.keys(SEAT_HEADS).flatMap((head) => 팀값.map((team) => `${head}-${team}`))];
 const lesson = {
  id: EPISODE_ID, tag: 'EP.04', kicker: 'Episode 04',
  title: T('title', afterDot(script.제목)), hero: T('hero'), logline: T('logline'), recap: T('recap', script.지난회),
  goalLine: GOAL_LINE,
  speakers: Object.fromEntries(heads.map((h) => [h, { name: T(`speaker.${h}`), label: SPEAKER_LABELS[h] }])),
  // 되묻기: 앞 화 녹음이 있는 자리는 그것을, 없는 자리는 이 화에서 구운 녹음을 차례로 쓴다(회장은 셋째만 새로).
  reasks: Object.fromEntries(Object.entries(REASK_ROLES).map(([h, role]) => {
   const own = files.filter((f) => f.kind === 'reask' && f.role === role).map((f) => f.file), reused = REUSED_REASKS[role] ?? [null, null, null];
   const sounds = reused.map((file) => file ?? own.shift());
   if (own.length || sounds.some((file) => !file)) throw new Error(`되묻기 녹음의 자리가 맞지 않는다: ${role}`);
   return [h, script.되묻기[role].map((line, i) => ({ text: line, audio: media(sounds[i]) }))];
  })),
  coach: Object.fromEntries(Object.entries(COACH_VOICE).map(([k, v]) => [k, { text: v.text, audio: media(v.file) }])),
  scenes,
  // 카드의 세 줄은 한국어로 쓴 설명이라 뜻을 함께 싣는다(3화와 같다).
  card: { title: T('card.title', script.카드.제목), lines: script.카드.줄.map((line, i) => {
   const t = T(`card.line-${i + 1}`, line);
   return { text: t.ko, meaning: t.en, meaningMn: t.mn, to: T(`card.${['decline', 'want', 'sick'][i]}`) };
  }) },
  next: { title: T('next.title', script.예고.제목.replace(' · ', ', ')), line: T('next.line', script.예고.한줄), image: null },
  assets: { poster: media(stillFile('01')), backdrop: media(BACKDROP.file) },
 };
 const reveals = Object.fromEntries(script.처음보는대사.map((row) => [row.id, { text: row.말, modelAudio: model(row.id) }]));

 const left = Object.keys(mn).filter((key) => !used.has(key));
 if (left.length) throw new Error(`쓰이지 않는 몽골어 짝이 남았다: ${left.join(', ')}`);
 return { lesson, reveals, specs };
}

/** 4화가 쓰는 모든 소리: 재생 사본 이름 → { source: 원천 파일 이름, text }. 재생 사본 도구와 빌드가 함께 쓴다. */
export function storySounds(script = ep04) {
 const out = new Map();
 for (const f of recordings(script)) out.set(f.file, { source: f.file, text: f.text });
 for (const [file, s] of Object.entries(REUSED_SOUNDS)) out.set(file, { source: s.source, text: script.되묻기[s.role][s.at] });
 for (const v of Object.values(COACH_VOICE)) out.set(v.file, { source: v.source, text: v.text });
 return out;
}
export default ep04;
