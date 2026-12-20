// 8화 「몇 시?」의 강의 원천(장 docs/오리진/판/261220-LIFE-seoul-drama-ep6-8-play.md의 「8화가 흐르는 차례」).
// 대본(experiences/drama/s1/ep08.mjs)을 고치지 않고 불러와 아홉 장면으로 엮는다. 이 모듈은 빌드(tools/build-drama-world.mjs --ep08)와 시험만 부르고
// 공개판에는 싣지 않는다. 화면은 빌드가 낸 world-lesson-s1e08.json만 받는다. 강의의 꼴은 story/lesson-shape.mjs의 checkStoryLesson이 정본이고,
// 대본의 줄을 강의의 줄로 바꾸는 손은 story-kit.mjs에 있다(6화부터 8화가 함께 쓴다).
//
//   여기서 정하는 것   사진 자리, 빈칸, 되묻는 사람, 내 객석의 자리, 되감기의 사진과 말
//   text-ep08.mjs    장면 이름과 곳, 지문을 줄인 자막, 처음 보는 대사의 상황 글, 카드 줄의 이름표
//   몽골어            content-ep08-mn.mjs의 [한국어, 몽골어] 짝
//   소리 이름          _src/recordings-ep08.mjs의 목록
//
// 꼭 지키는 것:
//   · 가족 이야기는 말하지 않고 지나갈 수 있다. 엄마에게 하는 말(aloud)은 누구에게도 판정하지 않고, 가족이 나오는 학생 줄(familySeat)은 넘길 수 있다.
//   · 무대 인사(7번 장면)에는 뜻과 통역 단추가 없다(noMeaning). 막이 내린 뒤의 줄부터 뜻이 돌아온다(gloss).
//   · 내 객석의 맨 앞 가운데 자리와 쿠키 「도착.」에는 설명하는 글을 붙이지 않는다.
// 대본 그대로 쓰지 않는 자리: 재촬영용 물음 벌, 선배 판(유나), 엄마 쪽지의 답하기, 나라마다의 음식(음식 사진을 만들지 않아 「그밖」의 판을 쓴다).
// 회 끝의 「내 객석」과 「8화 뒤」는 장의 차례대로 처음 보는 대사 다음으로 옮긴다(장면 9의 after).
import { 후보모음 } from '../../s1/ep02.mjs';
import ep05 from '../../s1/ep05.mjs';
import ep06 from '../../s1/ep06.mjs';
import ep07 from '../../s1/ep07.mjs';
import ep08 from '../../s1/ep08.mjs';
import { ARENA, THEATER } from '../../../seoul-arrival/data.mjs';
import { COACH_VOICE } from '../content.mjs';
import { EP08_MN } from '../content-ep08-mn.mjs';
import { ANSWER_KEYS, CHOICE_KEYS, REUSED_MODELS, REVIEW_SCENE, ROLE_FILES, SAY_IDS, SELF_IDS, TEAM_ROLES, TYPED_IDS, recordings, reusedFiles, shownLines, soundText } from './recordings-ep08.mjs';
import { IMO } from './recordings-ep07.mjs';
import { createKit, DREAM_OF, eachDream, eachTeam, media, SEATS, seatName, 자리채우기, 팀값 } from './story-kit.mjs';
import { SCRIPT_EN, TEXT } from './text-ep08.mjs';

export const EPISODE_ID = 's1e08';
/** 목표 줄(장의 「8화가 흐르는 차례」): 가족과 상관없는 첫 줄. 막힌 줄이 없으면 이 줄을 다시 한다. */
export const GOAL_LINE = 's1e08-1';

// 사진 원천(experiences/drama/s1/사진/ep08-<칸>.webp) → 재생 사본. 칸은 대본 「칸」의 번호이고, i와 a는 아이돌 문과 배우 문, 끝의 r과 n은 리벳과 녹틴이다.
export const STILLS = Object.freeze(['01', '02', '03', '04', '04b', '05', '06', '07', '07b', '08', '10', '11', '12', '12b', '12c', '12ci', '12ca', '12d-r', '12d-n',
 '13o-r', '13o-n', '13s', '13i-r', '13i-n', '13a-r', '13a-n', '13q', '14', '14b', '14c-r', '14c-n', '15', '15b', '16', '16b', '16c', '17']);
export const stillFile = (n) => `ep08-still-${n}.webp`;
export const stillSource = (n) => `ep08-${n}.webp`;
export const BACKDROP = Object.freeze({ file: 'ep08-backdrop.webp', from: '17' });
export const FACES = Object.freeze([]);
/** 서울행 「내 팬」의 객석 그림을 그대로 베낀다: [재생 사본 이름, 저장소 경로]. 불 꺼진 객석과, 그 자리에 얹는 사람들의 조각 한 장이다. */
export const PICTURES = Object.freeze([
 ['ep08-hall-idol.webp', 'experiences/seoul-arrival/assets/img/arena-base-bb94014c.webp'], ['ep08-seats-idol.webp', 'experiences/seoul-arrival/assets/img/arena-seats-a7661423.webp'],
 ['ep08-hall-actor.webp', 'experiences/seoul-arrival/assets/img/theater-base.webp'], ['ep08-seats-actor.webp', 'experiences/seoul-arrival/assets/img/theater-seats-4ad7da5e.webp'],
]);
/** 내 객석의 자리 수. 한 문에서 도움 없이 말할 수 있는 줄(장면의 학생 줄 열둘과 열셋, 다시 하기, 처음 보는 대사 둘)보다 넉넉하다. */
export const SEAT_COUNT = 24;
const pic = (n) => media(stillFile(n));
const ofTeam = (n) => eachTeam((team) => pic(`${n}-${team === 'rivet' ? 'r' : 'n'}`));
const face = (team, 자리) => media(`${seatName(team, 자리).pulse}.webp`);
const SCENE_STILLS = { 1: pic('01'), 2: pic('04'), 3: pic('06'), 4: pic('07'), 5: pic('10'), 6: pic('11'), 7: { idol: ofTeam('13o'), actor: pic('13s') }, 8: pic('14b'), 9: pic('01') };

/** 5화에서 고친 대사를 다시 말하는 줄(i5, a7)의 후보. 대본에도 같은 셋이 바깥 줄에 이어 붙어 있다. */
const OWN_LINES = 후보모음(ep05)['s1e05-a3'];

// 대사 카드의 빈칸(한 줄에 둘까지). 판정 명세의 핵심 말 가운데 그 줄에서 배우는 말만 고른다.
export const BLANKS = Object.freeze({
 's1e08-1': ['많았는지', '말씀드리러 왔습니다'], 's1e08-2': ['준비하느라', '빠졌습니다'], 's1e08-3': ['축제라서', '받지 않습니다'], 's1e08-4': ['유예래요', '써도 된대요'],
 's1e08-5': ['잘 지내는지', '먹었는지 묻습니다'], 's1e08-6': ['먹었냐고', '물을까요'], 's1e08-5-bap': ['먹었는지 묻습니다', '말이 달라집니다'], 's1e08-6-bap': ['교수님께도', '먹었냐고'],
 's1e08-i1': ['혼자 한 게 아니에요', '잡아 준 동기'], 's1e08-i2': ['말하지 않을게요', '바쁠 거예요'],
 's1e08-i3': ['되나 싶었어요', '서서인지'], 's1e08-i4': ['되나 싶었어요', '서서인지'], 's1e08-a3': ['되나 싶었어요', '있어서인지'], 's1e08-a4': ['되나 싶었어요', '있어서인지'],
 's1e08-7': ['맨 앞', '놓아 줘'], 's1e08-8': ['어머니 자리예요', '표도 있어요'],
 's1e08-i5': ['잘 몰라요', '그래서'], 's1e08-i5-c2': ['그래도', '어제보다'], 's1e08-i5-c3': ['그래서', '알게 돼요'],
 's1e08-a7': ['잘 몰라요', '그래서'], 's1e08-a7-c2': ['그래도', '어제보다'], 's1e08-a7-c3': ['그래서', '알게 돼요'],
 's1e08-i6': ['뻔했어요', '고마워요'], 's1e08-i7': ['할수록', '덕분이에요'], 's1e08-a5': ['뻔했어요', '감사해요'], 's1e08-a6': ['제가 고친 대사예요', '감사드려요'],
 's1e08-9': ['먹었냐고'],
});
const REASK_BY = {
 's1e08-1': 'office', 's1e08-2': 'office', 's1e08-3': 'office', 's1e08-4': 'chair', 's1e08-5': 'professor', 's1e08-6': 'professor', 's1e08-5-bap': 'professor', 's1e08-6-bap': 'professor',
 's1e08-i1': 'host', 's1e08-i2': 'host', 's1e08-i3': 'jung', 's1e08-a3': 'jung', 's1e08-7': 'harin', 's1e08-8': 'jiho',
 's1e08-i4': 'audience', 's1e08-i5': 'audience', 's1e08-i6': 'audience', 's1e08-i7': 'audience', 's1e08-a4': 'audience', 's1e08-a7': 'audience', 's1e08-a5': 'audience', 's1e08-a6': 'audience', 's1e08-9': 'mom',
};
const SPEAKER_LABELS = { office: 'Intl. Office', chair: 'President', professor: 'Prof. Moon', junior: 'Staff', senior: 'Taeo', host: 'Host', jung: 'Director Jung', harin: 'Harin', jiho: 'Jiho', audience: 'Audience', stage: 'Stage manager', mom: 'Mom', imo: 'Cook' };
const CARD_TAGS = ['reason', 'rule', 'pass', 'stage'];
// 자막에 적은 멤버 이름은 인물표의 이름과 같아야 한다. 멤버가 바뀌면 자막도 함께 고치게 한다.
const NAMED = [['hand-over.idol', '리더'], ['hand-over.actor', '상대역'], ['music', '막내'], ['four', '비주얼'], ['footsteps', '막내']];
/** 문자와 방을 보는 휴대폰의 시각(대본의 때). 적지 않으면 휴대폰의 바탕 시각이다. */
const CLOCK = Object.freeze({ 'note-mom-1': '21:30', 'note-mom-2': '18:20', 'room-hands': '23:40', 'room-shaking': '23:41', 'room-meal': '23:42', 's1e08-text-thanks': '23:43', 'room-lunch': '09:10', 'note-mom-3': '09:12', 'cookie': '13:05', 'call': '19:41' });
/** 되감기: 화마다 사진 하나와, 여섯 화의 짧은 대사. 글과 소리는 그 화의 강의에 나온 것 그대로다(소리의 글은 빌드가 녹음 기록과 견준다). */
const RECAP = Object.freeze([
 { still: 'taeo-still.webp', voice: ['imo', '태오야, 저 학생 아침도 못 먹은 얼굴이다. 가서 좀 챙겨라.', IMO.file] },
 { still: { idol: 'ep02-still-11-idol.webp', actor: 'ep02-still-11-actor.webp' } },
 { still: 'ep03-still-06.webp', voice: ['chair', '한 잔 더.', 'ep03-chair-02.mp3'] },
 { still: 'ep04-still-12.webp', voice: ['harin', '내일 늦지 마.', 'ep04-harin-05.mp3'] },
 { still: 'ep05-still-13.webp', voice: ['jung', '붙었어요. 조건이 하나 있어요. 가을 무대 인사 3분, 통역 없이.', 'ep05-jung-03.mp3'] },
 { still: { rivet: 'ep06-still-14-r.webp', noctin: 'ep06-still-14-n.webp' }, voice: ['partner', '서울, 어때요?', { rivet: 'ep06-partner-rivet-02.mp3', noctin: 'ep06-partner-noctin-02.mp3' }] },
 { still: 'ep07-still-14.webp', voice: ['harin', '밥 먹었어?', 'ep07-harin-01.mp3'] },
 { still: 'ep08-still-17.webp' },
]);
const eachMedia = (v) => (typeof v === 'string' ? media(v) : Object.fromEntries(Object.entries(v).map(([k, x]) => [k, eachMedia(x)])));

/** 대본과 몽골어 짝으로 강의 원천을 짓는다. 돌려주는 것: { lesson, reveals, specs }(content-ep05.mjs의 storySource와 같은 약속). */
export function storySource({ script = ep08, mn = EP08_MN, text = TEXT } = {}) {
 const headOf = (role) => { const head = ROLE_FILES[role]; if (!head) throw new Error(`파일 이름을 모르는 역: ${role}`); return head; };
 const sounds = recordings(script);
 // 리허설에서 맞춘 인사(i3, a3)를 무대에서 그대로 다시 한다(i4, a4). 모범 읽기 하나를 함께 쓴다.
 const modelFiles = { ...REUSED_MODELS, ...Object.fromEntries(sounds.flatMap((f) => f.also.map((id) => [id, f.file]))) };
 const kit = createKit({ script, mn, text, en: SCRIPT_EN, files: [...sounds, ...reusedFiles()], headOf, teamRoles: TEAM_ROLES, blanks: BLANKS, reaskBy: REASK_BY, modelFiles, goalLine: GOAL_LINE, soundText });
 const { T, caption, said, startsWith, actor, student, pieces, paper, unseen, reask } = kit;
 const stage = (id, more = {}) => ({ type: 'stage', id, ...more, caption: caption(id) });
 const setup = (n) => stage(`setup-${n}`, { setup: true });
 for (const [key, 자리] of NAMED) for (const team of 팀값) {
  const p = seatName(team, 자리), [ko, en] = text[`${key}.${team}`];
  if (!ko.includes(p.이름) || !en.includes(p.영어)) throw new Error(`자막의 멤버 이름이 인물표와 다르다: ${key}.${team} ${p.이름} ${p.영어}`);
 }

 // 대본의 줄을 차례대로 하나씩 받는 손. 기다리던 줄이 아니면 던지고, 끝에 남은 줄이 있어도 던진다. 문마다 갈리는 날은 dream을 준다.
 const shown = shownLines(script);
 function reader(n, dream = null, days = null) {
  const list = shown.filter((x) => x.scene === n && (!dream || x.dream === dream) && (!days || days.includes(x.day)));
  let i = 0;
  const pull = (what, ok) => {
   const row = list[i]?.line;
   if (!row || !ok(row, list[i])) throw new Error(`장면 ${n}의 ${i + 1}째 줄이 기다리던 것(${what})이 아니다: ${JSON.stringify(row ?? null).slice(0, 160)}`);
   i += 1;
   return row;
  };
  const starts = (row, head) => String(row.말 ?? '').startsWith(head);
  return {
   note: (head) => { const row = pull(`지문 ${head}`, (r) => !r.누가 && !r.글 && !r.조각); startsWith(row, head); return row; },
   says: (who, head = '') => pull(`${who} ${head}`, (r) => r.누가 === who && starts(r, head)),
   me: (id) => pull(`학생 ${id}`, (r) => r.누가 === '학생' && r.id === id),
   shows: (kind, head = '') => pull(`${kind} ${head}`, (r) => r.글 === kind && starts(r, head)),
   option: (key, who) => pull(`갈래 ${key} ${who}`, (r, x) => r.누가 === who && x.choice === key),
   answer: (key, who) => pull(`답 ${key} ${who}`, (r, x) => r.누가 === who && x.answer === key),
   piece: (id) => pull(`조각 ${id}`, (r) => r.조각 && r.id === id),
   skipModels: (ids) => { for (const id of ids) pull(`후보 ${id}`, (r) => r.id === id); },
   end: () => { if (i !== list.length) throw new Error(`장면 ${n}에 쓰지 않은 대본 줄이 남았다: ${JSON.stringify(list[i]?.line).slice(0, 160)}`); },
  };
 }
 const self = (row, more = {}) => { const id = SELF_IDS[row.말]; if (!id) throw new Error(`이름을 정하지 않은 내 말이다: ${row.말}`); return { ...kit.self(row, id), ...more }; };
 const mom = (row) => { if (row.가족 !== true) throw new Error(`가족의 말이 아니다: ${row.말}`); return actor(row, { phone: true, family: true }); };
 const { 방장면: 앞방 } = ep06.촬영일.find((d) => d.방장면) ?? {};
 if (!앞방) throw new Error('6화 방의 이름을 찾지 못했다');
 const names = kit.roomNames(앞방.방이름, '"Hello, Seoul" cast');
 /** 방의 글 하나. 대본에는 이름이 없어 여기서 정한다. 방 이름은 5화부터의 방과 같아야 한다. */
 const bubble = (row, id) => {
  if (row.방 !== 앞방.방이름.아이돌 || row.꿈판?.배우?.방 !== 앞방.방이름.배우) throw new Error(`다섯의 방이 아니다: ${row.방}`);
  return { type: 'screen', id, view: 'room', read: true, names, ...(CLOCK[id] ? { clock: CLOCK[id] } : {}), message: { kind: 'bubble', from: SEATS[row.쓴사람], ...said(id, row) } };
 };
 /** 엄마의 쪽지 하나. 답하는 자리도 고쳐 주는 자리도 두지 않는다. before는 그 문자에 먼저 있던 글이다. */
 const momNote = (id, when, before = []) => {
  const note = script.쪽지.find((x) => x.때.startsWith(when));
  if (!note) throw new Error(`엄마의 쪽지가 없다: ${when}`);
  return { type: 'screen', id, view: 'chat', kind: 'dm', ...(CLOCK[id] ? { clock: CLOCK[id] } : {}), room: T('room.mom'), messages: [...before, { from: 'mom', ...said(id, { 말: note.글, 뜻: note.뜻 }) }] };
 };

 function officeWindow() {
  const r = reader(1), out = [];
  r.note('10월 첫 주'); out.push(setup(1));
  out.push(actor(r.says('담당자', '네, 무슨')), student(r.me('s1e08-1')), actor(r.says('담당자', '아, 메일')), student(r.me('s1e08-2')));
  out.push(actor(r.says('담당자', '축제 무대요')), student(r.me('s1e08-3')), actor(r.says('담당자', '그럼 그때')), actor(r.says('담당자', '결석은')));
  r.note('학생이 출석 표를'); out.push(stage('nod'));
  // 7화 끝에 보낸 문자 옆의 표시가 바뀐다. 글은 7화 대본의 줄 그대로이고 문마다 다르다.
  r.note('며칠 뒤, 기숙사'); out.push(stage('read-mark', { still: pic('02') }));
  const sent = ep07.촬영일.flatMap((d) => d.줄 ?? []).find((l) => l.누가 === '나' && l.가족 && l.글로), status = r.shows('문자 상태', '읽음');
  if (!sent?.꿈판?.배우) throw new Error('7화 끝에 엄마에게 보낸 문자를 찾지 못했다');
  const mine = { from: 'me', ...said('sent-mom', sent), byDream: { idol: said('sent-mom', sent), actor: said('sent-mom.actor', sent.꿈판.배우) }, status: said('read', status) };
  out.push({ type: 'screen', id: 'mark', view: 'chat', kind: 'dm', room: T('room.mom'), messages: [mine] });
  r.note('10월 둘째 주'); out.push(stage('two-weeks'), momNote('note-mom-1', '촬영일 2'));
  const ticket = r.shows('표'), cut = (t) => { const part = (x) => x.split(' · '), ko = part(t.말), en = part(t.뜻); if (ko.length !== 4 || en.length !== 4) throw new Error(`공연장 표의 칸이 넷이 아니다: ${t.말}`); return ko.map((말, i) => ({ 말, 뜻: en[i] })); };
  const idol = cut(ticket.꿈판.아이돌), act = cut(ticket.꿈판.배우);
  for (const k of [1, 2, 3]) if (idol[k].말 !== act[k].말 || idol[k].뜻 !== act[k].뜻) throw new Error('공연장 표의 아래 칸이 문마다 다르다');
  out.push(paper('ticket', T('paper.ticket'), { title: { byDream: { idol: said('ticket.title.idol', idol[0]), actor: said('ticket.title.actor', act[0]) } }, lines: idol.slice(1) }));
  r.note('좌석표에서'); out.push(stage('seat-map', { still: pic('03') }));
  r.end();
  return out;
 }

 function postponed() {
  const r = reader(2), out = [];
  r.note('학생회관 게시판'); r.note('옆에서 회장이'); out.push(setup(2));
  const posted = script.촬영일.find((d) => d.n === 3).배경글.find((x) => x.자리 === '게시판');
  const [head, body] = pieces({ 말: posted.글, 뜻: posted.뜻 }, { headed: true, whole: true });
  out.push({ type: 'screen', id: 'board', view: 'notice', lines: [{ ...said('board.title', head), role: 'title' }, { ...said('board.body', body), role: 'body' }] });
  out.push(student(r.me('s1e08-4')));
  r.note('회장은 아무 말'); out.push(stage('no-word'));
  r.note('카페 문 앞'); out.push(stage('take-down', { still: pic('04b') }));
  r.note('카페 안'); out.push(stage('inside', { still: pic('05') }), actor(r.says('회장', '한 잔 더')));
  r.note('학생이 웃으며'); r.note('서하가 카페 장부'); out.push(stage('pour'));
  r.end();
  return out;
 }

 function presentation() {
  const r = reader(3), out = [];
  r.note('문 교수 수업'); out.push(setup(3));
  // 어머니가 전화로 무엇을 먼저 묻는지는 나라로 짐작하지 않고 묻는다. 대답은 이번 창에만 남는다.
  // 어머니 이야기를 하지 않기로 한 학생에게는 묻지 않고 앞의 판(how)으로 간다.
  const front = [r.says('교수', '다음 발표'), r.me('s1e08-5'), r.me('s1e08-6')], meal = [r.says('교수', '다음 발표'), r.me('s1e08-5-bap'), r.me('s1e08-6-bap')];
  for (const [list, 나라] of [[front, '없는나라'], [meal, '있는나라']]) if (list.some((x) => x.나라 !== 나라)) throw new Error('발표의 두 판이 대본의 나라 나눔과 다르다');
  // 어느 판을 말했는지가 곧 물음의 답이라, 두 판 모두 학습 기록에 남기지 않는다(판정만 받는다).
  const side = ([ask, one, two], tail) => [actor(ask, { id: `ask-present${tail}` }), student(one, { unrecorded: true }), student(two, { unrecorded: true })];
  out.push({ type: 'choice', id: 'mother', family: 'how', question: T('mother.question'), options: [
   { id: 'how', label: T('mother.how'), items: side(front, '') }, { id: 'meal', label: T('mother.meal'), items: side(meal, '-meal') }] });
  r.note('학생이 준비한'); out.push(stage('finish-talk'), actor(r.says('교수', '좋은 발표였어요')));
  r.note('앞줄의 몇 명이'); out.push(stage('laugh'));
  r.end();
  return out;
 }

 function entranceAndInterview() {
  const r = reader(4), out = [];
  r.note('가을 축제 날'); out.push(setup(4), actor(r.says('후배', '출연자시죠')));
  r.note('학생이 고개를'); out.push(stage('wristband', { still: pic('07b') }), actor(r.says('선배', '신입생, 오늘은')));
  r.note('학생이 웃으며'); out.push(stage('wave'));
  r.note('라디오 부스'); out.push(stage('booth', { still: pic('08') }), actor(r.says('진행자', '오늘 무대 순서는')), actor(r.says('진행자', '새 멤버에')));
  // 「혼자 해낸 거죠?」의 갈림(대본 갈림): 받아 적은 글에 명세의 낱말이 있으면 분명한 답이고, 없으면 한 번 되묻고, 그래도 없으면 두 답에서 고른다.
  const answer = r.me('s1e08-i1'), again = r.answer('again', '진행자'), [friend, alone] = ANSWER_KEYS.map((key) => r.answer(key, '나')), end = r.answer('end', '진행자');
  const sure = answer.명세.keys.filter((k) => ['혼자 한 게 아니에요', '잡아 준 동기'].includes(k.word)).flatMap((k) => [k.word, ...k.alts]);
  if (sure.length < 4) throw new Error('인터뷰에서 분명한 답을 가를 낱말을 명세에서 찾지 못했다');
  const voice = (row) => { const { type: _t, id: _i, ...v } = actor(row); return v; };
  out.push(student(answer, { branch: { any: sure, again: voice(again), options: [{ id: 'friend', items: [self(friend)] }, { id: 'alone', items: [self(alone), actor(end)] }] } }));
  // 혼자 했다고 고른 학생에게는 동기의 이름을 묻지 않고, 순서지에도 「함께한 사람」 줄이 없다.
  const unless = { of: 's1e08-i1', is: 'alone' };
  out.push({ ...actor(r.says('진행자', '그 동기가')), unless }, { ...student(r.me('s1e08-i2')), unless }, { ...actor(r.says('진행자', '…그럼 이렇게')), unless });
  const [ko, en] = text['sheet.performer'];
  out.push({ ...paper('sheet', T('paper.sheet'), { lines: [{ 말: ko, 뜻: en }, r.shows('방송 순서지', '함께한 사람')] }), unless });
  r.note('빨간 불이'); out.push(stage('red-off'));
  r.end();
  return out;
 }

 function inOneTake() {
  const out = [setup(5)], both = ['idol', 'actor'].map((dream) => {
   const r = reader(5, dream), ask = r.says('정실장', '상영 끝나고'), mine = r.me(dream === 'idol' ? 's1e08-i3' : 's1e08-a3'), more = r.says('나', '한 번만'), done = r.says('정실장', '…됐어요');
   r.note('화면 구석의 숫자는'); r.end();
   return { ask, mine, more, done };
  });
  const [idol, act] = both;
  for (const k of ['ask', 'more', 'done']) if (idol[k].말 !== act[k].말) throw new Error(`리허설의 공통 줄이 문마다 다르다: ${idol[k].말}`);
  out.push(actor(idol.ask), student(idol.mine, { take: true, only: 'idol' }), student(act.mine, { take: true, only: 'actor' }), self(idol.more, { count: 1 }), actor(idol.done));
  return out;
 }

 function frontRowCenter() {
  const r = reader(6), out = [];
  r.note('리허설이 끝난'); out.push(setup(6), momNote('note-mom-2', '촬영일 8'));
  r.note('학생이 답장 칸에'); r.note('무전기와 헤드셋'); out.push(stage('no-answer'), actor(r.says('하린', '오늘은 내가')));
  r.note('고르는 순간');
  const { 물음, 갈래 } = script.고르기;
  out.push({ type: 'choice', id: 'choice', question: T('choice.question', 물음), options: CHOICE_KEYS.map((key, i) => ({
   id: key, label: T(`choice.${key}`, 갈래[i].고름), items: [self(r.option(key, '나')), actor(r.option(key, '하린'))],
  })) });
  out.push(student(r.me('s1e08-7')));
  r.note('학생이 엄마에게'); out.push(stage('video-call'), actor(r.says('하린', '…나 무대 뒤가')));
  r.note('객석. 하린이'); out.push(stage('front-row', { still: pic('12') }));
  out.push(actor(r.says('지호', '규정상')), student(r.me('s1e08-8')), actor(r.says('지호', '…표가')), actor(r.says('하린', '소리는')));
  r.note('하린이 휴대폰을'); out.push(stage('cover', { still: pic('12b') }));
  r.note('막이 오르기 전'); out.push(stage('curtain', { still: pic('12c') }), actor(r.says('다른팀리더', '안녕하세요')));
  // 마이크에 테이프를 감는 리더(아이돌 문)와 큐카드를 건네는 상대역(배우 문): 문에 따라 사람까지 바뀐다.
  r.note('{리더}의 손이'); out.push(stage('hand-over', { still: { idol: pic('12ci'), actor: pic('12ca') } }));
  const { 꿈판, ...line } = r.says('리더', '오늘 객석에');
  if (꿈판?.배우?.누가 !== '상대역') throw new Error('배우 문의 큐카드 줄이 상대역의 말이 아니다');
  out.push(actor({ ...line, 문: '아이돌' }), actor({ ...꿈판.배우, 문: '배우' }));
  r.note('다섯 손이'); out.push(stage('hands', { still: ofTeam('12d') }), actor(r.says('하린', '스탠바이')));
  r.end();
  return out;
 }

 function onStage() {
  const out = [setup(7)];
  for (const dream of ['idol', 'actor']) {
   const r = reader(7, dream, [9]), only = { only: dream }, tail = dream === 'idol' ? '' : '-actor';
   const put = (item) => out.push({ ...item, ...only });
   // 두 문의 글이 같은 줄(「서울, 어때요?」)과 두 번 나오는 환호는 소리가 하나라 줄 이름만 가른다.
   const says = (who, head, id) => { const item = actor(r.says(who, head)); put(id ? { ...item, id } : item); };
   const own = (row) => put(student(row, { pick: T('pick-own'), options: OWN_LINES, slot: 'ownLine', take: true }));
   r.note('막이 오른다');
   if (dream === 'idol') {
    r.note('음악이 시작된다'); put(stage('music'));
    r.note('눈이 맞는다'); put(stage('four'));
    r.note('노래가 끝난다'); put(stage('song-ends', { still: pic('13s') }));
    r.note('상영이 끝나고'); put(stage('lineup-idol', { still: ofTeam('13i') }));
    says('리더', '다 같이'); put(self(r.says('나', '안녕하세요'))); says('관객', '{팀}!', 'cheer-team');
    says('리더', '리더 '); says('비주얼', '{비주얼}'); says('상대역', '{상대역}'); says('막내', '막내 '); says('리더', '그리고 우리 다섯');
    put(student(r.me('s1e08-i4'), { take: true })); says('상대역', '서울, 어때요?', 'ask-seoul'); own(r.me('s1e08-i5'));
    says('리더', '자, 이제'); says('리더', '첫 번째'); put(student(r.me('s1e08-i6'))); says('막내', '저도요!');
    says('리더', '두 번째'); put(student(r.me('s1e08-i7')));
    put({ ...actor(r.says('관객', '{이름}!')), still: pic('13q') }); says('관객', '{팀}!', 'cheer-team-again');
    r.note('통역 없이 3분'); put(stage('curtain-falls-idol', { still: ofTeam('13i') }));
   } else {
    r.note('상영이 끝나고'); put(stage('lineup-actor', { still: ofTeam('13a') }));
    says('리더', '다 같이', `greet${tail}`); put(self(r.says('나', '안녕하세요')));
    says('리더', '{리더}입니다'); says('비주얼', '{비주얼}'); says('상대역', '주원 역을'); says('막내', '{막내}'); says('리더', '그리고 우리 주연');
    put(student(r.me('s1e08-a4'), { take: true })); says('상대역', '서울, 어때요?', `ask-seoul${tail}`); own(r.me('s1e08-a7'));
    says('리더', '자, 이제'); says('리더', '첫 번째'); put(student(r.me('s1e08-a5'))); says('리더', '다음은');
    says('관객', '방금 인사하면서'); put(student(r.me('s1e08-a6')));
    r.note('객석이 박수를'); put(stage('curtain-falls-actor'));
   }
   r.end();
  }
  // 막이 내린 뒤(촬영일 10). 여기서부터는 무대가 아니므로 뜻이 돌아온다.
  const r = reader(7, null, [10]), gloss = (item) => out.push({ ...item, gloss: true });
  r.note('막이 내린다'); gloss(actor(r.says('무대감독', '잘했어')));
  r.note('무대 뒤 계단'); out.push(stage('stairs', { still: pic('14') }));
  const call = r.shows('통화 화면'), [who, time] = [text['room.mom'], text['call.time']];
  if (call.말 !== `${who[0]} · ${time[0]}` || call.뜻 !== `${who[1]} · ${time[1]}`) throw new Error(`통화 화면의 글이 대본과 다르다: ${call.말}`);
  out.push({ type: 'screen', id: 'call', view: 'call', caller: T('room.mom'), clock: CLOCK.call, from: 47, time: T('call.time'), still: pic('14b') });
  r.note('휴대폰 저쪽에서'); out.push(stage('applause')); gloss(mom(r.says('엄마', '…밥')));
  r.note('화면이 그대로');
  r.end();
  return out;
 }

 function eatTogether() {
  const r = reader(8), out = [setup(8)];
  const mine = r.says('나', '아니. 엄마는');
  out.push(kit.aloud(mine, SAY_IDS[mine.말]), mom(r.says('엄마', '…아니')));
  r.note('계단 위에서'); out.push(stage('footsteps', { still: ofTeam('14c') }), actor(r.says('막내', '여기 있었네')), actor(r.says('비주얼', '찾았네')), actor(r.says('리더', '밥 먹으러')), actor(r.says('리더', '…어머니셔')));
  r.note('넷이 화면에'); out.push(stage('bow'));
  r.note('그날 밤, 문 닫은'); r.note('음악을 빼고'); out.push(stage('cafeteria', { still: pic('15') }), actor(r.says('이모', '어머니, 식사')));
  // 엄마가 우리말로 되묻는 자리: 우리말은 소리 없이 화면 언어의 글로만 전한다.
  const asks = r.says('엄마'); if (asks.우리말 !== true || asks.말) throw new Error('엄마가 우리말로 묻는 줄이 아니다');
  out.push(stage('mom-asks'), student(r.me('s1e08-9')), mom(r.says('엄마', '아니요')));
  r.note('이모가 밥상을'); out.push(stage('table', { still: pic('15b') }));
  const taste = r.says('이모', '낮에 한번'); out.push(actor({ 누가: '이모', ...taste.나라판.그밖 }));
  r.note('화면에서 엄마의 손이'); out.push(stage('eat-together'), actor(r.says('이모', '한국엔')));
  r.note('내가 이모의 말을'); out.push(stage('pass-on'), mom(r.says('엄마', '방학에')));
  r.note('수저 소리와'); out.push(stage('spoons'));
  r.note('그날 밤, 기숙사 방문'); out.push(stage('door-note', { still: pic('16') }));
  const note = r.shows('포스트잇'); out.push({ type: 'screen', id: 'postit', view: 'postit', byDream: Object.fromEntries(Object.entries(DREAM_OF).map(([part, dream]) => [dream, said(`postit.${dream}`, note.꿈판[part])])) });
  r.note('책상 서랍'); out.push(stage('drawer', { still: pic('16b') }));
  r.note('책상 위 휴대폰이'); out.push(stage('group-photo', { still: ofTeam('12d') }));
  out.push(bubble(r.shows('단톡방', '하린이'), 'room-hands'), bubble(r.shows('단톡방', '다들 수고'), 'room-shaking'), bubble(r.shows('단톡방', '수고했어.'), 'room-meal'));
  const thanks = r.shows('단톡방', '네, 잘'); if (thanks.쓴사람 !== '학생') throw new Error('방에 쓰는 내 글이 아니다');
  const id = TYPED_IDS[thanks.말]; out.push(kit.typed({ ...thanks, 꿈판: null, 판정: false, 글로: true }, id, 'room', { names, clock: CLOCK[id] }));
  // 회 끝의 내 객석과 8화 뒤 보상은 처음 보는 대사 다음에 보인다(장면 9의 after).
  r.note('회 끝, 내 객석'); r.piece('s1e08-after');
  r.note('다음 날 아침'); out.push(stage('next-morning', { still: pic('16c') }), bubble(r.shows('단톡방', '오늘 점심'), 'room-lunch'));
  r.note('이어서 엄마의'); out.push(momNote('note-mom-3', '촬영일 12'));
  r.end();
  return out;
 }

 /** 처음 보는 대사 다음의 차례: 내 객석 → 문마다의 보상 → 되감기 → 쿠키. */
 function afterReview() {
  const hall = (dream, data, sit, reserved) => {
   const friends = new Set(data.friends), seats = data.seats.filter((_, i) => !friends.has(i)).slice(0, SEAT_COUNT);
   if (seats.length !== SEAT_COUNT) throw new Error(`객석의 자리가 ${SEAT_COUNT}개가 안 된다: ${dream}`);
   return { base: media(`ep08-hall-${dream}.webp`), people: media(`ep08-seats-${dream}.webp`), w: data.w, h: data.h, sit, reserved, seats };
  };
  const voice = ([who, words, file], n) => {
   const [head] = [who], line = said(`recap-${n}`, { 말: words, 뜻: text[`recap-${n}`][1] });
   if (text[`recap-${n}`][0] !== words) throw new Error(`되감기의 글이 화면 글과 다르다: ${words}`);
   return typeof file === 'string' ? { speaker: head, ...line, audio: media(file) } : { byTeam: eachTeam((team) => ({ speaker: `${head}-${team}`, ...line, audio: media(file[team]) })) };
  };
  return [
   // 아이돌 문은 응원봉이 켜지는 공연장, 배우 문은 한 사람씩 앉는 상영관. 맨 앞 가운데(reserved)는 엄마에게 답하거나 넘긴 뒤에 켜진다.
   { type: 'screen', id: 'seats', view: 'seats', total: SEAT_COUNT, halls: { idol: hall('idol', ARENA, false, [470, 1330, 210]), actor: hall('actor', THEATER, true, THEATER.hole) } },
   { type: 'screen', id: 's1e08-after', view: 'reward' },
   { type: 'screen', id: 'recap', view: 'recap', frames: RECAP.map((f, i) => ({ ep: i + 1, still: eachMedia(f.still), ...(f.voice ? { voice: voice(f.voice, i + 1) } : {}) })) },
   { ...momNote('cookie', '쿠키'), still: null },
  ];
 }

 const builders = { 1: officeWindow, 2: postponed, 3: presentation, 4: entranceAndInterview, 5: inOneTake, 6: frontRowCenter, 7: onStage, 8: eatTogether };
 const scenes = Array.from({ length: REVIEW_SCENE }, (_, i) => i + 1).map((n) => {
  const head = { n, id: `${EPISODE_ID}.${n}`, title: T(`scene-${n}.title`), place: T(`scene-${n}.place`), still: SCENE_STILLS[n] };
  // 처음 보는 대사 가운데 가족을 말해야 하는 문항(고향의 명절)은 가족 이야기를 넘긴 학생에게 내지 않는다.
  if (n === REVIEW_SCENE) return { ...head, kind: 'review', goal: GOAL_LINE, candidates: script.처음보는대사.map((row) => ({ ...unseen(row), ...(row.id === 's1e08-t3' ? { family: true } : {}) })), after: afterReview() };
  return { ...head, kind: 'story', ...(n === 7 ? { noMeaning: true } : {}), items: builders[n]() };
 });

 const part = script.부분?.뒤, afterDot = (title) => String(title).split(' · ').at(-1);
 if (!part || !script.부분.앞.촬영일.includes(10) || part.촬영일[0] !== 11 || afterDot(script.제목) !== script.부분.앞.제목) throw new Error('대본의 부분 나눔이 8번 장면 앞이 아니다');
 const teamHeads = Object.fromEntries(Object.entries({ ...SEATS, 다른팀리더: 'other' }).flatMap(([자리, seat]) => 팀값.map((team) => {
  const p = seatName(team, 자리);
  return [`${seat}-${team}`, { name: T(`member.${team}.${seat}`, p.이름, p.영어), label: p.영어 }];
 })));
 const { 되묻기 } = script, OWN_TONGUE = '(우리말, 소리 없이 글로) ';
 const reasks = {
  ...Object.fromEntries([['office', '담당자'], ['chair', '회장'], ['professor', '교수'], ['host', '진행자'], ['jung', '정실장'], ['harin', '하린'], ['jiho', '지호'], ['audience', '관객']].map(([head, role]) => [head, reask(head, 되묻기[role])])),
  // 엄마의 되묻기는 우리말이다. 한국어 소리를 내지 않고 화면 언어의 글(own)로만 보인다.
  mom: 되묻기.엄마.map((line, i) => { if (!line.startsWith(OWN_TONGUE)) throw new Error(`엄마의 되묻기가 우리말이 아니다: ${line}`); const own = T(`mom-again-${i + 1}`, line.slice(OWN_TONGUE.length)); return { text: own.ko, own, speaker: 'mom' }; }),
 };
 const { 가족안내 } = script;
 if (가족안내?.단추?.join() !== '볼게요,넘어갈게요') throw new Error(`가족안내의 단추가 대본과 다르다: ${가족안내?.단추}`);
 if (script.카드.줄.length !== CARD_TAGS.length) throw new Error(`카드 줄이 ${CARD_TAGS.length}줄이 아니다: ${script.카드.줄.length}`);
 const lesson = {
  id: EPISODE_ID, tag: 'EP.08', kicker: 'Episode 08',
  title: T('title', afterDot(script.제목)), hero: T('hero'), logline: T('logline'), recap: T('recap', script.지난회),
  goalLine: GOAL_LINE,
  family: { notice: T('family.notice', 가족안내.말) },
  speakers: { ...Object.fromEntries(Object.entries(SPEAKER_LABELS).map(([who, label]) => [who, { name: T(`speaker.${who}`), label }])), ...teamHeads },
  members: eachTeam((team) => Object.fromEntries(Object.entries(SEATS).map(([자리, seat]) => [seat, { name: teamHeads[`${seat}-${team}`].name, face: face(team, 자리) }]))),
  reasks,
  coach: Object.fromEntries(Object.entries(COACH_VOICE).map(([k, v]) => [k, { text: v.text, audio: media(v.file) }])),
  parts: [{ from: 8, title: T('part-2.title', part.제목), last: T('part-2.last', part.지난회), goal: T('part-2.goal', part.목표) }],
  scenes,
  card: { title: T('card.title', script.카드.제목), lines: script.카드.줄.map((line, i) => {
   const t = T(`card.line-${i + 1}`, line);
   return { text: t.ko, meaning: t.en, meaningMn: t.mn, to: T(`card.${CARD_TAGS[i]}`) };
  }) },
  // 시즌의 끝이라 다음 화 예고가 없다(대본 예고의 「8화에는 띄우지 않는다」).
  next: null,
  assets: { poster: ofTeam('12d'), backdrop: media(BACKDROP.file), wrap: pic('17') },
 };
 const reveals = kit.reveals();
 kit.finish();
 return { lesson, reveals, specs: kit.specs };
}

/** 8화가 쓰는 모든 소리: 재생 사본 이름 → { source: 원천 파일 이름, text, from?, sha256? }(content-ep07.mjs의 storySounds와 같은 약속). */
export function storySounds(script = ep08) {
 const out = new Map();
 for (const f of recordings(script)) out.set(f.file, { source: f.file, text: f.text });
 for (const f of reusedFiles()) out.set(f.file, { source: f.file, text: f.text });
 Object.values(REUSED_MODELS).forEach((file, i) => out.set(file, { source: file, text: OWN_LINES[i % OWN_LINES.length].말 }));
 for (const { voice } of RECAP) if (voice) for (const file of typeof voice[2] === 'string' ? [voice[2]] : Object.values(voice[2])) out.set(file, file === IMO.file ? { source: IMO.file, text: voice[1], from: IMO.source, sha256: IMO.sha256 } : { source: file, text: voice[1] });
 for (const v of Object.values(COACH_VOICE)) out.set(v.file, { source: v.source, text: v.text });
 return out;
}
export { 자리채우기 };
export default ep08;
