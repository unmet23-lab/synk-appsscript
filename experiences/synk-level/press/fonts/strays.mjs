// 작은 글꼴 둘(inter-level, suit-level)에 없는 글자를 찾는다. 있어도 온전한 글꼴이나 기기의 글꼴이 맡지만 그만큼 늦게, 다른 모양으로 보인다.
import fs from 'node:fs';
import path from 'node:path';

/** 답: 빠진 글자들. 비지 않았으면 fonts/make.py로 다시 추린다. 풀어 쓴 자모(U+1100대)는 셈에만 쓰니 뺀다 */
export function strays(text) {
  const own = [...fs.readFileSync(path.join(import.meta.dirname, 'face.css'), 'utf8').matchAll(/-level\.woff2[^}]*unicode-range: ([^}]+) \}/g)].flatMap((m) => m[1].split(',')).map((r) => r.slice(2).split('-').map((x) => parseInt(x, 16)));
  return [...new Set(text)].filter((c) => /[\p{L}\p{N}\p{P}\p{S}]/u.test(c) && !/[\u1100-\u11ff]/.test(c) && !own.some(([a, b = a]) => c.codePointAt(0) >= a && c.codePointAt(0) <= b));
}
