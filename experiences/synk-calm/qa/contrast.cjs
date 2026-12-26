// 사진과 영상 위에 놓인 글마다 글자를 지운 바탕을 찍어, 그 글의 색과 바탕의 밝기 차이를 잰다. 숨이 들고 나며 바탕이 달라지므로 비웠을 때와 가득 찼을 때를 모두 본다
const path = require('path');
const { PNG } = require(path.join(path.dirname(require.resolve('playwright-core/package.json', { paths: [path.resolve(__dirname, '../../..')] })), 'lib/utilsBundle'));
const lin = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
const light = (rgb) => 0.2126 * lin(rgb[0]) + 0.7152 * lin(rgb[1]) + 0.0722 * lin(rgb[2]);
const SIZES = { pc: [1440, 900, {}], ph: [390, 844, { phone: true, scale: 1 }], flat: [844, 390, { phone: true, scale: 1 }], tab: [768, 1024, { phone: true, scale: 1 }], ...(process.env.SIZE ? { own: [...process.env.SIZE.split('x').map(Number), {}] } : {}) }; // 다른 크기를 보려면 SIZE="1024x1366"에 own-<방>
const WAY = { curtain: 'reset', strings: 'focus', noya: 'sleep' };

/** 보이는 글의 자리와 색. 쪽 안에서 돈다 */
async function inks(list) {
  // 글이 갈리는 동안은 옅다. 다 떠오르거나 다 물러난 바로 그 장에서 잰다
  const mid = () => { const o = Number(getComputedStyle(document.querySelector('#say')).opacity); return o > 0.01 && o < 0.99; };
  for (let n = 0; n < 240 && mid(); n += 1) await new Promise((r) => requestAnimationFrame(r));
  const seen = (e) => { for (let p = e; p && p !== document.body; p = p.parentElement) { const cs = getComputedStyle(p); if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) < 0.05) return false; } return true; };
  const fade = (e) => { let o = 1; for (let p = e; p && p !== document.body; p = p.parentElement) o *= Number(getComputedStyle(p).opacity); return o; };
  const out = [];
  for (const sel of list) for (const e of document.querySelectorAll(sel)) {
    const texts = document.createTreeWalker(e, NodeFilter.SHOW_TEXT, (n) => (!n.data.trim() || n.parentElement.closest('.whole') || !seen(n.parentElement) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT));
    const rows = [];
    for (let n = texts.nextNode(); n; n = texts.nextNode()) {
      const g = document.createRange();
      g.selectNodeContents(n);
      const cs = getComputedStyle(n.parentElement);
      const c = cs.color.match(/[\d.]+/g).map(Number);
      for (const r of g.getClientRects()) {
        if (r.width < 1) continue;
        const ink = [c[0], c[1], c[2], (c[3] ?? 1) * fade(n.parentElement)];
        const row = rows.find((o) => Math.abs(o.y - r.top) < 4 && Math.abs(o.ink[3] - ink[3]) < 0.05 && o.ink[0] === ink[0]);
        if (row) { const right = Math.max(row.x + row.w, r.right); row.x = Math.min(row.x, r.left); row.w = right - row.x; row.text += n.data; } else rows.push({ sel, x: r.left, y: r.top, w: r.width, h: r.height, ink, size: parseFloat(cs.fontSize), weight: Number(cs.fontWeight), text: n.data });
      }
    }
    out.push(...rows);
  }
  return out;
}

async function measure(pg, tag, list, { flaw }) {
  const rows = await pg.evaluate(inks, list);
  await pg.addStyleTag({ content: '.calm :is(.top, .say, .pick, .run, .end, .own, .bar, h1, .way) * { color: transparent !important; -webkit-text-fill-color: transparent !important; } .calm :is(.top, .back, .bar, .mark) img, .way svg { opacity: 0 !important; }' }).then((t) => t.evaluate((n) => { n.id = 'nocolor'; }));
  await pg.waitForTimeout(120);
  const shot = PNG.sync.read(await pg.screenshot());
  await pg.evaluate(() => document.querySelector('#nocolor').remove());
  const at = await pg.evaluate(() => [innerWidth, innerHeight]);
  const k = shot.width / at[0];
  for (const b of rows) {
    const cs = [];
    for (let y = b.y + b.h * 0.2; y < b.y + b.h * 0.85; y += 2) for (let x = b.x; x < b.x + b.w; x += 3) {
      const [X, Y] = [Math.round(x * k), Math.round(y * k)];
      if (X < 0 || Y < 0 || X >= shot.width || Y >= shot.height) continue;
      const i = (Y * shot.width + X) * 4;
      const under = [0, 1, 2].map((c) => shot.data[i + c]);
      const [L, M] = [light(under), light(under.map((v, c) => v + (b.ink[c] - v) * b.ink[3]))];
      cs.push((Math.max(L, M) + 0.05) / (Math.min(L, M) + 0.05));
    }
    if (!cs.length) continue;
    cs.sort((p, q) => p - q);
    const low = cs[Math.floor(cs.length * 0.05)]; // 줄 한 가닥처럼 스치는 자리는 빼고, 글자가 놓인 자리의 스무 곳 가운데 가장 낮은 한 곳
    const need = b.size >= 24 || (b.size >= 18.66 && b.weight >= 700) ? 3 : 4.5;
    (low < need ? flaw : console.log)(`${low < need ? '흠  ' : '좋음'} ${tag} ${b.sel} 「${b.text.trim().slice(0, 12)}」 ${b.size.toFixed(1)}px/${b.weight} 낮은 곳 ${low.toFixed(1)} 가운데 ${cs[Math.floor(cs.length / 2)].toFixed(1)} (필요 ${need})`);
  }
}

async function room(id, size, ctx) {
  const [w, h, more] = SIZES[size];
  const pg = await ctx.open(`?room=${id}&mode=${WAY[id]}`, w, h, more);
  await pg.waitForTimeout(1500);
  const seen = async (tag, list) => measure(pg, `${size} ${id} ${tag}`, list, ctx);
  const step = (text) => pg.evaluate(text);
  await seen('고르기', ['#backBtn', '#moreBtn', '#mute', '#say strong', '#say > span', '#name', '#when', '#len button', '#scenes button']);
  await step(() => { const { shell } = window.__synkCalmDebug; document.querySelector('#begin').click(); setInterval(() => { shell.S.awake = Infinity; }, 100); });
  const words = ['#say strong', '#say > span', '#backBtn', '#mute', '#left', '#pause', '#stop'];
  for (const [tag, at] of [['숨을 비웠을 때', 0.03], ['숨이 가득 찼을 때', 0.97]]) {
    await pg.waitForFunction((k) => { const { shell } = window.__synkCalmDebug; const a = shell.S.breath; const come = k < 0.5 ? a < k + 0.05 : a > k - 0.05; if (come) shell.S.hold = 1e9; return come; }, at, { timeout: 20000, polling: 30 });
    await seen(tag, words); // 숨이 바뀌어도 재는 동안은 글을 붙잡아 둔다
    await step(() => { window.__synkCalmDebug.shell.S.hold = 0; });
  }
  await step(() => { const { shell } = window.__synkCalmDebug; shell.sample(); });
  await pg.waitForTimeout(3600);
  await step(() => { const a = document.querySelector('#answer'); a.value = 4; a.dispatchEvent(new Event('input', { bubbles: true })); });
  await pg.waitForTimeout(300);
  await seen('끝', ['#backBtn', '#say strong', '#say > span', '#chart > span', '#ask label', '#answerSay', '#ask i', '#go button', '.go button']);
}
/** 유리창: 하얗게 서렸을 때, 위에서부터 걷히는 중, 다 걷힌 밤에서 잰다 */
async function pane(size, ctx) {
  const [w, h, more] = SIZES[size];
  const pg = await ctx.open('?room=window', w, h, more);
  await pg.waitForTimeout(2800);
  for (const [tag, sec, text] of [['서린 창', 0, '적은 말은 어디에도 남지 않아요'], ['걷히는 중', 12, '창을 톡 건드리면 소리가 켜져요'], ['걷힌 밤', 30, '창을 꾹 누르면 김이 다시 서려요']]) {
    await pg.evaluate(([n, t]) => {
      const { room } = window.__synkCalmDebug.own;
      const { S } = room;
      if (n && !S.wrote) room.begin();
      for (let at = 0; at < n; at += 1 / 60) { S.went = 99; room.step(1 / 60); }
      room.say = () => {};
      clearTimeout(room.saying);
      room.hint.textContent = t;
      room.hint.classList.add('on');
    }, [sec, text]);
    await pg.waitForTimeout(900);
    await measure(pg, `${size} window ${tag}`, ['#backBtn', '#moreBtn', '#mute', '.own .hint', '.own .help'], ctx);
  }
}
async function home(size, ctx) {
  const [w, h, more] = SIZES[size];
  const pg = await ctx.open('?from=platform', w, h, more);
  await pg.waitForTimeout(3200);
  await measure(pg, `${size} 첫 화면`, ['.home .mark', '#recordsBtn', '.home h1', '.way strong', '.way em'], ctx);
}
const parts = Object.fromEntries(Object.keys(SIZES).flatMap((s) => [[`${s}-home`, (c) => home(s, c)], [`${s}-window`, (c) => pane(s, c)], ...Object.keys(WAY).map((id) => [`${s}-${id}`, (c) => room(id, s, c)])]));
module.exports = { parts: Object.keys(parts), run: (part, ctx) => parts[part](ctx) };
