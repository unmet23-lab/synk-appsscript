// 포스터로 세울 수 있는 문장을 모두 늘어놓는다: node press/qa/lines.mjs
import fs from 'node:fs'; import { actOf } from '../moves.mjs';
const at = (name) => new URL(name, import.meta.url), WORDS = JSON.parse(fs.readFileSync(at('../acts.json'), 'utf8')), seen = new Set(), CUT = /[“”‘’"'「」『』(),:;·~]/;
const walk = (x, out = []) => { if (Array.isArray(x)) x.forEach((y) => walk(y, out)); else if (x && typeof x === 'object') { if (typeof x.id === 'string' && typeof x.ko === 'string' && x.ko.includes('[[') && (x.options || x.accept)) out.push(x); Object.values(x).forEach((y) => walk(y, out)); } return out; };
for (const unit of ['u13', 'u14']) for (const q of walk(JSON.parse(fs.readFileSync(at(`../../dist/units/${unit}.json`), 'utf8')))) {
  const word = Array.isArray(q.options) ? q.options[q.answer] : q.accept?.[0] ?? '', ko = q.ko.replace(/\[\[\s*(.*?)\s*\]\]/, (_, x) => `[[${x || word}]]`), text = ko.replace(/\[\[|\]\]/g, ''), n = [...text.replace(/\s/g, '')].length;
  if (seen.has(text) || n < 7 || n > 24 || CUT.test(text) || (text.match(/[.?!](?=\s|$)/g) ?? []).length > 1) continue; seen.add(text); console.log(`${q.id} ${actOf({ id: q.id, ko }, WORDS)[0][0]} ${ko}`);
}
console.log(seen.size);
