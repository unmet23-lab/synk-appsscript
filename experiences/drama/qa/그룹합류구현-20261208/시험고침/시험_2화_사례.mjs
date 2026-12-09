import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { run } from './판정시험_2화.mjs';
const root = process.argv[2];
const e = (await import(pathToFileURL(path.join(root, 'experiences/drama/s1/ep02.mjs')).href)).default;
const rows = new Map();
for (const d of e.촬영일) for (const r of d.줄 || []) if (r.id) rows.set(r.id, r);
const S = id => ({ id, line: rows.get(id).말, ...rows.get(id).명세 });
run('s1e02-5 바꿀 사례', S('s1e02-5'), [
  ['게시판 앞에서 뛰어간 분이시죠?', '확실'], ['아, 게시판 앞에서 뛰어간 사람 맞지?', '끝맺음'], ['아, 지하철에서 뛰어간 분 맞죠?', '빠짐'],
  ['아, 게시판 앞에서 넘어진 분 맞죠?', '빠짐'], ['아, 게시판 앞에서 본 분 맞죠?', '빠짐'], ['아, 게시판 앞에서 뛰어가던 분 맞죠?', '확실'],
  ['아, 게시판 앞에서 기다리던 분 맞죠?', ''], ['아, 게시판 앞에서 달리던 분 맞죠?', '확실'], ['아, 공고 앞에서 뛰어간 분 맞죠?', '확실'],
]);
