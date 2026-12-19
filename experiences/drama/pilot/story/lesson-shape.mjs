// 이야기 강의 파일(world-lesson-<화>.json)의 꼴. 강의를 만드는 빌드(tools/build-drama-world.mjs)와 재생기 시험이 함께 부르는 약속이다
// (experiences/drama/qa/2화재생-20261215/계약과_진행.md 6절, 3화는 장 261217-LIFE-seoul-drama-ep3-play의 「새로 그리는 것」,
//  4화와 5화는 experiences/drama/qa/4화5화재생-20261219/계약.md 2절과 맨 아래 「바뀐 것」).
// 모르는 화, 모르는 줄 꼴, 빠진 말, 빠진 능력 이름이 있으면 던진다 — 화면에서 조용히 빠지지 않게.
//
//   강의 = { version:2, ep:'s1e02'|'s1e03'|'s1e04'|'s1e05', linesVersion, lesson, reveals }
//   T = { ko, en, mn }                       화면 글. 셋이 모두 있어야 한다
//   대사 = { text, meaning, meaningMn }       한국어 대사와 뜻. 글에 남는 자리 키는 {이름}(뜻은 {name}) 하나뿐이다
//   소리와 사진은 'media/<이름>' 또는 null(아직 없음)
//
// lesson = { id:<화>, tag:'EP.0N', kicker:'Episode 0N', title:T, hero:T, logline:T, recap:T, goalLine,
//   speakers:{ <역>:{ name:T, label:'Taeo' } }, reasks:{ <역>:[{ text, audio } ×3] }, coach:{ noteEnding, noteOther, wrap }({ text, audio }),
//   scenes:[EPISODES의 수], card:{ title:T, lines:[{ text, to:T, meaning?, meaningMn? } ×EPISODES의 card] }, next:{ title:T, line:T, image }, assets:{ poster, backdrop },
//   members?:{ rivet:{ leader|visual|maknae|partner:{ name:T, face } }, noctin:{…} } }   방 화면(5화)의 말풍선 얼굴과 이름
//   card의 줄이 설명하는 문장이면 뜻(meaning, meaningMn)도 함께 둔다(3화). 배운 대사를 그대로 옮긴 줄(2화)에는 두지 않는다
//   방 멤버의 되묻기(reasks.leader 같은 자리 키)는 글 말풍선으로만 오므로 { text }만 두고 audio를 두지 않는다
//
// 장면 = { n, id:'<화>.<n>', title:T, place:T, still, kind, roomScene? }      장면마다의 갈래는 화마다 다르다(EPISODES)
//   kind 'story'     items:[줄]
//   kind 'audition'  byDream:{ idol:[줄], actor:[줄] }        2화 3번 장면. 건너뛸 수 없다
//   kind 'review'    goal:<막힌 줄이 없을 때 다시 할 줄>, candidates:[처음 보는 대사 ×5]   늘 마지막 장면이다
//   roomScene = { id:'<화>.room', lines:[{ id, kind:'방'|'방알림'|'공지'|'카드'|'학생' }] }   그 장면의 방 줄(screen room과 student room)이 대본 차례 그대로다
//
// 줄 = { type, id, … } 일곱 꼴
//   actor     speaker, 대사, audio, still?, garbled?:T          garbled가 있으면 자막을 띄우지 않고, 소리가 없을 때만 그 글을 보인다(이모)
//             byTeam?:{ rivet:{ speaker, 대사, audio }, noctin:{…} }   팀에 따라 갈리면 위 대사 대신 이것만 둔다
//             byDream?:{ idol:{ speaker, 대사, audio }, actor:{…} }    꿈(합격 뒤에는 문)에 따라 갈리면 위 대사 대신 이것만 둔다(5화 국제처)
//             hometown?:T   지원서의 고향 칸 이름. 그 줄이 나오는 동안 「<칸 이름> <학생이 적은 나라>」를 지원서 글 한 줄로 보인다(정 실장은 이름을 말하지 않는다).
//                           나라는 저장도 전송도 하지 않는 값이라 강의에 없고, 비어 있으면 아무것도 보이지 않는다
//             phone?:true   전화 너머로 들리는 말. 자막의 이름 옆에 통화 표시를 단다(3화)
//             far?:true     유리벽 너머의 말. 자막의 이름 옆에 「유리벽 너머」를 단다(4화)
//             event?:'pass' 합격 전화. 이 줄이 보일 때 재생기가 통로의 pass()를 부른다(5화, 강의에 하나뿐)
//             bridge?:{ toIdol:대사 + { audio }, toActor:대사 + { audio } }   합격 전화 다음의 다리 줄. 통로가 준 방향의 한 갈래만 들리고 null이면 건너뛴다.
//                           speaker는 두고 위 대사는 두지 않는다. 앞에 event:'pass' 줄이 있어야 한다
//   student   대사, skill, difficulty(1~3), to, modelAudio, blanks:[핵심말], answerSec, reviewed, reaskBy:<역>, goal?, noSkip?
//             take?:true    해 보는 30초(4화, 5화). 슬레이트에 그 표시를 단다
//             pick?:T, candidates:[후보 ×3]   고친 대사 고르기(5화). 후보 = { id, 대사, skill, to, difficulty, modelAudio, blanks, answerSec, reviewed }.
//                           줄 자체의 칸(id, 대사 …)은 첫 후보와 같다. 고른 후보로 말하고 판정 id와 학습 기록의 줄 id도 그 후보의 id다
//             room?:true, from:<자리>, byCell:{ '<door>.<addr>.<team>':{ id, 대사, modelAudio, blanks, answerSec, reviewed, to? } ×8 }   방에서 보내는 답(5화).
//                           자리는 받는 멤버(leader|visual|maknae|partner)이고 reaskBy도 그 자리다. 칸은 CELLS 여덟을 모두 둔다.
//                           칸의 id는 말하기 서버의 칸 항목 id(<줄 id>:<칸>)다. 줄 id는 대본 줄 id 그대로이고 학습 기록에도 그 id를 적는다.
//                           판정을 보낼 때만 학생 칸의 id를 보낸다. 줄 자체의 칸(대사 …)은 첫 칸(CELLS[0])과 같다
//   self      대사, audio, how?:T                             일부러 틀린 내 말(3화). 내 줄처럼 보이고 모범 읽기 소리로 들려주지만 마이크를 켜지 않고,
//                                                            판정하지도 학습 기록에 남기지도 않는다. 말한 줄로 세지 않는다
//   stage     still?, caption?:T, byDream?:{ idol:T, actor:T }, inner?:대사, goal?:true, holdMs?   사진을 바꾸거나 한 줄 자막을 띄우고 저절로 넘어간다(하나는 있다).
//                                                            byDream은 꿈마다 다른 자막이다(첫 오디션의 꿈으로 고른다)
//                                                            inner는 소리 없이 내 줄 자리에 보이는 속말이다(4화, 5화). caption, still과 함께 올 수 있다
//                                                            goal은 합격 전화 뒤의 시즌 목표 한 줄이고 byDream(문으로 고른다)을 꼭 둔다(5화)
//   screen    view, still? 과 view마다의 칸(VIEWS)               눌러야 넘어간다
//   choice    question:T, options:[{ id, label:T, items:[줄] } ×2]   고른 쪽의 줄을 보인 뒤 다음 줄로 모인다
//   fragment  fragment:'apply'                                 지원서. 2화 2번 장면의 마지막 줄
//             fragment:'color', colors:[{ id, name:T, hex }]   멤버 색(5화). 방 장면의 방 줄 뒤에 오고 아이돌 문만 보인다
//
// 방(5화)의 글을 고르는 차례: message의 바탕 칸 ← byTeam[팀] ← byDream[꿈 또는 문]이 title, text, meaning, meaningMn을 덮는다.
//   팀 둘과 꿈 둘의 네 판이 모두 대사(와 공지, 카드면 title)를 갖춰야 한다. {리더}, {팀} 같은 자리는 강의가 byTeam으로 미리 채운다.

export const LESSON_VERSION = 2;
/** 화마다의 꼴. scenes는 장면 차례마다의 갈래(마지막은 늘 review), fragment는 지원서가 마지막 줄로 오는 장면(없으면 null), card는 끝 카드의 줄 수. */
export const EPISODES = Object.freeze({
 s1e02: Object.freeze({ n: 2, scenes: Object.freeze({ 1: 'story', 2: 'story', 3: 'audition', 4: 'story', 5: 'review' }), fragment: 2, card: 4 }),
 s1e03: Object.freeze({ n: 3, scenes: Object.freeze({ 1: 'story', 2: 'story', 3: 'story', 4: 'story', 5: 'review' }), fragment: null, card: 4 }),
 s1e04: Object.freeze({ n: 4, scenes: Object.freeze({ 1: 'story', 2: 'story', 3: 'story', 4: 'story', 5: 'story', 6: 'review' }), fragment: null, card: 3 }),
 s1e05: Object.freeze({ n: 5, scenes: Object.freeze({ 1: 'story', 2: 'story', 3: 'story', 4: 'story', 5: 'story', 6: 'story', 7: 'story', 8: 'review' }), fragment: null, card: 5 }),
});
/** 그 화의 장면 수. 재생기와 가짜 통로가 이 수로 센다. */
export const sceneCount = (ep) => Object.keys(EPISODES[ep]?.scenes || {}).length;
/** 2화의 이름과 장면 갈래(앞서 쓰던 이름이라 남겨 둔다). 새로 쓰는 곳은 EPISODES를 본다. */
export const EPISODE = 's1e02';
export const SCENE_KINDS = EPISODES.s1e02.scenes;
export const ITEM_TYPES = Object.freeze(['actor', 'student', 'self', 'stage', 'screen', 'choice', 'fragment']);
export const DREAMS = Object.freeze(['idol', 'actor']);
export const TEAMS = Object.freeze(['rivet', 'noctin']);
/** 방(5화)의 멤버 자리. */
export const SEATS = Object.freeze(['leader', 'visual', 'maknae', 'partner']);
/** 학생 칸 여덟: 「<door>.<addr>.<team>」. 차례는 판정기의 CALL_CELLS(tools/lib/드라마판정.mjs)와 같고 첫 칸이 줄 자체의 칸이다.
 *  addr는 학생이 손위 멤버를 부르는 말의 로마자다(언니 eonni, 형 hyeong, 선배 seonbae). 언니는 늘 리벳, 형은 늘 녹틴이다. */
export const CELLS = Object.freeze(DREAMS.flatMap((door) => ['eonni.rivet', 'hyeong.noctin', 'seonbae.rivet', 'seonbae.noctin'].map((pair) => `${door}.${pair}`)));
/** 방 message의 갈래 → roomScene.lines의 kind(대본의 글 이름). */
export const ROOM_KINDS = Object.freeze({ invite: '방알림', notice: '공지', card: '카드', bubble: '방' });
// 화면 글(screen)의 모양. 값은 그 모양에 있어야 하는 칸이다.
//   chat    room:T, kind:'friends'|'class', messages:[{ from:<역|'me'>, 대사, photo? }]   단톡방. 앞 줄과 방(room.ko)이 같으면 이어서 쌓는다.
//                                                                                 photo는 그 말에 붙은 사진('media/<이름>'이나 null)이고 말 위에 작게 보인다
//   unread  counts:[38,37,36]                                                  바로 앞 chat의 마지막 말 옆에서 줄어드는 숫자
//   notice  lines:[대사 + { role:'kicker'|'title'|'body' }]                       게시판 공고
//   postit  byDream:{ idol:대사, actor:대사 }                                     방문의 쪽지
//   result  lines:[대사 + { role }]                                              결과 게시판
//   inner   byCountry:{ yes:대사, no:대사 }, countries:{ yes:[나라], no:[나라] }      속말. 확인된 나라의 학생에게만 보이고 없으면 건너뛴다
//   fridge  door?:대사, notes?:[대사 + { id, from:'me'|'neighbor' }], strike?:{ note, text }
//           기숙사 냉장고 문(3화). 첫 fridge 줄이 문 글과 쪽지로 판을 열고, 판이 이어지는 동안 다음 fridge 줄은 쪽지를 더하거나
//           앞서 붙은 쪽지(note)의 한 글자(text)에 빨간 줄을 긋는다. 셋 가운데 하나는 있어야 한다
//   chat의 kind 'dm'은 1:1 문자다(4화). room은 보낸 사람 이름이다
//   call    caller:T, lines:[T…]                                              걸려 온 통화(4화). 소리 없는 우리말 덩이 글을 화면 언어로 보인다
//   script  lines?:[대사 + { role:'line'|'struck'|'revised', of? }], margin?:[대사 + { by:<역> }]   대본 한 쪽(4화, 5화). 둘 가운데 하나는 있다.
//           앞 줄도 script면 이어서 쌓는다. revised의 of는 앞서 나온 고르기 학생 줄의 id이고, 그때는 고른 후보의 대사로 바꿔 보인다
//   room    id:<대본 줄 id>, names:{ idol:{ rivet:T, noctin:T }, actor:T }, members?:{ from, to }, message   그날 밤의 방(5화).
//           message = { kind:'invite'|'notice'|'card'|'bubble', from?:<자리>, title?:T, 대사, byTeam?, byDream? }. 앞 줄도 room이면 이어서 쌓는다.
//           names는 방의 첫 줄에 꼭 둔다
export const VIEWS = Object.freeze(['chat', 'unread', 'notice', 'postit', 'result', 'inner', 'fridge', 'call', 'script', 'room']);

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const filled = (v) => typeof v === 'string' && v.trim().length > 0;

/** 강의 하나를 끝까지 확인한다. 어긋나면 자리와 까닭을 모아 한 번에 던지고, 맞으면 셈을 돌려준다. */
export function checkStoryLesson(file) {
 const problems = [];
 const bad = (where, why) => { problems.push(`${where}: ${why}`); };
 const count = { scenes: 0, students: 0, actors: 0, sounds: 0, soundsMissing: [], stills: 0, stillsMissing: [] };
 const ids = new Set();

 const T = (v, where) => {
  if (!isObject(v)) return bad(where, '{ ko, en, mn } 묶음이 아니다');
  for (const k of ['ko', 'en', 'mn']) if (!filled(v[k])) bad(where, `${k} 글이 없다`);
 };
 const media = (v, where, kind) => {
  if (v === null) { count[kind === 'sound' ? 'soundsMissing' : 'stillsMissing'].push(where); return; }
  if (typeof v !== 'string' || !/^media\/[A-Za-z0-9_.-]+$/.test(v)) return bad(where, `'media/<이름>'이나 null이 아니다: ${JSON.stringify(v)}`);
  count[kind === 'sound' ? 'sounds' : 'stills'] += 1;
 };
 const KEYS = /\{[^}]*\}/g;
 const line = (v, where) => {
  if (!isObject(v)) return bad(where, '대사가 아니다');
  for (const [k, only] of [['text', '{이름}'], ['meaning', '{name}'], ['meaningMn', '{name}']]) {
   if (!filled(v[k])) { bad(where, `${k}가 없다`); continue; }
   for (const key of v[k].match(KEYS) || []) if (key !== only) bad(where, `${k}에 채우지 않은 자리 키가 남았다: ${key}`);
  }
 };
 const speaker = (v, where, lesson) => { if (!filled(v) || !isObject(lesson.speakers?.[v])) bad(where, `모르는 역: ${v}`); };
 const id = (v, where) => {
  if (!filled(v) || !/^[A-Za-z0-9_.-]{1,60}$/.test(v)) return bad(where, `줄 이름이 없거나 꼴이 다르다: ${v}`);
  if (ids.has(v)) bad(where, `줄 이름이 겹친다: ${v}`);
  ids.add(v);
 };

// 말하는 한 판(줄 자체, 고르기 후보, 방의 학생 칸)이 판정과 학습 기록에 닿는 칸을 모두 가졌는가.
 function spoken(one, where, { skill = true } = {}) {
  line(one, where);
  if (skill) {
   if (!filled(one.skill)) bad(where, '능력 이름(skill)이 없다. 이 줄은 학습 기록에 남지 않는다');
   if (![1, 2, 3].includes(one.difficulty)) bad(where, `난도가 1, 2, 3이 아니다: ${one.difficulty}`);
   if (!filled(one.to)) bad(where, '듣는 사람(to)이 없다');
  }
  if (!Array.isArray(one.blanks) || !one.blanks.length || one.blanks.some((b) => !filled(b) || !String(one.text).includes(b))) bad(where, '빈칸 핵심말(blanks)이 없거나 대사 글에 없다');
  if (!Number.isInteger(one.answerSec) || one.answerSec < 1) bad(where, 'answerSec이 없다');
  if (typeof one.reviewed !== 'boolean') bad(where, 'reviewed가 참거짓이 아니다');
  media(one.modelAudio ?? null, `${where} 모범 읽기`, 'sound');
  if ('spec' in one) bad(where, '판정 명세(spec)가 강의에 실렸다');
 }
 // 줄 자체의 칸이 첫 판과 같은가(고르기의 첫 후보, 방의 첫 칸). 줄을 그대로 읽는 곳이 첫 판을 보게 한다.
 const SAME = ['text', 'meaning', 'meaningMn', 'modelAudio', 'blanks', 'answerSec', 'reviewed'];
 const sameAs = (item, first, where, keys) => { for (const k of keys) if (first && JSON.stringify(item[k]) !== JSON.stringify(first[k])) bad(where, `줄 자체의 ${k}가 첫 판과 다르다`); };
 const picks = new Set();
 function student(item, where, lesson) {
  count.students += 1;
  spoken(item, where);
  if (item.take !== undefined && item.take !== true) bad(where, `해 보는 30초 표시가 true가 아니다: ${item.take}`);
  if (item.room !== undefined && item.room !== true) bad(where, `방 표시가 true가 아니다: ${item.room}`);
  if (item.pick !== undefined || item.candidates !== undefined) {
   T(item.pick, `${where} 고르는 물음`);
   if (item.room) bad(where, '방의 학생 줄은 후보를 고르지 않는다');
   if (!Array.isArray(item.candidates) || item.candidates.length !== 3) bad(where, '고칠 대사 후보가 셋이 아니다');
   else {
    item.candidates.forEach((c, k) => {
     const at = `${where} 후보 ${k + 1}`;
     if (!isObject(c)) return bad(at, '후보가 아니다');
     if (k === 0) { if (c.id !== item.id) bad(at, `첫 후보의 id가 줄 id와 다르다: ${c.id}`); } else id(c.id, at);
     spoken(c, at);
    });
    sameAs(item, item.candidates[0], where, [...SAME, 'skill', 'to', 'difficulty']);
    picks.add(item.id);
   }
  }
  if (item.room) {
   if (!SEATS.includes(item.from)) bad(where, `받는 자리가 ${SEATS.join(', ')}가 아니다: ${item.from}`);
   if (item.reaskBy !== item.from) bad(where, `방의 학생 줄은 받는 자리가 되묻는다: reaskBy ${item.reaskBy}, from ${item.from}`);
   if (!isObject(item.byCell)) bad(where, '학생 칸(byCell)이 없다');
   else {
    for (const key of Object.keys(item.byCell)) if (!CELLS.includes(key)) bad(where, `모르는 학생 칸: ${key}`);
    for (const key of CELLS) {
     const cell = item.byCell[key], at = `${where} ${key}`;
     if (!isObject(cell)) { bad(at, '학생 칸이 없다'); continue; }
     if (cell.id !== `${item.id}:${key}`) bad(at, `칸 id가 ${item.id}:${key}가 아니다: ${cell.id}`);
     spoken(cell, at, { skill: false });
     if ('to' in cell && !filled(cell.to)) bad(at, '듣는 사람(to)이 비었다');
    }
    sameAs(item, item.byCell[CELLS[0]], where, SAME);
   }
  } else if (item.from !== undefined || item.byCell !== undefined) bad(where, '방 표시(room) 없이 from이나 byCell이 있다');
  if (!Array.isArray(lesson.reasks?.[item.reaskBy])) bad(where, `되묻는 사람(reaskBy)의 되묻기가 없다: ${item.reaskBy}`);
 }
 // 일부러 틀린 내 말: 판정하지 않는 줄이라 은행과 학습 기록에 닿는 칸(능력, 듣는 사람, 녹음 상한, 빈칸, 되묻기)이 있으면 안 된다.
 function self(item, where) {
  line(item, where);
  media(item.audio ?? null, `${where} 소리`, 'sound');
  if (item.how !== undefined) T(item.how, `${where} 말투`);
  for (const k of ['skill', 'to', 'answerSec', 'reviewed', 'blanks', 'reaskBy', 'modelAudio', 'spec', 'goal']) if (k in item) bad(where, `판정하지 않는 내 말에 ${k}가 있다. 이 줄은 말한 줄로도 학습 기록으로도 세지 않는다`);
 }

 // 냉장고 판의 쪽지 이름은 판이 이어지는 동안(장면 하나) 겹치지 않아야 빨간 줄을 그을 쪽지를 찾는다.
 let notes = new Map();
 let passed = false, colored = false;
 function screen(item, where, lesson) {
  if (!VIEWS.includes(item.view)) return bad(where, `모르는 화면 글: ${item.view}`);
  const lines = (list, at, extra) => {
   if (!Array.isArray(list) || !list.length) return bad(at, '글이 없다');
   list.forEach((one, i) => { line(one, `${at}[${i}]`); extra?.(one, `${at}[${i}]`); });
  };
  if (item.view === 'chat') {
   T(item.room, `${where} 방 이름`);
   if (!['friends', 'class', 'dm'].includes(item.kind)) bad(where, `단톡방 갈래가 friends, class, dm이 아니다: ${item.kind}`);
   lines(item.messages, `${where} 말`, (m, at) => { if (m.from !== 'me') speaker(m.from, at, lesson); if ('photo' in m) media(m.photo, `${at} 사진`, 'still'); });
  } else if (item.view === 'unread') {
   if (!Array.isArray(item.counts) || item.counts.length < 2 || item.counts.some((n) => !Number.isInteger(n) || n < 0)) bad(where, '안 읽음 숫자가 없다');
  } else if (item.view === 'notice' || item.view === 'result') {
   lines(item.lines, `${where} 줄`, (l, at) => { if (!['kicker', 'title', 'body'].includes(l.role)) bad(at, `줄 구실이 kicker, title, body가 아니다: ${l.role}`); });
  } else if (item.view === 'postit') {
   for (const d of DREAMS) line(item.byDream?.[d], `${where} ${d}`);
  } else if (item.view === 'inner') {
   for (const k of ['yes', 'no']) {
    line(item.byCountry?.[k], `${where} ${k}`);
    if (!Array.isArray(item.countries?.[k]) || item.countries[k].some((c) => !filled(c))) bad(where, `${k} 나라 목록이 없다`);
   }
   const both = (item.countries?.yes || []).filter((c) => (item.countries?.no || []).includes(c));
   if (both.length) bad(where, `두 갈래에 함께 든 나라: ${both.join(', ')}`);
  } else if (item.view === 'fridge') {
   if (item.door === undefined && item.notes === undefined && item.strike === undefined) bad(where, '문 글도 쪽지도 빨간 줄도 없다');
   if (item.door !== undefined) line(item.door, `${where} 문 글`);
   if (item.notes !== undefined) lines(item.notes, `${where} 쪽지`, (note, at) => {
    if (!['me', 'neighbor'].includes(note.from)) bad(at, `쪽지를 쓴 사람이 me나 neighbor가 아니다: ${note.from}`);
    if (!filled(note.id)) return bad(at, '쪽지 이름이 없다');
    if (notes.has(note.id)) bad(at, `쪽지 이름이 겹친다: ${note.id}`);
    notes.set(note.id, note);
   });
   if (item.strike !== undefined) {
    const on = notes.get(item.strike?.note);
    if (!on) bad(`${where} 빨간 줄`, `앞서 붙은 쪽지가 아니다: ${item.strike?.note}`);
    // 볼펜 자국은 한 글자에만 긋는다(밑줄이나 형광펜처럼 글을 꾸미지 않는다).
    else if (!filled(item.strike.text) || [...item.strike.text].length !== 1 || !on.text.includes(item.strike.text)) bad(`${where} 빨간 줄`, `그 쪽지에 있는 한 글자가 아니다: ${item.strike.text}`);
   }
  } else if (item.view === 'call') {
   T(item.caller, `${where} 건 사람`);
   if (!Array.isArray(item.lines) || !item.lines.length) bad(where, '통화 글이 없다');
   else item.lines.forEach((l, i) => T(l, `${where} 통화 글[${i}]`));
  } else if (item.view === 'script') {
   if (item.lines === undefined && item.margin === undefined) bad(where, '대본 줄도 여백 글도 없다');
   if (item.lines !== undefined) lines(item.lines, `${where} 대본 줄`, (l, at) => {
    if (!['line', 'struck', 'revised'].includes(l.role)) bad(at, `줄 구실이 line, struck, revised가 아니다: ${l.role}`);
    if (l.of !== undefined && (l.role !== 'revised' || !picks.has(l.of))) bad(at, `of는 앞서 나온 고르기 학생 줄을 가리키는 revised 줄에만 둔다: ${l.of}`);
   });
   if (item.margin !== undefined) lines(item.margin, `${where} 여백 글`, (l, at) => speaker(l.by, at, lesson));
  } else if (item.view === 'room') room(item, where, lesson);
 }

 // 방(5화). 줄마다 팀 둘과 꿈 둘의 네 판을 펼쳐 모두 갖춰졌는지 본다.
 const OVERRIDE = ['title', 'text', 'meaning', 'meaningMn'];
 let roomLines = null;
 function room(item, where, lesson) {
  if (!roomLines) return bad(where, '방 줄이 roomScene이 있는 장면 밖에 있다');
  const first = !roomLines.length;
  if (first && item.names === undefined) bad(where, '방의 첫 줄에 방 이름(names)이 없다');
  if (item.names !== undefined) { for (const team of TEAMS) T(item.names?.idol?.[team], `${where} 방 이름 idol ${team}`); T(item.names?.actor, `${where} 방 이름 actor`); }
  if (item.members !== undefined && (!Number.isInteger(item.members?.from) || !Number.isInteger(item.members?.to) || item.members.from < 1 || item.members.to <= item.members.from)) bad(where, `인원 표시가 { from, to }(from < to)가 아니다: ${JSON.stringify(item.members)}`);
  const m = item.message;
  if (!isObject(m) || !Object.hasOwn(ROOM_KINDS, m.kind)) return bad(where, `방 글의 갈래가 ${Object.keys(ROOM_KINDS).join(', ')}가 아니다: ${m?.kind}`);
  roomLines.push({ id: item.id, kind: ROOM_KINDS[m.kind] });
  if (m.kind === 'invite' ? m.from !== undefined : !SEATS.includes(m.from)) bad(where, m.kind === 'invite' ? '방 알림에 쓴 사람이 있다' : `쓴 자리가 ${SEATS.join(', ')}가 아니다: ${m.from}`);
  for (const [k, by] of [['byTeam', TEAMS], ['byDream', DREAMS]]) {
   if (m[k] === undefined) continue;
   if (!isObject(m[k]) || Object.keys(m[k]).some((x) => !by.includes(x))) { bad(where, `${k}의 키가 ${by.join(', ')}가 아니다`); continue; }
   for (const [x, part] of Object.entries(m[k])) if (!isObject(part) || !Object.keys(part).length || Object.keys(part).some((f) => !OVERRIDE.includes(f))) bad(`${where} ${k}.${x}`, `${OVERRIDE.join(', ')}만 덮는다`);
  }
  for (const team of TEAMS) for (const dream of DREAMS) {
   const one = roomMessage(m, team, dream), at = `${where} ${team} ${dream}`;
   line(one, at);
   if (m.kind === 'notice' || m.kind === 'card') T(one.title, `${at} 제목`);
   else if (one.title !== undefined) bad(at, '제목은 공지와 카드에만 둔다');
  }
 }

 function items(list, where, lesson, sceneNo, shape) {
  if (!Array.isArray(list) || !list.length) return bad(where, '줄이 없다');
  list.forEach((item, i) => {
   const at = `${where}[${i}]${item?.id ? ` ${item.id}` : ''}`;
   if (!isObject(item) || !ITEM_TYPES.includes(item.type)) return bad(at, `모르는 줄 꼴: ${item?.type}`);
   id(item.id, at);
   if (colored && roomLines && (item.room || item.view === 'room')) bad(at, '멤버 색 뒤에 방 줄이 있다');
   if ('still' in item) media(item.still, `${at} 사진`, 'still');
   if (item.type === 'actor') {
    count.actors += 1;
    if (item.garbled !== undefined) T(item.garbled, `${at} 못 알아들은 말`);
    if (item.hometown !== undefined) T(item.hometown, `${at} 고향 칸 이름`);
    if (item.phone !== undefined && item.phone !== true) bad(at, `전화 표시가 true가 아니다: ${item.phone}`);
    if (item.far !== undefined && item.far !== true) bad(at, `유리벽 너머 표시가 true가 아니다: ${item.far}`);
    if (item.event !== undefined) {
     if (item.event !== 'pass') bad(at, `모르는 일: ${item.event}`);
     else if (passed) bad(at, '합격 전화가 둘이다'); else passed = true;
    }
    const splits = ['byTeam', 'byDream', 'bridge'].filter((k) => item[k] !== undefined);
    if (splits.length > 1) bad(at, `${splits.join(', ')}가 함께 있다`);
    if (item.bridge !== undefined) {
     if (!passed) bad(at, '다리 줄 앞에 합격 전화(event:\'pass\')가 없다');
     speaker(item.speaker, at, lesson);
     if ('text' in item) bad(at, '다리 줄에 갈래 밖의 대사가 있다');
     for (const way of ['toIdol', 'toActor']) { const one = item.bridge?.[way]; line(one, `${at} ${way}`); media(one?.audio ?? null, `${at} ${way} 소리`, 'sound'); }
    } else if (item.byTeam || item.byDream) {
     const [k, keys] = item.byTeam ? ['byTeam', TEAMS] : ['byDream', DREAMS];
     for (const x of keys) {
      const one = item[k][x];
      line(one, `${at} ${x}`); speaker(one?.speaker, `${at} ${x}`, lesson); media(one?.audio ?? null, `${at} ${x} 소리`, 'sound');
     }
    } else { speaker(item.speaker, at, lesson); line(item, at); media(item.audio ?? null, `${at} 소리`, 'sound'); }
   } else if (item.type === 'student') {
    student(item, at, lesson);
    if (item.room) {
     if (!roomLines) bad(at, '방의 학생 줄이 roomScene이 있는 장면 밖에 있다');
     else roomLines.push({ id: item.id, kind: '학생' });
    }
   }
   else if (item.type === 'self') self(item, at);
   else if (item.type === 'stage') {
    if (item.caption !== undefined) T(item.caption, `${at} 자막`);
    if (item.byDream !== undefined) for (const d of DREAMS) T(item.byDream?.[d], `${at} ${d} 자막`);
    if (item.inner !== undefined) line(item.inner, `${at} 속말`);
    if (item.caption !== undefined && item.byDream !== undefined) bad(at, '자막과 꿈마다의 자막이 함께 있다');
    if (item.goal !== undefined) {
     if (item.goal !== true) bad(at, `목표 표시가 true가 아니다: ${item.goal}`);
     if (item.byDream === undefined) bad(at, '시즌 목표에 문마다의 글(byDream)이 없다');
     if (item.inner !== undefined) bad(at, '시즌 목표와 속말이 함께 있다');
    }
    if (item.caption === undefined && item.byDream === undefined && item.inner === undefined && !('still' in item)) bad(at, '사진도 자막도 속말도 없다');
   } else if (item.type === 'screen') screen(item, at, lesson);
   else if (item.type === 'choice') {
    T(item.question, `${at} 물음`);
    if (!Array.isArray(item.options) || item.options.length !== 2) bad(at, '고를 것이 둘이 아니다');
    else item.options.forEach((o, k) => { if (!filled(o?.id)) bad(at, '고를 것의 이름이 없다'); T(o?.label, `${at} 고름 ${k + 1}`); items(o?.items, `${at} 고름 ${k + 1}`, lesson, sceneNo, shape); });
   } else if (item.type === 'fragment') {
    if (item.fragment === 'color') {
     if (!roomLines?.length) bad(at, '멤버 색이 방 줄 뒤에 있지 않다');
     else if (colored) bad(at, '멤버 색이 둘이다');
     colored = true;
     if (!Array.isArray(item.colors) || item.colors.length < 2) bad(at, '고를 색이 둘 이상이 아니다');
     else {
      const seen = new Set();
      item.colors.forEach((c, k) => {
       const w = `${at} 색 ${k + 1}`;
       if (!filled(c?.id) || !/^[a-z]{2,20}$/.test(c.id)) bad(w, `색 이름이 소문자 로마자가 아니다: ${c?.id}`);
       else if (seen.has(c.id)) bad(w, `색 이름이 겹친다: ${c.id}`); else seen.add(c.id);
       T(c?.name, `${w} 이름`);
       if (!/^#[0-9A-Fa-f]{6}$/.test(String(c?.hex))) bad(w, `색 값이 #RRGGBB가 아니다: ${c?.hex}`);
      });
     }
    } else if (item.fragment !== 'apply' || sceneNo !== shape.fragment) bad(at, `모르는 조각이거나 자리가 다르다: ${item.fragment}`);
   }
  });
 }

 if (!isObject(file)) throw new Error('강의 파일이 객체가 아니다');
 const shape = EPISODES[file.ep];
 if (!shape) throw new Error(`모르는 화의 강의다: ${JSON.stringify(file.ep)}. 화마다의 꼴은 lesson-shape.mjs의 EPISODES에 있다`);
 const ep = file.ep;
 if (file.version !== LESSON_VERSION) bad('version', `${LESSON_VERSION}가 아니다: ${file.version}`);
 if (!/^[0-9a-f]{16}$/.test(String(file.linesVersion))) bad('linesVersion', `은행 판 번호가 아니다: ${file.linesVersion}`);
 const lesson = isObject(file.lesson) ? file.lesson : {};
 if (lesson.id !== ep) bad('lesson.id', `${ep}가 아니다`);
 for (const k of ['tag', 'kicker']) if (!filled(lesson[k])) bad(`lesson.${k}`, '없다');
 if (lesson.tag !== undefined && lesson.tag !== `EP.0${shape.n}`) bad('lesson.tag', `EP.0${shape.n}가 아니다: ${lesson.tag}`);
 for (const k of ['title', 'hero', 'logline', 'recap']) T(lesson[k], `lesson.${k}`);
 if (!isObject(lesson.speakers)) bad('lesson.speakers', '없다');
 for (const [who, v] of Object.entries(lesson.speakers || {})) { T(v?.name, `speakers.${who}`); if (!filled(v?.label)) bad(`speakers.${who}`, 'label이 없다'); }
 for (const [who, list] of Object.entries(lesson.reasks || {})) {
  if (!Array.isArray(list) || list.length !== 3) { bad(`reasks.${who}`, '되묻기가 셋이 아니다'); continue; }
  // 방 멤버(자리 키)는 글 말풍선으로만 되묻는다. 소리 칸이 있으면 굽지 않을 소리를 기다리게 된다.
  list.forEach((r, i) => {
   if (!filled(r?.text)) bad(`reasks.${who}[${i}]`, '글이 없다');
   if (SEATS.includes(who)) { if (r && 'audio' in r) bad(`reasks.${who}[${i}]`, '방 멤버의 되묻기에 소리 칸이 있다'); }
   else media(r?.audio ?? null, `reasks.${who}[${i}]`, 'sound');
  });
 }
 if (lesson.members !== undefined) {
  for (const team of TEAMS) for (const seat of SEATS) {
   const one = lesson.members?.[team]?.[seat], at = `members.${team}.${seat}`;
   if (!isObject(one)) { bad(at, '없다'); continue; }
   T(one.name, `${at} 이름`); media(one.face ?? null, `${at} 얼굴`, 'still');
  }
 }
 for (const k of ['noteEnding', 'noteOther', 'wrap']) if (!filled(lesson.coach?.[k]?.text)) bad(`coach.${k}`, '글이 없다');
 const scenes = Array.isArray(lesson.scenes) ? lesson.scenes : [];
 const total = sceneCount(ep);
 if (scenes.length !== total) bad('scenes', `장면이 ${total}개가 아니다: ${scenes.length}`);
 scenes.forEach((s, i) => {
  const n = i + 1, at = `장면 ${n}`;
  count.scenes += 1;
  notes = new Map();
  roomLines = null;
  if (s?.roomScene !== undefined) {
   if (s?.kind !== 'story') bad(at, '방 장면이 story 장면이 아니다');
   if (s.roomScene?.id !== `${ep}.room`) bad(`${at} roomScene`, `이름이 ${ep}.room이 아니다: ${s.roomScene?.id}`);
   if (!Array.isArray(s.roomScene?.lines) || !s.roomScene.lines.length || s.roomScene.lines.some((l) => !filled(l?.id) || ![...Object.values(ROOM_KINDS), '학생'].includes(l?.kind))) bad(`${at} roomScene`, '줄 목록이 없거나 꼴이 다르다');
   if (!isObject(lesson.members)) bad(`${at} roomScene`, '방 멤버(lesson.members)가 없다');
   roomLines = [];
  }
  if (s?.n !== n || s?.id !== `${ep}.${n}`) bad(at, `차례나 이름이 다르다: ${s?.n} ${s?.id}`);
  if (s?.kind !== shape.scenes[n]) bad(at, `갈래가 ${shape.scenes[n]}가 아니다: ${s?.kind}`);
  T(s?.title, `${at} 제목`); T(s?.place, `${at} 곳`); media(s?.still ?? null, `${at} 사진`, 'still');
  if (s?.kind === 'audition') {
   for (const d of DREAMS) items(s.byDream?.[d], `${at} ${d}`, lesson, n, shape);
   // 소리에서 뺀 고향 이름은 화면의 지원서 글로만 전해진다. 그 표시가 빠지면 학생은 무엇을 읽다 멈췄는지 알 수 없다.
   if ((s.byDream?.actor || []).filter((x) => x?.hometown !== undefined).length !== 1) bad(`${at} actor`, '고향을 보이는 줄(hometown)이 하나가 아니다');
  }
  else if (s?.kind === 'story') {
   items(s.items, at, lesson, n, shape);
   const fragments = (s.items || []).filter((x) => x?.type === 'fragment' && x.fragment === 'apply');
   if (n === shape.fragment && (fragments.length !== 1 || s.items[s.items.length - 1] !== fragments[0])) bad(at, '지원서가 마지막 줄 하나가 아니다');
   if (roomLines) {
    const want = (s.roomScene?.lines || []).map((l) => `${l?.id}:${l?.kind}`).join(' '), got = roomLines.map((l) => `${l.id}:${l.kind}`).join(' ');
    if (want !== got) bad(`${at} roomScene`, `방 줄이 대본 차례와 다르다\n  대본 ${want}\n  강의 ${got}`);
   }
  } else if (s?.kind === 'review') {
   if (!Array.isArray(s.candidates) || s.candidates.length !== 5) bad(at, '처음 보는 대사가 다섯이 아니다');
   for (const c of s.candidates || []) {
    const w = `${at} ${c?.id}`;
    id(c?.id, w); T(c?.prompt, `${w} 상황`);
    if (!filled(c?.skill)) bad(w, '능력 이름(skill)이 없다');
    if (![1, 2, 3].includes(c?.difficulty)) bad(w, '난도가 없다');
    if (!filled(c?.to)) bad(w, '듣는 사람(to)이 없다');
    if (!Number.isInteger(c?.answerSec)) bad(w, 'answerSec이 없다');
    if (typeof c?.reviewed !== 'boolean') bad(w, 'reviewed가 참거짓이 아니다');
    for (const k of ['text', 'spec', 'modelAudio']) if (k in (c || {})) bad(w, `답이나 명세가 장면 자료에 실렸다(${k}). reveals에만 둔다`);
    if (!filled(file.reveals?.[c?.id]?.text)) bad(w, 'reveals에 모범 글이 없다');
    else media(file.reveals[c.id].modelAudio ?? null, `${w} 모범 읽기`, 'sound');
   }
  }
 });
 if (!filled(lesson.goalLine) || !ids.has(lesson.goalLine)) bad('goalLine', `장면에 없는 줄이다: ${lesson.goalLine}`);
 if (scenes[total - 1] && scenes[total - 1].goal !== lesson.goalLine) bad(`장면 ${total}`, '다시 할 줄이 goalLine과 다르다');
 T(lesson.card?.title, 'card.title');
 if (!Array.isArray(lesson.card?.lines) || lesson.card.lines.length !== shape.card) bad('card.lines', `${shape.card}줄이 아니다`);
 else lesson.card.lines.forEach((l, i) => { if (!filled(l?.text)) bad(`card.lines[${i}]`, '글이 없다'); else if ('meaning' in l || 'meaningMn' in l) line(l, `card.lines[${i}]`); T(l?.to, `card.lines[${i}] 듣는 사람`); });
 T(lesson.next?.title, 'next.title'); T(lesson.next?.line, 'next.line'); media(lesson.next?.image ?? null, 'next.image', 'still');
 media(lesson.assets?.poster ?? null, 'assets.poster', 'still'); media(lesson.assets?.backdrop ?? null, 'assets.backdrop', 'still');
 if (problems.length) throw new Error(`${shape.n}화 강의가 약속과 다르다(${problems.length}곳)\n- ${problems.join('\n- ')}`);
 return count;
}

/** 강의의 모든 줄을 차례로(고르기의 두 갈래와 두 꿈의 판까지). 시험과 빌드가 셀 때 쓴다. */
export function storyItems(lesson) {
 const out = [];
 const walk = (list, sceneNo) => { for (const item of list || []) { out.push({ scene: sceneNo, item }); if (item.type === 'choice') for (const o of item.options || []) walk(o.items, sceneNo); } };
 for (const s of lesson?.scenes || []) { walk(s.items, s.n); for (const d of DREAMS) walk(s.byDream?.[d], s.n); }
 return out;
}

/** 방 message 하나를 팀과 꿈(합격 뒤에는 문)으로 편다: 바탕 칸 ← byTeam[팀] ← byDream[꿈]. 재생기와 검사가 함께 쓴다. */
export function roomMessage(message, team, dream) {
 const { byTeam, byDream, ...base } = message || {};
 return { ...base, ...(byTeam?.[team] || {}), ...(byDream?.[dream] || {}) };
}

/** 학생 줄 하나가 말해질 수 있는 판들: 고르기면 후보 셋, 방이면 칸 여덟({ key, …칸 }), 아니면 줄 하나. 빌드가 은행과 견줄 때 쓴다. */
export function studentForms(item) {
 if (Array.isArray(item?.candidates)) return item.candidates;
 if (item?.room && isObject(item.byCell)) return CELLS.map((key) => ({ key, ...item.byCell[key] }));
 return [item];
}
