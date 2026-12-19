// 5화에 새로 구울 소리 78개의 목록(상대 줄 39, 새 되묻기 9, 모범 읽기 30). 대본(experiences/drama/s1/ep05.mjs)에서 뽑아 쓰므로 글이 대본과 어긋날 수 없다.
// 소리를 굽는 쪽과 강의를 만드는 빌드가 이 목록 하나를 함께 쓴다: 파일 이름과 글이 여기서 정해진다
// (장 261219-LIFE-seoul-drama-ep4-5-play의 「소리와 그림」, 일꾼 계약 experiences/drama/qa/4화5화재생-20261219/계약.md 1절과 4절).
//   · 장면은 여덟이다(계약 1절). 대본 촬영일 2~8이 차례로 1~7번 장면이고, 2번 장면은 꿈 장면 ③의 판.공통.줄이다(은행줄로 편 줄이 아니다).
//     5번 장면은 촬영일 6에 고르기(표를 집에 두고 온 손님)를 그 자리에 끼운다. 8번 장면은 처음 보는 대사의 모범 읽기만 쓴다.
//   · 말이 「…」뿐인 줄(하린이 노래하는 줄)은 소리가 없다. 화면은 그 줄을 지문 자막으로 보인다.
//   · 소리가 없는 글: 학생의 속말(글:'내레이션'), 대본 여백의 연필 글(글:'대본 여백'), 그날 밤 방의 멤버 메시지(글:'방' · '방알림' · '공지' · '카드').
//     방 멤버의 되묻기도 그 멤버의 글 말풍선으로만 온다(TEXT_ONLY_REASK_ROLES).
//   · 합격 전화의 다리 줄(s1e05-bridge)은 두 갈래(아이돌로 · 배우로)를 다 굽는다. 통로가 돌려준 방향의 한 갈래만 들린다.
//   · 국제처 장면에서 정 실장이 학생을 소개하는 줄은 꿈판(아이돌 · 배우)이 있어 두 판을 굽는다. 합격 뒤라 꿈판 없는 원래 글은 쓰이지 않는다.
//   · 고르기의 내 말 두 갈래(판정하지 않는 말)는 학생 대신 모범 읽기 목소리로 굽는다(3화의 일부러 틀린 내 말과 같다).
//   · 최종 심사의 고친 대사 후보 셋(s1e05-a3, -c2, -c3)은 후보마다 모범 읽기를 굽는다.
//   · 그날 밤 방의 학생 줄 넷은 판정기의 칸 여덟(tools/lib/드라마판정.mjs의 CALL_CELLS)마다 대사가 펼쳐진다. 모범 읽기는 펼친 글이 서로 다른 것만
//     하나씩 굽고, 녹음 줄의 cells에 그 글을 쓰는 칸 키(「<문>.<addr 로마자>.<팀>」, 예 idol.eonni.rivet)를 단다. 펼친 글은 말하기 서버의 대사 은행과
//     같은 셈(build-world-speaking-talk.mjs의 dramaLines)에서 받는다.
//   · 목소리는 앞 화에서 들은 목소리를 잇는다(장 결정 7). 부스손님은 3화 손님과 같은 목소리라 머리를 customer로, 회장은 3화와 같은 chair로 둔다.
//     새로 고르는 역은 무대감독(stage), 관객(audience), 어르신(elder), 국제처 담당자(office)다.
//   · 2화와 3화에서 같은 글로 구운 되묻기는 그 녹음을 그대로 쓰므로 이 목록에 없다(REUSED_REASKS). 강의 빌드가 원천의 녹음 기록과 글을 견준다.
import ep05 from '../../s1/ep05.mjs';
import { dramaLines } from '../../../../tools/build-world-speaking-talk.mjs';
import { CALL_CELLS, callCellId } from '../../../../tools/lib/드라마판정.mjs';

// 역 → 파일 머리. 같은 사람은 앞 화와 같은 머리를 쓴다(회장 chair, 손님 customer).
export const ROLE_FILES = Object.freeze({
 지호: 'jiho', 하린: 'harin', 회장: 'chair', 정실장: 'jung', 서하: 'seoha', 부스손님: 'customer',
 무대감독: 'stage', 관객: 'audience', 어르신: 'elder', 담당자: 'office', 모범읽기: 'model',
});
/** 새로 굽는 되묻기의 역. */
export const NEW_REASK_ROLES = Object.freeze(['관객', '어르신', '담당자']);
/** 소리 없이 글 말풍선으로만 되묻는 방 멤버(자리 키). */
export const TEXT_ONLY_REASK_ROLES = Object.freeze(['리더', '막내', '비주얼', '상대역']);
/** 앞 화 녹음을 다시 쓰는 되묻기: 역 → 재생 사본 이름 셋(대본 되묻기의 차례대로). 글이 같은지는 강의 빌드가 녹음 기록과 견준다. */
export const REUSED_REASKS = Object.freeze({
 지호: Object.freeze(['ep02-jiho-03.mp3', 'ep02-jiho-04.mp3', 'ep02-jiho-05.mp3']),
 정실장: Object.freeze(['ep02-jung-10.mp3', 'ep02-jung-11.mp3', 'ep02-jung-12.mp3']),
 하린: Object.freeze(['ep02-harin-07.mp3', 'ep02-harin-08.mp3', 'ep02-harin-09.mp3']),
 서하: Object.freeze(['ep02-seoha-03.mp3', 'ep02-seoha-04.mp3', 'ep02-seoha-05.mp3']),
 부스손님: Object.freeze(['ep03-customer-04.mp3', 'ep03-customer-05.mp3', 'ep03-customer-06.mp3']),
});
/** 대본 촬영일 → 장면 번호(계약 1절). 8번 장면은 처음 보는 대사다. */
export const SCENE_DAYS = Object.freeze({ 1: 2, 2: 3, 3: 4, 4: 5, 5: 6, 6: 7, 7: 8 });
export const REVIEW_SCENE = 8;
/** 고르기 갈래의 이름(대본 고르기.갈래의 차례). */
export const CHOICE_KEYS = Object.freeze(['rule', 'ask']);
/** 꿈판의 키 → 강의의 꿈 이름. */
export const DREAM_OF = Object.freeze({ 아이돌: 'idol', 배우: 'actor' });
/** 다리 줄의 갈래 → 강의의 칸 이름. */
export const BRIDGE_OF = Object.freeze({ 아이돌로: 'toIdol', 배우로: 'toActor' });
/** 칸 키(byCell의 키): 「<문>.<addr 로마자>.<팀>」. */
export const cellKey = (cell) => callCellId('', cell).slice(1);
const SILENT = /^[….\s]*$/;

/** 5화에서 실제로 나오는 줄을 차례대로. { scene, line, choice? } 줄은 대본의 줄 그대로다(고르기의 갈래 줄과 반응 줄은 choice에 갈래 이름). */
export function shownLines(ep = ep05) {
 const out = [];
 const day = (n) => {
  const found = ep.촬영일.find((d) => d.n === n);
  if (!found) throw new Error(`대본에 촬영일 ${n}이 없다`);
  if (found.꿈) {
   const part = found.꿈.판?.공통;
   if (!Array.isArray(part?.줄)) throw new Error(`꿈 장면의 판.공통.줄이 없다: 촬영일 ${n}`);
   return part.줄;
  }
  if (!Array.isArray(found.줄)) throw new Error(`대본에 촬영일 ${n}의 줄이 없다`);
  return found.줄;
 };
 const { 갈래 } = ep.고르기;
 if (!Array.isArray(갈래) || 갈래.length !== CHOICE_KEYS.length) throw new Error('고르기의 갈래가 둘이 아니다');
 let choices = 0;
 for (const [scene, n] of Object.entries(SCENE_DAYS)) {
  for (const line of day(n)) {
   out.push({ scene: Number(scene), line });
   // 고르는 순간(대본 「고르기」 자리 촬영일 6, 표를 집에 두고 온 손님): 그 손님의 줄 바로 뒤에 두 갈래가 온다.
   if (n === 6 && /고르는 순간/.test(String(line.지문 ?? ''))) {
    choices += 1;
    갈래.forEach((g, i) => { out.push({ scene: Number(scene), line: g.줄, choice: CHOICE_KEYS[i] }); out.push({ scene: Number(scene), line: g.반응, choice: CHOICE_KEYS[i] }); });
   }
  }
 }
 if (choices !== 1) throw new Error(`촬영일 6에서 고르는 순간의 줄을 하나로 찾지 못했다(${choices}개)`);
 return out;
}

/** 방 학생 줄의 칸마다 펼친 대사: 원문 줄 id → [{ key, id, text, to, answerSec, status }]. 말하기 서버의 대사 은행과 같은 셈이다. */
export function roomCells(ep = ep05) {
 const bank = new Map(dramaLines([ep]).map((line) => [line.id, line]));
 const out = new Map();
 for (const { line } of shownLines(ep)) {
  if (line.누가 !== '학생' || line.방 !== true) continue;
  out.set(line.id, CALL_CELLS.map((cell) => {
   const id = callCellId(line.id, cell), hit = bank.get(id);
   if (!hit) throw new Error(`대사 은행에 방 칸 항목이 없다: ${id}`);
   return { key: cellKey(cell), id, text: hit.line, to: hit.to, answerSec: hit.answerSec, status: hit.review.status };
  }));
 }
 return out;
}

/** 녹음 목록. { file, n, head, role, kind:'line'|'reask'|'model', scene, dream, team, text, direction, id, to, phone, bridge, choice, cells, self } */
export function recordings(ep = ep05) {
 const byHead = new Map();
 const add = (head, row) => { if (!byHead.has(head)) byHead.set(head, []); byHead.get(head).push({ head, dream: null, team: null, id: null, to: null, phone: false, bridge: null, choice: null, cells: null, self: false, ...row }); };
 const shown = shownLines(ep);
 const headOf = (role) => { const head = ROLE_FILES[role]; if (!head) throw new Error(`파일 이름을 모르는 역: ${role}`); return head; };
 for (const { scene, line, choice } of shown) {
  if (!line.누가 || line.누가 === '학생' || line.누가 === '나') continue;
  if (line.다리) {                                                       // 합격 전화의 다리 한 줄: 두 갈래를 다 굽는다
   for (const [way, bridge] of Object.entries(BRIDGE_OF)) {
    const t = line.다리[way];
    if (!t?.말) throw new Error(`다리 줄의 갈래가 없다: ${way}`);
    add(headOf(line.누가), { role: line.누가, kind: 'line', scene, text: t.말, direction: `합격 전화에서 바로 이어지는 한 줄(${way})`, phone: line.전화 === true, bridge, id: line.id });
   }
   continue;
  }
  if (SILENT.test(String(line.말))) continue;
  const direction = String(line.지문 || ''), phone = line.전화 === true;
  if (line.꿈판) {                                                      // 꿈판이 있는 줄: 문마다 한 판
   for (const [part, dream] of Object.entries(DREAM_OF)) {
    const t = line.꿈판[part];
    if (!t?.말) throw new Error(`꿈판의 판이 없다: ${part} ${line.말}`);
    add(headOf(line.누가), { role: line.누가, kind: 'line', scene, dream, text: t.말, direction, phone });
   }
   continue;
  }
  add(headOf(line.누가), { role: line.누가, kind: 'line', scene, text: line.말, direction, phone, choice: choice ?? null });
 }
 for (const role of NEW_REASK_ROLES) {
  const lines = ep.되묻기[role];
  if (!Array.isArray(lines) || lines.length !== 3) throw new Error(`되묻기가 셋이 아니다: ${role}`);
  for (const text of lines) add(headOf(role), { role, kind: 'reask', text, direction: '학생의 말이 잘 안 들렸을 때 되묻는다' });
 }
 for (const role of [...Object.keys(REUSED_REASKS), ...TEXT_ONLY_REASK_ROLES]) if (!Array.isArray(ep.되묻기[role]) || ep.되묻기[role].length !== 3) throw new Error(`되묻기가 셋이 아니다: ${role}`);
 const cells = roomCells(ep);
 const model = (row) => add('model', { role: '모범읽기', kind: 'model', ...row });
 for (const { scene, line, choice } of shown) {
  if (line.누가 === '나') {                                             // 고르기의 내 말: 판정하지 않는다
   model({ scene, text: line.말, direction: `고르는 순간의 내 말(${choice})`, id: `self-${choice}`, choice, self: true });
   continue;
  }
  if (line.누가 !== '학생') continue;
  if (line.방 === true) {                                               // 방 학생 줄: 펼친 글이 다른 칸만 하나씩
   const groups = new Map();
   for (const c of cells.get(line.id)) { if (!groups.has(c.text)) groups.set(c.text, []); groups.get(c.text).push(c); }
   for (const [text, list] of groups) model({ scene, text, direction: String(line.지문 || ''), id: line.id, to: list[0].to, cells: list.map((c) => c.key) });
   continue;
  }
  model({ scene, text: line.말, direction: String(line.지문 || ''), id: line.id, to: line.명세.to });
  if (Array.isArray(line.후보)) line.후보.slice(1).forEach((c, k) => model({ scene, text: c.말, direction: `고친 대사 후보 ${k + 2}`, id: `${line.id}-c${k + 2}`, to: c.명세.to }));
 }
 for (const line of ep.처음보는대사) model({ scene: REVIEW_SCENE, text: line.말, direction: line.상황, id: line.id, to: line.명세.to });
 const rows = [];
 for (const [head, list] of byHead) list.forEach((row, i) => rows.push({ file: `ep05-${head}-${String(i + 1).padStart(2, '0')}.mp3`, n: i + 1, ...row }));
 const left = rows.filter((row) => /\{[^}]*\}/.test(row.text));
 if (left.length) throw new Error(`채우지 않은 자리가 남은 녹음 줄: ${left.map((r) => `${r.file} ${r.text}`).join(' / ')}`);
 return rows;
}
export const RECORDING_COUNT = 78;

if (process.argv[1] && import.meta.url.endsWith(encodeURI(process.argv[1].replace(/\\/g, '/').split('/').pop()))) {
 const rows = recordings();
 const only = process.argv[2] === '--json';
 if (only) console.log(JSON.stringify(rows, null, 1));
 else {
  for (const r of rows) console.log([r.file, r.role, r.kind, `장면 ${r.scene ?? '-'}`, r.dream || r.bridge || r.choice || '-', r.phone ? '전화' : '-', r.cells ? r.cells.join(',') : '-', r.text].join(' | '));
  console.log(`모두 ${rows.length}줄`);
 }
}
