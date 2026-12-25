// 열두 줄. 숨에 맞춰 가야금을 천천히 쓸어 올리고 내린다. 숨이 깊어질수록 뜯는 음이 줄어들어 소리 사이가 넓어진다.
import { Strings } from './strings.mjs';
import { Sound, prepare } from './sound.mjs';
import { phrase, topOf } from './phrase.mjs';
import { SCENES as BASE, sceneNow, plan, at, Meter } from '../noya/breath.mjs';
import { swell, lines, wave, Ear, Pace, lent, rouse, arrive, again, keep, TAP } from '../lib/alive.mjs';

const $ = (id) => document.getElementById(id); const root = document.body; const inside = parent !== self, q = new URLSearchParams(location.search || (inside ? location.hash.slice(1) : '')); const canvas = $('strings');
const FAST = Math.max(1, +(q.get('fast') || 1)); const STILL = matchMedia('(prefers-reduced-motion: reduce)').matches;
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)); const mix = (a, b, t) => a + (b - a) * t; const smooth = (x) => { x = clamp(x); return x * x * (3 - 2 * x); }; const near = (dt, tau) => 1 - Math.exp(-dt / tau);
// 네 장면은 네 가지 조율이다. 산조가야금 열두 줄(청흥둥당동징땅지찡칭쫑쨍)의 짜임을 두고 높이와 결만 옮긴다
const up = (k) => [98, 130.81, 146.83, 196, 220, 261.63, 293.66, 329.63, 392, 440, 523.25, 587.33].map((f) => f * 2 ** (k / 12));
const TUNE = {
  reset: { notes: up(0), grade: [.88, 1, 1.16], light: 1 }, focus: { notes: up(2), grade: [1.04, 1.01, .97], light: 1.24 },
  recover: { notes: [87.31, 116.54, 130.81, 174.61, 207.65, 233.08, 261.63, 311.13, 349.23, 415.3, 466.16, 523.25], grade: [1.09, .98, .94], light: .96 }, sleep: { notes: up(-3), grade: [.90, .98, 1.10], light: .66 },
};
const SCENES = BASE.map((s) => ({ ...s, ...TUNE[s.id] })); const LENGTHS = [60, 180, 300]; let TOTAL = +(q.get('t') || 180);
let W, H, phone, engine, sound = null, meter = new Meter(), course = null, natural = { n: 0 }; const pace = new Pace(q);
const S = { view: 'home', scene: sceneNow(), t: 0, since: 0, rise: inside ? 1 : 0, breath: 0, rising: true, awake: 0, sync: 0, cam: null, muted: false, phase: '', turn: '', queue: [], calm: 0, dim: .2, hold: 0, b: null };
if (SCENES.some((x) => x.id === q.get('s'))) S.scene = SCENES.findIndex((x) => x.id === q.get('s')); const tone = { grade: [1, 1, 1], light: 0 };
// 그림에서 위에서 아래로 0~11. 맨 위가 가장 가늘고 높은 줄, 맨 아래가 가장 굵고 낮은 줄이다
const line = Array.from({ length: 12 }, () => ({ a: 0, r: 1, l: .3, two: 0, glow: 0, dir: 0, d: 0, x: 0, user: -9, on: 1, use: true, seed: Math.random() * 9 }));
const ear = new Ear($('mute'), { waves: 1.5, rate: 3.2, gain: 8 }); const finger = { from: [0, 0, 0], down: false, over: false, touch: false, x: 0, y: 0, vx: 0, vy: 0, at: 0, seen: 0, p: [0, 0], lit: 0 };

// ── 자리 ── 줄은 늘 화면 양끝을 지나고, 글과 단추는 그 위와 아래의 검은 자리에 놓인다
function measure() { W = innerWidth; H = innerHeight; phone = W / H < .8; return phone ? 'ph' : 'pc'; }
function place(view) {
  const [w] = engine.size, sb = parseFloat(getComputedStyle(root).getPropertyValue('--sb')) || 0; const play = view === 'learn' || view === 'lead'; const low = !phone && H < 560, s = W / w * (phone ? (play ? clamp((H - 330) / (780 * W / w), 1, 1.24) : 1.04) : play ? 1.01 : 1) * (low ? .80 : 1), short = H < 740, mid = phone ? 1080 : 601; // 눕힌 휴대폰에서는 줄이 글을 지나지 않게 조금 물러선다
  const top = phone ? (view === 'end' ? (short ? 214 : 282) : short ? 118 : 158) : (low ? 122 : 214), bottom = phone ? (short ? 112 : 134) + sb : (low ? 74 : 116); const under = (H < 800 ? 215 : 264) + 30 + (mid - engine.y(0, w * .1)) * s; /* 넓은 화면에서는 맨 위 줄이 글 아래에 놓인다 */ const y = play ? (phone ? H * .565 : low ? H * .60 : Math.max(H * .55, under)) : (top + H - bottom) / 2; return [(W - w * s) * (phone ? .5 : low ? 0 : .62), y - mid * s, s];
}
const DPR = () => Math.max(1, Math.min(phone ? 2.6 : 2, devicePixelRatio || 1) * pace.quality);

// ── 글 ──
function say(big, small = '', ms = 0, quick = false) {
  const el = $('say'), key = `${big}|${small}`; clearTimeout(say.off); clearTimeout(say.on); if (!big) { el.classList.remove('on'); say.now = ''; return; }
  if (say.now !== key) { const had = el.classList.contains('on'); el.classList.toggle('quick', quick); el.classList.remove('on'); say.now = key; say.on = setTimeout(() => { el.children[0].innerHTML = lines(big); el.children[1].innerHTML = small; el.classList.add('on'); }, had ? (quick ? 150 : 300) : 20); } if (ms) say.off = setTimeout(() => say(''), ms / FAST);
}
const view = (v) => { S.view = v; S.since = S.t; root.dataset.view = v; }; const secs = (x) => x.toFixed(1);
function label() {
  $('when').textContent = SCENES[S.scene].when; for (const b of $('tunes').children) { const on = +b.dataset.i === S.scene; b.setAttribute('aria-checked', String(on)); b.tabIndex = on ? 0 : -1; } for (const b of $('len').children) { const on = +b.dataset.s === TOTAL; b.setAttribute('aria-checked', String(on)); b.tabIndex = on ? 0 : -1; }
}
function tune(i) { S.scene = i; label(); prepare(SCENES[i].notes); if (sound) { sound.setNotes(SCENES[i].notes); if (sound.on && S.view === 'home') [0, 3, 5, 8].forEach((k, j) => ring(k, .22, { when: j * .16, soft: true })); } }

// ── 줄 ──
const buzz = (ms) => { try { navigator.vibrate?.(ms); } catch { /* 떨림이 없는 기기 */ } };
const over = (i, x) => (x > engine.d.bridge[i] ? 1 : 0);
// 낮은 음부터 센 번호 n(0~11)으로 줄을 울린다
function ring(n, vel, { x = null, when = 0, sway = 0, slide = false, soft = false } = {}) {
  const i = 11 - n, L = line[i], px = x ?? engine.d.bridge[i] + (engine.size[0] - engine.d.bridge[i]) * .42; const side = over(i, px); const go = () => { const big = gap(i) * (.10 + .29 * vel); L.a = Math.max(L.a * .4, big); L.r = side ? 1 : .42; L.l = side ? .20 : 1; L.two = L.a * .52; L.glow = Math.max(L.glow, .35 + vel * .9); for (const k of [i - 1, i + 1]) if (line[k]) line[k].a = Math.max(line[k].a, big * .07); }; if (when) setTimeout(go, when * 1000 / FAST); else go();
  if (sound?.on) sound.pluck(n, soft ? vel * .8 : vel, { x: engine.to(px, 0)[0] / W, when, sway, slide });
}
// 줄 사이의 틈. 손끝에 걸린 줄은 틈의 절반까지 딸려 오다가 놓인다
const gap = (i) => { const x = engine.size[0] * .5; return i < 11 ? engine.y(i + 1, x) - engine.y(i, x) : engine.y(11, x) - engine.y(10, x); }; const slip = (i) => Math.min(gap(i) * .52, 20 / S.cam[2]);
function strum(x0, y0, x1, y1, dt, speed) {
  const vel = clamp(.17 + .50 * (speed / 1000) ** .6, .17, .82); const cut = [];
  for (let i = 0; i < 12; i += 1) {
    const L = line[i], reach = slip(i), d0 = y0 - engine.y(i, x0), d1 = y1 - engine.y(i, x1);
    if (L.dir) { if (d1 * L.dir <= 0) { L.dir = 0; L.d = 0; } else if (Math.abs(d1) > reach) cut.push([i, .5, x1]); else { L.d = d1; L.x = x1; if (!over(i, x1) && L.a > 1.2) sound?.on && sound.bend(11 - i, 130 * Math.abs(d1) / reach); } } else if (d0 * d1 < 0) { if (Math.abs(d1) > reach) cut.push([i, Math.abs(d0) / (Math.abs(d0) + Math.abs(d1)), x1]); else { L.dir = Math.sign(d1); L.d = d1; L.x = x1; if (over(i, x1) || L.a < 1.2) { L.a *= .25; if (sound?.on) sound.damp(11 - i); } } }
  }
  cut.sort((a, b) => a[1] - b[1]).forEach(([i, k, x]) => { const L = line[i]; L.dir = 0; L.d = 0; L.user = S.t; ring(11 - i, vel * (.92 + Math.random() * .16), { x, when: cut.length > 1 ? k * dt : 0 }); }); if (cut.length) { buzz(cut.length > 2 ? 9 : 6); first(); }
}
function press() { const [x, y] = finger.p; for (let i = 0; i < 12; i += 1) { const d = y - engine.y(i, x); if (Math.abs(d) < 8 / S.cam[2]) { const L = line[i]; L.dir = Math.sign(d) || 1; L.d = d; L.x = x; L.a *= .3; if (sound?.on) sound.damp(11 - i); return true; } } return false; }
function release() { let any = false; line.forEach((L, i) => { if (L.dir) { const vel = .22 + .32 * clamp(Math.abs(L.d) / slip(i)); L.dir = 0; L.d = 0; L.user = S.t; ring(11 - i, vel, { x: L.x }); any = true; } }); if (any) { buzz(7); first(); } return any; }
function first() { if (S.view === 'home') learn(); }

// ── 흐름 ──
// 숨을 이끄는 글. 처음 세 숨은 글이 함께 이끌고 물러난다. 소리를 껐거나 방금 화면을 톡 건드렸으면 다시 나온다
const hear = () => Boolean(sound?.on && !S.muted), hint = (t = '') => (S.deaf > 0 && S.deaf < 6 && !S.muted && !sound?.on ? TAP : t); // 몇 번 이끌어도 안 열리면 더 조르지 않는다
function cue() { const b = S.b; if (S.view !== 'lead' || !b || S.t < S.hold) return; if (b.i < 3 || !hear() || S.t < S.awake) say(b.rising ? '들이쉬며|쓸어 올려요' : '내쉬며|쓸어 내려요', hint(b.i === 3 && !hear() ? '소리를 켜면 눈을 감고도 따라올 수 있어요' : ''), 0, true); else say(''); }
// 짧게 톡 건드린 때만 남은 시간과 그만하기를 보인다. 숨에 맞춰 만지는 동안에는 화면이 조용하다
const tapped = () => performance.now() / 1000 - finger.from[2] < .3 && Math.hypot(finger.x - finger.from[0], finger.y - finger.from[1]) < 10;
function peek() { if (S.view !== 'lead') return; S.awake = S.t < S.awake ? S.t : S.t + 4.5; cue(); }
function home() { view('home'); course = null; meter = new Meter(); natural = { n: 0 }; S.sync = 0; S.turn = ''; say('줄을 하나 튕겨 보세요', '열두 줄이 숨을 기다립니다'); label(); }
function learn() { if (S.view !== 'home' && S.view !== 'end') return; view('learn'); meter = new Meter(); S.going = S.t + 2; say('들이쉬며|쓸어 올려요'); }
function lead(known) {
  if (S.view === 'lead') return; const r = known || meter.read(); natural = r.n ? r : { n: 0, period: 4.6, share: .45 }; course = plan(SCENES[S.scene], natural.period, natural.share, TOTAL); view('lead'); S.start = S.t + (S.rising ? .3 : 1); S.phase = ''; S.turn = ''; S.b = null; S.hold = S.t + 4.6; S.awake = S.t + 6.5;
  if (natural.n) say(`지금 숨은 <span class="num">${secs(natural.period)}</span>초`, '음을 하나씩 덜어 내며 늘려 볼게요', 4600); else say('빛을 따라 쉬어 보세요', '소리 사이가 조금씩 넓어집니다', 4600);
}
function finish() {
  if (S.view !== 'lead') return; const done = clamp(S.t - S.start, 0, TOTAL); if (done < course.first * .9) { home(); return; }
  const whole = course.list.filter((b) => b.at + b.inn + b.out <= done + .3), f = course.list[0], a = natural.n ? { inn: natural.period * natural.share, out: natural.period * (1 - natural.share) } : f, z = whole.at(-1) || f; const x = a.inn + a.out, y = z.inn + z.out; view('end'); hills(a, z);
  say(done >= TOTAL - 1 ? '열두 줄이 고요해졌어요' : '여기까지 쉬었습니다', y - x > .25 ? `숨이 <span class="num">${secs(x)}</span>초에서 <b><span class="num">${secs(y)}</span>초</b>로 길어졌습니다` : `<b><span class="num">${secs(y)}</span>초</b> 숨을 고르게 이어 갔습니다`); if (sound?.on) ring(0, .34, { sway: 40 });
}
function hills(a, z) {
  const el = $('hills'), w = el.clientWidth || 320, h = el.clientHeight || 96, base = h - 1.5, scale = (w - 2) / Math.max(z.inn + z.out, a.inn + a.out); const path = (b, top) => { let d = `M1 ${base}`; for (const [t0, len, u] of [[0, b.inn, 1], [b.inn, b.out, 0]]) for (let i = 1; i <= 36; i += 1) { const k = i / 36, v = .5 - .5 * Math.cos(Math.PI * k); d += `L${(1 + (t0 + len * k) * scale).toFixed(1)} ${(base - (u ? v : 1 - v) * (h - 4) * top).toFixed(1)}`; } return d; };
  el.setAttribute('viewBox', `0 0 ${w} ${h}`); el.innerHTML = `<path class="a" pathLength="1" d="${path(a, .62)}"/><path class="z" pathLength="1" d="${path(z, 1)}"/>`; $('h0').style.left = `${((a.inn + a.out) * scale).toFixed(0)}px`; $('h0').hidden = z.inn + z.out - a.inn - a.out < 1.6;
}
async function wake() { if (!sound) { try { sound = new Sound(lent()); sound.setNotes(SCENES[S.scene].notes); sound.mute(S.muted); } catch { return; } } if (!sound.on) await rouse(sound); }

// ── 손끝 ──
function point(e) {
  const now = performance.now() / 1000, x = e.clientX, y = e.clientY; const fresh = !finger.seen; if (fresh) { finger.x = x; finger.y = y; finger.vx = finger.vy = 0; } const dt = Math.max(.004, now - (finger.at || now - .016)), a = near(dt, .045);
  finger.vx = mix(finger.vx, (x - finger.x) / dt, a); finger.vy = mix(finger.vy, (y - finger.y) / dt, a); const from = finger.p; finger.x = x; finger.y = y; finger.at = now; finger.seen += 1; finger.over = true; finger.p = engine.at(x, y); if (!fresh && finger.down) strum(...from, ...finger.p, Math.min(.05, dt), Math.hypot(finger.vx, finger.vy));
}
function wire() {
  const other = (e) => finger.down && e.pointerId !== finger.id; // 먼저 닿은 손가락 하나만 따른다
  canvas.addEventListener('pointerdown', (e) => { if (other(e)) return; finger.id = e.pointerId; try { canvas.setPointerCapture(e.pointerId); } catch { /* 이미 놓인 손가락 */ } finger.seen = 0; finger.touch = e.pointerType === 'touch'; point(e); finger.from = [e.clientX, e.clientY, performance.now() / 1000]; finger.down = true; if (!finger.touch) wake(); if (press()) buzz(5); });
  const off = (e) => { if (!finger.down || other(e)) return; finger.down = false; const held = line.some((L) => L.dir); if (finger.touch) finger.over = false; if (S.view === 'learn' && finger.touch) meter.lift(S.t); finger.vx = finger.vy = 0; if (e.type === 'pointercancel') { line.forEach((L) => { L.dir = 0; L.d = 0; }); return; } if (tapped()) peek(); wake().then(() => { S.deaf = sound?.on ? 0 : (S.deaf || 0) + 1; if (held) release(); }); }; canvas.addEventListener('click', wake); canvas.addEventListener('pointerup', off); canvas.addEventListener('pointercancel', off);
  canvas.addEventListener('pointermove', (e) => { if (other(e)) return; const all = e.getCoalescedEvents?.() || []; for (const v of all.length ? all : [e]) point(v); }); canvas.addEventListener('pointerleave', (e) => { if (other(e)) return; finger.over = false; finger.seen = 0; });
  $('stop').onclick = finish; $('home').onclick = home; $('again').onclick = () => { const n = natural; view('learn'); wake(); lead(n.n ? n : undefined); }; $('begin').onclick = () => { wake(); if (S.view === 'home') { learn(); lead(); } };
  $('mute').onclick = () => { S.muted = !S.muted; ear.mute(S.muted); wake().then(() => sound?.mute(S.muted)); };
  const group = (el, pick, n, now) => { el.addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { wake().then(() => pick([...el.children].indexOf(b))); buzz(8); } }); el.addEventListener('keydown', (e) => { const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key]; if (!d) return; e.preventDefault(); const i = (now() + d + n) % n; pick(i); el.children[i].focus(); }); };
  group($('tunes'), tune, 4, () => S.scene); group($('len'), (i) => { TOTAL = LENGTHS[i]; label(); }, 3, () => Math.max(0, LENGTHS.indexOf(TOTAL)));
  addEventListener('keydown', (e) => { if (e.key === 'Escape') finish(); if (e.key === 'Tab' && S.view === 'lead') { if (S.t >= S.awake) { e.preventDefault(); setTimeout(() => $('stop').focus(), 80); } S.awake = S.t + 6; root.classList.add('awake'); } if (e.key === ' ' && e.target === root) { e.preventDefault(); $('begin').click(); } }); let rt; addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(fit, 160); });
}
async function fit() { const name = measure(); if (engine.name !== name) await engine.load('./art/', name); engine.resize(W, H, DPR()); S.cam = place(S.view); engine.put(...S.cam); if (S.view === 'end') home(); }

// ── 보이지 않는 손 ── 들숨은 가장 낮은 줄에서 시작해 올라가고, 날숨은 가장 높은 줄에서 시작해 내려온다. 숨이 갈리는 순간이 늘 한 음으로 들린다
function deal(rising, n) { if (rising) S.top = topOf(n); S.queue = phrase(rising, n, S.top ?? 11); const now = new Set(S.queue.map((p) => p.k)); if (rising) now.add(S.top); line.forEach((L, i) => { L.use = S.view !== 'lead' || now.has(11 - i); }); }
function guide(amount, rising, vel, last) { const go = rising ? amount : 1 - amount; while (S.queue.length && go >= S.queue[0].at) { const p = S.queue.shift(); if (S.t - line[11 - p.k].user < .7) continue; ring(p.k, vel * p.vel, { sway: last ? p.sway : 0, slide: last && p.slide, soft: true }); } }

// ── 한 걸음 ──
function step(dt) {
  S.t += dt; const t = S.t; S.rise = Math.min(1, S.rise + dt / 2.6); if (performance.now() / 1000 - finger.at > .05) { const f = Math.exp(-dt / .05); finger.vx *= f; finger.vy *= f; }
  const live = finger.seen > 1 && finger.down; let want = S.breath, tau = .12; S.dim = mix(S.dim, { home: .20, learn: .26, lead: mix(.17, .10, S.calm), end: .13 }[S.view], near(dt, .8));
  if (S.view === 'home' || S.view === 'end') {
    const T = S.view === 'home' ? 6.6 : 9.5, c = ((t - S.since) / T) % 1, inn = .46, turn = Math.floor((t - S.since) / T); S.rising = c < inn; const u = S.rising ? c / inn : (c - inn) / (1 - inn); const e = .5 - .5 * Math.cos(Math.PI * u); want = S.rising ? e : 1 - e;
    if (S.view === 'home' && t - S.since > .9 && !live) { const key = `${turn}${S.rising}`; if (S.turn !== key) { S.turn = key; deal(S.rising, 7); } guide(want, S.rising, .20); }
  }
  if (S.view === 'learn') {
    if (live) { const turned = meter.move(finger.y, t); if (turned) { S.rising = turned > 0; say(turned > 0 ? '들이쉬며|쓸어 올려요' : '내쉬며|쓸어 내려요', hint(), 0, true); } if (Math.hypot(finger.vx, finger.vy) > 14) S.going = t; const a = engine.to(0, engine.y(11, 0))[1], b = engine.to(0, engine.y(0, 0))[1]; want = clamp((a - finger.y) / (a - b)); tau = .16; } else { want = S.breath * .6; tau = 1; }
    const n = meter.read().n; if (n >= 2 || t - S.going > (n ? 3 : 4.6)) lead();
  }
  if (S.view === 'lead') {
    const u = t - S.start, b = at(course, clamp(u, 0, TOTAL)); want = u < 0 ? S.breath * .97 : b.amount; tau = u < .8 ? .2 : .05; S.rising = b.rising; S.b = b; const far = clamp(u / TOTAL); S.calm = far;
    if (u >= 0) { const key = `${b.i}${b.rising}`; if (key !== S.phase) { S.phase = key; deal(b.rising, Math.round(mix(12, 4, smooth(clamp((far - .06) / .8))))); if (finger.down) buzz(b.rising ? 16 : [9, 70, 9]); if (b.i === 3 && b.rising && hear()) { say('이제 눈을 감아도 됩니다', '올라가면 들이쉬고 내려오면 내쉽니다', 6000); S.hold = t + 6; } else cue(); } guide(b.amount, b.rising, mix(.36, .24, far), true); }
    const go = Math.abs(finger.vy) > 22 && live; S.sync = mix(S.sync, go ? ((finger.vy < 0) === b.rising ? 1 : 0) : .4, near(dt, go ? .9 : 1.6)); const l = Math.max(0, Math.ceil(TOTAL - Math.max(0, u))); if (l !== S.shown) { S.shown = l; $('left').textContent = `${Math.floor(l / 60)}:${String(l % 60).padStart(2, '0')} 남음`; } if (u >= TOTAL) finish();
  } else S.calm = mix(S.calm, S.view === 'end' ? 1 : 0, near(dt, 1));
  S.breath = mix(S.breath, want, near(dt, tau));
  line.forEach((L, i) => { const tau1 = mix(.62, 1.35, i / 11); L.a *= Math.exp(-dt / tau1); if (L.a < .12) L.a = 0; L.two *= Math.exp(-dt / .42); L.glow *= Math.exp(-dt / .85); L.on = mix(L.on, S.view !== 'lead' || L.use || t - L.user < 2 ? 1 : 0, near(dt, 1.1)); }); finger.lit = mix(finger.lit, finger.over && finger.seen > 1 ? (finger.down ? 1 : .35) : 0, near(dt, .12));
}
function draw(real, dt) {
  const t = S.t, L = engine.look, sc = SCENES[S.scene], m = near(dt, .6); tone.light = mix(tone.light, sc.light, m); tone.grade = tone.grade.map((v, i) => mix(v, sc.grade[i], m)); const to = place(S.view), z = STILL ? 1 : near(dt, .9); S.cam = S.cam.map((v, i) => mix(v, to[i], z)); engine.put(...S.cam);
  // 빛은 안족이 늘어선 비스듬한 길을 따라 오르내린다
  const f = (1 - S.breath) * 11, i0 = Math.min(10, Math.floor(f)), k = f - i0, bx = mix(engine.d.bridge[i0], engine.d.bridge[i0 + 1], k), w = engine.size[0]; const ly = mix(engine.y(i0, bx), engine.y(i0 + 1, bx), k); L.lamp = [bx + w * .06, ly, phone ? 330 : 400, (.95 - .25 * S.calm) * smooth(S.rise)]; L.tip = [...finger.p, phone ? 110 : 120, finger.lit * .85];
  L.grade = tone.grade; L.light = tone.light * smooth(S.rise) * (S.view === 'end' ? .9 : 1); L.dim = S.dim;
  // 창밖의 가지는 숨이 깊을수록 크게 흔들리고, 들이쉬면 창빛이 차오른다
  const g = STILL ? 0 : (.45 + .55 * S.breath) * (phone ? 9 : 11); L.wind = [g * (Math.sin(t * .47) * .7 + Math.sin(t * 1.13 + 1.4) * .3), g * .62 * (Math.sin(t * .39 + 2) * .7 + Math.sin(t * .97) * .3)]; L.sun = mix(.05, .75, S.breath) * (1 - .5 * S.calm); L.quiet = phone ? [H < 740 ? 128 : 172, S.view === 'home' ? 140 : 96, 9999, .46] : [H < 560 ? 110 : S.view === 'home' ? 200 : 240, 110, W * .46, .52];
  line.forEach((v, i) => { const beat = v.a * (.93 + .07 * Math.sin(t * 21 + v.seed)); engine.vib[i * 4] = beat * v.r * 1.3; engine.vib[i * 4 + 1] = beat * v.l; engine.vib[i * 4 + 2] = v.two; engine.vib[i * 4 + 3] = v.on; engine.held[i * 4] = v.x; engine.held[i * 4 + 1] = v.dir ? v.d : 0; engine.body[i * 4 + 2] = v.glow; });
  root.classList.toggle('awake', t < S.awake); if (sound?.on) { sound.rub(finger.down ? Math.hypot(finger.vx, finger.vy) : 0); sound.breath({ amount: S.breath, pad: S.view === 'lead' ? 1 : S.view === 'learn' ? .6 : S.view === 'end' ? Math.max(0, 1 - (t - S.since) / 9) : .2 }); }
  const title = $('say').children[0]; if (S.view === 'learn' || S.view === 'lead') { const now = S.view === 'lead' && S.b ? S.b.k : S.rising ? S.breath : 1 - S.breath; if (!wave(title, now, S.rising)) swell(title, S.breath, 420, 680); } else if (S.view === 'home') swell(title, S.breath, 420, 680); else swell(title, 1, 680, 680); ear.draw(dt, sound, S.muted); engine.render(real);
}
let before = 0, count = 0;
function frame(ms) {
  const real = ms / 1000, gap = real - before; before = real; const dt = clamp(gap, .001, .05); for (let i = 0; i < FAST; i += 1) step(dt); draw(real, dt);
  if (FAST === 1 && pace.tick(gap)) { engine.resize(W, H, DPR()); engine.render(real); } count += 1; window.ready = count; if (count === 5 && inside) parent.postMessage('calm-ready', '*'); requestAnimationFrame(frame);
}
async function begin() {
  const name = measure(); engine = await new Strings(canvas).load('./art/', name); engine.resize(W, H, DPR()); S.cam = place('home'); engine.put(...S.cam); tone.grade = [...SCENES[S.scene].grade]; $('tunes').innerHTML = SCENES.map((s, i) => `<button type="button" role="radio" data-i="${i}">${s.name}</button>`).join('');
  await document.fonts.load('750 34px "SUIT Variable"', '줄').catch(() => {}); home(); wire(); if (lent()) wake().then(() => arrive(sound)); setTimeout(() => prepare(SCENES[S.scene].notes), 900); requestAnimationFrame((t) => { before = t / 1000; requestAnimationFrame(frame); });
  window.calm = { S, finger, line, engine, ring, lead: (p) => { if (S.view === 'home') learn(); lead(p ? { n: 2, period: p, share: .46 } : undefined); }, finish, home, wake, get course() { return course; }, get sound() { return sound; }, get natural() { return natural; }, get quality() { return pace.quality; }, get gap() { return pace.slow; } };
}
begin().then(() => keep(canvas, () => say('그림이 멈췄습니다', '새로 고치면 다시 이어집니다')), (e) => { if (again()) return; window.failed = String(e.message); if (inside) parent.postMessage('calm-ready', '*'); root.dataset.view = 'home'; say('줄을 불러오지 못했습니다', '새로 고치거나 다른 브라우저로 열어 주세요'); console.error(e); });
