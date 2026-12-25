import { createRoomSets, roomFile, friendFile } from '/renderer/solio-room-sets.mjs';
const Q = new URLSearchParams(location.search), PREFS = '/prefs' + (Q.get('guest') ? '?guest=1' : '');
if (Q.get('dark')) document.documentElement.dataset.dark = '';
const ART = 'office-mini/', BACK_TO_FRONT = ['mongle', 'yuzu', 'moru', 'noya', 'bito', 'solio'];
const NAME = { mongle: '몽글', yuzu: '유주', moru: '모루', noya: '노야', bito: '비토', solio: '솔리오' };
const PRICE = { oak: '기본', walnut: '무료', bakery: '나중에 판매' };
const ro = w => { const k = (w.charCodeAt(w.length - 1) - 0xAC00) % 28; return w + (k && k !== 8 ? '으로' : '로'); };          // 받침이 있으면 「으로」, ㄹ 받침과 받침 없는 말은 「로」
const $ = id => document.getElementById(id), el = (tag, cls = '') => Object.assign(document.createElement(tag), { className: cls });
const stage = $('stage'), layout = await (await fetch('layout.json')).json();
const pct = (v, whole) => (v / whole * 100) + '%';
const place = (node, who) => { const [a, b, c, d] = layout.box[who], [W, H] = layout.size; Object.assign(node.style, { left: pct(a, W), top: pct(b, H), width: pct(c - a, W), height: pct(d - b, H) }); };
const ready = v => new Promise(done => { if (v.readyState >= 3) return done(true); v.addEventListener('canplay', () => done(true), { once: true }); v.addEventListener('error', () => done(false), { once: true }); setTimeout(() => done(false), 6000); });

/* 그림 한 장이 그릴 준비가 될 때까지. 가려진 창에서는 푸는 일이 밀리므로 받은 뒤 0.4초까지만 기다린다 */
const drawn = img => Promise.race([img.decode().catch(() => {}), new Promise(done => { const soon = () => setTimeout(done, 400); if (img.complete) soon(); else { img.addEventListener('load', soon, { once: true }); img.addEventListener('error', soon, { once: true }); } })]);

/* 친구 한 명. 일하다가 가끔 쉬고, 누르면 한 번 기뻐한다. 몸짓마다 자세가 달라, 새 몸짓을 위에 짧게 녹여 올린 뒤 옛 것을 거둔다. 스스로 바꿀 때는 한 바퀴가 끝나기를 기다린다 */
function friend(who, wear, host) {
  let pose = Q.get('pose') || 'work', now = null, want = null, count = 0, asked = 0, dead = false;
  const make = p => { const v = el('video'); Object.assign(v, { muted: true, loop: true, playsInline: true, preload: 'auto', poster: ART + friendFile(who, p, wear, true), src: ART + friendFile(who, p, wear) }); place(v, who); return v; };
  async function swap(p, atOnce = false) {
    // 기다리는 사이에 다른 몸짓을 부르면 이쪽은 물러난다. 그대로 두면 한 친구가 두 몸짓으로 겹쳐 보인다
    want = p; const mine = ++asked, off = () => dead || mine !== asked, v = make(p), old = now; if (old) v.classList.add('in'); host.append(v);
    const ok = await ready(v);
    if (off()) return v.remove();
    if (!ok) { want = null; return v.remove(); }
    const cut = () => v.play().then(() => { if (off()) return v.remove(); v.classList.remove('in'); now = v; pose = p; count = 0; want = null; watch(v); if (old) { setTimeout(() => old.classList.add('in'), 170); setTimeout(() => old.remove(), 380); } }).catch(() => { if (!off()) want = null; v.remove(); });
    if (!old || old.paused || atOnce) return cut();
    const t = setInterval(() => { if (off()) { clearInterval(t); return v.remove(); } if (old.duration - old.currentTime < .09 || old.currentTime < .05) { clearInterval(t); cut(); } }, 16);
  }
  function watch(v) { let last = 0; v.addEventListener('timeupdate', () => { if (v.currentTime < last) { count++; if (!want && !Q.get('pose')) { if (pose === 'work' && count >= 4) swap('idle'); else if (pose !== 'work' && count >= 1) swap('work'); } } last = v.currentTime; }); }
  /* 처음에는 첫 장 그림만 기다린다. 영상은 같은 장에서 시작하니 준비되는 대로 이어진다 */
  async function start() { now = make(pose); host.append(now); watch(now); now.play().catch(() => {}); const i = new Image(); i.src = now.poster; await drawn(i); }
  return { start, joy: () => { if (want !== 'joy' && pose !== 'joy') swap('joy', true); }, stop() { dead = true; } };
}

/* 방 한 벌을 통째로 짓고, 그림이 모두 준비되면 한꺼번에 바꾼다. 하나씩 바뀌면 옷이 반만 바뀐 사무실이 보인다 */
let shown = null, turn = 0, making = '';
async function dress(room, wear) {
  const key = room + '/' + wear;
  if ((making || shown?.key) === key) return;
  const mine = ++turn; making = key;
  const node = el('div', 'set'), img = el('img', 'room');
  img.alt = ''; img.src = ART + roomFile(room); node.append(img); stage.prepend(node); if (shown) shown.node.after(node);
  const all = Object.fromEntries(BACK_TO_FRONT.map(who => { const host = el('div'); node.append(host); return [who, friend(who, wear, host)]; }));
  await Promise.all([drawn(img), ...Object.values(all).map(f => f.start())]);
  if (mine !== turn) { Object.values(all).forEach(f => f.stop()); return node.remove(); }
  const old = shown; shown = { key, node, all }; making = '';
  node.getBoundingClientRect(); node.classList.add('on');
  if (old) { old.node.classList.remove('on'); setTimeout(() => { Object.values(old.all).forEach(f => f.stop()); old.node.remove(); }, 420); }
  document.documentElement.dataset.ready = key;
}
for (const who of BACK_TO_FRONT) { const b = el('button', 'spot'); b.type = 'button'; b.setAttribute('aria-label', NAME[who] + ' 기뻐하기'); const [a, t, c, d] = layout.body[who], [W, H] = layout.size; Object.assign(b.style, { left: pct(a, W), top: pct(t, H), width: pct(c - a, W), height: pct(d - t, H), zIndex: 5 }); b.onclick = () => shown?.all[who].joy(); stage.append(b); }

let part = '함께';
const sets = createRoomSets({ api: { snapshot: async () => (await fetch(PREFS)).json(), update: async patch => (await fetch(PREFS, { method: 'POST', body: JSON.stringify(patch) })).json() }, onChange: now => { draw(); dress(now.room, now.wear); } });
const chosen = id => (part === '방만' ? sets.room === id : part === '옷만' ? sets.wear === id : sets.room === id && sets.wear === id);
function draw() {
  $('part').replaceChildren(...['함께', '방만', '옷만'].map(p => { const b = el('button'); b.type = 'button'; b.role = 'radio'; b.ariaChecked = String(p === part); b.textContent = p === '함께' ? '방과 옷 함께' : p; b.onclick = () => { part = p; draw(); }; return b; }));
  $('sets').replaceChildren(...sets.rooms.map(s => { const b = el('button'), img = el('img'), text = el('span'), name = el('b'), note = el('span'); b.type = 'button'; b.role = 'radio'; b.dataset.id = s.id; b.ariaChecked = String(chosen(s.id)); img.src = ART + `set_${s.id}.webp`; img.alt = ''; name.textContent = s.name; note.textContent = PRICE[s.id] || ''; text.append(name, note); b.append(img, text);
    b.onclick = async () => { const r = await sets.pick(s.id, { 방만: 'room', 옷만: 'wear' }[part] || null); draw(); $('sets').querySelector(`[data-id=${s.id}]`)?.focus(); $('say').textContent = r.ok ? ro(s.name) + ' 바꿨습니다.' : '바꾸지 못했습니다.'; }; return b; }));
}
addEventListener('keydown', e => { if (!['ArrowLeft', 'ArrowRight'].includes(e.key) || !e.target.closest?.('.sets')) return; const all = [...$('sets').children], i = all.indexOf(e.target) + (e.key === 'ArrowRight' ? 1 : -1); all[(i + all.length) % all.length]?.focus(); });
draw(); dress(sets.room, sets.wear);
Object.assign(window, { __sets: sets, __dress: dress });
