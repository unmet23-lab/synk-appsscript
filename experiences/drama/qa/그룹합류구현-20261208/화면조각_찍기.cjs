'use strict';
// 화면 조각 시험 쪽(experiences/drama/s1/화면조각/시험쪽.html)을 기록 벌마다 1440과 390 너비로 찍고 넘침, 잘린 글, 깨진 그림, 콘솔 오류를 잰다(설계 7절 「화면」).
// 저장소 루트를 이 스크립트 안의 작은 HTTP 서버로 띄운다(127.0.0.1, 빈 포트). 결과 그림과 잰 값(잰것.json)은 화면/조각/에 남는다.
//   node experiences/drama/qa/그룹합류구현-20261208/화면조각_찍기.cjs [출력 폴더]
const path = require('node:path'), fs = require('node:fs'), http = require('node:http');
const { chromium } = require('playwright');
const { 화면시험, 닫기 } = require('../../../../tools/lib/화면시험.cjs');

const ROOT = path.resolve(__dirname, '../../../..');
const OUT = process.argv[2] || path.join(__dirname, '화면', '조각');
const 쪽 = '/experiences/drama/s1/화면조각/시험쪽.html';
const 너비 = [{ 이름: '1440', viewport: { width: 1440, height: 1000 } }, { 이름: '390', viewport: { width: 390, height: 844 } }];
const 종류 = { '.html': 'text/html; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.webp': 'image/webp', '.woff2': 'font/woff2', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml' };

function 서버() {
  return new Promise(resolve => {
    const srv = http.createServer((req, res) => {
      let 길;
      try { 길 = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch { res.writeHead(400); res.end(); return; }
      const 파일 = path.join(ROOT, 길);
      if (!파일.startsWith(ROOT) || !fs.existsSync(파일) || fs.statSync(파일).isDirectory()) { res.writeHead(404); res.end('없음'); return; }
      res.writeHead(200, { 'content-type': 종류[path.extname(파일)] || 'application/octet-stream', 'cache-control': 'no-store' });
      fs.createReadStream(파일).pipe(res);
    });
    srv.listen(0, '127.0.0.1', () => resolve(srv));
  });
}

// 쪽 안에서 잰다: 가로 넘침, 칸 밖으로 나간 요소, 스크롤이 생긴 글(잘린 글), 깨진 그림.
const 재기 = () => {
  const out = { 가로넘침: document.documentElement.scrollWidth - window.innerWidth, 칸밖: [], 잘린글: [], 깨진그림: [] };
  for (const slot of document.querySelectorAll('.slot')) {
    const 칸 = slot.getBoundingClientRect();
    for (const el of slot.querySelectorAll('*')) {
      const r = el.getBoundingClientRect();
      if (r.width === 0 && r.height === 0) continue;
      if (r.right > 칸.right + 0.5 || r.left < 칸.left - 0.5) out.칸밖.push(`${el.tagName}.${el.className} ${Math.round(r.left)}~${Math.round(r.right)} / ${Math.round(칸.left)}~${Math.round(칸.right)}`);
      if (el.children.length === 0 && el.textContent.trim() && (el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 2) && getComputedStyle(el).overflow !== 'visible') out.잘린글.push(`${el.tagName}.${el.className} ${el.textContent.trim().slice(0, 20)}`);
    }
  }
  for (const img of document.images) if (!img.complete || img.naturalWidth === 0) out.깨진그림.push(img.getAttribute('src'));
  return out;
};

async function 한너비(browser, base, 벌들, 보기) {
  const ctx = await browser.newContext({ viewport: 보기.viewport, deviceScaleFactor: 1, // 긴 쪽을 한 장으로 찍으면 Chrome이 16384 장치 픽셀 넘는 곳을 위에서 다시 그리므로 1배로 찍는다
    isMobile: 보기.viewport.width < 700, hasTouch: 보기.viewport.width < 700 });
  const page = await ctx.newPage();
  const 오류 = [], 실패 = [];
  page.setDefaultTimeout(20000);
  page.on('pageerror', e => 오류.push(String(e)));
  page.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') 오류.push(`${m.type()}: ${m.text()}`); });
  page.on('response', r => { if (r.status() >= 400) 실패.push(`${r.status()} ${r.url()}`); });
  const 결과 = {};
  for (const 벌 of 벌들) {
    await page.goto(`${base}${쪽}?벌=${encodeURIComponent(벌)}`, { waitUntil: 'networkidle' });
    await page.evaluate(() => document.fonts.ready);
    // 누름 몇 가지: 팀 칸이 열린 지원서(선배)는 녹틴을 고르고, 방에서는 첫 공지의 「뜻」과 첫 말풍선의 뜻을 펼친다.
    const 열린팀 = page.locator('[data-frag=지원서][data-state=열림] [data-act=팀][data-arg=noctin]');
    if (await 열린팀.count()) await 열린팀.click();
    const 뜻 = page.locator('[data-frag=방][data-open=문] .wg-board [data-act=뜻]').first();
    if (await 뜻.count()) await 뜻.click();
    const 말뜻 = page.locator('[data-frag=방][data-open=문] .wg-bubble [data-act=뜻]').first();
    if (await 말뜻.count()) await 말뜻.click();
    await page.waitForTimeout(400);
    // 늦게 불러오는 그림(loading=lazy)도 모두 불러온 뒤 잰다. 실패한 그림만 깨진 그림으로 남는다.
    await page.evaluate(async () => {
      for (const img of document.images) img.loading = 'eager';
      await Promise.all([...document.images].map(img => (img.complete ? null : new Promise(r => { img.onload = img.onerror = r; setTimeout(r, 5000); }))));
    });
    결과[벌] = await page.evaluate(재기);
    await page.screenshot({ path: path.join(OUT, `${보기.이름}_${벌}.png`), fullPage: true });
  }
  await ctx.close();
  return { 결과, 오류, 실패 };
}

화면시험({ 분: 8 }, async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const srv = await 서버();
  const base = `http://127.0.0.1:${srv.address().port}`;
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const 벌들 = await (async () => {
      const ctx = await browser.newContext();
      const p = await ctx.newPage();
      await p.goto(`${base}${쪽}`, { waitUntil: 'networkidle' });
      const v = await p.evaluate(() => window.__조각쪽?.벌들 ?? []);
      await ctx.close();
      return v;
    })();
    if (!벌들.length) throw new Error('시험 쪽이 뜨지 않았다(기록 벌 없음)');
    const 잰것 = {};
    let 걸림 = 0;
    for (const 보기 of 너비) {
      const r = await 한너비(browser, base, 벌들, 보기);
      잰것[보기.이름] = r;
      걸림 += r.오류.length + r.실패.length;
      for (const [벌, x] of Object.entries(r.결과)) {
        const n = (x.가로넘침 > 0 ? 1 : 0) + x.칸밖.length + x.잘린글.length + x.깨진그림.length;
        걸림 += n;
        console.log(`${보기.이름} ${벌}: 가로넘침 ${x.가로넘침}, 칸밖 ${x.칸밖.length}, 잘린글 ${x.잘린글.length}, 깨진그림 ${x.깨진그림.length}`);
        for (const k of ['칸밖', '잘린글', '깨진그림']) for (const s of x[k].slice(0, 5)) console.log(`   ${k} ${s}`);
      }
      if (r.오류.length) console.log(`${보기.이름} 콘솔 오류:\n  ${r.오류.join('\n  ')}`);
      if (r.실패.length) console.log(`${보기.이름} 실패한 요청:\n  ${r.실패.join('\n  ')}`);
    }
    fs.writeFileSync(path.join(OUT, '잰것.json'), JSON.stringify({ 때: new Date().toISOString(), 걸림, 잰것 }, null, 2));
    console.log(`걸림 ${걸림}`);
    if (걸림) process.exitCode = 1;
  } finally {
    await 닫기(browser);
    srv.close();
  }
});
