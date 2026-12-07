// SYNK 1호 도서 상점 빌드: node experiences/synk-ai-book/build.mjs
//   src/ → dist/ai/book/ (공개 주소 synk.im/ai/book/)
//   1) index.html의 {{COPY.…}} · {{UI.…}} 자리를 src/copy.mjs 문구로 채운다(문구의 정본은 copy.mjs 하나).
//   2) 정본 서체(docs/브랜드_폰트)를 fonts/로 복사하고 OFL 사용권 글도 같이 둔다. 바깥 CDN은 부르지 않는다.
//   3) 모든 자산 주소에 ?v=<내용 지문>을 붙인다(book.mjs가 부르는 copy.mjs까지).
//   4) 지은 뒤 스스로 검사한다: 빈 자리 · 깨진 주소 · 지문 불일치 · 바깥 서체 · 원본 경로가 남으면 실패.
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const SRC = path.join(HERE, 'src');
const DIST = path.join(HERE, 'dist');
const OUT = path.join(DIST, 'ai', 'book');
const FONTS = path.join(REPO, 'docs', '브랜드_폰트');

const { COPY, UI } = await import(pathToFileURL(path.join(SRC, 'copy.mjs')).href);
const { rich, esc, payLabel, MODES } = await import(pathToFileURL(path.join(SRC, 'book.mjs')).href);

const fail = (msg) => { console.error(`[빌드 실패] ${msg}`); process.exit(1); };
const hash = (buf) => createHash('sha256').update(buf).digest('hex').slice(0, 10);
const read = (p) => fs.readFileSync(p, 'utf8');
const write = (rel, data) => { const p = path.join(OUT, rel); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, data); return p; };
const v = (rel) => hash(fs.readFileSync(path.join(OUT, rel)));

// 정본 서체 → fonts/. [원본(브랜드_폰트 기준), 나갈 이름]
const FONT_FILES = [
  ['SUIT/SUIT-Variable.woff2', 'SUIT-Variable.woff2'],
  ['플랫폼_웹/InterTight-Regular.woff2', 'InterTight-Regular.woff2'],
  ['플랫폼_웹/InterTight-SemiBold.woff2', 'InterTight-SemiBold.woff2'],
  ['플랫폼_웹/DMMono-Medium.woff2', 'DMMono-Medium.woff2'],
];
const LICENSES = [
  ['SUIT/LICENSE_OFL.txt', 'SUIT-OFL.txt'],
  ['InterTight/OFL.txt', 'InterTight-OFL.txt'],
  ['DM_Mono/OFL.txt', 'DMMono-OFL.txt'],
];
const ASSETS = ['assets/book_obsidian.webp'];

/* ---------- 0. 비우기 ---------- */
fs.rmSync(DIST, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });

/* ---------- 1. 서체 · 그림 ---------- */
for (const [from, to] of [...FONT_FILES, ...LICENSES]) {
  const src = path.join(FONTS, from);
  if (!fs.existsSync(src)) fail(`정본 서체가 없어요: docs/브랜드_폰트/${from}`);
  write(`fonts/${to}`, fs.readFileSync(src));
}
for (const rel of ASSETS) {
  const src = path.join(SRC, rel);
  if (!fs.existsSync(src)) fail(`그림이 없어요: src/${rel}`);
  write(rel, fs.readFileSync(src));
}

/* ---------- 2. CSS: 정본 상대 경로 → fonts/<이름>?v= ---------- */
let css = read(path.join(SRC, 'book.css')).replace(/\/\*[\s\S]*?\*\/\n?/g, ''); // 원본용 주석은 내보내지 않는다
const fontOut = (url) => {
  const hit = FONT_FILES.find(([from]) => url.endsWith(`docs/브랜드_폰트/${from}`));
  if (!hit) fail(`book.css가 모르는 서체를 불러요: ${url}`);
  return `fonts/${hit[1]}?v=${v(`fonts/${hit[1]}`)}`;
};
css = css.replace(/url\(\s*(['"]?)([^'")]+)\1\s*\)/g, (m, q, url) => (/^data:/.test(url) ? m : `url('${fontOut(url)}')`));
write('book.css', css);

/* ---------- 3. 스크립트: copy.mjs → book.mjs(가 부르는 copy.mjs에 지문) ---------- */
write('copy.mjs', read(path.join(SRC, 'copy.mjs')));
let js = read(path.join(SRC, 'book.mjs'));
if (!js.includes("from './copy.mjs'")) fail("book.mjs가 './copy.mjs'를 부르지 않아요");
js = js.replace("from './copy.mjs'", `from './copy.mjs?v=${v('copy.mjs')}'`);
write('book.mjs', js);

/* ---------- 4. HTML: 문구 채우기 → 주소에 지문 ---------- */
const lookup = (root, dotted) => dotted.split('.').reduce((o, k) => (o == null ? undefined : o[k]), root);
let page = read(path.join(SRC, 'index.html')).replace(/<!--[\s\S]*?-->\n?/g, ''); // 원본용 주석은 내보내지 않는다
page = page.replace(/\{\{(COPY|UI)\.([\w.]+)(?:\|(\w+)(?:=([^}]*))?)?\}\}/g, (m, ns, key, filter, arg) => {
  const val = lookup(ns === 'COPY' ? COPY : UI, key);
  if (typeof val !== 'string') fail(`문구가 없어요: ${m}`);
  let out = rich(val);
  if (filter === 'em') { if (!val.includes(arg)) fail(`${m}: '${arg}'가 문구에 없어요`); out = out.replace(rich(arg), `<em>${rich(arg)}</em>`); }
  else if (filter === 'br') { if (!val.includes(arg)) fail(`${m}: '${arg}'가 문구에 없어요`); out = out.replace(rich(arg), `${rich(arg)}<span class="b-br"></span>`); }
  else if (filter === 'save') { const i = val.indexOf(' ('); if (i > 0) out = `${rich(val.slice(0, i))} <span class="ck-opt-save">${rich(val.slice(i + 1))}</span>`; }
  else if (filter) fail(`모르는 거르개: ${m}`);
  return out;
});
page = page.replace('{{PAYLABEL}}', esc(payLabel(COPY.plans[0].price, MODES.preorder)));
page = page
  .replace('href="../../../docs/브랜드_폰트/SUIT/SUIT-Variable.woff2"', `href="fonts/SUIT-Variable.woff2?v=${v('fonts/SUIT-Variable.woff2')}"`)
  .replace('href="book.css"', `href="book.css?v=${v('book.css')}"`)
  .replace('src="book.mjs"', `src="book.mjs?v=${v('book.mjs')}"`)
  .replaceAll('src="assets/book_obsidian.webp"', `src="assets/book_obsidian.webp?v=${v('assets/book_obsidian.webp')}"`);
write('index.html', page);

/* ---------- 5. 스스로 검사 ---------- */
const built = { html: read(path.join(OUT, 'index.html')), css: read(path.join(OUT, 'book.css')), js: read(path.join(OUT, 'book.mjs')) };
if (/\{\{|\}\}/.test(built.html)) fail('index.html에 채우지 않은 {{자리}}가 남았어요');
if (/\.\.\/|docs\/브랜드_폰트/.test(built.html + built.css)) fail('원본 경로(../ 또는 docs/브랜드_폰트)가 남았어요');
if (/fonts\.googleapis|cdn\.jsdelivr|sun-typeface|fonts\.gstatic/i.test(built.html + built.css)) fail('바깥 서체를 불러요');
const refs = [
  ...[...built.html.matchAll(/\b(?:href|src)="([^"#:]+\?v=[^"]+)"/g)].map((m) => m[1]),
  ...[...built.css.matchAll(/url\('([^']+)'\)/g)].map((m) => m[1]),
  ...[...built.js.matchAll(/from '\.\/([^']+)'/g)].map((m) => m[1]),
];
const local = [...built.html.matchAll(/\b(?:href|src)="(?!https?:|mailto:|data:|#|\/)([^"]+)"/g)].map((m) => m[1]);
for (const r of local) if (!/\?v=[0-9a-f]{10}$/.test(r)) fail(`지문 없는 자산 주소: ${r}`);
for (const r of refs) {
  const [file, query] = r.split('?');
  if (!fs.existsSync(path.join(OUT, file))) fail(`없는 파일을 불러요: ${r}`);
  const want = v(file);
  if (query !== `v=${want}`) fail(`지문이 내용과 달라요: ${r} (내용 ${want})`);
}
for (const [, to] of FONT_FILES) if (!built.css.includes(`fonts/${to}?v=`)) fail(`book.css가 ${to}를 싣지 않아요`);

const files = [];
const walk = (dir) => { for (const n of fs.readdirSync(dir)) { const p = path.join(dir, n); if (fs.statSync(p).isDirectory()) walk(p); else files.push(path.relative(OUT, p).split(path.sep).join('/')); } };
walk(OUT);
const kb = Math.round(files.reduce((s, f) => s + fs.statSync(path.join(OUT, f)).size, 0) / 1024);
console.log(`지음: ${path.relative(REPO, OUT).split(path.sep).join('/')}/ — 파일 ${files.length}개 ${kb}KB, 자산 지문 ${refs.length}곳 확인`);
for (const f of files.sort()) console.log(`  ${f}`);
