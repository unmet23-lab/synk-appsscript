// 가치 경영 체험의 입체 무대. 밝은 스튜디오 위 직무별 데스크 디오라마와 4층 커리어 성장 타워를 그린다.
// 앉은 고정 시점에서 막이 오를 때만 12도 안쪽으로 천천히 시점을 옮기고, 계속 도는 움직임은 두지 않는다.
// WebXR(immersive-vr)에서는 데스크 앞 1.35m 높이에 선택 보드를 띄워 컨트롤러로 끝까지 진행할 수 있다.
// WebGL을 만들 수 없으면 같은 정보를 담은 아이소메트릭 SVG 무대로 바꿔 그린다.
import { createXR } from '../../xr.mjs';

// 3층 색은 흰 글자와 밝은 바탕 위 작은 글자 모두 WCAG AA(4.5:1)를 넘기는 진한 호박색이다.
export const FLOOR_COLORS = Object.freeze(['#2453d4', '#1a7f5a', '#8a5508', '#111111']);
export const GOLD = '#c9a24a';
const STUDIO = '#f0efe9';
const LIGHTING = {
  morning: { bg: '#f0efe9', hemi: 1.35, hemiSky: '#ffffff', hemiGround: '#e2e1dc', dir: 2.2, dirColor: '#fff8ee', dirPos: [3.5, 6, 4], lamp: 0.4, window: '#dbe8ff' },
  rush: { bg: '#eeeee9', hemi: 1.2, hemiSky: '#ffffff', hemiGround: '#dddcd6', dir: 3.0, dirColor: '#ffffff', dirPos: [-2.5, 6.5, 3.5], lamp: 0.2, window: '#eef4ff' },
  night: { bg: '#e2e5ee', hemi: 0.55, hemiSky: '#c9d4ff', hemiGround: '#b9bccb', dir: 0.9, dirColor: '#a9bbff', dirPos: [2, 5, 3], lamp: 3.2, window: '#20304f' },
  peak: { bg: '#f1ede6', hemi: 0.95, hemiSky: '#fff2dc', hemiGround: '#d9cdb8', dir: 2.8, dirColor: '#ffc98a', dirPos: [6, 3.2, 2.5], lamp: 1.2, window: '#ffcf8f' },
};
// 막마다 시점을 옮기는 각도(도). 처음과 끝의 차이가 12도를 넘지 않는다.
export const CAMERA_YAW = Object.freeze([-5, -2, 2, 6]);

const reducedMotion = () => !!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

export async function createSimStage(mount, { onFloorPick = () => {}, onBoardAction = () => {}, onXRChange = () => {}, forceFallback = false } = {}) {
  if (!forceFallback) {
    try { return await createWebGLStage(mount, { onFloorPick, onBoardAction, onXRChange }); }
    catch { mount.replaceChildren(); }
  }
  return createSvgStage(mount, { onFloorPick, onXRChange });
}

// ---------------- WebGL 무대 ----------------
async function createWebGLStage(mount, { onFloorPick, onBoardAction, onXRChange }) {
  const THREE = await import('../../vendor/three.module.js');
  const document = mount.ownerDocument;
  const probe = document.createElement('canvas');
  if (!(probe.getContext('webgl2') || probe.getContext('webgl'))) throw Error('no webgl');
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(2, globalThis.devicePixelRatio || 1));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.xr.enabled = true;
  renderer.xr.setReferenceSpaceType('local-floor');
  renderer.domElement.className = 'stage-canvas';
  renderer.domElement.setAttribute('role', 'img');
  renderer.domElement.setAttribute('aria-label', '일터 데스크와 4층 커리어 타워 입체 무대. 타워의 층을 누르면 그 층의 역할이 보여요.');
  mount.append(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(STUDIO);
  const camera = new THREE.PerspectiveCamera(34, 16 / 10, 0.05, 60);
  const world = new THREE.Group(); scene.add(world);
  const disposables = new Set();
  const keep = (thing) => { disposables.add(thing); return thing; };
  const mat = (color, extra = {}) => keep(new THREE.MeshStandardMaterial({ color, roughness: 0.62, metalness: 0.02, ...extra }));
  const box = (w, h, d, material, x = 0, y = 0, z = 0, parent = world) => {
    const mesh = new THREE.Mesh(keep(new THREE.BoxGeometry(w, h, d)), material);
    mesh.position.set(x, y, z); mesh.castShadow = true; mesh.receiveShadow = true; parent.add(mesh); return mesh;
  };
  const cyl = (rt, rb, h, material, x, y, z, parent = world, seg = 32) => {
    const mesh = new THREE.Mesh(keep(new THREE.CylinderGeometry(rt, rb, h, seg)), material);
    mesh.position.set(x, y, z); mesh.castShadow = true; mesh.receiveShadow = true; parent.add(mesh); return mesh;
  };
  const canvasTexture = (width, height, draw) => {
    const canvas = document.createElement('canvas'); canvas.width = width; canvas.height = height;
    draw(canvas.getContext('2d'), width, height);
    const texture = keep(new THREE.CanvasTexture(canvas)); texture.colorSpace = THREE.SRGBColorSpace; texture.anisotropy = 4;
    return texture;
  };
  const screenPlane = (w, h, texture, x, y, z, parent) => {
    const mesh = new THREE.Mesh(keep(new THREE.PlaneGeometry(w, h)), keep(new THREE.MeshBasicMaterial({ map: texture, toneMapped: false })));
    mesh.position.set(x, y, z); parent.add(mesh); return mesh;
  };

  // 스튜디오: 바닥과 뒤 벽이 한 판으로 이어지는 밝은 촬영대.
  const floorMat = mat('#efeee9', { roughness: 0.9 });
  const ground = new THREE.Mesh(keep(new THREE.PlaneGeometry(30, 30)), floorMat);
  ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; world.add(ground);
  const wall = new THREE.Mesh(keep(new THREE.PlaneGeometry(30, 12)), mat('#f6f5f1', { roughness: 0.95 }));
  wall.position.set(0, 6, -3.2); wall.receiveShadow = true; world.add(wall);
  const plinth = box(5.6, 0.08, 3.2, mat('#ffffff', { roughness: 0.7 }), 0.55, 0.04, -0.4);
  plinth.castShadow = false;

  const hemi = new THREE.HemisphereLight('#ffffff', '#d8d4ca', 1.1); scene.add(hemi);
  const sun = new THREE.DirectionalLight('#fff3df', 2.4);
  sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024); sun.shadow.radius = 6; sun.shadow.bias = -0.0004;
  Object.assign(sun.shadow.camera, { left: -4, right: 4, top: 4, bottom: -2, near: 0.5, far: 20 });
  sun.position.set(3.5, 6, 4); sun.target.position.set(0.5, 0.6, -0.4); scene.add(sun, sun.target);
  const lamp = new THREE.PointLight('#ffd9a0', 0.4, 2.6, 1.4); lamp.position.set(-1.3, 1.45, -0.55); world.add(lamp);

  // 직무 데스크와 층별 추가 물건은 직종마다 한 번만 지어 jobCache에 두고, 직종을 바꿀 때는 보이기만 바꾼다.
  const jobCache = {};
  let floorGroups = [];
  let windowMaterial = null;

  const pmsTexture = () => canvasTexture(512, 320, (c, w, h) => {
    c.fillStyle = '#f7f7f4'; c.fillRect(0, 0, w, h);
    c.fillStyle = '#2453d4'; c.fillRect(0, 0, w, 44);
    c.fillStyle = '#ffffff'; c.font = '700 24px SUIT, sans-serif'; c.fillText('ROOM STATUS', 18, 30);
    const rows = [['1202', 'VD', '#b7791f'], ['1205', 'OC', '#52524c'], ['1207', 'VC', '#1a7f5a'], ['1209', 'OOO', '#c93b2b']];
    rows.forEach(([room, code, color], i) => {
      const y = 70 + i * 60; c.fillStyle = i % 2 ? '#ffffff' : '#eeeee9'; c.fillRect(12, y - 30, w - 24, 52);
      c.fillStyle = '#111111'; c.font = '700 26px DM Mono, monospace'; c.fillText(room, 28, y + 4);
      c.fillStyle = color; c.fillRect(220, y - 18, 110, 34); c.fillStyle = '#ffffff'; c.font = '700 22px DM Mono, monospace'; c.fillText(code, 236, y + 6);
    });
  });
  const chartTexture = () => canvasTexture(512, 360, (c, w, h) => {
    c.fillStyle = '#ffffff'; c.fillRect(0, 0, w, h);
    c.fillStyle = '#111111'; c.font = '700 30px Inter Tight, sans-serif'; c.fillText('INCOTERMS', 24, 46);
    const terms = ['EXW', 'FOB', 'CFR', 'CIF', 'DDP'];
    terms.forEach((term, i) => {
      const y = 86 + i * 52; c.fillStyle = '#111111'; c.font = '700 24px DM Mono, monospace'; c.fillText(term, 24, y + 22);
      c.fillStyle = i === 1 || i === 3 ? '#2453d4' : '#c9c7bf'; c.fillRect(110, y, 60 + i * 72, 28);
    });
  });
  const routeTexture = () => canvasTexture(512, 320, (c, w, h) => {
    c.fillStyle = '#0f1b36'; c.fillRect(0, 0, w, h);
    c.fillStyle = '#1d3a6e'; [[60, 80, 120, 90], [220, 60, 160, 120], [380, 150, 90, 80], [120, 200, 110, 70]].forEach(([x, y, ww, hh]) => c.fillRect(x, y, ww, hh));
    c.strokeStyle = '#f5c04a'; c.lineWidth = 5; c.beginPath(); c.moveTo(300, 110); c.quadraticCurveTo(330, 220, 180, 240); c.stroke();
    c.fillStyle = '#ffffff'; c.font = '700 22px DM Mono, monospace'; c.fillText('BUSAN → HCMC', 24, 300);
  });
  const docTexture = () => canvasTexture(512, 320, (c, w, h) => {
    c.fillStyle = '#ffffff'; c.fillRect(0, 0, w, h);
    ['B/L', 'C/I', 'C/O'].forEach((name, i) => {
      const x = 16 + i * 166; c.fillStyle = '#eeeee9'; c.fillRect(x, 16, 150, 288);
      c.fillStyle = '#111111'; c.font = '700 24px DM Mono, monospace'; c.fillText(name, x + 12, 48);
      for (let r = 0; r < 6; r++) { c.fillStyle = r === 2 && i === 0 ? '#c93b2b' : '#bdbab1'; c.fillRect(x + 12, 72 + r * 36, 120 - (r % 3) * 18, 12); }
    });
  });
  const skylineTexture = (peakColor, kind) => canvasTexture(1024, 420, (c, w, h) => {
    const sky = c.createLinearGradient(0, 0, 0, h); sky.addColorStop(0, '#ffe2b5'); sky.addColorStop(1, peakColor); c.fillStyle = sky; c.fillRect(0, 0, w, h);
    c.fillStyle = kind === 'trade' ? '#3a4152' : '#4a4f5f';
    if (kind === 'trade') {
      c.fillRect(0, h - 70, w, 70);
      for (let i = 0; i < 6; i++) { const x = 80 + i * 160; c.fillRect(x, h - 230, 16, 160); c.fillRect(x - 50, h - 230, 130, 14); }
      ['#2453d4', '#1a7f5a', '#b7791f', '#c93b2b'].forEach((col, i) => { c.fillStyle = col; c.fillRect(140 + i * 46, h - 110, 42, 40); });
    } else {
      for (let i = 0; i < 18; i++) { const bw = 40 + ((i * 37) % 50), bh = 90 + ((i * 53) % 190); c.fillRect(i * 58, h - bh, bw, bh); }
    }
  });

  function buildHotel() {
    const g = new THREE.Group();
    const wood = mat('#9b6b43', { roughness: 0.55 }), woodLight = mat('#c49a6c', { roughness: 0.5 }), stone = mat('#f4f2ec', { roughness: 0.4 });
    const dark = mat('#1b1d22', { roughness: 0.4, metalness: 0.2 });
    // 1층: 목재 프런트 데스크, 객실 관리 화면, 카드키 발급기, 스탠드 조명
    const f1 = new THREE.Group();
    box(2.5, 1.0, 0.7, wood, -0.45, 0.5, -0.2, f1);
    box(2.62, 0.06, 0.82, stone, -0.45, 1.03, -0.2, f1);
    box(2.4, 0.06, 0.5, woodLight, -0.45, 0.82, -0.6, f1);
    box(0.06, 0.32, 0.06, dark, -0.55, 1.22, -0.35, f1);
    box(0.68, 0.44, 0.04, dark, -0.55, 1.46, -0.35, f1);
    screenPlane(0.62, 0.38, pmsTexture(), -0.55, 1.46, -0.327, f1);
    box(0.2, 0.12, 0.16, mat('#2b2e35'), 0.2, 1.12, -0.25, f1);
    box(0.12, 0.012, 0.08, mat('#2453d4'), 0.2, 1.185, -0.25, f1);
    cyl(0.08, 0.1, 0.03, dark, -1.3, 1.075, -0.5, f1);
    cyl(0.012, 0.012, 0.36, mat(GOLD, { metalness: 0.7, roughness: 0.3 }), -1.3, 1.26, -0.5, f1, 12);
    cyl(0.05, 0.13, 0.14, mat('#fdf6e8', { emissive: '#ffdca0', emissiveIntensity: 0.35 }), -1.3, 1.46, -0.5, f1);
    // 2층: 보조 모니터, 하우스키핑 인터콤
    const f2 = new THREE.Group();
    // 모니터 몸체와 화면을 한 묶음으로 돌려야 화면 판이 몸체 앞면에 붙어 보인다(따로 돌리면 화면이 몸체 속에 묻힌다).
    const monitor2 = new THREE.Group(); monitor2.position.set(0.05, 1.37, -0.42); monitor2.rotation.y = -0.35; f2.add(monitor2);
    box(0.5, 0.32, 0.04, dark, 0, 0, 0, monitor2);
    screenPlane(0.45, 0.27, docTextureHotel(), 0, 0, 0.023, monitor2);
    box(0.04, 0.26, 0.04, dark, 0.05, 1.18, -0.42, f2);
    box(0.16, 0.08, 0.12, mat('#e9e7df'), 0.55, 1.1, -0.2, f2);
    cyl(0.008, 0.008, 0.16, dark, 0.6, 1.2, -0.2, f2, 8);
    box(0.06, 0.03, 0.02, mat('#1a7f5a', { emissive: '#1a7f5a', emissiveIntensity: 0.6 }), 0.52, 1.13, -0.14, f2);
    // 3층: 황동 데스크벨, 당직지배인 명패, 유리 칸막이
    const f3 = new THREE.Group(); const brass = mat(GOLD, { metalness: 0.85, roughness: 0.25 });
    cyl(0.07, 0.07, 0.02, dark, 0.45, 1.07, 0.02, f3);
    const dome = new THREE.Mesh(keep(new THREE.SphereGeometry(0.065, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2)), brass); dome.position.set(0.45, 1.08, 0.02); dome.castShadow = true; f3.add(dome);
    cyl(0.008, 0.008, 0.03, brass, 0.45, 1.155, 0.02, f3, 8);
    const plate = box(0.34, 0.09, 0.05, mat('#111111', { roughness: 0.3 }), -0.1, 1.1, 0.05, f3); plate.rotation.x = -0.35;
    box(0.26, 0.016, 0.052, brass, -0.1, 1.1, 0.054, f3).rotation.x = -0.35;
    const glass = new THREE.Mesh(keep(new THREE.BoxGeometry(0.03, 0.9, 0.8)), keep(new THREE.MeshStandardMaterial({ color: '#cfe2ee', transparent: true, opacity: 0.28, roughness: 0.05, metalness: 0.1 })));
    glass.position.set(0.95, 1.5, -0.25); f3.add(glass);
    box(0.035, 0.04, 0.82, brass, 0.95, 1.06, -0.25, f3);
    // 4층(고점): 스카이라운지 골드 띠와 파노라마 창
    const f4 = new THREE.Group();
    box(2.62, 0.03, 0.03, brass, -0.45, 1.075, 0.21, f4);
    windowMaterial = keep(new THREE.MeshBasicMaterial({ map: skylineTexture('#f29e5c', 'hotel'), toneMapped: false }));
    const pano = new THREE.Mesh(keep(new THREE.PlaneGeometry(4.2, 1.7)), windowMaterial); pano.position.set(0.1, 2.25, -3.15); f4.add(pano);
    for (const x of [-2.0, -0.6, 0.8, 2.2]) box(0.06, 1.8, 0.06, mat('#111111'), x, 2.25, -3.1, f4);
    box(4.3, 0.06, 0.08, brass, 0.1, 3.12, -3.1, f4); box(4.3, 0.06, 0.08, brass, 0.1, 1.38, -3.1, f4);
    return { group: g, floors: [f1, f2, f3, f4] };
  }
  function docTextureHotel() {
    return canvasTexture(512, 320, (c, w, h) => {
      c.fillStyle = '#ffffff'; c.fillRect(0, 0, w, h); c.fillStyle = '#1a7f5a'; c.fillRect(0, 0, w, 40);
      c.fillStyle = '#ffffff'; c.font = '700 22px SUIT, sans-serif'; c.fillText('HOUSEKEEPING', 16, 28);
      for (let r = 0; r < 5; r++) { c.fillStyle = r % 2 ? '#eeeee9' : '#ffffff'; c.fillRect(10, 54 + r * 52, w - 20, 44); c.fillStyle = r === 1 ? '#b7791f' : '#1a7f5a'; c.fillRect(w - 120, 64 + r * 52, 90, 24); }
    });
  }
  function buildTrade() {
    const g = new THREE.Group();
    const top = mat('#dcd6c8', { roughness: 0.45 }), leg = mat('#3b3d44', { metalness: 0.4, roughness: 0.4 }), dark = mat('#1b1d22', { roughness: 0.4, metalness: 0.2 });
    // 1층: 오피스 책상, 모니터, 인코텀즈 차트, 서류함
    const f1 = new THREE.Group();
    box(2.5, 0.06, 0.95, top, -0.45, 0.78, -0.2, f1);
    for (const [x, z] of [[-1.62, 0.2], [0.72, 0.2], [-1.62, -0.6], [0.72, -0.6]]) box(0.05, 0.75, 0.05, leg, x, 0.39, z, f1);
    box(0.06, 0.3, 0.06, dark, -0.5, 0.95, -0.45, f1);
    box(0.7, 0.42, 0.04, dark, -0.5, 1.2, -0.45, f1);
    screenPlane(0.64, 0.36, docTexture(), -0.5, 1.2, -0.427, f1);
    const chart = screenPlane(0.9, 0.63, chartTexture(), -1.1, 1.75, -1.2, f1); chart.material.toneMapped = true;
    box(0.95, 0.68, 0.02, mat('#ffffff'), -1.1, 1.75, -1.215, f1);
    const cabinet = mat('#c8ccd4', { metalness: 0.3, roughness: 0.45 });
    box(0.5, 0.75, 0.6, cabinet, 1.15, 0.375, -0.35, f1);
    for (let i = 0; i < 3; i++) box(0.44, 0.012, 0.01, mat('#8f949e'), 1.15, 0.16 + i * 0.24, -0.045, f1);
    box(0.36, 0.1, 0.26, mat('#2453d4'), 1.15, 0.8, -0.35, f1);
    // 2층: 듀얼 모니터(항로 화면), 세계 시계
    const f2 = new THREE.Group();
    const monitor2 = new THREE.Group(); monitor2.position.set(0.22, 1.2, -0.38); monitor2.rotation.y = -0.3; f2.add(monitor2);
    box(0.62, 0.38, 0.04, dark, 0, 0, 0, monitor2);
    screenPlane(0.56, 0.33, routeTexture(), 0, 0, 0.023, monitor2);
    box(0.06, 0.3, 0.06, dark, 0.2, 0.95, -0.4, f2);
    // 세계 시계 세 개는 뒤 벽(4층 항구 창 자리)이 아니라 오른쪽 서류함 위 작은 받침대에 세운다.
    // 받침대는 서류함 위 파란 서류 상자(윗면 높이 0.85) 위에 얹는다.
    box(0.52, 0.03, 0.12, mat('#3b3d44', { metalness: 0.4, roughness: 0.4 }), 1.15, 0.865, -0.38, f2);
    [['#2453d4', 0.98], ['#1a7f5a', 1.15], ['#8a5508', 1.32]].forEach(([color, x], i) => {
      const rim = cyl(0.072, 0.072, 0.02, mat('#1b1d22', { roughness: 0.4 }), x, 0.955, -0.39, f2, 40); rim.rotation.x = Math.PI / 2;
      const face = cyl(0.062, 0.062, 0.022, mat('#ffffff'), x, 0.955, -0.388, f2, 40); face.rotation.x = Math.PI / 2;
      const hand = box(0.006, 0.05, 0.004, mat(color), x, 0.97, -0.375, f2); hand.rotation.z = -0.6 + i * 1.1;
      box(0.005, 0.035, 0.004, mat('#111111'), x, 0.965, -0.374, f2).rotation.z = 1.2 - i * 0.5;
    });
    // 3층: 지구본과 컨테이너 모형
    const f3 = new THREE.Group();
    cyl(0.07, 0.09, 0.04, dark, -1.35, 0.83, -0.35, f3);
    cyl(0.01, 0.01, 0.12, mat(GOLD, { metalness: 0.8, roughness: 0.3 }), -1.35, 0.9, -0.35, f3, 8);
    const globeTexture = canvasTexture(512, 256, (c, w, h) => {
      c.fillStyle = '#2f6fb8'; c.fillRect(0, 0, w, h); c.fillStyle = '#6fb07a';
      [[60, 60, 90, 70], [90, 140, 50, 80], [230, 50, 120, 60], [250, 120, 60, 90], [380, 70, 90, 60], [420, 170, 50, 40]].forEach(([x, y, ww, hh]) => { c.beginPath(); c.ellipse(x, y, ww / 2, hh / 2, 0.3, 0, Math.PI * 2); c.fill(); });
    });
    const globe = new THREE.Mesh(keep(new THREE.SphereGeometry(0.16, 40, 24)), mat('#ffffff', { map: globeTexture, roughness: 0.5 }));
    globe.position.set(-1.35, 1.1, -0.35); globe.rotation.z = 0.41; globe.castShadow = true; f3.add(globe);
    [['#c93b2b', 0], ['#2453d4', 0.14], ['#1a7f5a', 0.07]].forEach(([color, dy], i) => box(0.36, 0.13, 0.15, mat(color, { roughness: 0.5 }), 0.55 + (i === 2 ? 0.02 : 0), 0.88 + (i === 2 ? 0.14 : dy * 0), -0.05 - (i === 1 ? 0.17 : 0), f3));
    // 4층(고점): 항구가 내려다보이는 창과 임원 데스크 조명
    const f4 = new THREE.Group(); const brass = mat(GOLD, { metalness: 0.85, roughness: 0.25 });
    windowMaterial = keep(new THREE.MeshBasicMaterial({ map: skylineTexture('#f2a35e', 'trade'), toneMapped: false }));
    const pano = new THREE.Mesh(keep(new THREE.PlaneGeometry(4.2, 1.7)), windowMaterial); pano.position.set(0.1, 2.25, -3.15); f4.add(pano);
    for (const x of [-2.0, -0.6, 0.8, 2.2]) box(0.06, 1.8, 0.06, mat('#111111'), x, 2.25, -3.1, f4);
    box(4.3, 0.06, 0.08, brass, 0.1, 3.12, -3.1, f4); box(4.3, 0.06, 0.08, brass, 0.1, 1.38, -3.1, f4);
    box(2.52, 0.025, 0.025, brass, -0.45, 0.81, 0.27, f4);
    cyl(0.07, 0.09, 0.03, brass, -1.5, 0.825, 0.0, f4);
    cyl(0.01, 0.01, 0.42, brass, -1.5, 1.05, 0.0, f4, 10);
    cyl(0.06, 0.15, 0.13, mat('#111111', { roughness: 0.35 }), -1.5, 1.28, 0.0, f4);
    return { group: g, floors: [f1, f2, f3, f4] };
  }

  // 4층 입체 성장 타워: 데스크 오른쪽에 계단형으로 오른다.
  const tower = new THREE.Group(); tower.position.set(2.15, 0.08, -0.55); world.add(tower);
  const blocks = [], blockMats = [], labels = [], caps = [];
  for (let i = 0; i < 4; i++) {
    const size = 1.0 - i * 0.14, height = 0.46;
    const m = mat('#ffffff', { roughness: 0.5, emissive: '#000000' }); blockMats.push(m);
    const b = box(size, height, size, m, i * 0.08, height / 2 + i * (height + 0.03), -i * 0.08, tower); b.userData.floor = i + 1; blocks.push(b);
    const cap = box(size + 0.02, 0.022, size + 0.02, mat(GOLD, { metalness: 0.8, roughness: 0.25 }), i * 0.08, height + i * (height + 0.03) + 0.012, -i * 0.08, tower); cap.visible = false; caps.push(cap);
    const tex = canvasTexture(256, 128, (c, w, h) => { c.fillStyle = 'rgba(0,0,0,0)'; c.clearRect(0, 0, w, h); c.fillStyle = '#ffffff'; c.font = '800 84px Inter Tight, SUIT, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(`${i + 1}F`, w / 2, h / 2 + 4); });
    const label = new THREE.Mesh(keep(new THREE.PlaneGeometry(0.34, 0.17)), keep(new THREE.MeshBasicMaterial({ map: tex, transparent: true, toneMapped: false })));
    label.position.set(i * 0.08, height / 2 + i * (height + 0.03), -i * 0.08 + size / 2 + 0.006); tower.add(label); labels.push(label);
  }
  // 고점 층 위의 작은 깃대(꼭대기를 가리키는 표시).
  const flagPole = cyl(0.012, 0.012, 0.42, mat('#111111'), 0.24, 4 * 0.49 + 0.21, -0.24, tower, 8);
  const flag = box(0.2, 0.12, 0.01, mat(GOLD, { metalness: 0.6, roughness: 0.3 }), 0.35, 4 * 0.49 + 0.36, -0.24, tower);

  // ---- 상태 ----
  let progress = { reached: 1, selected: 1, lighting: 'morning', actIndex: 0 };
  let kindNow = null;
  const lightNow = { ...LIGHTING.morning, bg: new THREE.Color(LIGHTING.morning.bg), hemiSky: new THREE.Color('#ffffff'), hemiGround: new THREE.Color('#d8d4ca'), dirColor: new THREE.Color('#fff3df'), dirPos: new THREE.Vector3(...LIGHTING.morning.dirPos) };
  let yawNow = CAMERA_YAW[0], yawTarget = CAMERA_YAW[0];

  function setJob(jobId) {
    const kind = jobId === 'trade-office' ? 'trade' : 'hotel';
    if (kind === kindNow) return;
    kindNow = kind;
    if (!jobCache[kind]) {
      const built = kind === 'trade' ? buildTrade() : buildHotel();
      const group = new THREE.Group();
      for (const f of built.floors) group.add(f);
      world.add(group);
      jobCache[kind] = { group, floors: built.floors, windowMaterial };
    }
    for (const [key, entry] of Object.entries(jobCache)) entry.group.visible = key === kind;
    floorGroups = jobCache[kind].floors;
    windowMaterial = jobCache[kind].windowMaterial;
    lamp.position.set(kind === 'trade' ? -1.5 : -1.3, kind === 'trade' ? 1.25 : 1.45, kind === 'trade' ? 0 : -0.5);
    applyProgress();
  }

  function applyProgress() {
    floorGroups.forEach((group, i) => { group.visible = i < progress.reached; });
    blocks.forEach((block, i) => {
      const floor = i + 1, reached = floor <= progress.reached, selected = floor === progress.selected;
      const m = blockMats[i];
      if (reached || selected) {
        m.color.set(FLOOR_COLORS[i]);
        m.emissive.set(i === 3 ? '#000000' : FLOOR_COLORS[i]);
        m.emissiveIntensity = i === 3 ? 0 : selected ? 0.42 : 0.16;
        m.metalness = i === 3 ? 0.35 : 0.02; m.roughness = i === 3 ? 0.32 : 0.5;
      } else { m.color.set('#ffffff'); m.emissive.set('#000000'); m.emissiveIntensity = 0; }
      m.opacity = 1;
      labels[i].material.color.set(reached || selected ? '#ffffff' : '#111111');
      labels[i].material.needsUpdate = true;
      caps[i].visible = selected || (i === 3 && progress.reached === 4);
    });
    flag.visible = flagPole.visible = true;
    yawTarget = CAMERA_YAW[Math.max(0, Math.min(3, progress.actIndex))];
    if (reducedMotion()) { yawNow = yawTarget; snapLight(); }
  }
  const lightTarget = () => LIGHTING[progress.lighting] || LIGHTING.morning;
  function snapLight() { const t = lightTarget(); lightNow.bg.set(t.bg); lightNow.hemiSky.set(t.hemiSky); lightNow.hemiGround.set(t.hemiGround); lightNow.dirColor.set(t.dirColor); lightNow.dirPos.set(...t.dirPos); lightNow.hemi = t.hemi; lightNow.dir = t.dir; lightNow.lamp = t.lamp; }
  const tmpColor = new THREE.Color(), tmpVec = new THREE.Vector3();
  function stepLight(k) {
    const t = lightTarget();
    lightNow.bg.lerp(tmpColor.set(t.bg), k); lightNow.hemiSky.lerp(tmpColor.set(t.hemiSky), k); lightNow.hemiGround.lerp(tmpColor.set(t.hemiGround), k);
    lightNow.dirColor.lerp(tmpColor.set(t.dirColor), k); lightNow.dirPos.lerp(tmpVec.set(...t.dirPos), k);
    lightNow.hemi += (t.hemi - lightNow.hemi) * k; lightNow.dir += (t.dir - lightNow.dir) * k; lightNow.lamp += (t.lamp - lightNow.lamp) * k;
    scene.background.copy(lightNow.bg); hemi.color.copy(lightNow.hemiSky); hemi.groundColor.copy(lightNow.hemiGround); hemi.intensity = lightNow.hemi;
    sun.color.copy(lightNow.dirColor); sun.intensity = lightNow.dir; sun.position.copy(lightNow.dirPos); lamp.intensity = lightNow.lamp;
    floorMat.color.set(progress.lighting === 'night' ? '#dfe2ea' : '#efeee9');
  }

  // ---- 카메라: 고정 앉은 시점, 막마다 몇 도만 옮긴다 ----
  const target = new THREE.Vector3(0.75, 0.62, -0.45);
  let distance = 7.4, height = 2.75;
  function placeCamera() {
    const yaw = THREE.MathUtils.degToRad(yawNow);
    camera.position.set(target.x + Math.sin(yaw) * distance, height, target.z + Math.cos(yaw) * distance);
    camera.lookAt(target);
  }
  function resize() {
    const width = Math.max(1, mount.clientWidth), heightPx = Math.max(1, mount.clientHeight);
    renderer.setSize(width, heightPx, false);
    camera.aspect = width / heightPx;
    // 세로로 긴 화면에서는 뒤로 물러나 데스크와 타워가 함께 보이게 한다.
    distance = camera.aspect < 1 ? 7.6 + (1 - camera.aspect) * 7.5 : camera.aspect < 1.4 ? 8.2 : 7.4;
    height = camera.aspect < 1 ? 3.1 : 2.75;
    target.y = 0.62;
    // 휴대폰처럼 좁고 낮은 무대에서는 장면을 조금 내려 4층 깃발이 위쪽 소리 단추 아래로, 타워 밑동이 아래쪽 층 단추 위로 오게 한다.
    if (width < 520 && camera.aspect >= 1) { distance = 8.5; target.y = 1.3; }
    // 좁은 데스크톱 창이나 태블릿(가로세로 비가 1.15 아래)에서는 수평 시야각으로 거리를 다시 재서 데스크 왼쪽 끝(x = -1.76)이 잘리지 않게 한다.
    // 1024x768 창은 무대 폭이 512px라 폭 조건을 두지 않는다. 휴대폰 무대는 비가 1.3을 넘어 이 줄에 걸리지 않는다.
    if (camera.aspect < 1.15) {
      const minDist = 2.65 / (Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * camera.aspect) + 0.8;
      distance = Math.max(distance, minDist);
    }
    camera.updateProjectionMatrix(); placeCamera();
  }
  const observer = new ResizeObserver(resize); observer.observe(mount); resize();

  // ---- 타워 층 고르기(마우스, 터치) ----
  const raycaster = new THREE.Raycaster(), pointer = new THREE.Vector2();
  let down = null;
  const hitFloor = (event) => {
    const rect = renderer.domElement.getBoundingClientRect();
    pointer.set(((event.clientX - rect.left) / rect.width) * 2 - 1, -((event.clientY - rect.top) / rect.height) * 2 + 1);
    raycaster.setFromCamera(pointer, camera);
    const hit = raycaster.intersectObjects(blocks, false)[0];
    return hit?.object?.userData?.floor || 0;
  };
  renderer.domElement.addEventListener('pointerdown', (event) => { down = { x: event.clientX, y: event.clientY }; });
  renderer.domElement.addEventListener('pointerup', (event) => {
    if (!down || Math.hypot(event.clientX - down.x, event.clientY - down.y) > 8) { down = null; return; }
    down = null; const floor = hitFloor(event); if (floor) onFloorPick(floor);
  });
  renderer.domElement.addEventListener('pointermove', (event) => { if (event.pointerType === 'mouse') renderer.domElement.style.cursor = hitFloor(event) ? 'pointer' : 'default'; });

  // ---- VR 보드 ----
  const BOARD = { w: 1024, h: 680 };
  const boardCanvas = document.createElement('canvas'); boardCanvas.width = BOARD.w; boardCanvas.height = BOARD.h;
  const boardContext = boardCanvas.getContext('2d');
  const boardTexture = keep(new THREE.CanvasTexture(boardCanvas)); boardTexture.colorSpace = THREE.SRGBColorSpace; boardTexture.anisotropy = 8;
  const board = new THREE.Mesh(keep(new THREE.PlaneGeometry(1.2, 1.2 * BOARD.h / BOARD.w)), keep(new THREE.MeshBasicMaterial({ map: boardTexture, transparent: true, toneMapped: false })));
  board.position.set(0, 1.35, -1.05); board.visible = false; scene.add(board);
  let boardModel = null, boardButtons = [], hoverId = null;
  function drawBoard() {
    const c = boardContext, m = boardModel; if (!m) return;
    c.clearRect(0, 0, BOARD.w, BOARD.h);
    c.fillStyle = '#ffffff'; roundRect(c, 0, 0, BOARD.w, BOARD.h, 36); c.fill();
    c.fillStyle = '#111111'; c.font = '800 38px SUIT, sans-serif'; c.textBaseline = 'top';
    let y = 28; for (const line of clip(c, wrap(c, m.title || '', BOARD.w - 80), 2, BOARD.w - 80)) { c.fillText(line, 40, y); y += 46; }
    if (m.metrics?.length) {
      const bw = (BOARD.w - 80 - 32) / m.metrics.length;
      m.metrics.forEach((metric, i) => {
        const x = 40 + i * (bw + 16);
        c.fillStyle = '#52524c'; c.font = '600 22px SUIT, sans-serif'; c.fillText(`${metric.label} ${metric.value}`, x, y + 4);
        c.fillStyle = '#e6e5df'; c.fillRect(x, y + 36, bw, 12); c.fillStyle = metric.color; c.fillRect(x, y + 36, bw * metric.value / 100, 12);
      });
      y += 60;
    }
    // 본문은 23px로 7줄까지(표 머리줄과 4행, 풀이까지) 싣고, 넘치면 마지막 줄을 말줄임표로 끝낸다.
    c.fillStyle = '#111111'; c.font = '500 23px SUIT, sans-serif';
    const bodyLines = (m.body || []).flatMap((part) => wrap(c, part, BOARD.w - 80));
    for (const line of clip(c, bodyLines, 7, BOARD.w - 80)) { c.fillText(line, 40, y); y += 30; }
    y += 10;
    boardButtons = [];
    const buttons = (m.buttons || []).slice(0, 4), gap = 10, available = BOARD.h - y - 24;
    const bh = Math.max(48, Math.min(88, (available - gap * (buttons.length - 1)) / Math.max(1, buttons.length)));
    c.font = `700 ${bh < 64 ? 21 : 24}px SUIT, sans-serif`;
    buttons.forEach((button, i) => {
      const by = y + i * (bh + gap), rect = { x: 40, y: by, w: BOARD.w - 80, h: bh, id: button.id };
      boardButtons.push(rect);
      const primary = button.primary, hovered = hoverId === button.id;
      c.fillStyle = primary ? '#111111' : hovered ? '#eef2fd' : '#f7f7f4'; roundRect(c, rect.x, rect.y, rect.w, rect.h, bh / 2); c.fill();
      c.lineWidth = hovered ? 5 : 2; c.strokeStyle = hovered ? '#2453d4' : '#d6d5cf'; roundRect(c, rect.x, rect.y, rect.w, rect.h, bh / 2); c.stroke();
      c.fillStyle = primary ? '#ffffff' : '#111111';
      const lh = bh < 64 ? 24 : 29, lines = clip(c, wrap(c, button.label, rect.w - 60), Math.max(1, Math.floor((rect.h - 8) / lh)), rect.w - 60), top = rect.y + (rect.h - lines.length * lh) / 2 + 2;
      lines.forEach((line, j) => c.fillText(line, rect.x + 30, top + j * lh));
    });
    boardTexture.needsUpdate = true;
  }
  const controllers = [];
  const rayGeometry = keep(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 0, -1)]));
  for (let index = 0; index < 2; index++) {
    const controller = renderer.xr.getController(index);
    const line = new THREE.Line(rayGeometry, keep(new THREE.LineBasicMaterial({ color: '#2453d4' }))); line.scale.z = 3; controller.add(line);
    controller.addEventListener('selectstart', () => { const id = boardHit(controller); if (id) onBoardAction(id); });
    scene.add(controller); controllers.push({ controller, line });
  }
  const xrRay = new THREE.Raycaster(), xrMatrix = new THREE.Matrix4();
  function boardHit(controller) {
    if (!board.visible) return null;
    xrMatrix.identity().extractRotation(controller.matrixWorld);
    xrRay.ray.origin.setFromMatrixPosition(controller.matrixWorld);
    xrRay.ray.direction.set(0, 0, -1).applyMatrix4(xrMatrix);
    const hit = xrRay.intersectObject(board, false)[0];
    if (!hit?.uv) return null;
    const x = hit.uv.x * BOARD.w, y = (1 - hit.uv.y) * BOARD.h;
    return boardButtons.find((rect) => x >= rect.x && x <= rect.x + rect.w && y >= rect.y && y <= rect.y + rect.h)?.id || null;
  }

  const xr = createXR({ xr: globalThis.navigator?.xr, renderer, secure: globalThis.isSecureContext !== false, onChange: onXRChange });
  renderer.xr.addEventListener('sessionstart', () => { world.position.set(-0.5, 0, -2.4); board.visible = true; drawBoard(); });
  renderer.xr.addEventListener('sessionend', () => { world.position.set(0, 0, 0); board.visible = false; resize(); });

  // ---- 그리기 ----
  let last = performance.now();
  function frame(now) {
    const dt = Math.min(0.1, (now - last) / 1000); last = now;
    const k = reducedMotion() ? 1 : 1 - Math.exp(-dt * 2.2);
    yawNow += (yawTarget - yawNow) * k;
    stepLight(k);
    if (renderer.xr.isPresenting) {
      let hovered = null;
      for (const { controller, line } of controllers) { const id = boardHit(controller); if (id) hovered = id; line.material.color.set(id ? '#1a7f5a' : '#2453d4'); }
      if (hovered !== hoverId) { hoverId = hovered; drawBoard(); }
    } else placeCamera();
    renderer.render(scene, camera);
  }
  snapLight();
  renderer.setAnimationLoop(frame);

  return {
    kind: 'webgl',
    xr,
    setJob,
    setProgress(next) { progress = { ...progress, ...next }; applyProgress(); },
    setBoard(model) { boardModel = model; if (board.visible) drawBoard(); },
    async dispose() {
      renderer.setAnimationLoop(null); observer.disconnect(); await xr.dispose();
      for (const thing of disposables) thing.dispose?.();
      renderer.dispose(); renderer.domElement.remove();
    },
  };
}

function roundRect(c, x, y, w, h, r) {
  const radius = Math.min(r, h / 2, w / 2);
  c.beginPath(); c.moveTo(x + radius, y); c.arcTo(x + w, y, x + w, y + h, radius); c.arcTo(x + w, y + h, x, y + h, radius); c.arcTo(x, y + h, x, y, radius); c.arcTo(x, y, x + w, y, radius); c.closePath();
}
/** 줄을 limit개까지 남기고, 잘린 것이 있으면 마지막 줄 끝을 말줄임표로 바꾼다. */
function clip(c, lines, limit, max) {
  if (lines.length <= limit) return lines;
  const out = lines.slice(0, limit);
  let last = out[limit - 1];
  while (last && c.measureText(`${last}…`).width > max) last = Array.from(last).slice(0, -1).join('');
  out[limit - 1] = `${last.trimEnd()}…`;
  return out;
}
function wrap(c, text, max) {
  const out = []; let line = '';
  for (const word of String(text).split(/(\s+)/)) {
    if (!word) continue;
    const trial = line + word;
    if (c.measureText(trial).width <= max) { line = trial; continue; }
    if (line.trim()) out.push(line.trim());
    line = '';
    for (const ch of word.trimStart()) { if (c.measureText(line + ch).width > max) { out.push(line); line = ch; } else line += ch; }
  }
  if (line.trim()) out.push(line.trim());
  return out;
}

// ---------------- SVG 폴백 무대 ----------------
// WebGL이 없을 때도 데스크와 4층 타워가 입체로 보이고, 층을 눌러 고를 수 있다.
export function createSvgStage(mount, { onFloorPick = () => {}, onXRChange = () => {} } = {}) {
  const document = mount.ownerDocument, NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 800 520'); svg.setAttribute('class', 'stage-svg'); svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', '일터 데스크와 4층 커리어 타워 그림. 타워의 층을 누르면 그 층의 역할이 보여요.');
  mount.append(svg);
  let progress = { reached: 1, selected: 1, lighting: 'morning', actIndex: 0 }, jobId = 'hotel-front';
  const C = Math.cos(Math.PI / 6), S = Math.sin(Math.PI / 6), scale = 88, ox = 300, oy = 250;
  const iso = (x, y, z) => [ox + (x - z) * C * scale, oy + (x + z) * S * scale - y * scale];
  const shade = (hex, f) => { const n = parseInt(hex.slice(1), 16); const ch = (v) => Math.max(0, Math.min(255, Math.round(v * f))); return `rgb(${ch(n >> 16)},${ch((n >> 8) & 255)},${ch(n & 255)})`; };
  const poly = (points, fill, parent) => { const p = document.createElementNS(NS, 'polygon'); p.setAttribute('points', points.map((pt) => pt.join(',')).join(' ')); p.setAttribute('fill', fill); p.setAttribute('stroke', 'rgba(17,17,17,.12)'); p.setAttribute('stroke-width', '1'); parent.append(p); return p; };
  function cuboid(x, y, z, w, h, d, color, parent) {
    const g = document.createElementNS(NS, 'g');
    poly([iso(x, y + h, z), iso(x + w, y + h, z), iso(x + w, y + h, z + d), iso(x, y + h, z + d)], shade(color, 1.08), g);
    poly([iso(x, y, z + d), iso(x + w, y, z + d), iso(x + w, y + h, z + d), iso(x, y + h, z + d)], shade(color, 0.86), g);
    poly([iso(x + w, y, z), iso(x + w, y, z + d), iso(x + w, y + h, z + d), iso(x + w, y + h, z)], shade(color, 0.72), g);
    parent.append(g); return g;
  }
  function render() {
    svg.replaceChildren();
    const night = progress.lighting === 'night', peak = progress.lighting === 'peak';
    const bg = document.createElementNS(NS, 'rect'); bg.setAttribute('width', '800'); bg.setAttribute('height', '520'); bg.setAttribute('fill', night ? '#e2e5ee' : peak ? '#f1ede6' : '#f0efe9'); svg.append(bg);
    if (progress.reached >= 4) {
      const sky = document.createElementNS(NS, 'rect'); sky.setAttribute('x', '120'); sky.setAttribute('y', '30'); sky.setAttribute('width', '420'); sky.setAttribute('height', '120'); sky.setAttribute('fill', '#f6c48a'); svg.append(sky);
      const frame = document.createElementNS(NS, 'rect'); frame.setAttribute('x', '120'); frame.setAttribute('y', '30'); frame.setAttribute('width', '420'); frame.setAttribute('height', '120'); frame.setAttribute('fill', 'none'); frame.setAttribute('stroke', GOLD); frame.setAttribute('stroke-width', '5'); svg.append(frame);
    }
    const scene = document.createElementNS(NS, 'g'); svg.append(scene);
    cuboid(-1.5, 0, -1.0, 5.0, 0.08, 2.2, '#ffffff', scene);
    const trade = jobId === 'trade-office';
    cuboid(-1.3, 0.08, -0.4, 2.6, trade ? 0.8 : 1.0, 0.8, trade ? '#dcd6c8' : '#9b6b43', scene);
    cuboid(-0.6, trade ? 0.88 : 1.08, -0.35, 0.7, 0.45, 0.06, '#1b1d22', scene);
    if (progress.reached >= 2) cuboid(0.3, trade ? 0.88 : 1.08, -0.35, 0.55, 0.38, 0.06, '#1b1d22', scene);
    if (progress.reached >= 3) cuboid(trade ? -1.1 : 0.9, trade ? 0.88 : 1.08, 0.05, 0.22, 0.18, 0.22, trade ? '#2f6fb8' : GOLD, scene);
    if (progress.reached >= 4) cuboid(-1.32, trade ? 0.88 : 1.08, 0.36, 2.64, 0.04, 0.04, GOLD, scene);
    for (let i = 0; i < 4; i++) {
      const floor = i + 1, size = 1.0 - i * 0.14, reached = floor <= progress.reached, selected = floor === progress.selected;
      const tx = 2.0 + (1 - size) / 2, tz = -0.6 + (1 - size) / 2;
      const g = cuboid(tx, 0.08 + i * 0.49, tz, size, 0.46, size, reached || selected ? FLOOR_COLORS[i] : '#ffffff', scene);
      g.setAttribute('class', 'stage-svg-floor'); g.setAttribute('data-floor', String(floor));
      g.addEventListener('click', () => onFloorPick(floor));
      if (selected) cuboid(tx - 0.01, 0.54 + i * 0.49, tz - 0.01, size + 0.02, 0.03, size + 0.02, GOLD, scene);
      const [lx, ly] = iso(tx + size / 2, 0.08 + i * 0.49 + 0.17, tz + size);
      const t = document.createElementNS(NS, 'text'); t.setAttribute('x', String(lx)); t.setAttribute('y', String(ly)); t.setAttribute('text-anchor', 'middle'); t.setAttribute('class', 'stage-svg-label'); t.setAttribute('fill', reached || selected ? '#ffffff' : '#111111'); t.textContent = `${floor}F`; scene.append(t);
    }
  }
  render();
  onXRChange({ status: 'unsupported', message: '이 화면에서는 그림 무대로 체험해요. 모든 과정을 그대로 마칠 수 있어요.' });
  return {
    kind: 'svg',
    xr: { check: async () => false, enter: async () => false, exit: async () => {}, dispose: async () => {}, get active() { return false; } },
    setJob(id) { jobId = id; render(); },
    setProgress(next) { progress = { ...progress, ...next }; render(); },
    setBoard() {},
    async dispose() { svg.remove(); },
  };
}
