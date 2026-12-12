// SYNK PARK 입구 시안(2026-12-12)
// 360도 그림 한 장과 그 깊이 격자(tools/깊이굽기.py)로 광장을 입체로 세운다. 그림의 각 점을 제 방향으로, 잰 거리만큼 밀어낸
// 구 모양 그물이라 고개를 움직이면 가까운 캐릭터와 먼 대문이 서로 다르게 움직이고, VR에서는 두 눈에 다른 깊이로 보인다.
// 멀미 원칙: 사용자가 끌거나 고개를 움직일 때만 바뀐다. 손을 떼면 그 자리에 서고, 스스로 돌거나 걷지 않는다.
// 다른 곳으로 옮길 때는 검은 막을 한 번 덮고 바로 바꾼다.
import * as THREE from 'three';
import { LOOKS, LANDS, CHARACTERS, WORKPLACES } from './looks.mjs';

const EYE = 1.6;          // 그림을 찍은 눈높이(m)
const NEAR = 1, FAR = 120; // depth.bin 정규화 범위(m)
const GW = 512, GH = 256;  // 깊이 격자
const D2R = Math.PI / 180;
const ZONES = { stage: { w: 16, lo: -8, hi: 5 }, village: { w: 9, lo: 1, hi: 18 }, work: { w: 24, lo: -8, hi: 5 }, river: { w: 12, lo: -6, hi: 6 } };

const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const coarse = matchMedia('(pointer: coarse)').matches;
const $ = (s, r = document) => r.querySelector(s);
const clamp = THREE.MathUtils.clamp;
const wrap180 = (a) => ((a + 540) % 360) - 180;
const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch { /* 저장이 막힌 브라우저도 그대로 쓴다 */ } }
};

// ───────── 렌더러와 장면
const canvas = $('#stage');
const fadeEl = $('#fade'), fadeText = $('#fade-text');
function fatal(text) {
  // 장면을 아예 열 수 없을 때: 검은 막에 까닭을 남기고 화면 읽기 프로그램에도 알린다
  fadeText.textContent = text;
  fadeText.setAttribute('role', 'alert');
  fadeEl.removeAttribute('aria-hidden');
  fadeEl.classList.add('is-on', 'is-loading');
}
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
} catch (e) {
  fatal('이 브라우저에서는 장면을 열 수 없습니다. 최신 Chrome이나 Safari에서 다시 열어 주세요.');
  throw e;
}
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(innerWidth, innerHeight, false);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.xr.enabled = true;
renderer.xr.setReferenceSpaceType('local');

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0a0a0a);
const camera = new THREE.PerspectiveCamera(75, innerWidth / innerHeight, 0.05, 600);
camera.rotation.order = 'YXZ';
camera.position.set(0, EYE, 0);

const pano = new THREE.Group();
pano.position.set(0, EYE, 0);
scene.add(pano);

// ───────── 구 모양 그물(경도 512칸 × 위도 256칸). 꼭짓점 방향과 그림 좌표는 한 번만 만들고, 결을 바꿀 때 거리만 다시 넣는다
const COLS = GW + 1, ROWS = GH + 1;
const dirs = new Float32Array(COLS * ROWS * 3);
const geo = new THREE.BufferGeometry();
{
  const uv = new Float32Array(COLS * ROWS * 2);
  for (let j = 0; j < ROWS; j++) {
    const lat = Math.PI / 2 - (j / GH) * Math.PI, cl = Math.cos(lat), sl = Math.sin(lat);
    for (let i = 0; i < COLS; i++) {
      const lon = (i / GW) * 2 * Math.PI - Math.PI, k = j * COLS + i;
      dirs[k * 3] = cl * Math.sin(lon); dirs[k * 3 + 1] = sl; dirs[k * 3 + 2] = -cl * Math.cos(lon);
      uv[k * 2] = i / GW; uv[k * 2 + 1] = 1 - j / GH;
    }
  }
  const idx = new Uint32Array(GW * GH * 6);
  let n = 0;
  for (let j = 0; j < GH; j++) for (let i = 0; i < GW; i++) {
    const a = j * COLS + i, b = a + 1, c = a + COLS, d = c + 1;
    idx[n++] = a; idx[n++] = c; idx[n++] = b; idx[n++] = b; idx[n++] = c; idx[n++] = d;
  }
  geo.setIndex(new THREE.BufferAttribute(idx, 1));
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(COLS * ROWS * 3), 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
}
const mat = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
// 화면판 투영: 넓은 시야를 보통 원근으로 그리면 양끝이 두 배 넘게 늘어난다(1440 화면 왼쪽 끝의 몽글이 주둥이처럼 보였다).
// Pannini(d=1)로 펴면 가운데 크기는 그대로이고 세로줄은 곧으며, 가로 120도 끝에서도 1.33배만 커진다. VR은 기기 눈의 원근 그대로 그린다
const proj = { pan: { value: 1 }, scale: { value: new THREE.Vector2(1, 1) }, depth: { value: new THREE.Vector2(0.05, 400) }, hfov: 120 };
mat.onBeforeCompile = (sh) => {
  sh.uniforms.uPan = proj.pan; sh.uniforms.uScale = proj.scale; sh.uniforms.uDepth = proj.depth;
  sh.vertexShader = sh.vertexShader
    .replace('#include <common>', '#include <common>\nuniform float uPan;\nuniform vec2 uScale;\nuniform vec2 uDepth;')
    .replace('#include <project_vertex>', `#include <project_vertex>
  if (uPan > 0.5) {
    vec3 q = mvPosition.xyz;
    float h = max(length(q.xz), 1e-4);
    float phi = atan(q.x, -q.z);
    float S = 2.0 / max(1.0 + cos(phi), 1e-3);
    vec2 s = clamp(vec2(S * sin(phi), S * q.y / h) / uScale, -40.0, 40.0);
    float z = clamp((length(q) - uDepth.x) / (uDepth.y - uDepth.x), 0.0, 1.0) * 2.0 - 1.0;
    gl_Position = vec4(s, abs(phi) > 2.6 ? 2.0 : z, 1.0);
  }`);
};
const mesh = new THREE.Mesh(geo, mat);
mesh.frustumCulled = false;
mesh.visible = false;
pano.add(mesh);

function decodeDepth(buf) {
  const q = new Uint16Array(buf);
  if (q.length !== GW * GH) throw new Error(`깊이 격자 크기가 다르다: ${q.length}`);
  const a = 1 / NEAR - 1 / FAR, b = 1 / FAR;
  const inv = new Float32Array(GW * GH);
  for (let k = 0; k < inv.length; k++) inv[k] = (q[k] / 65535) * a + b;
  // 가까운 것과 먼 것의 경계에서 그림이 찢어지듯 늘어나는 것을 누그러뜨리는 3×3 평균(가로는 감아서).
  // 깊이 격자(0.7도 칸)가 그림 윤곽(0.09도)보다 거칠어 경계가 어긋나는데, 평균을 내면 고개를 움직일 때 덜 찢어진다
  const out = new Float32Array(inv.length);
  for (let y = 0; y < GH; y++) for (let x = 0; x < GW; x++) {
    let s = 0;
    for (let dy = -1; dy <= 1; dy++) {
      const row = clamp(y + dy, 0, GH - 1) * GW;
      for (let dx = -1; dx <= 1; dx++) s += inv[row + ((x + dx + GW) % GW)];
    }
    out[y * GW + x] = s / 9;
  }
  return out;
}
function invAt(inv, x, y) {
  const x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0;
  const xa = ((x0 % GW) + GW) % GW, xb = (xa + 1) % GW;
  const ya = clamp(y0, 0, GH - 1), yb = clamp(y0 + 1, 0, GH - 1);
  const top = inv[ya * GW + xa] * (1 - fx) + inv[ya * GW + xb] * fx;
  const bot = inv[yb * GW + xa] * (1 - fx) + inv[yb * GW + xb] * fx;
  return top * (1 - fy) + bot * fy;
}
const distAt = (inv, lonDeg, latDeg) => 1 / invAt(inv, ((lonDeg + 180) / 360) * GW - 0.5, ((90 - latDeg) / 180) * GH - 0.5);
const dirOf = (lonDeg, latDeg, out = new THREE.Vector3()) => {
  const lo = lonDeg * D2R, la = latDeg * D2R, cl = Math.cos(la);
  return out.set(cl * Math.sin(lo), Math.sin(la), -cl * Math.cos(lo));
};
function applyDepth(inv) {
  const pos = geo.attributes.position.array;
  for (let j = 0; j < ROWS; j++) for (let i = 0; i < COLS; i++) {
    const k = j * COLS + i, d = 1 / invAt(inv, i - 0.5, j - 0.5);
    pos[k * 3] = dirs[k * 3] * d; pos[k * 3 + 1] = dirs[k * 3 + 1] * d; pos[k * 3 + 2] = dirs[k * 3 + 2] * d;
  }
  geo.attributes.position.needsUpdate = true;
  geo.computeBoundingSphere();
}

// ───────── 결 불러오기
const cache = new Map();
const texLoader = new THREE.TextureLoader();
let current = null;
let showToken = 0;
async function depthOf(look) {
  const c = cache.get(look.id) || {};
  cache.set(look.id, c);
  if (!c.inv) {
    const r = await fetch(look.dir + 'depth.bin');
    if (!r.ok) throw new Error(`깊이 격자를 못 받았다: ${r.status}`);
    c.inv = decodeDepth(await r.arrayBuffer());
  }
  return c;
}
async function loadLook(look) {
  const c = await depthOf(look);
  if (!c.tex) {
    const tex = await texLoader.loadAsync(look.dir + 'scene.webp');
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    c.tex = tex;
  }
  return c;
}
// 검은 막: 여러 일이 겹쳐도 마지막 일이 끝날 때 한 번만 걷는다. HTML이 처음부터 덮어 둔 막은 첫 결 바꾸기가 쥔 것으로 친다
let covers = 1, lookHold = true, coverReady = Promise.resolve();
const coverWait = () => new Promise((res) => setTimeout(res, reduced ? 0 : 270));
function coverOn() {
  if (covers++ === 0) { fadeEl.classList.add('is-on'); coverReady = coverWait(); }
  return coverReady;
}
async function coverOff() {
  if (covers === 0 || --covers > 0) return;
  fadeEl.classList.remove('is-on', 'is-loading');
  await coverWait();
}
function holdLook(on) {
  if (on) { if (lookHold) return coverReady; lookHold = true; return coverOn(); }
  if (!lookHold) return Promise.resolve();
  lookHold = false;
  return coverOff();
}
async function showLook(id) {
  const look = LOOKS.find((l) => l.id === id) || LOOKS[0];
  const token = ++showToken;
  setLookUI(look.id);
  // 바꾸는 중에 지금 결을 다시 고르면 바꾸기를 거두고 막을 걷는다(늦게 끝난 옛 요청은 토큰이 달라 스스로 멈춘다)
  if (current && current.look.id === look.id) { holdLook(false); return; }
  await holdLook(true);
  if (token !== showToken) return;
  let c;
  try { c = await loadLook(look); } catch (e) {
    if (token !== showToken) return;
    console.error(e);
    if (!current) { fatal('장면을 불러오지 못했습니다. 새로 고침해 주세요.'); return; }
    setLookUI(current.look.id);
    toast('그 분위기를 불러오지 못했습니다. 잠시 뒤 다시 골라 주세요.');
    holdLook(false);
    return;
  }
  if (token !== showToken) return;
  const prev = current;
  mat.map = c.tex; mat.needsUpdate = true;
  applyDepth(c.inv);
  mesh.visible = true;
  current = { look, inv: c.inv };
  if (prev) { const pc = cache.get(prev.look.id); if (pc && pc.tex) { pc.tex.dispose(); pc.tex = null; } }
  store.set('synk-park-look', look.id);
  const url = new URL(location.href); url.searchParams.set('look', look.id); history.replaceState(null, '', url);
  placeVrLabels();
  hideBubble();
  if (cardLand) fillCard(cardLand);
  renderer.render(scene, camera);
  await holdLook(false);
}
let toastTimer = 0;
function toast(text) {
  const el = $('#toast');
  el.textContent = text; el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, 4200);
}

// ───────── 둘러보기(끌기, 고개 시차, 화살표 키). 손을 떼면 그 자리에 선다(관성으로 더 돌면 멀미가 난다)
const narrowNow = () => innerWidth <= 760;
// 넓은 화면은 조금 내려다봐서 캐릭터 발끝이 아래 줄 단추보다 위에 오게 한다
const view = { lon: 0, lat: narrowNow() ? -4 : -12 };
const pointer = { x: innerWidth / 2, y: innerHeight / 2, inside: false };
const sway = new THREE.Vector2();
let drag = null;
function fitFov() {
  const aspect = innerWidth / innerHeight;
  // 넓은 화면은 가로 120도(가운데 크기는 보통 원근 98도와 같고 다섯 친구가 양끝까지 들어온다). 아주 긴 창이나 정사각에 가까운 창은
  // 가운데 세로 시야를 60~90도 안에 둔다. 세로 화면은 세로 100도로 세 친구가 잘리지 않고 들어오게 한다
  const ymax = aspect >= 1 ? clamp((2 * Math.tan(30 * D2R)) / aspect, Math.tan(30 * D2R), 1) : Math.tan(50 * D2R);
  const xmax = ymax * aspect;
  proj.scale.value.set(xmax, ymax);
  proj.hfov = (4 * Math.atan(xmax / 2)) / D2R;
  camera.fov = (2 * Math.atan(ymax)) / D2R;
  camera.aspect = aspect;
  camera.updateProjectionMatrix();
}
fitFov();
canvas.addEventListener('pointerdown', (e) => {
  if (renderer.xr.isPresenting || (e.pointerType === 'mouse' && e.button !== 0)) return;
  canvas.setPointerCapture(e.pointerId);
  drag = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: 0, t0: performance.now() };
  canvas.classList.add('is-dragging');
});
canvas.addEventListener('pointermove', (e) => {
  pointer.x = e.clientX; pointer.y = e.clientY; pointer.inside = true;
  if (drag && e.pointerId === drag.id) {
    // 가운데에서 손가락 밑의 장면이 손가락을 그대로 따라오는 비율(Pannini 가운데는 1px당 2·ymax/높이 라디안)
    const k = (2 * proj.scale.value.y) / D2R / innerHeight, dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    drag.x = e.clientX; drag.y = e.clientY; drag.moved += Math.abs(dx) + Math.abs(dy);
    view.lon = wrap180(view.lon - dx * k);
    view.lat = clamp(view.lat + dy * k, -78, 78);
    if (drag.moved > 12) hint(false);
  } else if (e.pointerType === 'mouse') {
    const h = hitScreen(e.clientX, e.clientY);
    canvas.classList.toggle('is-hot', !!h);
  }
});
function endDrag(e, cancelled) {
  if (!drag || e.pointerId !== drag.id) return;
  const click = !cancelled && drag.moved < 8 && performance.now() - drag.t0 < 650;
  drag = null;
  canvas.classList.remove('is-dragging');
  if (click) clickScreen(e.clientX, e.clientY);
}
canvas.addEventListener('pointerup', (e) => endDrag(e, false));
canvas.addEventListener('pointercancel', (e) => endDrag(e, true));
canvas.addEventListener('pointerleave', () => { pointer.inside = false; });
addEventListener('keydown', (e) => {
  if (renderer.xr.isPresenting) return;
  if (e.key === 'Escape') { if (!card.hidden) { e.preventDefault(); closeCard(); } return; }
  // 분위기 줄과 안내판 안에서는 방향키를 그쪽에 맡긴다(결을 고르며 시점까지 돌거나, 안내판이 안 밀리는 일을 막는다)
  if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.target.closest?.('input,textarea,select,.looks,.card')) return;
  const step = { ArrowLeft: [-15, 0], ArrowRight: [15, 0], ArrowUp: [0, 8], ArrowDown: [0, -8] }[e.key];
  if (step) { e.preventDefault(); view.lon = wrap180(view.lon + step[0]); view.lat = clamp(view.lat + step[1], -78, 78); hint(false); }
});
addEventListener('resize', () => { renderer.setSize(innerWidth, innerHeight, false); fitFov(); });

function desktopTick() {
  // 마우스 자리를 따라 머리가 몇 cm 움직인 만큼만 시차를 준다(끄는 중이나 터치에서는 멈춘다)
  const tx = !coarse && !drag && pointer.inside && !reduced ? (pointer.x / innerWidth) * 2 - 1 : 0;
  const ty = !coarse && !drag && pointer.inside && !reduced ? (pointer.y / innerHeight) * 2 - 1 : 0;
  sway.x += (tx * 0.08 - sway.x) * 0.06;
  sway.y += (-ty * 0.04 - sway.y) * 0.06;
  camera.rotation.set(view.lat * D2R, -view.lon * D2R, 0);
  camera.position.set(0, EYE, 0);
  camera.translateX(sway.x);
  camera.translateY(sway.y);
  // 카메라를 찍은 자리에서 뒤로 물리면(0.3~0.9 m 시험) 캐릭터 옆에 그림이 늘어난 줄이 생겼다. 찍은 자리를 지킨다
}

// ───────── 고르기: 광선이 그물에 닿는 자리를 구의 반지름을 깊이에 맞춰 몇 번 고쳐 가며 찾는다
const ray = new THREE.Raycaster();
const tmpM = new THREE.Matrix4();
function anglesFromRay(originW, dirW) {
  const o = pano.worldToLocal(originW.clone());
  const d = dirW.clone().transformDirection(tmpM.copy(pano.matrixWorld).invert());
  let R = 3, lon = 0, lat = 0;
  for (let it = 0; it < 6; it++) {
    const od = o.dot(d), disc = od * od - (o.lengthSq() - R * R);
    if (disc < 0) break;
    const p = o.clone().addScaledVector(d, -od + Math.sqrt(disc)).normalize();
    lon = Math.atan2(p.x, -p.z) / D2R; lat = Math.asin(clamp(p.y, -1, 1)) / D2R;
    R = distAt(current.inv, lon, lat);
  }
  return { lon, lat };
}
function hitAngles(lon, lat) {
  if (!current) return null;
  for (const c of CHARACTERS) {
    const [l0, l1, b0, b1] = current.look.chars[c.id];
    if (lon >= l0 && lon <= l1 && lat >= b0 && lat <= b1) return { kind: 'char', id: c.id };
  }
  for (const land of LANDS) {
    const [alon, alat] = current.look.lands[land.id], z = ZONES[land.id];
    if (Math.abs(wrap180(lon - alon)) <= z.w && lat >= z.lo && lat <= alat + z.hi) return { kind: 'land', id: land.id };
  }
  return null;
}
const rayO = new THREE.Vector3(), rayD = new THREE.Vector3();
function screenRay(x, y) {
  // 그물과 같은 Pannini 투영을 거꾸로 풀어 화면 한 점의 방향을 얻는다
  const X = ((x / innerWidth) * 2 - 1) * proj.scale.value.x, Y = (1 - (y / innerHeight) * 2) * proj.scale.value.y;
  const phi = 2 * Math.atan(X / 2), S = 2 / (1 + Math.cos(phi));
  camera.getWorldPosition(rayO);
  rayD.set(Math.sin(phi), Y / S, -Math.cos(phi)).normalize().transformDirection(camera.matrixWorld);
  return { origin: rayO, direction: rayD };
}
function hitScreen(x, y) {
  if (!current) return null;
  const r = screenRay(x, y), a = anglesFromRay(r.origin, r.direction);
  return hitAngles(a.lon, a.lat);
}
function clickScreen(x, y) {
  const h = hitScreen(x, y);
  hint(false);
  if (!h) { closeCard(); return; }
  if (h.kind === 'char') greet(h.id);
  else openLand(h.id, { turn: false });
}

// ───────── 캐릭터 인사(소리와 이름)
const sounds = new Map();
let bubble = null;
function greet(id) {
  const c = CHARACTERS.find((x) => x.id === id);
  if (!c) return;
  let a = sounds.get(id);
  if (!a) { a = new Audio(c.sound); a.preload = 'auto'; sounds.set(id, a); }
  try { a.currentTime = 0; const p = a.play(); if (p) p.catch(() => {}); } catch { /* 소리를 못 내는 환경이면 이름만 띄운다 */ }
  bubble = { id, until: performance.now() + 2400 };
  const el = $('#bubble');
  el.querySelector('b').textContent = c.name;
  el.hidden = false; el.classList.remove('is-gone');
  if (renderer.xr.isPresenting) showVrBubble(id);
}
function hideBubble() { bubble = null; const el = $('#bubble'); if (el) el.hidden = true; }

// ───────── 장면 속 이름표(화면판)
const tagsEl = $('#tags');
const tagEls = new Map();
for (const land of LANDS) {
  const b = document.createElement('button');
  b.type = 'button'; b.className = 'tag'; b.dataset.land = land.id;
  b.setAttribute('aria-label', `${land.name}: ${land.line}`);
  b.innerHTML = `<span class="tag-box"><b></b><small></small></span><i class="tag-line"></i>`;
  b.querySelector('b').textContent = land.name;
  b.querySelector('small').textContent = land.line;
  b.addEventListener('click', () => { hint(false); openLand(land.id, { turn: false, from: b }); });
  tagsEl.append(b);
  tagEls.set(land.id, b);
}
{
  const bub = document.createElement('div');
  bub.id = 'bubble'; bub.className = 'bubble'; bub.hidden = true;
  bub.setAttribute('aria-live', 'polite');
  bub.innerHTML = '<b></b><i></i>';
  tagsEl.append(bub);
}
const tmpV = new THREE.Vector3(), tmpP = new THREE.Vector3();
function anchorWorld(lon, lat, maxD = 40) {
  const d = clamp(distAt(current.inv, lon, lat), 2, maxD);
  return pano.localToWorld(dirOf(lon, lat, tmpV).multiplyScalar(d));
}
// 세상의 한 점이 화면 어디에 오는지(그물과 같은 Pannini 투영). 받은 점은 건드리지 않는다
// (예전에는 받은 점에서 카메라 자리를 빼 버려 이름표와 말풍선이 눈높이 1.6 m만큼 아래로 내려앉았다)
function project(p) {
  const q = tmpP.copy(p).applyMatrix4(camera.matrixWorldInverse);
  const h = Math.hypot(q.x, q.z), phi = Math.atan2(q.x, -q.z);
  if (h < 1e-4 || Math.abs(phi) > 1.45) return { ok: false, x: 0, y: 0 };
  const S = 2 / (1 + Math.cos(phi));
  const sx = (S * Math.sin(phi)) / proj.scale.value.x, sy = (S * q.y) / h / proj.scale.value.y;
  return { ok: Math.abs(sx) < 1.15 && Math.abs(sy) < 1.15, x: (sx * 0.5 + 0.5) * innerWidth, y: (-sy * 0.5 + 0.5) * innerHeight };
}
function updateOverlay() {
  if (!current) return;
  for (const land of LANDS) {
    const el = tagEls.get(land.id), [lon, lat] = current.look.lands[land.id];
    const s = project(anchorWorld(lon, lat));
    if (!s.ok) { el.hidden = true; continue; }
    el.hidden = false;
    el.style.transform = `translate3d(${s.x.toFixed(1)}px,${s.y.toFixed(1)}px,0) translate(-50%,-100%)`;
  }
  const bel = $('#bubble');
  if (bubble) {
    // 누르기 상자는 머리 위로 1.5도쯤 넉넉하게 잡혀 있다. 말풍선의 선 끝은 머리 꼭대기 바로 위(1도 안쪽)에 오게 내린다
    const [l0, l1, , b1] = current.look.chars[bubble.id];
    const s = project(anchorWorld((l0 + l1) / 2, b1 - 0.8, 10));
    const left = bubble.until - performance.now();
    if (left < 0) { hideBubble(); }
    else {
      bel.hidden = !s.ok;
      bel.classList.toggle('is-gone', left < 300);
      bel.style.transform = `translate3d(${s.x.toFixed(1)}px,${s.y.toFixed(1)}px,0) translate(-50%,-100%)`;
    }
  }
  updateLandArrows();
}

// ───────── 젤리 알약 줄(회색 홈 하나에 고른 칸만 흰 젤리: 앞쪽 끝이 먼저 닿고 뒤쪽 끝이 따라온다). 분위기 줄과 구역 줄이 함께 쓴다
function groove(bar) {
  const jelly = bar.querySelector('.jelly');
  let at = null;
  return {
    place(btn, move) {
      const to = { x: btn.offsetLeft, w: btn.offsetWidth };
      if (move && at && !reduced && jelly.animate && (at.x !== to.x || at.w !== to.w)) {
        const r = to.x > at.x, L = (a, c, t) => a + (c - a) * t;
        const l = r ? L(at.x, to.x, 0.22) : L(at.x, to.x, 0.78);
        const rr = r ? L(at.x + at.w, to.x + to.w, 0.78) : L(at.x + at.w, to.x + to.w, 0.22);
        jelly.animate([
          { transform: `translateX(${at.x}px) scaleY(1)`, width: at.w + 'px' },
          { transform: `translateX(${l}px) scaleY(.88)`, width: rr - l + 'px', offset: 0.45 },
          { transform: `translateX(${to.x}px) scaleY(1.05)`, width: to.w + 'px', offset: 0.78 },
          { transform: `translateX(${to.x}px) scaleY(1)`, width: to.w + 'px' }
        ], { duration: 480, easing: 'cubic-bezier(.3,.7,.25,1)' });
      }
      jelly.style.transform = `translateX(${to.x}px)`; jelly.style.width = to.w + 'px';
      jelly.classList.remove('is-off');
      at = to;
    },
    hide() { jelly.classList.add('is-off'); at = null; }
  };
}

// ───────── 네 구역 길잡이(화살표가 지금 보는 쪽 기준으로 그 구역 방향을 가리키고, 안내판이 열린 구역에 젤리가 선다)
const landsNav = $('#lands'), landsGroove = groove(landsNav);
const arrowEls = new Map(), landBtns = [];
for (const land of LANDS) {
  const b = document.createElement('button');
  b.type = 'button'; b.dataset.land = land.id;
  b.innerHTML = '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M6 10.5V1.8M2.4 5.2 6 1.6l3.6 3.6"/></svg><span></span>';
  b.querySelector('span').textContent = land.name;
  b.addEventListener('click', () => { hint(false); openLand(land.id, { turn: true, from: b }); });
  landsNav.append(b);
  landBtns.push(b);
  arrowEls.set(land.id, { svg: b.querySelector('svg'), last: 999 });
}
function setLandUI(id) {
  for (const b of landBtns) b.setAttribute('aria-current', String(b.dataset.land === id));
  const on = id && landBtns.find((b) => b.dataset.land === id);
  if (on) landsGroove.place(on, true); else landsGroove.hide();
}
function updateLandArrows() {
  for (const land of LANDS) {
    const a = arrowEls.get(land.id), rel = Math.round(wrap180(current.look.lands[land.id][0] - view.lon));
    if (rel !== a.last) { a.svg.style.transform = `rotate(${rel}deg)`; a.last = rel; }
  }
}

// ───────── 구역 안내
const card = $('#card'), cardIn = card.querySelector('.card-in');
let cardLand = null, cardOpener = null;
// 안내판 아래에 더 읽을 것이 남았으면 끝을 흐리게 접어 밀어 볼 수 있다는 것을 보인다
function updateCardMore() { card.classList.toggle('is-more', cardIn.scrollHeight - cardIn.clientHeight - cardIn.scrollTop > 4); }
cardIn.addEventListener('scroll', updateCardMore, { passive: true });
function rowLink(row, name, act) {
  row.innerHTML = '<b></b><span></span>';
  row.querySelector('b').textContent = name;
  row.querySelector('span').innerHTML = act;
  return row;
}
function fillCard(id) {
  const land = LANDS.find((l) => l.id === id);
  card.querySelector('.card-no').textContent = land.no;
  card.querySelector('.card-title').textContent = land.name;
  card.querySelector('.card-line').textContent = land.line;
  card.querySelector('.card-body').textContent = land.body;
  card.querySelector('.card-now').textContent = land.now;
  const extra = card.querySelector('.card-extra');
  extra.replaceChildren();
  // 일터와 친구는 사진 카드 대신 한 줄씩 적는다(같은 얼굴 사진 넉 장이 AI 사진처럼 보였고, 둘째 줄이 판 아래에서 잘렸다)
  if (id === 'work') {
    const list = document.createElement('div'); list.className = 'rowlist';
    for (const w of WORKPLACES) {
      const a = rowLink(document.createElement('a'), w.name, '열기<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M4 2.5h5.5V8M9.5 2.5l-7 7"/></svg>');
      a.href = w.href; a.target = '_blank'; a.rel = 'noopener';
      a.setAttribute('aria-label', `${w.name} 실사 VR 열기(새 창)`);
      list.append(a);
    }
    extra.append(list);
  } else if (id === 'village') {
    const list = document.createElement('div'); list.className = 'rowlist';
    for (const c of CHARACTERS) {
      const b = rowLink(document.createElement('button'), c.name, '인사하기');
      b.type = 'button';
      b.addEventListener('click', () => greet(c.id));
      list.append(b);
    }
    extra.append(list);
  }
}
async function openLand(id, { turn, from = null }) {
  if (!current) return;
  if (turn) {
    // 그 구역이 안내판에 가리지 않게 세운다: 넓은 화면은 안내판 왼쪽, 폰은 아래에서 올라오는 안내판 위쪽
    const [lon, lat] = current.look.lands[id];
    const narrow = narrowNow();
    const toLon = wrap180(lon + (narrow ? 0 : proj.hfov * 0.16));
    // 폰은 이름표가 머리줄 바로 아래(화면 위에서 약 4분의 1)에 오도록 내려다본다
    const toLat = narrow ? clamp(lat - camera.fov * 0.31, -32, 4) : clamp(lat - (id === 'village' ? 10 : 16), -12, 4);
    if (Math.abs(wrap180(toLon - view.lon)) > 8 || Math.abs(toLat - view.lat) > 8) {
      await coverOn();
      view.lon = toLon; view.lat = toLat;
      desktopTick(); renderer.render(scene, camera);
      await coverOff();
    }
  }
  cardLand = id;
  if (from) cardOpener = from;
  fillCard(id);
  card.hidden = false;
  cardIn.scrollTop = 0;
  updateCardMore();
  for (const [k, el] of tagEls) el.classList.toggle('is-open', k === id);
  setLandUI(id);
  // 키보드로 연 사람이 바로 안내판을 읽고 방향키로 밀 수 있게 글 칸에 초점을 옮긴다(닫으면 연 단추로 돌아간다)
  cardIn.focus({ preventScroll: true });
}
function closeCard() {
  if (card.hidden) return;
  const back = card.contains(document.activeElement), land = cardLand;
  cardLand = null;
  card.hidden = true;
  for (const el of tagEls.values()) el.classList.remove('is-open');
  setLandUI(null);
  if (back) {
    const o = cardOpener && cardOpener.isConnected && cardOpener.getClientRects().length ? cardOpener : landsNav.querySelector(`[data-land="${land}"]`);
    if (o) o.focus({ preventScroll: true });
  }
  cardOpener = null;
}
card.querySelector('.card-x').addEventListener('click', closeCard);

// ───────── 길잡이 한 줄
let hintShown = true;
function hint(on) { if (hintShown === on) return; hintShown = on; $('#hint').classList.toggle('is-off', !on); }

// ───────── 분위기 고르기
const looksBar = $('.looks'), looksGroove = groove(looksBar), lookBtns = [...looksBar.querySelectorAll('[data-look]')];
function setLookUI(id) {
  for (const b of lookBtns) {
    const on = b.dataset.look === id;
    b.setAttribute('aria-checked', String(on)); b.tabIndex = on ? 0 : -1;
    if (on) looksGroove.place(b, looksBar.classList.contains('on'));
  }
}
lookBtns.forEach((b, i) => {
  b.addEventListener('click', () => showLook(b.dataset.look));
  b.addEventListener('keydown', (e) => {
    const k = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (!k) return;
    e.preventDefault();
    const n = lookBtns[(i + k + lookBtns.length) % lookBtns.length];
    n.focus(); showLook(n.dataset.look);
  });
});
addEventListener('resize', () => {
  const on = lookBtns.find((b) => b.getAttribute('aria-checked') === 'true'); if (on) looksGroove.place(on, false);
  const land = landBtns.find((b) => b.getAttribute('aria-current') === 'true'); if (land) landsGroove.place(land, false);
  if (!card.hidden) updateCardMore();
});

// ───────── VR
const vrBtn = $('#vr'), vrNote = $('#vr-note');
let xrOK = false;
if (navigator.xr && navigator.xr.isSessionSupported) {
  navigator.xr.isSessionSupported('immersive-vr').then((ok) => { xrOK = ok; vrBtn.closest('.vr-wrap').classList.toggle('is-ok', ok); }).catch(() => {});
}
vrBtn.addEventListener('click', async () => {
  if (!xrOK) { vrNote.hidden = !vrNote.hidden; return; }
  try {
    const session = await navigator.xr.requestSession('immersive-vr', { optionalFeatures: ['hand-tracking'] });
    await renderer.xr.setSession(session);
  } catch (e) {
    console.error(e);
    vrNote.textContent = 'VR을 시작하지 못했습니다. 기기 브라우저에서 다시 눌러 주세요.';
    vrNote.hidden = false;
  }
});

const vrRoot = new THREE.Group();
vrRoot.visible = false;
pano.add(vrRoot);
const vrLabels = [];
let vrPanel = null, vrBubble = null;
// 손잡이마다 따로 잠근다(두 손잡이가 한 잠금을 쓰면 가만히 있는 쪽이 매 프레임 잠금을 풀어 30도씩 계속 돌았다)
const turnLatch = new WeakMap();
const headW = new THREE.Vector3();
function snapTurn(deg) {
  // 머리를 축으로 세상을 돌린다(공원 가운데를 축으로 돌리면 자리를 옮긴 사람에게는 세상이 휘둘린다)
  renderer.xr.getCamera().getWorldPosition(headW);
  const a = deg * D2R, c = Math.cos(a), s = Math.sin(a), dx = pano.position.x - headW.x, dz = pano.position.z - headW.z;
  pano.position.x = headW.x + dx * c + dz * s;
  pano.position.z = headW.z - dx * s + dz * c;
  pano.rotation.y += a;
}

function canvasText(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), c);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}
const KR = '"SYNK Sans", SUIT, "Malgun Gothic", sans-serif';
function labelMesh(title, sub, angDeg, dist) {
  const g0 = document.createElement('canvas').getContext('2d');
  g0.font = `700 60px ${KR}`; const w1 = g0.measureText(title).width;
  g0.font = `500 34px ${KR}`; const w2 = sub ? g0.measureText(sub).width : 0;
  const W = Math.ceil(Math.max(w1, w2) + 76), H = sub ? 168 : 108;
  const tex = canvasText(W, H, (g) => {
    g.fillStyle = 'rgba(11,11,11,0.8)'; g.fillRect(0, 0, W, H);
    g.strokeStyle = 'rgba(255,255,255,0.32)'; g.lineWidth = 2; g.strokeRect(1, 1, W - 2, H - 2);
    g.fillStyle = '#fff'; g.font = `700 60px ${KR}`; g.textBaseline = 'alphabetic'; g.fillText(title, 38, 80);
    if (sub) { g.fillStyle = 'rgba(255,255,255,0.74)'; g.font = `500 34px ${KR}`; g.fillText(sub, 38, 134); }
  });
  const h = 2 * dist * Math.tan((angDeg * D2R) / 2), w = h * (W / H);
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthTest: false }));
  m.renderOrder = 10;
  return m;
}
function disposeMesh(m) { if (!m) return; m.geometry.dispose(); m.material.map?.dispose(); m.material.dispose(); m.parent?.remove(m); }
function placeVrLabels() {
  vrLabels.splice(0).forEach((l) => disposeMesh(l));
  if (!current || !renderer.xr.isPresenting) return;
  for (const land of LANDS) {
    const [lon, lat] = current.look.lands[land.id];
    const d = clamp(distAt(current.inv, lon, lat) * 0.85, 2.5, 14);
    const m = labelMesh(land.name, land.line, 3.4, d);
    m.position.copy(dirOf(lon, lat + 2.2).multiplyScalar(d));
    m.userData.land = land.id;
    vrRoot.add(m);
    m.lookAt(pano.localToWorld(new THREE.Vector3()));
    vrLabels.push(m);
  }
}
function showVrBubble(id) {
  disposeMesh(vrBubble); vrBubble = null;
  const c = CHARACTERS.find((x) => x.id === id), [l0, l1, , b1] = current.look.chars[id];
  const lon = (l0 + l1) / 2, d = clamp(distAt(current.inv, lon, b1 - 6) * 0.9, 1.2, 6);
  vrBubble = labelMesh(c.name, '', 2.6, d);
  vrBubble.position.copy(dirOf(lon, b1 + 1.5).multiplyScalar(d));
  vrRoot.add(vrBubble);
  vrBubble.lookAt(pano.localToWorld(new THREE.Vector3()));
  vrBubble.userData.until = performance.now() + 2400;
}
function wrapLines(g, text, maxW) {
  const words = text.split(' '), lines = []; let line = '';
  for (const w of words) { const t = line ? line + ' ' + w : w; if (g.measureText(t).width > maxW && line) { lines.push(line); line = w; } else line = t; }
  if (line) lines.push(line);
  return lines;
}
function openVrPanel(id) {
  closeVrPanel();
  const land = LANDS.find((l) => l.id === id), W = 1200, H = id === 'work' ? 980 : id === 'village' ? 820 : 640;
  const buttons = [];
  const tex = canvasText(W, H, (g) => {
    g.fillStyle = 'rgba(11,11,11,0.9)'; g.fillRect(0, 0, W, H);
    g.strokeStyle = 'rgba(255,255,255,0.22)'; g.lineWidth = 2; g.strokeRect(1, 1, W - 2, H - 2);
    g.fillStyle = 'rgba(255,255,255,0.6)'; g.font = `300 34px "Inter Tight", ${KR}`; g.fillText(land.no, 60, 92);
    g.fillStyle = '#fff'; g.font = `800 84px ${KR}`; g.fillText(land.name, 60, 186);
    g.font = `600 38px ${KR}`; g.fillText(land.line, 60, 246);
    g.fillStyle = 'rgba(255,255,255,0.76)'; g.font = `400 34px ${KR}`;
    let y = 312; for (const ln of wrapLines(g, land.body, W - 120)) { g.fillText(ln, 60, y); y += 50; }
    y += 18; g.fillStyle = 'rgba(255,255,255,0.18)'; g.fillRect(60, y, W - 120, 2); y += 54;
    g.fillStyle = '#fff'; g.font = `600 34px ${KR}`; g.fillText(land.now, 60, y);
    g.font = `600 32px ${KR}`; g.fillStyle = '#fff'; g.fillText('닫기', W - 130, 92);
    buttons.push({ x: W - 160, y: 40, w: 130, h: 80, act: () => closeVrPanel() });
    y += 40;
    if (id === 'work') {
      const cw = (W - 120 - 24) / 2;
      WORKPLACES.forEach((w, k) => {
        const bx = 60 + (k % 2) * (cw + 24), by = y + Math.floor(k / 2) * 92;
        g.strokeStyle = 'rgba(255,255,255,0.3)'; g.lineWidth = 2; g.strokeRect(bx, by, cw, 76);
        g.fillStyle = '#fff'; g.font = `700 34px ${KR}`; g.fillText(w.name, bx + 24, by + 50);
        g.fillStyle = 'rgba(255,255,255,0.6)'; g.font = `300 28px "Inter Tight", ${KR}`; g.fillText('열기', bx + cw - 74, by + 49);
        buttons.push({ x: bx, y: by, w: cw, h: 76, act: () => { const s = renderer.xr.getSession(); if (s) s.end().finally(() => { location.href = w.href; }); else location.href = w.href; } });
      });
    } else if (id === 'village') {
      const cw = (W - 120 - 4 * 16) / 5;
      CHARACTERS.forEach((c, k) => {
        const bx = 60 + k * (cw + 16), by = y;
        g.strokeStyle = 'rgba(255,255,255,0.3)'; g.lineWidth = 2; g.strokeRect(bx, by, cw, 96);
        g.fillStyle = '#fff'; g.font = `700 36px ${KR}`; const tw = g.measureText(c.name).width; g.fillText(c.name, bx + (cw - tw) / 2, by + 60);
        buttons.push({ x: bx, y: by, w: cw, h: 96, act: () => greet(c.id) });
      });
    }
  });
  const wM = 1.1, hM = wM * (H / W);
  const m = new THREE.Mesh(new THREE.PlaneGeometry(wM, hM), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthTest: false }));
  m.renderOrder = 20;
  // 지금 보는 쪽 1.4 m 앞, 눈보다 조금 아래에 세운다(고개를 크게 돌리지 않게)
  const head = new THREE.Vector3(), fwd = new THREE.Vector3();
  const xrCam = renderer.xr.getCamera();
  xrCam.getWorldPosition(head); xrCam.getWorldDirection(fwd); fwd.y = 0; fwd.normalize();
  const world = head.clone().addScaledVector(fwd, 1.4); world.y -= 0.18;
  vrRoot.add(m);
  m.position.copy(vrRoot.worldToLocal(world.clone()));
  m.lookAt(head);
  m.userData = { buttons, W, H };
  vrPanel = m;
}
function closeVrPanel() { disposeMesh(vrPanel); vrPanel = null; }

const controllers = [0, 1].map((i) => {
  const ctrl = renderer.xr.getController(i);
  const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 0, -1)]),
    new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.55 }));
  line.scale.z = 4;
  ctrl.add(line);
  ctrl.userData.line = line;
  ctrl.addEventListener('select', () => vrSelect(ctrl));
  scene.add(ctrl);
  return ctrl;
});
const cO = new THREE.Vector3(), cD = new THREE.Vector3(), cQ = new THREE.Quaternion();
function ctrlRay(ctrl) { ctrl.getWorldPosition(cO); ctrl.getWorldQuaternion(cQ); cD.set(0, 0, -1).applyQuaternion(cQ); return { o: cO, d: cD }; }
function vrSelect(ctrl) {
  if (!current) return;
  const { o, d } = ctrlRay(ctrl);
  ray.set(o, d);
  if (vrPanel) {
    const h = ray.intersectObject(vrPanel, false)[0];
    if (h && h.uv) {
      const { buttons, W, H } = vrPanel.userData, px = h.uv.x * W, py = (1 - h.uv.y) * H;
      const b = buttons.find((b) => px >= b.x && px <= b.x + b.w && py >= b.y && py <= b.y + b.h);
      if (b) b.act();
      return;
    }
  }
  const lh = ray.intersectObjects(vrLabels, false)[0];
  if (lh) { openVrPanel(lh.object.userData.land); return; }
  const a = anglesFromRay(o, d), hit = hitAngles(a.lon, a.lat);
  if (hit && hit.kind === 'char') greet(hit.id);
  else if (hit && hit.kind === 'land') openVrPanel(hit.id);
  else closeVrPanel();
}
function xrTick(frame) {
  const session = renderer.xr.getSession();
  if (session) {
    for (const src of session.inputSources) {
      const gp = src.gamepad; if (!gp || !gp.axes || !gp.axes.length) continue;
      const x = gp.axes.length >= 4 ? gp.axes[2] : gp.axes[0], held = turnLatch.get(src) === true;
      if (!held && Math.abs(x) > 0.7) { turnLatch.set(src, true); snapTurn(x > 0 ? 30 : -30); }
      else if (held && Math.abs(x) < 0.3) turnLatch.set(src, false);
    }
  }
  for (const ctrl of controllers) {
    const { o, d } = ctrlRay(ctrl);
    ray.set(o, d);
    const targets = vrPanel ? [vrPanel, ...vrLabels] : vrLabels;
    const h = ray.intersectObjects(targets, false)[0];
    ctrl.userData.line.scale.z = h ? h.distance : 4;
  }
  if (vrBubble && performance.now() > vrBubble.userData.until) { disposeMesh(vrBubble); vrBubble = null; }
}
renderer.xr.addEventListener('sessionstart', () => {
  document.body.classList.add('in-vr');
  closeCard(); hideBubble();
  proj.pan.value = 0; // VR은 기기 눈의 원근 그대로
  pano.position.set(0, 0, 0); pano.rotation.set(0, 0, 0);
  vrRoot.visible = true;
  placeVrLabels();
});
renderer.xr.addEventListener('sessionend', () => {
  document.body.classList.remove('in-vr');
  proj.pan.value = 1;
  pano.position.set(0, EYE, 0); pano.rotation.set(0, 0, 0);
  vrRoot.visible = false;
  closeVrPanel(); disposeMesh(vrBubble); vrBubble = null;
  placeVrLabels();
  // three가 화면판 카메라에 기기 눈의 시야와 투영을 덮어써 두므로 창 크기에 맞춰 다시 세운다
  fitFov();
});

// ───────── 그리기
renderer.setAnimationLoop((t, frame) => {
  if (renderer.xr.isPresenting) xrTick(frame);
  else desktopTick();
  renderer.render(scene, camera);
  if (!renderer.xr.isPresenting) updateOverlay();
});

// ───────── 시작
(async () => {
  const want = new URL(location.href).searchParams.get('look') || store.get('synk-park-look') || 'A';
  const first = LOOKS.some((l) => l.id === want) ? want : 'A';
  setLookUI(first);
  if (document.fonts && document.fonts.load) { try { await Promise.race([document.fonts.load(`700 16px ${KR}`), new Promise((r) => setTimeout(r, 1500))]); } catch { /* 글꼴이 늦어도 장면은 연다 */ } }
  looksBar.classList.add('on');
  const on = lookBtns.find((b) => b.dataset.look === first); if (on) looksGroove.place(on, false);
  await showLook(first);
  if (!current) return;
  // 나머지 결은 깊이 격자와 그림을 미리 받아 두기만 한다(그래픽 메모리에는 고를 때 올린다)
  for (const l of LOOKS) if (l.id !== first) { depthOf(l).catch(() => {}); const im = new Image(); im.decoding = 'async'; im.src = l.dir + 'scene.webp'; }
  for (const c of CHARACTERS) { const a = new Audio(c.sound); a.preload = 'auto'; sounds.set(c.id, a); }
})();
