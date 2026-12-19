// 4화에 새로 구울 소리 61개의 목록. 대본(experiences/drama/s1/ep04.mjs)에서 뽑아 쓰므로 글이 대본과 어긋날 수 없다.
// 소리를 굽는 쪽과 강의를 만드는 빌드가 이 목록 하나를 함께 쓴다: 파일 이름과 글이 여기서 정해진다(장 261219-LIFE-seoul-drama-ep4-5-play의 「소리와 그림」,
// 일꾼 계약 experiences/drama/qa/4화5화재생-20261219/계약.md 1절과 4절).
//   · 장면은 여섯이다. 1번 촬영일 2(열), 2번 촬영일 3(병원), 3번 촬영일 4의 꿈 판.공통.줄(첫 벌)과 고르기, 4번 촬영일 5와 6(밤 연습실과 3시 14분),
//     5번 촬영일 7과 8(만두와 명단)이다. 6번 장면은 처음 보는 대사의 모범 읽기만 쓴다. 꿈 장면의 물음 벌 2~4는 쓰지 않는다(2화, 3화와 같다).
//   · 고르기(정 실장의 「통역 불러 드릴까요?」 뒤)의 두 반응은 정 실장이 말하므로 그 줄 바로 뒤에 둔다(shownLines의 choice 칸).
//   · 엄마의 우리말 통화(우리말:true)는 소리 없이 화면 글로만 보인다. 한국어 한 줄만 전화 음질로 굽는다(phone).
//   · 하린이 말없이 적는 줄(말이 「…」)은 소리가 없다. 화면은 그 줄을 지문 자막으로 보인다.
//   · 판정하지 않는 내 말 셋(누가:'나', 「응, 먹었어.」, 「딱 3시 15분까지만 기다린다.」, 「아, 괜찮아요!」)은 학생 대신 모범 읽기 목소리로 굽는다.
//     강의의 self 줄이고 이름은 SELF_IDS다.
//   · 팀마다 갈리는 역(상대역, 비주얼, 막내, 리더)은 팀마다 그 자리 사람의 목소리로 두 판이다. 파일 머리에 -rivet, -noctin을 붙인다.
//     밤 연습실의 유리벽 너머 줄(비주얼, 막내의 첫 줄, 리더)은 far 표시를 달아 굽는 쪽이 멀리서 들리게 거른다. 문간에서 하는 막내의 인사는 가깝다.
//   · 되묻기: 선배와 하린은 글이 2화와 같아 2화 녹음(ep02-senior-05~07, ep02-harin-07~09)을, 회장은 첫 둘이 3화와 같아 3화 녹음(ep03-chair-04, 05)을
//     그대로 쓴다. 회장의 셋째(「천천히 해. 만두 안 식어.」)는 3화(「커피 안 식어.」)와 글이 달라 새로 굽는다. 새로 되묻는 사람은 의사와 약사다.
//     상대역의 되묻기 셋은 대본에 있지만 4화의 학생 줄 가운데 상대역에게 하는 줄이 없어 굽지 않는다.
//   · 회장의 파일 머리는 3화와 같은 chair다(대본의 소리 칸은 ep04-president.json이라 적었지만, 같은 목소리를 잇는 3화 이름을 따른다).
import ep04 from '../../s1/ep04.mjs';
import { 팀값 } from '../../s1/인물표.mjs';

// 역 → 파일 머리. 팀마다 갈리는 역(TEAM_ROLES)은 머리 뒤에 -rivet, -noctin을 붙인다.
export const ROLE_FILES = Object.freeze({
 엄마: 'mom', 의사: 'doctor', 선배: 'senior', 약사: 'pharmacist', 정실장: 'jung', 하린: 'harin', 회장: 'chair', 모범읽기: 'model',
 상대역: 'partner', 비주얼: 'visual', 막내: 'maknae', 리더: 'leader',
});
export const TEAM_ROLES = Object.freeze(['상대역', '비주얼', '막내', '리더']);
/** 4화에서 학생 줄이 되묻게 하는 사람. 대본의 되묻기 가운데 이 역만 쓴다(상대역은 쓰지 않는다). */
export const REASK_ROLES = Object.freeze(['의사', '선배', '약사', '하린', '회장']);
/** 앞 화 녹음을 다시 쓰는 되묻기: 역 → 대본 되묻기의 차례마다 앞 화 재생 사본 이름(없으면 null, 이 화에서 새로 굽는다).
 *  글이 같은지는 강의 빌드가 앞 화 녹음 기록(s1/소리/<머리>.json)의 「말」과 견준다. */
export const REUSED_REASKS = Object.freeze({
 선배: Object.freeze(['ep02-senior-05.mp3', 'ep02-senior-06.mp3', 'ep02-senior-07.mp3']),
 하린: Object.freeze(['ep02-harin-07.mp3', 'ep02-harin-08.mp3', 'ep02-harin-09.mp3']),
 회장: Object.freeze(['ep03-chair-04.mp3', 'ep03-chair-05.mp3', null]),
});
/** 판정하지 않는 내 말의 줄 이름(강의의 self 줄 id이자 모범 읽기 녹음의 id). 대본의 「나」 줄이 이 셋과 다르면 멈춘다. */
export const SELF_IDS = Object.freeze({ '응, 먹었어.': 's1e04-ate', '딱 3시 15분까지만 기다린다.': 's1e04-wait', '아, 괜찮아요!': 's1e04-okay' });
/** 밤 연습실(촬영일 5)에서 유리벽 너머 줄이 끝나는 지문. 이 지문 앞의 팀 역 줄이 far다. */
export const FAR_UNTIL = '음악이 꺼지고 넷이 나간다.';
const SILENT = /^[….\s]*$/;

/** 4화에서 실제로 나오는 줄을 차례대로. { scene(1~5), day(촬영일), line, choice? }. 줄은 대본의 줄 그대로이고,
 *  고르기의 반응 줄에는 choice: { at(갈래 차례), option(대본 갈래) }가 붙는다. */
export function shownLines(ep = ep04) {
 const day = (n) => {
  const found = ep.촬영일.find((d) => d.n === n);
  if (!found) throw new Error(`대본에 촬영일 ${n}이 없다`);
  return found;
 };
 const plain = (n) => { const d = day(n); if (!Array.isArray(d.줄) || d.꿈) throw new Error(`촬영일 ${n}은 줄 목록이 있는 보통 장면이어야 한다`); return d.줄; };
 // 꿈 장면은 두 문이 같은 한 판(판.공통)이고, 줄 목록(get 줄)은 물음 벌 2~4까지 이어 붙인 은행용이라 쓰지 않는다.
 const dream = (n) => { const part = day(n).꿈?.판?.공통; if (!Array.isArray(part?.줄)) throw new Error(`촬영일 ${n}의 꿈 판.공통.줄이 없다`); return part.줄; };
 const out = [];
 for (const line of plain(2)) out.push({ scene: 1, day: 2, line });
 for (const line of plain(3)) out.push({ scene: 2, day: 3, line });
 const { 갈래 } = ep.고르기 ?? {};
 if (!Array.isArray(갈래) || 갈래.length !== 2) throw new Error('고르기의 갈래가 둘이 아니다');
 let asked = false;
 for (const line of dream(4)) {
  out.push({ scene: 3, day: 4, line });
  if (line.누가 === '정실장' && /통역 불러 드릴까요\?$/.test(line.말)) {
   asked = true;
   갈래.forEach((option, at) => {
    if (option.반응?.누가 !== '정실장' || !option.반응.말) throw new Error(`고르기 반응이 정 실장의 말이 아니다: ${option.고름}`);
    out.push({ scene: 3, day: 4, line: option.반응, choice: { at, option } });
   });
  }
 }
 if (!asked) throw new Error('촬영일 4에서 고르기를 둘 정 실장의 「통역 불러 드릴까요?」를 찾지 못했다');
 for (const line of plain(5)) out.push({ scene: 4, day: 5, line });
 for (const line of dream(6)) out.push({ scene: 4, day: 6, line });
 for (const line of plain(7)) out.push({ scene: 5, day: 7, line });
 for (const line of plain(8)) out.push({ scene: 5, day: 8, line });
 return out;
}

/** 밤 연습실에서 유리벽 너머로 들리는 줄인가(촬영일 5에서 FAR_UNTIL 지문 앞의 팀 역 줄). */
export function farLines(ep = ep04) {
 const rows = shownLines(ep).filter((x) => x.day === 5).map((x) => x.line);
 const end = rows.findIndex((row) => !row.누가 && String(row.지문 || '').startsWith(FAR_UNTIL));
 if (end < 0) throw new Error(`촬영일 5에서 유리벽 너머 줄이 끝나는 지문(${FAR_UNTIL})을 찾지 못했다`);
 return new Set(rows.slice(0, end).filter((row) => TEAM_ROLES.includes(row.누가)));
}

/** 녹음 목록. { file, n, head, role, kind:'line'|'reask'|'model', scene, team, text, direction, id, to, phone, far, self } */
export function recordings(ep = ep04) {
 const byHead = new Map();
 const add = (head, row) => { if (!byHead.has(head)) byHead.set(head, []); byHead.get(head).push({ head, ...row }); };
 const shown = shownLines(ep), far = farLines(ep);
 const base = { team: null, id: null, to: null, phone: false, far: false, self: false };
 for (const { scene, line } of shown) {
  if (!line.누가 || line.누가 === '학생' || line.누가 === '나') continue;
  if (line.우리말 === true) continue;                                  // 엄마의 우리말: 소리 없이 화면 글로만
  if (SILENT.test(String(line.말 ?? ''))) continue;
  const direction = String(line.지문 || '');
  const phone = line.전화 === true || line.누가 === '엄마';              // 엄마의 한국어 한 줄은 통화 속 말이다
  const head = ROLE_FILES[line.누가];
  if (!head) throw new Error(`파일 이름을 모르는 역: ${line.누가}`);
  if (/\{[^}]*\}/.test(line.말)) throw new Error(`자리 키가 든 대사는 이 목록이 채우지 않는다: ${line.말}`);
  if (TEAM_ROLES.includes(line.누가)) {
   for (const team of 팀값) add(`${head}-${team}`, { ...base, role: line.누가, kind: 'line', scene, team, text: line.말, direction, phone, far: far.has(line) });
   continue;
  }
  add(head, { ...base, role: line.누가, kind: 'line', scene, text: line.말, direction, phone });
 }
 for (const role of REASK_ROLES) {
  const lines = ep.되묻기?.[role];
  if (!Array.isArray(lines) || lines.length !== 3) throw new Error(`되묻기가 셋이 아니다: ${role}`);
  const reused = REUSED_REASKS[role] ?? [null, null, null];
  if (reused.length !== 3) throw new Error(`다시 쓰는 되묻기 자리가 셋이 아니다: ${role}`);
  lines.forEach((text, i) => { if (!reused[i]) add(ROLE_FILES[role], { ...base, role, kind: 'reask', scene: null, text, direction: '학생의 말이 잘 안 들렸을 때 되묻는다' }); });
 }
 const selves = new Set();
 for (const { scene, line } of shown) {
  if (line.누가 === '학생') add('model', { ...base, role: '모범읽기', kind: 'model', scene, text: line.말, direction: String(line.지문 || ''), id: line.id, to: line.명세.to });
  else if (line.누가 === '나') {
   const id = SELF_IDS[line.말];
   if (!id || line.판정 !== false) throw new Error(`판정하지 않는 내 말로 정하지 않은 줄이다: ${line.말}`);
   selves.add(id);
   add('model', { ...base, role: '모범읽기', kind: 'model', scene, text: line.말, direction: String(line.지문 || ''), id, self: true });
  }
 }
 const missing = Object.values(SELF_IDS).filter((id) => !selves.has(id));
 if (missing.length) throw new Error(`대본에서 사라진 내 말이 있다: ${missing.join(', ')}`);
 for (const line of ep.처음보는대사) add('model', { ...base, role: '모범읽기', kind: 'model', scene: 6, text: line.말, direction: line.상황, id: line.id, to: line.명세.to });
 const rows = [];
 for (const [head, list] of byHead) list.forEach((row, i) => rows.push({ file: `ep04-${head}-${String(i + 1).padStart(2, '0')}.mp3`, n: i + 1, ...row }));
 const left = rows.filter((row) => /\{[^}]*\}/.test(row.text));
 if (left.length) throw new Error(`채우지 않은 자리가 남은 녹음 줄: ${left.map((r) => `${r.file} ${r.text}`).join(' / ')}`);
 return rows;
}
export const RECORDING_COUNT = 61;

if (process.argv[1] && import.meta.url.endsWith(encodeURI(process.argv[1].replace(/\\/g, '/').split('/').pop()))) {
 const rows = recordings();
 const only = process.argv[2] === '--json';
 if (only) console.log(JSON.stringify(rows, null, 1));
 else {
  for (const r of rows) console.log([r.file, r.role, r.kind, `장면 ${r.scene ?? '-'}`, r.team || '-', r.phone ? '전화' : r.far ? '유리벽 너머' : r.self ? '내 말' : '-', r.text].join(' | '));
  console.log(`모두 ${rows.length}줄`);
 }
}
