// 7화 「합격자」의 강의 원천(장 docs/오리진/판/261220-LIFE-seoul-drama-ep6-8-play.md의 「7화가 흐르는 차례」).
// 대본(experiences/drama/s1/ep07.mjs)을 고치지 않고 불러와 여덟 장면으로 엮는다. 이 모듈은 빌드(tools/build-drama-world.mjs --ep07)와 시험만 부르고
// 공개판에는 싣지 않는다. 화면은 빌드가 낸 world-lesson-s1e07.json만 받는다. 강의의 꼴은 story/lesson-shape.mjs의 checkStoryLesson이 정본이고,
// 대본의 줄을 강의의 줄로 바꾸는 손은 story-kit.mjs에 있다(6화부터 8화가 함께 쓴다).
//
//   여기서 정하는 것   사진 자리, 빈칸, 되묻는 사람, 종이로 보일 글
//   text-ep07.mjs    장면 이름과 곳, 지문을 줄인 자막, 처음 보는 대사의 상황 글, 카드 줄의 이름표
//   몽골어            content-ep07-mn.mjs의 [한국어, 몽골어] 짝
//   소리 이름          _src/recordings-ep07.mjs의 목록
//
// 꼭 지키는 것:
//   · 7번 장면의 「다시 듣기」(view:'again'). 1화 앞 식당에서 이모가 한 그 소리 파일을 그대로 다시 틀고, 이번에는 자막이 뜬다. 설명하는 글을 붙이지 않는다.
//   · 엄마의 쪽지에는 답하는 자리도, 고쳐 주는 자리도 없다. 엄마에게 쓰는 문자는 판정이 없고 보내지 않고 넘어갈 수 있다.
//   · 하린의 「…그게 그 말이야, 바보야.」에는 자막을 먼저 띄우지 않는다(대본 자막:false). 들은 뒤에 눌러서 볼 수 있다.
// 대본 그대로 쓰지 않는 자리: 대본 리딩(촬영일 1), 장면 밖 감독의 말, 선배 판(유나). 앞 화들과 같다.
import { 후보모음 } from '../../s1/ep02.mjs';
import ep05 from '../../s1/ep05.mjs';
import ep06 from '../../s1/ep06.mjs';
import ep07 from '../../s1/ep07.mjs';
import { COACH_VOICE } from '../content.mjs';
import { EP07_MN } from '../content-ep07-mn.mjs';
import { CHOICE_KEYS, IMO, REUSED_MODELS, REVIEW_SCENE, ROLE_FILES, SELF_IDS, TEAM_ROLES, TYPED_IDS, recordings, reusedFiles, shownLines } from './recordings-ep07.mjs';
import { createKit, DREAM_OF, eachDream, eachTeam, media, SEATS, seatName, 팀값 } from './story-kit.mjs';
import { SCRIPT_EN, TEXT } from './text-ep07.mjs';

export const EPISODE_ID = 's1e07';
/** 목표 줄(장의 「7화가 흐르는 차례」): 누구 탓도 하지 않고 까닭을 붙여 사정을 말하는 줄. */
export const GOAL_LINE = 's1e07-2';

// 사진 원천(experiences/drama/s1/사진/ep07-<칸>.webp) → 재생 사본. 칸은 대본 「칸」의 번호이고, i와 a는 아이돌 문과 배우 문, 끝의 r과 n은 리벳과 녹틴이다.
// b와 c가 붙은 칸은 같은 자리의 다른 순간이다. 다섯이 연습하는 사진은 6화의 첫 연습을, 다시 듣기의 사진은 1화 학생 식당을 그대로 쓴다.
export const STILLS = Object.freeze(['01', '02', '03', '04', '05', '06-r', '06-n', '06b-r', '06b-n', '06c-r', '06c-n', '07', '08', '08b', '09', '10-r', '10-n', '10b', '10b-r', '10b-n', '11', '11b', '11c', '12', '13', '13b',
 '14', '14b', '14c', '15', '15b', '16']);
export const stillFile = (n) => `ep07-still-${n}.webp`;
export const stillSource = (n) => `ep07-${n}.webp`;
export const BACKDROP = Object.freeze({ file: 'ep07-backdrop.webp', from: '14' });
export const FACES = Object.freeze([]);
/** 앞 화가 낸 재생 사본을 그대로 쓰는 사진. */
export const REUSED_STILLS = Object.freeze({ day1: 'taeo-still.webp', practice: (dream, team) => `ep06-still-01${dream === 'idol' ? 'i' : 'a'}-${team === 'rivet' ? 'r' : 'n'}.webp` });
const pic = (n) => media(stillFile(n));
const ofTeam = (n) => eachTeam((team) => pic(`${n}-${team === 'rivet' ? 'r' : 'n'}`));
const practice = eachDream((dream) => eachTeam((team) => media(REUSED_STILLS.practice(dream, team))));
const face = (team, 자리) => media(`${seatName(team, 자리).pulse}.webp`);
/** 장면을 열 때 깔리는 사진. 마지막 장면은 목표 줄을 하던 교수 연구실이다. */
const SCENE_STILLS = { 1: pic('01'), 2: pic('04'), 3: ofTeam('06'), 4: pic('08'), 5: ofTeam('10'), 6: pic('13'), 7: pic('15'), 8: pic('09') };

/** 5화에서 고친 대사를 다시 말하는 줄(a5)의 후보. 대본에는 「슬롯」으로만 적혀 있고 글과 명세는 5화 최종 심사의 후보 셋이다. */
const OWN_LINES = 후보모음(ep05)['s1e05-a3'];

// 대사 카드의 빈칸(한 줄에 둘까지). 판정 명세의 핵심 말 가운데 그 줄에서 배우는 말만 고른다.
export const BLANKS = Object.freeze({
 's1e07-i1': ['안녕하십니까', '신인입니다'], 's1e07-i2': ['배우고 있습니다', '온대요'], 's1e07-a3': ['바뀌는 바람에', '겹쳤습니다'], 's1e07-a4': ['끝난 뒤', '찍으면 어떨까요'],
 's1e07-a5': ['잘 몰라요', '그래서'], 's1e07-a5-c2': ['그래도', '어제보다'], 's1e07-a5-c3': ['그래서', '알게 돼요'],
 's1e07-2': ['연습하느라', '빠졌어요'], 's1e07-3': ['죄송합니다', '할 수 있는 게 있을까요'], 's1e07-4': ['금요일까지', '내겠습니다'],
 's1e07-5': ['처음 써 봐서요', '쓰면 될까요'], 's1e07-6': ['내러 왔습니다'], 's1e07-7': ['밥만 물어봐', '괜찮냐고는'], 's1e07-8': ['미안', '안 물어봤어'],
});
const partners = eachTeam((team) => `partner-${team}`);
const REASK_BY = {
 's1e07-i1': 'festival', 's1e07-i2': 'festival', 's1e07-a3': 'jung', 's1e07-a4': 'jung', 's1e07-a5': partners,
 's1e07-2': 'professor', 's1e07-3': 'professor', 's1e07-4': 'professor', 's1e07-5': 'seoha', 's1e07-6': 'professor', 's1e07-7': 'harin', 's1e07-8': 'harin',
};
const SPEAKER_LABELS = { jung: 'Director Jung', festival: 'Festival chair', professor: 'Prof. Moon', seoha: 'Seoha', harin: 'Harin', imo: 'Cook', mom: 'Mom' };
const CARD_TAGS = ['formal', 'change', 'reason', 'sorry'];
// 자막에 적은 멤버 이름은 인물표의 이름과 같아야 한다. 멤버가 바뀌면 자막도 함께 고치게 한다.
const NAMED = [['setup-3', '막내'], ['count', '비주얼'], ['setup-5', '막내'], ['setup-5', '리더'], ['setup-5', '비주얼'], ['script-back', '비주얼']];
/** 방과 문자를 보는 휴대폰의 시각(대본의 때). 적지 않으면 휴대폰의 바탕 시각이다. */
const CLOCK = Object.freeze({ 'text-professor': '11:40', 'note-mom': '17:20', 's1e07-r1': '19:10', 's1e07-text-ate': '23:20', 's1e07-text-mom': '00:15' });

/** 대본과 몽골어 짝으로 강의 원천을 짓는다. 돌려주는 것: { lesson, reveals, specs }(content-ep05.mjs의 storySource와 같은 약속). */
export function storySource({ script = ep07, mn = EP07_MN, text = TEXT } = {}) {
 const headOf = (role) => { const head = ROLE_FILES[role]; if (!head) throw new Error(`파일 이름을 모르는 역: ${role}`); return head; };
 const kit = createKit({ script, mn, text, en: SCRIPT_EN, files: [...recordings(script), ...reusedFiles()], headOf, teamRoles: TEAM_ROLES, blanks: BLANKS, reaskBy: REASK_BY, modelFiles: REUSED_MODELS, goalLine: GOAL_LINE });
 const { T, caption, said, startsWith, actor, student, pieces, paper, unseen, reask } = kit;
 const stage = (id, more = {}) => ({ type: 'stage', id, ...more, caption: caption(id) });
 const setup = (n) => stage(`setup-${n}`, { setup: true });
 for (const [key, 자리] of NAMED) for (const team of 팀값) {
  const p = seatName(team, 자리), [ko, en] = text[`${key}.${team}`];
  if (!ko.includes(p.이름) || !en.includes(p.영어)) throw new Error(`자막의 멤버 이름이 인물표와 다르다: ${key}.${team} ${p.이름} ${p.영어}`);
 }

 // 대본의 줄을 차례대로 하나씩 받는 손. 기다리던 줄이 아니면 던지고, 끝에 남은 줄이 있어도 던진다.
 const shown = shownLines(script);
 function reader(n) {
  const list = shown.filter((x) => x.scene === n);
  let i = 0;
  const pull = (what, ok) => {
   const row = list[i]?.line;
   if (!row || !ok(row, list[i])) throw new Error(`장면 ${n}의 ${i + 1}째 줄이 기다리던 것(${what})이 아니다: ${JSON.stringify(row ?? null).slice(0, 160)}`);
   i += 1;
   return row;
  };
  const starts = (row, head) => String(row.말 ?? '').startsWith(head);
  return {
   note: (head) => { const row = pull(`지문 ${head}`, (r) => !r.누가 && !r.글); startsWith(row, head); return row; },
   says: (who, head = '') => pull(`${who} ${head}`, (r) => r.누가 === who && starts(r, head)),
   me: (id) => pull(`학생 ${id}`, (r) => r.누가 === '학생' && r.id === id),
   shows: (kind, head = '') => pull(`${kind} ${head}`, (r) => r.글 === kind && starts(r, head)),
   option: (key, who) => pull(`갈래 ${key} ${who}`, (r, x) => r.누가 === who && x.choice === key),
   end: () => { if (i !== list.length) throw new Error(`장면 ${n}에 쓰지 않은 대본 줄이 남았다: ${JSON.stringify(list[i]?.line).slice(0, 160)}`); },
  };
 }
 const self = (row, more = {}) => { const id = SELF_IDS[row.말]; if (!id) throw new Error(`이름을 정하지 않은 내 말이다: ${row.말}`); return { ...kit.self(row, id), ...more }; };
 const typed = (row, where, more = {}) => { const id = TYPED_IDS[row.말]; if (!id) throw new Error(`이름을 정하지 않은 내 글이다: ${row.말}`); return kit.typed(row, id, where, { ...(where === 'room' ? { names } : {}), ...(CLOCK[id] ? { clock: CLOCK[id] } : {}), ...more }); };
 const phone = (row) => { if (row.전화 !== true) throw new Error(`전화 너머의 말이 아니다: ${row.말}`); return actor(row, { phone: true }); };
 // 5화부터 이어지는 방. 저장하지 않고 보기만 한다. 방 이름은 6화의 방 그대로다.
 const { 방장면: 앞방 } = ep06.촬영일.find((d) => d.방장면) ?? {};
 if (!앞방) throw new Error('6화 방의 이름을 찾지 못했다');
 const names = kit.roomNames(앞방.방이름, '"Hello, Seoul" cast');
 // 그 방과 그 문자에 먼저 와 있던 글: 글로 보내는 말을 열 때 빈 화면이 아니라 이어지던 대화가 보인다.
 let fromVisual = null, fromMom = null;
 const bubble = (row) => ({ type: 'screen', id: row.id, view: 'room', read: true, names, ...(CLOCK[row.id] ? { clock: CLOCK[row.id] } : {}), message: kit.roomMessage(row) });

 function callAndDinner() {
  const r = reader(1), out = [];
  r.note('첫 촬영 다음 날 아침'); out.push(setup(1));
  out.push(phone(r.says('정실장', '어제 축제')), phone(r.says('정실장', '다음 주 저녁')));
  out.push(stage('send-table'), paper('timetable', T('paper.timetable'), { lines: pieces(r.shows('시간표'), { whole: true }) }));
  out.push(stage('dinner', { still: pic('02') }), actor(r.says('정실장', '위원장님, 지난주')), student(r.me('s1e07-i1')));
  out.push(actor(r.says('위원장', '반가워요')), actor(r.says('위원장', '처음엔')), student(r.me('s1e07-i2')), actor(r.says('위원장', '온 김에')));
  r.note('자리가 끝난다'); out.push(stage('bowl', { still: pic('03') }));
  r.end();
  return out;
 }

 function scheduleChange() {
  const r = reader(2), out = [setup(2)];
  const [title, when, ...rest] = pieces(r.shows('메일', '[가을 축제 위원회]'), { headed: true });
  out.push(paper('mail-schedule', T('paper.mail'), { title, lines: [when, ...rest] }), stage('clash'));
  out.push(actor(r.says('정실장', '무슨 일이에요?'), { still: pic('05') }), student(r.me('s1e07-a3')), actor(r.says('정실장', '그럼 어떻게')), student(r.me('s1e07-a4')), actor(r.says('정실장', '…좋아요')));
  // 저녁으로 고쳐 적은 일정표: 메일에 있던 오전 시간에 줄을 긋고, 바로 아래에 고친 시간을 적는다.
  const [left, evening, ...sure] = pieces(r.shows('촬영 일정표'), { headed: true });
  out.push(paper('new-schedule', T('paper.schedule'), { title: left, lines: [{ ...when, role: 'struck' }, { ...evening, role: 'revised' }, ...sure] }));
  r.end();
  return out;
 }

 function onceMore() {
  const r = reader(3), out = [];
  r.note('저녁 연습 시작 전'); out.push(setup(3));
  out.push(actor(r.says('막내', '어?')), self(r.says('나', '얼굴에')));
  r.note('그날 저녁, 학교 연습실'); out.push(stage('run', { still: practice }));
  out.push(actor(r.says('상대역', '서울, 어때요?')), student(r.me('s1e07-a5'), { pick: T('pick-own'), options: OWN_LINES, slot: 'ownLine', take: true }));
  out.push(actor(r.says('리더', '좋아. 오늘은')), stage('last-beat'));
  // 다섯 번: 내가 청하는 말에서 첫 번째를 세고, 비주얼이 세는 동안 다섯까지 오른다. 셋이 걸어 나가면 걷는다.
  const more = r.says('나', '거의 다 왔는데');
  if (more.셈 !== true) throw new Error('다섯 번을 세는 줄(셈)이 아니다');
  out.push(self(more, { count: 1 }), actor(r.says('비주얼', '내가 남아서'), { still: ofTeam('06b') }));
  r.note('비주얼이 손가락으로'); out.push(stage('count', { count: 5 }), actor(r.says('리더', '다섯 번')));
  r.note('셋이 기숙사 앞까지'); out.push(stage('walk', { still: ofTeam('06c'), count: 0 }), stage('sleepless'));
  r.note('불 하나만 켠 연습실'); out.push(stage('alone', { still: pic('07') }));
  r.end();
  return out;
 }

 function threeAbsences() {
  const r = reader(4), out = [];
  r.note('아침. 눈을 뜨니'); out.push(setup(4), stage('missed', { still: pic('08b') }));
  const [title, ...lines] = pieces(r.shows('메일', '[국제처]'), { headed: true });
  out.push(paper('mail-office', T('paper.mail'), { title, lines }), self(r.says('나', '…수업은')));
  out.push({ type: 'screen', id: 'text-professor', view: 'chat', kind: 'dm', clock: CLOCK['text-professor'], room: T('chat.professor'), messages: [{ from: 'professor', ...said('text-professor', r.shows('문자', '오늘 오후 네 시')) }] });
  out.push(stage('office', { still: pic('09') }), actor(r.says('교수', '앉아요')), student(r.me('s1e07-2')), actor(r.says('교수', '이 수업은')), student(r.me('s1e07-3')));
  out.push(actor(r.says('교수', '사유서를')), actor(r.says('교수', '비자는')), stage('memo'), actor(r.says('교수', '다음 주 금요일')), student(r.me('s1e07-4')), actor(r.says('교수', '그래요')));
  r.end();
  return out;
 }

 function doorAndStatement() {
  const r = reader(5), out = [];
  r.note('그날 저녁. 학생이 연습실'); out.push(setup(5));
  out.push(actor(r.says('막내', '너 오늘')), actor(r.says('리더', '무슨 일')), self(r.says('나', '그날 밤에')), actor(r.says('비주얼', '…나한테')), actor(r.says('리더', '학교 놓치면')));
  const promise = r.shows('벽에 붙은 약속');
  const 제목 = { byDream: Object.fromEntries(Object.entries(DREAM_OF).map(([part, dream]) => [dream, said(`promise.title.${dream}`, { 말: promise.꿈판[part].제목, 뜻: promise.꿈판[part].제목뜻 })])) };
  out.push(paper('promise', T('paper.promise'), { title: 제목, lines: pieces(promise) }));
  out.push(actor(r.says('리더', '촬영은 그대로')), self(r.says('나', '다음 주 금요일')), actor(r.says('리더', '좋아. 금요일')), actor(r.says('비주얼', '대본 잠깐')));
  r.note('학생이 복도를 걸어'); out.push(stage('open-door', { still: { idol: { rivet: pic('10b-r'), noctin: pic('10b-n') }, actor: pic('10b') } }));
  r.note('며칠 뒤 밤, 카페'); out.push(stage('cafe', { still: pic('11') }));
  out.push(paper('statement-1', T('paper.statement'), { lines: pieces(r.shows('사유서', '물의를')) }));
  r.note('서하가 장부를'); out.push(stage('seoha-by'));
  out.push(student(r.me('s1e07-5')), actor(r.says('서하', '…이건'), { still: pic('11b') }));
  r.note('학생이 웃음을'); out.push(stage('three-boxes'));
  out.push(paper('statement-2', T('paper.statement'), { lines: pieces(r.shows('사유서', '지난주')) }));
  r.note('금요일 오후 다섯 시'); out.push(stage('friday', { still: pic('11c') }));
  out.push(actor(r.says('교수', '들어와요')), student(r.me('s1e07-6')), actor(r.says('교수', '…받을게요')));
  r.note('연구실을 나온 복도'); out.push(stage('corridor', { still: pic('12') }));
  // 엄마의 쪽지: 학보 기사 한 장과 한 줄. 기사 제목은 대본의 글이고 사진 설명은 대본 쪽지.첨부의 글이다.
  const headline = r.shows('학보 기사 제목'), note = script.쪽지.find((x) => x.때 === '앞 끝');
  if (!note || note.답하기?.고쳐주기 !== false || note.틀린곳?.length) throw new Error('엄마 쪽지가 답하지 않는 쪽지가 아니다');
  for (const [part, want] of [['아이돌', '{팀} 다섯 번째 멤버 {이름}'], ['배우', '「안녕, 서울」 주연 {이름}']]) if (!note.첨부[part].includes(headline.말) || !note.첨부[part].includes(`사진 설명 「${want}」`)) throw new Error(`학보 기사의 사진 설명이 대본과 다르다: ${part}`);
  const photo = (key) => { const [ko, en] = text[key]; return said(key, { 말: ko, 뜻: en }); };
  const article = paper('article', T('paper.article'), { title: headline, lines: [{ 말: text['circled'][0], 뜻: text['circled'][1] }] });
  article.lines.unshift({ byDream: { idol: { byTeam: eachTeam((team) => photo(`caption-photo.idol.${team}`)) }, actor: photo('caption-photo.actor') }, role: 'line' });
  out.push(article);
  out.push({ type: 'screen', id: 'note-mom', view: 'chat', kind: 'dm', clock: CLOCK['note-mom'], room: T('room.mom'), messages: [fromMom = { from: 'mom', ...said('note-mom', { 말: note.글, 뜻: note.뜻 }) }] });
  r.note('학생은 답을 쓰다'); out.push(stage('no-reply'));
  r.end();
  return out;
 }

 function youIdiot() {
  const r = reader(6), out = [];
  r.note('금요일 저녁 일곱 시'); out.push(setup(6));
  out.push(bubble(r.shows('방', '어디야?')), typed(r.says('나', '미안해요'), 'room'), bubble(r.shows('방', '알았어')), bubble(r.shows('방', '난 솔직히')));
  const left = bubble(r.shows('방', '방문 앞에')); fromVisual = left.message; out.push(left);
  out.push(stage('script-back', { still: pic('13b') }));
  r.note('주말 이틀'); out.push(stage('weekend'));
  const postit = said('postit', r.shows('포스트잇'));
  out.push({ type: 'screen', id: 'postit', view: 'postit', byDream: eachDream(() => postit) });
  r.note('일요일 밤. 기숙사 앞'); out.push(stage('bench', { still: pic('14') }));
  out.push(actor(r.says('하린', '밥 먹었어?')), student(r.me('s1e07-7')));
  const quiet = r.says('하린', '…그게');
  if (quiet.자막 !== false) throw new Error('자막을 띄우지 않는 하린의 줄이 아니다');
  out.push(actor(quiet, { still: pic('14b'), quiet: true }), actor(r.says('하린', '그럼 나는?')), student(r.me('s1e07-8')), actor(r.says('하린', '…왜 안'), { still: pic('14c') }));
  r.note('고르는 순간');
  const { 물음, 갈래 } = script.고르기;
  out.push({ type: 'choice', id: 'choice', question: T('choice.question', 물음), options: CHOICE_KEYS.map((key, i) => ({
   id: key, label: T(`choice.${key}`, 갈래[i].고름), items: [self(r.option(key, '나')), actor(r.option(key, '하린'))],
  })) });
  r.note('하린은 끝까지'); out.push(stage('listened'));
  r.end();
  return out;
 }

 function closedCafeteria() {
  const r = reader(7), out = [];
  r.note('불 꺼진 학생 식당'); out.push(setup(7));
  r.note('문이 열린다'); out.push(stage('imo-opens'));
  r.note('이모가 불 하나만'); out.push(stage('tray', { still: pic('15b') }));
  r.note('학생이 먹는다'); out.push(stage('eat'));
  out.push(typed(r.says('나', '저 지금'), 'room', { thread: [fromVisual] }), bubble(r.shows('방', '그래, 내일')));
  r.note('그날 밤, 기숙사'); out.push(stage('night', { still: pic('16') }));
  const imo = r.says('이모', '태오야');
  if (imo.다시듣기 !== '1화 식당' || imo.자막 !== true) throw new Error('1화 식당의 다시 듣기 줄이 아니다');
  out.push({ type: 'screen', id: 'again', view: 'again', still: media(REUSED_STILLS.day1), speaker: 'imo', ...said('again', imo), audio: media(IMO.file) });
  r.note('학생이 같은 자리를'); out.push(stage('hold-phone', { still: pic('16') }));
  const mine = r.says('나', '합격자는'), sent = r.shows('문자 상태');
  if (mine.가족 !== true || mine.건너뛰기 !== true) throw new Error('엄마에게 쓰는 문자는 넘어갈 수 있어야 한다');
  out.push(typed(mine, 'dm', { room: T('room.mom'), thread: [fromMom], status: said('text-status', sent) }));
  r.note('화면은 「읽지 않음」에서');
  r.end();
  return out;
 }

 const builders = { 1: callAndDinner, 2: scheduleChange, 3: onceMore, 4: threeAbsences, 5: doorAndStatement, 6: youIdiot, 7: closedCafeteria };
 const scenes = Array.from({ length: REVIEW_SCENE }, (_, i) => i + 1).map((n) => {
  const head = { n, id: `${EPISODE_ID}.${n}`, title: T(`scene-${n}.title`), place: T(`scene-${n}.place`), still: SCENE_STILLS[n] };
  if (n === REVIEW_SCENE) return { ...head, kind: 'review', goal: GOAL_LINE, candidates: script.처음보는대사.map(unseen) };
  return { ...head, kind: 'story', items: builders[n]() };
 });

 const part = script.부분?.뒤, afterDot = (title) => String(title).split(' · ').at(-1);
 if (!part || !script.부분.앞.촬영일.includes(8) || part.촬영일[0] !== 9 || afterDot(script.제목) !== script.부분.앞.제목) throw new Error('대본의 부분 나눔이 6번 장면 앞이 아니다');
 const teamHeads = Object.fromEntries(Object.entries(SEATS).flatMap(([자리, seat]) => 팀값.map((team) => {
  const p = seatName(team, 자리);
  return [`${seat}-${team}`, { name: T(`member.${team}.${seat}`, p.이름, p.영어), label: p.영어 }];
 })));
 const { 되묻기 } = script;
 const reasks = {
  ...Object.fromEntries([['festival', '위원장'], ['jung', '정실장'], ['professor', '교수'], ['seoha', '서하'], ['harin', '하린']].map(([head, role]) => [head, reask(head, 되묻기[role])])),
  ...Object.fromEntries(팀값.map((team) => [`partner-${team}`, reask(`partner-${team}`, 되묻기.상대역)])),
 };
 if (script.카드.줄.length !== CARD_TAGS.length) throw new Error(`카드 줄이 ${CARD_TAGS.length}줄이 아니다: ${script.카드.줄.length}`);
 const lesson = {
  id: EPISODE_ID, tag: 'EP.07', kicker: 'Episode 07',
  title: T('title', afterDot(script.제목)), hero: T('hero'), logline: T('logline'), recap: T('recap', script.지난회),
  goalLine: GOAL_LINE,
  speakers: { ...Object.fromEntries(Object.entries(SPEAKER_LABELS).map(([who, label]) => [who, { name: T(`speaker.${who}`), label }])), ...teamHeads },
  members: eachTeam((team) => Object.fromEntries(Object.entries(SEATS).map(([자리, seat]) => [seat, { name: teamHeads[`${seat}-${team}`].name, face: face(team, 자리) }]))),
  reasks,
  coach: Object.fromEntries(Object.entries(COACH_VOICE).map(([k, v]) => [k, { text: v.text, audio: media(v.file) }])),
  parts: [{ from: 6, title: T('part-2.title', part.제목), last: T('part-2.last', part.지난회), goal: T('part-2.goal', part.목표) }],
  scenes,
  card: { title: T('card.title', script.카드.제목), lines: script.카드.줄.map((line, i) => {
   const t = T(`card.line-${i + 1}`, line);
   return { text: t.ko, meaning: t.en, meaningMn: t.mn, to: T(`card.${CARD_TAGS[i]}`) };
  }) },
  next: { title: T('next.title', script.예고.제목.replace(' · ', ', ')), line: T('next.line', script.예고.한줄), image: null },
  assets: { poster: ofTeam('10'), backdrop: media(BACKDROP.file), wrap: pic('16') },
 };
 const reveals = kit.reveals();
 kit.finish();
 return { lesson, reveals, specs: kit.specs };
}

/** 7화가 쓰는 모든 소리: 재생 사본 이름 → { source: 원천 파일 이름, text, from?, sha256? }. 재생 사본 도구와 빌드가 함께 쓴다. from은 s1/소리 밖에서 오는 원천의 저장소 경로이고 sha256은 글을 확인한 그 파일의 지문이다. */
export function storySounds(script = ep07) {
 const out = new Map();
 for (const f of recordings(script)) out.set(f.file, { source: f.file, text: f.text });
 for (const f of reusedFiles()) out.set(f.file, { source: f.file, text: f.text });
 Object.values(REUSED_MODELS).forEach((file, i) => out.set(file, { source: file, text: OWN_LINES[i].말 }));
 const imo = shownLines(script).find((x) => x.line.다시듣기)?.line;
 if (!imo) throw new Error('대본에 다시 듣기 줄이 없다');
 out.set(IMO.file, { source: IMO.file, text: imo.말, from: IMO.source, sha256: IMO.sha256 });
 for (const v of Object.values(COACH_VOICE)) out.set(v.file, { source: v.source, text: v.text });
 return out;
}
export default ep07;
