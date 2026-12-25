// 무엇으로 되살릴지 고른다. 노래, 길, 부엌, 종이가 저마다의 장면이 비치는 띠로 서 있고, 고르면 그 띠가 창이 열리듯 펼쳐져 그대로 놀이의 첫 그림으로 이어진다.
// 되살리기 앞(id가 있을 때)에는 배운 말이 나오는 놀이와 종이가 서고, 놀러 왔을 때(id가 없을 때)는 놀이만 선다. 한 판을 끝내면 종이의 물음이 줄어든다.
import { h } from '../dom.mjs';
import { deckFor, GAMES, heardOf, leadOff, metOf, noted, remain, waysOf } from '../lib/game.mjs';
import { stepsOf } from '../lib/steps.mjs';
import { fileAt } from './files.mjs';
import { mixed } from './rhythm.mjs';
import { widthOf } from './stage.mjs';
import { rectOf, spot as spotOf, view } from './view.mjs';

const OPEN = 460, TURNS = 4, SHOT = [1280, 760];                       // 띠가 펼쳐지는 시간(ms), 움직이는 그림이 도는 횟수, 그림 한 장의 크기(css px)
/** 띠마다의 큰 말과 그림의 볼 곳. 큰 말은 세 언어 모두 한국어다. at은 눈이 갈 자리, box는 쓸 수 있는 왼쪽과 오른쪽 끝(0~1), clear는 글을 얹어도 되는 맑은 곳이 끝나는 높이(0~1), most는 띠 너비의 몇 배까지 키우는지, dry는 그림이 이미 노란 데가 끝나는 높이(0~1, 노랑이 그 위로는 덧칠되지 않는다), head는 화면 가득 열렸을 때 제목이 앉을 자리가 끝나는 높이(없으면 clear). paper는 바탕이 종이와 같아 띠를 다 덮지 않아도 되니, 찍힌 앞 줄과 지금 줄이 잘리지 않게 줄의 높이로 맞춘다 */
const FACE = {
  song: { ko: '노래', at: [.5, .40], box: [.10, .90], clear: .385, most: 2.6, dry: .389 }, road: { ko: '길', at: [.5, .44], clear: .49, most: 2.2 },
  kitchen: { ko: '부엌', at: [.5, .58], clear: .465, most: 2.33, head: .275 }, paper: { ko: '종이', at: [.5, .5] },
};
/** 볼 곳을 띠의 어디(0~1)에 놓고, 띠를 꼭 덮는 크기의 몇 배로 보이는가. tall은 휴대폰의 작은 띠와 큰 띠, wide는 큰 화면의 좁은 판과 넓은 판 */
const LOOK = {
  song: { tall: [[.62, .56, 1], [.62, .47, 1.17]], wide: [[.5, .40, 1], [.5, .40, 1]] }, road: { tall: [[.68, .47, 1.11], [.62, .44, 1.17]], wide: [[.5, .44, 1], [.5, .44, 1]] },
  kitchen: { tall: [[.70, .70, 1.38], [.64, .67, 1.6]], wide: [[.5, .58, 1], [.5, .58, 1]] },
};
const hold = (v, a, b) => Math.max(a, Math.min(b, v));
/** 높이 y에 배율 s로 앉은 그림에서 노랑을 덧칠하지 않을 자리가 끝나는 높이 */
const dryOf = (name, y, s) => Math.max(0, y + (FACE[name].dry ?? 0) * SHOT[1] * s);
/** 띠 r에 앉힐 그림의 자리와 배율. low는 띠의 위에서 글이 끝나는 데까지의 높이. 글은 늘 그림의 맑은 곳 안에서 끝난다 */
export function seat(name, r, side, big, low) {
  const { at, box: [l, e] = [0, 1], clear, most } = FACE[name], [W, H] = SHOT;
  if (name === 'paper') { const tall = side === 'tall', s = tall ? Math.min(r.h / 400, (big ? .62 : .46) * r.w / 390) : Math.min(.92, r.w * .86 / 309); return [r.x + r.w * (tall ? .725 : .5) - W * s / 2, r.y + Math.max(tall ? 315 * s : 0, r.h * (tall ? .5 : .62)) - H * s / 2, s]; }
  const [fx, fy, zoom] = LOOK[name][side][big ? 1 : 0], cover = Math.max(r.w / (W * (e - l)), r.h / H), s = Math.max(cover, low / (clear * H), Math.min(zoom * cover, most * r.w / W)), x = r.x + r.w * fx - at[0] * W * s, y = Math.max(r.y + r.h * fy - at[1] * H * s, r.y + low - clear * H * s);
  return [hold(x, r.x + r.w - W * e * s, r.x - W * l * s), hold(y, r.y + r.h - H * s, r.y), s];
}

/** 놀이의 그림. 멈춘 첫 그림 위에 움직이는 그림이 겹친다. roll은 네 번쯤 돌리고 멈춘다 */
export function filmOf(name) {
  const film = h('video', { muted: true, playsinline: true, preload: 'none', 'aria-hidden': 'true', tabindex: '-1' }), pic = h('div', { class: 'pic_' }, h('img', { src: fileAt(`/art/way-${name}.webp`), alt: '', decoding: 'async', draggable: 'false' }), film), again = () => { film.currentTime = 0; film.play().catch(() => {}); }; let turns = 0; film.muted = true;
  film.onplaying = () => { film.dataset.on = '1'; }; film.onended = () => { turns += 1; if (turns < TURNS && film.isConnected) again(); };
  return { pic, film, roll() { if (!film.src) film.src = fileAt(`/art/way-${name}.mp4`); if (film.paused) { turns = 0; again(); } } };
}

export function createWay(k) {
  const { T, ui, store, units, sound } = k;
  const bar = () => parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--bar')) + (parseFloat(getComputedStyle(document.getElementById('bar')).top) || 0);
  const missedIds = () => Object.values(store.get().missed).flat();

  /** 띠들을 세우고 하나를 고를 때까지 기다린다. 답: 고른 띠 */
  async function choose(list, best, { id, left }) {
    const wide = k.wide(), side = wide ? 'wide' : 'tall', W = view.w, H = view.h, top = bar(), GROW = wide ? 1.7 : 2.1; let on = best, done = false;
    const small = (name) => (name === 'paper' ? T('w_paper', { n: left.all }) : T(`w_${name}`)), more = (name) => (id && name !== 'paper' ? T('w_less', { n: left.rest }) : null);
    const made = list.map((name) => {
      const { pic, film, roll } = filmOf(name), full = h('i', { class: 'full' }), cap = h('i', { class: 'cap' }, full), layer = h('div', { class: 'glass' }, pic, cap), tip = more(name);
      const say = h('span', { class: 'say_' }, h('b', { lang: 'ko' }, FACE[name].ko), h('small', { lang: ui.lang }, small(name)), tip ? h('small', { class: 'tip', lang: ui.lang }, tip) : null), key = h('button', { type: 'button', class: 'open_', 'aria-label': `${FACE[name].ko}. ${small(name)}${tip ? `. ${tip}` : ''}` });
      const el = h('li', { class: 'way', 'data-way': name }, layer, say, key); return { name, el, layer, pic, film, roll, full, cap, say, key, held: 0, fill(v) { this.held = v; el.toggleAttribute('data-press', v > 0); full.style.transform = `scaleY(${(H - this.rect.y - this.rect.h + this.rect.h * v) / H})`; } };
    });
    /** 띠의 자리. 글의 높이를 재니 종이에 올린 뒤에 부른다. 휴대폰은 위아래로, 큰 화면은 옆으로 선다. 고른 띠 하나가 두 배 남짓 크다 */
    const place = (still = false) => {
      const unit = (wide ? W : H - top) / (list.length - 1 + GROW); let at = wide ? 0 : top;
      for (const m of made) {
        const big = m.name === on, long = unit * (big ? GROW : 1), r = m.rect = wide ? { x: at, y: top, w: long, h: H - top } : { x: 0, y: at, w: W, h: long }; at += long;
        m.el.toggleAttribute('data-big', big); m.el.toggleAttribute('data-still', still);
        m.say.style.width = `${r.w}px`; m.say.style.setProperty('--tall', `${r.h}px`);
      }
      for (const m of made) {
        const r = m.rect, [x, y, s] = seat(m.name, r, side, m.name === on, m.say.offsetHeight + 7);
        m.layer.style.clipPath = `inset(${r.y}px ${W - r.x - r.w}px ${H - r.y - r.h}px ${r.x}px)`;
        m.pic.style.transform = `translate(${x}px, ${y}px) scale(${s})`; m.cap.style.clipPath = `inset(${dryOf(m.name, y, s)}px 0px 0px 0px)`;
        Object.assign(m.key.style, { left: `${r.x}px`, top: `${r.y}px`, width: `${r.w}px`, height: `${r.h}px` }); m.say.style.transform = `translate(${r.x}px, ${r.y}px)`; m.fill(m.held);
      }
      play();
    };
    /** 큰 띠의 그림만 움직인다. 네 번쯤 돌고 멈추며, 좁아진 띠는 첫 그림으로 돌아온다 */
    const play = () => { for (const m of made) { if (m.name === on && !k.calm() && !done) m.roll(); else { m.film.pause(); if (!done) delete m.film.dataset.on; } } };
    const hit = new Promise((r) => {
      for (const m of made) {
        let from = null;
        const widen = () => { if (!wide || done || on === m.name) return; on = m.name; place(); sound.play('key', { gain: .25, rate: .9 }); };
        m.key.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') widen(); }); m.key.addEventListener('focus', () => { if (m.key.matches(':focus-visible')) widen(); });
        m.key.addEventListener('pointerdown', (e) => { if (e.button > 0 || done) return; sound.open(); from = spotOf(e); try { m.key.setPointerCapture(e.pointerId); } catch { /* 이미 떨어졌다 */ } m.fill(.42); sound.play('squish', { gain: .7 }); });
        m.key.addEventListener('pointermove', (e) => { if (!from) return; const { x, y } = spotOf(e); if (Math.hypot(x - from.x, y - from.y) > 60) { from = null; m.fill(0); } });
        m.key.addEventListener('pointercancel', () => { from = null; m.fill(0); });
        m.key.addEventListener('click', (e) => { if (done || (e.detail > 0 && !from)) return; from = null; done = true; r(m); });
      }
    });
    const sheet = h('section', { class: 'sheet s-way', tabindex: '-1' }, h('ul', { class: 'ways', 'data-side': side }, made.map((m) => m.el))); k.deck.clear(); const laid = k.lay(sheet, 'none'); place(true); await laid; requestAnimationFrame(() => made.forEach((m) => m.el.removeAttribute('data-still')));
    k.deck.rows = () => made.map((m) => m.key); if (on !== 'paper') k.arcade.warm(on).catch(() => {}); const m = await k.until(hit); k.deck.rows = null; k.back = null; m.sheet = sheet; return m;
  }
  /** 고른 띠의 창이 화면 끝까지 열리고, 큰 말은 그림의 맑은 곳 한가운데로 커지며 가서 제목이 된다. 놀이가 올 때까지 그림은 천천히 다가오고 노랑은 점점 느리게 차오른다. brim은 놀이가 다 왔을 때 노랑을 끝까지 채운다 */
  function unfold(m) {
    const s = Math.max(view.w / SHOT[0], view.h / SHOT[1]), calm = k.calm(), sit = (z) => { const y = (view.h - SHOT[1] * s * z) / 2; m.pic.style.transform = `translate(${(view.w - SHOT[0] * s * z) / 2}px, ${y}px) scale(${s * z})`; m.cap.style.clipPath = `inset(${dryOf(m.name, y, s * z)}px 0px 0px 0px)`; };
    const name = m.say.firstChild, r = rectOf(name), was = parseFloat(getComputedStyle(name).fontSize), room = (FACE[m.name].head ?? FACE[m.name].clear) * SHOT[1] * s + (view.h - SHOT[1] * s) / 2, px = Math.min(room * .56, view.w * .66 / widthOf(FACE[m.name].ko), 190), top = 1 - dryOf(m.name, (view.h - SHOT[1] * s) / 2, s) / view.h;
    m.el.dataset.open = '1'; m.sheet.dataset.open = '1'; document.getElementById('bar').dataset.gone = '1'; m.layer.style.clipPath = 'inset(0px 0px 0px 0px)'; m.full.style.transform = `scaleY(${.94 * top})`; sit(1); sound.play('slide', { gain: .6, rate: .86 });
    name.style.transform = `translate(${view.w / 2 - r.left - r.width / 2}px, ${room * .51 - r.top - r.height / 2}px) scale(${px / was})`;
    m.film.loop = true; if (m.film.dataset.on) m.film.play().catch(() => {});
    return {
      open: k.wait(calm ? 60 : OPEN).then(() => { if (!calm) { m.pic.style.transition = 'transform 14s cubic-bezier(.12, .5, .4, 1), filter .3s'; m.cap.style.transition = 'clip-path 14s cubic-bezier(.12, .5, .4, 1)'; sit(1.1); } }),
      brim() { m.full.style.transition = `transform ${calm ? 0 : .2}s cubic-bezier(.4, 0, .3, 1)`; m.full.style.transform = `scaleY(${top + .02})`; return k.wait(calm ? 0 : 190); },
    };
  }
  const blank = () => { const el = h('section', { class: 'sheet s-way', tabindex: '-1', 'data-open': '1' }); return k.lay(el, 'none'); };

  /** 놀이에서 알아들은 말들을 보이고 종이에 남은 물음으로 넘어간다. 배운 말이 먼저 서고, 그 판에서 처음 만난 말(met)이 뒤를 잇는다. 여덟까지 */
  async function caught(heard, met, rest) {
    k.where = ['today']; k.back = () => k.jump('today'); k.bar({ close: () => k.jump('today') });
    const words = [...heard, ...met.map((id) => ({ id, right: true }))].slice(0, 8).map(({ id, right }) => { const unit = units.find((u) => u.unit === id.slice(0, 3)), item = unit?.items.find((x) => x.id === id.slice(4)); return item ? { id: `${unit.unit}-${item.id}`, ko: item.line.ko, word: item.show ?? item.ko, ok: right === false ? 0 : 1 } : null; }).filter(Boolean);
    await k.proofs(words, { top: T('w_caught'), tip: T(heard.some((x) => x.right === false) ? 'w_faint' : 'k_tap'), go: rest ? T('w_rest', { n: rest }) : T('k_keep_on') });
  }

  return async function way({ id = null, play = null } = {}) {
    const s = store.get(), wrong = missedIds(), steps = id ? stepsOf(units, id, { missed: wrong }) : [], qs = steps.map((x) => x.q), { list, best } = id ? waysOf(id, units, s.done) : { list: Object.keys(GAMES), best: k.arcade.turn() };
    if (id && !list.length) return ['study', { id }];
    k.where = ['way', { id }]; k.back = () => k.jump('today'); let pick = play && play in GAMES ? play : null, m = null;
    if (pick) { k.bar({}); await blank(); } else {
      k.bar({ close: () => k.jump('today'), name: T(id ? 'w_ask' : 'w_play'), full: true }); m = await choose(list, list.includes(best) ? best : list[0], { id, left: { all: qs.length, rest: id ? remain(qs, [], wrong).length : 0 } }); pick = m.name;
      if (pick === 'paper') return ['study', { id }];
    }
    const code = k.arcade.warm(pick), pane = m ? unfold(m) : null, deck = deckFor(pick, units, s.done, s.missed); code.catch(() => {}); await pane?.open; let out;
    try { out = await k.arcade.play(pick, deck, { onward: id ? T('k_keep_on') : null, brim: pane?.brim }); if (m) m.sheet.dataset.over = '1'; } catch (e) { if (e === k.GONE) throw e; console.warn(e); k.back = () => k.jump('today'); k.bar({ close: () => k.jump('today') }); await k.lay(k.sheet('wait', null, h('p', { class: 'lead', lang: ui.lang, role: 'alert' }, T(navigator.onLine ? 'load_fail' : 'offline'))), 'big'); await k.go(T('retry')); return ['way', { id }]; }
    const heard = heardOf(out.result, units, s.done), met = metOf(out.result, units, s.done); if (heard.length) store.set({ missed: noted(store.get().missed, heard) });
    if (!id || !out.result) { out.lift(); return ['way', { id }]; } // 놀러 왔거나 끝까지 하지 않았으면 다시 고르는 자리로
    const rest = leadOff(mixed(remain(qs, heard, wrong).map((q) => ({ kind: 'ask', recall: true, q }))).map((x) => x.q), heard, deck); store.set({ now: { id, ids: rest.map((q) => q.id), at: 0, asked: heard.filter((x) => x.right !== null).length, right: heard.filter((x) => x.right).length, words: {} } });
    out.lift(); if (heard.length + met.length) await caught(heard, met, rest.length);
    return ['study', { id }];
  };
}
