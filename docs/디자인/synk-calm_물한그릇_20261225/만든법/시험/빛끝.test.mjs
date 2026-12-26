// 그림을 보는 시험 셋. 이 PC의 크롬으로만 돈다: node 빛끝.test.mjs
// 1) 휴대폰의 센서처럼 1초에 60번 기울기를 보내며 빠르게 기울이는 동안, 물속 빛 띠의 끝이 칼로 자른 듯 계단지지 않는다
// 2) 숨까지 마치고 물이 고요하면 그리기를 쉬고, 다시 기울이면 곧바로 그린다
// 3) 움직임을 줄여 달라고 해 둔 기기에서는 다 된 모습으로 바로 열리고 쉰다. synk.im 전체 점검이 이렇게 연다. 처음부터 그리기를 밀어 넣으면 점검의 찍기가 제때 끝나지 못한다
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const HERE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../시안');
const TYPES = { '.html': 'text/html; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css', '.svg': 'image/svg+xml', '.wasm': 'application/wasm' };
let chromium;
try { ({ chromium } = createRequire('C:/Users/q1212/Documents/SYNK-appsscript/package.json')('playwright')); } catch { /* 다른 컴퓨터에서는 건너뛴다 */ }
const only = { skip: !chromium && '크롬으로 여는 도구가 없다', timeout: 110000 };

/** 시안을 휴대폰 크기로 열어 look에 쪽을 넘긴다. 크롬이 안 떠도 서버는 꼭 닫는다 */
async function phone(look, extra = {}, ask = '') {
  const server = http.createServer((q, r) => {
    const f = path.join(HERE, decodeURIComponent(new URL(q.url, 'http://x').pathname).replace(/\/$/, '/index.html'));
    if (!f.startsWith(HERE) || !fs.existsSync(f)) { r.writeHead(404).end(); return; }
    r.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(r);
  });
  let browser;
  try {
    await new Promise((k) => server.listen(0, '127.0.0.1', k));
    browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-gpu'] });
    const page = await (await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true, ...extra })).newPage();
    await page.goto(`http://127.0.0.1:${server.address().port}/${ask}`);
    await page.waitForFunction(() => window.__열림 || window.__탈, null, { timeout: 40000 });
    return await look(page);
  } finally {
    try { await browser?.close(); } finally { server.close(); server.closeAllConnections(); }
  }
}

test('센서의 빠르기로 세게 기울여도 빛 띠의 끝이 부드럽다', only, async () => {
  const got = await phone((page) => page.evaluate(() => {
    // 달, 가지, 글을 빼고, 빛무늬가 있는 그림에서 고른 빛만 있는 그림을 뺀다. 물가의 흰 테는 상쇄되고 빛무늬의 끝만 남는다
    const room = __물, p = room.pic, gl = p.gl, { width: W, height: H } = p.canvas, a = new Uint8Array(W * H * 4), b = new Uint8Array(W * H * 4), real = performance.now;
    room.hold(); p.put = () => {}; p.pics = { moon: p.black, twig: p.white, a: p.empty, b: p.empty };
    const flat = p.tex(gl.R16F, 1, 1, gl.RED, gl.HALF_FLOAT, new Uint16Array([0x3c00]), gl.LINEAR), look = (o) => gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, o);
    let now = 1e6; performance.now = () => now;
    const tilt = (gamma) => { now += 1000 / 60; dispatchEvent(new DeviceOrientationEvent('deviceorientation', { beta: 40, gamma })); room.run(1 / 60); };
    const got = {};
    for (const [name, most, sec] of [['좌우 17도', 17, 1.26], ['좌우 12도', 12, 1.43]]) {
      p.stale = true; room.begin(); for (let i = 0; i < 180; i++) tilt(0);
      if (room.hand.kind !== 'tilt') throw new Error('센서로 기울이는 길이 열리지 않았다');
      const bad = [];
      for (let i = 0; i < 180; i++) {
        tilt(most * Math.sin(2 * Math.PI * i / 60 / sec)); if (i % 3 < 2) continue;
        look(a); const light = p.lightTex; p.lightTex = flat; room.draw(); look(b); p.lightTex = light;
        let n = 0; for (let y = 2; y < H - 2; y += 4) for (let x = 2, k = 4 * (y * W + 2) + 1; x < W - 2; x++, k += 4) if (Math.abs(a[k + 4] - b[k + 4] - a[k] + b[k]) > 7) n++;
        if (n > 12) bad.push(`${(i / 60).toFixed(2)}초 ${n * 2}곳`);
      }
      got[name] = bad;
    }
    performance.now = real; return got;
  }));
  for (const [name, bad] of Object.entries(got)) {
    console.log(`${name}: 계단진 장 ${bad.length}/60${bad.length ? ` (${bad.join(', ')})` : ''}`);
    assert.ok(bad.length <= 1, `${name}: 60장 가운데 ${bad.length}장에서 빛 띠의 끝이 계단졌다: ${bad.join(', ')}`);
  }
});

test('물이 고요하면 그리기를 쉬고, 다시 기울이면 곧바로 그린다', only, async () => {
  const got = await phone((page) => page.evaluate(async () => {
    // 달 언저리만 되읽는다. 물낯이 조금만 달라져도 가장 크게 움직이는 자리다. 그림을 통째로 읽으면 쪽이 기기가 버거운 줄 알고 그림 크기를 줄인다
    const room = __물, p = room.pic, gl = p.gl, was = p.draw, { width: W, height: H } = p.canvas, wait = (ms) => new Promise((k) => setTimeout(k, ms));
    const [mx, my, mr] = room.LOOK.moon, { hx, hy } = p.shape, side = Math.round(mr * 1.2 / hx * W), x0 = Math.round((mx - mr * 1.2 + hx) / (2 * hx) * W), y0 = Math.round((my - mr * 1.2 + hy) / (2 * hy) * H);
    let n = 0, last = null, jump = 0, top = 0;
    p.draw = function (...a) {
      was.apply(this, a); n++; if (!last) return;
      const now = new Uint8Array(side * side * 4); gl.readPixels(x0, y0, side, side, gl.RGBA, gl.UNSIGNED_BYTE, now);
      if (last.length) { let k = 0; for (let i = 1; i < now.length; i += 4) { const d = Math.abs(now[i] - last[i]); if (d > 8) k++; if (d > top) top = d; } jump = Math.max(jump, 400 * k / now.length); }
      last = now;
    };
    room.run(9); room.run(1.5, (t) => [0.12 * Math.sin(4 * t), 0]); room.hand.point = null;   // 한 번 기울였다 놓고, 달이 온전해진 뒤의 숨 따라가기를 듣기만 하며 끝까지 넘긴다
    for (let i = 0; i < 80 && room.s.step !== 'rest'; i++) room.run(1);
    room.run(12);
    last = []; for (let i = 0; i < 150 && room.water.stir > 5e-5; i++) await wait(100);
    await wait(500); n = 0; await wait(5500); const rest = n, seen = +jump.toFixed(3); last = null;
    n = 0; p.canvas.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 7, pointerType: 'touch', clientX: 370, clientY: 420, bubbles: true }));
    await wait(700); return { rest, seen, top, again: n, step: room.s.step };
  }), {}, '?%EC%88%A8=8');
  console.log(`고요한 5.5초 동안 그린 장 ${got.rest}, 쉬었다 그린 장에서 눈에 띄게 달라진 점 ${got.seen}%(가장 큰 차이 ${got.top}/255), 다시 기울인 0.7초 동안 그린 장 ${got.again}`);
  assert.equal(got.step, 'rest', '숨 따라가기가 끝나지 않았다');
  assert.ok(got.rest <= 3, `고요한 물을 5.5초 동안 ${got.rest}번이나 다시 그렸다`);
  assert.ok(got.seen <= 0.2, `쉬는 동안 밀려 있던 그림이 한꺼번에 움직였다: 달 언저리의 ${got.seen}%`);
  assert.ok(got.again >= 6, `다시 기울였는데 0.7초 동안 ${got.again}장만 그렸다`);
});

test('움직임을 줄여 달라고 해 둔 기기에서는 다 된 모습으로 바로 열리고 쉰다', only, async () => {
  const got = await phone((page) => page.evaluate(async () => {
    const room = __물, p = room.pic, was = p.draw; let n = 0;
    const open = { dawn: room.s.dawn, words: room.words() };
    p.draw = function (...a) { n++; return was.apply(this, a); };
    while (room.s.t < 2.8) await new Promise((k) => setTimeout(k, 50));      // 3초가 되면 기울기가 안 들리는 화면이라 손끝으로 하라는 글로 갈아 새긴다. 그 앞까지만 센다
    return { ...open, n };
  }), { reducedMotion: 'reduce' });
  console.log(`열린 순간의 밝기 ${got.dawn}, 글 ${got.words}, 2.8초가 될 때까지 그린 장 ${got.n}`);
  assert.ok(got.dawn === 1 && got.words === 1, '다 된 모습으로 열리지 않았다');
  assert.ok(got.n <= 3, `고요한 채로 열렸는데 ${got.n}장을 그렸다`);
});
