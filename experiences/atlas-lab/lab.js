/* 첫 화면의 두 문. 흰 방은 검은 방 위에 놓인 미닫이라서, 문의 자리(edge) 하나로 모든 것이 움직인다.
 * edge가 1이면 「한 잔」이, 0이면 「한 컷」이 화면을 채우고, 0.5면 두 문이 나란하다 */
import { mountCup } from './cup.js';
import { mountCut } from './cut.js';
import { Sound } from './sound.js';
import { ALL, KOREAN } from './words.js';
import { clamp, calm, isWide } from './parts.js';

const root = document.querySelector('.lab'), rooms = { cup: root.querySelector('.cup'), cut: root.querySelector('.cut') }, REST = { home: .5, cup: 1, cut: 0 }, PAPER = { home: '#0a0a0a', cup: '#0a0a0a', cut: '#ffffff' };
const sound = new Sound(), plays = {}, done = new Set(), app = globalThis.lab = { at: 'home', plays, sound };
let edge = .5, lean = .5, move = null, last = 0, turn = 0;

const shell = { sound, edge: () => edge, go, both: () => done.size === 2, finish: name => done.add(name) };
const where = () => { const h = location.hash.slice(1); return h === 'cup' || h === 'cut' ? h : 'home'; };

/* ── 문 ── */
function slide(to, ms) {
  if (calm || edge === to) { edge = to; move = null; return settle(); }
  for (const r of Object.values(rooms)) r.hidden = false; move = { from: edge, to, ms, at: performance.now() };
}
/* 다 열렸으면 덮인 방은 쉬게 하고, 첫 화면이면 시범을 다시 돌린다 */
function settle() {
  put(); rooms.cup.hidden = app.at === 'cut'; rooms.cut.hidden = app.at === 'cup';
  if (app.at === 'home') { plays.cup?.rest(); plays.cut?.rest(); tour(); } else plays[app.at === 'cup' ? 'cut' : 'cup']?.rest();
}
function put() { const w = root.clientWidth, dpr = devicePixelRatio || 1; rooms.cut.style.transform = `translate3d(${Math.round(edge * w * dpr) / dpr}px, 0, 0)`; }

/* 어느 화면으로 갈지. how는 누른 채로 들어왔는지 */
function go(to, how) { if (to === app.at) return; if (to === 'home' && history.state?.from === 'home') return history.back(); history.pushState({ from: app.at }, '', to === 'home' ? location.pathname + location.search : `#${to}`); route(how); }
function route(how) {
  const to = where(), from = app.at; if (to === from) return; app.at = to; turn += 1; lean = REST[to]; root.dataset.at = to; document.querySelector('meta[name=theme-color]').content = PAPER[to];
  if (from !== 'home' && to === 'home') { plays[from]?.leave(); rooms[from].querySelector('.enter').focus({ preventScroll: true }); }
  if (to !== 'home') { rooms[to].hidden = false; plays[to]?.enter(how); (to === 'cup' ? rooms.cup.querySelector('.view') : rooms.cut.querySelector('.stage')).focus({ preventScroll: true }); if (from !== 'home') { const back = plays[from]; setTimeout(() => app.at !== from && back?.leave(), calm ? 0 : 1000); } }
  slide(REST[to], from === 'home' || to === 'home' ? 820 : 1050);
}

/* ── 첫 화면의 시범: 한쪽이 움직이는 동안 다른 쪽은 가만히 있는다 ── */
const pause = ms => new Promise(r => setTimeout(r, ms));
async function tour() {
  const mine = ++turn, here = () => mine === turn && app.at === 'home'; if (calm) return; await pause(350);
  while (here()) { for (const [name, rest] of [['cup', 450], ['cut', 900]]) { if (!here() || !plays[name]) return; await plays[name].show(); await pause(rest); while (document.hidden && here()) await pause(400); } }
}

/* ── 돌리기 ── */
const ease = p => 1 - (1 - p ** 1.3) ** 4;
function frame(now) {
  requestAnimationFrame(frame); const dt = Math.min(.05, (now - last) / 1000 || 0), t = now / 1000; last = now;
  if (move) { const p = clamp((now - move.at) / move.ms, 0, 1); edge = move.from + (move.to - move.from) * ease(p); put(); if (p >= 1) { edge = move.to; move = null; settle(); } }
  else if (app.at === 'home' && Math.abs(lean - edge) > 1e-4) { edge = Math.abs(lean - edge) < 8e-4 ? lean : edge + (lean - edge) * Math.min(1, dt * 8); put(); }
  if (!rooms.cup.hidden && edge > 0) plays.cup?.frame(dt, t, edge); if (!rooms.cut.hidden && edge < 1) plays.cut?.frame(dt, t, edge);
}

/* ── 누르기 ── */
const other = e => e.target.closest?.('a, button');
root.addEventListener('pointerdown', e => {
  if (other(e) || e.button || app.failed) return; const name = e.target.closest('.cup') ? 'cup' : 'cut'; sound.wake();
  if (app.at === 'home') { if (plays[name]) go(name, true); } else if (app.at === name) plays[name]?.press();
});
const release = () => { if (sound.ctx?.state === 'suspended') sound.wake(); plays[app.at]?.release(); };
for (const n of ['pointerup', 'pointercancel', 'blur']) addEventListener(n, release); addEventListener('contextmenu', e => e.preventDefault());
const key = e => (e.code === 'Space' || e.code === 'Enter') && app.at !== 'home' && !other(e);
addEventListener('keydown', e => { if (e.code === 'Escape' && app.at !== 'home') return go('home'); if (key(e)) { e.preventDefault(); if (!e.repeat) { sound.wake(); plays[app.at]?.press(); } } }); addEventListener('keyup', e => { if (key(e)) plays[app.at]?.release(); });
/* 마우스를 올린 쪽 문이 조금 더 열린다 */
if (matchMedia('(hover: hover) and (pointer: fine)').matches && !calm) { root.addEventListener('pointermove', e => { if (app.at === 'home' && !move) lean = e.clientX < edge * root.clientWidth ? .535 : .465; }); root.addEventListener('pointerleave', () => { if (app.at === 'home') lean = .5; }); }
for (const a of root.querySelectorAll('.enter')) a.addEventListener('click', e => { if (app.failed) return; e.preventDefault(); sound.wake(); go(a.hash.slice(1)); });
for (const b of root.querySelectorAll('.shut')) { b.setAttribute('aria-label', ALL.shut); b.onclick = () => go('home'); }
const ears = [...root.querySelectorAll('.ear')], hear = () => ears.forEach(b => { b.setAttribute('aria-pressed', String(sound.on)); b.setAttribute('aria-label', sound.on ? ALL.soundOff : ALL.soundOn); });
ears.forEach(b => { b.onclick = () => { sound.on = !sound.on; hear(); if (sound.on) sound.click(true); else sound.stop(true); }; }); hear();

addEventListener('popstate', () => route()); addEventListener('hashchange', () => route());
addEventListener('resize', () => { put(); for (const p of Object.values(plays)) p.layout(); });
document.addEventListener('visibilitychange', () => { last = performance.now(); if (document.hidden) release(); else plays.cut?.wake(); });
for (const c of root.querySelectorAll('canvas')) { c.addEventListener('webglcontextlost', e => e.preventDefault()); c.addEventListener('webglcontextrestored', () => location.reload()); }

/* ── 켜기: 바로 온 놀이가 있으면 그쪽부터 불러온다 ── */
const start = where(); app.at = start; root.dataset.at = start; edge = lean = REST[start]; put(); document.querySelector('meta[name=theme-color]').content = PAPER[start];
try {
  await document.fonts.ready; const load = { cup: async () => { plays.cup = await mountCup(rooms.cup, shell); }, cut: async () => { plays.cut = await mountCut(rooms.cut, shell); } };
  requestAnimationFrame(t => { last = t; frame(t); });
  if (start === 'home') await Promise.all([load.cup(), load.cut()]); else { await load[start](); plays[start].enter(); await load[start === 'cup' ? 'cut' : 'cup'](); }
  settle(); app.ready = true; sound.warm(); if (app.at === 'home') { await pause(2500); if (app.at === 'home') await plays.cup.extra(); if (app.at === 'home') await plays.cut.extra(); }
} catch (e) {
  /* 그림을 그리지 못하는 기기: 사진 한 장과 안내, 학습하러 가는 단추만 남긴다 */
  app.failed = String(e); app.at = root.dataset.at = 'home'; root.classList.add('plain'); for (const r of Object.values(rooms)) { r.hidden = false; r.dataset.scene = 'door'; r.dataset.wide = isWide(root.clientWidth, root.clientHeight) ? '1' : '0'; } edge = lean = .5; move = null; put();
  const door = rooms.cup.querySelector('.door'), link = door.querySelector('.enter'); door.querySelector('b').textContent = ALL.noGlBold; door.querySelector('span').textContent = ALL.noGlLight; link.textContent = ALL.korean; link.href = KOREAN; throw e;
}
