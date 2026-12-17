// 이야기 강의 파일(world-lesson-<화>.json)의 꼴. 강의를 만드는 빌드(tools/build-drama-world.mjs)와 재생기 시험이 함께 부르는 약속이다
// (experiences/drama/qa/2화재생-20261215/계약과_진행.md 6절, 3화는 장 261217-LIFE-seoul-drama-ep3-play의 「새로 그리는 것」).
// 모르는 화, 모르는 줄 꼴, 빠진 말, 빠진 능력 이름이 있으면 던진다 — 화면에서 조용히 빠지지 않게.
//
//   강의 = { version:2, ep:'s1e02'|'s1e03', linesVersion, lesson, reveals }
//   T = { ko, en, mn }                       화면 글. 셋이 모두 있어야 한다
//   대사 = { text, meaning, meaningMn }       한국어 대사와 뜻. 글에 남는 자리 키는 {이름}(뜻은 {name}) 하나뿐이다
//   소리와 사진은 'media/<이름>' 또는 null(아직 없음)
//
// lesson = { id:<화>, tag:'EP.0N', kicker:'Episode 0N', title:T, hero:T, logline:T, recap:T, goalLine,
//   speakers:{ <역>:{ name:T, label:'Taeo' } }, reasks:{ <역>:[{ text, audio } ×3] }, coach:{ noteEnding, noteOther, wrap }({ text, audio }),
//   scenes:[다섯], card:{ title:T, lines:[{ text, to:T, meaning?, meaningMn? } ×4] }, next:{ title:T, line:T, image }, assets:{ poster, backdrop } }
//   card의 줄이 설명하는 문장이면 뜻(meaning, meaningMn)도 함께 둔다(3화). 배운 대사를 그대로 옮긴 줄(2화)에는 두지 않는다
//
// 장면 = { n, id:'<화>.<n>', title:T, place:T, still, kind }      장면마다의 갈래는 화마다 다르다(EPISODES)
//   kind 'story'     items:[줄]
//   kind 'audition'  byDream:{ idol:[줄], actor:[줄] }        2화 3번 장면. 건너뛸 수 없다
//   kind 'review'    goal:<막힌 줄이 없을 때 다시 할 줄>, candidates:[처음 보는 대사 ×5]
//
// 줄 = { type, id, … } 일곱 꼴
//   actor     speaker, 대사, audio, still?, garbled?:T          garbled가 있으면 자막을 띄우지 않고, 소리가 없을 때만 그 글을 보인다(이모)
//             byTeam?:{ rivet:{ speaker, 대사, audio }, noctin:{…} }   팀에 따라 갈리면 위 대사 대신 이것만 둔다
//             hometown?:T   지원서의 고향 칸 이름. 그 줄이 나오는 동안 「<칸 이름> <학생이 적은 나라>」를 지원서 글 한 줄로 보인다(정 실장은 이름을 말하지 않는다).
//                           나라는 저장도 전송도 하지 않는 값이라 강의에 없고, 비어 있으면 아무것도 보이지 않는다
//             phone?:true   전화 너머로 들리는 말. 자막의 이름 옆에 통화 표시를 단다(3화)
//   student   대사, skill, difficulty(1~3), to, modelAudio, blanks:[핵심말], answerSec, reviewed, reaskBy:<역>, goal?, noSkip?
//   self      대사, audio, how?:T                             일부러 틀린 내 말(3화). 내 줄처럼 보이고 모범 읽기 소리로 들려주지만 마이크를 켜지 않고,
//                                                            판정하지도 학습 기록에 남기지도 않는다. 말한 줄로 세지 않는다
//   stage     still?, caption?:T, byDream?:{ idol:T, actor:T }, holdMs?   사진을 바꾸거나 한 줄 자막을 띄우고 저절로 넘어간다(셋 가운데 하나는 있다).
//                                                            byDream은 꿈마다 다른 자막이다(첫 오디션의 꿈으로 고른다)
//   screen    view, still? 과 view마다의 칸(VIEWS)               눌러야 넘어간다
//   choice    question:T, options:[{ id, label:T, items:[줄] } ×2]   고른 쪽의 줄을 보인 뒤 다음 줄로 모인다
//   fragment  fragment:'apply'                                 지원서. 2화 2번 장면의 마지막 줄

export const LESSON_VERSION = 2;
/** 화마다의 꼴. scenes는 장면 차례마다의 갈래, fragment는 지원서가 마지막 줄로 오는 장면(없으면 null). */
export const EPISODES = Object.freeze({
 s1e02: Object.freeze({ n: 2, scenes: Object.freeze({ 1: 'story', 2: 'story', 3: 'audition', 4: 'story', 5: 'review' }), fragment: 2 }),
 s1e03: Object.freeze({ n: 3, scenes: Object.freeze({ 1: 'story', 2: 'story', 3: 'story', 4: 'story', 5: 'review' }), fragment: null }),
});
/** 2화의 이름과 장면 갈래(앞서 쓰던 이름이라 남겨 둔다). 새로 쓰는 곳은 EPISODES를 본다. */
export const EPISODE = 's1e02';
export const SCENE_KINDS = EPISODES.s1e02.scenes;
export const ITEM_TYPES = Object.freeze(['actor', 'student', 'self', 'stage', 'screen', 'choice', 'fragment']);
export const DREAMS = Object.freeze(['idol', 'actor']);
export const TEAMS = Object.freeze(['rivet', 'noctin']);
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
export const VIEWS = Object.freeze(['chat', 'unread', 'notice', 'postit', 'result', 'inner', 'fridge']);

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

 function student(item, where, lesson) {
  count.students += 1;
  line(item, where);
  if (!filled(item.skill)) bad(where, '능력 이름(skill)이 없다. 이 줄은 학습 기록에 남지 않는다');
  if (![1, 2, 3].includes(item.difficulty)) bad(where, `난도가 1, 2, 3이 아니다: ${item.difficulty}`);
  if (!filled(item.to)) bad(where, '듣는 사람(to)이 없다');
  if (!Array.isArray(item.blanks) || !item.blanks.length || item.blanks.some((b) => !filled(b) || !String(item.text).includes(b))) bad(where, '빈칸 핵심말(blanks)이 없거나 대사 글에 없다');
  if (!Number.isInteger(item.answerSec) || item.answerSec < 1) bad(where, 'answerSec이 없다');
  if (typeof item.reviewed !== 'boolean') bad(where, 'reviewed가 참거짓이 아니다');
  if (!Array.isArray(lesson.reasks?.[item.reaskBy])) bad(where, `되묻는 사람(reaskBy)의 되묻기가 없다: ${item.reaskBy}`);
  media(item.modelAudio ?? null, `${where} 모범 읽기`, 'sound');
  if ('spec' in item) bad(where, '판정 명세(spec)가 강의에 실렸다');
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
 function screen(item, where, lesson) {
  if (!VIEWS.includes(item.view)) return bad(where, `모르는 화면 글: ${item.view}`);
  const lines = (list, at, extra) => {
   if (!Array.isArray(list) || !list.length) return bad(at, '글이 없다');
   list.forEach((one, i) => { line(one, `${at}[${i}]`); extra?.(one, `${at}[${i}]`); });
  };
  if (item.view === 'chat') {
   T(item.room, `${where} 방 이름`);
   if (!['friends', 'class'].includes(item.kind)) bad(where, `단톡방 갈래가 friends나 class가 아니다: ${item.kind}`);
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
  }
 }

 function items(list, where, lesson, sceneNo, shape) {
  if (!Array.isArray(list) || !list.length) return bad(where, '줄이 없다');
  list.forEach((item, i) => {
   const at = `${where}[${i}]${item?.id ? ` ${item.id}` : ''}`;
   if (!isObject(item) || !ITEM_TYPES.includes(item.type)) return bad(at, `모르는 줄 꼴: ${item?.type}`);
   id(item.id, at);
   if ('still' in item) media(item.still, `${at} 사진`, 'still');
   if (item.type === 'actor') {
    count.actors += 1;
    if (item.garbled !== undefined) T(item.garbled, `${at} 못 알아들은 말`);
    if (item.hometown !== undefined) T(item.hometown, `${at} 고향 칸 이름`);
    if (item.phone !== undefined && item.phone !== true) bad(at, `전화 표시가 true가 아니다: ${item.phone}`);
    if (item.byTeam) {
     for (const team of TEAMS) {
      const one = item.byTeam[team];
      line(one, `${at} ${team}`); speaker(one?.speaker, `${at} ${team}`, lesson); media(one?.audio ?? null, `${at} ${team} 소리`, 'sound');
     }
    } else { speaker(item.speaker, at, lesson); line(item, at); media(item.audio ?? null, `${at} 소리`, 'sound'); }
   } else if (item.type === 'student') student(item, at, lesson);
   else if (item.type === 'self') self(item, at);
   else if (item.type === 'stage') {
    if (item.caption !== undefined) T(item.caption, `${at} 자막`);
    if (item.byDream !== undefined) for (const d of DREAMS) T(item.byDream?.[d], `${at} ${d} 자막`);
    if (item.caption !== undefined && item.byDream !== undefined) bad(at, '자막과 꿈마다의 자막이 함께 있다');
    if (item.caption === undefined && item.byDream === undefined && !('still' in item)) bad(at, '사진도 자막도 없다');
   } else if (item.type === 'screen') screen(item, at, lesson);
   else if (item.type === 'choice') {
    T(item.question, `${at} 물음`);
    if (!Array.isArray(item.options) || item.options.length !== 2) bad(at, '고를 것이 둘이 아니다');
    else item.options.forEach((o, k) => { if (!filled(o?.id)) bad(at, '고를 것의 이름이 없다'); T(o?.label, `${at} 고름 ${k + 1}`); items(o?.items, `${at} 고름 ${k + 1}`, lesson, sceneNo, shape); });
   } else if (item.type === 'fragment') {
    if (item.fragment !== 'apply' || sceneNo !== shape.fragment) bad(at, `모르는 조각이거나 자리가 다르다: ${item.fragment}`);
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
  list.forEach((r, i) => { if (!filled(r?.text)) bad(`reasks.${who}[${i}]`, '글이 없다'); media(r?.audio ?? null, `reasks.${who}[${i}]`, 'sound'); });
 }
 for (const k of ['noteEnding', 'noteOther', 'wrap']) if (!filled(lesson.coach?.[k]?.text)) bad(`coach.${k}`, '글이 없다');
 const scenes = Array.isArray(lesson.scenes) ? lesson.scenes : [];
 if (scenes.length !== 5) bad('scenes', `장면이 다섯이 아니다: ${scenes.length}`);
 scenes.forEach((s, i) => {
  const n = i + 1, at = `장면 ${n}`;
  count.scenes += 1;
  notes = new Map();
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
   const fragments = (s.items || []).filter((x) => x?.type === 'fragment');
   if (n === shape.fragment && (fragments.length !== 1 || s.items[s.items.length - 1] !== fragments[0])) bad(at, '지원서가 마지막 줄 하나가 아니다');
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
 if (scenes[4] && scenes[4].goal !== lesson.goalLine) bad('장면 5', '다시 할 줄이 goalLine과 다르다');
 T(lesson.card?.title, 'card.title');
 if (!Array.isArray(lesson.card?.lines) || lesson.card.lines.length !== 4) bad('card.lines', '네 줄이 아니다');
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
