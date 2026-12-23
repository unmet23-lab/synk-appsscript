// 움직임 한 토막을 1초 60장으로 찍는다. 시계와 CSS 전환을 함께 멈추고 한 장씩 밀어 실제 속도 그대로 이어진다
//   토막 = pc:home | pc:session | pc:sound | pc:done | m:home …   ffmpeg -framerate 60 -i pc-home/%04d.jpg … 로 묶는다
const fs = require('fs');
const ease = (t) => t * t * (3 - 2 * t);
module.exports = { parts: ['pc:home', 'pc:session', 'pc:sound', 'pc:done', 'm:home', 'm:session', 'm:sound', 'm:done'], run: async (part, { open, out }) => {
  const [K, CUT] = part.split(':');
  const [W, H, S] = K === 'pc' ? [1440, 900, 1] : [390, 844, 2];
  const dir = out(`${K}-${CUT}`);
  fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
  const q = CUT === 'sound' ? '?mode=recover&view=session' : CUT === 'session' ? '?mode=recover' : CUT === 'done' ? '?mode=sleep' : '?mode=reset';
  const pg = await open(q, W, H, S);
  await pg.waitForTimeout(1900);
  await pg.evaluate(() => {
    const seen = new WeakMap();
    const dot = document.createElement('div');
    dot.style.cssText = 'position:fixed;left:0;top:0;width:26px;height:26px;margin:-13px 0 0 -13px;border-radius:50%;background:rgba(255,255,255,.55);z-index:99999;pointer-events:none;opacity:0';
    document.body.append(dot);
    window.__tick = (dt, x, y, down, show) => {
      for (const a of document.getAnimations()) {
        const t = seen.has(a) ? seen.get(a) + dt : (a.pause(), 0);
        seen.set(a, t);
        if (t >= a.effect.getComputedTiming().endTime) a.finish(); else a.currentTime = t;
      }
      dot.style.opacity = show; dot.style.transform = `translate(${x}px, ${y}px) scale(${down ? 0.72 : 1})`;
    };
  });
  await pg.clock.install();
  await pg.clock.pauseAt(new Date(Date.now() + 1000));
  const cdp = await pg.context().newCDPSession(pg);
  let i = 0; const at = { x: W * 0.62, y: H * 0.3, down: false, show: 0 };
  const T = (n) => Math.round((n * 1000) / 60);
  const frame = async () => {
    const dt = T(i + 1) - T(i);
    await pg.clock.runFor(dt);
    await pg.evaluate(([d, x, y, k, s]) => window.__tick(d, x, y, k, s), [dt, at.x, at.y, at.down, at.show]);
    const { data } = await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 94, optimizeForSpeed: true, ...(S > 1 ? { clip: { x: 0, y: 0, width: W, height: H, scale: S } } : {}) });
    fs.writeFileSync(`${dir}/${String(i).padStart(4, '0')}.jpg`, Buffer.from(data, 'base64'));
    i += 1;
  };
  const hold = async (ms) => { for (let n = Math.round(ms * 0.06); n > 0; n -= 1) await frame(); };
  const move = async (x, y, ms) => {
    const a = { ...at }; const n = Math.max(1, Math.round(ms * 0.06));
    for (let k = 1; k <= n; k += 1) { const t = ease(k / n); at.x = a.x + (x - a.x) * t; at.y = a.y + (y - a.y) * t; at.show = Math.min(1, at.show + 0.12); await pg.mouse.move(at.x, at.y); await frame(); }
  };
  const down = async () => { at.down = true; await pg.mouse.down(); };
  const up = async () => { at.down = false; await pg.mouse.up(); };
  const center = (sel) => pg.evaluate((s) => { const r = document.querySelector(s).getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }, sel);
  const tap = async (sel, ms) => { const [x, y] = await center(sel); await move(x, y, ms); await down(); await hold(90); await up(); };
  const bead = () => pg.evaluate(() => { const b = window.__synkCalmDebug.stage.bead; return [b.x, b.y]; });
  await pg.clock.runFor(100);

  if (CUT === 'home') {
    await hold(350);
    const p = K === 'pc' ? [800, 400] : [235, 560];
    await move(...p, 420); await down(); await hold(420); await up(); await hold(900);
    const b = await bead(); await move(b[0], b[1], 420); await down(); await hold(60); await up(); await hold(1150);
    await tap('[data-protocol-id="recover"]', 480); at.show = 0; await hold(1150);
    await tap('[data-protocol-id="sleep"]', 260); at.show = 0; await hold(1250);
  } else if (CUT === 'session') {
    await hold(200); await tap('#playBtn', 420);
    at.show = 0; await hold(8200);
  } else if (CUT === 'done') {
    await pg.click('#playBtn'); await pg.clock.runFor(3300); await pg.evaluate(() => window.__tick(5000, 0, 0, false, 0));
    await hold(250);
    await pg.evaluate(() => window.__synkCalmDebug.session.stop());
    await hold(1500);
    const b = await bead(); await move(b[0], b[1], 380); await down();
    const to = await pg.evaluate(() => window.__synkCalmDebug.stage.hill.to);
    await move(to, b[1] - H * 0.06, 1000); await hold(120); await up(); at.show = 0; await hold(1100);
  } else if (CUT === 'sound') {
    await hold(200); await tap('#soundBtn', 380); await hold(620);
    const k = await pg.evaluate(() => { const c = document.querySelector('#soundBars canvas').getBoundingClientRect(); const b = window.__synkCalmDebug.app.sheets.sound.bars.ballOf(2); return [c.left + b.x, c.top + b.y]; });
    await move(k[0], k[1], 380); await down(); await move(k[0] + 84, k[1] + 3, 620); await move(k[0] - 46, k[1] + 2, 720); await move(k[0] + 38, k[1], 460); await up(); at.show = 0; await hold(760);
  }
  console.log(`${K}-${CUT} ${i}장`);
} };
