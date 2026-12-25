// 자는 노야. 잠든 고양이의 벨벳 등을 숨에 맞춰 쓰다듬는다. 손이 느려질수록 노야의 숨도 내 숨도 깊어진다.
import { Noya, PLATES } from './noya.mjs';
import { Sound, prepare } from './sound.mjs';
import { SCENES, sceneNow, plan, at, Meter } from './breath.mjs';
import { swell, lines, wave, Ear, Pace, lent, rouse, arrive, again, keep, TAP } from '../lib/alive.mjs';

const $ = (id) => document.getElementById(id); const root = document.body; const inside = parent !== self, q = new URLSearchParams(location.search || (inside ? location.hash.slice(1) : ''));
const FAST = Math.max(1, +(q.get('fast') || 1)); const STILL = matchMedia('(prefers-reduced-motion: reduce)').matches; const canvas = $('noya');
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)); const mix = (a, b, t) => a + (b - a) * t; const smooth = (x) => { x = clamp(x); return x * x * (3 - 2 * x); }; const near = (dt, tau) => 1 - Math.exp(-dt / tau);
const LENGTHS = [60, 180, 300]; let TOTAL = +(q.get('t') || 180); let W, H, phone, P, engine, sound = null, meter = new Meter(), course = null, natural = { n: 0 }; const pace = new Pace(q);
const S = { view: 'home', scene: sceneNow(), t: 0, since: 0, rise: inside ? 1 : 0, dim: 1, breath: .2, follow: .2, rising: true, flow: .5, awake: 0, sync: 0, startle: 0, purr: 0, mine: 0, cam: null, rush: 0, muted: false, hold: 0, b: null };
if (SCENES.some((x) => x.id === q.get('s'))) S.scene = SCENES.findIndex((x) => x.id === q.get('s'));
const tone = { light: 0, grade: [1, 1, 1], tint: [1, 1, 1] };
const finger = { down: false, over: false, x: 0, y: 0, vx: 0, vy: 0, dent: 0, dv: 0, at: 0, seen: 0, body: false, p: [0, 0], last: null, tick: 0 };
const ear = new Ear($('mute'), { waves: 3, rate: 2.2, gain: 8 }); const palm = { last: null, x: 0, y: 0, on: 0, speed: 0, from: null }; const ears = { L: { a: 0, v: 0 }, R: { a: 0, v: 0 } }, nod = { x: 0, y: 0, vx: 0, vy: 0 }, skin = { x: 0, y: 0, vx: 0, vy: 0 }; let twitch = 5;

// ── 자리 ──
function measure() { W = innerWidth; H = innerHeight; phone = W / H < .8; return phone ? 'ph' : 'pc'; }
// 화면마다 노야를 놓는 자리. 고르는 화면에서는 글과 단추에 자리를 내주고, 숨 쉬는 동안에는 한 걸음 다가간다
function place(view) {
  const [w] = P.size, tall = P.floor - P.ridge; const safe = parseFloat(getComputedStyle(root).getPropertyValue('--sb')) || 0;
  if (phone) {
    const short = H < 740; const [top, bottom] = view === 'home' ? (short ? [122, 156] : [186, 184]) : view === 'end' ? (short ? [226, 92] : [292, 112]) : (short ? [70, 40] : [150, 78]);
    const s = Math.min(W / w * (view === 'home' || view === 'end' ? 1 : 1.1), (H - top - bottom - safe) / tall); return [Math.max(W - w * s, 24 - P.left * s), H - bottom - safe - P.floor * s, s];
  }
  const s = Math.min(W / w, H * .84 / tall) * (view === 'learn' || view === 'lead' ? 1.05 : 1); return [W - w * s, H * (view === 'learn' || view === 'lead' ? .985 : .955) - P.floor * s, s];
}
const DPR = () => Math.max(1, Math.min(phone ? 2.4 : 2, devicePixelRatio || 1) * pace.quality);

// ── 글 ──
function say(big, small = '', ms = 0, quick = false) {
  const el = $('say'), key = `${big}|${small}`; clearTimeout(say.off); clearTimeout(say.on); if (!big) { el.classList.remove('on'); say.now = ''; return; }
  if (say.now !== key) { const had = el.classList.contains('on'); el.classList.toggle('quick', quick); el.classList.remove('on'); say.now = key; say.on = setTimeout(() => { el.children[0].innerHTML = lines(big); el.children[1].innerHTML = small; el.classList.add('on'); }, had ? (quick ? 150 : 300) : 20); } if (ms) say.off = setTimeout(() => say(''), ms / FAST);
}
const view = (v) => { S.view = v; S.since = S.t; root.dataset.view = v; }; const secs = (x) => x.toFixed(1);
function label() {
  const s = SCENES[S.scene]; $('name').textContent = s.name; $('when').textContent = s.when;
  for (const b of $('lights').children) { const on = +b.dataset.i === S.scene; b.setAttribute('aria-checked', String(on)); b.tabIndex = on ? 0 : -1; } for (const b of $('len').children) { const on = +b.dataset.s === TOTAL; b.setAttribute('aria-checked', String(on)); b.tabIndex = on ? 0 : -1; }
}
function dress(i) { S.scene = i; label(); sound?.setChord(SCENES[i].chord); }

// ── 흐름 ──
// 숨을 이끄는 글. 처음 세 숨은 글이 함께 이끌고 물러난다. 소리를 껐거나 방금 화면을 톡 건드렸으면 다시 나온다
const hear = () => Boolean(sound?.on && !S.muted), hint = (t = '') => (S.deaf > 0 && S.deaf < 6 && !S.muted && !sound?.on ? TAP : t); // 몇 번 이끌어도 안 열리면 더 조르지 않는다
function cue() { const b = S.b; if (S.view !== 'lead' || !b || S.t < S.hold) return; if (b.i < 3 || !hear() || S.t < S.awake) say(b.rising ? '들이쉬며|쓸어 올려요' : '내쉬며|쓸어 내려요', hint(b.i === 3 && !hear() ? '소리를 켜면 눈을 감고도 따라올 수 있어요' : ''), 0, true); else say(''); }
// 짧게 톡 건드린 때만 남은 시간과 그만하기를 보인다. 숨에 맞춰 만지는 동안에는 화면이 조용하다
const tapped = () => performance.now() / 1000 - finger.from[2] < .3 && Math.hypot(finger.x - finger.from[0], finger.y - finger.from[1]) < 10;
function peek() { if (S.view !== 'lead') return; S.awake = S.t < S.awake ? S.t : S.t + 4.5; cue(); }
function home() {
  view('home'); course = null; meter = new Meter(); natural = { n: 0 }; S.sync = 0; palm.last = null; say('노야가 자고 있어요', '등을 천천히 쓸어 보세요'); label();
}
function learn() { if (S.view !== 'home' && S.view !== 'end') return; view('learn'); meter = new Meter(); S.going = S.t; S.asked = 0; say('들이쉬며|쓸어 올려요'); }
function lead(known) {
  if (S.view === 'lead') return; const r = known || meter.read(); natural = r.n ? r : { n: 0, period: 4.6, share: .45 }; course = plan(SCENES[S.scene], natural.period, natural.share, TOTAL); view('lead'); S.start = S.t + (S.rising ? .2 : .9); S.phase = ''; palm.last = null; S.b = null; S.hold = S.t + 4.6; S.awake = S.t + 6.5;
  if (natural.n) say(`지금 숨은 <span class="num">${secs(natural.period)}</span>초`, '노야와 함께 조금씩 늘려 볼게요', 4600); else say('빛을 따라 쉬어 보세요', '노야의 숨이 조금씩 길어집니다', 4600);
}
function finish() {
  if (S.view !== 'lead') return; const done = clamp(S.t - S.start, 0, TOTAL); if (done < course.first * .9) { home(); return; }
  const whole = course.list.filter((b) => b.at + b.inn + b.out <= done + .3); const f = course.list[0], a = natural.n ? { inn: natural.period * natural.share, out: natural.period * (1 - natural.share) } : f, z = whole.at(-1) || f; const x = a.inn + a.out, y = z.inn + z.out; view('end'); hills(a, z);
  say(done >= TOTAL - 1 ? '노야가 깊이 잠들었어요' : '노야는 계속 자고 있어요', y - x > .25 ? `숨이 <span class="num">${secs(x)}</span>초에서 <b><span class="num">${secs(y)}</span>초</b>로 길어졌습니다` : `<b><span class="num">${secs(y)}</span>초</b> 숨을 고르게 이어 갔습니다`); if (sound?.on) [0, .7, 1.5].forEach((d, i) => sound.note(sound.chord[3 - i], .10 - i * .02, d));
}
// 처음 숨과 마지막 숨을 같은 시간 축에 언덕으로 겹쳐 그린다. 넓을수록 길게 쉰 숨이다
function hills(a, z) {
  const el = $('hills'), w = el.clientWidth || 320, h = el.clientHeight || 96, base = h - 1.5, scale = (w - 2) / Math.max(z.inn + z.out, a.inn + a.out); const line = (b, top) => { let d = `M1 ${base}`; for (const [t0, len, up] of [[0, b.inn, 1], [b.inn, b.out, 0]]) for (let i = 1; i <= 36; i += 1) { const k = i / 36, v = .5 - .5 * Math.cos(Math.PI * k); d += `L${(1 + (t0 + len * k) * scale).toFixed(1)} ${(base - (up ? v : 1 - v) * (h - 4) * top).toFixed(1)}`; } return d; };
  el.setAttribute('viewBox', `0 0 ${w} ${h}`); el.innerHTML = `<path class="a" pathLength="1" d="${line(a, .62)}"/><path class="z" pathLength="1" d="${line(z, 1)}"/>`; $('h0').style.left = `${((a.inn + a.out) * scale).toFixed(0)}px`; const same = z.inn + z.out - a.inn - a.out < 1.6; $('h0').hidden = same;
}

// ── 손끝 ──
const buzz = (ms) => { try { navigator.vibrate?.(ms); } catch { /* 떨림이 없는 기기 */ } };
async function wake() { if (!sound) { try { sound = new Sound(lent()); sound.setChord(SCENES[S.scene].chord); sound.mute(S.muted); } catch { return; } } if (!sound.on) await rouse(sound); }
const flick = (e, v) => { ears[e].v += v; };
function point(e) {
  const now = performance.now() / 1000, x = e.clientX, y = e.clientY; if (!finger.seen) { finger.x = x; finger.y = y; finger.vx = finger.vy = 0; finger.last = null; } const dt = Math.max(.004, now - (finger.at || now - .016)); const a = near(dt, .045);
  finger.vx = mix(finger.vx, (x - finger.x) / dt, a); finger.vy = mix(finger.vy, (y - finger.y) / dt, a); finger.x = x; finger.y = y; finger.at = now; finger.seen += 1; finger.over = true;
}
function locate() { if (!S.cam) return; finger.p = engine.rest(...engine.at(finger.x, finger.y)); const w = engine.what(...finger.p); const was = finger.ear; finger.body = w.body; finger.who = w.who; finger.ear = w.earL ? 'L' : w.earR ? 'R' : ''; if (finger.ear && finger.ear !== was && finger.over) flick(finger.ear, finger.ear === 'L' ? -3.4 : 3.2); canvas.classList.toggle('touching', w.body); }
function wire() {
  const other = (e) => finger.down && e.pointerId !== finger.id; // 먼저 닿은 손가락 하나만 따른다
  canvas.addEventListener('pointerdown', (e) => {
    if (other(e)) return; finger.id = e.pointerId;
    try { canvas.setPointerCapture(e.pointerId); } catch { /* 이미 놓인 손가락 */ } finger.seen = 0; point(e); finger.down = true; finger.touch = e.pointerType === 'touch'; finger.from = [e.clientX, e.clientY, performance.now() / 1000]; locate(); if (e.pointerType !== 'touch') wake().then(() => finger.body && sound?.touch(.26)); else if (sound?.on && finger.body) sound.touch(.26);
    if (finger.body) { buzz(12); flick(Math.random() < .5 ? 'L' : 'R', 2.2); if (S.view === 'home') learn(); }
  });
  const up = (e) => { if (!finger.down || other(e)) return; finger.down = false; finger.vx = finger.vy = 0; if (e.pointerType === 'touch') { finger.over = false; finger.last = null; } if (S.view === 'learn' && finger.touch) { meter.lift(S.t); S.rising = false; } const quiet = !sound?.on; wake().then(() => { S.deaf = sound?.on ? 0 : (S.deaf || 0) + 1; if (quiet && sound?.on && S.view === 'learn' && S.asked) { say('노야가 고르릉거려요', '이어서 쓸어 주세요'); S.asked = 0; S.going = S.t + 1.6; } }); if (e.type === 'pointerup' && tapped()) peek(); }; canvas.addEventListener('click', wake); canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
  canvas.addEventListener('pointermove', (e) => { if (other(e)) return; const all = e.getCoalescedEvents?.() || []; for (const v of all.length ? all : [e]) point(v); locate(); }); canvas.addEventListener('pointerleave', (e) => { if (other(e)) return; finger.over = false; finger.seen = 0; finger.last = null; });
  $('stop').onclick = finish; $('home').onclick = home; $('again').onclick = () => { const n = natural; view('learn'); wake(); lead(n.n ? n : undefined); }; $('begin').onclick = () => { wake(); if (S.view === 'home') { learn(); lead(); } };
  $('mute').onclick = () => { S.muted = !S.muted; ear.mute(S.muted); wake().then(() => sound?.mute(S.muted)); };
  const group = (el, pick, n, now) => { el.addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { pick([...el.children].indexOf(b)); buzz(8); } }); el.addEventListener('keydown', (e) => { const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key]; if (!d) return; e.preventDefault(); const i = (now() + d + n) % n; pick(i); el.children[i].focus(); }); };
  group($('lights'), dress, 4, () => S.scene); group($('len'), (i) => { TOTAL = LENGTHS[i]; label(); }, 3, () => Math.max(0, LENGTHS.indexOf(TOTAL)));
  addEventListener('keydown', (e) => { if (e.key === 'Escape') finish(); if (e.key === 'Tab' && S.view === 'lead') { if (S.t >= S.awake) { e.preventDefault(); setTimeout(() => $('stop').focus(), 80); } S.awake = S.t + 6; root.classList.add('awake'); } if (e.key === ' ' && e.target === root) { e.preventDefault(); $('begin').click(); } });
  let rt; addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(fit, 160); });
}
async function fit() { const name = measure(); if (engine.name !== name) { P = PLATES[name]; await engine.load('./art/', name); } P = PLATES[name]; engine.resize(W, H, DPR()); S.cam = place(S.view); engine.put(...S.cam); palm.last = null; finger.last = null; if (S.view === 'end') home(); }

// ── 보이지 않는 손 ── 숨의 찬 정도 k(0~1)를 따라 옆구리에서 등으로 오르내린다. 네 손가락 폭의 부드러운 손바닥이다.
// 숨 한 번 동안은 오르내리는 길이 같고 내려올 때 조금 넓게 덮는다. 길이 어긋나면 덜 덮인 가장자리가 긁힌 줄처럼 남는다
const path = (k) => { const [a, b, c] = P.hand, u = 1 - k; return [u * u * a[0] + 2 * u * k * b[0] + k * k * c[0], u * u * a[1] + 2 * u * k * b[1] + k * k * c[1]]; };
function sweep(k, dt, power) {
  const p = path(k), a = path(clamp(k - .01, -.02, 1)), b = path(clamp(k + .01, 0, 1.02)); const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, tx = (b[0] - a[0]) / l, ty = (b[1] - a[1]) / l, R = P.finger * 1.9; if (k < .04 || !palm.last) palm.beat = S.t; const beat = palm.beat, wide = S.rising ? 1 : 1.16;
  const sway = Math.sin(beat * .37) * R * .5; const now = [-1.5, -.5, .5, 1.5].map((f, j) => { const o = f * R * 1.02 + sway + Math.sin(k * 5.2 + j * 1.9 + beat * .21) * R * .20, led = [.05, .70, .52, -.25][j] * R; return [p[0] - ty * o + tx * led, p[1] + tx * o + ty * led]; }); palm.speed = palm.last ? Math.hypot(p[0] - palm.x, p[1] - palm.y) / dt * S.cam[2] : 0;
  const mid = now[1].map((v, i) => (v + now[2][i]) / 2); now.push(mid);
  // 손바닥 전체가 넓고 옅게 닿은 위에 손가락 넷이 조금 더 깊게 지나간다. 가장자리는 바탕이 번져서 잘린 띠로 보이지 않는다
  if (palm.last && power > .03) for (const [j, r, v] of [[4, 3.5, .30], [4, 2.7, .30], [0, 1.2, .26], [3, 1.24, .24], [1, 1.12, .52], [2, 1.08, .50]]) engine.stroke(...palm.last[j], ...now[j], R * r * wide, { seed: j * 7.3 + r, strength: v * power }); palm.last = now; [palm.x, palm.y] = p;
}

// 손끝은 한가운데가 깊고 가장자리로 갈수록 옅게 닿는다. 그래야 자국이 띠처럼 잘리지 않는다
const pat = (a, b, r, k, who) => { for (const [w, v] of who === 2 ? [[1.5, .30], [1.05, .42], [.66, .50]] : [[1.46, .34], [1.02, .56], [.62, .74]]) engine.stroke(...a, ...b, r * w, { strength: v * k, seed: 104.4 + w * 3, who }); };

// ── 한 걸음 ── 빠른 확인에서는 한 장에 여러 걸음을 간다
function step(dt) {
  S.t += dt; const t = S.t; S.rise = Math.min(1, S.rise + dt / 3); const idle = performance.now() / 1000 - finger.at; if (idle > .05) { const f = Math.exp(-dt / .05); finger.vx *= f; finger.vy *= f; }
  const live = finger.seen > 1 && (finger.down || (finger.over && !phone)); const on = live && finger.body; const speed = Math.hypot(finger.vx, finger.vy);
  // 눌림: 탄력 있게 들어가고 놓으면 살짝 되튄다
  const press = on ? (finger.down ? 1 : .32) : 0; finger.dv += ((press - finger.dent) * 210 - finger.dv * 15) * dt; finger.dent += finger.dv * dt;
  let want, tau = .10, hand = 0, k = 0, level = 0;
  if (S.view === 'home' || S.view === 'end') {
    const T = S.view === 'home' ? 5.6 : 8.4, c = ((t - S.since) / T) % 1, inn = .44; S.rising = c < inn; const u = S.rising ? c / inn : (c - inn) / (1 - inn); want = .5 - .5 * Math.cos(Math.PI * u); if (!S.rising) want = 1 - want; k = want; want *= S.view === 'home' ? .74 : .62; S.flow = Math.sin(Math.PI * u) ** .42; tau = .14;
    // 고르는 화면에서는 보이지 않는 손이 숨 한 번 걸러 한 번씩 쓰다듬어 보인다
    if (S.view === 'home') { const n = Math.floor((t - S.since) / T); hand = !live && n % 2 === 0 && t - S.since > 1.2 ? .7 : 0; } level = S.view === 'end' ? Math.max(.16, 1 - (t - S.since) / 7) : on ? .5 : 0;
  }
  if (S.view === 'learn') {
    const [, y0] = engine.to(...path(0)), [, y1] = engine.to(...path(1)); if (live) { const turned = meter.move(finger.y, t); if (turned) { S.rising = turned > 0; if (!S.asked) say(turned > 0 ? '들이쉬며|쓸어 올려요' : '내쉬며|쓸어 내려요', '', 0, true); }
      // 주소로 바로 들어온 휴대폰은 톡 건드려야 소리를 낼 수 있다. 그 순간을 노야가 대답하는 순간으로 쓴다
      if (finger.touch && finger.down && !S.muted && !S.asked && !sound?.on && t - S.since > 2.2) { S.asked = 1; say('손을 떼고 톡 건드려 보세요', '노야가 대답할 거예요'); } if (speed > 14) S.going = t; want = clamp((y0 + 14 - finger.y) / (y0 - y1)); tau = .17; } else { want = S.breath * .5; tau = .9; }
    S.flow = mix(S.flow, live ? clamp(Math.abs(finger.vy) / 90) ** .5 : .66, near(dt, live ? .12 : .4)); level = .85; const n = meter.read().n; if ((n >= 2 && !S.asked) || t - S.going > (n ? 3 : 4.2)) lead();
  }
  if (S.view === 'lead') {
    const u = t - S.start, b = at(course, clamp(u, 0, TOTAL)); want = u < 0 ? S.breath * .97 : b.amount; k = b.amount; tau = u < .8 ? .22 : .06; hand = u > 0 ? smooth(u / 1.2) : 0; S.flow = b.flow; S.rising = b.rising; S.b = b; level = 1;
    const phase = `${b.i}${b.rising}`; if (u >= 0 && phase !== S.phase) { S.phase = phase; if (sound?.on) sound.note(sound.chord[b.rising ? 2 : 1], .045); if (finger.down) buzz(b.rising ? 16 : [9, 70, 9]); if (b.i === 3 && b.rising && hear()) { say('이제 눈을 감아도 됩니다', '고르릉 소리가 숨을 알려 드려요', 6000); S.hold = t + 6; } else cue(); }
    const go = Math.abs(finger.vy) > 22 && on; S.sync = mix(S.sync, go ? ((finger.vy < 0) === b.rising ? 1 : 0) : .4, near(dt, go ? .9 : 1.6)); const l = Math.max(0, Math.ceil(TOTAL - Math.max(0, u))); if (l !== S.shown) { S.shown = l; $('left').textContent = `${Math.floor(l / 60)}:${String(l % 60).padStart(2, '0')} 남음`; } if (u >= TOTAL) finish();
  }
  // 너무 빠르면 귀를 쫑긋하고 고르릉을 멈칫한다
  S.rush = on && speed > (phone ? 1500 : 2300) ? S.rush + dt : Math.max(0, S.rush - dt * 2); if (S.rush > .28) { S.rush = -1.2; S.startle = 1; flick('L', -4.2); flick('R', 4.2); if (S.view !== 'end') say('조금 더 천천히', '', 2000); } S.startle = Math.max(0, S.startle - dt / 2.2);
  S.breath = mix(S.breath, want, near(dt, tau)); S.follow = mix(S.follow, S.breath, near(dt, .36)); S.purr = mix(S.purr, level * (1 - .8 * S.startle), near(dt, .5));
  // 잠든 고양이의 귀는 가끔 혼자 움찔한다
  if (t > twitch && !STILL) { const e = Math.random() < .5 ? 'L' : 'R', s = e === 'L' ? -1 : 1; flick(e, 2.4 * s); setTimeout(() => flick(e, 1.7 * s), 150 / FAST); twitch = t + 6 + Math.random() * 7; } for (const e of [ears.L, ears.R]) { e.v += (-250 * e.a - 13 * e.v) * dt; e.a += e.v * dt; }
  // 얼굴을 쓰다듬으면 손이 있는 쪽으로 머리를 기대고, 쓸리는 쪽으로 살짝 딸려 온다
  { const lean = on && finger.who === 2 ? (finger.down ? 1 : .4) : 0, z = S.cam[2], x = clamp((finger.p[0] - P.brow[0]) * .06 + finger.vx / z * .008, -14, 14) * lean, y = clamp((finger.p[1] - P.brow[1]) * .05 + finger.vy / z * .010, -15, 11) * lean; nod.vx += ((x - nod.x) * 42 - nod.vx * 10) * dt; nod.vy += ((y - nod.y) * 42 - nod.vy * 10) * dt; nod.x += nod.vx * dt; nod.y += nod.vy * dt; }
  // 짧은 털 아래의 살이 손끝에 조금 딸려 왔다가 놓으면 되돌아간다
  { const pull = on && finger.down && finger.who !== 2 ? 1 : 0, z = S.cam[2], x = clamp(finger.vx / z * .020, -11, 11) * pull, y = clamp(finger.vy / z * .020, -11, 11) * pull; skin.vx += ((x - skin.x) * 150 - skin.vx * 15) * dt; skin.vy += ((y - skin.y) * 150 - skin.vy * 15) * dt; skin.x += skin.vx * dt; skin.y += skin.vy * dt; }
  // 보이지 않는 손과 손님의 손. 손님의 손이 닿으면 안내하던 손은 물러나고, 지나온 길은 천천히 되살아난다
  S.mine = mix(S.mine, on && finger.down ? 1 : 0, near(dt, on && finger.down ? .22 : 1.4)); palm.on = mix(palm.on, hand * (1 - .85 * S.mine), near(dt, .35)); if (palm.on > .02) sweep(k, dt, palm.on); else palm.last = null;
  if (live && finger.seen > 1) { const p = finger.p; if (finger.last && finger.body && Math.hypot(p[0] - finger.last[0], p[1] - finger.last[1]) > .4) { pat(finger.last, p, P.finger * (finger.touch ? 3.5 : finger.down ? 2.75 : 2.2), finger.down ? 1 : .62, finger.who); finger.tick += Math.hypot(p[0] - finger.last[0], p[1] - finger.last[1]); if (finger.down && finger.tick > 34) { finger.tick = 0; buzz(4); } } finger.last = finger.body ? [...p] : null; }
}
function draw(real, dt) {
  const t = S.t, L = engine.look, scene = SCENES[S.scene], m = near(dt, .5); tone.light = mix(tone.light, scene.light, m); for (const c of [0, 1, 2]) { tone.grade[c] = mix(tone.grade[c], scene.grade[c], m); tone.tint[c] = mix(tone.tint[c], scene.tint[c], m); }
  const to = place(S.view), z = STILL ? 1 : near(dt, S.view === 'home' ? .55 : .9); S.cam = S.cam.map((v, i) => mix(v, to[i], z)); engine.put(...S.cam);
  L.breath = S.breath; L.follow = S.follow; L.lean = STILL ? [0, 0] : [nod.x, nod.y]; L.drag = STILL ? [0, 0] : [skin.x, skin.y]; L.light = tone.light * smooth(S.rise) * (S.view === 'end' ? .82 : 1); L.grade = tone.grade; L.tint = tone.tint; L.earL = clamp(ears.L.a, -.3, .3) * .46; L.earR = clamp(ears.R.a, -.3, .3) * .46; const w = .35 + .65 * S.sync; L.tip = STILL ? [0, 0] : [Math.sin(t * .62) * 5 * w, Math.sin(t * .83 + 1) * 3.4 * w - 1.5];
  const near0 = finger.dent * (1 + .5 * S.sync); L.press[0] = [...finger.p, P.finger * 3.3, clamp(finger.dent, -.3, 1.25) * .95]; L.lamp[0] = [finger.p[0], finger.p[1] - 10, 120, 1.5 * Math.max(0, near0)]; L.press[1] = [palm.x, palm.y, P.finger * 5, palm.on * .34]; L.lamp[1] = [palm.x, palm.y - 14, 170, palm.on * (.75 + .75 * S.breath)];
  root.classList.toggle('awake', t < S.awake); engine.settle(dt, mix(S.view === 'home' ? 6 : S.view === 'lead' ? 11 : 24, 5.6, S.mine));
  if (sound?.on) { const sp = Math.hypot(finger.vx, finger.vy); sound.hand(0, { speed: finger.body && finger.seen > 1 ? sp * (finger.down ? 1 : .35) : 0, up: clamp(-finger.vy / 260, -1, 1), x: finger.x / W, press: finger.down ? 1 : .5 }); sound.hand(1, { speed: palm.last ? palm.speed * palm.on : 0, up: S.rising ? 1 : -1, x: engine.to(palm.x, palm.y)[0] / W, press: .55 }); sound.breath({ rising: S.rising, amount: S.breath, flow: S.flow, level: S.purr, near: S.view === 'lead' ? S.sync : .4, pad: S.view === 'lead' ? 1 : S.view === 'learn' ? .5 : S.view === 'end' ? Math.max(0, 1 - (t - S.since) / 9) : .15 }); }
  const title = $('say').children[0]; if (S.view === 'learn' || S.view === 'lead') { const now = S.view === 'lead' && S.b ? S.b.k : S.rising ? S.breath : 1 - S.breath; if (!wave(title, now, S.rising)) swell(title, S.breath, 420, 680); } else if (S.view === 'home') swell(title, S.breath / .74, 420, 680); else swell(title, 1, 680, 680); ear.draw(dt, sound, S.muted);
  engine.render(real);
}
let before = 0, count = 0;
function frame(ms) {
  const real = ms / 1000, gap = real - before; before = real; const dt = clamp(gap, .001, .05); for (let i = 0; i < FAST; i += 1) step(dt); draw(real, dt);
  // 기기가 버거우면 그림의 결을 조금 성기게 해서 움직임을 지킨다
  if (FAST === 1 && pace.tick(gap)) { engine.resize(W, H, DPR()); engine.render(real); } count += 1; window.ready = count; if (count === 5 && inside) parent.postMessage('calm-ready', '*'); requestAnimationFrame(frame);
}
// 네 가지 빛을 노야의 등에 실제로 비춰 보고 고르게 한다
function swatches() {
  const w = 104, h = 68, box = phone ? [455, 672, 395] : [900, 172, 470]; engine.resize(w, h, 3); const s = w / box[2]; engine.put(-box[0] * s, -box[1] * s, s); const L = engine.look, c = document.createElement('canvas'); c.width = w * 3; c.height = h * 3; const x = c.getContext('2d'); L.breath = .3;
  $('lights').innerHTML = SCENES.map((v, i) => { Object.assign(L, { light: v.light * 1.5, grade: v.grade, tint: v.tint }); engine.render(0); x.drawImage(canvas, 0, 0); return `<button type="button" role="radio" data-i="${i}" aria-label="${v.name}, ${v.when}" style="background-image:url(${c.toDataURL('image/webp', .9)})"></button>`; }).join('');
}
async function begin() {
  const name = measure(); P = PLATES[name]; engine = await new Noya(canvas).load('./art/', name); swatches(); engine.resize(W, H, DPR()); S.cam = place('home'); engine.put(...S.cam); tone.light = SCENES[S.scene].light; tone.grade = [...SCENES[S.scene].grade]; tone.tint = [...SCENES[S.scene].tint];
  await document.fonts.load('750 34px "SUIT Variable"', '노야').catch(() => {}); home(); wire(); if (lent()) wake().then(() => arrive(sound)); setTimeout(prepare, 1200); requestAnimationFrame((t) => { before = t / 1000; requestAnimationFrame(frame); });
  window.calm = { S, finger, palm, ears, engine, lead: (p) => { if (S.view === 'home') learn(); lead(p ? { n: 2, period: p, share: .46 } : undefined); }, finish, home, wake, get course() { return course; }, get sound() { return sound; }, get natural() { return natural; }, get quality() { return pace.quality; }, get gap() { return pace.slow; } };
}
begin().then(() => keep(canvas, () => say('그림이 멈췄습니다', '새로 고치면 다시 이어집니다')), (e) => { if (again()) return; window.failed = String(e.message); if (inside) parent.postMessage('calm-ready', '*'); root.dataset.view = 'home'; say('노야를 불러오지 못했습니다', '새로 고치거나 다른 브라우저로 열어 주세요'); console.error(e); });
