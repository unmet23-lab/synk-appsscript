// 2화 「동아리 박람회」의 강의 원천(장 docs/오리진/판/261215-LIFE-seoul-drama-ep2-play.md의 「2화가 흐르는 차례」, 「1차 오디션 장면」, 「재생기와 강의 자료」).
// 대본(experiences/drama/s1/ep02.mjs)을 고치지 않고 불러와 다섯 장면으로 엮는다. 이 모듈은 빌드(tools/build-drama-world.mjs --ep02)와 시험만 부르고
// 공개판에는 싣지 않는다. 화면은 빌드가 낸 world-lesson-s1e02.json만 받는다. 강의의 꼴은 story/lesson-shape.mjs의 checkStoryLesson이 정본이다.
//
//   대사, 영어 뜻, 능력, 판정 명세   대본에서 온다. 여기서 다시 적지 않는다
//   몽골어                        content-ep02-mn.mjs의 [한국어, 몽골어] 짝. 한국어가 지금 글과 다르거나, 짝이 없거나, 남으면 던진다
//   소리 이름                      story/recordings-ep02.mjs의 목록(파일 이름과 글이 거기서 정해진다)
//   여기서 정하는 것                장면 이름과 곳, 지문을 줄인 화면 자막, 빈칸, 되묻는 사람, 사진 자리, 처음 보는 대사의 상황 글
//
// 대본 그대로 쓰지 않는 자리 셋(장의 「정해진 결정과 어긋나는 곳」 6번): 「지난회」는 공개된 1화 끝에 나온 커피 약속만 말하고, 정 실장이 고향을 읽는
// 자리는 이름을 빼고 쉼으로 두며, 꿈 장면 끝의 목소리 저장 동의는 넣지 않는다. 탁구 랠리, 엄마 쪽지, 대본 리딩도 이 장에 없다.
// 대본에 모르는 지문이나 글이 생기면 던진다. 조용히 빠지지 않게 하려는 것이다.
import ep02 from '../../s1/ep02.mjs';
import { 자리채우기, 팀값 } from '../../s1/인물표.mjs';
import { dramaSpecOf } from '../../../../tools/lib/drama-spec-review-unit.mjs';
import { COACH_VOICE } from '../content.mjs';
import { EP02_MN } from '../content-ep02-mn.mjs';
import { recordings, withoutHometown } from '../story/recordings-ep02.mjs';

export const EPISODE_ID = 's1e02';
/** 목표 줄(장의 「2화가 흐르는 차례」): 막힌 줄이 없을 때 마지막 장면에서 다시 하는 줄. */
export const GOAL_LINE = 's1e02-8';

// 속말 「밥 먹었어요?」가 인사인 나라와 아닌 나라. 현지 자료로 확인한 곳만 넣는다. 자료와 확인한 날: experiences/drama/qa/2화재생-20261215/속말_나라.md
// 이름은 학생이 학생증에 적는 나라 이름(서울행의 나라 고르기)과 같은 한국어 글이다.
export const INNER_COUNTRIES = Object.freeze({
 yes: Object.freeze(['베트남', '중국', '태국', '인도네시아', '네팔']),
 no: Object.freeze(['몽골', '우즈베키스탄', '카자흐스탄', '일본', '미국']),
});

// 다시 쓰는 1화 녹음(experiences/drama/s1/소리/). 코치의 말은 이미 있는 재생 사본이고, 문 교수의 되묻기는 2화에서 처음 낸다.
// 태오의 되묻기는 1화 녹음(senior-ask-*)을 쓰지 않는다. 2화 태오 목소리로 구운 ep02-senior-05부터 07이 녹음 목록에 있다(12-16).
// 재생 사본 이름 → { source: 원천 파일, text: 들리는 글 }. 빌드가 원천의 녹음 기록에 적힌 「말」과 견준다.
export const REUSED_SOUNDS = Object.freeze({
 'professor-ask-1.mp3': { source: 'ep01-professor-07.mp3', role: '교수', at: 0 },
 'professor-ask-2.mp3': { source: 'ep01-professor-08.mp3', role: '교수', at: 1 },
 'professor-ask-3.mp3': { source: 'ep01-professor-09.mp3', role: '교수', at: 2 },
});
// 사진 원천(experiences/drama/s1/사진/<이름>) → 재생 사본. 11번은 꿈마다 한 장이고, 16번은 방문의 쪽지와 게시판 두 장이다.
export const STILLS = Object.freeze(['01', '02', '03', '04', '05', '06', '07', '08', '09', '10', '11-idol', '11-actor', '12', '13', '14', '15', '16-door', '16']);
export const stillFile = (n) => `ep02-still-${n}.webp`;
export const stillSource = (n) => `ep02-${n}.webp`;
export const BACKDROP = Object.freeze({ file: 'ep02-backdrop.webp', from: '05' });

// ── 화면 글의 한국어와 영어(몽골어는 짝 파일) ──
const TEXT = {
 'hero': ['나는 개강 둘째 주를 맞은 유학생', 'You\'re an international student in your second week of term'],
 'logline': ['개강 둘째 주, 가는 곳마다 사람들이 밥을 먹었냐고 물어요. 동아리 박람회에 가서 새 친구도 만나 봐요. 내 차례가 오면 대사를 소리 내어 말해 보세요.', 'It\'s your second week of term, and everywhere you go, people ask if you\'ve eaten. Head to the club fair and meet a new friend, too. When it\'s your turn, say your line out loud.'],
 'recap': ['태오 선배와 동아리 박람회에 같이 가서 커피 한 잔을 사기로 했어요.', 'You agreed to go to the club fair with Taeo and buy him a coffee.'],
 'speaker.imo': ['식당 이모', 'Cafeteria cook'],
 'speaker.senior': ['태오 선배', 'Taeo'],
 'speaker.assistant': ['국제학부 조교', 'Department assistant'],
 'speaker.store': ['편의점 사장님', 'Store owner'],
 'speaker.jiho': ['지호', 'Jiho'],
 'speaker.seoha': ['서하', 'Seoha'],
 'speaker.harin': ['하린', 'Harin'],
 'speaker.jung': ['정 실장', 'Director Jung'],
 'speaker.team': ['같은 조 지원자', 'Someone on your team'],
 'speaker.professor': ['문지영 교수', 'Prof. Moon'],
 'speaker.leader-rivet': ['리벳 리더 카린', 'Karin, leader of RIVET'],
 'speaker.leader-noctin': ['녹틴 리더 태혁', 'Taehyuk, leader of NOCTIN'],
 'scene-1.title': ['밥 먹었어요?', 'Have you eaten?'],
 'scene-1.place': ['개강 둘째 주, 캠퍼스 곳곳', 'Second week of term, around campus'],
 'scene-2.title': ['동아리 박람회', 'Club fair'],
 'scene-2.place': ['오후, 중앙 광장과 학생회관 앞', 'Afternoon, the main square and the student union'],
 'scene-3.title': ['1차 오디션', 'First audition'],
 'scene-3.place': ['토요일 오후, 학생회관', 'Saturday afternoon, the student union'],
 'scene-4.title': ['잘못 보낸 톡', 'Wrong chat'],
 'scene-4.place': ['저녁, 기숙사 방', 'Evening, your dorm room'],
 'scene-5.title': ['한 번 더', 'One more time'],
 'scene-5.place': ['이야기가 끝난 뒤', 'After the story'],
 'ep02-imo-01.garbled': ['식당 이모가 밥을 더 얹어 주며 빠르게 말한다. 아직은 알아듣기 어렵다.', 'The cafeteria cook piles on more rice, talking fast. You can\'t quite catch it yet.'],
 'board': ['선배가 앞서 걷는 사이, 학생회관 앞 게시판에서 걸음을 멈춘다.', 'While Taeo walks on ahead, you stop at the notice board outside the student union.'],
 'run': ['공고를 휴대폰으로 찍는데, 옆에서 누군가 같은 공고를 급히 찍더니 뛰어간다.', 'As you take a photo of the notice, someone next to you quickly snaps the same one and runs off.'],
 'night': ['그날 밤, 기숙사 방. 찍어 둔 공고 사진을 다시 열어 보고 지원서를 쓴다.', 'That night, in your dorm room. You open the photo of the notice again and fill in the application.'],
 'idol-open': ['토요일 오후, 학생회관 다목적실. 심사석 가운데에 정 실장, 양옆에 두 팀의 리더가 앉아 있다.', 'Saturday afternoon, the multipurpose room in the student union. Director Jung sits at the center of the judges\' table, with the leaders of the two teams on either side.'],
 'actor-open': ['토요일 오후, 학생회관 회의실. 정 실장이 지원서를 넘기고, 옆에는 카메라가 서 있다.', 'Saturday afternoon, a meeting room in the student union. Director Jung leafs through your application, and a camera stands off to the side.'],
 'hometown': ['고향', 'Hometown'],
 'room.friends': ['국제학부 새내기 방', 'International Studies freshmen'],
 'room.class': ['국제학부 개론 수업 공지방', 'Intro to International Studies: class notices'],
 'delete': ['방을 잘못 골랐다. 급히 「나에게서만 삭제」를 누르자 내 화면에서만 사라진다.', 'Wrong chat. You quickly tap "Delete for me only," and it disappears from your screen, but only yours.'],
 'choice.question': ['어떻게 할까요?', 'What will you do?'],
 'choice.now': ['지금 답장한다', 'Reply now'],
 'choice.later': ['내일 직접 말씀드린다', 'Say it in person tomorrow'],
 'corridor': ['다음 날 아침, 연구동 복도에서 문 교수를 만난다.', 'The next morning, you meet Professor Moon in the hallway of the faculty building.'],
 'practice': ['그날 저녁, 방에서 작게 연습했다. 다음 날 아침, 방문에 쪽지가 붙어 있다.', 'That evening, you practiced quietly in your room. The next morning, there\'s a note on your door.'],
 'result-day': ['며칠 뒤 아침, 학생회관 앞 게시판. 공고가 있던 자리에 새 종이 한 장이 붙는다.', 'A few mornings later, at the notice board outside the student union. A new sheet goes up where the notice used to be.'],
 'fold': ['대본 한 쪽을 꺼내 반으로 접으며 돌아선다. 결과를 붙이던 사람이 등 뒤에서 말한다.', 'You take out a page of the script, fold it in half, and turn to go. The person putting up the results speaks behind you.'],
 'unfold': ['아무 말 없이, 접었던 대본을 다시 펴서 가방에 넣는다.', 'Without a word, you unfold the script and put it back in your bag.'],
 's1e02-t1.prompt': ['동아리 첫 모임이에요. 한 사람씩 일어나 자기를 소개해요. 먼저 인사하고, 나는 어떤 학생인지, 어떤 음료가 마음에 드는지 말해요. 만난 기쁨도 전해 보세요. (음료 이름은 위 설명을 보세요.)', 'It\'s the first meeting of your club, and everyone is taking turns introducing themselves. Greet the group, say you\'re an international student who likes coffee, and tell them you\'re glad to meet them.'],
 's1e02-t2.prompt': ['같은 수업을 듣는 동갑 친구가 이제 존댓말은 쓰지 말자고 해요. 친구에게 하는 말로 반갑게 받아 주고, 나도 같은 생각이라고 말해 보세요.', 'A classmate your age suggests that the two of you stop using formal speech. Happily say yes, the way you\'d talk to a friend, and suggest talking casually from now on.'],
 's1e02-t3.prompt': ['동갑 친구와 시험을 준비하고 싶어요. 오늘 말고 그다음 날, 책이 많은 조용한 곳에서 만나 둘이 하자고 친구에게 하는 말로 권해 보세요. (장소 이름은 위 설명을 보세요.)', 'You want to study with a friend your own age. Talking the way friends do, suggest studying together at the library tomorrow.'],
 's1e02-t4.prompt': ['하루 전에 선배에게 실수로 친구한테 하듯 말해 버렸어요. 오늘 그 선배를 다시 만났어요. 무엇을 잘못했는지 말하고 공손하게 사과해 보세요.', 'Yesterday you slipped and spoke to a senior as if you were friends. Today you run into them again. Say what you did wrong and politely apologize.'],
 's1e02-t5.prompt': ['박람회에서 처음 보는 부스 앞에 섰어요. 그 부스의 선배에게 이 모임은 어떤 곳인지 공손하게 물어보세요. (모임을 부르는 말은 위 설명을 보세요.)', 'At the club fair, you stop at a booth you don\'t know. Politely ask the senior there what kind of club it is.'],
 'card.friend': ['친구에게', 'To a friend'],
 'card.senior': ['선배에게', 'To an older student'],
 'card.professor': ['교수님께', 'To a professor'],
 'card.elder': ['나이 많은 어른께', 'To an elderly person'],
};
// 대본에 한국어만 있는 글의 영어(한국어는 대본에서 온다).
const SCRIPT_EN = {
 'title': 'Club fair',
 'card.title': 'Have you eaten? Four levels of politeness',
 'next.title': 'Episode 3: First shift',
 'next.line': 'It\'s your first shift at the startup club\'s café. The orders sound like a secret code, and at the very end of the line stands a judge from the audition.',
};

// 지문만 있는 줄을 화면에서 어떻게 보이나. 앞머리로 찾고, null이면 이 장에서 보이지 않는 줄이다.
const STAGE_ROWS = [
 ['카페 부스로 가는 길, 탁구 동아리 부스 앞을 지난다.', null],        // 탁구 랠리 놀이는 이 장에 없다
 ['광장 끝, 학생회관 앞 게시판.', { id: 'board', still: '07' }],
 ['학생이 휴대폰을 꺼내 공고를 찍는다.', { id: 'run' }],
 ['학생회관 다목적실. 앞쪽 긴 책상이 심사석이다.', { id: 'idol-open', still: '11-idol' }],
 ['며칠 뒤 아침, 학생회관 앞 게시판.', { id: 'result-day', still: '16' }],
 ['끝 한 줄 뒤.', { id: 'fold' }],
 ['학생은 아무 말 없이, 접었던 대본을', { id: 'unfold' }],
];
// 줄이 시작될 때 바뀌는 사진(대본 「칸」의 번호). 없는 줄은 앞 사진 그대로다.
const STILL_AT = {
 'ep02-imo-01': '01', 'ep02-assistant-01': '02', 'ep02-store-01': '03', 'ep02-jiho-01': '04',
 'ep02-senior-02': '05', 'ep02-senior-03': '06', 'ep02-seoha-01': '08', 'ep02-harin-02': '09', 'ep02-harin-04': '10',
 'night': '12', 'actor-open': '11-actor', 'chat-friends': '12', 'chat-wrong': '13', 'chat-reply': '14', 'corridor': '15', 'practice': '14', 'postit': '16-door',
};
const SCENES = [
 { n: 1, still: '01', day: 2 }, { n: 2, still: '05', day: 3 }, { n: 3, still: '07', day: 4 }, { n: 4, still: '12', day: 5 }, { n: 5, still: '05', day: 6 },
];

// 대사 카드의 빈칸(1화처럼 한 줄에 둘까지). 판정 명세의 핵심 말에는 받아 적기를 가리려고 쪼갠 조각(「제요」, 「하셨」)이 있어 그대로 쓰지 않고,
// 그 줄에서 배우는 말만 고른다. 빈칸마다 명세의 핵심 말이나 허용 표현과 겹쳐야 한다(checkBlank).
export const BLANKS = Object.freeze({
 's1e02-1': ['언제요'], 's1e02-2': ['사 드릴게요', '뭐 드실래요'], 's1e02-3': ['쪽지', '배우고 있어요'], 's1e02-4': ['가입하러'], 's1e02-5': ['뛰어간', '맞죠'],
 's1e02-6': ['좋아', '말 놓자'], 's1e02-7': ['낼 거야', '같이 내자'], 's1e02-10': ['세 번까지래'],
 's1e02-i1': ['안녕하세요', '유학생이에요'], 's1e02-i2': ['랩', '맡고 싶어요'], 's1e02-i3': ['안녕하세요'],
 's1e02-a1': ['안녕하세요', '유학생이에요'], 's1e02-a2': ['유학생이라서', '제 이야기 같아요'], 's1e02-a3': ['낯설지만', '익숙해지겠죠'],
 's1e02-8': ['죄송했습니다', '식사하셨어요'], 's1e02-9': ['앞으로', '확인하겠습니다'],
});
// 못 들었을 때 되묻는 사람. 바로 앞에서 말을 건 상대이고, 조 인사처럼 여럿에게 하는 말은 조원이 되묻는다(대본 「되묻기」의 조원 셋이 그 자리다).
const REASK_BY = {
 's1e02-1': 'jiho', 's1e02-2': 'senior', 's1e02-3': 'senior', 's1e02-4': 'seoha', 's1e02-5': 'harin', 's1e02-6': 'harin', 's1e02-7': 'harin', 's1e02-10': 'harin',
 's1e02-i1': 'team', 's1e02-i2': 'team', 's1e02-i3': 'team', 's1e02-a1': 'jung', 's1e02-a2': 'jung', 's1e02-a3': 'jung', 's1e02-8': 'professor', 's1e02-9': 'professor',
};
const SPEAKER_LABELS = { imo: 'Cook', senior: 'Taeo', assistant: 'Assistant', store: 'Store owner', jiho: 'Jiho', seoha: 'Seoha', harin: 'Harin', jung: 'Director Jung', team: 'Teammate', professor: 'Prof. Moon', 'leader-rivet': 'Karin', 'leader-noctin': 'Taehyuk' };
const REASK_ROLES = { senior: '선배', jiho: '지호', seoha: '서하', harin: '하린', jung: '정실장', team: '조원', professor: '교수' };
const DREAM_PARTS = { idol: '아이돌', actor: '배우' };
const NOTICE_ROLES = ['kicker', 'title', 'body', 'body'];
// 대본의 결과 공고 한 줄을 게시판의 세 줄로 나눈 것. 이어 붙이면 본디 글과 같아야 한다.
const RESULT_PARTS = [
 { role: 'title', ko: '학교 축제 신인 공개 오디션 1차 결과', en: 'School Festival Open Rookie Audition, round 1 results' },
 { role: 'body', ko: '합격: 하린', en: 'Passed: Harin' },
 { role: 'body', ko: '예비 3번: {이름}', en: 'Reserve no. 3: {name}' },
];
// 1화가 장면의 대사 카드 줄에 주는 난도(atlas-next-play.mjs의 open)와 같다. 대본에 난도가 적힌 줄(오디션과 처음 보는 대사)은 그 값을 쓴다.
const CARD_DIFFICULTY = 1;

const media = (file) => `media/${file}`;
const relatesToKey = (blank, keys) => keys.some((k) => k.word.includes(blank) || blank.includes(k.word) || (k.alts || []).some((a) => blank.includes(a)));

/** 대본과 몽골어 짝으로 강의 원천을 짓는다. 소리와 사진은 모두 있는 것으로 치고 주소를 적으며, 빌드가 아직 없는 것을 null로 바꾼다.
 *  돌려주는 것: { lesson, reveals, specs(줄 이름 → { kind, text, spec }) }. 명세는 강의에 싣지 않고 은행과 견주는 데만 쓴다. */
export function storySource({ script = ep02, mn = EP02_MN, text = TEXT } = {}) {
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
  // 자리 키를 채우는 것은 대사와 게시판 글뿐이다. 화면 글에 남으면 학생에게 그대로 보인다.
  if (/[{}]/.test(t.ko + t.en + t.mn)) throw new Error(`화면 글에 채워지지 않는 자리 키가 남았다: ${key}`);
  return t;
 };
 const files = recordings(script);
 const specs = new Map();
 const still = (id) => (STILL_AT[id] ? { still: media(stillFile(STILL_AT[id])) } : {});
 const stage = (id, number) => ({ type: 'stage', id, ...(number ? { still: media(stillFile(number)) } : still(id)), caption: T(id) });
 const stageRow = (row) => {
  const found = STAGE_ROWS.filter(([head]) => String(row.지문).startsWith(head));
  if (found.length !== 1) throw new Error(`화면에서 어떻게 보일지 정하지 않은 지문이다: ${row.지문}`);
  return found[0][1] ? [stage(found[0][1].id, found[0][1].still)] : [];
 };

 // ── 상대의 말 ──
 function actor(row, scene, dream) {
  const base = withoutHometown(row.말), en = String(row.뜻).replace(/\{hometown\}\. ?/g, '');
  const mine = files.filter((f) => f.kind === 'line' && f.role === row.누가 && f.scene === scene && f.dream === dream);
  const pick = (team) => {
   const want = team ? 자리채우기(base, team, 'ko') : base;
   const hits = mine.filter((f) => f.team === team && f.text === want);
   if (hits.length !== 1) throw new Error(`녹음 목록에서 줄 하나를 고르지 못했다(${hits.length}개): 장면 ${scene} ${row.누가} ${want}`);
   return hits[0];
  };
  if (mine.some((f) => f.team !== null && f.text === 자리채우기(base, f.team, 'ko'))) {
   const seat = row.누가 === '리더';
   const id = seat ? 'ep02-leader-01' : pick(팀값[0]).file.replace(/\.mp3$/, '');
   const own = mnOf(id, base);
   const byTeam = Object.fromEntries(팀값.map((team) => {
    const f = pick(team);
    return [team, { speaker: f.head, text: f.text, meaning: 자리채우기(en, team, 'en'), meaningMn: 자리채우기(own, team, 'en'), audio: media(f.file) }];
   }));
   return { type: 'actor', id, ...still(id), byTeam };
  }
  const f = pick(null), id = f.file.replace(/\.mp3$/, '');
  // 이모의 말은 자막을 띄우지 않는다(대본 자막:false). 소리가 없을 때만 무슨 일인지 한 줄로 알린다.
  // 고향을 읽는 줄은 이름을 말하지 않고 쉰다. 그동안 재생기가 지원서의 고향 칸(칸 이름과 학생이 적은 나라)을 글로 보인다.
  return { type: 'actor', id, speaker: f.head, text: base, meaning: en, meaningMn: mnOf(id, base), audio: media(f.file), ...still(id), ...(row.자막 === false ? { garbled: T(`${id}.garbled`) } : {}), ...(base !== row.말 ? { hometown: T('hometown') } : {}) };
 }

 // ── 학생의 말 ──
 const model = (id) => {
  const hits = files.filter((f) => f.kind === 'model' && f.id === id);
  if (hits.length !== 1) throw new Error(`모범 읽기 녹음 자리가 없다: ${id}`);
  return media(hits[0].file);
 };
 function student(row, scene) {
  const blanks = BLANKS[row.id];
  if (!blanks) throw new Error(`빈칸을 정하지 않은 학생 줄이다: ${row.id}`);
  for (const b of blanks) if (!relatesToKey(b, row.명세.keys)) throw new Error(`빈칸이 판정 명세의 핵심 말과 겹치지 않는다: ${row.id} ${b}`);
  specs.set(row.id, { kind: 'scene', text: row.말, spec: dramaSpecOf({ row, kind: 'scene' }) });
  return {
   type: 'student', id: row.id, text: row.말, meaning: row.뜻, meaningMn: mnOf(row.id, row.말), skill: row.능력, difficulty: row.난도 ?? CARD_DIFFICULTY, to: row.명세.to,
   modelAudio: model(row.id), blanks: [...blanks], reaskBy: REASK_BY[row.id], ...(row.id === GOAL_LINE ? { goal: true } : {}), ...(scene === 3 ? { noSkip: true } : {}),
  };
 }

 // ── 화면 글 ──
 let chats = 0;
 const from = { 학생: 'me', 하린: 'harin', 교수: 'professor' };
 const message = (row) => {
  if (!from[row.쓴사람]) throw new Error(`단톡방에 모르는 사람이 있다: ${row.쓴사람}`);
  chats += 1;
  return { from: from[row.쓴사람], text: row.말, meaning: row.뜻, meaningMn: mnOf(`chat-${chats}`, row.말) };
 };
 const ROOMS = { '국제학부 새내기 방': ['room.friends', 'friends'], '국제학부 개론 수업 공지방': ['room.class', 'class'] };
 const chat = (id, name, messages) => {
  const room = ROOMS[name];
  if (!room) throw new Error(`모르는 단톡방이다: ${name}`);
  return { type: 'screen', id, view: 'chat', room: T(room[0], name), kind: room[1], ...still(id), messages };
 };
 const said = (key, row) => ({ text: row.말, meaning: row.뜻, meaningMn: mnOf(key, row.말) });

 // 고르는 순간(대본 「고르기」). 두 갈래는 다음 날 아침 복도로 모인다. 저장하지 않는다.
 function choice() {
  const { 물음, 갈래 } = script.고르기;
  if (갈래.length !== 2) throw new Error('고르기의 갈래가 둘이 아니다');
  const [now, later] = 갈래;
  return { type: 'choice', id: 'choice', question: T('choice.question', 물음), options: [
   { id: 'now', label: T('choice.now', now.고름), items: [chat('chat-sorry', '국제학부 개론 수업 공지방', [message(now.글), message(now.반응)])] },
   { id: 'later', label: T('choice.later', later.고름), items: [{ type: 'stage', id: 'blanket', caption: T('blanket', later.반응.말, later.반응.뜻) }] },
  ] };
 }

 /** 촬영일 하나의 줄을 차례로 강의 줄로 바꾼다. */
 function walk(rows, scene, dream = null) {
  const out = [];
  let notice = null, rooms = 0;
  for (const row of rows) {
   if (row.글 !== '공고') notice = null;
   if (row.누가 === '학생') {
    if (row.id === GOAL_LINE) out.push(stage('corridor'));            // 지문 「다음 날 아침 복도.」
    out.push(student(row, scene));
   } else if (row.누가) out.push(actor(row, scene, dream));
   else if (row.조각) {
    if (row.조각 !== '지원서') throw new Error(`모르는 조각이다: ${row.조각}`);
    out.push(stage('night'), { type: 'fragment', id: row.id, fragment: 'apply' });   // 지문 「그날 밤 기숙사 방.」
   } else if (row.글 === '공고' && scene === 2) {
    if (!notice) { notice = { type: 'screen', id: 'notice', view: 'notice', lines: [] }; out.push(notice); }
    const role = NOTICE_ROLES[notice.lines.length];
    if (!role) throw new Error('공고의 줄이 정한 것보다 많다');
    notice.lines.push({ role, ...said(`notice-${notice.lines.length + 1}`, row) });
   } else if (row.글 === '공고') {
    const whole = (k) => `${RESULT_PARTS.map((p) => p[k]).join('. ')}.`;
    if (whole('ko') !== row.말 || whole('en') !== row.뜻) throw new Error(`결과 공고를 나눈 글이 대본과 다르다: ${row.말}`);
    out.push({ type: 'screen', id: 'result', view: 'result', lines: RESULT_PARTS.map((p, i) => ({ role: p.role, text: p.ko, meaning: p.en, meaningMn: mnOf(`result-${i + 1}`, p.ko) })) });
   } else if (row.글 === '내레이션') {
    const { 있는나라, 없는나라 } = row.나라갈래;
    out.push({ type: 'screen', id: 'inner', view: 'inner', byCountry: { yes: said('inner.yes', 있는나라), no: said('inner.no', 없는나라) }, countries: { yes: [...INNER_COUNTRIES.yes], no: [...INNER_COUNTRIES.no] } });
   } else if (row.글 === '단톡방') {
    const last = out.at(-1);
    if (last?.view === 'chat' && last.room.ko === row.방) last.messages.push(message(row));
    else { rooms += 1; out.push(chat(['chat-friends', 'chat-wrong', 'chat-reply'][rooms - 1], row.방, [message(row)])); }
    if (row.쓴사람 === '교수') out.push(choice());                       // 「문 교수의 답이 온 뒤」
   } else if (row.글 === '화면') {
    const counts = [...row.말.matchAll(/\d+/g)].map((m) => Number(m[0]));
    out.push({ type: 'screen', id: 'unread', view: 'unread', counts }, stage('delete'));   // 지문 「급히 「나에게서만 삭제」를 누르고」
   } else if (row.글 === '포스트잇') {
    out.push(stage('practice'), { type: 'screen', id: 'postit', view: 'postit', ...still('postit'), byDream: Object.fromEntries(Object.entries(DREAM_PARTS).map(([d, part]) => [d, said(`postit.${d}`, row.꿈판[part])])) });
   } else if (row.지문 && !row.글) out.push(...stageRow(row));
   else throw new Error(`모르는 대본 줄이다: ${JSON.stringify(row).slice(0, 120)}`);
  }
  return out;
 }

 const day = (n) => script.촬영일.find((d) => d.n === n);
 const scenes = SCENES.map(({ n, still: number, day: at }) => {
  const head = { n, id: `${EPISODE_ID}.${n}`, title: T(`scene-${n}.title`), place: T(`scene-${n}.place`), still: media(stillFile(number)) };
  if (n === 3) return { ...head, kind: 'audition', byDream: Object.fromEntries(Object.entries(DREAM_PARTS).map(([d, part]) => {
   const items = walk(day(at).꿈.판[part].줄, n, d);
   return [d, d === 'actor' ? [stage('actor-open'), ...items] : items];   // 배우 판은 첫 줄이 바로 정 실장의 말이라 곳을 알리는 한 줄을 앞에 둔다
  })) };
  if (n === 5) return { ...head, kind: 'review', goal: GOAL_LINE, candidates: script.처음보는대사.map((row) => {
   specs.set(row.id, { kind: 'unseen', text: row.말, spec: dramaSpecOf({ row, kind: 'unseen' }) });
   return { id: row.id, prompt: T(`${row.id}.prompt`), skill: row.능력, difficulty: row.난도, to: row.명세.to };
  }) };
  return { ...head, kind: 'story', items: walk(day(at).줄, n) };
 });

 const afterDot = (title) => String(title).split(' · ').at(-1);
 const heads = ['imo', 'senior', 'assistant', 'store', 'jiho', 'seoha', 'harin', 'jung', 'team', 'professor', ...팀값.map((t) => `leader-${t}`)];
 const reused = (role) => Object.entries(REUSED_SOUNDS).filter(([, s]) => s.role === role).sort((a, b) => a[1].at - b[1].at).map(([file]) => file);
 const lesson = {
  id: EPISODE_ID, tag: 'EP.02', kicker: 'Episode 02',
  title: T('title', afterDot(script.제목)), hero: T('hero'), logline: T('logline'), recap: T('recap'),
  goalLine: GOAL_LINE,
  speakers: Object.fromEntries(heads.map((h) => [h, { name: T(`speaker.${h}`), label: SPEAKER_LABELS[h] }])),
  reasks: Object.fromEntries(Object.entries(REASK_ROLES).map(([h, role]) => {
   const own = files.filter((f) => f.kind === 'reask' && f.role === role).map((f) => f.file);
   const sounds = own.length ? own : reused(role);
   return [h, script.되묻기[role].map((line, i) => ({ text: line, audio: media(sounds[i]) }))];
  })),
  coach: Object.fromEntries(Object.entries(COACH_VOICE).map(([k, v]) => [k, { text: v.text, audio: media(v.file) }])),
  scenes,
  card: { title: T('card.title', script.카드.제목), lines: script.카드.줄.map((line, i) => ({ text: line, to: T(`card.${['friend', 'senior', 'professor', 'elder'][i]}`) })) },
  next: { title: T('next.title', script.예고.제목.replace(' · ', ', ')), line: T('next.line', script.예고.한줄), image: null },
  assets: { poster: media(stillFile('05')), backdrop: media(BACKDROP.file) },
 };
 const reveals = Object.fromEntries(script.처음보는대사.map((row) => [row.id, { text: row.말, modelAudio: model(row.id) }]));

 const left = Object.keys(mn).filter((key) => !used.has(key));
 if (left.length) throw new Error(`쓰이지 않는 몽골어 짝이 남았다: ${left.join(', ')}`);
 return { lesson, reveals, specs };
}

/** 2화가 쓰는 모든 소리: 재생 사본 이름 → { source: 원천 파일 이름, text }. 재생 사본 도구와 빌드가 함께 쓴다. */
export function storySounds(script = ep02) {
 const out = new Map();
 for (const f of recordings(script)) out.set(f.file, { source: f.file, text: f.text });
 for (const [file, s] of Object.entries(REUSED_SOUNDS)) out.set(file, { source: s.source, text: script.되묻기[s.role][s.at] });
 for (const v of Object.values(COACH_VOICE)) out.set(v.file, { source: v.source, text: v.text });
 return out;
}
export default ep02;
