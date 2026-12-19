// AI 매뉴얼 라이브 웹북 빌드 → dist/ai/manual/   (설계: 설계.md)
//   node experiences/synk-ai-manual/build.mjs              실제 자료(src/data/*.json · src/kit/하네스_스타터킷/)로 짓는다. 없거나 꼴이 틀리면 멈춘다.
//   node experiences/synk-ai-manual/build.mjs --시험자료   test-fixtures/의 시험 자료로 qa/build/ai/manual/에 짓는다(공개하지 않는다).
// 사전예약 판(copy.js PREORDER.on): index.html의 PRE 표식을 남긴다. 강의장 화면에 흐린 책(assets/book-blur.webp)과 「2027.2 출시 · 현재 사전예약 중」,
//   그 아래 「이미 구매하신 독자」 코드 입구(12-19), 사전예약 접수(preorder.js, 폼 값은 copy.js FORM · PRE_FORM에서 골라 #pre-config로 넣는다),
//   흐린 예시 화면(assets/peek-*.webp), 「이번 주 실측 판결 샘플」 카드가 있다. 코드가 맞으면 책 본문이 같은 쪽에서 열린다.
//   그림은 art.py와 qa/엿보기.mjs로 만든다(README 「사전예약 판」). 시험 자료 빌드는 늘 사전예약이 끝난 뒤의 판(FULL)이다.
//   --책판: PREORDER가 켜져 있어도 FULL 판을 실제 자료로 qa/build-book/ai/manual/에 짓는다(12-04). dist/에는 짓지 않아 공개 도구가 올리는
//   판을 덮지 않고, --시험자료의 qa/build/와도 나눈다(설계 E4). SYNK_MANUAL_OUT=<폴더>: 그 폴더에 짓는다(시험용).
// 영어 쪽(12-19): Gumroad · Whop 영어판 독자용 en/. 시험 자료 빌드를 뺀 두 판 모두 함께 짓는다. 글은 src/index.en.html · src/copy.en.json ·
//   src/data/book.en.json · src/data/patchnotes.en.json, 킷은 src/kit/AI_Workspace_Kit_EN/이고, 글꼴 · manual.css · manual.js · 그림은 한국어 쪽 것을 쓴다.
// 하는 일: 패치노트 · 책 본문 꼴 검사 → 킷 원본 폴더로 ZIP을 짓고(kit.py make) 다시 풀어 원본과 대조 · 킷 대조(validateKit) → data/kit.json
//   → 맨 앞 한 주를 HTML 폴백으로 넣기(< 바꿔 넣기) → 쓰인 글자로 SUIT를 줄인 SYNK Manual Sans, 상용 한글 보충 글꼴(unicode-range)
//   과 DM Mono 줄인 판 → 강의장 그림 → ?v= 토큰(파일 sha256 앞 12자).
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

// 1) 자료 꼴 검사
const readPatch = (file, what) => {
  const d = readJSON(path.join(DATA, file), what);
  const e = api.validatePatchnotes(d);
  if (e.length) fail(`${what} 꼴:\n  ` + e.join('\n  '));
  return d;
};
const readBook = (file, what) => {
  const d = readJSON(path.join(DATA, file), what);
  const e = api.validateBook(d);
  if (e.length) fail(`${what} 꼴:\n  ` + e.join('\n  '));
  return d;
};
const patch = readPatch('patchnotes.json', '패치노트');
const book = readBook('book.json', '책 본문(스위치 · 점검표 · 킷 안내)');
// 판매처 심사 결과 원장(src/data/channels.json, 시험 자료 빌드도 이 정본을 본다). 꼴이 틀리면 두 판 모두 멈춘다.
//   웹북 문턱 앞 구매처 링크는 webbookBuyLinksOpen이 true이고 사전예약 판이 아닐 때만, 판매 중(approved)인 한국어 판만 싣는다.
// SYNK_CHANNELS_FILE=<파일>: 그 원장으로 짓는다(시험용, qa/채널점검.mjs와 같은 이름).
const channels = readJSON(process.env.SYNK_CHANNELS_FILE ? path.resolve(process.env.SYNK_CHANNELS_FILE) : path.join(SRC, 'data', 'channels.json'), '판매처 원장');
const chErr = api.validateChannels(channels);
if (chErr.length) fail('판매처 원장 꼴:\n  ' + chErr.join('\n  '));
const buyChannels = !PRE && channels.webbookBuyLinksOpen === true ? api.approvedChannels(channels, 'ko', { externalOnly: true }) : [];

// 2) 킷 ZIP. 저장소에는 원본 폴더(src/kit/하네스_스타터킷/ 폴더 넷과 맨 위 파일, 모두 열하나)만 두고, ZIP은 빌드할 때마다 kit.py make로 짓는다.
//   원본의 CLAUDE.md · AGENTS.md · GEMINI.md는 저장소 안 에이전트가 자기 규칙으로 읽지 않게 .tmpl을 붙여 두고, ZIP에는 .tmpl을 뗀 이름으로 싣는다.
//   공개 저장소의 저장 용량 규칙(tools/git-storage-policy.json)이 ZIP 같은 이진 파일을 막고, kit.py make는 이름 순 · 날짜 · 권한을
//   고정해 같은 글이면 같은 ZIP을 지으므로 커밋할 까닭이 없다(12-04). 지은 ZIP은 다시 풀어 원본 폴더와 이름 · 항목 바이트가 같은지 본다.
//   항목은 압축을 푼 바이트 그대로(BOM · 줄끝 포함)의 sha256으로 견준다 — 독자가 받는 ZIP 속 파일이 원본과 한 바이트도 다르지 않다.
//   시험 자료는 test-fixtures/kit/의 글로 짓는다. 압축 바이트는 Python · zlib 판마다 달라 견주지 않는다(설계 E16).
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-manual-'));
const makeKit = (kitDir, bookData, zipName, top) => {
  if (!fs.existsSync(kitDir)) fail(`스타터 킷 원본 폴더가 없어요: ${path.relative(HERE, kitDir)}`);
  const zip = path.join(tmp, zipName);
  run('python', [path.join(HERE, 'kit.py'), 'make', kitDir, zip, ...(top ? [top] : [])]);
  const made = JSON.parse(run('python', [path.join(HERE, 'kit.py'), 'read', zip]));
  if (made.files.length !== bookData.kit.files.length) fail(`스타터 킷은 ${bookData.kit.files.length}개 파일이어야 해요(책 자료 kit.files). 지금 ${made.files.length}개: ${made.files.map(f => f.path).join(', ')}`);
  if (!TEST) {
    const want = kitFiles(kitDir).map(f => [f.name, createHash('sha256').update(fs.readFileSync(f.fsPath)).digest('hex')]).sort((a, b) => (a[0] < b[0] ? -1 : 1));
    const got = made.files.map(f => [f.name, f.sha256]).sort((a, b) => (a[0] < b[0] ? -1 : 1));
    if (JSON.stringify(want) !== JSON.stringify(got)) fail('지은 ZIP을 풀어 보니 원본 파일과 달라요(kit.py make를 본다)');
  }
  const kErr = api.validateKit(bookData, made.files);
  if (kErr.length) fail('스타터 킷 대조:\n  ' + kErr.join('\n  '));
  return { files: made.files, text: JSON.stringify({ files: made.files.map(({ name, path: p, text }) => ({ name, path: p, text })) }) + '\n', bytes: fs.readFileSync(zip) };
};
const kit = makeKit(TEST ? path.join(DATA, 'kit') : path.join(SRC, 'kit', '하네스_스타터킷'), book, 'kit.zip');

// 영어 쪽 자료. 시험 자료 빌드에는 영어 자료가 없어 짓지 않는다.
const EN = TEST ? null : (() => {
  const t = readJSON(path.join(SRC, 'copy.en.json'), '영어 화면 글');
  const p = readPatch('patchnotes.en.json', '영어 패치노트');
  const b = readBook('book.en.json', '영어 책 본문');
  // 두 언어 쪽이 같은 저장값을 보므로 할 순서의 서명도 한국어 책 것을 함께 쓴다. 언어를 바꿔도 체크가 남는다(Fable FA5).
  for (const t of b.lab.tasks) t.sig = api.stepsSig(book.lab.tasks.find(x => x.id === t.id));
  const weeks = d => d.weeks.map(w => w.week).join(' ');
  if (weeks(p) !== weeks(patch)) console.warn(`[주의] 영어 패치노트의 주가 한국어와 달라요: 한국어 ${weeks(patch)} / 영어 ${weeks(p)}`);
  // 고정 값(열람 코드 해시 · 저장 열쇠)은 copy.js의 것을 그대로 쓴다. 폼과 사전예약 값은 영어 쪽에 쓰지 않아 싣지 않는다.
  const copyEn = { LANG: 'en', BOOK: t.BOOK, READER: C.READER, STORE: C.STORE, MAIL: { open: false }, BUY: C.BUY, KIT: t.KIT, LIGHTS: t.LIGHTS, T: t.T };
  return { copy: copyEn, patch: p, book: b, kit: makeKit(path.join(SRC, 'kit', 'AI_Workspace_Kit_EN'), b, 'kit-en.zip', 'AI_Workspace_Kit_EN') };
})();

// 3) 쓰기
fs.rmSync(ROOT, { recursive: true, force: true });
for (const d of ['data', 'assets', 'assets/brand', ...(EN ? ['en/data', 'en/assets'] : [])]) fs.mkdirSync(path.join(OUT, d), { recursive: true });
const write = (rel, data) => { const f = path.join(OUT, rel); fs.writeFileSync(f, data); return f; };
// 원천 주석(결정 경과 · 시안 경로 같은 내부 메모)은 공개 산출물에 싣지 않는다(검수 ai-manual-pre-1201 Fable F3)
let css = lf(fs.readFileSync(path.join(SRC, 'manual.css'), 'utf8'));
css = css.replace(/\/\*[\s\S]*?\*\/\n?/g, '');
write('manual.css', css);
// 강의장 그림: 홈 v12 「AI 활용 강의」 칸과 같은 파일(공개본 assets/v12/home/hall.webp)을 이 쪽 원천에 두고 옮긴다. 홈 판이 바뀌어도 이 쪽은 깨지지 않는다.
write('assets/hall.webp', fs.readFileSync(path.join(SRC, 'assets/hall.webp')));
for (const bf of ['synk-master-white.svg', 'favicon.svg']) {
  write(`assets/brand/${bf}`, fs.readFileSync(path.join(SRC, 'assets/brand', bf)));
}
let pre = '';
if (PRE) {
  // 사전예약 접수 글. 원천 주석은 싣지 않는다(manual.css · index.html과 같다). 글꼴 글자 모으기에도 넣는다.
  pre = lf(fs.readFileSync(path.join(SRC, 'preorder.js'), 'utf8')).replace(/\/\*[\s\S]*?\*\/\n?/g, '');
  if (/READER|hashes|salt|book-data|pn-fallback/.test(pre)) fail('preorder.js에 책 판의 값이 들어 있어요');
  write('preorder.js', pre);
  // 흐린 책(강의장 화면)과 흐린 예시 화면(아래 칸). 예시 글 자체는 싣지 않고 흐리게 구운 그림만 싣는다.
  for (const f of ['book-blur.webp', 'peek-wide.webp', 'peek-tall.webp']) {
    if (!fs.existsSync(path.join(SRC, 'assets', f))) fail(`사전예약 판 그림이 없어요: src/assets/${f} — art.py · qa/엿보기.mjs로 만든다`);
    write(`assets/${f}`, fs.readFileSync(path.join(SRC, 'assets', f)));
  }
}
const patchText = JSON.stringify(patch, null, 1) + '\n';
write('data/patchnotes.json', patchText);
write('data/kit.json', kit.text);
write(C.KIT.file, kit.bytes);
// 스크립트도 원천 주석(결정 경과 같은 내부 메모)을 빼고 싣는다. 줄 통째 주석 · 줄 머리의 묶음 주석 · 줄 끝의 「   // 」만 뺀다(문자열 속 //는 그대로).
// 묶음 주석은 첫 닫힘에서 끝나야 하고, 여러 줄 글(백틱) 속의 // 줄이면 글을 지우게 되므로 멈춘다(Fable FA1).
const bare = (name, src) => {
  const out = lf(src).replace(/^[ \t]*\/\*(?:(?!\*\/)[\s\S])*\*\/[ \t]*\n/gm, '');
  if (/^[ \t]*\/\*/m.test(out)) fail(`${name}: 묶음 주석 뒤에 같은 줄 코드가 있어요. 줄을 나눠 주세요`);
  let ticks = 0;
  for (const line of out.split('\n')) {
    if (ticks % 2 && /^[ \t]*\/\/| {3}\/\/ /.test(line)) fail(`${name}: 여러 줄 글 속에 //가 있어 주석으로 잘려요: ${line.trim().slice(0, 60)}`);
    const code = line.replace(/^[ \t]*\/\/.*$| {3}\/\/ .*$/, ''), count = x => (x.match(/`/g) || []).length;
    const n = count(code), m = count(code.replace(/\[[^\]]*\]/g, ''));
    ticks += n % 2 && m % 2 === 0 ? 0 : n;   // 홀수인 까닭이 정규식 글자 묶음([*`]) 속 백틱이면 여러 줄 글이 아니다
  }
  return out.replace(/^[ \t]*\/\/.*\n/gm, '').replace(/ {3}\/\/ .*$/gm, '');
};
const js = bare('manual.js', fs.readFileSync(path.join(SRC, 'manual.js'), 'utf8'));
const copyJs = value => `globalThis.SynkManualCopy=${api.jsonForScript(value)};\n`;
const copy = copyJs(C);
const personalJs = lf(fs.readFileSync(path.join(SRC, 'personal.js'), 'utf8')).replace(/^[ \t]*\/\*[\s\S]*?\*\/[ \t]*\n/gm, '').replace(/^[ \t]*\/\/.*\n/gm, '').replace(/ {3}\/\/ .*$/gm, '');
write('manual.js', js); write('personal.js', personalJs); write('copy.js', copy);
let enPatchText = '', enCopy = '';
if (EN) {
  enPatchText = JSON.stringify(EN.patch, null, 1) + '\n';
  enCopy = copyJs(EN.copy);
  write('en/data/patchnotes.json', enPatchText);
  write('en/data/kit.json', EN.kit.text);
  write(`en/${EN.copy.KIT.file}`, EN.kit.bytes);
  write('en/copy.js', enCopy);
}

// 4) 글꼴: 이 쪽에 쓰인 모든 글(뼈대 · 글 · 책 본문 · 패치노트 · 킷)
let html = pick(lf(fs.readFileSync(path.join(SRC, 'index.html'), 'utf8')), PRE ? 'PRE' : 'FULL');
let enHtml = EN ? lf(fs.readFileSync(path.join(SRC, 'index.en.html'), 'utf8')) : '';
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
fs.writeFileSync(chars, [html, copy, pre, JSON.stringify(book), patchText, kit.text, enHtml, enCopy, EN ? JSON.stringify(EN.book) : '', enPatchText, EN ? EN.kit.text : ''].join('\n'), 'utf8');
const sans = JSON.parse(run('python', [path.join(HERE, 'font.py'), 'sans', path.join(FONTS, 'SUIT/SUIT-Variable.woff2'), chars, path.join(OUT, 'assets/manual-sans.woff2')]).trim().split('\n').at(-1));
if (sans.missing.length) fail(`줄인 글꼴에서 빠진 글자: ${sans.missing.join('')}`);
if (sans.leftNames.length) fail(`이름 표에 SUIT가 남았어요: ${sans.leftNames.join(' | ')}`);
if (JSON.stringify(sans.wght) !== '[[100,900]]') fail(`굵기 축이 바뀌었어요: ${JSON.stringify(sans.wght)}`);
// 독자가 실습 칸에 적는 글자를 위한 보충 글꼴. 같은 이름의 두 번째 @font-face에 그 글자들만 unicode-range로 적어, 그려질 때만 받는다(설계 E1).
const fontx = JSON.parse(run('python', [path.join(HERE, 'font.py'), 'extra', path.join(FONTS, 'SUIT/SUIT-Variable.woff2'), chars, path.join(OUT, 'assets/manual-sans-x.woff2')]).trim().split('\n').at(-1));
if (fontx.lost.length) fail(`보충 글꼴에서 빠진 글자: ${fontx.lost.join('')}`);
if (fontx.leftNames.length) fail(`보충 글꼴 이름 표에 SUIT가 남았어요: ${fontx.leftNames.join(' | ')}`);
if (!fontx.range || fontx.glyphs < 100) fail(`보충 글꼴이 비었어요(${fontx.glyphs}자)`);
run('python', [path.join(HERE, 'font.py'), 'mono', path.join(FONTS, 'DM_Mono/DMMono-Medium.ttf'), path.join(OUT, 'assets/manual-mono.woff2')]);
const ofl = lf(fs.readFileSync(path.join(FONTS, 'SUIT/LICENSE_OFL.txt'), 'utf8'));
write('assets/manual-sans-OFL.txt', ofl.replace(/^(Copyright \(c\) 2022, SUNN \(http:\/\/sun\.fo\/suit\),\nwith Reserved Font Name SUIT\.)/m,
  '$1\n\nmanual-sans.woff2 and manual-sans-x.woff2 are modified versions of SUIT Variable (subset to the characters used on this page, and to the remaining common Hangul syllables for text that readers type) and are renamed SYNK Manual Sans.'));
write('assets/manual-mono-OFL.txt', lf(fs.readFileSync(path.join(FONTS, 'DM_Mono/OFL.txt'), 'utf8')));

// 5) HTML: ?v= 토큰과 자료 넣기. 폴백 · 책 본문은 <를 바꿔 넣어 </script>로 끊기지 않게 한다(설계 D7).
const v = rel => sha(fs.readFileSync(path.join(OUT, rel)));
// 주소 하나에 토큰을 붙인다. rel은 쪽에 적힌 주소, file은 지은 폴더에서의 자리다(영어 쪽은 한국어 쪽의 파일을 ../로 함께 쓴다).
const token = (src, name, rel, file) => {
  const hit = new RegExp(`((?:href|src|srcset)="|url\\()${rel.replace(/[.]/g, '\\.')}(?=[")])`, 'g');
  if (!hit.test(src)) fail(`토큰을 못 붙였어요(${name}): ${rel}`);
  return src.replace(hit, (m, head) => `${head}${rel}?v=${v(file)}`);
};
const shared = ['assets/manual-sans.woff2', 'assets/manual-mono.woff2', 'manual.css', 'personal.js', 'manual.js', 'assets/hall.webp', 'assets/brand/synk-master-white.svg', 'assets/brand/favicon.svg'];
for (const f of [...shared, 'copy.js', ...(PRE ? ['assets/book-blur.webp', 'assets/peek-wide.webp', 'assets/peek-tall.webp', 'preorder.js'] : [])]) html = token(html, '한국어', f, f);
if (PRE && /id="gate-note"/.test(html)) fail('사전예약 판에 책 판(FULL)의 자리가 남았어요');
const put = (src, mark, text) => { if (!src.includes(mark)) fail(`${mark} 자리가 없어요`); return src.replace(mark, () => text); };
const fontxFace = `<style>@font-face{font-family:'SYNK Sans';src:url(assets/manual-sans-x.woff2?v=${v('assets/manual-sans-x.woff2')}) format('woff2');font-weight:100 900;font-display:swap;unicode-range:${fontx.range}}</style>`;
// 자료 블록: 맨 앞 주 폴백, 책 본문, 파일 주소. <를 바꿔 넣어 </script>로 끊기지 않게 한다(설계 D7).
const dataBlocks = (dir, d, zip) => [
  ['pn-fallback', d.patch.weeks[0]], ['book-data', d.book],
  ['asset-info', { patch: `data/patchnotes.json?v=${v(`${dir}data/patchnotes.json`)}`, kit: `data/kit.json?v=${v(`${dir}data/kit.json`)}`, zip: `${zip}?v=${v(`${dir}${zip}`)}`, zipBytes: d.kit.bytes.length }],
].map(([id, value]) => `<script type="application/json" id="${id}">${api.jsonForScript(value)}</script>`).join('\n');
const strip = src => src.replace(/[ \t]*<!--[\s\S]*?-->\n?/g, '');   // 원천 주석은 싣지 않는다(위 CSS와 같다). 자료 블록은 <를 바꿔 넣어 주석 꼴이 없다
html = put(html, '<!--BUILD:FONTX-->', fontxFace);
html = put(html, '<!--BUILD:DATA-->', dataBlocks('', { patch, book, kit }, C.KIT.file));
write('index.html', strip(html));
if (EN) {
  for (const f of shared) enHtml = token(enHtml, '영어', `../${f}`, f);
  enHtml = token(enHtml, '영어', 'copy.js', 'en/copy.js');
  enHtml = put(enHtml, '<!--BUILD:DATA-->', dataBlocks('en/', EN, EN.copy.KIT.file));
  write('en/index.html', strip(enHtml));
}
fs.rmSync(tmp, { recursive: true, force: true });

const files = [];
(function walk(d) { for (const n of fs.readdirSync(d)) { const f = path.join(d, n); if (fs.statSync(f).isDirectory()) walk(f); else files.push(path.relative(ROOT, f).replace(/\\/g, '/')); } })(ROOT);
console.log(`지음: ${path.relative(REPO, OUT)} — ${TEST ? '시험 자료' : PRE ? '사전예약 판(구매자 입구와 책 본문 포함)' : '책판'}, 파일 ${files.length}개, 주 ${patch.weeks.length}개, 킷 ${kit.files.length}개, 실습 ${book.lab.tasks.length}가지, 구매처 링크 ${buyChannels.length}개, 영어 쪽 ${EN ? `주 ${EN.patch.weeks.length}개` : '없음'}, 글꼴 ${sans.glyphs}자 ${Math.round(sans.bytes / 1024)}KB + 보충 ${fontx.glyphs}자 ${Math.round(fontx.bytes / 1024)}KB`);
