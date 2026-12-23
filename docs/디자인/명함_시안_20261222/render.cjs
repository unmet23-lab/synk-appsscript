'use strict';
// 명함 시안 원고(cards.html)를 면과 층별로 600dpi PNG로 굽고, 가장 작은 글, 안전선 밖 글, 글 겹침을 잰다.
//   node render.cjs [--자리표시] [--만 HIJKL] [--out <폴더>]
//   node render.cjs --인쇄판 [--자리표시] [--out <폴더>]   고르신 A와 M의 인쇄 판을 글자가 살아 있는 PDF로 낸다(인쇄파일.py가 이어 받는다)
// 진짜 번호는 보관함의 연락처.json에서 읽는다. 번호가 든 그림은 공개 저장소에 두지 않으므로 기본 출력도 보관함이다.
const path = require('node:path'), fs = require('node:fs'), os = require('node:os'), http = require('node:http');
const ROOT = path.resolve(__dirname, '..', '..', '..');
const { chromium } = require(path.join(ROOT, 'node_modules', 'playwright'));
const SERVE = path.resolve(__dirname, '..'), PAGE = path.basename(__dirname) + '/cards.html';
const BOX = path.join(os.homedir(), 'Documents', 'SYNK-보관함');
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const OUT = path.resolve(arg('--out', path.join(BOX, '명함_시안_20261222', 'out')));
const LAYERS = { 'A-front': ['proof', 'ink', 'press'], 'A-back': ['proof', 'ink', 'press'], 'B-front': ['proof', 'con', 'vow'], 'B-back': ['proof'], 'C-front': ['proof', 'foil', 'gloss'], 'C-back': ['proof', 'foil'],
  'D-front': ['proof', 'ink', 'press'], 'D-back': ['proof', 'ink', 'press'], 'E-1': ['proof'], 'E-2': ['proof'], 'E-3': ['proof'], 'E-4': ['proof'], 'E-back': ['proof'],
  'F-front': ['proof', 'foil', 'gloss'], 'F-back': ['proof', 'foil', 'gloss'], 'G-front': ['proof', 'ink'], 'G-back': ['proof', 'ink'],
  'H-out': ['proof', 'foil'], 'H-in': ['proof', 'foil'], 'I-front': ['proof', 'ink'], 'I-back': ['proof', 'ink'], 'J-back': ['proof', 'ink'], ...Object.fromEntries(Array.from({ length: 24 }, (_, i) => ['J-' + String(i + 1).padStart(2, '0'), ['proof']])),
  'K-front': ['proof', 'ink', 'torn'], 'K-back': ['proof', 'ink'], 'L-front': ['proof', 'foil'], 'L-back': ['proof'],
  'M-front': ['proof', 'mask', 'white'], 'M-card': ['proof', 'p-white'], 'M-bar': ['proof', 'p-white'], 'N-front': ['proof', 'cut', 'press', 'ink'], 'N-back': ['proof', 'cut', 'ink'], 'O-1': ['proof', 'stamp', 'ink'], 'O-2': ['proof', 'stamp', 'ink'], 'O-3': ['proof', 'stamp', 'ink'], 'O-plate': ['proof', 'stamp', 'ink'], 'O-back': ['proof'] };
const PLATES = process.argv.includes('--인쇄판');
if (PLATES) for (const k of Object.keys(LAYERS)) { const v = { 'A-front': ['proof', 'p-ink', 'p-press'], 'A-back': ['proof', 'p-ink', 'p-press'], 'M-card': ['proof', 'p-white'], 'M-bar': ['proof', 'p-white'] }[k]; if (v) LAYERS[k] = v; else delete LAYERS[k]; }
const ONLY = arg('--만', '');   // 예: --만 HIJKL
const TYPES = { '.html': 'text/html; charset=utf-8', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.jpg': 'image/jpeg', '.webp': 'image/webp' };

function measure() {
  const MM = 96 / 25.4, face = document.querySelector('.face.on'), fr = face.getBoundingClientRect(), issues = [], t = [];
  face.querySelectorAll('p, .roll > *').forEach((el) => {
    if (!el.textContent.trim()) return;
    const rg = document.createRange(); rg.selectNodeContents(el);
    const r = rg.getBoundingClientRect(), b = [r.left - fr.left, r.top - fr.top, r.right - fr.left, r.bottom - fr.top].map((v) => +(v / MM).toFixed(2));
    if (el.matches('.d, .day')) { const e = (b[3] - b[1] - (el.matches('.d') ? 1 : 2) * .76 * parseFloat(getComputedStyle(el).fontSize) / MM) / 2; if (el.matches('.d')) { b[1] += e; b[3] -= e; } else b[1] += .24 * parseFloat(getComputedStyle(el).fontSize) / MM; }   // 큰 숫자는 줄 상자가 아니라 글자 키로 잰다
    const pt = +(parseFloat(getComputedStyle(el).fontSize) * 0.75).toFixed(2);
    t.push({ s: el.textContent.trim().slice(0, 30), pt, b });
    if (pt < 6.5) issues.push(['6.5pt 미만', t.at(-1)]);
    const v = face.matches('.MB') ? 4.7 : 6.2, [w, h] = [fr.width / MM, fr.height / MM], no = (face.dataset.no || '').split(',').map(Number);
    if (b[0] < 6.95 || b[2] > w - 6.95 || b[1] < v || b[3] > h - v) issues.push(['안전선 밖', t.at(-1)]);
    if (no[1] && b[0] < no[1] && b[2] > no[0]) issues.push(['접는 선이나 떼는 선에 걸림', t.at(-1)]);
  });
  for (let i = 0; i < t.length; i++) for (let j = i + 1; j < t.length; j++) {
    const A = t[i].b, B = t[j].b;
    if (Math.min(A[2], B[2]) - Math.max(A[0], B[0]) > .1 && Math.min(A[3], B[3]) - Math.max(A[1], B[1]) > .6) issues.push(['겹침', t[i].s, t[j].s]);
  }
  for (const [f, s] of [['700 10px SUIT', '가'], ['700 10px "Inter Tight"', 'a']]) if ((s === 'a' || /[가-힣]/.test(face.textContent)) && !document.fonts.check(f, s)) issues.push(['글꼴 안 읽힘', f]);
  return { minPt: Math.min(99, ...t.map((x) => x.pt)), widest: Math.max(0, ...t.map((x) => x.b[2])), issues };
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const c = process.argv.includes('--자리표시') ? {} : JSON.parse(fs.readFileSync(path.join(BOX, '명함', '연락처.json'), 'utf8'));
  if (c.phone) c.phone82 = '+82 ' + c.phone.replace(/^0/, '');
  const srv = http.createServer((q, s) => {
    const f = path.resolve(SERVE, '.' + decodeURIComponent(new URL(q.url, 'http://x').pathname));
    if (!f.startsWith(SERVE + path.sep) || !fs.existsSync(f)) { s.writeHead(404); return s.end(); }
    s.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(s);
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const b = await chromium.launch({ channel: 'chrome' });
  try {
    await Promise.all(Object.entries(LAYERS).filter(([f]) => !ONLY || ONLY.includes(f[0])).map(async ([face, layers]) => {
      const p = await b.newPage({ viewport: { width: 420, height: 380 }, deviceScaleFactor: 600 / 96 });
      for (const layer of layers) {
        await p.goto(`http://127.0.0.1:${srv.address().port}/${encodeURI(PAGE)}?face=${face}&layer=${layer}`);
        await p.evaluate(async (d) => { document.querySelectorAll('[data-k]').forEach((e) => { if (d[e.dataset.k]) e.textContent = d[e.dataset.k]; }); await document.fonts.ready; await Promise.all([...document.images].map((i) => i.decode().catch(() => {}))); }, c);
        if (layer === 'proof') { const m = await p.evaluate(measure); console.log(face, `가장 작은 글 ${m.minPt}pt, 오른쪽 끝 ${m.widest}mm`, m.issues.length ? JSON.stringify(m.issues) : '걸림 없음'); }
        if (layer.startsWith('p-')) { const [w, h] = await p.evaluate(() => { const q = document.querySelector('.face.on').getBoundingClientRect(); return [q.width, q.height]; }); await p.emulateMedia({ media: 'screen' }); await p.pdf({ path: path.join(OUT, `${face}-${layer}.pdf`), width: w + 'px', height: h + 'px', printBackground: true, pageRanges: '1' }); }
        const r = await p.evaluate(() => { const q = document.querySelector('.face.on').getBoundingClientRect(); return { x: q.left, y: q.top, width: q.width, height: q.height }; });
        await p.screenshot({ path: path.join(OUT, `${face}-${layer}.png`), clip: r });
      }
    }));
  } finally { await b.close(); srv.close(); }
})();
