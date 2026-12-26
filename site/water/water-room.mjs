// 물 한 그릇. 글은 화면에 얹지 않고 그릇 바닥에 새긴다: 손이 흔들리면 물속에서 일렁이고, 가만히 들면 또렷해진다.
//   첫 10초: 들기 → 기울이면 글이 풀려 사라짐 → 「이제 가만히 들어 보세요」 → 잔잔해지면 달이 온전해지고 맑은 한 음
//   (다녀간 날이 있으면 그날의 조약돌이 처음부터 바닥에 놓여 있다. 톡 누르면 그날의 숨을 말한다)
//   숨 2분: 몸 쪽으로 기울이며 들이쉬고 되돌리며 내쉰다 → 세 숨 뒤에 눈을 감고 물소리를 따라간다. 물은 조금씩 더 천천히 온다 → 맑은 한 음에 눈을 뜬다 → 오늘의 조약돌이 가라앉아 놓인다
// 고친 파일은 끝의 v를 올려 부른다. 앞에 다녀간 브라우저가 옛 파일과 새 파일을 섞어 쓰면 방이 열리지 않는다
import { size } from './lib/bowl.mjs';
import { Water, quick } from './lib/water.mjs';
import { Picture, LOOK } from './lib/water-gl.mjs?v=3';
import { Hand } from './lib/hand.mjs?v=2';
import { Sound, Knock } from './lib/sound.mjs?v=2';
import { Breath } from './lib/breath.mjs?v=2';
import { Stones, seats, SEVEN } from './lib/stones.mjs?v=3';

const $ = (id) => document.getElementById(id);
const calm = document.querySelector('.calm'), canvas = $('bowl');
const asked = new URLSearchParams(location.search);
// 손에 든 것이 무엇이냐에 따라 할 일이 다르다. 기울기를 읽는 휴대폰, 마우스, 기울기를 못 읽는 화면
const WORDS = {
  tilt: { hold: ['그릇처럼', '두 손으로', '들어 보세요'], lean: ['살며시', '기울여', '보세요'], still: ['이제', '가만히', '들어 보세요'], inn: ['숨을 들이쉬며', '몸 쪽으로', '기울여 보세요'], out: ['내쉬며', '천천히', '되돌려 보세요'] },
  mouse: { hold: ['물그릇을', '살며시', '기울여 보세요'], still: ['이제', '손을 멈추고', '기다려 보세요'], inn: ['숨을 들이쉬며', '몸 쪽으로', '당겨 보세요'], out: ['내쉬며', '천천히', '밀어 보세요'] },
  touch: { hold: ['손끝으로', '살며시', '기울여 보세요'], still: ['이제', '손을 떼고', '기다려 보세요'], inn: ['숨을 들이쉬며', '손끝을 아래로', '당겨 보세요'], out: ['내쉬며', '천천히', '밀어 보세요'] },
};
// 어느 기기에서나 같은 글. told와 day는 그때그때 짓는다
const ALL = { more: ['다시', '들이쉬고'], less: ['천천히', '내쉬고'], shut: ['눈을 감고', '물소리를', '따라오세요'], wake: ['천천히', '눈을 떠', '보세요'], told: [], stone: ['오늘의', '조약돌이', '놓였어요'], seven: ['일곱 날이 모여', '북두칠성이', '되었어요'], day: [] };
const RIDE = ['out', 'more', 'less'];                      // 숨이 간 만큼 첫 글자부터 빛이 들고 빠지는 글
const lines = (name) => WORDS[s.way][name] || ALL[name];
const HINT = {
  tilt: '화면을 톡 누르면 물소리가 나요',
  ask: '화면을 톡 누르면 물이 손을 따라와요',
  mouse: '마우스를 천천히 움직이면 물이 따라와요',
  touch: '화면에 손끝을 대고 천천히 움직여 보세요',
  ears: '소리를 켜면 눈을 감고도 할 수 있어요',
  stone: '돌을 톡 누르면 그날의 숨이 보여요',
};
const WIDE = 1.1;                                          // 너비가 높이의 이만큼을 넘으면 글을 왼쪽, 달을 오른쪽에 놓는다. water.css의 11/10과 같은 값이다
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

let shape, water, pic, hand, core = null, dpr = 1, best = 1, grain = 1;   // best: 이 화면에 알맞은 촘촘함, grain: 기기가 버거울 때 줄인 몫
const sound = new Sound(); let knock;
const slots = { a: { fade: 0, loose: 0, want: 0, ride: -1, name: '' }, b: { fade: 0, loose: 0, want: 0, ride: -1, name: '' } };
let front = 'a', breath = null;
const mine = (() => { try { return window.localStorage; } catch { return null; } })();      // 저장을 막아 둔 브라우저는 묻기만 해도 멈춘다
const stones = new Stones(mine); let laid = [], fresh = null;      // laid: 그릇에 보이는 돌, fresh: 이번에 새로 놓일 돌
const s = { t: 0, step: 'dark', at: 0, moved: 0, quiet: 0, ease: 0.04, dawn: 0, whole: 0, run: 0, runX: 0, runY: 0, rough: 0, stirred: 0, rings: 0, chime: 0, shut: 0, peek: 0, light: 1, bow: 0, mild: 0, day: 0, pick: '', was: '', way: matchMedia('(pointer: coarse)').matches ? 'tilt' : 'mouse' };
const still = matchMedia('(prefers-reduced-motion: reduce)');

/** 글이 놓이는 자리. 돌도 이 자리를 피해 놓는다 */
function page() {
  const w = canvas.clientWidth, h = canvas.clientHeight, wide = w / h >= WIDE;
  const px = wide ? Math.min(78, h * 0.105, w * 0.066) : Math.min(w < 480 ? Math.min(50, w * 0.121) : 50 + (w - 480) * 0.085, h * 0.078), left = wide ? Math.round(h * (h < 560 ? 0.25 : 0.15)) : Math.max(26, w * 0.058);
  return { w, h, px, left, top: wide ? h * (h < 560 ? 0.24 : 0.27) : h * 0.168 };
}
/** 바닥에 새길 글 한 벌을 지금 화면의 크기로 그린다. 그림판은 하나를 돌려쓴다. 숨마다 새로 만들면 아이폰에서 그림판에 쓸 수 있는 기억이 넘친다 */
const board = document.createElement('canvas'), fine = () => Math.min(best, dpr * 1.25);
function engrave(name) {
  const { w, h, px, left, top } = page(), k = fine(), c = board;
  c.width = Math.round(w * k); c.height = Math.round(h * k);
  const g = c.getContext('2d', { willReadFrequently: false });
  g.fillStyle = '#000'; g.fillRect(0, 0, c.width, c.height);
  g.scale(k, k);
  g.font = `800 ${px}px "SUIT Variable"`; g.textBaseline = 'alphabetic';
  const say = lines(name), tight = -0.05 * px;
  if ('letterSpacing' in g) g.letterSpacing = `${tight}px`;
  // 붉은 칸에는 글자를, 푸른 칸에는 읽는 차례를 담는다. 첫 줄의 첫 글자가 0, 끝 줄의 끝 글자가 1이다. 숨이 그 차례로 글에 빛을 채운다
  const wide_ = say.map((line) => g.measureText(line).width), all = wide_.reduce((a, b) => a + b, 0); let gone = 0;
  g.globalCompositeOperation = 'lighter';
  say.forEach((line, i) => {
    const run = g.createLinearGradient(left, 0, left + wide_[i], 0), green = (v) => `rgb(0 ${Math.round(255 * v)} 0)`;
    run.addColorStop(0, green(gone / all)); gone += wide_[i]; run.addColorStop(1, green(gone / all));
    g.fillStyle = run; g.fillRect(0, top + px * (i * 1.2 - 0.15), w, px * 1.2);
  });
  g.fillStyle = '#f00';
  say.forEach((line, i) => {
    const y = top + px * (0.8 + i * 1.2);
    if ('letterSpacing' in g) { g.fillText(line, left, y); return; }
    let x = left;                                          // 그림판의 자간을 모르는 사파리에서는 한 글자씩 당겨 놓는다
    for (const ch of line) { g.fillText(ch, x, y); x += g.measureText(ch).width + tight; }
  });
  return c;
}
/** 그 칸에 글을 올린다. 숨마다 같은 두 글이 번갈아 오므로, 같은 크기의 같은 글이 이미 있으면 그대로 쓴다 */
function lay(slot, name) {
  const key = [...lines(name), canvas.clientWidth, canvas.clientHeight, fine()].join('|');
  if (slots[slot].key !== key) pic.put(slot, engrave(name));
  slots[slot].key = key;
}
/** 글을 그릇 바닥에 새긴다. 뒤쪽 칸에 새 글을 넣고 앞뒤를 바꾼다 */
function carve(name) {
  const next = front === 'a' ? 'b' : 'a';
  lay(next, name);
  slots[front].want = 0;
  Object.assign(slots[next], { name, want: 1, fade: 0, loose: 0.55, ride: RIDE.includes(name) ? (breath.rising ? 0 : 2) : -1 });
  front = next;
  if (name !== 'day') s.day = 0;
  $('say').textContent = lines(name).join(' ');
}
const melt = () => { slots[front].want = 0; };

let fitted = '';
function fit() {
  const w = calm.clientWidth, h = calm.clientHeight, now = [w, h, window.devicePixelRatio].join();
  if (now === fitted) return;                              // 여는 동안 크기가 그대로인데도 바뀌었다고 알리는 브라우저가 있다. 그때 물을 옮겨 담으면 고요한 물이 괜히 떤다
  fitted = now; calm.style.setProperty('--vh', `${h / 100}px`);
  best = Math.min(window.devicePixelRatio || 1, Math.max(w, h) > 1100 ? 1.6 : 2.4) * (Number(asked.get('dpr')) || 1); dpr = best * grain;
  crisp();
  shape = size(w, h);
  const poured = water?.keep();                            // 창이 조금 줄거나 폰을 눕혀도 담긴 물은 그대로 옮겨 담는다
  water = new Water(shape, 76, core);
  if (poured) water.take(poured);
  if (pic) pic.pour(water, shape); else pic = new Picture(canvas, water, shape);
  // 넓은 화면에서는 달을 오른쪽에 두고, 가지도 함께 옮긴다. 네모에 가까울수록 달을 조금 작게 올려 글과 물가에 닿지 않게 한다
  const wide = w / h >= WIDE, long = smooth(0.5, 0.72, shape.hy), mix = (a, b) => a + (b - a) * long;
  LOOK.moon = wide ? [shape.hx * 0.40, -0.03, 0.185] : [mix(0.215, 0.135), mix(-0.15, -0.235), mix(0.165, 0.205)];
  LOOK.wave[0] = shape.hx > shape.hy ? 1.7 : 3.4;          // 넓은 그릇의 큰 물마루는 눕혀 읽는다. 그대로 두면 달이 둘로 겹쳐 비친다
  pic.stale = true;
  const [x, y, r] = LOOK.moon, k = r / 0.205;
  LOOK.twig = wide ? [shape.hx - 0.52, -0.22, 0.66, 0.99] : [x + 0.065 * k, y + 0.335 * k, 0.70 * k, 1.05 * k];
  places = null; arrange();
  if (hand) suit();
  if (slots[front].want) lay(front, slots[front].name);      // 드러나 있던 글은 새 크기로 그 자리에 다시 새긴다. 이미 풀려 사라진 글은 폰을 눕혔다 세워도 다시 새기지 않는다
}
let places = null;                                         // 이 화면에서 돌 일곱이 놓이는 자리. 셈이 휴대폰에서는 한 장보다 길어서, 놓을 돌이 있을 때만 찾는다
/** 글과 달과 위 줄의 로고와 소리 단추, 왼쪽 아래의 안내와 단추를 피해 북두칠성의 자리를 고른다 */
function spread() {
  const { w, h, px, left, top } = page(), short = Math.min(w, h), { hx, hy } = shape, b = $('again'), was = b.hidden; b.hidden = false;
  const r = b.getBoundingClientRect(), o = calm.getBoundingClientRect(), tip = $('hint'), em = parseFloat(getComputedStyle(tip).fontSize) || 16, foot = tip.getBoundingClientRect(), head = document.querySelector('header').getBoundingClientRect(); b.hidden = was;      // 안내는 가장 긴 것이 글자 크기의 열여섯 배쯤이다
  const box = (x0, y0, x1, y1) => [x0 / short - hx, hy - y1 / short, x1 / short - hx, hy - y0 / short];
  places = seats(shape, LOOK.moon, [box(0, 0, w, head.bottom - o.top), box(0, top, left + px * 5.75, top + px * 3.6), box(r.left - o.left, r.top - o.top, r.right - o.left, r.bottom - o.top), box(foot.left - o.left, foot.bottom - o.top - em * 1.6, foot.left - o.left + em * 16.5, foot.bottom - o.top)]);
}
/** 적힌 돌을 그릇에 놓는다. 여덟째 날부터는 새 돌이 가장 오래된 돌의 자리에 놓이고, 있던 돌은 스르르 비켜난다 */
function arrange() {
  const rows = stones.shown(); if (rows.length && !places) spread();
  const now = rows.map((e) => ({ ...e, x: places.at[e.seat][0], y: places.at[e.seat][1], r: places.at[e.seat][2], turn: ((e.kind * 5 + e.seat * 3) % 7 - 3) * 0.09, show: 1, want: 1, lift: 0, glow: 0, fall: -1 }));
  for (const e of now) { const old = laid.find((q) => q.d === e.d); if (old) Object.assign(e, { show: old.show, want: old.want, lift: old.lift, glow: old.glow, fall: old.fall }); }
  const gone = laid.filter((q) => !now.some((e) => e.d === q.d) && q.show > 0.01).map((q) => Object.assign(q, { want: 0 }));
  laid = [...now, ...gone].slice(0, 8); fresh = laid.find((e) => e.d === fresh?.d) || null;
  // 글쇠와 화면 읽기로도 돌을 하나씩 짚을 수 있게 보이지 않는 단추를 얹는다. 손끝은 그대로 지나가 물을 기울인다
  const on = $('days').contains(document.activeElement) ? document.activeElement.dataset.d : '';      // 창 크기가 바뀌어 단추를 새로 놓아도 글쇠가 짚고 있던 돌은 그대로 짚는다
  $('days').replaceChildren(...now.map((e) => {
    const b = document.createElement('button'), short = Math.min(calm.clientWidth, calm.clientHeight);
    b.type = 'button'; b.dataset.d = e.d; b.setAttribute('aria-label', about(e).join(' '));
    Object.assign(b.style, { left: `${(e.x + shape.hx) * short - 22}px`, top: `${(shape.hy - e.y) * short - 22}px` });
    b.addEventListener('focus', () => { e.near = b.matches(':focus-visible'); if (e.near && s.day > 0 && s.pick !== e.d) s.day = 1e-6; });      // 다른 돌로 옮겨 가면 앞의 날은 접는다
    b.addEventListener('blur', () => { e.near = false; }); b.addEventListener('click', () => tell(e));
    return b;
  }));
  if (on) [...$('days').children].find((b) => b.dataset.d === on)?.focus({ preventScroll: true });
}
/** 그날을 말하는 석 줄. 손이 함께 간 날은 숨의 길이를, 듣기만 한 날은 물이 다녀간 횟수를 말한다 */
function about(e) {
  const [, m, d] = e.d.split('-').map(Number);
  return [`${m}월 ${d}일${e.night ? ' 밤' : ''}`, ...(e.to ? [`${e.from.toFixed(1)}초 숨이`, `${e.to.toFixed(1)}초로`] : e.n ? [`물이 ${times(e.n)}`, '다녀간 날'] : ['물과 함께', '쉰 날'])];
}
/** 숨을 따라가는 동안과, 숨이 끝나 오늘의 돌이 놓이기까지는 돌이 말하지 않는다. 글쇠와 화면 읽기에도 그동안은 보이지 않는다 */
const hushed = () => s.step === 'breath' || (s.step === 'back' && !(fresh && fresh.fall >= FALL));
/** 돌을 짚었다. 그 돌만 환해지고 그날의 숨이 잠깐 물속에 떠오른다. 그동안 다음 차례는 기다리고, 다 읽으면 보던 글로 돌아온다 */
function tell(e) {
  if (hushed() || e.show < 0.9) return false;
  if (!s.day) s.was = slots[front].want ? slots[front].name : '';
  ALL.day = about(e); carve('day'); s.day = 5.5; s.pick = e.d; $('hint').classList.remove('on');
  return true;
}
/** 손끝이 닿은 돌. 돌보다 조금 넓게 듣는다 */
const bare = () => pic.pics.stones === pic.black;          // 돌 그림을 끝내 받지 못했다. 보이지 않는 돌은 짚이지도 않는다
function under(e) {
  if (bare()) return null;
  const o = canvas.getBoundingClientRect(), short = Math.min(o.width, o.height), x = (e.clientX - o.left) / short - shape.hx, y = shape.hy - (e.clientY - o.top) / short;
  const near = laid.filter((q) => q.want).map((q) => [Math.hypot(q.x - x, q.y - y), q]).sort((a, b) => a[0] - b[0])[0];
  return near && near[0] < Math.max(near[1].r * 1.1, 26 / short) ? near[1] : null;
}
const FALL = 2.8;                                          // 돌이 물속을 가라앉아 놓이기까지
function settle(dt) {
  if (s.day > 0 && (s.day -= dt) <= 0) {
    s.day = 0;
    if (s.was && !(s.step === 'rest' && s.stirred > 0.5)) carve(lines(s.was) ? s.was : 'hold'); else { melt(); $('say').textContent = ''; }
  }
  if ($('days').inert !== hushed()) $('days').inert = hushed();
  for (const e of laid) {
    if (e.fall >= 0 && e.fall < FALL) {
      const was = e.fall; e.fall += dt; const u = Math.min(1, e.fall / FALL);
      e.lift = still.matches ? 0 : (1 - u) ** 1.7; e.show = smooth(0, 0.42, u);
      if (was < FALL && e.fall >= FALL) shake(10);
    } else if (e.want ? !(e === fresh && e.fall < 0) : e.show > 0) e.show = Math.max(0, e.show + ((e.want ? 1 : 0) - e.show) * (1 - Math.exp(-dt / 0.7)) - (e.want ? 0 : 1e-4));
    e.glow += ((s.day > 0 ? (s.pick === e.d ? 1 : -1) : e.near ? 0.7 : 0) - e.glow) * (1 - Math.exp(-dt / 0.22));
  }
  if (laid.some((e) => !e.want && e.show <= 0)) laid = laid.filter((e) => e.want || e.show > 0);
}
/** 그릇이 넓으면 같은 기울기에도 물이 훨씬 많이 쏠린다. 벽에 닿는 물의 높이가 어느 화면에서나 비슷하게 맞춘다 */
function suit() { hand.most = [0.084 / shape.sx, 0.061 / shape.sy]; }

function begin() {
  Object.assign(s, { t: 0, step: 'hold', at: 0, moved: 0, quiet: 0, ease: 0.04, whole: 0, stirred: 0, rings: 0, chime: 0, shut: 0, peek: 0, light: 1, bow: 0, mild: 0, day: 0 });
  if (fresh) { Object.assign(fresh, { show: 1, lift: 0, fall: FALL }); fresh = null; }
  breath = null; sound.tide(null); water.reset(); knock = new Knock(); hand.rest();         // 지금 든 자세를 반듯한 자리로 새로 잡는다. 처음부터를 다른 자세로 누르기도 한다
  if (!still.matches) water.tilt(0.055, 0.020);            // 방금 두 손에 건네받은 물처럼 한 번 출렁이고 가라앉는다. 움직임을 줄여 달라고 해 둔 기기에서는 고요한 물과 다 떠오른 글로 바로 연다
  carve('hold');
  if (still.matches) { for (const w of [slots.a, slots.b]) w.fade = w.want; slots[front].loose = 0; s.dawn = 1; }      // 첫 장부터 다 된 모습이다
  $('again').classList.remove('on'); $('again').hidden = true;
}

function step(dt) {
  s.t += dt; s.at += dt;
  hand.settle = s.step === 'still' ? 2.5 : s.t < 3 ? 1.2 : s.step === 'breath' ? 20 : 9;   // 링크를 막 열었을 때와 가만히 들라고 한 뒤에는, 멈춘 그 자세를 더 빨리 반듯한 자리로 삼는다. 숨을 쉬는 동안에는 숨 끝에 머무는 자세를 따라가지 않게 느리게 둔다
  hand.pull = s.step === 'breath'; hand.read(dt);
  if (s.way === 'touch' && hand.kind === 'tilt') take('tilt');
  if (s.way === 'tilt' && s.step === 'hold' && s.t > 3 && !hand.can && !hand.events) take('touch');   // 물어볼 길도 없이 기울기를 막아 둔 브라우저
  const calmer = still.matches ? 0.6 : 1;
  const [bowX, bowY] = bow(dt), first = still.matches ? 1 : smooth(0.15, 2.0, s.t);
  water.flow(dt, hand.x * calmer + bowX, hand.y * calmer + bowY);
  s.dawn = first * shade(dt); settle(dt);
  const far = Math.hypot(hand.rawX, hand.rawY);
  if (s.step === 'hold') {
    if (s.day > 0) s.at = Math.min(s.at, 2);               // 돌을 짚어 읽는 동안에는 기울어 있어도 넘어가지 않는다. 마우스는 짚은 자리에 그대로 머문다. 다 읽으면 첫 글을 읽을 틈부터 다시 준다
    else if (far > (hand.kind === 'tilt' && hand.settle < 2 ? 0.022 : 0.045)) s.moved += dt;      // 2.6도쯤 넘게 기운 시간이 쌓이면 알아들은 것으로 본다. 들고 있는 폰은 처음 3초 동안 반듯한 자리가 손을 빨리 따라와 덜 기운 것으로 읽히므로 문턱도 낮춘다
    if (s.moved > 0.9 && s.at > 2.95 && !s.day) { melt(); s.step = 'flow'; s.at = 0; }      // 링크를 여는 손은 저절로 흔들린다. 그래도 글을 읽을 틈은 준다
    else if (s.way === 'tilt' && hand.kind === 'tilt' && s.at > 7 && slots[front].name === 'hold') carve('lean');   // 들고 가만히 있기만 하면 기울여 보라고 한 번 더 권한다
  } else if (s.step === 'flow') {
    if (s.at > 5.2 && !s.day) { carve('still'); s.step = 'still'; s.at = 0; s.quiet = 0; }
  } else if (s.step === 'still') {
    s.ease = 0.04 + 0.006 * Math.min(10, Math.max(0, s.at - 8));      // 두 손에 들면 잔떨림이 0.02쯤 남는다. 그만한 떨림은 잔잔한 것으로 보고, 떨림이 더 큰 손도 온전한 달을 보게 8초 뒤부터 문턱을 천천히 풀어 준다
    s.quiet = water.stir < s.ease ? s.quiet + dt : 0;
    if (s.at > 2.4 && s.quiet > 0.8 && !s.day) { s.step = 'whole'; s.at = 0; melt(); ring(); }
  } else if (s.step === 'whole') {                         // 달이 온전해졌다. 맑은 음이 잦아들 즈음 숨을 권한다
    if (s.at > 3.5) $('hint').classList.remove('on');
    s.quiet = water.stir < 0.16 ? s.quiet + dt : 0;        // 다시 기울이며 놀면 물이 가라앉을 때까지 기다린다. 줄곧 놀면 16초에는 권한다
    if (s.at > 4.8 && (s.quiet > 1.2 || s.at > 16) && !s.day) invite();
  } else if (s.step === 'breath') follow(dt);
  else if (s.step === 'back' && s.day > 0) s.at -= dt;     // 돌을 읽는 동안 그다음 말은 기다린다
  else if (s.step === 'back') {                            // 마지막 날숨 뒤에 한 박자 고요하다가, 맑은 음을 따라 빛이 돌아온다
    const past = (t) => s.at >= t && s.at - dt < t, late = s.shut ? 9.5 : 2.4;      // 눈을 감고 있던 사람에게는 먼저 눈을 뜨라고 한다
    if (past(1.0)) ring();
    if (past(2.4) && s.shut) carve('wake');
    if (past(late)) carve('told');
    if (fresh) {                                           // 그날의 첫 숨이면 그 말을 다 읽을 즈음 오늘의 돌이 가라앉는다
      if (past(late + 4)) { melt(); fresh.fall = 0; }
      if (past(late + 5.3)) carve('stone');
      if (past(late + 4 + FALL) && !bare()) { $('hint').textContent = HINT.stone; $('hint').classList.add('on'); }
      if (past(late + 10) && stones.days.length === SEVEN) carve('seven');
    }
    if (past(late + (fresh ? stones.days.length === SEVEN ? 15 : 11 : 4))) { s.step = 'rest'; s.at = 0; s.stirred = 0; offer(true); }
  } else if (s.step === 'rest') {                          // 그 뒤로 물은 그대로 담겨 있다. 다시 기울였다 가만히 들 때마다 다음 음이 하나씩 난다
    if (water.stir > 0.16) { if (!s.stirred) keep(true); s.stirred += dt; s.at = 0; }
    else if (s.at > 60) keep(false);                       // 다 마치고 1분을 가만히 있었다. 눈을 감은 채 잠들었을 수도 있으니 화면을 놓아 준다
    if (s.stirred > 0.5 && slots[front].want && !s.day) melt();
    s.quiet = water.stir < s.ease ? s.quiet + dt : 0;
    if (s.stirred > 0.5 && s.quiet > 0.8) ring();
  }
  const busy = Math.min(1, water.stir / 0.30);             // 잔물결은 물이 쏠리면 바로 일고 천천히 잔다
  s.run += (busy - s.run) * (1 - Math.exp(-dt / (busy > s.run ? 0.12 : 0.70)));
  for (const [k, f] of [['runX', Math.abs(water.flowX)], ['runY', Math.abs(water.flowY)]]) s[k] += (f - s[k]) * (1 - Math.exp(-dt / (f > s[k] ? 0.12 : 0.70)));   // 어느 쪽으로 쏠렸는지. 물마루는 그쪽을 보고 선다
  // 물은 끝에서 되돌아설 때 잠깐 느려지지만 물낯은 바로 그때 가장 가파르다. 거칠었던 것을 그릴 때 쓰는 것보다 넘치게(1.5) 담아 두고 천천히 잊어야, 그 순간에도 빛의 끝이 칼로 자른 듯 서지 않는다
  s.rough = Math.max(1.5 * smooth(0.40, 0.90, water.stir), s.rough > 0.01 ? s.rough * Math.exp(-dt) : 0);
  const alone = s.step !== 'breath';                       // 숨을 쉬는 동안에는 물결 소리만 두고, 손끝에는 숨이 갈리는 것만 전한다. 그릇이 출렁이는 소리까지 내면 물결 사이에서 물방울이 튀는 것처럼 들린다
  for (const h of knock.read(water, dt)) if (alone) buzz(h.speed);
  if (alone) sound.follow(knock.runs, first);
  if (s.step !== 'hold' && hears()) sound.sea();
  if (s.chime > 0 && (s.chime -= dt) <= 0) { sound.bell(s.rings - 1); buzz(0.25); }
  const clear = s.step === 'breath' ? 0.25 + breath.amount : ['whole', 'back'].includes(s.step) || (s.step === 'rest' && s.stirred < 0.5) ? 1 : 0;
  s.mild += ((alone ? 0 : 1) - s.mild) * (1 - Math.exp(-dt / 1.5));       // 숨을 쉬는 동안에는 물결을 눕혀 달이 덜 구겨지게 하고, 달빛이 숨을 따라 더 크게 차고 기운다
  s.whole += (clear - s.whole) * (1 - Math.exp(-dt / (alone ? 1.1 : 0.35)));   // 고요하면 구름이 걷히고 달빛이 물과 바닥에 든다. 다시 기울이면 구름이 돌아온다. 숨을 쉬는 동안에는 달빛이 들숨에 차고 날숨에 기운다
  LOOK.sky = 1 + 1.3 * s.whole; LOOK.cloud = 1.8 * (1 - 0.85 * s.whole); LOOK.glow = 1 + 0.42 * s.whole + 0.24 * s.mild * (2 * s.whole - 1.5);
  const swap = slots[front].want && (slots.a.name === 'day' || slots.b.name === 'day');      // 돌을 짚었거나 다 읽고 돌아올 때
  for (const k of ['a', 'b']) {
    const w = slots[k], up = w.want > w.fade, last = slots[k === 'a' ? 'b' : 'a'], brisk = swap || (s.step === 'breath' && !s.shut);      // 숨마다, 돌을 짚을 때마다 글이 같은 자리에서 바뀐다. 앞의 글이 거의 풀린 뒤에 새 글이 들어야 겹쳐 보이지 않는다
    if (!(up && last.fade > (brisk ? 0.02 : 0.10))) w.fade += (w.want - w.fade) * (1 - Math.exp(-dt / (up ? (brisk ? 0.24 : 0.55) : brisk ? 0.085 : slots[front].want ? 0.13 : 0.42)));
    w.loose += ((w.want ? 0 : 1) - w.loose) * (1 - Math.exp(-dt / (up ? 0.5 : 0.7)));
    if (!w.want && w.fade < 0.004) w.fade = 0;
  }
}
/** 숨을 권한다. 손이 먼저 가면 물이 따라가고, 한참 기다려도 가만히 있으면 물이 먼저 숨을 쉰다 */
function invite() {
  s.step = 'breath'; s.at = 0; breath = new Breath({ total: Number(asked.get('숨')) || 100 }); carve('inn'); keep(true);
  if (!hears() && !muted) { $('hint').textContent = HINT.ears; $('hint').classList.add('on'); }
}
const hears = () => calm.dataset.sound === 'on' && sound.ready && sound.flowing;       // 소리가 들려야 눈을 감아도 된다. 전화나 알림이 소리를 끊으면 다시 밝아져 글이 이끈다. 물결 소리(tideTake)까지 받은 뒤에 권한다
function follow(dt) {
  breath.swing.across = s.way === 'tilt';
  const news = breath.read(hand.rawX, hand.rawY, dt);
  if (news?.over) { finish(); return; }
  if (news) turn(news);
  sound.press(breath.held ? Math.min(1, Math.abs(breath.swing.v) / 0.16) : 0.6);
  const w = slots[front];
  if (w.want && RIDE.includes(w.name)) w.ride = breath.k + (breath.rising ? 0 : 2);
  if (breath.n > 1) $('hint').classList.remove('on');      // 소리를 권하는 안내는 두 숨 동안만 둔다
  if (s.shut && !hears()) { s.shut = 0; if (!w.want || w.name === 'shut') carve(breath.rising ? 'more' : 'less'); }      // 도중에 소리를 껐다. 빛과 글이 그 자리에서 다시 이끈다
  if (s.shut) { s.shut += dt; if (s.shut > 7 && w.name === 'shut') melt(); }
  if (s.peek > 0 && (s.peek -= dt) <= 0) { offer(false); if (s.shut) melt(); }
}
/** 숨이 갈렸다. 소리와 손끝과 글이 함께 돌아선다. 세 숨은 글이 함께 이끌고, 그 뒤로는 눈을 감고 물소리만 따라간다. 소리를 껐으면 글이 끝까지 이끈다 */
function turn({ rising, sec }) {
  sound.tide(rising, sec); beat(rising);
  if (rising && !s.shut && breath.n >= 3 && breath.turns >= 2 && hears() && sound.tideTake) { s.shut = 1e-3; carve('shut'); }
  else if ((!s.shut || s.peek > 0) && (breath.n || !rising)) carve(rising ? 'more' : breath.n ? 'less' : 'out');
}
/** 눈을 감은 동안 화면을 톡 건드리면 빛과 글과 단추가 잠깐 돌아온다 */
function peek() { if (s.step !== 'breath') return; s.peek = 5; if (s.shut) carve(breath.rising ? 'more' : 'less'); offer(true); }
function finish() { ALL.told = told(); keepsake(); s.step = 'back'; s.at = 0; s.quiet = 0; if (s.peek > 0) offer(false); s.peek = 0; melt(); sound.tide(null); }
/** 끝에 돌려주는 말. 손이 함께 갔고 숨이 길어졌을 때만 숨의 길이를 말하고, 듣기만 했으면 물이 몇 번 다녀갔는지를 말한다 */
function told() {
  const g = grown();
  return g ? [`${g.from.toFixed(1)}초 숨이`, `${g.to.toFixed(1)}초로`, '길어졌어요'] : ['물이', times(breath.n), '다녀갔어요'];
}
const grown = () => { const g = breath.grew; return g && breath.together && g.to > g.from * 1.15 ? g : null; };
const TENS = ['', '열', '스물', '서른', '마흔', '쉰'], ONES = ['', '한', '두', '세', '네', '다섯', '여섯', '일곱', '여덟', '아홉'];
const times = (n) => `${n > 59 ? '여러' : n === 20 ? '스무' : TENS[Math.floor(n / 10)] + ONES[n % 10]} 번`;
/** 오늘의 돌을 적는다. 돌이 놓이는 모습을 보기 전에 창을 닫아도 돌은 남는다 */
function keepsake() {
  const g = grown(), first = !stones.days.length;
  if (!stones.add({ n: breath.n, ...(g ? { from: +g.from.toFixed(1), to: +g.to.toFixed(1) } : {}) })) { arrange(); return; }
  const { d } = stones.days.at(-1); arrange();
  fresh = laid.find((e) => e.d === d) || null; if (fresh) Object.assign(fresh, { show: 0, fall: -1 });
  if (first && !('mozInnerScreenX' in window)) navigator.storage?.persist?.().catch(() => { /* 허락하지 않아도 그대로 간다 */ });      // 오래 안 온 곳의 기록을 지우는 브라우저에게 남겨 달라고 한다. 파이어폭스는 손님에게 창을 띄워 묻으므로 하지 않는다
}
/** 물은 이끄는 숨만큼 저절로도 눕는다. 손이 함께 가고 있으면 아주 조금만, 듣기만 하는 손이면 눈에 띄게 오간다 */
function bow(dt) {
  const to = s.step === 'breath' && !still.matches ? breath.amount * (breath.held ? 0.16 : 0.55) : 0;
  s.bow += (to - s.bow) * (1 - Math.exp(-dt / 0.35));
  return breath ? [hand.most[0] * breath.swing.ax * s.bow, hand.most[1] * breath.swing.ay * s.bow] : [0, 0];
}
/** 눈을 감고 있는 동안에는 화면을 어둡게 두고 숨만큼만 옅게 밝혔다 재운다 */
function shade(dt) {
  const dark = s.shut > 5 && !(s.peek > 0) && (s.step === 'breath' || (s.step === 'back' && s.at < 1.4));
  if (dark !== (calm.dataset.dim === 'on')) calm.dataset.dim = dark ? 'on' : 'off';      // 로고와 단추도 함께 어두워진다
  s.light += ((dark ? 0 : 1) - s.light) * (1 - Math.exp(-dt / (dark ? 2.2 : s.step === 'back' ? 1.8 : 0.4)));
  return s.light + (1 - s.light) * (0.06 + 0.10 * (breath?.amount || 0));
}
/** 「처음부터」 단추. 안내와 같은 자리에 서므로 안내를 먼저 치운다 */
let offered = 0;                                           // 단추가 나온 때. 그 자리를 두 번 톡톡 치면 둘째 톡이 막 나온 단추를 누르게 되므로, 처음 0.6초는 듣지 않는다
function offer(on) {
  const b = $('again');
  if (on) { if (b.hidden) offered = performance.now(); $('hint').classList.remove('on'); b.hidden = false; requestAnimationFrame(() => b.classList.add('on')); }
  else { b.classList.remove('on'); setTimeout(() => { if (!b.classList.contains('on')) b.hidden = true; }, 650); }
}
/** 고요해졌다. 구름이 걷히며 달빛이 먼저 들고, 그 빛을 따라 맑은 음이 난다 */
function ring() { s.stirred = 0; s.rings++; s.chime = 0.7; }
function draw() {
  pic.draw({ stones: laid, dawn: s.dawn, lean: [hand.rawX, hand.rawY], fade: [slots.a.fade, slots.b.fade], loose: [slots.a.loose, slots.b.loose], ride: [slots.a.ride, slots.b.ride], run: [s.runX, s.runY].map((r) => s.run * r / (Math.hypot(s.runX, s.runY) + 1e-6)), time: s.t, rough: Math.min(1.25, s.rough), wave: LOOK.wave.map((v) => v * (1 - 0.42 * s.mild)) });
  shown = sight(); drawn = performance.now();
}
/** 안드로이드에서는 물이 벽에 닿을 때 손에도 톡 전한다. 아이폰 웹에는 진동이 없어 소리가 대신한다 */
function buzz(speed) { shake(Math.round(5 + 16 * Math.min(1, speed / 0.6))); }
/** 숨이 갈릴 때. 들숨은 짧게 한 번, 날숨은 여리게 두 번이다. SYNK Calm의 다른 방과 같다 */
function beat(rising) { shake(rising ? 16 : [9, 70, 9]); }
function shake(how) {
  if (calm.dataset.sound !== 'on' || held) return;
  try { navigator.vibrate?.(how); } catch { /* 못 울리면 그대로 간다 */ }
}

/** 첫 손끝에서 할 일: 소리를 켜고, 화면이 꺼지지 않게 붙들고, 아이폰이면 기울기를 허락받는다.
 *  밀었다 뗀 손길에는 아이폰이 아무것도 허락하지 않으므로, 다 켜질 때까지 다음 손길에서 다시 한다.
 *  사파리가 제 안내 풍선을 띄워 두었으면 허락 창이 뜨지 못하고 답도 오지 않는다. 그때는 우선 손끝으로 하게 하고(late) 다음 손길에서 조용히 다시 묻는다 */
let touched = false, awake = false, asking = false, late = false, muted = false;   // muted: 손님이 소리를 꺼 두었다. 그래도 기울기는 다시 묻는다
const until = async (ok, ms) => { for (let t = 0; t < ms && !ok(); t += 60) await new Promise((k) => setTimeout(k, 60)); return ok(); };
async function wake() {
  if (late && hand.asks) hand.ask().then((a) => { late = a === 'again'; });
  if (awake && !muted) sound.revive();                     // 전화나 알림이 소리를 끊어 놓았으면 다음 손길에서 잇는다
  if (awake || asking) return;
  asking = true; touched = true; $('hint').classList.remove('on');
  const said = hand.asks && s.way === 'tilt' ? Promise.race([hand.ask(), new Promise((k) => setTimeout(k, 5000, 'late'))]) : null;   // 허락은 손을 뗀 그 순간에 물어야 한다
  if (!muted) hush(true);
  keep(true);
  const answer = await said, heard = muted || (await sound.flows() && !sound.broke);
  asking = false; awake = heard && answer !== 'again'; late = answer === 'late';
  if (!heard) hush(false);                                 // 단추만 되돌리면 소리 장치가 뒤늦게 깨어났을 때 꺼짐인데도 물소리가 난다
  if (!awake) { touched = false; hint(0); }
  if (answer !== 'again' && s.way === 'tilt' && !await until(() => hand.kind === 'tilt', answer === 'denied' || late ? 0 : 1200)) take('touch');
}
/** 지금 물을 움직이는 것에 글을 맞춘다. 기울기를 못 읽으면 손끝으로 기울이게 하고, 뒤늦게라도 기울기가 들리면 다시 두 손으로 들게 한다 */
function take(way) {
  s.way = way; if (s.step === 'hold') s.at = 0;
  const { want, name } = slots[front]; if (want) carve(name in WORDS[way] || name in ALL ? name : 'hold');
  touched = way === 'tilt' || s.moved > 0.2; $('hint').classList.remove('on');
  if (touched) return;
  hint(0); canvas.addEventListener('pointermove', () => { touched = true; $('hint').classList.remove('on'); }, { once: true });
}
function hush(on) {
  mark(on);
  if (!on) { sound.turn(false); return; }
  sound.open().catch((e) => { console.warn(e); awake = false; mark(false); if (!asking) { touched = false; hint(0); } });   // 소리를 못 받았으면 단추를 되돌리고 다음 손길에서 다시 받는다
}
function mark(on) {
  calm.dataset.sound = on ? 'on' : 'off';
  $('sound').setAttribute('aria-pressed', String(on)); $('sound').setAttribute('aria-label', on ? '소리 끄기' : '소리 켜기');
}
/** 단추는 손끝을 뗀 그 순간에 듣는다. 화면을 휙 민 바로 다음의 톡을 click으로 알려 주지 않는 브라우저가 있다.
 *  뒤따르는 click은 같은 손길이니 버린다. 소리 장치를 여느라 화면이 붙들리면 1초를 넘겨 오기도 해서, 때를 재지 않고 이미 들은 손길인지를 기억한다.
 *  글쇠나 화면 읽기가 누른 click은 손길이 아니라서 detail이 0이다. 언제 와도 듣는다 */
function press(el, act) {
  let heard = false;
  el.addEventListener('pointerdown', () => { heard = false; });   // 새로 누른 것은 바로 뒤라도 듣는다
  el.addEventListener('pointerup', (e) => {
    if (e.pointerType === 'mouse') return;
    const r = el.getBoundingClientRect(), out = e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;   // 누른 채 밖으로 나가서 떼면 그만둔 것이다. 가장자리에서 조금만 나가면 그래도 click이 온다
    heard = true; if (!out) act();
  });
  el.addEventListener('click', (e) => { const same = heard && e.detail !== 0; heard = false; if (!same) act(); });
}
/** 두 손으로 들고만 있으면 손끝이 닿지 않아 화면이 저절로 꺼진다. 그러지 않게 붙들었다가, 다 마치면 놓아 준다 */
let kept = false, lock = null;
function keep(on) {
  if (on === kept) return;
  kept = on;
  if (on) {                                                // 못 붙들거나, 기기가 배터리를 아끼려고 도로 거둬 가면 다음 손길이나 숨을 권할 때 다시 해 본다
    const mine = lock = navigator.wakeLock?.request('screen').then((l) => { l.addEventListener('release', () => { if (lock === mine) kept = false; }); return l; }).catch(() => { if (lock === mine) kept = false; });
  }
  else { lock?.then((l) => l?.release()).catch(() => { /* 이미 놓였다 */ }); lock = null; }
}
function away() {                                          // 다른 앱에 다녀올 때
  if (document.hidden) { sound.ac?.suspend(); kept = false; return; }      // 가려지면 화면은 저절로 놓인다
  before = 0; pic.stale = true;                            // 다녀오는 사이 기기가 바닥 그림을 거둬 갔을 수 있다
  if (calm.dataset.sound === 'on') sound.revive();
  if (awake || s.step === 'breath') keep(true);
}

let before = 0, held = false, heavy = false, shown = null, drawn = 0, dozing = false;
const gaps = [];
/** 눈에 보이는 것들의 값. 마지막으로 그린 뒤로 달라진 것이 없으면 다시 그리지 않는다. 고요한 물을 1초에 60번 똑같이 그리면 폰만 뜨거워지고, 그림 장치 없이 그리는 기기에서는 쪽이 통째로 막힌다.
 *  달은 물낯이 아주 조금만 눕거나 일렁여도 크게 옮겨 비치므로 문턱을 빡빡하게 둔다. 느슨하면 쉬는 동안 밀린 만큼 달 가장자리가 움찔한다.
 *  그래도 2.5초에 한 번은 그린다. 바닥 그림이 빠진 채 남는 기기에서 저절로 낫는 것도 그때다 */
const sight = () => [s.dawn, s.whole, s.mild, s.run * 8, s.rough, hand.rawX * 8, hand.rawY * 8, water.meanX * 60, water.meanY * 60, ...laid.flatMap((e) => [e.show, e.lift, e.glow]), ...[slots.a, slots.b].flatMap((w) => [w.fade, w.fade && w.loose, w.fade && w.ride])];
const same = (now) => {
  if (!shown || pic.stale || water.stir >= 1e-4 || now - drawn >= 2500) return false;
  const v = sight(); return v.length === shown.length && v.every((x, i) => Math.abs(x - shown[i]) < 0.002);
};
function loop(now) {
  requestAnimationFrame(loop);
  if (held) return;
  if (before && now - before < 10.5) return;               // 120Hz 화면에서는 한 장씩 건너뛴다. 물은 60장이면 매끈하고 폰은 그만큼 덜 뜨겁다
  const gap = now - (before || now), from = performance.now(), run = Math.min(heavy ? 0.05 : 0.25, gap / 1000); before = now;
  for (let left = run; left > 1e-4; left -= 1 / 30) step(Math.min(1 / 30, left));       // 한 장이 늦게 그려져도 물과 안내는 제시간에 흐른다
  heavy = run > 0.03 && performance.now() - from > run * 600;                           // 물의 셈부터 버거운 기기에서는 늦게 흐르더라도 끊기지 않게 한다
  if (same(now)) { dozing = true; gaps.length = 0; }
  else { if (!dozing) pace(gap); dozing = false; draw(); }  // 그림판의 크기를 바꾸면 그림이 지워지므로 꼭 그리기 전에 바꾼다. 쉬다가 깬 첫 장은 빠르기를 재는 데 넣지 않는다
  s.frame?.(gap);
}
/** 기기가 버거우면 그림을 성기게 그린다. 물의 셈과 글은 그대로 둔다. 첫 10초가 끊기면 안 되므로 처음에는 열두 장만 보고 바로 맞춘다.
 *  막 열리느라 잠깐 바빴던 것이라면 한 번은 되돌려 본다. 성기게 해도 빨라지지 않으면 절전 모드처럼 기기가 장수를 묶어 둔 것이니 도로 곱게 그리고 더 만지지 않는다 */
let slow = 0, easy = 0, last = null;
function pace(gap) {
  if (gap <= 0 || gap > 3000 || s.t < 0.3) return;
  gaps.push(gap);
  if (gaps.length < (s.t < 5 ? 12 : 45)) return;
  const mid = gaps.sort((a, b) => a - b)[gaps.length >> 1], least = best > 1.5 ? 1.15 / best : 0.75; gaps.length = 0;
  s.gap = mid;
  const vain = last && mid > last.mid * 0.94, back = last?.grain; last = null;
  if (vain) { grain = back; slow = 9; }
  else if (mid > 21 && grain > least && slow < 9) { last = { mid, grain }; grain = Math.max(least, grain * Math.min(0.85, Math.sqrt(15 / mid))); slow++; easy = 0; }
  else if (mid < 17.6 && grain < 1 && slow < 2 && ++easy > 5) { grain = Math.min(1, grain * 1.25); easy = 0; }
  else return;
  dpr = best * grain; crisp();
}
function crisp() { shown = null; canvas.width = Math.round(calm.clientWidth * dpr); canvas.height = Math.round(calm.clientHeight * dpr); }
/** 안내 한 줄. 기울기가 들리는지 한 박자 들어 본 뒤에 그 기기에 맞는 말을 고른다 */
function hint(after = 900) { setTimeout(() => { if (!touched && !['whole', 'back'].includes(s.step) && $('again').hidden) { $('hint').textContent = s.way === 'tilt' && hand.asks ? HINT.ask : HINT[s.way]; $('hint').classList.add('on'); } }, after); }

/** 그림 한 장. 망이 잠깐 끊겨 못 받으면 반 초 뒤에 두 번까지 다시 받는다 */
const picture = (src, left = 3) => new Promise((ok, no) => {
  const i = new Image(); i.onload = () => ok(i);
  i.onerror = () => { if (left > 1) setTimeout(() => picture(src, left - 1).then(ok, no), 500); else no(new Error(`${src}을 받지 못했다`)); };
  i.src = src;
});
async function open() {
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); held = true; });
  canvas.addEventListener('webglcontextrestored', () => location.reload());   // 기기가 그림판을 거둬 갔다가 돌려주면 처음부터 다시 연다. 여는 도중에 거둬 가기도 해서 맨 먼저 듣는다
  core = asked.has('느린셈') ? null : await quick('./lib/water.wasm');
  fit();
  let later; window.addEventListener('resize', () => { clearTimeout(later); later = setTimeout(() => { fit(); if (hand) draw(); }, 160); });
  const pebbles = picture('./art/stones.webp').catch(() => null);      // 돌을 못 받아도 물은 그대로 담긴다. 처음 오신 분은 숨이 끝날 때에야 돌을 보므로 기다리지 않고, 다시 오신 분도 1.5초까지만 기다린다
  const [moon, twig, , , early] = await Promise.all([picture('./art/moon.webp'), picture('./art/twig.webp'), document.fonts.load('800 40px "SUIT Variable"', '그릇').catch(() => { /* 서체를 못 받으면 기기의 글씨로 새긴다 */ }), pic.ready(), laid.length ? Promise.race([pebbles, new Promise((k) => setTimeout(k, 1500))]) : null]);
  pic.put('moon', moon); pic.put('twig', twig);
  if (early) pic.put('stones', early);
  else pebbles.then((i) => { if (!i) return; for (const e of laid) if (e !== fresh) e.show = 0; pic.put('stones', i); shown = null; });      // 늦게 온 돌은 물속에서 천천히 드러난다
  hand = new Hand(canvas, window, s.way === 'tilt'); suit();      // 기울기 감지기가 달린 노트북도 마우스가 주인이면 마우스만 듣는다
  begin(); hint(); sound.fetch().catch(() => { /* 못 받았으면 첫 손끝에서 다시 받는다 */ });
  document.addEventListener('visibilitychange', away);
  press($('again'), () => { if (performance.now() - offered < 600) return; begin(); wake(); if (!touched) hint(0); });   // 소리를 아직 안 켰으면 이 손길에 켠다
  let tip = null;                                          // 밀지 않고 톡 건드린 것만 빛을 부른다. 손끝으로 기울이는 사람은 숨마다 손을 떼기 때문이다. 소리를 켜는 톡에는 부르지 않는다
  canvas.addEventListener('pointerdown', (e) => { tip = { t: performance.now(), x: e.clientX, y: e.clientY }; });
  canvas.addEventListener('pointercancel', () => { tip = null; });
  canvas.addEventListener('pointerup', (e) => {
    if (!tip) return;                                      // 단추에서 누르기 시작해 밖에서 놓은 것이다. 그만둔 손길이니 듣지 않는다
    const tap = performance.now() - tip.t < 350 && Math.hypot(e.clientX - tip.x, e.clientY - tip.y) < 12; tip = null;
    const on = tap && under(e); if (!(on && tell(on)) && tap && (awake || muted)) peek();
    wake();
  });
  press($('sound'), () => { muted = calm.dataset.sound === 'on'; if (muted) hush(false); else if (awake || asking) hush(true); else wake(); });      // 허락 창이 떠 있는 동안에도 마지막에 고른 대로 둔다
  $('sound').disabled = false;                             // 다 받기 전에는 눌러도 들을 수 없으니 단추도 그때 보인다
  // 시험이 시간을 직접 넘길 수 있게 한다: __물.hold() 뒤에 __물.run(초, 기울기를 주는 함수)
  window.__물 = {
    s, hand, sound, begin, wake, invite, peek, stones, tell, arrange, get laid() { return laid; }, get places() { if (!places) spread(); return places; }, get breath() { return breath; }, get water() { return water; }, get pic() { return pic; }, LOOK, draw,
    hold() { held = true; }, words: () => Math.max(slots.a.fade, slots.b.fade), sees: () => [slots.a.fade, slots.b.fade],
    run(sec, tilt) { const n = Math.round(sec * 60); for (let i = 0; i < n; i++) { if (tilt) { const [x, y] = tilt(i / 60); hand.kind = 'test'; hand.point = [x / 0.19, y / 0.15]; } step(1 / 60); } draw(); return { step: s.step, t: s.t, stir: water.stir }; },
  };
  window.__열림 = true;
  requestAnimationFrame(loop);
  if (asked.has('check')) (await import('./lib/check.mjs')).check(window.__물);
}
open().catch((e) => {
  console.error(e); window.__탈 = String(e.message || e);
  $('hint').textContent = '여기서는 물그릇이 열리지 않아요. 크롬이나 사파리에서 열어 주세요';
  $('hint').classList.add('on');
});
