// 얼굴 두 파일(renderer/orb-face.mjs, renderer/orb-face-view.mjs)의 글을 읽는 정적 시험용 fs.
// 두 파일은 조립 파일이고 본문은 renderer/orb-face/ 조각에 있다. 그 둘을 읽으면 조립 파일이 import하는 조각을 차례대로 이어 준다.
// 한 파일이던 때와 같은 글로 맞춘다: 조각끼리 나눠 쓰는 이름 앞의 「core.」를 걷고, 한 칸 깊어진 import 길(../)을 renderer 기준(./)으로 읽는다.
// 다른 파일은 node:fs 그대로다.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const RENDERER = fileURLToPath(new URL('../../renderer/', import.meta.url));
const FACES = new Set(['orb-face.mjs', 'orb-face-view.mjs'].map(name => path.join(RENDERER, name)));

export function readFileSync(file, ...rest) {
  const at = file instanceof URL ? fileURLToPath(file) : typeof file === 'string' ? path.resolve(file) : '';
  const text = fs.readFileSync(file, ...rest);
  if (!FACES.has(at) || typeof text !== 'string') return text;
  const parts = [...new Set([...text.matchAll(/from '\.\/(orb-face\/[^']+)'/g)].map(m => m[1]))];
  if (!parts.length) throw new Error('얼굴 조각을 찾지 못했다: ' + at);
  return [...parts.map(name => fs.readFileSync(path.join(RENDERER, name), ...rest).replace(/ from '\.\.\//g, " from './")), text].join('\n')
    .replace(/\b(\w+): core\.\1\b/g, '$1').replace(/\bcore\./g, '');
}
export default { ...fs, readFileSync };
