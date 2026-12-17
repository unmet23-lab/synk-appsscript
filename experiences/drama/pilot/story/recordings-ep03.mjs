// 3화에 새로 구울 소리 38개의 목록. 대본(experiences/drama/s1/ep03.mjs)에서 뽑아 쓰므로 글이 대본과 어긋날 수 없다.
// 소리를 굽는 쪽과 강의를 만드는 빌드가 이 목록 하나를 함께 쓴다: 파일 이름과 글이 여기서 정해진다(장 261217-LIFE-seoul-drama-ep3-play의 「소리와 그림」).
//   · 장면은 넷이다. 대본 촬영일 2(첫 당번)를 학생 줄 s1e03-5 뒤에서 나눠 1번과 2번 장면으로 쓰고, 촬영일 3(사장님)은 2번 장면 끝에 잇는다.
//     촬영일 4(냉장고 포스트잇)는 3번, 촬영일 5(빈 연습실)는 4번 장면이다. 5번 장면은 처음 보는 대사의 모범 읽기만 쓴다.
//   · 정 실장이 말없이 고개만 끄덕이는 줄(말이 「…」)은 소리가 없다. 화면은 그 줄을 지문 자막으로 보인다.
//   · 일부러 틀린 내 말(누가:'나', 「커피 나오셨습니다!」)은 학생 대신 모범 읽기 목소리로 굽는다. 판정하지 않는 줄이다.
//   · 리더의 한마디는 팀마다 다른 리더의 목소리로 두 판이다(2화 장면 3의 리더 자리와 같은 사람). 전화 너머 줄(전화:true)은 phone 표시를 달아
//     굽는 쪽이 전화 음질로 거른다.
//   · 서하, 하린, 정 실장의 되묻기는 글이 2화와 같아 2화 녹음(ep02-seoha-03~05, ep02-harin-07~09, ep02-jung-10~12)을 그대로 쓰므로 이 목록에 없다.
//     새로 되묻는 사람은 손님과 회장 둘이다.
import ep03 from '../../s1/ep03.mjs';
import { 자리사람, 팀값 } from '../../s1/인물표.mjs';

// 역 → 파일 머리. 대본의 인물.<역>.소리(소리/ep03-<머리>.json)와 같은 이름이다.
export const ROLE_FILES = Object.freeze({ 서하: 'seoha', 손님: 'customer', 회장: 'chair', 정실장: 'jung', 하린: 'harin', 모범읽기: 'model' });
/** 새로 굽는 되묻기의 역. 나머지 역의 되묻기는 2화 녹음이다(REUSED_REASKS). */
export const NEW_REASK_ROLES = Object.freeze(['손님', '회장']);
/** 2화 녹음을 다시 쓰는 되묻기: 역 → 2화 재생 사본 이름 셋(대본 되묻기의 차례대로). 글이 같은지는 강의 빌드가 2화 녹음 기록과 견준다. */
export const REUSED_REASKS = Object.freeze({
 서하: Object.freeze(['ep02-seoha-03.mp3', 'ep02-seoha-04.mp3', 'ep02-seoha-05.mp3']),
 하린: Object.freeze(['ep02-harin-07.mp3', 'ep02-harin-08.mp3', 'ep02-harin-09.mp3']),
 정실장: Object.freeze(['ep02-jung-10.mp3', 'ep02-jung-11.mp3', 'ep02-jung-12.mp3']),
});
/** 1번 장면의 마지막 학생 줄. 촬영일 2에서 이 줄 뒤부터는 2번 장면이다. */
export const SCENE_ONE_LAST = 's1e03-5';
const SILENT = /^[….\s]*$/;

/** 3화에서 실제로 나오는 줄을 차례대로. 장면 번호(1~4)를 함께 준다. 줄은 대본의 줄 그대로다. */
export function shownLines(ep = ep03) {
 const out = [];
 const day = (n) => {
  const found = ep.촬영일.find((d) => d.n === n);
  if (!found?.줄) throw new Error(`대본에 촬영일 ${n}의 줄이 없다`);
  return found.줄;
 };
 let scene = 1;
 for (const line of day(2)) {
  out.push({ scene, line });
  if (line.id === SCENE_ONE_LAST) scene = 2;
 }
 if (scene !== 2) throw new Error(`촬영일 2에서 1번 장면을 끝낼 줄(${SCENE_ONE_LAST})을 찾지 못했다`);
 for (const line of day(3)) out.push({ scene: 2, line });
 for (const line of day(4)) out.push({ scene: 3, line });
 for (const line of day(5)) out.push({ scene: 4, line });
 return out;
}

/** 녹음 목록. { file, role, head, kind:'line'|'reask'|'model', scene, team, text, direction, id, phone, wrong } */
export function recordings(ep = ep03) {
 const byHead = new Map();
 const add = (head, row) => { if (!byHead.has(head)) byHead.set(head, []); byHead.get(head).push({ head, ...row }); };
 const shown = shownLines(ep);
 for (const { scene, line } of shown) {
  if (!line.누가 || line.누가 === '학생' || line.누가 === '나') continue;
  if (SILENT.test(String(line.말))) continue;
  const direction = String(line.지문 || '');
  const phone = line.전화 === true;
  if (line.누가 === '리더') {
   for (const team of 팀값) add(`leader-${자리사람(team, '리더').pulse === 'F12' ? 'rivet' : 'noctin'}`, { role: '리더', kind: 'line', scene, team, text: line.말, direction, id: null, phone, wrong: false });
   continue;
  }
  const head = ROLE_FILES[line.누가];
  if (!head) throw new Error(`파일 이름을 모르는 역: ${line.누가}`);
  add(head, { role: line.누가, kind: 'line', scene, team: null, text: line.말, direction, id: null, phone, wrong: false });
 }
 for (const role of NEW_REASK_ROLES) {
  const lines = ep.되묻기[role];
  if (!Array.isArray(lines) || lines.length !== 3) throw new Error(`되묻기가 셋이 아니다: ${role}`);
  for (const text of lines) add(ROLE_FILES[role], { role, kind: 'reask', scene: null, team: null, text, direction: '학생의 말이 잘 안 들렸을 때 되묻는다', id: null, phone: false, wrong: false });
 }
 for (const role of Object.keys(REUSED_REASKS)) if (!Array.isArray(ep.되묻기[role]) || ep.되묻기[role].length !== 3) throw new Error(`2화 녹음을 다시 쓸 되묻기가 셋이 아니다: ${role}`);
 for (const { scene, line } of shown) {
  if (line.누가 === '학생') add('model', { role: '모범읽기', kind: 'model', scene, team: null, text: line.말, direction: String(line.지문 || ''), id: line.id, to: line.명세.to, phone: false, wrong: false });
  else if (line.누가 === '나') add('model', { role: '모범읽기', kind: 'model', scene, team: null, text: line.말, direction: String(line.지문 || ''), id: 's1e03-wrong', to: null, phone: false, wrong: true });
 }
 for (const line of ep.처음보는대사) add('model', { role: '모범읽기', kind: 'model', scene: 5, team: null, text: line.말, direction: line.상황, id: line.id, to: line.명세.to, phone: false, wrong: false });
 const rows = [];
 for (const [head, list] of byHead) list.forEach((row, i) => rows.push({ file: `ep03-${head}-${String(i + 1).padStart(2, '0')}.mp3`, n: i + 1, ...row }));
 const left = rows.filter((row) => /\{[^}]*\}/.test(row.text));
 if (left.length) throw new Error(`채우지 않은 자리가 남은 녹음 줄: ${left.map((r) => `${r.file} ${r.text}`).join(' / ')}`);
 return rows;
}
export const RECORDING_COUNT = 38;

if (process.argv[1] && import.meta.url.endsWith(encodeURI(process.argv[1].replace(/\\/g, '/').split('/').pop()))) {
 const rows = recordings();
 const only = process.argv[2] === '--json';
 if (only) console.log(JSON.stringify(rows, null, 1));
 else { for (const r of rows) console.log([r.file, r.role, r.kind, `장면 ${r.scene ?? '-'}`, r.team || '-', r.phone ? '전화' : '-', r.text].join(' | ')); console.log(`모두 ${rows.length}줄`); }
}
