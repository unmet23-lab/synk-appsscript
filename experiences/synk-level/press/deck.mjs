// 잉크판 위의 젤리들과 손. 젤리마다 보이지 않는 단추를 겹쳐 손가락, 마우스, 자판, 낭독기가 모두 같은 길로 들어온다.
// press()는 다음에 고른 젤리와 찍을 자리를 돌려준다. 움직이는 동안 들어온 누름은 하나까지 잡아 두었다가 이어서 돌려준다.
import { h } from '../dom.mjs';
import { ROWS } from './hangul.mjs';
import { FINGER } from './hand.mjs';
import { spread, widthOf } from './stage.mjs';
import { spot as spotOf } from './view.mjs';

const SLIDE = 9;                                                       // 이만큼(css px) 움직이면 누름이 아니라 끌기다
const DEEP = [150, 620];                                              // 누르고 있으면 이때부터 깊어지고, 이때 다 눌린다(ms)
const ALT = ['1234567890', '%?!()‘’~:', '“”-/+=;'];                     // 숫자와 부호
const FLICK = -.5;                                                     // 이보다 빠르게(px/ms) 위로 튕기면 놓은 자리와 상관없이 찍힌다
/** 떼는 순간의 빠르기. 마지막 0.09초만 본다. 멈췄다가 떼면 0이다 */
const speedOf = (track, now) => { const [t1, y1] = track.at(-1); if (now - t1 > 70) return 0; const [t0, y0] = track.find(([t]) => t1 - t < 90); return (y1 - y0) / Math.max(12, t1 - t0); };

export function createDeck({ stage, hand, box, paper, sound, buzz, wide, safe = () => 0 }) {
  const deck = { pads: [], keys: [], onInk: null };                     // onInk가 있으면 젤리 밖의 잉크를 톡 쳤을 때 부른다
  let waiter = null, saved = null, spots = [], held = null, rest = null, meet = null, idle = 0, rub = 0, sunk = 0;

  // ── 놓기 ──
  /** 잉크판의 자리: 종이 끝에서 화면 끝까지 */
  const area = () => ({ top: stage.st.goal, bottom: stage.st.h - safe(), wide: stage.st.w });
  /** 글이 다 들어가는 글자 크기 */
  const fit = (word, w, u, most, least = 15) => Math.max(least, Math.min(most, (w - .86 * u) / Math.max(widthOf(word), .1)));
  /** 젤리 하나 */
  function add(item, box_, i, { fine = 1 } = {}) {
    const { x, y, u, w, px } = box_, word = item.word ?? '', size = item.key ? Math.min(px, (w - .36 * u) / Math.max(widthOf(word || 'ㅂ'), .1)) : fit(word, w, u, px), p = stage.add({ x, y, u, w, word, px: size, fine, hidden: true });
    Object.assign(p, { item, value: item.value, spot: null, out: false, most: px });
    p.hit = h('button', { type: 'button', class: `hit${item.key ? ' key' : ''}`, 'aria-label': item.say ?? item.word ?? null, lang: item.lang ?? 'ko', 'data-n': item.n ?? null, vars: { left: `${x - w / 2 - 4}px`, top: `${y - .98 * u}px`, width: `${w + 8}px`, height: `${1.72 * u}px` } });
    p.hit.pad = p; box.append(p.hit); listen(p); (item.key ? deck.keys : deck.pads).push(p); if (item.from) hand.pluck(p, item.from(p)); else hand.rise(p, i); // from이 있으면 잉크가 아니라 종이에 찍힌 말에서 떨어져 나온다
    return p;
  }
  /** 휴대폰의 두 줄 자리나 큰 화면의 한 줄 자리에 이만큼 긴 말(em)까지 또렷하게 들어간다 */
  deck.holds = () => (wide() ? 10 : ((stage.st.w - (stage.st.w < 350 ? 24 : 40) - 12) / 2 - 55) / 17.5);
  /** 젤리 몇 개를 놓는다. 휴대폰은 두 줄, 큰 화면은 한 줄이다. 말이 길면(stack) 휴대폰에서는 한 줄에 하나씩 길게 쌓고, 짧은 말 셋은(abreast) 나란히 놓는다. step은 하나씩 솟는 사이(ms)다 */
  /** 큰 젤리의 너비. 긴 말은 글자가 너무 작아지지 않게 옆으로 넓어진다 */
  const broad = (word, u, a) => (wide() ? Math.max(300, Math.min(420, widthOf(word) * 20 + 1.05 * u)) : Math.max(Math.min(268, a.wide - 72), Math.min(a.wide - 34, widthOf(word) * 19 + 1.05 * u)));
  deck.lay = (items, { big = false, low = 0, stack = false, abreast = false, px = null, fine = 1, like = null, step = 55 } = {}) => {
    deck.clear();
    const a = area(), n = items.length, phone = !wide(), room = a.bottom - a.top - low, tower = stack && !abreast && phone && n > 1, cols = phone ? (n === 1 || tower ? 1 : abreast ? n : 2) : n, rows = Math.ceil(n / cols);
    const u = tower ? Math.min(44, (room - 38) / (n * 1.62 + (n - 1) * .2)) : phone ? Math.min(big ? 78 : cols > 2 ? 48 : 64, (room - 26) / (rows * 1.72 + .3)) : Math.min(big ? 84 : 68, room / 2.5), gapX = phone ? 12 : 18, gapY = tower ? u * .2 : Math.max(10, Math.min(26, u * .3));
    const w = tower ? Math.min(340, a.wide - 40) : n === 1 ? (big ? broad(items[0].word ?? '', u, a) : phone ? Math.min(238, a.wide - 90) : 260) : phone ? Math.min(250, (a.wide - (a.wide < 350 ? 24 : 40) - gapX * (cols - 1)) / cols) : Math.min(236, (Math.min(a.wide, 1120) - 60 - gapX * (n - 1)) / n);
    const tall = rows * 1.62 * u + (rows - 1) * gapY, top = a.top + (room - tall) * (phone ? .40 : .42), late = Math.max(40, Math.min(330, sunk + 170 - performance.now())); // 앞의 젤리가 다 가라앉은 다음에 솟는다
    if (like && n === 1) { const grow = 1.52 * u / like.h, ww = Math.max(1.5 * u, Math.min(a.wide - 56, like.w * grow)); return [add({ n: null, ...items[0] }, { x: a.wide / 2, y: top + .9 * u, u, w: ww, px: like.px * Math.min(grow, ww / like.w) }, late, { fine })]; } // 찍힐 칸(like)과 같은 꼴의 젤리 하나
    const most = px ?? (big ? 40 : tower ? 23 : phone ? 31 : 32), even = Math.min(...items.map((x) => fit(x.word ?? '', w, u, most))); // 함께 놓인 말은 글자 크기가 같다. 가장 긴 말에 맞춘다
    return items.map((item, i) => {
      const c = i % cols, r = Math.floor(i / cols), inRow = r === rows - 1 ? n - r * cols : cols, x = a.wide / 2 + (c - (inRow - 1) / 2) * (w + gapX), y = top + .9 * u + r * (1.62 * u + gapY);
      return add({ n: n > 1 ? i + 1 : null, ...item }, { x, y, u, w, px: even }, late + i * step, { fine });
    });
  };
  /** 큰 젤리 하나와 그 아래 작은 젤리 하나. 할 일은 큰 것이고 작은 것은 딴 길이다. 엔터는 큰 것을 누른다 */
  deck.pair = (one, other) => {
    deck.clear();
    const a = area(), phone = !wide(), room = a.bottom - a.top, uu = phone ? 25 : 28, gap = phone ? 15 : 17, u = Math.min(phone ? 72 : 80, (room - 1.62 * uu - gap - 34) / 1.72), top = a.top + (room - 1.62 * (u + uu) - gap) * .44, late = Math.max(40, Math.min(330, sunk + 170 - performance.now())), px = phone ? 17 : 18;
    const p = add({ n: null, ...one }, { x: a.wide / 2, y: top + .9 * u, u, w: broad(one.word, u, a), px: 40 }, late), q = add({ n: null, ...other }, { x: a.wide / 2, y: top + 1.62 * u + gap + .9 * uu, u: uu, w: Math.min(a.wide - 30, widthOf(other.word) * px + 2.3 * uu), px }, late + 150);
    deck.main = () => p; return [p, q];
  };
  /** 한글 자판과 그 위에서 자라는 말 젤리. onKey(이름)은 누르는 순간 부른다 */
  deck.board = ({ onKey, space = false, marks = false, done = null }) => {
    deck.clear();
    const a = area(), phone = !wide(), room = a.bottom - a.top, W = Math.min(a.wide - 10, 620), pitch = W / 10, rowH = Math.min(phone ? 55 : 60, (room - 108) / (space ? 4 : 3)), u = Math.min(30, rowH / 1.86), w = pitch - (phone ? 4 : 8), foot = phone ? 20 : 26;
    const at = (row, col, of) => a.wide / 2 + (col - (of - 1) / 2) * pitch, yOf = (r) => a.bottom - foot - ((space ? 4 : 3) - r) * rowH + .84 * rowH;
    let i = 0; const put = (item, x, r, ww = w, px = phone ? 21 : 22) => add({ key: true, ...item }, { x, y: yOf(r), u, w: ww, px }, 20 + (i += 1) * 9);
    ROWS.forEach((row, r) => row.forEach((k, c) => put({ word: k.jamo, up: k.up, alt: [...ALT[r]][c], value: k.code, say: k.jamo }, at(r, c, row.length), r)));
    const side = pitch * 1.42 - (phone ? 4 : 8), edge = W / 2 - side / 2 - 2;
    put({ word: '⇧', value: 'shift', say: '윗글쇠' }, a.wide / 2 - edge, 2, side); put({ word: '⌫', value: 'back', say: '지우기' }, a.wide / 2 + edge, 2, side);
    const bar = marks ? pitch * 4.2 : Math.min(230, W * .5); if (space) put({ word: '', value: 'space', say: '띄어쓰기' }, a.wide / 2, 3, bar);
    if (marks) { put({ word: '123', value: 'marks', say: '숫자와 부호' }, a.wide / 2 - edge, 3, side, 15); for (const [ch, dir, say] of [[',', -1, '쉼표'], ['.', 1, '마침표']]) put({ word: ch, value: ch, say }, a.wide / 2 + dir * (bar / 2 + pitch * .5 + 2), 3); }
    deck.onKey = onKey; layer = false;
    const { uu, y } = crown(a, yOf(0), u);
    if (done) { const px = phone ? 26 : 27, p = add({ word: done.word, lang: done.lang, value: 'done', still: true }, { x: a.wide / 2, y, u: uu, w: Math.min(a.wide - 80, widthOf(done.word) * px + 1.5 * uu), px }, 1e7); p.hit.hidden = true; deck.word = null; return p; }
    return bud(a, y, uu);
  };
  /** 자판 위에서 자라는 말 젤리의 자리와 크기, 그리고 아직 빈 말 젤리 */
  const crown = (a, top, u) => { const uu = Math.min(wide() ? 54 : 50, (top - .9 * u - a.top - 14) / 1.7); return { uu, y: a.top + (top - .92 * u - a.top) / 2 + .1 * uu }; };
  const bud = (a, y, uu) => { const px = wide() ? 32 : 31, word = add({ word: '', say: ' ' }, { x: a.wide / 2, y, u: uu, w: 2.1 * uu, px }, 1e7); word.hit.hidden = true; word.most = px; deck.word = word; return word; };
  /** 숫자판. 휴대폰은 전화기처럼 세 줄 넷, 큰 화면은 두 줄이다 */
  deck.digits = ({ onKey, next, lang }) => {
    deck.clear();
    const a = area(), phone = !wide(), order = phone ? [...'123456789', 'back', '0', 'next'] : [...'12345', 'back', ...'67890', 'next'], cols = phone ? 3 : 6, rows = order.length / cols, pitch = (phone ? Math.min(a.wide - 40, 348) : 600) / cols, foot = phone ? 22 : 28, rowH = Math.min(phone ? 55 : 60, (a.bottom - a.top - foot - (phone ? 70 : 96)) / rows), u = Math.min(31, rowH / 1.84), yOf = (r) => a.bottom - foot - (rows - r) * rowH + .84 * rowH;
    order.forEach((v, i) => { const text = v === 'back' ? '⌫' : v === 'next' ? next : v; add({ key: true, word: text, value: /\d/.test(v) ? `Digit${v}` : v, say: v === 'back' ? '지우기' : text, lang: v === 'next' ? lang : 'ko' }, { x: a.wide / 2 + (i % cols - (cols - 1) / 2) * pitch, y: yOf(Math.floor(i / cols)), u, w: pitch - (phone ? 9 : 12), px: v === 'next' ? 17 : 23 }, 20 + i * 14); });
    deck.onKey = onKey; layer = false; deck.typing = (e) => { if (e.key !== 'Enter' || !deck.word?.hit.hidden) return false; onKey('next'); return true; };
    const { uu, y } = crown(a, yOf(0), u); return bud(a, y, uu);
  };
  /** 자라는 말 젤리에 지금의 말을 담는다. 말이 길어지면 젤리도 옆으로 자란다 */
  deck.grow = (text) => {
    const p = deck.word, room = Math.min(stage.st.w - 28, 560); if (!p || p.out) return;
    const px = Math.max(16, Math.min(p.most, (room - .9 * p.u) / Math.max(widthOf(text), .1))), w = Math.max(1.9 * p.u, widthOf(text) * px + 1.02 * p.u);
    if (text) { stage.say(p, text, px); p.w = w; p.wide.to = w; p.wide.v += 90; stage.jolt(p, .42, 0, 0); }
    if (text && p.hit.hidden) { p.show.jump(0); p.hit.hidden = false; hand.rise(p, 0); }
    if (!text && !p.hit.hidden) { p.hit.hidden = true; p.show.to = 0; p.film.to = 0; stage.ripple(p.x.x, p.y.x, .4); stage.wake(); }
    p.hit.setAttribute('aria-label', text || ' '); Object.assign(p.hit.style, { left: `${p.home.x - w / 2 - 4}px`, width: `${w + 8}px` });
  };
  /** 숫자와 부호로 바꾼다 */
  let layer = false;
  deck.layer = (on = !layer) => { layer = on; for (const p of deck.keys) if (p.item.alt) stage.say(p, on ? p.item.alt : p.item.word); const m = deck.keys.find((p) => p.value === 'marks'); if (m) { stage.say(m, on ? '가나' : '123'); m.held.to = on ? 1 : 0; } for (const p of deck.keys) stage.jolt(p, .16); };
  // ── 붙여 보기 ──
  /** 붙은 말 하나의 글자 크기와 몸의 너비 */
  const measure = (word, u) => { const px = Math.min(wide() ? 34 : 33, (stage.st.w - 36 - .9 * u) / widthOf(word)); return { word, px, w: Math.max(2.4 * u, widthOf(word) * px + 1.15 * u) }; };
  const place = (p) => Object.assign(p.hit.style, { left: `${p.home.x - p.w / 2 - 4}px`, top: `${p.home.y - .98 * p.u}px`, width: `${p.w + 8}px`, height: `${1.72 * p.u}px` });
  const touching = (p, q) => Math.abs(p.x.x - q.x.x) < (p.wide.x + q.wide.x) / 2 - 4 && Math.abs(p.y.x - p.z.x - q.y.x) < .66 * (p.u + q.u);
  /** 위의 것을 아래로 끌고 왔을 때: 여럿 가운데 바로 그 젤리 위에 왔는가. 옆의 것에 스친 것은 치지 않는다 */
  const over = (p, q) => Math.abs(p.x.x - q.x.x) < q.wide.x / 2 + 6 && Math.abs(p.y.x - p.z.x - q.y.x) < .9 * q.u;
  /** 위에 하나, 아래에 여럿을 놓는다. 위의 말에 아래의 것을 붙여 보는 자리다. 아래 젤리들의 글자 크기는 모두 같다 */
  const tree = (head, items) => {
    deck.clear();
    const a = area(), phone = !wide(), n = items.length, three = phone && n === 3, cols = phone ? (three ? 3 : Math.min(n, 2)) : n, rows = Math.ceil(n / cols), room = a.bottom - a.top, gapX = three ? 9 : phone ? 12 : 18, u = Math.min(phone ? 60 : 66, (room - 26) / ((rows + 1) * 1.72 + .3)), v = three ? Math.min(u, 48) : u, gapY = Math.max(9, Math.min(22, u * .28));
    const w = phone ? (a.wide - (three || a.wide < 350 ? 24 : 40) - gapX * (cols - 1)) / cols : Math.min(212, (Math.min(a.wide, 1120) - 60 - gapX * (n - 1)) / n), tall = 1.62 * u + rows * (1.62 * v + gapY), top = a.top + (room - tall) * .42, late = Math.max(40, Math.min(330, sunk + 170 - performance.now())), px = Math.min(...items.map((o) => fit(o.word, w, v, phone ? 28 : 30))), own = measure(head.word, u);
    return [add({ n: null, ...head }, { x: a.wide / 2, y: top + .9 * u, u, w: own.w, px: own.px }, late), ...items.map((o, i) => add({ n: i + 1, ...o }, { x: a.wide / 2 + (i % cols - (cols - 1) / 2) * (w + gapX), y: top + 1.62 * u + gapY + .9 * v + Math.floor(i / cols) * (1.62 * v + gapY), u: v, w, px }, late + 90 + i * 55))];
  };
  /** 아래 젤리들이 위의 말 쪽으로 차례로 솟구쳤다 앉는다. 붙여 보라는 말없는 귀띔이다 */
  const lean = (top, below) => { if (held) return; stage.jolt(top, .8, 0, 0); below.forEach((p, i) => setTimeout(() => { if (p.out || p.grabbed || p.path) return; stage.jolt(p, .9, 0, 0); p.y.v -= 300; p.x.v += 1.4 * (top.home.x - p.home.x); }, i * 80)); sound('squish', { gain: .3 }); };
  /** 어간(base)에 어미를 갈아 끼우며 말을 만든다. list는 [{ end: '-는 대로', word: '여는 대로', loose: '열는 대로', lost: { ch: 'ㄹ', at: 0 } }]. 어미를 끌어다 대거나 톡 누르면 찰싹 붙고, 다른 어미를 대면 앞의 어미가 밀려나 제자리로 간다.
   *  turn(자리)은 붙은 말을 종이에 찍으려 할 때 { pad, i }를 준다. shed()는 종이가 밀어낸 말에서 어미를 떼어 버린다 */
  deck.fit = (base, list, until = (p) => p) => {
    const [stem, ...below] = tree({ word: base }, list.map(({ end }, i) => ({ word: end, value: i }))), { u, home: seat } = stem, sits = below.map((p) => ({ home: p.home, word: p.item.word, px: p.px, w: p.w })), root = list[0].end.startsWith('-') ? base.replace(/다$/, '') : base;
    const half = (word, px) => [word, Math.max(1.7 * u, widthOf(word) * px + 1.05 * u)], tail = (i) => half(list[i].end.replace(/^-/, ''), sits[i].px); let core = stem, free = below, busy = null, open = false;
    stem.role = 'stem'; below.forEach((p, i) => { p.role = 'end'; p.i = i; });
    /** 몸이 맡은 말과 누를 자리를 바꾼다. 겉모습은 손이 바꾼다 */
    const dress = (p, role, i = null) => { const at = role === 'end' ? sits[i] : { home: seat, ...measure(role === 'stem' ? base : list[i].word, u) }; Object.assign(p, { role, i, value: i, home: at.home, w: at.w }); p.item = { ...p.item, word: at.word, n: role === 'end' ? i + 1 : null }; p.hit.setAttribute('aria-label', at.word); if (role === 'end') p.hit.dataset.n = String(i + 1); else delete p.hit.dataset.n; place(p); return at; };
    /** 어미가 다가오면 어간은 「다」를 털고 붙을 채비를 한다 */
    const ready = (on) => { if (open === on || core.role !== 'stem' || root === base) return; open = on; stage.say(core, on ? root : base); core.wide.to = on ? half(root, core.px)[1] : core.w; stage.jolt(core, on ? -.7 : .6); };
    /** 빠지는 글자가 붙은 말의 가운데에서 어디에 있는지(px)와 떨어질 자리 */
    const bitOf = (loose, { ch, at }, px, to) => { const all = spread(loose, px), [, from, wide_] = all[at], [, last, end] = all.at(-1); return { ch, to, x: from + wide_ / 2 - (last + end) / 2, y: ch === 'ㄹ' ? .26 * px : 0 }; };
    /** 어미 e를 붙인다. mine은 손에 쥔 젤리로, 그것이 남아 붙은 말이 된다 */
    const link = async (e, mine = null) => {
      const { i } = e, { word, loose, lost } = list[i], old = core.role === 'both' ? core.i : null, stay = mine ?? core, go = stay === core ? e : core, now = measure(loose ?? word, u), stem_ = half(root, core.px), mark = {}; free = free.filter((p) => p !== e);
      dress(stay, 'both', i); const back = old === null ? null : dress(go, 'end', old); if (back) free = [...free, go].sort((a, b) => a.i - b.i); else { go.out = true; if (document.activeElement === go.hit) stay.hit.focus({ preventScroll: true }); go.hit.remove(); } core = stay; open = false; deck.pads = [core, ...free]; stay.turning = loose ? mark : null;
      if (mine) {
        if (held?.p === stay) { const by = held.dx * -.7; held.dx += by; held.once = true; stay.x.to += by; } // 커진 몸의 가운데가 손끝으로 온다
        if (back) { hand.cast(go, back); hand.swell(stay, { ...now, both: stay.wide.x, seam: (stay === e ? -.34 : .34) * stay.wide.x }); } else await hand.meld(stay, go, { ...now, own: stay === e ? tail(i) : stem_, other: stay === e ? stem_ : tail(i), side: stay === e ? -1 : 1 });
      } else { await hand.leap(stay, go, { ...now, own: back ? null : stem_, other: tail(i) }); if (back) hand.cast(go, back); else go.gone = true; if (go.gone) go.show.jump(0); }
      if (loose) setTimeout(() => { if (stay.turning !== mark || stay.gone) return; stay.turning = null; hand.morph(stay, measure(word, u), lost && bitOf(loose, lost, stay.px, sits[i].home)); }, 460); // 「열는 대로」를 읽을 틈을 준 다음에 바뀐다
    };
    const made = {
      get core() { return core; },
      async turn(spot) {
        const hint = () => { if (held) rouse(); else if (core.role === 'both') hand.beckon(core, spot); else lean(core, free); }, rouse = () => { clearTimeout(idle); idle = setTimeout(hint, 2200); }; core.hit.hidden = false; deck.main = () => (core.role === 'both' ? core : null);
        meet = (p) => {
          if (!p) { ready(false); return; } if (held?.once) return; const e = p.role === 'end' ? p : free.find((x) => over(p, x)); if (!e) return;
          if (e !== p || touching(p, core)) { busy = link(e, p); rouse(); } else ready(Math.abs(p.x.x - core.x.x) < (p.wide.x + core.wide.x) / 2 + 40 && Math.abs(p.y.x - p.z.x - core.y.x) < 1.95 * u);
        };
        for (;;) {
          const { pad, spot: at } = await until(deck.press({ to: [spot], coax: 1800, wink: hint })); await until(busy);
          if (pad.role === 'stem') { hand.home(pad); lean(core, free); continue; } // 어간만으로는 말이 되지 않는다
          if (pad.role === 'end') { busy = link(pad, at ? pad : null); await until(busy); if (!at) continue; }
          meet = null; deck.main = null; core.hit.hidden = true; if (core.turning) { core.turning = null; const now = measure(list[core.i].word, u); stage.say(core, now.word, now.px); } return { pad: core, i: core.i };
        }
      },
      shed() { const { i } = core, [word, w] = tail(i); hand.part(core, dress(core, 'stem'), { word, w, px: sits[i].px }, sits[i].home); },
    };
    return made;
  };
  /** 새 문형(form)에 말을 대 본다. 붙는 말(right)은 찰싹 붙어 made가 되고, 못 붙는 말은 서로 밀어내며 튕겨 나가 가라앉는다. 끌다가 닿으면 그 자리에서 붙고, 손을 떼지 않은 채 종이까지 가져가 찍을 수 있다. 답: 하나가 된 젤리 */
  deck.join = async (form, words, right, word, until = (p) => p, off = () => {}) => {
    const [b, ...rest] = tree({ word: form }, words.map((w) => ({ word: w }))), a = rest.find((p) => p.item.word === right); let left = rest;
    const refuse = async (p, mine) => {
      const near_ = mine === b ? [b, p] : [p, b]; if (mine) { clearTimeout(held?.deep); clearTimeout(held?.full); held = null; paper.classList.remove('grab'); }
      left = left.filter((x) => x !== p); p.out = true; p.hit.remove(); deck.pads = [b, ...left]; off(p.item.word); await hand.repel(...near_); hand.sink(p, 120);
    };
    let hit; for (;;) {
      meet = (p) => { const q = !p ? null : p === b ? left.find((x) => over(p, x)) : touching(p, b) ? b : null; if (!q) return; const c = p === b ? q : p; if (c === a) { meet = null; give({ pad: p, met: true }); } else refuse(c, p); };
      hit = await until(deck.press({ coax: 1500, wink: () => lean(b, left) })); if (hit.met || hit.pad === a) break;
      if (hit.pad === b) { hand.home(b); lean(b, left); continue; } await until(hand.charge(hit.pad, b)); await until(refuse(hit.pad, null));
    }
    const [p, q] = hit.met && hit.pad === a ? [a, b] : [b, a]; meet = null; for (const x of left) if (x !== a) { x.out = true; x.hit.remove(); hand.sink(x, 60); } // 쥔 쪽이 남는다
    const room = stage.st.w - 36, { u } = p, most = wide() ? 34 : 33, px = Math.min(most, (room - .9 * u) / widthOf(word)), w = Math.max(2.4 * u, widthOf(word) * px + 1.15 * u), { x, y } = b.home;
    const bare = (o) => (o === a ? (b.item.word.startsWith('-') ? o.item.word.replace(/다$/, '') : o.item.word) : o.item.word.replace(/^-/, '')), half = (o) => [bare(o), Math.min(o.w, Math.max(1.9 * u, widthOf(bare(o)) * o.px + 1.05 * u))], halves = [half(a), half(b)]; // 「도착하다」는 「다」를, 「-는 대로」는 앞줄을 털고 붙는다
    q.out = true; q.hit.remove(); deck.pads = [p]; p.home = { x, y }; p.item = { ...p.item, n: null, word }; p.hit.setAttribute('aria-label', word); p.hit.removeAttribute('data-n'); Object.assign(p.hit.style, { left: `${x - w / 2 - 4}px`, width: `${w + 8}px` });
    if (!hit.met) { await until(hand.fuse(a, b, { word, px, w, x, y, halves })); return p; }
    if (held?.p === p) { const by = held.dx * -.7; held.dx += by; p.x.to += by; } const [own, other] = p === a ? halves : [...halves].reverse(); await until(hand.meld(p, q, { word, px, w, own, other })); return p; // 커진 몸의 가운데가 손끝으로 온다
  };
  /** 할 수 있게 된 젤리를 띄우거나 가라앉힌다 */
  deck.offer = (p, on) => { if (p.out || p.hit.hidden === !on) return; p.hit.hidden = !on; if (on) { p.show.jump(0); hand.rise(p, 0); } else { p.show.to = 0; p.film.to = 0; stage.wake(); } };
  deck.shift = (on) => { for (const p of deck.keys) if (p.item.up && p.item.up !== p.item.word) { stage.say(p, on ? p.item.up : p.item.word); stage.jolt(p, .3); } const s = deck.keys.find((p) => p.value === 'shift'); if (s) { s.held.to = on ? 1 : 0; stage.wake(); } };
  /** 남은 젤리를 잉크로 녹인다 */
  deck.melt = (but = null) => { clearTimeout(rub); let i = 0; for (const p of [...deck.pads, ...deck.keys]) { if (p.out) continue; if (p === but) continue; p.out = p.sunk = true; p.hit.remove(); hand.sink(p, (i += 1) * (p.item.key ? 7 : 40)); } if (i) sunk = performance.now() + i * (deck.keys.length ? 7 : 40); deck.pads = deck.pads.filter((p) => p === but); deck.keys = []; deck.word = null; deck.onKey = null; deck.typing = null; };
  /** 고른 젤리는 제 할 일을 하고 스스로 녹는다. 더 누를 수 없게만 한다 */
  deck.done = (p) => { p.out = true; p.hit.remove(); deck.pads = deck.pads.filter((x) => x !== p); };
  /** 찍는 도중에 자리를 떠나면 그 젤리를 떼어 줄 사람이 없어 종이에 남는다. 있던 자리에서 맑게 사라지게 한다 */
  const sweep = () => { for (const p of stage.pads) if (p.out && !p.sunk && !p.gone) hand.fade(p); };
  deck.clear = () => { sweep(); deck.melt(); saved = null; spots = []; deck.rows = null; deck.main = null; meet = null; clearTimeout(idle); };

  // ── 손 ──
  const give = (hit) => { clearTimeout(idle); if (hit.pad?.out) return; hit.pad?.item?.now?.(); if (waiter) { const r = waiter; waiter = null; r(hit); } else saved = hit; };
  /** 찍을 자리들. 하나면 톡 누르기만 해도 거기로 간다 */
  deck.press = ({ to = [], ms = 0, coax = 9000, wink = nudge } = {}) => {
    spots = to;
    if (saved && !saved.pad?.out) { const hit = saved; saved = null; return Promise.resolve(hit); }
    clearTimeout(idle); idle = setTimeout(wink, coax);
    return new Promise((r) => { waiter = r; if (ms) setTimeout(() => { if (waiter === r) { waiter = null; r({ late: true }); } }, ms); });
  };
  /** 오래 가만히 있으면 한 번만 꿈틀한다 */
  const nudge = () => { const p = deck.pads[0]; if (!p || p.out || held) return; stage.jolt(p, 1.1, 40, 0); stage.ripple(p.x.x, p.y.x, .5); };
  /** 찍을 자리를 밖에서 고른다(종이의 줄을 직접 눌렀을 때) */
  deck.choose = (pad, spot) => { if (pad && !pad.out) give({ pad, spot }); };
  /** 젤리가 ms 동안 밑동부터 차오른다. 다 차거나 젤리와 잉크를 누르면 넘어가고, 종이를 누르면 빛이 빠지며 멈춘다. 답: 'go' | 'stay' */
  deck.charge = (p, ms) => new Promise((r) => { const end = (how) => { if (rest?.end !== end) return; rest = null; p.fill = null; if (how === 'stay') { p.held.to = 0; stage.wake(); } r(how); }; rest = { end }; stage.fill(p, ms).then(() => end('go')); });
  /** 젤리 없이 기다린다. 기다리던 것이 끝나거나 잉크를 누르면 'go', 종이를 누르면 'stay' */
  deck.pause = (until) => new Promise((r) => { const end = (how) => { if (rest?.end !== end) return; rest = null; r(how); }; rest = { end }; until.then(() => end('go')); });
  deck.stay = () => rest?.end('stay');
  deck.free = () => { rest?.end('go'); deck.onInk = null; waiter = null; saved = null; held = null; meet = null; deck.rows = null; deck.main = null; };

  /** 자판: 누르는 순간 말이 된다. up은 컴퓨터 자판의 윗글쇠를 함께 눌렀는지 */
  function strike(p, up = null) {
    p.press.to = 1; p.held.to = 1; stage.jolt(p, .5); sound('key', { gain: p.value === 'space' || p.value === 'back' ? .8 : .62 }); buzz(5);
    setTimeout(() => { p.press.to = 0; if (p.value !== 'shift' && p.value !== 'marks') p.held.to = 0; stage.wake(); }, 70);
    if (p.value === 'marks') { deck.layer(); return; }
    if ((layer && p.item.alt) || p.value === ',' || p.value === '.') { deck.onKey?.('text', layer && p.item.alt ? p.item.alt : p.value); return; }
    deck.onKey?.(p.value, up);
  }
  /** 쥔 채 손을 멈추고 있어도 다른 젤리가 다가와 닿으면 붙는다 */
  const watch = () => { if (!held?.moved || !meet) return; meet(held.p); requestAnimationFrame(watch); };
  function listen(p) {
    const el = p.hit;
    el.addEventListener('pointerdown', (e) => {
      if (e.button > 0) return; e.preventDefault(); sound.open?.(); if (rest) { rest.end('go'); return; } if (p.out) return;
      if (p.item.key) { strike(p); if (p.value === 'back') { clearTimeout(rub); const more = () => { strike(p); rub = setTimeout(more, 75); }; rub = setTimeout(more, 420); try { el.setPointerCapture(e.pointerId); } catch { /* 이미 떨어졌다 */ } } return; } // 지우기는 누르고 있으면 이어서 지운다
      if (p.item.hold) { try { el.setPointerCapture(e.pointerId); } catch { /* 이미 떨어졌다 */ } grip(p, true, e); return; }
      for (const o of deck.pads) if (o !== p) hand.recall(o); // 어디에 찍는지 보여 주러 나갔던 젤리는 얼른 돌아온다
      const { x, y } = spotOf(e), mouse = e.pointerType === 'mouse'; held = { p, id: e.pointerId, x, y, dx: p.x.x - x, dy: mouse ? p.y.x - y : .2 * p.u - FINGER, moved: false, track: [[e.timeStamp, y]] }; // 손가락은 젤리를 가리니 위로 띄우고, 마우스는 쥔 자리 그대로 끈다
      try { el.setPointerCapture(e.pointerId); } catch { /* 이미 떨어졌다 */ }
      hand.touch(p, x, y); paper.classList.add('grab');
      const mine = held; mine.since = performance.now(); mine.deep = setTimeout(() => { if (held === mine && !mine.moved) hand.sinkIn(p, false); }, DEEP[0]); mine.full = setTimeout(() => { if (held === mine && !mine.moved) hand.sinkIn(p, true); }, DEEP[1]);
    });
    el.addEventListener('pointermove', (e) => {
      const { x, y } = spotOf(e); if (held?.p !== p) { if (e.pointerType === 'mouse' && !p.out && !p.item.key) stage.poke(p, x, y, .34); return; }
      held.track.push([e.timeStamp, y]); if (held.track.length > 24) held.track.shift();
      if (!held.moved && Math.hypot(x - held.x, y - held.y) < SLIDE) { stage.poke(p, x, y, 1); return; }
      if (!held.moved) { held.moved = true; if (meet) requestAnimationFrame(watch); } const spot = hand.drag(p, x + held.dx, y + held.dy, spots); meet?.(p);
      for (const s of spots) s.el?.toggleAttribute('data-near', s === spot);
    });
    el.addEventListener('pointerleave', () => { if (held?.p !== p && !p.out && !p.item.key) stage.lift(p); });
    const up = (e, gone) => {
      if (p.item.key) { clearTimeout(rub); return; }
      if (p.item.hold && p.since) { grip(p, false, e); return; }
      if (held?.p !== p) return;
      clearTimeout(held.deep); clearTimeout(held.full); p.force = held.moved ? .35 : Math.max(0, Math.min(1, (performance.now() - held.since - DEEP[0]) / (DEEP[1] - DEEP[0])));
      const { moved, track } = held, speed = speedOf(track, e.timeStamp), spot = p.spot; held = null; paper.classList.remove('grab'); meet?.(null);
      for (const s of spots) s.el?.removeAttribute('data-near');
      if (gone) { hand.home(p); return; }
      if (!moved) { give({ pad: p, spot: null }); return; }
      if (spot) give({ pad: p, spot }); else if (speed < FLICK && spots.length === 1) give({ pad: p, spot: spots[0] }); else hand.home(p);
    };
    el.addEventListener('pointerup', (e) => up(e, false)); el.addEventListener('pointercancel', (e) => up(e, true));
    el.addEventListener('contextmenu', (e) => e.preventDefault());
    el.addEventListener('click', (e) => { if (e.detail > 0 || p.out) return; sound.open?.(); if (rest) { rest.end('go'); return; } if (p.item.key) strike(p); else if (p.item.hold) grip(p, !p.since); else { hand.touch(p, p.x.x, p.y.x); give({ pad: p, spot: null }); } }); // 자판과 낭독기
  }
  /** 꾹 누르고 있는 젤리. 톡 건드리기만 하면 켜 둔 채로 두고, 다시 누르면 놓는다 */
  function grip(p, on, e = null) {
    if (on) {
      if (p.since) { p.latch = false; return; }
      p.since = performance.now(); p.latch = false; const { x, y } = e ? spotOf(e) : { x: p.x.x, y: p.y.x }; hand.touch(p, x, y); setTimeout(() => { if (p.since) hand.sinkIn(p, false); }, 120); p.item.hold(true); return;
    }
    if (e && !p.latch && performance.now() - p.since < 260) { p.latch = true; return; }
    p.since = 0; p.press.hz = 15; p.press.to = 0; p.held.to = 0; stage.lift(p); stage.jolt(p, -1.1, 0, 0); stage.ripple(p.x.x, p.y.x, .8); sound('peel', { gain: .6 }); p.item.hold(false);
  }
  deck.strike = (value) => { const p = deck.keys.find((k) => k.value === value); if (p) strike(p); return Boolean(p); };
  /** 젖은 잉크를 손끝으로 저으면 물결이 따라온다 */
  let stir = null;
  box.addEventListener('pointerdown', (e) => { if (e.target !== box) return; sound.open?.(); if (rest) { rest.end('go'); return; } deck.onInk?.(); const { x, y } = spotOf(e); stir = [x, y]; stage.ripple(x, y, .8); sound('squish', { gain: .28, rate: .72 }); });
  box.addEventListener('pointermove', (e) => { const { x, y } = spotOf(e); if (!stir || Math.hypot(x - stir[0], y - stir[1]) < 34) return; stir = [x, y]; stage.ripple(x, y, .5); for (const p of deck.pads) if (Math.hypot(p.x.x - x, p.y.x - y) < 190) stage.jolt(p, .16, (p.x.x - x) * .22, 0); });
  for (const end of ['pointerup', 'pointercancel', 'pointerleave']) box.addEventListener(end, () => { stir = null; });
  paper.addEventListener('pointerdown', () => { sound.open?.(); rest?.end('stay'); });
  /** 종이의 빈칸을 직접 눌러도 대답한다. 찍을 젤리가 하나면 그 젤리가 날아와 찍히고, 여럿이면 고를 젤리들이 차례로 솟았다 앉는다 */
  paper.addEventListener('click', (e) => {
    if (!waiter || held || e.target.closest?.('button')) return; const x = e.clientX, y = e.clientY, on = ({ el }) => { if (!el || el.tagName === 'BUTTON') return false; const r = el.getBoundingClientRect(); return x > r.left - 14 && x < r.right + 14 && y > r.top - 12 && y < r.bottom + 12; };
    const spot = spots.find(on); if (!spot) return; const free = deck.pads.filter((p) => !p.out && !p.hit.hidden && !p.item.hold && !p.item.still), one = deck.word && !deck.word.hit.hidden ? deck.word : deck.main?.() ?? (free.length === 1 ? free[0] : null);
    if (one && free.includes(one)) { hand.touch(one, one.x.x, one.y.x); give({ pad: one, spot }); return; }
    free.forEach((p, i) => setTimeout(() => { if (!waiter || p.out || held?.p === p) return; stage.ripple(p.x.x, p.y.x, .6); if (hand.calm()) return; p.y.v -= 1500; p.sq.v -= 2.2; stage.wake(); if (!i) sound('lift', { gain: .5 }); }, i * 60));
  });
  addEventListener('keydown', (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey || document.querySelector('dialog[open]')) return;
    if (deck.keys.length && !rest) { // 컴퓨터 자판의 자리를 그대로 두벌식으로 읽는다. 한영 전환을 하지 않아도 된다
      const p = deck.keys.find((k) => k.value === (e.code === 'Backspace' ? 'back' : e.code === 'Space' ? 'space' : e.code.replace('Numpad', 'Digit')));
      if (p) { e.preventDefault(); sound.open?.(); strike(p, p.value.startsWith('Key') ? e.shiftKey : null); return; }
      if (deck.typing?.(e)) { e.preventDefault(); return; }
    }
    const n = /^(?:Digit|Numpad)([1-9])$/.exec(e.code)?.[1], one = deck.main?.() ?? (deck.pads.length === 1 && !deck.word ? deck.pads[0] : null), solo = deck.word && !deck.word.hit.hidden ? deck.word : one?.item.still || one?.hit.hidden ? null : one;
    if (rest && e.target.tagName !== 'BUTTON' && (n || e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); rest.end('go'); return; }
    if (deck.onInk && e.target.tagName !== 'BUTTON' && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); if (!e.repeat) deck.onInk(); return; }
    if (n && !deck.keys.length) { const row = deck.rows?.()?.[n - 1], p = deck.pads.find((x) => x.item.n === Number(n)); if (row) { e.preventDefault(); row.click(); } else if (p) { e.preventDefault(); sound.open?.(); hand.touch(p, p.x.x, p.y.x); give({ pad: p, spot: null }); } return; }
    if (solo?.item.hold && (e.key === 'Enter' || e.key === ' ') && e.target.tagName !== 'BUTTON') { e.preventDefault(); if (!e.repeat) { sound.open?.(); grip(solo, !solo.since); } return; }
    if (e.key === 'Enter' && solo && !e.repeat && e.target.tagName !== 'BUTTON') { e.preventDefault(); sound.open?.(); hand.touch(solo, solo.x.x, solo.y.x); give({ pad: solo, spot: null }); }
  });
  return deck;
}
