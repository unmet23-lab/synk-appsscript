#!/usr/bin/env node
// 단원에서 검수자가 읽을 글을 뽑는다. 화면에 찍거나 --출력 <파일>에 적는다.
//   sheet.mjs u13 문제              답을 뺀 문제지. 단원을 모르는 다른 모델이 풀어 보고, 답이 둘로 갈리는 문항을 찾는다
//   sheet.mjs u13 채점 <답.json>    그 답([{ "id", "a": 번호나 쓴 말, "also": [함께 답이 되는 것] }])을 맞춰 본다
//   sheet.mjs u13 모두              배우는 것, 장면, 글, 물음, 과제를 답과 풀이까지 한국어로
//   sheet.mjs u13 말 [낱말,…]       한국어, 영어, 몽골어를 줄마다 나란히. 낱말을 주면 그 자리로 시작하는 것만
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { accepts } from '../lib/unit.mjs';
import { loadUnit } from './check-unit.mjs';

const seen = (text) => text.replace(/\[\[\s*\]\]/g, '(      )').replace(/\[\[([^\]]+)\]\]/g, '<$1>');
const four = (list) => list.map((o, i) => `${i + 1}) ${o}`).join('  ');
const ASK = { mean: '뜻이 같은 것 고르기', pick: '빈칸에 들어갈 말 고르기', type: '빈칸을 직접 쓰기' };

/** 답이 있는 물음 전부. text는 함께 읽는 글이나 대본 */
export function questionsOf(unit) {
  const out = [];
  for (const q of unit.fill ?? []) out.push({ part: '앞 급에서 배운 말', q });
  for (const q of unit.recall) out.push({ part: '되살리기', q });
  for (const d of unit.days) {
    for (const q of d.drill ?? []) out.push({ part: `${d.day}일 연습`, q });
    for (const q of d.take?.questions ?? []) out.push({ part: `${d.day}일 ${d.take.kind === 'read' ? '읽기' : '듣기'}`, q, take: d.take });
  }
  return out;
}
const textOf = (take) => [`글 제목: ${take.title}${take.shape ? ` (${take.shape})` : ''}`, ...(take.paras ?? take.lines.map((l) => `${l.who}: ${l.ko}`))].join('\n');
const optionsOf = (q) => (Array.isArray(q.options) ? q.options : q.options?.ko);
function questionText({ q }) {
  if (q.ask) return `[${q.id}] ${q.ask}\n${four(q.options)}`;
  return `[${q.id}] ${ASK[q.kind]}: ${seen(q.ko)}\n${q.kind === 'type' ? `힌트: ${q.hint.ko}` : four(optionsOf(q))}`;
}
const answerText = ({ q }) => `답: ${q.kind === 'type' ? q.accept.join(' / ') : `${q.answer + 1}) ${optionsOf(q)[q.answer]}`}\n풀이: ${q.why.ko}${q.same ? ' (큰 화면의 한국어에서는 첫 문장을 뺀다. 왼쪽에 근거 문장이 크게 서 있다)' : ''}${(q.no ?? []).map((x, i) => (x ? `\n${i + 1})이 아닌 까닭: ${x === 'why' ? '풀이의 둘째 문장' : x.ko}` : '')).join('')}`;

function paper(unit, { full = false } = {}) {
  const out = [];
  let part = null;
  for (const x of questionsOf(unit)) {
    if (x.part !== part) { part = x.part; out.push(`\n## ${part}`); if (x.take) out.push(textOf(x.take)); }
    out.push(questionText(x) + (full ? `\n${answerText(x)}` : ''));
  }
  return out.join('\n\n');
}
function makeText(t) {
  const out = [`과제(${t.kind}): ${t.ask.ko}`];
  if (t.scene) out.push(`물음 위의 이름표: ${t.scene.ko}`);
  if (t.text) out.push(t.text);
  if (t.table) out.push(`${t.table.title}${t.table.unit ? ` (${t.table.unit})` : ''}`, [t.table.columns, ...t.table.rows].map((r) => r.join(' | ')).join('\n'));
  if (t.facts) out.push(t.facts.map((f) => `- ${f}`).join('\n'));
  (t.gaps ?? []).forEach((g, i) => out.push(`(${i + 1}) 힌트: ${g.hint.ko} / 꼭 볼 말: ${g.must.map((m) => m.any.join(' 또는 ')).join(', ')} / 모범: ${g.models.join(' | ')}`));
  (t.turns ?? []).forEach((x) => out.push(`${x.who}: ${x.ko}\n  모범: ${x.models.map((m, i) => m.replace(x.keep[i], (k) => `【${k}】`)).join(' | ')}`));
  if (t.must) out.push(`꼭 볼 말: ${t.must.map((m) => `${m.say.ko}(${m.any.join(' 또는 ')})`).join(', ')}`);
  if (t.least) out.push(`글자 수 ${t.least}~${t.most}`);
  (t.models ?? []).forEach((m, i) => out.push(`모범 답 ${i + 1}: ${m}`));
  out.push(`스스로 볼 점: ${t.check.map((c) => c.ko).join(' / ')}`);
  return out.join('\n');
}
function whole(unit) {
  const cast = Object.entries(unit.cast).map(([id, c]) => `${id}: ${c.name.ko}`).join(', ');
  const items = unit.items.map((x) => `[${x.id}] ${x.day}일 ${x.kind === 'word' ? '낱말' : '문형'} ${x.show ?? x.ko}: ${x.mean.ko}${x.how ? `\n쓰는 법: ${x.how.ko}` : ''}\n예문: ${seen(x.line.ko)}`);
  const days = unit.days.flatMap((d) => [`\n## ${d.day}일 장면과 과제`, ...(d.scenes ?? []).map((s) => `[${s.id}] ${s.where.ko}\n${s.lines.map((l) => `${l.who}: ${l.ko}`).join('\n')}`), makeText(d.make)]);
  return [`# ${unit.title.ko}`, `사람: ${cast}, me: 학생 자신`, '\n## 배우는 것', ...items, ...days, paper(unit, { full: true })].join('\n\n');
}
/** 세 말이 나란히 있는 자리마다 { at, ko, en, mn } */
export function linesOf(unit) {
  const out = [], put = (at, v) => out.push({ at, ko: v.ko ?? null, en: v.en, mn: v.mn });
  const walk = (v, at) => {
    if (!v || typeof v !== 'object') return;
    if (typeof v.en === 'string' && typeof v.mn === 'string') put(at, v);
    else if (Array.isArray(v.en) && Array.isArray(v.mn)) v.en.forEach((en, i) => put(`${at}.${i + 1}`, { ko: v.ko[i], en, mn: v.mn[i] }));
    for (const [k, x] of Object.entries(v)) if (x && typeof x === 'object' && !['en', 'mn'].includes(k)) walk(x, `${at}.${Array.isArray(v) ? (x.id ?? (x.ko && at.endsWith('words') ? x.ko : Number(k) + 1)) : k}`);
  };
  for (const [k, v] of Object.entries(unit)) if (k !== 'days') walk(v, k);
  unit.days.forEach((d) => walk(d, `${d.day}일`));
  return out;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2), to = args.indexOf('--출력'), file = to < 0 ? null : args.splice(to, 2)[1];
  const [name, kind, more] = args, unit = loadUnit(name);
  let text = '';
  if (kind === '문제') text = paper(unit);
  else if (kind === '모두') text = whole(unit);
  else if (kind === '말') text = linesOf(unit).filter((x) => !more || more.split(',').some((m) => x.at.startsWith(m))).map((x) => `[${x.at}]\n${x.ko ? `ko: ${x.ko}\n` : ''}en: ${x.en}\nmn: ${x.mn}`).join('\n\n');
  else if (kind === '채점') {
    const got = new Map(JSON.parse(fs.readFileSync(more, 'utf8')).map((x) => [x.id, x])), odd = [];
    const all = questionsOf(unit);
    for (const { q, part } of all) {
      const g = got.get(q.id), also = [g?.also ?? []].flat().filter((x) => x !== null && x !== '');
      const right = (v) => (q.kind === 'type' ? accepts(q, String(v ?? '')) : Number(v) === q.answer + 1);
      if (!g) odd.push(`${q.id} (${part}): 답이 없다`);
      else if (!right(g.a) || also.some((v) => !right(v))) odd.push(`${q.id} (${part}): ${right(g.a) ? '맞음' : `다르게 풀었다 ${g.a}`}${also.length ? `, 함께 된다고 한 것 ${also.join(', ')}` : ''}${g.note ? `, ${g.note}` : ''}\n  ${seen(q.ko ?? q.ask)}\n  ${q.kind === 'type' ? `받는 답 ${q.accept.join(' / ')}` : four(optionsOf(q))} ${q.kind === 'type' ? '' : `답 ${q.answer + 1}`}`);
    }
    text = `${name}: 물음 ${all.length}개, 볼 것 ${odd.length}개\n${odd.join('\n')}`;
  } else { console.error('쓰는 법: sheet.mjs <단원> 문제 | 모두 | 말 [자리] | 채점 <답.json> [--출력 <파일>]'); process.exit(2); }
  if (file) { fs.mkdirSync(path.dirname(path.resolve(file)), { recursive: true }); fs.writeFileSync(file, `${text.trim()}\n`); console.log(`${file} ${Buffer.byteLength(text)}바이트`); } else console.log(text.trim());
}
