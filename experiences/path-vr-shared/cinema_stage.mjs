// Four-wall live-action cinema room shared by every PATH workplace.
// Front wall: double-buffered <video> (A/B) over a poster, 140 ms crossfade, never a black frame.
// Side and rear walls: 2K architectural plates. Halo rings sit on the four filmed props.
// Each src/<job>_stage.mjs passes its own three.js build and theme; the room, film and headset code lives here.

const ROOM_W = 3.2;
const ROOM_H = 1.8;
const ROOM_D = 3.2;
const CAMERA_Z = 0.25;
export const FRONT_Z = -ROOM_D / 2;
export const HALO_Z = -1.585;
const CROSSFADE_MS = 140;
const FOV_MIN = 52;
const FOV_MAX = 64;

/** Room, camera and frame mapping for one eye height (cy, metres). */
export function stageGeometry(cy) {
  const ROOM = Object.freeze({ width: ROOM_W, height: ROOM_H, depth: ROOM_D, cy });
  const CAMERA_POS = Object.freeze([0, cy, CAMERA_Z]);
  /** Map a 16:9 frame coordinate (0,0 top-left) onto the front wall. */
  function uvToWorld(u, v, z = HALO_Z) {
    return {
      x: -ROOM.width / 2 + u * ROOM.width,
      y: ROOM.cy + ROOM.height / 2 - v * ROOM.height,
      z
    };
  }
  return { ROOM, CAMERA_POS, uvToWorld };
}

/** Half-width (m) on the front wall that must be in view so every filmed prop is visible at yaw 0. */
export function propSpanHalfWidth(props) {
  let half = 0;
  for (const p of Object.values(props || {})) {
    const x = -ROOM_W / 2 + p.u * ROOM_W;
    const halfW = (p.w * ROOM_W) / 2;
    half = Math.max(half, Math.abs(x) + halfW * 0.5);
  }
  return half + 0.03;
}

/** Vertical FOV (deg) for the viewport aspect: 52 on 16:9, wider (up to 64) on narrower screens. */
export function fitVerticalFov(aspect, props) {
  const distance = CAMERA_Z - FRONT_Z; // 1.85 m
  const half = propSpanHalfWidth(props);
  const a = Math.max(0.2, Number(aspect) || 16 / 9);
  const needed = (2 * Math.atan(half / distance / a) * 180) / Math.PI;
  return Math.min(FOV_MAX, Math.max(FOV_MIN, needed));
}

/** Horizontal FOV (deg) for a vertical FOV and aspect. */
export function horizontalFov(vFovDeg, aspect) {
  return (2 * Math.atan(Math.tan((vFovDeg * Math.PI) / 360) * aspect) * 180) / Math.PI;
}

/** Look step for the edge arrows and arrow keys: 45 on landscape, about two thirds of the view on portrait. */
export function lookStepDeg(aspect, vFovDeg) {
  if (!(aspect < 1)) return 45;
  return Math.max(18, Math.round(horizontalFov(vFovDeg, aspect) * 0.68));
}

/** Largest font size (px) from start down to min whose text fits maxWidth. measure(text, size) -> width. */
export function fitFontSize(measure, text, maxWidth, start = 32, min = 20) {
  for (let size = start; size > min; size -= 1) {
    if (measure(text, size) <= maxWidth) return size;
  }
  return min;
}

/** Poster slot swap: the incoming portrait goes into the hidden slot, then the mix fades to it.
 * Either person can follow the other without a black frame or a wrong face. */
export function planPosterSwap({ a, b, target }, key) {
  const shown = target === 0 ? a : b;
  if (!key || key === shown) return { a, b, target, changed: false };
  if (target === 0) return { a, b: key, target: 1, changed: true };
  return { a: key, b, target: 0, changed: true };
}

/** Chrome takes a fast swipe on the canvas for a page still gliding, even with touch-action: none, and swallows the taps of
 *  the next second (no click ever comes). Stopping the move ends the glide. touchstart is never stopped, and an iPhone gets
 *  nothing at all: there a stopped touch would kill the swipe back from the left edge of the screen. */
export function holdSwipe(canvas) {
  if (globalThis.CSS?.supports?.('-webkit-touch-callout', 'none')) return;
  canvas.addEventListener('touchmove', (event) => { if (event.cancelable) event.preventDefault(); }, { passive: false });
}

const FRONT_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const frontFrag = (tension) => /* glsl */ `
uniform sampler2D tPosterA;
uniform sampler2D tPosterB;
uniform sampler2D tVideoA;
uniform sampler2D tVideoB;
uniform float uPosterMix;
uniform float uAlphaA;
uniform float uAlphaB;
uniform float uTopB;
uniform float uTension;
varying vec2 vUv;
vec3 srgbToLinear(vec3 c) {
  return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(vec3(0.04045), c));
}
void main() {
  vec3 col = mix(texture2D(tPosterA, vUv).rgb, texture2D(tPosterB, vUv).rgb, uPosterMix);
  vec3 a = srgbToLinear(texture2D(tVideoA, vUv).rgb);
  vec3 b = srgbToLinear(texture2D(tVideoB, vUv).rgb);
  if (uTopB > 0.5) {
    col = mix(col, a, uAlphaA);
    col = mix(col, b, uAlphaB);
  } else {
    col = mix(col, b, uAlphaB);
    col = mix(col, a, uAlphaA);
  }
  // Soften the outer 2.5% so the film meets the side walls without a hard seam.
  float edge = smoothstep(0.0, 0.025, vUv.x) * smoothstep(0.0, 0.025, 1.0 - vUv.x);
  col *= mix(0.86, 1.0, edge);
  // Waiting pressure: a faint warm dusk at the outer edges only, never a red filter over the faces.
  float side = 1.0 - smoothstep(0.0, 0.09, min(vUv.x, 1.0 - vUv.x));
  float topEdge = 1.0 - smoothstep(0.0, 0.07, 1.0 - vUv.y);
  col = mix(col, col * vec3(${tension.join(', ')}), max(side, topEdge) * clamp(uTension, 0.0, 1.0) * 0.38);
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}`;

const HALO_FRAG = /* glsl */ `
uniform vec3 uColor;
uniform float uTime;
uniform float uActive;
uniform float uHover;
uniform float uRipple;
varying vec2 vUv;
void main() {
  vec2 p = (vUv - 0.5) * 2.0;
  float d = length(p);
  float base = 0.6;
  float breath = 0.5 + 0.5 * sin(uTime * 2.2);
  float r1 = base + 0.025 * breath;
  float ring1 = smoothstep(0.016, 0.0, abs(d - r1));
  float glow1 = exp(-pow((d - r1) / 0.075, 2.0)) * (0.22 + 0.18 * breath);
  float wave = fract(uTime * 0.42);
  float r2 = base + 0.05 + wave * 0.3;
  float ring2 = smoothstep(0.011, 0.0, abs(d - r2)) * (1.0 - wave) * 0.55;
  float a = (ring1 * 0.8 + glow1 + ring2) * uActive * (0.78 + 0.4 * uHover);
  if (uRipple < 0.8) {
    float rr = base + uRipple * 0.55;
    a += smoothstep(0.03, 0.0, abs(d - rr)) * (1.0 - uRipple / 0.8) * 0.9;
  }
  a *= smoothstep(1.0, 0.9, d);
  gl_FragColor = vec4(uColor * a, a);
  #include <colorspace_fragment>
}`;

/** The usual floor: four by four tiles with a fine grain and joint lines. */
function paintTiles(g, { base, tiles, grain, grainAlpha, grid }) {
  g.fillStyle = base;
  g.fillRect(0, 0, 512, 512);
  for (let ty = 0; ty < 4; ty++) {
    for (let tx = 0; tx < 4; tx++) {
      g.fillStyle = (tx + ty) % 2 ? tiles[0] : tiles[1];
      g.fillRect(tx * 128, ty * 128, 128, 128);
    }
  }
  g.globalAlpha = grainAlpha;
  for (let i = 0; i < 900; i++) {
    g.fillStyle = i % 4 === 0 ? grain[0] : grain[1];
    g.fillRect(Math.random() * 512, Math.random() * 512, 1.2, 1.2);
  }
  g.globalAlpha = 1;
  g.strokeStyle = grid;
  g.lineWidth = 1;
  for (let k = 0; k <= 4; k++) {
    g.beginPath(); g.moveTo(k * 128, 0); g.lineTo(k * 128, 512); g.stroke();
    g.beginPath(); g.moveTo(0, k * 128); g.lineTo(512, k * 128); g.stroke();
  }
}

function roundRect(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

/**
 * One workplace's stage.
 * theme: cy (eye height), halo [colour, blend colour, amount], tension, background, floor (tile colours, or paint(g)),
 * ceiling, trim, sky, lamp, panel, caption ({ fill, sub }; sub turns the second caption line on), ray,
 * minLabel, squeezeText, pauseBeforeReplay, muteOutgoing.
 */
export function defineCinemaStage(THREE, theme) {
  const { ROOM, CAMERA_POS, uvToWorld } = stageGeometry(theme.cy ?? 1.42);
  const FLOOR_Y = ROOM.cy - ROOM.height / 2;
  const CEIL_Y = ROOM.cy + ROOM.height / 2;

  function floorTexture() {
    const c = document.createElement('canvas');
    c.width = c.height = 512;
    const g = c.getContext('2d');
    if (theme.floor.paint) theme.floor.paint(g);
    else paintTiles(g, theme.floor);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(2, 2);
    return t;
  }

  function createStage({
    canvas,
    pilot,
    timeScale = 1,
    videoEnabled = true,
    onProp = () => {},
    onXrAction = () => {},
    onXrState = () => {},
    onVideoFallback = () => {}
  }) {
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', alpha: false });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(window.innerWidth, window.innerHeight, false);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.NoToneMapping;
    renderer.xr.enabled = true;
    renderer.xr.setReferenceSpaceType('local-floor');

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(theme.background);

    const rig = new THREE.Group();
    rig.position.set(CAMERA_POS[0], 0, CAMERA_POS[2]);
    scene.add(rig);
    const camera = new THREE.PerspectiveCamera(52, window.innerWidth / window.innerHeight, 0.05, 30);
    camera.position.set(0, CAMERA_POS[1], 0);
    camera.rotation.order = 'YXZ';
    rig.add(camera);

    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    const loader = new THREE.TextureLoader();
    function loadTex(url, onError, onLoad) {
      const t = loader.load(url, onLoad, undefined, onError);
      t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = maxAniso;
      t.generateMipmaps = true;
      return t;
    }

    // ---------- Front wall: poster + double-buffered video ----------
    const posterTex = {};
    const pendingPosterFallbacks = [];
    const posterKeys = Object.keys(pilot.posters || {});
    const BASE = pilot.basePoster && pilot.posters[pilot.basePoster] ? pilot.basePoster : posterKeys[0];
    const SECOND = posterKeys.find((k) => k !== BASE) || BASE;
    function copyBasePoster(key) {
      const base = posterTex[BASE];
      if (!base?.image || !posterTex[key]) return false;
      posterTex[key].image = base.image;
      posterTex[key].needsUpdate = true;
      return true;
    }
    // A portrait that is not on disk yet borrows the team lead's, never a black frame.
    for (const [key, url] of Object.entries(pilot.posters)) {
      posterTex[key] = loadTex(
        url,
        () => {
          if (key === BASE) return;
          if (!copyBasePoster(key) && !pendingPosterFallbacks.includes(key)) pendingPosterFallbacks.push(key);
        },
        key === BASE ? () => {
          while (pendingPosterFallbacks.length) copyBasePoster(pendingPosterFallbacks.shift());
        } : undefined
      );
    }
    const blank = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
    blank.needsUpdate = true;

    function makeVideo(name) {
      const v = document.createElement('video');
      v.playsInline = true;
      v.setAttribute('playsinline', '');
      v.setAttribute('webkit-playsinline', '');
      v.crossOrigin = 'anonymous';
      v.preload = 'auto';
      v.muted = true;
      v.dataset.slot = name;
      v.className = 'cinema-video-source';
      v.setAttribute('aria-hidden', 'true');
      Object.assign(v.style, { position: 'fixed', width: '16px', height: '9px', opacity: '0.001', zIndex: '-1', pointerEvents: 'none', left: '0', top: '0' });
      document.body.appendChild(v);
      const tex = new THREE.VideoTexture(v);
      tex.colorSpace = THREE.NoColorSpace;
      tex.minFilter = THREE.LinearFilter;
      tex.magFilter = THREE.LinearFilter;
      tex.generateMipmaps = false;
      return { name, video: v, tex, alpha: 0, target: 0, clip: null, token: 0 };
    }
    const slots = [makeVideo('A'), makeVideo('B')];

    const frontUniforms = {
      tPosterA: { value: posterTex[BASE] },
      tPosterB: { value: posterTex[SECOND] },
      tVideoA: { value: blank },
      tVideoB: { value: blank },
      uPosterMix: { value: 0 },
      uAlphaA: { value: 0 },
      uAlphaB: { value: 0 },
      uTopB: { value: 0 },
      uTension: { value: 0 }
    };
    const frontMat = new THREE.ShaderMaterial({ uniforms: frontUniforms, vertexShader: FRONT_VERT, fragmentShader: frontFrag(theme.tension), toneMapped: false });
    const front = new THREE.Mesh(new THREE.PlaneGeometry(ROOM.width, ROOM.height), frontMat);
    front.position.set(0, ROOM.cy, FRONT_Z);
    front.name = 'front-cinema';
    scene.add(front);

    // ---------- Side, rear walls ----------
    function wall(url, pos, rotY, name) {
      const m = new THREE.Mesh(
        new THREE.PlaneGeometry(ROOM.width, ROOM.height),
        new THREE.MeshBasicMaterial({ map: loadTex(url), toneMapped: false })
      );
      m.position.set(...pos);
      m.rotation.y = rotY;
      m.name = name;
      scene.add(m);
      return m;
    }
    wall(pilot.walls.left, [-ROOM.width / 2, ROOM.cy, 0], Math.PI / 2, 'wall-left');
    wall(pilot.walls.right, [ROOM.width / 2, ROOM.cy, 0], -Math.PI / 2, 'wall-right');
    wall(pilot.walls.rear, [0, ROOM.cy, ROOM.depth / 2], Math.PI, 'wall-rear');

    // Ceiling (soft ivory panels) and floor (sage slate tiles) close every gap in the 360 view.
    const ceil = new THREE.Mesh(
      new THREE.PlaneGeometry(ROOM.width, ROOM.depth),
      new THREE.MeshStandardMaterial({ color: theme.ceiling.color, roughness: theme.ceiling.roughness, metalness: 0 })
    );
    ceil.rotation.x = Math.PI / 2;
    ceil.position.set(0, CEIL_Y, 0);
    scene.add(ceil);
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(ROOM.width, ROOM.depth),
      new THREE.MeshStandardMaterial({ map: floorTexture(), color: 0xffffff, roughness: theme.floor.roughness ?? 0.8, metalness: theme.floor.metalness ?? 0.02 })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(0, FLOOR_Y, 0);
    scene.add(floor);

    // Slim warm champagne corner pillars plus thin cornice and skirting lines.
    const trimMat = new THREE.MeshStandardMaterial({ ...theme.trim });
    const pillarGeo = new THREE.BoxGeometry(0.045, ROOM.height + 0.02, 0.045);
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const p = new THREE.Mesh(pillarGeo, trimMat);
        p.position.set(sx * (ROOM.width / 2 - 0.012), ROOM.cy, sz * (ROOM.depth / 2 - 0.012));
        scene.add(p);
      }
    }
    const trimH = new THREE.BoxGeometry(ROOM.width, 0.022, 0.022);
    const trimD = new THREE.BoxGeometry(0.022, 0.022, ROOM.depth);
    for (const y of [FLOOR_Y + 0.011, CEIL_Y - 0.011]) {
      for (const sz of [-1, 1]) {
        const t = new THREE.Mesh(trimH, trimMat);
        t.position.set(0, y, sz * (ROOM.depth / 2 - 0.011));
        scene.add(t);
      }
      for (const sx of [-1, 1]) {
        const t = new THREE.Mesh(trimD, trimMat);
        t.position.set(sx * (ROOM.width / 2 - 0.011), y, 0);
        scene.add(t);
      }
    }
    scene.add(new THREE.HemisphereLight(theme.sky[0], theme.sky[1], 1.4));
    const key = new THREE.PointLight(theme.lamp, 6, 6, 1.6);
    key.position.set(0, 2.25, 0.2);
    scene.add(key);

    // ---------- Halo rings and touch areas on the filmed props ----------
    const props = {};
    const hitMeshes = [];
    // Champagne glass optical ring with a faint mint edge so it reads as clinic glass, not brass.
    const haloColor = new THREE.Color(theme.halo[0]);
    if (theme.halo[1]) haloColor.lerp(new THREE.Color(theme.halo[1]), theme.halo[2]);
    for (const [id, p] of Object.entries(pilot.props)) {
      const pos = uvToWorld(p.u, p.v);
      const wM = p.w * ROOM.width;
      const hM = p.h * ROOM.height;
      const r = Math.min(0.2, Math.max(0.12, Math.min(wM, hM) * 0.5));
      const uniforms = {
        uColor: { value: haloColor },
        uTime: { value: 0 },
        uActive: { value: 0 },
        uHover: { value: 0 },
        uRipple: { value: 9 }
      };
      const halo = new THREE.Mesh(
        new THREE.PlaneGeometry((r * 2) / 0.6, (r * 2) / 0.6),
        new THREE.ShaderMaterial({
          uniforms,
          vertexShader: FRONT_VERT,
          fragmentShader: HALO_FRAG,
          transparent: true,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
          toneMapped: false
        })
      );
      halo.position.set(pos.x, pos.y, HALO_Z);
      halo.renderOrder = 5;
      halo.name = `halo-${id}`;
      scene.add(halo);

      const hit = new THREE.Mesh(
        new THREE.PlaneGeometry(wM, hM),
        new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, colorWrite: false })
      );
      hit.position.set(pos.x, pos.y, HALO_Z + 0.004);
      hit.userData.propId = id;
      hit.name = `hit-${id}`;
      scene.add(hit);
      hitMeshes.push(hit);
      props[id] = { id, pos, uniforms, halo, hit, active: 0, hover: 0, rippleAt: -1 };
    }

    let activeProp = null;
    let interactive = new Set();
    let hoverProp = null;

    function setActiveProp(id) {
      activeProp = id || null;
      if (activeProp && !renderer.xr.isPresenting && camera.aspect < 1 && props[activeProp]) {
        const scr = propScreen(activeProp);
        if (scr && !scr.visible) {
          const p = props[activeProp].pos;
          const angle = Math.atan2(p.x, CAMERA_POS[2] - p.z);
          look.tYaw = -angle * 0.72;
        }
      }
    }
    function setInteractiveProps(ids) { interactive = new Set(ids || []); }

    function ripple(id) {
      const p = props[id];
      if (p) p.rippleAt = performance.now();
    }

    function triggerProp(id) {
      if (!props[id]) return false;
      ripple(id);
      onProp(id);
      return true;
    }

    // ---------- Look control ----------
    const look = { yaw: 0, pitch: 0, tYaw: 0, tPitch: 0 };
    const PITCH_LIMIT = THREE.MathUtils.degToRad(38);
    function lookYaw(deg) {
      look.tYaw = THREE.MathUtils.degToRad(-Number(deg) || 0);
      return yawDeg(look.tYaw);
    }
    function nudgeStep(dir) {
      return nudgeYaw(Math.sign(dir || 1) * lookStepDeg(camera.aspect, camera.fov));
    }
    function nudgeYaw(deg) {
      look.tYaw -= THREE.MathUtils.degToRad(deg);
      return yawDeg(look.tYaw);
    }
    function yawDeg(rad) {
      let d = (-THREE.MathUtils.radToDeg(rad)) % 360;
      if (d > 180) d -= 360;
      if (d <= -180) d += 360;
      return Math.round(d * 10) / 10;
    }

    const raycaster = new THREE.Raycaster();
    const ndc = new THREE.Vector2();
    function pickAt(clientX, clientY) {
      const rect = canvas.getBoundingClientRect();
      ndc.set(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
      raycaster.setFromCamera(ndc, camera);
      const hits = raycaster.intersectObjects(hitMeshes, false);
      return hits.length ? hits[0].object.userData.propId : null;
    }

    const drag = { on: false, id: null, x: 0, y: 0, moved: 0, yaw0: 0, pitch0: 0 };
    canvas.addEventListener('pointerdown', (e) => {
      if (renderer.xr.isPresenting) return;
      drag.on = true;
      drag.id = e.pointerId;
      drag.x = e.clientX;
      drag.y = e.clientY;
      drag.moved = 0;
      drag.yaw0 = look.tYaw;
      drag.pitch0 = look.tPitch;
      canvas.setPointerCapture?.(e.pointerId);
    });
    canvas.addEventListener('pointermove', (e) => {
      if (renderer.xr.isPresenting) return;
      if (drag.on && e.pointerId === drag.id) {
        const dx = e.clientX - drag.x;
        const dy = e.clientY - drag.y;
        drag.moved = Math.max(drag.moved, Math.hypot(dx, dy));
        const k = THREE.MathUtils.degToRad(camera.fov) / Math.max(1, canvas.clientHeight);
        look.tYaw = drag.yaw0 + dx * k;
        look.tPitch = THREE.MathUtils.clamp(drag.pitch0 + dy * k, -PITCH_LIMIT, PITCH_LIMIT);
        return;
      }
      const id = pickAt(e.clientX, e.clientY);
      hoverProp = id && interactive.has(id) ? id : null;
      canvas.style.cursor = hoverProp ? 'pointer' : 'grab';
    });
    const endDrag = (e) => {
      if (!drag.on || e.pointerId !== drag.id) return;
      drag.on = false;
      canvas.releasePointerCapture?.(e.pointerId);
      if (drag.moved < 7 && e.type === 'pointerup') {
        const id = pickAt(e.clientX, e.clientY);
        if (id) triggerProp(id);
      }
    };
    canvas.addEventListener('pointerup', endDrag);
    canvas.addEventListener('pointercancel', endDrag);
    canvas.addEventListener('pointerleave', () => { hoverProp = null; });
    holdSwipe(canvas);
    canvas.style.cursor = 'grab';

    // ---------- Video playback ----------
    let topSlot = null;
    let current = null; // { key, slot, token, startedAt, expectedMs, failed, ended, loop, onEnded, onProgress }
    let tokenSeq = 0;
    let globalMuted = false;
    let posterKey = BASE;
    let posterTarget = 0;
    let posterSlots = { a: BASE, b: SECOND, target: 0 };
    let tension = 0;
    let tensionTarget = 0;

    function setPoster(keyName) {
      if (!posterTex[keyName]) return;
      posterKey = keyName;
      const next = planPosterSwap(posterSlots, keyName);
      if (!next.changed) return;
      posterSlots = { a: next.a, b: next.b, target: next.target };
      frontUniforms.tPosterA.value = posterTex[next.a];
      frontUniforms.tPosterB.value = posterTex[next.b];
      posterTarget = next.target;
    }

    /** 0..1 waiting pressure; drawn only as a faint warm edge on the film. */
    function setTension(level) {
      tensionTarget = Math.max(0, Math.min(1, Number(level) || 0));
    }

    function finish(play) {
      if (!play || play.ended || current !== play) return;
      play.ended = true;
      try { play.onEnded?.(play.key); } catch (err) { console.error(err); }
    }

    function fail(play) {
      if (!play || play.failed) return;
      play.failed = true;
      play.startedAt = performance.now();
      // Show the poster rather than a stale frame of the previous clip.
      for (const s of slots) s.target = 0;
      topSlot = null;
      // Tell the app the film is missing (404, codec, autoplay) so it can turn captions on.
      try { onVideoFallback(play.key); } catch (err) { console.error(err); }
    }

    function playClip(keyName, { onEnded, onProgress } = {}) {
      const def = pilot.clips[keyName];
      if (!def) return null;
      if (def.poster) setPoster(def.poster);
      const token = ++tokenSeq;
      const play = {
        key: keyName,
        token,
        startedAt: performance.now(),
        expectedMs: (def.seconds || 6) * 1000,
        loop: Boolean(def.loop),
        failed: false,
        ended: false,
        onEnded,
        onProgress,
        slot: null
      };
      current = play;
      if (!videoEnabled) {
        fail(play);
        return play;
      }
      // Same clip already looping in the top slot: keep it running, no restart flash.
      const slot = topSlot && topSlot.clip === keyName && def.loop && !topSlot.video.paused ? topSlot : slots.find((s) => s !== topSlot) || slots[0];
      play.slot = slot;
      slot.token = token;
      if (slot === topSlot && slot.clip === keyName && def.loop) return play;
      const v = slot.video;
      slot.clip = keyName;
      slot.alpha = 0;
      slot.target = 0;
      v.loop = Boolean(def.loop);
      v.muted = globalMuted || Boolean(def.muted);
      // Silence the outgoing slot right away so the previous line never overlaps during load or crossfade.
      if (theme.muteOutgoing) for (const other of slots) { if (other !== slot) other.video.muted = true; }
      const url = new URL(def.src, document.baseURI).href;
      if (v.src !== url) {
        v.src = url;
        v.load();
      } else {
        if (theme.pauseBeforeReplay && !v.paused) {
          try { v.pause(); } catch {}
        }
        try { v.currentTime = 0; } catch {}
      }
      const mine = () => slot.token === token && current === play;
      const reveal = () => {
        if (!mine() || play.failed) return;
        play.startedAt = performance.now() - (v.currentTime || 0) * 1000;
        const show = () => {
          if (!mine()) return;
          topSlot = slot;
          frontUniforms.uTopB.value = slot.name === 'B' ? 1 : 0;
          slot.target = 1;
        };
        if (typeof v.requestVideoFrameCallback === 'function') v.requestVideoFrameCallback(show);
        else requestAnimationFrame(show);
      };
      v.onplaying = reveal;
      v.onended = () => { if (mine()) finish(play); };
      v.onerror = () => { if (mine()) fail(play); };
      const tryPlay = () => v.play().catch((err) => {
        if (!mine()) return;
        if (err && err.name === 'NotAllowedError' && !v.muted) {
          // Autoplay with sound refused: keep the picture moving silently and show captions.
          v.muted = true;
          try { onVideoFallback(play.key); } catch {}
          v.play().catch(() => { if (mine()) fail(play); });
        } else if (err && err.name !== 'AbortError') {
          fail(play);
        }
      });
      tryPlay();
      return play;
    }

    function setMuted(next) {
      globalMuted = Boolean(next);
      const activeSlot = current?.slot || topSlot;
      for (const s of slots) {
        const def = s.clip && pilot.clips[s.clip];
        s.video.muted = (Boolean(theme.muteOutgoing) && s !== activeSlot) || globalMuted || Boolean(def?.muted);
      }
    }

    function stopVideo() {
      current = null;
      tokenSeq++;
      for (const s of slots) {
        s.target = 0;
        s.alpha = 0;
        s.clip = null;
        try { s.video.pause(); } catch {}
      }
      topSlot = null;
      setPoster(BASE);
    }

    // ---------- VR glass panel ----------
    const PANEL_W = 1024;
    const PANEL_H = 600;
    const panelCanvas = document.createElement('canvas');
    panelCanvas.width = PANEL_W;
    panelCanvas.height = PANEL_H;
    const panelTex = new THREE.CanvasTexture(panelCanvas);
    panelTex.colorSpace = THREE.SRGBColorSpace;
    const panel = new THREE.Mesh(
      new THREE.PlaneGeometry(0.72, 0.72 * (PANEL_H / PANEL_W)),
      new THREE.MeshBasicMaterial({ map: panelTex, transparent: true, depthWrite: false, toneMapped: false })
    );
    panel.position.set(-0.78, 1.18, -0.95);
    panel.rotation.y = 0.55;
    panel.rotation.x = -0.18;
    panel.visible = false;
    panel.renderOrder = 10;
    scene.add(panel);
    let panelSpec = null;
    let panelButtons = [];

    const panelInk = theme.panel;
    // The hotel never squeezes a line that is still too wide at its smallest size.
    const squeeze = (max) => (theme.squeezeText === false ? undefined : max);

    function drawPanel() {
      const g = panelCanvas.getContext('2d');
      g.clearRect(0, 0, PANEL_W, PANEL_H);
      if (!panelSpec) return;
      roundRect(g, 8, 8, PANEL_W - 16, PANEL_H - 16, 36);
      g.fillStyle = panelInk.fill;
      g.fill();
      g.strokeStyle = panelInk.line;
      g.lineWidth = 3;
      g.stroke();
      g.fillStyle = panelInk.title;
      const titleText = panelSpec.title || '';
      const titleSize = fitFontSize((t, px) => { g.font = `700 ${px}px SUIT, sans-serif`; return g.measureText(t).width; }, titleText, PANEL_W - 112, 46, 24);
      g.font = `700 ${titleSize}px SUIT, sans-serif`;
      g.textBaseline = 'top';
      g.fillText(titleText, 56, 48, PANEL_W - 112);
      g.fillStyle = panelInk.text;
      (panelSpec.lines || []).forEach((line, i) => {
        const lSize = fitFontSize((t, px) => { g.font = `500 ${px}px SUIT, sans-serif`; return g.measureText(t).width; }, line, PANEL_W - 112, 32, 20);
        g.font = `500 ${lSize}px SUIT, sans-serif`;
        g.fillText(line, 56, 116 + i * 44, PANEL_W - 112);
      });
      const buttons = panelSpec.buttons || [];
      const cols = buttons.length > 2 ? 2 : buttons.length || 1;
      const top = 116 + (panelSpec.lines || []).length * 44 + 24;
      const bw = (PANEL_W - 112 - (cols - 1) * 24) / cols;
      const rows = Math.ceil(buttons.length / cols);
      const bh = Math.min(110, (PANEL_H - top - 48 - (rows - 1) * 20) / Math.max(1, rows));
      panelButtons = buttons.map((b, i) => {
        const x = 56 + (i % cols) * (bw + 24);
        const y = top + Math.floor(i / cols) * (bh + 20);
        roundRect(g, x, y, bw, bh, 22);
        g.fillStyle = b.tone === 'gold' ? panelInk.gold : b.tone === 'muted' ? 'rgba(255,255,255,0.05)' : panelInk.button;
        g.fill();
        g.strokeStyle = panelInk.buttonLine;
        g.lineWidth = 2;
        g.stroke();
        g.fillStyle = b.tone === 'gold' ? panelInk.goldText : b.tone === 'muted' ? panelInk.mutedText : panelInk.buttonText;
        const maxW = bw - 28;
        const size = fitFontSize((text, px) => { g.font = `700 ${px}px SUIT, sans-serif`; return g.measureText(text).width; }, b.label, maxW, 32, theme.minLabel ?? 16);
        g.font = `700 ${size}px SUIT, sans-serif`;
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillText(b.label, x + bw / 2, y + bh / 2, squeeze(maxW));
        g.textAlign = 'left';
        g.textBaseline = 'top';
        return { ...b, x, y, w: bw, h: bh };
      });
      panelTex.needsUpdate = true;
    }

    function setXrPanel(spec) {
      panelSpec = spec || null;
      drawPanel();
      panel.visible = Boolean(panelSpec) && renderer.xr.isPresenting;
    }

    // ---------- VR caption bar (thin strip above the desk, apart from the control panel) ----------
    const CAP_W = 1600;
    const CAP_H = 160;
    const capCanvas = document.createElement('canvas');
    capCanvas.width = CAP_W;
    capCanvas.height = CAP_H;
    const capTex = new THREE.CanvasTexture(capCanvas);
    capTex.colorSpace = THREE.SRGBColorSpace;
    const captionBar = new THREE.Mesh(
      new THREE.PlaneGeometry(1.2, 1.2 * (CAP_H / CAP_W)),
      new THREE.MeshBasicMaterial({ map: capTex, transparent: true, depthWrite: false, toneMapped: false })
    );
    captionBar.position.set(0, 0.98, -0.9);
    captionBar.rotation.x = -0.32;
    captionBar.visible = false;
    captionBar.renderOrder = 11;
    scene.add(captionBar);
    let captionText = '';
    // A second colour means a second line for the hint language.
    const twoLines = Boolean(theme.caption.sub);

    // Two lines when a hint language is on: the Korean line first, the visitor's language under it.
    function setXrCaption(text) {
      captionText = String(text || '');
      const [main, sub = ''] = twoLines ? captionText.split('\n') : [captionText];
      const g = capCanvas.getContext('2d');
      g.clearRect(0, 0, CAP_W, CAP_H);
      if (captionText) {
        const mainMax = sub ? 40 : 54;
        const size = fitFontSize((t, px) => { g.font = `600 ${px}px SUIT, sans-serif`; return g.measureText(t).width; }, main, CAP_W - 96, mainMax, twoLines ? 24 : 30);
        const subSize = sub ? fitFontSize((t, px) => { g.font = `500 ${px}px SUIT, sans-serif`; return g.measureText(t).width; }, sub, CAP_W - 96, 30, 18) : 0;
        g.font = `600 ${size}px SUIT, sans-serif`;
        let w = g.measureText(main).width;
        if (sub) {
          g.font = `500 ${subSize}px SUIT, sans-serif`;
          w = Math.max(w, g.measureText(sub).width);
        }
        w = Math.min(CAP_W - 16, w + 96);
        const inset = twoLines ? 12 : 24;
        roundRect(g, (CAP_W - w) / 2, inset, w, CAP_H - inset * 2, 22);
        g.fillStyle = theme.caption.fill;
        g.fill();
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillStyle = '#ffffff';
        g.font = `600 ${size}px SUIT, sans-serif`;
        if (!sub) {
          g.fillText(captionText, CAP_W / 2, CAP_H / 2, squeeze(CAP_W - 96));
        } else {
          g.fillText(main, CAP_W / 2, CAP_H / 2 - 24, CAP_W - 96);
          g.fillStyle = theme.caption.sub;
          g.font = `500 ${subSize}px SUIT, sans-serif`;
          g.fillText(sub, CAP_W / 2, CAP_H / 2 + 26, CAP_W - 96);
        }
      }
      capTex.needsUpdate = true;
      captionBar.visible = Boolean(captionText) && renderer.xr.isPresenting;
    }

    // ---------- XR controllers ----------
    const tmpMat = new THREE.Matrix4();
    const controllers = [];
    for (let i = 0; i < 2; i++) {
      const ctrl = renderer.xr.getController(i);
      const ray = new THREE.Line(
        new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 0, -3)]),
        new THREE.LineBasicMaterial({ color: theme.ray, transparent: true, opacity: 0.7 })
      );
      ctrl.add(ray);
      ctrl.addEventListener('selectstart', () => {
        tmpMat.identity().extractRotation(ctrl.matrixWorld);
        raycaster.ray.origin.setFromMatrixPosition(ctrl.matrixWorld);
        raycaster.ray.direction.set(0, 0, -1).applyMatrix4(tmpMat);
        if (panel.visible) {
          const hit = raycaster.intersectObject(panel, false)[0];
          if (hit?.uv) {
            const cx = hit.uv.x * PANEL_W;
            const cy = (1 - hit.uv.y) * PANEL_H;
            const b = panelButtons.find((btn) => cx >= btn.x && cx <= btn.x + btn.w && cy >= btn.y && cy <= btn.y + btn.h);
            if (b) onXrAction(b.id);
            return;
          }
        }
        const hit = raycaster.intersectObjects(hitMeshes, false)[0];
        if (hit) triggerProp(hit.object.userData.propId);
      });
      rig.add(ctrl);
      controllers.push(ctrl);
    }

    const xr = { supported: false, presenting: false, session: null };
    async function checkXr() {
      try {
        xr.supported = Boolean(navigator.xr?.isSessionSupported && (await navigator.xr.isSessionSupported('immersive-vr')));
      } catch {
        xr.supported = false;
      }
      onXrState({ supported: xr.supported, presenting: false });
      return xr.supported;
    }
    async function enterXr() {
      if (!xr.supported || xr.session) return false;
      try {
        const session = await navigator.xr.requestSession('immersive-vr', { optionalFeatures: ['local-floor', 'bounded-floor'] });
        xr.session = session;
        session.addEventListener('end', () => {
          xr.session = null;
          xr.presenting = false;
          panel.visible = false;
          captionBar.visible = false;
          camera.position.set(0, CAMERA_POS[1], 0);
          onXrState({ supported: xr.supported, presenting: false });
        }, { once: true });
        look.yaw = look.tYaw = look.pitch = look.tPitch = 0;
        rig.rotation.y = 0;
        camera.rotation.set(0, 0, 0);
        await renderer.xr.setSession(session);
        xr.presenting = true;
        panel.visible = Boolean(panelSpec);
        captionBar.visible = Boolean(captionText);
        onXrState({ supported: xr.supported, presenting: true });
        return true;
      } catch {
        xr.session = null;
        onXrState({ supported: xr.supported, presenting: false });
        return false;
      }
    }
    async function exitXr() {
      try { await xr.session?.end(); } catch {}
    }

    // ---------- Resize ----------
    function onResize() {
      const w = window.innerWidth;
      const h = Math.max(1, window.innerHeight);
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.fov = fitVerticalFov(camera.aspect, pilot.props);
      camera.updateProjectionMatrix();
    }
    window.addEventListener('resize', onResize);
    onResize();

    // ---------- Frame loop ----------
    let last = performance.now();
    renderer.setAnimationLoop((now) => {
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      const t = now / 1000;

      if (!renderer.xr.isPresenting) {
        const k = 1 - Math.pow(0.0009, dt);
        look.yaw += (look.tYaw - look.yaw) * k;
        look.pitch += (look.tPitch - look.pitch) * k;
        rig.rotation.y = look.yaw;
        camera.rotation.set(look.pitch, 0, 0);
      }

      // Crossfade the two video layers and the posters.
      const step = dt * 1000 / CROSSFADE_MS;
      for (const s of slots) {
        if (s.alpha < s.target) s.alpha = Math.min(s.target, s.alpha + step);
        else if (s.alpha > s.target) s.alpha = Math.max(s.target, s.alpha - step);
        // Once the new top layer is fully in, retire the one beneath it.
        if (topSlot && s !== topSlot && topSlot.alpha >= 1 && s.target !== 0) {
          s.target = 0;
        }
        if (s !== topSlot && s !== current?.slot && s.alpha === 0 && s.target === 0 && !s.video.paused) {
          try { s.video.pause(); } catch {}
        }
      }
      frontUniforms.tVideoA.value = slots[0].alpha > 0 ? slots[0].tex : blank;
      frontUniforms.tVideoB.value = slots[1].alpha > 0 ? slots[1].tex : blank;
      frontUniforms.uAlphaA.value = slots[0].alpha;
      frontUniforms.uAlphaB.value = slots[1].alpha;
      const pm = frontUniforms.uPosterMix;
      pm.value += Math.sign(posterTarget - pm.value) * Math.min(Math.abs(posterTarget - pm.value), step);
      tension += (tensionTarget - tension) * (1 - Math.pow(0.05, dt));
      frontUniforms.uTension.value = tension;

      // Clip progress, fallback timers and stall guard.
      if (current && !current.ended && !current.loop) {
        const v = current.slot?.video;
        const elapsed = (now - current.startedAt) / (current.failed ? timeScale : 1);
        let ratio;
        if (!current.failed && v && Number.isFinite(v.duration) && v.duration > 0 && v.readyState >= 2) ratio = v.currentTime / v.duration;
        else ratio = elapsed / current.expectedMs;
        try { current.onProgress?.(current.key, Math.min(1, ratio)); } catch {}
        if (current.failed && elapsed >= current.expectedMs) finish(current);
        else if (!current.failed && elapsed >= current.expectedMs + 4500) finish(current); // stalled or silent decoder
      }

      for (const p of Object.values(props)) {
        const want = p.id === activeProp ? 1 : 0;
        p.active += (want - p.active) * (1 - Math.pow(0.002, dt));
        const hov = p.id === hoverProp ? 1 : 0;
        p.hover += (hov - p.hover) * (1 - Math.pow(0.001, dt));
        p.uniforms.uTime.value = t;
        p.uniforms.uActive.value = p.active;
        p.uniforms.uHover.value = p.hover;
        p.uniforms.uRipple.value = p.rippleAt < 0 ? 9 : (now - p.rippleAt) / 1000;
        p.halo.visible = p.active > 0.01 || p.uniforms.uRipple.value < 0.8;
      }

      renderer.render(scene, camera);
    });

    function propScreen(id) {
      const p = props[id];
      if (!p) return null;
      const v = new THREE.Vector3(p.pos.x, p.pos.y, p.pos.z);
      camera.updateMatrixWorld();
      v.project(camera);
      const rect = canvas.getBoundingClientRect();
      return {
        x: rect.left + ((v.x + 1) / 2) * rect.width,
        y: rect.top + ((1 - v.y) / 2) * rect.height,
        visible: v.z < 1 && Math.abs(v.x) <= 1 && Math.abs(v.y) <= 1
      };
    }

    function getDebugState() {
      return {
        yawDeg: yawDeg(look.yaw),
        targetYawDeg: yawDeg(look.tYaw),
        pitchDeg: Math.round(THREE.MathUtils.radToDeg(look.pitch) * 10) / 10,
        vFov: Math.round(camera.fov * 100) / 100,
        aspect: Math.round(camera.aspect * 1000) / 1000,
        activeProp,
        interactiveProps: [...interactive],
        hoverProp,
        poster: posterKey,
        posterSlots: { ...posterSlots, mix: Math.round(frontUniforms.uPosterMix.value * 100) / 100 },
        tension: Math.round(tensionTarget * 100) / 100,
        clip: current ? {
          key: current.key,
          failed: current.failed,
          ended: current.ended,
          loop: current.loop,
          slot: current.slot?.name || null,
          readyState: current.slot?.video.readyState ?? null,
          currentTime: current.slot ? Math.round((current.slot.video.currentTime || 0) * 100) / 100 : null
        } : null,
        layers: slots.map((s) => ({ slot: s.name, clip: s.clip, alpha: Math.round(s.alpha * 100) / 100, paused: s.video.paused, muted: s.video.muted })),
        muted: globalMuted,
        xr: { supported: xr.supported, presenting: renderer.xr.isPresenting, panel: panelSpec ? panelSpec.id || true : null, caption: captionText },
        lookStep: lookStepDeg(camera.aspect, camera.fov),
        props: Object.fromEntries(Object.keys(props).map((id) => [id, { world: props[id].pos, screen: propScreen(id) }]))
      };
    }

    function dispose() {
      renderer.setAnimationLoop(null);
      window.removeEventListener('resize', onResize);
      for (const s of slots) {
        try { s.video.pause(); s.video.removeAttribute('src'); s.video.load(); s.video.remove(); } catch {}
      }
      renderer.dispose();
    }

    // Deferred so a synchronous answer never reaches onXrState before the caller holds the stage.
    queueMicrotask(() => { void checkXr(); });

    return {
      playClip,
      stopVideo,
      setPoster,
      setTension,
      setMuted,
      setActiveProp,
      setInteractiveProps,
      triggerProp,
      lookYaw,
      nudgeYaw,
      nudgeStep,
      setXrCaption,
      setXrPanel,
      enterXr,
      exitXr,
      checkXr,
      propScreen,
      getDebugState,
      dispose,
      get xrSupported() { return xr.supported; }
    };
  }

  return { ROOM, CAMERA_POS, uvToWorld, createStage };
}
