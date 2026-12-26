// 첫 화면에서 들어갈 때 덮는 그림 여섯 장을 앱의 방에서 그대로 찍는다. 창에 보이는 만큼이 아니라 그림 온 장을 담아서, 앱은 어느 창에서든 방이 그림을 놓을 자리에 꼭 맞춰 건다(rooms/seats.mjs의 SHOT)
// 저장소 뿌리에서 서버(node experiences/synk-calm/qa/serve.mjs 5396)를 켜 두고: node plates.cjs <찍은 그림을 둘 폴더> [방-그림: noya-ph …] 다음에 python plates.py <그 폴더> <앱의 assets/home>
const { chromium } = require('playwright'); const fs = require('fs');
const APP = 'http://127.0.0.1:5396/experiences/synk-calm/';
// 창의 크기와 배율, 그림판에 그림을 놓을 자리(그림 픽셀로 잰 왼쪽과 위의 여백). 배율은 그림 한 픽셀이 찍은 한 픽셀이 되게 맞춘다
const S = { ph: 390 / 852, pc: 1440 / 1586 };
const JOBS = {
  'curtain-ph': [390, 845], 'curtain-pc': [1440, 901],
  'strings-ph': [390, Math.ceil(2406 * S.ph), 0, 300], 'strings-pc': [Math.ceil(1912 * S.pc), Math.ceil(1552 * S.pc), 0, 300],
  'noya-ph': [390, 845, 0, 0], 'noya-pc': [1440, 901, 0, 0],
};
(async () => {
  const [out, ...only] = process.argv.slice(2); fs.mkdirSync(out, { recursive: true });
  const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
  try {
    for (const name of only.length ? only : Object.keys(JOBS)) {
      const [id, art] = name.split('-'); const [width, height, left, top] = JOBS[name]; const s = S[art];
      const c = await b.newContext({ viewport: { width, height }, deviceScaleFactor: 1 / s, hasTouch: art === 'ph', isMobile: art === 'ph' });
      await c.addInitScript(() => { let held = null; Object.defineProperty(globalThis, '__synkCalmClock', { get: () => held ?? performance.now() }); globalThis.__hold = () => { held = performance.now(); }; });
      const p = await c.newPage(); p.on('pageerror', (e) => console.log('[오류]', e.message.slice(0, 300)));
      await p.goto(`${APP}index.html`, { waitUntil: 'load' }); await p.waitForFunction(() => document.querySelector('.calm').classList.contains('is-lit'), null, { timeout: 30000 });
      await p.addStyleTag({ content: '#room > :not(#stage) { visibility: hidden !important; }' });
      const at = await p.evaluate(async ([way, place]) => {
        const load = (f) => import(new URL(`rooms/${f}.mjs`, location.href).href);
        if (place) {
          const { proto, quiet } = way === 'noya' ? { proto: (await load('noya-gl')).Noya.prototype } : { proto: (await load('strings-gl')).Strings.prototype, quiet: [180, 100, 9999, 1] };
          proto.put = function put() { this.place = place; if (quiet) Object.defineProperty(this.look, 'quiet', { get: () => quiet, set() {}, configurable: true }); }; // 글자리의 그늘은 창마다 달라 plates.py가 입힌다
        }
        const { app, shell } = window.__synkCalmDebug;
        await app.enter(way, { scene: 'focus', bare: true });
        Object.assign(shell.S, { rise: 1, dawn: 0, dusk: 0 }); // 첫 화면에서 자라며 들어온 방은 처음부터 밝다
        await new Promise((done) => { const wait = () => (shell.S.t < 0.4 ? requestAnimationFrame(wait) : done()); wait(); });
        globalThis.__hold();
        return [shell.S.t, shell.S.breath, shell.view.phone, document.querySelector('#stage canvas').width, document.querySelector('#stage canvas').height];
      }, [id, left === undefined ? null : [left * s, top * s, s]]);
      await p.waitForTimeout(900); await p.screenshot({ path: `${out}/${name}.png` }); console.log(name, at.join(' ')); await c.close();
    }
  } finally { await b.close(); }
})().catch((e) => { console.error(e.stack.slice(0, 900)); process.exit(1); });
