// 고친 5화 대본 확인: 학생 줄 checkSpec과 모범 · 변형 판정(표 줄은 칸 여덟), 검수 상태, 방장면줄, 꼴 몇 가지, 금지 낱말.
import {pathToFileURL} from 'node:url';
import {readFileSync} from 'node:fs';
const root = process.argv[2];
const u = p => pathToFileURL(root + '/' + p).href;
const J = await import(u('tools/lib/드라마판정.mjs'));
const {자리사람} = await import(u('experiences/drama/s1/인물표.mjs'));
const RU = await import(u('tools/lib/drama-spec-review-unit.mjs'));
const 진도 = await import(u('experiences/drama/s1/진도기록.mjs'));
const {후보모음} = await import(u('experiences/drama/s1/ep02.mjs'));
const ep = (await import(u('experiences/drama/s1/ep05.mjs'))).default;
const src = readFileSync(root + '/experiences/drama/s1/ep05.mjs', 'utf8');
const out = r => r.verdict === 'pass' ? (r.sure ? '확실' : '보류') : r.verdict === 'note' ? (r.note.kind === 'ending' ? '끝맺음' : r.note.kind === 'length' ? '짧음' : r.note.kind === 'missing' ? `빠짐:${r.note.word}` : r.note.kind + (r.note.got ? ':' + r.note.got : '')) : String(r.verdict);
const 문제 = [];

// 1. 학생 줄(장면 · 꿈 · 처음 보는 대사)
for (const entry of RU.dramaReviewRows(ep)) {
  const spec = RU.dramaSpecOf(entry), id = entry.row.id, st = RU.dramaReviewStatus(entry, ep.id);
  const p = J.checkSpec(spec);
  if (p.length) 문제.push(`${id} checkSpec ${JSON.stringify(p)}`);
  if (spec.부르는말) {
    const 칸들 = new Map();
    for (const cell of J.CALL_CELLS) {
      const s = {...J.expandCallCell(spec, {...cell, name: 자리사람(cell.team, spec.상대).이름}), id: J.callCellId(id, cell)};
      const cp = J.checkSpec(s), own = out(J.judgeLine(s, {transcript: s.line})), vs = (s.variants || []).map(v => out(J.judgeLine(s, {transcript: v})));
      if (cp.length) 문제.push(`${s.id} checkSpec ${JSON.stringify(cp)}`);
      if (own !== '확실') 문제.push(`${s.id} 모범 ${own}`);
      vs.forEach((v, k) => { if (!['확실', '보류'].includes(v)) 문제.push(`${s.id} 변형 ${s.variants[k]} ${v}`); });
      const key = `「${s.line}」 모범 ${own} · 변형 ${vs.join(',')}`;
      칸들.set(key, [...(칸들.get(key) || []), s.id.split(':')[1]]);
    }
    console.log(`${id} [${st.status}] 상대 ${spec.상대}`);
    for (const [k, v] of 칸들) console.log(`   ${v.join(' ')} → ${k}`);
  } else {
    const own = out(J.judgeLine(spec, {transcript: spec.line})), vs = (spec.variants || []).map(v => out(J.judgeLine(spec, {transcript: v})));
    if (own !== '확실') 문제.push(`${id} 모범 ${own}`);
    vs.forEach((v, k) => { if (!['확실', '보류'].includes(v)) 문제.push(`${id} 변형 ${spec.variants[k]} ${v}`); });
    console.log(`${id} [${st.status}] 모범 ${own} · 변형 ${vs.join(',')}`);
  }
}
// 2. 방 장면 · 후보 · 촬영일
const room = ep.촬영일.find(d => d.방장면);
const 장면 = 진도.방장면줄(room);
console.log('방장면줄', 장면.id, 장면.줄들.map(z => z.id).join(' '));
console.log('후보모음', Object.keys(후보모음(ep)));
console.log('촬영일', ep.촬영일.map(d => `${d.n}:${d.이름}${d.칸 ? JSON.stringify(d.칸) : ''}${d.조각 ? ' 조각 ' + d.조각 : ''}${d.방장면 ? ' 방장면' : ''}`).join(' | '));
// 3. 꼴 몇 가지(시험 「꼴」의 줄 검사와 같은 셈, 다리 줄은 따로 센다)
const rowsOf = d => d.꿈 ? Object.values(d.꿈.판).flatMap(v => v.줄.map((row, i, list) => ({row, list, i}))) : (d.줄 || []).map((row, i, list) => ({row, list, i}));
const used = new Set(ep.촬영일.flatMap(d => d.칸 || []));
if (ep.칸.length !== 16 || ep.칸.some((c, k) => c.n !== k + 1 || !used.has(c.n)) || [...used].some(n => n < 1 || n > 16)) 문제.push('칸과 촬영일의 칸이 맞지 않는다');
for (const d of ep.촬영일) for (const {row, list, i} of rowsOf(d)) {
  if (row.다리) { if (!row.다리.아이돌로?.말 || !row.다리.아이돌로?.뜻 || !row.다리.배우로?.말 || !row.다리.배우로?.뜻) 문제.push('다리 줄 말 · 뜻'); continue; }
  if (row.글) { if (!row.말 || !row.뜻) 문제.push(`글 줄 말 · 뜻 ${row.id}`); if (row.쓴사람 && !(row.쓴사람 in ep.인물)) 문제.push(`쓴사람 ${row.쓴사람}`); continue; }
  if (!row.누가) { if (!row.지문) 문제.push(`지문 없는 줄 ${JSON.stringify(row).slice(0, 60)}`); continue; }
  if (row.누가 !== '학생' && row.누가 !== '나') { if (!(row.누가 in ep.인물)) 문제.push(`인물에 없는 ${row.누가}`); if (!row.말 || !row.뜻) 문제.push(`말 · 뜻 ${row.누가}`); for (const k of ['목소리', '소리']) if (!(k in ep.인물[row.누가])) 문제.push(`인물.${row.누가}.${k}`); continue; }
  if (row.누가 === '학생') {
    if (!row.지문 || !row.문법?.length || !row.명세?.keys?.length) 문제.push(`학생 줄 칸 ${row.id}`);
    let who = row.듣는이; for (let k = i - 1; !who && k >= 0; k--) if (list[k].누가 && !['학생', '나'].includes(list[k].누가)) who = list[k].누가;
    if (ep.되묻기[who]?.length !== 3) 문제.push(`${row.id}의 상대 ${who} 되묻기`);
  }
}
// 4. 금지 낱말 · 줄표 · id 자리
const 글만 = src.split(/\r?\n/).filter(l => !l.trim().startsWith('//')).join('\n');
// 두 팀 이름과 여덟 멤버 이름은 옛 팀(오팔린 · 스웰)과 지금 팀(리벳 · 녹틴, 12-09) 모두 막는다. 「보니」(가 보니까)와 「Rea」(Really)는 낱말 경계로만 본다.
const 이름낱말 = ['윤슬', '세린', '미아', '소이', '노아', '시우', '재윤', '유찬', '오팔린', '스웰', 'OPALIN', 'SWELL', 'Opalin', 'Swell', '카린', '루이', '레아', '보니', '태혁', '카일', '제이든', '도하', '리벳', '녹틴', 'RIVET', 'NOCTIN', 'Rivet', 'Noctin', 'Karin', 'Rui', 'Rea', 'Bonnie', 'Taehyuk', 'Kyle', 'Jayden', 'Doha'];
const 낱말로 = w => new RegExp(/^[A-Za-z]/.test(w) ? `\b${w}\b` : `(?<![가-힣])${w}(?![가-힣])|${w}(?:아|야|언니|형|누나|오빠|님|씨)(?![가-힣])`);
for (const w of 이름낱말) if (낱말로(w).test(글만)) 문제.push(`금지 낱말 ${w}`);
for (const w of ['쇼케이스', '영화제', '시사회', '티저', '수민', '계약', '정산', '출연료', '숙소']) if (글만.includes(w)) 문제.push(`금지 낱말 ${w}`);
for (const w of 이름낱말) if (낱말로(w).test(src)) 문제.push(`주석까지 ${w}`);
for (const w of ['쇼케이스', '영화제']) if (src.includes(w)) 문제.push(`주석까지 ${w}`);
const 멤버글 = [...room.줄.filter(r => r.글).flatMap(r => [r.말, r.제목, ...Object.values(r.꿈판 || {}).flatMap(v => [v.말, v.제목])]), ...['리더', '막내', '비주얼', '상대역'].flatMap(k => ep.되묻기[k])].filter(Boolean);
for (const t of 멤버글) if (/언니|형|누나|오빠/.test(t)) 문제.push(`멤버 줄 호칭 ${t}`);
for (const t of [ep.지난회, ep.목표, ep.카드.제목, ...ep.카드.줄, ep.예고.한줄]) if (t.includes('—')) 문제.push(`줄표 ${t}`);
const ids = RU.dramaReviewRows(ep).map(e => e.row.id);
for (const id of ids) { const n = src.split(`id:'${id}',`).length - 1; if (n !== 1) 문제.push(`id 자리 ${id} ${n}번`); }
for (const m of src.matchAll(/id:'(s1e05-\d+)',/g)) if (!ids.includes(m[1])) 문제.push(`학생 줄 밖의 id 꼴 ${m[1]}`);
console.log('학생 줄', ids.join(' '));
console.log(문제.length ? '문제:\n' + 문제.join('\n') : '문제 없음');
