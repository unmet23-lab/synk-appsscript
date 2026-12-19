// 3화 「첫 당번」의 강의 원천(장 docs/오리진/판/261217-LIFE-seoul-drama-ep3-play.md의 「3화가 흐르는 차례」, 「새로 그리는 것」).
// 대본(experiences/drama/s1/ep03.mjs)을 고치지 않고 불러와 다섯 장면으로 엮는다. 이 모듈은 빌드(tools/build-drama-world.mjs --ep03)와 시험만 부르고
// 공개판에는 싣지 않는다. 화면은 빌드가 낸 world-lesson-s1e03.json만 받는다. 강의의 꼴은 story/lesson-shape.mjs의 checkStoryLesson이 정본이다.
//
//   대사, 영어 뜻, 능력, 판정 명세   대본에서 온다. 여기서 다시 적지 않는다
//   몽골어                        content-ep03-mn.mjs의 [한국어, 몽골어] 짝. 한국어가 지금 글과 다르거나, 짝이 없거나, 남으면 던진다
//   소리 이름                      story/recordings-ep03.mjs의 목록(파일 이름과 글이 거기서 정해진다)
//   여기서 정하는 것                장면 이름과 곳, 지문을 줄인 화면 자막, 빈칸, 되묻는 사람, 사진 자리, 처음 보는 대사의 상황 글
//
// 대본 그대로 쓰지 않는 자리(장의 「정해진 결정과 어긋나는 곳」 3번): 놀이 둘(주문 폭주, 게시판 해독), 고양이 크레딧(숨은것), 엄마 쪽지, 대본 리딩, 감독의 말은
// 이 장에 없다. 칠판 글과 냉장고 문 글(배경글)은 사진에 글자를 그리지 않으므로 지문 자막과 냉장고 판의 글로 보인다.
// 자막으로 옮긴 지문은 앞머리를 적어 두고, 대본의 지문이 바뀌면 던진다. 조용히 어긋나지 않게 하려는 것이다.
import ep03 from '../../s1/ep03.mjs';
import { 자리사람, 팀값 } from '../../s1/인물표.mjs';
import { dramaSpecOf } from '../../../../tools/lib/drama-spec-review-unit.mjs';
import { COACH_VOICE } from '../content.mjs';
import { EP03_MN } from '../content-ep03-mn.mjs';
import { recordings, REUSED_REASKS, shownLines } from '../story/recordings-ep03.mjs';

export const EPISODE_ID = 's1e03';
/** 목표 줄(장의 「3화가 흐르는 차례」): 막힌 줄이 없을 때 마지막 장면에서 다시 하는 줄. 사람만 높여 말하는 줄이다. */
export const GOAL_LINE = 's1e03-6';

// 사진 원천(experiences/drama/s1/사진/ep03-<칸>.webp) → 재생 사본. 대본 「칸」의 번호 그대로이고, 11번은 단톡방에 올라온 하린의 연습실 사진이다.
export const STILLS = Object.freeze(['01', '02', '03', '04', '05', '06', '07', '08', '09', '10', '11', '12', '13', '14', '15', '16']);
export const stillFile = (n) => `ep03-still-${n}.webp`;
export const stillSource = (n) => `ep03-${n}.webp`;
export const BACKDROP = Object.freeze({ file: 'ep03-backdrop.webp', from: '01' });
const CHAT_PHOTO = '11';

// 서하, 하린, 정 실장의 되묻기는 글이 2화와 같아 2화 녹음을 그대로 쓴다. 재생 사본 이름 → { source: 원천 파일, role, at }.
// 빌드가 원천의 녹음 기록(s1/소리/ep02-<머리>.json)에 적힌 「말」과 이 화의 되묻기 글을 견준다.
export const REUSED_SOUNDS = Object.freeze(Object.fromEntries(Object.entries(REUSED_REASKS).flatMap(([role, files]) => files.map((file, at) => [file, { source: file, role, at }]))));

// ── 화면 글의 한국어와 영어(몽골어는 짝 파일) ──
const TEXT = {
 'hero': ['나는 동아리 카페에서 첫 당번을 서는 유학생', 'You\'re an international student on your very first shift at the club café'],
 'logline': ['창업 동아리 카페의 첫 당번 날이에요. 손님의 주문은 암호 같고, 줄 가운데에는 낯익은 얼굴도 서 있어요. 내 차례가 오면 대사를 소리 내어 말해 보세요.', 'It\'s your first shift at the startup club\'s café. The orders sound like a secret code, and there\'s a familiar face in the middle of the line. When it\'s your turn, say your line out loud.'],
 'speaker.seoha': ['서하', 'Seoha'],
 'speaker.customer': ['손님', 'Customer'],
 'speaker.chair': ['회장', 'Club president'],
 'speaker.jung': ['정 실장', 'Director Jung'],
 'speaker.harin': ['하린', 'Harin'],
 'speaker.leader-rivet': ['리벳 리더 카린', 'Karin, leader of RIVET'],
 'speaker.leader-noctin': ['녹틴 리더 태혁', 'Taehyuk, leader of NOCTIN'],
 'scene-1.title': ['첫 당번', 'First shift'],
 'scene-1.place': ['점심시간, 학생회관 1층 창업 동아리 카페', 'Lunchtime, the startup club\'s café on the first floor of the student union'],
 'scene-2.title': ['사장님 나오셨습니다', 'The boss has arrived'],
 'scene-2.place': ['같은 카페, 점심 끝 무렵', 'The same café, as the lunch rush dies down'],
 'scene-3.title': ['냉장고 포스트잇', 'Notes on the fridge'],
 'scene-3.place': ['기숙사 3층 공용 냉장고, 그날 밤과 다음 날 아침', 'The shared fridge on the third floor of the dorm, that night and the next morning'],
 'scene-4.title': ['빈 연습실', 'An empty practice room'],
 'scene-4.place': ['밤, 학교 안 연습실', 'Night, a practice room on campus'],
 'scene-5.title': ['한 번 더', 'One more time'],
 'scene-5.place': ['이야기가 끝난 뒤', 'After the story'],
 'menu': ['손님이 고개를 들고 메뉴판 맨 위의 아이스 아메리카노를 가리킨다.', 'The customer looks up and points to the Iced Americano at the very top of the menu.'],
 'queue': ['어느새 줄이 문밖까지 늘어난다.', 'Before you know it, the line stretches out the door.'],
 'cup': ['처음 내린 커피를 건네자, 회장이 말없이 끝까지 다 마시고 빈 컵을 내민다.', 'You hand over the first coffee you\'ve ever made here. Without a word, the club president drinks every last drop and holds out the empty cup.'],
 'jung-in-line': ['줄 가운데에 정 실장이 서 있다. 목에는 오디션 심사위원 출입증이 걸려 있다.', 'Director Jung is standing in the middle of the line, wearing an audition judge\'s pass.'],
 'self.how': ['회장이 하던 대로, 자신 있게', 'Just like the club president, full of confidence'],
 'nod': ['정 실장이 말없이 고개를 아주 조금 끄덕이고 컵을 들고 간다.', 'Without a word, Director Jung gives the tiniest nod and walks off with the cup.'],
 'later': ['한참 뒤. 하린은 연습실에, 나는 앞치마를 맨 채 카페에 있다.', 'Some time later. Harin is at the practice room, and you\'re still at the café in your apron.'],
 'cat': ['카운터 아래에서 고양이가 느릿느릿 걸어 나온다. 이 고양이의 이름이 「사장님」이다.', 'A cat strolls out from under the counter. Its name is "사장님" (Boss).'],
 'fridge-night': ['그날 밤, 기숙사 공용 냉장고. 하린의 반찬 통과 내 요구르트를 한 봉지에 넣고, 하린과 내 것이라는 뜻으로 쪽지를 써 붙인다.', 'That night, at the shared fridge in the dorm. You put Harin\'s side dishes and your yogurt in one bag and stick on a note saying they belong to you and Harin.'],
 'fridge-morning': ['다음 날 아침. 봉지에서 요구르트만 없어졌다.', 'The next morning. Only the yogurt is missing from the bag.'],
 'practice-room.idol': ['밤, 학교 안 빈 연습실. 하린의 사진 속 그 큰 거울 앞에 혼자 서서, 첫 소절을 소리 없이 불러 본다.', 'Night, an empty practice room on campus. Alone in front of the big mirror from Harin\'s photo, you sing the first line without making a sound.'],
 'practice-room.actor': ['밤, 학교 안 빈 연습실. 하린의 사진 속 그 큰 거울 앞에 혼자 서서, 지원한 역의 첫 대사를 입 모양으로만 해 본다.', 'Night, an empty practice room on campus. Alone in front of the big mirror from Harin\'s photo, you mouth the first line of the part you tried out for.'],
 'ring': ['거울 앞에서 휴대폰이 울린다. 정 실장이다. 전화를 받자 음악 소리와 함께 누군가의 밝은 목소리가 먼저 들린다.', 'Your phone rings in front of the mirror. It\'s Director Jung. When you answer, the first thing you hear is music and someone\'s cheerful voice.'],
 'room.friends': ['국제학부 새내기 방', 'International Studies freshmen'],
 's1e03-t1.prompt': ['카페에 손님으로 왔어요. 우유가 든 시원한 커피를 시키고, 찬 것은 많이 넣지 말아 달라고 공손하게 말해 보세요. (음료 이름은 위 설명을 보세요.)', 'You\'re a customer at a café. Order an iced latte, and politely ask for just a little ice.'],
 's1e03-t2.prompt': ['도서관에서 공부하다가 금방 다녀올 곳이 생겼어요. 옆에 앉은 처음 보는 사람에게, 내가 앉은 곳을 잠시 살펴 달라고 공손하게 말해 보세요.', 'You\'re studying at the library and need to step out for a minute. Politely ask the stranger sitting next to you to keep an eye on your seat.'],
 's1e03-t3.prompt': ['동아리 카페의 당번이에요. 손님이 음료를 어떤 온도로 마실지 아직 정하지 않았어요. 데운 쪽과 얼음이 든 쪽 가운데 어느 쪽이 좋은지 공손하게 물어보세요.', 'You\'re on shift at the club café, and a customer hasn\'t said how they want their drink. Politely ask whether they\'d like it hot or iced.'],
 's1e03-t4.prompt': ['학과 행사에서 교수님께 마실 것을 내드려요. 준비가 다 됐다고 알리고, 서두르지 말라고 공손하게 말해 보세요. (마실 것의 이름은 위 설명을 보세요.)', 'At a department event, you bring your professor a cup of tea. Politely say it\'s ready, and tell them to take their time.'],
 's1e03-t5.prompt': ['동아리 선배가 다음 날 당번을 바꿔 줄 수 있냐고 물어요. 기꺼이 그러겠다고 하고, 그 당번을 내가 맡겠다고 공손하게 말해 보세요.', 'An older student in your club asks if you could swap shifts for tomorrow. Happily agree, and say you\'ll take that shift for them.'],
 'card.thing': ['물건', 'Things'],
 'card.person': ['사람', 'People'],
 'card.ask': ['부탁', 'Requests'],
 'card.short': ['줄임말', 'Short forms'],
};
// 대본에 한국어만 있는 글의 영어(한국어는 대본에서 온다).
const SCRIPT_EN = {
 'title': 'First shift',
 'recap': 'In round 1 of the school festival\'s open rookie audition, Harin passed and you became reserve no. 3. And the message you sent to the wrong chat? You said it again the next day in the hallway, properly and politely.',
 'choice.question': 'What do you write back?',
 'choice.who': 'Explain who "us" is',
 'choice.thanks': 'Say thanks and ask for a new yogurt',
 'after-who': 'You press the note on firmly and take out your phone. Still no word.',
 'after-thanks': 'You even draw a little yogurt on the note before you stick it up. Then you take out your phone. Still no word.',
 'card.title': 'Who gets the honorifics?',
 'card.line-1': 'Things don\'t get honorifics.',   // 예문은 바로 위 우리말 줄에 있어 풀이에 다시 적지 않는다(12-19 맹검 [C129])
 'card.line-2': 'Honorifics are for the person who eats or drinks.',
 'card.line-3': 'This is how you ask politely.',
 'card.line-4': '「아아」 is an iced Americano, 「뜨아」 a hot one.',
 'next.title': 'Episode 4: Sick day',
 'next.line': 'It\'s the morning of "tomorrow, three o\'clock," and you\'re burning up with a fever. But at three, you still have to be there.',
};
// 답장 뒤의 지문은 대본에 괄호 친 지문 영어가 있다. 화면에서는 다른 자막처럼 「You …」로 풀어 위 SCRIPT_EN에 두고(영어대조.md),
// 대본의 영어가 바뀌면 다시 옮기도록 던진다.
const SCRIPT_EN_REWRITTEN = Object.freeze({
 'after-who': '(Presses the note on firmly and checks the phone. Still no word.)',
 'after-thanks': '(Draws a little yogurt on it, sticks it on, and checks the phone. Still no word.)',
});

// 지문만 있는 줄과, 그 줄의 지문을 자막으로 먼저(before)나 바로 뒤(after)에 보이는 말. 앞머리가 대본과 다르면 던진다.
const STAGE_ROWS = [
 ['카운터 아래에서 고양이가 느릿느릿 걸어 나온다.', 'cat'],
 ['밤, 학교 안 빈 연습실.', 'practice-room'],
];
const CUES = {
 'ep03-customer-02': { after: 'menu', head: '그제야 고개를 들고 메뉴판 맨 위를 가리킨다. 「아이스 아메리카노」' },   // 「아아」의 풀이는 여기서 처음 나온다(장의 「글과 언어」)
 's1e03-4': { before: 'queue', head: '줄이 문밖까지 늘어난다.' },
 'ep03-chair-02': { before: 'cup', head: '학생이 처음 내린 커피를 맛보라고 건네자, 말없이 끝까지 다 마시고 빈 컵을 내민다' },
 'ep03-jung-01': { before: 'jung-in-line', head: '줄 가운데에 서 있다가. 목에 오디션 심사위원 출입증.' },
 'ep03-leader-01': { before: 'ring', head: '거울 앞에서 휴대폰이 울린다. 정 실장이다.' },
};
const SILENT = /^[….\s]*$/;                     // 말없이 끄덕이는 줄(말이 「…」)은 소리가 없다. 지문 자막으로 보인다
const DREAM_PARTS = { idol: '아이돌', actor: '배우' };
// 줄이 시작될 때 바뀌는 사진(대본 「칸」의 번호). 없는 줄은 앞 사진 그대로다. 장면의 첫 사진은 SCENES에 있다.
const STILL_AT = {
 'ep03-customer-01': '02', 's1e03-2': '03', 'ep03-customer-02': '04', 'queue': '05', 'cup': '06',
 's1e03-wrong': '08', 'ep03-seoha-03': '09', 's1e03-6': '08', 'ep03-harin-01': '10', 'cat': '12',
 'fridge-morning': '14', 'reply-who': '15', 'reply-thanks': '15',
};
const SCENES = [{ n: 1, still: '01' }, { n: 2, still: '07' }, { n: 3, still: '13' }, { n: 4, still: '16' }, { n: 5, still: '01' }];

// 대사 카드의 빈칸(한 줄에 둘까지). 판정 명세의 핵심 말 가운데 그 줄에서 배우는 말만 고른다. 빈칸마다 명세의 핵심 말이나 허용 표현과 겹쳐야 한다.
export const BLANKS = Object.freeze({
 's1e03-1': ['처음이라서', '봐 주시겠어요'], 's1e03-2': ['메뉴에 없는데요'], 's1e03-3': ['두 잔', '맞죠'], 's1e03-4': ['잠시만', '기다려 주시겠어요'], 's1e03-5': ['한 잔 더', '드릴게요'],
 's1e03-6': ['나왔습니다', '드세요'], 's1e03-7': ['아니잖아'], 's1e03-8': ['고마워', '잘 먹을게'],
});
// 못 들었을 때 되묻는 사람(장의 「3화가 흐르는 차례」).
const REASK_BY = { 's1e03-1': 'seoha', 's1e03-2': 'customer', 's1e03-3': 'customer', 's1e03-4': 'customer', 's1e03-5': 'chair', 's1e03-6': 'jung', 's1e03-7': 'harin', 's1e03-8': 'harin' };
const REASK_ROLES = { seoha: '서하', customer: '손님', chair: '회장', jung: '정실장', harin: '하린' };
const SPEAKER_LABELS = { seoha: 'Seoha', customer: 'Customer', chair: 'President', jung: 'Director Jung', harin: 'Harin', 'leader-rivet': 자리사람('rivet', '리더').영어, 'leader-noctin': 자리사람('noctin', '리더').영어 };
// 1화가 장면의 대사 카드 줄에 주는 난도(atlas-next-play.mjs의 open)와 같다. 대본에 난도가 적힌 줄(처음 보는 대사)은 그 값을 쓴다.
const CARD_DIFFICULTY = 1;

const media = (file) => `media/${file}`;

// 줄이 꺾이는 자리(12-19). 글은 그대로 두고 빈칸의 꼴만 바꾼다. 문장의 첫 낱말이 앞줄 끝에 혼자 남거나(「…케이크 그림. 사장님 / 기분이…」) 짧은 인용이 안에서 갈라지지 않게 한다.
//   지문     문장마다 새 줄에서 시작한다. 빈칸 둘은 재생기가 빈 조각으로 그리고(story/views.mjs byWord), 그 조각이 줄을 바꾼다(story/story.css .told .w:empty)
//   설명 카드 마디마다 새 줄(\n)에 두고, 「」 안의 빈칸과 「」 뒤의 조사는 떨어지지 않게 붙인다
const enclitic = (text) => text.replace(/ (ч|нь|юм|үү|руу)(?=[ .,!?])/gu, '\u00a0$1');   // 몽골어의 뒷말(ч, нь, юм, үү, руу)은 앞말에 붙여 줄 머리에 서지 않게 한다
const close = (text) => text.replace(/(?<=^| )(\p{Script=Hangul}) (?=\S)/gu, '$1\u00a0').replace(/ (\p{Script=Hangul}{1,2}[.!?])(?= |$)/gu, '\u00a0$1');   // 한국어의 한 글자 낱말(첫, 내, 맨)은 다음 말에, 짧은 끝말(본다, 있다)은 앞말에 붙인다
const bySentence = (t) => {
 const split = (text) => text.replace(/([.!?]) (?=\S)/gu, '$1  ');
 return { ko: close(split(t.ko)), en: split(t.en), mn: enclitic(split(t.mn)) };
};
const narrated = (item) => ({ ...item, ...(item.caption && { caption: bySentence(item.caption) }),
 ...(item.byDream && { byDream: Object.fromEntries(Object.entries(item.byDream).map(([dream, t]) => [dream, bySentence(t)])) }),
 ...(item.options && { options: item.options.map((o) => ({ ...o, items: o.items.map(narrated) })) }) });
const keepQuotes = (text) => text.replace(/「[^「」]{1,16}」/gu, (quote) => quote.replaceAll(' ', '\u00a0').replace(/[-\/]/gu, '$&\u2060')).replace(/」(?=\p{Script=Hangul})/gu, '」\u2060');
const byClause = (text) => keepQuotes(text.replace(/([.!?,]) (?=\S)/gu, '$1\n')).replace(/ (\S{1,3}[.!?])(?=\n|$)/gu, '\u00a0$1');   // 「…를 써요.」의 짧은 끝말이 혼자 떨어지지 않게
const relatesToKey = (blank, keys) => keys.some((k) => k.word.includes(blank) || blank.includes(k.word) || (k.alts || []).some((a) => blank.includes(a)));

/** 대본과 몽골어 짝으로 강의 원천을 짓는다. 소리와 사진은 모두 있는 것으로 치고 주소를 적으며, 빌드가 아직 없는 것을 null로 바꾼다.
 *  돌려주는 것: { lesson, reveals, specs(줄 이름 → { kind, text, spec }) }. 명세는 강의에 싣지 않고 은행과 견주는 데만 쓴다. */
export function storySource({ script = ep03, mn = EP03_MN, text = TEXT } = {}) {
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
 const background = (n, seat) => {
  const found = (script.촬영일.find((d) => d.n === n)?.배경글 ?? []).filter((g) => g.자리 === seat);
  if (found.length !== 1) throw new Error(`대본의 배경글을 찾지 못했다: 촬영일 ${n} ${seat}`);
  return found[0];
 };

 // ── 상대의 말 ──
 function actor(row, scene) {
  const mine = files.filter((f) => f.kind === 'line' && f.role === row.누가 && f.scene === scene && f.text === row.말);
  const pick = (team) => {
   const hits = mine.filter((f) => f.team === team);
   if (hits.length !== 1) throw new Error(`녹음 목록에서 줄 하나를 고르지 못했다(${hits.length}개): 장면 ${scene} ${row.누가} ${row.말}`);
   return hits[0];
  };
  const phone = row.전화 === true ? { phone: true } : {};
  if (mine.some((f) => f.team !== null)) {                             // 리더의 한마디: 지원서의 팀에 맞는 리더의 목소리(같은 글)
   const id = 'ep03-leader-01', meaningMn = mnOf(id, row.말);
   return { type: 'actor', id, ...still(id), byTeam: Object.fromEntries(팀값.map((team) => { const f = pick(team); return [team, { speaker: f.head, text: f.text, meaning: row.뜻, meaningMn, audio: media(f.file) }]; })), ...phone };
  }
  const f = pick(null), id = f.file.replace(/\.mp3$/, '');
  return { type: 'actor', id, speaker: f.head, text: row.말, meaning: row.뜻, meaningMn: mnOf(id, row.말), audio: media(f.file), ...still(id), ...phone };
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
  specs.set(row.id, { kind: 'scene', text: row.말, spec: dramaSpecOf({ row, kind: 'scene' }) });
  return {
   type: 'student', id: row.id, text: row.말, meaning: row.뜻, meaningMn: mnOf(row.id, row.말), skill: row.능력, difficulty: row.난도 ?? CARD_DIFFICULTY, to: row.명세.to,
   modelAudio: model(row.id), blanks: [...blanks], reaskBy: REASK_BY[row.id], ...still(row.id), ...(row.id === GOAL_LINE ? { goal: true } : {}),
  };
 }
 // 일부러 틀린 내 말. 판정하지 않는 줄이라 은행에 없고, 모범 읽기 목소리로만 들려준다.
 function slip(row) {
  if (row.판정 !== false) throw new Error(`판정하지 않는 내 말이 아니다: ${row.말}`);
  const id = 's1e03-wrong';
  return { type: 'self', id, ...said(id, row), audio: model(id), how: T('self.how'), ...still(id) };
 }

 // ── 화면 글 ──
 const ROOMS = { '국제학부 새내기 방': ['room.friends', 'friends'] };
 const FROM = { 하린: 'harin' };
 let chats = 0;
 function chat(id, row) {
  const room = ROOMS[row.방];
  if (!room) throw new Error(`모르는 단톡방이다: ${row.방}`);
  if (!FROM[row.쓴사람]) throw new Error(`단톡방에 모르는 사람이 있다: ${row.쓴사람}`);
  chats += 1;
  const photo = /사진$/.test(row.꾸밈 ?? '') ? { photo: media(stillFile(CHAT_PHOTO)) } : {};
  return { type: 'screen', id, view: 'chat', room: T(room[0], row.방), kind: room[1], messages: [{ from: FROM[row.쓴사람], ...said(`chat-${chats}`, row), ...photo }] };
 }
 const note = (id, from, row) => ({ id, from, ...said(id, row) });
 const fridge = (id, board) => ({ type: 'screen', id, view: 'fridge', ...still(id), ...board });
 const WRITERS = { 학생: 'me', 옆방: 'neighbor' };
 const MY_NOTE = 'note-mine';
 // 옆방이 고쳐 준 글자: 새 포스트잇의 첫 「」 안 글자이고, 내 쪽지에 그대로 있어야 한다.
 function struck(row, mine) {
  const wrong = /「(.)」/u.exec(row.말)?.[1];
  if (!wrong || !mine.includes(wrong)) throw new Error(`옆방이 고친 글자가 내 쪽지에 없다: ${row.말}`);
  return { note: MY_NOTE, text: wrong };
 }
 // 고르는 순간(대본 「고르기」). 두 답장 모두 같은 냉장고에 내 새 쪽지로 붙고, 그날 밤 빈 연습실로 모인다. 저장하지 않는다.
 function choice() {
  const { 물음, 갈래 } = script.고르기;
  if (갈래.length !== 2) throw new Error('고르기의 갈래가 둘이 아니다');
  return { type: 'choice', id: 'choice', question: T('choice.question', 물음), options: ['who', 'thanks'].map((key, i) => {
   if (갈래[i].반응.뜻 !== SCRIPT_EN_REWRITTEN[`after-${key}`]) throw new Error(`대본의 답장 뒤 지문 영어가 바뀌었다: after-${key}. 화면 자막의 영어(SCRIPT_EN)도 다시 옮긴다`);
   const label = T(`choice.${key}`, 갈래[i].고름);
   return { id: key, label: { ...label, ko: keepQuotes(label.ko).replace(/(고맙다고|사) (?=하고|오라고)/gu, '$1\u00a0') }, items: [
    fridge(`reply-${key}`, { notes: [note(`note-${key}`, 'me', 갈래[i].글)] }),
    { type: 'stage', id: `after-${key}`, caption: T(`after-${key}`, 갈래[i].반응.말) },
   ] };
  }) };
 }

 /** 장면 하나의 줄을 차례로 강의 줄로 바꾼다. */
 function walk(rows, scene) {
  const out = [];
  let mine = null;
  for (const row of rows) {
   if (row.누가 === '학생' || row.누가 === '나' || (row.누가 && !SILENT.test(row.말))) {
    const item = row.누가 === '학생' ? student(row) : row.누가 === '나' ? slip(row) : actor(row, scene);
    const cue = CUES[item.id];
    if (cue) says(row, cue.head);
    if (cue?.before) out.push(stage(cue.before));
    out.push(item);
    if (cue?.after) out.push(stage(cue.after));
   } else if (row.누가) {                                             // 정 실장이 말없이 고개만 끄덕인다
    says(row, '고개를 아주 조금 끄덕이고 컵을 들고 간다');
    out.push(stage('nod'));
   } else if (row.글 === '단톡방') {
    says(row, '한참 뒤. 하린은 연습실에, 나는 앞치마를 맨 채 카페에 있다');
    out.push(stage('later'), chat('chat-mirror', row));
   } else if (row.글 === '포스트잇') {
    const from = WRITERS[row.쓴사람];
    if (from === 'me') {
     const door = background(4, '냉장고 문');
     mine = row.말;
     out.push(stage('fridge-night'), fridge('fridge-notes', { door: { text: door.글, meaning: door.뜻, meaningMn: mnOf('fridge-door', door.글) }, notes: [note(MY_NOTE, from, row)] }));
    } else if (from === 'neighbor' && mine) {
     out.push(stage('fridge-morning'), fridge('fridge-answer', { strike: struck(row, mine), notes: [note('note-neighbor', from, row)] }), choice());
    } else throw new Error(`냉장고에 쪽지를 붙인 모르는 사람이 있다: ${row.쓴사람}`);
   } else if (row.지문 && !row.글) {
    const found = STAGE_ROWS.filter(([head]) => String(row.지문).startsWith(head));
    if (found.length !== 1) throw new Error(`화면에서 어떻게 보일지 정하지 않은 지문이다: ${row.지문}`);
    const id = found[0][1];
    if (!row.꿈판) { out.push(stage(id)); continue; }
    for (const part of Object.values(DREAM_PARTS)) says(row.꿈판[part] ?? {}, '하린의 사진 속 그 큰 거울 앞에 혼자 선다.');
    out.push({ type: 'stage', id, ...still(id), byDream: Object.fromEntries(Object.keys(DREAM_PARTS).map((dream) => [dream, T(`${id}.${dream}`)])) });
   } else throw new Error(`모르는 대본 줄이다: ${JSON.stringify(row).slice(0, 120)}`);
  }
  return out;
 }

 // 칠판은 대본의 배경글을 자막에 옮긴다(장의 「정해진 결정과 어긋나는 곳」 3번). 사진의 칠판에는 글자 대신 분필 그림만 있으므로(12-17 맹검 [C014]),
 // 자막도 「적혀 있다」고 하지 않고 보이는 그림과 그 뜻을 말한다. 메뉴판과 고양이 목걸이도 같은 까닭으로 글자를 읽어 주지 않는다.
 const board = background(2, '카운터 옆 칠판');
 const chalkboard = () => stage('chalkboard', T('chalkboard', `칠판에 ${board.그림} 그림. ${board.글}`, `On the chalkboard: ${board.그림뜻}. ${board.뜻}`));
 const shown = shownLines(script);
 const scenes = SCENES.map(({ n, still: number }) => {
  const head = { n, id: `${EPISODE_ID}.${n}`, title: T(`scene-${n}.title`), place: T(`scene-${n}.place`), still: media(stillFile(number)) };
  if (n === 5) return { ...head, kind: 'review', goal: GOAL_LINE, candidates: script.처음보는대사.map((row) => {
   specs.set(row.id, { kind: 'unseen', text: row.말, spec: dramaSpecOf({ row, kind: 'unseen' }) });
   return { id: row.id, prompt: T(`${row.id}.prompt`), skill: row.능력, difficulty: row.난도, to: row.명세.to };
  }) };
  const items = walk(shown.filter((x) => x.scene === n).map((x) => x.line), n);
  if (n === 1) items.unshift(chalkboard());
  return { ...head, kind: 'story', items: items.map(narrated) };
 });

 const afterDot = (title) => String(title).split(' · ').at(-1);
 const heads = ['seoha', 'customer', 'chair', 'jung', 'harin', ...팀값.map((t) => `leader-${t}`)];
 const lesson = {
  id: EPISODE_ID, tag: 'EP.03', kicker: 'Episode 03',
  title: T('title', afterDot(script.제목)), hero: T('hero'), logline: T('logline'), recap: T('recap', script.지난회),
  goalLine: GOAL_LINE,
  speakers: Object.fromEntries(heads.map((h) => [h, { name: T(`speaker.${h}`), label: SPEAKER_LABELS[h] }])),
  reasks: Object.fromEntries(Object.entries(REASK_ROLES).map(([h, role]) => {
   const own = files.filter((f) => f.kind === 'reask' && f.role === role).map((f) => f.file), sounds = own.length ? own : [...REUSED_REASKS[role]];
   return [h, script.되묻기[role].map((line, i) => ({ text: line, audio: media(sounds[i]) }))];
  })),
  coach: Object.fromEntries(Object.entries(COACH_VOICE).map(([k, v]) => [k, { text: v.text, audio: media(v.file) }])),
  scenes,
  // 카드의 네 줄은 한국어로 쓴 설명이라 뜻을 함께 싣는다. 한국어만 두면 영어와 몽골어 화면에서 무엇을 배웠는지 읽을 수 없다.
  card: { title: T('card.title', script.카드.제목), lines: script.카드.줄.map((line, i) => {
   const t = T(`card.line-${i + 1}`, line);
   return { text: byClause(t.ko), meaning: keepQuotes(t.en), meaningMn: t.mn, to: T(`card.${['thing', 'person', 'ask', 'short'][i]}`) };
  }) },
  next: { title: T('next.title', script.예고.제목.replace(' · ', ', ')), line: T('next.line', script.예고.한줄), image: null },
  assets: { poster: media(stillFile('01')), backdrop: media(BACKDROP.file) },
 };
 const reveals = Object.fromEntries(script.처음보는대사.map((row) => [row.id, { text: row.말, modelAudio: model(row.id) }]));

 const left = Object.keys(mn).filter((key) => !used.has(key));
 if (left.length) throw new Error(`쓰이지 않는 몽골어 짝이 남았다: ${left.join(', ')}`);
 return { lesson, reveals, specs };
}

/** 3화가 쓰는 모든 소리: 재생 사본 이름 → { source: 원천 파일 이름, text }. 재생 사본 도구와 빌드가 함께 쓴다. */
export function storySounds(script = ep03) {
 const out = new Map();
 for (const f of recordings(script)) out.set(f.file, { source: f.file, text: f.text });
 for (const [file, s] of Object.entries(REUSED_SOUNDS)) out.set(file, { source: s.source, text: script.되묻기[s.role][s.at] });
 for (const v of Object.values(COACH_VOICE)) out.set(v.file, { source: v.source, text: v.text });
 return out;
}
export default ep03;
