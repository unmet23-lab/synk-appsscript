// 시험이 함께 쓰는 문: 크롬 하나를 띄워 게임을 열고, 시각을 우리가 쥔 채로 넘겨준다.
const { chromium } = require('playwright');

/** size는 '390x844@2'. film이 있으면 그 초만큼의 소리를 미리 셈할 자리를 만든다. */
async function open({ size = '390x844@2', query = '', film = 0, gpu = [], live = false } = {}, work) {
  const [, w, h, k = '2'] = /(\d+)x(\d+)(?:@([\d.]+))?/.exec(size), b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio', '--autoplay-policy=no-user-gesture-required', ...gpu] });
  try {
    const p = await (await b.newContext({ viewport: { width: +w, height: +h }, deviceScaleFactor: +k, hasTouch: +w < 700, isMobile: +w < 700 })).newPage(), bad = new Set(); p.on('console', (m) => { if (['error', 'warning'].includes(m.type())) bad.add(m.text().slice(0, 1400)); }); p.on('pageerror', (e) => bad.add(`${e.message}\n${String(e.stack).split('\n').slice(1, 4).join('\n')}`.slice(0, 1600)));
    if (film) await p.addInitScript((sec) => { const c = new OfflineAudioContext(2, Math.ceil(sec * 48000), 48000); window.film = { ctx: c, now: () => window.film.t, t: 0 }; }, film);
    await p.goto(`http://127.0.0.1:${process.env.PORT ?? 5551}/synk-rally/?fresh=1${live ? '' : '&manual=1'}&${query}`, { waitUntil: 'load' }); await p.waitForFunction(() => document.body.dataset.ready === '1', null, { timeout: 45000 }).catch(() => {}); const ok = await p.evaluate(async () => { if (!window.rally) return false; await window.rally.loading; await window.rally.full; await window.rally.data?.more; await document.fonts.ready; return true; });
    if (!ok) { console.log('못 열었다', [...bad].join('\n---\n')); process.exitCode = 1; return; } await work(p, b); if (bad.size) console.log('콘솔', [...bad].slice(0, 6).join('\n---\n'));
  } finally { await b.close(); }
}
module.exports = { open };
