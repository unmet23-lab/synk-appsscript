// AI 매뉴얼 라이브 웹북 빌드 → dist/ai/manual/   (설계: 설계.md)
//   node experiences/synk-ai-manual/build.mjs              실제 자료(src/data/*.json · src/kit/*.zip)로 짓는다. 없거나 꼴이 틀리면 멈춘다.
//   node experiences/synk-ai-manual/build.mjs --시험자료   test-fixtures/의 시험 자료로 qa/build/ai/manual/에 짓는다(공개하지 않는다).
// 사전예약 판(copy.js PREORDER.on, 12-01): 시험 자료가 아닌 빌드는 index.html의 PRE 표식만 남긴 정적 쪽을 짓는다 — 자료 · 킷 · copy.js · manual.js를
//   싣지 않고, 강의장 화면에 흐린 책(assets/book-blur.webp)과 「2027.2 출시 · 현재 사전예약 중」, 아래에 흐린 예시 화면(assets/peek-*.webp)을 둔다.
//   그림은 art.py와 qa/엿보기.mjs로 만든다(README 「사전예약 판」). 시험 자료 빌드는 늘 책이 나온 뒤의 판(FULL)이다.
//   --책판: PREORDER가 켜져 있어도 책 판(FULL)을 실제 자료로 짓는다. SYNK_MANUAL_OUT=<폴더>: dist 대신 그 폴더에 짓는다(시험용).
// 하는 일: 패치노트 · 책 본문 꼴 검사 → 킷 ZIP을 Python으로 풀어 data/kit.json → 맨 앞 한 주를 HTML 폴백으로 넣기(< 바꿔 넣기)
//   → 쓰인 글자로 SUIT를 줄인 SYNK Manual Sans와 DM Mono 줄인 판 → 강의장 그림 → ?v= 토큰(파일 sha256 앞 12자).
// 공개: node tools/공개.js 올리기 --원본 <공용 작업본 절대경로>/experiences/synk-ai-manual/dist ai/manual --전부 --후보폴더 <후보>
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const SRC = path.join(HERE, 'src');
const TEST = process.argv.includes('--시험자료');
const ROOT = process.env.SYNK_MANUAL_OUT ? path.resolve(process.env.SYNK_MANUAL_OUT) : TEST ? path.join(HERE, 'qa', 'build') : path.join(HERE, 'dist');
const OUT = path.join(ROOT, 'ai', 'manual');
const DATA = TEST ? path.join(HERE, 'test-fixtures') : path.join(SRC, 'data');
const FONTS = path.join(REPO, 'docs/브랜드_폰트');

const api = (await import(pathToFileURL(path.join(SRC, 'manual.js')).href)).default;
const C = (await import(pathToFileURL(path.join(SRC, 'copy.js')).href)).default;
const PRE = !TEST && !process.argv.includes('--책판') && !!(C.PREORDER && C.PREORDER.on);
// index.html의 두 판: <!--FULL-->…<!--/FULL-->(책이 나온 뒤) · <!--PRE-->…<!--/PRE-->(사전예약). 고른 판의 표식만 지우고 다른 판은 통째로 뺀다.
const pick = (src, keep) => {
  const drop = keep === 'PRE' ? 'FULL' : 'PRE';
  const out = src.replace(new RegExp(`<!--${drop}-->[\\s\\S]*?<!--/${drop}-->\\n?`, 'g'), '').replace(new RegExp(`<!--/?${keep}-->`, 'g'), '');
  if (/<!--\/?(FULL|PRE)-->/.test(out)) fail('index.html의 판 표식 짝이 맞지 않아요');
  return out;
};

const sha = buf => createHash('sha256').update(buf).digest('hex').slice(0, 12);
const lf = s => s.replace(/\r\n/g, '\n');
const fail = msg => { console.error(`[멈춤] ${msg}`); process.exit(1); };
const run = (cmd, args) => {
  const r = spawnSync(cmd, args, { encoding: 'utf8', maxBuffer: 1 << 26, env: { ...process.env, PYTHONIOENCODING: 'utf-8' } });
  if (r.status !== 0) fail(`${path.basename(args[0] || cmd)} 실패(${r.status}): ${(r.stderr || r.stdout || '').slice(0, 800)}`);
  return r.stdout;
};
const readJSON = (file, what) => {
  if (!fs.existsSync(file)) fail(`${what} 파일이 없어요: ${path.relative(HERE, file)} — 프로토타입의 글을 옮긴 뒤 짓는다(설계 「받지 못한 것」)`);
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { fail(`${what} JSON이 깨졌어요: ${e.message}`); }
};

// 1) 자료 꼴 검사 — 사전예약 판은 책 자료를 싣지 않는다
let patch = null, book = null, kit = null, zipFile = null;
if (!PRE) {
  patch = readJSON(path.join(DATA, 'patchnotes.json'), '패치노트');
  const pErr = api.validatePatchnotes(patch);
  if (pErr.length) fail('패치노트 꼴:\n  ' + pErr.join('\n  '));
  book = readJSON(path.join(DATA, 'book.json'), '책 본문(스위치 · 점검표 · 킷 안내)');
  const bErr = api.validateBook(book);
  if (bErr.length) fail('책 본문 꼴:\n  ' + bErr.join('\n  '));
}

// 2) 킷 ZIP. 실제 빌드는 받은 원본 그대로, 시험 자료는 test-fixtures/kit/의 글로 그때그때 짓는다(zip은 .gitignore에 걸린다).
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-manual-'));
if (!PRE) {
  zipFile = path.join(SRC, 'kit', 'harness-starter-kit-v1.2.zip');
  if (TEST) { zipFile = path.join(tmp, 'kit.zip'); run('python', [path.join(HERE, 'kit.py'), 'make', path.join(DATA, 'kit'), zipFile]); }
  if (!fs.existsSync(zipFile)) fail(`스타터 킷 ZIP이 없어요: ${path.relative(HERE, zipFile)}`);
  kit = JSON.parse(run('python', [path.join(HERE, 'kit.py'), 'read', zipFile]));
  if (kit.files.length !== 6) fail(`스타터 킷은 여섯 파일이어야 해요. 지금 ${kit.files.length}개: ${kit.files.map(f => f.path).join(', ')}`);
}

// 3) 쓰기
fs.rmSync(ROOT, { recursive: true, force: true });
for (const d of PRE ? ['assets'] : ['data', 'assets']) fs.mkdirSync(path.join(OUT, d), { recursive: true });
const write = (rel, data) => { const f = path.join(OUT, rel); fs.writeFileSync(f, data); return f; };
// 원천 주석(결정 경과 · 시안 경로 같은 내부 메모)은 공개 산출물에 싣지 않는다(검수 ai-manual-pre-1201 Fable F3)
const css = lf(fs.readFileSync(path.join(SRC, 'manual.css'), 'utf8')).replace(/\/\*[\s\S]*?\*\/\n?/g, '');
write('manual.css', css);
// 강의장 그림: 홈 v12 「AI 활용 강의」 칸과 같은 파일(공개본 assets/v12/home/hall.webp)을 이 쪽 원천에 두고 옮긴다. 홈 판이 바뀌어도 이 쪽은 깨지지 않는다.
write('assets/hall.webp', fs.readFileSync(path.join(SRC, 'assets/hall.webp')));
let patchText = '', kitText = '', zipBytes = null, copy = '';
if (PRE) {
  // 흐린 책(강의장 화면)과 흐린 예시 화면(아래 칸). 예시 글 자체는 싣지 않고 흐리게 구운 그림만 싣는다.
  for (const f of ['book-blur.webp', 'peek-wide.webp', 'peek-tall.webp']) {
    if (!fs.existsSync(path.join(SRC, 'assets', f))) fail(`사전예약 판 그림이 없어요: src/assets/${f} — art.py · qa/엿보기.mjs로 만든다`);
    write(`assets/${f}`, fs.readFileSync(path.join(SRC, 'assets', f)));
  }
} else {
  patchText = JSON.stringify(patch, null, 1) + '\n';
  write('data/patchnotes.json', patchText);
  kitText = JSON.stringify({ files: kit.files.map(({ name, path: p, text }) => ({ name, path: p, text })) }) + '\n';
  write('data/kit.json', kitText);
  zipBytes = fs.readFileSync(zipFile);
  write(C.KIT.file, zipBytes);
  const js = lf(fs.readFileSync(path.join(SRC, 'manual.js'), 'utf8'));
  copy = lf(fs.readFileSync(path.join(SRC, 'copy.js'), 'utf8'));
  write('manual.js', js); write('copy.js', copy);
}

// 4) 글꼴: 이 쪽에 쓰인 모든 글(뼈대 · 글 · 책 본문 · 패치노트 · 킷)
let html = pick(lf(fs.readFileSync(path.join(SRC, 'index.html'), 'utf8')), PRE ? 'PRE' : 'FULL');
const chars = path.join(tmp, 'chars.txt');
fs.writeFileSync(chars, [html, copy, book ? JSON.stringify(book) : '', patchText, kitText].join('\n'), 'utf8');
const sans = JSON.parse(run('python', [path.join(HERE, 'font.py'), 'sans', path.join(FONTS, 'SUIT/SUIT-Variable.woff2'), chars, path.join(OUT, 'assets/manual-sans.woff2')]).trim().split('\n').at(-1));
if (sans.missing.length) fail(`줄인 글꼴에서 빠진 글자: ${sans.missing.join('')}`);
if (sans.leftNames.length) fail(`이름 표에 SUIT가 남았어요: ${sans.leftNames.join(' | ')}`);
if (JSON.stringify(sans.wght) !== '[[100,900]]') fail(`굵기 축이 바뀌었어요: ${JSON.stringify(sans.wght)}`);
run('python', [path.join(HERE, 'font.py'), 'mono', path.join(FONTS, 'DM_Mono/DMMono-Medium.ttf'), path.join(OUT, 'assets/manual-mono.woff2')]);
const ofl = lf(fs.readFileSync(path.join(FONTS, 'SUIT/LICENSE_OFL.txt'), 'utf8'));
write('assets/manual-sans-OFL.txt', ofl.replace(/^(Copyright \(c\) 2022, SUNN \(http:\/\/sun\.fo\/suit\),\nwith Reserved Font Name SUIT\.)/m, '$1\n\nmanual-sans.woff2 is a modified version of SUIT Variable (subset to the characters used on this page) and is renamed SYNK Manual Sans.'));
write('assets/manual-mono-OFL.txt', lf(fs.readFileSync(path.join(FONTS, 'DM_Mono/OFL.txt'), 'utf8')));

// 5) HTML: ?v= 토큰과 자료 넣기. 폴백 · 책 본문은 <를 바꿔 넣어 </script>로 끊기지 않게 한다(설계 D7).
const v = rel => sha(fs.readFileSync(path.join(OUT, rel)));
html = html
  .replace('href="assets/manual-sans.woff2"', `href="assets/manual-sans.woff2?v=${v('assets/manual-sans.woff2')}"`)
  .replace('url(assets/manual-sans.woff2)', `url(assets/manual-sans.woff2?v=${v('assets/manual-sans.woff2')})`)
  .replace('url(assets/manual-mono.woff2)', `url(assets/manual-mono.woff2?v=${v('assets/manual-mono.woff2')})`)
  .replace('href="manual.css"', `href="manual.css?v=${v('manual.css')}"`)
  .replace('src="assets/hall.webp"', `src="assets/hall.webp?v=${v('assets/hall.webp')}"`);
let refs = ['manual.css?v=', 'manual-sans.woff2?v=', 'manual-mono.woff2?v=', 'hall.webp?v='];
if (PRE) {
  for (const f of ['book-blur.webp', 'peek-wide.webp', 'peek-tall.webp']) html = html.replace(new RegExp(`(src|srcset)="assets/${f.replace('.', '\\.')}"`, 'g'), (m, a) => `${a}="assets/${f}?v=${v(`assets/${f}`)}"`);
  refs = refs.concat(['book-blur.webp?v=', 'peek-wide.webp?v=', 'peek-tall.webp?v=']);
  if (/src="(copy|manual)\.js|<!--BUILD:DATA-->|id="gate"/.test(html)) fail('사전예약 판에 책 판(FULL)의 자리가 남았어요');
} else {
  html = html
    .replace('src="copy.js"', `src="copy.js?v=${v('copy.js')}"`)
    .replace('src="manual.js"', `src="manual.js?v=${v('manual.js')}"`);
  const info = { patch: `data/patchnotes.json?v=${v('data/patchnotes.json')}`, kit: `data/kit.json?v=${v('data/kit.json')}`, zip: `${C.KIT.file}?v=${v(C.KIT.file)}`, zipBytes: zipBytes.length };
  const blocks = [
    `<script type="application/json" id="pn-fallback">${api.jsonForScript(patch.weeks[0])}</script>`,
    `<script type="application/json" id="book-data">${api.jsonForScript(book)}</script>`,
    `<script type="application/json" id="asset-info">${api.jsonForScript(info)}</script>`,
  ].join('\n');
  if (!html.includes('<!--BUILD:DATA-->')) fail('index.html에 <!--BUILD:DATA--> 자리가 없어요');
  html = html.replace('<!--BUILD:DATA-->', () => blocks);
  refs = refs.concat(['copy.js?v=', 'manual.js?v=']);
}
for (const ref of refs) if (!html.includes(ref)) fail(`토큰을 못 붙였어요: ${ref}`);
html = html.replace(/[ \t]*<!--[\s\S]*?-->\n?/g, '');   // 원천 주석은 싣지 않는다(위 CSS와 같다). 자료 블록은 <를 바꿔 넣어 주석 꼴이 없다
write('index.html', html);
fs.rmSync(tmp, { recursive: true, force: true });

const files = [];
(function walk(d) { for (const n of fs.readdirSync(d)) { const f = path.join(d, n); if (fs.statSync(f).isDirectory()) walk(f); else files.push(path.relative(ROOT, f).replace(/\\/g, '/')); } })(ROOT);
console.log(PRE
  ? `지음: ${path.relative(REPO, OUT)} — 사전예약 판, 파일 ${files.length}개, 글꼴 ${sans.glyphs}자 ${Math.round(sans.bytes / 1024)}KB`
  : `지음: ${path.relative(REPO, OUT)} — 파일 ${files.length}개, 주 ${patch.weeks.length}개, 킷 ${kit.files.length}개, 글꼴 ${sans.glyphs}자 ${Math.round(sans.bytes / 1024)}KB${TEST ? ' (시험 자료)' : ''}`);
