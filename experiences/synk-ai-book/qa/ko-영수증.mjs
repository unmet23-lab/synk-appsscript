// 크몽 전용 한국어 판에서 이미 주문한 분의 길을 눌러 본다: node experiences/synk-ai-book/build.mjs && node experiences/synk-ai-book/qa/ko-영수증.mjs [--캡처 <폴더>]
//   주문서는 어떤 주소로도 열리지 않고, 영수증 주소와 확인을 못 마친 결제만 이어진다. 결제 서버는 흉내 내며 실제 서버는 부르지 않는다.
import { createRequire } from 'node:module';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const at = ['C:/Users/q1212/Documents/SYNK-appsscript/package.json', import.meta.url].find((p) => { try { createRequire(p).resolve('playwright'); return true; } catch { return false; } });
if (!at) { console.error('playwright를 찾지 못했습니다'); process.exit(1); }
const { chromium } = createRequire(at)('playwright');
const DIST = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'dist');
const shots = process.argv.includes('--캡처') ? process.argv[process.argv.indexOf('--캡처') + 1] : null;
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.mjs': 'text/javascript', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.woff2': 'font/woff2' };
const RESERVED = 'SYNK-202612-QA0001', PAID = 'SYNK-202612-QA0002';
const mock = { down: false, confirmDown: false, calls: [] };
const order = (id) => ({ orderId: id, status: id === PAID ? 'PAID' : 'RESERVED', productId: 'ai-manual-12w', amount: 39000, supplyPrice: 35455, vat: 3545, ...(id === PAID ? { downloads: { pdf: 'pdf-token.sig', kit: 'kit-token.sig' }, accessCode: 'SYNK-QATE-ST23' } : { payment: { provider: 'none', mode: 'preorder_ready' } }) });
const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  const send = (s, d) => { res.writeHead(s, { 'Content-Type': 'application/json; charset=utf-8' }); res.end(JSON.stringify(d)); };
  if (url.pathname.startsWith('/api/store/')) {
    mock.calls.push(`${req.method} ${url.pathname}`);
    const m = url.pathname.match(/orders\/(SYNK-\d{6}-[A-Z0-9]{6})(\/confirm)?$/);
    if (m?.[2]) return mock.confirmDown ? req.socket.destroy() : send(200, { version: 1, order: order(PAID), receiptToken: 'tok', accessCode: 'SYNK-QATE-ST23' });
    if (mock.down) return req.socket.destroy();
    return m && url.searchParams.get('token') === 'tok' ? send(200, { version: 1, order: order(m[1]) }) : send(404, { error: { code: 'NOT_FOUND', message: '없음', retryable: false } });
  }
  let file = path.join(DIST, decodeURIComponent(url.pathname));
  if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, 'index.html');
  if (!file.startsWith(DIST) || !fs.existsSync(file)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const ORIGIN = `http://127.0.0.1:${server.address().port}`, PAGE = `${ORIGIN}/ai/book/`;
const results = [];
const b = await chromium.launch({ channel: 'chrome' });
const stop = setTimeout(() => { console.error('60초를 넘겨 멈춥니다'); process.exit(2); }, 60000);
for (const [w, h] of [[1440, 900], [390, 844]]) {
  const ok = (name, cond, detail = '') => { results.push(Boolean(cond)); if (!cond) console.log(`✗ ${w} ${name} ${detail}`); };
  const visit = async (search, pending) => {
    const c = await b.newContext({ viewport: { width: w, height: h }, reducedMotion: 'reduce' });
    await c.addInitScript(([o, p]) => { window.SYNK_BOOK_API_BASE = o; if (p && !sessionStorage.length) sessionStorage.setItem('synk-book:confirm', JSON.stringify(p)); }, [ORIGIN, pending]);
    await c.route('**/*', (r) => (r.request().url().startsWith(ORIGIN) || r.request().url().startsWith('data:') ? r.continue() : r.abort()));
    const p = await c.newPage(), err = [];
    p.on('pageerror', (e) => err.push(String(e)));
    mock.calls.length = 0;
    await p.goto(PAGE + search, { waitUntil: 'load' });
    await p.waitForFunction(() => document.documentElement.dataset.ready === '1');
    await p.waitForTimeout(400);
    const see = () => p.evaluate(() => ({ open: document.documentElement.dataset.sheet === '1', text: document.querySelector('#checkout').innerText, alert: document.querySelector('[data-qa=alert]').checkVisibility(), retry: document.querySelector('[data-qa=retry]').checkVisibility(), order: document.querySelector('[data-qa=order-id]')?.textContent, side: document.querySelector('.sheet-body').scrollWidth - document.querySelector('.sheet-body').clientWidth, search: location.search }));
    return { c, p, err, see, shot: async (n) => shots && p.screenshot({ path: path.join(shots, `영수증-${w}-${n}.png`) }) };
  };
  for (const search of ['', '?open=checkout', '#checkout']) {
    const v = await visit(search), s = await v.see();
    ok(`「${search}」에는 주문서가 열리지 않는다`, !s.open && !mock.calls.length && !v.err.length, JSON.stringify([s.open, mock.calls, v.err]));
    await v.c.close();
  }
  for (const [id, qa] of [[RESERVED, 'reserved-title'], [PAID, 'paid-title']]) {
    const v = await visit(`?orderId=${id}&token=tok`), s = await v.see();
    ok(`${qa} 영수증`, s.open && s.order === id && await v.p.locator(`[data-qa=${qa}]`).isVisible() && s.text.includes('39,000원') && !s.alert && s.side <= 0 && !/token/.test(s.search) && !v.err.length, JSON.stringify([s, v.err]));
    ok(`${qa} 상품 목록과 새 주문 요청 없음`, mock.calls.every((x) => x.startsWith('GET /api/store/orders/')), mock.calls.join());
    await v.shot(qa);
    await v.p.click('[data-qa=back]');
    const z = await v.see();
    ok(`${qa} 처음으로`, !z.open && z.search === '' && !v.err.length, JSON.stringify([z.open, z.search, v.err]));
    await v.c.close();
  }
  { const v = await visit(`?orderId=${RESERVED}&token=bad`), s = await v.see();
    ok('틀린 주소는 안내와 크몽 길', s.open && s.alert && !s.retry && s.text.includes('주문을 불러오지 못했습니다') && await v.p.locator('#checkout [data-store=kmong]').isVisible() && !v.err.length, JSON.stringify([s, v.err]));
    await v.shot('틀린주소');
    await v.p.keyboard.press('Escape'); ok('안내 닫기', !(await v.see()).open); await v.c.close(); }
  { mock.down = true; const v = await visit(`?orderId=${RESERVED}&token=tok`), s = await v.see();
    ok('끊기면 다시 불러오기', s.open && s.alert && s.retry && !v.err.length, JSON.stringify([s, v.err]));
    mock.down = false; await v.p.click('[data-qa=retry]'); await v.p.waitForTimeout(400);
    const t = await v.see(); ok('다시 불러온 영수증', t.order === RESERVED && !t.alert && !v.err.length, JSON.stringify([t, v.err])); await v.c.close(); }
  { mock.confirmDown = true;
    const v = await visit('', { orderId: PAID, receiptToken: 'tok', paymentId: PAID, paymentKey: '', amount: 39000, email: '', method: 'card' }), s = await v.see();
    ok('확인을 못 마친 결제', s.open && s.alert && s.retry && s.text.includes(PAID) && !v.err.length, JSON.stringify([s, v.err]));
    mock.confirmDown = false; await v.p.click('[data-qa=retry]'); await v.p.waitForTimeout(400);
    const t = await v.see(); ok('확인을 마친 영수증', await v.p.locator('[data-qa=paid-title]').isVisible() && !t.alert && !v.err.length, JSON.stringify([t, v.err])); await v.c.close(); }
}
clearTimeout(stop); await b.close(); server.close();
const bad = results.filter((x) => !x).length;
console.log(`${results.length - bad}/${results.length} 통과`);
process.exit(bad ? 1 : 0);
