// 흑백의 밤의 무대. 못 알아들은 길은 불 꺼진 흑백의 서울이고, 알아들은 문장은 노란 불이 되어 앞으로 물결치며 거리를 켠다.
// 거리와 길과 굴과 다리는 밤의 서울(../../view/)의 것이고, 색은 noir.mjs가 걷는다. 차에는 몽글 대신 말이 새겨지는 젤리가 앉는다.
import { first, open, rest, target, texture } from '../../view/gl.mjs';
import { frame, litLine } from '../../view/light.mjs';
import { ground } from '../../view/ground.mjs';
import { halos, kit, yard } from '../../view/street.mjs';
import { tube } from '../../view/tube.mjs';
import { car, nameplate } from '../../view/car.mjs';
import { puff } from '../../view/puff.mjs';
import { hill } from '../../view/hill.mjs';
import { fountain } from '../../view/fountain.mjs';
import { brim, sky } from '../../view/sky.mjs';
import { eyes, springs } from '../../view/eye.mjs';
import { GOLD, HEAD, WASH } from './noir.mjs';
import { layout } from './layout.mjs';
import { signs } from './signs.mjs';
import { happen } from './happen.mjs';
import { jelly } from './jelly.mjs';
import { cars } from './cars.mjs';
import { BAR, clamp, mix, place, smooth } from '../../road.mjs';
import { glow, share } from '../../sim.mjs';

const TOGETHER = { green: ['pine1', 'pine2', 'tree1', 'cherry', 'bush1', 'bush2', 'bush3'], yard: ['fort', 'hanok', 'gate', 'portal'], word: ['gantry'], prop: ['cross', 'arm'], coffee: ['coffee', 'flower'], bread: ['bread', 'pharm', 'book'], rice: ['rice', 'clinic', 'noodle'], fruit: ['fruit', 'gimbap', 'clothes'], chicken: ['chicken', 'tent'] }, GLOWING = ['bread', 'flower', 'pharm', 'coffee', 'book', 'rice', 'clinic', 'noodle', 'fruit', 'gimbap', 'clothes', 'chicken', 'tent', 'gate', 'fort', 'portal', 'bridge', 'tram'], LATE = ['bread', 'pharm', 'book', 'rice', 'clinic', 'noodle', 'fruit', 'gimbap', 'clothes', 'chicken', 'tent', 'board', 'gantry', 'tram', 'cross', 'arm'];
const INK = [0.0055, 0.0055, 0.0060], SILVER = [0.52, 0.52, 0.52], LAMPS = [1.0, 0.637, 0.020];          // 먹빛 칠, 은빛 줄, 등의 빛무리

export async function stage(canvas, { art, sharp = 2, face = 'sans-serif' } = {}) {
  const gl = open(canvas), F = frame(gl), lamps = litLine(gl), road = ground(gl, HEAD), hal = halos(gl, HEAD), my = car(gl, HEAD, art.car, art.carFar, art.carDot, { bare: true, grain: 0.12 }), soul = jelly(gl, HEAD), bore = tube(gl, HEAD), spray = puff(gl, HEAD), mount = hill(gl, HEAD), water = fountain(gl, HEAD), boards = signs(gl, HEAD, face), air = sky(gl, HEAD), others = cars(gl, my, soul);
  const up = (im, o) => { const t = texture(gl, im, o); im.close?.(); return t; }, cloth = (a) => [up(a.base, { srgb: true, wrap: 'clamp' }), up(a.light, { wrap: 'clamp' })], felt = up(art.felt), city = up(art.city, { srgb: true }), blank = texture(gl, new Uint8Array([0, 0, 0, 255]), { w: 1, h: 1 });
  const kits = [kit(gl, HEAD, art.hill.atlas, ...cloth(art.hill), TOGETHER, GLOWING)], MOST = 40, TRIS = 73500, load = { rest: MOST, seen: 0, tris: 40000 }, show = { uLit: lamps.tex, uShop: GOLD }, set = { uLit: lamps.tex, tFelt: felt };
  const view = eyes(), bounce = springs(), cam = Object.assign(view.cam, { in: 0, wet: 0, bank: 0 }), { body } = bounce, heart = { fill: 0, word: 0, text: '', next: null, wait: 0, beat: 0, lean: 0, leanV: 0, nod: 0, nodV: 0, squash: 0, squashV: 0 }, shade = new Float32Array(24), prints = new Float32Array(32), P = {}, T = {}, inZone = (id, s) => { const z = lap.zones.find((q) => q.id === id); return !!z && z.from >= 0 && s >= z.from && s <= z.to; };
  let refl = null, W = 0, H = 0, dpr_ = 1, vp_ = null, lap = null, items = [], marks = [], half = null, tall = false, hap = null, font = face, plate = nameplate(gl, 'LEVEL', face); soul.write('', font);
  F.set('low', [0.036, 0.036, 0.037, 1]); F.set('high', [0.0016, 0.0016, 0.0017, 1]); F.set('moon', [0.92, 0.92, 0.94, 0.62]); F.set('warm', [...WASH, 5.2]); F.set('air', [210, 66, 1, 0]);

  first(gl, ['길', '하늘', '차', '젤리', '길가', '빛무리', '표지판']);
  function resize(w, h, dpr = 1, most = sharp) {
    const k = Math.min(dpr, most); dpr_ = k; W = Math.max(2, Math.round(w * k)); H = Math.max(2, Math.round(h * k)); canvas.width = W; canvas.height = H; tall = h > w * 1.05; refl?.free(); const q = Math.min(1, 320 / Math.min(W, H)); refl = target(gl, Math.max(8, Math.round(W * q)), Math.max(8, Math.round(H * q)), { depth: true, mip: true }); F.set('size', [W, H, refl.w, refl.h]);
  }
  function build(l) {
    lap = l; cam.in = cam.wet = cam.bank = cam.rail = 0; spray.clear(); road.build(l); bore.build(l); mount.build(l); water.build(l); lamps.clear(); hap = happen(l); const L = layout(l, { has: (t) => LATE.includes(t) || kits.some((k) => k.holds(t)) }); hal.place(L.glows.map((q) => ({ ...q, c: LAMPS.map((v) => v * Math.max(...q.c)) }))); boards.build(L.signs); marks = L.marks; items = [...L.items, ...hap.items]; for (const k of kits) k.place(items);
    heart.fill = heart.word = heart.wait = 0; heart.next = null; soul.write(heart.text = '', font);          // 지난 판의 글도 지운다. 남겨 두면 새 판의 첫 길에서 지난 판의 단추 글이 젤리 속에 뜬다
  }
  /** 뒤늦게 온 묶음들(길 위에 세우는 것, 가게)을 더한다. 그림을 한 장에 하나씩 올려 멈칫하지 않게 한다. 다 붙으면 true */
  function join(late) {
    half ??= { todo: [...late], got: [] }; const q = half.todo[0], n = half.got.length; if (n < 2) { half.got.push(up(n ? q.light : q.base, { srgb: !n, wrap: 'clamp' })); return false; }
    const k = kit(gl, HEAD, q.atlas, ...half.got, TOGETHER, GLOWING); kits.push(k); if (items.length) k.place(items); half.got = []; half.todo.shift(); if (half.todo.length) return false; half = null; return true;
  }

  const boat = (s) => { const z = lap.zones.find((q) => (q.id === 'bridge' || q.id === 'river') && q.from >= 0 && s > q.from - 40 && s < q.to); return z ? [lap.th[z.from] + (tall ? 0.15 : 0.31) + (s - z.from) * 0.0003, -0.017, 0.050, smooth(clamp((s - z.from + (z.id === 'bridge' ? 40 : 0)) / 60, 0, 1)) * smooth(clamp((z.to - s) / 60, 0, 1)) * Math.max(cam.wet, cam.bank)] : [0, 0, 1, 0]; };
  /** 젤리의 몸놀림: 커브에서 늦게 쏠리고, 튀어 나가면 뒤로 눕고, 알아들으면 꾹 눌렸다 솟는다 */
  function wobble(g, dt, hold, events) {
    const pull = (k, goal, w, z) => { heart[`${k}V`] += ((goal - heart[k]) * w * w - 2 * z * w * heart[`${k}V`]) * dt; heart[k] += heart[`${k}V`] * dt; };
    for (const e of events) { if (e.type === 'light' && e.level > 0.3) heart.squashV -= 3.4; if (e.type === 'bump' || e.type === 'touch') { heart.squashV -= 2.2; heart.leanV += e.side * 3; } }
    pull('lean', clamp(body.roll * 0.24 + g.u * 0.010, -0.26, 0.26), 10.5, 0.20); pull('nod', clamp(g.boost * 0.018 + body.hop * 0.4, -0.2, 0.34), 10, 0.24); pull('squash', clamp(-g.boost * 0.005, -0.1, 0) + clamp(body.hop * 0.6, 0, 0.14) - hold * 0.10, 15.5, 0.30); heart.squash = clamp(heart.squash, -0.3, 0.24);
  }
  /** hold: 손이 젤리를 쥔 정도(0..1), says: 화면 위에 문장이 떠 있나 */
  function draw(g, dt, { front = 0, hop = 0, from = null, calm = false, events = [], hold = 0, says = 0, friends = null } = {}) {
    const s = g.s; lamps.update(g.lit, s, dt, g.x - Math.sin(g.yaw) * 1.1, clamp((g.slip - 0.10) * 1.7 + (g.charge > 0.2 ? 0.30 : 0), 0, 1)); place(lap, s, g.x, P);
    const { eye, vp, right, up: upv, ray } = view.step(g, lap, P, dt, { tall, ratio: W / H, front, calm, shot: from ?? { turn: tall ? -157 : -150, far: tall ? 7.4 : 6.4, up: tall ? 2.0 : 1.7, aim: tall ? 1.62 : 1.05, side: tall ? 0 : 1.2, fov: tall ? 46 : 34 } }), fx = Math.sin(P.th + g.yaw * 0.5), fz = -Math.cos(P.th + g.yaw * 0.5), brake = g.brake ?? 0.3, on = clamp(glow(g, s), 0, 1); vp_ = vp;
    F.set('vp', vp); F.set('eye', [...eye, g.t]); F.set('car', [P.x, P.y, P.z, s]); F.set('fwd', [fx, P.slope, fz, 1]); F.set('high', [0.0016, 0.0016, 0.0017, calm ? 0 : 1]);
    const tun = inZone('tunnel', s + 2) ? 1 : 0, hole = lap.zones.find((q) => q.id === 'tunnel'); cam.in += (tun - cam.in) * (1 - Math.exp(-dt / 0.25)); const dim = hole?.from >= 0 ? cam.in * smooth(clamp((hole.to - s - 90) / 80, 0, 1)) : 0; cam.wet += ((lap.deck && s > Math.min(lap.deck.from - 34, hole?.from >= 0 ? hole.to - 90 : 1e9) && s < lap.deck.to ? 1 : 0) - cam.wet) * (1 - Math.exp(-dt / 0.5)); cam.bank += ((inZone('river', s + 24) ? 1 : 0) - cam.bank) * (1 - Math.exp(-dt / 0.6)); F.set('air', [210, 66, mix(1, 0.5, cam.in), cam.in]); F.set('tail', [brake, g.boost / 15, hole?.from >= 0 ? hole.from : -99, hole?.from >= 0 ? hole.to : -98]);
    for (const e of events) if (e.type === 'leap') bounce.leap(e.part.kind === 'fast' ? 3.5 : 3.0); else if (e.type === 'bump' || e.type === 'touch') bounce.leap(1.5);
    { const r = lap.parts.find((q) => q.kind === 'fast' && Math.abs(g.s - q.s0 - BAR - 3) < 6), over = r ? g.s - r.s0 - BAR - 3 + 1.1 : -9; if (over > 0 && (cam.rail ?? 0) <= 0) { bounce.leap(1.25); body.nodV -= 0.9; } if (over > 2.2 && (cam.rail ?? 0) <= 2.2) { body.nodV += 1.7; body.liftV += 0.5; } cam.rail = over; }          // 철길을 밟으면 앞바퀴, 뒷바퀴 차례로 덜컹
    bounce.step(g, dt, { hop, brake }); wobble(g, dt, hold, events);
    // 젤리: 알아들은 길을 달리는 동안에만 노랗게 켜져 있고, 그 길을 만든 문형이 새겨져 있다. 서 있을 때는 바닥에 불씨가 조금 남아 숨 쉬고, 누르는 손이 불을 키운다
    heart.wait = Math.max(0, heart.wait - dt); const lent = front > 0.5 ? Math.max(clamp(hold, 0, 1), calm ? 0.34 : 0.34 + 0.05 * Math.sin((heart.beat += dt) * 1.9)) : on > 0.45 && heart.wait < 0.15 ? 1 : 0; heart.fill += clamp(lent - heart.fill, -dt / 0.42, dt / 0.26);
    if (heart.next !== null) { heart.word -= dt / 0.16; if (heart.word <= 0) { soul.write(heart.text = heart.next, font); heart.next = null; heart.word = 0; } } else if (heart.text) heart.word = clamp(heart.word + ((lent || front > 0.5) && heart.wait <= 0 ? dt / 0.2 : -dt / 0.4), 0, 1);
    // 빛무리: 뒷불과 젤리의 불은 그때그때 더한다
    my.aim(P, g.yaw, 0.02 + body.hop); const M = my.at, spot = (x, h, z) => [0, 1, 2].map((k) => M[k] * x + M[4 + k] * h + M[8 + k] * z + M[12 + k]), extra = [], tail = (0.25 + brake) * 0.8, red = [tail, tail * mix(0.9, 0.63, on), tail * mix(0.9, 0.02, on)];
    for (const x of [-0.62, 0.62]) { const t = spot(x * 1.06, 0.69, 1.99); extra.push({ x: t[0], y: t[1], z: t[2], r: 0.50 + brake * 0.4, c: red, s: -1, ground: P.y }); }
    if (heart.fill > 0.02) { const h = spot(0, 1.05, 0.55), k = heart.fill * 0.34; extra.push({ x: h[0], y: h[1], z: h[2], r: 2.3, c: LAMPS.map((v) => v * k), s: -1, ground: P.y }); }
    spray.step(g, dt, spot, [Math.sin(P.th), 0, -Math.cos(P.th)], [Math.cos(P.th), 0, Math.sin(P.th)], events, { calm, splash: true });
    // 길 위의 일
    const ev = hap.step(g, dt, events); for (const k of kits) k.gather(s); water.gather(s, lamps.now); others.gather(g, lap, friends, extra, ev.shades, front); const town = yard(kits, load, MOST - 3, others.count); others.fit(TRIS - load.tris - town.tris - water.tris); shade.fill(0); ev.shades.sort((a, b) => Math.abs(a[0] - s - 4) - Math.abs(b[0] - s - 4)); ev.shades.slice(0, 6).forEach(([a, x, r], i) => { place(lap, a, x, T); shade.set([T.x, T.z, r, 0.85], i * 4); }); prints.fill(0); marks.filter((m) => m.s > s - 24 && m.s < s + 170).slice(0, 8).forEach((m, i) => prints.set([m.s, m.kind, m.way || 1, m.lit], i * 4));
    F.send(); hal.gather(s, extra);
    gl.calls = gl.tris = 0; gl.activeTexture(gl.TEXTURE0); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(true); gl.disable(gl.CULL_FACE); gl.disable(gl.BLEND);
    // 비침: 불이 든 것만 길바닥을 거울 삼아 뒤집어 작은 그림에 담는다
    gl.bindFramebuffer(gl.FRAMEBUFFER, refl.f); gl.viewport(0, 0, refl.w, refl.h); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    for (const k of kits) k.glow(show, town.near.filter((q) => q[1] === k).map((q) => q[2])); const lit = gl.calls;
    boards.draw(s, { ...set, uBase: P.y }, 1);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.depthMask(false); hal.draw({ uLit: lamps.tex, uFlip: 1, uGlow: 1 }); if (water.count) water.draw({ uLit: lamps.tex, uFlip: 1 }); gl.depthMask(true); gl.disable(gl.BLEND);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, refl.tex); gl.generateMipmap(gl.TEXTURE_2D); gl.viewport(0, 0, W, H); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    // 제 모습
    const skin = { at: M, steer: body.steer, roll: s / 0.36, lift: body.lift, lean: body.lean, nod: body.nod, sway: 0, glow: heart.fill, felt, name: plate, lit: lamps.tex, here: [P.x, P.y, P.z, s], go: [fx, P.slope, fz, 1], stop: brake, paint: INK, trim: SILVER, cloth: [0.05, 0.05, 0.05] }, team = { felt, blank, lit: lamps.tex };
    my.draw(skin); soul.draw({ ...skin, lean: heart.lean, nod: heart.nod, squash: heart.squash, ground: P.y, fill: heart.fill, word: smooth(heart.word) }); others.draw(team);
    gl.enable(gl.SAMPLE_ALPHA_TO_COVERAGE); for (const k of kits) k.draw(show); gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE);
    boards.draw(s, set); mount.draw(s, set); bore.draw(s, set); road.draw(s, { ...set, tRefl: refl.tex, uLanes: 0, uRail: ev.rail, uShade: shade, uMarks: prints, uPuddle: ev.pool });
    air.draw({ ...set, uRay: ray, tCity: city, uCity: [share(g), cam.wet, cam.bank], uBoat: boat(s), uBrim: brim(lap, s, eye), uDim: dim, uPuffs: 0 });
    gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); my.glass(skin); others.glass(team); others.ghost(team); gl.depthMask(false); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); water.draw({ uLit: lamps.tex }); spray.draw(set, right, upv, [Math.sin(P.th), P.slope, -Math.cos(P.th)]); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_COLOR); hal.draw({ uLit: lamps.tex, uFlip: 0, uGlow: 0 }); gl.depthMask(true); gl.disable(gl.BLEND);
    load.rest = gl.calls - lit; load.seen = town.seen; load.tris = gl.tris - others.spent - water.tris - town.tris; return { calls: gl.calls, tris: Math.round(gl.tris) };
  }
  return { gl, resize, build, join, draw, cam, body, jelly: heart, rest: () => rest(gl), drop() {}, get word() { return heart.next ?? heart.text; }, get size() { return [W, H]; },
    /** 방금 알아들은 문형을 젤리에 새긴다. after초 뒤에 떠오른다(글자가 날아와 닿을 때까지 기다린다) */
    say(text, after = 0) { if (text !== heart.text && text !== heart.next) heart.next = text; heart.wait = after; },
    /** 젤리의 한가운데가 화면의 어디인가: 가운데와, 글자가 차지할 폭(CSS 화소) */
    get plate() {
      if (!vp_) return null; const A = my.at, to = (x) => { const q = [x, soul.BASE[1] + soul.HALF[1], soul.BASE[2] + soul.HALF[2]], w = [0, 1, 2].map((k) => A[k] * q[0] + A[4 + k] * q[1] + A[8 + k] * q[2] + A[12 + k]), c = (k) => vp_[k] * w[0] + vp_[4 + k] * w[1] + vp_[8 + k] * w[2] + vp_[12 + k], d = c(3); return [(c(0) / d * 0.5 + 0.5) * W / dpr_, (0.5 - c(1) / d * 0.5) * H / dpr_]; }, a = to(-0.6), b = to(0.6); return { x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2, wide: Math.hypot(b[0] - a[0], b[1] - a[1]) };
    },
    free: () => gl.getExtension('WEBGL_lose_context')?.loseContext(), letter(name) { font = name; gl.deleteTexture(plate); plate = nameplate(gl, 'LEVEL', name); boards.letter(name); if (heart.text) soul.write(heart.text, name); } };
}
