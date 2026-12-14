'use strict';
// 명함 시안 원고(cards.html)를 600dpi PNG, 시안별 PDF, 재단선 확인 그림, 블렌더용 높이 지도로 굽고
// 글 크기, 안전선, 겹침, 로고 여백, 큰 글자 자리를 재서 check.json으로 남긴다.
//
//   node docs/디자인/명함_시안_20261215/render.cjs                 → 비공개 연락처를 넣어 보관함에 굽는다
//   node docs/디자인/명함_시안_20261215/render.cjs --자리표시 --out <폴더>  → 번호 자리표시로 굽는다(보여 드리는 쪽, 블렌더 재질용)
//   --face A-front 로 한 면만 굽는다.
//
// 비공개 연락처: %USERPROFILE%/Documents/SYNK-보관함/명함/연락처.json ({"phone", "email", "web"}) 또는 SYNK_CARD_CONTACT.
// 휴대폰 번호가 든 결과물은 공개 저장소에 올리지 않는다. 그래서 기본 출력도 보관함이다.
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const http = require('node:http');

const ROOT = path.resolve(__dirname, '..', '..', '..');
const { chromium } = require(path.join(ROOT, 'node_modules', 'playwright'));
const { 화면시험, 닫기 } = require(path.join(ROOT, 'tools', 'lib', '화면시험.cjs'));

const SERVE = path.resolve(__dirname, '..'); // docs/디자인 — 원고가 글꼴과 로고 정본을 상대 경로로 부른다
const PAGE = path.basename(__dirname) + '/cards.html';
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const PLACEHOLDER = process.argv.includes('--자리표시');
const OUT = path.resolve(arg('--out', path.join(os.homedir(), 'Documents', 'SYNK-보관함', '명함_시안_20261215', 'out')));
const ONLY = arg('--face', null);
const CONTACT = process.env.SYNK_CARD_CONTACT || path.join(os.homedir(), 'Documents', 'SYNK-보관함', '명함', '연락처.json');

const FACES = ['A-front', 'A-back', 'B-front', 'B-back', 'C-front-korean', 'C-front-ai', 'C-front-studio', 'C-back'];
const DRAFTS = ['A', 'B', 'C'];
const DPR = 600 / 96; // 600dpi
const TYPES = { '.html': 'text/html; charset=utf-8', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png' };

function serve() {
  return new Promise((ok) => {
    const s = http.createServer((req, res) => {
      try {
        const u = decodeURIComponent(new URL(req.url, 'http://x').pathname);
        const f = path.resolve(SERVE, '.' + u);
        if (!f.startsWith(SERVE + path.sep) || !fs.existsSync(f) || !fs.statSync(f).isFile()) { res.writeHead(404); res.end(); return; }
        res.writeHead(200, { 'content-type': TYPES[path.extname(f).toLowerCase()] || 'application/octet-stream' });
        fs.createReadStream(f).pipe(res);
      } catch { res.writeHead(400); res.end(); }
    });
    s.listen(0, '127.0.0.1', () => ok(s));
  });
}

// 한 면 안에서 잰다. 단위는 작업 크기(도련 포함) 기준 mm.
function measure() {
  const MM = 96 / 25.4;
  const face = document.querySelector('.face.on');
  const fr = face.getBoundingClientRect();
  const W = fr.width / MM, H = fr.height / MM;
  const SAFE = 7, TRIM = 2;
  const mm = (r) => ({ x0: (r.left - fr.left) / MM, y0: (r.top - fr.top) / MM, x1: (r.right - fr.left) / MM, y1: (r.bottom - fr.top) / MM });
  const rnd = (b) => Object.fromEntries(Object.entries(b).map(([k, v]) => [k, Math.round(v * 100) / 100]));
  const issues = [];
  const group = (el) => el.closest('.tag, .copy, .lockup, .stack, .info, .who, .ct') || el;

  const texts = [];
  face.querySelectorAll('*').forEach((el) => {
    if (el.closest('svg')) return;
    if (![...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) return;
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden') return;
    const rg = document.createRange(); rg.selectNodeContents(el);
    const b = mm(rg.getBoundingClientRect());
    const pt = parseFloat(cs.fontSize) * 0.75;
    const t = { text: el.textContent.trim(), pt: Math.round(pt * 100) / 100, family: cs.fontFamily.split(',')[0].replace(/"/g, ''), weight: cs.fontWeight, color: cs.color, b: rnd(b), g: group(el) };
    texts.push(t);
    if (pt < 6 - 0.01) issues.push(['6pt 미만', t.text, t.pt]);
    if (b.x0 < SAFE - 0.05 || b.y0 < SAFE - 0.05 || b.x1 > W - SAFE + 0.05 || b.y1 > H - SAFE + 0.05) issues.push(['안전선 밖', t.text, t.b]);
    if (el.scrollWidth > el.clientWidth + 1 && cs.overflow !== 'visible') issues.push(['가로 넘침', t.text]);
  });
  for (let i = 0; i < texts.length; i++) for (let j = i + 1; j < texts.length; j++) {
    const A = texts[i], B = texts[j];
    if (A.g === B.g) continue;
    const ox = Math.min(A.b.x1, B.b.x1) - Math.max(A.b.x0, B.b.x0), oy = Math.min(A.b.y1, B.b.y1) - Math.max(A.b.y0, B.b.y0);
    if (ox > 0.05 && oy > 0.05) issues.push(['글 겹침', A.text + ' / ' + B.text]);
  }

  // 로고: 정본 SVG의 그림 범위(viewBox 안 실제 그림)로 바꿔 재고, 둘레에 심볼 높이 절반의 여백이 있는지 본다.
  const DRAWN = { symbol: { vb: [0, 0, 240, 240], d: [32, 37.03, 208, 202.97] }, master: { vb: [-16, -22.06, 538.61, 133.74], d: [0, -8.06, 506.61, 97.68] } };
  const logos = [];
  face.querySelectorAll('.logo, .deboss').forEach((el) => {
    const src = el.getAttribute('src') || el.dataset.svg || '';
    const kind = /symbol/.test(src) ? 'symbol' : /master/.test(src) ? 'master' : null;
    if (!kind) return;
    const k = DRAWN[kind], r = mm(el.getBoundingClientRect());
    const sx = (r.x1 - r.x0) / k.vb[2], sy = (r.y1 - r.y0) / k.vb[3];
    const d = { x0: r.x0 + (k.d[0] - k.vb[0]) * sx, y0: r.y0 + (k.d[1] - k.vb[1]) * sy, x1: r.x0 + (k.d[2] - k.vb[0]) * sx, y1: r.y0 + (k.d[3] - k.vb[1]) * sy };
    const h = d.y1 - d.y0, clear = h / 2;
    const ratio = ((d.x1 - d.x0) / h) / ((k.d[2] - k.d[0]) / (k.d[3] - k.d[1]));
    if (Math.abs(ratio - 1) > 0.005) issues.push(['로고 비율 바뀜', kind, ratio]);
    const edge = Math.min(d.x0 - TRIM, d.y0 - TRIM, W - TRIM - d.x1, H - TRIM - d.y1);
    if (edge < clear - 0.01) issues.push(['로고 여백(재단선)', kind, Math.round(edge * 100) / 100, '필요 ' + Math.round(clear * 100) / 100]);
    for (const t of texts) {
      const ox = Math.min(t.b.x1, d.x1 + clear) - Math.max(t.b.x0, d.x0 - clear), oy = Math.min(t.b.y1, d.y1 + clear) - Math.max(t.b.y0, d.y0 - clear);
      if (ox > 0.05 && oy > 0.05) issues.push(['로고 여백(글)', kind, t.text]);
    }
    logos.push({ kind, src: src.split('/').pop(), cls: el.className, drawn: rnd(d), drawnHeight: Math.round(h * 100) / 100, clear: Math.round(clear * 100) / 100, edge: Math.round(edge * 100) / 100 });
  });

  // 큰 synk: 꼬리까지 안전선 안(7~87mm, 아래 47mm)에 있는지, 글자 사이 가장 좁은 틈이 있는지(붙지 않게), 첫 줄 문장과 1mm 넘게 떨어졌는지
  const giant = [...face.querySelectorAll('.giant text')].map((t) => {
    const size = +t.dataset.size, ink = JSON.parse(t.dataset.ink || '{}'), glyphs = JSON.parse(t.dataset.glyphs || '[]');
    for (const q of glyphs) {
      if (q.x0 < SAFE - 0.05 || q.x1 > W - SAFE + 0.05 || q.top < SAFE - 0.05 || q.bottom > H - SAFE + 0.05) issues.push(['큰 글자 안전선 밖', q.ch, q]);
      for (const tx of texts) {
        const ox = Math.min(tx.b.x1, q.x1 + 1) - Math.max(tx.b.x0, q.x0 - 1), oy = Math.min(tx.b.y1, q.bottom + 1) - Math.max(tx.b.y0, q.top - 1);
        if (ox > 0 && oy > 0) issues.push(['큰 글자와 글이 1mm 안', q.ch, tx.text]);
      }
    }
    for (const gp of ink.gapsMm || []) if (gp < 0.3) issues.push(['큰 글자 사이가 붙음', gp]);
    if (glyphs.length !== 4) issues.push(['큰 글자 글자 수', glyphs.length]);
    return { sizeMm: size, sizePt: Math.round(size / 0.3528 * 10) / 10, ink, glyphs };
  });

  const fonts = Object.fromEntries([['SUIT', '800 10px "SUIT"'], ['Inter Tight', '500 10px "Inter Tight"'], ['SYNK Latin', '700 10px "SYNK Latin"']].map(([n, f]) => [n, document.fonts.check(f)]));
  for (const [n, ok] of Object.entries(fonts)) if (!ok) issues.push(['글꼴 안 읽힘', n]);
  const minPt = texts.length ? Math.min(...texts.map((t) => t.pt)) : null;
  const imgs = [...face.querySelectorAll('img')].filter((im) => !im.complete || !im.naturalWidth).map((im) => im.getAttribute('src'));
  for (const s of imgs) issues.push(['그림 안 읽힘', s]);
  return { W: Math.round(W * 100) / 100, H: Math.round(H * 100) / 100, minPt, fonts, issues, texts: texts.map(({ g, ...t }) => t), logos, giant };
}

화면시험({ 분: 8 }, async () => {
  fs.mkdirSync(OUT, { recursive: true });
  let data = {};
  if (!PLACEHOLDER) {
    if (fs.existsSync(CONTACT)) data = JSON.parse(fs.readFileSync(CONTACT, 'utf8'));
    else console.warn('비공개 연락처 파일이 없어 자리표시 번호로 굽는다:', CONTACT);
  }
  const server = await serve();
  const base = `http://127.0.0.1:${server.address().port}/${encodeURI(PAGE)}`;
  const b = await chromium.launch({ channel: 'chrome' });
  const report = { made: new Date().toISOString(), placeholder: PLACEHOLDER || !data.phone, faces: {} };
  try {
    const open = async (query, dpr) => {
      const p = await b.newPage({ viewport: { width: 420, height: 420 }, deviceScaleFactor: dpr });
      p.setDefaultTimeout(30000);
      await p.addInitScript((d) => { window.CARD_DATA = d; }, data);
      await p.goto(`${base}?${query}`, { waitUntil: 'load' });
      await p.evaluate(() => window.cardsReady);
      await p.waitForTimeout(150);
      return p;
    };
    // 면 상자를 소수점 그대로 잘라 찍는다(요소 찍기는 CSS 픽셀을 올림해 바탕이 한 줄 낀다).
    const shot = async (pg, file) => {
      const r = await pg.evaluate(() => { const q = document.querySelector('.face.on').getBoundingClientRect(); return { x: q.left, y: q.top, width: q.width, height: q.height }; });
      await pg.screenshot({ path: file, clip: r });
    };
    for (const face of FACES) {
      if (ONLY && face !== ONLY) continue;
      const p = await open(`face=${face}`, DPR);
      report.faces[face] = await p.evaluate(measure);
      await shot(p, path.join(OUT, `${face}.png`));
      await p.close();
      const g = await open(`face=${face}&guides`, 3);
      await shot(g, path.join(OUT, `${face}-guides.png`));
      await g.close();
      if (face.startsWith('C-front')) {
        const n = await open(`face=${face}&notext`, DPR);
        await shot(n, path.join(OUT, `${face}-notext.png`));
        await n.close();
      }
      if (face === 'A-front') {
        const m = await open(`face=${face}&mask`, DPR);
        await shot(m, path.join(OUT, `A-front-mask.png`));
        await m.close();
      }
    }
    if (!ONLY) for (const d of DRAFTS) {
      const p = await open(`draft=${d}`, 1);
      await p.pdf({ path: path.join(OUT, `SYNK-명함-시안${d}.pdf`), preferCSSPageSize: true, printBackground: true });
      await p.close();
    }
  } finally {
    await 닫기(b);
    server.close();
  }
  fs.writeFileSync(path.join(OUT, 'check.json'), JSON.stringify(report, null, 1));
  for (const [f, r] of Object.entries(report.faces)) {
    console.log(`${f}  ${r.W}×${r.H}mm  가장 작은 글 ${r.minPt}pt  ${r.issues.length ? JSON.stringify(r.issues) : '걸림 없음'}`);
    for (const l of r.logos) console.log(`   로고 ${l.kind} 그림 높이 ${l.drawnHeight}mm 필요 여백 ${l.clear}mm 재단선까지 ${l.edge}mm`);
    for (const g of r.giant) console.log(`   큰 글자 ${g.sizePt}pt 잉크 ${JSON.stringify(g.ink)} 글자 ${g.glyphs.map((q) => `${q.ch} ${q.x0}~${q.x1}`).join(' · ')}`);
  }
  console.log('출력:', OUT, report.placeholder ? '(자리표시 번호)' : '(비공개 번호 포함, 공개 금지)');
});
