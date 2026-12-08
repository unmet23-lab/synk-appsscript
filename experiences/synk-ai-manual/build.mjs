// AI 매뉴얼 라이브 웹북 빌드 → dist/ai/manual/   (설계: 설계.md)
//   node experiences/synk-ai-manual/build.mjs              실제 자료(src/data/*.json · src/kit/하네스_스타터킷/)로 짓는다. 없거나 꼴이 틀리면 멈춘다.
//   node experiences/synk-ai-manual/build.mjs --시험자료   test-fixtures/의 시험 자료로 qa/build/ai/manual/에 짓는다(공개하지 않는다).
// 사전예약 판(copy.js PREORDER.on, 12-01): 시험 자료가 아닌 빌드는 index.html의 PRE 표식만 남긴 정적 쪽을 짓는다 — 자료 · 킷 · copy.js · manual.js를
//   싣지 않고, 강의장 화면에 흐린 책(assets/book-blur.webp)과 「2027.2 출시 · 현재 사전예약 중」, 아래에 흐린 예시 화면(assets/peek-*.webp)을 둔다.
//   12-07: 사전예약 판에도 이메일 접수(preorder.js, 폼 값은 copy.js FORM · PRE_FORM에서 골라 #pre-config로 넣는다)와 패치노트 맨 앞 주의
//   「이번 주 실측 판결 샘플」 카드(정적 HTML)를 싣는다. copy.js(열람 코드 해시)와 책 본문 · 패치노트 파일은 여전히 싣지 않는다.
//   그림은 art.py와 qa/엿보기.mjs로 만든다(README 「사전예약 판」). 시험 자료 빌드는 늘 책이 나온 뒤의 판(FULL)이다.
//   --책판: PREORDER가 켜져 있어도 책 판(FULL)을 실제 자료로 qa/build-book/ai/manual/에 짓는다(12-04). dist/에는 짓지 않아 공개 도구가 올리는
//   사전예약 판을 덮지 않고, --시험자료의 qa/build/와도 나눈다(설계 E4). SYNK_MANUAL_OUT=<폴더>: 그 폴더에 짓는다(시험용).
// 하는 일: 패치노트 · 책 본문 꼴 검사 → 킷 원본 폴더로 ZIP을 짓고(kit.py make) 다시 풀어 원본과 대조 · 킷 대조(validateKit) → data/kit.json
//   → 맨 앞 한 주를 HTML 폴백으로 넣기(< 바꿔 넣기) → 쓰인 글자로 SUIT를 줄인 SYNK Manual Sans, 책판은 상용 한글 보충 글꼴(unicode-range)
//   과 DM Mono 줄인 판 → 강의장 그림 → ?v= 토큰(파일 sha256 앞 12자).
// manual.css 끝의 /*FULL*/ … /*/FULL*/ 묶음은 책판에만 싣는다. 사전예약 판의 manual.css는 이 묶음이 생기기 전과 바이트까지 같다(설계 E5).
// 공개: node tools/공개.js 올리기 --원본 <공용 작업본 절대경로>/experiences/synk-ai-manual/dist ai/manual --전부 --후보폴더 <후보>
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const SRC = path.join(HERE, 'src');
const TEST = process.argv.includes('--시험자료');
const BOOK = process.argv.includes('--책판');
const ROOT = process.env.SYNK_MANUAL_OUT ? path.resolve(process.env.SYNK_MANUAL_OUT) : TEST ? path.join(HERE, 'qa', 'build') : BOOK ? path.join(HERE, 'qa', 'build-book') : path.join(HERE, 'dist');
const OUT = path.join(ROOT, 'ai', 'manual');
const DATA = TEST ? path.join(HERE, 'test-fixtures') : path.join(SRC, 'data');
const FONTS = path.join(REPO, 'docs/브랜드_폰트');

const api = (await import(pathToFileURL(path.join(SRC, 'manual.js')).href)).default;
const C = (await import(pathToFileURL(path.join(SRC, 'copy.js')).href)).default;
const PRE = !TEST && !BOOK && !!(C.PREORDER && C.PREORDER.on);
// index.html의 두 판: <!--FULL-->…<!--/FULL-->(책이 나온 뒤) · <!--PRE-->…<!--/PRE-->(사전예약). 고른 판의 표식만 지우고 다른 판은 통째로 뺀다.
const pick = (src, keep) => {
  const drop = keep === 'PRE' ? 'FULL' : 'PRE';
  const out = src.replace(new RegExp(`<!--${drop}-->[\\s\\S]*?<!--/${drop}-->\\n?`, 'g'), '').replace(new RegExp(`<!--/?${keep}-->`, 'g'), '');
  if (/<!--\/?(FULL|PRE)-->/.test(out)) fail('index.html의 판 표식 짝이 맞지 않아요');
  return out;
};

const sha = buf => createHash('sha256').update(buf).digest('hex').slice(0, 12);
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
/** 사전예약 판의 「이번 주 실측 판결 샘플 미리보기」 카드 한 장(정적 HTML). */
function sampleCard(w) {
  const light = w.verdict.light;
  return [
    '      <section class="mn-sample" aria-labelledby="sample-title">',
    '        <p class="mn-lbl">이번 주 실측 판결 샘플 미리보기</p>',
    '        <div class="mn-sample-card">',
    `          <p class="mn-sample-meta"><span class="mn-signal is-${esc(light)}">${esc(C.LIGHTS[light].label)}</span><span class="num">${esc(api.weekTitle(w.week, C.T))}</span><span class="num">${esc(api.fmtDate(w.published))} 발행</span></p>`,
    `          <h3 id="sample-title" class="mn-sample-h">${esc(w.verdict.headline)}</h3>`,
    `          <p class="mn-sample-b">${esc(w.verdict.body)}</p>`,
    '          <dl class="mn-sample-dl">',
    // 헛돈 경보는 이유(why)를 싣는다. 대신할 일(instead)은 「아래 레시피로…」처럼 웹북의 다음 칸을 가리켜 샘플 카드에서는 말이 끊긴다
    `            <div><dt>결제 주의</dt><dd><b>${esc(w.waste.name)}</b><span>${esc(w.waste.why)}</span></dd></div>`,
    // 레시피는 제목과 쓰는 때만. 프롬프트 첫 문장(「아래는…」)은 뒤 칸 없이 끊기므로 싣지 않는다
    `            <div><dt>레시피 맛보기</dt><dd><b>${esc(w.recipe.title)}</b><span class="mn-taste">${esc(w.recipe.when)}</span></dd></div>`,
    '          </dl>',
    '          <p class="mn-sample-foot">도서 출간 후 매주 월요일, 실무 검증 판결과 바로 복사해 쓰는 프롬프트 전체가 웹북에 공개됩니다.</p>',
    '        </div>',
    '      </section>',
  ].join('\n') + '\n';
}
const lf = s => s.replace(/\r\n/g, '\n');
const fail = msg => { console.error(`[멈춤] ${msg}`); process.exit(1); };
const run = (cmd, args) => {
  const r = spawnSync(cmd, args, { encoding: 'utf8', maxBuffer: 1 << 26, env: { ...process.env, PYTHONIOENCODING: 'utf-8' } });
  if (r.status !== 0) fail(`${path.basename(args[0] || cmd)} 실패(${r.status}): ${(r.stderr || r.stdout || '').slice(0, 800)}`);
  return r.stdout;
};
// 킷 원본 폴더의 모든 파일: { name(NFC, 끝 .tmpl을 뗀 ZIP 항목 이름), fsPath(디스크 실제 경로) }. kit-files.cjs를 본다.
const { kitFiles } = createRequire(import.meta.url)('./kit-files.cjs');
const readJSON = (file, what) => {
  if (!fs.existsSync(file)) fail(`${what} 파일이 없어요: ${path.relative(HERE, file)} — 프로토타입의 글을 옮긴 뒤 짓는다(설계 「받지 못한 것」)`);
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { fail(`${what} JSON이 깨졌어요: ${e.message}`); }
};

// 1) 자료 꼴 검사 — 사전예약 판은 책 자료를 싣지 않는다
let patch = null, book = null, kit = null, zipFile = null;
// 패치노트는 두 판 모두 읽는다(사전예약 판은 맨 앞 주로 샘플 카드 한 장만 짓고 파일은 싣지 않는다)
patch = readJSON(path.join(DATA, 'patchnotes.json'), '패치노트');
const pErr = api.validatePatchnotes(patch);
if (pErr.length) fail('패치노트 꼴:\n  ' + pErr.join('\n  '));
// 판매처 심사 결과 원장(src/data/channels.json, 시험 자료 빌드도 이 정본을 본다). 꼴이 틀리면 두 판 모두 멈춘다.
//   웹북 문턱 앞 구매처 링크는 webbookBuyLinksOpen이 true이고 사전예약 판이 아닐 때만, 판매 중(approved)인 한국어 판만 싣는다.
// SYNK_CHANNELS_FILE=<파일>: 그 원장으로 짓는다(시험용, qa/채널점검.mjs와 같은 이름).
const channels = readJSON(process.env.SYNK_CHANNELS_FILE ? path.resolve(process.env.SYNK_CHANNELS_FILE) : path.join(SRC, 'data', 'channels.json'), '판매처 원장');
const chErr = api.validateChannels(channels);
if (chErr.length) fail('판매처 원장 꼴:\n  ' + chErr.join('\n  '));
const buyChannels = !PRE && channels.webbookBuyLinksOpen === true ? api.approvedChannels(channels, 'ko', { externalOnly: true }) : [];
if (!PRE) {
  book = readJSON(path.join(DATA, 'book.json'), '책 본문(스위치 · 점검표 · 킷 안내)');
  const bErr = api.validateBook(book);
  if (bErr.length) fail('책 본문 꼴:\n  ' + bErr.join('\n  '));
}

// 2) 킷 ZIP. 저장소에는 원본 폴더(src/kit/하네스_스타터킷/ 폴더 넷과 맨 위 파일, 모두 열하나)만 두고, ZIP은 빌드할 때마다 kit.py make로 짓는다.
//   원본의 CLAUDE.md · AGENTS.md · GEMINI.md는 저장소 안 에이전트가 자기 규칙으로 읽지 않게 .tmpl을 붙여 두고, ZIP에는 .tmpl을 뗀 이름으로 싣는다.
//   공개 저장소의 저장 용량 규칙(tools/git-storage-policy.json)이 ZIP 같은 이진 파일을 막고, kit.py make는 이름 순 · 날짜 · 권한을
//   고정해 같은 글이면 같은 ZIP을 지으므로 커밋할 까닭이 없다(12-04). 지은 ZIP은 다시 풀어 원본 폴더와 이름 · 항목 바이트가 같은지 본다.
//   항목은 압축을 푼 바이트 그대로(BOM · 줄끝 포함)의 sha256으로 견준다 — 독자가 받는 ZIP 속 파일이 원본과 한 바이트도 다르지 않다.
//   시험 자료는 test-fixtures/kit/의 글로 짓는다. 압축 바이트는 Python · zlib 판마다 달라 견주지 않는다(설계 E16).
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-manual-'));
if (!PRE) {
  const kitDir = TEST ? path.join(DATA, 'kit') : path.join(SRC, 'kit', '하네스_스타터킷');
  if (!fs.existsSync(kitDir)) fail(`스타터 킷 원본 폴더가 없어요: ${path.relative(HERE, kitDir)}`);
  zipFile = path.join(tmp, 'kit.zip');
  run('python', [path.join(HERE, 'kit.py'), 'make', kitDir, zipFile]);
  kit = JSON.parse(run('python', [path.join(HERE, 'kit.py'), 'read', zipFile]));
  if (kit.files.length !== book.kit.files.length) fail(`스타터 킷은 ${book.kit.files.length}개 파일이어야 해요(book.json kit.files). 지금 ${kit.files.length}개: ${kit.files.map(f => f.path).join(', ')}`);
  if (!TEST) {
    const want = kitFiles(kitDir).map(f => [f.name, createHash('sha256').update(fs.readFileSync(f.fsPath)).digest('hex')]).sort((a, b) => (a[0] < b[0] ? -1 : 1));
    const got = kit.files.map(f => [f.name, f.sha256]).sort((a, b) => (a[0] < b[0] ? -1 : 1));
    if (JSON.stringify(want) !== JSON.stringify(got)) fail('지은 ZIP을 풀어 보니 원본 파일과 달라요(kit.py make를 본다)');
  }
  const kErr = api.validateKit(book, kit.files);
  if (kErr.length) fail('스타터 킷 대조:\n  ' + kErr.join('\n  '));
}

// 3) 쓰기
fs.rmSync(ROOT, { recursive: true, force: true });
for (const d of PRE ? ['assets', 'assets/brand'] : ['data', 'assets', 'assets/brand']) fs.mkdirSync(path.join(OUT, d), { recursive: true });
const write = (rel, data) => { const f = path.join(OUT, rel); fs.writeFileSync(f, data); return f; };
// 원천 주석(결정 경과 · 시안 경로 같은 내부 메모)은 공개 산출물에 싣지 않는다(검수 ai-manual-pre-1201 Fable F3)
let css = lf(fs.readFileSync(path.join(SRC, 'manual.css'), 'utf8'));
// FULL 묶음 표식은 여는 것(/*FULL*/) 다음에 닫는 것(/*/FULL*/)이 차례로 와야 한다. 순서가 틀리면 아래 지우기가 맞지 않아 본편 규칙이 사전예약 판에 남는다.
const marks = [...css.matchAll(/\/\*(\/?)FULL\*\//g)].map(m => (m[1] ? '닫음' : '엶'));
if (marks.length % 2 || marks.some((m, i) => m !== (i % 2 ? '닫음' : '엶'))) fail(`manual.css의 FULL 묶음 짝이 맞지 않아요(여는 표식 다음에 닫는 표식이 와야 한다): ${marks.join(' ')}`);
if (PRE) {
  css = css.replace(/\/\*FULL\*\/[\s\S]*?\/\*\/FULL\*\/\n?/g, '');
  if (/\/\*\/?FULL\*\//.test(css)) fail('사전예약 판 CSS에 FULL 묶음 표식이 남았어요');
}
css = css.replace(/\/\*[\s\S]*?\*\/\n?/g, '');
write('manual.css', css);
// 강의장 그림: 홈 v12 「AI 활용 강의」 칸과 같은 파일(공개본 assets/v12/home/hall.webp)을 이 쪽 원천에 두고 옮긴다. 홈 판이 바뀌어도 이 쪽은 깨지지 않는다.
write('assets/hall.webp', fs.readFileSync(path.join(SRC, 'assets/hall.webp')));
for (const bf of ['synk-master-white.svg', 'favicon.svg']) {
  write(`assets/brand/${bf}`, fs.readFileSync(path.join(SRC, 'assets/brand', bf)));
}
let patchText = '', kitText = '', zipBytes = null, copy = '';
if (PRE) {
  // 사전예약 접수 글. 원천 주석은 싣지 않는다(manual.css · index.html과 같다). 글꼴 글자 모으기에도 넣는다.
  copy = lf(fs.readFileSync(path.join(SRC, 'preorder.js'), 'utf8')).replace(/\/\*[\s\S]*?\*\/\n?/g, '');
  if (/READER|hashes|salt|book-data|pn-fallback/.test(copy)) fail('preorder.js에 책 판의 값이 들어 있어요');
  write('preorder.js', copy);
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
if (PRE) {
  // 이번 주 실측 판결 샘플(패치노트 맨 앞 주): 판결 신호등 · 헛돈 경보 · 레시피 한 줄 맛보기. 글은 모두 HTML로 바꿔 넣는다.
  if (!html.includes('<!--BUILD:SAMPLE-->') || !html.includes('<!--BUILD:PRECONF-->')) fail('index.html 사전예약 판에 <!--BUILD:SAMPLE--> · <!--BUILD:PRECONF--> 자리가 없어요');
  html = html.replace('<!--BUILD:SAMPLE-->', () => sampleCard(patch.weeks[0]));
  const conf = { form: Object.fromEntries(['action', 'email', 'type', 'body', 'consent', 'typeValue', 'consentValue'].map(k => [k, C.FORM[k]])), marker: C.PRE_FORM.marker, consentLine: C.PRE_FORM.consentLine, T: C.PRE_FORM.T };
  html = html.replace('<!--BUILD:PRECONF-->', () => `<script type="application/json" id="pre-config">${api.jsonForScript(conf)}</script>`);
}
if (!PRE) {
  // 구매처 링크 자리. 스위치가 꺼져 있거나 판매 중인 한국어 판이 없으면 비운다(주소는 validateChannels가 https://만 통과시킨다).
  if (!html.includes('<!--BUILD:BUY-->')) fail('index.html 책 판에 <!--BUILD:BUY--> 자리가 없어요');
  const buy = buyChannels.length ? [
    '      <p class="mn-buy"><span class="mn-buy-lbl">구매처</span>',
    ...buyChannels.map(c => `        <a class="go arr" href="${esc(c.url)}" rel="noopener" data-channel="${esc(c.id)}">${esc(c.label)}</a>`),
    '      </p>',
  ].join('\n') + '\n' : '';
  html = html.replace(/[ \t]*<!--BUILD:BUY-->\n?/, () => buy);
}
const chars = path.join(tmp, 'chars.txt');
fs.writeFileSync(chars, [html, copy, book ? JSON.stringify(book) : '', patchText, kitText].join('\n'), 'utf8');
const sans = JSON.parse(run('python', [path.join(HERE, 'font.py'), 'sans', path.join(FONTS, 'SUIT/SUIT-Variable.woff2'), chars, path.join(OUT, 'assets/manual-sans.woff2')]).trim().split('\n').at(-1));
if (sans.missing.length) fail(`줄인 글꼴에서 빠진 글자: ${sans.missing.join('')}`);
if (sans.leftNames.length) fail(`이름 표에 SUIT가 남았어요: ${sans.leftNames.join(' | ')}`);
if (JSON.stringify(sans.wght) !== '[[100,900]]') fail(`굵기 축이 바뀌었어요: ${JSON.stringify(sans.wght)}`);
// 책판: 독자가 실습 칸에 적는 글자를 위한 보충 글꼴. 같은 이름의 두 번째 @font-face에 그 글자들만 unicode-range로 적어, 그려질 때만 받는다(설계 E1).
let fontx = null;
if (!PRE) {
  fontx = JSON.parse(run('python', [path.join(HERE, 'font.py'), 'extra', path.join(FONTS, 'SUIT/SUIT-Variable.woff2'), chars, path.join(OUT, 'assets/manual-sans-x.woff2')]).trim().split('\n').at(-1));
  if (fontx.lost.length) fail(`보충 글꼴에서 빠진 글자: ${fontx.lost.join('')}`);
  if (fontx.leftNames.length) fail(`보충 글꼴 이름 표에 SUIT가 남았어요: ${fontx.leftNames.join(' | ')}`);
  if (!fontx.range || fontx.glyphs < 100) fail(`보충 글꼴이 비었어요(${fontx.glyphs}자)`);
}
run('python', [path.join(HERE, 'font.py'), 'mono', path.join(FONTS, 'DM_Mono/DMMono-Medium.ttf'), path.join(OUT, 'assets/manual-mono.woff2')]);
const ofl = lf(fs.readFileSync(path.join(FONTS, 'SUIT/LICENSE_OFL.txt'), 'utf8'));
write('assets/manual-sans-OFL.txt', ofl.replace(/^(Copyright \(c\) 2022, SUNN \(http:\/\/sun\.fo\/suit\),\nwith Reserved Font Name SUIT\.)/m, PRE
  ? '$1\n\nmanual-sans.woff2 is a modified version of SUIT Variable (subset to the characters used on this page) and is renamed SYNK Manual Sans.'
  : '$1\n\nmanual-sans.woff2 and manual-sans-x.woff2 are modified versions of SUIT Variable (subset to the characters used on this page, and to the remaining common Hangul syllables for text that readers type) and are renamed SYNK Manual Sans.'));
write('assets/manual-mono-OFL.txt', lf(fs.readFileSync(path.join(FONTS, 'DM_Mono/OFL.txt'), 'utf8')));

// 5) HTML: ?v= 토큰과 자료 넣기. 폴백 · 책 본문은 <를 바꿔 넣어 </script>로 끊기지 않게 한다(설계 D7).
const v = rel => sha(fs.readFileSync(path.join(OUT, rel)));
html = html
  .replace('href="assets/manual-sans.woff2"', `href="assets/manual-sans.woff2?v=${v('assets/manual-sans.woff2')}"`)
  .replace('url(assets/manual-sans.woff2)', `url(assets/manual-sans.woff2?v=${v('assets/manual-sans.woff2')})`)
  .replace('url(assets/manual-mono.woff2)', `url(assets/manual-mono.woff2?v=${v('assets/manual-mono.woff2')})`)
  .replace('href="manual.css"', `href="manual.css?v=${v('manual.css')}"`)
  .replace('src="assets/hall.webp"', `src="assets/hall.webp?v=${v('assets/hall.webp')}"`)
  .replace('src="assets/brand/synk-master-white.svg"', `src="assets/brand/synk-master-white.svg?v=${v('assets/brand/synk-master-white.svg')}"`)
  .replace('href="assets/brand/favicon.svg"', `href="assets/brand/favicon.svg?v=${v('assets/brand/favicon.svg')}"`);
let refs = ['manual.css?v=', 'manual-sans.woff2?v=', 'manual-mono.woff2?v=', 'hall.webp?v=', 'assets/brand/synk-master-white.svg?v=', 'assets/brand/favicon.svg?v='];
if (PRE) {
  for (const f of ['book-blur.webp', 'peek-wide.webp', 'peek-tall.webp']) html = html.replace(new RegExp(`(src|srcset)="assets/${f.replace('.', '\\.')}"`, 'g'), (m, a) => `${a}="assets/${f}?v=${v(`assets/${f}`)}"`);
  html = html.replace('src="preorder.js"', `src="preorder.js?v=${v('preorder.js')}"`);
  refs = refs.concat(['book-blur.webp?v=', 'peek-wide.webp?v=', 'peek-tall.webp?v=', 'preorder.js?v=']);
  if (/src="(copy|manual)\.js|<!--BUILD:DATA-->|id="gate"/.test(html)) fail('사전예약 판에 책 판(FULL)의 자리가 남았어요');
} else {
  html = html
    .replace('src="copy.js"', `src="copy.js?v=${v('copy.js')}"`)
    .replace('src="manual.js"', `src="manual.js?v=${v('manual.js')}"`);
  if (!html.includes('<!--BUILD:FONTX-->')) fail('index.html에 <!--BUILD:FONTX--> 자리가 없어요');
  const fx = `<style>@font-face{font-family:'SYNK Sans';src:url(assets/manual-sans-x.woff2?v=${v('assets/manual-sans-x.woff2')}) format('woff2');font-weight:100 900;font-display:swap;unicode-range:${fontx.range}}</style>`;
  html = html.replace('<!--BUILD:FONTX-->', () => fx);
  const info = { patch: `data/patchnotes.json?v=${v('data/patchnotes.json')}`, kit: `data/kit.json?v=${v('data/kit.json')}`, zip: `${C.KIT.file}?v=${v(C.KIT.file)}`, zipBytes: zipBytes.length };
  const blocks = [
    `<script type="application/json" id="pn-fallback">${api.jsonForScript(patch.weeks[0])}</script>`,
    `<script type="application/json" id="book-data">${api.jsonForScript(book)}</script>`,
    `<script type="application/json" id="asset-info">${api.jsonForScript(info)}</script>`,
  ].join('\n');
  if (!html.includes('<!--BUILD:DATA-->')) fail('index.html에 <!--BUILD:DATA--> 자리가 없어요');
  html = html.replace('<!--BUILD:DATA-->', () => blocks);
  refs = refs.concat(['copy.js?v=', 'manual.js?v=', 'manual-sans-x.woff2?v=']);
}
for (const ref of refs) if (!html.includes(ref)) fail(`토큰을 못 붙였어요: ${ref}`);
html = html.replace(/[ \t]*<!--[\s\S]*?-->\n?/g, '');   // 원천 주석은 싣지 않는다(위 CSS와 같다). 자료 블록은 <를 바꿔 넣어 주석 꼴이 없다
write('index.html', html);
fs.rmSync(tmp, { recursive: true, force: true });

const files = [];
(function walk(d) { for (const n of fs.readdirSync(d)) { const f = path.join(d, n); if (fs.statSync(f).isDirectory()) walk(f); else files.push(path.relative(ROOT, f).replace(/\\/g, '/')); } })(ROOT);
console.log(PRE
  ? `지음: ${path.relative(REPO, OUT)} — 사전예약 판, 파일 ${files.length}개, 글꼴 ${sans.glyphs}자 ${Math.round(sans.bytes / 1024)}KB`
  : `지음: ${path.relative(REPO, OUT)} — ${TEST ? '시험 자료' : '책판'}, 파일 ${files.length}개, 주 ${patch.weeks.length}개, 킷 ${kit.files.length}개, 실습 ${book.lab.tasks.length}가지, 구매처 링크 ${buyChannels.length}개, 글꼴 ${sans.glyphs}자 ${Math.round(sans.bytes / 1024)}KB + 보충 ${fontx.glyphs}자 ${Math.round(fontx.bytes / 1024)}KB`);
