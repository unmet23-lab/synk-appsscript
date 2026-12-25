// SYNK 1호 도서 상점의 바탕 빌드: 결제 시트, 문구 파일, 서체, 영어와 몽골어 쪽을 짓는다. 공개하는 것은 build.mjs가 짓는 dist/다.
//   여기서 나오는 한국어 쪽은 12월 19일까지 쓰던 옛 판이라 공개하지 않는다. build.mjs가 결제 시트만 가져다 새 한국어 쪽에 넣는다.
//   혼자 부르면 dist-base/에, build.mjs가 부르면 SYNK_BOOK_BASE_OUT으로 준 임시 폴더에 짓는다.
//   src/ → dist-base/ai/book/ — 한 틀(src/index.html)로 세 언어판을 한 번에 짓는다.
//     dist/ai/book/index.html     한국어판(ko)  synk.im/ai/book/
//     dist/ai/book/en/index.html  영문판(en)    synk.im/ai/book/en/
//     dist/ai/book/mn/index.html  몽골어판(mn)  synk.im/ai/book/mn/
//   1) index.html의 {{COPY.…}} · {{UI.…}} · {{LOCALE.…}} 자리를 그 언어판 문구(copy.mjs · copy_en.mjs · copy_mn.mjs)로 채운다.
//      문구의 정본은 문구 파일 하나다. 빌드는 글자를 바꾸지 않고 이스케이프와 KEEP 묶음(&nbsp;)만 한다.
//   2) 정본 서체(docs/브랜드_폰트)를 fonts/로 복사하고 OFL 사용권 글도 같이 둔다. 바깥 CDN은 부르지 않는다.
//   3) 자산(서체 · 그림 · book.css · book.mjs · 문구 파일)은 dist/ai/book/에 한 벌만 두고, en · mn은 ../로 같은 파일을 쓴다.
//      모든 자산 주소에 ?v=<내용 지문>을 붙인다(book.mjs가 부르는 copy*.mjs까지).
//   4) 지은 뒤 스스로 검사한다: 빈 자리 · 깨진 주소 · 지문 불일치 · 바깥 서체 · 원본 경로가 남으면 실패.
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const SRC = path.join(HERE, 'src');
const DIST = process.env.SYNK_BOOK_BASE_OUT ? path.resolve(process.env.SYNK_BOOK_BASE_OUT) : path.join(HERE, 'dist-base');
const OUT = path.join(DIST, 'ai', 'book');
const FONTS = path.join(REPO, 'docs', '브랜드_폰트');
const DEFAULT_CHANNELS = path.join(REPO, 'experiences', 'synk-ai-manual', 'src', 'data', 'channels.json');

const escHtml = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/**
 * 판매처 단일 원장(channels.json)에서 이 언어판의 승인된 외부 판매처(externalMarket && status === 'approved')만 추린다.
 * 승인 항목의 주소가 https://가 아니거나 이름·id가 비어 있으면 fail-closed로 오류를 던진다.
 */
export function approvedExternalStores(channelsData, lang) {
  if (!channelsData || typeof channelsData !== 'object' || channelsData.version !== 1 || !Array.isArray(channelsData.channels)) {
    throw new Error('channels.json 형식이 올바르지 않습니다(version 1, channels 배열 필요)');
  }
  const items = [];
  for (const c of channelsData.channels) {
    if (!c || c.externalMarket !== true || c.status !== 'approved' || c.lang !== lang) continue;
    if (typeof c.id !== 'string' || !c.id.trim()) throw new Error('승인된 외부 판매처에 id가 없습니다');
    if (typeof c.label !== 'string' || !c.label.trim()) throw new Error(`승인된 외부 판매처(${c.id})에 label이 없습니다`);
    let u;
    try { u = new URL(String(c.url || '')); } catch { u = null; }
    if (!u || u.protocol !== 'https:') throw new Error(`승인된 외부 판매처(${c.id})의 주소는 https://여야 합니다: ${c.url}`);
    items.push({ id: c.id.trim(), label: c.label.trim(), url: u.href });
  }
  return items;
}

/**
 * 승인된 외부 판매처 블록 HTML을 만든다. variant: 'footer'(하단 안내 포함) | 'hero'(첫 화면 한 줄 바로 구매) | 'sheet'(결제 시트 안 즉시 구매).
 * 승인 항목이 없으면 빈 문자열을 돌려준다.
 */
export function buildExternalStoresHtml(channelsData, lang, ui, variant = 'footer') {
  const items = approvedExternalStores(channelsData, lang);
  if (!items.length) return '';
  // 판매처마다 받는 것이 다르면(킨들판에는 PDF가 없다) 단추 곁에서 바로 밝힌다. 글이 없는 언어는 전과 같다
  const note = typeof ui?.storesNote === 'string' ? ui.storesNote.trim() : '';
  const links = items.map((c) => `<a class="b-store-link" data-qa="store-link" data-store="${escHtml(c.id)}" href="${escHtml(c.url)}" target="_blank" rel="noopener noreferrer"><span>${escHtml(c.label)}</span><span class="b-store-arr" aria-hidden="true">↗</span></a>`).join('');
  if (variant === 'hero') {
    const label = typeof ui?.storesHeroLabel === 'string' && ui.storesHeroLabel.trim() ? ui.storesHeroLabel.trim() : ui?.storesLabel;
    if (typeof label !== 'string' || !label.trim()) throw new Error(`UI.storesHeroLabel이 없습니다(${lang})`);
    return `<div class="b-hero-stores" data-qa="hero-stores"><span class="b-hero-stores-lab">${escHtml(label)}</span>${links}</div>${note ? `\n      <p class="b-stores-hint" data-qa="hero-stores-note">${escHtml(note)}</p>` : ''}`;
  }
  if (variant === 'sheet') {
    const label = typeof ui?.storesSheetLabel === 'string' && ui.storesSheetLabel.trim() ? ui.storesSheetLabel.trim() : ui?.storesLabel;
    if (typeof label !== 'string' || !label.trim()) throw new Error(`UI.storesSheetLabel이 없습니다(${lang})`);
    return `<div class="ck-stores" data-qa="sheet-stores">\n        <p class="ck-stores-lab">${escHtml(label)}</p>\n        <div class="ck-stores-links">${links}</div>${note ? `\n        <p class="ck-fine">${escHtml(note)}</p>` : ''}\n      </div>`;
  }
  if (!ui || typeof ui.storesLabel !== 'string' || !ui.storesLabel.trim()) throw new Error(`UI.storesLabel이 없습니다(${lang})`);
  const hint = [note, typeof ui.storesHint === 'string' ? ui.storesHint.trim() : ''].filter(Boolean).map((t) => `\n          <p class="b-stores-hint">${escHtml(t)}</p>`).join('');
  return `<div class="b-stores" data-qa="external-stores">\n          <p class="b-stores-lab">${escHtml(ui.storesLabel)}</p>\n          <div class="b-stores-links">${links}</div>${hint}\n        </div>`;
}

/**
 * 언어판 하나의 구조화 데이터(Organization #org + Book + 요금제별 Offer)를 만든다. 이름 · 설명 · 가격은 문구 파일 값 그대로 쓴다.
 * 줄을 나눠 적는다: 한 줄로 이으면 닫는 중괄호가 겹쳐 「채우지 않은 자리」 검사에 걸린다. `<`는 이스케이프해 script가 일찍 닫히지 않는다.
 */
export function buildBookJsonLd({ COPY, UI, LOCALE }) {
  const org = { '@id': 'https://synk.im/#org' };
  const data = {
    '@context': 'https://schema.org',
    '@graph': [
      { '@type': 'Organization', ...org, name: 'SYNK', url: 'https://synk.im/', logo: 'https://synk.im/assets/v13/img/synk-master-dark.svg' },
      {
        '@type': 'Book',
        '@id': `${LOCALE.canonical}#book`,
        name: `${COPY.titleA} ${COPY.titleB}`,
        description: UI.description,
        url: LOCALE.canonical,
        image: 'https://synk.im/assets/v13/og/ai-book.jpg?v=5f6767bd97',
        inLanguage: LOCALE.lang,
        bookFormat: 'https://schema.org/EBook',
        author: { '@type': 'Person', '@id': 'https://synk.im/#founder', name: LOCALE.lang === 'ko' ? '양유호' : 'Yuho Yang' },
        publisher: org,
        offers: COPY.plans.map((p) => ({ '@type': 'Offer', sku: p.productId, name: p.name, price: String(p.price), priceCurrency: LOCALE.currency, url: LOCALE.canonical, seller: org })),
      },
    ],
  };
  return `<script type="application/ld+json">\n${JSON.stringify(data, null, 1).replace(/</g, '\\u003c')}\n</script>`;
}

/** 지은 HTML의 로컬 주소(href · src 중 바깥 · 메일 · 데이터 · # · / 로 시작하지 않는 것)를 가른다.
 *  - 폴더 주소(…/로 끝남)는 언어 전환 같은 <a href>에서만 받는다(links).
 *  - <img src> · <script src> · <link href> 같은 자산 태그가 폴더 주소(src="./" 등)를 가리키면 errors에 넣는다(디렉터리 자산 금지).
 *  - 나머지는 assets(지문 · 실제 파일 검사 대상). 빌드는 errors가 하나라도 있으면 실패한다. */
export function classifyLocalRefs(html) {
  const out = { links: [], assets: [], errors: [] };
  html = String(html);
  for (const m of html.matchAll(/\b(href|src)="(?!https?:|mailto:|data:|#|\/)([^"]*)"/g)) {
    const lt = html.lastIndexOf('<', m.index);
    const tag = (lt >= 0 ? (html.slice(lt).match(/^<([a-zA-Z][\w-]*)/) || [])[1] || '' : '').toLowerCase();
    const ref = { tag, attr: m[1], ref: m[2] };
    const file = ref.ref.split(/[?#]/)[0];
    const dir = file === '' || file.endsWith('/') || /^\.{1,2}$/.test(file);
    if (dir) {
      if (tag === 'a' && ref.attr === 'href') out.links.push(ref);
      else out.errors.push(`디렉터리 자산 금지: <${tag || '?'} ${ref.attr}="${ref.ref}">`);
      continue;
    }
    out.assets.push(ref);
  }
  return out;
}

const IS_MAIN = Boolean(process.argv[1]) && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (IS_MAIN) {
  const B = await import(pathToFileURL(path.join(SRC, 'book.mjs')).href);

  const fail = (msg) => { console.error(`[빌드 실패] ${msg}`); process.exit(1); };
  const hash = (buf) => createHash('sha256').update(buf).digest('hex').slice(0, 10);
  const read = (p) => fs.readFileSync(p, 'utf8');
  const write = (rel, data) => { const p = path.join(OUT, rel); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, data); return p; };
  const v = (rel) => hash(fs.readFileSync(path.join(OUT, rel)));
  const posix = (p) => p.split(path.sep).join('/');

  // 언어판: [폴더(dist/ai/book/ 아래), 문구 파일, og:locale]. 순서대로 nav에 KR · EN · MN.
  const LOCALES = [
    { dir: '', file: 'copy.mjs', label: 'KR', og: 'ko_KR' },
    { dir: 'en', file: 'copy_en.mjs', label: 'EN', og: 'en_US' },
    { dir: 'mn', file: 'copy_mn.mjs', label: 'MN', og: 'mn_MN' },
  ];
  for (const L of LOCALES) {
    const pack = await import(pathToFileURL(path.join(SRC, L.file)).href);
    if (!pack.COPY || !pack.UI || !pack.LOCALE) fail(`${L.file}에 COPY · UI · LOCALE이 모두 있어야 해요`);
    L.pack = pack;
    L.lang = pack.LOCALE.lang;
    if ((L.dir || 'ko') !== L.lang) fail(`${L.file}의 LOCALE.lang(${L.lang})이 폴더(${L.dir || '맨 위'})와 맞지 않아요`);
    if (L.dir && B.LOCALE_PACKS[L.lang] !== `./${L.file}`) fail(`book.mjs LOCALE_PACKS.${L.lang}가 './${L.file}'가 아니에요`);
  }

  // 정본 서체 → fonts/. [원본(브랜드_폰트 기준), 나갈 이름]
  const FONT_FILES = [
    ['SUIT/SUIT-Variable.woff2', 'SUIT-Variable.woff2'],
    ['플랫폼_웹/InterTight-Regular.woff2', 'InterTight-Regular.woff2'],
    ['플랫폼_웹/InterTight-SemiBold.woff2', 'InterTight-SemiBold.woff2'],
    ['플랫폼_웹/DMMono-Medium.woff2', 'DMMono-Medium.woff2'],
    ['InterTight/InterTight-Variable.woff2', 'InterTight-Variable.woff2'],
  ];
  const LICENSES = [
    ['SUIT/LICENSE_OFL.txt', 'SUIT-OFL.txt'],
    ['InterTight/OFL.txt', 'InterTight-OFL.txt'],
    ['DM_Mono/OFL.txt', 'DMMono-OFL.txt'],
  ];
  // 언어판마다 미리 받을 본문 서체(한국어 SUIT, 영문 · 몽골어 Inter Tight 가변)
  const PRELOAD = { ko: 'SUIT-Variable.woff2', en: 'InterTight-Variable.woff2', mn: 'InterTight-Variable.woff2' };
  // 언어판 표지는 LOCALE.coverAsset(그 페이지 기준 상대 경로) → dist/ai/book/assets/<이름>
  const coverOf = (L) => posix(path.normalize(path.join(L.dir, L.pack.LOCALE.coverAsset)));
  const ASSETS = [...new Set(LOCALES.map(coverOf))];
  for (const a of ASSETS) if (!/^assets\/[\w.-]+\.webp$/.test(a)) fail(`표지 주소가 공용 assets/ 밖을 가리켜요: ${a}`);

  /* ---------- 0. 비우기 ---------- */
  fs.rmSync(DIST, { recursive: true, force: true });
  fs.mkdirSync(OUT, { recursive: true });

  /* ---------- 1. 서체 · 그림 ---------- */
  for (const [from, to] of [...FONT_FILES, ...LICENSES]) {
    const src = path.join(FONTS, from);
    if (!fs.existsSync(src)) fail(`정본 서체가 없어요: docs/브랜드_폰트/${from}`);
    write(`fonts/${to}`, fs.readFileSync(src));
  }
  const BRAND_ASSETS = ['assets/brand/synk-master-white.svg', 'assets/brand/favicon.svg'];
  for (const rel of [...ASSETS, ...BRAND_ASSETS]) {
    const src = path.join(SRC, rel);
    if (!fs.existsSync(src)) fail(`그림이 없어요: src/${rel}`);
    write(rel, fs.readFileSync(src));
  }

  /* ---------- 2. CSS: 정본 상대 경로 → fonts/<이름>?v= (book.css는 dist/ai/book/에 하나, 세 언어판 공용) ---------- */
  let css = read(path.join(SRC, 'book.css')).replace(/\/\*[\s\S]*?\*\/\r?\n?/g, ''); // 원본용 주석은 내보내지 않는다
  const fontOut = (url) => {
    const hit = FONT_FILES.find(([from]) => url.endsWith(`docs/브랜드_폰트/${from}`));
    if (!hit) fail(`book.css가 모르는 서체를 불러요: ${url}`);
    return `fonts/${hit[1]}?v=${v(`fonts/${hit[1]}`)}`;
  };
  css = css.replace(/url\(\s*(['"]?)([^'")]+)\1\s*\)/g, (m, q, url) => (/^data:/.test(url) ? m : `url('${fontOut(url)}')`));
  write('book.css', css);

  /* ---------- 3. 스크립트: copy*.mjs(바이트 그대로) → book.mjs(가 부르는 문구 파일에 지문) ---------- */
  for (const L of LOCALES) write(L.file, fs.readFileSync(path.join(SRC, L.file)));
  let js = read(path.join(SRC, 'book.mjs'));
  if (!js.includes("from './copy.mjs'")) fail("book.mjs가 './copy.mjs'를 부르지 않아요");
  js = js.replace("from './copy.mjs'", `from './copy.mjs?v=${v('copy.mjs')}'`);
  for (const L of LOCALES.filter((x) => x.dir)) {
    const lit = `'./${L.file}'`;
    if (js.split(lit).length !== 2) fail(`book.mjs에 ${lit}가 꼭 한 번 있어야 해요`);
    js = js.replace(lit, `'./${L.file}?v=${v(L.file)}'`);
  }
  write('book.mjs', js);

  /* ---------- 4. HTML: 언어판마다 문구 채우기 → 주소에 지문 ---------- */
  const channelsPath = process.env.SYNK_CHANNELS_FILE ? path.resolve(process.env.SYNK_CHANNELS_FILE) : DEFAULT_CHANNELS;
  if (!fs.existsSync(channelsPath)) fail(`판매처 원장이 없어요: ${channelsPath}`);
  let channelsData;
  try { channelsData = JSON.parse(read(channelsPath)); } catch (err) { fail(`판매처 원장 JSON 오류: ${err.message}`); }
  const template = read(path.join(SRC, 'index.html')).replace(/<!--[\s\S]*?-->\r?\n?/g, ''); // 원본용 주석은 내보내지 않는다
  const lookup = (root, dotted) => dotted.split('.').reduce((o, k) => (o == null ? undefined : o[k]), root);
  /** 이 언어판에서 다른 언어판으로 가는 상대 주소(로컬 미리보기 · synk.im 모두 같은 꼴) */
  const langHref = (from, to) => (from.lang === to.lang ? './' : from.dir ? (to.dir ? `../${to.dir}/` : '../') : `${to.dir}/`);

  function renderPage(L) {
    const { COPY, UI, LOCALE } = L.pack;
    B.useLocale(L.pack);
    const up = L.dir ? '../' : '';
    const button = (cls, qa, list, current) => list.map((m) => `<button type="button" class="${cls}" data-qa="${qa}" data-v="${B.esc(m.v)}" aria-pressed="${m.v === current}">${B.rich(m.name)}</button>`).join('\n          ');
    const sp = B.split(COPY.plans[0].price);
    let heroStores = '';
    let externalStores = '';
    let sheetStores = '';
    try {
      heroStores = buildExternalStoresHtml(channelsData, L.lang, UI, 'hero');
      externalStores = buildExternalStoresHtml(channelsData, L.lang, UI, 'footer');
      sheetStores = buildExternalStoresHtml(channelsData, L.lang, UI, 'sheet');
    } catch (err) { fail(err.message); }
    const blocks = {
      LANGNAV: `<nav class="b-lang" aria-label="Language" data-qa="lang">${LOCALES.map((T) => `<a href="${langHref(L, T)}" lang="${T.lang}" hreflang="${T.lang}" data-qa="lang-${T.lang}"${T.lang === L.lang ? ' aria-current="page"' : ''}>${T.label}</a>`).join('')}</nav>`,
      METHODS: button('ck-m', 'method', COPY.methods, COPY.methods[0].v),
      METHOD_COUNT: String(COPY.methods.length),
      PROOFS: button('ck-pf', 'proof', COPY.proofs, LOCALE.showProof ? COPY.proofs[0].v : 'none'),
      PROOF_HIDDEN: LOCALE.showProof ? '' : ' hidden',
      TAXROWS: LOCALE.showTaxSplit
        ? `<div class="ck-sum-tax"><dt>${B.rich(UI.supply)}</dt><dd class="num" data-qa="supply">${B.esc(B.formatPrice(sp.supply))}</dd></div>\n        <div class="ck-sum-tax"><dt>${B.rich(UI.vat)}</dt><dd class="num" data-qa="vat">${B.esc(B.formatPrice(sp.vat))}</dd></div>`
        : '',
      HERO_STORES: heroStores,
      EXTERNAL_STORES: externalStores,
      SHEET_STORES: sheetStores,
      SUPPORT: B.rich(COPY.footSupportLabel || '문의'),
      OG_LOCALE: L.og,
      JSONLD: buildBookJsonLd(L.pack),
      PAYLABEL: B.esc(B.payLabel(COPY.plans[0].price, B.MODES.preorder)),
    };
    if (COPY.methods.length < 1 || COPY.proofs.length < 1) fail(`${L.file}: 결제 수단 · 증빙이 비었어요`);
    let page = template.replace(/\{\{(COPY|UI|LOCALE)\.([\w.]+)(?:\|(\w+)(?:=([^}]*))?)?\}\}/g, (m, ns, key, filter, arg) => {
      const val = lookup(ns === 'COPY' ? COPY : ns === 'UI' ? UI : LOCALE, key);
      if (typeof val !== 'string') fail(`${L.file} 문구가 없어요: ${m}`);
      let out = B.rich(val);
      const word = arg ?? (filter === 'em' ? LOCALE.titleEm : filter === 'br' ? LOCALE.promiseBr : undefined);
      if (filter === 'em') { if (!word || !val.includes(word)) fail(`${L.file} ${m}: '${word}'가 문구에 없어요`); out = out.replace(B.rich(word), `<em>${B.rich(word)}</em>`); }
      else if (filter === 'br') { if (!word || !val.includes(word)) fail(`${L.file} ${m}: '${word}'가 문구에 없어요`); out = out.replace(B.rich(word), `${B.rich(word)}<span class="b-br"></span>`); }
      else if (filter === 'save') { const i = val.indexOf(' ('); if (i > 0) out = `${B.rich(val.slice(0, i))} <span class="ck-opt-save">${B.rich(val.slice(i + 1))}</span>`; }
      else if (filter) fail(`모르는 거르개: ${m}`);
      return out;
    });
    page = page.replace(/\{\{([A-Z_]+)\}\}/g, (m, k) => (k in blocks ? blocks[k] : fail(`모르는 자리: ${m}`)));
    const cover = coverOf(L);
    const preload = PRELOAD[L.lang] || fail(`미리 받을 서체가 정해지지 않은 언어: ${L.lang}`);
    const swap = (from, to) => { if (!page.includes(from)) fail(`${L.file}: 틀에 ${from}가 없어요`); page = page.replaceAll(from, to); };
    swap('href="../../../docs/브랜드_폰트/SUIT/SUIT-Variable.woff2"', `href="${up}fonts/${preload}?v=${v(`fonts/${preload}`)}"`);
    swap('href="book.css"', `href="${up}book.css?v=${v('book.css')}"`);
    swap('src="book.mjs"', `src="${up}book.mjs?v=${v('book.mjs')}"`);
    swap('src="assets/book_obsidian.webp"', `src="${up}${cover}?v=${v(cover)}"`);
    swap('src="assets/brand/synk-master-white.svg"', `src="${up}assets/brand/synk-master-white.svg?v=${v('assets/brand/synk-master-white.svg')}"`);
    swap('href="assets/brand/favicon.svg"', `href="${up}assets/brand/favicon.svg?v=${v('assets/brand/favicon.svg')}"`);
    return page;
  }
  for (const L of LOCALES) write(path.join(L.dir, 'index.html'), renderPage(L));
  B.useLocale(LOCALES[0].pack);

  /* ---------- 5. 스스로 검사 ---------- */
  const builtCss = read(path.join(OUT, 'book.css'));
  const builtJs = read(path.join(OUT, 'book.mjs'));
  if (/\.\.\/|docs\/브랜드_폰트/.test(builtCss)) fail('book.css에 원본 경로(../ 또는 docs/브랜드_폰트)가 남았어요');
  if (/fonts\.googleapis|cdn\.jsdelivr|sun-typeface|fonts\.gstatic|unpkg|cdnjs/i.test(builtCss)) fail('book.css가 바깥 서체를 불러요');
  for (const [, to] of FONT_FILES) if (!builtCss.includes(`fonts/${to}?v=`)) fail(`book.css가 ${to}를 싣지 않아요`);
  /** 지문 주소 하나를 검사: 기준 폴더(baseRel) 기준으로 dist/ai/book/ 안의 실제 파일이고, ?v=가 내용과 같아야 한다. */
  const checkRef = (where, baseRel, r) => {
    const [file, query] = r.split('?');
    const abs = path.resolve(OUT, baseRel, file);
    const rel = posix(path.relative(OUT, abs));
    if (rel.startsWith('..') || path.isAbsolute(rel)) fail(`${where}: dist/ai/book/ 밖을 가리켜요: ${r}`);
    if (!fs.existsSync(abs) || !fs.statSync(abs).isFile()) fail(`${where}: 없는 파일을 불러요: ${r}`);
    if (query !== `v=${v(rel)}`) fail(`${where}: 지문이 내용과 달라요: ${r} (내용 ${v(rel)})`);
    return rel;
  };
  let refCount = 0;
  for (const r of [...builtCss.matchAll(/url\('([^']+)'\)/g)].map((m) => m[1])) { checkRef('book.css', '', r); refCount++; }
  const jsRefs = [...builtJs.matchAll(/from '\.\/([^']+)'/g), ...builtJs.matchAll(/'\.\/(copy_\w+\.mjs[^']*)'/g)].map((m) => m[1]);
  if (jsRefs.length !== LOCALES.length) fail(`book.mjs가 부르는 문구 파일이 ${jsRefs.length}개예요(${LOCALES.length}개여야 함)`);
  for (const r of jsRefs) { checkRef('book.mjs', '', r); refCount++; }

  for (const L of LOCALES) {
    const where = `${L.dir ? `${L.dir}/` : ''}index.html`;
    const html = read(path.join(OUT, L.dir, 'index.html'));
    if (/\{\{|\}\}/.test(html)) fail(`${where}에 채우지 않은 {{자리}}가 남았어요`);
    try {
      const book = JSON.parse((html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/) || [, ''])[1])['@graph'].find((n) => n['@type'] === 'Book');
      if (book.inLanguage !== L.lang || book.url !== L.pack.LOCALE.canonical || book.offers.length !== L.pack.COPY.plans.length) fail(`${where}: Book JSON-LD가 언어판과 맞지 않아요`);
      // 판매 항목마다 상품 번호 · 양수 가격 · 3자리 통화가 모두 있어야 한다("undefined" 글자로 새지 않게)
      book.offers.forEach((o, i) => {
        const bad = [];
        if (typeof o?.sku !== 'string' || !o.sku.trim() || o.sku === 'undefined') bad.push(`sku ${JSON.stringify(o?.sku)}`);
        if (typeof o?.price !== 'string' || !/^\d+$/.test(o.price) || Number(o.price) <= 0) bad.push(`price ${JSON.stringify(o?.price)}`);
        if (typeof o?.priceCurrency !== 'string' || !/^[A-Z]{3}$/.test(o.priceCurrency)) bad.push(`priceCurrency ${JSON.stringify(o?.priceCurrency)}`);
        if (bad.length) fail(`${where}: Book JSON-LD offers ${i + 1}번째가 비었거나 틀렸어요(${bad.join(', ')})`);
      });
    } catch (err) { fail(`${where}: JSON-LD를 읽지 못해요: ${err.message}`); }
    if (/docs\/브랜드_폰트/.test(html)) fail(`${where}에 원본 서체 경로가 남았어요`);
    if (/fonts\.googleapis|cdn\.jsdelivr|sun-typeface|fonts\.gstatic|unpkg|cdnjs/i.test(html)) fail(`${where}가 바깥 CDN을 불러요`);
    if (!html.includes(`<html lang="${L.lang}">`)) fail(`${where}: <html lang="${L.lang}">이 아니에요`);
    // 자산 주소(href · src 중 바깥 · 메일 · 데이터 · # · / 로 시작하지 않는 것). 폴더 주소(…/)는 <a href> 언어 전환 링크만 지문 없이 받고,
    // 자산 태그(<img src> · <script src> · <link href> …)가 폴더 주소를 가리키면 바로 실패한다(디렉터리 자산 금지).
    const refs = classifyLocalRefs(html);
    if (refs.errors.length) fail(`${where}: ${refs.errors.join(' · ')}`);
    for (const { ref: r } of refs.links) {
      const dirAbs = path.resolve(OUT, L.dir, r.split(/[?#]/)[0]);
      const rel = posix(path.relative(OUT, dirAbs));
      if (rel.startsWith('..') || !fs.existsSync(path.join(dirAbs, 'index.html'))) fail(`${where}: 언어 전환 링크가 없는 페이지를 가리켜요: ${r}`);
    }
    for (const { ref: r } of refs.assets) {
      if (!/\?v=[0-9a-f]{10}$/.test(r)) fail(`${where}: 지문 없는 자산 주소: ${r}`);
      if (!L.dir && r.startsWith('../')) fail(`${where}: 한국어판에 ../ 주소가 남았어요: ${r}`);
      if (L.dir && !r.startsWith('../')) fail(`${where}: 공용 자산은 ../로 불러야 해요(언어판 폴더에 자산을 두지 않음): ${r}`);
      checkRef(where, L.dir, r);
      refCount++;
    }
    const nav = [...html.matchAll(/<a href="([^"]+)" lang="(\w+)"[^>]*data-qa="lang-\w+"/g)].map((m) => [m[2], m[1]]);
    if (nav.length !== LOCALES.length) fail(`${where}: 언어 전환 링크가 ${nav.length}개예요`);
    const cur = [...html.matchAll(/data-qa="lang-(\w+)" aria-current="page"/g)].map((m) => m[1]);
    if (cur.join() !== L.lang) fail(`${where}: 지금 언어 표시(aria-current)가 ${cur.join() || '없음'}이에요`);
    const methods = (html.match(/data-qa="method"/g) || []).length;
    if (methods !== L.pack.COPY.methods.length) fail(`${where}: 결제 수단 단추 ${methods}개(문구 ${L.pack.COPY.methods.length}개)`);
  }
  // 언어판 폴더에는 index.html만 둔다(자산은 맨 위 한 벌)
  for (const L of LOCALES.filter((x) => x.dir)) {
    const extra = fs.readdirSync(path.join(OUT, L.dir)).filter((n) => n !== 'index.html');
    if (extra.length) fail(`${L.dir}/에 index.html 말고 다른 파일이 있어요: ${extra.join(', ')}`);
  }

  const files = [];
  const walk = (dir) => { for (const n of fs.readdirSync(dir)) { const p = path.join(dir, n); if (fs.statSync(p).isDirectory()) walk(p); else files.push(posix(path.relative(OUT, p))); } };
  walk(OUT);
  const kb = Math.round(files.reduce((s, f) => s + fs.statSync(path.join(OUT, f)).size, 0) / 1024);
  console.log(`지음: ${posix(path.relative(REPO, OUT))}/ — 언어판 ${LOCALES.map((L) => L.lang).join(' · ')}, 파일 ${files.length}개 ${kb}KB, 자산 지문 ${refCount}곳 확인`);
  for (const f of files.sort()) console.log(`  ${f}`);
}
