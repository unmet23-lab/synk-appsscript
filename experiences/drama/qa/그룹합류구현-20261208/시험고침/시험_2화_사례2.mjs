import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { run } from './판정시험_2화.mjs';
const root = process.argv[2];
const e = (await import(pathToFileURL(path.join(root, 'experiences/drama/s1/ep02.mjs')).href)).default;
const rows = new Map();
for (const d of e.촬영일) for (const r of d.줄 || []) if (r.id) rows.set(r.id, r);
const S = id => ({ id, line: rows.get(id).말, ...rows.get(id).명세 });
run('s1e02-5 남은 사례', S('s1e02-5'), [['아, 게시판 앞에서 그 분 맞죠?', '빠짐']]);
run('s1e02-10 넣을 사례', S('s1e02-10'), [
  ['세 번까지래.', '확실'], ['응, 세 번까지래.', '확실'], ['세 번까지래요.', '끝맺음'], ['세 번까지예요.', '끝맺음'],
  ['두 번까지래.', ''], ['세 시까지래.', ''], ['3번까지래.', '확실'],
]);
