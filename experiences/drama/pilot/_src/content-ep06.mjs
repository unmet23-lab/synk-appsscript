// 6화 「여름 MT」(뒤에 붙는 「촬영하는 날」까지)의 강의 원천(장 docs/오리진/판/261220-LIFE-seoul-drama-ep6-8-play.md의 「6화가 흐르는 차례」).
// 대본(experiences/drama/s1/ep06.mjs)을 고치지 않고 불러와 여덟 장면으로 엮는다. 이 모듈은 빌드(tools/build-drama-world.mjs --ep06)와 시험만 부르고
// 공개판에는 싣지 않는다. 화면은 빌드가 낸 world-lesson-s1e06.json만 받는다. 강의의 꼴은 story/lesson-shape.mjs의 checkStoryLesson이 정본이고,
// 대본의 줄을 강의의 줄로 바꾸는 손은 story-kit.mjs에 있다(6화부터 8화가 함께 쓴다).
//
//   여기서 정하는 것   사진 자리, 빈칸, 되묻는 사람, 고르는 물음이 붙는 줄
//   text-ep06.mjs    장면 이름과 곳, 지문을 줄인 자막, 처음 보는 대사의 상황 글, 카드 줄의 이름표
//   몽골어            content-ep06-mn.mjs의 [한국어, 몽골어] 짝
//   소리 이름          _src/recordings-ep06.mjs의 목록
//
// 장면마다 첫 줄은 여는 한 줄(setup)이다: 어디서, 누가, 무엇을 하려는 참인지(장의 결정 4).
// 대본의 줄은 아래 장면 함수들이 차례대로 하나씩 받아 쓴다. 빠뜨리거나 차례가 바뀌면 던진다.
// 대본 그대로 쓰지 않는 자리(장의 결정 13): 통역 세 번 안내, 감독의 다른 주문, 재촬영용 물음 벌, 놀이, 쪽지. 정 실장의 예고는 대본의 글대로
// 「컷, 오케이!」의 웃음 바로 뒤에 두고, 모니터와 노을 사진이 이야기의 마지막이 되게 한다.
import { 후보모음 } from '../../s1/ep02.mjs';
import ep05 from '../../s1/ep05.mjs';
import ep06 from '../../s1/ep06.mjs';
import { COACH_VOICE } from '../content.mjs';
import { EP06_MN } from '../content-ep06-mn.mjs';
import { CHOICE_KEYS, REUSED_REASKS, REVIEW_SCENE, ROLE_FILES, SELF_IDS, TEAM_ROLES, recordings, shootPart, shownLines } from './recordings-ep06.mjs';
import { createKit, eachDream, eachTeam, media, REGISTER_OF, ROOM_KINDS, SEATS, seatName, 팀값 } from './story-kit.mjs';
import { SCRIPT_EN, TEXT } from './text-ep06.mjs';

export const EPISODE_ID = 's1e06';
/** 목표 줄(장의 「6화가 흐르는 차례」): 4화에서 엄마에게 「응, 먹었어.」로 넘긴 학생이 처음으로 있는 그대로 답하는 줄. */
export const GOAL_LINE = 's1e06-12';

// 사진 원천(experiences/drama/s1/사진/ep06-<칸>.webp) → 재생 사본. 칸은 대본 「칸」의 번호이고, i와 a는 아이돌 문과 배우 문, 끝의 r과 n은 리벳과 녹틴이다.
// 칸 11(사전)과 13(방)은 화면 글이 맡아 따로 사진이 없다. 여기의 12는 방 뒤의 기숙사 계단, 13은 옥상 리허설, 3map부터 셋은 빈 줄을 고르는 그림이다.
export const STILLS = Object.freeze(['01i-r', '01i-n', '01a-r', '01a-n', '02i-r', '02i-n', '02a-r', '02a-n', '03-r', '03-n', '03i-r', '03i-n', '03a-r', '03a-n', '04', '05', '06', '07', '07b', '08', '09', '10', '12', '13',
 '14-r', '14-n', '14v-r', '14v-n', '15-r', '15-n', '15b-r', '15b-n', '15c-r', '15c-n', '15d', '16', '3map', '3talk', '3kiosk']);
export const stillFile = (n) => `ep06-still-${n}.webp`;
export const stillSource = (n) => `ep06-${n}.webp`;
export const BACKDROP = Object.freeze({ file: 'ep06-backdrop.webp', from: '16' });
/** 방 멤버의 작은 얼굴은 5화가 낸 재생 사본(media/<PULSE 번호>.webp)을 그대로 쓴다. */
export const faceFile = (pulse) => `${pulse}.webp`;
export const FACES = Object.freeze([]);
const pic = (n) => media(stillFile(n));
const ofTeam = (n) => eachTeam((team) => pic(`${n}-${team === 'rivet' ? 'r' : 'n'}`));
const ofDoor = (n) => eachDream((dream) => ofTeam(`${n}${dream === 'idol' ? 'i' : 'a'}`));
/** 장면을 열 때 깔리는 사진. 마지막 장면은 목표 줄을 하던 밥차다. */
const SCENE_STILLS = { 1: ofDoor('01'), 2: pic('04'), 3: pic('08'), 4: pic('12'), 5: pic('13'), 6: ofTeam('15'), 7: ofTeam('15b'), 8: ofTeam('14') };

// 앞 화의 녹음을 그대로 쓰는 되묻기와 모범 읽기. 빌드가 원천의 녹음 기록에 적힌 「말」과 견준다.
const REUSED_SOUNDS = Object.entries(REUSED_REASKS).flatMap(([role, list]) => list.flatMap((file, at) => (file ? [{ file, role, at }] : [])));
/** 5화에서 고친 대사를 다시 말하는 줄(a2)의 후보. 대본에는 「슬롯」으로만 적혀 있고 글과 명세는 5화 최종 심사의 후보 셋이다. */
const OWN_LINES = 후보모음(ep05)['s1e05-a3'];
/** 그 줄은 5화의 모범 읽기를 그대로 쓴다. 줄 id → 5화 파일. 차례는 후보 차례다. */
export const MODEL_FILES = Object.freeze({ 's1e06-a2': 'ep05-model-04.mp3', 's1e06-a2-c2': 'ep05-model-05.mp3', 's1e06-a2-c3': 'ep05-model-06.mp3' });

// 대사 카드의 빈칸(한 줄에 둘까지). 판정 명세의 핵심 말 가운데 그 줄에서 배우는 말만 고른다. 카드 없이 말하는 a3과 a8도 「대사 보기」를 누르면 이 빈칸이 든 글이 열린다.
export const BLANKS = Object.freeze({
 's1e06-8': ['죄송해요', '맞춰 볼까요'], 's1e06-9': ['고마워', '맞춰 보자'], 's1e06-5': ['다 같이', '금방 끝나요'], 's1e06-6': ['짧았', '몰라서'], 's1e06-7': ['화난 거 아니야'],
 's1e06-10': ['기숙사', '돌아왔어'], 's1e06-11': ['먹었어요'], 's1e06-12': ['떨려서', '못 먹었어요'],
 's1e06-a1': ['보이네요'], 's1e06-a2': ['잘 몰라요', '그래서'], 's1e06-a2-c2': ['그래도', '어제보다'], 's1e06-a2-c3': ['그래서', '알게 돼요'],
 's1e06-a3': ['지하철', '잃거든요'], 's1e06-a3-c2': ['높임말', '헷갈리거든요'], 's1e06-a3-c3': ['주문', '헤매거든요'], 's1e06-a4': ['저만', '줄 알았어요'],
 's1e06-a5': ['안 먹었어'], 's1e06-a5-c2': ['먹었어'], 's1e06-a6': ['지자마자', '가자'], 's1e06-a6-c2': ['고향 음식', '먹으러 갈래'], 's1e06-a7': ['멋', '말해 봐'], 's1e06-a8': ['고 싶어서', '왔어'],
 's1e06-a5-yo': ['안 먹었어요'], 's1e06-a5-yo-c2': ['먹었어요'], 's1e06-a6-yo': ['지자마자', '가요'], 's1e06-a6-yo-c2': ['고향 음식', '먹으러 갈래요'], 's1e06-a7-yo': ['멋', '말해 보세요'], 's1e06-a8-yo': ['고 싶어서', '왔어요'],
});
// 못 들었을 때 되묻는 사람. 방의 답(10, 11)은 받는 멤버가 글 말풍선으로, 나머지는 소리로 되묻는다. 말투를 고른 뒤의 상대역은 고른 말투로 되묻는다.
const headOfTeam = (head, tail = '') => eachTeam((team) => `${head}-${team}${tail}`);
const REASK_BY = {
 's1e06-8': headOfTeam('visual'), 's1e06-9': headOfTeam('maknae'), 's1e06-5': 'chair', 's1e06-6': 'harin', 's1e06-7': 'harin', 's1e06-10': 'maknae', 's1e06-11': 'leader', 's1e06-12': headOfTeam('leader'),
 ...Object.fromEntries(['a1', 'a2', 'a3', 'a4', 'a5-yo', 'a6-yo', 'a7-yo', 'a8-yo'].map((x) => [`s1e06-${x}`, headOfTeam('partner')])),
 ...Object.fromEntries(['a5', 'a6', 'a7', 'a8'].map((x) => [`s1e06-${x}`, headOfTeam('partner', '-ban')])),
};
const SPEAKER_LABELS = { jiho: 'Jiho', chair: 'President', harin: 'Harin', senior: 'Taeo', mother: 'Taeo\'s mom', filmmaker: 'Film director', jung: 'Director Jung' };
const CARD_TAGS = ['sorry', 'lets', 'thanks', 'switch', 'call', 'because'];
// 자막에 적은 멤버 이름은 인물표의 이름과 같아야 한다. 멤버가 바뀌면 자막도 함께 고치게 한다.
const NAMED = [['nod', '비주얼'], ['nod', '상대역'], ['door-again', '막내'], ['door-breath', '막내'], ['third.idol', '막내'], ['third.actor', '막내'], ['truck', '리더'], ['setup-6', '상대역'], ['photo', '상대역']];

/** 대본과 몽골어 짝으로 강의 원천을 짓는다. 돌려주는 것: { lesson, reveals, specs }(content-ep05.mjs의 storySource와 같은 약속). */
export function storySource({ script = ep06, mn = EP06_MN, text = TEXT } = {}) {
 const headOf = (role) => { const head = ROLE_FILES[role]; if (!head) throw new Error(`파일 이름을 모르는 역: ${role}`); return head; };
 const kit = createKit({ script, mn, text, en: SCRIPT_EN, files: recordings(script), headOf, teamRoles: TEAM_ROLES, blanks: BLANKS, reaskBy: REASK_BY, modelFiles: MODEL_FILES, goalLine: GOAL_LINE });
 const { T, caption, said, startsWith, actor, student, voiced, unseen, reask } = kit;
 const stage = (id, more = {}) => ({ type: 'stage', id, ...more, caption: caption(id) });
 const setup = (n) => stage(`setup-${n}`, { setup: true });
 for (const [key, 자리] of NAMED) for (const team of 팀값) {
  const p = seatName(team, 자리), [ko, en] = text[`${key}.${team}`];
  if (!ko.includes(p.이름) || !en.includes(p.영어)) throw new Error(`자막의 멤버 이름이 인물표와 다르다: ${key}.${team} ${p.이름} ${p.영어}`);
 }

 // 대본의 줄을 차례대로 하나씩 받는 손. 기다리던 줄이 아니면 던지고, 끝에 남은 줄이 있어도 던진다.
 const shown = shownLines(script);
 function reader(n, keep = () => true) {
  const list = shown.filter((x) => x.scene === n && keep(x)).map((x) => x.line);
  let i = 0;
  const pull = (what, ok) => {
   const row = list[i];
   if (!row || !ok(row)) throw new Error(`장면 ${n}의 ${i + 1}째 줄이 기다리던 것(${what})이 아니다: ${JSON.stringify(row ?? null).slice(0, 160)}`);
   i += 1;
   return row;
  };
  const starts = (row, head) => String(row.말 ?? '').startsWith(head);
  return {
   note: (head) => { const row = pull(`지문 ${head}`, (r) => !r.누가 && !r.글); startsWith(row, head); return row; },
   says: (who, head = '') => pull(`${who} ${head}`, (r) => r.누가 === who && starts(r, head)),
   me: (id) => pull(`학생 ${id}`, (r) => r.누가 === '학생' && r.id === id),
   shows: (kind, head = '') => pull(`${kind} ${head}`, (r) => r.글 === kind && starts(r, head)),
   end: () => { if (i !== list.length) throw new Error(`장면 ${n}에 쓰지 않은 대본 줄이 남았다: ${JSON.stringify(list[i]).slice(0, 160)}`); },
  };
 }
 const self = (row) => { const id = SELF_IDS[row.말]; if (!id) throw new Error(`이름을 정하지 않은 내 말이다: ${row.말}`); return kit.self(row, id); };

 function firstPractice() {
  const r = reader(1), out = [];
  r.note('합격 다음 날 3시'); out.push(setup(1));
  out.push(actor(r.says('리더', '자, 처음부터')));
  r.note('음악이 시작된다'); out.push(stage('late'));
  out.push(actor(r.says('비주얼', '다시.')));
  r.note('두 번째에도 같은 자리다'); out.push(stage('stopped', { still: ofDoor('02') }));
  out.push(student(r.me('s1e06-8')), actor(r.says('비주얼', '봐주면서')), actor(r.says('리더', '내일 그 부분부터')));
  r.note('비주얼도 고개를 끄덕인다'); out.push(stage('nod'));
  out.push(actor(r.says('리더', '오늘은 여기까지')), self(r.says('나', '조금만 더')), actor(r.says('리더', '그래. 네 자리')));
  r.note('내가 남겠다고 한 연습실');
  const { 물음, 갈래 } = script.고르기;
  out.push({ type: 'choice', id: 'choice', question: T('choice.question', 물음), options: CHOICE_KEYS.map((key, i) => ({
   id: key, label: T(`choice.${key}`, 갈래[i].고름), items: [stage(`door-${key}`, { still: ofTeam('03') }), actor(r.says('막내', 갈래[i].반응.말))],
  })) });
  out.push(actor(r.says('막내', '원래 진심일 때')), student(r.me('s1e06-9')), actor(r.says('막내', '좋아. 하나')));
  r.note('세 번째에 내 팔이'); out.push(stage('third', { still: ofDoor('03') }));
  r.end();
  return { items: out };
 }

 function shortReplies() {
  const r = reader(2), out = [setup(2), stage('mt')];
  r.note('여름. 연습실의 3시는');
  const [hi, ask, oo] = [r.shows('단톡방', '축하해'), r.shows('단톡방', '하린아'), r.shows('단톡방', 'ㅇㅇ')];
  if (hi.방 !== oo.방 || !hi.지문.startsWith('5월') || !ask.지문.startsWith('6월')) throw new Error('단톡방의 방 이름이나 달이 대본과 다르다');
  // 「ㅇㅇ」의 뜻은 아직 알려 주지 않는다. 설거지 장면에서 하린이 직접 말한다.
  out.push({ type: 'screen', id: 'chat-oo', view: 'chat', room: T('chat.room', hi.방, 'International Studies freshmen'), kind: 'class', messages: [
   { day: T('month-5'), from: 'harin', ...said('chat-1', hi) }, { day: T('month-6'), from: 'me', ...said('chat-2', ask) }, { from: 'harin', ...said('chat-3', { 말: oo.말, 뜻: 'ㅇㅇ (a word you don\'t know yet)' }) },
  ] }, stage('oo-asks'));
  out.push(stage('race-start', { still: pic('05') }), actor(r.says('지호', '규정상 꼴찌')));
  r.note('레이스. 버스를 놓친'); out.push(stage('race'));
  out.push(actor(r.says('지호', '꼴찌, 지호')), stage('glove', { still: pic('06') }), actor(r.says('회장', '의리상')), student(r.me('s1e06-5')));
  r.note('결국 다 같이 한다'); out.push(stage('sink', { still: pic('07') }));
  out.push(actor(r.says('하린', '너 요즘')), student(r.me('s1e06-6')), actor(r.says('하린', '응이야'), { still: pic('07b') }), stage('oo-means'));
  out.push(student(r.me('s1e06-7')), actor(r.says('하린', '…화난 것도'), { still: pic('07') }));
  r.note('둘 다 더 말하지 않는다'); out.push(stage('water'));
  r.end();
  return { items: out };
 }

 function seaAndDoor() {
  const r = reader(3), out = [];
  r.note('밤. 다들 방에 들어가고'); out.push(setup(3));
  r.note('평상 위에 엎어 두지 않은'); out.push(stage('buzz'));
  // 선배의 휴대폰이라 오른쪽 말풍선(me)이 선배의 답이다. 앞 화들처럼 태오의 판을 쓴다.
  const mom = { from: 'mother', ...said('text-1', r.shows('문자', '태오야')) }, room = T('text.room', '엄마', 'Mom');
  const texts = (id, messages) => ({ type: 'screen', id, view: 'chat', kind: 'dm', room, messages });
  out.push(texts('text-mom', [mom]));
  r.note('「먹었니」의 받침이 틀렸다'); out.push(stage('typo'));
  out.push(actor(r.says('선배', '알아요'), { still: pic('09') }), texts('text-reply', [mom, { from: 'me', ...said('text-2', r.shows('문자', '먹었어요')) }]));
  r.note('틀린 글자 이야기는'); out.push(stage('leave-it'));
  const lost = script.촬영일.find((d) => d.n === 5).배경글?.[0];
  if (!lost || !text.lost[0].includes(`「${lost.글}」`)) throw new Error('분실물 종이의 글이 대본 배경글과 다르다');
  out.push(stage('lost', { still: pic('10') }));
  r.note('MT에서 돌아온 날 저녁'); out.push(stage('cafe'));
  const notice = r.shows('공지', '창업 동아리 카페');
  r.note('학생이 모르는 낱말을 찍어');
  const word = r.shows('사전', '철거');
  out.push({ type: 'screen', id: 'cafe-notice', view: 'notice', lines: [{ ...said('notice', notice), role: 'title' }], lookup: said('lookup', word) });
  out.push(actor(r.says('지호', '규정상 10월')));
  r.note('회장은 아무 말 없이'); out.push(stage('tape'));
  r.end();
  return { items: out };
 }

 function chatRoom() {
  const r = reader(4), { 방장면 } = script.촬영일.find((d) => d.방장면) ?? {};
  if (방장면?.id !== `${EPISODE_ID}.room`) throw new Error('대본에 6화 방장면(s1e06.room)이 없다');
  if (방장면.인원[0] !== 방장면.인원[1]) throw new Error('6화 방은 인원이 바뀌지 않아야 한다');
  r.note('그날 밤, 기숙사 계단');
  const rows = shown.filter((x) => x.scene === 4).map((x) => x.line).filter((row) => ROOM_KINDS[row.글] || row.방 === true);
  const names = kit.roomNames(방장면.방이름, '"Hello, Seoul" cast');
  const items = rows.map((row, i) => (row.누가 === '학생' ? student(r.me(row.id)) : { type: 'screen', id: r.shows(row.글, row.말).id, view: 'room', ...(i === 0 ? { names } : {}), message: kit.roomMessage(row) }));
  r.end();
  return { items: [setup(4), ...items], roomScene: { id: 방장면.id, lines: rows.map((row) => ({ id: row.id, kind: row.누가 === '학생' ? '학생' : row.글 })) } };
 }

 function beforeShoot() {
  const r = reader(5), out = [];
  r.note('촬영 날 오후, 영상관 옥상'); out.push(setup(5), stage('stiff'));
  out.push(actor(r.says('영화감독', '멈출게요')));
  r.note('두 번째 리허설도'); out.push(stage('again'));
  out.push(actor(r.says('영화감독', '밥 먹고')));
  r.note('옥상 아래 주차장의 밥차'); out.push(stage('truck', { still: ofTeam('14') }));
  out.push(actor(r.says('리더', '밥 먹었어?')), student(r.me('s1e06-12')), actor(r.says('리더', '그럴 줄')), actor(r.says('비주얼', '카메라 보지'), { still: ofTeam('14v') }), actor(r.says('상대역', '무대에선')));
  r.end();
  return { items: out };
 }

 function emptyLine() {
  const r = reader(6), out = [];
  r.note('8월 마지막 주, 해 질 녘'); out.push(setup(6));
  out.push(actor(r.says('영화감독', '대본에 빈 줄이')));
  r.note('모니터 옆 스태프가 하늘을');
  out.push(student(r.me('s1e06-a1')), actor(r.says('상대역', '서울, 어때요?')));
  out.push(student(r.me('s1e06-a2'), { pick: T('pick-own'), options: OWN_LINES, slot: 'ownLine' }));
  out.push(actor(r.says('상대역', '뭐가 제일'), { still: ofTeam('15b') }));
  // 빈 줄: 그림 셋 가운데 하나를 고르고, 대사 카드 없이 내 말로 한다. 그림을 고르는 자리에는 한국어 문장이 보이지 않는다.
  out.push(student(r.me('s1e06-a3'), { pick: T('pick-hard'), card: false, art: [['3map', 'art-map'], ['3talk', 'art-talk'], ['3kiosk', 'art-kiosk']].map(([n, key]) => ({ art: pic(n), label: T(key) })) }));
  out.push(actor(r.says('상대역', '아, 길이요?')), student(r.me('s1e06-a4')));
  r.end();
  return { items: out };
 }

 // 고른 말투의 갈래 하나. 대본의 두 갈래는 줄 수와 차례가 같다. 갈래의 첫머리는 학생이 고른 말투로 하는 대답이다.
 function register(말투) {
  const reg = REGISTER_OF[말투], yo = reg === 'jon' ? '-yo' : '', shoot = shootPart(script), slip = shoot.말투어긋남[말투];
  const r = reader(7, (x) => x.line.말투 === 말투);
  const answer = shown.find((x) => x.scene === 7 && x.line.말투고르기).line.말투고르기.find((t) => t.말투 === 말투);
  const mismatch = eachTeam((team) => ({ speaker: `partner-${team}`, ...voiced('상대역', slip, team) }));
  const line = (id, more = {}) => student(r.me(`s1e06-${id}${yo}`), { mismatch, ...more });
  const items = [self(answer), actor(r.says('상대역'))];
  items.push(line('a5', { pick: T('pick-meal') }), self(r.says('나')), actor(r.says('상대역')));
  items.push(line('a6', { pick: T('pick-food') }), actor(r.says('상대역'), { still: ofTeam('15c') }), line('a7'), actor(r.says('상대역'), { still: ofTeam('15b') }), line('a8', { card: false }));
  items.push(actor(r.says('상대역')), actor(r.says('영화감독', '컷! 좋아요'), { id: `ep06-filmmaker-more-${reg}`, still: pic('15d') }));
  // 감독의 한 번 더: 녹음만 한 번 더 하고 두 테이크 가운데 하나를 고른다. 보내지도 판정하지도 않는다.
  const again = r.says('나'), of = again.다시, key = `retake${yo}`;
  if (of !== `s1e06-a8${yo}`) throw new Error(`한 번 더 하는 줄이 a8이 아니다: ${of}`);
  const reason = shoot.줄.find((x) => x.id === of).명세.keys[0];
  const lineOf = (dream, t) => ({ ...said(dream === 'actor' ? key : `${key}.idol`, t), modelAudio: kit.modelOf(`retake-${of}`, (f) => f.dream === dream) });
  items.push({ type: 'stage', id: key, retake: { of, any: [reason.word, ...reason.alts], line: { idol: lineOf('idol', again.꿈판.아이돌), actor: lineOf('actor', again) } } });
  r.end();
  return { id: reg, label: T(`register.${reg}`), items };
 }

 function realReason() {
  const out = [setup(7)], r = reader(7, (x) => !x.line.말투);
  out.push(actor(r.says('상대역', '우리 동갑이죠?')));
  const asked = r.says('나', '응, 좋아.');
  out.push({ type: 'choice', id: 'register', question: T('ask-register'), options: asked.말투고르기.map((t) => register(t.말투)) });
  r.note('두 테이크를 들어 보고');
  out.push(actor(r.says('영화감독', '컷, 오케이!')));
  r.note('모니터에서 장면이');
  r.note('상대역이 아까 찍은 노을 사진을');
  r.note('「컷, 오케이!」에 옥상의 모두가');
  out.push(stage('laugh'), actor(r.says('정실장', '내일 아침에')));
  out.push(stage('monitor-on', { still: pic('13') }), { type: 'screen', id: 'monitor', view: 'monitor', scenes: [6, 7] }, stage('photo', { still: pic('16') }));
  r.end();
  return { items: out };
 }

 const builders = { 1: firstPractice, 2: shortReplies, 3: seaAndDoor, 4: chatRoom, 5: beforeShoot, 6: emptyLine, 7: realReason };
 const scenes = Array.from({ length: REVIEW_SCENE }, (_, i) => i + 1).map((n) => {
  const head = { n, id: `${EPISODE_ID}.${n}`, title: T(`scene-${n}.title`), place: T(`scene-${n}.place`), still: SCENE_STILLS[n] };
  if (n === REVIEW_SCENE) return { ...head, kind: 'review', goal: GOAL_LINE, candidates: script.처음보는대사.map(unseen) };
  return { ...head, kind: 'story', ...builders[n]() };
 });

 const part = script.부분?.뒤, afterDot = (title) => String(title).split(' · ').at(-1);
 if (!part || script.부분.앞.촬영일.includes(7) || afterDot(script.제목) !== script.부분.앞.제목) throw new Error('대본의 부분 나눔이 5번 장면 앞이 아니다');
 const teamHeads = Object.fromEntries(Object.entries(SEATS).flatMap(([자리, seat]) => 팀값.map((team) => {
  const p = seatName(team, 자리);
  return [`${seat}-${team}`, { name: T(`member.${team}.${seat}`, p.이름, p.영어), label: p.영어 }];
 })));
 const { 되묻기, 되묻기판 } = script;
 const reasks = {
  chair: reask('chair', 되묻기.회장, REUSED_REASKS.회장), harin: reask('harin', 되묻기.하린, REUSED_REASKS.하린),
  ...Object.fromEntries(팀값.flatMap((team) => [
   ...Object.entries(SEATS).map(([자리, seat]) => [`${seat}-${team}`, reask(`${seat}-${team}`, 되묻기[자리])]),
   [`partner-${team}-ban`, reask(`partner-${team}`, 되묻기판.반말.상대역)],
  ])),
  maknae: 되묻기.막내.map((line) => ({ text: line })), leader: 되묻기.리더.map((line) => ({ text: line })),   // 방의 답은 글 말풍선으로만 되묻는다
 };
 if (script.카드.줄.length !== CARD_TAGS.length) throw new Error(`카드 줄이 ${CARD_TAGS.length}줄이 아니다: ${script.카드.줄.length}`);
 const lesson = {
  id: EPISODE_ID, tag: 'EP.06', kicker: 'Episode 06',
  title: T('title', afterDot(script.제목)), hero: T('hero'), logline: T('logline'), recap: T('recap', script.지난회),
  goalLine: GOAL_LINE,
  speakers: { ...Object.fromEntries(Object.entries(SPEAKER_LABELS).map(([who, label]) => [who, { name: T(`speaker.${who}`), label }])), ...teamHeads },
  members: eachTeam((team) => Object.fromEntries(Object.entries(SEATS).map(([자리, seat]) => [seat, { name: teamHeads[`${seat}-${team}`].name, face: media(faceFile(seatName(team, 자리).pulse)) }]))),
  reasks,
  coach: Object.fromEntries(Object.entries(COACH_VOICE).map(([k, v]) => [k, { text: v.text, audio: media(v.file) }])),
  parts: [{ from: 5, title: T('part-2.title', part.제목), last: T('part-2.last', part.지난회), goal: T('part-2.goal', part.목표) }],
  scenes,
  card: { title: T('card.title', script.카드.제목), lines: script.카드.줄.map((line, i) => {
   const t = T(`card.line-${i + 1}`, line);
   return { text: t.ko, meaning: t.en, meaningMn: t.mn, to: T(`card.${CARD_TAGS[i]}`) };
  }) },
  next: { title: T('next.title', script.예고.제목.replace(' · ', ', ')), line: T('next.line', script.예고.한줄), image: null },
  assets: { poster: ofTeam('15'), backdrop: media(BACKDROP.file), wrap: pic('16') },
 };
 const reveals = kit.reveals();
 kit.finish();
 return { lesson, reveals, specs: kit.specs };
}

/** 6화가 쓰는 모든 소리: 재생 사본 이름 → { source: 원천 파일 이름, text }. 재생 사본 도구와 빌드가 함께 쓴다. */
export function storySounds(script = ep06) {
 const out = new Map();
 for (const f of recordings(script)) out.set(f.file, { source: f.file, text: f.text });
 for (const { file, role, at } of REUSED_SOUNDS) out.set(file, { source: file, text: script.되묻기[role][at] });
 Object.values(MODEL_FILES).forEach((file, i) => out.set(file, { source: file, text: OWN_LINES[i].말 }));
 for (const v of Object.values(COACH_VOICE)) out.set(v.file, { source: v.source, text: v.text });
 return out;
}
export default ep06;
