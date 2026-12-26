// 시안을 진짜 크롬에서 열어 정한 손짓을 넣고 찍는다. 시간을 직접 넘기므로 언제 돌려도 같은 그림이 나온다.
//   node 찍기.cjs <나갈 폴더> <휴대폰|PC|긴폰|눕힘|얕은눕힘|접힘|태블릿|펼침> <띠|한장> [열쇠=값 …]
//   숨: 달이 온전해진 뒤 숨을 따라가는 손을 흉내 내어 때=초,초… 에서 멈춰 찍는다(0초가 숨을 권하는 때). 손=따라옴|먼저|듣기만|놀다, 소리=켬|끔
//   띠: 들기 → 옆으로 → 위아래로 → 글 → 잔잔 → 온전. 한장: 초=3 x=0.1 y=0 (기울기는 라디안). 장면: 영상과 같은 손짓으로 때=0.8,4,8.7 에서 멈춰 찍는다
const http = require('http'), fs = require('fs'), path = require('path');
const HERE = path.resolve(__dirname, '../../시안');
const MAIN = 'C:/Users/q1212/Documents/SYNK-appsscript';
const { chromium } = require(require.resolve('playwright', { paths: [MAIN] }));
const TYPES = { '.html': 'text/html; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.woff2': 'font/woff2', '.mp3': 'audio/mpeg', '.m4a': 'audio/mp4', '.wasm': 'application/wasm' };
const SIZE = { 휴대폰: [390, 844, 2.6, true], 긴폰: [360, 800, 2.6, true], PC: [1440, 900, 1, false], 눕힘: [844, 390, 2.6, true], 얕은눕힘: [874, 338, 2.6, true], 접힘: [280, 653, 2.6, true], 태블릿: [820, 1180, 2, true], 펼침: [884, 1010, 2, true] };

(async () => {
  const [out, kind, what, ...rest] = process.argv.slice(2);
  const opt = Object.fromEntries(rest.map((r) => r.split('=')));
  fs.mkdirSync(out, { recursive: true });
  const server = http.createServer((q, r) => {
    const f = path.join(HERE, decodeURIComponent(new URL(q.url, 'http://x').pathname).replace(/\/$/, '/index.html'));
    if (!f.startsWith(HERE) || !fs.existsSync(f)) { r.writeHead(404).end(); return; }
    r.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream', 'cache-control': 'no-store' }); fs.createReadStream(f).pipe(r);
  });
  await new Promise((k) => server.listen(0, '127.0.0.1', k));
  const [width, height, scale, phone] = SIZE[kind];
  const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-gpu'] });
  let code = 0;
  const kill = setTimeout(() => { console.log('시간을 넘겨 닫는다'); process.exit(2); }, 170000);
  try {
    const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: scale, hasTouch: phone, isMobile: phone });
    const page = await ctx.newPage();
    await page.route('**/favicon.ico', (r) => r.fulfill({ status: 204 }));
    page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) console.log('[콘솔]', m.text().slice(0, 700)); });
    page.on('pageerror', (e) => console.log('[탈]', e.message.slice(0, 700)));
    await page.goto(`http://127.0.0.1:${server.address().port}/`);
    await page.waitForFunction(() => window.__열림 || window.__탈, null, { timeout: 90000 });
    await page.addStyleTag({ content: '*{transition:none!important}' });   // 물의 시간만 한꺼번에 넘기므로, 서서히 바뀌는 글과 단추가 중간에 찍히지 않게 한다
    const bad = await page.evaluate(() => window.__탈);
    if (bad) throw new Error(bad);
    await page.evaluate((look) => { window.__물.hold(); Object.assign(window.__물.LOOK, look); }, JSON.parse(opt.LOOK || '{}'));
    const shot = async (name) => { await page.evaluate(() => window.__물.draw()); await page.screenshot({ path: `${out}/${kind}_${name}.png` }); };
    if (what === '한장') {
      const r = await page.evaluate(([sec, x, y]) => window.__물.run(sec, () => [x, y]), [Number(opt.초 || 3), Number(opt.x || 0), Number(opt.y || 0)]);
      console.log(JSON.stringify(r)); if (opt.안내) await page.waitForTimeout(2200); await shot(opt.이름 || '한장');
    } else if (what === '장면') {
      let from = 0;
      for (const to of (opt.때 || '0.8,1.2,4,5,6.4,7.1,8.1,8.7,9.1,10.5,13.8,14.6').split(',').map(Number)) {
        await page.evaluate(([sec, from, hand]) => { const f = new Function('T', hand); window.__물.run(sec, (t) => f(from + t)); }, [to - from, from, require('./손.cjs')]);
        from = to; await page.screenshot({ path: `${out}/${kind}_${String(to).padStart(4, '0')}.png` });
      }
    } else if (what === '숨') {
      await page.evaluate(([ears, hand, src]) => {
        const w = window.__물; if (ears) { document.querySelector('.calm').dataset.sound = 'on'; w.sound.ready = w.sound.tideTake = true; Object.defineProperty(w.sound, 'flowing', { value: true }); w.sound.tide = w.sound.sea = w.sound.follow = w.sound.press = w.sound.bell = () => {}; }
        w.run(20, () => [0, 0]); w.s.step = 'whole'; w.s.at = 4.79; w.s.whole = 1;
        window.__숨손 = new Function('return ' + src)()(w, hand);
      }, [opt.소리 !== '끔', opt.손 || '따라옴', require('./숨손.cjs')]);
      let from = 0;
      for (const to of (opt.때 || '1.5,2.6,4.2,6,9,11,14,18,24,60,64').split(',').map(Number)) {
        const r = await page.evaluate((sec) => { const w = window.__물; w.run(sec, window.__숨손); const b = w.breath; return { step: w.s.step, 숨: b && `${b.step} ${b.n} ${b.rising ? '들숨' : '날숨'} ${b.u.toFixed(1)}/${b.len.toFixed(1)}`, amount: b && +b.amount.toFixed(2), light: +w.s.light.toFixed(2), dawn: +w.s.dawn.toFixed(2), say: document.getElementById('say').textContent }; }, to - from);
        from = to; console.log(to, JSON.stringify(r)); await page.screenshot({ path: `${out}/${kind}_숨${to.toFixed(1).padStart(5, '0')}.png` });
      }
    } else if (what === '달') {
      // 달 둘레만 0.1초마다 잘라 찍는다. 물결이 물처럼 보이는지는 이어진 장면으로만 알 수 있다
      await page.evaluate(() => window.__물.run(4.5, () => [0, 0]));
      const c = JSON.parse(opt.틀 || '[90,360,270,290]'), n = Number(opt.장 || 14), gap = Number(opt.사이 || 0.1);
      for (let i = 0; i < n; i++) {
        await page.evaluate(([i, gap, x, y]) => window.__물.run(gap, (t) => { const T = t + i * gap; return [x * Math.sin(T * 2.4), y * Math.sin(T * 1.5 + 0.6)]; }), [i, gap, Number(opt.x || 0.09), Number(opt.y || 0.06)]);
        await page.screenshot({ path: `${out}/달_${String(i).padStart(2, '0')}.png`, clip: { x: c[0], y: c[1], width: c[2], height: c[3] } });
      }
    } else if (what === '살살') {
      // 보통 손짓: 5도 안팎으로 천천히 흔들다가 멈춘다
      const go = async (name, sec, body) => { await page.evaluate(([t, b]) => window.__물.run(t, new Function('t', b)), [sec, body]); await shot(name); };
      await go('0', 4.5, 'return [0, 0]');
      for (let i = 1; i <= 5; i++) await go(String(i), 0.8, `const T = t + ${(i - 1) * 0.8}; return [0.09 * Math.sin(T * 2.4), 0.06 * Math.sin(T * 1.5 + 0.6)]`);
      for (let i = 6; i <= 9; i++) await go(String(i), 0.7, 'return [0, 0]');
    } else {
      const go = async (name, sec, body) => { const r = await page.evaluate(([t, b]) => window.__물.run(t, new Function('t', b)), [sec, body]); console.log(name, JSON.stringify(r)); await shot(name); };
      await go('1_건네받음', 0.9, 'return [0, 0]');
      await go('2_가라앉음', 3.4, 'return [0, 0]');
      await go('3_오른쪽으로', 0.55, 'return [0.17 * Math.min(1, t * 3), 0]');
      await go('4_왼쪽으로', 0.8, 'return [0.17 - 0.38 * Math.min(1, t * 1.8), 0.03]');
      await go('5_위로', 1.0, 'return [-0.2 * (1 - t), 0.2 * Math.min(1, t * 1.6)]');
      await go('6_아래로', 1.2, 'return [0.04, 0.2 - 0.42 * Math.min(1, t * 1.4)]');
      await go('7_글이바뀜', 4.4, 'return [0.03 * Math.sin(t * 2), 0.03 * Math.cos(t * 1.5)]');
      await go('8_잔잔', 2.2, 'return [0, 0]');
      await go('9_온전', 3.2, 'return [0, 0]');
    }
  } catch (e) { console.log('[탈]', e.message); code = 1; }
  clearTimeout(kill);
  await browser.close().catch(() => {}); server.close(); process.exit(code);
})();
