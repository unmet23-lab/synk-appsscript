// 손이 하는 일: 집기, 끌기, 날려 찍기, 떼기, 튕겨 돌아오기, 잉크에서 솟고 녹기. 때(ms)와 세기는 모두 여기에 있다.
const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });
const ease = (t) => (t < .5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
export const MAGNET = 58;         // 찍을 자리에 이만큼 가까워지면 끌려 들어간다(css px)
const COVER = 1.06, OVER = .16;     // 찍는 순간 눈에 보이는 몸: 높이는 빈자리의 1.06배, 너비는 빈자리보다 그 높이의 .16만큼만 넓다. 도장이 곁의 글자를 덮지 않는다
const BODY = { slack: .083, rim: .415, tall: 1.63 }; // 보이는 너비는 size × (wide + 테 × u × slim)이고 테는 쉴 때 .083, 꾹 눌리면 .415다. 눌린 높이는 size × 1.63 × u × slim이다(그려서 잰 값)
const mix = (a, b, t) => a + (b - a) * t, clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const FINGER = 44;         // 끄는 동안 젤리를 손가락 위로 띄워 글자가 가려지지 않게 한다

export function createHand(stage, { sound = () => {}, buzz = () => {}, calm = () => false, splash = () => {} } = {}) {
  const near = (p, spots, x, y) => { let best = null; for (const s of spots) { const at = s.at(), d = Math.hypot(at.x - x, (at.y - y) * 1.15); if (d < (s.reach ?? MAGNET) && (!best || d < best.d)) best = { s, d, at }; } return best; };

  /** 덜 벗겨진 검은 막을 얼른 털어 낸다 */
  const shed = (p) => { p.dry = true; if (p.ink.to < 1 && !p.gone) { p.ink.hz = 20; p.ink.to = 1; } if (p.film.x < .985) { p.film.hz = 9; p.film.to = 1; } if (p.show.x < .99) { p.show.hz = 24; p.show.to = 1; } };
  /** 손이 닿았다 */
  function touch(p, x, y) {
    shed(p); if (p.path?.soft) p.path = null; p.fill = null; p.held.to = 1; p.press.hz = 15; p.press.to = .34; p.force = 0; stage.poke(p, x, y, 1); stage.jolt(p, .22, 0, 0); sound('squish', { gain: .8 }); buzz(6);
  }
  /** 떼지 않고 꾹 누르고 있다: 천천히 더 깊이 눌리고, 다 눌리면 한 번 툭 걸린다. 오래 누른 만큼 진하고 무겁게 찍힌다 */
  function sinkIn(p, full) { if (!full) { p.press.hz = 2.6; p.press.to = .80; } else { stage.jolt(p, .55, 0, 0); stage.ripple(p.x.x, p.y.x, .9); sound('snap', { gain: .55, rate: .8 }); buzz(9); } stage.wake(); }
  /** 빈자리에 꼭 맞는 몸. 답: 납작해질 몫과 몸의 너비 */
  const bodyFor = (p, fit, size, x, over = OVER) => { const thin = clamp(fit.h * COVER / (BODY.tall * p.u * size), .3, 1.05), room = 2 * Math.min(x, stage.st.w - x) - 6, want = Math.min(fit.w + over * fit.h, room / 1.06); return { thin, want, room, wide: Math.max(.4 * p.u, want / size - BODY.rim * p.u * thin) }; };
  /** 지금 눌린 정도에서 테의 너비 */
  const rimOf = (p, slim) => mix(BODY.slack, BODY.rim, clamp(p.press.x)) * p.u * slim;
  /** 빈자리에 붙을 때의 크기: 찍힐 글자보다 조금만 커서 둘레의 글이 보인다 */
  const snug = (p, el) => { const px = el?.matches?.('.slot') ? parseFloat(getComputedStyle(el).fontSize) : 0; return px ? Math.max(.6, Math.min(1.7, 1.16 * px / p.px)) : 1; };
  /** 집어 끈다. spots는 찍을 수 있는 자리들. 가까우면 붙는다. x와 y는 젤리의 가운데가 갈 자리다 */
  function drag(p, x, y, spots) {
    if (!p.grabbed) { p.grabbed = true; p.press.to = 0; p.z.to = 24; p.stick.x = .55; p.stick.to = 0; p.x.hz = p.y.hz = 10.5; stage.ripple(p.x.x, p.y.x, .7); sound('lift'); buzz(4); }
    const hit = near(p, spots, x, y);
    p.touch.d.to = .35;
    if (hit) { if (p.spot !== hit.s) { p.spot = hit.s; p.size.to = snug(p, hit.s.el); if (hit.s.el?.matches?.('.slot')) p.wide.to = Math.min(p.w, bodyFor(p, { w: hit.s.el.offsetWidth, h: hit.s.el.offsetHeight }, p.size.to, hit.at.x, .7).wide); sound('snap'); buzz(5); } p.x.to = hit.at.x; p.y.to = hit.at.y + stage.wordAt(p) * p.size.to; } else { p.x.to = x; p.y.to = y; p.size.to = 1; if (p.spot) p.wide.to = p.w; p.spot = null; }
    stage.wake(); return p.spot;
  }
  /** 제자리로 돌아온다 */
  function home(p) {
    p.grabbed = false; p.spot = null; p.held.to = 0; p.press.to = 0; p.slim.to = p.size.to = 1; p.wide.to = p.w; stage.lift(p); p.x.hz = p.y.hz = 5.6; p.x.zeta = p.y.zeta = .78; p.x.to = p.home.x; p.y.to = p.home.y; p.z.to = 0; stage.wake();
    setTimeout(() => { if (!p.gone && !p.grabbed) { stage.ripple(p.home.x, p.home.y, .5); stage.jolt(p, .5, 0, 0); } }, 170);
  }

  /** 젤리가 찍을 자리 쪽으로 제 발로 솟았다가 돌아온다. 어디에 찍는 것인지 말없이 보여 준다 */
  async function beckon(p, spot) {
    if (calm() || p.out || p.gone || p.grabbed || p.path || p.held.to || p.film.x < .97) return;
    const from = { ...p.home }, to = spot.at(); p.away = true; stage.lift(p); p.press.to = .5; p.sq.v += .4; stage.wake(); await wait(90); if (p.out || p.gone || p.grabbed || p.path || p.held.to) return; if (!p.away) { p.press.to = 0; stage.wake(); return; }
    p.press.to = 0; stage.ripple(from.x, from.y, .7); sound('lift', { gain: .7 }); spot.el.animate([{ filter: 'none' }, { filter: 'brightness(.9)', offset: .45 }, { filter: 'none' }], { duration: 1050, easing: 'ease-in-out' });
    await new Promise((done) => { p.path = { t: 0, time: 1.05, soft: true, done, at: (t) => { const k = Math.sin(Math.PI * t) ** 1.25 * .46; return { x: from.x + (to.x - from.x) * k, y: from.y + (to.y - from.y) * k, z: 62 * k }; } }; stage.wake(); });
    if (p.out || p.gone || p.held.to) return; p.press.jump(.4); p.press.to = 0; p.sq.v += 1.5; stage.ripple(from.x, from.y, .8); sound('land', { gain: .5 }); stage.wake();
  }

  /** 다른 젤리를 쥐었으니 귀띔하러 나갔거나 나가려던 젤리를 불러들인다 */
  const recall = (p) => { p.away = false; if (p.path?.soft) { p.path = null; home(p); } };

  /** 자리로 날아가 꾹 찍는다. onTouch는 잉크가 종이에 닿은 순간. 손에 쥔 채면 그 자리에서 바로 누른다. size는 찍힐 글자가 젤리 속 글자의 몇 배인지, fit은 찍을 빈자리의 너비와 높이(css px). 몸이 빈자리에 꼭 맞게 납작해진다 */
  async function stamp(p, to, { onTouch = () => {}, hold = 95, heavy = 1, fit = null, size = 1 } = {}) {
    const force = p.force; heavy *= 1 + .5 * force; hold += 55 * force; p.force = 0; p.press.hz = 15; if (size > 1.15) stage.crisp(p, size);
    const { thin, want, room, wide: body } = fit ? bodyFor(p, fit, size, to.x) : { thin: 1, want: p.wide.to, room: 1e4, wide: p.wide.to }, from = { x: p.x.x, y: p.y.x, z: p.z.x }, goal = { x: to.x, y: to.y + stage.wordAt(p, 1, thin) * size }, far = Math.hypot(goal.x - from.x, goal.y - from.y);
    const was = { size: p.size.x, slim: p.slim.x, seen: p.size.x * (p.wide.x + rimOf(p, p.slim.x)) }, end = fit ? want : size * (body + BODY.rim * p.u); // 나는 동안에도 보이는 너비가 곧게 이어져 속의 글자가 몸 밖으로 잘리지 않는다
    shed(p); p.held.to = 1; stage.lift(p);
    if (calm()) { p.film.jump(1); p.x.jump(goal.x); p.y.jump(goal.y); p.z.jump(0); p.size.jump(size); p.slim.jump(thin); p.wide.jump(body); p.press.jump(1); stage.wake(); onTouch(); sound('stamp', { gain: heavy }); await wait(200); return; }
    if (!p.grabbed) { p.press.to = .5; p.sq.v += .4; stage.wake(); await wait(42); p.stick.x = .6; p.stick.to = 0; stage.ripple(from.x, from.y, .8); sound('lift'); }
    const time = Math.max(.085, Math.min(.21, .10 + far / 3600)), arc = p.grabbed ? 0 : Math.min(54, 18 + far * .10);
    p.press.to = 0; p.grabbed = false; p.spot = null;
    await new Promise((done) => { p.path = { t: 0, time, done, at: (t) => { const k = ease(t); const now = mix(was.size, size, k), slim = mix(was.slim, thin, k); p.size.jump(now); p.slim.jump(slim); p.wide.jump(Math.max(.4 * p.u, mix(was.seen, end, k) / now - rimOf(p, slim))); return { x: from.x + (goal.x - from.x) * k, y: from.y + (goal.y - from.y) * k, z: from.z * (1 - k) + arc * Math.sin(Math.PI * Math.min(1, t * 1.02)) ** .9 }; } }; stage.wake(); });
    const give = clamp((room / want - 1) / .16, .12); // 화면 끝에 붙은 자리에서는 덜 퍼진다
    p.z.jump(0); p.press.hz = 19; p.press.to = 1.06; p.sq.v += 1.3 * heavy * mix(.6, 1, give); p.wide.hz = 13; p.wide.to = body; p.wide.v += Math.min(300, 1.1 * want) * heavy * give / Math.max(1, size); p.x.jump(goal.x); p.y.jump(goal.y); stage.wake();
    await wait(26);
    onTouch(); if (force > .97 && fit?.h > 88) splash({ x: to.x, y: to.y }, body * size, 1.05 * p.u * thin * size); sound('stamp', { gain: Math.min(1.5, heavy), rate: 1 - .13 * force }); buzz(18 + Math.round(14 * force));
    await wait(hold);
  }
  /** 종이에서 끈끈하게 떨어진다. 글자는 종이에 남고, 말을 다 건넨 젤리는 윗줄로 솟지 않고 그 자리에서 보는 쪽으로 살짝 커지며 맑게 사라진다. 속의 글자는 몸과 함께 옅어져서 글자 없는 덩어리로 보이는 때가 없다 */
  async function peel(p) {
    p.ink.hz = 7; p.ink.to = 0;
    if (calm()) { p.show.to = 0; p.gone = true; stage.wake(); return; }
    p.press.hz = 13; p.press.to = .4; p.stick.hz = 9; p.stick.to = .6; p.z.hz = 6.5; p.z.to = 3; stage.wake();
    await wait(60);
    sound('peel'); buzz(8); p.stick.hz = 12; p.stick.to = 0; p.sq.v -= .9; p.z.to = 6; p.size.hz = 5; p.size.zeta = 1; p.size.to = p.size.x * 1.08; p.show.hz = 6.5; p.show.to = 0; p.gone = true; stage.wake();
  }
  /** 틀렸다: 종이가 밀어내고 고무처럼 튕겨 제자리로 온다 */
  async function reject(p) {
    p.wide.hz = 6.4; p.wide.to = p.w; p.size.to = p.slim.to = 1; p.press.hz = 15; p.press.to = 0; p.sq.v -= 2.6; p.side.v += (p.home.x < p.x.x ? -1 : 1) * 150; sound('bounce'); buzz([10, 38, 12]);
    if (calm()) { p.x.jump(p.home.x); p.y.jump(p.home.y); p.held.to = 0; stage.wake(); return; }
    const from = { x: p.x.x, y: p.y.x }, to = p.home;
    await new Promise((done) => { p.path = { t: 0, time: .30, done, at: (t) => { const k = 1 - (1 - t) ** 2.2; return { x: from.x + (to.x - from.x) * k, y: from.y + (to.y - from.y) * k, z: 58 * Math.sin(Math.PI * t) ** .85 }; } }; stage.wake(); });
    p.held.to = 0; p.press.jump(.55); p.press.to = 0; p.sq.v += 2.2; stage.ripple(to.x, to.y, 1); sound('land', { gain: .7 });
    p.x.to = to.x; p.y.to = to.y; p.z.to = 0; stage.wake();
  }
  /** 한 덩이가 된 몸이 잘록했다가 출렁이며 부푼다. seam은 이어 붙은 자리(가운데에서 px) */
  function swell(p, { word, px, w, both, seam }) {
    p.w = w; p.wide.jump(both); p.wide.hz = 3.7; p.wide.zeta = .33; p.wide.to = w; p.touch.x = seam; p.touch.y = .1 * p.u; p.touch.d.hz = 4.6; p.touch.d.zeta = .42; p.touch.d.jump(1.15); p.touch.d.to = 0;
    stage.say(p, word, px); p.ink.jump(.30); p.ink.hz = 7; p.ink.to = 1; p.sq.v += 1.5; stage.ripple(p.x.x, p.y.x, 1.5); stage.ripple(p.x.x - both * .3, p.y.x, .8); sound('squish', { gain: 1.2, rate: .78 }); sound('snap', { gain: .9, rate: .72 }); buzz([16, 34, 9]); stage.wake();
    setTimeout(() => { p.wide.hz = 6.4; p.wide.zeta = .52; p.touch.d.hz = 13; p.touch.d.zeta = .7; p.ink.hz = 12; }, 590);
  }
  /** 쥔 젤리에 다른 젤리가 달려와 와락 붙는다. 손에서 떼지 않은 채 한 덩이로 출렁이고, 그대로 종이까지 끌고 갈 수 있다 */
  async function meld(p, q, { word, px, w, own: [head, wp], other: [tail, wq], side = q.x.x < p.x.x ? -1 : 1 }) {
    const lap = 13; q.held.to = 1; q.press.to = 0; stage.lift(q);
    if (calm()) { q.show.jump(0); q.gone = true; p.w = w; p.wide.jump(w); stage.say(p, word, px); stage.wake(); return; }
    stage.say(p, head); stage.say(q, tail); p.wide.to = wp; q.wide.to = wq; p.sq.v -= .8; const from = { x: q.x.x, y: q.y.x, z: Math.max(0, q.z.x) }; sound('lift', { gain: .6 });
    await new Promise((done) => { q.path = { t: 0, time: .10, done, at: (t) => { const k = t * t, goal = p.x.x + side * ((wp + wq) / 2 - lap * 2); return { x: from.x + (goal - from.x) * k, y: from.y + (p.y.x - from.y) * k, z: from.z + (Math.max(0, p.z.x) - from.z) * k }; } }; stage.wake(); });
    q.show.jump(0); q.gone = true; p.x.x += side * (wq / 2 - lap); p.x.v = 0; swell(p, { word, px, w, both: wp + wq - lap * 2, seam: side * (wp - wq) / 2 });
  }
  /** 두 젤리가 군더더기 글자를 털어 내고, 서로 물러났다가 와락 붙는다. 붙은 자리는 잘록했다가 출렁이며 한 덩이로 부푼다. 답을 기다리는 쪽은 b다 */
  async function fuse(a, b, { word, px, w, x, y, halves: [[head, wa], [tail, wb]] }) {
    for (const p of [a, b]) { p.held.to = 1; p.grabbed = false; p.spot = null; p.press.to = 0; stage.lift(p); }
    if (calm()) { a.show.jump(0); a.gone = true; b.x.jump(x); b.y.jump(y); b.w = w; b.wide.jump(w); stage.say(b, word, px); b.held.to = 0; stage.wake(); return; }
    const loose = [[a, head, wa, -1], [b, tail, wb, 1]];
    for (const [p, text, wide, side] of loose) { if (text !== p.word) { p.sq.v -= 1.1; p.side.v += 60 * side; } stage.say(p, text); p.wide.to = wide; p.x.hz = 7; p.x.zeta = .8; p.x.to = p.x.x + 10 * side; p.y.to = p.y.x; p.z.to = 0; }
    sound('peel', { gain: .5, rate: 1.25 }); buzz(5); stage.wake(); await wait(230);
    const lap = 13, fly = (p, to) => new Promise((done) => { const from = { x: p.x.x, y: p.y.x, z: Math.max(0, p.z.x) }; p.path = { t: 0, time: .125, done, at: (t) => { const q = t * t * t; return { x: from.x + (to - from.x) * q, y: from.y + (y - from.y) * q, z: from.z * (1 - q) }; } }; });
    sound('lift', { gain: .6 }); stage.wake(); await Promise.all([fly(a, x - wa / 2 + lap), fly(b, x + wb / 2 - lap)]);
    const both = wa + wb - lap * 2; a.show.jump(0); a.gone = true; b.z.jump(0); b.x.jump(x + (wb - wa) / 2); b.x.hz = 4.4; b.x.zeta = .5; b.x.to = x; b.y.jump(y); swell(b, { word, px, w, both, seam: (wa - wb) / 2 });
    await wait(430); b.held.to = 0; stage.wake(); await wait(160);
    b.x.hz = 7; b.x.zeta = .86;
  }
  /** 톡 누른 젤리(e)가 뛰어올라 p의 오른쪽에 찰싹 붙는다. p는 그만큼 왼쪽으로 비켜 준다. own이 없으면 이미 한 덩이인 말의 끝을 와서 때리는 것이다 */
  async function leap(p, e, { word, px, w, own = null, other: [tail, we] }) {
    const lap = 13, { x, y } = p.home; for (const o of [p, e]) { o.path = null; o.grabbed = false; o.spot = null; o.held.to = 1; o.press.to = 0; stage.lift(o); }
    if (calm()) { e.show.jump(0); p.x.jump(x); p.w = w; p.wide.jump(w); stage.say(p, word, px); p.held.to = 0; stage.wake(); return; }
    const wp = own ? own[1] : p.wide.x, both = wp + we - lap * 2, goal = own ? x + wp / 2 - lap : x + (wp + we) / 2 - lap * 2;
    if (own) { if (own[0] !== p.word) stage.say(p, own[0]); p.sq.v -= .9; p.wide.to = wp; p.x.hz = 8; p.x.zeta = .85; p.x.to = x - we / 2 + lap; } p.y.to = y; p.z.to = 0;
    e.press.hz = 17; e.press.to = .62; e.sq.v += .5; stage.wake(); await wait(64);
    const from = { x: e.x.x, y: e.y.x }; stage.say(e, tail); e.press.to = 0; e.wide.to = we; stage.ripple(from.x, from.y, .8); sound('lift', { gain: .8 });
    await new Promise((done) => { e.path = { t: 0, time: .18, done, at: (t) => { const q = t ** 1.5; return { x: mix(from.x, goal, q), y: mix(from.y, y, q), z: 46 * Math.sin(Math.PI * t) ** .8 }; } }; stage.wake(); });
    p.x.jump(own ? x : p.x.x); p.x.to = x; swell(p, { word, px, w, both: own ? both : wp, seam: own ? (wp - we) / 2 : wp * .34 }); setTimeout(() => { if (!p.grabbed && !p.out) { p.held.to = 0; stage.wake(); } }, 430);
  }
  /** 밀려난 젤리가 제자리로 날아가 앉는다. 나는 동안에도 다시 쥘 수 있다 */
  async function cast(p, { word, px, w }) {
    p.grabbed = false; p.spot = null; p.w = w; p.wide.hz = 6.4; p.wide.to = w; p.size.to = p.slim.to = 1; p.press.to = 0; p.held.to = 0; stage.lift(p); stage.say(p, word, px);
    if (calm()) { p.show.jump(1); p.x.jump(p.home.x); p.y.jump(p.home.y); p.z.jump(0); p.wide.jump(w); stage.wake(); return; }
    const from = { x: p.x.x, y: p.y.x, z: Math.max(0, p.z.x) }, to = p.home; p.sq.v -= 1.4; p.side.v += (to.x < from.x ? -1 : 1) * 120; sound('peel', { gain: .7, rate: 1.12 });
    await new Promise((done) => { p.path = { t: 0, time: .27, soft: true, done, at: (t) => { const q = 1 - (1 - t) ** 1.9; return { x: mix(from.x, to.x, q), y: mix(from.y, to.y, q), z: from.z * (1 - t) + 50 * Math.sin(Math.PI * t) ** .85 }; } }; stage.wake(); });
    p.x.to = to.x; p.y.to = to.y; p.z.to = 0; p.press.jump(.5); p.press.to = 0; p.sq.v += 1.7; stage.ripple(to.x, to.y, .8); sound('land', { gain: .55 }); stage.wake();
  }
  /** 붙은 말의 꼴이 바뀐다(열는 대로 → 여는 대로). lost가 있으면 걸리적거리던 글자 하나가 작은 젤리로 톡 튀어나와 to에 떨어져 가라앉고 남은 말이 맞물린다. 없으면 말이 짜부라졌다가 새 꼴로 부푼다 */
  function morph(p, { word, px, w }, lost = null) {
    if (calm()) { stage.say(p, word, px); p.w = w; if (!p.spot) p.wide.jump(w); stage.wake(); return; }
    if (lost) {
      const { ch, x: off, y: low, to } = lost, u = .60 * p.u, big = (/[ㄱ-ㅎ]/.test(ch) ? 1.3 : 1) * p.px, from = { x: p.x.x + off, y: p.y.x + low }, lift = Math.max(0, p.z.x) + 10, bit = stage.add({ x: from.x, y: from.y, u, w: 1.02 * big + .9 * u, word: ch, px: big });
      bit.held.jump(1); bit.held.hz = 2.2; bit.held.to = 0; bit.z.jump(lift); bit.sq.v -= 2.4; bit.side.v += (to.x < from.x ? -1 : 1) * 110; bit.size.jump(.7); bit.size.hz = 7; bit.size.to = 1;
      bit.path = { t: 0, time: .62, done: () => { sound('blop', { gain: .5, rate: .82 }); sink(bit); }, at: (t) => ({ x: mix(from.x, to.x, t), y: mix(from.y, to.y, t ** 2.4) - 40 * Math.sin(Math.PI * Math.min(1, t * 1.45)), z: lift * (1 - t) + 30 * Math.sin(Math.PI * t) }) };
      stage.say(p, word, px); p.w = w; p.ink.jump(.45); p.ink.hz = 8; p.ink.to = 1; if (!p.spot) { p.wide.hz = 5; p.wide.zeta = .34; p.wide.to = w; p.wide.v -= 240; } p.touch.x = off; p.touch.y = .1 * p.u; p.touch.d.jump(1.1); p.touch.d.to = 0; p.sq.v += 1.6; stage.ripple(from.x, from.y, .9); sound('peel', { gain: .6, rate: 1.5 }); sound('snap', { gain: .85, rate: 1.12 }); buzz([8, 26, 9]); stage.wake(); return;
    }
    p.ink.hz = 15; p.ink.to = .3; p.sq.v -= 1.5; p.touch.x = 0; p.touch.y = .1 * p.u; p.touch.d.hz = 9; p.touch.d.to = .9; sound('squish', { gain: .8, rate: 1.25 }); stage.wake();
    setTimeout(() => { if (p.gone || p.word === word) return; stage.say(p, word, px); p.w = w; if (!p.spot) { p.wide.hz = 5; p.wide.zeta = .38; p.wide.to = w; p.wide.v += 130; } p.touch.d.hz = 13; p.touch.d.to = 0; p.ink.hz = 10; p.ink.to = 1; p.sq.v += 2; stage.ripple(p.x.x, p.y.x, 1); sound('snap', { gain: .8, rate: 1.12 }); buzz(9); stage.wake(); }, 105);
  }
  /** 종이가 밀어낸 말에서 끝의 젤리(tail)가 떨어져 제가 있던 자리(to)로 가라앉고 앞의 말만 남는다 */
  function part(p, { word, px, w }, tail, to) {
    const edge = p.x.x + (p.w - tail.w) / 2, y = p.y.x; p.w = w; p.wide.to = w; stage.say(p, word, px); if (calm()) { p.wide.jump(w); stage.wake(); return; }
    const off = stage.add({ x: edge, y, u: p.u, ...tail }); p.ink.jump(.1); p.ink.hz = 9; p.ink.to = 1; p.sq.v -= 1.3; p.side.v -= 90; sound('peel', { gain: .7, rate: .9 });
    off.side.v += 140; off.path = { t: 0, time: .34, done: () => sink(off), at: (t) => ({ x: mix(edge, to.x, t), y: mix(y, to.y, t ** 1.7), z: 38 * Math.sin(Math.PI * t) }) }; stage.wake();
  }
  /** 붙지 않는 둘이 서로 밀어낸다. 달려든 쪽(p)이 튕겨 제자리로 가고, 버티던 쪽(q)은 한 번 휘청한다 */
  async function repel(p, q) {
    const side = p.x.x < q.x.x ? -1 : 1; q.press.jump(.35); q.press.to = 0; q.x.v -= side * 420; q.side.v -= side * 130; q.sq.v += 1.8; stage.ripple((p.x.x + q.x.x) / 2, (p.y.x + q.y.x) / 2, 1.1); await reject(p);
  }
  /** 톡 누른 젤리가 달려가 부딪는 자리까지만 간다 */
  async function charge(p, q) {
    p.path = null; p.held.to = 1; p.press.to = 0; stage.lift(p); if (calm()) return; stage.ripple(p.x.x, p.y.x, .7); sound('lift', { gain: .7 }); const from = { x: p.x.x, y: p.y.x }, far = Math.hypot(q.x.x - from.x, q.y.x - from.y), stop = clamp(1 - 1.25 * p.u / Math.max(1, far), .2);
    await new Promise((done) => { p.path = { t: 0, time: .16, done, at: (t) => { const k = t ** 1.5 * stop; return { x: mix(from.x, q.x.x, k), y: mix(from.y, q.y.x, k), z: 26 * Math.sin(Math.PI * t * .8) }; } }; stage.wake(); });
  }
  /** 있던 자리에서 맑게 사라진다. 할 일을 하다가 자리를 떠난 젤리에 쓴다 */
  function fade(p) { p.ink.hz = 12; p.ink.to = 0; p.show.hz = 9; p.show.to = 0; p.gone = true; stage.wake(); }
  /** 잉크로 녹아 든다. 막이 덮기 전에 글자가 먼저 스러져 반 토막으로 보이지 않는다 */
  function sink(p, late = 0) {
    setTimeout(() => { p.dry = false; p.fill = null; p.held.to = 0; p.ink.hz = 15; p.ink.to = 0; p.press.to = .8; p.film.hz = 3.4; p.film.to = 0; p.size.to = .9; p.z.to = 0; p.gone = true; stage.ripple(p.x.x, p.y.x, .55); setTimeout(() => { p.show.to = 0; stage.wake(); }, calm() ? 0 : 130); stage.wake(); }, late);
  }
  /** 잉크에서 솟는다. 검은 막이 위에서부터 흘러내리며 우윳빛 몸과 글자가 드러난다 */
  function rise(p, late = 0) {
    if (calm()) { p.film.jump(1); p.show.jump(1); p.size.jump(1); stage.wake(); return; }
    p.show.jump(0); p.film.jump(0); p.size.jump(.80); p.press.jump(.7); p.ink.jump(0); // 글자는 막이 다 흘러내린 다음에 떠오른다
    setTimeout(() => { p.show.hz = 12; p.show.to = 1; p.size.to = 1; p.press.to = 0; p.press.hz = 6; p.film.hz = 2.3; p.film.to = 1; p.sq.v -= .9; stage.ripple(p.home.x, p.home.y, .8); sound('blop', { gain: .5 }); stage.wake(); setTimeout(() => { if (!p.gone && !p.dry) { p.ink.hz = 9; p.ink.to = 1; stage.wake(); } }, 118); setTimeout(() => { p.press.hz = 15; }, 260); }, late);
  }
  /** 종이에 찍혀 있던 말이 젤리로 부풀어 떨어져 나와 잉크의 제자리로 뛰어내린다. at은 그 말의 가운데, size는 찍힌 글자가 젤리 속 글자의 몇 배인지, fit은 말이 차지한 너비와 높이다 */
  async function pluck(p, { at, size, fit }) {
    if (calm()) { rise(p); return; }
    const { thin, want, wide: body } = bodyFor(p, fit, size, at.x), from = { x: at.x, y: at.y + stage.wordAt(p, 1, thin) * size }, to = p.home, seen = p.w + BODY.slack * p.u, busy = () => p.out || p.gone || p.grabbed;
    p.dry = true; p.film.jump(1); p.ink.jump(1); p.show.jump(0); p.show.hz = 13; p.show.to = 1; p.held.jump(1); p.press.jump(1); p.size.jump(size); p.slim.jump(thin); p.wide.jump(body); p.x.jump(from.x); p.y.jump(from.y); p.z.jump(0); stage.wake(); sound('squish', { gain: .9 }); buzz(8);
    await wait(130); if (busy()) return; p.press.hz = 9; p.press.to = 0; p.stick.x = .5; p.stick.to = 0; p.sq.v -= 1.5; sound('peel', { gain: .8 });
    await new Promise((done) => { p.path = { t: 0, time: .54, soft: true, done, at: (t) => { const q = ease(clamp((t - .24) / .76)), now = mix(size, 1, q), slim = mix(thin, 1, q); p.size.jump(now); p.slim.jump(slim); p.wide.jump(Math.max(.4 * p.u, mix(want, seen, q) / now - rimOf(p, slim))); return { x: mix(from.x, to.x, q), y: mix(from.y, to.y, q), z: 34 * Math.sin(Math.PI * t) ** .75 }; } }; stage.wake(); });
    if (busy()) return; p.press.hz = 15; p.press.jump(.6); p.press.to = 0; p.held.to = 0; p.wide.to = p.w; p.size.to = p.slim.to = 1; p.x.to = to.x; p.y.to = to.y; p.z.to = 0; p.sq.v += 2.3; stage.ripple(to.x, to.y, 1.2); sound('land', { gain: .8 }); buzz(10); stage.wake();
  }
  /** 찍을 데가 없는 단추 젤리: 그 자리에서 꾹 눌렸다가 녹는다 */
  async function push(p) {
    p.fill = null; stage.lift(p); p.held.to = 1; p.press.hz = 17; p.press.to = 1; p.sq.v += 1.3; stage.ripple(p.x.x, p.y.x, 1.1); sound('land', { gain: .9 }); buzz(14); stage.wake();
    await wait(calm() ? 40 : 105);
    p.press.to = 0; p.sq.v -= 1.7; stage.wake(); await wait(calm() ? 0 : 60);
  }
  /** 찍고 나서 제자리로 돌아온다. 이어서 또 찍을 수 있다 */
  async function back(p) {
    p.wide.hz = 6.4; if (calm()) { p.x.jump(p.home.x); p.y.jump(p.home.y); p.press.jump(0); p.held.to = 0; p.wide.to = p.w; p.size.to = p.slim.to = 1; stage.wake(); return; }
    p.press.hz = 14; p.press.to = 0; p.stick.hz = 11; p.stick.to = .8; stage.wake(); await wait(46);
    sound('peel', { gain: .7 }); p.stick.to = 0; p.sq.v -= 1.7; p.wide.to = p.w; p.size.to = p.slim.to = 1; const from = { x: p.x.x, y: p.y.x }, to = p.home;
    await new Promise((done) => { p.path = { t: 0, time: .24, done, at: (t) => { const q = ease(t); return { x: from.x + (to.x - from.x) * q, y: from.y + (to.y - from.y) * q, z: 34 * Math.sin(Math.PI * t) }; } }; stage.wake(); });
    p.held.to = 0; p.x.to = to.x; p.y.to = to.y; p.z.to = 0; p.sq.v += 1; stage.ripple(to.x, to.y, .7); stage.wake();
  }
  return { calm, touch, sinkIn, drag, home, beckon, recall, stamp, peel, reject, back, sink, fade, rise, pluck, push, fuse, meld, swell, leap, cast, morph, part, repel, charge, wait };
}
