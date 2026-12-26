// 물 한 그릇의 첫 10초. 글은 화면에 얹지 않고 그릇 바닥에 새긴다: 손이 흔들리면 물속에서 일렁이고, 가만히 들면 또렷해진다.
//   들기 → 기울이면 글이 풀려 사라짐 → 「이제 가만히 들어 보세요」 → 잔잔해지면 달이 온전해지고 맑은 한 음
import { size } from './lib/bowl.mjs';
import { Water, quick } from './lib/water.mjs';
import { Picture, LOOK } from './lib/water-gl.mjs';
import { Hand } from './lib/hand.mjs';
import { Sound, Knock } from './lib/sound.mjs';

const $ = (id) => document.getElementById(id);
const calm = document.querySelector('.calm'), canvas = $('bowl');
const asked = new URLSearchParams(location.search);
// 손에 든 것이 무엇이냐에 따라 할 일이 다르다. 기울기를 읽는 휴대폰, 마우스, 기울기를 못 읽는 화면
const WORDS = {
  tilt: { hold: ['그릇처럼', '두 손으로', '들어 보세요'], lean: ['살며시', '기울여', '보세요'], still: ['이제', '가만히', '들어 보세요'] },
  mouse: { hold: ['물그릇을', '살며시', '기울여 보세요'], still: ['이제', '손을 멈추고', '기다려 보세요'] },
  touch: { hold: ['손끝으로', '살며시', '기울여 보세요'], still: ['이제', '손을 떼고', '기다려 보세요'] },
};
const HINT = {
  tilt: '화면을 톡 누르면 물소리가 나요',
  ask: '화면을 톡 누르면 물이 손을 따라와요',
  mouse: '마우스를 천천히 움직이면 물이 따라와요',
  touch: '화면에 손끝을 대고 천천히 움직여 보세요',
};
const WIDE = 1.1;                                          // 너비가 높이의 이만큼을 넘으면 글을 왼쪽, 달을 오른쪽에 놓는다. water.css의 11/10과 같은 값이다
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

let shape, water, pic, hand, core = null, dpr = 1, best = 1, grain = 1;   // best: 이 화면에 알맞은 촘촘함, grain: 기기가 버거울 때 줄인 몫
const sound = new Sound(); let knock;
const slots = { a: { fade: 0, loose: 0, want: 0, name: '' }, b: { fade: 0, loose: 0, want: 0, name: '' } };
let front = 'a';
const s = { t: 0, step: 'dark', at: 0, moved: 0, quiet: 0, ease: 0.04, dawn: 0, whole: 0, run: 0, runX: 0, runY: 0, rough: 0, stirred: 0, rings: 0, chime: 0, way: matchMedia('(pointer: coarse)').matches ? 'tilt' : 'mouse' };
const still = matchMedia('(prefers-reduced-motion: reduce)');

/** 바닥에 새길 글 한 벌을 지금 화면의 크기로 그린다 */
function engrave(name) {
  const w = canvas.clientWidth, h = canvas.clientHeight, wide = w / h >= WIDE;
  const k = Math.min(best, dpr * 1.25), c = document.createElement('canvas');
  c.width = Math.round(w * k); c.height = Math.round(h * k);
  const g = c.getContext('2d', { willReadFrequently: false });
  g.fillStyle = '#000'; g.fillRect(0, 0, c.width, c.height);
  g.scale(k, k);
  const px = wide ? Math.min(78, h * 0.105, w * 0.066) : Math.min(w < 480 ? Math.min(50, w * 0.121) : 50 + (w - 480) * 0.085, h * 0.078), left = wide ? Math.round(h * (h < 560 ? 0.25 : 0.15)) : Math.max(26, w * 0.058);
  const top = wide ? h * 0.27 : h * 0.168;
  g.font = `800 ${px}px "SUIT Variable"`; g.fillStyle = '#fff'; g.textBaseline = 'alphabetic';
  const lines = WORDS[s.way][name], tight = -0.05 * px;
  if ('letterSpacing' in g) g.letterSpacing = `${tight}px`;
  lines.forEach((line, i) => {
    const y = top + px * (0.8 + i * 1.2);
    if ('letterSpacing' in g) { g.fillText(line, left, y); return; }
    let x = left;                                          // 그림판의 자간을 모르는 사파리에서는 한 글자씩 당겨 놓는다
    for (const ch of line) { g.fillText(ch, x, y); x += g.measureText(ch).width + tight; }
  });
  return c;
}
/** 글을 그릇 바닥에 새긴다. 뒤쪽 칸에 새 글을 넣고 앞뒤를 바꾼다 */
function carve(name) {
  const next = front === 'a' ? 'b' : 'a';
  pic.put(next, engrave(name));
  slots[front].want = 0;
  Object.assign(slots[next], { name, want: 1, fade: 0, loose: 0.55 });
  front = next;
  $('say').textContent = WORDS[s.way][name].join(' ');
}
const melt = () => { slots[front].want = 0; };

function fit() {
  const w = calm.clientWidth, h = calm.clientHeight;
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
  if (hand) suit();
  if (slots[front].want) pic.put(front, engrave(slots[front].name));      // 드러나 있던 글은 새 크기로 그 자리에 다시 새긴다. 이미 풀려 사라진 글은 폰을 눕혔다 세워도 다시 새기지 않는다
}
/** 그릇이 넓으면 같은 기울기에도 물이 훨씬 많이 쏠린다. 벽에 닿는 물의 높이가 어느 화면에서나 비슷하게 맞춘다 */
function suit() { hand.most = [0.084 / shape.sx, 0.061 / shape.sy]; }

function begin() {
  Object.assign(s, { t: 0, step: 'hold', at: 0, moved: 0, quiet: 0, ease: 0.04, whole: 0, stirred: 0, rings: 0, chime: 0 });
  water.reset(); knock = new Knock(); hand.rest();         // 지금 든 자세를 반듯한 자리로 새로 잡는다. 처음부터를 다른 자세로 누르기도 한다
  if (!still.matches) water.tilt(0.055, 0.020);            // 방금 두 손에 건네받은 물처럼 한 번 출렁이고 가라앉는다. 움직임을 줄여 달라고 해 둔 기기에서는 고요한 물과 다 떠오른 글로 바로 연다
  carve('hold');
  if (still.matches) Object.assign(slots[front], { fade: 1, loose: 0 });
  $('again').classList.remove('on'); $('again').hidden = true;
}

function step(dt) {
  s.t += dt; s.at += dt;
  hand.settle = s.step === 'still' ? 2.5 : s.t < 3 ? 1.2 : 9;   // 링크를 막 열었을 때와 가만히 들라고 한 뒤에는, 멈춘 그 자세를 더 빨리 반듯한 자리로 삼는다
  hand.read(dt);
  if (s.way === 'touch' && hand.kind === 'tilt') take('tilt');
  if (s.way === 'tilt' && s.step === 'hold' && s.t > 3 && !hand.can && !hand.events) take('touch');   // 물어볼 길도 없이 기울기를 막아 둔 브라우저
  const calmer = still.matches ? 0.6 : 1;
  water.flow(dt, hand.x * calmer, hand.y * calmer);
  s.dawn = still.matches ? 1 : smooth(0.15, 2.0, s.t);
  const far = Math.hypot(hand.rawX, hand.rawY);
  if (s.step === 'hold') {
    if (far > (hand.kind === 'tilt' && hand.settle < 2 ? 0.022 : 0.045)) s.moved += dt;      // 2.6도쯤 넘게 기운 시간이 쌓이면 알아들은 것으로 본다. 들고 있는 폰은 처음 3초 동안 반듯한 자리가 손을 빨리 따라와 덜 기운 것으로 읽히므로 문턱도 낮춘다
    if (s.moved > 0.9 && s.at > 2.95) { melt(); s.step = 'flow'; s.at = 0; }      // 링크를 여는 손은 저절로 흔들린다. 그래도 글을 읽을 틈은 준다
    else if (s.way === 'tilt' && hand.kind === 'tilt' && s.at > 7 && slots[front].name === 'hold') carve('lean');   // 들고 가만히 있기만 하면 기울여 보라고 한 번 더 권한다
  } else if (s.step === 'flow') {
    if (s.at > 5.2) { carve('still'); s.step = 'still'; s.at = 0; s.quiet = 0; }
  } else if (s.step === 'still') {
    s.ease = 0.04 + 0.006 * Math.min(10, Math.max(0, s.at - 8));      // 두 손에 들면 잔떨림이 0.02쯤 남는다. 그만한 떨림은 잔잔한 것으로 보고, 떨림이 더 큰 손도 온전한 달을 보게 8초 뒤부터 문턱을 천천히 풀어 준다
    s.quiet = water.stir < s.ease ? s.quiet + dt : 0;
    if (s.at > 2.4 && s.quiet > 0.8) { s.step = 'whole'; s.at = 0; melt(); ring(); }
  } else if (s.step === 'whole') {                         // 달이 온전해진 뒤에도 물은 그대로 담겨 있다. 다시 기울였다 가만히 들 때마다 다음 음이 하나씩 난다
    if (water.stir > 0.16) s.stirred += dt;
    s.quiet = water.stir < s.ease ? s.quiet + dt : 0;
    if (s.stirred > 0.5 && s.quiet > 0.8) ring();
    if (s.at > 3.5) $('hint').classList.remove('on');      // 안내와 단추가 같은 자리에 선다. 안내가 먼저 사라진 뒤에 단추가 나온다
    if (s.at > 5 && $('again').hidden) { $('again').hidden = false; requestAnimationFrame(() => $('again').classList.add('on')); }
  }
  const busy = Math.min(1, water.stir / 0.30);             // 잔물결은 물이 쏠리면 바로 일고 천천히 잔다
  s.run += (busy - s.run) * (1 - Math.exp(-dt / (busy > s.run ? 0.12 : 0.70)));
  for (const [k, f] of [['runX', Math.abs(water.flowX)], ['runY', Math.abs(water.flowY)]]) s[k] += (f - s[k]) * (1 - Math.exp(-dt / (f > s[k] ? 0.12 : 0.70)));   // 어느 쪽으로 쏠렸는지. 물마루는 그쪽을 보고 선다
  // 물은 끝에서 되돌아설 때 잠깐 느려지지만 물낯은 바로 그때 가장 가파르다. 거칠었던 것을 그릴 때 쓰는 것보다 넘치게(1.5) 담아 두고 천천히 잊어야, 그 순간에도 빛의 끝이 칼로 자른 듯 서지 않는다
  s.rough = Math.max(1.5 * smooth(0.40, 0.90, water.stir), s.rough > 0.01 ? s.rough * Math.exp(-dt) : 0);
  for (const h of knock.read(water, dt)) buzz(h.speed);
  sound.follow(knock.runs, s.dawn);
  if (s.chime > 0 && (s.chime -= dt) <= 0) { sound.bell(s.rings - 1); buzz(0.25); }
  s.whole += ((s.step === 'whole' && s.stirred < 0.5 ? 1 : 0) - s.whole) * (1 - Math.exp(-dt / 1.1));   // 고요하면 구름이 걷히고 달빛이 물과 바닥에 든다. 다시 기울이면 구름이 돌아온다
  LOOK.sky = 1 + 1.3 * s.whole; LOOK.cloud = 1.8 * (1 - 0.85 * s.whole); LOOK.glow = 1 + 0.42 * s.whole;
  for (const k of ['a', 'b']) {
    const w = slots[k], up = w.want > w.fade;
    w.fade += (w.want - w.fade) * (1 - Math.exp(-dt / (up ? 0.55 : 0.42)));
    w.loose += ((w.want ? 0 : 1) - w.loose) * (1 - Math.exp(-dt / (up ? 0.5 : 0.7)));
    if (!w.want && w.fade < 0.004) w.fade = 0;
  }
}
/** 고요해졌다. 구름이 걷히며 달빛이 먼저 들고, 그 빛을 따라 맑은 음이 난다 */
function ring() { s.stirred = 0; s.rings++; s.chime = 0.7; }
function draw() {
  pic.draw({ dawn: s.dawn, lean: [hand.rawX, hand.rawY], fade: [slots.a.fade, slots.b.fade], loose: [slots.a.loose, slots.b.loose], run: [s.runX, s.runY].map((r) => s.run * r / (Math.hypot(s.runX, s.runY) + 1e-6)), time: s.t, rough: Math.min(1.25, s.rough) });
  shown = sight(); drawn = performance.now();
}
/** 안드로이드에서는 물이 벽에 닿을 때 손에도 톡 전한다. 아이폰 웹에는 진동이 없어 소리가 대신한다 */
function buzz(speed) {
  if (calm.dataset.sound !== 'on' || held) return;
  try { navigator.vibrate?.(Math.round(5 + 16 * Math.min(1, speed / 0.6))); } catch { /* 못 울리면 그대로 간다 */ }
}

/** 첫 손끝에서 할 일: 소리를 켜고, 화면이 꺼지지 않게 붙들고, 아이폰이면 기울기를 허락받는다.
 *  밀었다 뗀 손길에는 아이폰이 아무것도 허락하지 않으므로, 다 켜질 때까지 다음 손길에서 다시 한다.
 *  사파리가 제 안내 풍선을 띄워 두었으면 허락 창이 뜨지 못하고 답도 오지 않는다. 그때는 우선 손끝으로 하게 하고(late) 다음 손길에서 조용히 다시 묻는다 */
let touched = false, awake = false, asking = false, late = false, muted = false;   // muted: 손님이 소리를 꺼 두었다. 그래도 기울기는 다시 묻는다
const until = async (ok, ms) => { for (let t = 0; t < ms && !ok(); t += 60) await new Promise((k) => setTimeout(k, 60)); return ok(); };
async function wake() {
  if (late && hand.asks) hand.ask().then((a) => { late = a === 'again'; });
  if (awake && !muted && sound.ac?.state !== 'running') sound.ac?.resume();   // 전화나 알림이 소리를 끊어 놓았으면 다음 손길에서 잇는다
  if (awake || asking) return;
  asking = true; touched = true; $('hint').classList.remove('on');
  const said = hand.asks && s.way === 'tilt' ? Promise.race([hand.ask(), new Promise((k) => setTimeout(k, 5000, 'late'))]) : null;   // 허락은 손을 뗀 그 순간에 물어야 한다
  if (!muted) hush(true);
  keepOn();
  const answer = await said, heard = muted || (await sound.flows() && !sound.broke);
  asking = false; awake = heard && answer !== 'again'; late = answer === 'late';
  if (!heard) hush(false);                                 // 단추만 되돌리면 소리 장치가 뒤늦게 깨어났을 때 꺼짐인데도 물소리가 난다
  if (!awake) { touched = false; hint(0); }
  if (answer !== 'again' && s.way === 'tilt' && !await until(() => hand.kind === 'tilt', answer === 'denied' || late ? 0 : 1200)) take('touch');
}
/** 지금 물을 움직이는 것에 글을 맞춘다. 기울기를 못 읽으면 손끝으로 기울이게 하고, 뒤늦게라도 기울기가 들리면 다시 두 손으로 들게 한다 */
function take(way) {
  s.way = way; if (s.step === 'hold') s.at = 0;
  const { want, name } = slots[front]; if (want) carve(name in WORDS[way] ? name : 'hold');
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
/** 두 손으로 들고만 있으면 손끝이 닿지 않아 화면이 저절로 꺼진다. 그러지 않게 붙든다 */
function keepOn() { navigator.wakeLock?.request('screen').catch(() => { /* 못 붙들면 기기의 설정을 따른다 */ }); }
function away() {                                          // 다른 앱에 다녀올 때
  if (document.hidden) { sound.ac?.suspend(); return; }
  before = 0; pic.stale = true;                            // 다녀오는 사이 기기가 바닥 그림을 거둬 갔을 수 있다
  if (calm.dataset.sound === 'on') sound.ac?.resume();
  if (awake) keepOn();
}

let before = 0, held = false, heavy = false, shown = null, drawn = 0, dozing = false;
const gaps = [];
/** 눈에 보이는 것들의 값. 마지막으로 그린 뒤로 달라진 것이 없으면 다시 그리지 않는다. 고요한 물을 1초에 60번 똑같이 그리면 폰만 뜨거워지고, 그림 장치 없이 그리는 기기에서는 쪽이 통째로 막힌다.
 *  달은 물낯이 아주 조금만 눕거나 일렁여도 크게 옮겨 비치므로 문턱을 빡빡하게 둔다. 느슨하면 쉬는 동안 밀린 만큼 달 가장자리가 움찔한다.
 *  그래도 2.5초에 한 번은 그린다. 바닥 그림이 빠진 채 남는 기기에서 저절로 낫는 것도 그때다 */
const sight = () => [s.dawn, s.whole, s.run * 8, s.rough, hand.rawX * 8, hand.rawY * 8, water.meanX * 60, water.meanY * 60, ...[slots.a, slots.b].flatMap((w) => [w.fade, w.fade && w.loose])];
const same = (now) => shown && !pic.stale && water.stir < 1e-4 && now - drawn < 2500 && sight().every((v, i) => Math.abs(v - shown[i]) < 0.002);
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
function hint(after = 900) { setTimeout(() => { if (!touched && s.step !== 'whole') { $('hint').textContent = s.way === 'tilt' && hand.asks ? HINT.ask : HINT[s.way]; $('hint').classList.add('on'); } }, after); }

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
  const [moon, twig] = await Promise.all([picture('./art/moon.webp'), picture('./art/twig.webp'), document.fonts.load('800 40px "SUIT Variable"', '그릇').catch(() => { /* 서체를 못 받으면 기기의 글씨로 새긴다 */ }), pic.ready()]);
  pic.put('moon', moon); pic.put('twig', twig);
  hand = new Hand(canvas, window, s.way === 'tilt'); suit();      // 기울기 감지기가 달린 노트북도 마우스가 주인이면 마우스만 듣는다
  begin(); hint(); sound.fetch().catch(() => { /* 못 받았으면 첫 손끝에서 다시 받는다 */ });
  document.addEventListener('visibilitychange', away);
  press($('again'), () => { begin(); wake(); if (!touched) hint(0); });   // 소리를 아직 안 켰으면 이 손길에 켠다
  canvas.addEventListener('pointerup', wake);
  press($('sound'), () => { muted = calm.dataset.sound === 'on'; if (muted) hush(false); else if (awake || asking) hush(true); else wake(); });      // 허락 창이 떠 있는 동안에도 마지막에 고른 대로 둔다
  $('sound').disabled = false;                             // 다 받기 전에는 눌러도 들을 수 없으니 단추도 그때 보인다
  // 시험이 시간을 직접 넘길 수 있게 한다: __물.hold() 뒤에 __물.run(초, 기울기를 주는 함수)
  window.__물 = {
    s, hand, sound, begin, wake, get water() { return water; }, get pic() { return pic; }, LOOK, draw,
    hold() { held = true; }, words: () => Math.max(slots.a.fade, slots.b.fade),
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
