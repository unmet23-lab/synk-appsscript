// 화면에 뜰 수 있는 글자를 모은다: 앱의 글과 첫 화면, 그리고 걸린 낱자로 만들어지는 모든 글자. 코드의 설명 줄은 뺀다.
// 글꼴은 이 글자만 남겨 줄인다(make.py). 앱의 글을 바꿔 새 글자가 생기면 tests/글꼴.test.mjs가 먼저 알려 준다.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { join, isVowel } from '../app/hangul.mjs';
import { JAMO } from '../app/words.mjs';

const APP = path.join(import.meta.dirname, '../app'), bare = (t) => t.replace(/^\s*(?:\/\/|\/\*|\*).*$/gm, '').replace(/\s{2,}\/\/ .*$/gm, '');
export function chars() {
  const text = [path.join(APP, '../index.html'), ...fs.readdirSync(APP).filter((f) => f.endsWith('.mjs')).map((f) => path.join(APP, f))].map((f) => bare(fs.readFileSync(f, 'utf8'))).join(''), V = JAMO.filter(isVowel), C = JAMO.filter((ch) => !isVowel(ch));
  const all = new Set([...text, ...C.flatMap((a) => V.flatMap((v) => [null, ...C].map((b) => join(a, v, b))))]); return [...all].filter((ch) => ch >= ' ').sort().join('');
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) process.stdout.write(chars());
