// 6화에 새로 구울 소리의 목록. 대본(experiences/drama/s1/ep06.mjs)에서 뽑아 쓰므로 글이 대본과 어긋날 수 없다.
// 소리를 굽는 쪽과 강의를 만드는 빌드가 이 목록 하나를 함께 쓴다: 파일 이름과 글이 여기서 정해진다(장 261220-LIFE-seoul-drama-ep6-8-play).
//   · 장면은 여덟이다. 1번 촬영일 2(첫 연습, 고르기 포함), 2번 촬영일 3(자전거와 설거지), 3번 촬영일 4와 5(밤 평상과 공지), 4번 촬영일 6(그날 밤의 방),
//     5번 촬영일 7(촬영 전), 6번과 7번은 촬영일 8의 꿈 판.공통.줄을 「우리 동갑이죠? 말 놓을까요?」에서 나눈 앞과 뒤, 8번은 처음 보는 대사다.
//     꿈 장면의 물음 벌 2~4와 감독의 다른주문, 통역 세 번 줄은 쓰지 않는다(6번과 7번은 오디션 장면이 아니라 통역 단추가 없다).
//   · 한 줄이 여러 갈래로 갈리면 갈래마다 한 줄씩 굽는다: 팀(team), 꿈(dream), 고른 말투(register: ban | jon), 고른 후보(pick: 0부터), 내 말에서
//     들린 낱말(heard: true | false). 문:'배우'인 줄은 배우 문에만 나온다(door).
//   · 팀마다 갈리는 역(리더, 비주얼, 막내, 상대역)은 팀마다 그 자리 사람의 목소리로 두 판이다. 파일 머리에 -rivet, -noctin을 붙인다.
//   · 판정하지 않는 내 말(누가:'나')과 「한 번 더」의 문장은 학생 대신 모범 읽기 목소리로 굽는다. 이름은 SELF_IDS다.
//   · 고친 대사(s1e06-a2와 후보 둘)는 5화 최종 심사의 줄과 글이 같아 5화 모범 읽기를 그대로 쓴다(REUSED_MODELS).
//   · 선배는 앞 화들처럼 태오다(대본의 선배판은 쓰지 않는다).
//   · 방의 글과 문자, 공지, 사전은 소리가 없다. 방 안의 되묻기도 글 말풍선으로만 온다(TEXT_ONLY_REASK_ROLES).
//   · 부르는 말 칸이 있는 학생 줄(방의 10, 11과 첫 연습의 9, 촬영 전의 12)은 칸 여덟 가운데 펼친 글이 다른 것만 하나씩 굽고 cells에 칸 키를 단다.
import ep06 from '../../s1/ep06.mjs';
import { 팀값 } from '../../s1/인물표.mjs';
import { dramaLines } from '../../../../tools/build-world-speaking-talk.mjs';
import { CALL_CELLS, callCellId } from '../../../../tools/lib/드라마판정.mjs';

// 역 → 파일 머리. 같은 사람은 앞 화와 같은 머리를 쓴다(영화감독은 1화의 감독 director와 다른 사람이다). 팀마다 갈리는 역은 뒤에 -rivet, -noctin을 붙인다.
export const ROLE_FILES = Object.freeze({
 지호: 'jiho', 회장: 'chair', 하린: 'harin', 선배: 'senior', 영화감독: 'filmmaker', 정실장: 'jung', 모범읽기: 'model',
 상대역: 'partner', 비주얼: 'visual', 막내: 'maknae', 리더: 'leader',
});
export const TEAM_ROLES = Object.freeze(['상대역', '비주얼', '막내', '리더']);
/** 6화에서 소리로 되묻는 사람. 리더와 막내는 얼굴을 보고 말하는 줄(12번, 9번)에서만 소리가 나고, 방 안에서는 같은 글이 말풍선으로 온다. */
export const REASK_ROLES = Object.freeze(['비주얼', '막내', '회장', '하린', '리더', '상대역']);
export const TEXT_ONLY_REASK_ROLES = Object.freeze(['리더', '막내']);
/** 앞 화 녹음을 다시 쓰는 되묻기: 역 → 대본 되묻기의 차례마다 재생 사본 이름(없으면 null). 글이 같은지는 강의 빌드가 녹음 기록과 견준다. */
export const REUSED_REASKS = Object.freeze({
 회장: Object.freeze(['ep03-chair-04.mp3', 'ep03-chair-05.mp3', null]),
 하린: Object.freeze(['ep02-harin-07.mp3', null, null]),
});
/** 앞 화 모범 읽기를 그대로 쓰는 학생 줄: 줄 id → 재생 사본 이름. 글이 같은지는 강의 빌드가 녹음 기록과 견준다. */
export const REUSED_MODELS = Object.freeze({ 's1e06-a2': 's1e05-a3', 's1e06-a2-c2': 's1e05-a3-c2', 's1e06-a2-c3': 's1e05-a3-c3' });
/** 장면 → 촬영일. 6번과 7번은 같은 촬영일 8을 나눈다. */
export const SCENE_DAYS = Object.freeze({ 1: [2], 2: [3], 3: [4, 5], 4: [6], 5: [7] });
export const SHOOT_DAY = 8;
export const REVIEW_SCENE = 8;
/** 촬영일 8을 두 장면으로 나누는 줄(이 줄부터 7번). */
export const SPLIT_AT = '우리 동갑이죠? 말 놓을까요?';
/** 고르기 갈래의 이름(대본 고르기.갈래의 차례). */
export const CHOICE_KEYS = Object.freeze(['again', 'breath']);
export const DREAM_OF = Object.freeze({ 아이돌: 'idol', 배우: 'actor' });
export const REGISTER_OF = Object.freeze({ 반말: 'ban', 존댓말: 'jon' });
/** 판정하지 않는 내 말의 이름(강의의 self 줄 id이자 모범 읽기 녹음의 id). 한 번 더 하는 문장은 retake-로 시작한다. */
export const SELF_IDS = Object.freeze({
 '조금만 더 하고 갈게요.': 's1e06-stay', '응, 좋아.': 's1e06-ban', '아직은 존댓말이 편해요.': 's1e06-jon', '너는?': 's1e06-you', '주원 씨는요?': 's1e06-you-yo',
});
/** 이번 재생에서 쓰지 않는 감독의 줄(통역 단추가 없는 장면이다). */
const SKIP = new Set(['통역은 세 번까지 부를 수 있어요.']);
const SILENT = /^[….\s]*$/;
export const cellKey = (cell) => callCellId('', cell).slice(1);

const dayOf = (ep, n) => { const found = ep.촬영일.find((d) => d.n === n); if (!found) throw new Error(`대본에 촬영일 ${n}이 없다`); return found; };
/** 꿈 장면(촬영일 8)의 판. 은행용 줄 목록(get 줄)은 물음 벌까지 이어 붙인 것이라 쓰지 않는다. */
export function shootPart(ep = ep06) {
 const part = dayOf(ep, SHOOT_DAY).꿈?.판?.공통;
 if (!Array.isArray(part?.줄)) throw new Error('촬영일 8의 꿈 판.공통.줄이 없다');
 return part;
}

/** 6화에서 실제로 나오는 줄을 차례대로. { scene, day, line, choice?, wrap? }. 줄은 대본의 줄 그대로다(고르기의 반응에는 choice에 갈래 이름, 촬영 뒤의 줄에는 wrap). */
export function shownLines(ep = ep06) {
 const out = [];
 const { 갈래 } = ep.고르기 ?? {};
 if (!Array.isArray(갈래) || 갈래.length !== CHOICE_KEYS.length) throw new Error('고르기의 갈래가 둘이 아니다');
 let asked = 0;
 for (const [scene, days] of Object.entries(SCENE_DAYS)) for (const n of days) {
  const d = dayOf(ep, n);
  if (!Array.isArray(d.줄) || d.꿈) throw new Error(`촬영일 ${n}은 줄 목록이 있는 보통 장면이어야 한다`);
  for (const line of d.줄) {
   out.push({ scene: Number(scene), day: n, line });
   if (n === 2 && /고르는 순간/.test(String(line.지문 ?? ''))) {
    asked += 1;
    갈래.forEach((g, i) => { if (g.반응?.누가 !== '막내') throw new Error('고르기의 반응이 막내의 말이 아니다'); out.push({ scene: Number(scene), day: n, line: g.반응, choice: CHOICE_KEYS[i] }); });
   }
  }
 }
 if (asked !== 1) throw new Error(`촬영일 2에서 고르는 순간을 하나로 찾지 못했다(${asked}개)`);
 const shoot = shootPart(ep).줄, cut = shoot.findIndex((l) => l.말 === SPLIT_AT);
 if (cut < 1) throw new Error(`촬영일 8을 나누는 줄이 없다: ${SPLIT_AT}`);
 const ok = shoot.findIndex((l) => l.누가 === '영화감독' && l.말 === '컷, 오케이!');
 if (ok < cut) throw new Error('촬영일 8에 「컷, 오케이!」가 없다');
 shoot.forEach((line, i) => { if (!SKIP.has(line.말)) out.push({ scene: i < cut ? 6 : 7, day: SHOOT_DAY, line }); });
 for (const line of wrapLines(ep)) out.push({ scene: 7, day: SHOOT_DAY, line, wrap: true });   // 모니터와 노을 사진 뒤
 return out;
}

/** 「컷, 오케이!」 뒤에 오는 줄(대본 꿈.붙은결과): 지문과 정 실장의 예고 한 줄. 이번 재생에는 붙고 떨어짐이 없어 늘 나온다. */
export function wrapLines(ep = ep06) {
 const lines = dayOf(ep, SHOOT_DAY).꿈?.붙은결과;
 if (!Array.isArray(lines) || lines.filter((l) => l.누가 === '정실장').length !== 1) throw new Error('촬영일 8의 붙은결과에 정 실장의 예고 한 줄이 없다');
 return lines;
}

/** 부르는 말 칸이 있는 학생 줄: 줄 id → [{ key, id, text, to, answerSec, status }]. 말하기 서버의 대사 은행과 같은 셈이다. */
export function callCells(ep = ep06) {
 const bank = new Map(dramaLines([ep]).map((line) => [line.id, line]));
 const out = new Map();
 for (const { line } of shownLines(ep)) {
  if (line.누가 !== '학생' || line.명세?.부르는말 == null) continue;
  out.set(line.id, CALL_CELLS.map((cell) => {
   const id = callCellId(line.id, cell), hit = bank.get(id);
   if (!hit) throw new Error(`대사 은행에 칸 항목이 없다: ${id}`);
   return { key: cellKey(cell), id, text: hit.line, to: hit.to, answerSec: hit.answerSec, status: hit.review.status };
  }));
 }
 return out;
}

/** 녹음 목록. { file, n, head, role, kind:'line'|'reask'|'model', scene, team, dream, register, pick, heard, door, choice, text, direction, id, to, cells, self } */
export function recordings(ep = ep06) {
 const byHead = new Map();
 const base = { team: null, dream: null, register: null, pick: null, heard: null, door: null, choice: null, id: null, to: null, cells: null, self: false };
 // 같은 사람이 같은 글을 두 번 말하면(감독의 한 번 더는 두 말투에서 글이 같다) 한 번만 굽는다. 강의는 사람과 글로 소리를 찾는다(soundKey).
 const add = (head, row) => {
  if (!byHead.has(head)) byHead.set(head, []);
  const list = byHead.get(head), same = list.find((x) => x.text === row.text && x.kind === row.kind);
  if (!same) { list.push({ head, ...base, ...row }); return; }
  if (row.kind === 'model') throw new Error(`모범 읽기의 글이 겹친다: ${row.text}`);
  if (same.register !== row.register) same.register = null;
 };
 const headOf = (role) => { const head = ROLE_FILES[role]; if (!head) throw new Error(`파일 이름을 모르는 역: ${role}`); return head; };
 const speak = (role, row) => {
  if (SILENT.test(String(row.text ?? ''))) return;
  if (TEAM_ROLES.includes(role)) for (const team of 팀값) add(`${headOf(role)}-${team}`, { role, team, ...row });
  else add(headOf(role), { role, ...row });
 };
 const shown = shownLines(ep);
 const register = (line) => { if (line.말투 == null) return null; const r = REGISTER_OF[line.말투]; if (!r) throw new Error(`모르는 말투: ${line.말투}`); return r; };
 for (const { scene, line, choice } of shown) {
  if (!line.누가 || line.누가 === '학생' || line.누가 === '나' || line.글) continue;      // 글로만 오는 줄(단톡방, 문자, 공지, 사전, 방, 카드)은 소리가 없다
  const row = { kind: 'line', scene, direction: String(line.지문 || ''), register: register(line), door: line.문 ? DREAM_OF[line.문] : null, choice: choice ?? null };
  if (line.꿈판) {                                                      // 대본의 원래 글은 아이돌 문의 말이고, 꿈판은 달라지는 문의 것만 적혀 있다
   for (const [part, dream] of Object.entries(DREAM_OF)) { const t = line.꿈판[part]; speak(line.누가, { ...row, dream, text: t?.말 ?? line.말, direction: String(t?.지문 ?? line.지문 ?? '') }); }
  } else if (line.후보별) line.후보별.forEach((t, pick) => speak(line.누가, { ...row, pick, text: t.말 }));
  else if (line.들리면) { speak(line.누가, { ...row, heard: true, text: line.말 }); speak(line.누가, { ...row, heard: false, text: line.그밖.말 }); }
  else speak(line.누가, { ...row, text: line.말 });
 }
 const slip = shootPart(ep).말투어긋남;                                   // 고른 말투와 다르게 끝맺었을 때 먼저 나오는 한 줄
 if (slip) for (const [말투, r] of Object.entries(REGISTER_OF)) { const t = slip[말투]; if (!t?.말) throw new Error(`말투어긋남에 ${말투} 줄이 없다`); speak(t.누가 ?? '상대역', { kind: 'line', scene: 7, text: t.말, direction: '고른 말투와 다르게 말했을 때', register: r, id: `slip-${r}` }); }
 for (const role of REASK_ROLES) {
  const lines = ep.되묻기?.[role], ban = ep.되묻기판?.반말?.[role], reused = REUSED_REASKS[role] ?? [null, null, null];
  if (!Array.isArray(lines) || lines.length !== 3) throw new Error(`되묻기가 셋이 아니다: ${role}`);
  const direction = '학생의 말이 잘 안 들렸을 때 되묻는다';
  lines.forEach((text, i) => { if (!reused[i]) speak(role, { kind: 'reask', scene: null, text, direction, register: ban ? 'jon' : null }); });
  if (ban) { if (ban.length !== 3) throw new Error(`반말 되묻기가 셋이 아니다: ${role}`); ban.forEach((text) => speak(role, { kind: 'reask', scene: null, text, direction, register: 'ban' })); }
 }
 const cells = callCells(ep), model = (row) => add('model', { role: '모범읽기', kind: 'model', ...row });
 const selves = new Set();
 for (const { scene, line } of shown) {
  const row = { scene, direction: String(line.지문 || ''), register: register(line) };
  if (line.누가 === '나') {
   if (line.판정 !== false) throw new Error(`판정하지 않는 내 말이 아니다: ${line.말}`);
   if (line.다시) {                                                     // 감독이 한 번 더 청한 문장: 문마다 글이 다르다
    for (const [part, dream] of Object.entries(DREAM_OF)) model({ ...row, dream, text: line.꿈판?.[part]?.말 ?? line.말, id: `retake-${line.다시}`, self: true });
    continue;
   }
   for (const t of line.말투고르기 ?? [line]) {
    const id = SELF_IDS[t.말];
    if (!id) throw new Error(`이름을 정하지 않은 내 말이다: ${t.말}`);
    selves.add(id); model({ ...row, text: t.말, id, self: true, register: t.말투 ? REGISTER_OF[t.말투] : row.register });
   }
   continue;
  }
  if (line.누가 !== '학생') continue;
  if (REUSED_MODELS[line.id]) continue;
  if (cells.has(line.id)) {                                             // 부르는 말 칸: 펼친 글이 다른 칸만 하나씩
   const groups = new Map();
   for (const c of cells.get(line.id)) { if (!groups.has(c.text)) groups.set(c.text, []); groups.get(c.text).push(c); }
   for (const [text, list] of groups) model({ ...row, text, id: line.id, to: list[0].to, cells: list.map((c) => c.key) });
   continue;
  }
  if (line.꿈판) { for (const [part, dream] of Object.entries(DREAM_OF)) model({ ...row, dream, text: line.꿈판[part]?.말 ?? line.말, id: line.id, to: line.명세.to }); continue; }
  model({ ...row, text: line.말, id: line.id, to: line.명세.to });
  if (Array.isArray(line.후보)) line.후보.slice(1).forEach((c, k) => model({ ...row, text: c.말, direction: `후보 ${k + 2}: ${c.고름}`, id: `${line.id}-c${k + 2}`, to: c.명세.to }));
 }
 const missing = Object.values(SELF_IDS).filter((id) => !selves.has(id));
 if (missing.length) throw new Error(`대본에서 사라진 내 말이 있다: ${missing.join(', ')}`);
 for (const line of ep.처음보는대사) model({ scene: REVIEW_SCENE, text: line.말, direction: line.상황, id: line.id, to: line.명세.to });
 const rows = [];
 for (const [head, list] of byHead) list.forEach((row, i) => rows.push({ file: `ep06-${head}-${String(i + 1).padStart(2, '0')}.mp3`, n: i + 1, ...row }));
 const left = rows.filter((row) => /\{[^}]*\}/.test(row.text));
 if (left.length) throw new Error(`채우지 않은 자리가 남은 녹음 줄: ${left.map((r) => `${r.file} ${r.text}`).join(' / ')}`);
 return rows;
}

/** 강의가 소리를 찾는 열쇠: 파일 머리와 글. */
export const soundKey = (head, text) => `${head}\n${text}`;
export const RECORDING_COUNT = 173;

if (process.argv[1] && import.meta.url.endsWith(encodeURI(process.argv[1].replace(/\\/g, '/').split('/').pop()))) {
 const rows = recordings();
 if (process.argv[2] === '--json') console.log(JSON.stringify(rows, null, 1));
 else {
  for (const r of rows) console.log([r.file, r.role, r.kind, `장면 ${r.scene ?? '-'}`, [r.team, r.dream, r.register, r.pick, r.heard, r.door, r.choice, r.id].filter((x) => x !== null).join(' ') || '-', r.cells ? r.cells.join(',') : '', r.text].join(' | '));
  console.log(`모두 ${rows.length}줄`);
 }
}
