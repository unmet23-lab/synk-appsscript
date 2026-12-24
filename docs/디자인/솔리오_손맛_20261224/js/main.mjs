/* 솔리오 「편지 건네기」 시안(2026-12-24). 카드 한 장이 종이가 되고, 몽글이 받아 우편함에 넣는다.
   끌어도 되고 단추를 눌러도 똑같이 된다. 실제로 답장을 보내지는 않는다 */
import { createRoom } from './room.mjs';
import { createPaper } from './paper.mjs';
import { createMongle } from './mongle.mjs';
import { createLetter, FLAT } from './letter.mjs';
import { createSound } from './sound.mjs';
import { snap, paperGrain } from './snap.mjs';
import { picture } from './gl.mjs';
import { Spring, clamp, mix, smooth, ease, drift } from './spring.mjs';

const $ = s => document.querySelector(s);
const ASK = new URLSearchParams(location.search), HAND = ASK.has('hand');   // hand: 시험이 시계를 손으로 돌린다
const stage = $('#stage'), deck = $('#deck'), bubble = $('#bubble'), backBtn = $('#back'), live = $('#live');
const calm = matchMedia('(prefers-reduced-motion:reduce)');

/* 손님과 가게는 모두 지어낸 것이다(미리 보기의 가게와 같다) */
const MAILS = [
  { who: '김서연', title: '김서연님 케이크 문의', ask: '이번 주 토요일 오후 3시에 딸기 케이크 1호 하나 받을 수 있을까요? 아이 생일이라 이름을 적고 싶어요.',
    body: '안녕하세요, 문의 주셔서 감사합니다.\n12월 26일 토요일 오후 3시에 딸기 케이크 1호를 준비해 드릴 수 있습니다. 금액은 42,000원입니다.\n케이크에 적을 이름을 알려 주시면 바로 예약해 두겠습니다.', say: '부쳤어! 생일 케이크라니, 내가 다 설렌다.' },
  { who: '한빛상사', title: '한빛상사 단체 주문 문의', ask: '다음 주 월요일 오전에 회사로 치즈 케이크 1호 두 개를 받고 싶습니다. 세금계산서도 되나요?',
    body: '안녕하세요, 문의 주셔서 감사합니다.\n12월 28일 월요일 오전에 치즈 케이크 1호 두 개를 준비해 드릴 수 있습니다. 금액은 모두 78,000원이고 세금계산서도 발행해 드립니다.\n받으실 시각을 알려 주세요.', say: '이것도 부쳤어! 두 개면 다 같이 먹겠다.' },
  { who: '이지은', title: '이지은님 픽업 시간 문의', ask: '내일 오후 3시에 찾기로 한 치즈 케이크, 5시에 가도 괜찮을까요?',
    body: '안녕하세요, 이지은님.\n내일 오후 5시에 오셔도 괜찮습니다. 케이크는 냉장고에 잘 넣어 두겠습니다.\n조심히 오세요.', say: '다 부쳤다! 오늘 답장 끝이야.' },
];

const sound = createSound({ bank: ['소리/종이와우편함.flac', '소리/자리.json'], files: { curious: '소리/mongle_curious.mp3', happy: '소리/mongle_happy.mp3', hello: '소리/mongle_hello.mp3' }, on: localStorage.getItem('손맛소리') !== '끔' });

let room, paper, mongle, W = 1, H = 1, S = 1, dpr = 1, narrow = false, home = { x: 0, y: 0, w: 400, h: 560 };
let pile = MAILS.map((_, i) => i), sent = [], cards = [], letters = [], held = null, now = 0, told = false, grain = null, grainUrl = '';
const box = { shear: new Spring(0, 5.2, 0.2), tall: new Spring(1, 6.4, 0.24), flap: new Spring(0, 8.5, 0.62), hit: 0 };
const flag = { up: new Spring(0, 4.7, 0.36), open: new Spring(0, 3.6, 0.34), lean: new Spring(0, 3.1, 0.16), wave: 0, phase: 0 };
const lens = { x: new Spring(0, 1.1, 1), y: new Spring(0, 1.1, 1) }, tip = { x: new Spring(0, 5, 0.55), y: new Spring(0, 5, 0.55), up: new Spring(0, 5, 0.7) };
const mouse = { x: -1, y: -1, at: -9, inside: false, vx: 0, vy: 0 };
const peek = new Spring(0, 5.2, 0.62);   // 우편함에 손을 올리면 방금 넣은 편지가 모서리를 내민다
const say = { until: 0, x: new Spring(0, 5, 0.8), y: new Spring(0, 5, 0.72), next: null };

/* ── 말 ── */
function speak(text, ms = 3200) {
  bubble.firstElementChild.textContent = text; say.half = bubble.firstElementChild.offsetWidth / 2;
  bubble.classList.add('on');
  say.until = now + ms / 1000; say.next = null;
}
const hush = () => { say.until = 0; bubble.classList.remove('on'); };

/* ── 카드 ── */
const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text) n.textContent = text; return n; };
function build() {
  deck.replaceChildren();
  cards = MAILS.map((m, i) => {
    const c = el('article', 'card'), top = el('div', 'c-top'), text = el('p', 'c-text', m.body), act = el('div', 'c-act'), go = el('button', 'go', '몽글에게 건네기'), fix = el('button', 'fix', '고치기');
    go.type = fix.type = 'button';
    top.append(el('b', '', '몽글이 쓴 답장'), el('span', '', `${i + 1} / ${MAILS.length}`));
    act.append(go, fix);
    c.append(top, el('h2', '', m.title), el('blockquote', '', m.ask), text, act);
    c.dataset.i = i;
    c.style.backgroundImage = `url(${grainUrl})`; c.style.backgroundSize = '128px';
    go.addEventListener('click', () => give(i));
    go.addEventListener('keydown', e => { if (e.repeat) e.preventDefault(); });   // 글쇠를 누르고 있어도 한 통만 나간다
    fix.addEventListener('click', () => edit(i, !text.isContentEditable));
    deck.append(c);
    return Object.assign(c, { text, fix, go });
  });
  order();
}
function order() {
  cards.forEach((c, i) => {
    const d = pile.indexOf(i);
    c.dataset.d = d < 0 ? 'x' : Math.min(d, 2);
    c.style.zIndex = d < 0 ? 0 : 10 - d;
    c.hidden = d < 0 || d > 2;
    c.inert = d !== 0;
    if (d !== 0) { c.style.transform = ''; c.classList.remove('live'); }
  });
}
/* 카드의 그림을 종이에 옮겨 둔다. 기울거나 물러난 카드도 반듯이 놓고 찍는다 */
function print(i) {
  const c = cards[i], was = c.getAttribute('style'), cls = c.className, d = c.dataset.d, hide = c.hidden;
  c.hidden = false; c.className = 'card live print'; c.dataset.d = 0; c.style.transform = 'none';
  const k = Math.max(2, dpr), full = snap(c, { scale: k, grain }), bare = snap(c, { scale: k, skip: '.c-act,.c-top span', grain });
  c.setAttribute('style', was); c.className = cls; c.dataset.d = d; c.hidden = hide;
  paper.keep(i, full, bare); stale.delete(i);
}
const stale = new Set();
let printing = 0;
function edit(i, on) {
  const c = cards[i];
  c.classList.toggle('fixing', on);
  c.fix.textContent = on ? '다 고쳤어요' : '고치기';
  if (on) { c.text.setAttribute('contenteditable', 'plaintext-only'); c.text.focus(); const r = document.createRange(); r.selectNodeContents(c.text); r.collapse(false); getSelection().removeAllRanges(); getSelection().addRange(r); }
  else { c.text.removeAttribute('contenteditable'); getSelection().removeAllRanges(); MAILS[i].body = c.text.innerText.trim(); c.text.textContent = MAILS[i].body; print(i); }
}

/* ── 자리 ── */
function fit() {
  if (!stage.clientWidth) return;   // 「지금 판」을 보는 동안에는 자리가 없다
  W = stage.clientWidth; H = stage.clientHeight; dpr = Math.min(2, Math.max(1, devicePixelRatio || 1)); narrow = innerWidth <= 860;
  const d = { x: deck.offsetLeft, y: deck.offsetTop, w: deck.offsetWidth, h: deck.offsetHeight }, r = deck.getBoundingClientRect(), s = stage.getBoundingClientRect();
  home = { x: r.left - s.left, y: r.top - s.top, w: d.w, h: d.h };
  let ox, oy;
  if (narrow) {
    S = Math.max((W + 16) / 2304, Math.min(W * 0.94 / 720, (home.y - 96) / 400), (H + clamp(home.y * 0.28, 28, 62) - home.y) / 995);   // 마지막 것은 작은 창에서도 눈이 카드 위로 나오게 하는 크기
    ox = W / 2 - 898 * S; oy = home.y * 0.62 - 725 * S;
  } else {
    const tall = Math.max(H, Math.min(W * 1720 / 3200, H * 1.13, (H - 68) / 0.79));
    S = Math.max((W + 20) / 2304, 1.55 * tall / 1720);
    ox = home.x * 0.525 - 900 * S; oy = H * 0.545 - 725 * S;
  }
  view.ox = clamp(ox, W + 10 - 2304 * S, -10); view.oy = clamp(oy, H + 10 - 1720 * S, -10);
  room.size(W, H, dpr); paper.size(W, H, dpr);
  room.aim(S, view.ox, view.oy);
  const [bx0, by0] = room.toScreen([1030, 500]), [bx1, by1] = room.toScreen([1222, 782]);
  Object.assign(backBtn.style, { left: `${bx0}px`, top: `${by0}px`, width: `${bx1 - bx0}px`, height: `${by1 - by0}px` });
  for (const L of letters) { L.p.w = home.w; L.p.h = home.h; }
  cards.forEach((_, i) => stale.add(i));
  clearTimeout(printing); printing = setTimeout(() => { if (stage.clientWidth) [...stale].forEach(print); warm(); }, 140);
}
const view = { ox: 0, oy: 0 };
/* 처음 쥘 때 멈칫하지 않게, 종이를 그리는 셈틀과 소리를 미리 데워 둔다 */
let hot = false;
function warm() {
  if (hot) return;
  hot = true;
  const L = createLetter(0, home.w, home.h);
  Object.assign(L.p, { x: -4000, y: 0, up: 1, env: 0.6, fold: 0.5, thick: 3 });
  paper.draw(L.p); paper.clear();
  (window.requestIdleCallback || setTimeout)(() => { if (sound.on) sound.build(); });
}
/* 눕힌 봉투의 크기와 돈 각: 구운 방의 원근 그대로 */
const lying = axis => { const y = axis[1] / Math.cos(FLAT); return { s: Math.hypot(axis[0], y) * S * room.place.letter.w / home.w, spin: Math.atan2(y, axis[0]) }; };
const headSpot = () => { const [x, y] = room.toScreen(bend_(room.place.head)); return { x, y: y + 5 * S, ...lying(room.place.headX), roll: mongle.out.pose[1] * 0.0032, rx: FLAT }; };
let bend_ = p => p;
const slotSpot = far => { const p = room.at.slot.at, h = room.place.letter.h, [x, y] = room.toScreen(room.project([p[0], p[1] + far * h, p[2] + 0.004])); return { x, y, ...lying(room.place.slotX), roll: 0, rx: FLAT }; };
function slotCut() {
  const [qx, qy] = room.toScreen(room.place.slot), [ax, ay] = room.place.slotX, m = Math.hypot(ax, ay);
  let nx = -ay / m, ny = ax / m;
  if (nx * room.place.slotY[0] + ny * room.place.slotY[1] < 0) { nx = -nx; ny = -ny; }
  return [nx, ny, -(nx * qx + ny * qy)];
}

/* ── 편지의 차례 ── */
function lift(i, x, y, viaHand) {
  const c = cards[i], u = clamp((x - home.x) / home.w), v = clamp((y - home.y) / home.h), L = createLetter(i, home.w, home.h);
  if (stale.has(i)) print(i);
  L.hold(x, y, u, v, viaHand ? [-tip.x.x, tip.y.x] : [0, 0]);
  L.p.shade = 1;
  letters.push(L);
  c.classList.add('out'); c.classList.remove('live'); c.style.transform = '';
  tip.x.set(0); tip.y.set(0); tip.up.set(0);
  const under = cards[pile[1]];
  under?.classList.add('soon');
  sound.say('pick', viaHand ? 1 : 0.8);
  return L;
}
/* 글쇠로 부치는 사람의 초점은 다음 편지로 따라간다 */
let keyed = false;
const onward = () => { if (keyed) cards[pile[0]]?.go.focus({ preventScroll: true }); };
function give(i) {
  if (pile[0] !== i || held) return;
  keyed = cards[i].contains(document.activeElement);
  sound.wake();
  if (cards[i].text.isContentEditable) edit(i, false);
  if (calm.matches) return quiet(i);
  const L = lift(i, home.x + home.w / 2, home.y + home.h / 2, false);
  L.p.gu = 0.5; L.p.gv = 0.5;
  leave(L); onward();
  L.go('give', { T: 0.62, arc: 74 * S, slow: true });
}
/* 움직임을 줄인 설정: 날고 튀는 대신 흐려지고, 깃발만 서 있다 */
function quiet(i) {
  if (sent.includes(i) || cards[i].classList.contains('fade')) return;
  cards[i].classList.add('fade'); hush();
  after(0.2, () => {
    letters = letters.filter(L => L.id !== i); pile = pile.filter(x => x !== i); sent.push(i);
    cards[i].classList.remove('fade', 'out'); order(); onward(); sound.say('box', 0.8);
    flag.up.set(1); flag.open.set(1); flag.since = now; backBtn.hidden = false;
    cheer(i);
  });
}
/* 더미에서 빠진다: 아래 편지가 올라온다 */
function leave(L) {
  hush();   // 앞서 하던 말은 거둔다. 머리에 얹힐 봉투의 자리다
  pile = pile.filter(i => i !== L.id);
  order();
  cards.forEach(c => c.classList.remove('soon'));
}
function putBack(L) {
  letters = letters.filter(x => x !== L);
  const c = cards[L.id];
  c.classList.remove('out');
  order(); cards.forEach(x => x.classList.remove('soon'));   // 덮일 때까지는 밑의 편지도 글이 보인다
}
function release(L, x, y) {
  const [vx, vy] = L.v, qx = x + vx * 0.13, qy = y + vy * 0.13, [mx, my] = room.toScreen(room.place.face), [bx, by] = room.toScreen(room.place.boxAt), reach = 235 * S;
  const seg = (px, py) => { const dx = qx - x, dy = qy - y, m = dx * dx + dy * dy, t = m ? clamp(((px - x) * dx + (py - y) * dy) / m) : 0; return Math.hypot(px - x - dx * t, py - y - dy * t); };
  const speed = Math.hypot(vx, vy), toward = speed > 700 && ((mx - x) * vx + (my - y) * vy) / (speed * (Math.hypot(mx - x, my - y) || 1)) > 0.86;
  const moved = Math.hypot(x - L.sx, y - L.sy);
  if (moved > 24 && seg(bx, by) < 92 * S && Math.hypot(qx - bx, qy - by) < Math.hypot(qx - mx, qy - my)) { if (calm.matches) return quiet(L.id); leave(L); L.direct = true; L.go('toss', { T: clamp(Math.hypot(bx - x, by - y) / 2200, 0.16, 0.3), arc: 26 * S }); return; }
  if (moved > 24 && (seg(mx, my) < reach || toward)) { if (calm.matches) return quiet(L.id); const d = Math.hypot(mx - x, my - y); leave(L); L.go('give', { T: clamp(d / 2100, 0.12, 0.34), arc: clamp(d * 0.16, 14, 84) }); return; }
  L.nearFrom = clamp(L.near || 0.0001);
  L.go('back');
}
/* 우편함에서 도로 꺼낸다 */
function undo() {
  const i = sent.at(-1);
  if (i === undefined || held || letters.some(L => L.phase !== 'back')) return;
  sound.wake();
  sent.pop(); $('.end')?.remove();
  if (calm.matches) { pile = [i, ...pile]; order(); sound.say('pat', 0.8); if (!sent.length) lower(); taken(i); return; }
  const L = createLetter(i, home.w, home.h), far = peekAt(), a = slotSpot(far);
  Object.assign(L.p, { ...a, gu: 0.5, gv: 0.25, fold: 1, env: 1, up: 1, shade: 0, ui: 0, thick: 4, deep: 4200, kx: 0, ky: 0, ry: 0, wave: 0, cut: slotCut() });
  letters.push(L);
  L.go('out', { far });
  hush();
  if (peek.x < 0.3) { box.flap.v += 10; sound.say('lid'); }
  box.flap.to = 1; peek.set(0);
  if (!sent.length) lower();
  mongle.kick(0.5);
}
function lower() { flag.up.to = 0; flag.up.tune(6.5, 1); flag.open.to = 0; backBtn.hidden = true; if (calm.matches) { flag.up.set(0); flag.open.set(0); } }
function taken(i) { speak('다시 꺼냈어. 고치고 또 줘!', 2800); cards[i].go.focus({ preventScroll: true }); live.textContent = `${MAILS[i].who}님께 부친 답장을 도로 꺼냈습니다.`; }

const PHASE = {
  give(L, dt) {
    const T = L.plan.T, to = headSpot();
    const end = L.fly(dt, T, to, L.plan.arc, L.plan.slow ? { foldBy: 0.52, envFrom: 0.42, envBy: 0.66, curve: 'io' } : { foldBy: 0.5, envFrom: 0.2, envBy: 0.6 });
    if (L.plan.slow && !L.folded && L.t > T * 0.36) { L.folded = true; sound.say('fold', 0.9); }
    if (end) {
      L.go('head'); mongle.kick(-3.3); mongle.sway((L.p.x < room.toScreen(room.place.head)[0] ? 1 : -1) * 34); sound.say('felt', 1);
      L.wob = new Spring(0, 5.5, 0.2); L.wob.v = 2.6; L.tilt = new Spring(0, 4.4, 0.18); L.tilt.v = 1.5;
    }
  },
  head(L, dt) {
    L.t += dt;
    const a = headSpot(), wob = L.wob.step(dt), til = L.tilt.step(dt);
    Object.assign(L.p, { x: a.x, y: a.y, s: a.s, spin: a.spin + til * 0.5, rx: a.rx - wob * 0.5, ry: til * 0.4, roll: a.roll + til * 0.3, fold: 1, env: 1, gu: 0.5, gv: 0.25, kx: 0, ky: 0, wave: 0, shade: 0, ui: 0, thick: 4 * S / 0.745, deep: 4200 });
    if (!L.crouch && L.t > 0.25) { L.crouch = true; mongle.reach(-0.15, 9); }
    if (L.t > 0.36) {
      mongle.reach(0, 0); mongle.kick(4.4); mongle.jump(330);
      L.go('toss', { T: 0.46, arc: 128 * S }); sound.say('toss', 1);
    }
  },
  toss(L, dt) {
    const T = L.plan.T, to = slotSpot(-0.62), u = clamp((L.t + dt) / T), up = L.plan.arc;
    if (L.direct) L.fly(dt, T, to, up, { foldBy: 0.5, envFrom: 0.1, envBy: 0.5 });
    else {
      L.t += dt;
      const A = L.from, p = L.p, face = Math.sin(Math.PI * smooth(0.02, 0.96, u));
      p.x = mix(A.x, to.x, u); p.y = mix(A.y, to.y, u) - up * 4 * u * (1 - u);
      if (u < 0.4) p.y = Math.min(p.y, headSpot().y);   // 솟는 머리가 편지를 밀어 올린다
      p.s = mix(A.s, to.s, u) * (1 + 0.16 * face);
      p.rx = mix(A.rx, to.rx, u) * (1 - 0.86 * face) + 0.06 * face; p.ry = 0.34 * Math.sin(Math.PI * 2 * u) * face; p.roll = mix(A.roll, 0, u) + 0.24 * Math.sin(Math.PI * 1.6 * u + 0.35) * face; p.spin = mix(A.spin, to.spin, u);
      p.kx = 0; p.thick = mix(4, 1.5, face) * S / 0.745; p.shade = 0.5 * face; p.up = 0.4; p.deep = mix(4200, 1700, face);
    }
    if (!L.open && L.t > T - 0.13) { L.open = true; box.flap.tune(8.5, 0.62); box.flap.to = 1; box.flap.v += 8; box.shear.v -= 26; }
    if (u >= 1) { L.go('in'); L.p.cut = slotCut(); sound.say('slot', 1); }
  },
  in(L, dt) {
    L.t += dt;
    const u = clamp(L.t / 0.125), a = slotSpot(mix(-0.62, 0.75, u * (0.7 + 0.3 * u)));
    Object.assign(L.p, { x: a.x, y: a.y, s: a.s, spin: a.spin, rx: a.rx, ry: 0, roll: 0, fold: 1, env: 1, gu: 0.5, gv: 0.25, shade: 0, thick: 4 * S / 0.745, deep: 4200, cut: slotCut() });
    if (u >= 1) {
      letters = letters.filter(x => x !== L);
      sent.push(L.id);
      cards[L.id].classList.remove('out');
      box.flap.to = 0; box.flap.tune(5.6, 0.3); box.shear.v += 150; box.tall.v -= 1.15;
      after(0.14, () => sound.say('drop', 1));   // 편지가 바닥에 닿는다. 덮개 소리는 덮개가 부딪을 때 난다
      after(0.28, () => raise());
      after(0.62, () => cheer(L.id, L.direct));
    }
  },
  out(L, dt) {
    L.t += dt;
    const u = clamp(L.t / 0.17);
    if (u < 1) { const a = slotSpot(mix(L.plan.far, -0.72, ease.out(u))); Object.assign(L.p, { x: a.x, y: a.y, s: a.s, spin: a.spin, rx: a.rx, cut: slotCut() }); if (!L.heard && u > 0.1) { L.heard = true; sound.say('slot', 0.8); } return; }
    L.p.cut = null;
    L.go('home', { T: 0.6 });
    box.flap.to = 0; box.flap.tune(10, 0.3); box.shear.v -= 90;
    cards[L.id].classList.add('out');
    pile = [L.id, ...pile]; order(); cards[pile[1]]?.classList.add('soon');
  },
  home(L, dt) {
    L.t += dt;
    const u = clamp(L.t / L.plan.T), e = ease.io(u), A = L.from, p = L.p, open = smooth(0.3, 0.86, u);
    p.x = mix(A.x, home.x + home.w / 2, e); p.y = mix(A.y, home.y + home.h * mix(0.25, 0.5, open), e) - 86 * S * 4 * u * (1 - u);
    p.s = mix(A.s, 1, ease.sine(smooth(0.04, 0.92, u))); p.fold = 1 - open; p.env = 1 - smooth(0.16, 0.4, u); p.gv = mix(0.25, 0.5, open);
    p.rx = mix(A.rx, 0, smooth(0, 0.42, u)); p.spin = mix(A.spin, 0, smooth(0, 0.5, u)); p.roll = 0.16 * Math.sin(Math.PI * u); p.ry = -0.3 * Math.sin(Math.PI * u);
    p.ky = 0.0011 * Math.sin(Math.PI * smooth(0.4, 1, u)); p.shade = smooth(0.1, 0.5, u); p.up = 1 - smooth(0.7, 1, u); p.deep = mix(4200, 1500, e); p.ui = smooth(0.82, 1, u); p.thick = 3 * p.env;
    if (!L.heard2 && u > 0.36) { L.heard2 = true; sound.say('fold', 0.6); }
    if (u >= 1) { sound.say('pat', 0.8); putBack(L); taken(L.id); }
  },
  back(L, dt) { const r = L.back(dt, home); if (r.touch) sound.say('pat', clamp(0.35 + L.speed / 1800, 0.35, 1)); if (r.settled) putBack(L); },
};
function raise() {
  const first = flag.up.to < 1;
  flag.since = now;
  flag.up.tune(4.7, 0.34); flag.up.to = 1; flag.open.to = 1; flag.wave = 7;
  if (first) flag.up.v += 9; else { flag.up.v += 2.2; flag.lean.v += 9; }
  flag.lean.v += 7;
  box.tall.v += 0.55;
  sound.say('flag', 1, sent.length - 1);
  backBtn.hidden = false;
}
function cheer(i, direct) {
  if (!calm.matches) { mongle.kick(2.1); mongle.jump(250); }
  const done = !pile.length && !letters.length;
  if (!told || done) sound.voice('happy', 0.2);   // 목소리는 첫 통과 마지막 통에만. 통마다 나면 소란스럽다
  speak(direct && !done ? '오, 직접 넣었네? 빠르다!' : MAILS[i].say, told || done ? 3400 : 2700);
  if (!told && !done) { told = true; say.next = { at: now + 2.75, text: '잘못 부쳤으면 우편함을 눌러. 내가 도로 꺼내 줄게.' }; }
  live.textContent = `${MAILS[i].who}님께 쓴 답장을 우편함에 넣었습니다.`;
  if (done) after(0.5, finish);
}
function finish() {
  if (pile.length || letters.length || $('.end')) return;
  const n = el('div', 'end'), b = el('b', '', `답장 ${MAILS.length}통,\n모두 부쳤어요`), r = el('button', '', '처음부터 다시');
  b.style.whiteSpace = 'pre-line'; r.type = 'button';
  r.addEventListener('click', () => { n.remove(); restart(); });
  n.append(b, r); deck.append(n); if (keyed) r.focus({ preventScroll: true });
}
function restart() {
  pile = MAILS.map((_, i) => i); sent = []; letters = []; held = null;
  cards.forEach(c => c.classList.remove('out')); order(); onward(); lower();
  speak('답장 써 뒀어! 이리 줘, 내가 부칠게.', 3600);
}

/* 우편함에 손을 올리면 덮개가 들리고, 방금 넣은 편지가 모서리를 내민다. 막 넣은 손이 그대로 있을 때는 기다린다 */
let dwell = 0;
const peekAt = () => mix(0.62, 0.02, clamp(peek.x, 0, 1.12));
function peep(dt) {
  const can = sent.length && !backBtn.hidden && !held && !letters.some(x => x.phase !== 'back') && now - (flag.since || 0) > 0.9;
  dwell = can && backBtn.matches(':hover') && mouse.at > (flag.since || 0) + 0.8 ? dwell + dt : 0;   // 스쳐 지나가는 손에는 열리지 않는다
  const on = !!can && (backBtn.matches(':focus-visible') || dwell > 0.16);
  if (on !== backBtn.classList.contains('on')) {
    backBtn.classList.toggle('on', on);
    if (!calm.matches && can) { if (on) { box.flap.tune(6, 0.5); box.flap.to = 0.86; sound.say('lid', 0.8); } else { box.flap.tune(5.5, 0.5); box.flap.to = 0; } }
    peek.to = on && !calm.matches ? 1 : 0;
  }
  if (!can) { peek.set(0); return null; }
  if (peek.step(dt) < 0.01 && !on) return null;
  const a = slotSpot(peekAt());
  return { id: sent.at(-1), w: home.w, h: home.h, ...a, gu: 0.5, gv: 0.25, fold: 1, env: 1, up: 1, shade: 0, ui: 0, thick: 4 * S / 0.745, deep: 4200, kx: 0, ky: 0, ry: 0, wave: 0, wt: 0, light: 1, cut: slotCut() };
}

/* ── 때를 맞춰 할 일 ── */
let todo = [];
const after = (s, fn) => todo.push({ at: now + s, fn });

/* ── 손 ── */
const spot = e => { const r = stage.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
const onBody = (x, y) => { const [rx, ry] = room.toRoom([x, y]); return ((rx - 745) / 182) ** 2 + ((ry - 716) / 200) ** 2 < 1; };
let poke = null, grab = null;
stage.addEventListener('pointerdown', e => {
  if (e.button || held) return;
  sound.wake();
  const [x, y] = spot(e), c = e.target.closest?.('.card');
  if (c && c.dataset.d === '0') {
    if (e.target.closest('button') || c.classList.contains('fixing')) return;
    e.preventDefault();
    const flying = letters.find(L => L.id === +c.dataset.i);
    if (flying) return;
    grab = { id: e.pointerId, i: +c.dataset.i };
    held = lift(+c.dataset.i, x, y, true);
    held.sx = x; held.sy = y; held.px = x; held.py = y;
    stage.setPointerCapture(e.pointerId);
    stage.classList.add('press');
    mongle.kick(0.45);
    return;
  }
  /* 제자리로 돌아가는 종이도 공중에서 다시 잡을 수 있다 */
  const air = letters.find(L => L.phase === 'back' && x > L.box?.[0] && x < L.box?.[2] && y > L.box?.[1] && y < L.box?.[3]);
  if (air) {
    e.preventDefault(); held = air; grab = { id: e.pointerId, i: air.id };
    air.sx = x; air.sy = y; air.px = x; air.py = y; air.hold(x, y, clamp((x - air.p.x) / home.w + air.p.gu), clamp((y - air.p.y) / home.h + air.p.gv), [air.p.rx, air.p.ry]);
    stage.setPointerCapture(e.pointerId); stage.classList.add('press'); sound.say('pick', 0.6);
    return;
  }
  if (e.target.closest('button,.end')) return;
  if (onBody(x, y)) {
    const [rx, ry] = room.toRoom([x, y]);
    poke = { id: e.pointerId, x: rx, y: ry, n: (poke?.n || 0) + 1 };
    mongle.press(rx, ry); mongle.kick(-1.1); mongle.sway((745 - rx) * 0.35);
    sound.say('press', 1);
    stage.setPointerCapture(e.pointerId); stage.classList.add('press');
  }
});
addEventListener('pointermove', e => {
  const [x, y] = spot(e), dt = Math.max(0.004, (e.timeStamp - (mouse.stamp || 0)) / 1000), went = Math.hypot(x - mouse.x, y - mouse.y);
  mouse.vx = mix(mouse.vx, (x - mouse.x) / dt, 0.4); mouse.vy = mix(mouse.vy, (y - mouse.y) / dt, 0.4);
  mouse.x = x; mouse.y = y; mouse.stamp = e.timeStamp; mouse.at = now; mouse.inside = x >= 0 && y >= 0 && x <= W && y <= H;
  if (held && grab?.id === e.pointerId) { held.px = x; held.py = y; return; }
  if (poke?.id === e.pointerId) { const [rx, ry] = room.toRoom([x, y]), dx = rx - poke.x, dy = ry - poke.y, m = Math.hypot(dx, dy) || 1, k = 58 * (1 - Math.exp(-m / 90)) / m; mongle.drag(dx * k, dy * k); return; }
  const on = mouse.inside && !held && e.target?.closest?.('#stage') && !e.target.closest('.card,button,.end') && onBody(x, y);
  stage.classList.toggle('over', !!on);
  if (on) { const [rx, ry] = room.toRoom([x, y]); mongle.stroke(rx, ry, mouse.vx / S, mouse.vy / S); mouse.pet = now; pet.way = letters.length ? 0 : pet.way + went / S;   // 편지를 건네고 돌아 나오는 손은 쓰다듬는 것이 아니다
    if (pet.way > 85 && now - pet.at > 0.27) { sound.say('stroke', clamp(went / dt / 700, 0.4, 1)); pet.way = 0; pet.at = now; } }
});
/* 한참 쓰다듬어 주면 한마디 한다 */
const pet = { way: 0, at: -9, long: 0, next: 0, n: 0 };
function petted(dt) {
  pet.long = now - mouse.pet < 0.25 ? pet.long + dt : 0;
  if (pet.long < 0.9 || now < pet.next || bubble.classList.contains('on') || letters.length) return;
  pet.next = now + 9; speak(['헤헤, 힘난다!', '더 해 줘. 일은 내가 다 할게.'][pet.n++ % 2], 2000);
}
function drop(e) {
  if (held && grab?.id === e.pointerId) {
    const L = held; held = null; grab = null;
    stage.classList.remove('press');
    sound.drag(0);
    if (e.type === 'pointercancel') { L.nearFrom = clamp(L.near || 0.0001); L.go('back'); } else release(L, L.px, L.py);
  }
  if (poke?.id === e.pointerId) {
    mongle.let(); mongle.kick(1.3); sound.say('release', 1);
    stage.classList.remove('press');
    if (poke.n % 3 === 1 && !bubble.classList.contains('on')) { speak(['간지러워!', '왜왜, 뭐 도와줄까?', '히히, 또 해 봐.'][Math.floor(poke.n / 3) % 3], 1700); sound.voice('hello', 0.42, 2); }
    poke = { n: poke.n };
  }
}
addEventListener('pointerup', drop);
addEventListener('pointercancel', drop);
addEventListener('blur', () => { if (held) drop({ type: 'pointercancel', pointerId: grab?.id }); });
document.addEventListener('pointerleave', () => { mouse.inside = false; });
backBtn.addEventListener('click', undo);
addEventListener('keydown', e => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !document.activeElement?.isContentEditable) { e.preventDefault(); undo(); }
  if (e.key === 'Escape') { if (held) drop({ type: 'pointercancel', pointerId: grab?.id }); const c = cards[pile[0]]; if (c?.text.isContentEditable) edit(pile[0], false); }
});

/* ── 한 장 ── */
function frame(dt) {
  now += dt;
  for (const j of todo.filter(j => j.at <= now)) { todo.splice(todo.indexOf(j), 1); j.fn(); }
  if (say.next && now > say.next.at) { const n = say.next; if (!held && !letters.length) speak(n.text, 3600); say.next = null; }
  if (say.until && now > say.until) hush();

  /* 몽글이 보는 곳: 손에 들렸거나 나는 편지, 방금 선 깃발, 움직이는 손, 사장님 차례다 */
  const near0 = lying(room.place.headX), [fx, fy] = room.toScreen(room.place.face), [bx, by] = room.toScreen(room.place.boxAt);
  let close = 0;
  if (held) {
    const a = Math.hypot(held.px - fx, held.py - fy) / S, b = Math.hypot(held.px - bx, held.py - by) / S, moved = Math.hypot(held.px - held.sx, held.py - held.sy);
    const toBody = 1 - smooth(130, 560, a), toBox = (1 - smooth(70, 270, b)) * smooth(50, 170, moved);
    held.near = Math.max(toBody, toBox); close = toBody;
    const was = held.p.fold;
    held.held(dt, held.px, held.py, held.near, near0.s);
    if (was < 0.5 !== held.p.fold < 0.5) sound.say('fold', held.p.fold > 0.5 ? 1 : 0.7);
    sound.drag(held.speed * (1 - 0.6 * held.p.env));
    if (toBox > 0.75 && held.speed < 520 && box.flap.to < 0.4) { box.flap.tune(7, 0.6); box.flap.to = 0.42; sound.say('lid', 0.7); } else if (toBox < 0.5 && box.flap.to === 0.42) box.flap.to = 0;
  } else if (box.flap.to === 0.42 && !letters.some(L => L.phase === 'toss')) box.flap.to = 0;
  for (const L of [...letters]) if (L.phase !== 'held') PHASE[L.phase]?.(L, dt);

  const L = held || letters.findLast(x => x.phase !== 'back') || letters[0];
  if (L) {
    const [rx, ry] = room.toRoom([L.p.x, L.p.y]);
    if (L.phase === 'head') mongle.gaze(room.place.face[0] + 60, 300); else mongle.gaze(rx, ry);
    mouse.at = now - 1.1;
  } else if (now - (flag.since || -9) < 0.5) mongle.gaze(1160, 560);
  else if (say.until && now < say.until - 1.2) mongle.face();
  else if (mouse.inside && now - mouse.at < 1.5) { const [rx, ry] = room.toRoom([mouse.x, mouse.y]); mongle.gaze(rx, ry); } else mongle.face();
  if (held) { const side = clamp((held.px - fx) / S * 0.1, -16, 30) * close; mongle.reach(0.085 * close, side); } else if (!letters.some(x => x.phase === 'head' && x.crouch)) mongle.reach(0, 0);
  /* 편지가 몽글에게 드리우는 그늘 */
  const over = letters.find(x => (x.phase === 'held' && x.p.env > 0.05) || x.phase === 'give' || x.phase === 'head' || x.phase === 'toss');
  if (!over) mongle.load(0, 0, 60, 0);
  else if (over.phase === 'head' || over.phase === 'toss') mongle.load(room.place.head[0] + 9, room.place.head[1] + 19, 66, 0.62 * (over.phase === 'head' ? 1 : 1 - smooth(0, 0.16, over.t)));
  else { const [x, y] = room.toRoom([over.p.x, over.p.y]); mongle.load(x + 8, y + 40, 86, 0.4 * (over.phase === 'give' ? smooth(0.5, 1, over.t / over.plan.T) : over.p.env)); }
  const m = mongle.step(dt);

  /* 우편함과 깃발 */
  box.shear.step(dt); box.tall.step(dt); box.flap.step(dt);
  if (box.flap.x < 0) { const hit = -box.flap.v; if (hit > 5) sound.say('clack', clamp(hit / 24, 0.1, 1)); box.flap.v = hit > 1.2 ? hit * 0.34 : 0; box.flap.x = 0; }
  if (box.flap.x > 1.02) { box.flap.x = 1.02; box.flap.v *= -0.2; }
  flag.up.step(dt); flag.open.step(dt); flag.lean.step(dt);
  if (flag.up.to === 0 && flag.up.x < 0.02) { flag.up.x = 0; }
  flag.wave = Math.max(calm.matches ? 0 : 0.9, flag.wave * Math.exp(-dt / 0.55)); flag.phase += dt * (3.2 + flag.wave * 2.6);
  const jig = [box.shear.x, clamp(box.tall.x, 0.9, 1.1), 1 / Math.sqrt(clamp(box.tall.x, 0.9, 1.1))];

  /* 손을 따라 아주 조금 움직이는 카메라. 앞에 선 비토가 조금 더 움직여 깊이가 생긴다 */
  lens.x.to = mouse.inside && !calm.matches ? (0.5 - mouse.x / W) * 11 : 0; lens.y.to = mouse.inside && !calm.matches ? (0.5 - mouse.y / H) * 7 : 0;
  const cx = lens.x.step(dt) + (calm.matches ? 0 : 1.1 * drift(now, 0.31, 0.47, 0.83)), cy = lens.y.step(dt);
  room.aim(S, view.ox + cx, view.oy + cy);
  room.draw({ time: now, still: calm.matches ? 0 : 1, m, b: { jig, flap: box.flap.x }, f: { up: flag.up.x, open: clamp(flag.open.x, 0.04, 1.2), wave: flag.wave, lean: flag.lean.x, phase: flag.phase }, lift: clamp(m.pose[2] / 15 + Math.max(0, m.pose[0] - 1.02) * 5), front: [cx * 1.5 / S, cy * 1.2 / S] });

  /* 종이 */
  paper.clear();
  const tail = peep(dt);
  if (tail) paper.draw(tail);
  for (const x of letters) x.box = paper.draw(x.p).box;

  /* 더미 맨 위의 종이는 손이 다가오면 살짝 들려 손 쪽으로 기운다 */
  const top = cards[pile[0]];
  if (top && !top.classList.contains('out') && !top.classList.contains('fixing') && !calm.matches) {
    const u = (mouse.x - home.x) / home.w, v = (mouse.y - home.y) / home.h, over = mouse.inside && !held && u > -0.02 && u < 1.02 && v > -0.02 && v < 1.02, hint = nudge(now);
    tip.x.to = over ? (0.5 - v) * -0.085 : 0; tip.y.to = over ? (0.5 - u) * -0.11 : hint * 0.05; tip.up.to = over ? 1 : hint * 0.8;
    tip.x.step(dt); tip.y.step(dt); tip.up.step(dt);
    const busy = Math.abs(tip.x.x) + Math.abs(tip.y.x) + Math.abs(tip.up.x) > 0.002 || over;
    top.classList.toggle('live', busy);
    top.style.transform = busy ? `translate3d(0,${(-3.5 * tip.up.x).toFixed(2)}px,0) rotateX(${(-tip.x.x).toFixed(4)}rad) rotateY(${tip.y.x.toFixed(4)}rad)` : '';
    top.style.boxShadow = busy ? `0 1px 2px rgba(50,36,22,.16),${(-tip.y.x * 60).toFixed(1)}px ${(18 + 7 * tip.up.x).toFixed(1)}px ${(48 + 8 * tip.up.x).toFixed(1)}px rgba(50,36,22,.27)` : '';
  }

  petted(dt);
  /* 말풍선은 머리를 따라간다 */
  const [hx, hy] = room.toScreen(bend_([room.place.head[0], 512]));
  say.x.to = hx; say.y.to = hy - 15; say.x.step(dt); say.y.step(dt);
  const in_ = Math.min((say.half || 0) + 10, W / 2), bub = clamp(say.x.x, in_, W - in_);
  bubble.style.transform = `translate(${bub.toFixed(1)}px,${Math.max(66, say.y.x).toFixed(1)}px)`;
  bubble.style.setProperty('--tail', `${clamp(say.x.x - bub, 18 - in_, in_ - 38).toFixed(1)}px`);
}
/* 처음에 한 번, 맨 위 종이가 몽글 쪽으로 들썩인다. 옮길 수 있는 종이라는 뜻이다 */
const nudge = t => (t > 1.5 && t < 2.15 && !sent.length && !held ? Math.sin((t - 1.5) / 0.65 * Math.PI) * -1 : 0);

/* ── 열기 ── */
async function open() {
  const d = new Date(), day = ['일', '월', '화', '수', '목', '금', '토'][d.getDay()];
  $('#date').textContent = `${d.getMonth() + 1}월 ${d.getDate()}일 ${day}요일`;
  grain = paperGrain(); grainUrl = grain.toDataURL();
  await Promise.all([600, 800, 500, 700].map(w => document.fonts.load(`${w} 16px SUIT`, '가나다')).concat(document.fonts.load("600 13px 'Inter Tight'", '1 / 3')));
  const [r, letter] = await Promise.all([createRoom($('#room')), picture('그림/letter.webp')]);
  room = r; paper = createPaper($('#paper'), { letter });
  mongle = createMongle(room.place); mongle.still = calm.matches;
  const { bend } = await import('./room.mjs');
  bend_ = p => bend(mongle.out, p);
  build(); fit();
  say.x.set(room.toScreen(room.place.head)[0]); say.y.set(room.toScreen(room.place.head)[1] - 20);
  new ResizeObserver(() => { fit(); }).observe(stage);
  calm.addEventListener?.('change', () => { mongle.still = calm.matches; });
  after(0.45, () => speak('답장 써 뒀어! 이리 줘, 내가 부칠게.', 4200));
  frame(0.001);
  $('#room').classList.add('on');
  if (HAND) { window.feel = { tick: (s, n = 1) => { for (let i = 0; i < n; i++) frame(s / n); }, get state() { return { now, pile, sent, letters: letters.map(L => ({ id: L.id, phase: L.phase, t: L.t, ...L.p })), pose: mongle.out, flap: box.flap.x, flag: flag.up.x, S, home, view }; }, room, sound, mongle }; return; }
  let last = performance.now();
  const loop = t => { const dt = Math.min(0.04, (t - last) / 1000); last = t; if (dt > 0) frame(dt); requestAnimationFrame(loop); };
  requestAnimationFrame(loop);
}

/* ── 머리줄: 지금 판과 견주기, 소리 ── */
const seg = $('#seg'), old = $('#old');
seg.addEventListener('click', e => { const b = e.target.closest('[data-look]'); if (b) look(b.dataset.look); });
seg.addEventListener('keydown', e => { if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { look(e.key === 'ArrowLeft' ? 'new' : 'old'); seg.querySelector('[aria-checked=true]').focus(); } });
function look(k) {
  const was = k === 'old';
  if (was && !old.src) old.src = `${location.protocol}//${location.hostname}:${Number(location.port) + 1}/`;
  old.hidden = !was; stage.hidden = was;
  seg.style.setProperty('--i', was ? 1 : 0);
  for (const b of seg.querySelectorAll('button')) { const on = b.dataset.look === k; b.setAttribute('aria-checked', on); b.tabIndex = on ? 0 : -1; }
}
const snd = $('#snd');
const ear = on => { sound.set(on); snd.setAttribute('aria-pressed', on); snd.setAttribute('aria-label', on ? '소리 끄기' : '소리 켜기'); localStorage.setItem('손맛소리', on ? '켬' : '끔'); };
snd.addEventListener('click', () => ear(!sound.on));
snd.setAttribute('aria-pressed', sound.on);
document.addEventListener('visibilitychange', () => { if (document.hidden) sound.drag(0); });

open().catch(e => { console.error(e); const n = el('p', 'fail', '화면을 여는 데 실패했습니다. 창을 새로 고쳐 주세요.'); stage.append(n); });
