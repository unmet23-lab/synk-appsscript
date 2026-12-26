// 손으로 하는 일을 하나씩 눌러 본다. 손짓과 소리는 진짜 빠르기로, 오래 걸리는 숨은 앱의 시계를 빨리 돌려(__speed) 본다
let PART = '';
let flaw = console.log;
const ok = (name, pass, more = '') => { const line = `[${PART}] ${name}${more !== '' ? ` (${more})` : ''}`; if (pass) console.log(`좋음 ${line}`); else flaw(`흠   ${line}`); };
const S = (pg, fn, arg) => pg.evaluate(fn, arg);
const nap = (pg, ms) => pg.waitForTimeout(ms);
const speed = (pg, rate) => S(pg, (r) => globalThis.__speed(r), rate);

/** 지금 어디에 있는지 한 줄로: 화면, 단계, 열린 시트, 메뉴, 세션, 쌓인 뒤로 가기 */
const where = (pg) => S(pg, () => { const d = window.__synkCalmDebug; return [d.getView(), d.getStep(), d.getOpenDrawer() || '-', d.isMenuOpen() ? '메뉴' : '-', d.getState().status, history.state?.calm || 0].join(' '); });
/** 큰 글과 작은 글. 물러나 있으면 빈 글 */
const said = (pg) => S(pg, () => { const e = document.querySelector('#say'); if (!e.classList.contains('on')) return ''; const [a, b] = e.children; return [a.querySelector('.whole')?.textContent ?? a.textContent, b.textContent].filter(Boolean).join(' / '); });
/** 숨이 갈릴 때는 글이 0.2초쯤 비었다가 바뀐다. 그 찰나를 보았으면 조금 뒤에 다시 본다 */
const cued = async (pg, list) => { let now = await said(pg); for (let i = 0; i < 12 && !list.includes(now); i += 1) { await nap(pg, 120); now = await said(pg); } return now; };
const focus = (pg) => S(pg, () => { const a = document.activeElement; return a && a !== document.body ? a.id || a.dataset.room || a.dataset.id || a.dataset.sec || a.dataset.layerKey || a.dataset.openSheet || a.className || a.tagName : ''; });
const sound = (pg) => S(pg, () => window.__synkCalmDebug.getTelemetry());
const state = (pg) => S(pg, () => { const s = window.__synkCalmDebug.getState(); return { status: s.status, scene: s.protocolId, chosen: s.chosenSec, clock: s.clockSec, left: s.remainingSec, breath: s.breath?.i ?? -1, mix: s.mix, first: s.course?.list[0] ?? null, result: s.lastResult }; });
const kept = (pg) => S(pg, () => ({ ...JSON.parse(localStorage.getItem('synk.calm.v1') || '{}'), ...JSON.parse(localStorage.getItem('synk.calm.choice') || '{}') }));
const step = (pg, name, ms = 25000) => pg.waitForFunction((s) => window.__synkCalmDebug.getStep() === s, name, { timeout: ms });
const settled = (pg, room) => pg.waitForFunction((r) => { const d = window.__synkCalmDebug; return d.app.root.dataset.ready === 'true' && d.app.root.dataset.room === r && !document.querySelector('.cover'); }, room, { timeout: 25000 });
const press = (pg, sel) => (pg.viewportSize().width < 900 ? pg.tap(sel) : pg.click(sel));
async function enter(pg, room) { await press(pg, `.way.${room} strong`); await settled(pg, room); }

/** 손가락이나 마우스로 n번 숨 쉰다. 커튼은 누르고 떼고, 가야금과 노야는 쓸어 올리고 내린다. 붐비는 PC에서는 손이 늦어져서, 시작한 때와 실제로 숨 하나에 걸린 초를 돌려준다 */
async function breathe(pg, room, n, inn = 1.5, out = 1.9) {
  const { width: w, height: h } = pg.viewportSize();
  const x = w * (room === 'noya' && w > 900 ? 0.72 : 0.62);
  const [low, high] = [h * 0.66, h * 0.36];
  const touch = w < 900 ? await pg.context().newCDPSession(pg) : null;
  const at = (type, y) => touch.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
  const down = (y) => (touch ? at('touchStart', y) : pg.mouse.move(x, y).then(() => pg.mouse.down()));
  const move = (y) => (touch ? at('touchMove', y) : pg.mouse.move(x, y));
  const up = () => (touch ? at('touchEnd') : pg.mouse.up());
  const slide = async (a, z, ms) => {
    const steps = Math.round(ms / 40);
    const from = Date.now();
    for (let i = 1; i <= steps; i += 1) {
      await move(a + (z - a) * (0.5 - 0.5 * Math.cos(Math.PI * i / steps)));
      const wait = from + i * 40 - Date.now();
      if (wait > 0) await nap(pg, wait);
    }
  };
  const t0 = Date.now();
  if (room === 'curtain') for (let i = 0; i < n; i += 1) { await down(h * 0.5); await nap(pg, inn * 1000); await up(); await nap(pg, out * 1000); } else {
    await down(low);
    for (let i = 0; i < n; i += 1) { await slide(low, high, inn * 1000); await slide(high, low, out * 1000); }
    await up();
  }
  return { from: t0 / 1000, each: (Date.now() - t0) / 1000 / n };
}
/** 빈 자리를 톡 건드린다 */
async function tap(pg) {
  const { width: w, height: h } = pg.viewportSize();
  if (w < 900) await pg.touchscreen.tap(w * 0.62, h * 0.5); else await pg.mouse.click(w * 0.62, h * 0.5, { delay: 60 });
}
/** 만지지 않고 이끄는 숨으로 들어간다 */
async function begin(pg) { await S(pg, () => document.querySelector('#begin').click()); await step(pg, 'lead'); }
/** 이끄는 동안 글이 숨마다 어떻게 바뀌는지 적는다 */
const watch = (pg) => S(pg, () => {
  window.__said = [];
  clearInterval(window.__watch);
  window.__watch = setInterval(() => {
    const d = window.__synkCalmDebug; const e = document.querySelector('#say'); const { b } = d.shell.S;
    if (d.getStep() !== 'lead' || !b || !e.classList.contains('on')) return;
    const [big, small] = e.children;
    const line = `${b.i}:${[big.querySelector('.whole')?.textContent ?? big.textContent, small.textContent].filter(Boolean).join(' / ')}`;
    if (window.__said.at(-1) !== line) window.__said.push(line);
  }, 40);
});
const heard = (pg) => S(pg, () => window.__said);

/** 방 하나를 처음부터 끝까지: 열기, 손에서 숨 읽기, 이끌기, 톡, 멈춤, 끝, 답, 한 번 더 */
async function visit({ open, out }, room, words, size = [1440, 900]) {
  const phone = size[0] < 900;
  const pg = await open('', ...size, { phone, scale: phone ? 2 : 1 });
  await enter(pg, room);
  await nap(pg, 900);
  const [here, line, quiet] = [await where(pg), await said(pg), await sound(pg)];
  ok('누르면 방이 열리고 고르는 화면이다', here === 'room pick - - idle 1' && line === words.pick, `${here}, ${line}`);
  ok('들어서면 방의 소리가 작게 난다', quiet.contextState === 'running' && quiet.open && !quiet.engaged, `${quiet.contextState}`);
  await pg.screenshot({ path: out(`${room}-pick-${size[0]}.png`) });

  const one = await breathe(pg, room, 1);
  ok('손을 대면 읽기로 넘어가고 스피커를 잡는다', (await where(pg)).startsWith('room learn') && (await sound(pg)).engaged, await where(pg));
  const told = await said(pg);
  const two = await breathe(pg, room, room === 'curtain' ? 2 : 1);
  await step(pg, 'lead', 9000);
  await nap(pg, 500);
  const read = await S(pg, () => window.__synkCalmDebug.shell.natural);
  const first = await said(pg);
  const s = await state(pg);
  const gap = two.from - one.from; // 첫 숨이 시작한 때부터 다음 숨이 시작한 때까지
  const did = room === 'curtain' ? (gap + two.each) / 2 : gap;
  ok('쉰 대로 지금 숨을 읽는다', read && Math.abs(read.period - did) < 0.4 && first.startsWith(`지금 숨은 ${read.period.toFixed(1)}초 / ${words.grow}`), `${read?.period.toFixed(2)}초(쉰 것은 ${did.toFixed(2)}초), ${told} → ${first}`);
  ok('첫 숨은 읽은 그 숨이다', Math.abs(s.first.inn + s.first.out - read.period) < 0.01 && Math.abs(s.first.inn / (s.first.inn + s.first.out) - read.share) < 0.01, `${s.first.inn.toFixed(2)} + ${s.first.out.toFixed(2)}`);
  const [min, sec] = (await S(pg, () => document.querySelector('#left').textContent)).match(/\d+/g).map(Number);
  ok('남은 시간은 고른 시간보다 길게 보이지 않는다', min * 60 + sec <= s.chosen && min * 60 + sec > s.chosen - 20, `${min}:${sec}, 고른 것은 ${s.chosen}초`);
  await watch(pg);
  await speed(pg, 5);
  await pg.waitForFunction(() => window.__synkCalmDebug.shell.S.b?.i >= 5, null, { timeout: 20000 });
  await speed(pg, 1);
  const lines = await heard(pg);
  const at = (i) => lines.filter((l) => l.startsWith(`${i}:`)).map((l) => l.slice(l.indexOf(':') + 1));
  ok('읽은 숨을 알려 준 뒤 셋째 숨까지 글이 함께 이끈다', at(1).includes(words.out) && at(2).includes(words.inn) && at(2).includes(words.out), JSON.stringify(lines).slice(0, 300));
  ok('넷째 숨에 눈을 감아도 된다고 알린다', at(3).some((l) => l === `이제 눈을 감아도 됩니다 / ${words.eyes}`), at(3).join(' | '));
  await nap(pg, 700);
  ok('그 뒤로는 글이 물러난다', (await said(pg)) === '', await said(pg));

  const awake = () => S(pg, () => ({ on: document.querySelector('.calm').dataset.awake === 'true', seen: Number(getComputedStyle(document.querySelector('.run')).opacity) > 0.5, left: document.querySelector('#left').textContent }));
  await pg.waitForFunction(() => document.querySelector('.calm').dataset.awake === 'false', null, { timeout: 12000 });
  await tap(pg);
  await nap(pg, 900);
  const [shown, again] = [await awake(), await cued(pg, [words.inn, words.out])];
  ok('톡 건드리면 남은 시간과 단추와 숨의 글이 나온다', shown.on && shown.seen && /^\d+:\d\d 남음$/.test(shown.left) && [words.inn, words.out].includes(again), `${JSON.stringify(shown)} ${again}`);
  await pg.screenshot({ path: out(`${room}-lead-${size[0]}.png`) });
  await nap(pg, 4900);
  ok('가만히 두면 다시 물러난다', !(await awake()).on);
  await tap(pg);
  await nap(pg, 600);
  await press(pg, '#pause');
  await nap(pg, 900);
  const [stopped, resting] = [await state(pg), await sound(pg)];
  await nap(pg, 700);
  const still = await state(pg);
  const label = () => S(pg, () => document.querySelector('#pause').textContent);
  ok('멈추면 숨과 소리가 함께 선다', stopped.status === 'paused' && still.clock === stopped.clock && resting.contextState === 'suspended' && (await label()) === '이어서 하기' && (await said(pg)).startsWith('잠시 멈췄어요'), `${resting.contextState}, ${await label()}, ${await said(pg)}`);
  await press(pg, '#pause');
  await pg.waitForFunction(() => window.__synkCalmDebug.getTelemetry().contextState === 'running', null, { timeout: 6000 }).catch(() => {}); // 붐비는 PC에서는 소리 장치가 늦게 깨어난다
  const back = await state(pg);
  ok('이어 가면 멈춘 자리부터 이어진다', back.status === 'running' && back.clock >= still.clock && back.clock - still.clock < 6 && (await sound(pg)).contextState === 'running' && (await label()) === '잠시 멈춤', `${still.clock.toFixed(1)} → ${back.clock.toFixed(1)}초`);

  await S(pg, () => window.__synkCalmDebug.shell.keep(false));
  await speed(pg, 24);
  await pg.waitForFunction(() => window.__synkCalmDebug.getState().elapsedSec > 45, null, { timeout: 20000 });
  await speed(pg, 1);
  await pg.waitForFunction(() => document.querySelector('.calm').dataset.awake === 'false', null, { timeout: 9000 }); // 나와 있을 때 톡 건드리면 도로 들어간다
  await tap(pg);
  await nap(pg, 500);
  await press(pg, '#stop');
  await step(pg, 'end', 4000);
  await nap(pg, 1500);
  const end = await S(pg, () => ({ hills: document.querySelectorAll('#chart path').length, ask: !document.querySelector('#ask').hidden, go: [...document.querySelectorAll('.go button')].filter((b) => !b.hidden).map((b) => b.textContent).join() }));
  const r = (await state(pg)).result;
  ok('그만하면 끝 화면에 두 숨의 언덕과 물음이 선다', (await said(pg)) === `${words.half} / 숨이 ${r.first.toFixed(1)}초에서 ${r.last.toFixed(1)}초로 길어졌습니다` && end.hills === 2 && end.ask && end.go === '한 번 더,처음으로', `${await said(pg)} ${JSON.stringify(end)}`);
  const slot = await pg.locator('#answer').boundingBox();
  if (phone) await pg.touchscreen.tap(slot.x + slot.width * 0.76, slot.y + slot.height / 2); else await pg.mouse.click(slot.x + slot.width * 0.76, slot.y + slot.height / 2);
  await nap(pg, 300);
  const log = (await kept(pg)).history.at(-1);
  ok('고른 답과 숨이 기록에 남는다', (await S(pg, () => document.querySelector('#answerSay').textContent)) === '차분해짐' && log.rating === 4 && log.room === room && log.first === Math.round(read.period * 10) / 10 && log.last > log.first, JSON.stringify(log));
  await pg.screenshot({ path: out(`${room}-end-${size[0]}.png`) });
  await press(pg, '#again');
  await nap(pg, 700);
  const next = await state(pg);
  ok('한 번 더는 읽어 둔 숨에서 다시 이끈다', next.status === 'running' && Math.abs(next.first.inn + next.first.out - read.period) < 0.01);
  await pg.keyboard.press('Escape');
  await nap(pg, 500);
  ok('숨을 다 쉬기 전에 Esc를 누르면 끝 화면 없이 고르는 화면이다', (await where(pg)).startsWith('room pick') && (await kept(pg)).history.length === 1, await where(pg));
  await press(pg, '#backBtn');
  await nap(pg, 1600);
  const home = await S(pg, () => ({ canvas: document.querySelectorAll('#stage canvas').length, playing: [...document.querySelectorAll('.scene video')].filter((v) => !v.paused).length }));
  ok('첫 화면으로 돌아오면 방을 치우고 되풀이 영상이 다시 돈다', (await where(pg)) === 'home pick - - idle 0' && !home.canvas && home.playing === 4, `${await where(pg)} ${JSON.stringify(home)}`);
  await nap(pg, 1600);
  ok('첫 화면에서는 소리 장치가 잔다', (await sound(pg)).contextState === 'suspended', (await sound(pg)).contextState);
  await pg.context().close();
}

const CURTAIN = { pick: '커튼이 숨을 쉬고 있어요 / 들이쉬며 천을 지그시 누르고, 내쉬며 손을 떼세요', grow: '바람과 함께 조금씩 늘려 볼게요', inn: '들이쉬며 지그시 눌러요', out: '내쉬며 손을 떼요', eyes: '맑은 소리가 나면 천천히 내쉬세요', half: '여기까지 쉬었습니다' };
const STRINGS = { pick: '줄을 하나 튕겨 보세요 / 튕기면 숨 고르기가 시작됩니다', grow: '음을 하나씩 덜어 내며 늘려 볼게요', inn: '들이쉬며 쓸어 올려요', out: '내쉬며 쓸어 내려요', eyes: '올라가면 들이쉬고 내려오면 내쉽니다', half: '여기까지 쉬었습니다' };
const NOYA = { pick: '노야가 자고 있어요 / 등을 천천히 쓸어 보세요', grow: '노야와 함께 조금씩 늘려 볼게요', inn: '들이쉬며 쓸어 올려요', out: '내쉬며 쓸어 내려요', eyes: '고르릉 소리가 숨을 알려 드려요', half: '노야는 계속 자고 있어요' };

const parts = {
  curtain: (ctx) => visit(ctx, 'curtain', CURTAIN),
  strings: (ctx) => visit(ctx, 'strings', STRINGS),
  noya: (ctx) => visit(ctx, 'noya', NOYA),
  curtainPhone: (ctx) => visit(ctx, 'curtain', CURTAIN, [390, 844]),
  stringsPhone: (ctx) => visit(ctx, 'strings', STRINGS, [390, 844]),
  noyaPhone: (ctx) => visit(ctx, 'noya', NOYA, [390, 844]),

  // 자판만으로 첫 화면에서 끝까지
  async keys({ open, out }) {
    const pg = await open();
    const order = [];
    for (let i = 0; i < 5; i += 1) { await pg.keyboard.press('Tab'); order.push(await focus(pg)); }
    ok('첫 화면의 Tab 차례', order.join() === 'recordsBtn,curtain,window,strings,noya', order.join());
    const spots = () => S(pg, () => [...document.querySelectorAll('.way strong')].map((n) => { const r = n.getBoundingClientRect(); return [r.left, r.width].map((v) => Math.round(v * 10) / 10).join('+'); }).join());
    const placed = await spots();
    const bold = () => S(pg, () => Number(getComputedStyle(document.activeElement.querySelector('strong') || document.activeElement.querySelector('[data-label]') || document.activeElement).fontWeight));
    await pg.keyboard.press('Shift+Tab');
    const heavy = await bold();
    await S(pg, () => document.activeElement.blur());
    ok('초점은 굵기로 보이고 자리는 밀리지 않는다', heavy >= 800 && placed === (await spots()), `${heavy}`);
    await S(pg, () => document.querySelector('.way.strings').focus());
    await pg.keyboard.press('Enter');
    await settled(pg, 'strings');
    await nap(pg, 300);
    ok('Enter로 들어서면 고른 장면에 초점이 선다', (await focus(pg)) === 'focus', await focus(pg));
    await pg.keyboard.press('ArrowRight');
    await nap(pg, 300);
    ok('방향키로 장면을 고른다', (await state(pg)).scene === 'recover' && (await focus(pg)) === 'recover', (await state(pg)).scene);
    await pg.keyboard.press('ArrowLeft');
    await S(pg, () => document.querySelector('#len [aria-checked="true"]').focus());
    await pg.keyboard.press('ArrowLeft');
    ok('방향키로 길이를 고른다', (await state(pg)).chosen === 180, String((await state(pg)).chosen));
    await S(pg, () => document.activeElement.blur());
    await pg.keyboard.press('Space');
    await nap(pg, 500);
    ok('스페이스로 시작한다', (await where(pg)).startsWith('session lead - - running'), await where(pg));
    await pg.keyboard.press('Space');
    await nap(pg, 200);
    const paused = (await state(pg)).status;
    await pg.keyboard.press('Space');
    await nap(pg, 200);
    ok('스페이스로 멈추고 잇는다', paused === 'paused' && (await state(pg)).status === 'running', paused);
    await speed(pg, 8);
    await pg.waitForFunction(() => document.querySelector('.calm').dataset.awake === 'false');
    await speed(pg, 1);
    await pg.keyboard.press('Tab');
    await nap(pg, 700);
    const run = await S(pg, () => [document.activeElement.id, Number(getComputedStyle(document.querySelector('.run')).opacity)]);
    ok('물러난 단추도 Tab을 누르면 나와 초점을 받는다', run[0] === 'pause' && run[1] > 0.5, run.join());
    await pg.screenshot({ path: out('keys-lead.png') });
    await speed(pg, 30);
    await pg.waitForFunction(() => window.__synkCalmDebug.getState().elapsedSec > 40);
    await speed(pg, 1);
    await pg.keyboard.press('Escape');
    await step(pg, 'end');
    await nap(pg, 1400);
    ok('Esc로 그만두면 끝 화면이고 한 번 더에 초점이 선다', (await focus(pg)) === 'again', await focus(pg));
    await S(pg, () => document.querySelector('#answer').focus());
    await pg.keyboard.press('Enter');
    const mid = (await kept(pg)).history.at(-1).rating;
    await pg.keyboard.press('ArrowRight');
    ok('답은 방향키로 고르고 가운데는 Enter로 고른다', mid === 3 && (await kept(pg)).history.at(-1).rating === 4, `${mid} → ${(await kept(pg)).history.at(-1).rating}`);
    await pg.keyboard.press('Escape');
    await nap(pg, 500);
    const mids = await where(pg);
    await pg.keyboard.press('Escape');
    await nap(pg, 1200);
    ok('Esc로 한 단계씩 돌아가고 들어온 문에 초점이 선다', mids.startsWith('room pick') && (await where(pg)).startsWith('home') && (await focus(pg)) === 'strings', `${mids} → ${await where(pg)}, ${await focus(pg)}`);

    // 커튼은 스페이스를 누르고 있는 동안이 들숨이다
    await S(pg, () => document.querySelector('.way.curtain').focus());
    await pg.keyboard.press('Enter');
    await settled(pg, 'curtain');
    await S(pg, () => document.activeElement.blur());
    for (let i = 0; i < 3; i += 1) { await pg.keyboard.down('Space'); await nap(pg, 1400); await pg.keyboard.up('Space'); await nap(pg, 1700); }
    await step(pg, 'lead', 9000);
    const read = await S(pg, () => window.__synkCalmDebug.shell.natural?.period);
    ok('커튼은 스페이스를 누르고 떼는 것으로 숨을 읽는다', Math.abs(read - 3.1) < 0.45, `${read?.toFixed(2)}초`);
    await pg.context().close();
  },

  // 더보기, 사운드 공간, 저장한 소리, 이완 안내, 근거, 기록
  async sheets({ open, out }) {
    const pg = await open('?room=noya&mode=recover');
    await nap(pg, 400);
    await S(pg, () => document.querySelector('#moreBtn').focus());
    await pg.keyboard.press('Enter');
    await nap(pg, 400);
    const list = () => S(pg, () => [...document.querySelectorAll('#moreMenu button')].filter((b) => b.offsetParent).map((b) => b.querySelector('.menu-label').textContent).join());
    ok('깊은 이완의 더보기에는 신체 이완 안내가 있다', (await list()) === '사운드 공간,신체 이완 안내,회복 기록,작동 원리와 논문 근거,전체 화면', await list());
    ok('첫 줄에 초점이 선다', (await focus(pg)) === 'sound', await focus(pg));
    await pg.keyboard.press('ArrowDown');
    await pg.keyboard.press('Enter');
    ok('안내를 켜면 남겨 둔다', (await S(pg, () => document.querySelector('#guideBtn').getAttribute('aria-checked'))) === 'true' && (await kept(pg)).prefs.guide === true);
    await pg.keyboard.press('Escape');
    await nap(pg, 400);
    ok('Esc로 닫히고 여는 단추로 돌아온다', (await focus(pg)) === 'moreBtn' && (await where(pg)).startsWith('room pick - -'), await where(pg));
    await S(pg, () => window.__synkCalmDebug.shell.choose('sleep'));
    await pg.click('#moreBtn');
    await nap(pg, 400);
    ok('밤의 전환에서는 안내가 없다', !(await list()).includes('신체 이완 안내'), await list());

    // 사운드 공간
    await pg.click('#moreMenu [data-open-sheet="sound"]');
    await nap(pg, 700);
    const bar = (key) => pg.locator(`#soundDrawer [data-layer-key="${key}"]`).boundingBox();
    const slot = await bar('rain');
    await pg.mouse.click(slot.x + slot.width * 0.5, slot.y + slot.height / 2);
    await nap(pg, 900);
    const wet = await sound(pg);
    const row = await S(pg, () => { const n = document.querySelector('[data-layer-key="rain"]'); return [n.value, n.nextElementSibling.textContent, n.closest('.fader').classList.contains('is-on')].join(); });
    ok('막대를 고르면 그 소리가 깔린다', wet.beds.join() === 'rain' && Math.abs(wet.mix.layers.rain - 0.5) < 0.04 && wet.engaged && row === `${Math.round(wet.mix.layers.rain * 100)},${Math.round(wet.mix.layers.rain * 100)},true`, `${wet.beds} ${row}`);
    await S(pg, () => document.querySelector('[data-layer-key="brown"]').focus());
    for (let i = 0; i < 3; i += 1) await pg.keyboard.press('ArrowRight');
    ok('막대는 방향키로도 움직인다', Math.abs((await state(pg)).mix.layers.brown - 0.03) < 0.001);
    await pg.click('#binauralSwitch');
    await nap(pg, 200);
    ok('이어폰 입체 주파수를 켠다', (await sound(pg)).binaural && (await S(pg, () => document.querySelector('#binauralSwitch').getAttribute('aria-checked'))) === 'true');
    await pg.fill('#presetNameInput', '비 오는 밤');
    await pg.keyboard.press('Enter');
    await nap(pg, 200);
    const saved = await S(pg, () => [...document.querySelectorAll('.preset-go')].map((n) => n.innerText.replace(/\s+/g, ' ')).join());
    ok('지금 소리를 이름 붙여 저장한다', saved === '비 오는 밤 밤의 전환', saved);
    await pg.screenshot({ path: out('sheet-sound.png') });
    await S(pg, () => { const s = window.__synkCalmDebug.session; s.setMix({ layers: { rain: 0, brown: 0 }, binauralEnabled: false }); });
    await nap(pg, 1900);
    ok('끈 소리는 사그라든 뒤 치운다', !(await sound(pg)).beds.length && !(await sound(pg)).binaural, (await sound(pg)).beds.join());
    await S(pg, () => window.__synkCalmDebug.shell.choose('recover'));
    await pg.click('.preset-go');
    await nap(pg, 400);
    const applied = await state(pg);
    ok('저장한 소리를 고르면 소리와 장면이 함께 온다', applied.scene === 'sleep' && Math.abs(applied.mix.layers.rain - 0.5) < 0.04 && applied.mix.binauralEnabled, `${applied.scene} ${applied.mix.layers.rain}`);
    // 시트 안에서 Tab이 돈다
    const spots = new Set();
    let out1 = false;
    for (let i = 0; i < 16; i += 1) { await pg.keyboard.press('Tab'); spots.add(await focus(pg)); out1 ||= await S(pg, () => !document.querySelector('#soundDrawer').contains(document.activeElement)); }
    ok('시트가 열려 있는 동안 Tab은 그 안에서만 돈다', !out1 && spots.size > 8, String(spots.size));
    await pg.click('.preset-del');
    await nap(pg, 200);
    ok('저장한 소리를 지운다', !(await kept(pg)).presets.length && (await S(pg, () => document.querySelector('#presetList').textContent)).includes('아직 없습니다'));
    const { engaged } = await sound(pg);
    await pg.mouse.click(300, 450); // 가림막
    await nap(pg, 700);
    ok('가림막을 누르면 닫히고, 고르는 화면이면 스피커를 놓는다', (await where(pg)).startsWith('room pick - -') && engaged && !(await sound(pg)).engaged && (await S(pg, () => document.querySelector('#soundDrawer').hidden)), await where(pg));

    // 안내는 넷째 숨부터 글로 나온다
    await S(pg, () => { const d = window.__synkCalmDebug; d.session.setMix({ layers: { rain: 0 }, binauralEnabled: false }); d.shell.choose('recover'); });
    await begin(pg);
    await watch(pg);
    await speed(pg, 10);
    await pg.waitForFunction(() => window.__synkCalmDebug.getState().elapsedSec > 95, null, { timeout: 20000 });
    await speed(pg, 1);
    const lines = (await heard(pg)).map((l) => l.replace(/^\d+:/, ''));
    ok('이완 안내가 40초마다 다음 곳으로 옮겨 간다', lines.some((l) => l.includes('미간을 넓히고')) && lines.some((l) => l.includes('어금니 사이에')), lines.slice(-4).join(' | '));

    // 숨 쉬는 중에 소리를 열어도 숨은 이어진다
    await tap(pg);
    await nap(pg, 500);
    await pg.click('#moreBtn');
    await nap(pg, 300);
    await pg.click('#moreMenu [data-open-sheet="science"]');
    await nap(pg, 700);
    const paper = await S(pg, () => document.querySelector('#scienceModal').innerText);
    ok('근거는 고른 장면의 것이고 숨은 뒤에서 이어진다', paper.includes('깊은 이완') && paper.includes('Lehrer et al. (2020)') && paper.includes('SYNK Calm 자체를 시험한 것이 아닙니다') && (await state(pg)).status === 'running');
    await pg.screenshot({ path: out('sheet-science.png') });
    await pg.keyboard.press('Escape');
    await nap(pg, 700);
    ok('닫으면 숨만 남는다', (await where(pg)).startsWith('session lead - - running'), await where(pg));
    await pg.context().close();

    // 휴대폰의 시트는 아래에서 오르고 머리를 끌어내려 닫는다
    const ph = await open('?room=curtain', 390, 844, { phone: true, scale: 2 });
    await ph.tap('#moreBtn');
    await nap(ph, 400);
    await ph.tap('#moreMenu [data-open-sheet="records"]');
    await nap(ph, 800);
    const empty = await S(ph, () => document.querySelector('#recordsDrawer').innerText);
    ok('처음 온 손님의 기록에는 어떻게 쌓이는지 적혀 있다', empty.includes('30초 넘게 숨을 이어 가면 여기에 쌓입니다') && empty.includes('기록 대기'));
    const cdp = await ph.context().newCDPSession(ph);
    await S(ph, () => Promise.all(document.querySelector('#recordsDrawer').getAnimations().map((a) => a.finished))); // 다 올라온 뒤에 잡는다
    const head = await ph.locator('#recordsDrawer .sheet-head').boundingBox();
    const T = (type, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: 120, y }] });
    await T('touchStart', head.y + 20);
    for (let i = 1; i <= 8; i += 1) { await T('touchMove', head.y + 20 + i * 22); await nap(ph, 16); }
    await T('touchEnd');
    await nap(ph, 700);
    ok('머리를 끌어내리면 닫힌다', (await where(ph)).startsWith('room pick - -'), await where(ph));
    await ph.context().close();
  },

  // 다시 온 손님: 장면, 길이, 소리, 안내, 음소거를 기억하고 옛 기록도 읽는다
  async saved({ open, out }) {
    const pg = await open();
    await enter(pg, 'noya');
    ok('노야는 밤의 전환, 15분으로 열린다', (await state(pg)).scene === 'sleep' && (await state(pg)).chosen === 900, JSON.stringify([(await state(pg)).scene, (await state(pg)).chosen]));
    await pg.click('#scenes [data-id="recover"]');
    await nap(pg, 400);
    await pg.click('#len [data-sec="1200"]');
    await pg.click('#mute');
    await nap(pg, 400);
    const quiet = await S(pg, () => [document.querySelector('#mute').textContent.trim(), document.querySelector('#mute').getAttribute('aria-pressed'), document.querySelector('#mute').getAttribute('aria-label')].join());
    ok('소리를 끄면 단추가 그렇게 말한다', quiet === '소리 꺼짐,true,소리 켜기' && (await sound(pg)).muted, quiet);
    await S(pg, () => window.__synkCalmDebug.session.setMix({ layers: { wind: 0.4 } }));
    const two = await open('?room=noya', 1440, 900, { context: pg.context() });
    const again = await state(two);
    ok('다시 열어도 고른 장면과 길이와 소리가 그대로다', again.scene === 'recover' && again.chosen === 1200 && again.mix.layers.wind === 0.4 && (await sound(two)).muted, `${again.scene} ${again.chosen} ${again.mix.layers.wind}`);
    await begin(two);
    await watch(two);
    await speed(two, 6);
    await two.waitForFunction(() => window.__synkCalmDebug.shell.S.b?.i >= 5, null, { timeout: 25000 });
    await speed(two, 1);
    const lines = await heard(two);
    ok('소리를 끈 손님에게는 글이 끝까지 이끌고, 눈을 감으라고 하지 않는다', lines.some((l) => l.startsWith('5:들이쉬며') || l.startsWith('4:내쉬며')) && lines.some((l) => l.includes('소리를 켜면 눈을 감고도 따라올 수 있어요')) && !lines.some((l) => l.includes('눈을 감아도')), lines.slice(-4).join(' | '));
    await tap(two);
    await nap(two, 500);
    await two.click('#mute');
    await nap(two, 600);
    ok('숨 쉬다 소리를 켜면 들린다', !(await sound(two)).muted && (await sound(two)).contextState === 'running');
    await pg.context().close();

    // 옛 앱의 기록과 저장한 소리
    const old = await open('', 1440, 900, { init: () => {
      const d = new Date();
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      localStorage.setItem('synk.calm.v1', JSON.stringify({ version: 2, daily: { [key]: { seconds: 540, sessions: 2 } }, streak: { count: 2, lastDate: key }, history: [{ protocolId: 'recover', dominantLayer: 'rain', date: key, completedSec: 540, rating: 5 }], mixes: { recover: { layers: { brown: 0.8, breathWave: 0 } } }, presets: [{ id: 'p1', name: '옛 소리', protocolId: 'recover', layers: { rain: 0.6, breathWave: 0 }, binauralEnabled: false }] }));
    } });
    await old.click('#recordsBtn');
    await nap(old, 900);
    const text = await S(old, () => document.querySelector('#recordsDrawer').innerText.replace(/\s+/g, ' '));
    ok('옛 앱에서 쌓은 기록이 그대로 보인다', text.includes('이번 주 회복 시간 9분') && text.includes('깊은 이완') && text.includes('맑고 가벼움') && text.includes('평균 5'), text.slice(0, 160));
    await old.screenshot({ path: out('sheet-records.png') });
    await old.keyboard.press('Escape');
    await nap(old, 600);
    ok('첫 화면의 기록은 닫으면 기록 단추로 돌아온다', (await focus(old)) === 'recordsBtn', await focus(old));
    await enter(old, 'curtain');
    await S(old, () => window.__synkCalmDebug.app.sheets.show('presets'));
    await nap(old, 600);
    await old.click('.preset-go');
    await nap(old, 300);
    const mix = (await state(old)).mix.layers;
    ok('옛 저장한 소리는 곁 소리만 옮기고 방의 소리는 끄지 않는다', mix.rain === 0.6 && mix.breathWave === 1 && mix.brown === 0, JSON.stringify(mix));
    await old.context().close();
  },

  // 끝까지 마친 숨: 끝 음, 3분 식히기, 밤의 전환은 잦아든 채로
  async end({ open, out }) {
    const pg = await open('?room=strings&mode=focus');
    await begin(pg);
    await speed(pg, 60);
    await step(pg, 'end', 30000);
    await speed(pg, 1);
    await nap(pg, 900);
    const go = await S(pg, () => [...document.querySelectorAll('.go button')].filter((b) => !b.hidden).map((b) => b.textContent).join());
    const r = (await state(pg)).result;
    ok('초점 모으기 10분을 마치면 3분 식히기를 먼저 권한다', go === '커튼으로 3분 식히기,한 번 더' && r.completed && (await said(pg)).startsWith('열두 줄이 고요해졌어요'), `${go}, ${await said(pg)}`);
    ok('끝 음이 나고 소리 장치는 조금 뒤에 잔다', (await sound(pg)).contextState === 'running');
    await pg.screenshot({ path: out('end-cool.png') });
    await pg.click('#cool');
    await settled(pg, 'curtain');
    await nap(pg, 400);
    const cool = await state(pg);
    ok('식히기를 누르면 커튼에서 과열 식히기 3분이 선다', cool.scene === 'reset' && cool.chosen === 180 && (await where(pg)).startsWith('room pick'), `${cool.scene} ${cool.chosen} ${await where(pg)}`);
    ok('권한 장면을 손님이 고른 것으로 남기지 않는다', !(await kept(pg)).prefs.scene.curtain, JSON.stringify((await kept(pg)).prefs));
    await pg.context().close();

    const late = await open('?room=noya&mode=sleep');
    await begin(late);
    await speed(late, 60);
    await late.waitForFunction(() => window.__synkCalmDebug.getState().remainingSec < 25, null, { timeout: 30000 });
    await speed(late, 1);
    await nap(late, 700);
    const low = await sound(late);
    ok('밤의 전환은 끝나기 전에 소리가 잦아든다', low.fade < 0.3 && low.masterGain < 0.35, `${low.fade.toFixed(2)} ${low.masterGain.toFixed(2)}`);
    await speed(late, 20);
    await step(late, 'end', 12000);
    await speed(late, 1);
    const after = [];
    for (let i = 0; i < 6; i += 1) { await nap(late, 300); after.push((await sound(late)).level); }
    await nap(late, 1300);
    ok('끝 음으로 깨우지 않고 소리 장치까지 잔다', Math.max(...after) < 0.004 && (await sound(late)).contextState === 'suspended' && (await said(late)).startsWith('노야가 깊이 잠들었어요'), `${Math.max(...after).toFixed(4)} ${(await sound(late)).contextState}`);
    await late.click('#homeBtn');
    await nap(late, 1200);
    ok('처음으로를 누르면 첫 화면이다', (await where(late)) === 'home pick - - idle 0', await where(late));
    await late.context().close();

    // 온전한 숨은 쉬었지만 30초를 못 채운 숨에는 답을 여쭙지 않는다
    const brief = await open('?room=curtain');
    await begin(brief);
    await speed(brief, 6);
    await brief.waitForFunction(() => window.__synkCalmDebug.getState().elapsedSec > 12);
    await speed(brief, 1);
    await S(brief, () => window.__synkCalmDebug.session.stop());
    await nap(brief, 700);
    ok('짧게 쉰 숨은 기록하지 않고 묻지 않는다', (await S(brief, () => document.querySelector('#ask').hidden)) && !((await kept(brief)).history || []).length);
    await brief.context().close();
  },

  // 휴대폰의 뒤로 가기는 열린 것을 하나씩 닫는다
  async back({ open }) {
    const pg = await open('', 390, 844, { phone: true, scale: 2 });
    const back = async () => { await pg.goBack().catch(() => {}); await nap(pg, 900); };
    // 상태 줄과 주소창의 색. 안드로이드와 iOS 18까지는 theme-color를, 26부터는 화면 끝에 붙박인 띠의 바탕색을 띠가 새로 생길 때만 본다
    const bar = () => S(pg, () => {
      const hex = (v) => `#${v.match(/\d+/g).slice(0, 3).map((n) => Number(n).toString(16).padStart(2, '0')).join('')}`;
      const rims = [...document.querySelectorAll('.rim')];
      const ends = rims.map((n) => hex(n.style.backgroundColor));
      const told = [document.querySelector('meta[name="theme-color"]').content, hex(getComputedStyle(document.body).backgroundColor)];
      const old = rims.some((n) => window.__rims?.includes(n));
      window.__rims = rims;
      return `${ends.join(' ')}${ends.join() === told.join() ? '' : ` ≠ ${told.join(' ')}`}${old ? ' 옛 띠' : ''}`;
    });
    const bars = [await bar()];
    await pg.tap('#recordsBtn');
    await nap(pg, 700);
    const records = await where(pg);
    await back();
    ok('첫 화면에서 연 기록만 닫힌다', records === 'home pick records - idle 1' && (await where(pg)) === 'home pick - - idle 0', `${records} → ${await where(pg)}`);
    await enter(pg, 'curtain');
    await pg.tap('#moreBtn');
    await nap(pg, 400);
    const menu = await where(pg);
    await back();
    ok('메뉴만 닫힌다', menu === 'room pick - 메뉴 idle 2' && (await where(pg)) === 'room pick - - idle 1', `${menu} → ${await where(pg)}`);
    await begin(pg);
    await nap(pg, 300);
    await pg.tap('#moreBtn');
    await nap(pg, 400);
    await pg.tap('#moreMenu [data-open-sheet="sound"]');
    await nap(pg, 800);
    const deep = await where(pg);
    bars.push(await bar());
    await back();
    ok('숨 쉬다 연 소리만 닫히고 숨은 이어진다', deep === 'session lead sound - running 3' && (await where(pg)) === 'session lead - - running 2', `${deep} → ${await where(pg)}`);
    bars.push(await bar());
    await back();
    ok('숨 쉬다 뒤로 가면 그 방의 고르는 화면이다', (await where(pg)) === 'room pick - - idle 1', await where(pg));
    await back();
    ok('한 번 더 뒤로 가면 첫 화면이다', (await where(pg)) === 'home pick - - idle 0', await where(pg));
    bars.push(await bar());
    const [cloth] = bars[2].split(' ');
    const shaded = `#${[1, 3, 5].map((i) => Math.round(parseInt(cloth.slice(i, i + 2), 16) * 0.48 + 2).toString(16).padStart(2, '0')).join('')}`;
    ok('상태 줄과 주소창이 화면의 위아래 끝을 따른다', ['#b0c5dd', '#cdd5e2', '#c3b1ae', '#1a1f2a'].includes(cloth) && bars.join() === ['#c2cad8 #000000', `${shaded} #111112`, `${cloth} ${cloth}`, '#c2cad8 #000000'].join(), bars.join(' | '));
    // 자라는 동안 뒤로 가기
    await pg.tap('.way.noya strong');
    await nap(pg, 350);
    await pg.goBack().catch(() => {});
    await nap(pg, 2600);
    const odd = await where(pg);
    ok('방이 열리는 동안 뒤로 가도 첫 화면이 온전하다', odd === 'home pick - - idle 0' && !(await S(pg, () => document.querySelectorAll('.cover').length)), odd);
    await enter(pg, 'strings');
    ok('그 뒤에도 방이 다시 열린다', (await where(pg)) === 'room pick - - idle 1', await where(pg));
    // 사파리는 손님이 누르지 않고 쌓인 칸을 건너뛰어 두 칸을 한꺼번에 되돌린다
    await begin(pg);
    await nap(pg, 300);
    const two = await where(pg);
    await S(pg, () => window.history.go(-2));
    await nap(pg, 1200);
    ok('숨 쉬다 두 칸을 한꺼번에 되돌려도 첫 화면이고 앱을 나가지 않는다', two === 'session lead - - running 2' && (await where(pg)) === 'home pick - - idle 0', `${two} → ${await where(pg)}`);
    await enter(pg, 'strings');
    // 끝 화면의 단추로 나오면 쌓인 칸도 없어진다
    await begin(pg);
    await speed(pg, 30);
    await pg.waitForFunction(() => window.__synkCalmDebug.getState().elapsedSec > 40);
    await speed(pg, 1);
    await S(pg, () => window.__synkCalmDebug.session.stop());
    await nap(pg, 700);
    const done = await where(pg);
    await pg.tap('#homeBtn');
    await nap(pg, 1400);
    ok('끝 화면에서 단추로 나와도 뒤로 가기가 남지 않는다', done === 'done end - - completed 2' && (await where(pg)) === 'home pick - - idle 0', `${done} → ${await where(pg)}`);
    await pg.goBack().catch(() => {});
    await nap(pg, 600);
    ok('첫 화면에서 뒤로 가면 앱을 나간다', !pg.url().includes('index.html'), pg.url());
    await pg.context().close();
  },

  // 첫 화면과 방 사이. 덮는 그림과 그 밑의 그림은 늘 한자리에 겹쳐 있고, 그사이에 창이나 설정이 바뀌면 지금에 맞춰 다시 선다
  async between({ open }) {
    const pg = await open('', 390, 844, { phone: true });
    const cdp = await pg.context().newCDPSession(pg);
    await cdp.send('Animation.enable');
    const slow = (rate) => cdp.send('Animation.setPlaybackRate', { playbackRate: rate });
    const turn = async (w, h) => { await pg.setViewportSize({ width: w, height: h }); await pg.waitForFunction((W) => innerWidth === W, w); };
    await S(pg, () => window.__synkCalmDebug.app.home.stock());
    await nap(pg, 2800);
    /** 덮는 그림과 첫 화면의 그림이 저마다 방의 그림을 어디에 놓았는지 셈해 어긋난 만큼(px)을 돌려준다. 물러나는 방의 그림도 덮는 그림과 함께 움직이는지 본다 */
    const apart = (room, at = 'pick') => S(pg, async ([id, step]) => {
      const { seats, hang, seatInFilm, readView } = await import(new URL('rooms/seats.mjs', location.href).href);
      const pic = document.querySelector('.cover img')?.getBoundingClientRect();
      if (!pic) return -1;
      const view = readView(document.querySelector('.calm'));
      const [full, [x, y, s]] = [hang(id, view, step), seats[id](view, step)];
      const k = pic.width / full.width;
      const top = [pic.left - (full.left - x) * k, pic.top - (full.top - y) * k, s * k];
      const low = seatInFilm(id, view, document.querySelector(id === 'noya' ? '.cat' : '.wood').getBoundingClientRect());
      const [a, b] = document.querySelector('.cover.is-under') ? ['.cover > div > div', '.stage'].map((sel) => document.querySelector(sel).getBoundingClientRect()) : [pic, pic];
      return Math.max(Math.abs(top[0] - low[0]), Math.abs(top[1] - low[1]), Math.abs(top[2] - low[2]) * 852, Math.abs(a.left - b.left), Math.abs(a.top - b.top), Math.abs(a.width - b.width));
    }, [room, at]);
    const several = async (room, at) => { const list = []; for (let i = 0; i < 4; i += 1) { list.push(await apart(room, at)); await nap(pg, 130); } return list; };
    const close = (list) => list.some((v) => v >= 0) && list.every((v) => v < 1.5);
    const whole = async () => (await where(pg)) === 'home pick - - idle 0' && S(pg, () => !document.querySelector('.cover') && [...document.querySelectorAll('.scene video')].every((v) => getComputedStyle(v).transform === 'none'));
    for (const room of ['noya', 'strings']) {
      await slow(0.25);
      await pg.tap(`.way.${room} strong`);
      await nap(pg, 900);
      const came = await several(room);
      await pg.goBack();
      const went = await several(room);
      await slow(1);
      await nap(pg, 900);
      ok(`${room}: 들어가다 뒤로 가도 그림이 둘로 보이지 않는다`, close(came) && close(went) && await whole(), [...came, ...went].map((v) => v.toFixed(1)).join());
      await enter(pg, room);
      await nap(pg, 300);
      await slow(0.25);
      await pg.goBack();
      const left = await several(room);
      await slow(1);
      await nap(pg, 1100);
      ok(`${room}: 방에서 나올 때도 그림이 둘로 보이지 않는다`, close(left) && await whole(), left.map((v) => v.toFixed(1)).join());
    }
    await enter(pg, 'noya');
    await S(pg, () => window.__synkCalmDebug.shell.sample());
    await nap(pg, 2500);
    await slow(0.25);
    const drawn = () => S(pg, () => window.__synkCalmDebug.shell.frames);
    await S(pg, () => window.__synkCalmDebug.app.goHome());
    const was = await drawn();
    const ended = await several('noya', 'end');
    const moved = await drawn() - was; // 물러나는 방이 스스로 움직이면 어긋난다
    await slow(1);
    await nap(pg, 1100);
    ok('끝 화면에서 나올 때도 그림이 둘로 보이지 않는다', close(ended) && !moved && await whole(), `${ended.map((v) => v.toFixed(1)).join()}, 그린 장 ${moved}`);
    /** 덮는 그림이 지금 창의 것이고, 제 비율로, 방이 놓을 자리에 걸려 있는지 */
    const hung = (room) => S(pg, async (id) => {
      const { hang, readView } = await import(new URL('rooms/seats.mjs', location.href).href);
      const pic = document.querySelector('.cover img');
      if (!pic) return '덮은 그림이 없음';
      await pic.decode();
      const [r, view] = [pic.getBoundingClientRect(), readView(document.querySelector('.calm'))];
      const to = hang(id, view);
      const off = Math.max(Math.abs(r.left - to.left), Math.abs(r.top - to.top), Math.abs(r.width - to.width), Math.abs(r.height - to.height));
      const bent = Math.abs(pic.naturalWidth / pic.naturalHeight / (r.width / r.height) - 1);
      return pic.src.endsWith('-pc.webp') !== view.phone && off < 1 && bent < 0.01 ? '' : `${pic.src.split('/').pop()} 어긋남 ${off.toFixed(1)}, 비율 ${bent.toFixed(3)}`;
    }, room);
    for (const room of ['curtain', 'noya']) {
      await slow(0.25);
      await pg.tap(`.way.${room} strong`);
      await nap(pg, 1100);
      await turn(844, 390);
      const now = await hung(room);
      await slow(1);
      await settled(pg, room);
      ok(`${room}: 들어가다 돌려도 그림이 늘어나지 않는다`, now === '' && (await where(pg)).startsWith('room pick'), now);
      await turn(390, 844);
      await nap(pg, 900);
      await pg.goBack();
      await nap(pg, 1300);
    }
    // 열린 방에서 돌리기. 보이는 그림은 늘 지금 창의 비율이고, 잇달아 돌려도 제 그림으로 돌아온다
    await enter(pg, 'noya');
    await nap(pg, 900);
    const small = () => S(pg, () => { const c = Object.assign(document.createElement('canvas'), { width: 39, height: 84 }); const g = c.getContext('2d'); g.drawImage(window.__synkCalmDebug.shell.snap(), 0, 0, 39, 84); return [...g.getImageData(0, 0, 39, 84).data]; });
    const before = await small();
    await S(pg, () => {
      window.__bent = 0;
      // 화면에 나갈 장마다 잰다. 창이 바뀐 소식을 받기 전의 찰나는 화면에 나가지 않는다
      window.__look = requestAnimationFrame(function look() { const c = document.querySelector('#stage canvas'); if (Number(getComputedStyle(c).opacity) > 0.05) window.__bent = Math.max(window.__bent, Math.abs(c.width / c.height / (c.clientWidth / c.clientHeight) - 1)); window.__look = requestAnimationFrame(look); });
    });
    await turn(844, 390);
    await nap(pg, 1500);
    await turn(390, 844);
    await nap(pg, 230);
    await turn(844, 390);
    await nap(pg, 230);
    await turn(390, 844);
    await nap(pg, 2200);
    const bent = await S(pg, () => { cancelAnimationFrame(window.__look); return window.__bent; });
    let far = Infinity; // 자는 노야의 배는 제 숨으로 오르내린다. 처음 본 때와 같은 숨이 돌아올 때까지 견준다
    for (let i = 0; i < 20 && far > 3; i += 1) { const now = await small(); far = Math.min(far, now.reduce((n, v, k) => n + Math.abs(v - before[k]), 0) / now.length); await nap(pg, 300); }
    ok('열린 방에서 잇달아 돌려도 제 그림이 제 비율로 선다', bent < 0.02 && far < 4 && await S(pg, () => getComputedStyle(document.querySelector('#stage canvas')).opacity === '1'), `비율 ${bent.toFixed(3)}, 그림 차이 ${far.toFixed(1)}`);
    await pg.goBack();
    await nap(pg, 1300);
    // 자라는 도중 움직임 줄이기를 켠다
    await slow(0.25);
    await pg.tap('.way.noya strong');
    await nap(pg, 1100);
    const half = await apart('noya');
    await pg.emulateMedia({ reducedMotion: 'reduce' });
    await nap(pg, 60);
    const still = await hung('noya');
    await slow(1);
    ok('자라는 도중 움직임 줄이기를 켜면 바로 다 자란 자리에 선다', half >= 0 && ['', '덮은 그림이 없음'].includes(still), still); // 그사이에 방이 다 열렸으면 이미 걷혔다
    await settled(pg, 'noya');
    await pg.context().close();
  },

  // 버릇과 실수: 두 번 톡톡, 누른 채 다른 창으로, 눈을 감으라는 글 도중에 끈 소리, 열어 둔 기록
  async habits({ open }) {
    const pg = await open('?room=curtain&mode=reset', 390, 844, { phone: true, scale: 2 });
    const twice = async (sel) => {
      const r = await pg.locator(sel).boundingBox();
      for (let i = 0; i < 2; i += 1) { await pg.touchscreen.tap(r.x + r.width / 2, r.y + r.height / 2); await nap(pg, 110); }
      await nap(pg, 1700);
      const s = await state(pg);
      return `${await where(pg)} ${s.scene} ${s.chosen}`;
    };
    await begin(pg);
    await nap(pg, 700);
    const from = (await state(pg)).chosen;
    const halt = await twice('#stop');
    ok('그만하기를 두 번 눌러도 고르는 화면에서 다른 것이 눌리지 않는다', halt === `room pick - - idle 1 reset ${from}`, halt);
    await begin(pg);
    await speed(pg, 30);
    await pg.waitForFunction(() => window.__synkCalmDebug.getState().elapsedSec > 40);
    await speed(pg, 1);
    await S(pg, () => window.__synkCalmDebug.session.stop());
    await nap(pg, 1600);
    const out = await twice('#homeBtn');
    ok('처음으로를 두 번 눌러도 방으로 되돌아가지 않는다', out.startsWith('home pick - - idle 0'), out);
    const into = await twice('.way.curtain strong');
    await settled(pg, 'curtain');
    ok('방의 이름을 두 번 눌러도 숨이 먼저 시작되지 않는다', into.startsWith('room pick - - idle 1'), into);
    const back = await twice('#backBtn');
    ok('뒤로를 두 번 눌러도 첫 화면에 머문다', back.startsWith('home pick - - idle 0'), back);

    // 눈을 감아도 된다고 알리는 사이에 소리를 끈 손님
    await enter(pg, 'strings');
    await begin(pg);
    await speed(pg, 5);
    await pg.waitForFunction(() => window.__synkCalmDebug.shell.S.phase === 6, null, { timeout: 25000 });
    await speed(pg, 1);
    await nap(pg, 500);
    const eyes = await said(pg);
    await S(pg, () => window.__synkCalmDebug.app.mute(true));
    await pg.waitForFunction(() => window.__synkCalmDebug.shell.S.phase === 7, null, { timeout: 12000 });
    await nap(pg, 500);
    ok('그 사이에 소리를 끄면 글이 이어서 이끈다', eyes.startsWith('이제 눈을 감아도 됩니다') && (await said(pg)).startsWith('내쉬며'), `${eyes} → ${await said(pg)}`);
    // 기록을 열어 둔 채 숨이 끝난다
    await S(pg, () => window.__synkCalmDebug.app.sheets.show('records'));
    const rows = () => S(pg, () => document.querySelectorAll('#recordsDrawerBody .log').length);
    const had = await rows();
    await speed(pg, 60);
    await step(pg, 'end', 30000);
    await speed(pg, 1);
    await nap(pg, 700);
    ok('열어 둔 기록에 방금 마친 숨이 바로 더해진다', (await where(pg)).startsWith('done end records') && (await rows()) === had + 1, `${had} → ${await rows()}, ${await where(pg)}`);
    // 저장한 소리를 지우면 아랫줄이 그 자리로 올라온다
    await S(pg, () => { const { session, app } = window.__synkCalmDebug; ['하나', '둘', '셋'].forEach((name) => session.saveCurrentPreset(name)); app.sheets.show('sound'); });
    await nap(pg, 900);
    await pg.locator('.preset-del').last().scrollIntoViewIfNeeded();
    await twice('.preset-del >> nth=0');
    const names = (await kept(pg)).presets.map((p) => p.name).join();
    ok('지우기를 두 번 눌러도 하나만 지운다', names === '둘,하나', names);
    await S(pg, () => { Storage.prototype.setItem = () => { throw new Error('quota'); }; });
    await pg.fill('#presetNameInput', '넷');
    await pg.keyboard.press('Enter');
    await nap(pg, 200);
    const refused = await S(pg, () => `${document.querySelector('#presetNameInput').value} ${document.querySelector('#presetList').innerText.replace(/\s+/g, ' ')}`);
    ok('저장하지 못하면 이름을 그대로 두고 알린다', refused.startsWith('넷 이 브라우저에 저장하지 못했습니다. 둘'), refused);
    await pg.context().close();

    const pc = await open('?room=curtain');
    const held = () => S(pc, () => window.__synkCalmDebug.shell.finger.down);
    await pc.keyboard.down('Space');
    await nap(pc, 400);
    const keyed = await held();
    await S(pc, () => window.dispatchEvent(new Event('blur')));
    const gone = await held();
    await pc.keyboard.up('Space');
    await pc.mouse.move(900, 450);
    await pc.mouse.down();
    await nap(pc, 200);
    const again = await held();
    await pc.mouse.up();
    ok('스페이스를 누른 채 다른 창에 다녀와도 천이 손을 다시 받는다', keyed && !gone && again && !(await held()), [keyed, gone, again, await held()].join());
    await pc.context().close();
  },

  // 전화, 잠금 화면, 다른 앱, 꺼진 화면
  async outside({ open }) {
    const panel = () => { const real = MediaSession.prototype.setPositionState; window.__panel = null; MediaSession.prototype.setPositionState = function (...a) { window.__panel = a[0] ? [Math.round(a[0].duration), Math.round(a[0].position), a[0].playbackRate] : null; return real.apply(this, a); }; };
    const pg = await open('?room=curtain&mode=reset', 390, 844, { phone: true, scale: 2, init: panel });
    const device = async (what) => { await S(pg, (name) => window.__synkCalmDebug.sound.graph.master.context[name](), what); await nap(pg, 500); };
    const both = async () => `${(await sound(pg)).contextState} ${(await state(pg)).status}`;
    await tap(pg);
    await nap(pg, 300);
    await S(pg, () => { const d = window.__synkCalmDebug; if (d.getStep() === 'pick') document.querySelector('#begin').click(); });
    await step(pg, 'lead', 12000);
    await nap(pg, 1500);
    const media = () => S(pg, () => { const m = navigator.mediaSession; return [m.playbackState, m.metadata?.title, window.__panel?.[0] ?? '비움'].join(' '); });
    const began = await media();
    ok('잠금 화면에 장면 이름과 길이가 선다', /^playing 과열 식히기 1[78]\d$/.test(began), began);
    await device('suspend');
    const cut = await both();
    ok('밖에서 소리를 멈추면 숨도 멈춘다', cut === 'suspended paused' && (await media()).startsWith('paused'), `${cut}, ${await media()}`);
    await tap(pg);
    await nap(pg, 400);
    const held = await both();
    await device('resume');
    ok('밖에서 다시 틀면 숨과 소리가 함께 이어진다', held === 'suspended paused' && (await both()) === 'running running', `${held} → ${await both()}`);
    await device('suspend');
    await pg.tap('#pause');
    await nap(pg, 600);
    ok('밖에서 멈춘 숨을 앱에서도 이을 수 있다', (await both()) === 'running running', await both());

    // 다른 앱에 가 있는 동안: 그림은 멈추고 소리와 시간은 이어진다
    const flow = await state(pg);
    await S(pg, () => window.__hide(true));
    const levels = [];
    for (let i = 0; i < 16; i += 1) { await nap(pg, 500); levels.push((await sound(pg)).level); }
    const away = await state(pg);
    const loud = levels.filter((v) => v > 0.002).length;
    ok('화면이 꺼진 동안에도 소리와 시간이 이어진다', away.status === 'running' && away.clock - flow.clock > 7 && loud >= 6, `${(away.clock - flow.clock).toFixed(1)}초, 들린 때 ${loud}/16`);
    await S(pg, () => window.__hide(false));
    await nap(pg, 600);
    const now = await S(pg, () => { const { S: s } = window.__synkCalmDebug.shell; return Math.abs(s.u - window.__synkCalmDebug.getState().clockSec); });
    ok('돌아오면 그림이 지금 숨으로 따라온다', now < 0.3, `${now.toFixed(2)}초`);
    await S(pg, () => window.__hide(true));
    await speed(pg, 40);
    await nap(pg, 6500);
    await speed(pg, 1);
    await nap(pg, 7600);
    const over = await where(pg);
    ok('꺼진 화면에서도 제시간에 끝나고 소리 장치까지 잔다', over.startsWith('done end') && (await sound(pg)).contextState === 'suspended' && (await media()).startsWith('none'), `${over}, ${(await sound(pg)).contextState}, ${await media()}`);
    await S(pg, () => window.__hide(false));
    await nap(pg, 500);
    ok('돌아오면 끝 화면이 기다린다', (await said(pg)).startsWith('바람이 잦아들었어요'), await said(pg));

    // 고르는 화면에서 떠나면 소리가 물러나고, 돌아오면 다시 난다
    await pg.tap('#homeBtn');
    await nap(pg, 1200);
    await enter(pg, 'strings');
    await nap(pg, 600);
    await S(pg, () => window.__hide(true));
    await nap(pg, 2700);
    const asleep = (await sound(pg)).contextState;
    await S(pg, () => window.__hide(false));
    await nap(pg, 500);
    ok('고르는 화면에서 다른 앱에 가면 소리가 물러난다', asleep === 'suspended' && (await sound(pg)).contextState === 'running', `${asleep} → ${(await sound(pg)).contextState}`);
    await pg.context().close();

    // 잠금 화면에서 이어 하면 소리 장치가 조금 늦게 깬다. 그사이에 다음 날숨의 종소리를 적은 셈 치고 지나가지 않는다
    const dark = await open('?room=curtain&mode=reset', 390, 844, { phone: true, scale: 2 });
    await begin(dark);
    await dark.waitForFunction(() => window.__synkCalmDebug.sound.on && window.__synkCalmDebug.getState().clockSec > 0.1);
    const bells = await S(dark, async () => {
      const { session, sound, getState } = window.__synkCalmDebug;
      const until = (met) => new Promise((done) => { const from = performance.now(); (function look() { if (met() || performance.now() - from > 9000) done(); else setTimeout(look, 30); }()); });
      let rung = 0;
      const chime = sound.room.chime.bind(sound.room);
      sound.room.chime = (...a) => { if (a[1] > 0.03) rung += 1; return chime(...a); }; // 날숨의 종소리만 센다. 다음 들숨의 여린 소리도 2.5초 앞서 적힌다
      window.__hide(true);
      session.pause();
      await until(() => !sound.on);
      rung = 0;
      const wake = AudioContext.prototype.resume;
      AudioContext.prototype.resume = function late() { return new Promise((done) => setTimeout(() => done(wake.call(this)), 90)); };
      session.resume();
      await until(() => getState().clockSec > getState().course.list[0].inn + 0.4);
      AudioContext.prototype.resume = wake;
      return rung;
    });
    ok('잠금 화면에서 이어 하면 다음 날숨의 종소리가 한 번 난다', bells === 1, `${bells}번`);
    await dark.context().close();
  },

  // 아이폰의 두 갈래: 무음 스위치와 재생 칸
  async apple({ open }) {
    for (const [name, old] of [['26', false], ['18', true]]) {
      const pg = await open('?room=noya&mode=sleep', 390, 844, { phone: true, scale: 2, init: old ? [() => { window.__old = true; }, APPLE] : APPLE });
      const type = () => S(pg, () => navigator.audioSession.type);
      const told = () => S(pg, () => window.__told.splice(0));
      await tap(pg);
      await nap(pg, 200);
      const idle = await type();
      await S(pg, () => { const d = window.__synkCalmDebug; if (d.getStep() === 'pick') document.querySelector('#begin').click(); });
      await step(pg, 'lead', 12000);
      await nap(pg, 700);
      const lead = await type();
      await told();
      const quiet = [];
      for (let i = 0; i < 6 && (!i || (old && quiet.length < 3)); i += 1) { await nap(pg, i ? 2000 : 4200); quiet.push(...await told()); } // 붐비는 PC에서는 1초에 한 번도 못 그릴 때가 있다
      await S(pg, () => window.__hide(true));
      const locked = (await told()).at(-1);
      await S(pg, () => window.__hide(false));
      const { left } = await state(pg);
      ok(`아이폰 ${name}: 숨 쉬는 동안 무음 스위치를 넘어 들리고, 재생 칸은 남은 시간을 길이로 받는다`, lead === 'playback' && (old ? quiet.length >= 3 : quiet.length <= 1) && locked && locked[1] === 0 && Math.abs(locked[0] - left) <= 2, `${idle} → ${lead}, ${JSON.stringify(quiet)}, ${JSON.stringify(locked)} / ${left.toFixed(0)}`);
      await S(pg, () => window.__synkCalmDebug.app.mute(true));
      await nap(pg, 200);
      ok(`아이폰 ${name}: 소리를 끄면 듣던 음악을 놓아준다`, (await type()) === 'auto', await type());
      await pg.context().close();
    }
    // 주소로 바로 이끌기 시작하면 아이폰은 손님이 톡 누를 때까지 소리를 열지 않는다
    const bare = await open('?room=curtain&view=session&mode=reset', 390, 844, { phone: true, scale: 2, init: [APPLE, () => {
      let tapped = false;
      window.addEventListener('pointerup', () => { tapped = true; }, { capture: true });
      const Base = window.AudioContext;
      window.AudioContext = class extends Base {
        constructor() { super(); this.suspend(); }
        resume() { return tapped ? super.resume() : new Promise(() => {}); }
      };
    }] });
    const asked = await bare.waitForFunction(() => { const e = document.querySelector('#say'); return e.classList.contains('on') && e.innerText.includes('화면을 톡 건드리면 소리가 켜집니다'); }, null, { timeout: 14000 }).then(() => true, () => false);
    const mute = (await sound(bare)).contextState;
    await tap(bare);
    await nap(bare, 900);
    ok('주소로 바로 시작한 숨은 톡 건드리면 소리가 켜진다고 알린다', asked && mute === 'suspended' && (await sound(bare)).contextState === 'running', `${asked}, ${mute} → ${(await sound(bare)).contextState}`);
    await bare.context().close();
  },

  // 그림을 그리지 못하는 기기, 도중에 끊긴 그림 장치
  async flat({ open, out }) {
    const pg = await open('', 390, 844, { phone: true, scale: 2, quiet: /WebGL|그림|webgl/i, init: () => { const real = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (kind, ...a) { return /webgl/.test(kind) ? null : real.call(this, kind, ...a); }; } });
    await pg.tap('.way.noya strong');
    await settled(pg, 'noya');
    await nap(pg, 700);
    const shown = await S(pg, () => ({ flat: document.querySelector('#stage').classList.contains('is-flat'), pic: document.querySelector('#stage').style.backgroundImage.includes('noya'), words: document.querySelector('#scenes').innerText.replace(/\s+/g, ' ') }));
    ok('멈춘 그림과 글로 연다', shown.flat && shown.pic && shown.words === '과열 식히기 초점 모으기 깊은 이완 밤의 전환' && (await said(pg)).startsWith('소리와 글로 이끌어 드릴게요'), JSON.stringify(shown));
    await pg.screenshot({ path: out('flat-pick.png') });
    // 돌리면 새 그림이 곧바로 제자리에 앉는다. 미끄러지면 그사이에 옛 비율로 늘어나 보인다
    const bent = () => S(pg, async () => {
      const cs = getComputedStyle(document.querySelector('#stage'));
      const [src, size] = [cs.backgroundImage, cs.backgroundSize]; // 같은 순간의 그림과 크기
      const pic = Object.assign(new Image(), { src: src.slice(5, -2) });
      await pic.decode();
      const [w, h] = size.split(' ').map(parseFloat);
      return Math.abs(pic.naturalWidth / pic.naturalHeight / (w / h) - 1);
    });
    const ratios = [];
    for (const [w, h] of [[844, 390], [390, 844]]) { await pg.setViewportSize({ width: w, height: h }); for (let i = 0; i < 5; i += 1) { await nap(pg, 90); ratios.push(await bent()); } }
    ok('돌려도 멈춘 그림이 늘어나지 않는다', ratios.every((v) => v < 0.01), ratios.map((v) => v.toFixed(2)).join());
    await tap(pg);
    await step(pg, 'lead', 5000);
    const purr = await S(pg, async () => { // 고르릉이 들숨을 따라 커졌다 작아지는지
      const v = window.__synkCalmDebug.sound.room;
      let top = 0;
      for (let i = 0; i < 40; i += 1) { await new Promise((r) => { setTimeout(r, 60); }); top = Math.max(top, ...v.purrs.map((p) => p.v.gain.value)); }
      return top;
    });
    ok('그림이 없어도 숨의 소리가 난다', purr > 0, purr.toFixed(3));
    const t = await sound(pg);
    ok('화면을 누르면 소리와 글로 이끈다', (await said(pg)) === '빛을 따라 쉬어 보세요 / 노야의 숨이 조금씩 길어집니다' || (await said(pg)).includes('들이쉬며'), `${await said(pg)}, ${t.contextState}`);
    await speed(pg, 30);
    await pg.waitForFunction(() => window.__synkCalmDebug.getState().elapsedSec > 60);
    await speed(pg, 1);
    await S(pg, () => window.__synkCalmDebug.session.stop());
    await nap(pg, 900);
    ok('끝 화면까지 간다', (await where(pg)).startsWith('done end') && (await S(pg, () => document.querySelectorAll('#chart path').length)) === 2);
    await pg.screenshot({ path: out('flat-end.png') });
    await pg.context().close();

    const cut = await open('?room=curtain', 1440, 900, { quiet: /WebGL|그림|webgl|CONTEXT_LOST/i });
    await begin(cut);
    await nap(cut, 900);
    const lose = () => S(cut, () => { const c = document.querySelector('#stage canvas'); c.getContext('webgl2').getExtension('WEBGL_lose_context').loseContext(); });
    const before = (await state(cut)).clock;
    await lose();
    await cut.waitForFunction(() => !window.__synkCalmDebug.shell.S.flat && document.querySelector('#stage canvas'), null, { timeout: 12000 });
    await nap(cut, 600);
    ok('그림 장치가 끊기면 숨은 이어지고 그림이 다시 선다', (await state(cut)).status === 'running' && (await state(cut)).clock > before, `${before.toFixed(1)} → ${(await state(cut)).clock.toFixed(1)}`);
    await lose();
    await nap(cut, 1500);
    ok('잇달아 끊기면 멈춘 그림 위에서 이어 간다', (await S(cut, () => document.querySelector('#stage').classList.contains('is-flat'))) && (await state(cut)).status === 'running' && (await said(cut)) !== '');
    await cut.context().close();
  },

  // 늦거나 오지 않는 파일
  async late({ open }) {
    const none = (route) => route.abort();
    const pg = await open('', 1440, 900, { net: ['**/assets/home/*.mp4', none] });
    ok('되풀이 영상이 안 와도 그림이 서 있다', await S(pg, () => [...document.querySelectorAll('.scene video')].every((v) => v.poster.endsWith('.webp') && v.style.backgroundImage)));
    await enter(pg, 'curtain');
    ok('방도 열린다', (await where(pg)).startsWith('room pick'));
    await pg.context().close();

    const bare = await open('', 1440, 900, { net: ['**/assets/home/*', none] });
    ok('첫 화면의 그림이 하나도 안 와도 문 넷이 보인다', await S(bare, () => [...document.querySelectorAll('.way strong')].every((n) => { const r = n.getBoundingClientRect(); return n.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)); })));
    await enter(bare, 'strings');
    ok('덮을 그림이 없어도 방이 열린다', (await where(bare)).startsWith('room pick'));
    await bare.context().close();

    const dumb = await open('?room=strings&mode=focus', 1440, 900, { net: ['**/*.mp3', none], quiet: /mp3|소리|decode/i });
    await begin(dumb);
    await nap(dumb, 2500);
    ok('소리 파일이 안 와도 숨은 흐른다', (await state(dumb)).status === 'running' && (await S(dumb, () => window.__synkCalmDebug.shell.frames)) > 20);
    await dumb.context().close();

    const torn = await open('', 1440, 900, { net: ['**/assets/noya/*.webp', none], quiet: /그림|webp|image|decode|Failed to fetch/i });
    await torn.click('.way.noya strong');
    await settled(torn, 'noya');
    await nap(torn, 400);
    ok('방의 그림이 안 오면 멈춘 그림으로 연다', await S(torn, () => document.querySelector('#stage').classList.contains('is-flat')), await said(torn));
    await torn.context().close();

    // 새 판을 올린 직후 브라우저에 옛 조각이 남아 있다
    for (const [name, file, body] of [
      ['옛 조각이 하나 섞이면', '**/core/index.mjs', 'export const OLD = 1;'],
      ['옛 앱이 통째로 남아 있으면', '**/calm.mjs', "export const mountCalm = (root) => { root.innerHTML = '<div class=\"calm\">옛 앱</div>'; window.__synkCalmDebug = { stage: {} }; };"],
    ]) {
      let old = 1;
      const pg = await open('', 1440, 900, { quiet: /does not provide an export/, net: [file, async (route) => { if (old > 0) { old -= 1; await route.fulfill({ contentType: 'text/javascript', body }); } else await route.continue(); }] });
      ok(`${name} 새로 받아 한 번 다시 연다`, old === 0 && (await where(pg)).startsWith('home') && Boolean(await S(pg, () => sessionStorage.getItem('synk.calm.renewed'))), await where(pg));
      await pg.context().close();
    }

    // 방을 여는 사이에 마음을 바꾼 손님
    const slow = await open('', 1440, 900, { net: ['**/assets/noya/*.webp', async (route) => { await new Promise((r) => { setTimeout(r, 2500); }); await route.continue().catch(() => {}); }] });
    await slow.click('.way.noya strong');
    await nap(slow, 1500);
    const waiting = await S(slow, () => Boolean(document.querySelector('.cover')));
    await S(slow, () => window.__synkCalmDebug.app.goHome());
    await nap(slow, 900);
    await enter(slow, 'curtain');
    await nap(slow, 2500);
    ok('늦게 온 그림이 다른 방에 놓이지 않는다', waiting && (await S(slow, () => [window.__synkCalmDebug.app.root.dataset.room, document.querySelectorAll('#stage canvas').length].join())) === 'curtain,1', await where(slow));
    await slow.context().close();
  },

  // 움직임을 줄인 기기
  async reduce({ open, out }) {
    const pg = await open('', 1440, 900, { reducedMotion: 'reduce' });
    ok('첫 화면의 영상을 돌리지 않고 그림으로 세운다', await S(pg, () => [...document.querySelectorAll('.scene video')].every((v) => v.paused && !v.currentSrc && v.poster)));
    await pg.screenshot({ path: out('reduce-home.png') });
    const from = Date.now();
    await enter(pg, 'curtain');
    ok('자라는 움직임 없이 바로 연다', Date.now() - from < 6000, `${Date.now() - from}ms`);
    await begin(pg);
    await nap(pg, 1500);
    ok('숨은 그대로 이끈다', (await state(pg)).status === 'running');
    /** 지금 그림을 줄여 적어 두고, 앞서 적은 것과 얼마나 다른지 센다 */
    const moved = () => S(pg, () => {
      const c = Object.assign(document.createElement('canvas'), { width: 360, height: 225 });
      const g = c.getContext('2d', { willReadFrequently: true });
      g.drawImage(window.__synkCalmDebug.shell.snap(), 0, 0, 360, 225);
      const now = g.getImageData(0, 0, 360, 225).data;
      const old = window.__old || now;
      window.__old = now;
      return now.reduce((n, v, i) => n + (Math.abs(v - old[i]) > 12), 0);
    });
    for (const [room, scene] of [['curtain', 'reset'], ['strings', 'focus'], ['noya', 'recover']]) {
      await S(pg, ([r, s]) => window.__synkCalmDebug.app.enter(r, { scene: s }), [room, scene]);
      await settled(pg, room);
      await nap(pg, 3600); // 첫 화면의 빛에서 고른 장면의 빛으로 넘어가는 동안
      await moved();
      const steps = [];
      for (let i = 0; i < 4; i += 1) { await nap(pg, 700); steps.push(await moved()); }
      ok(`${room}: 고르는 화면의 그림은 서 있다`, steps.every((n) => n < 40), steps.join());
    }
    await S(pg, () => window.__synkCalmDebug.app.goHome());
    const films = () => S(pg, () => [...document.querySelectorAll('.scene video')].map((v) => !v.paused).join());
    await pg.emulateMedia({ reducedMotion: 'no-preference' });
    await nap(pg, 1200);
    const on = await films();
    await pg.emulateMedia({ reducedMotion: 'reduce' });
    await nap(pg, 300);
    ok('앱을 연 뒤에 설정을 바꿔도 곧바로 따른다', on === 'true,true,true,true' && (await films()) === 'false,false,false,false', `${on} → ${await films()}`);
    await pg.context().close();
  },

  // 보이는 글: 피하기로 한 말이 없고 효과를 단정하지 않는다
  async words({ open }) {
    const pg = await open('?from=platform', 1440, 900);
    const text = (sel) => S(pg, (s) => [...document.querySelectorAll(s)].map((n) => `${n.innerText} ${[...n.querySelectorAll('[aria-label]')].map((a) => a.getAttribute('aria-label')).join(' ')}`).join('\n'), sel);
    const never = ['528Hz', '432Hz', '솔페지오', '\u2014', '\u00B7', '입증', '개선', '유의미', '효과', '촉진', '치료', 'undefined', 'NaN', 'null'];
    const bad = (t) => never.filter((w) => t.includes(w));
    const home = await text('#home');
    ok('첫 화면의 말', !bad(home).length && home.includes('무엇으로 숨을') && home.includes('기록'), bad(home).join());
    ok('바깥에서 온 손님에게는 돌아가는 길이 있다', await S(pg, () => Boolean(document.querySelector('.home a.mark[href]')) && /돌아가기$/.test(document.querySelector('.home a.mark').getAttribute('aria-label'))));
    for (const [room, scene] of [['curtain', 'reset'], ['strings', 'focus'], ['noya', 'recover'], ['noya', 'sleep']]) {
      await S(pg, ([r, s]) => window.__synkCalmDebug.app.enter(r, { scene: s, bare: true }), [room, scene]);
      await settled(pg, room);
      await nap(pg, 500);
      let all = await text('#room');
      for (const sheet of ['sound', 'science', 'records']) { await S(pg, (k) => window.__synkCalmDebug.app.sheets.show(k), sheet); await nap(pg, 250); all += await text(`#${{ sound: 'soundDrawer', science: 'scienceModal', records: 'recordsDrawer' }[sheet]}`); }
      await S(pg, () => { const d = window.__synkCalmDebug; d.app.sheets.close(); d.shell.sample(); });
      await nap(pg, 700);
      all += await text('#room');
      ok(`${scene}의 말`, !bad(all).length && all.length > 400, `${bad(all).join()} ${all.length}자`);
    }
    await pg.context().close();
  },
};

/** 사파리에만 있는 소리 설정과 재생 칸을 흉내 낸다 */
function APPLE() {
  Object.defineProperty(navigator, 'audioSession', { configurable: true, value: { type: 'auto' } });
  if (window.__old) delete window.URLPattern;
  window.__told = [];
  MediaSession.prototype.setPositionState = function (a) { window.__told.push(a ? [Math.round(a.duration), a.position] : null); };
}

module.exports = { parts: Object.keys(parts), run: (name, ctx) => { PART = name; flaw = ctx.flaw; return parts[name](ctx); } };
