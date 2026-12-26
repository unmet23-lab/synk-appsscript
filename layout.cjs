// 여러 크기에서 글과 단추가 서로 겹치거나 화면 밖으로 나가거나 잘리는지 잰다(그림은 찍지 않는다). 방마다 고르기, 이끄는 중, 끝을 차례로 세워 본다
const SIZES = [
  [390, 844], [430, 932], [412, 915], [360, 640], [375, 667], [375, 549], [320, 568], [320, 460], [280, 653], [344, 882], [540, 720], // 휴대폰. 375×549는 사파리의 막대를 뺀 창
  [600, 960], [768, 1024], [820, 1180], [1024, 1366], // 세워 든 태블릿
  [844, 390], [932, 430], [740, 360], [844, 300], [667, 320], [568, 300], [568, 260], [915, 308], [592, 280], [739, 256], // 눕힌 휴대폰. 끝의 셋은 크롬의 막대를 뺀 창
  [450, 560], [500, 600], [560, 560], [560, 640], [640, 640], [640, 700], [690, 720], [690, 829], [760, 600], // 작은 PC 창과 펼친 접이폰
  [320, 373], [360, 330], [360, 440], [390, 460], [412, 400], [500, 520], // 화면을 둘로 나눈 휴대폰
  [600, 520], [700, 520], [800, 560], [800, 600], [861, 700], [900, 500], [960, 540], [1024, 600], [1280, 600],
  [1024, 768], [1280, 720], [1366, 768], [1440, 900], [1536, 864], [1920, 1080], [2560, 1300],
].filter((size) => !process.env.SIZE || process.env.SIZE.split(' ').includes(size.join('x'))); // 몇 크기만 보려면 SIZE="360x330 500x520"

/** 화면에 선 글과 단추의 자리를 잰다. 쪽 안에서 돈다 */
function look({ list, tag }) {
  const [W, H] = [innerWidth, innerHeight];
  const found = [];
  const seen = (e) => {
    if (!e || e.hidden) return false;
    for (let p = e; p && p !== document.body; p = p.parentElement) { const cs = getComputedStyle(p); if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) < 0.05) return false; }
    return true;
  };
  /** 칸이 있는 단추는 칸으로, 글은 줄마다 글자가 놓인 만큼으로 잰다. 줄 높이의 빈틈과 읽어 주는 기기만 읽는 글은 뺀다 */
  const boxes = (sel) => [...document.querySelectorAll(sel)].filter(seen).flatMap((e, i) => {
    const name = `${sel}${i || ''}`;
    if (e.matches('button:not(.back), input, svg')) { const r = e.getBoundingClientRect(); return [{ name, solid: true, e, l: r.left, t: r.top, r: r.right, b: r.bottom }]; }
    const rows = [];
    const rects = [...e.querySelectorAll('img')].filter(seen).map((n) => n.getBoundingClientRect());
    const texts = document.createTreeWalker(e, NodeFilter.SHOW_TEXT, (n) => (n.parentElement.closest('.whole') || !seen(n.parentElement) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT));
    for (let n = texts.nextNode(); n; n = texts.nextNode()) { const g = document.createRange(); g.selectNodeContents(n); rects.push(...g.getClientRects()); }
    for (const r of rects) {
      if (!r.width || !r.height) continue;
      const cut = r.height * 0.14;
      const row = rows.find((o) => Math.abs(o.t - r.top - cut) < r.height * 0.5);
      if (row) { row.l = Math.min(row.l, r.left); row.r = Math.max(row.r, r.right); } else rows.push({ name, e, l: r.left, t: r.top + cut, r: r.right, b: r.bottom - cut });
    }
    return rows;
  });
  const all = list.flatMap(boxes);
  const at = (a) => `${a.name}[${[a.l, a.t, a.r, a.b].map(Math.round).join()}]「${(a.e.textContent || '').trim().slice(0, 10)}」`;
  for (const a of all) {
    if (a.l < 7.5 || a.r > W - 7.5 || a.t < -0.5 || a.b > H + 0.5) found.push(`${tag} 화면 밖 ${at(a)}`); // 양옆 끝에 붙은 것도 나간 것으로 본다
    if (a.solid && a.e.matches('button') && (a.b - a.t < 34 || a.r - a.l < 30)) found.push(`${tag} 누르기 작음 ${at(a)} ${Math.round(a.r - a.l)}×${Math.round(a.b - a.t)}`);
    if (a.solid && a.e.scrollWidth > a.e.clientWidth + 1 && getComputedStyle(a.e).overflow !== 'visible') found.push(`${tag} 글이 잘림 ${at(a)}`);
  }
  for (let i = 0; i < all.length; i += 1) for (let j = i + 1; j < all.length; j += 1) {
    const [a, b] = [all[i], all[j]];
    if (a.e === b.e || a.e.contains(b.e) || b.e.contains(a.e)) continue;
    if (a.l < b.r - 0.5 && b.l < a.r - 0.5 && a.t < b.b - 0.5 && b.t < a.b - 0.5) found.push(`${tag} 겹침 ${at(a)} ↔ ${at(b)}`);
  }
  if (document.documentElement.scrollWidth > W + 1) found.push(`${tag} 옆으로 넘침 ${document.documentElement.scrollWidth}`);
  return found;
}
/** 첫 화면에서 방의 이름과 화살표를 누르면 그 방이 열리는지. 네 방의 문은 서로 겹쳐 놓여 있다 */
function doors() {
  return [...document.querySelectorAll('.way')].flatMap((way) => [...way.querySelectorAll('strong, em, svg')].flatMap((e) => {
    const r = e.getBoundingClientRect();
    if (!r.width) return [];
    const lost = [r.left + 2, (r.left + r.right) / 2, r.right - 2].map((x) => document.elementFromPoint(x, (r.top + r.bottom) / 2)?.closest('.way')?.dataset.room ?? '없음').filter((id) => id !== way.dataset.room);
    return lost.length ? [`${way.dataset.room}의 ${e.tagName}[${[r.left, r.top, r.right, r.bottom].map(Math.round).join()}]을 누르면 ${lost.join()}`] : [];
  }));
}
/** 첫 화면에서 눈에 보이는 것을 누르면 그 방이 열리는지. 영상의 첫 장에서 노야의 등선을 찾아, 몸은 노야의 방을 열고 그 둘레에 보이는 줄과 천은 제 방을 여는지 본다 */
async function seen() {
  const cat = document.querySelector('.cat');
  const r = cat.getBoundingClientRect();
  const film = Object.assign(new Image(), { src: cat.poster });
  await film.decode();
  const [w, h] = [100, Math.round(100 * r.height / r.width)]; // 영상 너비를 백으로 나눈 눈금으로 잰다
  const g = Object.assign(document.createElement('canvas'), { width: w, height: h }).getContext('2d');
  g.drawImage(film, 0, 0, w, h);
  const { data } = g.getImageData(0, 0, w, h);
  const ridge = Array.from({ length: w }, (_, x) => { let y = 0; while (y < h && data[(y * w + x) * 4 + 2] < 64) y += 1; return y; });
  const name = document.querySelector('.way.noya > span').getBoundingClientRect();
  const wide = matchMedia('(min-aspect-ratio: 4/5)').matches;
  const lost = [];
  for (let x = 3; x < w; x += 5) for (let y = 3; y < h; y += 5) {
    const [px, py] = [r.left + x * r.width / w, r.top + y * r.height / h];
    if (px < 1 || py < 1 || px > innerWidth - 2 || py > innerHeight - 2) continue;
    const body = y > ridge[x] + 3;
    const far = y < Math.min(...ridge.slice(Math.max(0, x - 8), x + 9)) - 8; // 털끝과 그 둘레는 어느 쪽이 열려도 된다
    const label = wide ? py < name.bottom + 48 : py > name.top - 40; // 이름이 놓인 칸은 노야의 것이다
    if (!body && (!far || label)) continue;
    const got = document.elementFromPoint(px, py)?.closest('.way')?.dataset.room ?? '없음';
    if ((got === 'noya') !== body) lost.push(`${body ? '노야의 몸' : '노야 밖에 보이는 것'} (${Math.round(px)}, ${Math.round(py)})을 누르면 ${got}`);
  }
  return lost.length > 4 ? [...lost.slice(0, 4), `그 밖에 ${lost.length - 4}곳`] : lost;
}
/** 고르는 화면에서 노야의 몸이 글과 단추에 걸리지 않는지 */
async function body() {
  const [{ seats, artOf }, { PLATES }] = await Promise.all(['seats', 'noya-gl'].map((f) => import(new URL(`rooms/${f}.mjs`, location.href).href)));
  const { view } = window.__synkCalmDebug.shell;
  const [x, y, s] = seats.noya(view);
  const { left, ridge, floor } = PLATES[artOf(view)];
  return ['.pick .tomorrow', '#others', '#name', '#when', '#len button', '#scenes button'].flatMap((sel) => [...document.querySelectorAll(sel)]).map((e) => { const g = document.createRange(); g.selectNodeContents(e); return [e, e.matches('button') ? e.getBoundingClientRect() : g.getBoundingClientRect()]; })
    .filter(([e, r]) => r.width && r.right > x + left * s + 1 && r.bottom > y + ridge * s && r.top < y + floor * s - 1)
    .map(([e, r]) => `노야의 몸에 걸림 ${e.id || e.getAttribute('aria-label') || e.textContent.trim()}[${[r.left, r.top, r.right, r.bottom].map(Math.round).join()}]`);
}
const HOME = ['.home .mark', '#recordsBtn', '.home h1 span', '.way strong', '.way em'];
const PANE = ['#backBtn', '#moreBtn', '#mute', '.own .hint', '.own .help'];
const TOP = ['#backBtn', '#moreBtn', '#mute', '#say strong', '#say > span'];
const PICK = [...TOP, '.pick .tomorrow', '#others', '#name', '#when', '#len button', '#scenes button'];
const LEAD = [...TOP, '#left', '#pause', '#stop'];
const END = [...TOP, '#chart svg', '#chart > span', '.end .tomorrow', '#cool', '#again', '#homeBtn'];

/** 유리에 적혀 있는 한마디와, 김이 걷히면 드러나는 풍경의 자리 */
function glass() {
  const { room: { pane, w, h, place } } = window.__synkCalmDebug.own;
  const { gl, words, bell: [x, y, long, half] } = pane;
  const px = new Uint8Array(words.w * words.h * 4);
  gl.bindFramebuffer(gl.FRAMEBUFFER, words.f);
  gl.readPixels(0, 0, words.w, words.h, gl.RGBA, gl.UNSIGNED_BYTE, px);
  let [l, r, low, high] = [Infinity, -1, Infinity, -1];
  for (let i = 0; i < words.h; i += 1) for (let j = 0; j < words.w; j += 1) if (px[(i * words.w + j) * 4] > 60) { l = Math.min(l, j); r = Math.max(r, j); low = Math.min(low, i); high = Math.max(high, i); }
  const [left, right, top, bottom] = [l * w / words.w, r * w / words.w, h - high * h / words.h, h - low * h / words.h];
  const [head, hint] = [document.querySelector('.top').getBoundingClientRect(), place.querySelector('.hint').getBoundingClientRect()];
  const found = [];
  if (!(left >= 12 && right <= w - 12 && top >= head.bottom - 4 && bottom <= hint.top)) found.push(`적혀 있는 한마디가 가림 [${[left, top, right, bottom].map(Math.round).join()}] 위 줄 ${Math.round(head.bottom)} 안내 ${Math.round(hint.top)}`);
  if (x - half < 0 || x + half > w || document.elementFromPoint(x, y + long * 0.4)?.tagName !== 'CANVAS') found.push(`풍경을 건드릴 수 없음 [${[x, y, long, half].map(Math.round).join()}]`);
  return found;
}

async function resize(pg, w, h) {
  await pg.setViewportSize({ width: w, height: h });
  await pg.waitForFunction(([W, H]) => innerWidth === W && innerHeight === H, [w, h], { timeout: 8000 });
}
/** 끝 화면에서 내일을 여쭙는 단추는 어느 창에서나 보이고, 다른 것에 덮이지 않는다 */
function askable() {
  const key = document.querySelector('.end .tomorrow');
  const r = key.getBoundingClientRect();
  if (!r.width || !key.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) return ['내일을 여쭙는 단추가 안 보임'];
  return [0.05, 0.5, 0.95].map((k) => document.elementFromPoint(r.left + r.width * k, r.top + r.height / 2)).filter((e) => e?.closest('button') !== key).map((e) => `내일을 여쭙는 단추를 덮음 ${e?.id || e?.className || '없음'}`);
}
const calm = (pg) => pg.addStyleTag({ content: '*, *::before, *::after { transition: none !important; animation-duration: 0.001s !important; animation-delay: 0s !important; }' }); // 다 바뀐 뒤의 자리를 잰다

/** 방 하나를 연 채로 창만 바꾼다 */
async function room(id, scenes, { open, flaw }) {
  const pg = await open(`?room=${id}&from=platform`, ...SIZES[0]);
  await calm(pg);
  for (const [w, h] of SIZES) {
    await resize(pg, w, h);
    await pg.waitForFunction(([W, H]) => { const v = window.__synkCalmDebug.shell.view; return v.w === W && v.h === H; }, [w, h], { timeout: 12000 });
    const out = [];
    const nap = (ms) => pg.waitForTimeout(ms);
    for (const scene of scenes) {
      await pg.evaluate((s) => { const { shell } = window.__synkCalmDebug; if (shell.S.step !== 'pick') shell.back(); shell.choose(s); }, scene);
      await nap(340);
      out.push(...await pg.evaluate(look, { list: PICK, tag: `고르기 ${scene}` }), ...(id === 'noya' ? await pg.evaluate(body) : []));
    }
    // 이끄는 중: 가장 긴 글을 세워 놓고 본다
    await pg.evaluate(() => { const { shell } = window.__synkCalmDebug; document.querySelector('#begin').click(); shell.S.awake = Infinity; });
    await nap(120);
    for (const [head, tail] of [['들이쉬며|지그시 눌러요', '소리를 켜면 눈을 감고도 따라올 수 있어요'], ['이제 눈을 감아도 됩니다', '올라가면 들이쉬고 내려오면 내쉽니다'], ['', '배가 부드럽게 부풀었다 가라앉는 움직임만 느낍니다'], ['잠시 멈췄어요', '이어서 하기를 누르면 쉬던 숨부터 이어집니다']]) {
      await pg.evaluate(([a, b]) => { const { shell } = window.__synkCalmDebug; shell.S.hold = 1e9; shell.S.hush = 0; shell.words.say(a, b, true); shell.S.awake = Infinity; }, [head, tail]);
      await nap(190);
      out.push(...await pg.evaluate(look, { list: LEAD, tag: `이끄는 중 「${(head || tail).slice(0, 8)}」` }));
    }
    // 끝: 초점 모으기를 다 마치면 커튼으로 가는 긴 단추가 함께 나온다
    for (const scene of [null, 'focus']) {
      await pg.evaluate((s) => { const { shell } = window.__synkCalmDebug; if (s) { shell.back(); shell.choose(s); } shell.sample(); }, scene);
      await nap(360);
      if (id === 'noya') await pg.evaluate(() => { document.querySelector('.end .tomorrow').hidden = false; }); // 저녁에는 어느 장면에서나 내일을 여쭙는다
      out.push(...await pg.evaluate(look, { list: END, tag: `끝 ${scene || ''}` }), ...(id === 'noya' ? await pg.evaluate(askable) : []));
    }
    for (const line of new Set(out)) flaw(`흠   ${w}×${h} ${id} ${line}`);
    if (!out.length) console.log(`좋음 ${w}×${h} ${id}`);
  }
}

const parts = {
  async home({ open, flaw }) {
    const pg = await open('?from=platform', ...SIZES[0]);
    await calm(pg);
    for (const [w, h] of SIZES) {
      await resize(pg, w, h);
      await pg.waitForFunction(() => document.querySelector('.calm').classList.contains('is-lit'), null, { timeout: 9000 });
      await pg.waitForTimeout(120);
      const out = [...await pg.evaluate(look, { list: HOME, tag: '첫 화면' }), ...await pg.evaluate(doors), ...await pg.evaluate(seen)];
      for (const line of out) flaw(`흠   ${w}×${h} ${line}`);
      if (!out.length) console.log(`좋음 ${w}×${h} 첫 화면`);
    }
  },
  curtain: (ctx) => room('curtain', ['reset', 'recover'], ctx),
  strings: (ctx) => room('strings', ['focus', 'sleep'], ctx),
  noya: (ctx) => room('noya', ['recover', 'sleep'], ctx),
  /** 방 하나만 놓은 날. 고르는 칸 대신 까닭과 다른 방으로 가는 단추가 선다 */
  async light({ open, flaw }) {
    const pg = await open('?room=noya&from=platform', ...SIZES[0]);
    await calm(pg);
    for (const id of ['noya', 'curtain']) {
      await pg.evaluate((r) => window.__synkCalmDebug.app.enter(r, { scene: r === 'noya' ? 'sleep' : 'reset', length: 300, bare: true, only: true }), id);
      for (const [w, h] of SIZES) {
        await resize(pg, w, h);
        await pg.waitForFunction(([W, H]) => { const v = window.__synkCalmDebug.shell.view; return v.w === W && v.h === H; }, [w, h], { timeout: 12000 });
        await pg.waitForTimeout(120);
        const out = [...await pg.evaluate(look, { list: PICK, tag: '가볍게' }), ...(id === 'noya' ? await pg.evaluate(body) : [])];
        for (const line of new Set(out)) flaw(`흠   ${w}×${h} ${id} ${line}`);
        if (!out.length) console.log(`좋음 ${w}×${h} ${id} 하나만`);
      }
    }
  },
  /** 유리창: 위 줄과 안내 한 줄과 도움 단추, 처음부터 적혀 있는 한마디, 드러난 풍경이 서로 가리지 않는다 */
  async window({ open, flaw }) {
    const pg = await open('?room=window&from=platform', ...SIZES[0]);
    await calm(pg);
    for (const [w, h] of SIZES) {
      await resize(pg, w, h);
      await pg.waitForFunction(([W, H]) => { const { room } = window.__synkCalmDebug.own; return room.w === W && room.h === H; }, [w, h], { timeout: 12000 });
      const out = [];
      for (const text of ['창을 꾹 누르면 김이 다시 서려요', '이 기기에서는 멈춘 그림만 보여요']) {
        await pg.evaluate((t) => { const { room } = window.__synkCalmDebug.own; room.say = () => {}; clearTimeout(room.saying); room.hint.textContent = t; room.hint.classList.add('on'); }, text);
        out.push(...await pg.evaluate(look, { list: PANE, tag: '유리창' }));
      }
      out.push(...await pg.evaluate(glass));
      for (const line of new Set(out)) flaw(`흠   ${w}×${h} ${line}`);
      if (!out.length) console.log(`좋음 ${w}×${h} 유리창`);
    }
  },
  /** 메뉴와 시트: 옆으로 넘치거나 글이 겹치지 않고, 닫는 단추가 늘 보인다 */
  async sheets({ open, flaw }) {
    const pg = await open('?room=noya&mode=recover', ...SIZES[0], { init: () => {
      const at = (n) => { const d = new Date(Date.now() - 144e5 - n * 864e5); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
      const days = Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map((n) => [at(n), ['curtain', 'strings', 'noya']]));
      localStorage.setItem('synk.calm.v1', JSON.stringify({ version: 4, days, presets: ['아주 긴 이름을 붙인 저장한 소리 하나', 'W'.repeat(24)].map((name, i) => ({ id: `p${i}`, name, protocolId: 'recover', layers: { rain: 0.4 } })), prefs: {} }));
    } });
    await calm(pg);
    for (const [w, h] of SIZES) {
      await resize(pg, w, h);
      const out = [];
      for (const [name, box, list] of [['menu', '#moreMenu', ['#moreMenu .menu-item']], ['sound', '#soundDrawer', ['#soundDrawer .sheet-title', '#soundDrawer .sheet-close']], ['records', '#recordsDrawer', ['#recordsDrawer .sheet-title', '#recordsDrawer .sheet-close', '.week-say', '.week li b', '.week li span:not(.whole)', '#recordsDrawer .sheet-foot']], ['science', '#scienceModal', ['#scienceModal .sheet-title', '#scienceModal .sheet-close']], ['near', '#nearSheet', ['#nearSheet .sheet-title', '#nearSheet .sheet-close', '#nearSheet .call b', '#nearSheet .call span']]]) {
        await pg.evaluate((n) => { const { app } = window.__synkCalmDebug; app.menus.hide(); app.sheets.close({ restoreFocus: false }); if (n === 'menu') app.menus.show('room'); else app.sheets.show(n); }, name);
        await pg.waitForFunction((sel) => { const e = document.querySelector(sel); const r = e.getBoundingClientRect(); return !e.hidden && r.width && r.top < innerHeight - 40 && r.bottom <= innerHeight + 1; }, box, { timeout: 4000 }).catch(() => {});
        await pg.waitForTimeout(140);
        const slides = name === 'records' && await pg.evaluate(() => { const b = document.querySelector('#recordsDrawerBody'); return b.scrollHeight > b.clientHeight + 1; }); // 낮은 화면에서는 물결을 밀어 본다
        if (slides) {
          const today = await pg.evaluate(() => { const [r, b] = [document.querySelector('.week li:last-child b'), document.querySelector('#recordsDrawerBody')].map((e) => e.getBoundingClientRect()); return r.top >= b.top && r.bottom <= b.bottom; });
          if (!today) out.push('records 오늘이 안 보임');
          list.splice(2, 4);
        }
        out.push(...(await pg.evaluate(look, { list, tag: name })).filter((line) => !['menu', 'near'].includes(name) || !line.includes('화면 밖'))); // 낮은 화면의 메뉴와 도움 창은 칸 안에서 밀어 본다. 칸이 화면을 벗어나는지는 아래에서 본다
        out.push(...await pg.evaluate(([n, sel]) => {
          const wide = [...document.querySelectorAll(`${sel} *`)].filter((e) => e.offsetParent && e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflowX !== 'visible' && !e.matches('input, .preset-name, .whole'));
          const box = document.querySelector(sel).getBoundingClientRect();
          const off = box.left < -1 || box.right > innerWidth + 1 || box.top < -1 || box.bottom > innerHeight + 1;
          const lost = [...document.querySelectorAll(`${sel} .preset-del`)].map((e) => e.getBoundingClientRect()).filter((r) => r.width < 40 || r.right > box.right + 1);
          return [...lost.map((r) => `${n} 지우는 단추가 밀려남 ${[r.left, r.right].map(Math.round).join()}`), ...wide.map((e) => `${n} 안에서 넘침 ${e.className} ${e.scrollWidth}/${e.clientWidth}`), ...(off ? [`${n} 화면 밖 ${[box.left, box.top, box.right, box.bottom].map(Math.round).join()}`] : [])];
        }, [name, box]));
      }
      for (const line of new Set(out)) flaw(`흠   ${w}×${h} ${line}`);
      if (!out.length) console.log(`좋음 ${w}×${h} 메뉴와 시트`);
    }
  },
};
const LISTS = { home: HOME, room: PICK, session: LEAD, done: END, pane: PANE };
module.exports = { look, askable, LISTS, parts: Object.keys(parts), run: (part, ctx) => parts[part](ctx) };
