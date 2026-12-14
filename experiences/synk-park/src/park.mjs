// SYNK PARK 입구 시안(2026-12-12)
// 360도 그림 한 장과 그 깊이 격자(tools/깊이굽기.py)로 광장을 입체로 세운다. 그림의 각 점을 제 방향으로, 잰 거리만큼 밀어낸
// 구 모양 그물이라 고개를 움직이면 가까운 캐릭터와 먼 대문이 서로 다르게 움직이고, VR에서는 두 눈에 다른 깊이로 보인다.
// 멀미 원칙: 사용자가 끌거나 고개를 움직일 때만 바뀐다. 손을 떼면 그 자리에 서고, 스스로 돌거나 걷지 않는다.
// 다른 곳으로 옮길 때는 검은 막을 한 번 덮고 바로 바꾼다. 12-14 유호님 「멀미증상 최소화할수있는 기술 있다면 적용해줘」로 더한 것:
// 마우스만 움직여도 장면이 몇 cm 흔들리던 시차를 뺐다. 빠르게 끌면 가장자리를 어둡게 덮어 시야를 좁히고(comfort),
// 고개를 들거나 숙여도 지평선이 화면 밖으로 나가지 않게 막고(latLim), 방향키를 누르고 있어도 0.32초에 한 칸만 넘긴다.
// VR은 손잡이로 돌 때 0.16초 어둡게 깜박이고, 머리가 찍은 자리에서 35cm 넘게 벗어나면 장면을 덮어 간다(vrComfort).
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
  if (prev) { const pc = cache.get(prev.look.id); if (pc && pc.tex) { pc.tex.dispose(); pc.tex = null; pc.hi = false; } }
  store.set('synk-park-look', look.id);
  // 결이 하나뿐이면(12-13부터 볕 드는 공원 하나) 주소에 결 표시를 붙이지 않고, 옛 주소의 ?look=도 걷어 낸다
  const url = new URL(location.href);
  if (LOOKS.length > 1) url.searchParams.set('look', look.id); else url.searchParams.delete('look');
  if (url.href !== location.href) history.replaceState(null, '', url);
  placeVrLabels();
  buildShops();
  hideBubble();
  if (cardLand) fillCard(cardLand);
  renderer.render(scene, camera);
  await holdLook(false);
  upgradeLook(look);
}
// 큰 그림(8192×4096, 그래픽 메모리 약 180MB)은 데스크톱과 VR 기기에서만, 4K를 먼저 보인 뒤 뒤에서 받아 조용히 바꾼다.
// 폰과 태블릿은 4K 그대로다 — 터치만 있는 기기(마우스나 터치패드 같은 정밀 포인터가 없다), 데스크톱 맥으로 자기를 알리는 iPadOS,
// 「데스크톱 사이트」로 연 폰과 안드로이드 태블릿도 거른다. 이 탭에서 그래픽 메모리가 모자라 장면이 꺼진 적이 있으면 4K에 머문다
function bigTextureOK() {
  const ua = navigator.userAgent || '';
  const vr = /OculusBrowser|Quest|Pico|Wolvic/i.test(ua);
  const mm = (q) => typeof matchMedia === 'function' && matchMedia(q).matches;
  const touchOnly = mm('(any-pointer: coarse)') && !mm('(any-pointer: fine)');
  const ipad = /Macintosh/i.test(ua) && (navigator.maxTouchPoints || 0) > 1;
  const handheld = touchOnly || ipad || /iPhone|iPad|iPod|Android/i.test(ua);
  let lost = false;
  try { lost = sessionStorage.getItem('synk-park-lost') === '1'; } catch { /* 저장소가 막혀도 판단은 한다 */ }
  return (vr || !handheld) && !lost && (navigator.deviceMemory || 8) >= 4 && renderer.capabilities.maxTextureSize >= 8192;
}
const xrEnded = () => new Promise((r) => { const f = () => { renderer.xr.removeEventListener('sessionend', f); r(); }; renderer.xr.addEventListener('sessionend', f); });
async function upgradeLook(look) {
  const c = cache.get(look.id);
  if (!look.hi || !c || c.hi || !bigTextureOK()) return;
  c.hi = true;
  try {
    const tex = await texLoader.loadAsync(look.dir + look.hi);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    // VR 안에서는 바꾸지 않는다(그래픽 메모리에 올리는 동안 한 박자 멈추면 멀미가 난다). 세션이 끝난 뒤에 바꾼다
    while (renderer.xr.isPresenting) await xrEnded();
    if (!current || current.look.id !== look.id) { tex.dispose(); c.hi = false; return; }
    // 4K를 지우기 전에 큰 그림을 먼저 그래픽 메모리에 올려 보고, 못 올리면(메모리 모자람) 4K에 머문다
    const gl = renderer.getContext();
    for (let i = 0; i < 8 && gl.getError() !== gl.NO_ERROR; i += 1) { /* 앞서 쌓인 오류를 비운다 */ }
    renderer.initTexture(tex);
    const err = gl.getError();
    if (err !== gl.NO_ERROR || gl.isContextLost()) { tex.dispose(); console.warn('큰 그림을 그래픽 메모리에 올리지 못해 4K로 둡니다', err); return; }
    const old = c.tex;
    c.tex = tex; mat.map = tex; mat.needsUpdate = true;
    if (old && old !== tex) old.dispose();
    document.documentElement.dataset.tex = 'hi';
  } catch (e) { c.hi = false; console.warn('큰 그림을 받지 못해 4K로 둡니다', e); }
}
// 그래픽 메모리가 모자라 장면이 꺼지면(context lost) 이 탭에서는 큰 그림을 다시 받지 않고, 되살아나면 4K로 다시 연다
canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); try { sessionStorage.setItem('synk-park-lost', '1'); } catch { /* 막혀도 다시 연다 */ } });
canvas.addEventListener('webglcontextrestored', () => location.reload());
// 짧은 알림. 시점을 옮긴 뒤에는 「되돌리기」를 붙인다(포인터가 알림 위에 있는 동안은 닫지 않는다)
let toastTimer = 0, toastLife = 0;
const toastEl = $('#toast'), toastText = $('#toast-text'), toastUndo = $('#toast-undo');
// 되돌리기는 알림이 떠 있는 동안만 쓸 수 있다(알림이 사라진 뒤 Ctrl Z가 몇 분 전 자리로 데려가지 않게)
function hideToast() { clearTimeout(toastTimer); toastEl.hidden = true; undoSnap = null; }
// 폰에서 안내판이 아래에서 올라와 있으면 알림은 머리줄 바로 아래에 띄운다. 안내판 위에 두니 일터 칸이나,
// 안내판과 머리줄 사이 칸 가운데 세운 친구와 가게를 6초 동안 가렸다(12-13 Fable)
function placeToast() {
  const open = !card.hidden && narrowNow();
  toastEl.style.top = open ? `${Math.round($('.top').getBoundingClientRect().bottom + 8)}px` : '';
  toastEl.style.bottom = open ? 'auto' : '';
}
function toast(text, { undo = false } = {}) {
  if (!undo) undoSnap = null;
  toastText.textContent = text;
  toastUndo.hidden = !undo;
  toastEl.hidden = false;
  placeToast();
  toastLife = undo ? 6000 : 4200;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(hideToast, toastLife);
}
toastEl.addEventListener('pointerenter', () => clearTimeout(toastTimer));
toastEl.addEventListener('pointerleave', () => { if (!toastEl.hidden) { clearTimeout(toastTimer); toastTimer = setTimeout(hideToast, 1800); } });
// 받침 있는 낱말 뒤에는 「으로」, 받침이 없거나 ㄹ 받침이면 「로」
const ro = (w) => { const c = w.charCodeAt(w.length - 1) - 0xac00; if (c < 0 || c > 11171) return '로'; const j = c % 28; return j === 0 || j === 8 ? '로' : '으로'; };

// ───────── 둘러보기(끌기, 화살표 키). 손을 떼면 그 자리에 선다(관성으로 더 돌면 멀미가 난다)
const narrowNow = () => innerWidth <= 760;
// 폰처럼 세로로 긴 화면(가로:세로 0.72 아래)은 가운데 세 친구만 크게 담는다. 그보다 덜 긴 세로 화면(태블릿)은 다섯 친구를 다 담는다
const tallNow = () => innerWidth / innerHeight < 0.72;
// 세로 첫 틀: looks.mjs의 portrait는 몽글과 솔리오, 유주와 비토 사이 빈틈의 가운데 경도다. 화면 양끝이 이 두 빈틈에 오게 한다
const portraitFrame = () => (current ? current.look : LOOKS[0]).portrait || [-35, 35];
// 넓은 화면은 조금 내려다봐서 캐릭터 발끝이 아래 줄 단추보다 위에 오게 한다. 세로로 긴 화면은 처음에 수평으로 본다 —
// 고개를 숙이면 화면 양옆 아래쪽이 안으로 당겨져(경도 -36도 · 위도 -30도 점이 4도 숙이면 34.75도에 온다) 빈틈 밖의 몽글이 비친다
function startView() {
  if (tallNow()) { const [a, b] = portraitFrame(); return { lon: (a + b) / 2, lat: 0 }; }
  return { lon: 0, lat: narrowNow() ? -4 : -12 };
}
const view = startView();
let drag = null, stepAt = 0;
// 고개를 들고 숙이는 끝: 지평선이 화면 위아래 끝에서 6도 안쪽에 남게 한다. 지평선이 화면 밖으로 나간 채 돌면 기댈 곳이 없어
// 어지럽고, 바로 아래(발밑)를 보며 돌면 장면이 제자리에서 맴돈다. 넓은 화면은 ±30도 안팎, 세로로 긴 폰은 ±47도 안팎이다
const latLim = () => Math.max(20, camera.fov / 2 - 6);
// 끌어 돌릴 때 가장자리 어둡게 하기(시야 좁히기). 화면 가장자리에서 빠르게 흐르는 장면이 몸이 움직인다고 느끼게 해 멀미를 부른다.
// 초당 50도를 넘게 돌면 가장자리부터 덮기 시작해 초당 220도에서 가장 짙게(0.6) 하고, 멈추면 0.5초 안에 걷는다.
// 천천히 둘러볼 때는 아무것도 덮지 않는다
const vignetteEl = $('#vignette');
const comfort = {
  moved: 0, speed: 0, shown: 0, applied: -1, last: performance.now(),
  add(deg) { this.moved += deg; },
  tick(now = performance.now()) {
    const dt = clamp(now - this.last, 1, 100);
    this.last = now;
    const inst = (this.moved / dt) * 1000;
    this.moved = 0;
    this.speed += (inst - this.speed) * Math.min(1, dt / 90);
    const target = clamp((this.speed - 50) / 170, 0, 1) * 0.6;
    this.shown += (target - this.shown) * Math.min(1, dt / (target > this.shown ? 60 : 250));
    const o = this.shown < 0.01 ? 0 : Math.round(this.shown * 100) / 100;
    if (vignetteEl && o !== this.applied) { vignetteEl.style.opacity = String(o); this.applied = o; }
  }
};
function fitFov() {
  const aspect = innerWidth / innerHeight;
  // 넓은 화면은 가로 120도(가운데 크기는 보통 원근 98도와 같고 다섯 친구가 양끝까지 들어온다). 아주 긴 창이나 정사각에 가까운 창은
  // 가운데 세로 시야를 60~90도 안에 둔다. 덜 긴 세로 화면도 가로 120도를 바라되 세로 114도를 넘기지 않는다.
  // 폰처럼 긴 세로 화면은 가로 시야를 세로 첫 틀(portrait)의 폭에 맞춘다(12-13 8K 판, 세로 100도 고정일 때 솔리오와 유주 끝이 잘렸다)
  let ymax;
  if (aspect >= 1) ymax = clamp((2 * Math.tan(30 * D2R)) / aspect, Math.tan(30 * D2R), 1);
  else if (!tallNow()) ymax = Math.min((2 * Math.tan(30 * D2R)) / aspect, Math.tan(57 * D2R));
  else { const [a, b] = portraitFrame(); ymax = Math.min((2 * Math.tan(((b - a) / 4) * D2R)) / aspect, Math.tan(57 * D2R)); }
  const xmax = ymax * aspect;
  proj.scale.value.set(xmax, ymax);
  proj.hfov = (4 * Math.atan(xmax / 2)) / D2R;
  camera.fov = (2 * Math.atan(ymax)) / D2R;
  camera.aspect = aspect;
  camera.updateProjectionMatrix();
}
fitFov();
// 폰과 태블릿은 길게 누르면(0.55초) 오른쪽 클릭 메뉴가 열린다
let pressTimer = 0;
function cancelPress() { clearTimeout(pressTimer); pressTimer = 0; }
canvas.addEventListener('pointerdown', (e) => {
  if (renderer.xr.isPresenting || (e.pointerType === 'mouse' && e.button !== 0)) return;
  // 이미 떨어진 손가락이면 붙잡기가 실패한다. 그래도 끌기와 길게 누르기는 이어 간다
  try { canvas.setPointerCapture(e.pointerId); } catch { /* 붙잡지 못해도 괜찮다 */ }
  drag = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: 0, t0: performance.now(), dead: false };
  canvas.classList.add('is-dragging');
  if (e.pointerType !== 'mouse') {
    cancelPress();
    const x = e.clientX, y = e.clientY;
    pressTimer = setTimeout(() => {
      pressTimer = 0;
      if (!drag || drag.moved > 10 || performance.now() - menuOpenedAt < 800) return;
      // 메뉴를 연 뒤에는 손가락을 움직여도 장면이 돌지 않고, 떼어도 누르기로 치지 않는다
      drag.dead = true;
      openMenu(x, y, hitScreen(x, y), null, { touch: true });
    }, 550);
  }
});
canvas.addEventListener('pointermove', (e) => {
  if (drag && e.pointerId === drag.id) {
    if (drag.dead) return;
    // 가운데에서 손가락 밑의 장면이 손가락을 그대로 따라오는 비율(Pannini 가운데는 1px당 2·ymax/높이 라디안)
    const k = (2 * proj.scale.value.y) / D2R / innerHeight, dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    drag.x = e.clientX; drag.y = e.clientY; drag.moved += Math.abs(dx) + Math.abs(dy);
    if (drag.moved > 10) cancelPress();
    const lat0 = view.lat;
    view.lon = wrap180(view.lon - dx * k);
    view.lat = clamp(view.lat + dy * k, -latLim(), latLim());
    comfort.add(Math.hypot(dx * k, view.lat - lat0));
    if (drag.moved > 12) hint(false);
  } else if (e.pointerType === 'mouse') {
    const h = hitScreen(e.clientX, e.clientY);
    canvas.classList.toggle('is-hot', !!h);
  }
});
function endDrag(e, cancelled) {
  if (!drag || e.pointerId !== drag.id) return;
  cancelPress();
  const click = !cancelled && !drag.dead && drag.moved < 8 && performance.now() - drag.t0 < 650;
  drag = null;
  canvas.classList.remove('is-dragging');
  if (click) clickScreen(e.clientX, e.clientY);
}
canvas.addEventListener('pointerup', (e) => endDrag(e, false));
canvas.addEventListener('pointercancel', (e) => endDrag(e, true));
canvas.addEventListener('contextmenu', (e) => {
  e.preventDefault();
  // 안드로이드는 길게 누르면 contextmenu도 따로 보낸다. 이미 연 메뉴를 두 번 열지 않는다
  if (renderer.xr.isPresenting || performance.now() - menuOpenedAt < 800) return;
  cancelPress();
  if (drag) drag.dead = true;
  openMenu(e.clientX, e.clientY, hitScreen(e.clientX, e.clientY), null, { touch: coarse || e.pointerType === 'touch' });
});
addEventListener('keydown', (e) => {
  if (renderer.xr.isPresenting) return;
  // 한글을 입력하는 동안에는 어떤 단축키도 먹지 않는다(입력기가 쥔 키를 가로채지 않는다)
  if (e.isComposing || e.keyCode === 229) return;
  const mod = e.ctrlKey || e.metaKey;
  if (mod && !e.altKey && !e.shiftKey && e.code === 'KeyK') { e.preventDefault(); if (paletteEl.hidden) openPalette(); else closePalette(); return; }
  // 바로 가기 창과 메뉴가 열려 있으면 키는 그 창이 맡는다. 창 안 빈 곳을 눌러 초점이 입력칸을 떠났어도 Esc와 위아래, 글자는 창으로 간다
  if (!paletteEl.hidden) { if (e.target !== paletteQ) { paletteQ.focus({ preventScroll: true }); paletteKeys(e); } return; }
  if (!menuEl.hidden) { if (e.key === 'Escape') { e.preventDefault(); closeMenu(); } return; }
  if (e.key === 'Escape') { if (!card.hidden) { e.preventDefault(); closeCard(); } return; }
  const typing = e.target.closest?.('input,textarea,select,[contenteditable="true"]');
  if (mod && !e.altKey && !e.shiftKey && e.code === 'KeyZ' && !typing) { if (undoSnap) { e.preventDefault(); undoView(); } return; }
  if (e.defaultPrevented || e.altKey || mod || typing) return;
  // 숫자 1~4는 네 구역, 0은 처음 자리. 구역을 열면 초점이 안내판으로 가므로 안내판 안에서도 먹어야 이어 누를 수 있다(12-13 Fable P1)
  if (/^[0-4]$/.test(e.key)) { e.preventDefault(); if (e.key === '0') goHome(); else goLand(LANDS[Number(e.key) - 1].id); return; }
  // 분위기 줄과 안내판 안에서는 방향키를 그쪽에 맡긴다(결을 고르며 시점까지 돌거나, 안내판이 안 밀리는 일을 막는다)
  if (e.target.closest?.('.looks,.card')) return;
  const step = { ArrowLeft: [-15, 0], ArrowRight: [15, 0], ArrowUp: [0, 8], ArrowDown: [0, -8] }[e.key];
  if (step) {
    e.preventDefault();
    // 누르고 있으면 0.32초에 한 칸씩만 넘긴다(키 반복은 1초에 30번 넘게 와서 장면이 깜박이며 초당 450도로 돌았다)
    const now = performance.now();
    if (e.repeat && now - stepAt < 320) return;
    stepAt = now;
    view.lon = wrap180(view.lon + step[0]); view.lat = clamp(view.lat + step[1], -latLim(), latLim()); hint(false);
  }
});
addEventListener('resize', () => {
  renderer.setSize(innerWidth, innerHeight, false); fitFov();
  view.lat = clamp(view.lat, -latLim(), latLim());
  closeMenu(false); labelW.clear(); placeToast();
});
// 글꼴이 늦게 오면 대체 글꼴로 잰 이름표 폭을 버리고 다시 잰다
document.fonts?.ready?.then(() => labelW.clear());
document.fonts?.addEventListener?.('loadingdone', () => labelW.clear());

function desktopTick(now) {
  // 카메라는 찍은 자리에 둔다. 마우스 자리를 따라 머리를 몇 cm 옮기던 시차는 뺐다(누르지 않고 마우스만 움직여도 가까운 친구와
  // 먼 대문이 서로 다르게 흘러, 손으로 움직이지 않은 장면이 출렁였다). 뒤로 물리면(0.3~0.9 m 시험) 캐릭터 옆에 그림이 늘어난 줄도 생겼다
  camera.rotation.set(view.lat * D2R, -view.lon * D2R, 0);
  camera.position.set(0, EYE, 0);
  comfort.tick(now);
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
  // 번호는 안내판 머리와 바로 가기 창에만 둔다. 장면 속 이름표에 붙이니 번호표처럼 읽혀 잡음이 됐다(12-13 카본 맹검)
  b.innerHTML = `<span class="tag-box"><span><b></b><small></small></span></span><i class="tag-line"></i>`;
  b.querySelector('b').textContent = land.name;
  b.querySelector('small').textContent = land.line;
  b.addEventListener('click', () => { if (heldJust()) return; hint(false); openLand(land.id, { turn: false, from: b }); });
  menuOn(b, { kind: 'land', id: land.id });
  tagsEl.append(b);
  tagEls.set(land.id, b);
}
// 일터 거리에 그려진 가게 앞에 매다는 간판(looks.mjs의 shops). 누르면 일터 안내판에서 그 일터를 짚어 준다
const shopEls = new Map();
let shopHover = null;
function buildShops() {
  for (const s of shopEls.values()) s.el.remove();
  shopEls.clear();
  const shops = (current && current.look.shops) || {};
  for (const [wid, at] of Object.entries(shops)) {
    const w = WORKPLACES.find((x) => x.id === wid);
    if (!w) continue;
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'shop'; b.dataset.work = wid; b.hidden = true;
    b.setAttribute('aria-label', `${w.name}: 일터 거리 안내판에서 보기`);
    b.innerHTML = '<i class="shop-line"></i><span class="shop-box"></span>';
    b.querySelector('.shop-box').textContent = w.name;
    b.addEventListener('click', () => { if (heldJust()) return; hint(false); openLand('work', { turn: false, from: b, here: wid }); });
    menuOn(b, { kind: 'shop', id: wid });
    tagsEl.append(b);
    shopEls.set(wid, { el: b, at });
  }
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
// 이름표와 간판은 화면 안에 다 들어올 때만 보인다(12-13 폰 일터 거리에서 양끝 간판이 「트」, 「인」 한 글자씩 잘려 고장처럼 보였다).
// 폭은 처음 보일 때 한 번 재 두고, 창 크기가 바뀌면 다시 잰다
const labelW = new Map();
function placeLabel(el, s) {
  if (!s.ok) { el.hidden = true; return false; }
  let w = labelW.get(el);
  if (!w) { el.hidden = false; w = el.offsetWidth; if (w) labelW.set(el, w); }
  const fits = s.x - w / 2 >= 4 && s.x + w / 2 <= innerWidth - 4;
  el.hidden = !fits;
  return fits;
}
function updateOverlay() {
  if (!current) return;
  for (const land of LANDS) {
    const el = tagEls.get(land.id), [lon, lat] = current.look.lands[land.id];
    const s = project(anchorWorld(lon, lat));
    if (!placeLabel(el, s)) continue;
    el.style.transform = `translate3d(${s.x.toFixed(1)}px,${s.y.toFixed(1)}px,0) translate(-50%,-100%)`;
  }
  for (const [wid, { el, at }] of shopEls) {
    const s = project(anchorWorld(at[0], at[1]));
    if (!placeLabel(el, s)) continue;
    // 간판은 차양 아랫변(앵커)에서 아래로 매달린다
    el.style.transform = `translate3d(${s.x.toFixed(1)}px,${s.y.toFixed(1)}px,0) translate(-50%,0)`;
    el.classList.toggle('is-on', wid === shopHover || (cardLand === 'work' && wid === cardHere));
  }
  const bel = $('#bubble');
  if (bubble) {
    // 누르기 상자는 잰 모양보다 사방 1.5도 넉넉하다(tools/고해상도굽기.py 상자). 말풍선의 선 끝은 잰 머리 꼭대기에 둔다
    const [l0, l1, , b1] = current.look.chars[bubble.id];
    const s = project(anchorWorld((l0 + l1) / 2, b1 - 1.5, 10));
    const left = bubble.until - performance.now();
    if (left < 0) { hideBubble(); }
    else {
      bel.hidden = !s.ok;
      bel.classList.toggle('is-gone', left < 300);
      bel.style.transform = `translate3d(${s.x.toFixed(1)}px,${s.y.toFixed(1)}px,0) translate(-50%,-100%)`;
    }
  }
  // 말풍선이 떠 있는 동안 겹친 이름표는 잠깐 비켜선다(12-13 390 화면에서 노야 말풍선이 「캐릭터 마을」 이름표 아랫변에 붙었다)
  const br = bubble && !bel.hidden ? bel.getBoundingClientRect() : null;
  for (const el of tagEls.values()) {
    let under = false;
    if (br && !el.hidden) {
      const r = el.getBoundingClientRect();
      // 위아래 여유를 넓게 둔다. 8px만 두니 1440에서 「노야」 말풍선이 「캐릭터 마을」 이름표 바로 밑에 붙어 두 판이 쌓여 보였다(12-13 Fable)
      under = r.left < br.right + 16 && r.right > br.left - 16 && r.top < br.bottom + 40 && r.bottom > br.top - 40;
    }
    el.classList.toggle('is-under', under);
  }
  updatePeeks();
  updateLandArrows();
}

// ───────── 화면 밖 친구 짚기. 폰 세로 화면은 세 친구만 깔끔하게 담는다(양끝을 친구 사이 빈틈에 맞춘다). 머리줄은 「다섯 친구」라고
// 말하는데 둘이 안 보이니(12-13 카본 맹검 K48), 친구가 하나라도 보이는 동안 양끝 밖의 가장 가까운 친구를 얼굴과 이름으로 그쪽 끝에 붙여 둔다.
// 이름에 꺾쇠만 달았던 판은 친구 이름인지 구역 이름인지 몰랐고 아래 구역 줄의 방향 표시와 겹쳐 읽혔다(같은 날 맹검). 얼굴은 고해상도굽기.py 얼굴.
// 얼굴만 단 판은 끝에서 12px 떨어져 바로 위 친구의 이름표로 읽혔다(같은 날 여덟째 맹검 K57). 그래서 판을 화면 끝에 붙이고 바깥쪽에 꺾쇠를 단다.
// 얼굴이 함께 있으니 구역 줄의 세모와 헷갈리지 않는다
const peekEls = {};
for (const side of ['l', 'r']) {
  const b = document.createElement('button');
  b.type = 'button'; b.className = `peek is-${side}`; b.hidden = true;
  const chevron = side === 'l' ? 'M6.5 1.5 2 6l4.5 4.5' : 'M1.5 1.5 6 6l-4.5 4.5';
  b.innerHTML = `<svg viewBox="0 0 8 12" aria-hidden="true"><path d="${chevron}"/></svg><img alt="" width="32" height="32" decoding="async"><span></span>`;
  b.addEventListener('click', () => { if (heldJust() || !b.dataset.char) return; hint(false); meet(b.dataset.char); });
  tagsEl.append(b);
  peekEls[side] = { el: b, id: null, y: -1 };
}
function updatePeeks() {
  const best = { l: null, r: null };
  let seen = 0;
  if (current && !cardLand) {
    for (const c of CHARACTERS) {
      const [l0, l1, b0, b1] = current.look.chars[c.id], mid = (l0 + l1) / 2;
      const s = project(anchorWorld(mid, (b0 + b1) / 2));
      if (s.ok && s.x > 0 && s.x < innerWidth) { seen++; continue; }
      const rel = wrap180(mid - view.lon), side = rel < 0 ? 'l' : 'r';
      if (Math.abs(rel) < 120 && (!best[side] || Math.abs(rel) < Math.abs(best[side].rel))) best[side] = { c, rel, feet: b0 };
    }
  }
  // 두 판은 한 줄에 선다. 저마다 제 친구 발끝 아래에 두니 몽글과 비토의 발 높이 차이만큼 좌우 판이 몇 px 어긋났다(12-14 열째 맹검 K57).
  // 높이는 둘 가운데 낮은 발끝 줄 바로 아래 바닥이다(친구들 몸 높이에 두니 양끝 친구의 얼굴과 몸을 가렸다)
  const shown = seen ? [best.l, best.r].filter(Boolean) : [];
  let y = 0;
  if (shown.length) {
    const s = project(anchorWorld(view.lon, Math.min(...shown.map((b) => b.feet))));
    y = Math.round(clamp(s.ok ? s.y + 10 : innerHeight * 0.7, 120, innerHeight - 150));
  }
  for (const side of ['l', 'r']) {
    const p = peekEls[side], b = seen ? best[side] : null;
    p.el.hidden = !b;
    if (!b) { p.id = null; continue; }
    if (p.id !== b.c.id) {
      p.id = b.c.id; p.el.dataset.char = b.c.id;
      p.el.querySelector('img').src = `${current.look.dir}friends/${b.c.id}.webp`;
      p.el.querySelector('span').textContent = b.c.name;
      p.el.setAttribute('aria-label', `${b.c.name} 쪽으로 돌아 인사하기`);
    }
    if (y !== p.y) { p.el.style.transform = `translate3d(0,${y}px,0)`; p.y = y; }
  }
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

// ───────── 네 구역 길잡이. 바늘이 지금 보는 쪽 기준으로 그 구역 방향을 가리키고, 젤리는 지금 바라보는 구역
// (안내판이 열려 있으면 그 구역)에 선다(12-13 카본 맹검: 지금 보고 있는 캐릭터 마을조차 표시가 없었다)
const landsNav = $('#lands'), landsGroove = groove(landsNav);
const arrowEls = new Map(), landBtns = [];
for (const land of LANDS) {
  const b = document.createElement('button');
  b.type = 'button'; b.dataset.land = land.id;
  b.setAttribute('aria-keyshortcuts', String(LANDS.indexOf(land) + 1));
  b.innerHTML = '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M6 .6 10.2 11.2 6 8.9 1.8 11.2Z"/></svg><span></span>';
  b.querySelector('span').textContent = land.name;
  b.addEventListener('click', () => { if (heldJust()) return; hint(false); goLand(land.id, b); });
  menuOn(b, { kind: 'land', id: land.id });
  landsNav.append(b);
  landBtns.push(b);
  arrowEls.set(land.id, { svg: b.querySelector('svg'), last: 999 });
}
let facing = null;
// 가로 시야의 30%(넓은 화면은 36도, 45도까지) 안에 든 가장 가까운 구역. 두 구역 사이에서 떨리지 않게 지금 구역을 6도 더 붙잡는다
function facingNow() {
  const lim = Math.min(45, proj.hfov * 0.3);
  const dist = (id) => Math.abs(wrap180(current.look.lands[id][0] - view.lon));
  let best = null;
  for (const land of LANDS) if (!best || dist(land.id) < dist(best)) best = land.id;
  if (facing && facing !== best && dist(facing) <= lim + 6 && dist(facing) - dist(best) < 6) return facing;
  return dist(best) <= (best === facing ? lim + 6 : lim) ? best : null;
}
function markLands(move = true) {
  for (const b of landBtns) {
    const id = b.dataset.land;
    if (cardLand ? id === cardLand : id === facing) b.setAttribute('aria-current', cardLand ? 'true' : 'location');
    else b.removeAttribute('aria-current');
  }
  const id = cardLand || facing, on = id && landBtns.find((b) => b.dataset.land === id);
  if (on) landsGroove.place(on, move); else landsGroove.hide();
}
function updateLandArrows() {
  for (const land of LANDS) {
    const a = arrowEls.get(land.id), rel = Math.round(wrap180(current.look.lands[land.id][0] - view.lon));
    if (rel !== a.last) { a.svg.style.transform = `rotate(${rel}deg)`; a.last = rel; }
  }
  const f = facingNow();
  if (f !== facing) { facing = f; markLands(); }
}

// ───────── 시점 옮기기와 되돌리기
// 많이 돌 때는 검은 막을 한 번 덮고 바로 바꾼다(미끄러지듯 돌면 멀미가 난다). 8도 안이면 그대로 둔다(되돌리기는 그 자리까지 정확히)
async function turnTo(lon, lat, { exact = false } = {}) {
  lon = wrap180(lon); lat = clamp(lat, -latLim(), latLim());
  const far = Math.abs(wrap180(lon - view.lon)) > 8 || Math.abs(lat - view.lat) > 8;
  if (!far) {
    if (!exact || (Math.abs(wrap180(lon - view.lon)) < 0.05 && Math.abs(lat - view.lat) < 0.05)) return false;
    view.lon = lon; view.lat = lat;
    return true;
  }
  await coverOn();
  view.lon = lon; view.lat = lat;
  desktopTick(); renderer.render(scene, camera);
  await coverOff();
  return true;
}
let undoSnap = null;
const snapView = () => ({ lon: view.lon, lat: view.lat, card: cardLand, here: cardHere });
function offerUndo(text, snap) { undoSnap = snap; toast(text, { undo: true }); }
async function undoView() {
  if (!undoSnap) return;
  const s = undoSnap;
  undoSnap = null;
  hideToast();
  await turnTo(s.lon, s.lat, { exact: true });
  if (s.card) openLand(s.card, { turn: false, here: s.here }); else closeCard();
}
toastUndo.addEventListener('click', () => undoView());
async function goLand(id, from = null) {
  if (!current) return;
  const snap = snapView(), land = LANDS.find((l) => l.id === id);
  if (await openLand(id, { turn: true, from })) offerUndo(`${land.name} 쪽으로 돌았습니다`, snap);
}
// 친구를 화면 가운데로 데려와 인사한다(바로 가기와 메뉴에서)
async function meet(id, { hello = true } = {}) {
  if (!current) return;
  const c = CHARACTERS.find((x) => x.id === id), [l0, l1, b0, b1] = current.look.chars[id];
  const snap = snapView();
  closeCard();
  const lat = narrowNow() ? clamp((b0 + b1) / 2 + 4, -30, 0) : -12;
  const moved = await turnTo((l0 + l1) / 2, lat);
  if (hello) greet(id);
  if (moved) offerUndo(`${c.name} 쪽으로 돌았습니다`, snap);
}
async function goHome() {
  if (!current) return;
  const snap = snapView();
  closeCard();
  const s = startView();
  if (await turnTo(s.lon, s.lat, { exact: true })) offerUndo('처음 자리로 돌아왔습니다', snap);
}

// ───────── 구역 안내
const card = $('#card'), cardIn = card.querySelector('.card-in'), cardRail = card.querySelector('.card-rail'), cardThumb = cardRail.querySelector('i');
let cardLand = null, cardOpener = null, cardHere = null;
// 안내판 아래에 더 읽을 것이 남았으면 끝을 흐리게 접어 밀어 볼 수 있다는 것을 보인다. 밀 수 있는 판은 오른쪽 가는 줄의 손잡이가
// 지금 어디를 보는지 알린다(헤드리스 캡처와 맥은 기본 스크롤 막대를 숨겨, 일터 넉 장만 보이는 판이 끝난 판으로 읽혔다)
function updateCardMore() {
  const over = cardIn.scrollHeight - cardIn.clientHeight;
  card.classList.toggle('is-more', over - cardIn.scrollTop > 4);
  card.classList.toggle('is-scroll', over > 4);
  if (over <= 4) return;
  const h = cardRail.clientHeight, t = Math.max(28, Math.round(h * cardIn.clientHeight / cardIn.scrollHeight));
  cardThumb.style.height = `${t}px`;
  cardThumb.style.transform = `translate3d(0,${Math.round((h - t) * clamp(cardIn.scrollTop / over, 0, 1))}px,0)`;
}
cardIn.addEventListener('scroll', updateCardMore, { passive: true });
// 손잡이를 끌거나 줄을 누르면 그 자리로 민다
cardRail.addEventListener('pointerdown', (e) => {
  if (e.button !== 0) return;
  e.preventDefault();
  cardRail.setPointerCapture(e.pointerId);
  cardRail.classList.add('is-drag');
  const go = (ev) => {
    const r = cardRail.getBoundingClientRect(), t = cardThumb.offsetHeight;
    cardIn.scrollTop = clamp((ev.clientY - r.top - t / 2) / Math.max(1, r.height - t), 0, 1) * (cardIn.scrollHeight - cardIn.clientHeight);
  };
  const up = () => { cardRail.classList.remove('is-drag'); cardRail.removeEventListener('pointermove', go); cardRail.removeEventListener('pointerup', up); cardRail.removeEventListener('pointercancel', up); };
  go(e);
  cardRail.addEventListener('pointermove', go);
  cardRail.addEventListener('pointerup', up);
  cardRail.addEventListener('pointercancel', up);
});
// 일터 안내판이 길어 밀어 봐야 할 때는 보이는 높이를 마지막으로 다 보이는 일터 줄 끝(다음 줄 앞 틈)에서 끊는다.
// 판 끝이 맨 아래 줄 사진을 얼굴 높이에서 잘라 칼로 자른 듯 보였다(12-14 열째 맹검 C016). 끊는 자리가 틈이니 끝을 흐리지 않는다
function fitCard() {
  cardIn.style.maxHeight = ''; card.style.maxHeight = '';
  card.classList.remove('is-fit');
  const grid = card.hidden ? null : cardIn.querySelector('.workmap');
  if (!grid || cardIn.scrollHeight - cardIn.clientHeight <= 4) return;
  const top = cardIn.getBoundingClientRect().top - cardIn.scrollTop, room = cardIn.clientHeight;
  const gap = parseFloat(getComputedStyle(grid).rowGap) || 0;
  let best = 0, first = Infinity;
  for (const a of grid.children) {
    const end = a.getBoundingClientRect().bottom - top + gap;
    if (end <= room && end > best) best = end;
    first = Math.min(first, end);
  }
  // 첫 줄도 다 안 들어가는 폰 안내판(390 화면에서 24px 모자랐다)은 화면 높이의 5%까지 위로 키워 첫 줄을 다 보인다
  if (!best && first - room <= innerHeight * 0.05) { best = first; card.style.maxHeight = 'none'; }
  if (best > 0) { cardIn.style.maxHeight = `${Math.floor(best)}px`; card.classList.add('is-fit'); }
}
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
  // 친구는 글로 적는다(같은 얼굴 사진 넉 장이 AI 사진처럼 보였고, 둘째 줄이 판 아래에서 잘렸다).
  // 일터는 두 칸씩 실사 VR 현장 스틸, 이름, 장소를 놓는다. 글과 번호, 화살표만 채운 격자는 문서형 표 같았고(12-13 카본 맹검 K47 다섯 판),
  // 사진은 그 일터에서 마주 보는 사람이다(옆 칸과 생김새가 겹치지 않게 골랐다, looks.mjs WORKPLACES). 광장에 가게가 그려진 곳은 칸에 올라가면 장면 속 그 가게 간판이 함께 켜진다
  if (id === 'work') {
    const grid = document.createElement('div'); grid.className = 'workmap';
    WORKPLACES.forEach((w) => {
      const a = document.createElement('a');
      a.href = w.href; a.target = '_blank'; a.rel = 'noopener'; a.dataset.work = w.id;
      a.setAttribute('aria-label', `${w.name}, ${w.task}: 실사 VR 열기(새 창)`);
      // 사진은 시작할 때 미리 받아 둔다(아래 「시작」). 미뤄 받기(lazy)로 두면 안내판이 열리고 1초쯤 빈 틀이 보였다
      a.innerHTML = '<span class="wm-ph"><img alt="" width="336" height="189" decoding="async"><svg viewBox="0 0 12 12" aria-hidden="true"><path d="M4 2.5h5.5V8M9.5 2.5l-7 7"/></svg></span><b></b><small></small>';
      a.querySelector('img').src = `assets/work/${w.id}.webp`;
      a.querySelector('b').textContent = w.name;
      a.querySelector('small').textContent = w.task;
      a.classList.toggle('is-on', w.id === cardHere);
      a.addEventListener('pointerenter', () => { shopHover = w.id; });
      a.addEventListener('pointerleave', () => { if (shopHover === w.id) shopHover = null; });
      a.addEventListener('focus', () => { shopHover = w.id; });
      a.addEventListener('blur', () => { if (shopHover === w.id) shopHover = null; });
      grid.append(a);
    });
    extra.append(grid);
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
// 폰 안내판의 자리. park.css의 .sheet-probe가 폰 판 .card와 같은 자리(아래 72px과 안전 구역, 높이 44dvh)에 보이지 않게 서 있어
// 그 위끝을 잰다. 숫자로 따로 적어 두니 아이폰 아래 안전 구역만큼 어긋났다(12-13 Fable)
const sheetProbe = Object.assign(document.createElement('div'), { className: 'sheet-probe' });
sheetProbe.setAttribute('aria-hidden', 'true');
document.body.append(sheetProbe);
// 그 구역에서 보여 줄 것의 위도 범위: 마을은 다섯 친구 상자 전체, 일터는 간판 자리에서 가게 바닥까지, 나머지는 이름표 아래
function subjectRange(id) {
  const lk = current.look;
  if (id === 'village') { const bs = Object.values(lk.chars); return [Math.min(...bs.map((b) => b[2])), Math.max(...bs.map((b) => b[3]))]; }
  if (id === 'work' && lk.shops) { const ls = Object.values(lk.shops).map((v) => v[1]); return [Math.min(...ls) - 22, Math.max(...ls) + 4]; }
  const lat = lk.lands[id][1];
  return [lat - 28, lat + 2];
}
// 경도 lon을 볼 때 위도 범위 [lo, hi]의 가운데가 화면 높이 top~bottom의 가운데에 오는 내려다보기 각을 0.5도 간격으로 찾는다
function latForBand(lon, [lo, hi], top, bottom) {
  const want = (top + bottom) / 2, rot = camera.rotation.clone();
  let best = null;
  for (let lat = -40; lat <= 10; lat += 0.5) {
    camera.rotation.set(lat * D2R, -lon * D2R, 0);
    camera.updateMatrixWorld();
    const a = project(anchorWorld(lon, hi)), b = project(anchorWorld(lon, lo));
    const err = Math.abs((a.y + b.y) / 2 - want);
    if (!best || err < best.err) best = { lat, err };
  }
  camera.rotation.copy(rot);
  camera.updateMatrixWorld();
  return best.lat;
}
// 안내판을 연다. turn이면 그 구역 쪽으로 돈다(돌았으면 true를 돌려준다). here는 일터 안내판에서 짚어 줄 일터
async function openLand(id, { turn, from = null, here = null }) {
  if (!current) return false;
  let moved = false;
  if (turn) {
    // 그 구역이 안내판에 가리지 않게 세운다: 넓은 화면은 안내판 왼쪽, 폰은 아래에서 올라오는 안내판 위쪽
    const [lon, lat] = current.look.lands[id];
    const narrow = narrowNow();
    const toLon = wrap180(lon + (narrow ? 0 : proj.hfov * 0.16));
    let toLat;
    if (narrow) {
      // 폰은 그 구역의 볼거리(마을은 다섯 친구, 일터는 가게 앞)가 머리줄과 안내판 사이 칸 가운데 오도록 내려다본다
      // (12-13 Fable: 이름표를 기준으로 내려다보니 친구와 가게가 안내판 밑에 깔렸다)
      const top = $('.top').getBoundingClientRect().bottom + 8, bottom = sheetProbe.getBoundingClientRect().top - 8;
      toLat = latForBand(toLon, subjectRange(id), top, bottom);
    } else toLat = clamp(lat - (id === 'village' ? 10 : 16), -12, 4);
    moved = await turnTo(toLon, toLat);
  }
  cardLand = id;
  cardHere = id === 'work' ? here : null;
  if (from) cardOpener = from;
  fillCard(id);
  card.hidden = false;
  cardIn.scrollTop = 0;
  fitCard();
  const on = cardHere && card.querySelector('.workmap .is-on');
  if (on) on.scrollIntoView({ block: 'nearest' });
  updateCardMore();
  placeToast();
  for (const [k, el] of tagEls) el.classList.toggle('is-open', k === id);
  markLands();
  // 키보드로 연 사람이 바로 안내판을 읽고 방향키로 밀 수 있게 글 칸에 초점을 옮긴다(닫으면 연 단추로 돌아간다)
  cardIn.focus({ preventScroll: true });
  return moved;
}
function closeCard() {
  if (card.hidden) return;
  const back = card.contains(document.activeElement), land = cardLand;
  cardLand = null; cardHere = null; shopHover = null;
  card.hidden = true;
  placeToast();
  for (const el of tagEls.values()) el.classList.remove('is-open');
  markLands();
  if (back) {
    const o = cardOpener && cardOpener.isConnected && cardOpener.getClientRects().length ? cardOpener : landsNav.querySelector(`[data-land="${land}"]`);
    if (o) o.focus({ preventScroll: true });
  }
  cardOpener = null;
}
card.querySelector('.card-x').addEventListener('click', closeCard);

// ───────── 길잡이 한 줄(폰은 「밀어서」 한 마디만, 넓은 화면은 단축키 한 줄을 더한다)
let hintShown = true;
function hint(on) { if (hintShown === on) return; hintShown = on; $('#hint').classList.toggle('is-off', !on); }
if (coarse) $('#hint-main').textContent = '밀어서 둘러보고, 친구를 눌러 보세요';
const isMac = /Mac|iPhone|iPad|iPod/i.test(navigator.platform || navigator.userAgent || '');
if (isMac) for (const k of document.querySelectorAll('.k-mod')) k.textContent = '⌘';

// ───────── 바로 가기 창(Ctrl K): 구역, 친구, 일터를 이름으로 찾아 바로 간다
const paletteEl = $('#palette'), paletteQ = $('#palette-q'), paletteList = $('#palette-list'), cmdBtn = $('#cmd-btn');
let paletteItems = [], paletteSel = 0, paletteBack = null;
const norm = (s) => s.replace(/\s+/g, '').toLowerCase();
function paletteCommands() {
  const list = [];
  LANDS.forEach((l, i) => list.push({ group: '구역', label: `${l.name}${ro(l.name)} 가기`, keys: `${l.line}`, key: String(i + 1), run: () => goLand(l.id) }));
  list.push({ group: '구역', label: '처음 자리로 돌아가기', keys: '입구 정면 처음', key: '0', run: () => goHome() });
  for (const c of CHARACTERS) list.push({ group: '친구', label: `${c.name}에게 인사하기`, keys: '친구 캐릭터', run: () => meet(c.id) });
  for (const w of WORKPLACES) list.push({ group: '일터 체험', label: `${w.name} 열기`, keys: `${w.task} 일터 체험`, note: '새 창', run: () => window.open(w.href, '_blank', 'noopener') });
  list.push({ group: '그 밖에', label: '공원 계획 보기', keys: '설명', run: () => { location.href = 'brief.html'; } });
  if (xrOK) list.push({ group: '그 밖에', label: 'VR로 들어가기', keys: 'vr 헤드셋', run: () => vrBtn.click() });
  return list;
}
function renderPalette() {
  const q = norm(paletteQ.value);
  paletteItems = paletteCommands().filter((c) => !q || norm(`${c.label} ${c.keys}`).includes(q));
  paletteSel = clamp(paletteSel, 0, Math.max(0, paletteItems.length - 1));
  paletteList.replaceChildren();
  if (!paletteItems.length) {
    const p = document.createElement('p'); p.className = 'palette-empty'; p.textContent = '맞는 곳이 없습니다.';
    paletteList.append(p); paletteQ.removeAttribute('aria-activedescendant');
    return;
  }
  let group = '';
  paletteItems.forEach((c, k) => {
    if (c.group !== group) {
      group = c.group;
      const g = document.createElement('div'); g.className = 'palette-group'; g.setAttribute('role', 'presentation'); g.textContent = group;
      paletteList.append(g);
    }
    const it = document.createElement('div');
    it.className = 'palette-item'; it.id = `pal-${k}`; it.setAttribute('role', 'option'); it.setAttribute('aria-selected', String(k === paletteSel));
    const t = document.createElement('span'); t.textContent = c.label; it.append(t);
    if (c.key || c.note) {
      const s = document.createElement('small');
      if (c.key) { const kb = document.createElement('kbd'); kb.textContent = c.key; s.append(kb); } else s.textContent = c.note;
      it.append(s);
    }
    it.addEventListener('pointermove', () => { if (paletteSel !== k) selectPalette(k, false); });
    it.addEventListener('click', () => runPalette(k));
    paletteList.append(it);
  });
  paletteQ.setAttribute('aria-activedescendant', `pal-${paletteSel}`);
}
function selectPalette(k, scroll = true) {
  const old = paletteList.querySelector('[aria-selected="true"]');
  if (old) old.setAttribute('aria-selected', 'false');
  paletteSel = k;
  const el = document.getElementById(`pal-${k}`);
  if (!el) return;
  el.setAttribute('aria-selected', 'true');
  paletteQ.setAttribute('aria-activedescendant', el.id);
  if (scroll) el.scrollIntoView({ block: 'nearest' });
}
function openPalette() {
  if (renderer.xr.isPresenting || !paletteEl.hidden) return;
  closeMenu(false);
  paletteBack = document.activeElement;
  paletteQ.value = ''; paletteSel = 0;
  renderPalette();
  paletteEl.hidden = false;
  cmdBtn.setAttribute('aria-expanded', 'true');
  paletteQ.focus({ preventScroll: true });
  hint(false);
}
function closePalette(restore = true) {
  if (paletteEl.hidden) return;
  paletteEl.hidden = true;
  cmdBtn.setAttribute('aria-expanded', 'false');
  if (restore && paletteBack && paletteBack.isConnected && paletteBack !== document.body) paletteBack.focus({ preventScroll: true });
  paletteBack = null;
}
function runPalette(k) {
  const c = paletteItems[k];
  if (!c) return;
  closePalette(false);
  c.run();
}
paletteQ.addEventListener('input', () => { paletteSel = 0; renderPalette(); });
// 바로 가기 창의 키. 입력칸이 받고, 창 안 머리글이나 빈 곳을 눌러 초점이 떠났을 때는 전역 키 처리가 입력칸에 초점을 돌려 이리로 넘긴다
function paletteKeys(e) {
  // 한글을 조합하는 동안의 방향키와 Enter는 입력기에 맡긴다(조합 중 Enter로 엉뚱한 곳에 가지 않게)
  if (e.isComposing || e.keyCode === 229) return;
  const n = paletteItems.length;
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if (n) selectPalette((paletteSel + (e.key === 'ArrowDown' ? 1 : -1) + n) % n); }
  else if (e.key === 'Home' && n && !paletteQ.value) { e.preventDefault(); selectPalette(0); }
  else if (e.key === 'End' && n && !paletteQ.value) { e.preventDefault(); selectPalette(n - 1); }
  else if (e.key === 'Enter') { e.preventDefault(); runPalette(paletteSel); }
  else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closePalette(); }
  // 창 밖으로 초점이 새지 않게 Tab은 막는다(고르기는 위아래 키)
  else if (e.key === 'Tab') e.preventDefault();
}
paletteQ.addEventListener('keydown', paletteKeys);
// 창 안 머리글이나 빈 곳을 눌러도 입력칸이 초점을 잃지 않게 되돌린다(목록 칸은 누르면 바로 실행하고 닫힌다)
paletteQ.addEventListener('blur', () => requestAnimationFrame(() => {
  if (!paletteEl.hidden && document.activeElement !== paletteQ && document.hasFocus()) paletteQ.focus({ preventScroll: true });
}));
paletteEl.addEventListener('pointerdown', (e) => { if (!e.target.closest('.palette-box')) { e.preventDefault(); closePalette(); } });
cmdBtn.addEventListener('click', () => { if (paletteEl.hidden) openPalette(); else closePalette(); });

// ───────── 오른쪽 클릭 메뉴(폰은 길게 누르기): 누른 것에 맞는 할 일 두셋
const menuEl = $('#menu');
let menuOpenedAt = -1e9, menuBack = null, swallowClick = false;
function menuItems(t, touch) {
  // 손가락으로 연 메뉴에는 키보드 단축키를 적지 않는다
  const k = (v) => (touch ? undefined : v);
  if (t && t.kind === 'char') {
    const c = CHARACTERS.find((x) => x.id === t.id);
    return { title: c.name, items: [{ label: '인사하기', run: () => greet(c.id) }, { label: '가운데로 보기', run: () => meet(c.id, { hello: false }) }] };
  }
  if (t && t.kind === 'land') {
    const l = LANDS.find((x) => x.id === t.id), i = LANDS.indexOf(l) + 1;
    return { title: l.name, items: [{ label: '안내판 열기', run: () => openLand(l.id, { turn: false }) }, { label: '이쪽으로 돌기', key: k(String(i)), run: () => goLand(l.id) }] };
  }
  if (t && t.kind === 'shop') {
    const w = WORKPLACES.find((x) => x.id === t.id);
    return { title: w.name, items: [{ label: '실사 VR 열기', note: '새 창', run: () => window.open(w.href, '_blank', 'noopener') }, { label: '안내판에서 보기', run: () => openLand('work', { turn: false, here: w.id }) }] };
  }
  return { title: '', items: [{ label: '처음 자리로', key: k('0'), run: () => goHome() }, { label: '바로 가기 열기', key: k(isMac ? '⌘ K' : 'Ctrl K'), run: () => openPalette() }] };
}
function openMenu(x, y, target, from = null, { touch = false } = {}) {
  if (renderer.xr.isPresenting) return;
  closePalette(false);
  const { title, items } = menuItems(target, touch);
  menuEl.replaceChildren();
  if (title) { const h = document.createElement('p'); h.className = 'menu-title'; h.textContent = title; menuEl.append(h); }
  for (const it of items) {
    const b = document.createElement('button');
    b.type = 'button'; b.tabIndex = -1; b.setAttribute('role', 'menuitem');
    const t = document.createElement('span'); t.textContent = it.label; b.append(t);
    if (it.key || it.note) { const s = document.createElement('small'); s.textContent = it.key || it.note; b.append(s); }
    b.addEventListener('click', () => { closeMenu(false); it.run(); });
    menuEl.append(b);
  }
  menuBack = from || document.activeElement;
  menuEl.hidden = false;
  const r = menuEl.getBoundingClientRect();
  // 마우스는 OS 메뉴처럼 포인터 오른쪽 아래에 연다. 손가락은 누른 자리 아래 가운데에 열어(모자라면 위) 손가락 옆 친구 얼굴을 덮지 않는다
  let mx = x, my = y;
  if (touch) { mx = x - r.width / 2; my = y + 18; if (my + r.height > innerHeight - 8) my = y - r.height - 18; }
  menuEl.style.transform = `translate(${clamp(mx, 8, innerWidth - r.width - 8)}px,${clamp(my, 8, innerHeight - r.height - 8)}px)`;
  menuOpenedAt = performance.now();
  hint(false);
  const first = menuEl.querySelector('button');
  if (first) first.focus({ preventScroll: true });
}
function closeMenu(restore = true) {
  if (menuEl.hidden) return;
  menuEl.hidden = true;
  if (restore && menuBack && menuBack.isConnected && menuBack !== document.body && menuBack !== canvas) menuBack.focus({ preventScroll: true });
  menuBack = null;
}
menuEl.addEventListener('keydown', (e) => {
  const bs = [...menuEl.querySelectorAll('button')], i = bs.indexOf(document.activeElement), n = bs.length;
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if (n) bs[(i + (e.key === 'ArrowDown' ? 1 : -1) + n) % n].focus(); }
  else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeMenu(); }
  else if (e.key === 'Tab') { e.preventDefault(); closeMenu(); }
});
// 메뉴 바깥을 누르면 닫고, 그 누름은 장면이나 단추에 넘기지 않는다(닫으려던 누름이 엉뚱한 곳을 열지 않게)
// 오른쪽 단추는 click이 뒤따르지 않으므로 삼킬 표시를 세우지 않고(그 자리에서 새 메뉴가 열린다), 키보드가 낸 click(detail 0)은 그대로 넘긴다
document.addEventListener('pointerdown', (e) => {
  swallowClick = false;
  if (menuEl.hidden || menuEl.contains(e.target)) return;
  closeMenu(false);
  swallowClick = e.button === 0;
  e.stopPropagation();
}, true);
document.addEventListener('click', (e) => {
  if (!swallowClick) return;
  swallowClick = false;
  if (e.detail === 0) return;
  e.preventDefault();
  e.stopPropagation();
}, true);

// 이름표, 간판, 구역 단추의 오른쪽 클릭과 길게 누르기. 아이폰은 길게 눌러도 contextmenu를 보내지 않아 손가락은 따로 잰다.
// 메뉴를 연 누름이 손을 뗄 때 click으로 이어져 안내판까지 열지 않게 막는다(heldJust)
let heldAt = -1e9;
function heldJust() { return performance.now() - heldAt < 900; }
function menuOn(el, target) {
  let t = 0, x0 = 0, y0 = 0, opened = false;
  const stop = () => { clearTimeout(t); t = 0; };
  el.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    stop();
    // 안드로이드는 길게 누르면 contextmenu도 따로 보낸다. 이미 연 메뉴를 두 번 열지 않는다
    if (performance.now() - menuOpenedAt < 800) return;
    const touch = coarse || e.pointerType === 'touch';
    if (touch) { heldAt = performance.now(); opened = true; }
    openMenu(e.clientX, e.clientY, target, el, { touch });
  });
  el.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' || renderer.xr.isPresenting) return;
    stop();
    opened = false;
    x0 = e.clientX; y0 = e.clientY;
    t = setTimeout(() => {
      t = 0;
      if (performance.now() - menuOpenedAt < 800) return;
      heldAt = performance.now(); opened = true;
      openMenu(x0, y0, target, el, { touch: true });
    }, 550);
  });
  el.addEventListener('pointermove', (e) => { if (t && Math.hypot(e.clientX - x0, e.clientY - y0) > 10) stop(); });
  // 메뉴를 연 누름은 손을 뗄 때 다시 잰다. 오래 누르고 있다가 떼면 아이폰은 그때 click을 보내 안내판까지 열었다(12-13 Fable)
  const release = () => { stop(); if (opened) { heldAt = performance.now(); opened = false; } };
  el.addEventListener('pointerup', release);
  el.addEventListener('pointercancel', release);
  el.addEventListener('pointerleave', stop);
}

// ───────── 분위기 고르기
// 12-13 유호님이 「볕 드는 공원」을 고르셔서 입구에는 분위기 줄이 없다. 결이 다시 여럿이 되면 index.html에 줄만 되살리면 된다
const looksBar = $('.looks'), looksGroove = looksBar ? groove(looksBar) : null, lookBtns = looksBar ? [...looksBar.querySelectorAll('[data-look]')] : [];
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
  markLands(false);
  if (!card.hidden) { fitCard(); updateCardMore(); }
});
// 글꼴이 늦게 와 줄 높이가 바뀌면 안내판을 끊는 자리를 다시 잰다
document.fonts?.addEventListener?.('loadingdone', () => { if (!card.hidden) { fitCard(); updateCardMore(); } });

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
// VR 편안함 막(veil): 머리를 감싸는 작은 검은 구. 깊이 그물은 찍은 자리에서 볼 때만 맞아서, 머리가 그 자리를 벗어날수록 가까운 친구
// 옆에 그림이 늘어난 줄이 보이고 바닥이 발과 어긋난다. 35cm까지는 그대로 두고 75cm에서 다 덮어, 저절로 가운데로 돌아오게 한다.
// 손잡이로 30도 돌 때는 그 순간을 0.16초 동안 어둡게 깜박여 장면이 휙 바뀌는 것을 가린다
const veil = new THREE.Mesh(new THREE.SphereGeometry(0.25, 16, 12),
  new THREE.MeshBasicMaterial({ color: 0x0a0a0a, side: THREE.BackSide, transparent: true, opacity: 0, depthTest: false, depthWrite: false }));
veil.renderOrder = 1000;
veil.frustumCulled = false;
veil.visible = false;
scene.add(veil);
const BLINK = 160;
let blinkUntil = 0;
function vrComfort(now) {
  renderer.xr.getCamera().getWorldPosition(headW);
  const away = THREE.MathUtils.smoothstep(headW.distanceTo(pano.position), 0.35, 0.75);
  const blink = now < blinkUntil ? ((blinkUntil - now) / BLINK) * 0.85 : 0;
  const o = Math.max(away, blink);
  veil.position.copy(headW);
  veil.material.opacity = o;
  veil.visible = o > 0.004;
}
function snapTurn(deg) {
  blinkUntil = performance.now() + BLINK;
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
  vrComfort(performance.now());
}
renderer.xr.addEventListener('sessionstart', () => {
  document.body.classList.add('in-vr');
  closeCard(); hideBubble(); closePalette(false); closeMenu(false); hideToast();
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
  veil.visible = false; blinkUntil = 0;
  closeVrPanel(); disposeMesh(vrBubble); vrBubble = null;
  placeVrLabels();
  // three가 화면판 카메라에 기기 눈의 시야와 투영을 덮어써 두므로 창 크기에 맞춰 다시 세운다
  fitFov();
});

// ───────── 그리기
renderer.setAnimationLoop((t, frame) => {
  if (renderer.xr.isPresenting) xrTick(frame);
  else desktopTick(performance.now());
  renderer.render(scene, camera);
  if (!renderer.xr.isPresenting) updateOverlay();
});

// ───────── 시작
(async () => {
  const want = new URL(location.href).searchParams.get('look') || store.get('synk-park-look') || 'A';
  const first = LOOKS.some((l) => l.id === want) ? want : 'A';
  setLookUI(first);
  if (document.fonts && document.fonts.load) { try { await Promise.race([document.fonts.load(`700 16px ${KR}`), new Promise((r) => setTimeout(r, 1500))]); } catch { /* 글꼴이 늦어도 장면은 연다 */ } }
  if (looksBar) looksBar.classList.add('on');
  const on = lookBtns.find((b) => b.dataset.look === first); if (on) looksGroove.place(on, false);
  await showLook(first);
  if (!current) return;
  // 설명 쪽 첫 화면의 네 구역 카드(brief.html)는 #stage, #village, #work, #river로 들어온다. 그 구역 쪽으로 돌아 안내판을 연다
  const deepLand = () => {
    const deep = decodeURIComponent(location.hash.slice(1));
    if (!LANDS.some((l) => l.id === deep)) return null;
    hint(false);
    return openLand(deep, { turn: true });
  };
  await deepLand();
  // 같은 쪽에서 주소 꼬리만 바뀌어도(쪽을 새로 읽지 않는다) 그 구역으로 간다
  addEventListener('hashchange', () => { deepLand(); });
  // 일터 안내판 사진 일곱 장(한 장 10KB 안팎)도 미리 받아, 안내판을 열면 바로 보이게 한다
  for (const w of WORKPLACES) { const im = new Image(); im.decoding = 'async'; im.src = `assets/work/${w.id}.webp`; }
  // 나머지 결은 깊이 격자와 그림을 미리 받아 두기만 한다(그래픽 메모리에는 고를 때 올린다)
  for (const l of LOOKS) if (l.id !== first) { depthOf(l).catch(() => {}); const im = new Image(); im.decoding = 'async'; im.src = l.dir + 'scene.webp'; }
  for (const c of CHARACTERS) { const a = new Audio(c.sound); a.preload = 'auto'; sounds.set(c.id, a); }
})();
