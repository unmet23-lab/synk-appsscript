// SYNK 1호 도서 상점 빌드: node experiences/synk-ai-book/build.mjs [--출시 now|2027-02] [--원장 <channels.json>] [--나갈곳 <폴더>]
//   dist/ai/book/ (공개 주소 synk.im/ai/book/)에 한국어, 영어, 몽골어 쪽을 한 번에 짓는다. 한국어 쪽은 src/ko/의 글과 짜임을 쓴다(2026-12-20 공개).
//   1) build-base.mjs로 바탕을 임시 폴더에 지어 결제 시트, 문구 파일, 서체, 영어와 몽골어 쪽을 그대로 가져온다(결제 코드는 book.mjs 하나다).
//   2) 주간 글은 웹북의 patchnotes.json, 작업 폴더는 웹북의 스타터킷 원본에서 가져온다. 판매처와 결제 방향은 channels.json이 정한다.
//   3) 주소에 ?v=<내용 지문>을 붙이고, 지은 뒤 스스로 검사한다.
//   매주 새 글 1년이 기본이다. --구성 year도 같은 판을 짓는다.
//   --구성표 <구성.json>은 후보를 따로 미리 본다. 공개하는 dist/에는 지을 수 없고 검색에서도 제외한다.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { renderPage, saleRoute } from './src/ko/page.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const KO = path.join(HERE, 'src', 'ko');
const MANUAL = path.join(REPO, 'experiences', 'synk-ai-manual', 'src');
const KIT = path.join(MANUAL, 'kit', '하네스_스타터킷');
const HEAD_LINES = 22;

/** 작업 폴더 열한 파일: 이름, 하는 일(작업실안내.md의 표 그대로), 실제 첫 부분. */
export function kitFiles(dir = KIT) {
  const guide = fs.readFileSync(path.join(dir, '작업실안내.md'), 'utf8').replace(/\r\n/g, '\n');
  const roles = [...guide.matchAll(/^\| (\S[^|]*?) \| ([^|]+?) \|$/gm)].map((m) => [m[1].trim(), m[2].trim()]).filter(([n]) => n !== '자리');
  const read = (n) => fs.readFileSync([path.join(dir, n), path.join(dir, `${n}.tmpl`)].find((p) => fs.existsSync(p)), 'utf8').replace(/\r\n/g, '\n').trimEnd();
  const out = roles.map(([name, role]) => {
    const lines = read(name).split('\n');
    let head = lines.slice(0, HEAD_LINES);
    // 표의 중간에서 끊기면 표가 시작하기 전까지만 보인다
    if (lines.length > HEAD_LINES && head.at(-1).startsWith('|')) while (head.length && head.at(-1).startsWith('|')) head.pop();
    while (head.length && (!head.at(-1).trim() || /^#/.test(head.at(-1)) && name !== '.gitignore')) head.pop();
    return { name, role: role.replace(/^지금 읽는 파일입니다\. /, ''), head: head.join('\n'), cut: head.length < lines.length };
  });
  // 맨 위 파일을 먼저, 폴더는 번호 순서로
  return [...out.filter((f) => !f.name.includes('/')), ...out.filter((f) => f.name.includes('/')).sort((a, b) => (a.name < b.name ? -1 : 1))];
}

/** 크몽에서만 파는 판의 시트: 이미 주문한 분의 영수증과 결제 확인만 보인다. 고르는 칸, 값, 주문 단추는 싣지 않는다. */
export function receiptOnly(sheet) {
  const part = (re, what) => { const m = sheet.match(re); if (!m) throw new Error(`결제 시트에서 ${what}을 찾지 못했어요`); return m[0]; };
  const alert = part(/<div class="ck-alert"[\s\S]*?<\/div>/, '알림 칸');
  const stores = part(/<div class="ck-stores"[\s\S]*?<\/div>\s*<\/div>/, '판매처 칸');
  return sheet.replace(/<form [\s\S]*<\/form>/, `<div class="ck" id="ck">\n      ${alert}\n      ${stores}\n    </div>`);
}

/** 검색에 주는 상품 자료: 지금 실제로 살 수 있는 곳과 값만 적는다. */
export function jsonLd({ UI, SALE, PLANS, kind, channels, description }) {
  const route = saleRoute(channels);
  const org = { '@id': 'https://synk.im/#org' };
  const offers = PLANS.map((p) => {
    const direct = route.first === 'direct' && p.productId;
    if (!p.price || (!direct && !route.kmong)) return null;
    return { '@type': 'Offer', ...(p.sku ? { sku: p.sku } : {}), name: kind !== 'year' ? `${p.weeks}주` : p.help ? UI.yearPlanHelp.replace('{회}', p.help) : UI.yearPlan, price: String(p.price), priceCurrency: 'KRW', url: direct ? 'https://synk.im/ai/book/' : route.kmong, availability: `https://schema.org/${SALE.release === 'now' ? 'InStock' : 'PreOrder'}` };
  }).filter(Boolean);
  const data = { '@context': 'https://schema.org', '@graph': [
    { '@type': 'Organization', ...org, name: 'SYNK', url: 'https://synk.im/', logo: 'https://synk.im/assets/v13/img/synk-master-dark.svg' },
    { '@type': 'Book', '@id': 'https://synk.im/ai/book/#book', name: UI.bookTitle, description, url: 'https://synk.im/ai/book/', image: 'https://synk.im/assets/v13/og/ai-book.jpg?v=5f6767bd97', inLanguage: 'ko', bookFormat: 'https://schema.org/EBook', numberOfPages: 84, author: { '@type': 'Person', '@id': 'https://synk.im/#founder', name: '양유호' }, publisher: org, offers },
  ] };
  return `<script type="application/ld+json">\n${JSON.stringify(data, null, 1).replace(/</g, '\\u003c')}\n</script>`;
}

const IS_MAIN = Boolean(process.argv[1]) && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (IS_MAIN) {
  const fail = (m) => { console.error(`[빌드 실패] ${m}`); process.exit(1); };
  const arg = (name) => { const i = process.argv.indexOf(name); if (i < 0) return null; const v = process.argv[i + 1]; if (!v || v.startsWith('--')) fail(`${name} 뒤에 값을 적어 주세요`); return v; };
  const channelsPath = path.resolve(arg('--원장') || process.env.SYNK_CHANNELS_FILE || path.join(MANUAL, 'data', 'channels.json'));
  const OUT = path.join(path.resolve(arg('--나갈곳') || path.join(HERE, 'dist')), 'ai', 'book');
  const json = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));
  const { wordsFor, YEAR: YEAR0, UI, SALE: SALE0, plansFor, planKind, FAQ_DIRECT, TITLE } = await import(pathToFileURL(path.join(KO, 'text.mjs')).href);
  const SALE = { ...SALE0, ...(arg('--출시') ? { release: arg('--출시') } : {}) };
  const pack = arg('--구성');
  if (pack && pack !== 'year') fail(`모르는 구성: ${pack} (year)`);
  const table = arg('--구성표');
  if (table && !path.relative(path.join(HERE, 'dist', 'ai', 'book'), OUT)) fail('--구성표는 정해지기 전의 후보라 공개하는 dist/에 짓지 않아요. 정해졌으면 text.mjs의 PLANS를 고쳐 주세요');
  let T, PLANS, kind;
  try {
    PLANS = plansFor(pack, table ? json(path.resolve(table)) : undefined);
    kind = planKind(PLANS);
    T = wordsFor(SALE.release, PLANS);
  } catch (e) { fail(e.message); }
  const YEAR = kind === 'year' ? YEAR0 : null;
  const channels = json(channelsPath);
  const route = saleRoute(channels);
  if (YEAR && route.first === 'direct') fail('1년 구성은 홈페이지 결제 상품이 아직 없어 크몽이 먼저일 때만 지어요');

  /* 1. 바탕을 임시 폴더에 지어 그대로 쓸 것을 가져온다 */
  const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-ai-book-base-'));
  process.on('exit', () => fs.rmSync(TMP, { recursive: true, force: true }));
  const BASE = path.join(TMP, 'ai', 'book');
  const r = spawnSync(process.execPath, [path.join(HERE, 'build-base.mjs')], { encoding: 'utf8', env: { ...process.env, SYNK_CHANNELS_FILE: channelsPath, SYNK_BOOK_BASE_OUT: TMP } });
  if (r.status !== 0) fail(`바탕 빌드가 멈췄어요\n${r.stderr || r.stdout}`);
  fs.rmSync(OUT, { recursive: true, force: true });
  fs.cpSync(BASE, OUT, { recursive: true });

  const put = (rel, data) => { const p = path.join(OUT, rel); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, data); };
  const peekData = json(path.join(KO, 'peek.json'));
  const pics = [...(YEAR ? [YEAR.pic.wide, YEAR.pic.tall] : ['hero-wide.webp', 'hero-tall.webp']), 'synk-master-dark.svg', ...peekData.spreads.flat().map((p) => `pages/${p}.webp`), ...Object.values(peekData.pages).flatMap((p) => p.blocks.filter((b) => b.t === 'fig').map((b) => b.src))];
  for (const f of pics) put(f, fs.readFileSync(path.join(KO, f)));
  put('book-ko.mjs', fs.readFileSync(path.join(KO, 'book-ko.mjs')));

  const used = new Set();
  const asset = (rel) => {
    const p = path.join(OUT, rel);
    if (!fs.existsSync(p)) fail(`없는 파일을 불러요: ${rel}`);
    used.add(rel);
    return `${rel}?v=${createHash('sha256').update(fs.readFileSync(p)).digest('hex').slice(0, 10)}`;
  };

  /* 2. 스타일: 새 화면 + book.css의 결제 시트 부분 */
  const bookCss = fs.readFileSync(path.join(HERE, 'src', 'book.css'), 'utf8').replace(/\r\n/g, '\n');
  const from = bookCss.indexOf('/* ===== 클릭 즉시 결제 시트'), to = bookCss.indexOf('/* ===== 좁은 화면 =====');
  if (from < 0 || to < from) fail('book.css에서 결제 시트 부분을 찾지 못했어요');
  const storeLink = bookCss.split('\n').filter((l) => /^(\.b-store-link\{|@media \(hover: hover\)\{\.b-store-link|\.b-store-arr\{)/.test(l)).join('\n');
  const pageCss = fs.readFileSync(path.join(KO, 'page.css'), 'utf8').replace(/\r\n/g, '\n');
  const at = pageCss.indexOf('/* 결제 시트는 검은 판 위에 있어');
  if (at < 0) fail('page.css에서 결제 시트를 끼울 자리를 찾지 못했어요');
  const css = [pageCss.slice(0, at), storeLink, bookCss.slice(from, to), pageCss.slice(at)].join('\n')
    .replace(/\/\*[\s\S]*?\*\/\n?/g, '').replace(/\n{2,}/g, '\n')
    .replace(/url\('(fonts\/[^']+)'\)/g, (m, f) => `url('${asset(f)}')`);
  put('page.css', css);

  /* 3. 화면 */
  const oldHtml = fs.readFileSync(path.join(BASE, 'index.html'), 'utf8');
  const oldSheet = (oldHtml.match(/<div class="sheet-scrim"[\s\S]*<\/aside>/) || [])[0];
  if (!oldSheet) fail('바탕에서 결제 시트를 찾지 못했어요');
  const sheet = YEAR ? receiptOnly(oldSheet) : oldSheet;
  const files = kitFiles();
  if (files.length !== 11) fail(`작업 폴더 파일이 ${files.length}개예요(11개여야 함)`);
  const html = renderPage({
    T, UI, SALE, PLANS, kind, FAQ_DIRECT, peekData, channels, asset, sheet,
    tocData: json(path.join(KO, 'toc.json')), notes: json(path.join(MANUAL, 'data', 'patchnotes.json')), kitFiles: files,
    jsonld: jsonLd({ UI, SALE, PLANS, kind, channels, description: T.meta_desc }), title: TITLE, description: T.meta_desc, YEAR, preview: Boolean(table),
  });
  put('index.html', html);

  /* 4. 새 판이 쓰지 않는 옛 파일은 빼되 영어와 몽골어 쪽이 쓰는 것은 남긴다 */
  const still = new Set(['index.html', 'page.css', 'book-ko.mjs', ...used]);
  for (const d of ['en', 'mn']) for (const m of fs.readFileSync(path.join(OUT, d, 'index.html'), 'utf8').matchAll(/(?:href|src)="\.\.\/([^"?#]+)/g)) still.add(m[1]);
  for (const m of fs.readFileSync(path.join(OUT, 'book.css'), 'utf8').matchAll(/url\('([^'?]+)/g)) still.add(m[1]);
  for (const f of ['copy.mjs', 'copy_en.mjs', 'copy_mn.mjs']) still.add(f);
  for (const e of fs.readdirSync(OUT, { recursive: true, withFileTypes: true })) {
    if (!e.isFile()) continue;
    const rel = path.relative(OUT, path.join(e.parentPath ?? e.path, e.name)).split(path.sep).join('/');
    if (!still.has(rel) && !/^(en|mn)\//.test(rel) && !/OFL\.txt$/.test(rel)) fs.rmSync(path.join(OUT, rel));
  }

  /* 5. 스스로 검사 */
  if (/undefined|\[object Object\]|NaN|\{(최저|차액|합계|주값)\}/.test(html.replace(/<script[\s\S]*?<\/script>/g, ''))) fail('화면에 빈 값이 글자로 남았어요');
  for (const m of html.matchAll(/(?:href|src|srcset)="(?!https?:|mailto:|#|\/)([^"?#]+)[^"]*"/g)) if (!m[1].endsWith('/') && !fs.existsSync(path.join(OUT, m[1]))) fail(`없는 파일을 불러요: ${m[1]}`);
  for (const m of html.matchAll(/(?:href="#|aria-controls="|aria-labelledby=")([\w-]+)"/g)) if (!html.includes(`id="${m[1]}"`)) fail(`없는 자리를 가리켜요: #${m[1]}`);
  if (Object.keys(peekData.pages).some((p) => p >= 80)) fail('부록 쪽은 미리보기에 실을 수 없어요(독자 코드가 있음)');
  const size = fs.readdirSync(OUT, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).reduce((n, e) => n + fs.statSync(path.join(e.parentPath ?? e.path, e.name)).size, 0);
  console.log(`지음: ${path.relative(process.cwd(), OUT) || OUT} (${(size / 1048576).toFixed(1)}MB) · 먼저 사는 곳 ${route.first === 'direct' ? '홈페이지' : '크몽'} · 출시 값 ${SALE.release} · 미리보기 ${peekData.spreads.flat().length}쪽 · 작업 폴더 ${files.length}개`);
  if (route.first === 'direct' && SALE.release !== 'now') console.log('[주의] 홈페이지 결제는 열렸는데 출시 값은 사전예약입니다. 받는 법 질문의 답은 판매 중 글로 나갑니다.');
}
