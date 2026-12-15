// 2화에 새로 구울 소리 70개의 목록. 대본(experiences/drama/s1/ep02.mjs)에서 뽑아 쓰므로 글이 대본과 어긋날 수 없다.
// 소리를 굽는 쪽과 강의를 만드는 빌드가 이 목록 하나를 함께 쓴다: 파일 이름과 글이 여기서 정해진다(계약과_진행.md 7절).
//   · 선배는 태오 판만, 1차 오디션은 물음의 첫 벌만 쓴다(장의 「2화가 흐르는 차례」, 「1차 오디션 장면」).
//   · 팀에 따라 갈리는 두 줄(정 실장의 첫마디, 결과를 붙이던 리더의 한마디)은 두 판씩이다.
//   · 정 실장이 고향을 읽는 줄은 나라 이름을 빼고 쉼으로 둔다(장의 「소리와 그림」).
//   · 문 교수의 되묻기와 이야기 밖 코치의 말은 1화 녹음을 다시 쓰므로 이 목록에 없다. 태오의 되묻기는 2화 태오 목소리로 따로 구워
//     태오 줄 뒤(ep02-senior-05부터 07)에 둔다(12-16, 1화 태오 목소리는 힉스필드에만 있어 2화 태오와 결이 다르다).
import ep02 from '../../s1/ep02.mjs';
import { 자리사람, 자리채우기, 팀값 } from '../../s1/인물표.mjs';

// 역 → 파일 머리. 대본의 인물.<역>.소리(소리/ep02-<머리>.json)와 같은 이름이다.
export const ROLE_FILES = Object.freeze({ 이모: 'imo', 선배: 'senior', 조교: 'assistant', 편의점: 'store', 지호: 'jiho', 서하: 'seoha', 하린: 'harin', 정실장: 'jung', 조원: 'team', 교수: 'professor', 모범읽기: 'model' });
const REASK_ROLES = Object.freeze(['지호', '선배', '서하', '하린', '정실장', '조원']);
const DREAM_LABEL = Object.freeze({ 아이돌: 'idol', 배우: 'actor' });

/** 고향 이름을 뺀 글. 「고향이… {고향}. …그 역, 왜 하고 싶어요?」 → 「고향이… …그 역, 왜 하고 싶어요?」 */
export const withoutHometown = (text) => String(text).replace(/\{고향\}\. ?/g, '');

/** 2화에서 실제로 나오는 줄을 차례대로. 장면 번호(1~4)와 꿈의 판을 함께 준다. 줄은 대본의 줄 그대로다. */
export function shownLines(ep = ep02) {
 const out = [];
 const day = (n) => ep.촬영일.find((d) => d.n === n);
 for (const [scene, n] of [[1, 2], [2, 3], [3, 4], [4, 5]]) {
  const d = day(n);
  // 1차 오디션 날의 줄 목록은 두 꿈의 판과 다시 오디션 볼 때의 물음까지 한 줄로 이어 붙인 것이라 쓰지 않는다. 꿈마다 첫 벌만 담긴 판.줄을 쓴다.
  if (d.꿈) { for (const [dream, part] of Object.entries(d.꿈.판)) for (const line of part.줄) out.push({ scene, dream: DREAM_LABEL[dream], line }); continue; }
  for (const line of d.줄) out.push({ scene, dream: null, line });
 }
 return out;
}

/** 녹음 목록. { file, role, head, kind:'line'|'reask'|'model', scene, dream, team, text, direction, id } */
export function recordings(ep = ep02) {
 const byHead = new Map();
 const add = (head, row) => { if (!byHead.has(head)) byHead.set(head, []); byHead.get(head).push({ head, ...row }); };
 const shown = shownLines(ep);
 for (const { scene, dream, line } of shown) {
  if (!line.누가 || line.누가 === '학생') continue;
  const direction = String(line.지문 || '');
  const base = withoutHometown(line.말);
  const isSeat = line.누가 === '리더' || line.누가 === '다른팀리더';
  const teams = isSeat || /\{(팀|다른팀|리더|다른팀리더)\}/.test(base) ? 팀값 : [null];
  for (const team of teams) {
   const head = isSeat ? `leader-${자리사람(team, line.누가).pulse === 'F12' ? 'rivet' : 'noctin'}` : ROLE_FILES[line.누가];
   if (!head) throw new Error(`파일 이름을 모르는 역: ${line.누가}`);
   add(head, { role: line.누가, kind: 'line', scene, dream, team, text: team ? 자리채우기(base, team, 'ko') : base, direction, id: null });
  }
 }
 for (const role of REASK_ROLES) for (const text of ep.되묻기[role]) add(ROLE_FILES[role], { role, kind: 'reask', scene: null, dream: null, team: null, text, direction: '학생의 말이 잘 안 들렸을 때 되묻는다', id: null });
 for (const { scene, dream, line } of shown) if (line.누가 === '학생') add('model', { role: '모범읽기', kind: 'model', scene, dream, team: null, text: line.말, direction: String(line.지문 || ''), id: line.id, to: line.명세.to });
 for (const line of ep.처음보는대사) add('model', { role: '모범읽기', kind: 'model', scene: 5, dream: null, team: null, text: line.말, direction: line.상황, id: line.id, to: line.명세.to });
 const rows = [];
 for (const [head, list] of byHead) list.forEach((row, i) => rows.push({ file: `ep02-${head}-${String(i + 1).padStart(2, '0')}.mp3`, n: i + 1, ...row }));
 const left = rows.filter((row) => /\{[^}]*\}/.test(row.text));
 if (left.length) throw new Error(`채우지 않은 자리가 남은 녹음 줄: ${left.map((r) => `${r.file} ${r.text}`).join(' / ')}`);
 return rows;
}
export const RECORDING_COUNT = 70;

if (process.argv[1] && import.meta.url.endsWith(encodeURI(process.argv[1].replace(/\\/g, '/').split('/').pop()))) {
 const rows = recordings();
 const only = process.argv[2] === '--json';
 if (only) console.log(JSON.stringify(rows, null, 1));
 else { for (const r of rows) console.log([r.file, r.role, r.kind, `장면 ${r.scene ?? '-'}`, r.dream || '-', r.team || '-', r.text].join(' | ')); console.log(`모두 ${rows.length}줄`); }
}
