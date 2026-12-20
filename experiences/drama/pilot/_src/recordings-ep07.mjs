// 7화에 새로 구울 소리의 목록. 대본(experiences/drama/s1/ep07.mjs)에서 뽑아 쓰므로 글이 대본과 어긋날 수 없다.
// 소리를 굽는 쪽과 강의를 만드는 빌드가 이 목록 하나를 함께 쓴다: 파일 이름과 글이 여기서 정해진다(장 261220-LIFE-seoul-drama-ep6-8-play).
//   · 장면은 여덟이다. 1번 촬영일 2와 3(아침 전화, 위원장 저녁 자리), 2번 촬영일 4(바뀐 일정), 3번 촬영일 5(그날 저녁 연습), 4번 촬영일 6(교수 면담),
//     5번 촬영일 7과 8(연습실 문 앞, 사유서), 6번 촬영일 9(바보야, 고르기 포함), 7번 촬영일 10(문 닫은 식당), 8번은 처음 보는 대사다.
//   · 꿈 장면(촬영일 3, 4, 5)은 꿈 판.공통.줄을 쓴다. 바깥의 줄은 은행용이라 고친 대사의 세 후보가 모두 이어 붙어 있다.
//   · 갈래는 팀(team)과 꿈(dream)뿐이다. 팀마다 갈리는 역(리더, 비주얼, 막내, 상대역)은 파일 머리에 -rivet, -noctin을 붙인다.
//   · 앞 화와 같은 사람이 같은 글을 같은 자리에서 다시 하는 줄은 앞 화 녹음을 그대로 쓴다(REUSED). 글이 같은지는 강의 빌드가 녹음 기록과 견준다.
//   · 이모의 한 줄은 서울행 1화의 식당 소리를 그대로 다시 튼다(IMO). 새로 굽지 않는다.
//   · 판정하지 않는 내 말(누가:'나')은 학생 대신 모범 읽기 목소리로 굽는다. 글로 보내는 말(글로:true)은 소리가 없다. 이름은 SELF_IDS다.
//   · 메일, 문자, 시간표, 일정표, 사유서, 벽의 약속, 쪽지, 방의 글은 소리가 없다.
import ep07 from '../../s1/ep07.mjs';
import { 팀값 } from '../../s1/인물표.mjs';
import { DREAM_OF, soundKey } from './recordings-ep06.mjs';

// 역 → 파일 머리. 같은 사람은 앞 화와 같은 머리를 쓴다(위원장은 동아리 회장 chair와 다른 사람이다).
export const ROLE_FILES = Object.freeze({
 정실장: 'jung', 위원장: 'festival', 교수: 'professor', 서하: 'seoha', 하린: 'harin', 이모: 'imo', 모범읽기: 'model',
 상대역: 'partner', 비주얼: 'visual', 막내: 'maknae', 리더: 'leader',
});
export const TEAM_ROLES = Object.freeze(['상대역', '비주얼', '막내', '리더']);
/** 7화에서 소리로 되묻는 사람. 리더에게 하는 학생 줄은 없다(문 앞의 말은 판정하지 않는다). */
export const REASK_ROLES = Object.freeze(['위원장', '정실장', '상대역', '교수', '서하', '하린']);
/** 앞 화 녹음을 그대로 쓰는 줄: 파일 머리(팀 역은 팀까지) → { 글: 재생 사본 이름 }. */
export const REUSED = Object.freeze({
 professor: Object.freeze({
  '다음 주 금요일 오후 여섯 시까지예요. 늦게 내면 안 돼요.': 'ep01-professor-05.mp3', '그래요. 모르는 거 있으면 언제든지 와요.': 'ep01-professor-06.mp3',
  '네? 다시 한번 말해 볼래요?': 'ep01-professor-07.mp3', '음, 잘 못 들었어요. 조금만 더 크게 말해 줄래요?': 'ep01-professor-08.mp3', '천천히 말해도 괜찮아요.': 'ep01-professor-09.mp3',
 }),
 jung: Object.freeze({ '…다시.': 'ep02-jung-10.mp3', '못 들었어요. 한 번 더.': 'ep02-jung-11.mp3', '천천히 해요. 시간은 있어요.': 'ep02-jung-12.mp3' }),
 seoha: Object.freeze({ '네? 한 번만 더 말해 줄래요?': 'ep02-seoha-03.mp3', '천천히 해도 괜찮아요.': 'ep02-seoha-05.mp3' }),
 'partner-rivet': Object.freeze({ '서울, 어때요?': 'ep06-partner-rivet-02.mp3' }),
 'partner-noctin': Object.freeze({ '서울, 어때요?': 'ep06-partner-noctin-02.mp3' }),
});
/** 1화 앞 식당에서 이모가 한 그 소리(서울행 첫 판). 강의에는 재생 사본으로 실린다. sha256은 12-20에 받아 적어 대본과 같은 말임을 확인한 그 파일의 지문이다. */
export const IMO = Object.freeze({ file: 'ep07-imo-ep01.mp3', source: 'experiences/seoul-arrival/assets/snd/sfx_imo.mp3', sha256: '68444358c31569bf97d88c78fe56ed1935f79d9f097401439df4af2056414fb1' });
/** 고친 대사는 5화 최종 심사의 모범 읽기를 그대로 쓴다: 줄 id → 재생 사본 이름. 차례는 후보 차례다. */
export const REUSED_MODELS = Object.freeze({ 's1e07-a5': 'ep05-model-04.mp3', 's1e07-a5-c2': 'ep05-model-05.mp3', 's1e07-a5-c3': 'ep05-model-06.mp3' });
/** 장면 → 촬영일. 꿈 장면은 DREAM_DAYS의 판.공통.줄이다. */
export const SCENE_DAYS = Object.freeze({ 1: [2, 3], 2: [4], 3: [5], 4: [6], 5: [7, 8], 6: [9], 7: [10] });
const DREAM_DAYS = new Set([3, 4, 5]);
export const REVIEW_SCENE = 8;
/** 고르기 갈래의 이름(대본 고르기.갈래의 차례). */
export const CHOICE_KEYS = Object.freeze(['mom', 'class', 'meal']);
/** 판정하지 않는 내 말의 이름. typed는 소리 없이 글로 보내는 말이다. */
export const SELF_IDS = Object.freeze({
 '얼굴에 써 있어.': 's1e07-face', '거의 다 왔는데, 마지막만 저 혼자 늦었죠? 한 번만 더요!': 's1e07-more', '…수업은 절대 빠지지 않겠습니다.': 's1e07-vow',
 '그날 밤에 혼자 다시 왔어요. 새벽까지 연습하다가 늦잠을 잤어요.': 's1e07-truth', '다음 주 금요일에 사유서를 내요. 그날 저녁 일곱 시 어때요?': 's1e07-seven',
 '엄마한테 오디션 본 거 말 안 했어. 붙은 것도.': 's1e07-tell-mom', '수업에 너무 많이 빠졌어. 이대로면 F래.': 's1e07-tell-class', '요즘은 밥 먹는 시간도 아까워.': 's1e07-tell-meal',
});
export const TYPED_IDS = Object.freeze({
 '미안해요. 오늘은 얼굴 보기가 부끄러워요. 일요일 밤에 꼭 연락할게요.': 's1e07-text-late', '저 지금 밥 먹었어요. 금요일에 기다리게 해서 미안해요. 내일은 꼭 갈게요.': 's1e07-text-ate',
 '합격자는 나야. 미안해. 10월에 무대에 서. …밥 먹었어?': 's1e07-text-mom',
});

const dayOf = (ep, n) => { const found = ep.촬영일.find((d) => d.n === n); if (!found) throw new Error(`대본에 촬영일 ${n}이 없다`); return found; };

/** 7화에서 실제로 나오는 줄을 차례대로. { scene, day, line, choice? }. 줄은 대본의 줄 그대로다(고르기 갈래의 줄과 반응에는 choice에 갈래 이름). */
export function shownLines(ep = ep07) {
 const out = [], { 갈래 } = ep.고르기 ?? {};
 if (!Array.isArray(갈래) || 갈래.length !== CHOICE_KEYS.length) throw new Error('고르기의 갈래가 셋이 아니다');
 let asked = 0;
 for (const [scene, days] of Object.entries(SCENE_DAYS)) for (const n of days) {
  const d = dayOf(ep, n), lines = DREAM_DAYS.has(n) ? d.꿈?.판?.공통?.줄 : d.줄;
  if (!Array.isArray(lines) || Boolean(d.꿈) !== DREAM_DAYS.has(n)) throw new Error(`촬영일 ${n}의 줄을 찾지 못했다`);
  for (const line of lines) {
   out.push({ scene: Number(scene), day: n, line });
   if (n === 9 && /고르는 순간/.test(String(line.지문 ?? ''))) {
    asked += 1;
    갈래.forEach((g, i) => { if (g.줄?.누가 !== '나' || g.반응?.누가 !== '하린') throw new Error('고르기의 갈래가 내 말과 하린의 답이 아니다'); for (const t of [g.줄, g.반응]) out.push({ scene: Number(scene), day: n, line: t, choice: CHOICE_KEYS[i] }); });
   }
  }
 }
 if (asked !== 1) throw new Error(`촬영일 9에서 고르는 순간을 하나로 찾지 못했다(${asked}개)`);
 return out;
}

/** 앞 화 녹음을 쓰는 줄의 목록(강의가 소리를 찾을 때 새 녹음과 함께 본다). */
export const reusedFiles = () => Object.entries(REUSED).flatMap(([head, list]) => Object.entries(list).map(([text, file]) => ({ file, head, kind: 'line', text, reused: true })));

/** 녹음 목록. { file, n, head, role, kind:'line'|'reask'|'model', scene, team, dream, choice, text, direction, id, to, self } */
export function recordings(ep = ep07) {
 const byHead = new Map(), used = new Set();
 const base = { team: null, dream: null, choice: null, id: null, to: null, cells: null, self: false };
 const add = (head, row) => {
  if (Object.hasOwn(REUSED[head] ?? {}, row.text)) { used.add(soundKey(head, row.text)); return; }
  if (!byHead.has(head)) byHead.set(head, []);
  const list = byHead.get(head), same = list.find((x) => x.text === row.text && x.kind === row.kind);
  if (!same) { list.push({ head, ...base, ...row }); return; }
  if (row.kind === 'model') throw new Error(`모범 읽기의 글이 겹친다: ${row.text}`);
 };
 const headOf = (role) => { const head = ROLE_FILES[role]; if (!head) throw new Error(`파일 이름을 모르는 역: ${role}`); return head; };
 const speak = (role, row) => { if (TEAM_ROLES.includes(role)) for (const team of 팀값) add(`${headOf(role)}-${team}`, { role, team, ...row }); else add(headOf(role), { role, ...row }); };
 const shown = shownLines(ep);
 for (const { scene, line, choice } of shown) {
  if (!line.누가 || ['학생', '나'].includes(line.누가) || line.글 || line.다시듣기) continue;
  const row = { kind: 'line', scene, direction: String(line.지문 || ''), choice: choice ?? null };
  const parts = Object.entries(line.꿈판 ?? {}).filter(([, t]) => t.말);
  if (!parts.length) { speak(line.누가, { ...row, text: line.말 }); continue; }
  if (parts.length !== 2) throw new Error(`두 문의 말이 모두 있지 않다: ${line.말}`);
  for (const [part, t] of parts) {
   if (!t.말.includes('{팀}')) speak(line.누가, { ...row, dream: DREAM_OF[part], text: t.말 });
   // 팀 이름이 든 정 실장의 소개는 팀마다 한 벌이다(파일 머리는 같은 사람이다).
   else for (const [team, 이름] of Object.entries(TEAM_SOUND)) speak(line.누가, { ...row, dream: DREAM_OF[part], team, text: t.말.replace('{팀}', 이름) });
  }
 }
 for (const role of REASK_ROLES) {
  const lines = ep.되묻기?.[role];
  if (!Array.isArray(lines) || lines.length !== 3) throw new Error(`되묻기가 셋이 아니다: ${role}`);
  lines.forEach((text) => speak(role, { kind: 'reask', scene: null, text, direction: '학생의 말이 잘 안 들렸을 때 되묻는다' }));
 }
 const model = (row) => add('model', { role: '모범읽기', kind: 'model', ...row }), selves = new Set();
 for (const { scene, line, choice } of shown) {
  const row = { scene, direction: String(line.지문 || ''), choice: choice ?? null };
  if (line.누가 === '나') {
   if (line.판정 !== false) throw new Error(`판정하지 않는 내 말이 아니다: ${line.말}`);
   const id = (line.글로 ? TYPED_IDS : SELF_IDS)[line.말];
   if (!id) throw new Error(`이름을 정하지 않은 내 말이다: ${line.말}`);
   selves.add(id);
   if (!line.글로) model({ ...row, text: line.말, id, self: true });
  } else if (line.누가 === '학생' && !REUSED_MODELS[line.id]) model({ ...row, text: line.말, id: line.id, to: line.명세.to });
 }
 const missing = [...Object.values(SELF_IDS), ...Object.values(TYPED_IDS)].filter((id) => !selves.has(id));
 if (missing.length) throw new Error(`대본에서 사라진 내 말이 있다: ${missing.join(', ')}`);
 for (const line of ep.처음보는대사) model({ scene: REVIEW_SCENE, text: line.말, direction: line.상황, id: line.id, to: line.명세.to });
 const stale = reusedFiles().filter((f) => !used.has(soundKey(f.head, f.text)));
 if (stale.length) throw new Error(`7화에 나오지 않는 앞 화 녹음이 목록에 있다: ${stale.map((f) => f.file).join(', ')}`);
 const rows = [];
 for (const [head, list] of byHead) list.forEach((row, i) => rows.push({ file: `ep07-${head}-${String(i + 1).padStart(2, '0')}.mp3`, n: i + 1, ...row }));
 const left = rows.filter((row) => /\{[^}]*\}/.test(row.text));
 if (left.length) throw new Error(`채우지 않은 자리가 남은 녹음 줄: ${left.map((r) => `${r.file} ${r.text}`).join(' / ')}`);
 return rows;
}
/** 정 실장이 소리 내어 부르는 팀 이름(화면의 표기와 같다). */
export const TEAM_SOUND = Object.freeze({ rivet: '리벳', noctin: '녹틴' });

if (process.argv[1] && import.meta.url.endsWith(encodeURI(process.argv[1].replace(/\\/g, '/').split('/').pop()))) {
 const rows = recordings();
 if (process.argv[2] === '--json') console.log(JSON.stringify(rows, null, 1));
 else {
  for (const r of rows) console.log([r.file, r.role, r.kind, `장면 ${r.scene ?? '-'}`, [r.team, r.dream, r.choice, r.id].filter((x) => x !== null).join(' ') || '-', r.text].join(' | '));
  console.log(`모두 ${rows.length}줄`);
 }
}
