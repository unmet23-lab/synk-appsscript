import { pathToFileURL } from 'node:url';
import path from 'node:path';
const [root, n] = process.argv.slice(2);
const ep = (await import(pathToFileURL(path.join(root, `experiences/drama/s1/ep0${n}.mjs`)).href)).default;
console.log('최상위', Object.keys(ep));
const keys = new Map();
const walk = (row, where) => { for (const k of Object.keys(row)) keys.set(k, (keys.get(k) || 0) + 1); };
for (const d of ep.촬영일 || []) {
  console.log('촬영일', d.id, d.이름, Object.keys(d).join(','), '줄', (d.줄 || []).length, d.꿈 ? '꿈판:' + Object.keys(d.꿈.판 || {}).join('/') : '');
  for (const r of d.줄 || []) walk(r);
  if (d.꿈) for (const p of Object.values(d.꿈.판 || {})) for (const r of p.줄 || []) walk(r);
}
console.log('줄 칸', [...keys].map(([k, v]) => k + ':' + v).join(' '));
