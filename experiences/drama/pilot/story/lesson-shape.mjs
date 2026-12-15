// 2화 강의 파일(world-lesson-s1e02.json)의 꼴. 강의를 만드는 빌드(tools/build-drama-world.mjs)와 재생기 시험이 함께 부르는 약속이다
// (experiences/drama/qa/2화재생-20261215/계약과_진행.md 6절). 모르는 줄 꼴, 빠진 말, 빠진 능력 이름이 있으면 던진다 — 화면에서 조용히 빠지지 않게.
//
//   강의 = { version:2, ep:'s1e02', linesVersion, lesson, reveals }
//   T = { ko, en, mn }                       화면 글. 셋이 모두 있어야 한다
//   대사 = { text, meaning, meaningMn }       한국어 대사와 뜻. 글에 남는 자리 키는 {이름}(뜻은 {name}) 하나뿐이다
//   소리와 사진은 'media/<이름>' 또는 null(아직 없음)
//
// lesson = { id:'s1e02', tag:'EP.02', kicker:'Episode 02', title:T, hero:T, logline:T, recap:T, goalLine,
//   speakers:{ <역>:{ name:T, label:'Taeo' } }, reasks:{ <역>:[{ text, audio } ×3] }, coach:{ noteEnding, noteOther, wrap }({ text, audio }),
//   scenes:[다섯], card:{ title:T, lines:[{ text, to:T } ×4] }, next:{ title:T, line:T, image }, assets:{ poster, backdrop } }
//
// 장면 = { n, id:'s1e02.<n>', title:T, place:T, still, kind }
//   kind 'story'     items:[줄]
//   kind 'audition'  byDream:{ idol:[줄], actor:[줄] }        3번 장면. 건너뛸 수 없다
//   kind 'review'    goal:<막힌 줄이 없을 때 다시 할 줄>, candidates:[처음 보는 대사 ×5]
//
// 줄 = { type, id, … } 여섯 꼴
//   actor     speaker, 대사, audio, still?, garbled?:T          garbled가 있으면 자막을 띄우지 않고, 소리가 없을 때만 그 글을 보인다(이모)
//             byTeam?:{ rivet:{ speaker, 대사, audio }, noctin:{…} }   팀에 따라 갈리면 위 대사 대신 이것만 둔다
//             hometown?:T   지원서의 고향 칸 이름. 그 줄이 나오는 동안 「<칸 이름> <학생이 적은 나라>」를 지원서 글 한 줄로 보인다(정 실장은 이름을 말하지 않는다).
//                           나라는 저장도 전송도 하지 않는 값이라 강의에 없고, 비어 있으면 아무것도 보이지 않는다
//   student   대사, skill, difficulty(1~3), to, modelAudio, blanks:[핵심말], answerSec, reviewed, reaskBy:<역>, goal?, noSkip?
//   stage     still?, caption?:T, holdMs?                      사진을 바꾸거나 한 줄 자막을 띄우고 저절로 넘어간다(둘 가운데 하나는 있다)
//   screen    view, still? 과 view마다의 칸(VIEWS)               눌러야 넘어간다
//   choice    question:T, options:[{ id, label:T, items:[줄] } ×2]   고른 쪽의 줄을 보인 뒤 다음 줄로 모인다
//   fragment  fragment:'apply'                                 지원서. 2번 장면의 마지막 줄

export const EPISODE = 's1e02';
export const LESSON_VERSION = 2;
export const ITEM_TYPES = Object.freeze(['actor', 'student', 'stage', 'screen', 'choice', 'fragment']);
export const SCENE_KINDS = Object.freeze({ 1: 'story', 2: 'story', 3: 'audition', 4: 'story', 5: 'review' });
export const DREAMS = Object.freeze(['idol', 'actor']);
export const TEAMS = Object.freeze(['rivet', 'noctin']);
// 화면 글(screen)의 모양. 값은 그 모양에 있어야 하는 칸이다.
//   chat    room:T, kind:'friends'|'class', messages:[{ from:<역|'me'>, 대사 }]    단톡방. 앞 줄과 방(room.ko)이 같으면 이어서 쌓는다
//   unread  counts:[38,37,36]                                                  바로 앞 chat의 마지막 말 옆에서 줄어드는 숫자
//   notice  lines:[대사 + { role:'kicker'|'title'|'body' }]                       게시판 공고
//   postit  byDream:{ idol:대사, actor:대사 }                                     방문의 쪽지
//   result  lines:[대사 + { role }]                                              결과 게시판
//   inner   byCountry:{ yes:대사, no:대사 }, countries:{ yes:[나라], no:[나라] }      속말. 확인된 나라의 학생에게만 보이고 없으면 건너뛴다
export const VIEWS = Object.freeze(['chat', 'unread', 'notice', 'postit', 'result', 'inner']);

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

 function screen(item, where, lesson) {
  if (!VIEWS.includes(item.view)) return bad(where, `모르는 화면 글: ${item.view}`);
  const lines = (list, at, extra) => {
   if (!Array.isArray(list) || !list.length) return bad(at, '글이 없다');
   list.forEach((one, i) => { line(one, `${at}[${i}]`); extra?.(one, `${at}[${i}]`); });
  };
  if (item.view === 'chat') {
   T(item.room, `${where} 방 이름`);
   if (!['friends', 'class'].includes(item.kind)) bad(where, `단톡방 갈래가 friends나 class가 아니다: ${item.kind}`);
   lines(item.messages, `${where} 말`, (m, at) => { if (m.from !== 'me') speaker(m.from, at, lesson); });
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
  }
 }

 function items(list, where, lesson, sceneNo) {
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
    if (item.byTeam) {
     for (const team of TEAMS) {
      const one = item.byTeam[team];
      line(one, `${at} ${team}`); speaker(one?.speaker, `${at} ${team}`, lesson); media(one?.audio ?? null, `${at} ${team} 소리`, 'sound');
     }
    } else { speaker(item.speaker, at, lesson); line(item, at); media(item.audio ?? null, `${at} 소리`, 'sound'); }
   } else if (item.type === 'student') student(item, at, lesson);
   else if (item.type === 'stage') {
    if (item.caption !== undefined) T(item.caption, `${at} 자막`);
    if (item.caption === undefined && !('still' in item)) bad(at, '사진도 자막도 없다');
   } else if (item.type === 'screen') screen(item, at, lesson);
   else if (item.type === 'choice') {
    T(item.question, `${at} 물음`);
    if (!Array.isArray(item.options) || item.options.length !== 2) bad(at, '고를 것이 둘이 아니다');
    else item.options.forEach((o, k) => { if (!filled(o?.id)) bad(at, '고를 것의 이름이 없다'); T(o?.label, `${at} 고름 ${k + 1}`); items(o?.items, `${at} 고름 ${k + 1}`, lesson, sceneNo); });
   } else if (item.type === 'fragment') {
    if (item.fragment !== 'apply' || sceneNo !== 2) bad(at, `모르는 조각이거나 자리가 다르다: ${item.fragment}`);
   }
  });
 }

 if (!isObject(file)) throw new Error('강의 파일이 객체가 아니다');
 if (file.version !== LESSON_VERSION) bad('version', `${LESSON_VERSION}가 아니다: ${file.version}`);
 if (file.ep !== EPISODE) bad('ep', `${EPISODE}가 아니다: ${file.ep}`);
 if (!/^[0-9a-f]{16}$/.test(String(file.linesVersion))) bad('linesVersion', `은행 판 번호가 아니다: ${file.linesVersion}`);
 const lesson = isObject(file.lesson) ? file.lesson : {};
 if (lesson.id !== EPISODE) bad('lesson.id', `${EPISODE}가 아니다`);
 for (const k of ['tag', 'kicker']) if (!filled(lesson[k])) bad(`lesson.${k}`, '없다');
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
  if (s?.n !== n || s?.id !== `${EPISODE}.${n}`) bad(at, `차례나 이름이 다르다: ${s?.n} ${s?.id}`);
  if (s?.kind !== SCENE_KINDS[n]) bad(at, `갈래가 ${SCENE_KINDS[n]}가 아니다: ${s?.kind}`);
  T(s?.title, `${at} 제목`); T(s?.place, `${at} 곳`); media(s?.still ?? null, `${at} 사진`, 'still');
  if (s?.kind === 'audition') {
   for (const d of DREAMS) items(s.byDream?.[d], `${at} ${d}`, lesson, n);
   // 소리에서 뺀 고향 이름은 화면의 지원서 글로만 전해진다. 그 표시가 빠지면 학생은 무엇을 읽다 멈췄는지 알 수 없다.
   if ((s.byDream?.actor || []).filter((x) => x?.hometown !== undefined).length !== 1) bad(`${at} actor`, '고향을 보이는 줄(hometown)이 하나가 아니다');
  }
  else if (s?.kind === 'story') {
   items(s.items, at, lesson, n);
   const fragments = (s.items || []).filter((x) => x?.type === 'fragment');
   if (n === 2 && (fragments.length !== 1 || s.items[s.items.length - 1] !== fragments[0])) bad(at, '지원서가 마지막 줄 하나가 아니다');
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
 else lesson.card.lines.forEach((l, i) => { if (!filled(l?.text)) bad(`card.lines[${i}]`, '글이 없다'); T(l?.to, `card.lines[${i}] 듣는 사람`); });
 T(lesson.next?.title, 'next.title'); T(lesson.next?.line, 'next.line'); media(lesson.next?.image ?? null, 'next.image', 'still');
 media(lesson.assets?.poster ?? null, 'assets.poster', 'still'); media(lesson.assets?.backdrop ?? null, 'assets.backdrop', 'still');
 if (problems.length) throw new Error(`2화 강의가 약속과 다르다(${problems.length}곳)\n- ${problems.join('\n- ')}`);
 return count;
}

/** 강의의 모든 줄을 차례로(고르기의 두 갈래와 두 꿈의 판까지). 시험과 빌드가 셀 때 쓴다. */
export function storyItems(lesson) {
 const out = [];
 const walk = (list, sceneNo) => { for (const item of list || []) { out.push({ scene: sceneNo, item }); if (item.type === 'choice') for (const o of item.options || []) walk(o.items, sceneNo); } };
 for (const s of lesson?.scenes || []) { walk(s.items, s.n); for (const d of DREAMS) walk(s.byDream?.[d], s.n); }
 return out;
}
