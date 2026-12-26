// 폰처럼 기울기 신호를 넣고 실제 시간으로 끝까지 해 본다: 들기 → 기울이기 → 가만히 → 맑은 음 → 숨 따라가기(짧게 줄여서) → 처음부터
//   node 손짓.cjs <안드로이드|안드로이드안누름|아이폰|아이폰거절|아이폰밀기|아이폰늦음|마우스|손끝> [주소]
const http = require('http'), fs = require('fs'), path = require('path');
const HERE = path.resolve(__dirname, '../../시안'), MAIN = 'C:/Users/q1212/Documents/SYNK-appsscript';
const { chromium } = require(require.resolve('playwright', { paths: [MAIN] }));
const TYPES = { '.html': 'text/html; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.woff2': 'font/woff2', '.mp3': 'audio/mpeg', '.wasm': 'application/wasm' };
const kind = process.argv[2] || '안드로이드', phone = kind !== '마우스', quiet = kind === '안드로이드안누름';
let bad = 0;
const ok = (name, yes, more = '') => { if (!yes) bad++; console.log(`${yes ? '좋음' : '탈  '} ${name}${more !== '' ? ` (${more})` : ''}`); };
(async () => {
  const server = http.createServer((q, r) => {
    const f = path.join(HERE, decodeURIComponent(new URL(q.url, 'http://x').pathname).replace(/\/$/, '/index.html'));
    if (!f.startsWith(HERE) || !fs.existsSync(f)) { r.writeHead(f.endsWith('favicon.ico') ? 204 : 404).end(); return; }
    r.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream', 'cache-control': 'no-store' }); fs.createReadStream(f).pipe(r);
  });
  await new Promise((k) => server.listen(0, '127.0.0.1', k));
  const url = (process.argv[3] || `http://127.0.0.1:${server.address().port}/`) + `?숨=${kind === '안드로이드' || kind === '아이폰' ? 27 : quiet ? 12 : 20}`;      // 이끄는 100초를 줄인다
  const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-gpu', '--autoplay-policy=user-gesture-required'] });
  const kill = setTimeout(() => { console.log('시간을 넘겨 닫는다'); process.exit(2); }, 175000);
  const ctx = await browser.newContext(phone ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true } : { viewport: { width: 1280, height: 800 } });
  const page = await ctx.newPage(), logs = [];
  page.on('pageerror', (e) => logs.push('[탈] ' + e.message)); page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) logs.push(m.text().slice(0, 300)); });
  await page.addInitScript((kind) => {
    window.__울림 = []; navigator.vibrate = (n) => { window.__울림.push(n); return true; };
    if (kind.startsWith('아이폰')) {
      window.__허락 = false;
      window.__밀림 = kind === '아이폰밀기';                  // 밀었다 뗀 손길에는 사파리가 묻는 것부터 막는다
      DeviceOrientationEvent.requestPermission = () => (kind === '아이폰늦음' ? new Promise((ok) => { window.__늦은답 = () => { window.__허락 = true; ok('granted'); }; }) : window.__밀림 ? Promise.reject(new DOMException('Requesting device orientation access requires a user gesture to prompt', 'NotAllowedError')) : new Promise((ok) => setTimeout(() => { window.__물음 = (window.__물음 || 0) + 1; window.__허락 = kind !== '아이폰거절'; ok(window.__허락 ? 'granted' : 'denied'); }, 400)));
    } else if (kind === '손끝') { window.__허락 = false; DeviceOrientationEvent.requestPermission = async () => 'denied'; } else if (kind === '마우스') window.__허락 = false;
    window.__기울기 = (beta, gamma) => { if (!('__허락' in window) || window.__허락) window.dispatchEvent(new DeviceOrientationEvent('deviceorientation', { alpha: 0, beta, gamma, absolute: false })); };
  }, kind);
  await page.goto(url);
  await page.waitForFunction(() => window.__열림 || window.__탈, null, { timeout: 60000 });
  ok('열림', !(await page.evaluate(() => window.__탈)), await page.evaluate(() => window.__탈 || ''));
  const see = () => page.evaluate(() => ({ step: __물.s.step, way: __물.s.way, kind: __물.hand.kind, hint: document.getElementById('hint').className === 'on' ? document.getElementById('hint').textContent : '', say: document.getElementById('say').textContent, sound: __물.sound.ready, played: __물.sound.played, buzz: __울림.length, x: +__물.hand.rawX.toFixed(3), y: +__물.hand.rawY.toFixed(3), stir: +__물.water.stir.toFixed(3), core: !!__물.water.core, again: !document.getElementById('again').hidden, light: +__물.s.light.toFixed(2), shut: __물.s.shut > 0, tides: __물.sound.tides, rings: __물.s.rings, ...(__물.breath && { breath: [__물.breath.step, __물.breath.n, +__물.breath.len.toFixed(1)] }) }));
  // 신호는 페이지 안에서 60분의 1초마다 낸다. 처음 든 각도는 38도, 손떨림도 조금 섞는다
  await page.evaluate(() => { window.__손 = () => [0, 0]; const t0 = performance.now(); setInterval(() => { const t = (performance.now() - t0) / 1000, [b, g] = window.__손(t); __기울기(38 + b + 0.25 * Math.sin(t * 9.1) + 0.12 * Math.sin(t * 23), g + 0.25 * Math.sin(t * 7.7) + 0.12 * Math.cos(t * 21)); }, 16); });
  await page.waitForTimeout(1500);
  let a = await see();
  console.log('   ', JSON.stringify(a));
  ok('러스트 셈으로 돈다', a.core);
  if (kind === '안드로이드') { ok('묻지 않고 기울기를 읽는다', a.kind === 'tilt', a.kind); ok('안내가 물소리를 말한다', /물소리/.test(a.hint), a.hint); }
  if (kind.startsWith('아이폰')) ok('안내가 톡 누르라고 말한다', /물이 손을 따라와요/.test(a.hint), a.hint);
  if (kind === '마우스') ok('마우스에 맞는 글', /물그릇을/.test(a.say), a.say);
  await page.evaluate(() => { window.__장 = []; let p = 0; const f = (n) => { if (p) __장.push(n - p); p = n; requestAnimationFrame(f); }; requestAnimationFrame(f); });
  if (kind === '아이폰밀기') {
    const cdp = await ctx.newCDPSession(page); await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 120, y: 520 }] });
    for (let i = 1; i < 14; i++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 120 + i * 12, y: 520 }] }); await page.waitForTimeout(16); }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await page.waitForTimeout(600);
    await page.waitForFunction(() => document.getElementById('hint').className === 'on', null, { timeout: 6000 }).catch(() => {}); a = await see();      // 바쁜 PC에서는 안내가 1.2초보다 늦게 돌아온다. 손님도 안내를 보고 누른다
    ok('밀었다 떼면 안내가 다시 뜬다', /물이 손을 따라와요/.test(a.hint) && a.way === 'tilt', a.hint); await page.evaluate(() => { window.__밀림 = false; });
  }
  if (quiet) { /* 한 번도 누르지 않고 기울이기만 한다 */ } else if (phone) await page.touchscreen.tap(200, 520); else await page.mouse.click(700, 420);
  await page.waitForTimeout(kind.startsWith('아이폰') || kind === '손끝' ? 2200 : 900);
  a = await see(); console.log('   ', JSON.stringify(a));
  if (quiet) ok('누르지 않으면 소리가 없고 안내가 남아 있다', !a.sound && /물소리/.test(a.hint), a.hint); else ok('톡 누르자 소리가 켜진다', a.sound);
  if (kind === '아이폰늦음') {                                 // 사파리의 안내 풍선에 가려 허락 창이 못 뜬 때. 가상 아이폰 26에서 본 일이다
    ok('답을 기다리는 동안에는 글을 그대로 둔다', a.way === 'tilt', a.say); await page.waitForTimeout(4200); a = await see();
    ok('답이 안 오면 손끝으로 하는 글로 바뀐다', /손끝으로/.test(a.say) && /손끝/.test(a.hint), a.say + ' / ' + a.hint);
    await page.evaluate(() => window.__늦은답()); await page.waitForTimeout(1200); a = await see();
    ok('뒤늦게 허락하면 다시 두 손으로 드는 글로 돌아온다', a.kind === 'tilt' && a.way === 'tilt' && /그릇처럼|기울여/.test(a.say) && !a.hint, a.say + ' / ' + a.hint);
  }
  if (kind === '아이폰' || kind === '아이폰밀기') ok('허락 뒤 기울기를 읽는다', a.kind === 'tilt', a.kind);
  if (kind === '아이폰거절' || kind === '손끝') ok('못 읽으면 손끝으로 하는 글로 바뀐다', /손끝으로/.test(a.say) && /손끝/.test(a.hint), a.say + ' / ' + a.hint);
  if (['안드로이드', '안드로이드안누름', '아이폰', '아이폰밀기', '아이폰늦음'].includes(kind)) await page.evaluate(() => { const t1 = performance.now(); window.__손 = () => { const t = (performance.now() - t1) / 1000; return [4 * Math.sin(t * 1.7), 7 * Math.sin(t * 2.3)]; }; });
  else if (kind === '마우스') { for (let i = 0; i < 70; i++) { await page.mouse.move(640 + 420 * Math.sin(i / 9), 400 + 160 * Math.sin(i / 14)); await page.waitForTimeout(40); } }
  else { const cdp = await ctx.newCDPSession(page); await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 195, y: 420 }] }); for (let i = 0; i < 70; i++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 195 + 150 * Math.sin(i / 9), y: 420 + 120 * Math.sin(i / 14) }] }); await page.waitForTimeout(40); } await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); }
  await page.waitForFunction(() => ['flow', 'still'].includes(__물.s.step), null, { timeout: 9000 }).catch(() => {});
  a = await see(); console.log('   ', JSON.stringify(a)); ok('기울이면 글이 풀린다', ['flow', 'still'].includes(a.step), a.step);
  await page.waitForTimeout(1500); a = await see();
  if (!quiet) { ok('물이 벽에 닿는 소리가 난다', a.played > 0, a.played); ok('손에도 전한다', a.buzz > 0, a.buzz + '번'); }
  await page.evaluate(() => { window.__손 = () => [0, 0]; }); if (kind === '마우스') await page.mouse.move(640, 400);
  await page.waitForFunction(() => __물.s.step === 'still', null, { timeout: 9000 }).catch(() => {});
  a = await see(); ok('가만히 들라는 글로 바뀐다', a.step === 'still', a.say);
  await page.waitForFunction(() => __물.s.step === 'whole', null, { timeout: 14000 }).catch(() => {});
  a = await see(); console.log('   ', JSON.stringify(a)); ok('잔잔해지면 달이 온전해진다', a.step === 'whole', a.stir);
  // 숨 따라가기. 누르지 않은 사람은 가만히 듣기만 하고, 나머지는 물을 따라 숨을 쉰다
  await page.waitForFunction(() => __물.s.step === 'breath', null, { timeout: 9000 }).catch(() => {});
  a = await see(); console.log('   ', JSON.stringify(a)); ok('숨을 권하는 글이 나온다', a.step === 'breath' && /숨을 들이쉬며/.test(a.say) && (phone && !['아이폰거절', '손끝'].includes(kind) ? /기울여/ : /당겨/).test(a.say), a.say);
  if (quiet) ok('소리를 켜면 눈을 감고도 할 수 있다고 알려 준다', /눈을 감고도/.test(a.hint), a.hint); else ok('안내가 남아 있지 않다', !a.hint, a.hint);
  await page.evaluate(([src, how]) => {
    const hand = new Function('return ' + src)()(__물, how); let t = performance.now(), last = [0, 0];
    window.__숨손 = () => { const n = performance.now(); for (let i = 0; t < n && i < 600; i++) { last = hand(); t += 1000 / 60; } return last; };
    window.__글 = []; window.__빛 = 1; new MutationObserver(() => __글.push(document.getElementById('say').textContent)).observe(document.getElementById('say'), { childList: true });
    setInterval(() => { if (__물.s.step === 'breath') window.__빛 = Math.min(window.__빛, __물.s.light); }, 100);
  }, [require('../찍기/숨손.cjs'), quiet ? '듣기만' : '따라옴']);
  let finger = null;
  if (['안드로이드', '안드로이드안누름', '아이폰', '아이폰밀기', '아이폰늦음'].includes(kind)) await page.evaluate(() => { window.__손 = () => { const [x, y] = __숨손(); return [-y * 57.3, x * 57.3]; }; });
  else if (kind !== '마우스') { finger = await ctx.newCDPSession(page); await finger.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 195, y: 422 }] }); }
  const steer = async () => {                                 // 손끝이나 마우스는 밖에서 움직인다. 아래로 당기는 것이 들숨이다
    if (kind !== '마우스' && !finger) { await page.waitForTimeout(150); return; }
    const y = await page.evaluate(() => __숨손()[1]); if (finger) await finger.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 195, y: 422 - y / 0.17 * 195 }] }); else await page.mouse.move(640, 400 - y / 0.17 * 330); await page.waitForTimeout(45);
  };
  let touchedDark = 0, muted = 0; const until = Date.now() + 75000;
  while (Date.now() < until) {
    await steer(); a = await see(); if (a.step !== 'breath') break;
    if (kind === '안드로이드' && a.light < 0.25 && !touchedDark) {      // 어두운 동안 톡 건드리면 빛과 글과 단추가 잠깐 돌아온다
      touchedDark = 1; await page.touchscreen.tap(200, 520); await page.waitForTimeout(1300); const w = await see(); ok('어두울 때 톡 건드리면 빛과 단추가 돌아온다', w.light > 0.6 && w.again && w.step === 'breath', `빛 ${a.light} → ${w.light}, ${w.say}`);
      await page.waitForTimeout(6200); const v = await see(); ok('조금 뒤 다시 어두워지고 단추도 들어간다', (v.light < 0.6 && !v.again) || v.step !== 'breath', `빛 ${v.light} ${v.step}`);
    }
    if (kind === '아이폰' && a.light < 0.25 && !muted) { muted = 1; await page.tap('#sound'); await page.waitForTimeout(1500); const w = await see(); ok('도중에 소리를 끄면 다시 밝아져 글이 이끈다', w.light > 0.6 && !w.shut, `빛 ${a.light} → ${w.light}`); }
  }
  if (finger) await finger.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  const went = await page.evaluate(() => ({ 숨: __물.breath.n, 읽은숨: __물.breath.grew, 함께: `${__물.breath.joined}/${__물.breath.turns}`, 물결: __물.sound.tides, 빛: +window.__빛.toFixed(2), 글: [...new Set(__글)] })); console.log('   ', JSON.stringify(went));
  ok('숨이 끝까지 이어진다', a.step === 'back', `${a.step} ${went.숨}번`);
  if (quiet) ok('가만히 있으면 물이 먼저 숨을 쉰다', went.숨 >= 2 && !went.물결 && went.글.some((v) => /다시 들이쉬고/.test(v)), `${went.숨}번`);
  else { ok('손의 숨을 읽어 함께 간다', went.읽은숨 && went.숨 >= 4, JSON.stringify(went.읽은숨)); ok('숨마다 물결 소리가 난다', went.물결 >= 3, went.물결); ok('세 숨 뒤에 눈을 감으라 하고 화면이 어두워진다', went.글.some((v) => /눈을 감고/.test(v)) && went.빛 < 0.3, went.빛); }
  await page.waitForFunction(() => !document.getElementById('again').hidden && __물.s.step === 'rest', null, { timeout: 26000 }).catch(() => {});
  a = await see(); console.log('   ', JSON.stringify(a)); ok('끝에 숨이 어땠는지 말해 준다', /길어졌어요|다녀갔어요/.test(a.say) && a.rings === 2, a.say); ok('눈을 감은 사람에게만 눈을 뜨라고 한다', (await page.evaluate(() => __글.some((v) => /눈을 떠/.test(v)))) === (!quiet && kind !== '아이폰'), '');
  ok('화면이 다시 밝다', a.light > 0.95, a.light); ok('처음부터 단추가 나온다', a.again); ok('안내 글과 겹치지 않는다', !a.hint, a.hint);
  if (['안드로이드', '안드로이드안누름', '아이폰', '아이폰밀기', '아이폰늦음'].includes(kind)) {
    const first = await page.evaluate(() => { const t2 = performance.now(); window.__손 = () => { const t = (performance.now() - t2) / 1000; return [5 * Math.sin(t * 2), 8 * Math.sin(t * 2.6)]; }; return __물.s.rings; });
    await page.waitForTimeout(2600); await page.evaluate(() => { window.__손 = () => [0, 0]; });
    await page.waitForFunction((n) => __물.s.rings > n, first, { timeout: 12000 }).catch(() => {});
    const now = await page.evaluate(() => __물.s.rings); ok('다시 기울였다 가만히 들면 다음 음이 난다', first === 2 && now === 3, `${first} → ${now}`);
  }
  if (phone) {
    const words = () => page.evaluate(() => __물.words()), kept = await words(), was = page.viewportSize(); await page.setViewportSize({ width: was.height, height: was.width }); await page.waitForTimeout(600); await page.setViewportSize(was); await page.waitForTimeout(900);
    const now = await words(); ok('눕혔다 세워도 사라진 글은 돌아오지 않고, 있던 글은 그대로 있다', kept < 0.02 ? now < 0.02 : kept > 0.9 && now > 0.9, `${kept.toFixed(2)} → ${now.toFixed(2)}`);
  }
  if (kind === '안드로이드') await page.evaluate(() => { window.__손 = () => [-10, 0]; });      // 처음부터를 누를 때는 폰을 다른 자세로 들고 있기도 한다
  if (a.again) { await page.waitForTimeout(kind === '안드로이드' ? 1500 : 700); if (phone) await page.tap('#again'); else await page.click('#again'); await page.waitForTimeout(quiet ? 1500 : 400); a = await see(); ok('처음으로 돌아간다', a.step === 'hold' && !a.again, a.step); if (quiet) ok('처음부터를 누른 손길에 소리도 켜진다', a.sound); }
  if (kind === '안드로이드') { await page.waitForTimeout(4600); a = await see(); ok('다른 자세로 처음부터를 눌러도 가만히 있으면 첫 글이 남는다', a.step === 'hold' && await page.evaluate(() => __물.words() > 0.5), `${a.step} ${a.x} ${a.y}`); }
  if (kind === '마우스') {                                    // 기기가 칠한 바닥의 일부를 잃어도 저절로 낫는다
    const floor = (wipe) => page.evaluate((wipe) => {
      const { gl, floorFb, floorSize: [W, H] } = __물.pic, was = gl.getParameter(gl.FRAMEBUFFER_BINDING), v = new Float32Array(4); gl.bindFramebuffer(gl.FRAMEBUFFER, floorFb);
      if (wipe) { gl.enable(gl.SCISSOR_TEST); gl.scissor(W >> 2, H >> 2, W >> 1, H >> 1); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.disable(gl.SCISSOR_TEST); }
      gl.readBuffer(gl.COLOR_ATTACHMENT2); gl.readPixels(W >> 1, H >> 1, 1, 1, gl.RGBA, gl.FLOAT, v); gl.bindFramebuffer(gl.FRAMEBUFFER, was); return v[3];
    }, wipe);
    const whole = await floor(), torn = await floor(true); await page.waitForTimeout(4000); const healed = await floor(); ok('바닥 그림이 지워져도 저절로 다시 칠한다', whole === 1 && torn === 0 && healed === 1, `${whole} → ${torn} → ${healed}`);
  }
  if (kind === '손끝') {                                      // 소리 장치를 여느라 화면이 붙들리면 click이 1초 넘게 늦게 온다. 그래도 한 손길은 한 번만 듣는다
    await page.evaluate(() => document.getElementById('sound').addEventListener('pointerup', () => { const t = performance.now(); while (performance.now() - t < 1300); }));
    const was = await page.getAttribute('#sound', 'aria-pressed'); await page.tap('#sound'); await page.waitForTimeout(400); const now = await page.getAttribute('#sound', 'aria-pressed');
    ok('click이 늦게 와도 소리 단추는 한 번만 듣는다', was !== now, `${was} → ${now}`);
    const cdp = await ctx.newCDPSession(page), box = await page.locator('#sound').boundingBox(), at = { x: box.x + box.width / 2, y: box.y + box.height / 2 }, touch = (type, points) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points });
    await touch('touchStart', [at]); for (let i = 1; i < 9; i++) await touch('touchMove', [{ x: at.x, y: at.y + i * 22 }]); await touch('touchEnd', []); await page.waitForTimeout(1700); const left = await page.getAttribute('#sound', 'aria-pressed');
    await page.evaluate(() => { window.__누름 = 0; document.getElementById('sound').addEventListener('click', () => { window.__누름++; }); });   // 가장자리에서 조금만 나가면 떼는 자리가 밖이어도 click이 온다
    const low = box.y + box.height - 1; for (let i = 0; i < 3 && !await page.evaluate(() => window.__누름); i++) { await touch('touchStart', [{ x: at.x, y: low }]); await touch('touchMove', [{ x: at.x, y: low + 3 }]); await touch('touchEnd', []); await page.waitForFunction(() => window.__누름 > 0, null, { timeout: 3000 }).catch(() => {}); }   // 이 PC가 바쁘면 click이 늦게 오거나, 길게 누른 것이 되어 아예 오지 않는다. 그때는 다시 누른다
    await page.waitForTimeout(300);
    const edge = await page.getAttribute('#sound', 'aria-pressed'), clicks = await page.evaluate(() => window.__누름); ok('가장자리에서 조금 밀어 나가 떼도 그대로다', edge === left && clicks === 1, `${left} → ${edge}, 뒤따른 click ${clicks}`);
    await page.evaluate(() => document.getElementById('sound').click()); const read = await page.getAttribute('#sound', 'aria-pressed'); ok('밖으로 밀어 그만두면 그대로이고, 그다음 화면 읽기의 누름은 듣는다', left === now && read !== now, `${now} → ${left} → ${read}`); await page.evaluate(() => document.getElementById('sound').click());
    await page.focus('#sound'); await page.keyboard.press('Enter'); await page.waitForTimeout(200); const key = await page.getAttribute('#sound', 'aria-pressed'); ok('글쇠로도 켜고 끈다', key === was, `${now} → ${key}`);
  }
  const f = await page.evaluate(() => __장.sort((x, y) => x - y)); 
  console.log(`    한 장의 간격 가운데 ${f[f.length >> 1].toFixed(1)}, 느린 5% ${f[Math.floor(f.length * 0.95)].toFixed(1)}밀리초, ${f.length}장(이 PC, 다른 일이 도는 중)`);
  ok('콘솔에 탈이 없다', !logs.length, logs.join(' / ').slice(0, 500));
  console.log(bad ? `${kind}: 탈 ${bad}` : `${kind}: 모두 좋음`);
  clearTimeout(kill); await browser.close(); server.close(); process.exit(bad ? 1 : 0);
})().catch((e) => { console.log('[탈]', e.message); process.exit(1); });
