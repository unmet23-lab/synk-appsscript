// 맹검 답 모으기: node 모음.mjs <밖>
import fs from 'node:fs';
import path from 'node:path';

const outDir = process.argv[2];
const 맵 = JSON.parse(fs.readFileSync(path.join(outDir, '맵.json'), 'utf8'));
const read = (n) => {
  for (const f of [`답_${n}.txt`, `답_${n}.json`]) {
    const p = path.join(outDir, f);
    if (!fs.existsSync(p)) continue;
    let t = fs.readFileSync(p, 'utf8');
    try { const j = JSON.parse(t); if (typeof j.text === 'string') t = j.text; } catch {}
    const a = t.indexOf('{'), b = t.lastIndexOf('}');
    try { return JSON.parse(t.slice(a, b + 1)); } catch (e) { return { 오류: e.message, 원문: t.slice(0, 200) }; }
  }
  return null;
};
const 점수 = ['6화를 열까', '그 방에 들어가는 순간이 와닿나', '방의 네 사람과 한 팀이라고 느끼나', '5화의 국제처 장면이 자연스럽나', '한국어 공부를 더 하고 싶어지나'];
const 합 = { idol: {}, actor: {} };
const 글 = [];
for (const m of 맵) {
  const r = read(m.번호);
  if (!r || r.오류) { 글.push(`## ${m.번호} ${m.모델} ${m.문} — 답 없음 ${r?.오류 || ''}`); continue; }
  for (const k of 점수) { const v = Number(r[k]); if (!Number.isNaN(v)) (합[m.문][k] ||= []).push(v); }
  글.push(`## ${m.번호} ${m.모델} · ${m.문} · ${m.팀} · ${m.부름}\n` + 점수.map((k) => `${k} ${r[k]}`).join(' · ') + '\n'
    + ['그만둘 화', '이 이야기에서 나는 무엇이 되었나', '5화 끝의 단톡방 장면에서 일어난 일', '그 순간에 든 마음', '따로 노는 사람이나 손님 같다고 느낀 순간',
      '국제처 장면에서 어색하거나 이상한 줄', '이해 못 했거나 헷갈린 줄', '웃은 장면', '가장 좋은 순간', '가장 별로인 순간', '다시 보고 싶은 인물 둘',
      '불편하거나 내 나라 사람에게 이상한 것', '만든 사람에게 한마디'].map((k) => `- ${k}: ${JSON.stringify(r[k])}`).join('\n'));
}
const avg = (a) => (a && a.length ? (a.reduce((x, y) => x + y, 0) / a.length).toFixed(1) + `(${a.join(',')})` : '-');
console.log('| 문 | ' + 점수.join(' | ') + ' |');
for (const d of ['idol', 'actor']) console.log(`| ${d} | ` + 점수.map((k) => avg(합[d][k])).join(' | ') + ' |');
console.log('\n' + 글.join('\n\n'));
