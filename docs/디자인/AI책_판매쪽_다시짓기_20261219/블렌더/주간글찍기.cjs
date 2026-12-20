// 첫 화면 사진의 태블릿에 켤 「이번 주 글」 화면을 찍는다: node 주간글찍기.cjs <저장소 폴더> <나갈.png>
//   웹북을 먼저 짓는다(node experiences/synk-ai-manual/build.mjs). 실제 서버와 실제 코드는 쓰지 않는다. 시험용 코드와 흉내 낸 답으로 연다.
//   「시즌 1 (12주)」 표시는 1년 구성과 맞지 않아 숨기고 찍는다. 웹북이 그 말을 바꾸면 숨기는 줄을 지운다.
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('C:/Users/q1212/Documents/SYNK-appsscript/node_modules/playwright');

const [repo, out] = process.argv.slice(2);
const root = path.join(repo, 'experiences/synk-ai-manual/dist');
const DAY = 864e5, now = Date.now(), iso = (t) => new Date(t).toISOString();
const grant = { version: 1, bookId: 'ai-manual-v1', lang: 'ko', channel: 'kmong', weeks: 52, startedAt: iso(now - DAY), updatesUntil: iso(now + 363 * DAY), active: true, session: `rc_test.${'a'.repeat(64)}`, newest: '1.3', current: { version: '1.3', releasedOn: '2026-12-10', files: { pdf: { size: 2401000 }, kit: { size: 24500 } } }, releases: [{ version: '1.3', releasedOn: '2026-12-10', changes: ['첫 판.'] }] };
const TYPE = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.woff2': 'font/woff2', '.png': 'image/png', '.jpg': 'image/jpeg', '.json': 'application/json' };

(async () => {
  const server = http.createServer((q, r) => {
    let p = path.join(root, decodeURIComponent(new URL(q.url, 'http://x').pathname));
    if (fs.existsSync(p) && fs.statSync(p).isDirectory()) p = path.join(p, 'index.html');
    if (!fs.existsSync(p)) return r.writeHead(404).end();
    r.writeHead(200, { 'content-type': TYPE[path.extname(p)] || 'application/octet-stream' });
    fs.createReadStream(p).pipe(r);
  });
  await new Promise((go) => server.listen(0, '127.0.0.1', go));
  const b = await chromium.launch({ channel: 'chrome' });
  const g = await (await b.newContext({ viewport: { width: 350, height: 496 }, deviceScaleFactor: 4.86, locale: 'ko-KR', reducedMotion: 'reduce' })).newPage();
  await g.route('https://workspace.synk.im/**', (r) => {
    const q = r.request(), cors = { 'access-control-allow-origin': q.headers().origin || '*', 'access-control-allow-headers': 'content-type', 'access-control-allow-methods': 'POST, OPTIONS' };
    return q.method() === 'OPTIONS' ? r.fulfill({ status: 204, headers: cors }) : r.fulfill({ status: 200, headers: { ...cors, 'content-type': 'application/json; charset=utf-8' }, body: JSON.stringify(grant) });
  });
  await g.route(/visit-count/, (r) => r.fulfill({ status: 200, contentType: 'text/javascript', body: '' }));
  await g.goto(`http://localhost:${server.address().port}/ai/manual/`);
  await g.fill('#code', 'synk-tlst-2345');
  await g.click('#code-go');
  await g.waitForSelector('#book:not([hidden]) #latest-body > *');
  await g.evaluate(() => document.fonts.ready);
  await g.evaluate(() => {
    for (const e of document.querySelectorAll('#week *')) if (!e.children.length && /시즌 1/.test(e.textContent)) e.style.display = 'none';
    scrollTo(0, document.querySelector('#week').getBoundingClientRect().top + scrollY - 21);
  });
  await g.waitForTimeout(400);
  await g.screenshot({ path: out });
  await b.close();
  server.close();
})();
