// 8화에 새로 구울 소리의 목록. 대본(experiences/drama/s1/ep08.mjs)에서 뽑아 쓰므로 글이 대본과 어긋날 수 없다.
// 소리를 굽는 쪽과 강의를 만드는 빌드가 이 목록 하나를 함께 쓴다: 파일 이름과 글이 여기서 정해진다(장 261220-LIFE-seoul-drama-ep6-8-play).
//   · 장면은 아홉이다. 1번 촬영일 2(국제처), 2번 촬영일 3(철거 유예), 3번 촬영일 4(발표), 4번 촬영일 5와 6(출연자 입구, 인터뷰), 5번 촬영일 7(리허설),
//     6번 촬영일 8(무대 뒤, 고르기 포함), 7번 촬영일 9와 10(무대 인사, 막이 내린 뒤), 8번 촬영일 11과 12(같이 먹자, 다음 날), 9번은 처음 보는 대사다.
//   · 꿈 장면(촬영일 6)은 꿈 판.공통.줄을, 촬영일 7과 9는 문마다의 판.아이돌.줄과 판.배우.줄을 쓴다. 바깥의 줄은 은행용이라 세 후보와 재촬영용 물음 벌까지 이어 붙어 있다.
//   · 팀마다 갈리는 역은 파일 머리에 -rivet, -noctin을 붙인다. 이 팀 이름은 학생의 팀이다: 다른 팀 리더(other)의 -rivet은 리벳 학생이 듣는 녹틴 리더의 말이다.
//   · 멤버 이름과 팀 이름이 든 줄은 팀마다 채운 글로 굽는다. 학생 이름({이름})은 소리로 부르지 않는다: 이름을 뺀 글(SPOKEN)을 굽고 이름은 자막에만 보인다.
//   · 앞 화와 같은 사람이 같은 글을 다시 하는 줄은 앞 화 녹음을 그대로 쓴다(REUSED). 글이 같은지는 강의 빌드가 녹음 기록과 견준다.
//     국제처 담당자의 되묻기는 글이 5화와 같지만 다시 굽는다. 5화는 전화 너머라 소리를 수화기처럼 깎았고, 8화는 창구에서 마주 보고 말한다.
//   · 판정하지 않는 내 말(누가:'나')은 모범 읽기 목소리로 굽는다. 엄마에게 하는 말(글로:true)과 방의 내 글은 소리가 없다.
//   · 엄마의 우리말, 표, 순서지, 쪽지, 방의 글, 통화 화면은 소리가 없다. 엄마의 되묻기도 소리가 없다.
import ep08 from '../../s1/ep08.mjs';
import { 팀값, 자리채우기 } from '../../s1/인물표.mjs';
import { DREAM_OF, soundKey } from './recordings-ep06.mjs';

export const ROLE_FILES = Object.freeze({
 담당자: 'office', 회장: 'chair', 교수: 'professor', 후배: 'junior', 선배: 'senior', 진행자: 'host', 정실장: 'jung', 하린: 'harin', 지호: 'jiho', 관객: 'audience',
 무대감독: 'stage', 엄마: 'mom', 이모: 'imo', 모범읽기: 'model', 상대역: 'partner', 비주얼: 'visual', 막내: 'maknae', 리더: 'leader', 다른팀리더: 'other',
});
export const TEAM_ROLES = Object.freeze(['상대역', '비주얼', '막내', '리더', '다른팀리더']);
/** 소리로 되묻는 사람. 엄마의 되묻기는 우리말이라 글로만 보인다. */
export const REASK_ROLES = Object.freeze(['담당자', '회장', '교수', '진행자', '정실장', '하린', '지호', '관객']);
/** 앞 화 녹음을 그대로 쓰는 줄: 파일 머리(팀 역은 팀까지) → { 글: 재생 사본 이름 }. */
export const REUSED = Object.freeze({
 chair: Object.freeze({ '…응?': 'ep03-chair-04.mp3' }),
 professor: Object.freeze({ '네? 다시 한번 말해 볼래요?': 'ep01-professor-07.mp3', '음, 잘 못 들었어요. 조금만 더 크게 말해 줄래요?': 'ep01-professor-08.mp3', '천천히 말해도 괜찮아요.': 'ep01-professor-09.mp3' }),
 jung: Object.freeze({ '…다시.': 'ep02-jung-10.mp3', '못 들었어요. 한 번 더.': 'ep02-jung-11.mp3', '천천히 해요. 시간은 있어요.': 'ep02-jung-12.mp3' }),
 harin: Object.freeze({ '…뭐?': 'ep07-harin-08.mp3' }),
 'partner-rivet': Object.freeze({ '서울, 어때요?': 'ep06-partner-rivet-02.mp3' }),
 'partner-noctin': Object.freeze({ '서울, 어때요?': 'ep06-partner-noctin-02.mp3' }),
});
/** 고친 대사는 5화 최종 심사의 모범 읽기를 그대로 쓴다: 줄 id → 재생 사본 이름. 차례는 후보 차례이고 두 문이 같은 셋을 쓴다. */
export const OWN_MODELS = Object.freeze(['ep05-model-04.mp3', 'ep05-model-05.mp3', 'ep05-model-06.mp3']);
export const REUSED_MODELS = Object.freeze(Object.fromEntries(['s1e08-i5', 's1e08-a7'].flatMap((id) => [[id, OWN_MODELS[0]], [`${id}-c2`, OWN_MODELS[1]], [`${id}-c3`, OWN_MODELS[2]]])));
/** 학생 이름이 든 줄의 소리 글. 자막에는 이름이 그대로 보인다. */
export const SPOKEN = Object.freeze({
 '그리고 우리 다섯 번째 멤버, {이름}!': '그리고 우리 다섯 번째 멤버!', '그리고 우리 주연, {이름}!': '그리고 우리 주연!', '{이름}! {이름}! 사랑해!': '사랑해!',
});
export const soundText = (text) => SPOKEN[text] ?? text;
/** 장면 → 촬영일. */
export const SCENE_DAYS = Object.freeze({ 1: [2], 2: [3], 3: [4], 4: [5, 6], 5: [7], 6: [8], 7: [9, 10], 8: [11, 12] });
/** 꿈 장면의 판: 공통 하나이거나 문마다 하나다. */
const DREAM_DAYS = Object.freeze({ 6: ['공통'], 7: ['아이돌', '배우'], 9: ['아이돌', '배우'] });
export const REVIEW_SCENE = 9;
/** 고르기 갈래의 이름(대본 고르기.갈래의 차례). */
export const CHOICE_KEYS = Object.freeze(['first', 'radio', 'sorry']);
/** 인터뷰의 갈림(대본 갈림)에서 고르는 두 답의 이름. */
export const ANSWER_KEYS = Object.freeze(['friend', 'alone']);
/** 판정하지 않는 내 말의 이름. 팀마다 다른 팀 인사는 채운 글로 적는다. */
export const SELF_IDS = Object.freeze({
 '한 번만…': 's1e08-once', '진짜네. 네가 먼저 왔네.': 's1e08-see-first', '무전기 잘 어울린다.': 's1e08-see-radio', '그때 일… 다시 미안해.': 's1e08-see-sorry',
 '안녕하세요, {팀}입니다!': 's1e08-hello-team', '안녕하세요, 「안녕, 서울」입니다!': 's1e08-hello-cast',
 '아니요, 도와준 동기가 있었어요.': 's1e08-i1-friend', '네, 혼자 했어요.': 's1e08-i1-alone',
});
/** 엄마에게 하는 말(소리 없이, 녹음도 판정도 없다)과 방에 쓰는 내 글. */
export const SAY_IDS = Object.freeze({ '아니. 엄마는 밥 먹었어?': 's1e08-to-mom' });
export const TYPED_IDS = Object.freeze({ '네, 잘 먹었어요. 다들 고마워요!': 's1e08-text-thanks' });

const dayOf = (ep, n) => { const found = ep.촬영일.find((d) => d.n === n); if (!found) throw new Error(`대본에 촬영일 ${n}이 없다`); return found; };
const TEAM_KEYS = /\{(리더|비주얼|막내|상대역|다른팀리더|팀|다른팀)\}/;

/** 8화에서 실제로 나오는 줄을 차례대로. { scene, day, line, choice?, dream?, answer? }. 줄은 대본의 줄 그대로다.
 *  choice는 고르기 갈래, dream은 그 문에서만 나오는 줄, answer는 인터뷰 갈림에서만 나오는 줄(again 되묻는 말, friend와 alone은 고르는 답, end는 혼자 했다고 한 뒤의 말)이다. */
export function shownLines(ep = ep08) {
 const out = [], { 갈래 } = ep.고르기 ?? {};
 if (!Array.isArray(갈래) || 갈래.length !== CHOICE_KEYS.length) throw new Error('고르기의 갈래가 셋이 아니다');
 let asked = 0, forked = 0;
 for (const [scene, days] of Object.entries(SCENE_DAYS)) for (const n of days) {
  const d = dayOf(ep, n), at = { scene: Number(scene), day: n }, parts = DREAM_DAYS[n];
  if (Boolean(d.꿈) !== Boolean(parts)) throw new Error(`촬영일 ${n}이 꿈 장면인지 아닌지가 다르다`);
  for (const part of parts ?? [null]) {
   const lines = part ? d.꿈?.판?.[part]?.줄 : d.줄, dream = part && part !== '공통' ? DREAM_OF[part] : undefined;
   if (!Array.isArray(lines)) throw new Error(`촬영일 ${n}의 줄을 찾지 못했다`);
   for (const line of lines) {
    out.push({ ...at, line, ...(dream ? { dream } : {}) });
    if (line.갈림) {
     forked += 1;
     const { 안들림, 답하기, 끝 } = line.갈림;
     if (안들림?.누가 !== '진행자' || 끝?.누가 !== '진행자' || 답하기?.고르기?.length !== 2 || 답하기.고르기[1].다음 !== '끝') throw new Error('인터뷰의 갈림이 되묻는 말, 두 답, 끝 말이 아니다');
     out.push({ ...at, line: 안들림, answer: 'again' });
     답하기.고르기.forEach((g, i) => out.push({ ...at, line: { 누가: '나', 판정: false, 말: g.말, 뜻: g.뜻 }, answer: ANSWER_KEYS[i] }));
     out.push({ ...at, line: 끝, answer: 'end' });
    }
    if (n === 8 && /고르는 순간/.test(String(line.지문 ?? ''))) {
     asked += 1;
     갈래.forEach((g, i) => { if (g.줄?.누가 !== '나' || g.반응?.누가 !== '하린') throw new Error('고르기의 갈래가 내 말과 하린의 답이 아니다'); for (const t of [g.줄, g.반응]) out.push({ ...at, line: t, choice: CHOICE_KEYS[i] }); });
    }
   }
  }
 }
 if (asked !== 1 || forked !== 1) throw new Error(`고르는 순간이나 인터뷰의 갈림을 하나로 찾지 못했다(${asked}개, ${forked}개)`);
 return out;
}

/** 앞 화 녹음을 쓰는 줄의 목록(강의가 소리를 찾을 때 새 녹음과 함께 본다). */
export const reusedFiles = () => Object.entries(REUSED).flatMap(([head, list]) => Object.entries(list).map(([text, file]) => ({ file, head, kind: 'line', text, reused: true })));
/** 이 줄의 글이 팀마다 다른가. */
export const byTeamText = (text) => TEAM_KEYS.test(text);

/** 녹음 목록. { file, n, head, role, kind:'line'|'reask'|'model', scene, team, dream, choice, text, direction, id, also, to, self, phone } */
export function recordings(ep = ep08) {
 const byHead = new Map(), used = new Set();
 const base = { team: null, dream: null, choice: null, id: null, also: [], to: null, cells: null, self: false, phone: false };
 const add = (head, row) => {
  if (Object.hasOwn(REUSED[head] ?? {}, row.text)) { used.add(soundKey(head, row.text)); return; }
  if (!byHead.has(head)) byHead.set(head, []);
  const list = byHead.get(head), same = list.find((x) => x.text === row.text && x.kind === row.kind);
  if (!same) { list.push({ head, ...base, ...row }); return; }
  // 리허설에서 맞춘 인사를 무대에서 그대로 다시 한다. 모범 읽기는 하나다.
  if (row.kind === 'model') { if (!row.id || same.to !== row.to) throw new Error(`모범 읽기의 글이 겹친다: ${row.text}`); same.also = [...same.also, row.id]; }
 };
 const headOf = (role) => { const head = ROLE_FILES[role]; if (!head) throw new Error(`파일 이름을 모르는 역: ${role}`); return head; };
 const speak = (role, row) => {
  const text = soundText(row.text);
  if (TEAM_ROLES.includes(role)) for (const team of 팀값) add(`${headOf(role)}-${team}`, { role, team, ...row, text: 자리채우기(text, team) });
  else if (byTeamText(text)) for (const team of 팀값) add(headOf(role), { role, team, ...row, text: 자리채우기(text, team) });
  else add(headOf(role), { role, ...row, text });
 };
 const shown = shownLines(ep);
 for (const { scene, line, choice, dream } of shown) {
  if (!line.누가 || ['학생', '나'].includes(line.누가) || line.글 || line.우리말) continue;
  const row = { kind: 'line', scene, direction: String(line.지문 || ''), choice: choice ?? null, dream: dream ?? null, ...(line.누가 === '엄마' ? { phone: true } : {}) };
  const parts = Object.entries(line.꿈판 ?? {}).filter(([, t]) => t.말), 나라 = line.나라판?.그밖;
  // 문에 따라 사람까지 바뀌는 줄(테이프를 감는 리더, 큐카드를 건네는 상대역)은 그 문의 사람 목소리로 굽는다.
  const forDream = new Set(parts.map(([part]) => DREAM_OF[part]));
  // 나라마다 다른 음식을 말하는 줄은 음식 사진이 없어 「그밖」의 말만 쓴다.
  if (!나라?.말 && (!parts.length || forDream.size === 1)) speak(line.누가, { ...row, text: line.말 });
  for (const [part, t] of parts) speak(t.누가 ?? line.누가, { ...row, dream: DREAM_OF[part], text: t.말 });
  if (나라?.말) speak(line.누가, { ...row, direction: String(나라.지문 || row.direction), text: 나라.말 });
 }
 for (const role of REASK_ROLES) {
  const lines = ep.되묻기?.[role];
  if (!Array.isArray(lines) || lines.length !== 3) throw new Error(`되묻기가 셋이 아니다: ${role}`);
  lines.forEach((text) => speak(role, { kind: 'reask', scene: null, text, direction: '학생의 말이 잘 안 들렸을 때 되묻는다' }));
 }
 const model = (row) => add('model', { role: '모범읽기', kind: 'model', ...row }), selves = new Set();
 for (const { scene, line, choice, dream } of shown) {
  const row = { scene, direction: String(line.지문 || ''), choice: choice ?? null, dream: dream ?? null };
  if (line.누가 === '나') {
   if (line.판정 !== false) throw new Error(`판정하지 않는 내 말이 아니다: ${line.말}`);
   const id = (line.글로 ? SAY_IDS : SELF_IDS)[line.말];
   if (!id) throw new Error(`이름을 정하지 않은 내 말이다: ${line.말}`);
   selves.add(id);
   if (line.글로) continue;
   if (byTeamText(line.말)) for (const team of 팀값) model({ ...row, team, text: 자리채우기(line.말, team), id: `${id}.${team}`, self: true });
   else if (id !== 's1e08-once' || dream !== 'actor') model({ ...row, text: line.말, id, self: true });   // 「한 번만…」은 두 문이 같은 말이다
  } else if (line.누가 === '학생' && line.id && !REUSED_MODELS[line.id]) model({ ...row, text: line.말, id: line.id, to: line.명세.to });
 }
 const missing = [...Object.values(SELF_IDS), ...Object.values(SAY_IDS)].filter((id) => !selves.has(id));
 if (missing.length) throw new Error(`대본에서 사라진 내 말이 있다: ${missing.join(', ')}`);
 for (const line of ep.처음보는대사) model({ scene: REVIEW_SCENE, text: line.말, direction: line.상황, id: line.id, to: line.명세.to });
 const stale = reusedFiles().filter((f) => !used.has(soundKey(f.head, f.text)));
 if (stale.length) throw new Error(`8화에 나오지 않는 앞 화 녹음이 목록에 있다: ${stale.map((f) => f.file).join(', ')}`);
 const rows = [];
 for (const [head, list] of byHead) list.forEach((row, i) => rows.push({ file: `ep08-${head}-${String(i + 1).padStart(2, '0')}.mp3`, n: i + 1, ...row }));
 const left = rows.filter((row) => /\{[^}]*\}/.test(row.text));
 if (left.length) throw new Error(`채우지 않은 자리가 남은 녹음 줄: ${left.map((r) => `${r.file} ${r.text}`).join(' / ')}`);
 return rows;
}

if (process.argv[1] && import.meta.url.endsWith(encodeURI(process.argv[1].replace(/\\/g, '/').split('/').pop()))) {
 const rows = recordings();
 if (process.argv[2] === '--json') console.log(JSON.stringify(rows, null, 1));
 else {
  for (const r of rows) console.log([r.file, r.role, r.kind, `장면 ${r.scene ?? '-'}`, [r.team, r.dream, r.choice, r.id, ...r.also].filter((x) => x !== null).join(' ') || '-', r.text].join(' | '));
  console.log(`모두 ${rows.length}줄`);
 }
}
