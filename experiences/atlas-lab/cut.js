/* 「한 컷」: 눈이 또렷해지는 순간에 누른다. 여덟 장을 찍는 동안 순간 맞춤 엔진이 렌즈의 링 셋을 나에게 맞춘다 */
import { FocusView } from './focus-gl.js';
import { LensView, RINGS } from './lens-gl.js';
import { ALL, CUP, CUT as W, MISS, SPOT, TAG, WIDTH, MARK, PEOPLE, SEVEN, KOREAN } from './words.js';
import { clamp, mix, calm, isWide, density, rise, button, keep, stay, lasting, parts, pause } from './parts.js';

const Flow = globalThis.SynkFlow;
const APERTURE = [.0074, .0105, .01475, .0211, .0295];          // f/8, 5.6, 4, 2.8, 2: 초점에서 벗어난 만큼 얼마나 번지나
const SECONDS = [2.6, 2.1, 1.7, 1.4, 1.1, .9];                  // 초점이 어깨에서 귀까지 지나가는 시간
const SHARP = .0018;                                            // 이보다 덜 번지면 눈이 또렷한 것이다(사진 높이에 대한 몫)
const START = { width: 2, time: 2, mark: 1 }, RING = { content: 'width', pace: 'time', support: 'mark' }, NAMES = Object.keys(START);
const ORDER = ['f08', 'm08', 'f11', 'm07', 'f09', 'm09', 'f10', 'm10'], SHARED = 'm09';
export const SPEC = Flow.defineContent({
  id: 'atlas-lab.focus', version: 1, target: .75, scale: .4, items: { levels: [1, 2, 3, 4, 5], weight: 1, start: START.width },
  knobs: [{ id: 'sweep', kind: 'pace', label: '초점 이동', values: SECONDS, start: START.time, weight: 1 }, { id: 'peak', kind: 'support', label: '초점 표시', values: ['always', 'half', 'off'], start: START.mark, weight: 1 }],
});

/* 초점이 앞에서 뒤로, 뒤에서 앞으로 흐른다. s는 눈을 지나는 때를 0으로 둔 시간(초).
 * 얼굴 둘레에서는 고르게 가고, 벗어나면 빨라지며 크게 흐려진다. 돌아오는 때는 매번 달라 박자로 외워 누를 수 없다 */
class Sweep {
  constructor(T, { rest = .25, even = false, hold = 0 } = {}) { this.even = even; this.hold = hold; this.pace(T); this.dir = -1; this.s = this.#end(); this.end = this.#end(); this.passes = 0; this.rest = rest; }
  pace(T) { const x = (this.s || 0) * (this.v || 0); this.T = T; this.v = 2.1 / T; this.s = x / this.v; if (this.end) this.end = Math.max(this.#end(), Math.abs(this.s)); }
  #end() { return 1.25 / this.v + this.T * (this.even ? .22 : .1 + Math.random() * .42); }
  get u() { const x = Math.abs(this.v * this.s); return Math.sign(this.s) * (x <= 1.25 ? x : 1.25 + (Math.exp(2.2 * (x - 1.25)) - 1) / 2.2); }
  get since() { return this.dir * this.s; }                       // 눈을 지난 뒤 흐른 시간. 지나기 전이면 -
  /* 앞으로 휙 되돌려 처음부터 다시 지나오게 한다. from은 되돌리기 시작할 자리, rest는 되돌린 뒤 쉬는 시간 */
  again({ from = this.s, rest = 0 } = {}) { this.s = from; this.back = [from, 0, rest]; this.rest = 0; return this; }
  step(dt) {
    if (this.back) { const [from, k, rest] = this.back, n = Math.min(1, k + dt / .34); this.dir = -1; if (!k) this.end = this.#end(); this.s = from + (this.end - from) * (n * n * (3 - 2 * n)); this.back = n < 1 ? [from, n, rest] : null; if (!this.back) this.rest = rest; return; }
    if (this.rest > 0) { this.rest -= dt; return; }
    const was = this.s; this.s += this.dir * dt; if (this.hold && was * this.s < 0) { this.s = 0; this.rest = this.hold; return; }
    if (this.since >= this.end) { this.s = this.dir * this.end; this.dir = -this.dir; this.end = this.#end(); this.passes += 1; this.rest = .1; }
  }
}

const blurOf = v => { const x = clamp(v, -.3, 4.3), a = clamp(Math.floor(x), 0, 3); return APERTURE[a] * (APERTURE[a + 1] / APERTURE[a]) ** (x - a); };
/* 초점 네모: 지금 초점이 맞은 곳을 어깨, 코, 눈, 귀 차례로 따라간다. 링의 한 칸마다 눈까지, 눈 앞까지, 안 보임 */
const trail = p => p.trail ||= [p.marks.shoulder || p.marks.sleeve, p.marks.nose, p.near, p.marks.ear || p.marks.earring || p.marks.hair].filter((m, i) => m && (i || m[2] > p.marks.nose[2] + .05));
function spot(p, u) {
  const q = trail(p), i = q.findIndex(m => u >= m[2]); if (i === 0) return [q[0][0], q[0][1], 1 - clamp((u - q[0][2]) / .3, 0, 1)]; if (i < 0) { const z = q.at(-1); return [z[0], z[1], 1 - clamp((z[2] - u) / .3, 0, 1)]; }
  const a = q[i - 1], b = q[i], k = (a[2] - u) / (a[2] - b[2]), e = k * k * k * (k * (k * 6 - 15) + 10); return [a[0] + (b[0] - a[0]) * e, a[1] + (b[1] - a[1]) * e, 1];
}
const seen = (v, u) => (2 - clamp(v, 1, 2)) * (1 - clamp(v, 0, 1) * (1 - clamp((Math.abs(u) - .09) / .16, 0, 1)));
const shown = { width: v => WIDTH[v], time: v => `${SECONDS[v]}초`, mark: v => MARK[v] };
const breath = u => 1.04 + .012 * clamp(u / 3, -1, 1);           // 진짜 렌즈처럼 초점이 움직이면 화각도 아주 조금 변한다
const sway = t => ({ dx: calm ? 0 : .0022 * Math.sin(t * .9) + .0012 * Math.sin(t * 2.3), dy: calm ? 0 : .0020 * Math.sin(t * 1.1 + 1) + .0010 * Math.sin(t * 2.7) });

export async function mountCut(root, shell) {
  const el = parts(root, ['stage', 'view', 'box', 'blink', 'sheet', 'film', 'side', 'top', 'lens', 'barrel', 'say', 'line', 'bold', 'light', 'sub', 'names', 'do', 'print', 'door']), { sound } = shell;
  const tags = Object.fromEntries([...root.querySelectorAll('.tag')].map(t => [t.dataset.ring, t])), photos = await keep(() => fetch('art/photos.json').then(r => r.json()));
  const view = new FocusView(el.view, { detail: matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 820 ? .75 : 1 }), lens = new LensView(el.barrel);
  const loads = new Map(), photoOf = k => photos.find(p => p.k === k), photoAt = i => photoOf(ORDER[i]), need = k => { if (!loads.has(k)) loads.set(k, keep(() => k === 'lens' ? lens.ready() : view.add(photoOf(k))).catch(e => { loads.delete(k); throw e; })); return loads.get(k); };
  const app = { scene: 'door', i: 0, shots: [], lens, view, now: { ...START } };
  let run, sweep, crop, frozen = null, live = null, hurry = null, born = 0, touched = false, ticket = 0, act = null, mine = null, clock = 0;
  /* 그림 판을 되찾으면 보이던 사진부터 다시 올린다 */
  const facing = () => app.scene === 'result' ? app.shots[app.pick]?.face : live ? SHARED : photoAt(app.i)?.k;
  lasting(el.view, async () => { const all = view.revive(), era = view.era, first = facing(); for (const p of all.sort((a, b) => (b.k === first) - (a.k === first))) { await stay(() => view.add(p), () => era !== view.era); app.drawn = 0; beat.length = 0; doubt = false; } });
  lasting(el.barrel, () => { if (!lens.gl) return; lens.gl = null; stay(() => lens.ready(), () => false).then(() => { lens.due = 2; lens.draw(); }); });
  let play = {}, seat = {}, box = {}, was = -1;                   // 놀이할 때의 사진 칸, 문 앞의 사진 칸, 지금 칸

  app.sweep = () => sweep; app.box = () => box;
  /* 결과에서는 사진 칸 안에 여덟 장을 고르는 단추가 들어오니, 칸 자체는 단추 노릇을 그만둔다 */
  const past = () => app.scene === 'result' || app.scene === 'people', scene = name => { app.scene = name; root.dataset.scene = name; if (past()) el.stage.removeAttribute('role'); else el.stage.setAttribute('role', 'button'); };

  /* ── 글 ─────────────────────────────── */
  function bold(text) { el.line.classList.remove('one'); el.bold.textContent = text; fit(el.bold); el.light.textContent = '\u00a0'; rise(el.bold); }
  function light(text) { el.light.textContent = text; fit(el.light); rise(el.light); }
  /* 둘째 장부터: 바뀐 점은 윗줄에 남고, 지금 할 일이 아랫줄에 굵게 들어온다 */
  function doNow() { el.line.classList.add('one'); el.bold.textContent = W.now; fit(el.bold); if (!calm) el.bold.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 360, delay: 260, easing: 'ease-out', fill: 'backwards' }); }
  /* 긴 줄은 자리에 맞게 조금 줄인다 */
  function fit(node) { node.style.fontSize = ''; if (app.scene === 'result' && node === el.light && !box.short) return; const room = el.say.clientWidth, wide = node.scrollWidth; if (wide > room) node.style.fontSize = `${Math.max(.72, room / wide * .995)}em`; }
  function below(sub, buttons = [], side = []) { el.sub.textContent = sub || ''; el.do.replaceChildren(...buttons.map(button)); el.side.replaceChildren(...side.map(button)); el.names.replaceChildren(); }
  function tag(name, value, from) {
    const b = tags[name].querySelector('b'); b.replaceChildren(shown[name](value)); if (from === undefined || from === value || past()) return;                            // 이름표 셋이 함께 서는 장면에서는 지금 값만 크게 적는다
    const i = document.createElement('i'); i.textContent = `${shown[name](from)} → `; b.prepend(i);
  }

  /* ── 자리 ───────────────────────────── */
  const L = .1026, BODY = .751, TOP = .089;                       // 렌즈 그림 안에서 몸통의 왼쪽, 폭, 위쪽 자리
  /* short는 빠듯한 화면이다. 사파리의 주소줄이 자리를 차지한 작은 휴대폰과 눕힌 휴대폰에서도 사진이 가장 크게 남도록 글과 렌즈가 양보한다 */
  function layout() {
    /* 정사각형에 가까운 화면에서도 사진을 옆에 세운다. 위아래로 쌓으면 사진이 띠처럼 납작해진다 */
    const w = root.clientWidth, h = root.clientHeight, wide = isWide(w, h) || (w >= 680 && w / h > .92), short = wide ? h <= 480 : h < 720, last = past(), many = app.scene === 'people';
    const idx = lens.spec ? lens.anchor('time').y : .451, up = (idx - TOP) * .75;                 // up: 숫자에서 몸통 위 끝까지, 그림 폭에 대한 몫
    let sy = 0, sw, sh, iw, ix, down, big, strip, tight = false;    // down: 숫자가 화면 바닥에서 떨어진 높이, strip: 여덟 장 줄의 높이
    if (wide) {
      sw = Math.round(Math.min(h * .75, w * .46)); sh = h; strip = Math.round((sw - 14) / 6) + 2; const side = w - sw, edge = clamp(side * .075, 24, 72), end = side < 420 ? 20 : 34, room = side - edge - end, top = clamp(h * (last ? .115 : .135), short ? 58 : 82, 150);
      big = clamp(Math.min(side * .0655, h * .072), 24, 64); iw = Math.min(side * .9, h * .80) / BODY; down = h < 480 ? 34 : last ? clamp(h * .165 - Math.max(0, 860 - h) * .24, 76, 190) : clamp(h * .235, 88, 230);
      /* 글 아래로 남은 높이가 모자라면 렌즈를 조금 낮게, 조금 작게 놓고, 그래도 모자라면 아래로 내린다 */
      if (last) { const free = h - top - big * (!short && !many && room < big * 15 ? 3.54 : 2.36) - (short ? many ? 105 : 62 : many ? 234 : 158), lack = down + up * iw - free; if (lack > 0) { down = Math.max(28, down - lack * .4); iw = Math.max(h * .5, (free - down) / up); down = Math.min(down, free - up * iw); } }
      ix = sw - (last ? -26 : 44) - L * iw; tight = room < 440;
      Object.assign(el.say.style, { left: `${sw + edge}px`, right: `${end}px`, top: `${top}px` }); Object.assign(el.top.style, { left: `${sw + edge}px`, right: `${end}px` }); root.style.setProperty('--room', `${room}px`);
    } else {
      const head = 48, rows = w < 640 ? 4 : 2; big = clamp(Math.min(w * .0685, h * .055), 21, 44); const line = big * 1.18, tagH = many && short ? 0 : w > 600 ? 56 : short ? 42 : 46;
      const say = line * 2 + (many ? short ? 62 + rows * 29 : 68 + rows * 30 : last ? 92 + (w < 640 && !short ? line : 0) : 30);
      strip = Math.round((w - 14) / (short ? 8 : 6)) + 2; iw = Math.min(w * .97, h * .5, (h - 200) * .62) / BODY; down = Math.max(short ? 26 : 30, iw * .07);
      sw = w; sy = head; sh = Math.round(h - head - say - tagH - up * iw - down); ix = (w - iw * BODY) / 2 - L * iw;
      const least = 150 + (last && !many ? strip : 0); if (sh < least) { down -= least - sh; sh = least; }               // 아주 낮은 창에서는 사진을 지키고 렌즈를 아래로 내린다
      Object.assign(el.say.style, { left: '20px', right: '16px', top: `${head + sh + 16}px` }); Object.assign(el.top.style, { left: '20px', right: '16px' });
    }
    const iy = h - down - idx * iw * .75; for (const [k, on] of Object.entries({ wide, short, tight, close: wide ? iw < 580 : short })) root.dataset[k] = on ? '1' : '0';
    root.style.setProperty('--big', `${big}px`); root.style.setProperty('--iw', `${iw}px`);
    Object.assign(el.lens.style, { width: `${iw}px`, height: `${iw * .75}px`, transform: `translate(${ix}px, ${iy}px)` });
    /* 문 앞: 사진이 글 위를 꽉 채운다. 눕힌 휴대폰에서는 글 오른쪽에 선다 */
    const low = wide && h < 560; play = { w, h, wide, short, strip, iw, x: 0, y: sy, sw, sh }; seat = low ? { low, x: el.door.offsetLeft + el.door.firstElementChild.offsetLeft + el.door.firstElementChild.offsetWidth + 18, h } : { low, x: 0, h: Math.max(40, el.door.offsetTop - (isWide(w, h) ? 34 : 20)) };
    view.size(w, h, density(w, h)); view.buffer(...(app.scene === 'door' ? [w / 2 - seat.x, seat.h] : [sw, sh]).map(v => v * view.k)); was = -1; app.drawn = 0; put(shell.edge());
    if (lens.spec) { lens.size(iw, iw * .75); for (const n of NAMES) { const a = lens.anchor(n); tags[n].style.left = `${a.x * iw}px`; tags[n].style.bottom = `${iw * .75 * (1 - TOP - .012)}px`; } }
    if (app.scene === 'result') hero(); if (live) live.from = live.to = [0, 0, box.sw, box.sh];      // 휴대폰을 돌리면 살아 있는 사진도 새 칸에 맞춘다
  }
  /* 문이 열린 만큼 문 앞의 칸에서 놀이할 칸으로 옮긴다. 자리가 바뀌었으면 참 */
  function put(edge) {
    if (edge === was) return false; was = edge; const k = clamp((.5 - edge) * 2, 0, 1), doorW = Math.max(play.w * (1 - edge), play.w * .42) - seat.x;
    box = { ...play, x: mix(seat.x, 0, k), y: mix(0, play.y, k), sw: mix(doorW, play.sw, k), sh: mix(seat.h, play.sh, k), k };
    Object.assign(el.stage.style, { left: `${box.x}px`, top: `${box.y}px`, width: `${box.sw}px`, height: `${box.sh}px` }); return true;
  }
  /* 화면의 칸을 그림 판의 점으로 */
  const cell = (x = 0, y = 0, w = box.sw, h = box.sh) => [box.x + x, box.y + y, w, h].map(v => Math.round(v * view.k));

  /* ── 그리기 ─────────────────────────── */
  const open = () => (frozen?.at ?? blurOf(lens.value.width)) * (frozen?.k || 1);   // 찍힌 사진은 그때의 폭으로 둔다. 링이 도는 동안 흔들리지 않게
  function frame(dt, t, edge) {
    const moved = put(edge); clock = t; slow(dt); lens.settle(); if (!sweep) return;
    /* 멈춘 장면도 세 번은 그린다. 한 번만 그린 그림을 다음 그림이 올 때까지 내보이지 않는 브라우저가 있다. 그림 판을 되찾는 동안에는 초점도 기다린다 */
    if (app.scene === 'door') { if (perform(dt) || moved) app.drawn = 0; else if (app.drawn > 2) return; } else if (app.scene === 'aim') { if (!view.has(photoAt(app.i).k)) return; if (box.k === 1) sweep.step(dt); else if (sweep.back) sweep.step(dt); if (sweep.passes === 3 && app.i === 0 && !touched) hint(); if (sweep.passes >= 6) setTimeout(() => shoot(true)); }
    if (app.scene === 'result') { if (app.drawn < 3) hero(); return; } if (live) return alive(dt, t);
    const photo = photoAt(app.i); if (!photo) return; app.drawn += 1;
    const u = frozen ? frozen.u : sweep.u; if (!frozen || app.scene === 'door') crop = view.crop(photo, { zoom: breath(u), ratio: box.sw / box.sh, ...(app.scene === 'door' ? {} : sway(t)) });
    paint({ k: photo.k, focus: u, aperture: open(), crop, time: t, slack: frozen?.slack, rect: cell() });
    if (!frozen) follow(photo, u, crop); else if (app.scene === 'door' && moved && Number(el.box.style.opacity)) showBox(photo.near, true, crop, box.sh, true);
  }
  /* 결과 화면의 살아 있는 사진: 옆에 놓인 렌즈의 값 그대로 움직인다. 작은 칸에서 화면 전체로 커졌다 돌아온다 */
  function alive(dt, t) {
    live.sweep.step(dt); const u = live.sweep.u, photo = photoOf(SHARED), m = calm ? 1 : clamp((performance.now() - live.at) / 720, 0, 1), e = m < 1 ? 1 - (1 - m) ** 4 : 1;
    const [x, y, w, h] = live.from.map((a, i) => a + (live.to[i] - a) * e), here = view.crop(photo, { zoom: breath(u) * 1.03, ratio: w / h, ...sway(t) });
    paint({ k: SHARED, focus: u, aperture: blurOf(lens.value.width), crop: here, time: t, rect: cell(x, y, w, h) }); follow(photo, u, here, [x, y, w, h]);
  }
  function grow(to, from = live?.to || to) { live = { sweep: live?.sweep || new Sweep(SECONDS[Math.round(lens.value.time)], { even: true, rest: .1, hold: 1.5 }), from, to, at: performance.now() }; }
  /* 버거운 기기에서는 표본과 점 수를 단계마다 낮춘다. 저전력 모드의 아이폰처럼 초당 30번으로 묶인 기기도 느려 보이니, 낮추기 전에 한 장을 끝까지 그려 걸린 시간을 재 본다 */
  const beat = []; let step = 0, doubt = false, heavy = false;
  function slow(dt) {
    if (heavy) { heavy = false; beat.length = 0; step += 1; [view.samples, view.scale, view.blurH] = [[48, 1, 520], [40, .8, 460], [28, .6, 380]][step - 1]; return layout(); }
    if (dt > 0) beat.push(dt); if (beat.length < 60) return; const mid = beat.sort((a, b) => a - b)[30]; beat.length = 0; doubt = mid > 1 / 42 && step < 3;
  }
  function paint(what) {
    const at = doubt ? performance.now() : 0; view.clear(); view.draw(what); if (doubt) { doubt = false; view.finish(); heavy = performance.now() - at > 14; }
  }

  /* ── 문 앞: 초점이 눈에 오면 스스로 한 장 찍어 보인다 ── */
  function show() {
    if (!sweep || calm) return Promise.resolve();
    return new Promise(done => { hideBox(); const T = SECONDS[(mine || START).time]; sweep = frozen ? new Sweep(T, { even: true }).again({ from: 0, rest: .15 }) : new Sweep(T, { even: true, rest: .3 }); frozen = null; act = { done }; });
  }
  /* 움직이는 동안에만 참. 다 찍은 뒤에는 그리지 않고 쉰다 */
  function perform(dt) {
    if (!act) return false; if (act.rest > 0) { act.rest -= dt; if (act.rest <= 0) { const { done } = act; act = null; done(); } return false; }
    sweep.step(dt); if (sweep.back || sweep.dir > 0 || sweep.s > 0) return true;
    sweep.s = 0; frozen = { u: 0 }; blink(); act.rest = 1.1; const mark = ticket; setTimeout(() => app.scene === 'door' && mark === ticket && frozen && showBox(photoAt(0).near, true), 90); return true;
  }

  /* ── 찍기 ───────────────────────────── */
  function judge(photo, u, since, T) {
    const K = blurOf(lens.value.width), near = Math.abs(u) * K, far = Math.abs(u - photo.far[2]) * K;
    if (Math.min(near, far) <= SHARP) return { hit: true, at: near <= far ? photo.near : photo.far };
    const [name, at] = Object.entries(photo.marks).sort((a, b) => Math.abs(u - a[1][2]) - Math.abs(u - b[1][2]))[0], late = since > 0, bit = Math.abs(since) <= T * .45;
    if (Math.abs(u - at[2]) * K <= .0042) return { hit: false, name, at, late, bit };
    return { hit: false, name: u > at[2] ? 'early' : Math.abs(u - photo.uz) * K < .006 ? 'behind' : 'after', late, bit };
  }
  function reaction(change, hit) {
    if (!change) return hit ? W.keepHit : W.keepMiss; const up = change.direction > 0;
    if (change.kind === 'content') return up ? W.narrow : hit ? W.wideCalm : W.wideMiss;
    if (change.kind === 'pace') return up ? W.fast : W.slow;
    return up ? W.markLess[app.now.mark] : W.markMore[app.now.mark - 1];
  }
  const missed = r => r.name === 'none' ? MISS.none : [r.bit && MISS.bit, r.late ? MISS.late : MISS.early, SPOT[r.name], MISS.end].filter(Boolean).join(' ');
  /* 찍힌 사진: 초점은 맞은 자리에 딱 붙고, 빗나갔으면 나머지가 크게 흐려져 어디가 맞았는지 한눈에 보인다 */
  const landed = (r, u) => ({ u: r.at ? r.at[2] : u, k: r.hit ? 1 : 3.2, slack: r.hit || !r.at ? 0 : .11, at: blurOf(lens.value.width) });
  const wait = ms => new Promise(done => { const id = setTimeout(done, hurry?.on ? Math.min(ms, 40) : ms); if (hurry) hurry.go = () => { hurry.on = true; clearTimeout(id); done(); }; });

  async function shoot(none = false) {
    if (app.scene !== 'aim' || box.k < 1 || sweep.back || !view.has(photoAt(app.i).k)) return; scene('shot'); const mark = ticket, left = () => mark !== ticket; hurry = { on: false, since: performance.now() };
    const photo = photoAt(app.i), u = sweep.u, r = none ? { hit: false, name: 'none' } : judge(photo, u, sweep.since, sweep.T), at = run.settings();
    frozen = landed(r, u); const shot = snap(480); app.shots.push({ canvas: shot, hit: r.hit, face: photo.k, u: frozen.u, at: frozen.at, blur: frozen.k, slack: frozen.slack, spot: r.at, eye: r.at === photo.near ? 0 : r.hit ? 1 : 2, off: Math.min(Math.abs(u), Math.abs(u - photo.far[2])) * frozen.at, was: u, lens: { ...app.now } });
    if (!none) { sound.shutter(); navigator.vibrate?.(12); blink(); } fill(el.film.children[app.i], shot);
    const out = run.observe({ outcome: r.hit ? 'success' : (none || r.late || app.now.width === 0) && app.now.time > 0 ? 'timeout' : 'fail', pressure: none ? 1.2 : Math.min(1.3, .42 + .2 * sweep.passes), level: at.level, assisted: false, latencyMs: Math.min(600000, Math.round(performance.now() - born)) });
    const twice = r.hit && app.shots.at(-2)?.hit; app.last = { ...r, u, since: sweep.since, change: out.change };
    bold(r.hit ? twice ? W.hitAgain : W.hit : missed(r));
    await wait(110); if (left()) return; if (r.at) showBox(r.at, r.hit); if (r.hit) sound.confirm();
    await wait(700); if (left()) return; light(reaction(out.change, r.hit)); if (out.change) await turn(out.change); if (left()) return;
    await wait(out.change ? 1250 : 1000); if (left()) return; if (app.i + 1 < ORDER.length) await stay(() => need(ORDER[app.i + 1]), left); if (left()) return; hideBox();
    const li = el.film.children[app.i], paper = snap(700); hurry = null; next(); await fly(paper, li);
  }

  /* 바뀐 링의 이름표는 잠깐 섰다가 내려간다. 그사이 같은 링이 또 바뀌면 처음부터 다시 센다 */
  const off = {}; function hush() { for (const n of NAMES) { clearTimeout(off[n]); tags[n].classList.remove('on'); } }
  async function turn(change) {
    const name = RING[change.kind], from = app.now[name], to = clamp(from + change.direction, 0, RINGS[name].marks.length - 1); app.now[name] = to;
    tags[name].classList.add('on'); tag(name, to, from); clearTimeout(off[name]); off[name] = setTimeout(() => { tags[name].classList.remove('on'); tag(name, app.now[name]); }, 2600);
    await lens.turn(name, to, { calm, click: end => sound.click(end) });
  }

  function next() {
    app.i += 1; for (const [j, li] of [...el.film.children].entries()) li.classList.toggle('now', j === app.i);
    if (app.i >= ORDER.length) return void results();
    frozen = null; sweep = new Sweep(SECONDS[app.now.time], { rest: .42 }); doNow(); born = performance.now(); scene('aim');
  }

  /* ── 화면 효과 ───────────────────────── */
  function blink() { el.blink.animate([{ opacity: 1 }, { opacity: 1, offset: .56 }, { opacity: 0 }], { duration: calm ? 60 : 135 }); }
  function showBox([x, y], hit, c = crop, tall = box.sh, quiet = false) {
    const w = Math.min(.155 * box.sw / c[2], box.sw * .3), h = w * .7, px = (x - c[0]) / c[2] * box.sw, py = (y - c[1]) / c[3] * tall; el.box.classList.toggle('hit', !!hit);
    Object.assign(el.box.style, { width: `${w}px`, height: `${h}px`, transform: `translate(${px - w / 2}px, ${py - h / 2}px)`, opacity: 1 });
    if (!calm && !quiet) el.box.animate([{ opacity: 0, transform: `translate(${px - w * .72}px, ${py - h * .72}px) scale(1.44)` }, { opacity: 1, transform: `translate(${px - w / 2}px, ${py - h / 2}px)` }], { duration: 240, easing: 'cubic-bezier(.22,1,.36,1)' });
  }
  function hideBox() { el.box.style.opacity = 0; }
  function follow(photo, u, [cx, cy, cw, ch], [x, y, w, h] = [0, 0, box.sw, box.sh]) {
    const [px, py, on] = spot(photo, u), bw = Math.min(.155 * w / cw, w * .3), bh = bw * .7; el.box.classList.add('hit');
    Object.assign(el.box.style, { width: `${bw}px`, height: `${bh}px`, transform: `translate(${x + (px - cx) / cw * w - bw / 2}px, ${y + (py - cy) / ch * h - bh / 2}px)`, opacity: app.scene === 'door' ? 0 : on * seen(lens.value.mark, u) });
  }
  /* 지금 보이는 그대로 뜬다 */
  function snap(width) {
    view.clear(); view.draw({ k: photoAt(app.i).k, focus: frozen.u, aperture: open(), crop, time: clock, slack: frozen.slack, rect: cell() }); const c = document.createElement('canvas'); c.width = width; c.height = Math.round(width * box.sh / box.sw); c.getContext('2d').drawImage(el.view, ...cell(), 0, 0, c.width, c.height); return c;
  }
  /* 찍힌 사진이 작아지며 필름 칸으로 들어간다 */
  async function fly(paper, li) {
    const p = el.print; p.width = paper.width; p.height = paper.height; p.getContext('2d').drawImage(paper, 0, 0); const r = li.getBoundingClientRect(); if (calm) return;
    p.style.display = 'block'; sound.slide();
    await p.animate([{ left: `${box.x}px`, top: `${box.y}px`, width: `${box.sw}px`, height: `${box.sh}px` }, { left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px` }], { duration: 520, easing: 'cubic-bezier(.5,.02,.12,1)', fill: 'both' }).finished; p.style.display = 'none';
  }
  function fill(li, shot) { const c = document.createElement('canvas'); c.width = 120; c.height = 160; cover(c, shot); li.replaceChildren(c); }
  function cover(c, from) { const k = Math.max(c.width / from.width, c.height / from.height), w = c.width / k, h = c.height / k; c.getContext('2d').drawImage(from, (from.width - w) / 2, (from.height - h) * .3, w, h, 0, 0, c.width, c.height); }

  /* ── 결과: 가장 잘 나온 한 장과 내 여덟 장, 그리고 같은 렌즈로 시작한 일곱 사람 ── */
  const changed = () => NAMES.filter(n => START[n] !== app.now[n]);
  function results() {
    frozen = null; app.last = null; mine = { ...app.now }; shell.finish('cut'); const mark = ticket;
    setTimeout(() => {
      if (mark !== ticket) return; hush(); scene('result'); app.pick = best(); el.sheet.replaceChildren(...app.shots.map((s, j) => { const b = button(['', () => { sound.click(true); pick(j); }]); b.setAttribute('aria-label', W.nth(j + 1)); b.append(s.canvas); return b; })); el.sheet.hidden = false; layout(); report(); pick(app.pick);
      if (!calm) [...el.sheet.children].forEach((c, j) => { const from = el.film.children[j].getBoundingClientRect(), to = c.getBoundingClientRect(); c.animate([{ transform: `translate(${from.left - to.left}px, ${from.top - to.top}px) scale(${from.width / to.width}, ${from.height / to.height})`, transformOrigin: '0 0', opacity: .2 }, { transform: 'none', transformOrigin: '0 0', opacity: 1 }], { duration: 760, delay: j * 45, easing: 'cubic-bezier(.22,1,.36,1)', fill: 'backwards' }); });
      rewind();
    }, calm ? 0 : 560);
  }
  function report() {
    live = null; const same = !changed().length, both = shell.both(); bold(both ? ALL.bothBold : same ? W.sameBold : W.endBold); light(same && !both ? W.sameLight : W.endLight);
    below('', [[ALL.korean, KOREAN, 'main'], [W.others, people, 'more']], [[W.again, () => { sound.wake(); begin(); }], [both ? CUP.again : W.other, () => shell.go('cup')]]);
  }
  /* 처음 렌즈로 되감았다가 지금 렌즈로 다시 돌린다 */
  async function rewind() {
    const mark = ticket, to = { ...app.now }, moved = changed(), here = () => mark === ticket && app.scene === 'result'; for (const n of NAMES) tag(n, to[n], START[n]);
    await pause(700); if (!here()) return; await Promise.all(moved.map(n => lens.turn(n, START[n], { ms: 420, calm }))); await pause(520);
    for (const n of moved) { if (!here()) return; tags[n].classList.add('on'); await lens.turn(n, to[n], { ms: 760, calm, click: end => sound.click(end) }); await pause(240); }
    await pause(900); for (const n of moved) tags[n].classList.remove('on');
  }

  /* 눈에 딱 맞은 장 가운데 마지막, 없으면 눈이 가장 덜 흐린 장 */
  function best() { const all = app.shots.map((s, j) => [s.eye, s.eye < 2 ? -j : s.off, j]).sort((a, b) => a[0] - b[0] || a[1] - b[1]); return all[0][2]; }
  const room = () => box.sh - box.strip;                          // 큰 사진의 높이. 나머지는 여덟 장의 줄
  /* 고른 한 장을 찍힌 그대로 크게 그린다 */
  function hero() {
    const s = app.shots[app.pick], h = room(); app.drawn += 1; s.view = view.crop(photoOf(s.face), { zoom: 1.04, ratio: box.sw / h }); view.clear();
    view.draw({ k: s.face, focus: s.u, aperture: s.at * s.blur, slack: s.slack, crop: s.view, time: 0, rect: cell(0, 0, box.sw, h) });
  }
  let shade = 0;
  function pick(j) {
    app.pick = j; app.drawn = 0; [...el.sheet.children].forEach((b, i) => { b.classList.toggle('on', i === j); b.setAttribute('aria-pressed', String(i === j)); }); hero(); clearTimeout(shade); hideBox();
    const s = app.shots[j]; if (!calm) el.view.animate([{ opacity: .3 }, { opacity: 1 }], { duration: 300, easing: 'ease-out' }); if (s.spot) { showBox(s.spot, s.hit, s.view, room()); shade = setTimeout(() => app.scene === 'result' && hideBox(), 1700); }
  }

  /* 일곱 사람: 사진 한 장을 고른 사람의 렌즈로 본다. 손대기 전에는 스스로 한 사람씩 보여 준다 */
  let tour = 0;
  /* 처음 렌즈와 견준 모습을 가장 많이 바뀐 것부터 두 조각으로 말한다 */
  function describe(at) {
    const w = START.width - at.width, t = START.time - at.time, m = START.mark - at.mark;
    return [[Math.abs(w), w > 1 ? W.width2 : w > 0 ? W.width1 : W.width0], [Math.abs(t), t > 1 ? W.time2 : t > 0 ? W.time1 : W.time0], [Math.abs(m) * .9, m > 0 ? W.mark1 : W.mark0]].map((x, i) => [...x, i]).filter(x => x[0]).sort((a, b) => b[0] - a[0]).slice(0, 2).sort((a, b) => a[2] - b[2]).map(x => x[1]).join(', ').replace(/^(?=.)/, `${W.than} `) || W.allSame;
  }
  /* 안내 말이 빠듯한 화면에서 한 줄에 안 들어가면 짧은 말로 바꾼다 */
  function note() { el.sub.textContent = W.peopleNote; if ((box.wide || box.short) && el.sub.offsetHeight > 26) el.sub.textContent = CUP.othersNote; }
  function people() {
    sound.wake(); const all = [{ id: 'me', at: { ...app.now }, name: W.me }, ...Object.entries(SEVEN).map(([id, [width, time, mark]]) => ({ id, at: { width, time, mark }, name: PEOPLE[id].replace('\n', ' ') }))], from = [0, 0, box.sw, room()];
    scene('people'); hideBox(); live = null; layout(); grow([0, 0, box.sw, box.sh], from); el.sheet.hidden = true; hush();
    below('', [], [[W.mine, back]]); note();
    el.names.replaceChildren(...all.map((p, j) => { const b = button([p.name, () => { clearInterval(tour); choose(j, true); }]); b.dataset.w = p.name; return b; })); [...el.names.children].forEach((b, j) => rise(b, 90 + j * 35));
    const choose = (j, byHand) => {
      const p = all[j]; app.chosen = p.id; el.line.classList.remove('one'); el.bold.textContent = j ? `${p.name} ${W.peopleSuffix}` : W.peopleMe; el.light.textContent = describe(p.at); fit(el.bold); fit(el.light); rise(el.bold); rise(el.light, 60); [...el.names.children].forEach((b, i) => { b.classList.toggle('on', i === j); b.setAttribute('aria-pressed', String(i === j)); });
      for (const n of NAMES) { tag(n, p.at[n], START[n]); lens.turn(n, p.at[n], { ms: 620, calm, click: byHand ? end => sound.click(end) : undefined }); } live.sweep.pace(SECONDS[p.at.time]); live.sweep.again();
    };
    let j = 0; choose(0); clearInterval(tour); tour = setInterval(() => { if (app.scene !== 'people') return clearInterval(tour); if (document.hidden) return; j = (j + 1) % all.length; choose(j); }, 3900);
  }
  function back() { clearInterval(tour); scene('result'); el.sheet.hidden = false; layout(); report(); pick(app.pick); for (const n of NAMES) { tag(n, app.now[n], START[n]); lens.turn(n, app.now[n], { ms: 520, calm }); } if (!calm) el.sheet.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 420, easing: 'ease-out' }); }

  /* ── 시작과 다시 ─────────────────────── */
  function clear() { ticket += 1; act = null; hurry = null; live = null; clearInterval(tour); clearTimeout(shade); el.sheet.hidden = true; el.sheet.replaceChildren(); el.print.style.display = 'none'; hush(); hideBox(); below(''); }
  function begin() {
    const from = app.scene === 'door', at = from && (frozen || sweep) ? frozen ? 0 : sweep.s : null; clear();
    run = Flow.start({ spec: SPEC, now: new Date().toISOString() }); app.run = run; app.now = { ...START }; app.i = 0; app.shots = [];
    el.film.replaceChildren(...ORDER.map((_, j) => { const li = document.createElement('li'); if (!j) li.className = 'now'; return li; }));
    for (const n of NAMES) { tag(n, START[n]); if (lens.value[n] !== START[n]) lens.turn(n, START[n], { ms: 420, calm }); }
    scene('aim'); layout(); born = performance.now(); frozen = null; sweep = new Sweep(SECONDS[START.time], { rest: .35 }); if (at !== null) sweep.again({ from: clamp(at, -1, 1), rest: .5 });
    el.line.classList.remove('one'); el.bold.textContent = W.first; el.light.textContent = W.how; fit(el.bold); fit(el.light);
    if (from && !calm) el.say.animate([{ opacity: 0 }, { opacity: 0, offset: .45 }, { opacity: 1 }], { duration: 820, easing: 'ease-out' });
  }
  let hinted = false; function hint() { if (hinted) return; hinted = true; below(W.hint); }
  function press() {
    if (app.scene === 'aim') { if (box.k < 1 || sweep.back) return; touched = true; if (el.sub.textContent) below(''); shoot(); }
    else if (app.scene === 'shot' && hurry && performance.now() - hurry.since > 600) hurry.go?.();
  }
  /* 첫 화면으로: 찍던 것을 치우고, 다 해 봤으면 내 렌즈로 본 사진이 문 앞에 선다 */
  function leave() {
    clear(); app.i = 0; app.shots = []; scene('door'); frozen = { u: 0 }; sweep = new Sweep(SECONDS[(mine || START).time], { even: true }); lens.turning = {}; lens.value = { ...lens.value, ...(mine || START) }; layout();
    if (!calm) el.view.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 420, easing: 'ease-out' });
  }

  Object.assign(app, { mine: () => mine });
  for (const n of NAMES) { tags[n].querySelector('span').textContent = TAG[n]; tag(n, START[n]); }
  await need(ORDER[0]); sweep = new Sweep(SECONDS[START.time], { even: true, rest: .3 }); if (calm) frozen = { u: 0 }; layout(); root.classList.add('ready');
  return {
    app, layout() { layout(); if (app.scene !== 'door') { fit(el.bold); fit(el.light); } if (app.scene === 'people') note(); }, frame, show, press, release() {}, leave,
    enter() { const gone = () => app.scene === 'door'; begin(); stay(() => need('lens'), gone).then(got => { if (!got) return; if (!root.classList.contains('armed')) layout(); root.classList.add('armed'); }); (async () => { await pause(950); for (const k of ORDER.slice(1)) { await stay(() => need(k), gone); if (gone()) return; } app.loaded = true; })(); },
    extra: () => need('lens').then(() => need(ORDER[1])),
    rest() { if (act) { act = null; frozen = { u: 0 }; app.drawn = 0; } for (const k of [...view.photos.keys()]) if (k !== ORDER[0]) { view.drop(k); loads.delete(k); } },
    wake() { beat.length = 0; doubt = false; app.drawn = 0; },
  };
}
