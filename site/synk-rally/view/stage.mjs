// 무대. 달리기의 셈(sim)을 받아 한 장씩 그린다: 젖은 길에 비칠 것, 길가, 차와 친구, 길, 하늘, 빛무리.
import { first, open, rest, target, texture } from './gl.mjs';
import { HEAD, LAMP, frame, litLine } from './light.mjs';
import { ground } from './ground.mjs';
import { halos, kit, yard } from './street.mjs';
import { tube } from './tube.mjs';
import { car, nameplate } from './car.mjs';
import { cast } from './cast.mjs';
import { baton } from './baton.mjs';
import { puff } from './puff.mjs';
import { mates } from './mates.mjs';
import { layout } from './layout.mjs';
import { happen } from './happen.mjs';
import { hill } from './hill.mjs';
import { fountain } from './fountain.mjs';
import { brim, sky } from './sky.mjs';
import { eyes, springs } from './eye.mjs';
import { BAR, clamp, mix, place, smooth } from '../road.mjs';
import { glow, share } from '../sim.mjs';

const TOGETHER = { green: ['pine1', 'pine2', 'tree1', 'cherry', 'bush1', 'bush2', 'bush3'], yard: ['fort', 'hanok', 'gate', 'portal'], word: ['gantry', 'flag-L', 'flag-R', 'flag-slow', 'flag-fast', 'flag-go', 'flag-goal', 'num-1', 'num-2', 'num-3', 'sign-station', 'sign-hall', 'sign-market', 'sign-museum'], prop: ['cross', 'arm', 'quilt', 'mat'] };          // 판이 한두 장뿐인 것은 묶어서 한 번에 그린다
const GLOWING = ['bread', 'flower', 'pharm', 'coffee', 'book', 'rice', 'clinic', 'noodle', 'fruit', 'gimbap', 'clothes', 'chicken', 'tent', 'gate', 'fort', 'portal', 'bridge', 'flag-L', 'flag-R', 'flag-slow', 'flag-fast', 'flag-go', 'flag-goal', 'num-1', 'num-2', 'num-3', 'sign-station', 'sign-hall', 'sign-market', 'sign-museum', 'wire', 'tram'], LATE = ['bread', 'pharm', 'book', 'rice', 'clinic', 'noodle', 'fruit', 'gimbap', 'clothes', 'chicken', 'tent'];
const FRIENDS = ['noya', 'bito', 'solio', 'moru'], some = (atlas, want) => ({ ...atlas, modules: Object.fromEntries(Object.entries(atlas.modules).filter(([k]) => FRIENDS.includes(k) === want)) });

export async function stage(canvas, { art, sharp = 2, face = 'sans-serif' } = {}) {
  const gl = open(canvas), F = frame(gl), lamps = litLine(gl), road = ground(gl, HEAD), hal = halos(gl, HEAD), my = car(gl, HEAD, art.car, art.carFar, art.carDot), bore = tube(gl, HEAD), wand = baton(gl, HEAD), wool = puff(gl, HEAD), mount = hill(gl, HEAD), water = fountain(gl, HEAD);
  const font = { now: face };
  const up = (im, o) => { const t = texture(gl, im, o); im.close?.(); return t; };          // 올린 그림은 곧바로 놓는다. 펼친 그림 열 장이면 87MB다
  const felt = up(art.felt), air = sky(gl, HEAD);
  const city = up(art.city, { srgb: true }), cloth = (a) => [up(a.base, { srgb: true, wrap: 'clamp' }), up(a.light, { wrap: 'clamp' })], show = { uLit: lamps.tex, uShop: [1.0, 0.74, 0.46] };
  const crew = cast(gl, HEAD, art.crew.atlas, ...cloth(art.crew)), rc = cloth(art.road), folk = cast(gl, HEAD, some(art.road.atlas, true), ...rc), shade = new Float32Array(24), team = mates(gl, my, felt, font);
  const kits = [kit(gl, HEAD, art.hill.atlas, ...cloth(art.hill), TOGETHER, GLOWING), kit(gl, HEAD, some(art.road.atlas, false), ...rc, TOGETHER, GLOWING)], MOST = 40, TRIS = 73500, load = { rest: MOST, seen: 0, tris: 40000 };          // 한 장에 부르는 수와 세모 수의 한도(세모는 7만 5천에서 이번 장에 새로 나타날 것의 몫을 뺐다). load: 지난 장에서 비침 말고 부른 수, 그때 보이던 묶음과 차의 수, 친구들의 차와 물줄기와 거리 말고 그린 세모
  let refl = null, W = 0, H = 0, lap = null, items = [], half = null, tall = false, low = {}, hap = null, lanes = 0, hush = 0, plate = nameplate(gl, '몽글', face); const view = eyes(), bounce = springs(), cam = Object.assign(view.cam, { in: 0, wet: 0 }), { body } = bounce;
  F.set('low', [0.0135, 0.0230, 0.0620, 1]); F.set('high', [0.0022, 0.0042, 0.0150, 1]); F.set('moon', [0.42, 0.60, 1.0, 0.50]); F.set('warm', [1.0, 0.56, 0.24, 5.2]); F.set('air', [210, 66, 1, 0]);

  first(gl, ['길', '하늘', '차', '길가', '친구', '빛무리']);
  function resize(w, h, dpr = 1, most = sharp) {
    const k = Math.min(dpr, most); W = Math.max(2, Math.round(w * k)); H = Math.max(2, Math.round(h * k)); canvas.width = W; canvas.height = H; tall = h > w * 1.05; low = tall ? {} : { side: h < 480 ? -0.95 - 0.8 * clamp(2.16 - w / h, 0, 0.6) : -0.9 * clamp((1.62 - w / h) / 0.2, 0, 1) }; refl?.free(); const q = Math.min(1, 320 / Math.min(W, H)); refl = target(gl, Math.max(8, Math.round(W * q)), Math.max(8, Math.round(H * q)), { depth: true, mip: true }); F.set('size', [W, H, refl.w, refl.h]);
  }
  function build(l) { lap = l; cam.in = cam.wet = cam.bank = cam.rail = 0; wool.clear(); road.build(l); bore.build(l); mount.build(l); water.build(l); lamps.clear(); hap = happen(l); const L = layout(l, { has: (t) => LATE.includes(t) || kits.some((k) => k.holds(t)) }); hal.place(L.glows); items = [...L.items, ...hap.items]; for (const k of kits) k.place(items); }
  /** 뒤늦게 온 묶음을 더한다. 그림 두 장을 서로 다른 장에 올려 멈칫하지 않게 한다. 다 붙으면 true */
  function join(a) { if (!half) { half = [up(a.base, { srgb: true, wrap: 'clamp' })]; return false; } if (half.length < 2) { half.push(up(a.light, { wrap: 'clamp' })); return false; } const k = kit(gl, HEAD, a.atlas, ...half, {}, GLOWING); half = null; kits.push(k); if (items.length) k.place(items); return true; }

  /** 물가마다 배 한 척. 들어설 때의 길 방향에서 오른쪽으로 비껴 있다가 아주 천천히 흘러가고, 물가를 벗어나면 밤안개에 묻힌다 */
  const boat = (s) => { const z = lap.zones.find((q) => (q.id === 'bridge' || q.id === 'river') && q.from >= 0 && s > q.from - 40 && s < q.to); return z ? [lap.th[z.from] + (tall ? 0.15 : 0.31) + (s - z.from) * 0.0003, -0.017, 0.050, smooth(clamp((s - z.from + (z.id === 'bridge' ? 40 : 0)) / 60, 0, 1)) * smooth(clamp((z.to - s) / 60, 0, 1)) * Math.max(cam.wet, cam.bank)] : [0, 0, 1, 0]; };
  const P = {}, inZone = (id, s) => { const z = lap.zones.find((q) => q.id === id); return !!z && z.from >= 0 && s >= z.from && s <= z.to; };
  function draw(g, dt, { front = 0, crewed = true, pose = 'sit', hop = 0, joy = false, from = null, calm = false, events = [], friends = null, mouth = null, said = false } = {}) {
    const s = g.s; lamps.update(g.lit, s, dt, g.x - Math.sin(g.yaw) * 1.1, clamp((g.slip - 0.10) * 1.7 + (g.charge > 0.2 ? 0.30 : 0), 0, 1)); place(lap, s, g.x, P);
    const { eye, V, vp, right, up: upv, ray } = view.step(g, lap, P, dt, { tall, ratio: W / H, front, shot: from ?? low, calm }), fx = Math.sin(P.th + g.yaw * 0.5), fz = -Math.cos(P.th + g.yaw * 0.5); F.set('vp', vp); F.set('eye', [...eye, g.t]); F.set('car', [P.x, P.y, P.z, s]); F.set('fwd', [fx, P.slope, fz, 1]); F.set('high', [0.0022, 0.0042, 0.0150, calm ? 0 : 1]);          // 넷째 값: 가로등이 차와 얼굴을 또렷이 스치는 정도
    const tun = inZone('tunnel', s + 2) ? 1 : 0; cam.in += (tun - cam.in) * (1 - Math.exp(-dt / 0.25)); const hole = lap.zones.find((q) => q.id === 'tunnel'), dim = hole?.from >= 0 ? cam.in * smooth(clamp((hole.to - s - 90) / 80, 0, 1)) : 0; cam.wet += ((lap.deck && s > Math.min(lap.deck.from - 34, hole?.from >= 0 ? hole.to - 90 : 1e9) && s < lap.deck.to ? 1 : 0) - cam.wet) * (1 - Math.exp(-dt / 0.5)); cam.bank = (cam.bank ?? 0) + ((inZone('river', s + 24) ? 1 : 0) - (cam.bank ?? 0)) * (1 - Math.exp(-dt / 0.6)); F.set('air', [210, 66, mix(1, 0.5, cam.in), cam.in]); const brake = g.brake ?? 0.3; { const t = lap.zones.find((q) => q.id === 'tunnel'); F.set('tail', [brake, g.boost / 15, t?.from >= 0 ? t.from : -99, t?.from >= 0 ? t.to : -98]); }
    // 차체의 용수철
    for (const e of events) if (e.type === 'leap') bounce.leap(e.part.kind === 'fast' ? 3.5 : 3.0); else if (e.type === 'touch') bounce.leap(1.6);
    { const r = lap.parts.find((q) => q.kind === 'fast' && Math.abs(g.s - q.s0 - BAR - 3) < 6), over = r ? g.s - r.s0 - BAR - 3 + 1.1 : -9; if (over > 0 && (cam.rail ?? 0) <= 0) { bounce.leap(1.25); body.nodV -= 0.9; } if (over > 2.2 && (cam.rail ?? 0) <= 2.2) { body.nodV += 1.7; body.liftV += 0.5; } cam.rail = over; }          // 철길을 밟으면 앞바퀴, 뒷바퀴 차례로 덜컹
    bounce.step(g, dt, { hop, brake });
    // 말하는 친구는 말 박자에 맞춰 몸이 들썩인다. 입이 없으니 몸이 말한다
    for (const [k, on] of [['say', mouth && !/^(noya|mongle)/.test(mouth)], ['yell', /^mongle/.test(mouth ?? '')]]) cam[k] = (cam[k] ?? 0) + ((on ? 1 : 0) - (cam[k] ?? 0)) * (1 - Math.exp(-dt / 0.07)); const beat = Math.abs(Math.sin(g.t * 13.2)), chat = (k) => k * (0.085 * beat - 0.030);
    const lean = clamp(body.roll * 0.26, -0.30, 0.30) + cam.say * 0.045 * Math.sin(g.t * 6.6);
    // 빛무리: 뒷불과 앞불은 그때그때 더한다
    my.aim(P, g.yaw, 0.02 + body.hop); const M = my.at, spot = (x, h, z) => [0, 1, 2].map((k) => M[k] * x + M[4 + k] * h + M[8 + k] * z + M[12 + k]), extra = [];
    for (const x of [-0.62, 0.62]) { const t = spot(x * 1.06, 0.69, 1.99); extra.push({ x: t[0], y: t[1], z: t[2], r: 0.55 + brake * 0.5, c: [1.0 * (0.25 + brake), 0.09 * (0.25 + brake), 0.05], s: -1, ground: P.y }); if (front > 0) { const h = spot(x * 0.97, 0.60, -1.72); extra.push({ x: h[0], y: h[1], z: h[2], r: 0.9, c: [0.7 * front, 0.58 * front, 0.40 * front], s: -1, ground: P.y }); } }
    wand.aim(crewed && front < 0.4 ? pose : 'sit', my.seat(1), right, upv, dt, extra, P.y, calm, lean);
    wool.step(g, dt, spot, [Math.sin(P.th), 0, -Math.cos(P.th)], [Math.cos(P.th), 0, Math.sin(P.th)], events, { calm });
    // 길 위의 일
    const ev = hap.step(g, dt), T = {}; for (const k of kits) k.gather(s); water.gather(s, lamps.now); team.gather(g, lap, friends, extra, ev.shades, front); const town = yard(kits, load, MOST - 2, team.count); team.fit(TRIS - load.tris - town.tris - water.tris); shade.fill(0); ev.shades.sort((a, b) => Math.abs(a[0] - s - 4) - Math.abs(b[0] - s - 4)); ev.shades.slice(0, 6).forEach(([a, x, r], i) => { place(lap, a, x, T); shade.set([T.x, T.z, r, 0.85], i * 4); });
    const p = lap.parts[g.ask]; lanes += ((p?.sized && g.talk?.call.index >= p.call ? 1 : 0) - lanes) * (1 - Math.exp(-dt / 0.2));
    F.send(); hal.gather(s, extra);
    gl.calls = gl.tris = 0; gl.activeTexture(gl.TEXTURE0); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(true); gl.disable(gl.CULL_FACE); gl.disable(gl.BLEND);
    // 비침: 불이 든 것만 길바닥을 거울 삼아 뒤집어 작은 그림에 담는다
    gl.bindFramebuffer(gl.FRAMEBUFFER, refl.f); gl.viewport(0, 0, refl.w, refl.h); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    for (const k of kits) k.glow(show, town.near.filter((q) => q[1] === k).map((q) => q[2])); const lit = gl.calls;
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.depthMask(false); hal.draw({ uLit: lamps.tex, uFlip: 1, uGlow: 1 }); if (water.count) water.draw({ uLit: lamps.tex, uFlip: 1 }); gl.depthMask(true); gl.disable(gl.BLEND);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, refl.tex); gl.generateMipmap(gl.TEXTURE_2D); gl.viewport(0, 0, W, H); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const skin = { steer: body.steer, roll: s / 0.36, lift: body.lift, lean: body.lean, nod: body.nod, sway: body.sway, felt, name: plate, lit: lamps.tex, here: [P.x, P.y, P.z, s], go: [fx, P.slope, fz, 1], stop: brake }; my.draw(skin); team.draw(lamps.tex);
    if (crewed) {
      // 스치는 두 줄의 등불이 친구들의 왼뺨과 오른뺨을 번갈아 밝힌다
      const rx = Math.cos(P.th), rz = Math.sin(P.th); let l = 0, rr = 0; for (let k = -1; k < 3; k++) for (const [side, ph] of [[-1, 0], [1, 9]]) { const i = (Math.floor((s - ph) / 18 + 0.5) + k) * 18 + ph, on = lamps.now[clamp(Math.round(i / 2), 0, 4095)] ?? 0, d = i - s, ox = side * LAMP.reach - g.x, w = calm ? (on * 50) / (ox * ox + d * d + 120) : (on * 26) / (ox * ox + d * d + 14), wx = rx * ox + Math.sin(P.th) * d, wz = rz * ox - Math.cos(P.th) * d, t = (wx * right[0] + wz * right[2]) / Math.hypot(ox, d, 4.4); l += w * clamp(0.42 - t * 0.75, 0, 1); rr += w * clamp(0.42 + t * 0.75, 0, 1); }
      const face = Math.atan2(eye[0] - P.x, -(eye[2] - P.z)), turn = ((P.th + g.yaw - face) * 180) / Math.PI, bob = Math.sin(g.t * 7.4) * 0.012,          // 나란히 앉은 두 그림은 곧은 길에서 깊이가 똑같아 앞뒤가 깜빡인다. 유주를 우리 쪽으로 5cm 당겨 둔다
        sq = 1 - clamp(body.lift * 2.4 + g.boost * 0.010 - body.hop * 0.5, -0.18, 0.18) + bob; crew.begin();
      crew.add('mongle', joy ? 'joy' : 'open', turn, my.seat(-1), { scale: 0.92, lean: clamp(body.roll * 0.30, -0.34, 0.34) * Math.cos((turn * Math.PI) / 180), squash: sq + chat(cam.yell), left: l, right: rr }); crew.add('yuzu', pose, turn, my.seat(1).map((q, k) => q + V[2 + 4 * k] * 0.05), { scale: 0.84, lean: lean * Math.cos((turn * Math.PI) / 180), squash: 2 - sq + chat(cam.say), left: l, right: rr });
      gl.enable(gl.SAMPLE_ALPHA_TO_COVERAGE); crew.draw({ uLit: lamps.tex, uRight: right, uUp: upv, uSkyFill: [0.16, 0.23, 0.40] }); gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE); wand.draw(lamps.tex);
    }
    folk.begin(); for (const f of ev.folk) { place(lap, f.s, f.x, T); const d = f.s - s, k = glow(g, f.s) * 0.62 + (d > 0 ? (1 - smooth((d - 12) / 20)) * 0.55 : 0); folk.add(f.who, f.pose, f.deg, [T.x, T.y + f.up, T.z], { scale: f.scale, squash: f.squash ?? 1, lean: f.lean ?? 0, left: k + glow(g, f.s) * (f.lamp ?? 0) * 0.35, right: k + glow(g, f.s) * (f.lamp ?? 0) }); }
    if (crewed) team.faces(folk, g, eye, inZone);
    if (ev.ride) { const t = ev.ride.t, k = glow(g, s) * 0.7 + 0.12; folk.add('noya', t < 1.7 ? 'chic' : 'sleep', 0, spot(0.05, 0.94 + Math.max(0, 0.9 - t * 4.5) + body.lift, 1.36), { scale: 0.92, squash: 1 - 0.32 * Math.exp(-t * 6) * Math.cos(t * 19), left: k, right: k }); }
    gl.enable(gl.SAMPLE_ALPHA_TO_COVERAGE); folk.draw({ uLit: lamps.tex, uRight: right, uUp: upv, uSkyFill: [0.13, 0.19, 0.34] }); gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE);
    gl.enable(gl.SAMPLE_ALPHA_TO_COVERAGE); for (const k of kits) k.draw(show); team.ghost(lamps.tex); gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE);          // 지난번의 나는 한 번만 그리고도 앞면만 비친다
    mount.draw(s, { uLit: lamps.tex, tFelt: felt }); bore.draw(s, { uLit: lamps.tex, tFelt: felt }); road.draw(s, { uLit: lamps.tex, tRefl: refl.tex, tFelt: felt, uLanes: lanes, uRail: ev.rail, uShade: shade });
    hush += ((said ? 1 : 0) - hush) * (1 - Math.exp(-dt / (said ? 0.14 : 0.8)));          // 글이 뜨면 그 뒤의 구름이 물러나 실땀이 글자를 가로지르지 않는다
    air.draw({ uRay: ray, tFelt: felt, tCity: city, uCity: [share(g), cam.wet, cam.bank], uBoat: boat(s), uBrim: brim(lap, s, eye), uDim: dim, uPuffs: (tall ? 1 - smooth(clamp(front * 1.6, 0, 1)) : 1) * (1 - hush) });
    gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); my.glass(skin); team.glass(lamps.tex); gl.depthMask(false); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); water.draw({ uLit: lamps.tex }); wool.draw({ uLit: lamps.tex, tFelt: felt }, right, upv, [Math.sin(P.th), P.slope, -Math.cos(P.th)]); gl.blendFunc(gl.ONE, gl.ONE); hal.draw({ uLit: lamps.tex, uFlip: 0, uGlow: 0 }); gl.depthMask(true); gl.disable(gl.BLEND);
    load.rest = gl.calls - lit; load.seen = town.seen; load.tris = gl.tris - team.spent - water.tris - town.tris; return { calls: gl.calls, tris: Math.round(gl.tris) };
  }
  /** 글꼴이 다 오면 내 차와 친구들의 이름판을 다시 새긴다 */
  function letter(name) { gl.deleteTexture(plate); plate = nameplate(gl, '몽글', name); font.now = name; team.letter(); }
  // say, word, plate: 차에 글을 새기는 옷(종이)과 문을 맞춘다. 이 옷의 글은 모두 하늘에 뜬다
  return { gl, resize, build, join, draw, cam, body, letter, say() {}, word: '', plate: null, rest: () => rest(gl), drop() {}, free: () => gl.getExtension('WEBGL_lose_context')?.loseContext(), get size() { return [W, H]; } };
}
