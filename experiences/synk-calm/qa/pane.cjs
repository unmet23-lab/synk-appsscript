// 유리창(김 서린 창)을 하나씩 해 본다: 열기, 적기, 걷힘, 입김, 다녀오기, 도움 전화, 소리, 글쇠, 드문 손길, 끊긴 그림 장치, 늦는 파일, 돌리기.
// 숨을 이끌지 않는 방이라 hands.cjs의 차례(고르기, 읽기, 이끌기, 끝)가 없다. 손짓은 진짜 빠르기로 넣고, 걷히는 서른여덟 초만 방의 시간을 앞당긴다(run)
let PART = '';
let flaw = console.log;
const ok = (name, pass, more = '') => { const line = `[${PART}] ${name}${more !== '' ? ` (${typeof more === 'string' ? more : JSON.stringify(more)})` : ''}`; if (pass) console.log(`좋음 ${line}`); else flaw(`흠   ${line}`); };
const S = (pg, fn, arg) => pg.evaluate(fn, arg);
const nap = (pg, ms) => pg.waitForTimeout(ms);
const till = (pg, fn, arg = null, ms = 9000) => pg.waitForFunction(fn, arg, { timeout: ms, polling: 50 }).then(() => true, () => false); // 화면이 숨은 동안에는 그림의 박자가 서 있어 시계로 본다

const HINT = { sound: '창을 톡 건드리면 소리가 켜져요', first: '적은 말은 어디에도 남지 않아요', hand: '창에 손끝으로 적어 보세요', mouse: '마우스를 누른 채 적어 보세요', again: '창을 꾹 누르면 김이 다시 서려요', flat: '이 기기에서는 멈춘 그림만 보여요' };
const PHONE = [390, 844, { phone: true, scale: 2 }];

const where = (pg) => S(pg, () => { const d = window.__synkCalmDebug; return [d.getView(), d.getOpenDrawer() || '-', d.isMenuOpen() ? '메뉴' : '-', d.getState().status, history.state?.calm || 0].join(' '); });
const settled = (pg, room = 'window') => pg.waitForFunction((r) => { const c = document.querySelector('.calm'); return c.dataset.room === r && c.dataset.ready === 'true' && !document.querySelector('.cover'); }, room, { timeout: 25000 });
/** 지금 방의 형편 한 벌 */
const see = (pg) => S(pg, () => {
  const { own: { room }, sound } = window.__synkCalmDebug;
  const { S: s, hands, hint } = room;
  const t = sound.getTelemetry();
  const round = (v) => Math.round(v * 100) / 100;
  return {
    now: round(s.now), wrote: s.wrote, shut: round(s.shut), clear: round(s.clear), breath: Boolean(s.breath), hands: hands.size, hint: hint.classList.contains('on') ? hint.textContent : '',
    sound: t.contextState, engaged: t.engaged, rubbing: sound.room?.hands.size ?? -1, air: Boolean(sound.room?.air), rung: sound.room?.rung ?? -1, buzz: window.__buzz?.length ?? 0,
    edge: [...document.querySelectorAll('.rim')].map((r) => r.dataset.color).join(' '), canvas: document.querySelectorAll('#stage canvas').length,
  };
});
const told = async (pg, text, ms = 9000) => { const come = await till(pg, (t) => { const { hint } = window.__synkCalmDebug.own.room; return hint.classList.contains('on') ? hint.textContent === t : !t; }, text, ms); return come && (await see(pg)).hint === text; };
/** 화면의 한 자리(0에서 1)에 김이 얼마나 서렸나. 0이면 맑고 1이면 가득하다 */
const fog = (pg, x, y) => S(pg, ([u, v]) => {
  const { gl, now } = window.__synkCalmDebug.own.room.pane;
  const out = new Float32Array(4);
  gl.bindFramebuffer(gl.FRAMEBUFFER, now.f);
  gl.readPixels(Math.floor(u * now.w), Math.floor((1 - v) * now.h), 1, 1, gl.RGBA, gl.FLOAT, out);
  return Math.round(out[0] * 1000) / 1000;
}, [x, y]);
/** 방의 시간을 앞당긴다 */
const run = (pg, sec) => S(pg, (n) => { const { room } = window.__synkCalmDebug.own; for (let t = 0; t < n; t += 1 / 60) room.step(1 / 60); room.draw(); }, sec);
/** 앱이 남긴 것 모두. 적기 앞뒤로 같아야 한다 */
const kept = (pg) => S(pg, async () => JSON.stringify([{ ...localStorage }, { ...sessionStorage }, document.cookie, (await indexedDB.databases()).length, (await caches.keys()).length, location.href]));
/** 손끝이 울린 횟수와 밖으로 보낸 것을 센다 */
const SPY = () => {
  window.__buzz = [];
  window.__sent = [];
  navigator.vibrate = (n) => { window.__buzz.push(n); return true; };
  navigator.sendBeacon = (...a) => { window.__sent.push(String(a[0])); return true; };
};
/** 손가락(휴대폰)이나 마우스(PC). 자리는 화면의 몫(0에서 1)으로 적는다 */
async function finger(pg) {
  const { width: w, height: h } = pg.viewportSize();
  const phone = await S(pg, () => navigator.maxTouchPoints > 0);
  const cdp = phone ? await pg.context().newCDPSession(pg) : null;
  const send = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: x * w, y: y * h, id: 1 }] });
  const f = {
    down: (x, y) => (phone ? send('touchStart', x, y) : pg.mouse.move(x * w, y * h).then(() => pg.mouse.down())),
    move: (x, y) => (phone ? send('touchMove', x, y) : pg.mouse.move(x * w, y * h)),
    up: () => (phone ? send('touchEnd') : pg.mouse.up()),
    async tap(x, y) { await f.down(x, y); await nap(pg, 50); await f.up(); },
    /** 물결치듯 가로로 긋는다. 손은 떼지 않는다 */
    async line([x0, y0], [x1, y1], ms = 500) {
      await f.down(x0, y0);
      const n = Math.max(6, Math.round(ms / 16));
      const from = Date.now();
      for (let i = 1; i <= n; i += 1) {
        await f.move(x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * i / n + 14 * Math.sin(i / n * 5) / h);
        await nap(pg, Math.max(0, from + ms * i / n - Date.now()));
      }
    },
    /** 그 획이 지나간 높이. at은 획의 몫(0에서 1) */
    on: (y, at) => y + 14 * Math.sin(at * 5) / h,
  };
  return f;
}
const press = (pg, sel) => (pg.viewportSize().width < 900 ? pg.tap(sel) : pg.click(sel));

/** 첫 화면에서 들어가 적고, 걷히고, 다시 서리고, 돌아오기까지 */
async function visit({ open, out, base }, [w, h, more = {}]) {
  const { phone = false } = more;
  const pg = await open('', w, h, { ...more, init: SPY });
  const asks = [];
  pg.on('request', (r) => asks.push([r.method(), r.url()]));
  const before = await kept(pg);
  await press(pg, '.way.window strong');
  await settled(pg);
  let a = await see(pg);
  ok('이름을 누르면 창이 열린다', (await where(pg)) === 'room - - idle 1' && a.canvas === 1, await where(pg));
  ok('하얗게 서려 있다가 한마디가 비친다', (await fog(pg, 0.5, 0.6)) > 0.98 && await till(pg, () => window.__synkCalmDebug.own.room.S.shut === 0));
  ok('소리가 켜져 있고, 유리 너머에서 풍경이 한 번 운다', await till(pg, () => window.__synkCalmDebug.sound.room.rung === 1) && (await see(pg)).sound === 'running', await see(pg));
  ok('적은 말이 남지 않는다고 먼저 말한다', await told(pg, HINT.first), (await see(pg)).hint);
  ok('손이 없으면 적는 법을 말한다', await told(pg, phone ? HINT.hand : HINT.mouse), (await see(pg)).hint);
  await pg.screenshot({ path: out(`pane-first-${w}.png`) });

  const hand = await finger(pg);
  await hand.tap(0.5, 0.75);
  await nap(pg, 200);
  ok('톡 건드린 것만으로는 적은 것이 되지 않는다', !(await see(pg)).wrote);
  await hand.line([0.25, 0.5], [0.75, 0.5], 700);
  a = await see(pg);
  ok('그은 자리는 맑아지고 그 곁은 그대로 서려 있다', (await fog(pg, 0.5, hand.on(0.5, 0.5))) < 0.15 && (await fog(pg, 0.5, 0.6)) > 0.98, `${await fog(pg, 0.5, hand.on(0.5, 0.5))}, ${await fog(pg, 0.5, 0.6)}`);
  ok('적기 시작하면 처음 글이 덮이고 안내가 물러난다', a.wrote && a.shut > 0.2 && !a.hint, a);
  ok('손끝이 유리를 스치는 소리가 나고, 무음 스위치를 넘어 들린다', a.rubbing === 1 && a.engaged, a);
  ok(phone ? '획이 시작될 때 손에 전한다' : '획이 시작된다', !phone || a.buzz === 1, a.buzz);
  await nap(pg, 1500);
  ok('손이 닿아 있는 동안에는 걷히지 않는다', (await see(pg)).clear === 0);
  await hand.up();
  await nap(pg, 150);
  a = await see(pg);
  ok('손을 떼면 스치는 소리가 멎는다', a.rubbing === 0 && a.hands === 0);
  ok('조금 뒤 위에서부터 걷히기 시작한다', await till(pg, () => window.__synkCalmDebug.own.room.S.clear > 0.2, null, 4000));
  await hand.line([0.3, 0.62], [0.6, 0.62], 300);
  const held = (await see(pg)).clear;
  await nap(pg, 400);
  ok('다시 적는 동안에는 멈춘다', (await see(pg)).clear === held, `${held}`);
  await hand.up();
  await run(pg, 9);
  a = await see(pg);
  ok('위는 걷히고 아래는 아직 서려 있으며, 드러난 풍경이 한 번 운다', (await fog(pg, 0.3, 0.08)) < 0.05 && (await fog(pg, 0.3, 0.92)) > 0.95 && a.rung === 2, `${await fog(pg, 0.3, 0.08)}, ${await fog(pg, 0.3, 0.92)}, ${a.rung}번`);
  await nap(pg, 300);
  await pg.screenshot({ path: out(`pane-half-${w}.png`) });
  const foggy = (await see(pg)).edge;
  await run(pg, 38);
  await nap(pg, 200);
  a = await see(pg);
  ok('다 걷히면 화면 끝의 빛깔도 밤을 따른다', (await fog(pg, 0.5, 0.97)) < 0.05 && (await fog(pg, 0.08, 0.9)) < 0.05 && a.edge === '#07060c #131217' && foggy !== a.edge, `${foggy} → ${a.edge}`);
  ok('다시 서리는 법을 말한다', await told(pg, HINT.again), (await see(pg)).hint);
  await pg.screenshot({ path: out(`pane-night-${w}.png`) });
  const [bx, by] = await S(pg, () => { const { pane: { bell }, w: W, h: H } = window.__synkCalmDebug.own.room; return [bell[0] / W, (bell[1] + bell[2] * 0.4) / H]; });
  const rung = (await see(pg)).rung;
  await hand.tap(bx, by);
  await nap(pg, 120);
  ok('드러난 풍경을 톡 건드리면 운다', (await see(pg)).rung === rung + 1);

  await hand.down(0.5, 0.55);
  await nap(pg, 800);
  a = await see(pg);
  ok('꾹 누르면 입김이 서리고 입김 소리가 난다', a.breath && a.air, a);
  await run(pg, 7);
  ok('화면이 도로 덮인다', (await fog(pg, 0.05, 0.05)) > 0.85 && (await fog(pg, 0.95, 0.95)) > 0.85, `${await fog(pg, 0.05, 0.05)}, ${await fog(pg, 0.95, 0.95)}`);
  await hand.up();
  await nap(pg, 1600);
  a = await see(pg);
  ok('덮이고 나면 저절로 걷히지 않고 적기를 기다린다', a.clear === 0 && !a.air && a.edge === foggy.replace(/^\S+/, '#383a42'), a);
  await hand.line([0.25, 0.4], [0.7, 0.4], 400);
  await hand.up();
  await nap(pg, 100);
  const at = [0.475, hand.on(0.4, 0.5)];
  ok('다시 적힌다', (await fog(pg, ...at)) < 0.2, await fog(pg, ...at));
  ok('적은 것이 어디에도 남지 않고, 주소도 그대로다', (await kept(pg)) === before, `${before} → ${await kept(pg)}`);
  const other = asks.filter(([how, url]) => how !== 'GET' || !url.startsWith(base) || /[?#]/.test(url));
  ok('제 파일을 받는 것 말고는 아무 데도 말을 걸지 않는다', !other.length && !(await S(pg, () => window.__sent.length)), other.map((o) => o.join(' ')).join() || `${asks.length}번`);

  // 다른 앱에 다녀온다
  await S(pg, () => window.__hide(true));
  await nap(pg, 200);
  const gone = await fog(pg, ...at);
  const asleep = await till(pg, () => window.__synkCalmDebug.getTelemetry().contextState === 'suspended', null, 6000);
  await S(pg, () => window.__hide(false));
  ok('다른 앱에 가면 적은 것이 곧바로 사라지고 소리도 물러난다', gone > 0.98 && asleep, `${gone}`);
  ok('돌아오면 소리가 다시 켜진다', await till(pg, () => window.__synkCalmDebug.getTelemetry().contextState === 'running', null, 4000) && (await fog(pg, ...at)) > 0.98);

  // 도움 전화
  const spot = await pg.locator('.own .help').boundingBox();
  await press(pg, '.own .help');
  await nap(pg, 800);
  const near = await S(pg, () => { const d = document.querySelector('#nearSheet'); const b = d.getBoundingClientRect(); const calls = [...d.querySelectorAll('.call')]; return { calls: calls.map((c) => `${c.getAttribute('href')} ${c.textContent}`), in: b.top >= 0 && b.bottom <= innerHeight + 1 && b.left >= -1 && b.right <= innerWidth + 1, least: Math.min(...calls.map((c) => c.getBoundingClientRect().height)), title: d.querySelector('.sheet-title').textContent, focus: d.contains(document.activeElement) }; });
  ok('도움 단추를 누르면 전화 둘이 나온다', near.calls.join() === 'tel:109 109자살예방 상담전화,tel:1577-0199 1577-0199정신건강 위기상담전화' && near.in && near.least >= 44 && near.focus && spot.height >= 38, near);
  await pg.screenshot({ path: out(`pane-near-${w}.png`) });
  await pg.goBack();
  await nap(pg, 900);
  ok('뒤로 가면 도움 창만 닫힌다', (await where(pg)) === 'room - - idle 1' && (await see(pg)).canvas === 1, await where(pg));

  // 더보기와 소리
  await press(pg, '#moreBtn');
  await nap(pg, 400);
  const list = await S(pg, () => [...document.querySelectorAll('#moreMenu button')].filter((b) => b.offsetParent).map((b) => b.querySelector('.menu-label').textContent).join());
  ok('더보기에는 이 방에 맞는 것만 있다', list === '사운드 공간,전체 화면', list);
  await press(pg, '#moreMenu [data-open-sheet="sound"]');
  await nap(pg, 700);
  await S(pg, () => { window.__synkCalmDebug.session.setMix({ layers: { rain: 0.5 } }); });
  await nap(pg, 700);
  const beds = (await S(pg, () => window.__synkCalmDebug.getTelemetry())).beds;
  await S(pg, () => window.__synkCalmDebug.app.sheets.close());
  await nap(pg, 600);
  ok('곁에 빗소리를 깔 수 있다', beds.join() === 'rain' && (await where(pg)) === 'room - - idle 1', `${beds.join()}, ${await where(pg)}`);
  await press(pg, '#mute');
  await hand.line([0.3, 0.7], [0.6, 0.7], 300);
  const mute = await see(pg);
  await hand.up();
  await nap(pg, 1400);
  ok('소리를 끄면 적어도 스치는 소리가 없고, 켜 보라고 조르지 않는다', mute.rubbing === 0 && (await see(pg)).hint !== HINT.sound, mute);
  await press(pg, '#mute');
  await nap(pg, 400);
  await hand.line([0.3, 0.76], [0.6, 0.76], 300);
  ok('다시 켜면 들린다', (await see(pg)).rubbing === 1);
  await hand.up();

  await press(pg, '#backBtn');
  await nap(pg, 1700);
  const home = await S(pg, () => ({ canvas: document.querySelectorAll('#stage canvas, #stage .own').length, playing: [...document.querySelectorAll('.scene video')].filter((v) => !v.paused).length, room: Boolean(window.__synkCalmDebug.own.room), bent: [...document.querySelectorAll('.scene *')].filter((n) => getComputedStyle(n).transform !== 'none').length }));
  ok('첫 화면으로 돌아오면 방을 치우고 되풀이 영상 넷이 다시 돈다', (await where(pg)) === 'home - - idle 0' && !home.canvas && !home.room && !home.bent && home.playing === 4, { ...home, at: await where(pg) });
  ok('첫 화면에서는 소리 장치가 잔다', await till(pg, () => window.__synkCalmDebug.getTelemetry().contextState === 'suspended', null, 5000));
  const saved = JSON.parse((await S(pg, () => localStorage.getItem('synk.calm.v1'))) || '{}');
  ok('이 방에 다녀간 것은 숨의 기록에 남지 않는다', !(saved.history || []).length && !Object.keys(saved.daily || {}).length, JSON.stringify(saved).slice(0, 200));
  await pg.context().close();
}

const parts = {
  phone: (ctx) => visit(ctx, PHONE),
  pc: (ctx) => visit(ctx, [1440, 900]),

  // 자판만으로 들어가 입김을 불고 나온다
  async keys({ open }) {
    const pg = await open();
    const focus = () => S(pg, () => { const a = document.activeElement; return a?.id || a?.dataset.room || a?.className || a?.tagName; });
    await S(pg, () => document.querySelector('.way.window').focus());
    await pg.keyboard.press('Enter');
    await settled(pg);
    await nap(pg, 500);
    const [stand, label] = await S(pg, () => [document.activeElement.tagName, document.activeElement.getAttribute('aria-label')]);
    ok('Enter로 들어서면 창에 초점이 서고, 어떻게 쓰는지 읽어 준다', stand === 'CANVAS' && label.includes('스페이스 막대를 꾹 누르면'), `${stand} ${label}`);
    ok('방의 이름도 읽어 준다', (await S(pg, () => document.querySelector('#room').getAttribute('aria-label'))) === '유리창');
    await pg.keyboard.down('Space');
    await nap(pg, 900);
    const blow = await see(pg);
    await run(pg, 5);
    await pg.keyboard.up('Space');
    ok('스페이스를 누르고 있는 동안만 입김이 서린다', blow.breath && blow.wrote && await till(pg, () => !window.__synkCalmDebug.own.room.S.breath, null, 4000), blow);
    await run(pg, 24);
    ok('놓으면 위에서부터 걷힌다', (await fog(pg, 0.5, 0.2)) < 0.05, await fog(pg, 0.5, 0.2));
    await pg.keyboard.press('Tab');
    const next = await focus();
    await pg.keyboard.press('Space');
    await nap(pg, 700);
    const [opened, inside] = [await where(pg), await S(pg, () => document.querySelector('#nearSheet').contains(document.activeElement))];
    ok('다음 자리는 도움 단추이고, 스페이스를 누르면 입김 대신 도움 창이 열린다', next.includes('help') && opened === 'room near - idle 2' && inside && !(await see(pg)).breath, `${next}, ${opened}`);
    await pg.keyboard.press('Escape');
    await nap(pg, 500);
    ok('Esc로 도움 창만 닫히고 초점이 그 단추로 돌아온다', (await where(pg)) === 'room - - idle 1' && (await focus()).includes('help'), `${await where(pg)}, ${await focus()}`);
    await S(pg, () => document.querySelector('#stage canvas').focus());
    await pg.keyboard.down('Space');
    await nap(pg, 500);
    await S(pg, () => window.dispatchEvent(new Event('blur')));
    ok('누른 채 다른 창으로 가면 입김이 멎는다', await till(pg, () => !window.__synkCalmDebug.own.room.S.breath, null, 4000));
    await pg.keyboard.up('Space');
    await pg.keyboard.press('Escape');
    await nap(pg, 1300);
    ok('Esc로 나오면 들어온 문에 초점이 선다', (await where(pg)) === 'home - - idle 0' && (await focus()) === 'window', `${await where(pg)}, ${await focus()}`);
    await S(pg, () => document.querySelector('.way.curtain').focus());
    await pg.keyboard.press('Enter');
    await settled(pg, 'curtain');
    ok('다른 방의 이름은 그대로 「숨 고르기」다', (await S(pg, () => document.querySelector('#room').getAttribute('aria-label'))) === '숨 고르기');
    await pg.context().close();
  },

  // 첫 화면과 방 사이. 넓어지는 창의 그림과 덮는 그림은 늘 한자리에 겹쳐 있고, 방을 옮겨 다녀도 그림판은 하나다
  async doors({ open }) {
    for (const [w, h, more] of [PHONE, [1440, 900]]) {
      const pg = await open('', w, h, more);
      const cdp = await pg.context().newCDPSession(pg);
      await cdp.send('Animation.enable');
      const slow = (rate) => cdp.send('Animation.setPlaybackRate', { playbackRate: rate });
      await S(pg, () => window.__synkCalmDebug.app.home.stock());
      await nap(pg, 2800);
      /** 넓어지는 창의 그림이, 그 위에 비치는 덮는 그림이나 물러나는 방의 밤과 어긋난 만큼(px). 아무것도 비치지 않으면 0, 움직임이 없으면 -1 */
      const apart = () => S(pg, () => {
        const cover = document.querySelector('.cover');
        if (!cover) return -1;
        const mist = document.querySelector('.mist').getBoundingClientRect();
        const pic = cover.querySelector('img');
        const off = (b) => Math.max(Math.abs(mist.left - b.left), Math.abs(mist.top - b.top), Math.abs(mist.width - b.width), Math.abs(mist.height - b.height));
        const shown = (n) => Number(getComputedStyle(n).opacity) > 0.02;
        const stage = document.querySelector('.stage').getBoundingClientRect();
        const s = stage.width / innerWidth;
        const [left, top, width, height] = ['left', 'top', 'width', 'height'].map((k) => parseFloat(pic.style[k]) * s);
        const room = document.querySelector('.room');
        return Math.max(0, shown(cover) ? off(pic.getBoundingClientRect()) : 0, shown(room) && getComputedStyle(room).visibility === 'visible' ? off({ left: stage.left + left, top: stage.top + top, width, height }) : 0);
      });
      const several = async () => { const list = []; for (let i = 0; i < 5; i += 1) { list.push(await apart()); await nap(pg, 130); } return list; };
      const close = (list) => list.some((v) => v >= 0) && list.every((v) => v < 1.5);
      const whole = async () => (await where(pg)) === 'home - - idle 0' && S(pg, () => !document.querySelector('.cover') && [...document.querySelectorAll('.scene *')].every((n) => getComputedStyle(n).transform === 'none'));
      const show = (list) => list.map((v) => v.toFixed(1)).join();
      await slow(0.25);
      await press(pg, '.way.window strong');
      await nap(pg, 700);
      const came = await several();
      await pg.goBack();
      const went = await several();
      await slow(1);
      await nap(pg, 900);
      ok(`${w}: 들어가다 뒤로 가도 그림이 둘로 보이지 않고 제자리로 돌아온다`, close(came) && close(went) && await whole(), `${show(came)} / ${show(went)}`);
      await press(pg, '.way.window strong');
      await settled(pg);
      await nap(pg, 300);
      await slow(0.25);
      await pg.goBack();
      const left = await several();
      await slow(1);
      await nap(pg, 1200);
      ok(`${w}: 방에서 나올 때도 그림이 둘로 보이지 않는다`, close(left) && await whole(), show(left));

      const go = async (id) => { await S(pg, (r) => window.__synkCalmDebug.app.enter(r), id); await settled(pg, id); await nap(pg, 700); return S(pg, () => { const d = window.__synkCalmDebug; return [document.querySelectorAll('#stage canvas').length, d.own.room ? '유리창' : '', d.getTelemetry().contextState].filter(Boolean).join(' '); }); };
      const trail = [];
      for (const id of ['window', 'noya', 'window', 'strings', 'window']) trail.push(await go(id));
      ok(`${w}: 방을 옮겨 다녀도 그림판은 하나이고 앞 방의 것이 남지 않는다`, trail.join() === '1 유리창 running,1 running,1 유리창 running,1 running,1 유리창 running', trail.join());
      for (let i = 0; i < 6; i += 1) { await S(pg, () => window.__synkCalmDebug.app.goHome()); await nap(pg, 260); await press(pg, '.way.window strong'); await nap(pg, 420); }
      await settled(pg);
      await nap(pg, 900);
      ok(`${w}: 잇달아 드나들어도 창이 온전하다`, (await see(pg)).canvas === 1 && (await fog(pg, 0.5, 0.6)) > 0.98 && (await S(pg, () => document.querySelectorAll('.own').length)) === 1, await where(pg));
      await pg.context().close();
    }
  },

  // 소리는 손님이 손을 댄 그 순간에만 열 수 있다. 아이폰은 0.75초와 45픽셀 안에서 뗀 손길과 단추에만 내준다
  async sound({ open, base }) {
    const APPLE = () => {
      let now = false;
      let from = null;
      const give = () => { now = true; setTimeout(() => { now = false; }, 0); };
      const near = (e) => from && e.timeStamp - from.t <= 750 && Math.hypot(e.clientX - from.x, e.clientY - from.y) <= 45;
      addEventListener('pointerdown', (e) => { from = { t: e.timeStamp, x: e.clientX, y: e.clientY }; }, true);
      addEventListener('pointermove', (e) => { if (from && !near(e)) from = null; }, true);
      addEventListener('pointerup', (e) => { if (near(e)) give(); }, true);
      addEventListener('click', give, true);
      const Real = window.AudioContext;
      window.AudioContext = class extends Real {
        constructor(o) { super(o); this.kept = !now; if (this.kept) super.suspend(); }
        resume() { if (now) this.kept = false; return this.kept ? new Promise(() => {}) : super.resume(); }
      };
      Object.defineProperty(navigator, 'audioSession', { configurable: true, value: { type: 'auto' } });
    };
    const slow = await open('', ...PHONE.slice(0, 2), { ...PHONE[2], init: SPY, net: ['**/assets/window/*.webp', async (r) => { await new Promise((k) => { setTimeout(k, 5000); }); await r.continue().catch(() => {}); }] });
    await slow.goto(`${base}index.html?room=window`, { waitUntil: 'domcontentloaded' });
    await till(slow, () => document.querySelector('#stage canvas'));
    const early = await finger(slow);
    await early.down(0.5, 0.5);
    await nap(slow, 700);
    await early.move(0.6, 0.5);
    const soon = await S(slow, () => [document.querySelector('.calm').dataset.ready, document.elementFromPoint(195, 422)?.className || document.elementFromPoint(195, 422)?.tagName].join());
    await early.up();
    await settled(slow);
    await nap(slow, 900);
    ok('다 열리기 전에 닿은 손길에도 김이 온전하다', soon.startsWith('false') && (await fog(slow, 0.5, 0.6)) > 0.98 && !(await see(slow)).wrote, `${soon} ${await fog(slow, 0.5, 0.6)}`);
    await slow.context().close();

    const pg = await open('?room=window', ...PHONE.slice(0, 2), { ...PHONE[2], init: [SPY, APPLE] });
    const hand = await finger(pg);
    ok('주소로 바로 들어오면 소리 없이 열리고, 손을 대기 전에는 조르지 않는다', (await see(pg)).sound === 'suspended' && await told(pg, HINT.first), await see(pg));
    await hand.line([0.2, 0.5], [0.8, 0.5], 900);
    await hand.up();
    ok('길게 적은 손길로는 켜지지 않아, 톡 건드려 보라고 알린다', await told(pg, HINT.sound, 4000) && (await see(pg)).sound === 'suspended', await see(pg));
    await hand.line([0.2, 0.6], [0.8, 0.6], 900);
    await hand.up();
    await nap(pg, 300);
    ok('또 적어도 알림이 그대로 있다', (await see(pg)).hint === HINT.sound, (await see(pg)).hint);
    await hand.tap(0.5, 0.75);
    ok('톡 한 번에 켜지고 풍경이 울어 알린다', await till(pg, () => { const d = window.__synkCalmDebug; return d.sound.on && d.sound.room.rung === 1; }, null, 4000), await see(pg));
    await nap(pg, 900);
    ok('알림이 물러난다', (await see(pg)).hint !== HINT.sound, (await see(pg)).hint);
    await hand.line([0.2, 0.4], [0.8, 0.4], 500);
    const a = await see(pg);
    const type = await S(pg, () => navigator.audioSession.type);
    await hand.up();
    ok('그 뒤로는 첫 획부터 들리고 무음 스위치를 넘는다', a.rubbing === 1 && type === 'playback', `${type}`);
    await S(pg, () => window.__synkCalmDebug.app.goHome());
    await nap(pg, 1400);
    ok('나오면 스피커를 놓아준다', (await S(pg, () => navigator.audioSession.type)) === 'auto');
    await pg.tap('.way.window strong');
    await settled(pg);
    ok('첫 화면에서 눌러 들어오면 바로 들린다', await till(pg, () => window.__synkCalmDebug.sound.on && window.__synkCalmDebug.sound.room.rung === 1, null, 5000), await see(pg));
    // 오래 손이 없으면 소리를 거두고, 다시 대면 켠다
    await S(pg, () => window.__synkCalmDebug.sound.rest(10));
    const rest = await till(pg, () => window.__synkCalmDebug.getTelemetry().contextState === 'suspended', null, 6000);
    await nap(pg, 1200);
    const nag = (await see(pg)).hint === HINT.sound;
    await hand.tap(0.5, 0.7);
    ok('쉬는 소리는 조르지 않고, 다시 대면 켜진다', rest && !nag && await till(pg, () => window.__synkCalmDebug.sound.on, null, 4000), `${rest} ${nag}`);
    await pg.context().close();

    // 소리를 그냥 내주는 브라우저
    const free = await open('?room=window', 1440, 900, { init: () => { window.__tones = []; const make = AudioContext.prototype.createOscillator; AudioContext.prototype.createOscillator = function () { const o = make.call(this); window.__tones.push(o); return o; }; } });
    await (await free.context().newCDPSession(free)).send('Runtime.evaluate', { expression: 'window.__synkCalmDebug.shell.stir()', userGesture: true });
    const loose = await till(free, () => window.__synkCalmDebug.sound.on && window.__synkCalmDebug.sound.room.full, null, 4000);
    await nap(free, 1500);
    ok('소리를 그냥 내주는 브라우저에서도 손이 닿기 전에는 조용하다', loose && (await see(free)).rung === 0, await see(free));
    await (await finger(free)).tap(0.5, 0.7);
    ok('손이 닿으면 풍경이 운다', await till(free, () => window.__synkCalmDebug.sound.room.rung === 1, null, 3000));
    const tones = [];
    for (const protocolId of ['sleep', 'focus']) {
      await S(free, (id) => window.__synkCalmDebug.app.applyPreset({ protocolId: id, layers: { rain: 0.2 }, binauralEnabled: true }), protocolId);
      await nap(free, 2300);
      tones.push(...await S(free, () => window.__tones.slice(-2).map((o) => Math.round(o.frequency.value))));
    }
    ok('저장한 소리를 고르면 이어폰 주파수도 그 장면의 것이 된다', tones.join() === '136,139,170,184' && (await where(free)) === 'room - - idle 1', tones.join());
    await free.goto(`${base}index.html?room=window`, { waitUntil: 'domcontentloaded' });
    await settled(free);
    await (await free.context().newCDPSession(free)).send('Runtime.evaluate', { expression: 'window.__synkCalmDebug.shell.stir()', userGesture: true });
    await till(free, () => window.__synkCalmDebug.sound.on, null, 4000);
    const beds = () => S(free, () => { const t = window.__synkCalmDebug.getTelemetry(); return [t.contextState, ...t.beds, t.binaural].join(); });
    const calm = await beds();
    await (await finger(free)).tap(0.5, 0.7);
    await nap(free, 300);
    ok('주소로 바로 열면 골라 둔 빗소리와 이어폰 주파수도 첫 손길부터 난다', calm === 'running,false' && (await beds()) === 'running,rain,true', `${calm} → ${await beds()}`);
    await free.context().close();

    const away = await open('', 1440, 900, { net: ['**/assets/window/*.webp', async (r) => { await new Promise((k) => { setTimeout(k, 2500); }); await r.continue().catch(() => {}); }] });
    await S(away, () => { window.__synkCalmDebug.session.setMix({ layers: { rain: 0.6 } }); });
    await away.click('.way.window strong');
    await nap(away, 1200);
    await S(away, () => window.__hide(true));
    await nap(away, 3200);
    const hush = await S(away, () => window.__synkCalmDebug.getTelemetry());
    await S(away, () => window.__hide(false));
    ok('여는 사이에 다른 앱으로 가면 소리가 도로 켜지지 않고, 돌아오면 들린다', hush.resting && await till(away, () => window.__synkCalmDebug.sound.on && !window.__synkCalmDebug.sound.resting, null, 4000), { resting: hush.resting, state: hush.contextState });
    await away.context().close();

    const dumb = await open('?room=window', ...PHONE.slice(0, 2), { ...PHONE[2], init: SPY, net: ['**/assets/window/*.mp3', (r) => r.abort()], quiet: /mp3|소리|decode/i });
    const quiet = await finger(dumb);
    await quiet.line([0.2, 0.5], [0.8, 0.5], 500);
    await quiet.up();
    await nap(dumb, 1500);
    ok('소리 파일이 안 와도 적히고, 켜지지 않을 소리를 켜 보라고 하지 않는다', (await see(dumb)).wrote && (await see(dumb)).hint !== HINT.sound, await see(dumb));
    await dumb.context().close();
  },

  // 그림을 그리지 못하는 기기, 도중에 끊긴 그림 장치, 늦거나 오지 않는 그림
  async broken({ open, out, base }) {
    const pg = await open('', ...PHONE.slice(0, 2), { ...PHONE[2], quiet: /WebGL|그림|webgl/i, init: () => { const real = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (kind, ...a) { return /webgl/.test(kind) ? null : real.call(this, kind, ...a); }; } });
    await pg.tap('.way.window strong');
    await settled(pg);
    const still = () => S(pg, () => { const o = document.querySelector('.own'); const h = o.querySelector('.hint'); return { pic: o.style.backgroundImage.includes('/home/window'), hint: h.classList.contains('on') ? h.textContent : '', size: o.style.backgroundSize, canvas: o.querySelectorAll('canvas').length }; });
    await nap(pg, 500);
    const shown = await still();
    ok('그리지 못하는 기기에서는 멈춘 창을 깔고 까닭을 말한다', shown.pic && shown.hint === HINT.flat && !shown.canvas, shown);
    await pg.screenshot({ path: out('pane-flat.png') });
    await pg.setViewportSize({ width: 844, height: 390 });
    await nap(pg, 500);
    const wide = await still();
    ok('돌리면 가로 그림이 제 비율로 깔린다', wide.pic && Math.abs(wide.size.split(' ').map(parseFloat).reduce((w, h) => w / h) - 1585 / 992) < 0.01, wide.size);
    await pg.tap('.own .help');
    await nap(pg, 700);
    ok('도움 전화는 그대로 열린다', (await where(pg)).startsWith('room near'), await where(pg));
    await S(pg, () => window.__synkCalmDebug.app.sheets.close());
    await nap(pg, 400);
    await pg.keyboard.press('Escape');
    await nap(pg, 1200);
    ok('나오는 길도 그대로다', (await where(pg)).startsWith('home'), await where(pg));
    await pg.context().close();

    const cut = await open('?room=window', 1440, 900, { quiet: /WebGL|그림|webgl|CONTEXT_LOST/i });
    const hand = await finger(cut);
    await hand.line([0.3, 0.5], [0.6, 0.5], 400);
    await hand.up();
    const lose = () => S(cut, () => { document.querySelector('#stage canvas').getContext('webgl2').getExtension('WEBGL_lose_context').loseContext(); });
    await lose();
    await nap(cut, 300);
    const back = await till(cut, () => { const { room } = window.__synkCalmDebug.own; return !room.held && document.querySelectorAll('#stage canvas').length === 1 && !room.pane.gl.isContextLost(); }, null, 12000);
    await nap(cut, 400);
    ok('그림 장치가 끊기면 다시 하얗게 서린 창으로 선다', back && (await fog(cut, 0.45, hand.on(0.5, 0.5))) > 0.98, back);
    await hand.line([0.3, 0.7], [0.6, 0.7], 400);
    await hand.up();
    ok('다시 선 창에도 적힌다', (await fog(cut, 0.45, hand.on(0.7, 0.5))) < 0.2);
    await hand.line([0.3, 0.8], [0.6, 0.8], 400);
    const rubbing = await S(cut, () => window.__synkCalmDebug.sound.room.hands.size);
    await lose();
    await nap(cut, 1500);
    ok('잇달아 끊기면 멈춘 그림으로 바꾼다', await S(cut, () => window.__synkCalmDebug.own.flat && document.querySelector('.own').style.backgroundImage.includes('/home/window')));
    ok('문지르던 소리도 그때 멎는다', rubbing === 1 && !(await S(cut, () => window.__synkCalmDebug.sound.room.hands.size + window.__synkCalmDebug.own.room.hands.size)), rubbing);
    await hand.up();
    await cut.context().close();

    const torn = await open('', 1440, 900, { net: ['**/assets/window/*.webp', (r) => r.abort()], quiet: /그림|webp|image|decode|Failed to fetch/i });
    await torn.click('.way.window strong');
    await settled(torn);
    await nap(torn, 500);
    ok('창밖의 그림이 안 와도 멈춘 창으로 열린다', await S(torn, () => window.__synkCalmDebug.own.flat));
    await torn.context().close();

    // 돌리느라 부른 그림이 뒤늦게 실패한다
    let fall = null;
    const turned = await open('?room=window', ...PHONE.slice(0, 2), { ...PHONE[2], quiet: /그림|webp|image|decode|Failed to fetch/i, net: ['**/assets/window/pc.webp', (r) => { fall = () => r.abort().catch(() => {}); }] });
    const sound = () => S(turned, () => [window.__synkCalmDebug.own.flat, document.querySelectorAll('.own canvas').length, window.__synkCalmDebug.own.room.pane.art].join());
    const swing = async () => { fall = null; await turned.setViewportSize({ width: 844, height: 390 }); for (let i = 0; !fall && i < 60; i += 1) await nap(turned, 50); };
    await swing();
    await turned.setViewportSize({ width: 390, height: 844 });
    await nap(turned, 500);
    await fall();
    await nap(turned, 500);
    ok('돌렸다 도로 세운 뒤 가로 그림이 실패해도 창은 그대로다', (await sound()) === 'false,1,ph', await sound());
    await swing();
    await S(turned, () => window.__synkCalmDebug.app.goHome());
    await turned.setViewportSize({ width: 390, height: 844 });
    await nap(turned, 1200);
    await turned.tap('.way.window strong');
    await settled(turned);
    await fall();
    await nap(turned, 500);
    ok('나갔다 다시 들어온 창은 앞서 부른 그림이 실패해도 그대로다', (await sound()) === 'false,1,ph', await sound());
    await turned.context().close();

    // 창을 잇달아 고치면 같은 그림을 두 번 청한다. 뒤의 것이 먼저 오고 앞의 것이 실패한다
    let older = null;
    const twice = await open('?room=window', ...PHONE.slice(0, 2), { ...PHONE[2], quiet: /그림|webp|image|decode|Failed to fetch/i, net: ['**/assets/window/pc.webp', (r) => { if (older) return r.continue(); older = () => r.abort().catch(() => {}); return undefined; }] });
    await twice.setViewportSize({ width: 844, height: 390 });
    for (let i = 0; !older && i < 60; i += 1) await nap(twice, 50);
    await twice.setViewportSize({ width: 844, height: 342 });
    const drawn = await till(twice, () => { const { room } = window.__synkCalmDebug.own; return room.pane?.art === 'pc' && room.h === 342; });
    await older();
    await nap(twice, 500);
    ok('먼저 청한 그림이 뒤늦게 실패해도 이미 뜬 가로 창은 그대로다', drawn && await S(twice, () => !window.__synkCalmDebug.own.flat && document.querySelectorAll('.own canvas').length === 1), drawn);
    await twice.context().close();

    const bare = await open('?room=window', ...PHONE.slice(0, 2), { ...PHONE[2], quiet: /그림|webp|image|decode|Failed to fetch/i, net: ['**/assets/window/pc.webp', (r) => r.abort()] });
    const wrote = await finger(bare);
    await wrote.line([0.2, 0.5], [0.8, 0.5], 300);
    await wrote.up();
    await bare.setViewportSize({ width: 844, height: 390 });
    ok('적던 창이 멈춘 그림이 되면 적은 자국이 든 그림판도 놓는다', await till(bare, () => { const { own } = window.__synkCalmDebug; return own.flat && !own.room.pane && !document.querySelector('.own canvas'); }));
    await S(bare, () => { window.__hide(true); window.__hide(false); });
    await bare.tap('.own .help');
    ok('그래도 도움 전화는 열린다', await till(bare, () => window.__synkCalmDebug.getOpenDrawer() === 'near', null, 4000), await where(bare));
    await bare.context().close();

    const late = await open('', 1440, 900, { net: ['**/assets/window/*.webp', async (r) => { await new Promise((k) => { setTimeout(k, 2500); }); await r.continue().catch(() => {}); }] });
    await late.click('.way.window strong');
    await nap(late, 1500);
    const waiting = await S(late, () => Boolean(document.querySelector('.cover')));
    await late.keyboard.press('Space');
    ok('열리는 중에 누른 글쇠는 흘려보낸다', !(await S(late, () => window.__synkCalmDebug.own.room.hands.size)));
    await S(late, () => window.__synkCalmDebug.app.goHome());
    await nap(late, 900);
    await late.click('.way.curtain strong');
    await settled(late, 'curtain');
    await nap(late, 2500);
    ok('늦게 열린 창이 다른 방에 놓이지 않는다', waiting && (await S(late, () => [document.querySelector('.calm').dataset.room, document.querySelectorAll('#stage canvas').length, document.querySelectorAll('.own').length].join())) === 'curtain,1,0', await where(late));
    await late.goto(`${base}index.html?room=window&drawer=near`, { waitUntil: 'domcontentloaded' });
    await till(late, () => window.__synkCalmDebug?.getView() === 'room');
    await S(late, () => window.__synkCalmDebug.app.goHome());
    await nap(late, 3400);
    ok('여는 사이에 나가면 주소가 부른 도움 전화도 열리지 않는다', (await where(late)).startsWith('home -'), await where(late));
    await late.context().close();
  },

  // 드문 손길: 미끄러진 톡, 짧은 획, 입김부터 분 손님, 휴대폰을 쥔 엄지, 창이 보이는 채 다른 앱으로
  async odd({ open }) {
    const state = (pg) => S(pg, () => { const { S: s, hands } = window.__synkCalmDebug.own.room; return { wrote: s.wrote, clear: s.clear, breath: Boolean(s.breath && !s.breath.end), hands: hands.size, shut: s.shut }; });
    const pg = await open('?room=window', ...PHONE.slice(0, 2), { ...PHONE[2], init: SPY });
    /** 손가락 여럿을 따로 놓고 떼려고 손길을 그림판에 바로 넣는다 */
    const point = (type, id, x, y) => S(pg, ([t, i, u, v]) => { document.querySelector('.own canvas').dispatchEvent(new PointerEvent(t, { bubbles: true, cancelable: true, pointerId: i, pointerType: 'touch', clientX: u, clientY: v, button: 0, buttons: t === 'pointerup' ? 0 : 1 })); }, [type, id, x, y]);
    const stroke = async (x, y, dx, n = 24) => { await point('pointerdown', 1, x, y); for (let i = 1; i <= n; i += 1) { await point('pointermove', 1, x + dx * i / n, y); await nap(pg, 16); } await point('pointerup', 1, x + dx, y); };
    const blank = () => S(pg, () => { window.__hide(true); window.__hide(false); });
    await nap(pg, 1200);
    const seized = (one) => S(one, () => {
      const c = document.querySelector('.own canvas');
      return ['touchstart', 'touchmove'].filter((type) => {
        const at = [new Touch({ identifier: 9, target: c, clientX: 2, clientY: 300 })];
        const e = new TouchEvent(type, { bubbles: true, cancelable: true, touches: at, targetTouches: at, changedTouches: at });
        c.dispatchEvent(e);
        return e.defaultPrevented;
      });
    });
    ok('손이 닿은 것은 붙들지 않고 쓰는 움직임만 막는다', (await seized(pg)).join() === 'touchmove', await seized(pg));
    const apple = await open('?room=window', ...PHONE.slice(0, 2), { ...PHONE[2], init: () => { const real = CSS.supports.bind(CSS); CSS.supports = (...a) => a[0] === '-webkit-touch-callout' || real(...a); } });
    ok('아이폰에서는 아무것도 막지 않는다(막으면 화면 왼쪽 끝을 밀어 뒤로 갈 수 없다)', !(await seized(apple)).length, await seized(apple));
    await apple.context().close();
    await stroke(190, 560, 7, 2);
    await nap(pg, 200);
    ok('처음 톡 건드린 손이 조금 미끄러져도 적은 것이 되지 않고 안내가 남는다', !(await state(pg)).wrote && await told(pg, HINT.hand), await state(pg));
    await stroke(190, 560, 16, 2);
    await nap(pg, 1700);
    ok('짧게 그은 획도 적은 것이고, 조금 뒤 걷히기 시작한다', (await state(pg)).wrote && (await state(pg)).clear > 0.2, await state(pg));

    /** 번갈아 쓰는 그림판 두 장의 그 자리에 서린 김. x와 y는 화면의 몫이다 */
    const both = (page, x, y) => S(page, ([u, v]) => { const { gl, now, next } = window.__synkCalmDebug.own.room.pane; return [now, next].map((sheet) => { const out = new Float32Array(4); gl.bindFramebuffer(gl.FRAMEBUFFER, sheet.f); gl.readPixels(Math.floor(u * sheet.w), Math.floor((1 - v) * sheet.h), 1, 1, gl.RGBA, gl.FLOAT, out); return Math.round(out[0] * 100) / 100; }); }, [x, y]);
    await blank();
    await stroke(100, 420, 190);
    await nap(pg, 60);
    const inked = await fog(pg, 0.5, 420 / 844);
    await S(pg, () => window.__hide(true));
    const gone = await both(pg, 0.5, 420 / 844);
    await S(pg, () => window.__hide(false));
    ok('다른 앱으로 가는 순간 그림판 두 장에서 모두 지워진다', inked < 0.2 && gone.every((v) => v > 0.99), `${inked} → ${gone.join()}`);

    // 휴대폰을 쥔 엄지가 가장자리에 얹혀 있다
    await point('pointerdown', 2, 14, 700);
    await nap(pg, 120);
    await stroke(100, 300, 190);
    await nap(pg, 700);
    const held = [await state(pg), await fog(pg, 0.5, 300 / 844)];
    ok('엄지가 얹혀 있어도 적은 글이 입김에 덮이지 않는다', held[1] < 0.2 && !held[0].breath && !held[0].hands, held);
    await nap(pg, 1100);
    ok('얹혀만 있는 엄지는 기다리지 않고 걷힌다', (await state(pg)).clear > 0.2, await state(pg));
    await point('pointerup', 2, 14, 700);
    await blank();
    await point('pointerdown', 2, 14, 700);
    await nap(pg, 900);
    const blew = (await state(pg)).breath;
    await stroke(100, 300, 190);
    await nap(pg, 700);
    await stroke(100, 340, 190);
    await nap(pg, 700);
    const stayed = [await state(pg), await fog(pg, 0.5, 340 / 844)];
    ok('엄지가 먼저 얹혀 있어도 적기 시작하면 입김이 멎고 글이 남는다', blew && !stayed[0].breath && stayed[1] < 0.2, stayed);
    await point('pointerup', 2, 14, 700);

    /** 다음 장이 그려지기 전에 끝나는 손길. all은 [종류, 손, x, y]의 묶음 */
    const flash = (all) => S(pg, (list) => { const c = document.querySelector('.own canvas'); for (const [type, id, x, y] of list) c.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: id, pointerType: 'touch', clientX: x, clientY: y, button: 0, buttons: type === 'pointerup' ? 0 : 1 })); }, all);
    await blank();
    await point('pointerdown', 2, 14, 700);
    await nap(pg, 130);
    await flash([['pointerdown', 1, 100, 300], ['pointermove', 1, 160, 300], ['pointerup', 1, 160, 300]]);
    await nap(pg, 2600);
    ok('엄지를 얹은 채 아주 빠르게 그은 획도 걷힌다', (await state(pg)).clear > 0.2 && !(await state(pg)).breath, await state(pg));
    await point('pointerup', 2, 14, 700);
    await blank();
    await point('pointerdown', 1, 110, 410);
    await till(pg, () => Boolean(window.__synkCalmDebug.own.room.S.breath));
    await flash([['pointermove', 1, 210, 410], ['pointerup', 1, 210, 410]]);
    await nap(pg, 2800);
    ok('입김을 불던 손을 한 번 옮겨 찍은 자국도 곧 걷힌다', (await state(pg)).clear > 0.2, await state(pg));

    /** 그림 장치에 남은 것: 판 둘에서 가장 옅은 김과 가장 짙은 물자국, 토막을 담던 자리의 가장 큰 수 */
    const left = () => S(pg, () => {
      const { gl, now, next, segments } = window.__synkCalmDebug.own.room.pane;
      const sheets = [now, next].flatMap(({ f, w, h }) => {
        const out = new Float32Array(w * h * 4);
        gl.bindFramebuffer(gl.FRAMEBUFFER, f);
        gl.readPixels(0, 0, w, h, gl.RGBA, gl.FLOAT, out);
        let [mist, water] = [1, 0];
        for (let i = 0; i < out.length; i += 4) { mist = Math.min(mist, out[i]); water = Math.max(water, out[i + 1], out[i + 2]); }
        return [mist, water];
      });
      gl.bindBuffer(gl.ARRAY_BUFFER, segments);
      const list = new Float32Array(gl.getBufferParameter(gl.ARRAY_BUFFER, gl.BUFFER_SIZE) / 4);
      gl.getBufferSubData(gl.ARRAY_BUFFER, 0, list);
      return [...sheets, list.reduce((a, v) => Math.max(a, Math.abs(v)), 0)].map((v) => Math.round(v * 10000) / 10000).join();
    });
    await blank();
    await stroke(100, 420, 190);
    const full = await left();
    await S(pg, () => window.__hide(true));
    const none = await left();
    await S(pg, () => window.__hide(false));
    ok('다른 앱으로 가면 획의 자리를 담던 곳까지 비운다', full !== none && none === '1,0,1,0,0', `${full} → ${none}`);
    await stroke(100, 420, 190);
    await run(pg, 42);
    await S(pg, () => window.__hide(true));
    const night = await left();
    await S(pg, () => window.__hide(false));
    ok('다 걷힌 밤에 다녀와도 밤은 그대로이고 물자국까지 사라진다', night === '0,0,0,0,0' && (await state(pg)).clear === 38, `${night} ${(await state(pg)).clear}`);
    await pg.context().close();

    const first = await open('?room=window', ...PHONE.slice(0, 2), { ...PHONE[2], init: SPY });
    const hand = await finger(first);
    await hand.down(0.5, 0.6);
    await nap(first, 900);
    await hand.up();
    await nap(first, 700);
    ok('입김부터 불면 처음 글이 덮이고, 적는 법은 그대로 알린다', await till(first, () => window.__synkCalmDebug.own.room.S.shut === 1, null, 4000) && await told(first, HINT.hand), await state(first));
    await run(first, 70);
    await nap(first, 700);
    ok('그대로 두어 다 걷히면 다시 서리는 법을 알린다', (await fog(first, 0.5, 0.5)) < 0.05 && await told(first, HINT.again), (await see(first)).hint);
    await hand.down(0.5, 0.6);
    await nap(first, 700);
    await run(first, 7);
    await hand.up();
    await nap(first, 700);
    await hand.line([0.3, 0.5], [0.7, 0.5], 300);
    await hand.up();
    await run(first, 31);
    await hand.line([0.3, 0.5], [0.7, 0.5], 300);
    await hand.up();
    const late = await told(first, HINT.again, 3000);
    await S(first, () => { window.__hide(true); window.__hide(false); });
    ok('거의 걷힌 창에 적다 다녀와 다시 하얗게 서렸으면 그 안내를 거둔다', late && await told(first, '') && (await fog(first, 0.5, 0.5)) > 0.98, (await see(first)).hint);
    await first.context().close();

    // PC에서는 창이 보이는 채 다른 앱으로 간다
    const pc = await open('?room=window', 1440, 900);
    const mouse = await finger(pc);
    await mouse.line([0.3, 0.6], [0.7, 0.6], 400);
    await mouse.up();
    await nap(pc, 80);
    const wrote = await fog(pc, 0.5, mouse.on(0.6, 0.5));
    await S(pc, () => window.dispatchEvent(new Event('blur')));
    await nap(pc, 700);
    const white = await both(pc, 0.5, mouse.on(0.6, 0.5));
    ok('창이 보이는 채 다른 앱으로 가도 적은 글이 하얗게 덮인다', wrote < 0.2 && white.every((v) => v > 0.99), `${wrote} → ${white.join()}`);
    await mouse.tap(0.5, 0.4);
    await nap(pc, 1700);
    ok('돌아오느라 누른 것은 점으로 남지 않고 창도 그대로다', (await fog(pc, 0.5, 0.4)) > 0.98 && (await state(pc)).clear === 0, await state(pc));
    ok('쉬는 동안에는 화면을 천천히 그린다', await till(pc, () => window.__synkCalmDebug.own.room.pacing.still === true, null, 5000));
    const quick = await S(pc, () => {
      const { room } = window.__synkCalmDebug.own;
      const go = (n) => { for (let i = 0; i < n; i += 1) room.step(1 / 60); };
      const send = (type, x, y) => room.canvas.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 1, pointerType: 'mouse', clientX: x, clientY: y, button: 0 }));
      const line = (y) => { send('pointerdown', 400, y); for (const x of [460, 520, 580]) { send('pointermove', x, y); go(1); } send('pointerup', 580, y); go(1); };
      line(300);
      window.dispatchEvent(new Event('blur'));
      go(8);
      line(600);
      go(28);
      const { gl, now } = room.pane;
      gl.bindFramebuffer(gl.FRAMEBUFFER, now.f);
      return [300, 600].map((y) => { const v = new Float32Array(4); gl.readPixels(Math.floor(500 / room.w * now.w), Math.floor((1 - y / room.h) * now.h), 1, 1, gl.RGBA, gl.FLOAT, v); return Math.round(v[0] * 1000) / 1000; });
    });
    ok('곧바로 돌아와 적으면 앞의 글만 덮이고 새 획은 남는다', quick[0] > 0.98 && quick[1] < 0.2, quick.join());
    await pc.context().close();
  },

  // 돌리기와 움직임을 줄인 기기, 버거운 기기
  async turn({ open }) {
    const pg = await open('?room=window', ...PHONE.slice(0, 2), { ...PHONE[2], init: SPY });
    const hand = await finger(pg);
    await hand.line([0.25, 0.5], [0.75, 0.5], 500);
    await hand.up();
    const shape = () => S(pg, () => { const c = document.querySelector('#stage canvas'); const { pane, w, h } = window.__synkCalmDebug.own.room; return { bent: Math.abs(c.width / c.height / (innerWidth / innerHeight) - 1), art: pane.art, fits: w === innerWidth && h === innerHeight && pane.w === w, away: c.classList.contains('is-away') }; });
    const turn = async (w, h) => { await pg.setViewportSize({ width: w, height: h }); await nap(pg, 230); };
    await turn(844, 390);
    await turn(390, 844);
    await turn(844, 390);
    await nap(pg, 1500);
    const wide = await shape();
    ok('잇달아 돌려도 가로 그림으로 제 비율로 선다', wide.bent < 0.02 && wide.art === 'pc' && wide.fits && !wide.away, wide);
    const over = await finger(pg);
    await over.line([0.4, 0.6], [0.7, 0.6], 400);
    await over.up();
    ok('돌린 창에도 그은 자리에 그대로 적힌다', (await fog(pg, 0.55, over.on(0.6, 0.5))) < 0.2, await fog(pg, 0.55, over.on(0.6, 0.5)));
    await turn(390, 844);
    await nap(pg, 1200);
    const tall = await shape();
    ok('도로 세우면 세로 그림이다', tall.bent < 0.02 && tall.art === 'ph' && tall.fits && !tall.away, tall);
    await pg.context().close();

    const calm = await open('', ...PHONE.slice(0, 2), { ...PHONE[2], reducedMotion: 'reduce', init: SPY });
    const from = Date.now();
    await calm.tap('.way.window strong');
    await settled(calm);
    ok('움직임을 줄인 기기에서는 넓어지는 움직임 없이 연다', Date.now() - from < 6000 && !(await S(calm, () => document.querySelector('.cover'))));
    const soft = await finger(calm);
    await soft.line([0.25, 0.5], [0.75, 0.5], 400);
    await soft.up();
    await run(calm, 40);
    await nap(calm, 1500);
    /** 그림이 서 있는지 두 장을 견준다 */
    const shot = () => S(calm, () => { const { room } = window.__synkCalmDebug.own; room.draw(); const c = Object.assign(document.createElement('canvas'), { width: 195, height: 422 }); const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(room.canvas, 0, 0, 195, 422); return [...g.getImageData(0, 0, 195, 422).data]; });
    const one = await shot();
    await nap(calm, 1600);
    const two = await shot();
    const moved = one.reduce((n, v, i) => n + (Math.abs(v - two[i]) > 12), 0);
    ok('적히고 걷히는 것은 같고, 눈은 내리지 않으며 손을 울리지 않는다', (await fog(calm, 0.5, 0.9)) < 0.05 && moved < 60 && !(await see(calm)).buzz, `${moved}, 울림 ${(await see(calm)).buzz}`);
    await calm.context().close();

    // 버거운 기기: 그리는 데 오래 걸리면 성기게 그리고, 적는 것은 그대로다
    const slow = await open('?room=window', ...PHONE.slice(0, 2), { ...PHONE[2], init: () => { const real = WebGL2RenderingContext.prototype.drawArrays; WebGL2RenderingContext.prototype.drawArrays = function (...a) { if (window.__drag && !this.getParameter(this.FRAMEBUFFER_BINDING)) { const until = performance.now() + window.__drag; while (performance.now() < until); } return real.apply(this, a); }; } });
    await nap(slow, 1200);
    await S(slow, () => { window.__drag = 34; });
    const weak = await finger(slow);
    await weak.line([0.2, 0.5], [0.8, 0.5], 2600);
    await weak.up();
    await nap(slow, 600);
    const grain = await S(slow, () => [window.__synkCalmDebug.own.room.pacing.grain, window.__synkCalmDebug.own.room.pacing.slow]);
    ok('버거운 기기에서도 적히고 화면이 비지 않는다', (await fog(slow, 0.5, weak.on(0.5, 0.5))) < 0.2 && grain[0] <= 1, grain.join());
    await slow.context().close();
  },

  // 보이는 글과 읽어 주는 글
  /**
   * 빠르게 쓸고 나서 곧바로 누른 단추도 눌린다. 크롬은 쓰는 움직임을 막지 않으면 화면이 미끄러지는 줄 알고 1초 남짓 누름을 삼키고, 닫히는 시트의 그늘은 손길을 가로챌 수 있다. 네 방과 쓸어내려 닫는 시트를 함께 본다.
   * 바쁜 기계에서는 고장 난 앱도 눌린다. 떼기 전에 40ms만 멈춰도 크롬은 빠르게 쓴 것으로 치지 않고, 늦게 누르면 미끄러짐이 끝나 있다. 그래서 쓸기는 때를 적어 보내고, 누름은 쪽 안의 시계로 재서 정말 빨랐던 것이 넷이 될 때까지 한다
   */
  async flick({ open }) {
    const hands = async (query, size = PHONE) => {
      const pg = await open(query, ...size);
      const cdp = await pg.context().newCDPSession(pg);
      await S(pg, () => {
        let up = 0;
        window.addEventListener('pointerup', (e) => { if (!e.target.closest('button')) up = e.timeStamp; }, true);
        window.addEventListener('pointerdown', (e) => { window.__tap = { gap: Math.round(e.timeStamp - up), hid: document.querySelector('.calm').dataset.step === 'learn' }; }, true);
      });
      const [w, h] = size;
      const send = (type, at, x, y) => cdp.send('Input.dispatchTouchEvent', { type, ...(at && { timestamp: at }), touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 1 }] });
      /** 72ms 동안 길(폭과 높이의 몫)을 따라 쓸고 8ms 뒤에 떼고, then을 주면 80ms 뒤 그 자리를 톡 누른다. 손은 화면이 답하기를 기다리지 않는다 */
      const swipe = async (path, then = null) => {
        const beat = (ms) => new Promise((r) => { setTimeout(r, ms); });
        const at = Date.now() / 1000 - 0.08;
        const sent = [];
        for (let k = 0; k <= 6; k += 1) {
          const f = k / 6 * (path.length - 1);
          const i = Math.min(Math.floor(f), path.length - 2);
          const [x, y] = [0, 1].map((j) => path[i][j] + (path[i + 1][j] - path[i][j]) * (f - i));
          sent.push(send(k ? 'touchMove' : 'touchStart', at + k * 0.012, x * w, y * h));
        }
        sent.push(send('touchEnd', at + 0.08));
        if (then) { await beat(80); sent.push(send('touchStart', 0, ...then)); await beat(40); sent.push(send('touchEnd', 0)); }
        await Promise.all(sent);
      };
      /** 누를 것(없으면 더보기)의 한가운데. 다른 것이 그 자리를 덮고 있으면 null */
      const spot = (what = '#moreBtn') => S(pg, (q) => { const el = document.querySelector(q); const r = el.getBoundingClientRect(); const [x, y] = [r.left + r.width / 2, r.top + r.height / 2]; return el.contains(document.elementFromPoint(x, y)) ? [x, y] : null; }, what);
      /** 두 손가락을 [처음, 끝]씩 벌리고 얼마나 커졌는지 */
      const pinch = async (...fingers) => {
        const put = (type, f) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: f < 0 ? [] : fingers.map(([a, b], id) => ({ x: a[0] + (b[0] - a[0]) * f, y: a[1] + (b[1] - a[1]) * f, id })) });
        await put('touchStart', 0);
        for (let k = 1; k <= 10; k += 1) await put('touchMove', k / 10);
        await put('touchEnd', -1);
        await nap(pg, 500);
        return S(pg, () => window.visualViewport.scale);
      };
      return { pg, send, swipe, spot, pinch };
    };
    const four = async ({ pg, swipe }, at, from, to, ready) => {
      const tries = [];
      const soon = () => tries.filter((t) => t.gap < 400);
      for (let i = 0; i < 24 && soon().length < 4; i += 1) {
        await ready();
        await swipe([from, to], at);
        const hit = await till(pg, () => window.__synkCalmDebug.isMenuOpen(), null, 2500);
        const { gap, hid } = await S(pg, () => window.__tap);
        if (hit || !hid) tries.push({ hit, gap }); // 숨을 읽는 동안에는 더보기를 일부러 감춘다. 그 자리를 누른 것은 세지 않는다
        await S(pg, () => window.__synkCalmDebug.app.menus.hide());
        await nap(pg, 500);
      }
      return [soon().length === 4 && tries.every((t) => t.hit), `곧바로 누른 ${soon().length}번 가운데 ${soon().filter((t) => t.hit).length}번, 뗀 뒤 누르기까지 ${tries.map((t) => t.gap).join()}ms`];
    };
    for (const room of ['window', 'curtain', 'strings', 'noya']) {
      const it = await hands(`?room=${room}`);
      const at = await it.spot();
      const [from, to] = [[0.15, 0.5], [0.87, 0.5]];
      const ready = async () => { for (let i = 0; i < 100 && !await it.spot(); i += 1) await nap(it.pg, 200); };
      await it.swipe([from, to]); // 커튼은 첫 손길에 숨을 읽기 시작하며 더보기를 잠시 감춘다. 돌아온 뒤에 잰다
      await nap(it.pg, 700);
      ok(`${room}: 빠르게 쓸고 곧바로 누른 단추가 눌린다`, ...await four(it, at, from, to, ready));
      await it.pg.context().close();
    }
    const it = await hands('?room=window');
    const at = await it.spot();
    const show = async () => { await S(it.pg, () => { if (!window.__synkCalmDebug.getOpenDrawer()) window.__synkCalmDebug.app.sheets.show('near'); }); await nap(it.pg, 900); };
    await show();
    const top = await S(it.pg, () => (document.querySelector('#nearSheet .sheet-head').getBoundingClientRect().top + 12) / window.innerHeight);
    ok('시트를 휙 쓸어내려 닫고 곧바로 누른 단추가 눌린다', ...await four(it, at, [0.5, top], [0.5, Math.min(0.98, top + 0.3)], show));

    // 같은 순간에 열고 닫으며 더보기 자리에 무엇이 있는지 본다. 첫 장을 그리기 전에도, 옅어지는 동안에도 맞아야 한다
    const turns = await S(it.pg, async ([x, y]) => {
      const { sheets } = window.__synkCalmDebug.app;
      const under = () => (document.elementFromPoint(x, y)?.closest('#moreBtn') ? '단추' : '그늘');
      const rest = () => new Promise((r) => { setTimeout(r, 900); });
      if (sheets.open) { sheets.close(); await rest(); }
      const seen = [];
      sheets.show('near'); seen.push(under());
      sheets.close(); seen.push(under());
      await rest(); seen.push(document.querySelector('#drawerScrim').hidden && document.querySelector('#nearSheet').hidden ? '치움' : '남음');
      return seen.join(' ');
    }, at);
    ok('그늘은 시트를 여는 순간부터 닫는 순간까지만 손길을 받는다', turns === '그늘 단추 치움', turns);
    await it.pg.context().close();

    // 급할 때 누르는 전화다. 휴대폰을 눕혀도, 글을 어떻게 쓸고 눌러도 걸려야 하고, 두 손가락으로 벌리면 커져야 한다
    for (const [name, size] of [['세운 휴대폰', PHONE], ['눕힌 휴대폰', [739, 256]]]) {
      const near = await hands('?room=window', size);
      const [w, h] = size;
      await S(near.pg, () => document.addEventListener('click', (e) => { if (e.target.closest('a.call')) { e.preventDefault(); window.__calls += 1; } }, true));
      const lay = async () => { await S(near.pg, () => { window.__calls = 0; if (!window.__synkCalmDebug.getOpenDrawer()) window.__synkCalmDebug.app.sheets.show('near'); }); await nap(near.pg, 900); };
      await lay();
      const [mid, line] = await near.spot('#nearSheet .part-hint');
      const [x0, x1, y, up] = [mid / w - 0.4 * Math.min(1, 390 / w), mid / w + 0.4 * Math.min(1, 390 / w), line / h, 21 / h];
      const call = await near.spot('#nearSheet a.call');
      for (const [what, path] of [['옆으로 쓸고', [[x0, y], [x1, y]]], ['살짝 올렸다가 옆으로 쓸고', [[x0, y], [x0 + 8 / w, y - up], [x1, y - up]]]]) {
        await lay();
        await near.swipe(path, call);
        await nap(near.pg, 900);
        const rang = await S(near.pg, () => `전화 ${window.__calls}번, 시트 ${window.__synkCalmDebug.getOpenDrawer()}`);
        ok(`${name}: 도움 전화의 글을 ${what} 곧바로 누른 전화가 걸린다`, rang === '전화 1번, 시트 near', rang);
      }
      await lay();
      const title = await near.spot('#nearSheet .sheet-title');
      // 세우면 제목 줄은 시트를 끌어 닫는 자리라 글 위에서만, 눕히면 한 손가락이 제목에 닿아도 커진다
      const scale = await near.pinch(...(w < h ? [[[mid - 40, line], [mid - 150, line]], [[mid + 40, line], [mid + 150, line]]] : [[title, [title[0] - 180, title[1]]], [call, [call[0] + 60, h - 8]]]));
      ok(`${name}: 도움 전화를 두 손가락으로 벌리면 커진다`, scale > 1.5, scale.toFixed(2));
      await near.pg.context().close();
    }

    // 도움 단추를 누르고 0.2초 만에 쓸어 닫은 뒤 곧바로 다시 누른다. 두 번 톡톡을 거르는 때(0.45초) 안이라 때를 적어 보낸다
    const { pg, send, spot } = await hands('?room=window');
    const help = await spot('.help');
    const t0 = Date.now() / 1000;
    await send('touchStart', t0, ...help); await send('touchEnd', t0 + 0.04);
    await till(pg, () => window.__synkCalmDebug.getOpenDrawer() === 'near' && document.querySelector('#nearSheet .sheet-head').getBoundingClientRect().top < window.innerHeight * 0.75);
    const grip = await S(pg, () => document.querySelector('#nearSheet .sheet-head').getBoundingClientRect().top + 12);
    for (let k = 0; k <= 6; k += 1) await send(k ? 'touchMove' : 'touchStart', t0 + 0.2 + k * 0.012, PHONE[0] / 2, grip + 220 * k / 6);
    await send('touchEnd', t0 + 0.28);
    const shut = await till(pg, () => !window.__synkCalmDebug.getOpenDrawer(), null, 1500);
    await send('touchStart', t0 + 0.38, ...help); await send('touchEnd', t0 + 0.42);
    ok('열자마자 쓸어 닫은 시트를 같은 단추로 곧바로 다시 연다', shut && await till(pg, () => window.__synkCalmDebug.getOpenDrawer() === 'near', null, 2000), shut ? '' : '쓸어 닫히지 않았다');
    await pg.context().close();

    // 숨을 이끄는 동안에는 톡이 단추를 감춘다. 쓸었다가 제자리로 돌아온 손길까지 톡으로 세면 곧바로 누른 멈춤이 사라진다
    for (const room of ['curtain', 'strings', 'noya']) {
      const lead = await hands(`?room=${room}&view=session`);
      let hit = false;
      let i = 0;
      for (; i < 3 && !hit; i += 1) {
        if (i) await lead.pg.touchscreen.tap(PHONE[0] / 2, PHONE[1] * 0.4);
        await till(lead.pg, () => document.querySelector('.calm').dataset.awake === 'true');
        await nap(lead.pg, 700);
        const pause = await lead.spot('#pause');
        if (pause) { await lead.swipe([[0.15, 0.5], [0.8, 0.5], [0.15, 0.5]], pause); hit = await till(lead.pg, () => window.__synkCalmDebug.getState().status === 'paused', null, 1500); }
      }
      ok(`${room}: 숨을 이끄는 동안 쓸고 곧바로 누른 잠시 멈춤이 눌린다`, hit, `${i}번째`);
      await lead.pg.context().close();
    }
  },

  async words({ open }) {
    const pg = await open('?room=window', 1440, 900);
    const never = ['\u2014', '\u00B7', '입증', '개선', '효과', '촉진', '진단', '비밀', '상담해 드', '드려요', '봐요', 'undefined', 'NaN', 'null'];
    const all = await S(pg, () => { window.__synkCalmDebug.app.sheets.show('near'); const text = (n) => `${n.innerText} ${[...n.querySelectorAll('[aria-label]')].map((a) => a.getAttribute('aria-label')).join(' ')}`; return [...document.querySelectorAll('.own, #nearSheet, .way.window')].map(text).join('\n'); });
    const bad = never.filter((w) => all.includes(w));
    ok('피하기로 한 말이 없다', !bad.length && all.length > 150, `${bad.join()} ${all.length}자`);
    ok('상담이나 치료를 대신하지 않는다고 밝힌다', all.includes('이 앱은 상담이나 치료를 대신하지 않아요.') && all.includes('두 곳 모두 밤낮없이 전화를 받아요.'));
    await pg.context().close();
  },
};

module.exports = { parts: Object.keys(parts), run: (name, ctx) => { PART = name; flaw = ctx.flaw; return parts[name](ctx); } };
