// 창가의 커튼. 누르고 있는 동안 들이쉬면 바람이 들어와 천이 부풀고, 떼면서 내쉬면 천이 창으로 천천히 물러난다.
import { Cloth } from './cloth.mjs';
import { Sound, prepare } from './sound.mjs';
import { SCENES as BASE, sceneNow, plan, at } from '../noya/breath.mjs';
import { swell, lines, wave, Ear, Pace, lent, rouse, arrive, again, keep, TAP } from '../lib/alive.mjs';

const $ = (id) => document.getElementById(id); const root = document.body; const inside = parent !== self, q = new URLSearchParams(location.search || (inside ? location.hash.slice(1) : '')); const canvas = $('cloth');
const FAST = Math.max(1, +(q.get('fast') || 1)); const STILL = matchMedia('(prefers-reduced-motion: reduce)').matches;
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)); const mix = (a, b, t) => a + (b - a) * t; const smooth = (x) => { x = clamp(x); return x * x * (3 - 2 * x); }; const near = (dt, tau) => 1 - Math.exp(-dt / tau);
// 네 장면은 창밖의 네 때다. bright는 천에 드는 빛, ink는 그림자의 빛깔, sun은 해가 오는 쪽, sharp는 그림자의 흐린 정도
const TIME = {
  reset: { bright: [.825, .862, .900], dim: [.76, .81, .87], lamp: [1.13, 1.12, 1.10], ink: [.60, .66, .72], sun: [.30, -.42, .86], sharp: .62, shade: .85, bell: 587.33, text: '14,31,44' }, focus: { bright: [.925, .928, .935], dim: [.80, .825, .865], lamp: [1.055, 1.045, 1.025], ink: [.44, .47, .52], sun: [.44, -.34, .83], sharp: .06, shade: 1, bell: 659.26, text: '20,23,29' },
  recover: { bright: [.905, .858, .822], dim: [.755, .728, .745], lamp: [1.13, 1.035, .93], ink: [.52, .50, .52], sun: [.66, -.14, .74], sharp: .30, shade: 1.15, bell: 523.25, text: '33,18,11' }, sleep: { bright: [.150, .172, .212], dim: [.62, .64, .70], lamp: [1.95, 1.98, 2.0], ink: [.34, .37, .44], sun: [.50, -.42, .76], sharp: .22, shade: 1.25, bell: 440, dark: true },
};
const SCENES = BASE.map((s) => ({ ...s, ...TIME[s.id] })); const LENGTHS = [60, 180, 300]; let TOTAL = +(q.get('t') || 180); let W, H, phone, engine, sound = null, course = null, natural = { n: 0 }; const pace = new Pace(q);
const S = { view: 'home', scene: sceneNow(), t: 0, since: 0, rise: inside ? 1 : 0, breath: .1, rising: true, flow: .3, awake: 0, muted: false, phase: '', level: 0, drag: 0, hold: 0, b: null }; if (SCENES.some((x) => x.id === q.get('s'))) S.scene = SCENES.findIndex((x) => x.id === q.get('s'));
const KEYS = ['bright', 'ink', 'sun', 'dim', 'lamp']; const tone = { haze: 0 }; const ear = new Ear($('mute'), { waves: 1.5, rate: .55, gain: 8 }); const finger = { from: [0, 0, 0], down: false, touch: false, x: 0, y: 0, vx: 0, vy: 0, p: 0, at: 0, sync: .4 }; let holds = [];
const DPR = () => Math.max(1, Math.min(phone ? 2.6 : 2, devicePixelRatio || 1) * pace.quality);

function say(big, small = '', ms = 0, quick = false) {
  const el = $('say'), key = `${big}|${small}`; clearTimeout(say.off); clearTimeout(say.on); if (!big) { el.classList.remove('on'); say.now = ''; return; }
  if (say.now !== key) { const had = el.classList.contains('on'); el.classList.toggle('quick', quick); el.classList.remove('on'); say.now = key; say.on = setTimeout(() => { el.children[0].innerHTML = lines(big); el.children[1].innerHTML = small; el.classList.add('on'); }, had ? (quick ? 150 : 300) : 20); } if (ms) say.off = setTimeout(() => say(''), ms / FAST);
}
const view = (v) => { S.view = v; S.since = S.t; root.dataset.view = v; }; const secs = (x) => x.toFixed(1);
function label() { const s = SCENES[S.scene]; $('name').textContent = s.name; $('when').textContent = s.when; root.dataset.tone = s.dark ? 'dark' : 'light'; for (const [k, a] of [['--fg', 1], ['--soft', .96], ['--faint', .84]]) { if (s.text) root.style.setProperty(k, `rgba(${s.text},${a})`); else root.style.removeProperty(k); } document.querySelector('meta[name=theme-color]').content = s.dark ? '#1c2026' : '#f1f2f3'; for (const b of $('lights').children) { const on = +b.dataset.i === S.scene; b.setAttribute('aria-checked', String(on)); b.tabIndex = on ? 0 : -1; } for (const b of $('len').children) { const on = +b.dataset.s === TOTAL; b.setAttribute('aria-checked', String(on)); b.tabIndex = on ? 0 : -1; } }
function dress(i) { S.scene = i; label(); if (sound?.on) sound.chime(SCENES[i].bell, .055); }

// ── 흐름 ──
// 숨을 이끄는 글. 처음 세 숨은 글이 함께 이끌고 물러난다. 소리를 껐거나 방금 화면을 톡 건드렸으면 다시 나온다
const hear = () => Boolean(sound?.on && !S.muted), hint = (t = '') => (S.deaf > 0 && S.deaf < 6 && !S.muted && !sound?.on ? TAP : t); // 몇 번 이끌어도 안 열리면 더 조르지 않는다
function cue() { const b = S.b; if (S.view !== 'lead' || !b || S.t < S.hold) return; if (b.i < 3 || !hear() || S.t < S.awake) say(b.rising ? '들이쉬며|지그시 눌러요' : '내쉬며|손을 떼요', hint(b.i === 3 && !hear() ? '소리를 켜면 눈을 감고도 따라올 수 있어요' : ''), 0, true); else say(''); }
// 짧게 톡 건드린 때만 남은 시간과 그만하기를 보인다. 숨에 맞춰 만지는 동안에는 화면이 조용하다
const tapped = () => performance.now() / 1000 - finger.from[2] < .3 && Math.hypot(finger.x - finger.from[0], finger.y - finger.from[1]) < 10;
function peek() { if (S.view !== 'lead') return; S.awake = S.t < S.awake ? S.t : S.t + 4.5; cue(); }
function home() { view('home'); course = null; holds = []; natural = { n: 0 }; say('커튼이 숨을 쉬고 있어요', '들이쉬며 천을 지그시 누르고, 내쉬며 손을 떼세요'); label(); }
function learn() { if (S.view !== 'home' && S.view !== 'end') return; view('learn'); holds = []; S.going = S.t; }
function read() { const ok = holds.filter((b) => b.inn && b.out && b.inn + b.out > 1.8 && b.inn + b.out < 16); if (!ok.length) return { n: 0 }; const l = ok.slice(-2), inn = l.reduce((s, b) => s + b.inn, 0) / l.length, out = l.reduce((s, b) => s + b.out, 0) / l.length; return { n: ok.length, period: inn + out, share: clamp(inn / (inn + out), .36, .56) }; }
function lead(known) {
  if (S.view === 'lead') return; const r = known || read(); natural = r.n ? r : { n: 0, period: 4.6, share: .45 }; course = plan(SCENES[S.scene], natural.period, natural.share, TOTAL); view('lead'); S.start = S.t + (finger.down ? -.05 : .5); S.phase = ''; S.b = null; S.hold = S.t + 4.6; S.awake = S.t + 6.5;
  if (natural.n) say(`지금 숨은 <span class="num">${secs(natural.period)}</span>초`, '바람과 함께 조금씩 늘려 볼게요', 4600); else say('천을 따라 쉬어 보세요', '바람이 조금씩 길어집니다', 4600);
}
function finish() {
  if (S.view !== 'lead') return; const done = clamp(S.t - S.start, 0, TOTAL); if (done < course.first * .9) { home(); return; }
  const whole = course.list.filter((b) => b.at + b.inn + b.out <= done + .3), f = course.list[0], a = natural.n ? { inn: natural.period * natural.share, out: natural.period * (1 - natural.share) } : f, z = whole.at(-1) || f; const x = a.inn + a.out, y = z.inn + z.out; view('end'); hills(a, z);
  say(done >= TOTAL - 1 ? '바람이 잦아들었어요' : '여기까지 쉬었습니다', y - x > .25 ? `숨이 <span class="num">${secs(x)}</span>초에서 <b><span class="num">${secs(y)}</span>초</b>로 길어졌습니다` : `<b><span class="num">${secs(y)}</span>초</b> 숨을 고르게 이어 갔습니다`); if (sound?.on) [0, 1.1].forEach((d, i) => sound.chime(SCENES[S.scene].bell * [1, .75][i], .09 - i * .02, d));
}
function hills(a, z) {
  const el = $('hills'), w = el.clientWidth || 320, h = el.clientHeight || 96, base = h - 1.5, scale = (w - 2) / Math.max(z.inn + z.out, a.inn + a.out); const path = (b, top) => { let d = `M1 ${base}`; for (const [t0, len, u] of [[0, b.inn, 1], [b.inn, b.out, 0]]) for (let i = 1; i <= 36; i += 1) { const k = i / 36, v = .5 - .5 * Math.cos(Math.PI * k); d += `L${(1 + (t0 + len * k) * scale).toFixed(1)} ${(base - (u ? v : 1 - v) * (h - 4) * top).toFixed(1)}`; } return d; };
  el.setAttribute('viewBox', `0 0 ${w} ${h}`); el.innerHTML = `<path class="a" pathLength="1" d="${path(a, .62)}"/><path class="z" pathLength="1" d="${path(z, 1)}"/>`; $('h0').style.left = `${((a.inn + a.out) * scale).toFixed(0)}px`; $('h0').hidden = z.inn + z.out - a.inn - a.out < 1.6;
}
const buzz = (ms) => { try { navigator.vibrate?.(ms); } catch { /* 떨림이 없는 기기 */ } };
async function wake() { if (!sound) { try { sound = new Sound(lent()); sound.mute(S.muted); } catch { return; } } if (!sound.on) await rouse(sound); }

// ── 손끝 ──
function point(e) { const now = performance.now() / 1000, dt = Math.max(.004, now - (finger.at || now - .016)), a = near(dt, .05); finger.vx = mix(finger.vx, (e.clientX - finger.x) / dt, a); finger.vy = mix(finger.vy, (e.clientY - finger.y) / dt, a); finger.x = e.clientX; finger.y = e.clientY; finger.at = now; }
function wire() {
  const on = (x, y, touch) => { finger.x = x; finger.y = y; finger.vx = finger.vy = 0; finger.at = performance.now() / 1000; finger.from = [x, y, finger.at]; finger.down = true; finger.touch = touch; if (!finger.touch) wake().then(() => sound?.touch()); else if (sound?.on) sound.touch(); buzz(12);
    if (S.view === 'home') learn(); if (S.view === 'learn') { const l = holds.at(-1); if (l && !l.out) l.out = S.t - l.off; holds.push({ on: S.t }); S.going = S.t; say('들이쉬며|지그시 눌러요', hint()); if (read().n >= 2) lead(); } }; canvas.addEventListener('pointerdown', (e) => { if (finger.down) return; finger.id = e.pointerId; /* 먼저 닿은 손가락 하나만 따른다 */ try { canvas.setPointerCapture(e.pointerId); } catch { /* 이미 놓인 손가락 */ } on(e.clientX, e.clientY, e.pointerType === 'touch'); });
  const off = (e) => { if (!finger.down || e.pointerId !== finger.id) return; finger.down = false; finger.vx = finger.vy = 0; wake().then(() => { S.deaf = sound?.on ? 0 : (S.deaf || 0) + 1; }); buzz([8, 60, 8]); if (e.type === 'pointerup' && tapped()) peek(); if (S.view === 'learn') { const l = holds.at(-1); S.going = S.t; if (l && S.t - l.on < .5) { holds.pop(); if (holds.length) holds.at(-1).out = 0; say('꾹 누르고 들이쉬어 보세요', '천이 다 부풀면 손을 떼고 내쉽니다'); return; } if (l) { l.off = S.t; l.inn = S.t - l.on; } say('내쉬며|손을 떼요', hint(holds.length < 2 ? '숨이 다 나가면 다시 눌러 주세요' : '')); } }; canvas.addEventListener('click', wake); canvas.addEventListener('pointerup', off); canvas.addEventListener('pointercancel', off); canvas.addEventListener('pointermove', (e) => { if (finger.down && e.pointerId === finger.id) point(e); });
  $('stop').onclick = finish; $('home').onclick = home; $('again').onclick = () => { const n = natural; view('learn'); wake(); lead(n.n ? n : undefined); }; $('begin').onclick = () => { wake(); if (S.view === 'home') { learn(); lead(); } }; $('mute').onclick = () => { S.muted = !S.muted; ear.mute(S.muted); wake().then(() => sound?.mute(S.muted)); };
  const group = (el, pick, n, now) => { el.addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { wake().then(() => pick([...el.children].indexOf(b))); buzz(8); } }); el.addEventListener('keydown', (e) => { const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key]; if (!d) return; e.preventDefault(); const i = (now() + d + n) % n; pick(i); el.children[i].focus(); }); }; group($('lights'), dress, 4, () => S.scene); group($('len'), (i) => { TOTAL = LENGTHS[i]; label(); }, 3, () => Math.max(0, LENGTHS.indexOf(TOTAL)));
  addEventListener('keydown', (e) => { if (e.key === 'Escape') finish(); if (e.key === 'Tab' && S.view === 'lead') { if (S.t >= S.awake) { e.preventDefault(); setTimeout(() => $('stop').focus(), 80); } S.awake = S.t + 6; root.classList.add('awake'); } if (e.key === ' ' && e.target === root) { e.preventDefault(); if (!e.repeat && !finger.down) { finger.id = undefined; on(W * .6, H * .5, false); } } }); addEventListener('keyup', (e) => { if (e.key === ' ') off(e); }); let rt; addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(fit, 160); });
}
function measure() { W = innerWidth; H = innerHeight; phone = W / H < .8; return phone ? 'ph' : 'pc'; }
async function fit() { const name = measure(); if (engine.name !== name) await engine.load('./art/', name); engine.resize(W, H, DPR()); if (S.view === 'end') home(); }

// ── 한 걸음 ──
function step(dt) {
  S.t += dt; const t = S.t; S.rise = Math.min(1, S.rise + dt / 1.8); let want = S.breath, tau = .15, level = 0;
  if (S.view === 'home' || S.view === 'end') { const T = S.view === 'home' ? 6.4 : 10, c = ((t - S.since) / T) % 1, inn = .45; S.rising = c < inn; const u = S.rising ? c / inn : (c - inn) / (1 - inn), e = .5 - .5 * Math.cos(Math.PI * u); want = (S.rising ? e : 1 - e) * (S.view === 'home' ? .80 : .5); S.flow = Math.sin(Math.PI * u); level = S.view === 'home' ? .5 : Math.max(.12, .7 - (t - S.since) / 12); }
  if (S.view === 'learn') { S.rising = finger.down; want = finger.down ? 1 : 0; tau = finger.down ? .95 : 1.25; S.flow = mix(S.flow, finger.down ? 1 - S.breath * .5 : clamp(S.breath * 1.6), near(dt, .25)); level = 1; if (t - S.going > (holds.length > 1 ? 4.5 : 6) && !finger.down) lead(); }
  if (S.view === 'lead') {
    const u = t - S.start, b = at(course, clamp(u, 0, TOTAL)); want = u < 0 ? S.breath * .97 : b.amount; tau = u < .8 ? .2 : .05; S.rising = b.rising; S.b = b; S.flow = b.flow; level = 1; const key = `${b.i}${b.rising}`; finger.sync = mix(finger.sync, finger.touch || finger.down ? (finger.down === b.rising ? 1 : 0) : .4, near(dt, 1));
    if (u >= 0 && key !== S.phase) { S.phase = key; if (sound?.on) { if (b.rising) sound.chime(SCENES[S.scene].bell * .75, .022); else sound.chime(SCENES[S.scene].bell, .045); } if (finger.down) buzz(b.rising ? 16 : [9, 70, 9]); if (b.i === 3 && b.rising && hear()) { say('이제 눈을 감아도 됩니다', '맑은 소리가 나면 천천히 내쉬세요', 6000); S.hold = t + 6; } else cue(); }
    const l = Math.max(0, Math.ceil(TOTAL - Math.max(0, u))); if (l !== S.shown) { S.shown = l; $('left').textContent = `${Math.floor(l / 60)}:${String(l % 60).padStart(2, '0')} 남음`; } if (u >= TOTAL) finish();
  }
  S.breath = mix(S.breath, want, near(dt, tau)); S.level = mix(S.level, level, near(dt, .6)); finger.p = mix(finger.p, finger.down ? 1 : 0, near(dt, finger.down ? .06 : .10)); const f = Math.exp(-dt / .08); if (performance.now() / 1000 - finger.at > .05) { finger.vx *= f; finger.vy *= f; }
}
function draw(real, dt) {
  const t = S.t, L = engine.look, sc = SCENES[S.scene], m = near(dt, .55); for (const k of KEYS) tone[k] = tone[k].map((v, i) => mix(v, sc[k][i], m)); tone.sharp = mix(tone.sharp, sc.sharp, m); tone.shade = mix(tone.shade, sc.shade, m); tone.haze = mix(tone.haze, S.view === 'end' ? 1 : 0, near(dt, .9)); const gust = STILL ? .1 : .34 + .55 * S.flow; L.poke = [finger.x, finger.y, finger.p, 58 * Math.min(1.5, Math.min(W, H) / 390) ** .5]; engine.step(Math.min(.034, dt), t, { swell: S.breath, gust, tips: finger.p > .01 ? [[finger.x, finger.y, finger.p, finger.vx, finger.vy]] : [] });
  Object.assign(L, { swell: S.breath, wind: STILL ? .1 : .30 + .75 * S.flow, sharp: tone.sharp, shade: tone.shade, sun: tone.sun, bright: tone.bright.map((v) => v * smooth(S.rise)), ink: tone.ink, dim: tone.dim, lamp: tone.lamp, haze: tone.haze, quiet: S.view === 'home' ? (phone ? [170, 190, 9999] : [300, 290, W * .48]) : phone ? [185, 100, 9999] : [330, S.view === 'end' ? 330 : 130, W * .48] }); root.classList.toggle('awake', t < S.awake);
  if (sound?.on) { sound.breath({ rising: S.rising, amount: S.breath, flow: S.flow, level: S.level, t }); sound.rub(finger.down ? Math.hypot(finger.vx, finger.vy) : 0, finger.x / W); }
  const title = $('say').children[0]; if (S.view === 'learn' || S.view === 'lead') { const now = S.view === 'lead' && S.b ? S.b.k : S.rising ? S.breath : 1 - S.breath; if (!wave(title, now, S.rising, { thin: 340, thick: 680, low: .84 })) swell(title, S.breath, 460, 680); } else if (S.view === 'home') swell(title, S.breath / .8, 460, 680); else swell(title, 1, 680, 680); ear.draw(dt, sound, S.muted); engine.render(real);
}
let before = 0, count = 0;
function frame(ms) { const real = ms / 1000, gap = real - before; before = real; const dt = clamp(gap, .001, .05); for (let i = 0; i < FAST; i += 1) step(dt); draw(real, dt); if (FAST === 1 && pace.tick(gap)) { const { z, v, gx, gy } = engine; engine.resize(W, H, DPR()); if (engine.gx === gx && engine.gy === gy) { engine.z.set(z); engine.v.set(v); } engine.render(real); } count += 1; window.ready = count; if (count === 5 && inside) parent.postMessage('calm-ready', '*'); requestAnimationFrame(frame); }
// 네 때의 빛을 천에 실제로 비춰 보고 고르게 한다
function swatches() {
  const w = 104, h = 68; engine.resize(w, h, 3); engine.fold = 62; const s = .20; engine.place = phone ? [-330 * s, -470 * s, s] : [-900 * s, -190 * s, s]; const c = document.createElement('canvas'); c.width = w * 3; c.height = h * 3; const x = c.getContext('2d'), L = engine.look; $('lights').innerHTML = SCENES.map((v, i) => { Object.assign(L, { swell: .3, wind: 0, sharp: v.sharp, shade: v.shade, sun: v.sun, bright: v.bright, ink: v.ink, dim: v.dim, lamp: v.lamp }); engine.render(0); x.drawImage(canvas, 0, 0); return `<button type="button" role="radio" data-i="${i}" aria-label="${v.name}, ${v.when}" style="background-image:url(${c.toDataURL('image/webp', .9)})"></button>`; }).join('');
}
async function begin() {
  const name = measure(); engine = await new Cloth(canvas).load('./art/', name); swatches(); engine.resize(W, H, DPR()); const sc = SCENES[S.scene]; for (const k of KEYS) tone[k] = [...sc[k]]; tone.sharp = sc.sharp; tone.shade = sc.shade; for (let i = 0; i < 90; i += 1) engine.step(.03, i * .03 - 2.7, { swell: .1, gust: .4 });
  await document.fonts.load('750 34px "SUIT Variable"', '천').catch(() => {}); home(); wire(); if (lent()) wake().then(() => arrive(sound)); setTimeout(prepare, 1000); requestAnimationFrame((t) => { before = t / 1000; requestAnimationFrame(frame); });
  window.calm = { S, finger, engine, holds: () => holds, lead: (p) => { if (S.view === 'home') learn(); lead(p ? { n: 2, period: p, share: .46 } : undefined); }, finish, home, wake, get course() { return course; }, get sound() { return sound; }, get natural() { return natural; }, get quality() { return pace.quality; }, get gap() { return pace.slow; } };
}
begin().then(() => keep(canvas, () => say('그림이 멈췄습니다', '새로 고치면 다시 이어집니다')), (e) => { if (again()) return; window.failed = String(e.message); canvas.style.display = 'none'; if (inside) parent.postMessage('calm-ready', '*'); root.dataset.view = 'home'; say('커튼을 불러오지 못했습니다', '새로 고치거나 다른 브라우저로 열어 주세요'); console.error(e); });
