// 시안: 사무실 안에서 방과 옷을 갈아입는다. 방, 그림자, 친구를 따로 구운 그림 세 겹이라 어느 방에 어느 옷이든 얹힌다.
// 앱의 코드는 고치지 않고 위에 얹기만 한다. 고르는 동안과 새 방에서는 친구가 멈춰 있고, 기본 방과 평소 모습으로 돌아오면 지금 앱의 움직임으로 돌아간다.
const A = '/assets/dress/', KEY = 'solio.dress.mock';
const ROOMS = [['base', '기본 사무실'], ['walnut', '호두나무 서재'], ['bakery', '동네 빵집']];
const WEARS = [['none', '평소 모습'], ['walnut', '서재 옷'], ['bakery', '빵집 옷']];
const LIGHT = { base: 1, walnut: .93, bakery: 1 };           // 방마다 친구 몸에 닿는 빛이 조금 다르다. 구운 것끼리 재어 정한다
const AGAIN = '모루를 누르면 다시 고를 수 있습니다';
const DONE = { base: '기본 사무실로 돌아왔습니다', walnut: '호두나무 서재로 바꿨습니다', bakery: '동네 빵집으로 바꿨습니다' };
const plain = s => s.room === 'base' && s.wear === 'none';
const same = (a, b) => a.room === b.room && a.wear === b.wear;
const mk = (t, c, x) => { const e = document.createElement(t); if (c) e.className = c; if (x !== undefined) e.textContent = x; return e; };
const read = () => { try { const s = JSON.parse(localStorage.getItem(KEY)); if (ROOMS.some(r => r[0] === s.room) && WEARS.some(w => w[0] === s.wear)) return s; } catch { /* 처음 */ } return { room: 'base', wear: 'none' }; };
const calm = matchMedia('(prefers-reduced-motion: reduce)');
let kept = read(), now = { ...kept }, open = false;

const got = new Map();
const load = n => { if (!got.has(n)) got.set(n, (async () => { const i = new Image(); i.src = `${A}${n}.webp`; await i.decode().catch(() => {}); return i; })()); return got.get(n); };
const all = () => Promise.all([...ROOMS.map(r => load(`room_${r[0]}`)), ...WEARS.flatMap(w => [load(`who_${w[0]}`), load(`shade_${w[0]}`)])]);

/* ── 방에 겹치기 ── */
const worlds = new Map();
function layers(world) {
  if (worlds.has(world)) return worlds.get(world);
  const room = mk('div', 'dr-room'), shade = mk('div', 'dr-shade'), who = mk('div', 'dr-who');
  const keeps = world.querySelector(':scope > .or-keeps'), dof = world.querySelector(':scope > .or-dof');
  world.insertBefore(room, keeps); world.insertBefore(shade, keeps); world.insertBefore(who, dof);
  const L = { world, room, shade, who, at: null, turn: 0 };
  worlds.set(world, L);
  return L;
}
// 새 그림이 앞의 것 위에 스며들고, 다 덮이면 앞의 것이 걷힌다
function put(box, name, css, soft) {
  const old = [...box.children], n = mk('i');
  n.style.setProperty('--p', `url("${A}${name}.webp")`);
  for (const [k, v] of Object.entries(css || {})) n.style.setProperty(k, v);
  box.append(n);
  if (!soft || calm.matches) { old.forEach(o => o.remove()); return; }
  n.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 420, easing: 'cubic-bezier(.2,.7,.2,1)' });
  for (const o of old) o.animate([{ opacity: 1 }, { opacity: 1, offset: .62 }, { opacity: 0 }], { duration: 560 }).finished.then(() => o.remove(), () => o.remove());
}
async function paint(world, s, soft) {
  const L = layers(world), t = ++L.turn, stage = world.closest('.or-stage');
  if (plain(s) && !open) {                        // 지금 앱의 모습으로 돌아간다
    world.classList.remove('dr-on'); stage?.classList.remove('dr-dark');
    const go = () => { if (t === L.turn) { for (const b of [L.room, L.shade, L.who]) b.replaceChildren(); L.at = null; } };
    if (!L.at || calm.matches) go(); else { for (const b of [L.who, L.shade, L.room]) b.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 300 }); setTimeout(go, 290); }
    return;
  }
  await Promise.all([load(`room_${s.room}`), load(`who_${s.wear}`), load(`shade_${s.wear}`)]);
  if (t !== L.turn || !world.isConnected) return;
  const was = L.at, ease = soft && !!was;
  if (!was || was.room !== s.room) put(L.room, `room_${s.room}`, { '--e': `url("${A}edge_${s.room}.webp")`, '--w': `url("${A}wall_${s.room}.webp")` }, ease);
  if (!was || was.wear !== s.wear) put(L.shade, `shade_${s.wear}`, null, ease);
  if (!was || was.wear !== s.wear) put(L.who, `who_${s.wear}`, null, ease);
  L.who.style.filter = LIGHT[s.room] === 1 ? '' : `brightness(${LIGHT[s.room]})`;
  L.at = { ...s };
  stage?.classList.toggle('dr-dark', s.room === 'walnut');
  if (!was && soft && !calm.matches) L.who.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 240 }).finished.then(() => { if (L.at) world.classList.add('dr-on'); }, () => {});
  else world.classList.add('dr-on');
}
const paintAll = soft => { for (const w of document.querySelectorAll('.or-world')) void paint(w, now, soft); };

/* ── 고르는 띠 ── */
const band = mk('section', 'dr-band');
band.setAttribute('aria-label', '사무실 꾸미기');
const rows = {};
function group(key, title, list, pic) {
  const g = mk('div', 'dr-group'), r = mk('div', 'dr-row'), h = mk('p', 'dr-t', title);
  h.id = `dr-${key}`; r.setAttribute('role', 'radiogroup'); r.setAttribute('aria-labelledby', h.id);
  rows[key] = list.map(([id, name]) => {
    const b = mk('button', 'dr-pick'), i = mk('img'); b.type = 'button'; b.dataset.id = id; b.setAttribute('role', 'radio');
    i.src = `${A}${pic}_${id}.webp`; i.alt = ''; i.draggable = false; b.append(i, mk('span', '', name));
    b.addEventListener('click', () => pick({ [key]: id }));
    r.append(b); return b;
  });
  r.addEventListener('keydown', e => {
    const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key]; if (!d) return;
    e.preventDefault(); e.stopPropagation();
    const L = rows[key], n = L[(L.findIndex(b => b.dataset.id === now[key]) + d + L.length) % L.length]; pick({ [key]: n.dataset.id }); n.focus();
  });
  g.append(h, r); return g;
}
const use = mk('button', 'dr-use', '이대로 쓰기'), quit = mk('button', 'dr-quit', '취소'), acts = mk('div', 'dr-acts');
use.type = quit.type = 'button';
acts.append(quit, use);
band.append(group('room', '방', ROOMS, 'pick_room'), group('wear', '친구들 옷', WEARS, 'pick_wear'), acts);
function mark() {
  for (const [k, L] of Object.entries(rows)) for (const b of L) { const on = b.dataset.id === now[k]; b.setAttribute('aria-checked', String(on)); b.tabIndex = on ? 0 : -1; }
}
function pick(d) { const n = { ...now, ...d }; if (same(n, now)) return; now = n; mark(); paintAll(true); }

const office = () => document.querySelector('.room-more .of');
let opener = null;
function show(on, keep) {
  const of = office(); if (!of || on === open) return;
  open = on;
  if (on) { kept = { ...now }; void all(); mark(); of.append(band); of.classList.add('dr-open'); if (!calm.matches) band.animate([{ transform: 'translateY(28px)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 320, easing: 'cubic-bezier(.2,.7,.2,1)' }); paintAll(true); rows.room.find(b => b.tabIndex === 0)?.focus({ preventScroll: true }); return; }
  const was = { ...kept };
  if (!keep) now = { ...kept };
  kept = { ...now };
  try { localStorage.setItem(KEY, JSON.stringify(now)); } catch { /* 이번 창에서만 */ }
  of.classList.remove('dr-open'); band.remove(); paintAll(true); door();
  seat()?.focus({ preventScroll: true });
  if (keep && !same(was, now)) toast(`${was.room === now.room ? '친구들이 옷을 갈아입었습니다' : DONE[now.room]}. ${AGAIN}`, was);
  else toast(AGAIN);
}
use.addEventListener('click', () => show(false, true));
quit.addEventListener('click', () => show(false, false));
addEventListener('keydown', e => { if (open && e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); show(false, false); } }, true);

/* 알림과 되돌리기. 겉은 앱의 알림(of-toast) 그대로다 */
let bye = 0;
function toast(text, back) {
  const of = office(); if (!of) return;
  of.querySelector('.dr-toast')?.remove(); clearTimeout(bye);
  const t = mk('div', 'of-toast dr-toast'), b = mk('button', 'dr-undo', '되돌리기'); t.setAttribute('role', 'status'); b.type = 'button';
  t.append(mk('span', '', text), ...(back ? [b] : [])); of.append(t);
  b.addEventListener('click', () => { now = { ...back }; kept = { ...back }; try { localStorage.setItem(KEY, JSON.stringify(now)); } catch { /* 이번 창에서만 */ } paintAll(true); t.remove(); });
  bye = setTimeout(() => t.remove(), 6000);
}

/* 들어가는 자리: 메뉴에 단추를 따로 두지 않고, 디자인을 맡은 모루에게 다가가면 판 안에 있다. 앱이 판을 다시 그리면 다시 넣는다 */
const SVG = 'http://www.w3.org/2000/svg';
function door() {
  const p = document.querySelector('.room-more .of-detail'), job = p?.querySelector('.j-job'), at = p?.querySelector('.dr-door');
  const moru = p?.querySelector('.d-h')?.firstChild?.data === '모루', name = ROOMS.find(r => r[0] === kept.room)[1];
  if (!job || !moru) { at?.remove(); return; }
  if (at) { const t = at.querySelector('.d-s span'); if (t.textContent !== name) t.textContent = name; return; }
  const s = mk('section', 'd-sec dr-door'), h = mk('h3', 'd-s'), q = mk('div', 'd-q'), b = mk('button', 'd-qi dr-open-btn'), v = document.createElementNS(SVG, 'svg'), w = document.createElementNS(SVG, 'path');
  h.append(mk('b', '', '사무실 꾸미기'), mk('span', '', name));
  v.setAttribute('class', 'ic chev'); v.setAttribute('viewBox', '0 0 12 12'); v.setAttribute('aria-hidden', 'true'); w.setAttribute('d', 'M4.5 2.5 8 6l-3.5 3.5'); v.append(w);
  b.type = 'button'; b.append(mk('span', '', '방과 친구들 옷 갈아입히기'), v);
  b.addEventListener('click', e => { e.stopPropagation(); document.querySelector('.room-more [data-c="far"]')?.click(); setTimeout(() => show(true), calm.matches ? 0 : 180); });
  q.append(b); s.append(h, q);
  const next = p.querySelector('.d-sec'); if (next) next.before(s); else job.after(s);
  document.querySelector('.dr-toast:not(:has(.dr-undo))')?.remove();
}
const seat = () => [...document.querySelectorAll('.room-more button[aria-label^="모루"]')].find(b => b.getClientRects().length);
let due = 0;
const look = () => { due = 0; door(); for (const w of document.querySelectorAll('.or-world')) if (!worlds.has(w) && !(plain(now) && !open)) void paint(w, now, false); if (open && !band.isConnected) { open = false; now = { ...kept }; paintAll(false); } };
new MutationObserver(() => { if (!due) due = requestAnimationFrame(look); }).observe(document.documentElement, { childList: true, subtree: true });

/* 이 시안은 사무실에서 띠를 연 채로 시작한다 */
if (!location.hash.includes('plain')) {
  let n = 0; const go = setInterval(() => {
    const p = [...document.querySelectorAll('.places .place')].find(b => (b.getAttribute('aria-label') || b.innerText).trim().startsWith('사무실') && b.getClientRects().length);
    if (p && !document.querySelector('.room-more .or-world')?.clientWidth) p.click();
    if (document.querySelector('.room-more .or-world')?.clientWidth) { clearInterval(go); setTimeout(() => show(true), 900); } else if (++n > 60) clearInterval(go);
  }, 250);
}
window.__dress = { show, pick, get now() { return now; } };
