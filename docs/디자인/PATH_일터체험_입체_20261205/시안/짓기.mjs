// 입체 시안 한 장을 짓는다: 원고(index.html)에 SUIT를 심고, 보관함의 구운 결과(manifest가 가리키는 파일만)를 옆에 옮긴다.
//   node docs/디자인/PATH_일터체험_입체_20261205/시안/짓기.mjs <나갈 폴더>
// 나갈 폴더에는 index.html(아티팩트용, 문서 뼈대 없음)과 local.html(이 PC에서 여는 판, 뼈대 있음), da 폴더가 생긴다.
// 12-05 「이게 최선이야?」 뒤로 방향은 다(일터 미니어처) 하나만 묶는다. 가와 나의 구운 결과는 보관함에 그대로 있다.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../../../..');
const OUT = path.resolve(process.argv[2] || path.join(HERE, '.판'));
const BAKED = 'C:/Users/q1212/Documents/SYNK-보관함/조사/디자인참고_20261106/PATH일터체험_입체_20261205/시안';
const DIRS = { da: '다' };

fs.mkdirSync(OUT, { recursive: true });
const page = path.join(OUT, 'index.html');
fs.copyFileSync(path.join(HERE, 'index.html'), page);
execFileSync(process.execPath, [path.join(ROOT, 'tools/lib/브랜드폰트.js'), '--심기', page], { stdio: 'inherit' });

// 브랜드 줄의 로고는 일터 체험 화면이 쓰는 것과 같은 파일이다.
fs.copyFileSync(path.join(ROOT, 'experiences/path-vr/assets/logo-path-320.webp'), path.join(OUT, 'logo-path-320.webp'));

// 「참고」 칸의 띠: 남의 화면이라 저장소에 두지 않고 보관함에서 판에만 옮긴다. 원고의 REFS가 쓰는 이름을 그대로 찾는다.
const STRIP = path.join(BAKED, '..', 'strip');
const refs = [...new Set([...fs.readFileSync(path.join(HERE, 'index.html'), 'utf8').matchAll(/\['([a-z0-9-]+)', '[^']+', '[^']+', '[^']+'\]/g)].map((x) => x[1]))];
fs.mkdirSync(path.join(OUT, 'ref'), { recursive: true });
for (const r of refs) fs.copyFileSync(path.join(STRIP, r + '.jpg'), path.join(OUT, 'ref', r + '.jpg'));
console.log(`참고 띠 ${refs.length}장`);

let total = 0;
for (const [key, name] of Object.entries(DIRS)) {
  const from = path.join(BAKED, name), manifest = path.join(from, 'manifest.json');
  if (!fs.existsSync(manifest)) { console.log(`${name}: 아직 manifest가 없다`); continue; }
  const m = JSON.parse(fs.readFileSync(manifest, 'utf8')), files = new Set();
  const walk = (v) => { if (typeof v === 'string' && /\.(jpg|jpeg|png|webp|mp4)$/i.test(v)) files.add(v); else if (v && typeof v === 'object') Object.values(v).forEach(walk); };
  // 고르는 칸은 일터마다 따로 구운 물건(s1.picks, 12-06 일곱째 회차)을 쓰고, 작은 방 그림(s1.roster)은 옮기지 않는다
  const used = JSON.parse(JSON.stringify(m)); if (used.s1) delete used.s1.roster;
  walk(used);
  const to = path.join(OUT, key); fs.mkdirSync(to, { recursive: true });
  fs.copyFileSync(manifest, path.join(to, 'manifest.json'));
  let size = 0, missing = [];
  for (const f of files) {
    const src = path.join(from, f);
    if (!fs.existsSync(src)) { missing.push(f); continue; }
    fs.mkdirSync(path.dirname(path.join(to, f)), { recursive: true });
    fs.copyFileSync(src, path.join(to, f)); size += fs.statSync(src).size;
  }
  total += size;
  console.log(`${name}(${key}): 파일 ${files.size - missing.length}개 · ${(size / 1048576).toFixed(1)}MB${missing.length ? ' · 없음 ' + missing.join(', ') : ''}`);
}

// 이 PC에서 열어 볼 판: 아티팩트가 씌우는 뼈대와 같은 모양으로 싼다.
const body = fs.readFileSync(page, 'utf8');
fs.writeFileSync(path.join(OUT, 'local.html'), `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="color-scheme" content="light"><style>body{margin:0}[hidden]{display:none!important}img{max-width:100%}</style></head><body>\n${body}\n</body></html>\n`);
console.log(`모두 ${(total / 1048576).toFixed(1)}MB → ${OUT}`);
