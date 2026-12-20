// 6화부터 8화까지의 강의 원천(content-ep06.mjs …)이 함께 쓰는 손(장 docs/오리진/판/261220-LIFE-seoul-drama-ep6-8-play.md의 「강의 파일의 새 꼴」).
// 대본과 몽골어 짝과 녹음 목록을 받아, 대본의 줄 하나를 강의의 줄 하나로 바꾸는 함수들을 돌려준다. 화마다 다른 것(장면, 자막 글, 사진 자리)은 그 화의 원천에 있다.
// 빌드와 시험만 부르고 공개판에는 싣지 않는다. 지키는 것은 2화부터 5화의 원천과 같다:
//   대사, 영어 뜻, 능력, 판정 명세는 대본에서 오고 여기서 다시 적지 않는다. 몽골어 짝의 한국어가 지금 글과 다르거나, 짝이 없거나, 남으면 던진다.
//   소리는 녹음 목록의 사람(파일 머리)과 글로 찾는다. 없으면 던진다.
import { 자리사람, 자리채우기, 팀값 } from '../../s1/인물표.mjs';
import { dramaReviewRows, dramaSpecOf } from '../../../../tools/lib/drama-spec-review-unit.mjs';
import { CALL_CELLS, callCellId, expandCallCell } from '../../../../tools/lib/드라마판정.mjs';
import { cellKey, DREAM_OF, REGISTER_OF, soundKey } from './recordings-ep06.mjs';

export const media = (file) => `media/${file}`;
export const DREAM_KEYS = Object.freeze(Object.values(DREAM_OF));
/** 대본의 멤버 자리 → 강의의 자리 이름(lesson-shape.mjs의 SEATS). */
export const SEATS = Object.freeze({ 리더: 'leader', 비주얼: 'visual', 막내: 'maknae', 상대역: 'partner' });
/** 대본의 방 줄 꼴(글) → 방 message의 갈래. */
export const ROOM_KINDS = Object.freeze({ 방: 'bubble', 방알림: 'invite', 공지: 'notice', 카드: 'card' });
const CARD_DIFFICULTY = 1;                       // 1화가 장면의 대사 카드 줄에 주는 난도와 같다. 대본에 난도가 적힌 줄은 그 값을 쓴다
const TEAM_KEYS = /\{(리더|비주얼|막내|상대역|다른팀리더|팀|다른팀)\}/;
const relatesToKey = (blank, keys) => keys.some((k) => k.word.includes(blank) || blank.includes(k.word) || (k.alts || []).some((a) => blank.includes(a)));
/** 팀마다, 꿈마다 같은 꼴을 만든다. */
export const eachTeam = (fn) => Object.fromEntries(팀값.map((team) => [team, fn(team)]));
export const eachDream = (fn) => Object.fromEntries(DREAM_KEYS.map((dream) => [dream, fn(dream)]));
export const seatName = (team, 자리) => 자리사람(team, 자리);

/**
 * script 대본, mn 몽골어 짝, text 화면 글 { key: [한국어, 영어] }, en 대본에서 한국어가 오는 글의 영어, files 녹음 목록, headOf(역) 파일 머리,
 * blanks 학생 줄 id → 빈칸, reaskBy 학생 줄 id → 되묻는 사람, reusedModels 앞 화의 모범 읽기를 쓰는 줄, modelFiles 그 줄 id → 파일 이름, goalLine 목표 줄,
 * soundText 자막과 다르게 굽는 줄의 소리 글(8화의 학생 이름을 부르는 줄. 이름은 소리로 부르지 않는다).
 */
export function createKit({ script, mn, text, en = {}, files, headOf, teamRoles, blanks, reaskBy, modelFiles = {}, goalLine, soundText = (t) => t }) {
 const used = new Set();
 const mnOf = (key, ko) => {
  const pair = Object.hasOwn(mn, key) ? mn[key] : null;
  if (!Array.isArray(pair) || typeof pair[1] !== 'string' || !pair[1].trim()) throw new Error(`몽골어 짝이 없다: ${key}. ${ko}`);
  if (pair[0] !== ko) throw new Error(`몽골어 짝의 한국어가 지금 글과 다르다: ${key}. 글을 고쳤으면 몽골어도 다시 옮긴다(지금 글: ${ko})`);
  used.add(key);
  return pair[1];
 };
 const T = (key, ko = text[key]?.[0], english = text[key]?.[1] ?? en[key]) => {
  if (!ko || !english) throw new Error(`화면 글이 없다: ${key}`);
  const t = { ko, en: english, mn: mnOf(key, ko) };
  if (/[{}]/.test(t.ko + t.en + t.mn)) throw new Error(`화면 글에 채워지지 않는 자리 키가 남았다: ${key}`);
  return t;
 };
 // 자막 하나. 글이 꿈마다(<key>.idol), 팀마다(<key>.rivet) 갈려 있으면 그 갈래대로 묶는다. 재생기가 지금 꿈과 팀으로 편다(flow.mjs settle).
 const has = (key) => Object.keys(text).some((k) => k === key || k.startsWith(`${key}.`));
 const caption = (key) => {
  if (text[key]) return T(key);
  if (has(`${key}.idol`)) return eachDream((d) => caption(`${key}.${d}`));
  if (has(`${key}.rivet`)) return eachTeam((t) => caption(`${key}.${t}`));
  throw new Error(`자막 글이 없다: ${key}`);
 };
 const said = (key, row) => ({ text: row.말, meaning: row.뜻, meaningMn: mnOf(key, row.말) });
 const startsWith = (row, head) => { if (!String(row.지문 ?? '').startsWith(head)) throw new Error(`자막으로 옮긴 지문이 대본과 다르다: 「${head}」로 시작해야 하는데 「${row.지문 ?? ''}」이다`); };

 // ── 소리 ──
 const bySound = new Map(files.filter((f) => f.kind !== 'model').map((f) => [soundKey(f.head, f.text), f]));
 const soundOf = (head, said) => { const t = soundText(said), f = bySound.get(soundKey(head, t)); if (!f) throw new Error(`녹음 목록에 없는 말이다: ${head} 「${t}」`); return f; };
 const idOf = (f) => f.file.replace(/\.mp3$/, '');
 const model = (pred, what) => {
  const hits = files.filter((f) => f.kind === 'model' && pred(f));
  if (hits.length !== 1) throw new Error(`모범 읽기를 하나로 찾지 못했다(${hits.length}개): ${what}`);
  return media(hits[0].file);
 };
 const modelOf = (id, pred = () => true) => (modelFiles[id] ? media(modelFiles[id]) : model((f) => f.id === id && pred(f), id));

 // ── 상대의 말 ──
 // 갈래는 팀, 꿈, 고른 것, 들은 말 차례로 안쪽에 겹친다(lesson-shape.mjs 머리글). 말 하나의 몽골어 열쇠는 팀과 상관없는 이름이다(같은 글은 한 번만 옮긴다).
 const lineKey = (role, t) => { const head = headOf(role), f = soundOf(teamRoles.includes(role) ? `${head}-${팀값[0]}` : head, t); return idOf(f).replace(`-${팀값[0]}-`, '-'); };
 // named: 멤버나 팀 이름이 든 팀 역의 말(8화의 무대 인사). 팀마다 글이 다르므로 몽골어 열쇠 끝에 팀을 붙인다.
 const voiced = (role, t, team, named = false) => {
  const head = teamRoles.includes(role) ? `${headOf(role)}-${team}` : headOf(role), f = soundOf(head, t.말);
  return { ...said(named ? `${idOf(f).replace(`-${team}-`, '-')}.${team}` : lineKey(role, t.말), t), audio: media(f.file) };
 };
 function speech(row, team, named = false) {
  const pack = (t) => voiced(row.누가, t, team, named);
  if (row.꿈판) return { byDream: Object.fromEntries(Object.entries(DREAM_OF).map(([part, dream]) => [dream, pack({ 말: row.꿈판[part]?.말 ?? row.말, 뜻: row.꿈판[part]?.뜻 ?? row.뜻 })])) };
  if (row.후보별) {
   const ids = pickIds.get(row.물음 ?? lastPick);
   if (!ids || ids.length !== row.후보별.length) throw new Error(`후보별 말이 앞의 고르기와 짝이 맞지 않는다: ${row.말}`);
   return { byPick: { of: ids[0], lines: Object.fromEntries(row.후보별.map((t, i) => [ids[i], pack(t)])) } };
  }
  if (row.들리면) return { heard: { of: row.물음, any: [...row.들리면], yes: pack(row), no: pack(row.그밖) } };
  return pack(row);
 }
 const filledFor = (row, team) => ({ ...row, 말: 자리채우기(row.말, team), 뜻: 자리채우기(row.뜻, team, 'en'),
  ...(row.꿈판 ? { 꿈판: Object.fromEntries(Object.entries(row.꿈판).map(([part, t]) => [part, { ...t, 말: 자리채우기(t.말, team), 뜻: 자리채우기(t.뜻, team, 'en') }])) } : {}) });
 /** 상대의 줄 하나. id는 소리 이름에서 팀을 뺀 것이고, 같은 소리가 두 번 나오면 부르는 쪽이 at으로 이름을 바꾼다. */
 function actor(row, { id = lineKey(row.누가, 자리채우기(row.꿈판?.아이돌?.말 ?? row.말, 팀값[0])), ...more } = {}) {
  const head = headOf(row.누가), only = row.문 ? { only: DREAM_OF[row.문] } : {};
  // 팀이 정해진 사람이 아닌데 팀 이름을 부르는 줄(7화 정 실장의 소개)은 팀마다 채운 글과 소리다.
  const named = TEAM_KEYS.test(JSON.stringify([row.말, row.꿈판 ?? null]));
  if (!teamRoles.includes(row.누가) && named) return { type: 'actor', id, byTeam: eachTeam((team) => ({ speaker: head, ...speech(filledFor(row, team), null) })), ...only, ...more };
  if (!teamRoles.includes(row.누가)) return { type: 'actor', id, speaker: head, ...speech(row, null), ...only, ...more };
  return { type: 'actor', id, byTeam: eachTeam((team) => ({ speaker: `${head}-${team}`, ...speech(named ? filledFor(row, team) : row, team, named) })), ...only, ...more };
 }

 // ── 나의 말 ──
 const entries = new Map(dramaReviewRows(script).map((e) => [e.row.id, e]));
 const specOf = (id) => { const e = entries.get(id); if (!e) throw new Error(`대본 검수 줄에 없는 학생 줄이다: ${id}`); return dramaSpecOf(e); };
 const specs = new Map(), pickIds = new Map();
 let lastPick = null;
 const blanksOf = (id, keys, line) => {
  const list = blanks[id];
  if (!list) throw new Error(`빈칸을 정하지 않은 학생 줄이다: ${id}`);
  for (const b of list) {
   if (!relatesToKey(b, keys)) throw new Error(`빈칸이 판정 명세의 핵심 말과 겹치지 않는다: ${id} ${b}`);
   if (!line.includes(b)) throw new Error(`빈칸이 대사에 없다: ${id} ${b}`);
  }
  return [...list];
 };
 const asks = (id) => { const by = reaskBy[id]; if (!by) throw new Error(`되묻는 사람을 정하지 않은 학생 줄이다: ${id}`); return by; };
 // 부르는 말 칸(<문>.<addr>.<팀>)마다 펼친 대사와 칸 항목 id. 말하기 서버의 은행과 같은 함수로 편다. 방의 답과 방 밖의 부르는 줄이 함께 쓴다.
 function cellStudent(row, extra) {
  const meaningMn = mnOf(row.id, row.말), spec = specOf(row.id);
  const byCell = Object.fromEntries(CALL_CELLS.map((cell) => {
   const id = callCellId(row.id, cell), key = cellKey(cell);
   const cellSpec = { ...expandCallCell(spec, { ...cell, name: 자리사람(cell.team, spec.상대).이름 }), id };
   specs.set(id, { kind: 'scene', text: cellSpec.line, spec: cellSpec });
   return [key, { id, text: cellSpec.line, meaning: row.뜻, meaningMn, modelAudio: modelOf(row.id, (f) => f.cells?.includes(key)), blanks: blanksOf(row.id, row.명세.keys, cellSpec.line) }];
  }));
  const { id: _cell, ...first } = byCell[cellKey(CALL_CELLS[0])];
  return { type: 'student', id: row.id, ...first, skill: row.능력, difficulty: row.난도 ?? CARD_DIFFICULTY, to: row.명세.to, reaskBy: asks(row.id), ...(row.id === goalLine ? { goal: true } : {}), byCell, ...extra };
 }
 /** 학생의 줄 하나. 후보가 있으면 고르기(pick은 물음, art는 후보마다의 그림과 이름, options는 앞 화에서 고른 줄을 다시 말하는 슬롯의 후보들), 꿈판이 있으면 문마다의 모범, 부르는 말이 있으면 칸마다 편다. */
 function student(row, { pick = null, art = null, options = null, ...more } = {}) {
  if (row.방 === true) {
   const seat = SEATS[row.명세.상대];
   if (!seat || asks(row.id) !== seat) throw new Error(`방 학생 줄의 받는 사람이 멤버 자리가 아니다: ${row.id} ${row.명세.상대}`);
   return cellStudent(row, { room: true, from: seat, ...more });
  }
  if (row.명세.부르는말 != null) return cellStudent(row, more);
  specs.set(row.id, { kind: 'scene', text: row.말, spec: specOf(row.id) });
  const head = { skill: row.능력, difficulty: row.난도 ?? CARD_DIFFICULTY, to: row.명세.to };
  const item = {
   type: 'student', id: row.id, ...said(row.id, row), ...head, modelAudio: row.꿈판 ? modelOf(row.id, (f) => f.dream === 'actor') : modelOf(row.id), blanks: blanksOf(row.id, row.명세.keys, row.말),
   reaskBy: asks(row.id), ...(row.id === goalLine ? { goal: true } : {}), ...(row.가족자리 ? { familySeat: true } : {}), ...more,
  };
  if (row.꿈판) {
   // 대본의 원래 글은 은행에 오른 글(배우 문)이고 꿈판은 달라지는 문의 것만 적혀 있다. 판정 id와 명세는 하나다.
   item.byDream = Object.fromEntries(Object.entries(DREAM_OF).map(([part, dream]) => {
    const t = row.꿈판[part] ?? row;
    return [dream, { ...said(t === row ? row.id : `${row.id}.${dream}`, t), modelAudio: modelOf(row.id, (f) => f.dream === dream), blanks: blanksOf(row.id, row.명세.keys, t.말) }];
   }));
  }
  const 후보 = row.후보 ?? options;
  if (!Array.isArray(후보)) return item;
  const candidates = 후보.map((c, k) => {
   const id = k === 0 ? row.id : `${row.id}-c${k + 1}`;
   if (k === 0 && (c.말 !== row.말 || JSON.stringify(c.명세) !== JSON.stringify(row.명세))) throw new Error(`첫 후보가 줄 자체와 다르다: ${row.id}`);
   if (k > 0) specs.set(id, { kind: 'scene', text: c.말, spec: specOf(id) });
   return { id, ...said(id, c), skill: c.능력 ?? row.능력, to: c.명세.to, difficulty: c.난도 ?? head.difficulty, modelAudio: modelOf(id), blanks: blanksOf(id, c.명세.keys, c.말), ...(art ? art[k] : {}) };
  });
  pickIds.set(row.id, candidates.map((c) => c.id)); lastPick = row.id;
  return { ...item, pick, candidates };
 }
 /** 판정하지 않는 내 말. 은행에 없고 모범 읽기 목소리로만 들려준다. */
 function self(row, id) {
  if (row.판정 !== undefined && row.판정 !== false) throw new Error(`판정하지 않는 내 말이 아니다: ${row.말}`);
  // 팀 이름을 부르는 인사(8화)는 팀마다 채운 글과 소리다.
  if (TEAM_KEYS.test(row.말)) return { type: 'self', id, byTeam: eachTeam((team) => { const one = filledFor(row, team); return { ...said(`${id}.${team}`, one), audio: modelOf(`${id}.${team}`) }; }) };
  return { type: 'self', id, ...said(id, row), audio: modelOf(id) };
 }
 /** 가족에게 소리 내어 하는 말(8화). 녹음도 판정도 하지 않고 소리 파일도 없다. 말하지 않고 넘어갈 수 있다. */
 function aloud(row, id) {
  if (row.가족 !== true || row.건너뛰기 !== true || row.판정 !== false || row.글로 !== true) throw new Error(`가족에게 하는 말이 아니다: ${row.말}`);
  return { type: 'self', id, aloud: true, family: true, skippable: true, ...said(id, row) };
 }
 /** 글로 보내는 내 말(7화의 방과 엄마에게 쓰는 문자). 소리도 판정도 없고, 누르면 휴대폰에 내 말풍선으로 남는다. typed는 어디에 보내는지다. */
 function typed(row, id, where, more = {}) {
  if (row.판정 !== false || row.글로 !== true) throw new Error(`글로 보내는 내 말이 아니다: ${row.말}`);
  const forms = row.꿈판 ? { byDream: Object.fromEntries(Object.entries(DREAM_OF).map(([part, dream]) => { const t = row.꿈판[part] ?? row; return [dream, said(t === row ? id : `${id}.${dream}`, t)]; })) } : {};
  return { type: 'self', id, typed: where, ...said(id, row), ...forms, ...(row.가족 ? { family: true } : {}), ...(row.건너뛰기 ? { skippable: true } : {}), ...more };
 }

 // ── 종이(7화부터) ──
 // 대본의 글 하나를 종이의 줄들로 나눈다. 한국어와 영어가 같은 수로 나뉘어야 하고, 이어 붙이면 대본의 글 그대로다. 「제목: 본문」 꼴이면 앞을 제목으로 둔다.
 // 영어의 「9 a.m. to noon」은 문장 끝이 아니므로 다음 글자가 큰 글자일 때만 나눈다.
 const PIECE = { ko: /(?<=[.!?])\s+/u, en: /(?<=[.!?])\s+(?=[A-Z0-9"])/u };
 function pieces(row, { headed = false, whole = false } = {}) {
  const cut = (text, lang) => {
   const at = headed ? text.indexOf(': ') : -1;
   if (headed && at < 0) throw new Error(`제목이 없는 글이다: ${text}`);
   const body = at < 0 ? text : text.slice(at + 2);
   return [...(at < 0 ? [] : [text.slice(0, at)]), ...(whole ? [body] : body.split(body.includes('\n') ? '\n' : PIECE[lang]))];
  };
  const ko = cut(row.말, 'ko'), en = cut(row.뜻, 'en');
  if (ko.length !== en.length) throw new Error(`종이의 줄 수가 한국어와 영어에서 다르다(${ko.length}, ${en.length}): ${row.말}`);
  return ko.map((text, i) => ({ 말: text, 뜻: en[i] }));
 }
 /** 종이 하나. label은 무슨 종이인지(T), title과 lines는 pieces()가 나눈 글이다. 줄마다 role(line, struck, revised)을 단다. */
 const paper = (id, label, { title = null, lines }) => ({ type: 'screen', id, view: 'paper', label, ...(title ? { title: title.byDream ? title : said(`${id}.title`, title) } : {}),
  lines: lines.map(({ role = 'line', ...row }, i) => ({ ...said(`${id}.${i + 1}`, row), role })) });

 // ── 방 ──
 // 방 이름은 첫 줄에 한 번, 인원이 바뀌는 방(5화)만 members를 둔다.
 function roomNames(방이름, actorEn) {
  if (방이름.아이돌 !== '{팀}') throw new Error(`아이돌 문의 방 이름이 팀 이름이 아니다: ${방이름.아이돌}`);
  return { idol: eachTeam((team) => T(`room.${team}`, 자리채우기('{팀}', team), 자리채우기('{team}', team, 'en'))), actor: T('room.actor', 방이름.배우, actorEn) };
 }
 function roomMessage(row) {
  const kind = ROOM_KINDS[row.글], key = `room-${row.id.split('-').at(-1)}`, message = { kind };
  if (kind !== 'invite') { message.from = SEATS[row.쓴사람]; if (!message.from) throw new Error(`방에 모르는 사람이 있다: ${row.쓴사람}`); }
  const titledByDream = Object.keys(DREAM_OF).every((part) => row.꿈판?.[part]?.제목);
  if ((kind === 'notice' || kind === 'card') && row.제목 && !titledByDream) message.title = T(`${key}.title`, row.제목, row.제목뜻);
  if (TEAM_KEYS.test(row.말)) message.byTeam = eachTeam((team) => { const ko = 자리채우기(row.말, team); return { text: ko, meaning: 자리채우기(row.뜻, team, 'en'), meaningMn: mnOf(`${key}.${team}`, ko) }; });
  else Object.assign(message, said(key, row));
  if (row.꿈판) message.byDream = Object.fromEntries(Object.entries(row.꿈판).map(([part, v]) => {
   const dream = DREAM_OF[part], one = {};
   if (!dream) throw new Error(`방 줄의 모르는 꿈판: ${part}`);
   if (v.제목) one.title = T(`${key}.title.${dream}`, v.제목, v.제목뜻);
   if (v.말) Object.assign(one, said(`${key}.${dream}`, v));
   return [dream, one];
  }));
  return message;
 }

 // ── 처음 보는 대사와 되묻기 ──
 const unseen = (row) => { specs.set(row.id, { kind: 'unseen', text: row.말, spec: specOf(row.id) }); return { id: row.id, prompt: T(`${row.id}.prompt`), skill: row.능력, difficulty: row.난도, to: row.명세.to }; };
 const reveals = () => Object.fromEntries(script.처음보는대사.map((row) => [row.id, { text: row.말, modelAudio: modelOf(row.id) }]));
 /** 소리로 되묻는 셋. reused는 앞 화 녹음을 쓰는 자리(파일 이름)이고 없으면 이 화의 녹음이다. */
 const reask = (head, lines, reused = []) => {
  if (!Array.isArray(lines) || lines.length !== 3) throw new Error(`되묻기가 셋이 아니다: ${head}`);
  return lines.map((line, i) => ({ text: line, audio: media(reused[i] ?? soundOf(head, line).file), speaker: head }));
 };
 /** 짝을 다 썼는지 마지막에 본다. */
 const finish = () => { const left = Object.keys(mn).filter((key) => !used.has(key)); if (left.length) throw new Error(`쓰이지 않는 몽골어 짝이 남았다: ${left.join(', ')}`); };
 return { T, caption, said, mnOf, startsWith, actor, student, self, aloud, typed, pieces, paper, voiced, roomNames, roomMessage, unseen, reveals, reask, specs, modelOf, finish };
}
export { DREAM_OF, REGISTER_OF, 자리사람, 자리채우기, 팀값 };
