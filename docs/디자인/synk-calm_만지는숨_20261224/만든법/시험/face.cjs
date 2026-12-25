// 노야의 얼굴, 귀, 등, 꼬리를 손가락으로 쓸어 보고 자국을 크게 찍는다: node face.cjs <시안 묶음 주소> <폴더> <이름> [너비x높이@배율]
const { chromium } = require('playwright');
(async () => {
  const [base, out, name, shape = '390x844@2'] = process.argv.slice(2), [w, h, d] = shape.split(/[x@]/).map(Number), phone = w / h < .8; const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
  try {
    const p = await b.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: d, hasTouch: phone, isMobile: phone }); p.on('pageerror', (e) => console.log('[오류]', e.message.slice(0, 300))); await p.goto(`${base}noya/index.html?s=${process.env.SCENE || 'focus'}&hold=1`, { waitUntil: 'load' }); await p.waitForFunction(() => window.ready > 5, null, { timeout: 30000 }); await p.waitForTimeout(600); const cdp = await p.context().newCDPSession(p);
    const to = (q) => p.evaluate(([x, y]) => window.calm.engine.to(x, y), q);
    const M = phone ? { up: [[300, 1470], [300, 1080]], down: [[330, 1130], [230, 1480]], side: [[170, 1330], [470, 1330]], ear: [[455, 1180], [470, 900]], back: [[760, 1330], [700, 830]], tail: [[250, 1560], [560, 1590]] } : { up: [[640, 800], [660, 560]], down: [[680, 560], [600, 800]], side: [[540, 700], [790, 690]], ear: [[780, 600], [790, 440]], back: [[1150, 770], [1060, 340]], tail: [[620, 880], [860, 900]] };
    const stroke = async (from, to2, ms) => { const n = Math.round(ms / 16); const [a, c] = [await to(from), await to(to2)]; const at = (u) => { const e = u * u * (3 - 2 * u); return [a[0] + (c[0] - a[0]) * e, a[1] + (c[1] - a[1]) * e]; }; const send = (type, q) => (phone ? cdp.send('Input.dispatchTouchEvent', { type: { down: 'touchStart', move: 'touchMove', up: 'touchEnd' }[type], touchPoints: type === 'up' ? [] : [{ x: q[0], y: q[1], id: 1 }] }) : type === 'down' ? p.mouse.move(...q).then(() => p.mouse.down()) : type === 'move' ? p.mouse.move(...q) : p.mouse.up()); await send('down', at(0)); for (let i = 1; i <= n; i += 1) { await send('move', at(i / n)); await p.waitForTimeout(8); } return () => send('up', at(1)); };
    const only = (process.env.ONLY || 'up,down,side,ear,back,tail').split(',');
    for (const k of only) { await p.evaluate(() => window.calm.engine.smooth()); const [f, t] = M[k]; const lift = await stroke(f, t, 700); if (k !== 'ear') { await lift(); const back = await stroke(t, f, 700); await back(); } else await lift(); await p.waitForTimeout(260); const pic = `${out}/${name}-${k}.png`; await p.screenshot({ path: pic }); }
    console.log(name, '찍음', only.length);
  } finally { await b.close(); }
})().catch((e) => { console.error(e.message.slice(0, 400)); process.exit(1); });
