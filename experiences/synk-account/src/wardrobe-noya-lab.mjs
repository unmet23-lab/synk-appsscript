import * as THREE from '../../synk-world-home/scene-assets/three.module.js';
import { createNoyaHomeAvatar } from '../../synk-world-home/home-noya-avatar.mjs';
import { TAU, clamp, ease, mottle, reliefMaps, seeded, sheet, tube } from '../../synk-world-home/home-avatar-shapes.mjs';
import { BACKGROUNDS } from './wardrobe-noya-contract.mjs';

// 옷장의 3D 보기 — 우리 방과 같은 입체 노야에게 목도리와 앞치마를 입힌다. 옷은 노야의 몸 겉면을 재서 그 위에 두르고,
// 그림을 오려 붙이지 않는다. 옷의 생김새(산호색과 크림색 줄무늬, 리넨 앞치마)는 옷장 그림과 같다.
const CORAL = '#d9575a', CREAM = '#efe4d2', LINEN = '#b9a995', THREAD = '#8d7c68';
const SCALE = 2.1;
const rgb = hex => { const c = new THREE.Color(hex);return [c.r, c.g, c.b]; };
const times = (colour, k) => colour.map(v => v * k);

/** 높이와 각도에서 몸 겉면까지의 거리. 옷감이 몸에 파묻히거나 뜨지 않게 하는 자다. 각도 0이 정면이다. */
function bodySurface(mesh) {
  const rows = 46, columns = 60, low = .03, high = .592, table = new Float32Array(rows * columns), at = mesh.geometry.getAttribute('position');
  for (let i = 0; i < at.count; i++) {
    const x = at.getX(i), y = at.getY(i), z = at.getZ(i);if (y < low || y > high) continue;
    const row = Math.min(rows - 1, Math.floor((y - low) / (high - low) * rows)), column = Math.floor((Math.atan2(x, z) / TAU + .5) * columns) % columns;
    table[row * columns + column] = Math.max(table[row * columns + column], Math.hypot(x, z));
  }
  for (let pass = 0; pass < 12; pass++) for (let i = 0; i < table.length; i++) {
    if (table[i]) continue;
    const row = Math.floor(i / columns), column = i % columns, near = [table[row * columns + (column + 1) % columns], table[row * columns + (column + columns - 1) % columns], table[i + columns], table[i - columns]].filter(Boolean);
    if (near.length) table[i] = near.reduce((a, b) => a + b, 0) / near.length;
  }
  return (y, angle) => {
    const r = clamp((y - low) / (high - low) * rows - .5, 0, rows - 1.001), c = (((angle / TAU + .5) % 1 + 1) % 1) * columns - .5 + columns, r0 = Math.floor(r), c0 = Math.floor(c), fr = r - r0, fc = c - c0;
    const value = (a, b) => table[a * columns + b % columns];
    return (value(r0, c0) * (1 - fc) + value(r0, c0 + 1) * fc) * (1 - fr) + (value(r0 + 1, c0) * (1 - fc) + value(r0 + 1, c0 + 1) * fc) * fr;
  };
}

/** 겉뜨기 한 무늬의 높이: 통통한 두 가닥이 아래에서 만나는 V자. */
function knitHeights(size, columns, rows) {
  const heights = new Float32Array(size * size), random = seeded(1409), c = Math.cos(.36), s = Math.sin(.36);
  const speck = Float32Array.from({ length: size * size }, () => random());
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = (x + .5) / size * columns, v = (y + .5) / size * rows, fu = u - Math.floor(u) - .5, fv = v - Math.floor(v);let h = 0;
    for (let k = -1; k <= 1; k++) {
      const px = Math.abs(fu) - .24, py = (fv - .5 - k) * .74, a = (px * s + py * c) / .60, b = (px * c - py * s) / .205, d = a * a + b * b;
      if (d < 1) h = Math.max(h, Math.sqrt(1 - d) * (.80 - .20 * a));
    }
    heights[y * size + x] = clamp(h + (speck[y * size + x] - .5) * .12, 0, 1);
  }
  return heights;
}
/** 평직 리넨: 굵기가 고르지 않은 씨실과 날실이 번갈아 위로 온다. */
function linenHeights(size, threads) {
  const random = seeded(733), heights = new Float32Array(size * size), thick = Array.from({ length: threads * 2 }, () => .78 + random() * .44), speck = Float32Array.from({ length: size * size }, () => random());
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = (x + .5) / size * threads, v = (y + .5) / size * threads, i = Math.floor(u), j = Math.floor(v), over = (i + j) % 2 === 0;
    const warp = Math.sin((u - i) * Math.PI) * thick[i], weft = Math.sin((v - j) * Math.PI) * thick[threads + j];
    heights[y * size + x] = clamp((over ? warp * .72 + weft * .22 : weft * .72 + warp * .22) + (speck[y * size + x] - .5) * .16, 0, 1);
  }
  return heights;
}

/** 노야의 몸에 맞춘 옷 두 벌. 묶음 좌표는 노야와 같다(귀 끝까지가 약 1). */
function createGarments(surface) {
  const textures = [], materials = [], geometries = [], roots = { none: new THREE.Group(), scarf: new THREE.Group(), apron: new THREE.Group() };
  const cloth = (heights, size, options, relief) => {
    const maps = reliefMaps(heights, size, relief);textures.push(maps.map, maps.normalMap);
    const material = new THREE.MeshPhysicalMaterial({ color: '#ffffff', vertexColors: true, roughness: .95, metalness: 0, map: maps.map, normalMap: maps.normalMap, sheen: .5, sheenRoughness: .7, envMapIntensity: .75, ...options });
    materials.push(material);return material;
  };
  const wool = cloth(knitHeights(256, 4, 4), 256, { sheenColor: new THREE.Color('#ffe9df') }, { strength: 4.2, low: [.70, .60, .55], high: [1, 1, 1] });
  const linen = cloth(linenHeights(256, 32), 256, { sheenColor: new THREE.Color('#fff4e2'), side: THREE.DoubleSide }, { strength: 2.2, low: [.80, .77, .73], high: [1.0, 1.0, 1.0] });
  const plain = new THREE.MeshPhysicalMaterial({ color: '#ffffff', vertexColors: true, roughness: .9, sheen: .35, sheenRoughness: .7, side: THREE.DoubleSide });materials.push(plain);
  const add = (root, geometry, material, name) => { geometries.push(geometry);const mesh = new THREE.Mesh(geometry, material);mesh.name = name;mesh.castShadow = mesh.receiveShadow = true;root.add(mesh);return mesh; };
  const on = (y, angle, lift, target = new THREE.Vector3()) => { const r = surface(y, angle) + lift;return target.set(Math.sin(angle) * r, y, Math.cos(angle) * r); };
  const oval = (tall, deep) => angle => 1 / Math.hypot(Math.cos(angle) / tall, Math.sin(angle) / deep);
  const coral = rgb(CORAL), cream = rgb(CREAM), linenTone = rgb(LINEN), thread = rgb(THREAD), up = new THREE.Vector3(0, 1, 0);

  // ── 목도리 ── 목을 한 바퀴 감은 고리, 앞에서 비스듬히 겹치는 한 자락, 가슴으로 늘어진 끝과 술.
  const stripes = (count, from = 0) => (p, t) => times(Math.floor(t * count + from) % 2 ? cream : coral, .90 + .12 * mottle(p.x * 22, p.y * 22, p.z * 22));
  const ring = Array.from({ length: 28 }, (_, i) => { const a = i / 28 * TAU;return on(.528 - .014 * Math.cos(a) + .006 * Math.sin(a * 2), a, .021); });
  const band = oval(.043, .024);
  add(roots.scarf, tube(ring, (t, angle) => band(angle), { segments: 168, radial: 20, caps: 'none', closed: true, up, uv: [3, 22], shade: stripes(12) }).geometry, wool, 'scarf-ring');
  const wrap = Array.from({ length: 13 }, (_, i) => { const t = i / 12, a = 1.35 - t * 1.85;return on(.556 - .064 * ease(0, 1, t), a, .046 - .012 * t); });
  add(roots.scarf, tube(wrap, (t, angle) => oval(.037, .021)(angle), { segments: 84, radial: 18, caps: 'both', up, uv: [3, 9], shade: stripes(5, 1) }).geometry, wool, 'scarf-wrap');
  const endAngle = -.50, endUp = new THREE.Vector3(Math.sin(endAngle), 0, Math.cos(endAngle)), end = Array.from({ length: 11 }, (_, i) => { const t = i / 10;return on(.505 - .205 * t, -.40 - .13 * t, .032 + .010 * Math.sin(t * Math.PI)); });
  add(roots.scarf, tube(end, (t, angle) => oval(.017, .046 + .004 * t)(angle), { segments: 72, radial: 20, caps: 'both', up: endUp, uv: [3, 8], shade: stripes(5) }).geometry, wool, 'scarf-end');
  const last = end.at(-1), across = new THREE.Vector3().crossVectors(up, endUp).normalize(), random = seeded(61);
  for (let i = 0; i < 9; i++) {
    const x = (i / 8 - .5) * .080, swing = (random() - .5) * .012, root = last.clone().addScaledVector(across, x).add(new THREE.Vector3(0, .012, 0)), points = [0, .35, .7, 1].map(t => root.clone().add(new THREE.Vector3(0, -(.050 + random() * .006) * t, 0)).addScaledVector(across, swing * t * t).addScaledVector(endUp, .004 * Math.sin(t * 3)));
    add(roots.scarf, tube(points, () => .0052, { segments: 12, radial: 7, caps: 'both', shade: p => times(coral, .86 + .16 * mottle(p.x * 60, p.y * 60, p.z * 60)) }).geometry, plain, 'scarf-fringe');
  }

  // ── 앞치마 ── 가슴받이는 좁고 배 쪽은 넓은 리넨 한 장. 산호색 단, 주머니, 크림색 목끈과 허리끈.
  const base = .158, top = .462, half = v => 1.16 - .58 * ease(.46, .80, v), lift = (v, u) => .011 + (.0045 * Math.sin(u * 21) + .0035 * Math.sin(u * 9 + 1)) * (1 - v) ** 2;
  const place = (u, v, target, extra = 0) => on(base + (top - base) * v - .010 * Math.cos((u - .5) * 3) * (1 - v), (u - .5) * 2 * half(v), lift(v, u) + extra, target);
  const outward = p => new THREE.Vector3(p.x, 0, p.z), fade = p => times(linenTone, .90 + .14 * mottle(p.x * 30, p.y * 30, p.z * 30));
  add(roots.apron, sheet((u, v, p) => place(u, v, p), { columns: 72, rows: 44, uv: [5.6, 3.4], outward, shade: fade }), linen, 'apron-panel');
  const edge = (from, to, count, radius, colour, name, extra = .002) => add(roots.apron, tube(Array.from({ length: count }, (_, i) => { const t = i / (count - 1);return place(from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t, new THREE.Vector3(), extra); }), () => radius, { segments: count * 3, radial: 8, caps: 'both', shade: p => times(colour, .88 + .16 * mottle(p.x * 40, p.y * 40, p.z * 40)) }).geometry, plain, name);
  edge([0, 0], [1, 0], 25, .0072, coral, 'apron-hem');
  edge([0, 0], [0, 1], 21, .0040, linenTone, 'apron-left-edge');edge([1, 0], [1, 1], 21, .0040, linenTone, 'apron-right-edge');edge([0, 1], [1, 1], 13, .0048, linenTone, 'apron-top-edge');
  const pocket = { left: .33, right: .67, low: .22, high: .56 };
  add(roots.apron, sheet((u, v, p) => place(pocket.left + (pocket.right - pocket.left) * u, pocket.low + (pocket.high - pocket.low) * v, p, .0055 * ease(0, .12, Math.min(u, 1 - u, v)) + .002 * v), { columns: 26, rows: 20, uv: [2, 1.3], outward, shade: p => times(fade(p), 1.05) }), linen, 'apron-pocket');
  edge([pocket.left, pocket.high], [pocket.right, pocket.high], 9, .0042, linenTone, 'pocket-lip', .008);
  // 주머니 둘레의 박음질: 짧은 땀을 하나씩 놓는다.
  const seam = [[pocket.left, pocket.high, pocket.left, pocket.low], [pocket.left, pocket.low, pocket.right, pocket.low], [pocket.right, pocket.low, pocket.right, pocket.high]];
  for (const [u0, v0, u1, v1] of seam) for (let i = 0, n = v0 === v1 ? 15 : 12; i < n; i++) {
    const a = (i + .22) / n, b = (i + .74) / n;edge([u0 + (u1 - u0) * a, v0 + (v1 - v0) * a], [u0 + (u1 - u0) * b, v0 + (v1 - v0) * b], 3, .0017, thread, 'pocket-stitch', .0075);
  }
  const strap = (points, name) => add(roots.apron, tube(points, (t, angle) => oval(.0085, .0034)(angle), { segments: 48, radial: 8, caps: 'both', up, shade: p => times(cream, .88 + .14 * mottle(p.x * 40, p.y * 40, p.z * 40)) }).geometry, plain, name);
  for (const side of [-1, 1]) {
    strap(Array.from({ length: 9 }, (_, i) => { const t = i / 8;return on(top - .004 + (.556 - top) * ease(0, .72, t), side * (half(1) - .05 + (Math.PI - half(1) + .05) * t), .008); }), side < 0 ? 'left-neck-strap' : 'right-neck-strap');
    strap(Array.from({ length: 9 }, (_, i) => { const t = i / 8;return on(.318 - .012 * Math.sin(t * Math.PI), side * (1.10 + (Math.PI - 1.10 - .05) * t), .007); }), side < 0 ? 'left-waist-tie' : 'right-waist-tie');
  }
  // 등 가운데의 나비매듭: 매듭 하나, 고리 둘, 늘어진 끝 둘.
  const back = on(.318, Math.PI, .014), outside = new THREE.Vector3(0, 0, -1), knot = add(roots.apron, new THREE.SphereGeometry(1, 16, 12), plain, 'waist-knot');
  knot.position.copy(back);knot.scale.set(.0105, .0090, .0070);knot.geometry.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: knot.geometry.getAttribute('position').count }, () => cream).flat(), 3));
  for (const side of [-1, 1]) {
    const loop = [0, .3, .55, .8, 1].map(t => back.clone().add(new THREE.Vector3(side * .040 * Math.sin(t * Math.PI * .95), .019 * Math.sin(t * TAU) * (t < .5 ? 1 : .6), 0)).addScaledVector(outside, .004 * Math.sin(t * Math.PI)));
    strap(loop, side < 0 ? 'left-bow-loop' : 'right-bow-loop');
    strap([0, .4, 1].map(t => back.clone().add(new THREE.Vector3(side * (.006 + .016 * t), -.052 * t, 0)).addScaledVector(outside, .003 * t)), side < 0 ? 'left-bow-end' : 'right-bow-end');
  }
  for (const root of Object.values(roots)) root.visible = false;
  return { roots, dispose() { geometries.forEach(g => g.dispose());materials.forEach(m => m.dispose());textures.forEach(t => t.dispose()); } };
}

export function createThreeLab(container) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, preserveDrawingBuffer: true, powerPreference: 'low-power' });
  renderer.outputColorSpace = THREE.SRGBColorSpace;renderer.toneMapping = THREE.ACESFilmicToneMapping;renderer.toneMappingExposure = 1.06;
  renderer.shadowMap.enabled = true;renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const canvas = renderer.domElement;canvas.style.cssText = 'display:block;width:100%;height:100%;touch-action:none;outline-offset:-4px';canvas.tabIndex = 0;canvas.setAttribute('role', 'img');canvas.setAttribute('aria-label', '끌거나 화살표 키로 돌려 보는 3D 노야');
  container.append(canvas);
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(28, 1, .1, 30), target = new THREE.Vector3(0, .98, 0), rig = new THREE.Group();
  scene.background = new THREE.Color(BACKGROUNDS.paper);rig.scale.setScalar(SCALE);scene.add(rig);

  // 부드러운 큰 창 둘이 비치는 작은 방. 유리 눈과 벨벳 윤기가 여기서 나온다.
  const room = new THREE.Scene(), white = new THREE.MeshBasicMaterial({ color: '#ffffff' }), pane = new THREE.PlaneGeometry(5, 4);room.background = new THREE.Color('#bfb7ad');
  for (const [x, y, z] of [[-3.2, 3.4, 4], [4.2, 2.4, -2.6]]) { const mesh = new THREE.Mesh(pane, white);mesh.position.set(x, y, z);mesh.lookAt(0, .8, 0);room.add(mesh); }
  const pmrem = new THREE.PMREMGenerator(renderer), environment = pmrem.fromScene(room, .04);scene.environment = environment.texture;scene.environmentIntensity = .62;pmrem.dispose();pane.dispose();white.dispose();
  scene.add(new THREE.HemisphereLight('#f7f4ff', '#a9988c', .85));
  const key = new THREE.DirectionalLight('#fff0dc', 2.7);key.position.set(-3.2, 5.6, 5.2);key.castShadow = true;key.shadow.mapSize.set(1024, 1024);
  Object.assign(key.shadow.camera, { left: -1.9, right: 1.9, top: 2.4, bottom: -1.2, near: .1, far: 15 });key.shadow.normalBias = .012;key.shadow.bias = -.0003;key.shadow.radius = 5;key.target.position.set(0, .9, 0);scene.add(key, key.target);
  const rim = new THREE.DirectionalLight('#dfe6ff', 2.2);rim.position.set(3.8, 3.6, -3.4);scene.add(rim);
  const fill = new THREE.DirectionalLight('#ffffff', .5);fill.position.set(1.5, 1, 6);scene.add(fill);
  const floorMaterial = new THREE.ShadowMaterial({ color: '#2a2230', opacity: .22 }), floor = new THREE.Mesh(new THREE.CircleGeometry(4, 48), floorMaterial);floor.rotation.x = -Math.PI / 2;floor.receiveShadow = true;scene.add(floor);

  const noya = createNoyaHomeAvatar({ low: Math.min(window.innerWidth || 1024, window.screen?.width || 1024) < 700 });rig.add(noya.group);
  const garments = createGarments(bodySurface(noya.group.getObjectByName('noya-velvet-body')));for (const root of Object.values(garments.roots)) rig.add(root);

  let disposed = false, paused = false, lost = false, costume = 'none', motion = 'still', quality = 'high', yaw = 0, pitch = .10, frame = 0, last = performance.now(), elapsed = 0, drag = null, dirty = true;
  const aim = () => {
    const distance = 5.05 * Math.max(1, .94 / camera.aspect);
    camera.position.set(target.x + Math.sin(yaw) * Math.cos(pitch) * distance, target.y + Math.sin(pitch) * distance, target.z + Math.cos(yaw) * Math.cos(pitch) * distance);camera.lookAt(target);dirty = true;
  };
  const resize = () => {
    if (disposed) return;
    const width = Math.max(1, container.clientWidth), height = Math.max(1, container.clientHeight || width);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, quality === 'high' ? 2 : 1.25));renderer.setSize(width, height, false);camera.aspect = width / height;camera.updateProjectionMatrix();aim();
  };
  const down = event => { drag = { x: event.clientX, y: event.clientY, id: event.pointerId };canvas.setPointerCapture?.(event.pointerId);canvas.focus({ preventScroll: true }); };
  const move = event => { if (!drag || drag.id !== event.pointerId) return;yaw -= (event.clientX - drag.x) * .009;pitch = clamp(pitch + (event.clientY - drag.y) * .006, -.04, .72);drag.x = event.clientX;drag.y = event.clientY;aim(); };
  const up = event => { if (drag?.id !== event.pointerId) return;if (canvas.hasPointerCapture?.(event.pointerId)) canvas.releasePointerCapture(event.pointerId);drag = null; };
  const keys = event => {
    if (event.key === 'ArrowLeft') yaw -= .15;else if (event.key === 'ArrowRight') yaw += .15;else if (event.key === 'ArrowUp') pitch = clamp(pitch + .08, -.04, .72);else if (event.key === 'ArrowDown') pitch = clamp(pitch - .08, -.04, .72);else return;
    event.preventDefault();aim();
  };
  const onLost = event => { event.preventDefault();lost = true; }, onRestored = () => { if (disposed) return;lost = false;last = performance.now();resize(); };
  const listeners = [['pointerdown', down], ['pointermove', move], ['pointerup', up], ['pointercancel', up], ['keydown', keys], ['webglcontextlost', onLost], ['webglcontextrestored', onRestored]];
  for (const [type, handler] of listeners) canvas.addEventListener(type, handler);
  const observer = new ResizeObserver(resize);observer.observe(container);
  const tick = now => {
    if (disposed) return;
    frame = requestAnimationFrame(tick);const step = Math.min(.05, (now - last) / 1000);last = now;
    if (paused || lost || document.hidden) return;
    // 가만히 있을 때는 새로 그릴 것이 있을 때만 그린다.
    if (motion === 'still' && !dirty) return;
    if (motion !== 'still') { elapsed += step;noya.update(elapsed, { greeting: elapsed % 2.8 }); }
    renderer.render(scene, camera);dirty = false;
  };
  const show = value => { for (const [name, root] of Object.entries(garments.roots)) root.visible = name === value;costume = value;dirty = true; };
  show('none');resize();frame = requestAnimationFrame(tick);
  return {
    canvas,
    setCostume(value) { if (!Object.hasOwn(garments.roots, value)) throw new RangeError('Costume must be none, scarf, or apron.');show(value); },
    setMotion(value) { if (!['still', 'wave'].includes(value)) throw new RangeError('Motion must be still or wave.');motion = value;elapsed = 0;if (value === 'still') noya.update(0, { reducedMotion: true });dirty = true; },
    // 옷장은 늘 온몸을 본다. 예전 시제품과 같은 이름의 호출만 받아 둔다.
    setView(value) { if (value !== 'full') throw new RangeError('View must be full.'); },
    setAngle(degrees) { if (!Number.isFinite(degrees)) return;yaw = THREE.MathUtils.degToRad(degrees);pitch = .10;aim(); },
    setQuality(value) { quality = value === 'low' ? 'low' : 'high';noya.setQuality(quality === 'low' ? 'balanced' : 'high');resize(); },
    setBackground(value) { scene.background = new THREE.Color(BACKGROUNDS[value] || BACKGROUNDS.paper);floorMaterial.opacity = value === 'night' ? .55 : .22;dirty = true; },
    setPaused(value) { paused = !!value;last = performance.now();dirty = true; },
    snapshot() { if (disposed || lost) throw new Error('3D 화면을 사용할 수 없는 동안에는 사진을 만들 수 없습니다.');renderer.render(scene, camera);return canvas.toDataURL('image/png'); },
    getStats: () => ({ renderer: 'three', character: 'noya', costume, motion, quality, paused, contextLost: lost, drawCalls: renderer.info.render.calls, triangles: renderer.info.render.triangles }),
    dispose() {
      if (disposed) return;disposed = true;cancelAnimationFrame(frame);observer.disconnect();for (const [type, handler] of listeners) canvas.removeEventListener(type, handler);
      garments.dispose();noya.dispose();floor.geometry.dispose();floorMaterial.dispose();environment.dispose();key.shadow.map?.dispose();renderer.dispose();renderer.forceContextLoss();canvas.remove();
    },
  };
}

export default createThreeLab;
